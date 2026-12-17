import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db/mongodb";
import { UserCredential } from "@/lib/db/models";
import { verifyAdminToken } from "@/lib/server-auth";
import { validateObjectId } from "@/lib/validation";
import { unpauseAllItems } from "@/lib/license-actions";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await verifyAdminToken(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    await connectDB();
    const { id } = await context.params;
    const invalidId = validateObjectId(id, "reseller ID");
    if (invalidId) return invalidId;
    return await unpauseAllItems({
      model: UserCredential,
      resellerId: id,
      kind: "credential",
      actorId: auth.adminId,
      userType: "admin",
      auditAction: "admin_unpause_all_credentials",
    });
  } catch (error) {
    console.error("Admin unpause all credentials error:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
