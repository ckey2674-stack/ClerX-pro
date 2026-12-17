import { NextResponse } from "next/server";
import type { Model } from "mongoose";
import { AuditLog, DeviceRegistration } from "@/lib/db/models";

export const RESET_COOLDOWN_MS = 24 * 60 * 60 * 1000;

interface BaseLicenseDoc {
  _id: unknown;
  keyValue?: string;
  username?: string;
  deviceIds: string[];
  isPaused: boolean;
  pausedAt: Date | null;
  expiresAt: Date | null;
  lastResetAt?: Date | null;
}

function getItemLabel(item: BaseLicenseDoc, kind: "key" | "credential"): string {
  return kind === "key" ? item.keyValue || "" : item.username || "";
}

function formatRemainingTime(ms: number): string {
  const totalMinutes = Math.max(1, Math.ceil(ms / 60000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0 && minutes > 0) return `${hours}h ${minutes}m`;
  if (hours > 0) return `${hours}h`;
  return `${minutes}m`;
}

export async function resetSingleItem(opts: {
  model: Model<any>;
  resellerId: string;
  itemId: string;
  kind: "key" | "credential";
  actorId: string;
  userType: "admin" | "reseller";
  auditAction: string;
  resellerMessage?: string;
}) {
  const { model, resellerId, itemId, kind, actorId, userType, auditAction, resellerMessage } = opts;
  const item = (await model.findOne({ _id: itemId, resellerId })) as BaseLicenseDoc | null;
  if (!item) {
    return NextResponse.json(
      { success: false, error: kind === "key" ? "Key not found" : "Credential not found" },
      { status: 404 }
    );
  }

  const now = new Date();
  const cutoff = new Date(now.getTime() - RESET_COOLDOWN_MS);

  if (userType === "reseller") {
    if (item.lastResetAt && new Date(item.lastResetAt).getTime() > cutoff.getTime()) {
      const nextResetAt = new Date(new Date(item.lastResetAt).getTime() + RESET_COOLDOWN_MS);
      const remainingMs = nextResetAt.getTime() - now.getTime();
      return NextResponse.json(
        {
          success: false,
          error: `Reset limit reached: you can only reset a ${kind} once every 24 hours. Try again in ${formatRemainingTime(remainingMs)}.`,
          nextResetAt: nextResetAt.toISOString(),
        },
        { status: 429 }
      );
    }

    const updated = await model.findOneAndUpdate(
      {
        _id: itemId,
        resellerId,
        $or: [{ lastResetAt: null }, { lastResetAt: { $exists: false } }, { lastResetAt: { $lte: cutoff } }],
      },
      { $set: { deviceIds: [], lastResetAt: now } },
      { new: false }
    );

    if (!updated) {
      return NextResponse.json(
        {
          success: false,
          error: `Reset limit reached: you can only reset a ${kind} once every 24 hours.`,
        },
        { status: 429 }
      );
    }
  } else {
    await model.findByIdAndUpdate(itemId, { $set: { deviceIds: [] } });
  }

  const devicesRemoved = item.deviceIds.length;

  if (kind === "key") {
    await DeviceRegistration.deleteMany({ keyId: itemId });
  } else {
    await DeviceRegistration.deleteMany({ credentialId: itemId });
  }

  const label = getItemLabel(item, kind);
  await AuditLog.create({
    userId: actorId,
    userType,
    action: auditAction,
    details: `${userType === "admin" ? "Admin reset" : "Reset"} ${kind} ${label} - cleared ${devicesRemoved} device(s)`,
  });

  return NextResponse.json({
    success: true,
    ...(resellerMessage ? { message: resellerMessage } : {}),
    devicesRemoved,
    ...(userType === "reseller"
      ? { nextResetAt: new Date(now.getTime() + RESET_COOLDOWN_MS).toISOString() }
      : {}),
  });
}

export async function resetAllItems(opts: {
  model: Model<any>;
  resellerId: string;
  kind: "key" | "credential";
  actorId: string;
  userType: "admin" | "reseller";
  auditAction: string;
  resellerMessage?: string;
}) {
  const { model, resellerId, kind, actorId, userType, auditAction, resellerMessage } = opts;
  const now = new Date();
  const cutoff = new Date(now.getTime() - RESET_COOLDOWN_MS);

  const itemsWithDevices = (await model.find({
    resellerId,
    deviceIds: { $exists: true, $not: { $size: 0 } },
  })) as BaseLicenseDoc[];

  let eligibleItems = itemsWithDevices;
  let skippedCooldown = 0;

  if (userType === "reseller") {
    eligibleItems = itemsWithDevices.filter(
      (item) => !item.lastResetAt || new Date(item.lastResetAt).getTime() <= cutoff.getTime()
    );
    skippedCooldown = itemsWithDevices.length - eligibleItems.length;

    if (itemsWithDevices.length > 0 && eligibleItems.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error: `All bound ${kind}s were already reset within the last 24 hours. Resellers can only reset each ${kind} once per 24 hours.`,
        },
        { status: 429 }
      );
    }
  }

  const totalReset = eligibleItems.length;
  const totalDevicesRemoved = eligibleItems.reduce((sum, item) => sum + item.deviceIds.length, 0);
  const eligibleIds = eligibleItems.map((item) => item._id);

  if (eligibleIds.length > 0) {
    await model.updateMany(
      { _id: { $in: eligibleIds } },
      userType === "reseller"
        ? { $set: { deviceIds: [], lastResetAt: now } }
        : { $set: { deviceIds: [] } }
    );

    if (kind === "key") {
      await DeviceRegistration.deleteMany({ keyId: { $in: eligibleIds } });
    } else {
      await DeviceRegistration.deleteMany({ credentialId: { $in: eligibleIds } });
    }
  } else if (userType === "admin") {
    await model.updateMany({ resellerId }, { $set: { deviceIds: [] } });
    const allIds = await model.find({ resellerId }).select("_id");
    if (kind === "key") {
      await DeviceRegistration.deleteMany({ keyId: { $in: allIds.map((k: any) => k._id) } });
    } else {
      await DeviceRegistration.deleteMany({ credentialId: { $in: allIds.map((c: any) => c._id) } });
    }
  }

  const plural = kind === "key" ? "keys" : "credentials";
  await AuditLog.create({
    userId: actorId,
    userType,
    action: auditAction,
    details:
      userType === "admin"
        ? `Admin reset all ${plural}${kind === "key" ? " for reseller" : ""} - cleared ${totalReset} ${kind}(s), ${totalDevicesRemoved} device(s)${kind === "key" ? " total" : ""}`
        : `Reset ${totalReset} eligible ${kind}(s), cleared ${totalDevicesRemoved} device(s)${skippedCooldown > 0 ? ` (${skippedCooldown} skipped due to 24h cooldown)` : ""}`,
  });

  return NextResponse.json({
    success: true,
    ...(resellerMessage ? { message: resellerMessage } : {}),
    ...(kind === "key" ? { keysReset: totalReset } : { credentialsReset: totalReset }),
    devicesRemoved: totalDevicesRemoved,
    skippedCooldown,
  });
}

export async function pauseSingleItem(opts: {
  model: Model<any>;
  resellerId: string;
  itemId: string;
  kind: "key" | "credential";
  actorId: string;
  userType: "admin" | "reseller";
  auditAction: string;
  resellerMessage?: string;
}) {
  const { model, resellerId, itemId, kind, actorId, userType, auditAction, resellerMessage } = opts;
  const item = (await model.findOne({ _id: itemId, resellerId })) as BaseLicenseDoc | null;
  if (!item) {
    return NextResponse.json(
      { success: false, error: kind === "key" ? "Key not found" : "Credential not found" },
      { status: 404 }
    );
  }

  if (item.isPaused) {
    return NextResponse.json(
      { success: false, error: kind === "key" ? "Key is already paused" : "Credential is already paused" },
      { status: 400 }
    );
  }

  await model.findByIdAndUpdate(itemId, { isPaused: true, pausedAt: new Date() });

  const label = getItemLabel(item, kind);
  await AuditLog.create({
    userId: actorId,
    userType,
    action: auditAction,
    details: `${userType === "admin" ? "Admin paused" : "Paused"} ${kind} ${label}`,
  });

  return NextResponse.json({
    success: true,
    ...(resellerMessage ? { message: resellerMessage } : {}),
  });
}

export async function unpauseSingleItem(opts: {
  model: Model<any>;
  resellerId: string;
  itemId: string;
  kind: "key" | "credential";
  actorId: string;
  userType: "admin" | "reseller";
  auditAction: string;
  includeMessage?: boolean;
}) {
  const { model, resellerId, itemId, kind, actorId, userType, auditAction, includeMessage } = opts;
  const item = (await model.findOne({ _id: itemId, resellerId })) as BaseLicenseDoc | null;
  if (!item) {
    return NextResponse.json(
      { success: false, error: kind === "key" ? "Key not found" : "Credential not found" },
      { status: 404 }
    );
  }

  if (!item.isPaused) {
    return NextResponse.json(
      { success: false, error: kind === "key" ? "Key is not paused" : "Credential is not paused" },
      { status: 400 }
    );
  }

  let daysAdded = 0;
  if (item.pausedAt && item.expiresAt) {
    const pauseDuration = Date.now() - new Date(item.pausedAt).getTime();
    daysAdded = Math.ceil(pauseDuration / (1000 * 60 * 60 * 24));
    const newExpiryDate = new Date(item.expiresAt);
    newExpiryDate.setTime(newExpiryDate.getTime() + pauseDuration);

    await model.findByIdAndUpdate(itemId, {
      isPaused: false,
      pausedAt: null,
      expiresAt: newExpiryDate,
    });
  } else {
    await model.findByIdAndUpdate(itemId, { isPaused: false, pausedAt: null });
  }

  const label = getItemLabel(item, kind);
  await AuditLog.create({
    userId: actorId,
    userType,
    action: auditAction,
    details: `${userType === "admin" ? "Admin unpaused" : "Unpaused"} ${kind} ${label}${daysAdded > 0 ? ` - added ${daysAdded} day(s) back to expiry` : ""}`,
  });

  const titleKind = kind === "key" ? "Key" : "Credential";
  return NextResponse.json({
    success: true,
    ...(includeMessage
      ? {
          message: `${titleKind} has been unpaused successfully.${daysAdded > 0 ? ` ${daysAdded} day(s) added back to expiry.` : ""}`,
        }
      : {}),
    daysAdded,
  });
}

export async function pauseAllItems(opts: {
  model: Model<any>;
  resellerId: string;
  kind: "key" | "credential";
  actorId: string;
  userType: "admin" | "reseller";
  auditAction: string;
  requireNonEmpty?: boolean;
  includeMessage?: boolean;
}) {
  const { model, resellerId, kind, actorId, userType, auditAction, requireNonEmpty, includeMessage } = opts;
  const activeItems = await model.find({ resellerId, isPaused: { $ne: true } });
  const totalPaused = activeItems.length;

  if (requireNonEmpty && totalPaused === 0) {
    return NextResponse.json(
      { success: false, error: kind === "key" ? "No active keys to pause" : "No active credentials to pause" },
      { status: 400 }
    );
  }

  await model.updateMany({ resellerId, isPaused: { $ne: true } }, { isPaused: true, pausedAt: new Date() });

  await AuditLog.create({
    userId: actorId,
    userType,
    action: auditAction,
    details: `${userType === "admin" ? "Admin paused" : "Paused"} ${totalPaused} ${kind}(s)`,
  });

  return NextResponse.json({
    success: true,
    ...(includeMessage ? { message: `${totalPaused} ${kind}(s) have been paused successfully.` } : {}),
    ...(kind === "key" ? { keysPaused: totalPaused } : { credentialsPaused: totalPaused }),
  });
}

export async function unpauseAllItems(opts: {
  model: Model<any>;
  resellerId: string;
  kind: "key" | "credential";
  actorId: string;
  userType: "admin" | "reseller";
  auditAction: string;
  requireNonEmpty?: boolean;
  includeMessage?: boolean;
}) {
  const { model, resellerId, kind, actorId, userType, auditAction, requireNonEmpty, includeMessage } = opts;
  const pausedItems = (await model.find({ resellerId, isPaused: true })) as BaseLicenseDoc[];
  const totalUnpaused = pausedItems.length;

  if (requireNonEmpty && totalUnpaused === 0) {
    return NextResponse.json(
      { success: false, error: kind === "key" ? "No paused keys to unpause" : "No paused credentials to unpause" },
      { status: 400 }
    );
  }

  for (const item of pausedItems) {
    if (item.pausedAt && item.expiresAt) {
      const pauseDuration = Date.now() - new Date(item.pausedAt).getTime();
      const newExpiryDate = new Date(item.expiresAt);
      newExpiryDate.setTime(newExpiryDate.getTime() + pauseDuration);

      await model.findByIdAndUpdate(item._id, {
        isPaused: false,
        pausedAt: null,
        expiresAt: newExpiryDate,
      });
    } else {
      await model.findByIdAndUpdate(item._id, { isPaused: false, pausedAt: null });
    }
  }

  await AuditLog.create({
    userId: actorId,
    userType,
    action: auditAction,
    details: `${userType === "admin" ? "Admin unpaused" : "Unpaused"} ${totalUnpaused} ${kind}(s)`,
  });

  return NextResponse.json({
    success: true,
    ...(includeMessage ? { message: `${totalUnpaused} ${kind}(s) have been unpaused successfully.` } : {}),
    ...(kind === "key" ? { keysUnpaused: totalUnpaused } : { credentialsUnpaused: totalUnpaused }),
  });
}

export async function pauseAllGlobal(keyModel: Model<any>, credModel: Model<any>, adminId: string) {
  const now = new Date();
  const [keyRes, credRes] = await Promise.all([
    keyModel.updateMany(
      { isPaused: { $ne: true }, keyValue: { $exists: true } },
      { $set: { isPaused: true, pausedAt: now } }
    ),
    credModel.updateMany({ isPaused: { $ne: true } }, { $set: { isPaused: true, pausedAt: now } }),
  ]);

  const keysPaused = keyRes.modifiedCount || 0;
  const credentialsPaused = credRes.modifiedCount || 0;

  await AuditLog.create({
    userId: adminId,
    userType: "admin",
    action: "admin_pause_all_global",
    details: `Admin globally paused ${keysPaused} key(s) and ${credentialsPaused} credential(s)`,
  });

  return NextResponse.json({
    success: true,
    keysPaused,
    credentialsPaused,
  });
}

export async function unpauseAllGlobal(keyModel: Model<any>, credModel: Model<any>, adminId: string) {
  const [pausedKeys, pausedCreds] = await Promise.all([
    keyModel.find({ isPaused: true, keyValue: { $exists: true } }) as Promise<BaseLicenseDoc[]>,
    credModel.find({ isPaused: true }) as Promise<BaseLicenseDoc[]>,
  ]);

  const nowMs = Date.now();

  for (const key of pausedKeys) {
    if (key.pausedAt && key.expiresAt) {
      const pauseDuration = nowMs - new Date(key.pausedAt).getTime();
      const newExpiry = new Date(new Date(key.expiresAt).getTime() + pauseDuration);
      await keyModel.findByIdAndUpdate(key._id, {
        $set: { isPaused: false, pausedAt: null, expiresAt: newExpiry },
      });
    } else {
      await keyModel.findByIdAndUpdate(key._id, { $set: { isPaused: false, pausedAt: null } });
    }
  }

  for (const cred of pausedCreds) {
    if (cred.pausedAt && cred.expiresAt) {
      const pauseDuration = nowMs - new Date(cred.pausedAt).getTime();
      const newExpiry = new Date(new Date(cred.expiresAt).getTime() + pauseDuration);
      await credModel.findByIdAndUpdate(cred._id, {
        $set: { isPaused: false, pausedAt: null, expiresAt: newExpiry },
      });
    } else {
      await credModel.findByIdAndUpdate(cred._id, { $set: { isPaused: false, pausedAt: null } });
    }
  }

  await AuditLog.create({
    userId: adminId,
    userType: "admin",
    action: "admin_unpause_all_global",
    details: `Admin globally unpaused ${pausedKeys.length} key(s) and ${pausedCreds.length} credential(s)`,
  });

  return NextResponse.json({
    success: true,
    keysUnpaused: pausedKeys.length,
    credentialsUnpaused: pausedCreds.length,
  });
}

export async function resetAllGlobal(keyModel: Model<any>, credModel: Model<any>, adminId: string) {
  const [keysWithDevices, credsWithDevices] = await Promise.all([
    keyModel.find({ deviceIds: { $exists: true, $not: { $size: 0 } } }) as Promise<BaseLicenseDoc[]>,
    credModel.find({ deviceIds: { $exists: true, $not: { $size: 0 } } }) as Promise<BaseLicenseDoc[]>,
  ]);

  const keysReset = keysWithDevices.length;
  const credentialsReset = credsWithDevices.length;
  const devicesRemoved =
    keysWithDevices.reduce((sum, k) => sum + k.deviceIds.length, 0) +
    credsWithDevices.reduce((sum, c) => sum + c.deviceIds.length, 0);

  await Promise.all([
    keyModel.updateMany({ keyValue: { $exists: true } }, { $set: { deviceIds: [] } }),
    credModel.updateMany({}, { $set: { deviceIds: [] } }),
    DeviceRegistration.deleteMany({}),
  ]);

  await AuditLog.create({
    userId: adminId,
    userType: "admin",
    action: "admin_reset_all_global",
    details: `Admin globally reset ${keysReset} key(s) and ${credentialsReset} credential(s), cleared ${devicesRemoved} device(s)`,
  });

  return NextResponse.json({
    success: true,
    keysReset,
    credentialsReset,
    devicesRemoved,
  });
}
