import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db/mongodb";
import { AuthSession } from "@/lib/db/models";
import {
  buildRatchetAad,
  chacha20Poly1305Decrypt,
  chacha20Poly1305Encrypt,
  generateX25519Keypair,
  kdfChainKey,
  kdfRootKey,
  makeNonce,
  unsealDbSecret,
  x25519DH,
} from "@/lib/e2ee-crypto";
import {
  e2eeRatchetEnvelopeSchema,
  e2eeSessionPlaintextSchema,
  parseJsonBody,
} from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const parsedEnv = await parseJsonBody(req, e2eeRatchetEnvelopeSchema);
    if ("errorResponse" in parsedEnv) return parsedEnv.errorResponse;
    const { sessionId, dhPub, pn, n, ct, tag } = parsedEnv.data;

    await connectDB();

    const session = await AuthSession.findOne({ sessionId: sessionId.toLowerCase() });
    if (!session || session.revoked) {
      return NextResponse.json({ success: true, data: { loggedOut: true } });
    }

    const clientDhHex = dhPub.toLowerCase();
    if (clientDhHex === session.clientRatchetPub || n !== 0) {
      return NextResponse.json({ success: false, error: "Ratchet desynchronized" }, { status: 409 });
    }

    const rkCur = Buffer.from(unsealDbSecret(session.rootKeyEnc), "hex");
    const srvPrivHex = unsealDbSecret(session.serverRatchetPrivEnc);
    const dhIn = x25519DH(srvPrivHex, clientDhHex);
    const { nextRk: rkMid, chainKey: ckC2s0 } = kdfRootKey(rkCur, dhIn);
    const { messageKey: mkReq } = kdfChainKey(ckC2s0);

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
      parsedPayload.data.action !== "LOGOUT"
    ) {
      return NextResponse.json({ success: false, error: "Invalid logout payload" }, { status: 400 });
    }

    await AuthSession.findByIdAndUpdate(session._id, { $set: { revoked: true } });

    const dhsNew = generateX25519Keypair();
    const dhOut = x25519DH(dhsNew.privHex, clientDhHex);
    const { chainKey: ckS2c0 } = kdfRootKey(rkMid, dhOut);
    const { messageKey: mkResp } = kdfChainKey(ckS2c0);

    const prevSendN = session.sendMsgNum;
    const respAad = buildRatchetAad(session.sessionId, dhsNew.pubHex, prevSendN, 0);
    const respPlain = Buffer.from(JSON.stringify({ ok: true, action: "REVOKED" }), "utf8");
    const { ciphertext: respCt, tag: respTag } = chacha20Poly1305Encrypt(
      mkResp,
      makeNonce(0x02, 0),
      respPlain,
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
    console.error("E2EE logout error:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
