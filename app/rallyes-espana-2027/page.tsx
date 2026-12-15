import type { Metadata } from "next";
import Link from "next/link";
import EventCard from "@/components/redesign-v2/EventCard";
import { projectPreviewEvent } from "@/components/redesign-v2/redesign-v2-model";
import { redesignV2DisplayPilot } from "@/components/redesign-v2/redesign-v2-fonts";
import V2InteriorShell from "@/components/redesign-v2/site/V2InteriorShell";
import v2 from "@/components/redesign-v2/zones/TerritoryDetailPage.module.css";
import annual from "@/components/concentrations/MotorcycleConcentrationsLandingV2.module.css";
import { getVisibleEventsStrict } from "@/lib/public-events";
import { RALLYES_2027_PATH } from "@/lib/rallyes-2027";
import { assignRallyCalendarImages } from "./images";
import {
  buildRallyCalendar,
  rallyCalendarHref,
  rallyes2027Metadata,
  rallyes2027StructuredData,
  rallyesDescription,
  rallyesTitle,
  rallyesYear,
  type RallySearchParams,
} from "./model";
import styles from "./rallyes.module.css";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<RallySearchParams> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  return rallyes2027Metadata(await searchParams);
}

const monthFormat = new Intl.DateTimeFormat("es-ES", { month: "long", timeZone: "UTC" });
function monthName(month: string) {
  const name = monthFormat.format(new Date(Date.UTC(rallyesYear, Number(month) - 1, 1)));
  return name[0].toUpperCase() + name.slice(1);
}

export default async function RallyesEspana2027Page({ searchParams }: Props) {
  const now = new Date();
  const events = await getVisibleEventsStrict();
  const calendar = buildRallyCalendar(events, rallyesYear, now, await searchParams);
  const { query } = calendar;
  const archived = query.period === "archivo";
  const monthOptions = query.month && !calendar.months.includes(query.month)
    ? [...calendar.months, query.month].sort()
    : calendar.months;
  const monthEntries = archived ? calendar.archive : calendar.upcoming;
  const images = assignRallyCalendarImages(calendar.filtered);
  const hasFilters = query.text || query.month || query.province || query.modality || query.dateStatus;

  return (
    <div className={redesignV2DisplayPilot.variable} data-rallyes-annual>
      <V2InteriorShell
        breadcrumbs={[
          { label: "Inicio", navigationId: "home" },
          { label: "Rallyes 2027" },
        ]}
        description={rallyesDescription}
        eyebrow="Rallyes · Temporada 2027"
        heroImageSrc="/images/redesign-v2/disciplines/hero-rallyes.png"
        heroTitleFontClassName={redesignV2DisplayPilot.variable}
        navigationMode="public"
        title={rallyesTitle}
      >
        {rallyes2027StructuredData(calendar.displayed).map(value => (
          <script key={value["@type"]} type="application/ld+json"
            dangerouslySetInnerHTML={{ __html: JSON.stringify(value).replace(/</g, "\\u003c") }} />
        ))}
        <div className={v2.page}>
          <section aria-label="Resumen y meses del calendario" className={annual.overview}>
            <div className={v2.shell}>
              <dl className={`${annual.metrics} ${styles.metrics}`}>
                <div><dt>Pruebas</dt><dd>{calendar.entries.length}</dd></div>
                <div><dt>Confirmadas</dt><dd>{calendar.confirmedCount}</dd></div>
                <div><dt>Provisionales</dt><dd>{calendar.tentativeCount}</dd></div>
              </dl>
              {calendar.months.length > 0 && (
                <nav aria-label="Rallyes por mes" className={annual.monthLinks}>
                  {calendar.months.map(month => (
                    <Link key={month} prefetch={false} href={rallyCalendarHref({ ...query, month })}
                      aria-current={query.month === month ? "page" : undefined}>
                      {monthName(month)} <span>{monthEntries.filter(event => event.start.slice(5, 7) === month).length}</span>
                    </Link>
                  ))}
                </nav>
              )}
            </div>
          </section>

          <section aria-labelledby="rallyes-results" className={v2.results} id="eventos">
            <div className={v2.shell}>
              <header className={v2.resultsHeader}>
                <div>
                  <span className={v2.kicker}>Calendario {rallyesYear}</span>
                  <h2 id="rallyes-results">{archived ? "Archivo de pruebas" : "Próximas pruebas"}</h2>
                  <p>{calendar.filtered.length} {calendar.filtered.length === 1 ? "convocatoria" : "convocatorias"}</p>
                </div>
                {(calendar.archive.length > 0 || archived) && (
                  <nav aria-label="Periodo del calendario" className={annual.monthLinks}>
                    <Link prefetch={false} href={rallyCalendarHref({})} aria-current={archived ? undefined : "page"}>Próximas</Link>
                    <Link prefetch={false} href={rallyCalendarHref({ period: "archivo" })} aria-current={archived ? "page" : undefined}>
                      Archivo <span>{calendar.archive.length}</span>
                    </Link>
                  </nav>
                )}
              </header>

              <div className={v2.filters}>
                <form action={RALLYES_2027_PATH + "#eventos"} method="get" className={`${annual.filterForm} ${styles.filterForm}`}
                  key={JSON.stringify([query, calendar.page])}>
                  {archived && <input type="hidden" name="periodo" value="archivo" />}
                  <label className={`${v2.filterField} ${annual.searchField}`}>
                    <span>Buscar</span>
                    <input type="search" name="q" defaultValue={query.text} placeholder="Prueba o localidad" />
                  </label>
                  <label className={v2.filterField}>
                    <span>Mes</span>
                    <select name="mes" defaultValue={query.month}>
                      <option value="">Todos</option>
                      {monthOptions.map(month => <option value={month} key={month}>{monthName(month)}</option>)}
                    </select>
                  </label>
                  <label className={v2.filterField}>
                    <span>Provincia</span>
                    <select name="provincia" defaultValue={query.province}>
                      <option value="">Todas</option>
                      {calendar.provinces.map(province => <option key={province}>{province}</option>)}
                    </select>
                  </label>
                  <label className={v2.filterField}>
                    <span>Modalidad</span>
                    <select name="modalidad" defaultValue={query.modality}>
                      <option value="">Todas</option>
                      {calendar.modalities.map(modality => <option key={modality}>{modality}</option>)}
                    </select>
                  </label>
                  <label className={v2.filterField}>
                    <span>Estado de la fecha</span>
                    <select name="estado" defaultValue={query.dateStatus}>
                      <option value="">Todos</option>
                      <option value="confirmed">Confirmada</option>
                      <option value="tentative">Provisional</option>
                    </select>
                  </label>
                  <div className={annual.filterActions}>
                    {hasFilters && <Link prefetch={false} className={v2.clearFilters} href={rallyCalendarHref({ period: query.period })}>Limpiar</Link>}
                    <button className={v2.applyFilters} type="submit">Aplicar filtros</button>
                  </div>
                </form>
              </div>

              <div className={v2.resultsLanding}>
                {calendar.displayed.length > 0 ? (
                  <div className={v2.eventGrid}>
                    {calendar.displayed.map(event => (
                      <EventCard key={event.id} event={projectPreviewEvent(event)}
                        analyticsSource="rallyes_espana_2027" nowIso={now.toISOString()} resolvedImage={images.get(event.id)}
                        dateStatusLabel={<span className={styles.dateLabel} data-state={event.dateStatus}>
                          {event.dateStatus === "tentative" ? "Fecha provisional" : "Fecha confirmada"}
                        </span>}
                      />
                    ))}
                  </div>
                ) : (
                  <div className={v2.emptyState} role="status">
                    <h3>{archived && !calendar.archive.length ? "Aún no hay pruebas celebradas" : "No hay coincidencias"}</h3>
                    <p>{hasFilters ? "Prueba con otros filtros o cambia el periodo." : "Consulta el calendario conforme se publiquen nuevas convocatorias."}</p>
                  </div>
                )}
              </div>

              {calendar.totalPages > 1 && (
                <nav aria-label="Páginas de resultados" className={`${annual.monthLinks} ${styles.pagination}`}>
                  {calendar.page > 1 && <Link prefetch={false} href={rallyCalendarHref(query, calendar.page - 1)}>Anterior</Link>}
                  <span>Página {calendar.page} de {calendar.totalPages}</span>
                  {calendar.page < calendar.totalPages && <Link prefetch={false} href={rallyCalendarHref(query, calendar.page + 1)}>Siguiente</Link>}
                </nav>
              )}
            </div>
          </section>

          <section aria-labelledby="rallyes-guide" className={v2.guide}>
            <header><span className={v2.kicker}>Información para asistir</span><h2 id="rallyes-guide">Antes de desplazarte</h2></header>
            <p>Las fechas provisionales pueden cambiar. Consulta en cada ficha la convocatoria del organizador o la federación y revisa el programa y los accesos antes de salir.</p>
            <p><Link href="/rallyes-espana-2026">Rallyes España 2026</Link> · <Link href="/disciplinas/rallyes">Disciplina Rallyes</Link></p>
            {calendar.exhibitions.length > 0 && (
              <aside aria-labelledby="rallyes-exhibitions" className={v2.trackdaysLinks}>
                <div>
                  <h3 id="rallyes-exhibitions">Exhibiciones de rally</h3>
                  <p>Citas de demostración fuera del calendario competitivo.</p>
                </div>
                <ul className={styles.exhibitions}>
                  {calendar.exhibitions.map(event => (
                    <li key={event.id}><Link href={"/evento/" + (event.slug || event.id)}>{event.title}</Link></li>
                  ))}
                </ul>
              </aside>
            )}
          </section>
        </div>
      </V2InteriorShell>
    </div>
  );
}
