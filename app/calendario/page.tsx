import type { Metadata } from "next";
import { connection } from "next/server";
import CalendarPageExperience from "@/components/redesign-v2/calendar/CalendarPageExperience.client";
import {
  madridCalendarDateKey,
  parseCalendarUrlState,
  type CalendarQueryRecord,
} from "@/components/redesign-v2/calendar/calendar-page-model";
import { assignV2HomeEventImages } from "@/components/redesign-v2/discipline-fallback-resolver";
import { redesignV2DisplayPilot } from "@/components/redesign-v2/redesign-v2-fonts";
import { projectPreviewEvent } from "@/components/redesign-v2/redesign-v2-model";
import V2InteriorShell from "@/components/redesign-v2/site/V2InteriorShell";
import { getVehicleType } from "@/lib/event-classification";
import { getVisibleEventsWithStatus } from "@/lib/public-events";
import CatalogAvailabilityNotice from "@/components/redesign-v2/site/CatalogAvailabilityNotice";
import { SITE_URL } from "@/lib/seo";
import { getCommercialCampaignRegistry } from "@/lib/commercial/campaign-registry.server";

export const metadata: Metadata = {
  title: "Calendario de eventos de motor",
  description: "Descubre todos los eventos de motor en España por fecha.",
  alternates: {
    canonical: `${SITE_URL}/calendario`,
  },
  robots: {
    index: true,
    follow: true,
  },
};

type CalendarPageProps = { searchParams: Promise<CalendarQueryRecord> };

export default async function CalendarPage({ searchParams }: CalendarPageProps) {
  await connection();

  const now = new Date();
  const today = madridCalendarDateKey(now);
  const initialState = parseCalendarUrlState(await searchParams, today);
  const catalog = await getVisibleEventsWithStatus();
  const events = catalog.events.map((event) => projectPreviewEvent({
    ...event,
    vehicleType: getVehicleType(event),
  }));
  const images = assignV2HomeEventImages(events);
  const imageByEventId = Object.fromEntries(events.map((event, index) => [event.id, images[index]]));
  const upcomingCount = events.filter((event) => (event.end || event.start) >= today).length;

  return (
    <V2InteriorShell
      breadcrumbs={[{ label: "Inicio", navigationId: "home" }, { label: "Calendario" }]}
      currentNavigationId="calendar"
      description="Descubre todos los eventos de motor en España por fecha."
      eyebrow="Agenda motor"
      heroImageSrc="/images/redesign-v2/hero-eventomotor.webp"
      heroTitleFontClassName={redesignV2DisplayPilot.variable}
      navigationMode="public"
      newsletterContextualCta
      title="Calendario de eventos"
      upcomingCount={upcomingCount}
    >
      <CatalogAvailabilityNotice status={catalog.status} capturedAt={catalog.capturedAt} />
      <CalendarPageExperience
        commercialCampaigns={getCommercialCampaignRegistry({ now, demoEventDate: initialState.date })}
        events={events}
        imageByEventId={imageByEventId}
        initialState={initialState}
        nowIso={now.toISOString()}
        today={today}
      />
    </V2InteriorShell>
  );
}
