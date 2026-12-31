// Candidate portable worker kernel. No network client, secrets, scheduler or production entrypoint.
// A future cloud-only DB adapter must atomically fence each method by the active job/slice token.
// Never call the Windows CLI or strip any of its remote-runtime gates.
import { createHash, randomBytes } from 'node:crypto';
import { validateAudit } from './core.mjs';
import { V3_TIMING } from '../../lib/newsletter/capacity-policy.mjs';

const FROM='La Agenda Motor · EventoMotor <agenda@news.eventomotor.com>';
const REPLY='info@eventomotor.com';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const hash=/^[a-f0-9]{64}$/;
const validEmail=/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;
const sha=(v)=>createHash('sha256').update(v,'utf8').digest('hex');
const validCount=(v)=>Number.isInteger(v)&&v>=0&&v<=2000;
const stop=(v)=>{throw new Error(v);};

/**
 * Run only NEW work assigned by a durable slice lease. This is not a PREPARE/SEND retry.
 * `requireLease`, `claimCloud`, `record*Cloud`, `checkpointCloud`, `haltCloud` must be
 * implemented in the new DB adapter and fenced server-side; this kernel has no production adapter.
 * The future entrypoint must verify sealed content, quota, sender config and the immutable job before calling.
 */
export async function executeCloudSlice({ jobId,sliceToken,meta,repo,provider,render,clock,
  newToken=()=>randomBytes(32).toString('base64url') }) {
  if(!uuid.test(jobId??'')||!uuid.test(sliceToken??'')||typeof clock?.now!=='function'||typeof clock?.sleep!=='function'||
    typeof provider?.sendEmail!=='function'||typeof render!=='function'||
    !['requireLease','auditCloud','claimCloud','acceptedCloud','failedCloud','unknownCloud','checkpointCloud','haltCloud'].every(k=>typeof repo?.[k]==='function')) stop('cloud_adapter_not_ready');
  const scope={jobId,sliceToken};
  const lease=await repo.requireLease(scope); // must consume an invocation claim, no re-entry
  if(!lease||lease.jobId!==jobId||lease.sliceToken!==sliceToken||lease.campaignKey!==meta?.campaignKey||
    lease.digest!==meta?.identity?.contentManifestDigest||!hash.test(lease.digest??'')||!hash.test(lease.audienceDigest??'')||!uuid.test(lease.campaignId??'')||
    !Number.isInteger(lease.maxNew)||lease.maxNew<1||lease.maxNew>20||!validCount(lease.total)||lease.total<1||
    !validCount(lease.national)||!validCount(lease.madrid)||lease.national+lease.madrid!==lease.total||
    !validCount(lease.baseAccepted)||lease.baseAccepted>=lease.total||lease.baseAccepted+lease.maxNew>lease.total||
    !Number.isSafeInteger(lease.intervalMs)||lease.intervalMs<V3_TIMING.minimumSendIntervalMs||
    !Number.isFinite(lease.nextPostNotBefore)||!Number.isFinite(lease.jobDeadline)||!Number.isFinite(lease.sliceDeadline)||
    lease.sliceDeadline>lease.jobDeadline||lease.sliceDeadline-clock.now()>90_000||lease.sliceDeadline<=clock.now()) stop('cloud_lease_invalid');
  let done=0,nextPost=lease.nextPostNotBefore;
  const validate=async()=>{
    const a=validateAudit(await repo.auditCloud(scope),meta);
    if(a.campaignId!==lease.campaignId||a.audienceFrozenAt!==lease.frozenAt||a.audienceDigest!==lease.audienceDigest||
      a.deliveryCount!==lease.total||a.nationalCount!==lease.national||a.madridCount!==lease.madrid||
      a.acceptedCount!==lease.baseAccepted+done||a.preparedCount!==lease.total-a.acceptedCount||a.sendingCount||a.failedCount||a.unknownCount||
      a.campaignStatus!==(a.acceptedCount===lease.total?'completed':'sending')) stop('cloud_snapshot_or_claim_mismatch');
    return a;
  };
  try {
    await validate();
    while(done<lease.maxNew) {
      const wait=Math.max(0,nextPost-clock.now());
      // Stop only BEFORE claiming the next recipient when we can no longer guarantee the full reserve.
      if(clock.now()+wait+V3_TIMING.deliveryReserveMs+V3_TIMING.finalAuditReserveMs>lease.sliceDeadline) break;
      if(wait) await clock.sleep(wait);
      if(clock.now()+V3_TIMING.deliveryReserveMs+V3_TIMING.finalAuditReserveMs>lease.sliceDeadline) break;
      const token=newToken();
      if(!/^[\w-]{43}$/.test(token)) stop('cloud_token_invalid');
      const claim=await repo.claimCloud(scope,lease.campaignId,sha(token));
      if(!claim||claim.campaignId!==lease.campaignId||claim.attemptCount!==1||
        ![claim.deliveryId,claim.claimId,claim.subscriberId].every(v=>uuid.test(v??''))||
        claim.idempotencyKey!==`newsletter/${lease.campaignId}/${claim.deliveryId}/1`||!['national','madrid'].includes(claim.contentVariant)||
        typeof claim.recipientEmail!=='string'||claim.recipientEmail.length>254||claim.recipientEmail!==claim.recipientEmail.toLowerCase()||!validEmail.test(claim.recipientEmail)) stop('cloud_claim_invalid');
      const unsubscribe=`https://www.eventomotor.com/newsletter/unsubscribe?token=${token}`;
      const message=render(claim.contentVariant,unsubscribe);
      if(!message?.html?.includes(unsubscribe)||!message?.text?.includes(unsubscribe)) stop('cloud_render_invalid');
      if(clock.now()+V3_TIMING.providerTimeoutMs+V3_TIMING.rpcTimeoutMs+V3_TIMING.finalAuditReserveMs>lease.sliceDeadline) stop('cloud_budget_after_claim_no_retry');
      // Persist next permitted POST across slices. The DB adapter must enforce it at checkpoint/next lease.
      nextPost=clock.now()+lease.intervalMs;
      let response;
      try { response=await provider.sendEmail({from:FROM,replyTo:REPLY,to:[claim.recipientEmail],subject:meta.subject,html:message.html,text:message.text,idempotencyKey:claim.idempotencyKey}); }
      catch { await repo.unknownCloud(scope,claim,'provider_connection_unknown_no_retry'); stop('provider_connection_unknown_no_retry'); }
      if(response?.status==='accepted'&&/^[A-Za-z0-9_:.\-]{1,200}$/.test(response.providerMessageId??'')) {
        try { await repo.acceptedCloud(scope,claim,response.providerMessageId); }
        catch { stop('accepted_persistence_unknown_no_retry'); }
      } else if(response?.status==='provider_error'&&Number.isInteger(response.httpStatus)&&response.httpStatus>=400&&response.httpStatus<500&&![408,409].includes(response.httpStatus)) {
        await repo.failedCloud(scope,claim,`provider_http_${response.httpStatus}`); stop('provider_rejected_no_retry');
      } else { await repo.unknownCloud(scope,claim,'provider_result_unknown_no_retry'); stop('provider_result_unknown_no_retry'); }
      done++;
    }
    if(done===0) stop('cloud_slice_no_safe_progress');
    const a=await validate();
    // Server re-audits, verifies token, monotonic accepted count, no orphaned claim,
    // and advances exactly once. No new slice is possible unless this succeeds.
    const result=await repo.checkpointCloud(scope,{acceptedCount:a.acceptedCount,nextPostNotBefore:nextPost});
    if(result?.acceptedCount!==a.acceptedCount||result?.state!==(a.acceptedCount===lease.total?'completed':'ready')) stop('cloud_checkpoint_unknown_no_retry');
    return {state:result.state,acceptedCount:result.acceptedCount,processed:done};
  } catch(error) {
    // Best-effort terminal signal only. If it fails, the consumed lease remains blocked.
    try { await repo.haltCloud(scope); } catch { /* audit-only; never unlock */ }
    throw error;
  }
}
