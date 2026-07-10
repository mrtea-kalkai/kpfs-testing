"use client";

import React, { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Save, X, Plus, Trash2 } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { fetchAPI, mutateAPI } from "@/lib/api";
import { StandardCostProfileDTO, StandardCostProfileDTOSchema, StandardCostProfileCategoryDTO, StandardCostProfileCategoryDTOArraySchema } from "@/lib/types";
import { toast } from "sonner";

interface StandardCostProfileFormProps {
  profile: StandardCostProfileDTO | null;
  onSuccess: () => void;
  onCancel: () => void;
}

// Form state type that allows string | number for yearly_rates (for input fields)
interface FormState {
  id?: string;
  internal_id?: string | null;
  external_id?: string | null;
  name?: string;
  category?: string | null;
  default_fte_type?: string;
  yearly_rates?: Record<string, string | number>;
  is_active?: boolean;
  created_date?: string;
  updated_date?: string;
}

export default function StandardCostProfileForm({ profile, onSuccess, onCancel }: StandardCostProfileFormProps) {
  const currentYear = new Date().getFullYear();

  const getInitialYearlyRates = (): Record<string, string | number> => {
    if (profile?.yearly_rates && Object.keys(profile.yearly_rates).length > 0) {
      return profile.yearly_rates;
    }
    return {
      [currentYear]: "",
      [currentYear + 1]: "",
      [currentYear + 2]: ""
    };
  };

  const [formData, setFormData] = useState<FormState>(() => {
    if (profile) {
      return profile;
    }
    return {
      internal_id: "",
      external_id: "",
      name: "",
      category: "",
      default_fte_type: "extern",
      yearly_rates: getInitialYearlyRates(),
      is_active: true
    };
  });

  const [categories, setCategories] = useState<StandardCostProfileCategoryDTO[]>([]);

  useEffect(() => {
    loadCategories();
  }, []);

  const loadCategories = async () => {
    try {
      const data = await fetchAPI<StandardCostProfileCategoryDTO[]>(
        "/api/standard-profile-categories",
        StandardCostProfileCategoryDTOArraySchema
      );
      // Filter for active categories only
      setCategories(data.filter(c => c.is_active));
    } catch (error) {
      console.error("Fehler beim Laden der Kategorien:", error);
    }
  };

  const handleChange = (field: keyof FormState, value: any) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  const handleYearRateChange = (year: string, value: string) => {
    setFormData(prev => ({
      ...prev,
      yearly_rates: {
        ...prev.yearly_rates,
        [year]: value === '' ? '' : parseFloat(value) || 0
      }
    }));
  };

  const addYear = () => {
    const existingYears = Object.keys(formData.yearly_rates || {}).map(Number);
    const newYear = existingYears.length > 0 ? Math.max(...existingYears) + 1 : currentYear + 1;
    handleYearRateChange(String(newYear), "");
  };

  const removeYear = (year: string) => {
    setFormData(prev => {
      const newRates = { ...prev.yearly_rates };
      delete newRates[year];
      return { ...prev, yearly_rates: newRates };
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!formData.name) {
      toast.error("Bitte geben Sie einen Profilnamen ein");
      return;
    }

    try {
      const cleanedRates: Record<string, number> = {};
      // Filter out empty or invalid rates before submission
      Object.entries(formData.yearly_rates || {}).forEach(([year, rate]) => {
        if (rate !== '' && rate !== null && rate !== undefined && !isNaN(parseFloat(String(rate)))) {
          cleanedRates[year] = parseFloat(String(rate));
        }
      });

      const submitData: StandardCostProfileDTO = {
        ...formData,
        yearly_rates: cleanedRates
      } as StandardCostProfileDTO;

      if (profile?.id) {
        await mutateAPI(
          `/api/standard-profiles/${profile.id}`,
          "PATCH",
          StandardCostProfileDTOSchema,
          submitData
        );
        toast.success("Profil aktualisiert");
      } else {
        await mutateAPI(
          "/api/standard-profiles",
          "POST",
          StandardCostProfileDTOSchema,
          submitData
        );
        toast.success("Profil erstellt");
      }
      onSuccess();
    } catch (error) {
      console.error("Fehler beim Speichern des Profils:", error);
      toast.error("Das Profil konnte nicht gespeichert werden");
    }
  };

  const sortedYears = Object.keys(formData.yearly_rates || {}).map(Number).sort((a, b) => b - a);

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="grid md:grid-cols-2 gap-6">
        <div className="space-y-2">
          <Label htmlFor="name">Profilname *</Label>
          <Input
            id="name"
            value={formData.name}
            onChange={(e) => handleChange('name', e.target.value)}
            required
            placeholder="z.B. Senior Entwickler"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="category">Kategorie</Label>
          <Select
            value={formData.category || ""}
            onValueChange={(value) => handleChange('category', value)}
          >
            <SelectTrigger>
              <SelectValue placeholder="Kategorie wählen" />
            </SelectTrigger>
            <SelectContent>
              {categories.map(cat => (
                <SelectItem key={cat.id} value={cat.name}>
                  {cat.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-gray-500">Wählen Sie eine Kategorie aus der Liste oder lassen Sie das Feld leer</p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="internal_id">Interne Leistungsart-ID</Label>
          <Input
            id="internal_id"
            value={formData.internal_id || ""}
            onChange={(e) => handleChange('internal_id', e.target.value)}
            placeholder="z.B. KR4001"
          />
          <p className="text-xs text-gray-500">Optionale ID für interne Leistungsart</p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="external_id">Externe Leistungsart-ID</Label>
          <Input
            id="external_id"
            value={formData.external_id || ""}
            onChange={(e) => handleChange('external_id', e.target.value)}
            placeholder="z.B. KR5001"
          />
          <p className="text-xs text-gray-500">Optionale ID für externe Leistungsart</p>
        </div>
        <div className="space-y-2 md:col-span-2">
          <Label htmlFor="default_fte_type">Standard FTE-Typ</Label>
          <Select
            value={formData.default_fte_type || "extern"}
            onValueChange={(value) => handleChange('default_fte_type', value)}
          >
            <SelectTrigger>
              <SelectValue placeholder="FTE-Typ wählen" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="intern">Intern</SelectItem>
              <SelectItem value="extern">Extern</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-xs text-gray-500">
            Wird verwendet, wenn keine spezifische Kostenstelle für eine generische Rolle gewählt ist
          </p>
        </div>
      </div>

      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <Label>Verrechnungspreise pro Jahr</Label>
          <Button type="button" variant="outline" size="sm" onClick={addYear}>
            <Plus className="w-4 h-4 mr-2" />
            Jahr hinzufügen
          </Button>
        </div>

        <div className="grid md:grid-cols-3 gap-4">
          {sortedYears.map(year => (
            <div key={year} className="space-y-2 p-4 border rounded-lg">
              <div className="flex items-center justify-between">
                <Label htmlFor={`year-${year}`}>VP {year}</Label>
                {Object.keys(formData.yearly_rates || {}).length > 1 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => removeYear(String(year))}
                    className="h-6 w-6"
                  >
                    <Trash2 className="w-3 h-3 text-red-500" />
                  </Button>
                )}
              </div>
              <Input
                id={`year-${year}`}
                type="number"
                step="0.01"
                value={formData.yearly_rates?.[year] ?? ""}
                onChange={(e) => handleYearRateChange(String(year), e.target.value)}
                placeholder="CHF"
              />
            </div>
          ))}
        </div>
        <p className="text-xs text-gray-500">
          Geben Sie die Verrechnungspreise (CHF/Stunde) für jedes Jahr ein
        </p>
      </div>

      <div className="flex justify-end gap-3 pt-4 border-t">
        <Button type="button" variant="outline" onClick={onCancel}>
          <X className="w-4 h-4 mr-2" />
          Abbrechen
        </Button>
        <Button type="submit" className="bg-blue-600 hover:bg-blue-700">
          <Save className="w-4 h-4 mr-2" />
          {profile ? 'Aktualisieren' : 'Erstellen'}
        </Button>
      </div>
    </form>
  );
}
