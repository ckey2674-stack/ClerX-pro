import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db/mongodb";
import { UserCredential } from "@/lib/db/models";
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
      model: UserCredential,
      resellerId: auth.resellerId,
      itemId: id,
      kind: "credential",
      actorId: auth.resellerId,
      userType: "reseller",
      auditAction: "reset_credential",
      resellerMessage: "Credential has been reset successfully. Device bindings removed.",
    });
  } catch (error) {
    console.error("Reset credential error:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
