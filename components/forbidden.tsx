import { ShieldAlert } from "lucide-react";

interface ForbiddenProps {
  title?: string;
  message?: string;
}

/**
 * Standard "no access" placeholder. Rendered when a server component or
 * page determines the current user does not have the required permission
 * to view the requested resource.
 */
export function Forbidden({
  title = "Kein Zugriff",
  message = "Sie haben keine Berechtigung, diese Seite anzuzeigen. Bitte wenden Sie sich an Ihren Administrator, falls Sie Zugriff benötigen.",
}: ForbiddenProps) {
  return (
    <div className="flex flex-1 items-center justify-center p-8">
      <div className="max-w-md w-full bg-white/80 backdrop-blur-sm border border-red-100 rounded-2xl shadow-sm p-8 text-center">
        <div className="mx-auto w-14 h-14 rounded-full bg-red-50 flex items-center justify-center mb-4">
          <ShieldAlert className="w-7 h-7 text-red-600" />
        </div>
        <h2 className="text-lg font-semibold text-gray-900 mb-2">{title}</h2>
        <p className="text-sm text-gray-600">{message}</p>
      </div>
    </div>
  );
}
