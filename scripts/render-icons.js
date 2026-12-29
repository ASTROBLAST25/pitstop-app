/**
 * Trasforma i disegni dell'icona (assets/icon-source/*.svg) nelle immagini PNG usate dall'app.
 * Usa Microsoft Edge in modalità "senza finestra", già presente in Windows: niente da scaricare.
 *
 *   node scripts/render-icons.js
 *
 * Da rilanciare solo se si cambiano i disegni. Poi serve una nuova build (prebuild --clean).
 */
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const SOURCE = path.join(ROOT, 'assets', 'icon-source');
const OUT = path.join(ROOT, 'assets', 'images');

const EDGE_CANDIDATES = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];

const TARGETS = [
  { svg: 'pitstop-full.svg', png: 'icon.png', size: 1024 },
  { svg: 'pitstop-full.svg', png: 'favicon.png', size: 48 },
  { svg: 'pitstop-foreground.svg', png: 'android-icon-foreground.png', size: 1024 },
  { svg: 'pitstop-monochrome.svg', png: 'android-icon-monochrome.png', size: 1024 },
  { svg: 'pitstop-splash.svg', png: 'splash-icon.png', size: 1024 },
  { svg: 'pitstop-notification.svg', png: 'notification-icon.png', size: 96 },
];

function pngSize(file) {
  const b = fs.readFileSync(file);
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
}

const edge = EDGE_CANDIDATES.find((p) => fs.existsSync(p));
if (!edge) throw new Error('Microsoft Edge non trovato');

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'icone-'));
for (const t of TARGETS) {
  const svg = fs.readFileSync(path.join(SOURCE, t.svg), 'utf8').replace('<svg ', `<svg width="${t.size}" height="${t.size}" `);
  const html = path.join(work, `${t.png}.html`);
  fs.writeFileSync(
    html,
    `<!DOCTYPE html><html><head><style>html,body{margin:0;padding:0;background:transparent;overflow:hidden}svg{display:block}</style></head><body>${svg}</body></html>`,
  );
  const out = path.join(OUT, t.png);
  execFileSync(
    edge,
    [
      '--headless=new',
      '--disable-gpu',
      '--hide-scrollbars',
      '--force-device-scale-factor=1',
      '--default-background-color=00000000',
      `--user-data-dir=${path.join(work, 'profilo')}`,
      `--window-size=${t.size},${t.size}`,
      `--screenshot=${out}`,
      `file:///${html.replace(/\\/g, '/')}`,
    ],
    { stdio: 'ignore' },
  );
  const { width, height } = pngSize(out);
  if (width !== t.size || height !== t.size) throw new Error(`${t.png}: ${width}x${height} invece di ${t.size}x${t.size}`);
  console.log(`${t.png}: ${width}x${height}`);
}
fs.rmSync(work, { recursive: true, force: true });
