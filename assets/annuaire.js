(()=>{
 const trades={debarras:'Professionnel du débarras',depannage:'Dépannage électroménager',plomberie:'Plombier',electricite:'Électricien',magasin:'Magasins d’électroménager',ressourcerie:'Ressourceries'};
 const id=x=>document.getElementById(x);
 const el=(tag,text,cls)=>{const x=document.createElement(tag);if(text)x.textContent=text;if(cls)x.className=cls;return x};
 const pic=path=>'https://mrxcbtighrkgbcuyyrof.supabase.co/storage/v1/object/public/annuaire/'+path;
 function selectors(form){
   const {trade,town}=form.elements;
   for(const [key,label] of Object.entries(trades))trade.add(new Option(label,key));
   const normalize=v=>v.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
   const places=window.plRegion||[];
   const label=c=>c[0]+' ('+c[2][0]+')';
   town.oninput=()=>{
     const q=normalize(town.value);town.setCustomValidity('');
     const found=places.filter(c=>normalize(c[0]).startsWith(q)||c[2].some(p=>p.startsWith(q))).slice(0,20);
     town.list.replaceChildren(...found.map(c=>new Option(label(c),label(c))));
   };
   return ()=>{
     const q=normalize(town.value);
     const exact=places.find(c=>normalize(label(c))===q);
     const found=places.filter(c=>normalize(c[0])===q||c[2].includes(q));
     if(exact||found.length===1)return exact||found[0];
     town.setCustomValidity('Choisissez votre commune dans la liste.');town.reportValidity();
   };
 }
 function showGallery(box,paths,name){
   if(!paths?.length)return;
   const grid=el('div',null,'dir-gallery');
   paths.forEach((v,i)=>{const img=el('img');img.src=pic(v);img.alt=name+' · photo '+(i+1);img.loading='lazy';grid.append(img)});
   box.append(grid);
 }
 function galleryEditor(form,db,folder,note){
   const grid=form.querySelector('[data-gallery]'),input=form.elements.pictures;
   let files=[];
   function draw(){
     grid.replaceChildren();
     files.forEach((f,i)=>{
       const btn=el('button'),img=el('img');btn.type='button';
       img.src=f.url||pic(folder+'/'+f.key);img.alt='Photo '+(i+1);
       btn.append(img,el('span','Retirer la photo '+(i+1)));
       btn.onclick=()=>{if(f.url)URL.revokeObjectURL(f.url);files.splice(i,1);draw()};
       grid.append(btn);
     });
   }
   input.onchange=()=>{
     const batch=[...input.files];input.value='';
     if(batch.length+files.length>5||batch.some(f=>!['image/jpeg','image/webp','image/png'].includes(f.type)||f.size>12000000)){
       note.textContent='5 photos maximum, JPEG, PNG ou WebP, 12 Mo par photo.';note.scrollIntoView({block:'nearest'});return;
     }
     files.push(...batch.map(file=>({file,url:URL.createObjectURL(file)})));draw();
   };
   return {
     reset(keys){files.forEach(f=>{if(f.url)URL.revokeObjectURL(f.url)});files=(keys||[]).map(key=>({key}));draw()},
     async upload(){
       for(const entry of files){
         if(entry.key)continue;
         const bmp=await createImageBitmap(entry.file),scale=Math.min(1,1400/Math.max(bmp.width,bmp.height));
         const c=el('canvas');c.width=Math.max(1,Math.round(bmp.width*scale));c.height=Math.max(1,Math.round(bmp.height*scale));
         c.getContext('2d').drawImage(bmp,0,0,c.width,c.height);bmp.close();
         const blob=await new Promise(r=>c.toBlob(r,'image/webp',.8));
         if(!blob||blob.size>1500000||blob.type!=='image/webp')throw Error('Photo trop lourde');
         const key=crypto.randomUUID()+'.webp';
         const {error}=await db.storage.from('annuaire').upload(folder+'/'+key,blob);
         if(error)throw error;entry.key=key;
       }
       return files.map(f=>f.key);
     }
   };
 }
 async function manualAdmin(db){
   const form=id('manualForm'),select=id('manualSelect'),note=id('manualMsg'),del=id('manualDelete'),fields=form.elements;
   form.dataset.ready='1';
   const table=()=>db.from('pl_manual_pro'),city=selectors(form),photos=galleryEditor(form,db,'manual',note);
   let rows=[];
   function edit(){
     form.reset();fields.town.setCustomValidity('');
     const row=rows.find(p=>p.id===select.value);
     photos.reset(row?.gallery);del.hidden=!row;
     if(!row)return;
     fields.company.value=row.name;
     for(const k of ['bio','trade','tel','siret'])fields[k].value=row[k];
     fields.visible.checked=row.visible;
     const place=window.plRegion.find(c=>c[1]===row.code);
     fields.town.value=place?place[0]+' ('+place[2][0]+')':row.town;
   }
   async function load(value=''){
     rows=await allPages(()=>table().select('*').order('name').order('id'));
     select.replaceChildren(new Option('Nouvelle entreprise',''),...rows.map(p=>new Option(p.name+' · '+p.town+(p.visible?'':' (masquée)'),p.id)));
     select.value=value;edit();
   }
   select.onchange=()=>{note.textContent='';edit()};
   del.onclick=async()=>{
     if(!select.value||!confirm('Supprimer cette fiche sans compte de l’annuaire ?'))return;
     const {error}=await table().delete().eq('id',select.value).select('id').single();
     if(!error){await load();await id('dirRefresh').onclick()}note.textContent=error?'Suppression impossible.':'Fiche supprimée.';
   };
   form.onsubmit=async e=>{
     e.preventDefault();const town=city();if(!town)return;
     const button=form.querySelector('button:not([type=button])');
     button.disabled=select.disabled=del.disabled=true;note.textContent='Enregistrement…';
     try{
       const row={name:fields.company.value.trim(),trade:fields.trade.value,town:town[0],code:town[1],bio:fields.bio.value.trim(),tel:fields.tel.value.trim(),siret:fields.siret.value,visible:fields.visible.checked,edited:new Date().toISOString(),gallery:await photos.upload()};
       const {data,error}=await (select.value?table().update(row).eq('id',select.value):table().insert(row)).select('id').single();
       if(error)throw error;
       await load(data.id);await id('dirRefresh').onclick();note.textContent='Fiche enregistrée. Une fiche membre publiée avec le même SIRET reste prioritaire.';
     }catch(err){note.textContent=err.code==='23505'?'Ce SIRET existe déjà dans vos fiches manuelles.':'Enregistrement impossible. Vérifiez les champs et les photos.'}
     finally{button.disabled=select.disabled=del.disabled=false}
   };
   form.load=load;
   await load();
 }
 function km(a,b){
   const rad=Math.PI/180;
   return 12742*Math.asin(Math.sqrt(Math.sin((a[4]-b[4])*rad/2)**2+Math.cos(a[4]*rad)*Math.cos(b[4]*rad)*Math.sin((a[3]-b[3])*rad/2)**2));
 }
 async function browse(){
   const form=id('proSearch'),list=id('proList'),info=id('proInfo'),params=new URLSearchParams(location.search);
   const one=id('proPage').dataset.profile||params.get('pro');
   const city=selectors(form),fields=form.elements;
   fields.trade.value=Object.hasOwn(trades,params.get('metier'))?params.get('metier'):'';
   const near=window.plRegion.find(c=>c[1]===params.get('commune'));
   if(!one&&near)fields.town.value=near[0]+' ('+near[2][0]+')';
   const known=new Map([...list.querySelectorAll('[data-id]')].map(e=>[e.dataset.id,e.querySelector('a')?.getAttribute('href')]));
   const controls=id('dirControls'),buttons=id('proTrades'),reduced=matchMedia('(prefers-reduced-motion: reduce)');
   let paused=reduced.matches,expanded=false,rolling=false;
   const labels={'':'Tous',debarras:'Débarras',depannage:'Dépannage électroménager',plomberie:'Plombiers',electricite:'Électriciens',magasin:'Magasins',ressourcerie:'Ressourceries'};
   id('proBrowse').hidden=!!one;
   const cached=[...list.querySelectorAll('[data-id]')];
   let rows=cached.map(card=>({...card.dataset,name:card.querySelector('h2').textContent,town:card.querySelector('b').textContent,bio:card.querySelector('p').textContent,avatar:card.querySelector('img')?.src.split('/annuaire/')[1],boosted:!!card.querySelector('small')}));
   function pause(value){
     paused=value;
     id('dirPlay').textContent=paused?'Défilement auto':'Pause';
   }
   function arrange(){
     const available=!one&&!fields.trade.value&&!fields.town.value.trim()&&list.children.length>1;
     list.classList.toggle('rail',available&&!expanded);
     rolling=available&&!expanded&&list.scrollWidth>list.clientWidth+2;
     controls.hidden=!rolling&&!(available&&expanded);
     for(const k of ['dirPrev','dirNext','dirPlay'])id(k).hidden=expanded;
     id('dirGrid').textContent=expanded?'Défilement':'Tout afficher';
   }
   function advance(dir){
     const max=list.scrollWidth-list.clientWidth;
     const step=list.children[1].offsetLeft-list.children[0].offsetLeft;
     const left=dir===1&&list.scrollLeft>=max-2?0:dir===-1&&list.scrollLeft<2?max:list.scrollLeft+step*dir;
     list.scrollTo({left,behavior:reduced.matches?'auto':'smooth'});
   }
   if(!one){
     pause(paused);
     for(const [key,label] of Object.entries(labels)){
       const btn=el('button',label);btn.type='button';btn.dataset.trade=key;btn.append(el('span'));
       btn.onclick=()=>{
         fields.trade.value=key;fields.town.value='';fields.town.setCustomValidity('');expanded=false;form.closest('details').open=false;
         const url=new URL(location.href);url.searchParams.delete('commune');
         if(key)url.searchParams.set('metier',key);else url.searchParams.delete('metier');
         history.replaceState(null,'',url);render();
       };
       buttons.append(btn);
     }
     id('dirPrev').onclick=()=>{pause(true);advance(-1)};
     id('dirNext').onclick=()=>{pause(true);advance(1)};
     id('dirPlay').onclick=()=>pause(!paused);
     id('dirGrid').onclick=()=>{expanded=!expanded;arrange();list.scrollLeft=0};
     for(const evt of ['focusin','pointerdown','wheel'])list.addEventListener(evt,()=>pause(true),{passive:true});
     window.addEventListener('resize',arrange);
     setInterval(()=>{
       if(!rolling||paused||document.hidden||list.matches(':hover')||controls.matches(':focus-within')&&document.activeElement!==id('dirPlay'))return;
       const rect=list.getBoundingClientRect();
       if(rect.top<innerHeight&&rect.bottom>0)advance(1);
     },6000);
   }
   function render(){
     if(!one){
       id('dirTitle').textContent=fields.trade.value?labels[fields.trade.value]:'Tous les professionnels';
       for(const b of buttons.children){
         const key=b.dataset.trade;
         b.setAttribute('aria-pressed',String(key===fields.trade.value));
         b.querySelector('span').textContent=rows.filter(p=>!key||p.trade===key).length;
       }
     }
     const from=fields.town.value.trim()?city():null;
     if(!from&&fields.town.value.trim())return;
     const visible=[];
     const placesByCode=new Map(window.plRegion.map(c=>[c[1],c]));
     for(const p of rows){
       if(one&&p.id!==one)continue;
       if(!one&&fields.trade.value&&fields.trade.value!==p.trade)continue;
       const place=placesByCode.get(p.code);
       const distance=from&&place?km(from,place):null;
       if(!one&&from&&(distance===null||distance>Number(fields.radius.value)))continue;
       visible.push({...p,distance});
     }
     visible.sort((a,b)=>Number(b.boosted)-Number(a.boosted)||a.distance-b.distance||a.name.localeCompare(b.name,'fr'));
     list.replaceChildren();list.scrollLeft=0;
     if(one){
       form.hidden=true;
       const target=visible[0];
       const heading=target?target.name+' à '+target.town:'Fiche indisponible';
       id('proPage').querySelector('h1').textContent=heading;
       if(target)document.title=heading+' · '+trades[target.trade]+' | Place Local';
     }
     info.textContent=visible.length?(one?'':visible.length+' fiche'+(visible.length>1?'s':'')+' · Profils sponsorisés en premier, puis par '+(from?'distance à vol d’oiseau.':'nom.')):one?'Ce professionnel n’est plus référencé.':rows.length?'Aucune entreprise pour ces critères. Choisissez « Tous » pour retrouver l’annuaire complet.':'Les premières inscriptions sont ouvertes. Votre entreprise intervient dans la région ? Présentez-la ici.';
     for(const p of visible){
       const box=el('article',null,'dir-card');
       if(p.avatar){const img=el('img');img.loading='lazy';img.src=pic(p.avatar);img.alt='Logo de '+p.name;box.append(img)}
       if(p.boosted)box.append(el('small','Sponsorisé'));
       box.append(el('strong',trades[p.trade]),el('h2',p.name),el('b',p.town+(p.distance!==null?' · '+Math.round(p.distance)+' km':'')),el('p',one?p.bio:p.bio.slice(0,170)+(p.bio.length>170?'…':'')));
       const link=el('a',one?'Retour à l’annuaire':'Voir la fiche →');
       link.href=one?'/annuaire/':known.has(p.id)?known.get(p.id):'/annuaire/?pro='+p.id;
       if(one){
         showGallery(box,p.gallery,p.name);
         box.append(el('p','SIRET · '+p.siret));
         if(p.tel){const phone=el('a',p.tel);phone.href='tel:'+p.tel.replace(/[^+0-9]/g,'');box.append(phone)}
       }
       if(one){
         const town=el('a','Autres professionnels à '+p.town);
         town.href='/annuaire/?commune='+encodeURIComponent(p.code);
         box.append(town);
       }
       box.append(link);list.append(box);
     }
     arrange();
   }
   form.onsubmit=e=>{e.preventDefault();render();if(form.checkValidity())id('dirTitle').scrollIntoView({block:'center'})};
   if(!one&&rows.length)render();
   try{
     await window.placeLocaleReady;
     rows=await allPages(()=>window.placeLocaleClient.rpc('pl_directory_public'));
     render();
   }catch{if(!cached.length)info.textContent='Annuaire indisponible. Réessayez dans quelques instants.'}
 }
 if(id('proPage'))browse();

 window.directoryAccount=async(db,user,profile,eligible)=>{
   id('proTab').hidden=false;
   const form=id('proForm'),note=id('proNote'),tools=id('proPlan'),f=form.elements;
   if(eligible)try{
     if(localStorage.getItem('pl-directory-intent')==='1'&&!location.hash){
       localStorage.removeItem('pl-directory-intent');location.hash='annuaire-pro';
     }
   }catch{}
   if(form.dataset.loaded)return;
   form.dataset.loaded='1';
   const city=selectors(form),owner=user.id;
   const bill=async action=>{
     const {data,error}=await db.functions.invoke('directory-checkout',{body:{action,revision:row?.edited}});
     if(error){let message;try{message=(await error.context.json()).error}catch{}throw Error(message||'Paiement indisponible. Réessayez plus tard.')}
     return data;
   };
   const gallery=galleryEditor(form,db,owner,note);let row;
   function action(label,fn){
     const b=el('button',label);b.type='button';tools.append(b);
     b.onclick=async()=>{b.disabled=true;try{await fn()}catch(e){note.textContent=e.message}finally{b.disabled=false}};
   }
   async function load(){
     const {data,error}=await db.from('pl_directory').select('*').eq('owner_id',owner).maybeSingle();
     if(error)throw error;
     row=data;gallery.reset(row?.gallery);
     if(!eligible&&!row){note.textContent='Votre fiche sera disponible après validation et activation de votre compte professionnel.';return}
     f.company.value=row?.name||profile.display_name||'';f.trade.value=row?.trade||'';
     const place=window.plRegion.find(c=>c[1]===row?.code);
     f.town.value=place?place[0]+' ('+place[2][0]+')':profile.city||'';
     f.bio.value=row?.bio||'';f.tel.value=row?.tel||'';
     f.photo.value='';f.consent.checked=false;f.drop.checked=false;
     id('proPic').hidden=!row?.avatar;if(row?.avatar)id('proPic').src=pic(owner+'/'+row.avatar);
     id('proSiret').textContent='SIRET publié · '+profile.siret;
     form.hidden=!eligible;tools.replaceChildren();
     note.textContent=row?({pending:'En attente de validation',approved:'Fiche publiée · annuaire inclus à vie',rejected:'Fiche refusée. Corrigez-la puis renvoyez votre demande.',hidden:'Fiche masquée'})[row.state]:'Présentez votre activité. La fiche est incluse à vie.';
     if(!row)return;
     action('Supprimer ma fiche',async()=>{
       if(!confirm('Supprimer définitivement la fiche et ses photos ? Votre compte pro restera actif. Un boost en cours sera perdu. Pour une suspension temporaire, utilisez « Masquer ma fiche ».'))return;
       const result=await bill('remove');
       if(!result.ok)throw Error('Suppression non confirmée.');
       await load();
       note.textContent='Fiche supprimée. Votre compte pro est conservé. La page publique sera retirée à la prochaine actualisation.'+(result.cleanup===false?' Contactez Place Local pour finaliser le retrait des photos.':'');
     });
     tools.lastElementChild.className='dir-remove';
     const plan=await db.from('pl_directory_billing').select('boost_until').eq('owner_id',owner).single();
     if(plan.error)throw plan.error;
     const b=plan.data,date=v=>new Date(v).toLocaleDateString('fr-FR');
     const pay=(label,k)=>action(label,async()=>{const r=await bill(k);if(r.url)location.assign(r.url)});
     if(Date.parse(b.boost_until)>Date.now())tools.append(el('p','Boost actif jusqu’au '+date(b.boost_until)));
     else if(eligible&&row.state==='approved'){
       pay('Booster 7 jours · 4,99 €','week');pay('Booster 1 mois · 16,99 €','boost');
     }
     if(row.state==='approved')action('Masquer ma fiche',async()=>{
       if(!confirm('Masquer la fiche dans l’annuaire ?'))return;
       const {error}=await db.rpc('pl_directory_review',{target:owner,decision:'hidden',revision:row.edited});
       if(error)throw error;await load();
     });
   }
   form.onsubmit=async e=>{
     e.preventDefault();const town=city();if(!town)return;
     const button=form.querySelector('button:not([type=button])');button.disabled=true;
     try{
       let picture=f.drop.checked?null:row?.avatar||null;
       const file=f.photo.files[0];
       if(file){
         if(file.size>12000000)throw Error('Choisissez un fichier de moins de 12 Mo.');
         const bmp=await createImageBitmap(file),size=Math.min(700,bmp.width,bmp.height);
         const cv=document.createElement('canvas');cv.width=cv.height=size;
         const w=Math.min(bmp.width,bmp.height);
         cv.getContext('2d').drawImage(bmp,(bmp.width-w)/2,(bmp.height-w)/2,w,w,0,0,size,size);bmp.close();
         const blob=await new Promise(r=>cv.toBlob(r,'image/webp',.86));
         picture=crypto.randomUUID()+'.webp';
         const {error}=await db.storage.from('annuaire').upload(owner+'/'+picture,blob);if(error)throw error;
       }
       const {error}=await db.rpc('pl_directory_edit',{files:await gallery.upload(),n:f.company.value.trim(),t:f.trade.value,c:town[1],city:town[0],description:f.bio.value.trim(),phone:f.tel.value.trim(),picture});
       if(error)throw error;
       await load();
     }catch{note.textContent='Envoi impossible. Vérifiez le téléphone, les champs et la photo.'}finally{button.disabled=false}
   };
   try{if(new URLSearchParams(location.search).get('annuaire')==='ok')await bill('sync');await load()}
   catch{note.textContent='Actualisez la page pour vérifier votre demande ou le paiement.'}
 };
 async function allPages(query){
   const rows=[];
   for(;;){
     const {data,error}=await query().range(rows.length,rows.length+99);
     if(error)throw error;
     rows.push(...data);if(data.length<100)return rows;
   }
 }
 window.directoryAdmin=async db=>{
   const list=id('dirReview'),count=id('dirCount'),search=id('dirFind'),scope=id('dirScope');
   const normalize=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
   const table=name=>allPages(()=>db.from(name).select('*').order('name').order('id'));
   const manual=id('manualForm');
   async function refresh(){
     count.textContent='Chargement des fiches…';
     try{
       const [members,external,visible]=await Promise.all([table('pl_directory'),table('pl_manual_pro'),allPages(()=>db.rpc('pl_directory_public'))]);
       const published=new Map(visible.map(p=>[p.id,p]));
       const all=[...members,...external.map(p=>({...p,manual:true}))].sort((a,b)=>a.name.localeCompare(b.name,'fr'));
       function display(){
         const q=normalize(search.value),filter=scope.value;
         list.replaceChildren();
         for(const p of all){
           const live=published.get(p.id);
           if(filter&&!({live:!!live,offline:!live,manual:p.manual,member:!p.manual,pending:p.state==='pending'})[filter])continue;
           if(!normalize([p.name,p.town,trades[p.trade],p.siret||live?.siret].join(' ')).includes(q))continue;
           const box=el('article',null,'dir-card');
           const folder=p.manual?'manual':p.owner_id,avatar=p.manual?p.gallery?.[0]:p.avatar;
           if(avatar){const img=el('img');img.alt='';img.loading='lazy';img.src=pic(folder+'/'+avatar);box.append(img)}
           const status=live?'En ligne':p.manual?(p.visible?'Fiche membre prioritaire':'Masquée'):({pending:'En attente',approved:'Non publiée',hidden:'Masquée',rejected:'Refusée'})[p.state];
           box.append(el('small',status+(live?.boosted?' · Sponsorisé':''),live?'dir-live':''),el('strong',p.manual?'Sans compte':'Membre'),el('h3',p.name),el('p',trades[p.trade]+' · '+p.town));
           const detail=el('details');detail.append(el('summary','Détails de la fiche'),el('p',[p.tel,p.siret||live?.siret,p.bio].filter(Boolean).join('\n')));
           showGallery(detail,p.gallery?.map(f=>folder+'/'+f),p.name);
           box.append(detail);
           if(live){const link=el('a','Voir la fiche ↗');link.href='/annuaire/?pro='+p.id;link.target='_blank';link.rel='noopener';box.append(link)}
           if(p.manual){
             const edit=el('button','Modifier');edit.type='button';
             edit.onclick=async()=>{id('manualDesk').open=true;await manual.load(p.id);id('manualDesk').scrollIntoView({block:'start'})};
             box.append(edit);
           }else if(p.state!=='hidden')for(const [k,v] of [['approved','Valider'],['rejected','Refuser']]){
             if(k===p.state)continue;
             const btn=el('button',v);btn.type='button';btn.onclick=async()=>{
               if(!confirm(v+' la fiche « '+p.name+' » ?'))return;
               const {error}=await db.rpc('pl_directory_review',{target:p.owner_id,decision:k,revision:p.edited});
               if(error)box.append(el('p','Actualisez la console.'));else await refresh();
             };box.append(btn);
           }
           list.append(box);
         }
         count.textContent=list.children.length+' sur '+all.length+' · En ligne : '+visible.length+' · Membres : '+members.length+' · Sans compte : '+external.length;
         if(!list.children.length)list.append(el('p',all.length?'Aucune fiche pour ces critères.':'Aucune fiche enregistrée.'));
       }
       search.oninput=scope.onchange=display;display();
     }catch{count.textContent='Impossible de charger toutes les fiches. Actualisez la liste.'}
   }
   id('dirRefresh').onclick=refresh;
   if(!manual.dataset.ready)await manualAdmin(db).catch(()=>id('manualMsg').textContent='Chargement impossible. Actualisez la console.');
   await refresh();
 };
})();
