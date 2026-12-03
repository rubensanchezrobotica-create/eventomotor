import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { NEWSLETTER_EDITION_18_CAMPAIGN_KEY, NEWSLETTER_EDITION_18_SUBJECT } from "./edition-18-editorial";
import {
  assertEdition18SealReady,
} from "./edition-18-content";

const candidate = JSON.parse(readFileSync("docs/newsletter/ediciones/2026-12-03/operational-identity-candidate.json", "utf8"));
const sql = readFileSync("docs/newsletter/ediciones/2026-12-03/edition-18-rpc-candidate.sql.template", "utf8");

test("Ed18 RPC binds all three operations to the candidate five-argument identity without activating seal", () => {
  const args = /p_edition_key text,\s*p_subject text,\s*p_html_sha256 text,\s*p_text_sha256 text,\s*p_content_manifest_digest text/;
  for (const name of ["preview", "prepare", "audit"]) {
    assert.match(sql, new RegExp(`${name}_newsletter_campaign_edition_18\\(\\s*${args.source}`));
    assert.match(sql, new RegExp(`revoke all on function public\\.${name}_newsletter_campaign_edition_18\\([\\s\\S]*?from public, anon, authenticated`));
    assert.match(sql, new RegExp(`grant execute on function public\\.${name}_newsletter_campaign_edition_18\\([\\s\\S]*?to service_role`));
  }
  assert.throws(assertEdition18SealReady, /edition_not_sealed/);
  assert.match(sql, /ED18_CANDIDATE_NOT_AUTHORIZED_FOR_INSTALLATION/);
  for (const value of [NEWSLETTER_EDITION_18_CAMPAIGN_KEY, NEWSLETTER_EDITION_18_SUBJECT]) {
    assert.equal(sql.split(`is distinct from '${value}'`).length - 1, 3);
  }
  for (const value of [candidate.manifest.renders.national.html, candidate.manifest.renders.national.text, candidate.contentManifestDigest]) {
    assert.equal(sql.split(`is distinct from '${value}'`).length - 1, 3);
  }
  assert.doesNotMatch(sql, /agenda_motor_2026_11_26|newsletter_campaign_edition_17|edition 16|Ed16/);
});

test("Ed18 installation is schema-only and preview/audit are read-only", () => {
  const previewStart = sql.indexOf("create or replace function public.preview_newsletter_campaign_edition_18(");
  const prepareStart = sql.indexOf("create or replace function public.prepare_newsletter_campaign_edition_18(");
  const auditStart = sql.indexOf("create or replace function public.audit_newsletter_campaign_edition_18(");
  const grantsStart = sql.indexOf("revoke all on function public.newsletter_edition_18_content_variant(text)");
  assert.ok(previewStart > 0 && prepareStart > previewStart && auditStart > prepareStart && grantsStart > auditStart);
  const topLevel = sql.replace(/as \$\$[\s\S]*?\$\$;/g, "");
  assert.doesNotMatch(topLevel, /\b(insert\s+into|update\s+public\.|delete\s+from|truncate\s+table|alter\s+table|create\s+table|drop\s+table)\b/i);
  for (const readOnly of [sql.slice(previewStart, prepareStart), sql.slice(auditStart, grantsStart)]) {
    assert.doesNotMatch(readOnly, /\b(insert\s+into|update\s+public\.|delete\s+from|truncate\s+table)\b/i);
    assert.match(readOnly, /security definer\s+set search_path = ''/);
  }
  assert.match(sql, /\bbegin;/);
  assert.match(sql, /\bcommit;\s*$/);
});

test("Ed18 prepare is one-shot, capped, consent-aware and Madrid-only", () => {
  assert.match(sql, /when 'comunidad-de-madrid' then 'madrid'\s+else 'national'/);
  assert.match(sql, /newsletter_edition_18_content_variant\(subscriber\.region_slug\)/);
  assert.match(sql, /newsletter_edition_02_subscriber_is_sendable\(subscriber\.id\)/);
  assert.match(sql, /v_preflight\.eligible_count not between 1 and 500/);
  assert.match(sql, /v_preflight\.duplicate_count <> 0/);
  assert.match(sql, /v_preflight\.invalid_count <> 0/);
  assert.match(sql, /on conflict on constraint newsletter_campaigns_edition_key do nothing/);
  assert.match(sql, /already prepared; second prepare blocked/);
  assert.match(sql, /revoke all on function public\.newsletter_edition_18_content_variant\(text\)\s+from public, anon, authenticated/);
  assert.doesNotMatch(sql, /alter table|create table|drop table/i);
});

test("Ed18 frozen audit detects duplicates and never recalculates live audience", () => {
  const audit = sql.split("create or replace function public.audit_newsletter_campaign_edition_18(")[1]?.split("revoke all on function")[0];
  assert.ok(audit);
  assert.match(audit, /v_campaign\.audience_frozen_at is null/);
  assert.match(audit, /count\(distinct delivery\.subscriber_id\)/);
  assert.match(audit, /count\(distinct subscriber\.email_normalized\)/);
  assert.doesNotMatch(audit, /newsletter_edition_02_subscriber_is_sendable/);
  assert.match(audit, /invalid_variant_count integer/);
});

test("Ed18 candidate freeze validates actual snapshot inside the transaction", () => {
  const freeze = sql.split("create or replace function public.prepare_newsletter_campaign_edition_18(")[1]?.split("-- Snapshot-only audit")[0];
  assert.ok(freeze);
  assert.match(freeze, /select \* into strict v_frozen from public\.audit_newsletter_campaign_edition_18/);
  assert.match(freeze, /v_frozen\.delivery_count <> v_preflight\.eligible_count/);
  assert.match(freeze, /v_frozen\.national_count <> v_preflight\.national_count/);
  assert.match(freeze, /v_frozen\.madrid_count <> v_preflight\.madrid_count/);
  assert.match(freeze, /v_frozen\.duplicate_email_count <> 0/);
  assert.match(freeze, /transaction rolled back/);
});

test("Ed18 reuses consent, unsubscribe, suppression and non-retrying shared claim", () => {
  const base = readFileSync("database/migrations/20260804120000_newsletter_manual_campaign_sender.sql", "utf8");
  const personal = readFileSync("database/migrations/20260810120000_newsletter_edition_02_personalization.sql", "utf8");
  const eligibility = base.split("create or replace function public.newsletter_campaign_subscriber_is_eligible(")[1]?.split("revoke all on function")[0];
  assert.ok(eligibility);
  for (const field of ["confirmed_at", "unsubscribed_at", "bounced_at", "complained_at", "suppressed_at", "weekly_digest_enabled", "newsletter_consent_events", "newsletter_suppressions"]) assert.ok(eligibility.includes(field), field);
  const claim = personal.split("create or replace function public.claim_newsletter_campaign_delivery_v2(")[1]?.split("$$;")[0];
  assert.ok(claim);
  assert.match(claim, /p_allow_retry boolean default false/);
  assert.match(claim, /for update skip locked/);
  assert.match(claim, /newsletter_edition_02_subscriber_is_sendable\(v_delivery\.subscriber_id\)/);
  assert.match(claim, /stale_claim_unknown/);
  assert.match(claim, /v_delivery\.content_variant/);
  assert.doesNotMatch(sql, /create or replace function public\.(claim_|record_)/);
});
