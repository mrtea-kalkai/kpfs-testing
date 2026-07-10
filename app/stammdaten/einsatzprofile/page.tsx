"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { Plus, Edit, Trash2, Power, PowerOff, Briefcase, Search, Settings } from "lucide-react";
import StandardCostProfileForm from "@/components/standardprofile/standard-cost-profile-form";
import CategoryManagement from "@/components/standardprofile/category-management";
import { fetchAPI, mutateAPI } from "@/lib/api";
import {
  StandardCostProfileDTO,
  StandardCostProfileDTOArraySchema,
  StandardCostProfileDTOSchema,
  StandardCostProfileCategoryDTO,
  StandardCostProfileCategoryDTOArraySchema,
  DeleteResponseDTOSchema
} from "@/lib/types";
import { toast } from "sonner";
import { useConfirmDelete } from "@/components/ui/confirm-delete-dialog";
import { useOptionalUnsavedChanges } from "@/hooks/use-unsaved-changes";

export default function Einsatzprofile() {
  const { confirm: confirmDelete, dialog: deleteDialog } = useConfirmDelete();
  const { setHasUnsavedChanges } = useOptionalUnsavedChanges();
  const [profiles, setProfiles] = useState<StandardCostProfileDTO[]>([]);
  const [categories, setCategories] = useState<StandardCostProfileCategoryDTO[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [showCategoryManagement, setShowCategoryManagement] = useState(false);
  const [editingProfile, setEditingProfile] = useState<StandardCostProfileDTO | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [showInactive, setShowInactive] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState("all");

  // Track unsaved changes when form is open
  useEffect(() => {
    setHasUnsavedChanges(showForm || showCategoryManagement);
  }, [showForm, showCategoryManagement, setHasUnsavedChanges]);

  const currentYear = new Date().getFullYear();
  const previousYear = currentYear - 1;
  const displayYears = [currentYear, previousYear];

  const loadProfiles = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await fetchAPI<StandardCostProfileDTO[]>(
        "/api/standard-profiles",
        StandardCostProfileDTOArraySchema
      );
      setProfiles(data || []);
    } catch (error) {
      console.error("Fehler beim Laden der Standardprofile:", error);
      toast.error("Die Standardprofile konnten nicht geladen werden");
    }
    setIsLoading(false);
  }, []);

  const loadCategories = useCallback(async () => {
    try {
      const data = await fetchAPI<StandardCostProfileCategoryDTO[]>(
        "/api/standard-profile-categories",
        StandardCostProfileCategoryDTOArraySchema
      );
      // Filter for active categories only
      setCategories(data.filter(c => c.is_active) || []);
    } catch (error) {
      console.error("Fehler beim Laden der Kategorien:", error);
    }
  }, []);

  useEffect(() => {
    loadProfiles();
    loadCategories();
  }, [loadProfiles, loadCategories]);

  const handleSuccess = () => {
    setShowForm(false);
    setEditingProfile(null);
    loadProfiles();
  };

  const handleEdit = (profile: StandardCostProfileDTO) => {
    setEditingProfile(profile);
    setShowForm(true);
  };

  const handleDelete = async (profile: StandardCostProfileDTO) => {
    confirmDelete({
      itemName: profile.name,
      title: "Profil löschen?",
      variant: "danger",
      onConfirm: async () => {
        try {
          await mutateAPI(
            `/api/standard-profiles/${profile.id}`,
            "DELETE",
            DeleteResponseDTOSchema
          );
          toast.success(`Das Profil "${profile.name}" wurde erfolgreich gelöscht`);
          loadProfiles();
        } catch (error) {
          console.error("Fehler beim Löschen des Profils:", error);
          toast.error("Das Profil konnte nicht gelöscht werden");
        }
      },
    });
  };

  const handleToggleActive = async (profile: StandardCostProfileDTO) => {
    try {
      await mutateAPI(
        `/api/standard-profiles/${profile.id}`,
        "PATCH",
        StandardCostProfileDTOSchema,
        { is_active: !profile.is_active } as StandardCostProfileDTO
      );
      toast.success(
        `Das Profil "${profile.name}" wurde ${profile.is_active ? 'deaktiviert' : 'aktiviert'}`
      );
      loadProfiles();
    } catch (error) {
      console.error("Fehler beim Ändern des Status:", error);
      toast.error("Der Status konnte nicht geändert werden");
    }
  };

  const handleCategoriesChanged = () => {
    loadCategories();
    loadProfiles();
  };

  const filteredProfiles = useMemo(() => {
    // Create a map for quick access to category order
    const categoryOrderMap: Record<string, number> = {};
    categories.forEach(cat => {
      categoryOrderMap[cat.name] = cat.order_index;
    });

    return profiles
      .filter(profile => showInactive ? true : profile.is_active)
      .filter(profile => selectedCategory === "all" || profile.category === selectedCategory)
      .filter(profile => {
        if (!searchTerm) return true;
        const search = searchTerm.toLowerCase();
        return (
          profile.name?.toLowerCase().includes(search) ||
          profile.internal_id?.toLowerCase().includes(search) ||
          profile.external_id?.toLowerCase().includes(search) ||
          profile.category?.toLowerCase().includes(search)
        );
      })
      .sort((a, b) => {
        // First sort by category order
        const orderA = categoryOrderMap[a.category || ""] || 999;
        const orderB = categoryOrderMap[b.category || ""] || 999;

        if (orderA !== orderB) {
          return orderA - orderB;
        }

        // Then alphabetically by name
        return (a.name || "").localeCompare(b.name || "");
      });
  }, [profiles, showInactive, selectedCategory, searchTerm, categories]);

  return (
    <>
      <div className="min-h-screen gradient-bg p-6">
        <div className="max-w-7xl mx-auto">
          <div className="flex justify-between items-center mb-8">
            <div>
              <h1 className="text-3xl font-bold text-gray-900 mb-2 flex items-center gap-2">
                <Briefcase className="w-8 h-8" />
                Einsatzprofile
              </h1>
              <p className="text-gray-600">
                Verwalten Sie die Standard-Verrechnungspreise für interne und externe Leistungsarten
              </p>
            </div>
            <div className="flex gap-3">
              <Button
                onClick={() => setShowCategoryManagement(true)}
                variant="outline"
                className="border-gray-300 hover:bg-gray-50"
              >
                <Settings className="w-4 h-4 mr-2" />
                Kategorien verwalten
              </Button>
              <Button
                onClick={() => { setEditingProfile(null); setShowForm(true); }}
                className="bg-blue-600 hover:bg-blue-700"
              >
                <Plus className="w-4 h-4 mr-2" /> Neues Profil
              </Button>
            </div>
          </div>

          {showForm && (
            <Card className="glass-effect mb-6">
              <CardHeader>
                <CardTitle>{editingProfile ? 'Profil bearbeiten' : 'Neues Profil erstellen'}</CardTitle>
              </CardHeader>
              <CardContent>
                <StandardCostProfileForm
                  profile={editingProfile}
                  onSuccess={handleSuccess}
                  onCancel={() => { setShowForm(false); setEditingProfile(null); }}
                />
              </CardContent>
            </Card>
          )}

          <Card className="glass-effect">
            <CardHeader>
              <CardTitle>Profile verwalten</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex flex-col md:flex-row gap-4 items-center mb-6">
                <div className="relative flex-grow w-full">
                  <Search className="absolute left-3 top-3 h-4 w-4 text-gray-400" />
                  <Input
                    placeholder="Profile durchsuchen (Name, ID, Kategorie...)"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="pl-10"
                  />
                </div>
                <div className="w-full md:w-64">
                  <Select value={selectedCategory} onValueChange={setSelectedCategory}>
                    <SelectTrigger>
                      <SelectValue placeholder="Kategorie wählen" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Alle Kategorien</SelectItem>
                      {categories.map(category => (
                        <SelectItem key={category.id} value={category.name}>
                          {category.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex items-center space-x-2">
                  <Switch
                    id="show-inactive-profiles"
                    checked={showInactive}
                    onCheckedChange={setShowInactive}
                  />
                  <Label htmlFor="show-inactive-profiles">Inaktive anzeigen</Label>
                </div>
              </div>

              {isLoading ? (
                <div className="space-y-4">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Skeleton key={i} className="h-12 w-full" />
                  ))}
                </div>
              ) : filteredProfiles.length > 0 ? (
                <div className="border rounded-lg overflow-x-auto">
                  <Table>
                    <TableHeader className="bg-slate-50">
                      <TableRow>
                        <TableHead className="w-[100px] py-2 text-xs">Leistungsart Intern</TableHead>
                        <TableHead className="w-[100px] py-2 text-xs">Leistungsart Extern</TableHead>
                        <TableHead className="py-2 text-xs">Profil</TableHead>
                        <TableHead className="w-[180px] py-2 text-xs">Kategorie</TableHead>
                        {displayYears.map(year => (
                          <TableHead key={year} className="text-right w-[90px] py-2 text-xs">
                            VP {year}
                          </TableHead>
                        ))}
                        <TableHead className="text-center w-[70px] py-2 text-xs">Status</TableHead>
                        <TableHead className="text-right w-[100px] py-2 text-xs">Aktionen</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredProfiles.map((profile) => (
                        <TableRow
                          key={profile.id}
                          className={`${!profile.is_active ? 'opacity-60 bg-gray-50' : ''} text-sm`}
                        >
                          <TableCell className="font-mono text-xs py-2">{profile.internal_id || '-'}</TableCell>
                          <TableCell className="font-mono text-xs py-2">{profile.external_id || '-'}</TableCell>
                          <TableCell className="font-medium text-sm py-2">{profile.name}</TableCell>
                          <TableCell className="text-xs text-gray-600 py-2">{profile.category || '-'}</TableCell>
                          {displayYears.map(year => (
                            <TableCell key={year} className="text-right font-mono text-sm py-2">
                              {profile.yearly_rates?.[year] || '-'}
                            </TableCell>
                          ))}
                          <TableCell className="text-center py-2">
                            <Badge className={`text-xs ${profile.is_active ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>
                              {profile.is_active ? 'Aktiv' : 'Inaktiv'}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right py-2">
                            <div className="flex justify-end gap-1">
                              <Button variant="ghost" size="icon" onClick={() => handleEdit(profile)} className="h-7 w-7">
                                <Edit className="w-3 h-3" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => handleToggleActive(profile)}
                                className="h-7 w-7"
                              >
                                {profile.is_active ?
                                  <PowerOff className="w-3 h-3 text-yellow-600" /> :
                                  <Power className="w-3 h-3 text-green-600" />
                                }
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => handleDelete(profile)}
                                className="h-7 w-7"
                              >
                                <Trash2 className="w-3 h-3 text-red-500" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ) : (
                <div className="text-center py-12">
                  <Briefcase className="w-16 h-16 text-gray-300 mx-auto mb-4" />
                  <h3 className="text-xl font-semibold text-gray-900 mb-2">
                    {searchTerm || selectedCategory !== "all" ? 'Keine Profile gefunden' : 'Noch keine Profile'}
                  </h3>
                  <p className="text-gray-500 mb-6">
                    {searchTerm || selectedCategory !== "all"
                      ? 'Versuchen Sie es mit anderen Suchbegriffen oder Filtern.'
                      : 'Erstellen Sie Ihr erstes Standardprofil, um zu beginnen.'
                    }
                  </p>
                  {!searchTerm && selectedCategory === "all" && (
                    <Button
                      onClick={() => { setEditingProfile(null); setShowForm(true); }}
                      className="bg-blue-600 hover:bg-blue-700"
                    >
                      <Plus className="w-4 h-4 mr-2" />
                      Erstes Profil erstellen
                    </Button>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          <CategoryManagement
            open={showCategoryManagement}
            onOpenChange={setShowCategoryManagement}
            onCategoriesChanged={handleCategoriesChanged}
          />
        </div>
      </div>
      {deleteDialog}
    </>
  );
}
