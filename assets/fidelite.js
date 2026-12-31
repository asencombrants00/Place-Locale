(()=>{
'use strict';
const by=id=>document.getElementById(id);
function el(tag,text,parent,cls){
 const a=document.createElement(tag);if(cls)a.className=cls;if(text!=null)a.textContent=text;parent?.append(a);return a
}
function action(p,t,fn){
 const b=el('button',t,p,'pl-soft');b.type='button';
 b.onclick=async()=>{b.disabled=true;try{await fn(b)}catch{let out=p.querySelector('[data-failure]');if(!out){out=el('p','',p);out.dataset.failure='';out.role='alert'}out.textContent='Opération impossible. Vérifiez votre connexion, les informations saisies et vos droits.'}finally{b.disabled=false}};return b
}
function group(p,t){const d=el('details',null,p);el('summary',t,d);return d}
function link(p,t,url){const a=el('a',t,p);a.href=url;return a}
function inputs(p,labels,base={}){
 const f=el('form',null,p);
 for(const [k,t] of Object.entries(labels)){
  const i=el(k==='description'||k==='intro'?'textarea':'input',null,el('label',t,f));i.name=k;i.maxLength=k==='description'?5000:k==='title'?70:k==='name'?80:600;
  i.value=base[k]??'';if(i.tagName==='TEXTAREA')i.rows=5
 }
 f.onsubmit=e=>e.preventDefault();return f
}
const values=f=>Object.fromEntries(new FormData(f));
const ad=id=>'/annonce.html?id='+encodeURIComponent(id);
async function rpc(name,args={}){
 const r=await window.placeLocaleClient.rpc(name,args);if(r.error)throw r.error;return r.data
}
const hub=(p_action='read',p_id=null,p_data={})=>rpc('pl_hub',{p_action,p_id,p_data});
const date=t=>new Date(t).toLocaleDateString('fr-FR');
let state, gifts=undefined;
function syncGiftControls(){
 const available=Number.isInteger(gifts)&&gifts>0;
 document.querySelectorAll('[data-plus-gift]').forEach(b=>{b.hidden=!available;if(available)b.textContent='Utiliser un boost offert · 7 jours ('+gifts+' restant'+(gifts>1?'s':'')+')'});
 document.querySelectorAll('[data-paid-boost]').forEach(b=>{b.hidden=available||gifts===undefined});
}
window.plSyncGiftControls=syncGiftControls;
window.plMemberArea=async(profile,m)=>{
 const box=by('plMember');if(!box)return;
 try{
 gifts=undefined;syncGiftControls();
 try{gifts=await rpc('pl_plus_gift')}catch{}
 syncGiftControls();
 state=await hub();if(!state?.code)return;
 box.replaceChildren();box.hidden=false;
 if(gifts===undefined)el('p','Les avantages et les boosts payants sont temporairement indisponibles. Actualisez la page.',box);
 if(Number.isInteger(gifts)){
   const panel=el('section',null,box);
   panel.style.cssText='padding:16px;background:linear-gradient(115deg,#f7f7f6,#ededeb);border:1px solid #d7d6d3;border-radius:16px;color:#512205;margin:12px 0';
   const badge=el('span',null,panel,'pl-plus-badge');badge.title='Membre Place Local +';const star=el('span',null,badge,'pl-plus-symbol');star.setAttribute('aria-hidden','true');el('span','+',star);const label=el('span',null,badge,'pl-plus-label');el('span','Membre',label);const mark=el('strong','Place Local ',label);el('b','+',mark);
   el('p',gifts?gifts+' boost'+(gifts>1?'s offerts':' offert')+' de 7 jours à utiliser dans Mes annonces.':'Vous avez utilisé tous vos boosts offerts. Votre badge reste visible : vous pouvez toujours choisir un boost payant.',panel);
   syncGiftControls();
 }
 rpc('pl_reviews').then(rows=>{
  for(const x of rows||[]){
   const d=group(box,'Votre achat · '+x.title);
   el('p','Confirmez uniquement si la remise a bien eu lieu. Une seule note par vente. Seuls le nombre et la moyenne sont publics.',d);
   const select=el('select',null,el('label','Votre note ',d));el('option','Choisir…',select).value='';
   for(let i=1;i<=5;i++)el('option',i+' / 5',select).value=i;
   action(d,'Confirmer mon achat et noter',async()=>{
    if(!select.value){select.focus();return}
    await rpc('pl_reviews',{p_ad:x.id,p_stars:Number(select.value)});d.textContent='Merci pour votre retour.'
   });
   action(d,'Ne pas noter',async()=>{await rpc('pl_reviews',{p_ad:x.id,p_stars:null});d.remove()})
  }
 }).catch(()=>{});
 const ref=group(box,'Parrainage · '+state.total+'/5');ref.id='parrainage';
 el('strong',state.total>=5?'Félicitations, vous avez atteint les 5 parrainages !':'Invitez vos proches, gagnez en visibilité !',ref);
 el('p',state.total>=5?'Merci de contribuer au développement de Place Local et de favoriser le réemploi près de chez vous. Vous pouvez continuer à utiliser vos récompenses disponibles.':'Chaque nouveau membre inscrit par votre lien vous rapporte une remontée de 7 jours après confirmation de son e-mail, profil complet et contrôle de sa première annonce de vente. Limite à vie de 5 filleuls.',ref);
 const bar=el('progress',null,ref);bar.max=5;bar.value=state.total;bar.setAttribute('aria-label','Parrainages validés');
 el('p','Parrainages validés · '+state.total+'/5 · Restants · '+(5-state.total)+' · Remontées gratuites disponibles · '+state.credits,ref);
 if(state.total<5){
 const url=location.origin+'/inscription.html?ref='+state.code;
 action(ref,'Copier mon lien',async b=>{try{await navigator.clipboard.writeText(url);b.textContent='Lien copié'}catch{el('p',url,ref)}});
 action(ref,'Partager mon lien',()=>window.plShare(null,'Découvrez Place Local',null,null,url))
 }
 for(const r of state.history||[])el('small',date(r.earned)+' · '+(r.used?'Utilisée le '+date(r.used):r.stage==='valid'?'Disponible':'Suspendue ou annulée')+' ',el('p',null,ref));
 if(state.pro){
 const d=group(box,'Ma vitrine professionnelle');
 el('p','Ces informations seront publiques. Indiquez uniquement les garanties proposées.',d);
 const f=inputs(d,{name:'Nom commercial',intro:'Présentation',city:'Commune',hours:'Horaires',guarantee:'Garanties'},state.shop||{});
 action(d,'Enregistrer',async b=>{await hub('shop',null,values(f));b.textContent='Vitrine enregistrée'});
 link(d,'Voir mon profil','/profil.html?id='+m)
 }
 const fol=group(box,'Mes abonnements');fol.id='mes-abonnements';
 if(!state.following?.length)el('p','Suivez un vendeur depuis son profil ou une annonce.',fol);
 for(const s of state.following||[]){
 const row=el('div',null,fol);link(el('p',null,row),s.name||'Profil du vendeur','/profil.html?id='+s.id);
 for(const a of s.latest||[])link(el('p',null,row),a.title,ad(a.id));
 action(row,s.alerts?'Couper les notifications':'Activer les notifications',async b=>{await hub('alerts',s.id,{on:!s.alerts});s.alerts=!s.alerts;b.textContent=s.alerts?'Couper les notifications':'Activer les notifications'});
 action(row,'Ne plus suivre',async()=>{await hub('leave',s.id);row.remove();window.dispatchEvent(new Event('pl-social-change'));if(!fol.querySelector('div'))el('p','Vous ne suivez plus aucun membre.',fol)})
 }
 const pref=group(box,'Préférences de notification sur le site');pref.id='mes-preferences';
 window.plDeviceAlerts?.(pref).catch(()=>{});
 for(const [k,t] of Object.entries({message_received:'Messages',offer_received:'Offres',favorite:'Favoris',new_follower:'Nouveaux abonnés',rating_received:'Avis reçus',seller:'Recherches correspondant à mes ventes',new:'Vendeurs suivis',old:'Ventes de plus de 30 jours',reward:'Parrainage',draft:'Dépôt inachevé sur cet appareil'})){
 const l=el('label','',pref),i=el('input',null,l);i.type='checkbox';i.value=k;i.checked=!state.muted?.includes(k);l.append(' '+t)
 }
 action(pref,'Enregistrer mes préférences',async b=>{state=await hub('prefs',null,[...pref.querySelectorAll('input:not(:checked)')].map(i=>i.value));b.textContent='Enregistré'});
 link(el('p',null,pref),'Alertes locales et e-mails','#alertsForm');
 if(state.credits)document.querySelectorAll('[data-credit]').forEach(x=>x.hidden=false);
 const draft=sessionStorage.getItem('pl-draft-'+m);
 if(draft&&!state.muted?.includes('draft'))link(el('p',null,box),'Votre annonce vous attend ! Reprendre le dépôt','/deposer-une-annonce.html?brouillon=1')
 }catch{box.hidden=false;box.textContent='Les services de fidélité sont temporairement indisponibles.'}
};
window.plMyAds=items=>{
 for(const x of items){
 const host=by('ad-'+x.id);if(!host)continue;
 const stats=group(host,'Statistiques et conseils');
 stats.ontoggle=async()=>{
 if(!stats.open||stats.dataset.loaded)return;
 try{
 const r=await rpc('pl_ad_report',{p_ad:x.id});if(!r)throw Error();
 stats.dataset.loaded='1';
 const rows=r.daily||[],sum=(arr,k)=>arr.reduce((s,d)=>s+d[k],0);
 el('p',r.days+' jours depuis la création · '+r.favorites+' favoris actuels · '+r.talks+' conversations',stats);
 el('p',sum(rows,'views')+' consultations · '+sum(rows,'shares')+' clics de partage · un par navigateur et par jour depuis le début de la mesure.',stats);
 for(const t of rows.slice(-14))el('p',t.day+' · '+t.views+' consultations',stats);
 for(const stamp of r.promotions||[]){
 const before=rows.filter(t=>t.day<stamp.slice(0,10)),after=rows.filter(t=>t.day>stamp.slice(0,10));
 if(before.length&&after.length)el('p','Mise en avant du '+date(stamp)+' · '+sum(before,'views')+' vues avant, '+sum(after,'views')+' après (hors jour du boost).',stats)
 }
 for(const [test,msg] of [[r.photos<2,'Ajoutez plusieurs photos.'],[x.description?.length<80,'Précisez l’état et les caractéristiques.'],[!x.width_cm,'Indiquez les dimensions.'],[!x.brand,'Indiquez la marque.'],[x.title?.length<12,'Précisez le titre.'],[r.days>10&&!r.talks,'Comparez votre prix avec des appareils similaires.']])if(test)el('p',msg,stats)
 }catch{el('p','Statistiques indisponibles.',stats)}
 };
 if(x.status!=='published')continue;
 const days=Math.floor((Date.now()-Date.parse(x.created_at))/86400000);
 if(days>=7){
  const review=el('div',null,host,'plLocal');
  const key='pl-review-'+x.id+'-'+(days>=25?25:7);
  try{review.hidden=sessionStorage.getItem(key)==='yes'}catch{}
  el('strong',x.listing_kind==='wanted'?'Vous cherchez toujours cet appareil ?':'Cet appareil est-il toujours disponible ?',review);
  el('p',days>=25?'Pensez à actualiser votre texte ou à retirer cette publication si elle n’est plus d’actualité.':'Vérifiez votre prix, votre description et vos conditions de retrait.',review);
  action(review,'Toujours d’actualité',()=>{review.hidden=true;try{sessionStorage.setItem(key,'yes')}catch{}})
 }

 const edit=group(host,'Modifier le texte'),f=inputs(edit,{title:'Titre',brand:'Marque',description:'Description'},x);
 window.plTools(f,x);action(edit,'Enregistrer',async()=>{await hub('edit',x.id,values(f));location.reload()});
 action(host,'Partager',()=>window.plShare(x.id,x.title,x.price,x.city));
 if(!x.boosted_until||Date.parse(x.boosted_until)<=Date.now()){
 const gift=action(host,'Utiliser un boost offert · 7 jours',async()=>{
   if(!confirm('Activer un boost gratuit de 7 jours sur cette annonce ?'))return;
   const left=await rpc('pl_plus_gift',{p_ad:x.id});
   if(Number.isInteger(left)){gifts=left;syncGiftControls();location.reload()}
 });gift.dataset.plusGift='';gift.hidden=true;syncGiftControls();
 const b=action(host,'Utiliser une remontée gratuite',async()=>{if(confirm('Utiliser un crédit pour remonter cette annonce pendant 7 jours ?')){await rpc('pl_credit',{p_ad:x.id});location.reload()}});b.dataset.credit='';b.hidden=!state?.credits
 }
 if(x.listing_kind==='sale')action(host,Number(x.price)===0?'Marquer comme donné':'Marquer comme vendu',()=>{
 const d=window.plDialog('Clôturer cette annonce','<p>Votre appareil a-t-il trouvé preneur grâce à Place Local ? Votre réponse clôturera définitivement cette annonce.</p>');
 for(const [k,t] of Object.entries({here:'Oui, grâce à Place Local',elsewhere:'Non, ailleurs',skip:'Je ne souhaite pas répondre'}))action(d,t,async()=>{await rpc('pl_sold',{p_ad:x.id,p_answer:k});window.plMeasure?.(Number(x.price)===0?'listing_donated':'listing_sold');location.reload()})
 })
 }
};
async function follow(p,id){
 if(!id||!p||p.querySelector('[data-follow]'))return;
 const user=(await window.placeLocaleClient.auth.getSession()).data.session?.user;if(user?.id===id)return;
 const b=action(p,'＋ Suivre ce vendeur',async b=>{
 if(!user){location.href='/connexion.html';return}
 await hub('follow',id);b.textContent='Suivi · Gérer dans Mon compte';b.onclick=()=>location.assign('/mon-compte.html#profil')
 });b.dataset.follow=''
}
window.plAdTools=(root,x)=>{
 const card=root.querySelector('.detail-seller-card');if(!card||card.querySelector('[data-tools]'))return;
 const row=el('div',null,card,'pl-member-tools');row.dataset.tools='';
 action(row,'Partager',()=>window.plShare(x.id,x.title,x.price,x.city));
 if(!x.wanted){link(row,'Profil et annonces du vendeur','/profil.html?id='+encodeURIComponent(x.sellerId));follow(row,x.sellerId).catch(()=>{})}
};
window.plClosed=async(root,id,items)=>{
 if(!id||!window.placeLocaleClient)return;
 const x=await rpc('pl_closed',{p_ad:id});if(!x||!x.category||!root.querySelector('.detail-not-found'))return;
 root.replaceChildren();el('h1','Cet appareil a déjà trouvé un nouveau propriétaire.',root);el('p','Découvrez les appareils similaires disponibles près de chez vous.',root);
 const score=a=>+(a.brand===x.brand)+2*(a.city===x.city);
 for(const a of items.filter(a=>!a.wanted&&a.category===x.category).sort((a,b)=>score(b)-score(a)).slice(0,4))link(el('p',null,root),a.title+' · '+a.city,ad(a.id));
 link(root,'Créer une alerte','/recherche.html?alerte=1&cat='+encodeURIComponent(x.category)+'&ville='+encodeURIComponent(x.city))
};
document.addEventListener('DOMContentLoaded',async()=>{
 try{
 await window.placeLocaleReady;
 const db=window.placeLocaleClient;if(!db)return;
 if(by('publishPageForm')){
 const u=(await db.auth.getSession()).data.session?.user;if(!u)return;
 const key='pl-draft-'+u.id,f=by('publishPageForm');
 if(new URLSearchParams(location.search).has('brouillon')){
 const x=JSON.parse(sessionStorage.getItem(key)||'{}');
 if(x.listing_kind==='wanted')f.querySelector('#wantedTab')?.click();
 for(const [k,v] of Object.entries(x))if(f.elements.namedItem(k))f.elements.namedItem(k).value=v
 }
 f.addEventListener('input',()=>{const v=values(f);for(const k of Object.keys(v))if(!['title','listing_kind','category','description','price','brand','state','capacity_kg','width_cm','height_cm','depth_cm'].includes(k))delete v[k];sessionStorage.setItem(key,JSON.stringify(v))})
 }
 const id=document.body.dataset.shop||((location.pathname==='/profil.html')?new URLSearchParams(location.search).get('id'):null);
 if(id){
 const p=by('profileNote')||document.querySelector('.search-hero-copy');if(!p)return;
 const box=el('div',null,null,'pl-member-tools');p.after(box);
 const s=await rpc('pl_store',{p_seller:id});
 const offers=(window.placeLocaleListings||[]).filter(a=>a.sellerId===id&&!a.wanted);
 const cover=offers.find(a=>a.pro&&a.images?.length)?.images[0];
 if(cover&&cover.startsWith('https://mrxcbtighrkgbcuyyrof.supabase.co/storage/v1/object/public/listing-photos/')){
 const banner=el('img',null,box);banner.style.cssText='width:100%;height:160px;object-fit:cover;border-radius:16px';banner.alt='Appareil proposé par ce professionnel';banner.loading='lazy';banner.src=cover
 }
 rpc('pl_reviews',{p_seller:id}).then(r=>{if(r?.count>0)el('p',Number(r.average).toLocaleString('fr-FR')+' / 5 · '+r.count+' avis après offre acceptée et vente confirmée par les deux membres.',box)}).catch(()=>{});
 const profileLogo=el('img',null,box,'pl-avatar');profileLogo.dataset.avatar=id;profileLogo.alt='Photo de profil';profileLogo.width=64;profileLogo.height=64;profileLogo.hidden=true;
 window.plShowPhotos?.(box);
 if(s?.name){el('h2',s.name,box);for(const [k,t] of Object.entries({intro:'Présentation',city:'Commune',hours:'Horaires',guarantee:'Garanties'}))if(s[k])el('p',t+' · '+s[k],box);action(box,'Partager la vitrine',()=>window.plShare(null,s.name,null,s.city,location.pathname+location.search))}
 await follow(box,id);
 for(const a of offers.slice(0,8))link(el('p',null,box),a.title+' · Contacter via l’annonce',ad(a.id))
 }
 }catch{}
});
})();
