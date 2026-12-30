(()=>{
'use strict'
const $=s=>document.querySelector(s)
const el=(root,tag,text='',cls='')=>{const n=document.createElement(tag);n.textContent=text;n.className=cls;root.append(n);return n}
const link=(root,title,url,cls)=>{const a=el(root,'a',title,cls);a.href=url;return a}
const button=(root,title,fn,cls='pm-btn')=>{const b=el(root,'button',title,cls);b.type='button';b.onclick=fn;return b}
const avatar=(root,id)=>{const img=el(root,'img','','pm-avatar');img.dataset.avatar=id;img.alt='';return img}
const url=id=>'/profil.html?id='+encodeURIComponent(id)
async function rpc(name,args){const {data,error}=await window.placeLocaleClient.rpc(name,args);if(error)throw error;return data}
function search(){
 const old=$('#searchForm')
 if(!old)return
 const wrap=old.closest('.pm-wrap')||document.createElement('div')
 if(!wrap.parentNode){wrap.className='pm-wrap';old.before(wrap);wrap.append(old)}
 const tabs=wrap.querySelector('.pm-switch')||document.createElement('div')
 if(!tabs.parentNode){tabs.className='pm-switch';old.before(tabs)}
 const box=document.createElement('section');box.className='pm-search';old.after(box)
 const form=el(box,'form'),input=el(form,'input'),go=el(form,'button','Rechercher','pm-btn')
 input.type='search';input.maxLength=25;input.placeholder='Pseudo du membre, ex. @lise';input.setAttribute('aria-label','Rechercher un membre par pseudo')
 const out=el(box,'div');out.setAttribute('aria-live','polite')
 const articles=tabs.children[0]||button(tabs,'Articles'),members=tabs.children[1]||button(tabs,'Membres')
 articles.onclick=()=>switchTo(false);members.onclick=()=>switchTo(true)
 let seq=0,timer
 function switchTo(on){
  articles.setAttribute('aria-pressed',String(!on));members.setAttribute('aria-pressed',String(on))
  if(on)old.style.setProperty('display','none','important');else old.style.removeProperty('display');box.hidden=!on
  if(on){if(!input.value)input.value=$('#searchInput')?.value||'';input.focus();lookup()}
 }
 switchTo(false)
 async function lookup(){
  const n=++seq,term=input.value.trim().replace(/^@/,'')
  if(term.length<2){out.textContent='Saisissez au moins deux caractères du pseudo.';return}
  out.textContent='Recherche en cours…'
  try{
   await window.placeLocaleReady
   const rows=await rpc('pl_find_handles',{term})
   if(n!==seq)return
   out.replaceChildren()
   for(const r of rows){
    const a=link(out,'',url(r.id),'pm-person');avatar(a,r.id);el(a,'strong','@'+r.handle);el(a,'span',r.ads+' annonce'+(r.ads>1?'s':'')+' →')
   }
   if(!rows.length)out.textContent='Aucun membre trouvé pour ce pseudo.'
   if(rows.length===30)el(out,'p','Précisez le pseudo pour affiner les résultats.')
   window.plShowPhotos?.(out)
  }catch{if(n===seq)out.textContent='Recherche indisponible. Réessayez.'}
 }
 input.oninput=()=>{seq++;clearTimeout(timer);timer=setTimeout(lookup,260)}
 form.onsubmit=e=>{e.preventDefault();clearTimeout(timer);lookup()}
}
function social(target,root,btn){
 let current=false,generation=0
 const number=(n,t)=>n+' '+t+(n>1?'s':'')
 async function refresh(){
  const req=++generation
  try{
   const counts=await rpc('pl_social_counts',{target})
   if(!counts||req!==generation)return
   current=counts.subscribed
   if(root)root.textContent=number(counts.followers,'abonné')+'  ·  '+number(counts.following,'abonnement')
   else{
    $('#plFollowers').textContent=counts.followers
    $('#plFollowing').textContent=counts.following
   }
   if(btn){btn.textContent=current?'Ne plus suivre':'＋ Suivre';btn.setAttribute('aria-pressed',String(current));btn.disabled=false}
  }catch{if(btn){btn.textContent='Réessayer';btn.disabled=false;btn.onclick=()=>{btn.onclick=toggle;refresh()}}}
 }
 async function toggle(){
  if(!(await window.placeLocaleClient.auth.getSession()).data.session?.user){location.assign('/connexion.html');return}
  btn.disabled=true;generation++
  try{
   await rpc('pl_hub',{p_action:current?'leave':'follow',p_id:target})
   await refresh()
  }catch{btn.disabled=false;btn.textContent='Réessayer'}
 }
 if(btn){btn.disabled=true;btn.onclick=toggle}
 const active=()=>{if(!document.hidden)refresh()}
 window.addEventListener('pl-social-change',refresh)
 window.addEventListener('pageshow',active)
 document.addEventListener('visibilitychange',active)
 setInterval(active,20000)
 refresh()
}
window.plEditMember=async(p,id)=>{
 const host=$('#pm-account')
 if(!host||host.childElementCount)return
 social(id)
 link(host,'Voir mon profil public →',url(id),'my-public')
 const d=el(host,'details');el(d,'summary','Modifier mes informations et ma bio')
 const form=el(d,'form'),labels={first_name:'Prénom',last_name:'Nom',display_name:'Nom affiché',city:'Commune',phone:'Téléphone',bio:'Description publique'}
 const fields={}
 for(const [key,title] of Object.entries(labels)){
  const label=el(form,'label',title)
  const input=fields[key]=el(label,'input');input.name=key;input.value=key==='bio'?'':p[key]||''
  input.maxLength=({phone:24,bio:50,city:90,display_name:90})[key]||80
  if(key==='display_name'){input.required=true;input.minLength=2}
  if(key==='phone')input.type='tel'
 }
 const count=el(form,'small'),update=()=>count.textContent=Array.from(fields.bio.value).length+' / 50 caractères · Visible sur votre profil. Ne mettez pas vos coordonnées.'
 fields.bio.maxLength=100;fields.bio.oninput=()=>{fields.bio.value=Array.from(fields.bio.value).slice(0,50).join('');update()};update()
 el(form,'small','Modifier votre nom, prénom ou nom affiché peut nécessiter une nouvelle vérification d’identité.')
 const save=el(form,'button','Enregistrer','pm-btn'),msg=el(form,'output')
 save.disabled=true
 try{
  const me=await rpc('pl_member_page',{target:id})
  if(!me)throw Error()
  window.plCover?.({head:$('.welcome'),avatar:$('#memberPortrait'),tools:$('.cv-actions'),own:true,id,account:true,profile:me})
  if(me.bio){const summary=el(host,'p',me.bio,'my-bio');host.prepend(summary)}
  fields.bio.value=me.bio||'';update();save.disabled=false
 }catch{msg.textContent='Profil indisponible. Actualisez la page.'}
 form.onsubmit=async e=>{
  e.preventDefault();if(save.disabled)return
  const info=Object.fromEntries(new FormData(form))
  if(info.display_name.trim().length<2){msg.textContent='Indiquez un nom affiché de deux caractères minimum.';return}
  if(info.phone&&(!/^[+0-9 .-]{9,24}$/.test(info.phone)||info.phone.replace(/\D/g,'').length<9)){msg.textContent='Vérifiez le numéro de téléphone.';return}
  save.disabled=true
  try{await rpc('pl_edit_self',{info});location.reload()}catch{save.disabled=false;msg.textContent='Enregistrement impossible. Vérifiez vos informations.'}
 }
}
function flag(root,target,user){
 const dialog=el(root,'dialog','','pm-dialog')
 const b=button(root,'',()=>user?dialog.showModal():location.assign('/connexion.html'),'pm-flag')
 b.title='Signaler ce profil';b.setAttribute('aria-label',b.title)
 b.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="21" aria-hidden="true"><path d="M5 22V4c6-5 9 4 15 0v11c-6 4-9-5-15 0"/></svg>'
 const f=el(dialog,'form');el(f,'h2','Signaler ce profil')
 const select=el(el(f,'label','Motif'),'select')
 for(const t of ['Arnaque','Harcèlement','Usurpation','Contenu inapproprié','Autre'])select.add(new Option(t,t))
 const text=el(el(f,'label','Que s’est-il passé ?'),'textarea');text.required=true;text.minLength=10;text.maxLength=1500;text.placeholder='10 caractères minimum';text.rows=4
 const msg=el(f,'output'),submit=el(f,'button','Envoyer le signalement','pm-btn')
 button(f,'Fermer',()=>dialog.close(),'pm-alt')
 f.onsubmit=async e=>{
  e.preventDefault();submit.disabled=true
  try{await rpc('pl_flag_member',{target,reason_text:select.value,explanation:text.value});msg.textContent='Signalement transmis à la modération.'}
  catch(err){msg.textContent=err.message==='already'?'Ce profil a déjà été signalé par votre compte.':err.message==='limit'?'Trop de signalements. Réessayez plus tard.':'Envoi impossible. Vérifiez votre message.';submit.disabled=false}
 }
}
function reviews(root,p,target,own){
 if(!own&&!p.pending?.length)el(root,'p','Après la remise en main propre, le vendeur peut confirmer l’échange dans la messagerie. Vous pourrez alors donner votre avis ici.')
 for(const ad of p.pending||[]){
  const f=el(root,'form','','pm-review');el(f,'h3','Votre avis sur l’échange · '+ad.title)
  const sel=el(el(f,'label','Note'),'select');sel.required=true;sel.add(new Option('Choisissez une note',''))
  for(let n=5;n;n--)sel.add(new Option('★'.repeat(n)+'  '+n+'/5',String(n)))
  const t=el(el(f,'label','Commentaire public (facultatif)'),'textarea');t.maxLength=500;t.rows=3;t.placeholder='Comment s’est passée la remise ? Ne donnez aucune coordonnée.'
  const lab=el(f,'label','Je confirme avoir reçu cet article en main propre.')
  const check=document.createElement('input');check.type='checkbox';check.required=true;lab.prepend(check)
  const submit=el(f,'button','Publier mon avis','pm-btn'),msg=el(f,'output')
  f.onsubmit=async e=>{
   e.preventDefault();submit.disabled=true
   try{await rpc('pl_leave_rating',{target,item:ad.id,score:Number(sel.value),commentary:t.value});location.hash='avis';location.reload()}
   catch{msg.textContent='Avis non publié. Vérifiez que cette remise n’a pas déjà été notée.';submit.disabled=false}
  }
 }
 if(!p.score?.count)el(root,'p','Aucun avis pour le moment.')
 for(const r of p.reviews||[]){
  const card=el(root,'article','','pm-review')
  el(card,'strong','★'.repeat(r.stars)+' · '+new Date(r.date).toLocaleDateString('fr-FR'))
  if(r.body)el(card,'p',r.body)
 }
 if(p.score?.count>(p.reviews||[]).length)el(root,'small','La moyenne inclut aussi les anciennes notes, publiées uniquement sous forme de moyenne.')
}
async function profile(root){
 await window.placeLocaleReady
 const db=window.placeLocaleClient,target=new URLSearchParams(location.search).get('id')?.toLowerCase()
 if(!target||!db)throw Error()
 const p=await rpc('pl_member_page',{target})
 // Les exemples anonymes ne disposent pas de profil membre vérifié.
 // Afficher uniquement les informations déjà visibles sur leur annonce publique.
 if(!p){
  const examples=new Set(["13e854b1-316b-4140-953c-b8a82d658921","bfe63496-b74f-4aee-9105-d58454fab01d","ae2bcef7-feff-4fe6-b873-a8f9479ba303","d5b7f1b1-85a9-4fae-8756-1a958fd4d176","6351b680-01c2-44e9-8ce3-fbab0d72140c"])
  const ad=window.placeLocaleListings?.find(a=>a.sellerId===target && examples.has(a.id) && a.sellerHandle)
  if(!ad)throw Error()
  root.replaceChildren()
  link(root,'← Recherche','/recherche.html')
  const head=el(root,'section','','pm-head'),box=el(head,'div')
  avatar(box,target);window.plShowPhotos?.(box)
  const info=el(head,'div','','pm-name')
  el(info,'h1','@'+ad.sellerHandle)
  el(info,'p',ad.city)
  el(info,'p','Profil d’exemple Place Local. Cet appareil n’est pas disponible et ce compte ne répond pas aux messages.')
  const grid=el(root,'div','','pm-grid')
  const card=link(grid,'','/annonce.html?id='+encodeURIComponent(ad.id),'pm-ad')
  const cover=el(card,'div','','pm-cover')
  if(ad.images?.length){const img=el(cover,'img');img.src=ad.images[0];img.alt=ad.title}
  el(card,'h3',ad.title)
  el(card,'strong',ad.price+' €')
  return
 }
 const user=(await db.auth.getSession()).data.session?.user,own=user?.id===target
 const items=(window.placeLocaleListings||[]).filter(a=>a.sellerId===target)
 if(!Array.isArray(window.placeLocaleListings))throw Error()
 root.replaceChildren()
 link(root,'← Recherche','/recherche.html')
 const head=el(root,'section','','pm-head'),avatarBox=el(head,'div')
 avatar(avatarBox,target);window.plShowPhotos?.(avatarBox);if(own)avatarBox.id='memberPortrait'
 const main=el(head,'div','','pm-name'),name=el(main,'h1',p.handle?'@'+p.handle:'Membre Place Local')
 const badges=el(main,'div')
 rpc('pl_badges',{p_ids:[target]}).then(r=>{if(r?.[target])el(badges,'span',r[target]==='pro'?'Professionnel':r[target]==='verified'?'✓ Particulier vérifié':'')}).catch(()=>{})
 rpc('pl_ambassador_info',{p_ids:[target]}).then(r=>{if(r?.verified?.includes(target)&&window.plAmbassadorBadge)name.insertAdjacentHTML('beforeend',window.plAmbassadorBadge({ambassador:true}))}).catch(()=>{})
 if(p.bio)el(main,'p',p.bio,'my-bio')
 if(p.score?.count)el(main,'strong','★ '+Number(p.score.average).toLocaleString('fr-FR')+' / 5 · '+p.score.count+' avis')
 rpc('pl_store',{p_seller:target}).then(s=>{if(s?.name)for(const v of [s.name,s.city,s.intro,s.hours,s.guarantee])if(v)el(main,'p',v)}).catch(()=>{})
 const tools=el(head,'div','','pm-tools')
 const numbers=el(main,'div','','pm-social')
 let follow
 window.plCover?.({head,avatar:avatarBox,tools,id:target,own,profile:p})
 if(own&&!window.plCover)link(tools,'Modifier mon profil','/mon-compte.html#profil','pm-btn')
 if(!own){
  follow=button(tools,'＋ Suivre',null)
  flag(tools,target,user)
 }
 social(target,numbers,follow)
 const tabs=el(root,'div','','pm-switch'),grid=el(root,'div','','pm-grid'),avis=el(root,'section','','pm-avis')
 const one=button(tabs,'Annonces ('+items.length+')',()=>{location.hash='annonces'}),two=button(tabs,'Avis ('+(p.score?.count||0)+')',()=>{location.hash='avis'})
 function show(){
  const active=location.hash==='#avis'
  one.setAttribute('aria-pressed',String(!active));two.setAttribute('aria-pressed',String(active));grid.hidden=active;avis.hidden=!active
 }
 window.addEventListener('hashchange',show);show()
 if(!items.length)el(grid,'p','Aucune annonce en ligne.')
 for(const a of items){
  const card=link(grid,'','/annonce.html?id='+encodeURIComponent(a.id),'pm-ad')
  const cover=el(card,'div',a.images?.length?'':'Photo indisponible','pm-cover')
  if(a.images?.length){const img=el(cover,'img');img.loading='lazy';img.alt=a.title;img.src=window.plCard?.(a.images[0])||a.images[0];img.onerror=()=>{cover.textContent='Photo indisponible'};if(a.images.length>1)el(cover,'span',a.images.length+' photos')}
  el(card,'h3',a.title)
  el(card,'strong',a.wanted?'Recherche · '+a.price+' €':a.price?Number(a.price).toLocaleString('fr-FR')+' €':'Don')
  el(card,'small',[a.city,a.state].filter(Boolean).join(' · '))
 }
 reviews(avis,p,target,own)
}
search()
const root=$('#pm-profile')
if(root)profile(root).catch(()=>{root.textContent='Profil indisponible. ';link(root,'Retour à la recherche','/recherche.html')})
})()
