import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db/mongodb";
import { Reseller } from "@/lib/db/models";
import { verifyResellerToken } from "@/lib/server-auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await verifyResellerToken(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    await connectDB();
    const reseller = await Reseller.findById(auth.resellerId);

    if (!reseller) {
      return NextResponse.json({ success: false, error: "Reseller not found" }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      profile: {
        id: reseller._id,
        username: reseller.username,
        credits: reseller.credits,
        referralTokenUsed: reseller.referralTokenUsed,
        createdAt: reseller.createdAt,
        isActive: reseller.isActive,
        isBanned: reseller.isBanned,
      },
    });
  } catch (error) {
    console.error("Get profile error:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
