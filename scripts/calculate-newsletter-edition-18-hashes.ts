import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { calculateNewsletterEdition18Candidate, NEWSLETTER_EDITION_18_CANDIDATE_DIRECTORY } from "../lib/newsletter/edition-18-candidate";

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length === 1 && args[0] !== "--write-candidates")) throw new Error("invalid_candidate_arguments");
  const { outputs, ...candidate } = await calculateNewsletterEdition18Candidate();
  if (args[0] === "--write-candidates") {
    const root = resolve(NEWSLETTER_EDITION_18_CANDIDATE_DIRECTORY);
    for (const variant of ["national", "madrid"] as const) {
      await writeFile(resolve(root, `operational-${variant}-candidate.html`), outputs[variant].html, "utf8");
      await writeFile(resolve(root, `operational-${variant}-candidate.txt`), outputs[variant].text, "utf8");
    }
    await writeFile(resolve(root, "operational-identity-candidate.json"), JSON.stringify(candidate, null, 2) + "\n", "utf8");
  }
  console.log(JSON.stringify(candidate, null, 2));
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Edition 18 candidate calculation failed safely");
  process.exitCode = 1;
});
