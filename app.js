/* Place Locale — socle front-end réparé. La clé publishable est publique; aucune clé service_role ici. */
(() => {
  'use strict';
  const SUPABASE_URL = 'https://mrxcbtighrkgbcuyyrof.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_mbcD5s5iRE8HVyAYQql1-g_fm6SS8UF';
  const $ = (s, root=document) => root.querySelector(s);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money = v => v == null || v === '' ? 'Prix à convenir' : Number(v).toLocaleString('fr-FR',{style:'currency',currency:'EUR',maximumFractionDigits:2});
  const init = () => {
    if (!window.supabase?.createClient) return null;
    if (!window.placeLocaleClient) window.placeLocaleClient = window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY);
    window.supabaseClient = window.placeLocaleClient;
    return window.placeLocaleClient;
  };
  window.placeLocaleReady = Promise.resolve().then(init);
  function setupChrome(){
    const menu=$('#mobileMenu');
    menu?.addEventListener('click',()=>{
      const nav=$('.main-nav'); if(!nav)return;
      const open=nav.classList.toggle('is-open'); menu.setAttribute('aria-expanded',String(open));
    });
    $('#continueSite')?.addEventListener('click',()=>{const el=$('#welcomeBackdrop');if(el)el.hidden=true;});
    $('#modalClose')?.addEventListener('click',()=>$('#modalBackdrop')?.classList.add('hidden'));
    document.querySelectorAll('[data-account-link]').forEach(a=>a.addEventListener('click',e=>{e.preventDefault();location.href='connexion.html';}));
  }
  function getListingValue(row, keys, fallback='') { for(const k of keys) if(row?.[k] != null && row[k] !== '') return row[k]; return fallback; }
  async function setupSearch(){
    const grid=$('#listingGrid'); if(!grid)return;
    const client=await window.placeLocaleReady;
    const count=$('#resultsCount'), empty=$('#emptyState');
    if(!client){if(count)count.textContent='Annonces indisponibles';if(empty)empty.classList.remove('hidden');return;}
    let rows=[];
    let favorites=new Set();
    try { favorites=new Set(JSON.parse(localStorage.getItem('pl_favorites')||'[]').map(String)); } catch (_) { favorites=new Set(); }
    try {
      let res=await client.from('pl_listings').select('*').eq('status','published').order('created_at',{ascending:false}).limit(150);
      if(res.error) throw res.error;
      rows=res.data||[];
    } catch(err) {
      console.error('Chargement annonces:',err);
      if(count)count.textContent='Impossible de charger les annonces';
      if(empty){empty.classList.remove('hidden');const para=$('p',empty);if(para)para.textContent='Le service des annonces rencontre un problème. Réessayez plus tard.';}
      return;
    }
    const controls=['#searchInput','#locationInput','#categoryFilter','#stateFilter','#departmentFilter','#priceMin','#priceMax','#sellerTypeFilter','#sortSelect'];
    const values=()=>Object.fromEntries(controls.map(s=>[s,$(s)?.value?.trim()||'']));
    function render(){
      const v=values(), term=v['#searchInput'].toLocaleLowerCase('fr'), place=v['#locationInput'].toLocaleLowerCase('fr');
      let list=rows.filter(r=>{
        if(document.body.dataset.favoritesOnly==='true' && !favorites.has(String(r.id))) return false;
        const title=getListingValue(r,['title','name']).toLocaleString?.().toLocaleLowerCase?.() || String(getListingValue(r,['title','name'])).toLowerCase();
        const desc=String(getListingValue(r,['description','details'])).toLowerCase();
        const city=String(getListingValue(r,['city','commune','location'])).toLowerCase();
        const postal=String(getListingValue(r,['postal_code','postcode','zip_code']));
        const category=String(getListingValue(r,['category','category_name']));
        const state=String(getListingValue(r,['condition','state','etat']));
        const dept=String(getListingValue(r,['department','department_name','department_code']));
        const price=Number(getListingValue(r,['price','amount'],0));
        const seller=String(getListingValue(r,['seller_type','account_type','user_type'])).toLowerCase();
        return (!term || title.includes(term)||desc.includes(term)||category.toLowerCase().includes(term)) &&
          (!place || city.includes(place)||postal.includes(place)) && (!v['#categoryFilter']||category===v['#categoryFilter']) &&
          (!v['#stateFilter']||state===v['#stateFilter']) && (!v['#departmentFilter']||dept===v['#departmentFilter']||dept.toLowerCase()===v['#departmentFilter'].toLowerCase()) &&
          (!v['#priceMin']||price>=Number(v['#priceMin'])) && (!v['#priceMax']||price<=Number(v['#priceMax'])) &&
          (!v['#sellerTypeFilter']||(v['#sellerTypeFilter']==='pro'?seller.includes('pro'):!seller.includes('pro')));
      });
      if(v['#sortSelect']==='priceAsc')list.sort((a,b)=>Number(a.price||0)-Number(b.price||0));
      if(v['#sortSelect']==='priceDesc')list.sort((a,b)=>Number(b.price||0)-Number(a.price||0));
      grid.innerHTML=list.map(r=>{
        const id=esc(r.id), title=esc(getListingValue(r,['title','name'],'Annonce électroménager'));
        const image=getListingValue(r,['photo_url','image_url','photo','cover_url'],'');
        const city=esc(getListingValue(r,['city','commune','location'],'Auvergne-Rhône-Alpes'));
        const cat=esc(getListingValue(r,['category','category_name'],'Électroménager'));
        const state=esc(getListingValue(r,['condition','state','etat'],'Occasion'));
        return `<article class="listing-card"><a class="listing-photo" href="annonce-detail.html?id=${encodeURIComponent(id)}">${image?`<img src="${esc(image)}" alt="${title}" loading="lazy">`:'<div class="listing-photo-placeholder" aria-label="Photo non disponible">Place Locale</div>'}<span class="listing-badge">${cat}</span></a><button type="button" class="favorite-btn ${favorites.has(String(r.id))?'active':''}" data-favorite-id="${id}" aria-label="${favorites.has(String(r.id))?'Retirer des':'Ajouter aux'} favoris">${favorites.has(String(r.id))?'♥':'♡'}</button><div class="listing-info"><div class="listing-category">${cat}</div><h3><a href="annonce-detail.html?id=${encodeURIComponent(id)}">${title}</a></h3><div class="listing-price">${money(r.price)}</div><div class="listing-details"><span>${city}</span><span class="listing-state">${state}</span></div></div></article>`;
      }).join('');
      if(count)count.textContent=String(list.length);
      const favCount=$('#favCount'); if(favCount)favCount.textContent=String(favorites.size);
      if(empty)empty.classList.toggle('hidden',list.length>0);
      grid.hidden=list.length===0;
    }
    grid.addEventListener('click',e=>{const b=e.target.closest('[data-favorite-id]');if(!b)return;const id=String(b.dataset.favoriteId);if(favorites.has(id))favorites.delete(id);else favorites.add(id);localStorage.setItem('pl_favorites',JSON.stringify([...favorites]));render();});
    controls.forEach(s=>$(s)?.addEventListener('input',render));
    $('#searchForm')?.addEventListener('submit',e=>{e.preventDefault();render();$('#annonces')?.scrollIntoView({behavior:'smooth'});});
    $('#filterToggle')?.addEventListener('click',()=>$('#filters')?.classList.toggle('visible'));
    $('#clearFilters')?.addEventListener('click',()=>{['#categoryFilter','#stateFilter','#departmentFilter','#priceMin','#priceMax','#distanceFilter','#sellerTypeFilter'].forEach(s=>{if($(s))$(s).value='';});render();});
    $('#resetSearch')?.addEventListener('click',()=>{controls.forEach(s=>{if($(s))$(s).value='';});render();});
    render();
  }
  document.addEventListener('DOMContentLoaded',()=>{setupChrome();setupSearch().catch(console.error);});
})();
