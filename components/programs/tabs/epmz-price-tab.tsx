"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { ChfInput } from "@/components/ui/chf-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { DollarSign, AlertTriangle, ArrowUpDown, Save } from "lucide-react";
import { toast } from "sonner";
import { fetchAPI, mutateAPI } from "@/lib/api";
import {
  CostRateDTO,
  CostRateDTOArraySchema,
  CostRateDTOSchema,
  StandardCostProfileDTO,
  StandardCostProfileDTOArraySchema,
  MitarbeiterDTO,
  MitarbeiterDTOArraySchema,
  ResourcePlanDTO,
  ResourcePlanDTOArraySchema,
} from "@/lib/types";

interface EpmzPriceTabProps {
  programId: string;
}

type SortKey =
  | "profile"
  | "employee"
  | "valid_from"
  | "valid_to"
  | "sales_price"
  | "epmz_price"
  | "status";

type SortDirection = "asc" | "desc";

// A row represents a planned external employee for a given Einsatzprofil,
// optionally backed by an existing EPMZ cost rate for the selected year.
interface EpmzRow {
  key: string;
  mitarbeiterId: string;
  profileId: string;
  profileName: string;
  employeeName: string;
  // Verkaufspreis (Verrechnungspreis of the Einsatzprofil for the selected year).
  salesPrice: number | null;
  // The existing EPMZ cost rate for this employee + profile + year, if any.
  epmzRate: CostRateDTO | null;
}

// Unsaved per-row edits, keyed by row key. Only fields the user touched are set.
interface EpmzRowEdit {
  valid_from?: string;
  valid_to?: string | null;
  billing_rate?: number | null;
  is_active?: boolean;
}

// Convert an ISO/date string to YYYY-MM-DD for input[type="date"].
const toDateInputValue = (isoString?: string | null): string => {
  if (!isoString) return "";
  const date = new Date(isoString);
  if (isNaN(date.getTime())) return "";
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

// Format a price value as "CHF 190.00".
const formatChf = (rate: number | null | undefined): string => {
  if (rate === null || rate === undefined) return "-";
  return `CHF ${rate.toFixed(2)}`;
};

export default function EpmzPriceTab({ programId }: EpmzPriceTabProps) {
  const [resourcePlans, setResourcePlans] = useState<ResourcePlanDTO[]>([]);
  const [costRates, setCostRates] = useState<CostRateDTO[]>([]);
  const [standardProfiles, setStandardProfiles] = useState<StandardCostProfileDTO[]>([]);
  const [mitarbeiter, setMitarbeiter] = useState<MitarbeiterDTO[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Filters
  const [filterProfile, setFilterProfile] = useState<string>("__all__");
  const [filterEmployee, setFilterEmployee] = useState<string>("__all__");
  const [filterYear, setFilterYear] = useState<string>("");
  const [filterStatus, setFilterStatus] = useState<string>("__all__");

  // Bulk start-date input
  const [bulkStartDate, setBulkStartDate] = useState<string>("");

  // Sorting
  const [sortKey, setSortKey] = useState<SortKey>("profile");
  const [sortDirection, setSortDirection] = useState<SortDirection>("asc");

  // Track rows currently being saved (by row key) to disable inputs.
  const [savingKeys, setSavingKeys] = useState<Set<string>>(new Set());

  // Pending (unsaved) edits per row, applied only when "Speichern" is clicked.
  const [pendingChanges, setPendingChanges] = useState<
    Record<string, EpmzRowEdit>
  >({});
  const [isSaving, setIsSaving] = useState(false);

  const loadData = useCallback(async () => {
    try {
      setIsLoading(true);

      const [plansData, costRatesData] = await Promise.all([
        fetchAPI<ResourcePlanDTO[]>(
          `/api/resource-plans-v2?program_id=${programId}`,
          ResourcePlanDTOArraySchema
        ),
        fetchAPI<CostRateDTO[]>(
          `/api/cost-rates?program_id=${programId}`,
          CostRateDTOArraySchema
        ),
      ]);
      setResourcePlans(plansData);
      setCostRates(costRatesData);
      // Loaded data is now the source of truth — discard any stale pending edits.
      setPendingChanges({});

      try {
        const profilesData = await fetchAPI<StandardCostProfileDTO[]>(
          `/api/standard-profiles`,
          StandardCostProfileDTOArraySchema
        );
        setStandardProfiles(profilesData);
      } catch {
        setStandardProfiles([]);
      }

      try {
        const mitarbeiterData = await fetchAPI<MitarbeiterDTO[]>(
          `/api/mitarbeiter`,
          MitarbeiterDTOArraySchema
        );
        setMitarbeiter(mitarbeiterData);
      } catch {
        setMitarbeiter([]);
      }
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : "Daten konnten nicht geladen werden";
      toast.error("Fehler beim Laden", { description: message });
    } finally {
      setIsLoading(false);
    }
  }, [programId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Map cost_rate_id -> standard_cost_profile_id (the Einsatzprofil).
  const costRateProfileMap = useMemo(() => {
    const map = new Map<string, string | null>();
    costRates.forEach((cr) => {
      if (cr.id) map.set(cr.id, cr.standard_cost_profile_id ?? null);
    });
    return map;
  }, [costRates]);

  const getProfile = useCallback(
    (profileId: string | null | undefined): StandardCostProfileDTO | undefined =>
      profileId ? standardProfiles.find((p) => p.id === profileId) : undefined,
    [standardProfiles]
  );

  const getEmployee = useCallback(
    (userId: string | null | undefined): MitarbeiterDTO | undefined =>
      userId ? mitarbeiter.find((m) => m.id === userId) : undefined,
    [mitarbeiter]
  );

  // Distinct (mitarbeiter, Einsatzprofil) pairs from planned EXTERNAL employees.
  const plannedPairs = useMemo(() => {
    const pairs = new Map<string, { mitarbeiterId: string; profileId: string }>();
    resourcePlans.forEach((plan) => {
      if (plan.fte_type !== "extern") return;
      if (!plan.mitarbeiter_id) return;
      const profileId = costRateProfileMap.get(plan.cost_rate_id) ?? null;
      if (!profileId) return;
      const key = `${plan.mitarbeiter_id}::${profileId}`;
      if (!pairs.has(key)) {
        pairs.set(key, { mitarbeiterId: plan.mitarbeiter_id, profileId });
      }
    });
    return Array.from(pairs.values());
  }, [resourcePlans, costRateProfileMap]);

  // All years available from the billing prices (yearly_rates) of the involved
  // Einsatzprofile. The "Jahr" filter and start-date constraints derive from this.
  const availableYears = useMemo(() => {
    const years = new Set<string>();
    const profileIds = new Set(plannedPairs.map((p) => p.profileId));
    standardProfiles.forEach((profile) => {
      if (!profile.id || !profileIds.has(profile.id)) return;
      if (profile.yearly_rates) {
        Object.keys(profile.yearly_rates).forEach((y) => years.add(y));
      }
    });
    return Array.from(years).sort((a, b) => Number(b) - Number(a));
  }, [plannedPairs, standardProfiles]);

  // Ensure a valid selected year once the available years are known.
  useEffect(() => {
    if (availableYears.length === 0) return;
    if (!filterYear || !availableYears.includes(filterYear)) {
      const current = new Date().getFullYear().toString();
      setFilterYear(availableYears.includes(current) ? current : availableYears[0]);
    }
  }, [availableYears, filterYear]);

  // The selected year used for sales price + EPMZ lookup + date constraints.
  const effectiveYear =
    filterYear || availableYears[0] || new Date().getFullYear().toString();

  // Find the EPMZ cost rate for an employee + profile that is effective in a year.
  const findEpmzRate = useCallback(
    (mitarbeiterId: string, profileId: string, year: string): CostRateDTO | null => {
      const candidates = costRates.filter(
        (cr) =>
          (cr.rate_type === "epmz" || cr.is_epmz) &&
          cr.standard_cost_profile_id === profileId &&
          cr.user_id === mitarbeiterId
      );
      if (candidates.length === 0) return null;
      // Prefer an entry whose validity period covers the selected year.
      const inYear = candidates.find((cr) => {
        const fromYear = cr.valid_from
          ? new Date(cr.valid_from).getFullYear()
          : null;
        const toYear = cr.valid_to ? new Date(cr.valid_to).getFullYear() : null;
        const y = Number(year);
        if (fromYear !== null && y < fromYear) return false;
        if (toYear !== null && y > toYear) return false;
        return true;
      });
      return inYear ?? candidates[0];
    },
    [costRates]
  );

  // Build the displayed rows for the selected year.
  const allRows = useMemo<EpmzRow[]>(() => {
    return plannedPairs.map(({ mitarbeiterId, profileId }) => {
      const profile = getProfile(profileId);
      const employee = getEmployee(mitarbeiterId);
      const salesPrice = profile?.yearly_rates?.[effectiveYear] ?? null;
      const epmzRate = findEpmzRate(mitarbeiterId, profileId, effectiveYear);
      return {
        key: `${mitarbeiterId}::${profileId}`,
        mitarbeiterId,
        profileId,
        profileName: profile?.name ?? "-",
        employeeName: employee
          ? `${employee.last_name} ${employee.first_name}`
          : "-",
        salesPrice,
        epmzRate,
      };
    });
  }, [plannedPairs, getProfile, getEmployee, effectiveYear, findEpmzRate]);

  // Profiles that appear in planned external rows (for the profile filter).
  const filterProfiles = useMemo(() => {
    const ids = new Set(plannedPairs.map((p) => p.profileId));
    return standardProfiles
      .filter((p) => p.id && ids.has(p.id))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [plannedPairs, standardProfiles]);

  // Employees that appear in planned external rows (for the employee filter).
  const filterEmployees = useMemo(() => {
    const ids = new Set(plannedPairs.map((p) => p.mitarbeiterId));
    return mitarbeiter
      .filter((m) => m.id && ids.has(m.id))
      .sort((a, b) => a.last_name.localeCompare(b.last_name));
  }, [plannedPairs, mitarbeiter]);

  // Apply filters.
  const filteredRows = useMemo(() => {
    return allRows.filter((row) => {
      if (filterProfile !== "__all__" && row.profileId !== filterProfile) return false;
      if (filterEmployee !== "__all__" && row.mitarbeiterId !== filterEmployee)
        return false;
      if (filterStatus === "active" && !row.epmzRate?.is_active) return false;
      if (filterStatus === "inactive" && row.epmzRate?.is_active) return false;
      return true;
    });
  }, [allRows, filterProfile, filterEmployee, filterStatus]);

  // Apply sorting.
  const sortedRows = useMemo(() => {
    const factor = sortDirection === "asc" ? 1 : -1;
    return [...filteredRows].sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case "profile":
          cmp = a.profileName.localeCompare(b.profileName);
          break;
        case "employee":
          cmp = a.employeeName.localeCompare(b.employeeName);
          break;
        case "valid_from":
          cmp =
            new Date(a.epmzRate?.valid_from || 0).getTime() -
            new Date(b.epmzRate?.valid_from || 0).getTime();
          break;
        case "valid_to":
          cmp =
            new Date(a.epmzRate?.valid_to || 0).getTime() -
            new Date(b.epmzRate?.valid_to || 0).getTime();
          break;
        case "sales_price":
          cmp = (a.salesPrice ?? 0) - (b.salesPrice ?? 0);
          break;
        case "epmz_price":
          cmp =
            (a.epmzRate?.billing_rate ?? 0) - (b.epmzRate?.billing_rate ?? 0);
          break;
        case "status":
          cmp =
            Number(a.epmzRate?.is_active ?? false) -
            Number(b.epmzRate?.is_active ?? false);
          break;
      }
      return cmp * factor;
    });
  }, [filteredRows, sortKey, sortDirection]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDirection((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDirection("asc");
    }
  };

  const setRowSaving = (key: string, saving: boolean) => {
    setSavingKeys((prev) => {
      const next = new Set(prev);
      if (saving) next.add(key);
      else next.delete(key);
      return next;
    });
  };

  // Record a pending edit for a row without persisting it yet.
  const updatePending = useCallback((key: string, change: EpmzRowEdit) => {
    setPendingChanges((prev) => ({
      ...prev,
      [key]: { ...prev[key], ...change },
    }));
  }, []);

  // --- Effective (saved + pending) value accessors for rendering. ---
  const effectiveStart = useCallback(
    (row: EpmzRow): string => {
      const pending = pendingChanges[row.key];
      if (pending && pending.valid_from !== undefined) return pending.valid_from;
      return toDateInputValue(row.epmzRate?.valid_from);
    },
    [pendingChanges]
  );

  const effectiveEnd = useCallback(
    (row: EpmzRow): string => {
      const pending = pendingChanges[row.key];
      if (pending && pending.valid_to !== undefined) {
        return pending.valid_to ? pending.valid_to : "";
      }
      return toDateInputValue(row.epmzRate?.valid_to);
    },
    [pendingChanges]
  );

  const effectivePrice = useCallback(
    (row: EpmzRow): string => {
      const pending = pendingChanges[row.key];
      if (pending && pending.billing_rate !== undefined) {
        return pending.billing_rate === null ? "" : String(pending.billing_rate);
      }
      return row.epmzRate ? String(row.epmzRate.billing_rate) : "";
    },
    [pendingChanges]
  );

  // Numeric variant of the effective price for the ChfInput component.
  const effectivePriceNumber = useCallback(
    (row: EpmzRow): number | null => {
      const str = effectivePrice(row);
      if (str === "") return null;
      const parsed = parseFloat(str);
      return isNaN(parsed) ? null : parsed;
    },
    [effectivePrice]
  );

  const effectiveActive = useCallback(
    (row: EpmzRow): boolean => {
      const pending = pendingChanges[row.key];
      if (pending && pending.is_active !== undefined) return pending.is_active;
      return row.epmzRate?.is_active ?? false;
    },
    [pendingChanges]
  );

  // --- Inline edit handlers: only stage changes, do not save. ---
  const handleStartChange = (row: EpmzRow, value: string) => {
    if (effectiveStart(row) === value) return;
    updatePending(row.key, { valid_from: value });
  };

  const handleEndChange = (row: EpmzRow, value: string) => {
    if (effectiveEnd(row) === value) return;
    updatePending(row.key, { valid_to: value ? value : null });
  };

  const handleEpmzPriceChange = (row: EpmzRow, value: number) => {
    // ChfInput emits 0 for an empty/cleared field.
    if (value === 0) {
      updatePending(row.key, { billing_rate: null });
      return;
    }
    if (isNaN(value) || value < 0) return;
    if (String(value) === effectivePrice(row)) return;
    updatePending(row.key, { billing_rate: value });
  };

  // Clicking the status badge toggles aktiv/inaktiv (staged, saved on "Speichern").
  const handleToggleStatus = (row: EpmzRow) => {
    updatePending(row.key, { is_active: !effectiveActive(row) });
  };

  // Number of rows with unsaved changes.
  const dirtyCount = useMemo(
    () => Object.keys(pendingChanges).length,
    [pendingChanges]
  );

  // Persist a single row's pending edits (create or update the EPMZ cost rate).
  const persistRow = useCallback(
    async (row: EpmzRow, edit: EpmzRowEdit): Promise<void> => {
      if (row.epmzRate?.id) {
        // Update existing entry — only send touched fields.
        const changes: Partial<CostRateDTO> = {};
        if (edit.valid_from !== undefined) changes.valid_from = edit.valid_from;
        if (edit.valid_to !== undefined) changes.valid_to = edit.valid_to;
        if (edit.billing_rate !== undefined && edit.billing_rate !== null) {
          changes.billing_rate = edit.billing_rate;
        }
        if (edit.is_active !== undefined) changes.is_active = edit.is_active;
        if (Object.keys(changes).length === 0) return;
        await mutateAPI<CostRateDTO, CostRateDTO>(
          `/api/cost-rates/${row.epmzRate.id}`,
          "PATCH",
          CostRateDTOSchema,
          changes as CostRateDTO
        );
      } else {
        // Create a new EPMZ entry only if a valid price was entered.
        if (
          edit.billing_rate === undefined ||
          edit.billing_rate === null ||
          edit.billing_rate <= 0
        ) {
          // Nothing meaningful to create without a price.
          return;
        }
        const newRate: CostRateDTO = {
          name: row.profileName,
          program_id: programId,
          standard_cost_profile_id: row.profileId,
          user_id: row.mitarbeiterId,
          rate_type: "epmz",
          billing_rate: edit.billing_rate,
          valid_from: edit.valid_from || `${effectiveYear}-01-01`,
          valid_to:
            edit.valid_to !== undefined ? edit.valid_to : `${effectiveYear}-12-31`,
          is_epmz: true,
          is_active: edit.is_active !== undefined ? edit.is_active : true,
        };
        await mutateAPI<CostRateDTO, CostRateDTO>(
          "/api/cost-rates",
          "POST",
          CostRateDTOSchema,
          newRate
        );
      }
    },
    [effectiveYear, programId]
  );

  // Save all pending edits at once.
  const handleSaveAll = async () => {
    const entries = Object.entries(pendingChanges);
    if (entries.length === 0) {
      toast.info("Keine Änderungen", {
        description: "Es gibt keine ungespeicherten Änderungen.",
      });
      return;
    }

    // Resolve each pending key to its current row.
    const rowByKey = new Map(allRows.map((r) => [r.key, r]));
    const jobs = entries
      .map(([key, edit]) => {
        const row = rowByKey.get(key);
        return row ? { row, edit } : null;
      })
      .filter((j): j is { row: EpmzRow; edit: EpmzRowEdit } => j !== null);

    setIsSaving(true);
    jobs.forEach((j) => setRowSaving(j.row.key, true));
    try {
      const results = await Promise.allSettled(
        jobs.map((j) => persistRow(j.row, j.edit))
      );
      const failed = results.filter((r) => r.status === "rejected").length;
      await loadData();
      if (failed === 0) {
        toast.success("Gespeichert", {
          description: `${jobs.length} Eintrag(e) wurden gespeichert.`,
        });
      } else {
        toast.warning("Teilweise gespeichert", {
          description: `${jobs.length - failed} von ${jobs.length} gespeichert, ${failed} fehlgeschlagen.`,
        });
      }
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : "Speichern fehlgeschlagen";
      toast.error("Fehler beim Speichern", { description: message });
      await loadData();
    } finally {
      jobs.forEach((j) => setRowSaving(j.row.key, false));
      setIsSaving(false);
    }
  };

  // Bulk start date — stages the start date for all currently filtered rows.
  // The change is saved together with the other edits via "Speichern".
  const handleApplyBulkStart = () => {
    if (!bulkStartDate) {
      toast.error("Fehler", { description: "Bitte zuerst ein Startdatum auswählen." });
      return;
    }
    // Constrain to the selected year.
    if (new Date(bulkStartDate).getFullYear().toString() !== effectiveYear) {
      toast.error("Fehler", {
        description: `Das Startdatum muss im Jahr ${effectiveYear} liegen.`,
      });
      return;
    }

    const targets = filteredRows.filter(
      (row) => effectiveStart(row) !== bulkStartDate
    );

    if (targets.length === 0) {
      toast.info("Keine Änderung", {
        description: "Alle gefilterten Einträge haben bereits dieses Startdatum.",
      });
      return;
    }

    setPendingChanges((prev) => {
      const next = { ...prev };
      targets.forEach((row) => {
        next[row.key] = { ...next[row.key], valid_from: bulkStartDate };
      });
      return next;
    });

    toast.success("Startdatum übernommen", {
      description: `${targets.length} Eintrag(e) vorbereitet. Mit „Speichern" bestätigen.`,
    });
  };

  const SortHeader = ({ label, sortByKey }: { label: string; sortByKey: SortKey }) => (
    <button
      type="button"
      onClick={() => handleSort(sortByKey)}
      className="inline-flex items-center gap-1 hover:text-gray-900 transition-colors"
    >
      {label}
      <ArrowUpDown
        className={`w-3.5 h-3.5 ${
          sortKey === sortByKey ? "text-gray-900" : "text-gray-400"
        }`}
      />
    </button>
  );

  // Start-date constraints: only within the selected year.
  const yearMin = `${effectiveYear}-01-01`;
  const yearMax = `${effectiveYear}-12-31`;

  if (isLoading) {
    return (
      <Card className="glass-effect">
        <CardContent className="pt-6 space-y-4">
          <Skeleton className="h-10 w-1/2" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-64 w-full" />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="glass-effect">
      <CardHeader>
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <DollarSign className="w-5 h-5 text-gray-700" />
            <h3 className="text-lg font-semibold leading-tight">
              <span className="font-bold">EPMZ-Preis</span> Verwaltung
            </h3>
          </div>
          <Button onClick={handleSaveAll} disabled={isSaving || dirtyCount === 0}>
            <Save className="w-4 h-4 mr-2" />
            {isSaving
              ? "Wird gespeichert…"
              : dirtyCount > 0
                ? `Speichern (${dirtyCount})`
                : "Speichern"}
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-6">
        {/* Filter */}
        <div className="rounded-xl border bg-white/60 p-4">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="space-y-1.5">
              <Label className="font-semibold">Einsatzprofil</Label>
              <Select value={filterProfile} onValueChange={setFilterProfile}>
                <SelectTrigger>
                  <SelectValue placeholder="Alle" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all__">Alle</SelectItem>
                  {filterProfiles.map((p) => (
                    <SelectItem key={p.id} value={p.id!}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="font-semibold">Mitarbeiter</Label>
              <Select value={filterEmployee} onValueChange={setFilterEmployee}>
                <SelectTrigger>
                  <SelectValue placeholder="-" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all__">Alle</SelectItem>
                  {filterEmployees.map((m) => (
                    <SelectItem key={m.id} value={m.id!}>
                      {m.last_name} {m.first_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="font-semibold">Jahr</Label>
              <Select
                value={filterYear}
                onValueChange={setFilterYear}
                disabled={availableYears.length === 0}
              >
                <SelectTrigger>
                  <SelectValue placeholder="-" />
                </SelectTrigger>
                <SelectContent>
                  {availableYears.map((y) => (
                    <SelectItem key={y} value={y}>
                      {y}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="font-semibold">Status</Label>
              <Select value={filterStatus} onValueChange={setFilterStatus}>
                <SelectTrigger>
                  <SelectValue placeholder="alle" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all__">alle</SelectItem>
                  <SelectItem value="active">aktiv</SelectItem>
                  <SelectItem value="inactive">inaktiv</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>

        {/* Bulk start date */}
        <div className="rounded-xl border bg-white/60 p-4 max-w-md">
          <Label className="font-semibold block mb-2">
            Startdatum für ausgewählten Filter setzen
          </Label>
          <div className="flex items-center gap-3">
            <Input
              type="date"
              value={bulkStartDate}
              min={yearMin}
              max={yearMax}
              onChange={(e) => setBulkStartDate(e.target.value)}
              className="max-w-[180px]"
            />
            <Button
              variant="secondary"
              onClick={handleApplyBulkStart}
              disabled={isSaving || !bulkStartDate}
            >
              Datum übernehmen
            </Button>
          </div>
        </div>

        {/* Table */}
        <div className="rounded-md border bg-white/40">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>
                  <SortHeader label="Einsatzprofil" sortByKey="profile" />
                </TableHead>
                <TableHead>
                  <SortHeader label="Mitarbeiter" sortByKey="employee" />
                </TableHead>
                <TableHead>
                  <SortHeader label="Start" sortByKey="valid_from" />
                </TableHead>
                <TableHead>
                  <SortHeader label="Ende" sortByKey="valid_to" />
                </TableHead>
                <TableHead>
                  <SortHeader label="Verkaufspreis" sortByKey="sales_price" />
                </TableHead>
                <TableHead>
                  <SortHeader label="EPMZ-Preis" sortByKey="epmz_price" />
                </TableHead>
                <TableHead>
                  <SortHeader label="Status" sortByKey="status" />
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sortedRows.map((row) => {
                const saving = savingKeys.has(row.key);
                const isActive = effectiveActive(row);
                const isDirty = pendingChanges[row.key] !== undefined;
                return (
                  <TableRow
                    key={row.key}
                    className={isDirty ? "bg-amber-50/60" : undefined}
                  >
                    <TableCell className="font-semibold">{row.profileName}</TableCell>
                    <TableCell>{row.employeeName}</TableCell>
                    <TableCell>
                      <Input
                        type="date"
                        min={yearMin}
                        max={yearMax}
                        value={effectiveStart(row)}
                        disabled={saving}
                        onChange={(e) => handleStartChange(row, e.target.value)}
                        className="w-[150px]"
                      />
                    </TableCell>
                    <TableCell>
                      <Input
                        type="date"
                        min={yearMin}
                        max={yearMax}
                        value={effectiveEnd(row)}
                        disabled={saving}
                        onChange={(e) => handleEndChange(row, e.target.value)}
                        className="w-[150px]"
                      />
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {formatChf(row.salesPrice)}
                    </TableCell>
                    <TableCell>
                      <ChfInput
                        value={effectivePriceNumber(row)}
                        disabled={saving}
                        onChange={(val) => handleEpmzPriceChange(row, val)}
                      />
                    </TableCell>
                    <TableCell>
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(row)}
                        disabled={saving}
                        title="Status umschalten"
                        className="cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        <Badge
                          variant="outline"
                          className={
                            isActive
                              ? "bg-green-50 text-green-700 border-green-200 hover:bg-green-100 transition-colors"
                              : "bg-gray-100 text-gray-600 border-gray-200 hover:bg-gray-200 transition-colors"
                          }
                        >
                          {isActive ? "aktiv" : "inaktiv"}
                        </Badge>
                      </button>
                    </TableCell>
                  </TableRow>
                );
              })}
              {sortedRows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className="text-center text-gray-500 py-8">
                    Keine eingeplanten externen Mitarbeiter für den ausgewählten Filter
                    vorhanden.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>

        {/* EPMZ-Prozess Information */}
        <div className="p-4 bg-orange-50 rounded-lg border-l-4 border-orange-400">
          <div className="flex items-center gap-2 mb-2">
            <AlertTriangle className="w-5 h-5 text-orange-600" />
            <h4 className="font-medium text-orange-900">EPMZ-Prozess Information</h4>
          </div>
          <p className="text-sm text-orange-800">
            EPMZ-Kostensätze werden aktiviert, wenn das jährliche Planvolumen einer Rolle
            ausgeschöpft ist. Sie gelten automatisch bis zum Jahresende und müssen für das
            Folgejahr durch Standard-Kostensätze ersetzt werden.
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
