import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db/mongodb";
import { Reseller, Key, UserCredential } from "@/lib/db/models";
import { verifyResellerToken } from "@/lib/server-auth";
import { roundCredits } from "@shared/pricing";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await verifyResellerToken(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    await connectDB();
    const resellerId = auth.resellerId;
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const reseller = await Reseller.findById(resellerId);
    if (!reseller) {
      return NextResponse.json({ success: false, error: "Reseller not found" }, { status: 404 });
    }

    if (reseller.isBanned) {
      return NextResponse.json({ isBanned: true });
    }

    const [
      totalKeys,
      activeKeys,
      expiredKeys,
      keysToday,
      totalCredentials,
      activeCredentials,
      expiredCredentials,
    ] = await Promise.all([
      Key.countDocuments({ resellerId }),
      Key.countDocuments({
        resellerId,
        isActive: true,
        $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }],
      }),
      Key.countDocuments({ resellerId, expiresAt: { $lte: new Date() } }),
      Key.countDocuments({ resellerId, createdAt: { $gte: today } }),
      UserCredential.countDocuments({ resellerId }),
      UserCredential.countDocuments({
        resellerId,
        isActive: true,
        $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }],
      }),
      UserCredential.countDocuments({ resellerId, expiresAt: { $lte: new Date() } }),
    ]);

    return NextResponse.json({
      credits: roundCredits(reseller.credits),
      totalKeys,
      activeKeys,
      expiredKeys,
      keysGeneratedToday: keysToday,
      totalCredentials,
      activeCredentials,
      expiredCredentials,
      isBanned: reseller.isBanned,
    });
  } catch (error) {
    console.error("Reseller stats error:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
