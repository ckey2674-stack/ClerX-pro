import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db/mongodb";
import { AuditLog } from "@/lib/db/models";
import { verifyAdminToken } from "@/lib/server-auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await verifyAdminToken(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    await connectDB();
    const logs = await AuditLog.find().sort({ createdAt: -1 }).limit(5);
    return NextResponse.json({ success: true, logs });
  } catch (error) {
    console.error("Get recent logs error:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
