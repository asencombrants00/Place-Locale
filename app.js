
/* =========================================================
   PLACE LOCAL
   Supabase — Authentification — Annonces — Photos — Favoris
   Navigation dynamique : Se connecter / Mon compte
   ========================================================= */

const SUPABASE_URL = 'https://mrxcbtighrkgbcuyyrof.supabase.co';
const SUPABASE_KEY = 'sb_publishable_mbcD5s5iRE8HVyAYQql1-g_fm6SS8UF';

/* VARIABLES GLOBALES */

const $ = (selector, scope = document) => scope.querySelector(selector);
const $$ = (selector, scope = document) => [...scope.querySelectorAll(selector)];

let db = null;
let authSession = null;
let currentProfile = null;
let listings = [];
let favorites = [];
let communes = [];
let communesPromise = null, regionScript;
let selectedSearchCity = null;
let selectedPhotos = [];
let supabaseReady = false;

/* DÉPARTEMENTS */

const departments = {
  '01':'Ain',
  '03':'Allier',
  '07':'Ardèche',
  '15':'Cantal',
  '26':'Drôme',
  '38':'Isère',
  '42':'Loire',
  '43':'Haute-Loire',
  '63':'Puy-de-Dôme',
  '69':'Rhône',
  '73':'Savoie',
  '74':'Haute-Savoie'
};

/* OUTILS */

function notify(message) {
  const toast = $('#toast');

  if (!toast) {
    alert(message);
    return;
  }

  toast.textContent = message;
  toast.classList.add('show');

  clearTimeout(window.plToastTimer);

  window.plToastTimer = setTimeout(() => {
    toast.classList.remove('show');
  }, 4000);
}

function escapeHTML(value = '') {
  return String(value).replace(/[&<>"']/g, character => ({
    '&':'&amp;',
    '<':'&lt;',
    '>':'&gt;',
    '"':'&quot;',
    "'":'&#39;'
  }[character]));
}

function normalize(value = '') {
  return String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('fr')
    .trim();
}

function accountType() {
  const value =
    currentProfile?.account_type ||
    currentProfile?.type ||
    authSession?.user?.user_metadata?.type ||
    'Particulier';

  return normalize(value).includes('professionnel')
    ? 'Professionnel'
    : 'Particulier';
}

function currentSession() {
  if (!authSession?.user) return null;

  return {
    user: {
      id: authSession.user.id,
      email: authSession.user.email,
      name:
        currentProfile?.display_name ||
        currentProfile?.name ||
        authSession.user.user_metadata?.name ||
        authSession.user.email,
      type: accountType(),
      city:
        currentProfile?.city ||
        authSession.user.user_metadata?.city ||
        '',
      postalCode:
        currentProfile?.postal_code ||
        authSession.user.user_metadata?.postal_code ||
        '',
      department:
        currentProfile?.department ||
        authSession.user.user_metadata?.department ||
        '',
      phone:
        currentProfile?.phone ||
        authSession.user.user_metadata?.phone ||
        ''
    }
  };
}

function isApproved() {
  return (
    currentProfile?.approval_status === 'approved' ||
    currentProfile?.status === 'approved'
  );
}

function isEmailConfirmed() {
  return !!authSession?.user?.email_confirmed_at;
}

function isProfessionalPaid() {
  return (
    accountType() !== 'Professionnel' ||
    !!currentProfile?.professional_paid_at || currentProfile?.is_ambassador === true
  );
}

function requireApproved() {
  if (!authSession?.user) {
    notify('Connectez-vous pour accéder à cette fonction.');
    location.href = 'connexion.html';
    return false;
  }

  if (!isEmailConfirmed()) {
    notify('Confirmez votre adresse e-mail avant de continuer.');
    return false;
  }

  if (!isApproved()) {
    notify('Votre compte attend encore la validation de Place Local.');
    location.href = 'mon-compte.html';
    return false;
  }

  if (!isProfessionalPaid()) {
    notify('Activez votre accès professionnel dans Mon compte.');
    location.href = 'mon-compte.html';
    return false;
  }

  return true;
}

/* CHARGEMENT DE SUPABASE */

async function loadScript(url) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = url;
    script.onload = resolve;
    script.onerror = reject;
    document.head.appendChild(script);
  });
}

async function initialiseSupabase() {
  try {
    if (!window.supabase?.createClient) {
      await loadScript(
        'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2'
      );
    }

    db = window.supabase.createClient(
      SUPABASE_URL,
      SUPABASE_KEY
    );
    window.placeLocaleClient = db;
    window.plOffrePro?.(db);
    window.supabaseClient = db;
    window.plMeasure?.(db);

    const { data, error } = await db.auth.getSession();

    if (error) throw error;

    authSession = data.session;

    if (authSession?.user) {
      if(!location.pathname.endsWith('/admin.html')){
        const check=await db.rpc('pl_active');
        if(check.data===false){await db.auth.signOut({scope:'local'});authSession=null;location.replace('connexion.html');return;}
        db.rpc('pl_reminder',{p_enabled:null}).then(()=>{});
      }
      await loadProfile();
    }

    updateAccountInterface();

    db.auth.onAuthStateChange(async (_event, session) => {
      // La session initiale est déjà chargée ci-dessus. Conserver les changements de session.
      if (_event === 'INITIAL_SESSION' && !session && !authSession && document.body.classList.contains('page-home')) return;
      authSession = session;

      if (session?.user) {
        await loadProfile();
        await loadFavorites();
      } else {
        currentProfile = null;
        favorites = [];
      }

      updateAccountInterface();
      await loadListings();
    });

    supabaseReady = true;

    await loadFavorites();
    await loadListings();

    // Les annonces publiées depuis un autre onglet apparaissent sans recharger la page.
    db.channel('place-locale-listings-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'listings' }, () => loadListings().catch(error=>window.plIssue?.('ads',error,'promise')))
      .subscribe();

    updateAccountInterface();

    console.info('Place Local : Supabase est connecté.');
  } catch (error) {
    window.plIssue?.('session',error);console.error('Erreur Supabase :', error);
    notify('Impossible de joindre le serveur. Vérifiez votre connexion.');
    updateAccountInterface();
  }
}

/* PROFIL UTILISATEUR */

async function loadProfile() {
  if (!authSession?.user) {
    currentProfile = null;
    return;
  }

  const { data, error } = await db
    .from('profiles')
    .select('*')
    .eq('id', authSession.user.id)
    .maybeSingle();

  if (error) {
    window.plIssue?.('profile',error);console.error('Chargement du profil :', error);
    currentProfile = null;
    return;
  }

  currentProfile = data;
  chooseProfileCity();
}

/* =========================================================
   MENU DE NAVIGATION
   ========================================================= */

function installPlaceLocaleNavigationStyles() {
  if (document.getElementById('place-locale-global-nav-styles')) return;

  const style = document.createElement('style');
  style.id = 'place-locale-global-nav-styles';
  style.textContent = `
    .header .main-nav {
      display:flex !important;
      align-items:center;
      justify-content:center;
      flex:1 1 auto;
      gap:6px;
      min-width:0;
      flex-wrap:wrap;
      margin:0 auto;
    }
    .header .main-nav .pl-nav-link {
      display:inline-flex !important;
      align-items:center;
      justify-content:center;
      min-height:38px;
      padding:9px 13px;
      border:1px solid transparent;
      border-radius:999px;
      color:#45413d;
      background:transparent;
      font-size:13px;
      font-weight:650;
      line-height:1.15;
      text-decoration:none;
      white-space:nowrap;
      transition:background .18s ease,color .18s ease,border-color .18s ease,transform .18s ease;
    }
    .header .main-nav .pl-nav-link:hover {
      color:#e95508;
      background:#fff3eb;
      border-color:#ffe0ce;
      transform:translateY(-1px);
    }
    .header .main-nav .pl-nav-link[aria-current="page"] {
      color:#e95508;
      background:#fff3eb;
      border-color:#ffd8c1;
    }
    .header .main-nav .pl-nav-link.pl-nav-outline {
      border-color:#f1d8c9;
      color:#b94a0b;
      background:#fff;
    }
    .header .main-nav .pl-nav-link.pl-nav-primary {
      color:#fff;
      border-color:#f45b0a;
      background:#f45b0a;
      box-shadow:0 5px 13px rgba(244,91,10,.16);
    }
    .header .main-nav .pl-nav-link.pl-nav-primary:hover {
      color:#fff;
      border-color:#d94b00;
      background:#d94b00;
    }
    .header .header-actions > a { display:none !important; }
    .header .header-actions > .notification-shortcut {
      display:inline-flex !important; position:relative; align-items:center;
      justify-content:center; width:44px; height:44px; flex:none;
      border:1px solid #dedede; border-radius:12px; color:#292929;
      background:#fff; text-decoration:none;
    }
    .notification-shortcut:hover { background:#fff2e8; }
    .notification-shortcut:focus-visible { outline:2px solid #a84200; outline-offset:3px; }
    .notification-shortcut svg { width:21px; height:21px; }
    .notification-shortcut-badge {
      position:absolute; top:-4px; right:-4px; min-width:17px;
      padding:2px 4px; border-radius:999px; background:#a84200;
      color:#fff; text-align:center; font-size:11px; line-height:1.2;
    }
    .notification-shortcut-badge[hidden] { display:none !important; }
    .header .header-actions { display:flex; align-items:center; gap:8px; margin-left:auto; }
    .header .mobile-menu { display:none; }
    @media (max-width: 1180px) {
      .header .main-nav { gap:3px; }
      .header .main-nav .pl-nav-link { padding:8px 9px; font-size:12px; }
    }
    @media (max-width: 1180px) {
      .header { flex-wrap:wrap; }
      .header .brand { order:1; }
      .header .header-actions { order:2; margin-left:auto; }
      .header .mobile-menu { display:inline-flex !important; align-items:center; justify-content:center; }
      .header .main-nav {
        display:none !important;
        order:3;
        flex:1 0 100%;
        width:100%;
        position:absolute; top:100%; left:0; right:0; background:#fff; padding:12px 16px; max-height:calc(100vh - 100px); max-height:calc(100dvh - 100px); overflow-y:auto; overscroll-behavior:contain; -webkit-overflow-scrolling:touch; box-shadow:var(--shadow); padding-bottom:calc(16px + env(safe-area-inset-bottom, 0px));
        justify-content:flex-start;
        align-items:stretch;
        flex-direction:column;
        gap:7px;
      }
      body.mobile-nav-open .header .main-nav { display:flex !important; }
      .header .main-nav .pl-nav-link { width:100%; justify-content:flex-start; min-height:44px; padding:11px 14px; font-size:14px; }
    }
  `;
  document.head.appendChild(style);
}

function renderPlaceLocaleNavigation() {
  const header = $('header.header') || $('header');
  if (!header) return;

  const logo = $('.brand', header);
  if (logo && !logo.querySelector('img')) logo.innerHTML = '<img src="assets/logo-place-locale.png" width="264" height="180" alt="Place Local">';
  header.querySelector('#favoritesShortcut')?.remove();
  let nav = $('.main-nav', header);
  if (!nav) {
    nav = document.createElement('nav');
    nav.className = 'main-nav';
    nav.setAttribute('aria-label', 'Navigation principale');
    const brand = $('.brand', header);
    if (brand?.nextSibling) header.insertBefore(nav, brand.nextSibling);
    else header.prepend(nav);
  }

  const connected = !!authSession?.user;
  const currentFile = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
  const items = [
    { label:'Rechercher', href:'recherche.html' },
    { label:'Les annonces', href:'annonces.html' },
    { label:'Catégories', href:'categories.html' },
    { label:'Comment ça marche ?', href:'fonctionnement.html' },
    { label:'Professionnels', href:'professionnels.html' }
  ];

  if (!document.querySelector('.pl-jumps a[href="favoris.html"]')) {
    items.push({ label:'Favoris', href:'favoris.html' });
  }
  if (connected) {
    items.push(
      { label:'Notifications', href:'notifications.html' },
      { label:'Messages', href:'messagerie.html' },
      { label:'Mon compte', href:'mon-compte.html', style:'outline' }
    );
  } else {
    items.push(
      { label:'Se connecter', href:'connexion.html', style:'outline' },
      { label:"Créer un compte", href:'inscription.html', style:'outline' }
    );
  }

  items.push({ label:'＋ Déposer une annonce', href:'deposer-une-annonce.html', style:'primary' });

  nav.setAttribute('aria-label', 'Navigation principale');
  nav.id = 'pl-main-nav';
  nav.innerHTML = items.map(item => {
    const classes = ['pl-nav-link'];
    if (item.style === 'outline') classes.push('pl-nav-outline');
    if (item.style === 'primary') classes.push('pl-nav-primary');
    const active = currentFile === item.href ? ' aria-current="page"' : '';
    return `<a class="${classes.join(' ')}" href="${item.href}"${active}>${item.label}</a>`;
  }).join('');

  // Le bouton mobile reste disponible ; les anciens raccourcis d'en-tête
  // sont remplacés par les entrées communes du menu ci-dessus.
  let mobileButton = $('#mobileMenu', header);
  if (!mobileButton) {
    mobileButton = document.createElement('button');
    mobileButton.type = 'button';
    mobileButton.className = 'mobile-menu';
    mobileButton.id = 'mobileMenu';
    mobileButton.setAttribute('aria-label', 'Ouvrir le menu');
    mobileButton.textContent = '☰';
    const actions = $('.header-actions', header);
    if (actions) actions.appendChild(mobileButton);
    else header.appendChild(mobileButton);
    mobileButton.addEventListener('click', toggleMobileNavigation);
  }

  mobileButton.setAttribute('aria-controls','pl-main-nav');
  mobileButton.style.minWidth = '44px';
  mobileButton.style.minHeight = '44px';
  mobileButton.setAttribute('aria-expanded', String(document.body.classList.contains('mobile-nav-open')));
  nav.querySelectorAll('a').forEach(link => {
    link.addEventListener('click', () => document.body.classList.remove('mobile-nav-open'));
  });
}

function updateAccountInterface() {
  const connected = !!authSession?.user;

  // Conserve le comportement des boutons de connexion présents dans le contenu.
  $$('[data-open="login"]').forEach(button => {
    button.textContent = connected ? 'Mon compte' : 'Se connecter';
    if (button.tagName === 'A') button.href = connected ? 'mon-compte.html' : 'connexion.html';
    button.setAttribute('aria-label', connected ? 'Accéder à mon compte' : 'Se connecter');
  });

  $$('[data-account-link]').forEach(link => {
    link.textContent = connected ? 'Mon compte' : 'Se connecter';
    link.href = connected ? 'mon-compte.html' : 'connexion.html';
  });

  installPlaceLocaleNavigationStyles();
  renderPlaceLocaleNavigation();
  renderNotificationShortcut();

  const favCount = $('#favCount');
  if (favCount) favCount.textContent = favorites.length;
}

/* FAVORIS */

async function loadFavorites() {
  if (!db || !authSession?.user) {
    favorites = [];
    return;
  }

  const { data, error } = await db
    .from('favorites')
    .select('listing_id')
    .eq('user_id', authSession.user.id);

  if (error) {
    window.plIssue?.('favorites',error);console.error('Chargement des favoris :', error);
    favorites = [];
    return;
  }

  favorites = (data || []).map(item =>
    String(item.listing_id)
  );
}

async function toggleFavorite(id) {
  if (!authSession?.user) {
    if(window.plAsk)return window.plAsk('fav',id);
    notify('Connectez-vous pour enregistrer vos favoris.');
    location.href = 'connexion.html';
    return;
  }

  const existing = favorites.includes(String(id));

  if (existing) {
    const { error } = await db
      .from('favorites')
      .delete()
      .eq('user_id', authSession.user.id)
      .eq('listing_id', id);

    if (error) {
      window.plIssue?.('favorites',error);console.error('Suppression du favori :', error);
      notify(`Favori non supprimé : ${error.message || 'vérifiez les autorisations Supabase.'}`);
      return;
    }

    favorites = favorites.filter(value =>
      value !== String(id)
    );
  } else {
    if (favorites.length >= 99) {
      notify('Vous avez atteint la limite de 99 favoris. Retirez-en un pour en ajouter un autre.');
      return;
    }
    const { error } = await db
      .from('favorites')
      .insert({
        user_id: authSession.user.id,
        listing_id: id
      });

    if (error) {
      window.plIssue?.('favorites',error);console.error('Ajout du favori :', error);
      notify(`Favori non enregistré : ${error.message || 'vérifiez les autorisations Supabase.'}`);
      return;
    }

    favorites.push(String(id));
  }

  updateAccountInterface();

  if (document.body.classList.contains('page-favorites')) {
    showFavorites();
  } else {
    render();
  }
}

/* ANNONCES */

async function loadListings() {
  if (!db) return;

  let query=db.from('listings').select('*');
  if($('#offres-du-moment')){
    query=query.eq('status','published').order('boosted_until',{ascending:false,nullsFirst:false});
  }
  const { data, error } = await query.order('created_at', { ascending: false });

  if (error) {
    window.plIssue?.('ads',error);console.error('Chargement des annonces :', error);
    const count = $('#resultsCount');
    const empty = $('#emptyState');
    const heading = empty ? $('h3', empty) : null;
    const paragraph = empty ? $('p', empty) : null;
    if (count) count.textContent = 'Chargement impossible';
    if($('#wantedCount'))$('#wantedCount').textContent='Chargement impossible';
    if (heading) heading.textContent = 'Les annonces ne sont pas disponibles';
    if (paragraph) paragraph.textContent = 'Le serveur n’a pas pu transmettre les annonces. Réessayez dans quelques instants.';
    empty?.classList.remove('hidden');
    if(empty&&!$('#retryAds')){const b=document.createElement('button');b.id='retryAds';b.textContent='Réessayer';b.onclick=()=>loadListings();empty.append(b)}
    return;
  }

  // Accepte les différentes valeurs de statut déjà présentes en base.
  // Les annonces brouillon/refusées/suspendues ne sont jamais affichées publiquement.
  const publicStatuses = new Set(['published']);
  const rows = (data || []).filter(item => {
    const status = normalize(item.status || item.statut || '');
    return publicStatuses.has(status);
  });
  const ids = rows.map(item => item.id);
  const photosByListing = {};

  if (ids.length) {
    const { data: photos, error: photoError } = await db
      .from('listing_photos')
      .select('*')
      .in('listing_id', ids);

    if (photoError) {
      window.plIssue?.('photos',photoError);console.error('Chargement des photos :', photoError);
    } else {
      (photos || []).sort((a,b)=>(a.sort_order||0)-(b.sort_order||0)).forEach(photo => {
        if (!photosByListing[photo.listing_id]) {
          photosByListing[photo.listing_id] = [];
        }

        const path = photo.storage_path || photo.path;

        if (path) {
          const { data: urlData } = db.storage
            .from('listing-photos')
            .getPublicUrl(path);

          photosByListing[photo.listing_id].push(
            urlData.publicUrl
          );
        } else if (photo.url || photo.image_url) {
          photosByListing[photo.listing_id].push(
            photo.url || photo.image_url
          );
        }
      });
    }
  }

  const owners=[...new Set(rows.map(r=>r.seller_id).filter(Boolean))];
  const plus=new Set();
  if(owners.length)try{
    await Promise.all(Array.from({length:Math.ceil(owners.length/100)},async(_,i)=>{
      const r=await db.rpc('pl_plus_badges',{p_ids:owners.slice(i*100,i*100+100)});
      if(Array.isArray(r.data))r.data.forEach(id=>plus.add(id));
    }));
  }catch{}
  let badges={};const ambassadors=new Set();
  if(owners.length){
    try{
      const {data}=await db.rpc('pl_ambassador_info',{p_ids:owners});
      for(const id of data?.verified||[]) ambassadors.add(id);
    }catch{ /* Une erreur de badge ne doit pas masquer les annonces. */ }
  }
  if(owners.length)try{const r=await db.rpc('pl_badges',{p_ids:owners});if(!r.error)badges=r.data||{}}catch{}
  listings = rows.map(item => ({
    tech:item,badge:badges[item.seller_id],plus:plus.has(item.seller_id),
    ambassador: ambassadors.has(item.seller_id),
    id: String(item.id),
    wanted: item.listing_kind === 'wanted',
    urgentUntil:item.urgent_until,
    title: item.title || '',
    category: item.category || '',
    brand: item.brand || '',
    model: item.model || item.model_number || item.reference || '',
    price: Number(item.price || 0),
    state: item.state || item.condition || '',
    city: item.city || '',
    postalCode: item.postal_code || item.postalCode || '',
    department: item.department || '',
    description: item.description || '',
    phone: item.phone || '',
    hidePhone:
      item.hide_phone === true ||
      item.hidePhone === true,
    sellerId: item.seller_id || item.user_id || '',
    seller: item.seller_name || 'Membre Place Local',
    pro:badges[item.seller_id]==='pro'||ambassadors.has(item.seller_id),
    date: item.created_at || '',
    boostedUntil: item.boosted_until || null,
    images: photosByListing[item.id] || []
  }));

  // Une seule source de données pour l’accueil (« Annonces récentes »)
  // et la page « Les annonces » : uniquement les annonces publiques publiées
  // (avec les annonces personnelles conservées dans l’espace du vendeur).
  $('#retryAds')?.remove();
  window.placeLocaleListings = listings;window.plCompareSync?.();

  if (document.body.classList.contains('page-detail')) {
    renderListingDetail();
  } else if (document.body.classList.contains('page-favorites')) {
    showFavorites();
  } else {
    render();
    if(location.hash==='#annonces'){
      try{
        const saved=JSON.parse(sessionStorage.getItem('pl-results'));
        if(saved?.path===location.pathname+location.search){
          sessionStorage.removeItem('pl-results');
          requestAnimationFrame(()=>scrollTo({top:saved.y,behavior:'instant'}));
        }
      }catch{}
    }
  }
}

/* ICÔNES */

function applianceIcon(item) {
  const title = normalize(item?.title || '');
  const pictogram = /grille[ -]?pain|toaster/.test(title)
    ? '<path d="M17 25V15C8 3 39 2 34 15v10M31 25V15C26 4 56 3 48 15v10" fill="#ffce96"/><rect x="7" y="24" width="50" height="28" rx="8" fill="#fff"/><path d="M16 31h30M15 52v4m34-4v4"/><circle cx="47" cy="42" r="4" fill="#ff8b38"/>'
    : /air[ -]?fryer|friteuse/.test(title)
    ? '<rect x="13" y="6" width="38" height="50" rx="12" fill="#fff"/><path d="M14 25h36M21 34h22v12H21z" fill="#ffce96"/><circle cx="32" cy="16" r="4" fill="#ff8b38"/><rect x="29" y="31" width="6" height="18" rx="3" fill="#fff"/>'
    : /fromagere|yaourtiere/.test(title)
    ? '<path d="M10 36V23Q10 13 32 13T54 23V36M26 13V9h12v4" fill="#fff"/><path d="M7 36h50v10q0 6-7 6H14q-7 0-7-6Z" fill="#ffce96"/><path d="M16 36V23h12v13m8 0V23h12v13"/><circle cx="32" cy="44" r="3" fill="#fff"/>'
    : '';
  if (pictogram) return '<svg viewBox="0 0 64 64" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">'+pictogram+'</svg>';
  return '<svg viewBox="0 0 64 64" aria-hidden="true"><rect x="14" y="7" width="36" height="50" rx="5" fill="none" stroke="currentColor" stroke-width="2.4"/><circle cx="32" cy="35" r="12" fill="none" stroke="currentColor" stroke-width="2.4"/><circle cx="22" cy="15" r="1.7" fill="currentColor"/><path d="M29 15h13" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';
}

function pinIcon() {
  return '<svg class="location-pin-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M19 10c0 5-7 10-7 10S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2.3"/></svg>';
}

/* AFFICHAGE DES ANNONCES */

function ambassadorBadge(item){
  if(item.plus)return '<span style="display:inline-block;font:700 12px system-ui;border-radius:12px;padding:5px 9px;margin:5px 4px 5px 0;background:#ffead2;color:#773201">★ Membre Place Local +</span>'+ambassadorBadge({...item,plus:false});
  if(!item.ambassador&&['verified','pro'].includes(item.badge))return '<span style="display:inline-block;font:700 12px system-ui;border-radius:9px;padding:6px 9px;margin:6px 0;background:#e6f4f0;color:#12534a">'+(item.badge==='pro'?'◆ Professionnel':'✓ Particulier vérifié')+'</span>';
  return item.ambassador ? '<span title="Statut Ambassadeur confirmé par Place Local" style="display:inline-flex;align-items:center;gap:5px;flex-wrap:wrap;max-width:100%;margin:5px 0;padding:5px 9px;border-radius:12px;background:#fff0df;color:#1b1917;font:700 12px/1.3 system-ui;text-transform:none;letter-spacing:normal">Ambassadeur Place Local <span style="display:inline-flex;align-items:center;gap:4px;color:#823800"><i aria-hidden="true" style="font:800 12px/17px system-ui;text-align:center;width:17px;border-radius:50%;background:#ff810a;color:#151515">✓</i> Vérifié</span></span>' : '';
}
window.plAmbassadorBadge=ambassadorBadge;
function deviceLabel(item){
  const title=item.title.trim() || item.category || 'Électroménager';
  const brand=String(item.brand||'').trim();if(/^(toutes marques|peu importe|autre|sans marque)$/i.test(brand))return title;
  return brand && !normalize(title).includes(normalize(brand)) ? title+' '+brand : title;
}
function listingAmount(item) {
  const amount=Number(item.price||0).toLocaleString('fr-FR')+' €';
  return item.wanted ? 'Budget maximal '+amount : amount;
}
function emptyListingsMessage() {
  const empty = $('#emptyState');

  if (!empty) return;

  const heading = $('h3', empty);
  const paragraph = $('p', empty);

  if (heading) {
    heading.textContent = listings.length
      ? 'Aucune annonce ne correspond à votre recherche'
      : 'Aucune annonce pour le moment';
  }

  if (paragraph) {
    paragraph.textContent = listings.length
      ? 'Essayez un autre mot-clé ou élargissez la zone.'
      : 'Les annonces publiées par les membres apparaîtront ici dès leur mise en ligne.';
  }
}

function isUrgent(item){return item.wanted && Date.parse(item.urgentUntil)>Date.now()}
function urgentStamp(item){return isUrgent(item)?'<span class="pl-urgent">URGENT</span>':''}
let urgentTimer;
function activeBoost(item) {
  return Date.parse(item.boostedUntil) > Date.now();
}

// La sélection reste indépendante des filtres du catalogue.
function createMoments(){
  const section=$('#offres-du-moment');
  if(!section)return null;
  const track=$('#momentTrack');
  const controls=$('.moment-controls',section);
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  let offers=[],timer,expires,paused=false,hover=false,lastView='';
  function pages(){
    const size=step();
    return size ? 1+Math.round((track.scrollWidth-track.clientWidth)/size) : 1;
  }
  function step(){
    return track.children.length>1 ? track.children[1].offsetLeft-track.children[0].offsetLeft : 0;
  }
  function position(){
    return Math.min(pages()-1,Math.max(0,Math.round(track.scrollLeft/(step()||1))));
  }
  function counter(){
    $('#momentPosition').textContent=(position()+1)+' / '+pages();
  }
  function move(delta){
    const target=(position()+delta+pages())%pages();
    track.scrollTo({left:step()*target,behavior:reduce.matches?'instant':'smooth'});
  }
  function schedule(){
    clearInterval(timer);
    if(offers.length>1 && !reduce.matches && !paused && !hover && !document.hidden){
      timer=setInterval(()=>move(1),5500);
    }
  }
  function stop(){paused=true;schedule();}
  controls.addEventListener('click',event=>{
    const button=event.target.closest('[data-step]');
    if(button){stop();move(Number(button.dataset.step));}
  });
  section.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse'){hover=true;schedule();}});
  section.addEventListener('pointerleave',()=>{hover=false;schedule();});
  section.addEventListener('focusin',stop);
  track.addEventListener('touchstart',stop,{passive:true});
  track.addEventListener('scroll',counter,{passive:true});
  window.addEventListener('resize',counter);
  reduce.addEventListener?.('change',schedule);
  // La publication Realtime n'est pas nécessaire au rafraîchissement du carrousel.
  let checking=false, nextCheck=0, deferredCheck;
  async function checkBoosts(){
    if(!db||checking||document.hidden)return;
    clearTimeout(deferredCheck);
    const delay=nextCheck-Date.now();
    if(delay>0 && delay<=5000){
      deferredCheck=setTimeout(checkBoosts,delay);
      return;
    }
    checking=true;
    nextCheck=Date.now()+5000;
    try{
      const {data,error}=await db.from('listings').select('id,boosted_until')
        .eq('status','published').gt('boosted_until',new Date().toISOString());
      if(error)throw error;
      if(!Array.isArray(data))throw new TypeError('Invalid listings response');
      const current=new Map(offers.map(item=>[item.id,item.boostedUntil]));
      if(data.length!==current.size||data.some(item=>current.get(String(item.id))!==item.boosted_until)){
        await loadListings();
      }
    }catch(error){
      // Conserver les dernières offres. Le prochain contrôle reste actif.
      window.plIssue?.('ads',error,'promise');
    }finally{checking=false;}
  }
  setInterval(checkBoosts,45000);
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden){update();checkBoosts();}
    schedule();
  });
  window.addEventListener('pageshow',event=>{if(event.persisted)checkBoosts();});
  track.addEventListener('click',e=>{
    const fav=e.target.closest('[data-fav]');
    if(fav)toggleFavorite(fav.dataset.fav);
  });
  function update(){
    clearTimeout(expires);
    const next=listings.filter(activeBoost);
    if(next.length){
      const delay=Math.min(...next.map(item=>Date.parse(item.boostedUntil)))-Date.now();
      expires=setTimeout(()=>render(),Math.max(20,Math.min(delay+20,2147483647)));
    }
    const view=JSON.stringify(next);
    if(view!==lastView){
      lastView=view;
      offers=next;
      section.hidden=false;
      section.classList.toggle('has-moments',offers.length>0);
      controls.hidden=offers.length<2;
      track.classList.toggle('pair',offers.length>2);
      $('#momentNote').textContent=offers.length?'Annonces sponsorisées':'Votre annonce ici dès 2,99 € pour 7 jours.';
      track.innerHTML=offers.map(item=>{
        const title=escapeHTML(item.title);
        const photo=item.images[0];
        return `<article class="moment-card">${flagButton(item)}
          <a href="${window.plSEO?.[item.id]||'annonce.html?id='+encodeURIComponent(item.id)}">
            <div class="moment-photo">${photo?'<img alt="'+title+'" decoding="async" src="'+escapeHTML(photo)+'">':applianceIcon(item)}</div>
            <div class="moment-copy">
              <small>${item.wanted?'Demande · ':''}${escapeHTML(item.category)}${item.pro?' · Pro':''}</small>
              <h3>${title}</h3>
              <strong>${listingAmount(item)}</strong>
              <span>${pinIcon()} ${escapeHTML(item.city)} ${escapeHTML(item.postalCode)}</span>
            </div>
          </a>
          <button class="favorite-btn" type="button" data-fav="${escapeHTML(item.id)}"></button>
        </article>`;
      }).join('');
      track.scrollLeft=0;
      counter();
      schedule();
    }
    for(const button of $$('[data-fav]',track)){
      const saved=favorites.includes(button.dataset.fav);
      button.classList.toggle('active',saved);
      button.textContent=saved?'♥':'♡';
      button.setAttribute('aria-pressed',String(saved));
      button.setAttribute('aria-label',saved?'Retirer des favoris':'Ajouter aux favoris');
    }
  }
  return update;
}
const renderMoments=createMoments();

const kindTabs=[...document.querySelectorAll('#plKinds button')];
const facets={q:'searchInput',lieu:'locationInput',categorie:'categoryFilter',etat:'stateFilter',departement:'departmentFilter',min:'priceMin',max:'priceMax',vendeur:'sellerTypeFilter',distance:'distanceFilter',tri:'sortSelect',marque:'plBrand'};
function searchFields(){
  const fields=Object.entries(facets).map(([k,id])=>[k,document.getElementById(id)]);
  for(const field of document.querySelectorAll('#filters .pl-spec [name]'))fields.push([field.name,field]);
  return fields.filter(([,el])=>el);
}
function criteriaParams(){
  const params=new URLSearchParams();
  for(const [key,el] of searchFields()){
    let value=el.type==='checkbox'?(el.checked?'1':''):el.value.trim();
    if(key==='tri'&&value==='recent')continue;
    if(key==='tri'&&value==='nearest')value='proximite';
    if(key==='lieu'&&selectedSearchCity?.gps)continue;
    if(value)params.set(key,value);
  }
  if(selectedSearchCity?.postalCode)params.set('cp',selectedSearchCity.postalCode);
  if(selectedSearchCity&&!selectedSearchCity.gps&&!params.has('distance'))params.set('distance','');
  if(resultKind)params.set('type',resultKind==='wanted'?'recherche':'vente');
  return params;
}
function restoreCriteria(){
  const params=new URLSearchParams(location.search);
  for(const [key,el] of searchFields()){
    if(!params.has(key))continue;
    const value=params.get(key);
    if(el.type==='checkbox')el.checked=value==='1';
    else el.value=key==='tri'&&value==='proximite'?'nearest':value;
  }
}
function syncSearch(){
  if(!['/annonces.html','/recherche.html'].includes(location.pathname))return;
  const url=new URL(location.href);
  url.search=criteriaParams().toString();
  history.replaceState(history.state,'',url);
  searchRobots();
}
function searchRobots(){
  if(!['/annonces.html','/recherche.html'].includes(location.pathname))return;
  if(!location.search){document.getElementById('filter-index')?.remove();return}
  if(!document.head.querySelector('meta[name=robots]')){
    const tag=document.createElement('meta');
    tag.id='filter-index';tag.name='robots';tag.content='noindex,follow';document.head.append(tag);
  }
}
function rememberResults(id){
  if(!$('#listingGrid'))return;
  try{
    const url=new URL(location.href);
    if(['/', '/annonces.html','/recherche.html'].includes(url.pathname))url.search=criteriaParams().toString();
    sessionStorage.setItem('pl-results',JSON.stringify({id,path:url.pathname+url.search,y:scrollY,at:Date.now()}));
  }catch{}
}
function backToResults(id){
  try{
    const saved=JSON.parse(sessionStorage.getItem('pl-results'));
    const url=new URL(saved.path,location.origin);
    if(url.origin===location.origin&&saved.id===id&&Date.now()-saved.at<3600000&&
      /^\/(?:annonces\.html|recherche\.html|(?:[a-z-]+-occasion|pieces-detachees|electromenager-reconditionne|pros)\/(?:[a-z0-9-]+\/)?)?$/.test(url.pathname)&&
      document.referrer&&new URL(document.referrer).origin===location.origin)return url.pathname+url.search+'#annonces';
  }catch{}
  return '/annonces.html';
}
document.addEventListener('click',event=>{
  const card=event.target.closest('#listingGrid [data-id],#wantedGrid [data-id]');
  if(card&&!event.target.closest('button'))rememberResults(card.dataset.id);
},true);
let initialArea=new URLSearchParams(location.search).get("tri")==="proximite" && !new URLSearchParams(location.search).has("type");
let resultKind=kindTabs.length?(new URLSearchParams(location.search).get('type')==='recherche'?'wanted':'sale'):null;
function pickResults(kind,refresh=true){
  resultKind=kind;
  for(const tab of kindTabs){
    const active=tab.dataset.kind===kind;
    tab.tabIndex=active?0:-1;
    tab.setAttribute('aria-selected',String(active));
    if(active)$('#listingGrid').setAttribute('aria-labelledby',tab.id);
  }
  if(refresh){
    initialArea=false;
    const url=new URL(location.href);
    url.searchParams.set('type',kind==='wanted'?'recherche':'vente');
    history.replaceState(history.state,'',url);
    syncSearch();render();
  }
}
kindTabs.forEach((tab,i)=>{
  tab.onclick=()=>pickResults(tab.dataset.kind);
  tab.onkeydown=e=>{
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
    e.preventDefault();
    const next=kindTabs[e.key==='Home'?0:e.key==='End'?1:1-i];
    next.focus();next.click();
  };
});
if(kindTabs.length)pickResults(resultKind,false);
function render() {
  renderMoments?.();
  updateNearby();
  const grid = $('#listingGrid');

  if (!grid) return;

  const family=text=>normalize(text).replace(/\b(?:machines? a laver|lave[ -]?linges?)\b/g,'lave linge');
  const q = family($('#searchInput')?.value || '').trim();
  const loc = normalize($('#locationInput')?.value || '');
  const cat = $('#categoryFilter')?.value || '';
  const state = $('#stateFilter')?.value || '';
  const dep = $('#departmentFilter')?.value || '';

  const minPrice = !$('#priceMin')?.value
    ? null
    : Number($('#priceMin')?.value);

  const maxPrice = !$('#priceMax')?.value
    ? null
    : Number($('#priceMax')?.value);

  const sellerType = $('#sellerTypeFilter')?.value || '';
  const radius = $('#distanceFilter')?.value || '';
  const sort = $('#sortSelect')?.value || 'recent';

  const distances=new Map();
  if(selectedSearchCity){
    for(const item of listings){
      const city=resolveCity(item.city,item.postalCode);
      if(city)distances.set(item.id,distanceKm(selectedSearchCity,city));
    }
  }
  if(initialArea && resultKind && selectedSearchCity && distances.size){
    initialArea=false;
    const closest=listings.filter(x=>distances.has(x.id)).sort((a,b)=>distances.get(a.id)-distances.get(b.id)||Number(a.wanted)-Number(b.wanted))[0];
    pickResults(closest.wanted?'wanted':'sale',false);
  }
  let results = listings.filter(item =>
    (window.plDeviceMatch?.(item)??true) && (window.plMatch?.(item)??true) &&

    (!q || family([
      item.title,
      item.brand,
      item.category,
      item.description
    ].join(' ')).includes(q)) &&
    (!loc || selectedSearchCity || normalize([
      item.city,
      item.postalCode,
      item.department
    ].join(' ')).includes(loc)) &&
    (!cat || item.category === cat) &&
    (!state || item.state === state) &&
    (!dep || item.department === dep) &&
    (minPrice === null || item.price >= minPrice) &&
    (maxPrice === null || item.price <= maxPrice) &&
    (!sellerType ||
      (sellerType === 'pro' ? item.pro : !item.pro)) &&
    (!selectedSearchCity || !radius || distances.get(item.id)<=Number(radius))
  );

  searchRobots();
  if(kindTabs.length){
    const sales=results.filter(x=>!x.wanted).length;
    $('#plSale').textContent='À vendre · '+sales;
    $('#plWanted').textContent='Demandes d’achat · '+(results.length-sales);
    results=results.filter(x=>x.wanted===(resultKind==='wanted'));
  }
  clearTimeout(urgentTimer);
  const nearest=results.filter(isUrgent).reduce((min,x)=>Math.min(min,Date.parse(x.urgentUntil)),Infinity);
  if(Number.isFinite(nearest))urgentTimer=setTimeout(render,Math.max(30,Math.min(2147483647,nearest-Date.now()+10)));
  results.sort((a,b) => {
    if(sort==='nearest'&&selectedSearchCity){
      const gap=(distances.get(a.id)??Infinity)-(distances.get(b.id)??Infinity);
      if(gap)return gap;
    }
    if(isUrgent(a)!==isUrgent(b))return isUrgent(a)?-1:1;
    const aBoosted = activeBoost(a);
    const bBoosted = activeBoost(b);
    if (aBoosted !== bBoosted) return aBoosted ? -1 : 1;
    if (sort === 'priceAsc') return a.price - b.price;
    if (sort === 'priceDesc') return b.price - a.price;
    if(selectedSearchCity){
      const delta=(distances.get(a.id)??Infinity)-(distances.get(b.id)??Infinity);
      if(delta)return delta;
    }
    return new Date(b.date) - new Date(a.date);
  });

  const wantedGrid=$('#wantedGrid');
  const requests=wantedGrid?results.filter(item=>item.wanted):[];
  if(wantedGrid)results=results.filter(item=>!item.wanted);

  const count = $('#resultsCount');

  if (count) {
    count.setAttribute('role','status');
    count.textContent=results.length+' '+(resultKind==='wanted'?'demande':'vente')+(results.length>1?'s':'');
  }

  $('#emptyState')?.classList.toggle(
    'hidden',
    results.length > 0
  );

  emptyListingsMessage();
  if(resultKind && !results.length && !listings.some(x=>x.wanted===(resultKind==='wanted'))){
    const title=$('#emptyState h3'), text=$('#emptyState p');
    if(title)title.textContent=resultKind==='wanted'?'Aucune recherche publiée pour le moment':'Aucun appareil en vente pour le moment';
    if(text)text.textContent=resultKind==='wanted'?'Les demandes des membres apparaîtront ici.':'Les appareils proposés par les membres apparaîtront ici.';
  }
  if(selectedSearchCity && !results.length && radius && $('#emptyState p')){
    $('#emptyState p').textContent='Aucun résultat dans un rayon de '+radius+' km. Élargissez la distance ou choisissez toute la région.';
  }

  window.plEmpty?.(results.length);
  const renderCards = items => items.map(item => {
    const photo = item.images?.[0] || '';
    const isFav = favorites.includes(String(item.id));

    return `<article class="listing-card" data-id="${escapeHTML(item.id)}" aria-label="${escapeHTML(item.title)}">
      <div class="pl-card-meta">
        <span class="pl-author">
          <span class="pl-face"><img class="pl-avatar" width="30" height="30" alt="" hidden data-avatar="${escapeHTML(item.sellerId||'')}"></span>
          <b data-handle-for="${escapeHTML(item.sellerId||'')}">Membre Place Local</b>
        </span>
        ${urgentStamp(item)}
        ${cardDate(item.date)}
      </div>
      <div class="listing-photo" style="position:relative">
        ${flagButton(item)}
        ${photoPicker(item)}
        ${photo
          ? `<img src="${escapeHTML(photo)}" alt="${escapeHTML(deviceLabel(item))}" decoding="async" loading="lazy">`
          : `<div class="photo-placeholder">${applianceIcon(item)}</div>`}

        ${activeBoost(item) ? '<span class="listing-boost-badge">BOOSTÉE</span>' : ''}


        <button class="favorite-btn ${isFav ? 'active' : ''}"
          data-fav="${escapeHTML(item.id)}"
          aria-label="Ajouter aux favoris">
          ${isFav ? '♥' : '♡'}
        </button>
      </div>

      <div class="listing-info">
        ${ambassadorBadge(item)}
        <div class="listing-category">
          ${item.pro?'Pro · ':''}${escapeHTML(item.category)}${item.brand?' · '+escapeHTML(item.brand):''}
        </div>

        <h3><a href="${window.plSEO?.[item.id]||'annonce.html?id='+encodeURIComponent(item.id)}">${item.wanted?'Demande · ':''}${escapeHTML(item.title)}</a></h3>

        <div class="listing-price">
          ${listingAmount(item)}
        </div>

        <div class="listing-details">
          <span>
            ${pinIcon()}
            ${escapeHTML(item.city)}
            ${item.postalCode ? '(' + escapeHTML(item.postalCode) + ')' : ''}
            ${distances.has(item.id)?'<b class="km"> · '+(distances.get(item.id)<1?'&lt; 1':Math.round(distances.get(item.id)))+' km</b>':''}
          </span>
          <span class="listing-state">${escapeHTML(item.state)}</span>
        </div>
        ${window.plTags?.(item)||''}${window.plCompare?.(item)||''}
      </div>
    </article>`;
  }).join('');

  grid.innerHTML=renderCards(wantedGrid?results.slice(0,4):results);
  if(wantedGrid){
    wantedGrid.innerHTML=renderCards(requests.slice(0,4));
    $('#wantedCount').textContent=requests.length+' demande'+(requests.length>1?'s':'');
    $('#wantedNearTitle').textContent=$('#nearTitle').textContent;
    $('#wantedEmpty').hidden=!!requests.length;
    $('#wantedEmpty span').textContent=listings.some(x=>x.wanted)?'Aucune recherche avec ces critères.':'Aucune recherche pour le moment.';
    if(!results.length && $('#emptyState h3'))$('#emptyState h3').textContent=listings.some(x=>!x.wanted)?'Aucune vente avec ces critères.':'Aucune vente pour le moment.';
  }

  const cards=grid.closest('#annonces')||grid;
  hydrateAuthors(cards);
  updateAccountInterface();
}

/* MODALES */

function showModal(html) {
  const content = $('#modalContent');
  const backdrop = $('#modalBackdrop');

  if (!content || !backdrop) return;

  content.innerHTML = html;
  backdrop.classList.remove('hidden');
  document.body.style.overflow = 'hidden';
}

function closeModal() {
  $('#modalBackdrop')?.classList.add('hidden');
  document.body.style.overflow = '';
}

/* DÉTAIL D'UNE ANNONCE */

function openDetail(id) {
  rememberResults(id);
  // Une annonce possède sa propre URL partageable, comme sur Leboncoin.
  location.href = window.plSEO?.[id] || `annonce.html?id=${encodeURIComponent(id)}`;
}

function flagSVG(){
  return '<svg aria-hidden="true" viewBox="0 0 24 24" style="width:18px;height:18px;vertical-align:middle;flex:none" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 21V4c5-4 9 4 15 0v11c-6 4-10-4-15 0"/></svg>';
}
const cardCalendar = new Intl.DateTimeFormat('fr-FR',{day:'numeric',month:'short',timeZone:'Europe/Paris'});
function cardDate(value){
  if(!value)return '';
  const d=new Date(value);
  return Number.isNaN(d.getTime())?'':'<time datetime="'+d.toISOString()+'">'+cardCalendar.format(d)+'</time>';
}
function photoPicker(item){
  if(!item.images || item.images.length<2)return '';
  return '<button class="pl-photos" type="button" data-position="0" aria-label="Photo suivante, 1 sur '+item.images.length+'"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="6" width="18" height="15" rx="3"/><circle cx="12" cy="13" r="4"/><path d="M8 6l2-3h4l2 3"/></svg><span aria-live="polite">1/'+item.images.length+'</span></button>';
}
function flagButton(item){
  if(authSession?.user.id===item.sellerId)return '';
  return `<button type="button" class="pl-flag" data-report="${escapeHTML(item.id)}" title="Signaler cette annonce" aria-label="Signaler ${item.wanted?'la recherche':'la vente'} – ${escapeHTML(item.title)}">${flagSVG()}</button>`;
}
const plStyles=document.createElement('style');
plStyles.textContent=`
.pl-urgent{display:inline-block;background:#c61424;color:white;padding:5px 9px;border-radius:20px;font:bold 11px/1.2 system-ui;letter-spacing:.04em}
.listing-badge:has(.pl-urgent){padding:0!important;background:transparent!important}
body button.pl-flag{position:absolute;bottom:9px;right:9px;display:grid;place-items:center;min-width:40px;height:40px;padding:0;border:1px solid #0001;background:#fff;color:#222;border-radius:50%;box-shadow:0 2px 6px #0001;cursor:pointer;z-index:3}
body button.pl-flag:is(:hover,:focus-visible){color:#ae3d00;background:#fff1e5;outline:2px solid #ff7100}
#detailReport{display:flex;align-items:center;justify-content:center;gap:8px}
body img.pl-avatar{width:56px;height:56px;display:block;border-radius:50%;object-fit:cover;margin:8px 0}
body .conversation-row img.pl-avatar{width:34px;height:34px;flex:none;margin:0 8px 0 0}
body img.pl-avatar[hidden]{display:none}
body main .pl-card-meta{min-width:0}
body main .pl-card-meta .pl-author{display:flex;align-items:center;gap:7px;min-width:0;max-width:100%;flex:1}
body .pl-author b{font:650 13px/1.3 system-ui;letter-spacing:0;text-transform:none;color:#302b25;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
body .pl-face{display:block;flex:0 0 30px;height:30px;border-radius:50%;background:#ffead8;overflow:hidden;box-shadow:0 0 0 1px #eddbca}
body .pl-face img.pl-avatar{width:30px;height:30px;margin:0;object-fit:cover}
body .pl-card-meta time{flex:none}
@media(max-width:540px){body .pl-author b{font-size:12px}body main .pl-card-meta .pl-author{gap:4px;flex-basis:100%}}
#plKinds{display:flex;gap:4px;padding:5px;border:1px solid #ddd;background:#fff;border-radius:18px;margin:18px 0;width:min(100%,400px)}
#plKinds button{flex:1;min-width:0;padding:12px 0;border:none;border-radius:13px;line-height:1.35;font-family:inherit;font-weight:750;font-size:15px;cursor:pointer;color:#292929;background:transparent}
#plKinds [aria-selected=true]{background:#ff790e;color:#191919}
#plKinds [aria-selected=false]:hover{background:#fff0df}
`;
document.head.append(plStyles);
document.addEventListener('click',event=>{
  const trigger=event.target.closest('button[data-report]');
  if(!trigger)return;
  event.preventDefault();event.stopPropagation();
  const item=listings.find(x=>x.id===trigger.dataset.report);
  if(item&&!document.querySelector('.listing-report'))showReport(item,trigger);
},true);
function showReport(item,trigger){
    const dialog = document.createElement('dialog');
    dialog.className = 'listing-report';
    dialog.setAttribute('aria-labelledby','reportTitle');
    dialog.innerHTML = `
      <header><h2 id="reportTitle">Signaler ${item.wanted?"la recherche":"la vente"}</h2><button type="button" aria-label="Fermer">×</button></header>
      <div style="font-weight:700;overflow-wrap:anywhere;margin-bottom:14px">${escapeHTML(item.title)}</div><form id="reportListingForm">
        <label>Raison du signalement
          <select name="reason" required>
            <option value="">Choisir une raison</option>
            <optgroup label="Sécurité et fraude">
              <option>Arnaque ou demande de paiement suspecte</option>
              <option>${item.wanted?'Usurpation d’identité ou faux acheteur':'Usurpation d’identité ou faux vendeur'}</option>
              <option>Produit volé ou contrefait</option>
              <option>Appareil dangereux ou rappelé</option>
            </optgroup>
            <optgroup label="Informations incorrectes">
              <option>${item.wanted?'Budget trompeur':'Prix trompeur'}</option><option>État ou description mensongère</option>
              <option>Photos trompeuses ou copiées</option><option>Mauvaise catégorie ou localisation</option>
              <option>${item.wanted?'Recherche déjà satisfaite':'Produit déjà vendu ou indisponible'}</option>
            </optgroup>
            <optgroup label="Règles de publication">
              <option>Annonce en double ou publicité abusive</option><option>Produit interdit ou hors sujet</option>
              <option>Contenu offensant ou discriminatoire</option><option>Données personnelles exposées</option>
              <option>Vendeur professionnel non déclaré</option>
            </optgroup>
            <option>Autre problème</option>
          </select>
        </label>
        <label>Détails<textarea name="details" rows="4" required minlength="50" maxlength="1500" placeholder="Décrivez les faits qui vous semblent anormaux." aria-describedby="reportLength"></textarea></label>
        <small id="reportLength">50 caractères minimum</small>
        <label>Photos facultatives<input name="photos" type="file" accept="image/jpeg,image/png,image/webp" multiple></label>
        <small>3 photos maximum, 10 Mo chacune. Seule la modération pourra les consulter. Masquez vos informations personnelles.</small>
        <p role="status"></p>
        <button class="btn btn-primary" type="submit">Envoyer le signalement</button>
      </form>`;
    document.body.append(dialog);
    const form = dialog.querySelector('form');
    const close = dialog.querySelector('header button');
    const {details,photos,reason} = form.elements;
    const message = form.querySelector('p');
    const send = form.querySelector('button');
    close.onclick = () => dialog.close();
    dialog.onclose = () => {dialog.remove(); trigger?.focus();};
    details.oninput = () => {
      const n = [...details.value.trim()].length;
      details.setCustomValidity(n<50?'Saisissez au moins 50 caractères.':'');
      form.querySelector('small').textContent = n<50 ? 'Encore '+(50-n)+' caractères minimum' : n+' / 1 500 caractères';
    };
    photos.onchange = () => {
      const invalid = photos.files.length>3 || Array.from(photos.files).some(f=>f.size>10000000 || !['image/jpeg','image/png','image/webp'].includes(f.type));
      message.textContent = invalid ? 'Choisissez jusqu’à 3 images JPG, PNG ou WebP de 10 Mo maximum chacune.' : '';
      photos.setCustomValidity(message.textContent);
    };
    if (!authSession?.user) {
      form.innerHTML='<p>Connectez-vous pour transmettre votre signalement à la modération.</p><a class="btn btn-primary" href="connexion.html">Se connecter</a>';
    } else if (item.sellerId===authSession.user.id) {
      form.innerHTML='<p>Cette annonce vous appartient. Vous pouvez la gérer depuis votre compte.</p><a class="btn btn-primary" href="mon-compte.html#annonces">Mes annonces</a>';
    }
    dialog.showModal();
    form.onsubmit = async event => {
      event.preventDefault();
      if(send.disabled) return;
      details.oninput();
      photos.onchange();
      if(!form.reportValidity()) return;
      const files = Array.from(photos.files);
      const payload = {p_listing_id:item.id,p_reason:reason.value,p_details:details.value.trim(),p_photos:[]};
      send.disabled = close.disabled = true;
      dialog.oncancel = e=>e.preventDefault();
      message.textContent='Envoi en cours…';
      try {
        for(const file of files) payload.p_photos.push(await reportPhoto(file));
        const {error} = await db.rpc('pl_report_listing',payload);
        if(error) throw error;
        form.innerHTML='<p role="status">Merci, votre signalement a été transmis à la modération.</p><button class="btn btn-primary" type="button">Terminer</button>';
        form.querySelector('button').onclick=()=>dialog.close();
        form.querySelector('button').focus();
      } catch(error) {
        message.textContent = /^(Vous avez déjà|Trop de signalements|Annonce indisponible|Photo illisible)/.test(error.message) ? error.message : 'Envoi impossible. Vérifiez votre connexion et réessayez.';
      } finally {
        send.disabled = close.disabled = false;
        dialog.oncancel=null;
      }
    };
}

const photoCache=new Map(), authorCache=new Map(), authorPending=new Map();
async function hydrateAuthors(root){
  if(!db||!root)return;
  const labels=[...root.querySelectorAll('[data-handle-for]')];
  if(!labels.length)return;
  const ids=[...new Set(labels.map(x=>x.dataset.handleFor).filter(Boolean))];
  const pending=ids.map(id=>authorPending.get(id)).filter(Boolean);
  const fresh=ids.filter(id=>!authorPending.has(id)&&!authorCache.has(id));
  for(let i=0;i<fresh.length;i+=50){
    const batch=fresh.slice(i,i+50);
    const task=Promise.resolve().then(async()=>{
      const {data,error}=await db.rpc('pl_listing_handles',{p_ids:batch});
      if(error||!data)return;
      for(const id of batch)if(typeof data[id]==='string'&&data[id])authorCache.set(id,data[id]);
    }).catch(()=>{}).finally(()=>batch.forEach(id=>authorPending.delete(id)));
    pending.push(task);batch.forEach(id=>authorPending.set(id,task));
  }
  window.plShowPhotos(root);
  await Promise.all(pending);
  for(const node of labels){
    const handle=authorCache.get(node.dataset.handleFor);
    if(handle&&node.isConnected)node.title=node.textContent='@'+handle;
  }
}
window.addEventListener('pageshow',event=>{
  if(event.persisted){photoCache.clear();authorCache.clear();hydrateAuthors(document.getElementById('annonces'))}
});
function ensurePresets(){
  if(document.querySelector('link[href*="portraits.css"]'))return;
  const css=document.createElement('link');css.rel='stylesheet';css.href='/assets/portraits.css?v=8';document.head.append(css);
}
window.plShowPhotos=async root=>{
  if(!db||!root)return;
  const imgs=[...root.querySelectorAll('img[data-avatar]')];
  const ids=[...new Set(imgs.map(el=>el.dataset.avatar).filter(id=>id&&!photoCache.has(id)))];
  try{
    for(let i=0;i<ids.length;i+=20){
      const batch=ids.slice(i,i+20);
      const {data,error}=await db.from('pl_avatars').select('user_id,jpeg,preset').in('user_id',batch);
      if(error)continue;
      batch.forEach(id=>photoCache.set(id,null));
      for(const row of data||[])photoCache.set(row.user_id,row);
    }
    for(const img of imgs){
      const picture=photoCache.get(img.dataset.avatar);
      const monster=()=>{ensurePresets();img.onerror=null;img.dataset.monster=picture?.preset??0;img.src='data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'};
      if(picture?.jpeg){delete img.dataset.monster;img.onerror=monster;img.src='data:image/jpeg;base64,'+picture.jpeg}
      else monster();
      img.hidden=false;
    }
  }catch{ /* Une photo indisponible ne doit pas bloquer les annonces. */ }
};
async function reportPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src=url;
    await img.decode();
    const canvas=document.createElement('canvas');
    const scale=Math.min(1,1280/Math.max(img.naturalWidth,img.naturalHeight));
    canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));
    canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#fff';
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(img,0,0,canvas.width,canvas.height);
    for(const quality of [.8,.6,.4,.25]){
      const jpeg=canvas.toDataURL('image/jpeg',quality).split(',')[1];
      if(jpeg && jpeg.length<530000)return jpeg;
    }
    throw Error();
  } catch {
    throw Error('Photo illisible ou trop lourde. Choisissez une autre image.');
  } finally { URL.revokeObjectURL(url); }
}

// Reprendre uniquement une demande initiée dans cet onglet, après connexion.
const contactKey='pl-contact-v1';
function pendingContact(){
  try{
    const c=JSON.parse(sessionStorage.getItem(contactKey));
    if(c && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(c.id)
      && ['message','offer'].includes(c.intent) && c.until>Date.now())return c;
  }catch{}
  return null;
}
function afterContactLogin(){
  if(new URLSearchParams(location.search).has('retour'))return window.plResume?.()||'mon-compte.html';
  const c=pendingContact();
  if(!c||new URLSearchParams(location.search).get('contact')!==c.id)return 'mon-compte.html';
  return 'annonce.html?id='+encodeURIComponent(c.id)+'&reprise=1';
}
async function renderListingDetail() {
  const root = $('#listingDetail');
  if (!root) return;

  const params = new URLSearchParams(location.search);
  const id = document.body.dataset.adId || params.get('id');
  const item = listings.find(entry => String(entry.id) === String(id));
  if(item && !document.body.dataset.adId && window.plSEO?.[id] && !params.has('archive') && !params.has('reprise') && !params.has('ajout')){
    const next=new URL(window.plSEO[id]);
    if(next.origin===location.origin && next.pathname.startsWith('/annonce/')){
      params.delete('id');next.search=params.toString();next.hash=location.hash;location.replace(next);return;
    }
  }

  document.getElementById('listing-schema')?.remove();
  document.getElementById('missing-listing')?.remove();
  if (!item) {
    document.querySelector('#prerender-schema')?.remove();
    const missing = document.createElement('meta');
    missing.name = 'robots';
    missing.id = 'missing-listing';
    missing.content = 'noindex';
    document.head.appendChild(missing);
    root.innerHTML = `<section class="detail-not-found"><h1>Annonce introuvable</h1><p>Cette annonce n'est plus disponible ou son adresse est incorrecte.</p><a class="detail-primary" href="recherche.html">Retour aux annonces</a></section>`;
    const closed=()=>window.plClosed?.(root,id,listings).catch(()=>{});
    if(window.plClosed)closed();else document.addEventListener('DOMContentLoaded',closed,{once:true});
    return;
  }

  // Search metadata for public listing detail pages (no visual changes).
  const device=deviceLabel(item);
  const dept=String(item.postalCode).match(/^([0-9]{2})[0-9]{3}$/)?.[1];
  const where=item.city?' à '+item.city+(dept?' ('+dept+')':''):' en Auvergne-Rhône-Alpes';
  const seoTitle=document.body.dataset.adId&&document.querySelector('#prerender-schema')?document.title:(item.wanted?'Demande · ':'')+device+where+' | Place Local';
  document.title = seoTitle;
  const seoMeta = (attribute, key, value) => {
    let node = document.head.querySelector('meta[' + attribute + '="' + key + '"]');
    if (!node) {
      node = document.createElement('meta');
      node.setAttribute(attribute, key);
      document.head.appendChild(node);
    }
    node.content = value;
  };
  const seoDescription=[device+where, item.category, item.state, listingAmount(item)].filter(Boolean).join(' · ')+(item.wanted?'. Proposez votre appareil sur Place Local.':'. Contactez le vendeur sur Place Local pour une remise en main propre.');
  const seoUrl = window.plSEO?.[item.id] || 'https://www.place-local.fr/annonce.html?id=' + encodeURIComponent(item.id);
  seoMeta('name', 'description', seoDescription);
  seoMeta('property', 'og:title', seoTitle);
  seoMeta('property', 'og:description', seoDescription);
  seoMeta('property', 'og:url', seoUrl);
  seoMeta('property', 'og:type', 'website');
  let canonical = document.head.querySelector('link[rel="canonical"]');
  if (!canonical) {
    canonical = document.createElement('link');
    canonical.rel = 'canonical';
    document.head.appendChild(canonical);
  }
  canonical.href = seoUrl;
  document.querySelector('#prerender-schema')?.remove();
  const schema = document.createElement('script');
  schema.type = 'application/ld+json';
  schema.id = 'listing-schema';
  const page = {
    '@context':'https://schema.org', '@type':'WebPage',
    name:seoTitle, url:seoUrl, description:seoDescription, inLanguage:'fr-FR',
    about:{'@type':'Thing', name:item.title.trim()},
    isPartOf:{'@type':'WebSite', name:'Place Local', url:'https://www.place-local.fr/'}
  };
  if(!item.wanted){
    const product={'@type':'Product',name:device,category:item.category};
    if(item.brand&&!/^(peu importe|toutes marques|autre|sans marque)$/i.test(item.brand.trim()))product.brand={'@type':'Brand',name:item.brand};
    if(item.price>0)product.offers={'@type':'Offer',price:item.price,priceCurrency:'EUR',url:seoUrl};
    if(item.price>0){
      if(item.state==='Reconditionné')product.offers.itemCondition='https://schema.org/RefurbishedCondition';
      else if(['Fonctionnel','Fonctionnel avec défaut'].includes(item.state))product.offers.itemCondition='https://schema.org/UsedCondition';
      else if(['À réparer','Pour pièces détachées'].includes(item.state))product.offers.itemCondition='https://schema.org/DamagedCondition';
      if(item.state)product.additionalProperty={'@type':'PropertyValue',name:'État déclaré',value:item.state};
      page.mainEntity=product;
    }
  }
  if (item.city) page.spatialCoverage = {'@type':'City',name:item.city};
  if (item.date && !isNaN(Date.parse(item.date))) page.datePublished = new Date(item.date).toISOString();
  const cover = item.images?.[0];
  if (cover && /^https:\/\//i.test(cover)) {
    page.image = cover;
    if(page.mainEntity)page.mainEntity.image=item.images.filter(u=>/^https:\/\//i.test(u));
    seoMeta('property','og:image:alt',device);
    seoMeta('property','og:image',cover);
  } else seoMeta('property','og:image','https://www.place-local.fr/assets/place-locale-192.png');
  schema.textContent = JSON.stringify(page);
  document.head.appendChild(schema);

  let sellerProfile = null;
  if (item.sellerId && db) {
    const { data, error } = await db.rpc('pl_public_seller_profile', { p_user_id: item.sellerId });
    if (!error) sellerProfile = Array.isArray(data) ? (data[0] || null) : data;
    else console.warn('Profil public du vendeur indisponible :', error);
  }

  const sellerName = sellerProfile?.username?'@'+sellerProfile.username:'Membre Place Local';
  const photos = item.images || [];
  const gallery = photos.length
    ? `<div class="detail-gallery">${photos.map((src, index) => `<img src="${escapeHTML(src)}" alt="${escapeHTML(deviceLabel(item))} – photo ${index + 1}" decoding="async" fetchpriority="${index ? 'low' : 'high'}" loading="${index ? 'lazy' : 'eager'}" >`).join('')}</div>`
    : `<div class="detail-no-photo">${applianceIcon(item)}<span>${item.wanted?'Appareil recherché':'Aucune photo disponible'}</span></div>`;
  const dateLabel = item.date ? new Date(item.date).toLocaleDateString('fr-FR') : 'Date non précisée';
  const locationLabel = [item.city, item.postalCode, item.department].filter(Boolean).join(' · ') || 'Localisation non renseignée';

  root.innerHTML = `
    <a class="detail-back" href="${escapeHTML(backToResults(id))}">← Retour aux annonces</a>
    <div class="detail-layout">
      <section class="detail-main">
        ${gallery}
        <div class="detail-description-block">
          <div class="detail-eyebrow">${urgentStamp(item)} ${item.wanted?'Demande · ':''}${escapeHTML(item.category || 'Électroménager')} · Publiée le ${escapeHTML(dateLabel)}</div>
          <h1>${escapeHTML((item.wanted?"Demande · ":"")+device+where)}</h1>
          <div class="detail-price">${listingAmount(item)}</div>
          ${window.plTags?.(item,true)||''}${window.plCompare?.(item)||''}
          <div class="detail-specs">
            <div><small>Marque</small><strong>${escapeHTML(item.brand || 'Non renseignée')}</strong></div>
            ${item.model?'<div><small>Modèle</small><strong>'+escapeHTML(item.model)+'</strong></div>':''}
            <div><small>${item.wanted?'État souhaité':'État'}</small><strong>${escapeHTML(item.state || 'Non renseigné')}</strong></div>
            <div><small>Catégorie</small><strong>${escapeHTML(item.category || 'Non renseignée')}</strong></div>
          </div>
          <h2>Description</h2>
          <p class="detail-description">${escapeHTML(item.description || 'Le vendeur n’a pas ajouté de description.')}</p>
        </div>
      </section>
      <aside class="detail-sidebar">
        <div class="detail-seller-card">
          <div class="detail-price detail-sidebar-price">${listingAmount(item)}</div>
          <div class="detail-location">${pinIcon()} ${escapeHTML(locationLabel)}</div>
          <div class="detail-divider"></div>
          <div class="detail-seller-label">${item.wanted?'Demande publiée par':'Vendeur'}</div>
          <img class="pl-avatar" hidden alt="Photo de profil" data-avatar="${escapeHTML(item.sellerId)}"><strong class="detail-seller-name">${escapeHTML(sellerName)}</strong>
          <span class="detail-seller-type">${item.pro ? 'Professionnel' : 'Particulier'}</span>
          ${ambassadorBadge(item)}
          <button class="detail-primary" id="detailContact">${item.wanted?'Proposer mon appareil':'Contacter le vendeur'}</button>
          <button class="detail-secondary" id="detailOffer">${item.wanted?'Proposer un prix':'Faire une offre'}</button>
          <button class="detail-secondary detail-report" id="detailReport" type="button" data-report="${escapeHTML(item.id)}">${flagSVG()} Signaler cette annonce</button>
          ${item.phone && !item.hidePhone ? `<button class="detail-secondary" id="detailRevealPhone">Afficher le téléphone</button><a class="detail-phone hidden" id="detailPhone" href="tel:${escapeHTML(item.phone)}">${escapeHTML(item.phone)}</a>` : ''}
          <p class="detail-safety">Échangez via la messagerie Place Local. Ne transmettez jamais vos codes ou coordonnées bancaires.</p>
        </div>
      </aside>
    </div>`;

  if(window.plAdTools)window.plAdTools(root,item);else document.addEventListener('DOMContentLoaded',()=>window.plAdTools?.(root,item),{once:true});
  window.plRelated?.(item,listings,root);
  const routes=document.getElementById('pl-route-links');if(routes)root.append(routes.content.cloneNode(true));
  if(params.get('ajout')==='1'&&authSession?.user&&sessionStorage.getItem('pl-fav-go')===item.id){
    sessionStorage.removeItem('pl-fav-go');
    history.replaceState(null,'','annonce.html?id='+item.id);
    if(!favorites.includes(item.id))await toggleFavorite(item.id);
  }
  const startContact = intent => {
    if(!authSession?.user&&window.plAsk)return window.plAsk(item.wanted&&intent==='message'?'reply':intent,item.id);
    if(!authSession?.user){
      try{sessionStorage.setItem(contactKey,JSON.stringify({id:item.id,intent,until:Date.now()+900000}))}catch{}
      location.href='connexion.html?contact='+encodeURIComponent(item.id);
      return;
    }
    if (!requireApproved()) return;
    if (String(item.sellerId) === String(authSession?.user?.id)) {
      notify('Vous ne pouvez pas contacter votre propre annonce.');
      return;
    }
    location.href = `messagerie.html?listing=${encodeURIComponent(item.id)}&intent=${intent}`;
  };
  if(params.get('reprise')==='1' && authSession?.user){
    const c=pendingContact();
    if(c && c.id===item.id){
      sessionStorage.removeItem(contactKey);
      history.replaceState(null,'','annonce.html?id='+encodeURIComponent(item.id));
      startContact(c.intent);
    }
  }
  window.plShowPhotos(root);
  $('#detailContact')?.addEventListener('click', () => startContact('message'));
  $('#detailOffer')?.addEventListener('click', () => startContact('offer'));
  $('#detailRevealPhone')?.addEventListener('click', () => {
    $('#detailPhone')?.classList.remove('hidden');
    $('#detailRevealPhone')?.classList.add('hidden');
  });
}

/* COMPRESSION DES PHOTOS */

async function compressImage(file) {
  return new Promise((resolve,reject) => {
    const reader = new FileReader();

    reader.onerror = reject;

    reader.onload = () => {
      const img = new Image();

      img.onerror = reject;

      img.onload = () => {
        const scale = Math.min(
          1,
          1400 / Math.max(img.width,img.height)
        );

        const canvas = document.createElement('canvas');

        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);

        canvas.getContext('2d').drawImage(
          img,
          0,
          0,
          canvas.width,
          canvas.height
        );

        canvas.toBlob(blob => {
          if (!blob) {
            return reject(new Error('Compression impossible'));
          }

          resolve(blob);
        }, 'image/jpeg', 0.78);
      };

      img.src = reader.result;
    };

    reader.readAsDataURL(file);
  });
}

/* DÉPOSER UNE ANNONCE */

async function openPublish() {
  if (!requireApproved()) return;

  const user = currentSession().user;

  selectedPhotos = [];

  showModal(`<div class="eyebrow">
      FAITES CIRCULER LES BONNES AFFAIRES
    </div>

    <h2 id="modalTitle">Déposer une annonce</h2>

    <form class="modal-form" id="publishForm"><label style="display:block;margin:10px 0;font-size:14px"><input type="checkbox" id="deskCopy" checked style="width:auto"> En cas d’échec, transmettre au support le texte du dépôt et mon compte pour diagnostic (60 jours, hors photos et champ téléphone).</label>

      <label>
        Titre de l'annonce
        <input name="title" required maxlength="70">
      </label>

      <div class="form-grid">
        <label>
          Catégorie
          <select name="category" required>
            <option value="">Choisir</option>
            ${[
              'Lavage',
              'Froid',
              'Lave-vaisselle',
              'Cuisson',
              'Petit électroménager',
              'Pièces détachées'
            ].map(value => `<option>${value}</option>`).join('')}
          </select>
        </label>

        <label>
          Marque
          <input name="brand" required>
        </label>
      </div>

      <div class="form-grid">
        <label>
          Prix (€)
          <input name="price" type="number" min="0" required>
        </label>

        <label>
          État
          <select name="state" required>
            <option>Fonctionnel</option>
            <option>Fonctionnel avec défaut</option>
            <option>À réparer</option>
            <option>Pour pièces détachées</option>
            <option>Reconditionné</option>
          </select>
        </label>
      </div>

      <div class="form-grid">
        <label>
          Ville
          <input name="city" required value="${escapeHTML(user.city)}" readonly>
        </label>

        <label>
          Code postal
          <input name="postalCode" required value="${escapeHTML(user.postalCode)}" readonly>
        </label>
      </div>

      <label>
        Description
        <textarea name="description" required></textarea>
      </label>

      <label>
        Téléphone de contact
        <input name="phone" type="tel" value="${escapeHTML(user.phone)}">
      </label>

      <label class="privacy-choice">
        <input name="hidePhone" type="checkbox" checked>
        Masquer mon numéro de téléphone
      </label>

      <label class="upload-label">
        Photos de l'appareil
        <span class="form-note">Jusqu'à 4 photos · JPG, PNG ou WEBP</span>
        <input id="photoUpload" type="file"
          accept="image/jpeg,image/png,image/webp" multiple>
      </label>

      <div id="photoPreview" class="photo-preview"></div>

      <button class="btn btn-primary" type="submit">
        Publier mon annonce →
      </button>
    </form>`);

  $('#photoUpload')?.addEventListener('change', async event => {
    const files = [...event.target.files].slice(0,4);

    if (event.target.files.length > 4) {
      notify('4 photos maximum.');
    }

    try {
      selectedPhotos = await Promise.all(
        files.map(compressImage)
      );

      $('#photoPreview').innerHTML = selectedPhotos.map(blob =>
        `<img src="${URL.createObjectURL(blob)}" alt="Aperçu de la photo">`
      ).join('');
    } catch (error) {
      console.error(error);
      window.plIssue?.('upload',error);notify('Une photo n’a pas pu être lue.');
    }
  });

  $('#publishForm')?.addEventListener('submit', async event => {
    event.preventDefault();

    if (!requireApproved()) return;

    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    const button = $('button[type="submit"]', form);

    button.disabled = true;
    button.textContent = 'Publication en cours…';

    let stage='publish';
    try {
      const listingId = crypto.randomUUID();

      const { error: insertError } = await db
        .from('listings')
        .insert({
          id: listingId,
          seller_id: authSession.user.id,
          title: data.title,
          category: data.category,
          brand: data.brand,
          price: Number(data.price),
          state: data.state,
          city: data.city,
          postal_code: data.postalCode,
          department: currentProfile?.department || '',
          description: data.description,
          phone: data.hidePhone === 'on' ? '' : (data.phone || ''),
          hide_phone: data.hidePhone === 'on',
          status: 'published',
          is_pro: accountType() === 'Professionnel'
        });

      if (insertError) throw insertError;stage='upload';

      for (let i = 0; i < selectedPhotos.length; i++) {
        const path =
          `${authSession.user.id}/${listingId}/${i + 1}.jpg`;

        const { error: uploadError } = await db.storage
          .from('listing-photos')
          .upload(path, selectedPhotos[i], {
            contentType: 'image/jpeg',
            upsert: false
          });

        if (uploadError) throw uploadError;

        const { error: photoError } = await db
          .from('listing_photos')
          .insert({
            listing_id: listingId,
            storage_path: path,
            sort_order: i + 1
          });

        if (photoError) throw photoError;
      }

      window.plConversion?.('publish',listingId);
      closeModal();
      await loadListings();

      notify('Votre annonce a été publiée.');
    } catch (error) {
      window.plIssue?.(stage,error);console.error('Publication :', error);

      notify(
        'Erreur lors de la publication : ' +
        (error.message || 'vérifiez les paramètres de la base.')
      );

      button.disabled = false;
      button.textContent = 'Publier mon annonce →';
    }
  });
}

/* CONNEXION */

const recoveryMessage = 'Si cet identifiant correspond à un compte unique, vous recevrez un lien par e-mail. En cas de doute, utilisez votre adresse e-mail.';

async function accountAccess(client, value, password) {
  const identifier = value.trim().toLowerCase();
  const reset = password === undefined;
  const invalid = 'Identifiant ou mot de passe incorrect. Vous pouvez aussi utiliser votre adresse e-mail.';
  // Keep the machine-readable reason separate from the French message.
  const unconfirmed = () => Object.assign(new Error('Confirmez votre adresse e-mail avant de vous connecter. Vérifiez aussi vos spams ou courriers indésirables.'), {code:'email_not_confirmed'});
  async function verified(user) {
    if (user?.email_confirmed_at) return user;
    await client.auth.signOut({scope:'local'});
    throw unconfirmed();
  }
  const refused = () => Object.assign(new Error(invalid), {code:'invalid_credentials'});
  if (!identifier) throw new Error('Saisissez votre nom d’utilisateur ou votre adresse e-mail.');
  if (identifier.indexOf('@') > 0) {
    if (reset) {
      const { error } = await client.auth.resetPasswordForEmail(identifier, {
        redirectTo: location.origin + '/connexion.html?reset=1'
      });
      if (error && error.status !== 429) throw new Error('Envoi indisponible. Réessayez plus tard.');
      return;
    }
    const { data, error } = await client.auth.signInWithPassword({ email: identifier, password });
    if (error) {
      if (error.code === 'email_not_confirmed') throw unconfirmed();
      if (error.code === 'invalid_credentials') throw refused();
      throw error;
    }
    return verified(data.user);
  }
  const handle = identifier.replace(/^@/, '');
  if (!/^[a-z0-9._-]{3,24}$/.test(handle)) {
    throw new Error('Saisissez un nom d’utilisateur valide ou votre adresse e-mail.');
  }
  const { data, error } = await client.functions.invoke('login-by-handle', {
    body: reset ? { action: 'reset', handle } : { action: 'login', handle, password }
  });
  if (error) {
    const status = error.context?.status ?? error.status;
    throw Object.assign(new Error(status === 429
      ? 'Trop de tentatives. Réessayez dans quelques minutes.'
      : 'Service indisponible. Réessayez avec votre adresse e-mail.'), {status});
  }
  if (!reset && data?.code === 'email_not_confirmed') throw unconfirmed();
  if (!reset && data?.ok === false) throw refused();
  if (data?.ok !== true) throw new Error('Service indisponible. Réessayez avec votre adresse e-mail.');
  if (reset) return;
  const result = await client.auth.setSession({access_token: data.access_token, refresh_token: data.refresh_token});
  if (result.error || !result.data.user) throw new Error('Connexion interrompue. Réessayez.');
  return verified(result.data.user);
}

function openLogin() {
  showModal(`<div class="eyebrow">HEUREUX DE VOUS REVOIR</div>

    <h2 id="modalTitle">Connexion</h2>

    <form class="modal-form" id="loginForm">
      <label>
        Nom d’utilisateur ou adresse e-mail
        <input name="identifier" type="text" required autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="254">
      </label>

      <label>
        Mot de passe
        <input name="password" type="password" required autocomplete="current-password">
      </label>

      <button class="btn btn-link" id="forgotModalPassword" type="button">Mot de passe oublié ?</button>
      <button class="btn btn-primary" type="submit">
        Se connecter →
      </button>
    </form>

    <p>
      Pas encore de compte ?
      <a href="inscription.html">Créer un compte</a>
    </p>`);

  $('#forgotModalPassword')?.addEventListener('click', async () => {
    const button = $('#forgotModalPassword');
    button.disabled = true;
    try {
      await accountAccess(db, $('#loginForm input[name="identifier"]').value);
      notify(recoveryMessage);
    } catch (error) {
      window.plIssue?.('reset', error);
      notify(error.message);
    } finally { button.disabled = false; }
  });

  $('#loginForm')?.addEventListener('submit', async event => {
    event.preventDefault();

    const data = Object.fromEntries(
      new FormData(event.currentTarget)
    );

    const button = $('button[type="submit"]', event.currentTarget);

    button.disabled = true;

    try {
      await accountAccess(db, data.identifier, data.password);
    } catch (error) {
      window.plIssue?.('login', error);
      notify('Connexion impossible : ' + error.message);
      return;
    } finally { button.disabled = false; }

    closeModal();
    location.href = afterContactLogin();
  });
}

window.openPlaceLocaleLogin = openLogin;

/* DÉCONNEXION */

async function signOut() {
  if(!window.confirm('Êtes-vous sûr de vouloir vous déconnecter ?'))return;
  if (!db) return;

  const { error } = await db.auth.signOut();

  if (error) {
    notify('Déconnexion impossible.');
    return;
  }

  authSession = null;
  currentProfile = null;
  favorites = [];

  updateAccountInterface();

  notify('Vous êtes déconnecté.');

  location.href = 'index.html';
}

/* COMMUNES */

// La position précise reste en mémoire sur cet onglet. Les distances sont
// estimées jusqu’au centre de la commune de l’annonce, jamais au domicile.
let locationChoice=false, locateRequest=0;
const cityIndex=new Map();
let citySuggestions=[];
const compareCityNames=new Intl.Collator('fr').compare;
function cityKey(value){
  return normalize(value).replace(/[^a-z0-9]/g,'').replace(/^lyon0?[1-9](er|e|eme)?(arrondissement)?$/,'lyon');
}
function indexCommunes(){
  cityIndex.clear();
  citySuggestions=[];
  for(const city of communes){

    const name=cityKey(city.name);
    citySuggestions.push({city,key:name,normalized:normalize(city.name)});
    if(!Number.isFinite(city.latitude)||!Number.isFinite(city.longitude))continue;
    cityIndex.set(name+':'+city.postalCode,city);
    for(const key of [name,city.postalCode]){
      if(!cityIndex.has(key))cityIndex.set(key,city);
      else if(cityIndex.get(key)?.code!==city.code)cityIndex.set(key,null);
    }
  }
}
function resolveCity(name,postal){
  const key=cityKey(name||'');
  return cityIndex.get(key+':'+postal)||cityIndex.get(key)||cityIndex.get(String(postal||''));
}
function updateNearby(){
  if(!$('#nearby'))return;
  const origin=selectedSearchCity;
  const distance=$('#distanceFilter');
  const area=$('#nearArea');
  if(origin){
    area.textContent=origin.gps?'Autour de moi':origin.name+' ('+origin.postalCode+')';
  } else {
    area.textContent='Auvergne-Rhône-Alpes';
  }
  $('#nearReset').hidden=!origin;
  if($('#nearTitle'))$('#nearTitle').textContent=origin && distance.value?'près de vous':'de la région';
  if(!origin && !$('#locationInput').value)distance.value='';
}
function setOrigin(city,range='30'){
  selectedSearchCity=city;
  $('#locationInput').value=city&&!city.gps?city.name:'';
  $('#distanceFilter').value=city?range:'';
  $('#nearInfo').textContent=city?'Distances estimées à vol d’oiseau jusqu’au centre des communes.':'';
  render();
}
function chooseProfileCity(){
  if(!$('#nearby')||locationChoice||$('#nearLocate').disabled||!document.body.classList.contains('page-home'))return;
  const profile=currentProfile||authSession?.user?.user_metadata;
  if(profile?.city&&!cityIndex.size){loadCommunes().then(()=>{if(cityIndex.size)chooseProfileCity()}).catch(()=>{});return}
  const city=profile && resolveCity(profile.city,profile.postal_code);
  if(city && !selectedSearchCity)setOrigin(city);
}
function initNearby(){
  if(!$('#nearby'))return;
  const input=$('#locationInput'),info=$('#nearInfo'),button=$('#nearLocate');
  const params=new URLSearchParams(location.search);
  locationChoice=!!params.get('lieu');
  const welcomeLocate=$('#welcomeLocate');
  if(welcomeLocate && navigator.geolocation){
    welcomeLocate.hidden=false;
    welcomeLocate.onclick=()=>{
      $('#localWelcome').close();
      button.click();
      $('#annonces').scrollIntoView({block:'start',behavior:'instant'});
    };
  }
  const fail=()=>{
    info.textContent='Position indisponible. Choisissez une ville ou un code postal dans la recherche.';
    button.disabled=false;
  };
  input.addEventListener('input',()=>{
    locationChoice=true;locateRequest++;button.disabled=false;
    info.textContent='';
  });
  $('#nearReset').onclick=()=>{
    locationChoice=true;locateRequest++;button.disabled=false;setOrigin(null);
  };
  button.onclick=()=>{
    if(button.disabled)return;
    if(!navigator.geolocation){fail();return;}
    const id=++locateRequest;
    button.disabled=true;
    info.textContent='Localisation en cours…';
    try{navigator.geolocation.getCurrentPosition(async({coords})=>{
      try{
        await loadCommunes();
        if(id!==locateRequest)return;
        locationChoice=true;button.disabled=false;
        setOrigin({latitude:coords.latitude,longitude:coords.longitude,gps:true},$('#distanceFilter').value||'30');
      }catch{if(id===locateRequest)fail();}
    },()=>{if(id===locateRequest)fail();},{enableHighAccuracy:false,timeout:10000,maximumAge:300000});}catch{fail();}
  };
  input.addEventListener('focus',()=>loadCommunes().catch(()=>{}),{once:true});
  if(!params.get('lieu')&&!document.body.dataset.geo){chooseProfileCity();return}
  loadCommunes().then(()=>{
    const city=resolveCity(params.get('lieu'),params.get('cp'));
    if(city && input.value===params.get('lieu')){
      const local=params.get('tri')==='proximite';
      if(local && $('#sortSelect'))$('#sortSelect').value='nearest';
      setOrigin(city,params.get('distance')??(local?'':'30'));
    }
    else chooseProfileCity();
  }).catch(()=>{info.textContent='Les distances sont indisponibles. La recherche par nom de ville reste accessible.';});
}

async function loadCommunes() {
  if(!window.plRegion&&!communes.length&&$('#nearby')){
    try{await (regionScript??=loadScript('/assets/communes-ara.js'))}catch{regionScript=null}
  }
  if(!communes.length && window.plRegion){
    communes=window.plRegion.flatMap(([name,code,codes,longitude,latitude])=>codes.map(postalCode=>({
      name,code,postalCode,longitude,latitude,department:departments[code.slice(0,2)]||code.slice(0,2)
    })));
    indexCommunes();
  }
  if (communes.length) return communes;

  if (!communesPromise) {
    communesPromise = fetch(
      'https://geo.api.gouv.fr/communes?codeRegion=84&fields=nom,code,codesPostaux,codeDepartement,centre&format=json'
    )
      .then(response => {
        if (!response.ok) {
          throw new Error('API indisponible');
        }

        return response.json();
      })
      .then(data => {
        communes = data.flatMap(c =>
          (c.codesPostaux || []).map(postalCode => ({
            name: c.nom,
            code: c.code,
            postalCode,
            latitude: c.centre?.coordinates?.[1] ?? null,
            longitude: c.centre?.coordinates?.[0] ?? null,
            department:
              departments[c.codeDepartement] ||
              c.codeDepartement
          }))
        ).sort((a,b) =>
          a.name.localeCompare(b.name,'fr')
        );

        indexCommunes();
        return communes;
      });
  }

  return communesPromise;
}

function distanceKm(a, b) {
  const rad = value => value * Math.PI / 180;
  const dLat = rad(b.latitude - a.latitude);
  const dLon = rad(b.longitude - a.longitude);
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}

function setupSearchCityAutocomplete() {
  const input = $('#locationInput');
  if (!input) return;
  let list = $('#searchCitySuggestions');
  if (!list) {
    list = document.createElement('div');
    list.id = 'searchCitySuggestions';
    list.className = 'search-city-suggestions hidden';
    input.parentElement.parentElement.appendChild(list);
  }
  input.setAttribute('aria-controls',list.id);
  input.setAttribute('aria-autocomplete','list');
  input.parentElement.parentElement.addEventListener('keydown',e=>{
    if(list.classList.contains('hidden'))return;
    if(e.key==='Escape'){e.preventDefault();list.classList.add('hidden');input.focus();return}
    const choices=[...list.querySelectorAll('button')];
    if(!choices.length||!['ArrowDown','ArrowUp'].includes(e.key))return;
    e.preventDefault();
    const current=choices.indexOf(document.activeElement);
    const next=current+(e.key==='ArrowDown'?1:-1);
    (next<0?input:choices[next%choices.length]).focus();
  });
  const autocompleteStyle = document.createElement('style');
  autocompleteStyle.textContent = '.search-field.location-field,.search-control.search-location{position:relative}.search-city-suggestions{position:absolute;z-index:1000;top:calc(100% + 5px);left:0;right:0;max-height:230px;overflow-y:auto;display:flex;flex-direction:column;gap:0;background:#fff;border:1px solid #eee8e1;border-radius:9px;box-shadow:0 8px 22px #1d1b1914;padding:3px}.search-city-suggestions.hidden{display:none}.search-city-suggestions .city-suggestion{display:grid;grid-template-columns:minmax(0,1fr) auto;grid-template-rows:auto auto;align-items:center;column-gap:12px;row-gap:1px;width:100%;min-height:38px;text-align:left;padding:6px 9px;border:0;border-bottom:1px solid #f3f0ec;border-radius:5px;background:#fff;cursor:pointer;color:#292724}.search-city-suggestions .city-suggestion:last-of-type{border-bottom:0}.search-city-suggestions .city-suggestion:hover,.search-city-suggestions .city-suggestion:focus{background:#fff6ef;outline:none}.search-city-suggestions .city-suggestion span{grid-column:1;grid-row:1 / span 2;min-width:0;font:600 12px/1.3 \'DM Sans\',sans-serif}.search-city-suggestions .city-suggestion b{grid-column:2;grid-row:1;color:#4f4a44;font:700 11px/1.2 \'DM Sans\',sans-serif}.search-city-suggestions .city-suggestion small{grid-column:2;grid-row:2;color:#8b847c;font-size:9px;line-height:1.2}.search-city-suggestions .city-suggestion-note{margin:0;padding:6px 9px;color:#8b847c;font-size:10px}';
  document.head.appendChild(autocompleteStyle);
  let request = 0;
  input.addEventListener('input', async () => {
    selectedSearchCity = null;
    const id = ++request;
    const query = normalize(input.value);
    if (!query) { list.classList.add('hidden'); render(); return; }
    try {
      await loadCommunes();
      if (id !== request) return;
      const key=cityKey(query);
      const first=[],others=[];
      for(const row of citySuggestions){
        if(row.normalized.startsWith(query)||String(row.city.postalCode).startsWith(query))first.push(row.city);
        else if(row.key.includes(key))others.push(row.city);
      }
      const byName=(a,b)=>compareCityNames(a.name,b.name);
      const matches=first.sort(byName).slice(0,25);
      if(matches.length<25)matches.push(...others.sort(byName).slice(0,25-matches.length));
      list.innerHTML = '';
      list.setAttribute('role', 'listbox');
      matches.forEach(city => {
        const button = document.createElement('button');
        button.type = 'button'; button.className = 'city-suggestion';
        button.setAttribute('role', 'option');
        button.setAttribute('aria-label', `${city.name}, ${city.postalCode}, ${city.department}`);
        const name = document.createElement('span'); name.textContent = city.name;
        const postal = document.createElement('b'); postal.textContent = city.postalCode;
        const dep = document.createElement('small'); dep.textContent = city.department;
        button.append(name, postal, dep);
        button.addEventListener('click', () => {
          if($('#nearby')){
            locationChoice=true;
            setOrigin(city,$('#distanceFilter').value||'30');
          }else selectedSearchCity=city;
          input.value = city.name;
          list.classList.add('hidden');input.focus();syncSearch();
          render();
        });
        list.append(button);
      });
      if (!matches.length) list.textContent = 'Aucune commune trouvée en Auvergne-Rhône-Alpes.';
      else if (matches.length === 25) {
        const note = document.createElement('p');
        note.className = 'city-suggestion-note';
        note.textContent = 'Affinez votre saisie pour retrouver une autre commune.';
        list.append(note);
      }
      list.classList.remove('hidden');
    } catch (error) { console.warn('Autocomplétion des communes :', error); }
  });
  document.addEventListener('click', event => { if (!event.target.closest('.search-city-autocomplete')) list.classList.add('hidden'); });
}
setupSearchCityAutocomplete();
const searchParams = new URLSearchParams(location.search);
if ($('#searchInput') && searchParams.has('q')) $('#searchInput').value = searchParams.get('q');
if ($('#locationInput') && searchParams.has('lieu')) $('#locationInput').value = searchParams.get('lieu');
if ($('#distanceFilter') && searchParams.has('distance')) $('#distanceFilter').value = searchParams.get('distance');

/* AUTOCOMPLÉTION VILLE */

function setupCityAutocomplete(scope = document) {
  const cityInput = $('#signupCity', scope);

  if (!cityInput) return;

  const list = $('#citySuggestions', scope);
  const postalInput = $('#signupPostalCode', scope);
  const departmentInput = $('#signupDepartment', scope);

  let selected = false;

  function hide() {
    list?.classList.add('hidden');
  }

  cityInput.addEventListener('input', async () => {
    selected = false;

    postalInput.value = '';
    departmentInput.value = '';

    const query = normalize(cityInput.value);

    if (query.length < 1) {
      hide();
      return;
    }

    try {
      const data = await loadCommunes();

      const matches = data.filter(c =>
        normalize(c.name).startsWith(query) ||
        c.postalCode.startsWith(query)
      );

      if (!matches.length) {
        list.innerHTML =
          '<div class="suggestion-empty">Aucune commune trouvée en Auvergne-Rhône-Alpes.</div>';

        list.classList.remove('hidden');
        return;
      }

      list.innerHTML = matches.map((c,i) =>
        `<button type="button" class="city-suggestion" data-city-index="${i}">
          <span>${escapeHTML(c.name)}</span>
          <b>${escapeHTML(c.postalCode)}</b>
          <small>${escapeHTML(c.department)}</small>
        </button>`
      ).join('');

      list.classList.remove('hidden');

      $$('.city-suggestion', list).forEach(button => {
        button.addEventListener('click', () => {
          const city = matches[
            Number(button.dataset.cityIndex)
          ];

          cityInput.value = city.name;
          postalInput.value = city.postalCode;
          departmentInput.value = city.department;

          selected = true;
          hide();
        });
      });
    } catch (error) {
      console.error(error);
      notify('L’annuaire des communes est momentanément indisponible.');
    }
  });

  cityInput.addEventListener('change', () => {
    if (!selected) {
      postalInput.value = '';
      departmentInput.value = '';
    }
  });

  document.addEventListener('click', event => {
    if (!event.target.closest('.city-autocomplete')) {
      hide();
    }
  });
}

/* INSCRIPTION */

function openSignup() { location.href = 'inscription.html'; }

/* PAGE FAVORIS */

function showFavorites() {
  const grid = $('#listingGrid');

  if (!grid) return;

  const filtered = listings.filter(item =>
    favorites.includes(String(item.id))
  );

  grid.innerHTML = filtered.map(item => `
    <article class="listing-card" data-id="${escapeHTML(item.id)}" aria-label="${escapeHTML(item.title)}">

      <div class="listing-photo" style="position:relative">
        ${flagButton(item)}
        ${photoPicker(item)}
        ${item.images?.[0]
          ? `<img src="${escapeHTML(item.images[0])}" alt="${escapeHTML(deviceLabel(item))}">`
          : applianceIcon(item)}

        <button class="favorite-btn active"
          data-fav="${escapeHTML(item.id)}">♥</button>
      </div>

      <div class="listing-info">
        ${ambassadorBadge(item)}
        <h3><a href="${window.plSEO?.[item.id]||'annonce.html?id='+encodeURIComponent(item.id)}">${item.wanted?'Demande · ':''}${escapeHTML(item.title)}</a></h3>

        <div class="listing-price">
          ${listingAmount(item)}
        </div>

        <div class="listing-details">
          <span>${escapeHTML(item.city)}</span>
        </div>
      </div>
    </article>
  `).join('');

  if(authSession?.user)window.plRefreshWatches?.();
  const count = $('#resultsCount');

  if (count) {
    count.textContent = `${filtered.length} favori(s)`;
  }

  const favoritesEmpty = $('#favoritesEmpty') || $('#emptyState');
  favoritesEmpty?.classList.toggle('hidden', filtered.length > 0);
  if (favoritesEmpty) favoritesEmpty.style.display = filtered.length ? 'none' : '';

  if (!filtered.length) {
    const heading = $('h2, h3', favoritesEmpty);
    const paragraph = $('p', favoritesEmpty);

    if (heading) {
      heading.textContent = 'Aucun favori pour le moment';
    }

    if (paragraph) {
      paragraph.textContent =
        'Ajoutez une annonce à vos favoris pour la retrouver ici.';
    }
  }
}

/* RECHERCHE */

$('#searchForm')?.addEventListener('submit', async event => {
  event.preventDefault();

  const lieu = $('#locationInput')?.value.trim();
  if($('#nearby')&&lieu&&!selectedSearchCity){
    if(!cityIndex.size)try{await loadCommunes()}catch{}
    if(lieu!==$('#locationInput').value.trim())return;
    const city=resolveCity(lieu);
    if(city)setOrigin(city,$('#distanceFilter').value||'30');
  }
  if (document.body.classList.contains('page-search')||selectedSearchCity?.gps) {
    syncSearch();render();

    $('#annonces')?.scrollIntoView({
      behavior: 'smooth'
    });
  } else {
    location.href =
      `recherche.html?${criteriaParams()}#annonces`;
  }
});

$('#sortSelect')?.addEventListener('change',e=>{if(e.target.value==='nearest'&&!selectedSearchCity){e.target.value='recent';notify('Choisissez une commune ou utilisez « Me localiser ».')}});
/* FILTRES */

[
  '#searchInput',
  '#locationInput',
  '#categoryFilter',
  '#stateFilter',
  '#departmentFilter',
  '#sortSelect',
  '#priceMin',
  '#priceMax',
  '#sellerTypeFilter',
  '#distanceFilter'
].forEach(selector => {
  $(selector)?.addEventListener('input', render);
  if($(selector)?.tagName==='SELECT')$(selector)?.addEventListener('change',render);
});

$('#distanceFilter')?.addEventListener('change', event => {
  if (event.target.value && !selectedSearchCity) {
    notify('Choisissez d’abord une commune dans les suggestions du champ « Où ? ».');
    event.target.value = '';
  }
  render();
});

$('#filterToggle')?.addEventListener('click', () => {
  $('#filters')?.classList.toggle('visible');
});

$('#clearFilters')?.addEventListener('click', () => {
  locationChoice=true;locateRequest++;
  if($('#nearby')){$('#nearInfo').textContent='';$('#nearLocate').disabled=false;}
  selectedSearchCity = null;
  [
    '#categoryFilter',
    '#stateFilter',
    '#departmentFilter',
    '#searchInput',
    '#locationInput',
    '#priceMin',
    '#priceMax',
    '#sellerTypeFilter',
    '#distanceFilter'
  ].forEach(selector => {
    if ($(selector)) {
      $(selector).value = '';
    }
  });

  render();
});

$('#resetSearch')?.addEventListener('click', () => {
  $('#clearFilters')?.click();
});

/* CLICS SUR LES ANNONCES */

for (const regionGrid of $$('#listingGrid, #wantedGrid')) {
regionGrid.addEventListener('click', event => {
  const picker=event.target.closest('.pl-photos');
  if(picker){
    const id=picker.closest('.listing-card')?.dataset.id;
    const images=listings.find(x=>x.id===id)?.images;
    const img=picker.parentElement.querySelector('img');
    if(!img||!images?.length)return;
    const i=(Number(picker.dataset.position)+1)%images.length;
    img.src=images[i];
    picker.dataset.position=String(i);
    picker.querySelector('span').textContent=(i+1)+'/'+images.length;
    picker.setAttribute('aria-label','Photo suivante, '+(i+1)+' sur '+images.length);
    return;
  }
  const favorite = event.target.closest('[data-fav]');

  if (favorite) {
    event.stopPropagation();
    toggleFavorite(favorite.dataset.fav);
    return;
  }

  if (event.target.closest('a,button')) return;
  const card = event.target.closest('[data-id]');

  if (card) {
    openDetail(card.dataset.id);
  }
});

regionGrid.addEventListener('keydown', event => {
  if (event.key !== 'Enter' && event.key !== ' ') return;
  const card = event.target.closest('.listing-card[data-id]');
  if (!card || event.target.closest('button') || (event.key === 'Enter' && event.target.closest('a'))) return;
  event.preventDefault();
  openDetail(card.dataset.id);
});
}

/* =========================================================
   BOUTONS DU SITE
   ========================================================= */

// IMPORTANT : le bouton de connexion du index.html
// doit porter data-open="login".

$$('[data-open="login"]').forEach(button => {
  button.addEventListener('click', event => {
    event.preventDefault();

    if (authSession?.user) {
      location.href = 'mon-compte.html';
    } else {
      location.href = 'connexion.html';
    }
  });
});

// Déposer une annonce.
$$('[data-open="publish"]').forEach(button => {
  button.addEventListener('click', event => {
    event.preventDefault();
    location.href='deposer-une-annonce.html';
  });
});

// Espace professionnel.
$$('[data-open="pro"]').forEach(button => {
  button.addEventListener('click', event => {
    event.preventDefault();
    location.href = 'inscription.html';
  });
});

// Déconnexion.
$$('[data-logout]').forEach(button => {
  button.addEventListener('click', signOut);
});

/* FERMETURE DES MODALES */

$('#modalClose')?.addEventListener('click', closeModal);

$('#modalBackdrop')?.addEventListener('click', event => {
  if (event.target.id === 'modalBackdrop') {
    closeModal();
  }
});

document.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    closeModal();
  }
});

/* MENU MOBILE */

function toggleMobileNavigation() {
  const open = document.body.classList.toggle('mobile-nav-open');
  $('#mobileMenu')?.setAttribute('aria-expanded', String(open));
  $('#mobileMenu')?.setAttribute('aria-label', open ? 'Fermer le menu' : 'Ouvrir le menu');
}
$('#mobileMenu')?.addEventListener('click', toggleMobileNavigation);
document.addEventListener('keydown', e => { if(e.key === 'Escape') { document.body.classList.remove('mobile-nav-open'); $('#mobileMenu')?.setAttribute('aria-expanded','false'); } });

$$('.main-nav a').forEach(link => {
  link.addEventListener('click', () => {
    document.body.classList.remove('mobile-nav-open');
  });
});

/* CATÉGORIES */

$$('button.category-card').forEach(button => {
  button.addEventListener('click', () => {
    location.href =
      'recherche.html?categorie=' +
      encodeURIComponent(button.dataset.category);
  });
});

/* PAGES */

if (document.body.classList.contains('page-login')) {
  // La page connexion utilise son formulaire habituel.
}

if (document.body.classList.contains('page-signup')) {
  openSignup();
}

/* PARAMÈTRES DE RECHERCHE */

const params = new URLSearchParams(location.search);

if (params.get('q') && $('#searchInput')) {
  $('#searchInput').value = params.get('q');
}

if (params.get('lieu') && $('#locationInput')) {
  $('#locationInput').value = params.get('lieu');
}

if (params.get('categorie') && $('#categoryFilter')) {
  $('#categoryFilter').value = params.get('categorie');
  $('#filters')?.classList.add('visible');
}

if($('#listingGrid')){
  restoreCriteria();searchRobots();
  const filters=()=>{
    const active=searchFields().filter(([key,el])=>!['tri','lieu','q'].includes(key)&&(el.type==='checkbox'?el.checked:el.value)).length;
    if($('#filterToggle'))$('#filterToggle').textContent='Filtres'+(active?' ('+active+')':'');
  };
  filters();
  document.addEventListener('change',e=>{if(e.target.closest('#filters,#sortSelect,#distanceFilter')){syncSearch();filters()}});
  document.addEventListener('click',e=>{if(e.target.closest('#clearFilters,#nearReset,[data-wider],[data-budget]'))queueMicrotask(()=>{syncSearch();filters()})});
}
initNearby();

/* Repli typographique si le fichier logo n'est pas présent dans le dépôt. */
document.querySelectorAll('.brand img').forEach(image => {
  const fallback = () => {
    if (image.dataset.fallbackApplied) return;
    image.dataset.fallbackApplied = 'yes';
    image.style.display = 'none';
    const mark = document.createElement('span');
    mark.className = 'brand-wordmark';
    mark.innerHTML = '<b>place</b><strong>local</strong><i>•</i>';
    image.parentElement.prepend(mark);
  };
  image.addEventListener('error', fallback, { once: true });
  if (image.complete && image.naturalWidth === 0) fallback();
});
document.querySelectorAll('.footer-logo').forEach(image => {
  image.addEventListener('error', () => { image.style.display = 'none'; }, { once: true });
  if (image.complete && image.naturalWidth === 0) image.style.display = 'none';
});

/* =========================================================
   DÉMARRAGE DU SITE
   ========================================================= */

window.placeLocaleReady = (async function startPlaceLocale() {
  // Affiche immédiatement le bouton de connexion.
  updateAccountInterface();

  // Récupère ensuite la session Supabase.
  await initialiseSupabase();

  if (document.body.classList.contains('page-favorites')) {
    showFavorites();
  }
})();


/* VISIBILITÉ DU MOT DE PASSE */
function enhancePasswordFields(root = document) {
  root.querySelectorAll('input[type="password"]:not([data-visibility-ready])').forEach(input => {
    input.dataset.visibilityReady = 'true';
    const wrapper = document.createElement('span');
    wrapper.className = 'password-visibility-wrap';
    input.parentNode.insertBefore(wrapper, input);
    wrapper.appendChild(input);
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'password-visibility-toggle';
    toggle.textContent = 'Afficher';
    toggle.setAttribute('aria-label', 'Afficher le mot de passe');
    toggle.setAttribute('aria-pressed', 'false');
    wrapper.appendChild(toggle);
    toggle.addEventListener('click', () => {
      const visible = input.type === 'password';
      input.type = visible ? 'text' : 'password';
      toggle.textContent = visible ? 'Masquer' : 'Afficher';
      toggle.setAttribute('aria-label', visible ? 'Masquer le mot de passe' : 'Afficher le mot de passe');
      toggle.setAttribute('aria-pressed', String(visible));
    });
  });
}
const passwordToggleStyle = document.createElement('style');
passwordToggleStyle.textContent = '.password-visibility-wrap{display:flex!important;position:relative;align-items:center;width:100%}.password-visibility-wrap>input{padding-right:82px!important;flex:1;min-width:0}.password-visibility-toggle{position:absolute;right:9px;top:50%;transform:translateY(-50%);border:0;background:transparent;color:#77736e;font-size:11px;font-weight:700;cursor:pointer;padding:7px}.password-visibility-toggle:hover{color:#FE5E04}';
document.head.appendChild(passwordToggleStyle);
enhancePasswordFields();
new MutationObserver(records => records.forEach(record => record.addedNodes.forEach(node => { if(node.nodeType===1){ if(node.matches?.('input[type="password"]')) enhancePasswordFields(node.parentNode || document); enhancePasswordFields(node); } }))).observe(document.documentElement,{childList:true,subtree:true});



/* MASQUER UNIQUEMENT L'ONGLET "LES ANNONCES" DANS LE MENU SUPERIEUR */
(function hideTopAnnouncementsTab(){
  const style = document.createElement('style');
  style.id = 'hide-top-announcements-tab';
  style.textContent = 'header nav a[href*="annonces.html"], header .main-nav a[href*="annonces.html"], header nav a[data-nav="annonces"] { display:none !important; }';
  if (!document.getElementById(style.id)) document.head.appendChild(style);
  const hide = () => {
    document.querySelectorAll('header nav a, header .main-nav a').forEach(link => {
      const label = (link.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
      const href = (link.getAttribute('href') || '').toLowerCase();
      if (label === 'les annonces' || href.endsWith('/annonces.html') || href === 'annonces.html') {
        link.style.setProperty('display', 'none', 'important');
        link.setAttribute('aria-hidden', 'true');
      }
    });
  };
  hide();
  document.addEventListener('DOMContentLoaded', hide);
  new MutationObserver(hide).observe(document.documentElement, {childList:true, subtree:true});
})();


/* NAVIGATION MOBILE */
(function addMobileNavigation(){
  if (!document.body || document.querySelector('.pl-mobile-nav')) return;
  const items = [
    {href:'index.html', icon:'M3 10 12 3l9 7v10H15v-7H9v7H3Z', label:'Accueil', match:['/','index.html']},
    {href:'recherche.html', icon:'M17 17l4 4 M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0Z', label:'Rechercher', match:['recherche.html','annonces.html']},
    {href:'deposer-une-annonce.html', icon:'M5 12h14M12 5v14', label:'Créer', match:['deposer-une-annonce.html']},
    {href:'messagerie.html', icon:'M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6 4ZM8 8h8M8 12h5', label:'Messages', match:['messagerie.html']},
    {href:'mon-compte.html', icon:'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21a8 7 0 0 1 16 0Z', label:'Mon compte', match:['mon-compte.html','connexion.html','inscription.html','profil.html']}
  ];
  const path = location.pathname.toLowerCase();
  const nav = document.createElement('nav');
  nav.className = 'pl-mobile-nav';
  nav.setAttribute('aria-label','Navigation mobile');
  nav.innerHTML = items.map(item => {
    const active = item.match.some(part => part === '/' ? path === '/' : path.endsWith(part));
    return '<a href="'+item.href+'"'+(active?' aria-current="page"':'')+'><span class="pl-mobile-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+item.icon+'"/></svg></span><span>'+item.label+'</span></a>';
  }).join('');
  document.body.appendChild(nav);
  const style = document.createElement('style');
  style.textContent = '.pl-mobile-nav{display:none}@media(max-width:760px){body{padding-bottom:calc(68px + env(safe-area-inset-bottom))}.pl-mobile-nav{position:fixed;z-index:60;left:0;right:0;bottom:0;display:grid;grid-template-columns:repeat(5,minmax(0,1fr));align-items:center;padding:7px 8px calc(7px + env(safe-area-inset-bottom));background:rgba(255,255,255,.97);border-top:1px solid #e9e5df;box-shadow:0 -6px 22px rgba(32,25,17,.08);backdrop-filter:blur(12px)}.pl-mobile-nav a{min-width:0;min-height:48px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;color:#77736e;font:600 10px/1.2 "DM Sans",sans-serif;text-align:center}.pl-mobile-nav a[aria-current="page"]{color:#FE5E04}.pl-mobile-icon{font-size:21px;line-height:1}.pl-mobile-nav a:focus-visible{outline:2px solid #FE5E04;outline-offset:-2px;border-radius:8px}body:has(input:not([type=checkbox]):not([type=radio]):focus) .pl-mobile-nav,body:has(textarea:focus) .pl-mobile-nav,body:has(select:focus) .pl-mobile-nav{transform:translateY(110%);transition:transform .18s ease}}';
  document.head.appendChild(style);
})();


/* COMPTEUR DE MESSAGES NON LUS POUR LA NAVIGATION MOBILE */
let inboxRequest = 0;
function refreshInboxBadge(){
  return readInboxBadge().catch(error=>window.plIssue?.('messages',error,'promise'));
}
async function readInboxBadge(){
  const request = ++inboxRequest;
  const link = document.querySelector('.pl-mobile-nav a[href="messagerie.html"]');
  if (!link) return;
  const user = authSession?.user?.id;
  if (!user || !db) {link.querySelector('.pl-mobile-unread-badge')?.remove();return;}
  const {data,error} = await db.rpc('pl_unread_counts');
  if(error || request!==inboxRequest || user!==authSession?.user?.id)return;
  const count = data.reduce((sum,row)=>sum+Number(row.unread_count),0);
  link.querySelector('.pl-mobile-unread-badge')?.remove();
  if(!count)return;
  const badge=document.createElement('span');
  badge.className='pl-mobile-unread-badge';
  badge.textContent=count>99?'99+':String(count);
  badge.setAttribute('aria-label',count+' message'+(count>1?'s non lus':' non lu'));
  link.append(badge);
}
window.placeLocaleReady.then(refreshInboxBadge).catch(error=>window.plIssue?.('session',error,'promise'));
window.addEventListener('place-locale:notifications-changed',refreshInboxBadge);
window.addEventListener('pageshow',refreshInboxBadge);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshInboxBadge();});
setInterval(()=>{if(!document.hidden)refreshInboxBadge();},30000);

/* RACCOURCI ET COMPTEUR DES NOTIFICATIONS */

function renderNotificationShortcut() {
  const header = $('header.header') || $('header');
  if (!header) return;
  let actions = $('.header-actions', header);
  if (!actions && authSession?.user) {
    actions = document.createElement('div');
    actions.className = 'header-actions';
    header.appendChild(actions);
    const menuButton = $('#mobileMenu', header);
    if (menuButton) actions.appendChild(menuButton);
  }

  let link = actions?.querySelector('.notification-shortcut');
  if (!authSession?.user) {
    link?.remove();
    return;
  }
  if (!actions) return;
  if (!link) {
    link = document.createElement('a');
    link.className = 'notification-shortcut';
    link.href = 'notifications.html';
    link.setAttribute('aria-label', 'Notifications');
    link.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg><span class="notification-shortcut-badge" aria-hidden="true" hidden></span>';
    actions.prepend(link);
  }
  // Auth callbacks must release the Supabase lock before querying the API.
  setTimeout(refreshNotificationCount, 0);
}

let notificationCountRequest = 0;
async function refreshNotificationCount() {
  const request = ++notificationCountRequest;
  const link = $('.notification-shortcut');
  const userId = authSession?.user?.id;
  if (!link || !userId || !db) return;
  try {
    const {count, error} = await db.from('pl_notifications')
      .select('id', {count:'exact', head:true}).eq('recipient_id', userId).is('read_at', null);
    if (error || request !== notificationCountRequest || authSession?.user?.id !== userId) return;
    const badge = $('.notification-shortcut-badge', link);
    badge.textContent = count > 99 ? '99+' : String(count || '');
    badge.hidden = !count;
    link.setAttribute('aria-label', count ? 'Notifications : ' + count + ' non lue' + (count > 1 ? 's' : '') : 'Notifications');
  } catch (error) {
    console.warn('Compteur des notifications indisponible.', error);
  }
}

window.addEventListener('place-locale:notifications-changed', refreshNotificationCount);
window.addEventListener('pageshow', refreshNotificationCount);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) refreshNotificationCount();
});
setInterval(() => {
  if (!document.hidden) refreshNotificationCount();
}, 30000);
