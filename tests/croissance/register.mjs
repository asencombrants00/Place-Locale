import fs from 'node:fs';
import assert from 'node:assert/strict';
import {stripTypeScriptTypes} from 'node:module';
let handler,user;
globalThis.Deno={serve:f=>handler=f,env:{get:k=>'disabled'}};
globalThis.createClient=()=>({auth:{admin:{createUser:async x=>{user=x;return {data:{user:{id:'local'}}}}},resend:async()=>({})},rpc:async n=>n==='pl_admit'?{data:{status:'go',ticket:'test'}}:{}});
const code=fs.readFileSync('supabase/functions/register-account/index.ts','utf8').replace(/^import .*$/m,'');
await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(code)).toString('base64'));
for(const [kind,ref,confirm] of [['particulier',null,false],['particulier','invalid',false],['particulier','12345678-4321-4321-4321-123456789012',true],['professionnel',null,true]]){
 const res=await handler(new Request('https://localhost',{method:'POST',body:JSON.stringify({name:'Test',first_name:'Éva-Marie',last_name:kind==='particulier'?'':'Martin',phone:'06 00 00 00 00',postal_code:'38200',department:'Isère',terms_accepted:true,information_accuracy_confirmed:true,email:'mock@example.invalid',password:'AbcdeFGHi!1234',avatar:{kind:'avatar',preset:1},city:'Vienne',insee:'38544',trade:'depannage',publish_directory:true,presentation:'Atelier local de test',username:'local',account_type:kind,siret:'00000000000000',ref})}));
 assert.equal(res.status,200);assert.equal(user.user_metadata.first_name,'Éva-Marie');assert.equal(user.user_metadata.phone,'0600000000');assert.equal(user.user_metadata.last_name,kind==='particulier'?'':'Martin');assert.equal(user.email_confirm,!confirm);assert.equal(user.app_metadata?.place_invite,confirm&&ref?ref:undefined)
}
console.log('registration PASS')

for(const missing of ['first_name','phone','city','postal_code','department','insee','terms_accepted','information_accuracy_confirmed','username','email','password','avatar']){
 const body={first_name:'Éva',phone:'+33 6 00 00 00 00',city:'Vienne',postal_code:'38200',department:'Isère',insee:'38544',terms_accepted:true,information_accuracy_confirmed:true,username:'local',email:'mock@example.invalid',password:'AbcdeFGHi!1234',avatar:{kind:'avatar',preset:1},account_type:'particulier'};
 delete body[missing];user=null;
 const res=await handler(new Request('https://localhost',{method:'POST',body:JSON.stringify(body)}));
 assert.equal(res.status,400,missing);assert.equal(user,null);
}
console.log('required fields PASS')
