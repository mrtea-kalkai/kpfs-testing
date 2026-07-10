import { NextResponse } from "next/server";
import { auth, signOut, keycloakIssuer } from "@/lib/auth-config";

/**
 * Federated logout: terminate BOTH the local NextAuth session AND the
 * Keycloak SSO session.
 *
 * Without this, calling `signOut()` only clears the app's session cookie,
 * but the Keycloak SSO cookie remains — so the next "Sign in" silently
 * re-authenticates the user without prompting for credentials.
 *
 * Flow:
 *   1. Read the stored id_token from the current session (needed as
 *      `id_token_hint` so Keycloak knows whose session to end).
 *   2. Destroy the local NextAuth session (clears cookies).
 *   3. Redirect the browser to Keycloak's end_session_endpoint, which in
 *      turn redirects back to `post_logout_redirect_uri` once the SSO
 *      session is terminated.
 */
export async function GET(): Promise<Response> {
  const baseUrl = process.env.MPS_APP_URL || process.env.NEXTAUTH_URL || "";
  const postLogoutRedirectUri = `${baseUrl}/login`;

  const session = await auth();
  const idToken = session?.idToken;

  // Clear the local NextAuth session WITHOUT redirecting — we want to
  // redirect to Keycloak ourselves.
  await signOut({ redirect: false });

  const endSessionUrl = new URL(
    `${keycloakIssuer}/protocol/openid-connect/logout`,
  );
  endSessionUrl.searchParams.set(
    "post_logout_redirect_uri",
    postLogoutRedirectUri,
  );
  if (idToken) {
    endSessionUrl.searchParams.set("id_token_hint", idToken);
  } else {
    // Fallback when we don't have an id_token (e.g. session already
    // partially expired). Keycloak requires `client_id` in that case.
    endSessionUrl.searchParams.set(
      "client_id",
      process.env.KEYCLOAK_CLIENT_ID ?? "",
    );
  }

  return NextResponse.redirect(endSessionUrl.toString());
}
