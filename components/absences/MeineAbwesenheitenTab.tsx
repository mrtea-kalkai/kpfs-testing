"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
  Trash2,
  Pencil,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  CalendarOff,
  Check,
  ChevronsUpDown,
} from "lucide-react";
import { format } from "date-fns";
import { de } from "date-fns/locale";
import { toast } from "sonner";
import { fetchAPI } from "@/lib/api";
import {
  AbsenceDTOArraySchema,
  AbsenceDTOSchema,
  StandardCalendarEntryDTOArraySchema,
  type StandardCalendarEntryDTO,
} from "@/lib/types";
import AbsenceForm from "@/components/absences/AbsenceForm";
import AbsenceCalendarView, {
  type AbsenceCalendarItem,
} from "@/components/absences/AbsenceCalendarView";
import { ConfirmDeleteDialog } from "@/components/ui/confirm-delete-dialog";
import {
  StickyTableContainer,
  stickyHeaderClass,
} from "@/components/absences/StickyTableContainer";
import { MitarbeiterSelect } from "@/components/absences/MitarbeiterSelect";
import {
  MONTH_OPTIONS,
  ABSENCE_STATUSES,
  ALL_ABSENCE_FILTER_STATUSES,
  FEIERTAG_STATUS,
  buildYearOptions,
  absenceStatusColor,
  absenceDays,
} from "@/components/absences/absence-constants";
import { AbsenceSettingsDTOSchema } from "@/lib/types";

interface User {
  id: string;
  email: string;
  full_name: string;
  role: string;
}

interface Absence {
  id?: string;
  user_id: string;
  user_name: string;
  start_date: string;
  end_date: string;
  absence_percentage?: number;
  absence_type: string;
  description?: string | null;
  status: string;
  approved_by?: string | null;
  approved_date?: string | null;
}

/** A unified row that can either be an editable absence or a read-only standard-calendar entry. */
interface Row {
  id: string;
  start_date: string;
  end_date: string;
  /** Number of (inclusive) absence days, scaled by percentage where relevant. */
  days: number;
  absence_type: string;
  description?: string | null;
  status: string;
  /** true for entries coming from the standard calendar (read-only). */
  isCalendarEntry: boolean;
  /** Underlying absence (only present when isCalendarEntry === false). */
  absence?: Absence;
}

type SortKey = "zeitraum" | "tage" | "typ" | "bemerkung" | "status";
type SortDir = "asc" | "desc";

interface MeineAbwesenheitenTabProps {
  currentUser: User;
  isAdmin: boolean;
  showForm: boolean;
  onShowFormChange: (show: boolean) => void;
  /** Opens the "Neue Abwesenheit planen" form. */
  onNewClick: () => void;
}

const YEAR_OPTIONS = buildYearOptions();

const SELECTED_EMPLOYEE_STORAGE_KEY = "abwesenheiten.meine.selectedEmployee";
const YEAR_FILTER_STORAGE_KEY = "abwesenheiten.meine.yearFilter";
const MONTH_FILTER_STORAGE_KEY = "abwesenheiten.meine.monthFilter";
const STATUS_FILTER_STORAGE_KEY = "abwesenheiten.meine.statusFilter";

/** Default status selection: everything except "Feiertag". */
const DEFAULT_SELECTED_STATUSES: string[] = ABSENCE_STATUSES.slice();

export default function MeineAbwesenheitenTab({
  currentUser,
  isAdmin,
  showForm,
  onShowFormChange,
  onNewClick,
}: MeineAbwesenheitenTabProps) {
  // For KPFS administrators a Mitarbeiter can be chosen; for everyone else the
  // current user is always used. All filters (Mitarbeiter, Jahr, Monat, Status)
  // are persisted in the browser session so they stay selected when switching
  // tabs and coming back.
  //
  // To avoid showing the filter UI before the persisted values have been
  // restored from the session, the whole tab is gated behind a `hydrated`
  // flag. Until hydration finished we render a skeleton instead of the filters.
  const [hydrated, setHydrated] = useState<boolean>(false);

  const [selectedEmployee, setSelectedEmployee] = useState<{
    id: string;
    fullName: string;
  } | null>(null);

  // Filters
  const currentYear = String(new Date().getFullYear());
  const [yearFilter, setYearFilter] = useState<string>(currentYear);
  const [monthFilter, setMonthFilter] = useState<string>("all");
  // Multi-select status filter. Default: all statuses except "Feiertag".
  const [statusFilter, setStatusFilter] = useState<string[]>(
    DEFAULT_SELECTED_STATUSES,
  );
  const [statusPopoverOpen, setStatusPopoverOpen] = useState<boolean>(false);

  // Restore all persisted filters from the session exactly once on mount.
  useEffect(() => {
    if (typeof window === "undefined") {
      setHydrated(true);
      return;
    }
    try {
      const rawEmployee = window.sessionStorage.getItem(
        SELECTED_EMPLOYEE_STORAGE_KEY,
      );
      if (rawEmployee) {
        const parsed = JSON.parse(rawEmployee) as {
          id: string;
          fullName: string;
        };
        if (parsed && typeof parsed.id === "string") {
          setSelectedEmployee(parsed);
        }
      }

      const rawYear = window.sessionStorage.getItem(YEAR_FILTER_STORAGE_KEY);
      if (rawYear) setYearFilter(rawYear);

      const rawMonth = window.sessionStorage.getItem(MONTH_FILTER_STORAGE_KEY);
      if (rawMonth) setMonthFilter(rawMonth);

      const rawStatus = window.sessionStorage.getItem(
        STATUS_FILTER_STORAGE_KEY,
      );
      if (rawStatus) {
        const parsed = JSON.parse(rawStatus) as unknown;
        if (
          Array.isArray(parsed) &&
          parsed.every((s) => typeof s === "string")
        ) {
          // Keep only still-valid statuses.
          const valid = (parsed as string[]).filter((s) =>
            (ALL_ABSENCE_FILTER_STATUSES as readonly string[]).includes(s),
          );
          setStatusFilter(valid);
        }
      }
    } catch {
      // Ignore malformed session data; fall back to defaults.
    } finally {
      setHydrated(true);
    }
  }, []);

  // Persist the admin's Mitarbeiter selection to the browser session.
  useEffect(() => {
    if (typeof window === "undefined" || !hydrated) return;
    if (!isAdmin) return;
    try {
      if (selectedEmployee) {
        window.sessionStorage.setItem(
          SELECTED_EMPLOYEE_STORAGE_KEY,
          JSON.stringify(selectedEmployee),
        );
      } else {
        window.sessionStorage.removeItem(SELECTED_EMPLOYEE_STORAGE_KEY);
      }
    } catch {
      // Ignore storage errors (e.g. private mode quota).
    }
  }, [isAdmin, selectedEmployee, hydrated]);

  // Persist the Jahr filter.
  useEffect(() => {
    if (typeof window === "undefined" || !hydrated) return;
    try {
      window.sessionStorage.setItem(YEAR_FILTER_STORAGE_KEY, yearFilter);
    } catch {
      // ignore
    }
  }, [yearFilter, hydrated]);

  // Persist the Monat filter.
  useEffect(() => {
    if (typeof window === "undefined" || !hydrated) return;
    try {
      window.sessionStorage.setItem(MONTH_FILTER_STORAGE_KEY, monthFilter);
    } catch {
      // ignore
    }
  }, [monthFilter, hydrated]);

  // Persist the Status filter.
  useEffect(() => {
    if (typeof window === "undefined" || !hydrated) return;
    try {
      window.sessionStorage.setItem(
        STATUS_FILTER_STORAGE_KEY,
        JSON.stringify(statusFilter),
      );
    } catch {
      // ignore
    }
  }, [statusFilter, hydrated]);

  const targetUserId = isAdmin ? selectedEmployee?.id ?? null : currentUser.id;
  const targetUserName = isAdmin
    ? selectedEmployee?.fullName ?? ""
    : currentUser.full_name;

  const [absences, setAbsences] = useState<Absence[]>([]);
  const [calendarEntries, setCalendarEntries] = useState<
    StandardCalendarEntryDTO[]
  >([]);
  const [cutoffDate, setCutoffDate] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [deleteTarget, setDeleteTarget] = useState<Absence | null>(null);
  const [editConfirmTarget, setEditConfirmTarget] = useState<Absence | null>(
    null
  );
  const [editingAbsence, setEditingAbsence] = useState<Absence | null>(null);
  const [sortKey, setSortKey] = useState<SortKey>("zeitraum");
  const [sortDir, setSortDir] = useState<SortDir>("asc");

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      // Entries from the standard calendar (Feiertage und Abwesenheiten,
      // immer schreibgeschützt und als "Genehmigt" angezeigt).
      const calendarParams = new URLSearchParams();
      calendarParams.set("year", yearFilter);
      if (monthFilter !== "all") calendarParams.set("month", monthFilter);
      const calendarData = await fetchAPI(
        `/api/standard-calendar?${calendarParams.toString()}`,
        StandardCalendarEntryDTOArraySchema,
      );
      setCalendarEntries(calendarData);

      // Personal absences (only when a target user is known).
      if (targetUserId) {
        const params = new URLSearchParams();
        params.set("user_id", targetUserId);
        params.set("year", yearFilter);
        if (monthFilter !== "all") params.set("month", monthFilter);
        const data = await fetchAPI(
          `/api/absences?${params.toString()}`,
          AbsenceDTOArraySchema,
        );
        setAbsences(data);
      } else {
        setAbsences([]);
      }
    } catch (error) {
      console.error("Fehler beim Laden der Abwesenheiten:", error);
      toast.error("Fehler beim Laden der Abwesenheiten");
    } finally {
      setIsLoading(false);
    }
  }, [targetUserId, yearFilter, monthFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Load the Grenztag (cutoff date) once — it limits how far absences may be
  // booked in "Meine Abwesenheiten".
  useEffect(() => {
    let cancelled = false;
    const loadCutoff = async () => {
      try {
        const settings = await fetchAPI(
          "/api/absence-settings",
          AbsenceSettingsDTOSchema
        );
        if (!cancelled) setCutoffDate(settings.cutoff_date);
      } catch (error) {
        console.error("Fehler beim Laden des Grenztags:", error);
      }
    };
    loadCutoff();
    return () => {
      cancelled = true;
    };
  }, []);

  // When the form is closed (e.g. by the toolbar toggle), drop any edit state.
  useEffect(() => {
    if (!showForm && editingAbsence) {
      setEditingAbsence(null);
    }
  }, [showForm, editingAbsence]);

  const handleSubmit = async (formData: {
    user_id: string;
    user_name: string;
    start_date: string;
    end_date: string;
    absence_percentage: number;
    absence_type: string;
    description: string;
    status: string;
  }) => {
    try {
      // Enforce the Grenztag: nothing may be booked after the cutoff date.
      if (cutoffDate) {
        const latest =
          formData.end_date && formData.end_date > formData.start_date
            ? formData.end_date
            : formData.start_date;
        if (latest && latest > cutoffDate) {
          const [y, m, d] = cutoffDate.split("-");
          toast.error(
            `Abwesenheiten können nur bis zum ${d}.${m}.${y} gebucht werden.`
          );
          return;
        }
      }

      // Edit mode: PATCH the existing absence. Any edit resets the workflow,
      // so the absence always returns to status "Eingereicht".
      if (editingAbsence?.id) {
        const updatePayload = {
          start_date: formData.start_date,
          end_date: formData.end_date,
          absence_percentage: formData.absence_percentage,
          absence_type: formData.absence_type,
          description: formData.description?.toString().trim() || null,
          status: "Eingereicht",
        };
        const res = await fetch(`/api/absences?id=${editingAbsence.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(updatePayload),
        });
        if (!res.ok) throw new Error("Aktualisierung fehlgeschlagen");
        toast.success("Abwesenheit erfolgreich aktualisiert!");
        setEditingAbsence(null);
        onShowFormChange(false);
        loadData();
        return;
      }

      const payload = {
        ...formData,
        // Always submit on behalf of the chosen target user.
        user_id: targetUserId ?? formData.user_id,
        user_name: targetUserName || formData.user_name,
        description: formData.description?.toString().trim() || null,
        status: "Eingereicht",
      };
      await fetchAPI("/api/absences", AbsenceDTOSchema, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      toast.success("Abwesenheit erfolgreich eingereicht!");
      onShowFormChange(false);
      loadData();
    } catch (error) {
      console.error("Fehler beim Speichern der Abwesenheit:", error);
      const message =
        error instanceof Error && error.message
          ? error.message
          : "Fehler beim Speichern der Abwesenheit";
      toast.error(message);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget?.id) return;
    try {
      const res = await fetch(`/api/absences?id=${deleteTarget.id}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Löschen fehlgeschlagen");
      toast.success("Abwesenheit gelöscht");
      setDeleteTarget(null);
      loadData();
    } catch (error) {
      console.error(error);
      toast.error("Fehler beim Löschen");
    }
  };

  // Merge standard-calendar entries (read-only, always "Genehmigt") with
  // personal absences.
  const rows = useMemo<Row[]>(() => {
    // Standard "Abwesenheit" entries must never appear here — only Feiertage
    // from the standard calendar are shown alongside personal absences.
    const calendarRows: Row[] = calendarEntries
      .filter((c) => c.entry_type === "Feiertag")
      .map((c) => ({
        id: `calendar-${c.id}`,
        start_date: c.start_date,
        end_date: c.end_date,
        days: absenceDays(c.start_date, c.end_date),
        absence_type: c.entry_type,
        description: c.description ?? null,
        status: FEIERTAG_STATUS,
        isCalendarEntry: true,
      }));

    const absenceRows: Row[] = absences.map((a) => ({
      id: a.id ?? `${a.user_id}-${a.start_date}`,
      start_date: a.start_date,
      end_date: a.end_date,
      days: absenceDays(a.start_date, a.end_date, a.absence_percentage),
      absence_type: a.absence_type,
      description: a.description ?? null,
      status: a.status,
      isCalendarEntry: false,
      absence: a,
    }));

    let merged = [...calendarRows, ...absenceRows];

    // Multi-select status filter: only rows whose status is selected are shown.
    merged = merged.filter((r) => statusFilter.includes(r.status));

    merged.sort((a, b) => {
      let cmp = 0;
      if (sortKey === "zeitraum") cmp = a.start_date.localeCompare(b.start_date);
      else if (sortKey === "tage") cmp = a.days - b.days;
      else if (sortKey === "typ")
        cmp = a.absence_type.localeCompare(b.absence_type);
      else if (sortKey === "bemerkung")
        cmp = (a.description ?? "").localeCompare(b.description ?? "");
      else if (sortKey === "status") cmp = a.status.localeCompare(b.status);
      return sortDir === "asc" ? cmp : -cmp;
    });

    return merged;
  }, [calendarEntries, absences, statusFilter, sortKey, sortDir]);

  // Build the calendar items (standard-calendar entries + personal absences).
  // Priority is resolved inside the calendar view: Feiertag > Abwesenheit
  // (Standard) > Meine Abwesenheit — only the highest-priority kind is marked
  // on any given day.
  const calendarItems = useMemo<AbsenceCalendarItem[]>(() => {
    // Only Feiertage from the standard calendar are shown; standard
    // "Abwesenheit" entries are intentionally excluded.
    const calItems: AbsenceCalendarItem[] = calendarEntries
      .filter((c) => c.entry_type === "Feiertag")
      .map((c) => ({
        start_date: c.start_date,
        end_date: c.end_date,
        kind: "Feiertag" as const,
        label: c.description ?? null,
      }));
    const absItems: AbsenceCalendarItem[] = absences.map((a) => ({
      start_date: a.start_date,
      end_date: a.end_date,
      kind: "Persoenlich",
      label: a.description ?? null,
    }));
    return [...calItems, ...absItems];
  }, [calendarEntries, absences]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("asc");
    }
  };

  const sortIcon = (key: SortKey) => {
    if (sortKey !== key)
      return <ArrowUpDown className="w-3.5 h-3.5 inline ml-1 text-gray-400" />;
    return sortDir === "asc" ? (
      <ArrowUp className="w-3.5 h-3.5 inline ml-1" />
    ) : (
      <ArrowDown className="w-3.5 h-3.5 inline ml-1" />
    );
  };

  const formatZeitraum = (start: string, end: string): string => {
    const s = format(new Date(start), "dd.MM.yyyy", { locale: de });
    if (start === end) return s;
    const e = format(new Date(end), "dd.MM.yyyy", { locale: de });
    return `${s} - ${e}`;
  };

  // --- Status multi-select helpers (analog zum Programmfilter) ---
  const toggleStatus = (status: string) => {
    setStatusFilter((prev) =>
      prev.includes(status)
        ? prev.filter((s) => s !== status)
        : [...prev, status],
    );
  };

  const isAllStatusesSelected =
    statusFilter.length === ALL_ABSENCE_FILTER_STATUSES.length;

  const toggleAllStatuses = () => {
    if (isAllStatusesSelected) {
      setStatusFilter([]);
    } else {
      setStatusFilter([...ALL_ABSENCE_FILTER_STATUSES]);
    }
  };

  const statusSelectionLabel = (): string => {
    if (statusFilter.length === 0) return "Keine Auswahl";
    if (isAllStatusesSelected) return "Alle Status";
    if (statusFilter.length === 1) return statusFilter[0];
    return `${statusFilter.length} Status`;
  };

  const canManageAbsences = isAdmin ? !!targetUserId : true;

  // Don't render any of the filter UI until the persisted session values have
  // been restored — otherwise the filters would flash with default values
  // before the Mitarbeiter (and the other filters) are loaded from the session.
  if (!hydrated) {
    return (
      <div className="space-y-6">
        {isAdmin && (
          <Card className="glass-effect">
            <CardContent className="pt-6">
              <div className="max-w-md space-y-2">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-9 w-full" />
              </div>
            </CardContent>
          </Card>
        )}
        <Card className="glass-effect">
          <CardContent className="pt-6">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="space-y-2">
                  <Skeleton className="h-4 w-16" />
                  <Skeleton className="h-9 w-full" />
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Admin: Mitarbeiter-Auswahl */}
      {isAdmin && (
        <Card className="glass-effect">
          <CardContent className="pt-6">
            <div className="max-w-md space-y-2">
              <Label>Mitarbeiter</Label>
              <MitarbeiterSelect
                value={selectedEmployee?.id ?? null}
                valueLabel={selectedEmployee?.fullName ?? null}
                onChange={(sel) => {
                  setSelectedEmployee(sel);
                  onShowFormChange(false);
                }}
                placeholder="Mitarbeiter wählen, um Abwesenheiten zu verwalten..."
              />
            </div>
          </CardContent>
        </Card>
      )}

      {/* Filters */}
      <Card className="glass-effect">
        <CardContent className="pt-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-2">
              <Label>Jahr</Label>
              <Select value={yearFilter} onValueChange={setYearFilter}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {YEAR_OPTIONS.map((y) => (
                    <SelectItem key={y} value={y}>
                      {y}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Monat</Label>
              <Select value={monthFilter} onValueChange={setMonthFilter}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MONTH_OPTIONS.map((m) => (
                    <SelectItem key={m.value} value={m.value}>
                      {m.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>
                Status{" "}
                <span className="text-xs text-gray-500">
                  ({statusFilter.length}/{ALL_ABSENCE_FILTER_STATUSES.length})
                </span>
              </Label>
              <Popover
                open={statusPopoverOpen}
                onOpenChange={setStatusPopoverOpen}
              >
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    role="combobox"
                    aria-expanded={statusPopoverOpen}
                    className="w-full justify-between text-left font-normal h-9"
                  >
                    <span className="truncate">{statusSelectionLabel()}</span>
                    <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-[260px] p-0" align="start">
                  <div className="p-2 border-b">
                    <button
                      type="button"
                      className="flex items-center gap-2 w-full px-2 py-1.5 text-sm rounded hover:bg-gray-100 transition-colors"
                      onClick={toggleAllStatuses}
                    >
                      <Checkbox
                        checked={isAllStatusesSelected}
                        className="pointer-events-none"
                      />
                      <span className="font-medium">Alle Status auswählen</span>
                      {isAllStatusesSelected && (
                        <Check className="ml-auto h-4 w-4 text-primary" />
                      )}
                    </button>
                  </div>
                  <div className="max-h-[300px] overflow-y-auto p-1">
                    {ALL_ABSENCE_FILTER_STATUSES.map((s) => {
                      const isSelected = statusFilter.includes(s);
                      return (
                        <button
                          type="button"
                          key={s}
                          className="flex items-center gap-2 w-full px-2 py-1.5 text-sm rounded hover:bg-gray-100 transition-colors"
                          onClick={() => toggleStatus(s)}
                        >
                          <Checkbox
                            checked={isSelected}
                            className="pointer-events-none"
                          />
                          <span className="truncate flex-1 text-left">{s}</span>
                          <Badge
                            className={`${absenceStatusColor(s)} border text-xs shrink-0`}
                          >
                            {s}
                          </Badge>
                        </button>
                      );
                    })}
                  </div>
                  {statusFilter.length > 0 && (
                    <div className="p-2 border-t text-xs text-gray-500 text-center">
                      {statusFilter.length} von{" "}
                      {ALL_ABSENCE_FILTER_STATUSES.length} ausgewählt
                    </div>
                  )}
                </PopoverContent>
              </Popover>
            </div>
          </div>
        </CardContent>
      </Card>

      {cutoffDate && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Abwesenheiten können nur bis zum {" "}
          <span className="font-semibold">
            {(() => {
              const [y, m, d] = cutoffDate.split("-");
              return `${d}.${m}.${y}`;
            })()}
          </span>{" "}
          geplant werden.
        </div>
      )}

      {/* Absence form (create or edit) */}
      {showForm && canManageAbsences && (
        <Card className="glass-effect">
          <CardHeader>
            <CardTitle>
              {editingAbsence
                ? "Abwesenheit bearbeiten"
                : "Neue Abwesenheit"}
              {isAdmin && targetUserName ? ` für ${targetUserName}` : ""}
              {editingAbsence ? "" : " einreichen"}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <AbsenceForm
              absence={
                editingAbsence
                  ? {
                      user_id: editingAbsence.user_id,
                      user_name: editingAbsence.user_name,
                      start_date: editingAbsence.start_date,
                      end_date: editingAbsence.end_date,
                      absence_percentage:
                        editingAbsence.absence_percentage ?? 100,
                      absence_type: editingAbsence.absence_type,
                      description: editingAbsence.description ?? "",
                      status: editingAbsence.status,
                    }
                  : undefined
              }
              onSubmit={handleSubmit}
              onCancel={() => {
                setEditingAbsence(null);
                onShowFormChange(false);
              }}
              currentUser={{
                id: targetUserId ?? currentUser.id,
                full_name: targetUserName || currentUser.full_name,
              }}
              maxDate={cutoffDate}
            />
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <Card className="glass-effect xl:col-span-2">
        <CardHeader>
          <CardTitle>Meine Abwesenheiten</CardTitle>
        </CardHeader>
        <CardContent>
          {isAdmin && !targetUserId ? (
            <div className="text-center py-3 mb-2 text-sm text-gray-500">
              Bitte wählen Sie oben einen Mitarbeiter aus, um dessen
              Abwesenheiten anzuzeigen. Einträge aus dem Standardkalender
              werden trotzdem angezeigt.
            </div>
          ) : null}
          <StickyTableContainer>
            <Table wrapperClassName="overflow-visible">
              <TableHeader className={stickyHeaderClass}>
                <TableRow>
                  <TableHead className="w-24">Aktionen</TableHead>
                  <TableHead
                    className="cursor-pointer select-none"
                    onClick={() => toggleSort("zeitraum")}
                  >
                    Zeitraum {sortIcon("zeitraum")}
                  </TableHead>
                  <TableHead
                    className="cursor-pointer select-none text-center"
                    onClick={() => toggleSort("tage")}
                  >
                    Tage {sortIcon("tage")}
                  </TableHead>
                  <TableHead
                    className="cursor-pointer select-none"
                    onClick={() => toggleSort("typ")}
                  >
                    Typ {sortIcon("typ")}
                  </TableHead>
                  <TableHead
                    className="cursor-pointer select-none"
                    onClick={() => toggleSort("bemerkung")}
                  >
                    Bemerkung {sortIcon("bemerkung")}
                  </TableHead>
                  <TableHead
                    className="cursor-pointer select-none"
                    onClick={() => toggleSort("status")}
                  >
                    Status {sortIcon("status")}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
              {isLoading ? (
                Array.from({ length: 3 }).map((_, i) => (
                  <TableRow key={i}>
                    <TableCell colSpan={6}>
                      <Skeleton className="h-8 w-full" />
                    </TableCell>
                  </TableRow>
                ))
              ) : rows.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={6}
                    className="text-center py-8 text-gray-500"
                  >
                    Keine Abwesenheiten im gewählten Zeitraum.
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell>
                      {r.isCalendarEntry ? (
                        <span className="text-xs text-gray-400 flex items-center gap-1">
                          <CalendarOff className="w-3.5 h-3.5" />
                          Standardkalender
                        </span>
                      ) : (
                        <div className="flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-blue-600 hover:text-blue-700 hover:bg-blue-50"
                            onClick={() => {
                              if (r.absence) {
                                // If the absence is not "Eingereicht", editing it
                                // will reset the status — confirm first.
                                if (r.absence.status !== "Eingereicht") {
                                  setEditConfirmTarget(r.absence);
                                } else {
                                  setEditingAbsence(r.absence);
                                  onShowFormChange(true);
                                }
                              }
                            }}
                            disabled={showForm}
                            aria-label="Bearbeiten"
                          >
                            <Pencil className="w-4 h-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-red-600 hover:text-red-700 hover:bg-red-50"
                            onClick={() =>
                              r.absence && setDeleteTarget(r.absence)
                            }
                            disabled={showForm}
                            aria-label="Löschen"
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="font-medium">
                      {formatZeitraum(r.start_date, r.end_date)}
                    </TableCell>
                    <TableCell className="text-center tabular-nums">
                      {r.days}
                    </TableCell>
                    <TableCell>{r.absence_type}</TableCell>
                    <TableCell className="text-gray-700">
                      {r.description || "—"}
                    </TableCell>
                    <TableCell>
                      <Badge
                        className={`${absenceStatusColor(r.status)} border`}
                      >
                        {r.status}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))
              )}
              </TableBody>
            </Table>
          </StickyTableContainer>
        </CardContent>
      </Card>

      <div>
        <Button
          onClick={onNewClick}
          disabled={showForm || !canManageAbsences}
          className="w-full mb-3 bg-blue-600 hover:bg-blue-700 disabled:opacity-50"
        >
          Neue Abwesenheit planen
        </Button>
        <Card className="glass-effect">
          <CardHeader>
            <CardTitle>Kalenderansicht</CardTitle>
          </CardHeader>
          <CardContent>
            <AbsenceCalendarView items={calendarItems} cutoffDate={cutoffDate} />
          </CardContent>
        </Card>
      </div>
      </div>

      <ConfirmDeleteDialog
        open={!!deleteTarget}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        onConfirm={handleDelete}
        title="Abwesenheit löschen?"
        description={
          deleteTarget
            ? `Möchten Sie die Abwesenheit "${formatZeitraum(
                deleteTarget.start_date,
                deleteTarget.end_date,
              )}" wirklich löschen?`
            : ""
        }
      />

      <ConfirmDeleteDialog
        open={!!editConfirmTarget}
        onOpenChange={(open) => {
          if (!open) setEditConfirmTarget(null);
        }}
        variant="warning"
        confirmText="Bearbeiten"
        title="Status wird zurückgesetzt"
        description={
          editConfirmTarget
            ? `Diese Abwesenheit hat den Status "${editConfirmTarget.status}". Wenn Sie sie bearbeiten, wird der Status wieder auf "Eingereicht" zurückgesetzt und muss erneut genehmigt werden. Möchten Sie fortfahren?`
            : ""
        }
        onConfirm={() => {
          if (editConfirmTarget) {
            setEditingAbsence(editConfirmTarget);
            setEditConfirmTarget(null);
            onShowFormChange(true);
          }
        }}
      />
    </div>
  );
}
