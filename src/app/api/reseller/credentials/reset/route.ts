import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { connectDB } from "@/lib/db/mongodb";
import { UserCredential } from "@/lib/db/models";
import { verifyResellerToken } from "@/lib/server-auth";
import { resetSingleItem } from "@/lib/license-actions";
import { parseJsonBody, validateObjectId } from "@/lib/validation";

export const dynamic = "force-dynamic";

const resetByCredSchema = z
  .object({
    username: z.string().trim().min(1).max(128).optional(),
    credentialId: z.string().trim().min(1).max(64).optional(),
  })
  .refine((v) => Boolean(v.username || v.credentialId), {
    message: "Either username or credentialId is required",
  });

export async function POST(req: NextRequest) {
  const auth = await verifyResellerToken(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const parsed = await parseJsonBody(req, resetByCredSchema);
    if ("errorResponse" in parsed) return parsed.errorResponse;
    const { username, credentialId } = parsed.data;

    await connectDB();

    let resolvedId = credentialId;
    if (resolvedId) {
      const invalidId = validateObjectId(resolvedId, "credential ID");
      if (invalidId) return invalidId;
    } else if (username) {
      const credDoc = await UserCredential.findOne({
        username,
        resellerId: auth.resellerId,
      }).select("_id");
      if (!credDoc) {
        return NextResponse.json({ success: false, error: "Credential not found" }, { status: 404 });
      }
      resolvedId = credDoc._id.toString();
    }

    return await resetSingleItem({
      model: UserCredential,
      resellerId: auth.resellerId,
      itemId: resolvedId!,
      kind: "credential",
      actorId: auth.resellerId,
      userType: "reseller",
      auditAction: "reset_credential",
      resellerMessage: "Credential has been reset successfully. Device bindings removed.",
    });
  } catch (error) {
    console.error("Reset credential by username error:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
