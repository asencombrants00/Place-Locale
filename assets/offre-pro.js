// Le serveur attribue les places lors de la confirmation de l'adresse.
window.plOffrePro = function (client) {
  let previous, busy = false;
  function render(n) {
    if (previous === n) return;
    previous = n;
    const available = n > 0;
    const count = n === 1 ? 'Dernière place disponible' : n + ' places disponibles sur 10';
    const labels = {
      title: 'Compte pro à vie et annuaire · 7,99 € en une fois',
      count: 'Les 10 places Ambassadeur ont été attribuées.',
      heading: 'Votre accès professionnel à vie',
      detail: 'Confirmez votre e-mail puis réglez 7,99 € dans Mon compte. Aucun abonnement.',
      price: '7,99 €',
      note: 'paiement unique',
      summary: '7,99 € en une fois, sans abonnement.',
      steps: 'Confirmez votre e-mail puis réglez 7,99 € via Stripe dans Mon compte.',
      faq: 'Non. Vous payez 7,99 € une seule fois pour un accès à vie.',
      terms: 'Paiement unique après confirmation de votre e-mail. Aucun débit automatique.'
    };
    if (available) Object.assign(labels, {
      title: 'Gratuit à vie pour les 10 premiers pros confirmés',
      count: count + ' · Une place par SIRET',
      heading: 'Devenez Ambassadeur Place Local',
      detail: 'Les 10 premiers professionnels qui confirment leur e-mail obtiennent le compte pro et ce badge à vie. Une place par SIRET. Ensuite, l’accès coûte 7,99 € en une fois.',
      price: '0 €',
      note: 'à vie pour les 10 premiers',
      summary: count + ' · Accès gratuit à vie pour les 10 premiers professionnels qui confirment leur e-mail, une place par SIRET. Pour les suivants, 7,99 € en une fois, sans abonnement.',
      steps: 'Confirmez votre e-mail pour obtenir une place. Hors offre, réglez 7,99 € via Stripe dans Mon compte.',
      faq: 'Non. L’accès est gratuit à vie pour les 10 premiers ambassadeurs. Les autres professionnels paient 7,99 € une seule fois.',
      terms: 'Les places sont attribuées à la confirmation de votre e-mail. Hors offre, l’accès coûte 7,99 € une seule fois. Aucun débit automatique.'
    });
    document.querySelectorAll('[data-pro-label]').forEach(el => {
      el.textContent = labels[el.dataset.proLabel];
    });
    document.querySelectorAll('[data-pro-bonus]').forEach(el => { el.hidden = !available; });
  }
  async function refresh() {
    if (busy || document.hidden || previous === 0) return;
    busy = true;
    try {
      const request = client.rpc('pl_ambassador_info', {});
      const {data, error} = await (typeof window.AbortSignal?.timeout === 'function'
        ? request.abortSignal(AbortSignal.timeout(10000)) : request);
      const n = data?.remaining;
      if (error || !Number.isInteger(n) || n < 0 || n > 10) throw Error();
      render(n);
    } catch {
      if (previous !== null) {
        previous = null;
        const offline = {
          price: '7,99 €',
          note: 'tarif standard hors offre',
          count: 'Compteur indisponible. Vérifiez votre statut dans Mon compte après confirmation.',
          summary: 'Tarif standard de 7,99 € en une fois. Offre de lancement selon disponibilité.',
          terms: 'Hors offre, le tarif est de 7,99 € en une fois. Aucun débit automatique.'
        };
        document.querySelectorAll('[data-pro-label]').forEach(el => {
          el.textContent = offline[el.dataset.proLabel] || el.dataset.fallback;
        });
        document.querySelectorAll('[data-pro-bonus]').forEach(el => { el.hidden = true; });
      }
    } finally { busy = false; }
  }
  document.querySelectorAll('[data-pro-label]').forEach(el => { el.dataset.fallback = el.textContent; });
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('pageshow', refresh);
  setInterval(refresh, 30000);
  refresh();
};
