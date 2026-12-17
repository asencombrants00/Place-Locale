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
          const {error}=await send(id,'view',listing);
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
    const reported=new Set();
    window.plIssue=async kind=>{
      try{
        if(optedOut()||!['signup','confirm','login','upload','publish','script'].includes(kind))return;
        const [stamp,id]=(localStorage.getItem(key)||'').split('/');
        if(day()!==stamp||!uuid.test(id)||reported.has(id+kind))return;
        reported.add(id+kind);
        const {error}=await client.rpc('pl_issue',{p_visitor:id,p_kind:kind});
        if(error)reported.delete(id+kind);
      }catch{}
    };
    window.addEventListener?.('error',e=>{
      if(e.filename&&new URL(e.filename,location.href).origin===location.origin)window.plIssue('script');
    });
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
