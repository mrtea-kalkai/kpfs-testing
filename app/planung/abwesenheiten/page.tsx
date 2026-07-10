"use client";

import React, { useEffect, useState } from "react";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { useOptionalUnsavedChanges } from "@/hooks/use-unsaved-changes";
import { usePermissions } from "@/hooks/use-permissions";
import MeineAbwesenheitenTab from "@/components/absences/MeineAbwesenheitenTab";
import GenehmigungTab from "@/components/absences/GenehmigungTab";
import StandardCalendarTab from "@/components/absences/StandardCalendarTab";

interface User {
  id: string;
  email: string;
  full_name: string;
  role: string;
}

type TabKey = "meine" | "genehmigung" | "standardkalender";

export default function Abwesenheitsplanung() {
  const { setHasUnsavedChanges } = useOptionalUnsavedChanges();
  const { appRole, isLoading: isPermissionsLoading } = usePermissions();
  const isAdmin = appRole === "kpfs_admin";

  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState<boolean>(true);
  const [activeTab, setActiveTab] = useState<TabKey>("meine");

  // Form-open states are tracked per tab (to allow disabling the toolbar button)
  const [showMeineForm, setShowMeineForm] = useState<boolean>(false);
  const [showStandardForm, setShowStandardForm] = useState<boolean>(false);

  useEffect(() => {
    setHasUnsavedChanges(showMeineForm || showStandardForm);
  }, [showMeineForm, showStandardForm, setHasUnsavedChanges]);

  useEffect(() => {
    const fetchUser = async () => {
      try {
        const response = await fetch("/api/users/me");
        if (!response.ok) throw new Error("Failed to fetch user");
        const user: User = await response.json();
        setCurrentUser(user);
      } catch (error) {
        console.error("Nicht authentifiziert", error);
      } finally {
        setIsAuthLoading(false);
      }
    };
    fetchUser();
  }, []);

  // If the admin-only tab is somehow active for a non-admin, fall back.
  useEffect(() => {
    if (
      !isAdmin &&
      (activeTab === "genehmigung" || activeTab === "standardkalender")
    ) {
      setActiveTab("meine");
    }
  }, [isAdmin, activeTab]);

  const handleNewClick = () => {
    if (activeTab === "meine") setShowMeineForm(true);
    else if (activeTab === "standardkalender") setShowStandardForm(true);
  };

  if (isAuthLoading || isPermissionsLoading) {
    return (
      <div className="min-h-screen gradient-bg p-6">
        <div className="max-w-6xl mx-auto">
          <p className="text-gray-500">Wird geladen…</p>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <div className="p-6 text-center">
        <p>Bitte melden Sie sich an, um Ihre Abwesenheiten zu verwalten.</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen gradient-bg p-6">
      <div className="max-w-6xl mx-auto">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-8 gap-4">
          <div>
            <h1 className="text-3xl md:text-4xl font-bold text-gray-900 mb-2">
              Abwesenheitsplanung
            </h1>
          </div>
        </div>

        <Tabs
          value={activeTab}
          onValueChange={(v) => setActiveTab(v as TabKey)}
          className="w-full"
        >
          <TabsList className="mb-6">
            <TabsTrigger value="meine">Meine Abwesenheiten</TabsTrigger>
            {isAdmin && (
              <TabsTrigger value="genehmigung">Genehmigungen</TabsTrigger>
            )}
            {isAdmin && (
              <TabsTrigger value="standardkalender">
                Standardkalender
              </TabsTrigger>
            )}
          </TabsList>

          <TabsContent value="meine">
            <MeineAbwesenheitenTab
              currentUser={currentUser}
              isAdmin={isAdmin}
              showForm={showMeineForm}
              onShowFormChange={setShowMeineForm}
              onNewClick={handleNewClick}
            />
          </TabsContent>

          {isAdmin && (
            <TabsContent value="genehmigung">
              <GenehmigungTab currentUser={currentUser} />
            </TabsContent>
          )}

          {isAdmin && (
            <TabsContent value="standardkalender">
              <StandardCalendarTab
                showForm={showStandardForm}
                onShowFormChange={setShowStandardForm}
                onNewClick={handleNewClick}
              />
            </TabsContent>
          )}
        </Tabs>
      </div>
    </div>
  );
}
