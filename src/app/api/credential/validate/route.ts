import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db/mongodb";
import { validateCredentialLicense } from "@/lib/license-validation";
import { verifyAdminOrResellerAuth } from "@/lib/server-auth";
import { credentialValidationInputSchema, parseJsonBody } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const auth = await verifyAdminOrResellerAuth(req);
    if ("errorResponse" in auth) return auth.errorResponse;

    const parsed = await parseJsonBody(req, credentialValidationInputSchema);
    if ("errorResponse" in parsed) return parsed.errorResponse;
    const { username, password, deviceId, game } = parsed.data;

    await connectDB();

    const result = await validateCredentialLicense({ username, password, deviceId, game });
    if (!result.ok) {
      return NextResponse.json({ success: false, error: result.error }, { status: result.status });
    }

    return NextResponse.json({
      success: true,
      data: {
        valid: true,
        expiresAt: result.expiresAt,
        remainingDays: result.remainingDays,
        product: result.product,
        game: result.game,
        deviceLimit: result.deviceLimit,
        devicesUsed: result.devicesUsed,
      },
    });
  } catch (error) {
    console.error("Validate credential error:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
