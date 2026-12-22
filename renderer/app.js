'use strict';
/* global EdnidUI */
// window.api : exposé par preload.js
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const bg = u => (u ? `background-image:url('${String(u).replace(/['"()\\\s]/g, encodeURIComponent)}')` : '');
const num = n => Number(n || 0).toLocaleString('fr-FR');
const plural = (n, w) => `${num(n)} ${w}${n > 1 ? 's' : ''}`;
const GENRE = {
  Adventure: 'Aventure', Comedy: 'Comédie', Drama: 'Drame', Horror: 'Horreur', 'Mahou Shoujo': 'Magical girl', Music: 'Musique', Mystery: 'Mystère',
  Psychological: 'Psychologique', 'Sci-Fi': 'Science-fiction', 'Slice of Life': 'Tranche de vie', Sports: 'Sport', Supernatural: 'Surnaturel',
};
const genre = g => GENRE[g] || g;
const ROLE = { MAIN: 'Principal', SUPPORTING: 'Secondaire', BACKGROUND: 'Figurant' };

let S = null; // état envoyé par main.js
// Mots du jeu de cartes affiché (AniDeck : animés, GameDeck : jeux)
const W = () => S.deck;
const brand = (d = S.deck) => `${esc(d.brand[0])}<b>${esc(d.brand[1])}</b>`;
const cap = t => t[0].toUpperCase() + t.slice(1);
let owned = new Map(); // id -> carte possédée
const V = { view: 'packs', album: null, q: '', tier: 0, dup: false, holo: false, rank: 'albums', aq: '', found: null, max: 120, friend: null, give: [], want: [], friendCards: null };

function setState(s) {
  const changed = !S || S.deck.id !== s.deck.id;
  S = s;
  if (changed) showDeck();
  owned = new Map(s.save.cards.map(c => [c.id, c]));
  $('#shards').textContent = num(s.save.shards);
}
/* ------------------------------- AniDeck / GameDeck ------------------------------- */
const other = () => S.decks.find(d => d.id !== S.deck.id);
function showDeck() {
  const d = S.deck, o = other();
  document.body.dataset.deck = d.id;
  document.title = d.name;
  $('#brand').innerHTML = brand(d);
  $('#navDle').textContent = d.dle;
  $('#deckSwitch').innerHTML = `<small>Passer à</small> <span>${brand(o)}</span>`;
  $('#deckSwitch').className = `deck-switch to-${o.id}`;
  $('#deckSwitch').style.display = o.locked ? 'none' : ''; // GameDeck verrouillé : pas de bouton
  if (window.ednid) window.ednid.presence({ details: d.id === 'jeux' ? 'GameDeck : collectionne des personnages de jeux vidéo' : 'Collectionne des personnages' }).catch(() => {});
}
// Au lancement : le choix entre les deux collections
const DECK_TEXT = { anime: "Les personnages de tes animés", jeux: 'Les personnages des jeux vidéo' };
function showChooser() {
  const c = $('#chooser');
  c.innerHTML = `<h1>À quoi on joue ?</h1><div class="choices">${S.decks.map(d => `<button class="choice k-${d.id} ${d.id === S.deck.id ? 'last' : ''}" data-deck="${d.id}">
    <span class="c-cards"><i></i><i></i></span><b>${brand(d)}</b><small>${esc(DECK_TEXT[d.id] || '')}</small></button>`).join('')}</div>
    <p class="sub">Deux collections à part, même interface. Tu peux passer de l'une à l'autre à tout moment avec le bouton en haut à droite.</p>`;
  c.classList.remove('hidden');
  $(`#chooser [data-deck="${S.deck.id}"]`).focus();
}
let switchingDeck = false;
async function switchDeck(id) {
  if (switchingDeck || busy || drawn || $('.flip:not(.up)')) return;
  $('#chooser').classList.add('hidden');
  if (id === S.deck.id) return api.switchDeck(id); // retenu pour le prochain lancement
  switchingDeck = true;
  document.body.classList.add('switching');
  const r = await run(api.switchDeck(id));
  switchingDeck = false;
  document.body.classList.remove('switching');
  if (!r) return;
  closeOverlay();
  anidleData = null;
  Object.assign(V, { album: null, q: '', aq: '', found: null, max: 120, friend: null, give: [], want: [], friendCards: null });
  setState(r);
  go(V.view);
  toast(`Bienvenue dans ${r.deck.name}`);
}
function toast(t) {
  const el = $('#toast');
  el.textContent = t;
  el.classList.remove('hidden');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => el.classList.add('hidden'), 3500);
}
async function run(p) { // réponse { ok, data } ; l'erreur s'affiche en bas
  const r = await p;
  if (!r.ok) { toast(r.error); return null; }
  return r.data === undefined ? true : r.data;
}
const tierName = t => S.tiers[t - 1].name;

/* ------------------------------------- Cartes ------------------------------------- */
const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const monthName = k => `${MONTHS[+k.slice(5, 7) - 1]} ${k.slice(0, 4)}`;
// Doublons de la carte du mois : éclats ×2 pendant son mois
const dupValue = c => c.spare * S.tiers[c.tier - 1].value * (S.month && S.month.card.id === c.id ? S.rules.monthRecycle : 1);
function cardHtml(c, { count = 0, locked = false, attr = '', badge = '' } = {}) {
  return `<button class="card t${c.tier} ${locked ? 'locked' : ''} ${c.holo ? 'holo' : ''} ${c.alt && !locked ? 'alt' : ''}" ${attr} title="${esc(locked ? 'Pas encore obtenue' : `${c.name} · ${tierName(c.tier)}${c.holo ? ' brillante' : ''}${c.alt ? ` · édition carte du mois ${monthName(c.alt)}` : ''}`)}">
    <span class="art" style="${bg(c.image)}"></span><span class="shine"></span>${c.holo ? '<span class="foil"></span>' : ''}${c.alt && !locked ? `<span class="alt-frame"></span><span class="alt-tag">Carte du mois · ${esc(monthName(c.alt))}</span>` : ''}
    ${count > 1 ? `<span class="count">×${count}</span>` : ''}${badge}
    <span class="plate"><b>${esc(c.name)}</b><small>${c.holo ? `✦ ${esc(tierName(c.tier))} brillante` : `${'★'.repeat(c.tier)} ${esc(tierName(c.tier))}`}</small></span></button>`;
}

/* ------------------------------------- Vues ------------------------------------- */
function go(v, extra = {}) { Object.assign(V, { view: v, album: null }, extra); $('#view').scrollTop = 0; render(); }
function render() {
  if (drawn || $('.flip:not(.up)')) return; // la page derrière montrerait déjà les cartes du booster
  document.querySelectorAll('nav [data-go]').forEach(b => b.classList.toggle('on', b.dataset.go === V.view));
  ({ packs: viewPacks, cards: viewCards, albums: V.album ? viewAlbum : viewAlbums, showcase: viewShowcase, trades: viewTrades, ranking: viewRanking, rules: viewRules, anidle: viewAnidle, quests: viewQuests })[V.view]();
}

/* Sachets dessinés en CSS et SVG. Celui d'un album montre l'affiche de la série. */
const SPARK = 'M0-50Q9-9 42 0Q9 9 0 50Q-9 9-42 0Q-9-9 0-50Z';
const EMBLEM = {
  free: `<g fill="#fff" fill-opacity=".5"><rect x="-27" y="-44" width="54" height="80" rx="8" transform="rotate(-20 0 52)"/><rect x="-27" y="-44" width="54" height="80" rx="8" transform="rotate(20 0 52)"/></g><rect x="-30" y="-48" width="60" height="86" rx="9" fill="#fff"/><path class="ink" d="${SPARK}" transform="translate(0 -5) scale(.52)"/>`,
  daily: `<g stroke="#fff" stroke-opacity=".55" stroke-width="5" stroke-linecap="round">${[...Array(12)].map((_, i) => `<path d="M0-47V-${i % 2 ? 56 : 62}" transform="rotate(${i * 30})"/>`).join('')}</g><circle r="38" fill="#fff"/><path class="ink" d="${SPARK}" transform="scale(.56)"/>`,
  bonus: `<path d="M-34-12H34V40H-34Z" fill="#fff"/><path d="M-40-26H40V-8H-40Z" fill="#fff"/><path class="ink" d="M-6-26H6V40H-6Z"/><path d="M0-27C-10-50-34-44-22-30ZM0-27C10-50 34-44 22-30Z" fill="none" stroke="#fff" stroke-width="6"/>`,
  update: `<circle r="40" fill="#fff"/><path class="ink" d="M0-27L24 0H10V26H-10V0H-24Z"/><path d="${SPARK}" fill="#fff" transform="translate(36-36) scale(.34)"/>`,
  mix: `<g fill="#fff"><path d="${SPARK}" transform="translate(-6 4)"/><path d="${SPARK}" transform="translate(38-34) scale(.42)" fill-opacity=".8"/><path d="${SPARK}" transform="translate(-42 38) scale(.3)" fill-opacity=".7"/></g>`,
};
const packSize = kind => (kind === 'update' ? S.rules.updateSize : kind === 'watch' ? S.rules.watchSize : S.rules.packSize);
// kind 'watch' : l'aspect d'un booster d'album, avec ses 3 cartes
function boosterHtml(kind, title, cover = '') {
  const size = packSize(kind);
  if (kind === 'watch') kind = 'album';
  return `<span class="booster k-${kind}"><span class="b-top"></span><span class="b-body"><span class="b-art" style="${kind === 'album' ? bg(cover) : ''}"></span>
    <span class="b-brand">${brand()}</span>${EMBLEM[kind] ? `<svg viewBox="-70 -70 140 140" aria-hidden="true">${EMBLEM[kind]}</svg>` : ''}
    <span class="b-name">${esc(title)}</span><span class="b-count">${size} cartes</span></span></span>`;
}
const boosterTitle = (kind, album) => kind === 'free' ? (W().id === 'jeux' ? 'Roster' : 'Casting') : kind === 'update' ? 'Mise à jour' : kind === 'bonus' ? 'Bonus' : kind === 'watch' ? (S.watch.find(w => w.media === +album) || { title: '' }).title : kind === 'mix' ? (W().id === 'jeux' ? 'Partie bonus' : 'Séance bonus') : kind === 'daily' ? (S.daily.theme ? genre(S.daily.theme.name) : 'Surprise') : (S.albums.find(a => a.id === +album) || { title: '' }).title;
const WATCH_SHOWN = 8; // boosters AniWatch affichés à la fois
// Réserve AniWatch : un booster par animé fini avant la 1.4, quelques-uns par jour
function reserveHtml() {
  const past = S.watch.filter(w => w.past), next = past[0];
  if (!next) return '';
  const ok = S.watchLeft > 0;
  return `<div class="pack"><button class="b-open" data-open="watch" data-album="${next.media}" tabindex="-1" aria-hidden="true" ${ok ? '' : 'disabled'}>${boosterHtml('watch', next.title, next.cover)}</button>
    <p><b>Réserve AniWatch : ${plural(past.length, 'booster')}</b>, un par animé déjà fini dans AniWatch ou AniRate.<br>${ok ? `Encore ${num(S.watchLeft)} à ouvrir aujourd'hui` : 'Reviens demain pour les suivants'} (${S.watchPerDay} par jour).</p>
    <button class="btn main" data-open="watch" data-album="${next.media}" ${ok ? '' : 'disabled'}>${ok ? 'Ouvrir' : 'Reviens demain'}</button></div>`;
}
function packHtml(kind, sub, button, disabled) {
  return `<div class="pack"><button class="b-open" data-open="${kind}" tabindex="-1" aria-hidden="true" ${disabled ? 'disabled' : ''}>${boosterHtml(kind, boosterTitle(kind))}</button>
    <p>${sub}</p><button class="btn main" data-open="${kind}" ${disabled ? 'disabled' : ''}>${button}</button></div>`;
}
const THEME = { studio: 'le studio', season: 'la saison', genre: 'le genre', decade: 'les', platform: 'la plateforme' };
function viewPacks() {
  const c = S.charges, R = S.rules;
  const left = R.pity - S.save.pity;
  $('#view').innerHTML = `<h1>Boosters</h1><p class="sub">${R.packSize} personnages par booster. ${plural(S.save.cards.length, 'personnage')} sur ${num(S.total)} dans ta collection.</p>
    ${S.save.reset ? '<p class="note"><b>Nouveau départ pour tout le monde.</b> Les raretés ont été refaites et il y a bien plus de personnages : toutes les collections repartent de zéro. Tes succès et les ${W().works} que tu as ajoutés sont gardés, et ta réserve de boosters est pleine.</p>' : ''}
    <div class="packs">
      ${packHtml('free', `<b>${c.n} / ${R.maxCharges}</b> boosters gratuits<br><span id="next"></span>`, 'Ouvrir', !c.n)}
      ${packHtml('daily', `Booster du jour, gratuit${S.daily.theme ? `.<br>Thème : ${THEME[S.daily.theme.kind]} <b>${esc(genre(S.daily.theme.name))}</b>` : ''}.<br>Une carte ${esc(tierName(R.dailyMinTier))} ou mieux est garantie.`, S.daily.done ? 'Déjà ouvert, reviens demain' : 'Ouvrir', S.daily.done)}
      ${packHtml('mix', `Tous les personnages.<br>Pour jouer sans attendre.`, `Ouvrir pour ${R.mixPrice} éclats`, S.save.shards < R.mixPrice)}
      ${packHtml('update', `<b>${S.update}</b> booster${S.update > 1 ? 's' : ''} Mise à jour.<br>Offert à chaque nouvelle version d'AniDeck et GameDeck : ${R.updateSize} cartes, dont une ${esc(tierName(R.updateMinTier))} ou mieux garantie.`, S.update ? 'Ouvrir' : 'À la prochaine mise à jour', !S.update)}
    </div>
    ${S.bonus || S.watch.length ? `<h2>Boosters gagnés</h2><div class="packs">${S.bonus ? packHtml('bonus', `<b>${S.bonus}</b> booster${S.bonus > 1 ? 's' : ''} bonus, gagné${S.bonus > 1 ? 's' : ''} avec les quêtes de la semaine.<br>Une carte ${esc(tierName(R.dailyMinTier))} ou mieux garantie.`, 'Ouvrir') : ''}
      ${S.watch.filter(w => !w.past).slice(0, WATCH_SHOWN).map(w => `<div class="pack"><button class="b-open" data-open="watch" data-album="${w.media}" tabindex="-1" aria-hidden="true">${boosterHtml('watch', w.title, w.cover)}</button><p>Fini dans AniWatch ou AniRate : ${R.watchSize} cartes de cet album, offertes.</p><button class="btn main" data-open="watch" data-album="${w.media}">Ouvrir</button></div>`).join('')}
      ${reserveHtml()}</div>
      ${S.watch.filter(w => !w.past).length > WATCH_SHOWN ? `<p class="sub">Et ${plural(S.watch.filter(w => !w.past).length - WATCH_SHOWN, 'autre booster')} AniWatch : ils apparaissent ici au fur et à mesure que tu ouvres ceux-ci.</p>` : ''}` : ''}
    ${questsLeft() ? `<p class="note"><b>Quêtes :</b> ${plural(questsLeft(), 'quête')} en cours aujourd'hui, cette semaine et ce mois-ci. <a data-go="quests">Voir les quêtes</a></p>` : ''}
    ${S.aniwatch || W().id !== 'anime' ? '' : '<p class="sub">Astuce : avec AniWatch ou AniRate installé sur ce PC, chaque animé que tu y finis te donne un booster de son album.</p>'}
    ${S.anidle.done ? '' : `<p class="note"><b>${esc(W().dle)} du jour :</b> devine le personnage mystère à partir d'indices et gagne jusqu'à ${num(S.anidle.best)} éclats. <a data-go="anidle">Jouer</a></p>`}
    <p class="sub">Carte ${esc(tierName(5))} garantie dans ${left > 1 ? `${left} boosters au plus` : 'le prochain booster'} (boosters d'album non compris). Pour viser une série précise, ouvre son <a data-go="albums">album</a>.</p>`;
  tick();
}
/* ------------------------------------- Quêtes ------------------------------------- */
const questsLeft = () => S.dailyQuests.filter(q => !q.done).length + S.missions.filter(m => !m.done).length + (S.month && !S.month.quest.done ? 1 : 0);
const questRow = (q, reward) => `<div class="mission ${q.done ? 'full' : ''}"><b>${esc(q.name)}</b><small>${q.done ? `Réussie ✓ · ${reward}` : `${num(q.n)} / ${num(q.goal)} · ${reward}`}</small><span class="bar"><i style="width:${(q.n / q.goal) * 100}%"></i></span></div>`;
function untilText(ms) {
  const m = Math.max(1, Math.round(ms / 60000)), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60);
  return d ? `${plural(d, 'jour')}${h ? ` et ${h} h` : ''}` : h ? `${h} h ${String(m % 60).padStart(2, '0')}` : `${m} min`;
}
function viewQuests() {
  const now = new Date(), mid = new Date(now); mid.setHours(24, 0, 0, 0);
  const mon = new Date(mid); mon.setDate(mon.getDate() + ((8 - mon.getDay()) % 7));
  const eom = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  $('#view').innerHTML = `<h1>Quêtes</h1><p class="sub">Elles avancent toutes seules en jouant : boosters, ${esc(W().dle)}, nouvelles cartes et doublons recyclés.</p>
    <h2>Quêtes du jour</h2><p class="sub">Des éclats pour chacune. Nouvelles quêtes dans ${untilText(mid - now)}.</p>
    <div class="missions">${S.dailyQuests.map(q => questRow(q, `+${num(q.gain)} éclats`)).join('')}</div>
    <h2>Quêtes de la semaine</h2><p class="sub">Un booster bonus pour chacune. Nouvelles quêtes lundi, dans ${untilText(mon - now)}.</p>
    <div class="missions">${S.missions.map(m => questRow(m, 'booster bonus')).join('')}</div>
    ${S.month ? `${monthHtml(S.month)}<p class="sub">Fin de la quête du mois dans ${untilText(eom - now)}.</p>` : ''}
    ${S.bonus ? `<p class="note"><b>${plural(S.bonus, 'booster bonus')} à ouvrir.</b> <a data-go="packs">Aller aux boosters</a></p>` : ''}`;
}
function monthHtml(m) {
  const c = owned.get(m.card.id), R = S.rules;
  const steps = m.quest.steps.map(q => `<div class="mission ${q.n >= q.goal ? 'full' : ''}"><b>${esc(q.name)}</b><small>${num(q.n)} / ${num(q.goal)}</small><span class="bar"><i style="width:${(q.n / q.goal) * 100}%"></i></span></div>`).join('');
  return `<h2>Carte du mois : ${esc(monthName(m.key))}</h2><div class="month">${cardHtml({ ...m.card, ...(c || {}), alt: m.alt ? m.key : '' }, { locked: !m.have, attr: m.have ? `data-card="${m.card.id}"` : 'tabindex="-1"' })}
    <div class="grow"><p><b>${esc(m.card.name)}</b>${m.card.albumTitle ? `, de ${esc(m.card.albumTitle)}` : ''} · ${esc(tierName(m.card.tier))}</p>
    <p class="sub">Elle peut tomber dans n'importe quel booster (${num(R.monthOdds)} % de chance, sauf boosters d'album) et ses doublons valent ${R.monthRecycle} fois plus d'éclats jusqu'à la fin du mois. La quête du mois la garantit, avec son édition spéciale à montrer dans ta vitrine.</p>
    ${m.quest.done ? '<p class="c4"><b>Quête du mois réussie : édition spéciale obtenue ✓</b></p>' : `<div class="missions">${steps}</div>`}</div></div>`;
}
function tick() {
  const el = $('#next');
  if (!el) return;
  if (!S.charges.next) { el.textContent = 'Réserve pleine'; return; }
  const s = Math.max(0, Math.round((S.charges.next - Date.now()) / 1000));
  el.textContent = `Prochain dans ${Math.floor(s / 3600)} h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')} min`;
  if (!s) api.state().then(r => { if (r.ok) { setState(r.data); if (V.view === 'packs') render(); } });
}
setInterval(tick, 15000);

const tierBar = () => `<div class="seg">${[{ id: 0, name: 'Toutes' }, ...S.tiers].map(t => `<button class="${V.tier === t.id ? 'on' : ''}" data-tier="${t.id}">${esc(t.name)}</button>`).join('')}</div>`;
function viewCards() {
  const gain = S.save.cards.reduce((n, c) => n + dupValue(c), 0);
  $('#view').innerHTML = `<h1>Collection</h1><p class="sub">${plural(S.save.cards.length, 'personnage')} sur ${num(S.total)}.</p>
    <div class="tools"><input id="q" placeholder="Chercher un personnage ou ${esc(W().aWork)}…" value="${esc(V.q)}">${tierBar()}
      <button class="btn ${V.holo ? 'on' : ''}" data-holo aria-pressed="${V.holo}">Brillantes</button>
      <button class="btn ${V.dup ? 'on' : ''}" data-dup>Doublons</button>
      <button class="btn main" data-recycle ${gain ? '' : 'disabled'}>Recycler les doublons${gain ? ` (+${num(gain)})` : ''}</button></div><div id="list"></div>`;
  $('#q').oninput = e => { V.q = e.target.value; drawCards(); };
  drawCards();
}
const matches = (c, q) => !q || `${c.name} ${c.albumTitle}`.toLowerCase().includes(q.trim().toLowerCase());
const byRarity = (a, b) => b.tier - a.tier || a.name.localeCompare(b.name, 'fr');
function drawCards() {
  const rows = S.save.cards.filter(c => (!V.tier || c.tier === V.tier) && (!V.dup || c.n > 1) && (!V.holo || c.holo) && matches(c, V.q)).sort(byRarity);
  $('#list').innerHTML = rows.length ? `<div class="grid">${rows.map(c => cardHtml(c, { count: c.n, attr: `data-card="${c.id}"` })).join('')}</div>`
    : `<div class="empty">${S.save.cards.length ? 'Aucune carte ne correspond.' : 'Ta collection est vide. <a data-go="packs">Ouvre ton premier booster</a>.'}</div>`;
}

function viewAlbums() {
  const w = W();
  $('#view').innerHTML = `<h1>Albums</h1><p class="sub">${num(S.albums.length)} albums, un par série.${w.search ? ' Il en manque un ? Écris son nom et ajoute-le : ses personnages arriveront dans tes boosters.' : ''}</p>
    <div class="tools"><input id="aq" placeholder="Chercher ${esc(w.aWork)} ou un personnage…" value="${esc(V.aq)}">${w.search ? `<button class="btn main" data-find>Chercher dans tous les ${esc(w.works)}</button>` : ''}</div><div id="found"></div><div id="chars"></div><div id="list"></div>`;
  $('#aq').oninput = e => { V.aq = e.target.value; V.found = null; V.max = 120; drawFound(); drawChars(); drawAlbums(); };
  $('#aq').onkeydown = e => { if (e.key === 'Enter' && w.search) findAnimes(); };
  drawFound();
  drawChars();
  drawAlbums();
}
// Recherche d'un personnage dans tous les albums : ses cartes, obtenues ou non, avec leur album
let charsToken = 0;
async function drawChars() {
  const tok = ++charsToken, q = V.aq.trim();
  const r = q.length < 2 ? [] : await run(api.searchChars(q));
  if (tok !== charsToken || !$('#chars')) return;
  $('#chars').innerHTML = !r || !r.length ? '' : `<h2>Personnages (${num(r.length)}${r.length >= 60 ? '+' : ''})</h2><div class="grid small">${r.map(c => { const o = owned.get(c.id); return `<div class="char-hit">${cardHtml({ ...c, holo: o && o.holo }, { count: o ? o.n : 0, locked: !o, attr: o ? `data-card="${c.id}"` : 'tabindex="-1"' })}<a data-album-open="${c.album}">${esc(c.albumTitle)}</a></div>`; }).join('')}</div><h2>Albums</h2>`;
}
const FORMAT = { TV: 'Série', TV_SHORT: 'Série courte', MOVIE: 'Film', SPECIAL: 'Spécial', OVA: 'OVA', ONA: 'Série web', MUSIC: 'Clip' };
async function findAnimes() {
  const q = V.aq.trim();
  if (q.length < 2) return toast('Écris au moins 2 lettres.');
  V.found = { q, rows: null };
  drawFound();
  const rows = await run(api.searchAnimes(q));
  if (!V.found || V.found.q !== q) return; // recherche changée entre-temps
  V.found = rows ? { q, rows } : null;
  drawFound();
}
function drawFound() {
  const el = $('#found');
  if (!el) return;
  if (!V.found) { el.innerHTML = ''; return; }
  const rows = V.found.rows;
  el.innerHTML = !rows ? '<div class="loader"></div>' : `<h2>Résultats pour « ${esc(V.found.q)} »</h2>${rows.length ? `<div class="albums">${rows.map(a => `<div class="album"><span class="cover" style="${bg(a.cover)}"></span><span><b>${esc(a.title)}</b><small>${esc([FORMAT[a.format], a.year].filter(Boolean).join(' · '))}</small>${a.album ? `<button class="btn" data-album-open="${a.album}">Voir l'album</button>` : `<button class="btn main" data-add="${a.id}">Ajouter</button>`}</span></div>`).join('')}</div>` : '<div class="empty">Aucun animé trouvé. Essaie le titre japonais ou anglais.</div>'}<h2>Tes albums</h2>`;
}
const albumRow = a => { const n = a.have; return `<button class="album ${n === a.size ? 'full' : ''}" data-album-open="${a.id}"><span class="cover" style="${bg(a.cover)}"></span><span><b>${esc(a.title)}</b><small>${n} / ${a.size}${a.done ? ' · Défi réussi ✓' : a.reward ? ` · Défi : +${num(a.reward)} éclats` : ''}</small><span class="bar"><i style="width:${(n / a.size) * 100}%"></i></span></span></button>`; };
function drawAlbums() {
  const rows = S.albums.filter(a => a.size && a.title.toLowerCase().includes(V.aq.trim().toLowerCase()))
    .sort((a, b) => b.have / b.size - a.have / a.size || a.title.localeCompare(b.title, 'fr'));
  $('#list').innerHTML = (rows.length ? `<div class="albums">${rows.slice(0, V.max).map(albumRow).join('')}</div>${rows.length > V.max ? `<p class="more"><button class="btn" data-more>Afficher plus d'albums (${num(rows.length - V.max)})</button></p>` : ''}` : `<div class="empty">Aucun de tes albums ne correspond.${W().search ? ` Clique sur « Chercher dans tous les ${esc(W().works)} » pour l'ajouter.` : ''}</div>`);
}
async function viewAlbum() {
  const a = S.albums.find(x => x.id === V.album);
  if (!a) return go('albums');
  const r = await run(api.album(a.id));
  if (!r || V.view !== 'albums' || V.album !== a.id) return;
  const list = r.sort(byRarity);
  const n = list.filter(c => owned.has(c.id)).length;
  $('#view').innerHTML = `<button class="btn" data-go="albums">← Tous les albums</button><div class="album-head">${a.price ? boosterHtml('album', a.title, a.cover) : ''}<div><h1>${esc(a.title)}</h1><p class="sub">${n} / ${a.size} · ${a.genres.map(genre).map(esc).join(', ')}</p>${a.done ? '<p class="c4"><b>Défi réussi : badge gagné pour ta vitrine</b></p>' : a.reward ? `<p>Défi : complète l'album pour gagner <b>${num(a.reward)} éclats</b> et un badge dans ta vitrine.</p>` : ''}
    ${a.price ? `<div class="tools"><button class="btn main" data-open="album" data-album="${a.id}" ${S.save.shards < a.price ? 'disabled' : ''}>Ouvrir un booster de cet album (${num(a.price)} éclats)</button>${a.removable ? `<button class="btn" data-remove="${a.id}">Retirer cet album</button>` : ''}</div>` : a.removable ? `<div class="tools"><button class="btn" data-remove="${a.id}">Retirer cet album</button></div>` : ''}</div></div>
    <div class="grid">${list.map(c => { const o = owned.get(c.id); return cardHtml({ ...c, holo: o && o.holo }, { count: o ? o.n : 0, locked: !o, attr: o ? `data-card="${c.id}"` : 'disabled' }); }).join('')}</div>`;
}

/* ------------------------------------ Échanges ------------------------------------ */
let tradeToken = 0;
async function viewTrades() {
  const tok = ++tradeToken;
  const v = $('#view');
  if (V.friend) return viewOffer();
  v.innerHTML = '<h1>Échanges</h1><p class="sub">Propose un échange à tes amis Midcord, ou offre-leur une carte.</p><div id="tr"><div class="loader"></div></div>';
  const [t, f] = await Promise.all([api.trades(), api.friends()]);
  if (tok !== tradeToken || V.view !== 'trades' || !$('#tr')) return;
  if (!t.ok || !f.ok) { $('#tr').innerHTML = `<div class="empty"><h2>Échanges indisponibles</h2><p>${esc(t.error || f.error)}</p></div>`; return; }
  const st = { accepted: 'Accepté', declined: 'Refusé', cancelled: 'Annulé' };
  const cards = l => (l.length ? l.map(c => esc(c.name) + (c.holo ? ' ✦ brillante' : '')).join(', ') : 'rien (cadeau)');
  const row = x => `<div class="trade"><span class="av" style="${bg(x.other.avatar)}">${x.other.avatar ? '' : esc(x.other.name[0])}</span>
    <div class="grow"><b>${esc(x.other.name)}</b><div>${x.mine ? 'Tu donnes' : 'Tu reçois'} : ${cards(x.give)}</div><div>${x.mine ? 'Tu reçois' : 'Tu donnes'} : ${cards(x.want)}</div></div>
    ${x.status !== 'pending' ? `<span class="sub">${st[x.status]}</span>` : x.mine ? `<button class="btn" data-answer="cancelled" data-id="${x.id}">Annuler</button>` : `<button class="btn" data-answer="declined" data-id="${x.id}">Refuser</button><button class="btn main" data-answer="accepted" data-id="${x.id}">Accepter</button>`}</div>`;
  const wait = t.data.filter(x => x.status === 'pending');
  const past = t.data.filter(x => x.status !== 'pending').slice(0, 15);
  $('#tr').innerHTML = `${wait.length ? `<h2>En attente</h2>${wait.map(row).join('')}` : ''}
    <h2>Mes amis</h2>${f.data.length ? `<div class="friends">${f.data.map(p => `<button class="album" data-friend="${esc(p.id)}" data-name="${esc(p.name)}"><span class="av" style="${bg(p.avatar)}">${p.avatar ? '' : esc(p.name[0])}</span><span><b>${esc(p.name)}</b><small>Proposer un échange</small></span></button>`).join('')}</div>` : '<div class="empty">Ajoute des amis dans Midcord pour échanger avec eux.</div>'}
    ${past.length ? `<h2>Terminés</h2>${past.map(row).join('')}` : ''}`;
}
// Exemplaires normaux et brillants d'un même personnage : deux cartes à choisir séparément
const variants = list => list.flatMap(c => [{ ...c, n: c.n - (c.holo || 0), holo: 0, key: `${c.id}` }, { ...c, n: c.holo || 0, holo: 1, key: `${c.id}h` }]).filter(c => c.n > 0);
async function viewOffer() {
  const f = V.friend;
  if (!V.friendCards) {
    $('#view').innerHTML = '<div class="loader"></div>';
    const r = await run(api.friendCards(f.id));
    if (V.friend !== f || V.view !== 'trades') return;
    if (!r) { V.friend = null; return render(); }
    V.friendCards = r;
  }
  const side = (list, sel, key) => (list.length ? `<div class="grid small">${variants(list).sort(byRarity).map(c => cardHtml(c, { count: c.n, attr: `data-pick="${key}" data-id="${c.key}" aria-pressed="${sel.includes(c.key)}"`, badge: sel.includes(c.key) ? '<span class="picked">✓</span>' : '' })).join('')}</div>` : `<div class="empty">${key === 'want' && !V.friendCards.plays ? `${esc(f.name)} ne joue pas encore à ${esc(W().name)}. Tu peux quand même lui offrir une carte.` : 'Aucune carte.'}</div>`);
  const top = $('#view').scrollTop;
  const inner = [...document.querySelectorAll('.side')].map(x => x.scrollTop);
  $('#view').innerHTML = `<button class="btn" data-friend-back>← Retour</button><h1>Échange avec ${esc(f.name)}</h1>
    <div class="tools"><span class="sub grow">Tu donnes ${plural(V.give.length, 'carte')} et tu demandes ${plural(V.want.length, 'carte')} (5 au plus de chaque côté).</span>
      <button class="btn main" data-offer ${V.give.length ? '' : 'disabled'}>${V.want.length ? "Proposer l'échange" : 'Offrir en cadeau'}</button></div>
    <div class="two"><section><h2>Mes cartes</h2><div class="side">${side(S.save.cards, V.give, 'give')}</div></section><section><h2>Ses cartes</h2><div class="side">${side(V.friendCards.cards, V.want, 'want')}</div></section></div>`;
  $('#view').scrollTop = top;
  document.querySelectorAll('.side').forEach((x, i) => { x.scrollTop = inner[i] || 0; });
}

/* ------------------------------------- Vitrine ------------------------------------- */
// La première carte est en grand. Chez un ami, les places vides ne sont pas montrées.
function showcaseHtml(s, name, mine) {
  const cell = (c, i) => (c ? `<div class="slot">${cardHtml(c, { attr: mine ? `data-slot="${i}" aria-label="Changer ${esc(c.name)}"` : 'tabindex="-1"' })}</div>`
    : `<div class="slot">${mine ? `<button class="hole" data-slot="${i}" aria-label="Choisir une carte">+</button>` : ''}</div>`);
  return `<div class="vitrine" ${mine ? 'id="mine"' : ''}><div class="v-head"><div class="grow"><h2>${esc(s.title || 'Mes personnages préférés')}</h2><span>${esc([name, plural(s.owned, 'personnage'), s.top ? plural(s.top, tierName(5)) : '', s.holo ? plural(s.holo, 'brillante') : '', s.albums ? `${num(s.albums)} album${s.albums > 1 ? 's' : ''} complet${s.albums > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · '))}</span></div>${s.badges.length ? `<span class="v-badges">${s.badges.map(b => `<i style="${bg(b.cover)}" title="${esc(`Album complet : ${b.title}`)}"></i>`).join('')}</span>` : ''}<span class="v-brand">${brand()}</span></div>
    <div class="v-cards">${s.cards.map(cell).join('')}</div></div>`;
}
let showToken = 0;
async function viewShowcase() {
  const tok = ++showToken, s = S.save.showcase, full = s.cards.some(Boolean);
  $('#view').innerHTML = `<h1>Vitrine</h1><p class="sub">Expose tes ${s.cards.length} personnages préférés. Clique sur une place pour choisir la carte. Tes amis Midcord voient ta vitrine.</p>
    <div class="tools"><input id="vt" maxlength="40" placeholder="Nom de ta vitrine" aria-label="Nom de ta vitrine" value="${esc(s.title)}"><button class="btn main" data-copy ${full ? '' : 'disabled'}>Copier en image</button></div>
    <div>${showcaseHtml(s, S.me, true)}</div><h2>Vitrines de mes amis</h2><div id="fv">${S.signedIn ? '<div class="loader"></div>' : '<div class="empty">Connecte-toi au launcher Ednid Factory pour voir les vitrines de tes amis et montrer la tienne.</div>'}</div>`;
  const t = $('#vt');
  t.oninput = () => { $('#mine h2').textContent = t.value.trim() || 'Mes personnages préférés'; };
  t.onchange = () => saveShowcase(slots(), t.value);
  t.onkeydown = e => { if (e.key === 'Enter') t.blur(); };
  if (!S.signedIn) return;
  const r = await api.friendShowcases();
  if (tok !== showToken || V.view !== 'showcase' || !$('#fv')) return;
  $('#fv').innerHTML = !r.ok ? `<div class="empty">${esc(r.error)}</div>` : r.data.length ? r.data.map(p => showcaseHtml(p.showcase, p.name, false)).join('') : '<div class="empty">Aucun ami n\'a encore de vitrine.</div>';
}
const slots = () => S.save.showcase.cards.map(c => (c ? c.id : 0));
async function saveShowcase(ids, title = S.save.showcase.title) {
  const r = await run(api.setShowcase(ids, title));
  if (r) setState(r.state);
  return !!r;
}
// Choix d'une carte pour une place. Une carte déjà exposée échange sa place.
function pickSlot(i) {
  const now = S.save.showcase.cards[i], o = $('#overlay');
  o.className = 'overlay';
  o.innerHTML = `<div class="picker" role="dialog" aria-label="Choisir une carte"><div class="tools"><input id="pq" placeholder="Chercher un personnage ou ${esc(W().aWork)}…">${now ? `<button class="btn" data-put="0" data-at="${i}">Retirer ${esc(now.name)}</button>` : ''}<button class="btn" data-close>Fermer</button></div><div id="pl"></div></div>`;
  const list = () => {
    const rows = S.save.cards.filter(c => matches(c, $('#pq').value)).sort(byRarity), on = slots();
    $('#pl').innerHTML = rows.length ? `<div class="grid small">${rows.map(c => cardHtml(c, { attr: `data-put="${c.id}" data-at="${i}"`, badge: on.includes(c.id) ? '<span class="picked">Exposée</span>' : '' })).join('')}</div>` : `<div class="empty">${S.save.cards.length ? 'Aucune carte ne correspond.' : 'Ouvre un booster pour avoir des cartes à exposer.'}</div>`;
  };
  $('#pq').oninput = list;
  list();
  $('#pq').focus();
}
async function putSlot(i, id) {
  const l = slots(), from = id ? l.indexOf(id) : -1;
  if (from >= 0) l[from] = l[i];
  l[i] = id;
  if (await saveShowcase(l)) { closeOverlay(); render(); }
}
async function copyImage(b) {
  const el = $('#mine');
  b.disabled = true;
  el.classList.add('shot'); // sans les places vides
  el.scrollIntoView({ block: 'center' });
  await new Promise(r => requestAnimationFrame(() => setTimeout(r, 250)));
  const q = el.getBoundingClientRect();
  const ok = await run(api.copyShowcase({ x: q.x, y: q.y, width: q.width, height: q.height }));
  el.classList.remove('shot');
  b.disabled = false;
  if (ok) toast('Image copiée : colle-la dans Midcord avec ' + (/Mac/.test(navigator.userAgent) ? '⌘V' : 'Ctrl+V'));
}

/* ------------------------------------ Classement ------------------------------------ */
let rankToken = 0;
async function viewRanking() {
  const tok = ++rankToken, KEYS = { albums: 'Albums complets', top: `Cartes ${tierName(5)}s` };
  $('#view').innerHTML = `<h1>Classement</h1><p class="sub" id="rs">Les meilleurs collectionneurs.</p><div class="tools"><div class="seg">${Object.entries(KEYS).map(([k, t]) => `<button class="${V.rank === k ? 'on' : ''}" data-rank="${k}">${esc(t)}</button>`).join('')}</div></div><div id="rk"><div class="loader"></div></div>`;
  if (!S.signedIn) { $('#rk').innerHTML = '<div class="empty">Connecte-toi au launcher Ednid Factory pour voir le classement.</div>'; return; }
  const r = await api.ranking();
  if (tok !== rankToken || V.view !== 'ranking') return;
  if (!r.ok) { $('#rk').innerHTML = `<div class="empty">${esc(r.error)}</div>`; return; }
  $('#rs').textContent = r.data.all ? 'Toi, tes amis et les joueurs dont le profil Ednid est public.' : 'Toi et tes amis Midcord.';
  const k = V.rank, rows = r.data.rows.sort((a, b) => b[k] - a[k] || b.owned - a.owned || a.name.localeCompare(b.name, 'fr'));
  let place = 0;
  $('#rk').innerHTML = rows.length ? `<ol class="rank">${rows.map((p, i) => {
    if (!i || rows[i - 1][k] !== p[k]) place = i + 1; // égalité : même place
    return `<li class="p${place} ${p.me ? 'me' : ''}"><b class="pos">${place}</b><span class="av" style="${bg(p.avatar)}">${p.avatar ? '' : esc(p.name[0])}</span><span class="grow"><b>${esc(p.name)}${p.me ? ' (toi)' : ''}</b><small>${esc([plural(p.owned, 'personnage'), k === 'albums' ? plural(p.top, tierName(5)) : plural(p.albums, 'album') + (p.albums > 1 ? ' complets' : ' complet'), p.holo ? plural(p.holo, 'brillante') : ''].filter(Boolean).join(' · '))}</small></span><b class="score">${num(p[k])}</b></li>`;
  }).join('')}</ol>` : '<div class="empty">Personne n\'a encore de cartes. <a data-go="packs">Ouvre un booster</a> pour prendre la tête.</div>';
}

/* ------------------------------------- Anidle ------------------------------------- */
let anidleToken = 0, anidleData = null, suggestToken = 0;
async function viewAnidle() {
  const tok = ++anidleToken;
  if (!anidleData) $('#view').innerHTML = `<h1>${esc(W().dle)}</h1><div class="loader"></div>`;
  const r = await api.anidle();
  if (tok !== anidleToken || V.view !== 'anidle') return;
  if (!r.ok) { $('#view').innerHTML = `<h1>${esc(W().dle)}</h1><div class="empty">${esc(r.error)}</div>`; return; }
  drawAnidle(r.data);
}
function clueHtml(c, i) {
  const body = c.k === 'image' ? `<span class="a-img ${c.blur === 'light' ? 'light' : ''}"><i style="${bg(c.image)}"></i></span>`
    : c.genres ? `${esc(c.text)}<br><small class="a-genres">${esc(c.genres.map(genre).join(', ') || 'Genres inconnus')}</small>` : esc(c.text);
  return `<li class="${c.k === 'tier' ? `c${c.tier}` : ''} ${c.k === 'holes' ? 'a-holes' : ''}"><small>Indice ${i + 1} · ${esc(c.label)}</small><b>${body}</b></li>`;
}
function drawAnidle(a) {
  anidleData = a;
  const left = a.max - a.tries.length, next = a.rewards[a.tries.length];
  const tries = a.tries.map((t, i) => `<span class="a-try ${a.won && i === a.tries.length - 1 ? 'ok' : ''}">${a.won && i === a.tries.length - 1 ? '✓' : '✗'} ${esc(t || 'Passé')}</span>`).join('');
  const locked = Array.from({ length: a.max - a.clues.length }, (_, i) => `<li class="a-locked"><small>Indice ${a.clues.length + i + 1}</small><b>Après ${a.clues.length + i} essai${a.clues.length + i > 1 ? 's' : ''}</b></li>`).join('');
  const end = !a.done ? '' : `<div class="a-end">${cardHtml(a.answer, { attr: owned.has(a.answer.id) ? `data-card="${a.answer.id}"` : 'tabindex="-1"' })}<div><h2>${a.won ? `Bravo, trouvé en ${plural(a.tries.length, 'essai')} !` : 'Perdu pour aujourd\'hui'}</h2>
    <p>C'était <b>${esc(a.answer.name)}</b>${a.answer.albumTitle ? `, de <b>${esc(a.answer.albumTitle)}</b>` : ''}.</p>${a.won ? `<p class="c4"><b>+${num(a.gain)} éclats</b>${a.bonus ? ` (dont ${num(a.bonus)} de bonus de série)` : ''}</p>` : ''}<p class="sub">Un nouveau personnage à deviner demain.</p></div></div>`;
  const streak = a.streak ? `<p class="note"><b>Série : ${plural(a.streak, 'jour')} d'affilée.</b> ${a.won ? (a.bonus ? `Bonus de série gagné aujourd'hui : +${num(a.bonus)} éclats.` : 'Reviens demain pour un bonus de série.') : `Trouve aujourd'hui pour garder ta série${a.nextBonus ? ` et gagner +${num(a.nextBonus)} éclats de bonus` : ''}.`}</p>` : `<p class="note">Trouve le personnage plusieurs jours d'affilée : +${num(a.streakStep)} éclats de bonus par jour de série (${num(a.streakMax)} au plus).</p>`;
  $('#view').innerHTML = `<h1>${esc(W().dle)}</h1><p class="sub">Chaque jour, un personnage ${esc(tierName(3))}, ${esc(tierName(4))} ou ${esc(tierName(5))} à deviner, le même pour tout le monde. Un nouvel indice après chaque mauvaise réponse. Éclats gagnés : ${a.rewards.map((g, i) => `${num(g)} au ${i ? `${i + 1}e` : '1er'} essai`).join(', ')}.</p>
    ${streak}${end}<ol class="a-clues">${a.clues.map(clueHtml).join('')}${locked}</ol>${tries ? `<div class="a-tries">${tries}</div>` : ''}
    ${a.done ? '' : `<div class="tools a-guess"><div class="grow a-field"><input id="ag" placeholder="Nom du personnage…" autocomplete="off" aria-label="Nom du personnage"><div id="as" class="a-sugg"></div></div>
      <button class="btn main" data-guess>Proposer (${num(next)} éclats)</button><button class="btn" data-skip>${left > 1 ? 'Passer : indice suivant' : 'Abandonner'}</button></div>`}`;
  const inp = $('#ag');
  if (!inp) return;
  inp.oninput = async () => {
    const tok = ++suggestToken, q = inp.value;
    const r = q.trim().length < 2 ? { ok: true, data: [] } : await api.anidleSuggest(q);
    if (tok !== suggestToken || !$('#as')) return;
    $('#as').innerHTML = (r.ok ? r.data : []).map(n => `<button data-pick-name="${esc(n)}">${esc(n)}</button>`).join('');
  };
  // Entrée avec une liste ouverte : complète le nom ; la réponse part seulement sur un nom complet
  inp.onkeydown = e => {
    if (e.key !== 'Enter') return;
    const first = $('#as button');
    if (first && !anidleSure(inp.value)) { inp.value = first.dataset.pickName; $('#as').innerHTML = ''; return; }
    guessAnidle(inp.value);
  };
  inp.focus();
}
const anidleSure = v => [...document.querySelectorAll('#as button')].some(b => b.dataset.pickName.toLowerCase() === v.trim().toLowerCase());
let guessing = false;
async function guessAnidle(name) {
  if (guessing || (name !== '' && !name.trim())) return;
  guessing = true;
  const r = await run(api.anidleGuess(name));
  guessing = false;
  if (!r) return;
  setState(r.state);
  if (V.view !== 'anidle') return;
  drawAnidle(r.anidle);
  if (r.anidle.won) toast(`Trouvé ! +${num(r.anidle.gain)} éclats`);
}

function viewRules() {
  const R = S.rules, w = W(), anime = w.id === 'anime', dle = esc(w.dle);
  $('#view').innerHTML = `<div class="text"><h1>Règles</h1>
    <h2>Les raretés</h2><p>La rareté d'un personnage dépend de son importance dans sa série${anime ? '' : ' : pour un jeu vidéo, ce sont les personnages qui reviennent dans le plus de jeux de la série qui comptent le plus'}. Les héros sont en ${esc(tierName(5))} : un ou plusieurs par album, par exemple tout un petit groupe de même importance. Les autres personnages principaux sont en ${esc(tierName(4))} (5 au plus, les suivants en ${esc(tierName(3))}). Les 3 premiers secondaires sont en ${esc(tierName(3))}, les 5 suivants en ${esc(tierName(2))} et le reste en ${esc(tierName(1))}.${anime ? " Pour un animé tiré d'un jeu, les personnages importants dans le jeu montent aussi en rareté." : ''}</p>
    <table><tr><th>Rareté</th><th>Chance par carte</th><th>Éclats par doublon</th></tr>${S.tiers.map(t => `<tr><td><b class="c${t.id}">${'★'.repeat(t.id)} ${esc(t.name)}</b></td><td>${num(t.odds)} %</td><td>${t.value}</td></tr>`).join('')}</table>
    <p>La dernière carte d'un booster est toujours ${esc(tierName(R.lastMinTier))} ou mieux. Si un booster ne contient pas une rareté, la plus proche la remplace.</p>
    <h2>Les cartes brillantes</h2><p>Chaque carte tirée a ${num(R.holo)} % de chances d'être brillante, quelle que soit sa rareté. Une brillante n'est jamais recyclée, et elle peut s'échanger à part.</p>
    <h2>Les défis d'album</h2><p>Compléter un album d'au moins ${R.albumMin} personnages rapporte des éclats, une seule fois, et un badge dans ta vitrine. Plus l'album est grand, plus la récompense est grosse. Le badge reste même si tu échanges une carte ensuite.</p>
    <h2>Les boosters</h2><p>Un booster gratuit revient ${R.rechargeMs === 3600000 ? 'toutes les heures' : `toutes les ${R.rechargeMs / 3600000} heures`}, jusqu'à ${R.maxCharges} en réserve. À chaque nouvelle version d'AniDeck, un booster Mise à jour est offert dans ${esc(w.name)} : ${R.updateSize} cartes au lieu de ${R.packSize}, dont une ${esc(tierName(R.updateMinTier))} ou mieux garantie (${R.updateMax} gardés au plus). Le booster du jour change de thème chaque jour, le même pour tout le monde : ${anime ? 'un studio, un genre, une saison ou une décennie' : 'un studio, un genre, une plateforme ou une décennie'}.</p>
    <h2>Le ${dle}</h2><p>Chaque jour, un personnage mystère, le même pour tout le monde, choisi parmi les cartes ${esc(tierName(3))} à ${esc(tierName(5))}. Tu as ${S.anidle.tries} essais et un nouvel indice après chaque mauvaise réponse : rareté, rôle et genres, puis ${esc(w.work)}, l'image très floutée, les initiales, l'image peu floutée et enfin les lettres du nom. Plus tu trouves tôt, plus tu gagnes d'éclats. Trouver plusieurs jours d'affilée ajoute un bonus de série : +10 éclats par jour, 60 au plus. Une journée manquée ou perdue remet la série à zéro.</p>
    <h2>La carte du mois</h2><p>Chaque mois, une carte ${esc(tierName(4))} ou ${esc(tierName(5))}, la même pour tout le monde. Elle peut tomber dans n'importe quel booster sauf ceux d'un album (${num(R.monthOdds)} % de chance par booster), et pendant son mois ses doublons valent ${R.monthRecycle} fois plus d'éclats. La quête du mois (${S.month ? S.month.quest.steps.map(q => esc(q.name.toLowerCase())).join(' et ') : ''}) la garantit et donne en plus son édition spéciale, qui ne s'échange pas : un cadre doré daté du mois, à montrer dans ta vitrine.</p>
    <h2>Les quêtes</h2><p>Dans l'onglet <a data-go="quests">Quêtes</a>. Chaque jour : ${S.dailyQuests.map(q => `${esc(q.name.toLowerCase())} (+${num(q.gain)} éclats)`).join(', ')}. Chaque lundi : ${S.missions.map(m => esc(m.name.toLowerCase())).join(', ')}, chacune donne un booster bonus (une carte ${esc(tierName(R.dailyMinTier))} ou mieux garantie). Et chaque mois, la quête de la carte du mois.</p>
    ${anime ? `<h2>AniWatch et AniRate</h2><p>Si AniWatch ou AniRate est installé sur le même PC, chaque animé que tu y finis (ou que tu notes « Terminé » dans AniRate) te donne un booster de ${S.rules.watchSize} cartes de son album, une seule fois. Les animés que tu avais déjà finis vont dans ta réserve AniWatch (un booster par album déjà dans le jeu), à ouvrir ${S.watchPerDay} par jour.</p>` : ''}
    <h2>Les éclats</h2><p>Ils se gagnent seulement en jouant : en recyclant des doublons, en complétant des albums et avec le ${dle}. Il n'y a rien à acheter avec de l'argent.</p>
    <h2>Les personnages</h2><p>${anime ? `Le jeu contient une sélection de plus de 1 000 animés. Pour tous les autres, cherche l'animé dans <a data-go="albums">Albums</a> et ajoute-le. Ses personnages rejoignent alors tes boosters.` : `GameDeck contient ${num(S.works)} jeux parmi les plus connus. D'autres jeux arriveront avec les prochaines versions.`}</p>
    <h2>AniDeck et GameDeck</h2><p>Deux collections à part, avec la même interface : AniDeck pour les personnages d'animés, GameDeck pour ceux des jeux vidéo. Boosters, albums, quêtes, succès, vitrine, échanges et classement sont séparés. Passe de l'un à l'autre à tout moment avec le bouton en haut à droite.</p>
    <p class="sub">${esc(w.name)} ${esc(S.version)}. ${esc(w.credit)}</p></div>`;
}

/* ------------------------------------ Ouverture ------------------------------------ */
// Succès annoncés une fois les cartes retournées, pour ne pas dévoiler un booster
const wins = [];
function showWins() {
  if (!wins.length || busy || drawn || $('.flip:not(.up)')) return;
  toast(wins.splice(0).join(' · '));
}
let busy = false;
let drawn = null; // cartes tirées, tant que le sachet n'est pas déchiré
async function openPack(kind, album) {
  if (busy || drawn) return;
  busy = true;
  const w = kind === 'watch' && S.watch.find(x => x.media === +album);
  const title = boosterTitle(kind, album), cover = w ? w.cover : (S.albums.find(a => a.id === +album) || {}).cover; // avant l'ouverture : le genre du jour peut changer à minuit
  const r = await run(api.open(kind, album ? +album : null));
  busy = false;
  if (!r) return;
  setState(r.state);
  drawn = r.cards;
  const o = $('#overlay');
  o.className = 'overlay opening';
  o.innerHTML = `<button class="tear" data-tear aria-label="Déchirer le booster">${boosterHtml(kind, title, cover)}</button><div class="tools"><button class="btn main" data-tear>Déchirer le booster</button></div>`;
  $('#overlay .btn').focus();
}
function tearPack() {
  const t = $('.tear');
  if (!t || t.classList.contains('torn')) return;
  t.classList.add('torn');
  $('#overlay .tools').innerHTML = '';
  setTimeout(showDrawn, 620);
}
function showDrawn() {
  const cards = drawn;
  drawn = null;
  $('#overlay').innerHTML = `<div class="reveal">${cards.map((c, i) => `<div class="flip t${c.tier} ${c.holo ? 'shiny' : ''}" data-flip style="--i:${i}"><div class="back"></div><div class="front">${cardHtml(c, { badge: c.month ? '<span class="new">Carte du mois</span>' : c.isNew ? '<span class="new">Nouveau</span>' : '' })}</div></div>`).join('')}</div>
    <div class="tools"><button class="btn main" data-flipall>Tout retourner</button></div>`;
}
function checkFlipped() {
  if (document.querySelector('.flip:not(.up)')) return;
  render();
  showWins();
  $('#overlay .tools').innerHTML = `<button class="btn" data-close>Fermer</button>${S.charges.n ? '<button class="btn main" data-open="free">Ouvrir un autre booster</button>' : ''}`;
}
async function openSheet(id) {
  const c = owned.get(id);
  if (!c) return;
  const t = S.tiers[c.tier - 1];
  const o = $('#overlay');
  o.className = 'overlay';
  o.innerHTML = `<div class="sheet" data-sheet="${id}"><div>${cardHtml(c, { count: c.n })}${c.spare > 0 ? `<button class="btn" data-recycle="${id}">Recycler ${plural(c.spare, 'doublon')} (+${num(dupValue(c))})</button>` : ''}${slots().includes(id) ? '' : `<button class="btn" data-expose="${id}">Mettre dans ma vitrine</button>`}</div>
    <div class="info"><button class="close" data-close aria-label="Fermer">✕</button><h1>${esc(c.name)}</h1><p class="sub"><span id="native"></span>${esc([c.albumTitle, ROLE[c.role]].filter(Boolean).join(' · '))}</p><p class="c${c.tier}"><b>${'★'.repeat(c.tier)} ${esc(t.name)}</b>${c.holo ? ` · ✦ ${plural(c.holo, 'exemplaire')} brillant${c.holo > 1 ? 's' : ''}` : ''}</p><div id="sheetBody"><div class="loader"></div></div></div></div>`;
  const r = await api.sheet(id);
  if (!$(`[data-sheet="${id}"]`)) return;
  if (!r.ok) { $('#sheetBody').innerHTML = `<p>${esc(r.error)}</p>`; return; }
  const d = r.data;
  $('#native').textContent = d.native ? d.native + ' · ' : '';
  $('#sheetBody').innerHTML = `<dl>${[...(d.series.length ? [[d.series.length > 1 ? 'Séries' : 'Série', d.series.join('\n')]] : []), ...d.facts.filter(([k]) => !d.series.length || k !== 'Apparaît dans')].map(([k, x]) => `<dt>${esc(k)}</dt><dd>${esc(x)}</dd>`).join('')}</dl><p class="bio">${esc(d.text || 'Pas de biographie pour ce personnage.')}</p>${d.translated ? '<p class="sub">Traduit automatiquement.</p>' : ''}`;
}
const closeOverlay = () => { drawn = null; $('#overlay').className = 'overlay hidden'; $('#overlay').innerHTML = ''; };

/* ----------------------------------- Événements ----------------------------------- */
document.addEventListener('click', async ev => {
  if (ev.target.id === 'overlay' && !drawn && !$('.flip:not(.up)')) return closeOverlay();
  const b = ev.target.closest('button, a, [data-flip]');
  if (!b) return;
  const flip = ev.target.closest('[data-flip]');
  if (flip) { flip.classList.add('up'); return checkFlipped(); }
  const d = b.dataset;
  if (d.flipall !== undefined) { document.querySelectorAll('.flip').forEach(f => f.classList.add('up')); return checkFlipped(); }
  if (d.tear !== undefined) return tearPack();
  if (d.close !== undefined) return closeOverlay();
  if (d.open) return openPack(d.open, d.album);
  if (d.deck) return switchDeck(d.deck);
  if (d.deckSwitch !== undefined) return switchDeck(other().id);
  if (d.go) return go(d.go, { friend: null });
  if (d.tier !== undefined) { V.tier = +d.tier; return render(); }
  if (d.holo !== undefined) { V.holo = !V.holo; return render(); }
  if (d.rank) { V.rank = d.rank; return render(); }
  if (d.dup !== undefined) { V.dup = !V.dup; return render(); }
  if (d.card) return openSheet(+d.card);
  if (d.slot) return pickSlot(+d.slot);
  if (d.put) return putSlot(+d.at, +d.put);
  if (d.copy !== undefined) return copyImage(b);
  if (d.pickName !== undefined) { $('#ag').value = d.pickName; $('#as').innerHTML = ''; return $('#ag').focus(); }
  if (d.guess !== undefined) return guessAnidle($('#ag').value);
  if (d.skip !== undefined) return guessAnidle('');
  if (d.expose) {
    const l = slots(), i = l.indexOf(0);
    if (i < 0) { toast('Ta vitrine est pleine : choisis la carte à remplacer'); closeOverlay(); return go('showcase'); }
    l[i] = +d.expose;
    if (await saveShowcase(l)) { b.remove(); toast('Ajoutée à ta vitrine'); if (V.view === 'showcase') render(); }
    return;
  }
  if (d.more !== undefined) { V.max += 240; return drawAlbums(); }
  if (d.find !== undefined) return findAnimes();
  if (d.add) {
    b.disabled = true; b.textContent = 'Ajout…';
    const r = await run(api.addAnime(+d.add));
    if (!r) { b.disabled = false; b.textContent = 'Ajouter'; return; }
    setState(r.state);
    const row = V.found && V.found.rows && V.found.rows.find(x => x.id === +d.add);
    if (row) row.album = r.album;
    toast('Album ajouté');
    if (V.view === 'albums' && !V.album) { drawFound(); drawAlbums(); }
    return;
  }
  if (d.remove) {
    const r = await run(api.removeAlbum(+d.remove));
    if (!r) return;
    setState(r.state); V.found = null;
    toast('Album retiré');
    return go('albums');
  }
  if (d.albumOpen) return go('albums', { album: +d.albumOpen });
  if (d.recycle !== undefined) {
    const r = await run(api.recycle(d.recycle ? [+d.recycle] : null));
    if (!r) return;
    setState(r.state); closeOverlay(); render();
    return toast(`+${num(r.gain)} éclats`);
  }
  if (d.friend) return go('trades', { friend: { id: d.friend, name: d.name }, give: [], want: [], friendCards: null });
  if (d.friendBack !== undefined) return go('trades', { friend: null });
  if (d.pick) {
    const l = V[d.pick], id = d.id, i = l.indexOf(id);
    if (i >= 0) l.splice(i, 1); else if (l.length < 5) l.push(id); else return toast('5 cartes au plus de chaque côté');
    return viewOffer();
  }
  if (d.offer !== undefined) {
    b.disabled = true;
    const gift = !V.want.length;
    const ok = await run(api.offer(V.friend.id, V.give.map(k => ({ id: parseInt(k, 10), holo: k.endsWith('h') })), variants(V.friendCards.cards).filter(c => V.want.includes(c.key))));
    if (!ok) { b.disabled = false; return; }
    toast(gift ? `Cadeau envoyé à ${V.friend.name}` : `Échange proposé à ${V.friend.name}`);
    return go('trades', { friend: null });
  }
  if (d.answer) {
    b.disabled = true;
    if (await run(api.answer(d.id, d.answer))) toast({ accepted: 'Échange accepté', declined: 'Échange refusé', cancelled: 'Échange annulé' }[d.answer]);
    return render();
  }
});
document.addEventListener('keydown', ev => {
  if (ev.key !== 'Escape') return;
  if (!$('#chooser').classList.contains('hidden')) return switchDeck(S.deck.id); // garder la dernière collection
  if (!drawn && !$('.flip:not(.up)')) closeOverlay();
});

(async function init() {
  const r = await api.state();
  setState(r.data);
  api.onState(s => {
    setState(s);
    // ne pas casser une recherche ou un échange en cours
    if (document.activeElement && document.activeElement.tagName === 'INPUT') return V.view === 'cards' ? drawCards() : V.view === 'albums' && !V.album ? drawAlbums() : null;
    if (V.view !== 'trades') render();
    else if (V.friend) { const mine = new Set(variants(S.save.cards).map(c => c.key)); V.give = V.give.filter(k => mine.has(k)); viewOffer(); }
  });
  api.onSucces(names => { wins.push(...names); showWins(); });
  render();
  if (S.decks.filter(d => !d.locked).length > 1) showChooser(); // un seul jeu ouvert : pas de choix
  if (window.EdnidUI) {
    let user = null;
    EdnidUI.init({ accentVars: [], accountEl: $('#ednidAccount'), onAccount: acc => { const id = (acc && acc.user && acc.user.id) || null; if (id !== user) { user = id; api.accountChanged(); } } });
  }
})();
