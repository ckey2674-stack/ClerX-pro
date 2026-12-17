"use client";

import { QueryClientProvider } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/toaster";
import { SessionExpirationProvider } from "@/components/session-expiration-provider";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <SessionExpirationProvider>
          <div className="dark min-h-screen bg-background text-foreground">{children}</div>
          <Toaster />
        </SessionExpirationProvider>
      </TooltipProvider>
    </QueryClientProvider>
  );
}
