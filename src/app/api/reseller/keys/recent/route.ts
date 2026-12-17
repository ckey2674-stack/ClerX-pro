import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db/mongodb";
import { Key } from "@/lib/db/models";
import { verifyResellerToken } from "@/lib/server-auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await verifyResellerToken(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    await connectDB();
    const keys = await Key.find({ resellerId: auth.resellerId }).sort({ createdAt: -1 }).limit(5);
    return NextResponse.json(keys);
  } catch (error) {
    console.error("Get recent keys error:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
