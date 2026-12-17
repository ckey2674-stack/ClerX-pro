import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db/mongodb";
import { checkForcedUpdate } from "@/lib/app-update";
import { gameSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, context: { params: Promise<{ game: string }> }) {
  try {
    const { game } = await context.params;
    const parsedGame = gameSchema.safeParse(game);
    if (!parsedGame.success) {
      return NextResponse.json({ success: false, error: "Invalid game" }, { status: 400 });
    }

    const clientVersion = req.nextUrl.searchParams.get("version");

    await connectDB();
    const { updateRequired, update } = await checkForcedUpdate(parsedGame.data, clientVersion);

    if (!update || !updateRequired) {
      return NextResponse.json({
        success: true,
        data: {
          hasUpdate: false,
          updateRequired: false,
          forceUpdate: false,
          ...(update ? { latestVersion: update.version } : {}),
        },
      });
    }

    return NextResponse.json({
      success: true,
      data: {
        hasUpdate: true,
        updateRequired: true,
        forceUpdate: true,
        version: update.version,
        updateUrl: update.updateUrl,
        buttonName: update.buttonName || "Update",
        changelog: update.changelog,
      },
    });
  } catch {
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
