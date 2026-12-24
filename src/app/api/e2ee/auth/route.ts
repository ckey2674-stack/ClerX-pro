import { randomBytes } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db/mongodb";
import { AuthSession, E2eePreKey } from "@/lib/db/models";
import {
  buildLeaseSignMessage,
  buildRatchetAad,
  chacha20Poly1305Decrypt,
  chacha20Poly1305Encrypt,
  ed25519Sign,
  generateX25519Keypair,
  getDaemonBinKey,
  getServerIdentityPrivHex,
  getServerPublicKeys,
  hkdfSha256,
  kdfChainKey,
  kdfRootKey,
  makeNonce,
  sealDbSecret,
  unsealDbSecret,
  verifyApkSigningCert,
  x25519DH,
} from "@/lib/e2ee-crypto";
import { buildProfileBlob } from "@/lib/game-profile";
import { checkForcedUpdate } from "@/lib/app-update";
import { validateCredentialLicense, validateKeyLicense } from "@/lib/license-validation";
import {
  e2eeAuthEnvelopeSchema,
  e2eeAuthPlaintextSchema,
  parseJsonBody,
} from "@/lib/validation";

export const dynamic = "force-dynamic";

const LEASE_TTL_SEC = 120;
const SESSION_MAX_TTL_MS = 24 * 60 * 60 * 1000;

export async function POST(req: NextRequest) {
  try {
    const parsedEnv = await parseJsonBody(req, e2eeAuthEnvelopeSchema);
    if ("errorResponse" in parsedEnv) return parsedEnv.errorResponse;
    const { ikPub, ekPub, spkId, opkId, ct, tag } = parsedEnv.data;

    await connectDB();

    const nowDate = new Date();
    const [spk, opk] = await Promise.all([
      E2eePreKey.findOne({ keyId: spkId, type: "SPK", expiresAt: { $gt: nowDate } }),
      E2eePreKey.findOneAndDelete({ keyId: opkId, type: "OPK", expiresAt: { $gt: nowDate } }),
    ]);

    if (!spk || !opk) {
      return NextResponse.json(
        { success: false, error: "Expired or already consumed prekey bundle" },
        { status: 401 }
      );
    }

    const serverIkPrivHex = getServerIdentityPrivHex();
    const { x25519PubHex: serverIkPubHex } = getServerPublicKeys();
    const spkPrivHex = unsealDbSecret(spk.privKeyEnc);
    const opkPrivHex = unsealDbSecret(opk.privKeyEnc);

    let dh1: Buffer;
    let dh2: Buffer;
    let dh3: Buffer;
    let dh4: Buffer;
    try {
      dh1 = x25519DH(spkPrivHex, ikPub);
      dh2 = x25519DH(serverIkPrivHex, ekPub);
      dh3 = x25519DH(spkPrivHex, ekPub);
      dh4 = x25519DH(opkPrivHex, ekPub);
    } catch {
      return NextResponse.json({ success: false, error: "Invalid key exchange" }, { status: 401 });
    }

    const ikm = Buffer.concat([Buffer.alloc(32, 0xff), dh1, dh2, dh3, dh4]);
    const master = hkdfSha256(
      ikm,
      Buffer.alloc(32, 0),
      Buffer.from("ClerX-X3DH-Root-v1", "utf8"),
      64
    );
    const rk0 = master.subarray(0, 32);
    const ckC2s0 = master.subarray(32, 64);
    const { messageKey: mk0, nextCk: ckC2s1 } = kdfChainKey(ckC2s0);

    const ad = Buffer.concat([
      Buffer.from("CX-X3DH-v1|", "utf8"),
      Buffer.from(ikPub, "hex"),
      Buffer.from(ekPub, "hex"),
      Buffer.from(serverIkPubHex, "hex"),
      Buffer.from(spkId, "utf8"),
      Buffer.from(opkId, "utf8"),
    ]);

    let authJson: unknown;
    try {
      const pt = chacha20Poly1305Decrypt(
        mk0,
        makeNonce(0x01, 0),
        Buffer.from(ct, "base64"),
        Buffer.from(tag, "base64"),
        ad
      );
      authJson = JSON.parse(pt.toString("utf8"));
    } catch {
      return NextResponse.json({ success: false, error: "E2EE decryption failed" }, { status: 401 });
    }

    const parsedAuth = e2eeAuthPlaintextSchema.safeParse(authJson);
    if (!parsedAuth.success) {
      return NextResponse.json({ success: false, error: "Malformed auth payload" }, { status: 400 });
    }

    const authReq = parsedAuth.data;
    const sigValid = verifyApkSigningCert(authReq.apkSigSha256, authReq.game);
    const forcedUpdate = sigValid
      ? await checkForcedUpdate(authReq.game, authReq.appVersion)
      : { updateRequired: false, update: null };

    // Perform Server Ratchet DH Step 0 regardless of outcome so response is E2EE
    const dhs0 = generateX25519Keypair();
    const dhOut = x25519DH(dhs0.privHex, ekPub);
    const { nextRk: rk1, chainKey: ckS2c0 } = kdfRootKey(rk0, dhOut);
    const { messageKey: mkResp, nextCk: ckS2c1 } = kdfChainKey(ckS2c0);

    let sessionIdHex = "00000000000000000000000000000000";
    let respPayload: Record<string, unknown>;

    if (!sigValid) {
      respPayload = {
        ok: false,
        status: 403,
        error: "App signature verification failed",
      };
    } else if (forcedUpdate.updateRequired && forcedUpdate.update) {
      respPayload = {
        ok: false,
        status: 426,
        forceUpdate: true,
        error: `Update required (v${forcedUpdate.update.version})`,
        update: {
          version: forcedUpdate.update.version,
          updateUrl: forcedUpdate.update.updateUrl,
          buttonName: forcedUpdate.update.buttonName,
          changelog: forcedUpdate.update.changelog,
        },
      };
    } else {
      const licenseRes =
        authReq.authType === "key"
          ? await validateKeyLicense({
              keyValue: authReq.key,
              deviceId: authReq.deviceId,
              game: authReq.game,
            })
          : await validateCredentialLicense({
              username: authReq.username,
              password: authReq.password,
              deviceId: authReq.deviceId,
              game: authReq.game,
            });

      if (!licenseRes.ok) {
        respPayload = {
          ok: false,
          status: licenseRes.status,
          error: licenseRes.error,
        };
      } else if (authReq.game !== "FREE_FIRE" && authReq.game !== "EVO_REBORN") {
        respPayload = {
          ok: false,
          status: 400,
          error: "Game profile not available for this client",
        };
      } else {
        sessionIdHex = randomBytes(16).toString("hex");
        const nowMs = Date.now();
        const licenseExpiryMs = licenseRes.expiresAt
          ? new Date(licenseRes.expiresAt).getTime()
          : nowMs + LEASE_TTL_SEC * 1000;
        const leaseExpiresAtMs = Math.min(nowMs + LEASE_TTL_SEC * 1000, licenseExpiryMs);
        const effectiveTtlSec = Math.max(
          1,
          Math.min(LEASE_TTL_SEC, Math.floor((leaseExpiresAtMs - nowMs) / 1000))
        );

        const { blob: profileBlob, sha256Hex: profileSha256 } = buildProfileBlob(authReq.game);
        const daemonBinKey = getDaemonBinKey();
        const leaseSig = ed25519Sign(
          buildLeaseSignMessage(
            sessionIdHex,
            authReq.deviceId,
            nowMs,
            leaseExpiresAtMs,
            profileSha256
          )
        );

        await AuthSession.create({
          sessionId: sessionIdHex,
          authType: licenseRes.authType,
          keyId: licenseRes.authType === "key" ? licenseRes.recordId : null,
          credentialId: licenseRes.authType === "credential" ? licenseRes.recordId : null,
          deviceId: authReq.deviceId,
          game: authReq.game,
          rootKeyEnc: sealDbSecret(rk1.toString("hex")),
          sendChainKeyEnc: sealDbSecret(ckS2c1.toString("hex")),
          recvChainKeyEnc: sealDbSecret(ckC2s1.toString("hex")),
          serverRatchetPub: dhs0.pubHex,
          serverRatchetPrivEnc: sealDbSecret(dhs0.privHex),
          clientRatchetPub: ekPub.toLowerCase(),
          sendMsgNum: 1,
          recvMsgNum: 1,
          prevChainLen: 0,
          profileSha256,
          revoked: false,
          lastHeartbeatAt: new Date(nowMs),
          leaseExpiresAt: new Date(leaseExpiresAtMs),
          expiresAt: new Date(nowMs + SESSION_MAX_TTL_MS),
        });

        respPayload = {
          ok: true,
          sessionId: sessionIdHex,
          issuedAtMs: nowMs,
          leaseExpiresAtMs,
          leaseTtlSec: effectiveTtlSec,
          daemonBinKey: daemonBinKey.toString("base64"),
          profileBlob: profileBlob.toString("base64"),
          leaseSig: leaseSig.toString("base64"),
          license: {
            authType: licenseRes.authType,
            product: licenseRes.product,
            seller: licenseRes.seller,
            game: licenseRes.game,
            expiresAtMs: licenseRes.expiresAt ? new Date(licenseRes.expiresAt).getTime() : 0,
            remainingDays: licenseRes.remainingDays,
            deviceLimit: licenseRes.deviceLimit,
            devicesUsed: licenseRes.devicesUsed,
          },
        };
      }
    }

    const respPlaintext = Buffer.from(JSON.stringify(respPayload), "utf8");
    const respAad = buildRatchetAad(sessionIdHex, dhs0.pubHex, 0, 0);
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
        sessionId: sessionIdHex,
        dhPub: dhs0.pubHex,
        pn: 0,
        n: 0,
        ct: respCt.toString("base64"),
        tag: respTag.toString("base64"),
      },
    });
  } catch (error) {
    console.error("E2EE auth error:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
