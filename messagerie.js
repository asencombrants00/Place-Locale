/* Place Local — messagerie enrichie. Dépend de app.js / Supabase. */
(() => {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const params = new URLSearchParams(location.search);
  let client=null,user=null,activeConversation=null,activeOtherUser=null,conversations=[],realtimeChannel=null;
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money=v=>Number(v||0).toLocaleString('fr-FR',{minimumFractionDigits:2,maximumFractionDigits:2})+' €';
  const note=(msg,error=false)=>{const el=$('#messagesBackendNote');if(el){el.textContent=msg;el.classList.toggle('is-error',error);}};
  const setEnabled=on=>['#messageInput','#sendMessage','#sendOffer','#offerAmount','#reportUser','#chatInfoButton'].forEach(s=>{const e=$(s);if(e)e.disabled=!on;});
  let refreshVersion=0;
  function unreadFor(c){return Number(c.unread_count||0);}
  let showArchived=false,onlyUnread=false,loadVersion=0;
  const drafts=new Map(),layout=$('.messenger-layout'),field=$('#messageInput');
  const normal=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  $('#findChat').oninput=renderConversations;
  $('#unreadOnly').onclick=()=>{
    onlyUnread=!onlyUnread;
    $('#unreadOnly').setAttribute('aria-pressed',String(onlyUnread));
    renderConversations();
  };
  field.oninput=()=>{if(activeConversation)drafts.set(activeConversation,field.value)};
  field.onkeydown=e=>{if((e.metaKey||e.ctrlKey)&&e.key==='Enter'&&!$('#sendMessage').disabled){e.preventDefault();$('#messageForm').requestSubmit()}};
  $('#backInbox').onclick=()=>{
    activeConversation=activeOtherUser=null;
    layout.classList.remove('reading');setEnabled(false);renderConversations();
    $('#chatListingLink').hidden=true;$('#chatMessages').replaceChildren();field.value='';
    $('#findChat').focus({preventScroll:true});
  };
  const ownArchivedAt=c=>c.buyer_id===user.id?c.buyer_archived_at:c.seller_archived_at;
  const ownHiddenAt=c=>c.buyer_id===user.id?c.buyer_hidden_at:c.seller_hidden_at;
  function renderConversations(){
    const list=$('#conversationList');if(!list)return;
    const query=normal($('#findChat').value.trim());
    const visible=conversations.filter(c=>(!onlyUnread||unreadFor(c))&&normal([c.listing_title,c.last_message].join(' ')).includes(query)&&!ownHiddenAt(c)&&(showArchived?!!ownArchivedAt(c):!ownArchivedAt(c)));
    $('#conversationCount').textContent=String(visible.length);
    $('#conversationFolderTitle').textContent=showArchived?'Archives':'Conversations';
    $('#toggleArchived').textContent=showArchived?'Retour aux conversations':'Voir les archives';
    const total=conversations.reduce((n,c)=>n+unreadFor(c),0),badge=$('#unreadTotalBadge');
    badge.textContent=total>99?'99+':String(total);badge.hidden=total===0;
    list.innerHTML=visible.length?visible.map(c=>'<div class="conversation-item"><button type="button" class="conversation-row '+(String(activeConversation)===String(c.id)?'active':'')+'" data-conversation="'+esc(c.id)+'"><img hidden class="pl-avatar" alt="" data-avatar="'+esc(c.buyer_id===user.id?c.seller_id:c.buyer_id)+'"><span class="conversation-row-main"><b>'+esc(c.listing_title||'Annonce Place Local')+'</b><small>'+esc(c.last_message||'Nouvelle conversation')+'</small></span>'+(unreadFor(c)?'<span class="unread-badge" aria-label="'+unreadFor(c)+' messages non lus">'+(unreadFor(c)>99?'99+':unreadFor(c))+'</span>':'')+'</button><div class="conversation-item-actions"><button type="button" data-manage-conversation="'+esc(c.id)+'" data-action="'+(showArchived?'restore':'archive')+'">'+(showArchived?'Restaurer':'Archiver')+'</button><button type="button" class="conversation-hide" data-manage-conversation="'+esc(c.id)+'" data-action="hide">Supprimer de ma liste</button></div></div>').join(''):'<p class="conversation-empty">'+(query||onlyUnread?'Aucun échange correspondant.':showArchived?'Aucune conversation archivée.':'Vos échanges apparaîtront ici. Contactez un membre depuis une annonce pour organiser un retrait.')+'</p>';
    window.plShowPhotos?.(list);
    const nav=document.querySelector('.main-nav a[href="messagerie.html"]');
    if(nav){let b=nav.querySelector('.nav-unread-badge');if(total){if(!b){b=document.createElement('span');b.className='nav-unread-badge';nav.appendChild(b);}b.textContent=total>99?'99+':String(total);}else if(b)b.remove();}
  }
  async function getListingInfo(c){
    let listing=null,photo='';
    if(c.listing_id){const r=await client.from('listings').select('id,title,price,listing_kind').eq('id',c.listing_id).maybeSingle();if(!r.error)listing=r.data;}
    if(c.listing_id){const p=await client.from('listing_photos').select('*').eq('listing_id',c.listing_id).order('sort_order').limit(1).maybeSingle();if(!p.error&&p.data){const x=p.data,path=x.storage_path||x.path;if(path){const u=client.storage.from('listing-photos').getPublicUrl(window.plCard?.(path)||path);photo=u.data?.publicUrl||'';}else photo=x.url||x.image_url||'';}}
    return {title:listing?.title||c.listing_title||'Annonce Place Local',wanted:listing?.listing_kind==='wanted',price:listing?.price,photo};
  }
  async function renderListingHeader(c){
    const card=$('#chatListingLink');if(!card)return;
    card.hidden=false;card.href=c.listing_id?`annonce.html?id=${encodeURIComponent(c.listing_id)}`:'#';
    card.hidden=true;const info=await getListingInfo(c);if(activeConversation!==c.id)return;card.hidden=false;
    if(info.wanted&&$('#pm-pickup'))$('#pm-pickup').hidden=true;
    $('#chatTitle').textContent=info.title;$('#chatSubtitle').textContent=info.wanted?'Recherche d’un appareil':'Conversation liée à cette annonce';
    $('#chatListingPrice').textContent=info.price!=null?(info.wanted?'Budget max. ':'')+money(info.price):'';
    const img=$('#chatListingImage'),placeholder=$('#chatListingPlaceholder');
    if(info.photo){img.src=info.photo;img.alt=info.title;img.hidden=false;placeholder.hidden=true;img.onerror=()=>{img.hidden=true;placeholder.hidden=false;};}
    else{img.hidden=true;placeholder.hidden=false;}
  }
  async function refreshInbox(){
    const version=++refreshVersion;
    const {data,error}=await client.from('pl_conversations').select('id,listing_id,listing_title,buyer_id,seller_id,updated_at,buyer_last_read_at,seller_last_read_at,buyer_archived_at,seller_archived_at,buyer_hidden_at,seller_hidden_at').or(`buyer_id.eq.${user.id},seller_id.eq.${user.id}`).order('updated_at',{ascending:false});
    if(error)throw error;
    const rows=(data||[]).filter(c=>!ownHiddenAt(c)),ids=rows.map(c=>c.id),last={},unread={};
    if(ids.length){const r=await client.from('pl_messages').select('conversation_id,body,content,sender_id,created_at').in('conversation_id',ids).order('created_at',{ascending:false});if(r.error)throw r.error;for(const m of r.data||[]){if(!last[m.conversation_id])last[m.conversation_id]=m.body||m.content||'Nouveau message';}}
    const counts=await client.rpc('pl_unread_counts');
    if(version!==refreshVersion)return;
    if(counts.error)throw counts.error;
    for(const row of counts.data)unread[row.conversation_id]=Number(row.unread_count);
    conversations=rows.map(c=>({...c,last_message:last[c.id]||'Conversation ouverte',unread_count:unread[c.id]||0}));renderConversations();
  }
  async function markRead(id){const {error}=await client.rpc('pl_mark_conversation_read',{p_conversation_id:id});if(error)console.warn('Marquage lu:',error.message);else window.dispatchEvent(new Event('place-locale:notifications-changed'));}
  function offerActions(m){if(m.offer_amount==null)return '';const pending=(m.offer_status||'pending')==='pending';if(!pending)return `<span class="offer-status ${esc(m.offer_status)}">${m.offer_status==='accepted'?'Offre acceptée':m.offer_status==='rejected'?'Offre refusée':'Offre traitée'}</span>`;if(m.sender_id===user.id)return '<span class="offer-status pending">En attente de réponse</span>';return `<div class="offer-actions"><button type="button" data-offer-action="accepted" data-message="${esc(m.id)}" class="offer-accept">Accepter</button><button type="button" data-offer-action="rejected" data-message="${esc(m.id)}" class="offer-reject">Refuser</button><button type="button" data-counter-offer="${esc(m.id)}" class="offer-counter">Faire une offre</button></div>`;}
  async function loadMessages(id){
    if(!id)return;const version=++loadVersion;
    const {data,error}=await client.from('pl_messages').select('id,sender_id,body,content,created_at,message_type,offer_amount,offer_status').eq('conversation_id',id).order('created_at',{ascending:true});if(error)throw error;
    if(version!==loadVersion||id!==activeConversation)return;
    const area=$('#chatMessages');const follow=area.scrollHeight-area.scrollTop-area.clientHeight<70;area.innerHTML=(data||[]).map(m=>{const offer=m.offer_amount!=null;const body=m.body||m.content||'';return `<article class="chat-bubble ${m.sender_id===user.id?'mine':'theirs'} ${offer?'offer-bubble':''}">${offer?`<div class="offer-card-label">${m.sender_id===user.id?'Votre offre':'Offre reçue'}</div><strong class="offer-amount">${money(m.offer_amount)}</strong>`:''}<div class="chat-message-text">${esc(body)}</div>${offer?offerActions(m):''}<small>${new Date(m.created_at).toLocaleString('fr-FR',{dateStyle:'short',timeStyle:'short'})}</small></article>`;}).join('')||'<p class="conversation-empty">Démarrez la conversation en envoyant un message.</p>';
    if(follow)area.scrollTop=area.scrollHeight;
  }
  async function openConversation(id){
    const c=conversations.find(x=>String(x.id)===String(id));if(!c)return;
    layout.classList.add('reading');
    const proposal=layout.querySelector('.pl-proposal');if(proposal)proposal.open=false;
    $('#chatMessages').replaceChildren();
    field.value=drafts.get(c.id)||'';$('#offerAmount').value='';
    if(matchMedia('(max-width:760px)').matches)layout.scrollIntoView({block:'start'});
    activeConversation=c.id;activeOtherUser=c.buyer_id===user.id?c.seller_id:c.buyer_id;
    setEnabled(true);$('#chatInfoMenu').hidden=true;$('#chatInfoButton').setAttribute('aria-expanded','false');
    const pickup=$('#pm-pickup')
    if(pickup){
      const selling=c.seller_id===user.id
      pickup.hidden=!c.listing_id
      pickup.disabled=false
      pickup.textContent=selling?'Confirmer la remise en main propre':'Voir les avis et noter le vendeur'
      pickup.onclick=async()=>{
        if(activeConversation!==c.id)return
        if(!selling){location.assign('profil.html?id='+encodeURIComponent(c.seller_id)+'#avis');return}
        if(!confirm('Avez-vous remis « '+(c.listing_title||'cet article')+' » à cette personne en main propre ? Cette action clôture l’annonce et permet à cette personne de laisser un avis.'))return
        pickup.disabled=true
        const {error}=await client.rpc('pl_pickup_confirm',{thread:c.id})
        if(activeConversation!==c.id)return
        pickup.disabled=!error
        $('#chatInfoMenu').hidden=true
        $('#chatInfoButton').setAttribute('aria-expanded','false')
        note(error?'Confirmation impossible. Vérifiez que cette vente ou ce don est lié à un message de cette personne et que la remise n’est pas déjà validée.':'Remise confirmée. L’autre membre peut maintenant laisser un avis.',!!error)
      }
    }
    $('#viewProfile').href=`profil.html?id=${encodeURIComponent(activeOtherUser)}`;
    renderConversations();await Promise.all([renderListingHeader(c),loadMessages(c.id)]);
    if(activeConversation===c.id&&!document.hidden){await markRead(c.id);await refreshInbox();}
  }
  async function startFromListing(){
    const listingId=params.get('listing');
    if(!listingId)return;
    const {data,error}=await client.rpc('pl_start_conversation',{p_listing_id:listingId});
    if(error)throw error;
    const id=typeof data==='string'?data:(data?.id||data?.conversation_id||data?.[0]?.id);
    await refreshInbox();
    if(!id||!conversations.some(c=>String(c.id)===String(id))){
      note('Conversation indisponible. Vérifiez que l’annonce est toujours publiée.',true);
      return;
    }
    await openConversation(id);
    if(activeConversation!==id)return;
    try{
     if(sessionStorage.getItem('pl-essai')===listingId){
      sessionStorage.removeItem('pl-essai');
      if(!field.value){field.value='Bonjour, votre appareil est-il toujours disponible ? Pourriez-vous préciser son état et me dire si une démonstration est possible avant le retrait ? Merci.';field.dispatchEvent(new Event('input',{bubbles:true}))}
     }
    }catch{}
    if(params.get('intent')==='offer'){
      const proposal=$('#offerAmount').closest('details');
      if(proposal)proposal.open=true;
      $('#offerAmount').focus({preventScroll:true});
    }else $('#messageInput').focus({preventScroll:true});
  }
  async function sendOffer(amount){const {error}=await client.rpc('pl_send_offer',{p_conversation_id:activeConversation,p_amount:amount,p_message:'Je vous fais cette offre.'});if(error)throw error;await loadMessages(activeConversation);await refreshInbox();}
  async function boot(){if(window.placeLocaleReady)await window.placeLocaleReady;client=window.placeLocaleClient||window.supabaseClient||null;if(!client){note('Connexion Supabase indisponible. Vérifiez la configuration.',true);setEnabled(false);return;}const auth=await client.auth.getUser();if(auth.error||!auth.data?.user){note('Connectez-vous pour accéder à votre messagerie.');setEnabled(false);return;}user=auth.data.user;note('Messagerie connectée. Vos échanges sont privés.');await refreshInbox();await startFromListing();const requested=params.get('conversation');if(requested&&!activeConversation){const target=conversations.find(c=>String(c.id)===requested);if(target)await openConversation(target.id);}if(!activeConversation)setEnabled(false);
    realtimeChannel=client.channel('pl-messages-'+user.id).on('postgres_changes',{event:'*',schema:'public',table:'pl_messages'},async payload=>{const row=payload.new||payload.old;if(activeConversation&&row?.conversation_id===activeConversation){await loadMessages(activeConversation);if(!document.hidden&&activeConversation===row.conversation_id&&row.sender_id!==user.id)await markRead(row.conversation_id);}await refreshInbox();}).on('postgres_changes',{event:'*',schema:'public',table:'pl_conversations'},()=>refreshInbox()).subscribe();
  }
  $('#toggleArchived')?.addEventListener('click',()=>{showArchived=!showArchived;renderConversations();});
  $('#conversationList')?.addEventListener('click',async e=>{const action=e.target.closest('[data-manage-conversation]');if(action){action.disabled=true;const {error}=await client.rpc('pl_manage_conversation',{p_conversation_id:action.dataset.manageConversation,p_action:action.dataset.action});if(error){window.plIssue?.('messages',error);note(error.message,true);action.disabled=false;return;}if(action.dataset.action==='hide')window.dispatchEvent(new Event('place-locale:notifications-changed'));if(action.dataset.action==='hide'&&String(activeConversation)===String(action.dataset.manageConversation)){layout.classList.remove('reading');drafts.delete(activeConversation);activeConversation=null;activeOtherUser=null;setEnabled(false);$('#chatMessages').replaceChildren();$('#chatListingLink').hidden=true;$('#chatInfoMenu').hidden=true;$('#messageInput').value='';$('#chatTitle').textContent='Choisissez une conversation';$('#chatSubtitle').textContent='Vos échanges restent privés.';}note(action.dataset.action==='archive'?'Conversation archivée.':action.dataset.action==='restore'?'Conversation restaurée.':'Conversation retirée de votre liste.');await refreshInbox();return;}const row=e.target.closest('[data-conversation]');if(row)openConversation(row.dataset.conversation).catch(err=>note(err.message,true));});
  const sending=new Set();
  $('#messageForm')?.addEventListener('submit',async e=>{
    e.preventDefault();
    const id=activeConversation,raw=field.value,body=raw.trim();
    if(!id||!body||sending.has(id))return;
    sending.add(id);$('#sendMessage').disabled=true;
    try{
      const {error}=await client.rpc('pl_send_message',{p_conversation_id:id,p_body:body});
      if(error)throw error;
      try{if(!sessionStorage.getItem('pl-sent-'+id)){sessionStorage.setItem('pl-sent-'+id,'1');window.plMeasure?.('seller_contacted')}}catch{}
      if(drafts.get(id)===raw)drafts.delete(id);
      if(id===activeConversation){
        if(field.value===raw)field.value='';
        await loadMessages(id);
      }
      await refreshInbox();
    }catch(error){window.plIssue?.('messages',error);note(error.message,true)}
    finally{sending.delete(id);if(id===activeConversation)$('#sendMessage').disabled=false}
  });
  $('#sendOffer')?.addEventListener('click',async()=>{if(!activeConversation)return;const id=activeConversation,amount=Number($('#offerAmount').value);if(!Number.isFinite(amount)||amount<=0){note('Saisissez un montant valide.',true);return;}$('#sendOffer').disabled=true;try{await sendOffer(amount);if(id===activeConversation)$('#offerAmount').value='';}catch(e){note(e.message,true);}finally{if(id===activeConversation)$('#sendOffer').disabled=false;}});
  $('#chatMessages')?.addEventListener('click',async e=>{const action=e.target.closest('[data-offer-action]');if(action){action.disabled=true;const {error}=await client.rpc('pl_respond_to_offer',{p_message_id:action.dataset.message,p_status:action.dataset.offerAction});if(error)note(error.message,true);else{note(action.dataset.offerAction==='accepted'?'Offre acceptée.':'Offre refusée.');await loadMessages(activeConversation);await refreshInbox();}return;}const counter=e.target.closest('[data-counter-offer]');if(counter){$('#counterOfferAmount').value='';$('#counterOfferDialog').showModal();}});
  $('#counterOfferForm')?.addEventListener('submit',async e=>{e.preventDefault();const n=Number($('#counterOfferAmount').value);if(!Number.isFinite(n)||n<=0){note('Montant invalide.',true);return;}try{await sendOffer(n);$('#counterOfferDialog').close();}catch(err){note(err.message,true);}});
  $('#chatInfoButton')?.addEventListener('click',()=>{const m=$('#chatInfoMenu');m.hidden=!m.hidden;$('#chatInfoButton').setAttribute('aria-expanded',String(!m.hidden));});
  document.addEventListener('click',e=>{if(!e.target.closest('.chat-info-wrap')){$('#chatInfoMenu').hidden=true;$('#chatInfoButton').setAttribute('aria-expanded','false');}});
  $('#blockUser')?.addEventListener('click',async()=>{if(!activeOtherUser||!confirm('Bloquer cet utilisateur ? Il ne pourra plus vous contacter.'))return;const {error}=await client.rpc('pl_block_user',{p_user_id:activeOtherUser});if(error){window.plIssue?.('messages',error);note(error.message,true);return;}setEnabled(false);$('#chatInfoMenu').hidden=true;note('Utilisateur bloqué.');});
  $('#reportUser')?.addEventListener('click',()=>$('#reportDialog').showModal());
  $('#reportForm')?.addEventListener('submit',async e=>{e.preventDefault();const reason=$('#reportReason').value,details=$('#reportDetails').value.trim();if(!reason)return;const btn=$('#submitReport');btn.disabled=true;const {error}=await client.rpc('pl_report_conversation',{p_conversation_id:activeConversation,p_reason:reason,p_details:details});btn.disabled=false;if(error){window.plIssue?.('messages',error);note(error.message,true);return;}$('#reportDialog').close();$('#reportForm').reset();note('Merci. Votre signalement a été transmis à Place Local.');});
  document.querySelectorAll('[data-close-dialog]').forEach(b=>b.addEventListener('click',()=>b.closest('dialog')?.close()));
  boot().catch(err=>{window.plIssue?.("messages",err);console.error(err);note('Impossible de charger la messagerie : '+err.message,true);setEnabled(false);});
})();
