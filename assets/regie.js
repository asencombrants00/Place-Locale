// Activer seulement après validation du site, publication de la CMP certifiée,
// blocage des catégories sensibles et désactivation des annonces automatiques.
// Les identifiants des blocs display et de l'éditeur sont publics.
(() => {
  const config = {
    approved: false,
    publisher: '',
    units: {'home-left':'', 'home-right':'', 'search-left':'', 'search-right':''}
  };
  if (!config.approved || !/^ca-pub-\d{16}$/.test(config.publisher)
      || !matchMedia('(min-width:1280px)').matches
      || typeof window.__tcfapi !== 'function') return;

  // Une seule demande par emplacement et par navigation, sans rafraîchissement.
  let started = false;
  let consent = false;
  const original = new Map();
  function restore(box) {
    if (!original.has(box)) return;
    box.replaceChildren(...original.get(box));
    box.classList.remove('display-unit');
    original.delete(box);
  }
  function display() {
    if (!consent) return;
    for (const [name,id] of Object.entries(config.units)) {
      const box = document.querySelector('.partner-slot.' + name);
      if (!box || box.offsetWidth < 120 || !/^\d{10}$/.test(id)) continue;
      const ad = document.createElement('ins');
      ad.className = 'adsbygoogle';
      ad.style.cssText = 'display:inline-block;height:600px;width:' + (box.offsetWidth >= 160 ? 160 : 120) + 'px';
      ad.dataset.adClient = config.publisher;
      ad.dataset.adSlot = id;
      original.set(box, [...box.childNodes]);
      box.classList.add('display-unit');
      box.replaceChildren(ad);
      const observer = new MutationObserver(() => {
        if (ad.dataset.adStatus === 'unfilled') restore(box);
        if (ad.dataset.adStatus) observer.disconnect();
      });
      observer.observe(ad, {attributes:true, attributeFilter:['data-ad-status']});
      try { (window.adsbygoogle = window.adsbygoogle || []).push({}); }
      catch { observer.disconnect(); restore(box); }
    }
  }
  window.__tcfapi('addEventListener', 2, (data, ok) => {
    consent = !!(ok && data?.cmpStatus === 'loaded' &&
      ['tcloaded','useractioncomplete'].includes(data.eventStatus) &&
      data.vendor?.consents?.[755] && data.purpose?.consents?.[1]);
    if (!consent) { original.forEach((_,box) => restore(box)); return; }
    if (started) return;
    started = true;
    const script = document.createElement('script');
    script.async = true;
    script.crossOrigin = 'anonymous';
    script.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + config.publisher;
    script.onload = display;
    document.head.append(script);
  });
})();
