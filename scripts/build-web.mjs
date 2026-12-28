// Packs the web page into one file that works offline: docs/index.html
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const at = (p) => fileURLToPath(new URL('../' + p, import.meta.url));
const text = (p) => readFileSync(at(p), 'utf8');
const b64 = (p) => readFileSync(at(p)).toString('base64');
const bundle = async (entry) => {
  const r = await build({ entryPoints: [at(entry)], bundle: true, minify: true, format: 'iife', target: 'es2022', write: false });
  return r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script').trim();
};

const faq = JSON.parse(text('web/faq.json'));
const bench = JSON.parse(text('bench/results.json'));
const escape = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const code = (s) => escape(s).replace(/`([^`]+)`/g, '<code>$1</code>');
const { version } = JSON.parse(text('package.json'));

const jsonld = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'SoftwareApplication', name: 'throwshade', softwareVersion: version, applicationCategory: 'DeveloperApplication', operatingSystem: 'Any',
      url: 'https://aijacob.github.io/throwshade/', description: 'Gets the CSS box-shadow and border-radius out of a screenshot by measuring its pixels.',
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }, license: 'https://www.apache.org/licenses/LICENSE-2.0',
      author: { '@type': 'Person', name: 'Athul Iyju Jacob', url: 'https://athuliyjujacob.com' },
    },
    { '@type': 'FAQPage', mainEntity: faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a.replace(/`/g, '') } })) },
  ],
};
const rows = bench.rows.map((r) => `<tr><td>${escape(r.label)}</td><td>${r.cases}</td><td>${r.same}</td></tr>`).join('');
const fill = {
  JSONLD: JSON.stringify(jsonld).replace(/</g, '\\u003c'),
  FONT: b64('web/gabarito.woff2'),
  SAMPLE: 'data:image/png;base64,' + b64('examples/demo.png'),
  BENCHINTRO: code(bench.intro),
  BENCHTABLE: `<table><thead><tr><th>Chrome screenshots of</th><th>Tests</th><th>Looks the same</th></tr></thead><tbody>${rows}</tbody></table>`,
  FAQ: faq.map((f) => `<div><h3>${escape(f.q)}</h3><p>${code(f.a)}</p></div>`).join('\n'),
  WORKER: await bundle('web/worker.js'),
  APP: await bundle('web/app.js'),
};
const html = text('web/index.html').replace(/\{\{([A-Z]+)\}\}/g, (_, k) => fill[k]);
mkdirSync(at('docs'), { recursive: true });
writeFileSync(at('docs/index.html'), html);
writeFileSync(at('docs/.nojekyll'), '');
if (existsSync(at('assets/social.png'))) copyFileSync(at('assets/social.png'), at('docs/social.png'));
console.log(`docs/index.html ${(html.length / 1024).toFixed(0)} KB`);
