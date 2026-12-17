import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db/mongodb";
import { Reseller, AuditLog, MAX_CREDITS } from "@/lib/db/models";
import { verifyAdminToken } from "@/lib/server-auth";
import { creditAmountSchema, parseJsonBody, validateObjectId } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await verifyAdminToken(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const { id } = await context.params;
    const invalidId = validateObjectId(id, "reseller ID");
    if (invalidId) return invalidId;

    const parsed = await parseJsonBody(req, creditAmountSchema);
    if ("errorResponse" in parsed) return parsed.errorResponse;
    const { amount } = parsed.data;

    await connectDB();

    const reseller = await Reseller.findById(id);
    if (!reseller) {
      return NextResponse.json({ success: false, error: "Reseller not found" }, { status: 404 });
    }

    if (reseller.credits >= MAX_CREDITS) {
      return NextResponse.json(
        {
          success: false,
          error: `Reseller already has maximum credits (${MAX_CREDITS}). Cannot add more credits.`,
          currentCredits: reseller.credits,
          maxCredits: MAX_CREDITS,
        },
        { status: 400 }
      );
    }

    const newCredits = reseller.credits + amount;
    if (newCredits > MAX_CREDITS) {
      const allowedAmount = MAX_CREDITS - reseller.credits;
      return NextResponse.json(
        {
          success: false,
          error: `Cannot add ${amount} credits. Reseller has ${reseller.credits} credits. Maximum allowed is ${MAX_CREDITS}. You can add up to ${allowedAmount} credits.`,
          currentCredits: reseller.credits,
          maxCredits: MAX_CREDITS,
          allowedAmount,
        },
        { status: 400 }
      );
    }

    const updatedReseller = await Reseller.findOneAndUpdate(
      {
        _id: id,
        $expr: { $lte: [{ $add: ["$credits", amount] }, MAX_CREDITS] },
      },
      { $inc: { credits: amount } },
      { new: true, runValidators: true }
    );

    if (!updatedReseller) {
      const currentReseller = await Reseller.findById(id);
      const currentCredits = currentReseller?.credits || 0;
      const allowedAmount = Math.max(0, MAX_CREDITS - currentCredits);
      return NextResponse.json(
        {
          success: false,
          error: `Credit limit would be exceeded. Current: ${currentCredits}/${MAX_CREDITS}. You can add up to ${allowedAmount} credits.`,
          currentCredits,
          maxCredits: MAX_CREDITS,
          allowedAmount,
        },
        { status: 400 }
      );
    }

    await AuditLog.create({
      userId: auth.adminId,
      userType: "admin",
      action: "add_credits",
      details: `Added ${amount} credits to ${reseller.username}. Previous: ${reseller.credits}, New: ${updatedReseller.credits}`,
    });

    return NextResponse.json({ success: true, credits: updatedReseller.credits });
  } catch (error) {
    console.error("Add credits error:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
