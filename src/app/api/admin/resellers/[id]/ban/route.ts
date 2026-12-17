import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db/mongodb";
import { Reseller, AuditLog } from "@/lib/db/models";
import { verifyAdminToken } from "@/lib/server-auth";
import { broadcastCredentialChange } from "@/lib/events";
import { banInputSchema, parseJsonBody, validateObjectId } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await verifyAdminToken(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const { id } = await context.params;
    const invalidId = validateObjectId(id, "reseller ID");
    if (invalidId) return invalidId;

    const parsed = await parseJsonBody(req, banInputSchema);
    if ("errorResponse" in parsed) return parsed.errorResponse;
    const { ban } = parsed.data;

    await connectDB();

    const update: Record<string, unknown> = { isBanned: ban };
    if (ban) {
      update.$inc = { tokenVersion: 1 };
    }

    const reseller = await Reseller.findByIdAndUpdate(id, update, { new: true });

    if (!reseller) {
      return NextResponse.json({ success: false, error: "Reseller not found" }, { status: 404 });
    }

    if (ban) {
      broadcastCredentialChange(id);
    }

    await AuditLog.create({
      userId: auth.adminId,
      userType: "admin",
      action: ban ? "ban_reseller" : "unban_reseller",
      details: `${ban ? "Banned" : "Unbanned"} reseller ${reseller.username}`,
    });

    return NextResponse.json({ success: true, isBanned: reseller.isBanned });
  } catch (error) {
    console.error("Ban reseller error:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
