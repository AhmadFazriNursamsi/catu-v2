// Membangun web admin untuk produksi ke dist/: 40+ skrip digabung menjadi satu berkas terkompresi bernama unik (hash isi),
// sehingga browser cukup mengunduhnya sekali dan menyimpannya sampai ada versi baru. Pengembangan lokal tetap `npm run dev`.
// Skrip digabung apa adanya sebagai skrip klasik (bukan modul): fungsi global tetap dapat dipanggil dari onclick="...".
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { transformSync } from 'esbuild';

const production = (process.env.NODE_ENV || 'production') === 'production';
const OUT = 'dist';
const read = (f) => readFileSync(f, 'utf8');
const stripQuery = (u) => u.split('?')[0];

rmSync(OUT, { recursive: true, force: true });
mkdirSync(`${OUT}/js`, { recursive: true });
mkdirSync(`${OUT}/css`, { recursive: true });

let html = read('index.html');
if (production) html = html.replace(/[ \t]*<!-- AGENTATION_START -->[\s\S]*?<!-- AGENTATION_END -->\n?/g, '');

const scriptRe = /[ \t]*<script src="(js\/[^"]+)"><\/script>\n/g;
const scripts = [...html.matchAll(scriptRe)].map((m) => stripQuery(m[1])).filter((f) => f !== 'js/runtime-config.js');
const styleRe = /[ \t]*<link rel="stylesheet" href="(css\/[^"]+)" \/>\n/g;
const styles = [...html.matchAll(styleRe)].map((m) => stripQuery(m[1]));
if (scripts.length < 20 || styles.length !== 2) throw new Error(`index.html tidak terbaca: ${scripts.length} skrip, ${styles.length} css`);

function emit(dir, ext, code) {
  const name = `${dir}/app.${createHash('sha256').update(code).digest('hex').slice(0, 12)}.${ext}`;
  writeFileSync(`${OUT}/${name}`, code);
  writeFileSync(`${OUT}/${name}.gz`, gzipSync(code, { level: 9 }));
  return name;
}

const js = transformSync(scripts.map((f) => `${read(f)}\n;\n`).join(''), { loader: 'js', minify: true, target: 'es2020', charset: 'utf8', legalComments: 'none' }).code;
const cssSource = styles
  .map((f) => (production ? read(f).replace(/\/\*\s*AGENTATION_CSS_START[\s\S]*?AGENTATION_CSS_END\s*\*\//g, '') : read(f)))
  .join('\n');
const css = transformSync(cssSource, { loader: 'css', minify: true, charset: 'utf8', legalComments: 'none' }).code;

const jsName = emit('js', 'js', js);
const cssName = emit('css', 'css', css);

let runtimeDone = false;
html = html.replace(scriptRe, (_, src) => {
  if (stripQuery(src) !== 'js/runtime-config.js') return '';
  runtimeDone = true;
  // Diisi saat container mulai (docker/40-catu-web.sh).
  return '  <script>window.CATU_RUNTIME_CONFIG = __CATU_RUNTIME_CONFIG__;</script>\n';
});
if (!runtimeDone) throw new Error('js/runtime-config.js tidak ada di index.html');
let cssDone = false;
html = html.replace(styleRe, () => {
  if (cssDone) return '';
  cssDone = true;
  return `  <link rel="stylesheet" href="${cssName}" />\n`;
});
html = html.replace('</head>', `  <script defer src="${jsName}"></script>\n</head>`);
writeFileSync(`${OUT}/index.html`, html);

cpSync('assets', `${OUT}/assets`, { recursive: true });
cpSync('.well-known', `${OUT}/.well-known`, { recursive: true });
cpSync('favicon.ico', `${OUT}/favicon.ico`);
writeFileSync(`${OUT}/build-version.txt`, `${new Date().toISOString().replace(/\D/g, '').slice(0, 14)}\n`);

const kb = (s) => `${Math.round(Buffer.byteLength(s) / 1024)} KB (gzip ${Math.round(gzipSync(s).length / 1024)} KB)`;
console.log(`${scripts.length} skrip -> ${jsName} ${kb(js)}; ${styles.length} css -> ${cssName} ${kb(css)}`);
