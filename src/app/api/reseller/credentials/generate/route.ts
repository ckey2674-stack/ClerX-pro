import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db/mongodb";
import { Reseller, UserCredential, AuditLog } from "@/lib/db/models";
import { verifyResellerToken } from "@/lib/server-auth";
import { generateUsername, generatePassword } from "@/lib/generators";
import { generateCredentialsInputSchema, parseJsonBody } from "@/lib/validation";
import { calculatePlanCost, roundCredits } from "@shared/pricing";
import { getActivePricingPlan } from "@/lib/pricing-store";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const auth = await verifyResellerToken(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const parsed = await parseJsonBody(req, generateCredentialsInputSchema);
    if ("errorResponse" in parsed) return parsed.errorResponse;

    const {
      product,
      game,
      deviceLimit,
      expiryDays,
      numberOfCredentials,
      customUsername,
      customPassword,
    } = parsed.data;
    const resellerId = auth.resellerId;

    await connectDB();

    const activePlan = await getActivePricingPlan(game, expiryDays);
    if (!activePlan) {
      return NextResponse.json(
        {
          success: false,
          error: `Duration ${expiryDays}d is not currently available for ${game}`,
        },
        { status: 400 }
      );
    }
    const { totalCredits } = calculatePlanCost(activePlan, numberOfCredentials);

    const candidatePairs: Array<{ username: string; password: string }> = [];
    const seenUsernames = new Set<string>();
    for (let i = 0; i < numberOfCredentials; i++) {
      let username =
        customUsername && numberOfCredentials === 1 ? customUsername : generateUsername();
      while (seenUsernames.has(username)) {
        username = generateUsername();
      }
      seenUsernames.add(username);
      const password =
        customPassword && numberOfCredentials === 1 ? customPassword : generatePassword();
      candidatePairs.push({ username, password });
    }

    const existingCreds = await UserCredential.find({
      username: { $in: candidatePairs.map((c) => c.username) },
      game,
    }).select("username");
    if (existingCreds.length > 0) {
      return NextResponse.json(
        {
          success: false,
          error: `Username "${existingCreds[0].username}" already exists for ${game}`,
        },
        { status: 400 }
      );
    }

    // Atomically deduct credits before inserting credentials to prevent concurrent over-generation
    const updatedReseller = await Reseller.findOneAndUpdate(
      { _id: resellerId, isBanned: false, isActive: true, credits: { $gte: totalCredits } },
      { $inc: { credits: -totalCredits } },
      { new: true }
    );

    if (!updatedReseller) {
      const current = await Reseller.findById(resellerId);
      if (!current) {
        return NextResponse.json({ success: false, error: "Reseller not found" }, { status: 404 });
      }
      if (current.isBanned || !current.isActive) {
        return NextResponse.json({ success: false, error: "Account suspended" }, { status: 403 });
      }
      return NextResponse.json(
        {
          success: false,
          error: `Insufficient credits. You need ${totalCredits} credits but have ${current.credits}`,
        },
        { status: 400 }
      );
    }

    try {
      const docs = candidatePairs.map(({ username, password }) => ({
        resellerId,
        username,
        password,
        product,
        game,
        deviceLimit,
        expiryDays,
      }));
      const created = await UserCredential.insertMany(docs);

      await AuditLog.create({
        userId: resellerId,
        userType: "reseller",
        action: "generate_credentials",
        details: `Generated ${numberOfCredentials} ${product} credential(s) (${expiryDays}d) for ${game} using ${totalCredits} credits`,
      });

      return NextResponse.json({
        success: true,
        credentials: created.map((credential) => ({
          username: credential.username,
          password: credential.password,
          product: credential.product,
          game: credential.game,
          deviceLimit: credential.deviceLimit,
          expiryDays: credential.expiryDays,
        })),
        creditsUsed: totalCredits,
        remainingCredits: roundCredits(updatedReseller.credits),
      });
    } catch (insertErr: any) {
      if (totalCredits > 0) {
        await Reseller.findByIdAndUpdate(resellerId, { $inc: { credits: totalCredits } });
      }
      if (insertErr?.code === 11000) {
        return NextResponse.json(
          { success: false, error: `Username already exists for ${game}` },
          { status: 400 }
        );
      }
      throw insertErr;
    }
  } catch (error) {
    console.error("Generate credentials error:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
