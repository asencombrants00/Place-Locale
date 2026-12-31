(()=>{
 const dash=document.getElementById('adminDashboard'),nav=dash.querySelector('.admin-sections');
 const tabs=[...nav.querySelectorAll('a[href^="#"]')];
 const all=document.createElement('button');all.type='button';all.textContent='Tout afficher';all.className='admin-all';
 nav.append(all);
 let full=false,selected=location.hash||'#directoryDesk';
 function display(){
   const target=document.getElementById(selected.slice(1));
   const cards=[...dash.children].filter(x=>x.matches('section,.admin-grid,.admin-card,.g-box'));
   const known=target&&cards.some(c=>c.contains(target));
   for(const c of cards){
     const together=(selected==='#members'&&c.id==='directory')||selected==='#traffic'&&c.matches('.g-box,#pilotage,#funnelBox');
     c.classList.toggle('admin-folded',!!known&&!full&&!together&&!c.contains(target));
   }
   for(const a of tabs){
     if(!full&&a.hash===selected&&(!a.dataset.deskFilter||a.dataset.deskFilter===desk))a.setAttribute('aria-current','location');
     else a.removeAttribute('aria-current');
   }
   all.textContent=full?'Vue par rubrique':'Tout afficher';
 }
 let desk='all';
 for(const a of tabs)a.addEventListener('click',()=>{selected=a.hash;desk=a.dataset.deskFilter||'all';full=false;display()},true);
 all.onclick=()=>{full=!full;display()};
 window.addEventListener('hashchange',()=>{selected=location.hash||'#directoryDesk';full=false;display()});
 new MutationObserver(display).observe(dash,{childList:true});
 document.addEventListener('beforematch',()=>{full=true;display()});
 document.addEventListener('click',e=>{
   const a=e.target.closest('a[href^="#"]');if(!a||nav.contains(a))return;
   if(dash.contains(document.getElementById(a.hash.slice(1)))){selected=a.hash;full=false;display()}
 },true);
 display();
})();