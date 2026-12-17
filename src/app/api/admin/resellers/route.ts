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
    const resellers = await Reseller.find().sort({ createdAt: -1 });

    const resellersWithCounts = await Promise.all(
      resellers.map(async (r) => {
        const [keyCount, credentialCount] = await Promise.all([
          Key.countDocuments({ resellerId: r._id }),
          UserCredential.countDocuments({ resellerId: r._id }),
        ]);
        return {
          _id: r._id,
          username: r.username,
          credits: r.credits,
          isActive: r.isActive,
          isBanned: r.isBanned,
          referralTokenUsed: r.referralTokenUsed,
          createdAt: r.createdAt,
          keyCount,
          credentialCount,
        };
      })
    );

    return NextResponse.json(resellersWithCounts);
  } catch (error) {
    console.error("Get resellers error:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
