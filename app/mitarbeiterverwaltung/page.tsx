"use client";

import React, { useState, useEffect, useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Plus, Users, Edit, Trash2, PowerOff, Power, Search, ChevronLeft, ChevronRight } from "lucide-react";
import MitarbeiterForm from "@/components/mitarbeiter/mitarbeiter-form";
import { fetchAPI, mutateAPI } from "@/lib/api";
import {
  MitarbeiterDTO,
  MitarbeiterDTOArraySchema,
  MitarbeiterDTOSchema,
  KostenstellenTarifDTO,
  KostenstellenTarifDTOArraySchema,
  DeleteResponseDTOSchema
} from "@/lib/types";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useConfirmDelete } from "@/components/ui/confirm-delete-dialog";

export default function Mitarbeiterverwaltung() {
  const { confirm: confirmDelete, dialog: deleteDialog } = useConfirmDelete();
  const [mitarbeiter, setMitarbeiter] = useState<MitarbeiterDTO[]>([]);
  const [kostenstellen, setKostenstellen] = useState<KostenstellenTarifDTO[]>([]);
  const [kostenstellenMap, setKostenstellenMap] = useState<Record<string, KostenstellenTarifDTO>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingMitarbeiter, setEditingMitarbeiter] = useState<MitarbeiterDTO | null>(null);
  
  // Resource planning data
  const [mitarbeiterUtilization, setMitarbeiterUtilization] = useState<Record<string, number>>({});
  const [mitarbeiterTeams, setMitarbeiterTeams] = useState<Record<string, string[]>>({});
  const [teamsMap, setTeamsMap] = useState<Record<string, { id: string; name: string }>>({});
  
  // Pagination and search states
  const [searchQuery, setSearchQuery] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(50);

  const loadMitarbeiter = useCallback(async () => {
    setIsLoading(true);
    try {
      const [mitarbeiterData, kostenstellenData] = await Promise.all([
        fetchAPI<MitarbeiterDTO[]>("/api/mitarbeiter", MitarbeiterDTOArraySchema),
        fetchAPI<KostenstellenTarifDTO[]>("/api/kostenstellen", KostenstellenTarifDTOArraySchema),
      ]);

      setMitarbeiter(mitarbeiterData);
      setKostenstellen(kostenstellenData);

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
  }, []);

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
      teams.forEach((team: any) => {
        if (team.id) {
          newTeamsMap[team.id] = { id: team.id, name: team.name || 'Unnamed Team' };
        }
      });
      setTeamsMap(newTeamsMap);
      
      // Fetch all resource plans (we need all programs to get complete data)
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
      
      // Calculate date range:
      // For 2025: Start from Nov 1, 2025 (special case, no historical data)
      // For 2026+: Full year (Jan 1 - Dec 31)
      const currentYear = new Date().getFullYear();
      const startDate = currentYear === 2025 
        ? new Date(2025, 10, 1) // Nov 1, 2025 (month is 0-indexed)
        : new Date(currentYear, 0, 1); // Jan 1st current year
      const endDate = new Date(currentYear + 1, 11, 31); // Dec 31st next year
      
      console.log('📅 Calculating utilization from:', startDate.toISOString().split('T')[0], 'to:', endDate.toISOString().split('T')[0]);
      
      // Calculate utilization and teams per mitarbeiter
      const utilizationMap: Record<string, { total: number; count: number }> = {};
      const teamsPerMitarbeiter: Record<string, Set<string>> = {};
      
      resourcePlans.forEach((plan: any) => {
        // Note: API returns snake_case (mitarbeiter_id, not mitarbeiterId)
        if (plan.mitarbeiter_id && plan.is_active) {
          
          // Check if this plan falls within the date range
          let isInDateRange = false;
          
          // Check sprint-based plans
          if (plan.sprint_id) {
            const sprint = allSprints.find((s: any) => s.id === plan.sprint_id);
            if (sprint && sprint.start_date) {
              const sprintStart = new Date(sprint.start_date);
              if (sprintStart >= startDate && sprintStart <= endDate) {
                isInDateRange = true;
              }
            }
          }
          
          // Check PI-based plans
          if (plan.pi_id) {
            const pi = allPis.find((p: any) => p.id === plan.pi_id);
            if (pi && pi.start_date) {
              const piStart = new Date(pi.start_date);
              if (piStart >= startDate && piStart <= endDate) {
                isInDateRange = true;
              }
            }
          }
          
          // Only count plans within the date range
          if (isInDateRange) {
            // Calculate average utilization
            if (!utilizationMap[plan.mitarbeiter_id]) {
              utilizationMap[plan.mitarbeiter_id] = { total: 0, count: 0 };
            }
            utilizationMap[plan.mitarbeiter_id].total += plan.utilization_percentage || 0;
            utilizationMap[plan.mitarbeiter_id].count += 1;
            
            // Collect unique teams
            if (plan.team_id && newTeamsMap[plan.team_id]) {
              if (!teamsPerMitarbeiter[plan.mitarbeiter_id]) {
                teamsPerMitarbeiter[plan.mitarbeiter_id] = new Set();
              }
              teamsPerMitarbeiter[plan.mitarbeiter_id].add(newTeamsMap[plan.team_id].name);
            }
          }
        }
      });
      
      console.log('👥 Mitarbeiter with utilization (in date range):', Object.keys(utilizationMap).length);
      
      // Convert to final format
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
      // Don't show error toast, this is optional data
    }
  }, []);

  useEffect(() => {
    loadMitarbeiter();
  }, [loadMitarbeiter]);

  const handleSuccess = () => {
    setShowForm(false);
    setEditingMitarbeiter(null);
    loadMitarbeiter();
  };

  const handleEdit = (mitarbeiter: MitarbeiterDTO) => {
    setEditingMitarbeiter(mitarbeiter);
    setShowForm(true);
  };

  const handleDelete = async (id: string, name: string) => {
    confirmDelete({
      itemName: name,
      title: "Mitarbeiter löschen?",
      variant: "danger",
      onConfirm: async () => {
        try {
          await mutateAPI(
            `/api/mitarbeiter/${id}`,
            "DELETE",
            DeleteResponseDTOSchema
          );
          toast.success("Mitarbeiter erfolgreich gelöscht");
          loadMitarbeiter();
        } catch (error) {
          console.error("Error deleting mitarbeiter:", error);
          toast.error("Fehler beim Löschen des Mitarbeiters");
        }
      },
    });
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

  // Filter mitarbeiter based on search query
  const filteredMitarbeiter = mitarbeiter.filter((m) => {
    if (!searchQuery) return true;
    
    const query = searchQuery.toLowerCase();
    const currentYear = new Date().getFullYear();
    const costCenterId = m.cost_centers?.[currentYear];
    const costCenter = costCenterId ? kostenstellenMap[costCenterId] : null;
    
    return (
      m.personal_number?.toLowerCase().includes(query) ||
      m.last_name?.toLowerCase().includes(query) ||
      m.first_name?.toLowerCase().includes(query) ||
      m.email?.toLowerCase().includes(query) ||
      m.anstellung?.toLowerCase().includes(query) ||
      m.supplier?.toLowerCase().includes(query) ||
      costCenter?.name?.toLowerCase().includes(query) ||
      costCenter?.cost_center_id?.toLowerCase().includes(query)
    );
  });

  // Pagination
  const totalPages = Math.ceil(filteredMitarbeiter.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const paginatedMitarbeiter = filteredMitarbeiter.slice(startIndex, endIndex);

  // Reset to page 1 when search query changes
  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery]);

  const handleItemsPerPageChange = (value: string) => {
    const numValue = parseInt(value);
    if (!isNaN(numValue) && numValue > 0) {
      setItemsPerPage(numValue);
      setCurrentPage(1);
    }
  };

  return (
    <>
      <div className="min-h-screen gradient-bg p-6">
        <div className="max-w-7xl mx-auto">
          <div className="flex justify-between items-center mb-8">
            <div>
              <h1 className="text-3xl font-bold text-gray-900 mb-2 flex items-center gap-2">
                <Users className="w-8 h-8" />
                Mitarbeiterverwaltung
              </h1>
              <p className="text-gray-600">
                Verwalten Sie die Stammdaten Ihrer internen und externen Mitarbeiter.
              </p>
            </div>
            <Button
              onClick={() => {
                setEditingMitarbeiter(null);
                setShowForm(true);
              }}
              className="bg-blue-600 hover:bg-blue-700"
            >
              <Plus className="w-4 h-4 mr-2" /> Mitarbeiter anlegen
            </Button>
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

          <Card className="glass-effect mt-6">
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
                {filteredMitarbeiter.length} von {mitarbeiter.length} Mitarbeiter{filteredMitarbeiter.length !== 1 ? 'n' : ''} 
                {searchQuery && ` (gefiltert)`}
              </div>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="py-2">Personalnr.</TableHead>
                      <TableHead className="py-2">Name</TableHead>
                      <TableHead className="py-2">Vorname</TableHead>
                      <TableHead className="py-2">E-Mail</TableHead>
                      <TableHead className="py-2">Anstellung</TableHead>
                      <TableHead className="py-2">Funktion</TableHead>
                      <TableHead className="py-2">Kostenstelle</TableHead>
                      <TableHead className="py-2">Auslastung</TableHead>
                      <TableHead className="py-2">Teams</TableHead>
                      <TableHead className="text-right py-2">Aktionen</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {isLoading ? (
                      Array.from({ length: 5 }).map((_, index) => (
                        <TableRow key={index}>
                          <TableCell colSpan={10} className="py-2">
                            <Skeleton className="h-6 w-full" />
                          </TableCell>
                        </TableRow>
                      ))
                    ) : paginatedMitarbeiter.length > 0 ? (
                      paginatedMitarbeiter.map((m) => {
                        const currentYear = new Date().getFullYear();
                        const costCenterId = m.cost_centers?.[currentYear];
                        const costCenter = costCenterId ? kostenstellenMap[costCenterId] : null;

                        return (
                          <TableRow
                            key={m.id}
                            className={`${!m.is_active ? "bg-gray-100 opacity-60" : ""} text-sm`}
                          >
                            <TableCell className="font-mono py-2">
                              {m.personal_number}
                            </TableCell>
                            <TableCell className="font-medium py-2">
                              {m.last_name}
                            </TableCell>
                            <TableCell className="py-2">{m.first_name}</TableCell>
                            <TableCell className="py-2 text-sm">
                              {m.email || '-'}
                            </TableCell>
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
                              {mitarbeiterUtilization[m.id!] !== undefined ? (
                                <Badge variant={
                                  mitarbeiterUtilization[m.id!] >= 100 ? "destructive" :
                                  mitarbeiterUtilization[m.id!] >= 78 ? "default" :
                                  mitarbeiterUtilization[m.id!] >= 40 ? "secondary" :
                                  "outline"
                                } className={
                                  mitarbeiterUtilization[m.id!] >= 100 ? "" :
                                  mitarbeiterUtilization[m.id!] >= 78 ? "bg-green-600 hover:bg-green-700" :
                                  mitarbeiterUtilization[m.id!] >= 40 ? "" :
                                  "bg-yellow-500 hover:bg-yellow-600 text-white border-yellow-500"
                                }>
                                  {mitarbeiterUtilization[m.id!]}%
                                </Badge>
                              ) : (
                                <span className="text-sm text-gray-400">-</span>
                              )}
                            </TableCell>
                            <TableCell className="text-sm text-gray-600 truncate max-w-xs py-2">
                              {mitarbeiterTeams[m.id!] && mitarbeiterTeams[m.id!].length > 0 ? (
                                <div className="flex flex-wrap gap-1">
                                  {mitarbeiterTeams[m.id!].slice(0, 2).map((team, idx) => (
                                    <Badge key={idx} variant="outline" className="text-xs">
                                      {team}
                                    </Badge>
                                  ))}
                                  {mitarbeiterTeams[m.id!].length > 2 && (
                                    <span className="text-xs text-gray-500">
                                      +{mitarbeiterTeams[m.id!].length - 2}
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <span className="text-gray-400">-</span>
                              )}
                            </TableCell>
                            <TableCell className="text-right py-2">
                              <div className="flex justify-end gap-1">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleEdit(m)}
                                  title="Bearbeiten"
                                  className="h-7 w-7 p-0"
                                >
                                  <Edit className="h-3 w-3" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleToggleActive(m)}
                                  title={m.is_active ? 'Deaktivieren' : 'Aktivieren'}
                                  className="h-7 w-7 p-0"
                                >
                                  {m.is_active ? (
                                    <PowerOff className="h-3 w-3 text-yellow-600" />
                                  ) : (
                                    <Power className="h-3 w-3 text-green-600" />
                                  )}
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleDelete(m.id!, `${m.first_name} ${m.last_name}`)}
                                  title="Löschen"
                                  className="h-7 w-7 p-0"
                                >
                                  <Trash2 className="h-3 w-3 text-red-500" />
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        );
                      })
                    ) : (
                      <TableRow>
                        <TableCell colSpan={10} className="text-center py-6">
                          Keine Mitarbeiter gefunden.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>
              
              {/* Pagination Controls */}
              {totalPages > 1 && (
                <div className="flex items-center justify-between mt-4 pt-4 border-t">
                  <div className="text-sm text-gray-600">
                    Seite {currentPage} von {totalPages} 
                    {' '}({startIndex + 1}-{Math.min(endIndex, filteredMitarbeiter.length)} von {filteredMitarbeiter.length})
                  </div>
                  
                  <div className="flex items-center gap-2">
                    <Label htmlFor="items-per-page-bottom" className="text-sm whitespace-nowrap">
                      Zeilen pro Seite:
                    </Label>
                    <div className="flex gap-1">
                      {[20, 50, 100].map((size) => (
                        <Button
                          key={size}
                          variant={itemsPerPage === size ? "default" : "outline"}
                          size="sm"
                          onClick={() => {
                            setItemsPerPage(size);
                            setCurrentPage(1);
                          }}
                          className="h-8 px-2"
                        >
                          {size}
                        </Button>
                      ))}
                      <Input
                        id="items-per-page-bottom"
                        type="number"
                        min="1"
                        value={itemsPerPage}
                        onChange={(e) => handleItemsPerPageChange(e.target.value)}
                        className="w-16 h-8"
                      />
                    </div>
                  </div>
                  
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                      disabled={currentPage === 1}
                    >
                      <ChevronLeft className="h-4 w-4 mr-1" />
                      Zurück
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                      disabled={currentPage === totalPages}
                    >
                      Weiter
                      <ChevronRight className="h-4 w-4 ml-1" />
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
      {deleteDialog}
    </>
  );
}
