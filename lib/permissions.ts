/**
 * Central permission definition for the KPFS app.
 *
 * Every functional area of the app is represented by a stable `Resource`
 * string. For each role we declare an `Access` level for that resource:
 *
 *   - "write" : the user may see, edit and save the resource
 *   - "read"  : the user may only see; create / edit / delete are blocked
 *   - "none"  : the resource is completely hidden / blocked
 *
 * The `kpfs_admin` role is special-cased: it has unrestricted access to
 * every current and future resource, regardless of what is declared here.
 *
 * Source of truth: KPFS_Benutzer-Berechtigungen_20260506.xlsx.
 * Only the `programmleiter` role is restricted per the matrix below; all
 * other roles currently fall back to "kpfs_admin"-style full access until
 * they are explicitly modelled.
 */

export type Access = "write" | "read" | "none";

/** Stable identifier for every guarded area of the application. */
export type Resource =
  // --- Planung ---
  | "planung.personal"
  | "planung.sachmittel.planung"
  | "planung.sachmittel.abgrenzung"
  | "planung.sachmittel.rechnung"
  | "planung.abwesenheiten.meine"
  | "planung.abwesenheiten.genehmigung"
  | "planung.standardkalender"
  // --- Steuerung ---
  | "steuerung.dashboard"
  | "steuerung.projekte"
  | "steuerung.berichte"
  // --- Konfiguration ---
  | "konfiguration.programm.planung"
  | "konfiguration.programm.budgets"
  | "konfiguration.programm.programm"
  | "konfiguration.programm.projekte"
  | "konfiguration.programm.rollen"
  | "konfiguration.programm.teams"
  | "konfiguration.programm.iterationen"
  | "konfiguration.programm.epmz"
  | "konfiguration.programm.plausibilisierung"
  | "konfiguration.budget.programm"
  | "konfiguration.budget.projekt"
  | "konfiguration.budget.kostentraeger"
  | "konfiguration.budget.epic"
  | "konfiguration.baseline"
  | "konfiguration.istdaten.gespeichert"
  | "konfiguration.istdaten.neu"
  | "konfiguration.leistungsart_zuordnung"
  // --- Stammdaten ---
  | "stammdaten.mitarbeiter"
  | "stammdaten.benutzer"
  | "stammdaten.kostenstellen"
  | "stammdaten.einsatzprofile"
  | "stammdaten.lieferanten"
  // --- Administration ---
  | "administration.devtools";

/** All supported application roles. */
export type AppRole =
  | "kpfs_admin"
  | "pmo"
  | "programmleiter"
  | "projektleiter"
  | "mitarbeiter"
  | "gast";

/**
 * Resources that are not in the matrix below default to "none" for
 * restricted roles. `kpfs_admin` bypasses this map entirely.
 *
 * Programmleiter sees most areas read-only, with write access to his
 * own absences and approvals. The following sidebar entries are fully
 * hidden for Programmleiter (per the current permission spec):
 *   - Baselines
 *   - Ist-Daten
 *   - Leistungsart-Zuordnung
 *   - Mitarbeiter, Benutzer, Kostenstellen, Einsatzprofile, Lieferanten
 *   - Berichte
 *   - Dev-Tools
 * Row-level scoping (only data for his own program) is enforced
 * separately via the locked program filter / on the data layer.
 */
const PROGRAMMLEITER_MATRIX: Record<Resource, Access> = {
  // Planung
  "planung.personal": "read",
  "planung.sachmittel.planung": "read",
  "planung.sachmittel.abgrenzung": "none",
  "planung.sachmittel.rechnung": "none",
  "planung.abwesenheiten.meine": "write",
  "planung.abwesenheiten.genehmigung": "write",
  "planung.standardkalender": "read",
  // Steuerung
  "steuerung.dashboard": "read",
  "steuerung.projekte": "read",
  "steuerung.berichte": "none",
  // Konfiguration / Programm
  "konfiguration.programm.planung": "read",
  "konfiguration.programm.budgets": "read",
  "konfiguration.programm.programm": "read",
  "konfiguration.programm.projekte": "read",
  "konfiguration.programm.rollen": "read",
  "konfiguration.programm.teams": "read",
  "konfiguration.programm.iterationen": "read",
  "konfiguration.programm.epmz": "read",
  "konfiguration.programm.plausibilisierung": "read",
  // Konfiguration / Budget
  "konfiguration.budget.programm": "read",
  "konfiguration.budget.projekt": "read",
  "konfiguration.budget.kostentraeger": "read",
  "konfiguration.budget.epic": "read",
  // Konfiguration / Baseline & Ist-Daten
  "konfiguration.baseline": "none",
  "konfiguration.istdaten.gespeichert": "none",
  "konfiguration.istdaten.neu": "none",
  "konfiguration.leistungsart_zuordnung": "none",
  // Stammdaten — Programmleiter has no access
  "stammdaten.mitarbeiter": "none",
  "stammdaten.benutzer": "none",
  "stammdaten.kostenstellen": "none",
  "stammdaten.einsatzprofile": "none",
  "stammdaten.lieferanten": "none",
  // Administration
  "administration.devtools": "none",
};

/**
 * Returns the access level a role has for a given resource.
 * `kpfs_admin` always returns "write". Unknown / not-yet-modelled roles
 * default to "none" to fail-closed.
 */
export function getAccess(role: AppRole | null | undefined, resource: Resource): Access {
  if (role === "kpfs_admin") return "write";
  if (role === "programmleiter") return PROGRAMMLEITER_MATRIX[resource];
  // Other roles are not yet defined in the system per current requirements.
  return "none";
}

export function canRead(role: AppRole | null | undefined, resource: Resource): boolean {
  const access = getAccess(role, resource);
  return access === "read" || access === "write";
}

export function canWrite(role: AppRole | null | undefined, resource: Resource): boolean {
  return getAccess(role, resource) === "write";
}

/**
 * Mapping from URL path prefixes (Next.js App Router routes) to the
 * resource(s) that gate them. The longest matching prefix wins. Resources
 * listed under one route are OR'd: the user needs at least "read" on any
 * of them to access the page; the page itself is responsible for further
 * gating individual write actions.
 */
export const ROUTE_RESOURCES: Array<{ prefix: string; resources: Resource[] }> = [
  // Planung
  { prefix: "/planung/personal", resources: ["planung.personal"] },
  { prefix: "/planung/sachmittel", resources: [
      "planung.sachmittel.planung",
      "planung.sachmittel.abgrenzung",
      "planung.sachmittel.rechnung",
    ] },
  { prefix: "/planung/abwesenheiten", resources: [
      "planung.abwesenheiten.meine",
      "planung.abwesenheiten.genehmigung",
    ] },
  // Steuerung
  { prefix: "/steuerung/dashboard", resources: ["steuerung.dashboard"] },
  { prefix: "/steuerung/berichte", resources: ["steuerung.berichte"] },
  // Konfiguration
  { prefix: "/konfiguration/programme", resources: [
      "konfiguration.programm.programm",
      "konfiguration.programm.projekte",
      "konfiguration.programm.rollen",
      "konfiguration.programm.teams",
      "konfiguration.programm.iterationen",
    ] },
  { prefix: "/konfiguration/projekte", resources: ["konfiguration.programm.projekte"] },
  { prefix: "/konfiguration/budgets", resources: [
      "konfiguration.budget.programm",
      "konfiguration.budget.projekt",
      "konfiguration.budget.kostentraeger",
      "konfiguration.budget.epic",
    ] },
  { prefix: "/konfiguration/baselines", resources: ["konfiguration.baseline"] },
  { prefix: "/konfiguration/istdaten", resources: [
      "konfiguration.istdaten.gespeichert",
      "konfiguration.istdaten.neu",
    ] },
  { prefix: "/konfiguration/leistungsart-zuordnung", resources: ["konfiguration.leistungsart_zuordnung"] },
  // Stammdaten
  { prefix: "/stammdaten/mitarbeiter", resources: ["stammdaten.mitarbeiter"] },
  { prefix: "/stammdaten/benutzer", resources: ["stammdaten.benutzer"] },
  { prefix: "/stammdaten/kostenstellen", resources: ["stammdaten.kostenstellen"] },
  { prefix: "/stammdaten/einsatzprofile", resources: ["stammdaten.einsatzprofile"] },
  { prefix: "/stammdaten/lieferanten", resources: ["stammdaten.lieferanten"] },
  // Administration
  { prefix: "/administration/devtools", resources: ["administration.devtools"] },
];

/** Resolve the resources guarding a given route (longest-prefix match). */
export function resourcesForRoute(pathname: string): Resource[] {
  let best: { prefix: string; resources: Resource[] } | null = null;
  for (const entry of ROUTE_RESOURCES) {
    if (pathname === entry.prefix || pathname.startsWith(entry.prefix + "/")) {
      if (!best || entry.prefix.length > best.prefix.length) best = entry;
    }
  }
  return best?.resources ?? [];
}

/**
 * Mapping from API path prefixes (without query string) to the resource(s)
 * that gate them. Used by API handlers to enforce read/write at the
 * HTTP boundary. GET / HEAD require read; everything else requires write.
 */
export const API_RESOURCES: Array<{ prefix: string; resources: Resource[] }> = [
  // Planung
  { prefix: "/api/resource-plans", resources: ["planung.personal"] },
  { prefix: "/api/resource-plans-v2", resources: ["planung.personal"] },
  { prefix: "/api/test-resource-plans", resources: ["planung.personal"] },
  { prefix: "/api/cost-plans", resources: ["planung.sachmittel.planung"] },
  // Absence settings (Grenztag): the standard-calendar tab (admin) writes it,
  // and "Meine Abwesenheiten" reads it to enforce the booking limit. Granting
  // both resources means a user with either resource passes the guard; the
  // HTTP method still decides read vs. write (only admins with the
  // standardkalender resource may write).
  { prefix: "/api/absence-settings", resources: [
      "planung.standardkalender",
      "planung.abwesenheiten.meine",
    ] },
  { prefix: "/api/absences", resources: ["planung.abwesenheiten.meine"] },
  { prefix: "/api/standard-calendar", resources: ["planung.standardkalender"] },
  // Steuerung
  { prefix: "/api/steuerung/dashboard", resources: ["steuerung.dashboard"] },
  // Reports — generic prefix is reserved for the dedicated Berichte page.
  // The data-dump endpoint is additionally consumed by the Dashboard's
  // "Daten aktualisieren" action (Forecast / Budgetverbrauch berechnen),
  // so it also grants read access to anyone with steuerung.dashboard.
  { prefix: "/api/reports/data-dump", resources: [
      "steuerung.berichte",
      "steuerung.dashboard",
    ] },
  { prefix: "/api/reports", resources: ["steuerung.berichte"] },
  // Konfiguration / Programm-Konfig
  { prefix: "/api/programs", resources: ["konfiguration.programm.programm"] },
  { prefix: "/api/projects", resources: ["konfiguration.programm.projekte"] },
  { prefix: "/api/teams", resources: ["konfiguration.programm.teams"] },
  { prefix: "/api/program-increments", resources: ["konfiguration.programm.iterationen"] },
  { prefix: "/api/sprints", resources: ["konfiguration.programm.iterationen"] },
  { prefix: "/api/team-cost-rate-assignments", resources: ["konfiguration.programm.teams"] },
  // service-type-mappings is also used as reference data by /planung/personal,
  // so read access is shared with the planning resource.
  { prefix: "/api/service-type-mappings", resources: [
      "konfiguration.leistungsart_zuordnung",
      "planung.personal",
    ] },
  // Konfiguration / Budget & Epics
  { prefix: "/api/budgets", resources: ["konfiguration.budget.programm"] },
  { prefix: "/api/budget-change-history", resources: ["konfiguration.budget.programm"] },
  { prefix: "/api/epics", resources: ["konfiguration.budget.epic"] },
  // Konfiguration / Baseline & Ist-Daten
  { prefix: "/api/baselines", resources: ["konfiguration.baseline"] },
  { prefix: "/api/basisplanungen", resources: ["konfiguration.baseline"] },
  { prefix: "/api/actual-hours", resources: ["konfiguration.istdaten.gespeichert"] },
  // Stammdaten — these APIs also serve as reference data for the
  // /planung/personal page (employees, roles, cost rates, …). They are
  // therefore additionally exposed via `planung.personal` so that anyone
  // with planning access can READ them. Write access is still gated by
  // the strict stammdaten.* resources (programmleiter has no write there).
  { prefix: "/api/mitarbeiter", resources: [
      "stammdaten.mitarbeiter",
      "planung.personal",
    ] },
  { prefix: "/api/users", resources: ["stammdaten.benutzer"] },
  { prefix: "/api/user-permissions", resources: ["stammdaten.benutzer"] },
  { prefix: "/api/kostenstellen", resources: [
      "stammdaten.kostenstellen",
      "planung.personal",
    ] },
  { prefix: "/api/kostenstellen-tarife", resources: [
      "stammdaten.kostenstellen",
      "planung.personal",
    ] },
  { prefix: "/api/cost-centers", resources: [
      "stammdaten.kostenstellen",
      "planung.personal",
    ] },
  { prefix: "/api/cost-rates", resources: [
      "stammdaten.kostenstellen",
      "planung.personal",
    ] },
  { prefix: "/api/standard-profiles", resources: [
      "stammdaten.einsatzprofile",
      "planung.personal",
    ] },
  { prefix: "/api/standard-profile-categories", resources: [
      "stammdaten.einsatzprofile",
      "planung.personal",
    ] },
  { prefix: "/api/suppliers", resources: ["stammdaten.lieferanten"] },
  // Administration
  { prefix: "/api/devtools", resources: ["administration.devtools"] },
  { prefix: "/api/cron", resources: ["administration.devtools"] },
];

/** Resolve the resources guarding a given API path (longest-prefix match). */
export function resourcesForApi(pathname: string): Resource[] {
  let best: { prefix: string; resources: Resource[] } | null = null;
  for (const entry of API_RESOURCES) {
    if (pathname === entry.prefix || pathname.startsWith(entry.prefix + "/")) {
      if (!best || entry.prefix.length > best.prefix.length) best = entry;
    }
  }
  return best?.resources ?? [];
}

/** Whether an HTTP method represents a read-only (safe) operation. */
export function isReadMethod(method: string): boolean {
  const m = method.toUpperCase();
  return m === "GET" || m === "HEAD" || m === "OPTIONS";
}
