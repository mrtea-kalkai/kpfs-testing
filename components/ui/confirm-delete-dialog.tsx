"use client";

import React from "react";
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
import { AlertTriangle, Trash2, Info } from "lucide-react";

type DialogVariant = "default" | "danger" | "warning" | "info";

interface ConfirmDeleteDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void | Promise<void>;
  title?: string;
  description?: string;
  itemName?: string;
  confirmText?: string;
  cancelText?: string;
  variant?: DialogVariant;
  hideCancel?: boolean;
}

export function ConfirmDeleteDialog({
  open,
  onOpenChange,
  onConfirm,
  title = "Wirklich löschen?",
  description,
  itemName,
  confirmText = "Löschen",
  cancelText = "Abbrechen",
  variant = "danger",
  hideCancel = false,
}: ConfirmDeleteDialogProps) {
  const handleConfirm = async () => {
    await onConfirm();
    onOpenChange(false);
  };

  // Build description text
  const descriptionText =
    description ||
    (itemName
      ? `Möchten Sie "${itemName}" wirklich löschen? Diese Aktion kann nicht rückgängig gemacht werden.`
      : "Diese Aktion kann nicht rückgängig gemacht werden.");

  const renderIcon = () => {
    switch (variant) {
      case "danger":
        return (
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-red-100">
            <AlertTriangle className="h-5 w-5 text-red-600" />
          </div>
        );
      case "warning":
        return (
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-yellow-100">
            <AlertTriangle className="h-5 w-5 text-yellow-600" />
          </div>
        );
      case "info":
        return (
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-blue-100">
            <Info className="h-5 w-5 text-blue-600" />
          </div>
        );
      default:
        return (
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-orange-100">
            <Trash2 className="h-5 w-5 text-orange-600" />
          </div>
        );
    }
  };

  const actionClass =
    variant === "danger"
      ? "bg-red-600 hover:bg-red-700 focus:ring-red-600"
      : variant === "warning"
      ? "bg-yellow-600 hover:bg-yellow-700 focus:ring-yellow-600"
      : variant === "info"
      ? "bg-blue-600 hover:bg-blue-700 focus:ring-blue-600"
      : "";

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className="glass-effect">
        <AlertDialogHeader>
          <div className="flex items-center gap-3">
            {renderIcon()}
            <AlertDialogTitle className="text-left">{title}</AlertDialogTitle>
          </div>
          <AlertDialogDescription className="text-left pt-2">
            {descriptionText}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          {!hideCancel && <AlertDialogCancel>{cancelText}</AlertDialogCancel>}
          <AlertDialogAction onClick={handleConfirm} className={actionClass}>
            {confirmText}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

// Hook für einfache Verwendung
export function useConfirmDelete() {
  const [isOpen, setIsOpen] = React.useState(false);
  const [config, setConfig] = React.useState<{
    onConfirm: () => void | Promise<void>;
    title?: string;
    description?: string;
    itemName?: string;
    confirmText?: string;
    cancelText?: string;
    variant?: DialogVariant;
    hideCancel?: boolean;
  }>({
    onConfirm: () => {},
  });

  const confirm = React.useCallback(
    (options: {
      onConfirm: () => void | Promise<void>;
      title?: string;
      description?: string;
      itemName?: string;
      confirmText?: string;
      cancelText?: string;
      variant?: DialogVariant;
      hideCancel?: boolean;
    }) => {
      setConfig(options);
      setIsOpen(true);
    },
    []
  );

  const dialog = (
    <ConfirmDeleteDialog
      open={isOpen}
      onOpenChange={setIsOpen}
      onConfirm={config.onConfirm}
      title={config.title}
      description={config.description}
      itemName={config.itemName}
      confirmText={config.confirmText}
      cancelText={config.cancelText}
      variant={config.variant}
      hideCancel={config.hideCancel}
    />
  );

  return { confirm, dialog };
}
