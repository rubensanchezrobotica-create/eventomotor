import type { Metadata } from "next";
import { notFound } from "next/navigation";
import OpportunityPage from "@/components/public/seo/OpportunityPage";
import { RODADAS_2027_PATH, rodadas2027Published } from "@/lib/track-participation/activation.server";
import { buildOpportunityMetadata, getOpportunityPage } from "@/lib/opportunity-pages";

const page = getOpportunityPage("rodadas-moto-2026");

export const metadata: Metadata = buildOpportunityMetadata(page);
export const revalidate = 21600;

export default function RodadasMoto2026Page() {
  if (!page) notFound();
  const relatedLinks = rodadas2027Published()
    ? [...page.relatedLinks, { label: "Calendario de rodadas de moto 2027", href: RODADAS_2027_PATH }]
    : page.relatedLinks;
  return <OpportunityPage page={{ ...page, relatedLinks }} strictData />;
}
