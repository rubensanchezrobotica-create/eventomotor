import {test} from 'node:test';
import assert from 'node:assert/strict';
import {executeCloudSlice} from './cloud-slice.mjs';
import {meta,campaignId} from './v3-fixtures.mjs';
const digest=meta.identity.contentManifestDigest,audience='d'.repeat(64),frozenAt='2099-12-03T11:00:00Z';
const id=(n)=>`10000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const jobId=id(1);
function synthetic(total,{loseAt=0,alterAudience=false,sliceWindow=90_000,dbMs=0,providerMs=700}={}) {
  let now=0,accepted=0,unknown=0,failed=0,claimed=null,sequence=0,state='ready',current=null,consumed=false,nextPost=0,last=-Infinity,providerCalls=0;
  const emails=new Set(),keys=new Set();
  const national=total-Math.floor(total/10),madrid=total-national;
  const clock={now:()=>now,sleep:async(ms)=>{now+=ms;}};
  const delay=()=>{now+=dbMs;};
  const repo={
    async requireLease(scope) { if(state!=='leased'||consumed||scope.sliceToken!==current.sliceToken) throw new Error('lease_consumed'); consumed=true; delay(); return current; },
    async auditCloud() { delay(); return {campaignId,campaignStatus:accepted===total?'completed':'sending',audienceFrozenAt:frozenAt,audienceDigest:alterAudience?'e'.repeat(64):audience,deliveryCount:total,acceptedCount:accepted,preparedCount:total-accepted-unknown-failed-(claimed?1:0),sendingCount:claimed?1:0,failedCount:failed,unknownCount:unknown,nationalCount:national,madridCount:madrid,duplicateSubscriberCount:0,duplicateEmailCount:0,invalidVariantCount:0,capacityPolicy:meta.capacityPolicy}; },
    async claimCloud(_,cid,tokenHash) { delay(); assert.equal(cid,campaignId); assert.match(tokenHash,/^[a-f0-9]{64}$/); assert.equal(claimed,null); const n=accepted+1; const deliveryId=id(n+20000); claimed={campaignId,deliveryId,claimId:id(n+40000),subscriberId:id(n+60000),attemptCount:1,idempotencyKey:`newsletter/${campaignId}/${deliveryId}/1`,recipientEmail:`mock${n}@example.test`,contentVariant:n<=national?'national':'madrid'}; return claimed; },
    async acceptedCloud(_,c,r) { delay(); assert.equal(c,claimed); assert.match(r,/^provider-mock-/); accepted++; claimed=null; },
    async failedCloud(){failed++; claimed=null;},async unknownCloud(){unknown++; claimed=null;},
    async checkpointCloud(_,v) { delay(); assert.equal(claimed,null); assert.equal(unknown,0); assert.equal(failed,0); assert.equal(v.acceptedCount,accepted); assert.ok(v.nextPostNotBefore>=last+501); nextPost=v.nextPostNotBefore; state=accepted===total?'completed':'ready'; return {state,acceptedCount:accepted}; },
    async haltCloud(){state='uncertain';},
  };
  const provider={sendEmail(p){ providerCalls++; assert.match(p.to[0],/@example\.test$/); assert.ok(!emails.has(p.to[0])); assert.ok(!keys.has(p.idempotencyKey)); assert.ok(now-last>=501); emails.add(p.to[0]); keys.add(p.idempotencyKey); last=now; now+=providerMs; if(providerCalls===loseAt) throw new Error('fake_accept_then_drop'); return {status:'accepted',providerMessageId:`provider-mock-${providerCalls}`}; }};
  const render=(v,u)=>({html:`<a href="${u}">${v}</a>`,text:`${v} ${u}`});
  const run=()=>{ if(state!=='ready') throw new Error('no_new_slice'); state='leased'; consumed=false; current={jobId,sliceToken:id(++sequence+100),campaignKey:meta.campaignKey,digest,audienceDigest:audience,campaignId, frozenAt,total,national,madrid,baseAccepted:accepted,maxNew:Math.min(20,total-accepted),intervalMs:501,nextPostNotBefore:nextPost,jobDeadline:118*60_000,sliceDeadline:Math.min(now+sliceWindow,118*60_000)}; return executeCloudSlice({jobId,sliceToken:current.sliceToken,meta,repo,provider,clock,render}); };
  return {run,replay:()=>executeCloudSlice({jobId,sliceToken:current.sliceToken,meta,repo,provider,clock,render}),advance(ms){now+=ms;},get status(){return {state,accepted,unknown,providerCalls,sequence,now};}};
}
for(const count of [500,2000]) test(`portable clean slices reconcile ${count} fake deliveries, never duplicate POST`,async()=>{
  const s=synthetic(count);
  while(s.status.state==='ready'){const x=await s.run(); assert.ok(x.processed<=20);}
  assert.equal(s.status.state,'completed'); assert.equal(s.status.accepted,count); assert.equal(s.status.providerCalls,count); assert.ok(s.status.sequence>=Math.ceil(count/20));
  await assert.rejects(s.replay(),/lease_consumed/);
});
test('lost accepted response halts the slice and no next-day replay can issue another POST',async()=>{
  const s=synthetic(500,{loseAt:1}); await assert.rejects(s.run(),/provider_connection_unknown_no_retry/);
  assert.equal(s.status.state,'uncertain'); assert.equal(s.status.providerCalls,1); assert.equal(s.status.unknown,1);
  s.advance(25*60*60_000); await assert.rejects(s.replay(),/lease_consumed/); assert.throws(s.run,/no_new_slice/); assert.equal(s.status.providerCalls,1);
});

test('same total but changed audience halts before claiming any delivery',async()=>{
  const s=synthetic(500,{alterAudience:true}); await assert.rejects(s.run(),/cloud_snapshot_or_claim_mismatch/);
  assert.equal(s.status.providerCalls,0); assert.equal(s.status.state,'uncertain');
});
test('too little remaining slice budget stops before the first claim/POST',async()=>{
  const s=synthetic(500,{sliceWindow:1_000}); await assert.rejects(s.run(),/cloud_slice_no_safe_progress/);
  assert.equal(s.status.providerCalls,0); assert.equal(s.status.state,'uncertain');
});

// Model the actual minute schedule with assumed database/transport latencies. Not a hosted benchmark.
async function scheduledModel(total,options){
  const s=synthetic(total,options),perSlice=[];let skipped=0,nextTick=0;
  while(s.status.state==='ready'&&nextTick<118*60_000-65_000){
    if(s.status.now>nextTick){skipped++;nextTick+=60_000;continue;}
    s.advance(nextTick-s.status.now);
    const result=await s.run();perSlice.push(result.processed);nextTick+=60_000;
  }
  return {status:s.status,perSlice,skipped,finishMs:s.status.now};
}
test('minute-cadence model with assumed 400ms DB and 700ms provider latency handles 500 inside 118 minutes',async()=>{
  const r=await scheduledModel(500,{dbMs:400,providerMs:700});
  assert.equal(r.status.state,'completed');assert.equal(r.status.providerCalls,500);
  assert.ok(r.perSlice.length>=25);assert.ok(r.finishMs<118*60_000-5*60_000);
  assert.ok(r.perSlice.every(n=>n>0&&n<=20));
  console.log('cadence model 500',JSON.stringify({slices:r.perSlice.length,minFullSlice:Math.min(...r.perSlice.slice(0,-1)),skipped:r.skipped,finishMs:r.finishMs}));
});
test('minute-cadence model under slower assumed latency cannot complete 2,000 within the deadline; no capacity claim',async()=>{
  const r=await scheduledModel(2000,{dbMs:400,providerMs:1300});
  assert.notEqual(r.status.state,'completed');assert.ok(r.status.accepted<2000);assert.equal(r.status.accepted,r.status.providerCalls);
  assert.ok(r.finishMs<118*60_000);assert.ok(r.perSlice.every(n=>n>0&&n<=20));
  console.log('cadence model 2000',JSON.stringify({slices:r.perSlice.length,minFullSlice:Math.min(...r.perSlice),skipped:r.skipped,accepted:r.status.accepted,finishMs:r.finishMs}));
});
