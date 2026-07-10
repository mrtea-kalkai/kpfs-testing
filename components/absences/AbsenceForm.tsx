"use client";

import React, { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Save, X } from "lucide-react";

interface AbsenceFormData {
  user_id: string;
  user_name: string;
  start_date: string;
  end_date: string;
  absence_percentage: number;
  absence_type: string;
  description: string;
  status: string;
}

interface AbsenceFormProps {
  absence?: AbsenceFormData;
  onSubmit: (data: AbsenceFormData) => void | Promise<void>;
  onCancel: () => void;
  currentUser: {
    id: string;
    full_name: string;
  };
  /**
   * Latest date (YYYY-MM-DD) that may be booked ("Grenztag"). When set, the
   * date inputs cannot be set beyond this day and submission is blocked.
   */
  maxDate?: string | null;
}

export default function AbsenceForm({ absence, onSubmit, onCancel, currentUser, maxDate }: AbsenceFormProps) {
  const isNew = !absence;
  const [formData, setFormData] = useState<AbsenceFormData>(
    isNew
      ? {
          user_id: currentUser.id,
          user_name: currentUser.full_name,
          start_date: "",
          end_date: "",
          absence_percentage: 100,
          absence_type: "Abwesenheit",
          description: "",
          status: "Eingereicht",
        }
      : absence
  );

  const [isDateRange, setIsDateRange] = useState(
    !isNew && !!absence && absence.start_date !== absence.end_date,
  );

  useEffect(() => {
    if (!isDateRange && formData.start_date) {
      setFormData(prev => ({ ...prev, end_date: prev.start_date }));
    }
  }, [isDateRange, formData.start_date]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (maxDate) {
      const end = formData.start_date && !isDateRange ? formData.start_date : formData.end_date;
      const latest = end || formData.start_date;
      if (latest && latest > maxDate) {
        return;
      }
    }
    onSubmit({
      ...formData,
      // Type and percentage are no longer chosen by the user — always default.
      absence_type: "Abwesenheit",
      absence_percentage: 100,
    });
  };

  const handleChange = (field: keyof AbsenceFormData, value: string | number) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  const exceedsCutoff = (() => {
    if (!maxDate) return false;
    const end = isDateRange ? formData.end_date : formData.start_date;
    const latest = end || formData.start_date;
    return !!latest && latest > maxDate;
  })();

  return (
    <form onSubmit={handleSubmit} className="space-y-6 p-4 border rounded-lg bg-slate-50/50">
      <div className="flex items-center space-x-2">
        <input
          type="radio"
          id="singleDay"
          name="dateType"
          checked={!isDateRange}
          onChange={() => setIsDateRange(false)}
        />
        <Label htmlFor="singleDay">Einzelner Tag</Label>
        <input
          type="radio"
          id="dateRange"
          name="dateType"
          checked={isDateRange}
          onChange={() => setIsDateRange(true)}
        />
        <Label htmlFor="dateRange">Zeitraum</Label>
      </div>

      <div className="grid md:grid-cols-2 gap-6">
        <div className="space-y-2">
          <Label htmlFor="start_date">{isDateRange ? 'Startdatum' : 'Datum'} *</Label>
          <Input
            id="start_date"
            type="date"
            value={formData.start_date}
            max={maxDate ?? undefined}
            onChange={(e) => handleChange('start_date', e.target.value)}
            required
          />
        </div>
        {isDateRange && (
          <div className="space-y-2">
            <Label htmlFor="end_date">Enddatum *</Label>
            <Input
              id="end_date"
              type="date"
              min={formData.start_date}
              max={maxDate ?? undefined}
              value={formData.end_date}
              onChange={(e) => handleChange('end_date', e.target.value)}
              required
            />
          </div>
        )}
      </div>

      {maxDate && (
        <p className="text-xs text-gray-500">
          Abwesenheiten können nur bis zum {" "}
          <span className="font-medium">
            {(() => {
              const [y, m, d] = maxDate.split("-");
              return `${d}.${m}.${y}`;
            })()}
          </span>{" "}
          geplant werden.
        </p>
      )}
      {exceedsCutoff && (
        <p className="text-xs text-red-600 font-medium">
          Das gewählte Datum liegt nach dem Grenztag und kann nicht gebucht
          werden.
        </p>
      )}

      <div className="space-y-2">
        <Label htmlFor="description">Bemerkung</Label>
        <Textarea
          id="description"
          value={formData.description}
          onChange={(e) => handleChange('description', e.target.value)}
          placeholder="Zusätzliche Informationen..."
        />
      </div>

      <div className="flex justify-end gap-3 pt-4 border-t">
        <Button type="button" variant="outline" onClick={onCancel}>
          <X className="w-4 h-4 mr-2" /> Abbrechen
        </Button>
        <Button type="submit" disabled={exceedsCutoff}>
          <Save className="w-4 h-4 mr-2" /> {isNew ? "Antrag einreichen" : "Änderungen speichern"}
        </Button>
      </div>
    </form>
  );
}
