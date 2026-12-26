from playwright.sync_api import sync_playwright
from pathlib import Path
with sync_playwright() as pw:
 b=pw.chromium.launch()
 for width in [360,768,1280]:
  p=b.new_page(viewport=dict(width=width,height=820))
  p.set_content('<meta name="viewport" content="width=device-width, initial-scale=1"><div id="growData"></div>')
  p.add_script_tag(path='assets/pilotage.js')
  p.add_style_tag(path='assets/parcours.css');p.add_style_tag(path='assets/growth.css')
  p.evaluate("""()=>{window.calls=[];window.plPilotage({rpc:async(n,args)=>{calls.push([n,args]);return {data:{registrations:2,pro:1,sales:1,elsewhere:0,revenue:899,areas:[],refs:[{child:'b',sponsor:'a',first_sale:'c',total:3,spent:1,balance:2,stage:'waiting',invited:'<img onerror=alert()>',referrer:'Test'}]}}}},document.querySelector('#growData'))}""")
  p.click('summary')
  p.wait_for_selector('text=8.99 €',timeout=3000);assert p.locator('img').count()==0
  p.select_option('#pilotage select','0')
  p.fill('[aria-label=Début]','2026-12-01')
  p.fill('[aria-label="Fin incluse"]','2026-12-25')
  p.click('#pilotage button:has-text("Actualiser")')
  p.click('summary:has-text("Test")')
  p.on('dialog',lambda a:a.accept());p.click('button:has-text("Suspendre")')
  assert p.evaluate("calls.some(c=>c[0]==='pl_review_ref'&&c[1].p_action==='hold')")
  assert p.evaluate('document.documentElement.scrollWidth')<=width
  print(width,'admin OK')
  p.close()
