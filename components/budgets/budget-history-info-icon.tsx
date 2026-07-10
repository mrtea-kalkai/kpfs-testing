"use client";

import React, { useState } from "react";
import { Info } from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import BudgetChangeHistoryDialog from "./budget-change-history-dialog";

interface BudgetHistoryInfoIconProps {
  entityType: "cost_center" | "epic";
  entityId: string;
  entityName: string;
}

export default function BudgetHistoryInfoIcon({
  entityType,
  entityId,
  entityName,
}: BudgetHistoryInfoIconProps) {
  const [dialogOpen, setDialogOpen] = useState(false);

  return (
    <>
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={() => setDialogOpen(true)}
              className="inline-flex items-center justify-center text-gray-400 hover:text-blue-600 transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-1 rounded"
            >
              <Info className="h-4 w-4" />
            </button>
          </TooltipTrigger>
          <TooltipContent>
            <p className="max-w-xs">
              Mit Klick auf das Info-Symbol werden die Veränderungen des Budgets, Start- und Enddatums eingeblendet.
            </p>
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>

      <BudgetChangeHistoryDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        entityType={entityType}
        entityId={entityId}
        entityName={entityName}
      />
    </>
  );
}
