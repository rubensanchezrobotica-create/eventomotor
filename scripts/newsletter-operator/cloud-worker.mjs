// Candidate V3.2 portable orchestration, not a production entrypoint.
import { createHash, timingSafeEqual } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { validatePreview,requireFreshPreview } from './core.mjs';
import { dispatchScope,sameAudience } from './v31-contract.mjs';
import { inspectOperatorQuota,budgetBufferFor } from './v31-quota.mjs';
import { executeCloudSlice } from './cloud-slice.mjs';
import { V3_TIMING } from '../../lib/newsletter/capacity-policy.mjs';
const ROOT='https://www.eventomotor.com';
const FROM='La Agenda Motor · EventoMotor <agenda@news.eventomotor.com>',REPLY='info@eventomotor.com';
const TEST_TO='rubensanchezrobotica@gmail.com';
const TEST_UNSUB=`${ROOT}/newsletter/unsubscribe?token=cloud-test-only-not-a-subscriber-token`;
const hash=(v)=>createHash('sha256').update(v).digest('hex');
const hex=/^[a-f0-9]{64}$/; const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const bad=()=>{throw new Error('cloud_seal_invalid');};
const maxWakeBytes=2048;
// An isolated mock or successful CI is not evidence that the one-minute hosted scheduler can
// complete a real-sized campaign. A reviewed staged fake-send run must cover the approved size.
export function assessCloudCadence(env,count,now=Date.now()) {
  const blocked=()=>{throw Error('cloud_staging_cadence_not_verified');};
  let p;try{p=JSON.parse(env.NEWSLETTER_CLOUD_CADENCE_POLICY??'null');}catch{blocked();}
  const measured=Date.parse(p?.measuredAt??'');
  if(p?.schema!=='newsletter-cloud-cadence-v1'||!(/^[a-f0-9]{40}$/).test(env.NEWSLETTER_CLOUD_WORKER_BUILD??'')||p.workerBuild!==env.NEWSLETTER_CLOUD_WORKER_BUILD||
     !(/^[A-Za-z0-9_.-]{1,120}$/).test(p.stageRunId??'')||!Number.isFinite(measured)||!Number.isFinite(now)||measured>now||now-measured>30*86400_000||
     !Number.isSafeInteger(count)||count<1||count>2000||!Number.isSafeInteger(p.testedRecipients)||p.testedRecipients<count||p.testedRecipients>2000||
     !Number.isSafeInteger(p.minFullSliceRecipients)||p.minFullSliceRecipients<1||p.minFullSliceRecipients>20||p.minFullSliceRecipients>p.testedRecipients||
     !Number.isSafeInteger(p.maxWakeGapMs)||p.maxWakeGapMs<60000||p.maxWakeGapMs>V3_TIMING.softTimeoutMs)blocked();
  // One wake gap for first post-start slice, a full gap per conservative slice, 90s for
  // final slice, and a five-minute safety margin. Observed cadence is not a delivery guarantee.
  const estimatedMs=Math.ceil(count/p.minFullSliceRecipients)*p.maxWakeGapMs+90000+5*60000;
  if(estimatedMs>V3_TIMING.softTimeoutMs)blocked();
  return {estimatedMs,stageRunId:p.stageRunId,maxVerifiedRecipients:p.testedRecipients};
}
async function readWakeBody(request) {
  const length=request.headers.get('content-length');
  if(length!==null&&(!/^\d+$/.test(length)||Number(length)>maxWakeBytes))throw Error('cloud_wake_size');
  const reader=request.body?.getReader();if(!reader)throw Error('cloud_wake_body_missing');
  const decoder=new TextDecoder('utf-8',{fatal:true});let raw='',size=0;
  try {for(;;){const c=await reader.read();if(c.done)break;size+=c.value.byteLength;if(size>maxWakeBytes)throw Error('cloud_wake_size');raw+=decoder.decode(c.value,{stream:true});}raw+=decoder.decode();return JSON.parse(raw);}
  finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
}
function exactly(s,needle){return typeof s==='string'&&s.split(needle).length===2;}
function normalize(v){return v.replace(/\r\n?/g,'\n');}
const safeHeader=(s)=>typeof s==='string'&&s.length>=1&&s.length<=200&&!/[\r\n\u0000-\u001f]/.test(s)&&!s.startsWith('[PRUEBA]');
function urlsFromHTML(v,field){return [...v.matchAll(new RegExp(`\\b${field}="([^\"]+)"`,'g'))].map(m=>m[1].replaceAll('&amp;','&'));}
function setEquals(a,b){return a.size===b.size&&[...a].every(x=>b.has(x));}

export function verifyCloudContent(row) {
  if(!row||!hex.test(row.digest??'')||hash(row.manifest??'')!==row.digest||!/^[a-f0-9]{40}$/.test(row.sourceCommit??'')||
    !Number.isInteger(row.edition)||row.edition<21||row.edition>99||!/^agenda_motor_20\d{2}_\d{2}_\d{2}$/.test(row.campaignKey??'')) bad();
  const m=JSON.parse(row.manifest), canonical=row.canonicalUnsubscribe;
  if(m.editionKey!==row.campaignKey||m.workflowProtocol!=='newsletter-v3.1'||m.deliveryRuntime!=='newsletter-cloud-v3.2'||
    m.headerOpaque!==true||m.canonicalUnsubscribe!==canonical||canonical!==`${ROOT}/newsletter/unsubscribe?token=cloud-canonical-preview-only-not-a-real-token`||
    !safeHeader(m.subject)||m.capacityPolicy?.version!=='newsletter-v3'||m.capacityPolicy?.maxRecipients!==2000||
    m.variantMap?.default!=='national'||m.variantMap?.['comunidad-de-madrid']!=='madrid'||!Array.isArray(m.assets)||m.assets.length<2||m.assets.length>20)bad();
  const date=row.campaignKey.slice('agenda_motor_'.length).replaceAll('_','-');
  const assets=new Map();
  for(const a of m.assets){if(!/^[a-z0-9_-]+\.(?:png|webp)$/.test(a.file??'')||assets.has(a.file)||!hex.test(a.sha256??'')||!Number.isInteger(a.bytes)||a.bytes<1||a.bytes>300000)bad();assets.set(a.file,{...a,url:`${ROOT}/newsletter/${date}/assets/${a.file}`});}
  if(assets.get('eventomotor-header.png')?.width!==1240||assets.get('eventomotor-header.png')?.height!==200)bad();
  const allLinks=new Set(),allImages=new Set();
  for(const name of ['national','madrid']){
    const v=row.variants?.[name]; if(!v||typeof v.html!=='string'||typeof v.text!=='string'||v.html.length>100000||v.text.length>30000||
      !exactly(v.html,canonical)||!exactly(v.text,canonical)||hash(normalize(v.html))!==m.renders?.[name]?.html||hash(normalize(v.text))!==m.renders?.[name]?.text||
      /PREVIEW LOCAL|NO ENVIAR|<script|<iframe|<form|javascript:/i.test(v.html))bad();
    const hrefs=new Set(urlsFromHTML(v.html,'href'));
    if(!Array.isArray(m.links?.[name])||!setEquals(hrefs,new Set([...m.links[name],canonical])))bad();
    for(const url of m.links[name]){const u=new URL(url); if(u.protocol!=='https:'||u.username||u.password||u.hostname==='localhost'||!u.hostname.includes('.')||/^[0-9.]+$/.test(u.hostname)||u.hostname.includes(':')||/\.(?:local|internal|localhost|test|invalid)$/.test(u.hostname)||u.port||u.pathname==='/newsletter/unsubscribe')bad();
      // The exact approved external destinations are sealed; no redirects are followed by the verifier.
      if(u.origin===ROOT&&!['/privacidad','/aviso-legal'].includes(u.pathname)&&u.searchParams.get('utm_campaign')!==row.campaignKey)bad(); allLinks.add(url);}
    for(const url of urlsFromHTML(v.html,'src')) {if(![...assets.values()].some(a=>a.url===url))bad();allImages.add(url);}
  }
  if(!setEquals(allImages,new Set([...assets.values()].map(a=>a.url))))bad();
  const meta={edition:row.edition,date,campaignKey:row.campaignKey,subject:m.subject,
    identity:{editionKey:row.campaignKey,subject:m.subject,htmlSha256:m.renders.national.html,textSha256:m.renders.national.text,contentManifestDigest:row.digest},
    assets:[...assets.values()],urls:[...allLinks],capacityPolicy:m.capacityPolicy,workflowProtocol:m.workflowProtocol,
    testRecipient:TEST_TO,testConfirm:'cloud-test',testArm:'cloud-test',campaignConfirm:'cloud-dispatch',campaignArm:'cloud-dispatch',headerOpaque:true};
  const render=(name,unsubscribe)=>{const u=new URL(unsubscribe);if(u.origin!==ROOT||u.pathname!=='/newsletter/unsubscribe'||u.username||u.password||u.hash||u.searchParams.size!==1||
    (unsubscribe!==TEST_UNSUB&&!/^[A-Za-z0-9_-]{43}$/.test(u.searchParams.get('token')??'')))bad(); const v=row.variants[name]; return {html:v.html.replace(canonical,unsubscribe),text:v.text.replace(canonical,unsubscribe)};};
  return {meta,render};
}

async function checkPublication(meta,fetchImpl) {
  // Two bounded sequential streams rather than a broad concurrent burst. No redirect, credentials or body tracking.
  const request=async(url,expected)=>{
    const res=await fetchImpl(url,{method:'GET',redirect:'error',signal:AbortSignal.timeout(6000)});
    try{if(res.status!==200||res.redirected)throw Error('cloud_publication_http');
      if(expected){const mime=expected.file.endsWith('.png')?'image/png':'image/webp';
        if(res.headers.get('content-type')?.split(';')[0].trim()!==mime)throw Error('cloud_asset_mime');
        // Bounded streaming; never trust an advertised Content-Length as the sole limit.
        const reader=res.body?.getReader();if(!reader)throw Error('cloud_asset_empty');
        const h=createHash('sha256');let n=0;try{for(;;){const c=await reader.read();if(c.done)break;n+=c.value.byteLength;if(n>expected.bytes)throw Error('cloud_asset_size');h.update(c.value);}}finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
        if(n!==expected.bytes||h.digest('hex')!==expected.sha256)throw Error('cloud_asset_hash');
      }
    }finally{if(!res.bodyUsed)await res.body?.cancel().catch(()=>{});}
  };
  const results=await Promise.allSettled([(async()=>{for(const a of meta.assets)await request(a.url,a);})(),(async()=>{for(const u of meta.urls)await request(u);})()]);
  if(results.some(r=>r.status==='rejected'))throw Error('cloud_publication_not_verified');
}
export function mapCloudRow(row){const {capacity_policy_version,max_recipients,...rest}=row;return {...Object.fromEntries(Object.entries(rest).map(([k,v])=>[k.replace(/_([a-z])/g,(_,l)=>l.toUpperCase()),v])),...(capacity_policy_version?{capacityPolicy:{version:capacity_policy_version,maxRecipients:max_recipients}}:{})};}
export function buildCloudAdapter(call) {
  // call() must be a scoped DB adapter using fixed function names + parameterized values.
  return {
    takeWake:(id,n)=>call('take_wake',[id,n]),content:(id,t,p)=>call('worker_content',[id,t,p]),
    preview:async(id,t,p,m)=>({identity:m.identity,summary:mapCloudRow(await call('worker_preview',[id,t,p,m.subject,m.identity.htmlSha256,m.identity.textSha256]))}),
    budget:(id,t,p)=>call('worker_budget',[id,t,p]),testReserve:(id,t,b)=>call('test_reserve',[id,t,b]),testAccept:(id,t,r)=>call('test_accept',[id,t,r]),
    start:(id,t,m,q)=>call('start_dispatch',[id,t,m.subject,m.identity.htmlSha256,m.identity.textSha256,budgetBufferFor(q),q.intervalMs,q.rateWindowMs]),
    haltJob:(id,t)=>call('mark_uncertain',[id,t]),requireLease:s=>call('require_slice',[s.jobId,s.sliceToken]),
    auditCloud:async s=>mapCloudRow(await call('audit_slice',[s.jobId,s.sliceToken])),
    claimCloud:async(s,c,h)=>mapCloudRow(await call('claim_slice_delivery',[s.jobId,s.sliceToken,c,h])),
    acceptedCloud:(s,c,r)=>call('record_slice_delivery',[s.jobId,s.sliceToken,c.deliveryId,c.claimId,'accepted',r]),
    failedCloud:(s,c,r)=>call('record_slice_delivery',[s.jobId,s.sliceToken,c.deliveryId,c.claimId,'failed',r]),
    unknownCloud:(s,c,r)=>call('record_slice_delivery',[s.jobId,s.sliceToken,c.deliveryId,c.claimId,'unknown',r]),
    checkpointCloud:(s,v)=>call('checkpoint_slice',[s.jobId,s.sliceToken,v.acceptedCount,v.nextPostNotBefore]),
    haltCloud:s=>call('halt_slice',[s.jobId,s.sliceToken]),
  };
}
export function createCloudHandler({adapter,provider,env,fetchImpl=globalThis.fetch,clock={now:()=>Date.now(),sleep:ms=>new Promise(r=>setTimeout(r,ms))}}) {
  function validKey(s){const k=env.NEWSLETTER_CLOUD_WAKE_KEY;return typeof k==='string'&&/^[A-Za-z0-9_-]{43}$/.test(k)&&typeof s==='string'&&/^[A-Za-z0-9_-]{43}$/.test(s)&&timingSafeEqual(Buffer.from(s),Buffer.from(k));}
  return async request=>{
    if(request.method!=='POST'||!validKey(request.headers.get('x-newsletter-wake')))return new Response(null,{status:403});
    let body;try{body=await readWakeBody(request);}catch{return new Response(null,{status:400});}
    if(!uuid.test(body?.jobId??'')||!/^[A-Za-z0-9_-]{43}$/.test(body?.nonce??'')||Object.keys(body).sort().join(',')!=='jobId,nonce')return new Response(null,{status:400});
    let job;try{job=await adapter.takeWake(body.jobId,body.nonce);}catch{return Response.json({state:'audit_only'},{status:503});}
    if(!job)return new Response(null,{status:204}); // duplicate/expired wake never starts work
    const id=body.jobId,t=job.phase==='slice'?job.slice_token:job.claim_token;
    try{
      const rawContent=await adapter.content(id,t,job.phase);
      const {meta,render}=verifyCloudContent(rawContent);
      if(meta.campaignKey!==job.campaign_key||job.phase!=='slice'&&job.source_commit!==rawContent.sourceCommit)bad();
      if(job.phase==='slice')return Response.json(await executeCloudSlice({jobId:id,sliceToken:t,meta,repo:adapter,provider,render,clock}));
      if(!['test','dispatch'].includes(job.phase)||job.digest!==meta.identity.contentManifestDigest)bad();
      if(job.phase==='test'&&job.approval!==`TEST:${meta.campaignKey}:${meta.identity.contentManifestDigest}`)bad();
      await checkPublication(meta,fetchImpl);
      const before=validatePreview(await adapter.preview(id,t,job.phase,meta),meta);requireFreshPreview(before);
      if(job.phase==='dispatch'){const scope=dispatchScope(meta,job.approval);if(scope.eligibleCount!==before.eligibleCount||!sameAudience(scope,before))throw Error('cloud_audience_changed');assessCloudCadence(env,before.eligibleCount,clock.now());}
      const count=job.phase==='test'?1:before.eligibleCount;
      const quota=await inspectOperatorQuota({meta,count,budget:()=>adapter.budget(id,t,job.phase),env,fetchImpl});
      if(quota.status!=='ready')throw Error('cloud_quota_blocked');
      if(job.phase==='test'){
        await adapter.testReserve(id,t,budgetBufferFor(quota));
        const message=render('madrid',TEST_UNSUB);
        const result=await provider.sendEmail({from:FROM,replyTo:REPLY,to:[TEST_TO],subject:`[PRUEBA] ${meta.subject}`,html:message.html,text:message.text,idempotencyKey:`${meta.campaignKey}/protected-gmail/${meta.identity.contentManifestDigest}`});
        if(result?.status!=='accepted'||!/^[A-Za-z0-9_.-]{1,120}$/.test(result.providerMessageId??''))throw Error('cloud_test_uncertain');
        await adapter.testAccept(id,t,result.providerMessageId);
        return Response.json({state:'test_accepted'}); // receipt is read from private journal by the authorized owner, not returned to wake caller
      }
      await adapter.start(id,t,meta,quota);return Response.json({state:'dispatch_started'});
    }catch{try{if(job.phase==='slice')await adapter.haltCloud({jobId:id,sliceToken:t});else await adapter.haltJob(id,t);}catch{/* consumed claim remains audit-only */}return Response.json({state:'audit_only'},{status:409});}
  };
}
