import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db/mongodb";
import { Reseller, AuditLog } from "@/lib/db/models";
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

    const updatedReseller = await Reseller.findOneAndUpdate(
      { _id: id, credits: { $gte: amount } },
      { $inc: { credits: -amount } },
      { new: true }
    );

    if (!updatedReseller) {
      const current = await Reseller.findById(id);
      return NextResponse.json(
        {
          success: false,
          error: `Insufficient credits. Reseller has ${current?.credits ?? 0} credits.`,
        },
        { status: 400 }
      );
    }

    await AuditLog.create({
      userId: auth.adminId,
      userType: "admin",
      action: "deduct_credits",
      details: `Deducted ${amount} credits from ${reseller.username}. Previous: ${reseller.credits}, New: ${updatedReseller.credits}`,
    });

    return NextResponse.json({ success: true, credits: updatedReseller.credits });
  } catch (error) {
    console.error("Deduct credits error:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
