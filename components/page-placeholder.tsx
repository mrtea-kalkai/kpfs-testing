import { Construction } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface PagePlaceholderProps {
  title: string;
  description?: string;
}

export function PagePlaceholder({ title, description }: PagePlaceholderProps) {
  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-gray-900">{title}</h1>
        {description && (
          <p className="text-gray-600 mt-2">{description}</p>
        )}
      </div>

      <Card className="hover-lift glass-effect">
        <CardHeader>
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 bg-gradient-to-r from-amber-500 to-orange-500 rounded-xl flex items-center justify-center">
              <Construction className="w-6 h-6 text-white" />
            </div>
            <div>
              <CardTitle>In Entwicklung</CardTitle>
              <CardDescription>Diese Seite wird gerade entwickelt</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <p className="text-gray-600">
            Die Funktionalität für <strong>{title}</strong> wird derzeit migriert und implementiert.
            Bitte haben Sie etwas Geduld, während wir diese Seite für Sie vorbereiten.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
