"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { TableCell, TableRow } from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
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
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import {
  Plus,
  Shield,
  Trash2,
  Edit,
  Search,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  KeyRound,
  AlertTriangle,
  MoreVertical,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { fetchAPI } from "@/lib/api";
import {
  UserDTOArraySchema,
  ProgramDTOArraySchema,
  MitarbeiterDTOArraySchema,
  type UserDTO,
  type ProgramDTO,
  type MitarbeiterDTO,
} from "@/lib/types";
import { toast } from "sonner";
import { useConfirmDelete } from "@/components/ui/confirm-delete-dialog";
import { MitarbeiterEmailCombobox } from "./mitarbeiter-email-combobox";
import {
  DEPARTEMENTE,
  getVerwaltungseinheitOptions,
} from "@/lib/departemente-config";

/**
 * Available application roles for the user management screen.
 */
const APP_ROLE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "kpfs_admin", label: "KPFS Administrator" },
  { value: "programmleiter", label: "Programmleiter" },
];

const APP_ROLE_LABELS: Record<string, string> = Object.fromEntries(
  APP_ROLE_OPTIONS.map((opt) => [opt.value, opt.label]),
);

function getRoleColor(role: string | null | undefined): string {
  switch (role) {
    case "kpfs_admin":
      return "bg-purple-100 text-purple-800 border-purple-200";
    case "programmleiter":
      return "bg-blue-100 text-blue-800 border-blue-200";
    default:
      return "bg-gray-100 text-gray-600 border-gray-200";
  }
}

/** Roles that may be tied to a specific program. */
function roleRequiresProgram(role: string): boolean {
  return role !== "" && role !== "kpfs_admin";
}

/**
 * Lightweight e-mail validation – matches the standard RFC-ish shape
 * (local@domain.tld). Verified server-side again via Zod's `.email()`,
 * but useful here to render a Hinweis when a selected Mitarbeiter lacks
 * a usable e-mail address.
 */
function isValidEmail(value: string | null | undefined): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

type SortDirection = "asc" | "desc" | null;
type SortField =
  | "departement"
  | "verwaltungseinheit"
  | "personal_number"
  | "last_name"
  | "first_name"
  | "email"
  | "anstellung"
  | "app_role"
  | "program"
  | "mitarbeiter_status";

interface SortState {
  field: SortField | null;
  direction: SortDirection;
}

const ITEMS_PER_BATCH = 50;

/**
 * Scrollable table with a sticky header (analog zu /stammdaten/mitarbeiter).
 */
const StickyScrollTable = React.forwardRef<
  HTMLDivElement,
  {
    headerContent: React.ReactNode;
    children: React.ReactNode;
    footer?: React.ReactNode;
    className?: string;
  }
>(function StickyScrollTable(
  { headerContent, children, footer, className = "" },
  scrollContainerRef,
) {
  return (
    <div className={`rounded-md bg-white ${className}`}>
      <div
        ref={scrollContainerRef}
        className="overflow-auto border border-gray-200 rounded-md"
        style={{ maxHeight: "calc(100vh - 420px)" }}
      >
        <table className="w-full caption-bottom text-sm">
          <thead className="[&_tr]:border-b sticky top-0 z-10 bg-white shadow-[0_2px_6px_-1px_rgba(0,0,0,0.12)]">
            {headerContent}
          </thead>
          <tbody className="[&_tr:last-child]:border-0">{children}</tbody>
        </table>
        {footer}
      </div>
    </div>
  );
});

export default function UserPermissionManagement() {
  const { confirm: confirmDelete, dialog: deleteDialog } = useConfirmDelete();
  const [users, setUsers] = useState<UserDTO[]>([]);
  const [programs, setPrograms] = useState<ProgramDTO[]>([]);
  const [mitarbeiter, setMitarbeiter] = useState<MitarbeiterDTO[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [showAddDialog, setShowAddDialog] = useState(false);

  const [newAssignment, setNewAssignment] = useState<{
    email: string;
    full_name: string;
    app_role: string;
    program_id: string;
  }>({
    email: "",
    full_name: "",
    app_role: "",
    program_id: "",
  });

  const [editingUser, setEditingUser] = useState<UserDTO | null>(null);
  const [editRole, setEditRole] = useState<string>("");
  const [editProgramId, setEditProgramId] = useState<string>("");

  // Reset-Passwort Dialog
  const [resetUser, setResetUser] = useState<UserDTO | null>(null);
  const [isResettingPassword, setIsResettingPassword] = useState(false);
  /** Default-Passwort, das beim Reset gesetzt wird. */
  const DEFAULT_PASSWORD = "kpfs12345";

  // Search & filters
  const [searchQuery, setSearchQuery] = useState("");
  const [filterDepartement, setFilterDepartement] = useState<string>("all");
  const [filterVerwaltungseinheit, setFilterVerwaltungseinheit] =
    useState<string>("all");
  const [filterAnstellung, setFilterAnstellung] = useState<string>("all");
  const [filterRole, setFilterRole] = useState<string>("all");
  const [filterProgram, setFilterProgram] = useState<string>("all");

  // Sort
  const [sortState, setSortState] = useState<SortState>({
    field: null,
    direction: null,
  });

  // Infinite scroll
  const [displayCount, setDisplayCount] = useState<number>(ITEMS_PER_BATCH);
  const [scrollContainer, setScrollContainer] =
    useState<HTMLDivElement | null>(null);
  const scrollContainerCallbackRef = useCallback(
    (node: HTMLDivElement | null) => {
      setScrollContainer(node);
    },
    [],
  );

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [usersData, programsData, mitarbeiterData] = await Promise.all([
        fetchAPI("/api/users", UserDTOArraySchema),
        fetchAPI("/api/programs", ProgramDTOArraySchema),
        fetchAPI("/api/mitarbeiter", MitarbeiterDTOArraySchema),
      ]);
      setUsers(usersData);
      setPrograms(programsData);
      setMitarbeiter(mitarbeiterData);
    } catch (error) {
      console.error("Fehler beim Laden der Daten:", error);
      toast.error("Fehler beim Laden der Daten");
    }
    setIsLoading(false);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  /** Users that already have a role assigned (shown in the table). */
  const assignedUsers = useMemo(
    () => users.filter((u) => !!u.app_role),
    [users],
  );

  /** E-mails already assigned, normalised to lowercase. */
  const assignedEmails = useMemo(
    () =>
      assignedUsers
        .map((u) => u.email?.trim().toLowerCase() ?? "")
        .filter((e): e is string => !!e),
    [assignedUsers],
  );

  const programNameById = useMemo(() => {
    const map = new Map<string, string>();
    programs.forEach((p) => {
      if (p.id) map.set(p.id, p.name ?? "—");
    });
    return map;
  }, [programs]);

  /** Lookup: e-mail (lowercased) -> Mitarbeiter. */
  const mitarbeiterByEmail = useMemo(() => {
    const map = new Map<string, MitarbeiterDTO>();
    mitarbeiter.forEach((m) => {
      const e = m.email?.trim().toLowerCase();
      if (e) map.set(e, m);
    });
    return map;
  }, [mitarbeiter]);

  /** VE options depend on the selected Departement (alphabetisch sortiert nach Kürzel). */
  const verwaltungseinheitOptions = useMemo(() => {
    const opts =
      filterDepartement === "all"
        ? getVerwaltungseinheitOptions()
        : getVerwaltungseinheitOptions(filterDepartement);
    return [...opts].sort((a, b) =>
      a.label.localeCompare(b.label, "de", { sensitivity: "base" }),
    );
  }, [filterDepartement]);

  // Reset VE filter when departement changes
  useEffect(() => {
    setFilterVerwaltungseinheit("all");
  }, [filterDepartement]);

  /**
   * Decorated rows: combine user + matching Mitarbeiter (by email).
   */
  const decoratedRows = useMemo(() => {
    return assignedUsers.map((user) => {
      const email = user.email?.trim().toLowerCase() ?? "";
      const ma = email ? mitarbeiterByEmail.get(email) : undefined;
      const isAdmin = user.app_role === "kpfs_admin";
      const programName = isAdmin
        ? "—"
        : user.assigned_program_id
          ? (programNameById.get(user.assigned_program_id) ?? "Unbekannt")
          : "—";
      return {
        user,
        mitarbeiter: ma,
        roleLabel: APP_ROLE_LABELS[user.app_role ?? ""] ?? user.app_role ?? "",
        programName,
        mitarbeiterActive: ma?.is_active ?? null,
        isAdmin,
      };
    });
  }, [assignedUsers, mitarbeiterByEmail, programNameById]);

  // Sorting
  const handleSort = (field: SortField) => {
    setSortState((prev) => {
      if (prev.field === field) {
        if (prev.direction === "asc") return { field, direction: "desc" };
        if (prev.direction === "desc") return { field: null, direction: null };
        return { field, direction: "asc" };
      }
      return { field, direction: "asc" };
    });
  };

  const getSortIcon = (field: SortField) => {
    if (sortState.field !== field) {
      return <ArrowUpDown className="h-3 w-3 ml-1 opacity-50" />;
    }
    if (sortState.direction === "asc") {
      return <ArrowUp className="h-3 w-3 ml-1" />;
    }
    return <ArrowDown className="h-3 w-3 ml-1" />;
  };

  // Filter + sort
  const filteredAndSortedRows = useMemo(() => {
    let result = decoratedRows.filter((row) => {
      // Text search across all displayed columns
      if (searchQuery) {
        const query = searchQuery.toLowerCase();
        const statusText =
          row.mitarbeiterActive === null
            ? ""
            : row.mitarbeiterActive
              ? "aktiv"
              : "inaktiv";
        const anstellungText = row.mitarbeiter?.anstellung
          ? row.mitarbeiter.anstellung === "intern"
            ? "intern"
            : "extern"
          : "";
        const haystack = [
          row.mitarbeiter?.departement ?? "",
          row.mitarbeiter?.verwaltungseinheit ?? "",
          row.mitarbeiter?.personal_number ?? "",
          row.mitarbeiter?.last_name ?? row.user.full_name ?? "",
          row.mitarbeiter?.first_name ?? "",
          row.user.email ?? "",
          anstellungText,
          row.roleLabel,
          row.user.app_role ?? "",
          row.programName,
          statusText,
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(query)) return false;
      }

      if (
        filterDepartement !== "all" &&
        (row.mitarbeiter?.departement ?? "") !== filterDepartement
      ) {
        return false;
      }
      if (
        filterVerwaltungseinheit !== "all" &&
        (row.mitarbeiter?.verwaltungseinheit ?? "") !==
          filterVerwaltungseinheit
      ) {
        return false;
      }
      if (
        filterAnstellung !== "all" &&
        (row.mitarbeiter?.anstellung ?? "") !== filterAnstellung
      ) {
        return false;
      }
      if (filterRole !== "all" && row.user.app_role !== filterRole) {
        return false;
      }
      if (filterProgram !== "all") {
        if (filterProgram === "none") {
          if (row.user.assigned_program_id) return false;
        } else if (row.user.assigned_program_id !== filterProgram) {
          return false;
        }
      }
      return true;
    });

    if (sortState.field && sortState.direction) {
      const dir = sortState.direction;
      result = [...result].sort((a, b) => {
        let aVal: string | number = "";
        let bVal: string | number = "";
        switch (sortState.field) {
          case "departement":
            aVal = a.mitarbeiter?.departement ?? "";
            bVal = b.mitarbeiter?.departement ?? "";
            break;
          case "verwaltungseinheit":
            aVal = a.mitarbeiter?.verwaltungseinheit ?? "";
            bVal = b.mitarbeiter?.verwaltungseinheit ?? "";
            break;
          case "personal_number":
            aVal = a.mitarbeiter?.personal_number ?? "";
            bVal = b.mitarbeiter?.personal_number ?? "";
            break;
          case "last_name":
            aVal = a.mitarbeiter?.last_name ?? a.user.full_name ?? "";
            bVal = b.mitarbeiter?.last_name ?? b.user.full_name ?? "";
            break;
          case "first_name":
            aVal = a.mitarbeiter?.first_name ?? "";
            bVal = b.mitarbeiter?.first_name ?? "";
            break;
          case "email":
            aVal = a.user.email ?? "";
            bVal = b.user.email ?? "";
            break;
          case "anstellung":
            aVal = a.mitarbeiter?.anstellung ?? "";
            bVal = b.mitarbeiter?.anstellung ?? "";
            break;
          case "app_role":
            aVal = a.roleLabel;
            bVal = b.roleLabel;
            break;
          case "program":
            aVal = a.programName;
            bVal = b.programName;
            break;
          case "mitarbeiter_status":
            aVal =
              a.mitarbeiterActive === null
                ? -1
                : a.mitarbeiterActive
                  ? 1
                  : 0;
            bVal =
              b.mitarbeiterActive === null
                ? -1
                : b.mitarbeiterActive
                  ? 1
                  : 0;
            break;
        }
        if (typeof aVal === "number" && typeof bVal === "number") {
          return dir === "asc" ? aVal - bVal : bVal - aVal;
        }
        const cmp = String(aVal).localeCompare(String(bVal), "de");
        return dir === "asc" ? cmp : -cmp;
      });
    }

    return result;
  }, [
    decoratedRows,
    searchQuery,
    filterDepartement,
    filterVerwaltungseinheit,
    filterAnstellung,
    filterRole,
    filterProgram,
    sortState,
  ]);

  // Reset display count when filters/sort change
  useEffect(() => {
    setDisplayCount(ITEMS_PER_BATCH);
  }, [
    searchQuery,
    filterDepartement,
    filterVerwaltungseinheit,
    filterAnstellung,
    filterRole,
    filterProgram,
    sortState,
  ]);

  const visibleRows = useMemo(
    () => filteredAndSortedRows.slice(0, displayCount),
    [filteredAndSortedRows, displayCount],
  );

  // Infinite scroll
  useEffect(() => {
    if (!scrollContainer) return;

    const totalCount = filteredAndSortedRows.length;

    const loadMore = () => {
      setDisplayCount((prev) => {
        if (prev >= totalCount) return prev;
        return Math.min(prev + ITEMS_PER_BATCH, totalCount);
      });
    };

    if (
      displayCount < totalCount &&
      scrollContainer.scrollHeight <= scrollContainer.clientHeight + 1
    ) {
      const id = window.setTimeout(loadMore, 0);
      return () => window.clearTimeout(id);
    }

    if (displayCount >= totalCount) return;

    const handleScroll = () => {
      const distanceFromBottom =
        scrollContainer.scrollHeight -
        scrollContainer.scrollTop -
        scrollContainer.clientHeight;
      if (distanceFromBottom < 300) {
        loadMore();
      }
    };

    scrollContainer.addEventListener("scroll", handleScroll, {
      passive: true,
    });
    handleScroll();

    return () => {
      scrollContainer.removeEventListener("scroll", handleScroll);
    };
  }, [scrollContainer, displayCount, filteredAndSortedRows.length]);

  const resetNewAssignment = () =>
    setNewAssignment({
      email: "",
      full_name: "",
      app_role: "",
      program_id: "",
    });

  const handleAddAssignment = async () => {
    if (!newAssignment.email || !newAssignment.app_role) {
      toast.error("Bitte wählen Sie Mitarbeiter und Rolle aus.");
      return;
    }
    if (assignedEmails.includes(newAssignment.email.trim().toLowerCase())) {
      toast.error(
        "Für diesen Mitarbeiter ist bereits eine Berechtigung vergeben.",
      );
      return;
    }
    if (
      roleRequiresProgram(newAssignment.app_role) &&
      !newAssignment.program_id
    ) {
      toast.error("Bitte wählen Sie ein Programm aus.");
      return;
    }

    try {
      const response = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: newAssignment.email.trim().toLowerCase(),
          full_name: newAssignment.full_name || null,
          app_role: newAssignment.app_role,
          assigned_program_id:
            newAssignment.app_role === "kpfs_admin"
              ? null
              : newAssignment.program_id,
        }),
      });
      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        throw new Error(err?.error ?? `HTTP ${response.status}`);
      }

      toast.success("Benutzer erfolgreich angelegt!");
      resetNewAssignment();
      setShowAddDialog(false);
      loadData();
    } catch (error) {
      console.error("Fehler beim Erstellen des Benutzers:", error);
      toast.error(
        error instanceof Error
          ? `Fehler beim Erstellen: ${error.message}`
          : "Fehler beim Erstellen des Benutzers",
      );
    }
  };

  const handleDeleteUser = (user: UserDTO) => {
    if (user.app_role === "kpfs_admin") {
      toast.error("KPFS-Administratoren können nicht gelöscht werden.");
      return;
    }
    const display =
      user.full_name || user.email || `Benutzer ${user.id.slice(0, 8)}`;
    confirmDelete({
      itemName: display,
      title: "Benutzer endgültig löschen?",
      description:
        "Der Benutzer wird aus der Datenbank und aus Keycloak entfernt. Diese Aktion kann nicht rückgängig gemacht werden.",
      variant: "danger",
      confirmText: "Endgültig löschen",
      onConfirm: async () => {
        try {
          const response = await fetch(
            `/api/users?id=${encodeURIComponent(user.id)}`,
            { method: "DELETE" },
          );
          if (!response.ok) {
            const err = await response.json().catch(() => ({}));
            throw new Error(err?.error ?? `HTTP ${response.status}`);
          }
          toast.success("Benutzer wurde gelöscht.");
          loadData();
        } catch (error) {
          console.error("Fehler beim Löschen des Benutzers:", error);
          toast.error(
            error instanceof Error
              ? `Fehler beim Löschen: ${error.message}`
              : "Fehler beim Löschen des Benutzers",
          );
        }
      },
    });
  };

  const openEditDialog = (user: UserDTO) => {
    setEditingUser(user);
    setEditRole(user.app_role ?? "");
    setEditProgramId(user.assigned_program_id ?? "");
  };

  const closeEditDialog = () => {
    setEditingUser(null);
    setEditRole("");
    setEditProgramId("");
  };

  const handleSaveEdit = async () => {
    if (!editingUser) return;
    if (!editRole) {
      toast.error("Bitte wählen Sie eine Rolle aus.");
      return;
    }
    if (roleRequiresProgram(editRole) && !editProgramId) {
      toast.error("Bitte wählen Sie ein Programm aus.");
      return;
    }

    const nextProgramId =
      editRole === "kpfs_admin" ? null : editProgramId || null;

    const noChange =
      editRole === editingUser.app_role &&
      nextProgramId === (editingUser.assigned_program_id ?? null);
    if (noChange) {
      closeEditDialog();
      return;
    }

    try {
      const response = await fetch(
        `/api/users?id=${encodeURIComponent(editingUser.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            app_role: editRole,
            assigned_program_id: nextProgramId,
          }),
        },
      );
      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        throw new Error(err?.error ?? `HTTP ${response.status}`);
      }
      toast.success("Berechtigung erfolgreich aktualisiert!");
      closeEditDialog();
      loadData();
    } catch (error) {
      console.error("Fehler beim Aktualisieren der Berechtigung:", error);
      toast.error("Fehler beim Aktualisieren der Berechtigung");
    }
  };

  /** Öffnet das Bestätigungs-Popup zum Zurücksetzen des Passworts. */
  const openResetPasswordDialog = (user: UserDTO) => {
    setResetUser(user);
  };

  const closeResetPasswordDialog = () => {
    if (isResettingPassword) return;
    setResetUser(null);
  };

  const handleConfirmResetPassword = async () => {
    if (!resetUser) return;
    setIsResettingPassword(true);
    try {
      const response = await fetch(
        `/api/users/${encodeURIComponent(resetUser.id)}/reset-password`,
        { method: "POST" },
      );
      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        throw new Error(err?.error ?? `HTTP ${response.status}`);
      }
      toast.success(
        `Passwort wurde auf das Default-Passwort zurückgesetzt.`,
      );
      setResetUser(null);
    } catch (error) {
      console.error("Fehler beim Zurücksetzen des Passworts:", error);
      toast.error(
        error instanceof Error
          ? `Fehler beim Zurücksetzen: ${error.message}`
          : "Fehler beim Zurücksetzen des Passworts",
      );
    } finally {
      setIsResettingPassword(false);
    }
  };

  // Sortable header helper
  const SortableHeader = ({
    field,
    children,
    className,
  }: {
    field: SortField;
    children: React.ReactNode;
    className?: string;
  }) => (
    <th
      className={`h-10 px-2 text-left align-middle font-medium text-gray-800 bg-gray-100 cursor-pointer hover:bg-gray-200 select-none whitespace-nowrap ${
        className || ""
      }`}
      onClick={() => handleSort(field)}
    >
      <div className="flex items-center">
        {children}
        {getSortIcon(field)}
      </div>
    </th>
  );

  const totalAssigned = assignedUsers.length;
  const anyFilterActive =
    !!searchQuery ||
    filterDepartement !== "all" ||
    filterVerwaltungseinheit !== "all" ||
    filterAnstellung !== "all" ||
    filterRole !== "all" ||
    filterProgram !== "all";

  return (
    <div className="p-6">
      <div className="flex justify-between items-center mb-6">
        <div>
          <h2 className="text-2xl font-bold flex items-center gap-2">
            <Shield className="w-6 h-6" />
            Benutzerberechtigungen
          </h2>
        </div>
        <Dialog
          open={showAddDialog}
          onOpenChange={(open) => {
            setShowAddDialog(open);
            if (!open) resetNewAssignment();
          }}
        >
          <DialogTrigger asChild>
            <Button>
              <Plus className="w-4 h-4 mr-2" />
              Berechtigung hinzufügen
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>Neue Berechtigung erstellen</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-4">
              {/*
                Hinweis nur, wenn ein Mitarbeiter ausgewählt wurde, dieser
                aber keine gültige E-Mail-Adresse hat. `full_name` dient als
                Indikator, dass eine Auswahl getroffen wurde — der State
                wird beim Schliessen wieder zurückgesetzt.
              */}
              {newAssignment.full_name &&
                !isValidEmail(newAssignment.email) && (
                  <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                    <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0 text-amber-600" />
                    <div>
                      <p className="font-medium">
                        E-Mail-Adresse erforderlich
                      </p>
                      <p className="text-xs mt-0.5">
                        Der gewählte Mitarbeiter hat keine gültige
                        E-Mail-Adresse hinterlegt. Ein Benutzer kann nur
                        angelegt werden, wenn eine{" "}
                        <span className="font-semibold">
                          gültige E-Mail-Adresse
                        </span>{" "}
                        vorhanden ist – ohne sie ist die Anlage in Keycloak
                        nicht möglich.
                      </p>
                    </div>
                  </div>
                )}

              <div className="space-y-2">
                <Label>Mitarbeiter *</Label>
                <MitarbeiterEmailCombobox
                  value={newAssignment.email}
                  onChange={(selection) =>
                    setNewAssignment((prev) => ({
                      ...prev,
                      email: selection?.email ?? "",
                      full_name: selection?.fullName ?? "",
                    }))
                  }
                  placeholder="Mitarbeiter wählen"
                  searchPlaceholder="Suche Mitarbeiter..."
                  emptyText="Kein Mitarbeiter gefunden."
                />
                {assignedEmails.includes(
                  newAssignment.email.trim().toLowerCase(),
                ) && (
                  <p className="text-xs text-amber-600">
                    Für diesen Mitarbeiter ist bereits eine Berechtigung
                    vergeben.
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <Label>Rolle *</Label>
                <Select
                  value={newAssignment.app_role}
                  onValueChange={(value) =>
                    setNewAssignment((prev) => ({
                      ...prev,
                      app_role: value,
                      program_id:
                        value === "kpfs_admin" ? "" : prev.program_id,
                    }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Rolle auswählen..." />
                  </SelectTrigger>
                  <SelectContent>
                    {APP_ROLE_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {roleRequiresProgram(newAssignment.app_role) && (
                <div className="space-y-2">
                  <Label>Programm *</Label>
                  <Select
                    value={newAssignment.program_id}
                    onValueChange={(value) =>
                      setNewAssignment((prev) => ({
                        ...prev,
                        program_id: value,
                      }))
                    }
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Programm auswählen..." />
                    </SelectTrigger>
                    <SelectContent>
                      {programs.length === 0 ? (
                        <div className="px-2 py-2 text-sm text-gray-500">
                          Keine Programme verfügbar.
                        </div>
                      ) : (
                        programs.map((program) => (
                          <SelectItem
                            key={program.id}
                            value={program.id ?? ""}
                          >
                            {program.name}
                          </SelectItem>
                        ))
                      )}
                    </SelectContent>
                  </Select>
                </div>
              )}

              <div className="rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-900">
                <p className="font-medium mb-1">Initialpasswort</p>
                <p className="text-xs">
                  Beim Anlegen wird automatisch das Passwort{" "}
                  <span className="font-mono font-semibold">kpfs12345</span>{" "}
                  gesetzt. Der Benutzer muss es beim ersten Login ändern.
                </p>
              </div>

              <Button onClick={handleAddAssignment} className="w-full">
                Benutzer anlegen
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      {/* Filter Card */}
      <Card className="glass-effect mb-4">
        <CardContent className="pt-4">
          <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-4">
            <div className="space-y-2">
              <Label>Departement</Label>
              <Select
                value={filterDepartement}
                onValueChange={setFilterDepartement}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Alle Departemente" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Alle Departemente</SelectItem>
                  {DEPARTEMENTE.map((dep) => (
                    <SelectItem key={dep.kuerzel} value={dep.kuerzel}>
                      {dep.kuerzel} – {dep.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Verwaltungseinheit</Label>
              <Select
                value={filterVerwaltungseinheit}
                onValueChange={setFilterVerwaltungseinheit}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Alle VE" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Alle Verwaltungseinheiten</SelectItem>
                  {verwaltungseinheitOptions.map((ve) => (
                    <SelectItem key={ve.value} value={ve.value}>
                      {ve.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Anstellung</Label>
              <Select
                value={filterAnstellung}
                onValueChange={setFilterAnstellung}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Alle" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Alle</SelectItem>
                  <SelectItem value="intern">Intern</SelectItem>
                  <SelectItem value="extern">Extern</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Rolle</Label>
              <Select value={filterRole} onValueChange={setFilterRole}>
                <SelectTrigger>
                  <SelectValue placeholder="Alle Rollen" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Alle Rollen</SelectItem>
                  {APP_ROLE_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Programm</Label>
              <Select value={filterProgram} onValueChange={setFilterProgram}>
                <SelectTrigger>
                  <SelectValue placeholder="Alle Programme" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Alle Programme</SelectItem>
                  <SelectItem value="none">Ohne Programm</SelectItem>
                  {programs.map((program) => (
                    <SelectItem key={program.id} value={program.id ?? ""}>
                      {program.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card className="glass-effect">
        <CardHeader>
          <CardTitle>Aktuelle Berechtigungen</CardTitle>
          <div className="relative mt-4">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4" />
            <Input
              type="text"
              placeholder="Suche in allen Spalten (Name, Personalnr., E-Mail, Dep., VE, Rolle, Programm, ...)"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-10"
            />
          </div>
          <div className="mt-2 text-sm text-gray-600">
            {filteredAndSortedRows.length} von {totalAssigned} Berechtigung
            {filteredAndSortedRows.length !== 1 ? "en" : ""}
            {anyFilterActive && " (gefiltert)"}
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="space-y-4">
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : (
            <StickyScrollTable
              ref={scrollContainerCallbackRef}
              headerContent={
                <tr className="border-b">
                  <th className="h-10 px-2 text-left align-middle font-medium text-gray-800 bg-gray-100 whitespace-nowrap w-24">
                    Aktionen
                  </th>
                  <SortableHeader field="departement">Dep.</SortableHeader>
                  <SortableHeader field="verwaltungseinheit">
                    VE
                  </SortableHeader>
                  <SortableHeader field="personal_number">
                    Personal-Nr.
                  </SortableHeader>
                  <SortableHeader field="last_name">Name</SortableHeader>
                  <SortableHeader field="first_name">Vorname</SortableHeader>
                  <SortableHeader field="email">E-Mail</SortableHeader>
                  <SortableHeader field="anstellung">
                    Anstellung
                  </SortableHeader>
                  <SortableHeader field="app_role">Rolle</SortableHeader>
                  <SortableHeader field="program">Programm</SortableHeader>
                  <SortableHeader field="mitarbeiter_status">
                    Mitarbeiterstatus
                  </SortableHeader>
                </tr>
              }
              footer={
                <>
                  {displayCount < filteredAndSortedRows.length && (
                    <div className="flex items-center justify-center py-4 text-sm text-gray-500">
                      <p>
                        Zeige {displayCount} von{" "}
                        {filteredAndSortedRows.length} Einträgen – weiter
                        scrollen zum Laden
                      </p>
                    </div>
                  )}
                  {displayCount >= filteredAndSortedRows.length &&
                    filteredAndSortedRows.length > ITEMS_PER_BATCH && (
                      <div className="text-center py-3 text-sm text-gray-500">
                        Alle {filteredAndSortedRows.length} Einträge werden
                        angezeigt
                      </div>
                    )}
                </>
              }
            >
              {visibleRows.length > 0 ? (
                visibleRows.map((row) => {
                  const user = row.user;
                  return (
                    <TableRow key={user.id} className="text-sm">
                      <TableCell className="py-2">
                        <div className="flex items-center gap-1">
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 p-0 text-gray-500 hover:text-gray-700 hover:bg-gray-50"
                                aria-label="Weitere Aktionen"
                                title="Weitere Aktionen"
                              >
                                <MoreVertical className="w-4 h-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="start">
                              <DropdownMenuItem
                                onClick={() => openResetPasswordDialog(user)}
                              >
                                <KeyRound className="w-4 h-4 mr-2 text-amber-600" />
                                <span className="text-amber-700">
                                  Passwort zurücksetzen
                                </span>
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onClick={() => handleDeleteUser(user)}
                                disabled={user.app_role === "kpfs_admin"}
                              >
                                <Trash2 className="w-4 h-4 mr-2 text-red-600" />
                                <span
                                  className={
                                    user.app_role === "kpfs_admin"
                                      ? "text-gray-400"
                                      : "text-red-600"
                                  }
                                >
                                  Löschen
                                </span>
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => openEditDialog(user)}
                            className="h-7 w-7 p-0 text-gray-500 hover:text-gray-700 hover:bg-gray-50"
                            title="Bearbeiten"
                            aria-label="Bearbeiten"
                          >
                            <Edit className="w-4 h-4" />
                          </Button>
                        </div>
                      </TableCell>
                      <TableCell className="py-2 font-medium">
                        {row.mitarbeiter?.departement || (
                          <span className="text-gray-400">—</span>
                        )}
                      </TableCell>
                      <TableCell className="py-2">
                        {row.mitarbeiter?.verwaltungseinheit || (
                          <span className="text-gray-400">—</span>
                        )}
                      </TableCell>
                      <TableCell className="py-2 font-mono">
                        {row.mitarbeiter?.personal_number || (
                          <span className="text-gray-400">—</span>
                        )}
                      </TableCell>
                      <TableCell className="py-2 font-medium">
                        {row.mitarbeiter?.last_name ||
                          (row.isAdmin ? (
                            user.full_name || "—"
                          ) : (
                            <span className="text-gray-400">—</span>
                          ))}
                      </TableCell>
                      <TableCell className="py-2">
                        {row.mitarbeiter?.first_name || (
                          <span className="text-gray-400">—</span>
                        )}
                      </TableCell>
                      <TableCell className="py-2 text-sm text-gray-600">
                        {user.email || (
                          <span className="text-gray-400">—</span>
                        )}
                      </TableCell>
                      <TableCell className="py-2">
                        {row.mitarbeiter?.anstellung ? (
                          <Badge
                            className={`border ${
                              row.mitarbeiter.anstellung === "intern"
                                ? "bg-green-100 text-green-800 border-green-200"
                                : "bg-blue-100 text-blue-800 border-blue-200"
                            }`}
                          >
                            {row.mitarbeiter.anstellung === "intern"
                              ? "Intern"
                              : "Extern"}
                          </Badge>
                        ) : (
                          <span className="text-gray-400">—</span>
                        )}
                      </TableCell>
                      <TableCell className="py-2">
                        <Badge
                          className={`${getRoleColor(user.app_role)} border`}
                        >
                          {row.roleLabel}
                        </Badge>
                      </TableCell>
                      <TableCell className="py-2">
                        {row.programName === "—" ? (
                          <span className="text-gray-400">—</span>
                        ) : (
                          row.programName
                        )}
                      </TableCell>
                      <TableCell className="py-2">
                        {row.mitarbeiterActive === null ? (
                          <span className="text-gray-400">—</span>
                        ) : row.mitarbeiterActive ? (
                          <Badge className="bg-green-100 text-green-800 border-green-200 border">
                            Aktiv
                          </Badge>
                        ) : (
                          <Badge className="bg-gray-100 text-gray-600 border-gray-200 border">
                            Inaktiv
                          </Badge>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })
              ) : (
                <TableRow>
                  <TableCell colSpan={11} className="text-center py-8">
                    {totalAssigned === 0
                      ? "Noch keine Berechtigungen vergeben."
                      : "Keine Berechtigungen entsprechen den Filtern."}
                  </TableCell>
                </TableRow>
              )}
            </StickyScrollTable>
          )}
        </CardContent>
      </Card>

      <Dialog
        open={!!editingUser}
        onOpenChange={(open) => {
          if (!open) closeEditDialog();
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Benutzer bearbeiten</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-1">
              <Label className="text-gray-500">Benutzer</Label>
              <div className="text-sm">
                <div className="font-medium">
                  {editingUser?.full_name || "—"}
                </div>
                <div className="text-gray-600">
                  {editingUser?.email || "—"}
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <Label>Rolle *</Label>
              <Select
                value={editRole}
                onValueChange={(value) => {
                  setEditRole(value);
                  if (value === "kpfs_admin") setEditProgramId("");
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Rolle auswählen..." />
                </SelectTrigger>
                <SelectContent>
                  {APP_ROLE_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {roleRequiresProgram(editRole) && (
              <div className="space-y-2">
                <Label>Programm *</Label>
                <Select value={editProgramId} onValueChange={setEditProgramId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Programm auswählen..." />
                  </SelectTrigger>
                  <SelectContent>
                    {programs.length === 0 ? (
                      <div className="px-2 py-2 text-sm text-gray-500">
                        Keine Programme verfügbar.
                      </div>
                    ) : (
                      programs.map((program) => (
                        <SelectItem key={program.id} value={program.id ?? ""}>
                          {program.name}
                        </SelectItem>
                      ))
                    )}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="flex gap-2">
              <Button
                variant="outline"
                className="flex-1"
                onClick={closeEditDialog}
              >
                Abbrechen
              </Button>
              <Button className="flex-1" onClick={handleSaveEdit}>
                Speichern
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {deleteDialog}

      {/* Passwort zurücksetzen – Bestätigungs-Popup */}
      <AlertDialog
        open={!!resetUser}
        onOpenChange={(open) => {
          if (!open) closeResetPasswordDialog();
        }}
      >
        <AlertDialogContent className="max-w-lg">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <KeyRound className="w-5 h-5 text-amber-600" />
              Passwort zurücksetzen?
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3 text-sm text-gray-700">
                <p>
                  Sie sind dabei, das Passwort des folgenden Benutzers auf
                  das <span className="font-semibold">Default-Passwort</span>{" "}
                  zurückzusetzen:
                </p>
                <div className="rounded-md border border-gray-200 bg-gray-50 px-3 py-2">
                  <div className="font-medium text-gray-900">
                    {resetUser?.full_name || "—"}
                  </div>
                  <div className="text-gray-600">
                    {resetUser?.email || "—"}
                  </div>
                </div>
                <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2">
                  <p className="font-medium text-amber-900 mb-1">
                    Was passiert beim Zurücksetzen?
                  </p>
                  <ul className="list-disc pl-5 space-y-1 text-amber-900 text-xs">
                    <li>
                      Das bisherige Passwort wird sofort{" "}
                      <span className="font-semibold">unbrauchbar</span> und
                      durch das Default-Passwort{" "}
                      <span className="font-mono font-semibold">
                        {DEFAULT_PASSWORD}
                      </span>{" "}
                      ersetzt.
                    </li>
                    <li>
                      Der Benutzer wird beim nächsten Login{" "}
                      <span className="font-semibold">
                        gezwungen, ein neues Passwort zu setzen
                      </span>{" "}
                      (temporäres Passwort).
                    </li>
                    <li>
                      Bestehende Sessions des Benutzers können ungültig
                      werden – bitte informieren Sie ihn über das neue
                      Default-Passwort.
                    </li>
                  </ul>
                </div>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isResettingPassword}>
              Abbrechen
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                handleConfirmResetPassword();
              }}
              disabled={isResettingPassword}
              className="bg-amber-600 hover:bg-amber-700 focus:ring-amber-600"
            >
              {isResettingPassword
                ? "Wird zurückgesetzt..."
                : "Passwort zurücksetzen"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
