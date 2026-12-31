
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
let communesPromise = null;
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
      if (_event === 'INITIAL_SESSION' && session?.user?.id===authSession?.user?.id) return;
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
    let scheduled=false;
    const queueRefresh=()=>{
      if(scheduled)return;
      scheduled=true;
      const run=()=>{
        if(document.hidden){document.addEventListener('visibilitychange',run,{once:true});return}
        scheduled=false;
        loadListings().catch(error=>window.plIssue?.('ads',error,'promise'));
      };
      setTimeout(run,350+Math.random()*1800);
    };
    db.channel('place-locale-listings-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'listings' }, queueRefresh)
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
  if(document.body.classList.contains("page-home"))loadCommunes().then(chooseProfileCity).catch(()=>{});else chooseProfileCity();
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
      color:#45403e;
      background:transparent;
      font-size:13px;
      font-weight:650;
      line-height:1.15;
      text-decoration:none;
      white-space:nowrap;
      transition:background .18s ease,color .18s ease,border-color .18s ease,transform .18s ease;
    }
    .header .main-nav .pl-nav-link:hover {
      color:#a8460b;
      background:#f7f7f6;
      border-color:#f3f3f2;
      transform:translateY(-1px);
    }
    .header .main-nav .pl-nav-link[aria-current="page"] {
      color:#a8460b;
      background:#f7f7f6;
      border-color:#ededeb;
    }
    .header .main-nav .pl-nav-link.pl-nav-outline {
      border-color:#ededeb;
      color:#c4520c;
      background:#fff;
    }
    .header .main-nav .pl-nav-link.pl-nav-primary {
      color:#191919;
      border-color:#ff6b10;
      background:#ff6b10;
      box-shadow:0 5px 13px rgba(255,107,16,.16);
    }
    .header .main-nav .pl-nav-link.pl-nav-primary:hover {
      color:#191919;
      border-color:#e6600e;
      background:#e6600e;
    }
    .header .header-actions > a { display:none !important; }
    .header .header-actions > .notification-shortcut {
      display:inline-flex !important; position:relative; align-items:center;
      justify-content:center; width:44px; height:44px; flex:none;
      border:1px solid #dedede; border-radius:12px; color:#292929;
      background:#fff; text-decoration:none;
    }
    .notification-shortcut:hover { background:#f7f7f6; }
    .notification-shortcut:focus-visible { outline:2px solid #a8460b; outline-offset:3px; }
    .notification-shortcut svg { width:21px; height:21px; }
    .notification-shortcut-badge {
      position:absolute; top:-4px; right:-4px; min-width:17px;
      padding:2px 4px; border-radius:999px; background:#ff6b10;
      color:#191919; text-align:center; font-size:11px; line-height:1.2;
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

const jumpLayout = window.matchMedia('(min-width:1181px)');
function placeShortcuts(group){
  const origin=document.getElementById('jumpOrigin');
  const account=document.querySelector('#pl-main-nav .pl-nav-outline');
  if(!origin||!group)return;
  if(jumpLayout.matches&&account)account.before(group);
  else origin.after(group);
}
jumpLayout.addEventListener('change',()=>placeShortcuts(document.querySelector('.pl-jumps')));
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
    { label:'Acheter', href:'recherche.html' },
    { label:'Les annonces', href:'annonces.html' },
    { label:'Catégories', href:'categories.html' },
    { label:'Les recherches', href:'/#demandes' },
    { label:'Espace Pro', href:'professionnels.html' }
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
  const shortcuts=document.querySelector('.pl-jumps');
  nav.innerHTML = items.map(item => {
    const classes = ['pl-nav-link'];
    if (item.style === 'outline') classes.push('pl-nav-outline');
    if (item.style === 'primary') classes.push('pl-nav-primary');
    const active = currentFile === item.href ? ' aria-current="page"' : '';
    return `<a class="${classes.join(' ')}" href="${item.href}"${active}>${item.label}</a>`;
  }).join('');

  placeShortcuts(shortcuts);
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

  // Trier aussi par identifiant pour stabiliser les pages en cas de dates identiques.
  let error=null;
  const unique=new Map();
  for(let offset=0;;offset+=500){
    let query=db.from('listings').select('*').eq('status','published');
    if($('#offres-du-moment'))query=query.order('boosted_until',{ascending:false,nullsFirst:false});
    const page=await query.order('created_at',{ascending:false}).order('id',{ascending:false}).range(offset,offset+499);
    if(page.error){error=page.error;break}
    const size=unique.size;
    for(const row of page.data||[])unique.set(row.id,row);
    if(!page.data||page.data.length<500||unique.size===size)break;
  }
  const data=Array.from(unique.values());
  if (error) {
    window.plCatalogError=true;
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
    if(empty){for(const x of empty.querySelectorAll('.pl-v2,.plActions'))x.hidden=true;
    if(!empty.querySelector('[data-retry]')){const b=document.createElement('button');b.dataset.retry='1';b.textContent='Réessayer';b.onclick=()=>location.reload();empty.append(b)}}
    return;
  }

  window.plCatalogError=false;
  // Accepte les différentes valeurs de statut déjà présentes en base.
  // Les annonces brouillon/refusées/suspendues ne sont jamais affichées publiquement.
  const publicStatuses = new Set(['published']);
  const rows = (data || []).filter(item => {
    const status = normalize(item.status || item.statut || '');
    return publicStatuses.has(status);
  });
  const ids = rows.map(item => item.id);
  const photosByListing = {};
  // Photos statiques réservées aux cinq annonces d’exemple, retirées avec leurs annonces.
  const exampleIds = new Set([
    "13e854b1-316b-4140-953c-b8a82d658921",
    "bfe63496-b74f-4aee-9105-d58454fab01d",
    "ae2bcef7-feff-4fe6-b873-a8f9479ba303",
    "d5b7f1b1-85a9-4fae-8756-1a958fd4d176",
    "6351b680-01c2-44e9-8ce3-fbab0d72140c"
]);
  for (const {id} of rows) {
    if (exampleIds.has(id)) photosByListing[id] = [0, 1].map(n => '/assets/exemples/' + id + '-' + n + '.webp');
  }

  if (ids.length) {
    const photos=[];
    let next=0;
    await Promise.all(Array.from({length:Math.min(3,Math.ceil(ids.length/80))},async()=>{
      while(next<ids.length){
        const part=ids.slice(next,next+80);next+=80;
        const batch=await db.from('listing_photos').select('*').in('listing_id',part);
        if(batch.error)window.plIssue?.('photos',batch.error);
        else photos.push(...(batch.data||[]));
      }
    }));
    {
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
  const plus=new Set(),handles={};
  let badges={};const ambassadors=new Set();
  for(let i=0;i<owners.length;i+=100){
    const p_ids=owners.slice(i,i+100);
    await Promise.all(['pl_listing_handles','pl_plus_badges','pl_ambassador_info','pl_badges'].map(async name=>{
      try{
        const {data,error}=await db.rpc(name,{p_ids});
        if(error||!data)return;
        if(name==='pl_listing_handles')Object.assign(handles,data);
        if(name==='pl_plus_badges'&&Array.isArray(data))data.forEach(id=>plus.add(id));
        if(name==='pl_ambassador_info')for(const id of data.verified||[])ambassadors.add(id);
        if(name==='pl_badges')Object.assign(badges,data);
      }catch{ /* Une erreur de badge ne doit pas masquer les annonces. */ }
    }));
  }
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
    seller: typeof handles[item.seller_id]==='string'&&handles[item.seller_id].trim()?handles[item.seller_id]:'Membre Place Local',
    sellerHandle: typeof handles[item.seller_id]==='string'?handles[item.seller_id]:'',
    featuredUntil: item.featured_until || null,
    pro:badges[item.seller_id]==='pro'||ambassadors.has(item.seller_id),
    date: item.created_at || '',
    boostedUntil: item.boosted_until || null,
    images: photosByListing[item.id] || []
  }));

  // Une seule source de données pour l’accueil (« Annonces récentes »)
  // et la page « Les annonces » : uniquement les annonces publiques publiées
  // (avec les annonces personnelles conservées dans l’espace du vendeur).
  window.placeLocaleListings = listings;window.plCompareSync?.();

  if (document.body.classList.contains('page-detail')) {
    renderListingDetail();
  } else if (document.body.classList.contains('page-favorites')) {
    showFavorites();
  } else {
    render();
  }
}

/* ICÔNES */

function applianceIcon(item) {
  const title = normalize(item?.title || '');
  const pictogram = /grille[ -]?pain|toaster/.test(title)
    ? '<path d="M17 25V15C8 3 39 2 34 15v10M31 25V15C26 4 56 3 48 15v10" fill="#ffc29d"/><rect x="7" y="24" width="50" height="28" rx="8" fill="#fff"/><path d="M16 31h30M15 52v4m34-4v4"/><circle cx="47" cy="42" r="4" fill="#ff6b10"/>'
    : /air[ -]?fryer|friteuse/.test(title)
    ? '<rect x="13" y="6" width="38" height="50" rx="12" fill="#fff"/><path d="M14 25h36M21 34h22v12H21z" fill="#ffc29d"/><circle cx="32" cy="16" r="4" fill="#ff6b10"/><rect x="29" y="31" width="6" height="18" rx="3" fill="#fff"/>'
    : /fromagere|yaourtiere/.test(title)
    ? '<path d="M10 36V23Q10 13 32 13T54 23V36M26 13V9h12v4" fill="#fff"/><path d="M7 36h50v10q0 6-7 6H14q-7 0-7-6Z" fill="#ffc29d"/><path d="M16 36V23h12v13m8 0V23h12v13"/><circle cx="32" cy="44" r="3" fill="#fff"/>'
    : '';
  if (pictogram) return '<svg viewBox="0 0 64 64" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">'+pictogram+'</svg>';
  return '<svg viewBox="0 0 64 64" aria-hidden="true"><rect x="14" y="7" width="36" height="50" rx="5" fill="none" stroke="currentColor" stroke-width="2.4"/><circle cx="32" cy="35" r="12" fill="none" stroke="currentColor" stroke-width="2.4"/><circle cx="22" cy="15" r="1.7" fill="currentColor"/><path d="M29 15h13" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';
}

function pinIcon() {
  return '<svg class="location-pin-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M19 10c0 5-7 10-7 10S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2.3"/></svg>';
}

/* AFFICHAGE DES ANNONCES */

function ambassadorBadge(item){
  if(item.plus)return '<span class="pl-plus-badge" title="Membre Place Local +"><span class="pl-plus-symbol" aria-hidden="true"><span>+</span></span><span class="pl-plus-label"><span>Membre</span><strong>Place Local <b>+</b></strong></span></span>'+ambassadorBadge({...item,plus:false});
  if(!item.ambassador&&['verified','pro'].includes(item.badge))return '<span style="display:inline-block;font:700 12px system-ui;border-radius:9px;padding:6px 9px;margin:6px 0;background:#e6f4f0;color:#12534a">'+(item.badge==='pro'?'◆ Professionnel':'Particulier')+'</span>';
  return item.ambassador ? '<span title="Statut Ambassadeur confirmé par Place Local" style="display:inline-flex;align-items:center;gap:5px;flex-wrap:wrap;max-width:100%;margin:5px 0;padding:5px 9px;border-radius:12px;background:#f3f3f2;color:#1b1917;font:700 12px/1.3 system-ui;text-transform:none;letter-spacing:normal">Ambassadeur Place Local <span style="display:inline-flex;align-items:center;gap:4px;color:#823608"><i aria-hidden="true" style="font:800 12px/17px system-ui;text-align:center;width:17px;border-radius:50%;background:#ff6b10;color:#151515">✓</i></span></span>' : '';
}
window.plAmbassadorBadge=ambassadorBadge;
function localName(value){
 const t=value.trim().replace(/machine [aà] caf[eé]\b/iu,'machine à café').replace(/machine [aà] caf[eé](?=\s|$)/iu,'machine à café');
 if(/machine à café/i.test(t)&&!/(cafetiere|piece|joint|filtre|reservoir|pompe|dosette|accessoire|capsule)/.test(normalize(t)))return ('Cafetière '+t.replace(/machine à café/i,'').trim()).trim();
 return t;
}
function plSearchText(value){
 return normalize(value).replace(/[’'–-]/g,' ').replace(/\b(?:machines? a cafe|cafetieres?)\b/g,'cafetiere').replace(/\b(?:machines? a laver|lave linge)\b/g,'lave linge').replace(/\b(?:frigos?|refrigerateurs?)\b/g,'refrigerateur').replace(/\belectromenagers?\b/g,'electromenager').replace(/\b(?:de|d|a|le|la|les)\b/g,' ').replace(/\s+/g,' ').trim()
}
function plMatches(item,q){
 const source=plSearchText([item.title,item.brand,item.category,item.description,item.city,item.postalCode,'électroménager occasion',!item.wanted&&item.price===0?'don gratuit':''].join(' '));
 return plSearchText(q).split(' ').every(w=>source.includes(w))
}
function deviceLabel(item){
  const title=localName(item.title) || item.category || 'Électroménager';
  const brand=String(item.brand||'').trim();if(/^(toutes marques|peu importe|autre|sans marque)$/i.test(brand))return title;
  return brand && !normalize(title).includes(normalize(brand)) ? title+' '+brand : title;
}
function listingAmount(item) {
  const amount=Number(item.price||0).toLocaleString('fr-FR')+' €';
  return item.wanted ? 'Budget max. '+amount : Number(item.price)===0?'Don':amount;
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
function featuredBoost(item) {
  return activeBoost(item)&&Date.parse(item.featuredUntil)>Date.now();
}
function ownerMeta(item,linked=true) {
  const name=String(item.sellerHandle||'').trim();
  const label=name?'@'+name.replace(/^@/,''):'Membre Place Local';
  const fallback=name?name.replace(/^@/,'').slice(0,1).toLocaleUpperCase('fr-FR'):'PL';
  const inner='<span class="pl-card-avatar"><span class="pl-avatar-fallback" aria-hidden="true">'+escapeHTML(fallback)+'</span>'+(item.sellerId?'<img class="pl-avatar" alt="" width="34" height="34" hidden data-avatar="'+escapeHTML(item.sellerId)+'">':'')+'</span><span class="pl-owner-name">'+escapeHTML(label)+'</span>';
  return linked&&item.sellerId?'<a class="pl-card-owner" href="/profil.html?id='+encodeURIComponent(item.sellerId)+'" title="Voir le profil de '+escapeHTML(label)+'">'+inner+'</a>':'<span class="pl-card-owner">'+inner+'</span>';
}
function boostStamp(item){return activeBoost(item)?'<span class="listing-boost-badge pl-boost-chip"><svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8 13V3m-4 4 4-4 4 4"/></svg> Boostée</span>':'';}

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
      const now=new Date().toISOString();
      const {data,error}=await db.from('listings').select('id,boosted_until,featured_until')
        .eq('status','published').gt('boosted_until',now);
      if(error)throw error;
      if(!Array.isArray(data))throw new TypeError('Invalid listings response');
      const current=new Map(listings.filter(activeBoost).map(item=>[String(item.id),[item.boostedUntil,item.featuredUntil].join('|')]));
      if(data.length!==current.size||data.some(item=>current.get(String(item.id))!==[item.boosted_until,item.featured_until].join('|'))){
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
    const next=listings.filter(featuredBoost).sort((a,b)=>Date.parse(b.featuredUntil)-Date.parse(a.featuredUntil));
    if(next.length){
      const delay=Math.min(...next.map(item=>Date.parse(item.featuredUntil)))-Date.now();
      expires=setTimeout(()=>render(),Math.max(20,Math.min(delay+20,2147483647)));
    }
    const view=JSON.stringify(next);
    if(view!==lastView){
      lastView=view;
      offers=next;
      section.hidden=false;
      section.classList.toggle('has-moments',offers.length>0);
      controls.hidden=offers.length<2;
      track.classList.toggle('pair',offers.length>1);
      $('#momentNote').textContent=offers.length?'Annonces sponsorisées · Boost 30 jours':'Votre annonce ici avec le boost de 30 jours · 8,99 €.';
      track.innerHTML=offers.map(item=>{
        const title=escapeHTML(item.title);
        const photo=plCard(item.images[0]);
        return `<article class="moment-card">${flagButton(item)}
          <a href="${window.plSEO?.[item.id]||'annonce.html?id='+encodeURIComponent(item.id)}">
            <div class="moment-photo">${photo?'<img loading="lazy" alt="'+title+'" decoding="async" src="'+escapeHTML(photo)+'">':applianceIcon(item)}</div>
            <div class="moment-copy">
              <div class="pl-moment-owner">${ownerMeta(item,false)}</div>
              <small>${item.wanted?'Recherche · ':''}${escapeHTML(item.category)}</small>
              <h3>${title}</h3>
              <strong class="pl-moment-price">${listingAmount(item)}</strong>
              <span class="pl-moment-location">${pinIcon()} ${escapeHTML(item.city)} ${escapeHTML(item.postalCode)}</span>
            </div>
          </a>
          <button class="favorite-btn" type="button" data-fav="${escapeHTML(item.id)}"></button>
        </article>`;
      }).join('');
      window.plShowPhotos?.(track);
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
    render();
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

  const q = normalize($('#searchInput')?.value || '');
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
    (!resultKind || item.wanted===(resultKind==="wanted")) &&
    (!q || plMatches(item,q)) &&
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

  if(document.body.classList.contains('page-search')&&['q','lieu','categorie','distance','type','alerte'].some(k=>new URLSearchParams(location.search).has(k))&&!document.head.querySelector('meta[name=robots]')){
    const filterRobots=document.createElement('meta');filterRobots.name='robots';filterRobots.content='noindex,follow';document.head.append(filterRobots);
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
    count.textContent =
      `${results.length} annonce${results.length > 1 ? 's' : ''}`;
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
    const photo = plCard(item.images?.[0]) || '';
    const isFav = favorites.includes(String(item.id));

    return `<article class="listing-card" data-id="${escapeHTML(item.id)}" aria-label="${escapeHTML(item.title)}">
      <div class="pl-card-meta">
        ${ownerMeta(item)}
        <span class="pl-card-time">${isUrgent(item)?urgentStamp(item):''}${cardDate(item.date)}</span>
      </div>
      <div class="listing-photo" style="position:relative">
        ${flagButton(item)}
        ${photoPicker(item)}
        ${photo
          ? `<img src="${escapeHTML(photo)}" alt="${escapeHTML(deviceLabel(item))}" decoding="async" loading="lazy">`
          : `<div class="photo-placeholder">${applianceIcon(item)}</div>`}

        ${boostStamp(item)}


        <button class="favorite-btn ${isFav ? 'active' : ''}"
          data-fav="${escapeHTML(item.id)}"
          aria-label="Ajouter aux favoris">
          ${isFav ? '♥' : '♡'}
        </button>
      </div>

      <div class="listing-info">
        ${ambassadorBadge(item)}
        <div class="listing-category">
          ${escapeHTML(item.category)} · ${escapeHTML(item.brand)}
        </div>

        <h3><a href="${window.plSEO?.[item.id]||'annonce.html?id='+encodeURIComponent(item.id)}">${item.wanted?'Recherche · ':''}${escapeHTML(localName(item.title))}</a></h3>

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

  const more=$('#plMore'),chips=$('#plCriteria');
  if(chips){
    const criteria=['categoryFilter','stateFilter','departmentFilter','sellerTypeFilter','priceMin','priceMax','distanceFilter'];
    chips.replaceChildren();
    for(const name of criteria){
      const field=document.getElementById(name);
      if(!field?.value)continue;
      const label=field.selectedOptions?.[0]?.textContent||((name==='priceMin'?'Dès ':'Jusqu’à ')+field.value+' €');
      const chip=document.createElement('button');
      chip.type='button';chip.textContent=label+' ×';chip.setAttribute('aria-label','Retirer le filtre '+label);
      chip.onclick=()=>{field.value='';field.dispatchEvent(new Event('input',{bubbles:true}));(chips.firstElementChild||$('#filterToggle'))?.focus()};
      chips.appendChild(chip);
    }
  }
  if(more){
    const sig=JSON.stringify([q,loc,cat,state,dep,minPrice,maxPrice,sellerType,radius,sort,resultKind]);
    if(more.dataset.search!==sig){more.dataset.search=sig;more.dataset.limit='24'}
    const limit=Number(more.dataset.limit);
    grid.innerHTML=renderCards(results.slice(0,limit));
    more.hidden=limit>=results.length;
    more.textContent='Afficher la suite · '+Math.min(limit,results.length)+' sur '+results.length;
    more.onclick=()=>{more.dataset.limit=String(limit+24);render();grid.querySelectorAll('article')[limit]?.querySelector('h3 a')?.focus()};
  }else grid.innerHTML=renderCards(wantedGrid?results.slice(0,8):results);
  if(wantedGrid){
    wantedGrid.innerHTML=renderCards(requests.slice(0,4));
    $('#wantedCount').textContent=requests.length+' recherche'+(requests.length>1?'s':'');
    $('#wantedNearTitle').textContent=$('#nearTitle').textContent;
    $('#wantedEmpty').hidden=!!requests.length;
    $('#wantedEmpty span').textContent=listings.some(x=>x.wanted)?'Aucune recherche avec ces critères.':'Aucune recherche pour le moment.';
    if(!results.length && $('#emptyState h3'))$('#emptyState h3').textContent=listings.some(x=>!x.wanted)?'Aucune vente avec ces critères.':'Aucune vente pour le moment.';
  }

  window.plLocalResults?.(results,requests);
  window.plShowPhotos?.(grid);
  if(wantedGrid)window.plShowPhotos?.(wantedGrid);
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
  return '<button class="pl-photos" type="button" data-position="0" aria-label="Photo suivante, 1/'+item.images.length+'"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="6" width="18" height="15" rx="3"/><circle cx="12" cy="13" r="4"/><path d="M8 6l2-3h4l2 3"/></svg><span aria-live="polite">1/'+item.images.length+'</span></button>';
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
body button.pl-flag:is(:hover,:focus-visible){color:#ae490b;background:#f7f7f6;outline:2px solid #ff6b10}
#detailReport{display:flex;align-items:center;justify-content:center;gap:8px}
body img.pl-avatar{width:56px;height:56px;display:block;border-radius:50%;object-fit:cover;margin:8px 0}
body .conversation-row img.pl-avatar{width:34px;height:34px;flex:none;margin:0 8px 0 0}
body img.pl-avatar[hidden]{display:none}
#plKinds{display:flex;gap:4px;padding:5px;border:1px solid #ddd;background:#fff;border-radius:18px;margin:18px 0;width:min(100%,400px)}
#plKinds button{flex:1;min-width:0;padding:12px 0;border:none;border-radius:13px;line-height:1.35;font-family:inherit;font-weight:750;font-size:15px;cursor:pointer;color:#292929;background:transparent}
#plKinds [aria-selected=true]{background:#ff6b10;color:#191919}
#plKinds [aria-selected=false]:hover{background:#f3f3f2}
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

const photoCache=new Map();
// Observe the visible card, because the portrait itself starts hidden.
const plVisiblePortraits=typeof IntersectionObserver==='function'
  ? new IntersectionObserver(entries=>{
      const batch=[];
      for(const entry of entries){
        if(!entry.isIntersecting)continue;
        plVisiblePortraits.unobserve(entry.target);
        if(entry.target.isConnected)batch.push(...entry.target.querySelectorAll('img[data-avatar]'));
      }
      if(batch.length)void plLoadPortraits(batch);
    },{rootMargin:'120px'}) : null;
window.plShowPhotos=async root=>{
  if(!db||!root)return;
  const imgs=[...root.querySelectorAll('img[data-avatar]')];
  if(plVisiblePortraits && document.body.classList.contains('page-home') &&
     (root.id==='listingGrid'||root.id==='wantedGrid')){
    const immediate=[];
    for(const img of imgs){
      const card=img.closest('.listing-card');
      if(card)plVisiblePortraits.observe(card);
      else immediate.push(img);
    }
    return plLoadPortraits(immediate);
  }
  return plLoadPortraits(imgs);
};
async function plLoadPortraits(imgs){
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
      const monster=()=>{
        img.onerror=null;
        if(!picture&&img.closest('.pl-card-avatar')){img.hidden=true;return}
        if(!document.querySelector('link[data-pl-avatar-style],link[href*="portraits.css"]')){
          const css=document.createElement('link');css.rel='stylesheet';css.href='/assets/portraits.css?v=orange-clair1';css.dataset.plAvatarStyle='';document.head.append(css);
        }
        img.dataset.monster=picture?.preset??0;
        img.src='data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
        img.hidden=false;
      };
      if(picture?.jpeg){delete img.dataset.monster;img.onerror=monster;img.src='data:image/jpeg;base64,'+picture.jpeg;img.hidden=false}
      else monster();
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
    root.innerHTML = `<section class="detail-not-found"><h1>Cet appareil n’est plus disponible</h1><p>Cette annonce n'est plus disponible ou son adresse est incorrecte.</p><a class="detail-primary" href="recherche.html">Voir les annonces</a> <a href="/deposer-une-annonce.html?type=recherche">Publier ma recherche</a></section>`;
    const closed=()=>window.plClosed?.(root,id,listings).catch(()=>{});
    if(window.plClosed)closed();else document.addEventListener('DOMContentLoaded',closed,{once:true});
    return;
  }

  // Search metadata for public listing detail pages (no visual changes).
  const device=deviceLabel(item);
  const dept=String(item.postalCode).match(/^([0-9]{2})[0-9]{3}$/)?.[1];
  const where=item.city?' à '+item.city+(dept?' ('+dept+')':''):' en Auvergne-Rhône-Alpes';
  const seoTitle=document.body.dataset.adId&&document.querySelector('#prerender-schema')?document.title:(item.wanted?'Recherche · ':'')+device+where+' | Place Local';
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
  const seoDescription=(document.body.dataset.adId&&document.querySelector('#prerender-schema')&&document.querySelector('meta[name=description]')?.content)||[device+where, item.category, item.state, listingAmount(item)].filter(Boolean).join(' · ')+(item.wanted?'. Proposez votre appareil sur Place Local.':'. Contactez le vendeur sur Place Local pour une remise en main propre.');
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
  if(!item.wanted&&!document.body.hasAttribute('data-example')){
    const product={'@type':'Product',name:device,category:item.category};
    if(item.brand&&!/^(peu importe|toutes marques|autre|sans marque)$/i.test(item.brand.trim()))product.brand={'@type':'Brand',name:item.brand};
    if(item.price>0)product.offers={'@type':'Offer',price:item.price,priceCurrency:'EUR',url:seoUrl,availability:'https://schema.org/InStock'};
    if(item.price>0){
      if(item.state==='Reconditionné')product.offers.itemCondition='https://schema.org/RefurbishedCondition';
      else if(['Fonctionnel','Fonctionnel avec défaut'].includes(item.state))product.offers.itemCondition='https://schema.org/UsedCondition';
      else if(['À réparer','Pour pièces détachées'].includes(item.state))product.offers.itemCondition='https://schema.org/DamagedCondition';
      if(item.state)product.additionalProperty={'@type':'PropertyValue',name:'État déclaré',value:item.state};
      page.mainEntity=product;
    }
  }
  if(page.mainEntity?.offers && item.city)page.mainEntity.offers.availableAtOrFrom={'@type':'Place',address:{'@type':'PostalAddress',addressLocality:item.city,postalCode:item.postalCode,addressCountry:'FR'}};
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

  const handle=sellerProfile?.username||item.sellerHandle||'';
  const sellerIdentity={...item,sellerHandle:handle};
  const photos = item.images || [];
  const gallery = photos.length
    ? `<div class="detail-gallery">${photos.map((src, index) => `<img src="${escapeHTML(src)}" alt="${escapeHTML(deviceLabel(item))} – photo ${index + 1}" decoding="async" fetchpriority="${index ? 'low' : 'high'}" loading="${index ? 'lazy' : 'eager'}" >`).join('')}</div>`
    : `<div class="detail-no-photo">${applianceIcon(item)}<span>${item.wanted?'Appareil recherché':'Aucune photo disponible'}</span></div>`;
  const dateLabel = item.date ? new Date(item.date).toLocaleDateString('fr-FR') : 'Date non précisée';
  const locationLabel = [item.city, item.postalCode, item.department].filter(Boolean).join(' · ') || 'Localisation non renseignée';

  root.innerHTML = `
    <a class="detail-back" href="recherche.html">← Retour aux annonces</a>
    <div class="detail-layout">
      <section class="detail-main">
        ${gallery}
        <div class="detail-description-block">
          <div class="detail-eyebrow">${urgentStamp(item)} ${item.wanted?'Recherche · ':''}${escapeHTML(item.category || 'Électroménager')} · Publiée le ${escapeHTML(dateLabel)}</div>
          <h1>${escapeHTML(seoTitle.replace(/ \| Place Local$/, ""))}</h1><p>Intitulé du membre · ${escapeHTML(item.title)}</p>
          <div class="detail-price">${listingAmount(item)}</div>
          ${window.plTags?.(item,true)||''}${window.plCompare?.(item)||''}
          <div class="detail-specs">
            <div><small>Marque</small><strong>${escapeHTML(item.brand || 'Non renseignée')}</strong></div>
            <div><small>Modèle</small><strong>${escapeHTML(item.model || 'Non renseigné')}</strong></div>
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
          <div class="pl-detail-owner">${ownerMeta(sellerIdentity,true)}</div>
          ${item.pro?'<span class="detail-seller-type">Vendeur professionnel</span>':''}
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
  window.plLocalDetail?.(root,item);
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

function plCard(url){
  return url?.replace(/\.pl-full\.(webp|jpg)$/i,'.pl-card.$1');
}
window.plCard=plCard;
document.addEventListener('error',e=>{
 const img=e.target;
 if(!(img instanceof HTMLImageElement)||!img.src.includes('/listing-photos/'))return;
 if(/\.pl-card\.(webp|jpg)$/.test(img.src))img.src=img.src.replace('.pl-card.','.pl-full.');
 else if(/\.(jpe?g|png|webp)\.pl-full\.webp$/i.test(img.src))img.src=img.src.slice(0,-13);
},true);
async function compressImage(file){
 const img=new Image(),url=URL.createObjectURL(file);
 try{
  img.src=url;await img.decode();
  async function encode(max,q,mime){
   const ratio=Math.min(1,max/Math.max(img.naturalWidth,img.naturalHeight));
   const c=document.createElement('canvas');
   c.width=Math.max(1,Math.round(img.naturalWidth*ratio));
   c.height=Math.max(1,Math.round(img.naturalHeight*ratio));
   const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(img,0,0,c.width,c.height);
   const blob=await new Promise(ok=>c.toBlob(ok,mime,q));
   if(blob?.type===mime)return blob;
   if(mime==='image/webp')return encode(max,q,'image/jpeg');
   throw Error('Format indisponible');
  }
  const full=await encode(1600,.85,'image/webp');
  const card=await encode(568,.79,full.type);
  return {full,card,ext:full.type==='image/webp'?'webp':'jpg'};
 }finally{URL.revokeObjectURL(url)}
}
function plPhotoPicker(input,box){
 let files=[],urls=[];
 const line=document.createElement('p');line.setAttribute('role','status');box.before(line);
 box.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(min(158px,100%),1fr));gap:10px';
 function render(){
  urls.forEach(u=>URL.revokeObjectURL(u));urls=[];box.replaceChildren();
  if(typeof DataTransfer==='function'){
   const t=new DataTransfer();files.forEach(f=>t.items.add(f));input.files=t.files;
  }
  files.forEach((f,i)=>{
   const div=document.createElement('div'),img=new Image();
   img.alt='Photo '+(i+1);img.src=URL.createObjectURL(f);urls.push(img.src);
   img.style.cssText='display:block;width:100%;height:114px;object-fit:contain;background:#f8f6f3;border-radius:12px';
   div.append(img,document.createTextNode(i?'Photo '+(i+1):'Photo principale'),document.createElement('br'));
   for(const [delta,label,name] of [[-1,'←','Avancer'],[1,'→','Reculer'],[0,'Retirer','Retirer']]){
    const b=document.createElement('button');b.type='button';b.textContent=label;b.setAttribute('aria-label',name+' la photo '+(i+1));
    b.style.cssText='min-height:44px;min-width:42px;padding:5px;border:1px solid #ddd;background:white;border-radius:10px;cursor:pointer;margin:3px 2px 0 0';
    b.disabled=i+delta<0||i+delta>=files.length;
    b.onclick=()=>{files.splice(i,1);if(delta)files.splice(i+delta,0,f);line.textContent='';render();input.dispatchEvent(new Event('input',{bubbles:true}))};
    div.append(b);
   }
   box.append(div);
  });
 }
 input.onchange=()=>{
  line.textContent='';
  for(const f of input.files){
   if(!/^image\/(webp|jpeg|png)$/.test(f.type)){line.textContent='Choisissez une image JPG, PNG ou WebP.';continue}
   if(files.length===4){line.textContent='Quatre photos maximum. Retirez-en une avant d’en ajouter une autre.';break}
   files.push(f);
  }
  render();
 };
 input.form.addEventListener('reset',()=>{files=[];render()});
 return async()=>{
  const ready=[];
  for(const f of [...files]){
   try{ready.push(await compressImage(f))}
   catch{throw Error('Photo '+(ready.length+1)+' illisible. Retirez-la ou choisissez une autre image JPG, PNG ou WebP.')}
  }
  return ready;
 };
}
async function plPhotoUpload(client,prefix,pair,listing_id,sort_order){
 const store=client.storage.from('listing-photos');
 async function send(size){
  const path=prefix+'.pl-'+size+'.'+pair.ext;
  const {error}=await store.upload(path,pair[size],{contentType:pair[size].type,upsert:false});
  if(error)throw error;
  return path;
 }
 const full=await send('full');
 const path=full;
 try{await send('card')}catch{window.plIssue?.('upload',new Error('Miniature indisponible'))}
 const {error}=await client.from('listing_photos').insert({listing_id,storage_path:path,sort_order});
 if(error)throw error;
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

    <form class="modal-form" id="publishForm"><label style="display:block;margin:10px 0;font-size:14px"><input type="checkbox" id="deskCopy" style="width:auto"> En cas d’échec, transmettre au support le texte du dépôt et mon compte pour diagnostic (60 jours, hors photos et champ téléphone).</label>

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

  const preparePhotos=plPhotoPicker($('#photoUpload'),$('#photoPreview'));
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
      selectedPhotos=await preparePhotos();const listingId = crypto.randomUUID();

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
        await plPhotoUpload(db,authSession.user.id+'/'+listingId+'/'+(i+1),selectedPhotos[i],listingId,i+1);
      }
      window.plConversion?.('publish',listingId);
      closeModal();
      await loadListings();

      notify('Votre annonce a été publiée.');
    } catch (error) {
      window.plIssue?.(stage,error);console.error('Publication :', error);

      if(stage==='upload'){notify('Annonce créée, photo manquante. Vérifiez Mes annonces avant tout nouveau dépôt.');return}
      notify(/^Photo /.test(error.message)?error.message:'Publication impossible. Vérifiez les champs et votre connexion.');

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
    if (error) throw new Error(error.code === 'invalid_credentials' ? invalid : error.message);
    return data.user;
  }
  const handle = identifier.replace(/^@/, '');
  if (!/^[a-z0-9._-]{3,24}$/.test(handle)) {
    throw new Error('Saisissez un nom d’utilisateur valide ou votre adresse e-mail.');
  }
  const { data, error } = await client.functions.invoke('login-by-handle', {
    body: reset ? { action: 'reset', handle } : { action: 'login', handle, password }
  });
  if (error) throw new Error(error.context?.status === 429
    ? 'Trop de tentatives. Réessayez dans quelques minutes.'
    : 'Service indisponible. Réessayez avec votre adresse e-mail.');
  if (!data?.ok) throw new Error(invalid);
  if (reset) return;
  const result = await client.auth.setSession({access_token: data.access_token, refresh_token: data.refresh_token});
  if (result.error || !result.data.user) throw new Error('Connexion interrompue. Réessayez.');
  return result.data.user;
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
  if(!$('#nearby')||locationChoice||$('#nearLocate').disabled||!document.body.classList.contains('page-home')||!cityIndex.size)return;
  const profile=currentProfile||authSession?.user?.user_metadata;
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
  if(!params.get('lieu')&&document.body.classList.contains('page-home')&&!authSession?.user)return;
  loadCommunes().then(()=>{
    const city=resolveCity(params.get('lieu'),params.get('cp'));
    if(city && input.value===params.get('lieu')){
      const local=params.get('tri')==='proximite';
      if(local && $('#sortSelect'))$('#sortSelect').value='nearest';
      setOrigin(city,params.get('distance')||(local?'':'30'));
    }
    else chooseProfileCity();
  }).catch(()=>{info.textContent='Les distances sont indisponibles. La recherche par nom de ville reste accessible.';});
}

let regionalData;
async function loadCommunes() {
  if(!window.plRegion && document.body.classList.contains('page-home')){
    regionalData ||= loadScript('/assets/communes-ara.js').catch(()=>{});
    await regionalData;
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
  const autocompleteStyle = document.createElement('style');
  autocompleteStyle.textContent = '.search-field.location-field,.search-control.search-location{position:relative}.search-city-suggestions{position:absolute;z-index:1000;top:calc(100% + 5px);left:0;right:0;max-height:230px;overflow-y:auto;display:flex;flex-direction:column;gap:0;background:#fff;border:1px solid #f3f3f2;border-radius:9px;box-shadow:0 8px 22px #1d1b1914;padding:3px}.search-city-suggestions.hidden{display:none}.search-city-suggestions .city-suggestion{display:grid;grid-template-columns:minmax(0,1fr) auto;grid-template-rows:auto auto;align-items:center;column-gap:12px;row-gap:1px;width:100%;min-height:38px;text-align:left;padding:6px 9px;border:0;border-bottom:1px solid #f3f0ec;border-radius:5px;background:#fff;cursor:pointer;color:#292724}.search-city-suggestions .city-suggestion:last-of-type{border-bottom:0}.search-city-suggestions .city-suggestion:hover,.search-city-suggestions .city-suggestion:focus{background:#fafaf9;outline:none}.search-city-suggestions .city-suggestion span{grid-column:1;grid-row:1 / span 2;min-width:0;font:600 12px/1.3 \'DM Sans\',sans-serif}.search-city-suggestions .city-suggestion b{grid-column:2;grid-row:1;color:#4f4a44;font:700 11px/1.2 \'DM Sans\',sans-serif}.search-city-suggestions .city-suggestion small{grid-column:2;grid-row:2;color:#8b847c;font-size:9px;line-height:1.2}.search-city-suggestions .city-suggestion-note{margin:0;padding:6px 9px;color:#8b847c;font-size:10px}';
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
          list.classList.add('hidden');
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
      <div class="pl-card-meta">${ownerMeta(item)}<span class="pl-card-time">${isUrgent(item)?urgentStamp(item):''}${cardDate(item.date)}</span></div>
      <div class="listing-photo" style="position:relative">
        ${flagButton(item)}
        ${photoPicker(item)}
        ${item.images?.[0]
          ? `<img loading="lazy" src="${escapeHTML(plCard(item.images[0]))}" alt="${escapeHTML(deviceLabel(item))}">`
          : applianceIcon(item)}

        ${boostStamp(item)}<button class="favorite-btn active"
          data-fav="${escapeHTML(item.id)}">♥</button>
      </div>

      <div class="listing-info">
        ${ambassadorBadge(item)}
        <h3><a href="${window.plSEO?.[item.id]||'annonce.html?id='+encodeURIComponent(item.id)}">${item.wanted?'Recherche · ':''}${escapeHTML(localName(item.title))}</a></h3>

        <div class="listing-price">
          ${listingAmount(item)}
        </div>

        <div class="listing-details">
          <span>${escapeHTML(item.city)}</span>
        </div>
      </div>
    </article>
  `).join('');

  window.plShowPhotos?.(grid);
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

$('#searchForm')?.addEventListener('submit', event => {
  event.preventDefault();

  const params = new URLSearchParams();

  const q = $('#searchInput')?.value.trim();
  const lieu = $('#locationInput')?.value.trim();
  const cat = $('#categoryFilter')?.value;

  if (q) params.set('q', q);
  if($('#nearby')&&lieu&&!selectedSearchCity){
    const city=resolveCity(lieu);
    if(city)setOrigin(city,$('#distanceFilter').value||'30');
  }
  if(selectedSearchCity?.postalCode)params.set('cp',selectedSearchCity.postalCode);
  if (lieu) params.set('lieu', lieu);
  if (cat) params.set('categorie', cat);
  const radius = $('#distanceFilter')?.value;
  if (radius) params.set('distance', radius);

  if (document.body.classList.contains('page-search')||selectedSearchCity?.gps) {
    render();

    $('#annonces')?.scrollIntoView({
      behavior: 'smooth'
    });
  } else {
    location.href =
      `recherche.html${params.toString() ? '?' + params.toString() : ''}`;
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
    img.src=plCard(images[i]);
    picker.dataset.position=String(i);
    picker.querySelector('span').textContent=(i+1)+'/'+images.length;
    picker.setAttribute('aria-label','Photo suivante, '+(i+1)+'/'+images.length);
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
passwordToggleStyle.textContent = '.password-visibility-wrap{display:flex!important;position:relative;align-items:center;width:100%}.password-visibility-wrap>input{padding-right:82px!important;flex:1;min-width:0}.password-visibility-toggle{position:absolute;right:9px;top:50%;transform:translateY(-50%);border:0;background:transparent;color:#77726f;font-size:11px;font-weight:700;cursor:pointer;padding:7px}.password-visibility-toggle:hover{color:#a8460b}';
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
  const nav=document.querySelector('header .main-nav');
  if(nav)new MutationObserver(hide).observe(nav, {childList:true, subtree:true});
})();


/* NAVIGATION MOBILE */
(function addMobileNavigation(){
  if (!document.body || document.querySelector('.pl-mobile-nav')) return;
  const items = [
    {href:'index.html', icon:'M3 10 12 3l9 7v10H15v-7H9v7H3Z', label:'Accueil', match:['/','index.html']},
    {href:'recherche.html', icon:'M17 17l4 4 M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0Z', label:'Recherche', match:['recherche.html','annonces.html']},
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
  style.textContent = '.pl-mobile-nav{display:none}@media(max-width:760px){body{padding-bottom:calc(68px + env(safe-area-inset-bottom))}.pl-mobile-nav{position:fixed;z-index:60;left:0;right:0;bottom:0;display:grid;grid-template-columns:repeat(5,minmax(0,1fr));align-items:center;padding:7px 8px calc(7px + env(safe-area-inset-bottom));background:rgba(255,255,255,.97);border-top:1px solid #e9e5df;box-shadow:0 -6px 22px rgba(32,25,17,.08);backdrop-filter:blur(12px)}.pl-mobile-nav a{min-width:0;min-height:48px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;color:#77726f;font:600 10px/1.2 "DM Sans",sans-serif;text-align:center}.pl-mobile-nav a[aria-current="page"]{color:#a8460b}.pl-mobile-icon{font-size:21px;line-height:1}.pl-mobile-nav a:focus-visible{outline:2px solid #ff6b10;outline-offset:-2px;border-radius:8px}body:has(input:not([type=checkbox]):not([type=radio]):focus) .pl-mobile-nav,body:has(textarea:focus) .pl-mobile-nav,body:has(select:focus) .pl-mobile-nav{transform:translateY(110%);transition:transform .18s ease}}';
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
