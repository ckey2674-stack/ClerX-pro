import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db/mongodb";
import { Key, DeviceRegistration } from "@/lib/db/models";
import { verifyResellerToken } from "@/lib/server-auth";
import { validateObjectId } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function DELETE(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await verifyResellerToken(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const { id } = await context.params;
    const invalidId = validateObjectId(id, "key ID");
    if (invalidId) return invalidId;

    await connectDB();
    const key = await Key.findOneAndDelete({
      _id: id,
      resellerId: auth.resellerId,
    });

    if (!key) {
      return NextResponse.json({ success: false, error: "Key not found" }, { status: 404 });
    }

    await DeviceRegistration.deleteMany({ keyId: id });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Delete key error:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
