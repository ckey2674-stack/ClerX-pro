import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  createPrivateKey,
  createPublicKey,
  diffieHellman,
  generateKeyPairSync,
  hkdfSync,
  randomBytes,
  sign as cryptoSign,
  timingSafeEqual,
  verify as cryptoVerify,
} from "crypto";

const X25519_PKCS8_PREFIX = Buffer.from("302e020100300506032b656e04220420", "hex");
const X25519_SPKI_PREFIX = Buffer.from("302a300506032b656e032100", "hex");
const ED25519_PKCS8_PREFIX = Buffer.from("302e020100300506032b657004220420", "hex");
const ED25519_SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

function readHex32Env(name: string): Buffer {
  const val = process.env[name]?.trim() || "";
  if (!/^[0-9a-fA-F]{64}$/.test(val)) {
    throw new Error(`${name} environment variable must be a 64-char hex 32-byte key`);
  }
  return Buffer.from(val, "hex");
}

export function getDaemonBinKey(): Buffer {
  return readHex32Env("DAEMON_BIN_KEY");
}

function readHex32EnvList(name: string): Buffer[] {
  const raw = process.env[name]?.trim() || "";
  if (!raw) return [];
  const out: Buffer[] = [];
  for (const part of raw.split(",")) {
    const val = part.trim();
    if (/^[0-9a-fA-F]{64}$/.test(val)) {
      out.push(Buffer.from(val, "hex"));
    }
  }
  return out;
}

export function verifyApkSigningCert(
  apkSigSha256: string | undefined,
  game?: "FREE_FIRE" | "BGMI" | "EVO_REBORN"
): boolean {
  if (!apkSigSha256 || !/^[0-9a-fA-F]{64}$/.test(apkSigSha256)) {
    return false;
  }
  const actual = Buffer.from(apkSigSha256, "hex");
  if (actual.length !== 32) {
    return false;
  }

  if (game === "EVO_REBORN") {
    const evoCandidates = readHex32EnvList("EVO_APK_SIGNING_CERT_SHA256");
    if (evoCandidates.length === 0) {
      console.error("EVO_APK_SIGNING_CERT_SHA256 environment variable is not configured");
      return false;
    }
    return evoCandidates.some((expected) => timingSafeEqual(actual, expected));
  }

  const expected = readHex32Env("APK_SIGNING_CERT_SHA256");
  return timingSafeEqual(actual, expected);
}

function getServerX25519Priv(): Buffer {
  return readHex32Env("E2EE_SERVER_X25519_PRIV");
}

function getServerEd25519Seed(): Buffer {
  return readHex32Env("E2EE_SERVER_ED25519_PRIV");
}

function getDbSealingKey(): Buffer {
  const ikm = Buffer.concat([
    getServerX25519Priv(),
    Buffer.from(process.env.SESSION_SECRET || "clerx-fallback-seal", "utf8"),
  ]);
  return hkdfSha256(ikm, Buffer.alloc(32, 0), Buffer.from("ClerX-DB-Seal-v1", "utf8"), 32);
}

export function getServerPublicKeys(): { x25519PubHex: string; ed25519PubHex: string } {
  const xPriv = createPrivateKey({
    key: Buffer.concat([X25519_PKCS8_PREFIX, getServerX25519Priv()]),
    format: "der",
    type: "pkcs8",
  });
  const xPubDer = createPublicKey(xPriv).export({ type: "spki", format: "der" });

  const ePriv = createPrivateKey({
    key: Buffer.concat([ED25519_PKCS8_PREFIX, getServerEd25519Seed()]),
    format: "der",
    type: "pkcs8",
  });
  const ePubDer = createPublicKey(ePriv).export({ type: "spki", format: "der" });

  return {
    x25519PubHex: xPubDer.subarray(xPubDer.length - 32).toString("hex"),
    ed25519PubHex: ePubDer.subarray(ePubDer.length - 32).toString("hex"),
  };
}

export function getServerIdentityPrivHex(): string {
  return getServerX25519Priv().toString("hex");
}

export function generateX25519Keypair(): { privHex: string; pubHex: string } {
  const { privateKey, publicKey } = generateKeyPairSync("x25519");
  const privDer = privateKey.export({ type: "pkcs8", format: "der" });
  const pubDer = publicKey.export({ type: "spki", format: "der" });
  return {
    privHex: privDer.subarray(privDer.length - 32).toString("hex"),
    pubHex: pubDer.subarray(pubDer.length - 32).toString("hex"),
  };
}

export function x25519DH(privHex: string, pubHex: string): Buffer {
  if (!/^[0-9a-fA-F]{64}$/.test(privHex) || !/^[0-9a-fA-F]{64}$/.test(pubHex)) {
    throw new Error("Invalid X25519 key format");
  }
  const pubBuf = Buffer.from(pubHex, "hex");
  if (pubBuf.every((b) => b === 0)) {
    throw new Error("Rejected all-zero X25519 public key");
  }
  const privKey = createPrivateKey({
    key: Buffer.concat([X25519_PKCS8_PREFIX, Buffer.from(privHex, "hex")]),
    format: "der",
    type: "pkcs8",
  });
  const pubKey = createPublicKey({
    key: Buffer.concat([X25519_SPKI_PREFIX, pubBuf]),
    format: "der",
    type: "spki",
  });
  const shared = diffieHellman({ privateKey: privKey, publicKey: pubKey });
  if (shared.length !== 32 || shared.every((b) => b === 0)) {
    throw new Error("Invalid X25519 shared secret");
  }
  return shared;
}

export function ed25519Sign(message: Buffer): Buffer {
  const privKey = createPrivateKey({
    key: Buffer.concat([ED25519_PKCS8_PREFIX, getServerEd25519Seed()]),
    format: "der",
    type: "pkcs8",
  });
  return cryptoSign(null, message, privKey);
}

export function ed25519Verify(pubHex: string, message: Buffer, sig: Buffer): boolean {
  if (!/^[0-9a-fA-F]{64}$/.test(pubHex) || sig.length !== 64) {
    return false;
  }
  const pubKey = createPublicKey({
    key: Buffer.concat([ED25519_SPKI_PREFIX, Buffer.from(pubHex, "hex")]),
    format: "der",
    type: "spki",
  });
  return cryptoVerify(null, message, pubKey, sig);
}

export function sha256(data: Buffer | string): Buffer {
  return createHash("sha256").update(data).digest();
}

export function hmacSha256(key: Buffer, data: Buffer): Buffer {
  return createHmac("sha256", key).update(data).digest();
}

export function hkdfSha256(ikm: Buffer, salt: Buffer, info: Buffer, length: number): Buffer {
  return Buffer.from(hkdfSync("sha256", ikm, salt, info, length));
}

export function makeNonce(dirByte: number, msgNum: number): Buffer {
  const nonce = Buffer.alloc(12, 0);
  nonce[3] = dirByte & 0xff;
  nonce.writeUInt32BE(msgNum >>> 0, 8);
  return nonce;
}

export function chacha20Poly1305Encrypt(
  key: Buffer,
  nonce12: Buffer,
  plaintext: Buffer,
  aad: Buffer
): { ciphertext: Buffer; tag: Buffer } {
  const cipher = createCipheriv("chacha20-poly1305", key, nonce12, { authTagLength: 16 });
  if (aad.length > 0) cipher.setAAD(aad, { plaintextLength: plaintext.length });
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return { ciphertext, tag };
}

export function chacha20Poly1305Decrypt(
  key: Buffer,
  nonce12: Buffer,
  ciphertext: Buffer,
  tag: Buffer,
  aad: Buffer
): Buffer {
  if (tag.length !== 16) {
    throw new Error("Invalid AEAD tag length");
  }
  const decipher = createDecipheriv("chacha20-poly1305", key, nonce12, { authTagLength: 16 });
  decipher.setAuthTag(tag);
  if (aad.length > 0) decipher.setAAD(aad, { plaintextLength: ciphertext.length });
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

export function kdfRootKey(rk: Buffer, dhOut: Buffer): { nextRk: Buffer; chainKey: Buffer } {
  const out = hkdfSha256(dhOut, rk, Buffer.from("ClerX-DR-RK-v1", "utf8"), 64);
  return {
    nextRk: out.subarray(0, 32),
    chainKey: out.subarray(32, 64),
  };
}

export function kdfChainKey(ck: Buffer): { messageKey: Buffer; nextCk: Buffer } {
  const messageKey = hmacSha256(ck, Buffer.from([0x01]));
  const nextCk = hmacSha256(ck, Buffer.from([0x02]));
  return { messageKey, nextCk };
}

export function sealDbSecret(plainHex: string): string {
  const key = getDbSealingKey();
  const nonce = randomBytes(12);
  const pt = Buffer.from(plainHex, "hex");
  const { ciphertext, tag } = chacha20Poly1305Encrypt(
    key,
    nonce,
    pt,
    Buffer.from("ClerX-DB-Secret", "utf8")
  );
  return Buffer.concat([nonce, tag, ciphertext]).toString("hex");
}

export function unsealDbSecret(sealedHex: string): string {
  const raw = Buffer.from(sealedHex, "hex");
  if (raw.length < 28) {
    throw new Error("Corrupted sealed DB secret");
  }
  const key = getDbSealingKey();
  const nonce = raw.subarray(0, 12);
  const tag = raw.subarray(12, 28);
  const ct = raw.subarray(28);
  const pt = chacha20Poly1305Decrypt(
    key,
    nonce,
    ct,
    tag,
    Buffer.from("ClerX-DB-Secret", "utf8")
  );
  return pt.toString("hex");
}

export function buildRatchetAad(
  sessionIdHex: string,
  dhPubHex: string,
  pn: number,
  n: number
): Buffer {
  const prefix = Buffer.from("CX-DR-v1|", "utf8");
  const sid = Buffer.from(sessionIdHex, "hex");
  const dh = Buffer.from(dhPubHex, "hex");
  const counters = Buffer.alloc(8);
  counters.writeUInt32BE(pn >>> 0, 0);
  counters.writeUInt32BE(n >>> 0, 4);
  return Buffer.concat([prefix, sid, dh, counters]);
}

export function buildSpkSignMessage(spkId: string, spkPubHex: string, expiresAtMs: number): Buffer {
  return Buffer.from(`CX-SPK-v1|${spkId}|${spkPubHex}|${expiresAtMs}`, "utf8");
}

export function buildLeaseSignMessage(
  sessionIdHex: string,
  deviceId: string,
  issuedAtMs: number,
  leaseExpiresAtMs: number,
  profileSha256Hex: string
): Buffer {
  return Buffer.from(
    `CX-LEASE-v1|${sessionIdHex}|${deviceId}|${issuedAtMs}|${leaseExpiresAtMs}|${profileSha256Hex}`,
    "utf8"
  );
}
