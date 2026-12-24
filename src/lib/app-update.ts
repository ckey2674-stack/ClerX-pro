import { AppUpdate } from "@/lib/db/models";
import type { GameType } from "@shared/schema";

export interface AppUpdateInfo {
  version: string;
  updateUrl: string;
  buttonName: string;
  changelog: string;
}

function parseVersionParts(raw: string): number[] {
  const cleaned = raw.trim().replace(/^v/i, "").split(/[-+\s]/)[0] || "";
  if (!cleaned) return [0];
  return cleaned.split(".").map((seg) => {
    const m = /^(\d+)/.exec(seg.trim());
    return m ? parseInt(m[1], 10) : 0;
  });
}

/**
 * Returns > 0 if a > b, < 0 if a < b, 0 if equal.
 */
export function compareVersions(a: string, b: string): number {
  const pa = parseVersionParts(a);
  const pb = parseVersionParts(b);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

export async function getLatestActiveUpdate(game: GameType): Promise<AppUpdateInfo | null> {
  const updates = await AppUpdate.find({ game, isActive: true }).sort({ createdAt: -1 });
  if (!updates || updates.length === 0) return null;

  let best = updates[0];
  for (let i = 1; i < updates.length; i++) {
    if (compareVersions(updates[i].version, best.version) > 0) {
      best = updates[i];
    }
  }
  return {
    version: best.version,
    updateUrl: best.updateUrl,
    buttonName: best.buttonName || "Update",
    changelog: best.changelog || "",
  };
}

export async function checkForcedUpdate(
  game: GameType,
  clientVersion: string | null | undefined
): Promise<{ updateRequired: boolean; update: AppUpdateInfo | null }> {
  const latest = await getLatestActiveUpdate(game);
  if (!latest) {
    return { updateRequired: false, update: null };
  }
  const ver = (clientVersion || "").trim();
  if (!ver) {
    return { updateRequired: true, update: latest };
  }
  if (compareVersions(latest.version, ver) > 0) {
    return { updateRequired: true, update: latest };
  }
  return { updateRequired: false, update: latest };
}
