window.plSettings=async(db)=>{
 const el=id=>document.getElementById(id);
 const handle=el('handleForm'),alerts=el('alertsForm'),pass=el('passForm');
 const say=(form,msg)=>form.querySelector('output').textContent=msg;
 const btn=f=>f.querySelector('button');
 for(const km of [5,10,15,20,30,50,75,100,150])el('alertRadius').add(new Option(km+' km',km));
 let unlock;
 function show(row,success=false){
   clearTimeout(unlock);
   el('handle').value=row.username||'';
   const label=row.username?'@'+row.username:'À choisir';
   el('profileUsername').textContent=label;
   if(row.username)el('memberName').textContent=label;
   const locked=row.next_at&&Date.parse(row.next_at)>Date.now();
   el('handle').disabled=btn(handle).disabled=!!locked;
   const message=success?'Pseudo enregistré. ':'';
   if(locked){
    say(handle,message+'Prochaine modification le '+new Date(row.next_at).toLocaleString('fr-FR',{dateStyle:'long',timeStyle:'medium'}));
    unlock=setTimeout(()=>show(row),Math.min(2147483647,Date.parse(row.next_at)-Date.now()+100));
   }else if(row.temporary||!row.username)say(handle,'Choisissez votre pseudo personnel dès maintenant. Votre identifiant provisoire sera remplacé.');
   else if(row.shared)say(handle,'Ce pseudo est partagé avec un ancien compte. Choisissez un pseudo unique.');
   else say(handle,message||'Vous pouvez modifier votre pseudo maintenant.');
 }
 pass.onsubmit=async e=>{
   e.preventDefault();
   const fields=pass.elements;
   if(fields.password.value!==fields.repeat.value)return say(pass,'Les deux mots de passe sont différents.');
   if(fields.password.value===fields.current.value)return say(pass,'Choisissez un nouveau mot de passe.');
   btn(pass).disabled=true;
   try{
    const {error}=await db.auth.updateUser({password:fields.password.value,current_password:fields.current.value});
    if(error)throw error;
    pass.reset();say(pass,'Mot de passe modifié.');
   }catch{say(pass,'Modification refusée. Vérifiez le mot de passe actuel ou utilisez le lien de réinitialisation.')}
   finally{btn(pass).disabled=false}
 };
 handle.onsubmit=async e=>{
   e.preventDefault();btn(handle).disabled=true;
   try{
    const {data,error}=await db.rpc('pl_options',{p_handle:el('handle').value.trim()});
    if(error)throw error;
    show(data,true);
   }catch(e){
    btn(handle).disabled=false;
    if(/wait_fourteen_days|wait_seven_days/.test(e.message)){
      say(handle,'Une modification est autorisée tous les 14 jours.');
      try{const r=await db.rpc('pl_options');if(r.data)show(r.data)}catch{}
    }else say(handle,/handle_taken|unique constraint/.test(e.message)?'Ce pseudo est déjà utilisé.':'Modification impossible. Vérifiez le pseudo puis réessayez.');
   }
 };
 alerts.onsubmit=async e=>{
   e.preventDefault();btn(alerts).disabled=true;
   try{
    const {error}=await db.rpc('pl_options',{p_radius:Number(el('alertRadius').value),p_onsite:el('siteAlert').checked,p_mail:el('mailAlert').checked});
    if(error)throw error;
    say(alerts,'Alertes enregistrées.');
   }catch{say(alerts,'Enregistrement impossible. Réessayez.')}
   finally{btn(alerts).disabled=false}
 };
 try{
  const {data,error}=await db.rpc('pl_options');if(error||!data)throw error;
  show(data);el('alertRadius').value=data.radius;el('siteAlert').checked=data.onsite;el('mailAlert').checked=data.mail;
  for(const c of alerts.elements)c.disabled=false;
 }catch{el('profileUsername').textContent='Indisponible';for(const f of [handle,alerts])say(f,'Paramètres indisponibles. Rechargez la page.')}
};
window.plMemberBadge=async(db,id)=>{
 const box=document.getElementById('memberBadgeBox');
 try{
  const {data,error}=await db.rpc('pl_badges',{p_ids:[id]});
  const flag=data?.[id];
  if(error||!['pro','verified','eligible','request','waiting'].includes(flag))return;
  box.hidden=false;
  const title=box.querySelector('h3'),note=box.querySelector('p'),buy=box.querySelector('button');
    if(flag==='pro'){title.textContent='◆ Professionnel';note.textContent='Le badge Pro est inclus dans votre compte et apparaît sur vos annonces.';return}
    title.textContent='Particulier vérifié';
    if(flag==='verified'){title.textContent='✓ Particulier vérifié';note.textContent='Votre badge est actif. Une modification de votre identité ou de votre e-mail nécessite un nouveau contrôle, sans nouvel achat.';return}
    buy.hidden=false;
    const message=box.querySelector('output');
    if(flag==='request'||flag==='waiting'){
      const waiting=flag==='waiting';
      note.textContent=waiting?'Demande enregistrée. Pour convenir d’un rendez-vous, contactez Place Local. Présentez votre pièce originale en personne. N’envoyez aucun document.':'Contrôle en personne, sur rendez-vous avec Place Local. Votre nom et votre prénom doivent correspondre à ceux du compte. Aucun document à envoyer. Le badge coûte 1,99 € en une fois après validation.';
      buy.textContent=waiting?'Annuler ma demande':'Demander le contrôle gratuit';
      if(waiting){
        const link=document.createElement('a');link.textContent='Contacter Place Local';link.href='mailto:placelocal@proton.me?subject=Rendez-vous%20de%20v%C3%A9rification';note.append(' ',link);
      }
      buy.onclick=async()=>{
        buy.disabled=true;
        try{
          const r=await db.rpc('pl_request_check',{p_request:!waiting});
          if(!r.data||r.error)throw Error();
          message.textContent='';await window.plMemberBadge(db,id);
        }catch{message.textContent='Demande non enregistrée. Vérifiez le compte et réessayez.'}
        finally{buy.disabled=false}
      };
      return;
    }
    note.textContent='Contrôle effectué. Affichez votre badge pour 1,99 € en une fois, sans abonnement.';
    buy.textContent='Activer le badge · 1,99 €';
  if(new URLSearchParams(location.search).get('badge')==='succes'){
    note.textContent='Confirmation en cours. Rechargez la page dans un instant.';return;
  }
  buy.hidden=false;
  buy.onclick=async()=>{
    buy.disabled=true;
    try{
      const {data,error}=await db.functions.invoke('create-checkout-session',{body:{payment_type:'member_badge'}});
      if(error||!data?.url||new URL(data.url).origin!=='https://checkout.stripe.com')throw Error();
      location.assign(data.url);
    }catch{box.querySelector('output').textContent='Paiement indisponible ou en cours de validation. Actualisez le compte avant de réessayer.';buy.disabled=false}
  };
 }catch{}
};
