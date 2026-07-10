"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { TableCell, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Users, Edit, PowerOff, Power, Search, Upload, ArrowUpDown, ArrowUp, ArrowDown, MoreVertical } from "lucide-react";
import MitarbeiterForm from "@/components/mitarbeiter/mitarbeiter-form";
import MitarbeiterImportDialog from "@/components/mitarbeiter/mitarbeiter-import-dialog";
import { fetchAPI, mutateAPI } from "@/lib/api";
import {
  MitarbeiterDTO,
  MitarbeiterDTOArraySchema,
  MitarbeiterDTOSchema,
  KostenstellenTarifDTO,
  KostenstellenTarifDTOArraySchema,
} from "@/lib/types";
import {
  DEPARTEMENTE,
  getVerwaltungseinheitOptions,
} from "@/lib/departemente-config";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useOptionalUnsavedChanges } from "@/hooks/use-unsaved-changes";

type SortDirection = "asc" | "desc" | null;
type SortField = "departement" | "verwaltungseinheit" | "personal_number" | "last_name" | "first_name" | "email" | "anstellung" | "supplier" | "cost_center" | "utilization" | "teams";

interface SortState {
  field: SortField | null;
  direction: SortDirection;
}

// Items loaded per batch by the infinity-scroll observer
const ITEMS_PER_BATCH = 50;

/**
 * Scrollable table with a sticky header.
 *
 * Mirrors the implementation used on /konfiguration/istdaten:
 * - Single scroll container with overflow auto + max-height.
 * - <thead> uses position:sticky; top:0 which works because sticky is
 *   relative to the nearest scrolling ancestor.
 * - The scroll container element is exposed via the forwarded ref so the
 *   parent component can attach a scroll listener to drive infinite scroll.
 */
const StickyScrollTable = React.forwardRef<
  HTMLDivElement,
  {
    headerContent: React.ReactNode;
    children: React.ReactNode;
    footer?: React.ReactNode;
    className?: string;
  }
>(function StickyScrollTable(
  { headerContent, children, footer, className = "" },
  scrollContainerRef
) {
  return (
    <div className={`rounded-md bg-white ${className}`}>
      <div
        ref={scrollContainerRef}
        className="overflow-auto border border-gray-200 rounded-md"
        style={{ maxHeight: "calc(100vh - 360px)" }}
      >
        <table className="w-full caption-bottom text-sm">
          <thead className="[&_tr]:border-b sticky top-0 z-10 bg-white shadow-[0_2px_6px_-1px_rgba(0,0,0,0.12)]">
            {headerContent}
          </thead>
          <tbody className="[&_tr:last-child]:border-0">{children}</tbody>
        </table>
        {footer}
      </div>
    </div>
  );
});

export default function Mitarbeiterverwaltung() {
  const { setHasUnsavedChanges } = useOptionalUnsavedChanges();
  const [mitarbeiter, setMitarbeiter] = useState<MitarbeiterDTO[]>([]);
  const [kostenstellenMap, setKostenstellenMap] = useState<Record<string, KostenstellenTarifDTO>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [showImportDialog, setShowImportDialog] = useState(false);
  const [editingMitarbeiter, setEditingMitarbeiter] = useState<MitarbeiterDTO | null>(null);

  // Resource planning data
  const [mitarbeiterUtilization, setMitarbeiterUtilization] = useState<Record<string, number>>({});
  const [mitarbeiterTeams, setMitarbeiterTeams] = useState<Record<string, string[]>>({});

  // Filter states
  const [searchQuery, setSearchQuery] = useState("");
  const [filterDepartement, setFilterDepartement] = useState<string>("all");
  const [filterVerwaltungseinheit, setFilterVerwaltungseinheit] = useState<string>("all");
  const [filterAnstellung, setFilterAnstellung] = useState<string>("all");

  // Sort state
  const [sortState, setSortState] = useState<SortState>({ field: null, direction: null });

  // Infinity scroll state
  const [displayCount, setDisplayCount] = useState<number>(ITEMS_PER_BATCH);
  const [scrollContainer, setScrollContainer] = useState<HTMLDivElement | null>(null);
  // Callback ref – fires whenever the scroll container DOM node mounts/unmounts,
  // so the scroll listener effect always has the up-to-date element.
  const scrollContainerCallbackRef = useCallback((node: HTMLDivElement | null) => {
    setScrollContainer(node);
  }, []);

  // Track unsaved changes when form is open
  useEffect(() => {
    setHasUnsavedChanges(showForm);
  }, [showForm, setHasUnsavedChanges]);

  const loadResourcePlanningData = useCallback(async () => {
    try {
      // Fetch teams first to get team names
      const teamsResponse = await fetch("/api/teams");
      if (!teamsResponse.ok) {
        console.error("Error fetching teams:", teamsResponse.statusText);
        return;
      }
      const teams = await teamsResponse.json();

      // Create teams map
      const newTeamsMap: Record<string, { id: string; name: string }> = {};
      teams.forEach((team: { id?: string; name?: string }) => {
        if (team.id) {
          newTeamsMap[team.id] = { id: team.id, name: team.name || 'Unnamed Team' };
        }
      });

      // Fetch all resource plans
      const response = await fetch("/api/resource-plans-v2");
      if (!response.ok) {
        console.error("Error fetching resource plans:", response.statusText);
        return;
      }

      const resourcePlans = await response.json();

      // Fetch all sprints to get dates
      const sprintsResponse = await fetch("/api/sprints");
      const allSprints = sprintsResponse.ok ? await sprintsResponse.json() : [];

      // Fetch all PIs to get dates
      const pisResponse = await fetch("/api/program-increments");
      const allPis = pisResponse.ok ? await pisResponse.json() : [];

      const currentYear = new Date().getFullYear();
      const startDate = currentYear === 2025
        ? new Date(2025, 10, 1)
        : new Date(currentYear, 0, 1);
      const endDate = new Date(currentYear + 1, 11, 31);

      // Calculate utilization and teams per mitarbeiter
      const utilizationMap: Record<string, { total: number; count: number }> = {};
      const teamsPerMitarbeiter: Record<string, Set<string>> = {};

      resourcePlans.forEach((plan: { mitarbeiter_id?: string; is_active?: boolean; sprint_id?: string; pi_id?: string; utilization_percentage?: number; team_id?: string }) => {
        if (plan.mitarbeiter_id && plan.is_active) {
          let isInDateRange = false;

          if (plan.sprint_id) {
            const sprint = allSprints.find((s: { id: string; start_date?: string }) => s.id === plan.sprint_id);
            if (sprint && sprint.start_date) {
              const sprintStart = new Date(sprint.start_date);
              if (sprintStart >= startDate && sprintStart <= endDate) {
                isInDateRange = true;
              }
            }
          }

          if (plan.pi_id) {
            const pi = allPis.find((p: { id: string; start_date?: string }) => p.id === plan.pi_id);
            if (pi && pi.start_date) {
              const piStart = new Date(pi.start_date);
              if (piStart >= startDate && piStart <= endDate) {
                isInDateRange = true;
              }
            }
          }

          if (isInDateRange) {
            if (!utilizationMap[plan.mitarbeiter_id]) {
              utilizationMap[plan.mitarbeiter_id] = { total: 0, count: 0 };
            }
            utilizationMap[plan.mitarbeiter_id].total += plan.utilization_percentage || 0;
            utilizationMap[plan.mitarbeiter_id].count += 1;

            if (plan.team_id && newTeamsMap[plan.team_id]) {
              if (!teamsPerMitarbeiter[plan.mitarbeiter_id]) {
                teamsPerMitarbeiter[plan.mitarbeiter_id] = new Set();
              }
              teamsPerMitarbeiter[plan.mitarbeiter_id].add(newTeamsMap[plan.team_id].name);
            }
          }
        }
      });

      const finalUtilization: Record<string, number> = {};
      Object.keys(utilizationMap).forEach(mitarbeiterId => {
        const data = utilizationMap[mitarbeiterId];
        finalUtilization[mitarbeiterId] = data.count > 0
          ? Math.round(data.total / data.count)
          : 0;
      });

      const finalTeams: Record<string, string[]> = {};
      Object.keys(teamsPerMitarbeiter).forEach(mitarbeiterId => {
        finalTeams[mitarbeiterId] = Array.from(teamsPerMitarbeiter[mitarbeiterId]);
      });

      setMitarbeiterUtilization(finalUtilization);
      setMitarbeiterTeams(finalTeams);
    } catch (error) {
      console.error("Error loading resource planning data:", error);
    }
  }, []);

  const loadMitarbeiter = useCallback(async () => {
    setIsLoading(true);
    try {
      const [mitarbeiterData, kostenstellenData] = await Promise.all([
        fetchAPI<MitarbeiterDTO[]>("/api/mitarbeiter", MitarbeiterDTOArraySchema),
        fetchAPI<KostenstellenTarifDTO[]>("/api/kostenstellen", KostenstellenTarifDTOArraySchema),
      ]);

      setMitarbeiter(mitarbeiterData);

      // Create map for quick access to kostenstellen
      const newKostenstellenMap: Record<string, KostenstellenTarifDTO> = {};
      kostenstellenData.forEach(kst => {
        if (kst.id) {
          newKostenstellenMap[kst.id] = kst;
        }
      });
      setKostenstellenMap(newKostenstellenMap);

      // Load resource planning data
      await loadResourcePlanningData();
    } catch (error) {
      console.error("Error loading mitarbeiter:", error);
      toast.error("Fehler beim Laden der Mitarbeiter");
    } finally {
      setIsLoading(false);
    }
  }, [loadResourcePlanningData]);

  useEffect(() => {
    loadMitarbeiter();
  }, [loadMitarbeiter]);

  const handleSuccess = () => {
    setShowForm(false);
    setEditingMitarbeiter(null);
    loadMitarbeiter();
  };

  const handleEdit = (mitarbeiterItem: MitarbeiterDTO) => {
    setEditingMitarbeiter(mitarbeiterItem);
    setShowForm(true);
  };

  const handleToggleActive = async (mitarbeiterToToggle: MitarbeiterDTO) => {
    try {
      const newStatus = !mitarbeiterToToggle.is_active;
      await mutateAPI(
        `/api/mitarbeiter/${mitarbeiterToToggle.id}`,
        "PATCH",
        MitarbeiterDTOSchema,
        { is_active: newStatus } as MitarbeiterDTO
      );
      toast.success(
        `Mitarbeiter wurde erfolgreich ${newStatus ? 'aktiviert' : 'deaktiviert'}`
      );
      loadMitarbeiter();
    } catch (error) {
      console.error("Error toggling mitarbeiter:", error);
      toast.error("Fehler beim Ändern des Status");
    }
  };

  // Get unique VEs for the selected departement
  const verwaltungseinheitOptions = useMemo(() => {
    if (filterDepartement === "all") {
      return getVerwaltungseinheitOptions();
    }
    return getVerwaltungseinheitOptions(filterDepartement);
  }, [filterDepartement]);

  // Reset VE filter when departement changes
  useEffect(() => {
    setFilterVerwaltungseinheit("all");
  }, [filterDepartement]);

  // Handle sorting
  const handleSort = (field: SortField) => {
    setSortState(prev => {
      if (prev.field === field) {
        // Cycle through: asc -> desc -> null
        if (prev.direction === "asc") return { field, direction: "desc" };
        if (prev.direction === "desc") return { field: null, direction: null };
        return { field, direction: "asc" };
      }
      return { field, direction: "asc" };
    });
  };

  const getSortIcon = (field: SortField) => {
    if (sortState.field !== field) {
      return <ArrowUpDown className="h-3 w-3 ml-1 opacity-50" />;
    }
    if (sortState.direction === "asc") {
      return <ArrowUp className="h-3 w-3 ml-1" />;
    }
    return <ArrowDown className="h-3 w-3 ml-1" />;
  };

  // Filter and sort mitarbeiter
  const filteredAndSortedMitarbeiter = useMemo(() => {
    const currentYear = new Date().getFullYear();

    let result = mitarbeiter.filter((m) => {
      // Text search filter
      if (searchQuery) {
        const query = searchQuery.toLowerCase();
        const costCenterId = m.cost_centers?.[currentYear];
        const costCenter = costCenterId ? kostenstellenMap[costCenterId] : null;

        const matchesSearch = (
          m.personal_number?.toLowerCase().includes(query) ||
          m.last_name?.toLowerCase().includes(query) ||
          m.first_name?.toLowerCase().includes(query) ||
          m.email?.toLowerCase().includes(query) ||
          m.anstellung?.toLowerCase().includes(query) ||
          m.supplier?.toLowerCase().includes(query) ||
          m.departement?.toLowerCase().includes(query) ||
          m.verwaltungseinheit?.toLowerCase().includes(query) ||
          costCenter?.name?.toLowerCase().includes(query) ||
          costCenter?.cost_center_id?.toLowerCase().includes(query)
        );
        if (!matchesSearch) return false;
      }

      // Departement filter
      if (filterDepartement !== "all" && m.departement !== filterDepartement) {
        return false;
      }

      // Verwaltungseinheit filter
      if (filterVerwaltungseinheit !== "all" && m.verwaltungseinheit !== filterVerwaltungseinheit) {
        return false;
      }

      // Anstellung filter
      if (filterAnstellung !== "all" && m.anstellung !== filterAnstellung) {
        return false;
      }

      return true;
    });

    // Sort
    if (sortState.field && sortState.direction) {
      result = [...result].sort((a, b) => {
        let aVal: string | number | undefined | null = "";
        let bVal: string | number | undefined | null = "";
        const currentYr = new Date().getFullYear();

        switch (sortState.field) {
          case "departement":
            aVal = a.departement || "";
            bVal = b.departement || "";
            break;
          case "verwaltungseinheit":
            aVal = a.verwaltungseinheit || "";
            bVal = b.verwaltungseinheit || "";
            break;
          case "personal_number":
            aVal = a.personal_number || "";
            bVal = b.personal_number || "";
            break;
          case "last_name":
            aVal = a.last_name || "";
            bVal = b.last_name || "";
            break;
          case "first_name":
            aVal = a.first_name || "";
            bVal = b.first_name || "";
            break;
          case "email":
            aVal = a.email || "";
            bVal = b.email || "";
            break;
          case "anstellung":
            aVal = a.anstellung || "";
            bVal = b.anstellung || "";
            break;
          case "supplier":
            aVal = a.supplier || "";
            bVal = b.supplier || "";
            break;
          case "cost_center": {
            const aCostCenter = a.cost_centers?.[currentYr];
            const bCostCenter = b.cost_centers?.[currentYr];
            aVal = aCostCenter ? kostenstellenMap[aCostCenter]?.cost_center_id || "" : "";
            bVal = bCostCenter ? kostenstellenMap[bCostCenter]?.cost_center_id || "" : "";
            break;
          }
          case "utilization":
            aVal = a.id ? mitarbeiterUtilization[a.id] ?? -1 : -1;
            bVal = b.id ? mitarbeiterUtilization[b.id] ?? -1 : -1;
            break;
          case "teams":
            aVal = a.id ? (mitarbeiterTeams[a.id]?.length ?? 0) : 0;
            bVal = b.id ? (mitarbeiterTeams[b.id]?.length ?? 0) : 0;
            break;
        }

        if (typeof aVal === "number" && typeof bVal === "number") {
          return sortState.direction === "asc" ? aVal - bVal : bVal - aVal;
        }

        const comparison = String(aVal).localeCompare(String(bVal), 'de');
        return sortState.direction === "asc" ? comparison : -comparison;
      });
    }

    return result;
  }, [mitarbeiter, searchQuery, filterDepartement, filterVerwaltungseinheit, filterAnstellung, sortState, kostenstellenMap, mitarbeiterUtilization, mitarbeiterTeams]);

  // Reset display count when filters change
  useEffect(() => {
    setDisplayCount(ITEMS_PER_BATCH);
  }, [searchQuery, filterDepartement, filterVerwaltungseinheit, filterAnstellung, sortState]);

  // Data to display (infinity scroll)
  const visibleMitarbeiter = useMemo(
    () => filteredAndSortedMitarbeiter.slice(0, displayCount),
    [filteredAndSortedMitarbeiter, displayCount]
  );

  // Infinity scroll: load more items either when the user scrolls
  // near the bottom OR when the container is not scrollable yet
  // (auto-fill until the container actually overflows).
  useEffect(() => {
    if (!scrollContainer) return;

    const totalCount = filteredAndSortedMitarbeiter.length;

    const loadMore = () => {
      setDisplayCount(prev => {
        if (prev >= totalCount) return prev;
        return Math.min(prev + ITEMS_PER_BATCH, totalCount);
      });
    };

    // Auto-fill: if the container isn't scrollable yet but more items
    // are available, load the next batch immediately.
    if (
      displayCount < totalCount &&
      scrollContainer.scrollHeight <= scrollContainer.clientHeight + 1
    ) {
      // Defer to next tick so React can finish the current render
      const id = window.setTimeout(loadMore, 0);
      return () => window.clearTimeout(id);
    }

    if (displayCount >= totalCount) return;

    const handleScroll = () => {
      const distanceFromBottom =
        scrollContainer.scrollHeight -
        scrollContainer.scrollTop -
        scrollContainer.clientHeight;
      if (distanceFromBottom < 300) {
        loadMore();
      }
    };

    scrollContainer.addEventListener("scroll", handleScroll, { passive: true });
    // Trigger once in case we are already near the bottom
    handleScroll();

    return () => {
      scrollContainer.removeEventListener("scroll", handleScroll);
    };
  }, [scrollContainer, displayCount, filteredAndSortedMitarbeiter.length]);

  const SortableHeader = ({ field, children, className }: { field: SortField; children: React.ReactNode; className?: string }) => (
    <th
      className={`h-10 px-2 text-left align-middle font-medium text-gray-800 bg-gray-100 cursor-pointer hover:bg-gray-200 select-none whitespace-nowrap ${className || ""}`}
      onClick={() => handleSort(field)}
    >
      <div className="flex items-center">
        {children}
        {getSortIcon(field)}
      </div>
    </th>
  );

  return (
    <div className="min-h-screen gradient-bg p-6">
      <div className="max-w-7xl mx-auto">
        <div className="flex justify-between items-center mb-6">
          <div>
            <h1 className="text-3xl font-bold text-gray-900 flex items-center gap-2">
              <Users className="w-8 h-8" />
              Mitarbeiterverwaltung
            </h1>
          </div>
          <div className="flex gap-2">
            {!showForm && (
              <>
                <Button
                  onClick={() => setShowImportDialog(true)}
                  variant="outline"
                  className="border-blue-600 text-blue-600 hover:bg-blue-50"
                >
                  <Upload className="w-4 h-4 mr-2" /> Mitarbeiter hochladen
                </Button>
                <Button
                  onClick={() => {
                    setEditingMitarbeiter(null);
                    setShowForm(true);
                  }}
                  className="bg-blue-600 hover:bg-blue-700"
                >
                  Mitarbeiter anlegen
                </Button>
              </>
            )}
          </div>
        </div>

        {showForm && (
          <MitarbeiterForm
            mitarbeiter={editingMitarbeiter}
            onSuccess={handleSuccess}
            onCancel={() => {
              setShowForm(false);
              setEditingMitarbeiter(null);
            }}
          />
        )}

        <MitarbeiterImportDialog
          open={showImportDialog}
          onOpenChange={setShowImportDialog}
          onImportComplete={loadMitarbeiter}
        />

        {/* Filter Card */}
        <Card className="glass-effect mb-4">
          <CardContent className="pt-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-2">
                <Label>Departement</Label>
                <Select value={filterDepartement} onValueChange={setFilterDepartement}>
                  <SelectTrigger>
                    <SelectValue placeholder="Alle Departemente" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Alle Departemente</SelectItem>
                    {DEPARTEMENTE.map(dep => (
                      <SelectItem key={dep.kuerzel} value={dep.kuerzel}>
                        {dep.kuerzel} – {dep.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Verwaltungseinheit</Label>
                <Select value={filterVerwaltungseinheit} onValueChange={setFilterVerwaltungseinheit}>
                  <SelectTrigger>
                    <SelectValue placeholder="Alle VE" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Alle Verwaltungseinheiten</SelectItem>
                    {verwaltungseinheitOptions.map(ve => (
                      <SelectItem key={ve.value} value={ve.value}>
                        {ve.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Anstellung</Label>
                <Select value={filterAnstellung} onValueChange={setFilterAnstellung}>
                  <SelectTrigger>
                    <SelectValue placeholder="Alle" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Alle</SelectItem>
                    <SelectItem value="intern">Intern</SelectItem>
                    <SelectItem value="extern">Extern</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="glass-effect">
          <CardHeader>
            <CardTitle>Mitarbeiterliste</CardTitle>
            <div className="relative mt-4">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4" />
              <Input
                type="text"
                placeholder="Suche nach Name, Personalnr., E-Mail, Kostenstelle, Funktion..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-10"
              />
            </div>
            <div className="mt-2 text-sm text-gray-600">
              {filteredAndSortedMitarbeiter.length} von {mitarbeiter.length} Mitarbeiter{filteredAndSortedMitarbeiter.length !== 1 ? 'n' : ''}
              {(searchQuery || filterDepartement !== "all" || filterVerwaltungseinheit !== "all" || filterAnstellung !== "all") && ` (gefiltert)`}
            </div>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="space-y-3">
                {Array.from({ length: 8 }).map((_, i) => (
                  <Skeleton key={i} className="h-10 w-full" />
                ))}
              </div>
            ) : (
              <StickyScrollTable
                ref={scrollContainerCallbackRef}
                headerContent={
                  <tr className="border-b">
                    <th className="h-10 px-2 text-left align-middle font-medium text-gray-800 bg-gray-100 whitespace-nowrap">Aktionen</th>
                    <SortableHeader field="departement">Dep.</SortableHeader>
                    <SortableHeader field="verwaltungseinheit">VE</SortableHeader>
                    <SortableHeader field="personal_number">Personal-Nr.</SortableHeader>
                    <SortableHeader field="last_name">Name</SortableHeader>
                    <SortableHeader field="first_name">Vorname</SortableHeader>
                    <SortableHeader field="anstellung">Anstellung</SortableHeader>
                    <SortableHeader field="supplier">Funktion</SortableHeader>
                    <SortableHeader field="cost_center">Kostenstelle</SortableHeader>
                    <SortableHeader field="utilization">Auslastung</SortableHeader>
                    <SortableHeader field="teams">Teams</SortableHeader>
                    <SortableHeader field="email">E-Mail</SortableHeader>
                  </tr>
                }
                footer={
                  <>
                    {displayCount < filteredAndSortedMitarbeiter.length && (
                      <div className="flex items-center justify-center py-4 text-sm text-gray-500">
                        <p>Zeige {displayCount} von {filteredAndSortedMitarbeiter.length} Einträgen – weiter scrollen zum Laden</p>
                      </div>
                    )}
                    {displayCount >= filteredAndSortedMitarbeiter.length && filteredAndSortedMitarbeiter.length > ITEMS_PER_BATCH && (
                      <div className="text-center py-3 text-sm text-gray-500">
                        Alle {filteredAndSortedMitarbeiter.length} Einträge werden angezeigt
                      </div>
                    )}
                  </>
                }
              >
                {visibleMitarbeiter.length > 0 ? (
                  visibleMitarbeiter.map((m) => {
                    const currentYear = new Date().getFullYear();
                    const costCenterId = m.cost_centers?.[currentYear];
                    const costCenter = costCenterId ? kostenstellenMap[costCenterId] : null;
                    const isInactive = !m.is_active;

                    return (
                      <TableRow
                        key={m.id}
                        className={`${isInactive ? "bg-gray-100 opacity-60" : ""} text-sm`}
                      >
                        <TableCell className="py-2">
                          <div className="flex items-center gap-0.5">
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon" className="h-7 w-7" title="Weitere Aktionen">
                                  <MoreVertical className="w-4 h-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="start">
                                <DropdownMenuItem onClick={() => handleToggleActive(m)}>
                                  {isInactive ? (
                                    <>
                                      <Power className="w-4 h-4 mr-2 text-green-600" />
                                      <span className="text-green-600">Aktivieren</span>
                                    </>
                                  ) : (
                                    <>
                                      <PowerOff className="w-4 h-4 mr-2 text-orange-600" />
                                      <span className="text-orange-600">Deaktivieren</span>
                                    </>
                                  )}
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 p-0 text-gray-500 hover:text-gray-700 hover:bg-gray-50"
                              title="Bearbeiten"
                              onClick={() => handleEdit(m)}
                              disabled={isInactive}
                            >
                              <Edit className="w-4 h-4" />
                            </Button>
                          </div>
                        </TableCell>
                        <TableCell className="py-2 font-medium">
                          {m.departement || '-'}
                        </TableCell>
                        <TableCell className="py-2">
                          {m.verwaltungseinheit || '-'}
                        </TableCell>
                        <TableCell className="font-mono py-2">
                          {m.personal_number}
                        </TableCell>
                        <TableCell className="font-medium py-2">
                          {m.last_name}
                        </TableCell>
                        <TableCell className="py-2">{m.first_name}</TableCell>
                        <TableCell className="py-2">
                          {m.anstellung ? (
                            <Badge
                              className={`border ${
                                m.anstellung === 'intern'
                                  ? 'bg-green-100 text-green-800 border-green-200'
                                  : 'bg-blue-100 text-blue-800 border-blue-200'
                              }`}
                            >
                              {m.anstellung === 'intern' ? 'Intern' : 'Extern'}
                            </Badge>
                          ) : (
                            <span className="text-gray-400">-</span>
                          )}
                        </TableCell>
                        <TableCell className="py-2 text-sm">
                          {m.supplier || '-'}
                        </TableCell>
                        <TableCell className="py-2 text-sm font-mono">
                          {costCenter?.cost_center_id || '-'}
                        </TableCell>
                        <TableCell className="py-2">
                          {m.id && mitarbeiterUtilization[m.id] !== undefined ? (
                            <Badge variant={
                              mitarbeiterUtilization[m.id] >= 100 ? "destructive" :
                              mitarbeiterUtilization[m.id] >= 78 ? "default" :
                              mitarbeiterUtilization[m.id] >= 40 ? "secondary" :
                              "outline"
                            } className={
                              mitarbeiterUtilization[m.id] >= 100 ? "" :
                              mitarbeiterUtilization[m.id] >= 78 ? "bg-green-600 hover:bg-green-700" :
                              mitarbeiterUtilization[m.id] >= 40 ? "" :
                              "bg-yellow-500 hover:bg-yellow-600 text-white border-yellow-500"
                            }>
                              {mitarbeiterUtilization[m.id]}%
                            </Badge>
                          ) : (
                            <span className="text-sm text-gray-400">-</span>
                          )}
                        </TableCell>
                        <TableCell className="text-sm text-gray-600 truncate max-w-xs py-2">
                          {m.id && mitarbeiterTeams[m.id] && mitarbeiterTeams[m.id].length > 0 ? (
                            <div className="flex flex-wrap gap-1">
                              {mitarbeiterTeams[m.id].slice(0, 2).map((team, idx) => (
                                <Badge key={idx} variant="outline" className="text-xs">
                                  {team}
                                </Badge>
                              ))}
                              {mitarbeiterTeams[m.id].length > 2 && (
                                <span className="text-xs text-gray-500">
                                  +{mitarbeiterTeams[m.id].length - 2}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-gray-400">-</span>
                          )}
                        </TableCell>
                        <TableCell className="py-2 text-sm">
                          {m.email || '-'}
                        </TableCell>
                      </TableRow>
                    );
                  })
                ) : (
                  <TableRow>
                    <TableCell colSpan={12} className="text-center py-6">
                      Keine Mitarbeiter gefunden.
                    </TableCell>
                  </TableRow>
                )}
              </StickyScrollTable>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
