/* Place Locale — interface sans annonces fictives.
   L'authentification et le stockage partagé doivent être reliés au backend décrit dans README.md. */
const $ = (selector, scope=document) => scope.querySelector(selector);
const $$ = (selector, scope=document) => [...scope.querySelectorAll(selector)];
const storage = {
  read(key, fallback=[]) { try { return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback; } catch { return fallback; } },
  write(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { notify('Stockage local saturé : réduisez le nombre ou la taille des photos.'); return false; } }
};
let listings = storage.read('plListings', []);
let favorites = storage.read('plFavorites', []);
const grid = $('#listingGrid');
const toast = $('#toast');
let communes = [];
let communesPromise = null;
const departments = {
  '01':'Ain','03':'Allier','07':'Ardèche','15':'Cantal','26':'Drôme','38':'Isère',
  '42':'Loire','43':'Haute-Loire','63':'Puy-de-Dôme','69':'Rhône','73':'Savoie','74':'Haute-Savoie'
};
function notify(message) {
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(window.plToastTimer);
  window.plToastTimer = setTimeout(() => toast.classList.remove('show'), 3200);
}
function escapeHTML(value='') {
  return String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function normalize(value='') {
  return String(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('fr').trim();
}
function saveFavorites() {
  storage.write('plFavorites', favorites);
  const count = $('#favCount');
  if (count) count.textContent = favorites.length;
}
function currentSession() {
  // Valeur attendue du futur fournisseur d'authentification : { user: { id, name, email, type } }
  return window.PLACE_LOCALE_AUTH?.session || null;
}
function emptyListingsMessage() {
  const empty = $('#emptyState');
  if (!empty) return;
  const heading = $('h3', empty);
  const paragraph = $('p', empty);
  if (heading) heading.textContent = listings.length ? 'Aucune annonce ne correspond à votre recherche' : 'Aucune annonce pour le moment';
  if (paragraph) paragraph.textContent = listings.length
    ? 'Essayez un autre mot-clé ou élargissez la zone.'
    : 'Les annonces publiées par les membres apparaîtront ici dès leur mise en ligne.';
}
function render() {
  if (!grid) return;
  const q = normalize($('#searchInput')?.value || '');
  const loc = normalize($('#locationInput')?.value || '');
  const cat = $('#categoryFilter')?.value || '';
  const state = $('#stateFilter')?.value || '';
  const dep = $('#departmentFilter')?.value || '';
  const minPrice = $('#priceMin')?.value === '' || $('#priceMin')?.value == null ? null : Number($('#priceMin').value);
  const maxPrice = $('#priceMax')?.value === '' || $('#priceMax')?.value == null ? null : Number($('#priceMax').value);
  const sellerType = $('#sellerTypeFilter')?.value || '';
  const sort = $('#sortSelect')?.value || 'recent';
  let results = listings.filter(item =>
    (!q || normalize([item.title,item.brand,item.category,item.description].join(' ')).includes(q)) &&
    (!loc || normalize([item.city,item.postalCode,item.department].join(' ')).includes(loc)) &&
    (!cat || item.category === cat) && (!state || item.state === state) && (!dep || item.department === dep) &&
    (minPrice === null || Number(item.price) >= minPrice) && (maxPrice === null || Number(item.price) <= maxPrice) &&
    (!sellerType || (sellerType === 'pro' ? !!item.pro : !item.pro))
  );
  if (sort === 'priceAsc') results.sort((a,b) => Number(a.price)-Number(b.price));
  else if (sort === 'priceDesc') results.sort((a,b) => Number(b.price)-Number(a.price));
  else results.sort((a,b) => new Date(b.date)-new Date(a.date));
  const count = $('#resultsCount');
  if (count) count.textContent = `${results.length} annonce${results.length>1?'s':''}`;
  const empty = $('#emptyState');
  if (empty) empty.classList.toggle('hidden', results.length > 0);
  emptyListingsMessage();
  grid.innerHTML = results.map(item => {
    const photos = item.images || (item.image ? [item.image] : []);
    const photo = photos[0] || '';
    return `<article class="listing-card" data-id="${escapeHTML(item.id)}">
      <div class="listing-photo">${photo ? `<img src="${photo}" alt="${escapeHTML(item.title)}" loading="lazy">` : `<div class="photo-placeholder">${applianceIcon()}</div>`}
      <span class="listing-badge">${item.pro ? 'VENDEUR PRO' : 'PARTICULIER'}</span>
      <button class="favorite-btn ${favorites.includes(item.id)?'active':''}" data-fav="${escapeHTML(item.id)}" aria-label="Ajouter aux favoris">${favorites.includes(item.id)?'♥':'♡'}</button></div>
      <div class="listing-info"><div class="listing-category">${escapeHTML(item.category)} · ${escapeHTML(item.brand)}</div>
      <h3>${escapeHTML(item.title)}</h3><div class="listing-price">${Number(item.price).toLocaleString('fr-FR')} €</div>
      <div class="listing-details"><span>${pinIcon()} ${escapeHTML(item.city)}${item.postalCode?' ('+escapeHTML(item.postalCode)+')':''}</span><span class="listing-state">${escapeHTML(item.state)}</span></div></div></article>`;
  }).join('');
  saveFavorites();
}
function applianceIcon() {
  return '<svg viewBox="0 0 64 64" aria-hidden="true"><rect x="14" y="7" width="36" height="50" rx="5" fill="none" stroke="currentColor" stroke-width="2.4"/><circle cx="32" cy="35" r="12" fill="none" stroke="currentColor" stroke-width="2.4"/><circle cx="22" cy="15" r="1.7" fill="currentColor"/><path d="M29 15h13" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';
}
function pinIcon() {
  return '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M16 8.3c0 4.2-6 9.2-6 9.2S4 12.5 4 8.3a6 6 0 1 1 12 0Z" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="10" cy="8" r="2" fill="none" stroke="currentColor" stroke-width="1.7"/></svg>';
}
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
function openDetail(id) {
  const item = listings.find(entry => String(entry.id) === String(id));
  if (!item) return;
  const photos = item.images || (item.image ? [item.image] : []);
  showModal(`<div class="eyebrow">${escapeHTML(item.category)} · ${escapeHTML(item.department)}</div>
    <h2 id="modalTitle">${escapeHTML(item.title)}</h2>
    ${photos.length ? `<div class="detail-gallery">${photos.map(src=>`<img class="detail-photo" src="${src}" alt="${escapeHTML(item.title)}">`).join('')}</div>` : `<div class="detail-photo photo-placeholder">${applianceIcon()}</div>`}
    <div class="detail-price">${Number(item.price).toLocaleString('fr-FR')} €</div>
    <div class="detail-meta"><span>${pinIcon()} ${escapeHTML(item.city)} (${escapeHTML(item.postalCode||'')})</span><span>État : ${escapeHTML(item.state)}</span><span>${item.pro?'Professionnel':'Particulier'}</span></div>
    <p>${escapeHTML(item.description)}</p><p><b>Vendeur :</b> ${escapeHTML(item.seller || 'Membre Place Locale')}</p>
    <div class="detail-contact-actions"><button class="btn btn-primary" id="sendMessage">Envoyer un message</button><button class="btn btn-outline" id="makeOffer">Faire une offre</button>${item.phone && item.hidePhone !== true ? `<a class="btn btn-outline" href="tel:${escapeHTML(item.phone)}">Appeler le vendeur</a>` : ''}</div>
    <p class="form-note">Échangez en privé. Le numéro n’est affiché que si le vendeur l’a autorisé.</p>`);
  const startContact = intent => {
    if (!currentSession()?.user?.id) { notify('Connectez-vous pour contacter ce vendeur.'); return; }
    const params = new URLSearchParams({ listing: String(item.id), intent });
    location.href = `messagerie.html?${params}`;
  };
  $('#sendMessage')?.addEventListener('click',()=>startContact('message'));
  $('#makeOffer')?.addEventListener('click',()=>startContact('offer'));
}
function requireLogin() {
  if (currentSession()?.user?.id) return true;
  showModal(`<div class="eyebrow">VOTRE ESPACE PLACE LOCALE</div><h2 id="modalTitle">Connectez-vous pour déposer une annonce</h2>
    <p>La publication est réservée aux membres inscrits. Connectez-vous ou créez votre compte pour continuer.</p>
    <div class="modal-actions"><a class="btn btn-primary" href="connexion.html">Se connecter →</a><a class="btn btn-outline" href="inscription.html">Créer un compte</a></div>
    <p class="form-note">La connexion sécurisée doit être activée côté serveur avant l'ouverture des dépôts publics.</p>`);
  return false;
}
function compressImage(file) {
  return new Promise((resolve,reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        const scale = Math.min(1, 1400 / Math.max(img.width,img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width*scale);
        canvas.height = Math.round(img.height*scale);
        canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
        resolve(canvas.toDataURL('image/jpeg',0.78));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}
function openPublish() {
  if (!requireLogin()) return;
  const user = currentSession().user;
  showModal(`<div class="eyebrow">FAITES CIRCULER LES BONNES AFFAIRES</div><h2 id="modalTitle">Déposer une annonce</h2>
    <p>Présentez votre appareil aux acheteurs près de chez vous.</p>
    <form class="modal-form" id="publishForm">
      <label>Titre de l'annonce<input name="title" required maxlength="70" placeholder="Ex. : Lave-linge Bosch 8 kg"></label>
      <div class="form-grid"><label>Catégorie<select name="category" required><option value="">Choisir</option>${['Lavage','Froid','Lave-vaisselle','Cuisson','Petit électroménager','Pièces détachées'].map(v=>`<option>${v}</option>`).join('')}</select></label><label>Marque<input name="brand" required placeholder="Bosch, Samsung…"></label></div>
      <div class="form-grid"><label>Prix (€)<input name="price" type="number" min="0" required placeholder="100"></label><label>État<select name="state" required><option>Fonctionnel</option><option>Fonctionnel avec défaut</option><option>À réparer</option><option>Pour pièces détachées</option><option>Reconditionné</option></select></label></div>
      <div class="form-grid"><label>Ville<input name="city" required value="${escapeHTML(user.city||'')}" readonly></label><label>Code postal<input name="postalCode" required value="${escapeHTML(user.postalCode||'')}" readonly></label></div>
      <label>Description<textarea name="description" required placeholder="Décrivez l'appareil, son état, ses défauts éventuels…"></textarea></label>
      <label>Téléphone de contact<input name="phone" type="tel" value="${escapeHTML(user.phone||'')}" placeholder="06…" autocomplete="tel"></label>
      <label class="privacy-choice"><input name="hidePhone" type="checkbox" checked> Masquer mon numéro de téléphone sur cette annonce</label>
      <label class="upload-label">Photos de l'appareil <span class="form-note">Jusqu'à 4 photos · JPG, PNG ou WEBP</span>
        <input id="photoUpload" name="photos" type="file" accept="image/*" multiple>
      </label><div id="photoPreview" class="photo-preview"></div>
      <button class="btn btn-primary" type="submit">Publier mon annonce →</button>
      <p class="form-note">Votre annonce sera associée automatiquement au compte connecté : ${escapeHTML(user.name||user.email||'membre Place Locale')}.</p>
    </form>`);
  const input = $('#photoUpload');
  let photos = [];
  input?.addEventListener('change', async () => {
    const files = [...input.files].slice(0,4);
    if ([...input.files].length > 4) notify('4 photos maximum.');
    try {
      photos = await Promise.all(files.map(compressImage));
      $('#photoPreview').innerHTML = photos.map(src=>`<img src="${src}" alt="Aperçu de la photo">`).join('');
    } catch { notify('Une photo n’a pas pu être lue.'); }
  });
  $('#publishForm')?.addEventListener('submit',e=>{
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    const item = {
      id: `local-${Date.now()}`, title:data.title, category:data.category, brand:data.brand,
      price:Number(data.price), state:data.state, city:user.city, postalCode:user.postalCode,
      department:user.department || '', description:data.description, images:photos,
      phone:data.phone || user.phone || '', hidePhone:data.hidePhone === 'on', sellerId:user.id,
      date:new Date().toISOString(), seller:user.name || user.email, pro:user.type==='Professionnel'
    };
    listings.unshift(item);
    if (!storage.write('plListings',listings)) { listings.shift(); return; }
    closeModal(); render(); notify('Annonce enregistrée dans ce navigateur. Le partage sécurisé sera actif après connexion du backend.');
  });
}
function openLogin() {
  showModal(`<div class="eyebrow">HEUREUX DE VOUS REVOIR</div><h2 id="modalTitle">Connexion</h2>
    <p>Connectez-vous pour retrouver votre espace Place Locale.</p>
    <form class="modal-form" id="loginForm"><label>Adresse e-mail<input name="email" type="email" required autocomplete="email" placeholder="vous@exemple.fr"></label>
    <label>Mot de passe<input name="password" type="password" required autocomplete="current-password" placeholder="Votre mot de passe"></label>
    <button class="btn btn-primary" type="submit">Se connecter →</button>
    <p class="form-note">La vérification des identifiants doit être reliée à un service d'authentification sécurisé. Aucun mot de passe n'est stocké dans ce site statique.</p></form>
    <p>Pas encore de compte ? <a href="inscription.html" style="color:var(--orange);font-weight:700">Créer un compte</a></p>`);
  $('#loginForm')?.addEventListener('submit',e=>{e.preventDefault();notify('La connexion sécurisée doit être activée côté serveur.');});
}
async function loadCommunes() {
  if (communes.length) return communes;
  if (!communesPromise) {
    communesPromise = fetch('https://geo.api.gouv.fr/communes?codeRegion=84&fields=nom,code,codesPostaux,codeDepartement&format=json')
      .then(response=>{if(!response.ok) throw new Error('API indisponible'); return response.json();})
      .then(data => communes = data.flatMap(c => (c.codesPostaux||[]).map(postalCode=>({
        name:c.nom, code:c.code, postalCode, department:departments[c.codeDepartement] || c.codeDepartement
      }))).sort((a,b)=>a.name.localeCompare(b.name,'fr')));
  }
  return communesPromise;
}
function setupCityAutocomplete(scope=document) {
  const cityInput = $('#signupCity',scope);
  if (!cityInput) return;
  const list = $('#citySuggestions',scope);
  const postalInput = $('#signupPostalCode',scope);
  const departmentInput = $('#signupDepartment',scope);
  let selected = false;
  function hide() { list?.classList.add('hidden'); }
  function choose(city) {
    cityInput.value = city.name;
    postalInput.value = city.postalCode;
    departmentInput.value = city.department || '';
    selected = true; hide();
  }
  cityInput.addEventListener('input', async () => {
    selected = false; postalInput.value=''; departmentInput.value='';
    const query = normalize(cityInput.value);
    if (query.length < 1) { hide(); return; }
    try {
      const data = await loadCommunes();
      const matches = data.filter(c=>normalize(c.name).startsWith(query) || c.postalCode.startsWith(query));
      if (!matches.length) { list.innerHTML='<div class="suggestion-empty">Aucune commune trouvée en Auvergne-Rhône-Alpes.</div>'; list.classList.remove('hidden'); return; }
      list.innerHTML = matches.map((c,i)=>`<button type="button" class="city-suggestion" data-city-index="${i}"><span>${escapeHTML(c.name)}</span><b>${escapeHTML(c.postalCode)}</b><small>${escapeHTML(c.department)}</small></button>`).join('');
      list.classList.remove('hidden');
      $$('.city-suggestion',list).forEach(button=>button.addEventListener('click',()=>choose(matches[Number(button.dataset.cityIndex)])));
    } catch {
      list.innerHTML='<div class="suggestion-empty">L’annuaire officiel est momentanément indisponible. Réessayez dans quelques instants.</div>';
      list.classList.remove('hidden');
    }
  });
  cityInput.addEventListener('change',()=>{ if (!selected) { postalInput.value=''; departmentInput.value=''; } });
  document.addEventListener('click',e=>{if(!e.target.closest('.city-autocomplete')) hide();});
}
function openSignup() {
  showModal(`<div class="eyebrow">BIENVENUE SUR PLACE LOCALE</div><h2 id="modalTitle">Créer un compte</h2>
    <p>Particulier ou professionnel : rejoignez la communauté régionale.</p>
    <form class="modal-form" id="signupForm">
      <label>Type de compte<select name="type" id="accountType"><option>Particulier</option><option>Professionnel</option></select></label>
      <label>Nom et prénom / Nom de l'entreprise<input name="name" required autocomplete="name" placeholder="Votre nom ou votre entreprise"></label>
      <label>Adresse e-mail<input name="email" type="email" required autocomplete="email" placeholder="vous@exemple.fr"></label>
      <label>Téléphone<input name="phone" type="tel" required autocomplete="tel" placeholder="06…"></label>
      <div class="city-autocomplete"><label for="signupCity">Ville</label><input id="signupCity" name="city" required autocomplete="off" placeholder="Commencez à saisir votre commune"><div id="citySuggestions" class="city-suggestions hidden" role="listbox"></div></div>
      <div class="form-grid"><label>Code postal<input id="signupPostalCode" name="postalCode" required readonly placeholder="Automatique après sélection"></label><label>Département<input id="signupDepartment" name="department" required readonly placeholder="Automatique"></label></div>
      <label id="siretLabel" class="hidden">Numéro SIRET<input name="siret" placeholder="14 chiffres" inputmode="numeric" pattern="[0-9 ]{14,17}"></label>
      <label>Mot de passe<input name="password" type="password" required minlength="8" autocomplete="new-password" placeholder="8 caractères minimum"></label>
      <button class="btn btn-primary" type="submit">Créer mon compte →</button>
      <p class="form-note">L’annuaire est fourni par l’API officielle geo.api.gouv.fr et couvre les communes de la région. La création effective des comptes nécessite l’activation du backend sécurisé.</p>
    </form>`);
  setupCityAutocomplete($('#modalContent'));
  $('#accountType')?.addEventListener('change',e=>$('#siretLabel')?.classList.toggle('hidden',e.target.value!=='Professionnel'));
  $('#signupForm')?.addEventListener('submit',e=>{
    e.preventDefault();
    if (!$('#signupPostalCode').value || !$('#signupDepartment').value) { notify('Sélectionnez une commune dans les suggestions.'); return; }
    notify('Le formulaire est prêt ; la création de compte nécessite le backend sécurisé.');
  });
}
function showFavorites() {
  if (!grid) return;
  const filtered = listings.filter(item=>favorites.includes(item.id));
  grid.innerHTML = filtered.map(item=>`<article class="listing-card" data-id="${escapeHTML(item.id)}"><div class="listing-photo">${(item.images||[]).length?`<img src="${item.images[0]}" alt="">`:applianceIcon()}<button class="favorite-btn active" data-fav="${escapeHTML(item.id)}">♥</button></div><div class="listing-info"><h3>${escapeHTML(item.title)}</h3><div class="listing-price">${Number(item.price).toLocaleString('fr-FR')} €</div><div class="listing-details"><span>${escapeHTML(item.city)}</span></div></div></article>`).join('');
  $('#resultsCount') && ($('#resultsCount').textContent=`${filtered.length} favori(s)`);
  $('#emptyState')?.classList.toggle('hidden',filtered.length>0);
  if (!filtered.length) { const h=$('#emptyState h3'); const p=$('#emptyState p'); if(h)h.textContent='Aucun favori pour le moment'; if(p)p.textContent='Ajoutez une annonce à vos favoris pour la retrouver ici.'; }
}
$('#searchForm')?.addEventListener('submit',e=>{e.preventDefault();const params=new URLSearchParams();const q=$('#searchInput')?.value.trim();const lieu=$('#locationInput')?.value.trim();if(q)params.set('q',q);if(lieu)params.set('lieu',lieu);const cat=$('#categoryFilter')?.value;if(cat)params.set('categorie',cat);if(document.body.classList.contains('page-search')){render();$('#annonces')?.scrollIntoView({behavior:'smooth'});}else location.href=`recherche.html${params.toString()?'?'+params.toString():''}`;});
['#searchInput','#locationInput','#categoryFilter','#stateFilter','#departmentFilter','#sortSelect','#priceMin','#priceMax','#sellerTypeFilter'].forEach(selector=>$(selector)?.addEventListener('input',render));
$('#filterToggle')?.addEventListener('click',()=>$('#filters')?.classList.toggle('visible'));
$('#clearFilters')?.addEventListener('click',()=>{['#categoryFilter','#stateFilter','#departmentFilter','#searchInput','#locationInput','#priceMin','#priceMax','#sellerTypeFilter'].forEach(s=>{if($(s))$(s).value='';});render();});
$('#resetSearch')?.addEventListener('click',()=>$('#clearFilters')?.click());
grid?.addEventListener('click',e=>{
  const favorite=e.target.closest('[data-fav]');
  if(favorite){e.stopPropagation();const id=favorite.dataset.fav;favorites=favorites.includes(id)?favorites.filter(x=>x!==id):[...favorites,id];render();if(document.body.classList.contains('page-favorites'))showFavorites();return;}
  const card=e.target.closest('[data-id]'); if(card)openDetail(card.dataset.id);
});
$$('[data-open="publish"]').forEach(button=>button.addEventListener('click',e=>{e.preventDefault();openPublish();}));
$$('[data-open="login"]').forEach(button=>button.addEventListener('click',e=>{e.preventDefault();openLogin();}));
$$('[data-open="pro"]').forEach(button=>button.addEventListener('click',e=>{e.preventDefault();openSignup();}));
$('#modalClose')?.addEventListener('click',closeModal);
$('#modalBackdrop')?.addEventListener('click',e=>{if(e.target.id==='modalBackdrop')closeModal();});
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeModal();});
$('#mobileMenu')?.addEventListener('click',()=>document.body.classList.toggle('mobile-nav-open'));
$$('.main-nav a').forEach(a=>a.addEventListener('click',()=>document.body.classList.remove('mobile-nav-open')));
$$('.category-card').forEach(button=>button.addEventListener('click',()=>location.href='recherche.html?categorie='+encodeURIComponent(button.dataset.category)));
$('#favCount') && ($('#favCount').textContent=favorites.length);
if (document.body.classList.contains('page-login')) openLogin();
if (document.body.classList.contains('page-signup')) openSignup();
if (document.body.classList.contains('page-publish')) openPublish();
const params=new URLSearchParams(location.search);
if(params.get('q') && $('#searchInput')) $('#searchInput').value=params.get('q');
if(params.get('lieu') && $('#locationInput')) $('#locationInput').value=params.get('lieu');
if(params.get('categorie') && $('#categoryFilter')) { $('#categoryFilter').value=params.get('categorie'); $('#filters')?.classList.add('visible'); }
render();
if (document.body.classList.contains('page-favorites')) showFavorites();
const welcome=$('#welcomeBackdrop');
if(localStorage.getItem('plWelcomeSeen')==='yes') welcome?.classList.add('hidden');
$('#continueSite')?.addEventListener('click',()=>{localStorage.setItem('plWelcomeSeen','yes');welcome?.classList.add('hidden');});
