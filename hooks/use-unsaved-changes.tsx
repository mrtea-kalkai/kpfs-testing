"use client";

import * as React from "react";
import { useRouter, usePathname } from "next/navigation";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { AlertTriangle } from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

interface UnsavedChangesContextType {
  hasUnsavedChanges: boolean;
  setHasUnsavedChanges: (value: boolean) => void;
  confirmNavigation: (targetUrl: string) => boolean;
}

const UnsavedChangesContext =
  React.createContext<UnsavedChangesContextType | null>(null);

interface PendingNavigation {
  url: string;
}

interface UnsavedChangesProviderProps {
  children: React.ReactNode;
}

export function UnsavedChangesProvider({
  children,
}: UnsavedChangesProviderProps) {
  const [hasUnsavedChanges, setHasUnsavedChanges] = React.useState(false);
  const [showDialog, setShowDialog] = React.useState(false);
  const [pendingNavigation, setPendingNavigation] =
    React.useState<PendingNavigation | null>(null);
  const router = useRouter();
  const pathname = usePathname();

  // Reset unsaved changes when pathname changes (navigation was confirmed)
  React.useEffect(() => {
    setHasUnsavedChanges(false);
  }, [pathname]);

  // Handle browser's beforeunload event for tab close/refresh
  React.useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasUnsavedChanges) {
        e.preventDefault();
        e.returnValue =
          "Achtung: Nicht gespeicherte Änderungen gehen beim Seitenwechsel verloren.";
        return e.returnValue;
      }
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [hasUnsavedChanges]);

  const confirmNavigation = React.useCallback(
    (targetUrl: string): boolean => {
      if (!hasUnsavedChanges) {
        return true;
      }

      // Show dialog and store pending navigation
      setPendingNavigation({ url: targetUrl });
      setShowDialog(true);
      return false;
    },
    [hasUnsavedChanges]
  );

  const handleConfirmLeave = React.useCallback(() => {
    if (pendingNavigation) {
      setHasUnsavedChanges(false);
      setShowDialog(false);
      router.push(pendingNavigation.url);
      setPendingNavigation(null);
    }
  }, [pendingNavigation, router]);

  const handleCancelLeave = React.useCallback(() => {
    setShowDialog(false);
    setPendingNavigation(null);
  }, []);

  const contextValue = React.useMemo(
    () => ({
      hasUnsavedChanges,
      setHasUnsavedChanges,
      confirmNavigation,
    }),
    [hasUnsavedChanges, confirmNavigation]
  );

  return (
    <UnsavedChangesContext.Provider value={contextValue}>
      {children}

      <AlertDialog open={showDialog} onOpenChange={setShowDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-amber-100">
                <AlertTriangle className="h-5 w-5 text-amber-600" />
              </div>
              <AlertDialogTitle>Nicht gespeicherte Änderungen</AlertDialogTitle>
            </div>
            <AlertDialogDescription className="pt-2 text-gray-700">
              Achtung: Nicht gespeicherte Änderungen gehen beim Seitenwechsel
              verloren.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <AlertDialogCancel onClick={handleCancelLeave}>
                    Abbrechen
                  </AlertDialogCancel>
                </TooltipTrigger>
                <TooltipContent>
                  <p>
                    Nein, ich möchte auf der Seite bleiben, um die Daten zu
                    speichern.
                  </p>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>

            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <AlertDialogAction
                    onClick={handleConfirmLeave}
                    className="bg-amber-600 hover:bg-amber-700 focus:ring-amber-600 text-black"
                  >
                    OK
                  </AlertDialogAction>
                </TooltipTrigger>
                <TooltipContent>
                  <p>
                    Ich bin damit einverstanden, dass die Daten verloren gehen.
                  </p>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </UnsavedChangesContext.Provider>
  );
}

export function useUnsavedChanges() {
  const context = React.useContext(UnsavedChangesContext);

  if (!context) {
    throw new Error(
      "useUnsavedChanges must be used within an UnsavedChangesProvider"
    );
  }

  return context;
}

// Optional hook that returns a safe setter that doesn't throw if outside provider
export function useOptionalUnsavedChanges() {
  const context = React.useContext(UnsavedChangesContext);

  return {
    hasUnsavedChanges: context?.hasUnsavedChanges ?? false,
    setHasUnsavedChanges: context?.setHasUnsavedChanges ?? (() => {}),
    confirmNavigation: context?.confirmNavigation ?? (() => true),
  };
}
