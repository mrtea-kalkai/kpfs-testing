"use client";

import React, { useState, useEffect, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Save, X, Plus, Trash2 } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Combobox } from "@/components/ui/combobox";
import { Badge } from "@/components/ui/badge";
import { mutateAPI, fetchAPI } from "@/lib/api";
import { MitarbeiterDTO, MitarbeiterDTOSchema, KostenstellenTarifDTO, KostenstellenTarifDTOArraySchema } from "@/lib/types";
import {
  DEPARTEMENTE,
  getVerwaltungseinheitOptions,
} from "@/lib/departemente-config";
import { toast } from "sonner";

interface MitarbeiterFormProps {
  mitarbeiter: MitarbeiterDTO | null;
  onSuccess: () => void;
  onCancel: () => void;
}

// Helper function to derive Anstellung from Personalnummer
function deriveAnstellungFromPersonalnummer(personalNumber: string): string | null {
  if (!personalNumber) return null;
  const firstChar = personalNumber.charAt(0);
  if (firstChar === '8') return 'intern';
  if (firstChar === '6') return 'extern';
  return null;
}

export default function MitarbeiterForm({ mitarbeiter, onSuccess, onCancel }: MitarbeiterFormProps) {
  const currentYear = new Date().getFullYear();
  const isEditMode = !!mitarbeiter;

  const [formData, setFormData] = useState<Partial<MitarbeiterDTO>>(() => {
    if (mitarbeiter) {
      return {
        ...mitarbeiter,
        departement: mitarbeiter.departement || "EFD",
        verwaltungseinheit: mitarbeiter.verwaltungseinheit || "BIT",
      };
    }
    return {
      personal_number: "",
      last_name: "",
      first_name: "",
      email: "",
      anstellung: "",
      supplier: "",
      departement: "EFD",
      verwaltungseinheit: "BIT",
      cost_centers: {
        [currentYear]: ""
      },
    };
  });

  const [kostenstellenOptions, setKostenstellenOptions] = useState<{value: string; label: string}[]>([]);
  const [newYear, setNewYear] = useState(currentYear + 1);

  // Derive anstellung from personal_number
  const derivedAnstellung = useMemo(() => {
    return deriveAnstellungFromPersonalnummer(formData.personal_number || "");
  }, [formData.personal_number]);

  // Get verwaltungseinheit options – show ALL Verwaltungseinheiten,
  // not just the ones associated with the currently selected Departement,
  // so the list matches the (unfiltered) filter dropdown on the
  // Mitarbeiter overview page.
  const verwaltungseinheitOptions = useMemo(() => {
    return getVerwaltungseinheitOptions();
  }, []);

  useEffect(() => {
    loadKostenstellen();
  }, []);

  const loadKostenstellen = async () => {
    try {
      const data = await fetchAPI<KostenstellenTarifDTO[]>(
        "/api/kostenstellen",
        KostenstellenTarifDTOArraySchema
      );

      // Create options array for dropdown
      const options = data
        .filter(kst => kst.is_active)
        .map(kst => ({
          value: kst.id!,
          label: `${kst.cost_center_id} - ${kst.name}`
        }));
      setKostenstellenOptions(options);
    } catch (error) {
      console.error("Error loading kostenstellen:", error);
      toast.error("Fehler beim Laden der Kostenstellen");
    }
  };

  const handleChange = (field: keyof MitarbeiterDTO, value: unknown) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  const handleCostCenterChange = (year: string, value: string) => {
    setFormData(prev => ({
      ...prev,
      cost_centers: {
        ...prev.cost_centers,
        [year]: value
      }
    }));
  };

  const handleAddYear = () => {
    if (newYear) {
      setFormData(prev => ({
        ...prev,
        cost_centers: {
          ...prev.cost_centers,
          [newYear]: ""
        }
      }));
      setNewYear(newYear + 1);
    }
  };

  const handleRemoveYear = (year: string) => {
    setFormData(prev => {
      const updatedCostCenters = { ...prev.cost_centers };
      delete updatedCostCenters[year];
      return { ...prev, cost_centers: updatedCostCenters };
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    try {
      const cleanedCostCenters: Record<string, string> = {};
      Object.entries(formData.cost_centers || {}).forEach(([year, costCenterId]) => {
        if (costCenterId && costCenterId.trim() !== '') {
          cleanedCostCenters[year] = costCenterId;
        }
      });

      const submitData: MitarbeiterDTO = {
        ...formData,
        cost_centers: cleanedCostCenters
      } as MitarbeiterDTO;

      if (mitarbeiter?.id) {
        await mutateAPI(
          `/api/mitarbeiter/${mitarbeiter.id}`,
          "PATCH",
          MitarbeiterDTOSchema,
          submitData
        );
        toast.success("Mitarbeiter aktualisiert");
      } else {
        await mutateAPI(
          "/api/mitarbeiter",
          "POST",
          MitarbeiterDTOSchema,
          submitData
        );
        toast.success("Mitarbeiter erstellt");
      }
      onSuccess();
    } catch (error) {
      console.error("Error saving mitarbeiter:", error);
      toast.error("Fehler beim Speichern des Mitarbeiters");
    }
  };

  const sortedYears = Object.keys(formData.cost_centers || {}).sort((a, b) => parseInt(a) - parseInt(b));

  return (
    <Card className="glass-effect mb-6">
      <form onSubmit={handleSubmit}>
        <CardHeader>
          <CardTitle>{isEditMode ? 'Mitarbeiter bearbeiten' : 'Neuen Mitarbeiter anlegen'}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="grid md:grid-cols-2 gap-6">
            <div className="space-y-2">
              <Label htmlFor="personal_number">Personalnummer *</Label>
              <Input
                id="personal_number"
                value={formData.personal_number}
                onChange={(e) => handleChange('personal_number', e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="anstellung">Anstellung</Label>
              <div className="flex items-center h-10 px-3 bg-gray-100 border rounded-md">
                {derivedAnstellung ? (
                  <Badge
                    className={`${
                      derivedAnstellung === 'intern'
                        ? 'bg-green-100 text-green-800 border-green-200'
                        : 'bg-blue-100 text-blue-800 border-blue-200'
                    }`}
                  >
                    {derivedAnstellung === 'intern' ? 'Intern' : 'Extern'}
                  </Badge>
                ) : (
                  <span className="text-gray-500 text-sm">Wird aus Personalnummer abgeleitet (8=Intern, 6=Extern)</span>
                )}
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="last_name">Name *</Label>
              <Input
                id="last_name"
                value={formData.last_name}
                onChange={(e) => handleChange('last_name', e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="first_name">Vorname *</Label>
              <Input
                id="first_name"
                value={formData.first_name}
                onChange={(e) => handleChange('first_name', e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="departement">Departement *</Label>
              <Select
                value={formData.departement || "EFD"}
                onValueChange={(value) => handleChange('departement', value)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Departement wählen" />
                </SelectTrigger>
                <SelectContent>
                  {DEPARTEMENTE.map(dep => (
                    <SelectItem key={dep.kuerzel} value={dep.kuerzel}>
                      {dep.kuerzel} – {dep.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="verwaltungseinheit">Verwaltungseinheit *</Label>
              <Select
                value={formData.verwaltungseinheit || "BIT"}
                onValueChange={(value) => handleChange('verwaltungseinheit', value)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Verwaltungseinheit wählen" />
                </SelectTrigger>
                <SelectContent>
                  {verwaltungseinheitOptions.map(option => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="email">E-Mail Adresse</Label>
              <Input
                id="email"
                type="email"
                value={formData.email || ""}
                onChange={(e) => handleChange('email', e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="supplier">Funktion</Label>
              <Input
                id="supplier"
                value={formData.supplier || ""}
                onChange={(e) => handleChange('supplier', e.target.value)}
                placeholder="z.B. Entwickler, Projektleiter, Architekt..."
              />
            </div>
          </div>

          <div className="border-t pt-6">
            <h3 className="text-lg font-semibold mb-4">Kostenstellen-Zuordnung</h3>

            {sortedYears.length > 0 && (
              <div className="grid md:grid-cols-3 gap-4 mb-4">
                {sortedYears.map(year => (
                  <div key={year} className="space-y-2 p-4 border rounded-lg bg-gray-50">
                    <div className="flex items-center justify-between mb-2">
                      <Label htmlFor={`cost-center-${year}`} className="font-medium">Jahr {year}</Label>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => handleRemoveYear(year)}
                        className="h-6 w-6 text-red-500 hover:text-red-700 hover:bg-red-50"
                        title="Jahr entfernen"
                      >
                        <Trash2 className="w-3 h-3" />
                      </Button>
                    </div>
                    <Combobox
                      options={kostenstellenOptions}
                      value={formData.cost_centers?.[year] || ""}
                      onChange={(value) => handleCostCenterChange(year, value)}
                      placeholder="Kostenstelle wählen"
                      searchPlaceholder="Kostenstelle suchen..."
                      emptyText="Keine Kostenstelle gefunden"
                    />
                  </div>
                ))}
              </div>
            )}

            <div className="border-t pt-4">
              <Label className="text-sm font-medium mb-2 block">Weiteres Jahr hinzufügen</Label>
              <div className="flex gap-2">
                <div className="w-32">
                  <Input
                    type="number"
                    value={newYear}
                    onChange={(e) => setNewYear(parseInt(e.target.value))}
                    placeholder="Jahr"
                    min="2020"
                    max="2099"
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleAddYear}
                  disabled={!newYear}
                >
                  <Plus className="w-4 h-4 mr-2" />
                  Jahr hinzufügen
                </Button>
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t">
            <Button type="button" variant="outline" onClick={onCancel}>
              <X className="w-4 h-4 mr-2" /> Abbrechen
            </Button>
            <Button type="submit" className="bg-blue-600 hover:bg-blue-700">
              <Save className="w-4 h-4 mr-2" /> {isEditMode ? 'Speichern' : 'Erstellen'}
            </Button>
          </div>
        </CardContent>
      </form>
    </Card>
  );
}
