"use client";

import * as React from "react";
import {
  type Access,
  type AppRole,
  type Resource,
  canRead,
  canWrite,
  getAccess,
} from "@/lib/permissions";

interface PermissionsContextValue {
  appRole: AppRole | null;
  /** Program the current user is locked to (programmleiter). null otherwise. */
  assignedProgramId: string | null;
  /**
   * True when the program filter must be force-set to `assignedProgramId`
   * and not editable. Currently true exactly for programmleiter with an
   * assigned program.
   */
  isProgramLocked: boolean;
  isLoading: boolean;
  canRead: (resource: Resource) => boolean;
  canWrite: (resource: Resource) => boolean;
  getAccess: (resource: Resource) => Access;
}

const PermissionsContext = React.createContext<PermissionsContextValue | null>(
  null,
);

/**
 * Loads the current user's `app_role` and `assigned_program_id` once per
 * session and exposes permission + scoping helpers to client components.
 * `kpfs_admin` always returns full access and is never program-locked.
 */
export function PermissionsProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [appRole, setAppRole] = React.useState<AppRole | null>(null);
  const [assignedProgramId, setAssignedProgramId] = React.useState<
    string | null
  >(null);
  const [isLoading, setIsLoading] = React.useState<boolean>(true);

  React.useEffect(() => {
    let aborted = false;
    fetch("/api/user/me", { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          data: {
            app_role?: string | null;
            assigned_program_id?: string | null;
          } | null,
        ) => {
          if (aborted) return;
          const role = (data?.app_role ?? null) as AppRole | null;
          setAppRole(role);
          setAssignedProgramId(data?.assigned_program_id ?? null);
        },
      )
      .catch(() => {
        if (!aborted) {
          setAppRole(null);
          setAssignedProgramId(null);
        }
      })
      .finally(() => {
        if (!aborted) setIsLoading(false);
      });
    return () => {
      aborted = true;
    };
  }, []);

  const value = React.useMemo<PermissionsContextValue>(
    () => ({
      appRole,
      assignedProgramId,
      isProgramLocked: appRole === "programmleiter" && !!assignedProgramId,
      isLoading,
      canRead: (resource) => canRead(appRole, resource),
      canWrite: (resource) => canWrite(appRole, resource),
      getAccess: (resource) => getAccess(appRole, resource),
    }),
    [appRole, assignedProgramId, isLoading],
  );

  return (
    <PermissionsContext.Provider value={value}>
      {children}
    </PermissionsContext.Provider>
  );
}

/** Hook for the full permissions context. */
export function usePermissions(): PermissionsContextValue {
  const ctx = React.useContext(PermissionsContext);
  if (!ctx) {
    return {
      appRole: null,
      assignedProgramId: null,
      isProgramLocked: false,
      isLoading: true,
      canRead: () => false,
      canWrite: () => false,
      getAccess: () => "none",
    };
  }
  return ctx;
}

/** Shortcut hook to read a single resource's access level. */
export function useAccess(resource: Resource): Access {
  return usePermissions().getAccess(resource);
}
