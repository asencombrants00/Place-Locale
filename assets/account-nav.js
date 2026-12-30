(()=>{
  const root=document.querySelector('#accountArea');
  const panels=[...root.querySelectorAll('.content > section.panel')];
  const links=[...root.querySelectorAll('.sidebar a[href^="#"]')];
  const paths={
    '#profil':'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21a8 7 0 0 1 16 0',
    '#annonces':'M3 4h18v16H3z M7 9h10M7 14h6',
    '#annuaire-pro':'M4 10v11h16V10M2 10l3-7h14l3 7H2M10 21v-7h4v7',
    'favoris.html':'M12 21 3 12C-2 4 7 0 12 6c5-6 14-2 9 6Z',
    '#notifications':'M4 17h16l-2-4V9a6 6 0 0 0-12 0v4zM10 21h4',
    'messagerie.html':'M3 4h18v13H9l-6 4z M7 9h10M7 13h6',
    '#paiements':'M2 5h20v14H2zM2 10h20M6 15h3',
    '#parametres':'M3 7h5m5 0h8M3 17h9m5 0h4M8 7a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0m4 10a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0',
    exit:'M10 4H4v16h6M9 12h12m-5-5 5 5-5 5'
  }
  for(const node of root.querySelectorAll('.sidebar a,.sidebar button')){
    const path=paths[node.getAttribute('href')||'exit']
    if(path&&!node.querySelector("svg"))node.insertAdjacentHTML('afterbegin','<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+path+'"/></svg>')
  }
  function reveal(id){
    const d=document.getElementById(id)
    if(d){d.open=true;requestAnimationFrame(()=>d.scrollIntoView({block:'center'}))}
  }
  document.getElementById('openFollowing').onclick=e=>{
    e.preventDefault()
    if(document.getElementById('mes-abonnements'))reveal('mes-abonnements')
    else {
      const wait=new MutationObserver(()=>{if(document.getElementById('mes-abonnements')){wait.disconnect();reveal('mes-abonnements')}})
      wait.observe(document.getElementById('plMember'),{childList:true})
      setTimeout(()=>wait.disconnect(),8000)
    }
  }
  document.getElementById('memberPortrait').onclick=e=>{
   e.preventDefault()
   if(location.hash!=='#profil')location.hash='profil'
   reveal('photo')
  }
  function show(scroll){
    const target=document.getElementById(location.hash.slice(1))?.closest('.panel');
    const page=panels.includes(target)?target:document.getElementById('profil');
    for(const panel of panels)panel.hidden=panel!==page;
    root.querySelector('.stats').hidden=page.id!=='profil';
    for(const link of links){
      const on=link.hash==='#'+page.id;
      link.classList.toggle('active',on);
      if(on)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
    }
    if(window.innerWidth<=850){
      const on=root.querySelector('.sidebar a.active'),nav=root.querySelector('.sidebar')
      if(on)nav.scrollLeft+=on.getBoundingClientRect().left-nav.getBoundingClientRect().left-12
    }
    if(scroll&&!root.hidden)root.querySelector('.layout').scrollIntoView({block:'start'});
  }
  window.addEventListener('hashchange',()=>show(true));
  show(false);
  const ads=document.getElementById('listingsContainer');
  if(!ads)return;
  const type=document.getElementById('adType'),query=document.getElementById('findAd');
  const clean=v=>v.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  function filter(){
    const items=[...ads.querySelectorAll('.listing')];
    for(const item of items){
      const text=item.querySelector('h3').textContent+' '+item.querySelector('.listing-meta').textContent;
      item.hidden=!!(type.value&&type.value!==item.dataset.type)||!clean(text).includes(clean(query.value.trim()));
    }
    document.getElementById('noneFound').hidden=!items.length||items.some(x=>!x.hidden);
  }
  query.oninput=type.onchange=filter;
  new MutationObserver(filter).observe(ads,{childList:true});
})();
