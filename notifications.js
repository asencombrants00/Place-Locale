(() => {
  const status = document.getElementById('notificationsStatus');
  const list = document.getElementById('notificationList');
  const account=!!document.getElementById('accountArea')
  let db,limit=20,onlyUnread=false,version=0,last=''
  const bar=element('div','','nl-bar')
  function tool(label,fn){
    const b=element('button',label);b.type='button';b.onclick=fn;bar.append(b);return b
  }
  const filter=tool('Non lues',()=>{onlyUnread=!onlyUnread;limit=20;filter.setAttribute('aria-pressed',String(onlyUnread));filter.textContent=onlyUnread?'Voir toutes':'Non lues';loadNotifications()})
  const readAll=tool('Tout marquer comme lu',async()=>{
    readAll.disabled=true
    try{
      const r=await db.rpc('pl_hub',{p_action:'readall'})
      if(r.error)throw r.error
      window.dispatchEvent(new Event('place-locale:notifications-changed'))
      await loadNotifications()
    }catch{showStatus('Lecture impossible. Réessayez.')}
    finally{readAll.disabled=false}
  })
  const more=tool('Afficher la suite',()=>{limit+=20;loadNotifications()})
  bar.hidden=true;more.hidden=true;list.before(bar);list.after(more);more.className='nl-more'
  const types={message_received:'Message',favorite:'Favori',offer_received:'Offre',offer_reply:'Offre',local_match:'Correspondance',new_follower:'Abonnement',rating_received:'Avis',report_update:'Modération',listing_status:'Activité'}
  
  const pending = new Set();

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function showStatus(message) {
    status.textContent = message;
    status.hidden = !message;
  }

  function renderNotification(notification) {
    const card = element('article', '', 'notification-card');
    card.dataset.id = notification.id;
    card.classList.toggle('unread', !notification.read_at);
    const body = element('div');
    body.append(element('span',types[notification.kind]||'Activité','nl-kind'),element('h3',notification.title),element('p',notification.body))
    const timestamp = new Date(notification.created_at);
    const time = element('time', timestamp.toLocaleString('fr-FR'));
    if (Number.isFinite(timestamp.getTime())) time.dateTime = timestamp.toISOString();
    body.append(time);

    const actions = element('div', '', 'notification-actions');
    function addAction(label, action) {
      const button = element('button', label);
      button.type = 'button';
      button.dataset.action = action;
      actions.append(button);
    }
    if (!notification.read_at) {
      body.append(element('span', 'Non lue', 'notification-state'));
      addAction('Marquer comme lue', 'read');
    }

    if (notification.link) {
      try {
        const destination = new URL(notification.link, location.href);
        if (destination.origin === location.origin && /^https?:$/.test(destination.protocol)) {
          const open = element('a', 'Ouvrir', 'notification-open');
          open.href = destination.href;
          open.dataset.action = 'open';
          actions.append(open);
        }
      } catch {
        // Une ancienne notification peut contenir un lien invalide.
      }
    }

    addAction('Supprimer', 'delete');
    card.append(body, actions);
    return card;
  }

  async function loadNotifications() {
    try {
      if(pending.size)return
      const request=++version
      await window.placeLocaleReady;
      db = window.placeLocaleClient;
      if (!db) throw new Error('Supabase indisponible');
      const {data: {session}, error: authError} = await db.auth.getSession();
      if (authError) throw authError;
      if(request!==version)return
      if (!session?.user) {
        list.replaceChildren();last='';bar.hidden=more.hidden=true
        showStatus('Connectez-vous pour consulter vos notifications. ');
        const login = element('a', 'Se connecter');
        login.href = 'connexion.html';
        status.append(login);
        return;
      }

      const owner=session.user.id
      let query=db.from('pl_notifications').select('id,kind,title,body,link,created_at,read_at').eq('recipient_id', owner)
      if(onlyUnread)query=query.is('read_at',null)
      const {data,error}=await query.order('created_at',{ascending:false}).order('id',{ascending:false}).limit(limit+1)
      if(request!==version||pending.size)return
      if(error)throw error
      const rows=data.slice(0,limit)
      const key=JSON.stringify(rows)
      if(key!==last){list.replaceChildren(...rows.map(renderNotification));last=key}
      bar.hidden=false;more.hidden=data.length<=limit
      showStatus(rows.length?'':onlyUnread?'Tout est lu.':'Aucune notification pour le moment.');
    } catch (error) {
      showStatus('Impossible de charger les notifications. Actualisez la page pour réessayer.');
      console.warn('Chargement des notifications indisponible.', error);
    }
  }

  list.addEventListener('click', async event => {
    const control = event.target.closest('[data-action]');
    const card = control?.closest('[data-id]');
    if (!card || !db) return;
    const action = control.dataset.action;
    if (action === 'open' && (!card.classList.contains('unread') || event.metaKey ||
        event.ctrlKey || event.shiftKey || event.altKey)) return;
    event.preventDefault();

    const id = card.dataset.id;
    if (pending.has(id)) return;
    pending.add(id);version++;last='';
    card.setAttribute('aria-busy', 'true');
    const buttons = [...card.querySelectorAll('button')];
    buttons.forEach(button => { button.disabled = true; });
    const restoreFocus = document.activeElement === control;
    try {
      const {error} = await db.rpc(action === 'delete' ? 'pl_delete_notification' : 'pl_mark_notification_read',
        {p_notification_id:id});
      if (error) throw error;
      if (action === 'delete') {
        const nextControl = (card.nextElementSibling || card.previousElementSibling)?.querySelector('[data-action]');
        card.remove();
        if (restoreFocus && nextControl) nextControl.focus();
      } else {
        card.classList.remove('unread');
        card.querySelector('.notification-state')?.remove();
        card.querySelector('[data-action="read"]')?.remove();
        if (action === 'read' && restoreFocus) {
          const nextControl = card.querySelector('[data-action]');
          if (nextControl?.tagName === 'BUTTON') nextControl.disabled = false;
          nextControl?.focus();
        }
      }
      showStatus(list.children.length ? '' : 'Aucune notification pour le moment.');
      if (action === 'delete' && restoreFocus && !list.children.length) status.focus();
      window.dispatchEvent(new Event('place-locale:notifications-changed'));
      if (action === 'open') location.assign(control.href);
    } catch (error) {
      showStatus('La notification n’a pas pu être mise à jour. Réessayez.');
      console.warn('Mise à jour des notifications indisponible.', error);
    } finally {
      pending.delete(id);
      card.removeAttribute('aria-busy');
      buttons.forEach(button => { button.disabled = false; });
      if(action!=='open'&&!pending.size&&(!more.hidden||onlyUnread)&&!status.textContent.includes('Réessayez'))loadNotifications()
    }
  });

  function visible(){return !document.hidden&&(!account||(!document.getElementById('accountArea').hidden&&!list.closest('.panel').hidden))}
  function update(){if(visible())loadNotifications()}
  if(account){
    const watch=new MutationObserver(update)
    for(const node of [document.getElementById('accountArea'),list.closest('.panel')])watch.observe(node,{attributes:true,attributeFilter:['hidden']})
  }
  window.addEventListener('pageshow',update)
  document.addEventListener('visibilitychange',update)
  setInterval(update,20000)
  update()
})();
