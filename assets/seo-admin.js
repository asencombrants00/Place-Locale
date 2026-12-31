(()=>{
const safe=x=>String(x??'').replace(/[<>"'&]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function parse(text){
 const raw=text.replace(/^\uFEFF/,'').trim(),sep=raw.split('\n')[0].includes(';')?';':',';
 const rows=[];let row=[],v='',quoted=false;
 for(let i=0;i<raw.length;i++){
  const c=raw[i];
  if(c==='"'){if(quoted&&raw[i+1]==='"'){v+='"';i++}else quoted=!quoted}
  else if(!quoted&&(c===sep||c==='\n')){row.push(v.trim());v='';if(c==='\n'){rows.push(row);row=[]}}
  else v+=c
 }
 row.push(v.trim());rows.push(row);
 const header=rows.shift().map(x=>x.toLowerCase()),index=r=>header.findIndex(x=>r.test(x));
 const cl=index(/^(clics|clicks)$/),im=index(/^impressions$/),po=index(/^position/),axis=header[0];
 if(cl<0||im<0||po<0||!rows.length||!/requêtes|queries|pages|date|jour/.test(axis))throw Error();
 const number=x=>Number(x.replace(/[\s\u202f]/g,'').replace(',','.'));
 const data=rows.filter(r=>r[0]).map(r=>({name:r[0],click:number(r[cl]),count:number(r[im]),pos:number(r[po])}));
 if(!data.length||data.some(x=>![x.click,x.count,x.pos].every(Number.isFinite)))throw Error();
 const sum=fn=>data.reduce((s,x)=>s+fn(x),0),impressions=sum(x=>x.count),clicks=sum(x=>x.click);
 const f=n=>n.toLocaleString('fr-FR',{maximumFractionDigits:2});
 return '<p>Somme des lignes importées · '+f(clicks)+' clics · '+f(impressions)+' impressions'+(impressions?' · CTR '+f(100*clicks/impressions)+' % · position moyenne pondérée '+f(sum(x=>x.count*x.pos)/impressions):'')+'</p><strong>'+safe(axis)+'</strong>'+data.sort((a,b)=>b.click-a.click||b.count-a.count).slice(0,12).map(x=>'<p>'+safe(x.name)+' · '+f(x.click)+' clics · '+f(x.count)+' impressions · position '+f(x.pos)+'</p>').join('')
}
window.plSeoAdmin=(root,client)=>{
 if(document.getElementById('plSeoAdmin'))return;
 const box=document.createElement('details');box.id='plSeoAdmin';box.className='g-box';
 box.innerHTML='<summary>Référencement</summary><div data-audit aria-live="polite"></div><h4>Google Search Console</h4><p>Les données Google sont distinctes des visites du site. Importez un CSV de performances (requêtes, pages ou dates). Lecture dans ce navigateur uniquement, sans envoi ni conservation.</p><input type="file" accept=".csv,text/csv" aria-label="Importer les performances Google"><div data-report aria-live="polite">Aucune mesure Google importée.</div><p><a href="https://search.google.com/search-console/index?resource_id=https%3A%2F%2Fwww.place-local.fr%2F" target="_blank" rel="noopener">Vérifier l’indexation dans Search Console</a> · <a href="https://pagespeed.web.dev/analysis?url=https%3A%2F%2Fwww.place-local.fr%2F" target="_blank" rel="noopener">PageSpeed</a></p>';
 root.before(box);window.plGeoDashboard?.(box,client);
 const watch=document.createElement('details');
 const add=(root,tag,value)=>{const a=document.createElement(tag);a.textContent=value;root.append(a);return a};
 add(watch,'summary','Surveillance technique et historique');
 const result=add(watch,'div','');result.setAttribute('aria-live','polite');
 const actions='https://github.com/asencombrants00/Place-Locale/actions/workflows/listing-sitemap.yml';
 const action=add(watch,'a','Relancer l’audit et les sitemaps sur GitHub ↗');
 action.href=actions;action.target='_blank';action.rel='noopener noreferrer';action.className='pl-soft';
 add(watch,'p','Sur GitHub, choisissez Run workflow puis main et confirmez. Accès en écriture nécessaire.');
 box.append(watch);
 watch.ontoggle=async()=>{
  if(!watch.open)return;
  result.textContent='Lecture du dernier contrôle…';
  try{
   const r=await fetch('/assets/veille-seo.json',{cache:'no-store'});if(!r.ok)throw Error();
   const v=await r.json(),x=v.history[0],date=t=>t?new Date(t).toLocaleString('fr-FR',{timeZone:'Europe/Paris'}):'non disponible';
   result.replaceChildren();
   const line=t=>add(result,'p',t);
   line(x.total+' pages · '+x.indexable+' techniquement indexables · '+x.noindex+' en noindex. Seule Search Console confirme l’indexation Google.');
   line(x.geo+' communes publiées dont '+x.local+' éligibles · '+x.listings+' annonces dans le sitemap.');
   line('Génération des sitemaps le '+date(v.generated)+' · contrôle de '+x.mode+' le '+date(x.at));
   line('GitHub Actions · '+(x.mode!=='production'?'premier contrôle en ligne attendu':Date.now()-Date.parse(x.at)>9*3600000?'contrôle en retard':x.critical.length?'incident détecté':'dernier contrôle effectué')+' · programmation toutes les 6 h.');
   line(x.http+' erreurs HTTP · '+x.broken+' liens cassés · '+x.issues+' anomalies');
   for(const issue of [...x.critical,...v.broken,...v.errors.map(a=>a.join(' · '))])line(issue);
   add(result,'h4','Priorités');
   line(x.critical.length||x.broken||x.http||x.issues?'Corriger les incidents ci-dessus, puis relancer le contrôle.':'Contrôle technique sans anomalie. Vérifier la couverture Google et les impressions des pages locales.');
   const fresh=add(result,'details','');add(fresh,'summary','Nouvelles URL au dernier contrôle ('+x.added+')');
   for(const u of v.added||[])add(fresh,'p',u);
   const maps=add(result,'details','');add(maps,'summary','Sitemaps et pages indexables');
   for(const [url,n] of Object.entries(x.maps))add(maps,'p',url+' · '+n);
   fetch('/sitemap.xml',{cache:'no-store'}).then(r=>r.text()).then(xml=>{
    for(const n of new DOMParser().parseFromString(xml,'application/xml').getElementsByTagNameNS('http://www.sitemaps.org/schemas/sitemap/0.9','loc'))add(maps,'p',n.textContent);
   }).catch(()=>add(maps,'p','Sitemap indisponible.'));
   const engines=add(result,'div','');
   fetch('/assets/indexnow-state.json',{cache:'no-store'}).then(r=>r.json()).then(i=>add(engines,'p','IndexNow · '+date(i.last_submission)+' · HTTP '+i.http_status+' · '+i.submitted+' URL soumises · '+i.remaining+' en attente. Ce statut ne confirme aucune indexation.')).catch(()=>add(engines,'p','État IndexNow indisponible.'));
   const perf=add(result,'div','');add(perf,'h4','Vitesse de l’accueil · Lighthouse');
   const speed=v.speed||{};
   for(const k of ['mobile','desktop']){
    const m=speed[k];
    if(m)add(perf,'p','PageSpeed · '+m.device+' · '+date(m.at)+' · '+m.score+'/100 · LCP '+m.lcp+' s · CLS '+m.cls);
    if(speed[k+'Error'])add(perf,'p','PageSpeed '+k+' · '+date(speed.attempt)+' · '+speed[k+'Error']);
   }
   add(perf,'p','Contrôle PageSpeed prévu le lundi, sous réserve du quota Google. Dernier contrôle Lighthouse indépendant ci-dessous.');
   fetch('/assets/mesures-accueil.json',{cache:'no-store'}).then(r=>r.json()).then(data=>{
    for(const m of data){
      const samples=Array.isArray(m.scores)&&m.scores.length>1;
      const label=samples?' · médiane de '+m.scores.length+' essais ('+m.scores.join(', ')+')':'';
      add(perf,'p',m.device+' · '+date(m.at)+' · '+m.score+'/100'+label+' · LCP '+m.lcp+' s · CLS '+m.cls+(Number.isFinite(m.tbt)?' · Blocage '+m.tbt+' ms':'')+(m.cls>.1||m.lcp>=2.5||m.score<100?' · à optimiser (objectif 100/100)':' · objectifs atteints sur ce test'));
    }
   }).catch(()=>add(perf,'p','Pas encore de mesure enregistrée.'));
   const psi=add(perf,'a','Relancer sur PageSpeed Insights ↗');psi.href='https://pagespeed.web.dev/analysis?url=https%3A%2F%2Fwww.place-local.fr%2F';psi.target='_blank';psi.rel='noopener';
   const ex=add(result,'details','');add(ex,'summary','Motifs d’exclusion');
   const areas=(await (await fetch('/assets/secteurs.json',{cache:'no-store'})).json()).areas;
   for(const u of v.excluded){
    const reason=areas.find(c=>c.path===u)?.reason||(/-occasion\/|^\/pieces-detachees|^\/electromenager-reconditionne/.test(u)?'Catalogue sans vente correspondante':u.startsWith('/annonce/')?'Annonce retirée ou inactive':/annonce(-detail)?\.html/.test(u)?'Modèle sans annonce permanente':/404|hors-ligne|\(\d\)|_2/.test(u)?'Page technique ou ancienne copie':'Espace personnel, authentification ou administration');
    add(ex,'p',u+' · '+reason)
   }
   const hist=add(result,'details','');add(hist,'summary','Historique des contrôles');
   for(const h of v.history)add(hist,'p',date(h.at)+' · '+h.mode+' · '+h.indexable+' indexables · '+h.added+' nouvelles URL · '+h.critical.length+' incidents critiques');
  }catch{result.textContent='Historique indisponible. Vérifiez le dernier traitement sur GitHub.'}
 };
 box.querySelector('input').onchange=async e=>{
  const out=box.querySelector('[data-report]'),file=e.target.files[0];if(!file)return;
  try{if(file.size>5000000)throw Error();out.innerHTML=parse(await file.text())}catch{out.textContent='CSV non reconnu. Utilisez un export Search Console de moins de 5 Mo.'}
 };
 box.ontoggle=async()=>{
  if(!box.open)return;
  const out=box.querySelector('[data-audit]');out.textContent='Vérification en cours…';
  try{
   const get=async path=>{const r=await fetch(path,{cache:'no-store'});if(!r.ok)throw Error();return r};
   const a=await (await get('/assets/seo-bilan.json')).json();
   const xml=new DOMParser().parseFromString(await (await get('/sitemap-annonces.xml')).text(),'application/xml');
   if(xml.querySelector('parsererror'))throw Error();
   const urls=Array.from(xml.getElementsByTagNameNS('*','url'),x=>x.getElementsByTagNameNS('*','loc')[0].textContent);
   const {data,error}=await client.rpc('pl_funnel',{p_days:30});
   const list=error?[]:data||[],g=list.find(x=>x.kind==='source'&&x.label==='google_search');
   const actual=await client.from('listings').select('id').eq('status','published').limit(1000);
   let check='Comparaison avec les annonces indisponible.';
   if(!actual.error&&actual.data?.length<1000){
    const live=new Set(actual.data.map(x=>x.id)),indexed=new Set(urls.map(x=>x.slice(-37,-1)));
    check=[...live].filter(i=>!indexed.has(i)).length+' annonce(s) à intégrer · '+[...indexed].filter(i=>!live.has(i)).length+' à retirer.';
   }
   out.innerHTML='<p>'+Number(a.total)+' URL proposées dans le sitemap · '+urls.length+' annonces · '+Number(a.photos)+' photos · '+Number(a.catalog)+' pages thématiques ou locales · '+Number(a.pros)+' vitrines</p><p>'+check+'</p><h4>Métadonnées manquantes à la génération</h4>'+(a.missing.map(([u,t])=>'<p>'+safe(t)+' · '+safe(u)+'</p>').join('')||'<p>Aucune détectée.</p>')+'<a href="/sitemap.xml" target="_blank" rel="noopener">Voir le sitemap</a><h4>Audience Place Local · 30 jours</h4><p>Visiteurs quotidiens cumulés attribués à Google naturel présumé · '+(error?'indisponible':Number(g?.n||0))+'</p><strong>Annonces consultées</strong>'+list.filter(x=>x.kind==='listing').map(x=>'<p>'+safe(x.label)+' · '+Number(x.n)+' vues</p>').join('')+'<p>Le sitemap indique les pages proposées. Seule Search Console confirme leur indexation.</p>';
  }catch{out.textContent='Contrôle du sitemap indisponible. Réessayez en rouvrant la rubrique.'}
 }
}
})();
