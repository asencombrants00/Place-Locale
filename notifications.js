(() => {
  const status = document.getElementById('notificationsStatus');
  const list = document.getElementById('notificationList');
  let db;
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
    body.append(element('h2', notification.title), element('p', notification.body));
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
      await window.placeLocaleReady;
      db = window.placeLocaleClient;
      if (!db) throw new Error('Supabase indisponible');
      const {data: {session}, error: authError} = await db.auth.getSession();
      if (authError) throw authError;
      if (!session?.user) {
        showStatus('Connectez-vous pour consulter vos notifications. ');
        const login = element('a', 'Se connecter');
        login.href = 'connexion.html';
        status.append(login);
        return;
      }

      const {data, error} = await db.from('pl_notifications')
        .select('id,title,body,link,created_at,read_at')
        .eq('recipient_id', session.user.id)
        .order('created_at', {ascending:false}).limit(100);
      if (error) throw error;
      list.replaceChildren(...data.map(renderNotification));
      showStatus(data.length ? '' : 'Aucune notification pour le moment.');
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
    pending.add(id);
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
    }
  });

  loadNotifications();
})();
