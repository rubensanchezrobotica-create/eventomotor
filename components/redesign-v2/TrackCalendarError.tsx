"use client";

import styles from "@/components/redesign-v2/zones/TerritoryDetailPage.module.css";

export default function TrackCalendarError({ unstable_retry }: { unstable_retry: () => void }) {
  return (
    <main className={styles.shell}>
      <section className={styles.emptyState} aria-labelledby="track-calendar-unavailable">
        <h1 id="track-calendar-unavailable" role="alert">
          Calendario temporalmente no disponible. Vuelve a intentarlo en unos minutos.
        </h1>
        <button className={styles.applyFilters} type="button" onClick={unstable_retry}>
          Volver a intentar
        </button>
      </section>
    </main>
  );
}
