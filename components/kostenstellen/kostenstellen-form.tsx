"use client";

import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Save, X, Plus, Trash2 } from "lucide-react";
import { mutateAPI } from "@/lib/api";
import { KostenstellenTarifDTO, KostenstellenTarifDTOSchema } from "@/lib/types";
import { toast } from "sonner";

interface KostenstellenFormProps {
  kostenstelle: KostenstellenTarifDTO | null;
  onSuccess: () => void;
  onCancel: () => void;
}

export default function KostenstellenForm({ kostenstelle, onSuccess, onCancel }: KostenstellenFormProps) {
  const currentYear = new Date().getFullYear();

  // Initialisiere yearly_rates mit 3 Jahren (aktuelles + 2 zukünftige)
  const getInitialYearlyRates = (): Record<string, number> => {
    if (kostenstelle?.yearly_rates) {
      return kostenstelle.yearly_rates;
    }
    return {};
  };

  const [formData, setFormData] = useState<Partial<KostenstellenTarifDTO>>(() => {
    if (kostenstelle) {
      return kostenstelle;
    }
    return {
      cost_center_id: "",
      name: "",
      main_department: "",
      fte_type: "intern",
      yearly_rates: {
        [currentYear]: 0,
        [currentYear + 1]: 0,
        [currentYear + 2]: 0
      },
      is_active: true
    };
  });

  const [newYear, setNewYear] = useState(currentYear + 3);
  const [newRate, setNewRate] = useState("");

  const handleChange = (field: keyof KostenstellenTarifDTO, value: any) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  const handleAddRate = () => {
    if (newYear && newRate && !isNaN(parseFloat(newRate))) {
      setFormData(prev => ({
        ...prev,
        yearly_rates: {
          ...prev.yearly_rates,
          [newYear]: parseFloat(newRate)
        }
      }));
      setNewYear(newYear + 1);
      setNewRate("");
    }
  };

  const handleRemoveRate = (year: string) => {
    setFormData(prev => {
      const updatedRates = { ...prev.yearly_rates };
      delete updatedRates[year];
      return { ...prev, yearly_rates: updatedRates };
    });
  };

  const handleYearRateChange = (year: string, value: string) => {
    setFormData(prev => ({
      ...prev,
      yearly_rates: {
        ...prev.yearly_rates,
        [year]: value === '' ? 0 : parseFloat(value) || 0
      }
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    try {
      // Bereinige yearly_rates: Entferne leere Werte und Nullen
      const cleanedRates: Record<string, number> = {};
      Object.entries(formData.yearly_rates || {}).forEach(([year, rate]) => {
        if (rate !== null && rate !== undefined && rate !== 0) {
          cleanedRates[year] = typeof rate === 'number' ? rate : parseFloat(rate as string);
        }
      });

      const submitData: KostenstellenTarifDTO = {
        ...formData,
        yearly_rates: cleanedRates
      } as KostenstellenTarifDTO;

      if (kostenstelle?.id) {
        await mutateAPI(
          `/api/kostenstellen/${kostenstelle.id}`,
          "PATCH",
          KostenstellenTarifDTOSchema,
          submitData
        );
        toast.success("Kostenstelle aktualisiert");
      } else {
        await mutateAPI(
          "/api/kostenstellen",
          "POST",
          KostenstellenTarifDTOSchema,
          submitData
        );
        toast.success("Kostenstelle erstellt");
      }
      onSuccess();
    } catch (error) {
      console.error("Error saving kostenstelle:", error);
      toast.error("Fehler beim Speichern der Kostenstelle");
    }
  };

  const sortedYears = Object.keys(formData.yearly_rates || {}).sort((a, b) => parseInt(a) - parseInt(b));

  return (
    <Card className="glass-effect mb-6">
      <form onSubmit={handleSubmit}>
        <CardHeader>
          <CardTitle>
            {kostenstelle ? 'Kostenstelle bearbeiten' : 'Neue Kostenstelle anlegen'}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="grid md:grid-cols-2 gap-6">
            <div className="space-y-2">
              <Label htmlFor="cost_center_id">Kostenstellen-ID *</Label>
              <Input
                id="cost_center_id"
                value={formData.cost_center_id}
                onChange={(e) => handleChange('cost_center_id', e.target.value)}
                required
                placeholder="z.B. KST001"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="name">Name *</Label>
              <Input
                id="name"
                value={formData.name}
                onChange={(e) => handleChange('name', e.target.value)}
                required
                placeholder="z.B. IT-Abteilung"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="main_department">Hauptabteilung *</Label>
              <Input
                id="main_department"
                value={formData.main_department}
                onChange={(e) => handleChange('main_department', e.target.value)}
                required
                placeholder="z.B. Technologie"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="fte_type">Anstellung *</Label>
              <Select
                value={formData.fte_type || "intern"}
                onValueChange={(value) => handleChange('fte_type', value)}
                required
              >
                <SelectTrigger>
                  <SelectValue placeholder="Anstellung wählen" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="intern">Intern</SelectItem>
                  <SelectItem value="extern">Extern</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-gray-500">
                Bestimmt, ob Mitarbeiter dieser Kostenstelle intern oder extern sind
              </p>
            </div>
          </div>

          <div className="border-t pt-6">
            <h3 className="text-lg font-semibold mb-4">Jährliche Tarife</h3>

            {sortedYears.length > 0 && (
              <div className="grid md:grid-cols-3 gap-4 mb-4">
                {sortedYears.map(year => (
                  <div key={year} className="space-y-2 p-4 border rounded-lg bg-gray-50">
                    <div className="flex items-center justify-between mb-2">
                      <Label htmlFor={`year-${year}`} className="font-medium">Jahr {year}</Label>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => handleRemoveRate(year)}
                        className="h-6 w-6 text-red-500 hover:text-red-700 hover:bg-red-50"
                        title="Jahr entfernen"
                      >
                        <Trash2 className="w-3 h-3" />
                      </Button>
                    </div>
                    <div className="relative">
                      <Input
                        id={`year-${year}`}
                        type="number"
                        step="0.01"
                        value={formData.yearly_rates?.[year] || ""}
                        onChange={(e) => handleYearRateChange(year, e.target.value)}
                        placeholder="0.00"
                        className="pr-12"
                      />
                      <div className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-500 text-sm pointer-events-none">
                        CHF
                      </div>
                    </div>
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
                <div className="flex-1 relative">
                  <Input
                    type="number"
                    step="0.01"
                    value={newRate}
                    onChange={(e) => setNewRate(e.target.value)}
                    placeholder="Tarif"
                    className="pr-12"
                  />
                  <div className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-500 text-sm pointer-events-none">
                    CHF
                  </div>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleAddRate}
                  disabled={!newYear || !newRate}
                >
                  <Plus className="w-4 h-4 mr-2" />
                  Hinzufügen
                </Button>
              </div>
              <p className="text-xs text-gray-500 mt-2">
                Fügen Sie beliebige Jahre mit ihren Tarifen hinzu
              </p>
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t">
            <Button type="button" variant="outline" onClick={onCancel}>
              <X className="w-4 h-4 mr-2" /> Abbrechen
            </Button>
            <Button type="submit" className="bg-blue-600 hover:bg-blue-700">
              <Save className="w-4 h-4 mr-2" />
              {kostenstelle ? 'Speichern' : 'Erstellen'}
            </Button>
          </div>
        </CardContent>
      </form>
    </Card>
  );
}
