"use client";

import React, { useState, useRef } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Upload,
  FileSpreadsheet,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  UserX,
  RefreshCw,
  Users,
  Download,
  Loader2,
  AlertCircle,
} from "lucide-react";
import { toast } from "sonner";
import * as XLSX from "xlsx";

interface ImportLogEntry {
  type: "created" | "updated" | "error" | "orphan";
  personalNumber: string;
  name: string;
  message: string;
  changes?: Record<string, { old: string | null; new: string | null }>;
}

interface OrphanedMitarbeiter {
  id: string;
  personalNumber: string;
  firstName: string;
  lastName: string;
}

interface ImportResult {
  success: boolean;
  created: number;
  updated: number;
  errors: number;
  orphans: number;
  log: ImportLogEntry[];
  orphanedMitarbeiter: OrphanedMitarbeiter[];
}

interface PreviewRow {
  rowNumber: number;
  personalNumber: string;
  lastName: string;
  firstName: string;
  email: string | null;
  funktion: string | null;
  departement: string | null;
  verwaltungseinheit: string | null;
  kostenstelle: string | null;
  errors: string[];
  isValid: boolean;
}

interface PreviewResult {
  success: boolean;
  totalRows: number;
  validRows: number;
  invalidRows: number;
  rows: PreviewRow[];
}

interface MitarbeiterImportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImportComplete: () => void;
}

type DialogStep = "upload" | "preview" | "result";

export default function MitarbeiterImportDialog({
  open,
  onOpenChange,
  onImportComplete,
}: MitarbeiterImportDialogProps) {
  const [step, setStep] = useState<DialogStep>("upload");
  const [isDragging, setIsDragging] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [previewResult, setPreviewResult] = useState<PreviewResult | null>(null);
  const [isCommitting, setIsCommitting] = useState(false);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [selectedOrphans, setSelectedOrphans] = useState<Set<string>>(new Set());
  const [isDeactivating, setIsDeactivating] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const resetState = () => {
    setStep("upload");
    setSelectedFile(null);
    setPreviewResult(null);
    setImportResult(null);
    setSelectedOrphans(new Set());
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const files = e.dataTransfer.files;
    if (files.length > 0) {
      validateAndSetFile(files[0]);
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      validateAndSetFile(files[0]);
    }
  };

  const validateAndSetFile = (file: File) => {
    const validExtensions = [".xlsx", ".xls"];
    const hasValidExtension = validExtensions.some((ext) =>
      file.name.toLowerCase().endsWith(ext)
    );

    if (!hasValidExtension) {
      toast.error("Bitte wählen Sie eine Excel-Datei (.xlsx oder .xls)");
      return;
    }

    setSelectedFile(file);
    setPreviewResult(null);
    setImportResult(null);
  };

  const handlePreview = async () => {
    if (!selectedFile) return;
    setIsPreviewing(true);
    try {
      const formData = new FormData();
      formData.append("file", selectedFile);

      const response = await fetch("/api/mitarbeiter/import/preview", {
        method: "POST",
        body: formData,
      });

      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || "Vorschau fehlgeschlagen");
      }

      setPreviewResult(result as PreviewResult);
      setStep("preview");
    } catch (error) {
      console.error("Preview error:", error);
      toast.error(error instanceof Error ? error.message : "Vorschau fehlgeschlagen");
    } finally {
      setIsPreviewing(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!previewResult) return;
    const validRows = previewResult.rows.filter((r) => r.isValid);
    if (validRows.length === 0) {
      toast.error("Keine gültigen Zeilen zum Importieren vorhanden");
      return;
    }

    setIsCommitting(true);
    try {
      const response = await fetch("/api/mitarbeiter/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows: validRows }),
      });

      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || "Import fehlgeschlagen");
      }

      setImportResult(result as ImportResult);
      setStep("result");

      if (result.orphanedMitarbeiter?.length > 0) {
        setSelectedOrphans(
          new Set(result.orphanedMitarbeiter.map((m: OrphanedMitarbeiter) => m.id))
        );
      }

      if (result.created > 0 || result.updated > 0) {
        toast.success(
          `Import abgeschlossen: ${result.created} neu, ${result.updated} aktualisiert`
        );
      }
    } catch (error) {
      console.error("Import error:", error);
      toast.error(error instanceof Error ? error.message : "Import fehlgeschlagen");
    } finally {
      setIsCommitting(false);
    }
  };

  const handleCancelPreview = () => {
    // Vorschau abbrechen → keine Daten geschrieben, zurück zur Upload-Maske
    resetState();
    toast.info("Import abgebrochen – es wurden keine Daten gespeichert");
  };

  const handleDeactivateSelected = async () => {
    if (selectedOrphans.size === 0) return;
    setIsDeactivating(true);
    try {
      const deactivatePromises = Array.from(selectedOrphans).map((id) =>
        fetch(`/api/mitarbeiter/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ is_active: false }),
        })
      );

      await Promise.all(deactivatePromises);
      toast.success(`${selectedOrphans.size} Mitarbeiter deaktiviert`);

      if (importResult) {
        const updatedOrphans = importResult.orphanedMitarbeiter.filter(
          (m) => !selectedOrphans.has(m.id)
        );
        setImportResult({
          ...importResult,
          orphanedMitarbeiter: updatedOrphans,
          orphans: updatedOrphans.length,
        });
      }
      setSelectedOrphans(new Set());
      onImportComplete();
    } catch (error) {
      console.error("Deactivation error:", error);
      toast.error("Fehler beim Deaktivieren der Mitarbeiter");
    } finally {
      setIsDeactivating(false);
    }
  };

  const handleClose = () => {
    if (importResult && (importResult.created > 0 || importResult.updated > 0)) {
      onImportComplete();
    }
    resetState();
    onOpenChange(false);
  };

  const handleDialogOpenChange = (next: boolean) => {
    if (!next) {
      handleClose();
    } else {
      onOpenChange(next);
    }
  };

  const toggleOrphanSelection = (id: string) => {
    const newSelected = new Set(selectedOrphans);
    if (newSelected.has(id)) newSelected.delete(id);
    else newSelected.add(id);
    setSelectedOrphans(newSelected);
  };

  const toggleAllOrphans = () => {
    if (!importResult) return;
    if (selectedOrphans.size === importResult.orphanedMitarbeiter.length) {
      setSelectedOrphans(new Set());
    } else {
      setSelectedOrphans(new Set(importResult.orphanedMitarbeiter.map((m) => m.id)));
    }
  };

  const getLogIcon = (type: string) => {
    switch (type) {
      case "created":
        return <CheckCircle2 className="h-4 w-4 text-green-500" />;
      case "updated":
        return <RefreshCw className="h-4 w-4 text-blue-500" />;
      case "error":
        return <XCircle className="h-4 w-4 text-red-500" />;
      case "orphan":
        return <UserX className="h-4 w-4 text-yellow-500" />;
      default:
        return null;
    }
  };

  const getLogBadge = (type: string) => {
    switch (type) {
      case "created":
        return <Badge className="bg-green-100 text-green-800 border-green-200">Neu</Badge>;
      case "updated":
        return <Badge className="bg-blue-100 text-blue-800 border-blue-200">Aktualisiert</Badge>;
      case "error":
        return <Badge variant="destructive">Fehler</Badge>;
      case "orphan":
        return <Badge className="bg-yellow-100 text-yellow-800 border-yellow-200">Prüfen</Badge>;
      default:
        return null;
    }
  };

  /**
   * Lädt die Import-Vorlage als richtige .xlsx-Datei herunter (kein CSV).
   */
  const downloadTemplate = () => {
    const templateData: Array<Record<string, string>> = [
      {
        Personalnummer: "80141801",
        Nachname: "Mustermann",
        Vorname: "Max",
        "E-Mail": "max.mustermann@example.com",
        Funktion: "Entwickler",
        Departement: "EFD",
        Verwaltungseinheit: "BIT",
        Kostenstelle: "4711",
      },
      {
        Personalnummer: "60518854",
        Nachname: "Musterfrau",
        Vorname: "Maria",
        "E-Mail": "maria.musterfrau@example.com",
        Funktion: "Projektleiter",
        Departement: "EFD",
        Verwaltungseinheit: "BBL",
        Kostenstelle: "4712",
      },
    ];

    const headers = [
      "Personalnummer",
      "Nachname",
      "Vorname",
      "E-Mail",
      "Funktion",
      "Departement",
      "Verwaltungseinheit",
      "Kostenstelle",
    ];

    const worksheet = XLSX.utils.json_to_sheet(templateData, { header: headers });

    // Personalnummer-Spalte als Text formatieren, damit führende Nullen erhalten bleiben
    const range = XLSX.utils.decode_range(worksheet["!ref"] || "A1");
    for (let r = range.s.r + 1; r <= range.e.r; r++) {
      const cellRef = XLSX.utils.encode_cell({ r, c: 0 });
      const cell = worksheet[cellRef];
      if (cell) {
        cell.t = "s";
        cell.v = String(cell.v);
      }
    }

    // Spaltenbreiten setzen
    worksheet["!cols"] = [
      { wch: 16 }, // Personalnummer
      { wch: 18 }, // Nachname
      { wch: 18 }, // Vorname
      { wch: 32 }, // E-Mail
      { wch: 20 }, // Funktion
      { wch: 14 }, // Departement
      { wch: 18 }, // Verwaltungseinheit
      { wch: 14 }, // Kostenstelle
    ];

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Mitarbeiter");

    XLSX.writeFile(workbook, "mitarbeiter_import_vorlage.xlsx");
  };

  // Layout helpers ---------------------------------------------------------

  const renderUploadStep = () => (
    <div className="space-y-4">
      <div
        className={`
          border-2 border-dashed rounded-lg p-8 text-center transition-colors
          ${isDragging ? "border-blue-500 bg-blue-50" : "border-gray-300"}
          ${selectedFile ? "bg-green-50 border-green-300" : ""}
        `}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        {selectedFile ? (
          <div className="flex flex-col items-center gap-2">
            <FileSpreadsheet className="h-12 w-12 text-green-600" />
            <p className="font-medium">{selectedFile.name}</p>
            <p className="text-sm text-gray-500">
              {(selectedFile.size / 1024).toFixed(1)} KB
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setSelectedFile(null);
                if (fileInputRef.current) fileInputRef.current.value = "";
              }}
            >
              Andere Datei wählen
            </Button>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2">
            <FileSpreadsheet className="h-12 w-12 text-gray-400" />
            <p className="font-medium">
              Datei hier ablegen oder{" "}
              <button
                type="button"
                className="text-blue-600 hover:underline"
                onClick={() => fileInputRef.current?.click()}
              >
                durchsuchen
              </button>
            </p>
            <p className="text-sm text-gray-500">Unterstützte Formate: .xlsx, .xls</p>
          </div>
        )}
        <input
          ref={fileInputRef}
          type="file"
          accept=".xlsx,.xls"
          className="hidden"
          onChange={handleFileSelect}
        />
      </div>

      <Card>
        <CardContent className="pt-4">
          <h4 className="font-medium mb-2 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-yellow-500" />
            Erwartetes Format
          </h4>
          <p className="text-sm text-gray-600 mb-3">
            Die Excel-Datei sollte folgende Spalten enthalten:
          </p>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-sm">
            <Badge variant="outline" className="justify-center">Personalnummer *</Badge>
            <Badge variant="outline" className="justify-center">Nachname *</Badge>
            <Badge variant="outline" className="justify-center">Vorname *</Badge>
            <Badge variant="outline" className="justify-center">E-Mail</Badge>
            <Badge variant="outline" className="justify-center">Funktion</Badge>
            <Badge variant="outline" className="justify-center">Departement *</Badge>
            <Badge variant="outline" className="justify-center">Verwaltungseinheit *</Badge>
            <Badge variant="outline" className="justify-center">Kostenstelle</Badge>
          </div>
          <p className="text-xs text-gray-500 mt-2">
            * = Pflichtfeld | Personalnummer darf nur Ziffern enthalten | Anstellung wird aus Personalnummer abgeleitet (8 = intern, 6 = extern)
          </p>
          <div className="mt-3">
            <Button variant="outline" size="sm" onClick={downloadTemplate}>
              <Download className="h-4 w-4 mr-2" />
              Vorlage herunterladen (.xlsx)
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );

  const renderPreviewStep = () => {
    if (!previewResult) return null;
    const hasErrors = previewResult.invalidRows > 0;

    return (
      <div className="flex-1 overflow-hidden flex flex-col space-y-4">
        <div className="grid grid-cols-3 gap-4">
          <Card>
            <CardContent className="pt-4 text-center">
              <div className="text-2xl font-bold text-gray-800">{previewResult.totalRows}</div>
              <div className="text-sm text-gray-600">Zeilen gesamt</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4 text-center">
              <div className="text-2xl font-bold text-green-600">{previewResult.validRows}</div>
              <div className="text-sm text-gray-600">Gültig</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4 text-center">
              <div className="text-2xl font-bold text-red-600">{previewResult.invalidRows}</div>
              <div className="text-sm text-gray-600">Mit Fehlern</div>
            </CardContent>
          </Card>
        </div>

        {hasErrors && (
          <div className="flex items-start gap-2 p-3 rounded-md border border-red-200 bg-red-50 text-red-800 text-sm">
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
            <div>
              <strong>{previewResult.invalidRows}</strong> Zeile{previewResult.invalidRows !== 1 ? "n" : ""} enthalten Fehler und werden{" "}
              <strong>nicht</strong> importiert. Bitte prüfen Sie die rot markierten Zeilen, korrigieren Sie die Datei
              und laden Sie sie erneut hoch, oder bestätigen Sie den Import nur für die gültigen Zeilen.
            </div>
          </div>
        )}

        <div className="flex-1 overflow-hidden border rounded-md">
          <ScrollArea className="h-[420px] w-full">
            <Table className="min-w-[1200px]">
              <TableHeader className="sticky top-0 bg-white z-10">
                <TableRow>
                  <TableHead className="w-[60px]">Zeile</TableHead>
                  <TableHead className="w-[90px]">Status</TableHead>
                  <TableHead className="min-w-[110px]">Personal-Nr.</TableHead>
                  <TableHead className="min-w-[140px]">Nachname</TableHead>
                  <TableHead className="min-w-[140px]">Vorname</TableHead>
                  <TableHead className="min-w-[200px]">E-Mail</TableHead>
                  <TableHead className="min-w-[160px]">Funktion</TableHead>
                  <TableHead className="min-w-[80px]">Dep.</TableHead>
                  <TableHead className="min-w-[80px]">VE</TableHead>
                  <TableHead className="min-w-[100px]">KST</TableHead>
                  <TableHead className="min-w-[260px]">Fehler</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {previewResult.rows.map((row) => (
                  <TableRow
                    key={row.rowNumber}
                    className={row.isValid ? "" : "bg-red-50 hover:bg-red-100"}
                  >
                    <TableCell className="font-mono text-xs text-gray-500">
                      {row.rowNumber}
                    </TableCell>
                    <TableCell>
                      {row.isValid ? (
                        <Badge className="bg-green-100 text-green-800 border-green-200">
                          OK
                        </Badge>
                      ) : (
                        <Badge variant="destructive">Fehler</Badge>
                      )}
                    </TableCell>
                    <TableCell className="font-mono text-sm">
                      {row.personalNumber || "-"}
                    </TableCell>
                    <TableCell>{row.lastName || "-"}</TableCell>
                    <TableCell>{row.firstName || "-"}</TableCell>
                    <TableCell className="text-sm">{row.email || "-"}</TableCell>
                    <TableCell className="text-sm">{row.funktion || "-"}</TableCell>
                    <TableCell className="text-sm">{row.departement || "-"}</TableCell>
                    <TableCell className="text-sm">{row.verwaltungseinheit || "-"}</TableCell>
                    <TableCell className="font-mono text-sm">
                      {row.kostenstelle || "-"}
                    </TableCell>
                    <TableCell className="text-xs text-red-700">
                      {row.errors.length > 0 ? (
                        <ul className="list-disc list-inside space-y-0.5">
                          {row.errors.map((err, i) => (
                            <li key={i}>{err}</li>
                          ))}
                        </ul>
                      ) : (
                        <span className="text-gray-400">-</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <ScrollBar orientation="horizontal" />
          </ScrollArea>
        </div>
      </div>
    );
  };

  const renderResultStep = () => {
    if (!importResult) return null;

    return (
      <div className="flex-1 overflow-hidden flex flex-col">
        <div className="grid grid-cols-4 gap-4 mb-4">
          <Card>
            <CardContent className="pt-4 text-center">
              <div className="text-2xl font-bold text-green-600">{importResult.created}</div>
              <div className="text-sm text-gray-600">Neu angelegt</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4 text-center">
              <div className="text-2xl font-bold text-blue-600">{importResult.updated}</div>
              <div className="text-sm text-gray-600">Aktualisiert</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4 text-center">
              <div className="text-2xl font-bold text-red-600">{importResult.errors}</div>
              <div className="text-sm text-gray-600">Fehler</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4 text-center">
              <div className="text-2xl font-bold text-yellow-600">
                {importResult.orphanedMitarbeiter.length}
              </div>
              <div className="text-sm text-gray-600">Zu prüfen</div>
            </CardContent>
          </Card>
        </div>

        <Tabs defaultValue="log" className="flex-1 overflow-hidden flex flex-col">
          <TabsList>
            <TabsTrigger value="log">
              <Users className="h-4 w-4 mr-2" />
              Protokoll ({importResult.log.length})
            </TabsTrigger>
            <TabsTrigger
              value="orphans"
              disabled={importResult.orphanedMitarbeiter.length === 0}
            >
              <UserX className="h-4 w-4 mr-2" />
              Zu prüfen ({importResult.orphanedMitarbeiter.length})
            </TabsTrigger>
          </TabsList>

          <TabsContent value="log" className="flex-1 overflow-hidden mt-4">
            <ScrollArea className="h-[300px] border rounded-md">
              <Table>
                <TableHeader className="sticky top-0 bg-white">
                  <TableRow>
                    <TableHead className="w-[100px]">Status</TableHead>
                    <TableHead className="w-[120px]">Personal-Nr.</TableHead>
                    <TableHead>Name</TableHead>
                    <TableHead>Details</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {importResult.log.map((entry, index) => (
                    <TableRow key={index}>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          {getLogIcon(entry.type)}
                          {getLogBadge(entry.type)}
                        </div>
                      </TableCell>
                      <TableCell className="font-mono text-sm">
                        {entry.personalNumber || "-"}
                      </TableCell>
                      <TableCell>{entry.name || "-"}</TableCell>
                      <TableCell className="text-sm">
                        {entry.message}
                        {entry.changes && (
                          <div className="mt-1 text-xs text-gray-500">
                            {Object.entries(entry.changes).map(([field, change]) => (
                              <div key={field}>
                                {field}:{" "}
                                <span className="line-through">
                                  {change.old || "(leer)"}
                                </span>{" "}
                                → {change.new || "(leer)"}
                              </div>
                            ))}
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </ScrollArea>
          </TabsContent>

          <TabsContent value="orphans" className="flex-1 overflow-hidden mt-4">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-sm text-gray-600">
                  Diese Mitarbeiter sind in KPFS aktiv, aber nicht in der Import-Datei vorhanden.
                  Wählen Sie die zu deaktivierenden Mitarbeiter aus.
                </p>
                {importResult.orphanedMitarbeiter.length > 0 && (
                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={handleDeactivateSelected}
                    disabled={selectedOrphans.size === 0 || isDeactivating}
                  >
                    {isDeactivating ? (
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    ) : (
                      <UserX className="h-4 w-4 mr-2" />
                    )}
                    {selectedOrphans.size} Mitarbeiter deaktivieren
                  </Button>
                )}
              </div>

              <ScrollArea className="h-[250px] border rounded-md">
                <Table>
                  <TableHeader className="sticky top-0 bg-white">
                    <TableRow>
                      <TableHead className="w-[50px]">
                        <Checkbox
                          checked={
                            importResult.orphanedMitarbeiter.length > 0 &&
                            selectedOrphans.size === importResult.orphanedMitarbeiter.length
                          }
                          onCheckedChange={toggleAllOrphans}
                        />
                      </TableHead>
                      <TableHead>Personal-Nr.</TableHead>
                      <TableHead>Nachname</TableHead>
                      <TableHead>Vorname</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {importResult.orphanedMitarbeiter.map((m) => (
                      <TableRow key={m.id}>
                        <TableCell>
                          <Checkbox
                            checked={selectedOrphans.has(m.id)}
                            onCheckedChange={() => toggleOrphanSelection(m.id)}
                          />
                        </TableCell>
                        <TableCell className="font-mono">{m.personalNumber}</TableCell>
                        <TableCell>{m.lastName}</TableCell>
                        <TableCell>{m.firstName}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </ScrollArea>
            </div>
          </TabsContent>
        </Tabs>
      </div>
    );
  };

  const validForImport = previewResult?.validRows ?? 0;

  return (
    <Dialog open={open} onOpenChange={handleDialogOpenChange}>
      <DialogContent className="max-w-6xl max-h-[90vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Upload className="h-5 w-5" />
            Mitarbeiter importieren
            {step === "preview" && (
              <Badge variant="outline" className="ml-2">
                Vorschau
              </Badge>
            )}
            {step === "result" && (
              <Badge variant="outline" className="ml-2">
                Ergebnis
              </Badge>
            )}
          </DialogTitle>
          <DialogDescription>
            {step === "upload" &&
              "Laden Sie eine Excel-Datei (.xlsx) mit Mitarbeiterdaten hoch. Die Daten werden vor dem Import zur Prüfung angezeigt."}
            {step === "preview" &&
              "Bitte prüfen Sie die hochgeladenen Daten. Erst nach Bestätigung werden die Daten in die Datenbank übernommen."}
            {step === "result" &&
              "Der Import wurde abgeschlossen. Bestehende Mitarbeiter wurden anhand der Personalnummer aktualisiert."}
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-hidden flex flex-col">
          {step === "upload" && renderUploadStep()}
          {step === "preview" && renderPreviewStep()}
          {step === "result" && renderResultStep()}
        </div>

        <DialogFooter>
          {step === "upload" && (
            <>
              <Button variant="outline" onClick={handleClose}>
                Abbrechen
              </Button>
              <Button onClick={handlePreview} disabled={!selectedFile || isPreviewing}>
                {isPreviewing ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Prüfe Datei...
                  </>
                ) : (
                  <>
                    <FileSpreadsheet className="h-4 w-4 mr-2" />
                    Daten prüfen
                  </>
                )}
              </Button>
            </>
          )}

          {step === "preview" && (
            <>
              <Button
                variant="outline"
                onClick={handleCancelPreview}
                disabled={isCommitting}
              >
                Abbrechen
              </Button>
              <Button
                onClick={handleConfirmImport}
                disabled={isCommitting || validForImport === 0}
                className="bg-blue-600 hover:bg-blue-700"
              >
                {isCommitting ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Importiere...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-4 w-4 mr-2" />
                    Import bestätigen ({validForImport})
                  </>
                )}
              </Button>
            </>
          )}

          {step === "result" && (
            <>
              <Button variant="outline" onClick={resetState}>
                Neuer Import
              </Button>
              <Button onClick={handleClose}>Schliessen</Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
