import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db/mongodb";
import { Key, DeviceRegistration, AuditLog } from "@/lib/db/models";
import { verifyAdminToken } from "@/lib/server-auth";
import { validateObjectId } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await verifyAdminToken(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const { id } = await context.params;
    const invalidId = validateObjectId(id, "reseller ID");
    if (invalidId) return invalidId;

    await connectDB();
    const keys = await Key.find({ resellerId: id }).sort({ createdAt: -1 }).limit(20);
    return NextResponse.json(keys);
  } catch (error) {
    console.error("Get reseller keys error:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await verifyAdminToken(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const { id } = await context.params;
    const invalidId = validateObjectId(id, "reseller ID");
    if (invalidId) return invalidId;

    await connectDB();
    const keys = await Key.find({ resellerId: id });
    const totalKeysDeleted = keys.length;

    if (totalKeysDeleted === 0) {
      return NextResponse.json({ success: false, error: "No keys to delete" }, { status: 400 });
    }

    const keyIds = keys.map((k) => k._id);
    await Key.deleteMany({ resellerId: id });
    await DeviceRegistration.deleteMany({ keyId: { $in: keyIds } });

    await AuditLog.create({
      userId: auth.adminId,
      userType: "admin",
      action: "admin_delete_all_keys",
      details: `Admin deleted ${totalKeysDeleted} key(s) for reseller`,
    });

    return NextResponse.json({ success: true, keysDeleted: totalKeysDeleted });
  } catch (error) {
    console.error("Admin delete all keys error:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
