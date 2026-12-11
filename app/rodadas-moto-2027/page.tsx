import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import EventCard from "@/components/redesign-v2/EventCard";
import { assignV2TrackParticipationImages } from "@/components/redesign-v2/track-participation-images";
import { projectPreviewEvent } from "@/components/redesign-v2/redesign-v2-model";
import { redesignV2DisplayPilot } from "@/components/redesign-v2/redesign-v2-fonts";
import V2InteriorShell from "@/components/redesign-v2/site/V2InteriorShell";
import v2 from "@/components/redesign-v2/zones/TerritoryDetailPage.module.css";
import annual from "@/components/concentrations/MotorcycleConcentrationsLandingV2.module.css";
import { buildRodadasCalendar, formatLabels, type AuditedRodada, type Query, type RodadaFormat } from "./model";
import { RODADAS_2027_PATH, rodadas2027Published, trackLandingEnabled } from "@/lib/track-participation/activation.server";
import { loadTrackCatalog, motorcycleDisplayNames, motorcycleFormats } from "@/lib/track-participation/editorial.server";

export const dynamic = "force-dynamic";

const year = 2027;
const pathname = RODADAS_2027_PATH;
const site = "https://www.eventomotor.com";
const title = "Rodadas de moto en España 2027";
const description = "Encuentra rodadas, tandas y cursos de moto en circuito. Filtra por mes y circuito y consulta los requisitos en la ficha de cada jornada.";

export async function generateMetadata({ searchParams }: { searchParams: Promise<Query> }): Promise<Metadata> {
  const query = await searchParams;
  const published = rodadas2027Published();
  const hasCatalogParams = ["q", "mes", "circuito", "organizador", "modalidad", "pagina"].some(key => query[key] !== undefined);
  return {
    title,
    description,
    robots: { index: published && !hasCatalogParams, follow: published },
    alternates: { canonical: site + pathname },
  };
}

function monthLabel(month: string) {
  const label = new Intl.DateTimeFormat("es-ES", { month: "long", timeZone: "UTC" })
    .format(new Date(Date.UTC(year, Number(month) - 1, 1)));
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function formatLabel(format: RodadaFormat) {
  return formatLabels[format as keyof typeof formatLabels];
}

function calendarHref(values: Record<string, string>) {
  const params = new URLSearchParams(Object.entries(values).filter(([, value]) => value));
  return pathname + (params.size ? "?" + params.toString() : "") + "#eventos";
}

function Facet({ field, label, options, current }: {
  field: string;
  label: string;
  options: { value: string; label: string }[];
  current: string;
}) {
  const labelId = "rodadas-label-" + field;
  return (
    <label className={v2.filterField}>
      <span id={labelId}>{label}</span>
      <select aria-labelledby={labelId} name={field} defaultValue={current}>
        <option value="">Todos</option>
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </label>
  );
}

export default async function RodadasMoto2027Page({ searchParams }: { searchParams: Promise<Query> }) {
  if (!trackLandingEnabled("motorcycle")) notFound();
  const now = new Date();
  const catalog = await loadTrackCatalog("motorcycle", year);
  // Await the catalogue before returning JSX so failure precedes the HTML stream.
  const events: AuditedRodada[] = catalog.map(({ event, activity, admission }) => ({
    ...event,
    ...motorcycleDisplayNames(event),
    format: motorcycleFormats[activity],
    admission: admission === "OWN_OR_RENTAL" ? "ALQUILER_OPCIONAL" : "MOTO_PROPIA",
    audited: true,
  }));
  const calendar = buildRodadasCalendar(events, year, now, await searchParams);
  const { query } = calendar;
  const previews = calendar.displayed.map(projectPreviewEvent);
  const assignedImages = assignV2TrackParticipationImages(calendar.filtered, "motorcycle");
  const itemList = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: title,
    itemListElement: calendar.displayed.map((event, index) => ({
      "@type": "ListItem",
      position: index + 1,
      url: site + "/evento/" + (event.slug || event.id),
      name: event.title,
    })),
  };

  return (
    <div className={redesignV2DisplayPilot.variable}>
      <V2InteriorShell
        breadcrumbs={[{ label: "Inicio", navigationId: "home" }, { label: "Rodadas moto 2027" }]}
        description={description}
        eyebrow="Circuito para motos"
        heroImageSrc="/images/redesign-v2/disciplines/hero-circuito.png"
        heroTitleFontClassName={redesignV2DisplayPilot.variable}
        navigationMode="public"
        title={title}
      >
        {calendar.displayed.length > 0 && (
          <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(itemList).replace(/</g, "\\u003c") }} />
        )}
        <div className={v2.page}>
          <section aria-label="Resumen y meses del calendario" className={annual.overview}>
            <div className={v2.shell}>
              <dl className={annual.metrics}>
                <div><dt>Próximas</dt><dd>{calendar.upcoming.length}</dd></div>
                <div><dt>Circuitos</dt><dd>{calendar.circuits.length}</dd></div>
                <div><dt>Organizadores</dt><dd>{calendar.operators.length}</dd></div>
              </dl>
              <nav className={annual.monthLinks} aria-label="Rodadas por mes">
                {calendar.months.map((month) => (
                  <Link key={month} href={calendarHref({ ...query, mes: month })} aria-current={query.mes === month ? "page" : undefined}>
                    {monthLabel(month)} <span>{calendar.upcoming.filter(event => event.start.slice(5, 7) === month).length}</span>
                  </Link>
                ))}
              </nav>
            </div>
          </section>
          <section aria-labelledby="rodadas-results" className={v2.results} id="eventos">
            <div className={v2.shell}>
              <header className={v2.resultsHeader}>
                <span className={v2.kicker}>Calendario {year}</span>
                <h2 id="rodadas-results">Próximas rodadas</h2>
                <p>{calendar.filteredCount} {calendar.filteredCount === 1 ? "convocatoria" : "convocatorias"}</p>
              </header>
              <div className={v2.filters}>
                <form action={pathname + "#eventos"} method="get" className={annual.filterForm}
                  key={JSON.stringify([query, calendar.page])}>
                  <label className={v2.filterField + " " + annual.searchField}>
                    <span id="rodadas-buscar">Buscar</span>
                    <input aria-labelledby="rodadas-buscar" name="q" defaultValue={query.q} placeholder="Evento, circuito o localidad" type="search" />
                  </label>
                  <Facet field="mes" label="Mes" current={query.mes} options={calendar.months.map(value => ({ value, label: monthLabel(value) }))} />
                  <Facet field="circuito" label="Circuito" current={query.circuito} options={calendar.circuits.map(value => ({ value, label: value }))} />
                  <Facet field="organizador" label="Organizador" current={query.organizador} options={calendar.operators.map(value => ({ value, label: value }))} />
                  <Facet field="modalidad" label="Modalidad" current={query.modalidad} options={calendar.formats.map(value => ({ value, label: formatLabel(value) }))} />
                  <div className={annual.filterActions}>
                    {Object.values(query).some(Boolean) && <Link className={v2.clearFilters} href={pathname + "#eventos"}>Limpiar</Link>}
                    <button className={v2.applyFilters} type="submit">Aplicar filtros</button>
                  </div>
                </form>
              </div>
              <div className={v2.resultsLanding}>
                {calendar.displayed.length ? (
                  <div className={v2.eventGrid}>
                    {previews.map((event, index) => (
                      <EventCard key={event.id} event={event} nowIso={now.toISOString()} resolvedImage={assignedImages.get(event.id)}
                        commercialLabel={<span>{formatLabel(calendar.displayed[index].format)} · {calendar.displayed[index].operator}</span>} />
                    ))}
                  </div>
                ) : <div className={v2.emptyState} role="status"><h3>No hay coincidencias</h3><p>Prueba otro mes, circuito o búsqueda.</p></div>}
              </div>
              {calendar.totalPages > 1 && (
                <nav aria-label="Páginas de resultados" className={annual.monthLinks}>
                  {calendar.page > 1 && <Link href={calendarHref({ ...query, pagina: String(calendar.page - 1) })}>Anterior</Link>}
                  <span>Página {calendar.page} de {calendar.totalPages}</span>
                  {calendar.page < calendar.totalPages && <Link href={calendarHref({ ...query, pagina: String(calendar.page + 1) })}>Siguiente</Link>}
                </nav>
              )}
            </div>
          </section>
          {calendar.archive.length > 0 && (
            <section aria-label="Rodadas celebradas" className={annual.archive}>
              <div className={v2.shell}>
                <details className={v2.guideDisclosure}>
                  <summary>Archivo {year} · {calendar.archive.length}</summary>
                  <div className={annual.archiveList}>
                    {calendar.archive.map(event => <Link key={event.id} href={"/evento/" + (event.slug || event.id)}>{event.title}</Link>)}
                  </div>
                </details>
              </div>
            </section>
          )}
          <section aria-labelledby="rodadas-guide" className={v2.guide}>
            <header><span className={v2.kicker}>Antes de reservar</span><h2 id="rodadas-guide">Prepara tu próxima rodada</h2></header>
            <p>Consulta en cada ficha el nivel, el seguro, los requisitos de la moto y las opciones de inscripción. Algunas jornadas admiten alquiler o formación, según el organizador.</p>
            <p><Link href="/rodadas-moto-2026">Rodadas moto 2026</Link> · <Link href="/disciplinas/circuito">Eventos de circuito</Link></p>
          </section>
        </div>
      </V2InteriorShell>
    </div>
  );
}
