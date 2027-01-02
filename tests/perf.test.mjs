/**
 * Performance contracts for the hot paths introduced/expanded in 2.x:
 * bounded GPU fill, a single wallpaper engine animating at a time, and
 * frame-coalesced reasoning-slider dragging.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { renderSizeFor, MAX_SHADER_PIXELS } from '../src/shader.js';
import {
  buildBackdropCss, normalizeBackdrop, SHADER_ACTIVE_ATTR, BACKDROP_LAYER_ID,
} from '../src/backdrop.js';
import {
  createLatestFrameBatcher, REASONING_CSS, hideDuplicateNativeEffort, effortGrip, effortGlide,
} from '../src/reasoning.js';
import { makeSectionHarness } from './harness.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = await readFile(join(root, 'client.js'), 'utf8');

test('GPU canvases obey the absolute pixel budget without distorting aspect ratio', () => {
  assert.equal(MAX_SHADER_PIXELS, 4_000_000);
  for (const [w, h, dpr, maxDpr] of [
    [1920, 1080, 1.5, 1.5], [2560, 1440, 1.5, 1.5], [3840, 2160, 1.5, 1.5],
    [3840, 2160, 1, 1], [3840, 2160, 2, 1.5], [1000, 500, 2, 3],
  ]) {
    const size = renderSizeFor(w, h, dpr, maxDpr);
    assert.ok(Number.isInteger(size.width) && Number.isInteger(size.height));
    assert.ok(size.width >= 1 && size.height >= 1);
    assert.ok(size.width * size.height <= MAX_SHADER_PIXELS, `${w}x${h}@${dpr}: ${size.width}x${size.height}`);
    assert.ok(Math.abs(size.width / size.height - w / h) < 0.002, 'aspect ratio preserved');
  }
  assert.deepEqual(renderSizeFor(1920, 1080, 1.5, 1.5), { width: 2666, height: 1500 });
  assert.deepEqual(renderSizeFor(2560, 1440, 1.5, 1.5), { width: 2666, height: 1500 });
  assert.deepEqual(renderSizeFor(3840, 2160, 1.5, 1.5), { width: 2666, height: 1500 });
  // Inputs already under the budget are untouched (no surprise upscaling).
  assert.deepEqual(renderSizeFor(1000, 500, 2, 3), { width: 2000, height: 1000 });
});

test('the live CSS backing stack pauses while an opaque GPU canvas covers it', () => {
  const { backdrop } = normalizeBackdrop({ enabled: true, kind: 'live', live: 'nebula' });
  const css = buildBackdropCss(backdrop, null);
  assert.match(css, new RegExp(
    `#${BACKDROP_LAYER_ID}\\[${SHADER_ACTIVE_ATTR}="true"\\] > #${BACKDROP_LAYER_ID}-live > \\.dsh-live-layer`,
  ));
  assert.match(css, /animation-play-state:\s*paused\s*!important/);
  assert.match(css, /will-change:\s*auto/);
  // The rule only keys off the active marker, so the fallback still animates
  // normally when no healthy GPU renderer is present.
  assert.match(css, /animation:\s*dsh-live-/);
});

test('top-level reasoning motion is paused at rest and resumes on interaction', () => {
  const start = REASONING_CSS.indexOf('@media (prefers-reduced-motion: no-preference)');
  assert.ok(start > 0);
  const block = REASONING_CSS.slice(start);
  assert.equal((block.match(/animation-play-state:\s*paused/g) ?? []).length, 4,
    'prism aura, value dot, sweep and sparks all start paused');
  assert.equal((block.match(/:is\(:hover, :focus-within, \[data-dragging="true"\]\)/g) ?? []).length, 4,
    'all four animation groups resume on hover, focus or drag');
  assert.match(block, /animation-play-state:\s*running/);
  assert.match(block, /@keyframes cctEffortPrismSpin/);
  assert.match(block, /@keyframes cctEffortStarDrift/);
  // The user's reduced-motion preference still wins: no animation declarations
  // exist outside the no-preference media block for these controls.
  assert.equal((REASONING_CSS.match(/animation-play-state:/g) ?? []).length, 5);
});

test('latest-wins frame batching collapses a burst and can be cancelled', () => {
  let nextId = 0;
  const queued = new Map();
  const batch = createLatestFrameBatcher(
    (cb) => { const id = ++nextId; queued.set(id, cb); return id; },
    (id) => { queued.delete(id); },
  );
  const seen = [];
  for (let x = 0; x < 1000; x += 1) batch.push(x, value => seen.push(value));
  assert.equal(queued.size, 1, '1000 samples schedule one frame');
  assert.deepEqual(seen, []);
  const [[id, run]] = queued;
  queued.delete(id);
  run();
  assert.deepEqual(seen, [999], 'only the newest sample is rendered');
  batch.push(1000, value => seen.push(value));
  assert.equal(queued.size, 1);
  batch.cancel();
  assert.equal(queued.size, 0, 'pending frame is cancelled');
  assert.deepEqual(seen, [999]);
  // No scheduler (minimal environments): behaviour degrades to synchronous.
  const immediate = [];
  createLatestFrameBatcher(null, null).push(7, value => immediate.push(value));
  assert.deepEqual(immediate, [7]);
});

/** Tiny stateful hooks runtime, enough to mount the real reasoning component. */
function makeMiniReact(renders) {
  const instances = new Map();
  const dirty = new Set();
  let current = null;
  let cursor = 0;
  let rootElement = null;
  let rootTree = null;

  const React = {
    createElement(type, props, ...children) {
      const normalized = children.flat(Infinity).filter(child => child !== null && child !== undefined && child !== false);
      return { type, props: { ...(props ?? {}), children: normalized.length <= 1 ? normalized[0] : normalized } };
    },
    useState(initial) {
      const inst = current;
      const index = cursor++;
      if (!(index in inst.hooks)) {
        inst.hooks[index] = { value: typeof initial === 'function' ? initial() : initial };
      }
      const hook = inst.hooks[index];
      return [hook.value, (next) => {
        const value = typeof next === 'function' ? next(hook.value) : next;
        if (!Object.is(value, hook.value)) {
          hook.value = value;
          dirty.add(inst);
        }
      }];
    },
    useRef(initial) {
      const inst = current;
      const index = cursor++;
      if (!(index in inst.hooks)) inst.hooks[index] = { current: initial };
      return inst.hooks[index];
    },
    useEffect(effect, deps) {
      const inst = current;
      const index = cursor++;
      const previous = inst.effects[index];
      if (previous === undefined || deps === undefined || deps.some((dep, i) => !Object.is(dep, previous.deps[i]))) {
        inst.pending.push({ index, effect, deps });
      }
    },
    useSyncExternalStore(_subscribe, getSnapshot) { return getSnapshot(); },
    useMemo(factory) { return factory(); },
    useCallback(fn) { return fn; },
  };

  function renderNode(node, path) {
    if (Array.isArray(node)) return node.map((child, index) => renderNode(child, `${path}.${index}`));
    if (node === null || typeof node !== 'object') return node;
    if (typeof node.type === 'function') {
      let inst = instances.get(path);
      if (inst === undefined) {
        inst = { hooks: [], effects: [], pending: [], rendered: null };
        instances.set(path, inst);
      }
      dirty.delete(inst);
      const name = node.type.name;
      renders[name] = (renders[name] ?? 0) + 1;
      const previous = current;
      current = inst;
      cursor = 0;
      const output = node.type(node.props);
      current = previous;
      const rendered = renderNode(output, `${path}/r`);
      for (const item of inst.pending.splice(0)) {
        inst.effects[item.index]?.cleanup?.();
        const cleanup = item.effect();
        inst.effects[item.index] = { deps: item.deps, cleanup: typeof cleanup === 'function' ? cleanup : null };
      }
      inst.rendered = rendered;
      return rendered;
    }
    if (node.props?.children !== undefined) {
      const children = node.props.children;
      return {
        ...node,
        props: {
          ...node.props,
          children: Array.isArray(children)
            ? children.map((child, index) => renderNode(child, `${path}.${index}`))
            : renderNode(children, `${path}.0`),
        },
      };
    }
    return node;
  }

  return {
    React,
    mount(component, props) {
      rootElement = React.createElement(component, props);
      rootTree = renderNode(rootElement, 'root');
      return rootTree;
    },
    flush() {
      if (dirty.size > 0) rootTree = renderNode(rootElement, 'root');
      return rootTree;
    },
    unmount() {
      for (const inst of instances.values()) {
        for (const entry of inst.effects) entry?.cleanup?.();
      }
      instances.clear();
      dirty.clear();
    },
  };
}

function findElement(node, predicate) {
  if (node === null || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findElement(child, predicate);
      if (found !== null) return found;
    }
    return null;
  }
  if (predicate(node)) return node;
  return findElement(node.props?.children, predicate);
}

function mountReasoningHarness() {
  const raf = makeControllableRaf();
  const renders = {};
  const runtime = makeMiniReact(renders);
  let capturedOption = null;
  const registeredPanes = [];
  const injectedServices = [];
  const levels = ['low', 'medium', 'high', 'max'].map(id => ({ id, name: id }));
  const snapshot = {
    current: { provider: 'p', model: 'm', reasoningEffort: 'max' },
    groups: [{ id: 'p', models: [{ id: 'm', reasoning: { efforts: levels, defaultEffort: 'low' } }] }],
    routable: true, pending: null,
  };
  const selections = [];
  const directory = {
    store: { subscribe: () => () => {}, getSnapshot: () => snapshot },
    async select(payload) { selections.push(payload); return { ok: true }; },
  };

  const makeNode = (tag) => {
    const attrs = new Map();
    return {
      tagName: String(tag).toUpperCase(), dataset: {}, style: { cssText: '', setProperty() {} }, children: [],
      setAttribute(name, value) { attrs.set(name, String(value)); },
      removeAttribute(name) { attrs.delete(name); },
      hasAttribute(name) { return attrs.has(name); },
      appendChild(child) { this.children.push(child); return child; },
      remove() { this.removed = true; },
      addEventListener() {},
    };
  };
  const document = {
    hidden: false, visibilityState: 'visible',
    createElement: makeNode,
    head: { children: [], appendChild(child) { this.children.push(child); return child; } },
    body: makeNode('body'),
    documentElement: { hasAttribute: () => false },
    addEventListener() {}, removeEventListener() {},
  };
  const win = {
    __ModuleLoader__: { load(definition) { factory = definition.factory; } },
    localStorage: { getItem: () => null, setItem() {} },
    devicePixelRatio: 1, innerWidth: 900, innerHeight: 700,
    CSS: { supports: () => true },
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    addEventListener() {}, removeEventListener() {},
    requestAnimationFrame: raf.request, cancelAnimationFrame: raf.cancel,
  };
  let factory;
  const sandbox = {
    window: win, document, console, navigator: {},
    localStorage: win.localStorage,
    performance: { now: () => 0 },
    requestAnimationFrame: raf.request,
    cancelAnimationFrame: raf.cancel,
    setTimeout, clearTimeout,
  };
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox);
  assert.equal(typeof factory, 'function');
  const provided = factory(() => runtime.React);
  const noop = () => () => {};
  const slots = {
    inject(_name, fn) {
      const output = fn();
      if (output !== null && typeof output === 'object' && typeof output[Symbol.iterator] === 'function') {
        for (const _disposer of output) { /* execute the generator's registration side effect */ }
      }
    },
    register(options, component) {
      if (options?.name === 'conversation.input.model.options') capturedOption = component;
      if (options?.name === 'conversation.input.model.pane') registeredPanes.push(options.key);
      return noop();
    },
  };
  const scope = {
    slots,
    modelDirectories: { directoryFor: () => directory },
  };
  const theme = { overrideTokens: noop, getTheme: () => ({ active: { colorScheme: 'light' } }) };
  provided.apply({
    effect: (cb) => cb(),
    on: noop,
    theme, get: (name) => (name === 'theme' ? theme : undefined),
    locale: { register: noop, bind: () => key => key },
    slots,
    inject(names, cb) {
      injectedServices.push([...names]);
      if (names.includes('modelDirectories')) cb(scope);
    },
  });
  assert.equal(typeof capturedOption, 'function', 'root option slot was registered');
  assert.ok(injectedServices.some(names => names.includes('modelDirectories')));
  assert.equal(injectedServices.some(names => names.includes('modelDirectories') && names.includes('sessions')), false,
    'reasoning stays independent of sessions and the private sessions.subagentAddress helper');
  assert.ok(injectedServices.filter(names => names.includes('sessions')).every(names => names.includes('workspaces')),
    'only workspace cleanup reads session titles and refreshes the public list');
  const failures = [];
  let tree = runtime.mount(capturedOption, {
    sessionId: 'session-1', locked: false, reportFailure: message => failures.push(message),
  });
  const input = () => findElement(tree, node => node.type === 'input' && node.props?.type === 'range');
  const rootControl = () => findElement(tree, node => node.props?.className === 'cctEffort');
  return {
    raf, renders, runtime, selections, input, rootControl, failures, registeredPanes, snapshot,
    tree: () => tree, setTree: next => { tree = next; },
  };
}

test('the flagship slider stays inline in the model menu with no fold-out pane', () => {
  const harness = mountReasoningHarness();
  assert.ok(harness.rootControl(), 'the full Optical Liquid-Glass card renders directly');
  assert.ok(harness.input(), 'the range is directly draggable without opening another view');
  assert.equal(harness.input().props.autoFocus, undefined, 'opening the model menu does not steal focus into the range');
  assert.deepEqual(harness.registeredPanes, [], 'no detail-pane contribution is registered');
  assert.equal(findElement(harness.tree(), node => node.props?.['data-model-menu-pane'] !== undefined), null);
  const header = findElement(harness.tree(), node => node.props?.className === 'cctEffortHeader');
  assert.equal(header.type, 'button');
  assert.equal(header.props.role, 'menuitem', 'header participates in host arrow/Tab row navigation');
  assert.match(REASONING_CSS, /button\[data-cct-native-effort-hidden="true"\]\s*\{\s*display:\s*none\s*!important;/);
});

test('duplicate native Effort row is suppressed only while inline slider is mounted and restored on cleanup', () => {
  const makeRow = (role, tag = 'BUTTON') => {
    const attrs = new Map([['role', role]]);
    return {
      tagName: tag,
      disabled: false,
      setAttribute(name, value) { attrs.set(name, String(value)); },
      getAttribute(name) { return attrs.has(name) ? attrs.get(name) : null; },
      hasAttribute(name) { return attrs.has(name); },
      removeAttribute(name) { attrs.delete(name); },
    };
  };
  const modelRow = makeRow('menuitem');
  const effortRow = makeRow('menuitem');
  const material = makeRow(null, 'DIV');
  const menu = { children: [material, modelRow, effortRow] };
  const root = { closest: selector => (selector === '[data-model-menu][role="menu"]' ? menu : null) };
  const restore = hideDuplicateNativeEffort(root);
  assert.equal(effortRow.getAttribute('data-cct-native-effort-hidden'), 'true');
  assert.equal(effortRow.disabled, true, 'disabled excludes it from the host arrow-key query');
  assert.equal(modelRow.disabled, false, 'the native Model row stays available');
  assert.equal(modelRow.getAttribute('data-cct-native-effort-hidden'), null);
  restore();
  assert.equal(effortRow.getAttribute('data-cct-native-effort-hidden'), null);
  assert.equal(effortRow.disabled, false, 'native Effort row returns when the plugin slider unmounts');
  assert.equal(effortRow.hasAttribute('disabled'), false);
  // A model without native reasoning renders only the Model row: nothing is marked.
  const single = { children: [makeRow(null, 'DIV'), makeRow('menuitem')] };
  assert.doesNotThrow(() => hideDuplicateNativeEffort({ closest: () => single })());
  assert.doesNotThrow(() => hideDuplicateNativeEffort(null)());
});

test('reasoning drag coalesces 1000 pointer moves into one render per frame and commits the final level', async () => {
  const harness = mountReasoningHarness();
  const { raf, renders, runtime, selections, input, rootControl } = harness;
  assert.ok(input(), 'reasoning range is mounted inline');
  const rectCalls = { count: 0 };
  const control = {
    focus() {}, setPointerCapture() {},
    getBoundingClientRect() {
      rectCalls.count += 1;
      return { left: 100, top: 0, width: 220, height: 42 };
    },
  };
  const event = (pointerId, clientX) => ({
    pointerId, clientX, button: 0, isPrimary: true, currentTarget: control, preventDefault() {},
  });

  input().props.onPointerDown(event(1, 150));
  harness.setTree(runtime.flush());
  const afterDown = renders.ReasoningRange;
  assert.equal(raf.queue.size, 0);

  // 1000 samples, with the newest one landing exactly halfway along the track.
  for (let i = 0; i < 1000; i += 1) {
    input().props.onPointerMove({ pointerId: 1, clientX: i === 999 ? 210 : 115 + (i % 190) });
  }
  assert.equal(raf.queue.size, 1, 'the whole burst shares one scheduled frame');
  assert.equal(renders.ReasoningRange, afterDown, 'no render before the frame runs');
  raf.runNext(16.7);
  assert.equal(renders.ReasoningRange, afterDown, 'state update waits for the commit');
  harness.setTree(runtime.flush());
  assert.equal(renders.ReasoningRange, afterDown + 1, '1000 pointer samples produced one render');
  assert.equal(rootControl().props.style['--effort-pos'], 0.5, 'newest sample wins');

  input().props.onPointerUp({ pointerId: 1, clientX: 210 });
  harness.setTree(runtime.flush());
  assert.deepEqual(selections.map(selection => ({ ...selection })),
    [{ provider: 'p', model: 'm', reasoningEffort: 'high' }],
    'pointerup commits the level under the final position');
  assert.equal(rootControl().props.style['--effort-pos'], 1, 'preview clears back to the confirmed selection');
  assert.equal(rectCalls.count, 1, 'track is measured once per gesture, not once per pointer event');
  assert.equal(raf.queue.size, 0);
  await new Promise(resolve => setImmediate(resolve));

  // Cancellation and unmount discard any pending visual update.
  input().props.onPointerDown(event(2, 150));
  harness.setTree(runtime.flush());
  input().props.onPointerMove({ pointerId: 2, clientX: 250 });
  assert.equal(raf.queue.size, 1);
  input().props.onPointerCancel({ pointerId: 2 });
  assert.equal(raf.queue.size, 0, 'pointercancel cancels the pending frame');
  harness.setTree(runtime.flush());
  assert.equal(rootControl().props.style['--effort-pos'], 1, 'cancelled preview restores confirmed selection');

  input().props.onPointerDown(event(3, 150));
  harness.setTree(runtime.flush());
  input().props.onPointerMove({ pointerId: 3, clientX: 250 });
  assert.equal(raf.queue.size, 1);
  runtime.unmount();
  assert.equal(raf.queue.size, 0, 'unmount cancels the pending frame');
});

test('grabbing the lens preserves the contact point and direct seeks stay accurate', () => {
  const rect = { left: 80, width: 230 };
  const at = effortGrip(rect, 207, 2, 4); // centre at 195, grab 12px to its right
  assert.equal(at(207), 0.5);
  assert.equal(at(157), 0.25);
  assert.equal(at(0), 0);
  assert.equal(at(900), 1);
  assert.equal(effortGrip(rect, 245, 2, 4)(245), 0.75);
  assert.equal(effortGrip(rect, 105, 0, 20)(105), 0.05, 'do not swallow an adjacent dense stop');
  assert.equal(effortGrip(rect, 101, -1, 2)(101), 0.03, 'an unknown level has no thumb to grab');
});

test('lens velocity is directional, bounded and independent of display sampling rate', () => {
  assert.equal(effortGlide(10, 16), effortGlide(5, 8));
  assert.equal(effortGlide(-10, 16), -effortGlide(10, 16));
  assert.ok(effortGlide(25, 16) > effortGlide(2, 16));
  assert.ok(effortGlide(10000, 1) <= 1);
  for (const delay of [0, -1, 200, NaN, undefined]) assert.equal(effortGlide(20, delay), 0);
});

test('blur, Escape, capture loss and pointer cancellation release the lens without a model write', () => {
  for (const mode of ['blur', 'Escape', 'lost', 'cancel']) {
    const h = mountReasoningHarness();
    const range = () => h.input().props;
    const flush = () => h.setTree(h.runtime.flush());
    let captured = null;
    const target = {
      focus() {}, getBoundingClientRect: () => ({ left: 0, width: 230 }),
      setPointerCapture(id) { captured = id; }, hasPointerCapture(id) { return id === captured; },
      releasePointerCapture(id) { assert.equal(id, captured); captured = null; },
    };
    const start = {
      pointerId: 7, clientX: 205, timeStamp: 1, currentTarget: target,
      isPrimary: true, button: 0, preventDefault() {}, stopPropagation() {},
    };
    range().onPointerDown(start);
    flush();
    assert.equal(h.rootControl().props.style['--effort-pos'], 1, 'no jump when grabbed off-centre');
    range().onPointerMove({ ...start, clientX: 105, timeStamp: 17 });
    h.raf.runNext(17);
    flush();
    assert.equal(h.rootControl().props.style['--effort-pos'], 0.5);
    assert.ok(h.rootControl().props.style['--effort-glide'] < 0);
    assert.equal(h.rootControl().props['data-max'], false);
    assert.equal(findElement(h.tree(), n => n.props?.className === 'cctEffortOrdinal').props.children, '3 / 4');
    range().onPointerMove({ ...start, clientX: 45, timeStamp: 27 });
    if (mode === 'blur') range().onBlur();
    if (mode === 'Escape') range().onKeyDown({ ...start, key: 'Escape' });
    if (mode === 'lost') { captured = null; range().onLostPointerCapture(start); }
    if (mode === 'cancel') range().onPointerCancel(start);
    range().onPointerUp({ ...start, clientX: 45 });
    flush();
    assert.equal(captured, null, mode);
    assert.equal(h.raf.queue.size, 0, mode);
    assert.equal(h.selections.length, 0, mode);
    assert.equal(h.rootControl().props['data-dragging'], false);
    assert.equal(h.rootControl().props['data-max'], true);
    h.runtime.unmount();
  }
});

test('a late drag release never replaces a new host selection or a pending change', () => {
  for (const change of ['model', 'level', 'pending']) {
    const h = mountReasoningHarness();
    const range = h.input().props;
    range.onPointerDown({
      pointerId: 1, clientX: 100, button: 0, isPrimary: true, preventDefault() {},
      currentTarget: { focus() {}, setPointerCapture() {}, getBoundingClientRect: () => ({ left: 0, width: 230 }) },
    });
    if (change === 'model') h.snapshot.current.model = 'different';
    if (change === 'level') h.snapshot.current.reasoningEffort = 'high';
    if (change === 'pending') h.snapshot.pending = { ...h.snapshot.current, reasoningEffort: 'high' };
    range.onPointerUp({ pointerId: 1, clientX: 15 });
    assert.deepEqual(h.selections, [], change);
    h.runtime.unmount();
  }
});

function makeControllableRaf() {
  let nextId = 0;
  const queue = new Map();
  return {
    queue,
    request(callback) { const id = ++nextId; queue.set(id, callback); return id; },
    cancel(id) { queue.delete(id); },
    runNext(timestamp = 0) {
      const next = queue.entries().next().value;
      assert.ok(next !== undefined, 'expected a queued animation frame');
      queue.delete(next[0]);
      next[1](timestamp);
    },
  };
}

test('GPU renderer marks its CSS fallback active and restores it on loss, hidden and reduced-motion', () => {
  const raf = makeControllableRaf();
  const motion = {
    matches: false,
    listeners: new Set(),
    addEventListener(type, fn) { if (type === 'change') this.listeners.add(fn); },
    removeEventListener(type, fn) { if (type === 'change') this.listeners.delete(fn); },
    set(value) { this.matches = value; for (const fn of this.listeners) fn({ matches: value }); },
  };
  const stats = { draws: 0, loseContext: 0, matchMedia: 0 };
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
    getExtension: (name) => (name === 'WEBGL_lose_context' ? { loseContext() { stats.loseContext += 1; } } : null),
  });
  const harness = makeSectionHarness(source, {
    css: '', name: '', enabled: false, suspended: false, motion: false, options: {},
    backdrop: { enabled: true, kind: 'live', live: 'nebula' }, fontsMigrationV2: true,
  }, {
    createNode: (tag) => (String(tag) === 'canvas' ? { getContext: () => makeGl(), width: 0, height: 0 } : undefined),
    window: {
      requestAnimationFrame: raf.request,
      cancelAnimationFrame: raf.cancel,
      matchMedia(query) {
        stats.matchMedia += 1;
        return query === '(prefers-reduced-motion: reduce)' ? motion : { matches: false, addEventListener() {}, removeEventListener() {} };
      },
    },
  });
  const layer = harness.document.body.children.find(child => child.id === BACKDROP_LAYER_ID);
  const canvas = layer.children.find(child => child.tagName === 'CANVAS');
  assert.ok(canvas, 'GPU canvas mounted in the live host');
  assert.equal(layer.getAttribute(SHADER_ACTIVE_ATTR), 'true', 'backing CSS paused while GPU is healthy');
  assert.equal(raf.queue.size, 1);

  raf.runNext(0);
  raf.runNext(16.67);
  raf.runNext(33.34);
  assert.equal(stats.draws, 2, 'still capped near 30 fps on a 60 Hz display');
  const lookupsAfterWarmup = stats.matchMedia;
  assert.equal(lookupsAfterWarmup, 2, 'one query for pointer glass, one cached reduced-motion query');

  // Context loss: CSS fallback becomes visible again and the dead rAF chain stops.
  canvas.listeners.webglcontextlost({ preventDefault() {} });
  assert.equal(layer.getAttribute(SHADER_ACTIVE_ATTR), null, 'fallback CSS animations resume on loss');
  raf.runNext(50);
  assert.equal(raf.queue.size, 0, 'lost context keeps no idle animation frame');

  // Restoration re-arms both engines correctly.
  canvas.listeners.webglcontextrestored();
  assert.equal(layer.getAttribute(SHADER_ACTIVE_ATTR), 'true');
  assert.equal(raf.queue.size, 1);
  raf.runNext(80);
  assert.equal(stats.draws, 3);

  // Hidden page: pending frame is cancelled immediately; visible re-arms it.
  harness.document.hidden = true;
  harness.document.emit('visibilitychange');
  assert.equal(raf.queue.size, 0, 'hidden page cancels its pending frame');
  harness.document.hidden = false;
  assert.ok(harness.document.listenerCount('visibilitychange') > 0, 'visibility listener registered');
  harness.document.emit('visibilitychange');
  assert.equal(raf.queue.size, 1, 'visible page re-arms the loop');
  raf.runNext(110);
  assert.equal(stats.draws, 4);

  // Reduced-motion: pause on change to true, resume when the user turns it off.
  motion.set(true);
  raf.runNext(140);
  assert.equal(raf.queue.size, 0);
  motion.set(false);
  assert.equal(raf.queue.size, 1);
  raf.runNext(170);
  assert.equal(stats.draws, 5);
  assert.equal(stats.matchMedia, lookupsAfterWarmup, 'no per-frame matchMedia lookups');

  // Teardown: no pending frame, no active marker, context released, listeners removed.
  harness.dispose();
  assert.equal(raf.queue.size, 0);
  assert.equal(layer.getAttribute(SHADER_ACTIVE_ATTR), null);
  assert.equal(stats.loseContext, 1);
  assert.equal(motion.listeners.size, 0, 'reduced-motion change listener removed');
});

test('a failed WebGL start never marks the CSS fallback active', () => {
  const harness = makeSectionHarness(source, {
    css: '', name: '', enabled: false, suspended: false, motion: false, options: {},
    backdrop: { enabled: true, kind: 'live', live: 'nebula' }, fontsMigrationV2: true,
  });
  const layer = harness.document.body.children.find(child => child.id === BACKDROP_LAYER_ID);
  assert.ok(layer, 'CSS fallback layer still exists');
  assert.equal(layer.getAttribute(SHADER_ACTIVE_ATTR), null);
  assert.equal(layer.children.some(child => child.tagName === 'CANVAS'), false, 'no dead canvas is attached');
  harness.dispose();
});
