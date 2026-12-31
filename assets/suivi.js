(()=>{
const $=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[<>"'&]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const client=()=>window.placeLocaleClient,login=async()=>{await window.placeLocaleReady;return (await client()?.auth.getSession())?.data?.session};
const val=id=>$('#'+id)?.value?.trim()||'';
const specs=['capacity_kg','width_cm','height_cm','depth_cm'];
function criteria(){
 const city=val('locationInput'),town=typeof resolveCity==='function'&&resolveCity(city);
 return {q:val('searchInput'),category:val('categoryFilter'),brand:val('plBrand'),city,cp:town?.postalCode||'',radius:val('distanceFilter'),min:val('priceMin'),max:val('priceMax'),state:val('stateFilter'),...Object.fromEntries(specs.map(k=>[k,$('#filters [name="'+k+'"]')?.value||'']))}
}
async function rpc(op='read',id=null,c={},mail=false){
 const r=await client().rpc('pl_saved',{p_op:op,p_id:id,p_data:c,p_mail:mail});
 if(r.error||!r.data)throw Error(r.error?.code==='23505'?'Cette alerte existe déjà.':'Vérifiez la validation de votre compte et les critères de recherche.');
 return r.data
}
const labels={q:'Appareil ou mots-clés',brand:'Marque',category:'Catégorie',state:'État',city:'Commune',cp:'Code postal',radius:'Rayon (km)',min:'Prix minimum (€)',max:'Prix maximum (€)',capacity_kg:'Capacité minimum (kg)',width_cm:'Largeur maximum (cm)',height_cm:'Hauteur maximum (cm)',depth_cm:'Profondeur maximum (cm)'};
function editor(c={},row){
 const d=window.plDialog('Soyez informé des nouvelles annonces', '<form><p>Recevez les annonces correspondantes dans vos notifications. Cochez l’option e-mail pour les recevoir aussi par courrier électronique.</p>'+Object.entries(labels).map(([k,v],i)=> (i===7?'<details><summary>Budget et dimensions</summary>':'')+'<label>'+v+'<input '+(i>=6?'type="number" step="0.01" min="0" max="9999999"':k==='cp'?'pattern="[0-9]{5}" inputmode="numeric"':'maxlength="85"')+' name="'+k+'" value="'+esc(c[k])+'"></label>').join('')+'</details><small>Sans rayon, seule la commune choisie est prise en compte.</small><label><input name="mail" type="checkbox" '+(row?.mail?'checked':'')+'> Je souhaite aussi recevoir ces alertes par e-mail. Modifiable dans Mon compte.</label><output role="status"></output><button class="pl-go">Enregistrer mon alerte</button></form>');
 const f=d.querySelector('form'),out=f.querySelector('output');
 f.onsubmit=async e=>{
  e.preventDefault();const obj=Object.fromEntries(new FormData(f));delete obj.mail;
  for(const k in obj)obj[k]=obj[k].trim();
  if(!Object.keys(labels).some(k=>!['radius','cp'].includes(k)&&obj[k])){out.textContent='Saisissez au moins un critère.';return}
  if(obj.min&&obj.max&&Number(obj.min)>Number(obj.max)){out.textContent='Le minimum dépasse le maximum.';return}
  if(!obj.city&&(obj.radius||obj.cp)){out.textContent='Précisez la commune.';return}
  const submit=f.querySelector('button');submit.disabled=true;
  try{
   if(obj.city){
    const cities=await window.plCityData(client());
    const norm=x=>x.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/g,'');
    const choices=cities.filter(t=>norm(t.nom)===norm(obj.city)&&(!obj.cp||t.codesPostaux.includes(obj.cp)));
    if(choices.length!==1)throw Error('Vérifiez la commune et le code postal.');
    obj.city=choices[0].nom;obj.cp=obj.cp||choices[0].codesPostaux[0]
   }
   const data=await rpc('save',row?.id||null,obj,f.elements.mail.checked);
   if(!row)window.plMeasure?.('alert_created');show(data);f.innerHTML='<p role="status">Alerte enregistrée. Retrouvez-la dans Mon compte.</p><button class="pl-go" type="button">Terminer</button>';f.querySelector('button').onclick=()=>d.close()
  }catch(err){out.textContent=err.message;submit.disabled=false}
 }
}
function show(data){
 const panel=$('#plSaved');
 if(panel){
  panel.innerHTML='<h3>Mes recherches enregistrées</h3>'+data.filters.map((r,i)=>'<div><p>'+esc(Object.entries(r.criteria).filter(([k,v])=>v&&k!=='cp').map(([k,v])=>labels[k]+' · '+v).join(' / '))+'</p><small>'+(!r.enabled?'En pause':r.mail?'Site et e-mail':'Sur le site')+'</small><div><button class="pl-soft" data-edit="'+i+'">'+(r.enabled?'Modifier':'Réactiver')+'</button>'+(r.enabled?'<button class="pl-soft" data-pause="'+i+'">Suspendre</button>':'')+'<button class="pl-soft" data-delete="'+i+'">Supprimer</button></div></div>').join('')+'<button class="pl-soft" data-new>Créer une alerte</button><output role="status"></output>';
  panel.onclick=async e=>{
   const b=e.target.closest('button');if(!b)return;
   if(b.hasAttribute('data-new'))return editor();
   const [op,n]=Object.entries(b.dataset)[0],r=data.filters[n];
   if(op==='edit')return editor(r.criteria,r);
   if(op==='delete'&&!confirm('Supprimer cette alerte ?'))return;
   try{show(await rpc(op,r.id))}catch(err){panel.querySelector('output').textContent=err.message}
  }
 }
 if($('#notificationList')||panel){
  $('#plNews')?.remove();
  if(data.news?.length){
   const el=document.createElement('section');el.className='pl-v2 pl-box';el.id='plNews';
   el.innerHTML='<h2>Vos alertes</h2>'+data.news.map(n=>'<p><a href="/annonce.html?id='+encodeURIComponent(n.sale)+'">'+esc(n.title)+(n.previous!=null?' · Baisse de '+esc(n.previous)+' € à '+esc(n.price)+' €':' · Nouvelle vente à '+esc(n.price)+' €')+'</a></p>').join('');
   ($('#notificationList')||panel).before(el)
  }
 }
 if($('#favoritesEmpty')){
  const host=$('#plTrack')||document.createElement('section');host.id='plTrack';host.className='pl-v2 pl-box';
  const sales=(window.placeLocaleListings||[]).filter(a=>!a.wanted&&favorites.includes(a.id));
  host.hidden=!sales.length;host.innerHTML='<h2>Baisses de prix</h2><p>Recevoir une notification sur Place Local pour les appareils cochés.</p>'+sales.map(a=>'<label><input type="checkbox" value="'+esc(a.id)+'" '+(data.watches.includes(a.id)?'checked':'')+'> '+esc(a.title)+'</label>').join('')+'<output role="status"></output>';
  $('#favoritesEmpty').after(host);
  host.onchange=async e=>{const b=e.target;b.disabled=true;try{show(await rpc(b.checked?'watch':'unwatch',b.value))}catch(err){b.checked=!b.checked;b.disabled=false;host.querySelector('output').textContent=err.message}}
 }
}
window.plRefreshWatches=async()=>{try{show(await rpc())}catch{if($('#plSaved'))$('#plSaved').textContent='Les alertes sont disponibles après validation du compte.'}};
document.addEventListener('click',async e=>{
 const b=e.target.closest('[data-watch],[data-wanted],[data-wider],[data-budget],[data-similar]');if(!b)return;
 if(b.hasAttribute('data-wider')){$('#distanceFilter').value='';$('#sortSelect').value='nearest';render();return}
 if(b.hasAttribute('data-budget')){$('#priceMin').value=$('#priceMax').value='';render();return}
 if(b.hasAttribute('data-similar')){$('#searchInput').value=$('#plBrand').value='';render();return}
 const c=criteria(),want=b.hasAttribute('data-wanted');
 if(want)Object.assign(c,{title:[c.q||c.category,c.brand].filter(Boolean).join(' '),price:c.max,brand:c.brand||'Toutes marques',description:Object.entries(c).filter(([k,v])=>v&&labels[k]&&!['cp','q','city','brand','category'].includes(k)).map(([k,v])=>labels[k]+' · '+v).join('\n')});
 if(!await login())return window.plAsk(want?'wanted':'alert',null,c);
 if(want){window.plSaveAction({kind:'wanted',criteria:c});location.assign(window.plResume())}else editor(c)
});
window.plEmpty=n=>{
 const box=$('#plAlternatives');if(!box)return;
 $('#plAlertLink').hidden=!n;
 if(!n && !window.plCatalogError){
 const town=val('locationInput')||document.body.dataset.place,what=val('searchInput')||val('categoryFilter')||document.body.dataset.device;
 const wanted=document.querySelector('[data-kind=wanted][aria-selected=true]'),budget=val('priceMax'),part=what==='Pièces détachées';
 $('#emptyState h3').textContent=(wanted?'Aucune demande':budget?'Aucun appareil dans votre budget':'Aucun résultat')+(what?' pour « '+what+' »':'')+(town?' à '+town:'')+' pour le moment.';
 $('#emptyState p').textContent=wanted?'Vous avez un appareil à proposer ? Rendez-le visible dans votre secteur.':part?'Indiquez la référence de votre appareil et la pièce recherchée.':'Publiez votre besoin et votre budget. Les vendeurs du secteur pourront vous proposer leur appareil.';
 const btn=$('#emptyState [data-wanted]'),watch=$('#emptyState [data-watch]');
 if(btn)btn.hidden=!!wanted;
 if(watch)watch.hidden=!!wanted;
 let offer=$('#plOfferLink');if(!offer){offer=document.createElement('a');offer.id='plOfferLink';offer.href='/deposer-une-annonce.html';offer.textContent='Vendre ou donner';box.before(offer)}
 offer.hidden=!wanted;
 box.innerHTML=(val('distanceFilter')?'<button class="pl-soft" data-wider>Voir les communes plus éloignées</button>':'')+(val('priceMin')||val('priceMax')?'<button class="pl-soft" data-budget>Retirer le budget</button>':'')+(val('searchInput')||val('plBrand')?'<button class="pl-soft" data-similar>Voir les appareils similaires</button>':'')
 }
};
window.plRelated=async(item,all,root)=>{
 try{await loadCommunes()}catch{}
 if(!$('#detailContact')||!root.isConnected)return;
 const loc=x=>{const c=resolveCity(x.city,x.postalCode);return c?[c.longitude,c.latitude]:null};
 const a=loc(item),score=x=>{
 const b=loc(x);let n=x.brand&&x.brand.toLowerCase()===item.brand.toLowerCase()?3:0;
 if(a&&b)n+=3/(1+Math.hypot((a[0]-b[0])*78,(a[1]-b[1])*111)/25);
 else if(item.city===x.city)n+=3;
 n+=2/(1+Math.abs(x.price-item.price)/Math.max(item.price,1));
 for(const k of specs)if(x.tech?.[k]&&x.tech[k]===item.tech?.[k])n++;
 return n
 };
 const related=all.filter(x=>x.id!==item.id&&!x.wanted&&x.category===item.category).sort((a,b)=>score(b)-score(a)).slice(0,3);
 if(related.length&&!$('#plRelated'))root.insertAdjacentHTML('beforeend','<section id="plRelated" class="pl-box pl-v2"><h2>Ces annonces pourraient aussi vous intéresser</h2><div class="pl-related">'+related.map(x=>'<a href="/annonce.html?id='+encodeURIComponent(x.id)+'">'+(x.images[0]?'<img alt="" loading="lazy" src="'+esc(x.images[0])+'">':'')+'<strong>'+esc(x.title)+'</strong><br>'+esc(x.city)+' · '+esc(x.price)+' €</a>').join('')+'</div></section>')
};
document.addEventListener('DOMContentLoaded',async()=>{
 if($('#plSaved')||$('#notificationList')||$('#favoritesEmpty')){
  if($('#plSaved')&&!client())for(let i=0;i<30&&!client();i++)await new Promise(r=>setTimeout(r,150));
  if(await login())window.plRefreshWatches()
 }
 if($('#plAlternatives')){
  await window.placeLocaleReady;
  if(!window.plCatalogError)window.plEmpty($('#listingGrid').children.length);
  const a=window.plReadAction();
  const query=new URLSearchParams(location.search);
  if(a?.kind!=='alert'&&query.has('alerte')&&query.get('cat')){const c={category:query.get('cat'),city:query.get('ville')};if(await login())editor(c);else window.plAsk('alert',null,c)}
  if(a?.kind==='alert'&&new URLSearchParams(location.search).has('alerte')&&await login()){window.plClearAction();editor(a.criteria)}
 }
});
})();
(()=>{
 const step=window.plEvent=async(kind,label='')=>{
  try{
   if(!window.plAudienceAllowed?.())return;
   const [,id]=(localStorage.getItem('pl-day-visitor')||'').split('/');
   if(id&&window.placeLocaleClient)await window.placeLocaleClient.rpc('pl_step',{p_visitor:id,p_kind:kind,p_label:label})
  }catch{}
 };
 document.addEventListener('click',e=>{
  if(e.target.closest('[data-fav]'))step('favorite');
  if(e.target.closest('#detailContact,#detailOffer'))step('contact')
 },true);
 document.getElementById('fullSignupForm')?.addEventListener('input',()=>step('start'),{once:true});
 document.getElementById('searchForm')?.addEventListener('submit',()=>setTimeout(track,100));
 let t;
 function track(){
  const v=id=>document.getElementById(id)?.value||'';
  if(!document.getElementById('listingGrid')||!window.placeLocaleListings)return;
  const q=v('searchInput'),cat=v('categoryFilter'),city=v('locationInput');
  if(!q&&!cat&&!city&&!v('priceMax')&&!v('plBrand')&&!document.body.dataset.device)return;
  step('search');if(!document.querySelector('#listingGrid .listing-card'))step('empty');
  if(city&&typeof resolveCity==='function'&&resolveCity(city))step('town',resolveCity(city).name);
  const x=q.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  const device=[[/lave.?linge|machine a laver/,'Lave-linge'],[/frigo|refrigerateur/,'Réfrigérateur'],[/lave.?vaisselle/,'Lave-vaisselle'],[/seche.?linge/,'Sèche-linge'],[/aspirateur/,'Aspirateur'],[/micro.?onde/,'Micro-ondes'],[/four/,'Four'],[/plaque/,'Plaque'],[/congelateur/,'Congélateur']].find(([r])=>r.test(x))?.[1]||cat||document.body.dataset.device;
  if(device)step('device',device);
  if(city&&typeof resolveCity==='function'){
   const t=resolveCity(city);if(t)window.plMarket?.(t.name,t.postalCode||t.codesPostaux?.[0],cat,!document.querySelector('#listingGrid .listing-card'))
  }
 }
 document.addEventListener('DOMContentLoaded',async()=>{
  await window.placeLocaleReady;
  if(document.body.classList.contains('page-search')){
   clearTimeout(t);t=setTimeout(track,850);
   document.addEventListener('input',e=>{if(e.target.closest('#searchForm,#filters')){clearTimeout(t);t=setTimeout(track,1200)}})
  }
  if((await window.placeLocaleClient?.auth.getSession())?.data?.session)step('return')
 })
})();
