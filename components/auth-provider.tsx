"use client";

import { SessionProvider } from "next-auth/react";
import { PermissionsProvider } from "@/hooks/use-permissions";

export function AuthProvider({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider>
      <PermissionsProvider>{children}</PermissionsProvider>
    </SessionProvider>
  );
}
