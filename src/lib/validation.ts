import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { z } from "zod";
import { MAX_CREDITS } from "@/lib/db/models";
import { PRODUCTS, DEFAULT_PRODUCT } from "@shared/pricing";

import { GAMES, type GameType } from "@shared/schema";

export const gameSchema = z.enum(GAMES);
export const productSchema = z.enum(PRODUCTS).default(DEFAULT_PRODUCT);
export const expiryDaysPlanSchema = z.union([z.literal(1), z.literal(3), z.literal(7), z.literal(30)]);

export const loginInputSchema = z.object({
  username: z.string().trim().min(1, "Username is required").max(128),
  password: z.string().min(1, "Password is required").max(256),
});

export const registerInputSchema = z.object({
  username: z.string().trim().min(3, "Username must be at least 3 characters").max(64),
  password: z.string().min(6, "Password must be at least 6 characters").max(256),
  referralToken: z.string().trim().min(1, "Referral token is required").max(128),
});

export const creditAmountSchema = z.object({
  amount: z.number().int().min(1, "Invalid amount").max(MAX_CREDITS),
});

export const banInputSchema = z.object({
  ban: z.boolean(),
});

export const generateKeysInputSchema = z.object({
  product: productSchema,
  game: z.enum(["FREE_FIRE", "EVO_REBORN"]),
  deviceLimit: z.literal(1),
  expiryDays: expiryDaysPlanSchema,
  numberOfKeys: z.number().int().min(1).max(100).default(1),
  customKey: z.string().trim().min(1).max(128).optional().or(z.literal("")),
});

export const generateCredentialsInputSchema = z.object({
  product: productSchema,
  game: z.enum(["FREE_FIRE", "EVO_REBORN"]),
  deviceLimit: z.literal(1),
  expiryDays: expiryDaysPlanSchema,
  numberOfCredentials: z.number().int().min(1).max(100).default(1),
  customUsername: z.string().trim().min(1).max(64).optional().or(z.literal("")),
  customPassword: z.string().min(1).max(128).optional().or(z.literal("")),
});

export const changeUsernameInputSchema = z.object({
  currentPassword: z.string().min(1, "Current password is required").max(256),
  newUsername: z.string().trim().min(3, "Username must be at least 3 characters").max(64),
});

export const changePasswordInputSchema = z.object({
  currentPassword: z.string().min(1, "Current password is required").max(256),
  newPassword: z.string().min(6, "New password must be at least 6 characters").max(256),
});

export const appUpdateInputSchema = z.object({
  game: gameSchema,
  version: z.string().trim().min(1, "Version is required").max(64),
  updateUrl: z
    .string()
    .trim()
    .url("Invalid update URL")
    .refine(
      (val) => {
        try {
          const parsed = new URL(val);
          return parsed.protocol === "http:" || parsed.protocol === "https:";
        } catch {
          return false;
        }
      },
      { message: "Update URL must use http or https" }
    ),
  buttonName: z.string().trim().min(1).max(64).default("Update"),
  isActive: z.boolean().default(true),
  changelog: z.string().max(2000).default(""),
});

export const keyValidationInputSchema = z.object({
  key: z.string().trim().min(1, "Key is required").max(128),
  deviceId: z.string().trim().min(1, "Device ID is required").max(256),
  game: gameSchema,
});

export const credentialValidationInputSchema = z.object({
  username: z.string().trim().min(1, "Username is required").max(128),
  password: z.string().min(1, "Password is required").max(256),
  deviceId: z.string().trim().min(1, "Device ID is required").max(256),
  game: gameSchema,
});

export const credentialCheckInputSchema = z.object({
  username: z.string().trim().min(1, "Username is required").max(128),
  game: gameSchema,
});

export const e2eeAuthEnvelopeSchema = z.object({
  v: z.literal(1),
  ikPub: z.string().regex(/^[0-9a-fA-F]{64}$/),
  ekPub: z.string().regex(/^[0-9a-fA-F]{64}$/),
  spkId: z.string().regex(/^[0-9a-fA-F]{16}$/),
  opkId: z.string().regex(/^[0-9a-fA-F]{16}$/),
  ct: z.string().min(1).max(8192),
  tag: z.string().min(1).max(64),
});

export const e2eeRatchetEnvelopeSchema = z.object({
  v: z.literal(1),
  sessionId: z.string().regex(/^[0-9a-fA-F]{32}$/),
  dhPub: z.string().regex(/^[0-9a-fA-F]{64}$/),
  pn: z.number().int().min(0),
  n: z.number().int().min(0),
  ct: z.string().min(1).max(8192),
  tag: z.string().min(1).max(64),
});

export const e2eeAuthPlaintextSchema = z.discriminatedUnion("authType", [
  z.object({
    authType: z.literal("key"),
    key: z.string().trim().min(1).max(128),
    deviceId: z.string().trim().min(8).max(256),
    game: gameSchema,
    appVersion: z.string().trim().min(1).max(32),
    apkSigSha256: z.string().regex(/^[0-9a-fA-F]{64}$/),
    clientNonce: z.string().regex(/^[0-9a-fA-F]{32}$/),
  }),
  z.object({
    authType: z.literal("credential"),
    username: z.string().trim().min(1).max(128),
    password: z.string().min(1).max(256),
    deviceId: z.string().trim().min(8).max(256),
    game: gameSchema,
    appVersion: z.string().trim().min(1).max(32),
    apkSigSha256: z.string().regex(/^[0-9a-fA-F]{64}$/),
    clientNonce: z.string().regex(/^[0-9a-fA-F]{32}$/),
  }),
]);

export const e2eeSessionPlaintextSchema = z.object({
  sessionId: z.string().regex(/^[0-9a-fA-F]{32}$/),
  deviceId: z.string().trim().min(8).max(256),
  action: z.enum(["HEARTBEAT", "LOGOUT"]),
  appVersion: z.string().trim().min(1).max(32).optional(),
  apkSigSha256: z.string().regex(/^[0-9a-fA-F]{64}$/).optional(),
  daemonHits: z.number().int().min(0).optional(),
  clientUptimeSec: z.number().int().min(0).optional(),
});

export function validateObjectId(id: string, label = "ID"): NextResponse | null {
  if (!mongoose.isValidObjectId(id)) {
    return NextResponse.json({ success: false, error: `Invalid ${label}` }, { status: 400 });
  }
  return null;
}

export async function parseJsonBody<T>(
  req: Request,
  schema: z.ZodType<T, z.ZodTypeDef, unknown>
): Promise<{ data: T } | { errorResponse: NextResponse }> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return {
      errorResponse: NextResponse.json({ success: false, error: "Invalid JSON body" }, { status: 400 }),
    };
  }

  const result = schema.safeParse(raw);
  if (!result.success) {
    const message = result.error.issues[0]?.message || "Invalid request payload";
    return {
      errorResponse: NextResponse.json({ success: false, error: message }, { status: 400 }),
    };
  }

  return { data: result.data };
}
