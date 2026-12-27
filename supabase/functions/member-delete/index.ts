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
 const {target,email}=await req.json();
 if(typeof target!=='string'||typeof email!=='string')return reply(400);
 const {data:photos,error}=await caller.rpc('pl_member_removal_files',{target,expected_email:email});
 if(error||!Array.isArray(photos))return reply(403);
 let cleaned=true;
 try{
   const admin=createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}});
   // Soft removal triggers anonymisation, preserving payments and conversation history.
   const removed=await admin.auth.admin.deleteUser(target,true);
   if(removed.error)return reply(409);
   try{
   for(let i=0;i<photos.length;i+=100){
     const paths=photos.slice(i,i+100);
     if(paths.some((path:string)=>!path.startsWith(target+'/')||path.includes('..'))){cleaned=false;continue}
     const result=await admin.storage.from('listing-photos').remove(paths);
     if(result.error)cleaned=false;
   }
   }catch{cleaned=false}
 }catch{return reply(502)}
 return Response.json({ok:true,cleaned},{headers});
 }catch{return reply(400)}
});