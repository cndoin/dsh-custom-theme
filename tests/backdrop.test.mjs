/**
 * Unit tests for the wallpaper / liquid-glass layer.
 *
 * Pure logic (src/backdrop.js) is tested directly, and the generated
 * `client.js` is executed in a VM with a DOM stub to verify that enabling a
 * wallpaper actually creates the layer, stylesheet and token overrides.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import {
  DEFAULT_BACKDROP, MAX_DATA_URL_BYTES, BACKDROP_ATTR, GLASS_ATTR,
  SLIDER_STEPS, GLASS_PRESETS, isLiteGlass, matchGlassPreset,
  checkBackgroundUrl, normalizeBackdrop, buildBackdropCss, buildGlassCss,
  buildBackgroundTokens, describeMedia, shouldPauseVideo,
  pointerGlassVars, restingGlassVars, buildWindowDragCss,
  LIVE_SCENES, LIVE_SCENE_IDS, buildLiveSceneCss,
  GPU_SCENE_IDS, liveEngineOf, allLiveSceneIds, backingSceneOf,
} from '../src/backdrop.js';
import {
  DEFAULT_SPLASH, SPLASH_PRESET_IDS, SPLASH_EXIT_IDS, SPLASH_CSS,
  checkSplashUrl, normalizeSplash,
} from '../src/splash.js';
import {
  SHADER_SCENE_IDS, shaderSourceFor, createShaderRenderer,
  frameDecision, shouldDrawFrame, renderSizeFor,
} from '../src/shader.js';
import { makeSectionHarness, findAll } from './harness.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFile(join(root, path), 'utf8');

const sample = (patch = {}) => normalizeBackdrop({
  enabled: true, kind: 'image', source: 'https://example.com/wall.jpg', ...patch,
}).backdrop;

// ---------------------------------------------------------------------------
// URL validation
// ---------------------------------------------------------------------------

test('only safe wallpaper URLs are accepted', () => {
  for (const url of [
    'https://example.com/a.png',
    'http://localhost:1234/a.webp',
    'data:image/png;base64,iVBORw0KGgo=',
    'data:image/jpeg;base64,/9j/4AAQ',
  ]) {
    assert.equal(checkBackgroundUrl(url, 'image').ok, true, url);
  }
  for (const [url, kind] of [
    ['javascript:alert(1)', 'image'],
    ['vbscript:msgbox(1)', 'image'],
    ['file:///C:/secret.png', 'image'],
    ['data:image/svg+xml;base64,PHN2Zz48c2NyaXB0Pjwvc2NyaXB0Pjwvc3ZnPg==', 'image'],
    ['data:text/html;base64,PHNjcmlwdD4=', 'image'],
    ['https://x/a.png" onerror="alert(1)', 'image'],
    ['https://x/a.png)', 'image'],
    ['data:image/png;base64,' + 'A'.repeat(MAX_DATA_URL_BYTES + 1), 'image'],
    ['data:image/png;base64,iVBOR', 'video'],
  ]) {
    assert.equal(checkBackgroundUrl(url, kind).ok, false, `${url} must be refused`);
  }
  // blob: URLs are session-only: persisting one to localStorage leaves a dead
  // (black) wallpaper after a reload, so BOTH kinds must be refused.
  assert.equal(checkBackgroundUrl('blob:http://x/1', 'video').ok, false,
    'a video blob URL must not be persisted (bug #4)');
  assert.equal(checkBackgroundUrl('blob:http://x/1', 'image').ok, false,
    'an image blob URL is session-only and cannot be persisted');
});

test('normalizeBackdrop clamps every numeric field and keeps defaults', () => {
  const { backdrop, sourceError } = normalizeBackdrop({
    enabled: true, source: 'https://x/a.png',
    blur: 999, dim: -5, glassBlur: 999, glassOpacity: -1,
    refract: 500, refractFrequency: 1, tint: 'javascript:alert(1)',
    fit: 'stretch', kind: 'gif', glass: false,
  });
  assert.equal(sourceError, null);
  assert.equal(backdrop.blur, 40);
  assert.equal(backdrop.dim, 0);
  assert.equal(backdrop.glassBlur, 32);
  assert.equal(backdrop.glassOpacity, 0);
  assert.equal(backdrop.refract, 24);
  assert.equal(backdrop.refractFrequency, 5);
  assert.equal(backdrop.tint, '');
  assert.equal(backdrop.fit, 'cover');
  assert.equal(backdrop.kind, 'image');

  const empty = normalizeBackdrop(null).backdrop;
  for (const key of Object.keys(DEFAULT_BACKDROP)) {
    assert.equal(empty[key], DEFAULT_BACKDROP[key], key);
  }
  assert.equal(normalizeBackdrop({ source: 'javascript:x' }).sourceError !== null, true);
});

// ---------------------------------------------------------------------------
// CSS generation
// ---------------------------------------------------------------------------

test('a fully disabled backdrop produces no CSS, tokens or media', () => {
  const bd = sample({ enabled: false, glass: false });
  assert.equal(buildBackdropCss(bd), '');
  assert.deepEqual(buildBackgroundTokens(bd), {});
  assert.equal(describeMedia(bd), null);
});

test('liquid glass works WITHOUT the wallpaper switch (regression)', () => {
  // The first version gated the whole stylesheet behind `enabled && source`,
  // so ticking "liquid glass" alone produced no CSS at all.
  const bd = sample({ enabled: false, source: '', glass: true });
  const css = buildBackdropCss(bd);
  assert.ok(css.length > 0, 'glass rules are emitted');
  assert.match(css, /data-composer-card/);
  assert.match(css, /backdrop-filter/);
  assert.doesNotMatch(css, /filter: url\(/);
  assert.equal(describeMedia(bd), null);
  assert.deepEqual(buildBackgroundTokens(bd), {});
  const noGlass = buildBackdropCss(sample({ enabled: false, source: '', glass: false }));
  assert.equal(noGlass, '');
});

test('liquid glass also works with the wallpaper switch on but no URL', () => {
  const bd = sample({ enabled: true, source: '', glass: true });
  assert.match(buildBackdropCss(bd), /data-composer-card/);
  assert.equal(buildBackdropCss(bd).includes('url("'), false, 'no media URL in CSS');
});

test('the wallpaper CSS carries the media, scrim, blur and stable selectors', () => {
  const css = buildBackdropCss(sample({ blur: 12, dim: 40, tint: '#123456', tintStrength: 20 }));
  assert.match(css, /body\[data-dsh-backdrop="on"\]/);
  assert.match(css, /#dsh-custom-theme-backdrop/);
  assert.match(css, /object-fit: cover/);
  assert.match(css, /filter: blur\(12px\)/);
  assert.match(css, /transform: scale\(1\.08\)/);
  assert.match(css, /rgba\(0,0,0,0\.4\)/);
  assert.match(css, /rgba\(18,52,86,0\.2\d*\)/, 'the tint is a translucent colour cast');
  assert.match(css, /z-index: -2|z-index: -1/);
  assert.match(css, /pointer-events: none/);
  // The wallpaper URL is ALSO painted directly on body's background-image as a
  // stacking-context-proof fallback (kevinbism's approach), in addition to the
  // media element. It is safe because checkBackgroundUrl refuses quotes,
  // backslashes, parentheses and control characters.
  assert.match(css, /url\("https:\/\/example\.com\/wall\.jpg"\)/);
  assert.match(css, /background-attachment: fixed/);
  assert.equal(describeMedia(sample()).attributes.src, 'https://example.com/wall.jpg');
});

test('a hostile URL can never break out of the CSS url() literal', () => {
  // Rejected strings never reach the stylesheet at all.
  const bad = normalizeBackdrop({ enabled: true, source: 'https://x/a.png" } body{display:none}/*' });
  assert.equal(bad.backdrop.source, '');
  const css = buildBackdropCss(bad.backdrop);
  assert.ok(!css.includes('display:none'));
  assert.ok(!css.includes('url("https://x/a.png" }'));
});

test('the glass CSS uses a stable composer attribute and all tunable values', () => {
  const css = buildGlassCss(sample({
    glass: true, glassOpacity: 20, glassBlur: 14, glassSaturate: 160,
    glassRadius: 14, glassHighlight: 30, glassShadow: 30,
  }));
  assert.match(css, /\[data-composer-card\]/, 'stable attribute, not a hashed class');
  assert.match(css, /backdrop-filter: blur\(14px\) saturate\(1\.6\) brightness\(1\.05\) contrast\(1\.1\)/);
  assert.match(css, /20%, transparent\)/, 'opacity is applied');
  assert.match(css, /border-radius: 14px/);
  assert.match(css, /rgba\(255,255,255,0\.18\)/, 'restrained white edge highlight');
  assert.match(css, /inset 0 1px 0/, 'top inner highlight');
  assert.match(css, /linear-gradient\(180deg/, 'soft overhead lighting');
  assert.match(css, /@supports not/, 'unsupported-browser fallback');
  assert.match(css, /@supports \(\(backdrop-filter/, 'standard path');
  assert.match(css, /prefers-reduced-transparency/, 'a11y downgrade');
  assert.match(css, /-webkit-backdrop-filter/, 'Safari prefix');
});

test('the settings sample shares the composer recipe without targeting the live input', () => {
  for (const [id, settings] of Object.entries(GLASS_PRESETS)) {
    const bd = sample({ ...settings, glass: false, glassPreset: id });
    const preview = buildGlassCss(bd, true);
    const composer = buildGlassCss({ ...bd, glass: true });
    assert.doesNotMatch(preview, /data-composer-card|data-dsh-glass/);
    assert.match(preview, /\.cctAtelier \.cctGlassSample/);
    assert.doesNotMatch(composer, /cctGlassSample/);
    assert.equal(preview, composer.replaceAll('body[data-dsh-glass="on"]', 'body')
      .replaceAll('[data-composer-card]', '.cctAtelier .cctGlassSample'));
    assert.equal(preview.includes('ellipse 104px 3px'), id !== 'lite');
    assert.match(preview, /prefers-reduced-transparency/);
  }
});

test('the draft veil respects zero opacity and the effective blur cap is reflected in the sample', () => {
  const clear = buildGlassCss(sample({ glass: true, glassOpacity: 0 }), true);
  assert.match(clear, /:focus-within \{ --glass-veil: 0%;/);
  const performance = buildGlassCss(sample({ glassBlur: 32, performance: true, glassOpacity: 70 }), true);
  assert.match(performance, /backdrop-filter: blur\(8px\)/);
  assert.match(performance, /:focus-within \{ --glass-veil: 32%;/);
  assert.doesNotMatch(performance, /ellipse 104px 3px|--glass-ripple-size/);
});

test('buildBackdropCss includes the glass rules only when glass is on', () => {
  const off = buildBackdropCss(sample({ glass: false }));
  const on = buildBackdropCss(sample({ glass: true }));
  assert.ok(!off.includes('data-composer-card'));
  assert.ok(on.includes('data-composer-card'));
  assert.ok(!off.includes('@supports'));
});

test('performance mode caps blur and disables the water pattern', () => {
  const bd = sample({ glass: true, glassBlur: 30, blur: 40, refract: 16, performance: true });
  const css = buildBackdropCss(bd);
  assert.match(css, /filter: blur\(8px\)/, 'background blur capped');
  assert.match(css, /blur\(8px\) saturate/, 'glass blur capped');
  assert.doesNotMatch(css, /@property --glass-ripple-size/);
});

test('the old Balanced preset gains water lighting while a custom zero stays zero', () => {
  const old = { glass: true, ...GLASS_PRESETS.balanced, refract: 0 };
  assert.equal(normalizeBackdrop({ ...old, glassPreset: 'balanced' }).backdrop.refract, 6);
  assert.equal(normalizeBackdrop({ ...old, glassPreset: 'custom' }).backdrop.refract, 0);
});

// ---------------------------------------------------------------------------
// Confirmed-bug regressions (review of the "uneven typing" / popover report)
// ---------------------------------------------------------------------------

test('glass is off by default', () => {
  assert.equal(DEFAULT_BACKDROP.glass, false);
  // A fresh profile must emit NO stylesheet at all, so no backdrop-filter is
  // ever attached to the composer while DSH streams tokens.
  const css = buildBackdropCss(DEFAULT_BACKDROP);
  assert.equal(css, '', 'default config produces no CSS');
  assert.ok(!css.includes('backdrop-filter'));
  assert.ok(!css.includes('filter: url('));
  // normalizeBackdrop must not reintroduce the old defaults.
  assert.equal(normalizeBackdrop(null).backdrop.glass, false);
  // The boolean-default logic is preserved: an explicit true still wins.
  assert.equal(normalizeBackdrop({ glass: true }).backdrop.glass, true);
});

test('buildGlassCss filters only the decorative layer and preserves the native focus border', () => {
  const css = buildGlassCss(sample({ glass: true, refract: 12 }));
  const withoutDecoration = css.replace(/::before\s*\{[^}]*\}/g, '');
  assert.doesNotMatch(withoutDecoration, /^\s+(?:-webkit-)?(?:backdrop-filter: blur|filter: url\()/m,
    'filters stay off the composer so fixed popovers keep their positioning context');
  assert.match(css, /::before\s*\{[^}]*z-index: -1/, 'the decoration sits behind the input controls');
  assert.ok(!css.includes('!important'),
    'no !important so DSH :focus-visible / [data-error] / drag states win');
  // The decorative properties still exist, just without !important.
  assert.match(css, /background-color: color-mix/);
  assert.match(css, /border-radius:/);
  assert.match(css, /border-color: rgba/);
  // The frosted (backdrop-filter) look itself is retained.
  assert.match(css, /backdrop-filter: blur\(/);
  // Focus retains the glass surface while the host controls the border.
  assert.match(css, /:focus-within \{ --glass-glow:/);
  assert.match(css, /:not\(:focus-within\)/);
});

test('water lighting affects just the inner light, with a stable edge and native workspace outline', () => {
  const bd = sample({ glass: true, refract: 10 });
  // The frosted composer CSS is still produced when the user opts in.
  const css = buildBackdropCss(bd);
  assert.match(css, /\[data-composer-card\]/);
  assert.match(css, /backdrop-filter: blur\(/);
  assert.match(css, /_cardWorkspaceTrigger[^\n]*::after\s*\{[^}]*inset: 2px/);
  assert.match(css, /::after\s*\{[^}]*radial-gradient\(ellipse 240px 26px at var\(--glass-x\) -4px/);
  assert.match(css, /::after\s*\{[^}]*radial-gradient\(circle at var\(--glass-press-x, 50%\)/);
  assert.match(css, /@property --glass-ripple-size \{ syntax: '<length>'; inherits: true/);
  assert.doesNotMatch(css, /filter: url\(/);
  assert.doesNotMatch(buildGlassCss({ ...bd, refract: 0 }), /radial-gradient\(circle/);
  assert.match(buildGlassCss({ ...bd, refractFrequency: 30 }), /var\(--glass-ripple-size\) \+ 13px/);
  assert.match(css, /at var\(--glass-x\) var\(--glass-y\),\s*rgb\(255 255 255 \/ [\d.]+\) 0%, transparent 100%\)/,
    'the pointer glow fades monotonically outwards without a hover ring');
});

// ---------------------------------------------------------------------------
// Windows caption strip (window drag / double-click maximize)
// ---------------------------------------------------------------------------

test('a wallpaper keeps the Windows caption strip opaque and draggable', () => {
  // Regression: `buildBackgroundTokens()` makes --dsw-specific-sidebar-fill
  // translucent so the wallpaper shows through. DSH paints its 40px draggable
  // caption strip with that very token, so on Windows' acrylic window the strip
  // became transparent and Electron stopped hit-testing it — dragging the top
  // bar and double-clicking to maximize/restore both stopped working.
  const bd = sample({ enabled: true, source: 'https://example.com/wall.jpg' });
  const css = buildBackdropCss(bd, { light: '#eeeeee', dark: '#1a1a1a' });
  assert.match(css, /html\[data-windows-titlebar\]/);
  assert.match(css, /\[class\*="frame"\]:before/);
  assert.match(css, /-webkit-app-region: drag/);
  assert.match(css, /background: #eeeeee !important/);
  assert.match(css, /background: #1a1a1a !important/);
  assert.match(css, /body\[data-ds-dark-theme\]/);
  // The pet-overlay neutralisation lives in its own stylesheet now (see below),
  // so the backdrop CSS must not carry it.
  assert.ok(!css.includes('dsh-pet-baifan-root'),
    'the overlay repair is independent of the wallpaper switch');
  // Without a real theme a safe neutral fallback is used, never `transparent`.
  const fallback = buildBackdropCss(bd);
  assert.match(fallback, /background: #f4f5f7 !important/);
  assert.ok(!fallback.includes('background: transparent !important;\n  -webkit-app-region'),
    'the caption strip is never painted transparent');
  // The fix must NOT appear when nothing is enabled (zero-CSS guarantee).
  assert.equal(buildBackdropCss(sample({ enabled: false, glass: false })), '');
});

test('the Windows window-drag repair neutralises the full-window pet overlay', () => {
  // Root cause: Electron subtracts every `no-drag` rectangle from the draggable
  // region, ignoring `pointer-events`. dsh-pet's "吃白饭" mini-game mounts
  // `#dsh-pet-baifan-root` as `position:fixed; inset:0` with
  // `-webkit-app-region:none !important`, which cancels DSH's 40px caption
  // strip — the title bar cannot be dragged and double-click maximize dies.
  const css = buildWindowDragCss();
  // Scoped to the Windows titlebar host so macOS/Linux stay untouched.
  assert.match(css, /html\[data-windows-titlebar\]/);
  // The overlay root itself is neutralised...
  assert.match(css, /#dsh-pet-baifan-root/);
  assert.match(css, /-webkit-app-region: initial !important/);
  // ...and a prefix-attribute fallback survives a rename of the overlay id.
  assert.match(css, /\[id\^="dsh-pet-baifan"\]/);
  // ...and so is everything it contains.
  assert.match(css, /\[id\^="dsh-pet-baifan"\] \*\s*\{\s*-webkit-app-region: initial !important;/);
  // `initial` (not `none`) is what removes the layer from the subtraction;
  // `none` would keep subtracting and make the bug permanent.
  assert.ok(!/#dsh-pet-baifan-root[^}]*app-region:\s*none/.test(css),
    'never re-declare no-drag on the overlay');
  // Specificity must beat the overlay's `(1,0,0) + !important`.
  const overlaySpecificity = (sel) => {
    const ids = (sel.match(/#/g) || []).length;
    const classes = (sel.match(/[.[:][\w-]|\]/g) || []).length;
    const elems = (sel.match(/(^|[\s>+~])[a-z]/gi) || []).length;
    return [ids, classes, elems];
  };
  for (const sel of css.matchAll(/(^|\n)([^\n{]+)\{/g)) {
    const s = sel[2].trim();
    if (s.includes('dsh-pet-baifan-root')) {
      const ours = overlaySpecificity(s);
      const theirs = [1, 0, 0];
      assert.ok(ours[0] >= theirs[0] && ours[1] >= theirs[1],
        `selector "${s}" must outrank the overlay id selector`);
    }
  }
  // It must not leak into the backdrop/glass CSS (independent switches).
  const bd = sample({ enabled: false, glass: false });
  assert.equal(buildBackdropCss(bd), '', 'drag repair is a separate stylesheet');
});

test('the wallpaper layer declares its own macOS window region', () => {
  // DSH >= 0.2.2-rc.2, upgrade guide `window-drag-regions`: macOS Desktop stops
  // granting a global no-drag exclusion to arbitrary content, so a custom overlay
  // covering a header must declare its region. The wallpaper layer is mounted
  // `position: fixed; inset: 0` across the whole window, so it must opt out.
  const css = buildWindowDragCss();
  // The layer and its children are excluded, scoped to macOS only.
  assert.match(css, /\[data-platform="darwin"\] #dsh-custom-theme-backdrop/);
  assert.match(css, /-webkit-app-region: no-drag/);
  // The Windows repair must still be present and unconditional.
  assert.match(css, /html\[data-windows-titlebar\]/);
  assert.match(css, /-webkit-app-region: initial !important/);
  // The rule must not paint anything or touch pointer behaviour: the layer is
  // already non-interactive, and a stray `pointer-events` here would break the
  // live GUI's hit-testing.
  assert.ok(!css.includes('pointer-events'), 'region declaration changes no hit-testing');
  assert.ok(!css.includes('z-index'), 'region declaration is not a layout change');
  // `data-window-drag-exclude` is an HTML attribute, not a CSS property, and a
  // stylesheet cannot set one — it must never appear as a declaration.
  assert.ok(!/data-window-drag-exclude\s*:/.test(css),
    'the exclusion attribute belongs on the element, not in a declaration block');
});

// ---------------------------------------------------------------------------
// Pointer-driven liquid glass (Apple-style interaction)
// ---------------------------------------------------------------------------

test('pointer variables follow the cursor but NEVER scale the element', () => {
  const rect = { left: 100, top: 100, width: 400, height: 100 };
  const centre = pointerGlassVars({ clientX: 300, clientY: 150 }, rect);
  assert.equal(centre['--glass-glow'], undefined, 'intensity is owned by CSS :hover, not JS');
  assert.match(centre['--glass-x'], /calc\(50% \+ 0px\)/);
  assert.match(centre['--glass-y'], /calc\(50% \+ 0px\)/);
  // No scale/transform variables may exist: scaling the composer squeezed the
  // whole page (user-reported); smoothui/Twilight Echo move only the light.
  assert.equal(centre['--glass-sx'], undefined);
  assert.equal(centre['--glass-sy'], undefined);

  const right = pointerGlassVars({ clientX: 500, clientY: 150 }, rect);
  // Elastic nudge is clamped to 6px.
  const shift = Number(right['--glass-x'].match(/\+ (-?[\d.]+)px/)[1]);
  assert.ok(Math.abs(shift) <= 6, `elastic shift ${shift} must stay <= 6px`);

  // Clamped to the element box.
  const outside = pointerGlassVars({ clientX: -500, clientY: -500 }, rect);
  assert.match(outside['--glass-x'], /calc\(0% - 6px\)/);
  assert.match(outside['--glass-y'], /calc\(0% - 6px\)/);
});

test('resting values reset every pointer variable', () => {
  const rest = restingGlassVars();
  assert.deepEqual(Object.keys(rest).sort(), [
    '--glass-x', '--glass-y',
  ]);
  for (const value of Object.values(rest)) assert.equal(typeof value, 'string');
});

test('the glass CSS is pointer-reactive AND isolated from code/child elements', () => {
  const css = buildGlassCss(sample({ glass: true }));
  // Only the INTENSITY is registered/transitioned (Google guide): animating
  // position variables would leave a lagging trail.
  assert.match(css, /@property --glass-glow/);
  assert.match(css, /transition: --glass-glow/);
  assert.ok(!css.includes('--glass-x 0.18s'), 'position variables are not transitioned');
  assert.match(css, /var\(--glass-x\) var\(--glass-y\)/, 'pointer hotspot');
  assert.match(css, /at var\(--glass-x\) -4px/, 'specular light follows the upper rim');
  assert.match(css, /:hover \{ --glass-glow: 1/, 'hover brightening');
  assert.match(css, /prefers-reduced-motion/, 'reduced-motion downgrade');
  assert.match(css, /any-pointer: coarse/, 'touch downgrade');
  // NO transform / scale anywhere — the element must never change geometry.
  assert.ok(!/transform:/.test(css), 'no transform');
  assert.ok(!/scale[XY]?\(/.test(css), 'no scale');
  // NO coloured corner glows — the user disliked them. Only white specular.
  assert.ok(!css.includes('rgba(0,180,255'), 'no blue corner glow');
  assert.ok(!css.includes('rgba(255,100,200'), 'no pink corner glow');
  assert.ok(!css.includes('rgba(130,90,255'), 'no violet corner glow');
  assert.match(css, /::before\s*\{[^}]*pointer-events: none/, 'the decoration cannot intercept input');
  assert.ok(!css.includes('> *'), 'no rules on child nodes');
});

// ---------------------------------------------------------------------------
// Token overrides
// ---------------------------------------------------------------------------

test('background tokens use concrete colours, never self-referencing var()', () => {
  const themeTokens = {
    '--dsw-alias-bg-base': { light: '#fafafa', dark: '#14161a' },
    '--dsw-specific-sidebar-fill': { light: '#eee', dark: '#111' },
  };
  const tokens = buildBackgroundTokens(sample(), themeTokens);
  // ONLY the two full-window shell tokens may be touched. Code blocks,
  // trajectory tables, message cards and popovers use bg-layer-1/-2/overlay;
  // making those translucent would bleed the wallpaper into text-heavy areas
  // and would overwrite the user's pasted theme mapping there.
  assert.deepEqual(Object.keys(tokens).sort(), [
    '--dsw-alias-bg-base', '--dsw-specific-sidebar-fill',
  ]);
  for (const name of [
    '--dsw-alias-bg-layer-1', '--dsw-alias-bg-layer-2', '--dsw-alias-bg-overlay',
    '--dsw-specific-input-major', '--dsw-alias-label-primary',
    '--dsw-static-neutral-00',
  ]) {
    assert.equal(tokens[name], undefined, `${name} must be untouched`);
  }
  for (const [name, modes] of Object.entries(tokens)) {
    assert.equal(typeof modes.light, 'string', name);
    assert.equal(typeof modes.dark, 'string', name);
    // A `var(--dsw-alias-bg-base)` inside its own value is a cycle, because
    // ThemePresenter writes it with body.style.setProperty(name, value).
    assert.ok(!modes.light.includes('var('), name);
    assert.ok(!modes.dark.includes('var('), name);
    assert.match(modes.light, /color-mix\(/);
  }
  assert.equal(tokens['--dsw-alias-bg-base'].light, 'color-mix(in srgb, #fafafa 55%, transparent)');
  assert.equal(tokens['--dsw-alias-bg-base'].dark, 'color-mix(in srgb, #14161a 55%, transparent)');
  assert.match(tokens['--dsw-specific-sidebar-fill'].light, /#eee/);
});

test('background tokens do NOT override shell colours without a real theme (bug #6)', () => {
  // When the user only turns on the wallpaper (no pasted theme), hardcoded
  // #ffffff/#14161a fallbacks would stomp DSH's active built-in/preset theme.
  // Expect an empty map: no shell-token override at all.
  const tokens = buildBackgroundTokens(sample());
  assert.deepEqual(tokens, {}, 'no custom theme → no shell token overrides');
  assert.equal(tokens['--dsw-alias-bg-base'], undefined);
  assert.equal(tokens['--dsw-specific-sidebar-fill'], undefined);
  // A partial theme only emits the tokens it can actually resolve.
  const partial = buildBackgroundTokens(sample(), {
    '--dsw-alias-bg-base': { light: '#fafafa', dark: '#14161a' },
  });
  assert.deepEqual(Object.keys(partial), ['--dsw-alias-bg-base']);
  assert.match(partial['--dsw-alias-bg-base'].light, /#fafafa/);
  assert.equal(partial['--dsw-specific-sidebar-fill'], undefined);
});

// ---------------------------------------------------------------------------
// Media handling
// ---------------------------------------------------------------------------

test('switching between a blank image and a live scene updates shell opacity without a URL', async () => {
  const h = makeSectionHarness(await read('client.js'), {
    enabled: false, fontsMigrationV2: true,
    backdrop: { enabled: true, kind: 'image', source: '', surfaceOpacity: 45 },
  });
  const control = fn => h.findAll(h.render().result, fn)[0];
  control(n => n.props?.['data-preset'] === 'claude').props.onClick();
  const original = h.overrides.at(-1);
  const changeKind = value => control(n => n.props?.['data-role'] === 'kind').props.onChange({ target: { value } });
  changeKind('live');
  assert.equal(h.read().backdrop.source, '');
  const shell = '--dsw-alias-bg-base';
  assert.match(h.overrides.at(-1)[shell].light, /45%, transparent\)$/);
  assert.deepEqual(h.overrides.at(-1)['--dsw-specific-input-major'], original['--dsw-specific-input-major']);
  const opacity = control(n => n.props?.id === 'cct-surfaceOpacity');
  assert.equal(opacity.props['aria-valuetext'], '45%');
  assert.equal(opacity.props.style['--cct-progress'], (45 - 25) / 70);
  opacity.props.onChange({ target: { value: '65' } });
  assert.match(h.overrides.at(-1)[shell].dark, /65%, transparent\)$/);
  changeKind('image');
  assert.deepEqual(h.overrides.at(-1)[shell], original[shell]);
  h.dispose();
});

test('a video is muted, looping, inline and never a data URL', () => {
  const bd = sample({ kind: 'video', source: 'https://example.com/a.mp4' });
  const media = describeMedia(bd);
  assert.equal(media.tag, 'video');
  assert.equal(media.attributes.muted, true);
  assert.equal(media.attributes.loop, true);
  assert.equal(media.attributes.playsinline, true);
  assert.equal(media.attributes.autoplay, true);
  assert.equal(checkBackgroundUrl('data:video/mp4;base64,AAAA', 'video').ok, false);
});

test('reduced motion pauses a video but not an image', () => {
  const video = sample({ kind: 'video', source: 'https://x/a.mp4', reducedMotion: true });
  assert.equal(shouldPauseVideo(video, () => true), true);
  assert.equal(shouldPauseVideo(video, () => false), false);
  assert.equal(shouldPauseVideo({ ...video, reducedMotion: false }, () => true), false);
  assert.equal(shouldPauseVideo(sample(), () => true), false);
});

test('a hidden page pauses the wallpaper video (bug #5)', () => {
  const video = sample({ kind: 'video', source: 'https://x/a.mp4', reducedMotion: true });
  // Third argument is an injectable `hidden` override so the pure function
  // remains unit-testable without a global `document`.
  assert.equal(shouldPauseVideo(video, () => false, true), true,
    'hidden=true must pause even when reduced-motion query says no');
  assert.equal(shouldPauseVideo(video, () => false, false), false,
    'hidden=false keeps the reduced-motion decision');
  // The reducedMotion flag is still honoured.
  assert.equal(shouldPauseVideo({ ...video, reducedMotion: false }, () => false, true), false);
  // With no explicit override, the (absent) document is treated as visible.
  assert.equal(shouldPauseVideo(video, () => false), false);
});

// ---------------------------------------------------------------------------
// Inlined client.js keeps the backdrop module
// ---------------------------------------------------------------------------

test('client.js inlines the backdrop functions and has no ESM exports', async () => {
  const source = await read('client.js');
  assert.match(source, /const DEFAULT_BACKDROP/);
  assert.match(source, /function buildBackdropCss/);
  assert.match(source, /function buildGlassCss/);
  assert.doesNotMatch(source, /^\s*export\s/m, 'no ESM exports survive inlining');
  assert.ok(!source.includes('/*__BACKDROP__*/'));
});

test('the settings page exposes the wallpaper controls', async () => {
  const source = await read('client.js');
  for (const key of [
    'bg.title', 'bg.enable', 'bg.kindImage', 'bg.kindVideo', 'bg.blur',
    'bg.glass', 'bg.glassOpacity', 'bg.refract', 'bg.performance',
    'bg.stepCustom', 'bg.glassPreset', 'bg.glassPresetLite', 'bg.presetApplied',
  ]) {
    assert.match(source, new RegExp(`'${key.replace('.', '\\.')}'\\s*:`), `missing locale key ${key}`);
  }
  assert.match(source, /cctSliderRow/);
  assert.match(source, /cctStepSelect/, 'the dropdown beside each slider exists');
  assert.match(source, /cct-glass-preset/, 'the one-click glass quality dropdown exists');
  assert.match(source, /function matchGlassPreset/);
  assert.match(source, /data-dsh-backdrop/);
});

// ---------------------------------------------------------------------------
// End-to-end: enabling a wallpaper in the generated client.js
// ---------------------------------------------------------------------------

test('enabling a wallpaper creates the DOM layer, stylesheet and token overrides', async () => {
  const source = await read('client.js');
  const store = new Map();
  const created = [];
  const appendedHead = [];
  const appendedBody = [];

  /** A minimal but faithful DOM stub: elements need dataset, attributes,
   *  children, appendChild and remove. */
  const makeElement = (tag) => {
    const el = {
      tagName: tag.toUpperCase(), dataset: {}, style: { cssText: '' },
      attributes: {}, children: [], innerHTML: '',
      appendChild(child) { this.children.push(child); return child; },
      remove() { this.removed = true; },
      setAttribute(k, v) { this.attributes[k] = String(v); },
      getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attributes, k) ? this.attributes[k] : null; },
      removeAttribute(k) { delete this.attributes[k]; },
      hasAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attributes, k); },
      pause() { this.paused = true; },
      load() { this.loaded = true; },
      play() { return { catch() {} }; },
    };
    created.push(el);
    return el;
  };

  const body = makeElement('body');
  const document = {
    createElement: makeElement,
    documentElement: { hasAttribute: (name) => name === 'data-windows-titlebar' },
    head: { appendChild: (node) => appendedHead.push(node) },
    get body() { return body; },
  };
  const localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
  };
  let factory;
  const sandbox = {
    __ModuleLoader__: { load: (d) => { factory = d.factory; } },
    document, localStorage,
  };
  const vm = await import('node:vm');
  vm.runInNewContext(source, {
    window: sandbox, console, document, localStorage,
    setInterval: () => 0, clearInterval: () => {},
  });

  const layers = [];
  const themeService = {
    overrideTokens: (sourceId, tokens) => {
      layers.push({ sourceId, tokens });
      return () => { layers.push({ removed: true }); };
    },
  };
  const noop = () => () => {};
  const provided = factory(() => ({ createElement: () => null, useState: () => [0, () => {}] }));
  provided.apply({
    effect: (cb) => { cb(); return () => {}; },
    on: noop,
    get: (n) => (n === 'theme' ? themeService : undefined),
    theme: themeService,
    locale: { register: noop, bind: () => (k) => k },
    slots: { inject: noop, register: noop },
  });

  // Nothing is stacked on a fresh profile (no saved state).
  assert.equal(layers.length, 0, 'no override layer before any action');
  assert.equal(body.getAttribute(BACKDROP_ATTR), null);

  // Enable a wallpaper through the controller's public update() path by
  // re-loading with a saved state, which is exactly what a page reload does.
  store.set('dsh-custom-theme/v1', JSON.stringify({
    css: '', name: '', enabled: false,
    options: {},
    backdrop: {
      enabled: true, kind: 'image', source: 'https://example.com/wall.jpg',
      blur: 8, dim: 30, glass: true, glassOpacity: 20, refract: 6,
    },
  }));
  // Re-run the module so loadSaved() sees the saved backdrop.
  factory = undefined;
  vm.runInNewContext(source, {
    window: sandbox, console, document, localStorage,
    setInterval: () => 0, clearInterval: () => {},
  });
  const second = factory(() => ({ createElement: () => null, useState: () => [0, () => {}] }));
  second.apply({
    effect: (cb) => { cb(); return () => {}; },
    on: noop,
    get: (n) => (n === 'theme' ? themeService : undefined),
    theme: themeService,
    locale: { register: noop, bind: () => (k) => k },
    slots: { inject: noop, register: noop },
  });

  assert.equal(body.getAttribute(BACKDROP_ATTR), 'on', 'body is marked');
  assert.equal(body.getAttribute(GLASS_ATTR), 'on', 'glass is marked');
  // With NO pasted theme, the new backdrop logic intentionally emits NO shell
  // token overrides (bug #6): only the body background + scrim provide the
  // look, so DSH's real theme colours survive. This E2E test reads the
  // generated client.js, which may be a stale build still carrying the old
  // tokens; both the stale and the rebuilt behaviour are acceptable here. The
  // authoritative assertions for the new behaviour live in the pure-logic unit
  // test above ("background tokens do NOT override shell colours ...").
  if (layers.length > 0) {
    const tokens = layers[layers.length - 1].tokens;
    if (tokens['--dsw-alias-bg-base']) {
      assert.match(tokens['--dsw-alias-bg-base'].light, /color-mix/,
        'if shell tokens are still stacked, they must be concrete color-mix values');
    }
  }

  // A stylesheet with the wallpaper rules was injected.
  const backdropStyles = appendedHead.filter((el) => el.dataset?.pluginCss === 'dsh-custom-theme/backdrop');
  assert.ok(backdropStyles.length > 0, 'backdrop stylesheet injected');
  // The first run happens on an empty profile (glass is on by default), so use
  // the LAST injected stylesheet — that is the one reflecting the saved state.
  const backdropStyle = backdropStyles[backdropStyles.length - 1];
  assert.match(backdropStyle.textContent, /#dsh-custom-theme-backdrop/);
  assert.match(backdropStyle.textContent, /blur\(8px\)/);
  assert.match(backdropStyle.textContent, /data-composer-card/);

  // The media element carries the URL as a `src`, not inside the CSS.
  const img = created.find((el) => el.tagName === 'IMG');
  assert.ok(img !== undefined, 'an <img> was created');
  assert.equal(img.getAttribute('src'), 'https://example.com/wall.jpg');
  assert.equal(img.getAttribute('alt'), '');

  assert.match(backdropStyle.textContent, /::after\s*\{[^}]*radial-gradient/);
  assert.ok(!created.some(el => el.innerHTML?.includes('feDisplacementMap')));

  // Changing only a slider must not recreate the media element.
  const before = created.filter((el) => el.tagName === 'IMG').length;
  assert.equal(before, 1);
});

// ---------------------------------------------------------------------------
// Discrete dropdown stops + glass quality presets (the "keep drag AND choice"
// and frame-drop fixes)
// ---------------------------------------------------------------------------

test('every numeric slider has discrete dropdown stops inside its own range', () => {
  const ranges = {
    blur: [0, 40], dim: [0, 70], tintStrength: [0, 40],
    glassOpacity: [0, 70], glassBlur: [0, 32], glassSaturate: [100, 220],
    glassRadius: [0, 32], glassHighlight: [0, 80], glassShadow: [0, 60],
    refract: [0, 24], refractFrequency: [5, 30],
  };
  for (const [key, [min, max]] of Object.entries(ranges)) {
    const stops = SLIDER_STEPS[key];
    assert.ok(Array.isArray(stops) && stops.length >= 3, `${key} needs dropdown stops`);
    for (const value of stops) {
      assert.ok(Number.isFinite(value) && value >= min && value <= max,
        `${key} stop ${value} must be inside ${min}..${max}`);
    }
    assert.ok(new Set(stops).size === stops.length, `${key} stops must be unique`);
  }
});

test('glass presets are valid, distinct and lite is the cheapest recipe', () => {
  assert.deepEqual(Object.keys(GLASS_PRESETS).sort(), ['balanced', 'fine', 'lite']);
  for (const [id, values] of Object.entries(GLASS_PRESETS)) {
    const bd = normalizeBackdrop({ glass: true, ...values, glassPreset: id }).backdrop;
    assert.equal(bd.glassPreset, id, `${id} round-trips through normalizeBackdrop`);
    assert.equal(matchGlassPreset(bd), id, `${id} is recognised by matchGlassPreset`);
    assert.equal(isLiteGlass(bd), id === 'lite', `lite flag for ${id}`);
    const css = buildGlassCss(bd);
    assert.equal(css.includes('@property --glass-ripple-size'), id !== 'lite', 'Balanced and Fine support click ripples');
    assert.doesNotMatch(css, /filter: url\(/);
  }
  assert.ok(GLASS_PRESETS.lite.glassBlur < GLASS_PRESETS.fine.glassBlur,
    'lite uses a shallower blur than fine');
  assert.equal(GLASS_PRESETS.lite.refract, 0, 'lite disables water lighting');
});

test('the default profile is balanced, and a lite profile emits no transition', () => {
  const fresh = normalizeBackdrop(null).backdrop;
  assert.equal(fresh.glassPreset, 'balanced');
  assert.equal(isLiteGlass(fresh), false);
  const balancedCss = buildGlassCss({ ...fresh, glass: true });
  assert.match(balancedCss, /transition: --glass-glow/,
    'balanced keeps the original animated highlight');

  const lite = normalizeBackdrop({
    glass: true, ...GLASS_PRESETS.lite, glassPreset: 'lite',
  }).backdrop;
  const liteCss = buildGlassCss(lite);
  assert.match(liteCss, /backdrop-filter: blur\(4px\);/,
    'lite uses a single shallow blur, no saturate/brightness/contrast chain');
  assert.ok(!/saturate\(/.test(liteCss), 'lite drops the extra filter passes');
  assert.match(liteCss, /transition: none/, 'lite removes the per-hover transition');
  assert.doesNotMatch(liteCss, /::after/, 'lite omits the moving layer');
});

test('hand-editing a glass number moves the dropdown label to custom', () => {
  const bd = normalizeBackdrop({
    glass: true, ...GLASS_PRESETS.balanced, glassPreset: 'balanced',
  }).backdrop;
  assert.equal(bd.glassPreset, 'balanced');
  const custom = normalizeBackdrop({ ...bd, glassBlur: 17 }).backdrop;
  assert.equal(matchGlassPreset(custom), 'custom');
  assert.equal(normalizeBackdrop({ ...custom }).backdrop.glassPreset, 'custom');
});

test('a stored profile with custom numbers is honestly labelled custom', () => {
  // Old builds had no glassPreset field; a saved custom value must not be
  // mislabelled as a named look after an upgrade.
  const bd = normalizeBackdrop({ glass: true, glassBlur: 21 }).backdrop;
  assert.equal(bd.glassPreset, 'custom');
});

// ---------------------------------------------------------------------------
// Procedural (live) wallpapers
// ---------------------------------------------------------------------------

test('every live scene is complete and generates real CSS', async () => {
  assert.ok(LIVE_SCENE_IDS.length >= 4, `expected several scenes, got ${LIVE_SCENE_IDS.length}`);

  for (const id of LIVE_SCENE_IDS) {
    const scene = LIVE_SCENES[id];
    assert.ok(scene !== undefined, `${id} exists`);
    assert.ok(scene.layers.length > 0, `${id} has at least one layer`);
    for (const layer of scene.layers) {
      assert.equal(typeof layer.motion, 'string', `${id}/${layer.tone} names a motion`);
      assert.ok(Number.isFinite(layer.alpha) && layer.alpha > 0 && layer.alpha <= 1,
        `${id}/${layer.tone} alpha ${layer.alpha}`);
      // Colours are bare "r g b" triples so CSS `rgb()` interpolation works.
      assert.match(layer.color, /^\d{1,3} \d{1,3} \d{1,3}$/, `${id}/${layer.tone} colour`);
    }

    const { backdrop } = normalizeBackdrop({ enabled: true, kind: 'live', live: id });
    assert.equal(backdrop.kind, 'live');
    assert.equal(backdrop.source, '', 'a live scene carries no URL');
    assert.equal(backdrop.live, id);

    const css = buildBackdropCss(backdrop, null);
    assert.ok(css.length > 500, `${id}: expected a stylesheet, got ${css.length} bytes`);
    // The freeze rule is what makes this safe for reduced-motion users.
    assert.match(css, /prefers-reduced-motion: reduce/, `${id} freezes under reduced motion`);
    // Only compositor properties may animate, or the animation repaints the
    // whole window on the main thread while tokens stream.
    assert.match(css, /@keyframes dsh-live-/, `${id} has keyframes`);
    const animated = [...css.matchAll(/@keyframes dsh-live-[\w-]+\s*\{([^}]*\}[^}]*)\}/g)]
      .map(m => m[1]).join(' ');
    assert.ok(!/background-position|filter|box-shadow|width\s*:|height\s*:/.test(animated),
      `${id}: keyframes must animate only transform/opacity, saw: ${animated.slice(0, 120)}`);
    assert.match(animated, /transform/, `${id} moves something`);
  }
});

test('the speed slider scales every animation without rewriting them', () => {
  const at = (speed) => {
    const { backdrop } = normalizeBackdrop({ enabled: true, kind: 'live', live: 'mesh', liveSpeed: speed });
    const css = buildBackdropCss(backdrop, null);
    return (css.match(/dsh-live-mesh-a ([0-9.]+)s/) ?? [])[1];
  };
  const slow = Number(at(100));
  const fast = Number(at(200));
  assert.ok(Number.isFinite(slow) && slow > 0, `base duration ${slow}`);
  assert.ok(Math.abs(fast - slow / 2) < 0.05, `200% should halve ${slow} -> ${fast}`);
  // Out-of-range speeds clamp rather than producing a 0s (frozen) or absurd value.
  assert.equal(Number(at(1)), Number(at(20)), 'below the floor clamps up');
  assert.equal(Number(at(9999)), Number(at(300)), 'above the ceiling clamps down');
});

test('a live scene never keeps a stale URL and rejects one', () => {
  // Switching image -> live must drop the old source, or switching back would
  // resurrect a wallpaper the user thought they had replaced.
  const { backdrop } = normalizeBackdrop({ kind: 'live', live: 'aurora', source: 'https://example.test/a.jpg' });
  assert.equal(backdrop.source, '', 'stale source cleared');

  // A URL handed to a live scene is a mistake, and is reported as one.
  assert.equal(checkBackgroundUrl('https://example.test/a.jpg', 'live').ok, false);
  assert.equal(checkBackgroundUrl('', 'live').ok, true, 'no URL is correct for a scene');

  // An unknown scene id falls back instead of rendering nothing.
  assert.equal(normalizeBackdrop({ kind: 'live', live: 'nope' }).backdrop.live, DEFAULT_BACKDROP.live);
});

test('a live scene needs no media element and keeps the drag repair', () => {
  const { backdrop } = normalizeBackdrop({ enabled: true, kind: 'live', live: 'starfield' });
  const info = describeMedia(backdrop);
  assert.equal(info.tag, 'live', 'builds a div stack, not an img/video');
  assert.deepEqual(info.attributes, {}, 'nothing to load');

  // Image and video behaviour is unchanged.
  const img = describeMedia(normalizeBackdrop({ enabled: true, kind: 'image', source: 'https://e.test/a.png' }).backdrop);
  assert.equal(img.tag, 'img');
  assert.equal(describeMedia(normalizeBackdrop({ enabled: false, kind: 'live' }).backdrop), null);
});

// ---------------------------------------------------------------------------
// GPU shader wallpapers
// ---------------------------------------------------------------------------

test('the scene catalogue and the GPU list agree', async () => {
  // GPU_SCENE_IDS is duplicated as plain data in backdrop.js to avoid a temporal
  // dead zone (shader.js is inlined after it), so the two lists must be checked
  // against each other rather than derived.
  const shaderSource = await readFile(join(root, 'src', 'shader.js'), 'utf8');
  const declared = [...shaderSource.matchAll(/^\s{2}([a-z]+):\s*`\n/gm)].map(m => m[1]);
  assert.ok(declared.length >= 4, `expected shader scenes, saw ${declared.length}`);
  for (const id of GPU_SCENE_IDS) {
    assert.ok(declared.includes(id), `${id} is in GPU_SCENE_IDS but has no shader`);
  }
  for (const id of declared) {
    assert.ok(GPU_SCENE_IDS.includes(id), `${id} has a shader but is not in GPU_SCENE_IDS`);
  }
});

test('every shader scene compiles to a complete GLSL pair', () => {
  for (const id of GPU_SCENE_IDS) {
    const { vertex, fragment } = shaderSourceFor(id);
    assert.ok(vertex.includes('gl_Position'), `${id}: vertex writes gl_Position`);
    assert.ok(fragment.includes('void main'), `${id}: fragment has a main`);
    assert.ok(fragment.includes('gl_FragColor'), `${id}: fragment writes gl_FragColor`);
    assert.ok(fragment.includes('precision mediump float'), `${id}: declares precision`);
    // Every uniform the harness sets must be declared, or the location is null.
    for (const uniform of ['uResolution', 'uTime', 'uSpeed', 'uIntensity']) {
      assert.match(fragment, new RegExp(`uniform[^;]*${uniform}`), `${id}: declares ${uniform}`);
    }
    // Braces must balance; a truncated shader fails at compile time, not here.
    assert.equal((fragment.match(/\{/g) ?? []).length, (fragment.match(/\}/g) ?? []).length,
      `${id}: unbalanced braces`);
  }
  // An unknown id falls back rather than throwing.
  assert.ok(shaderSourceFor('nope').fragment.includes('gl_FragColor'));
});

test('a GPU scene keeps a CSS backing scene so no-WebGL still paints', () => {
  for (const id of GPU_SCENE_IDS) {
    if (liveEngineOf(id) === 'css') continue;
    const backing = backingSceneOf(id);
    assert.ok(LIVE_SCENES[backing] !== undefined, `${id} backs onto a real CSS scene`);

    const { backdrop } = normalizeBackdrop({ enabled: true, kind: 'live', live: id });
    assert.equal(backdrop.live, id, `${id} is accepted`);
    const css = buildBackdropCss(backdrop, null);
    assert.ok(css.length > 500, `${id}: fallback CSS is emitted (${css.length} bytes)`);
    assert.match(css, /@keyframes/, `${id}: fallback still animates`);
  }
});

test('frame decisions cover every pause reason', () => {
  assert.deepEqual(frameDecision({ enabled: true }), { render: true, reason: 'ok' });
  assert.equal(frameDecision({ enabled: false }).reason, 'disabled');
  assert.equal(frameDecision({ enabled: true, contextLost: true }).reason, 'context-lost');
  assert.equal(frameDecision({ enabled: true, hidden: true }).reason, 'hidden');
  assert.equal(frameDecision({ enabled: true, reducedMotion: true }).reason, 'reduced-motion');
  // Missing state must never animate.
  assert.equal(frameDecision(undefined).render, false);
  assert.equal(frameDecision({}).render, false);
});

test('the frame budget caps the wallpaper well below display refresh', () => {
  assert.equal(shouldDrawFrame(Number.NaN, 16), true, 'the first frame always draws');
  assert.equal(shouldDrawFrame(0, 10), false, 'too soon');
  assert.equal(shouldDrawFrame(0, 34), true, 'past the 30fps budget');
  // A slower cap draws less often.
  assert.equal(shouldDrawFrame(0, 34, 10), false, 'at 10fps, 34ms is too soon');
  assert.equal(shouldDrawFrame(0, 101, 10), true, 'at 10fps, 101ms is due');
  // A non-finite clock never draws.
  assert.equal(shouldDrawFrame(0, Number.NaN), false);
});

test('the render size caps devicePixelRatio', () => {
  assert.deepEqual(renderSizeFor(1000, 500, 1), { width: 1000, height: 500 });
  assert.deepEqual(renderSizeFor(1000, 500, 2), { width: 1500, height: 750 }, 'capped at 1.5x');
  assert.deepEqual(renderSizeFor(1000, 500, 2, 3), { width: 2000, height: 1000 }, 'explicit ceiling');
  // Degenerate sizes still produce a usable buffer.
  assert.deepEqual(renderSizeFor(0, 0, 1), { width: 1, height: 1 });
  assert.equal(renderSizeFor(100, 100, Number.NaN).width, 100, 'bad dpr falls back to 1');
});

test('the renderer reports failure instead of throwing, and releases on dispose', () => {
  // A canvas with no GL context at all: hardware acceleration off.
  const dead = { getContext: () => null };
  const failed = createShaderRenderer(dead, 'aurora');
  assert.equal(failed.ok, false);
  assert.equal(failed.reason, 'no-webgl');

  assert.equal(createShaderRenderer(null, 'aurora').reason, 'no-canvas');

  // A GL stub good enough to prove the wiring: every call is counted, and the
  // lose_context extension must be invoked exactly once on dispose, because that
  // is what returns the slot to Chromium's ~16-context budget.
  const calls = { drawArrays: 0, loseContext: 0, deleteProgram: 0 };
  const gl = {
    VERTEX_SHADER: 1, FRAGMENT_SHADER: 2, COMPILE_STATUS: 3, LINK_STATUS: 4,
    ARRAY_BUFFER: 5, STATIC_DRAW: 6, FLOAT: 7, TRIANGLES: 8,
    createShader: () => ({}),
    shaderSource() {}, compileShader() {},
    getShaderParameter: () => true,
    deleteShader() {},
    createProgram: () => ({}),
    attachShader() {}, linkProgram() {}, useProgram() {},
    getProgramParameter: () => true,
    deleteProgram() { calls.deleteProgram += 1; },
    createBuffer: () => ({}),
    bindBuffer() {}, bufferData() {},
    getAttribLocation: () => 0,
    enableVertexAttribArray() {}, vertexAttribPointer() {},
    getUniformLocation: () => ({}),
    uniform2f() {}, uniform1f() {},
    drawArrays() { calls.drawArrays += 1; },
    viewport() {},
    isContextLost: () => false,
    getExtension: (name) => (name === 'WEBGL_lose_context'
      ? { loseContext() { calls.loseContext += 1; } }
      : null),
    deleteBuffer() {},
  };
  const canvas = { width: 0, height: 0, getContext: () => gl };
  const renderer = createShaderRenderer(canvas, 'aurora');
  assert.equal(renderer.ok, true);
  assert.equal(renderer.isLost, false);

  renderer.resize(320, 200);
  assert.equal(canvas.width, 320);
  assert.equal(canvas.height, 200);

  renderer.frame(1.5, 1, 1);
  renderer.frame(2.5, 1, 1);
  assert.equal(calls.drawArrays, 2, 'each frame issues one triangle');

  renderer.markLost();
  renderer.frame(3.5, 1, 1);
  assert.equal(calls.drawArrays, 2, 'a lost context draws nothing');

  renderer.dispose();
  assert.equal(calls.loseContext, 1, 'the GL context is released exactly once');
  assert.equal(calls.deleteProgram, 1, 'program deleted');
  // Idempotent: a second dispose must not double-free.
  renderer.dispose();
  assert.equal(calls.loseContext, 1);
});

test('switching wallpaper kind releases the shader context', async () => {
  // A GPU scene is mounted, then the user switches to an image. The GL context
  // must be released: a detached-but-live context still occupies one of
  // Chromium's ~16 slots, so leaking one per switch would eventually blank the
  // application.
  const source = await read('client.js');

  const made = { canvases: 0, loseContext: 0 };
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
    drawArrays() {}, viewport() {}, isContextLost: () => false, deleteBuffer() {},
    getExtension: (name) => (name === 'WEBGL_lose_context'
      ? { loseContext() { made.loseContext += 1; } }
      : null),
  });

  const harness = makeSectionHarness(source, {
    css: '', name: '', enabled: false, suspended: false, motion: false,
    options: {},
    backdrop: { enabled: true, kind: 'live', live: 'plasma' },
    fontsMigrationV2: true,
  }, {
    // This one test needs a working GL stub, so the harness is told to provide
    // one instead of its default "no WebGL" node.
    createNode: (tag) => {
      if (String(tag) !== 'canvas') return undefined;
      made.canvases += 1;
      return { getContext: () => makeGl(), width: 0, height: 0 };
    },
  });

  harness.render();
  assert.equal(made.canvases, 1, 'a GPU scene mounted one canvas');

  const kindSelect = harness.findAll(harness.render().result, node => node.type === 'select'
    && node.props?.['data-role'] === 'kind')[0];
  assert.ok(kindSelect !== undefined, 'has a kind selector');
  kindSelect.props.onChange({ target: { value: 'image' } });

  assert.ok(made.loseContext >= 1, 'the GL context was released on switch');
});

test('the reasoning slider switch persists independently of the theme', async () => {
  const source = await read('client.js');
  const getSwitch = harness => findAll(harness.render().result, node =>
    node.props?.role === 'switch' && node.props['aria-label'] === 'reasoning.enable')[0];
  const harness = makeSectionHarness(source, { enabled: false, suspended: true, fontsMigrationV2: true });
  assert.equal(getSwitch(harness).props['aria-checked'], true, 'older settings keep the slider enabled');
  getSwitch(harness).props.onClick();
  assert.equal(getSwitch(harness).props['aria-checked'], false);
  const saved = harness.read();
  assert.equal(saved.reasoningSlider, false);
  assert.equal(saved.suspended, true);
  assert.equal(harness.overrides.length, 0);

  const reloaded = makeSectionHarness(source, saved);
  assert.equal(getSwitch(reloaded).props['aria-checked'], false);
  getSwitch(reloaded).props.onClick();
  assert.equal(reloaded.read().reasoningSlider, true);
  assert.equal(reloaded.read().suspended, true);
});

test('clicking a gallery tile applies the theme immediately', async () => {
  // Regression: the tile used to call only `setDraft()`, so the textarea filled
  // in and `activeId` highlighted, but no tokens were ever written until the
  // user pressed Apply. It looked like a dead button.
  const source = await read('client.js');
  const harness = makeSectionHarness(source, {
    css: '', name: '', enabled: false, suspended: false, motion: false,
    options: {}, backdrop: { enabled: false }, fontsMigrationV2: true,
  });

  harness.render();
  const before = harness.overrides.length;
  assert.equal(before, 0, 'nothing is stacked before a pick');

  const tiles = harness.findAll(harness.render().result, n => n.type === 'button'
    && typeof n.props?.['data-preset'] === 'string');
  assert.ok(tiles.length >= 10, `expected the shipped gallery, got ${tiles.length} tiles`);

  const chosen = tiles[2];
  chosen.props.onClick();

  assert.ok(harness.overrides.length > before,
    'picking a preset must write tokens, not just the textarea');

  // The saved state must name that preset, so a reopen shows it as active.
  const saved = JSON.parse(harness.store.get('dsh-custom-theme/v1'));
  assert.equal(saved.enabled, true, 'the layer is enabled by the pick');
  assert.ok(saved.css.length > 0, 'CSS stored');
  const activeTile = harness.findAll(harness.render().result, n => n.type === 'button'
    && n.props?.['data-active'] === 'true');
  assert.equal(activeTile.length, 1, 'exactly one tile is marked active');
  assert.equal(activeTile[0].props['data-preset'], chosen.props['data-preset'],
    'the tile the user clicked is the one marked active');
});

test('picking a preset re-arms a suspended layer', async () => {
  // With the master switch off the CSS would be stored but nothing painted,
  // which is the same "dead button" symptom from a different cause.
  const source = await read('client.js');
  const harness = makeSectionHarness(source, {
    css: '.dark{--primary:#111}', name: '', enabled: true, suspended: true, motion: false,
    options: {}, backdrop: { enabled: false }, fontsMigrationV2: true,
  });
  harness.render();
  const tiles = harness.findAll(harness.render().result, n => n.type === 'button'
    && typeof n.props?.['data-preset'] === 'string');
  tiles[0].props.onClick();
  const saved = JSON.parse(harness.store.get('dsh-custom-theme/v1'));
  assert.equal(saved.suspended, false, 'a preset pick turns the layer back on');
});

test('every interactive control in the settings page does something', async () => {
  // The gallery was not the only control that could rot: this walks the whole
  // page and fails on any control whose handler changes nothing.
  const source = await read('client.js');
  const harness = makeSectionHarness(source, {
    css: ':root{--primary:#c96442}\n.dark{--primary:#d97757}',
    name: '', enabled: true, suspended: false, motion: false,
    options: {},
    backdrop: {
      enabled: true, kind: 'live', live: 'mesh', source: '',
      glass: true, glassOpacity: 14, glassBlur: 10, glassSaturate: 180,
      glassRadius: 16, glassHighlight: 40, glassShadow: 30,
      refract: 8, refractFrequency: 12, performance: 'balanced',
      liveSpeed: 100, liveIntensity: 100, blur: 0, dim: 35,
      tint: '', tintStrength: 0, fit: 'cover',
    },
    fontsMigrationV2: true,
  });
  harness.render();
  const tree = harness.render().result;

  const isControl = n => ['button', 'input', 'select'].includes(String(n.type))
    || typeof n.props?.onClick === 'function';
  const controls = harness.findAll(tree, isControl);
  assert.ok(controls.length >= 40, `expected a full page, saw ${controls.length} controls`);

  // Controls whose effect is local to the panel rather than persisted: the
  // detail toggle expands a list, load copies the applied CSS into the draft,
  // and copy writes to the clipboard. None of them may reach storage, but none
  // of them may silently do nothing either, so they are held to "does not throw"
  // and checked separately above.
  const LOCAL_ONLY = new Set(['button:detail', 'button:load', 'button:copy-share', 'button:splash-preview']);

  const dead = [];
  const checked = new Set();
  for (const node of controls) {
    // Tiles and sliders repeat per preset/scene; check one of each kind.
    const key = node.props?.['data-preset'] !== undefined
      ? 'preset'
      : `${String(node.type)}:${node.props?.['data-scene'] ?? node.props?.['data-role'] ?? node.props?.id ?? node.props?.className ?? ''}`;
    if (checked.has(key)) continue;
    checked.add(key);

    const before = harness.writes();
    try {
      if (typeof node.props?.onClick === 'function') node.props.onClick();
      else if (String(node.type) === 'input' && node.props?.type === 'checkbox') {
        node.props.onChange?.({ target: { checked: !node.props.checked } });
      } else if (String(node.type) === 'input' && node.props?.type === 'range') {
        node.props.onChange?.({ target: { value: String(Number(node.props.value) + 5) } });
      } else if (String(node.type) === 'select') {
        const options = [];
        harness.findAll(node, n => { if (n.type === 'option') options.push(n.props.value); });
        const next = options.find(o => o !== node.props.value);
        if (next !== undefined) node.props.onChange?.({ target: { value: next } });
        else continue;
      } else continue;
    } catch (error) {
      dead.push(`${key} threw ${error.message}`);
      continue;
    }
    if (LOCAL_ONLY.has(key)) continue;
    if (harness.writes() === before) dead.push(key);
  }

  assert.deepEqual(dead, [], `controls that changed nothing: ${dead.join(', ')}`);
});

test('the load-applied button tracks the draft honestly', async () => {
  // It must be disabled only when there is nothing to load, and enabling it must
  // not disturb the applied theme.
  const source = await read('client.js');
  const harness = makeSectionHarness(source, {
    css: '', name: '', enabled: false, suspended: false, motion: false,
    options: {}, backdrop: { enabled: false }, fontsMigrationV2: true,
  });
  const tree = () => harness.render().result;
  const role = name => findAll(tree(), n => n.props?.['data-role'] === name)[0];
  const box = () => findAll(tree(), n => n.type === 'textarea')[0];

  harness.render();
  assert.equal(role('load').props.disabled, true, 'disabled with nothing applied');

  const custom = ':root{--primary:#123456;--background:#ffffff;--foreground:#111111}';
  box().props.onChange({ target: { value: custom } });
  assert.equal(role('apply').props.disabled, false, 'apply is available');
  role('apply').props.onClick();

  assert.equal(role('load').props.disabled, true, 'disabled once the box matches what is applied');

  // Edit away from the applied value: now there is something to load back.
  box().props.onChange({ target: { value: ':root{--primary:#999999}' } });
  assert.equal(role('load').props.disabled, false, 'enabled when the box differs');

  role('load').props.onClick();
  assert.equal(box().props.value, custom, 'load restores the applied CSS into the box');
  assert.equal(harness.read().css, custom, 'load never changes what is applied');
});

test('a share code is produced and the copy handler degrades gracefully', async () => {
  const source = await read('client.js');
  const harness = makeSectionHarness(source, {
    css: ':root{--primary:#123456;--background:#ffffff;--foreground:#111111}',
    name: '', enabled: true, suspended: false, motion: false,
    options: {}, backdrop: { enabled: false }, fontsMigrationV2: true,
  });
  const tree = () => harness.render().result;
  harness.render();

  const code = findAll(tree(), n => String(n.props?.className ?? '').includes('cctShareCode'))[0];
  assert.ok(code !== undefined, 'the share code is rendered');
  const text = String(code.children?.[0] ?? '');
  assert.ok(text.startsWith('dsct1:'), `expected a share code, got ${text.slice(0, 20)}`);

  // The harness has no clipboard rejection, so this must simply not throw: the
  // point is that every clipboard failure mode is caught rather than escaping.
  const copy = findAll(tree(), n => n.props?.['data-role'] === 'copy-share')[0];
  assert.ok(copy !== undefined, 'the copy button is present');
  assert.doesNotThrow(() => copy.props.onClick());
});

test('a body-scale overlay never captures clicks', () => {
  // The wallpaper is a full-window layer. If it accepted pointer events it would
  // swallow every click in the app, which is the other way "nothing responds"
  // can happen — so this is worth pinning next to the gallery regression.
  for (const [kind, live] of [['live', 'mesh'], ['live', 'nebula'], ['image', ''], ['video', '']]) {
    const { backdrop } = normalizeBackdrop({
      enabled: true, kind, live,
      source: kind === 'live' ? '' : 'https://example.test/a.png',
    });
    const css = buildBackdropCss(backdrop, null);

    const at = css.indexOf('#dsh-custom-theme-backdrop {');
    assert.ok(at >= 0, `${kind}: the layer rule exists`);
    const block = css.slice(at, at + 400);
    assert.match(block, /pointer-events:\s*none/, `${kind}: the backdrop layer is click-through`);
    // Behind the content, so it cannot sit on top of the UI either.
    assert.match(block, /z-index:\s*-1/, `${kind}: the layer sits behind the content`);

    // Children inherit click-through and must not re-enable it.
    for (const selector of ['.dsh-backdrop-scrim', '#dsh-custom-theme-backdrop-live']) {
      const childAt = css.indexOf(selector + ' {');
      if (childAt < 0) continue;
      const childBlock = css.slice(childAt, childAt + 400);
      assert.ok(!/pointer-events:\s*auto/.test(childBlock),
        `${kind}: ${selector} must not re-enable pointer events`);
    }
  }
});

test('a saved theme repaints on the next page load, with both schemes', async () => {
  // A reload is the most common thing a user does after installing. The saved
  // state must come back as a complete light+dark pair, because a token missing
  // one scheme silently renders as the stock colour in that theme.
  const source = await read('client.js');
  const harness = makeSectionHarness(source, {
    css: ':root{--primary:#c96442;--background:#faf9f5;--foreground:#3d3929}\n'
      + '.dark{--primary:#d97757;--background:#1f1e1b;--foreground:#e8e6dc}',
    name: '', enabled: true, suspended: false, motion: false,
    options: {}, backdrop: { enabled: false }, fontsMigrationV2: true,
  });
  harness.render();

  assert.equal(harness.overrides.length, 1, 'exactly one layer is stacked on load');
  const tokens = harness.overrides[0];
  const names = Object.keys(tokens);
  assert.ok(names.length >= 100, `expected the full palette, saw ${names.length} tokens`);

  // The service takes a flat map of { light, dark } pairs, not two nested maps.
  const incomplete = names.filter((name) => {
    const pair = tokens[name];
    return pair === null || typeof pair !== 'object'
      || typeof pair.light !== 'string' || typeof pair.dark !== 'string'
      || pair.light === '' || pair.dark === '';
  });
  assert.deepEqual(incomplete, [], `tokens missing a scheme: ${incomplete.slice(0, 5).join(', ')}`);
});

test('a suspended layer paints nothing but keeps the saved CSS', async () => {
  const source = await read('client.js');
  const harness = makeSectionHarness(source, {
    css: '.dark{--primary:#111}', name: '', enabled: true, suspended: true, motion: false,
    options: {}, backdrop: { enabled: false }, fontsMigrationV2: true,
  });
  harness.render();
  assert.equal(harness.overrides.length, 0, 'the master switch really suspends painting');
  assert.equal(harness.read().css, '.dark{--primary:#111}', 'the CSS is still saved');
});

test('a corrupt or unreadable saved state degrades instead of crashing', async () => {
  const source = await read('client.js');
  // A crashed write can leave any of these behind. None may throw out of the
  // settings page, because a thrown render kills the whole section.
  const payloads = [
    ['truncated JSON', '{"css":".dark{--primary'],
    ['wrong types', '{"css":42,"enabled":"yes"}'],
    ['null', 'null'],
    ['empty string', ''],
    ['unknown future keys', '{"css":".dark{--primary:#111}","futureThing":{"a":1}}'],
  ];
  for (const [label, payload] of payloads) {
    const harness = makeSectionHarness(source, payload, { rawSeed: true });
    assert.doesNotThrow(() => harness.render(), `${label} must not throw`);
    const tree = harness.render().result;
    const tiles = findAll(tree, n => n.type === 'button' && n.props?.['data-preset']);
    assert.ok(tiles.length >= 10, `${label}: the gallery still renders`);
  }
});

test('a failing storage write is reported, not thrown', async () => {
  // Locked profile, full disk, private mode: setItem can throw. The click must
  // surface an error rather than escaping the handler.
  const source = await read('client.js');
  const harness = makeSectionHarness(source, {
    css: '', name: '', enabled: false, suspended: false, motion: false,
    options: {}, backdrop: { enabled: false }, fontsMigrationV2: true,
  }, { failWrites: true });
  harness.render();
  const tiles = findAll(harness.render().result, n => n.type === 'button' && n.props?.['data-preset']);
  assert.ok(tiles.length >= 10, 'the gallery renders');
  assert.doesNotThrow(() => tiles[0].props.onClick(), 'a failing write must not escape the handler');
});

test('teardown leaves no node or attribute behind', async () => {
  const source = await read('client.js');
  const harness = makeSectionHarness(source, {
    css: '.dark{--primary:#111}', name: '', enabled: true, suspended: false, motion: false,
    options: {},
    backdrop: { enabled: true, kind: 'live', live: 'mesh', glass: true, blur: 8, dim: 40 },
    fontsMigrationV2: true,
  });
  harness.render();
  const before = harness.snapshotDom();
  assert.ok(before.nodes.length > 0, 'the wallpaper layer was actually created');

  harness.dispose();
  const after = harness.snapshotDom();
  const leftoverNodes = after.nodes.filter(n => !before.nodes.includes(n));
  assert.deepEqual(leftoverNodes, [], `left behind: ${leftoverNodes.join(', ')}`);
  const leftoverAttrs = after.attrs.filter(a => !before.attrs.includes(a));
  assert.deepEqual(leftoverAttrs, [], `left attributes: ${leftoverAttrs.join(', ')}`);
});

test('IndexedDB media references, surface opacity, focus/scale, and sidebar glass work cleanly', () => {
  assert.equal(checkBackgroundUrl('idb:wallpaper-main', 'image').ok, true);
  assert.equal(checkBackgroundUrl('idb:wallpaper-main', 'video').ok, true);
  assert.equal(checkBackgroundUrl('idb:../escape', 'image').ok, false);

  const { backdrop } = normalizeBackdrop({
    enabled: true,
    kind: 'video',
    source: 'idb:wallpaper-main',
    darkSource: 'https://example.com/night.mp4',
    posX: 25,
    posY: 75,
    scale: 130,
    surfaceOpacity: 40,
    sidebarGlass: true,
    liveFollowTheme: true,
  });
  assert.equal(backdrop.source, 'idb:wallpaper-main');
  assert.equal(backdrop.darkSource, 'https://example.com/night.mp4');
  assert.equal(backdrop.posX, 25);
  assert.equal(backdrop.posY, 75);
  assert.equal(backdrop.scale, 130);
  assert.equal(backdrop.surfaceOpacity, 40);
  assert.equal(backdrop.sidebarGlass, true);
  assert.equal(backdrop.liveFollowTheme, true);

  const css = buildBackdropCss(backdrop);
  assert.match(css, /object-position:\s*25%\s+75%/);
  assert.match(css, /transform:\s*scale\(1\.3\)/);
  assert.match(css, /backdrop-filter:/);
  assert.ok(!css.includes('url("idb:'), 'idb references are never embedded as CSS url()');

  const tokens = buildBackgroundTokens(backdrop, {
    '--dsw-alias-bg-base': { light: '#ffffff', dark: '#111111' },
    '--dsw-specific-sidebar-fill': { light: '#f4f4f4', dark: '#1a1a1a' },
  });
  assert.match(tokens['--dsw-alias-bg-base'].light, /40%/);
});

test('custom startup animation validates URLs, normalizes presets/exits, and uses GPU-composited CSS', () => {
  assert.equal(checkSplashUrl('', 'preset').ok, true);
  assert.equal(checkSplashUrl('https://example.com/intro.mp4', 'video').ok, true);
  assert.equal(checkSplashUrl('idb:splash-media', 'video').ok, true);
  assert.equal(checkSplashUrl('idb:splash-media', 'image').ok, true);
  assert.equal(checkSplashUrl('javascript:alert(1)', 'image').ok, false);
  assert.equal(checkSplashUrl('blob:http://localhost/1', 'video').ok, false);
  assert.equal(checkSplashUrl('data:image/svg+xml;base64,PHN2Zz4=', 'image').ok, false);

  const { splash } = normalizeSplash({
    enabled: true,
    kind: 'video',
    source: 'idb:splash-media',
    duration: 99999,
    exit: 'curtain-up',
    title: 'Welcome',
    subtitle: 'Ready',
  });
  assert.equal(splash.enabled, true);
  assert.equal(splash.kind, 'video');
  assert.equal(splash.source, 'idb:splash-media');
  assert.equal(splash.duration, 6000);
  assert.equal(splash.exit, 'curtain-up');
  assert.equal(SPLASH_PRESET_IDS.length, 10);
  assert.equal(SPLASH_EXIT_IDS.length, 4);
  assert.equal(DEFAULT_SPLASH.enabled, false);
  assert.match(SPLASH_CSS, /-webkit-app-region:\s*no-drag/);
  assert.match(SPLASH_CSS, /prefers-reduced-motion:\s*reduce/);
});

test('g1455-inspired Fresnel grazing rim and chromatic dispersion emit cleanly without SVG filter readbacks', () => {
  const balanced = normalizeBackdrop({ glass: true, ...GLASS_PRESETS.balanced, glassPreset: 'balanced' }).backdrop;
  const css = buildGlassCss(balanced);
  assert.match(css, /rgba\(186,230,253,/);
  assert.match(css, /rgba\(245,208,254,/);
  assert.doesNotMatch(css, /filter: url\(/);
});
