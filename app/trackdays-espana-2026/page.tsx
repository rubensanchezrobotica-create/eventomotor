import type { Metadata } from "next";
import { notFound } from "next/navigation";
import OpportunityPage from "@/components/public/seo/OpportunityPage";
import { TRACKDAYS_2027_PATH, trackdays2027Published } from "@/lib/track-participation/activation.server";
import { buildOpportunityMetadata, getOpportunityPage } from "@/lib/opportunity-pages";

const page = getOpportunityPage("trackdays-espana-2026");

export const metadata: Metadata = buildOpportunityMetadata(page);
export const revalidate = 21600;

export default function TrackdaysEspana2026Page() {
  if (!page) notFound();
  const relatedLinks = trackdays2027Published()
    ? [...page.relatedLinks, { label: "Calendario de trackdays y tandas de coches 2027", href: TRACKDAYS_2027_PATH }]
    : page.relatedLinks;
  return <OpportunityPage page={{ ...page, relatedLinks }} strictData />;
}
