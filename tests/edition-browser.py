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
  for url in ['/journal/','/journal/achat/','/conseils/pourquoi-votre-machine-a-laver-sent-elle-mauvais-0aa03ba2.html','/annuaire/']:
   page.goto(root+url)
   page.wait_for_selector('.festive',timeout=4000)
   page.wait_for_selector('.pl-advice',timeout=4000)
   assert page.locator('.pl-advice').inner_text().strip()=='Besoin de conseils ?'
   assert page.locator('.pl-discover a').all_text_contents()==['Le Journal Place Local','Annuaire des professionnels']
   assert page.evaluate("""()=>{const nav=document.querySelector('.pl-discover').getBoundingClientRect(),row=document.querySelector('.pl-advice-row').getBoundingClientRect();return nav.top>=row.bottom-1&&nav.bottom<=document.querySelector('main').getBoundingClientRect().top+1&&[...document.querySelectorAll('.pl-discover a')].every(a=>a.scrollWidth<=a.clientWidth+1)}""")
   if url=='/journal/':
    assert page.locator('.jr-topics a').count()==8
    assert page.locator('.jr-front .jr-card').count()==1
   if url=='/annuaire/':
    assert page.locator('#proSearch select[name=trade] option').count()==7
    page.locator('.dir-local summary').click(timeout=3000)
    page.fill('#proSearch input','Vienne')
    assert page.locator('#plTowns option').count()>=1
   width=page.evaluate('document.documentElement.scrollWidth')
   print(w,url,width)
   if width>w+1:
    print(page.evaluate("Array.from(document.querySelectorAll('main *')).filter(e=>e.getBoundingClientRect().right>innerWidth).slice(0,8).map(e=>[e.tagName,e.className])"))
    raise AssertionError('Débordement')
  page.evaluate("""() => {
    window.placeLocaleReady=Promise.resolve()
    const rows=Array.from({length:6},(_,i)=>({id:String(i),name:'Atelier '+i,trade:i%2?'plomberie':'debarras',bio:'Présentation de test',town:'Vienne',code:'38544'}))
    window.placeLocaleClient={rpc:()=>({range:()=>({data:rows})})}
    document.querySelector('#proTrades').replaceChildren()
    document.querySelector('#proSearch select[name=trade]').innerHTML='<option value="">Tous</option>'
    document.querySelector('#proSearch input').value=''
  }""")
  page.add_script_tag(path='assets/annuaire.js')
  assert page.locator('#proList article').count()==6
  assert page.locator('#dirControls').is_visible()
  page.locator('#dirGrid').click(timeout=3000)
  assert page.locator('#proList.rail').count()==0
  page.locator('button[data-trade=plomberie]').click(timeout=3000)
  assert page.locator('#proList h2').all_text_contents()==['Atelier 1','Atelier 3','Atelier 5']
  page.locator('button[data-trade=""]').click(timeout=3000)
  assert page.locator('#proList article').count()==6
  page.set_content('<section id="listingsContainer"><article class="listing" data-own-id="a"><h3>Essai</h3><div class="listing-actions"></div></article></section>')
  page.add_script_tag(path='assets/mes-annonces.js')
  page.evaluate("""async()=>{const db={from:()=>({select:()=>({in:()=>({order:()=>({data:[]})})})})};
    await window.ownListingTools(db,document.querySelector('#listingsContainer'),[{id:'a',title:'Machine',status:'published',price:99}], 'demo')}""")
  page.get_by_text('Modifier',exact=True).click(timeout=3000)
  assert page.locator('.own-form input[name=headline]').input_value()=='Machine'
  page.goto(root+'/index.html')
  assert page.locator('.pl-discover a').count()==2
  assert page.locator('.pl-discover a[href="/journal/"]').is_visible()
  assert page.locator('.pl-discover a[href="/annuaire/"]').is_visible()
  page.goto(root+'/admin.html')
  page.evaluate("""()=>document.querySelector('.admin-sections a[href="#journal"]').click()""")
  assert page.locator('#directoryDesk').evaluate("e=>e.classList.contains('admin-folded')")
  page.evaluate("()=>document.querySelector('.admin-all').click()")
  assert not page.locator('#directoryDesk').evaluate("e=>e.classList.contains('admin-folded')")
  page.evaluate("""async()=>{
    const rows=Array.from({length:101},(_,i)=>({id:String(i),name:'Atelier '+i,trade:'plomberie',bio:'Test',town:'Vienne',state:'approved',code:'38544'}))
    const manual={...rows[0],name:'Sans compte',id:'manual',visible:true}
    const mock={from:t=>({select(){return this},order(){return this},range(a,b){return {data:(t==='pl_directory'?rows:t==='pl_manual_pro'?[manual]:[]).slice(a,b+1)}}}),rpc:()=>({range:()=>({data:[manual]})}),storage:{from:()=>({})}};
    await window.directoryAdmin(mock);await window.startJournal(mock)
  }""")
  assert page.locator('#manualForm select[name=trade] option').count()==7
  assert page.locator('#jrFront select option').count()==5
  assert page.locator('#dirReview article').count()==102
  page.evaluate("""()=>{document.getElementById('dirScope').value='manual';document.getElementById('dirScope').onchange()}""")
  assert page.locator('#dirReview h3').all_text_contents()==['Sans compte']
  page.evaluate("""()=>document.querySelector('#dirReview button').click()""")
  assert page.locator('#manualForm input[name=company]').input_value()=='Sans compte'
  def mock_admin(route):
   response=route.fetch()
   route.fulfill(response=response,body="""window.placeLocaleReady=Promise.resolve();
   window.placeLocaleClient={
    auth:{getSession:async()=>({data:{session:null}}),resend:async()=>{window.sent='confirm';return {}},resetPasswordForEmail:async()=>{window.sent='reset';return {}}},
    rpc:async(name,params)=>{
      if(name==='pl_admin_clear_reviewed')return {data:params.p_before?{removed:1}:{total:1,cutoff:'2026-12-28T16:00:00Z'}}
      if(name==='pl_admin_support')return {data:{address:'test@example.invalid',confirmed:!!window.confirmed,profile:true}}
      if(name==='pl_members')return {data:{total:10000,listings:[],members:[{id:'sample',name:'Test',handle:'test',phone:'0612345678',email:'test@example.invalid',missing_profile:window.noProfile||false,locked:window.noProfile||false}]}};
      if(name==='pl_admin_growth')return {data:{days:[{day:'2026-12-28'}],started:'2026-12-28',segments:[],ads:[],issues:[{day:'2026-12-28',latest:'2026-12-28T12:00Z',kind:'cities:city_down:signup',n:3}]}};
      if(name==='pl_city_local')return {data:!!window.localMode};
      if(name==='pl_admin_city')return {data:window.localMode=params.p_local};
      if(name==='pl_admin_review_issue')return {data:true};
      return {error:true}
    }
   };""" + response.text())
  page.route('**/admin.js*',mock_admin)
  page.goto(root+'/admin.html')
  page.evaluate("""()=>{
    document.querySelector('#adminDashboard').hidden=false
    document.querySelector('#adminLoginCard').hidden=true
    window.plPilotage=window.plSeoAdmin=null
    window.plGrowth(window.placeLocaleClient)
    document.querySelector('.admin-sections a[href="#surveillance"]').click()
    window.confirm=()=>true
  }""")
  page.locator('#watchBody .diag > summary').first.click(timeout=4000)
  assert 'Comment vérifier' in page.locator('.diag .guide').inner_text()
  page.locator('.diag [data-test-services]').click(timeout=4000)
  page.wait_for_function("()=>document.querySelector('.diag [role=status]').textContent.includes('Liste locale · OK')",timeout=4500)
  page.route('**/assets/communes-ara.js',lambda route:route.fulfill(status=503,body='absent'))
  page.locator('.diag [data-city]').click(timeout=4000)
  page.wait_for_function("()=>document.querySelector('.diag [role=status]').textContent.includes('Aucun changement')",timeout=4000)
  assert not page.evaluate('!!window.localMode')
  page.unroute('**/assets/communes-ara.js')
  for mode in [True,False]:
   page.locator('.diag [data-city]').click(timeout=4000)
   page.wait_for_function("v=>window.localMode===v && document.querySelector('.diag [role=status]').textContent.includes('Réglage vérifié')",arg=mode,timeout=4000)
  page.locator('.diag [data-review]').click()
  assert page.locator('.incident-group .diag').count()==1
  page.locator('#clearReviewed').click(timeout=4000)
  assert 'supprimés' in page.locator('#clearResult').text_content()
  page.locator('#accessDesk summary').click(timeout=4000)
  for state in ['confirm','reset']:
   page.evaluate("state=>{window.confirmed=state==='reset'}",state)
   page.fill('#accessLookup input','test@example.invalid')
   page.locator('#accessLookup button').click(timeout=4000)
   page.locator('#accessResult button').last.click(timeout=4000)
   assert page.evaluate('window.sent')==state
  page.evaluate("""()=>{
    document.querySelector('.admin-sections a[href="#directory"]').click()
    document.querySelector('#memberSearch').requestSubmit()
  }""")
  assert '500' in page.locator('#pageNo').text_content()
  page.locator('#memberRows button').first.evaluate('e=>e.click()')
  assert '0612345678' in page.locator('.member-facts').inner_text(timeout=3000)
  assert 'Non renseigné' in page.locator('.member-facts').inner_text()
  page.evaluate("()=>{document.querySelector('#memberCard').close();window.noProfile=true}")
  page.wait_for_timeout(80)
  page.locator('#memberRows button').first.evaluate('e=>e.click()')
  assert 'fiche de profil est absente' in page.locator('#memberIdentity').text_content()
  assert page.locator('#manageMember').is_hidden()
  page.goto(root+'/mon-compte.html')
  page.evaluate("""async()=>{
   const db={from:()=>({select(){return this},eq(){return this},maybeSingle(){return {data:{name:'Essai',state:'approved',gallery:['demo.webp']}}},single(){return {data:{}}}})};
   await window.directoryAccount(db,{id:'x'},{siret:'00000000000000'},true)
  }""")
  assert page.locator('#proPlan button').count()==4
  assert '4,99 €' in page.locator('#proPlan').text_content() and '16,99 €' in page.locator('#proPlan').text_content() and 'Supprimer ma fiche' in page.locator('#proPlan').text_content()
  assert page.locator('#proForm [data-gallery] img').count()==1
  page.add_init_script("""window.calls=[];window.supabase={createClient:()=>({auth:{onAuthStateChange(){}},rpc:async name=>{calls.push(name);return {data:0}}})}""")
  page.goto(root+'/inscription.html?type=pro')
  assert page.locator('#professionalFields select[name=trade]').is_visible()


  page.fill('#signupCity','Vien',timeout=3000)
  page.locator('.city-suggestion').first.click(timeout=3000)

  assert page.locator('#signupCity').input_value()=='Vienne'
  assert page.locator('input[name=postal_code]').input_value()=='38200'
  assert page.locator('#directoryIntent').evaluate('el=>el.required')
  page.goto(root+'/confidentialite.html')
  page.wait_for_selector('#plConsent')
  assert page.evaluate("!plAudienceAllowed() && !localStorage.getItem('pl-day-visitor')")
  page.click('#plConsent [value=no]')
  page.reload()
  assert page.evaluate("!plAudienceAllowed() && !localStorage.getItem('pl-day-visitor')")
  assert page.evaluate("!calls.includes('pl_measure_entry')")
  page.evaluate("plMeasure({rpc:async name=>{calls.push(name);return {}}})")
  page.click('#plConsent [value=yes]')
  page.wait_for_function("plAudienceAllowed() && calls.includes('pl_measure_entry')",timeout=4000)
  page.click('#plConsent [value=no]')
  assert page.evaluate("!plAudienceAllowed() && !localStorage.getItem('pl-day-visitor')")
  assert page.evaluate("localStorage.getItem('pl.adcash.display.v2').startsWith('no/')")
  page.click('#plConsent summary')
  page.check('#plConsent [name=audience]')
  page.click('#plConsent [value=custom]')
  assert page.evaluate("plAudienceAllowed() && localStorage.getItem('pl.adcash.display.v2').startsWith('no/')")
  page.uncheck('#plConsent [name=audience]')
  page.check('#plConsent [name=ads]')
  page.click('#plConsent [value=custom]')
  assert page.evaluate("!plAudienceAllowed() && localStorage.getItem('pl.adcash.display.v2').startsWith('yes/')")
  page.click('#plConsent [value=no]')
  page.evaluate("localStorage.setItem('pl-audience-v1','yes/1')")
  assert page.evaluate("!plAudienceAllowed()")
  page.goto(root+'/')
  assert page.locator('#plConsent').is_visible()
  page.click('#plConsent [value=no]')
  assert not page.locator('#plConsent').is_visible()
  assert page.locator('a[href="/confidentialite.html#mes-choix"]').count()>=1
  page.evaluate("localStorage.removeItem('pl-audience-v1')")
  page.goto(root+'/connexion.html')
  page.evaluate("""async()=>{
    window.tags=[]
    const record=async(name,args)=>{if(name==='pl_issue')tags.push(args.p_kind);return {data:0}}
    if(window.placeLocaleClient)window.placeLocaleClient.rpc=record
    plMeasure({rpc:record})
  }""")
  page.click('#plConsent [value=yes]',timeout=4000)
  page.wait_for_function("!!localStorage.getItem('pl-day-visitor') && !!window.plIssue",timeout=4000)
  errors=page.evaluate("""async()=>{
    const codes=[]
    for(const [id,err,status] of [['test@example.invalid','invalid_credentials',400],['@test',null,0],['@test',null,429],['@test',null,503]]){
      const mock={auth:{signInWithPassword:async()=>({error:{code:err,status}})},functions:{invoke:async()=>status?{error:{context:{status}}}:{data:{ok:false}}}}
      try{await accountAccess(mock,id,'fiction')}
      catch(e){codes.push(e.code||e.status);await plIssue('login',e)}
    }
    return [codes,tags.filter(t=>t.startsWith('login:'))]
  }""")
  assert errors==[['invalid_credentials','invalid_credentials',429,503],['login:credentials:login','login:limited:login','login:server:login']],errors
  assert page.evaluate("""async()=>{
    for(const id of ['test@example.invalid','@test']){
      const mock={auth:{signInWithPassword:async()=>({error:{code:'email_not_confirmed'}})},functions:{invoke:async()=>({data:{ok:false,code:'email_not_confirmed'}})}}
      try{await accountAccess(mock,id,'fiction');return false}
      catch(e){if(e.code!=='email_not_confirmed'||!e.message.includes('spams'))return false}
    }
    const mock={auth:{signInWithPassword:async()=>({data:{user:{email_confirmed_at:'2026-12-28'}}})}}
    return !!(await accountAccess(mock,'test@example.invalid','fiction')).email_confirmed_at
  }""")
  page.close()
 b.close()
