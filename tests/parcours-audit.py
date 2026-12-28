import http.server,threading,os,statistics,json
from functools import partial
from pathlib import Path
from playwright.sync_api import sync_playwright
class Handler(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
def serve(folder):
 s=http.server.ThreadingHTTPServer(('127.0.0.1',0),partial(Handler,directory=folder))
 threading.Thread(target=s.serve_forever,daemon=True).start()
 return 'http://127.0.0.1:'+str(s.server_port)
before=serve(os.environ['RUNNER_TEMP']+'/avant')
after=serve('.')
Path('captures').mkdir(exist_ok=True)
fixture="""()=>{const item={id:'a',title:'Fromagère',brand:'Seb',tech:{},price:20,city:'Vienne',postalCode:'38200',category:'Petit électroménager',images:['/assets/atelier-local.svg'],date:'2026-12-01',description:'',state:'Bon état',wanted:false,department:'Isère'};
listings=[item,{...item,id:'b',title:'Four',wanted:true}];window.placeLocaleListings=listings;render()}"""
with sync_playwright() as pw:
 b=pw.chromium.launch(channel='chrome',headless=True)
 def visit(root,w,path='/'):
  p=b.new_page(viewport={'width':w,'height':768 if w>1000 else 844})
  p.set_default_timeout(4000)
  p.route('**/*',lambda r:r.continue_() if r.request.url.startswith(root+'/') else r.abort())
  p.add_init_script("""window.tasks=[];new PerformanceObserver(l=>tasks.push(...l.getEntries().map(e=>e.duration))).observe({type:'longtask',buffered:true})""")
  p.goto(root+path)
  return p
 for root,edition in [(before,'avant'),(after,'apres')]:
  for w in [1366,390,320,375,768]:
   p=visit(root,w)
   p.evaluate(fixture)
   if edition=='apres':
    assert p.locator('#localWelcome[open] #plConsent').is_visible()
    assert p.evaluate("!localStorage.getItem('pl-day-visitor')")
    p.screenshot(path=f'captures/bienvenue-{w}.png')
    p.click('#plConsent [value=no]')
    assert not p.locator('#localWelcome').is_visible()
   p.wait_for_timeout(200)
   p.screenshot(path=f'captures/{edition}-{w}.png')
   print('LAYOUT',edition,w,p.evaluate("""()=>[document.documentElement.scrollWidth,...['.festive','.pl-advice-row','.pl-discover','.header','#accueil','#annonces','.listing-photo','.listing-price'].map(s=>{const r=document.querySelector(s)?.getBoundingClientRect();return [s,Math.round(r?.y),Math.round(r?.height)]})]"""))
   if edition=='apres' and w in [390,1366]:
    print('BOXES',w,p.evaluate("""()=>['#searchForm','.local-landscape','.browse-strip','.listings-heading','.nearby','.region-line','.listing-card'].map(s=>{const el=document.querySelector(s),r=el.getBoundingClientRect();return [s,Math.round(r.y),Math.round(r.height),getComputedStyle(el).display]})"""))
   if edition=='apres':
    assert p.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
    if w==1366:assert p.locator('#listingGrid .listing-price').first.evaluate('el=>el.getBoundingClientRect().bottom<=innerHeight')
   p.close()
  for path in ['/','/recherche.html','/'+str(next(Path('annonce').glob('fromagere-*/')) )+'/']:
   readings=[]
   for i in range(3):
    p=visit(root,390,path)
    p.wait_for_timeout(150)
    readings.append(p.evaluate("""()=>{const rows=performance.getEntriesByType('resource');return [rows.length,rows.reduce((n,r)=>n+r.transferSize,0),tasks.length,performance.getEntriesByType('navigation')[0].domContentLoadedEventEnd]}"""))
    p.close()
   print('MESURE',edition,path,[round(statistics.median(col)) for col in zip(*readings)])
 p=visit(after,1366,'/recherche.html')
 p.evaluate(fixture)
 p.evaluate("""()=>{document.querySelector('#categoryFilter').value='Petit électroménager';document.querySelector('#searchForm').requestSubmit()}""")
 p.click('#listingGrid h3 a')
 p.wait_for_url('**/annonce.html?id=a')
 p.evaluate(fixture.replace('render()','return renderListingDetail()'))
 assert 'categorie=Petit' in p.locator('.detail-back').get_attribute('href')
 assert 'non renseigné' not in p.inner_text('#listingDetail').lower()
 p.click('.detail-back')
 p.wait_for_url('**/recherche.html?**')
 assert p.input_value('#categoryFilter')=='Petit électroménager'
 p.goto(after+'/recherche.html')
 p.evaluate(fixture)
 p.fill('#searchInput','lave-linge')
 p.evaluate("document.getElementById('searchForm').requestSubmit()")
 assert 'q=lave-linge' in p.url and not p.locator('#listingGrid article').count(),p.url
 assert 'lave-linge' in p.inner_text('#emptyState [data-watch]')
 assert not p.locator('[data-similar]').count()
 p.evaluate("listings[0].title='Machine à laver';render()")
 assert p.locator('#listingGrid article').count()==1
 p.evaluate("document.getElementById('priceMax').value='30';document.getElementById('searchForm').requestSubmit()")
 p.reload()
 assert p.input_value('#priceMax')=='30' and p.input_value('#searchInput')=='lave-linge'
 p.evaluate(fixture)
 p.click('#plWanted')
 assert 'type=recherche' in p.url
 p.reload()
 assert p.locator('#plWanted').get_attribute('aria-selected')=='true'
 p.close()
 p=visit(after,390,'/recherche.html?lieu=Vienne&cp=38200&distance=30&tri=proximite')
 p.wait_for_function("selectedSearchCity?.postalCode==='38200'")
 assert p.input_value('#distanceFilter')=='30'
 p.fill('#locationInput','Roussill')
 p.wait_for_selector('#searchCitySuggestions button')
 p.press('#locationInput','ArrowDown')
 p.keyboard.press('Escape')
 assert p.evaluate("document.activeElement.id==='locationInput'")
 p.close()
 for width in (360,1366):
  p=visit(after,width)
  p.click('#plConsent [value=no]')
  p.evaluate(fixture)
  p.evaluate("""()=>{
    const photo=document.createElement('canvas').toDataURL('image/jpeg').split(',')[1];
    window.authorCalls=0;
    db={
      from:table=>({select:()=>({in:async()=>({data:[{user_id:'aa',jpeg:photo},{user_id:'bb',preset:3}]})})}),
      rpc:async(name,params)=>{
        if(name==='pl_listing_handles'){authorCalls++;return {data:{aa:'marion38',bb:'tom_07'}}}
        return {data:null};
      }
    };
    listings[0].sellerId='aa';listings[1].sellerId='bb';render();
  }""")
  p.wait_for_function("document.querySelector('#wantedGrid .pl-author b').textContent==='@tom_07'")
  assert p.inner_text('#listingGrid .pl-author b')=='@marion38'
  assert p.locator('#listingGrid .pl-face img').evaluate("e=>e.src.startsWith('data:image/jpeg') && !e.hidden")
  assert p.locator('#wantedGrid .pl-face img').get_attribute('data-monster')=='3'
  assert p.evaluate("authorCalls===1")
  p.locator('#listingGrid .pl-card-meta').first.screenshot(path=f'captures/auteur-vente-{width}.png')
  p.locator('#wantedGrid .pl-card-meta').first.screenshot(path=f'captures/auteur-demande-{width}.png')
  p.close()
 p=visit(after,1366,'/inscription.html')
 assert p.evaluate("""()=>{const el=document.querySelector('#signupUsername');el.value='';if(!el.required||el.checkValidity())return false;el.value='a b';if(el.checkValidity())return false;el.value='a_b';return el.checkValidity()}""")
 p.goto(after+'/mon-compte.html')
 p.evaluate("""async()=>{
  await window.plSettings({rpc:async(name,args)=>({data:args?{username:args.p_handle,next_at:new Date(Date.now()+14*86400000).toISOString()}:{username:'avant',radius:15}})});
  const input=document.getElementById('handle');input.value='apres';document.getElementById('handleForm').requestSubmit();
 }""")
 p.wait_for_function("document.getElementById('profileUsername').textContent==='@apres'")
 assert p.locator('#handle').is_disabled() and p.locator('#handleForm button').is_disabled()
 assert 'Prochaine modification' in p.text_content('#handleForm output')
 p.goto(after+'/admin.html')
 p.evaluate("""()=>{
   const pane=document.getElementById('allIdentity');
   window.plIdentityHistory(pane,{rpc:async(name,params)=>({data:[{event_id:1,member:'m',handle:'apres',event_kind:'rename',previous_handle:'avant',new_handle:'apres',happened_at:'2026-12-28T10:00:00Z'}]})});
   pane.open=true;
 }""")
 p.wait_for_function("document.getElementById('allIdentity').textContent.includes('@avant → @apres')")
 assert p.locator('#allIdentity [data-member=m]').text_content()=='@apres · m'
 p.close()
 b.close()
