(()=>{
'use strict';
const $=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[<>"'&]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const key='pl-action-2',valid=id=>/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id),copy={
 fav:'Gardez cette annonce sous la main.',message:'Échangez directement avec le vendeur.',offer:'Proposez votre prix.',reply:'Proposez votre appareil à ce membre.',alert:'Ne manquez plus les bonnes affaires.',sale:'Donnez une seconde vie à votre appareil.',wanted:'Laissez les vendeurs venir à vous.'};
function read(){try{const a=JSON.parse(sessionStorage.getItem(key));if(a?.until>Date.now()&&Object.hasOwn(copy,a.kind))return a;sessionStorage.removeItem(key)}catch{}}
function save(a){try{sessionStorage.setItem(key,JSON.stringify({...a,until:Date.now()+3600000}))}catch{}}
function dialog(title,content){
 $('#plPrompt')?.remove();
 const d=document.createElement('dialog');d.id='plPrompt';d.className='pl-v2';
 d.setAttribute('aria-labelledby','plPromptTitle');
 d.innerHTML='<button type="button" class="pl-close" aria-label="Fermer">×</button><h2 id="plPromptTitle">'+esc(title)+'</h2>'+content;
 document.body.append(d);d.querySelector('.pl-close').onclick=()=>d.close();
 d.onclose=()=>d.remove();d.showModal();return d
}
window.plDialog=dialog;
async function google(b){
 const db=window.placeLocaleClient;if(!db)return;
 b.disabled=true;
 try{
 const res=await fetch('https://mrxcbtighrkgbcuyyrof.supabase.co/auth/v1/settings',{headers:{apikey:db.supabaseKey}});
 if(!res.ok||!(await res.json()).external?.google)throw Error();
 const {error}=await db.auth.signInWithOAuth({provider:'google',options:{redirectTo:location.origin+'/mon-compte.html'}});if(error)throw error;
 }catch{b.disabled=false;b.nextElementSibling.textContent='Google est indisponible. Utilisez votre adresse e-mail.'}
}
const googleHTML='<button type="button" class="pl-google" hidden>Continuer avec Google</button><small role="status"></small>';
async function googleButtons(){
 const db=window.placeLocaleClient;
 if(!db?.supabaseKey||!document.querySelector('.pl-google'))return;
 try{const r=await fetch('https://mrxcbtighrkgbcuyyrof.supabase.co/auth/v1/settings',{headers:{apikey:db.supabaseKey}});
 if(r.ok&&(await r.json()).external?.google)document.querySelectorAll('.pl-google').forEach(b=>{b.hidden=false;b.onclick=()=>{
 const f=$('#fullSignupForm');if(f&&(!f.elements.terms.checked||!f.elements.accuracy.checked)){f.elements.terms.closest('label').scrollIntoView();b.nextElementSibling.textContent='Acceptez les conditions avant de continuer.';return}
 google(b)}})}catch{}
}
window.plAsk=(kind,id=null,criteria=null)=>{
 if($('#plPrompt')?.open)return;
 const a={kind,id,criteria};
 const d=dialog(copy[kind],'<p>Compte particulier gratuit · Messagerie intégrée · Échanges de proximité</p><a class="pl-go" href="/inscription.html?retour=1">Créer mon compte gratuitement</a>'+googleHTML+'<a class="pl-login" href="/connexion.html?retour=1">Déjà inscrit ? Se connecter</a>');
 d.addEventListener('click',e=>{if(e.target.closest('a,.pl-google'))save(a)},true);
 googleButtons()
};
window.plResume=()=>{
 const a=read();if(!a)return '';
 const {kind,id}=a;
 if(['message','offer','reply','fav'].includes(kind)&&valid(id)){
 if(kind==='fav')sessionStorage.setItem('pl-fav-go',id);
 if(kind!=='fav')sessionStorage.setItem('pl-contact-v1',JSON.stringify({id,intent:kind==='offer'?'offer':'message',until:Date.now()+900000}));
 sessionStorage.removeItem(key);return '/annonce.html?id='+id+(kind==='fav'?'&ajout=1':'&reprise=1')
 }
 if(kind==='alert')return '/recherche.html?alerte=1';
 if(kind==='sale'||kind==='wanted')return '/deposer-une-annonce.html?type='+(kind==='wanted'?'recherche':'vente')+'&reprendre=1';
 return ''
};
window.plReadAction=read;
window.plSaveAction=save;
window.plClearAction=()=>sessionStorage.removeItem(key);
const fp=async(email,salt)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(salt+'|'+email.trim().toLowerCase())))).join('-');
window.plBind=async email=>{
 try{const a=read();if(!a)return;const salt=crypto.randomUUID();localStorage.setItem(key,JSON.stringify({...a,salt,owner:await fp(email,salt),until:Date.now()+86400000}));sessionStorage.removeItem(key)}catch{}
};
window.plReturn=async user=>{
 try{let a=JSON.parse(localStorage.getItem(key));
 if(a?.until<=Date.now())localStorage.removeItem(key);
 if(a?.until>Date.now()&&a.owner===await fp(user.email,a.salt)){save(a);localStorage.removeItem(key)}
 return window.plResume()}catch{return ''}
};
document.addEventListener('click',async e=>{
 const link=e.target.closest('a[href],button[data-open=publish]');if(!link||e.defaultPrevented||e.metaKey||e.ctrlKey||e.shiftKey)return;
 const u=new URL(link.href||'/deposer-une-annonce.html',location.href);
 if(u.origin!==location.origin||u.pathname!=='/deposer-une-annonce.html'||!window.placeLocaleReady||link.hasAttribute('data-direct'))return;
 e.preventDefault();e.stopImmediatePropagation();await window.placeLocaleReady;
 location.assign(u);
},true);
document.addEventListener('DOMContentLoaded',async()=>{
 await window.placeLocaleReady;
 if($('#loginFallbackForm')||$('#fullSignupForm'))googleButtons();
 if($('#publishPageForm')&&window.placeLocaleClient){
   const {data}=await window.placeLocaleClient.auth.getSession();
   if(!data?.session){
    const f=$('#publishPageForm'),bar=document.createElement('p');
    bar.style.cssText='background:#fff5ee;padding:12px;border-radius:12px;line-height:1.55';
    bar.innerHTML='Pour publier, <a href="/connexion.html?retour=1"><u>connectez-vous</u></a> ou <a href="/inscription.html?retour=1"><u>créez votre compte</u></a>. Vous pouvez déjà préparer votre annonce. Les photos seront à sélectionner après connexion.';
    bar.onclick=e=>{if(e.target.closest('a')){const criteria={};for(const k of ['title','brand','price','category','state','description','width_cm','height_cm','depth_cm','capacity_kg','energy_class','city'])criteria[k]=f.elements[k]?.value||'';save({kind:f.elements.listing_kind.value,criteria})}};
    f.before(bar);
   }
 }
 if($('#publishPageForm')&&new URLSearchParams(location.search).has('reprendre')){
 const a=read(),f=$('#publishPageForm');
 if(['sale','wanted'].includes(a?.kind)){
 const c=a.criteria||{};
 for(const k of ['title','brand','price','category','state','description','width_cm','height_cm','depth_cm','capacity_kg','energy_class']){
 if(f.elements[k]&&c[k]&&String(c[k]).length<=(k==='description'?5000:1600))f.elements[k].value=c[k]
 }
 if(c.price==='0'&&a.kind==='sale')$('#giftTab')?.click();
 if(c.city)window.plFillCity?.(c.city,c.cp);
 window.plClearAction()
 }}
});
})();
if(document.body.dataset.scope){
 const key=document.body.dataset.scope;
 window.plDeviceMatch=item=>{
 const t=item.title.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-');
 if(key==='reconditionne')return item.state==='Reconditionné';
 if(key==='secteur')return document.body.dataset.ids.split(',').includes(item.id);
 if(key==='petit')return item.category==='Petit électroménager';
 if(key==='pieces')return item.category==='Pièces détachées';
 if(item.category==='Pièces détachées'||(key==='four'&&t.includes('micro-onde')))return false;
 return new RegExp('(^|-)('+({frigo:'frigo|refrigerateur|frigidaire','lave-linge':'lave-linge|machine-a-laver','micro-ondes':'micro-ondes?'}[key]||key)+')(-|$)').test(t)
 };
 if(window.placeLocaleListings?.length)render()
}
