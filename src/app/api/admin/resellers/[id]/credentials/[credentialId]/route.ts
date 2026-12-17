import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db/mongodb";
import { UserCredential, DeviceRegistration, AuditLog } from "@/lib/db/models";
import { verifyAdminToken } from "@/lib/server-auth";
import { validateObjectId } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string; credentialId: string }> }
) {
  const auth = await verifyAdminToken(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const { id, credentialId } = await context.params;
    const invalidId = validateObjectId(id, "reseller ID") || validateObjectId(credentialId, "credential ID");
    if (invalidId) return invalidId;

    await connectDB();
    const credential = await UserCredential.findOne({ _id: credentialId, resellerId: id });
    if (!credential) {
      return NextResponse.json({ success: false, error: "Credential not found" }, { status: 404 });
    }

    await UserCredential.findByIdAndDelete(credentialId);
    await DeviceRegistration.deleteMany({ credentialId });

    await AuditLog.create({
      userId: auth.adminId,
      userType: "admin",
      action: "admin_delete_credential",
      details: `Admin deleted credential ${credential.username}`,
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Admin delete credential error:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
