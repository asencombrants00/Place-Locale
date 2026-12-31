(() => {
  const $ = (selector) => document.querySelector(selector);
  const status = (selector, message, type='') => { const el=$(selector); if(el){el.textContent=message;el.className='admin-status '+type;} };
  const safe = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let client, factorId, mode='challenge';

  function friendlyAuthError(error){
    const message=String(error?.message||'');
    if(/over_email_send_rate_limit|email rate limit exceeded/i.test(message))return 'Supabase a temporairement bloqué les e-mails de connexion après trop d’envois. Ce n’est pas lié à votre iPhone : Place Local doit d’abord être relié à un service d’envoi d’e-mails dédié. Réessayez quand cet envoi sera configuré.';
    return message||'Une erreur est survenue.';
  }

  function showMfa(title, instructions, qr='', secret=''){
    $('#adminLoginCard').hidden=true;$('#adminMfaCard').hidden=false;
    $('#mfaTitle').textContent=title;$('#mfaInstructions').textContent=instructions;
    $('#mfaQr').hidden=!qr;if(qr)$('#mfaQr').src=qr;
    $('#mfaSecret').hidden=!secret;$('#mfaSecret').textContent=secret?'If the QR code cannot be scanned, enter this secret: '+secret:'';
    $('#adminPasswordSetupForm').hidden=true;
    $('#adminEmailChallengeMessage').hidden=mode!=='email';
    $('#adminMfaForm').hidden=mode==='email';
    $('#adminEmailFallbackButton').hidden=mode!=='totp';
  }
  function showPasswordSetup(){
    mode='bootstrap';
    $('#adminLoginCard').hidden=true;$('#adminMfaCard').hidden=false;
    $('#mfaTitle').textContent='Créer votre mot de passe propriétaire';
    $('#mfaInstructions').textContent='Votre adresse e-mail est confirmée. Choisissez maintenant un mot de passe d’au moins 12 caractères ; les connexions suivantes demanderont aussi un lien de confirmation par e-mail.';
    $('#mfaQr').hidden=true;$('#mfaSecret').hidden=true;
    $('#adminEmailChallengeMessage').hidden=true;
    $('#adminMfaForm').hidden=true;
    $('#adminPasswordSetupForm').hidden=false;
  }
  async function currentAuthMethods(){
    const {data:{session}}=await client.auth.getSession();
    if(!session?.access_token)return [];
    try{
      const payload=JSON.parse(atob(session.access_token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')));
      return Array.isArray(payload.amr)?payload.amr.map(x=>typeof x==='string'?x:(x.method||'')):[];
    }catch(_){return [];}
  }
  let page=0,query='',activeMember,request=0,detailRequest=0;
  const dialog=$('#memberCard');
  const banText=m=>!m.banned?'Actif':new Date(m.banned).getFullYear()>2150?'Banni définitivement':'Suspendu jusqu’au '+new Date(m.banned).toLocaleString('fr-FR',{timeZone:'Europe/Paris'})+' (Paris)';
  let testerMailActive=false, testerMailBusy=false;
  async function testerMailStatus(enable=null){
    if(testerMailBusy)return;
    const note=$('#testerMailSummary'),button=$('#testerMailToggle');
    if(!note||!button)return;
    testerMailBusy=true;button.disabled=true;
    try{
      const r=await client.rpc('pl_admin_tester_mail',{p_enable:enable});
      if(r.error||!r.data)throw Error();
      const d=r.data;testerMailActive=d.enabled===true;
      note.textContent=(testerMailActive?'E-mails activés':'Envoi suspendu : valide le modèle reçu par e-mail avant de l’activer')+' · '+d.pending+' en attente · '+d.sent+' envoyé(s) · '+d.skipped+' ignoré(s) · '+d.review+' à vérifier.';
      if(d.last_result&&d.last_result!=='approved'&&d.last_result!=='sent'&&d.last_result!=='paused')note.textContent+=' Dernier état : '+d.last_result+'.';
      button.textContent=testerMailActive?'Suspendre les e-mails':'Valider le modèle et activer les e-mails';
      button.disabled=false;
    }catch{note.textContent='Statut indisponible. Actualisez.'}
    finally{testerMailBusy=false}
  }
  $('#testerMailToggle')?.addEventListener('click',()=>{
    const active=!testerMailActive;
    if(!confirm(active?'As-tu lu et validé l’e-mail de prévisualisation ? Autoriser les e-mails de récompense testeur, déjà attribués et futurs, pour les membres éligibles ?':'Suspendre les futurs e-mails de récompense testeur ?'))return;
    testerMailStatus(active);
  });
  $('#testerMailRefresh')?.addEventListener('click',()=>testerMailStatus());
  const mailState=$('#mailState');
  const mailDate=value=>new Date(value).toLocaleDateString('fr-FR',{timeZone:'Europe/Paris'});
  let lastDirectory='',memberRefresh=0;
  async function directory(quiet=false){
    const seq=++request;
    const {data,error}=await client.rpc('pl_admin_registration_list',{q:query,page_no:page,mail_state:mailState.value});
    if(seq!==request)return;
    const rows=data?.members||[],total=data?.total||0;
    if(!error&&page&&!rows.length){page=Math.max(0,Math.ceil(total/20)-1);return directory()}
    const html=rows.map(m=>{
      const label=m.verified_at?'E-mail confirmé le '+mailDate(m.verified_at):'E-mail en attente';
      const note=m.missing?'Profil manquant':m.mismatch?'Statut du profil différent':'';
      return '<button type="button" class="member-row" data-member="'+safe(m.id)+'"><b>'+safe(m.name)+'</b><span>'+safe(m.email)+'</span><small><strong class="'+(m.verified_at?'mail-ok':'mail-pending')+'">'+safe(label)+'</strong>'+safe(note)+'<span>Inscription le '+safe(mailDate(m.created_at))+' · '+safe(banText(m))+' ›</span></small></button>';
    }).join('');
    if(html!==lastDirectory||!quiet){$('#memberRows').innerHTML=html;lastDirectory=html}
    $('#memberResultCount').textContent=error?'':total+' compte'+(total===1?'':'s')+(total>20?' · '+(page*20+1)+' à '+(page*20+rows.length):'');
    $('#directoryStatus').textContent=error?'Liste indisponible. Vérifiez votre session admin.':rows.length?'':'Aucun compte pour ces critères.';
    $('#previousPage').disabled=!page;
    $('#pageNo').textContent=(page+1)+' / '+Math.max(1,Math.ceil(total/20));
    $('#nextPage').disabled=(page+1)*20>=total;
    if(!quiet&&!query&&page===0)testerMailStatus();
  }
  $('#memberSearch').onsubmit=e=>{e.preventDefault();query=e.target.querySelector('input').value.trim();page=0;directory()};
  mailState.onchange=()=>$('#memberSearch').requestSubmit();
  $('#resetMembers').onclick=()=>{$('#memberSearch').reset();$('#memberSearch').requestSubmit()};
  window.addEventListener('hashchange',()=>{if(['#members','#directory'].includes(location.hash)&&!$('#adminDashboard').hidden)directory(true)});
  $('#previousPage').onclick=()=>{if(page>0){page--;directory()}};
  $('#nextPage').onclick=()=>{page++;directory()};
  $('#closeMember').onclick=()=>dialog.close();
  dialog.onclose=()=>{detailRequest++;activeMember=null;$('#editMember').reset();$('#memberAds').replaceChildren();};
  async function detail(target,msg=''){
    const seq=++detailRequest;
    activeMember=null;
    $('#memberSupport').replaceChildren();$('#testerReward').replaceChildren();$('#manageMember').hidden=true;
    $('#profileTitle').textContent='Chargement…';
    $('#profileInfo').textContent='';
    $('#memberAds').replaceChildren();
    $('#editStatus').textContent='';
    if(!dialog.open)dialog.showModal();
    const {data,error}=await client.rpc('pl_members',{target});
    if(seq!==detailRequest||!dialog.open)return;
    const m=data?.members?.[0];
    if(error||!m){$('#profileTitle').textContent='Profil indisponible';return}
    activeMember=m;support(m);testerReward(m);
    $('#profileTitle').textContent=m.name;
    $('#profileInfo').textContent=[m.email,m.locked?'Profil protégé':m.account_type,banText(m)].join(' · ');
    const labels={sold:'Vendue',published:'Publiée',pending:'En attente',rejected:'Refusée',draft:'Brouillon'};
    $('#memberAds').innerHTML=data.listings.map(a=>{
      const text=safe(a.title)+' · '+safe(a.price)+' € · '+safe(a.city)+' · '+safe(labels[a.status]||a.status);
      return a.status==='published'?'<a target="_blank" rel="noopener" href="annonce.html?id='+encodeURIComponent(a.id)+'">'+text+' ↗</a>':'<div>'+text+'</div>';
    }).join('')||'Aucune annonce.';
    $('#manageMember').hidden=m.locked;
    $('#release').hidden=!m.banned;
    for(const input of $('#editMember').querySelectorAll('input'))input.value=m[input.name]||'';
    $('#editStatus').textContent=msg;
  }
  document.addEventListener('click',e=>{const b=e.target.closest('[data-member]');if(b)detail(b.dataset.member)});
  async function testerReward(member){
    const area=$('#testerReward');
    area.replaceChildren();
    if(member.locked)return;
    const heading=document.createElement('h3');
    heading.textContent='Offre testeur · Place Local +';
    const note=document.createElement('p');
    note.textContent='Vérification des avantages…';
    area.append(heading,note);
    const current=()=>activeMember===member&&dialog.open;
    function render(info){
      if(!current())return;
      area.replaceChildren(heading,note);
      if(!info.eligible){note.textContent='Compte non éligible : le profil doit être validé et actif.';return}
      if(info.awarded){const labels={pending:'en attente',reserved:'en cours',sent:'envoyé',skipped:'non envoyé (préférences ou compte)',review:'à vérifier'};note.textContent='Offre testeur déjà attribuée · '+info.remaining+' boost(s) offert(s) restant(s). Notification créée. E-mail : '+(labels[info.mail_state]||'en attente')+'.';return}
      note.textContent='Badge membre Place Local + et 4 boosts offerts de 7 jours. Une seule attribution par membre. Aucun paiement.';
      if(info.remaining>0)note.textContent+=' Les '+info.remaining+' crédit(s) déjà acquis seront conservés.';
      const button=document.createElement('button');
      button.type='button';button.className='btn btn-primary';
      button.textContent='Attribuer l’offre testeur';
      area.append(button);
      button.onclick=async()=>{
        if(!current()||!confirm('Attribuer définitivement le badge Place Local + et 4 boosts gratuits de 7 jours à ce membre ?'))return;
        button.disabled=true;note.textContent='Attribution en cours…';
        try{
          const r=await client.rpc('pl_admin_tester_reward',{p_member:member.id,p_grant:true});
          if(r.error||!r.data?.awarded)throw Error();
          render(r.data);testerMailStatus();
        }catch{
          if(current()){note.textContent='Attribution non confirmée. Rouvrez la fiche pour vérifier avant de réessayer.';button.disabled=true}
        }
      };
    }
    try{
      const r=await client.rpc('pl_admin_tester_reward',{p_member:member.id,p_grant:false});
      if(r.error||!r.data)throw Error();
      render(r.data);
    }catch{if(current())note.textContent='Avantages indisponibles. Actualisez la fiche.'}
  }
  async function support(member){
    const area=$('#memberSupport');
    area.replaceChildren();
    if(member.locked)return;
    const check=async()=>{
      const {data,error}=await client.rpc('pl_admin_support',{p_member:member.id});
      if(error||!data||data.address!==member.email)throw Error();
      return data;
    };
    try{
      const info=await check();
      if(activeMember!==member||!dialog.open)return;
      const p=document.createElement('p');
      p.textContent=[info.confirmed?'E-mail confirmé':'E-mail non confirmé',info.blocked?'Accès suspendu':'Accès actif',!info.profile?'Profil manquant':info.approved?'Profil approuvé':'Profil non approuvé',info.paywall?'Activation pro attendue':''].filter(Boolean).join(' · ');
      area.append(p);
      const stop=document.createElement('button');
      stop.type='button';stop.className='btn btn-outline';stop.textContent='STOP · Arrêter les rappels et alertes e-mail';
      stop.onclick=async()=>{
        if(!confirm('Une demande STOP a été reçue de '+member.email+' ? Désactiver les rappels et alertes e-mail de ce compte ?'))return;
        stop.disabled=true;
        try{
          const r=await client.rpc('pl_admin_stop_mail',{p_member:member.id,p_expected_email:member.email});
          if(!r.data||r.error)throw Error();
          stop.textContent='Rappels et alertes e-mail désactivés';
        }catch{stop.textContent='Échec · Vérifier le compte et réessayer';stop.disabled=false}
      };
      area.append(stop);
      if(info.blocked)return;
      const b=document.createElement('button');
      b.className='btn btn-outline';b.type='button';
      b.textContent=info.confirmed?'Envoyer un lien de réinitialisation':'Renvoyer le lien de confirmation';
      area.append(b);
      b.onclick=async()=>{
        if(!confirm(b.textContent+' à '+member.email+' ? À utiliser uniquement à la demande du membre.'))return;
        b.disabled=true;
        const result=document.createElement('p');result.setAttribute('role','status');area.append(result);
        try{
          const now=await check();
          if(activeMember!==member||!dialog.open||now.blocked||now.confirmed!==info.confirmed)throw Error();
          const response=info.confirmed?
            await client.auth.resetPasswordForEmail(now.address,{redirectTo:'https://www.place-local.fr/connexion.html?reset=1'}):
            await client.auth.resend({type:'signup',email:now.address,options:{emailRedirectTo:'https://www.place-local.fr/mon-compte.html'}});
          if(response.error)throw response.error;
          result.textContent='Demande transmise. La réception reste à vérifier avec le membre.';
        }catch(e){result.textContent=e.status===429?'Limite atteinte. Réessayez plus tard.':'Envoi non confirmé. Vérifiez la session et le compte.'}
      };
    }catch{if(activeMember===member)area.textContent='Diagnostic du compte indisponible.'}
  }
  async function identityQueue(){
    const node=$('#idChecks');
    node.textContent='Chargement…';
    try{
      const {data,error}=await client.rpc('pl_admin_checks');
      if(error||!Array.isArray(data))throw Error();
      node.textContent=data.length?'':'Aucune demande.';
      for(const row of data){
        const div=document.createElement('div');div.className='member-tools';
        const show=document.createElement('button');show.className='btn btn-outline';show.dataset.member=row.id;
        show.textContent=row.name+(row.checked?' · Contrôlé':' · À vérifier');div.append(show);
        for(const allow of (row.checked?[false]:[true,false])){
          const btn=document.createElement('button');btn.className='btn '+(allow?'btn-primary':'btn-outline');
          btn.textContent=allow?'Valider après contrôle':row.checked?'Retirer la validation':'Refuser';
          btn.onclick=async()=>{
            if(!confirm(allow?'Je confirme avoir rencontré cette personne, comparé son visage à la photo de sa pièce originale et vérifié la concordance du nom et du prénom du compte '+row.name+'. Aucune copie conservée. Valider ?':btn.textContent+' pour '+row.name+' ?'))return;
            btn.disabled=true;
            try{
              const r=await client.rpc('pl_review_identity',{p_member:row.id,p_request:row.request,p_approved:allow});
              if(r.error||!r.data)throw Error();
              await identityQueue();
            }catch{btn.disabled=false;status('#checksStatus','Modification refusée ou demande expirée. Actualisez la liste.')}
          };
          div.append(btn);
        }
        node.append(div);
      }
    }catch{node.textContent='Demandes indisponibles.'}
  }
  $('#reloadChecks').onclick=identityQueue;
  let pendingMember=false;
  async function change(action,seconds){
    const m=activeMember;
    if(!m||m.locked||pendingMember)return;
    const title={temporary:'Suspendre pendant '+(seconds/60)+' minutes',permanent:'Bannir définitivement',release:'Réactiver'}[action];
    if(action==='temporary'&&seconds>315360000){$('#editStatus').textContent='Durée maximale de 3 650 jours.';return}
    if(title&&!confirm(title+' le compte de '+m.name+' ('+m.email+') ?'))return;
    pendingMember=true;
    $('#editStatus').textContent='Enregistrement…';
    try{
      const {error}=action==='edit'?await client.rpc('pl_edit_member',{target:m.id,fields:Object.fromEntries(new FormData($('#editMember')))}):await client.functions.invoke('member-ban',{body:{action,target:m.id,seconds}});
      if(error)throw error;
      directory();
      if(activeMember===m)await detail(m.id,'Modification enregistrée.');
    }catch{if(activeMember===m)$('#editStatus').textContent='Modification impossible. Vérifiez les champs et votre session admin.'}
    finally{pendingMember=false}
  }
  $('#editMember').onsubmit=e=>{e.preventDefault();change('edit')};
  $('#banForm').onsubmit=e=>{e.preventDefault();change('temporary',Number($('#banForm input').value)*Number($('#banForm select').value))};
  $('#permanent').onclick=()=>change('permanent');
  const deleteMember = $('#deleteMember');
  if (deleteMember) deleteMember.onclick = async () => {
    const m = activeMember;
    if (!m || m.locked || pendingMember || !m.email) return;
    const warning = 'Suppression définitive de ' + m.name + ' (' + m.email + ').\nLe compte, ses annonces, favoris, conversations et les données associées, y compris les paiements liés au profil, seront supprimés. Cette action est irréversible.\n\nRecopiez son adresse e-mail pour confirmer.';
    const answer = prompt(warning);
    if (answer === null) return;
    if (answer.trim() !== m.email) {
      $('#editStatus').textContent = 'Adresse différente. Suppression annulée.';
      return;
    }
    pendingMember = true;
    deleteMember.disabled = true;
    $('#editStatus').textContent = 'Suppression en cours…';
    try {
      const {data,error} = await client.functions.invoke('member-delete',{body:{target:m.id,email:m.email}});
      if (error || !data?.ok) throw Error();
      if (activeMember === m) dialog.close();
      if (page && $('#memberRows').childElementCount === 1) page--;
      await directory();
      $('#directoryStatus').textContent = data.cleaned ? 'Profil supprimé.' : 'Profil supprimé. Nettoyage des photos à vérifier.';
    } catch {
      if (activeMember === m) $('#editStatus').textContent = 'Suppression non confirmée. Actualisez l’annuaire et vérifiez votre session admin.';
    } finally {
      pendingMember = false;
      deleteMember.disabled = false;
    }
  };
  $('#release').onclick=()=>change('release');

  let guestRequest=0;
  async function loadGuests(){
    if($('#adminDashboard').hidden)return;
    const seq=++guestRequest;
    const {data,error}=await client.rpc('pl_admin_guest_profiles');
    if(seq!==guestRequest||$('#adminDashboard').hidden)return;
    const root=$('#guestList');
    root.replaceChildren();
    if(error||!data){
      $('#profileBreakdown').textContent='Profils indisponibles. Actualisez la page.';
      $('#guestNumber').textContent='';
      return;
    }
    const guests=data.guests;
    $('#profileBreakdown').textContent=data.profiles+' fiches profil, dont '+guests.length+' sans connexion. '+data.missing+' compte(s) sans fiche.';
    $('#guestNumber').textContent='('+guests.length+')';
    for(const g of guests){
      const f=document.createElement('form');
      f.className='member-tools';
      const identity=g.handle?'@'+g.handle:(g.name||'Profil sans pseudo');
      f.innerHTML='<div style="width:100%;overflow-wrap:anywhere"><b></b> <span></span></div><input maxlength="60" placeholder="Nom interne"><button type="submit" class="btn btn-outline">Enregistrer</button><small role="status"></small>';
      const input=f.querySelector('input'),btn=f.querySelector('button'),msg=f.querySelector('small');
      const render=()=>{f.querySelector('b').textContent=g.label?g.label+' · '+identity:identity};
      render();
      f.querySelector('span').textContent=(g.email||'Adresse non renseignée')+' · '+g.ads+' annonce(s)';
      input.setAttribute('aria-label','Nom interne de '+identity);
      input.value=g.label||'';
      input.oninput=()=>msg.textContent='';
      f.onsubmit=async e=>{
        e.preventDefault();
        if(btn.disabled)return;
        btn.disabled=input.disabled=true;
        const label=input.value.trim();
        try{
          const r=await client.rpc('pl_admin_guest_label',{target:g.id,new_label:label});
          if(r.error||!r.data)throw Error();
          input.value=g.label=label;
          render();msg.textContent='Enregistré dans la console.';
        }catch{msg.textContent='Modification non confirmée. Actualisez la page.'}
        finally{btn.disabled=input.disabled=false}
      };
      root.append(f);
    }
  }
  let watching=false;
  function watchSignups(){
    if(watching)return;
    watching=true;
    const total=$('#memberTotal'), verified=$('#memberVerified'), recent=$('#memberRecent'), info=$('#memberInfo');
    let pending=false,last='';
    function clear(){
      for(const k of ['visitors','views','online'])$('#'+k).textContent='—';last='';total.textContent='—';verified.textContent='';recent.replaceChildren();
    }
    async function refresh(){
      if(pending||document.hidden||$('#adminDashboard').hidden)return;
      pending=true;
      try{
        const {data,error}=await client.rpc('pl_admin_signups');
        if(error||!data)throw error;
        if(document.hidden)return;
        const key=JSON.stringify(data);
        const changed=last&&JSON.parse(last).confirmed!==data.confirmed;
        if(!$('#directory').classList.contains('admin-folded')&&(changed||!last||JSON.parse(last).total!==data.total||Date.now()-memberRefresh>30000)){
          memberRefresh=Date.now();directory(true);
        }
        if(key!==last){
          const rows=data.recent.map(member=>{
            const li=document.createElement('li'), name=document.createElement('button'), time=document.createElement('time');
            name.dataset.member=member.id;name.textContent=member.member_name;
            time.dateTime=member.created_at;
            time.textContent=new Date(member.created_at).toLocaleString('fr-FR',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Paris'})+(member.confirmed?' · E-mail confirmé':' · E-mail en attente');
            li.append(name,time);
            return li;
          });
          for(const k of ['visitors','views','online'])$('#'+k).textContent=data.traffic?.[k]??'—';
          total.textContent=data.total;
          verified.textContent=data.confirmed+' e-mails confirmés · '+(data.total-data.confirmed)+' en attente';
          recent.replaceChildren(...rows);
          last=key;
        }
        info.textContent='Actualisé à '+new Date().toLocaleTimeString('fr-FR')+' · Toutes les 5 secondes';
      }catch(error){
        clear();
        if(error?.code==='42501'){dialog.close();$('#memberRows').replaceChildren();location.reload();return}
        info.textContent=error?.code==='42501'?'Vérification administrateur requise.':'Données indisponibles. Nouvelle tentative automatique.';
      }finally{pending=false;}
    }
    document.addEventListener('visibilitychange',()=>document.hidden?clear():refresh());
    window.addEventListener('focus',refresh);
    window.addEventListener('pagehide',()=>{clear();guestRequest++;$('#guestList').replaceChildren()});
    window.addEventListener('pageshow',e=>{if(e.persisted)loadGuests()});
    window.addEventListener('pageshow',event=>{if(event.persisted)refresh();});
    setInterval(refresh,5000);
    refresh();
  }
  async function reviewPhotos(){
    const root=$('#profileModeration');
    if(!root)return;
    const queue=root.querySelector('div');
    queue.textContent='Chargement…';
    const [photos,covers]=await Promise.all([client.rpc('pl_photo_queue'),client.rpc('pl_cover_queue')])
    const error=photos.error
    const data=[...(covers.data||[]).map(row=>({...row,cover:true})),...(photos.data||[])]
    if(error){queue.textContent='Photos indisponibles. Vérifiez votre session administrateur.';return}
    queue.textContent=data?.length?'':'Aucune photo à examiner.';
    if(covers.error)queue.append(' Chargement des couvertures impossible.')
    for(const row of data||[]){
      const card=document.createElement('article');
      card.className='admin-row';
      card.innerHTML='<div style="width:130px;height:130px;border-radius:20px;overflow:hidden"><img width="130" height="130" style="filter:blur(16px)" alt="Photo en attente"></div><p></p><button type="button" class="btn btn-outline">Afficher la photo</button> <button type="button" class="btn btn-primary" disabled>Accepter</button> <button type="button" class="btn btn-outline">Refuser</button>';
      const img=card.querySelector('img'), [see,yes,no]=card.querySelectorAll('button'),note=card.querySelector('p');
      if(row.cover){
        img.parentElement.style.cssText='width:min(100%,520px);border-radius:14px;overflow:hidden'
        img.alt='Couverture en attente'
        img.style.width='100%';img.style.height='auto'
      }
      note.textContent=(row.cover?'Couverture · ':'Photo de profil · ')+new Date(row.submitted).toLocaleString('fr-FR');
      img.src='data:image/jpeg;base64,'+row.jpeg;
      see.onclick=()=>{
        const reveal=img.style.filter!=='none';
        img.style.filter=reveal?'none':'blur(16px)';
        see.textContent=reveal?'Flouter':'Afficher la photo';
        yes.disabled=!reveal||!img.naturalWidth;
      };
      async function decide(accept){
        if(!accept&&!confirm('Refuser cette photo et la retirer de la file ?'))return;
        yes.disabled=no.disabled=see.disabled=true;
        img.style.filter='blur(16px)';
        const {error}=await client.rpc(row.cover?'pl_decide_cover':'pl_review_picture',{p_ticket:row.ticket,p_accept:accept});
        if(error){note.textContent='Décision non enregistrée. Actualisez la file.';return}
        await reviewPhotos();
      }
      yes.onclick=()=>decide(true);no.onclick=()=>decide(false);
      queue.append(card);
    }
  }
  $('#updatePhotos')?.addEventListener('click',reviewPhotos);
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden)$('#profileModeration div')?.replaceChildren();
    else if(client&&!$('#adminDashboard').hidden)reviewPhotos();
  });
  // Assistance and moderation use a separate queue from audience counters.
  let deskPage=0, deskDone=false, deskSeq=0, deskRows=null, deskMode='all';
  const stepOf=c=>c.kind==='aide'?c.reason.split(':')[0]:'mod';
  const foldDesk=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  async function loadDesk(){
    const seq=++deskSeq, rows=new Map();
    deskRows=null;
    $('#deskList').textContent='Chargement…';
    $('#deskCount').textContent='';
    $('#deskBack').disabled=$('#deskNext').disabled=true;
    $('#deskFilter').textContent=deskDone?'Voir les dossiers ouverts':'Voir les dossiers clos';
    try{
      for(let offset=0;;offset+=30){
        const {data,error}=await client.rpc('pl_help_list',{done:deskDone,skip_rows:offset});
        if(seq!==deskSeq)return;
        if(error||!Array.isArray(data))throw Error();
        const size=rows.size;
        for(const row of data.slice(0,30))rows.set(row.id,row);
        if(data.length<=30)break;
        if(rows.size===size)throw Error();
      }
      const reports=[...rows.values()];
      const ids=[...new Set(reports.filter(c=>c.member_id&&!Object.hasOwn(c,'handle')).map(c=>c.member_id))];
      const handles=new Map();
      async function resolveHandles(){
        while(ids.length&&seq===deskSeq){
          const id=ids.pop();
          try{
            const r=await client.rpc('pl_public_seller_profile',{p_user_id:id});
            if(!r.error&&typeof r.data?.username==='string')handles.set(id,r.data.username);
          }catch{}
        }
      }
      await Promise.all(Array.from({length:Math.min(4,ids.length)},resolveHandles));
      if(seq!==deskSeq)return;
      for(const row of reports)if(!Object.hasOwn(row,'handle'))row.handle=handles.get(row.member_id);
      deskRows=reports;
      renderDesk();
    }catch{if(seq===deskSeq)$('#deskList').textContent='Dossiers indisponibles. Vérifiez votre session.'}
  }
  function renderDesk(){
    if(!deskRows)return;
    const root=$('#deskList'), q=foldDesk($('#deskQuery').value.trim().replace(/^@/,''));
    const data=deskRows.filter(c=>(deskMode==='all'||(deskMode==='linked'?c.kind==='aide'&&c.member_id:stepOf(c)===deskMode))
      &&(!q||[c.handle,c.name,c.title,c.draft?.title].some(v=>foldDesk(v).includes(q))));
    deskPage=Math.max(0,Math.min(deskPage,Math.ceil(data.length/30)-1));
    const start=deskPage*30;
    $('#deskBack').disabled=!start;$('#deskNext').disabled=data.length<=start+30;
    $('#deskCount').textContent=(deskDone?'Dossiers clos':'Dossiers ouverts')+' · '+data.length+(data.length>30?' · Page '+(deskPage+1)+' sur '+Math.ceil(data.length/30):'');
    root.textContent=data.length?'':q?'Aucun résultat.':deskMode==='publish'?'Aucune tentative de dépôt transmise dans cette sélection.':'Aucun dossier dans cette sélection.';
    for(const c of data.slice(start,start+30)){
      const card=document.createElement('article');card.className='admin-row';
      card.style.cssText='display:block;overflow-wrap:anywhere;white-space:pre-wrap';
      root.append(card);
      function add(tag,txt,parent=card){const el=document.createElement(tag);el.textContent=txt;parent.append(el);return el}
      const step=stepOf(c);
      card.dataset.step=step;
      const title=({publish:'Dépôt en échec',upload:'Échec photo',script:'Page et scripts',messages:'Messagerie',profile:'Profil',payment:'Paiement',favorites:'Favoris',photos:'Photos',cities:'Communes',ads:'Publicité',session:'Session'})[step];
      add('h3',c.kind==='aide'?(typeof title==='string'?title:'Assistance'):(c.kind==='pseudo'?'Bot · Pseudo · ':'Bot · Annonce · ')+c.reason);
      if(c.kind==='aide')add('small','Diagnostic · '+c.reason);
      if(step==='upload')add('p','L’annonce peut déjà être publiée. Vérifiez avant de proposer un nouveau dépôt.');
      add('small',new Date(c.created).toLocaleString('fr-FR',{timeZone:'Europe/Paris'})+' · '+c.id.slice(0,8));
      if(c.member_id){
        const b=add('button','Compte · '+(c.handle?'@'+c.handle:(c.name?'Nom affiché · '+c.name:'Voir la fiche')));b.type='button';b.className='btn btn-outline';b.dataset.member=c.member_id;
      }else add('p','Aucun compte associé');
      if(c.claimed){
        const search=add('button','Chercher le pseudo déclaré (non vérifié) · '+c.claimed);
        search.type='button';search.className='btn btn-outline';
        search.onclick=()=>{mailState.value='all';$('#memberSearch input').value=c.claimed;$('#memberSearch').requestSubmit();$('#directory').scrollIntoView()};
      }
      if(c.message)add('p','Message du membre ou visiteur\n'+c.message);
      else if(c.kind==='aide')add('p','Diagnostic automatique sans message');
      if(c.kind==='aide'){
        const info=window.plDeskDiagnostic?.(c.reason);
        if(info)add('p',info.page+' · '+info.cause+' — '+info.action);
      }
      if(c.draft){
        const d=c.draft;
        add('h4','Tentative de dépôt · '+(d.title||'Sans titre'));
        add('p',[d.listing_kind==='wanted'?'Recherche':d.listing_kind==='sale'?'Vente':'',d.category,d.brand,d.state,d.city,d.price&&d.price+' €'].filter(Boolean).join(' · '));
        add('p',d.description||'Description vide');
        if(d.field)add('p','Champ à vérifier · '+(({brand:'Marque',phone:'Téléphone',price:'Prix',title:'Titre',description:'Description',city:'Ville',postalCode:'Code postal',category:'Catégorie',state:'État'})[d.field]||d.field));
      }
      if(!c.draft&&['publish','upload'].includes(step))add('p','Texte du dépôt non transmis.');
      if(c.listing_id){
        add('h4',c.title+' · '+c.status);
        add('p',[c.brand,c.description].filter(Boolean).join('\n'));
        if(c.status==='published'){
          const a=add('a','Voir l’annonce ↗');a.href='annonce.html?id='+encodeURIComponent(c.listing_id);a.target='_blank';a.rel='noopener';
        }
      }
      if(c.reply)add('p','Réponse envoyée · '+c.reply);
      const actions=add('div','');actions.className='admin-row-actions';
      const msg=add('p','');msg.setAttribute('role','status');
      function action(label,op,input){
        const b=add('button',label,actions);b.type='button';b.className='btn btn-outline';
        b.onclick=async()=>{
          const answer=input?.value.trim()||null;
          if(input&&!answer){msg.textContent='Saisissez une réponse.';return}
          if(op==='hold'&&!confirm('Mettre cette annonce en attente et la masquer au public ?'))return;
          if(op==='reply'&&!confirm('Envoyer cette notification au membre ?'))return;
          b.disabled=true;
          try{
            const r=await client.rpc('pl_help_act',{ticket:c.id,stamp:c.created,op,answer});
            if(r.error)throw r.error;
            if(op==='reply'){c.answered=true;c.reply=answer;msg.textContent='Notification envoyée.';input.disabled=true;return}
            await loadDesk();
          }catch{b.disabled=false;msg.textContent='Action non confirmée. Actualisez le dossier.'}
        };
      }
      if(!deskDone&&c.member_id&&c.kind==='aide'&&!c.answered){
        const area=add('textarea','',actions);area.maxLength=900;area.placeholder='Répondre par notification sur le site';area.setAttribute('aria-label',area.placeholder);area.style.cssText='width:100%;padding:10px';
        action('Envoyer la réponse','reply',area);
      }
      if(!deskDone&&c.kind==='annonce'&&c.status==='published')action('Mettre en attente','hold');
      action(deskDone?'Rouvrir':'Clore',deskDone?'reopen':'close');
    }
  }
  document.addEventListener('click',e=>{
    const button=e.target.closest('[data-desk-filter]');
    if(!button)return;
    deskMode=button.dataset.deskFilter;deskPage=0;
    for(const tab of document.querySelectorAll('#deskTabs button'))tab.setAttribute('aria-pressed',String(tab.dataset.deskFilter===deskMode));
    if(button.tagName==='A'){
      $('#deskQuery').value='';
      deskDone=false;loadDesk();
    }else renderDesk();
  });
  $('#deskQuery').oninput=()=>{deskPage=0;renderDesk()};
  $('#deskRefresh').onclick=()=>loadDesk();
  $('#deskBack').onclick=()=>{deskPage--;renderDesk()};
  $('#deskNext').onclick=()=>{deskPage++;renderDesk()};
  $('#deskFilter').onclick=()=>{deskDone=!deskDone;deskPage=0;loadDesk()};
  async function loadDashboard(){
    $('#adminLoginCard').hidden=true;$('#adminMfaCard').hidden=true;$('#adminDashboard').hidden=false;$('#adminLogout').hidden=false;
    const review=document.getElementById('privacyReview');
    if(review) client.rpc('pl_privacy_review').then(({data,error})=>{
      if(error||!data){review.textContent='Contrôle indisponible.';return}
      const last=data.last_run?new Date(data.last_run).toLocaleString('fr-FR'):'en attente';
      review.textContent='Nettoyage quotidien '+(data.enabled?'programmé':'désactivé')+'. Dernier succès '+last+'. Comptes sans connexion depuis deux ans à examiner · '+data.accounts+'. Conversations sans nouveau message depuis deux ans · '+data.threads+'.';
    }).catch(()=>{review.textContent='Contrôle indisponible.'});
    window.startJournal?.(client); window.directoryAdmin?.(client);
    loadDesk();watchSignups();directory();reviewPhotos();loadGuests();
    window.plGrowth?.(client);identityQueue();
    const [reports,listings,media]=await Promise.all([
      client.rpc('pl_admin_list_reports'),client.rpc('pl_admin_list_listings'),client.rpc('pl_admin_report_media')
    ]);
    if(reports.error){$('#adminReports').innerHTML='<p class="admin-empty">Impossible de charger les signalements.</p>';console.error(reports.error);}
    else {
      const byId=new Map((media.data||[]).map(row=>[row.report_id,row]));
      renderReports((reports.data||[]).map(row=>({...row,...byId.get(row.id)})));
      if(media.error)status('#adminActionStatus','Pièces jointes indisponibles. Actualisez la page.','error');
    }
    if(listings.error){$('#adminListings').innerHTML='<p class="admin-empty">Impossible de charger les annonces.</p>';console.error(listings.error);}
    else renderListings(listings.data||[]);
    await loadAppearanceEditor();
  }
  function renderReports(rows){
    const root=$('#adminReports');
    if(!rows.length){root.innerHTML='<p class="admin-empty">Aucun signalement.</p>';return;}
    root.innerHTML=rows.map(r=>'<article class="admin-row" data-report="'+safe(r.id)+'"><h3>'+safe(r.reason)+'</h3><p>'+safe(r.details||'Aucun détail fourni')+'</p>'+(r.listing_id?'<p>Annonce : '+safe(r.listing_title||'indisponible')+' · '+safe(r.listing_status||'inconnue')+'</p>':'')+'<p>Reçu le '+safe(new Date(r.created_at).toLocaleString('fr-FR'))+' · état '+safe(r.status)+'</p><div class="admin-row-actions">'+(r.reporter_id?'<button type="button" class="btn btn-outline" data-member="'+safe(r.reporter_id)+'">Auteur du signalement</button>':'')+(r.reported_user_id?'<button type="button" class="btn btn-outline" data-member="'+safe(r.reported_user_id)+'">Compte signalé</button>':'')+'<select aria-label="État du signalement"><option value="pending">À traiter</option><option value="reviewed">Examiné</option><option value="closed">Clos</option></select><button class="btn btn-outline" data-save-report="'+safe(r.id)+'">Enregistrer</button>'+(r.photo_count ? '<button type="button" class="btn btn-outline" data-photos="'+safe(r.id)+'">Voir les photos ('+safe(r.photo_count)+')</button>' : '')+(r.has_thread && r.status !== 'closed' ? '<button type="button" class="btn btn-outline" data-open-thread="'+safe(r.id)+'">Voir la conversation</button>' : '')+(r.listing_id && r.listing_status && r.listing_status!=='removed'?'<button class="btn btn-outline admin-danger" data-listing-remove="'+safe(r.listing_id)+'">Retirer l’annonce</button>':'')+'</div></article>').join('');
    rows.forEach(r=>{const card=root.querySelector('[data-report="'+CSS.escape(r.id)+'"]');if(card)card.querySelector('select').value=r.status;});
  }
  $('#adminReports').addEventListener('click',async event=>{
    const button=event.target.closest('[data-photos]');
    if(!button)return;
    const card=button.closest('article');
    const gallery=card.querySelector('.report-gallery');
    if(gallery){gallery.remove();button.textContent='Voir les photos';return;}
    button.disabled=true;
    try{
      const {data,error}=await client.rpc('pl_admin_photos',{p_report_id:button.dataset.photos});
      if(error||!data?.length)throw Error();
      const panel=document.createElement('div');
      panel.className='report-gallery';
      data.forEach((value,i)=>{
        const image=new Image();
        image.alt='Justificatif '+(i+1);
        image.src='data:image/jpeg;base64,'+value;
        panel.append(image);
      });
      card.append(panel);
      button.textContent='Masquer les photos';
    }catch{status('#adminActionStatus','Impossible de charger les photos. Vérifiez votre session.','error');}
    finally{button.disabled=false;}
  });
  function renderListings(rows){
    rows=rows.filter(row=>!['removed','deleted'].includes(row.status));
    const root=$('#adminListings');
    if(!rows.length){root.innerHTML='<p class="admin-empty">Aucune annonce.</p>';return;}
    root.innerHTML=rows.map(l=>'<article class="admin-row" data-listing="'+safe(l.id)+'"><h3>'+safe(l.title)+'</h3><p>'+safe(Number(l.price||0).toLocaleString('fr-FR',{style:'currency',currency:'EUR'}))+' · '+safe(l.city||'Lieu non renseigné')+' · '+safe(l.status)+'</p><div class="admin-row-actions"><select aria-label="Statut de l’annonce"><option value="pending">En attente</option><option value="published">Publiée</option><option value="rejected">Refusée</option><option value="sold">Vendue</option></select><button class="btn btn-outline" data-save-listing="'+safe(l.id)+'">Enregistrer</button><button type="button" class="btn btn-outline admin-danger" data-listing-remove="'+safe(l.id)+'">Supprimer</button></div></article>').join('');
    rows.forEach(l=>{const card=root.querySelector('[data-listing="'+CSS.escape(l.id)+'"]');if(card)card.querySelector('select').value=l.status;});
  }
  const threadDialog = $('#adminThread');
  const moreMessages = $('#adminThreadMore');
  let activeThread = null;

  async function readReportThread(reportId, before = null) {
    const thread = activeThread;
    if (!thread || thread.reportId !== reportId || thread.loading) return;
    thread.loading = true;
    moreMessages.disabled = true;
    $('#adminThreadStatus').textContent = 'Chargement des messages…';
    try {
      const {data, error} = await client.rpc('pl_admin_report_messages', {
        p_report_id:reportId, p_before_id:before
      });
      if (error) throw error;
      if (thread !== activeThread) return;
      if (data === null) {
        $('#adminThreadStatus').textContent = 'Aucun échange lié à ce signalement, ou le dossier est clos.';
        return;
      }
      const list = $('#adminThreadMessages');
      for (const row of data) {
        const item = document.createElement('li');
        const author = document.createElement('strong');
        const date = document.createElement('time');
        const message = document.createElement('p');
        author.textContent = row.author;
        date.dateTime = row.created_at;
        date.textContent = new Date(row.created_at).toLocaleString('fr-FR');
        message.textContent = row.message || 'Message sans texte';
        item.append(author, date, message);
        list.append(item);
      }
      thread.cursor = data.at(-1)?.id || null;
      $('#adminThreadStatus').textContent = list.children.length ? '' : 'Aucun message avant le signalement.';
      moreMessages.hidden = data.length < 50;
    } catch (error) {
      if (thread === activeThread) {
        $('#adminThreadStatus').textContent = 'Impossible de charger les messages. Vérifiez votre connexion administrateur.';
      }
    } finally {
      if (thread === activeThread) {
        thread.loading = false;
        moreMessages.disabled = false;
      }
    }
  }

  $('#adminReports').addEventListener('click', event => {
    const button = event.target.closest('[data-open-thread]');
    if (!button) return;
    activeThread = {reportId:button.dataset.openThread, cursor:null, loading:false};
    $('#adminThreadMessages').replaceChildren();
    moreMessages.hidden = true;
    threadDialog.showModal();
    readReportThread(activeThread.reportId);
  });
  moreMessages.addEventListener('click', () => {
    if (activeThread?.cursor) readReportThread(activeThread.reportId, activeThread.cursor);
  });
  threadDialog.addEventListener('close', () => {
    activeThread = null;
    $('#adminThreadMessages').replaceChildren();
  });

  const appearanceForm = $('#adminAppearanceForm');
  const appearanceKeys = ['headline','description','logo_url','image_url','accent','ink','background'];
  function luminance(color) {
    return [1,3,5].map(i => parseInt(color.slice(i,i+2),16) / 255)
      .map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4)
      .reduce((sum, value, i) => sum + value * [.2126,.7152,.0722][i], 0);
  }
  function previewAppearance() {
    const preview = $('.admin-preview');
    const {accent,ink,background} = appearanceForm.elements;
    preview.style.backgroundColor = background.value;
    preview.style.color = ink.value;
    preview.querySelector('strong').style.backgroundColor = accent.value;
    preview.querySelector('strong').style.color = luminance(accent.value) > .179 ? '#000000' : '#ffffff';
  }
  async function loadAppearanceEditor() {
    try {
      const {data, error} = await client.from('pl_site_appearance').select(appearanceKeys.join(',')).eq('id',1).single();
      if (error) throw error;
      for (const field of appearanceKeys) appearanceForm.elements[field].value = data[field];
      previewAppearance();
      appearanceForm.hidden = false;
      status('#adminAppearanceStatus','');
    } catch (error) {
      status('#adminAppearanceStatus','Impossible de charger les réglages du site.', 'error');
    }
  }
  appearanceForm.addEventListener('input', previewAppearance);
  appearanceForm.addEventListener('submit', async event => {
    event.preventDefault();
    const settings = Object.fromEntries(new FormData(appearanceForm));
    for (const field of ['logo_url','image_url']) {
      settings[field] = settings[field].trim();
      if (settings[field] && !/^https:\/\/[^\s]+$/i.test(settings[field])) {
        status('#adminAppearanceStatus','Les adresses des images doivent commencer par https://.', 'error');
        return;
      }
    }
    const colors = [luminance(settings.ink), luminance(settings.background)];
    if ((Math.max(...colors) + .05) / (Math.min(...colors) + .05) < 4.5) {
      status('#adminAppearanceStatus','Choisissez un texte et un fond plus contrastés.', 'error');
      return;
    }
    const button = appearanceForm.querySelector('button');
    button.disabled = true;
    status('#adminAppearanceStatus','Publication…');
    try {
      const {error} = await client.rpc('pl_admin_save_appearance', {p_settings:settings});
      if (error) throw error;
      status('#adminAppearanceStatus','Apparence publiée. Actualisez le site pour la voir.', 'success');
    } catch (error) {
      status('#adminAppearanceStatus','Publication impossible. Vérifiez les champs ou reconnectez-vous.', 'error');
    } finally {
      button.disabled = false;
    }
  });

  async function requestEmailSecondFactor(email){
    const {error:challengeError}=await client.rpc('pl_admin_begin_email_challenge');
    if(challengeError)throw challengeError;
    mode='email';
    const {error}=await client.auth.signInWithOtp({
      email,
      options:{shouldCreateUser:false,emailRedirectTo:location.origin+'/admin.html'}
    });
    if(error)throw error;
    showMfa('Confirmez cette connexion par e-mail','Un lien temporaire vient d’être envoyé à l’adresse propriétaire. Ouvrez-le sur ce navigateur pour terminer la double vérification. Il n’y a aucune application à installer.','');
  }
  async function requireAdminAndMfa(){
    const {data:{user},error}=await client.auth.getUser();
    if(error||!user){$('#adminLoginCard').hidden=false;return;}
    if((user.email||'').toLowerCase()!=='placelocal@proton.me'){status('#adminLoginStatus','Cette adresse n’est pas autorisée pour l’administration.','error');await client.auth.signOut();$('#adminLoginCard').hidden=false;return;}
    const {data:admin,error:adminError}=await client.from('admin_users').select('user_id').eq('user_id',user.id).maybeSingle();
    if(adminError){status('#adminLoginStatus','Impossible de vérifier l’accès propriétaire. Rechargez la page puis demandez un nouveau lien.','error');await client.auth.signOut();$('#adminLoginCard').hidden=false;return;}
    if(!admin){status('#adminLoginStatus','Cette adresse n’est pas encore autorisée pour l’administration.','error');await client.auth.signOut();$('#adminLoginCard').hidden=false;return;}

    const {data:aal,error:aalError}=await client.auth.mfa.getAuthenticatorAssuranceLevel();
    if(aalError)throw aalError;
    if((await client.rpc('is_admin')).data===true){await loadDashboard();return;}

    const {data:factors,error:factorsError}=await client.auth.mfa.listFactors();
    if(factorsError)throw factorsError;
    const verified=(factors.totp||[]).find(item=>item.status==='verified');
    if(verified){factorId=verified.id;mode='totp';showMfa('Vérification en deux étapes','Saisissez le code de votre application, ou choisissez la vérification par e-mail si vous ne pouvez pas l’utiliser.');return;}

    const methods=await currentAuthMethods();
    if(methods.some(method=>method==='otp'||method==='magiclink')){
      const {data:completed,error:completeError}=await client.rpc('pl_admin_complete_email_challenge');
      if(completeError)throw completeError;
      if(completed===true){await loadDashboard();return;}
      if(user.last_sign_in_at && Date.now()-Date.parse(user.last_sign_in_at)>600000){
        $('#adminLoginCard').hidden=false;
        status('#adminLoginStatus','Vérification expirée. Confirmez votre mot de passe pour accéder à la console.');
        return;
      }
      showPasswordSetup();
      return;
    }
    if(methods.includes('password')){
      await requestEmailSecondFactor(user.email);
      return;
    }
    showPasswordSetup();
  }
  $('#adminMagicLinkForm').addEventListener('submit',async e=>{
    e.preventDefault();const button=e.currentTarget.querySelector('button');button.disabled=true;status('#adminLoginStatus','Envoi du lien sécurisé…');
    try{await window.placeLocaleReady;client=window.placeLocaleClient;if(!client)throw new Error('Service indisponible.');const {error}=await client.auth.signInWithOtp({email:'placelocal@proton.me',options:{shouldCreateUser:false,emailRedirectTo:location.origin+'/admin.html'}});if(error)throw error;status('#adminLoginStatus','Si la messagerie est accessible, un lien de connexion vient d’être envoyé à l’adresse propriétaire. Ouvrez-le pour continuer.','success');}
    catch(error){status('#adminLoginStatus',friendlyAuthError(error),'error');}
    finally{button.disabled=false;}
  });
  $('#adminLoginForm').addEventListener('submit',async e=>{
    e.preventDefault();const form=e.currentTarget,button=form.querySelector('button');button.disabled=true;status('#adminLoginStatus','Connexion…');
    try{await window.placeLocaleReady;client=window.placeLocaleClient;const {error}=await client.auth.signInWithPassword({email:form.elements.email.value.trim(),password:form.elements.password.value});if(error)throw error;await requireAdminAndMfa();}
    catch(error){status('#adminLoginStatus',friendlyAuthError(error),'error');}
    finally{button.disabled=false;}
  });
  $('#adminEmailFallbackButton')?.addEventListener('click',async e=>{
    const button=e.currentTarget;button.disabled=true;status('#adminMfaStatus','Envoi du lien sécurisé…');
    try{const {data:{user},error}=await client.auth.getUser();if(error||!user?.email)throw error||new Error('Adresse propriétaire introuvable.');await requestEmailSecondFactor(user.email);}
    catch(error){status('#adminMfaStatus',friendlyAuthError(error),'error');button.disabled=false;}
  });
  $('#adminMfaForm').addEventListener('submit',async e=>{
    e.preventDefault();const code=e.currentTarget.elements.code.value.trim();const button=e.currentTarget.querySelector('button');button.disabled=true;status('#adminMfaStatus','Vérification…');
    try{const {error}=await client.auth.mfa.challengeAndVerify({factorId,code});if(error)throw error;const {data:aal}=await client.auth.mfa.getAuthenticatorAssuranceLevel();if(aal.currentLevel!=='aal2')throw new Error('La seconde étape n’a pas été validée.');await loadDashboard();}
    catch(error){status('#adminMfaStatus',friendlyAuthError(error),'error');}
    finally{button.disabled=false;e.currentTarget.reset();}
  });
  $('#adminPasswordForm')?.addEventListener('submit',async e=>{
    e.preventDefault();const form=e.currentTarget,button=form.querySelector('button');button.disabled=true;
    try{const password=form.elements.password.value;if(password.length<12)throw new Error('Choisissez au moins 12 caractères.');const {error}=await client.auth.updateUser({password});if(error)throw error;status('#adminActionStatus','Mot de passe mis à jour.','success');form.reset();}
    catch(error){status('#adminActionStatus',error.message||'Modification impossible.','error');}
    finally{button.disabled=false;}
  });
  $('#adminPasswordSetupForm')?.addEventListener('submit',async e=>{
    e.preventDefault();const form=e.currentTarget,button=form.querySelector('button');button.disabled=true;
    try{
      const password=form.elements.password.value;
      if(password.length<12)throw new Error('Choisissez au moins 12 caractères.');
      const {error}=await client.auth.updateUser({password});
      if(error)throw error;
      await client.auth.signOut();
      $('#adminMfaCard').hidden=true;$('#adminLoginCard').hidden=false;form.reset();
      status('#adminLoginStatus','Mot de passe enregistré. Connectez-vous avec celui-ci ; un lien de confirmation sera demandé ensuite.','success');
    }catch(error){status('#adminMfaStatus',error.message||'Impossible d’enregistrer le mot de passe.','error');}
    finally{button.disabled=false;}
  });
    $('#adminLogout').addEventListener('click',e=>{if(!confirm('Êtes-vous sûr de vouloir vous déconnecter ?')){e.preventDefault();e.stopImmediatePropagation()}},true);
    $('#adminLogout').addEventListener('click',async()=>{if(client)await client.auth.signOut();location.reload();});
  document.addEventListener('click',async e=>{
    const reportButton=e.target.closest('[data-save-report]'),listingButton=e.target.closest('[data-save-listing]'),removeButton=e.target.closest('[data-listing-remove]');
    try{
      if(reportButton){const card=reportButton.closest('.admin-row');const {error}=await client.rpc('pl_admin_set_report_status',{p_report_id:reportButton.dataset.saveReport,p_status:card.querySelector('select').value});if(error)throw error;status('#adminActionStatus','Signalement mis à jour.','success');}
      if(listingButton){const card=listingButton.closest('.admin-row');const {error}=await client.rpc('pl_admin_set_listing_status',{p_listing_id:listingButton.dataset.saveListing,p_status:card.querySelector('select').value});if(error)throw error;status('#adminActionStatus','Annonce mise à jour.','success');}
      if(removeButton){if(!confirm('Supprimer cette annonce du site et de la liste des annonces récentes ?'))return;const {error}=await client.rpc('pl_admin_set_listing_status',{p_listing_id:removeButton.dataset.listingRemove,p_status:'removed'});if(error)throw error;const id=removeButton.dataset.listingRemove;
        document.querySelectorAll('[data-listing-remove]').forEach(b=>{if(b.dataset.listingRemove===id)b.remove();});
        const list=$('#adminListings');
        list.querySelector('[data-listing="'+CSS.escape(id)+'"]')?.remove();
        if(!list.querySelector('[data-listing]'))renderListings([]);
        status('#adminActionStatus','Annonce retirée.','success');}
    }catch(error){status('#adminActionStatus',error.message||'Action impossible.','error');}
  });
  (async()=>{try{await window.placeLocaleReady;client=window.placeLocaleClient;if(!client)throw new Error('Service indisponible.');const {data:{session}}=await client.auth.getSession();if(session)await requireAdminAndMfa();}catch(error){status('#adminLoginStatus',error.message||'Initialisation impossible.','error');}})();
})();
