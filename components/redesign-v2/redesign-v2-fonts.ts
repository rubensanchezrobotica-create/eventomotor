import localFont from "next/font/local";
import "./fonts/archivo/fallback.css";

export const redesignV2DisplayPilot = localFont({
  src: [
    { path: "./fonts/archivo/Archivo-900.woff2", weight: "900", style: "normal" },
    { path: "./fonts/archivo/Archivo-900-italic.woff2", weight: "900", style: "italic" },
  ],
  display: "swap",
  preload: true,
  adjustFontFallback: false,
  fallback: ["Archivo V2 Fallback"],
  variable: "--font-v2-display-pilot",
});
