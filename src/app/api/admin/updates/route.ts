import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db/mongodb";
import { AppUpdate, AuditLog } from "@/lib/db/models";
import { verifyAdminToken, getClientIp } from "@/lib/server-auth";
import { appUpdateInputSchema, parseJsonBody } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await verifyAdminToken(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    await connectDB();
    const updates = await AppUpdate.find().sort({ createdAt: -1 });
    return NextResponse.json(updates);
  } catch (error) {
    console.error("Get updates error:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await verifyAdminToken(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const parsed = await parseJsonBody(req, appUpdateInputSchema);
    if ("errorResponse" in parsed) return parsed.errorResponse;
    const { game, version, updateUrl, buttonName, isActive, changelog } = parsed.data;

    await connectDB();
    const update = await AppUpdate.create({
      game,
      version,
      updateUrl,
      buttonName,
      isActive,
      changelog,
    });

    await AuditLog.create({
      userId: auth.adminId,
      userType: "admin",
      action: "create_update",
      details: `Created ${game} app update v${version} (${isActive ? "Active" : "Inactive"})`,
      ipAddress: getClientIp(req),
    });

    return NextResponse.json({ success: true, update });
  } catch (error) {
    console.error("Create update error:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
