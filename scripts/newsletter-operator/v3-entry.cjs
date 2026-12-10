/* eslint-disable @typescript-eslint/no-require-imports -- load the sealed edition's own TypeScript via the existing tsx loader. */
// Runs in the canonical edition worktree; the launcher owns its lock.
const { join } = require("node:path");
const { existsSync } = require("node:fs");
const { spawnSync } = require("node:child_process");

async function main() {
  const { FIRST_V3_EDITION, resolveCapacityPolicy, V3_TIMING } = await import("../../lib/newsletter/capacity-policy.mjs");
  const { inspectOperatorQuota } = await import("./v31-quota.mjs");
  const { assertDispatchLock, editionRootMatches, isV31 } = await import("./v31-contract.mjs");
  const { createV3Repository } = await import("./v3-repository.mjs");
  const { executeV3Campaign, parseV3Invocation } = await import("./v3-engine.mjs");
  if (["CI", "VERCEL", "VERCEL_ENV"].some((key) => process.env[key] !== undefined) ||
      process.env.NODE_ENV === "production") throw new Error("remote_runtime_blocked");
  let raw = "";
  for await (const chunk of process.stdin) {
    raw += chunk.toString("utf8");
    if (Buffer.byteLength(raw, "utf8") > 32_768) throw new Error("v3_invocation_input_invalid");
  }
  const input = parseV3Invocation(raw);
  const n = input.edition;
  const root = process.cwd();
  if (!Number.isInteger(n) || n < FIRST_V3_EDITION || n > 99 || !editionRootMatches(root, n) ||
      typeof input.date !== "string" || !/^20\d{2}-\d{2}-\d{2}$/.test(input.date) ||
      !["prepare", "send", "dispatch"].includes(input.action)) throw new Error("edition_invocation_invalid");
  const key = `agenda_motor_${input.date.replaceAll("-", "_")}`;
  const branch = spawnSync("git", ["branch", "--show-current"], { encoding: "utf8", windowsHide: true, timeout: 10_000 });
  if (branch.status !== 0 || branch.stdout.trim() !== `codex/newsletter-edition-${n}` ||
      process.platform !== "win32" || !process.env.USERPROFILE ||
      !existsSync(join(process.env.USERPROFILE, "AppData", "Local", "EventoMotor", "NewsletterOperator", key + ".lock"))) {
    throw new Error("v3_edition_or_launcher_lock_invalid");
  }
  const get = (name) => require(join(root, "lib", "newsletter", `edition-${n}-${name}.ts`));
  const campaign = get("campaign");
  const prefix = `NEWSLETTER_EDITION_${n}_`;
  const policy = resolveCapacityPolicy(n, campaign[`${prefix}CAPACITY_POLICY`]);
  const workflowProtocol = campaign[`${prefix}WORKFLOW_PROTOCOL`];
  const v31 = isV31(n, workflowProtocol);
  if (input.action === "dispatch") {
    if (!v31) throw new Error("workflow_protocol_mismatch");
    assertDispatchLock(key, process.env);
  }
  const identity = campaign[`newsletterEdition${n}CampaignIdentity`]();
  const content = get("content");
  const source = await get("source.server")[`loadNewsletterEdition${n}Source`]();
  content[`validateEdition${n}SourceIntegrity`](source);
  // The trusted parent obtains and validates bridge metadata. Bind its request
  // again to the edition's real code and seal rather than trusting stdin values.
  const supplied = input.meta ?? {};
  const meta = { ...supplied, edition: n, date: input.date,
    capacityPolicy: policy, workflowProtocol, identity, campaignKey: identity.editionKey, subject: identity.subject,
    campaignArm: campaign[`${prefix}CAMPAIGN_ARMED_VALUE`] };
  if (key !== identity.editionKey || workflowProtocol !== supplied.workflowProtocol ||
      !["editionKey", "subject", "htmlSha256", "textSha256", "contentManifestDigest"].every((field) => identity[field] === supplied.identity?.[field])) {
    throw new Error("v3_invocation_identity_mismatch");
  }
  const client = require(join(root, "lib", "supabase.ts")).createSupabaseServerClient();
  const repo = createV3Repository(client, n, identity, workflowProtocol);
  if (!process.env.NEWSLETTER_RESEND_API_KEY) throw new Error("resend_credential_unavailable");
  const providerFactory = () => {
    const { FetchNewsletterResendClient } = require(join(root, "lib", "newsletter", "resend-client.server.ts"));
    return new FetchNewsletterResendClient({
      apiKey: process.env.NEWSLETTER_RESEND_API_KEY, timeoutMs: V3_TIMING.providerTimeoutMs, closeResponseOnExit: true,
    });
  };
  // Construction is local. For dispatch, confirm the sender and renderer
  // can be loaded before touching the snapshot.
  const render = content[`prepareEdition${n}Content`];
  if (input.action === "dispatch" && typeof render !== "function") throw new Error("send_dependencies_unavailable");
  let provider = input.action === "dispatch" ? providerFactory() : undefined;
  const result = await executeV3Campaign({ input, meta, repo, env: process.env,
    quota: (count) => inspectOperatorQuota({ meta, count, evidence: input.evidence, budget: repo.budget, env: process.env }),
    provider: input.action === "send" || input.action === "dispatch" ?
      { sendEmail(payload) { provider ??= providerFactory(); return provider.sendEmail(payload); } } : undefined,
    render: (variant, unsubscribe) => render(source, variant, unsubscribe),
  });
  process.stdout.write(JSON.stringify(result) + "\n");
}

main().catch(() => { process.stderr.write("v3_runner_stopped_no_retry\n"); process.exitCode = 1; });
