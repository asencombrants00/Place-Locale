(()=>{
'use strict';
let install;
const $=s=>document.querySelector(s);
window.addEventListener('beforeinstallprompt',e=>{
 e.preventDefault();install=e;
 const b=$('#plInstall');if(!b)return;
 b.hidden=false;b.onclick=async()=>{b.hidden=true;await install.prompt();install=null}
});
if('serviceWorker' in navigator&&location.protocol==='https:')navigator.serviceWorker.register('/pl-worker.js?v=pl-mineral3',{updateViaCache:'none'}).catch(()=>{});
const btn=(label,fn)=>{const b=document.createElement('button');b.type='button';b.className='pl-soft';b.textContent=label;b.onclick=fn;return b};
window.plShare=(id,title,price,city,custom)=>{
 const link=new URL(custom||window.plSEO?.[id]||'/annonce.html?id='+encodeURIComponent(id),location.origin);
 if(link.origin!==location.origin)return;
 const url=link.href,text=[title,price!=null?price+' €':'',city,'Place Local'].filter(Boolean).join(' · ');
 const d=window.plDialog('Partager','<p></p><div class="pl-channels"></div><output role="status"></output>');
 d.querySelector('p').textContent=text;
 const list=d.querySelector('div'),enc=encodeURIComponent,t=enc(text+' '+url);
 const track=()=>{if(id)window.plAdEvent?.(id,'share')};
 if(navigator.share)list.append(btn('Partager sur cet appareil · Messenger si disponible',async()=>{
  track();try{await navigator.share({title,text,url})}catch(e){if(e.name!=='AbortError')d.querySelector('output').textContent='Utilisez la copie du lien.'}
 }));
 for(const [name,href] of Object.entries({WhatsApp:'https://wa.me/?text='+t,Facebook:'https://www.facebook.com/sharer/sharer.php?u='+enc(url),SMS:'sms:?body='+t,'E-mail':'mailto:?subject='+enc(title)+'&body='+t})){
  const a=document.createElement('a');a.textContent=name;a.href=href;a.className='pl-soft';a.rel='noopener noreferrer';if(href.startsWith('https'))a.target='_blank';a.onclick=track;list.append(a)
 }
 list.append(btn('Copier le lien',async()=>{track();try{await navigator.clipboard.writeText(url);d.querySelector('output').textContent='Lien copié.'}catch{const i=document.createElement('input');i.readOnly=true;i.value=url;list.append(i);i.select()}}))
};
window.plTools=(form,base={})=>{
 if(form.dataset.quality)return;form.dataset.quality='1';
 const box=document.createElement('div');box.className='pl-v2 pl-quality';
 box.innerHTML='<details><summary>Qualité de votre annonce <span></span></summary><ul></ul></details><progress max="100"></progress><small></small>';
 const input=form.elements.namedItem('description');if(!input)return;
 input.closest('label').after(box);
 const read=()=>({...base,...Object.fromEntries(new FormData(form))});
 const update=()=>{
  const a=read(),large=/lavage|froid|cuisson|lave-vaisselle/i.test(a.category),sale=a.listing_kind!=='wanted';
  const checks=[['Préciser le titre',(a.title||'').trim().length>=12],['Indiquer un prix ou un budget',String(a.price??'').trim()!==''],['Préciser la marque',!!a.brand?.trim()],['Décrire en détail',a.description.trim().length>=80],['Indiquer la commune',!!a.city?.trim()]];
  if(sale&&form.querySelector('#publishPhotos'))checks.push(['Ajouter au moins deux photos',form.querySelector('#publishPhotos').files.length>=2]);
  if(large)checks.push(['Renseigner les dimensions',!!(a.width_cm&&a.depth_cm&&a.height_cm)]);
  if(/lavage/i.test(a.category))checks.push(['Indiquer la capacité',!!a.capacity_kg]);
  const missing=checks.filter(x=>!x[1]),score=Math.round(100*(1-missing.length/checks.length));
  box.querySelector('span').textContent=' · '+score+' %';box.querySelector('progress').value=score;
  box.querySelector('small').textContent=missing[0]?.[0]||'Présentation complète';
  box.querySelector('ul').replaceChildren(...checks.map(([s,v])=>{const el=document.createElement('li');el.textContent=(v?'✓ ':'○ ')+s;return el}))
 };
 box.append(btn('✨ Améliorer ma description',()=>{
  const a=read(),wanted=a.listing_kind==='wanted';
  const line=[['Marque',a.brand],['Modèle',a.model],['État',a.state],['Capacité',a.capacity_kg,' kg'],['Largeur',a.width_cm,' cm'],['Hauteur',a.height_cm,' cm'],['Profondeur',a.depth_cm,' cm'],['Classe énergétique',a.energy_class]].filter(x=>x[1]).map(([k,v,u])=>k+' · '+v+(u||'')).join('\n');
  const first=a.title?.trim()?(wanted?'Je recherche ':'Je propose ')+a.title.trim()+(a.city?' à '+a.city:'')+'.':'';
  const d=window.plDialog('Votre description','<label>Aperçu modifiable<textarea rows="9" maxlength="5000"></textarea></label><p role="status"></p>');
  const t=d.querySelector('textarea');t.value=[first,line,a.description.trim()].filter(Boolean).join('\n\n');
  d.append(btn('Utiliser ce texte',()=>{if(!t.value.trim()||t.value.length>5000){d.querySelector('p').textContent='Prévoyez de 1 à 5 000 caractères.';return}input.value=t.value;input.dispatchEvent(new Event('input',{bubbles:true}));d.close()}),btn('Garder mon texte',()=>d.close()))
 }));
 form.addEventListener('input',update);form.addEventListener('change',update);form.addEventListener('click',e=>{if(e.target.closest('[data-kind]'))update()});update()
};
document.addEventListener('DOMContentLoaded',()=>{
 const f=$('#publishPageForm');if(f)window.plTools(f);
 const host=$('#plPublished');if(host)try{
 const a=JSON.parse(sessionStorage.getItem('pl-new-sale'));sessionStorage.removeItem('pl-new-sale');
 if(a&&Date.now()-a.at<120000){host.hidden=false;
 if(a.wanted){if(!Number(a.price))a.price=null;
  host.querySelector('strong').textContent='Votre recherche est en ligne !';
  host.querySelector('p').textContent='Les vendeurs peuvent vous proposer un appareil. Retirez votre demande dès que vous avez trouvé.';
  if(a.watch)host.append(btn('Choisir mes alertes',()=>location.assign('/recherche.html?alerte=1&cat='+encodeURIComponent(a.category)+'&ville='+encodeURIComponent(a.city))))
 }
 host.append(btn(a.wanted?'Voir ma recherche':'Voir mon annonce',()=>location.assign('/annonce.html?id='+encodeURIComponent(a.id))));
 host.append(btn(a.wanted?'Partager ma recherche':'Partager mon annonce',()=>window.plShare(a.id,a.title,a.price,a.city)))}
 }catch{}
});
})();
