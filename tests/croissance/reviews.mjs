import {PGlite} from '@electric-sql/pglite';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const db=new PGlite(),run=s=>db.exec(s),q=async s=>(await db.query('select '+s+' as v')).rows[0].v;
const id=i=>"'11111111-2222-4333-8444-"+String(i).padStart(12,'0')+"'";
const as=(i)=>run("set pl.id="+id(i));
try{
await run(fs.readFileSync('tests/croissance/fixture.sql','utf8'));
await run('create table public.user_blocks(blocker_id uuid,blocked_id uuid)');
await run(fs.readFileSync('supabase/migrations/20261226203000_croissance.sql','utf8'));
await run(fs.readFileSync('supabase/migrations/20261226210500_transactions.sql','utf8'));
for(let i=1;i<=3;i++)await run("insert into auth.users(id,email_confirmed_at) values("+id(i)+",now())");
await as(1);
await run("insert into listings(id,status,seller_id,listing_kind,title) values("+id(4)+",'published',auth.uid(),'sale','Four');insert into pl_conversations(id,buyer_id,seller_id,listing_id) values("+id(5)+","+id(2)+",auth.uid(),"+id(4)+")");
await as(2);
const msg="insert into pl_messages(conversation_id,id,sender_id,offer_amount,offer_status) values("+id(5)+","+id(6)+",auth.uid(),23,'accepted')";
await run(msg);assert.equal(await q('(select offer_status from pl_messages)'),'pending');
await run(msg.replace(id(6),id(7)));
await as(1);await q("pl_respond_to_offer("+id(7)+",'rejected')");
assert.equal(await q('(select count(*)::int from pl_internal.acceptances)'),0);
await as(2);await assert.rejects(q("pl_respond_to_offer("+id(6)+",'invalid')"));
const accept="pl_respond_to_offer("+id(6)+",'accepted')";
await assert.rejects(q(accept));await as(3);await assert.rejects(q(accept));await as(1);await q(accept);await assert.rejects(q(accept));
const submit='pl_reviews(null,'+id(4)+',5)';
await as(2);await assert.rejects(q(submit));
await as(1);await q("pl_sold("+id(4)+",'here')");await assert.rejects(q(submit));await as(2);assert.equal((await q('pl_reviews()')).length,1);await q(submit);await assert.rejects(q(submit));assert.equal((await q('pl_reviews('+id(1)+')')).average,5);
await run('insert into pl_internal.subscriptions(member,seller) values(auth.uid(),'+id(1)+')');
await q('pl_block_user('+id(1)+')');
assert.equal(await q('(select count(*)::int from pl_internal.subscriptions)'),1);
await assert.rejects(run("insert into pl_messages(conversation_id,sender_id) values("+id(5)+",auth.uid())"));
await as(1);await assert.rejects(run("insert into pl_messages(conversation_id,sender_id) values("+id(5)+",auth.uid())"));console.log('PASS offer controls, sold confirmations, reviews and blocking')
}catch(e){console.error(e.message,e.where,e.position);process.exitCode=1}finally{await db.close()}
