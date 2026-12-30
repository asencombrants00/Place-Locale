import {PGlite} from '@electric-sql/pglite';
import {readFileSync as read} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import assert from 'node:assert/strict';
const db=new PGlite();
await db.exec(`create role anon;create role authenticated;create role service_role;create schema pl_internal;
create function public.is_admin() returns boolean language sql as 'select false';
create table pl_internal.issue_totals(reviewed_at timestamptz,latest timestamptz,n int);
create table public.pl_photo_review(id int);create table public.pl_avis_testeurs(recu_le timestamptz);
create table public.payments(created_at timestamptz,status text);create table public.reports(created_at timestamptz);`+read('database/20261230_exploitation.sql','utf8'));
await assert.rejects(db.query('select pl_operations()'),e=>e.code==='42501');
await db.exec("create or replace function public.is_admin() returns boolean language sql as 'select true'");
const op=async(action='read')=>(await db.query('select pl_operations($1) v',[action])).rows[0].v;
assert.equal((await op('slow')).pace,2);await op('normal');await op('pause');
const rpc=async(n,a)=>n==='pl_admit'?{data:(await db.query('select pl_admit($1,$2) v',[a.p_ticket,a.p_outcome])).rows[0].v}:{};
assert.equal((await rpc('pl_admit',{})).data.status,'paused');await op('resume');
// Exécution locale, horloge réelle. Aucun appel vers un hébergeur ou un destinataire.
import {randomBytes,scrypt,timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
import {setTimeout as wait} from 'node:timers/promises';
const derive=promisify(scrypt);
const mail=new Set();
let handler,active=0,peak=0;
await db.exec('create table local_members(id uuid primary key default gen_random_uuid(), address text unique, salt text, digest text)');
globalThis.Deno={serve:f=>handler=f,env:{get:k=>'enabled'}};
globalThis.createClient=()=>({rpc,auth:{admin:{createUser:async x=>{
 active++;peak=Math.max(active,peak);
 try{
  const salt=randomBytes(16).toString('hex');
  const digest=(await derive(x.password,salt,32)).toString('hex');
  const res=await db.query('insert into local_members(address,salt,digest) values($1,$2,$3) returning id',[x.email,salt,digest]);
  return {data:{user:res.rows[0]}};
 }finally{active--}
}},resend:async({email})=>{assert(email.endsWith('@example.invalid'));mail.add(email);return {error:null}}}});
const src=read('supabase/functions/register-account/index.ts','utf8').replace(/^import .*$/m,'');
await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(src)).toString('base64'));
const t=Date.now(),size=2000;
const pass='FakeLocal!1234';
let count=0;
const jobs=Array.from({length:size},async(_,i)=>{
 const body={email:i+'@example.invalid',password:pass,username:'test'+i,avatar:{kind:'avatar',preset:1},account_type:'particulier'};
 for(let turn=0;turn<40;turn++){
  const res=await handler(new Request('https://localhost',{method:'POST',body:JSON.stringify(body)}));
  const result=await res.json();
  if(result.ok){assert(result.confirmationSent);if(++count%250===0)console.log(count,Date.now()-t);return Date.now()-t}
  if(!result.queue)throw Error('refused '+res.status);
  body.ticket=result.queue.ticket;
  await wait(result.queue.delay+Math.random()*160);
 }
 throw Error('timeout')
});
const all=await Promise.allSettled(jobs);
const times=all.filter(x=>x.status==='fulfilled').map(x=>x.value).sort((a,b)=>a-b);
const sample=(await db.query('select salt,digest from local_members limit 1')).rows[0];
assert(timingSafeEqual(await derive(pass,sample.salt,32),Buffer.from(sample.digest,'hex')));
const report=await op();
console.log({received:size,completed:times.length,p50:times[999],p95:times[1899],max:times.at(-1),peak,mailSimulated:mail.size,created:report.created,lost:report.lost,expired:report.expired});
assert.equal(times.length,size);assert.equal(mail.size,size);assert.equal(report.created,size);
await db.close();
