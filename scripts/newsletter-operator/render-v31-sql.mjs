import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const guard = new URL("../../docs/newsletter/capacity-v31-guard.sql.template", import.meta.url);
const replace = (input, marker, value, count = 1) => {
  if (input.split(marker).length - 1 !== count) throw new Error("v31_sql_base_shape_changed");
  return input.replaceAll(marker, () => value);
};

export async function renderV31GuardSql() {
  return replace((await readFile(guard, "utf8")).replace(/\r\n/g, "\n"),
    "do $$ begin raise exception 'V31_GUARD_CANDIDATE_NOT_FOR_INSTALL'; end; $$;\n", "");
}

// Extend only opt-in editions. Keep the existing V3 template and previously
// installed function signatures byte-for-byte unchanged for historical renders.
export function extendV31EditionSql(sql, edition, campaignKey, digest) {
  const member = (id, email, variant) => `pg_catalog.jsonb_build_array(${id},${email},${variant})::text`;
  const orderedHash = (item, id) => `pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(
    coalesce(pg_catalog.string_agg(${item}, E'\\n' order by ${id}), ''), 'UTF8')), 'hex')`;
  const frozen = orderedHash(member("delivery.subscriber_id", "subscriber.email_normalized", "delivery.content_variant"), "delivery.subscriber_id");
  const live = orderedHash(member("s.id", "s.email_normalized", `public.newsletter_edition_${edition}_content_variant(s.region_slug)`), "s.id");
  const scope = "  max_recipients integer\n)";
  let out = replace(sql.replace(/\r\n/g, "\n"), scope, "  max_recipients integer,\n  audience_digest text\n)", 4);
  const returns = "2000::integer\n  from public.newsletter_campaign_deliveries as delivery";
  const chunks = out.split(returns);
  if (chunks.length !== 3) throw new Error("v31_sql_base_shape_changed");
  out = chunks[0] + `2000::integer,
    case when v_campaign.id is null then (
      select ${live} from public.newsletter_subscribers s
      where public.newsletter_edition_02_subscriber_is_sendable(s.id)
    ) else ${frozen} end
  from public.newsletter_campaign_deliveries as delivery
  left join public.newsletter_subscribers as subscriber on subscriber.id = delivery.subscriber_id` +
    chunks[1] + `2000::integer,
    ${frozen}
  from public.newsletter_campaign_deliveries as delivery` + chunks[2];
  out = replace(out, "  p_expected_madrid integer\n)", "  p_expected_madrid integer,\n  p_expected_audience_digest text\n)");
  out = replace(out, "  p_madrid_count integer\n)", "  p_madrid_count integer,\n  p_audience_digest text,\n  p_budget_buffer integer\n)");
  out = replace(out, "  text, text, text, text, text, integer, integer, integer\n)",
    "  text, text, text, text, text, integer, integer, integer, text\n)", 3);
  out = replace(out, "  text, text, text, text, text, uuid, integer, integer, integer\n)",
    "  text, text, text, text, text, uuid, integer, integer, integer, text, integer\n)", 2);
  out = replace(out, "    or v_preflight.madrid_count is distinct from p_expected_madrid",
    `    or v_preflight.madrid_count is distinct from p_expected_madrid
    or p_expected_audience_digest is null
    or v_preflight.audience_digest is distinct from p_expected_audience_digest
    or not exists (select 1 from newsletter_operator_private.workflow w
      where w.edition_key=p_edition_key and w.digest=p_content_manifest_digest and w.gmail_approved_at is not null)`);
  out = replace(out, "    or v_frozen.madrid_count <> v_preflight.madrid_count",
    "    or v_frozen.madrid_count <> v_preflight.madrid_count\n    or v_frozen.audience_digest is distinct from p_expected_audience_digest");
  out = replace(out, "  if not found then raise exception 'newsletter V3 snapshot missing'; end if;",
    `  if not found then raise exception 'newsletter V3 snapshot missing'; end if;
  -- Keep the approved email projection stable through the reservation transaction.
  perform s.id from public.newsletter_campaign_deliveries d join public.newsletter_subscribers s on s.id=d.subscriber_id
  where d.campaign_id=p_campaign_id order by s.id for share of s;`);
  out = replace(out, "    or v_audit.madrid_count is distinct from p_madrid_count",
    "    or v_audit.madrid_count is distinct from p_madrid_count\n    or p_audience_digest is null\n    or v_audit.audience_digest is distinct from p_audience_digest");
  out = replace(out, "  update public.newsletter_campaigns as campaign\n  set status = 'sending'",
    `  perform newsletter_operator_private.reserve_send(p_edition_key,p_content_manifest_digest,p_campaign_id,p_delivery_count,p_budget_buffer);
  update public.newsletter_campaigns as campaign
  set status = 'sending'`);
  return replace(out, "commit;", `
-- Use the same V3 claim, with one additional check against the address and
-- projection approved at start. Any discrepancy rolls the claim back.
create function public.claim_newsletter_campaign_delivery_edition_${edition}(p_campaign_id uuid, p_token_hash text)
returns table (delivery_id uuid,campaign_id uuid,subscriber_id uuid,recipient_email text,
               claim_id uuid,attempt_count integer,idempotency_key text,content_variant text)
language plpgsql security definer set search_path = ''
as $$
declare
  c record;
  v_addresses jsonb;
begin
  select w.claim_addresses into strict v_addresses
  from newsletter_operator_private.workflow w join public.newsletter_campaigns cs on cs.edition_key=w.edition_key
  where cs.id=p_campaign_id and cs.status='sending' and cs.edition_key='${campaignKey}'
    and cs.content_manifest_digest='${digest}' and w.digest=cs.content_manifest_digest and w.reserved_at is not null;
  if v_addresses is null then raise exception 'V3.1 immutable delivery reservation missing'; end if;
  select * into c from public.claim_newsletter_campaign_delivery_v2(p_campaign_id,p_token_hash,false);
  if not found then return; end if;
  if (v_addresses->>c.delivery_id::text) is distinct from pg_catalog.encode(pg_catalog.sha256(
    pg_catalog.convert_to(${member("c.subscriber_id", "c.recipient_email", "c.content_variant")},'UTF8')),'hex') then
    raise exception 'V3.1 approved recipient changed; no retry';
  end if;
  return query select c.delivery_id,c.campaign_id,c.subscriber_id,c.recipient_email,
    c.claim_id,c.attempt_count,c.idempotency_key,c.content_variant;
end;
$$;
revoke all on function public.claim_newsletter_campaign_delivery_edition_${edition}(uuid,text) from public, anon, authenticated;
grant execute on function public.claim_newsletter_campaign_delivery_edition_${edition}(uuid,text) to service_role;

commit;`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv.length !== 3 || process.argv[2] !== "guard-review") throw new Error();
    process.stdout.write(await renderV31GuardSql());
  } catch {
    process.stderr.write("Unable to render the V3.1 journal review artifact. No SQL executed.\n");
    process.exitCode = 1;
  }
}
