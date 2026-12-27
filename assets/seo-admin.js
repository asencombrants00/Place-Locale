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
   const list=error?[]:data||[],g=list.find(x=>x.kind==='source'&&x.label==='google');
   const actual=await client.from('listings').select('id').eq('status','published').limit(1000);
   let check='Comparaison avec les annonces indisponible.';
   if(!actual.error&&actual.data?.length<1000){
    const live=new Set(actual.data.map(x=>x.id)),indexed=new Set(urls.map(x=>x.slice(-37,-1)));
    check=[...live].filter(i=>!indexed.has(i)).length+' annonce(s) à intégrer · '+[...indexed].filter(i=>!live.has(i)).length+' à retirer.';
   }
   out.innerHTML='<p>'+Number(a.total)+' URL proposées dans le sitemap · '+urls.length+' annonces · '+Number(a.photos)+' photos · '+Number(a.catalog)+' pages thématiques ou locales · '+Number(a.pros)+' vitrines</p><p>'+check+'</p><h4>Métadonnées manquantes à la génération</h4>'+(a.missing.map(([u,t])=>'<p>'+safe(t)+' · '+safe(u)+'</p>').join('')||'<p>Aucune détectée.</p>')+'<a href="/sitemap.xml" target="_blank" rel="noopener">Voir le sitemap</a><h4>Audience Place Local · 30 jours</h4><p>Visiteurs quotidiens cumulés attribués à Google · '+(error?'indisponible':Number(g?.n||0))+'</p><strong>Annonces consultées</strong>'+list.filter(x=>x.kind==='listing').map(x=>'<p>'+safe(x.label)+' · '+Number(x.n)+' vues</p>').join('')+'<p>Le sitemap indique les pages proposées. Seule Search Console confirme leur indexation.</p>';
  }catch{out.textContent='Contrôle du sitemap indisponible. Réessayez en rouvrant la rubrique.'}
 }
}
})();
