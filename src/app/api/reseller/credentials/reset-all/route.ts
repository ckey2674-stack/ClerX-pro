import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db/mongodb";
import { UserCredential } from "@/lib/db/models";
import { verifyResellerToken } from "@/lib/server-auth";
import { resetAllItems } from "@/lib/license-actions";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const auth = await verifyResellerToken(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    await connectDB();
    return await resetAllItems({
      model: UserCredential,
      resellerId: auth.resellerId,
      kind: "credential",
      actorId: auth.resellerId,
      userType: "reseller",
      auditAction: "reset_all_credentials",
      resellerMessage: "All credentials have been reset successfully.",
    });
  } catch (error) {
    console.error("Reset all credentials error:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
