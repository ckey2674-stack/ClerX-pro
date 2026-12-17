import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db/mongodb";
import { BackupHistory } from "@/lib/db/models";
import { verifyAdminToken } from "@/lib/server-auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await verifyAdminToken(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    await connectDB();
    const backups = await BackupHistory.find().sort({ createdAt: -1 }).limit(50);
    return NextResponse.json({ success: true, backups });
  } catch (error) {
    console.error("Get backup history error:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
