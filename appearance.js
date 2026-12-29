(async () => {
  function safeImageUrl(value) {
    try {
      const url = new URL(value);
      if (url.protocol === 'https:' && !url.username && !url.password) return url.href;
    } catch {
      return '';
    }
    return '';
  }

  function applyImage(container, url, className, alt, original) {
    const image = new Image();
    image.className = className;
    image.alt = alt;
    image.referrerPolicy = 'no-referrer';
    image.addEventListener('load', () => {
      if (original) original.replaceWith(image);
      else container.append(image);
    }, {once:true});
    image.src = url;
  }

  function setText(id, value) {
    const node = document.getElementById(id);
    if (node && value) node.textContent = value;
  }

  try {
    await window.placeLocaleReady;
    const client = window.placeLocaleClient;
    if (!client) return;
    const {data, error} = await client.from('pl_site_appearance').select('*').eq('id',1).maybeSingle();
    if (error || !data) return;
    setText('siteHomeHeadline', data.headline);
    setText('siteHomeDescription', data.description);
    const logoUrl = safeImageUrl(data.logo_url);
    const heroUrl = safeImageUrl(data.image_url);
    if (logoUrl) {
      for (const original of document.querySelectorAll('img[src="assets/logo-place-locale.png"], .account-header .brand-wordmark')) {
        const image = new Image();
        image.className = original.className || '';
        if (original.tagName !== 'IMG') image.className = 'account-brand-image';
        image.alt = original.alt || 'Place Local';
        image.referrerPolicy = 'no-referrer';
        image.addEventListener('load', () => {
          const brand = original.closest('.brand');
          original.replaceWith(image);
          if (brand) {
            for (const fallback of brand.querySelectorAll('.brand-wordmark')) fallback.remove();
          }
        }, {once:true});
        image.src = logoUrl;
      }
    }
    const hero = document.querySelector('.hero-art');
    if (heroUrl && hero) {
      const modern=hero.classList.contains('pl-home-hero-media');
      applyImage(hero, heroUrl, modern?'pl-hero-image custom-hero-image':'hero-appliances custom-hero-image', 'Électroménager d’occasion sur Place Local', hero.querySelector(modern?'.pl-hero-image,.pl-hero-graphic':'.hero-appliances'));
    }

    const root = document.documentElement;
    for (const name of ['accent','ink','background']) {
      if (/^#[0-9a-f]{6}$/i.test(data[name])) root.style.setProperty('--site-' + name, data[name]);
    }
    if (/^#[0-9a-f]{6}$/i.test(data.accent)) {
      const rgb = [1,3,5].map(i => parseInt(data.accent.slice(i,i+2),16) / 255)
        .map(n => n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4);
      const luminance = rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722;
      root.style.setProperty('--site-on-accent', luminance > .179 ? '#000000' : '#ffffff');
    }
    root.classList.add('site-appearance-active');
  } catch (error) {
    console.warn('Personnalisation du site indisponible.', error);
  }
})();
