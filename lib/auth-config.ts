import NextAuth, { type DefaultSession } from "next-auth";
import Keycloak from "next-auth/providers/keycloak";
// Importing JWT from "next-auth/jwt" forces TypeScript to resolve the
// subpath export before applying the module augmentation below. Without
// this import, some build environments fail with
// "Invalid module name in augmentation, module 'next-auth/jwt' cannot be found".
import type { JWT } from "next-auth/jwt";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      sub: string;
    } & DefaultSession["user"];
    idToken?: string;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    sub?: string;
    idToken?: string;
  }
}

// Reference the imported JWT type so the import is not tree-shaken away
// by the TypeScript compiler before module resolution completes.
type _JWTRef = JWT;

// IMPORTANT: build the issuer from the platform-injected realm URL.
// The previous hardcoded fallback pointed at a DIFFERENT realm
// (app-e18f599f-…), which made the OIDC discovery endpoint and the
// `iss` claim disagree — Keycloak then rejected the token exchange
// with a callback route error.
const KEYCLOAK_ISSUER =
  process.env.KEYCLOAK_REALM_URL ||
  process.env.KEYCLOAK_ISSUER ||
  "https://keycloak.ch.kalk.ai/realms/app-274e1c7c-7e3b-4994-8174-62b654596bcf";

export const { handlers, auth, signIn, signOut } = NextAuth({
  trustHost: true,
  // The app runs behind a TLS-terminating proxy: the browser talks HTTPS
  // to the proxy, but the Next.js process itself listens on plain HTTP.
  // Auth.js auto-detects this via AUTH_URL and defaults to
  // `useSecureCookies: true`, which prefixes cookies with `__Secure-` and
  // requires `secure: true`. Some browsers (or proxy setups) then refuse
  // to round-trip the `__Secure-authjs.pkce.code_verifier` cookie on the
  // callback, so the token exchange fails with a "callback route error".
  // Forcing secure cookies off makes the cookie name plain `authjs.…`
  // and works reliably behind the proxy.
  useSecureCookies: false,
  debug: true,
  logger: {
    error(error) {
      // Surface the *full* error (including Auth.js cause chain) so the
      // dev-server console shows the underlying OAuth/Keycloak failure
      // instead of just the generic "There is a problem with the server
      // configuration" message.
      // eslint-disable-next-line no-console
      console.error("[next-auth][error]", error);
      const cause = (error as { cause?: unknown }).cause;
      if (cause) {
        // eslint-disable-next-line no-console
        console.error("[next-auth][error.cause]", cause);
      }
    },
    warn(code) {
      // eslint-disable-next-line no-console
      console.warn("[next-auth][warn]", code);
    },
    debug(code, metadata) {
      // eslint-disable-next-line no-console
      console.log("[next-auth][debug]", code, metadata);
    },
  },
  providers: [
    Keycloak({
      clientId: process.env.KEYCLOAK_CLIENT_ID!,
      // `.env.local` cannot override env vars that the platform injects
      // directly into process.env (it loses to the OS env). So we read an
      // override variable first, and fall back to the platform-injected
      // KEYCLOAK_CLIENT_SECRET when no override is set.
      clientSecret:
        process.env.KEYCLOAK_CLIENT_SECRET_OVERRIDE ||
        process.env.KEYCLOAK_CLIENT_SECRET!,
      issuer: KEYCLOAK_ISSUER,
    }),
  ],
  session: {
    strategy: "jwt",
  },
  pages: {
    signIn: "/login",
  },
  callbacks: {
    async jwt({ token, account }) {
      // Persist the OIDC id_token so we can use it for RP-initiated logout.
      if (account?.id_token) {
        token.idToken = account.id_token;
      }
      return token;
    },
    async session({ session, token }) {
      if (token.sub) {
        session.user.id = token.sub;
        session.user.sub = token.sub;
      }
      if (token.idToken) {
        session.idToken = token.idToken as string;
      }
      return session;
    },
  },
});

export const keycloakIssuer = KEYCLOAK_ISSUER;
