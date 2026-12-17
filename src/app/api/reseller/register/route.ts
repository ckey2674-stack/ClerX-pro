import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { connectDB } from "@/lib/db/mongodb";
import { Reseller, ReferralToken, MAX_CREDITS } from "@/lib/db/models";
import { parseJsonBody, registerInputSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const parsed = await parseJsonBody(req, registerInputSchema);
    if ("errorResponse" in parsed) return parsed.errorResponse;
    const { username, password, referralToken } = parsed.data;

    await connectDB();

    const existingReseller = await Reseller.findOne({ username });
    if (existingReseller) {
      return NextResponse.json({ success: false, error: "Username already taken" }, { status: 400 });
    }

    // Atomically claim the referral token to prevent concurrent double-redemption
    const token = await ReferralToken.findOneAndUpdate(
      { tokenValue: referralToken, used: false },
      { $set: { used: true, usedBy: username } },
      { new: false }
    );

    if (!token) {
      return NextResponse.json(
        { success: false, error: "Invalid or already used referral token" },
        { status: 400 }
      );
    }

    const creditsToAssign = Math.min(token.creditAmount, MAX_CREDITS);
    const hashedPassword = await bcrypt.hash(password, 10);

    try {
      await Reseller.create({
        username,
        password: hashedPassword,
        credits: creditsToAssign,
        referralTokenUsed: referralToken,
      });
    } catch (createErr: any) {
      // Roll back referral token claim if reseller creation failed (e.g. duplicate username race)
      await ReferralToken.findByIdAndUpdate(token._id, {
        $set: { used: false, usedBy: null },
      });
      if (createErr?.code === 11000) {
        return NextResponse.json({ success: false, error: "Username already taken" }, { status: 400 });
      }
      throw createErr;
    }

    return NextResponse.json({
      success: true,
      message: "Registration successful",
      credits: creditsToAssign,
    });
  } catch (error) {
    console.error("Registration error:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
