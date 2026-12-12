import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "node:test";
import { newsletterEdition18CampaignIdentity } from "./edition-18-campaign";
import { createEdition18MockSeal } from "./edition-18-test-fixture";

const campaignKey = "agenda_motor_2026_12_03";
const campaignId = "e9e90fb9-271b-4371-9756-d61299157ea1";

async function bridgeFixture() {
  const fixture = createEdition18MockSeal();
  const nativeRequire = createRequire(resolve("scripts/newsletter-operator/edition-bridge.cjs"));
  const localRequire = Object.assign((name: string) => {
    const match = /edition-18-(.+)\.ts$/.exec(name.replaceAll("\\", "/"));
    return match ? fixture.module(match[1]) : nativeRequire(name);
  }, { resolve: nativeRequire.resolve });
  let output = "";
  const isolatedProcess = {
    argv: ["node", "bridge", "18", "meta"], cwd: () => process.cwd(), exitCode: 0,
    stdout: { write: (value: string) => { output += value; } },
    stderr: { write: () => undefined },
    exit: () => { throw new Error("fixture_bridge_exit"); },
  };
  const code = readFileSync("scripts/newsletter-operator/edition-bridge.cjs", "utf8").replace("(async () => {", "return (async () => {");
  const run = new Function("require", "process", code) as (require: typeof localRequire, process: typeof isolatedProcess) => Promise<void>;
  await run(localRequire, isolatedProcess);
  assert.equal(isolatedProcess.exitCode, 0);
  return JSON.parse(output);
}

async function mockOperator() {
  const meta = await bridgeFixture();
  const counts = { preview: 0, assets: 0, links: 0, audit: 0, test: 0, prepare: 0, send: 0 };
  let state: "not_created" | "prepared" | "completed" = "not_created";
  const audit = () => ({ campaignId, campaignStatus: state, audienceFrozenAt: "2026-12-03T10:00:00Z", deliveryCount: 2,
    preparedCount: state === "completed" ? 0 : 2, sendingCount: 0, acceptedCount: state === "completed" ? 2 : 0,
    failedCount: 0, unknownCount: 0, nationalCount: 1, madridCount: 1,
    duplicateSubscriberCount: 0, duplicateEmailCount: 0, invalidVariantCount: 0 });
  const adapter = {
    meta: async () => meta,
    preview: async () => { counts.preview++; return { identity: meta.identity, summary: { campaignId: state === "not_created" ? null : campaignId,
      campaignStatus: state, audienceFrozenAt: state === "not_created" ? null : "2026-12-03T10:00:00Z", eligibleCount: 2,
      preparedCount: state === "prepared" ? 2 : 0, sendingCount: 0, acceptedCount: state === "completed" ? 2 : 0,
      failedCount: 0, unknownCount: 0, retryableCount: 0, nationalCount: 1, madridCount: 1, excludedCount: 0, duplicateCount: 0, invalidCount: 0 } }; },
    audit: async () => { counts.audit++; return audit(); },
    verifyAssets: async () => { counts.assets++; }, verifyLinks: async () => { counts.links++; },
    test: async () => { counts.test++; return { status: "accepted", messageId: "mock-ed18-only" }; },
    prepare: async () => { counts.prepare++; state = "prepared"; return { invokedOnce: true }; },
    send: async () => { counts.send++; state = "completed"; return { invokedOnce: true }; },
  };
  return { meta, adapter, counts, setState: (value: typeof state) => { state = value; } };
}

const core = () => import(pathToFileURL(resolve("scripts/newsletter-operator/core.mjs")).href);

test("Ed18 real bridge export contract resolves exact candidate metadata only in isolated fixture", async () => {
  const meta = await bridgeFixture();
  assert.equal(meta.edition, 18);
  assert.equal(meta.date, "2026-12-03");
  assert.equal(meta.campaignKey, campaignKey);
  assert.equal(meta.testRecipient, "rubensanchezrobotica@gmail.com");
  assert.equal(meta.testConfirm, "SEND-EDITION-18-TEST");
  assert.equal(meta.testArm, "edition18-protected-gmail-test-2026-12-03");
  assert.equal(meta.campaignConfirm, "SEND-AGENDA-MOTOR-2026-12-03");
  assert.equal(meta.assets.length, 8);
  assert.equal(meta.headerOpaque, true);
});

test("Ed18 operator read-only actions work with mocked bridge/repository and no credentials", async () => {
  const { operate } = await core();
  for (const action of ["status", "preview", "audit", "report"]) {
    const mock = await mockOperator();
    if (action === "audit" || action === "report") mock.setState("prepared");
    await operate(action, mock.adapter, { edition: 18, date: "2026-12-03" });
    assert.deepEqual([mock.counts.test, mock.counts.prepare, mock.counts.send], [0, 0, 0]);
  }
});

test("Ed18 operator requires independent exact test/prepare/send approval and one call", async () => {
  const { operate } = await core();
  for (const action of ["test", "prepare", "send"] as const) {
    const mock = await mockOperator();
    if (action === "send") mock.setState("prepared");
    await assert.rejects(() => operate(action, mock.adapter, { edition: 18, date: "2026-12-03", approval: "wrong" }), /authorization_missing/);
    const approval = action === "test" ? `TEST:${campaignKey}` : action === "prepare" ? `PREPARE:${campaignKey}:${mock.meta.identity.contentManifestDigest}` : `SEND:${campaignKey}:${campaignId}:2`;
    await operate(action, mock.adapter, { edition: 18, date: "2026-12-03", approval });
    assert.equal(mock.counts[action], 1);
    if (action === "send") assert.equal(mock.counts.prepare, 0);
  }
});

test("Ed18 completed campaign blocks test, prepare and second send in operator", async () => {
  const { operate } = await core();
  for (const action of ["test", "prepare", "send"]) {
    const mock = await mockOperator(); mock.setState("completed");
    const approval = action === "test" ? `TEST:${campaignKey}` : action === "prepare" ? `PREPARE:${campaignKey}:${mock.meta.identity.contentManifestDigest}` : `SEND:${campaignKey}:${campaignId}:2`;
    await assert.rejects(() => operate(action, mock.adapter, { edition: 18, date: "2026-12-03", approval }), /campaign_not_fresh|campaign_not_prepared/);
    assert.deepEqual([mock.counts.test, mock.counts.prepare, mock.counts.send], [0, 0, 0]);
  }
});

test("Ed18 uncertain operator send audits once without another send", async () => {
  const { operate } = await core(); const mock = await mockOperator(); mock.setState("prepared");
  mock.adapter.send = async () => { mock.counts.send++; throw new Error("simulated uncertainty"); };
  await assert.rejects(() => operate("send", mock.adapter, { edition: 18, date: "2026-12-03", approval: `SEND:${campaignKey}:${campaignId}:2` }), /send_uncertain_no_retry/);
  assert.deepEqual([mock.counts.send, mock.counts.prepare, mock.counts.audit], [1, 0, 2]);
});

test("Ed18 actual unsealed identity blocks all operator actions before any adapter side effect", async () => {
  const { operate } = await core(); let sideEffects = 0;
  const never = async () => { sideEffects++; throw new Error("forbidden side effect"); };
  for (const action of ["status", "preview", "audit", "report", "test", "prepare", "send"]) {
    await assert.rejects(() => operate(action, { meta: async () => newsletterEdition18CampaignIdentity(), preview: never, audit: never, verifyAssets: never, verifyLinks: never, test: never, prepare: never, send: never }, { edition: 18, date: "2026-12-03" }), /edition_not_sealed/);
  }
  assert.equal(sideEffects, 0);
  const result = spawnSync(process.execPath, ["--conditions=react-server", "--import", "tsx", "scripts/newsletter-operator/edition-bridge.cjs", "18", "meta"], {
    cwd: process.cwd(), encoding: "utf8", timeout: 15_000, windowsHide: true,
    env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, NODE_ENV: "test" },
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /edition_bridge_failed_safely/);
});
