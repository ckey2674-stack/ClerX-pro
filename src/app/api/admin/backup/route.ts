import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db/mongodb";
import {
  Admin,
  Reseller,
  Key,
  UserCredential,
  ReferralToken,
  AppUpdate,
  DeviceRegistration,
  GamePricing,
  BackupHistory,
  AuditLog,
} from "@/lib/db/models";
import { verifyAdminToken, getClientIp } from "@/lib/server-auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await verifyAdminToken(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    await connectDB();
    const [admins, resellers, keys, userCredentials, referralTokens, appUpdates, deviceRegistrations, gamePricing] =
      await Promise.all([
        Admin.find().select("-password"),
        Reseller.find().select("-password"),
        Key.find(),
        UserCredential.find(),
        ReferralToken.find(),
        AppUpdate.find(),
        DeviceRegistration.find(),
        GamePricing.find().sort({ game: 1, days: 1 }),
      ]);

    const backupData = {
      admins,
      resellers,
      keys,
      userCredentials,
      referralTokens,
      appUpdates,
      deviceRegistrations,
      gamePricing,
      exportedAt: new Date().toISOString(),
    };

    const filename = `clerx-pro-backup-${new Date().toISOString().split("T")[0]}.json`;
    const fileSize = Buffer.byteLength(JSON.stringify(backupData, null, 2), "utf8");

    await BackupHistory.create({
      adminId: auth.adminId,
      filename,
      resellersCount: resellers.length,
      keysCount: keys.length,
      tokensCount: referralTokens.length,
      devicesCount: deviceRegistrations.length,
      appUpdatesCount: appUpdates.length,
      fileSize,
    });

    await AuditLog.create({
      userId: auth.adminId,
      userType: "admin",
      action: "database_backup",
      details: `Created database backup: ${resellers.length} resellers, ${keys.length} keys, ${referralTokens.length} tokens, ${deviceRegistrations.length} devices`,
      ipAddress: getClientIp(req),
    });

    return NextResponse.json(backupData);
  } catch (error) {
    console.error("Backup error:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
