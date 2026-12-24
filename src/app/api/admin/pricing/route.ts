import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db/mongodb";
import { AuditLog, GamePricing } from "@/lib/db/models";
import { verifyAdminToken, getClientIp } from "@/lib/server-auth";
import { parseJsonBody, upsertPricingPlanInputSchema } from "@/lib/validation";
import {
  CREDIT_VALUE_INR,
  computeDiscountPercent,
  formatDurationLabel,
  roundCredits,
  roundCurrency,
} from "@shared/pricing";
import { bumpPricingRevision, ensurePricingSeeded, listGamePricingPlans } from "@/lib/pricing-store";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await verifyAdminToken(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    await connectDB();
    const data = await listGamePricingPlans({ activeOnly: false });
    return NextResponse.json(
      {
        success: true,
        creditValueInr: CREDIT_VALUE_INR,
        ...data,
      },
      {
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate",
        },
      }
    );
  } catch (error) {
    console.error("Admin get pricing error:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await verifyAdminToken(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const parsed = await parseJsonBody(req, upsertPricingPlanInputSchema);
    if ("errorResponse" in parsed) return parsed.errorResponse;

    const { game, days, label, marketPriceInr, resellerCostInr, credits, isActive } = parsed.data;
    const cleanLabel = label && label.trim().length > 0 ? label.trim() : formatDurationLabel(days);
    const cleanMarket = roundCurrency(marketPriceInr);
    const cleanReseller = roundCurrency(resellerCostInr);
    const cleanCredits = roundCredits(credits);

    await connectDB();
    await ensurePricingSeeded();

    const saved = await GamePricing.findOneAndUpdate(
      { game, days },
      {
        $set: {
          game,
          days,
          label: cleanLabel,
          marketPriceInr: cleanMarket,
          resellerCostInr: cleanReseller,
          credits: cleanCredits,
          isActive,
          updatedAt: new Date(),
        },
      },
      { upsert: true, new: true, runValidators: true }
    );

    const rev = await bumpPricingRevision();

    await AuditLog.create({
      userId: auth.adminId,
      userType: "admin",
      action: "upsert_pricing_plan",
      details: `Set ${game} ${days}d pricing: MRP ₹${cleanMarket}, Reseller ₹${cleanReseller}, ${cleanCredits} cr (${isActive ? "active" : "inactive"})`,
      ipAddress: getClientIp(req),
    });

    return NextResponse.json({
      success: true,
      version: rev.version,
      updatedAt: rev.updatedAt,
      plan: {
        _id: String(saved._id),
        game: saved.game,
        days: saved.days,
        label: saved.label,
        marketPriceInr: saved.marketPriceInr,
        resellerCostInr: saved.resellerCostInr,
        credits: saved.credits,
        discountPercent: computeDiscountPercent(saved.marketPriceInr, saved.resellerCostInr),
        isActive: saved.isActive,
        updatedAt: saved.updatedAt.toISOString(),
      },
    });
  } catch (error) {
    console.error("Admin upsert pricing error:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
