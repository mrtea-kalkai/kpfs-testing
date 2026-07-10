"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signIn, useSession } from "next-auth/react";
import {
  LayoutDashboard,
  FolderOpen,
  FileText,
  PieChart,
  BarChart3,
  Settings,
  Users,
  CalendarOff,
  Copy,
  Briefcase,
  Building2,
  LogOut,
  Database,
  Wrench,
  Package,
  Truck,
  Download,
} from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarHeader,
  SidebarFooter,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";
import { UnsavedChangesProvider, useOptionalUnsavedChanges } from "@/hooks/use-unsaved-changes";
import { usePermissions } from "@/hooks/use-permissions";
import { resourcesForRoute } from "@/lib/permissions";
import { Forbidden } from "@/components/forbidden";

interface NavItem {
  title: string;
  url: string;
  icon: React.ElementType;
}

// Planung
const planungNavItems: NavItem[] = [
  {
    title: "Personal",
    url: "/planung/personal",
    icon: Users,
  },
  {
    title: "Sachmittel",
    url: "/planung/sachmittel",
    icon: Package,
  },
  {
    title: "Abwesenheiten",
    url: "/planung/abwesenheiten",
    icon: CalendarOff,
  },
];

// Steuerung
const steuerungNavItems: NavItem[] = [
  {
    title: "Dashboard",
    url: "/steuerung/dashboard",
    icon: LayoutDashboard,
  },
  {
    title: "Projekte",
    url: "/konfiguration/projekte",
    icon: FileText,
  },
  {
    title: "Berichte",
    url: "/steuerung/berichte-uebersicht",
    icon: BarChart3,
  },
  {
    title: "Exports",
    url: "/steuerung/berichte",
    icon: Download,
  },
];

// Konfiguration
const konfigurationNavItems: NavItem[] = [
  {
    title: "Programme",
    url: "/konfiguration/programme",
    icon: FolderOpen,
  },
  {
    title: "Budgets",
    url: "/konfiguration/budgets",
    icon: PieChart,
  },
  {
    title: "Baselines",
    url: "/konfiguration/baselines",
    icon: Copy,
  },
  {
    title: "Ist-Daten",
    url: "/konfiguration/istdaten",
    icon: Database,
  },
  // Navigationspunkt "Leistungsart-Zuordnung" ist ausgeblendet.
  // Die Seite bleibt unter /konfiguration/leistungsart-zuordnung erreichbar.
  // {
  //   title: "Leistungsart-Zuordnung",
  //   url: "/konfiguration/leistungsart-zuordnung",
  //   icon: Settings,
  // },
];

// Stammdatenverwaltung
const stammdatenNavItems: NavItem[] = [
  {
    title: "Mitarbeiter",
    url: "/stammdaten/mitarbeiter",
    icon: Users,
  },
  {
    title: "Benutzer",
    url: "/stammdaten/benutzer",
    icon: Users,
  },
  {
    title: "Kostenstellen",
    url: "/stammdaten/kostenstellen",
    icon: Building2,
  },
  {
    title: "Einsatzprofile",
    url: "/stammdaten/einsatzprofile",
    icon: Briefcase,
  },
  {
    title: "Lieferanten",
    url: "/stammdaten/lieferanten",
    icon: Truck,
  },
];

// Administration
const adminNavItems: NavItem[] = [
  {
    title: "Dev-Tools",
    url: "/administration/devtools",
    icon: Wrench,
  },
];

interface SafeNavLinkProps {
  href: string;
  children: React.ReactNode;
  className?: string;
}

function SafeNavLink({ href, children, className }: SafeNavLinkProps) {
  const { confirmNavigation } = useOptionalUnsavedChanges();
  const pathname = usePathname();

  const handleClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    // Don't intercept if already on the same page
    if (pathname === href) {
      return;
    }
    
    // Check if we should allow navigation
    const canNavigate = confirmNavigation(href);
    if (!canNavigate) {
      e.preventDefault();
    }
  };

  return (
    <Link href={href} className={className} onClick={handleClick}>
      {children}
    </Link>
  );
}

interface NavGroupProps {
  title: string;
  items: NavItem[];
  pathname: string;
}

function NavGroup({ title, items, pathname }: NavGroupProps) {
  const { canRead, appRole } = usePermissions();
  // kpfs_admin sees everything; for other roles we hide items the user cannot read.
  const visibleItems =
    appRole === "kpfs_admin"
      ? items
      : items.filter((item) => {
          const resources = resourcesForRoute(item.url);
          if (resources.length === 0) return false;
          return resources.some((r) => canRead(r));
        });

  if (visibleItems.length === 0) return null;

  return (
    <SidebarGroup>
      <SidebarGroupLabel className="text-xs font-semibold text-gray-500 uppercase tracking-wider px-3 py-2 mt-4">
        {title}
      </SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu>
          {visibleItems.map((item) => (
            <SidebarMenuItem key={item.title}>
              <SidebarMenuButton
                asChild
                className={`hover:bg-blue-50 hover:text-blue-700 transition-all duration-200 rounded-xl mb-1 ${
                  pathname === item.url
                    ? "bg-gradient-to-r from-blue-50 to-blue-100 text-blue-700 border-l-4 border-blue-600"
                    : ""
                }`}
              >
                <SafeNavLink href={item.url} className="flex items-center gap-3 px-4 py-3">
                  <item.icon className="w-5 h-5" />
                  <span className="font-medium">{item.title}</span>
                </SafeNavLink>
              </SidebarMenuButton>
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}

interface AppLayoutContentProps {
  children: React.ReactNode;
}

function AppLayoutContent({ children }: AppLayoutContentProps) {
  const pathname = usePathname();
  const { data: session, status } = useSession();
  const { appRole } = usePermissions();

  const handleLogout = () => {
    // Hand off to the server-side federated logout endpoint. It clears the
    // local NextAuth session AND redirects to Keycloak's end_session_endpoint,
    // so the Keycloak SSO cookie is also terminated. Without this, the next
    // sign-in would silently re-authenticate the user.
    window.location.href = "/api/auth/federated-logout";
  };

  const handleLogin = async () => {
    await signIn("keycloak", { callbackUrl: "/" });
  };

  const isAuthenticated = status === "authenticated" && !!session?.user;
  const userName =
    session?.user?.name ||
    session?.user?.email ||
    "Benutzer";
  const userEmail = session?.user?.email ?? "";
  const userInitial = (userName || "?").trim().charAt(0).toUpperCase() || "B";

  const APP_ROLE_LABELS: Record<string, string> = {
    kpfs_admin: "KPFS Administrator",
    programmleiter: "Programmleiter",
    projektleiter: "Projektleiter",
    pmo: "PMO",
    mitarbeiter: "Mitarbeiter",
    gast: "Gast",
  };
  const roleLabel = appRole
    ? (APP_ROLE_LABELS[appRole] ?? appRole)
    : null;

  return (
    <SidebarProvider>
      <div className="min-h-screen flex w-full bg-gradient-to-br from-blue-50 to-white">
        <style jsx global>{`
          :root {
            --primary-blue: #1e40af;
            --secondary-blue: #3b82f6;
            --accent-blue: #60a5fa;
            --light-blue: #eff6ff;
            --success-green: #059669;
            --warning-orange: #d97706;
            --error-red: #dc2626;
            --neutral-gray: #6b7280;
            --dark-gray: #374151;
            --light-gray: #f8fafc;
          }

          .gradient-bg {
            background: linear-gradient(135deg, var(--light-blue) 0%, #ffffff 100%);
          }

          .glass-effect {
            backdrop-filter: blur(10px);
            background: rgba(255, 255, 255, 0.9);
            border: 1px solid rgba(255, 255, 255, 0.2);
          }

          .hover-lift {
            transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
          }

          .hover-lift:hover {
            transform: translateY(-2px);
            box-shadow: 0 10px 25px rgba(0, 0, 0, 0.1);
          }

          .text-gradient {
            background: linear-gradient(135deg, var(--primary-blue), var(--secondary-blue));
            -webkit-background-clip: text;
            -webkit-text-fill-color: transparent;
            background-clip: text;
          }
        `}</style>

        <Sidebar className="border-r border-white/20 glass-effect">
          <SidebarHeader className="border-b border-white/20 p-6">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-gradient-to-r from-blue-600 to-blue-700 rounded-xl flex items-center justify-center shadow-lg">
                <BarChart3 className="w-6 h-6 text-white" />
              </div>
              <div>
                <h2 className="font-bold text-gray-900 text-lg">KPFS</h2>
                <p className="text-xs text-gray-500">Programmführungssystem</p>
              </div>
            </div>
          </SidebarHeader>

          <SidebarContent className="p-4">
            <NavGroup title="Planung" items={planungNavItems} pathname={pathname} />
            <NavGroup title="Steuerung" items={steuerungNavItems} pathname={pathname} />
            <NavGroup title="Konfiguration" items={konfigurationNavItems} pathname={pathname} />
            <NavGroup title="Stammdatenverwaltung" items={stammdatenNavItems} pathname={pathname} />
            <NavGroup title="Administration" items={adminNavItems} pathname={pathname} />
          </SidebarContent>

          <SidebarFooter className="border-t border-white/20 p-4">
            {isAuthenticated ? (
              <>
                <div className="flex items-center gap-3 mb-3">
                  <div className="w-8 h-8 bg-gradient-to-r from-blue-500 to-blue-600 rounded-full flex items-center justify-center">
                    <span className="text-white font-medium text-sm">
                      {userInitial}
                    </span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-gray-900 text-sm truncate">
                      {userName}
                    </p>
                    <p className="text-xs text-gray-500 truncate">
                      {userEmail || "Angemeldet"}
                    </p>
                    {roleLabel && (
                      <p className="text-xs font-medium text-blue-700 truncate mt-0.5">
                        {roleLabel}
                      </p>
                    )}
                  </div>
                </div>
                <Button
                  variant="ghost"
                  className="w-full justify-start text-gray-700 hover:bg-red-50 hover:text-red-600"
                  onClick={handleLogout}
                >
                  <LogOut className="w-4 h-4 mr-2" />
                  Abmelden
                </Button>
              </>
            ) : (
              <>
                <div className="flex items-center gap-3 mb-3">
                  <div className="w-8 h-8 bg-gradient-to-r from-gray-400 to-gray-500 rounded-full flex items-center justify-center">
                    <span className="text-white font-medium text-sm">?</span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-gray-900 text-sm truncate">
                      Nicht angemeldet
                    </p>
                    <p className="text-xs text-gray-500 truncate">
                      Anmeldung erforderlich
                    </p>
                  </div>
                </div>
                <Button
                  variant="default"
                  className="w-full justify-start"
                  onClick={handleLogin}
                  disabled={status === "loading"}
                >
                  <LogOut className="w-4 h-4 mr-2 rotate-180" />
                  Anmelden
                </Button>
              </>
            )}
          </SidebarFooter>
        </Sidebar>

        <main className="flex-1 flex flex-col">
          <header className="bg-white/80 backdrop-blur-sm border-b border-white/20 px-6 py-4 md:hidden">
            <div className="flex items-center gap-4">
              <SidebarTrigger className="hover:bg-gray-100 p-2 rounded-lg transition-colors duration-200" />
              <h1 className="text-xl font-bold text-gray-900">KPFS</h1>
            </div>
          </header>

          <div className="flex-1 overflow-auto">
            <RouteGuard pathname={pathname}>{children}</RouteGuard>
          </div>
        </main>
      </div>
    </SidebarProvider>
  );
}

/**
 * Renders the page only if the current user has `read` access to at least
 * one resource gating the current route. Routes without a permission
 * mapping (e.g. /, /login) pass through unchanged.
 */
function RouteGuard({
  pathname,
  children,
}: {
  pathname: string;
  children: React.ReactNode;
}) {
  const { canRead, isLoading, appRole } = usePermissions();

  const resources = React.useMemo(() => resourcesForRoute(pathname), [pathname]);

  // No mapping = not a guarded route (e.g. landing page, login, api).
  if (resources.length === 0) return <>{children}</>;
  // kpfs_admin bypasses all checks.
  if (appRole === "kpfs_admin") return <>{children}</>;
  if (isLoading) {
    return <div className="p-8 text-sm text-gray-400">Berechtigungen werden geprüft…</div>;
  }
  if (!resources.some((r) => canRead(r))) {
    return <Forbidden />;
  }
  return <>{children}</>;
}

interface AppLayoutProps {
  children: React.ReactNode;
}

export function AppLayout({ children }: AppLayoutProps) {
  return (
    <UnsavedChangesProvider>
      <AppLayoutGate>{children}</AppLayoutGate>
    </UnsavedChangesProvider>
  );
}

function AppLayoutGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  // Auth-related routes render outside the sidebar/chrome.
  if (pathname === "/login" || pathname?.startsWith("/api/auth")) {
    return <>{children}</>;
  }
  return <AppLayoutContent>{children}</AppLayoutContent>;
}
