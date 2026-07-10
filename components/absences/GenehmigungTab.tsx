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
import { Label } from "@/components/ui/label";
import { Check, X, ArrowUpDown, ArrowUp, ArrowDown } from "lucide-react";
import { format } from "date-fns";
import { de } from "date-fns/locale";
import { toast } from "sonner";
import { fetchAPI } from "@/lib/api";
import { AbsenceDTOArraySchema } from "@/lib/types";
import { MitarbeiterSelect } from "@/components/absences/MitarbeiterSelect";
import {
  StickyTableContainer,
  stickyHeaderClass,
} from "@/components/absences/StickyTableContainer";
import {
  MONTH_OPTIONS,
  ABSENCE_STATUSES,
  buildYearOptions,
  absenceStatusColor,
  absenceDays,
} from "@/components/absences/absence-constants";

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
}

type SortKey = "zeitraum" | "tage" | "user" | "bemerkung" | "status";
type SortDir = "asc" | "desc";

interface GenehmigungTabProps {
  currentUser: User;
}

const YEAR_OPTIONS = buildYearOptions();

export default function GenehmigungTab({ currentUser }: GenehmigungTabProps) {
  const currentYear = String(new Date().getFullYear());
  const [yearFilter, setYearFilter] = useState<string>(currentYear);
  const [monthFilter, setMonthFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [employeeFilter, setEmployeeFilter] = useState<{
    id: string;
    fullName: string;
  } | null>(null);

  const [absences, setAbsences] = useState<Absence[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [sortKey, setSortKey] = useState<SortKey>("zeitraum");
  const [sortDir, setSortDir] = useState<SortDir>("asc");

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams();
      params.set("year", yearFilter);
      if (monthFilter !== "all") params.set("month", monthFilter);
      if (statusFilter !== "all") params.set("status", statusFilter);
      if (employeeFilter?.id) params.set("user_id", employeeFilter.id);

      const data = await fetchAPI(
        `/api/absences?${params.toString()}`,
        AbsenceDTOArraySchema,
      );
      setAbsences(data);
    } catch (error) {
      console.error("Fehler beim Laden:", error);
      toast.error("Fehler beim Laden der Genehmigungen");
    } finally {
      setIsLoading(false);
    }
  }, [yearFilter, monthFilter, statusFilter, employeeFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const updateStatus = async (a: Absence, status: "Genehmigt" | "Abgelehnt") => {
    if (!a.id) return;
    try {
      const res = await fetch(`/api/absences?id=${a.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status,
          approved_by: currentUser.full_name,
          approved_date: new Date().toISOString(),
        }),
      });
      if (!res.ok) throw new Error("Update fehlgeschlagen");
      toast.success(
        status === "Genehmigt" ? "Antrag genehmigt" : "Antrag abgelehnt",
      );
      loadData();
    } catch (error) {
      console.error(error);
      toast.error("Fehler beim Aktualisieren");
    }
  };

  const sorted = useMemo(() => {
    const arr = [...absences];
    arr.sort((a, b) => {
      let cmp = 0;
      if (sortKey === "user") cmp = a.user_name.localeCompare(b.user_name);
      else if (sortKey === "zeitraum")
        cmp = a.start_date.localeCompare(b.start_date);
      else if (sortKey === "tage")
        cmp =
          absenceDays(a.start_date, a.end_date, a.absence_percentage) -
          absenceDays(b.start_date, b.end_date, b.absence_percentage);
      else if (sortKey === "bemerkung")
        cmp = (a.description ?? "").localeCompare(b.description ?? "");
      else if (sortKey === "status") cmp = a.status.localeCompare(b.status);
      return sortDir === "asc" ? cmp : -cmp;
    });
    return arr;
  }, [absences, sortKey, sortDir]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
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

  const formatZeitraum = (a: Absence): string => {
    const start = format(new Date(a.start_date), "dd.MM.yyyy", { locale: de });
    if (a.start_date === a.end_date) return start;
    const end = format(new Date(a.end_date), "dd.MM.yyyy", { locale: de });
    return `${start} - ${end}`;
  };

  return (
    <div className="space-y-6">
      {/* Filters */}
      <Card className="glass-effect">
        <CardContent className="pt-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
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
              <Label>Mitarbeiter</Label>
              <MitarbeiterSelect
                value={employeeFilter?.id ?? null}
                onChange={(sel) => setEmployeeFilter(sel)}
                placeholder="Alle Mitarbeiter"
              />
            </div>
            <div className="space-y-2">
              <Label>Status</Label>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Alle Status</SelectItem>
                  {ABSENCE_STATUSES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card className="glass-effect">
        <CardHeader>
          <CardTitle>Abwesenheiten in meinem Projekt</CardTitle>
        </CardHeader>
        <CardContent>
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
                    onClick={() => toggleSort("user")}
                  >
                    Mitarbeiter {sortIcon("user")}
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
                ) : sorted.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={6}
                      className="text-center py-8 text-gray-500"
                    >
                      Keine Abwesenheiten im gewählten Zeitraum.
                    </TableCell>
                  </TableRow>
                ) : (
                  sorted.map((a) => (
                    <TableRow key={a.id}>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-green-600 hover:text-green-700 hover:bg-green-50 disabled:opacity-40"
                            onClick={() => updateStatus(a, "Genehmigt")}
                            disabled={a.status === "Genehmigt"}
                            aria-label="Genehmigen"
                          >
                            <Check className="w-4 h-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-red-600 hover:text-red-700 hover:bg-red-50 disabled:opacity-40"
                            onClick={() => updateStatus(a, "Abgelehnt")}
                            disabled={a.status === "Abgelehnt"}
                            aria-label="Ablehnen"
                          >
                            <X className="w-4 h-4" />
                          </Button>
                        </div>
                      </TableCell>
                      <TableCell className="font-medium">
                        {formatZeitraum(a)}
                      </TableCell>
                      <TableCell className="text-center tabular-nums">
                        {absenceDays(
                          a.start_date,
                          a.end_date,
                          a.absence_percentage,
                        )}
                      </TableCell>
                      <TableCell>{a.user_name}</TableCell>
                      <TableCell className="text-gray-700">
                        {a.description || "—"}
                      </TableCell>
                      <TableCell>
                        <Badge
                          className={`${absenceStatusColor(a.status)} border`}
                        >
                          {a.status}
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
    </div>
  );
}
