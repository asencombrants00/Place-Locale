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
   let preset=0,jpeg=null,pending=false;
   const buttons=names.map((name,i)=>{
     const b=document.createElement('button');b.type='button';b.title=name;b.setAttribute('aria-label',name);b.dataset.monster=i;
     b.onclick=()=>{if((pending||jpeg)&&!signup&&!confirm('Remplacer votre photo par ce monstre et annuler toute photo en attente ?'))return;change(i,null)};
     el('Choices').append(b);return b;
   });
   function draw(){
     face.replaceChildren();delete face.dataset.monster;
     if(jpeg){const img=new Image();img.alt='Photo de profil';img.src='data:image/jpeg;base64,'+jpeg;face.append(img)}
     else face.dataset.monster=preset;
     buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(!jpeg&&preset===i)));
     el('Remove').hidden=!jpeg&&!pending;
     el('Upload').textContent=jpeg||pending?'Modifier ma photo':'Ajouter ma photo';
   }
   function busy(on){
     editor.querySelectorAll('button').forEach(b=>b.disabled=on);
     editor.setAttribute('aria-busy',String(on));
   }
   async function change(index,file){
     busy(true);msg.textContent='En cours…';
     try{
       let photo=null;
       if(file){try{photo=await resize(file)}catch{msg.textContent='Photo illisible ou trop lourde. Choisissez un autre fichier.';return}}
       if(!signup){
         const {error}=await db.rpc('pl_set_picture',{p_preset:index,p_jpeg:photo});
         if(error)throw error;
       }
       preset=index;
       if(signup||!photo)jpeg=photo;
       pending=!!photo;
       draw();
       msg.textContent=photo?(signup?'Votre photo sera soumise à validation à l’inscription.':'Photo en attente de validation. Votre image actuelle reste visible.'):(signup?'Avatar sélectionné.':'Avatar enregistré.');
     }catch{msg.textContent='Modification impossible. Réessayez.'}
     finally{busy(false);input.value=''}
   }
   el('Upload').onclick=()=>input.click();
   input.onchange=()=>{if(input.files[0])change(preset,input.files[0])};
   el('Remove').onclick=()=>{if(signup||confirm('Supprimer votre photo et retrouver votre monstre ?'))change(preset,null)};
   draw();
   if(signup){window.plSignupPicture=()=>({preset,jpeg});return}
   busy(true);
   try{
     const [current,review]=await Promise.all([db.from('pl_avatars').select('preset,jpeg').eq('user_id',id).maybeSingle(),db.from('pl_photo_review').select('ticket,jpeg').eq('user_id',id).maybeSingle()]);
     if(current.error||review.error)throw Error();
     preset=current.data?.preset??0;jpeg=current.data?.jpeg||null;pending=!!review.data?.jpeg;draw();
     msg.textContent=pending?'Photo en attente de validation.':review.data?'Photo refusée. Vous pouvez en proposer une autre.':'';
   }catch{msg.textContent='Impossible de charger votre photo. Rechargez la page.'}
   finally{busy(false)}
 };
})();
