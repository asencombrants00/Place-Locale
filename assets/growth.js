(() => {
  const num=n=>n==null?'—':Number(n).toLocaleString('fr-FR',{maximumFractionDigits:1});
  const pct=(n,total)=>total?num(n*100/total)+' %':'—';
  const date=d=>d.slice(8,10)+'/'+d.slice(5,7);
  const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const labels={google:'Google',facebook:'Facebook',bing:'Bing',tiktok:'TikTok',linkedin:'LinkedIn',instagram:'Instagram',other:'Autres sites et campagnes',qr:'QR code balisé',email:'E-mail identifié',internal:'Page interne',search:'Autres moteurs',direct:'Direct ou provenance masquée',unknown:'Non renseigné',mobile:'Mobile',desktop:'Ordinateur',tablet:'Tablette'};
  const measures={visitors:'Visiteurs par jour',views:'Pages vues',engaged:'Au moins deux pages',members:'Inscriptions',confirmed:'Comptes confirmés',sales:'Ventes publiées',wanted:'Recherches publiées'};
  const sum=(arr,key)=>arr.reduce((s,x)=>s+Number(x[key]||0),0);
  const card=(name,n,detail)=>'<div class="g-box"><b>'+name+'</b><strong>'+n+'</strong><small>'+detail+'</small></div>';
  function distribution(title,segments,dimension,total){
    const counts=Object.create(null);
    for(const s of segments.filter(s=>s.dimension===dimension))counts[s.label]=(counts[s.label]||0)+s.n;
    const missing=total-Object.values(counts).reduce((a,b)=>a+b,0);
    if(missing>0)counts.unknown=(counts.unknown||0)+missing;
    const maxCount=Math.max(1,total,...Object.values(counts));
    const rows=Object.entries(counts).sort((a,b)=>b[1]-a[1]).map(([k,n])=>
      '<div class="g-break"><div class="g-between"><span>'+esc(['host','link'].includes(dimension)?k:labels[k]||labels.unknown)+'</span><b>'+num(n)+(total?' · '+pct(n,total):'')+'</b></div><div class="g-meter"><i style="width:'+(n/maxCount*100)+'%"></i></div></div>');
    return '<div class="g-box g-'+dimension+'"><h3>'+title+'</h3>'+(rows.join('')||'<small>Aucune visite mesurée.</small>')+'</div>';
  }
  function conversion(label,n,base){
    return '<div class="g-box"><h3>'+label+'</h3><div class="g-focus">'+pct(n,base)+'</div><small>'+(base?num(n)+' sur '+num(base)+' visiteurs journaliers avec mesure détaillée':'En attente de visites avec la nouvelle mesure')+'</small></div>';
  }
  window.plGrowth=client=>{
    const $=id=>document.getElementById(id);
    const root=$('growData'),status=$('growStatus'),csv=$('growCsv'),refresh=$('growRefresh');
    if(!root||root.dataset.ready)return;
    window.plPilotage?.(client,root);
    root.dataset.ready='true';
    const funnelBox=document.createElement('details');funnelBox.className='g-box';
    funnelBox.innerHTML='<summary>Parcours et conversions</summary><select aria-label="Période de conversion"><option value="1">24 heures</option><option value="7" selected>7 jours</option><option value="30">30 jours</option><option value="365">12 mois</option></select><div aria-live="polite"></div>';
    root.before(funnelBox);
    window.plSeoAdmin?.(root,client);
    const reportView=async()=>{
      const out=funnelBox.querySelector('div'),days=Number(funnelBox.querySelector('select').value);out.textContent='Chargement…';
      const {data,error}=await client.rpc('pl_funnel',{p_days:days});
      if(error||!data){out.textContent='Statistiques indisponibles.';return}
      const count=k=>Number(data.find(r=>r.kind===k)?.n||0);
      const names={visits:'Visiteurs cumulés',search:'Recherches',empty:'Sans résultat',favorite:'Clics favoris',contact:'Clics contact',start:'Inscriptions commencées',abandoned:'Sans fin après 30 min',done:'Formulaires terminés',registered:'Comptes créés',alerts:'Alertes créées ou modifiées encore enregistrées',first:'Première annonce encore en ligne',return:'Visiteurs connectés avec un compte antérieur'};
      out.innerHTML='<p>Visiteurs et actions comptés une fois par navigateur et par jour. Pour 24 h, les visites, sources et annonces vues couvrent la journée en cours. Les abandons sont estimés. Les nouveaux indicateurs commencent à leur activation.</p>'+Object.entries(names).map(([k,v])=>'<p>'+v+' <b>'+count(k)+'</b></p>').join('')+'<p>Formulaires terminés / commencés · '+pct(count('done'),count('start'))+'</p><p>Comptes / visiteurs cumulés · '+(days===1?'périodes différentes':pct(count('registered'),count('visits')))+'</p>'+Object.entries({source:'Provenance',town:'Communes',device:'Appareils',listing:'Annonces consultées'}).map(([k,v])=>'<h4>'+v+'</h4>'+data.filter(r=>r.kind===k).map(r=>'<p>'+esc(r.label)+' · '+num(r.n)+'</p>').join('')).join('');
    };
    funnelBox.ontoggle=()=>{if(funnelBox.open)reportView()};funnelBox.querySelector('select').onchange=reportView;
    $('originForm').onsubmit=async e=>{
      e.preventDefault();
      const f=e.currentTarget,button=f.querySelector('button'),input=f.querySelector('input'),out=$('originUrl');
      $('originMsg').textContent='';out.hidden=$('copyOrigin').hidden=true;button.disabled=true;
      try{
        const r=await client.rpc('pl_origin_link',{p_name:input.value.trim()});
        if(r.error||!r.data)throw Error();
        out.value='https://www.place-local.fr/?pl_ref='+encodeURIComponent(r.data);
        out.hidden=$('copyOrigin').hidden=false;
      }catch{$('originMsg').textContent='Création impossible. Vérifiez le nom et la session.'}
      finally{button.disabled=false}
    };
    $('copyOrigin').onclick=async()=>{try{await navigator.clipboard.writeText($('originUrl').value);$('originMsg').textContent='Lien copié.'}catch{$('originUrl').select();$('originMsg').textContent='Copiez le lien sélectionné.'}};
    let data=null,range=7,metric='visitors',pending=false,version=0,stamp='';
    function selected(){
      const days=data.days.slice(-range),segments=data.segments.filter(s=>s.day>=days[0].day);
      const ads=data.ads.map(a=>({...a,n:a[range===1?'today':range===7?'week':'month']})).sort((a,b)=>b.n-a.n||a.title.localeCompare(b.title,'fr'));
      return {days,segments,ads};
    }
    function plot(days){
      const max=Math.max(1,...days.map(d=>d[metric]||0));
      const plot=$('growPlot'),detail=$('growDetail');
      plot.replaceChildren();
      for(const d of days){
        const n=d[metric],desc=date(d.day)+' · '+measures[metric]+' · '+(n==null?'Non mesuré':num(n));
        const el=document.createElement('button');
        el.type='button';el.setAttribute('aria-label',desc);el.title=desc;
        const bar=document.createElement('i');
        if(n==null)bar.className='g-gap';
        else{
          if(range<=7)el.append(num(n));
          bar.style.height=n?Math.max(3,Math.round(n*78/max))+'%':'2px';
          if(!n)bar.style.background='#bbc5cf';
        }
        el.append(bar);
        el.onfocus=el.onmouseenter=el.onclick=()=>{detail.textContent=desc};
        plot.append(el);
      }
      detail.textContent=measures[metric]+' · '+date(days.at(-1).day)+' · '+num(days.at(-1)[metric])+' · Sélectionnez une barre pour le détail.';
    }
    const kinds={signup:'Inscription',confirm:'Confirmation e-mail',login:'Connexion',publish:'Dépôt d’annonce',upload:'Ajout de photo',script:'Page et scripts',cities:'Liste des communes',reset:'Mot de passe',ads:'Chargement des annonces',profile:'Lecture du profil',favorites:'Favoris',messages:'Messagerie',photos:'Lecture des photos',session:'Session',payment:'Paiements'};
    const pages={home:'Accueil',deposit:'Formulaire de dépôt',login:'Page de connexion',signup:'Création de compte',account:'Mon compte',ad:'Fiche annonce',list:'Liste des annonces',messages:'Messagerie',favorites:'Favoris',other:'Autre page',search:'Recherche',profile:'Profil'};
    const causes={
      credentials:['Identifiants refusés','Le service a refusé la combinaison identifiant et mot de passe. Ce signal seul ne signifie pas que le site est en panne. Le membre peut vérifier sa saisie ou utiliser « Mot de passe oublié ».'],
      unconfirmed:['Adresse non confirmée','Retrouver le membre puis renvoyer le lien de confirmation à sa demande.'],
      blocked:['Accès suspendu','Examiner la suspension dans la fiche du membre avant toute décision.'],
      session:['Session absente, expirée ou refusée','Demander une nouvelle connexion. En cas de répétition, vérifier l’état du compte.'],
      limited:['Trop de tentatives ou d’envois','Attendre la levée de la limite avant un nouvel essai.'],
      network:['Requête réseau interrompue','Tester les services. Le problème peut aussi venir de la connexion du visiteur.'],
      server:['Un service du site ne répond pas correctement','Tester les services puis consulter les journaux à l’heure indiquée.'],
      forbidden:['Accès refusé par le service','Contrôler les droits du compte et la règle d’accès concernée. Ne pas désactiver la protection.'],
      duplicate:['Doublon refusé','Vérifier si l’élément existe déjà avant de réessayer.'],
      required:['Champ obligatoire manquant','Le formulaire attend une information obligatoire. Le nom du champ n’a pas été enregistré.'],
      phone:['Téléphone manquant','Compléter le téléphone de contact, même si son affichage est masqué.'],
      city:['Commune non sélectionnée','Choisir une suggestion dans la liste. Si elle reste vide, tester les communes ci-dessous.'],
      payment:['Accès professionnel non activé','Vérifier le paiement ou le statut ambassadeur du professionnel.'],
      pending:['Profil non approuvé','Vérifier la confirmation de l’adresse et l’état du profil dans la fiche du membre.'],
      missing:['Profil introuvable','Comparer le compte et son profil. Faire vérifier la création du profil sans recréer le compte.'],
      invalid:['Format de donnée refusé','Contrôler les champs numériques et les formats requis.'],
      constraint:['Des données ont été refusées lors de l’enregistrement','Comparer les valeurs acceptées par le formulaire et les contraintes en base.'],
      size:['Fichier trop volumineux','Réduire le poids de la photo puis reprendre depuis l’annonce existante.'],
      format:['Format de fichier refusé','Utiliser une photo JPG, PNG ou WEBP.'],
      photo_link:['Photo transférée mais non associée','Vérifier les photos de l’annonce et le stockage avant toute nouvelle tentative.'],
      city_api:['Liste externe indisponible, secours chargé','La sélection reste disponible. Tester la source externe avant de revenir au mode automatique.'],
      city_down:['Liste des communes inaccessible','Tester la source et le fichier régional. Utiliser le secours si le fichier répond.'],
      js_type:['La page a reçu une information inattendue','Reproduire l’action sur la page indiquée puis vérifier le script.'],
      js_reference:['Une fonction de la page manque','Vérifier le chargement des scripts et leur ordre.'],
      js_syntax:['Le navigateur ne peut pas lire une partie du programme','Vérifier la dernière version de la page dans le navigateur concerné.'],
      script_load:['Script du site non chargé','Vérifier la disponibilité des fichiers du site puis recharger la page.'],
      promise:['Erreur du navigateur sans cause précise','Une opération a échoué sans détail enregistré. Ce signal seul ne permet pas de savoir si le visiteur a été bloqué. Tester les services puis vérifier la page indiquée.'],
      expired:['Lien expiré','À la demande du membre, envoyer un nouveau lien depuis sa fiche.'],
      weak:['Mot de passe refusé','Inviter le membre à choisir un mot de passe conforme, sans jamais le communiquer.'],
      email_used:['Adresse déjà utilisée','Proposer la récupération du compte existant.'],
      captcha:['Contrôle anti-robot refusé','Recharger la vérification et réessayer.'],
      mail:['Envoi du lien non confirmé','Vérifier les journaux d’envoi avant de renvoyer un lien.'],
      unavailable:['Service non initialisé','Tester les services puis vérifier le chargement de la page.'],
      unknown:['Diagnostic à compléter','Consulter les journaux à cette heure et reproduire le problème.'],
      legacy:['Ancien relevé sans détail','Cet ancien compteur conserve uniquement le type, le nombre et la dernière heure.']
    };
    function diagnostic(x){
      const [kind,reason='legacy',page]=x.kind.split(':');
      const refresh=kind==='ads' && reason==='promise';
      const [cause,action]=refresh?['Actualisation des annonces interrompue','Revenir sur l’onglet, puis vérifier les offres et les annonces. Tester les services si le problème revient. Le dernier affichage peut être ancien.']:(Object.hasOwn(causes,reason)?causes[reason]:causes.unknown);
      return {...x,name:kind==='payment'&&page==='account'&&reason==='forbidden'?'Paiements · accès':kinds[kind]||'Autre incident',page:pages[page]||'Page inconnue',cause,action,reason,step:kind};
    }
    window.plDeskDiagnostic=tag=>diagnostic({kind:tag});
    const displayTime=t=>new Date(t).toLocaleString('fr-FR',{timeZone:'Europe/Paris',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'});
    const watch=$('watchBody');
    const help=$('accessDesk'),lookup=$('accessLookup'),answer=$('accessResult'),input=lookup.querySelector('input');
    let searchNo=0;
    function clearHelp(){searchNo++;answer.replaceChildren()}
    input.oninput=clearHelp;
    lookup.onsubmit=async ev=>{
      ev.preventDefault();
      const seq=++searchNo,q=input.value.trim().toLowerCase();
      answer.textContent='Recherche en cours…';
      if(!q){answer.textContent='Entrez le pseudo ou l’adresse e-mail.';return}
      try{
        const list=await client.rpc('pl_members',{q,page_no:0});
        if(seq!==searchNo)return;
        if(list.error||!list.data?.members)throw Error();
        const matches=list.data.members.filter(m=>q.includes('@')&&!q.startsWith('@')?m.email?.toLowerCase()===q:m.handle?.toLowerCase()===q.replace(/^@/,''));
        if(matches.length!==1){answer.textContent='Aucun compte identifié avec certitude. Vérifiez le pseudo ou utilisez l’adresse e-mail complète.';return}
        const m=matches[0];
        const check=async()=>{
          const {data:info,error}=await client.rpc('pl_admin_support',{p_member:m.id});
          if(error||!info||info.address!==m.email)throw Error();
          return info;
        };
        if(m.locked){answer.textContent='Compte protégé ou profil absent. Vérifiez la fiche dans Membres.';return}
        const info=await check();
        if(seq!==searchNo)return;
        const summary=document.createElement('p'),open=document.createElement('button');
        summary.textContent=(m.handle?'@'+m.handle+' · ':'')+m.email+' · '+(info.confirmed?'E-mail confirmé':'E-mail à confirmer');
        open.type='button';open.dataset.member=m.id;open.textContent='Ouvrir la fiche du membre';
        answer.replaceChildren(summary,open);
        if(info.blocked){summary.append(' · Accès suspendu. Vérifiez la suspension sur la fiche.');return}
        const send=document.createElement('button'),status=document.createElement('p');
        send.type='button';
        send.textContent=info.confirmed?'Envoyer un lien pour changer le mot de passe':'Renvoyer le lien de confirmation';
        answer.append(send,status);
        send.onclick=async()=>{
          if(seq!==searchNo||!confirm(send.textContent+' à '+m.email+' ? Confirmez uniquement si ce membre vous a demandé de l’aide.'))return;
          send.disabled=true;status.textContent='Vérification du compte…';
          try{
            const fresh=await check();
            if(seq!==searchNo||document.hidden||fresh.blocked||fresh.confirmed!==info.confirmed)throw Error();
            const r=info.confirmed?
              await client.auth.resetPasswordForEmail(m.email,{redirectTo:'https://www.place-local.fr/connexion.html?reset=1'}):
              await client.auth.resend({type:'signup',email:m.email,options:{emailRedirectTo:'https://www.place-local.fr/mon-compte.html'}});
            if(r.error)throw r.error;
            status.textContent='Demande envoyée. Demandez au membre de vérifier ses spams, puis de réessayer avant de marquer le dossier comme traité.';
          }catch{status.textContent='Envoi non confirmé. Vérifiez à nouveau le compte avant de réessayer.'}
        };
      }catch{if(seq===searchNo)answer.textContent='Lecture impossible. Vérifiez votre session administrateur et réessayez.'}
    };
    $('clearReviewed').onclick=async ev=>{
      const btn=ev.currentTarget,out=$('clearResult'),v=version;
      btn.disabled=true;out.textContent='Comptage des dossiers traités…';
      try{
        const preview=await client.rpc('pl_admin_clear_reviewed',{p_before:null});
        if(preview.error||!Number.isInteger(preview.data?.total)||!preview.data.cutoff)throw Error();
        if(!preview.data.total){out.textContent='Aucun incident traité à supprimer.';return}
        if(v!==version||document.hidden)return;
        if(!confirm('Supprimer définitivement les dossiers traités de toutes les périodes ('+preview.data.total+') ? Les incidents ouverts restent dans la liste. Cette suppression est irréversible.')){
          out.textContent='Suppression annulée.';return;
        }
        const result=await client.rpc('pl_admin_clear_reviewed',{p_before:preview.data.cutoff});
        if(result.error||!Number.isInteger(result.data?.removed))throw Error();
        if(v!==version)return;
        out.textContent='Dossiers traités supprimés · '+result.data.removed+'. Les incidents ouverts sont conservés.';
        await load(true);
      }catch{out.textContent='Suppression non confirmée. Actualisez la liste et vérifiez votre session administrateur.'}
      finally{btn.disabled=false}
    };
    function guide(e){
      const towns=e.step==='cities'||['city','city_api','city_down'].includes(e.reason);
      const account=['signup','login','confirm','reset','session','profile'].includes(e.step)||['expired','pending','missing','unconfirmed','credentials'].includes(e.reason);
      const payment=e.step==='payment'||e.reason==='payment';
      let effect={
        signup:'Le compte peut ne pas avoir été créé.',confirm:'Le membre peut rester bloqué avant sa première connexion.',
        login:'Le membre peut ne pas accéder à son compte.',reset:'Le membre risque de ne pas pouvoir choisir son nouveau mot de passe.',
        upload:'L’annonce peut déjà exister sans toutes ses photos.',publish:'La publication de l’annonce reste à vérifier.',
        ads:'La liste peut être vide ou afficher des annonces anciennes.',messages:'Le dernier message peut ne pas apparaître.',
        favorites:'Le changement peut ne pas avoir été enregistré.',photos:'Certaines images peuvent manquer.',
        profile:'La fiche du membre peut être inaccessible.',session:'Une nouvelle connexion peut être nécessaire.'
      }[e.step]||'Une action a pu être interrompue. Le signal ne précise pas si le visiteur a pu continuer.';
      let advice=e.action,verify='Refaites le parcours concerné sans valider de nouvel envoi. Actualisez cette liste et comparez les heures des signaux.';
      if(e.step==='login'&&['credentials','unknown','legacy','unconfirmed'].includes(e.reason)){
        effect=e.reason==='credentials'?'L’identifiant ou le mot de passe a été refusé.':'La connexion n’a pas abouti.';
        advice=e.reason==='unconfirmed'?'Renvoyez le lien de confirmation si le membre vous le demande.':'Si personne ne vous a demandé de l’aide, aucun envoi à faire. Sinon, cliquez sur « Aider ce membre » et entrez son e-mail.';
        verify='Demandez au membre de vérifier ses spams puis de se reconnecter. Si plusieurs personnes restent bloquées, testez les services.';
      }else if(towns){
        effect=e.reason==='city_api'?'La liste de secours a pris le relais. Les visiteurs peuvent encore choisir une commune.':'Sans commune sélectionnée, une inscription ou un dépôt peut rester bloqué.';
        advice='Testez les services. Si la liste externe échoue et que la liste locale fonctionne, activez le secours pour 24 h. Si les deux échouent, demandez une intervention technique.';
        verify='Rechargez le formulaire et saisissez une ville. Vérifiez que les suggestions apparaissent. Quand la liste externe répond à nouveau, revenez au mode automatique.';
      }else if(payment){
        effect='L’accès professionnel peut être bloqué. Cette alerte ne confirme ni un débit ni son absence.';
        advice='Vérifiez le paiement auprès du prestataire avant toute nouvelle tentative. En cas de débit sans activation, transmettez le diagnostic au support technique.';
        verify='Vérifiez avec le professionnel que son accès fonctionne. Ne lui demandez pas de payer à nouveau.';
      }else if(e.step==='script'||e.reason.startsWith('js_')||['script_load','server','constraint','photo_link','unknown','legacy'].includes(e.reason)){
        advice='Testez les services puis rechargez la page concernée. Si le problème revient, copiez le diagnostic pour la personne qui maintient le site. Une correction technique peut être nécessaire.';
      }else if(account){
        advice+=' Si le membre vous a contacté, cherchez son pseudo ou son e-mail et contrôlez son état. Envoyez un lien uniquement à sa demande.';
        verify='Demandez au membre de réessayer et de confirmer son accès. Ne demandez jamais son mot de passe.';
      }
      return '<div class="guide"><b>'+esc(e.page)+'</b><p><strong>Conséquence possible</strong> · '+esc(effect)+'</p><p><strong>Que faire ?</strong> '+esc(advice)+'</p><p><strong>Comment vérifier ?</strong> '+esc(verify)+'</p></div>'+
        '<div class="g-between"><button type="button" data-test-services>Tester les services</button>'+
        (towns?'<button type="button" data-city>Activer ou retirer le secours</button>':'')+
        (account||payment?'<button type="button" data-directory>Aider ce membre</button>':'')+
        '<a href="#desk" data-desk-filter="'+(['publish','upload'].includes(e.step)?'publish':'linked')+'">Consulter les demandes d’assistance</a></div>'+
        '<details><summary>Détails pour le support</summary><p class="ticket">'+esc([e.kind,e.page,e.cause,displayTime(e.latest)+' (Paris)',e.n+' signal(s)'].join(' · '))+'</p><button type="button" data-copy>Copier le diagnostic</button></details>';
    }
    function incidents(rows){
      const normal=new Set(['credentials','unconfirmed','required','phone','city','weak','email_used','format','size','expired']);
      const pending=rows.filter(x=>!x.reviewed_at&&!normal.has(x.reason));
      const inputs=rows.filter(x=>!x.reviewed_at&&normal.has(x.reason));
      const history=rows.filter(x=>x.reviewed_at);
      const cards=list=>list.map(e=>'<details class="diag" data-ref="'+esc(e.day+'_'+e.kind)+'"><summary><span>'+esc(e.name)+' · '+esc(e.cause)+'</span><small>'+'Dernier signal le '+esc(displayTime(e.latest))+' · '+num(e.n)+(Number(e.n)>1?' signaux':' signal')+'</small></summary>'+
        guide(e)+
        (e.step==='upload'?'<p>La fiche peut être déjà publiée. Vérifier avant de déposer une nouvelle annonce.</p>':'')+
        '<div class="g-between"><button type="button" data-review>'+ (e.reviewed_at?'Rouvrir':'Marquer comme traité')+'</button></div><small role="status"></small></details>').join('');
      const group=(id,title,list)=>list.length?'<details class="incident-group" data-ref="'+id+'"><summary>'+title+' ('+num(sum(list,'n'))+')</summary>'+cards(list)+'</details>':'';
      return '<div class="g-box"><p>Un signal correspond à une tentative, pas forcément à une personne différente. Ouvrez une ligne pour voir les étapes. Les signalements anonymes ne permettent pas d’identifier un compte.</p><div class="g-between"><b>Relevé à <time id="watchStamp">'+stamp+'</time></b>'+(pending.length?'<b class="watch-alert">'+num(sum(pending,'n'))+' à examiner</b>':'')+'</div>'+
      (cards(pending)||'<p class="watch-empty">Aucun incident technique en attente.</p>')+
      group('inputs','Saisie et accès au compte',inputs)+group('history','Historique des signalements traités',history)+
      '<div class="g-between"><a href="#desk" data-desk-filter="publish">Dépôts en échec</a><a href="#desk" data-desk-filter="linked">Diagnostics avec compte</a></div>'+
      '<p class="g-note">Signaux anonymes regroupés par jour, motif et page. Heure de Paris. Le classement déplace le signal dans l’historique. Il ne corrige pas la panne. Un nouveau signal rouvre le dossier.</p>'+
      '<div class="g-between"><button type="button" data-test-services>Tester les services</button><button type="button" data-city>Gérer le secours communes</button></div><p role="status" id="diagResult"></p></div>';
    }
    watch.addEventListener('click',async ev=>{
      const btn=ev.target.closest('button');
      if(!btn||!data||document.hidden)return;
      if(btn.hasAttribute('data-directory')){
        help.open=true;input.value='';clearHelp();help.scrollIntoView({block:'center'});input.focus();return;
      }
      const box=btn.closest('.diag');
      const out=box?box.querySelector('[role=status]'):$('diagResult');
      if(!btn.matches('[data-review],[data-test-services],[data-city],[data-copy]'))return;
      const v=version;
      btn.disabled=true;out.textContent='Vérification en cours…';
      try{
        if(btn.hasAttribute('data-copy')){
          try{await navigator.clipboard.writeText(box.querySelector('.ticket').textContent);out.textContent='Diagnostic copié, sans coordonnées du membre.'}
          catch{out.textContent='Copiez le texte dans les détails pour le support.'}
          return;
        }
        if(btn.hasAttribute('data-review')){
          const x=data.issues.find(i=>i.day+'_'+i.kind===box.dataset.ref);
          const r=await client.rpc('pl_admin_review_issue',{p_day:x.day,p_kind:x.kind,p_latest:x.latest,p_handled:!x.reviewed_at});
          if(r.error||!r.data)throw Error();
          if(v!==version)return;
          x.reviewed_at=x.reviewed_at?null:new Date().toISOString();
          render();return;
        }
        if(btn.hasAttribute('data-city')){
          const mode=await client.rpc('pl_city_local');
          if(mode.error||typeof mode.data!=='boolean'||v!==version)throw Error();
          out.textContent=mode.data?'Liste locale forcée.':'Mode automatique avec liste locale de secours.';
          if(!confirm(mode.data?'Revenir au mode automatique pour les inscriptions et dépôts ?':'Utiliser la liste locale pendant 24 h pour les nouveaux chargements des formulaires d’inscription et de dépôt ?'))return;
          if(!mode.data){
            const f=await fetch('/assets/communes-ara.js',{cache:'no-store',signal:AbortSignal.timeout(8000)});
            if(!f.ok||!(await f.text()).includes('window.plRegion=')){
              out.textContent='Secours indisponible. Aucun changement. Faites vérifier le fichier régional.';return;
            }
          }
          if(v!==version||document.hidden)return;
          const r=await client.rpc('pl_admin_city',{p_local:!mode.data});
          if(r.error||r.data!==!mode.data)throw Error();
          const after=await client.rpc('pl_city_local');
          if(after.error||after.data!==r.data)throw Error();
          out.textContent=(r.data?'Liste locale activée pour 24 h.':'Mode automatique rétabli.')+' Réglage vérifié. Rechargez le formulaire et vérifiez les suggestions.';return;
        }
        const check=async(label,fn)=>{try{return label+((await fn())?' · OK':' · à vérifier')}catch{return label+' · inaccessible'}};
        const read=async url=>{const r=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(8000),referrerPolicy:'no-referrer'});if(!r.ok)throw Error();return r};
        const results=await Promise.all([
          check('Session admin',async()=>!(await client.rpc('pl_members',{q:'',page_no:0})).error),
          check('Lecture des annonces',async()=>!(await client.from('listings').select('id').limit(1)).error),
          check('Communes externes',async()=> (await (await read('https://geo.api.gouv.fr/communes?codeRegion=84&fields=nom,code,codesPostaux,codeDepartement&format=json')).json()).length>1000),
          check('Liste locale',async()=> (await (await read('/assets/communes-ara.js')).text()).includes('window.plRegion='))]);
        const tips=['Reconnectez-vous à la console puis relancez le test.','Ouvrez les annonces en navigation privée. Si elles restent indisponibles, contactez la maintenance.','Si la liste locale fonctionne, activez le secours des communes.','Ne forcez pas la liste locale. Faites vérifier le fichier régional.'];
        out.textContent=results.map((line,i)=>line.endsWith(' · OK')?line:line+' — '+tips[i]).join('\n')+
          '\nTests depuis ce navigateur uniquement. Les paiements, les envois et les dépôts ne sont pas testés.';
      }catch{out.textContent='Action non confirmée. Actualisez la liste et vérifiez votre session avant de recommencer. Un nouveau signal a aussi pu arriver.'}
      finally{btn.disabled=false}
    });
    function report(first){
      const towns=new Map(),errors=new Map();
      for(const x of data.areas||[]){
        if(x.day<first)continue;
        const label=x.city+(x.dept?' ('+x.dept+')':''),key=label.toLowerCase();
        if(!towns.has(key))towns.set(key,{label,members:0,sale:0,wanted:0,views:0});
        towns.get(key)[x.kind]+=Number(x.n);
      }
      for(const x of data.issues||[]){
        if(x.day<first)continue;
        errors.set(x.day+'_'+x.kind,diagnostic(x));
      }
      const score=x=>x.members+x.sale+x.wanted;
      return {towns:[...towns.values()].sort((a,b)=>score(b)-score(a)||b.views-a.views||a.label.localeCompare(b.label,'fr')),errors:[...errors.values()].sort((a,b)=>Number(!!a.reviewed_at)-Number(!!b.reviewed_at)||new Date(b.latest)-new Date(a.latest))};
    }
    function sections(first){
      const {towns}=report(first);
      const time=t=>new Date(t).toLocaleString('fr-FR',{timeZone:'Europe/Paris',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
      return '<div><section class="g-box" id="territoire"><h3>Activité par ville</h3><div class="g-list">'+
      (towns.map(t=>'<div class="g-row"><div><b>'+esc(t.label)+'</b><small>Inscrits · '+num(t.members)+' &nbsp; Ventes · '+num(t.sale)+' &nbsp; Recherches · '+num(t.wanted)+'</small></div><strong>'+num(t.views)+' vue'+(t.views===1?'':'s')+'</strong></div>').join('')||'<p>Aucune activité locale sur cette période.</p>')+
      '</div><p class="g-note">Villes déclarées par les nouveaux inscrits et sur les nouvelles annonces encore publiques, hors administrateurs. Les vues concernent toutes les fiches publiques de la ville, où que soient les visiteurs.</p></section>'+
      '</div>';
    }
    function render(){
      if(!data)return;
      const {days,segments,ads}=selected(),n=k=>sum(days,k),v=n('visitors');
      const coverage=days.filter(x=>x.measured).length,base=sum(segments.filter(s=>s.dimension==='device'),'n');
      const start=new Date(data.started).toLocaleString('fr-FR',{day:'numeric',month:'long',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Paris'});
      const bounds=range===1?'Aujourd’hui':'Du '+date(days[0].day)+' au '+date(days.at(-1).day);
      status.textContent=bounds+' · Audience disponible sur '+coverage+' j / '+range+' · Actualisé à '+stamp;
      const chart='<figure><div class="g-between"><h3>Évolution quotidienne</h3><select id="growthMeasure" aria-label="Indicateur du graphique">'+
        Object.entries(measures).map(([k,t])=>'<option value="'+k+'">'+t+'</option>').join('')+'</select></div><div id="growPlot" class="g-plot"></div><div class="g-between"><small>'+date(days[0].day)+'</small><small>Hachures = historique indisponible</small><small>'+date(days.at(-1).day)+'</small></div><figcaption id="growDetail"></figcaption></figure>';
      const table='<details><summary>Détail jour par jour</summary><div class="g-scroll"><table><thead><tr><th>Date</th>'+Object.values(measures).map(t=>'<th>'+t+'</th>').join('')+'</tr></thead><tbody>'+
        [...days].reverse().map(d=>'<tr><td>'+date(d.day)+'</td>'+Object.keys(measures).map(k=>'<td>'+num(d[k])+'</td>').join('')+'</tr>').join('')+'</tbody></table></div></details>';
      const opened=new Set([...watch.querySelectorAll('[data-ref][open]')].map(e=>e.dataset.ref));
      root.innerHTML='<div class="g-kpis">'+card(range===1?'Visiteurs':'Visiteurs cumulés',num(v),range===1?'Navigateurs du jour':'Somme des uniques quotidiens')+
        card('Pages vues',num(n('views')),v?num(n('views')/v)+' par visiteur et par jour':'Aucune visite')+
        card('Inscriptions',num(n('members')),num(n('confirmed'))+' avec e-mail confirmé')+
        card('Annonces créées',num(n('sales')+n('wanted')),num(n('sales'))+' en vente · '+num(n('wanted'))+' en recherche')+
        '</div><p class="g-note">Comptes et annonces hors administrateurs. Seules les annonces encore publiées sont comptées. '+(v?pct(n('engaged'),v)+' des visiteurs journaliers ont vu au moins deux pages.':'')+'</p>'+
        sections(days[0].day)+
        '<div style="margin-top:16px">'+chart+table+'</div>'+
        '<div class="g-pair">'+distribution('Appareils',segments,'device',v)+distribution('Origine des visites',segments,'source',v)+'</div>'+
        '<div class="g-pair">'+distribution('Domaines référents',segments,'host',0)+distribution('Liens par groupe ou partenaire',segments,'link',0)+'</div><p class="g-note">Depuis le 21 décembre. Un domaine et un lien peuvent décrire la même visite. Le navigateur peut masquer la provenance.</p>'+
        '<div class="g-pair">'+conversion('Visite → inscription',n('joined'),base)+conversion('Visite → publication',n('posted'),base)+'</div>'+
        '<div class="g-box"><div class="g-between"><h3>Consultations par annonce</h3><b>'+num(sum(ads,'n'))+' vues</b></div><p class="g-note">Mesure depuis le 18 décembre 2026. Fiches actuellement publiques, administrateurs inclus. Les rechargements comptent.</p><div class="g-list">'+
        (ads.map(a=>'<div class="g-row"><div><a target="_blank" rel="noopener" href="annonce.html?id='+encodeURIComponent(a.id)+'">'+esc(a.title||'Annonce')+'</a><small>'+(a.kind==='wanted'?'Recherche':'Vente')+' · '+esc(a.city)+'</small></div><strong>'+num(a.n)+' vue'+(a.n===1?'':'s')+'</strong></div>').join('')||'<p>Aucune annonce publique.</p>')+
        '</div></div><details><summary>Comment lire ces statistiques ?</summary><p class="g-note">Historique activé le '+start+' (Paris). Appareils, sources, consultations des fiches et conversions à partir du 18 décembre 2026, journée partielle. Les inscriptions et annonces antérieures sont calculées à partir des enregistrements encore présents. Un même navigateur peut compter à nouveau chaque jour. La console est exclue, le site public peut inclure vos propres visites. Les appareils sont estimés et la première provenance est connue seulement si le lien ou le navigateur la transmet. Les visites sans nouvelle mesure figurent dans « Non renseigné ».</p><p class="g-note">Chaque taux indique la part des navigateurs mesurés avec le nouveau compteur qui ont signalé au moins une réussite le même jour. Les deux taux sont indépendants. Une inscription peut attendre sa confirmation. Un refus de mesure ou une interruption de connexion peut expliquer un écart avec les comptes et annonces en base.</p></details>';
      const startWatch=data.days.slice(-Number($('watchDays').value))[0].day;
      watch.innerHTML=incidents(report(startWatch).errors);
      for(const d of watch.querySelectorAll('details[data-ref]'))d.open=opened.has(d.dataset.ref);
      $('growthMeasure').value=metric;
      $('growthMeasure').onchange=e=>{metric=e.target.value;plot(days)};
      plot(days);csv.disabled=false;
    }
    $('growPeriod').onclick=e=>{
      const btn=e.target.closest('button[data-days]');
      if(!btn)return;
      range=Number(btn.dataset.days);
      for(const b of $('growPeriod').querySelectorAll('button'))b.setAttribute('aria-pressed',String(b===btn));
      render();
    };
    csv.onclick=()=>{
      if(!data)return;
      const {days,segments,ads}=selected();
      const rows=[['Jour',...Object.values(measures),'Navigateurs avec mesure détaillée','Inscriptions signalées','Publications signalées','Taux inscription (%)','Taux publication (%)']];
      for(const d of days){
        const total=sum(segments.filter(s=>s.day===d.day&&s.dimension==='device'),'n');
        const rate=x=>total?(100*x/total).toFixed(2).replace('.',','):'';
        rows.push([d.day,...Object.keys(measures).map(k=>d[k]),d.measured&&d.day>='2026-12-18'?total:'',total?d.joined:'',total?d.posted:'',rate(d.joined),rate(d.posted)]);
      }
      rows.push([],['Appareil ou source','Libellé','Visiteurs cumulés']);
      for(const dim of ['device','source','host','link']){
        const counts=new Map();
        for(const s of segments.filter(s=>s.dimension===dim))counts.set(s.label,(counts.get(s.label)||0)+s.n);
        const missing=sum(days,'visitors')-sum(segments.filter(s=>s.dimension===dim),'n');
        if(missing>0&&['device','source'].includes(dim))counts.set('unknown',(counts.get('unknown')||0)+missing);
        counts.forEach((value,k)=>rows.push([({device:'Appareil',source:'Provenance',host:'Domaine',link:'Lien'})[dim],['host','link'].includes(dim)?k:labels[k]||labels.unknown,value]));
      }
      rows.push([],['Annonce','Ville','Type','Consultations','ID'],...ads.map(a=>[a.title,a.city,a.kind==='sale'?'Vente':'Recherche',a.n,a.id]));
      const {towns,errors}=report(days[0].day);
      rows.push([],['Ville','Inscrits','Ventes','Recherches','Vues des fiches'],...towns.map(t=>[t.label,t.members,t.sale,t.wanted,t.views]),[],['Incident','Signalements','Dernier signal (ISO)','Page','Motif','Code','Conseil','Statut'],...errors.map(e=>[e.name,e.n,e.latest,e.page,e.cause,e.kind,e.action,e.reviewed_at?'Traité':'À examiner']));
      const field=v=>'"'+String(v??'').replace(/^(?=\s*[=+@-])/,"'").replaceAll('"','""')+'"';
      const url=URL.createObjectURL(new Blob(['\ufeff',rows.map(r=>r.map(field).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
      const link=document.createElement('a');link.download='Place-Local-'+data.day+'-'+range+'j.csv';link.href=url;link.click();setTimeout(()=>URL.revokeObjectURL(url),5000);
    };
    function clear(){
      version++;data=null;clearHelp();input.value='';$('clearResult').textContent='';watch.textContent='Relevé indisponible. Vérifiez votre session et actualisez.';root.replaceChildren();csv.disabled=true;status.textContent='Statistiques en attente de vérification.';
    }
    async function load(force=false){
      if(pending||document.hidden||$('adminDashboard').hidden)return;
      pending=true;refresh.disabled=true;
      const current=version;
      try{
        const {data:result,error}=await client.rpc('pl_admin_growth');
        if(current!==version||document.hidden||$('adminDashboard').hidden)return;
        if(error||!result?.days?.length)throw error||new Error();
        const same=JSON.stringify(result)===JSON.stringify(data);
        data=result;stamp=new Date().toLocaleTimeString('fr-FR',{timeZone:'Europe/Paris'});
        if(!same||force)render();
        else {status.textContent=status.textContent.replace(/Actualisé à .*/,'Actualisé à '+stamp);$('watchStamp').textContent=stamp;}
      }catch{
        clear();status.textContent='Statistiques indisponibles. Vérifiez votre session puis actualisez.';
      }finally{
        pending=false;refresh.disabled=false;
        if(current!==version&&!document.hidden&&!data&&status.textContent.startsWith('Statistiques en attente'))load();
      }
    }
    $('watchDays').onchange=render;
    $('watchReload').onclick=refresh.onclick=()=>load(true);
    document.addEventListener('visibilitychange',()=>document.hidden?clear():load());
    window.addEventListener('pagehide',clear);
    window.addEventListener('pageshow',e=>{if(e.persisted)load()});
    $('adminLogout').addEventListener('click',clear);
    setInterval(()=>load(),60000);
    load();
  };
})();
