import {createClient} from 'npm:@supabase/supabase-js@2';
Deno.serve(async req=>{
 const origin=req.headers.get('origin')||'';
 const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS','Vary':'Origin'};
 if(!['https://place-local.fr','https://www.place-local.fr'].includes(origin)) return new Response(null,{status:403});
 if(req.method==='OPTIONS')return new Response(null,{headers});
 const reply=(status:number)=>Response.json({ok:status===200},{headers,status});
 const token=req.headers.get('Authorization');
 if(req.method!=='POST'||!token?.startsWith('Bearer '))return reply(403);
 try{
 const url=Deno.env.get('SUPABASE_URL')!;
 const caller=createClient(url,Deno.env.get('SUPABASE_ANON_KEY')!,{global:{headers:{Authorization:token}},auth:{persistSession:false}});
 const {target,action,seconds}=await req.json();
 if(typeof target!=='string'||!/^[a-f0-9-]{36}$/i.test(target))return reply(400);
 const {data,error}=await caller.rpc('pl_members',{target});
 const member=data?.members?.[0];
 if(error||member?.id!==target||member.locked!==false)return reply(403);
 let duration;
 if(action==='release')duration='none';
 else if(action==='permanent')duration='1752000h';
 else if(action==='temporary'&&Number.isSafeInteger(seconds)&&seconds>=60&&seconds<=315360000)duration=seconds+'s';
 else return reply(400);
 const admin=createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}});
 const result=await admin.auth.admin.updateUserById(target,{ban_duration:duration});
 return reply(result.error?502:200);
 }catch{return reply(400)}
});
