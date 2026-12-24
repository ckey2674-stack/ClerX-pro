import {
  buildDefaultGamePricingPlans,
  computeDiscountPercent,
  roundCredits,
  roundCurrency,
  type GamePricingPlan,
  type PricingGame,
} from "@shared/pricing";
import { GamePricing, PricingMeta } from "@/lib/db/models";
import { broadcastPricingUpdated } from "@/lib/events";

interface RawPricingDoc {
  _id: unknown;
  game: PricingGame;
  days: number;
  label: string;
  marketPriceInr: number;
  resellerCostInr: number;
  credits: number;
  isActive: boolean;
  updatedAt?: Date;
}

function serializePlan(doc: RawPricingDoc): GamePricingPlan {
  const marketPriceInr = roundCurrency(doc.marketPriceInr);
  const resellerCostInr = roundCurrency(doc.resellerCostInr);
  return {
    _id: String(doc._id),
    game: doc.game,
    days: doc.days,
    label: doc.label,
    marketPriceInr,
    resellerCostInr,
    credits: roundCredits(doc.credits),
    discountPercent: computeDiscountPercent(marketPriceInr, resellerCostInr),
    isActive: doc.isActive !== false,
    updatedAt: doc.updatedAt ? new Date(doc.updatedAt).toISOString() : undefined,
  };
}

export async function ensurePricingSeeded(): Promise<void> {
  const meta = await PricingMeta.findOne({ key: "pricing" })
    .select("initialized")
    .lean<{ initialized?: boolean }>();
  if (meta?.initialized) {
    return;
  }

  const existingCount = await GamePricing.countDocuments();
  if (existingCount === 0) {
    const defaults = buildDefaultGamePricingPlans().map((p) => ({
      game: p.game,
      days: p.days,
      label: p.label,
      marketPriceInr: p.marketPriceInr,
      resellerCostInr: p.resellerCostInr,
      credits: p.credits,
      isActive: p.isActive,
      updatedAt: new Date(),
    }));
    try {
      await GamePricing.insertMany(defaults, { ordered: false });
    } catch (err: unknown) {
      // Ignore duplicate key races on concurrent cold-start seeding
      const code = (err as { code?: number })?.code;
      if (code !== 11000) {
        throw err;
      }
    }
  }

  await PricingMeta.findOneAndUpdate(
    { key: "pricing" },
    {
      $setOnInsert: { key: "pricing", version: 1, updatedAt: new Date() },
      $set: { initialized: true },
    },
    { upsert: true, new: true }
  );
}

export async function getPricingRevision(): Promise<{ version: number; updatedAt: string }> {
  await ensurePricingSeeded();
  const meta = await PricingMeta.findOne({ key: "pricing" })
    .select("version updatedAt")
    .lean<{ version?: number; updatedAt?: Date }>();
  return {
    version: meta?.version ?? 1,
    updatedAt: meta?.updatedAt ? new Date(meta.updatedAt).toISOString() : new Date().toISOString(),
  };
}

export async function bumpPricingRevision(): Promise<{ version: number; updatedAt: string }> {
  const updated = await PricingMeta.findOneAndUpdate(
    { key: "pricing" },
    {
      $inc: { version: 1 },
      $set: { initialized: true, updatedAt: new Date() },
    },
    { upsert: true, new: true }
  ).lean<{ version?: number; updatedAt?: Date }>();

  const version = updated?.version ?? 1;
  broadcastPricingUpdated(version);
  return {
    version,
    updatedAt: updated?.updatedAt
      ? new Date(updated.updatedAt).toISOString()
      : new Date().toISOString(),
  };
}

export async function listGamePricingPlans(options?: {
  game?: PricingGame;
  activeOnly?: boolean;
}): Promise<{ plans: GamePricingPlan[]; version: number; updatedAt: string }> {
  await ensurePricingSeeded();

  const filter: Record<string, unknown> = {};
  if (options?.game) {
    filter.game = options.game;
  }
  if (options?.activeOnly) {
    filter.isActive = true;
  }

  const [docs, rev] = await Promise.all([
    GamePricing.find(filter).sort({ game: 1, days: 1 }).lean<RawPricingDoc[]>(),
    getPricingRevision(),
  ]);

  return {
    plans: docs.map(serializePlan),
    version: rev.version,
    updatedAt: rev.updatedAt,
  };
}

export async function getActivePricingPlan(
  game: PricingGame,
  days: number
): Promise<GamePricingPlan | null> {
  await ensurePricingSeeded();
  const doc = await GamePricing.findOne({ game, days, isActive: true }).lean<RawPricingDoc>();
  return doc ? serializePlan(doc) : null;
}
