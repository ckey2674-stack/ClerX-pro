import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db/mongodb";
import { Reseller, Key, UserCredential } from "@/lib/db/models";
import { verifyAdminToken } from "@/lib/server-auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await verifyAdminToken(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    await connectDB();
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const [
      totalResellers,
      activeResellers,
      totalKeys,
      activeKeys,
      totalCredentials,
      activeCredentials,
      resellersWithCredits,
      keysToday,
    ] = await Promise.all([
      Reseller.countDocuments(),
      Reseller.countDocuments({ isActive: true, isBanned: false }),
      Key.countDocuments(),
      Key.countDocuments({ isActive: true, expiresAt: { $gt: new Date() } }),
      UserCredential.countDocuments(),
      UserCredential.countDocuments({ isActive: true, expiresAt: { $gt: new Date() } }),
      Reseller.aggregate([{ $group: { _id: null, total: { $sum: "$credits" } } }]),
      Key.countDocuments({ createdAt: { $gte: today } }),
    ]);

    return NextResponse.json({
      totalResellers,
      activeResellers,
      totalKeys,
      activeKeys,
      totalCredentials,
      activeCredentials,
      totalCreditsDistributed: resellersWithCredits[0]?.total || 0,
      keysGeneratedToday: keysToday,
    });
  } catch (error) {
    console.error("Stats error:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
