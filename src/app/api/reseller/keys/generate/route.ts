import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db/mongodb";
import { Reseller, Key, AuditLog } from "@/lib/db/models";
import { verifyResellerToken } from "@/lib/server-auth";
import { generateKey } from "@/lib/generators";
import { generateKeysInputSchema, parseJsonBody } from "@/lib/validation";
import { calculatePlanCost, roundCredits } from "@shared/pricing";
import { getActivePricingPlan } from "@/lib/pricing-store";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const auth = await verifyResellerToken(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const parsed = await parseJsonBody(req, generateKeysInputSchema);
    if ("errorResponse" in parsed) return parsed.errorResponse;

    const { product, game, deviceLimit, expiryDays, numberOfKeys, customKey } = parsed.data;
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
    const { totalCredits } = calculatePlanCost(activePlan, numberOfKeys);

    const normalizedCustomKey = customKey && customKey.trim().length > 0 ? customKey.trim() : undefined;
    let candidateValues: string[] = [];

    if (normalizedCustomKey && numberOfKeys === 1) {
      const existing = await Key.findOne({ keyValue: normalizedCustomKey }).select("keyValue");
      if (existing) {
        return NextResponse.json(
          { success: false, error: `Key "${normalizedCustomKey}" already exists` },
          { status: 400 }
        );
      }
      candidateValues = [normalizedCustomKey];
    } else {
      const usedSet = new Set<string>();
      let keyLength = 10;

      while (candidateValues.length < numberOfKeys) {
        const needed = numberOfKeys - candidateValues.length;
        const batch: string[] = [];
        for (let i = 0; i < needed; i++) {
          let candidate = generateKey(keyLength);
          while (usedSet.has(candidate)) {
            candidate = generateKey(keyLength);
          }
          usedSet.add(candidate);
          batch.push(candidate);
        }

        const existingKeys = await Key.find({ keyValue: { $in: batch } }).select("keyValue");
        const existingSet = new Set(existingKeys.map((k) => k.keyValue));
        for (const candidate of batch) {
          if (!existingSet.has(candidate)) {
            candidateValues.push(candidate);
          }
        }
        if (existingSet.size > 0) {
          keyLength += 1;
        }
      }
    }

    // Atomically deduct credits before inserting keys to prevent concurrent over-generation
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
      const docs = candidateValues.map((keyValue) => ({
        resellerId,
        keyValue,
        product,
        game,
        deviceLimit,
        expiryDays,
      }));
      const created = await Key.insertMany(docs);

      await AuditLog.create({
        userId: resellerId,
        userType: "reseller",
        action: "generate_keys",
        details: `Generated ${numberOfKeys} ${product} key(s) (${expiryDays}d) for ${game} using ${totalCredits} credits`,
      });

      return NextResponse.json({
        success: true,
        keys: created.map((key) => ({
          keyValue: key.keyValue,
          product: key.product,
          game: key.game,
          deviceLimit: key.deviceLimit,
          expiryDays: key.expiryDays,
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
          { success: false, error: "Duplicate key encountered. Please try again." },
          { status: 400 }
        );
      }
      throw insertErr;
    }
  } catch (error) {
    console.error("Generate keys error:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
