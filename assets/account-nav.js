(()=>{
  const root=document.querySelector('#accountArea');
  const panels=[...root.querySelectorAll('.content > section.panel')];
  const links=[...root.querySelectorAll('.sidebar a[href^="#"]')];
  function show(scroll){
    const target=document.getElementById(location.hash.slice(1))?.closest('.panel');
    const page=panels.includes(target)?target:panels[0];
    for(const panel of panels)panel.hidden=panel!==page;
    root.querySelector('.stats').hidden=page.id!=='profil';
    for(const link of links){
      const on=link.hash==='#'+page.id;
      link.classList.toggle('active',on);
      if(on)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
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
