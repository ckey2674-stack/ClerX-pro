import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { connectDB } from "@/lib/db/mongodb";
import { Admin } from "@/lib/db/models";
import { getJwtSecret } from "@/lib/server-auth";
import { loginInputSchema, parseJsonBody } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const parsed = await parseJsonBody(req, loginInputSchema);
    if ("errorResponse" in parsed) return parsed.errorResponse;
    const { username, password } = parsed.data;

    await connectDB();

    const admin = await Admin.findOne({ username });
    if (!admin) {
      return NextResponse.json(
        { success: false, error: "Invalid username or password" },
        { status: 401 }
      );
    }

    const isValidPassword = await bcrypt.compare(password, admin.password);
    if (!isValidPassword) {
      return NextResponse.json(
        { success: false, error: "Invalid username or password" },
        { status: 401 }
      );
    }

    const token = jwt.sign({ id: admin._id, type: "admin" }, getJwtSecret(), { expiresIn: "24h" });

    return NextResponse.json({
      success: true,
      admin: { id: admin._id, username: admin.username },
      token,
    });
  } catch (error) {
    console.error("Admin login error:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
