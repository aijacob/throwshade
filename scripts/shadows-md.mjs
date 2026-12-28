// Writes SHADOWS.md, a readable list of every shadow in src/known.js.
import { readFileSync, writeFileSync } from 'node:fs';
import { KNOWN } from '../src/known.js';

const source = readFileSync(new URL('../src/known.js', import.meta.url), 'utf8').split('\n')[1].slice(3);
const from = Object.fromEntries(source.split(/\), /).map((s) => /^(.*?) \((.*?)\)?$/.exec(s).slice(1)));
const systems = [...new Set(KNOWN.map((k) => k[0]))];
const id = (s) => s.toLowerCase().replace(/ /g, '-');
const out = [`# Box-shadow values of ${systems.length} design systems

The exact CSS \`box-shadow\` behind every outer shadow in ${systems.slice(0, -1).join(', ')} and ${systems.at(-1)}. ${KNOWN.length} shadows, read from the published npm packages and not typed by hand.

[throwshade](README.md) uses this list to name the shadow it finds in a screenshot.

${systems.map((s) => `[${s}](#${id(s)})`).join(' | ')}
`];
for (const s of systems) {
  const rows = KNOWN.filter((k) => k[0] === s).map(([, n, css]) => `| ${n} | \`${css}\` |`);
  out.push(`## ${s}\n\nFrom \`${from[s]}\`.\n\n| Name | box-shadow |\n| --- | --- |\n${rows.join('\n')}\n`);
}
out.push(`## Notes

- Inset layers are left out, because throwshade reads outer shadows only.
- \`rem\` values are written in pixels at the default 16px, and colours as \`rgba()\`.
- Light theme values. Mantine, Open Props and others change some shadows in dark mode.
- To rebuild the list from newer packages, run \`node scripts/known.mjs <folder>\` and then \`node scripts/shadows-md.mjs\`.
`);
writeFileSync(new URL('../SHADOWS.md', import.meta.url), out.join('\n'));
