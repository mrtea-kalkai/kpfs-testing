/** Shared session storage keys and helpers for planning filter synchronization. */

const SHARED_KEY = 'planning_shared_filters';
const KOSTENPLANUNG_KEY = 'kostenplanung_filters';
const RESSOURCENPLANUNG_KEY = 'ressourcenplanung_filters';
const BUDGETPLANUNG_KEY = 'budgetplanung_filters';

// --- Shared filters (program + project, synced across Personal- & Sachmittelplanung) ---

interface SharedFilters {
  program?: string;
  project?: string;   // single project ID or "all"
}

export function getSharedFilters(): SharedFilters {
  if (typeof window === 'undefined') return {};
  try {
    const stored = sessionStorage.getItem(SHARED_KEY);
    return stored ? JSON.parse(stored) : {};
  } catch {
    return {};
  }
}

export function setSharedFilters(filters: SharedFilters): void {
  if (typeof window === 'undefined') return;
  try {
    // Merge with existing to avoid overwriting fields from other pages
    const existing = getSharedFilters();
    sessionStorage.setItem(SHARED_KEY, JSON.stringify({ ...existing, ...filters }));
  } catch { /* ignore */ }
}

// --- Kostenplanung-specific filters (year, month) ---

interface KostenplanungFilters {
  year?: number;
  month?: string;
}

export function getKostenplanungFilters(): KostenplanungFilters {
  if (typeof window === 'undefined') return {};
  try {
    const stored = sessionStorage.getItem(KOSTENPLANUNG_KEY);
    return stored ? JSON.parse(stored) : {};
  } catch {
    return {};
  }
}

export function setKostenplanungFilters(filters: KostenplanungFilters): void {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.setItem(KOSTENPLANUNG_KEY, JSON.stringify(filters));
  } catch { /* ignore */ }
}

// --- Ressourcenplanung-specific filters (hideEmpty, showInactive, allowPastEditing) ---

interface RessourcenplanungFilters {
  hideEmpty?: boolean;
  showInactive?: boolean;
  allowPastEditing?: boolean;
}

export function getRessourcenplanungFilters(): RessourcenplanungFilters {
  if (typeof window === 'undefined') return {};
  try {
    const stored = sessionStorage.getItem(RESSOURCENPLANUNG_KEY);
    return stored ? JSON.parse(stored) : {};
  } catch {
    return {};
  }
}

export function setRessourcenplanungFilters(filters: RessourcenplanungFilters): void {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.setItem(RESSOURCENPLANUNG_KEY, JSON.stringify(filters));
  } catch { /* ignore */ }
}

// --- Budgetplanung-specific filters (activeTab, activeYears, viewFilter) ---

interface BudgetplanungFilters {
  activeTab?: string;
  activeYears?: number[];
  programViewFilter?: "all" | "budget" | "approved";
  projectViewFilter?: "all" | "budget" | "approved";
  selectedProject?: string; // Project filter (persisted across refresh)
  // Epic tab filters - persist across tab switches
  epicsLbcFilter?: string;
  epicsTypeFilter?: string;
  epicsStatusFilter?: string;
  epicsShowInactive?: boolean;
  epicsShowAll?: boolean;
  epicsSearchQuery?: string;
}

export function getBudgetplanungFilters(): BudgetplanungFilters {
  if (typeof window === 'undefined') return {};
  try {
    const stored = sessionStorage.getItem(BUDGETPLANUNG_KEY);
    return stored ? JSON.parse(stored) : {};
  } catch {
    return {};
  }
}

export function setBudgetplanungFilters(filters: BudgetplanungFilters): void {
  if (typeof window === 'undefined') return;
  try {
    // Merge with existing to avoid overwriting fields
    const existing = getBudgetplanungFilters();
    sessionStorage.setItem(BUDGETPLANUNG_KEY, JSON.stringify({ ...existing, ...filters }));
  } catch { /* ignore */ }
}

// --- Kostenübersicht (Steuerung → Berichte-Übersicht) filters ---

const KOSTENUEBERSICHT_KEY = 'kostenuebersicht_filters';

export interface KostenuebersichtFilters {
  programId?: string;              // single program ID
  projectIds?: string[];           // multi project IDs (empty = all)
  periodMode?: 'total' | 'current_year' | 'custom';
  interval?: 'year' | 'month';
  dateFrom?: string;
  dateTo?: string;
  deltaReference?: 'budget' | 'freigegebenes_budget' | 'basisplanung';
  baselineId?: string;             // "active" or a basisplanung ID
  selectedElements?: string[];     // toggled report elements
}

export function getKostenuebersichtFilters(): KostenuebersichtFilters {
  if (typeof window === 'undefined') return {};
  try {
    const stored = sessionStorage.getItem(KOSTENUEBERSICHT_KEY);
    return stored ? JSON.parse(stored) : {};
  } catch {
    return {};
  }
}

export function setKostenuebersichtFilters(filters: KostenuebersichtFilters): void {
  if (typeof window === 'undefined') return;
  try {
    const existing = getKostenuebersichtFilters();
    sessionStorage.setItem(KOSTENUEBERSICHT_KEY, JSON.stringify({ ...existing, ...filters }));
  } catch { /* ignore */ }
}

// --- Phasen / Kostenträger / Epics filters (single program + single project) ---

const PHASEN_KOSTENTRAEGER_KEY = 'phasen_kostentraeger_filters';

export interface PhasenKostentraegerFilters {
  programId?: string;   // single program ID
  projectId?: string;   // single project ID (required for the table to render)
}

export function getPhasenKostentraegerFilters(): PhasenKostentraegerFilters {
  if (typeof window === 'undefined') return {};
  try {
    const stored = sessionStorage.getItem(PHASEN_KOSTENTRAEGER_KEY);
    return stored ? JSON.parse(stored) : {};
  } catch {
    return {};
  }
}

export function setPhasenKostentraegerFilters(filters: PhasenKostentraegerFilters): void {
  if (typeof window === 'undefined') return;
  try {
    const existing = getPhasenKostentraegerFilters();
    sessionStorage.setItem(PHASEN_KOSTENTRAEGER_KEY, JSON.stringify({ ...existing, ...filters }));
  } catch { /* ignore */ }
}
