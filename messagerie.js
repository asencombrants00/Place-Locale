/* Messagerie Place Locale — nécessite un client Supabase initialisé dans window.supabaseClient. */
(() => {
  const $ = (s) => document.querySelector(s);
  let client = null;
  const params = new URLSearchParams(location.search);
  let user = null, activeConversation = null, activeOtherUser = null, conversations = [];
  const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const note = (message, error=false) => { const el=$('#messagesBackendNote'); el.textContent=message; el.classList.toggle('is-error',error); };
  const setComposer = enabled => { $('#messageInput').disabled=!enabled; $('#sendMessage').disabled=!enabled; $('#sendOffer').disabled=!enabled; $('#blockUser').disabled=!enabled; };
  function renderConversations() {
    $('#conversationCount').textContent=String(conversations.length);
    $('#conversationList').innerHTML=conversations.length ? conversations.map(c=>`<button class="conversation-row ${activeConversation===c.id?'active':''}" data-conversation="${escapeHTML(c.id)}"><b>${escapeHTML(c.listing_title || 'Annonce Place Locale')}</b><small>${escapeHTML(c.last_message || 'Nouvelle conversation')}</small></button>`).join('') : '<p class="conversation-empty">Aucune conversation pour le moment.</p>';
  }
  async function loadMessages(conversationId) {
    const {data,error}=await client.from('pl_messages').select('id,sender_id,body,created_at,message_type,offer_amount').eq('conversation_id',conversationId).order('created_at',{ascending:true});
    if(error) throw error;
    $('#chatMessages').innerHTML=(data||[]).map(m=>`<div class="chat-bubble ${m.sender_id===user.id?'mine':'theirs'}">${m.message_type==='offer'?`<strong>Offre : ${Number(m.offer_amount).toLocaleString('fr-FR')} €</strong><br>`:''}${escapeHTML(m.body)}<small>${new Date(m.created_at).toLocaleString('fr-FR',{dateStyle:'short',timeStyle:'short'})}</small></div>`).join('') || '<p class="conversation-empty">Démarrez la conversation en envoyant un message.</p>';
    $('#chatMessages').scrollTop=$('#chatMessages').scrollHeight;
  }
  async function openConversation(id) {
    const c=conversations.find(x=>x.id===id); if(!c) return;
    activeConversation=id; activeOtherUser=c.buyer_id===user.id?c.seller_id:c.buyer_id;
    $('#chatTitle').textContent=c.listing_title || 'Conversation'; $('#chatSubtitle').textContent='Échange privé lié à cette annonce';
    renderConversations(); setComposer(true); await loadMessages(id);
  }
  async function refreshInbox() {
    const {data,error}=await client.from('pl_conversations').select('id,listing_id,listing_title,buyer_id,seller_id,updated_at').or(`buyer_id.eq.${user.id},seller_id.eq.${user.id}`).order('updated_at',{ascending:false});
    if(error) throw error;
    const rows=data||[];
    const ids=rows.map(x=>x.id);
    let last={};
    if(ids.length){ const result=await client.from('pl_messages').select('conversation_id,body,created_at').in('conversation_id',ids).order('created_at',{ascending:false}); if(!result.error) for(const m of result.data||[]) if(!last[m.conversation_id]) last[m.conversation_id]=m.body; }
    conversations=rows.map(c=>({...c,last_message:last[c.id]||'Conversation ouverte'})); renderConversations();
  }
  async function startFromListing() {
    const listingId=params.get('listing'); if(!listingId) return;
    const {data,error}=await client.rpc('pl_start_conversation',{p_listing_id:listingId});
    if(error) throw error;
    await refreshInbox(); await openConversation(data);
    if(params.get('intent')==='offer') $('#offerAmount').focus(); else $('#messageInput').focus();
  }
  async function boot() {
    try { if(window.placeLocaleReady) await window.placeLocaleReady; } catch (_) {}
    client = window.placeLocaleClient || window.supabaseClient || null;
    if(!client){ note('Messagerie prête côté interface, mais non connectée : il faut initialiser Supabase et appliquer backend/supabase-messaging.sql. Aucun message ni blocage ne peut encore être sauvegardé.',true); return; }
    const {data:{user:authUser},error}=await client.auth.getUser();
    if(error||!authUser){ note('Connectez-vous pour accéder à votre messagerie.'); setComposer(false); return; }
    user=authUser; note('Messagerie connectée. Vos échanges sont privés entre les deux membres.');
    await refreshInbox(); await startFromListing();
    if(activeConversation) setComposer(true); else setComposer(false);
  }
  $('#conversationList').addEventListener('click',e=>{const row=e.target.closest('[data-conversation]'); if(row) openConversation(row.dataset.conversation).catch(err=>note(err.message,true));});
  $('#messageForm').addEventListener('submit',async e=>{e.preventDefault(); if(!activeConversation||!client)return; const body=$('#messageInput').value.trim(); if(!body)return; const {error}=await client.rpc('pl_send_message',{p_conversation_id:activeConversation,p_body:body}); if(error){note(error.message,true);return;} $('#messageInput').value=''; await loadMessages(activeConversation); await refreshInbox();});
  $('#sendOffer').addEventListener('click',async()=>{if(!activeConversation||!client)return; const amount=Number($('#offerAmount').value); if(!Number.isFinite(amount)||amount<=0){note('Saisissez un montant valide.',true);return;} const {error}=await client.rpc('pl_send_offer',{p_conversation_id:activeConversation,p_amount:amount,p_message:'Je vous propose ce prix.'}); if(error){note(error.message,true);return;} $('#offerAmount').value=''; await loadMessages(activeConversation); await refreshInbox();});
  $('#blockUser').addEventListener('click',async()=>{if(!activeOtherUser||!client)return; if(!confirm('Bloquer ce membre ? Il ne pourra plus vous envoyer de message ni vous faire d’offre.'))return; const {error}=await client.rpc('pl_block_user',{p_user_id:activeOtherUser}); if(error){note(error.message,true);return;} setComposer(false); note('Ce membre est bloqué. La conversation est désormais fermée aux nouveaux échanges.');});
  boot().catch(err=>note(`Impossible de charger la messagerie : ${err.message}`,true));
})();
