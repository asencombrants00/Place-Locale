/* Messagerie Place Locale — dépend de app.js et du SQL backend/supabase-messaging.sql. */
(() => {
  const $ = (s) => document.querySelector(s);
  const params = new URLSearchParams(location.search);
  let client = null, user = null, activeConversation = null, activeOtherUser = null, conversations = [];
  const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const note = (message, error=false) => { const el=$('#messagesBackendNote'); if(el){el.textContent=message;el.classList.toggle('is-error',error);} };
  const setComposer = enabled => {
    ['#messageInput','#sendMessage','#sendOffer','#blockUser','#offerAmount'].forEach(sel=>{const el=$(sel);if(el)el.disabled=!enabled;});
  };
  function renderConversations(){
    const count=$('#conversationCount'), list=$('#conversationList');
    if(count)count.textContent=String(conversations.length);
    if(list)list.innerHTML=conversations.length?conversations.map(c=>`<button type="button" class="conversation-row ${activeConversation===c.id?'active':''}" data-conversation="${escapeHTML(c.id)}"><b>${escapeHTML(c.listing_title||'Annonce Place Locale')}</b><small>${escapeHTML(c.last_message||'Nouvelle conversation')}</small></button>`).join(''):'<p class="conversation-empty">Aucune conversation pour le moment.</p>';
  }
  async function loadMessages(id){
    const {data,error}=await client.from('pl_messages').select('id,sender_id,body,created_at,message_type,offer_amount').eq('conversation_id',id).order('created_at',{ascending:true});
    if(error)throw error;
    const area=$('#chatMessages'); if(!area)return;
    area.innerHTML=(data||[]).map(m=>`<div class="chat-bubble ${m.sender_id===user.id?'mine':'theirs'}">${m.message_type==='offer'?`<strong>Offre : ${Number(m.offer_amount).toLocaleString('fr-FR')} €</strong><br>`:''}${escapeHTML(m.body)}<small>${new Date(m.created_at).toLocaleString('fr-FR',{dateStyle:'short',timeStyle:'short'})}</small></div>`).join('')||'<p class="conversation-empty">Démarrez la conversation en envoyant un message.</p>';
    area.scrollTop=area.scrollHeight;
  }
  async function openConversation(id){
    const c=conversations.find(x=>String(x.id)===String(id)); if(!c)return;
    activeConversation=c.id; activeOtherUser=c.buyer_id===user.id?c.seller_id:c.buyer_id;
    if($('#chatTitle'))$('#chatTitle').textContent=c.listing_title||'Conversation';
    if($('#chatSubtitle'))$('#chatSubtitle').textContent='Échange privé lié à cette annonce';
    renderConversations(); setComposer(true); await loadMessages(c.id);
  }
  async function refreshInbox(){
    const {data,error}=await client.from('pl_conversations').select('id,listing_id,listing_title,buyer_id,seller_id,updated_at').or(`buyer_id.eq.${user.id},seller_id.eq.${user.id}`).order('updated_at',{ascending:false});
    if(error)throw error;
    const rows=data||[], ids=rows.map(x=>x.id); let last={};
    if(ids.length){const result=await client.from('pl_messages').select('conversation_id,body,created_at').in('conversation_id',ids).order('created_at',{ascending:false});if(!result.error)for(const m of result.data||[])if(!last[m.conversation_id])last[m.conversation_id]=m.body;}
    conversations=rows.map(c=>({...c,last_message:last[c.id]||'Conversation ouverte'}));renderConversations();
  }
  async function startFromListing(){
    const listingId=params.get('listing'); if(!listingId)return;
    const {data,error}=await client.rpc('pl_start_conversation',{p_listing_id:listingId}); if(error)throw error;
    const conversationId=typeof data==='string'?data:(data?.id||data?.conversation_id||data?.[0]?.id);
    await refreshInbox();
    if(conversationId)await openConversation(conversationId);
    if(params.get('intent')==='offer'){const amount=$('#offerAmount');if(amount)amount.focus();}else{$('#messageInput')?.focus();}
  }
  async function boot(){
    if(window.placeLocaleReady)await window.placeLocaleReady;
    client=window.placeLocaleClient||window.supabaseClient||null;
    if(!client){note('Connexion Supabase indisponible. Rechargez la page. Si le problème persiste, vérifiez la configuration Supabase.',true);setComposer(false);return;}
    const {data:{user:authUser},error}=await client.auth.getUser();
    if(error||!authUser){note('Connectez-vous pour accéder à votre messagerie.');setComposer(false);return;}
    user=authUser; note('Messagerie connectée. Vos échanges sont privés entre les deux membres.');
    await refreshInbox(); await startFromListing();
    if(!activeConversation)setComposer(false);
  }
  $('#conversationList')?.addEventListener('click',e=>{const row=e.target.closest('[data-conversation]');if(row)openConversation(row.dataset.conversation).catch(err=>note(err.message,true));});
  $('#messageForm')?.addEventListener('submit',async e=>{e.preventDefault();if(!activeConversation||!client)return;const field=$('#messageInput'),body=field.value.trim();if(!body)return;const button=$('#sendMessage');if(button)button.disabled=true;const {error}=await client.rpc('pl_send_message',{p_conversation_id:activeConversation,p_body:body});if(error){note(error.message,true);if(button)button.disabled=false;return;}field.value='';await loadMessages(activeConversation);await refreshInbox();if(button)button.disabled=false;});
  $('#sendOffer')?.addEventListener('click',async()=>{if(!activeConversation||!client)return;const amount=Number($('#offerAmount').value);if(!Number.isFinite(amount)||amount<=0){note('Saisissez un montant valide.',true);return;}const button=$('#sendOffer');button.disabled=true;const {error}=await client.rpc('pl_send_offer',{p_conversation_id:activeConversation,p_amount:amount,p_message:'Je vous propose ce prix.'});if(error){note(error.message,true);button.disabled=false;return;}$('#offerAmount').value='';await loadMessages(activeConversation);await refreshInbox();button.disabled=false;});
  $('#blockUser')?.addEventListener('click',async()=>{if(!activeOtherUser||!client)return;if(!confirm('Bloquer ce membre ? Il ne pourra plus vous envoyer de message ni vous faire d’offre.'))return;const {error}=await client.rpc('pl_block_user',{p_user_id:activeOtherUser});if(error){note(error.message,true);return;}setComposer(false);note('Ce membre est bloqué.');});
  boot().catch(err=>{console.error('Messagerie Place Locale:',err);note(`Impossible de charger la messagerie : ${err.message}`,true);setComposer(false);});
})();
