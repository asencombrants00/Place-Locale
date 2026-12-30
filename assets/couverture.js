(()=>{
'use strict'
const add=(root,tag,cls='',text='')=>{const e=document.createElement(tag);e.className=cls;e.textContent=text;root.append(e);return e}
function btn(root,label,click,cls='cv-secondary'){
 const b=add(root,'button',cls,label);b.type='button';b.onclick=click;return b
}
const icon='<svg aria-hidden="true" viewBox="0 0 24 24" width="19" height="19" stroke="currentColor" stroke-width="1.8" fill="none"><path d="M3 6h4l2-3h6l2 3h4q1 0 1 1v12q0 1-1 1H3q-1 0-1-1V7q0-1 1-1Z"/><circle cx="12" cy="13" r="4"/></svg>'
const themes=['Soleil des Alpes','Lac de montagne','Crépuscule','Prairies']
function mountain(node,theme){
 node.replaceChildren();node.dataset.theme=theme
 node.innerHTML='<svg aria-hidden="true" viewBox="0 0 1200 360" preserveAspectRatio="xMidYMid slice"><rect width="1200" height="360" fill="var(--sky)"/><circle cx="847" cy="121" r="100" fill="white" opacity=".16"/><circle cx="847" cy="121" r="76" fill="var(--sun)"/><path fill="#fff" opacity=".48" d="M90 95h265q-19-14-50-11-18-40-57-14-19-45-70 2-38-2-88 23M946 73h187q-22-17-44-13-31-40-61-5-26-12-82 18"/><path fill="var(--far)" d="M0 146 84 91 199 174 309 124 359 160 495 44 551 107 578 89 729 209 820 164 884 189 1050 79 1200 150V360H0Z"/><path fill="var(--sun)" d="M407 119 495 44 551 107 578 89 643 141 578 110 554 132 508 87 486 111 481 88 448 122 447 106ZM983 123 1050 79 1128 116 1069 103 1071 113 1043 94Z"/><path fill="var(--ridge)" d="M0 76 129 161 186 147 359 206 452 170 584 223 714 190 809 226 958 166 1009 192 1200 112V360H0Z"/><path fill="var(--water)" d="M230 235H1200V360H230z"/><path stroke="var(--sun)" opacity=".65" stroke-width="4" stroke-linecap="round" d="M702 256h160m-96 12h134m-220 15h138m-205 18h170m-367-52h110"/><path fill="var(--front)" d="M0 163Q257 218 408 268L659 336 713 360H0ZM1200 180Q1094 223 966 253L873 271 1061 295 749 360H1200Z"/><g stroke="var(--front)" fill="none" stroke-width="3" stroke-linecap="round"><path d="M680 85q9-2 15 6 6-10 15-10M743 111q6-1 10 5 5-7 11-7M629 48q8 0 12 6 6-8 12-7"/></g></svg>'
 const svg=node.firstChild
 for(const [x,y,h] of [[15,200,112],[63,215,144],[113,215,95],[138,220,117],[205,235,77],[226,239,57],[262,253,80],[335,266,48],[982,261,53],[1030,251,73],[1075,241,108],[1099,240,78],[1148,233,141],[1191,217,115]]){
  const tree=document.createElementNS(svg.namespaceURI,'path')
  tree.setAttribute('d','M0 -100 -15 -63 -8 -65 -21 -34 -13 -37 -27 -6 -3 -12 -3 0 3 0 3 -12 27 -6 13 -37 21 -34 8 -65 15 -63Z')
  tree.setAttribute('transform','translate('+x+' '+y+') scale('+h/100+')');tree.setAttribute('fill','var(--front)');svg.append(tree)
 }
}
function draw(node,state){
 if(!state.jpeg){mountain(node,state.theme||0);return}
 node.replaceChildren()
 const img=add(node,'img');img.alt='Photo de couverture';img.src='data:image/jpeg;base64,'+state.jpeg
}
async function request(name,params){
 const {data,error}=await window.placeLocaleClient.rpc(name,params)
 if(error)throw error
 return data
}
window.plCover=async({head,avatar,tools,id,own,profile,account=false})=>{
 if(head.dataset.coverReady)return
 head.dataset.coverReady='1'
 const hero=add(head,'div','cv-hero');head.prepend(hero)
 const art=add(hero,'div','cv-art');mountain(art,0)
 const photo=add(avatar.parentNode,'div','cv-photo')
 avatar.before(photo);photo.append(avatar)
 let state=null,activeBio=profile.bio||''
 const load=async()=>{state=await request('pl_cover',{target:id});if(state)draw(art,state)}
 if(!own){await load().catch(()=>{});return}
 const feedback=add(head,'p','cv-feedback');feedback.role='status'
 const dialog=add(document.body,'dialog','cv-editor')
 dialog.setAttribute('aria-label','Modifier mon profil')
 const header=add(dialog,'header','cv-title');add(header,'h2','','Modifier mon profil')
 const close=btn(header,'×',()=>dialog.close(),'cv-close');close.setAttribute('aria-label','Fermer')
 const tabs=add(dialog,'div','cv-tabs'),body=add(dialog,'div','cv-body')
 const panels={},buttons={}
 for(const [key,title] of Object.entries({cover:'Couverture',portrait:'Photo de profil',bio:'Bio'})){
  buttons[key]=btn(tabs,title,()=>show(key))
  panels[key]=add(body,'section')
 }
 let editor,home
 function show(key){
  if(key==='portrait'&&!editor){
   editor=document.querySelector('#plPortraits')
   if(editor){home=editor.parentNode;panels.portrait.append(editor)}
   else{
    editor=add(panels.portrait,'div');editor.id='plPortraits'
    window.plPortraits(window.placeLocaleClient,id)
   }
  }
  for(const k of Object.keys(panels)){panels[k].hidden=k!==key;buttons[k].setAttribute('aria-pressed',String(k===key))}
  if(!dialog.open)dialog.showModal()
  dialog.scrollTop=0
 }
 const camera=btn(photo,'',()=>show('portrait'),'cv-camera')
 camera.innerHTML=icon;camera.setAttribute('aria-label','Modifier ma photo de profil')
 const edit=btn(hero,'Changer la couverture',()=>show('cover'),'cv-change')
 edit.insertAdjacentHTML('afterbegin',icon)
 btn(tools,'Modifier le profil',()=>show('bio'),'cv-edit')
 const bio=panels.bio
 const text=add(add(bio,'label','','Ma description publique'),'textarea')
 text.rows=3;text.placeholder='Ex. Je répare les petits appareils près de Lyon.'
 const count=add(bio,'small'),status=add(bio,'output')
 text.oninput=()=>{text.value=Array.from(text.value).slice(0,50).join('');count.textContent=Array.from(text.value).length+' / 50 caractères · Visible par tous'}
 text.value=activeBio;text.oninput()
 if(account){const a=add(bio,'a','cv-link','Mes informations personnelles →');a.href='#profil';a.onclick=()=>{dialog.close();document.querySelector('#pm-account details').open=true;document.querySelector('#pm-account').scrollIntoView({block:'center'})}}
 else{const a=add(bio,'a','cv-link','Modifier mes informations personnelles →');a.href='/mon-compte.html#profil'}
 const saveBio=btn(bio,'Enregistrer la bio',async()=>{
  saveBio.disabled=true
  const value=text.value.trim()
  try{
   await request('pl_save_bio',{description_text:value});activeBio=value
   const dest=account?document.querySelector('#pm-account'):head.querySelector('.pm-name')
   let line=dest.querySelector('.my-bio')
   if(!line){line=add(dest,'p','my-bio');if(account)dest.prepend(line);else dest.querySelector('h1').after(line)}
   line.textContent=value;line.hidden=!value
   const input=document.querySelector('#pm-account input[name=bio]')
   if(input){input.value=value;input.dispatchEvent(new Event('input'))}
   dialog.close();feedback.textContent='Bio enregistrée.'
  }catch{status.textContent='Enregistrement impossible. Réessayez.'}
  finally{saveBio.disabled=false}
 },'cv-save')
 const panel=panels.cover,preview=add(panel,'div','cv-preview')
 const frame=add(preview,'div','cv-art'),canvas=add(preview,'canvas')
 canvas.width=1440;canvas.height=432
 const file=add(panel,'input');file.type='file';file.accept='image/jpeg,image/webp,image/png';file.hidden=true
 const upload=btn(panel,'Importer une photo',()=>file.click());upload.insertAdjacentHTML('afterbegin',icon)
 const crop=add(panel,'div','cv-crop')
 add(crop,'small','','Déplacez la photo avec le doigt ou la souris. Ajustez le zoom si nécessaire.')
 const controls=['Zoom','Horizontal','Vertical'].map((t,i)=>{
  const input=add(add(crop,'label','',t),'input')
  input.type='range';input.min=i?'0':'100';input.max=i?'100':'300';input.value=i?'50':'100';input.oninput=paint
  return input
 })
 const themesBox=add(panel,'div','cv-themes')
 const options=themes.map((name,i)=>{
  const b=btn(themesBox,'',()=>preset(i),'cv-choice')
  b.title=name;b.setAttribute('aria-label',name);mountain(b,i);return b
 })
 const clear=btn(panel,'Revenir à la couverture par défaut',()=>preset(0),'cv-link')
 const note=add(panel,'output')
 let img=null,theme=0,dx=0,dy=0,start=null,generation=0
 function paint(){
  if(!img)return
  const scale=Math.max(canvas.width/img.width,canvas.height/img.height)*Number(controls[0].value)/100
  const w=img.width*scale,h=img.height*scale
  dx=Math.max(0,w-canvas.width);dy=Math.max(0,h-canvas.height)
  controls[1].disabled=dx<1;controls[2].disabled=dy<1
  const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height)
  ctx.drawImage(img,-dx*controls[1].value/100,-dy*controls[2].value/100,w,h)
 }
 canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);start=[e.clientX,e.clientY,+controls[1].value,+controls[2].value]}
 canvas.onpointermove=e=>{
  if(!start)return
  if(dx)controls[1].value=start[2]-(e.clientX-start[0])*canvas.width/canvas.clientWidth/dx*100
  if(dy)controls[2].value=start[3]-(e.clientY-start[1])*canvas.height/canvas.clientHeight/dy*100
  paint()
 }
 canvas.onlostpointercapture=()=>{start=null}
 function preset(i,initial=false){
  generation++;img=null;theme=i;canvas.hidden=crop.hidden=true;frame.hidden=false
  draw(frame,initial?(state||{theme:0}):{theme:i})
  options.forEach((b,j)=>b.setAttribute('aria-pressed',String(j===i&&!(initial&&state?.jpeg))))
  note.textContent=initial?(state?.waiting?'Couverture en cours de validation.':'JPG, PNG ou WebP · 10 Mo maximum. Les photos sont vérifiées avant publication.'):'Ce décor est publié immédiatement après enregistrement.'
  save.disabled=initial
 }
 file.onchange=async()=>{
  const f=file.files[0];file.value='';if(!f)return
  const g=++generation;save.disabled=true
  try{
   if(!['image/jpeg','image/webp','image/png'].includes(f.type)||f.size>10000000)throw Error()
   const pic=new Image(),url=URL.createObjectURL(f)
   try{pic.src=url;await pic.decode()}finally{URL.revokeObjectURL(url)}
   if(g!==generation)return
   img=pic;frame.hidden=true;canvas.hidden=crop.hidden=false
   options.forEach(b=>b.setAttribute('aria-pressed','false'))
   controls.forEach((n,i)=>n.value=i?'50':'100');paint()
   note.textContent='Votre couverture actuelle reste visible pendant la validation.';save.disabled=false
  }catch{if(g===generation)note.textContent='Photo illisible ou trop lourde. Choisissez un fichier de moins de 10 Mo.'}
 }
 const save=btn(panel,'Enregistrer la couverture',async()=>{
  let jpeg=null
  if(img){
   for(const q of [.9,.78,.62,.48]){jpeg=canvas.toDataURL('image/jpeg',q).split(',')[1];if(jpeg.length<=380000)break}
   if(jpeg.length>380000){note.textContent='Image trop détaillée. Choisissez une autre photo.';return}
  }
  const picked=theme
  panel.inert=true
  try{
   await request('pl_save_cover',{theme_no:picked,picture:jpeg})
   state=jpeg?{...state,waiting:true}:{theme:picked}
   draw(art,state);feedback.textContent=jpeg?'Couverture envoyée pour validation.':'Couverture enregistrée.'
   dialog.close()
  }catch{note.textContent='Impossible de sauvegarder votre couverture. Réessayez.'}
  finally{panel.inert=false}
 },'cv-save')
 dialog.onclose=()=>{
  if(home){home.append(editor);editor=null;home=null}
  text.value=activeBio;text.oninput();status.textContent=''
  preset(state?.theme||0,true)
 }
 preset(0,true)
 try{await load();if(!dialog.open)preset(state?.theme||0,true);if(state?.waiting)feedback.textContent='Couverture en cours de validation.'}
 catch{feedback.textContent='Chargement de la couverture impossible.'}
}
})()