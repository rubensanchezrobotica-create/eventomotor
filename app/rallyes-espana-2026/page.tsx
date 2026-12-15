import type { Metadata } from "next";
import { notFound } from "next/navigation";
import OpportunityPage from "@/components/public/seo/OpportunityPage";
import { RALLYES_2027_PATH, rallyes2027Published } from "@/lib/rallyes-2027";
import { buildOpportunityMetadata, getOpportunityPage } from "@/lib/opportunity-pages";

const page = getOpportunityPage("rallyes-espana-2026");

export const metadata: Metadata = buildOpportunityMetadata(page);
export const revalidate = 21600;

export default function RallyesEspana2026Page() {
  if (!page) notFound();
  const relatedLinks = rallyes2027Published()
    ? [...page.relatedLinks, { label: "Calendario de rallyes en España 2027", href: RALLYES_2027_PATH }]
    : page.relatedLinks;
  return <OpportunityPage page={{ ...page, relatedLinks }} strictData />;
}
