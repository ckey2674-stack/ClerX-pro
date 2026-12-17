import { createHash, randomBytes } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import jwt from "jsonwebtoken";
import { connectDB } from "@/lib/db/mongodb";
import { Admin, Reseller, ResellerApiKey } from "@/lib/db/models";

export function getJwtSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret) {
    throw new Error("SESSION_SECRET environment variable is required for JWT signing");
  }
  return secret;
}

export function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0].trim();
  }
  return req.headers.get("x-real-ip") || "unknown";
}

export function hashApiKey(rawKey: string): string {
  return createHash("sha256").update(rawKey).digest("hex");
}

export function generateResellerApiKey(): { rawKey: string; keyHash: string; keyPrefix: string } {
  const rawKey = `clerx_${randomBytes(24).toString("hex")}`;
  return {
    rawKey,
    keyHash: hashApiKey(rawKey),
    keyPrefix: `${rawKey.slice(0, 12)}...${rawKey.slice(-4)}`,
  };
}

export async function verifyAdminToken(
  req: NextRequest
): Promise<{ adminId: string } | { errorResponse: NextResponse }> {
  const authHeader = req.headers.get("authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return {
      errorResponse: NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 }),
    };
  }

  const token = authHeader.split(" ")[1];
  try {
    const decoded = jwt.verify(token, getJwtSecret()) as { id: string; type: string };
    if (decoded.type !== "admin" || !decoded.id) {
      return {
        errorResponse: NextResponse.json({ success: false, error: "Admin access required" }, { status: 403 }),
      };
    }

    await connectDB();
    const admin = await Admin.findById(decoded.id).select("_id");
    if (!admin) {
      return {
        errorResponse: NextResponse.json(
          { success: false, error: "Admin account not found", forceLogout: true },
          { status: 401 }
        ),
      };
    }

    return { adminId: decoded.id };
  } catch {
    return {
      errorResponse: NextResponse.json({ success: false, error: "Invalid token" }, { status: 401 }),
    };
  }
}

export async function verifyAdminOrResellerAuth(
  req: NextRequest
): Promise<
  | { role: "admin"; adminId: string }
  | { role: "reseller"; resellerId: string; authMethod: "jwt" | "api_key" }
  | { errorResponse: NextResponse }
> {
  const apiKeyHeader = req.headers.get("x-api-key")?.trim();
  const authHeader = req.headers.get("authorization");
  const bearerToken = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : null;

  if (apiKeyHeader || (bearerToken && bearerToken.startsWith("clerx_"))) {
    const resAuth = await verifyResellerToken(req, { allowApiKey: true });
    if ("errorResponse" in resAuth) return resAuth;
    return { role: "reseller", resellerId: resAuth.resellerId, authMethod: resAuth.authMethod };
  }

  if (!bearerToken) {
    return {
      errorResponse: NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 }),
    };
  }

  const adminAuth = await verifyAdminToken(req);
  if (!("errorResponse" in adminAuth)) {
    return { role: "admin", adminId: adminAuth.adminId };
  }

  const resAuth = await verifyResellerToken(req, { allowApiKey: false });
  if (!("errorResponse" in resAuth)) {
    return { role: "reseller", resellerId: resAuth.resellerId, authMethod: resAuth.authMethod };
  }

  return resAuth;
}

export type ResellerAuthResult =
  | { resellerId: string; authMethod: "jwt" | "api_key" }
  | { errorResponse: NextResponse };

export async function verifyResellerToken(
  req: NextRequest,
  options: { allowApiKey?: boolean } = { allowApiKey: true }
): Promise<ResellerAuthResult> {
  const apiKeyHeader = req.headers.get("x-api-key")?.trim();
  const authHeader = req.headers.get("authorization");
  const bearerToken = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : null;

  const candidateApiKey =
    apiKeyHeader || (bearerToken && bearerToken.startsWith("clerx_") ? bearerToken : null);

  if (candidateApiKey) {
    if (!options.allowApiKey) {
      return {
        errorResponse: NextResponse.json(
          { success: false, error: "Web session authentication required for this action" },
          { status: 403 }
        ),
      };
    }

    await connectDB();
    const keyDoc = await ResellerApiKey.findOne({ keyHash: hashApiKey(candidateApiKey) });
    if (!keyDoc) {
      return {
        errorResponse: NextResponse.json({ success: false, error: "Invalid API key" }, { status: 401 }),
      };
    }

    const reseller = await Reseller.findById(keyDoc.resellerId);
    if (!reseller) {
      return {
        errorResponse: NextResponse.json({ success: false, error: "Reseller not found" }, { status: 401 }),
      };
    }

    if (reseller.isBanned || !reseller.isActive) {
      return {
        errorResponse: NextResponse.json(
          {
            success: false,
            error: reseller.isBanned ? "Your account has been suspended" : "Your account is inactive",
          },
          { status: 403 }
        ),
      };
    }

    await ResellerApiKey.findByIdAndUpdate(keyDoc._id, { $set: { lastUsedAt: new Date() } });
    return { resellerId: reseller._id.toString(), authMethod: "api_key" };
  }

  if (!bearerToken) {
    return {
      errorResponse: NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 }),
    };
  }

  try {
    const decoded = jwt.verify(bearerToken, getJwtSecret()) as {
      id: string;
      type: string;
      tokenVersion?: number;
    };
    if (decoded.type !== "reseller" || !decoded.id) {
      return {
        errorResponse: NextResponse.json({ success: false, error: "Reseller access required" }, { status: 403 }),
      };
    }

    await connectDB();
    const reseller = await Reseller.findById(decoded.id);
    if (!reseller) {
      return {
        errorResponse: NextResponse.json(
          { success: false, error: "Reseller not found", forceLogout: true },
          { status: 401 }
        ),
      };
    }

    if (reseller.isBanned || !reseller.isActive) {
      return {
        errorResponse: NextResponse.json(
          {
            success: false,
            error: reseller.isBanned ? "Your account has been suspended" : "Your account is inactive",
            forceLogout: true,
          },
          { status: 403 }
        ),
      };
    }

    const expectedVersion = reseller.tokenVersion || 0;
    const tokenVersion = decoded.tokenVersion ?? 0;
    if (tokenVersion !== expectedVersion) {
      return {
        errorResponse: NextResponse.json(
          {
            success: false,
            error: "Session invalidated. Please login again.",
            forceLogout: true,
          },
          { status: 401 }
        ),
      };
    }

    return { resellerId: decoded.id, authMethod: "jwt" };
  } catch {
    return {
      errorResponse: NextResponse.json({ success: false, error: "Invalid token" }, { status: 401 }),
    };
  }
}

export async function verifyAdminOrResellerAuth(
  req: NextRequest
): Promise<
  | { role: "admin"; adminId: string }
  | { role: "reseller"; resellerId: string; authMethod: "jwt" | "api_key" }
  | { errorResponse: NextResponse }
> {
  const apiKeyHeader = req.headers.get("x-api-key")?.trim();
  const authHeader = req.headers.get("authorization");
  const bearerToken = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : null;

  if (apiKeyHeader || (bearerToken && bearerToken.startsWith("clerx_"))) {
    const resAuth = await verifyResellerToken(req, { allowApiKey: true });
    if ("errorResponse" in resAuth) return resAuth;
    return { role: "reseller", resellerId: resAuth.resellerId, authMethod: resAuth.authMethod };
  }

  if (!bearerToken) {
    return {
      errorResponse: NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 }),
    };
  }

  const adminAuth = await verifyAdminToken(req);
  if (!("errorResponse" in adminAuth)) {
    return { role: "admin", adminId: adminAuth.adminId };
  }

  const resAuth = await verifyResellerToken(req, { allowApiKey: false });
  if (!("errorResponse" in resAuth)) {
    return { role: "reseller", resellerId: resAuth.resellerId, authMethod: resAuth.authMethod };
  }

  return resAuth;
}
