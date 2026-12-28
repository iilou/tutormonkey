"use client";

import { QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { ErrorBoundary } from "react-error-boundary";

import { MainErrorFallback } from "@/components/errors/main";
import { ThemeProvider } from "@/components/layouts/theme-provider";
import { Notifications } from "@/components/ui/notifications";
import { useVisibleArea } from "@/hooks/use-visible-area";
import { createQueryClient } from "@/lib/react-query";

export function AppProvider({ children }: { children: ReactNode }) {
  const [queryClient] = useState(createQueryClient);
  useVisibleArea();

  return (
    <ErrorBoundary FallbackComponent={MainErrorFallback}>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          {children}
          <Notifications />
        </ThemeProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
