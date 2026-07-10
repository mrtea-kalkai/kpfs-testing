"use client";

import React, { useState, useEffect } from "react";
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
import { Save, X } from "lucide-react";
import type { StandardCalendarEntryDTO } from "@/lib/types";

export interface StandardCalendarFormData {
  start_date: string;
  end_date: string;
  entry_type: "Feiertag" | "Abwesenheit";
  description: string;
}

interface StandardCalendarFormProps {
  entry?: StandardCalendarEntryDTO | null;
  onSubmit: (data: StandardCalendarFormData) => void | Promise<void>;
  onCancel: () => void;
}

export default function StandardCalendarForm({
  entry,
  onSubmit,
  onCancel,
}: StandardCalendarFormProps) {
  const isEdit = !!entry;
  const initialIsRange = entry ? entry.start_date !== entry.end_date : false;

  const [isDateRange, setIsDateRange] = useState<boolean>(initialIsRange);
  const [formData, setFormData] = useState<StandardCalendarFormData>(() => ({
    start_date: entry?.start_date ?? "",
    end_date: entry?.end_date ?? "",
    entry_type: (entry?.entry_type as "Feiertag" | "Abwesenheit") ?? "Feiertag",
    description: entry?.description ?? "",
  }));

  useEffect(() => {
    if (!isDateRange && formData.start_date) {
      setFormData((prev) => ({ ...prev, end_date: prev.start_date }));
    }
  }, [isDateRange, formData.start_date]);

  const handleChange = <K extends keyof StandardCalendarFormData>(
    field: K,
    value: StandardCalendarFormData[K]
  ) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const payload: StandardCalendarFormData = {
      ...formData,
      end_date: isDateRange ? formData.end_date : formData.start_date,
    };
    onSubmit(payload);
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-6 p-4 border rounded-lg bg-slate-50/50"
    >
      <div className="flex items-center space-x-4">
        <div className="flex items-center space-x-2">
          <input
            type="radio"
            id="sc-singleDay"
            name="sc-dateType"
            checked={!isDateRange}
            onChange={() => setIsDateRange(false)}
          />
          <Label htmlFor="sc-singleDay">Einzelner Tag</Label>
        </div>
        <div className="flex items-center space-x-2">
          <input
            type="radio"
            id="sc-dateRange"
            name="sc-dateType"
            checked={isDateRange}
            onChange={() => setIsDateRange(true)}
          />
          <Label htmlFor="sc-dateRange">Zeitraum</Label>
        </div>
      </div>

      <div className="grid md:grid-cols-2 gap-6">
        <div className="space-y-2">
          <Label htmlFor="sc-start_date">
            {isDateRange ? "Startdatum" : "Datum"} *
          </Label>
          <Input
            id="sc-start_date"
            type="date"
            value={formData.start_date}
            onChange={(e) => handleChange("start_date", e.target.value)}
            required
          />
        </div>
        {isDateRange && (
          <div className="space-y-2">
            <Label htmlFor="sc-end_date">Enddatum *</Label>
            <Input
              id="sc-end_date"
              type="date"
              min={formData.start_date}
              value={formData.end_date}
              onChange={(e) => handleChange("end_date", e.target.value)}
              required
            />
          </div>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor="sc-entry_type">
          Typ *
        </Label>
        <Select
          value={formData.entry_type}
          onValueChange={(value) =>
            handleChange("entry_type", value as "Feiertag" | "Abwesenheit")
          }
        >
          <SelectTrigger id="sc-entry_type">
            <SelectValue placeholder="Feiertag vs. Abwesenheit" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="Feiertag">Feiertag</SelectItem>
            <SelectItem value="Abwesenheit">Abwesenheit</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-2">
        <Label htmlFor="sc-description">Bemerkung</Label>
        <Textarea
          id="sc-description"
          value={formData.description}
          onChange={(e) => handleChange("description", e.target.value)}
          placeholder="Zusätzliche Informationen..."
        />
      </div>

      <div className="flex justify-end gap-3 pt-4 border-t">
        <Button type="button" variant="outline" onClick={onCancel}>
          <X className="w-4 h-4 mr-2" /> Abbrechen
        </Button>
        <Button type="submit">
          <Save className="w-4 h-4 mr-2" />{" "}
          {isEdit ? "Änderungen speichern" : "Antrag einreichen"}
        </Button>
      </div>
    </form>
  );
}
