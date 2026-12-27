import {createClient} from 'npm:@supabase/supabase-js@2';
Deno.serve(async req=>{
 const origin=req.headers.get('origin')||'';
 if(!['https://place-local.fr','https://www.place-local.fr'].includes(origin))return new Response(null,{status:403});
 const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS','Cache-Control':'no-store','Vary':'Origin'};
 if(req.method==='OPTIONS')return new Response(null,{headers});
 const reply=(status:number)=>Response.json({ok:status===200},{headers,status});
 const token=req.headers.get('Authorization');
 if(req.method!=='POST'||!token?.startsWith('Bearer '))return reply(403);
 try{
  const {target,confirmation,expectedEmail}=await req.json();
  if(confirmation!=='SUPPRIMER'||typeof target!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(target))return reply(400);
  const url=Deno.env.get('SUPABASE_URL')!;
  const caller=createClient(url,Deno.env.get('SUPABASE_ANON_KEY')!,{global:{headers:{Authorization:token}},auth:{persistSession:false}});
  // pl_members checks an active admin, second factor and live session; locked includes the caller.
  const {data,error}=await caller.rpc('pl_members',{target});
  const m=data?.members?.[0];
  if(error||m?.id!==target||m.locked!==false||!m.email||m.email!==expectedEmail)return reply(403);
  const service=createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}});
  // A hard delete would cascade into payments and conversations. Never retry as hard delete.
  const result=await service.auth.admin.deleteUser(target,true);
  return reply(result.error?409:200);
 }catch{return reply(400)}
});
