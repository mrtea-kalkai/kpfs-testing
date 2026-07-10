"use client";

import React, { useState, useEffect, useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Plus } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { format } from "date-fns";
import { de } from "date-fns/locale";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import AbsenceForm from "@/components/absences/AbsenceForm";
import { fetchAPI } from "@/lib/api";
import { AbsenceDTOArraySchema, AbsenceDTOSchema } from "@/lib/types";
import { toast } from "sonner";

interface User {
  id: string;
  email: string;
  full_name: string;
  role: string;
}

interface Absence {
  id?: string;
  user_id: string;
  user_name: string;
  start_date: string;
  end_date: string;
  absence_percentage?: number;
  absence_type: string;
  description?: string | null;
  status: string;
  approved_by?: string | null;
  approved_date?: string | null;
}

export default function Abwesenheitsplanung() {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [absences, setAbsences] = useState<Absence[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);

  const loadData = useCallback(async (user: User) => {
    if (!user) return;
    setIsLoading(true);
    try {
      const userAbsences = await fetchAPI(`/api/absences?user_id=${user.id}`, AbsenceDTOArraySchema);
      setAbsences(userAbsences);
    } catch (error) {
      console.error("Fehler beim Laden der Abwesenheiten:", error);
      toast.error("Fehler beim Laden der Abwesenheiten");
    }
    setIsLoading(false);
  }, []);

  useEffect(() => {
    const fetchUser = async () => {
      try {
        const response = await fetch("/api/users/me");
        if (!response.ok) {
          throw new Error("Failed to fetch user");
        }
        const user: User = await response.json();
        setCurrentUser(user);
        loadData(user);
      } catch (error) {
        console.error("Nicht authentifiziert", error);
        setIsLoading(false);
      }
    };
    fetchUser();
  }, [loadData]);

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'Genehmigt': return 'bg-green-100 text-green-800 border-green-200';
      case 'Eingereicht': return 'bg-blue-100 text-blue-800 border-blue-200';
      case 'Abgelehnt': return 'bg-red-100 text-red-800 border-red-200';
      default: return 'bg-gray-100 text-gray-800 border-gray-200';
    }
  };

  const handleSubmit = async (absenceData: any) => {
    try {
      // Ensure description is null if empty string
      const payload = {
        ...absenceData,
        description: absenceData.description?.trim() || null,
      };
      await fetchAPI("/api/absences", AbsenceDTOSchema, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      toast.success("Abwesenheit erfolgreich eingereicht!");
      setShowForm(false);
      if (currentUser) {
        loadData(currentUser);
      }
    } catch (error) {
      console.error("Fehler beim Erstellen der Abwesenheit:", error);
      toast.error("Fehler beim Erstellen der Abwesenheit");
    }
  };

  if (!currentUser && !isLoading) {
    return (
      
        <div className="p-6 text-center">
          <p>Bitte melden Sie sich an, um Ihre Abwesenheiten zu verwalten.</p>
        </div>
      
    );
  }

  return (
    
      <div className="min-h-screen gradient-bg p-6">
        <div className="max-w-4xl mx-auto">
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-8 gap-4">
            <div>
              <h1 className="text-3xl md:text-4xl font-bold text-gray-900 mb-2">
                Meine Abwesenheiten
              </h1>
              <p className="text-gray-600 text-lg">
                Hier können Sie Ihre Abwesenheiten einreichen und verwalten.
              </p>
            </div>
            <Button onClick={() => setShowForm(true)} className="bg-blue-600 hover:bg-blue-700">
              <Plus className="w-5 h-5 mr-2" />
              Neue Abwesenheit melden
            </Button>
          </div>

          {showForm && currentUser && (
            <Card className="glass-effect mb-8">
              <CardHeader>
                <CardTitle>Neue Abwesenheit einreichen</CardTitle>
              </CardHeader>
              <CardContent>
                <AbsenceForm
                  onSubmit={handleSubmit}
                  onCancel={() => setShowForm(false)}
                  currentUser={currentUser}
                />
              </CardContent>
            </Card>
          )}

          <Card className="glass-effect">
            <CardHeader>
              <CardTitle>Meine Anträge</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Zeitraum</TableHead>
                    <TableHead>Typ</TableHead>
                    <TableHead>Pensum</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isLoading ? (
                    Array(3).fill(0).map((_, i) => (
                      <TableRow key={i}><TableCell colSpan={4}><Skeleton className="h-8 w-full"/></TableCell></TableRow>
                    ))
                  ) : absences.length > 0 ? (
                    absences.map(absence => (
                      <TableRow key={absence.id}>
                        <TableCell className="font-medium">
                          {format(new Date(absence.start_date), "dd.MM.yyyy", { locale: de })}
                          {absence.start_date !== absence.end_date && ` - ${format(new Date(absence.end_date), "dd.MM.yyyy", { locale: de })}`}
                        </TableCell>
                        <TableCell>{absence.absence_type}</TableCell>
                        <TableCell>{absence.absence_percentage}%</TableCell>
                        <TableCell>
                          <Badge className={`${getStatusColor(absence.status)} border`}>{absence.status}</Badge>
                        </TableCell>
                      </TableRow>
                    ))
                  ) : (
                    <TableRow>
                      <TableCell colSpan={4} className="text-center py-8">
                        Sie haben noch keine Abwesenheiten erfasst.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </div>
      </div>
    
  );
}
