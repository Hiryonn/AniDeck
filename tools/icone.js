// Refait build/icon.png, build/icon.ico et assets/icon.png depuis build/icon.svg.
//   electron tools/icone.js        (aucune fenêtre visible)
const { app, BrowserWindow, nativeImage } = require('electron');
const fs = require('fs'), path = require('path');
const R = path.join(__dirname, '..');
const SIZES = [16, 24, 32, 48, 64, 128, 256];

// Image d'icône au format BMP 32 bits : en-tête, pixels de bas en haut, masque vide
function bmp(png, n) {
  const px = nativeImage.createFromBuffer(png).toBitmap(); // BGRA prémultiplié
  for (let i = 0; i < px.length; i += 4) {
    const a = px[i + 3];
    if (a && a < 255) for (let k = 0; k < 3; k++) px[i + k] = Math.min(255, Math.round((px[i + k] * 255) / a));
  }
  const h = Buffer.alloc(40);
  h.writeUInt32LE(40, 0);
  h.writeInt32LE(n, 4);
  h.writeInt32LE(n * 2, 8);
  h.writeUInt16LE(1, 12);
  h.writeUInt16LE(32, 14);
  const rows = [];
  for (let y = n - 1; y >= 0; y--) rows.push(px.subarray(y * n * 4, (y + 1) * n * 4));
  return Buffer.concat([h, ...rows, Buffer.alloc(Math.ceil(n / 32) * 4 * n)]);
}

app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const svg = fs.readFileSync(path.join(R, 'build', 'icon.svg'), 'utf8');
  const win = new BrowserWindow({ show: false, webPreferences: { offscreen: true } });
  await win.loadURL('data:text/html,<meta charset=utf-8>');
  const draw = async (n) => {
    const url = await win.webContents.executeJavaScript(`new Promise((ok, ko) => {
      const i = new Image();
      i.onload = () => { const c = document.createElement('canvas'); c.width = c.height = ${n}; c.getContext('2d').drawImage(i, 0, 0, ${n}, ${n}); ok(c.toDataURL('image/png')); };
      i.onerror = () => ko(new Error('SVG illisible'));
      i.src = 'data:image/svg+xml;base64,${Buffer.from(svg.replace('<svg ', '<svg width="' + n + '" height="' + n + '" ')).toString('base64')}';
    })`);
    return Buffer.from(url.split(',')[1], 'base64');
  };
  const big = await draw(512);
  fs.writeFileSync(path.join(R, 'build', 'icon.png'), big);
  fs.writeFileSync(path.join(R, 'assets', 'icon.png'), await draw(256));
  // .ico : images BMP, lues par tous les outils Windows, et PNG pour la plus grande
  const imgs = [];
  for (const n of SIZES) imgs.push(n < 256 ? bmp(await draw(n), n) : await draw(n));
  const head = Buffer.alloc(6 + 16 * imgs.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(imgs.length, 4);
  let at = head.length;
  imgs.forEach((b, k) => {
    const o = 6 + 16 * k;
    head[o] = head[o + 1] = SIZES[k] % 256; // 0 = 256
    head.writeUInt16LE(1, o + 4);
    head.writeUInt16LE(32, o + 6);
    head.writeUInt32LE(b.length, o + 8);
    head.writeUInt32LE(at, o + 12);
    at += b.length;
  });
  fs.writeFileSync(path.join(R, 'build', 'icon.ico'), Buffer.concat([head, ...imgs]));
  console.log('icônes refaites');
  app.exit(0);
}).catch((e) => { console.error(e); app.exit(1); });