(()=>{
'use strict';
const base='https://www.place-local.fr/';
function el(p,k,t){
 const a=document.createElement(k);if(t!=null)a.textContent=t;p.append(a);return a
}
function line(p,t){return el(p,'p',t)}
function button(p,t,run){const b=el(p,'button',t);b.type='button';b.onclick=run;return b}
function cityReport(p,rows,labels){
 for(const r of rows){
  const u=new URL(r.keys[0]);
  if(u.origin!==new URL(base).origin||!labels.has(u.pathname))continue;
  const g=el(p,'details');el(g,'summary',labels.get(u.pathname)+' · '+r.clicks+' clics · '+r.impressions+' impressions · position '+r.position.toFixed(1));
  line(g,u.pathname);for(const q of r.queries||[])line(g,q.keys[1]+' · '+q.clicks+' clics · '+q.impressions+' impressions')
 }
}
window.plGeoDashboard=(box,client)=>{
 const root=el(box,'details');root.id='plGeoAdmin';el(root,'summary','Référencement par commune');
 const select=el(root,'select');select.setAttribute('aria-label','Période de suivi des communes');for(const n of [7,30,365])el(select,'option',n+' jours').value=n;
 select.value='30';const stats=el(root,'div');let data,run=0;
 const ga=el(root,'details');el(ga,'summary','Google Search Console · suivi et sitemaps');
 line(ga,'Utilisez l’identifiant client Web Google configuré pour ce domaine. Les résultats restent dans cet onglet. Aucune page n’est déclarée indexée sans inspection.');
 const input=el(ga,'input');input.placeholder='Identifiant client OAuth public';input.setAttribute('aria-label',input.placeholder);input.autocomplete='off';
 const report=el(ga,'div');
 const connect=button(ga,'Connecter Google et lire les données',async()=>{
  const id=input.value.trim();
  if(!/^[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/.test(id)){report.textContent='Identifiant client Web manquant ou incorrect.';return}
  if(!window.google?.accounts?.oauth2){
   connect.disabled=true;report.textContent='Chargement de Google…';
   const s=document.createElement('script');s.src='https://accounts.google.com/gsi/client';
   s.onload=()=>{connect.disabled=false;report.textContent='Google est prêt. Cliquez sur Connecter pour autoriser la lecture.'};
   s.onerror=()=>{connect.disabled=false;report.textContent='Chargement Google impossible.'};document.head.append(s);return
  }
  const done=()=>{connect.disabled=false};
  connect.disabled=true;report.textContent='Autorisation en attente…';
  try{window.google.accounts.oauth2.initTokenClient({client_id:id,scope:'https://www.googleapis.com/auth/webmasters.readonly',include_granted_scopes:false,
   error_callback:()=>{done();report.textContent='Autorisation interrompue.'},
   callback:async response=>{
    try{
     if(!response.access_token||!data)throw Error();
     const post=async(url,obj)=>{
      const r=await fetch(url,{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+response.access_token,'Content-Type':'application/json'},body:JSON.stringify(obj)});
      if(!r.ok)throw Error();return r.json()
     };
     const xml=await (await fetch('/sitemap.xml',{cache:'no-store'})).text();
     const urls=Array.from(new DOMParser().parseFromString(xml,'application/xml').getElementsByTagNameNS('http://www.sitemaps.org/schemas/sitemap/0.9','loc'),x=>x.textContent);
     const priority=[...new Set([base,...data.pages,...urls].filter(u=>u.startsWith(base)&&urls.includes(u)))];
     const labels=new Map(data.areas.filter(x=>x.path).map(x=>[x.path,x.city]));
     for(const u of priority){const path=new URL(u).pathname;if(!labels.has(path))labels.set(path,path)}
     const day=n=>new Date(Date.now()-n*86400000).toISOString().slice(0,10);
     const query=async dimensions=>(await post('https://www.googleapis.com/webmasters/v3/sites/'+encodeURIComponent(base)+'/searchAnalytics/query',{startDate:day(+select.value),endDate:day(1),dimensions,rowLimit:25000,dimensionFilterGroups:[{filters:[{dimension:'page',operator:'includingRegex',expression:'/([a-z-]+-occasion|pieces-detachees|electromenager-reconditionne)/[a-z0-9-]+/'}]}]})).rows||[];
     const pages=await query(['page']),keywords=await query(['page','query']);
     for(const r of pages)r.queries=keywords.filter(q=>q.keys[0]===r.keys[0]).slice(0,15);
     report.replaceChildren();line(report,'Résultats Google du '+day(+select.value)+' au '+day(1));
     if(!pages.length)line(report,'Aucune performance dans la réponse de Google.');
     cityReport(report,pages,labels);
     const tally=line(report,'Inspection Google…'),inspections=el(report,'div');let cursor=0,indexed=0;
     const inspect=async()=>{
      more.disabled=true;
      try{
       for(const url of priority.slice(cursor,cursor+20)){
        const res=await post('https://searchconsole.googleapis.com/v1/urlInspection/index:inspect',{inspectionUrl:url,siteUrl:base,languageCode:'fr-FR'});
        const i=res.inspectionResult?.indexStatusResult;
        if(i?.verdict==='PASS')indexed++;
        tally.textContent=indexed+' URL confirmées par Google sur '+(cursor+1)+' inspectées · '+priority.length+' proposées';
        line(inspections,new URL(url).pathname+' · '+(i?.coverageState||'État inconnu'));cursor++
       }
       more.hidden=cursor>=priority.length
      }catch{line(inspections,'Inspection interrompue. Vérifiez les droits et le quota de Google.')}finally{more.disabled=false}
     };
     const more=button(report,'Inspecter les 20 pages suivantes',inspect);await inspect()
    }catch{report.textContent='Données indisponibles. Vérifiez l’autorisation, la propriété www.place-local.fr et l’activation de l’API Search Console.'}finally{done()}
   }}).requestAccessToken()
  }catch{done();report.textContent='Connexion impossible.'}
 });
 const submitMaps=button(ga,'Autoriser Google et soumettre les 6 sitemaps',()=>{
  const id=input.value.trim();
  if(!/^[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/.test(id)){report.textContent='Renseignez l’identifiant client Web Google.';return}
  if(!window.google?.accounts?.oauth2){
   const s=document.createElement('script');s.src='https://accounts.google.com/gsi/client';submitMaps.disabled=true;
   s.onload=()=>{submitMaps.disabled=false;report.textContent='Google est prêt. Cliquez de nouveau sur le bouton de soumission.'};
   s.onerror=()=>{submitMaps.disabled=false;report.textContent='Google indisponible.'};document.head.append(s);return
  }
  submitMaps.disabled=true;
  const fail=()=>{report.textContent='Autorisation Google indisponible. Vérifiez la propriété et les droits.';submitMaps.disabled=false};
  try{window.google.accounts.oauth2.initTokenClient({client_id:id,scope:'https://www.googleapis.com/auth/webmasters',include_granted_scopes:false,error_callback:fail,callback:async r=>{
    if(!r.access_token)return fail();
    report.replaceChildren();line(report,'Une soumission acceptée ne confirme pas l’indexation des pages.');
    try{
     for(const suffix of ['','-annonces','-categories','-annuaire','-journal','-geographique']){
      const path='sitemap'+suffix+'.xml';
      try{
       const file=await fetch('/'+path,{cache:'no-store',redirect:'error'});
       const xml=new DOMParser().parseFromString(await file.text(),'application/xml');
       const urls=[...xml.getElementsByTagNameNS('http://www.sitemaps.org/schemas/sitemap/0.9','loc')];
       if(!file.ok||xml.querySelector('parsererror')||!urls.length||urls.some(x=>!x.textContent.startsWith(base))){line(report,path+' · ignoré, vide ou invalide');continue}
       const res=await fetch('https://www.googleapis.com/webmasters/v3/sites/'+encodeURIComponent(base)+'/sitemaps/'+encodeURIComponent(base+path),{method:'PUT',redirect:'error',headers:{Authorization:'Bearer '+r.access_token}});
       line(report,path+(res.ok?' · soumission acceptée':' · refus HTTP '+res.status));
      }catch{line(report,path+' · transmission non confirmée')}
     }
    }finally{submitMaps.disabled=false}
  }}).requestAccessToken()}catch{fail()}
 });
 async function refresh(){
  const rev=++run;stats.textContent='Chargement…';report.replaceChildren();
  try{
   const [r,statsResult]=await Promise.all([fetch('/assets/secteurs.json',{cache:'no-store'}),client.rpc('pl_local_admin',{p_days:Number(select.value)})]);
   const snapshot=await r.json();if(rev!==run)return;data=snapshot;stats.replaceChildren();
   const local=statsResult.data||{};
   line(stats,data.pages.length+' URL dans le sitemap géographique. Leur indexation reste à vérifier dans Google.');
   const a=el(stats,'a','Voir le sitemap géographique');a.href='/sitemap-geographique.xml';
   if(statsResult.error)line(stats,'Mesures administrateur indisponibles.');
   else{
    line(stats,'Première page locale consultée par navigateur et par jour, puis inscription signalée le même jour. Les visites sans mesure sont exclues.');
    for(const x of local.pages||[])line(stats,x.path+' · '+x.visits+' visites · '+x.registrations+' inscriptions');
    if(!local.pages?.length)line(stats,'Aucune visite locale mesurée sur la période.');
    const d=el(stats,'details');el(d,'summary','Potentiel de développement · recherches sans résultat');
    for(const x of local.potential||[])line(d,x.city+' ('+x.cp+') · '+x.n_empty+' sans résultat sur '+x.searches+' recherches mesurées');
    if(!local.potential?.length)line(d,'Pas encore de recherche localisée mesurée.')
   }
   for(const [tier,title] of [[1,'Secteur prioritaire'],[2,'Grandes agglomérations'],[3,'Autres communes actives']]){
    const cities=data.areas.filter(x=>x.tier===tier);if(!cities.length)continue;
    const d=el(stats,'details');el(d,'summary',title+' · '+cities.length);
    for(const x of cities){
     const row=el(d,'p');if(x.path)el(row,'a',x.city).href=x.path;else row.textContent=x.city;
     row.append(' · '+x.local+' ventes dans la commune · '+x.sales+' ventes et '+x.wanted+' recherches à 30 km · '+(x.indexable?'proposée à Google':x.reason||'en attente de contenu'))
    }
   }
  }catch{stats.textContent='Le bilan géographique est indisponible.'}
 }
 root.ontoggle=()=>{if(root.open)refresh()};select.onchange=refresh
};
})();
