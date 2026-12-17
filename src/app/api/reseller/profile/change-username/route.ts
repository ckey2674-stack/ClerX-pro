import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { connectDB } from "@/lib/db/mongodb";
import { Reseller, AuditLog } from "@/lib/db/models";
import { verifyResellerToken } from "@/lib/server-auth";
import { broadcastCredentialChange } from "@/lib/events";
import { changeUsernameInputSchema, parseJsonBody } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const auth = await verifyResellerToken(req, { allowApiKey: false });
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const parsed = await parseJsonBody(req, changeUsernameInputSchema);
    if ("errorResponse" in parsed) return parsed.errorResponse;
    const { currentPassword, newUsername } = parsed.data;

    await connectDB();
    const reseller = await Reseller.findById(auth.resellerId);
    if (!reseller) {
      return NextResponse.json({ success: false, error: "Reseller not found" }, { status: 404 });
    }

    const isValidPassword = await bcrypt.compare(currentPassword, reseller.password);
    if (!isValidPassword) {
      return NextResponse.json(
        { success: false, error: "Current password is incorrect" },
        { status: 401 }
      );
    }

    const existingReseller = await Reseller.findOne({ username: newUsername });
    if (existingReseller && existingReseller._id.toString() !== auth.resellerId) {
      return NextResponse.json({ success: false, error: "Username already taken" }, { status: 400 });
    }

    const oldUsername = reseller.username;

    await Reseller.findByIdAndUpdate(auth.resellerId, {
      username: newUsername,
      $inc: { tokenVersion: 1 },
    });

    broadcastCredentialChange(auth.resellerId);

    await AuditLog.create({
      userId: auth.resellerId,
      userType: "reseller",
      action: "change_username",
      details: `Changed username from "${oldUsername}" to "${newUsername}"`,
    });

    return NextResponse.json({
      success: true,
      message: "Username changed successfully. Please login again with your new username.",
      forceLogout: true,
    });
  } catch (error) {
    console.error("Change username error:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
