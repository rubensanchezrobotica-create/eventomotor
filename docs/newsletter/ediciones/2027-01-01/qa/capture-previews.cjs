// Local-only QA for draft HTML. Does not fetch production data or send mail.
/* eslint-disable @typescript-eslint/no-require-imports -- Node CJS QA script loads Playwright from a temporary local path. */
const { chromium } = require(process.env.ED22_PLAYWRIGHT_CORE || "playwright-core");
const { pathToFileURL } = require("node:url");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const chrome = process.env.ED22_CHROME_EXE || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const cases = [
  { variant: "national", device: "desktop", width: 1280, height: 900 },
  { variant: "national", device: "mobile-390", width: 390, height: 844 },
  { variant: "madrid", device: "desktop", width: 1280, height: 900 },
  { variant: "madrid", device: "mobile-390", width: 390, height: 844 },
];

async function main() {
  const browser = await chromium.launch({ executablePath: chrome, headless: true, ...(process.platform!=="win32"?{args:["--no-sandbox","--disable-dev-shm-usage"]}:{}) });
  try {
    for (const item of cases) {
      const page = await browser.newPage({
        viewport: { width: item.width, height: item.height },
        deviceScaleFactor: 1,
      });
      try {
        const source = path.resolve(root, `preview-${item.variant}-draft.html`);
        await page.route("https://**/*", (route) => route.abort());
        await page.goto(pathToFileURL(source).href, { waitUntil: "load" });
        const result = await page.evaluate((variant) => {
          const images = [...document.querySelectorAll("img")];
          const links = [...document.querySelectorAll("a")];
          return {
            viewport: window.innerWidth,
            scrollWidth: document.documentElement.scrollWidth,
            imageCount: images.length,
            pendingImages: document.querySelectorAll("[data-asset-pending]").length,
            loadedImages: images.filter((item) => item.complete && item.naturalWidth > 0).length,
            brokenImages: images.filter((item) => !item.complete || item.naturalWidth === 0).map((item) => item.src),
            distortedImages: images.filter((item) => {
              if (!item.naturalWidth || !item.naturalHeight) return true;
              const box = item.getBoundingClientRect();
              return Math.abs(box.width / box.height - item.naturalWidth / item.naturalHeight) > 0.02;
            }).map((item) => item.src),
            links: links.length,
            badLinks: links.filter((link) => !link.href.startsWith("https://www.eventomotor.com/") && !["https://www.castillasavanza.com/cabalgatamotera/","https://www.turismodeubeda.com/evento/concentracion-de-coches-clasicos/","https://www.miclasico.com/calendario/concentraciones-de-coches/xii-encuentro-solidario-de-vehiculos-clasicos-e-historicos","https://jarama.org/particulares/cursos-de-conduccion/curso-de-perfeccionamiento"].includes(link.href)).length,
            ctaVisible: links.filter((link) => link.getBoundingClientRect().width > 0).length,
            footerVisible: document.body.innerText.includes("Darme de baja"),
            madridModuleCount: (document.body.innerText.match(/Este fin de semana en Madrid/gi) || []).length,
          };
        }, item.variant);
        const name = `${item.variant}-${item.device}.png`;
        await page.screenshot({ path: path.join(__dirname, name), fullPage: true });
        console.log(JSON.stringify({ screenshot: name, ...result }));
        if (result.scrollWidth > result.viewport || result.imageCount !== 5 ||
            result.links !== 12 || result.pendingImages !== 0 ||
            result.loadedImages !== result.imageCount || result.distortedImages.length || result.badLinks ||
            !result.footerVisible || result.ctaVisible !== result.links ||
            result.madridModuleCount !== (item.variant === "madrid" ? 1 : 0)) {
          throw new Error(`visual_qa_gate_failed:${name}`);
        }
      } finally {
        await page.close();
      }
    }
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "visual_qa_failed");
  process.exitCode = 1;
});
