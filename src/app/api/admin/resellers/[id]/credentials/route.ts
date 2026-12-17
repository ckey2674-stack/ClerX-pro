import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db/mongodb";
import { UserCredential, DeviceRegistration, AuditLog } from "@/lib/db/models";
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
    const credentials = await UserCredential.find({ resellerId: id }).sort({ createdAt: -1 }).limit(20);
    return NextResponse.json(credentials);
  } catch (error) {
    console.error("Get reseller credentials error:", error);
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
    const credentials = await UserCredential.find({ resellerId: id });
    const totalCredsDeleted = credentials.length;

    if (totalCredsDeleted === 0) {
      return NextResponse.json({ success: false, error: "No credentials to delete" }, { status: 400 });
    }

    const credIds = credentials.map((c) => c._id);
    await UserCredential.deleteMany({ resellerId: id });
    await DeviceRegistration.deleteMany({ credentialId: { $in: credIds } });

    await AuditLog.create({
      userId: auth.adminId,
      userType: "admin",
      action: "admin_delete_all_credentials",
      details: `Admin deleted ${totalCredsDeleted} credential(s) for reseller`,
    });

    return NextResponse.json({ success: true, credentialsDeleted: totalCredsDeleted });
  } catch (error) {
    console.error("Admin delete all credentials error:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
