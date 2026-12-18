/**
 * Small, deterministic host-side probe for the plugin's hot paths.
 *
 * This is not a browser frame-rate benchmark. It counts work the plugin
 * schedules (pixels shaded, media-query lookups, rAF callbacks, draws) so a
 * change to the scheduling code can be compared before and after on any CI
 * machine.
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderSizeFor } from '../src/shader.js';
import { createLatestFrameBatcher } from '../src/reasoning.js';
import { makeSectionHarness } from '../tests/harness.mjs';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const source = await readFile(join(root, 'client.js'), 'utf8');

console.log('GPU canvas budget (CSS px @ DPR, requested ceiling):');
for (const [label, w, h, dpr, ceiling] of [
  ['1080p @1.5', 1920, 1080, 1.5, 1.5],
  ['1440p @1.5', 2560, 1440, 1.5, 1.5],
  ['4K @1.5', 3840, 2160, 1.5, 1.5],
  ['4K low-power @1.0', 3840, 2160, 1, 1],
]) {
  const size = renderSizeFor(w, h, dpr, ceiling);
  console.log(`  ${label.padEnd(20)} ${size.width}x${size.height} = ${(size.width * size.height).toLocaleString('en-US')} px`);
}

let nextFrame = 0;
const frames = new Map();
const stats = { lookups: 0, draws: 0, callbacks: 0 };
const makeGl = () => ({
  VERTEX_SHADER: 1, FRAGMENT_SHADER: 2, COMPILE_STATUS: 3, LINK_STATUS: 4,
  ARRAY_BUFFER: 5, STATIC_DRAW: 6, FLOAT: 7, TRIANGLES: 8,
  createShader: () => ({}), shaderSource() {}, compileShader() {},
  getShaderParameter: () => true, deleteShader() {},
  createProgram: () => ({}), attachShader() {}, linkProgram() {}, useProgram() {},
  getProgramParameter: () => true, deleteProgram() {},
  createBuffer: () => ({}), bindBuffer() {}, bufferData() {},
  getAttribLocation: () => 0, enableVertexAttribArray() {}, vertexAttribPointer() {},
  getUniformLocation: () => ({}), uniform2f() {}, uniform1f() {},
  drawArrays() { stats.draws += 1; }, viewport() {}, isContextLost: () => false, deleteBuffer() {},
  getExtension: () => ({ loseContext() {} }),
});

const harness = makeSectionHarness(source, {
  css: '', name: '', enabled: false, suspended: false, motion: false,
  options: {}, backdrop: { enabled: true, kind: 'live', live: 'nebula' }, fontsMigrationV2: true,
}, {
  createNode: (tag) => (String(tag) === 'canvas' ? { getContext: () => makeGl(), width: 0, height: 0 } : undefined),
  window: {
    requestAnimationFrame(callback) {
      const id = ++nextFrame;
      frames.set(id, callback);
      return id;
    },
    cancelAnimationFrame(id) { frames.delete(id); },
    matchMedia() {
      stats.lookups += 1;
      return { matches: false, addEventListener() {}, removeEventListener() {} };
    },
  },
});

// Two simulated seconds on a 60 Hz display, without real waiting.
for (let tick = 0; tick < 120; tick += 1) {
  const next = frames.entries().next().value;
  if (next === undefined) break;
  frames.delete(next[0]);
  stats.callbacks += 1;
  next[1](tick * (1000 / 60));
}
console.log('GPU loop over 120 simulated 60 Hz frames:');
console.log(`  rAF callbacks=${stats.callbacks} draws=${stats.draws} matchMedia lookups=${stats.lookups}`);
harness.dispose();

const pendingDrag = new Map();
let nextDragFrame = 0;
const dragBatch = createLatestFrameBatcher(
  (callback) => { const id = ++nextDragFrame; pendingDrag.set(id, callback); return id; },
  (id) => pendingDrag.delete(id),
);
let dragSamples = 0;
let dragRenders = 0;
for (let frame = 0; frame < 120; frame += 1) {
  const start = Math.floor((frame * 1000) / 120);
  const end = Math.floor(((frame + 1) * 1000) / 120);
  for (let sample = start; sample < end; sample += 1) {
    dragSamples += 1;
    dragBatch.push(sample, () => { dragRenders += 1; });
  }
  const next = pendingDrag.entries().next().value;
  if (next !== undefined) {
    pendingDrag.delete(next[0]);
    next[1]();
  }
}
console.log('Reasoning drag: 1000 pointer samples across 120 simulated frames:');
console.log(`  samples=${dragSamples} preview updates=${dragRenders} pending=${pendingDrag.size}`);
