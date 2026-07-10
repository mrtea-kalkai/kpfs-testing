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
import { ProgramDTO, ProjectStatus, Priority, BudgetDTO, BudgetDTOArraySchema } from "@/lib/types";
import { fetchAPI } from "@/lib/api";
import { EmployeeCombobox } from "@/components/ui/employee-combobox";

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

interface ProgramFormProps {
  program?: ProgramDTO | null;
  onSubmit: (data: ProgramDTO) => Promise<void>;
  onCancel: () => void;
}

export default function ProgramForm({
  program,
  onSubmit,
  onCancel,
}: ProgramFormProps) {
  // Helper function to format date for input field
  const formatDateForInput = (dateString: string | null | undefined): string => {
    if (!dateString) return "";
    // Extract just the date part (YYYY-MM-DD) from ISO string
    return dateString.split("T")[0];
  };

  const [formData, setFormData] = useState<Partial<ProgramDTO>>(() => {
    if (program) {
      // Format all dates when editing an existing program
      return {
        ...program,
        start_date: formatDateForInput(program.start_date),
        end_date: formatDateForInput(program.end_date),
        initialization_start_date: formatDateForInput(program.initialization_start_date),
        initialization_end_date: formatDateForInput(program.initialization_end_date),
        execution_start_date: formatDateForInput(program.execution_start_date),
        execution_end_date: formatDateForInput(program.execution_end_date),
        closure_start_date: formatDateForInput(program.closure_start_date),
        closure_end_date: formatDateForInput(program.closure_end_date),
        deadline: formatDateForInput(program.deadline),
      };
    }

    // Default values for new program
    return {
      name: "",
      program_shortcut: "",
      description: "",
      status: "planning",
      priority: "medium",
      program_manager: "",
      pmo: "",
      total_budget: null,
      attendance_factor: null,
      daily_hours: 8.4,
      pi_cadence: 10,
      deadline: "",
      start_date: "",
      end_date: "",
      initialization_start_date: "",
      initialization_end_date: "",
      execution_start_date: "",
      execution_end_date: "",
      closure_start_date: "",
      closure_end_date: "",
    };
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [calculatedBudget, setCalculatedBudget] = useState<number>(0);

  // Load and calculate budget from Budget table
  useEffect(() => {
    const loadBudget = async () => {
      if (!program?.id) {
        setCalculatedBudget(0);
        return;
      }

      try {
        const budgets = await fetchAPI<BudgetDTO[]>("/api/budgets", BudgetDTOArraySchema);
        const programBudgets = budgets.filter(b => b.program_id === program.id);
        const total = programBudgets.reduce((sum, b) => sum + (Number(b.amount) || 0), 0);
        setCalculatedBudget(total);
      } catch (error) {
        console.error("Error loading budget:", error);
        setCalculatedBudget(0);
      }
    };

    loadBudget();
  }, [program?.id]);


  const validateDates = useCallback((data: Partial<ProgramDTO>) => {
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
        "Haupt-Start- und Enddatum des Programms sind erforderlich.";
    } else if (new Date(start_date) > new Date(end_date)) {
      newErrors.end_date =
        "Das Enddatum des Programms muss nach dem Startdatum liegen.";
    }

    // Phase-specific validations
    if (
      initialization_start_date &&
      start_date &&
      new Date(initialization_start_date).toISOString().split("T")[0] !==
        new Date(start_date).toISOString().split("T")[0]
    ) {
      newErrors.initialization_start_date =
        "Startdatum Initialisierung muss dem Programm-Startdatum entsprechen.";
    }

    if (
      closure_end_date &&
      end_date &&
      new Date(closure_end_date).toISOString().split("T")[0] !==
        new Date(end_date).toISOString().split("T")[0]
    ) {
      newErrors.closure_end_date =
        "Enddatum Programmabschluss muss dem Programm-Enddatum entsprechen.";
    }

    if (initialization_end_date) {
      if (new Date(initialization_end_date) < new Date(start_date!))
        newErrors.initialization_end_date =
          "Ende der Initialisierung kann nicht vor Programmstart liegen.";
      if (new Date(initialization_end_date) > new Date(end_date!))
        newErrors.initialization_end_date =
          "Ende der Initialisierung kann nicht nach Programmende liegen.";
    }

    if (execution_start_date) {
      if (new Date(execution_start_date) < new Date(start_date!))
        newErrors.execution_start_date =
          "Start der Durchführung kann nicht vor Programmstart liegen.";
      if (new Date(execution_start_date) > new Date(end_date!))
        newErrors.execution_start_date =
          "Start der Durchführung kann nicht nach Programmende liegen.";
    }

    if (execution_end_date) {
      if (new Date(execution_end_date) < new Date(start_date!))
        newErrors.execution_end_date =
          "Ende der Durchführung kann nicht vor Programmstart liegen.";
      if (new Date(execution_end_date) > new Date(end_date!))
        newErrors.execution_end_date =
          "Ende der Durchführung kann nicht nach Programmende liegen.";
    }

    if (closure_start_date) {
      if (new Date(closure_start_date) < new Date(start_date!))
        newErrors.closure_start_date =
          "Start des Abschlusses kann nicht vor Programmstart liegen.";
      if (new Date(closure_start_date) > new Date(end_date!))
        newErrors.closure_start_date =
          "Start des Abschlusses kann nicht nach Programmende liegen.";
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

    // Set initial synchronization if program dates are available and phase dates are not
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

  const handleChange = (field: keyof ProgramDTO, value: any) => {
    let newFormData = { ...formData, [field]: value };

    // Synchronisation zwischen Haupt-Programmdaten und Phasen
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
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateDates(formData)) {
      toast.error("Ungültige Termine", {
        description: "Bitte korrigieren Sie die Fehler in den Terminen.",
      });
      return;
    }

    const submitData: ProgramDTO = {
      ...formData,
      name: formData.name!,
      program_shortcut: formData.program_shortcut!,
      status: formData.status || "planning",
      priority: formData.priority || "medium",
      total_budget: calculatedBudget, // Use calculated budget
    };

    try {
      await onSubmit(submitData);
    } catch (error: any) {
      console.error("Fehler beim Speichern des Programms:", error);

      // Bessere Fehlermeldung basierend auf dem Fehlertyp
      if (error.message === "Network Error" || error.code === "ERR_NETWORK") {
        toast.error("Netzwerkfehler", {
          description:
            "Das Programm konnte nicht gespeichert werden. Bitte prüfen Sie Ihre Internetverbindung und versuchen Sie es erneut.",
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
          <Label htmlFor="name">Programmname *</Label>
          <Input
            id="name"
            value={formData.name || ""}
            onChange={(e) => handleChange("name", e.target.value)}
            placeholder="z.B. Digitale Transformation"
            required
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="program_shortcut">Programmkürzel *</Label>
          <Input
            id="program_shortcut"
            value={formData.program_shortcut || ""}
            onChange={(e) => handleChange("program_shortcut", e.target.value)}
            placeholder="z.B. DT-2024"
            required
          />
        </div>
      </div>

      <Tabs defaultValue="allgemein" className="w-full">
        <TabsList className="grid w-full grid-cols-2 md:grid-cols-4">
          <TabsTrigger value="allgemein">Allgemein</TabsTrigger>
          <TabsTrigger value="phasen">Phasen</TabsTrigger>
        </TabsList>
        <TabsContent value="allgemein" className="pt-6 space-y-6">
          <div className="grid md:grid-cols-2 gap-6">
            <div className="space-y-2">
              <Label htmlFor="status">Status</Label>
              <Select
                value={formData.status || "planning"}
                onValueChange={(value) => handleChange("status", value as ProjectStatus)}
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
                onValueChange={(value) => handleChange("priority", value as Priority)}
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
              <Label htmlFor="program_manager">Programmleiter</Label>
              <EmployeeCombobox
                value={formData.program_manager || ""}
                onChange={(value) => handleChange("program_manager", value)}
                placeholder="Programmleiter wählen"
                searchPlaceholder="Suche Mitarbeiter..."
                emptyText="Kein Mitarbeiter gefunden."
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="pmo">PMO</Label>
              <EmployeeCombobox
                value={formData.pmo || ""}
                onChange={(value) => handleChange("pmo", value)}
                placeholder="PMO wählen"
                searchPlaceholder="Suche Mitarbeiter..."
                emptyText="Kein Mitarbeiter gefunden."
              />
            </div>
          </div>
          <div className="grid md:grid-cols-2 gap-6">
            <div className="space-y-2">
              <Label htmlFor="attendance_factor">Anwesenheitsfaktor</Label>
              <Input
                id="attendance_factor"
                type="number"
                step="0.01"
                min="0"
                max="1"
                value={formData.attendance_factor ?? ""}
                onChange={(e) =>
                  handleChange("attendance_factor", parseFloat(e.target.value))
                }
                placeholder="z.B. 0.9 für 90%"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="daily_hours">Arbeitsstunden pro Tag</Label>
              <Input
                id="daily_hours"
                type="number"
                step="0.1"
                min="1"
                max="24"
                value={formData.daily_hours || 8.4}
                onChange={(e) =>
                  handleChange("daily_hours", parseFloat(e.target.value))
                }
                placeholder="8.4"
              />
            </div>
          </div>
          <div className="grid md:grid-cols-2 gap-6">
            <div className="space-y-2">
              <Label htmlFor="deadline">Stichtag für Monatsabschluss</Label>
              <Input
                id="deadline"
                type="date"
                value={formData.deadline || ""}
                onChange={(e) => handleChange("deadline", e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="description">Beschreibung</Label>
            <Textarea
              id="description"
              value={formData.description || ""}
              onChange={(e) => handleChange("description", e.target.value)}
              placeholder="Beschreibung des Programms..."
              rows={3}
            />
          </div>
        </TabsContent>
        <TabsContent value="phasen" className="pt-6 space-y-6">
          <PhaseSection
            title="Programm-Laufzeit (Rahmen)"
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
            title="Programminitialisierung"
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
            title="Programmdurchführung"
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
            title="Programmabschluss"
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
          {program ? "Programm aktualisieren" : "Programm erstellen"}
        </Button>
      </div>
    </form>
  );
}
