"use client";

import { QueryClient, QueryFunction } from "@tanstack/react-query";
import { isTokenExpired } from "./token-utils";

export type AuthRole = "admin" | "reseller";
type ForceLogoutHandler = (reason: string, role?: AuthRole) => void;

class ForceLogoutManager {
  private callback: ForceLogoutHandler | null = null;
  private pendingReasons: Array<{ reason: string; role?: AuthRole }> = [];

  setCallback(callback: ForceLogoutHandler) {
    this.callback = callback;
    this.flushPending();
  }

  updateCallback(callback: ForceLogoutHandler) {
    this.callback = callback;
  }

  clearCallback() {
    this.callback = null;
    this.pendingReasons = [];
  }

  trigger(reason: string, role?: AuthRole) {
    if (this.callback) {
      this.callback(reason, role);
    } else {
      this.pendingReasons.push({ reason, role });
    }
  }

  private flushPending() {
    if (this.callback && this.pendingReasons.length > 0) {
      const next = this.pendingReasons[0];
      this.pendingReasons = [];
      this.callback(next.reason, next.role);
    }
  }
}

const forceLogoutManager = new ForceLogoutManager();

export function setForceLogoutCallback(callback: ForceLogoutHandler) {
  forceLogoutManager.setCallback(callback);
}

export function updateForceLogoutCallback(callback: ForceLogoutHandler) {
  forceLogoutManager.updateCallback(callback);
}

export function clearForceLogoutCallback() {
  forceLogoutManager.clearCallback();
}

function triggerForceLogout(reason: string, role?: AuthRole) {
  forceLogoutManager.trigger(reason, role);
}

function getRoleForUrl(url: string): AuthRole | null {
  if (url.startsWith("/api/admin")) return "admin";
  if (url.startsWith("/api/reseller")) return "reseller";
  return null;
}

function readStoredToken(storageKey: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return typeof parsed?.state?.token === "string" ? parsed.state.token : null;
  } catch {
    return null;
  }
}

function checkTokenBeforeRequest(url: string): boolean {
  if (typeof window === "undefined") return true;

  const role = getRoleForUrl(url);
  if (role === "admin") {
    const token = readStoredToken("admin-auth-storage");
    if (token && isTokenExpired(token)) {
      triggerForceLogout("Your session has expired after 24 hours. Please login again.", "admin");
      return false;
    }
    return true;
  }

  if (role === "reseller") {
    const token = readStoredToken("reseller-auth-storage");
    if (token && isTokenExpired(token)) {
      triggerForceLogout("Your session has expired after 24 hours. Please login again.", "reseller");
      return false;
    }
    return true;
  }

  return true;
}

function getAuthToken(url: string): string | null {
  const role = getRoleForUrl(url);
  if (role === "admin") {
    return readStoredToken("admin-auth-storage");
  }
  if (role === "reseller") {
    return readStoredToken("reseller-auth-storage");
  }
  return readStoredToken("admin-auth-storage") ?? readStoredToken("reseller-auth-storage");
}

async function throwIfResNotOk(res: Response, role: AuthRole | null) {
  if (!res.ok) {
    let errorMessage = res.statusText;
    let forceLogout = false;

    try {
      const data = await res.json();
      errorMessage = data.error || data.message || errorMessage;
      forceLogout = data.forceLogout === true;
    } catch {
      const text = await res.text();
      if (text) errorMessage = text;
    }

    if (res.status === 401 || forceLogout) {
      triggerForceLogout(
        errorMessage || "Your session has expired. Please login again.",
        role ?? undefined
      );
    }

    throw new Error(errorMessage);
  }
}

export async function apiRequest<T = unknown>(
  method: string,
  url: string,
  data?: unknown | undefined
): Promise<T> {
  if (!checkTokenBeforeRequest(url)) {
    throw new Error("Session expired");
  }

  const role = getRoleForUrl(url);
  const token = getAuthToken(url);
  const headers: Record<string, string> = {};

  if (data) {
    headers["Content-Type"] = "application/json";
  }

  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const res = await fetch(url, {
    method,
    headers,
    body: data ? JSON.stringify(data) : undefined,
    credentials: "include",
  });

  await throwIfResNotOk(res, role);
  return res.json();
}

type UnauthorizedBehavior = "returnNull" | "throw";
export function getQueryFn<T>({
  on401: unauthorizedBehavior,
}: {
  on401: UnauthorizedBehavior;
}): QueryFunction<T> {
  return async ({ queryKey }) => {
    const url = queryKey.join("/") as string;
    if (!checkTokenBeforeRequest(url)) {
      throw new Error("Session expired");
    }

    const role = getRoleForUrl(url);
    const token = getAuthToken(url);
    const headers: Record<string, string> = {};

    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }

    const res = await fetch(url, {
      credentials: "include",
      headers,
    });

    if (unauthorizedBehavior === "returnNull" && res.status === 401) {
      triggerForceLogout("Your session has expired. Please login again.", role ?? undefined);
      return null as unknown as T;
    }

    await throwIfResNotOk(res, role);
    return await res.json();
  };
}

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      queryFn: getQueryFn({ on401: "throw" }),
      refetchInterval: false,
      refetchOnWindowFocus: false,
      staleTime: 30000,
      retry: false,
    },
    mutations: {
      retry: false,
    },
  },
});
