import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db/mongodb";
import { Key } from "@/lib/db/models";
import { verifyResellerToken } from "@/lib/server-auth";
import { resetAllItems } from "@/lib/license-actions";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const auth = await verifyResellerToken(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    await connectDB();
    return await resetAllItems({
      model: Key,
      resellerId: auth.resellerId,
      kind: "key",
      actorId: auth.resellerId,
      userType: "reseller",
      auditAction: "reset_all_keys",
      resellerMessage: "All keys have been reset successfully.",
    });
  } catch (error) {
    console.error("Reset all keys error:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
