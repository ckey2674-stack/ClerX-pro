"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAdminAuth, useResellerAuth } from "@/lib/auth";

export function AdminRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, _hasHydrated } = useAdminAuth();
  const router = useRouter();

  useEffect(() => {
    if (_hasHydrated && !isAuthenticated) {
      router.replace("/");
    }
  }, [_hasHydrated, isAuthenticated, router]);

  if (!_hasHydrated || !isAuthenticated) {
    return null;
  }

  return <>{children}</>;
}

export function ResellerRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, reseller, _hasHydrated } = useResellerAuth();
  const router = useRouter();

  useEffect(() => {
    if (_hasHydrated && (!isAuthenticated || reseller?.isBanned)) {
      router.replace("/reseller/login");
    }
  }, [_hasHydrated, isAuthenticated, reseller?.isBanned, router]);

  if (!_hasHydrated || !isAuthenticated || reseller?.isBanned) {
    return null;
  }

  return <>{children}</>;
}
