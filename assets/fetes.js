// Décor discret, indépendant du chargement des annonces et de la connexion.
(() => {
  const bar=document.createElement('aside');
  bar.className='festive';
  bar.setAttribute('aria-label','Vœux de Place Locale');
  const flakes=Array.from({length:55},(_,i)=>
    '<i style="left:'+((i*37)%101)+'%;--size:'+(2+i%4)+'px;animation-duration:'+(4+i%7)+'s;animation-delay:-'+((i*1.63)%10)+'s">'+(i%6===0?'❄︎':'')+'</i>').join('');
  bar.innerHTML=`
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
          <path d="m40 36 22 1-22 5Z" fill="#ff7900"/><path d="M36 42q6 7 12 0" fill="none" stroke="#49231a" stroke-width="1.6"/>
        </g>
      </defs>
      <use href="#snowfriend" color="#272532"/><use href="#snowfriend" transform="translate(310 0) scale(-1 1)" color="#f36a10"/>
      <g stroke="#572d28" stroke-width="3" stroke-linecap="round" fill="none">
        <path class="arm" d="M55 62 78 46m-9 6 1-10"/>
        <path class="arm other" d="M255 62 232 46m9 6-1-10"/>
      </g>
      <g fill="white"><circle class="snowball" r="5"/><g transform="translate(310 0) scale(-1 1)"><circle class="snowball back" r="5"/></g>
      <path d="M0 87Q40 77 92 87T200 87T310 87V96H0Z"/></g>
    </svg>
    <div class="greeting">Joyeuses fêtes <span>de fin d’année !</span></div>
    <svg class="sleigh" aria-hidden="true" viewBox="0 0 236 84">
      <g fill="none" stroke="#ffd28a" stroke-width="2.5" stroke-linecap="round">
        <path d="M9 74h88q16 0 16-10M25 64v10m57-10v10M64 32q46 37 94 8"/>
      </g>
      <path fill="#9c441b" d="M10 52Q1 32 22 24L15 13l18 1-5 9q20 4 17 28Z"/>
      <path d="M38 52q-2-29 19-25 16 1 17 24" fill="#f73224" stroke="#fff" stroke-width="2"/>
      <circle cx="57" cy="21" r="13" fill="#ffcb95"/>
      <path d="M45 20q10 11 22 2 5 15-12 17-11-4-10-19M44 17Q51-11 70 16Z" fill="white"/>
      <path d="M43 13Q58-9 68 13L46 14 35 22Z" fill="#fc3629"/><circle cx="35" cy="21" r="4" fill="white"/>
      <circle cx="62" cy="18" r="1.7"/><path d="M58 37 78 29" stroke="#fff" stroke-width="7" stroke-linecap="round"/>
      <path fill="#a10b1c" stroke="#ffd28a" stroke-width="3" d="M4 39Q44 57 93 42q14-18 17-5 1 6-7 5L92 65H27Q10 63 4 39Z"/>
      <g id="deer">
        <path d="M135 43 118 56m23-12-11 17m19-20 19 10m-15-13 19 3" fill="none" stroke="#51251d" stroke-width="4" stroke-linecap="round"/>
        <ellipse cx="141" cy="38" rx="18" ry="9" fill="#be7439"/>
        <path d="M146 36 155 17l-7-8q10-2 13 7l14 5q0 11-13 9l-4 12Z" fill="#d58a48"/>
        <path d="M160 16 157 3m1 8-7-6m8 7 7-8" stroke="#ffd998" stroke-width="2.8" fill="none" stroke-linecap="round"/>
        <circle cx="163" cy="20" r="1.8"/><circle cx="175" cy="23" r="3" fill="#ffebce"/>
        <path d="m150 28 11 5" stroke="#ffdf72" stroke-width="3"/>
      </g>
      <use href="#deer" x="55" y="-2"/>
    </svg>
    <button type="button" aria-label="Mettre l’animation en pause">Ⅱ</button>`;
  const toggle=bar.querySelector('button');
  function pause(value){
    bar.classList.toggle('paused',value);
    toggle.textContent=value?'▶':'Ⅱ';
    toggle.setAttribute('aria-label',value?'Relancer l’animation':'Mettre l’animation en pause');
  }
  pause(matchMedia('(prefers-reduced-motion: reduce)').matches);
  toggle.onclick=()=>pause(!bar.classList.contains('paused'));
  document.body.prepend(bar);
})();
