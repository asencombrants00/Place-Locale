(()=>{
 const dash=document.querySelector('#adminDashboard'),box=document.querySelector('#operations'),nav=document.querySelector('a[href="#operations"]');
 const $=s=>box.querySelector(s),date=t=>new Date(t).toLocaleString('fr-FR');
 const put=(root,tag,value)=>{const a=document.createElement(tag);a.textContent=value;root.appendChild(a);return a};
 let busy=false;
 function paint(d){
  const cards=$('.op-cards'),tasks=$('.op-tasks');
  cards.replaceChildren();tasks.replaceChildren();
  nav.textContent='Pilotage'+(d.alerts?' · '+d.alerts+' à vérifier':'');
  $('#opState').textContent=d.pause?'Pause jusqu’au '+date(d.pause):d.alerts?'Inscriptions à vérifier':'Inscriptions ouvertes';
  $('#opTime').textContent='Contrôle du '+date(d.at)+' · '+d.pace+' admissions/s · '+d.connections+' connexions à la base sur '+d.max;
  for(const [label,n] of [['Comptes créés en 24 h',d.created],['En attente',d.pending],['En traitement',d.running],['Délai estimé',d.delay+' s'],['Délais expirés en 24 h',d.expired],['Alertes non lues',d.alerts]]){
   const el=put(cards,'div','');put(el,'b',n);put(el,'span',label);
  }
  for(const [n,title,hint,anchor] of [
   [d.partial,'Comptes incomplets','Vérifier le compte avant toute nouvelle inscription','directory'],
   [d.auth+d.error+d.lost,'Créations en erreur ou sans réponse','Réduire le débit si les erreurs continuent','surveillance'],
   [d.image,'Images refusées par le stockage','Examiner les diagnostics','desk'],
   [d.mail,'Confirmations non envoyées','Vérifier les comptes en attente','members'],
   [d.support,'Incidents non examinés','Ouvrir la surveillance','surveillance'],
   [d.payments,'Paiements en échec','Consulter le support avant toute nouvelle tentative','desk'],
   [d.photos,'Photos à examiner','Modérer les photos','profileModeration'],
   [d.reports,'Signalements reçus','Examiner les signalements','adminModeration'],
   [d.feedback,'Retours des testeurs','Lire les réponses','retours']
  ].sort((a,b)=>Number(b[0]>0)-Number(a[0]>0))){
   const a=put(tasks,'a','');a.href='#'+anchor;put(a,'b',n+' · '+title);put(a,'span',hint+' →');
  }
  for(const b of box.querySelectorAll('[data-op]')){
   b.hidden=(b.dataset.op==='resume'&&!d.pause)||(b.dataset.op==='pause'&&!!d.pause)||(b.dataset.op==='seen'&&!d.alerts);
   if(b.dataset.pace)b.setAttribute('aria-pressed',String(+b.dataset.pace===d.pace));
  }
  $('#opChanges').textContent='Dernier réglage '+(d.changed?date(d.changed):'par défaut')+' · Alertes d’inscription lues '+(d.seen?date(d.seen):'aucune validation');
 }
 async function refresh(action='read'){
  if(busy||dash.hidden||document.hidden)return;
  busy=true;box.querySelectorAll('button').forEach(b=>b.disabled=true);
  try{
   const {data,error}=await window.placeLocaleClient.rpc('pl_operations',{p_action:action});
   if(dash.hidden)return;
   if(error||!data)throw Error();
   paint(data);$('#opMessage').textContent=action==='read'?'':'Modification enregistrée.';
  }catch{
   $('#opState').textContent='Contrôle indisponible';
   $('#opMessage').textContent='Données non confirmées. Actualisez le contrôle ou reconnectez-vous.';
  }finally{busy=false;box.querySelectorAll('button').forEach(b=>b.disabled=false)}
 }
 async function check(){
  const output=$('#opPublic');output.textContent='Vérification en cours…';
  const checks=await Promise.all([['Accueil','/','listingGrid'],['Inscription','/inscription.html','fullSignupForm'],['Dépôt','/deposer-une-annonce.html','giftTab'],['Plan du site','/sitemap.xml','<loc>'],['IndexNow','/assets/indexnow-state.json','http_status'],['Audit SEO','/assets/veille-seo.json','history']].map(async([name,path,key])=>{
   try{
    const r=await fetch(path,{cache:'no-store',signal:AbortSignal.timeout(10000)}),s=await r.text();
    if(!r.ok||!s.includes(key))throw Error();
    if(name==='IndexNow'){const d=JSON.parse(s);return name+' · HTTP '+d.http_status+' · '+d.remaining+' en attente · '+date(d.last_submission)}
    if(name==='Audit SEO'){const d=JSON.parse(s).history.find(x=>x.mode==='production');return name+' · '+d.indexable+' indexables · '+d.broken+' liens cassés · '+d.issues+' anomalies · '+date(d.at)}
    return name+' · accessible';
   }catch{return name+' · à vérifier'}
  }));
  output.replaceChildren();checks.forEach(s=>put(output,'li',s));
 }
 box.onclick=e=>{
  const a=e.target.closest('button')?.dataset.op;if(!a)return;
  if(!['read','seen'].includes(a)&&!confirm('Confirmer ce réglage des inscriptions ?'))return;
  refresh(a);if(a==='read')check();
 };
 function start(){if(!dash.hidden){refresh();check()}}
 new MutationObserver(start).observe(dash,{attributes:true,attributeFilter:['hidden']});
 start();setInterval(()=>{if(!box.classList.contains('admin-folded'))refresh()},60000);
 window.addEventListener('hashchange',()=>{if(location.hash==='#operations')start()});
})();

(()=>{
 const history=document.getElementById('themeHistory');
 if(!history)return;
 const info=document.getElementById('themeInfo'),rows=document.getElementById('themeRows');
 let busy=false;
 async function versions(restore,latest){
  if(busy||document.getElementById('adminDashboard').hidden)return;
  if(restore&&!confirm('Remettre cette apparence en ligne ? La page sera actualisée et les changements non enregistrés seront perdus.'))return;
  busy=true;
  rows.replaceChildren();
  info.textContent=restore?'Restauration en cours…':'Lecture de l’historique…';
  try{
   const {data,error}=await window.placeLocaleClient.rpc('pl_admin_themes',{p_restore:restore||null,p_latest:latest||null});
   if(error||!Array.isArray(data))throw Error();
   if(restore){location.reload();return}
   info.textContent=data.length?'Choisissez la version qui précédait une modification.':'Les prochaines modifications seront sauvegardées ici.';
   for(const v of data){
    const row=document.createElement('article'),label=document.createElement('strong'),text=document.createElement('p'),restoreButton=document.createElement('button');
    row.style.cssText='padding:14px 0;border-top:1px solid #e8dfd9';
    label.textContent='Avant le '+new Date(v.saved).toLocaleString('fr-FR')+' · '+v.settings.season;
    text.textContent=[v.settings.headline||'Titre par défaut',v.settings.description,v.settings.accent,v.settings.ink,v.settings.background].filter(Boolean).join(' · ');
    restoreButton.type='button';restoreButton.className='btn btn-outline';restoreButton.textContent='Restaurer cette version';
    restoreButton.onclick=()=>versions(v.id,data[0].id);
    row.append(label,text,restoreButton);rows.append(row);
   }
  }catch{info.textContent='Opération non confirmée. Actualisez l’historique et vérifiez votre session.'}
  finally{busy=false}
 }
 history.ontoggle=()=>{if(history.open)versions()};
 document.getElementById('themeRead').onclick=()=>versions();
})();
