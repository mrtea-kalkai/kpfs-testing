"use client";

import { useEffect, useState } from "react";
import { Users, ShieldAlert, Shield } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import UserPermissionManagement from "@/components/admin/UserPermissionManagement";

interface User {
  id: string;
  email?: string | null;
  full_name?: string | null;
  role?: string | null;
}

export default function UserManagementPage() {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const loadUser = async () => {
      try {
        const response = await fetch("/api/users/me");
        if (response.ok) {
          const user = await response.json();
          setCurrentUser(user);
        } else {
          console.error("Failed to fetch user:", response.status);
          setCurrentUser(null);
        }
      } catch (error) {
        console.error("Fehler beim Laden des Benutzers:", error);
        setCurrentUser(null);
      }
      setIsLoading(false);
    };
    loadUser();
  }, []);

  const isAdmin = currentUser?.role === 'admin';

  if (isLoading) {
    return (
      
        <div className="p-6">Laden...</div>
      
    );
  }

  if (!isAdmin) {
    return (
      
        <div className="min-h-screen gradient-bg p-6">
          <div className="max-w-7xl mx-auto">
            <Card className="glass-effect">
              <CardContent className="p-8 text-center">
                <div className="flex flex-col items-center gap-4">
                  <ShieldAlert className="w-16 h-16 text-red-500" />
                  <h2 className="text-2xl font-bold">Zugriff verweigert</h2>
                  <p className="text-gray-600">
                    Sie haben nicht die erforderlichen Berechtigungen, um diese Seite anzuzeigen.
                    Nur Benutzer mit der systemseitigen Admin-Rolle (BIT-Admin) können auf die Benutzerverwaltung zugreifen.
                  </p>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      
    );
  }

  return (
    
      <div className="min-h-screen gradient-bg p-6">
        <div className="max-w-7xl mx-auto">
          <div className="mb-8">
            <h1 className="text-3xl font-bold text-gray-900 mb-2 flex items-center gap-2">
              <Users className="w-8 h-8" />
              Benutzerverwaltung
            </h1>
            <p className="text-gray-600">
              Verwalten Sie Benutzerrollen und Berechtigungen für das KPFS-System
            </p>
            {currentUser && (
              <div className="mt-4">
                <Badge className="bg-purple-100 text-purple-800 border-purple-200">
                  <Shield className="w-3 h-3 mr-1" />
                  Sie sind als BIT-Admin angemeldet
                </Badge>
              </div>
            )}
          </div>

          <UserPermissionManagement />
        </div>
      </div>
    
  );
}
