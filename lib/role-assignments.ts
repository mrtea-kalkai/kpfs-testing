import type { AppRole } from "./permissions";

/**
 * Initial role assignments by Keycloak identity.
 *
 * Identity can be matched in multiple ways so the mapping stays stable
 * across Keycloak user resets, manual re-creations, and the different
 * UUIDs that Keycloak exposes (the `sub` claim of an ID token is what
 * NextAuth stores as `keycloak_sub`, but the Keycloak admin UI sometimes
 * shows other identifiers).
 *
 * On every successful login, `getCurrentUser()` looks at this table and
 * promotes / demotes the user's `appRole` if a match is found. Manual
 * overrides made directly in the DB (e.g. via the future user management
 * UI) take precedence — only users whose `appRole` is currently `null`
 * are auto-assigned from this list.
 */

export interface RoleAssignmentRule {
  /** Optional Keycloak `sub` claim from the ID token (preferred match). */
  keycloakSub?: string;
  /** Optional e-mail address (case-insensitive). */
  email?: string;
  /** Optional preferred_username / sub-of-account (matched as keycloakSub). */
  alternativeSubs?: string[];
  /** Role to assign when the rule matches. */
  appRole: AppRole;
}

export const INITIAL_ROLE_ASSIGNMENTS: RoleAssignmentRule[] = [
  {
    // KPFS Administrator
    keycloakSub: "c435eef3-2afa-4c2c-85c5-3607ae998093",
    email: "kpfs_admin@testing.com",
    appRole: "kpfs_admin",
  },
  {
    // Programmleiter
    keycloakSub: "0ad61fc7-9ae3-4e32-b959-7c1e187c977c",
    alternativeSubs: ["745a6a43-dc44-406a-bacf-85a5de7bc4ab"],
    email: "programmleiter@testing.com",
    appRole: "programmleiter",
  },
];

/**
 * Resolve the role for a freshly-logged-in user given their Keycloak claims.
 * Returns `null` if no rule matches.
 */
export function resolveRoleForIdentity(input: {
  keycloakSub: string | null | undefined;
  email: string | null | undefined;
}): AppRole | null {
  const sub = input.keycloakSub ?? null;
  const email = input.email?.toLowerCase() ?? null;

  for (const rule of INITIAL_ROLE_ASSIGNMENTS) {
    if (sub && rule.keycloakSub && rule.keycloakSub === sub) return rule.appRole;
    if (sub && rule.alternativeSubs?.includes(sub)) return rule.appRole;
    if (email && rule.email && rule.email.toLowerCase() === email) return rule.appRole;
  }
  return null;
}
