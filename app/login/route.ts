import { NextResponse, type NextRequest } from "next/server";
import { auth, signIn } from "@/lib/auth-config";

export const dynamic = "force-dynamic";

/**
 * The /login route is a transparent Route Handler — it never renders any UI.
 *
 * Behaviour:
 *   - If the user already has a valid session, redirect to `callbackUrl`
 *     (or "/" by default).
 *   - Otherwise, immediately kick off the Keycloak sign-in flow via
 *     NextAuth's `signIn("keycloak", ...)`, which redirects the browser to
 *     Keycloak's authorization endpoint.
 *
 * This is also the post-logout landing target (see /api/auth/federated-logout):
 * after the Keycloak SSO cookie has been cleared, hitting /login bounces the
 * user straight to the Keycloak login screen — no intermediate "Please sign
 * in" page is ever shown.
 *
 * Implemented as a Route Handler (not a Server Component) because
 * `signIn()` writes CSRF/PKCE/state cookies, which is only permitted in
 * Route Handlers and Server Actions.
 */
export async function GET(req: NextRequest): Promise<Response> {
  const session = await auth();

  const rawCallback = req.nextUrl.searchParams.get("callbackUrl");
  const redirectTo =
    rawCallback && rawCallback.startsWith("/") ? rawCallback : "/";

  if (session?.user) {
    return NextResponse.redirect(new URL(redirectTo, req.nextUrl.origin));
  }

  // `signIn` throws NEXT_REDIRECT internally to forward the browser to
  // Keycloak's authorization endpoint. Nothing after it executes.
  await signIn("keycloak", { redirectTo });

  // Unreachable, but keeps the type checker happy.
  return new NextResponse(null, { status: 204 });
}
