import {createClient} from 'npm:@supabase/supabase-js@2';
import Stripe from 'npm:stripe@17';
const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const stripe=new Stripe(Deno.env.get('STRIPE_SECRET_KEY')!,{httpClient:Stripe.createFetchHttpClient()});
const root='https://www.place-local.fr';
const prices={month:490,week:499,boost:1699};
const labels={month:'Annuaire Place Local · abonnement mensuel',week:'Profil en tête · 7 jours',boost:'Profil en tête · 1 mois'};
type Kind=keyof typeof prices;
const bills=()=>db.from('pl_directory_billing');
const iso=(seconds:number)=>new Date(seconds*1000).toISOString();
function check(result:any){if(result.error)throw result.error;return result.data}
async function refresh(row:any){
 const who=row.owner_id;
 if(row.pending){
   const s=await stripe.checkout.sessions.retrieve(row.pending);
   if(s.status==='expired'){
     check(await bills().update({pending:null,pending_until:null,kind:null}).eq('pending',row.pending));
   }else if(s.status==='complete'&&s.payment_status==='paid'){
     const k:Kind=row.kind;
     if(s.metadata?.directory!==who||s.metadata?.plan!==k||s.currency!=='eur'||s.amount_total!==prices[k]||s.mode!==(k==='month'?'subscription':'payment'))throw Error('Session non conforme');
     const sub=k==='month'?await stripe.subscriptions.retrieve(String(s.subscription)):null;
     if(sub&&(sub.metadata.directory!==who||sub.status!=='active'||sub.items.data[0]?.price.unit_amount!==490))throw Error('Abonnement non confirmé');
     check(await db.rpc('pl_directory_settle',{who,ref:s.id,k,amount:s.amount_total,subscription:sub?.id??null,until_at:sub?iso(sub.current_period_end):null,ending:sub?.cancel_at_period_end??false}));
   }
 }
 if(row.sub){
   const s=await stripe.subscriptions.retrieve(row.sub,{expand:['latest_invoice']});
   if(s.metadata.directory!==who)throw Error('Abonnement non reconnu');
   const ended=['canceled','incomplete_expired'].includes(s.status);
   const paid=s.status==='active'&&typeof s.latest_invoice==='object'&&s.latest_invoice?.paid&&s.items.data[0]?.price.unit_amount===490;
   check(await bills().update({sub:ended?null:s.id,paid_until:ended?null:paid?iso(s.current_period_end):row.paid_until,cancelling:s.cancel_at_period_end,checked:new Date().toISOString()}).eq('owner_id',who).eq('sub',s.id));
 }
}
Deno.serve(async req=>{
 const origin=req.headers.get('Origin');
 const headers={'Access-Control-Allow-Origin':origin==='https://place-local.fr'?origin:root,'Access-Control-Allow-Headers':'authorization, apikey, x-client-info, content-type','Access-Control-Allow-Methods':'POST, OPTIONS','Content-Type':'application/json','Cache-Control':'no-store'};
 const send=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers});
 if(req.method==='OPTIONS')return new Response('ok',{headers});
 if(req.method!=='POST')return send({},405);
 try{
  const {ticket,action,revision}=await req.json();
  if(ticket){
    if(check(await db.rpc('pl_directory_take_nonce',{token:ticket}))!==true)return send({},403);
    const cutoff=new Date(Date.now()+900000).toISOString(),prior=new Date(Date.now()-21600000).toISOString();
    const rows=check(await bills().select('*').or('pending.not.is.null,and(sub.not.is.null,or(paid_until.lt.'+cutoff+',checked.lt.'+prior+'))').order('checked',{nullsFirst:true}).limit(40));
    let failures=0;
    for(const row of rows){
      try{await refresh(row)}catch{failures++}
      check(await bills().update({checked:new Date().toISOString()}).eq('owner_id',row.owner_id));
    }
    return send({failures},failures?502:200);
  }
  const jwt=req.headers.get('Authorization')?.match(/^Bearer (.+)$/i)?.[1];
  if(!jwt)return send({},401);
  const {data:{user},error}=await db.auth.getUser(jwt);
  if(error||!user)return send({},401);
  const id=user.id;
  const get=async()=>check(await bills().select('*').eq('owner_id',id).maybeSingle());
  let row=await get();
  if(!row)return send({error:'Envoyez d’abord votre demande.'},403);
  if(row.pending||row.sub)await refresh(row);
  row=await get();
  if(action==='remove'){
    if(typeof revision!=='string'||row.pending||row.reserved_until&&Date.parse(row.reserved_until)>Date.now())return send({error:'Terminez le paiement en cours ou attendez son expiration.'},409);
    const {data:files,error}=await db.rpc('pl_remove_own_directory',{who:id,revision});
    if(error)return send({error:'La fiche a changé ou un paiement est en cours. Actualisez votre compte.'},409);
    let cleanup=true;
    if(files?.length){
      try{
        const paths=files.filter((f:string)=>/^[a-f0-9-]{36}\.webp$/.test(f)).map((f:string)=>id+'/'+f);
        const removed=await db.storage.from('annuaire').remove(paths);
        cleanup=!removed.error;
      }catch{cleanup=false}
    }
    return send({ok:true,cleanup});
  }
  if(action==='sync')return send({ok:true});
  if(action==='cancel'&&row.sub){
    const sub=await stripe.subscriptions.update(row.sub,{cancel_at_period_end:true});
    check(await bills().update({cancelling:sub.cancel_at_period_end}).eq('owner_id',id).eq('sub',row.sub));
    return send({ok:true});
  }
  if(!["week","boost"].includes(action))return send({},400);
  const k:Kind=action;
  const profile=check(await db.from('profiles').select('approval_status,account_type,professional_paid_at,is_ambassador').eq('id',id).single());
  const listing=check(await db.from('pl_directory').select('state').eq('owner_id',id).single());
  if(profile.account_type!=='professionnel'||profile.approval_status!=='approved'||!(profile.professional_paid_at||profile.is_ambassador)||listing.state!=='approved')return send({error:'Validation requise.'},403);
  if(row.pending){
    const s=await stripe.checkout.sessions.retrieve(row.pending);
    if(row.kind===k&&s.status==='open')return send({url:s.url});
    return send({error:'Une autre session est en cours. Terminez-la ou attendez son expiration.'},409);
  }
  if(Date.parse(row.boost_until)>Date.now())return send({error:'Boost déjà actif.'},409);
  const token=crypto.randomUUID();
  let lock=bills().update({reserved:token,reserved_until:new Date(Date.now()+90000).toISOString()}).eq('owner_id',id).is('pending',null).or('reserved_until.is.null,reserved_until.lt.'+new Date().toISOString());
  lock=lock.or('boost_until.is.null,boost_until.lte.'+new Date().toISOString());
  if(!check(await lock.select('owner_id')).length)return send({error:'Réessayez dans quelques instants.'},409);
  const metadata={directory:id,plan:k};
  const session=await stripe.checkout.sessions.create({
    mode:'payment',payment_method_types:['card'],customer_email:user.email,metadata,
    line_items:[{quantity:1,price_data:{currency:'eur',unit_amount:prices[k],product_data:{name:labels[k]}}}],
    expires_at:Math.floor(Date.now()/1000)+2100,
    success_url:root+'/mon-compte.html?annuaire=ok#annuaire-pro',
    cancel_url:root+'/mon-compte.html#annuaire-pro'
  },{idempotencyKey:token});
  try{
    check(await bills().update({pending:session.id,kind:k,pending_until:iso(session.expires_at),reserved:null,reserved_until:null,checked:null}).eq('owner_id',id).eq('reserved',token).select('owner_id').single());
  }catch(err){await stripe.checkout.sessions.expire(session.id);throw err}
  return send({url:session.url});
 }catch(e){console.error('Annuaire',e?.code||e?.type||'échec');return send({error:'Opération indisponible. Vérifiez votre espace avant de réessayer.'},502)}
});
