import { createClient } from "npm:@supabase/supabase-js@2";
const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}});
const b64=(b:ArrayBuffer)=>btoa(String.fromCharCode(...new Uint8Array(b))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const encode=(v:unknown)=>b64(new TextEncoder().encode(JSON.stringify(v)).buffer);
const algorithms={name:'ECDSA',namedCurve:'P-256'};
async function keys(){
 const k=await crypto.subtle.generateKey(algorithms,true,['sign','verify']) as CryptoKeyPair;
 return {pub:b64(await crypto.subtle.exportKey('raw',k.publicKey)),priv:await crypto.subtle.exportKey('jwk',k.privateKey)}
}
async function send(to:string,priv:JsonWebKey,pub:string){
 const url=new URL(to);
 if(!['fcm.googleapis.com','updates.push.services.mozilla.com','web.push.apple.com'].includes(url.hostname)||url.protocol!=='https:'||url.port||url.username||url.password||url.search||url.hash||!/^\/(?:fcm\/send|wp|wpush\/v[12]|Q|push)\/[a-zA-Z0-9_:-]{20,1500}$|^\/[a-zA-Z0-9_-]{20,1500}$/.test(url.pathname))return 400;
 const key=await crypto.subtle.importKey('jwk',priv,algorithms,false,['sign']);
 const token=encode({typ:'JWT',alg:'ES256'})+'.'+encode({aud:url.origin,exp:Math.floor(Date.now()/1000)+3600,sub:'mailto:placelocal@proton.me'});
 const sig=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},key,new TextEncoder().encode(token));
 const res=await fetch(url,{method:'POST',redirect:'error',headers:{Authorization:'vapid t='+token+'.'+b64(sig)+', k='+pub,TTL:'1800',Urgency:'normal'},body:new Uint8Array(0),signal:AbortSignal.timeout(6000)});
 await res.body?.cancel();return res.status
}
// Only a single-use ticket issued by the database can authorize a delivery.
// Endpoints and keys are obtained server-side, never from the HTTP request.
Deno.serve(async req=>{
 try{
 if(req.method!=='POST'||!req.body||Number(req.headers.get('content-length')||9999)>160)return new Response(null,{status:400});
 const {ticket}=await req.json();
 if(typeof ticket!=='string'||!/^([a-f0-9]{8})-([a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(ticket))return new Response(null,{status:403});
 const {data,error}=await db.rpc('pl_push_take',{p_ticket:ticket});
 if(error||!data)return new Response(null,{status:403});
 if(data.init){
 const k=await keys();
 const saved=await db.rpc('pl_push_init',{p_public:k.pub,p_private:k.priv});
 if(saved.error)throw Error()
 }else{
 const result=await send(data.to,data.priv,data.pub);
 await db.rpc('pl_push_result',{p_device:data.device,p_status:result});
 if(result>=300&&![404,410].includes(result))return new Response(null,{status:502})
 }
 return new Response(null,{status:204})
 }catch{return new Response(null,{status:500})}
});
