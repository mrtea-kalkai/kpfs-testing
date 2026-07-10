import { NextResponse } from "next/server";
import { auth } from "@/lib/auth-config";
import { isInternalCronRequest } from "@/lib/internal-cron-secret";

const redirectMap: Record<string, string> = {
  "/ressourcenplanung": "/planung/personal",
  "/kostenplanung": "/planung/sachmittel",
  "/abwesenheitsplanung": "/planung/abwesenheiten",
  "/abwesenheitsfreigabe": "/planung/abwesenheiten",

  "/dashboard": "/steuerung/dashboard",
  "/berichte": "/steuerung/berichte",
  "/istdaten": "/konfiguration/istdaten",

  "/programme": "/konfiguration/programme",
  "/projekte": "/konfiguration/projekte",
  "/budgets": "/konfiguration/budgets",
  "/baseline-erzeugung": "/konfiguration/baselines",
  "/leistungsart-zuordnung": "/konfiguration/leistungsart-zuordnung",

  "/mitarbeiterverwaltung": "/stammdaten/mitarbeiter",
  "/usermanagement": "/stammdaten/benutzer",
  "/kostenstellenverwaltung": "/stammdaten/kostenstellen",
  "/standardprofile": "/stammdaten/einsatzprofile",

  "/devtools": "/administration/devtools",
};

// Public paths that don't require authentication.
function isPublicPath(pathname: string): boolean {
  return (
    pathname === "/login" ||
    pathname.startsWith("/api/auth") ||
    pathname.startsWith("/_next") ||
    pathname.startsWith("/fonts") ||
    pathname === "/favicon.ico"
  );
}

export default auth((req) => {
  const { pathname } = req.nextUrl;

  // Apply legacy URL redirects first (works regardless of auth state).
  if (redirectMap[pathname]) {
    const url = req.nextUrl.clone();
    url.pathname = redirectMap[pathname];
    return NextResponse.redirect(url, 301);
  }

  if (
    pathname.startsWith("/programme/") &&
    !pathname.startsWith("/konfiguration/programme/")
  ) {
    const url = req.nextUrl.clone();
    url.pathname = pathname.replace("/programme/", "/konfiguration/programme/");
    return NextResponse.redirect(url, 301);
  }

  // Allow public paths through unauthenticated.
  if (isPublicPath(pathname)) {
    return NextResponse.next();
  }

  // In-process cron requests carry a per-process secret header and may
  // therefore bypass the session check (they cannot present a cookie).
  if (pathname.startsWith("/api/") && isInternalCronRequest(req)) {
    return NextResponse.next();
  }

  // Authentication gate.
  if (!req.auth) {
    const loginUrl = req.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.searchParams.set("callbackUrl", pathname + req.nextUrl.search);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
});

export const config = {
  // Match everything except Next.js internals and static asset files.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|fonts/).*)"],
};
