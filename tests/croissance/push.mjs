import {PGlite} from '@electric-sql/pglite';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {stripTypeScriptTypes} from 'node:module';
const db=new PGlite(),run=s=>db.exec(s),q=async s=>(await db.query('select '+s+' as v')).rows[0].v;
try{
await run(fs.readFileSync('tests/croissance/fixture.sql','utf8'));
await run(fs.readFileSync('supabase/migrations/20261226203000_croissance.sql','utf8'));
await run("create role service_role;create schema net;create schema vault;create table vault.decrypted_secrets(id uuid default gen_random_uuid(),decrypted_secret text);create function vault.create_secret(text,text) returns uuid language sql as $$insert into vault.decrypted_secrets(decrypted_secret) values($1) returning id$$;create function net.http_post(url text,body jsonb,timeout_milliseconds int) returns bigint language sql as $$select 1::bigint$$;set pl.id='11111111-2222-4333-8444-555555555555';insert into auth.users(id,email_confirmed_at) values(auth.uid(),now())");
await run(fs.readFileSync('supabase/migrations/20261226205500_push.sql','utf8').replace(/create extension.*;/,''));
let handler,calls=0;
globalThis.Deno={serve:f=>handler=f,env:{get:k=>'local'}};
globalThis.createClient=()=>({rpc:async(n,p)=>({data:(await db.query('select '+n+'('+Object.keys(p).map((_,i)=>'$'+(i+1)).join(',')+') v',Object.values(p))).rows[0].v})});
globalThis.fetch=async(u,p)=>{assert.equal(u.hostname,'fcm.googleapis.com');assert.ok(p.headers.Authorization.startsWith('vapid t='));calls++;return new Response(null,{status:201})};
await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(fs.readFileSync('supabase/functions/place-push/index.ts','utf8').replace(/^import .*$/m,''))).toString('base64'));
const invoke=ticket=>handler(new Request('https://localhost',{method:'POST',headers:{'content-length':'49'},body:JSON.stringify({ticket})}));
await q("pl_internal.queue_push(null)");
const ticket=await q('(select ticket from pl_internal.push_tickets)');
assert.equal((await invoke(ticket)).status,204);assert.equal((await invoke(ticket)).status,403);
assert.equal((await q("pl_push_choice('enable','https://fcm.googleapis.com/fcm/send/0000000000000000000000000')")).active,true);
await assert.rejects(q("pl_push_choice('enable','https://invalid.invalid/11111111111111111111111111111')"));
await run('insert into public.pl_notifications(recipient_id) values(auth.uid()),(auth.uid())');
assert.equal((await invoke(await q('(select ticket from pl_internal.push_tickets)'))).status,204);
assert.equal(calls,1);assert.equal((await q("pl_push_choice('clear')")).n,0);
console.log('PASS isolated Web Push, one-time tickets, subscription limits, disable')
}catch(e){console.error(e.message,e.where,e.position);process.exitCode=1}finally{await db.close()}
