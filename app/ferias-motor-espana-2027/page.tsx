import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import EventCard from "@/components/redesign-v2/EventCard";
import V2InteriorShell from "@/components/redesign-v2/site/V2InteriorShell";
import { assignV2HomeEventImages } from "@/components/redesign-v2/discipline-fallback-resolver";
import { projectPreviewEvent } from "@/components/redesign-v2/redesign-v2-model";
import { redesignV2DisplayPilot } from "@/components/redesign-v2/redesign-v2-fonts";
import v2 from "@/components/redesign-v2/zones/TerritoryDetailPage.module.css";
import annual from "@/components/concentrations/MotorcycleConcentrationsLandingV2.module.css";
import { getVisibleEventsStrict } from "@/lib/public-events";
import { SITE_URL, absoluteMetadataTitle } from "@/lib/seo";
import {
  buildFairsCalendar, fairCalendarHref, fairDescription, fairPath, fairTitle, fairYear, fairsPageSize,
  fairsStructuredData, type FairSearchParams,
} from "./model";
import styles from "./ferias.module.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: absoluteMetadataTitle(fairTitle + " | Calendario de salones | EventoMotor"),
  description: fairDescription,
  alternates: { canonical: SITE_URL + fairPath },
  robots: { index: false, follow: false },
};

const monthFormatter = new Intl.DateTimeFormat("es-ES", { month: "long", timeZone: "UTC" });
const dates = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "long", timeZone: "UTC" });
const monthName = (month: string) => monthFormatter.format(new Date(Date.UTC(fairYear, Number(month) - 1, 1))).replace(/^./, letter => letter.toUpperCase());
const statusLabel = { confirmed: "Fecha confirmada", tentative: "Fecha provisional" };

export default async function FairsCalendarPage({ searchParams }: { searchParams: Promise<FairSearchParams> }) {
  if (process.env.VERCEL_ENV !== "preview" && process.env.NODE_ENV !== "development") notFound();

  const now = new Date();
  const events = await getVisibleEventsStrict();
  const calendar = buildFairsCalendar(events, now, await searchParams);
  const { query } = calendar;
  const archived = query.periodo === "archivo";
  const hasFilters = Boolean(query.q || query.mes || query.provincia || query.tipo || query.acceso || query.estado);
  const allImages = assignV2HomeEventImages(calendar.filtered.map(({ window: { event } }) =>
    projectPreviewEvent({ ...event, discipline: "Feria" })
  ));
  const filters = [
    { key: "mes", label: "Mes", options: calendar.months },
    { key: "provincia", label: "Provincia", options: calendar.provinces },
    { key: "tipo", label: "Tipo de feria", options: calendar.subtypes },
    { key: "acceso", label: "Acceso", options: calendar.accesses },
    { key: "estado", label: "Estado de la fecha", options: ["confirmed", "tentative"] },
  ] as const;

  return (
    <div className={redesignV2DisplayPilot.variable} data-ferias-annual>
      <V2InteriorShell
        breadcrumbs={[{ label: "Inicio", navigationId: "home" }, { label: "Ferias 2027" }]}
        description={fairDescription}
        eyebrow="Ferias del motor · 2027"
        heroImageSrc="/images/redesign-v2/disciplines/hero-ferias.png"
        heroTitleFontClassName={redesignV2DisplayPilot.variable}
        navigationMode="public"
        title={fairTitle}
      >
        {fairsStructuredData(calendar.displayed).map(value => (
          <script key={value["@type"]} type="application/ld+json"
            dangerouslySetInnerHTML={{ __html: JSON.stringify(value).replace(/</g, "\\u003c") }} />
        ))}

        <div className={v2.page}>
          {calendar.months.length > 0 && (
            <section aria-label="Meses del calendario" className={annual.overview}>
              <div className={v2.shell}>
                <nav aria-label="Ferias por mes" className={annual.monthLinks}>
                  {calendar.months.map(month => (
                    <Link key={month} prefetch={false} href={fairCalendarHref({ ...query, mes: month })}
                      aria-current={query.mes === month ? "page" : undefined}>
                      {monthName(month)} <span>{calendar.monthCounts.get(month)}</span>
                    </Link>
                  ))}
                </nav>
              </div>
            </section>
          )}

          <section aria-labelledby="ferias-results" className={v2.results + " " + annual.annualResults} id="eventos">
            <div className={v2.shell}>
              <header className={v2.resultsHeader}>
                <div>
                  <span className={v2.kicker}>Calendario {fairYear}</span>
                  <h2 id="ferias-results">{archived ? "Archivo de ferias" : "Próximas ferias"}</h2>
                </div>
                {(calendar.archiveCount > 0 || archived) && (
                  <nav aria-label="Periodo del calendario" className={annual.monthLinks}>
                    <Link href={fairCalendarHref({})} aria-current={archived ? undefined : "page"}>Próximas</Link>
                    <Link href={fairCalendarHref({ periodo: "archivo" })} aria-current={archived ? "page" : undefined}>
                      Archivo <span>{calendar.archiveCount}</span>
                    </Link>
                  </nav>
                )}
              </header>

              <div className={v2.filters}>
                <form action={fairPath + "#eventos"} method="get" className={annual.filterForm + " " + styles.filterForm}
                  key={JSON.stringify([query, calendar.page])}>
                  {archived && <input type="hidden" name="periodo" value="archivo" />}
                  <label className={v2.filterField}>
                    <span>Buscar</span>
                    <input type="search" name="q" maxLength={100} defaultValue={query.q} placeholder="Feria, localidad o recinto" />
                  </label>
                  {filters.map(({ key, label, options }) => (
                    <label className={v2.filterField} key={key}>
                      <span>{label}</span>
                      <select name={key} defaultValue={query[key]}>
                        <option value="">Cualquiera</option>
                        {options.map(value => (
                          <option key={value} value={value}>{key === "mes" ? monthName(value) : key === "estado" ? statusLabel[value as keyof typeof statusLabel] : value}</option>
                        ))}
                      </select>
                    </label>
                  ))}
                  <div className={annual.filterActions}>
                    {hasFilters && <Link className={v2.clearFilters} href={fairCalendarHref({ periodo: query.periodo })}>Limpiar</Link>}
                    <button className={v2.applyFilters} type="submit">Aplicar filtros</button>
                  </div>
                </form>
              </div>

              <div className={v2.resultsLanding}>
                <p className={annual.resultCount}>{calendar.filtered.length} {calendar.filtered.length === 1 ? "feria" : "ferias"}</p>
                {calendar.displayed.length ? (
                  <div className={v2.eventGrid}>
                    {calendar.displayed.map(({ window, additionalWindows }, index) => {
                      const { event, subtype, status, access, visitNote } = window;
                      const info = [subtype, event.venue, visitNote || access.join(" y ")].filter(Boolean).join(" · ");
                      return <EventCard key={window.edition} analyticsSource="ferias_motor_espana_2027" event={projectPreviewEvent(event)}
                        nowIso={now.toISOString()} resolvedImage={allImages[(calendar.page - 1) * fairsPageSize + index]}
                        commercialLabel={<>
                          <span className={styles.cardInfo}>{info}</span>
                          {additionalWindows.map(({ event: date }) => (
                            <Link key={date.id} className={styles.additionalWindow} href={"/evento/" + date.slug}>
                              Otra fecha · {dates.formatRange(new Date(date.start), new Date(date.end))}
                            </Link>
                          ))}
                        </>}
                        dateStatusLabel={<span className={styles.dateLabel} data-state={status}>{statusLabel[status]}</span>} />;
                    })}
                  </div>
                ) : (
                  <div className={v2.emptyState} role="status">
                    <h3>{archived && !calendar.archiveCount ? "Aún no hay ferias celebradas" : "No hay coincidencias"}</h3>
                    <p>Prueba con otros filtros o cambia el periodo.</p>
                  </div>
                )}
              </div>

              {calendar.totalPages > 1 && (
                <nav aria-label="Páginas de resultados" className={annual.monthLinks + " " + styles.pagination}>
                  {calendar.page > 1 && <Link href={fairCalendarHref(query, calendar.page - 1)}>Anterior</Link>}
                  <span>Página {calendar.page} de {calendar.totalPages}</span>
                  {calendar.page < calendar.totalPages && <Link href={fairCalendarHref(query, calendar.page + 1)}>Siguiente</Link>}
                </nav>
              )}
            </div>
          </section>

          <section aria-labelledby="ferias-guide" className={v2.guide}>
            <header><span className={v2.kicker}>Información para asistir</span><h2 id="ferias-guide">Antes de visitar una feria</h2></header>
            <p>Consulta en cada ficha el recinto y los días de acceso. Los salones profesionales pueden requerir acreditación y algunas ferias abren en jornadas distintas para público y profesionales.</p>
            <p><Link href="/ferias-motor-espana-2026">Ferias del motor 2026</Link> · <Link href="/disciplinas/ferias">Todas las ferias del motor</Link></p>
          </section>
        </div>
      </V2InteriorShell>
    </div>
  );
}
