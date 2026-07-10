import { NextResponse } from "next/server";
import { getCurrentUser } from "./auth";
import { isInternalCronRequest } from "./internal-cron-secret";
import {
  type AppRole,
  type Resource,
  canRead,
  canWrite,
  getAccess,
  isReadMethod,
  resourcesForApi,
} from "./permissions";

/**
 * Read the application role for the currently authenticated user. Returns
 * `null` if no role is assigned (which fails closed in `canRead` /
 * `canWrite`). Throws if the request is unauthenticated.
 */
export async function getCurrentUserAppRole(): Promise<{
  userId: string;
  appRole: AppRole | null;
}> {
  const user = await getCurrentUser();
  return {
    userId: user.id,
    appRole: (user.appRole as AppRole | null) ?? null,
  };
}

export interface PermissionGuardOptions {
  /** When set, override the resource list resolved from the API path. */
  resources?: Resource[];
  /** When set, treat the request as read/write irrespective of HTTP method. */
  mode?: "read" | "write";
}

/**
 * Enforce permissions for an API route. Returns:
 *  - `null` if the caller is authorised — the handler may proceed
 *  - a `NextResponse` (401 / 403) the handler must return as-is
 *
 * Usage:
 *   const denied = await enforceApiPermission(req);
 *   if (denied) return denied;
 */
export async function enforceApiPermission(
  request: Request,
  options: PermissionGuardOptions = {},
): Promise<NextResponse | null> {
  // Allow in-process cron jobs to call protected endpoints (e.g.
  // /api/reports/data-dump) using a per-process secret header. The secret
  // is generated lazily in memory and never leaves the process.
  if (isInternalCronRequest(request)) return null;

  let appRole: AppRole | null = null;
  try {
    ({ appRole } = await getCurrentUserAppRole());
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHENTICATED") {
      return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    }
    throw error;
  }

  // kpfs_admin always has full access.
  if (appRole === "kpfs_admin") return null;

  const url = new URL(request.url);
  const resources =
    options.resources ?? resourcesForApi(url.pathname);

  // No declared mapping = treat as kpfs_admin-only territory.
  if (resources.length === 0) {
    return NextResponse.json(
      { error: "Forbidden", reason: "no_permission_mapping" },
      { status: 403 },
    );
  }

  const mode =
    options.mode ?? (isReadMethod(request.method) ? "read" : "write");
  const ok = resources.some((r) =>
    mode === "write" ? canWrite(appRole, r) : canRead(appRole, r),
  );

  if (!ok) {
    return NextResponse.json(
      { error: "Forbidden", reason: `missing_${mode}_permission`, resources },
      { status: 403 },
    );
  }

  return null;
}

/** Convenience: throws (via NextResponse) if the user cannot write `resource`. */
export async function requireWrite(resource: Resource): Promise<NextResponse | null> {
  const { appRole } = await getCurrentUserAppRole();
  if (appRole === "kpfs_admin") return null;
  if (canWrite(appRole, resource)) return null;
  return NextResponse.json(
    { error: "Forbidden", reason: "missing_write_permission", resource },
    { status: 403 },
  );
}

/** Convenience: returns 403 response if the user cannot read `resource`. */
export async function requireRead(resource: Resource): Promise<NextResponse | null> {
  const { appRole } = await getCurrentUserAppRole();
  if (appRole === "kpfs_admin") return null;
  if (canRead(appRole, resource)) return null;
  return NextResponse.json(
    { error: "Forbidden", reason: "missing_read_permission", resource },
    { status: 403 },
  );
}

export { canRead, canWrite, getAccess };
