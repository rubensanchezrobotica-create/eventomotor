// TEST ONLY: compile reviewed Ed18 modules into an isolated in-memory CommonJS
// graph. No source file, environment switch, credential store or real seal is
// modified. Production runners never import this module.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import ts from "typescript";

type RenderHashes = { national: { html: string; text: string }; madrid: { html: string; text: string } };

export function createEdition18MockSeal(overrides: { renders?: RenderHashes; digest?: string } = {}) {
  const candidate = JSON.parse(readFileSync("docs/newsletter/ediciones/2026-12-03/operational-identity-candidate.json", "utf8")) as {
    manifest: { renders: RenderHashes }; contentManifestDigest: string;
  };
  const cache = new Map<string, { exports: Record<string, unknown> }>();
  const load = (stem: string): Record<string, unknown> => {
    if (cache.has(stem)) return cache.get(stem)!.exports;
    const filename = resolve(`lib/newsletter/edition-18-${stem}.ts`);
    let source = readFileSync(filename, "utf8");
    if (stem === "content") {
      const renders = /export const NEWSLETTER_EDITION_18_RENDER_SHA256 = [\s\S]*? as const;/;
      const digest = "export const NEWSLETTER_EDITION_18_CONTENT_MANIFEST_SHA256 = UNSEALED_SHA256;";
      if (!renders.test(source) || !source.includes(digest)) throw new Error("fixture_requires_unsealed_source");
      source = source.replace(renders, `export const NEWSLETTER_EDITION_18_RENDER_SHA256 = ${JSON.stringify(overrides.renders ?? candidate.manifest.renders)} as const;`)
        .replace(digest, `export const NEWSLETTER_EDITION_18_CONTENT_MANIFEST_SHA256 = ${JSON.stringify(overrides.digest ?? candidate.contentManifestDigest)};`);
    }
    const fixtureModule = { exports: {} as Record<string, unknown> };
    cache.set(stem, fixtureModule);
    const actualRequire = createRequire(filename);
    const localRequire = (specifier: string): unknown => {
      const match = /^(?:@\/lib\/newsletter\/|\.\/)edition-18-(.+)$/.exec(specifier);
      if (match) return load(match[1]);
      if (specifier === "server-only") return {};
      if (specifier === "@/lib/supabase") return { createSupabaseServerClient: () => { throw new Error("real_supabase_forbidden_in_fixture"); } };
      if (specifier === "@/lib/newsletter/resend-client.server") return { FetchNewsletterResendClient: class { constructor() { throw new Error("real_provider_forbidden_in_fixture"); } } };
      return actualRequire(specifier);
    };
    const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
    const execute = new Function("require", "module", "exports", compiled) as (require: typeof localRequire, fixtureModule: { exports: Record<string, unknown> }, exports: Record<string, unknown>) => void;
    execute(localRequire, fixtureModule, fixtureModule.exports);
    return fixtureModule.exports;
  };
  return {
    module: load,
    content: load("content") as typeof import("./edition-18-content"),
    campaign: load("campaign") as typeof import("./edition-18-campaign"),
    testSend: load("test-send") as typeof import("./edition-18-test-send"),
    repository: () => load("campaign-repository.server") as typeof import("./edition-18-campaign-repository.server"),
    source: () => load("source.server") as typeof import("./edition-18-source.server"),
  };
}
