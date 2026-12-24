export const PRODUCTS = ["ClerX Pro root", "ClerX Evo"] as const;
export type ProductName = (typeof PRODUCTS)[number];
export const DEFAULT_PRODUCT: ProductName = "ClerX Pro root";

export const PRICING_GAMES = ["FREE_FIRE", "EVO_REBORN", "BGMI"] as const;
export type PricingGame = (typeof PRICING_GAMES)[number];

export const GAME_PRODUCT_MAP: Record<PricingGame, ProductName> = {
  FREE_FIRE: "ClerX Pro root",
  EVO_REBORN: "ClerX Evo",
  BGMI: "ClerX Pro root",
};

export const GAME_DISPLAY_NAMES: Record<PricingGame, string> = {
  FREE_FIRE: "FREE FIRE",
  EVO_REBORN: "EVO REBORN",
  BGMI: "BGMI",
};

export const ALLOWED_EXPIRY_DAYS = [1, 3, 7, 30] as const;
export type AllowedExpiryDays = (typeof ALLOWED_EXPIRY_DAYS)[number];

// Default market price is ₹30/day (1d=₹30, 3d=₹90, 7d=₹210, 30d=₹900).
// Reseller credit rate: 1 Credit = ₹15 (50% reseller discount off market price).
export const MARKET_RATE_PER_DAY_INR = 30;
export const CREDIT_VALUE_INR = 15;
export const RESELLER_DISCOUNT_PERCENT = 50;

export interface PricingPlan {
  days: AllowedExpiryDays;
  label: string;
  marketPriceInr: number;
  credits: number;
  resellerCostInr: number;
  discountPercent: number;
}

export interface GamePricingPlan {
  _id?: string;
  game: PricingGame;
  days: number;
  label: string;
  marketPriceInr: number;
  resellerCostInr: number;
  credits: number;
  discountPercent: number;
  isActive: boolean;
  updatedAt?: string;
}

export const RESELLER_PRICING_PLANS: Record<AllowedExpiryDays, PricingPlan> = {
  1: {
    days: 1,
    label: "1 Day",
    marketPriceInr: 30,
    credits: 1,
    resellerCostInr: 15,
    discountPercent: 50,
  },
  3: {
    days: 3,
    label: "3 Days",
    marketPriceInr: 90,
    credits: 3,
    resellerCostInr: 45,
    discountPercent: 50,
  },
  7: {
    days: 7,
    label: "7 Days",
    marketPriceInr: 210,
    credits: 7,
    resellerCostInr: 105,
    discountPercent: 50,
  },
  30: {
    days: 30,
    label: "30 Days (1 Month)",
    marketPriceInr: 900,
    credits: 30,
    resellerCostInr: 450,
    discountPercent: 50,
  },
};

export function roundCredits(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.round(value * 100) / 100);
}

export function roundCurrency(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.round(value * 100) / 100);
}

export function formatDurationLabel(days: number): string {
  const safeDays = Math.max(1, Math.floor(days || 1));
  if (safeDays === 1) return "1 Day";
  if (safeDays === 30) return "30 Days (1 Month)";
  return `${safeDays} Days`;
}

export function computeDiscountPercent(marketPriceInr: number, resellerCostInr: number): number {
  if (!Number.isFinite(marketPriceInr) || marketPriceInr <= 0) return 0;
  const pct = ((marketPriceInr - resellerCostInr) / marketPriceInr) * 100;
  return Math.max(0, Math.min(100, Math.round(pct)));
}

export function buildDefaultGamePricingPlans(): GamePricingPlan[] {
  const plans: GamePricingPlan[] = [];
  for (const game of PRICING_GAMES) {
    for (const days of ALLOWED_EXPIRY_DAYS) {
      const base = RESELLER_PRICING_PLANS[days];
      plans.push({
        game,
        days: base.days,
        label: base.label,
        marketPriceInr: base.marketPriceInr,
        resellerCostInr: base.resellerCostInr,
        credits: base.credits,
        discountPercent: computeDiscountPercent(base.marketPriceInr, base.resellerCostInr),
        isActive: true,
      });
    }
  }
  return plans;
}

export function getPlanForDays(days: number): PricingPlan | null {
  if (days === 1 || days === 3 || days === 7 || days === 30) {
    return RESELLER_PRICING_PLANS[days];
  }
  return null;
}

export function calculatePlanCost(
  plan: Pick<GamePricingPlan, "marketPriceInr" | "resellerCostInr" | "credits">,
  quantity: number
) {
  const safeQty = Math.max(1, Math.floor(quantity || 1));
  const unitCredits = roundCredits(plan.credits);
  const totalCredits = roundCredits(unitCredits * safeQty);
  const unitResellerInr = roundCurrency(plan.resellerCostInr);
  const totalResellerInr = roundCurrency(unitResellerInr * safeQty);
  const unitMarketInr = roundCurrency(plan.marketPriceInr);
  const totalMarketInr = roundCurrency(unitMarketInr * safeQty);
  const savingsInr = roundCurrency(Math.max(0, totalMarketInr - totalResellerInr));
  const discountPercent = computeDiscountPercent(unitMarketInr, unitResellerInr);
  return {
    unitCredits,
    totalCredits,
    unitResellerInr,
    totalResellerInr,
    unitMarketInr,
    totalMarketInr,
    savingsInr,
    discountPercent,
  };
}

export function calculateGenerationCost(days: number, quantity: number) {
  const plan = getPlanForDays(days) ?? RESELLER_PRICING_PLANS[1];
  return calculatePlanCost(plan, quantity);
}
