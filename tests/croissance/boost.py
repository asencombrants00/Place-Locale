"""Tester le choix avant publication hors réseau, sans ouvrir de session Stripe."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os

with sync_playwright() as pw:
 options={'executable_path':os.environ['CHROME_PATH'],'args':['--no-sandbox','--disable-gpu']} if 'CHROME_PATH' in os.environ else {}
 b=pw.chromium.launch(**options)
 for w in [320,390,1280]:
  p=b.new_page(viewport={'width':w,'height':750},offline=True)
  p.set_content('<main></main>')
  p.add_style_tag(path='assets/choix-boost.css')
  p.add_script_tag(path='assets/choix-boost.js')
  p.evaluate("""()=>{window.credit=0;window.calls=[];window.client={rpc:async(n,a)=>{if(a)calls.push(a);return {data:credit}},functions:{invoke:async(n,a)=>{calls.push(a.body);return {data:{url:'https://checkout.stripe.com/test'}}}}};window.start=kind=>{window.result=plBoostStep.choose(client,{listing_kind:kind,title:'<i>Four</i>',city:'Vienne',price:40})}}""")
  for kind,choice in [('sale','free'),('sale','week'),('sale','month'),('wanted','urgent'),('sale','gift')]:
   p.evaluate('credit='+('2' if choice=='gift' else '0'))
   p.evaluate('start',kind)
   assert p.locator('[data-plan=urgent]').count()==int(kind=='wanted')
   assert p.locator('.boostSummary i').count()==0
   assert p.evaluate('plBoostChoice.scrollWidth===plBoostChoice.clientWidth')
   if choice!='free':p.click('[data-plan='+choice+']')
   p.click('#boostNext')
   assert p.evaluate('result')==choice
   p.evaluate('async c=>plBoostStep.activate(client,"local",c)',choice)
  assert p.evaluate('calls')==[{'listing_id':'local','payment_type':'boost','duration_days':7},{'listing_id':'local','payment_type':'boost','duration_days':30},{'listing_id':'local','payment_type':'urgent','duration_days':7},{'p_ad':'local'}]
  p.evaluate('client.rpc=async()=>({error:true});start("sale")')
  assert p.locator('.boostPlan').count()==0
  p.click('#boostNext')
  assert p.evaluate('result')=='free'
  print(w,'OK')
  p.close()
