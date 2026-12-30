(() => {
  const key='pl-day-visitor', stop='pl-no-audience';
  const date=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris'});
  const day=()=>date.format(Date.now()+60000);
  const preference='pl-audience-v1';
  const blocked=()=>navigator.globalPrivacyControl||navigator.doNotTrack==='1';
  function state(){
    try{
      if(blocked()){localStorage.removeItem(key);return 'blocked'}
      if(localStorage.getItem(stop)==='1'){
        localStorage.setItem(preference,'no/'+Date.now());
        localStorage.removeItem(stop);
      }
      const [value,t]=(localStorage.getItem(preference)||'').split('/');
      const until=new Date(Number(t));
      until.setMonth(until.getMonth()+6);
      if(Number(t)<=Date.now()&&until>Date.now()&&['yes','no'].includes(value)){
        if(value==='no'||!localStorage.getItem(key)?.startsWith(day()+'/'))localStorage.removeItem(key);
        return value;
      }
      localStorage.removeItem(key);
      localStorage.removeItem(preference);
    }catch{return 'blocked'}
    return '';
  }
  window.plAudienceAllowed=()=>state()==='yes';
  const optedOut=()=>!window.plAudienceAllowed();
  function controls(){
    const main=document.querySelector('main');
    if(main){
      const skip=document.createElement('a');skip.className='pl-skip';skip.textContent='Aller au contenu';
      if(!main.id)main.id='contenu';
      main.tabIndex=-1;
      skip.href=document.querySelector('base')?location.pathname+location.search+'#'+main.id:'#'+main.id;
      skip.onclick=e=>{e.preventDefault();main.tabIndex=-1;main.focus();main.scrollIntoView()};
      document.body.prepend(skip);
    }
    const settings=document.getElementById('mes-choix');
    const card=document.createElement('aside');
    card.id='plConsent';
    const adKey='pl.adcash.display.v2';
    function adState(){
      if(blocked())return 'blocked';
      try{
        const [v,t]=(localStorage.getItem(adKey)||'').split('/');
        return ['yes','no'].includes(v)&&Number(t)>Date.now()?v:'';
      }catch{return 'blocked'}
    }
    card.setAttribute('aria-label','Mesure d’audience et bannières publicitaires');
    card.innerHTML=`<strong>Vos choix sur Place Local</strong><div><b>Mesure d’audience</b> · Un identifiant journalier nous aide à compter les visites, recherches et inscriptions.</div><div><b>Bannières publicitaires</b> · Adcash et ses partenaires peuvent utiliser des cookies et votre adresse IP pour personnaliser et mesurer les publicités.</div><div>Le site reste accessible si vous refusez. <a href="/confidentialite.html#mes-choix">En savoir plus</a></div><div role="status"></div><div class="pl-decide"><button type="button" value="yes">Tout accepter</button><button type="button" value="no">Tout refuser</button></div><details><summary>Personnaliser mes choix</summary><label><input type="checkbox" name="audience"> Mesure d’audience</label><label><input type="checkbox" name="ads"> Bannières publicitaires</label><button type="button" value="custom">Enregistrer mes choix</button></details>`;
    const sheet=document.createElement('style');
    sheet.textContent=`
      .pl-skip{position:fixed;left:8px;top:-150px;background:#f7f7f6;color:#24211f;padding:12px;z-index:10000}
      .pl-skip:focus{top:8px}
      :is(a,button,input,select,summary):focus-visible{outline:3px solid #aa470b;outline-offset:3px}
      .legal-links{display:flex;flex-wrap:wrap;gap:12px;justify-content:center;padding:12px}
      #plConsent{box-sizing:border-box;text-align:left;background:#f7f7f6;border:1px solid #e5e4e1;border-radius:14px;color:#2a2522;font:400 13px/1.45 system-ui;padding:13px 15px;margin:14px auto;max-width:640px}
      #plConsent>div{margin:5px 0}
      #plConsent b,#plConsent summary{color:#8b3a09;font-weight:700}
      #plConsent summary{padding:9px 0 2px;text-align:center;cursor:pointer;font-size:13px}
      #plConsent label{display:flex;align-items:center;gap:8px;min-height:42px}
      #plConsent input{width:19px;height:19px;accent-color:#ad480b;margin:0}
      #plConsent details button{background:#27211d;color:white;border:0;border-radius:10px;width:100%;padding:12px;cursor:pointer}
      #plConsent[hidden]{display:none}
      #plConsent strong{display:block;font:750 15px/1.4 system-ui;margin-bottom:3px}
      #plConsent a{color:#8b3a09;text-decoration:underline}
      #plConsent [role=status]{color:#584234;margin:4px 0 9px}
      #plConsent .pl-decide{display:grid;grid-template-columns:1fr 1fr;gap:8px}
      #plConsent .pl-decide button{cursor:pointer;min-height:44px;width:100%;margin:0;border:1px solid #ff6b10;background:#ff6b10;color:#201a16;border-radius:10px;font:700 14px system-ui;padding:8px 4px}
      #plConsent .pl-decide button:hover{background:#ffa974}
      #plConsent :focus-visible{outline:3px solid #27211d;outline-offset:2px}
      #localWelcome[open]{max-height:92dvh;overflow:auto;overscroll-behavior:contain}
      html:root body #localWelcome .welcome-enter{background:#24211f;color:white}
      @media(max-width:760px),(max-height:650px){
        html:root body #localWelcome form>div{padding:18px 15px}
        html:root body #localWelcome form>img{max-height:14dvh;object-fit:contain}
        html:root body #localWelcome h2{font-size:24px;margin:0 0 6px}
        #localWelcome h2 br{display:none}

        html:root body #localWelcome p{font-size:14px;margin:5px 0}
        #plConsent{padding:10px;margin:10px auto}
      }`;
    document.head.append(sheet);
    const status=card.querySelector('[role=status]');
    function render(){
      const value=state(),ads=adState();
      card.hidden=!!value&&!!ads&&!settings;
      card.querySelector('[name=audience]').checked=value==='yes';
      card.querySelector('[name=ads]').checked=ads==='yes';
      const label=v=>v==='yes'?'oui':v==='no'?'non':'à choisir';
      status.textContent=value==='blocked'?'Choix désactivés par votre navigateur.':(settings?'Audience · '+label(value)+' — Publicités · '+label(ads):'Choix modifiables en bas de page.');
      card.querySelectorAll('button,input').forEach(b=>b.disabled=value==='blocked'||ads==='blocked');
    }
    for(const button of card.querySelectorAll('button')){
      button.onclick=()=>{
        try{
          const pick=name=>button.value==='custom'?(card.querySelector('[name='+name+']').checked?'yes':'no'):button.value;
          const until=new Date();until.setMonth(until.getMonth()+6);
          localStorage.setItem(adKey,pick('ads')+'/'+until.getTime());
          if(pick('audience')!=='yes')localStorage.removeItem(key);
          localStorage.setItem(preference,pick('audience')+'/'+Date.now());
        }catch{status.textContent='Choix non enregistré. Stockage indisponible.';return}
        render();
        if(card.hidden)card.closest('dialog[open]')?.close();
        window.dispatchEvent(new Event('pl-consent'));
      };
    }
    render();
    if(settings)settings.append(card);
    else {
      const welcome=document.querySelector('#localWelcome');
      if(welcome?.showModal&&matchMedia('(max-width:760px)').matches&&document.getElementById('annonces')){
        document.getElementById('annonces').after(card);
      }else if(welcome?.showModal){
        welcome.querySelector('.welcome-enter').before(card);
        let seen=false;
        try{seen=sessionStorage.getItem('pl-welcome-seen')==='1'}catch{}
        welcome.addEventListener('close',()=>{try{sessionStorage.setItem('pl-welcome-seen','1')}catch{}});
        if(!seen&&!card.hidden&&!welcome.open)welcome.showModal();
      }else if(!card.hidden){
        const footer=document.querySelector('footer');
        if(footer)footer.before(card);
        else document.body.append(card);
      }
    }
    window.addEventListener('storage',e=>{if(!e.key||e.key===adKey||e.key===preference){render();window.dispatchEvent(new Event('pl-consent'))}});
    const links=document.createElement('div');
    links.style.cssText='display:flex;gap:12px 22px;justify-content:center;flex-wrap:wrap;padding:16px;font:14px/1.5 system-ui;grid-column:1/-1';
    const footer=document.querySelector('footer')||document.body;
    for(const [url,name] of [['/fonctionnement.html#mentions','Mentions légales'],['/confidentialite.html','Confidentialité'],['/confidentialite.html#mes-choix','Gérer l’audience et les publicités']]){
      if([...footer.querySelectorAll('a')].some(a=>a.href===location.origin+url))continue;
      const link=document.createElement('a');link.href=url;link.textContent=name;link.style.color='inherit';links.append(link);
    }
    if(links.childElementCount)footer.append(links);
  }
  document.addEventListener('DOMContentLoaded',controls);
  const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
  function device(){
    const ua=navigator.userAgent;
    if(/iPad|Tablet|Android(?!.*Mobile)/i.test(ua)||(/Macintosh/.test(ua)&&navigator.maxTouchPoints>1))return 'tablet';
    return navigator.userAgentData?.mobile||/Mobile|iPhone|iPod/i.test(ua)?'mobile':'desktop';
  }
  function source(){
    const params=new URLSearchParams(location.search);
    const medium=(params.get('utm_medium')||'').toLowerCase();
    const label=(params.get('utm_source')||'').toLowerCase();
    const ad=/^(cpc|ppc|paid|paid[_ -]?(social|search)|display|cpm|ads?|sponsored|retargeting)$/.test(medium);
    if(['gclid','gbraid','wbraid','dclid'].some(k=>params.get(k))||ad&&label==='google')return 'google_ads';
    if(params.get('msclkid')||ad&&label==='bing')return 'bing_ads';
    if(ad)return ['facebook','fb','instagram','ig'].includes(label)?(['facebook','fb'].includes(label)?'facebook_ads':'instagram_ads'):'paid';
    if(label==='ig'||params.has('igshid'))return 'instagram';
    if(label==='fb'||(!label&&params.has('fbclid')))return 'facebook';
    if(['email','e-mail','newsletter'].includes(medium))return 'email';
    if(['qr','qrcode','qr_code'].includes(medium))return 'qr';
    if(label==='google')return !medium||['organic','search','seo'].includes(medium)?'google_search':'other';
    if(['bing','facebook','instagram','tiktok','linkedin','email','qr'].includes(label))return label;
    if(!document.referrer)return medium||label?'other':'direct';
    let host;
    try{host=new URL(document.referrer).hostname.toLowerCase()}catch{return 'unknown'}
    const matches=domain=>host===domain||host.endsWith('.'+domain);
    if(matches('place-local.fr'))return 'internal';
    if(/(^|\.)google\.(com|fr|be|ch|ca|de|it|co\.uk)$/.test(host))return host==='mail.google.com'?'email':'google_search';
    if(matches('fb.com')||matches('fb.me'))return 'facebook';
    for(const name of ['facebook','instagram','tiktok','linkedin','bing'])if(matches(name+'.com'))return name;
    if(['duckduckgo.com','ecosia.org','qwant.com','search.yahoo.com'].some(matches))return 'search';
    return 'other';
  }
  let cityLoad;
  window.plCityData=async(client)=>{
    if(cityLoad)return cityLoad;
    async function read(){
      let manual=false;
      try{manual=(await Promise.race([Promise.resolve(client.rpc('pl_city_local')),new Promise(r=>setTimeout(()=>r({}),1200))])).data===true}catch{}
      if(!manual){
        try{
          const control=new AbortController(),timeout=setTimeout(()=>control.abort(),5500);
          try{
            const r=await fetch('https://geo.api.gouv.fr/communes?codeRegion=84&fields=nom,code,codesPostaux,codeDepartement&format=json',{signal:control.signal});
            if(!r.ok)throw Error();
            const rows=await r.json();
            if(Array.isArray(rows)&&rows.length>1000&&rows.every(c=>c.nom&&Array.isArray(c.codesPostaux)))return rows;
          }finally{clearTimeout(timeout)}
        }catch{}
      }
      try{
        if(!window.plRegion?.length)await new Promise((ok,no)=>{
          const s=document.createElement('script');s.src='/assets/communes-ara.js';s.onload=ok;s.onerror=no;document.head.appendChild(s);
        });
        if(!window.plRegion?.length)throw Error();
        const local=window.plRegion.map(([nom,code,codesPostaux])=>({nom,code,codesPostaux,codeDepartement:String(code).slice(0,2)}));
        if(!manual)window.plIssue?.('cities',null,'city_api');
        return local;
      }catch{
        window.plIssue?.('cities',null,'city_down');
        throw new Error('Liste des communes indisponible.');
      }
    }
    cityLoad=read().catch(e=>{cityLoad=null;throw e});
    return cityLoad;
  };
  let started=false;
  window.plMeasure=function(client){
    if(started||!client||/\/admin\.html$/.test(location.pathname))return;
    started=true;
    let counted='',busy=false;
    window.plMarket=async(city,cp,cat,empty)=>{try{if(counted&&!optedOut()&&localStorage.getItem(key)===day()+'/'+counted&&cp)await client.rpc('pl_market',{p_visitor:counted,p_city:city,p_cp:cp,p_category:cat,p_empty:empty})}catch{}};
    window.plAdEvent=async(ad,action)=>{try{if(counted&&!optedOut()&&localStorage.getItem(key)===day()+'/'+counted&&uuid.test(ad))await client.rpc('pl_ad_event',{p_ad:ad,p_visitor:counted,p_action:action})}catch{}};
    const listing=document.body?.dataset.adId||(/\/annonce\.html$/.test(location.pathname)?new URLSearchParams(location.search).get('id'):null);
    const send=(id,event,ad)=>client.rpc('pl_measure_v2',{p_visitor:id,p_event:event,p_listing:uuid.test(ad)?ad:null,
      p_device:event==='view'?device():null,p_source:event==='view'?source():null});
    async function visit(){
      if(busy||document.hidden||optedOut())return;
      busy=true;
      try{
        const today=day();
        let [stamp,id]=(localStorage.getItem(key)||'').split('/');
        if(stamp!==today||!uuid.test(id)){
          id=crypto.randomUUID();
          localStorage.setItem(key,today+'/'+id);
        }
        if(counted===id)await client.rpc('pl_visit',{p_visitor:id,p_view:false});
        else{
          let host=null;
          try{host=new URL(document.referrer).hostname.toLowerCase()}catch{}
          const origin=new URLSearchParams(location.search).get('pl_ref');
          const detailed=await client.rpc('pl_measure_entry',{p_visitor:id,p_listing:uuid.test(listing)?listing:null,p_device:device(),p_source:source(),p_host:host,p_origin:uuid.test(origin)?origin:null});
          if(optedOut()||localStorage.getItem(key)!==today+'/'+id)return;
          const {error}=detailed.error?.code==='PGRST202'?await send(id,'view',listing):detailed;
          if(!error&&!optedOut()&&localStorage.getItem(key)===today+'/'+id){counted=id;const {place,cp,geo}=document.body.dataset;
            if(geo&&place&&cp&&!optedOut())client.rpc('pl_local_entry',{p_visitor:id,p_path:location.pathname,p_city:place,p_cp:cp}).then(()=>{},()=>{});
            if(uuid.test(listing))window.plAdEvent(listing,'view')}
        }
      }finally{busy=false}
    }
    const update=()=>visit().catch(()=>{});
    window.plConversion=async(event,ad=null)=>{
      try{
        if(optedOut()||!['signup','publish'].includes(event))return;
        const [stamp,id]=(localStorage.getItem(key)||'').split('/');
        if(stamp!==day()||!uuid.test(id))return;
        await Promise.race([send(id,event,ad),new Promise(resolve=>setTimeout(resolve,700))]);
      }catch{ /* Une mesure ne doit jamais bloquer la création du compte ou de l'annonce. */ }
    };
    const pages={'index.html':'home','':'home','annonce.html':'ad','annonces.html':'list','connexion.html':'login','inscription.html':'signup','mon-compte.html':'account','deposer-une-annonce.html':'deposit','messagerie.html':'messages','favoris.html':'favorites','recherche.html':'search','profil.html':'profile'};
    const route=pages[location.pathname.split('/').pop()]||'other';
    function reason(e){
      const code=String(e?.code||'');
      const known={invalid_credentials:'credentials',email_not_confirmed:'unconfirmed',user_banned:'blocked',session_not_found:'session',bad_jwt:'session',refresh_token_not_found:'session',over_email_send_rate_limit:'limited',over_request_rate_limit:'limited',weak_password:'weak',email_exists:'email_used',user_already_exists:'email_used',captcha_failed:'captcha',otp_expired:'expired','42501':'forbidden','23505':'duplicate','23514':'constraint','23502':'required','23503':'constraint','22P02':'invalid',PGRST301:'session'};
      if(Object.hasOwn(known,code))return known[code];
      const status=Number(e?.status||e?.statusCode||e?.context?.status);
      if(status===429)return 'limited';
      if(status===413)return 'size';
      if(status===415)return 'format';
      if(status===403)return 'forbidden';
      if(status===401)return 'session';
      if(status>=500)return 'server';
      const msg=String(e?.message||'');
      if(/failed to fetch|networkerror|load failed|network request failed|timeout|failed to send a request/i.test(msg))return 'network';
      if(/invalid login credentials/i.test(msg))return 'credentials';
      if(/email not confirmed/i.test(msg))return 'unconfirmed';
      if(/row.level security|permission denied/i.test(msg))return 'forbidden';
      if(/maximum allowed size|too large/i.test(msg))return 'size';
      if(/mime type|unsupported media/i.test(msg))return 'format';
      if(/rate limit/i.test(msg))return 'limited';
      if(/déjà (utilisée?|inscrit)|already registered/i.test(msg))return 'email_used';
      if(/indisponible/i.test(msg))return 'unavailable';
      return 'unknown';
    }
    const reported=new Set(),waiting=new Set();
    // Support is separate from anonymous traffic statistics.
    const deskSeen=new Set();
    function offerHelp(kind,error,hint,field){
      const form=document.querySelector('#publishPageForm,#publishForm');
      const publication=['publish','upload'].includes(kind)&&form;
      const code=String(error?.status||error?.context?.status||error?.code||'');
      const why=reason(error), label=why==='unknown'?(hint||why):why;
      const topic=[kind,label,route,/^[0-9A-Z_]{2,18}$/.test(code)?code:''].filter(Boolean).join(':');
      const preview=publication?{field:field||'',...Object.fromEntries(['title','description','category','price','state','city','brand','listing_kind'].map(k=>[k,form.elements.namedItem(k)?.value||'']))}:null;
      const key=topic+JSON.stringify(preview);
      const host=publication?form:(document.querySelector('dialog[open]')||document.body);
      if(!host)return;
      let box=document.getElementById('plHelpBox');
      if(box&&(box.querySelector('textarea').value||box.querySelector('input').value)&&!box.querySelector('textarea').disabled&&box.dataset.topic===topic)return;
      if(box&&box._deskKey===key&&box.parentNode===host)return;
      box?.remove();
      box=document.createElement('section');
      box.id='plHelpBox';box._deskKey=key;box.dataset.topic=topic;
      box.style.cssText='background:white;color:#193449;padding:16px;border:1px solid #ffa36a;border-radius:16px;box-shadow:0 6px 25px #14273320;grid-column:1/-1;max-width:100%';
      if(!publication)box.style.cssText+=';position:fixed;bottom:12px;right:12px;width:min(380px,92vw);z-index:10001;max-height:70vh;overflow:auto';
      box.innerHTML='<button type="button" aria-label="Fermer l’aide" style="float:right">Fermer</button><strong>Besoin d’aide ?</strong><p style="font-size:14px">Votre message et le diagnostic seront transmis à Place Local'+(publication?' avec le texte de cette tentative (hors photos et champ téléphone) si vous êtes connecté':'')+'. Compte associé si connecté. Aucun mot de passe ni donnée bancaire.</p><input type="text" autocomplete="off" maxlength="80" aria-label="Pseudo concerné (facultatif)" placeholder="Pseudo concerné (facultatif)" style="width:100%;padding:8px;margin-bottom:8px"><textarea maxlength="1200" aria-label="Message pour le support" placeholder="Que s’est-il passé ?" style="width:100%;padding:8px;min-height:64px"></textarea><button type="button" class="btn btn-primary">Envoyer au support</button><p role="status"></p>';
      host.append(box);
      const [cancel,send]=box.querySelectorAll('button'),area=box.querySelector('textarea'),status=box.querySelector('[role=status]');
      cancel.onclick=()=>box.remove();
      let auto;
      async function submit(note){
        const previous=note&&auto?await auto:null;
        const {error,data}=await client.rpc('pl_help_send',{topic,note,preview,previous:previous||null,subject:note?box.querySelector('input').value.trim():null});
        if(error||!data)throw Error();
        return data;
      }
      send.onclick=async()=>{
        if(!area.value.trim()){status.textContent='Écrivez votre message.';return}
        send.disabled=true;
        try{
          const id=await submit(area.value.trim());
          status.textContent='Message envoyé · '+id.slice(0,8);
          area.disabled=true;box.querySelector('input').disabled=true;
        }catch{send.disabled=false;status.textContent='Envoi non confirmé. Réessayez plus tard.'}
      };
      if(deskSeen.has(key)||deskSeen.size>=20)return;
      deskSeen.add(key);
      if((publication&&form.querySelector('#deskCopy')?.checked)||kind==='payment'){
        auto=client.auth.getSession().then(async r=>{
          if(!r.data?.session?.user||!box.isConnected)return;
          const id=await submit(null);
          if(!send.disabled)status.textContent='Diagnostic transmis au support.';
          return id;
        }).catch(()=>{deskSeen.delete(key)});
      }
    }
    window.plIssue=async(kind,e,hint,field)=>{
      try{if(['signup','confirm','login','upload','publish','reset','payment','profile','messages'].includes(kind))offerHelp(kind,e,hint,field)}catch{}
      try{
        if(kind==='boost')kind='payment';
        if(optedOut()||!['signup','confirm','login','upload','publish','script','cities','reset','ads','profile','favorites','messages','photos','session','payment'].includes(kind))return;
        const [stamp,id]=(localStorage.getItem(key)||'').split('/');
        if(day()!==stamp||!uuid.test(id))return;
        const specific=['invalid','session','payment','pending','missing','required','city','phone','photo_link','city_api','city_down','js_type','js_syntax','js_reference','promise','mail','script_load'];
        const result=reason(e);
        const jsKind=hint==='promise'&&({TypeError:'js_type',ReferenceError:'js_reference',SyntaxError:'js_syntax'})[e?.name];
        const label=result==='unknown'&&specific.includes(hint)?(typeof jsKind==='string'?jsKind:hint):result;
        const tag=[kind,label,route].join(':');
        if(reported.has(id+tag)||reported.size>=24)return;
        if(navigator.onLine===false){if(waiting.size<12)waiting.add(tag);return}
        reported.add(id+tag);
        if(busy&&counted!==id)await new Promise(r=>setTimeout(r,700));
        if(optedOut()||localStorage.getItem(key)!==stamp+'/'+id)return;
        const {error}=await client.rpc('pl_issue',{p_visitor:id,p_kind:tag});
        if(error)reported.delete(id+tag);
      }catch{}
    };
    let invalidBatch=false;
    document.addEventListener('invalid',ev=>{
      const form=ev.target?.form?.id;
      if(!['publishPageForm','publishForm','fullSignupForm','loginForm','loginFallbackForm'].includes(form))return;
      if(invalidBatch)return;invalidBatch=true;queueMicrotask(()=>{invalidBatch=false});
      const task=form.startsWith('publish')?'publish':form==='fullSignupForm'?'signup':'login';
      window.plIssue(task,null,ev.target.validity?.valueMissing?'required':'invalid',ev.target.name);
    },true);
    window.addEventListener?.('online',()=>{
      for(const tag of waiting){const [kind,label]=tag.split(':');window.plIssue(kind,new Error('network request failed'),label)}
      waiting.clear();
    });
    window.addEventListener?.('error',e=>{
      try{
        if(!e.filename){
          if(e.target?.tagName==='SCRIPT'&&new URL(e.target.src,location.href).origin===location.origin)window.plIssue('script',null,'script_load');
          return;
        }
        if(new URL(e.filename,location.href).origin!==location.origin)return;
        window.plIssue('script',e.error,({TypeError:'js_type',ReferenceError:'js_reference',SyntaxError:'js_syntax'})[e.error?.name]);
      }catch{}
    },true);
    window.addEventListener?.('unhandledrejection',e=>window.plIssue('script',e.reason,'promise'));
    window.addEventListener('pl-consent',()=>{counted='';update()});
    update();
    setInterval(update,120000);
    document.addEventListener('visibilitychange',update);
  };
})();
