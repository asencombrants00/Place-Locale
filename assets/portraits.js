(()=>{
 const names=['Tambour','Tartine','Glaçon','Espresso','Bouillo','Micro'];
 async function resize(file){
   if(!file || !['image/jpeg','image/webp','image/png'].includes(file.type)||file.size>10000000)throw Error();
   const url=URL.createObjectURL(file);
   try{
     const img=new Image();img.src=url;await img.decode();
     const canvas=document.createElement('canvas');canvas.width=canvas.height=256;
     const ctx=canvas.getContext('2d'),size=Math.min(img.naturalWidth,img.naturalHeight);
     ctx.fillStyle='#fff';ctx.fillRect(0,0,256,256);
     ctx.drawImage(img,(img.naturalWidth-size)/2,(img.naturalHeight-size)/2,size,size,0,0,256,256);
     const jpeg=canvas.toDataURL('image/jpeg',.84).split(',')[1];
     if(!jpeg||jpeg.length>110000)throw Error();
     return jpeg;
   }finally{URL.revokeObjectURL(url)}
 }
 window.plPortraits=async (db,id)=>{
   const signup=!id;
   const editor=document.querySelector('#plPortraits');
   editor.innerHTML='<div class="pl-overview"><div id="plFace"></div><div><strong>Photo de profil</strong><p>Choisissez un monstre ou ajoutez votre photo.</p></div></div><div id="plChoices" role="group" aria-label="Choisir un monstre"></div><input hidden type="file" id="plPersonal" accept="image/jpeg,image/png,image/webp"><div class="pl-pick"><button type="button" id="plUpload">Ajouter ma photo</button><button type="button" id="plRemove" hidden>Retirer la photo</button></div><p>JPG, PNG ou WebP · 10 Mo maximum. Les photos personnelles sont vérifiées avant affichage sur les annonces et dans la messagerie.</p><div role="status" id="plFeedback"></div>';
   const el=n=>editor.querySelector('#pl'+n), input=el('Personal'),face=el('Face'),msg=el('Feedback');
   let saved={preset:0,jpeg:null,pending:false},draft=null,locked=false,loaded=signup;
   const header=document.querySelector('#memberPortrait');
   if(signup){
     editor.querySelector('strong').textContent='Image de profil (obligatoire)';
     editor.querySelector('.pl-overview p').textContent='Choisissez un avatar ou ajoutez votre photo.';
   }else{
     editor.insertAdjacentHTML('beforeend','<div class="pl-actions"><button type="button" id="plUndo">Annuler</button><button type="button" id="plSave">Enregistrer</button></div>');
     el('Upload').insertAdjacentHTML('beforebegin','<span class="pl-or">ou</span>');
   }
   const buttons=names.map((name,i)=>{
     const b=document.createElement('button');b.type='button';b.title=name;b.setAttribute('aria-label',name);b.dataset.monster=i;
     b.onclick=()=>choose(i,null);
     el('Choices').append(b);return b;
   });
   function paint(target,choice){
     if(!target)return;
     target.replaceChildren();delete target.dataset.monster;
     if(choice.jpeg){
       const img=new Image();img.alt='';img.src='data:image/jpeg;base64,'+choice.jpeg;target.append(img);
     }else target.dataset.monster=choice.preset;
   }
   function sync(){
     for(const button of editor.querySelectorAll('button'))button.disabled=locked||!loaded;
     if(!signup){
       el('Save').disabled=el('Undo').disabled=locked||!draft||!loaded;
     }
     editor.setAttribute('aria-busy',String(locked));
   }
   function draw(){
     const shown=draft||saved;
     face.hidden=signup&&!draft;
     paint(face,shown);
     paint(header,saved);
     buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(!(signup&&!draft)&&!shown.jpeg&&shown.preset===i)));
     el('Remove').hidden=!shown.jpeg&&!shown.pending;
     el('Upload').textContent=shown.jpeg||shown.pending?'Modifier ma photo':'Ajouter ma photo';
     if(!signup){
       editor.querySelector('strong').textContent=draft?'Aperçu':'Photo de profil';
       editor.querySelector('.pl-overview p').textContent=shown.jpeg?(draft?'Photo à soumettre pour validation':'Ma photo'):(names[shown.preset]+' · Avatar');
     }
     sync();
   }
   function choose(index,jpeg){
     if(locked||!loaded)return;
     draft=!signup&&!jpeg&&!saved.jpeg&&!saved.pending&&index===saved.preset?null:{preset:index,jpeg,pending:false};
     draw();
     msg.textContent=signup?(jpeg?'Votre photo sera soumise à validation à l’inscription.':'Avatar sélectionné.'):!draft?'':jpeg?'Enregistrez pour soumettre cette photo à validation.':saved.jpeg||saved.pending?'Enregistrer remplacera votre photo et annulera toute photo en attente.':'Choix non enregistré.';
   }
   el('Upload').onclick=()=>input.click();
   input.onchange=async()=>{
     const file=input.files[0];if(!file||locked)return;
     locked=true;sync();msg.textContent='Préparation de la photo…';
     try{
       const jpeg=await resize(file);
       locked=false;choose((draft||saved).preset,jpeg);
     }catch{msg.textContent='Photo illisible ou trop lourde. Choisissez un autre fichier.'}
     finally{locked=false;input.value='';sync()}
   };
   el('Remove').onclick=()=>{
     if(!signup)return choose((draft||saved).preset,null);
     draft=null;
     draw();
     msg.textContent='Photo retirée. Choisissez un avatar ou ajoutez une photo.';
   };
   draw();
   if(signup){window.plSignupPicture=()=>locked?null:draft;return}
   el('Undo').onclick=()=>{draft=null;draw();msg.textContent=saved.pending?'Photo en attente de validation.':'Modifications annulées.'};
   el('Save').onclick=async()=>{
     if(locked||!draft||!loaded)return;
     locked=true;sync();el('Save').textContent='Enregistrement…';msg.textContent='';
     try{
       const {error}=await db.rpc('pl_set_picture',{p_preset:draft.preset,p_jpeg:draft.jpeg});
       if(error)throw error;
       if(draft.jpeg){saved.pending=true;msg.textContent='Photo envoyée. Votre image actuelle reste visible pendant la validation.'}
       else{saved=draft;msg.textContent='Avatar enregistré.'}
       draft=null;draw();
     }catch{msg.textContent='Échec de l’enregistrement. Votre choix est conservé ici. Réessayez.'}
     finally{locked=false;el('Save').textContent='Enregistrer';sync()}
   };
   try{
     const [current,review]=await Promise.all([db.from('pl_avatars').select('preset,jpeg').eq('user_id',id).maybeSingle(),db.from('pl_photo_review').select('ticket,jpeg').eq('user_id',id).maybeSingle()]);
     if(current.error||review.error)throw Error();
     saved={preset:current.data?.preset??0,jpeg:current.data?.jpeg||null,pending:!!review.data?.jpeg};
     loaded=true;draw();
     msg.textContent=saved.pending?'Photo en attente de validation.':review.data?'Photo refusée. Vous pouvez en proposer une autre.':'';
   }catch{msg.textContent='Impossible de charger votre photo. Rechargez la page.'}
 };
})();
