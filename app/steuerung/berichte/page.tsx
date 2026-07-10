"use client";

import React, { useState } from "react";
import {
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
} from "@/components/ui/tabs";
import { Download } from "lucide-react";
import PlanungTab from "./components/PlanungTab";
import BudgetTab from "./components/BudgetTab";

export default function SteuerungBerichtePage() {
  const [activeTab, setActiveTab] = useState<"planung" | "budget">("planung");

  return (
    <div className="min-h-screen gradient-bg p-6">
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="flex justify-between items-center">
          <div>
            <h1 className="text-3xl font-bold text-gray-900 mb-2 flex items-center gap-2">
              <Download className="w-8 h-8" />
              Exports
            </h1>
            <p className="text-gray-600">
              Rohdatenexport für Pivot-Auswertungen und BI-Tools
            </p>
          </div>
        </div>

        <Tabs
          value={activeTab}
          onValueChange={(v) => setActiveTab(v as "planung" | "budget")}
        >
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="planung">Planung</TabsTrigger>
            <TabsTrigger value="budget">Budget</TabsTrigger>
          </TabsList>

          <TabsContent value="planung" className="mt-6">
            <PlanungTab />
          </TabsContent>

          <TabsContent value="budget" className="mt-6">
            <BudgetTab />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
