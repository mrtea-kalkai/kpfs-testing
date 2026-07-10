"use client";

import React from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FolderOpen, Calendar, User, ArrowRight } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { format } from "date-fns";
import { de } from "date-fns/locale";
import Link from "next/link";
import { ProgramDTO } from "@/lib/types";

interface ActiveProgramsProps {
  programs: ProgramDTO[];
  isLoading: boolean;
  getStatusColor: (status: string) => string;
  getStatusText: (status: string) => string;
}

export default function ActivePrograms({
  programs,
  isLoading,
  getStatusColor,
  getStatusText,
}: ActiveProgramsProps) {
  const activePrograms = programs.filter((p) => p.is_active !== false).slice(0, 3);

  return (
    <Card className="glass-effect hover-lift">
      <CardHeader className="pb-4">
        <div className="flex justify-between items-center">
          <CardTitle className="text-xl font-bold flex items-center gap-2">
            <FolderOpen className="w-5 h-5 text-blue-600" />
            Aktive Programme
          </CardTitle>
          <Link href="/programme">
            <Button variant="outline" size="sm" className="hover-lift">
              Alle anzeigen
              <ArrowRight className="w-4 h-4 ml-1" />
            </Button>
          </Link>
        </div>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="space-y-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="p-4 border rounded-lg">
                <div className="flex justify-between items-start mb-3">
                  <Skeleton className="h-5 w-48" />
                  <Skeleton className="h-6 w-16 rounded-full" />
                </div>
                <Skeleton className="h-4 w-full mb-2" />
                <div className="flex gap-4 text-sm">
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-4 w-32" />
                </div>
              </div>
            ))}
          </div>
        ) : activePrograms.length > 0 ? (
          <div className="space-y-4">
            {activePrograms.map((program) => (
              <div
                key={program.id}
                className="p-4 border rounded-lg bg-white/50 hover:bg-white/80 transition-colors"
              >
                <div className="flex justify-between items-start mb-3">
                  <h4 className="font-semibold text-gray-900">{program.name}</h4>
                  <Badge className={`${getStatusColor(program.status)} border`}>
                    {getStatusText(program.status)}
                  </Badge>
                </div>
                {program.description && (
                  <p className="text-gray-600 text-sm mb-3 line-clamp-2">
                    {program.description}
                  </p>
                )}
                <div className="flex gap-4 text-sm text-gray-500">
                  {program.start_date && (
                    <div className="flex items-center gap-1">
                      <Calendar className="w-4 h-4" />
                      {format(new Date(program.start_date), "dd.MM.yyyy", {
                        locale: de,
                      })}
                    </div>
                  )}
                  {program.program_manager && (
                    <div className="flex items-center gap-1">
                      <User className="w-4 h-4" />
                      {program.program_manager}
                    </div>
                  )}
                  {program.total_budget && (
                    <div className="font-medium text-green-600">
                      CHF {program.total_budget.toLocaleString("de-CH")}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center py-8">
            <FolderOpen className="w-12 h-12 text-gray-300 mx-auto mb-4" />
            <h3 className="text-lg font-medium text-gray-900 mb-2">
              Keine aktiven Programme
            </h3>
            <p className="text-gray-500 mb-4">
              Erstellen Sie Ihr erstes Programm, um zu beginnen.
            </p>
            <Link href="/programme">
              <Button className="bg-gradient-to-r from-blue-600 to-blue-700">
                Programm erstellen
              </Button>
            </Link>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
