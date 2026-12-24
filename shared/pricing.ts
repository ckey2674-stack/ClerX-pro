export const PRODUCTS = ["ClerX Pro root", "ClerX Evo"] as const;
export type ProductName = (typeof PRODUCTS)[number];
export const DEFAULT_PRODUCT: ProductName = "ClerX Pro root";

export const ALLOWED_EXPIRY_DAYS = [1, 3, 7, 30] as const;
export type AllowedExpiryDays = (typeof ALLOWED_EXPIRY_DAYS)[number];

// Market price is ₹30/day (1d=₹30, 3d=₹90, 7d=₹210, 30d=₹900).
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

export function getPlanForDays(days: number): PricingPlan | null {
  if (days === 1 || days === 3 || days === 7 || days === 30) {
    return RESELLER_PRICING_PLANS[days];
  }
  return null;
}

export function calculateGenerationCost(days: number, quantity: number) {
  const plan = getPlanForDays(days) ?? RESELLER_PRICING_PLANS[1];
  const safeQty = Math.max(1, Math.floor(quantity || 1));
  return {
    unitCredits: plan.credits,
    totalCredits: plan.credits * safeQty,
    unitResellerInr: plan.resellerCostInr,
    totalResellerInr: plan.resellerCostInr * safeQty,
    unitMarketInr: plan.marketPriceInr,
    totalMarketInr: plan.marketPriceInr * safeQty,
    savingsInr: (plan.marketPriceInr - plan.resellerCostInr) * safeQty,
    discountPercent: plan.discountPercent,
  };
}
