import mongoose from "mongoose";
import { Key, UserCredential, DeviceRegistration, Reseller } from "@/lib/db/models";
import type { GameType } from "@shared/schema";

export interface LicenseSuccessResult {
  ok: true;
  authType: "key" | "credential";
  recordId: mongoose.Types.ObjectId;
  seller: string;
  expiresAt: Date | null;
  remainingDays: number;
  product: string;
  game: GameType;
  deviceLimit: number;
  devicesUsed: number;
}

async function resolveSellerName(resellerId: mongoose.Types.ObjectId | unknown): Promise<string> {
  if (!resellerId) return "Official";
  const reseller = await Reseller.findById(resellerId).select("username").lean<{ username?: string }>();
  return reseller?.username?.trim() || "Official";
}

export interface LicenseErrorResult {
  ok: false;
  status: number;
  error: string;
}

export type LicenseValidationResult = LicenseSuccessResult | LicenseErrorResult;

export async function validateKeyLicense(opts: {
  keyValue: string;
  deviceId: string;
  game: GameType;
}): Promise<LicenseValidationResult> {
  const { keyValue, deviceId, game } = opts;

  const key = await Key.findOne({ keyValue, game });
  if (!key) {
    return { ok: false, status: 404, error: "Invalid key" };
  }

  if (!key.isActive) {
    return { ok: false, status: 400, error: "Key is inactive" };
  }

  if (key.isPaused) {
    return { ok: false, status: 400, error: "Key is paused" };
  }

  if (key.expiresAt && new Date(key.expiresAt) < new Date()) {
    return { ok: false, status: 400, error: "Key has expired" };
  }

  let updatedKey = key;

  if (!key.deviceIds.includes(deviceId)) {
    const now = new Date();
    const expiresAt = new Date(now);
    expiresAt.setDate(expiresAt.getDate() + key.expiryDays);

    const baseFilter = {
      _id: key._id,
      isActive: true,
      isPaused: false,
      deviceIds: { $ne: deviceId },
      $expr: { $lt: [{ $size: "$deviceIds" }, "$deviceLimit"] },
    };

    let claimed = !key.activatedAt
      ? await Key.findOneAndUpdate(
          { ...baseFilter, activatedAt: null },
          { $addToSet: { deviceIds: deviceId }, $set: { activatedAt: now, expiresAt } },
          { new: true }
        )
      : null;

    if (!claimed) {
      claimed = await Key.findOneAndUpdate(
        baseFilter,
        { $addToSet: { deviceIds: deviceId } },
        { new: true }
      );
    }

    if (!claimed) {
      const latest = await Key.findById(key._id);
      if (!latest || !latest.deviceIds.includes(deviceId)) {
        return {
          ok: false,
          status: 400,
          error:
            "Device limit exceeded. This key can only be used on " +
            key.deviceLimit +
            " device(s)",
        };
      }
      updatedKey = latest;
    } else {
      updatedKey = claimed;
      await DeviceRegistration.create({ keyId: key._id, deviceId });
    }
  }

  const remainingDays = updatedKey?.expiresAt
    ? Math.ceil((new Date(updatedKey.expiresAt).getTime() - Date.now()) / (1000 * 60 * 60 * 24))
    : key.expiryDays;

  const seller = await resolveSellerName(updatedKey.resellerId);

  return {
    ok: true,
    authType: "key",
    recordId: updatedKey._id,
    seller,
    expiresAt: updatedKey?.expiresAt ?? null,
    remainingDays: Math.max(0, remainingDays),
    product: key.product || (key.game === "EVO_REBORN" ? "ClerX Evo" : "ClerX Pro root"),
    game: key.game,
    deviceLimit: key.deviceLimit,
    devicesUsed: updatedKey?.deviceIds.length || 1,
  };
}

export async function validateCredentialLicense(opts: {
  username: string;
  password: string;
  deviceId: string;
  game: GameType;
}): Promise<LicenseValidationResult> {
  const { username, password, deviceId, game } = opts;

  const credential = await UserCredential.findOne({ username, password, game });
  if (!credential) {
    return { ok: false, status: 404, error: "Invalid username or password" };
  }

  if (!credential.isActive) {
    return { ok: false, status: 400, error: "Credential is inactive" };
  }

  if (credential.isPaused) {
    return { ok: false, status: 400, error: "Credential is paused" };
  }

  if (credential.expiresAt && new Date(credential.expiresAt) < new Date()) {
    return { ok: false, status: 400, error: "Credential has expired" };
  }

  let updatedCredential = credential;

  if (!credential.deviceIds.includes(deviceId)) {
    const now = new Date();
    const expiresAt = new Date(now);
    expiresAt.setDate(expiresAt.getDate() + credential.expiryDays);

    const baseFilter = {
      _id: credential._id,
      isActive: true,
      isPaused: false,
      deviceIds: { $ne: deviceId },
      $expr: { $lt: [{ $size: "$deviceIds" }, "$deviceLimit"] },
    };

    let claimed = !credential.activatedAt
      ? await UserCredential.findOneAndUpdate(
          { ...baseFilter, activatedAt: null },
          { $addToSet: { deviceIds: deviceId }, $set: { activatedAt: now, expiresAt } },
          { new: true }
        )
      : null;

    if (!claimed) {
      claimed = await UserCredential.findOneAndUpdate(
        baseFilter,
        { $addToSet: { deviceIds: deviceId } },
        { new: true }
      );
    }

    if (!claimed) {
      const latest = await UserCredential.findById(credential._id);
      if (!latest || !latest.deviceIds.includes(deviceId)) {
        return {
          ok: false,
          status: 400,
          error:
            "Device limit exceeded. This credential can only be used on " +
            credential.deviceLimit +
            " device(s)",
        };
      }
      updatedCredential = latest;
    } else {
      updatedCredential = claimed;
      await DeviceRegistration.create({ credentialId: credential._id, deviceId });
    }
  }

  const remainingDays = updatedCredential?.expiresAt
    ? Math.ceil(
        (new Date(updatedCredential.expiresAt).getTime() - Date.now()) / (1000 * 60 * 60 * 24)
      )
    : credential.expiryDays;

  const seller = await resolveSellerName(updatedCredential.resellerId);

  return {
    ok: true,
    authType: "credential",
    recordId: updatedCredential._id,
    seller,
    expiresAt: updatedCredential?.expiresAt ?? null,
    remainingDays: Math.max(0, remainingDays),
    product: credential.product || (credential.game === "EVO_REBORN" ? "ClerX Evo" : "ClerX Pro root"),
    game: credential.game,
    deviceLimit: credential.deviceLimit,
    devicesUsed: updatedCredential?.deviceIds.length || 1,
  };
}

export async function verifyActiveSessionLicense(opts: {
  authType: "key" | "credential";
  keyId: mongoose.Types.ObjectId | null;
  credentialId: mongoose.Types.ObjectId | null;
  deviceId: string;
  game: GameType;
}): Promise<
  | { ok: true; seller: string; expiresAt: Date | null; remainingDays: number }
  | { ok: false; reason: string }
> {
  const { authType, keyId, credentialId, deviceId, game } = opts;
  const doc =
    authType === "key"
      ? keyId
        ? await Key.findById(keyId)
        : null
      : credentialId
      ? await UserCredential.findById(credentialId)
      : null;

  if (!doc || doc.game !== game) {
    return { ok: false, reason: "License no longer exists" };
  }
  if (!doc.isActive) {
    return { ok: false, reason: "License deactivated" };
  }
  if (doc.isPaused) {
    return { ok: false, reason: "License paused" };
  }
  if (!Array.isArray(doc.deviceIds) || !doc.deviceIds.includes(deviceId)) {
    return { ok: false, reason: "Device binding was reset" };
  }
  if (doc.expiresAt && new Date(doc.expiresAt) <= new Date()) {
    return { ok: false, reason: "License has expired" };
  }

  const seller = await resolveSellerName(doc.resellerId);
  const remainingDays = doc.expiresAt
    ? Math.max(0, Math.ceil((new Date(doc.expiresAt).getTime() - Date.now()) / (1000 * 60 * 60 * 24)))
    : doc.expiryDays;

  return { ok: true, seller, expiresAt: doc.expiresAt ?? null, remainingDays };
}
