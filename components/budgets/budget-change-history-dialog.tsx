"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCurrency } from "@/lib/utils";
import { BudgetChangeHistoryDTO, BudgetChangeHistoryDTOArraySchema } from "@/lib/types";
import { format } from "date-fns";
import { de } from "date-fns/locale";

// Component for truncated text with tooltip only when actually truncated
interface TruncatedTextWithTooltipProps {
  text: string;
  maxWidth?: string;
}

function TruncatedTextWithTooltip({ text, maxWidth = "300px" }: TruncatedTextWithTooltipProps) {
  const textRef = useRef<HTMLDivElement>(null);
  const [isTruncated, setIsTruncated] = useState(false);

  const checkTruncation = useCallback(() => {
    const element = textRef.current;
    if (element) {
      setIsTruncated(element.scrollWidth > element.clientWidth);
    }
  }, []);

  useEffect(() => {
    checkTruncation();
    // Re-check on window resize
    window.addEventListener("resize", checkTruncation);
    return () => window.removeEventListener("resize", checkTruncation);
  }, [checkTruncation, text]);

  if (!isTruncated) {
    return (
      <div
        ref={textRef}
        className="truncate"
        style={{ maxWidth }}
      >
        {text}
      </div>
    );
  }

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div
          ref={textRef}
          className="truncate cursor-help"
          style={{ maxWidth }}
        >
          {text}
        </div>
      </TooltipTrigger>
      <TooltipContent side="top" className="max-w-md whitespace-pre-wrap">
        {text}
      </TooltipContent>
    </Tooltip>
  );
}

interface BudgetChangeHistoryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  entityType: "cost_center" | "epic";
  entityId: string;
  entityName: string;
}

export default function BudgetChangeHistoryDialog({
  open,
  onOpenChange,
  entityType,
  entityId,
  entityName,
}: BudgetChangeHistoryDialogProps) {
  const [history, setHistory] = useState<BudgetChangeHistoryDTO[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const loadHistory = async () => {
      if (!open || !entityId) return;
      
      setIsLoading(true);
      setError(null);
      
      try {
        const response = await fetch(
          `/api/budget-change-history?entity_type=${entityType}&entity_id=${entityId}`
        );
        
        if (!response.ok) {
          throw new Error(`HTTP error: ${response.status}`);
        }
        
        const data = await response.json();
        const validated = BudgetChangeHistoryDTOArraySchema.parse(data);
        setHistory(validated);
      } catch (err) {
        console.error("Error loading budget change history:", err);
        setError(err instanceof Error ? err.message : "Fehler beim Laden");
      } finally {
        setIsLoading(false);
      }
    };

    loadHistory();
  }, [open, entityType, entityId]);

  const formatDateTime = (dateString: string | undefined) => {
    if (!dateString) return "-";
    try {
      return format(new Date(dateString), "dd.MM.yyyy HH:mm", { locale: de });
    } catch {
      return "-";
    }
  };

  const formatDate = (dateString: string | null | undefined) => {
    if (!dateString) return "-";
    try {
      return format(new Date(dateString), "dd.MM.yyyy", { locale: de });
    } catch {
      return "-";
    }
  };

  const entityLabel = entityType === "cost_center" ? "Kostenträger" : "Epic";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[900px] max-h-[80vh]">
        <DialogHeader>
          <DialogTitle>
            Änderungsverlauf: {entityName}
          </DialogTitle>
        </DialogHeader>
        
        <div className="overflow-auto max-h-[60vh]">
          {isLoading ? (
            <div className="space-y-2">
              {[1, 2, 3].map((i) => (
                <div key={i} className="flex gap-4">
                  <Skeleton className="h-10 flex-1" />
                  <Skeleton className="h-10 flex-1" />
                  <Skeleton className="h-10 flex-1" />
                  <Skeleton className="h-10 flex-1" />
                  <Skeleton className="h-10 flex-1" />
                  <Skeleton className="h-10 flex-1" />
                </div>
              ))}
            </div>
          ) : error ? (
            <div className="text-center py-8 text-red-500">
              {error}
            </div>
          ) : history.length === 0 ? (
            <div className="text-center py-8 text-gray-500">
              Keine Änderungen für diesen {entityLabel} vorhanden.
            </div>
          ) : (
            <TooltipProvider>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="min-w-[160px]">Änderungsdatum</TableHead>
                    <TableHead className="min-w-[120px]">Budget</TableHead>
                    <TableHead className="min-w-[100px]">Startdatum</TableHead>
                    <TableHead className="min-w-[100px]">Enddatum</TableHead>
                    <TableHead className="min-w-[200px]">Bemerkung</TableHead>
                    <TableHead className="min-w-[130px]">Gespeichert durch</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {history.map((entry) => (
                    <TableRow key={entry.id}>
                      <TableCell className="font-medium">
                        {formatDateTime(entry.changed_date)}
                      </TableCell>
                      <TableCell>
                        {entry.budget !== null && entry.budget !== undefined
                          ? formatCurrency(entry.budget)
                          : "-"}
                      </TableCell>
                      <TableCell>{formatDate(entry.start_date)}</TableCell>
                      <TableCell>{formatDate(entry.end_date)}</TableCell>
                      <TableCell>
                        <TruncatedTextWithTooltip text={entry.remark} maxWidth="300px" />
                      </TableCell>
                      <TableCell>{entry.changed_by}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TooltipProvider>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
