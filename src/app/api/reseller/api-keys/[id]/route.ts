import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db/mongodb";
import { ResellerApiKey, AuditLog } from "@/lib/db/models";
import { verifyResellerToken } from "@/lib/server-auth";
import { validateObjectId } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function DELETE(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await verifyResellerToken(req, { allowApiKey: false });
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const { id } = await context.params;
    const invalidId = validateObjectId(id, "API key ID");
    if (invalidId) return invalidId;

    await connectDB();
    const deleted = await ResellerApiKey.findOneAndDelete({
      _id: id,
      resellerId: auth.resellerId,
    });

    if (!deleted) {
      return NextResponse.json({ success: false, error: "API key not found" }, { status: 404 });
    }

    await AuditLog.create({
      userId: auth.resellerId,
      userType: "reseller",
      action: "revoke_api_key",
      details: `Revoked reseller API key "${deleted.name}" (${deleted.keyPrefix})`,
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Delete reseller API key error:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
