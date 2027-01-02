/**
 * Compatibility guardrails for the verified DSH 0.4.0-rc.2 surface.
 * Behavioural tests for the model-menu migration live in perf.test.mjs.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = path => readFile(join(root, path), 'utf8');
const pkg = JSON.parse(await read('package.json'));
const client = await read('client.js');

test('manifest targets verified 0.4.0-rc.2 and drops the internal primitives inject', () => {
  assert.equal(pkg.version, '2.6.0');
  assert.equal(pkg.engines.dsh, '^0.4.0-rc.2',
    'only the 0.4 candidate line re-verified against the live 0.4.0-rc.2 API is claimed');
  assert.ok(pkg.dsh.bundle.patch === './cordis.patch.yml');
  assert.equal(pkg.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-primitives'), false);
  assert.ok(pkg.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-model-selection'));
  assert.ok(pkg.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-settings'));
  assert.ok(pkg.files.includes('client.js') && pkg.files.includes('index.js'));
});

test('browser bundle never loads replaceable UI primitives and owns its dialog', () => {
  assert.doesNotMatch(client, /require\(\s*['"]@deepseek-ai\/dsh-client-ui-primitives/);
  assert.doesNotMatch(client, /require\(\s*['"]@deepseek-ai\/dsh-client-ui-model-selection/);
  assert.match(client, /className: 'cctModalBackdrop'/);
  assert.match(client, /role: 'dialog', 'aria-modal': 'true'/);
  assert.match(client, /addEventListener\('keydown', onKeyDown, true\)/);
});

test('bundle keeps the flagship slider inline and suppresses only the duplicate native Effort row', () => {
  assert.match(client, /name: 'conversation\.input\.model\.options'/);
  assert.doesNotMatch(client, /name: 'conversation\.input\.model\.pane'/);
  assert.doesNotMatch(client, /'data-model-menu-pane'/);
  assert.match(client, /hideDuplicateNativeEffort\(rootRef\.current\)/);
  assert.match(client, /data-cct-native-effort-hidden/);
  assert.match(client, /className: 'cctEffortHeader', disabled: locked/);
  assert.doesNotMatch(client, /subagentAddress\s*\(/, 'the private subagentAddress helper is no longer called');
});

test('the settings page carries the complete Atelier shell and its localized copy', async () => {
  assert.match(client, /className: 'cctRoot cctAtelier'/);
  assert.match(client, /className: 'cctHero'/);
  assert.match(client, /className: 'cctWorkspace'/);
  assert.match(client, /className: 'cctRail'/);
  assert.match(client, /className: 'cctNav'/);
  for (const id of ['cct-overview', 'cct-themes', 'cct-canvas', 'cct-motion', 'cct-precision']) {
    assert.ok(client.includes(`'${id}'`), `missing studio chapter ${id}`);
  }
  for (const cls of ['cctGroupHead', 'cctQuickGrid', 'cctMasterIcon', 'cctCallout', 'cctMotionCard', 'cctCheckGrid']) {
    assert.ok(client.includes(cls), `missing Atelier class ${cls}`);
  }
  assert.match(client, /ATELIER — a cohesive, editorial appearance studio/);
  assert.match(client, /container-type: inline-size/);
  assert.match(client, /container-name: cct-studio/);
  assert.match(client, /@container cct-studio \(max-width: 760px\)/);
  assert.match(client, /@container cct-studio \(max-width: 440px\)/);
  assert.match(client, /grid-template-areas: 'label select value' 'range range range'/);
  assert.match(client, /prefers-reduced-motion: reduce/);
  assert.match(client, /\.cctHeroOrbA/);
  assert.match(client, /\.cctAtelier input\[type='range'\]::-webkit-slider-thumb/);
  // Dictionary key parity: every new studio string exists in both languages.
  const vm = await import('node:vm');
  const sandbox = {};
  vm.runInNewContext(`${await read('src/dictionaries.js')}\nthis.__d = DICTIONARIES;`, sandbox);
  const zh = Object.keys(sandbox.__d.zh).sort();
  const en = Object.keys(sandbox.__d.en).sort();
  assert.deepEqual(en, zh, 'zh/en dictionaries have identical key sets');
  for (const key of ['hero.eyebrow', 'hero.title', 'hero.subtitle', 'hero.live', 'hero.paused', 'hero.empty', 'hero.tokens',
    'nav.overview', 'nav.themes', 'nav.canvas', 'nav.motion', 'nav.precision',
    'group.overview.title', 'group.themes.title', 'group.canvas.title', 'group.motion.title', 'group.precision.title']) {
    assert.ok(zh.includes(key), `missing Atelier locale key ${key}`);
  }
});
