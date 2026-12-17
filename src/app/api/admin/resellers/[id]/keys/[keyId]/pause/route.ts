import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db/mongodb";
import { Key } from "@/lib/db/models";
import { verifyAdminToken } from "@/lib/server-auth";
import { validateObjectId } from "@/lib/validation";
import { pauseSingleItem } from "@/lib/license-actions";

export const dynamic = "force-dynamic";

export async function POST(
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
    return await pauseSingleItem({
      model: Key,
      resellerId: id,
      itemId: keyId,
      kind: "key",
      actorId: auth.adminId,
      userType: "admin",
      auditAction: "admin_pause_key",
    });
  } catch (error) {
    console.error("Admin pause key error:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
