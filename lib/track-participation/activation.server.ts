import "server-only";
import type { TrackFamily } from "./editorial.server";

export function trackLandingEnabled(family: TrackFamily): boolean {
  return family === "car"
    ? process.env.PISTA_TRACKDAYS_2027 === "1"
    : process.env.PISTA_RODADAS_2027 === "1";
}
