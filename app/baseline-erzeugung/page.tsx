"use client";

import React, { useState, useEffect, useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { Copy, GitBranch, Filter, Loader2, Save, Trash2 } from "lucide-react";
import { fetchAPI } from "@/lib/api";
import { ProgramDTOArraySchema, ProjectDTOArraySchema, BaselineDTOArraySchema, BaselineDTOSchema } from "@/lib/types";
import { toast } from "sonner";
import { useConfirmDelete } from "@/components/ui/confirm-delete-dialog";

export default function BaselineErzeugung() {
  const { confirm: confirmDelete, dialog: deleteDialog } = useConfirmDelete();
  const [programs, setPrograms] = useState<any[]>([]);
  const [projects, setProjects] = useState<any[]>([]);
  const [baselines, setBaselines] = useState<any[]>([]);
  const [selectedProgram, setSelectedProgram] = useState<string>("");
  const [selectedProjects, setSelectedProjects] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const [deletingBaselineId, setDeletingBaselineId] = useState<string | null>(null);

  const [baselineName, setBaselineName] = useState("");
  const [activateDirectly, setActivateDirectly] = useState(false);
  const [sourceData, setSourceData] = useState<Array<[string, Record<string, number>]>>([]);

  const loadPrograms = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await fetchAPI("/api/programs?is_active=true", ProgramDTOArraySchema);
      setPrograms(data);
      if (data.length > 0 && !selectedProgram) {
        setSelectedProgram(data[0].id!);
      }
    } catch (error) {
      console.error("Fehler beim Laden der Programme:", error);
      toast.error("Fehler beim Laden der Programme");
    }
    setIsLoading(false);
  }, [selectedProgram]);

  const loadProgramData = useCallback(async () => {
    if (!selectedProgram) return;
    setIsLoading(true);
    try {
      const [projectsData, baselinesData] = await Promise.all([
        fetchAPI(`/api/projects?program_id=${selectedProgram}&is_active=true`, ProjectDTOArraySchema),
        fetchAPI(`/api/baselines?program_id=${selectedProgram}`, BaselineDTOArraySchema),
      ]);
      setProjects(projectsData);
      setBaselines(baselinesData);
      // Initially, select all projects of the program
      setSelectedProjects(projectsData.map((p: any) => p.id));
    } catch (error) {
      console.error("Fehler beim Laden der Programmdaten:", error);
      toast.error("Fehler beim Laden der Programmdaten");
    }
    setIsLoading(false);
  }, [selectedProgram]);

  useEffect(() => {
    loadPrograms();
  }, [loadPrograms]);

  useEffect(() => {
    loadProgramData();
  }, [loadProgramData]);

  const summarizeSourceData = useCallback(async () => {
    if (!selectedProgram) return;

    try {
      // Build query parameters
      const params = new URLSearchParams({ program_id: selectedProgram });

      // Fetch resource plans, cost plans, and budgets with baseline_id = null (live data)
      const [resourcePlans, costPlans, budgets] = await Promise.all([
        fetch(`/api/resource-plans-v2?${params.toString()}`).then((r) => r.json()),
        fetch(`/api/cost-plans?${params.toString()}`).then((r) => r.json()),
        fetch(`/api/budgets?${params.toString()}`).then((r) => r.json()),
      ]);

      // Filter only live data (baseline_id = null) and selected projects
      const filterLiveData = (items: any[]) =>
        items.filter((item: any) => {
          const isLive = !item.baseline_id;
          const isSelectedProject =
            selectedProjects.length === 0 ||
            selectedProjects.length === projects.length ||
            selectedProjects.includes(item.project_id);
          return isLive && isSelectedProject;
        });

      const liveResourcePlans = filterLiveData(resourcePlans);
      const liveCostPlans = filterLiveData(costPlans);
      const liveBudgets = filterLiveData(budgets);

      const summary: Record<string, Record<string, number>> = {};

      const addToSummary = (projectId: string, planType: string, amount: number) => {
        if (!summary[projectId]) {
          summary[projectId] = { "Grob/Detailplanung": 0, Sachkostenplanung: 0, Budgetplanung: 0 };
        }
        summary[projectId][planType] += amount;
      };

      liveResourcePlans.forEach((d: any) =>
        addToSummary(d.project_id, "Grob/Detailplanung", d.calculated_costs || 0)
      );
      liveCostPlans.forEach((d: any) =>
        addToSummary(d.project_id, "Sachkostenplanung", d.amount || 0)
      );
      liveBudgets.forEach((d: any) =>
        addToSummary(d.project_id, "Budgetplanung", d.amount || 0)
      );

      setSourceData(Object.entries(summary));
    } catch (error) {
      console.error("Fehler beim Zusammenfassen der Quelldaten:", error);
    }
  }, [selectedProgram, selectedProjects, projects.length]);

  useEffect(() => {
    summarizeSourceData();
  }, [summarizeSourceData]);

  const handleCreateBaseline = async () => {
    if (!baselineName || !selectedProgram) {
      toast.error("Bitte geben Sie einen Namen für die Baseline an.");
      return;
    }
    setIsCreating(true);

    try {
      await fetchAPI("/api/baselines", BaselineDTOSchema, {
        method: "POST",
        body: JSON.stringify({
          name: baselineName,
          program_id: selectedProgram,
          baseline_date: new Date().toISOString().split("T")[0],
          activate_directly: activateDirectly,
          selected_project_ids: selectedProjects,
        }),
      });

      toast.success("Baseline erfolgreich erstellt!");
      setBaselineName("");
      setActivateDirectly(false);
      loadProgramData(); // Refresh baselines list
    } catch (error) {
      console.error("Fehler beim Erstellen der Baseline:", error);
      toast.error("Fehler beim Erstellen der Baseline");
    } finally {
      setIsCreating(false);
    }
  };

  const handleDeleteBaseline = async (baselineId: string, baselineName: string) => {
    confirmDelete({
      itemName: baselineName,
      title: "Baseline löschen?",
      variant: "danger",
      onConfirm: async () => {
        setDeletingBaselineId(baselineId);
        try {
          const response = await fetch(`/api/baselines?id=${baselineId}`, {
            method: "DELETE",
          });

          if (!response.ok) {
            throw new Error("Failed to delete baseline");
          }

          toast.success("Baseline erfolgreich gelöscht");
          loadProgramData(); // Refresh baselines list
        } catch (error) {
          console.error("Fehler beim Löschen der Baseline:", error);
          toast.error("Fehler beim Löschen der Baseline");
        } finally {
          setDeletingBaselineId(null);
        }
      },
    });
  };

  return (
    <>
      <div className="min-h-screen gradient-bg p-6">
        <div className="max-w-7xl mx-auto">
          <div className="flex justify-between items-center mb-8">
            <div>
              <h1 className="text-3xl font-bold text-gray-900 mb-2 flex items-center gap-2">
                <Copy className="w-8 h-8" />
                Baseline Erzeugen
              </h1>
              <p className="text-gray-600">Planungsdaten zu einem Stichtag einfrieren und versionieren.</p>
            </div>
          </div>

          <Card className="glass-effect mb-6">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Filter className="w-5 h-5" />
                Filter
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="program-select">Programm *</Label>
                  <Select value={selectedProgram} onValueChange={setSelectedProgram} disabled={isLoading}>
                    <SelectTrigger>
                      <SelectValue placeholder="Programm auswählen..." />
                    </SelectTrigger>
                    <SelectContent>
                      {programs.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Projekte</Label>
                  <p className="text-sm text-gray-500">Für alle Projekte des Programms wird eine Baseline gezogen.</p>
                </div>
              </div>
            </CardContent>
          </Card>

          <div className="grid lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2">
              <Card className="glass-effect">
                <CardHeader>
                  <CardTitle>Übersicht der zu kopierenden Plandaten (Baseline '#')</CardTitle>
                </CardHeader>
                <CardContent>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Projekt</TableHead>
                        <TableHead>Teilplan</TableHead>
                        <TableHead className="text-right">Summe Kosten/Budget</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {isLoading ? (
                        <TableRow>
                          <TableCell colSpan={3}>
                            <Skeleton className="h-20 w-full" />
                          </TableCell>
                        </TableRow>
                      ) : sourceData.length > 0 ? (
                        sourceData.flatMap(([projectId, plans]) =>
                          Object.entries(plans).map(([planType, amount]) => (
                            <TableRow key={`${projectId}-${planType}`}>
                              <TableCell>
                                {projects.find((p) => p.id === projectId)?.name || "Unbekannt"}
                              </TableCell>
                              <TableCell>{planType}</TableCell>
                              <TableCell className="text-right font-medium">
                                CHF {amount.toLocaleString("de-CH")}
                              </TableCell>
                            </TableRow>
                          ))
                        )
                      ) : (
                        <TableRow>
                          <TableCell colSpan={3} className="text-center py-8">
                            Keine Plandaten zum Kopieren gefunden.
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            </div>

            <div>
              <Card className="glass-effect">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <GitBranch className="w-5 h-5" />
                    Neue Baseline erstellen
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="baseline-name">Name der Baseline *</Label>
                    <Input
                      id="baseline-name"
                      value={baselineName}
                      onChange={(e) => setBaselineName(e.target.value)}
                      placeholder="z.B. Baseline Q3 2024"
                    />
                  </div>
                  <div className="flex items-center space-x-2">
                    <Checkbox
                      id="activate-directly"
                      checked={activateDirectly}
                      onCheckedChange={(checked) => setActivateDirectly(checked as boolean)}
                    />
                    <Label htmlFor="activate-directly" className="cursor-pointer">
                      Direkt für alle ausgewählten Projekte aktivieren
                    </Label>
                  </div>
                  <Button
                    onClick={handleCreateBaseline}
                    disabled={isCreating || isLoading || !baselineName}
                    className="w-full"
                  >
                    {isCreating ? (
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    ) : (
                      <Save className="w-4 h-4 mr-2" />
                    )}
                    Baseline erstellen
                  </Button>
                </CardContent>
              </Card>

              <Card className="glass-effect mt-6">
                <CardHeader>
                  <CardTitle>Bestehende Baselines</CardTitle>
                </CardHeader>
                <CardContent>
                  {baselines.length > 0 ? (
                    <ul className="space-y-2">
                      {baselines.map((b) => (
                        <li key={b.id} className="flex items-center justify-between p-3 rounded-md bg-slate-100">
                          <div className="flex-1 min-w-0">
                            <p className="font-medium text-sm truncate">{b.name}</p>
                            <p className="text-xs text-gray-500">
                              {new Date(b.baseline_date).toLocaleDateString("de-CH")}
                            </p>
                          </div>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleDeleteBaseline(b.id, b.name)}
                            disabled={deletingBaselineId === b.id}
                            className="ml-2 flex-shrink-0"
                          >
                            {deletingBaselineId === b.id ? (
                              <Loader2 className="w-4 h-4 animate-spin text-red-500" />
                            ) : (
                              <Trash2 className="w-4 h-4 text-red-500" />
                            )}
                          </Button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-gray-500">Für dieses Programm gibt es noch keine Baselines.</p>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      </div>
      {deleteDialog}
    </>
  );
}
