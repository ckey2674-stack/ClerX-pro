import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { connectDB } from "@/lib/db/mongodb";
import { Reseller } from "@/lib/db/models";
import { getJwtSecret } from "@/lib/server-auth";
import { loginInputSchema, parseJsonBody } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const parsed = await parseJsonBody(req, loginInputSchema);
    if ("errorResponse" in parsed) return parsed.errorResponse;
    const { username, password } = parsed.data;

    await connectDB();

    const reseller = await Reseller.findOne({ username });
    if (!reseller) {
      return NextResponse.json(
        { success: false, error: "Invalid username or password" },
        { status: 401 }
      );
    }

    const isValidPassword = await bcrypt.compare(password, reseller.password);
    if (!isValidPassword) {
      return NextResponse.json(
        { success: false, error: "Invalid username or password" },
        { status: 401 }
      );
    }

    if (reseller.isBanned) {
      return NextResponse.json(
        { success: false, error: "Your account has been suspended" },
        { status: 403 }
      );
    }

    if (!reseller.isActive) {
      return NextResponse.json(
        { success: false, error: "Your account is inactive" },
        { status: 403 }
      );
    }

    const tokenVersion = reseller.tokenVersion || 0;
    const token = jwt.sign(
      { id: reseller._id, type: "reseller", tokenVersion },
      getJwtSecret(),
      { expiresIn: "24h" }
    );

    return NextResponse.json({
      success: true,
      reseller: {
        id: reseller._id,
        username: reseller.username,
        credits: reseller.credits,
        isActive: reseller.isActive,
        isBanned: reseller.isBanned,
      },
      token,
    });
  } catch (error) {
    console.error("Reseller login error:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
