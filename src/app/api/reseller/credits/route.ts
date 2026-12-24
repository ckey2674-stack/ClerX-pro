import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db/mongodb";
import { Reseller } from "@/lib/db/models";
import { verifyResellerToken } from "@/lib/server-auth";
import { roundCredits } from "@shared/pricing";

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
    return NextResponse.json({ credits: roundCredits(reseller.credits) });
  } catch {
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
