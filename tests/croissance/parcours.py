from playwright.sync_api import sync_playwright
from pathlib import Path
from urllib.parse import urlparse
import json
mock="""(()=>{
const ad={id:'11111111-1111-4111-8111-111111111111',status:'published',seller_id:'seller',price:25,listing_kind:'sale',title:'Test local',city:'Vienne',created_at:'2026-12-24'};
const user={id:'buyer',email_confirmed_at:'2026-12-21',user_metadata:{}};
const ses=()=>sessionStorage.testLogin?{user}:null;
const db={auth:{getUser:async()=>({data:{user:ses()?.user}}),getSession:async()=>({data:{session:ses()}}),onAuthStateChange(){},signInWithPassword:async()=>{sessionStorage.testLogin=1;return {data:{user}}}},
from(name){const rows=({listings:[ad],profiles:[{approval_status:'approved'}],pl_conversations:[{id:'cid',listing_id:ad.id,buyer_id:'buyer',seller_id:'seller',listing_title:'Test local'}]})[name]||[];const x=new Proxy({then(fn){return Promise.resolve({data:rows}).then(fn)},maybeSingle:async()=>({data:rows[0]||null})},{get(t,k){return t[k]||(()=>x)}});return x},
rpc:async n=>{if(n.startsWith('pl_send'))throw Error('send');return {data:n==='pl_start_conversation'?'cid':n==='pl_active'?true:[]}},
channel:()=>({on(){return this},subscribe(){return this}})};
window.supabase={createClient:()=>db};
})()"""
def serve(r):
 u=urlparse(r.request.url)
 if 'supabase-js' in u.path:return r.fulfill(body=mock,content_type='application/javascript')
 if u.hostname=="localhost" and (f:=Path("."+u.path+("index.html" if u.path.endswith("/") else ""))).is_file():return r.fulfill(path=f)
 r.abort()
mock=mock.replace("title:'Test local'","title:'Lave-linge',category:'Lavage',brand:'Samsung',postal_code:'38200'").replace('listings:[ad]',"listings:[ad,{...ad,id:'22222222-2222-4222-8222-222222222222',listing_kind:'wanted',city:'Marcilloles',postal_code:'38260'}]")
mock=mock.replace('const db={auth:',"""const db={functions:{invoke:async(n,b)=>{window.payload=b.body;return {data:{ok:true,needsConfirmation:true,confirmationSent:true}}}},auth:""").replace('return {data:n===','if(n==="pl_saved")return {data:{filters:[],watches:[],news:[]}};return {data:n===')
mock=mock.replace('sessionStorage.testLogin?','true?').replace("if(n===\"pl_saved\")","if(n==='pl_hub')return {data:{code:ad.id,total:2,credits:1,history:[]}};if(n==='pl_ad_report')return {data:{days:3,photos:1,favorites:2,talks:1}};if(n===\"pl_saved\")")
with sync_playwright() as pw:
 b=pw.chromium.launch()
 for w in [360,768,1280]:
  p=b.new_page(viewport=dict(width=w,height=820));p.route('**/*',serve);p.set_default_timeout(5500)
  errors=[]
  p.on('pageerror',lambda e: errors.append(str(e)))
  def go(s):
   p.goto('http://localhost/'+s);p.wait_for_load_state('domcontentloaded')
  go('deposer-une-annonce.html')
  p.fill('[name=title]','Lave-linge');p.fill('textarea[name=description]','Porte rayée');p.fill('[name=brand]','Test');p.click('.pl-quality button')
  assert 'Porte rayée' in p.input_value('dialog textarea')
  p.click('dialog button:has-text("Garder")');assert p.input_value('textarea[name=description]')=='Porte rayée'
  p.click('.pl-quality button');p.click('dialog button:has-text("Utiliser")');assert 'Test' in p.input_value('textarea[name=description]')
  go('annonce.html?id=11111111-1111-4111-8111-111111111111')
  p.click('[data-tools] button:has-text("Partager")');assert p.locator('dialog[open] a').count()==4
  assert p.evaluate("document.documentElement.scrollWidth")<=w
  p.keyboard.press('Escape')
  go('mon-compte.html')
  p.wait_for_selector('#plMember details')
  p.click('#parrainage summary');p.click('#parrainage button:has-text("Partager")')
  assert 'ref%3D' in p.locator('dialog[open] a').first.get_attribute('href')
  p.keyboard.press('Escape')
  p.evaluate("location.hash='annonces'")
  p.locator('summary:has-text("Statistiques et conseils")').first.click()
  p.wait_for_selector('text=2 favoris actuels')
  p.locator('button:has-text("Marquer comme vendu")').first.click()
  assert 'Félicitations' in p.inner_text('dialog[open]')
  assert p.evaluate("document.documentElement.scrollWidth")<=w
  print(w,'OK',errors,flush=True)
  p.close()
