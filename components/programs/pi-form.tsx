"use client";

import React, { useState, useMemo, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Save, X, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import {
  ProgramIncrementDTO,
  SprintDTO,
  ProgramDTO,
} from "@/lib/types";
import { mutateAPI } from "@/lib/api";
import {
  ProgramIncrementDTOSchema,
  SprintDTOSchema,
} from "@/lib/types";
import { format, addWeeks, addDays } from "date-fns";

interface PIFormProps {
  pi: ProgramIncrementDTO | null;
  programId: string;
  program?: ProgramDTO | null;
  sprints: SprintDTO[];
  programIncrements?: ProgramIncrementDTO[];
  onSuccess: () => void;
  onCancel: () => void;
  onOverlapWarning?: (message: string) => void;
}

const piRangesOverlap = (
  aStart: string,
  aEnd: string,
  bStart: string,
  bEnd: string
): boolean => {
  const as = new Date(aStart).getTime();
  const ae = new Date(aEnd).getTime();
  const bs = new Date(bStart).getTime();
  const be = new Date(bEnd).getTime();
  if ([as, ae, bs, be].some((v) => Number.isNaN(v))) return false;
  return !(ae < bs || be < as);
};

const DEFAULT_NUMBER_OF_SPRINTS = 5;
const DEFAULT_SPRINT_CADENCE_IN_WEEKS = 2;

// Calculate correct PI end date: it must match the end of the last sprint.
// Given a start date, number of sprints, and sprint length in weeks,
// end date = start + (numberOfSprints * cadenceInWeeks) weeks - 1 day.
const computePIEndDate = (
  startDate: Date,
  numberOfSprints: number,
  cadenceInWeeks: number
): Date => {
  const totalWeeks = numberOfSprints * cadenceInWeeks;
  return addDays(addWeeks(startDate, totalWeeks), -1);
};

export default function PIForm({
  pi,
  programId,
  program,
  sprints,
  programIncrements = [],
  onSuccess,
  onCancel,
  onOverlapWarning,
}: PIFormProps) {
  const formatDateForInput = (dateString: string | null | undefined): string => {
    if (!dateString) return "";
    return dateString.split("T")[0];
  };

  const [formData, setFormData] = useState<Partial<ProgramIncrementDTO>>(() => {
    if (pi) {
      return {
        ...pi,
        start_date: formatDateForInput(pi.start_date),
        end_date: formatDateForInput(pi.end_date),
      };
    }

    return {
      name: "",
      start_date: "",
      end_date: "",
    };
  });
  const [errors, setErrors] = useState<Record<string, string>>({});

  const [numberOfSprints, setNumberOfSprints] = useState<number>(
    DEFAULT_NUMBER_OF_SPRINTS
  );
  const [sprintCadenceInWeeks, setSprintCadenceInWeeks] = useState<number>(
    DEFAULT_SPRINT_CADENCE_IN_WEEKS
  );

  const sprintsForThisPIExist = useMemo(() => {
    if (!pi || !sprints) return false;
    return sprints.some((sprint) => sprint.program_increment_id === pi.id);
  }, [pi, sprints]);

  // Keep end date in sync with start + number of sprints + cadence (only when creating new PI)
  useEffect(() => {
    if (pi) return; // only when creating
    if (!formData.start_date) return;
    if (!Number.isFinite(numberOfSprints) || numberOfSprints < 1) return;
    if (!Number.isFinite(sprintCadenceInWeeks) || sprintCadenceInWeeks < 1)
      return;

    const startDate = new Date(formData.start_date);
    if (isNaN(startDate.getTime())) return;

    const endDate = computePIEndDate(
      startDate,
      numberOfSprints,
      sprintCadenceInWeeks
    );

    const newEndDate = format(endDate, "yyyy-MM-dd");
    if (newEndDate !== formData.end_date) {
      setFormData((prev) => ({ ...prev, end_date: newEndDate }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formData.start_date, numberOfSprints, sprintCadenceInWeeks, pi]);

  const handleChange = (field: string, value: string) => {
    setFormData({ ...formData, [field]: value });
  };

  const isWithinProgram = (start: string, end: string): boolean => {
    if (!program?.start_date || !program?.end_date) return true;
    const s = new Date(start).getTime();
    const e = new Date(end).getTime();
    const ps = new Date(program.start_date).getTime();
    const pe = new Date(program.end_date).getTime();
    return s >= ps && e <= pe;
  };

  const outOfProgramRange = useMemo(() => {
    if (!formData.start_date || !formData.end_date) return false;
    return !isWithinProgram(formData.start_date, formData.end_date);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formData.start_date, formData.end_date, program]);

  const validate = (): boolean => {
    const newErrors: Record<string, string> = {};
    if (!formData.name) newErrors.name = "Name ist erforderlich.";
    if (!formData.start_date)
      newErrors.start_date = "Startdatum ist erforderlich.";
    if (!formData.end_date) newErrors.end_date = "Enddatum ist erforderlich.";
    if (
      formData.start_date &&
      formData.end_date &&
      new Date(formData.start_date) > new Date(formData.end_date)
    ) {
      newErrors.end_date = "Enddatum muss nach dem Startdatum liegen.";
    }

    if (!pi) {
      if (!Number.isFinite(numberOfSprints) || numberOfSprints < 1) {
        newErrors.number_of_sprints =
          "Die Anzahl der Sprints muss mindestens 1 betragen.";
      }
      if (!Number.isFinite(sprintCadenceInWeeks) || sprintCadenceInWeeks < 1) {
        newErrors.sprint_cadence =
          "Die Sprint-Kadenz muss mindestens 1 Woche betragen.";
      }
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;

    // Validierung: PI-Zeiträume dürfen sich innerhalb desselben Programms nicht überschneiden
    if (formData.start_date && formData.end_date) {
      const overlappingPI = programIncrements.find((other) => {
        if (!other?.start_date || !other?.end_date) return false;
        // sich selbst beim Bearbeiten ausschliessen
        if (pi?.id && other.id === pi.id) return false;
        // nur PIs desselben Programms berücksichtigen
        if (other.program_id && other.program_id !== programId) return false;
        return piRangesOverlap(
          formData.start_date as string,
          formData.end_date as string,
          other.start_date,
          other.end_date
        );
      });

      if (overlappingPI) {
        const formatRange = (s: string, e: string) =>
          `${format(new Date(s), "dd.MM.yyyy")} – ${format(
            new Date(e),
            "dd.MM.yyyy"
          )}`;

        const message =
          `Program Increments dürfen sich zeitlich nicht überschneiden. ` +
          `Der gewählte Zeitraum (${formatRange(
            formData.start_date as string,
            formData.end_date as string
          )}) ` +
          `überlappt mit "${overlappingPI.name}" (${formatRange(
            overlappingPI.start_date,
            overlappingPI.end_date
          )}). Bitte wählen Sie einen anderen Zeitraum.`;

        if (onOverlapWarning) {
          onOverlapWarning(message);
        } else {
          toast.warning("PI-Zeiträume überschneiden sich", {
            description: message,
          });
        }
        return;
      }
    }

    const submitData: ProgramIncrementDTO = {
      ...formData,
      program_id: programId,
    } as ProgramIncrementDTO;

    let createdPI: ProgramIncrementDTO | null = null;

    try {
      if (pi?.id) {
        await mutateAPI(
          `/api/program-increments/${pi.id}`,
          "PATCH",
          ProgramIncrementDTOSchema,
          submitData
        );
        toast.success(`PI aktualisiert`, {
          description: `Das Program Increment "${formData.name}" wurde erfolgreich aktualisiert.`,
        });
      } else {
        createdPI = await mutateAPI(
          `/api/program-increments`,
          "POST",
          ProgramIncrementDTOSchema,
          submitData
        );
        toast.success(`PI erstellt`, {
          description: `Das Program Increment "${formData.name}" wurde erfolgreich erstellt.`,
        });
      }

      if (createdPI) {
        const piNumberMatch = createdPI.name.match(/\d+(\.\d+)?/);
        const trimmedPiName = (createdPI.name || "").trim();

        const buildSprintName = (index: number): string => {
          if (piNumberMatch) {
            return `Sprint ${piNumberMatch[0]}.${index}`;
          }
          if (trimmedPiName.length > 0) {
            return `Sprint ${trimmedPiName} - ${index}`;
          }
          return `Sprint ${index}`;
        };

        const sprintsToCreate: Partial<SprintDTO>[] = [];
        let currentStartDate = new Date(createdPI.start_date);

        for (let i = 1; i <= numberOfSprints; i++) {
          const sprintEndDate = addDays(
            addWeeks(currentStartDate, sprintCadenceInWeeks),
            -1
          );

          sprintsToCreate.push({
            name: buildSprintName(i),
            program_increment_id: createdPI.id,
            start_date: format(currentStartDate, "yyyy-MM-dd"),
            end_date: format(sprintEndDate, "yyyy-MM-dd"),
            is_active: true,
          });

          currentStartDate = addDays(sprintEndDate, 1);
        }

        if (sprintsToCreate.length > 0) {
          let createdSprintCount = 0;
          const failedSprintNames: string[] = [];

          for (const sprintData of sprintsToCreate) {
            try {
              await mutateAPI(
                `/api/sprints`,
                "POST",
                SprintDTOSchema,
                sprintData as SprintDTO
              );
              createdSprintCount += 1;
            } catch (sprintError) {
              console.error(
                `Fehler beim Erstellen des Sprints "${sprintData.name}":`,
                sprintError
              );
              failedSprintNames.push(sprintData.name ?? "(unbenannt)");
            }
          }

          if (createdSprintCount > 0 && failedSprintNames.length === 0) {
            toast.success("Sprints generiert", {
              description: `${createdSprintCount} Sprints wurden für ${createdPI.name} erstellt.`,
            });
          } else if (createdSprintCount > 0 && failedSprintNames.length > 0) {
            toast.warning("Sprints teilweise erstellt", {
              description: `${createdSprintCount} von ${sprintsToCreate.length} Sprints wurden erstellt. Fehlgeschlagen: ${failedSprintNames.join(", ")}`,
            });
          } else if (createdSprintCount === 0) {
            toast.error("Sprint-Generierung fehlgeschlagen", {
              description:
                "Das PI wurde erstellt, aber es konnten keine Sprints angelegt werden. Bitte versuchen Sie es erneut oder legen Sie die Sprints manuell an.",
            });
          }
        }
      }

      onSuccess();
    } catch (error) {
      console.error("Fehler beim Speichern des PIs:", error);
      toast.error("Fehler", {
        description: "Das PI konnte nicht gespeichert werden.",
      });
      if (createdPI) {
        onSuccess();
      }
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-6 p-4 border rounded-lg bg-gray-50/50"
    >
      {outOfProgramRange && (
        <div className="flex items-start gap-2 p-3 rounded-md border border-red-300 bg-red-50">
          <AlertTriangle className="w-4 h-4 text-red-600 mt-0.5" />
          <div className="text-sm text-red-800">
            Der gewählte PI-Zeitraum liegt ausserhalb der Programmdauer (
            {program?.start_date
              ? format(new Date(program.start_date), "dd.MM.yyyy")
              : "?"}{" "}
            -{" "}
            {program?.end_date
              ? format(new Date(program.end_date), "dd.MM.yyyy")
              : "?"}
            ).
          </div>
        </div>
      )}

      <div className="grid md:grid-cols-3 gap-6">
        <div className="space-y-2">
          <Label htmlFor="name">PI-Name *</Label>
          <Input
            id="name"
            value={formData.name || ""}
            onChange={(e) => handleChange("name", e.target.value)}
            placeholder="z.B. PI 24.3"
            required
          />
          {errors.name && (
            <p className="text-red-500 text-xs mt-1">{errors.name}</p>
          )}
        </div>
        <div className="space-y-2">
          <Label htmlFor="start_date">Startdatum *</Label>
          <Input
            id="start_date"
            type="date"
            value={formData.start_date || ""}
            onChange={(e) => handleChange("start_date", e.target.value)}
            required
          />
          {errors.start_date && (
            <p className="text-red-500 text-xs mt-1">{errors.start_date}</p>
          )}
          {!pi && (
            <p className="text-xs text-gray-500">
              Das Enddatum wird automatisch aus Startdatum, Anzahl Sprints und
              Sprint-Kadenz berechnet (entspricht dem Ende des letzten Sprints).
            </p>
          )}
        </div>
        <div className="space-y-2">
          <Label htmlFor="end_date">Enddatum *</Label>
          <Input
            id="end_date"
            type="date"
            value={formData.end_date || ""}
            onChange={(e) => handleChange("end_date", e.target.value)}
            required
            readOnly={!pi}
            className={!pi ? "bg-gray-100 cursor-not-allowed" : ""}
          />
          {errors.end_date && (
            <p className="text-red-500 text-xs mt-1">{errors.end_date}</p>
          )}
        </div>
      </div>

      {!pi && (
        <div className="space-y-4 pt-4 border-t">
          <div className="grid md:grid-cols-2 gap-6 p-4 border rounded-lg bg-white">
            <div className="space-y-2">
              <Label htmlFor="number-of-sprints">Anzahl Sprints *</Label>
              <Input
                id="number-of-sprints"
                type="number"
                min={1}
                value={Number.isFinite(numberOfSprints) ? numberOfSprints : ""}
                onChange={(e) => {
                  const parsed = parseInt(e.target.value, 10);
                  setNumberOfSprints(Number.isNaN(parsed) ? 0 : parsed);
                }}
              />
              <p className="text-xs text-gray-600">
                Anzahl der Sprints, die für dieses PI generiert werden sollen
                (mindestens 1).
              </p>
              {errors.number_of_sprints && (
                <p className="text-red-500 text-xs mt-1">
                  {errors.number_of_sprints}
                </p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="sprint-cadence">Sprint-Kadenz (in Wochen) *</Label>
              <Input
                id="sprint-cadence"
                type="number"
                min={1}
                value={
                  Number.isFinite(sprintCadenceInWeeks)
                    ? sprintCadenceInWeeks
                    : ""
                }
                onChange={(e) => {
                  const parsed = parseInt(e.target.value, 10);
                  setSprintCadenceInWeeks(Number.isNaN(parsed) ? 0 : parsed);
                }}
              />
              <p className="text-xs text-gray-600">
                Dauer eines Sprints in Wochen (Standard: 2 Wochen).
              </p>
              {errors.sprint_cadence && (
                <p className="text-red-500 text-xs mt-1">
                  {errors.sprint_cadence}
                </p>
              )}
            </div>
            <div className="md:col-span-2">
              <p className="text-sm text-blue-700">
                Sprints werden automatisch benannt: Enthält der PI-Name eine
                Nummer (z.B. <strong>PI 24.1</strong>), ergibt sich{" "}
                <strong>Sprint 24.1.1</strong>, <strong>Sprint 24.1.2</strong>{" "}
                usw. Enthält der PI-Name keine Nummer (z.B.{" "}
                <strong>Planung Phase A</strong>), werden die Sprints nach dem
                Schema <strong>Sprint {"<PI-Name>"} - 1</strong>,{" "}
                <strong>Sprint {"<PI-Name>"} - 2</strong> angelegt. Sprints
                werden unabhängig vom PI-Namen zuverlässig erstellt.
              </p>
            </div>
          </div>
        </div>
      )}

      {pi && sprintsForThisPIExist && (
        <div className="border rounded-lg p-4 bg-gray-50">
          <p className="text-sm text-gray-700">
            Sprints für dieses PI können im Reiter &quot;Sprints&quot; verwaltet
            werden.
          </p>
        </div>
      )}

      <div className="flex justify-end gap-3 pt-4 border-t">
        <Button type="button" variant="outline" onClick={onCancel}>
          <X className="w-4 h-4 mr-2" />
          Abbrechen
        </Button>
        <Button type="submit">
          <Save className="w-4 h-4 mr-2" />
          {pi ? "PI aktualisieren" : "PI erstellen"}
        </Button>
      </div>
    </form>
  );
}
