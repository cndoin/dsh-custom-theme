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
  const store = new Map([[STORAGE_KEY, JSON.stringify(seed)]]);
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
    const node = {
      tagName: String(tag).toUpperCase(),
      dataset: {},
      style: { cssText: '' },
      children: [],
      listeners: {},
      setAttribute() {},
      removeAttribute() {},
      hasAttribute: () => false,
      appendChild(child) { node.children.push(child); return child; },
      remove() { node.removed = true; },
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

  const document = {
    createElement: makeNode,
    head: { appendChild() {} },
    body: {
      children: [],
      setAttribute() {},
      removeAttribute() {},
      getAttribute: () => null,
      hasAttribute: () => false,
      appendChild(child) { document.body.children.push(child); return child; },
    },
    documentElement: { hasAttribute: () => false },
    hidden: false,
  };

  const localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => {
      writes.push(value);
      store.set(key, String(value));
    },
  };

  let factory;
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
  };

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
  const provided = factory(() => hooks.React);
  provided.apply({
    effect: (cb) => cb(),
    on: () => () => {},
    get: () => themeService,
    theme: themeService,
    locale: { register: () => () => {}, bind: () => (key) => key },
    slots: {
      inject: (_slot, cb) => {
        const effect = cb();
        const disposers = typeof effect === 'function' ? [effect] : [...effect];
        return () => disposers.forEach(fn => fn());
      },
      register: (options, component) => {
        if (options.name === 'settings.section') Section = component;
        return () => {};
      },
    },
  });
  if (Section === undefined) throw new Error('the plugin registered no settings.section');

  return {
    store,
    overrides,
    findAll,
    render() { return hooks.render(Section); },
    writes: () => writes.length,
    read() { return JSON.parse(store.get(STORAGE_KEY)); },
  };
}
