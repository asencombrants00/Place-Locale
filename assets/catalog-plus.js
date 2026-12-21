(()=>{
 const $=id=>document.getElementById(id);
 const escape=s=>String(s??'').replace(/[<>"'&]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
 const specs=[['capacity_kg','Capacité','kg'],['width_cm','Largeur','cm'],['height_cm','Hauteur','cm'],['depth_cm','Profondeur','cm']];
 const form=$('publishPageForm'),filters=$('filters');
 function fields(filter){
  return '<div class="pl-spec-grid">'+(filter?'<label>Marque<input id="plBrand" type="search" placeholder="Toutes"></label>':'')+specs.map(([k,t,u])=>'<label>'+t+(filter?(u==='kg'?' min.':' max.'):'')+' ('+u+')<input name="'+k+'" type="number" step="0.01" min="0.01" max="999" inputmode="decimal" placeholder="—"></label>').join('')+
  '<label>Classe énergétique<select name="energy_class"><option value="">'+(filter?'Toutes':'Non précisée')+'</option>'+['A','B','C','D','E','F','G','A+','A++','A+++'].map(s=>'<option>'+s+'</option>').join('')+'</select></label></div>'+
  '<div class="pl-spec-grid"><label class="pl-switch">Livraison locale<input type="checkbox" name="local_delivery"></label><label class="pl-switch">Installation<input type="checkbox" name="installation"></label></div>';
 }
  window.plSpecs=data=>Object.fromEntries([...specs.map(([k])=>[k,data[k]?Number(data[k]):null]),['energy_class',data.energy_class||null],['local_delivery',!!data.local_delivery],['installation',!!data.installation]]);
 window.plMySpecs=(db,items)=>{
  for(const node of document.querySelectorAll('[data-edit-tech]')){
   const item=items.find(r=>r.id===node.dataset.editTech);
   if(!item)continue;
   node.innerHTML='<summary>Modifier les caractéristiques et services</summary><form>'+fields(false)+'<button class="button secondary">Enregistrer</button><output role="status"></output></form>';
   const f=node.querySelector('form');
   for(const e of f.elements)if(e.name){if(e.type==='checkbox')e.checked=!!item[e.name];else e.value=item[e.name]??''}
   f.onsubmit=async ev=>{
    ev.preventDefault();const button=f.querySelector('button'),msg=f.querySelector('output');button.disabled=true;
    try{
     const r=await db.rpc('pl_edit_specs',{p_listing:item.id,p_values:window.plSpecs(Object.fromEntries(new FormData(f)))});
     if(!r.data||r.error)throw Error();
     msg.textContent=' Modifications enregistrées.';
    }catch{msg.textContent=' Impossible de modifier cette annonce.'}
    finally{button.disabled=false}
   };
  }
 };
 if(form){
  const block=document.createElement('details');block.className='pl-spec';block.innerHTML='<summary>Caractéristiques et services locaux</summary><small></small>'+fields(false);
  form.querySelector('.publish-check').before(block);
  const label=()=>block.querySelector('small').textContent=form.elements.listing_kind.value==='wanted'?'Facultatif. Indiquez la capacité minimale, les dimensions maximales et les services souhaités.':'Facultatif. Cochez uniquement les services que vous proposez en personne, sans expédition.';
  form.querySelectorAll('[data-kind]').forEach(t=>t.addEventListener('click',()=>setTimeout(label)));
  form.addEventListener('invalid',e=>{if(block.contains(e.target))block.open=true},true);
  window.addEventListener('DOMContentLoaded',label);label();

 }
 if(filters){
  const block=document.createElement('details');block.className='pl-spec';
  block.innerHTML='<summary>Marque, capacité, dimensions et livraison</summary>'+fields(true);
  const end=filters.querySelector('.filter-footnote');if(end)end.before(block);else filters.append(block);
  const by=k=>block.querySelector('[name="'+k+'"]');
  const apply=()=>{if(typeof render==='function')render()};
  block.addEventListener('input',apply);
  $('clearFilters')?.addEventListener('click',()=>{for(const inp of block.querySelectorAll('input,select')){if(inp.type==='checkbox')inp.checked=false;else inp.value=''}apply()});
  window.plMatch=item=>{const x=item.tech;
   return item.brand.toLocaleLowerCase('fr').includes($('plBrand').value.trim().toLocaleLowerCase('fr'))&&specs.every(([k])=>!by(k).value||(x[k]!=null&&(k==='capacity_kg'?Number(x[k])>=Number(by(k).value):Number(x[k])<=Number(by(k).value))))&&
   (!by('energy_class').value||by('energy_class').value===x.energy_class)&&['local_delivery','installation'].every(k=>!by(k).checked||x[k]);
  };
 }
 const fmt=(n,u)=>n==null?'':Number(n).toLocaleString('fr-FR')+' '+u;
 const service=(x,k)=>x[k]?(x.listing_kind==='wanted'?'Souhaitée':'Proposée'):'Non précisée';
 window.plTags=(i,full=false)=>{
  const x=i.tech,items=[x.capacity_kg!=null?fmt(x.capacity_kg,'kg'):'',x.energy_class?'Classe '+x.energy_class:'',x.local_delivery?'Livraison locale'+(i.wanted?' souhaitée':''):'',x.installation?'Installation'+(i.wanted?' souhaitée':''):''];
  if(full)for(const [k,t,u] of specs.slice(1))if(x[k]!=null)items.push(t+' '+fmt(x[k],u));
  return items.some(Boolean)?'<div class="pl-tags">'+items.filter(Boolean).map(t=>'<span>'+escape(t)+'</span>').join('')+'</div>':'';
 };
 if(!$('listingGrid')&&!document.body.classList.contains('page-detail'))return;
 const key='pl-compare-v1';let ids=[];
 try{ids=JSON.parse(sessionStorage.getItem(key)||'[]').filter(x=>typeof x==='string').slice(0,3)}catch{}
 const tray=document.createElement('div'),dialog=document.createElement('dialog');
 tray.className='pl-tray';tray.hidden=true;dialog.className='pl-compare';dialog.setAttribute('aria-label','Comparateur des appareils');
 tray.innerHTML='<button type="button"></button><button type="button">Vider</button>';document.body.append(tray,dialog);
 const label=id=>ids.includes(id)?'✓ Sélectionné':'＋ Comparer';
 window.plCompare=i=>i.wanted?'':'<button type="button" class="pl-pick" data-compare="'+escape(i.id)+'" aria-pressed="'+ids.includes(i.id)+'">'+label(i.id)+'</button>';
 function sync(){
  const list=window.placeLocaleListings;if(!Array.isArray(list))return;
  ids=ids.filter(id=>list.some(i=>i.id===id&&!i.wanted));
  try{sessionStorage.setItem(key,JSON.stringify(ids))}catch{}
  tray.hidden=!ids.length;tray.firstChild.textContent='Comparer ('+ids.length+'/3)';tray.firstChild.disabled=ids.length<2;
  for(const btn of document.querySelectorAll('[data-compare]')){btn.textContent=label(btn.dataset.compare);btn.setAttribute('aria-pressed',String(ids.includes(btn.dataset.compare)))}
 }
 window.plCompareSync=sync;
 document.addEventListener('click',e=>{
   const btn=e.target.closest('[data-compare]');if(!btn)return;
   const id=btn.dataset.compare;
   if(ids.includes(id))ids=ids.filter(x=>x!==id);else if(ids.length<3)ids.push(id);else {alert('Vous pouvez comparer trois appareils. Retirez-en un pour poursuivre.');return}
   sync();
 });
 tray.lastChild.onclick=()=>{ids=[];sync()};
 tray.firstChild.onclick=()=>{
  sync();if(ids.length<2)return;
  const items=ids.map(id=>window.placeLocaleListings.find(i=>i.id===id));
  const rows=[['Prix',i=>fmt(i.price,'€')],['Commune',i=>i.city],['État',i=>i.state],['Marque',i=>i.brand],...specs.map(([k,t,u])=>[t,i=>fmt(i.tech[k],u)]),['Énergie',i=>i.tech.energy_class],['Livraison locale',i=>service(i.tech,'local_delivery')],['Installation',i=>service(i.tech,'installation')],['Vendeur',i=>i.pro?'Professionnel':'Particulier']];
  dialog.innerHTML='<header><h2>Comparer les appareils</h2><button type="button">Fermer</button></header><div style="overflow:auto"><table><tbody><tr><th>Appareil</th>'+items.map(i=>'<td><a href="annonce.html?id='+encodeURIComponent(i.id)+'">'+(i.images?.[0]?'<img alt="" src="'+escape(i.images[0])+'">':'')+escape(i.title)+'</a></td>').join('')+'</tr>'+rows.map(([t,f])=>'<tr><th scope="row">'+t+'</th>'+items.map(i=>'<td>'+escape(f(i)||'—')+'</td>').join('')+'</tr>').join('')+'</tbody></table></div><small>— Information non renseignée</small>';
  dialog.querySelector('button').onclick=()=>dialog.close();dialog.showModal();
 };
})();
