"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Plus, Edit, Trash2, Power, PowerOff, Truck, Search } from "lucide-react";
import { fetchAPI, mutateAPI } from "@/lib/api";
import { SupplierDTO, SupplierDTOArraySchema, SupplierDTOSchema, DeleteResponseDTOSchema } from "@/lib/types";
import { toast } from "sonner";
import { useConfirmDelete } from "@/components/ui/confirm-delete-dialog";
import { useOptionalUnsavedChanges } from "@/hooks/use-unsaved-changes";

interface SupplierFormData {
  name: string;
  description: string;
}

export default function LieferantenPage() {
  const { confirm: confirmDelete, dialog: deleteDialog } = useConfirmDelete();
  const { setHasUnsavedChanges } = useOptionalUnsavedChanges();
  const [suppliers, setSuppliers] = useState<SupplierDTO[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<SupplierDTO | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [showInactive, setShowInactive] = useState(false);
  const [formData, setFormData] = useState<SupplierFormData>({ name: "", description: "" });

  // Track unsaved changes when form is open
  useEffect(() => {
    setHasUnsavedChanges(showForm);
  }, [showForm, setHasUnsavedChanges]);

  const loadSuppliers = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await fetchAPI<SupplierDTO[]>(
        `/api/suppliers?include_inactive=${showInactive}`,
        SupplierDTOArraySchema
      );
      setSuppliers(data || []);
    } catch (error) {
      console.error("Fehler beim Laden der Lieferanten:", error);
      toast.error("Die Lieferanten konnten nicht geladen werden");
    }
    setIsLoading(false);
  }, [showInactive]);

  useEffect(() => {
    loadSuppliers();
  }, [loadSuppliers]);

  const handleOpenForm = (supplier?: SupplierDTO) => {
    if (supplier) {
      setEditingSupplier(supplier);
      setFormData({
        name: supplier.name,
        description: supplier.description || "",
      });
    } else {
      setEditingSupplier(null);
      setFormData({ name: "", description: "" });
    }
    setShowForm(true);
  };

  const handleCloseForm = () => {
    setShowForm(false);
    setEditingSupplier(null);
    setFormData({ name: "", description: "" });
  };

  const handleSubmit = async () => {
    if (!formData.name.trim()) {
      toast.error("Bitte geben Sie einen Namen ein");
      return;
    }

    try {
      if (editingSupplier) {
        // Update existing supplier
        await mutateAPI(
          `/api/suppliers/${editingSupplier.id}`,
          "PATCH",
          SupplierDTOSchema,
          {
            name: formData.name.trim(),
            description: formData.description.trim() || null,
          }
        );
        toast.success(`Der Lieferant "${formData.name}" wurde aktualisiert`);
      } else {
        // Create new supplier
        await mutateAPI(
          "/api/suppliers",
          "POST",
          SupplierDTOSchema,
          {
            name: formData.name.trim(),
            description: formData.description.trim() || null,
          }
        );
        toast.success(`Der Lieferant "${formData.name}" wurde erstellt`);
      }
      handleCloseForm();
      loadSuppliers();
    } catch (error) {
      console.error("Fehler beim Speichern:", error);
      toast.error("Der Lieferant konnte nicht gespeichert werden");
    }
  };

  const handleDelete = async (supplier: SupplierDTO) => {
    confirmDelete({
      itemName: supplier.name,
      title: "Lieferant löschen?",
      variant: "danger",
      onConfirm: async () => {
        try {
          await mutateAPI(
            `/api/suppliers/${supplier.id}`,
            "DELETE",
            DeleteResponseDTOSchema
          );
          toast.success(`Der Lieferant "${supplier.name}" wurde gelöscht`);
          loadSuppliers();
        } catch (error) {
          console.error("Fehler beim Löschen:", error);
          toast.error("Der Lieferant konnte nicht gelöscht werden");
        }
      },
    });
  };

  const handleToggleActive = async (supplier: SupplierDTO) => {
    try {
      await mutateAPI(
        `/api/suppliers/${supplier.id}`,
        "PATCH",
        SupplierDTOSchema,
        { is_active: !supplier.is_active }
      );
      toast.success(
        `Der Lieferant "${supplier.name}" wurde ${supplier.is_active ? 'deaktiviert' : 'aktiviert'}`
      );
      loadSuppliers();
    } catch (error) {
      console.error("Fehler beim Ändern des Status:", error);
      toast.error("Der Status konnte nicht geändert werden");
    }
  };

  const filteredSuppliers = useMemo(() => {
    return suppliers
      .filter(supplier => showInactive ? true : supplier.is_active)
      .filter(supplier => {
        if (!searchTerm) return true;
        const search = searchTerm.toLowerCase();
        return (
          supplier.name?.toLowerCase().includes(search) ||
          supplier.description?.toLowerCase().includes(search)
        );
      })
      .sort((a, b) => (a.name || "").localeCompare(b.name || ""));
  }, [suppliers, showInactive, searchTerm]);

  return (
    <>
      <div className="min-h-screen gradient-bg p-6">
        <div className="max-w-7xl mx-auto">
          <div className="flex justify-between items-center mb-8">
            <div>
              <h1 className="text-3xl font-bold text-gray-900 mb-2 flex items-center gap-2">
                <Truck className="w-8 h-8" />
                Lieferanten
              </h1>
              <p className="text-gray-600">
                Verwalten Sie die Lieferanten für Ihre Sachmittel und Projekte
              </p>
            </div>
            <Button
              onClick={() => handleOpenForm()}
              className="bg-blue-600 hover:bg-blue-700"
            >
              <Plus className="w-4 h-4 mr-2" /> Neuer Lieferant
            </Button>
          </div>

          <Card className="glass-effect">
            <CardHeader>
              <CardTitle>Lieferanten verwalten</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex flex-col md:flex-row gap-4 items-center mb-6">
                <div className="relative flex-grow w-full">
                  <Search className="absolute left-3 top-3 h-4 w-4 text-gray-400" />
                  <Input
                    placeholder="Lieferanten durchsuchen (Name, Beschreibung...)"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="pl-10"
                  />
                </div>
                <div className="flex items-center space-x-2">
                  <Switch
                    id="show-inactive-suppliers"
                    checked={showInactive}
                    onCheckedChange={setShowInactive}
                  />
                  <Label htmlFor="show-inactive-suppliers">Inaktive anzeigen</Label>
                </div>
              </div>

              {isLoading ? (
                <div className="space-y-4">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Skeleton key={i} className="h-12 w-full" />
                  ))}
                </div>
              ) : filteredSuppliers.length > 0 ? (
                <div className="border rounded-lg overflow-x-auto">
                  <Table>
                    <TableHeader className="bg-slate-50">
                      <TableRow>
                        <TableHead className="py-2 text-xs">Name</TableHead>
                        <TableHead className="py-2 text-xs">Beschreibung</TableHead>
                        <TableHead className="text-center w-[100px] py-2 text-xs">Status</TableHead>
                        <TableHead className="text-right w-[120px] py-2 text-xs">Aktionen</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredSuppliers.map((supplier) => (
                        <TableRow
                          key={supplier.id}
                          className={`${!supplier.is_active ? 'opacity-60 bg-gray-50' : ''} text-sm`}
                        >
                          <TableCell className="font-medium text-sm py-2">{supplier.name}</TableCell>
                          <TableCell className="text-xs text-gray-600 py-2">{supplier.description || '-'}</TableCell>
                          <TableCell className="text-center py-2">
                            <Badge className={`text-xs ${supplier.is_active ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>
                              {supplier.is_active ? 'Aktiv' : 'Inaktiv'}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right py-2">
                            <div className="flex justify-end gap-1">
                              <Button variant="ghost" size="icon" onClick={() => handleOpenForm(supplier)} className="h-7 w-7">
                                <Edit className="w-3 h-3" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => handleToggleActive(supplier)}
                                className="h-7 w-7"
                              >
                                {supplier.is_active ?
                                  <PowerOff className="w-3 h-3 text-yellow-600" /> :
                                  <Power className="w-3 h-3 text-green-600" />
                                }
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => handleDelete(supplier)}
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
                  <Truck className="w-16 h-16 text-gray-300 mx-auto mb-4" />
                  <h3 className="text-xl font-semibold text-gray-900 mb-2">
                    {searchTerm ? 'Keine Lieferanten gefunden' : 'Noch keine Lieferanten'}
                  </h3>
                  <p className="text-gray-500 mb-6">
                    {searchTerm
                      ? 'Versuchen Sie es mit anderen Suchbegriffen.'
                      : 'Erstellen Sie Ihren ersten Lieferanten, um zu beginnen.'
                    }
                  </p>
                  {!searchTerm && (
                    <Button
                      onClick={() => handleOpenForm()}
                      className="bg-blue-600 hover:bg-blue-700"
                    >
                      <Plus className="w-4 h-4 mr-2" />
                      Ersten Lieferanten erstellen
                    </Button>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Dialog for creating/editing suppliers */}
      <Dialog open={showForm} onOpenChange={(open) => !open && handleCloseForm()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editingSupplier ? 'Lieferant bearbeiten' : 'Neuer Lieferant'}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="supplier-name">Name *</Label>
              <Input
                id="supplier-name"
                placeholder="Name des Lieferanten"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="supplier-description">Beschreibung</Label>
              <Textarea
                id="supplier-description"
                placeholder="Beschreibung (optional)"
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                rows={3}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={handleCloseForm}>
              Abbrechen
            </Button>
            <Button onClick={handleSubmit} className="bg-blue-600 hover:bg-blue-700">
              {editingSupplier ? 'Speichern' : 'Erstellen'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {deleteDialog}
    </>
  );
}
