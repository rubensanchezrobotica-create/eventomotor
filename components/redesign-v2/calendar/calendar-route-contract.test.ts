import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const publicPage = readFileSync(new URL("../../../app/calendario/page.tsx", import.meta.url), "utf8");
const previewPage = readFileSync(new URL("../../../app/preview/redesign-v2/calendario/page.tsx", import.meta.url), "utf8");
const experience = readFileSync(new URL("./CalendarPageExperience.client.tsx", import.meta.url), "utf8");
const model = readFileSync(new URL("./calendar-page-model.ts", import.meta.url), "utf8");
const search = readFileSync(new URL("./CalendarSearchExperience.client.tsx", import.meta.url), "utf8");
const styles = readFileSync(new URL("./CalendarPageExperience.module.css", import.meta.url), "utf8");
const navigation = readFileSync(new URL("../site/preview-navigation.ts", import.meta.url), "utf8");
const home = readFileSync(new URL("../RedesignV2Home.tsx", import.meta.url), "utf8");
const publicNavigation = readFileSync(new URL("../../../lib/public-navigation.ts", import.meta.url), "utf8");
const nextConfig = readFileSync(new URL("../../../next.config.ts", import.meta.url), "utf8");
const sitemap = readFileSync(new URL("../../../app/sitemap.ts", import.meta.url), "utf8");

test("Calendar V2 usa page servidor, loader real, shell A1D y cliente interactivo", () => {
  assert.match(previewPage, /getVisibleEvents/);
  assert.match(previewPage, /getVehicleType/);
  assert.match(previewPage, /projectPreviewEvent/);
  assert.match(previewPage, /<V2PreviewShell/);
  assert.match(previewPage, /<CalendarPageExperience/);
  assert.doesNotMatch(previewPage, /["']use client["']/);
  assert.match(experience, /^["']use client["']/);
});

test("la Preview Calendar es noindex, nofollow y no crea canonical ni JSON-LD", () => {
  assert.match(previewPage, /index:\s*false/);
  assert.match(previewPage, /follow:\s*false/);
  assert.doesNotMatch(previewPage, /canonical|application\/ld\+json/i);
});

test("A10D convierte /calendario en la página V2 pública, dinámica y con contexto explícito", () => {
  assert.match(publicPage, /await connection\(\)/);
  assert.match(publicPage, /searchParams:\s*Promise<CalendarQueryRecord>/);
  assert.match(publicPage, /getVisibleEventsWithStatus\(\)/);
  assert.match(publicPage, /<V2InteriorShell[\s\S]*?navigationMode="public"/);
  assert.match(publicPage, /<CalendarPageExperience/);
  assert.doesNotMatch(publicPage, /redirect|permanentRedirect|\/preview\//);
  assert.doesNotMatch(nextConfig, /legacyRedirect\("\/calendario"/);
});

test("A10D activa SEO y sitemap únicamente para el calendario público real", () => {
  assert.match(publicPage, /title: "Calendario de eventos de motor"/);
  assert.match(publicPage, /canonical: `\$\{SITE_URL\}\/calendario`/);
  assert.match(publicPage, /robots:\s*{[\s\S]*?index:\s*true,[\s\S]*?follow:\s*true/);
  assert.match(sitemap, /sitemapEntry\("\/calendario", now, "daily", 0\.9\)/);
});

test("A10D conserva el contrato exacto de query params, incluido el alias place", () => {
  for (const param of ["date", "q", "place", "discipline", "vehicle", "page", "view"]) {
    assert.match(model, new RegExp(`read\\("${param}"\\)`));
  }
  assert.match(model, /const requestedQuery = read\("q"\) \|\| read\("place"\)/);
  assert.match(model, /params\.set\("date", state\.date\)/);
  assert.match(model, /params\.set\("q", state\.q\)/);
});

test("A10D elimina enlaces hash actuales sin tocar el ancla compatible de Home", () => {
  assert.match(home, /public:[\s\S]*?calendar: "\/calendario"/);
  assert.match(home, /<section[^>]*id="calendario"[^>]*aria-labelledby="proximos-eventos"/);
  assert.match(publicNavigation, /calendar: "\/calendario"/);
  assert.doesNotMatch(publicNavigation, /if \(href === "\/calendario"/);
});

test("el registry enlaza Calendar a Preview y Search continúa ausente", () => {
  assert.match(navigation, /calendar:[\s\S]*?previewHref:\s*"\/preview\/redesign-v2\/calendario"/);
  assert.doesNotMatch(navigation, /["']search["']|\/buscar/i);
});

test("la interacción mantiene fecha primero, URL reproducible y teclado de grid", () => {
  assert.match(experience, /useSearchParams/);
  assert.match(experience, /router\.replace/);
  assert.match(experience, /serializeCalendarUrlState/);
  assert.match(experience, /ArrowLeft/);
  assert.match(experience, /ArrowRight/);
  assert.match(experience, /ArrowUp/);
  assert.match(experience, /ArrowDown/);
  assert.match(experience, /event\.key === "Enter"/);
  assert.match(experience, /event\.key === " "/);
  assert.match(experience, /role="grid"/);
  assert.match(experience, /aria-pressed/);
  assert.match(experience, /<CalendarSearchExperience/);
  assert.doesNotMatch(experience, /\/buscar/);
});

test("Calendar sustituye EventCard por filas compactas tras slice, R3F y diversidad local", () => {
  assert.match(experience, /paginateVisibleEvents/);
  assert.match(experience, /CALENDAR_PAGE_SIZE/);
  assert.match(experience, /diversifyCalendarVisibleImages/);
  assert.match(experience, /<CalendarEventRow/);
  assert.doesNotMatch(experience, /<EventCard/);
});

test("Mes, Semana y Lista son vistas reales persistidas en URL", () => {
  assert.match(experience, /calendarEventsForWeek/);
  assert.match(experience, /calendarEventsForMonth/);
  assert.match(experience, /changeView/);
  assert.match(experience, /state\.view === "month"/);
  assert.match(experience, /state\.view === "week"/);
  assert.match(experience, /state\.view === "list"/);
});

test("Semana conserva siete counts pero la agenda renderiza sólo selectedDate", () => {
  const weekView = experience.slice(experience.indexOf("<div className={styles.weekView}>"), experience.indexOf('{state.view === "list" ?'));

  assert.match(experience, /const selectedWeekEvents = useMemo\(\(\) => weekGroups\[state\.date\] \?\? \[\]/);
  assert.match(weekView, /weekDates\.map/);
  assert.match(weekView, /weekGroups\[date\]\.length/);
  assert.match(weekView, /selectDate\(date, false\)/);
  assert.match(weekView, /renderRows\(selectedWeekEvents, selectedWeekImages\)/);
  assert.match(weekView, /formatCalendarDayHeading\(state\.date\)/);
  assert.match(weekView, /No hay eventos para este día/);
  assert.doesNotMatch(weekView, /const dayEvents = weekGroups\[date\]|renderRows\(dayEvents/);
});

test("la selección explícita respeta autoscroll y movimiento reducido", () => {
  assert.match(experience, /scrollIntoView/);
  assert.match(experience, /prefers-reduced-motion: reduce/);
  assert.match(experience, /pendingAgendaScroll/);
  assert.match(experience, /focus\(\{ preventScroll: true \}\)/);
  assert.match(experience, /date === state\.date/);
});

test("tablet coloca la sidebar bajo el calendario", () => {
  assert.match(styles, /@media \(max-width: 1024px\)[\s\S]*?\.monthLayout[\s\S]*?display: block/);
});

test("el buscador Calendar usa q, lenguaje Home y elimina Lugar/mes duplicados", () => {
  assert.match(search, /name="q"/);
  assert.match(search, />¿Qué buscas\?</);
  assert.match(search, /placeholder="Evento, ciudad o ubicación"/);
  assert.match(search, /name="date"/);
  assert.match(search, /name="discipline"/);
  assert.match(search, /name="vehicle"/);
  assert.match(search, /Más filtros/);
  assert.match(search, /Buscar eventos/);
  assert.match(search, /Limpiar filtros/);
  assert.doesNotMatch(search, /name="place"|¿Dónde\?|name="month"|¿Cuándo\?|buildCalendarMonthOptions|calendarDateForMonth/);
});

test("aplicar y limpiar filtros preservan date y view mientras reinician la página", () => {
  const applyBody = experience.slice(experience.indexOf("function applySearch"), experience.indexOf("function clearFilters"));
  const clearBody = experience.slice(experience.indexOf("function clearFilters"), experience.indexOf("function changeView"));
  const shiftBody = experience.slice(experience.indexOf("function shiftVisiblePeriod"), experience.indexOf("function renderRows"));

  assert.match(applyBody, /\.\.\.state/);
  assert.match(applyBody, /q:[\s\S]*date:[\s\S]*discipline:[\s\S]*vehicle:[\s\S]*page: 1/);
  assert.doesNotMatch(applyBody, /view:/);
  assert.match(clearBody, /\.\.\.state, q: "", discipline: "", vehicle: "", page: 1/);
  assert.doesNotMatch(clearBody, /date:|view:/);
  assert.match(shiftBody, /navigate\(\{ \.\.\.state, date, page: 1 \}\)/);
});

test("el disclosure Home-like cuenta sólo disciplina y vehículo", () => {
  assert.match(search, /advancedFilterCount = countCalendarSecondaryFilters\(draft\)/);
  assert.doesNotMatch(search, /advancedFilterCount = \[draft\.date/);
  assert.match(search, /aria-controls="calendar-v2-advanced-filters"/);
  assert.match(search, /advancedFilterCount \? `\$\{advancedFilterCount\} \$\{advancedFilterCount === 1 \? "activo" : "activos"\}`/);
  assert.match(styles, /\.secondaryFilterFields\[data-open="true"\][\s\S]*?display: grid/);
});

test("la paginación sólo arma scroll intent en controles explícitos y respeta movimiento reducido", () => {
  const changePageBody = experience.slice(experience.indexOf("function changePage"), experience.indexOf("function renderRows"));
  assert.match(experience, /const pendingPaginationScroll = useRef\(false\)/);
  assert.match(experience, /if \(!pendingPaginationScroll\.current\) return/);
  assert.match(changePageBody, /pendingPaginationScroll\.current = true/);
  assert.match(changePageBody, /navigate\(\{ \.\.\.normalizedState, page \}\)/);
  assert.match(experience, /changePage\(page\)/);
  assert.match(experience, /prefers-reduced-motion: reduce/);
  assert.doesNotMatch(experience, /popstate[\s\S]*pendingPaginationScroll\.current = true/);
});
