"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { AlertCircle, Database, Trash2, Sparkles, Shield } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface User {
  id: string;
  email?: string | null;
  full_name?: string | null;
  role?: string | null;
}

interface DataStatus {
  hasData: boolean;
  counts: {
    programs: number;
    projects: number;
    teams: number;
  };
}

export default function DevToolsPage() {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSeeding, setIsSeeding] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [showSeedDialog, setShowSeedDialog] = useState(false);
  const [showResetDialog, setShowResetDialog] = useState(false);
  const [dataStatus, setDataStatus] = useState<DataStatus | null>(null);

  const checkDataStatus = async () => {
    try {
      const response = await fetch("/api/devtools/check");
      const status = await response.json();
      setDataStatus(status);
    } catch (error) {
      console.error("Fehler beim Prüfen der Daten:", error);
    }
  };

  useEffect(() => {
    const loadUser = async () => {
      try {
        const response = await fetch("/api/users/me");
        if (response.ok) {
          const user = await response.json();
          setCurrentUser(user);
        } else {
          console.error("Failed to fetch user:", response.status);
          setCurrentUser(null);
        }
      } catch (error) {
        console.error("Fehler beim Laden des Benutzers:", error);
        setCurrentUser(null);
      }
      setIsLoading(false);
    };
    loadUser();
    checkDataStatus();
  }, []);

  const handleSeedData = async () => {
    setShowSeedDialog(false);
    setIsSeeding(true);
    try {
      const response = await fetch("/api/devtools/seed", {
        method: "POST",
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to seed data");
      }

      toast.success("Testdaten erfolgreich erstellt!", {
        description: `${data.summary.programs} Programm, ${data.summary.projects} Projekte, ${data.summary.actualHours} Ist-Stunden und mehr wurden erstellt.`,
      });

      console.log("Seed summary:", data.summary);

      // Reload page to update sidebar counts
      setTimeout(() => {
        window.location.reload();
      }, 1500); // Short delay to let toast show
    } catch (error) {
      console.error("Fehler beim Erstellen der Testdaten:", error);
      toast.error("Fehler beim Erstellen der Testdaten", {
        description:
          error instanceof Error ? error.message : "Unbekannter Fehler",
      });
      setIsSeeding(false);
    }
  };

  const handleResetData = async () => {
    setShowResetDialog(false);
    setIsResetting(true);
    try {
      const response = await fetch("/api/devtools/reset", {
        method: "POST",
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to reset data");
      }

      toast.success("Datenbank erfolgreich zurückgesetzt!", {
        description: "Alle Daten wurden gelöscht (Benutzer bleiben erhalten).",
      });

      // Reload page to update sidebar counts
      setTimeout(() => {
        window.location.reload();
      }, 1500); // Short delay to let toast show
    } catch (error) {
      console.error("Fehler beim Zurücksetzen der Datenbank:", error);
      toast.error("Fehler beim Zurücksetzen", {
        description:
          error instanceof Error ? error.message : "Unbekannter Fehler",
      });
      setIsResetting(false);
    }
  };

  const isAdmin = currentUser?.role === "admin";

  if (isLoading) {
    return (
      
        <div className="p-6">Laden...</div>
      
    );
  }

  if (!isAdmin) {
    return (
      
        <div className="min-h-screen gradient-bg p-6">
          <div className="max-w-7xl mx-auto">
            <Card className="glass-effect">
              <CardContent className="p-8 text-center">
                <div className="flex flex-col items-center gap-4">
                  <Shield className="w-16 h-16 text-red-500" />
                  <h2 className="text-2xl font-bold">Zugriff verweigert</h2>
                  <p className="text-gray-600">
                    Diese Seite ist nur für Administratoren zugänglich.
                  </p>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      
    );
  }

  return (
    <>
      <div className="min-h-screen gradient-bg p-6">
        <div className="max-w-4xl mx-auto">
          <div className="mb-8">
            <h1 className="text-3xl font-bold text-gray-900 mb-2 flex items-center gap-2">
              <Database className="w-8 h-8" />
              Entwickler-Tools
            </h1>
            <p className="text-gray-600">
              Datenbank-Verwaltung für Entwicklung und Testing
            </p>
            <Badge className="mt-4 bg-yellow-100 text-yellow-800 border-yellow-200">
              ⚠️ Nur für Entwicklungsumgebung
            </Badge>
          </div>

          {/* Seed Data Card */}
          <Card className="glass-effect mb-6">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-blue-600" />
                Testdaten generieren
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                <p className="text-gray-600">
                  Erstellt ein komplettes Testdaten-Set für das Jahr 2025 mit
                  realistischen deutschen Daten:
                </p>
                <ul className="text-sm text-gray-700 space-y-2 ml-4">
                  <li>
                    • <strong>1 Programm</strong> "Digitale Transformation
                    2025" mit vollständiger Planung
                  </li>
                  <li>
                    • <strong>3 Projekte</strong> (Cloud Migration, CRM
                    Platform, Security Enhancement)
                  </li>
                  <li>
                    • <strong>3 Teams</strong> mit Rollenzuweisungen
                  </li>
                  <li>
                    • <strong>4 Rollen</strong> (Solution Architect, Senior
                    Developer, QA Engineer, Scrum Master)
                  </li>
                  <li>
                    • <strong>Kostensätze</strong> für alle Rollen (CHF
                    120-180/h)
                  </li>
                  <li>
                    • <strong>2 Kostenstellen</strong> (Entwicklung,
                    Sicherheit)
                  </li>
                  <li>
                    • <strong>2 Program Increments</strong> mit je 5 Sprints (2
                    Wochen)
                  </li>
                  <li>
                    • <strong>8 Epics</strong> mit PSP-Elementen
                  </li>
                  <li>
                    • <strong>3 Mitarbeiter</strong> (intern/extern)
                  </li>
                  <li>
                    • <strong>Ressourcenplanung</strong> für das gesamte Jahr
                  </li>
                  <li>
                    • <strong>Sachmittelplanung</strong> (Lizenzen, Schulungen,
                    Beratung)
                  </li>
                  <li>
                    • <strong>Ist-Daten</strong> (Zeitbuchungen seit
                    Jahresbeginn)
                  </li>
                  <li>
                    • <strong>Budgets</strong> (Personal & Sachkosten)
                  </li>
                  <li>
                    • <strong>Service-Type Mappings</strong> für CATS-Import
                  </li>
                </ul>

                {dataStatus?.hasData && (
                  <div className="bg-orange-50 border border-orange-200 rounded-lg p-4 flex items-start gap-3 mt-4">
                    <AlertCircle className="w-5 h-5 text-orange-600 mt-0.5 flex-shrink-0" />
                    <div className="text-sm text-orange-800">
                      <p className="font-medium mb-1">⚠️ Testdaten bereits vorhanden</p>
                      <p>
                        Die Datenbank enthält bereits {dataStatus.counts.programs} Programme, {dataStatus.counts.projects} Projekte und {dataStatus.counts.teams} Teams.
                        Bitte löschen Sie zuerst die vorhandenen Daten, um Duplikate und eindeutige Schlüsselverletzungen zu vermeiden.
                      </p>
                    </div>
                  </div>
                )}

                <div className="pt-4">
                  <Button
                    onClick={() => setShowSeedDialog(true)}
                    disabled={isSeeding || dataStatus?.hasData || !dataStatus}
                    className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <Sparkles className="w-4 h-4 mr-2" />
                    {isSeeding ? "Erstelle Testdaten..." : !dataStatus ? "Prüfe Status..." : "Testdaten erstellen"}
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Reset Database Card */}
          <Card className="glass-effect border-red-200">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-red-700">
                <Trash2 className="w-5 h-5" />
                Datenbank zurücksetzen
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                <div className="bg-red-50 border border-red-200 rounded-lg p-4 flex items-start gap-3">
                  <AlertCircle className="w-5 h-5 text-red-600 mt-0.5 flex-shrink-0" />
                  <div className="text-sm text-red-800">
                    <p className="font-medium mb-1">Achtung: Unumkehrbare Aktion!</p>
                    <p>
                      Diese Aktion löscht <strong>alle</strong> Daten aus der
                      Datenbank (Programme, Projekte, Teams, Planungen,
                      Ist-Daten, etc.).
                    </p>
                  </div>
                </div>
                <p className="text-gray-600 text-sm">
                  Die <strong>Benutzertabelle bleibt erhalten</strong>, sodass
                  Sie sich weiterhin anmelden können.
                </p>
                <div className="pt-2">
                  <Button
                    onClick={() => setShowResetDialog(true)}
                    disabled={isResetting}
                    variant="destructive"
                  >
                    <Trash2 className="w-4 h-4 mr-2" />
                    {isResetting ? "Lösche Daten..." : "Alle Daten löschen"}
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Info Card */}
          <Card className="glass-effect mt-6 bg-blue-50 border-blue-200">
            <CardContent className="p-6">
              <div className="flex items-start gap-3">
                <AlertCircle className="w-5 h-5 text-blue-600 mt-0.5" />
                <div>
                  <h4 className="font-medium text-blue-900 mb-2">
                    Hinweise zur Verwendung
                  </h4>
                  <ul className="text-sm text-blue-700 space-y-1">
                    <li>
                      • Diese Tools sind nur für Entwicklungs- und
                      Testumgebungen gedacht
                    </li>
                    <li>
                      • Verwenden Sie diese Funktionen NICHT in Produktion
                    </li>
                    <li>
                      • Empfohlener Workflow: Zuerst "Alle Daten löschen", dann
                      "Testdaten erstellen"
                    </li>
                    <li>
                      • Nach dem Seeding können Sie alle Features der Anwendung
                      testen
                    </li>
                    <li>
                      • Benutzerdaten bleiben immer erhalten (Login bleibt
                      funktional)
                    </li>
                  </ul>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Seed Confirmation Dialog */}
      <Dialog open={showSeedDialog} onOpenChange={setShowSeedDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Testdaten erstellen?</DialogTitle>
            <DialogDescription>
              Dies erstellt ein komplettes Set an Testdaten für das Jahr 2025
              mit einem Programm, mehreren Projekten, Teams, Planungen und
              Ist-Daten.
              <br />
              <br />
              <strong>Hinweis:</strong> Falls bereits Daten vorhanden sind,
              sollten Sie diese zuerst löschen, um Duplikate zu vermeiden.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowSeedDialog(false)}>
              Abbrechen
            </Button>
            <Button onClick={handleSeedData} className="bg-blue-600 hover:bg-blue-700">
              <Sparkles className="w-4 h-4 mr-2" />
              Testdaten erstellen
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reset Confirmation Dialog */}
      <Dialog open={showResetDialog} onOpenChange={setShowResetDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-red-700">
              Alle Daten löschen?
            </DialogTitle>
            <DialogDescription>
              <div className="space-y-2">
                <p>
                  Diese Aktion löscht <strong>unwiderruflich</strong> alle Daten
                  aus der Datenbank:
                </p>
                <ul className="text-sm list-disc ml-5 space-y-1">
                  <li>Programme und Projekte</li>
                  <li>Teams, Rollen und Kostensätze</li>
                  <li>Planungsdaten (Ressourcen, Budgets, etc.)</li>
                  <li>Ist-Daten (Zeitbuchungen)</li>
                  <li>Alle anderen Stamm- und Bewegungsdaten</li>
                </ul>
                <p className="text-green-700 font-medium mt-2">
                  ✓ Benutzerdaten bleiben erhalten
                </p>
              </div>
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowResetDialog(false)}>
              Abbrechen
            </Button>
            <Button onClick={handleResetData} variant="destructive">
              <Trash2 className="w-4 h-4 mr-2" />
              Ja, alle Daten löschen
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
