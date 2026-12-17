import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db/mongodb";
import { Key, UserCredential } from "@/lib/db/models";
import { verifyAdminToken } from "@/lib/server-auth";
import { pauseAllGlobal } from "@/lib/license-actions";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const auth = await verifyAdminToken(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    await connectDB();
    return await pauseAllGlobal(Key, UserCredential, auth.adminId);
  } catch (error) {
    console.error("Global pause all error:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
