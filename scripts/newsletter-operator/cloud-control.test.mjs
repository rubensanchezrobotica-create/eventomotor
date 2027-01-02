import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const source = await readFile(new URL('../../docs/newsletter/cloud-control-candidate.sql.template', import.meta.url), 'utf8');
const guard = "do $$ begin raise exception 'CLOUD_CONTROL_CANDIDATE_NOT_FOR_INSTALL'; end; $$;";
const key = 'agenda_motor_2099_12_10';
const digest = 'a'.repeat(64), commit = 'b'.repeat(40), audience = 'c'.repeat(64);
const receipt = 'fake-provider-receipt-only';
const approval = `DISPATCH:${key}:${digest}:3:2:1:newsletter-v3:${audience}`;
const prefix = 'newsletter_cloud_private.';
async function fixture(t) {
  const db = new PGlite(); t.after(() => db.close());
  await db.exec(`create role anon; create role authenticated; create role service_role;
    create table public.newsletter_campaigns (edition_key text primary key, id uuid, content_manifest_digest text, status text, subject text, html_sha256 text, text_sha256 text);
    create schema newsletter_operator_private;
    create table newsletter_operator_private.workflow (edition_key text primary key,digest text,message_id text);`);
  assert.equal(source.split(guard).length,2);
  await db.exec(source.replace(guard,''));
  return db;
}
const rows = async(db, sql, args=[]) => (await db.query(sql,args)).rows;
const one = async(db,sql,args=[]) => (await rows(db,sql,args))[0];
const register = (db,k=key,n=21) => db.query(`select ${prefix}register_edition($1,$2,$3,$4)`,[k,n,digest,commit]);
const authorizeTest = (db,k=key,value=`TEST:${k}:${digest}`,minutes=10) => one(db,`select ${prefix}authorize_test($1,$2,clock_timestamp()+$3*interval '1 minute') as job`,[k,value,minutes]);
const dispatch = (db, value=approval, total=3, a=audience) => one(db,`select ${prefix}authorize_dispatch($1,$2,$3,2,1,$4,clock_timestamp()+interval '10 minutes') as job`,[key,value,total,a]);
const claim = (db,j) => rows(db,`select * from ${prefix}claim_job($1)`,[j]);
const state = (db,k=key) => one(db,`select state from ${prefix}editions where campaign_key=$1`,[k]);
async function asWorker(db, fn) { await db.exec('set role newsletter_cloud_worker'); try { return await fn(); } finally { await db.exec('reset role'); } }
async function tested(t) {
  const db=await fixture(t); await register(db); const {job}=await authorizeTest(db);
  const [picked]=await asWorker(db, () => claim(db,job));
  await db.query('insert into newsletter_operator_private.workflow values($1,$2,$3)',[key,digest,receipt]);
  await asWorker(db, () => db.query(`select ${prefix}record_test($1,$2,$3)`,[job,picked.claim_token,receipt]));
  return {db,job,picked};
}

test('checked-in candidate aborts before any objects are installed', async t => {
  const db=new PGlite(); t.after(()=>db.close());
  await assert.rejects(db.exec(source), /CLOUD_CONTROL_CANDIDATE_NOT_FOR_INSTALL/);
  await db.exec('rollback');
  assert.equal((await one(db,"select to_regnamespace('newsletter_cloud_private') is null as absent")).absent,true);
});
test('legacy roles and cloud worker cannot approve or read private tables', async t => {
  const db=await fixture(t); await register(db);
  for(const role of ['anon','authenticated','service_role','newsletter_cloud_worker']) {
    await db.exec(`set role ${role}`);
    try {
      await assert.rejects(db.query(`select * from ${prefix}editions`), /permission denied/);
      await assert.rejects(authorizeTest(db), /permission denied/);
      if(role!=='newsletter_cloud_worker') await assert.rejects(claim(db,'00000000-0000-4000-8000-000000000001'), /permission denied/);
    } finally { await db.exec('reset role'); }
  }
});
test('old campaign or edition cannot be registered', async t => {
  const db=await fixture(t);
  await db.query('insert into public.newsletter_campaigns(edition_key) values($1)',[key]);
  await assert.rejects(register(db),/existing campaign/);
  await assert.rejects(register(db,'agenda_motor_2099_12_17',20),/check constraint/);
});
test('wrong digest, expired, long-lived or duplicated test approval fail closed', async t => {
  const db=await fixture(t); await register(db);
  await assert.rejects(authorizeTest(db,key,`TEST:${key}:${'d'.repeat(64)}`),/test authorization rejected/);
  await assert.rejects(authorizeTest(db,key,`TEST:${key}:${digest}`,-1),/test authorization rejected/);
  await assert.rejects(authorizeTest(db,key,`TEST:${key}:${digest}`,16),/test authorization rejected/);
  await authorizeTest(db); await assert.rejects(authorizeTest(db),/test authorization rejected/);
});
test('single claim and cross-campaign exclusion; no new run while active', async t => {
  const db=await fixture(t); await register(db); await register(db,'agenda_motor_2099_12_17',22);
  const {job}=await authorizeTest(db);
  const [first]=await asWorker(db,()=>claim(db,job)); assert.equal(first.digest,digest); assert.equal(first.source_commit,commit); assert.equal(first.phase,'test');
  assert.deepEqual(await asWorker(db,()=>claim(db,job)),[]);
  await assert.rejects(authorizeTest(db,'agenda_motor_2099_12_17'),/duplicate key/);
});
test('missing or wrong journal receipt is rejected; worker cannot self-approve Gmail', async t => {
  const db=await fixture(t); await register(db); const {job}=await authorizeTest(db);
  const [c]=await asWorker(db,()=>claim(db,job));
  await assert.rejects(asWorker(db,()=>db.query(`select ${prefix}record_test($1,$2,$3)`,[job,c.claim_token,receipt])),/test receipt rejected/);
  await db.query('insert into newsletter_operator_private.workflow values($1,$2,$3)',[key,digest,receipt]);
  await assert.rejects(asWorker(db,()=>db.query(`select ${prefix}record_test($1,$2,$3)`,[job,'00000000-0000-4000-8000-000000000001',receipt])),/test receipt rejected/);
  await asWorker(db,()=>db.query(`select ${prefix}record_test($1,$2,$3)`,[job,c.claim_token,receipt]));
  await assert.rejects(asWorker(db,()=>db.query(`select ${prefix}approve_gmail($1,$2)`,[key,`GMAIL:${key}:${digest}:${receipt}`])),/permission denied/);
});
test('dispatch requires specific accepted Gmail receipt, exact audience and counts', async t => {
  const {db}=await tested(t);
  await assert.rejects(dispatch(db),/dispatch authorization rejected/);
  await assert.rejects(db.query(`select ${prefix}approve_gmail($1,$2)`,[key,`GMAIL:${key}:${digest}:other`]),/gmail review rejected/);
  await db.query(`select ${prefix}approve_gmail($1,$2)`,[key,`GMAIL:${key}:${digest}:${receipt}`]);
  await assert.rejects(dispatch(db,approval,4),/dispatch authorization rejected/);
  await assert.rejects(dispatch(db,approval,3,'d'.repeat(64)),/dispatch authorization rejected/);
  const {job}=await dispatch(db); const [c]=await asWorker(db,()=>claim(db,job));
  assert.equal(c.approval,approval); assert.equal(c.phase,'dispatch');
  assert.deepEqual(await asWorker(db,()=>claim(db,job)),[]);
});
test('uncertain stop retains global exclusion; worker cannot rearm or restart', async t => {
  const {db}=await tested(t);
  await db.query(`select ${prefix}approve_gmail($1,$2)`,[key,`GMAIL:${key}:${digest}:${receipt}`]);
  const {job}=await dispatch(db); const [c]=await asWorker(db,()=>claim(db,job));
  await asWorker(db,()=>db.query(`select ${prefix}mark_uncertain($1,$2)`,[job,c.claim_token]));
  assert.equal((await state(db)).state,'uncertain');
  assert.deepEqual(await asWorker(db,()=>claim(db,job)),[]);
  await assert.rejects(dispatch(db),/dispatch authorization rejected/);
  await register(db,'agenda_motor_2099_12_17',22);
  await assert.rejects(authorizeTest(db,'agenda_motor_2099_12_17'),/duplicate key/);
});
test('interrupted or newly existing campaign cannot be claimed even after approval', async t => {
  const db=await fixture(t); await register(db); const {job}=await authorizeTest(db);
  await db.query('insert into public.newsletter_campaigns(edition_key) values($1)',[key]);
  assert.deepEqual(await asWorker(db,()=>claim(db,job)),[]);
  assert.equal((await state(db)).state,'uncertain');
});

test('lost worker cannot re-claim; queue expiry halts without granting send authority', async t => {
  const db=await fixture(t); await register(db); const {job}=await authorizeTest(db);
  await db.query(`update ${prefix}jobs set expires_at=clock_timestamp()-interval '1 second' where job_id=$1`,[job]);
  assert.deepEqual(await asWorker(db,()=>claim(db,job)),[]);
  assert.equal((await state(db)).state,'uncertain');
  assert.deepEqual(await asWorker(db,()=>claim(db,job)),[]);
});
test('worker cannot report full dispatch without real reconciled campaign', async t => {
  const {db}=await tested(t);
  await db.query(`select ${prefix}approve_gmail($1,$2)`,[key,`GMAIL:${key}:${digest}:${receipt}`]);
  const {job}=await dispatch(db); const [c]=await asWorker(db,()=>claim(db,job));
  await assert.rejects(asWorker(db,()=>db.query(`select ${prefix}record_completed_dispatch($1,$2)`,[job,c.claim_token])),/dispatch completion not reconciled/);
  assert.equal((await state(db)).state,'dispatch_running');
});
