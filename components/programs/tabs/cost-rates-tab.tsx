"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Tabs,
  TabsContent,
} from "@/components/ui/tabs";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { Skeleton } from "@/components/ui/skeleton";
import { Edit, Power, Save, X, AlertTriangle, Settings, Search, ArrowUpDown, ArrowUp, ArrowDown } from "lucide-react";
import { toast } from "sonner";
import { fetchAPI, mutateAPI } from "@/lib/api";
import {
  CostRateDTO,
  CostRateDTOArraySchema,
  CostRateDTOSchema,
  StandardCostProfileDTO,
  StandardCostProfileDTOArraySchema,
  StandardCostProfileCategoryDTO,
  StandardCostProfileCategoryDTOArraySchema,
  MitarbeiterDTO,
  MitarbeiterDTOArraySchema,
} from "@/lib/types";
import { formatDate } from "@/lib/utils";
import { format } from "date-fns";
import { de } from "date-fns/locale";
import { z } from "zod";

interface CostRatesTabProps {
  programId: string;
  mode?: "standard" | "epmz";
}

const ITEMS_PER_BATCH = 50; // For infinity scroll

type SortDirection = "asc" | "desc" | null;

interface SortConfig {
  column: string | null;
  direction: SortDirection;
}

/**
 * Scrollable table with a sticky header.
 * Single scroll container with overflow auto + max-height. The <thead> uses
 * position:sticky; top:0 relative to the scroll container. The infinity-scroll
 * sentinel is placed INSIDE the scroll container (via the `footer` prop).
 */
function StickyScrollTable({
  headerContent,
  children,
  footer,
  className = "",
}: {
  headerContent: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`rounded-md bg-white ${className}`}>
      <div
        className="overflow-auto border border-gray-200 rounded-md"
        style={{ maxHeight: "calc(100vh - 280px)" }}
      >
        <table className="w-full caption-bottom text-sm">
          <thead className="[&_tr]:border-b sticky top-0 z-10 bg-white shadow-[0_2px_6px_-1px_rgba(0,0,0,0.12)]">
            {headerContent}
          </thead>
          <tbody className="[&_tr:last-child]:border-0">{children}</tbody>
        </table>
        {footer}
      </div>
    </div>
  );
}

function SortableTableHead({
  column,
  children,
  sortConfig,
  onSort,
  className = "",
}: {
  column: string;
  children: React.ReactNode;
  sortConfig: SortConfig;
  onSort: (column: string) => void;
  className?: string;
}) {
  const isActive = sortConfig.column === column;
  const isAsc = isActive && sortConfig.direction === "asc";
  const isDesc = isActive && sortConfig.direction === "desc";

  return (
    <TableHead
      className={`bg-slate-100 whitespace-nowrap cursor-pointer hover:bg-slate-200 transition-colors select-none ${className}`}
      onClick={() => onSort(column)}
    >
      <div className="flex items-center gap-1">
        {children}
        <span className="ml-auto">
          {!isActive && <ArrowUpDown className="w-3 h-3 text-gray-400" />}
          {isAsc && <ArrowUp className="w-3 h-3 text-blue-600" />}
          {isDesc && <ArrowDown className="w-3 h-3 text-blue-600" />}
        </span>
      </div>
    </TableHead>
  );
}

export default function CostRatesTab({ programId, mode = "standard" }: CostRatesTabProps) {
  const [costRates, setCostRates] = useState<CostRateDTO[]>([]);
  const [standardProfiles, setStandardProfiles] = useState<StandardCostProfileDTO[]>([]);
  const [categories, setCategories] = useState<StandardCostProfileCategoryDTO[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>("__all__");
  const [mitarbeiter, setMitarbeiter] = useState<MitarbeiterDTO[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingCostRate, setEditingCostRate] = useState<CostRateDTO | null>(null);
  const [showInactive, setShowInactive] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [activeTab, setActiveTab] = useState<"standard" | "epmz">(mode);

  // Sorting + infinite scroll state for the standard (Rollen) table
  const [sortConfig, setSortConfig] = useState<SortConfig>({ column: null, direction: null });
  const [displayCount, setDisplayCount] = useState(ITEMS_PER_BATCH);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  // Keep the active mode in sync with the prop coming from the parent tab.
  useEffect(() => {
    setActiveTab(mode);
  }, [mode]);

  // Form state
  const [formData, setFormData] = useState<Partial<CostRateDTO>>({
    program_id: programId,
    name: "",
    standard_cost_profile_id: null,
    user_id: null,
    rate_type: "standard",
    billing_rate: 0,
    valid_from: "",
    valid_to: null,
    is_epmz: false,
    is_active: true,
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);

  // Helper function to convert ISO date string to YYYY-MM-DD format for input[type="date"]
  const formatDateForInput = (isoString?: string | null): string => {
    if (!isoString) return "";
    try {
      const date = new Date(isoString);
      if (isNaN(date.getTime())) return "";
      // Format as YYYY-MM-DD
      const year = date.getFullYear();
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const day = String(date.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    } catch {
      return "";
    }
  };

  // Load all data
  const loadData = useCallback(async () => {
    try {
      setIsLoading(true);

      // Load cost rates
      const costRatesData = await fetchAPI<CostRateDTO[]>(
        `/api/cost-rates?program_id=${programId}`,
        CostRateDTOArraySchema
      );
      setCostRates(costRatesData);

      // Load standard cost profiles
      try {
        const profilesData = await fetchAPI<StandardCostProfileDTO[]>(
          `/api/standard-profiles`,
          StandardCostProfileDTOArraySchema
        );
        setStandardProfiles(profilesData.filter((p) => p.is_active));
      } catch (error) {
        console.warn("Standard Cost Profiles endpoint not available yet:", error);
        setStandardProfiles([]);
      }

      // Load categories
      try {
        const categoriesData = await fetchAPI<StandardCostProfileCategoryDTO[]>(
          `/api/standard-profile-categories`,
          StandardCostProfileCategoryDTOArraySchema
        );
        setCategories(categoriesData.filter(c => c.is_active).sort((a, b) => a.order_index - b.order_index));
      } catch (error) {
        console.warn("Categories endpoint not available yet:", error);
        setCategories([]);
      }

      // Load mitarbeiter (employees)
      try {
        const mitarbeiterData = await fetchAPI<MitarbeiterDTO[]>(
          `/api/mitarbeiter`,
          MitarbeiterDTOArraySchema
        );
        setMitarbeiter(mitarbeiterData.filter(m => m.is_active));
      } catch (error) {
        console.warn("Mitarbeiter endpoint not available yet:", error);
        setMitarbeiter([]);
      }
    } catch (error: any) {
      console.error("Fehler beim Laden der Kostensatz-Daten:", error);
      toast.error("Fehler beim Laden", {
        description: error.message || "Daten konnten nicht geladen werden",
      });
    } finally {
      setIsLoading(false);
    }
  }, [programId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Reset form data when editing cost rate changes
  useEffect(() => {
    if (editingCostRate) {
      setFormData({
        ...editingCostRate,
        valid_from: formatDateForInput(editingCostRate.valid_from),
        valid_to: formatDateForInput(editingCostRate.valid_to) || null,
      });

      // Set category filter to match the profile's category when editing
      if (editingCostRate.standard_cost_profile_id && standardProfiles.length > 0) {
        const profile = standardProfiles.find(p => p.id === editingCostRate.standard_cost_profile_id);
        if (profile?.category) {
          setSelectedCategory(profile.category);
        } else {
          setSelectedCategory("__all__");
        }
      }
    } else {
      setFormData({
        program_id: programId,
        name: "",
        standard_cost_profile_id: null,
        user_id: null,
        rate_type: activeTab,
        billing_rate: 0,
        valid_from: "",
        valid_to: null,
        is_epmz: activeTab === "epmz",
        is_active: true,
      });
      setSelectedCategory("__all__");
    }
  }, [editingCostRate, programId, activeTab, standardProfiles]);

  // Auto-fill name and billing rate when standard cost profile is selected
  useEffect(() => {
    if (formData.standard_cost_profile_id && standardProfiles.length > 0) {
      const selectedProfile = standardProfiles.find(
        (p) => p.id === formData.standard_cost_profile_id
      );
      if (selectedProfile) {
        // Set category filter if profile has a category
        if (selectedProfile.category) {
          setSelectedCategory(selectedProfile.category);
        }

        // Auto-fill name if empty
        if (!formData.name || formData.name === "") {
          setFormData((prev) => ({ ...prev, name: selectedProfile.name }));
        }

        // Auto-fill billing rate from current year if available and empty
        if (
          selectedProfile.yearly_rates &&
          (!formData.billing_rate || formData.billing_rate === 0)
        ) {
          const currentYear = new Date().getFullYear().toString();
          const rateForCurrentYear = selectedProfile.yearly_rates[currentYear];
          if (rateForCurrentYear) {
            setFormData((prev) => ({ ...prev, billing_rate: rateForCurrentYear }));
          }
        }
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formData.standard_cost_profile_id, standardProfiles]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (isSubmittingRef.current || isSubmitting) {
      return;
    }

    // Validation
    if (!formData.name?.trim()) {
      toast.error("Fehler", { description: "Name ist erforderlich" });
      return;
    }

    if (!formData.valid_from) {
      toast.error("Fehler", { description: "Gültig ab ist erforderlich" });
      return;
    }

    // EPMZ specific validation
    if (formData.rate_type === "epmz" && !formData.user_id) {
      toast.error("Fehler", { description: "Für EPMZ-Kostensätze ist die Auswahl eines Mitarbeiters erforderlich" });
      return;
    }

    isSubmittingRef.current = true;
    setIsSubmitting(true);

    try {
      const submitData: CostRateDTO = {
        name: formData.name.trim(),
        program_id: programId,
        role_id: formData.role_id || null,
        standard_cost_profile_id: formData.standard_cost_profile_id || null,
        user_id: formData.user_id || null,
        rate_type: formData.rate_type!,
        billing_rate: formData.billing_rate ?? 0,
        valid_from: formData.valid_from,
        valid_to: formData.valid_to || null,
        is_epmz: formData.rate_type === "epmz",
        is_active: formData.is_active ?? true,
      };

      if (editingCostRate?.id) {
        // Update existing cost rate
        await mutateAPI(
          `/api/cost-rates/${editingCostRate.id}`,
          "PATCH",
          CostRateDTOSchema,
          submitData
        );
        toast.success("Kostensatz aktualisiert", {
          description: `${submitData.name} wurde erfolgreich aktualisiert.`,
        });
      } else {
        // Create new cost rate
        await mutateAPI("/api/cost-rates", "POST", CostRateDTOSchema, submitData);
        toast.success("Kostensatz erstellt", {
          description: `${submitData.name} wurde erfolgreich erstellt.`,
        });
      }

      setShowForm(false);
      setEditingCostRate(null);
      await loadData();
    } catch (error: any) {
      console.error("Fehler beim Speichern:", error);
      toast.error("Fehler beim Speichern", {
        description: error.message || "Kostensatz konnte nicht gespeichert werden",
      });
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleEdit = (costRate: CostRateDTO) => {
    setEditingCostRate(costRate);
    setShowForm(true);
  };

  const handleCancel = () => {
    setShowForm(false);
    setEditingCostRate(null);
  };

  const handleToggleActive = async (costRate: CostRateDTO) => {
    try {
      await mutateAPI(
        `/api/cost-rates/${costRate.id}`,
        "PATCH",
        CostRateDTOSchema,
        { is_active: !costRate.is_active } as CostRateDTO
      );

      toast.success(
        costRate.is_active ? "Kostensatz deaktiviert" : "Kostensatz aktiviert",
        {
          description: `${costRate.name} wurde ${costRate.is_active ? "deaktiviert" : "aktiviert"}.`,
        }
      );

      await loadData();
    } catch (error: any) {
      console.error("Fehler beim Aktivieren/Deaktivieren:", error);
      toast.error("Fehler", {
        description: error.message || "Kostensatz konnte nicht aktualisiert werden",
      });
    }
  };

  const handleDateChange = (field: "valid_from" | "valid_to", date: Date | undefined) => {
    if (date) {
      const formattedDate = format(date, "yyyy-MM-dd");
      setFormData((prev) => ({ ...prev, [field]: formattedDate }));
    } else {
      setFormData((prev) => ({ ...prev, [field]: field === "valid_to" ? null : "" }));
    }
  };

  const parseDate = (dateString?: string | null): Date | undefined => {
    if (!dateString) return undefined;
    try {
      const date = new Date(dateString);
      if (isNaN(date.getTime())) return undefined;
      return date;
    } catch {
      return undefined;
    }
  };

  // Get profile name by ID
  const getProfileName = (profileId: string | null | undefined): string => {
    if (!profileId) return "-";
    const profile = standardProfiles.find((p) => p.id === profileId);
    return profile ? profile.name : "Unbekannt";
  };

  // Get user name by ID
  const getMitarbeiterName = (userId: string | null | undefined): string => {
    if (!userId) return "-";
    const employee = mitarbeiter.find((m) => m.id === userId);
    return employee ? `${employee.first_name} ${employee.last_name}` : "Unbekannt";
  };

  // Format validity period
  const formatValidity = (validFrom?: string | null, validTo?: string | null): string => {
    if (!validFrom && !validTo) {
      return "unbegrenzt";
    }

    const formatDateString = (dateString: string): string => {
      try {
        const date = new Date(dateString);
        if (isNaN(date.getTime())) return "N/A";
        return format(date, "dd.MM.yyyy", { locale: de });
      } catch {
        return "N/A";
      }
    };

    const fromFormatted = validFrom ? formatDateString(validFrom) : "N/A";
    const toFormatted = validTo ? formatDateString(validTo) : "unbegrenzt";

    return `${fromFormatted} - ${toFormatted}`;
  };

  // Format billing rate
  const formatBillingRate = (rate: number): string => {
    // Remove unnecessary decimal places (e.g., 110.00 becomes 110, but 110.50 stays 110.5)
    const formatted = rate % 1 === 0 ? rate.toString() : rate.toFixed(2).replace(/\.?0+$/, '');
    return `CHF ${formatted}`;
  };

  // Filter standard profiles by selected category
  const filteredProfiles = selectedCategory === "__all__"
    ? standardProfiles
    : standardProfiles.filter((p) => p.category === selectedCategory);

  // Filter cost rates by active tab
  const filteredCostRates = costRates
    .filter((cr) => (showInactive ? true : cr.is_active))
    .filter((cr) => {
      if (activeTab === "standard") {
        return cr.rate_type === "standard" || !cr.is_epmz;
      } else {
        return cr.rate_type === "epmz" || cr.is_epmz;
      }
    })
    .filter((cr) => {
      const term = searchTerm.trim().toLowerCase();
      if (!term) return true;
      const profileName = getProfileName(cr.standard_cost_profile_id).toLowerCase();
      const employeeName = getMitarbeiterName(cr.user_id).toLowerCase();
      const validity = formatValidity(cr.valid_from, cr.valid_to).toLowerCase();
      const status = (cr.is_active ? "aktiv" : "inaktiv");
      return (
        (cr.name ?? "").toLowerCase().includes(term) ||
        profileName.includes(term) ||
        employeeName.includes(term) ||
        validity.includes(term) ||
        status.includes(term)
      );
    });

  // Sorting handler (asc -> desc -> none)
  const handleSort = useCallback((column: string) => {
    setSortConfig((prev) => {
      if (prev.column === column) {
        if (prev.direction === "asc") return { column, direction: "desc" };
        if (prev.direction === "desc") return { column: null, direction: null };
      }
      return { column, direction: "asc" };
    });
  }, []);

  // Apply sorting to the filtered cost rates
  const sortedCostRates = (() => {
    if (!sortConfig.column || !sortConfig.direction) return filteredCostRates;
    const dir = sortConfig.direction === "asc" ? 1 : -1;
    const col = sortConfig.column;
    return [...filteredCostRates].sort((a, b) => {
      let aVal: string | number = "";
      let bVal: string | number = "";
      switch (col) {
        case "name":
          aVal = (a.name ?? "").toLowerCase();
          bVal = (b.name ?? "").toLowerCase();
          break;
        case "profile":
          aVal = getProfileName(a.standard_cost_profile_id).toLowerCase();
          bVal = getProfileName(b.standard_cost_profile_id).toLowerCase();
          break;
        case "validity":
          aVal = a.valid_from ? new Date(a.valid_from).getTime() : 0;
          bVal = b.valid_from ? new Date(b.valid_from).getTime() : 0;
          break;
        case "status":
          aVal = a.is_active ? 1 : 0;
          bVal = b.is_active ? 1 : 0;
          break;
        default:
          return 0;
      }
      if (aVal < bVal) return -1 * dir;
      if (aVal > bVal) return 1 * dir;
      return 0;
    });
  })();

  // Reset display count when filters / sorting change
  useEffect(() => {
    setDisplayCount(ITEMS_PER_BATCH);
  }, [searchTerm, showInactive, activeTab, sortConfig]);

  const pagedCostRates = sortedCostRates.slice(0, displayCount);

  // Infinite scroll observer
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) return;
    const hasMore = displayCount < sortedCostRates.length;
    if (!hasMore) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          setDisplayCount((prev) => {
            const next = Math.min(prev + ITEMS_PER_BATCH, sortedCostRates.length);
            return next === prev ? prev : next;
          });
        }
      },
      { root: null, rootMargin: "300px", threshold: 0 }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [displayCount, sortedCostRates.length]);

  return (
    <Card className="glass-effect">
      <CardHeader>
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Settings className="w-5 h-5"/>
              {mode === "epmz" ? "EPMZ-Kostensätze" : "Rollen-Verwaltung"}
            </CardTitle>
          </div>
          <div className="flex items-center gap-4">
            <div className="flex items-center space-x-2">
              <Switch
                id="show-inactive-cost-rates"
                checked={showInactive}
                onCheckedChange={setShowInactive}
              />
              <Label htmlFor="show-inactive-cost-rates" className="text-sm">
                Inaktive anzeigen
              </Label>
            </div>
            <Button
              onClick={() => {
                setEditingCostRate(null);
                setShowForm(true);
              }}
            >
              {mode === "epmz" ? "EPMZ-Kostensatz anlegen" : "Rolle anlegen"}
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <Tabs value={activeTab} className="w-full">

          {/* Standard Cost Rates Tab */}
          <TabsContent value="standard" className="space-y-6">
            {/* Form */}
            {showForm && activeTab === "standard" && (
              <div className="mb-8">
                <h3 className="text-lg font-semibold mb-4">
                  {editingCostRate ? "Rolle bearbeiten" : "Neue Rolle erstellen"}
                </h3>
                <Card className="bg-slate-50">
                  <CardContent className="pt-6">
                    <form onSubmit={handleSubmit} className="space-y-6">
                      <div className="grid md:grid-cols-2 gap-6">
                        <div className="space-y-2">
                          <Label htmlFor="category-select">Kategorie (Filter)</Label>
                          <Select
                            value={selectedCategory}
                            onValueChange={setSelectedCategory}
                            disabled={isSubmitting}
                          >
                            <SelectTrigger id="category-select">
                              <SelectValue placeholder="Alle Kategorien" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="__all__">Alle Kategorien</SelectItem>
                              {categories.map((cat) => (
                                <SelectItem key={cat.id} value={cat.name}>
                                  {cat.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="space-y-2">
                          <Label htmlFor="profile-select">
                            Einsatzprofil *
                          </Label>
                          <Select
                            key={`profile-${editingCostRate?.id || 'new'}-${formData.standard_cost_profile_id || 'none'}`}
                            value={formData.standard_cost_profile_id || ""}
                            onValueChange={(value) =>
                              setFormData({ ...formData, standard_cost_profile_id: value || null })
                            }
                            disabled={isSubmitting || isLoading}
                            required
                          >
                            <SelectTrigger id="profile-select">
                              <SelectValue placeholder="Einsatzprofil wählen" />
                            </SelectTrigger>
                            <SelectContent>
                              {filteredProfiles.length > 0 ? (
                                filteredProfiles.map((profile) => (
                                  <SelectItem key={profile.id} value={profile.id!}>
                                    {profile.name}
                                  </SelectItem>
                                ))
                              ) : (
                                <SelectItem value="__disabled__" disabled>
                                  Keine Profile in dieser Kategorie
                                </SelectItem>
                              )}
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="space-y-2">
                          <Label htmlFor="name">
                            Rollenname *
                          </Label>
                          <Input
                            id="name"
                            value={formData.name || ""}
                            onChange={(e) =>
                              setFormData({ ...formData, name: e.target.value })
                            }
                            required
                            disabled={isSubmitting}
                          />
                        </div>
                      </div>

                      <div className="grid md:grid-cols-2 gap-6">
                        <div className="space-y-2">
                          <Label htmlFor="valid-from">
                            Gültig ab *
                          </Label>
                          <Input
                            id="valid-from"
                            type="date"
                            value={formData.valid_from}
                            onChange={(e) => setFormData({ ...formData, valid_from: e.target.value })}
                            disabled={isSubmitting}
                          />
                        </div>

                        <div className="space-y-2">
                          <Label htmlFor="valid-to">Gültig bis</Label>
                          <Input
                            id="valid-to"
                            type="date"
                            value={formData.valid_to || ""}
                            onChange={(e) => setFormData({ ...formData, valid_to: e.target.value || null })}
                            disabled={isSubmitting}
                          />
                          <p className="text-xs text-gray-500">
                            Optional: Leer lassen für unbegrenzte Gültigkeit
                          </p>
                        </div>
                      </div>

                      <div className="flex justify-end gap-3 pt-4 border-t">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={handleCancel}
                          disabled={isSubmitting}
                        >
                          <X className="w-4 h-4 mr-2" />
                          Abbrechen
                        </Button>
                        <Button type="submit" className="bg-blue-600 hover:bg-blue-700 text-white" disabled={isSubmitting || isLoading}>
                          <Save className="w-4 h-4 mr-2" />
                          {editingCostRate ? "Speichern" : "Erstellen"}
                        </Button>
                      </div>
                    </form>
                  </CardContent>
                </Card>
              </div>
            )}

            {/* Search */}
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <Input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Rollen durchsuchen (Name, Profil, Gültigkeit, Status…)"
                className="pl-10"
              />
            </div>

            {/* Table */}
            {isLoading ? (
              <div className="border rounded-lg overflow-hidden">
                <Table>
                  <TableHeader className="bg-slate-50">
                    <TableRow>
                      <TableHead className="w-[120px]">Aktionen</TableHead>
                      <TableHead>Rollenname</TableHead>
                      <TableHead>Einsatzprofil</TableHead>
                      <TableHead>Gültigkeitszeitraum</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {Array(3)
                      .fill(0)
                      .map((_, i) => (
                        <TableRow key={i}>
                          <TableCell>
                            <Skeleton className="h-8 w-20" />
                          </TableCell>
                          <TableCell>
                            <Skeleton className="h-4 w-32" />
                          </TableCell>
                          <TableCell>
                            <Skeleton className="h-6 w-32 rounded-full" />
                          </TableCell>
                          <TableCell>
                            <Skeleton className="h-4 w-40" />
                          </TableCell>
                          <TableCell>
                            <Skeleton className="h-6 w-16 rounded-full" />
                          </TableCell>
                        </TableRow>
                      ))}
                  </TableBody>
                </Table>
              </div>
            ) : sortedCostRates.length > 0 ? (
              <StickyScrollTable
                headerContent={
                  <TableRow>
                    <TableHead className="bg-slate-100 w-[120px]">Aktionen</TableHead>
                    <SortableTableHead column="name" sortConfig={sortConfig} onSort={handleSort}>
                      Rollenname
                    </SortableTableHead>
                    <SortableTableHead column="profile" sortConfig={sortConfig} onSort={handleSort}>
                      Einsatzprofil
                    </SortableTableHead>
                    <SortableTableHead column="validity" sortConfig={sortConfig} onSort={handleSort}>
                      Gültigkeitszeitraum
                    </SortableTableHead>
                    <SortableTableHead column="status" sortConfig={sortConfig} onSort={handleSort}>
                      Status
                    </SortableTableHead>
                  </TableRow>
                }
                footer={
                  <>
                    {displayCount < sortedCostRates.length && (
                      <>
                        <div ref={sentinelRef} className="h-4" />
                        <div className="flex items-center justify-center py-4 text-sm text-gray-500">
                          <p>
                            Zeige {displayCount} von {sortedCostRates.length} Rollen – weiter scrollen
                            zum Laden
                          </p>
                        </div>
                      </>
                    )}
                    {displayCount >= sortedCostRates.length &&
                      sortedCostRates.length > ITEMS_PER_BATCH && (
                        <div className="text-center py-3 text-sm text-gray-500">
                          Alle {sortedCostRates.length} Rollen werden angezeigt
                        </div>
                      )}
                  </>
                }
              >
                {pagedCostRates.map((costRate) => (
                  <TableRow
                    key={costRate.id}
                    className={!costRate.is_active ? "bg-gray-100 text-gray-500" : ""}
                  >
                    <TableCell>
                      <div className="flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleEdit(costRate)}
                          title="Bearbeiten"
                        >
                          <Edit className="w-4 h-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleToggleActive(costRate)}
                          title={costRate.is_active ? "Deaktivieren" : "Aktivieren"}
                        >
                          <Power
                            className={`w-4 h-4 ${
                              costRate.is_active ? "text-red-500" : "text-green-500"
                            }`}
                          />
                        </Button>
                      </div>
                    </TableCell>
                    <TableCell className="font-medium">{costRate.name}</TableCell>
                    <TableCell>
                      {costRate.standard_cost_profile_id ? (
                        <Badge className="bg-blue-100 text-blue-800 border-blue-200 border">
                          {getProfileName(costRate.standard_cost_profile_id)}
                        </Badge>
                      ) : (
                        <span className="text-gray-400">-</span>
                      )}
                    </TableCell>
                    <TableCell>
                      {formatValidity(costRate.valid_from, costRate.valid_to)}
                    </TableCell>
                    <TableCell>
                      <Badge
                        className={
                          costRate.is_active
                            ? "bg-green-100 text-green-800 border-green-200"
                            : "bg-red-100 text-red-800 border-red-200"
                        }
                      >
                        {costRate.is_active ? "Aktiv" : "Inaktiv"}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </StickyScrollTable>
            ) : (
              <div className="border rounded-lg overflow-hidden">
                <Table>
                  <TableHeader className="bg-slate-50">
                    <TableRow>
                      <TableHead className="w-[120px]">Aktionen</TableHead>
                      <TableHead>Rollenname</TableHead>
                      <TableHead>Einsatzprofil</TableHead>
                      <TableHead>Gültigkeitszeitraum</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    <TableRow>
                      <TableCell colSpan={5} className="text-center py-8">
                        {searchTerm.trim()
                          ? "Keine Rollen gefunden."
                          : "Noch keine Rollen für dieses Programm angelegt."}
                      </TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </div>
            )}
          </TabsContent>

          {/* EPMZ Cost Rates Tab */}
          <TabsContent value="epmz" className="space-y-6">
            {/* Form */}
            {showForm && activeTab === "epmz" && (
              <div className="mb-8">
                <h3 className="text-lg font-semibold mb-4">
                  {editingCostRate ? "EPMZ-Kostensatz bearbeiten" : "Neuen EPMZ-Kostensatz erstellen"}
                </h3>
                <Card className="glass-effect">
                  <CardContent className="pt-6">
                    <form onSubmit={handleSubmit} className="space-y-6">
                      <div className="grid md:grid-cols-2 gap-6">
                        <div className="space-y-2">
                          <Label htmlFor="epmz-category-select">Kategorie (Filter)</Label>
                          <Select
                            value={selectedCategory}
                            onValueChange={setSelectedCategory}
                            disabled={isSubmitting}
                          >
                            <SelectTrigger id="epmz-category-select">
                              <SelectValue placeholder="Alle Kategorien" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="__all__">Alle Kategorien</SelectItem>
                              {categories.map((cat) => (
                                <SelectItem key={cat.id} value={cat.name}>
                                  {cat.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="space-y-2">
                          <Label htmlFor="epmz-profile-select">
                            Einsatzprofil *
                          </Label>
                          <Select
                            key={`epmz-profile-${editingCostRate?.id || 'new'}-${formData.standard_cost_profile_id || 'none'}`}
                            value={formData.standard_cost_profile_id || ""}
                            onValueChange={(value) =>
                              setFormData({ ...formData, standard_cost_profile_id: value || null })
                            }
                            disabled={isSubmitting || isLoading}
                            required
                          >
                            <SelectTrigger id="epmz-profile-select">
                              <SelectValue placeholder="Einsatzprofil wählen" />
                            </SelectTrigger>
                            <SelectContent>
                              {filteredProfiles.length > 0 ? (
                                filteredProfiles.map((profile) => (
                                  <SelectItem key={profile.id} value={profile.id!}>
                                    {profile.name}
                                  </SelectItem>
                                ))
                              ) : (
                                <SelectItem value="__disabled__" disabled>
                                  Keine Profile in dieser Kategorie
                                </SelectItem>
                              )}
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="space-y-2">
                          <Label htmlFor="epmz-name">
                            Rollenname *
                          </Label>
                          <Input
                            id="epmz-name"
                            value={formData.name || ""}
                            onChange={(e) =>
                              setFormData({ ...formData, name: e.target.value })
                            }
                            required
                            disabled={isSubmitting}
                          />
                        </div>

                        <div className="space-y-2">
                          <Label htmlFor="epmz-billing-rate">
                            EPMZ-Satz (CHF/h) *
                          </Label>
                          <Input
                            id="epmz-billing-rate"
                            type="number"
                            step="0.01"
                            value={formData.billing_rate || ""}
                            onChange={(e) =>
                              setFormData({ ...formData, billing_rate: parseFloat(e.target.value) || 0 })
                            }
                            required
                            disabled={isSubmitting}
                          />
                        </div>

                        <div className="space-y-2">
                          <Label htmlFor="epmz-user-select">
                            Mitarbeiter *
                          </Label>
                          <Select
                            key={`epmz-user-${editingCostRate?.id || 'new'}-${formData.user_id || 'none'}`}
                            value={formData.user_id || ""}
                            onValueChange={(value) =>
                              setFormData({ ...formData, user_id: value || null })
                            }
                            required
                            disabled={isSubmitting || isLoading}
                          >
                            <SelectTrigger id="epmz-user-select">
                              <SelectValue placeholder="Mitarbeiter wählen" />
                            </SelectTrigger>
                            <SelectContent>
                              {mitarbeiter.length > 0 ? (
                                mitarbeiter.map((employee) => (
                                  <SelectItem key={employee.id} value={employee.id!}>
                                    {employee.first_name} {employee.last_name} ({employee.personal_number})
                                  </SelectItem>
                                ))
                              ) : (
                                <SelectItem value="__none__" disabled>
                                  Keine Mitarbeiter verfügbar
                                </SelectItem>
                              )}
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="space-y-2">
                          <Label htmlFor="valid-from">
                            Gültig ab *
                          </Label>
                          <Input
                            id="valid-from"
                            type="date"
                            value={formData.valid_from}
                            onChange={(e) => setFormData({ ...formData, valid_from: e.target.value })}
                            disabled={isSubmitting}
                          />
                        </div>

                        <div className="space-y-2">
                          <Label htmlFor="valid-to">Gültig bis</Label>
                          <Input
                            id="valid-to"
                            type="date"
                            value={formData.valid_to || ""}
                            onChange={(e) => setFormData({ ...formData, valid_to: e.target.value || null })}
                            disabled={isSubmitting}
                          />
                          <p className="text-xs text-gray-500">
                            Optional: Leer lassen für unbegrenzte Gültigkeit
                          </p>
                        </div>
                      </div>

                      <div className="flex justify-end gap-3 pt-4 border-t">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={handleCancel}
                          disabled={isSubmitting}
                        >
                          <X className="w-4 h-4 mr-2" />
                          Abbrechen
                        </Button>
                        <Button type="submit" className="bg-blue-600 hover:bg-blue-700 text-white" disabled={isSubmitting || isLoading}>
                          <Save className="w-4 h-4 mr-2" />
                          {editingCostRate ? "Speichern" : "Erstellen"}
                        </Button>
                      </div>
                    </form>
                  </CardContent>
                </Card>
              </div>
            )}

            {/* Table */}
            <div className="border rounded-lg overflow-hidden">
              <Table>
                <TableHeader className="bg-slate-50">
                  <TableRow>
                    <TableHead>Rollenname</TableHead>
                    <TableHead>Einsatzprofil</TableHead>
                    <TableHead>Mitarbeiter</TableHead>
                    <TableHead>EPMZ-Satz</TableHead>
                    <TableHead>Gültigkeitszeitraum</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Aktionen</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isLoading ? (
                    Array(3)
                      .fill(0)
                      .map((_, i) => (
                        <TableRow key={i}>
                          <TableCell>
                            <Skeleton className="h-4 w-32" />
                          </TableCell>
                          <TableCell>
                            <Skeleton className="h-6 w-32 rounded-full" />
                          </TableCell>
                          <TableCell>
                            <Skeleton className="h-4 w-32" />
                          </TableCell>
                          <TableCell>
                            <Skeleton className="h-4 w-24" />
                          </TableCell>
                          <TableCell>
                            <Skeleton className="h-4 w-40" />
                          </TableCell>
                          <TableCell>
                            <Skeleton className="h-6 w-16 rounded-full" />
                          </TableCell>
                          <TableCell>
                            <Skeleton className="h-8 w-20" />
                          </TableCell>
                        </TableRow>
                      ))
                  ) : filteredCostRates.length > 0 ? (
                    filteredCostRates.map((costRate) => (
                      <TableRow
                        key={costRate.id}
                        className={!costRate.is_active ? "opacity-60 bg-gray-50" : ""}
                      >
                        <TableCell className="font-medium">{costRate.name}</TableCell>
                        <TableCell>
                          {costRate.standard_cost_profile_id ? (
                            <Badge className="bg-blue-100 text-blue-800 border-blue-200 border">
                              {getProfileName(costRate.standard_cost_profile_id)}
                            </Badge>
                          ) : (
                            <span className="text-gray-400">-</span>
                          )}
                        </TableCell>
                        <TableCell className="text-sm text-gray-600">
                          {getMitarbeiterName(costRate.user_id)}
                        </TableCell>
                        <TableCell className="font-medium">
                          {formatBillingRate(costRate.billing_rate)}
                        </TableCell>
                        <TableCell>
                          {formatValidity(costRate.valid_from, costRate.valid_to)}
                        </TableCell>
                        <TableCell>
                          <Badge
                            className={
                              costRate.is_active
                                ? "bg-green-100 text-green-800 border-green-200"
                                : "bg-red-100 text-red-800 border-red-200"
                            }
                          >
                            {costRate.is_active ? "Aktiv" : "Inaktiv"}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end items-center gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleEdit(costRate)}
                            >
                              <Edit className="w-4 h-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleToggleActive(costRate)}
                            >
                              <Power
                                className={`w-4 h-4 ${
                                  costRate.is_active ? "text-red-500" : "text-green-500"
                                }`}
                              />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))
                  ) : (
                    <TableRow>
                      <TableCell colSpan={7} className="text-center py-8">
                        Noch keine EPMZ-Kostensätze für dieses Programm angelegt.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>

            {/* EPMZ-Prozess Information */}
            <div className="p-4 bg-orange-50 rounded-lg border-l-4 border-orange-400">
              <div className="flex items-center gap-2 mb-2">
                <AlertTriangle className="w-5 h-5 text-orange-600" />
                <h4 className="font-medium text-orange-900">EPMZ-Prozess Information</h4>
              </div>
              <p className="text-sm text-orange-800">
                EPMZ-Kostensätze werden aktiviert, wenn das jährliche Planvolumen einer Rolle ausgeschöpft ist.
                Sie gelten automatisch bis zum Jahresende und müssen für das Folgejahr durch Standard-Kostensätze ersetzt werden.
              </p>
            </div>
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  );
}
