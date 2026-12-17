import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { connectDB } from "@/lib/db/mongodb";
import { Key } from "@/lib/db/models";
import { verifyResellerToken } from "@/lib/server-auth";
import { resetSingleItem } from "@/lib/license-actions";
import { parseJsonBody, validateObjectId } from "@/lib/validation";

export const dynamic = "force-dynamic";

const resetByKeySchema = z
  .object({
    key: z.string().trim().min(1).max(128).optional(),
    keyId: z.string().trim().min(1).max(64).optional(),
  })
  .refine((v) => Boolean(v.key || v.keyId), {
    message: "Either key or keyId is required",
  });

export async function POST(req: NextRequest) {
  const auth = await verifyResellerToken(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const parsed = await parseJsonBody(req, resetByKeySchema);
    if ("errorResponse" in parsed) return parsed.errorResponse;
    const { key, keyId } = parsed.data;

    await connectDB();

    let resolvedId = keyId;
    if (resolvedId) {
      const invalidId = validateObjectId(resolvedId, "key ID");
      if (invalidId) return invalidId;
    } else if (key) {
      const keyDoc = await Key.findOne({ keyValue: key, resellerId: auth.resellerId }).select("_id");
      if (!keyDoc) {
        return NextResponse.json({ success: false, error: "Key not found" }, { status: 404 });
      }
      resolvedId = keyDoc._id.toString();
    }

    return await resetSingleItem({
      model: Key,
      resellerId: auth.resellerId,
      itemId: resolvedId!,
      kind: "key",
      actorId: auth.resellerId,
      userType: "reseller",
      auditAction: "reset_key",
      resellerMessage: "Key has been reset successfully. Device bindings removed.",
    });
  } catch (error) {
    console.error("Reset key by value error:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
