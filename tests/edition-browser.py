import http.server, threading
from playwright.sync_api import sync_playwright
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),http.server.SimpleHTTPRequestHandler)
threading.Thread(target=server.serve_forever,daemon=True).start()
root='http://127.0.0.1:'+str(server.server_port)
with sync_playwright() as pw:
 b=pw.chromium.launch(channel='chrome',headless=True)
 for w in (360,768,1440):
  page=b.new_page(viewport={'width':w,'height':900})
  page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(root+'/') else r.abort())
  for url in ['/conseils.html','/journal/achat/','/conseils/tester-lave-linge-occasion.html','/annuaire.html']:
   page.goto(root+url)
   page.wait_for_selector('.festive',timeout=4000)
   page.wait_for_selector('.pl-advice',timeout=4000)
   assert page.locator('.pl-advice').inner_text().strip()=='Besoin de conseils ?'
   assert page.locator('.pl-discover a').all_text_contents()==['Le Journal Place Local','Annuaire des professionnels']
   assert page.evaluate("""()=>{const nav=document.querySelector('.pl-discover').getBoundingClientRect(),row=document.querySelector('.pl-advice-row').getBoundingClientRect();return nav.top>=row.bottom-1&&nav.bottom<=document.querySelector('main').getBoundingClientRect().top+1&&[...document.querySelectorAll('.pl-discover a')].every(a=>a.scrollWidth<=a.clientWidth+1)}""")
   if url=='/conseils.html':
    assert page.locator('.jr-topics a').count()==8
    assert page.locator('.jr-front img').first.evaluate('e=>e.naturalWidth>0')
   if url=='/annuaire.html':
    assert page.locator('#proSearch select[name=trade] option').count()==7
    page.fill('#proSearch input','Vienne')
    assert page.locator('#plTowns option').count()>=1
   width=page.evaluate('document.documentElement.scrollWidth')
   print(w,url,width)
   if width>w+1:
    print(page.evaluate("Array.from(document.querySelectorAll('main *')).filter(e=>e.getBoundingClientRect().right>innerWidth).slice(0,8).map(e=>[e.tagName,e.className])"))
    raise AssertionError('Débordement')
  page.set_content('<section id="listingsContainer"><article class="listing" data-own-id="a"><h3>Essai</h3><div class="listing-actions"></div></article></section>')
  page.add_script_tag(path='assets/mes-annonces.js')
  page.evaluate("""async()=>{const db={from:()=>({select:()=>({in:()=>({order:()=>({data:[]})})})})};
    await window.ownListingTools(db,document.querySelector('#listingsContainer'),[{id:'a',title:'Machine',status:'published',price:99}], 'demo')}""")
  page.get_by_text('Modifier',exact=True).click(timeout=3000)
  assert page.locator('.own-form input[name=headline]').input_value()=='Machine'
  page.goto(root+'/index.html')
  assert page.locator('.pl-discover a').count()==2
  assert page.locator('.pl-discover a[href="/conseils.html"]').is_visible()
  assert page.locator('.pl-discover a[href="/annuaire.html"]').is_visible()
  page.goto(root+'/admin.html')
  page.evaluate("""async()=>{
    const mock={from:()=>({select(){return this},order(){return this},range(){return {data:[]}},data:[]}),storage:{from:()=>({})}};
    await window.directoryAdmin(mock);await window.startJournal(mock)
  }""")
  assert page.locator('#manualForm select[name=trade] option').count()==7
  assert page.locator('#jrFront select option').count()==5
  page.goto(root+'/mon-compte.html')
  page.evaluate("""async()=>{
   const db={from:()=>({select(){return this},eq(){return this},maybeSingle(){return {data:{name:'Essai',state:'approved',gallery:['demo.webp']}}},single(){return {data:{}}}})};
   await window.directoryAccount(db,{id:'x'},{siret:'00000000000000'},true)
  }""")
  assert page.locator('#proPlan button').count()==3
  assert page.locator('#proForm [data-gallery] img').count()==1
  page.add_init_script("""window.supabase={createClient:()=>({auth:{onAuthStateChange(){}},rpc:async()=>({data:0})})}""")
  page.goto(root+'/inscription.html?type=pro')
  assert page.locator('#professionalFields select[name=trade]').is_visible()


  page.fill('#signupCity','Vien',timeout=3000)
  page.locator('.city-suggestion').first.click(timeout=3000)

  assert page.locator('#signupCity').input_value()=='Vienne'
  assert page.locator('input[name=postal_code]').input_value()=='38200'
  assert page.locator('#directoryIntent').evaluate('el=>el.required')
  page.close()
 b.close()
