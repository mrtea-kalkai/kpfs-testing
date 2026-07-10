# KPFS – Kommerzielles Programführungssystem

Eine umfassende Web-Applikation zur **Programm-, Projekt-, Ressourcen- und Budgetsteuerung** in Großorganisationen mit agilen Strukturen (SAFe-orientiert: Programme, Program Increments, Sprints, Epics, Teams).

Das System dient als zentrale Plattform für die operative und strategische Planung von Personal- und Sachkosten, Budgets, Ist-Daten-Abgleich, Baselines und unternehmensweitem Reporting.

---

## 🚀 Tech-Stack

| Bereich               | Technologie                                             |
| --------------------- | ------------------------------------------------------- |
| **Framework**         | Next.js 14 (App Router) + React 18                      |
| **Sprache**           | TypeScript (strict)                                     |
| **UI**                | Tailwind CSS, shadcn/ui, Radix UI, Lucide Icons         |
| **Formulare**         | React Hook Form + Zod                                   |
| **Charts**            | Recharts                                                |
| **Tabellen / Excel**  | ExcelJS, xlsx, xlsx-js-style                            |
| **Datenbank**         | PostgreSQL                                              |
| **ORM**               | Prisma 6 (Custom Client → `app/generated/prisma`)       |
| **Authentifizierung** | Middleware-basierte Session-Filter und User-Permissions |
| **Tooling**           | ESLint, tsx, Prisma Migrations                          |

---

## 📦 Projektstruktur

```
.
├── app/                          # Next.js App Router
│   ├── api/                      # ~50+ REST-API-Endpunkte
│   ├── steuerung/                # Strategische Steuerung & Berichte
│   ├── planung/                  # Operative Planung (Personal, Sachmittel, Abwesenheiten)
│   ├── konfiguration/            # Konfiguration (Programme, Projekte, Budgets, Baselines, Ist)
│   ├── stammdaten/               # Stammdatenverwaltung
│   ├── administration/           # Dev-Tools & Administration
│   └── generated/prisma/         # Generierter Prisma Client
├── components/                   # Wiederverwendbare React-Komponenten
│   ├── ui/                       # shadcn/ui-Basiskomponenten
│   ├── dashboard/                # Dashboard-Widgets
│   ├── budgets/                  # Budget-spezifische Komponenten
│   ├── programs/, projects/      # Domänen-Komponenten
│   └── ...
├── lib/                          # Hilfsfunktionen, Typen, Auth, Prisma-Client
├── hooks/                        # React-Hooks
├── prisma/                       # Schema & Migrationen
├── scripts/                      # Wartungs-/Snapshot-/Reset-Skripte
└── middleware.ts                 # Auth- & Routing-Middleware
```

---

## 🧩 Hauptfunktionen / Module

### 1. **Steuerung (Strategische Sicht)**

- **Steuerungs-Dashboard** (`/steuerung/dashboard`): Aggregierte KPIs über Programme, Projekte, Budgets und Ist-Daten.
- **Berichte** (`/steuerung/berichte`): Auswertungen, Data-Dumps, Mitarbeiter-aus-Ist-Daten-Reports.

### 2. **Programm- und Projektmanagement**

- **Programme** (`/programme`): Verwaltung von Programmen inkl. Status (planning, active, on_hold, completed, cancelled), Prioritäten, Budgets und Detailansicht je Programm.
- **Projekte** (`/projekte`): Interne und Kundenprojekte mit Forecast-Refresh.
- **Epics**: SAFe-Epic-Verwaltung mit Release-Status (backlog, implementing, done) und Typen (personal_team, personal_management, material).
- **Program Increments & Sprints**: Agile Zeitstrukturen.

### 3. **Planung (Operativ)**

- **Personalplanung** (`/planung/personal`): Ressourcenzuordnung pro Team / Rolle / Sprint.
- **Sachmittelplanung** (`/planung/sachmittel`): Kostenpläne für Material, Lizenzen, externe Leistungen.
- **Abwesenheitsplanung & -freigabe**: Urlaub, Krankheit, sonstige Abwesenheiten inkl. Freigabe-Workflow (offen, freigegeben, abgeschlossen).
- **Ressourcenplanung** (Versionen v1 & v2): FTE-basierte Planung mit Standard-Kalender.

### 4. **Budgets & Kosten**

- **Budgetverwaltung** (`/budgets`, `/konfiguration/budgets`): Budget-Status (planned, approved, rejected), Bulk-Save, Änderungs-Historie.
- **Kostenplanung** (`/kostenplanung`): Periodenbezogene Pläne (Monat, Jahr, Gesamt), Status (planned, accrued, invoiced).
- **Kostenstellen & Tarife**: LBC, SLA, Sonstiges; Standard- und Sondertarife.
- **Standard-Einsatzprofile**: Vordefinierte Profile inkl. Kategorisierung.
- **Leistungsart-Zuordnung**: Eigenleistung vs. Fremdleistung.

### 5. **Ist-Daten & Baselines**

- **Ist-Daten-Import** (`/istdaten`): Import & Validierung tatsächlich geleisteter Stunden (z. B. aus Stundenerfassung).
- **Baseline-Erzeugung** (`/baseline-erzeugung`): Snapshots zu definierten Zeitpunkten für Soll-Ist-Vergleich.
- **Budget-Änderungs-Historie**: Vollständige Nachvollziehbarkeit aller Budget-Änderungen.

### 6. **Stammdaten**

- **Mitarbeiter** (`/stammdaten/mitarbeiter`, `/mitarbeiterverwaltung`): Personalstamm inkl. CSV-Import und Vorschau-Funktion.
- **Lieferanten** (`/stammdaten/lieferanten`): Externe Dienstleister.
- **Kostenstellen** (`/stammdaten/kostenstellen`): Organisations-Kostenstellen.
- **Einsatzprofile** (`/stammdaten/einsatzprofile`): Rollen-/Profil-Templates.
- **Benutzer** (`/stammdaten/benutzer`, `/usermanagement`): User & Berechtigungen.

### 7. **Administration & Dev-Tools**

- **DevTools** (`/administration/devtools`): Datenbank-Check, Reset, Seed.
- **Snapshots**: Über `npm run db:snapshot` Datenbank-Stände sichern.

---

## 🗄️ Datenmodell (Prisma)

Das Schema umfasst u. a. folgende Modelle:

- **Organisation/Struktur**: `Program`, `Project`, `Team`, `Role`, `Epic`, `ProgramIncrement`, `Sprint`
- **Ressourcen & Personal**: `Mitarbeiter`, `ResourcePlan`, `Absence`, `StandardCalendarEntry`
- **Kosten & Budget**: `Budget`, `CostPlan`, `CreditPlan`, `CostRate`, `CostCenter`, `KostenstellenTarif`, `StandardCostProfile`, `StandardCostProfileCategory`, `BudgetChangeHistory`
- **Zuordnungen**: `TeamRoleAssignment`, `TeamCostRateAssignment`, `ServiceTypeMapping`
- **Ist-Daten & Lieferanten**: `ActualHour`, `Baseline`, `Supplier`, `ImportError`
- **User-Management**: `User`, `UserPermission`

**Wichtige Enums**: `ProgramStatus`, `ProjectStatus`, `Priority`, `ProjectType`, `EpicReleaseStatus`, `EpicType`, `CostPlanPeriodType`, `CostPlanStatus`, `BudgetStatus`, `ServiceType`, `PeriodType`, `CostCenterType`, `ApprovalStatus`, `RateType`, `FteType`.

---

## 🔌 API-Übersicht (Auszug)

Über **50+ REST-Endpunkte** unter `app/api/`:

| Bereich         | Endpunkte                                                                              |
| --------------- | -------------------------------------------------------------------------------------- |
| Programme       | `/api/programs`, `/api/program-increments`                                             |
| Projekte        | `/api/projects`, `/api/projects/refresh-forecasts`                                     |
| Epics & Sprints | `/api/epics`, `/api/sprints`                                                           |
| Teams           | `/api/teams`, `/api/team-cost-rate-assignments`                                        |
| Budgets         | `/api/budgets`, `/api/budgets/bulk-save`, `/api/budget-change-history`                 |
| Kosten          | `/api/cost-plans`, `/api/cost-rates`, `/api/cost-centers`, `/api/kostenstellen-tarife` |
| Ressourcen      | `/api/resource-plans`, `/api/resource-plans-v2`, `/api/standard-calendar`              |
| Mitarbeiter     | `/api/mitarbeiter`, `/api/mitarbeiter/import`, `/api/mitarbeiter/import/preview`       |
| Ist-Daten       | `/api/actual-hours`, `/api/actual-hours/import`, `/api/actual-hours/validate`          |
| Baselines       | `/api/baselines`                                                                       |
| Abwesenheiten   | `/api/absences`                                                                        |
| Lieferanten     | `/api/suppliers`                                                                       |
| Standardprofile | `/api/standard-profiles`, `/api/standard-profile-categories`                           |
| Steuerung       | `/api/steuerung/dashboard`                                                             |
| Reports         | `/api/reports/data-dump`, `/api/reports/mitarbeiter-from-istdaten`                     |
| User & Rechte   | `/api/users`, `/api/users/me`, `/api/user-permissions`                                 |
| DevTools        | `/api/devtools/check`, `/api/devtools/reset`, `/api/devtools/seed`                     |

---

## ⚙️ Setup & Entwicklung

### Voraussetzungen

- Node.js ≥ 18
- PostgreSQL-Datenbank
- `.env`-Datei mit:
  ```env
  DATABASE_URL="postgresql://..."
  SHADOW_DATABASE_URL="postgresql://..."
  ```

### Installation

```bash
npm install
npx prisma migrate deploy
npx prisma generate
```

### Entwicklung

```bash
npm run dev          # Dev-Server starten
npm run build        # Produktions-Build
npm run start        # Produktions-Server
npm run lint         # ESLint
```

### Datenbank-Skripte

```bash
npm run db:stats                      # DB-Statistiken anzeigen
npm run db:snapshot                   # Snapshot der Datenbank erstellen
npm run db:reset-plans                # Ressourcenpläne zurücksetzen
npm run db:reset-plans-interactive    # Interaktiver Reset
```

---

## 🔐 Authentifizierung & Berechtigungen

- **Middleware** (`middleware.ts`) prüft Sessions und schützt Routen.
- **User-Permissions** über das Modell `UserPermission` granular pro Bereich.
- Session-Filter in `lib/session-filters.ts`.

---

## 📊 Excel-Integration

- **Import**: Mitarbeiter-CSV, Ist-Stunden inkl. Vorschau- und Validierungs-Schritt.
- **Export**: Berichte und Data-Dumps via `exceljs` / `xlsx-js-style` (formatiert, mit Styles).

---

## 🧱 Architektur-Highlights

- **Server Components** für datenintensive Seiten, **Client Components** für interaktive UI.
- **Custom Prisma Client** unter `app/generated/prisma` (Import via `@/lib/prisma`).
- **Domänenorientierte Komponenten** unter `components/<bereich>/`.
- **Versionierte Ressourcenplanung** (v1 + v2) für schrittweise Migration.
- **Forecast-Refresh** auf Knopfdruck zur Neu-Berechnung der Projekt-Prognosen.

---

## 📁 Weitere Dokumentation im Projekt

- `ARCHITECTURE.md` – Detaillierte Architektur-Dokumentation
- `KNOWLEDGE.md` – Fachliches Wissen / Domänen-Glossar
- `E2E-TESTING-SETUP.md` – End-to-End-Test-Setup
- `QUICK-START-E2E.md` – Schnellstart für E2E-Tests
- `ANALYSIS_BUDGET_TABS.txt` – Analyse der Budget-Tabs
- `CLAUDE.md` – Hinweise für KI-gestützte Entwicklung

---

## 📝 Lizenz

Internes Projekt – alle Rechte vorbehalten.
