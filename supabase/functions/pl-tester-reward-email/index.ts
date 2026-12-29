import postgres from "npm:postgres@3.4.7";
const DB_URL = Deno.env.get("SUPABASE_DB_URL");
if (!DB_URL) throw new Error("Missing database connection");
const sql = postgres(DB_URL, {max:1, prepare:false, ssl:"require", connect_timeout:8, idle_timeout:10});
const API = "https://api.resend.com";
const FROM = "Place Local <bonjour@place-local.fr>";
const OWNER = "placelocal@proton.me";
const SECRET = "pl_match_email_resend_v1";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@,;<>\\/]+@[^\s@,;<>\\/]+\.[^\s@,;<>\\/]+$/;
const MAX_RUN_MS = 80000;
const response = (n, data) => Response.json(data, {status:n,headers:{"Cache-Control":"no-store"}});
class Stop extends Error { constructor(code) { super(code); this.code=code; } }
const fail = code => { throw new Stop(code); };
const codeOf = e => e instanceof Stop ? e.code : "internal_error";
let lastRequest = 0;
async function api(key,path,method="GET",body=null,idempotencyKey=null) {
  const wait = Math.max(0,200-(Date.now()-lastRequest));
  if(wait) await new Promise(r=>setTimeout(r,wait));
  lastRequest=Date.now();
  const headers={"Authorization":"Bearer "+key,"Accept":"application/json"};
  if(body) headers["Content-Type"]="application/json";
  if(idempotencyKey) headers["Idempotency-Key"]=idempotencyKey;
  let r;
  try {
    r=await fetch(API+path,{method,headers,body:body?JSON.stringify(body):undefined,redirect:"error",signal:AbortSignal.timeout(8000)});
  } catch { fail("resend_network"); }
  let json;
  try { json=await r.json(); } catch { fail("resend_invalid_response"); }
  return {status:r.status,json};
}
function errorCode(r) {
  if(r.status===429) return "resend_quota_or_rate";
  if(r.status===401||r.status===403) return "resend_refused";
  if(r.status>=500) return "resend_unavailable";
  return "resend_unexpected";
}
function isAbsent(r,kind) {
  if(r.status!==404||!r.json||typeof r.json!=="object") return false;
  const name=r.json.name??r.json.error;
  const msg=typeof r.json.message==="string"?r.json.message:"";
  return (name==="not_found"||name==="resource_not_found")&&
    new RegExp("(?:\\b"+kind+"\\b.{0,80}(?:not found|does not exist|not exist)|(?:not found|does not exist).{0,80}\\b"+kind+"\\b)","i").test(msg);
}
async function available(key) {
  const r=await api(key,"/usage");
  if(r.status!==200) fail(errorCode(r));
  const d=r.json?.emails?.daily,m=r.json?.emails?.monthly;
  if(!d||!m||!Number.isSafeInteger(d.used)||!Number.isSafeInteger(m.used)||d.used<0||m.used<0) fail("quota_unknown");
  // Fail closed on any plan change; never use paid overage.
  if(d.limit!==100||m.limit!==3000) fail("free_plan_not_verified");
  return Math.min(100-d.used,3000-m.used);
}
async function contactAllowed(key,address) {
  const segment=encodeURIComponent(address);
  const c=await api(key,"/contacts/"+segment);
  if(c.status===200) {
    if(c.json?.object!=="contact" || typeof c.json?.unsubscribed!=="boolean" ||
       typeof c.json?.email!=="string" || c.json.email.toLowerCase()!==address.toLowerCase()) fail("contact_unknown");
    if(c.json.unsubscribed===true||c.json.blocked===true||c.json.suppressed===true) return false;
    if((c.json.blocked!==undefined&&c.json.blocked!==false)||(c.json.suppressed!==undefined&&c.json.suppressed!==false)) fail("contact_unknown");
  } else if(!isAbsent(c,"contact")) fail(c.status===404?"contact_unknown":errorCode(c));
  const s=await api(key,"/suppressions/"+segment);
  if(s.status===200) {
    if(s.json?.object!=="suppression" || typeof s.json?.email!=="string" || s.json.email.toLowerCase()!==address.toLowerCase()) fail("suppression_unknown");
    return false;
  }
  if(!isAbsent(s,"suppression")) fail(s.status===404?"suppression_unknown":errorCode(s));
  return true;
}
async function loadKey() {
  const rows=await sql.unsafe("SELECT decrypted_secret AS value FROM vault.decrypted_secrets WHERE name=$1",[SECRET]);
  if(rows.length!==1||typeof rows[0].value!=="string"||!/^re_[A-Za-z0-9_-]+$/.test(rows[0].value)) fail("resend_secret_missing");
  return rows[0].value;
}

const SUBJECT="Bravo ! Vos avantages testeur Place Local + sont disponibles";
const TEXT="Bonjour,\n\nBravo et merci de participer aux tests de Place Local ! 🎉\n\nPour vous remercier de votre aide, nous vous avons offert :\n• le badge Membre Place Local + ;\n• 4 boosts gratuits de 7 jours pour vos annonces.\n\nPour utiliser un boost, connectez-vous à votre compte, ouvrez « Mes annonces », puis choisissez « Utiliser un boost offert » sur une annonce publiée. Vous choisissez quand activer chaque crédit ; aucun paiement ni abonnement ne sera déclenché. Votre badge reste visible après l’utilisation de vos crédits.\n\nAccéder à mes annonces : https://www.place-local.fr/mon-compte.html#annonces\n\nMerci de faire grandir Place Local avec nous !\nÀ très vite,\nL’équipe Place Local\n\nVous recevez ce message à la suite de l’attribution de votre offre testeur.";
const HTML="<!doctype html><html lang=\"fr\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"><title>Bravo ! Vos avantages testeur Place Local + sont disponibles</title></head><body style=\"margin:0;background:#f7f5f2;font:16px/1.6 Arial,sans-serif;color:#191919\"><table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\"><tr><td align=\"center\" style=\"padding:24px 12px\"><table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"max-width:560px;background:#fff;border-radius:20px;overflow:hidden;border:1px solid #e8e4de\"><tr><td style=\"padding:24px 28px;border-top:6px solid #ff6b10\"><strong style=\"font-size:23px\">Place <span style=\"color:#a63e00\">Local</span></strong><p style=\"font-size:12px;color:#68635e;margin:3px 0 24px\">L'électroménager d'occasion, près de chez vous.</p><h1 style=\"font-size:27px;line-height:1.2;margin:0 0 14px\">Bravo et merci de participer aux tests de Place Local ! 🎉</h1><p>Pour vous remercier de votre aide, votre compte bénéficie de ces avantages :</p><div style=\"background:#fff1e9;border:1px solid #ffd1b6;border-radius:14px;padding:18px\"><p style=\"margin:0 0 8px;font-weight:bold;color:#803300\">★ Membre Place Local +</p><p style=\"font-weight:bold;font-size:23px;margin:0\">4 boosts gratuits</p><p style=\"margin:0\">7 jours par boost</p></div><p>Connectez-vous à votre compte, ouvrez <strong>Mes annonces</strong>, puis choisissez <strong>Utiliser un boost offert</strong> sur une annonce publiée.</p><p>Vous choisissez quand activer chaque crédit. Aucun paiement ni abonnement ne sera déclenché. Votre badge reste visible après l’utilisation de vos crédits.</p><p style=\"margin:28px 0\"><a href=\"https://www.place-local.fr/mon-compte.html#annonces\" style=\"display:inline-block;background:#ff6b10;color:#191919;text-decoration:none;padding:13px 22px;border-radius:10px;font-weight:bold\">Accéder à mes annonces</a></p><p>Merci de faire grandir Place Local avec nous !<br>À très vite,<br><strong>L’équipe Place Local</strong></p><hr style=\"border:0;border-top:1px solid #e8e4de\"><p style=\"font-size:12px;color:#69625d;margin-bottom:0\">Vous recevez ce message à la suite de l’attribution de votre offre testeur.</p></td></tr></table></td></tr></table></body></html>";
async function eligible(job,address) {
  const rows=await sql.unsafe("SELECT count(*)::int AS count FROM pl_internal.tester_reward_delivery d JOIN pl_internal.tester_rewards t ON t.member=d.member JOIN auth.users u ON u.id=d.member JOIN public.profiles p ON p.id=d.member WHERE d.job_id=$1::uuid AND d.state='reserved' AND u.email=$2 AND pl_internal.eligible(d.member) AND p.approval_status='approved' AND NOT EXISTS(SELECT 1 FROM pl_internal.tester_mail_optout o WHERE o.member=d.member) AND EXISTS(SELECT 1 FROM pl_internal.tester_mail_control c WHERE c.singleton AND c.enabled AND c.approved_at IS NOT NULL)",[job,address]);
  if(rows.length!==1||![0,1].includes(rows[0].count)) fail("eligibility_unknown");
  return rows[0].count===1;
}
async function reserve(){
  return await sql.begin(async db=>{
    const rows=await db.unsafe("SELECT d.job_id,u.email AS address FROM pl_internal.tester_reward_delivery d JOIN auth.users u ON u.id=d.member WHERE d.state='pending' AND EXISTS(SELECT 1 FROM pl_internal.tester_mail_control c WHERE c.singleton AND c.enabled AND c.approved_at IS NOT NULL) ORDER BY d.created_at,d.job_id LIMIT 1 FOR UPDATE OF d SKIP LOCKED");
    if(!rows.length)return null;
    const m=rows[0];
    if(rows.length!==1||typeof m.job_id!=="string"||!UUID.test(m.job_id))fail("reservation_unknown");
    await db.unsafe("UPDATE pl_internal.tester_reward_delivery SET state='reserved',reserved_at=clock_timestamp() WHERE job_id=$1::uuid AND state='pending'",[m.job_id]);
    return m;
  });
}
async function finish(job,state,code){
  await sql.unsafe("UPDATE pl_internal.tester_reward_delivery SET state=$2,result_code=$3,finished_at=clock_timestamp() WHERE job_id=$1::uuid AND state='reserved'",[job,state,code]);
}
async function status(code,pause=false){
  await sql.unsafe("UPDATE pl_internal.tester_mail_control SET last_result=$1,enabled=case when $2::boolean then false else enabled end WHERE singleton",[code,pause]);
}
Deno.serve(async req=>{
  if(req.method!=="POST")return response(405,{status:"method"});
  let ticket;
  try{
    const raw=await req.text();
    if(raw.length>200)return response(400,{status:"invalid"});
    ticket=JSON.parse(raw)?.ticket;
    if(typeof ticket!=="string"||!UUID.test(ticket))return response(401,{status:"unauthorized"});
  }catch{return response(400,{status:"invalid"});}
  let run=null,job=null;
  try{
    const claimed=await sql.unsafe("UPDATE pl_internal.tester_mail_runs SET state='running' WHERE ticket_hash=sha256(convert_to($1,'UTF8')) AND state='queued' AND expires_at>clock_timestamp() AND EXISTS(SELECT 1 FROM pl_internal.tester_mail_control WHERE singleton AND enabled AND approved_at IS NOT NULL) RETURNING run_id",[ticket]);
    if(claimed.length!==1)return response(401,{status:"unauthorized"});
    run=claimed[0].run_id;
    const key=await loadKey(),start=Date.now();
    let processed=0;
    for(let i=0;i<5&&Date.now()-start<MAX_RUN_MS-35000;i++){
      const enabled=await sql.unsafe("SELECT enabled FROM pl_internal.tester_mail_control WHERE singleton");
      if(enabled.length!==1||enabled[0].enabled!==true)break;
      if(await available(key)<1){
        await status("quota_wait");
        await sql.unsafe("UPDATE pl_internal.tester_mail_runs SET state='done' WHERE run_id=$1::uuid",[run]);
        return response(200,{status:"quota_wait",processed});
      }
      const m=await reserve();
      if(!m)break;
      job=m.job_id;
      if(typeof m.address!=="string"||m.address.length>254||!EMAIL.test(m.address)||!await eligible(job,m.address)){
        await finish(job,"skipped","ineligible");job=null;continue;
      }
      if(!await contactAllowed(key,m.address)){
        await finish(job,"skipped","contact_opt_out");job=null;continue;
      }
      // Confirm consent/owner approval again after provider checks; never re-subscribe.
      if(!await eligible(job,m.address)){
        await finish(job,"skipped","ineligible");job=null;continue;
      }
      if(await available(key)<1){
        // No API send attempted; return reservation to pending with its same key.
        await sql.unsafe("UPDATE pl_internal.tester_reward_delivery SET state='pending',reserved_at=null WHERE job_id=$1::uuid AND state='reserved'",[job]);
        job=null;await status("quota_wait");break;
      }
      if(!await eligible(job,m.address)){
        await finish(job,"skipped","ineligible");job=null;continue;
      }
      const sent=await api(key,"/emails","POST",{to:[m.address],from:FROM,reply_to:[OWNER],subject:SUBJECT,text:TEXT,html:HTML},job);
      if(sent.status<200||sent.status>=300)fail(errorCode(sent));
      if(typeof sent.json?.id!=="string"||!UUID.test(sent.json.id))fail("resend_confirmation_unknown");
      await finish(job,"sent","sent");job=null;processed++;
    }
    await sql.unsafe("UPDATE pl_internal.tester_mail_runs SET state='done' WHERE run_id=$1::uuid",[run]);
    if(processed>0)await status("sent");
    return response(200,{status:"done",processed});
  }catch(e){
    const code=codeOf(e);
    try{
      if(job)await finish(job,"review",code);
      if(run){await status(code,true);await sql.unsafe("UPDATE pl_internal.tester_mail_runs SET state='failed' WHERE run_id=$1::uuid",[run]);}
    }catch{}
    return response(500,{status:"paused"});
  }
});
