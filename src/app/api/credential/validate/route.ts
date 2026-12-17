import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db/mongodb";
import { UserCredential, DeviceRegistration } from "@/lib/db/models";
import { credentialValidationInputSchema, parseJsonBody } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const parsed = await parseJsonBody(req, credentialValidationInputSchema);
    if ("errorResponse" in parsed) return parsed.errorResponse;
    const { username, password, deviceId, game } = parsed.data;

    await connectDB();

    const credential = await UserCredential.findOne({ username, password, game });

    if (!credential) {
      return NextResponse.json(
        { success: false, error: "Invalid username or password" },
        { status: 404 }
      );
    }

    if (!credential.isActive) {
      return NextResponse.json({ success: false, error: "Credential is inactive" }, { status: 400 });
    }

    if (credential.isPaused) {
      return NextResponse.json({ success: false, error: "Credential is paused" }, { status: 400 });
    }

    if (credential.expiresAt && new Date(credential.expiresAt) < new Date()) {
      return NextResponse.json({ success: false, error: "Credential has expired" }, { status: 400 });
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
          return NextResponse.json(
            {
              success: false,
              error:
                "Device limit exceeded. This credential can only be used on " +
                credential.deviceLimit +
                " device(s)",
            },
            { status: 400 }
          );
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

    return NextResponse.json({
      success: true,
      data: {
        valid: true,
        expiresAt: updatedCredential?.expiresAt,
        remainingDays: Math.max(0, remainingDays),
        product: credential.product || "ClerX Pro root",
        game: credential.game,
        deviceLimit: credential.deviceLimit,
        devicesUsed: updatedCredential?.deviceIds.length || 1,
      },
    });
  } catch (error) {
    console.error("Validate credential error:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
