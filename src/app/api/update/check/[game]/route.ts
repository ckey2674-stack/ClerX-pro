import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db/mongodb";
import { AppUpdate } from "@/lib/db/models";
import { gameSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, context: { params: Promise<{ game: string }> }) {
  try {
    const { game } = await context.params;
    const parsedGame = gameSchema.safeParse(game);
    if (!parsedGame.success) {
      return NextResponse.json({ success: false, error: "Invalid game" }, { status: 400 });
    }

    await connectDB();
    const update = await AppUpdate.findOne({ game: parsedGame.data, isActive: true }).sort({
      createdAt: -1,
    });

    if (!update) {
      return NextResponse.json({ success: true, data: { hasUpdate: false } });
    }

    return NextResponse.json({
      success: true,
      data: {
        hasUpdate: true,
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
