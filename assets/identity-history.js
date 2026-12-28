// La fonction SQL vérifie la session propriétaire à chaque page de résultats.
window.plIdentityHistory=function(root,db,member=null){
 const form=root.querySelector('form');
 const output=root.querySelector('[role=status]');
 const list=root.querySelector('ol');
 const next=root.querySelector('[data-older]');
 let cursor=null,sequence=0;
 const labels={signup:'Inscription',temporary:'Pseudo provisoire',rename:'Changement de pseudo',avatar:'Avatar mis à jour',photo:'Photo de profil mise à jour'};
 async function load(reset){
  const n=++sequence;
  if(reset){cursor=null;list.replaceChildren()}
  next.hidden=true;
  output.textContent='Chargement…';
  try{
   const {data,error}=await db.rpc('pl_identity_history',{p_member:member,p_search:form?.elements.search.value.trim()||'',p_before:cursor});
   if(!root.isConnected||n!==sequence||root._identity!==load)return;
   if(error||!Array.isArray(data))throw Error();
   for(const event of data.slice(0,25)){
    const row=document.createElement('li');
    const title=document.createElement('strong');
    const date=document.createElement('time');
    const change=document.createElement('div');
    date.dateTime=event.happened_at;
    date.textContent=new Date(event.happened_at).toLocaleString('fr-FR',{dateStyle:'medium',timeStyle:'medium'});
    title.textContent=labels[event.event_kind]||'Mise à jour';
    row.append(title,date);
    if(event.new_handle){
     change.textContent=(event.previous_handle?'@'+event.previous_handle+' → ':'')+'@'+event.new_handle;
     row.append(change);
    }
    if(!member){
     const link=document.createElement('button');
     link.type='button';link.dataset.member=event.member;
     link.textContent=(event.handle?'@'+event.handle+' · ':'')+(event.email||event.member);
     row.append(link);
    }
    list.append(row);
    cursor=event.event_id;
   }
   next.hidden=data.length<=25;
   output.textContent=list.childElementCount?'':'Aucun changement enregistré.';
  }catch{
   if(root._identity===load&&n===sequence){
    output.textContent='Historique indisponible. Vérifiez la session administrateur.';
    next.hidden=reset;
   }
  }
 }
 root._identity=load;
 if(form)form.onsubmit=e=>{e.preventDefault();load(true)};
 next.onclick=()=>load(false);
 root.querySelector('[data-reload]').onclick=()=>load(true);
 if(root.open)load(true);
 root.ontoggle=()=>{if(root.open)load(true)};
};