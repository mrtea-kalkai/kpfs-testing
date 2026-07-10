import { NextRequest } from "next/server";
import {
  enforceApiPermission,
  type PermissionGuardOptions,
} from "./permissions-server";

// Generic context shape — concrete handlers may narrow `params` (e.g. `{ id: string }`).
// Using a generic preserves the handler's exact context type so it stays compatible with
// Next.js's generated route type-checks (both sync params in Next 14 and Promise params
// in Next 15).
type RouteHandler<Ctx = unknown> = (
  request: NextRequest,
  context: Ctx,
) => Promise<Response> | Response;

/**
 * Wrap a Next.js Route Handler with a permission check derived from the
 * request URL and HTTP method. The wrapped handler runs only if the user
 * is authenticated AND has the required read/write access. `kpfs_admin`
 * always passes.
 *
 * Pass `options` to override the resources resolved from the API path or
 * to pin the access mode (e.g. mark a POST that only writes a cached /
 * derived value as `mode: "read"`).
 *
 * Usage:
 *   export const GET = withApiGuard(async (req) => { ... });
 *   export const POST = withApiGuard(async (req) => { ... });
 *   export const POST = withApiGuard(handler, {
 *     resources: ["steuerung.dashboard"],
 *     mode: "read",
 *   });
 */
export function withApiGuard<Ctx>(
  handler: RouteHandler<Ctx>,
  options?: PermissionGuardOptions,
): RouteHandler<Ctx> {
  return async (request, context) => {
    const denied = await enforceApiPermission(request, options);
    if (denied) return denied;
    return handler(request, context);
  };
}
