/**
 * Compatibility guardrails for the verified DSH 0.3.0-rc.4 surface.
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

test('manifest targets verified rc.4 and drops the internal primitives inject', () => {
  assert.equal(pkg.version, '2.3.1');
  assert.equal(pkg.engines.dsh, '^0.3.0-rc.4',
    'only the 0.3 candidate line re-verified against the live rc.4 API is claimed');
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
