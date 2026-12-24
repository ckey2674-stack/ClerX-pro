type ResellerEventListener = (payload: { type: string; reason?: string; version?: number }) => void;

declare global {
  // eslint-disable-next-line no-var
  var _resellerListeners: Map<string, Set<ResellerEventListener>> | undefined;
}

const resellerListeners = globalThis._resellerListeners ?? new Map<string, Set<ResellerEventListener>>();
globalThis._resellerListeners = resellerListeners;

export function addResellerListener(resellerId: string, listener: ResellerEventListener): () => void {
  let listeners = resellerListeners.get(resellerId);
  if (!listeners) {
    listeners = new Set();
    resellerListeners.set(resellerId, listeners);
  }
  listeners.add(listener);

  return () => {
    const current = resellerListeners.get(resellerId);
    if (!current) return;
    current.delete(listener);
    if (current.size === 0) {
      resellerListeners.delete(resellerId);
    }
  };
}

export function broadcastCredentialChange(resellerId: string) {
  const listeners = resellerListeners.get(resellerId);
  if (!listeners) return;
  const payload = {
    type: "FORCE_LOGOUT",
    reason: "Credentials changed. Please login again.",
  };
  listeners.forEach((listener) => {
    try {
      listener(payload);
    } catch {
      // Ignore closed stream listeners
    }
  });
  resellerListeners.delete(resellerId);
}

export function broadcastPricingUpdated(version: number) {
  const payload = {
    type: "PRICING_UPDATED",
    version,
  };
  resellerListeners.forEach((listeners) => {
    listeners.forEach((listener) => {
      try {
        listener(payload);
      } catch {
        // Ignore closed stream listeners
      }
    });
  });
}
