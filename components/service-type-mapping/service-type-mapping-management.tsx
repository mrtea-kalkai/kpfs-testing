"use client";

import React, { useState, useEffect, useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Plus, Edit, Power, PowerOff, Settings } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { fetchAPI } from "@/lib/api";
import { ServiceTypeMappingDTOArraySchema, ServiceTypeMappingDTOSchema, StandardCostProfileDTOArraySchema } from "@/lib/types";
import { toast } from "sonner";
import ServiceTypeMappingForm from "./service-type-mapping-form";

interface ServiceTypeMappingManagementProps {
  programId: string;
}

export default function ServiceTypeMappingManagement({ programId }: ServiceTypeMappingManagementProps) {
  const [mappings, setMappings] = useState<any[]>([]);
  const [standardProfiles, setStandardProfiles] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingMapping, setEditingMapping] = useState<any>(null);

  const loadMappings = useCallback(async () => {
    setIsLoading(true);
    try {
      const [mappingsData, profilesData] = await Promise.all([
        fetchAPI(`/api/service-type-mappings?program_id=${programId}`, ServiceTypeMappingDTOArraySchema),
        fetchAPI("/api/standard-profiles?is_active=true", StandardCostProfileDTOArraySchema)
      ]);
      setMappings(mappingsData);
      setStandardProfiles(profilesData);
    } catch (error) {
      console.error("Error loading mappings:", error);
      toast.error("Fehler beim Laden der Zuordnungen");
    } finally {
      setIsLoading(false);
    }
  }, [programId]);

  useEffect(() => {
    loadMappings();
  }, [loadMappings]);

  const handleAction = () => {
    setShowForm(false);
    setEditingMapping(null);
    loadMappings();
  };

  const handleEdit = (mapping: any) => {
    setEditingMapping(mapping);
    setShowForm(true);
  };

  const handleToggleActive = async (mapping: any) => {
    try {
      await fetchAPI(`/api/service-type-mappings?id=${mapping.id}`, ServiceTypeMappingDTOSchema, {
        method: "PATCH",
        body: JSON.stringify({ is_active: !mapping.is_active }),
      });
      toast.success("Status erfolgreich geändert");
      loadMappings();
    } catch (error) {
      console.error("Error toggling mapping:", error);
      toast.error("Fehler beim Ändern des Status");
    }
  };

  const getProfileName = (profileId: string | null | undefined) => {
    if (!profileId) return "Unbekanntes Profil";
    const profile = standardProfiles.find(p => p.id === profileId);
    return profile ? profile.name : "Unbekanntes Profil";
  };

  return (
    <Card className="glass-effect">
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="flex items-center gap-2">
          <Settings className="w-5 h-5" />
          Leistungsart-Zuordnung
        </CardTitle>
        <Button
          onClick={() => {
            setEditingMapping(null);
            setShowForm(true);
          }}
        >
          <Plus className="w-4 h-4 mr-2" /> Zuordnung anlegen
        </Button>
      </CardHeader>
      <CardContent>
        <div className="mb-4 p-4 bg-blue-50 rounded-lg border-l-4 border-blue-400">
          <p className="text-sm text-blue-700">
            <strong>Hinweis:</strong> Diese Zuordnungen werden für die Ableitung von Standardprofil und FTE-Typ
            aus den CATS-Leistungsarten bei der Ist-Daten-Integration verwendet.
          </p>
        </div>

        {showForm && (
          <div className="mb-8">
            <h3 className="text-lg font-semibold mb-4">
              {editingMapping ? "Zuordnung bearbeiten" : "Neue Zuordnung erstellen"}
            </h3>
            <ServiceTypeMappingForm
              mapping={editingMapping}
              programId={programId}
              onSuccess={handleAction}
              onCancel={() => {
                setShowForm(false);
                setEditingMapping(null);
              }}
            />
          </div>
        )}

        <div className="border rounded-lg overflow-hidden">
          <Table>
            <TableHeader className="bg-slate-50">
              <TableRow>
                <TableHead>Leistungsart (CATS)</TableHead>
                <TableHead>Standardprofil</TableHead>
                <TableHead>FTE-Typ</TableHead>
                <TableHead>Beschreibung</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Aktionen</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                Array(3)
                  .fill(0)
                  .map((_, i) => (
                    <TableRow key={i}>
                      <TableCell colSpan={6}>
                        <Skeleton className="h-8 w-full" />
                      </TableCell>
                    </TableRow>
                  ))
              ) : mappings.length > 0 ? (
                mappings.map((mapping) => (
                  <TableRow key={mapping.id}>
                    <TableCell className="font-mono">{mapping.service_type}</TableCell>
                    <TableCell>{getProfileName(mapping.standard_cost_profile_id)}</TableCell>
                    <TableCell>
                      <Badge
                        variant={mapping.fte_type === "intern" ? "default" : "secondary"}
                        className={
                          mapping.fte_type === "intern"
                            ? "bg-green-100 text-green-800 border-green-200"
                            : "bg-blue-100 text-blue-800 border-blue-200"
                        }
                      >
                        {mapping.fte_type || "-"}
                      </Badge>
                    </TableCell>
                    <TableCell>{mapping.description || "-"}</TableCell>
                    <TableCell>
                      <Badge variant={mapping.is_active ? "default" : "destructive"} className={mapping.is_active ? "bg-green-500 hover:bg-green-600" : ""}>
                        {mapping.is_active ? "Aktiv" : "Inaktiv"}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button variant="ghost" size="icon" onClick={() => handleEdit(mapping)}>
                        <Edit className="w-4 h-4" />
                      </Button>
                      <Button variant="ghost" size="icon" onClick={() => handleToggleActive(mapping)}>
                        {mapping.is_active ? (
                          <PowerOff className="w-4 h-4 text-red-500" />
                        ) : (
                          <Power className="w-4 h-4 text-green-500" />
                        )}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-8">
                    Noch keine Leistungsart-Zuordnungen für dieses Programm angelegt.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
}
