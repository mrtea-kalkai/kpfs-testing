"use client";

import * as React from "react";
import { usePermissions } from "@/hooks/use-permissions";
import { type Resource } from "@/lib/permissions";
import { Forbidden } from "@/components/forbidden";

interface PermissionGateProps {
  /** Resources gating this view. The user needs at least `read` on one. */
  resources: Resource[];
  /** When set, also require `write` on at least one of the resources. */
  requireWrite?: boolean;
  /** Rendered while the role is loading (briefly, just after login). */
  fallback?: React.ReactNode;
  /** Optional override for the "no access" UI. */
  forbidden?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Client-side guard for pages and sub-views. While roles are loading we
 * render a skeleton; afterwards we either render the children or the
 * `Forbidden` placeholder depending on permissions.
 *
 * Server-side guards (API routes and middleware) are still required to
 * actually protect data — this component only affects UX.
 */
export function PermissionGate({
  resources,
  requireWrite,
  fallback,
  forbidden,
  children,
}: PermissionGateProps) {
  const { canRead, canWrite, isLoading } = usePermissions();

  if (isLoading) {
    return (
      <>{fallback ?? (
        <div className="p-8 text-sm text-gray-400">Berechtigungen werden geprüft…</div>
      )}</>
    );
  }

  const allowed = requireWrite
    ? resources.some((r) => canWrite(r))
    : resources.some((r) => canRead(r));

  if (!allowed) {
    return <>{forbidden ?? <Forbidden />}</>;
  }

  return <>{children}</>;
}
