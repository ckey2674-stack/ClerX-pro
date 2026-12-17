import { randomBytes } from "crypto";
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db/mongodb";
import { E2eePreKey } from "@/lib/db/models";
import {
  buildSpkSignMessage,
  ed25519Sign,
  generateX25519Keypair,
  getServerPublicKeys,
  sealDbSecret,
} from "@/lib/e2ee-crypto";

export const dynamic = "force-dynamic";

const SPK_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const OPK_TTL_MS = 10 * 60 * 1000; // 10 minutes

async function handlePrekeyRequest() {
  try {
    await connectDB();
    // Ensure keys are configured before touching DB state
    getServerPublicKeys();

    const now = Date.now();
    const minValidUntil = new Date(now + 60 * 60 * 1000); // rotate if < 1h remaining

    let spk = await E2eePreKey.findOne({
      type: "SPK",
      expiresAt: { $gt: minValidUntil },
    }).sort({ createdAt: -1 });

    if (!spk) {
      const spkPair = generateX25519Keypair();
      const spkId = randomBytes(8).toString("hex");
      const spkExpiresAtMs = now + SPK_TTL_MS;
      const sig = ed25519Sign(buildSpkSignMessage(spkId, spkPair.pubHex, spkExpiresAtMs));

      spk = await E2eePreKey.create({
        keyId: spkId,
        type: "SPK",
        pubKey: spkPair.pubHex,
        privKeyEnc: sealDbSecret(spkPair.privHex),
        signature: sig.toString("hex"),
        expiresAt: new Date(spkExpiresAtMs),
      });
    }

    const opkPair = generateX25519Keypair();
    const opkId = randomBytes(8).toString("hex");
    const opkExpiresAt = new Date(now + OPK_TTL_MS);

    await E2eePreKey.create({
      keyId: opkId,
      type: "OPK",
      pubKey: opkPair.pubHex,
      privKeyEnc: sealDbSecret(opkPair.privHex),
      signature: "",
      expiresAt: opkExpiresAt,
    });

    return NextResponse.json({
      success: true,
      data: {
        v: 1,
        spkId: spk.keyId,
        spkPub: spk.pubKey,
        spkExpiresAtMs: new Date(spk.expiresAt).getTime(),
        spkSignature: spk.signature,
        opkId,
        opkPub: opkPair.pubHex,
        serverTimeMs: now,
      },
    });
  } catch (error) {
    console.error("E2EE prekey error:", error);
    return NextResponse.json({ success: false, error: "Server key error" }, { status: 500 });
  }
}

export async function GET() {
  return handlePrekeyRequest();
}

export async function POST() {
  return handlePrekeyRequest();
}
