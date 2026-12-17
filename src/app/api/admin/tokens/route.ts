import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db/mongodb";
import { ReferralToken, AuditLog, MAX_CREDITS } from "@/lib/db/models";
import { verifyAdminToken } from "@/lib/server-auth";
import { generateToken } from "@/lib/generators";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await verifyAdminToken(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    await connectDB();
    const tokens = await ReferralToken.find().sort({ createdAt: -1 });
    return NextResponse.json(tokens);
  } catch (error) {
    console.error("Get tokens error:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await verifyAdminToken(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    await connectDB();
    const body = await req.json();
    const rawCreditAmount = body.creditAmount;
    let creditAmount = 0;

    if (rawCreditAmount !== undefined && rawCreditAmount !== null && rawCreditAmount !== "") {
      if (typeof rawCreditAmount === "number") {
        creditAmount = Math.floor(rawCreditAmount);
      } else if (typeof rawCreditAmount === "string") {
        const parsed = parseInt(rawCreditAmount.trim(), 10);
        if (isNaN(parsed)) {
          return NextResponse.json({ success: false, error: "Invalid credit amount" }, { status: 400 });
        }
        creditAmount = parsed;
      } else {
        return NextResponse.json({ success: false, error: "Invalid credit amount" }, { status: 400 });
      }
    }

    if (creditAmount < 0) {
      return NextResponse.json(
        { success: false, error: "Credit amount cannot be negative" },
        { status: 400 }
      );
    }

    if (creditAmount > MAX_CREDITS) {
      return NextResponse.json(
        {
          success: false,
          error: `Credit amount cannot exceed ${MAX_CREDITS}. Maximum allowed is ${MAX_CREDITS} credits.`,
          maxCredits: MAX_CREDITS,
        },
        { status: 400 }
      );
    }

    const token = await ReferralToken.create({
      tokenValue: generateToken(),
      creditAmount,
      createdByAdminId: auth.adminId,
    });

    await AuditLog.create({
      userId: auth.adminId,
      userType: "admin",
      action: "create_token",
      details: `Created referral token with ${creditAmount} credits`,
    });

    return NextResponse.json({ success: true, token });
  } catch (error) {
    console.error("Create token error:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
