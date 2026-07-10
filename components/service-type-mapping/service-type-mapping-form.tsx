"use client";

import React, { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Save, X } from "lucide-react";
import { fetchAPI } from "@/lib/api";
import { StandardCostProfileDTOArraySchema, ServiceTypeMappingDTOSchema } from "@/lib/types";
import { toast } from "sonner";

interface ServiceTypeMappingFormProps {
  mapping: any;
  programId: string;
  onSuccess: () => void;
  onCancel: () => void;
}

export default function ServiceTypeMappingForm({ mapping, programId, onSuccess, onCancel }: ServiceTypeMappingFormProps) {
  const [formData, setFormData] = useState(
    mapping || {
      program_id: programId,
      standard_cost_profile_id: "",
      fte_type: "extern",
      service_type: "",
      description: "",
      is_active: true,
    }
  );

  const [standardProfiles, setStandardProfiles] = useState<any[]>([]);
  const [isLoadingProfiles, setIsLoadingProfiles] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    loadStandardProfiles();
  }, []);

  const loadStandardProfiles = async () => {
    setIsLoadingProfiles(true);
    try {
      const data = await fetchAPI("/api/standard-profiles?is_active=true", StandardCostProfileDTOArraySchema);
      setStandardProfiles(data || []);
    } catch (error) {
      console.error("Fehler beim Laden der Standardprofile:", error);
      toast.error("Fehler beim Laden der Standardprofile");
    }
    setIsLoadingProfiles(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);

    try {
      if (mapping) {
        await fetchAPI(`/api/service-type-mappings?id=${mapping.id}`, ServiceTypeMappingDTOSchema, {
          method: "PATCH",
          body: JSON.stringify(formData),
        });
        toast.success("Zuordnung erfolgreich aktualisiert");
      } else {
        await fetchAPI("/api/service-type-mappings", ServiceTypeMappingDTOSchema, {
          method: "POST",
          body: JSON.stringify(formData),
        });
        toast.success("Zuordnung erfolgreich erstellt");
      }
      onSuccess();
    } catch (error) {
      console.error("Fehler beim Speichern:", error);
      toast.error("Fehler beim Speichern der Zuordnung");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleChange = (field: string, value: any) => {
    setFormData((prev: any) => ({ ...prev, [field]: value }));
  };

  const getProfileLabel = (profile: any) => {
    return `${profile.name}${profile.category ? ` (${profile.category})` : ""}`;
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4 bg-white p-6 rounded-lg border">
      <div className="grid grid-cols-2 gap-4">
        <div>
          <Label htmlFor="standard_cost_profile_id">Standardprofil *</Label>
          <Select
            value={formData.standard_cost_profile_id}
            onValueChange={(value) => handleChange("standard_cost_profile_id", value)}
            required
          >
            <SelectTrigger>
              <SelectValue placeholder="Standardprofil wählen..." />
            </SelectTrigger>
            <SelectContent>
              {isLoadingProfiles ? (
                <SelectItem value="loading" disabled>
                  Lädt Standardprofile...
                </SelectItem>
              ) : standardProfiles.length > 0 ? (
                standardProfiles.map((profile) => (
                  <SelectItem key={profile.id} value={profile.id!}>
                    {getProfileLabel(profile)}
                  </SelectItem>
                ))
              ) : (
                <SelectItem value="none" disabled>
                  Keine Standardprofile verfügbar
                </SelectItem>
              )}
            </SelectContent>
          </Select>
        </div>

        <div>
          <Label htmlFor="fte_type">FTE-Typ *</Label>
          <Select
            value={formData.fte_type}
            onValueChange={(value) => handleChange("fte_type", value)}
            required
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="intern">Intern</SelectItem>
              <SelectItem value="extern">Extern</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div>
          <Label htmlFor="service_type">Leistungsart (CATS) *</Label>
          <Input
            id="service_type"
            value={formData.service_type}
            onChange={(e) => handleChange("service_type", e.target.value)}
            placeholder="z.B. KR4001"
            required
          />
        </div>

        <div className="col-span-2">
          <Label htmlFor="description">Beschreibung</Label>
          <Textarea
            id="description"
            value={formData.description || ""}
            onChange={(e) => handleChange("description", e.target.value)}
            placeholder="Optionale Beschreibung der Zuordnung..."
            rows={3}
          />
        </div>
      </div>

      <div className="flex justify-end gap-2 pt-4">
        <Button type="button" variant="outline" onClick={onCancel} disabled={isSubmitting}>
          <X className="w-4 h-4 mr-2" />
          Abbrechen
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          <Save className="w-4 h-4 mr-2" />
          {mapping ? "Aktualisieren" : "Erstellen"}
        </Button>
      </div>
    </form>
  );
}
