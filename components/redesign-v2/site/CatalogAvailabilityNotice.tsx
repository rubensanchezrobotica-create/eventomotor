import type { PublicCatalogResult } from "@/lib/public-catalog-resilience";

export default function CatalogAvailabilityNotice({ status, capturedAt }: Pick<PublicCatalogResult, "status" | "capturedAt">) {
  if (status === "fresh") return null;
  const date = capturedAt ? new Intl.DateTimeFormat("es-ES", {
    dateStyle: "short", timeStyle: "short", timeZone: "Europe/Madrid",
  }).format(new Date(capturedAt)) : null;
  return (
    <aside role="status" className="w-full bg-amber-100 px-4 py-2 text-center text-sm text-amber-950">
      {status === "stale"
        ? `Estamos mostrando la última agenda disponible${date ? ` (${date})` : ""}. Comprueba los detalles con la organización antes de desplazarte.`
        : "La agenda no está disponible temporalmente. Estamos recuperando el servicio; inténtalo en unos minutos."}
    </aside>
  );
}
