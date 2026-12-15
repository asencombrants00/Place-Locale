// Adcash Display uniquement. Exclusions demandées au support, confirmation en attente.
// Par défaut, seules les promotions internes sont affichées.
(() => {
  const zones = {
    'home-left':    {160:'12561954', 120:'12561986'},
    'home-right':   {160:'12561962', 120:'12561994'},
    'search-left':  {160:'12561970', 120:'12562002'},
    'search-right': {160:'12561978', 120:'12562010'}
  };
  const slots = new Map();
  for (const [name, ids] of Object.entries(zones)) {
    const box = document.querySelector('.partner-slot.' + name);
    if (box) slots.set(box, {ids, original:[...box.childNodes], label:box.getAttribute('aria-label')});
  }
  let allowed = false;
  function reset(box, slot) {
    clearTimeout(slot.timer);
    slot.frame?.remove();
    slot.frame = null;
    box.classList.remove('display-unit');
    box.setAttribute('aria-label',slot.label);
    box.replaceChildren(...slot.original);
  }
  function render(box, slot) {
    const width = Math.floor(box.getBoundingClientRect().width);
    const size = width >= 160 ? 160 : width >= 120 ? 120 : 0;
    if (slot.frame && (!allowed || size !== slot.size)) reset(box,slot);
    if (!allowed || !size || slot.frame || slot.failed) return;
    slot.size = size;
    const frame = slot.frame = document.createElement('iframe');
    frame.title = 'Publicité Adcash';
    frame.width = size;
    frame.height = 600;
    frame.style.cssText = 'border:0;visibility:hidden;position:absolute;pointer-events:none';
    frame.referrerPolicy = 'strict-origin';
    frame.setAttribute('sandbox','allow-scripts allow-popups allow-popups-to-escape-sandbox');
    // Origine isolée pour empêcher la régie de lire la session Place Local.
    frame.srcdoc = `<!doctype html><html><head><style>body{margin:0;overflow:hidden}</style>
      <script id="aclib" src="https://acscdn.com/script/aclib.js"></script></head>
      <body><div id="banner"><script>
      const banner = document.getElementById('banner');
      const watch = setInterval(() => {
        if ([...banner.querySelectorAll('iframe,img')].some(el =>
          el.offsetWidth >= ${size} - 2 && el.offsetHeight >= 598 &&
          (el.tagName === 'IMG' ? el.naturalWidth > 0 : el.src || el.srcdoc))) {
          clearInterval(watch);
          parent.postMessage('display-ready','*');
        }
      },200);
      aclib.runBanner({zoneId:'${slot.ids[size]}'});
      </script></div></body></html>`;
    slot.timer = setTimeout(() => {
      slot.failed = true;
      reset(box,slot);
    },10000);
    box.append(frame);
  }
  window.addEventListener('message', event => {
    if (!allowed || event.data !== 'display-ready' || event.origin !== 'null') return;
    for (const [box,slot] of slots) {
      if (!slot.frame || event.source !== slot.frame.contentWindow) continue;
      clearTimeout(slot.timer);
      box.classList.add('display-unit');
      box.setAttribute('aria-label','Publicité Adcash');
      slot.original.forEach(node => node.remove());
      slot.frame.style.cssText = 'border:0;display:block;flex:none';
    }
  });
  const update = () => slots.forEach((slot,box) => render(box,slot));
  const observer = new ResizeObserver(update);
  slots.forEach((_,box) => observer.observe(box));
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
    <div style="display:flex;flex-wrap:wrap;gap:12px"></div>`;
  footer.append(launcher);
  document.body.append(dialog);
  launcher.onclick = () => {
    if (dialog.open) dialog.close();
    dialog.showModal();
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
  const desktop = matchMedia('(min-width:1280px)');
  function promptVisitor() {
    if (!desktop.matches && dialog.open && !dialog.matches(':modal')) dialog.close();
    if (desktop.matches && !choice() && !allowed && !dialog.open && slots.size) dialog.show();
  }
  desktop.addEventListener('change', promptVisitor);
  promptVisitor();
})();
