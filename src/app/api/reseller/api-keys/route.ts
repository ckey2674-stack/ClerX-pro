import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { connectDB } from "@/lib/db/mongodb";
import { ResellerApiKey, AuditLog } from "@/lib/db/models";
import { generateResellerApiKey, verifyResellerToken } from "@/lib/server-auth";
import { parseJsonBody } from "@/lib/validation";

export const dynamic = "force-dynamic";

const MAX_API_KEYS_PER_RESELLER = 5;

const createApiKeySchema = z.object({
  name: z.string().trim().min(1, "Key name is required").max(40).default("Default Key"),
});

export async function GET(req: NextRequest) {
  const auth = await verifyResellerToken(req, { allowApiKey: false });
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    await connectDB();
    const keys = await ResellerApiKey.find({ resellerId: auth.resellerId })
      .select("_id name keyPrefix lastUsedAt createdAt")
      .sort({ createdAt: -1 });

    return NextResponse.json({ success: true, apiKeys: keys });
  } catch (error) {
    console.error("Get reseller API keys error:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await verifyResellerToken(req, { allowApiKey: false });
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const parsed = await parseJsonBody(req, createApiKeySchema);
    if ("errorResponse" in parsed) return parsed.errorResponse;
    const { name } = parsed.data;

    await connectDB();
    const existingCount = await ResellerApiKey.countDocuments({ resellerId: auth.resellerId });
    if (existingCount >= MAX_API_KEYS_PER_RESELLER) {
      return NextResponse.json(
        {
          success: false,
          error: `Maximum ${MAX_API_KEYS_PER_RESELLER} API keys allowed per reseller. Revoke an existing key first.`,
        },
        { status: 400 }
      );
    }

    const { rawKey, keyHash, keyPrefix } = generateResellerApiKey();
    const created = await ResellerApiKey.create({
      resellerId: auth.resellerId,
      name,
      keyHash,
      keyPrefix,
    });

    await AuditLog.create({
      userId: auth.resellerId,
      userType: "reseller",
      action: "create_api_key",
      details: `Created reseller API key "${name}" (${keyPrefix})`,
    });

    return NextResponse.json({
      success: true,
      apiKey: {
        _id: created._id,
        name: created.name,
        keyPrefix: created.keyPrefix,
        createdAt: created.createdAt,
        lastUsedAt: created.lastUsedAt,
      },
      rawKey,
    });
  } catch (error) {
    console.error("Create reseller API key error:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
