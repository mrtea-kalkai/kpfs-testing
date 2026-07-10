"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Plus,
  Search,
  FolderOpen,
  Calendar,
  User as UserIcon,
  Edit,
  MoreVertical,
  Power,
  PowerOff,
  Star,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { format } from "date-fns";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import ProgramForm from "@/components/programs/program-form";
import { ProgramDTO, ProgramDTOSchema, ProgramDTOArraySchema, UserDTO, UserDTOSchema } from "@/lib/types";
import { toast } from "sonner";
import { fetchAPI } from "@/lib/api";
import { useOptionalUnsavedChanges } from "@/hooks/use-unsaved-changes";
import { usePermissions } from "@/hooks/use-permissions";

export default function Programme() {
  const router = useRouter();
  const { setHasUnsavedChanges } = useOptionalUnsavedChanges();
  const { isProgramLocked, assignedProgramId, canWrite } = usePermissions();
  const canWriteProgramm = canWrite("konfiguration.programm.programm");
  const [programs, setPrograms] = useState<ProgramDTO[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingProgram, setEditingProgram] = useState<ProgramDTO | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [showInactive, setShowInactive] = useState(false);
  const [currentUser, setCurrentUser] = useState<UserDTO | null>(null);

  // Track unsaved changes when form is open
  useEffect(() => {
    setHasUnsavedChanges(showForm);
  }, [showForm, setHasUnsavedChanges]);

  const refreshData = useCallback(async () => {
    setIsLoading(true);
    try {
      // Fetch with Zod validation - will throw on validation failure
      const programsData = await fetchAPI("/api/programs", ProgramDTOArraySchema);
      setPrograms(programsData);
    } catch (error) {
      console.error("Error fetching data:", error);
      toast.error(
        error instanceof Error
          ? error.message
          : "Fehler beim Laden der Daten"
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshData();
  }, [refreshData]);

  useEffect(() => {
    const fetchUser = async () => {
      try {
        const user = await fetchAPI("/api/user/me", UserDTOSchema);
        setCurrentUser(user);
      } catch (error) {
        console.error("Error fetching user:", error);
      }
    };

    fetchUser();
  }, []);

  const handleSubmit = async (programData: ProgramDTO) => {
    try {
      if (editingProgram) {
        await fetchAPI(
          `/api/programs/${editingProgram.id}`,
          ProgramDTOSchema,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(programData),
          }
        );
        toast.success("Programm aktualisiert");
      } else {
        await fetchAPI("/api/programs", ProgramDTOSchema, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(programData),
        });
        toast.success("Programm erstellt");
      }

      setShowForm(false);
      setEditingProgram(null);
      refreshData();
    } catch (error) {
      console.error("Error saving program:", error);
      throw error; // Re-throw to let form handle it
    }
  };

  const handleEdit = (program: ProgramDTO) => {
    setEditingProgram(program);
    setShowForm(true);
  };

  const handleToggleActive = async (program: ProgramDTO) => {
    try {
      await fetchAPI(`/api/programs/${program.id}`, ProgramDTOSchema, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_active: !program.is_active }),
      });

      toast.success(
        program.is_active ? "Programm deaktiviert" : "Programm aktiviert"
      );
      refreshData();
    } catch (error) {
      console.error("Error toggling program:", error);
      toast.error("Fehler beim Aktualisieren des Programmstatus");
    }
  };

  const handleSetDefault = async (programId: string) => {
    try {
      const updatedUser = await fetchAPI("/api/user/me", UserDTOSchema, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          default_program_id: currentUser?.default_program_id === programId ? null : programId
        }),
      });

      setCurrentUser(updatedUser);
      toast.success(
        currentUser?.default_program_id === programId
          ? "Standardprogramm entfernt"
          : "Als Standardprogramm festgelegt"
      );
    } catch (error) {
      console.error("Error setting default program:", error);
      toast.error("Fehler beim Festlegen des Standardprogramms");
    }
  };

  const handleCancel = () => {
    setShowForm(false);
    setEditingProgram(null);
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case "active":
        return "bg-green-100 text-green-800 border-green-200";
      case "planning":
        return "bg-blue-100 text-blue-800 border-blue-200";
      case "on_hold":
        return "bg-yellow-100 text-yellow-800 border-yellow-200";
      case "completed":
        return "bg-gray-100 text-gray-800 border-gray-200";
      case "cancelled":
        return "bg-red-100 text-red-800 border-red-200";
      default:
        return "bg-gray-100 text-gray-800 border-gray-200";
    }
  };

  const getStatusText = (status: string) => {
    switch (status) {
      case "active":
        return "Aktiv";
      case "planning":
        return "Planung";
      case "on_hold":
        return "Pausiert";
      case "completed":
        return "Abgeschlossen";
      case "cancelled":
        return "Abgebrochen";
      default:
        return status;
    }
  };

  const filteredPrograms = programs
    .filter((program) => (showInactive ? true : program.is_active))
    .filter((program) =>
      isProgramLocked && assignedProgramId
        ? program.id === assignedProgramId
        : true,
    )
    .filter(
      (program) =>
        program.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        program.program_shortcut?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        program.description?.toLowerCase().includes(searchTerm.toLowerCase())
    );

  return (
    
      <div className="min-h-screen gradient-bg p-6">
        <div className="max-w-7xl mx-auto">
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-8 gap-4">
            <div>
              <h1 className="text-3xl md:text-4xl font-bold text-gray-900 mb-2">
                Programme
              </h1>
              <p className="text-gray-600 text-lg">
                Verwalten Sie Ihre Programme und deren Projekte
              </p>
            </div>
            <Button
              onClick={() => {
                setEditingProgram(null);
                setShowForm(true);
              }}
              disabled={!canWriteProgramm}
              className="bg-green-600 hover:bg-green-700 text-white hover-lift"
            >
              <Plus className="w-5 h-5 mr-2" />
              Neues Programm
            </Button>
          </div>

          {showForm && (
            <Card className="glass-effect mb-8 hover-lift">
              <CardHeader>
                <h2 className="text-xl font-bold">
                  {editingProgram
                    ? "Programm bearbeiten"
                    : "Neues Programm erstellen"}
                </h2>
              </CardHeader>
              <CardContent>
                <ProgramForm
                  program={editingProgram}
                  onSubmit={handleSubmit}
                  onCancel={handleCancel}
                />
              </CardContent>
            </Card>
          )}

          <Card className="glass-effect mb-6">
            <CardContent className="p-6 flex flex-col md:flex-row gap-4 items-center">
              <div className="relative flex-grow w-full">
                <Search className="absolute left-3 top-3 h-4 w-4 text-gray-400" />
                <Input
                  placeholder="Programme durchsuchen (Name, Kürzel...)"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-10"
                />
              </div>
              <div className="flex items-center space-x-2">
                <Switch
                  id="show-inactive"
                  checked={showInactive}
                  onCheckedChange={setShowInactive}
                />
                <Label htmlFor="show-inactive">Inaktive anzeigen</Label>
              </div>
            </CardContent>
          </Card>

          {isLoading ? (
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <Card key={i} className="glass-effect">
                  <CardHeader>
                    <div className="flex justify-between items-start">
                      <Skeleton className="h-6 w-48" />
                      <Skeleton className="h-6 w-16 rounded-full" />
                    </div>
                  </CardHeader>
                  <CardContent>
                    <Skeleton className="h-4 w-full mb-4" />
                    <div className="space-y-2">
                      <Skeleton className="h-4 w-32" />
                      <Skeleton className="h-4 w-40" />
                      <Skeleton className="h-4 w-28" />
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : filteredPrograms.length > 0 ? (
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {filteredPrograms.map((program) => (
                  <Card
                    key={program.id}
                    className={`glass-effect hover-lift transition-all ${
                      !program.is_active ? "opacity-60 bg-gray-50" : ""
                    }`}
                  >
                    <CardHeader className="pb-3">
                      <div className="flex justify-between items-start">
                        <button
                          onClick={() => router.push(`/programme/${program.id}`)}
                          className="flex items-start gap-3 flex-1 min-w-0 group cursor-pointer text-left"
                        >
                          <div className="w-10 h-10 bg-gradient-to-r from-blue-500 to-blue-600 rounded-lg flex items-center justify-center flex-shrink-0">
                            <FolderOpen className="w-5 h-5 text-white" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <h3 className="font-bold text-gray-900 truncate group-hover:text-blue-600 transition-colors">
                              {program.name}
                            </h3>
                            <p className="text-sm text-gray-500">
                              {program.program_shortcut}
                            </p>
                          </div>
                        </button>
                        <div className="flex items-center">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="flex-shrink-0"
                            title="Als Standard festlegen"
                            onClick={() => program.id && handleSetDefault(program.id)}
                          >
                            <Star
                              className={`w-5 h-5 transition-all ${
                                currentUser?.default_program_id === program.id
                                  ? "text-yellow-400 fill-yellow-400"
                                  : "text-gray-400 hover:text-yellow-400"
                              }`}
                            />
                          </Button>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="flex-shrink-0 -mr-2"
                              >
                                <MoreVertical className="w-4 h-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem onClick={() => handleEdit(program)}>
                                <Edit className="mr-2 h-4 w-4" />
                                <span>Bearbeiten</span>
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onClick={() => handleToggleActive(program)}
                              >
                                {program.is_active ? (
                                  <>
                                    <PowerOff className="mr-2 h-4 w-4 text-red-500" />
                                    <span>Deaktivieren</span>
                                  </>
                                ) : (
                                  <>
                                    <Power className="mr-2 h-4 w-4 text-green-500" />
                                    <span>Aktivieren</span>
                                  </>
                                )}
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent>
                      <div className="flex items-center gap-2 mb-3 flex-wrap">
                        <Badge
                          className={`${getStatusColor(program.status)} border`}
                        >
                          {getStatusText(program.status)}
                        </Badge>
                        {!program.is_active && (
                          <Badge variant="destructive" className="border">
                            Inaktiv
                          </Badge>
                        )}
                      </div>
                      {program.description && (
                        <p className="text-gray-600 text-sm mb-4 h-10 line-clamp-2">
                          {program.description}
                        </p>
                      )}

                      <div className="space-y-2 text-sm">
                        {program.start_date && (
                          <div className="flex items-center gap-2 text-gray-500">
                            <Calendar className="w-4 h-4" />
                            <span>
                              {format(new Date(program.start_date), "dd.MM.yy")} -{" "}
                              {program.end_date
                                ? format(new Date(program.end_date), "dd.MM.yy")
                                : ""}
                            </span>
                          </div>
                        )}
                        {program.program_manager && (
                          <div className="flex items-center gap-2 text-gray-500">
                            <UserIcon className="w-4 h-4" />
                            <span className="truncate">
                              {program.program_manager}
                            </span>
                          </div>
                        )}
                      </div>
                    </CardContent>
                  </Card>
              ))}
            </div>
          ) : (
            <Card className="glass-effect">
              <CardContent className="text-center py-12">
                <FolderOpen className="w-16 h-16 text-gray-300 mx-auto mb-4" />
                <h3 className="text-xl font-semibold text-gray-900 mb-2">
                  {searchTerm
                    ? "Keine Programme gefunden"
                    : "Noch keine Programme"}
                </h3>
                <p className="text-gray-500 mb-6">
                  {searchTerm
                    ? "Versuchen Sie es mit anderen Suchbegriffen oder zeigen Sie inaktive Programme an."
                    : "Erstellen Sie Ihr erstes Programm, um zu beginnen."}
                </p>
                {!searchTerm && (
                  <Button
                    onClick={() => {
                      setEditingProgram(null);
                      setShowForm(true);
                    }}
                    className="bg-gradient-to-r from-blue-600 to-blue-700"
                  >
                    <Plus className="w-4 h-4 mr-2" />
                    Erstes Programm erstellen
                  </Button>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    
  );
}
