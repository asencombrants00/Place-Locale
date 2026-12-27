const assert=require('node:assert/strict');
const js=require('module').stripTypeScriptTypes(require('fs').readFileSync('supabase/functions/directory-checkout/index.ts','utf8'));
const body=js.slice(js.indexOf('const root='));
let handler,submitted,settled=0,bill;
const db={
 auth:{getUser:async()=>({data:{user:{id:'pro',email:'pro@example.invalid'}}})},
 from(table){
   let data=table==='profiles'?{account_type:'professionnel',approval_status:'approved',is_ambassador:true}:table==='pl_directory'?{state:'approved'}:bill;
   const chain=new Proxy({}, {get(_,k){if(k==='then')return resolve=>resolve({data:[data]});return (...args)=>{
    if(k==='single'||k==='maybeSingle')return {data};
    if(k==='update')Object.assign(data,args[0]);return chain
   }}});return chain
 },rpc:async()=>{settled++;return {data:true}}
};
const stripe={checkout:{sessions:{create:async opts=>{submitted=opts;return {id:'cs_demo',expires_at:1800000000,url:'https://example.invalid'}},retrieve:async()=>({status:'complete',payment_status:'paid',currency:'eur',metadata:{directory:'pro',plan:'week'},mode:'payment',amount_total:1})}},subscriptions:{retrieve:async()=>({id:'s',metadata:{directory:'pro'},status:'active',current_period_end:2000000000,latest_invoice:{paid:true},items:{data:[{price:{unit_amount:490}}]}})}};
new Function('Deno','db','stripe',body)({serve:f=>handler=f},db,stripe);
const run=(action,auth=true)=>handler(new Request('https://example.invalid',{method:'POST',headers:auth?{Authorization:'Bearer fake'}:{},body:JSON.stringify({action})}));
(async()=>{
 assert.equal((await run('month',false)).status,401);
bill={owner_id:'pro'};assert.equal((await run('month')).status,400);
 for(const [k,amount] of [['week',499],['boost',1699]]){
 bill={owner_id:'pro',sub:null};
 assert.equal((await run(k)).status,200);
 assert.equal(submitted.line_items[0].price_data.unit_amount,amount);
 assert.equal(submitted.mode,k==='month'?'subscription':'payment');
 }
 bill={owner_id:'pro',pending:'cs_demo',kind:'week'};
 assert.equal((await run('sync')).status,502);
 assert.equal(settled,0);console.log('Tarifs et refus OK');
})();
