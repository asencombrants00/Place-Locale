import assert from 'node:assert/strict';
import fs from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
let handler,sends=0,updates=0,owner=false,valid=false,link,params;
const target='12345678-4321-4321-4321-123456789012',expected='mock@example.invalid';
globalThis.Deno={env:{get:()=>''},serve:f=>handler=f};
globalThis.createClient=()=>({rpc:async()=>({data:owner?{guests:[{id:target,email:expected}]}:null}),auth:{admin:{updateUserById:async(id,body)=>{updates++;params={id,body};return {data:{user:{id,is_anonymous:false,email_confirmed_at:'time',email:expected}}}}}}});
globalThis.postgres=()=>async(parts,...vals)=>{
 const sql=parts.join('?');
 if(sql.includes('decrypted_secret'))return [{value:'mock'}];
 if(sql.includes('issued_at=now()')){valid=true;return [{address:expected,handle:'test',titles:'Test'}]}
 if(sql.includes('used_at=now()')&&valid&&vals[0]===link){valid=false;return [{id:target,address:expected}]}
 return [];
};
globalThis.fetch=async(_,options)=>{sends++;link=JSON.parse(options.body).text.split('activation.html#')[1].split('\n')[0];return new Response('{}')};
const code=fs.readFileSync('supabase/functions/profile-activation/index.ts','utf8').replace(/^import .*$/gm,'');
await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(code)).toString('base64'));
const submit=async body=>(await handler(new Request('https://localhost',{method:'POST',headers:{origin:'https://www.place-local.fr',authorization:'Bearer mock','content-type':'application/json'},body:JSON.stringify(body)}))).status;
const invite={action:'invite',target,expected};
assert.equal(await submit(invite),403);owner=true;
assert.equal(await submit({...invite,expected:'other@example.invalid'}),403);assert.equal(sends,0);
assert.equal(await submit(invite),200);assert.equal(sends,1);assert.equal(updates,0);
const activate={action:'activate',token:link,accepted:true,password:'ExampleTest!8'};
assert.equal(await submit({...activate,accepted:false}),400);
assert.equal(await submit({...activate,token:'a'.repeat(72)}),409);
assert.equal(await submit({...activate,password:'a'}),400);
assert.equal(updates,0);
assert.equal(await submit(activate),200);assert.equal(params.id,target);assert.equal(params.body.email,expected);
assert.equal(await submit(activate),409);assert.equal(updates,1);
console.log('PASS mock only');
