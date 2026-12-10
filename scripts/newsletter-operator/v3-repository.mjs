import { V3_TIMING } from "../../lib/newsletter/capacity-policy.mjs";
import { isV31 } from "./v31-contract.mjs";

const one = (rows) => {
  if (rows.length !== 1) throw new Error("v3_rpc_expected_one_row");
  return rows[0];
};
const camelCase = (row) => Object.fromEntries(Object.entries(row)
  .map(([key, value]) => [key.replace(/_([a-z])/g, (_, c) => c.toUpperCase()), value]));
const withPolicy = (row) => {
  const { capacity_policy_version, max_recipients, ...fields } = row;
  return { ...camelCase(fields), capacityPolicy: { version: capacity_policy_version, maxRecipients: max_recipients } };
};

export function createV3Repository(client, edition, identity, workflowProtocol) {
  if (!client || !Number.isInteger(edition) || edition < 19 || edition > 99) throw new Error("v3_repository_unavailable");
  const v31 = isV31(edition, workflowProtocol);
  const args = {
    p_edition_key: identity.editionKey, p_subject: identity.subject,
    p_html_sha256: identity.htmlSha256, p_text_sha256: identity.textSha256,
    p_content_manifest_digest: identity.contentManifestDigest,
  };
  async function rpc(name, payload) {
    const result = await client.rpc(name, payload).retry(false).abortSignal(AbortSignal.timeout(V3_TIMING.rpcTimeoutMs));
    if (result?.error || !Array.isArray(result?.data)) throw new Error("v3_rpc_failed_or_uncertain_no_retry");
    return result.data;
  }
  const read = async (operation, payload = args) =>
    withPolicy(one(await rpc(`${operation}_newsletter_campaign_edition_${edition}`, payload)));
  async function journal(operation, messageId = null, budgetBuffer = null) {
    if (!v31) throw new Error("v31_journal_unavailable");
    const result = one(await rpc("newsletter_operator_v31", {
      p_op: operation, p_edition_key: identity.editionKey, p_digest: identity.contentManifestDigest,
      p_message_id: messageId, p_budget_buffer: budgetBuffer,
    }));
    if (result.outcome !== "ok") throw new Error("v31_journal_uncertain_no_retry");
    return camelCase(result);
  }
  const record = async (status, claim, occurredAt, result) => {
    const outcome = one(await rpc(`record_newsletter_campaign_delivery_${status}`, {
      p_delivery_id: claim.deliveryId, p_claim_id: claim.claimId, p_occurred_at: occurredAt,
      ...result,
    }));
    if (outcome.outcome !== "recorded") throw new Error("v3_delivery_persistence_uncertain");
  };
  return {
    preview: () => read("preview"),
    prepare: (before) => read("prepare", {
      ...args, p_expected_eligible: before.eligibleCount,
      p_expected_national: before.nationalCount, p_expected_madrid: before.madridCount,
      ...(v31 ? { p_expected_audience_digest: before.audienceDigest } : {}),
    }),
    audit: () => read("audit"),
    startSend: (snapshot, budgetBuffer = null) => read("start_send", {
      ...args, p_campaign_id: snapshot.campaignId, p_delivery_count: snapshot.deliveryCount,
      p_national_count: snapshot.nationalCount, p_madrid_count: snapshot.madridCount,
      ...(v31 ? { p_audience_digest: snapshot.audienceDigest, p_budget_buffer: budgetBuffer } : {}),
    }),
    async claim(campaignId, tokenHash) {
      const rows = await rpc(v31 ? `claim_newsletter_campaign_delivery_edition_${edition}` : "claim_newsletter_campaign_delivery_v2", {
        p_campaign_id: campaignId, p_token_hash: tokenHash, ...(!v31 ? { p_allow_retry: false } : {}),
      });
      return rows.length === 0 ? null : camelCase(one(rows));
    },
    accepted: (claim, timestamp, id) => record("accepted", claim, timestamp, { p_provider_message_id: id }),
    failed: (claim, timestamp, code) => record("failed", claim, timestamp, { p_error_code: code, p_retryable: false }),
    unknown: (claim, timestamp, code) => record("unknown", claim, timestamp, { p_error_code: code }),
    ...(v31 ? {
      budget: async () => (await journal("budget")).counted,
      gmailProof: () => journal("proof"),
      reserveTest: (budgetBuffer) => journal("reserve-test", null, budgetBuffer),
      recordTest: (id) => journal("record-test", id),
      approveGmail: (id) => journal("approve-gmail", id),
    } : {}),
  };
}
