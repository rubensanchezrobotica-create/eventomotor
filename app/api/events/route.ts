import { getVisibleEventsWithStatus } from "@/lib/public-events";

export async function GET() {
  const catalog = await getVisibleEventsWithStatus();
  return Response.json({ updatedAt: catalog.updatedAt, events: catalog.events }, {
    status: catalog.status === "unavailable" && !catalog.events.length ? 503 : 200,
    headers: {
      "Cache-Control": "no-store",
      "X-EventoMotor-Catalog-Status": catalog.status,
      ...(catalog.capturedAt ? { "X-EventoMotor-Catalog-Captured-At": catalog.capturedAt } : {}),
    },
  });
}
