import { randomBytes, randomInt } from "crypto";

export function generateKey(length = 10): string {
  const safeLength = Math.max(10, length);
  let key = String(randomInt(1, 10));
  for (let i = 1; i < safeLength; i++) {
    key += String(randomInt(0, 10));
  }
  return key;
}

export function generateToken(): string {
  return "REF-" + randomBytes(8).toString("hex").toUpperCase();
}

export function generateUsername(): string {
  const adjectives = [
    "swift",
    "bold",
    "quick",
    "prime",
    "elite",
    "alpha",
    "omega",
    "cyber",
    "turbo",
    "ultra",
  ];
  const nouns = [
    "wolf",
    "hawk",
    "tiger",
    "lion",
    "eagle",
    "dragon",
    "knight",
    "ninja",
    "ghost",
    "storm",
  ];
  const adj = adjectives[Math.floor(Math.random() * adjectives.length)];
  const noun = nouns[Math.floor(Math.random() * nouns.length)];
  const num = Math.floor(Math.random() * 9999)
    .toString()
    .padStart(4, "0");
  return `${adj}${noun}${num}`;
}

export function generatePassword(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  let password = "";
  for (let i = 0; i < 10; i++) {
    password += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return password;
}
