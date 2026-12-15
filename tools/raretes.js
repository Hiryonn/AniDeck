// Tableau des raretés à corriger à la main, et lecture des corrections.
//   node tools/raretes.js <page.html>                 crée la page-tableau (à ouvrir dans un navigateur)
//   node tools/raretes.js <page.html> --depuis <ancien personnages.json>
//                                                     seulement les personnages absents de cet ancien fichier
//   node tools/raretes.js --appliquer <fichier.json>  ajoute les corrections à ressources/raretes.json
// Avec --jeux en plus : GameDeck (ressources/jeux.json, corrections dans ressources/raretes-jeux.json).
'use strict';
const fs = require('fs');
const path = require('path');
const G = require('../src/cards');
const argv = process.argv.slice(2);
const JEUX = argv.includes('--jeux');
const pools = require('../src/pool').make(require('../src/decks').get(JEUX ? 'jeux' : 'anime'));
const OUT = path.join(__dirname, '..', 'ressources', JEUX ? 'raretes-jeux.json' : 'raretes.json');
const { albums, chars, medias } = pools.assemble(pools.BASE);
const [a, b, c] = argv.filter(x => x !== '--jeux');

if (a === '--appliquer') {
  const j = JSON.parse(fs.readFileSync(b, 'utf8').replace(/^﻿/, ''));
  if (j.app !== 'anideck-raretes' || !Array.isArray(j.corrections)) throw new Error('Pas un fichier de corrections');
  if ((j.deck === 'jeux') !== JEUX) throw new Error(JEUX ? "Ce sont des corrections d'AniDeck : enlève --jeux" : 'Ce sont des corrections de GameDeck : ajoute --jeux');
  const known = new Map(chars.map(c => [c.id, c]));
  const all = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : {};
  let n = 0;
  for (const c of j.corrections) {
    const id = Number(c.id), old = known.get(id);
    if (!old) { console.log(`Inconnu, ignoré : ${id}`); continue; }
    if ([1, 2, 3, 4, 5].includes(c.tier)) { all[id] = c.tier; n++; console.log(`${old.name} : ${G.TIERS[old.tier - 1].name} -> ${G.TIERS[c.tier - 1].name}`); }
    if (c.note) console.log(`  remarque sur ${old.name} (${id}) : ${String(c.note).slice(0, 300)}`);
  }
  fs.writeFileSync(OUT, JSON.stringify(all, null, 1) + '\n');
  console.log(`${n} raretés corrigées, ${Object.keys(all).length} réglées à la main en tout`);
} else if (a) {
  // nouveaux ajouts seulement : les raretés restent celles de l'album entier
  const old = b === '--depuis' ? new Set(pools.assemble(JSON.parse(fs.readFileSync(c, 'utf8'))).chars.map(x => x.id)) : null;
  const list = old ? chars.filter(x => !old.has(x.id)) : chars;
  const used = new Set(list.map(x => x.album)), shown = albums.filter(x => used.has(x.id));
  const name = m => m.fr || m.title.english || m.title.romaji;
  const index = new Map(shown.map((x, i) => [x.id, i]));
  const data = {
    tiers: G.TIERS.map(t => t.name),
    deck: JEUX ? 'jeux' : 'anime',
    part: !!old,
    albums: shown.map(x => [x.name || name(x), x.title.romaji || '', x.title.english || '']),
    // la série exacte n'est donnée que si elle diffère du nom de l'album
    chars: list.map(c => { const al = shown[index.get(c.album)], s = name(medias.get(c.series[0])); return [c.id, c.name, c.image, c.role, index.get(c.album), s === (al.name || name(al)) ? '' : s, c.tier]; }),
  };
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  fs.writeFileSync(a, fs.readFileSync(path.join(__dirname, 'raretes.html'), 'utf8').replace('/*DATA*/null', () => json));
  console.log(`${list.length} personnages, ${shown.length} albums -> ${a}`);
  if (old) for (const x of shown) console.log(`  ${x.name || name(x)} : ${list.filter(k => k.album === x.id).length} sur ${chars.filter(k => k.album === x.id).length}`);
} else console.log('Indique la page à créer, ou --appliquer <fichier.json>');
