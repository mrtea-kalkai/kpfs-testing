"use client";

import React, { useState, useEffect, useCallback } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Check, X, ShieldAlert } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { format } from "date-fns";
import { de } from "date-fns/locale";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { fetchAPI } from "@/lib/api";
import { AbsenceDTOArraySchema } from "@/lib/types";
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

export default function Abwesenheitsfreigabe() {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [pendingAbsences, setPendingAbsences] = useState<Absence[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedAbsence, setSelectedAbsence] = useState<Absence | null>(null);
  const [isRejecting, setIsRejecting] = useState(false);

  const isAdmin = currentUser?.role === 'admin';

  const loadPendingAbsences = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await fetchAPI("/api/absences?status=Eingereicht", AbsenceDTOArraySchema);
      setPendingAbsences(data);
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
        if (user.role === 'admin') {
          loadPendingAbsences();
        } else {
          setIsLoading(false);
        }
      } catch (error) {
        console.error("Nicht authentifiziert", error);
        setIsLoading(false);
      }
    };
    fetchUser();
  }, [loadPendingAbsences]);

  const handleDecision = async (absence: Absence, newStatus: string) => {
    if (!currentUser) return;

    try {
      await fetch(`/api/absences?id=${absence.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          status: newStatus,
          approved_by: currentUser.email,
          approved_date: new Date().toISOString()
        }),
      });

      toast.success(`Abwesenheit erfolgreich ${newStatus === 'Genehmigt' ? 'genehmigt' : 'abgelehnt'}!`);
      loadPendingAbsences();
      if (isRejecting) setIsRejecting(false);
      setSelectedAbsence(null);
    } catch (error) {
      console.error("Fehler beim Bearbeiten der Abwesenheit:", error);
      toast.error("Fehler beim Bearbeiten der Abwesenheit");
    }
  };

  if (isLoading) {
    return (
      
        <div className="p-6"><Skeleton className="w-full h-64" /></div>
      
    );
  }

  if (!isAdmin) {
    return (
      
        <div className="p-6 text-center">
          <div className="flex flex-col items-center gap-4">
            <ShieldAlert className="w-16 h-16 text-red-500" />
            <h2 className="text-2xl font-bold">Zugriff verweigert</h2>
            <p className="text-gray-600">Sie haben nicht die erforderlichen Berechtigungen, um diese Seite anzuzeigen.</p>
          </div>
        </div>
      
    );
  }

  return (
    
      <div className="min-h-screen gradient-bg p-6">
        <div className="max-w-5xl mx-auto">
          <h1 className="text-3xl md:text-4xl font-bold text-gray-900 mb-2">
            Abwesenheitsanträge zur Freigabe
          </h1>
          <p className="text-gray-600 text-lg mb-8">
            Überprüfen und bearbeiten Sie die eingereichten Abwesenheiten.
          </p>

          <Card className="glass-effect">
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Mitarbeiter</TableHead>
                    <TableHead>Zeitraum</TableHead>
                    <TableHead>Typ</TableHead>
                    <TableHead>Pensum</TableHead>
                    <TableHead className="text-right">Aktionen</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pendingAbsences.length > 0 ? (
                    pendingAbsences.map(absence => (
                      <TableRow key={absence.id}>
                        <TableCell className="font-medium">{absence.user_name}</TableCell>
                        <TableCell>
                          {format(new Date(absence.start_date), "dd.MM.yyyy", { locale: de })}
                          {absence.start_date !== absence.end_date && ` - ${format(new Date(absence.end_date), "dd.MM.yyyy", { locale: de })}`}
                        </TableCell>
                        <TableCell>{absence.absence_type}</TableCell>
                        <TableCell>{absence.absence_percentage}%</TableCell>
                        <TableCell className="text-right space-x-2">
                          <Button variant="outline" size="sm" onClick={() => { setSelectedAbsence(absence); setIsRejecting(true); }}>
                            <X className="w-4 h-4 mr-1 text-red-600"/> Ablehnen
                          </Button>
                          <Button size="sm" onClick={() => handleDecision(absence, "Genehmigt")} className="bg-blue-600 hover:bg-blue-700">
                            <Check className="w-4 h-4 mr-1"/> Freigeben
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))
                  ) : (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center py-8">
                        Aktuell gibt es keine offenen Anträge.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </div>

        <Dialog open={isRejecting} onOpenChange={setIsRejecting}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Antrag ablehnen</DialogTitle>
              <DialogDescription>
                Möchten Sie den Abwesenheitsantrag von <strong>{selectedAbsence?.user_name}</strong> wirklich ablehnen? Diese Aktion kann nicht rückgängig gemacht werden.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={() => setIsRejecting(false)}>Abbrechen</Button>
              <Button variant="destructive" onClick={() => selectedAbsence && handleDecision(selectedAbsence, 'Abgelehnt')}>
                Ja, Antrag ablehnen
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    
  );
}
