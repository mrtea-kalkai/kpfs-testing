"use client";

import React, { useState, useEffect, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Plus, Edit, Trash2, Power, PowerOff, Save, X, ChevronUp, ChevronDown } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { fetchAPI, mutateAPI } from "@/lib/api";
import { StandardCostProfileCategoryDTO, StandardCostProfileCategoryDTOSchema, StandardCostProfileCategoryDTOArraySchema, DeleteResponseDTOSchema } from "@/lib/types";
import { toast } from "sonner";
import { useConfirmDelete } from "@/components/ui/confirm-delete-dialog";

interface CategoryManagementProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCategoriesChanged?: () => void;
}

export default function CategoryManagement({ open, onOpenChange, onCategoriesChanged }: CategoryManagementProps) {
  const { confirm: confirmDelete, dialog: deleteDialog } = useConfirmDelete();
  const [categories, setCategories] = useState<StandardCostProfileCategoryDTO[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [editingCategory, setEditingCategory] = useState<StandardCostProfileCategoryDTO | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [formData, setFormData] = useState<Partial<StandardCostProfileCategoryDTO>>({
    name: "",
    order_index: 0,
    description: "",
    is_active: true
  });

  const loadCategories = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await fetchAPI<StandardCostProfileCategoryDTO[]>(
        "/api/standard-profile-categories",
        StandardCostProfileCategoryDTOArraySchema
      );
      setCategories(data);
    } catch (error) {
      console.error("Fehler beim Laden der Kategorien:", error);
      toast.error("Fehler beim Laden der Kategorien");
    }
    setIsLoading(false);
  }, []);

  useEffect(() => {
    if (open) {
      loadCategories();
    }
  }, [open, loadCategories]);

  const handleEdit = (category: StandardCostProfileCategoryDTO) => {
    setEditingCategory(category);
    setFormData({
      name: category.name,
      order_index: category.order_index,
      description: category.description || "",
      is_active: category.is_active
    });
    setShowForm(true);
  };

  const handleDelete = async (category: StandardCostProfileCategoryDTO) => {
    confirmDelete({
      itemName: category.name,
      title: "Kategorie löschen?",
      variant: "danger",
      onConfirm: async () => {
        try {
          await mutateAPI(
            `/api/standard-profile-categories/${category.id}`,
            "DELETE",
            DeleteResponseDTOSchema
          );
          toast.success("Kategorie erfolgreich gelöscht");
          await loadCategories();
          if (onCategoriesChanged) onCategoriesChanged();
        } catch (error) {
          console.error("Fehler beim Löschen der Kategorie:", error);
          toast.error("Fehler beim Löschen der Kategorie");
        }
      },
    });
  };

  const handleToggleActive = async (category: StandardCostProfileCategoryDTO) => {
    try {
      await mutateAPI(
        `/api/standard-profile-categories/${category.id}`,
        "PATCH",
        StandardCostProfileCategoryDTOSchema,
        { is_active: !category.is_active } as StandardCostProfileCategoryDTO
      );
      toast.success(
        `Kategorie wurde erfolgreich ${!category.is_active ? 'aktiviert' : 'deaktiviert'}`
      );
      await loadCategories();
      if (onCategoriesChanged) onCategoriesChanged();
    } catch (error) {
      console.error("Fehler beim Ändern des Status:", error);
      toast.error("Fehler beim Ändern des Status");
    }
  };

  const handleMoveUp = async (category: StandardCostProfileCategoryDTO, index: number) => {
    if (index === 0) return;
    const prevCategory = categories[index - 1];

    try {
      await Promise.all([
        mutateAPI(
          `/api/standard-profile-categories/${category.id}`,
          "PATCH",
          StandardCostProfileCategoryDTOSchema,
          { order_index: prevCategory.order_index } as StandardCostProfileCategoryDTO
        ),
        mutateAPI(
          `/api/standard-profile-categories/${prevCategory.id}`,
          "PATCH",
          StandardCostProfileCategoryDTOSchema,
          { order_index: category.order_index } as StandardCostProfileCategoryDTO
        )
      ]);
      await loadCategories();
      if (onCategoriesChanged) onCategoriesChanged();
    } catch (error) {
      console.error("Fehler beim Verschieben:", error);
      toast.error("Fehler beim Verschieben");
    }
  };

  const handleMoveDown = async (category: StandardCostProfileCategoryDTO, index: number) => {
    if (index === categories.length - 1) return;
    const nextCategory = categories[index + 1];

    try {
      await Promise.all([
        mutateAPI(
          `/api/standard-profile-categories/${category.id}`,
          "PATCH",
          StandardCostProfileCategoryDTOSchema,
          { order_index: nextCategory.order_index } as StandardCostProfileCategoryDTO
        ),
        mutateAPI(
          `/api/standard-profile-categories/${nextCategory.id}`,
          "PATCH",
          StandardCostProfileCategoryDTOSchema,
          { order_index: category.order_index } as StandardCostProfileCategoryDTO
        )
      ]);
      await loadCategories();
      if (onCategoriesChanged) onCategoriesChanged();
    } catch (error) {
      console.error("Fehler beim Verschieben:", error);
      toast.error("Fehler beim Verschieben");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    try {
      if (editingCategory) {
        await mutateAPI(
          `/api/standard-profile-categories/${editingCategory.id}`,
          "PATCH",
          StandardCostProfileCategoryDTOSchema,
          formData as StandardCostProfileCategoryDTO
        );
        toast.success("Kategorie aktualisiert");
      } else {
        const maxOrder = categories.length > 0 ? Math.max(...categories.map(c => c.order_index)) : 0;
        await mutateAPI(
          "/api/standard-profile-categories",
          "POST",
          StandardCostProfileCategoryDTOSchema,
          { ...formData, order_index: maxOrder + 10 } as StandardCostProfileCategoryDTO
        );
        toast.success("Kategorie erstellt");
      }

      setShowForm(false);
      setEditingCategory(null);
      setFormData({ name: "", order_index: 0, description: "", is_active: true });
      await loadCategories();
      if (onCategoriesChanged) onCategoriesChanged();
    } catch (error) {
      console.error("Fehler beim Speichern der Kategorie:", error);
      toast.error("Fehler beim Speichern der Kategorie");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Kategorie-Verwaltung</DialogTitle>
          <DialogDescription>
            Verwalten Sie die Kategorien für Standardprofile. Die Reihenfolge können Sie durch die Pfeile ändern.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6">
          {showForm && (
            <div className="p-4 border rounded-lg bg-blue-50">
              <h3 className="font-semibold mb-4">
                {editingCategory ? 'Kategorie bearbeiten' : 'Neue Kategorie erstellen'}
              </h3>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="category-name">Name *</Label>
                  <Input
                    id="category-name"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    placeholder="z.B. Build: Engineering, Design und Erstellung"
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="category-description">Beschreibung</Label>
                  <Input
                    id="category-description"
                    value={formData.description || ""}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    placeholder="Optional"
                  />
                </div>
                <div className="flex justify-end gap-3">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setShowForm(false);
                      setEditingCategory(null);
                      setFormData({ name: "", order_index: 0, description: "", is_active: true });
                    }}
                  >
                    <X className="w-4 h-4 mr-2" />
                    Abbrechen
                  </Button>
                  <Button type="submit" className="bg-blue-600 hover:bg-blue-700">
                    <Save className="w-4 h-4 mr-2" />
                    Speichern
                  </Button>
                </div>
              </form>
            </div>
          )}

          <div className="flex justify-between items-center">
            <h3 className="font-semibold">Kategorien</h3>
            <Button
              onClick={() => {
                setEditingCategory(null);
                setFormData({ name: "", order_index: 0, description: "", is_active: true });
                setShowForm(true);
              }}
              size="sm"
            >
              <Plus className="w-4 h-4 mr-2" />
              Neue Kategorie
            </Button>
          </div>

          <div className="border rounded-lg">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-20">Pos.</TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead>Beschreibung</TableHead>
                  <TableHead className="text-center w-24">Status</TableHead>
                  <TableHead className="text-right w-40">Aktionen</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  Array(5).fill(0).map((_, i) => (
                    <TableRow key={i}>
                      <TableCell colSpan={5}><Skeleton className="h-8 w-full" /></TableCell>
                    </TableRow>
                  ))
                ) : categories.length > 0 ? (
                  categories.map((category, index) => (
                    <TableRow key={category.id} className={!category.is_active ? 'opacity-60 bg-gray-50' : ''}>
                      <TableCell className="font-mono">{category.order_index}</TableCell>
                      <TableCell className="font-medium">{category.name}</TableCell>
                      <TableCell className="text-sm text-gray-600">{category.description || '-'}</TableCell>
                      <TableCell className="text-center">
                        {category.is_active ? (
                          <Badge className="bg-green-100 text-green-800">Aktiv</Badge>
                        ) : (
                          <Badge className="bg-red-100 text-red-800">Inaktiv</Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleMoveUp(category, index)}
                            disabled={index === 0}
                            className="h-8 w-8"
                          >
                            <ChevronUp className="w-4 h-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleMoveDown(category, index)}
                            disabled={index === categories.length - 1}
                            className="h-8 w-8"
                          >
                            <ChevronDown className="w-4 h-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleEdit(category)}
                            className="h-8 w-8"
                          >
                            <Edit className="w-4 h-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleToggleActive(category)}
                            className="h-8 w-8"
                          >
                            {category.is_active ? (
                              <PowerOff className="w-4 h-4 text-red-500" />
                            ) : (
                              <Power className="w-4 h-4 text-green-500" />
                            )}
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleDelete(category)}
                            className="h-8 w-8"
                          >
                            <Trash2 className="w-4 h-4 text-red-500" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell colSpan={5} className="text-center py-8 text-gray-500">
                      Keine Kategorien vorhanden. Erstellen Sie die erste Kategorie.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </div>
      </DialogContent>
      {deleteDialog}
    </Dialog>
  );
}
