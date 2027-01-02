import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {verifyCloudContent,createCloudHandler,assessCloudCadence} from './cloud-worker.mjs';
import {createCloudResend} from './cloud-resend.mjs';
import {summary} from './v3-fixtures.mjs';
import {dispatchAuthorization} from './v31-contract.mjs';
const h=x=>createHash('sha256').update(x).digest('hex');
const key='agenda_motor_2099_12_10',root='https://www.eventomotor.com',date='2099-12-10',subject='Fixture not a real edition';
const placeholder=`${root}/newsletter/unsubscribe?token=cloud-canonical-preview-only-not-a-real-token`;
const url=`${root}/calendario?utm_campaign=${key}`,assets=[{file:'eventomotor-header.png',width:1240,height:200},{file:'eventomotor-logo.png',width:520,height:56}].map(a=>({...a,bytes:Buffer.byteLength(a.file),sha256:h(a.file)}));
const variants=Object.fromEntries(['national','madrid'].map(v=>[v,{html:`<html><img src="${root}/newsletter/${date}/assets/${assets[0].file}"><img src="${root}/newsletter/${date}/assets/${assets[1].file}"><a href="${url}">${v}</a><a href="${placeholder}">Baja</a></html>`,text:`${v} Baja: ${placeholder}`} ]));
const manifest=JSON.stringify({editionKey:key,subject,workflowProtocol:'newsletter-v3.1',deliveryRuntime:'newsletter-cloud-v3.2',headerOpaque:true,canonicalUnsubscribe:placeholder,
  capacityPolicy:{version:'newsletter-v3',maxRecipients:2000},variantMap:{default:'national','comunidad-de-madrid':'madrid'},assets,links:{national:[url],madrid:[url]},renders:Object.fromEntries(Object.entries(variants).map(([v,c])=>[v,{html:h(c.html),text:h(c.text)}]))});
const content={campaignKey:key,edition:22,digest:h(manifest),sourceCommit:'f'.repeat(40),manifest,variants,canonicalUnsubscribe:placeholder};
const meta=verifyCloudContent(content).meta;
const jobId='10000000-0000-4000-8000-000000000001',token='10000000-0000-4000-8000-000000000002',nonce='n'.repeat(43),wakeKey='w'.repeat(43);
const env={NEWSLETTER_CLOUD_WAKE_KEY:wakeKey,NEWSLETTER_RESEND_API_KEY:'fake-key-only-mock-no-real-provider',NEWSLETTER_V31_POLICY:JSON.stringify({schema:'resend-v31-pro-guard-v1',overageDisabled:true,providerMonthlyIncluded:50000,internalMonthlyMax:12000,sendsPerSecondMax:2,teamRatePerSecond:10,legacyTestAllowance:0,approvedAt:'2099-12-01T10:00:00Z'})};
const cadenceFixture={schema:'newsletter-cloud-cadence-v1',workerBuild:'a'.repeat(40),stageRunId:'fake-stage-fixture',measuredAt:new Date().toISOString(),testedRecipients:500,minFullSliceRecipients:17,maxWakeGapMs:60000};
Object.assign(env,{NEWSLETTER_CLOUD_WORKER_BUILD:cadenceFixture.workerBuild,NEWSLETTER_CLOUD_CADENCE_POLICY:JSON.stringify(cadenceFixture)});
const pre={...summary(500),audienceDigest:'a'.repeat(64)};
function make({phase='test',newAudience=false,lose=false,cadence=env.NEWSLETTER_CLOUD_CADENCE_POLICY}={}){
  const calls={wake:0,provider:0,reserve:0,accept:0,start:0,halt:0};let consumed=false;
  const adapter={async takeWake(){calls.wake++;if(consumed)return null;consumed=true;return {phase,job_id:jobId,claim_token:token,campaign_key:key,digest:content.digest,source_commit:content.sourceCommit,approval:phase==='test'?`TEST:${key}:${content.digest}`:dispatchAuthorization(meta,pre)};},
    async content(){return content;},async preview(){return {identity:meta.identity,summary:{...pre,audienceDigest:newAudience?'b'.repeat(64):pre.audienceDigest}};},async budget(){return 1;},
    async testReserve(){calls.reserve++;},async testAccept(){calls.accept++;},async start(){calls.start++;},async haltJob(){calls.halt++;}};
  const provider={sendEmail(payload){calls.provider++;assert.equal(payload.to.length,1);assert.equal(payload.subject,`[PRUEBA] ${subject}`);assert.ok(!payload.html.includes(placeholder));assert.equal(payload.to[0],'rubensanchezrobotica@gmail.com');if(lose)throw Error('fake loss');return {status:'accepted',providerMessageId:'fake-receipt'};}};
  const fetchImpl=async(u)=>{if(u==='https://api.resend.com/usage')return Response.json({name:'restricted_api_key'},{status:401});
    const a=assets.find(a=>u.endsWith(a.file));if(a)return new Response(a.file,{headers:{'content-type':'image/png'}});assert.equal(u,url);return new Response('fixture');};
  const handler=createCloudHandler({adapter,provider,env:{...env,NEWSLETTER_CLOUD_CADENCE_POLICY:cadence},fetchImpl});
  return {calls,post:(k=wakeKey,b={jobId,nonce})=>handler(new Request('https://worker.example.test',{method:'POST',headers:{'x-newsletter-wake':k},body:JSON.stringify(b)}))};
}
test('sealed both variants and approved exact links; cannot substitute HTML or manifest',()=>{
  assert.equal(verifyCloudContent(content).meta.subject,subject);
  assert.throws(()=>verifyCloudContent({...content,variants:{...variants,madrid:{...variants.madrid,html:'modified'}}}),/cloud_seal_invalid/);
  assert.throws(()=>verifyCloudContent({...content,manifest:manifest.replace(subject,'changed')}),/cloud_seal_invalid/);
});
test('private wake auth, immutable Gmail test once, duplicate wake no POST',async()=>{
  const f=make();assert.equal((await f.post('bad')).status,403);assert.equal(f.calls.wake,0);
  assert.equal((await f.post(wakeKey,{jobId,nonce,to:'rogue@example.test'})).status,400);assert.equal(f.calls.wake,0);
  const r=await f.post();assert.equal(r.status,200);assert.deepEqual(await r.json(),{state:'test_accepted'});
  assert.deepEqual(f.calls,{wake:1,provider:1,reserve:1,accept:1,start:0,halt:0});
  assert.equal((await f.post()).status,204);assert.equal(f.calls.provider,1);
});
test('lost test response blocks subsequent wake; no resend after uncertainty',async()=>{const f=make({lose:true});assert.equal((await f.post()).status,409);assert.equal(f.calls.provider,1);assert.equal(f.calls.accept,0);assert.equal(f.calls.halt,1);assert.equal((await f.post()).status,204);assert.equal(f.calls.provider,1);});
test('dispatch scope changes at equal count stop before preparing or sending',async()=>{const f=make({phase:'dispatch',newAudience:true});assert.equal((await f.post()).status,409);assert.equal(f.calls.start,0);assert.equal(f.calls.provider,0);assert.equal(f.calls.halt,1);});
test('authorized dispatch initial phase starts only, never sends in initialization',async()=>{const f=make({phase:'dispatch'});const r=await f.post();assert.equal(r.status,200);assert.deepEqual(await r.json(),{state:'dispatch_started'});assert.equal(f.calls.start,1);assert.equal(f.calls.provider,0);});
test('bounded transport uses exact single recipient/idempotency and no automatic retry',async()=>{
  let posts=0;const tr=createCloudResend('fake-key-only-mock-no-real-provider',async(u,o)=>{assert.equal(u,'https://api.resend.com/emails');assert.equal(o.redirect,'error');assert.equal(o.headers['Idempotency-Key'],'fixture/1');assert.equal(JSON.parse(o.body).to.length,1);posts++;throw Error('lost');});
  const p={from:'La Agenda Motor · EventoMotor <agenda@news.eventomotor.com>',replyTo:'info@eventomotor.com',to:['fake@example.test'],subject:'fixture',text:'fixture',html:'fixture',idempotencyKey:'fixture/1'};
  assert.equal((await tr.sendEmail({...p,to:['a@example.test','b@example.test']})).status,'provider_error');assert.equal(posts,0);
  assert.equal((await tr.sendEmail(p)).status,'timeout');assert.equal(posts,1);
});

test('oversized UTF-8 and streamed wake bodies are rejected before database access', async()=>{
  const f=make();
  assert.equal((await f.post(wakeKey,{jobId,nonce:'ñ'.repeat(1300)})).status,400);
  assert.equal(f.calls.wake,0);
  // Handler tests use a streaming request without a Content-Length, not a network request.
  const handler=createCloudHandler({adapter:{takeWake(){throw Error('unexpected DB access');}},provider:{},env});
  let cancelled=false;
  const body=new ReadableStream({start(c){c.enqueue(new Uint8Array(1800));c.enqueue(new Uint8Array(300));},cancel(){cancelled=true;}});
  const r=await handler(new Request('https://worker.example.test/',{method:'POST',headers:{'x-newsletter-wake':wakeKey},body,duplex:'half'}));
  assert.equal(r.status,400);assert.equal(cancelled,true);
});
test('transport accepts existing V3 single-address punctuation and rejects address lists and controls', async()=>{
  let sent=0;
  const tr=createCloudResend('fake-key-only-mock-no-real-provider',async(_,o)=>{assert.deepEqual(JSON.parse(o.body).to,["o'neil@example.test"]);sent++;return Response.json({id:'fake'});});
  const p={from:'La Agenda Motor · EventoMotor <agenda@news.eventomotor.com>',replyTo:'info@eventomotor.com',to:["o'neil@example.test"],subject:'fixture',text:'fixture',html:'fixture',idempotencyKey:'fixture/1'};
  for(const recipient of ['a@example.test,b@example.test','A <b@example.test>','a\r\n@example.test','a\x00@example.test'])assert.equal((await tr.sendEmail({...p,to:[recipient]})).status,'provider_error');
  assert.equal(sent,0); assert.equal((await tr.sendEmail(p)).status,'accepted');assert.equal(sent,1);
});

test('no dispatch start without current staged cadence for the exact build and at least the approved audience', async()=>{
  const f=make({phase:'dispatch',cadence:''});
  assert.equal((await f.post()).status,409);assert.equal(f.calls.start,0);assert.equal(f.calls.provider,0);
  assert.throws(()=>assessCloudCadence(env,501),/cloud_staging_cadence_not_verified/);
  assert.throws(()=>assessCloudCadence({...env,NEWSLETTER_CLOUD_WORKER_BUILD:'b'.repeat(40)},500),/cloud_staging_cadence_not_verified/);
  assert.throws(()=>assessCloudCadence(env,500,Date.now()+31*86400_000),/cloud_staging_cadence_not_verified/);
  const slow={...env,NEWSLETTER_CLOUD_CADENCE_POLICY:JSON.stringify({...cadenceFixture,testedRecipients:2000,minFullSliceRecipients:12})};
  assert.throws(()=>assessCloudCadence(slow,2000),/cloud_staging_cadence_not_verified/);
  assert.equal(assessCloudCadence(env,500).estimatedMs,2190000);
});
