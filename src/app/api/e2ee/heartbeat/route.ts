import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db/mongodb";
import { AuthSession } from "@/lib/db/models";
import {
  buildLeaseSignMessage,
  buildRatchetAad,
  chacha20Poly1305Decrypt,
  chacha20Poly1305Encrypt,
  ed25519Sign,
  generateX25519Keypair,
  kdfChainKey,
  kdfRootKey,
  makeNonce,
  sealDbSecret,
  unsealDbSecret,
  verifyApkSigningCert,
  x25519DH,
} from "@/lib/e2ee-crypto";
import { checkForcedUpdate } from "@/lib/app-update";
import { verifyActiveSessionLicense } from "@/lib/license-validation";
import {
  e2eeRatchetEnvelopeSchema,
  e2eeSessionPlaintextSchema,
  parseJsonBody,
} from "@/lib/validation";

export const dynamic = "force-dynamic";

const LEASE_TTL_SEC = 120;

export async function POST(req: NextRequest) {
  try {
    const parsedEnv = await parseJsonBody(req, e2eeRatchetEnvelopeSchema);
    if ("errorResponse" in parsedEnv) return parsedEnv.errorResponse;
    const { sessionId, dhPub, pn, n, ct, tag } = parsedEnv.data;

    await connectDB();

    const session = await AuthSession.findOne({ sessionId: sessionId.toLowerCase() });
    if (!session || session.revoked || new Date(session.expiresAt) <= new Date()) {
      return NextResponse.json(
        { success: false, error: "Session revoked or expired" },
        { status: 401 }
      );
    }

    const clientDhHex = dhPub.toLowerCase();
    if (clientDhHex === session.clientRatchetPub || n !== 0) {
      return NextResponse.json(
        { success: false, error: "Ratchet desynchronized" },
        { status: 409 }
      );
    }

    const rkCur = Buffer.from(unsealDbSecret(session.rootKeyEnc), "hex");
    const srvPrivHex = unsealDbSecret(session.serverRatchetPrivEnc);

    let dhIn: Buffer;
    try {
      dhIn = x25519DH(srvPrivHex, clientDhHex);
    } catch {
      return NextResponse.json({ success: false, error: "Invalid ratchet key" }, { status: 401 });
    }

    const { nextRk: rkMid, chainKey: ckC2s0 } = kdfRootKey(rkCur, dhIn);
    const { messageKey: mkReq, nextCk: ckC2s1 } = kdfChainKey(ckC2s0);

    let reqJson: unknown;
    try {
      const aad = buildRatchetAad(session.sessionId, clientDhHex, pn, n);
      const pt = chacha20Poly1305Decrypt(
        mkReq,
        makeNonce(0x01, n),
        Buffer.from(ct, "base64"),
        Buffer.from(tag, "base64"),
        aad
      );
      reqJson = JSON.parse(pt.toString("utf8"));
    } catch {
      return NextResponse.json({ success: false, error: "E2EE decryption failed" }, { status: 401 });
    }

    const parsedPayload = e2eeSessionPlaintextSchema.safeParse(reqJson);
    if (
      !parsedPayload.success ||
      parsedPayload.data.sessionId.toLowerCase() !== session.sessionId ||
      parsedPayload.data.deviceId !== session.deviceId ||
      parsedPayload.data.action !== "HEARTBEAT"
    ) {
      return NextResponse.json({ success: false, error: "Invalid heartbeat payload" }, { status: 400 });
    }

    // Re-check APK signing cert, forced app update, and live license status in MongoDB
    const sigValid = verifyApkSigningCert(parsedPayload.data.apkSigSha256, session.game);
    const forcedUpdate =
      sigValid && parsedPayload.data.appVersion
        ? await checkForcedUpdate(session.game, parsedPayload.data.appVersion)
        : { updateRequired: false, update: null };

    const liveStatus = !sigValid
      ? { ok: false as const, reason: "App integrity verification failed" }
      : forcedUpdate.updateRequired
      ? { ok: false as const, reason: `Update required (v${forcedUpdate.update?.version})` }
      : await verifyActiveSessionLicense({
          authType: session.authType,
          keyId: session.keyId,
          credentialId: session.credentialId,
          deviceId: session.deviceId,
          game: session.game,
        });

    // Advance Server Send DH Ratchet
    const dhsNew = generateX25519Keypair();
    const dhOut = x25519DH(dhsNew.privHex, clientDhHex);
    const { nextRk: rkNext, chainKey: ckS2c0 } = kdfRootKey(rkMid, dhOut);
    const { messageKey: mkResp, nextCk: ckS2c1 } = kdfChainKey(ckS2c0);

    const nowMs = Date.now();
    const prevSendN = session.sendMsgNum;
    let leaseExpiresAtMs = nowMs;
    let respPayload: Record<string, unknown>;

    if (!liveStatus.ok) {
      respPayload = {
        ok: false,
        action: "REVOKE",
        reason: liveStatus.reason,
      };
    } else {
      const licenseExpiryMs = liveStatus.expiresAt
        ? new Date(liveStatus.expiresAt).getTime()
        : nowMs + LEASE_TTL_SEC * 1000;
      leaseExpiresAtMs = Math.min(nowMs + LEASE_TTL_SEC * 1000, licenseExpiryMs);
      const effectiveTtlSec = Math.max(
        1,
        Math.min(LEASE_TTL_SEC, Math.floor((leaseExpiresAtMs - nowMs) / 1000))
      );

      const leaseSig = ed25519Sign(
        buildLeaseSignMessage(
          session.sessionId,
          session.deviceId,
          nowMs,
          leaseExpiresAtMs,
          session.profileSha256
        )
      );

      respPayload = {
        ok: true,
        action: "CONTINUE",
        issuedAtMs: nowMs,
        leaseExpiresAtMs,
        leaseTtlSec: effectiveTtlSec,
        leaseSig: leaseSig.toString("base64"),
        seller: liveStatus.seller,
        expiresAtMs: liveStatus.expiresAt ? new Date(liveStatus.expiresAt).getTime() : 0,
        remainingDays: liveStatus.remainingDays,
      };
    }

    // Atomic CAS update prevents concurrent replay of the same ratchet step
    const updated = await AuthSession.findOneAndUpdate(
      {
        _id: session._id,
        revoked: false,
        clientRatchetPub: session.clientRatchetPub,
      },
      {
        $set: {
          rootKeyEnc: sealDbSecret(rkNext.toString("hex")),
          sendChainKeyEnc: sealDbSecret(ckS2c1.toString("hex")),
          recvChainKeyEnc: sealDbSecret(ckC2s1.toString("hex")),
          serverRatchetPub: dhsNew.pubHex,
          serverRatchetPrivEnc: sealDbSecret(dhsNew.privHex),
          clientRatchetPub: clientDhHex,
          sendMsgNum: 1,
          recvMsgNum: 1,
          prevChainLen: prevSendN,
          revoked: !liveStatus.ok,
          lastHeartbeatAt: new Date(nowMs),
          leaseExpiresAt: new Date(leaseExpiresAtMs),
        },
      },
      { new: true }
    );

    if (!updated) {
      return NextResponse.json(
        { success: false, error: "Concurrent ratchet step rejected" },
        { status: 409 }
      );
    }

    const respPlaintext = Buffer.from(JSON.stringify(respPayload), "utf8");
    const respAad = buildRatchetAad(session.sessionId, dhsNew.pubHex, prevSendN, 0);
    const { ciphertext: respCt, tag: respTag } = chacha20Poly1305Encrypt(
      mkResp,
      makeNonce(0x02, 0),
      respPlaintext,
      respAad
    );

    return NextResponse.json({
      success: true,
      data: {
        v: 1,
        sessionId: session.sessionId,
        dhPub: dhsNew.pubHex,
        pn: prevSendN,
        n: 0,
        ct: respCt.toString("base64"),
        tag: respTag.toString("base64"),
      },
    });
  } catch (error) {
    console.error("E2EE heartbeat error:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
