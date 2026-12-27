const assert=require('node:assert/strict'),fs=require('fs');
let handler,checkout,payment,approved=false;
const user={id:'demo',email:'demo@example.invalid',email_confirmed_at:'confirmed',user_metadata:{account_type:'professionnel'}};
const profile={account_type:'professionnel',siret:'12345678901234',approval_status:'pending'};
const db={auth:{getUser:()=>({data:{user}})},from(table){
 const q=new Proxy({},{get(_,k){if(k==='then')return resolve=>resolve({});return o=>{
 if(k==='maybeSingle')return {data:table==='profiles'?profile:payment};
 if(k==='upsert')payment=o;
 if(k==='update'&&table==='profiles')approved=o.approval_status==='approved';
 return q}}});return q}};
let charge;
class Stripe{static createFetchHttpClient(){} checkout={sessions:{create:async opts=>{checkout=opts;return {id:'cs_test',url:'https://example.invalid'}}}};
 webhooks={constructEventAsync:()=>({type:'checkout.session.completed',data:{object:charge}})}}
const start=n=>new Function('createClient','Stripe','Deno',require('node:module').stripTypeScriptTypes(fs.readFileSync('supabase/functions/'+n+'/index.ts','utf8')).replace(/^import .*$/gm,''))(()=>db,Stripe,{serve:f=>handler=f,env:{get:k=>'mock'}});
const run=()=>handler(new Request('https://example.invalid',{method:'POST',headers:{Authorization:'Bearer fake','stripe-signature':'mock'},body:'{}'}));
(async()=>{start('create-checkout-session');assert.equal((await run()).status,200);assert.equal(checkout.mode,'payment');assert.equal(checkout.line_items[0].price_data.unit_amount,799);assert.equal(payment.amount_cents,799);
start('stripe-webhook');charge={...checkout,id:'cs_test',currency:'eur',payment_status:'paid',amount_total:799};assert.equal((await run()).status,200);assert.ok(approved);approved=false;charge.amount_total=1;assert.equal((await run()).status,400);assert.ok(!approved);console.log('Paiement unique 799 et contrôle du montant OK')})();
