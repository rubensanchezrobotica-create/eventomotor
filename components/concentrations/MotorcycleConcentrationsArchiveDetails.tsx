"use client";

import type { ComponentPropsWithoutRef } from "react";
import { currentPagePath, trackEvent } from "@/lib/analytics";

type Props = ComponentPropsWithoutRef<"details"> & { year: number };

export default function MotorcycleConcentrationsArchiveDetails({ onToggle, year, ...props }: Props) {
  return (
    <details
      {...props}
      onToggle={(event) => {
        if (event.currentTarget.open) {
          trackEvent("open_motorcycle_concentrations_archive", {
            page_path: currentPagePath(),
            region: `concentraciones-moteras-${year}`,
          });
        }
        onToggle?.(event);
      }}
    />
  );
}
