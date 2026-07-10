"use client";

import React, { useState, useEffect, useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { Plus, Edit, Power, PowerOff, Building2, ArrowUpDown, ArrowUp, ArrowDown, Search, ChevronLeft, ChevronRight } from "lucide-react";
import KostenstellenForm from "@/components/kostenstellen/kostenstellen-form";
import { fetchAPI, mutateAPI } from "@/lib/api";
import { KostenstellenTarifDTO, KostenstellenTarifDTOArraySchema, KostenstellenTarifDTOSchema } from "@/lib/types";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { useOptionalUnsavedChanges } from "@/hooks/use-unsaved-changes";

export default function Kostenstellenverwaltung() {
  const { setHasUnsavedChanges } = useOptionalUnsavedChanges();
  const [kostenstellen, setKostenstellen] = useState<KostenstellenTarifDTO[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingKostenstelle, setEditingKostenstelle] = useState<KostenstellenTarifDTO | null>(null);
  const [showInactive, setShowInactive] = useState(false);
  const [sortColumn, setSortColumn] = useState<string | null>(null);
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  
  // Pagination and search states
  const [searchQuery, setSearchQuery] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(50);

  const currentYear = new Date().getFullYear();
  const displayYears = [currentYear, currentYear + 1, currentYear + 2];

  // Track unsaved changes when form is open
  useEffect(() => {
    setHasUnsavedChanges(showForm);
  }, [showForm, setHasUnsavedChanges]);

  const loadKostenstellen = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await fetchAPI<KostenstellenTarifDTO[]>(
        "/api/kostenstellen",
        KostenstellenTarifDTOArraySchema
      );
      setKostenstellen(data);
    } catch (error) {
      console.error("Error loading kostenstellen:", error);
      toast.error("Fehler beim Laden der Kostenstellen");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadKostenstellen();
  }, [loadKostenstellen]);

  const handleSuccess = () => {
    setShowForm(false);
    setEditingKostenstelle(null);
    loadKostenstellen();
  };

  const handleEdit = (kostenstelle: KostenstellenTarifDTO) => {
    setEditingKostenstelle(kostenstelle);
    setShowForm(true);
  };

  const handleToggleActive = async (kostenstelle: KostenstellenTarifDTO) => {
    try {
      await mutateAPI(
        `/api/kostenstellen/${kostenstelle.id}`,
        "PATCH",
        KostenstellenTarifDTOSchema,
        { is_active: !kostenstelle.is_active } as KostenstellenTarifDTO
      );
      toast.success(
        kostenstelle.is_active ? "Kostenstelle deaktiviert" : "Kostenstelle aktiviert"
      );
      loadKostenstellen();
    } catch (error) {
      console.error("Error toggling kostenstelle:", error);
      toast.error("Fehler beim Aktualisieren der Kostenstelle");
    }
  };

  const getRateForYear = (yearlyRates: Record<string, number> | undefined, year: number) => {
    if (!yearlyRates || typeof yearlyRates !== 'object') return '-';
    const yearStr = year.toString();
    return yearlyRates[yearStr] ? `CHF ${yearlyRates[yearStr].toLocaleString('de-CH')}` : '-';
  };

  const handleSort = (column: string) => {
    if (sortColumn === column) {
      // Toggle direction if same column
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
    } else {
      // New column, default to ascending
      setSortColumn(column);
      setSortDirection('asc');
    }
  };

  const getSortIcon = (column: string) => {
    if (sortColumn !== column) {
      return <ArrowUpDown className="h-3 w-3 ml-1 inline opacity-40" />;
    }
    return sortDirection === 'asc' 
      ? <ArrowUp className="h-3 w-3 ml-1 inline" /> 
      : <ArrowDown className="h-3 w-3 ml-1 inline" />;
  };

  // Filter by inactive toggle and search query
  const filteredKostenstellen = kostenstellen.filter(k => {
    // First apply inactive filter
    if (!showInactive && !k.is_active) return false;
    
    // Then apply search filter
    if (!searchQuery) return true;
    
    const query = searchQuery.toLowerCase();
    
    return (
      k.cost_center_id?.toLowerCase().includes(query) ||
      k.name?.toLowerCase().includes(query) ||
      k.main_department?.toLowerCase().includes(query) ||
      k.fte_type?.toLowerCase().includes(query)
    );
  });

  // Sort the filtered kostenstellen
  const sortedKostenstellen = [...filteredKostenstellen].sort((a, b) => {
    if (!sortColumn) return 0;

    let aValue: any;
    let bValue: any;

    switch (sortColumn) {
      case 'cost_center_id':
        aValue = a.cost_center_id || '';
        bValue = b.cost_center_id || '';
        break;
      case 'name':
        aValue = a.name || '';
        bValue = b.name || '';
        break;
      case 'main_department':
        aValue = a.main_department || '';
        bValue = b.main_department || '';
        break;
      case 'fte_type':
        aValue = a.fte_type || '';
        bValue = b.fte_type || '';
        break;
      case 'is_active':
        aValue = a.is_active ? 1 : 0;
        bValue = b.is_active ? 1 : 0;
        break;
      default:
        // Handle year columns (e.g., 'rate_2025')
        if (sortColumn.startsWith('rate_')) {
          const year = sortColumn.replace('rate_', '');
          const aRate = a.yearly_rates?.[year];
          const bRate = b.yearly_rates?.[year];
          aValue = aRate !== undefined ? aRate : -1;
          bValue = bRate !== undefined ? bRate : -1;
        } else {
          return 0;
        }
    }

    // Compare values
    if (typeof aValue === 'string' && typeof bValue === 'string') {
      const comparison = aValue.localeCompare(bValue);
      return sortDirection === 'asc' ? comparison : -comparison;
    } else {
      const comparison = aValue < bValue ? -1 : aValue > bValue ? 1 : 0;
      return sortDirection === 'asc' ? comparison : -comparison;
    }
  });

  // Pagination
  const totalPages = Math.ceil(sortedKostenstellen.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const paginatedKostenstellen = sortedKostenstellen.slice(startIndex, endIndex);

  // Reset to page 1 when search query changes
  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery]);

  const handleItemsPerPageChange = (value: string) => {
    const numValue = parseInt(value);
    if (!isNaN(numValue) && numValue > 0) {
      setItemsPerPage(numValue);
      setCurrentPage(1);
    }
  };

  return (
    
      <div className="min-h-screen gradient-bg p-6">
        <div className="max-w-7xl mx-auto">
          <div className="flex justify-between items-center mb-8">
            <div>
              <h1 className="text-3xl font-bold text-gray-900 mb-2 flex items-center gap-2">
                <Building2 className="w-8 h-8" />
                Kostenstellenverwaltung
              </h1>
              <p className="text-gray-600">
                Verwalten Sie systemweite Kostenstellen mit jährlichen Tarifen
              </p>
            </div>
            <Button
              onClick={() => {
                setEditingKostenstelle(null);
                setShowForm(true);
              }}
              className="bg-blue-600 hover:bg-blue-700"
            >
              <Plus className="w-4 h-4 mr-2" />
              Kostenstelle anlegen
            </Button>
          </div>

          {showForm && (
            <KostenstellenForm
              kostenstelle={editingKostenstelle}
              onSuccess={handleSuccess}
              onCancel={() => {
                setShowForm(false);
                setEditingKostenstelle(null);
              }}
            />
          )}

          <Card className="glass-effect mt-6">
            <CardHeader>
              <div className="flex justify-between items-center">
                <CardTitle>Kostenstellen</CardTitle>
                <div className="flex items-center space-x-2">
                  <Switch
                    id="show-inactive"
                    checked={showInactive}
                    onCheckedChange={setShowInactive}
                  />
                  <Label htmlFor="show-inactive" className="text-sm">
                    Inaktive anzeigen
                  </Label>
                </div>
              </div>
              
              <div className="relative mt-4">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4" />
                <Input
                  type="text"
                  placeholder="Suche nach Kostenstellen-ID, Name, Hauptabteilung, Anstellung..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-10"
                />
              </div>
              <div className="mt-2 text-sm text-gray-600">
                {sortedKostenstellen.length} von {kostenstellen.length} Kostenstelle{sortedKostenstellen.length !== 1 ? 'n' : ''} 
                {searchQuery && ` (gefiltert)`}
              </div>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead 
                        className="py-2 text-xs cursor-pointer hover:bg-gray-50"
                        onClick={() => handleSort('cost_center_id')}
                      >
                        Kostenstellen-ID {getSortIcon('cost_center_id')}
                      </TableHead>
                      <TableHead 
                        className="py-2 text-xs cursor-pointer hover:bg-gray-50"
                        onClick={() => handleSort('name')}
                      >
                        Name {getSortIcon('name')}
                      </TableHead>
                      <TableHead 
                        className="py-2 text-xs cursor-pointer hover:bg-gray-50"
                        onClick={() => handleSort('main_department')}
                      >
                        Hauptabteilung {getSortIcon('main_department')}
                      </TableHead>
                      <TableHead 
                        className="py-2 text-xs cursor-pointer hover:bg-gray-50"
                        onClick={() => handleSort('fte_type')}
                      >
                        Anstellung {getSortIcon('fte_type')}
                      </TableHead>
                      {displayYears.map(year => (
                        <TableHead 
                          key={year} 
                          className="py-2 text-xs cursor-pointer hover:bg-gray-50"
                          onClick={() => handleSort(`rate_${year}`)}
                        >
                          Tarif {year} {getSortIcon(`rate_${year}`)}
                        </TableHead>
                      ))}
                      <TableHead 
                        className="py-2 text-xs cursor-pointer hover:bg-gray-50"
                        onClick={() => handleSort('is_active')}
                      >
                        Status {getSortIcon('is_active')}
                      </TableHead>
                      <TableHead className="text-right py-2 text-xs">Aktionen</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {isLoading ? (
                      Array.from({ length: 5 }).map((_, index) => (
                        <TableRow key={index}>
                          <TableCell colSpan={8} className="py-2">
                            <Skeleton className="h-6 w-full" />
                          </TableCell>
                        </TableRow>
                      ))
                    ) : paginatedKostenstellen.length > 0 ? (
                      paginatedKostenstellen.map((k) => (
                        <TableRow
                          key={k.id}
                          className={`${!k.is_active ? "bg-gray-100 opacity-60" : ""} text-sm`}
                        >
                          <TableCell className="font-mono text-xs py-2">{k.cost_center_id}</TableCell>
                          <TableCell className="font-medium text-sm py-2">{k.name}</TableCell>
                          <TableCell className="text-sm py-2">{k.main_department || '-'}</TableCell>
                          <TableCell className="py-2">
                            <Badge
                              variant="outline"
                              className={k.fte_type === 'intern' ? 'bg-green-100 text-green-800' : 'bg-blue-100 text-blue-800'}
                            >
                              {k.fte_type === 'intern' ? 'Intern' : 'Extern'}
                            </Badge>
                          </TableCell>
                          {displayYears.map(year => (
                            <TableCell key={year} className="font-medium text-sm py-2">
                              {getRateForYear(k.yearly_rates, year)}
                            </TableCell>
                          ))}
                          <TableCell className="py-2">
                            <Badge
                              variant="outline"
                              className={`text-xs ${k.is_active ? 'bg-green-100 text-green-800 border-green-200' : 'bg-gray-100 text-gray-800 border-gray-200'}`}
                            >
                              {k.is_active ? 'Aktiv' : 'Inaktiv'}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right py-2">
                            <div className="flex justify-end gap-1">
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => handleEdit(k)}
                                title="Bearbeiten"
                                className="h-7 w-7 p-0"
                              >
                                <Edit className="h-3 w-3" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => handleToggleActive(k)}
                                title={k.is_active ? 'Deaktivieren' : 'Aktivieren'}
                                className="h-7 w-7 p-0"
                              >
                                {k.is_active ? (
                                  <PowerOff className="h-3 w-3 text-yellow-600" />
                                ) : (
                                  <Power className="h-3 w-3 text-green-600" />
                                )}
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))
                    ) : (
                      <TableRow>
                        <TableCell colSpan={8} className="text-center py-6">
                          Keine Kostenstellen gefunden.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>
              
              {/* Pagination Controls */}
              {totalPages > 1 && (
                <div className="flex items-center justify-between mt-4 pt-4 border-t">
                  <div className="text-sm text-gray-600">
                    Seite {currentPage} von {totalPages} 
                    {' '}({startIndex + 1}-{Math.min(endIndex, sortedKostenstellen.length)} von {sortedKostenstellen.length})
                  </div>
                  
                  <div className="flex items-center gap-2">
                    <Label htmlFor="items-per-page-bottom" className="text-sm whitespace-nowrap">
                      Zeilen pro Seite:
                    </Label>
                    <div className="flex gap-1">
                      {[20, 50, 100].map((size) => (
                        <Button
                          key={size}
                          variant={itemsPerPage === size ? "default" : "outline"}
                          size="sm"
                          onClick={() => {
                            setItemsPerPage(size);
                            setCurrentPage(1);
                          }}
                          className="h-8 px-2"
                        >
                          {size}
                        </Button>
                      ))}
                      <Input
                        id="items-per-page-bottom"
                        type="number"
                        min="1"
                        value={itemsPerPage}
                        onChange={(e) => handleItemsPerPageChange(e.target.value)}
                        className="w-16 h-8"
                      />
                    </div>
                  </div>
                  
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                      disabled={currentPage === 1}
                    >
                      <ChevronLeft className="h-4 w-4 mr-1" />
                      Zurück
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                      disabled={currentPage === totalPages}
                    >
                      Weiter
                      <ChevronRight className="h-4 w-4 ml-1" />
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    
  );
}
