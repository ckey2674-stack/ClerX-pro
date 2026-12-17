import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db/mongodb";
import { Key, DeviceRegistration } from "@/lib/db/models";
import { keyValidationInputSchema, parseJsonBody } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const parsed = await parseJsonBody(req, keyValidationInputSchema);
    if ("errorResponse" in parsed) return parsed.errorResponse;
    const { key: keyValue, deviceId, game } = parsed.data;

    await connectDB();

    const key = await Key.findOne({ keyValue, game });
    if (!key) {
      return NextResponse.json({ success: false, error: "Invalid key" }, { status: 404 });
    }

    if (!key.isActive) {
      return NextResponse.json({ success: false, error: "Key is inactive" }, { status: 400 });
    }

    if (key.isPaused) {
      return NextResponse.json({ success: false, error: "Key is paused" }, { status: 400 });
    }

    if (key.expiresAt && new Date(key.expiresAt) < new Date()) {
      return NextResponse.json({ success: false, error: "Key has expired" }, { status: 400 });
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
          return NextResponse.json(
            {
              success: false,
              error:
                "Device limit exceeded. This key can only be used on " +
                key.deviceLimit +
                " device(s)",
            },
            { status: 400 }
          );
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

    return NextResponse.json({
      success: true,
      data: {
        valid: true,
        expiresAt: updatedKey?.expiresAt,
        remainingDays: Math.max(0, remainingDays),
        product: key.product || "ClerX Pro root",
        game: key.game,
        deviceLimit: key.deviceLimit,
        devicesUsed: updatedKey?.deviceIds.length || 1,
      },
    });
  } catch (error) {
    console.error("Validate key error:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
