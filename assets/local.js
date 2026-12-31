(()=>{
'use strict';
const one=s=>document.querySelector(s);
const el=(tag,text,parent)=>{const a=document.createElement(tag);a.textContent=text;parent.append(a);return a};
const emit=name=>{
 if(window.plAudienceAllowed?.()!==true)return;
 window.dispatchEvent(new CustomEvent('pl:conversion',{detail:{event:name}}));
 if(Array.isArray(window.dataLayer))window.dataLayer.push({event:name});
};
window.plMeasure=emit;
const warning=item=>!item.wanted&&item.state==='Fonctionnel'&&/\b(?:fuite|panne|defaut|dysfonctionnement)\b/.test(normalize(item.description).replace(/(?:sans|aucun[e]?|pas de|plus de) (?:fuite|panne|defaut|dysfonctionnement)/g,''));
window.plLocalResults=(results,requests)=>{
 if(window.plCatalogError)return;
 const list=new Map(results.map(x=>[x.id,x]));
 for(const card of document.querySelectorAll('#listingGrid .listing-card')){
  const x=list.get(card.dataset.id);
  if(x&&warning(x))el('small','État à préciser · lire la description',card.querySelector('.listing-info')||card).className='plWarning'
 }
 const gifts=one('#plGifts');
 if(!gifts)return;
 const offers=results.filter(x=>!x.wanted&&x.price===0);
 gifts.replaceChildren();gifts.hidden=!offers.length;
 if(offers.length){
  const box=el('section','',gifts);box.className='plLocal';
  el('h2','Appareils à donner',box);
  for(const x of offers.slice(0,6)){
   el('a',x.title+' · '+x.city+' · '+x.state,el('p','',box)).href=window.plSEO?.[x.id]||'/annonce.html?id='+encodeURIComponent(x.id)
  }
 }
 if(!results.length){
  const q=one('#searchInput')?.value.trim(),town=one('#locationInput')?.value.trim();
  one('#emptyState h3').textContent='Aucun appareil disponible'+(q?' pour « '+q+' »':'')+(town?' à '+town:'')+' pour le moment.';
  one('#emptyState p').textContent='Publiez votre besoin et votre budget pour recevoir des propositions locales.'
 }
};
window.plLocalDetail=(root,item)=>{
 emit('listing_viewed');
 if(item.wanted)return;
 const box=el('section','',root);box.className='plLocal';
 if(warning(item))el('p','La description mentionne un possible défaut. Demandez des précisions avant tout essai.',box).className='plWarning';
 el('p','L’état est déclaré par le vendeur. Place Local ne contrôle pas les appareils.',box);
 const details=el('details','',box);
 el('summary','Les vérifications avant de repartir avec votre appareil',details);
 for(const text of ['Marque et référence conformes','Dimensions adaptées','Défauts connus expliqués','Accessoires présents','État général vérifié','Démonstration demandée si elle est possible en sécurité','Prix et paiement convenus','Transport et chargement prévus']){
  const line=el('label','',details);
  el('input','',line).type='checkbox';line.append(' '+text)
 }
 el('small','Cette liste ne constitue ni une expertise ni une garantie.',details);
 el('a','Lire les conseils de sécurité',box).href='/securite.html';
 const row=el('div','',box);row.className='plActions';
 const tryIt=el('button','Demander si un essai est possible',row);tryIt.type='button';
 tryIt.onclick=()=>{try{sessionStorage.setItem('pl-essai',item.id)}catch{}one('#detailContact')?.click()};
};
document.addEventListener('DOMContentLoaded',()=>{
 const dlg=one('#localWelcome');
 if(dlg&&dlg.show){
  const key='pl-welcome-until';
  const seen=()=>{try{localStorage.setItem(key,String(Date.now()+2592000000))}catch{}};
  const show=()=>{
   try{if(Number(localStorage.getItem(key))>Date.now())return}catch{return}
   if(document.hidden||location.hash||one('dialog[open],input:focus,textarea:focus,select:focus,[contenteditable=true]:focus,.modal-backdrop:not(.hidden)'))return;
   const focused=document.activeElement;dlg.show();seen();focused?.focus({preventScroll:true})
  };
  dlg.addEventListener('close',seen);
  dlg.addEventListener('click',e=>{if(e.target.closest('a'))dlg.close()});
  setTimeout(show,15000);
  function scroll(){if(scrollY>.4*(document.documentElement.scrollHeight-innerHeight)){removeEventListener('scroll',scroll);show()}}
  addEventListener('scroll',scroll,{passive:true})
 }
 for(const x of document.querySelectorAll('.footer-bottom span'))if(/^© \d{4} Place Local$/.test(x.textContent))x.textContent='© '+new Date().getFullYear()+' Place Local';
 const form=one('#publishPageForm');
 if(form){
  const f=form.elements;
  const wanted=()=>f.listing_kind.value==='wanted';
  const more=document.createElement('details');more.className='plLocal';
  el('summary','Référence, état et retrait',more);
  const fields=[];
  for(const [name,title] of [['modele','Référence du modèle'],['age','Ancienneté'],['defauts','Défauts connus'],['interventions','Réparations effectuées'],['accessoires','Accessoires fournis'],['essai','Essai possible'],['acces','Étage et ascenseur'],['aide','Aide au chargement']]){
   const input=el('input','',el('label',title,more));input.maxLength=100;input.name='fiche_'+name;fields.push([input,title])
  }
  el('p','Ces détails seront publics. N’indiquez ni adresse exacte ni coordonnées.',more);
  const match=el('p','',form);match.className='plNote';match.hidden=true;
  f.description.closest('label').after(more,match);
  const prefs=document.createElement('fieldset');prefs.className='plLocal';
  el('legend','Votre recherche',prefs);
  const around=el('select','',el('label','Distance de déplacement ',prefs));
  for(const n of ['Non précisée','5 km','10 km','20 km','30 km','50 km','100 km'])around.add(new Option(n,n));
  const budget=el('select','',el('label','Budget ',prefs));
  for(const n of ['Montant maximum','À discuter','Don uniquement'])budget.add(new Option(n,n));
  const watch=el('input','',el('label','Me proposer aussi une alerte après publication ',prefs));watch.type='checkbox';
  el('small','Vous pourrez choisir la réception par e-mail avant de confirmer l’alerte.',prefs);
  more.after(prefs);
  const budgetChange=()=>{if(!wanted())return;
   if(budget.selectedIndex){if(!f.price.readOnly){budget.dataset.old=f.price.value;f.price.dataset.last=f.price.value};f.price.value='0';f.price.readOnly=true}
   else if(f.price.readOnly){f.price.readOnly=false;f.price.value=budget.dataset.old||''}
  };
  budget.onchange=budgetChange;
  const update=()=>{
   prefs.hidden=!wanted();if(wanted()&&budget.selectedIndex)budgetChange();
   more.hidden=wanted();
   match.hidden=true;
   if(wanted()||!f.category.value||!f.city.value||!f.title.value)return;
   const words=plSearchText(f.title.value).split(' ').filter(x=>x.length>3);
   const nearby=(window.placeLocaleListings||[]).filter(x=>x.wanted&&x.category===f.category.value&&normalize(x.city)===normalize(f.city.value)&&(!x.price||x.price>=Number(f.price.value))&&words.some(w=>plSearchText(x.title).split(' ').includes(w)));
   if(nearby.length){if(!match.dataset.seen){match.dataset.seen="1";emit("listing_matched")}
    match.hidden=false;match.textContent='Une recherche dans votre commune pourrait correspondre. ';
    const a=el('a','Voir la demande',match);a.href='/annonce.html?id='+encodeURIComponent(nearby[0].id);a.target='_blank';a.rel='noopener'
   }
  };
  form.addEventListener('input',update);form.addEventListener('change',update);
  form.addEventListener('click',()=>setTimeout(update,0));update();
  form.addEventListener('input',()=>emit(wanted()?'request_started':'listing_started'),{once:true});
  window.plWatchAfter=()=>wanted()&&watch.checked;
  window.plCompleteDescription=data=>{
   if(wanted()){
    if(around.selectedIndex)data.description+='\nDéplacement maximum : '+around.value;
    if(budget.selectedIndex)data.description+='\nBudget : '+budget.value;
    return;
   }
   const added=fields.filter(([x])=>x.value.trim()).map(([x,k])=>k+' : '+x.value.trim());
   if(added.length)data.description+='\n\n'+added.join('\n')
  }
 }
 one('#searchForm')?.addEventListener('submit',()=>{emit('search_performed');setTimeout(()=>{if(!window.plCatalogError&&Array.isArray(window.placeLocaleListings)&&one('#emptyState:not(.hidden)'))emit('search_zero_results')},300)});
 if(location.hash==='#offres'&&one('#accueil'))location.replace('/tarifs.html#offres');
});
})();
