"use client";

import React, { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Settings } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { fetchAPI } from "@/lib/api";
import { ProgramDTOArraySchema } from "@/lib/types";
import { toast } from "sonner";
import ServiceTypeMappingManagement from "@/components/service-type-mapping/service-type-mapping-management";
import { usePermissions } from "@/hooks/use-permissions";

export default function LeistungsartZuordnung() {
  const { isProgramLocked, assignedProgramId } = usePermissions();
  const [programs, setPrograms] = useState<any[]>([]);
  const [selectedProgramId, setSelectedProgramId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    loadPrograms();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isProgramLocked, assignedProgramId]);

  const loadPrograms = async () => {
    setIsLoading(true);
    try {
      const programsData = await fetchAPI("/api/programs?is_active=true", ProgramDTOArraySchema);
      setPrograms(programsData || []);
      if (programsData && programsData.length > 0) {
        if (isProgramLocked && assignedProgramId && programsData.find((p: any) => p.id === assignedProgramId)) {
          setSelectedProgramId(assignedProgramId);
        } else if (!selectedProgramId) {
          setSelectedProgramId(programsData[0].id!);
        }
      }
    } catch (error) {
      console.error("Fehler beim Laden der Programme:", error);
      toast.error("Fehler beim Laden der Programme");
    }
    setIsLoading(false);
  };

  if (isLoading) {
    return (
      
        <div className="min-h-screen gradient-bg p-6">
          <div className="max-w-7xl mx-auto">
            <Skeleton className="h-48 w-full" />
          </div>
        </div>
      
    );
  }

  return (
    
      <div className="min-h-screen gradient-bg p-6">
        <div className="max-w-7xl mx-auto">
          <div className="mb-8">
            <h1 className="text-3xl font-bold text-gray-900 mb-2 flex items-center gap-2">
              <Settings className="w-8 h-8" />
              Leistungsart-Zuordnung
            </h1>
            <p className="text-gray-600">
              Zuordnung von CATS-Leistungsarten zu Standardprofilen und FTE-Typ
            </p>
          </div>

          {programs.length === 0 ? (
            <Card className="glass-effect">
              <CardContent className="p-8 text-center">
                <p className="text-gray-600">
                  Keine aktiven Programme gefunden. Bitte erstellen Sie zuerst ein Programm.
                </p>
              </CardContent>
            </Card>
          ) : (
            <>
              <Card className="glass-effect mb-6">
                <CardHeader>
                  <CardTitle>Programm auswählen</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-2">
                    <Label htmlFor="program-select">Programm</Label>
                    <Select value={selectedProgramId || ""} onValueChange={(v) => { if (!isProgramLocked) setSelectedProgramId(v); }} disabled={isProgramLocked}>
                      <SelectTrigger>
                        <SelectValue placeholder="Programm auswählen" />
                      </SelectTrigger>
                      <SelectContent>
                        {programs.map(program => (
                          <SelectItem key={program.id} value={program.id!}>
                            {program.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </CardContent>
              </Card>

              {selectedProgramId && (
                <ServiceTypeMappingManagement programId={selectedProgramId} />
              )}
            </>
          )}
        </div>
      </div>
    
  );
}
