import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { NEWSLETTER_CAPACITY_V3, resolveCapacityPolicy, validV3Date } from "../../lib/newsletter/capacity-policy.mjs";
import { isV31 } from "./v31-contract.mjs";
import { extendV31EditionSql } from "./render-v31-sql.mjs";

const template = new URL("../../docs/newsletter/capacity-v3-rpcs.sql.template", import.meta.url);
const digest = /^[a-f0-9]{64}$/;

/**
 * @param {{edition: number, identity: { editionKey: string, subject: string, htmlSha256: string, textSha256: string, contentManifestDigest: string }, capacityPolicy: { version: string, maxRecipients: number }, workflowProtocol?: "newsletter-v3.1"}} descriptor
 */
export async function renderV3Sql({ edition, identity, capacityPolicy, workflowProtocol }) {
  const capacity = resolveCapacityPolicy(edition, capacityPolicy);
  if (capacity !== NEWSLETTER_CAPACITY_V3 || !/^agenda_motor_20\d\d_\d\d_\d\d$/.test(identity?.editionKey ?? "") ||
      !validV3Date(identity.editionKey.slice("agenda_motor_".length).replaceAll("_", "-")) ||
      typeof identity.subject !== "string" || identity.subject.length < 1 || identity.subject.length > 200 ||
      /[\u0000-\u001f\u007f$\\@]/.test(identity.subject) || identity.subject.startsWith("[PRUEBA]") ||
      ![identity.htmlSha256, identity.textSha256, identity.contentManifestDigest]
        .every((value) => typeof value === "string" && digest.test(value) && value !== "0".repeat(64))) {
    throw new Error("v3_sql_identity_invalid");
  }
  const values = {
    EDITION: edition,
    CAMPAIGN_KEY: identity.editionKey,
    SUBJECT: identity.subject.replaceAll("'", "''"),
    HTML_SHA: identity.htmlSha256,
    TEXT_SHA: identity.textSha256,
    CONTENT_DIGEST: identity.contentManifestDigest,
    MAX_RECIPIENTS: capacity.maxRecipients,
    POLICY_VERSION: capacity.version,
  };
  const sql = (await readFile(template, "utf8")).replace(/@@([A-Z_]+)@@/g, (_, field) => {
    if (!Object.hasOwn(values, field)) throw new Error("unknown_v3_sql_placeholder");
    return String(values[field]);
  });
  if (sql.includes("@@")) throw new Error("unbound_v3_sql_placeholder");
  return isV31(edition, workflowProtocol) ? extendV31EditionSql(sql, edition, identity.editionKey, identity.contentManifestDigest) : sql;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv.length !== 3) throw new Error();
    const parsed = JSON.parse(await readFile(process.argv[2], "utf8"));
    process.stdout.write(await renderV3Sql(parsed));
  } catch {
    process.stderr.write("Unable to render a sealed V3 SQL review artifact. No SQL executed.\n");
    process.exitCode = 1;
  }
}
