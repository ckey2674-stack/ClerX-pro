import { NextRequest, NextResponse } from "next/server";
import { verifyResellerToken } from "@/lib/server-auth";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const auth = await verifyResellerToken(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  return NextResponse.json(
    { success: false, error: "Only administrators can pause or unpause licenses." },
    { status: 403 }
  );
}
