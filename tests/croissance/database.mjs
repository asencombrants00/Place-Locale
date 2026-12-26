import {PGlite} from '@electric-sql/pglite';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const db=new PGlite(),run=s=>db.exec(s),q=async s=>(await db.query('select '+s+' as v')).rows[0].v;
const id=i=>"'11111111-2222-4333-8444-"+String(i).padStart(12,'0')+"'";
const as=(i,admin=false)=>run("set pl.id="+id(i)+";set pl.admin='"+admin+"'");
const ad=(i,m,k='sale',title='Lave linge',price=120)=>run("insert into public.listings(id,title,seller_id,listing_kind,status,brand,price,state,city,postal_code,description,category,created_at,local_delivery,installation) values("+id(i)+",'"+title+"',"+id(m)+",'"+k+"','published','Samsung',"+price+",'Fonctionnel','Vienne','38200','Un appareil vendu localement','Lavage',now(),false,false)");
try{
await run(fs.readFileSync('tests/croissance/fixture.sql','utf8'));
await run(fs.readFileSync('supabase/migrations/20261226203000_croissance.sql','utf8'));
await as(1);
await run("insert into auth.users(id,email,email_confirmed_at) values("+id(1)+",'a@test.invalid',now()),("+id(9)+",'admin@test.invalid',now()); insert into pl_internal.localities(city,cp,lat,lon) values('vienne','38200',45,4)");
await run("insert into profiles(id,account_type) values("+id(1)+",'particulier')");
let code=(await q('pl_hub()')).code;
for(let i=2;i<=7;i++){
await run("insert into auth.users(id,email,raw_app_meta_data) values("+id(i)+",'"+i+"@test.invalid',jsonb_build_object('place_invite','"+code+"'::text));insert into profiles(id,account_type,display_name,city,phone,approval_status,email_verified) values("+id(i)+",'particulier','Membre','Vienne','0000000000','approved',true)");
await as(i);await assert.rejects(q("pl_hub()"));await run("update auth.users set email_confirmed_at=now() where id="+id(i));await ad(100+i,i);await assert.rejects(q("pl_review_ref("+id(i)+",'approve')"));
}
for(let i=2;i<=7;i++){await as(9,true);if(i<=6){await q("pl_review_ref("+id(i)+",'approve')");await assert.rejects(q("pl_review_ref("+id(i)+",'approve')"))}else await assert.rejects(q("pl_review_ref("+id(i)+",'approve')"))
}
await as(1);assert.equal((await q('pl_hub()')).credits,5);
await ad(101,1);await q('pl_credit('+id(101)+')');await assert.rejects(q('pl_credit('+id(101)+')'));await assert.rejects(q('pl_credit('+id(102)+')'));assert.equal((await q('pl_hub()')).credits,4);
await as(9,true);await q("pl_review_ref("+id(4)+",'cancel')");await assert.rejects(q("pl_review_ref("+id(7)+",'approve')"));assert.equal((await q("pl_business(now()-interval '1 day',now()+interval '1 second')")).refs.length,6);
await as(1);assert.equal((await q('pl_hub()')).credits,3);await assert.rejects(q("pl_business(now()-interval '1 day',now())"));
await run("insert into pl_internal.member_options(member,radius,onsite,mail) values("+id(1)+",20,true,false);insert into pl_internal.audience(day,visitor) values(current_date,"+id(95)+")");
await ad(200,1,'wanted','Machine à laver',150);
assert.equal(await q('(select count(*)::int from pl_internal.matches)'),6);await ad(201,2);await ad(202,3,'sale','Lave-linge',170);await ad(203,3,'sale','Sèche-linge',50);
assert.equal(await q('(select count(*)::int from pl_internal.matches)'),7);
await q("pl_hub('follow',"+id(2)+")");await ad(204,2);
await q("pl_ad_event("+id(204)+","+id(95)+",'view')");await q("pl_ad_event("+id(204)+","+id(95)+",'view')");assert.equal(await q('pl_ad_report('+id(204)+')'),null);
await as(2);await q("pl_ad_event("+id(204)+","+id(95)+",'share')");let rep=await q('pl_ad_report('+id(204)+')');assert.equal(rep.daily[0].views,1);assert.equal(rep.daily[0].shares,0);
await q("pl_sold("+id(204)+",'here')");assert.ok(await q('pl_closed('+id(204)+')'));await assert.rejects(run("insert into pl_conversations(listing_id,seller_id) values("+id(204)+","+id(2)+")"));
await assert.rejects(run("update listings set status='published' where id="+id(204)));
await run("set role authenticated");await assert.rejects(run('select * from pl_internal.referrals'));await q('pl_hub()');await run('reset role;set role anon');await assert.rejects(q('pl_hub()'));
console.log('PASS referral limit, duplicate approval, cancellation, credits, admin, two-way matches, analytics, sold, ACL')
}catch(e){console.error(e.stack,e.where,e.position,e.query?.slice(+e.position-90,+e.position+80));process.exitCode=1}finally{await db.close()}
