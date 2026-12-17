import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db/mongodb";
import { Key } from "@/lib/db/models";
import { verifyResellerToken } from "@/lib/server-auth";
import { validateObjectId } from "@/lib/validation";
import { resetSingleItem } from "@/lib/license-actions";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await verifyResellerToken(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    await connectDB();
    const { id } = await context.params;
    const invalidId = validateObjectId(id, "item ID");
    if (invalidId) return invalidId;
    return await resetSingleItem({
      model: Key,
      resellerId: auth.resellerId,
      itemId: id,
      kind: "key",
      actorId: auth.resellerId,
      userType: "reseller",
      auditAction: "reset_key",
      resellerMessage: "Key has been reset successfully. Device bindings removed.",
    });
  } catch (error) {
    console.error("Reset key error:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
