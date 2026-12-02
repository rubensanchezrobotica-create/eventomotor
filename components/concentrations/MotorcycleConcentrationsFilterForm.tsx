"use client";

import type { ComponentPropsWithoutRef } from "react";
import { currentPagePath, trackEvent } from "@/lib/analytics";

type Props = ComponentPropsWithoutRef<"form"> & { analyticsSource: string };

export default function MotorcycleConcentrationsFilterForm({ analyticsSource, onSubmit, ...props }: Props) {
  return (
    <form
      {...props}
      onSubmit={(event) => {
        for (const field of Array.from(event.currentTarget.elements)) {
          if (
            (field instanceof HTMLInputElement || field instanceof HTMLSelectElement)
            && field.name
            && (!field.value || (field.name === "when" && field.value === "upcoming"))
          ) {
            field.disabled = true;
          }
        }
        trackEvent("filter_motorcycle_concentrations", {
          action: "apply",
          page_path: currentPagePath(),
          region: analyticsSource.replaceAll("_", "-"),
          source: analyticsSource,
        });
        onSubmit?.(event);
      }}
    />
  );
}
