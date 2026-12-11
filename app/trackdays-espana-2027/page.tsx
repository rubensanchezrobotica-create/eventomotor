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
import { buildTrackdaysCalendar, type Params, type Trackday } from "./model";
import { TRACKDAYS_2027_PATH, trackdays2027Published, trackLandingEnabled } from "@/lib/track-participation/activation.server";
import { loadTrackCatalog } from "@/lib/track-participation/editorial.server";

export const dynamic = "force-dynamic";

const year = 2027;
const pathname = TRACKDAYS_2027_PATH;
const title = "Trackdays y tandas de coches en España 2027";
const description = "Encuentra jornadas para rodar con tu coche en circuito. Consulta fechas, trazados y condiciones de inscripción de cada organizador.";

export async function generateMetadata({ searchParams }: { searchParams: Promise<Params> }): Promise<Metadata> {
  const query = await searchParams;
  const published = trackdays2027Published();
  const hasCatalogParams = ["q", "mes", "circuito", "pagina"].some(key => query[key] !== undefined);
  return {
    title,
    description,
    robots: { index: published && !hasCatalogParams, follow: published },
    alternates: { canonical: "https://www.eventomotor.com" + pathname },
  };
}

const nameOfMonth = (month: string) => {
  const label = new Intl.DateTimeFormat("es-ES", { month: "long", timeZone: "UTC" })
    .format(new Date(Date.UTC(year, Number(month) - 1, 1)));
  return label.charAt(0).toUpperCase() + label.slice(1);
};

export default async function TrackdaysPage({ searchParams }: { searchParams: Promise<Params> }) {
  if (!trackLandingEnabled("car")) notFound();
  const now = new Date();
  const catalog = await loadTrackCatalog("car", year);
  // Await the catalogue before returning JSX so failure precedes the HTML stream.
  const events: Trackday[] = catalog.map(({ event, admission }) => ({
    ...event,
    access: admission === "OWN_OR_RENTAL" ? "propio-o-alquiler" : "coche-propio",
  }));
  const calendar = buildTrackdaysCalendar(events, year, now, await searchParams);
  const { query } = calendar;
  function calendarHref({ text, month, circuit }: typeof query, page = 1) {
    const params = new URLSearchParams();
    if (text) params.set("q", text);
    if (month) params.set("mes", month);
    if (circuit) params.set("circuito", circuit);
    if (page > 1) params.set("pagina", String(page));
    return pathname + (params.size ? "?" + params.toString() : "") + "#eventos";
  }

  const previews = calendar.displayed.map(projectPreviewEvent);
  const assignedImages = assignV2TrackParticipationImages(calendar.filtered, "car");
  const structured = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: title,
    itemListElement: calendar.displayed.map((event, index) => ({
      "@type": "ListItem",
      position: index + 1,
      url: "https://www.eventomotor.com/evento/" + (event.slug || event.id),
      name: event.title,
    })),
  };

  return (
    <div className={redesignV2DisplayPilot.variable}>
      <V2InteriorShell
        breadcrumbs={[{ label: "Inicio", navigationId: "home" }, { label: "Trackdays 2027" }]}
        description={description}
        eyebrow="Circuito para coches"
        heroImageSrc="/images/redesign-v2/disciplines/hero-circuito.png"
        heroTitleFontClassName={redesignV2DisplayPilot.variable}
        navigationMode="public"
        title={title}
      >
        {calendar.displayed.length > 0 && (
          <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structured).replace(/</g, "\\u003c") }} />
        )}
        <div className={v2.page}>
          <section aria-label="Resumen y meses del calendario" className={annual.overview}>
            <div className={v2.shell}>
              <dl className={annual.metrics}>
                <div><dt>Próximas</dt><dd>{calendar.upcoming.length}</dd></div>
                <div><dt>Circuitos</dt><dd>{calendar.circuits.length}</dd></div>
                <div><dt>Provincias</dt><dd>{calendar.provinces.length}</dd></div>
              </dl>
              <nav className={annual.monthLinks} aria-label="Trackdays por mes">
                {calendar.months.map((month) => (
                  <Link key={month} href={calendarHref({ ...query, month })} aria-current={query.month === month ? "page" : undefined}>
                    {nameOfMonth(month)} <span>{calendar.upcoming.filter(event => event.start.slice(5, 7) === month).length}</span>
                  </Link>
                ))}
              </nav>
            </div>
          </section>
          <section aria-labelledby="trackdays-results" className={v2.results} id="eventos">
            <div className={v2.shell}>
              <header className={v2.resultsHeader}>
                <span className={v2.kicker}>Calendario {year}</span>
                <h2 id="trackdays-results">Próximas tandas</h2>
                <p>{calendar.filtered.length} {calendar.filtered.length === 1 ? "convocatoria" : "convocatorias"}</p>
              </header>
              <div className={v2.filters}>
                <form action={pathname + "#eventos"} method="get" className={annual.filterForm + " " + annual.filterFormCompact}
                  key={JSON.stringify([query, calendar.page])}>
                  <label className={v2.filterField + " " + annual.searchField}><span id="trackdays-search-label">Buscar</span>
                    <input aria-labelledby="trackdays-search-label" type="search" name="q" defaultValue={query.text} placeholder="Evento, circuito o localidad" />
                  </label>
                  <label className={v2.filterField}><span id="trackdays-month-label">Mes</span>
                    <select aria-labelledby="trackdays-month-label" name="mes" defaultValue={query.month}>
                      <option value="">Todos</option>
                      {calendar.months.map(month => <option value={month} key={month}>{nameOfMonth(month)}</option>)}
                    </select>
                  </label>
                  <label className={v2.filterField}><span id="trackdays-circuit-label">Circuito</span>
                    <select aria-labelledby="trackdays-circuit-label" name="circuito" defaultValue={query.circuit}>
                      <option value="">Todos</option>
                      {calendar.circuits.map(circuit => <option key={circuit}>{circuit}</option>)}
                    </select>
                  </label>
                  <div className={annual.filterActions}>
                    {(query.text || query.month || query.circuit) && <Link className={v2.clearFilters} href={pathname + "#eventos"}>Limpiar</Link>}
                    <button className={v2.applyFilters} type="submit">Aplicar filtros</button>
                  </div>
                </form>
              </div>
              <div className={v2.resultsLanding}>
                {calendar.filtered.length > 0 ? (
                  <div className={v2.eventGrid}>
                    {previews.map((event) => (
                      <EventCard key={event.id} event={event} nowIso={now.toISOString()} resolvedImage={assignedImages.get(event.id)} />
                    ))}
                  </div>
                ) : <div className={v2.emptyState} role="status"><h3>No hay coincidencias</h3><p>Prueba otro mes, circuito o búsqueda.</p></div>}
              </div>
            </div>
          </section>
          {calendar.totalPages > 1 && (
            <nav aria-label="Páginas de resultados" className={v2.shell + " " + annual.monthLinks}>
              {calendar.page > 1 && <Link href={calendarHref(query, calendar.page - 1)}>Anterior</Link>}
              <span>Página {calendar.page} de {calendar.totalPages}</span>
              {calendar.page < calendar.totalPages && <Link href={calendarHref(query, calendar.page + 1)}>Siguiente</Link>}
            </nav>
          )}
          {calendar.archive.length > 0 && (
            <section aria-label="Convocatorias celebradas" className={annual.archive}>
              <div className={v2.shell}>
                <details className={v2.guideDisclosure}>
                  <summary>Archivo {year} · {calendar.archive.length}</summary>
                  <div className={annual.archiveList}>
                    {calendar.archive.map(event => <Link key={event.id} href={"/evento/" + event.slug}>{event.title}</Link>)}
                  </div>
                </details>
              </div>
            </section>
          )}
          <section aria-labelledby="trackdays-guide" className={v2.guide}>
            <header><span className={v2.kicker}>Antes de reservar</span><h2 id="trackdays-guide">Cómo preparar tu tanda</h2></header>
            <p>Revisa en la ficha el formato de pista, los requisitos del coche, el límite de ruido y las condiciones de inscripción. Algunas jornadas permiten alquilar un coche además de participar con el tuyo.</p>
            <p><Link href="/trackdays-espana-2026">Trackdays de coches 2026</Link> · <Link href="/disciplinas/circuito">Eventos de circuito</Link></p>
          </section>
        </div>
      </V2InteriorShell>
    </div>
  );
}
