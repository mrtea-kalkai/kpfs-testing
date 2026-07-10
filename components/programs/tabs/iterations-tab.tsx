"use client";

import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { fetchAPI, mutateAPI } from "@/lib/api";
import {
  ProgramIncrementDTO,
  SprintDTO,
  ProgramDTO,
  ProgramIncrementDTOArraySchema,
  SprintDTOArraySchema,
  SprintDTOSchema,
  DeleteResponseDTOSchema,
} from "@/lib/types";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Plus,
  Edit,
  Trash2,
  Calendar,
  Save,
  X,
  Clock,
  AlertTriangle,
  Search,
  ArrowUp,
  ArrowDown,
  ArrowUpDown,
} from "lucide-react";
import { toast } from "sonner";
import { format } from "date-fns";
import { de } from "date-fns/locale";
import { z } from "zod";
import PIForm from "@/components/programs/pi-form";
import { useConfirmDelete } from "@/components/ui/confirm-delete-dialog";
import { cn } from "@/lib/utils";

interface IterationsTabProps {
  programId: string;
}

interface PIWithProgram extends ProgramIncrementDTO {
  program?: { id: string; name: string };
}

interface SprintWithPI extends SprintDTO {
  program_increment?: ProgramIncrementDTO;
}

type StatusKey = "laufend" | "zukuenftig" | "abgeschlossen";

type StatusInfo = {
  key: StatusKey;
  text: string;
  color: string;
};

type SortDirection = "asc" | "desc" | null;

interface SortConfig {
  column: string | null;
  direction: SortDirection;
}

const ITEMS_PER_BATCH = 30;

// =============== Helpers ===============

const getStatus = (startDate: string, endDate: string): StatusInfo => {
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const start = new Date(startDate);
  start.setHours(0, 0, 0, 0);
  const end = new Date(endDate);
  end.setHours(0, 0, 0, 0);

  if (now < start) {
    return { key: "zukuenftig", text: "Zukünftig", color: "bg-blue-100 text-blue-800" };
  }
  if (now > end) {
    return { key: "abgeschlossen", text: "Abgeschlossen", color: "bg-gray-100 text-gray-800" };
  }
  return { key: "laufend", text: "Laufend", color: "bg-green-100 text-green-800" };
};

const calculateDurationDays = (startDate: string, endDate: string): number => {
  const start = new Date(startDate);
  const end = new Date(endDate);
  start.setHours(0, 0, 0, 0);
  end.setHours(0, 0, 0, 0);
  // Inclusive day count: both the start and end date count as full days.
  return (
    Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1
  );
};

const canDelete = (startDate: string): boolean => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const start = new Date(startDate);
  start.setHours(0, 0, 0, 0);
  return start > today;
};

const isPastOrRunning = (startDate: string): boolean => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const start = new Date(startDate);
  start.setHours(0, 0, 0, 0);
  return start <= today;
};

const rangesOverlap = (
  aStart: string,
  aEnd: string,
  bStart: string,
  bEnd: string
): boolean => {
  const as = new Date(aStart).getTime();
  const ae = new Date(aEnd).getTime();
  const bs = new Date(bStart).getTime();
  const be = new Date(bEnd).getTime();
  return !(ae < bs || be < as);
};

const formatDateForInput = (dateString: string | null | undefined): string => {
  if (!dateString) return "";
  return dateString.split("T")[0];
};

function SortableHead({
  column,
  children,
  sortConfig,
  onSort,
  className = "",
}: {
  column: string;
  children: React.ReactNode;
  sortConfig: SortConfig;
  onSort: (column: string) => void;
  className?: string;
}) {
  const isActive = sortConfig.column === column;
  const isAsc = isActive && sortConfig.direction === "asc";
  const isDesc = isActive && sortConfig.direction === "desc";
  return (
    <TableHead
      className={cn(
        "bg-slate-100 whitespace-nowrap cursor-pointer hover:bg-slate-200 transition-colors select-none sticky top-0 z-10",
        className
      )}
      onClick={() => onSort(column)}
    >
      <div className="flex items-center gap-1">
        {children}
        <span className="ml-auto">
          {!isActive && <ArrowUpDown className="w-3 h-3 text-gray-400" />}
          {isAsc && <ArrowUp className="w-3 h-3 text-blue-600" />}
          {isDesc && <ArrowDown className="w-3 h-3 text-blue-600" />}
        </span>
      </div>
    </TableHead>
  );
}

/**
 * Scrollable table with a sticky header (analog zu Ist-Daten).
 *
 * Ein einzelner Scroll-Container mit overflow-auto + max-height.
 * Innerhalb dieses Containers ist <thead> sticky top:0.
 *
 * Der Infinite-Scroll-Sentinel wird als <div> via `footer` INNERHALB des
 * Scroll-Containers gerendert. Über `scrollContainerRef` kann der
 * Container von aussen als IntersectionObserver-Root verwendet werden,
 * damit Infinite Scroll auch beim Tab-Wechsel zuverlässig anschlägt.
 */
function StickyScrollTable({
  headerContent,
  children,
  footer,
  minWidth = 900,
  scrollContainerRef,
}: {
  headerContent: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  minWidth?: number;
  scrollContainerRef?: React.Ref<HTMLDivElement>;
}) {
  return (
    <div className="rounded-md bg-white">
      <div
        ref={scrollContainerRef}
        className="overflow-auto border border-gray-200 rounded-md"
        style={{ maxHeight: "calc(100vh - 340px)" }}
      >
        <table
          className="w-full caption-bottom text-sm"
          style={{ minWidth }}
        >
          <thead className="[&_tr]:border-b sticky top-0 z-10 bg-white shadow-[0_2px_6px_-1px_rgba(0,0,0,0.12)]">
            {headerContent}
          </thead>
          <tbody className="[&_tr:last-child]:border-0">{children}</tbody>
        </table>
        {footer}
      </div>
    </div>
  );
}

export default function IterationsTab({ programId }: IterationsTabProps) {
  const { confirm: confirmDelete, dialog: deleteDialog } = useConfirmDelete();
  const { confirm: showInfoDialog, dialog: infoDialog } = useConfirmDelete();
  const [programIncrements, setProgramIncrements] = useState<PIWithProgram[]>([]);
  const [sprints, setSprints] = useState<SprintWithPI[]>([]);
  const [program, setProgram] = useState<ProgramDTO | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [showPIForm, setShowPIForm] = useState(false);
  const [showSprintForm, setShowSprintForm] = useState(false);
  const [editingPI, setEditingPI] = useState<ProgramIncrementDTO | null>(null);
  const [editingSprint, setEditingSprint] = useState<SprintWithPI | null>(null);

  const [pastEditWarning, setPastEditWarning] = useState<{
    open: boolean;
    type: "pi" | "sprint";
    item: ProgramIncrementDTO | SprintWithPI | null;
  }>({ open: false, type: "pi", item: null });

  const [sprintName, setSprintName] = useState("");
  const [sprintPIId, setSprintPIId] = useState("");
  const [sprintStartDate, setSprintStartDate] = useState("");
  const [sprintEndDate, setSprintEndDate] = useState("");

  const [statusFilters, setStatusFilters] = useState<Set<StatusKey>>(
    new Set(["laufend", "zukuenftig"])
  );
  const [filterStart, setFilterStart] = useState<string>("");
  const [filterEnd, setFilterEnd] = useState<string>("");
  const [piSearch, setPiSearch] = useState("");
  const [sprintSearch, setSprintSearch] = useState("");

  const [piSortConfig, setPiSortConfig] = useState<SortConfig>({
    column: null,
    direction: null,
  });
  const [sprintSortConfig, setSprintSortConfig] = useState<SortConfig>({
    column: null,
    direction: null,
  });

  const [piDisplayCount, setPiDisplayCount] = useState(ITEMS_PER_BATCH);
  const [sprintDisplayCount, setSprintDisplayCount] = useState(ITEMS_PER_BATCH);

  const [activeTab, setActiveTab] = useState<"pis" | "sprints">("pis");

  const piSentinelRef = useRef<HTMLDivElement | null>(null);
  const sprintSentinelRef = useRef<HTMLDivElement | null>(null);
  const piScrollContainerRef = useRef<HTMLDivElement | null>(null);
  const sprintScrollContainerRef = useRef<HTMLDivElement | null>(null);

  // Trigger zum Neu-Registrieren der IntersectionObserver, falls Refs
  // nach Tab-Wechsel/Remount neu gesetzt werden.
  const [piObserverTick, setPiObserverTick] = useState(0);
  const [sprintObserverTick, setSprintObserverTick] = useState(0);

  const setPiSentinelRef = useCallback((node: HTMLDivElement | null) => {
    piSentinelRef.current = node;
    if (node) setPiObserverTick((t) => t + 1);
  }, []);
  const setSprintSentinelRef = useCallback((node: HTMLDivElement | null) => {
    sprintSentinelRef.current = node;
    if (node) setSprintObserverTick((t) => t + 1);
  }, []);
  const setPiScrollContainerRef = useCallback((node: HTMLDivElement | null) => {
    piScrollContainerRef.current = node;
    if (node) setPiObserverTick((t) => t + 1);
  }, []);
  const setSprintScrollContainerRef = useCallback(
    (node: HTMLDivElement | null) => {
      sprintScrollContainerRef.current = node;
      if (node) setSprintObserverTick((t) => t + 1);
    },
    []
  );

  // Race-condition-safe loading: nur das Ergebnis des letzten Requests wird angewendet.
  const loadRequestIdRef = useRef(0);

  const loadData = useCallback(async () => {
    const requestId = ++loadRequestIdRef.current;
    setIsLoading(true);
    try {
      const programData = await fetchAPI<ProgramDTO>(
        `/api/programs/${programId}`,
        z.any()
      );
      if (requestId !== loadRequestIdRef.current) return;
      setProgram(programData);

      setFilterStart((prev) =>
        prev || formatDateForInput(programData.start_date) || ""
      );
      setFilterEnd((prev) =>
        prev || formatDateForInput(programData.end_date) || ""
      );

      const pisData = await fetchAPI<ProgramIncrementDTO[]>(
        `/api/program-increments?program_id=${programId}`,
        ProgramIncrementDTOArraySchema
      );
      if (requestId !== loadRequestIdRef.current) return;

      setProgramIncrements(pisData);

      const piIds = pisData
        .map((pi) => pi.id)
        .filter((id): id is string => !!id);

      if (piIds.length > 0) {
        const allSprints = await fetchAPI<SprintDTO[]>(
          `/api/sprints`,
          SprintDTOArraySchema
        );
        if (requestId !== loadRequestIdRef.current) return;

        const programSprints = allSprints.filter((sprint) =>
          piIds.includes(sprint.program_increment_id)
        );

        const enrichedSprints: SprintWithPI[] = programSprints.map((sprint) => ({
          ...sprint,
          program_increment: pisData.find(
            (pi) => pi.id === sprint.program_increment_id
          ),
        }));

        setSprints(enrichedSprints);
      } else {
        setSprints([]);
      }
    } catch (error) {
      if (requestId !== loadRequestIdRef.current) return;
      console.error("Fehler beim Laden der Daten:", error);
      toast.error("Fehler beim Laden der Iterationen");
    } finally {
      if (requestId === loadRequestIdRef.current) {
        setIsLoading(false);
      }
    }
  }, [programId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Beim Tab-Wechsel Daten unter Berücksichtigung der aktuellen Filter neu laden.
  // Wir benutzen eine Ref, um den initialen Mount-Render zu überspringen
  // (loadData wird dort bereits durch den useEffect oben ausgelöst).
  const isInitialTabMountRef = useRef(true);
  useEffect(() => {
    if (isInitialTabMountRef.current) {
      isInitialTabMountRef.current = false;
      return;
    }
    // Sichtbare Batch-Grössen für den frisch aktiven Tab zurücksetzen,
    // damit nach dem Reload wieder von vorne gescrollt werden kann.
    if (activeTab === "pis") {
      setPiDisplayCount(ITEMS_PER_BATCH);
    } else {
      setSprintDisplayCount(ITEMS_PER_BATCH);
    }
    loadData();
  }, [activeTab, loadData]);

  const piMetrics = useMemo(() => {
    const metrics = new Map<string, { sprintCount: number; gapDays: number }>();
    for (const pi of programIncrements) {
      if (!pi.id) continue;
      const piSprints = sprints
        .filter((s) => s.program_increment_id === pi.id)
        .slice()
        .sort(
          (a, b) =>
            new Date(a.start_date).getTime() - new Date(b.start_date).getTime()
        );
      const MS_PER_DAY = 1000 * 60 * 60 * 24;
      let gapDays = 0;

      if (piSprints.length > 0) {
        // Gap at the beginning of the PI:
        // days between the PI start date and the first sprint's start date.
        const piStart = new Date(pi.start_date);
        const firstSprintStart = new Date(piSprints[0].start_date);
        const startGap =
          (firstSprintStart.getTime() - piStart.getTime()) / MS_PER_DAY;
        if (startGap > 0) gapDays += Math.round(startGap);

        // Gaps between consecutive sprints within the PI.
        for (let i = 0; i < piSprints.length - 1; i++) {
          const endCurrent = new Date(piSprints[i].end_date);
          const startNext = new Date(piSprints[i + 1].start_date);
          const diff =
            (startNext.getTime() - endCurrent.getTime()) / MS_PER_DAY - 1;
          if (diff > 0) gapDays += diff;
        }

        // Gap at the end of the PI:
        // days between the last sprint's end date and the PI end date.
        const piEnd = new Date(pi.end_date);
        const lastSprintEnd = new Date(piSprints[piSprints.length - 1].end_date);
        const endGap =
          (piEnd.getTime() - lastSprintEnd.getTime()) / MS_PER_DAY;
        if (endGap > 0) gapDays += Math.round(endGap);
      }

      metrics.set(pi.id, { sprintCount: piSprints.length, gapDays });
    }
    return metrics;
  }, [programIncrements, sprints]);

  const isPIOutsideProgram = useCallback(
    (pi: ProgramIncrementDTO): boolean => {
      if (!program?.start_date || !program?.end_date) return false;
      const piStart = new Date(pi.start_date).getTime();
      const piEnd = new Date(pi.end_date).getTime();
      const progStart = new Date(program.start_date).getTime();
      const progEnd = new Date(program.end_date).getTime();
      return piStart < progStart || piEnd > progEnd;
    },
    [program]
  );

  const filteredPIs = useMemo(() => {
    let data = programIncrements.slice();

    if (statusFilters.size > 0) {
      data = data.filter((pi) => {
        const s = getStatus(pi.start_date, pi.end_date);
        return statusFilters.has(s.key);
      });
    }

    if (filterStart && filterEnd) {
      data = data.filter((pi) =>
        rangesOverlap(pi.start_date, pi.end_date, filterStart, filterEnd)
      );
    }

    const q = piSearch.trim().toLowerCase();
    if (q) {
      data = data.filter((pi) => {
        const metrics = pi.id
          ? piMetrics.get(pi.id) ?? { sprintCount: 0, gapDays: 0 }
          : { sprintCount: 0, gapDays: 0 };
        const duration = calculateDurationDays(pi.start_date, pi.end_date);
        const haystack = [
          pi.name,
          `${duration}`,
          `${duration} tage`,
          `${metrics.sprintCount}`,
          `${metrics.gapDays}`,
          `${metrics.gapDays} tage`,
        ]
          .join(" ")
          .toLowerCase();
        return haystack.includes(q);
      });
    }

    if (piSortConfig.column && piSortConfig.direction) {
      const dir = piSortConfig.direction === "asc" ? 1 : -1;
      data = data.slice().sort((a, b) => {
        let av: number | string = "";
        let bv: number | string = "";
        switch (piSortConfig.column) {
          case "name":
            av = a.name.toLowerCase();
            bv = b.name.toLowerCase();
            break;
          case "range":
            av = new Date(a.start_date).getTime();
            bv = new Date(b.start_date).getTime();
            break;
          case "duration":
            av = calculateDurationDays(a.start_date, a.end_date);
            bv = calculateDurationDays(b.start_date, b.end_date);
            break;
          case "sprints":
            av = a.id ? piMetrics.get(a.id)?.sprintCount ?? 0 : 0;
            bv = b.id ? piMetrics.get(b.id)?.sprintCount ?? 0 : 0;
            break;
          case "gaps":
            av = a.id ? piMetrics.get(a.id)?.gapDays ?? 0 : 0;
            bv = b.id ? piMetrics.get(b.id)?.gapDays ?? 0 : 0;
            break;
          case "status":
            av = getStatus(a.start_date, a.end_date).text;
            bv = getStatus(b.start_date, b.end_date).text;
            break;
          default:
            av = a.name.toLowerCase();
            bv = b.name.toLowerCase();
        }
        if (av < bv) return -1 * dir;
        if (av > bv) return 1 * dir;
        return 0;
      });
    }

    return data;
  }, [
    programIncrements,
    statusFilters,
    filterStart,
    filterEnd,
    piSearch,
    piSortConfig,
    piMetrics,
  ]);

  const filteredSprints = useMemo(() => {
    let data = sprints.slice();

    if (statusFilters.size > 0) {
      data = data.filter((s) => {
        const st = getStatus(s.start_date, s.end_date);
        return statusFilters.has(st.key);
      });
    }

    if (filterStart && filterEnd) {
      data = data.filter((s) =>
        rangesOverlap(s.start_date, s.end_date, filterStart, filterEnd)
      );
    }

    const q = sprintSearch.trim().toLowerCase();
    if (q) {
      data = data.filter((s) => {
        const duration = calculateDurationDays(s.start_date, s.end_date);
        const haystack = [
          s.name,
          s.program_increment?.name ?? "",
          `${duration}`,
          `${duration} tage`,
        ]
          .join(" ")
          .toLowerCase();
        return haystack.includes(q);
      });
    }

    if (sprintSortConfig.column && sprintSortConfig.direction) {
      const dir = sprintSortConfig.direction === "asc" ? 1 : -1;
      data = data.slice().sort((a, b) => {
        let av: number | string = "";
        let bv: number | string = "";
        switch (sprintSortConfig.column) {
          case "name":
            av = a.name.toLowerCase();
            bv = b.name.toLowerCase();
            break;
          case "pi":
            av = (a.program_increment?.name ?? "").toLowerCase();
            bv = (b.program_increment?.name ?? "").toLowerCase();
            break;
          case "range":
            av = new Date(a.start_date).getTime();
            bv = new Date(b.start_date).getTime();
            break;
          case "duration":
            av = calculateDurationDays(a.start_date, a.end_date);
            bv = calculateDurationDays(b.start_date, b.end_date);
            break;
          case "status":
            av = getStatus(a.start_date, a.end_date).text;
            bv = getStatus(b.start_date, b.end_date).text;
            break;
          default:
            av = a.name.toLowerCase();
            bv = b.name.toLowerCase();
        }
        if (av < bv) return -1 * dir;
        if (av > bv) return 1 * dir;
        return 0;
      });
    }

    return data;
  }, [
    sprints,
    statusFilters,
    filterStart,
    filterEnd,
    sprintSearch,
    sprintSortConfig,
  ]);

  useEffect(() => {
    setPiDisplayCount(ITEMS_PER_BATCH);
  }, [filteredPIs.length]);

  useEffect(() => {
    setSprintDisplayCount(ITEMS_PER_BATCH);
  }, [filteredSprints.length]);

  useEffect(() => {
    const sentinel = piSentinelRef.current;
    const root = piScrollContainerRef.current;
    if (!sentinel) return;
    if (piDisplayCount >= filteredPIs.length) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          setPiDisplayCount((prev) =>
            Math.min(prev + ITEMS_PER_BATCH, filteredPIs.length)
          );
        }
      },
      { root: root ?? null, rootMargin: "300px", threshold: 0 }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [piDisplayCount, filteredPIs.length, piObserverTick, activeTab]);

  useEffect(() => {
    const sentinel = sprintSentinelRef.current;
    const root = sprintScrollContainerRef.current;
    if (!sentinel) return;
    if (sprintDisplayCount >= filteredSprints.length) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          setSprintDisplayCount((prev) =>
            Math.min(prev + ITEMS_PER_BATCH, filteredSprints.length)
          );
        }
      },
      { root: root ?? null, rootMargin: "300px", threshold: 0 }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [
    sprintDisplayCount,
    filteredSprints.length,
    sprintObserverTick,
    activeTab,
  ]);

  const handlePISort = (column: string) => {
    setPiSortConfig((prev) => {
      if (prev.column !== column) return { column, direction: "asc" };
      if (prev.direction === "asc") return { column, direction: "desc" };
      return { column: null, direction: null };
    });
  };

  const handleSprintSort = (column: string) => {
    setSprintSortConfig((prev) => {
      if (prev.column !== column) return { column, direction: "asc" };
      if (prev.direction === "asc") return { column, direction: "desc" };
      return { column: null, direction: null };
    });
  };

  const toggleStatus = (key: StatusKey) => {
    setStatusFilters((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const openPIEdit = (pi: ProgramIncrementDTO) => {
    setEditingPI(pi);
    setShowPIForm(true);
  };

  const openSprintEdit = (sprint: SprintWithPI) => {
    setEditingSprint(sprint);
    setSprintName(sprint.name);
    setSprintPIId(sprint.program_increment_id);
    setSprintStartDate(formatDateForInput(sprint.start_date));
    setSprintEndDate(formatDateForInput(sprint.end_date));
    setShowSprintForm(true);
  };

  const handleEditPI = (pi: ProgramIncrementDTO) => {
    if (isPastOrRunning(pi.start_date)) {
      setPastEditWarning({ open: true, type: "pi", item: pi });
      return;
    }
    openPIEdit(pi);
  };

  const handleEditSprint = (sprint: SprintWithPI) => {
    if (isPastOrRunning(sprint.start_date)) {
      setPastEditWarning({ open: true, type: "sprint", item: sprint });
      return;
    }
    openSprintEdit(sprint);
  };

  const confirmPastEdit = () => {
    if (!pastEditWarning.item) {
      setPastEditWarning({ open: false, type: "pi", item: null });
      return;
    }
    if (pastEditWarning.type === "pi") {
      openPIEdit(pastEditWarning.item as ProgramIncrementDTO);
    } else {
      openSprintEdit(pastEditWarning.item as SprintWithPI);
    }
    setPastEditWarning({ open: false, type: "pi", item: null });
  };

  const cancelPastEdit = () => {
    setPastEditWarning({ open: false, type: "pi", item: null });
  };

  const handlePIFormSuccess = () => {
    setShowPIForm(false);
    setEditingPI(null);
    loadData();
  };

  const handlePIFormCancel = () => {
    setShowPIForm(false);
    setEditingPI(null);
  };

  const handleDeletePI = async (pi: PIWithProgram) => {
    if (!pi.id) return;
    if (!canDelete(pi.start_date)) {
      toast.error(
        "PI kann nicht gelöscht werden: bereits gestartet oder abgeschlossen"
      );
      return;
    }
    confirmDelete({
      itemName: pi.name,
      title: "Program Increment löschen?",
      variant: "danger",
      onConfirm: async () => {
        try {
          await mutateAPI(
            `/api/program-increments/${pi.id}`,
            "DELETE",
            DeleteResponseDTOSchema
          );
          toast.success("Program Increment gelöscht");
          loadData();
        } catch (error) {
          console.error("Fehler beim Löschen des PIs:", error);
          toast.error("Fehler beim Löschen des Program Increments");
        }
      },
    });
  };

  const handleCancelSprintForm = () => {
    setShowSprintForm(false);
    setEditingSprint(null);
    setSprintName("");
    setSprintPIId("");
    setSprintStartDate("");
    setSprintEndDate("");
  };

  const validateSprint = (
    data: SprintDTO,
    sprintId?: string
  ): string | null => {
    const pi = programIncrements.find(
      (p) => p.id === data.program_increment_id
    );
    if (!pi) return "Program Increment nicht gefunden";

    const sS = new Date(data.start_date).getTime();
    const sE = new Date(data.end_date).getTime();
    const piS = new Date(pi.start_date).getTime();
    const piE = new Date(pi.end_date).getTime();

    if (sS < piS || sE > piE) {
      return `Sprint muss innerhalb des PI-Zeitraums (${format(
        new Date(pi.start_date),
        "dd.MM.yyyy"
      )} - ${format(new Date(pi.end_date), "dd.MM.yyyy")}) liegen.`;
    }

    const other = sprints.filter(
      (s) =>
        s.program_increment_id === data.program_increment_id &&
        s.id !== sprintId
    );
    for (const o of other) {
      if (
        rangesOverlap(data.start_date, data.end_date, o.start_date, o.end_date)
      ) {
        return `Sprint überlappt mit "${o.name}" (${format(
          new Date(o.start_date),
          "dd.MM.yyyy"
        )} - ${format(new Date(o.end_date), "dd.MM.yyyy")}).`;
      }
    }

    return null;
  };

  const handleSubmitSprint = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!sprintName || !sprintPIId || !sprintStartDate || !sprintEndDate) {
      showInfoDialog({
        title: "Pflichtfelder fehlen",
        description: "Bitte fülle alle Pflichtfelder aus.",
        variant: "warning",
        confirmText: "Verstanden",
        hideCancel: true,
        onConfirm: () => {},
      });
      return;
    }

    if (new Date(sprintStartDate) > new Date(sprintEndDate)) {
      showInfoDialog({
        title: "Ungültiger Zeitraum",
        description: "Das Enddatum muss nach dem Startdatum liegen.",
        variant: "warning",
        confirmText: "Verstanden",
        hideCancel: true,
        onConfirm: () => {},
      });
      return;
    }

    const sprintData: SprintDTO = {
      name: sprintName,
      program_increment_id: sprintPIId,
      start_date: sprintStartDate,
      end_date: sprintEndDate,
    };

    const validationError = validateSprint(sprintData, editingSprint?.id);
    if (validationError) {
      showInfoDialog({
        title: "Sprint kann nicht gespeichert werden",
        description: validationError,
        variant: "warning",
        confirmText: "Verstanden",
        hideCancel: true,
        onConfirm: () => {},
      });
      return;
    }

    try {
      if (editingSprint?.id) {
        await mutateAPI(
          `/api/sprints/${editingSprint.id}`,
          "PATCH",
          SprintDTOSchema,
          sprintData
        );
        toast.success("Sprint aktualisiert");
      } else {
        await mutateAPI(`/api/sprints`, "POST", SprintDTOSchema, sprintData);
        toast.success("Sprint erstellt");
      }
      handleCancelSprintForm();
      loadData();
    } catch (error) {
      console.error("Fehler beim Speichern des Sprints:", error);
      toast.error(
        `Fehler beim ${
          editingSprint ? "Aktualisieren" : "Erstellen"
        } des Sprints`
      );
    }
  };

  const handleDeleteSprint = async (sprint: SprintWithPI) => {
    if (!sprint.id) return;

    if (!canDelete(sprint.start_date)) {
      showInfoDialog({
        title: "Sprint kann nicht gelöscht werden",
        description:
          "Dieser Sprint hat bereits begonnen oder ist abgeschlossen und kann daher nicht gelöscht werden.",
        variant: "warning",
        confirmText: "Verstanden",
        hideCancel: true,
        onConfirm: () => {},
      });
      return;
    }

    const sprintsInSamePI = sprints.filter(
      (s) => s.program_increment_id === sprint.program_increment_id
    );
    if (sprintsInSamePI.length <= 1) {
      const piName =
        sprint.program_increment?.name ?? "dieses Program Increment";
      confirmDelete({
        title: "Löschen nicht möglich",
        description: `Dieser Sprint kann nicht gelöscht werden, da ein Program Increment mindestens einen Sprint enthalten muss. "${piName}" würde sonst ohne Sprints verbleiben.`,
        variant: "danger",
        confirmText: "Verstanden",
        hideCancel: true,
        onConfirm: () => {},
      });
      return;
    }

    confirmDelete({
      itemName: sprint.name,
      title: "Sprint löschen?",
      variant: "danger",
      onConfirm: async () => {
        try {
          await mutateAPI(
            `/api/sprints/${sprint.id}`,
            "DELETE",
            DeleteResponseDTOSchema
          );
          toast.success("Sprint gelöscht");
          loadData();
        } catch (error) {
          console.error("Fehler beim Löschen des Sprints:", error);
          toast.error("Fehler beim Löschen des Sprints");
        }
      },
    });
  };

  const visiblePIs = filteredPIs.slice(0, piDisplayCount);
  const visibleSprints = filteredSprints.slice(0, sprintDisplayCount);

  const statusOptions: { key: StatusKey; label: string }[] = [
    { key: "laufend", label: "Laufend" },
    { key: "zukuenftig", label: "Zukünftig" },
    { key: "abgeschlossen", label: "Abgeschlossen" },
  ];

  return (
    <Card className="glass-effect">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Clock className="w-5 h-5" />
          Iterationen Verwaltung
        </CardTitle>
      </CardHeader>
      <CardContent>
        <TooltipProvider>
          {/* Filter row */}
          <div className="flex flex-col md:flex-row gap-4 mb-6 p-4 rounded-lg border bg-slate-50/70">
            <div className="flex-1 min-w-[220px]">
              <Label className="text-sm font-medium mb-2 block">Status</Label>
              <div className="flex flex-wrap gap-2">
                {statusOptions.map((opt) => {
                  const active = statusFilters.has(opt.key);
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => toggleStatus(opt.key)}
                      className={cn(
                        "px-3 py-1.5 rounded-full text-xs font-medium border transition-colors",
                        active
                          ? "bg-blue-600 text-white border-blue-600 shadow-sm"
                          : "bg-white text-gray-700 border-gray-300 hover:bg-gray-100"
                      )}
                      aria-pressed={active}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="flex-1 min-w-[180px]">
              <Label className="text-sm font-medium mb-2 block">Start</Label>
              <Input
                type="date"
                value={filterStart}
                onChange={(e) => setFilterStart(e.target.value)}
              />
            </div>
            <div className="flex-1 min-w-[180px]">
              <Label className="text-sm font-medium mb-2 block">Ende</Label>
              <Input
                type="date"
                value={filterEnd}
                onChange={(e) => setFilterEnd(e.target.value)}
              />
            </div>
            <div className="flex items-end">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setStatusFilters(new Set(["laufend", "zukuenftig"]));
                  setFilterStart(formatDateForInput(program?.start_date) || "");
                  setFilterEnd(formatDateForInput(program?.end_date) || "");
                  setPiSearch("");
                  setSprintSearch("");
                }}
              >
                Zurücksetzen
              </Button>
            </div>
          </div>

          <Tabs
            value={activeTab}
            onValueChange={(value) => {
              const next = value === "sprints" ? "sprints" : "pis";
              setActiveTab(next);
              // Reload + DisplayCount-Reset werden im useEffect für `activeTab`
              // ausgelöst, sodass beim Wechsel die Daten anhand der aktuellen
              // Filter zuverlässig neu geladen werden.
            }}
            className="w-full"
          >
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="pis">Program Increments</TabsTrigger>
              <TabsTrigger value="sprints">Sprints</TabsTrigger>
            </TabsList>

            {/* ============== PI TAB ============== */}
            <TabsContent value="pis" className="space-y-4">
              <div className="flex justify-between items-center flex-wrap gap-3">
                <h3 className="text-lg font-semibold">Program Increments</h3>
                <div className="flex items-center gap-2">
                  <div className="relative">
                    <Search className="w-4 h-4 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <Input
                      value={piSearch}
                      onChange={(e) => setPiSearch(e.target.value)}
                      placeholder="Suchen: Name, Dauer, # Sprints, Lücken"
                      className="pl-8 w-[320px]"
                    />
                  </div>
                  <Button
                    onClick={() => {
                      setEditingPI(null);
                      setShowPIForm(true);
                    }}
                  >
                    <Plus className="w-4 h-4 mr-2" />
                    PI anlegen
                  </Button>
                </div>
              </div>

              {showPIForm && (
                <div className="mb-6">
                  <h4 className="text-md font-semibold mb-4">
                    {editingPI ? "PI bearbeiten" : "Neues PI erstellen"}
                  </h4>
                  <PIForm
                    pi={editingPI}
                    programId={programId}
                    program={program}
                    sprints={sprints}
                    programIncrements={programIncrements}
                    onSuccess={handlePIFormSuccess}
                    onCancel={handlePIFormCancel}
                    onOverlapWarning={(message) => {
                      showInfoDialog({
                        title: "PI-Zeiträume überschneiden sich",
                        description: message,
                        variant: "warning",
                        confirmText: "Verstanden",
                        hideCancel: true,
                        onConfirm: () => {},
                      });
                    }}
                  />
                </div>
              )}

              <StickyScrollTable
                minWidth={900}
                scrollContainerRef={setPiScrollContainerRef}
                headerContent={
                  <TableRow>
                    <TableHead className="bg-slate-100 sticky top-0 z-10 text-left">
                      Aktionen
                    </TableHead>
                    <SortableHead
                      column="name"
                      sortConfig={piSortConfig}
                      onSort={handlePISort}
                    >
                      PI-Name
                    </SortableHead>
                    <SortableHead
                      column="range"
                      sortConfig={piSortConfig}
                      onSort={handlePISort}
                    >
                      Zeitraum
                    </SortableHead>
                    <SortableHead
                      column="duration"
                      sortConfig={piSortConfig}
                      onSort={handlePISort}
                    >
                      Dauer (Tage)
                    </SortableHead>
                    <SortableHead
                      column="sprints"
                      sortConfig={piSortConfig}
                      onSort={handlePISort}
                    >
                      # Sprints
                    </SortableHead>
                    <SortableHead
                      column="gaps"
                      sortConfig={piSortConfig}
                      onSort={handlePISort}
                    >
                      Lücken
                    </SortableHead>
                    <SortableHead
                      column="status"
                      sortConfig={piSortConfig}
                      onSort={handlePISort}
                    >
                      Status
                    </SortableHead>
                  </TableRow>
                }
                footer={
                  <>
                    {piDisplayCount < filteredPIs.length && (
                      <>
                        <div ref={setPiSentinelRef} className="h-4" />
                        <div className="flex items-center justify-center py-4 text-sm text-gray-500">
                          <p>
                            Zeige {piDisplayCount} von {filteredPIs.length} PIs –
                            weiter scrollen zum Laden
                          </p>
                        </div>
                      </>
                    )}
                    {piDisplayCount >= filteredPIs.length &&
                      filteredPIs.length > ITEMS_PER_BATCH && (
                        <div className="text-center py-3 text-sm text-gray-500">
                          Alle {filteredPIs.length} PIs werden angezeigt
                        </div>
                      )}
                  </>
                }
              >
                {isLoading ? (
                  Array(3)
                    .fill(0)
                    .map((_, i) => (
                      <TableRow key={i}>
                        {Array(7)
                          .fill(0)
                          .map((__, j) => (
                            <TableCell key={j}>
                              <Skeleton className="h-4 w-20" />
                            </TableCell>
                          ))}
                      </TableRow>
                    ))
                ) : visiblePIs.length > 0 ? (
                  visiblePIs.map((pi) => {
                    const status = getStatus(pi.start_date, pi.end_date);
                    const duration = calculateDurationDays(
                      pi.start_date,
                      pi.end_date
                    );
                    const metrics = pi.id
                      ? piMetrics.get(pi.id) ?? {
                          sprintCount: 0,
                          gapDays: 0,
                        }
                      : { sprintCount: 0, gapDays: 0 };
                    const outside = isPIOutsideProgram(pi);
                    const isDeletable = canDelete(pi.start_date);

                    return (
                      <TableRow
                        key={pi.id}
                        className={cn(
                          outside &&
                            "bg-red-50 hover:bg-red-100 border-l-4 border-l-red-500"
                        )}
                      >
                        <TableCell className="text-left">
                          <div className="flex items-center justify-start gap-1">
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => handleEditPI(pi)}
                                >
                                  <Edit className="w-4 h-4" />
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent>Bearbeiten</TooltipContent>
                            </Tooltip>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => handleDeletePI(pi)}
                                  disabled={!isDeletable}
                                  className={
                                    isDeletable
                                      ? "text-red-600 hover:text-red-800"
                                      : "text-gray-400 cursor-not-allowed"
                                  }
                                >
                                  <Trash2 className="w-4 h-4" />
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent>
                                {isDeletable
                                  ? "Löschen"
                                  : "Kann nur gelöscht werden, wenn in der Zukunft"}
                              </TooltipContent>
                            </Tooltip>
                          </div>
                        </TableCell>
                        <TableCell className="font-medium">
                          <div className="flex items-center gap-2">
                            {pi.name}
                            {outside && (
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <AlertTriangle className="w-4 h-4 text-red-600" />
                                </TooltipTrigger>
                                <TooltipContent>
                                  PI liegt ausserhalb der Programmdauer
                                </TooltipContent>
                              </Tooltip>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1 text-sm text-gray-600 whitespace-nowrap">
                            <Calendar className="w-4 h-4" />
                            {format(new Date(pi.start_date), "dd.MM.yyyy", {
                              locale: de,
                            })}{" "}
                            -{" "}
                            {format(new Date(pi.end_date), "dd.MM.yyyy", {
                              locale: de,
                            })}
                          </div>
                        </TableCell>
                        <TableCell className="text-sm">
                          {duration} Tage
                        </TableCell>
                        <TableCell className="text-sm">
                          {metrics.sprintCount}
                        </TableCell>
                        <TableCell>
                          <Badge
                            className={cn(
                              "border",
                              metrics.gapDays > 0
                                ? "bg-red-100 text-red-800 border-red-200"
                                : "bg-green-100 text-green-800 border-green-200"
                            )}
                          >
                            {metrics.gapDays} Tage
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <Badge className={`${status.color} border`}>
                            {status.text}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    );
                  })
                ) : (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-8">
                      Keine Program Increments entsprechen den Filterkriterien.
                    </TableCell>
                  </TableRow>
                )}
              </StickyScrollTable>

              {!isLoading && (
                <div className="text-xs text-gray-500">
                  {visiblePIs.length} von {filteredPIs.length} PIs angezeigt
                  {filteredPIs.length !== programIncrements.length &&
                    ` (gefiltert aus ${programIncrements.length})`}
                </div>
              )}
            </TabsContent>

            {/* ============== SPRINT TAB ============== */}
            <TabsContent value="sprints" className="space-y-4">
              <div className="flex justify-between items-center flex-wrap gap-3">
                <h3 className="text-lg font-semibold">Sprints</h3>
                <div className="flex items-center gap-2">
                  <div className="relative">
                    <Search className="w-4 h-4 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <Input
                      value={sprintSearch}
                      onChange={(e) => setSprintSearch(e.target.value)}
                      placeholder="Suchen: Name, PI, Dauer"
                      className="pl-8 w-[300px]"
                    />
                  </div>
                  <Button
                    onClick={() => {
                      setEditingSprint(null);
                      setSprintName("");
                      setSprintPIId("");
                      setSprintStartDate("");
                      setSprintEndDate("");
                      setShowSprintForm(true);
                    }}
                    disabled={programIncrements.length === 0}
                  >
                    <Plus className="w-4 h-4 mr-2" />
                    Sprint anlegen
                  </Button>
                </div>
              </div>

              {programIncrements.length === 0 && (
                <div className="flex items-center gap-2 p-4 bg-yellow-50 rounded-lg border-l-4 border-yellow-400">
                  <AlertTriangle className="w-5 h-5 text-yellow-600" />
                  <p className="text-sm text-yellow-800">
                    Bitte erstellen Sie zuerst Program Increments, bevor Sie
                    Sprints anlegen können.
                  </p>
                </div>
              )}

              {showSprintForm && (
                <div className="mb-6">
                  <h4 className="text-md font-semibold mb-4">
                    {editingSprint
                      ? "Sprint bearbeiten"
                      : "Neuen Sprint erstellen"}
                  </h4>
                  <form onSubmit={handleSubmitSprint} className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label htmlFor="sprint-name">
                          Name <span className="text-red-500">*</span>
                        </Label>
                        <Input
                          id="sprint-name"
                          value={sprintName}
                          onChange={(e) => setSprintName(e.target.value)}
                          placeholder="z.B. Sprint 2024.1.1"
                          required
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="sprint-pi">
                          Program Increment{" "}
                          <span className="text-red-500">*</span>
                        </Label>
                        <Select
                          value={sprintPIId}
                          onValueChange={setSprintPIId}
                          required
                        >
                          <SelectTrigger id="sprint-pi">
                            <SelectValue placeholder="PI auswählen" />
                          </SelectTrigger>
                          <SelectContent>
                            {programIncrements.map((pi) => (
                              <SelectItem key={pi.id} value={pi.id!}>
                                {pi.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="sprint-start-date">
                          Startdatum <span className="text-red-500">*</span>
                        </Label>
                        <Input
                          id="sprint-start-date"
                          type="date"
                          value={sprintStartDate}
                          onChange={(e) => setSprintStartDate(e.target.value)}
                          required
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="sprint-end-date">
                          Enddatum <span className="text-red-500">*</span>
                        </Label>
                        <Input
                          id="sprint-end-date"
                          type="date"
                          value={sprintEndDate}
                          onChange={(e) => setSprintEndDate(e.target.value)}
                          required
                        />
                      </div>
                    </div>
                    <div className="flex gap-2 justify-end">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={handleCancelSprintForm}
                      >
                        <X className="w-4 h-4 mr-2" />
                        Abbrechen
                      </Button>
                      <Button type="submit">
                        <Save className="w-4 h-4 mr-2" />
                        Speichern
                      </Button>
                    </div>
                  </form>
                </div>
              )}

              <StickyScrollTable
                minWidth={900}
                scrollContainerRef={setSprintScrollContainerRef}
                headerContent={
                  <TableRow>
                    <TableHead className="bg-slate-100 sticky top-0 z-10 text-left">
                      Aktionen
                    </TableHead>
                    <SortableHead
                      column="name"
                      sortConfig={sprintSortConfig}
                      onSort={handleSprintSort}
                    >
                      Sprint-Name
                    </SortableHead>
                    <SortableHead
                      column="pi"
                      sortConfig={sprintSortConfig}
                      onSort={handleSprintSort}
                    >
                      Program Increment
                    </SortableHead>
                    <SortableHead
                      column="range"
                      sortConfig={sprintSortConfig}
                      onSort={handleSprintSort}
                    >
                      Zeitraum
                    </SortableHead>
                    <SortableHead
                      column="duration"
                      sortConfig={sprintSortConfig}
                      onSort={handleSprintSort}
                    >
                      Dauer (Tage)
                    </SortableHead>
                    <SortableHead
                      column="status"
                      sortConfig={sprintSortConfig}
                      onSort={handleSprintSort}
                    >
                      Status
                    </SortableHead>
                  </TableRow>
                }
                footer={
                  <>
                    {sprintDisplayCount < filteredSprints.length && (
                      <>
                        <div ref={setSprintSentinelRef} className="h-4" />
                        <div className="flex items-center justify-center py-4 text-sm text-gray-500">
                          <p>
                            Zeige {sprintDisplayCount} von{" "}
                            {filteredSprints.length} Sprints – weiter scrollen
                            zum Laden
                          </p>
                        </div>
                      </>
                    )}
                    {sprintDisplayCount >= filteredSprints.length &&
                      filteredSprints.length > ITEMS_PER_BATCH && (
                        <div className="text-center py-3 text-sm text-gray-500">
                          Alle {filteredSprints.length} Sprints werden angezeigt
                        </div>
                      )}
                  </>
                }
              >
                {isLoading ? (
                  Array(5)
                    .fill(0)
                    .map((_, i) => (
                      <TableRow key={i}>
                        {Array(6)
                          .fill(0)
                          .map((__, j) => (
                            <TableCell key={j}>
                              <Skeleton className="h-4 w-20" />
                            </TableCell>
                          ))}
                      </TableRow>
                    ))
                ) : visibleSprints.length > 0 ? (
                  visibleSprints.map((sprint) => {
                    const status = getStatus(
                      sprint.start_date,
                      sprint.end_date
                    );
                    const duration = calculateDurationDays(
                      sprint.start_date,
                      sprint.end_date
                    );
                    const isDeletable = canDelete(sprint.start_date);
                    return (
                      <TableRow key={sprint.id}>
                        <TableCell className="text-left">
                          <div className="flex items-center justify-start gap-1">
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => handleEditSprint(sprint)}
                                >
                                  <Edit className="w-4 h-4" />
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent>Bearbeiten</TooltipContent>
                            </Tooltip>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={() =>
                                    handleDeleteSprint(sprint)
                                  }
                                  disabled={!isDeletable}
                                  className={
                                    isDeletable
                                      ? "text-red-600 hover:text-red-800"
                                      : "text-gray-400 cursor-not-allowed"
                                  }
                                >
                                  <Trash2 className="w-4 h-4" />
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent>
                                {isDeletable
                                  ? "Löschen"
                                  : "Kann nur gelöscht werden, wenn in der Zukunft"}
                              </TooltipContent>
                            </Tooltip>
                          </div>
                        </TableCell>
                        <TableCell className="font-medium">
                          {sprint.name}
                        </TableCell>
                        <TableCell className="text-sm">
                          {sprint.program_increment?.name ||
                            "Unbekanntes PI"}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1 text-sm text-gray-600 whitespace-nowrap">
                            <Calendar className="w-4 h-4" />
                            {format(
                              new Date(sprint.start_date),
                              "dd.MM.yyyy",
                              { locale: de }
                            )}{" "}
                            -{" "}
                            {format(
                              new Date(sprint.end_date),
                              "dd.MM.yyyy",
                              { locale: de }
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="text-sm">
                          {duration} Tage
                        </TableCell>
                        <TableCell>
                          <Badge className={`${status.color} border`}>
                            {status.text}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    );
                  })
                ) : (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-8">
                      Keine Sprints entsprechen den Filterkriterien.
                    </TableCell>
                  </TableRow>
                )}
              </StickyScrollTable>

              {!isLoading && (
                <div className="text-xs text-gray-500">
                  {visibleSprints.length} von {filteredSprints.length} Sprints
                  angezeigt
                  {filteredSprints.length !== sprints.length &&
                    ` (gefiltert aus ${sprints.length})`}
                </div>
              )}
            </TabsContent>
          </Tabs>
        </TooltipProvider>
      </CardContent>

      {deleteDialog}
      {infoDialog}

      <AlertDialog
        open={pastEditWarning.open}
        onOpenChange={(open) => {
          if (!open) cancelPastEdit();
        }}
      >
        <AlertDialogContent className="glass-effect">
          <AlertDialogHeader>
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-yellow-100">
                <AlertTriangle className="h-5 w-5 text-yellow-600" />
              </div>
              <AlertDialogTitle className="text-left">
                {pastEditWarning.type === "pi"
                  ? "Achtung: Das PI liegt in der Vergangenheit!"
                  : "Achtung: Der Sprint liegt in der Vergangenheit!"}
              </AlertDialogTitle>
            </div>
            <AlertDialogDescription className="text-left pt-2">
              {pastEditWarning.type === "pi"
                ? "Du bearbeitest ein PI, das bereits begonnen hat oder abgeschlossen ist. Änderungen können Auswirkungen auf historische Daten und die Personalplanung haben."
                : "Du bearbeitest einen Sprint, der bereits begonnen hat oder abgeschlossen ist. Änderungen können Auswirkungen auf historische Daten und die Personalplanung haben."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={cancelPastEdit}>
              Abbrechen
            </AlertDialogCancel>
            <AlertDialogAction onClick={confirmPastEdit}>
              {pastEditWarning.type === "pi"
                ? "PI bearbeiten"
                : "Sprint bearbeiten"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
