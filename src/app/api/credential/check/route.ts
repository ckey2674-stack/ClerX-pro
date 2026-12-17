import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db/mongodb";
import { UserCredential } from "@/lib/db/models";
import { verifyAdminOrResellerAuth } from "@/lib/server-auth";
import { credentialCheckInputSchema, parseJsonBody } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const auth = await verifyAdminOrResellerAuth(req);
    if ("errorResponse" in auth) return auth.errorResponse;

    const parsed = await parseJsonBody(req, credentialCheckInputSchema);
    if ("errorResponse" in parsed) return parsed.errorResponse;
    const { username, game } = parsed.data;

    await connectDB();
    const credential = await UserCredential.findOne({ username, game });

    if (!credential) {
      return NextResponse.json({ success: true, data: { exists: false } });
    }

    const isExpired = credential.expiresAt ? new Date(credential.expiresAt) < new Date() : false;

    return NextResponse.json({
      success: true,
      data: {
        exists: true,
        isActive: credential.isActive,
        isExpired,
        game: credential.game,
      },
    });
  } catch {
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
