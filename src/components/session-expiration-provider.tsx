"use client";

import { useEffect, useRef, useCallback } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  queryClient,
  setForceLogoutCallback,
  clearForceLogoutCallback,
  updateForceLogoutCallback,
  type AuthRole,
} from "@/lib/queryClient";
import { useAdminAuth, useResellerAuth } from "@/lib/auth";
import { useToast } from "@/hooks/use-toast";
import { useAdminTokenExpiration } from "@/hooks/use-admin-token-expiration";
import { useResellerTokenExpiration } from "@/hooks/use-reseller-token-expiration";

export function SessionExpirationProvider({ children }: { children: React.ReactNode }) {
  const adminAuth = useAdminAuth();
  const resellerAuth = useResellerAuth();
  const { toast } = useToast();
  const router = useRouter();
  const pathname = usePathname();

  const adminAuthRef = useRef(adminAuth);
  const resellerAuthRef = useRef(resellerAuth);
  const toastRef = useRef(toast);
  const routerRef = useRef(router);
  const pathnameRef = useRef(pathname);

  adminAuthRef.current = adminAuth;
  resellerAuthRef.current = resellerAuth;
  toastRef.current = toast;
  routerRef.current = router;
  pathnameRef.current = pathname;

  useAdminTokenExpiration();
  useResellerTokenExpiration();

  const handleForceLogout = useCallback((reason: string, role?: AuthRole) => {
    const targetRole: AuthRole | null =
      role ??
      (pathnameRef.current.startsWith("/reseller")
        ? "reseller"
        : pathnameRef.current.startsWith("/admin")
          ? "admin"
          : adminAuthRef.current.isAuthenticated
            ? "admin"
            : resellerAuthRef.current.isAuthenticated
              ? "reseller"
              : null);

    if (targetRole === "admin" && adminAuthRef.current.isAuthenticated) {
      queryClient.cancelQueries();
      queryClient.clear();
      adminAuthRef.current.logout();
      toastRef.current({
        title: "Session Expired",
        description: reason,
        variant: "destructive",
      });
      routerRef.current.push("/");
    } else if (targetRole === "reseller" && resellerAuthRef.current.isAuthenticated) {
      queryClient.cancelQueries();
      queryClient.clear();
      resellerAuthRef.current.logout();
      toastRef.current({
        title: "Session Expired",
        description: reason,
        variant: "destructive",
      });
      routerRef.current.push("/reseller/login");
    }
  }, []);

  useEffect(() => {
    setForceLogoutCallback(handleForceLogout);
    return () => {
      clearForceLogoutCallback();
    };
  }, [handleForceLogout]);

  useEffect(() => {
    updateForceLogoutCallback(handleForceLogout);
  }, [adminAuth.isAuthenticated, resellerAuth.isAuthenticated, handleForceLogout]);

  return <>{children}</>;
}
