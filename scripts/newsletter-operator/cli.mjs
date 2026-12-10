import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";
import { existsSync } from "node:fs";
import { open } from "node:fs/promises";
import { GateError, operate } from "./core.mjs";
import { withSafeGet } from "./http.mjs";
import { FIRST_V3_EDITION, V3_TIMING } from "../../lib/newsletter/capacity-policy.mjs";
import { inspectOperatorQuota } from "./v31-quota.mjs";
import { assertDispatchLock, editionRootMatches, isDispatchPreflightStop, isV31 } from "./v31-contract.mjs";
import { runChildOnce } from "./runner-process.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const [action, ...argv] = process.argv.slice(2);
const flags = new Map();
for (let i = 0; i < argv.length; i += 2) {
  if (!argv[i]?.startsWith("--") || argv[i + 1] === undefined || flags.has(argv[i])) throw new GateError("arguments_invalid");
  flags.set(argv[i], argv[i + 1]);
}
for (const name of flags.keys()) if (!["--edition", "--date", "--worktree", "--approval", "--variant", "--quota-evidence"].includes(name)) throw new GateError("unknown_option");
const edition = Number(flags.get("--edition"));
const date = flags.get("--date");
const suffix = String(edition).padStart(2, "0");
const attached = process.env.USERPROFILE && join(process.env.USERPROFILE, ".codex", "worktrees", `newsletter-edition-${suffix}`, "eventomotor");
const worktree = resolve(flags.get("--worktree") || (attached && existsSync(attached) ? attached :
  join(process.env.USERPROFILE || join(here, "..", "..", "..", ".."), "proyectos", `eventomotor-newsletter-edition-${suffix}`)));
if (!Number.isInteger(edition) || edition < 1 || edition > 99 ||
    !/^20\d\d-\d\d-\d\d$/.test(date || "") ||
    !editionRootMatches(worktree, edition) ||
    !existsSync(join(worktree, "lib", "newsletter", `edition-${edition}-campaign.ts`))) throw new GateError("edition_worktree_invalid");
const branch = spawnSync("git", ["-C", worktree, "branch", "--show-current"], { encoding: "utf8", windowsHide: true });
if (branch.status !== 0 || branch.stdout.trim() !== `codex/newsletter-edition-${String(edition).padStart(2, "0")}`) throw new GateError("edition_branch_invalid");
if (["CI", "VERCEL", "VERCEL_ENV"].some((key) => process.env[key] !== undefined) || process.env.NODE_ENV === "production") throw new GateError("remote_runtime_blocked");
const baseEnv = { ...process.env };
for (const key of ["CI", "VERCEL", "VERCEL_ENV"]) delete baseEnv[key];

function child(script, args, env = {}, { timeout = 30 * 60_000, input } = {}) {
  return runChildOnce("node", ["--conditions=react-server", "--import", "tsx", script, ...args], {
    cwd: worktree, env: { ...baseEnv, ...env }, encoding: "utf8", timeout, input, maxBuffer: 1024 * 1024,
  });
}
let evidence;
async function getEvidence() {
  if (!flags.has("--quota-evidence")) return undefined;
  if (evidence !== undefined) return evidence;
  let file;
  try {
    file = await open(resolve(flags.get("--quota-evidence")), "r");
    const buffer = Buffer.alloc(8193);
    const stat = await file.stat();
    if (!stat.isFile() || stat.size > 8192) throw new Error();
    const { bytesRead } = await file.read(buffer, 0, buffer.length, 0);
    if (bytesRead > 8192) throw new Error();
    evidence = JSON.parse(buffer.subarray(0, bytesRead).toString("utf8"));
    if (!evidence || typeof evidence !== "object" || Array.isArray(evidence)) throw new Error();
    return evidence;
  } catch { throw new GateError("dashboard_evidence_unreadable"); }
  finally { await file?.close(); }
}
async function runV3(action, meta, before) {
  const input = JSON.stringify({ action, edition, date, approval: flags.get("--approval"), meta, before, evidence: await getEvidence() });
  const answer = child(join(here, "v3-entry.cjs"), [], {
    NEWSLETTER_MODE: "live", NEWSLETTER_MAIL_TRANSPORT: "resend", NEWSLETTER_PUBLIC_LAUNCH_ENABLED: "public-newsletter-live",
    [`NEWSLETTER_EDITION_${edition}_CAMPAIGN_ARMED`]: meta.campaignArm,
  }, { input, timeout: action === "send" || action === "dispatch" ? V3_TIMING.hardTimeoutMs : 120_000 });
  let result;
  try { result = JSON.parse(answer); } catch { throw new GateError("v3_runner_result_uncertain_no_retry"); }
  if (action === "dispatch" && isDispatchPreflightStop(result)) return result;
  if (result?.invokedOnce !== true) throw new GateError("v3_runner_result_uncertain_no_retry");
  return result;
}
function bridge(command, ...args) {
  const out = child(join(here, "edition-bridge.cjs"), [String(edition), command, ...args], {},
    edition >= FIRST_V3_EDITION ? { timeout: 60_000 } : undefined);
  try { return JSON.parse(out); } catch { throw new GateError("edition_bridge_output_invalid"); }
}
function parseKeyValue(output) {
  const values = new Map();
  for (const line of output.split(/\r?\n/)) {
    const match = /^([A-Z][A-Z0-9_]*)=(.*)$/.exec(line);
    if (match) values.set(match[1], match[2]);
  }
  return values;
}
const adapter = {
  meta: () => bridge("meta"),
  async quota(meta, count) {
    let quotaEvidence;
    try { quotaEvidence = await getEvidence(); }
    catch { return { status: "blocked", reason: "dashboard_evidence_unreadable" }; }
    return inspectOperatorQuota({ meta, count, evidence: quotaEvidence, env: process.env, budget: () => bridge("budget") });
  },
  gmailProof: () => bridge("proof"),
  reserveTest: (_meta, buffer) => bridge("reserve-test", buffer === null ? "none" : String(buffer)),
  recordTest: (_meta, messageId) => bridge("record-test", messageId),
  approveGmail: (_meta, messageId) => bridge("approve-gmail", messageId),
  preview: () => {
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) throw new GateError("supabase_credential_unavailable");
    return bridge("preview");
  },
  audit: () => {
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) throw new GateError("supabase_credential_unavailable");
    return bridge("audit");
  },
  async verifyAssets(meta) {
    if (!meta.headerOpaque) throw new GateError("header_not_opaque");
    for (const asset of meta.assets) {
      const url = `https://www.eventomotor.com/newsletter/${date}/assets/${encodeURIComponent(asset.file)}`;
      await withSafeGet(url, async (response) => {
        if (response.status !== 200 || response.redirected || response.headers.get("location")) throw new GateError("public_asset_http_invalid");
        const mime = asset.file.endsWith(".png") ? "image/png" : "image/webp";
        if (response.headers.get("content-type")?.split(";")[0].trim() !== mime) throw new GateError("public_asset_mime_invalid");
        const bytes = Buffer.from(await response.arrayBuffer());
        if (bytes.length !== asset.bytes || createHash("sha256").update(bytes).digest("hex") !== asset.sha256) throw new GateError("public_asset_hash_invalid");
      });
    }
  },
  async verifyLinks(meta) {
    for (const value of meta.urls) {
      const url = new URL(value);
      if (url.origin !== "https://www.eventomotor.com" || url.searchParams.get("utm_campaign") !== meta.campaignKey) throw new GateError("content_link_invalid");
      await withSafeGet(url, (response) => {
        if (response.status !== 200) throw new GateError("content_link_http_invalid");
      });
    }
  },
  async test(meta) {
    if (!process.env.NEWSLETTER_RESEND_API_KEY) throw new GateError("resend_credential_unavailable");
    const variant = flags.get("--variant") || "madrid";
    if (isV31(edition, meta.workflowProtocol) && variant !== "madrid") throw new GateError("variant_not_allowed");
    const output = child(join(worktree, "scripts", `send-newsletter-edition-${edition}-test.ts`), [
      "--to", meta.testRecipient, "--variant", variant, "--send",
      "--confirm-to", meta.testRecipient, "--confirm-phrase", meta.testConfirm,
    ], {
      NEWSLETTER_MODE: "test", NEWSLETTER_MAIL_TRANSPORT: "resend",
      NEWSLETTER_TEST_RECIPIENT_ALLOWLIST: meta.testRecipient,
      [`NEWSLETTER_EDITION_${edition}_TEST_SEND_ARMED`]: meta.testArm,
    }, edition >= FIRST_V3_EDITION ? { timeout: 120_000 } : undefined);
    const values = parseKeyValue(output);
    if (values.get("PROVIDER_CALL_COUNT") !== "1" || values.get("PROVIDER_ACCEPTED") !== "YES" ||
        !values.get("PROVIDER_MESSAGE_ID")) throw new GateError("test_result_uncertain_no_retry");
    return { status: "accepted", messageId: values.get("PROVIDER_MESSAGE_ID"), recipient: meta.testRecipient };
  },
  async prepare(meta, before) {
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) throw new GateError("supabase_credential_unavailable");
    if (edition >= FIRST_V3_EDITION) return runV3("prepare", meta, before);
    child(join(worktree, "scripts", `send-newsletter-edition-${edition}.ts`), [
      "--prepare-only", "--confirm-edition", meta.campaignKey, "--confirm-phrase", meta.campaignConfirm,
    ], {
      NEWSLETTER_MODE: "live", NEWSLETTER_MAIL_TRANSPORT: "resend",
      NEWSLETTER_PUBLIC_LAUNCH_ENABLED: "public-newsletter-live",
      [`NEWSLETTER_EDITION_${edition}_CAMPAIGN_ARMED`]: meta.campaignArm,
    });
    return { invokedOnce: true };
  },
  async dispatch(meta, before) {
    if (!isV31(edition, meta.workflowProtocol)) throw new GateError("workflow_protocol_mismatch");
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.NEWSLETTER_RESEND_API_KEY) throw new GateError("production_credential_unavailable");
    assertDispatchLock(meta.campaignKey, process.env);
    return runV3("dispatch", meta, before);
  },
  async send(meta, audit) {
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.NEWSLETTER_RESEND_API_KEY) throw new GateError("production_credential_unavailable");
    if (edition >= FIRST_V3_EDITION) return runV3("send", meta, audit);
    child(join(worktree, "scripts", `send-newsletter-edition-${edition}.ts`), [
      "--send-prepared", "--limit", String(audit.deliveryCount), "--confirm-edition", meta.campaignKey,
      "--confirm-phrase", meta.campaignConfirm, "--confirm-campaign-id", audit.campaignId,
    ], {
      NEWSLETTER_MODE: "live", NEWSLETTER_MAIL_TRANSPORT: "resend",
      NEWSLETTER_PUBLIC_LAUNCH_ENABLED: "public-newsletter-live",
      [`NEWSLETTER_EDITION_${edition}_CAMPAIGN_ARMED`]: meta.campaignArm,
      [`NEWSLETTER_EDITION_${edition}_PREPARED_CAMPAIGN_ID`]: audit.campaignId,
      [`NEWSLETTER_EDITION_${edition}_PREPARED_DELIVERY_COUNT`]: String(audit.deliveryCount),
      [`NEWSLETTER_EDITION_${edition}_PREPARED_NATIONAL_COUNT`]: String(audit.nationalCount),
      [`NEWSLETTER_EDITION_${edition}_PREPARED_MADRID_COUNT`]: String(audit.madridCount),
    });
    return { invokedOnce: true };
  },
};

try {
  const result = await operate(action, adapter, { edition, date, approval: flags.get("--approval") });
  process.stdout.write(JSON.stringify(result, null, 2) + "\n");
} catch (error) {
  process.stderr.write(`NEWSLETTER_OPERATOR_STOP=${error instanceof GateError ? error.code : "unexpected_error"}\n`);
  if (error instanceof GateError && error.audit) {
    process.stderr.write(`READ_ONLY_AUDIT_AFTER_STOP=${JSON.stringify(error.audit)}\n`);
  }
  process.exitCode = 1;
}
