import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db/mongodb";
import { checkForcedUpdate } from "@/lib/app-update";
import { ed25519Sign, sha256 } from "@/lib/e2ee-crypto";
import { gameSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

function signUpdatePayload(
  game: string,
  nonce: string,
  required: boolean,
  version: string,
  updateUrl: string,
  buttonName: string,
  changelog: string
): string {
  const clHashHex = sha256(Buffer.from(changelog, "utf8")).toString("hex");
  const msg = `CX-UPD-v1|${game}|${nonce}|${required ? "1" : "0"}|${version}|${updateUrl}|${buttonName}|${clHashHex}`;
  return ed25519Sign(Buffer.from(msg, "utf8")).toString("base64");
}

export async function GET(req: NextRequest, context: { params: Promise<{ game: string }> }) {
  try {
    const { game } = await context.params;
    const parsedGame = gameSchema.safeParse(game);
    if (!parsedGame.success) {
      return NextResponse.json({ success: false, error: "Invalid game" }, { status: 400 });
    }

    const clientVersion = req.nextUrl.searchParams.get("version");
    const rawNonce = req.nextUrl.searchParams.get("nonce")?.trim() || "";
    const nonce = /^[0-9a-fA-F]{16,64}$/.test(rawNonce) ? rawNonce.toLowerCase() : "";

    await connectDB();
    const { updateRequired, update } = await checkForcedUpdate(parsedGame.data, clientVersion);

    if (!update || !updateRequired) {
      const latestVer = update ? update.version : "";
      const sig = signUpdatePayload(parsedGame.data, nonce, false, latestVer, "", "", "");
      return NextResponse.json({
        success: true,
        data: {
          hasUpdate: false,
          updateRequired: false,
          forceUpdate: false,
          ...(nonce ? { nonce } : {}),
          sig,
          ...(update ? { latestVersion: update.version } : {}),
        },
      });
    }

    const btn = update.buttonName || "Update";
    const cl = update.changelog || "";
    const sig = signUpdatePayload(
      parsedGame.data,
      nonce,
      true,
      update.version,
      update.updateUrl,
      btn,
      cl
    );

    return NextResponse.json({
      success: true,
      data: {
        hasUpdate: true,
        updateRequired: true,
        forceUpdate: true,
        version: update.version,
        updateUrl: update.updateUrl,
        buttonName: btn,
        changelog: cl,
        ...(nonce ? { nonce } : {}),
        sig,
      },
    });
  } catch {
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
