import {createClient} from 'npm:@supabase/supabase-js@2';
import postgres from 'npm:postgres@3.4.7';
const env=(key:string)=>Deno.env.get(key)!;
const url=env('SUPABASE_URL');
const db=postgres(env('SUPABASE_DB_URL'),{max:1,prepare:false,ssl:'require',connect_timeout:8,idle_timeout:10});
const config={auth:{persistSession:false,autoRefreshToken:false}};
Deno.serve(async req=>{
 const origin=req.headers.get('origin')||'';
 if(!['https://www.place-local.fr','https://place-local.fr'].includes(origin))return new Response(null,{status:403});
 const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS','Vary':'Origin','Cache-Control':'no-store'};
 const reply=(status:number)=>Response.json({ok:status===200},{headers,status});
 if(req.method==='OPTIONS')return new Response(null,{headers});
 if(req.method!=='POST'||!req.headers.get('content-type')?.includes('application/json'))return reply(400);
 try{
  const {action,target,token,password,accepted,expected}=await req.json();
  if(action==='invite'){
   const authorization=req.headers.get('authorization');
   if(!authorization?.startsWith('Bearer ')||typeof target!=='string'||!/^[a-f0-9-]{36}$/.test(target))return reply(403);
   const caller=createClient(url,env('SUPABASE_ANON_KEY'),{...config,global:{headers:{Authorization:authorization}}});
   const {data,error}=await caller.rpc('pl_admin_guest_profiles');
   if(error||!data?.guests?.some((g:{id:string,email:string})=>g.id===target&&g.email===expected))return reply(403);
   const code=crypto.randomUUID()+crypto.randomUUID();
   const [key]=await db`select decrypted_secret as value from vault.decrypted_secrets where name='pl_match_email_resend_v1'`;
   if(!key?.value)return reply(503);
   const [row]=await db`update pl_internal.profile_activations a set issued_at=now(),used_at=null,
    token_hash=sha256(convert_to(${code}::text,'UTF8'))
    from pl_internal.activatable_profiles v where v.id=a.member and v.id=${target}::uuid and v.address=lower(trim(${expected}::text))
    and (a.issued_at is null or a.issued_at<now()-interval '30 minutes')
    returning v.address,v.handle,v.titles`;
   if(!row)return reply(409);
   const link='https://www.place-local.fr/activation.html#'+code;
   const text=['Bonjour,','Un administrateur de Place Local propose de rattacher cette adresse au profil @'+row.handle+'.',
     'Annonce associée : '+(row.titles||'aucune annonce publique'),
     'Si vous reconnaissez ce profil et son contenu, choisissez votre mot de passe dans les 30 minutes en ouvrant ce lien.',link,
     'Si ce profil ne vous appartient pas, ignorez ce message. Aucun accès ne sera créé. Ne partagez jamais ce lien.'].join('\n\n');
   const res=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+key.value,'Content-Type':'application/json'},
    body:JSON.stringify({from:'Place Local <bonjour@place-local.fr>',to:[row.address],subject:'Confirmez votre profil Place Local',text})});
   if(!res.ok){
    await db`update pl_internal.profile_activations set token_hash=null where member=${target}::uuid and token_hash=sha256(convert_to(${code}::text,'UTF8'))`;
    return reply(502);
   }
   return reply(200);
  }
  if(action!=='activate'||typeof token!=='string'||!/^[a-f0-9-]{72}$/.test(token)||accepted!==true||
    typeof password!=='string'||password.length<12||new TextEncoder().encode(password).length>72||
    !/[A-Z]/.test(password)||!/[a-z]/.test(password)||!/[0-9]/.test(password)||!/[!@#$%^&*]/.test(password))return reply(400);
  const [user]=await db`update pl_internal.profile_activations a set token_hash=null,used_at=now()
    from pl_internal.activatable_profiles v where v.id=a.member and a.used_at is null and a.issued_at>now()-interval '30 minutes'
    and a.token_hash=sha256(convert_to(${token}::text,'UTF8')) returning v.id,v.address`;
  if(!user)return reply(409);
  const admin=createClient(url,env('SUPABASE_SERVICE_ROLE_KEY'),config);
  const {data,error}=await admin.auth.admin.updateUserById(user.id,{email:user.address,email_confirm:true,password,
    app_metadata:{place_local_demo:false}});
  if(error||data?.user?.id!==user.id||data.user.is_anonymous!==false||!data.user.email_confirmed_at||data.user.email!==user.address)return reply(503);
  return reply(200);
 }catch{return reply(503)}
});
