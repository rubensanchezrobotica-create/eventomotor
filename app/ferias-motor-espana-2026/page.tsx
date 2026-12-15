import type { Metadata } from "next";
import { notFound } from "next/navigation";
import OpportunityPage from "@/components/public/seo/OpportunityPage";
import { FERIAS_2027_PATH, ferias2027Published } from "@/lib/ferias-2027";
import { buildOpportunityMetadata, getOpportunityPage } from "@/lib/opportunity-pages";

const page = getOpportunityPage("ferias-motor-espana-2026");

export const metadata: Metadata = buildOpportunityMetadata(page);
export const revalidate = 21600;

export default function FeriasMotorEspana2026Page() {
  if (!page) notFound();
  const relatedLinks = ferias2027Published()
    ? [...page.relatedLinks, { label: "Calendario de ferias del motor 2027", href: FERIAS_2027_PATH }]
    : page.relatedLinks;
  return <OpportunityPage page={{ ...page, relatedLinks }} strictData />;
}
