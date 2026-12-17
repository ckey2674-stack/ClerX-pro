import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db/mongodb";
import { AppUpdate, AuditLog } from "@/lib/db/models";
import { verifyAdminToken, getClientIp } from "@/lib/server-auth";
import { appUpdateInputSchema, parseJsonBody, validateObjectId } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function PUT(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await verifyAdminToken(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const { id } = await context.params;
    const invalidId = validateObjectId(id, "update ID");
    if (invalidId) return invalidId;

    const parsed = await parseJsonBody(req, appUpdateInputSchema);
    if ("errorResponse" in parsed) return parsed.errorResponse;
    const { game, version, updateUrl, buttonName, isActive, changelog } = parsed.data;

    await connectDB();
    const update = await AppUpdate.findByIdAndUpdate(
      id,
      {
        game,
        version,
        updateUrl,
        buttonName,
        isActive,
        changelog,
        updatedAt: new Date(),
      },
      { new: true }
    );

    if (!update) {
      return NextResponse.json({ success: false, error: "Update not found" }, { status: 404 });
    }

    await AuditLog.create({
      userId: auth.adminId,
      userType: "admin",
      action: "edit_update",
      details: `Edited ${game} app update v${version} (${isActive ? "Active" : "Inactive"})`,
      ipAddress: getClientIp(req),
    });

    return NextResponse.json({ success: true, update });
  } catch (error) {
    console.error("Edit update error:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await verifyAdminToken(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const { id } = await context.params;
    const invalidId = validateObjectId(id, "update ID");
    if (invalidId) return invalidId;

    await connectDB();
    const update = await AppUpdate.findByIdAndDelete(id);

    if (update) {
      await AuditLog.create({
        userId: auth.adminId,
        userType: "admin",
        action: "delete_update",
        details: `Deleted ${update.game} app update v${update.version}`,
        ipAddress: getClientIp(req),
      });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Delete update error:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
