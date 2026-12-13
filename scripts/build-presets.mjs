/**
 * One-shot generator: rebuild `src/presets.json` from the frozen tweakcn
 * preset fixture, in the exact CSS export shape a user would paste.
 *
 * Run once after changing CURATED; the result is committed, so the shipped
 * plugin needs no build step and no fixture at runtime.
 */
import { readFileSync, writeFileSync } from 'node:fs';

const FIXTURE = new URL('../tests/fixtures/tweakcn-presets.json', import.meta.url);
const OUT = new URL('../src/presets.json', import.meta.url);

/** id -> display label. Curated favourites appear first; all remaining presets from the fixture follow. */
const CURATED = [
  ['claude', 'Claude'],
  ['amethyst-haze', 'Amethyst Haze'],
  ['t3-chat', 'T3 Chat'],
  ['catppuccin', 'Catppuccin'],
  ['notebook', 'Notebook'],
  ['nature', 'Nature'],
  ['ocean-breeze', 'Ocean Breeze'],
  ['midnight-bloom', 'Midnight Bloom'],
  ['solar-dusk', 'Solar Dusk'],
  ['cyberpunk', 'Cyberpunk'],
  ['starry-night', 'Starry Night'],
  ['neo-brutalism', 'Neo Brutalism'],
  ['mono', 'Mono'],
  ['candyland', 'Candyland'],
];

const { presets } = JSON.parse(readFileSync(FIXTURE, 'utf8'));
const byId = new Map(presets.map(p => [p.id, p]));
const titleCase = (id) => id.split('-').map(w => (w ? w[0].toUpperCase() + w.slice(1) : w)).join(' ');
const ALL_ENTRIES = [
  ...CURATED,
  ...presets
    .filter(p => !CURATED.some(([id]) => id === p.id))
    .map(p => [p.id, titleCase(p.id)]),
];

/** Render one preset as tweakcn's full v4 CSS export. */
function toCss(p, label) {
  const decl = (o) => Object.entries(o).map(([k, v]) => `  --${k}: ${v};`).join('\n');
  const alias = (o) => Object.keys(o)
    .filter(k => !/^shadow|^spacing$|^tracking-normal$|^radius$|^font-/.test(k))
    .map(k => `  --color-${k}: var(--${k});`).join('\n');
  return `/* ${label} — copied from https://tweakcn.com (Tailwind v4 / oklch export shape). */
/* Only CSS custom-property declarations matter; selectors are shown for realism. */

@import "tailwindcss";

@custom-variant dark (&:is(.dark *));

:root {
${decl(p.light)}
}

.dark {
${decl(p.dark)}
}

@theme inline {
${alias(p.light)}
  --radius-sm: calc(var(--radius) - 4px);
  --radius-md: calc(var(--radius) - 2px);
  --radius-lg: var(--radius);
  --radius-xl: calc(var(--radius) + 4px);
}

@layer base {
  * {
    @apply border-border outline-ring/50;
  }
  body {
    @apply bg-background text-foreground;
  }
}
`;
}

const out = [];
for (const [id, label] of ALL_ENTRIES) {
  const preset = byId.get(id);
  if (preset === undefined) throw new Error(`fixture has no preset "${id}"`);
  out.push({ id, label, css: toCss(preset, label) });
}

writeFileSync(OUT, `${JSON.stringify(out, null, 2)}\n`, 'utf8');
console.log(`presets.json written: ${out.length} presets`);
for (const entry of out) console.log(`  ${entry.id.padEnd(18)} ${entry.label.padEnd(18)} ${entry.css.length} chars`);
