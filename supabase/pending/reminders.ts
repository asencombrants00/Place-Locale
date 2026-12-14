// Ne pas déployer tant que l'expéditeur et le texte ne sont pas validés.
import {createClient} from 'npm:@supabase/supabase-js@2';
const url=Deno.env.get('SUPABASE_URL')!;
const db=createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
Deno.serve(async req=>{
 const token=new URL(req.url).searchParams.get('unsubscribe');
 if(token && /^[0-9a-f-]{36}$/.test(token)){
   if(req.method!=='POST')return new Response('Utilisez le lien de désinscription dans vos préférences de compte.');
   const {error}=await db.rpc('pl_unsubscribe_reminder',{key_id:token});
   return new Response(null,{status:error?503:204});
 }
 const key=Deno.env.get('PL_REMINDER_SECRET');
 const from=Deno.env.get('PL_VERIFIED_SENDER');
 const html=Deno.env.get('PL_APPROVED_REMINDER_HTML');
 const api=Deno.env.get('RESEND_API_KEY');
 if(!key||!from||!html||!api||req.method!=='POST'||req.headers.get('authorization')!=='Bearer '+key)return new Response(null,{status:403});
 const {data,error}=await db.rpc('pl_claim_reminders');
 if(error)return new Response(null,{status:503});
 let failed=0;
 for(const row of data){
   const unsubscribe=url+'/functions/v1/reminders?unsubscribe='+row.unsubscribe_key;
   const response=await fetch('https://api.resend.com/emails',{
     method:'POST',headers:{Authorization:'Bearer '+api,'Content-Type':'application/json','Idempotency-Key':row.delivery_key},
     body:JSON.stringify({from:'Place Locale <'+from+'>',to:[row.recipient],subject:'Vous nous manquez !',html:html+'<p><a href="https://www.place-local.fr/mon-compte.html#parametres">Gérer mes rappels et me désinscrire</a></p>',headers:{'List-Unsubscribe':'<'+unsubscribe+'>','List-Unsubscribe-Post':'List-Unsubscribe=One-Click'}})
   }).catch(()=>null);
   if(!response?.ok)failed++;
   await new Promise(resolve=>setTimeout(resolve,600));
 }
 return Response.json({processed:data.length,failed},{status:failed?502:200});
});
