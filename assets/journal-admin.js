window.startJournal=async db=>{
 const $=id=>document.getElementById('jr'+id);
 const form=$('Form'),fields=form.elements,list=$('List'),note=$('Status'),lock=form.querySelector('fieldset');
 const table=()=>db.from('pl_journal'),bucket=db.storage.from('journal');
 let rows=[],current,pics=[];
 function showPhotos(){
   $('Pics').replaceChildren();
   pics.forEach((p,i)=>{
     const line=document.createElement('div'),image=new Image(),label=document.createElement('label'),alt=document.createElement('input');
     image.src=p.url||bucket.getPublicUrl(p.file).data.publicUrl;
     image.alt='Aperçu '+(i+1);
     label.textContent='Description de la photo '+(i+1);
     alt.value=p.alt;alt.maxLength=180;alt.required=true;alt.oninput=()=>p.alt=alt.value;
     label.append(alt);line.append(image,label);
     function action(name,fn){
       const b=document.createElement('button');b.type='button';b.className='btn btn-outline';b.textContent=name;
       b.onclick=()=>{fn();showPhotos()};line.append(b);
     }
     if(i)action('Mettre en couverture',()=>pics.unshift(...pics.splice(i,1)));
     action('Retirer',()=>{if(p.url)URL.revokeObjectURL(p.url);pics.splice(i,1)});
     $('Pics').append(line);
   });
 }
 function edit(){
   current=rows.find(r=>r.slug===list.value);
   fields.headline.value=current?.title||'';
   for(const k of ['body','description'])fields[k].value=current?.[k]||'';
   const aliases={'Conseils d’achat':'Achat','Conseils de sécurité':'Sécurité','Conseils de vente':'Vente','Conseils d’entretien':'Entretien','Conseils budget':'Budget','Conseils de transport':'Transport'};
   const category=aliases[current?.category]||current?.category||'';
   for(const opt of [...fields.category.options])if(opt.dataset.legacy)opt.remove();
   if(category&&![...fields.category.options].some(o=>o.value===category)){const opt=new Option(category,category);opt.dataset.legacy='1';fields.category.add(opt)}
   fields.category.value=category;
   pics.forEach(p=>{if(p.url)URL.revokeObjectURL(p.url)});
   pics=(current?.photos||[]).map(p=>({...p}));
   showPhotos();$('Delete').hidden=!current;$('Save').textContent=current?'Enregistrer les modifications':'Publier';
 }
 async function refresh(selected=''){
   rows=[];
   for(;;){
     const {data,error}=await table().select('*').order('title').order('slug').range(rows.length,rows.length+99);
     if(error)throw error;
     rows.push(...data);if(data.length<100)break;
   }
   list.replaceChildren(new Option('Nouvel article',''),...rows.map(r=>new Option(r.title,r.slug)));
   const picks=[...document.querySelectorAll('#jrFront select')];
   picks.forEach((select,i)=>{
     select.replaceChildren(new Option('Automatique · selon la date',''),...rows.map(r=>new Option(r.title,r.slug)));
     select.value=rows.find(r=>r.front_slot===i+1)?.slug||'';
   });
   $('Front').onsubmit=async e=>{
     e.preventDefault();
     const slots=picks.map(s=>s.value||null),used=slots.filter(Boolean);
     if(new Set(used).size!==used.length){$('FrontStatus').textContent='Choisissez un article différent pour chaque place.';return}
     const b=$('Front').querySelector('button');b.disabled=true;
     try{
       const {error}=await db.rpc('pl_front_page',{slots});
       if(error)throw error;
       $('FrontStatus').textContent='Une enregistrée. Les places libres suivent la date de publication.';
       for(const row of rows)row.front_slot=slots.indexOf(row.slug)+1||null;
     }catch{$('FrontStatus').textContent='Enregistrement impossible. Rechargez la console.'}finally{b.disabled=false}
   };
   list.value=selected;edit();
 }
 list.onchange=()=>{note.textContent='';edit()};
 $('Files').onchange=e=>{
   const files=[...e.target.files];e.target.value='';
   if(files.length+pics.length>6||files.some(f=>!['image/jpeg','image/webp','image/png'].includes(f.type)||f.size>15000000)){
     note.textContent='6 photos maximum, au format JPEG, PNG ou WebP, 15 Mo par fichier.';return;
   }
   pics.push(...files.map(source=>({source,url:URL.createObjectURL(source),alt:''})));showPhotos();
 };
 async function convert(source){
   const image=await createImageBitmap(source),scale=Math.min(1,1800/Math.max(image.width,image.height));
   const c=document.createElement('canvas');c.width=Math.max(1,Math.round(image.width*scale));c.height=Math.max(1,Math.round(image.height*scale));
   c.getContext('2d').drawImage(image,0,0,c.width,c.height);image.close();
   const blob=await new Promise(resolve=>c.toBlob(resolve,'image/webp',.84));
   if(!blob||blob.type!=='image/webp'||blob.size>5242880)throw Error('Conversion impossible. Essayez une image plus petite.');
   return blob;
 }
 async function save(remove){
   if(lock.disabled)return;
   lock.disabled=true;note.textContent='Enregistrement…';
   const old=current?.photos||[],uploads=[],photos=[];
   let committed=false;
   try{
     const title=fields.headline.value.trim();
     const slug=current?.slug||((title.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').slice(0,75).replace(/^-|-$/g,'')||'article')+'-'+crypto.randomUUID().slice(0,8));
     if(!remove)for(const p of pics){
       let file=p.file;
       if(p.source){
         file=crypto.randomUUID()+'.webp';
         const {error}=await bucket.upload(file,await convert(p.source));
         if(error)throw error;
         uploads.push(file);
       }
       photos.push({file,alt:p.alt.trim()});
     }
     const row={title,description:fields.description.value.trim(),body:fields.body.value.trim(),category:fields.category.value.trim(),photos};
     const q=current?(remove?table().delete():table().update(row)).eq('slug',slug).eq('updated_at',current.updated_at):table().insert({...row,slug});
     const {data,error}=await q.select('slug');
     if(error)throw error;
     if(!data.length)throw Error('Cet article a changé. Rechargez la console avant de réessayer.');
     committed=true;
     const obsolete=old.filter(p=>!photos.some(n=>n.file===p.file)).map(p=>p.file);
     const cleanup=obsolete.length?await bucket.remove(obsolete):null;
     await refresh(remove?'':slug);
     note.textContent=(remove?'Article supprimé.':'Article publié dans le Journal.')+' La version HTML et le sitemap suivront au prochain cycle.'+(cleanup?.error?' Vérifiez le nettoyage des photos.':'');
   }catch(e){
     note.textContent=committed?'Modification enregistrée. Rechargez la console.':'Échec de l’enregistrement. '+e.message;
     if(!committed&&uploads.length&&e.code)await bucket.remove(uploads);
   }finally{lock.disabled=committed&&note.textContent.startsWith('Modification enregistrée')}
 }
 form.onsubmit=e=>{e.preventDefault();save(false)};
 $('Delete').onclick=()=>{if(current&&confirm('Supprimer définitivement « '+current.title+' » et ses photos ?'))save(true)};
 try{await refresh();note.textContent='';lock.disabled=false}catch(e){note.textContent='Journal indisponible. '+e.message}
};
