// Memeriksa hasil `npm run build`: satu bundel dimuat, tidak ada sisa skrip lepas, dan semua fungsi yang dipanggil dari
// atribut HTML (onclick="...", oninput="...") masih ada sebagai fungsi global setelah berkas digabung & dikecilkan.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';

const errors = [];
const html = readFileSync('dist/index.html', 'utf8');
const js = html.match(/src="(js\/app\.[0-9a-f]+\.js)"/)?.[1];
const css = html.match(/href="(css\/app\.[0-9a-f]+\.css)"/)?.[1];
for (const f of [js, css]) if (!f || !existsSync(`dist/${f}`) || !existsSync(`dist/${f}.gz`)) errors.push(`berkas bundel tidak ada: ${f}`);
if (!html.includes('__CATU_RUNTIME_CONFIG__')) errors.push('tempat konfigurasi runtime hilang');
if (/agentation/i.test(html)) errors.push('alat AGENTATION ikut di build produksi');
for (const f of ['dist/.well-known/assetlinks.json', 'dist/build-version.txt', 'dist/favicon.ico']) if (!existsSync(f)) errors.push(`hilang: ${f}`);

const bundle = js ? readFileSync(`dist/${js}`, 'utf8') : '';
const walk = (d) => readdirSync(d).flatMap((f) => (statSync(`${d}/${f}`).isDirectory() ? walk(`${d}/${f}`) : [`${d}/${f}`]));
const called = new Set();
for (const f of walk('js').filter((x) => x.endsWith('.js') && !x.includes('agentation'))) {
  for (const [, code] of readFileSync(f, 'utf8').matchAll(/\bon(?:click|change|input|submit|keydown|keyup|blur|focus)="([^"]*)"/g)) {
    for (const [, name] of code.matchAll(/(?<![.\w$])([A-Za-z_$][\w$]*)\s*\(/g)) called.add(name);
  }
}
const builtin = new Set(['if', 'for', 'parseInt', 'Number', 'String', 'Boolean', 'encodeURIComponent', 'setTimeout', 'escapeHtml', 'alert', 'confirm', 'fn', 'toggleAgentationMode']); // fn: contoh di komentar; toggleAgentationMode: hanya non-produksi
const missing = [...called].filter((n) => !builtin.has(n) && !new RegExp(`function ${n.replace(/\$/g, '\\$')}\\(|window\\.${n.replace(/\$/g, '\\$')}=|[,; ]${n.replace(/\$/g, '\\$')}=`).test(bundle));
if (missing.length) errors.push(`fungsi global hilang dari bundel: ${missing.join(', ')}`);

if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
console.log(`OK: ${called.size} fungsi dari atribut HTML tersedia di ${js}`);
