"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { queryClient } from "./queryClient";

interface AdminAuthState {
  isAuthenticated: boolean;
  admin: { id: string; username: string } | null;
  token: string | null;
  _hasHydrated: boolean;
  setHasHydrated: (state: boolean) => void;
  login: (admin: { id: string; username: string }, token: string) => void;
  logout: () => void;
}

interface ResellerAuthState {
  isAuthenticated: boolean;
  reseller: {
    id: string;
    username: string;
    credits: number;
    isActive: boolean;
    isBanned: boolean;
  } | null;
  token: string | null;
  _hasHydrated: boolean;
  setHasHydrated: (state: boolean) => void;
  login: (
    reseller: { id: string; username: string; credits: number; isActive: boolean; isBanned: boolean },
    token: string
  ) => void;
  logout: () => void;
  updateCredits: (credits: number) => void;
  checkBanStatus: () => boolean;
}

const clearAllCache = () => {
  queryClient.cancelQueries();
  queryClient.clear();
};

export const useAdminAuth = create<AdminAuthState>()(
  persist(
    (set) => ({
      isAuthenticated: false,
      admin: null,
      token: null,
      _hasHydrated: false,
      setHasHydrated: (state) => set({ _hasHydrated: state }),
      login: (admin, token) => {
        clearAllCache();
        set({ isAuthenticated: true, admin, token });
      },
      logout: () => {
        clearAllCache();
        set({ isAuthenticated: false, admin: null, token: null });
      },
    }),
    {
      name: "admin-auth-storage",
      onRehydrateStorage: () => (state) => {
        state?.setHasHydrated(true);
      },
    }
  )
);

export const useResellerAuth = create<ResellerAuthState>()(
  persist(
    (set, get) => ({
      isAuthenticated: false,
      reseller: null,
      token: null,
      _hasHydrated: false,
      setHasHydrated: (state) => set({ _hasHydrated: state }),
      login: (reseller, token) => {
        clearAllCache();
        set({ isAuthenticated: true, reseller, token });
      },
      logout: () => {
        clearAllCache();
        set({ isAuthenticated: false, reseller: null, token: null });
      },
      updateCredits: (credits) => {
        const current = get().reseller;
        if (current) {
          set({ reseller: { ...current, credits } });
        }
      },
      checkBanStatus: () => {
        const current = get().reseller;
        if (current?.isBanned) {
          clearAllCache();
          set({ isAuthenticated: false, reseller: null, token: null });
          return true;
        }
        return false;
      },
    }),
    {
      name: "reseller-auth-storage",
      onRehydrateStorage: () => (state) => {
        state?.setHasHydrated(true);
      },
    }
  )
);
