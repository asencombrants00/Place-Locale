(() => {
  const phone = matchMedia('(max-width:760px)');
  const results = document.querySelector('main #annonces');
  const offers = document.getElementById('offres-du-moment');
  if (results && offers) {
    // Une annonce sponsorisée reste en tête. L'invitation à acheter un boost passe après le catalogue.
    const marker = document.createComment('Position habituelle des offres');
    offers.before(marker);
    const order = () => {
      const target = phone.matches && !offers.classList.contains('has-moments') ? results : marker;
      if (target.nextSibling !== offers) target.after(offers);
    };
    new MutationObserver(order).observe(offers, {attributes:true,attributeFilter:['class']});
    phone.addEventListener('change',order);
    order();
  }
  const filters = document.getElementById('filters');
  const toggle = document.getElementById('filterToggle');
  if (!filters || !toggle) return;
  toggle.setAttribute('aria-controls',filters.id);
  function onPhone(node, move) {
    if(!node) return;
    const original = document.createComment('Position grand écran');
    node.before(original);
    const sync=()=>phone.matches ? move(node) : original.after(node);
    sync();
    phone.addEventListener('change',sync);
  }
  if(document.body.classList.contains('page-home')){
    const name=toggle.textContent;
    const label=()=>{toggle.textContent=phone.matches?'Tri et filtres':name};
    label();
    phone.addEventListener('change',label);
    onPhone(document.querySelector('#distanceFilter'),el=>filters.prepend(el));
    onPhone(document.querySelector('#sortSelect'),el=>filters.prepend(el));
    onPhone(toggle,el=>document.querySelector('.near-actions').append(el));
  } else {
    onPhone(document.querySelector('.results-heading > div:first-child'),el=>filters.prepend(el));
    onPhone(document.querySelector('.search-proof'),el=>results.append(el));
  }
  const expanded=()=>toggle.setAttribute('aria-expanded',String(filters.classList.contains('visible')));
  if(document.body.classList.contains('page-search')){
    let chosen = false;
    toggle.addEventListener('click',()=>{chosen=true});
    const layout = () => {
      if(!chosen)filters.classList.toggle('visible',!phone.matches);
    };
    layout();
    phone.addEventListener('change',layout);
    // L'application peut ouvrir les filtres à l'initialisation d'une catégorie.
    window.addEventListener('DOMContentLoaded',layout,{once:true});
  }
  expanded();
  new MutationObserver(expanded).observe(filters,{attributes:true,attributeFilter:['class']});
})();
