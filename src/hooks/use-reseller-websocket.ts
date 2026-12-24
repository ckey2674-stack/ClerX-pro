"use client";

import { useEffect, useRef, useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { useResellerAuth } from "@/lib/auth";
import { useToast } from "./use-toast";
import { queryClient } from "@/lib/queryClient";

export function useResellerWebSocket() {
  const { token, logout, isAuthenticated } = useResellerAuth();
  const { toast } = useToast();
  const router = useRouter();
  const eventSourceRef = useRef<EventSource | null>(null);
  const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const forceLogoutRef = useRef(false);
  const reconnectAttemptsRef = useRef(0);
  const [isConnected, setIsConnected] = useState(false);
  const maxReconnectAttempts = 5;

  const handleForceLogout = useCallback(
    (reason?: string) => {
      forceLogoutRef.current = true;
      setIsConnected(false);
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
        reconnectTimeoutRef.current = null;
      }
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
        eventSourceRef.current = null;
      }
      queryClient.clear();
      logout();
      toast({
        title: "Session Ended",
        description: reason || "Your credentials have been changed. Please login again.",
        variant: "destructive",
      });
      router.push("/reseller/login");
    },
    [logout, toast, router]
  );

  const connect = useCallback(() => {
    if (!token || !isAuthenticated || forceLogoutRef.current) return;
    if (eventSourceRef.current) return;
    if (reconnectAttemptsRef.current >= maxReconnectAttempts) return;

    try {
      const es = new EventSource(`/api/reseller/events?token=${encodeURIComponent(token)}`);
      eventSourceRef.current = es;

      es.onopen = () => {
        setIsConnected(true);
        reconnectAttemptsRef.current = 0;
      };

      es.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.type === "FORCE_LOGOUT") {
            handleForceLogout(data.reason);
          } else if (data.type === "AUTH_FAILED") {
            handleForceLogout("Your session has expired. Please login again.");
          } else if (data.type === "AUTH_SUCCESS") {
            setIsConnected(true);
            reconnectAttemptsRef.current = 0;
            queryClient.invalidateQueries({ queryKey: ["/api/pricing"] });
          } else if (data.type === "PRICING_UPDATED") {
            queryClient.invalidateQueries({ queryKey: ["/api/pricing"] });
          }
        } catch {
          // Ignore malformed event payloads
        }
      };

      es.onerror = () => {
        setIsConnected(false);
        es.close();
        eventSourceRef.current = null;

        if (isAuthenticated && token && !forceLogoutRef.current) {
          reconnectAttemptsRef.current++;
          if (reconnectAttemptsRef.current < maxReconnectAttempts) {
            const delay = Math.min(5000 * reconnectAttemptsRef.current, 30000);
            reconnectTimeoutRef.current = setTimeout(() => {
              connect();
            }, delay);
          }
        }
      };
    } catch {
      setIsConnected(false);
    }
  }, [token, isAuthenticated, handleForceLogout]);

  useEffect(() => {
    forceLogoutRef.current = false;
    reconnectAttemptsRef.current = 0;

    if (isAuthenticated && token) {
      connect();
    }

    return () => {
      setIsConnected(false);
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
        reconnectTimeoutRef.current = null;
      }
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
        eventSourceRef.current = null;
      }
    };
  }, [isAuthenticated, token, connect]);

  return { isConnected };
}
