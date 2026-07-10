"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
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
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Pencil,
  Trash2,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Save,
} from "lucide-react";
import { format } from "date-fns";
import { de } from "date-fns/locale";
import { toast } from "sonner";
import { fetchAPI } from "@/lib/api";
import {
  StandardCalendarEntryDTOArraySchema,
  StandardCalendarEntryDTOSchema,
  AbsenceSettingsDTOSchema,
  type StandardCalendarEntryDTO,
} from "@/lib/types";
import StandardCalendarForm, {
  type StandardCalendarFormData,
} from "@/components/absences/StandardCalendarForm";
import StandardCalendarView from "@/components/absences/StandardCalendarView";
import AbsenceDashboard from "@/components/absences/AbsenceDashboard";
import { absenceDays } from "@/components/absences/absence-constants";
import {
  StickyTableContainer,
  stickyHeaderClass,
} from "@/components/absences/StickyTableContainer";
import { ConfirmDeleteDialog } from "@/components/ui/confirm-delete-dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { AbsenceDTOArraySchema, type AbsenceDTO } from "@/lib/types";

type SortKey = "zeitraum" | "tage" | "typ" | "bemerkung";
type SortDir = "asc" | "desc";

interface StandardCalendarTabProps {
  showForm: boolean;
  onShowFormChange: (show: boolean) => void;
  /** Opens the "Neue Abwesenheit planen" form. */
  onNewClick: () => void;
}

const MONTH_LABELS = [
  "Januar",
  "Februar",
  "März",
  "April",
  "Mai",
  "Juni",
  "Juli",
  "August",
  "September",
  "Oktober",
  "November",
  "Dezember",
];

export default function StandardCalendarTab({
  showForm,
  onShowFormChange,
  onNewClick,
}: StandardCalendarTabProps) {
  const currentYear = new Date().getFullYear();
  const [yearFilter, setYearFilter] = useState<string>(String(currentYear));
  const [monthFilter, setMonthFilter] = useState<string>("all");
  const [typeFilter, setTypeFilter] = useState<string>("all");

  const [entries, setEntries] = useState<StandardCalendarEntryDTO[]>([]);
  const [allEntries, setAllEntries] = useState<StandardCalendarEntryDTO[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [editingEntry, setEditingEntry] =
    useState<StandardCalendarEntryDTO | null>(null);
  const [deleteTarget, setDeleteTarget] =
    useState<StandardCalendarEntryDTO | null>(null);

  const [sortKey, setSortKey] = useState<SortKey>("zeitraum");
  const [sortDir, setSortDir] = useState<SortDir>("asc");

  // Grenztag (cutoff date) — limits how far absences may be booked in
  // "Meine Abwesenheiten".
  const [cutoffDate, setCutoffDate] = useState<string | null>(null);
  const [cutoffDraft, setCutoffDraft] = useState<string>("");
  const [isSavingCutoff, setIsSavingCutoff] = useState<boolean>(false);

  // All absences (across users) for the overview dashboard.
  const [absences, setAbsences] = useState<AbsenceDTO[]>([]);
  const [isAbsencesLoading, setIsAbsencesLoading] = useState<boolean>(true);

  const loadAbsences = useCallback(async () => {
    setIsAbsencesLoading(true);
    try {
      const data = await fetchAPI(
        "/api/absences",
        AbsenceDTOArraySchema
      );
      setAbsences(data);
    } catch (error) {
      console.error("Fehler beim Laden der Abwesenheiten:", error);
    } finally {
      setIsAbsencesLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAbsences();
  }, [loadAbsences]);

  const loadCutoff = useCallback(async () => {
    try {
      const settings = await fetchAPI(
        "/api/absence-settings",
        AbsenceSettingsDTOSchema
      );
      setCutoffDate(settings.cutoff_date);
      setCutoffDraft(settings.cutoff_date ?? "");
    } catch (error) {
      console.error("Fehler beim Laden des Grenztags:", error);
    }
  }, []);

  useEffect(() => {
    loadCutoff();
  }, [loadCutoff]);

  const saveCutoff = useCallback(
    async (value: string | null) => {
      setIsSavingCutoff(true);
      try {
        const settings = await fetchAPI(
          "/api/absence-settings",
          AbsenceSettingsDTOSchema,
          {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ cutoff_date: value }),
          }
        );
        setCutoffDate(settings.cutoff_date);
        setCutoffDraft(settings.cutoff_date ?? "");
        toast.success(value ? "Grenztag gespeichert" : "Grenztag entfernt");
      } catch (error) {
        console.error("Fehler beim Speichern des Grenztags:", error);
        toast.error(
          error instanceof Error ? error.message : "Fehler beim Speichern"
        );
      } finally {
        setIsSavingCutoff(false);
      }
    },
    []
  );

  const loadEntries = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams();
      params.set("year", yearFilter);
      if (monthFilter !== "all") params.set("month", monthFilter);
      if (typeFilter !== "all") params.set("entry_type", typeFilter);

      const data = await fetchAPI(
        `/api/standard-calendar?${params.toString()}`,
        StandardCalendarEntryDTOArraySchema
      );
      setEntries(data);

      // Also load all entries for the calendar view
      const allParams = new URLSearchParams();
      allParams.set("year", yearFilter);
      const allData = await fetchAPI(
        `/api/standard-calendar?${allParams.toString()}`,
        StandardCalendarEntryDTOArraySchema
      );
      setAllEntries(allData);
    } catch (error) {
      console.error("Fehler beim Laden des Standardkalenders:", error);
      toast.error("Fehler beim Laden des Standardkalenders");
    } finally {
      setIsLoading(false);
    }
  }, [yearFilter, monthFilter, typeFilter]);

  useEffect(() => {
    loadEntries();
  }, [loadEntries]);

  const yearOptions = useMemo(() => {
    const years: number[] = [];
    for (let y = currentYear - 3; y <= currentYear + 10; y++) years.push(y);
    return years;
  }, [currentYear]);

  const sortedEntries = useMemo(() => {
    const arr = [...entries];
    arr.sort((a, b) => {
      let cmp = 0;
      if (sortKey === "zeitraum") {
        cmp = a.start_date.localeCompare(b.start_date);
        if (cmp === 0) cmp = a.end_date.localeCompare(b.end_date);
      } else if (sortKey === "tage") {
        cmp =
          absenceDays(a.start_date, a.end_date) -
          absenceDays(b.start_date, b.end_date);
      } else if (sortKey === "typ") {
        cmp = a.entry_type.localeCompare(b.entry_type);
      } else if (sortKey === "bemerkung") {
        cmp = (a.description ?? "").localeCompare(b.description ?? "");
      }
      return sortDir === "asc" ? cmp : -cmp;
    });
    return arr;
  }, [entries, sortKey, sortDir]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("asc");
    }
  };

  const sortIcon = (key: SortKey) => {
    if (sortKey !== key) {
      return <ArrowUpDown className="w-3.5 h-3.5 inline ml-1 text-gray-400" />;
    }
    return sortDir === "asc" ? (
      <ArrowUp className="w-3.5 h-3.5 inline ml-1 text-gray-700" />
    ) : (
      <ArrowDown className="w-3.5 h-3.5 inline ml-1 text-gray-700" />
    );
  };

  const formatZeitraum = (e: StandardCalendarEntryDTO): string => {
    const start = format(new Date(e.start_date), "dd.MM.yyyy", { locale: de });
    if (e.start_date === e.end_date) return start;
    const end = format(new Date(e.end_date), "dd.MM.yyyy", { locale: de });
    return `${start} - ${end}`;
  };

  const handleSubmit = async (data: StandardCalendarFormData) => {
    try {
      const payload = {
        start_date: data.start_date,
        end_date: data.end_date,
        entry_type: data.entry_type,
        description: data.description?.trim() || null,
      };

      if (editingEntry?.id) {
        await fetchAPI(
          `/api/standard-calendar?id=${editingEntry.id}`,
          StandardCalendarEntryDTOSchema,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          }
        );
        toast.success("Eintrag aktualisiert");
      } else {
        await fetchAPI(`/api/standard-calendar`, StandardCalendarEntryDTOSchema, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        toast.success("Eintrag erstellt");
      }

      onShowFormChange(false);
      setEditingEntry(null);
      loadEntries();
    } catch (error) {
      console.error("Fehler beim Speichern:", error);
      toast.error(
        error instanceof Error ? error.message : "Fehler beim Speichern"
      );
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget?.id) return;
    try {
      const res = await fetch(
        `/api/standard-calendar?id=${deleteTarget.id}`,
        { method: "DELETE" }
      );
      if (!res.ok) throw new Error("Löschen fehlgeschlagen");
      toast.success("Eintrag gelöscht");
      setDeleteTarget(null);
      loadEntries();
    } catch (error) {
      console.error(error);
      toast.error("Fehler beim Löschen");
    }
  };

  const startEdit = (entry: StandardCalendarEntryDTO) => {
    setEditingEntry(entry);
    onShowFormChange(true);
  };

  const cancelForm = () => {
    onShowFormChange(false);
    setEditingEntry(null);
  };

  return (
    <div className="space-y-6">
      {showForm && (
        <Card className="glass-effect">
          <CardHeader>
            <CardTitle>
              {editingEntry
                ? "Standardkalendereintrag bearbeiten"
                : "Neuen Standardkalendereintrag planen"}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <StandardCalendarForm
              entry={editingEntry}
              onSubmit={handleSubmit}
              onCancel={cancelForm}
            />
          </CardContent>
        </Card>
      )}

      {/* Filter */}
      <Card className="glass-effect">
        <CardContent className="pt-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-2">
              <Label>Jahr</Label>
              <Select value={yearFilter} onValueChange={setYearFilter}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {yearOptions.map((y) => (
                    <SelectItem key={y} value={String(y)}>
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
                  <SelectItem value="all">Ganzes Jahr</SelectItem>
                  {MONTH_LABELS.map((label, idx) => (
                    <SelectItem key={idx} value={String(idx + 1)}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Typ</Label>
              <Select value={typeFilter} onValueChange={setTypeFilter}>
                <SelectTrigger>
                  <SelectValue placeholder="Feiertag vs. Abwesenheit" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Alle</SelectItem>
                  <SelectItem value="Feiertag">Feiertag</SelectItem>
                  <SelectItem value="Abwesenheit">Abwesenheit</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Grenztag (cutoff date) + Übersichts-Dashboard */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-stretch">
        <Card className="glass-effect xl:col-span-2">
          <CardHeader>
            <CardTitle>Grenztag</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-gray-600 mb-4">
              Bis zu diesem Tag dürfen unter „Meine Abwesenheiten“
              Abwesenheiten gebucht werden. Alle Tage nach dem Grenztag sind
              dort gesperrt. Ohne Grenztag gibt es keine Begrenzung. Änderungen
              werden erst durch Klick auf „Speichern“ übernommen.
            </p>
            <div className="space-y-2 max-w-xs">
              <div className="flex items-end gap-2">
                <Input
                  id="cutoff-date"
                  type="date"
                  value={cutoffDraft}
                  disabled={isSavingCutoff}
                  onChange={(e) => {
                    setCutoffDraft(e.target.value);
                  }}
                />
                <Button
                  type="button"
                  onClick={() => saveCutoff(cutoffDraft || null)}
                  disabled={
                    isSavingCutoff ||
                    cutoffDraft === (cutoffDate ?? "")
                  }
                >
                  <Save className="h-4 w-4 mr-2" />
                  Speichern
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        <AbsenceDashboard
          absences={absences}
          isLoading={isAbsencesLoading}
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Tabelle */}
        <Card className="glass-effect xl:col-span-2">
          <CardHeader>
            <CardTitle>Standardkalender</CardTitle>
          </CardHeader>
          <CardContent>
            <StickyTableContainer>
              <Table wrapperClassName="overflow-visible">
                <TableHeader className={stickyHeaderClass}>
                  <TableRow>
                    <TableHead className="font-semibold w-32">
                      Aktionen
                    </TableHead>
                    <TableHead
                      className="font-semibold cursor-pointer select-none"
                      onClick={() => toggleSort("zeitraum")}
                    >
                      Zeitraum {sortIcon("zeitraum")}
                    </TableHead>
                    <TableHead
                      className="font-semibold cursor-pointer select-none text-center"
                      onClick={() => toggleSort("tage")}
                    >
                      Tage {sortIcon("tage")}
                    </TableHead>
                    <TableHead
                      className="font-semibold cursor-pointer select-none"
                      onClick={() => toggleSort("typ")}
                    >
                      Typ {sortIcon("typ")}
                    </TableHead>
                    <TableHead
                      className="font-semibold cursor-pointer select-none"
                      onClick={() => toggleSort("bemerkung")}
                    >
                      Bemerkung {sortIcon("bemerkung")}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isLoading ? (
                    Array.from({ length: 4 }).map((_, i) => (
                      <TableRow key={i}>
                        <TableCell colSpan={5}>
                          <Skeleton className="h-8 w-full" />
                        </TableCell>
                      </TableRow>
                    ))
                  ) : sortedEntries.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center py-8 text-gray-500">
                        Keine Einträge für die ausgewählten Filter.
                      </TableCell>
                    </TableRow>
                  ) : (
                    sortedEntries.map((entry) => (
                      <TableRow key={entry.id}>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-blue-600 hover:text-blue-700 hover:bg-blue-50"
                              onClick={() => startEdit(entry)}
                              disabled={showForm}
                              aria-label="Bearbeiten"
                            >
                              <Pencil className="w-4 h-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-red-600 hover:text-red-700 hover:bg-red-50"
                              onClick={() => setDeleteTarget(entry)}
                              disabled={showForm}
                              aria-label="Löschen"
                            >
                              <Trash2 className="w-4 h-4" />
                            </Button>
                          </div>
                        </TableCell>
                        <TableCell className="font-medium">
                          {formatZeitraum(entry)}
                        </TableCell>
                        <TableCell className="text-center tabular-nums">
                          {absenceDays(entry.start_date, entry.end_date)}
                        </TableCell>
                        <TableCell>
                          <span
                            className={cn(
                              "inline-flex items-center px-2 py-0.5 rounded text-xs font-medium",
                              entry.entry_type === "Feiertag"
                                ? "bg-red-100 text-red-800"
                                : "bg-blue-100 text-blue-800"
                            )}
                          >
                            {entry.entry_type}
                          </span>
                        </TableCell>
                        <TableCell className="text-gray-700">
                          {entry.description || "—"}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </StickyTableContainer>
          </CardContent>
        </Card>

        {/* Kalenderansicht */}
        <div>
          <Button
            onClick={onNewClick}
            disabled={showForm}
            className="w-full mb-3 bg-blue-600 hover:bg-blue-700 disabled:opacity-50"
          >
            Neue Abwesenheit planen
          </Button>
          <Card className="glass-effect">
            <CardHeader>
              <CardTitle>Kalenderansicht</CardTitle>
            </CardHeader>
            <CardContent>
              <StandardCalendarView
                entries={allEntries}
                onDayClick={(date) => {
                  if (showForm) return;
                  const iso = format(date, "yyyy-MM-dd");
                  setEditingEntry({
                    start_date: iso,
                    end_date: iso,
                    entry_type: "Feiertag",
                    description: "",
                  });
                  onShowFormChange(true);
                }}
              />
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
        title="Eintrag löschen?"
        description={
          deleteTarget
            ? `Möchten Sie den Eintrag "${
                deleteTarget.description || formatZeitraum(deleteTarget)
              }" wirklich löschen?`
            : ""
        }
      />
    </div>
  );
}
