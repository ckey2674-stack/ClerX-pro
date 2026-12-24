import mongoose, { Schema, Document } from "mongoose";
import { DEFAULT_PRODUCT } from "@shared/pricing";
import type { GameType } from "@shared/schema";

export const MAX_CREDITS = 1000;

export interface IAdmin extends Document {
  username: string;
  password: string;
  createdAt: Date;
}

const AdminSchema = new Schema<IAdmin>({
  username: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  createdAt: { type: Date, default: Date.now },
});

export interface IReseller extends Document {
  username: string;
  password: string;
  credits: number;
  referralTokenUsed: string;
  isActive: boolean;
  isBanned: boolean;
  tokenVersion: number;
  createdAt: Date;
}

const ResellerSchema = new Schema<IReseller>({
  username: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  credits: { type: Number, default: 0, min: 0, max: MAX_CREDITS },
  referralTokenUsed: { type: String, required: true },
  isActive: { type: Boolean, default: true },
  isBanned: { type: Boolean, default: false },
  tokenVersion: { type: Number, default: 0 },
  createdAt: { type: Date, default: Date.now },
});

export interface IKey extends Document {
  resellerId: mongoose.Types.ObjectId;
  keyValue: string;
  product: string;
  game: GameType;
  deviceLimit: number;
  expiryDays: number;
  createdAt: Date;
  activatedAt: Date | null;
  expiresAt: Date | null;
  deviceIds: string[];
  isActive: boolean;
  isPaused: boolean;
  pausedAt: Date | null;
  lastResetAt: Date | null;
}

const KeySchema = new Schema<IKey>({
  resellerId: { type: Schema.Types.ObjectId, ref: "Reseller", required: true },
  keyValue: {
    type: String,
    required: true,
    index: {
      unique: true,
      partialFilterExpression: { keyValue: { $type: "string" } },
    },
  },
  game: { type: String, enum: ["FREE_FIRE", "BGMI", "EVO_REBORN"], required: true },
  product: { type: String, default: DEFAULT_PRODUCT },
  deviceLimit: { type: Number, required: true, min: 1, max: 2 },
  expiryDays: { type: Number, required: true },
  createdAt: { type: Date, default: Date.now },
  activatedAt: { type: Date, default: null },
  expiresAt: { type: Date, default: null },
  deviceIds: { type: [String], default: [] },
  isActive: { type: Boolean, default: true },
  isPaused: { type: Boolean, default: false },
  pausedAt: { type: Date, default: null },
  lastResetAt: { type: Date, default: null },
});

export interface IReferralToken extends Document {
  tokenValue: string;
  creditAmount: number;
  createdByAdminId: mongoose.Types.ObjectId;
  used: boolean;
  usedBy: string | null;
  createdAt: Date;
}

const ReferralTokenSchema = new Schema<IReferralToken>({
  tokenValue: { type: String, required: true, unique: true },
  creditAmount: { type: Number, required: true, min: 0, max: MAX_CREDITS },
  createdByAdminId: { type: Schema.Types.ObjectId, ref: "Admin", required: true },
  used: { type: Boolean, default: false },
  usedBy: { type: String, default: null },
  createdAt: { type: Date, default: Date.now },
});

export interface IUserCredential extends Document {
  resellerId: mongoose.Types.ObjectId;
  username: string;
  password: string;
  product: string;
  game: GameType;
  deviceLimit: number;
  expiryDays: number;
  createdAt: Date;
  activatedAt: Date | null;
  expiresAt: Date | null;
  deviceIds: string[];
  isActive: boolean;
  isPaused: boolean;
  pausedAt: Date | null;
  lastResetAt: Date | null;
}

const UserCredentialSchema = new Schema<IUserCredential>({
  resellerId: { type: Schema.Types.ObjectId, ref: "Reseller", required: true },
  username: { type: String, required: true },
  password: { type: String, required: true },
  game: { type: String, enum: ["FREE_FIRE", "BGMI", "EVO_REBORN"], required: true },
  product: { type: String, default: DEFAULT_PRODUCT },
  deviceLimit: { type: Number, required: true, min: 1, max: 2 },
  expiryDays: { type: Number, required: true },
  createdAt: { type: Date, default: Date.now },
  activatedAt: { type: Date, default: null },
  expiresAt: { type: Date, default: null },
  deviceIds: { type: [String], default: [] },
  isActive: { type: Boolean, default: true },
  isPaused: { type: Boolean, default: false },
  pausedAt: { type: Date, default: null },
  lastResetAt: { type: Date, default: null },
});

UserCredentialSchema.index({ username: 1, game: 1 }, { unique: true });

export interface IDeviceRegistration extends Document {
  keyId: mongoose.Types.ObjectId;
  credentialId: mongoose.Types.ObjectId;
  deviceId: string;
  registeredAt: Date;
}

const DeviceRegistrationSchema = new Schema<IDeviceRegistration>({
  keyId: { type: Schema.Types.ObjectId, ref: "Key", required: false },
  credentialId: { type: Schema.Types.ObjectId, ref: "UserCredential", required: false },
  deviceId: { type: String, required: true },
  registeredAt: { type: Date, default: Date.now },
});

export interface IAppUpdate extends Document {
  game: "FREE_FIRE" | "BGMI";
  version: string;
  updateUrl: string;
  buttonName: string;
  isActive: boolean;
  changelog: string;
  createdAt: Date;
  updatedAt: Date;
}

const AppUpdateSchema = new Schema<IAppUpdate>({
  game: { type: String, enum: ["FREE_FIRE", "BGMI", "EVO_REBORN"], required: true },
  version: { type: String, required: true },
  updateUrl: { type: String, required: true },
  buttonName: { type: String, default: "Update" },
  isActive: { type: Boolean, default: true },
  changelog: { type: String, default: "" },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});

export interface IAuditLog extends Document {
  userId: mongoose.Types.ObjectId;
  userType: "admin" | "reseller";
  action: string;
  details: string;
  ipAddress: string;
  createdAt: Date;
}

const AuditLogSchema = new Schema<IAuditLog>({
  userId: { type: Schema.Types.ObjectId, required: true },
  userType: { type: String, enum: ["admin", "reseller"], required: true },
  action: { type: String, required: true },
  details: { type: String, default: "" },
  ipAddress: { type: String, default: "" },
  createdAt: { type: Date, default: Date.now },
});

export interface IBackupHistory extends Document {
  adminId: mongoose.Types.ObjectId;
  filename: string;
  resellersCount: number;
  keysCount: number;
  tokensCount: number;
  devicesCount: number;
  appUpdatesCount: number;
  fileSize: number;
  createdAt: Date;
}

const BackupHistorySchema = new Schema<IBackupHistory>({
  adminId: { type: Schema.Types.ObjectId, ref: "Admin", required: true },
  filename: { type: String, required: true },
  resellersCount: { type: Number, default: 0 },
  keysCount: { type: Number, default: 0 },
  tokensCount: { type: Number, default: 0 },
  devicesCount: { type: Number, default: 0 },
  appUpdatesCount: { type: Number, default: 0 },
  fileSize: { type: Number, default: 0 },
  createdAt: { type: Date, default: Date.now },
});

// Reseller API Key Schema
export interface IResellerApiKey extends Document {
  resellerId: mongoose.Types.ObjectId;
  name: string;
  keyHash: string;
  keyPrefix: string;
  lastUsedAt: Date | null;
  createdAt: Date;
}

const ResellerApiKeySchema = new Schema<IResellerApiKey>({
  resellerId: { type: Schema.Types.ObjectId, ref: "Reseller", required: true, index: true },
  name: { type: String, required: true, default: "Default Key" },
  keyHash: { type: String, required: true, unique: true },
  keyPrefix: { type: String, required: true },
  lastUsedAt: { type: Date, default: null },
  createdAt: { type: Date, default: Date.now },
});

export interface IE2eePreKey extends Document {
  keyId: string;
  type: "SPK" | "OPK";
  pubKey: string;
  privKeyEnc: string;
  signature: string;
  expiresAt: Date;
  createdAt: Date;
}

const E2eePreKeySchema = new Schema<IE2eePreKey>({
  keyId: { type: String, required: true, unique: true },
  type: { type: String, enum: ["SPK", "OPK"], required: true, index: true },
  pubKey: { type: String, required: true },
  privKeyEnc: { type: String, required: true },
  signature: { type: String, default: "" },
  expiresAt: { type: Date, required: true, index: { expires: 0 } },
  createdAt: { type: Date, default: Date.now },
});

export interface IAuthSession extends Document {
  sessionId: string;
  authType: "key" | "credential";
  keyId: mongoose.Types.ObjectId | null;
  credentialId: mongoose.Types.ObjectId | null;
  deviceId: string;
  game: "FREE_FIRE" | "BGMI";
  rootKeyEnc: string;
  sendChainKeyEnc: string;
  recvChainKeyEnc: string;
  serverRatchetPub: string;
  serverRatchetPrivEnc: string;
  clientRatchetPub: string;
  sendMsgNum: number;
  recvMsgNum: number;
  prevChainLen: number;
  profileSha256: string;
  revoked: boolean;
  lastHeartbeatAt: Date;
  leaseExpiresAt: Date;
  expiresAt: Date;
  createdAt: Date;
}

const AuthSessionSchema = new Schema<IAuthSession>({
  sessionId: { type: String, required: true, unique: true },
  authType: { type: String, enum: ["key", "credential"], required: true },
  keyId: { type: Schema.Types.ObjectId, ref: "Key", default: null },
  credentialId: { type: Schema.Types.ObjectId, ref: "UserCredential", default: null },
  deviceId: { type: String, required: true, index: true },
  game: { type: String, enum: ["FREE_FIRE", "BGMI", "EVO_REBORN"], required: true },
  rootKeyEnc: { type: String, required: true },
  sendChainKeyEnc: { type: String, required: true },
  recvChainKeyEnc: { type: String, required: true },
  serverRatchetPub: { type: String, required: true },
  serverRatchetPrivEnc: { type: String, required: true },
  clientRatchetPub: { type: String, required: true },
  sendMsgNum: { type: Number, default: 0 },
  recvMsgNum: { type: Number, default: 0 },
  prevChainLen: { type: Number, default: 0 },
  profileSha256: { type: String, required: true },
  revoked: { type: Boolean, default: false },
  lastHeartbeatAt: { type: Date, default: Date.now },
  leaseExpiresAt: { type: Date, required: true },
  expiresAt: { type: Date, required: true, index: { expires: 0 } },
  createdAt: { type: Date, default: Date.now },
});

export interface IGamePricing extends Document {
  game: GameType;
  days: number;
  label: string;
  marketPriceInr: number;
  resellerCostInr: number;
  credits: number;
  isActive: boolean;
  updatedAt: Date;
}

const GamePricingSchema = new Schema<IGamePricing>({
  game: { type: String, enum: ["FREE_FIRE", "BGMI", "EVO_REBORN"], required: true },
  days: { type: Number, required: true, min: 1, max: 3650 },
  label: { type: String, required: true },
  marketPriceInr: { type: Number, required: true, min: 0 },
  resellerCostInr: { type: Number, required: true, min: 0 },
  credits: { type: Number, required: true, min: 0 },
  isActive: { type: Boolean, default: true },
  updatedAt: { type: Date, default: Date.now },
});

GamePricingSchema.index({ game: 1, days: 1 }, { unique: true });

export interface IPricingMeta extends Document {
  key: string;
  version: number;
  initialized: boolean;
  updatedAt: Date;
}

const PricingMetaSchema = new Schema<IPricingMeta>({
  key: { type: String, required: true, unique: true },
  version: { type: Number, default: 1 },
  initialized: { type: Boolean, default: true },
  updatedAt: { type: Date, default: Date.now },
});

export const Admin = mongoose.models.Admin || mongoose.model<IAdmin>("Admin", AdminSchema);
export const Reseller = mongoose.models.Reseller || mongoose.model<IReseller>("Reseller", ResellerSchema);
export const Key = mongoose.models.Key || mongoose.model<IKey>("Key", KeySchema);
export const UserCredential =
  mongoose.models.UserCredential || mongoose.model<IUserCredential>("UserCredential", UserCredentialSchema);
export const ReferralToken =
  mongoose.models.ReferralToken || mongoose.model<IReferralToken>("ReferralToken", ReferralTokenSchema);
export const DeviceRegistration =
  mongoose.models.DeviceRegistration ||
  mongoose.model<IDeviceRegistration>("DeviceRegistration", DeviceRegistrationSchema);
export const AppUpdate = mongoose.models.AppUpdate || mongoose.model<IAppUpdate>("AppUpdate", AppUpdateSchema);
export const AuditLog = mongoose.models.AuditLog || mongoose.model<IAuditLog>("AuditLog", AuditLogSchema);
export const BackupHistory =
  mongoose.models.BackupHistory || mongoose.model<IBackupHistory>("BackupHistory", BackupHistorySchema);
export const ResellerApiKey =
  mongoose.models.ResellerApiKey ||
  mongoose.model<IResellerApiKey>("ResellerApiKey", ResellerApiKeySchema);
export const E2eePreKey =
  mongoose.models.E2eePreKey || mongoose.model<IE2eePreKey>("E2eePreKey", E2eePreKeySchema);
export const AuthSession =
  mongoose.models.AuthSession || mongoose.model<IAuthSession>("AuthSession", AuthSessionSchema);
export const GamePricing =
  mongoose.models.GamePricing || mongoose.model<IGamePricing>("GamePricing", GamePricingSchema);
export const PricingMeta =
  mongoose.models.PricingMeta || mongoose.model<IPricingMeta>("PricingMeta", PricingMetaSchema);
