"use client";

import React, { useState, useEffect, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Save, X, AlertTriangle } from "lucide-react";
import { ChfInput } from "@/components/ui/chf-input";
import { toast } from "sonner";
import { ProjectDTO, ProgramDTO, MitarbeiterDTO, MitarbeiterDTOArraySchema, BudgetDTO, BudgetDTOArraySchema } from "@/lib/types";
import { MitarbeiterCombobox } from "@/components/ui/mitarbeiter-combobox";
import { fetchAPI } from "@/lib/api";

interface PhaseSectionProps {
  title: string;
  startDate: string;
  onStartDateChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  endDate: string;
  onEndDateChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  startDateId: string;
  endDateId: string;
  errors?: Record<string, string>;
  startDateReadOnly?: boolean;
  endDateReadOnly?: boolean;
}

const PhaseSection: React.FC<PhaseSectionProps> = ({
  title,
  startDate,
  onStartDateChange,
  endDate,
  onEndDateChange,
  startDateId,
  endDateId,
  errors,
  startDateReadOnly = false,
  endDateReadOnly = false,
}) => (
  <div className="p-4 border rounded-lg">
    <h4 className="font-medium mb-4">{title}</h4>
    <div className="grid md:grid-cols-2 gap-6">
      <div className="space-y-2">
        <Label htmlFor={startDateId}>Startdatum</Label>
        <Input
          id={startDateId}
          type="date"
          value={startDate}
          onChange={onStartDateChange}
          readOnly={startDateReadOnly}
          className={startDateReadOnly ? "bg-gray-100" : ""}
        />
        {errors?.[startDateId] && (
          <p className="text-red-500 text-xs mt-1">{errors[startDateId]}</p>
        )}
      </div>
      <div className="space-y-2">
        <Label htmlFor={endDateId}>Enddatum</Label>
        <Input
          id={endDateId}
          type="date"
          value={endDate}
          onChange={onEndDateChange}
          readOnly={endDateReadOnly}
          className={endDateReadOnly ? "bg-gray-100" : ""}
        />
        {errors?.[endDateId] && (
          <p className="text-red-500 text-xs mt-1">{errors[endDateId]}</p>
        )}
      </div>
    </div>
  </div>
);

interface ProjectFormProps {
  project?: ProjectDTO | null;
  programId?: string;
  programs: ProgramDTO[];
  onSubmit: (data: ProjectDTO) => Promise<void>;
  onCancel: () => void;
  onFormChange?: (hasChanges: boolean) => void;
}

export default function ProjectForm({
  project,
  programId,
  programs,
  onSubmit,
  onCancel,
  onFormChange,
}: ProjectFormProps) {
  // Helper function to format date for input field
  const formatDateForInput = (dateString: string | null | undefined): string => {
    if (!dateString) return "";
    // Extract just the date part (YYYY-MM-DD) from ISO string
    return dateString.split("T")[0];
  };

  // Track if user has made any changes
  const [hasUserMadeChanges, setHasUserMadeChanges] = useState(false);

  const [formData, setFormData] = useState<Partial<ProjectDTO>>(() => {
    if (project) {
      // Format all dates when editing an existing project
      return {
        ...project,
        start_date: formatDateForInput(project.start_date),
        end_date: formatDateForInput(project.end_date),
        initialization_start_date: formatDateForInput(project.initialization_start_date),
        initialization_end_date: formatDateForInput(project.initialization_end_date),
        execution_start_date: formatDateForInput(project.execution_start_date),
        execution_end_date: formatDateForInput(project.execution_end_date),
        closure_start_date: formatDateForInput(project.closure_start_date),
        closure_end_date: formatDateForInput(project.closure_end_date),
      };
    }

    // Default values for new project
    return {
      name: "",
      internal_id: "",
      description: "",
      program_id: programId || "",
      project_type: "internal",
      status: "planning",
      start_date: "",
      end_date: "",
      initialization_start_date: "",
      initialization_end_date: "",
      execution_start_date: "",
      execution_end_date: "",
      closure_start_date: "",
      closure_end_date: "",
      budget: null,
      project_manager: "",
      priority: "medium",
      progress: 0,
    };
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [mitarbeiter, setMitarbeiter] = useState<MitarbeiterDTO[]>([]);
  const [calculatedBudget, setCalculatedBudget] = useState<number>(0);

  // Reset form data when project prop changes
  useEffect(() => {
    if (project) {
      // Format all dates when editing an existing project
      setFormData({
        ...project,
        start_date: formatDateForInput(project.start_date),
        end_date: formatDateForInput(project.end_date),
        initialization_start_date: formatDateForInput(project.initialization_start_date),
        initialization_end_date: formatDateForInput(project.initialization_end_date),
        execution_start_date: formatDateForInput(project.execution_start_date),
        execution_end_date: formatDateForInput(project.execution_end_date),
        closure_start_date: formatDateForInput(project.closure_start_date),
        closure_end_date: formatDateForInput(project.closure_end_date),
      });
    } else {
      // Reset to default values for new project
      setFormData({
        name: "",
        internal_id: "",
        description: "",
        program_id: programId || "",
        project_type: "internal",
        status: "planning",
        start_date: "",
        end_date: "",
        initialization_start_date: "",
        initialization_end_date: "",
        execution_start_date: "",
        execution_end_date: "",
        closure_start_date: "",
        closure_end_date: "",
        budget: null,
        project_manager: "",
        priority: "medium",
        progress: 0,
      });
    }
    // Clear errors and reset change tracking when project changes
    setErrors({});
    setHasUserMadeChanges(false);
  }, [project, programId]);

  // Notify parent when user makes changes
  useEffect(() => {
    onFormChange?.(hasUserMadeChanges);
  }, [hasUserMadeChanges, onFormChange]);

  // Load mitarbeiter
  useEffect(() => {
    const loadMitarbeiter = async () => {
      try {
        const data = await fetchAPI<MitarbeiterDTO[]>("/api/mitarbeiter", MitarbeiterDTOArraySchema);
        setMitarbeiter(data);
      } catch (error) {
        console.error("Error loading mitarbeiter:", error);
      }
    };

    loadMitarbeiter();
  }, []);

  // Load and calculate budget from Budget table
  useEffect(() => {
    const loadBudget = async () => {
      if (!project?.id) {
        setCalculatedBudget(0);
        return;
      }

      try {
        const budgets = await fetchAPI<BudgetDTO[]>("/api/budgets", BudgetDTOArraySchema);
        const projectBudgets = budgets.filter(b => b.project_id === project.id);
        const total = projectBudgets.reduce((sum, b) => sum + (Number(b.amount) || 0), 0);
        setCalculatedBudget(total);
      } catch (error) {
        console.error("Error loading budget:", error);
        setCalculatedBudget(0);
      }
    };

    loadBudget();
  }, [project?.id]);

  const validateDates = useCallback((data: Partial<ProjectDTO>) => {
    const newErrors: Record<string, string> = {};
    const {
      start_date,
      end_date,
      initialization_start_date,
      initialization_end_date,
      execution_start_date,
      execution_end_date,
      closure_start_date,
      closure_end_date,
    } = data;

    if (!start_date || !end_date) {
      newErrors.end_date =
        "Haupt-Start- und Enddatum des Projekts sind erforderlich.";
    } else if (new Date(start_date) > new Date(end_date)) {
      newErrors.end_date =
        "Das Enddatum des Projekts muss nach dem Startdatum liegen.";
    }

    // Phase-specific validations
    if (
      initialization_start_date &&
      start_date &&
      new Date(initialization_start_date).toISOString().split("T")[0] !==
        new Date(start_date).toISOString().split("T")[0]
    ) {
      newErrors.initialization_start_date =
        "Startdatum Initialisierung muss dem Projekt-Startdatum entsprechen.";
    }

    if (
      closure_end_date &&
      end_date &&
      new Date(closure_end_date).toISOString().split("T")[0] !==
        new Date(end_date).toISOString().split("T")[0]
    ) {
      newErrors.closure_end_date =
        "Enddatum Projektabschluss muss dem Projekt-Enddatum entsprechen.";
    }

    if (initialization_end_date) {
      if (new Date(initialization_end_date) < new Date(start_date!))
        newErrors.initialization_end_date =
          "Ende der Initialisierung kann nicht vor Projektstart liegen.";
      if (new Date(initialization_end_date) > new Date(end_date!))
        newErrors.initialization_end_date =
          "Ende der Initialisierung kann nicht nach Projektende liegen.";
    }

    if (execution_start_date) {
      if (new Date(execution_start_date) < new Date(start_date!))
        newErrors.execution_start_date =
          "Start der Durchführung kann nicht vor Projektstart liegen.";
      if (new Date(execution_start_date) > new Date(end_date!))
        newErrors.execution_start_date =
          "Start der Durchführung kann nicht nach Projektende liegen.";
    }

    if (execution_end_date) {
      if (new Date(execution_end_date) < new Date(start_date!))
        newErrors.execution_end_date =
          "Ende der Durchführung kann nicht vor Projektstart liegen.";
      if (new Date(execution_end_date) > new Date(end_date!))
        newErrors.execution_end_date =
          "Ende der Durchführung kann nicht nach Projektende liegen.";
    }

    if (closure_start_date) {
      if (new Date(closure_start_date) < new Date(start_date!))
        newErrors.closure_start_date =
          "Start des Abschlusses kann nicht vor Projektstart liegen.";
      if (new Date(closure_start_date) > new Date(end_date!))
        newErrors.closure_start_date =
          "Start des Abschlusses kann nicht nach Projektende liegen.";
    }

    // Cross-phase validations
    if (
      initialization_end_date &&
      execution_start_date &&
      new Date(initialization_end_date) >= new Date(execution_start_date)
    ) {
      newErrors.execution_start_date =
        "Die Durchführung muss nach der Initialisierung beginnen.";
    }
    if (
      execution_end_date &&
      closure_start_date &&
      new Date(execution_end_date) >= new Date(closure_start_date)
    ) {
      newErrors.closure_start_date =
        "Der Abschluss muss nach der Durchführung beginnen.";
    }
    if (
      execution_start_date &&
      execution_end_date &&
      new Date(execution_start_date) > new Date(execution_end_date)
    ) {
      newErrors.execution_end_date =
        "Das Enddatum der Durchführung muss nach dem Startdatum liegen.";
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  }, []);

  useEffect(() => {
    // Initial validation when form data changes
    validateDates(formData);

    // Set initial synchronization if project dates are available and phase dates are not
    setFormData((prevFormData) => {
      let updatedFormData = { ...prevFormData };
      let changed = false;

      if (prevFormData.start_date && !prevFormData.initialization_start_date) {
        updatedFormData.initialization_start_date = prevFormData.start_date;
        changed = true;
      }
      if (prevFormData.end_date && !prevFormData.closure_end_date) {
        updatedFormData.closure_end_date = prevFormData.end_date;
        changed = true;
      }

      return changed ? updatedFormData : prevFormData;
    });
  }, [formData, validateDates]);

  const handleChange = (field: keyof ProjectDTO, value: any) => {
    let newFormData = { ...formData, [field]: value };

    // Synchronisation zwischen Haupt-Projektdaten und Phasen
    if (field === "start_date") {
      newFormData.initialization_start_date = value;
    }
    if (field === "initialization_start_date") {
      newFormData.start_date = value;
    }
    if (field === "end_date") {
      newFormData.closure_end_date = value;
    }
    if (field === "closure_end_date") {
      newFormData.end_date = value;
    }

    setFormData(newFormData);
    
    // Mark that user has made changes
    setHasUserMadeChanges(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    // Validate required fields
    const newErrors: Record<string, string> = {};
    if (!formData.internal_id?.trim()) {
      newErrors.internal_id = "Projektkürzel ist erforderlich.";
    }
    
    if (!validateDates(formData)) {
      toast.error("Ungültige Termine", {
        description: "Bitte korrigieren Sie die Fehler in den Terminen.",
      });
      return;
    }
    
    // Merge date errors with field errors
    setErrors(prev => ({ ...prev, ...newErrors }));
    
    if (Object.keys(newErrors).length > 0) {
      toast.error("Fehlende Pflichtfelder", {
        description: "Bitte füllen Sie alle erforderlichen Felder aus.",
      });
      return;
    }

    const submitData: ProjectDTO = {
      ...formData,
      name: formData.name!,
      internal_id: formData.internal_id!,
      program_id: formData.program_id!,
      project_type: formData.project_type || "internal",
      status: formData.status || "planning",
      priority: formData.priority || "medium",
      progress: formData.progress || 0,
      budget: calculatedBudget, // Use calculated budget
    };

    try {
      await onSubmit(submitData);
    } catch (error: any) {
      console.error("Fehler beim Speichern des Projekts:", error);

      // Bessere Fehlermeldung basierend auf dem Fehlertyp
      if (error.message === "Network Error" || error.code === "ERR_NETWORK") {
        toast.error("Netzwerkfehler", {
          description:
            "Das Projekt konnte nicht gespeichert werden. Bitte prüfen Sie Ihre Internetverbindung und versuchen Sie es erneut.",
        });
      } else if (error.response?.status === 413) {
        toast.error("Daten zu gross", {
          description:
            "Die Daten sind zu gross. Bitte reduzieren Sie die Beschreibung oder andere Textfelder.",
        });
      } else if (error.response?.status === 400) {
        toast.error("Ungültige Daten", {
          description: "Bitte überprüfen Sie alle Eingabefelder.",
        });
      } else if (error.response?.status >= 500) {
        toast.error("Serverfehler", {
          description: "Bitte versuchen Sie es später erneut.",
        });
      } else {
        toast.error("Fehler beim Speichern", {
          description: error.message || "Unbekannter Fehler",
        });
      }

      return;
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-8">
      <div className="grid md:grid-cols-2 gap-6">
        <div className="space-y-2">
          <Label htmlFor="name">Projektname *</Label>
          <Input
            id="name"
            value={formData.name || ""}
            onChange={(e) => handleChange("name", e.target.value)}
            placeholder="z.B. Cloud Migration"
            required
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="internal_id">Projektkürzel *</Label>
          <Input
            id="internal_id"
            value={formData.internal_id || ""}
            onChange={(e) => handleChange("internal_id", e.target.value)}
            placeholder="z.B. PROJ-2024-001"
            required
          />
          {errors?.internal_id && (
            <p className="text-red-500 text-xs mt-1">{errors.internal_id}</p>
          )}
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="description">Beschreibung</Label>
        <Textarea
          id="description"
          value={formData.description || ""}
          onChange={(e) => handleChange("description", e.target.value)}
          placeholder="Beschreibung des Projekts..."
          rows={3}
        />
      </div>

      <Tabs defaultValue="allgemein" className="w-full">
        <TabsList className="grid w-full grid-cols-2 md:grid-cols-4">
          <TabsTrigger value="allgemein">Allgemein</TabsTrigger>
          <TabsTrigger value="phasen">Phasen</TabsTrigger>
        </TabsList>
        <TabsContent value="allgemein" className="pt-6 space-y-6">
          <div className="grid md:grid-cols-2 gap-6">
            <div className="space-y-2">
              <Label htmlFor="program_id">Programm *</Label>
              <Select
                value={formData.program_id || ""}
                onValueChange={(value) => handleChange("program_id", value)}
                disabled={!!project}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Programm auswählen" />
                </SelectTrigger>
                <SelectContent>
                  {programs && programs.length > 0 ? (
                    programs.map((prog) => (
                      <SelectItem key={prog.id!} value={prog.id!}>
                        {prog.name}
                      </SelectItem>
                    ))
                  ) : (
                    <SelectItem value="none" disabled>
                      Keine Programme verfügbar
                    </SelectItem>
                  )}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="project_type">Projekttyp *</Label>
              <Select
                value={formData.project_type || "internal"}
                onValueChange={(value) =>
                  handleChange("project_type", value as "internal" | "customer")
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="Projekttyp auswählen" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="internal">Internes Vorhaben</SelectItem>
                  <SelectItem value="customer">Kundenvorhaben</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid md:grid-cols-2 gap-6">
            <div className="space-y-2">
              <Label htmlFor="status">Status</Label>
              <Select
                value={formData.status || "planning"}
                onValueChange={(value) => handleChange("status", value)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Status auswählen" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="planning">Planung</SelectItem>
                  <SelectItem value="active">Aktiv</SelectItem>
                  <SelectItem value="on_hold">Pausiert</SelectItem>
                  <SelectItem value="completed">Abgeschlossen</SelectItem>
                  <SelectItem value="cancelled">Abgebrochen</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="priority">Priorität</Label>
              <Select
                value={formData.priority || "medium"}
                onValueChange={(value) => handleChange("priority", value)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Priorität auswählen" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="low">Niedrig</SelectItem>
                  <SelectItem value="medium">Mittel</SelectItem>
                  <SelectItem value="high">Hoch</SelectItem>
                  <SelectItem value="critical">Kritisch</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid md:grid-cols-2 gap-6">
            <div className="space-y-2">
              <Label htmlFor="project_manager">Projektleiter</Label>
              <MitarbeiterCombobox
                mitarbeiter={mitarbeiter}
                value={formData.project_manager || null}
                onChange={(value) => handleChange("project_manager", value || "")}
                buttonClassName="h-10"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="budget">Budget (CHF)</Label>
              <div className="relative">
                <Input
                  id="budget"
                  value={calculatedBudget.toLocaleString("de-CH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  readOnly
                  disabled
                  className="bg-gray-50 cursor-not-allowed"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-gray-500">
                  CHF
                </span>
              </div>
              <p className="text-xs text-gray-500">
                Wird automatisch aus Projekt-Budgets berechnet
              </p>
            </div>
          </div>
        </TabsContent>
        <TabsContent value="phasen" className="pt-6 space-y-6">
          <PhaseSection
            title="Projekt-Laufzeit (Rahmen)"
            startDateId="start_date"
            endDateId="end_date"
            startDate={formData.start_date || ""}
            onStartDateChange={(e) => handleChange("start_date", e.target.value)}
            endDate={formData.end_date || ""}
            onEndDateChange={(e) => handleChange("end_date", e.target.value)}
            errors={errors}
          />
          {Object.keys(errors).length > 0 && (
            <div className="flex items-center gap-2 text-sm text-red-600 p-3 bg-red-50 rounded-lg">
              <AlertTriangle className="w-4 h-4" />
              <p>
                Bitte überprüfen Sie die rot markierten Termine auf
                Überschneidungen oder ungültige Daten.
              </p>
            </div>
          )}
          <PhaseSection
            title="Initialisierung"
            startDateId="initialization_start_date"
            endDateId="initialization_end_date"
            startDate={formData.initialization_start_date || ""}
            onStartDateChange={(e) =>
              handleChange("initialization_start_date", e.target.value)
            }
            endDate={formData.initialization_end_date || ""}
            onEndDateChange={(e) =>
              handleChange("initialization_end_date", e.target.value)
            }
            errors={errors}
          />
          <PhaseSection
            title="Umsetzung"
            startDateId="execution_start_date"
            endDateId="execution_end_date"
            startDate={formData.execution_start_date || ""}
            onStartDateChange={(e) =>
              handleChange("execution_start_date", e.target.value)
            }
            endDate={formData.execution_end_date || ""}
            onEndDateChange={(e) =>
              handleChange("execution_end_date", e.target.value)
            }
            errors={errors}
          />
          <PhaseSection
            title="Abschluss"
            startDateId="closure_start_date"
            endDateId="closure_end_date"
            startDate={formData.closure_start_date || ""}
            onStartDateChange={(e) =>
              handleChange("closure_start_date", e.target.value)
            }
            endDate={formData.closure_end_date || ""}
            onEndDateChange={(e) =>
              handleChange("closure_end_date", e.target.value)
            }
            errors={errors}
          />
        </TabsContent>
      </Tabs>

      <div className="flex justify-end gap-3 pt-4 border-t">
        <Button type="button" variant="outline" onClick={onCancel}>
          <X className="w-4 h-4 mr-2" />
          Abbrechen
        </Button>
        <Button
          type="submit"
          className="bg-green-600 hover:bg-green-700 text-white"
        >
          <Save className="w-4 h-4 mr-2" />
          {project ? "Projekt aktualisieren" : "Projekt erstellen"}
        </Button>
      </div>
    </form>
  );
}
