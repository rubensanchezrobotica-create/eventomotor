import Link from "next/link";
import EventCard from "@/components/redesign-v2/EventCard";
import { assignV2HomeEventImages } from "@/components/redesign-v2/discipline-fallback-resolver";
import { projectPreviewEvent } from "@/components/redesign-v2/redesign-v2-model";
import { getVehicleType } from "@/lib/event-classification";
import type { buildPapanoeladasModel } from "@/lib/concentrations/papanoeladas-model";
import type { OpportunityPage } from "@/lib/opportunity-pages";
import v2 from "@/components/redesign-v2/zones/TerritoryDetailPage.module.css";

type Props = {
  model: ReturnType<typeof buildPapanoeladasModel>;
  nowIso: string;
  page: OpportunityPage;
};

export default function PapanoeladasLandingV2({ model, nowIso, page }: Props) {
  const previewEvents = model.upcoming.map((event) => projectPreviewEvent({
    ...event,
    vehicleType: getVehicleType(event),
  }));
  const images = assignV2HomeEventImages(previewEvents);

  return (
    <div className={v2.page} data-papanoeladas-landing>
      <section aria-labelledby="papanoeladas-results" className={v2.results}>
        <div className={v2.shell}>
          <header className={v2.resultsHeader}>
            <span className={v2.kicker}>Agenda de diciembre de 2026</span>
            <h2 id="papanoeladas-results">Próximas papanoeladas</h2>
            <p>{model.upcoming.length} {model.upcoming.length === 1 ? "convocatoria próxima o en curso" : "convocatorias próximas o en curso"} publicadas. Consulta cada ficha y su fuente antes de asistir.</p>
          </header>
          {model.upcoming.length ? (
            <div aria-label="Papanoeladas moteras próximas" className={v2.eventGrid}>
              {previewEvents.map((event, index) => (
                <EventCard event={event} key={event.id} nowIso={nowIso} resolvedImage={images[index]} />
              ))}
            </div>
          ) : (
            <div className={v2.emptyState} role="status">
              <h3>No quedan convocatorias próximas de 2026</h3>
              <p>Consulta las fichas del archivo para recordar fechas y fuentes de esta edición.</p>
              <div><Link href="/concentraciones-moteras-2027">Ver concentraciones moteras 2027</Link></div>
            </div>
          )}
        </div>
      </section>

      {model.past.length ? (
        <section aria-labelledby="papanoeladas-archive" className={v2.results}>
          <div className={v2.shell}>
            <header className={v2.resultsHeader}>
              <span className={v2.kicker}>Archivo 2026</span>
              <h2 id="papanoeladas-archive">Citas con fecha pasada</h2>
              <p>Información histórica de convocatorias publicadas. Comprueba la ficha antes de usar sus datos como referencia.</p>
            </header>
            <nav aria-label="Papanoeladas moteras de fecha pasada" className={v2.relatedLinks}>
              <div>
                {model.past.map((event) => (
                  <Link href={`/evento/${event.slug || event.id}`} key={event.id}>
                    {event.title} · {event.start} · {event.city}
                  </Link>
                ))}
              </div>
            </nav>
          </div>
        </section>
      ) : null}

      <section aria-labelledby="papanoeladas-guide" className={v2.guide}>
        <header>
          <span className={v2.kicker}>Guía motera</span>
          <h2 id="papanoeladas-guide">Antes de salir en moto</h2>
          <p>{page.intro}</p>
        </header>
        <div className={v2.guideCopy}>
          {page.editorialBlocks.map((block) => <p key={block.title}><strong>{block.title}.</strong> {block.text}</p>)}
          {page.usageSteps.map((step) => <p key={step.title}><strong>{step.title}.</strong> {step.text}</p>)}
        </div>
        <div className={v2.faqs}>
          <h3>Preguntas frecuentes</h3>
          {page.faqs.map((faq) => <details key={faq.question}><summary>{faq.question}</summary><p>{faq.answer}</p></details>)}
        </div>
        <nav aria-label="Seguir explorando" className={v2.relatedLinks}>
          <strong>Seguir explorando</strong>
          <div>{page.relatedLinks.map((link) => <Link href={link.href} key={link.href}>{link.label}</Link>)}</div>
        </nav>
      </section>
    </div>
  );
}
