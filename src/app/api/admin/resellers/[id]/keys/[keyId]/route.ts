import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db/mongodb";
import { Key, DeviceRegistration, AuditLog } from "@/lib/db/models";
import { verifyAdminToken } from "@/lib/server-auth";
import { validateObjectId } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string; keyId: string }> }
) {
  const auth = await verifyAdminToken(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    await connectDB();
    const { id, keyId } = await context.params;
    const invalidId = validateObjectId(id, "reseller ID") || validateObjectId(keyId, "key ID");
    if (invalidId) return invalidId;
    const key = await Key.findOne({ _id: keyId, resellerId: id });
    if (!key) {
      return NextResponse.json({ success: false, error: "Key not found" }, { status: 404 });
    }

    await Key.findByIdAndDelete(keyId);
    await DeviceRegistration.deleteMany({ keyId });

    await AuditLog.create({
      userId: auth.adminId,
      userType: "admin",
      action: "admin_delete_key",
      details: `Admin deleted key ${key.keyValue}`,
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Admin delete key error:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
