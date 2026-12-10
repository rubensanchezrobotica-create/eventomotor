/* eslint-disable @typescript-eslint/no-require-imports -- tsx must resolve edition-local TypeScript from the edition worktree. */
// Executed from the edition worktree with its own tsx/Next module resolution.
const path = require("node:path");
const edition = Number(process.argv[2]);
const command = process.argv[3];
const workflowCommands = new Map([
  ["budget", "budget"], ["proof", "gmailProof"], ["reserve-test", "reserveTest"], ["record-test", "recordTest"], ["approve-gmail", "approveGmail"],
]);
if (!Number.isSafeInteger(edition) || edition < 1 || edition > 99 ||
    !["meta", "preview", "audit"].includes(command) && !workflowCommands.has(command)) process.exit(2);
const root = process.cwd();
const get = (name) => require(path.join(root, "lib", "newsletter", `edition-${edition}-${name}.ts`));
const prefix = `NEWSLETTER_EDITION_${edition}_`;
const json = (value) => process.stdout.write(JSON.stringify(value) + "\n");

(async () => {
  const campaign = get("campaign");
  const { FIRST_V3_EDITION, resolveCapacityPolicy } = await import("../../lib/newsletter/capacity-policy.mjs");
  const { isV31, receiptPattern } = await import("./v31-contract.mjs");
  const policy = resolveCapacityPolicy(edition, campaign[`${prefix}CAPACITY_POLICY`]);
  const workflowProtocol = campaign[`${prefix}WORKFLOW_PROTOCOL`];
  const v31 = isV31(edition, workflowProtocol);
  const identity = campaign[`newsletterEdition${edition}CampaignIdentity`]();
  const content = get("content");
  const source = get("source.server");
  const sealedSource = await source[`loadNewsletterEdition${edition}Source`]();
  content[`validateEdition${edition}SourceIntegrity`](sealedSource);
  if (command === "meta") {
    const test = get("test-send");
    const render = get("render");
    const url = render[`${prefix}CANONICAL_UNSUBSCRIBE_URL`];
    const header = sealedSource.assets["eventomotor-header.png"];
    const channels = (await require(require.resolve("sharp", { paths: [root] }))(header).stats()).channels;
    const headerOpaque = channels.length < 4 || channels[3].min === 255;
    const urls = new Set();
    for (const variant of ["national", "madrid"]) {
      const output = render[`renderEdition${edition}Sendable`](variant, url);
      if (edition >= FIRST_V3_EDITION) {
        const fixture = "https://www.eventomotor.com/newsletter/unsubscribe?token=" + "x".repeat(43);
        const personalized = content[`prepareEdition${edition}Content`](sealedSource, variant, fixture);
        if (typeof url !== "string" || url === fixture || personalized.html !== output.html.replaceAll(url, fixture) ||
            personalized.text !== output.text.replaceAll(url, fixture) ||
            !personalized.html.includes(fixture) || !personalized.text.includes(fixture)) {
          throw new Error("v3_personalized_render_mismatch");
        }
      }
      for (const match of output.html.matchAll(/href="(https:\/\/[^"]+)"/g)) {
        const link = match[1].replaceAll("&amp;", "&");
        if (!link.includes("/newsletter/unsubscribe") && link.includes("utm_")) urls.add(link);
      }
    }
    json({
      edition, date: identity.editionKey.replace("agenda_motor_", "").replaceAll("_", "-"),
      campaignKey: identity.editionKey, subject: identity.subject, identity,
      assets: content[`${prefix}ASSET_MANIFEST`], urls: [...urls],
      testRecipient: test[`${prefix}TEST_RECIPIENT`],
      testConfirm: test[`${prefix}TEST_CONFIRM_PHRASE`],
      testArm: test[`${prefix}TEST_ARMED_VALUE`],
      campaignConfirm: campaign[`${prefix}CAMPAIGN_CONFIRM_PHRASE`],
      campaignArm: campaign[`${prefix}CAMPAIGN_ARMED_VALUE`],
      ...(edition >= FIRST_V3_EDITION ? { capacityPolicy: policy } : {}),
      ...(v31 ? { workflowProtocol } : {}),
      headerOpaque,
    });
  } else if (edition >= FIRST_V3_EDITION) {
    const { createV3Repository } = await import("./v3-repository.mjs");
    const client = require(path.join(root, "lib", "supabase.ts")).createSupabaseServerClient();
    const repo = createV3Repository(client, edition, identity, workflowProtocol);
    if (command === "preview") json({ identity, summary: await repo.preview(), status: "dry_run" });
    else if (command === "audit") json(await repo.audit());
    else if (v31 && workflowCommands.has(command)) {
      if (["reserve-test", "record-test", "approve-gmail"].includes(command) &&
          (process.platform !== "win32" || !process.env.USERPROFILE ||
           !require("node:fs").existsSync(path.join(process.env.USERPROFILE, "AppData", "Local", "EventoMotor",
             "NewsletterOperator", identity.editionKey + ".lock")) ||
           ["CI", "VERCEL", "VERCEL_ENV"].some((key) => process.env[key] !== undefined) ||
           process.env.NODE_ENV === "production")) throw new Error("v31_launcher_lock_or_runtime_invalid");
      if (["record-test", "approve-gmail"].includes(command) && !receiptPattern.test(process.argv[4] ?? "")) throw new Error("v31_receipt_invalid");
      const parameter = command === "reserve-test" ? (process.argv[4] === "none" ? null : Number(process.argv[4])) : process.argv[4];
      json(await repo[workflowCommands.get(command)](parameter));
    }
    else throw new Error("workflow_protocol_mismatch");
  } else if (command === "preview") {
    const server = get("campaign.server");
    const result = await server[`executeNewsletterEdition${edition}Campaign`]({
      request: server[`parseNewsletterEdition${edition}CampaignArguments`]([]),
      environment: server[`newsletterEdition${edition}CampaignEnvironmentFromProcess`](false),
    });
    json({ identity: result.identity, summary: result.summary, status: result.status });
  } else if (command === "audit") {
    const repository = get("campaign-repository.server")[`createConfiguredNewsletterEdition${edition}CampaignRepository`]();
    if (!repository) throw new Error("supabase_connection_unavailable");
    json(await repository.auditFrozenCampaign(identity));
  } else throw new Error("workflow_protocol_mismatch");
})().catch(() => { process.stderr.write("edition_bridge_failed_safely\n"); process.exitCode = 1; });
