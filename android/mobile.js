'use strict';
// AniDeck sur téléphone : onglets en bas (4 et un menu « Plus »), touche Retour d'Android.
(() => {
  const nav = document.querySelector('nav');
  const svg = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  const icons = {
    packs: '<path d="M6 7h12v14H6zM6 7l1-4h10l1 4M9.5 14l2.5-3 2.5 3-2.5 3z"/>',
    cards: '<rect x="8" y="4" width="11" height="15" rx="2"/><path d="M8 7l-3 .8a1.5 1.5 0 0 0-1 1.900l2.8 10.2"/>',
    albums: '<path d="M4 5h6a2 2 0 0 1 2 2v13a2 2 0 0 0-2-2H4zM20 5h-6a2 2 0 0 0-2 2v13a2 2 0 0 1 2-2h6z"/>',
    quests: '<path d="M5 6l1.5 1.500L9 5M5 12l1.5 1.500L9 11M5 18l1.5 1.500L9 17M13 6.500h7M13 12.500h7M13 18.500h7"/>',
  };
  const menu = document.createElement('div');
  menu.className = 'm-plus hidden';
  const more = document.createElement('button');
  more.className = 'm-plus-btn';
  more.innerHTML = svg('<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3.5"/>') + 'Plus';
  const extra = [];
  for (const b of nav.querySelectorAll('[data-go]')) {
    if (icons[b.dataset.go]) b.insertAdjacentHTML('afterbegin', svg(icons[b.dataset.go]));
    else {
      b.dataset.plus = '';
      extra.push(b);
    }
  }
  nav.append(more);
  document.body.append(nav, menu); // sous la page, qui prend la place restante
  document.querySelector('main').after(nav);

  more.addEventListener('click', () => {
    menu.innerHTML = extra.map((b) => `<button data-go="${b.dataset.go}" class="${b.classList.contains('on') ? 'on' : ''}">${b.textContent}</button>`).join('');
    menu.classList.toggle('hidden');
  });
  document.addEventListener('click', (e) => {
    if (!more.contains(e.target)) menu.classList.add('hidden');
  });
  new MutationObserver(() => more.classList.toggle('on', extra.some((b) => b.classList.contains('on')))).observe(nav, { subtree: true, attributeFilter: ['class'] });

  // Sur PC, les champs sont prêts à écrire dès l'ouverture ; ici cela ferait surgir le clavier
  HTMLInputElement.prototype.focus = () => {};

  window.ednidRetour = () => {
    if (!menu.classList.contains('hidden')) { menu.classList.add('hidden'); return true; }
    if (!$('#overlay').classList.contains('hidden')) {
      // Booster en cours d'ouverture : on ne perd pas la surprise
      if (!drawn && !document.querySelector('.flip:not(.up)')) closeOverlay();
      return true;
    }
    if (V.friend) { V.friend = null; render(); return true; }
    if (V.album) { go('albums'); return true; }
    if (V.view !== 'packs') { go('packs'); return true; }
    return false;
  };
})();
