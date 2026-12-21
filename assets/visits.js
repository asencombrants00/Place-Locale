(() => {
  const key='pl-day-visitor', stop='pl-no-audience';
  const date=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris'});
  const day=()=>date.format(Date.now()+60000);
  const optedOut=()=>localStorage.getItem(stop)==='1'||navigator.globalPrivacyControl||navigator.doNotTrack==='1';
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
    if(['email','e-mail','newsletter'].includes(medium))return 'email';
    if(['qr','qrcode','qr_code'].includes(medium))return 'qr';
    if(['google','bing','facebook','instagram','tiktok','linkedin','email','qr'].includes(label))return label;
    if(!document.referrer)return medium||label?'other':'direct';
    let host;
    try{host=new URL(document.referrer).hostname.toLowerCase()}catch{return 'unknown'}
    const matches=domain=>host===domain||host.endsWith('.'+domain);
    if(matches('place-local.fr'))return 'internal';
    if(/(^|\.)google\.(com|fr|be|ch|ca|de|it|co\.uk)$/.test(host))return host==='mail.google.com'?'email':'google';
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
    const choice=document.getElementById('audienceChoice');
    let counted='',busy=false;
    const listing=/\/annonce\.html$/.test(location.pathname)?new URLSearchParams(location.search).get('id'):null;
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
          const {error}=detailed.error?.code==='PGRST202'?await send(id,'view',listing):detailed;
          if(!error)counted=id;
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
    window.plIssue=async(kind,e,hint)=>{
      try{
        if(optedOut()||!['signup','confirm','login','upload','publish','script','cities','reset','ads','profile','favorites','messages','photos','session','payment'].includes(kind))return;
        const [stamp,id]=(localStorage.getItem(key)||'').split('/');
        if(day()!==stamp||!uuid.test(id))return;
        const specific=['invalid','session','payment','pending','missing','required','city','phone','photo_link','city_api','city_down','js_type','js_syntax','js_reference','promise','mail','script_load'];
        const result=reason(e);
        const label=result==='unknown'&&specific.includes(hint)?hint:result;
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
    document.addEventListener('invalid',ev=>{
      const form=ev.target?.form?.id;
      if(!['publishPageForm','fullSignupForm','loginForm','loginFallbackForm'].includes(form))return;
      const task=form==='publishPageForm'?'publish':form==='fullSignupForm'?'signup':'login';
      window.plIssue(task,null,ev.target.validity?.valueMissing?'required':'invalid');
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
    if(choice){
      try{choice.checked=localStorage.getItem(stop)==='1'}catch{}
      choice.onchange=()=>{
        if(choice.checked){localStorage.setItem(stop,'1');localStorage.removeItem(key);counted=''}
        else{localStorage.removeItem(stop);update()}
      };
    }
    update();
    setInterval(update,120000);
    document.addEventListener('visibilitychange',update);
  };
})();
