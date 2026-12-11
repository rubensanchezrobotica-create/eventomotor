import "server-only";
import type { TrackFamily } from "./editorial.server";

export const RODADAS_2027_PATH = "/rodadas-moto-2027";
export const TRACKDAYS_2027_PATH = "/trackdays-espana-2027";

export function trackLandingEnabled(family: TrackFamily): boolean {
  return family === "car"
    ? process.env.PISTA_TRACKDAYS_2027 === "1"
    : process.env.PISTA_RODADAS_2027 === "1";
}

export function rodadas2027Published(): boolean {
  return trackLandingEnabled("motorcycle") && process.env.VERCEL_ENV === "production";
}

export function trackdays2027Published(): boolean {
  return trackLandingEnabled("car") && process.env.VERCEL_ENV === "production";
}
