import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db/mongodb";
import { ReferralToken, AuditLog } from "@/lib/db/models";
import { verifyAdminToken, getClientIp } from "@/lib/server-auth";
import { validateObjectId } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function DELETE(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await verifyAdminToken(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const { id } = await context.params;
    const invalidId = validateObjectId(id, "token ID");
    if (invalidId) return invalidId;

    await connectDB();
    const token = await ReferralToken.findOneAndDelete({
      _id: id,
      used: false,
    });

    if (!token) {
      const existingToken = await ReferralToken.findById(id);
      if (existingToken && existingToken.used) {
        return NextResponse.json({ success: false, error: "Cannot delete used tokens" }, { status: 400 });
      }
      return NextResponse.json({ success: false, error: "Token not found" }, { status: 404 });
    }

    await AuditLog.create({
      userId: auth.adminId,
      userType: "admin",
      action: "delete_token",
      details: `Deleted unused referral token with ${token.creditAmount} credits`,
      ipAddress: getClientIp(req),
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Delete token error:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
