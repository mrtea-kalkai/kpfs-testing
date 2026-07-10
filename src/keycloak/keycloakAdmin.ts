import KcAdminClient from "@keycloak/keycloak-admin-client";

/**
 * Keycloak realm coordinates for this app.
 *
 * The platform provisions a managed Keycloak realm per app and injects its
 * issuer URL as `KEYCLOAK_ISSUER_URL`, e.g.
 * `https://<host>/realms/<realm-name>`. Derive the base URL and realm name
 * from it directly instead of hardcoding either.
 */
function parseIssuer(issuerUrl: string): { baseUrl: string; realm: string } {
  const url = new URL(issuerUrl);
  const match = url.pathname.match(/^(.*)\/realms\/([^/]+)\/?$/);
  if (!match) {
    throw new Error(
      `KEYCLOAK_ISSUER_URL is not in the expected "<base>/realms/<realm>" form: ${issuerUrl}`,
    );
  }
  const [, basePath, realm] = match;
  return { baseUrl: `${url.origin}${basePath}`, realm };
}

const KEYCLOAK_ISSUER_URL = process.env.KEYCLOAK_ISSUER_URL!;
const { baseUrl: KEYCLOAK_BASE_URL, realm: KEYCLOAK_REALM } =
  parseIssuer(KEYCLOAK_ISSUER_URL);

/**
 * Resolve the credentials used for admin (server-to-server) operations
 * against Keycloak.
 *
 * We prefer a dedicated backend client (`app-backend` by default) that has
 * the `manage-users` realm-management role on its service account. That
 * keeps user-login (the `app` client) and admin operations cleanly
 * separated — rotating one secret does not affect the other.
 *
 * Falls back to the regular login client's credentials so existing setups
 * keep working if no dedicated admin client is configured.
 */
function getAdminClientCredentials(): {
  clientId: string;
  clientSecret: string;
} {
  const adminClientId = process.env.KEYCLOAK_ADMIN_CLIENT_ID;
  const adminClientSecret = process.env.KEYCLOAK_ADMIN_CLIENT_SECRET;

  if (adminClientId && adminClientSecret) {
    return { clientId: adminClientId, clientSecret: adminClientSecret };
  }

  const fallbackClientId = process.env.KEYCLOAK_CLIENT_ID;
  const fallbackClientSecret = process.env.KEYCLOAK_CLIENT_SECRET;

  if (!fallbackClientId || !fallbackClientSecret) {
    throw new Error(
      "Keycloak admin credentials are not configured. Set KEYCLOAK_ADMIN_CLIENT_ID and KEYCLOAK_ADMIN_CLIENT_SECRET as project secrets (Manage → Secrets).",
    );
  }

  return {
    clientId: fallbackClientId,
    clientSecret: fallbackClientSecret,
  };
}

/**
 * Build a Keycloak Admin Client authenticated via the service account
 * (Client Credentials Grant). The service account needs the
 * `manage-users` role on the `realm-management` client.
 *
 * Each call returns a freshly authenticated instance — admin tokens are
 * short-lived, so we re-auth per operation rather than caching a client.
 */
export async function getKeycloakAdmin(): Promise<KcAdminClient> {
  const kcAdminClient = new KcAdminClient({
    baseUrl: KEYCLOAK_BASE_URL,
    realmName: KEYCLOAK_REALM,
  });

  const { clientId, clientSecret } = getAdminClientCredentials();

  await kcAdminClient.auth({
    grantType: "client_credentials",
    clientId,
    clientSecret,
  });

  // Make sure subsequent operations target the app realm, not "master".
  kcAdminClient.setConfig({ realmName: KEYCLOAK_REALM });

  return kcAdminClient;
}

export const keycloakRealm = KEYCLOAK_REALM;
export const keycloakBaseUrl = KEYCLOAK_BASE_URL;
