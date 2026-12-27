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
 function km(a,b){
   const rad=Math.PI/180;
   return 12742*Math.asin(Math.sqrt(Math.sin((a[4]-b[4])*rad/2)**2+Math.cos(a[4]*rad)*Math.cos(b[4]*rad)*Math.sin((a[3]-b[3])*rad/2)**2));
 }
 async function browse(){
   const form=id('proSearch'),list=id('proList'),info=id('proInfo'),params=new URLSearchParams(location.search);
   const one=id('proPage').dataset.profile||params.get('pro');
   const city=selectors(form),fields=form.elements;
   fields.trade.value=Object.hasOwn(trades,params.get('metier'))?params.get('metier'):'';
   const known=new Set([...list.querySelectorAll('[data-id]')].map(e=>e.dataset.id));
   let rows=[];
   function render(){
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
     list.replaceChildren();
     if(one){form.hidden=true;id('proPage').querySelector('h1').textContent=visible[0]?.name||'Fiche indisponible'}
     info.textContent=visible.length?(one?'':visible.length+' fiche'+(visible.length>1?'s':'')+' · Profils sponsorisés en premier, puis par '+(from?'distance à vol d’oiseau.':'nom.')):one?'Ce professionnel n’est plus référencé.':rows.length?'Aucun professionnel pour ces critères. Essayez un rayon plus large.':'Les premières inscriptions sont ouvertes. Votre entreprise intervient dans la région ? Présentez-la ici.';
     for(const p of visible){
       const box=el('article',null,'dir-card');
       if(p.avatar){const img=el('img');img.src=pic(p.avatar);img.alt='Logo de '+p.name;box.append(img)}
       if(p.boosted)box.append(el('small','Sponsorisé'));
       box.append(el('strong',trades[p.trade]),el('h2',p.name),el('b',p.town+(p.distance!==null?' · '+Math.round(p.distance)+' km':'')),el('p',one?p.bio:p.bio.slice(0,170)+(p.bio.length>170?'…':'')));
       const link=el('a',one?'Retour à l’annuaire':'Voir la fiche →');
       link.href=one?'/annuaire.html':known.has(p.id)?'/pros/'+p.id+'/':'/annuaire.html?pro='+p.id;
       if(one){
         box.append(el('p','SIRET · '+p.siret));
         if(p.tel){const phone=el('a',p.tel);phone.href='tel:'+p.tel.replace(/[^+0-9]/g,'');box.append(phone)}
       }
       box.append(link);list.append(box);
     }
   }
   form.onsubmit=e=>{e.preventDefault();render()};
   try{
     await window.placeLocaleReady;
     do{
       const {data,error}=await window.placeLocaleClient.rpc('pl_directory_public').range(rows.length,rows.length+99);
       if(error)throw error;
       rows.push(...data);if(data.length<100)break;
     }while(true);
     render();
   }catch{info.textContent='Annuaire indisponible. Réessayez dans quelques instants.'}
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
     const {data,error}=await db.functions.invoke('directory-checkout',{body:{action}});
     if(error){let message;try{message=(await error.context.json()).error}catch{}throw Error(message||'Paiement indisponible. Réessayez plus tard.')}
     return data;
   };
   let row;
   function action(label,fn){
     const b=el('button',label);b.type='button';tools.append(b);
     b.onclick=async()=>{b.disabled=true;try{await fn()}catch(e){note.textContent=e.message}finally{b.disabled=false}};
   }
   async function load(){
     const {data,error}=await db.from('pl_directory').select('*').eq('owner_id',owner).maybeSingle();
     if(error)throw error;
     row=data;
     if(!eligible&&!row){note.textContent='Votre fiche sera disponible après validation et activation de votre compte professionnel.';return}
     f.company.value=row?.name||profile.display_name||'';f.trade.value=row?.trade||'';
     const place=window.plRegion.find(c=>c[1]===row?.code);
     f.town.value=place?place[0]+' ('+place[2][0]+')':profile.city||'';
     f.bio.value=row?.bio||'';f.tel.value=row?.tel||'';
     f.photo.value='';f.consent.checked=false;f.drop.checked=false;
     id('proPic').hidden=!row?.avatar;if(row?.avatar)id('proPic').src=pic(owner+'/'+row.avatar);
     id('proSiret').textContent='SIRET publié · '+profile.siret;
     form.hidden=!eligible;tools.replaceChildren();
     note.textContent=row?({pending:'En attente de validation',approved:'Fiche validée',rejected:'Fiche refusée. Corrigez-la puis renvoyez votre demande.',hidden:'Fiche masquée'})[row.state]:'Présentez votre activité. La demande est gratuite.';
     if(!row)return;
     const plan=await db.from('pl_directory_billing').select('paid_until,boost_until,cancelling').eq('owner_id',owner).single();
     if(plan.error)throw plan.error;
     const b=plan.data,active=Date.parse(b.paid_until)>Date.now(),date=v=>new Date(v).toLocaleDateString('fr-FR');
     const pay=(label,k)=>action(label,async()=>{const r=await bill(k);if(r.url)location.assign(r.url)});
     if(active){
       tools.append(el('p',(b.cancelling?'Fin de l’abonnement le ':'Abonnement actif jusqu’au ')+date(b.paid_until)));
       if(!b.cancelling)action('Résilier en fin de période',async()=>{if(confirm('Arrêter le renouvellement à la fin de la période payée ?')){await bill('cancel');await load()}});
       if(Date.parse(b.boost_until)>Date.now())tools.append(el('p','Boost actif jusqu’au '+date(b.boost_until)));
       else if(eligible&&!b.cancelling&&row.state==='approved'){
         pay('Booster 7 jours · 5,99 €','week');pay('Booster 1 mois · 16,90 €','boost');
       }
     }else if(eligible&&row.state==='approved')pay('S’abonner · 4,90 € par mois','month');
     if(row.state!=='hidden')action('Masquer ma fiche',async()=>{
       if(!confirm('Masquer la fiche sans résilier l’abonnement ?'))return;
       const {error}=await db.rpc('pl_directory_review',{target:owner,decision:'hidden',revision:row.edited});
       if(error)throw error;await load();
     });
   }
   form.onsubmit=async e=>{
     e.preventDefault();const town=city();if(!town)return;
     const button=form.querySelector('button');button.disabled=true;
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
       const {error}=await db.rpc('pl_directory_save',{n:f.company.value.trim(),t:f.trade.value,c:town[1],city:town[0],description:f.bio.value.trim(),phone:f.tel.value.trim(),picture});
       if(error)throw error;
       await load();
     }catch{note.textContent='Envoi impossible. Vérifiez le téléphone, les champs et la photo.'}finally{button.disabled=false}
   };
   try{if(new URLSearchParams(location.search).get('annuaire')==='ok')await bill('sync');await load()}
   catch{note.textContent='Actualisez la page pour vérifier votre demande ou le paiement.'}
 };
 window.directoryAdmin=async db=>{
   const list=id('dirReview');
   const {data,error}=await db.from('pl_directory').select('*').order('edited',{ascending:false});
   list.textContent=error?'Lecture impossible.':data.length?'':'Aucune demande pour le moment.';
   for(const p of data||[]){
     const box=el('article',null,'dir-card');
     if(p.avatar){const img=el('img');img.alt='Logo proposé';img.src=pic(p.owner_id+'/'+p.avatar);box.append(img)}
     box.append(el('h3',p.name+' · '+trades[p.trade]),el('p',p.town+' · '+p.tel),el('p',p.bio),el('b',({pending:'En attente',approved:'Validée',hidden:'Masquée',rejected:'Refusée'})[p.state]));
     if(p.state!=='hidden')for(const [k,v] of [['approved','Valider'],['rejected','Refuser']]){
       const btn=el('button',v);btn.onclick=async()=>{
         if(!confirm(v+' la fiche « '+p.name+' » ?'))return;
         const {error}=await db.rpc('pl_directory_review',{target:p.owner_id,decision:k,revision:p.edited});
         if(error)box.append(el('p','Actualisez la console.'));else window.directoryAdmin(db);
       };box.append(btn);
     }
     list.append(box);
   }
 };
})();
