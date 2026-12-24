import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db/mongodb";
import { AuditLog, GamePricing } from "@/lib/db/models";
import { verifyAdminToken, getClientIp } from "@/lib/server-auth";
import {
  parseJsonBody,
  updatePricingPlanInputSchema,
  validateObjectId,
} from "@/lib/validation";
import {
  CREDIT_VALUE_INR,
  computeDiscountPercent,
  formatDurationLabel,
  roundCredits,
  roundCurrency,
} from "@shared/pricing";
import { bumpPricingRevision, ensurePricingSeeded } from "@/lib/pricing-store";

export const dynamic = "force-dynamic";

export async function PUT(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await verifyAdminToken(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const { id } = await context.params;
    const invalidId = validateObjectId(id, "pricing plan ID");
    if (invalidId) return invalidId;

    const parsed = await parseJsonBody(req, updatePricingPlanInputSchema);
    if ("errorResponse" in parsed) return parsed.errorResponse;

    await connectDB();
    await ensurePricingSeeded();

    const existing = await GamePricing.findById(id);
    if (!existing) {
      return NextResponse.json({ success: false, error: "Pricing plan not found" }, { status: 404 });
    }

    const nextGame = parsed.data.game ?? existing.game;
    const nextDays = parsed.data.days ?? existing.days;
    const nextMarket =
      parsed.data.marketPriceInr !== undefined
        ? roundCurrency(parsed.data.marketPriceInr)
        : roundCurrency(existing.marketPriceInr);
    const nextReseller =
      parsed.data.resellerCostInr !== undefined
        ? roundCurrency(parsed.data.resellerCostInr)
        : roundCurrency(existing.resellerCostInr);
    const nextCredits =
      parsed.data.credits !== undefined
        ? roundCredits(parsed.data.credits)
        : parsed.data.resellerCostInr !== undefined
          ? roundCredits(nextReseller / CREDIT_VALUE_INR)
          : roundCredits(existing.credits);
    const nextLabel =
      parsed.data.label !== undefined
        ? parsed.data.label.trim() || formatDurationLabel(nextDays)
        : parsed.data.days !== undefined && existing.label === formatDurationLabel(existing.days)
          ? formatDurationLabel(nextDays)
          : existing.label;
    const nextActive =
      parsed.data.isActive !== undefined ? parsed.data.isActive : existing.isActive;

    try {
      const updated = await GamePricing.findByIdAndUpdate(
        id,
        {
          $set: {
            game: nextGame,
            days: nextDays,
            label: nextLabel,
            marketPriceInr: nextMarket,
            resellerCostInr: nextReseller,
            credits: nextCredits,
            isActive: nextActive,
            updatedAt: new Date(),
          },
        },
        { new: true, runValidators: true }
      );

      if (!updated) {
        return NextResponse.json({ success: false, error: "Pricing plan not found" }, { status: 404 });
      }

      const rev = await bumpPricingRevision();

      await AuditLog.create({
        userId: auth.adminId,
        userType: "admin",
        action: "update_pricing_plan",
        details: `Updated ${updated.game} ${updated.days}d pricing: MRP ₹${updated.marketPriceInr}, Reseller ₹${updated.resellerCostInr}, ${updated.credits} cr (${updated.isActive ? "active" : "inactive"})`,
        ipAddress: getClientIp(req),
      });

      return NextResponse.json({
        success: true,
        version: rev.version,
        updatedAt: rev.updatedAt,
        plan: {
          _id: String(updated._id),
          game: updated.game,
          days: updated.days,
          label: updated.label,
          marketPriceInr: updated.marketPriceInr,
          resellerCostInr: updated.resellerCostInr,
          credits: updated.credits,
          discountPercent: computeDiscountPercent(updated.marketPriceInr, updated.resellerCostInr),
          isActive: updated.isActive,
          updatedAt: updated.updatedAt.toISOString(),
        },
      });
    } catch (err: unknown) {
      if ((err as { code?: number })?.code === 11000) {
        return NextResponse.json(
          { success: false, error: `A pricing plan for ${nextGame} (${nextDays}d) already exists` },
          { status: 400 }
        );
      }
      throw err;
    }
  } catch (error) {
    console.error("Admin update pricing error:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await verifyAdminToken(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const { id } = await context.params;
    const invalidId = validateObjectId(id, "pricing plan ID");
    if (invalidId) return invalidId;

    await connectDB();
    await ensurePricingSeeded();

    const deleted = await GamePricing.findByIdAndDelete(id);
    if (!deleted) {
      return NextResponse.json({ success: false, error: "Pricing plan not found" }, { status: 404 });
    }

    const rev = await bumpPricingRevision();

    await AuditLog.create({
      userId: auth.adminId,
      userType: "admin",
      action: "delete_pricing_plan",
      details: `Deleted ${deleted.game} ${deleted.days}d pricing plan`,
      ipAddress: getClientIp(req),
    });

    return NextResponse.json({
      success: true,
      version: rev.version,
      updatedAt: rev.updatedAt,
    });
  } catch (error) {
    console.error("Admin delete pricing error:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
