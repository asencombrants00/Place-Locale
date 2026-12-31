// Décor discret, indépendant du chargement des annonces et de la connexion.
(() => {
  if(location.pathname==='/index.html')history.replaceState(history.state,'','/'+location.search+location.hash);
  const bar=document.createElement('aside');
  bar.className='festive';
  bar.setAttribute('aria-label','Vœux de Place Local');
  const flakes=Array.from({length:matchMedia("(max-width:760px)").matches?16:55},(_,i)=>
    '<i style="left:'+((i*37)%101)+'%;--size:'+(2+i%4)+'px;--fall-time:'+(4+i%7)+'s;animation-delay:-'+((i*1.63)%10)+'s">'+(i%6===0?'❄︎':'')+'</i>').join('');
  const christmas=`
    <div class="snowfall" aria-hidden="true">${flakes}</div>
    <svg class="snowfight" aria-hidden="true" viewBox="0 0 310 96">
      <defs>
        <linearGradient id="ice"><stop stop-color="#dfebef"/><stop offset=".52" stop-color="#fff"/></linearGradient>
        <g id="snowfriend">
          <path d="M22 58 2 44m9 6-1-10" stroke="#572d28" stroke-width="3" stroke-linecap="round"/>
          <ellipse cx="36" cy="68" rx="26" ry="23" fill="url(#ice)"/>
          <circle cx="36" cy="36" r="20" fill="url(#ice)"/>
          <path d="M19 48q15 9 34 1l2 8q-16 7-38-1Z" fill="currentColor"/>
          <path d="m27 54-5 18" stroke="currentColor" stroke-width="7"/>
          <path d="M16 30Q16 3 35 10Q53 9 56 24Z" fill="currentColor"/>
          <path d="M16 29 56 24" stroke="white" stroke-width="6" stroke-linecap="round"/>
          <circle cx="31" cy="8" r="6" fill="white"/>
          <g fill="#292026"><circle cx="34" cy="34" r="2"/><circle cx="47" cy="33" r="2"/><circle cx="41" cy="66" r="2.4"/><circle cx="41" cy="77" r="2.4"/></g>
          <path d="m40 36 22 1-22 5Z" fill="#ff6b10"/><path d="M36 42q6 7 12 0" fill="none" stroke="#632a06" stroke-width="1.6"/>
        </g>
      </defs>
      <use href="#snowfriend" color="#272532"/><use href="#snowfriend" transform="translate(310 0) scale(-1 1)" color="#ff6b10"/>
      <g stroke="#572d28" stroke-width="3" stroke-linecap="round" fill="none">
        <path class="arm" d="M55 62 78 46m-9 6 1-10"/>
        <path class="arm other" d="M255 62 232 46m9 6-1-10"/>
      </g>
      <g fill="white"><circle class="snowball" r="5"/><g transform="translate(310 0) scale(-1 1)"><circle class="snowball back" r="5"/></g>
      <path d="M0 87Q40 77 92 87T200 87T310 87V96H0Z"/>
    </svg>
    <div class="greeting">Joyeuses fêtes <span>de fin d’année !</span></div>
    <svg class="sleigh" aria-hidden="true" viewBox="0 0 236 84">
      <g fill="none" stroke="#ffbb91" stroke-width="2.5" stroke-linecap="round">
        <path d="M9 74h88q16 0 16-10M25 64v10m57-10v10M64 32q46 37 94 8"/>
      </g>
      <path fill="#b74d0b" d="M10 52Q1 32 22 24L15 13l18 1-5 9q20 4 17 28Z"/>
      <path d="M38 52q-2-29 19-25 16 1 17 24" fill="#f73224" stroke="#fff" stroke-width="2"/>
      <circle cx="57" cy="21" r="13" fill="#ffc29c"/>
      <path d="M45 20q10 11 22 2 5 15-12 17-11-4-10-19M44 17Q51-11 70 16Z" fill="white"/>
      <path d="M43 13Q58-9 68 13L46 14 35 22Z" fill="#fc3629"/><circle cx="35" cy="21" r="4" fill="white"/>
      <circle cx="62" cy="18" r="1.7"/><path d="M58 37 78 29" stroke="#fff" stroke-width="7" stroke-linecap="round"/>
      <path fill="#a10b1c" stroke="#ffbb91" stroke-width="3" d="M4 39Q44 57 93 42q14-18 17-5 1 6-7 5L92 65H27Q10 63 4 39Z"/>
      <g id="deer">
        <path d="M135 43 118 56m23-12-11 17m19-20 19 10m-15-13 19 3" fill="none" stroke="#51251d" stroke-width="4" stroke-linecap="round"/>
        <ellipse cx="141" cy="38" rx="18" ry="9" fill="#ff6b10"/>
        <path d="M146 36 155 17l-7-8q10-2 13 7l14 5q0 11-13 9l-4 12Z" fill="#ff6b10"/>
        <path d="M160 16 157 3m1 8-7-6m8 7 7-8" stroke="#ffc39e" stroke-width="2.8" fill="none" stroke-linecap="round"/>
        <circle cx="163" cy="20" r="1.8"/><circle cx="175" cy="23" r="3" fill="#ffe3d1"/>
        <path d="m150 28 11 5" stroke="#ffdf72" stroke-width="3"/>
      </g>
      <use href="#deer" x="55" y="-2"/>
    </svg>`;

  // Chaque dessin est autonome, y compris dans l’aperçu administrateur.
  const repeat=(n,draw)=>Array.from({length:n},(_,i)=>draw(i)).join('');
  const at=(x,y,k,shape)=>`<g transform="translate(${x} ${y}) scale(${k})">${shape}</g>`;
  const rays=(n,shape)=>repeat(n,i=>`<g transform="rotate(${i*360/n})">${shape}</g>`);
  const streak=(d,color,width=2)=>`<path d="${d}" stroke="${color}" stroke-width="${width}" stroke-linecap="round" fill="none"/>`;
  const dot=(r,c,x=0,y=0)=>`<circle r="${r}" cx="${x}" cy="${y}" fill="${c}"/>`;
  const smile=streak('M-8 6 Q0 16 8 6','#5f2806',2.4);
  const sun=rays(12,'<path d="M-3 -23L0 -31 3 -23Z" fill="#ff6b10"/>')+dot(22,'#ff6b10')+dot(20,'#ffdf45',0,-2)+
    '<path d="M-20 -7H20V-4H18Q17 5 10 5Q3 5 2-4H-2Q-4 5-10 5Q-18 5-18-4H-20Z" fill="#19223b"/>'+
    streak('M-13 0l3-4M7 0l3-4','#fff')+smile;
  const walk=`<g class="pl-walk"><g class="pl-bob">${streak('M-18 10q-12 9-16-2M18 10q12 9 16-2','#bc4f0c',3)}
    <g class="pl-leg">${streak('M-6 18v13h6','#a6460a',4)}</g><g class="pl-leg pl-other">${streak('M6 18v13h6','#a6460a',4)}</g>${sun}</g></g>`;
  const palm=streak('M-8 36Q5 14 0-5','#aa470b',7)+
   '<path fill="#146553" d="M0 0Q-25-10-28 15Q-10 4 0 0Q-15-23-33-10Q-13-7 0 0Q-4-25 16-24Q5-12 0 0Q19-22 35-5Q19-6 0 0Q27-7 24 20Q11 4 0 0"/>'+dot(4,'#aa470b')+dot(4,'#d0570d',6,2);
  const boat='<path fill="white" d="M-2-29V0H-22ZM2-20V0H17Z"/><path fill="#ff6b10" d="M-25 3H24L15 10H-16Z"/>';
  const flower=(c)=>rays(8,`<ellipse cy="-10" rx="4.3" ry="8" fill="${c}"/>`)+dot(6,'#ff6b10');
  const butterfly='<g class="pl-flap"><path fill="#ff8abb" stroke="#a6355d" stroke-width="2" d="M0 0C-34-45-36 4-15 2C-29 17-5 25 0 3C8 27 30 14 15 2C36 4 33-45 0 0Z"/>'+dot(4,'#fff',-14,-9)+dot(4,'#fff',14,-9)+'</g>'+streak('M0 10V-6L-5-13M0-6L5-13','#512139',3);
  const meadow=repeat(8,i=>at(12+39*i,69+(i*37)%24,.56+(i%3)*.17,streak('M0 0V30','#277646',3)+flower(['#fff9e2','#f878a2','#ff9250'][i%3])));
  const leaf='<path fill="#ff6b10" d="M0 17Q-24 0 0-23Q24 0 0 17"/>'+streak('M0 24V-13M0 7l7-7M0 0l-6-6','#ac480b');
  const mushroom='<path d="M-5-1Q-13 24 0 22Q14 24 6-1" fill="#fff2c3"/><path d="M-24 0Q0-43 24 0Q0 9-24 0" fill="#da5b0e"/>'+dot(3,'#fff',-10,-5)+dot(4,'#fff',3,-13)+dot(2,'#fff',13,-4);
  const trees=repeat(6,i=>at(20+i*53,43+(i*13)%26,.7+(i%4)*.16,dot(26,['#be500c','#ff6b10','#ff9858'][i%3])+streak('M0 55V-12M0 8L12-5M0 1L-10-6','#893909',3)));
  const pumpkin=streak('M0-15q0-12 7-14','#7b9637',6)+dot(20,'#ff6b10',-10)+dot(20,'#ff6b10',10)+'<ellipse rx="17" ry="22" fill="#ff6b10"/><path fill="#351932" d="M-20-10L-5-3H-17ZM20-10L5-3H17ZM-18 4L-8 7V11H-3V7L7 6V10H11V5L18 3Q0 28-18 4Z"/>';
  const bat='<path class="pl-flap" fill="#150e24" d="M0-4L4-10L5-4Q17-17 30-10Q15-9 19 3Q8-2 0 13Q-8-2-19 3Q-15-9-30-10Q-17-17-5-4L-4-10Z"/>';
  const ghost='<path d="M-20 23V0C-20-34 20-34 20 0V23L10 15L0 23L-10 15Z" fill="#fff3ec"/>'+dot(3,'#231834',-7,-3)+dot(3,'#231834',7,-3)+dot(4,'#231834',0,8);
  const pine='<path fill="#104465" d="M0-42L-22 0H-15L-29 24H29L15 0H22Z"/><path fill="#ebfbff" d="M0-42L-13-17L-3-21L4-16L13-17Z"/>';
  const peaks='<path d="M-20 96L66 8L115 66L166 17L248 96" fill="#8fb9db"/><path fill="white" d="M36 39L66 8L94 41L74 32L65 40L55 32ZM142 40L166 17L192 42L166 32Z"/>'+repeat(5,i=>at(30+i*54,78,.56+i%3*.26,pine));
  const star='<path d="M0-22Q3-2 17 0Q3 2 0 22Q-3 2-17 0Q-3-2 0-22" fill="#ffdb74"/>';
  // Un seul tracé par couleur conserve les 16 rayons et les 16 points.
  const point=(i,r)=>[Math.sin(i*Math.PI/8)*r,-Math.cos(i*Math.PI/8)*r].map(n=>n.toFixed(2)).join(' ');
  const beamPath=repeat(16,i=>'M'+point(i,14)+'L'+point(i,29));
  const sparkPath=repeat(16,i=>'M'+point(i,36)+'h.01');
  const burst=c=>`<g class="pl-burst">${streak(beamPath,c,2.4)}${streak(sparkPath,'white',3.4)}</g>`;
  const drift=shape=>`<g class="pl-fly">${shape}</g>`;
  const shore='<svg aria-hidden="true" class="pl-shore" preserveAspectRatio="none" viewBox="0 0 600 32"><path d="M-5 8Q55 -2 120 8T240 8T360 8T480 8T605 8V35H-5Z" fill="#ffc8a6" stroke="#fff9df" stroke-width="3"/></svg>';
  const snow='<path fill="white" d="M0 85Q80 66 150 84T310 80V96H0Z"/>';
  // Nom, message, couleurs, dessin gauche, dessin droit, motif des coins.
  const scenes={
    printemps:['Printemps','Bonjour le printemps !','#075b50','#288464',meadow+at(82,34,1,drift(butterfly)),meadow+at(115,38,.85,drift(butterfly)),flower('#ff9ac6')],
    ete:['Été','Bel été à tous','#086389','#1e9fa8',at(42,43,1,walk),at(78,41,.9,drift(boat))+at(244,46,1.15,palm)+at(191,55,.87,palm),sun],
    automne:['Automne','Bel automne à tous !','#9c410a','#d65a0d',trees+at(61,74,.86,mushroom)+at(95,81,.6,mushroom),trees+at(60,40,1,drift(leaf)),leaf],
    halloween:['Halloween','Joyeux Halloween !','#201332','#55306e',at(52,36,.88,drift(ghost))+at(210,69,1.1,pumpkin)+at(264,77,.82,pumpkin),at(212,34,1,dot(29,'#ffc9a7'))+at(108,43,1,drift(bat))+at(58,70,1.15,pumpkin),pumpkin],
    hiver:['Hiver','Bel hiver à tous !','#153760','#357694',peaks+snow,peaks+snow+at(98,35,.5,drift(star)),pine],
    noel:['Noël','Joyeuses fêtes de fin d’année !','#9b001c','#dc2631','','',star],
    'nouvel-an':['Nouvel An','Bonne année à tous !','#101731','#37356e',at(92,45,1.15,burst('#ffab77'))+at(198,53,.77,burst('#ff918b')),at(221,43,1.15,burst('#ffc5a0'))+at(112,38,.8,burst('#9feaff')),star]
  };
  const valid=k=>Object.prototype.hasOwnProperty.call(scenes,k);
  const art=(shape,cls,view='0 0 310 96')=>`<svg aria-hidden="true" class="${cls}" viewBox="${view}">${shape}</svg>`;
  function paint(node,k){
    const [,msg,a,b,left,right,motif]=scenes[k];
    node.className='festive pl-season pl-'+k;
    node.style.setProperty('--tone',a);node.style.setProperty('--light',b);
    node.setAttribute('aria-label',msg);
    if(k==='noel'){node.innerHTML=christmas;return}
    const compact=matchMedia('(max-width:760px)').matches;
    const specks=k==='hiver'?'<div class="snowfall" aria-hidden="true">'+flakes+'</div>':repeat(k==='ete'?0:13,i=>{
      if(compact&&i%2===1&&document.body.classList.contains('page-home'))return '';
      const shape=k==='nouvel-an'?star:k==='halloween'?bat:motif;
      return `<i class="pl-confetti" aria-hidden="true" style="left:${(i*31)%99}%;animation-delay:-${i*1.72}s;animation-duration:${6+i%6}s">${art(shape,'','-34 -34 68 68')}</i>`;
    });
    node.innerHTML=specks+(k==="ete"?shore:"")+art(left,'pl-bank pl-west')+art(right,'pl-bank pl-east')+'<div class="greeting">'+msg+'</div>';
  }
  const key='pl-season-v1';
  let active='noel',revision=0,rendered='',busy=false;
  try{const cached=localStorage.getItem(key);if(valid(cached))active=cached}catch{}
  const admin=location.pathname.endsWith('/admin.html');
  if(!admin){
    const space=document.getElementById('pl-season-space');
    if(space)show(valid(space.dataset.current)?space.dataset.current:active);else paint(bar,active);
    if(space)space.replaceWith(bar);else document.body.prepend(bar);
    if('IntersectionObserver' in window){
      new IntersectionObserver(entries=>{
        for(const entry of entries)entry.target.classList.toggle('pl-outside',!entry.isIntersecting);
      }).observe(bar);
    }
  }
  function show(k){
    if(!valid(k)||rendered===k)return;
    rendered=active=k;
    try{localStorage.setItem(key,k)}catch{}
    if(admin){document.dispatchEvent(new CustomEvent('season-live'));return}
    document.body.dataset.season=k;
    paint(bar,k);
    const motif=scenes[k][6];
    for(const box of document.querySelectorAll('.winter-corners,.winter-scene')){
      box.querySelectorAll('.pl-trim,.pl-medley').forEach(el=>el.remove());
      if(k==='noel')continue;
      box.insertAdjacentHTML('beforeend',art(motif,'pl-trim','-38 -38 76 76')+art(motif,'pl-trim pl-right','-38 -38 76 76'));
      if(box.matches('.winter-scene'))box.insertAdjacentHTML('beforeend',art(at(44,40,.53,motif)+at(145,40,.53,motif)+at(94,32,.89,motif),'pl-medley','0 0 190 68'));
    }
  }
  async function refresh(){
    if(document.hidden||busy)return;
    busy=true;
    const seq=revision;
    const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),9000);
    try{
      const response=await fetch('https://mrxcbtighrkgbcuyyrof.supabase.co/rest/v1/pl_site_appearance?select=season&id=eq.1',{
        headers:{apikey:'sb_publishable_mbcD5s5iRE8HVyAYQql1-g_fm6SS8UF'},cache:'no-store',signal:abort.signal,credentials:'omit'
      });
      if(!response.ok)return;
      const rows=await response.json();
      if(seq===revision)show(rows[0]?.season);
    }catch{}finally{clearTimeout(timer);busy=false}
  }
  // Réserver une colonne, même quand le bandeau défile ou change de saison.
  function addJournalLink(line){
    if (!line || line.closest('.pl-advice-row')) return;
    const row=document.createElement('div');
    row.className='pl-advice-row';
    line.before(row);
    row.append(line);
    row.insertAdjacentHTML('beforeend','<a class="pl-advice" href="/journal/"><img src="/assets/frigo-conseils.svg" width="34" height="38" alt="">Besoin de conseils ?</a>');
    if(!document.querySelector('.pl-discover'))row.insertAdjacentHTML('afterend','<nav class="pl-discover" aria-label="Le Journal et les professionnels"><a href="/journal/"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 5h16v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9h2m2-4v12m3-8h8m-8 4h3v3h-3zm6 0h2m-2 3h2"/></svg><span>Le Journal Place Local</span></a><a href="/annuaire/"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 10v10h16V10M2 9l2-5h16l2 5c0 3-5 3-5 0 0 3-5 3-5 0 0 3-5 3-5 0 0 3-5 3-5 0ZM9 20v-6h6v6"/></svg><span>Annuaire des professionnels</span></a></nav>');
    const current=location.pathname;
    const active=current.startsWith('/conseils/')||current.startsWith('/journal/')?'/journal/':current.startsWith('/pros/')?'/annuaire/':current;
    for(const a of document.querySelectorAll('.pl-discover a'))if(a.pathname===active)a.setAttribute('aria-current',current===active?'page':'location');
    document.querySelector('aside.jr-help')?.remove();
  }
  function setup(){
    if(!admin){
      let line=document.querySelector('.topline');
      if(!line){line=document.createElement('div');line.className='topline';bar.after(line)}
      line.classList.add('pl-ticker');
      const phrase='Auvergne-Rhône-Alpes · Dépôt gratuit pour les particuliers · Remise en main propre';
      line.innerHTML='<div class="pl-belt">'+repeat(6,i=>'<span '+(i?'aria-hidden="true"':'')+'>'+phrase+'</span>')+'</div>';
      addJournalLink(line);
    }else{
      addJournalLink(document.querySelector('.topline'));
      const panel=document.querySelector('#seasonPanel');
      if(!panel)return;
      const preview=panel.querySelector('.pl-preview'),info=panel.querySelector('output'),publish=panel.querySelector('#publishSeason');
      let selected=active,dirty=false,saving=false;
      for(const k of ['printemps','ete','automne','hiver','halloween','noel','nouvel-an']){
        const [name,,a,b]=scenes[k];
        const btn=document.createElement('button');
        btn.type='button';btn.dataset.option=k;
        btn.style.setProperty('--tone',a);btn.style.setProperty('--light',b);
        btn.innerHTML=art(scenes[k][6],'','-38 -38 76 76')+name;
        btn.onclick=()=>{if(saving)return;selected=k;dirty=true;draw()};
        panel.querySelector(['halloween','noel','nouvel-an'].includes(k)?'.pl-specials':'.pl-four').append(btn);
      }
      function draw(){
        panel.querySelectorAll('[data-option]').forEach(btn=>btn.setAttribute('aria-pressed',String(btn.dataset.option===selected)));
        paint(preview,selected);
        info.textContent=rendered?'En ligne : '+scenes[active][0]:'Vérification de la saison en ligne…';
        publish.disabled=saving||selected===rendered;
      }
      document.addEventListener('season-live',()=>{if(!dirty)selected=active;draw()});
      publish.onclick=async()=>{
        if(saving||!valid(selected))return;
        saving=true;revision++;publish.disabled=true;info.textContent='Publication…';
        try{
          const {data,error}=await window.placeLocaleClient.rpc('pl_set_season',{p_season:selected});
          if(error||data!==selected)throw error;
          revision++;dirty=false;show(data);draw();
          info.textContent=scenes[data][0]+' publié pour tous les visiteurs.';
        }catch{info.textContent='Échec de la publication. Vérifiez votre session administrateur et réessayez.'}
        finally{saving=false;publish.disabled=selected===rendered}
      };
      draw();
    }
    if(!admin)show(active);
    refresh();
    document.addEventListener('visibilitychange',refresh);
    window.addEventListener('pageshow',e=>{if(e.persisted)refresh()});
    window.addEventListener('storage',e=>{if(e.key===key)refresh()});
    setInterval(refresh,30000);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',setup,{once:true});else setup();
})();
