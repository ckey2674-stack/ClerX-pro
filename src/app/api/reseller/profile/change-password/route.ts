import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { connectDB } from "@/lib/db/mongodb";
import { Reseller, AuditLog } from "@/lib/db/models";
import { verifyResellerToken } from "@/lib/server-auth";
import { broadcastCredentialChange } from "@/lib/events";
import { changePasswordInputSchema, parseJsonBody } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const auth = await verifyResellerToken(req, { allowApiKey: false });
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const parsed = await parseJsonBody(req, changePasswordInputSchema);
    if ("errorResponse" in parsed) return parsed.errorResponse;
    const { currentPassword, newPassword } = parsed.data;

    await connectDB();
    const reseller = await Reseller.findById(auth.resellerId);
    if (!reseller) {
      return NextResponse.json({ success: false, error: "Reseller not found" }, { status: 404 });
    }

    const isValidPassword = await bcrypt.compare(currentPassword, reseller.password);
    if (!isValidPassword) {
      return NextResponse.json(
        { success: false, error: "Current password is incorrect" },
        { status: 401 }
      );
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);

    await Reseller.findByIdAndUpdate(auth.resellerId, {
      password: hashedPassword,
      $inc: { tokenVersion: 1 },
    });

    broadcastCredentialChange(auth.resellerId);

    await AuditLog.create({
      userId: auth.resellerId,
      userType: "reseller",
      action: "change_password",
      details: `Password changed for account ${reseller.username}`,
    });

    return NextResponse.json({
      success: true,
      message: "Password changed successfully. Please login again with your new password.",
      forceLogout: true,
    });
  } catch (error) {
    console.error("Change password error:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
