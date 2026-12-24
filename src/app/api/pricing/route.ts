import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db/mongodb";
import { CREDIT_VALUE_INR, PRICING_GAMES, type PricingGame } from "@shared/pricing";
import { listGamePricingPlans } from "@/lib/pricing-store";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await connectDB();
    const gameParam = req.nextUrl.searchParams.get("game");
    const game =
      gameParam && (PRICING_GAMES as readonly string[]).includes(gameParam)
        ? (gameParam as PricingGame)
        : undefined;

    const { plans, version, updatedAt } = await listGamePricingPlans({
      game,
      activeOnly: true,
    });

    return NextResponse.json(
      {
        success: true,
        version,
        updatedAt,
        creditValueInr: CREDIT_VALUE_INR,
        plans,
      },
      {
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate",
        },
      }
    );
  } catch (error) {
    console.error("Get pricing error:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
