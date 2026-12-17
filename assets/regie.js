// Adcash Display uniquement. Exclusions confirmées par le support pour le site.
// Par défaut, seules les promotions internes sont affichées.
(() => {
  const zones = {
    'home-left':    {160:'12561954', 120:'12561986', 300:'12562062'},
    'home-right':   {160:'12561962', 120:'12561994', 300:'12563018'},
    'search-left':  {160:'12561970', 120:'12562002', 300:'12563026'},
    'search-right': {160:'12561978', 120:'12562010', 300:'12563054'}
  };
  const slots = new Map();
  for (const [name, ids] of Object.entries(zones)) {
    const box = document.querySelector('.partner-slot.' + name);
    if (box) slots.set(box, {name,ids, original:[...box.childNodes], label:box.getAttribute('aria-label')});
  }
  const desktop = matchMedia('(min-width:1280px)');
  const mobileStyle = document.createElement('style');
  mobileStyle.textContent = `
  @media not all and (min-width:1280px) {
    body .partner-slot.inline-promo {
      position:relative;display:flex;align-items:center;justify-content:center;
      width:min(300px,100vw);left:50%;transform:translateX(-50%);margin:26px 0 20px;
      padding:0;box-sizing:border-box;min-height:100px;border-radius:16px;
      background:linear-gradient(110deg,#fff5ed,#ffdfbe);color:#171717;
    }
    .inline-promo::before{content:'PUBLICITÉ';position:absolute;top:-16px;left:0;font:600 9px/12px system-ui;letter-spacing:1.2px;color:#585858}
    .inline-promo>span,.inline-promo>p,.inline-promo>h2{display:none}
    .inline-promo>img{width:72px;height:82px;object-fit:contain;flex:none;margin:0 6px}
    .inline-promo>a{flex:1;display:block;text-align:left;padding:10px 6px;color:#161616;font:700 13px/1.35 system-ui;text-decoration:none}
    .inline-promo>a::before{display:block;font:800 16px/1.25 system-ui;margin-bottom:6px;content:'Boost dès 2,99 € pour 7 j'}
    .inline-promo:is(.home-right,.search-right)>a::before{content:'Votre espace pro'}
    .partner-slot.inline-promo:not(.display-unit)>:is(a,img){position:relative;z-index:1}
    body .inline-promo.display-unit{background:transparent}
  }`;
  document.head.append(mobileStyle);
  const anchors = new Map();
  for (const box of slots.keys()) {
    const marker = document.createComment('Emplacement ordinateur');
    box.before(marker);
    anchors.set(box,marker);
  }
  const phone=matchMedia('(max-width:760px)');
  function positionSlots() {
    for (const [box,marker] of anchors) {
      const first = box.matches('.home-left,.search-left');
      const section = phone.matches
        ? document.querySelector(first ? 'main #annonces' : 'main #categories, .winter-scene')
        : document.querySelector(first ? 'main .hero,main .search-hero' : 'main #annonces');
      const inline = !desktop.matches && !!section;
      const slot = slots.get(box);
      const target = inline ? section : marker;
      if (slot.anchor === target || (!slot.anchor && !inline)) {
        slot.anchor = target;
        continue;
      }
      slot.anchor = target;
      if (slot.frame) reset(box,slot);
      slot.failed = false;
      box.classList.toggle('inline-promo',inline);
      (inline ? section : marker).after(box);
    }
  }
  positionSlots();
  let allowed = false;
  function reset(box, slot) {
    clearTimeout(slot.timer);
    slot.frame?.remove();
    slot.frame = null;
    slot.started = false;
    slot.issue='';
    slot.activity=null;
    box.classList.remove('display-unit');
    box.setAttribute('aria-label',slot.label);
    box.replaceChildren(...slot.original);
  }
  function render(box, slot) {
    const width = Math.floor(box.getBoundingClientRect().width);
    const size = !desktop.matches ? (width >= 300 ? 300 : 0) : width >= 160 ? 160 : width >= 120 ? 120 : 0;
    if (slot.frame && (!allowed || size !== slot.size)) reset(box,slot);
    if (slot.size !== size) slot.failed = false;
    if (!allowed || !size || slot.frame || slot.failed) return;
    slot.status = 'Connexion au cadre…';
    slot.size = size;
    if (size===300) {
      const area=box.getBoundingClientRect();
      const viewport=window.visualViewport;
      const top=viewport?.offsetTop||0;
      const bottom=top+(viewport?.height||innerHeight);
      if (document.hidden || area.bottom<=top || area.top>=bottom) {
        slot.status='Chargement au défilement';
        return;
      }
    }
    const frame = slot.frame = document.createElement('iframe');
    frame.title = 'Publicité Adcash';
    frame.width = size;
    frame.height = size === 300 ? 100 : 600;
    frame.style.cssText = 'border:0;position:absolute;inset:0;margin:auto;pointer-events:none;background:transparent';
    frame.referrerPolicy = 'strict-origin';
    frame.setAttribute('sandbox','allow-scripts allow-popups allow-popups-to-escape-sandbox');
    // Origine isolée pour empêcher la régie de lire la session Place Local.
    frame.src = 'assets/display-direct.html?v=' + (size===300?'slot11':'mobile7') + '#' + slot.ids[size];
    slot.wait = (ms,reason) => {
      clearTimeout(slot.timer);
      slot.timer = setTimeout(() => {
        if (slot.frame !== frame) return;
        slot.status = reason;
        slot.failed = true;
        reset(box,slot);
        showStatus();
      },ms);
    };
    slot.wait(12000,'Cadre indisponible');
    box.append(frame);
  }
  window.addEventListener('message', event => {
    if (!allowed || event.origin !== 'null') return;
    for (const [box,slot] of slots) {
      if (!slot.frame || event.source !== slot.frame.contentWindow) continue;
      if (event.data === 'display-init' && !slot.started) {
        slot.started = true;
        slot.wait(15000,'Aucune réponse du serveur de script après 15 s');
        slot.status = 'Chargement du script Adcash…';
        showStatus();
        return;
      }
      if (!slot.started) return;
      if(slot.size===300 && ['display-monitor','display-activity'].includes(event.data)){
        slot.activity=event.data==='display-activity';
        return;
      }
      if(slot.size===300 && event.data==='display-withdrawn'){
        box.classList.remove('display-unit');
        box.setAttribute('aria-label',slot.label);
        box.prepend(...slot.original);
        slot.frame.style.cssText='border:0;position:absolute;inset:0;margin:auto;pointer-events:none;background:transparent';
        slot.status='Visuel retiré par la régie. Promotion Place Local affichée.';
        showStatus();
        return;
      }
      const errors = new Map([
        ['display-network','Impossible de charger le script Adcash'],
        ['display-api','Script reçu sans fonction de diffusion'],
        ['display-execution','Erreur pendant l’initialisation du script Adcash'],
        ['display-security','Accès refusé par le navigateur pendant la diffusion'],
        ['display-error','Erreur pendant l’appel à Adcash']
      ]);
      if (errors.has(event.data)) {
        slot.status = errors.get(event.data);
        slot.failed = true;
        reset(box,slot);
        showStatus();
        return;
      }
      if (event.data === 'display-loaded') {
        slot.status = 'Script reçu, initialisation…';
        slot.wait(12000,'Script reçu, méthode de diffusion non initialisée');
      }
      if (event.data === 'display-calling') {
        slot.status = 'Démarrage de la diffusion…';
        slot.wait(12000,'La fonction de diffusion ne répond pas');
      }
      const diagnostics = new Map([
        ['display-runtime','Erreur JavaScript pendant la diffusion'],
        ['display-resource','Échec de chargement d’une ressource publicitaire'],
        ['display-partial','Élément reçu mais incomplet ou hors format']
      ]);
      if (diagnostics.has(event.data) && !box.classList.contains('display-unit')) {
        slot.status=slot.issue=diagnostics.get(event.data);
        showStatus();
        return;
      }
      if (event.data === 'display-called') {
        slot.status='Adcash contacté, en attente d’une bannière…';
        if(slot.size!==300)slot.wait(30000,'Aucune bannière visible après 30 s. Promotion Place Local maintenue.');
        else {
          const pending=slot.frame;
          clearTimeout(slot.timer);
          slot.timer=setTimeout(()=>{
            if(slot.frame!==pending||box.classList.contains('display-unit'))return;
            const detail=slot.activity===true ? 'Activité réseau détectée sans visuel' :
              slot.activity===false ? 'Aucune activité réseau détectée après le lancement' : 'Aucun visuel détecté';
            slot.status='300 × 100 · '+(slot.issue||detail)+' (30 s). Promotion Place Local affichée.';
            showStatus();
          },30000);
        }
      }
      if (event.data !== 'display-ready') {showStatus();return;}
      slot.status = slot.size===300 ? 'Élément chargé au format mobile · visibilité à vérifier sur la page' : 'Contenu détecté dans le cadre Adcash';
      showStatus();
      clearTimeout(slot.timer);
      box.classList.add('display-unit');
      box.setAttribute('aria-label','Publicité Adcash');
      slot.original.forEach(node => node.remove());
      slot.frame.style.cssText = 'border:0;display:block;flex:none';
    }
  });
  const update = () => {slots.forEach((slot,box) => render(box,slot));showStatus();};
  const observer = new ResizeObserver(update);
  slots.forEach((_,box) => observer.observe(box));
  // Une seule demande par emplacement et par format, même en cas de défilement rapide.
  let scheduled=false;
  function checkMobile(){
    if(!allowed||desktop.matches||scheduled)return;
    scheduled=true;
    requestAnimationFrame(()=>{
      scheduled=false;
      if(allowed&&!desktop.matches)update();
    });
  }
  window.addEventListener('scroll',checkMobile,{passive:true});
  window.addEventListener('resize',checkMobile);
  window.visualViewport?.addEventListener('resize',checkMobile);
  window.visualViewport?.addEventListener('scroll',checkMobile,{passive:true});
  document.addEventListener('visibilitychange',checkMobile);
  if('IntersectionObserver' in window){
    const visible=new IntersectionObserver(checkMobile);
    slots.forEach((_,box)=>visible.observe(box));
  }
  const footer = document.querySelector('footer');
  if (!footer) return;
  const key = 'pl.adcash.display.v1';
  const launcher = document.createElement('button');
  launcher.type = 'button';
  launcher.textContent = 'Gérer les publicités';
  launcher.style.cssText = 'background:white;color:black;border:1px solid #ccc;padding:12px 16px;border-radius:12px;margin:12px auto;display:block;cursor:pointer';
  const dialog = document.createElement('dialog');
  if (!dialog.showModal) return;
  dialog.setAttribute('aria-labelledby','adsHeading');
  dialog.style.cssText = 'margin:auto;padding:24px;width:min(430px,90vw);border:0;border-radius:20px;color:#191919;background:white;box-shadow:0 12px 60px #0003';
  dialog.innerHTML = `<h2 id="adsHeading">Bannières publicitaires</h2>
    <p>Avec votre accord, Adcash et ses partenaires peuvent utiliser des cookies et votre adresse IP pour sélectionner, personnaliser et mesurer les publicités sur l’accueil et la recherche.</p>
    <p>Si vous refusez, seules les promotions Place Local s’affichent. Vous pouvez changer votre choix à tout moment en bas de page.</p>
    <p><a href="https://adcash.com/legal/" target="_blank" rel="noopener noreferrer">Informations Adcash</a></p>
    <details hidden style="margin:12px 0;font:14px/1.45 system-ui"><summary style="cursor:pointer;font-weight:700">État des publicités</summary><p aria-live="polite" style="white-space:pre-line"></p></details>
    <div style="display:flex;flex-wrap:wrap;gap:12px"></div>`;
  footer.append(launcher);
  document.body.append(dialog);
  const info = dialog.querySelector('details');
  const jumps=document.createElement('nav');
  jumps.setAttribute('aria-label','Emplacements publicitaires');
  for(const [box,slot] of slots){
    const jump=document.createElement('button');
    jump.type='button';
    jump.style.cssText='padding:10px 12px;min-height:44px;background:white;color:#191919;border-radius:12px;border:1px solid #ccc;font:600 13px system-ui;margin:0 6px 6px 0';
    jump.textContent=slot.name.endsWith('left')?'Voir le 1er emplacement':'Voir le 2e emplacement';
    jump.onclick=()=>{
      dialog.close();
      requestAnimationFrame(()=>{
        box.scrollIntoView({block:'center',behavior:'instant'});
        checkMobile();
      });
    };
    jumps.append(jump);
  }
  info.append(jumps);
  function showStatus() {
    if (!dialog.open || info.hidden) return;
    jumps.hidden=desktop.matches||!allowed;
    info.querySelector('p').textContent = !allowed ? 'Publicités externes désactivées sur ce navigateur.' :
      [...slots.values()].map(s => {
        const first = s.name.endsWith('left');
        const where = desktop.matches ? (first ? 'Gauche' : 'Droite') :
          phone.matches ? (first ? 'Après les annonces' : 'Bas de page') :
          (first ? 'Après la recherche' : 'Après les annonces');
        return where + ' · ' + (s.size ? s.ids[s.size] + ' — ' + s.status : 'Espace insuffisant');
      }).join('\n');
  }
  launcher.onclick = () => {
    info.hidden = false;
    info.open = true;
    if (dialog.open) dialog.close();
    dialog.classList.remove('inline-choice');
    document.body.append(dialog);
    dialog.showModal();
    showStatus();
  };
  const style = document.createElement('style');
  style.textContent = `
    #pl-ad-choice:not([open]){display:none}
    #pl-ad-choice[open]{position:fixed;inset:auto 0 16px;z-index:1100;max-height:80vh;overflow:auto;width:min(680px,92vw)!important;text-align:left}
    #pl-ad-choice h2{font-size:20px;margin:0}
    #pl-ad-choice p{font-size:14px;line-height:1.45;margin:8px 0}
    #pl-ad-choice a{color:#222;text-decoration:underline}
  `;
  dialog.id = 'pl-ad-choice';
  document.head.append(style);
  function choice() {
    try { return localStorage.getItem(key); } catch { return null; }
  }
  function apply(value) {
    if (value && dialog.open) dialog.close();
    allowed = value === 'yes';
    if (!allowed) slots.forEach(slot => {slot.failed = false;});
    update();
  }
  for (const [value,label] of [['no','Refuser'],['yes','Accepter']]) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.style.cssText = 'flex:1;background:#ff811a;color:black;font-weight:bold;padding:14px;border:0;border-radius:10px;cursor:pointer';
    button.onclick = () => {
      try { localStorage.setItem(key,value); } catch {}
      dialog.close();
      apply(value);
    };
    dialog.querySelector('div').append(button);
  }
  window.addEventListener('storage', e => {
    if (e.key === key || e.key === null) apply(choice());
  });
  window.addEventListener('pageshow', () => apply(choice()));
  apply(choice());
  desktop.addEventListener('change', () => {positionSlots();update();});
  // Première visite sur téléphone : choix dans le flux, sans prise de focus.
  function presentChoice(){
    if(choice() || allowed || !slots.size || !info.hidden)return;
    const results=document.querySelector('main #annonces');
    if(phone.matches && results){
      results.after(dialog);
      dialog.classList.add('inline-choice');
      dialog.open=true;
    }else{
      if(dialog.open)dialog.close();
      dialog.classList.remove('inline-choice');
      document.body.append(dialog);
      dialog.show();
    }
  }
  phone.addEventListener('change',()=>{
    positionSlots();
    if(dialog.open && info.hidden)presentChoice();
    update();
  });
  presentChoice();
})();
