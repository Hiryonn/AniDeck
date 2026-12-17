// lanceur.js — AniDeck ouvert sans passer par Ednid Factory (raccourci du menu Démarrer,
// double-clic sur AniDeck.exe…) : le launcher ne donne le compte qu'aux logiciels qu'il lance
// lui-même (variable EDNID_LAUNCHER_KEY). Sans elle, AniDeck n'était connecté à aucun compte.
// On demande donc au launcher de relancer AniDeck (« Ednid Factory.exe --lancer=anideck »,
// la même commande que les raccourcis bureau) et cette copie-ci se ferme aussitôt.
// Si le launcher n'est pas installé, AniDeck s'ouvre normalement, hors ligne.
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync, spawn } = require('child_process');

// Le launcher s'enregistre pour les liens ednid-factory:// : la commande associée donne
// le chemin de « Ednid Factory.exe », même s'il a été installé ailleurs que par défaut.
function exeFromCommand(cmd) {
  const m = /^\s*"([^"]+)"/.exec(cmd || '') || /^\s*(\S+\.exe)/i.exec(cmd || '');
  return m ? m[1] : null;
}

function findLauncher() {
  for (const proto of ['ednid-factory', 'ednidfactory']) {
    try {
      const out = execFileSync('reg', ['query', `HKCU\\Software\\Classes\\${proto}\\shell\\open\\command`, '/ve'], {
        encoding: 'utf8', windowsHide: true, timeout: 3000, stdio: ['ignore', 'pipe', 'ignore'],
      });
      const line = out.split(/\r?\n/).find((l) => /REG_(EXPAND_)?SZ/.test(l));
      const exe = line && exeFromCommand(line.replace(/^.*?REG_(EXPAND_)?SZ\s+/, ''));
      if (exe && /ednid factory\.exe$/i.test(path.basename(exe)) && fs.existsSync(exe)) return exe;
    } catch { /* clé absente : launcher jamais installé */ }
  }
  const local = process.env.LOCALAPPDATA;
  const def = local && path.join(local, 'Programs', 'ednid-factory', 'Ednid Factory.exe');
  return def && fs.existsSync(def) ? def : null;
}

// true : le launcher va relancer AniDeck, cette copie doit se fermer sans rien ouvrir.
function relancerParLeLauncher({ app, id }) {
  if (process.platform !== 'win32' || !app.isPackaged) return false; // « npm start » : on ne touche à rien
  // Déjà lancé par le launcher (avec ou sans compte) : jamais de boucle
  if (process.env.EDNID_LAUNCHER_KEY || process.env.EDNID_GAME_ID || process.env.EDNID_THEME) return false;
  if (process.argv.includes('--sans-launcher')) return false;
  const exe = findLauncher();
  if (!exe) return false;
  try {
    const child = spawn(exe, [`--lancer=${id}`], { detached: true, stdio: 'ignore', windowsHide: false });
    child.on('error', () => {});
    child.unref();
    return true;
  } catch {
    return false;
  }
}

module.exports = { relancerParLeLauncher, exeFromCommand };
