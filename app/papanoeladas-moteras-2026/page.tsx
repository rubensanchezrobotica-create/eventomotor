import type { Metadata } from "next";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import PapanoeladasLandingV2 from "@/components/concentrations/PapanoeladasLandingV2";
import styles from "@/components/concentrations/PapanoeladasLandingV2.module.css";
import { redesignV2DisplayPilot } from "@/components/redesign-v2/redesign-v2-fonts";
import V2InteriorShell from "@/components/redesign-v2/site/V2InteriorShell";
import { buildPapanoeladasModel } from "@/lib/concentrations/papanoeladas-model";
import { buildOpportunityMetadata, getOpportunityPage } from "@/lib/opportunity-pages";
import { getVisibleEventsStrict } from "@/lib/public-events";
import { SITE_NAME, SITE_URL } from "@/lib/seo";

const page = getOpportunityPage("papanoeladas-moteras-2026");

export const metadata: Metadata = {
  ...buildOpportunityMetadata(page),
  robots: { index: true, follow: true },
};

function safeJsonLd(value: unknown) {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

export default async function PapanoeladasMoteras2026Page() {
  if (!page) notFound();
  await connection();
  const events = await getVisibleEventsStrict();
  const now = new Date();
  const model = buildPapanoeladasModel(events, now);
  const url = `${SITE_URL}/${page.slug}`;
  const breadcrumb = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: SITE_NAME, item: SITE_URL },
      { "@type": "ListItem", position: 2, name: page.h1, item: url },
    ],
  };
  const collection = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: page.h1,
    description: page.description,
    url,
    isPartOf: { "@type": "WebSite", name: SITE_NAME, url: SITE_URL },
  };
  const listedEvents = [...model.upcoming, ...model.past];
  const itemList = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: page.h1,
    itemListElement: listedEvents.map((event, index) => ({
      "@type": "ListItem",
      position: index + 1,
      url: `${SITE_URL}/evento/${event.slug || event.id}`,
      name: event.title,
    })),
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(breadcrumb) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(collection) }} />
      {listedEvents.length ? <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(itemList) }} /> : null}
      <div className={`${redesignV2DisplayPilot.variable} ${styles.root}`} data-v2-display-font-pilot="archivo">
        <V2InteriorShell
          breadcrumbs={[{ label: "Inicio", navigationId: "home" }, { label: page.h1 }]}
          description={page.lead}
          eyebrow={page.eyebrow}
          heroImageSrc="/images/redesign-v2/disciplines/hero-concentraciones.png"
          heroTitleFontClassName={redesignV2DisplayPilot.variable}
          navigationMode="public"
          title={page.h1}
          upcomingCount={events.filter((event) => (event.end || event.start) >= model.today).length}
        >
          <PapanoeladasLandingV2 model={model} nowIso={now.toISOString()} page={page} />
        </V2InteriorShell>
      </div>
    </>
  );
}
