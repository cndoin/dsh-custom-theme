/**
 * A tiny React + DOM + Cordis stand-in for exercising the real settings page.
 *
 * This is deliberately a *render harness*, not a browser: it exists so a control
 * can be clicked and the resulting storage writes and token overrides observed.
 * It cannot prove anything about layout or paint — only that a handler is wired,
 * runs without throwing, and reaches the controller.
 *
 * `client.js` is a generated bundle, so the harness loads the shipped file rather
 * than the sources. That way a build mistake shows up here too.
 *
 * @module tests/harness
 */

import vm from 'node:vm';

const STORAGE_KEY = 'dsh-custom-theme/v1';

/** Minimal hooks implementation: components run once per render. */
function makeHooks() {
  let cursor = 0;
  const states = [];
  let queue = [];
  const React = {
    createElement: (type, props, ...children) => ({
      type,
      props: props ?? {},
      children: children.flat(Infinity).filter(c => c !== null && c !== undefined && c !== false),
    }),
    useState: (init) => {
      const index = cursor++;
      if (!(index in states)) states[index] = typeof init === 'function' ? init() : init;
      return [states[index], (next) => {
        states[index] = typeof next === 'function' ? next(states[index]) : next;
      }];
    },
    useEffect: (fn) => { queue.push(fn); },
    useMemo: (fn) => fn(),
    useCallback: (fn) => fn,
  };
  return {
    React,
    render(Component) {
      cursor = 0;
      queue = [];
      const result = Component();
      for (const fn of queue) { try { fn(); } catch { /* best effort */ } }
      return { result };
    },
    reset() { cursor = 0; queue = []; },
  };
}

/** Depth-first search over a rendered tree. */
export function findAll(node, predicate, out = []) {
  if (node === null || typeof node !== 'object') return out;
  if (Array.isArray(node)) {
    for (const child of node) findAll(child, predicate, out);
    return out;
  }
  if (node.type !== undefined && predicate(node)) out.push(node);
  for (const child of node.children ?? []) findAll(child, predicate, out);
  return out;
}

/**
 * Build a harness around the shipped `client.js`.
 *
 * @param source - the contents of `client.js`.
 * @param seed - the persisted state the page should start from.
 * @param options - optional `createNode(tag)` override. Return a node to replace
 *   the default one, or `undefined` to keep it. Tests that need a working
 *   WebGL stub use this; everything else gets the honest "no WebGL" node so the
 *   CSS fallback path is the one under test.
 * @returns an object exposing render/findAll and the recorded side effects.
 */
export function makeSectionHarness(source, seed, options = {}) {
  const hooks = makeHooks();
  // `rawSeed` stores the payload verbatim, so a test can simulate the corrupt
  // localStorage entry a crashed write leaves behind.
  const seeded = options.rawSeed === true ? String(seed) : JSON.stringify(seed);
  const store = new Map([[STORAGE_KEY, seeded]]);
  const overrides = [];
  const writes = [];
  const themeService = {
    overrideTokens: (_source, tokens) => {
      overrides.push(tokens);
      // The real service returns a disposer; the plugin calls it on teardown.
      return () => {};
    },
    getTheme: () => ({ active: { colorScheme: 'light' } }),
  };

  const makeNode = (tag) => {
    const attributes = new Map();
    const node = {
      tagName: String(tag).toUpperCase(),
      dataset: {},
      style: { cssText: '' },
      children: [],
      listeners: {},
      setAttribute(name, value) { attributes.set(name, String(value)); },
      getAttribute(name) { return attributes.has(name) ? attributes.get(name) : null; },
      removeAttribute(name) { attributes.delete(name); },
      hasAttribute(name) { return attributes.has(name); },
      appendChild(child) { node.children.push(child); child.parentElement = node; return child; },
      remove() { node.removed = true; node.parentElement = null; },
      addEventListener(type, fn) { node.listeners[type] = fn; },
      getBoundingClientRect: () => ({ width: 1200, height: 800 }),
      // No WebGL by default: this harness must exercise the CSS fallback path,
      // which is the one that has to work everywhere.
      getContext: () => null,
      width: 0,
      height: 0,
    };
    const injected = typeof options.createNode === 'function' ? options.createNode(tag) : undefined;
    if (injected !== undefined && injected !== null) Object.assign(node, injected);
    return node;
  };

  const documentListeners = new Map();
  const document = {
    createElement: makeNode,
    head: {
      children: [],
      appendChild(child) { document.head.children.push(child); return child; },
    },
    body: {
      children: [],
      attrs: new Set(),
      setAttribute(name) { document.body.attrs.add(name); },
      removeAttribute(name) { document.body.attrs.delete(name); },
      getAttribute: () => null,
      hasAttribute: (name) => document.body.attrs.has(name),
      appendChild(child) { document.body.children.push(child); return child; },
    },
    documentElement: { hasAttribute: () => false, attrs: new Set() },
    hidden: false,
    addEventListener(type, fn) {
      if (!documentListeners.has(type)) documentListeners.set(type, new Set());
      documentListeners.get(type).add(fn);
    },
    removeEventListener(type, fn) { documentListeners.get(type)?.delete(fn); },
    emit(type, event = {}) { for (const fn of documentListeners.get(type) ?? []) fn(event); },
    listenerCount(type) { return documentListeners.get(type)?.size ?? 0; },
  };

  const localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => {
      // `failWrites` simulates a locked or full profile: the plugin must report
      // the failure rather than throw out of a click handler.
      if (options.failWrites === true) throw new Error('QuotaExceededError');
      writes.push(value);
      store.set(key, String(value));
    },
  };

  let factory;
  const windowListeners = new Map();
  const win = {
    __ModuleLoader__: { load: (d) => { factory = d.factory; } },
    localStorage,
    devicePixelRatio: 2,
    innerWidth: 1200,
    innerHeight: 800,
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {},
    matchMedia: () => ({ matches: false }),
    CSS: { supports: () => true },
    navigator: { clipboard: { writeText: () => Promise.resolve() } },
    addEventListener(type, fn) {
      if (!windowListeners.has(type)) windowListeners.set(type, new Set());
      windowListeners.get(type).add(fn);
    },
    removeEventListener(type, fn) { windowListeners.get(type)?.delete(fn); },
  };
  Object.assign(win, options.window ?? {});

  const context = {
    window: win,
    console,
    document,
    localStorage,
    navigator: win.navigator,
    performance: { now: () => 0 },
  };
  vm.createContext(context);
  vm.runInContext(source, context);
  if (factory === undefined) throw new Error('client.js did not call __ModuleLoader__.load');

  let Section;
  let slotCleanup = null;
  const effectCleanups = [];
  const provided = factory(() => hooks.React);
  provided.apply({
    effect: (cb) => {
      const cleanup = cb();
      if (typeof cleanup === 'function') effectCleanups.push(cleanup);
      return cleanup;
    },
    on: () => () => {},
    get: () => themeService,
    theme: themeService,
    locale: { register: () => () => {}, bind: () => (key) => key },
    slots: {
      inject: (_slot, cb) => {
        const effect = cb();
        const disposers = typeof effect === 'function' ? [effect] : [...effect];
        // Keep the running cleanup so `dispose()` can unmount the way the host
        // would, instead of the test having to reach into the closure.
        slotCleanup = () => disposers.forEach(fn => fn());
        return slotCleanup;
      },
      register: (options, component) => {
        if (options.name === 'settings.section') Section = component;
        return () => {};
      },
    },
  });
  if (Section === undefined) throw new Error('the plugin registered no settings.section');

  return {
    document,
    window: win,
    store,
    overrides,
    findAll,
    render() { return hooks.render(Section); },
    writes: () => writes.length,
    read() { return JSON.parse(store.get(STORAGE_KEY)); },
    /**
     * What the plugin has put into the document: node ids/classes still attached
     * and body attributes still set. Used to prove disposal leaves nothing.
     */
    snapshotDom() {
      const nodes = [];
      const describe = (node) => {
        if (node === null || node === undefined || node.removed === true) return;
        const id = node.id ?? '';
        const cls = node.className ?? '';
        nodes.push(`${node.tagName ?? '?'}${id ? `#${id}` : ''}${cls ? `.${String(cls).split(' ')[0]}` : ''}`);
        for (const child of node.children ?? []) describe(child);
      };
      for (const child of document.body.children) describe(child);
      return { nodes, attrs: [...document.body.attrs], head: document.head.children.length };
    },
    /** Run the plugin's own teardown, the way an unmount would. */
    dispose() {
      if (typeof slotCleanup === 'function') slotCleanup();
      while (effectCleanups.length > 0) effectCleanups.pop()();
    },
  };
}
