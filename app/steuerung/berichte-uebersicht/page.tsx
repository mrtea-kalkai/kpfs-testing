"use client";

import React, { useState } from "react";
import {
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
} from "@/components/ui/tabs";
import { BarChart3 } from "lucide-react";
import KostenuebersichtTab from "./components/KostenuebersichtTab";
import PhasenKostentraegerTab from "./components/PhasenKostentraegerTab";

export default function BerichteUebersichtPage() {
  const [activeTab, setActiveTab] = useState<"kostenuebersicht" | "phasen">(
    "kostenuebersicht"
  );

  return (
    <div className="min-h-screen gradient-bg p-6">
      <div className="max-w-[1600px] mx-auto space-y-6">
        <div className="flex justify-between items-center">
          <div>
            <h1 className="text-3xl font-bold text-gray-900 mb-2 flex items-center gap-2">
              <BarChart3 className="w-8 h-8" />
              Berichte
            </h1>
          </div>
        </div>

        <Tabs
          value={activeTab}
          onValueChange={(value) =>
            setActiveTab(value as "kostenuebersicht" | "phasen")
          }
        >
          <TabsList>
            <TabsTrigger value="kostenuebersicht">Kostenübersicht</TabsTrigger>
            <TabsTrigger value="phasen">
              Phasen / Kostenträger / Epics
            </TabsTrigger>
          </TabsList>

          <TabsContent value="kostenuebersicht">
            <KostenuebersichtTab />
          </TabsContent>

          <TabsContent value="phasen">
            <PhasenKostentraegerTab />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
