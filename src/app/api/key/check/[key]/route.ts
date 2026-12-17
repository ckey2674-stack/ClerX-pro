import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db/mongodb";
import { Key } from "@/lib/db/models";
import { verifyAdminOrResellerAuth } from "@/lib/server-auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, context: { params: Promise<{ key: string }> }) {
  try {
    const auth = await verifyAdminOrResellerAuth(req);
    if ("errorResponse" in auth) return auth.errorResponse;

    await connectDB();
    const { key: keyParam } = await context.params;
    const key = await Key.findOne({ keyValue: keyParam });

    if (!key) {
      return NextResponse.json({ success: true, data: { exists: false } });
    }

    const isExpired = key.expiresAt ? new Date(key.expiresAt) < new Date() : false;

    return NextResponse.json({
      success: true,
      data: {
        exists: true,
        isActive: key.isActive,
        isExpired,
        game: key.game,
      },
    });
  } catch {
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
