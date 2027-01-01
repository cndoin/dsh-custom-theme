/**
 * Background + "liquid glass" layer — pure logic.
 *
 * The theme half rewrites `--dsw-*` colour tokens. This module owns a second,
 * independent visual layer:
 *
 *   - a full-window wallpaper (image or video) with optional blur + scrim,
 *   - optional liquid glass on the composer input, with adjustable opacity,
 *     blur, saturation, radius, edge highlight and water lighting.
 *
 * DOM-free: the functions below return CSS text, a media descriptor and
 * token overrides. `src/client.template.js` performs the
 * actual DOM writes, so all of this is unit-testable in plain Node.
 *
 * Security: a pasted URL is never interpolated into CSS — it is validated and
 * assigned to a media element's `src` attribute, so a hostile string cannot
 * inject selectors. Only http(s) and raster data:image URLs are accepted;
 * blob: URLs are refused for every kind (they are session-only and would be
 * persisted as a dead URL), SVG data URLs are refused (SVG can carry script),
 * and data URLs are size-capped because they are persisted to localStorage.
 *
 * CSS recipe is derived from these MIT-licensed open-source projects (values
 * and techniques, not copied code):
 *   - kevinbism/liquid-glass-effect  — blur(2px) saturate(180%), 1px edge, inset highlight
 *   - Z1Code/glass-refraction        — specular top line, chromatic edges, saturate tiers
 *   - shuding/liquid-glass           — feDisplacementMap refraction, contrast(1.2)
 *   - UmarGit/liquid-glass           — light/dark alpha tiers
 *   - miketromba/css.glass           — parameter ranges (alpha 0..1, blur 0..20)
 * See research/glass-recipes.md for the full audit with per-repo evidence.
 *
 * @module dsh-custom-theme/backdrop
 */

/** Largest persisted data-URL payload (localStorage has a ~5 MiB quota). */
export const MAX_DATA_URL_BYTES = 1_500_000;

/** IndexedDB media key prefix and upload cap (150 MiB for local videos/images). */
export const IDB_MEDIA_PREFIX = 'idb:';
export const MAX_IDB_MEDIA_BYTES = 150 * 1024 * 1024;

/** Return true when a wallpaper source points to a persisted IndexedDB blob. */
export function isIdbMediaSource(source) {
  return typeof source === 'string' && /^idb:[a-z0-9_-]{1,64}$/i.test(source.trim());
}

/** Stable IDs/attributes used by the client half. */
export const BACKDROP_LAYER_ID = 'dsh-custom-theme-backdrop';
export const BACKDROP_ATTR = 'data-dsh-backdrop';
export const GLASS_ATTR = 'data-dsh-glass';
/** Set on the wallpaper layer while an opaque WebGL canvas covers the live CSS stack. */
export const SHADER_ACTIVE_ATTR = 'data-dsh-shader-active';

export const DEFAULT_BACKDROP = Object.freeze({
  enabled: false,
  kind: 'image',              // 'image' | 'video' | 'live'
  source: '',                 // URL or raster data URL
  live: 'aurora',             // which procedural scene, when kind === 'live'
  liveSpeed: 100,             // 20..300 %, multiplies every scene's own tempo
  liveIntensity: 100,         // 20..100 %, opacity of the scene behind the scrim
  blur: 0,                    // background blur, 0..40 px
  dim: 35,                    // scrim darkening, 0..70 %
  tint: '',                   // optional #rrggbb colour cast
  tintStrength: 0,            // 0..40 %
  fit: 'cover',               // cover | contain
  posX: 50,                   // 0..100 %, focal horizontal position
  posY: 50,                   // 0..100 %, focal vertical position
  scale: 100,                 // 100..200 %, zoom factor
  surfaceOpacity: 55,         // 25..95 %, how much of the shell colour stays opaque
  darkSource: '',             // optional separate wallpaper source for dark mode
  liveFollowTheme: false,     // steer WebGL shader hue toward active theme primary
  sidebarGlass: false,        // optional frosted glass on the sidebar surface
  glass: false,               // OFF by default: backdrop-filter on the composer
                              // repaints on every streamed token and causes the
                              // "uneven typing" jank. Users opt in explicitly.
  glassOpacity: 14,           // surface colour strength, 0..70 (%) — lower = clearer
  glassBlur: 10,              // 0..32 px
  glassSaturate: 180,         // 100..220 %
  glassRadius: 20,            // 0..32 px
  glassHighlight: 55,         // edge highlight, 0..80 %
  glassShadow: 30,            // outer shadow, 0..60 %
  refract: 6,                 // 0..24, strength of the water-light pattern
  refractFrequency: 15,       // 5..30, controls how tightly the press ripple tapers
  performance: false,         // lite mode: no refraction, no shimmer, shallow blur
  reducedMotion: true,        // pause the video when the OS asks
  glassPreset: 'balanced',    // 'lite' | 'balanced' | 'fine' | 'custom'
});

/**
 * Discrete stops offered by the settings dropdown for every numeric slider.
 *
 * A slider is still present next to each dropdown (both are kept): picking a
 * stop sets the exact value, dragging the slider moves the dropdown to
 * "custom". Values are the real clamped units (px / % / plain steps), so the
 * dropdown needs no per-language labels — only the shared "custom" entry.
 */
export const SLIDER_STEPS = Object.freeze({
  blur:             Object.freeze([0, 6, 14, 26, 40]),
  dim:              Object.freeze([0, 20, 35, 55, 70]),
  tintStrength:     Object.freeze([0, 10, 20, 30, 40]),
  surfaceOpacity:   Object.freeze([30, 45, 55, 70, 85]),
  scale:            Object.freeze([100, 110, 125, 150, 200]),
  liveSpeed:        Object.freeze([20, 50, 100, 180, 300]),
  liveIntensity:    Object.freeze([20, 45, 70, 85, 100]),
  glassOpacity:     Object.freeze([0, 8, 14, 28, 50, 70]),
  glassBlur:        Object.freeze([0, 4, 8, 14, 22, 32]),
  glassSaturate:    Object.freeze([100, 130, 160, 190, 220]),
  glassRadius:      Object.freeze([0, 8, 16, 24, 32]),
  glassHighlight:   Object.freeze([0, 20, 40, 60, 80]),
  glassShadow:      Object.freeze([0, 15, 30, 45, 60]),
  refract:          Object.freeze([0, 6, 12, 18, 24]),
  refractFrequency: Object.freeze([5, 12, 18, 24, 30]),
});

/**
 * Procedural wallpapers.
 *
 * Everything here is CSS only — no canvas, no WebGL, no shader, no network, no
 * bundled asset. That matters for three reasons:
 *
 *   1. A canvas loop would repaint the whole window at 30-60 fps *underneath*
 *      an app that is streaming tokens; CSS transforms and opacity are
 *      composited on the GPU and never touch the main thread.
 *   2. Shipping a video file would add megabytes to a plugin that installs into
 *      a local profile, and the repo's "no build step, no assets" property is
 *      worth keeping.
 *   3. `prefers-reduced-motion` can freeze all of it with one media query, which
 *      a canvas loop has to implement by hand and often gets wrong.
 *
 * Each scene is a list of layers. `motion` is the keyframe name that layer
 * animates with; a layer with no motion is static. `tone` is a stable id the
 * settings page and the tests address a scene by.
 */
export const LIVE_SCENES = Object.freeze({
  aurora: Object.freeze({
    // Slow drifting colour fields: the calmest scene, and the default.
    layers: Object.freeze([
      { tone: 'a', motion: 'drift-a', size: 130, from: '18% 12%', color: '72 120 255', alpha: 0.55 },
      { tone: 'b', motion: 'drift-b', size: 120, from: '82% 78%', color: '150 90 255', alpha: 0.42 },
      { tone: 'c', motion: 'drift-c', size: 150, from: '50% 100%', color: '40 200 190', alpha: 0.32 },
    ]),
  }),
  mesh: Object.freeze({
    // Four-point gradient mesh; brighter and more "designer", still calm.
    layers: Object.freeze([
      { tone: 'a', motion: 'mesh-a', size: 110, from: '10% 20%', color: '255 110 160', alpha: 0.5 },
      { tone: 'b', motion: 'mesh-b', size: 130, from: '90% 15%', color: '120 140 255', alpha: 0.45 },
      { tone: 'c', motion: 'mesh-c', size: 120, from: '20% 90%', color: '80 220 200', alpha: 0.4 },
      { tone: 'd', motion: 'mesh-d', size: 100, from: '80% 85%', color: '255 200 100', alpha: 0.3 },
    ]),
  }),
  'starfield': Object.freeze({
    // Static dot layers that only parallax; reads as depth without any glow.
    layers: Object.freeze([
      { tone: 'a', motion: 'stars-a', size: 100, from: '0 0', color: '255 255 255', alpha: 0.5 },
      { tone: 'b', motion: 'stars-b', size: 100, from: '0 0', color: '190 210 255', alpha: 0.35 },
    ]),
  }),
  'grid': Object.freeze({
    // A single slowly panning perspective grid: the "technical" look.
    layers: Object.freeze([
      { tone: 'a', motion: 'grid-a', size: 100, from: '0 0', color: '120 200 255', alpha: 0.3 },
    ]),
  }),
});

/** Scene ids in display order for the CSS engine. */
export const LIVE_SCENE_IDS = Object.freeze(Object.keys(LIVE_SCENES));

/**
 * Scene ids drawn by the GPU engine (see `shader.js`).
 *
 * Duplicated here on purpose, as plain data. `shader.js` is inlined into the same
 * closure but *after* this module, so a `typeof SHADER_SCENE_IDS` probe would hit
 * a `const` in its temporal dead zone and throw — `typeof` does NOT protect
 * against TDZ, only against a genuinely undeclared name. Listing the ids here
 * keeps the catalogue readable without an ordering constraint, and
 * `tests/backdrop.test.mjs` asserts the two lists stay identical.
 */
export const GPU_SCENE_IDS = Object.freeze(['aurora', 'nebula', 'plasma', 'waves']);

/**
 * Which engine draws a given live scene.
 *
 * CSS scenes are free and cannot fail; shader scenes need WebGL. Keeping the two
 * apart means the CSS generator never has to know about GLSL, and the renderer
 * can fall back from a shader scene to a CSS namesake — `aurora` exists in both
 * — instead of dropping the wallpaper entirely.
 *
 * Precedence is deliberate: a CSS scene of the same name wins, because the CSS
 * path is the one that cannot fail.
 *
 * @param id - a scene id.
 * @returns `'css'`, `'gpu'`, or null when the id is unknown.
 */
export function liveEngineOf(id) {
  if (Object.prototype.hasOwnProperty.call(LIVE_SCENES, id)) return 'css';
  if (GPU_SCENE_IDS.includes(id)) return 'gpu';
  return null;
}

/** Every live scene id, CSS first then GPU, in display order. */
export function allLiveSceneIds() {
  return [...LIVE_SCENE_IDS, ...GPU_SCENE_IDS.filter(id => !LIVE_SCENE_IDS.includes(id))];
}

/**
 * The CSS scene painted beneath a GPU scene, as its no-WebGL fallback.
 *
 * Chosen for visual kinship rather than name equality: `nebula` and `plasma` have
 * no CSS namesake, so they borrow the nearest gradient family.
 */
const GPU_FALLBACK_SCENE = Object.freeze({
  aurora: 'aurora',
  nebula: 'mesh',
  plasma: 'mesh',
  waves: 'grid',
});

/**
 * The CSS scene to paint underneath `id`, whatever engine draws it.
 *
 * @param id - a scene id.
 * @returns a key of {@link LIVE_SCENES}.
 */
export function backingSceneOf(id) {
  return liveEngineOf(id) === 'gpu' ? (GPU_FALLBACK_SCENE[id] ?? DEFAULT_BACKDROP.live) : id;
}

/**
 * One-click glass "looks". They exist so a user never has to hunt through
 * eleven sliders to get a usable frame rate — the reported problem. `lite` is
 * the recommended default on low-end machines: shallow blur, no refraction,
 * no per-pointer repaint, and a capped backdrop-filter chain.
 */
export const GLASS_PRESETS = Object.freeze({
  lite: Object.freeze({
    performance: true, glassOpacity: 22, glassBlur: 4, glassSaturate: 120,
    glassRadius: 14, glassHighlight: 35, glassShadow: 18,
    refract: 0, refractFrequency: 15,
  }),
  balanced: Object.freeze({
    // Exactly the shipped defaults, so a fresh profile honestly reports
    // "balanced" rather than "custom".
    performance: false, glassOpacity: 14, glassBlur: 10, glassSaturate: 180,
    glassRadius: 20, glassHighlight: 55, glassShadow: 30,
    refract: DEFAULT_BACKDROP.refract, refractFrequency: 15,
  }),
  fine: Object.freeze({
    performance: false, glassOpacity: 10, glassBlur: 14, glassSaturate: 190,
    glassRadius: 24, glassHighlight: 70, glassShadow: 42,
    refract: 8, refractFrequency: 18,
  }),
});

/**
 * Whether the cheap glass recipe is active. Kept in one place so the CSS, the
 * water lighting and the pointer tracker agree on the same switch.
 */
export function isLiteGlass(backdrop) {
  return backdrop.glassPreset === 'lite';
}

/** Which named preset (if any) the current numbers correspond to. */
export function matchGlassPreset(backdrop) {
  for (const [id, values] of Object.entries(GLASS_PRESETS)) {
    if (Object.entries(values).every(([key, value]) => backdrop[key] === value)) return id;
  }
  return 'custom';
}

const clampNumber = (value, min, max, fallback) => {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
};

/**
 * Validate a wallpaper URL.
 *
 * Only http(s) and raster image data: URLs are accepted. `blob:` URLs are
 * refused for BOTH image and video: they are session-only, so persisting one to
 * localStorage leaves a dead (black) wallpaper after a reload. SVG data URLs
 * are refused because SVG can carry executable script; any
 * `javascript:`/`file:`/unknown scheme and CSS-escaping characters are refused
 * so the value can be safely placed in `url("…")`.
 *
 * @param raw - pasted URL.
 * @param kind - 'image' | 'video'.
 * @returns `{ ok, value }` or `{ ok: false, reason }`.
 */
export function checkBackgroundUrl(raw, kind) {
  // A procedural scene has no URL at all, so `''` is the correct value rather
  // than an error. Handled first: the empty check below would otherwise reject
  // the only valid input a scene can have.
  if (kind === 'live') {
    const value = typeof raw === 'string' ? raw.trim() : '';
    // Only the empty string is valid; anything else is a caller mistake that
    // must be reported rather than silently discarded.
    return value === ''
      ? { ok: true, value: '' }
      : { ok: false, reason: 'a live scene takes no URL' };
  }
  if (typeof raw !== 'string' || raw.trim() === '') return { ok: false, reason: 'empty' };
  const value = raw.trim();
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(value)) return { ok: false, reason: 'control characters' };
  if (/["'`\\<>(){}]/.test(value)) return { ok: false, reason: 'unsafe characters' };
  if (/^idb:/i.test(value)) {
    return isIdbMediaSource(value)
      ? { ok: true, value }
      : { ok: false, reason: 'invalid local media reference' };
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(value) && !/^(https?|data|blob):/i.test(value)) {
    return { ok: false, reason: 'unsupported scheme' };
  }
  if (/^data:/i.test(value)) {
    if (kind === 'video') return { ok: false, reason: 'a video cannot be a data URL' };
    if (!/^data:image\/(png|jpe?g|gif|webp|avif|bmp);base64,/i.test(value)) {
      return { ok: false, reason: 'only raster image data URLs are allowed' };
    }
    if (value.length > MAX_DATA_URL_BYTES) return { ok: false, reason: 'image is too large to store' };
  }
  // blob: URLs are session-only and cannot be persisted. A saved blob: URL is
  // a dead URL after a reload (black screen), so refuse it for every kind.
  if (/^blob:/i.test(value)) {
    return { ok: false, reason: 'blob URLs are session-only and cannot be persisted; use a file or an http(s) URL' };
  }
  return { ok: true, value };
}

/**
 * Merge a stored/edited backdrop object over the defaults, clamping every
 * numeric field and validating the source.
 *
 * @param raw - raw object (may be null).
 * @returns `{ backdrop, sourceError }`.
 */
export function normalizeBackdrop(raw) {
  const input = raw !== null && typeof raw === 'object' ? raw : {};
  const kind = ['video', 'live'].includes(input.kind)
    ? input.kind
    : 'image';
  const source = typeof input.source === 'string' ? input.source.trim() : '';
  const checked = source === '' ? { ok: true, value: '' } : checkBackgroundUrl(source, kind);

  const backdrop = {
    enabled: typeof input.enabled === 'boolean' ? input.enabled : DEFAULT_BACKDROP.enabled,
    kind,
    source: checked.ok ? checked.value : '',
    live: allLiveSceneIds().includes(input.live) ? input.live : DEFAULT_BACKDROP.live,
    liveSpeed: clampNumber(input.liveSpeed, 20, 300, DEFAULT_BACKDROP.liveSpeed),
    liveIntensity: clampNumber(input.liveIntensity, 20, 100, DEFAULT_BACKDROP.liveIntensity),
    blur: clampNumber(input.blur, 0, 40, DEFAULT_BACKDROP.blur),
    dim: clampNumber(input.dim, 0, 70, DEFAULT_BACKDROP.dim),
    tint: typeof input.tint === 'string' && /^#[0-9a-f]{6}$/i.test(input.tint) ? input.tint : '',
    tintStrength: clampNumber(input.tintStrength, 0, 40, DEFAULT_BACKDROP.tintStrength),
    fit: input.fit === 'contain' ? 'contain' : 'cover',
    posX: clampNumber(input.posX, 0, 100, DEFAULT_BACKDROP.posX),
    posY: clampNumber(input.posY, 0, 100, DEFAULT_BACKDROP.posY),
    scale: clampNumber(input.scale, 100, 200, DEFAULT_BACKDROP.scale),
    surfaceOpacity: clampNumber(input.surfaceOpacity, 25, 95, DEFAULT_BACKDROP.surfaceOpacity),
    darkSource: (() => {
      const ds = typeof input.darkSource === 'string' ? input.darkSource.trim() : '';
      if (ds === '' || kind === 'live') return '';
      const dsChecked = checkBackgroundUrl(ds, kind);
      return dsChecked.ok ? dsChecked.value : '';
    })(),
    liveFollowTheme: typeof input.liveFollowTheme === 'boolean'
      ? input.liveFollowTheme : DEFAULT_BACKDROP.liveFollowTheme,
    sidebarGlass: typeof input.sidebarGlass === 'boolean'
      ? input.sidebarGlass : DEFAULT_BACKDROP.sidebarGlass,
    glass: typeof input.glass === 'boolean' ? input.glass : DEFAULT_BACKDROP.glass,
    glassOpacity: clampNumber(input.glassOpacity, 0, 70, DEFAULT_BACKDROP.glassOpacity),
    glassBlur: clampNumber(input.glassBlur, 0, 32, DEFAULT_BACKDROP.glassBlur),
    glassSaturate: clampNumber(input.glassSaturate, 100, 220, DEFAULT_BACKDROP.glassSaturate),
    glassRadius: clampNumber(input.glassRadius, 0, 32, DEFAULT_BACKDROP.glassRadius),
    glassHighlight: clampNumber(input.glassHighlight, 0, 80, DEFAULT_BACKDROP.glassHighlight),
    glassShadow: clampNumber(input.glassShadow, 0, 60, DEFAULT_BACKDROP.glassShadow),
    refract: clampNumber(input.refract, 0, 24, DEFAULT_BACKDROP.refract),
    refractFrequency: clampNumber(input.refractFrequency, 5, 30, DEFAULT_BACKDROP.refractFrequency),
    performance: typeof input.performance === 'boolean' ? input.performance : DEFAULT_BACKDROP.performance,
    reducedMotion: typeof input.reducedMotion === 'boolean' ? input.reducedMotion : DEFAULT_BACKDROP.reducedMotion,
    glassPreset: ['lite', 'balanced', 'fine', 'custom'].includes(input.glassPreset)
      ? input.glassPreset : DEFAULT_BACKDROP.glassPreset,
  };
  // A live scene never keeps a URL: switching to `live` must not silently leave
  // a stale source behind that would come back if the user switched back.
  if (backdrop.kind === 'live') backdrop.source = '';
  if (input.glassPreset === 'balanced' && backdrop.refract === 0
    && matchGlassPreset({ ...backdrop, refract: DEFAULT_BACKDROP.refract }) === 'balanced') {
    backdrop.refract = DEFAULT_BACKDROP.refract;
  }
  // Keep custom settings, including a deliberate zero for water lighting.
  backdrop.glassPreset = input.glassPreset === 'custom' ? 'custom' : matchGlassPreset(backdrop);
  return { backdrop, sourceError: checked.ok ? null : checked.reason };
}

/** `#rrggbb` + alpha → `rgba(r,g,b,a)`. */
function rgba(hex, alpha) {
  const n = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha.toFixed(3)})`;
}

/** Round to three decimals so generated CSS stays stable across re-applies. */
const num = (value) => Number(value.toFixed(3));

/** A live scene has no URL. Keep CSS, shell opacity and caption hit testing
 * on the same activation rule when switching between scenes and files. */
export function hasWallpaper(backdrop) {
  return backdrop.enabled === true && (backdrop.kind === 'live' || backdrop.source !== '');
}

/**
 * CSS for the wallpaper layer and the composer glass.
 *
 * Both features are OFF by default (glass:false, refract:0), so a fresh profile
 * emits no stylesheet at all. The composer's `backdrop-filter` repaints on every
 * streamed message and was the cause of the "uneven typing" jank; users must
 * opt in to glass explicitly.
 *
 * The two features remain independent when enabled: glass works even without a
 * wallpaper URL. The first version gated everything behind `source !== ''`,
 * so ticking "liquid glass" alone produced no CSS at all.
 *
 * The wallpaper is drawn twice for robustness:
 *   1. `body`'s own `background-image` (kevinbism's approach) — cannot be
 *      hidden by a stacking-context mistake, because it is the root's own paint.
 *   2. a fixed media layer (needed for <video> and for `filter: blur()`).
 * Both are covered by the same scrim. The shell columns are made translucent
 * by `buildBackgroundTokens()` so either layer shows through.
 *
 * @param backdrop - normalised backdrop.
 * @param captionFill - opaque `{ light, dark }` colour pair for the Windows
 *   caption strip, taken from the real theme before it is made translucent.
 *   Optional: without it the strip falls back to a neutral dark fill.
 * @returns CSS text, or '' when the whole feature is disabled.
 */
export function buildBackdropCss(backdrop, captionFill) {
  // Nothing at all on a fresh profile: both features default to off. The two
  // features are independent when enabled — glass must still work even when the
  // wallpaper switch is off (the first version gated everything behind
  // `enabled && source`, so ticking "liquid glass" alone silently did nothing).
  if (backdrop.enabled !== true && backdrop.glass !== true) return '';
  const hasMedia = hasWallpaper(backdrop);
  const blur = backdrop.performance ? Math.min(backdrop.blur, 8) : backdrop.blur;
  const dim = num(backdrop.dim / 100);

  const casts = [`linear-gradient(rgba(0,0,0,${dim}), rgba(0,0,0,${dim}))`];
  if (backdrop.tint !== '' && backdrop.tintStrength > 0) {
    const c = rgba(backdrop.tint, num(backdrop.tintStrength / 100));
    casts.push(`linear-gradient(${c}, ${c})`);
  }

  const lines = [];
  if (hasMedia) {
  // WINDOWS WINDOW-DRAG FIX. DSH paints its draggable caption strip as
  // `[data-windows-titlebar] .frame:before` with
  // `background: var(--dsw-specific-sidebar-fill)` and
  // `-webkit-app-region: drag`. When a wallpaper is enabled we make that token
  // translucent so the image shows through — which also makes the 40px caption
  // strip transparent. On Windows' acrylic / transparent window Electron's hit
  // test then stops treating the strip as part of the window: dragging the top
  // bar AND double-clicking to maximize/restore both stop working (observed on
  // DSH 0.2.2-rc.1). Repaint ONLY the caption pseudo-element with the theme's
  // ORIGINAL opaque colour; every other surface keeps its wallpaper look.
  const opaqueCaption = (() => {
    const light = captionFill && typeof captionFill.light === 'string' && captionFill.light !== ''
      ? captionFill.light : '#f4f5f7';
    const dark = captionFill && typeof captionFill.dark === 'string' && captionFill.dark !== ''
      ? captionFill.dark : '#1f2126';
    // Values come from the theme token table and passed isSafeValue() upstream,
    // so they contain no quotes, braces or semicolons.
    return { light, dark };
  })();
  lines.push(`
html[data-windows-titlebar] [class*="frame"]:before {
  background: ${opaqueCaption.light} !important;
  -webkit-app-region: drag !important;
}
html[data-windows-titlebar] body[data-ds-dark-theme] [class*="frame"]:before {
  background: ${opaqueCaption.dark} !important;
}
html[data-windows-titlebar] [data-window-drag] {
  -webkit-app-region: drag !important;
}
`.trim());
  }
  if (hasMedia && backdrop.kind === 'live') {
    // A live scene paints inside the layer element, not on the body: the body
    // needs a transparent background so the layer shows through, and the scene
    // needs to own its own stacking context so `blur` applies to it as a whole.
    lines.push(`
body[${BACKDROP_ATTR}="on"] { background-color: transparent !important; }
#${BACKDROP_LAYER_ID}-live {
  position: absolute;
  inset: 0;
  overflow: hidden;
  opacity: ${num((backdrop.liveIntensity ?? 100) / 100)};
  ${blur > 0 ? `filter: blur(${blur}px);\n  transform: scale(${num(1 + blur / 150)});` : ''}
}
#${BACKDROP_LAYER_ID}-live > .dsh-live-layer {
  position: absolute;
  inset: -25%;
  background-repeat: no-repeat;
  will-change: transform, opacity;
}
${buildLiveSceneCss(backdrop)}
`.trim());
  } else if (hasMedia && backdrop.kind === 'image' && !isIdbMediaSource(backdrop.source)) {
    // Belt-and-braces: paint the image on the body itself as well. A data URL
    // is validated by checkBackgroundUrl() and contains no quote/backslash, so
    // embedding it in url("…") is safe. This path survives any z-index issue.
    // IndexedDB references (`idb:…`) are resolved onto the <img> element as a
    // session object URL instead of CSS `url()`.
    const posX = backdrop.posX ?? 50;
    const posY = backdrop.posY ?? 50;
    lines.push(`
body[${BACKDROP_ATTR}="on"] {
  background-color: transparent !important;
  background-image: ${casts.join(', ')}, url("${backdrop.source}") !important;
  background-size: ${backdrop.fit} !important;
  background-position: ${posX}% ${posY}% !important;
  background-repeat: no-repeat !important;
  background-attachment: fixed !important;
}
`.trim());
  } else {
    lines.push(`
body[${BACKDROP_ATTR}="on"] { background-color: transparent !important; }
`.trim());
  }

  if (hasMedia) {
    const posX = backdrop.posX ?? 50;
    const posY = backdrop.posY ?? 50;
    const userScale = (backdrop.scale ?? 100) / 100;
    const blurScale = blur > 0 ? (1 + blur / 150) : 1;
    const totalScale = num(userScale * blurScale);
    const needsLayerScrim = backdrop.kind === 'video' || isIdbMediaSource(backdrop.source);
    lines.push(`
#${BACKDROP_LAYER_ID} {
  position: fixed;
  inset: 0;
  z-index: -1;
  overflow: hidden;
  pointer-events: none;
  background-color: transparent;
}
#${BACKDROP_LAYER_ID} > img,
#${BACKDROP_LAYER_ID} > video {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: ${backdrop.fit};
  object-position: ${posX}% ${posY}%;
  ${blur > 0 ? `filter: blur(${blur}px);` : ''}
  ${totalScale > 1 ? `transform: scale(${totalScale});` : ''}
}
#${BACKDROP_LAYER_ID} > .dsh-backdrop-scrim {
  position: absolute;
  inset: 0;
  ${needsLayerScrim ? `background-image: ${casts.join(', ')};
  background-size: cover;
  background-position: center;
  background-repeat: no-repeat;` : 'background: transparent;'}
}
`.trim());
  }

  if (backdrop.sidebarGlass === true) {
    const sbBlur = backdrop.performance ? Math.min(backdrop.glassBlur, 8) : Math.max(8, backdrop.glassBlur);
    const sbSat = backdrop.performance ? 130 : backdrop.glassSaturate;
    lines.push(`
@supports ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  body[${BACKDROP_ATTR}="on"] aside,
  body[${BACKDROP_ATTR}="on"] [data-sidebar],
  body[${BACKDROP_ATTR}="on"] nav[aria-label] {
    -webkit-backdrop-filter: blur(${sbBlur}px) saturate(${sbSat}%);
    backdrop-filter: blur(${sbBlur}px) saturate(${sbSat}%);
  }
}
@media (prefers-reduced-transparency: reduce) {
  body[${BACKDROP_ATTR}="on"] aside,
  body[${BACKDROP_ATTR}="on"] [data-sidebar],
  body[${BACKDROP_ATTR}="on"] nav[aria-label] {
    -webkit-backdrop-filter: none !important;
    backdrop-filter: none !important;
  }
}
`.trim());
  }

  if (backdrop.glass) lines.push(buildGlassCss(backdrop));
  return lines.join('\n');
}

/**
 * Build the keyframes and per-layer rules for one procedural scene.
 *
 * Two deliberate constraints shape this:
 *
 *   - Only `transform` and `opacity` are animated. Both are compositor
 *     properties, so the animation keeps running on the GPU while the renderer
 *     is busy streaming tokens. Animating `background-position` or `filter`
 *     would force a main-thread repaint of a full-window surface every frame,
 *     which is exactly the jank this plugin already fights elsewhere.
 *   - Every duration is divided by `liveSpeed`, so one slider scales the whole
 *     scene without touching the per-layer choreography.
 *
 * `prefers-reduced-motion` gets a hard freeze rather than a slower animation —
 * a drifting gradient is precisely what that preference exists to stop.
 *
 * @param backdrop - normalised backdrop.
 * @returns CSS text (keyframes + layer rules), or '' for an unknown scene.
 */
export function buildLiveSceneCss(backdrop) {
  // A GPU scene has no CSS artwork of its own, but it still needs a painted
  // backdrop: if WebGL is unavailable (hardware acceleration off is common on
  // Windows laptops) the canvas stays blank, and a blank window is worse than a
  // simpler wallpaper. So each GPU scene names a CSS fallback and that fallback
  // is painted UNDER the canvas — always present, simply covered when GL works.
  const engine = liveEngineOf(backdrop.live);
  const cssSceneId = backingSceneOf(backdrop.live);
  const scene = LIVE_SCENES[cssSceneId] ?? LIVE_SCENES[DEFAULT_BACKDROP.live];
  if (scene === undefined) return '';
  // The artwork branch below keys off the *CSS* scene, so a GPU scene never
  // emits the CSS-only pattern rules it does not use.
  const cssSceneKey = cssSceneId;
  const speed = Math.max(0.2, (backdrop.liveSpeed ?? 100) / 100);
  /** Scale a nominal duration by the speed slider; 2 decimals is plenty. */
  const dur = (seconds) => `${Math.round((seconds / speed) * 100) / 100}s`;

  const rules = scene.layers.map((layer, index) => {
    const colour = `rgb(${layer.color})`;
    // `starfield` and `grid` define their own artwork below; giving them a
    // radial gradient first would emit a second `background-image` for the same
    // element, which the later rule wins but which reads as a mistake.
    const art = cssSceneKey === 'starfield' || cssSceneKey === 'grid';
    return `
#${BACKDROP_LAYER_ID}-live > .dsh-live-layer:nth-child(${index + 1}) {
${art ? '' : `  background-image: radial-gradient(circle at ${layer.from}, ${colour} 0%, transparent ${layer.size / 2}%);
`}  opacity: ${num(layer.alpha)};
  animation: dsh-live-${layer.motion} ${dur(layer.seconds ?? 24)} ease-in-out infinite alternate;
}`.trim();
  });

  // Keyframes. Each drift moves on a different axis pair so the layers never
  // move as one block; `alternate` turns the linear motion into a there-and-back
  // so no frame shows a jump.
  const keyframes = `
@keyframes dsh-live-drift-a {
  from { transform: translate3d(-6%, -4%, 0) scale(1); }
  to   { transform: translate3d(8%, 6%, 0) scale(1.12); }
}
@keyframes dsh-live-drift-b {
  from { transform: translate3d(7%, 5%, 0) scale(1.08); }
  to   { transform: translate3d(-9%, -3%, 0) scale(1); }
}
@keyframes dsh-live-drift-c {
  from { transform: translate3d(0, 8%, 0) scale(1); }
  to   { transform: translate3d(-7%, -7%, 0) scale(1.15); }
}
@keyframes dsh-live-mesh-a {
  from { transform: translate3d(-4%, -6%, 0) scale(1); }
  to   { transform: translate3d(6%, 4%, 0) scale(1.1); }
}
@keyframes dsh-live-mesh-b {
  from { transform: translate3d(5%, -3%, 0) scale(1.05); }
  to   { transform: translate3d(-6%, 7%, 0) scale(1); }
}
@keyframes dsh-live-mesh-c {
  from { transform: translate3d(-5%, 6%, 0) scale(1); }
  to   { transform: translate3d(7%, -5%, 0) scale(1.12); }
}
@keyframes dsh-live-mesh-d {
  from { transform: translate3d(6%, 7%, 0) scale(1.08); }
  to   { transform: translate3d(-5%, -6%, 0) scale(1); }
}
@keyframes dsh-live-stars-a {
  from { transform: translate3d(0, 0, 0); }
  to   { transform: translate3d(-3%, -2%, 0); }
}
@keyframes dsh-live-stars-b {
  from { transform: translate3d(0, 0, 0); }
  to   { transform: translate3d(2%, -4%, 0); }
}
@keyframes dsh-live-grid-a {
  from { transform: translate3d(0, 0, 0); }
  to   { transform: translate3d(0, -12%, 0); }
}
`.trim();

  // The two non-gradient scenes need their own artwork, expressed as repeating
  // gradients so there is still nothing to download.
  const art = cssSceneKey === 'starfield'
    ? `
#${BACKDROP_LAYER_ID}-live > .dsh-live-layer:nth-child(1) {
  background-image:
    radial-gradient(circle, rgb(255 255 255 / 0.9) 0 1px, transparent 1.5px),
    radial-gradient(circle, rgb(255 255 255 / 0.7) 0 1px, transparent 1.5px);
  background-size: 140px 140px, 90px 90px;
  background-position: 0 0, 40px 60px;
}
#${BACKDROP_LAYER_ID}-live > .dsh-live-layer:nth-child(2) {
  background-image: radial-gradient(circle, rgb(190 210 255 / 0.6) 0 1px, transparent 1.5px);
  background-size: 220px 220px;
  background-position: 70px 20px;
}
`.trim()
    : cssSceneKey === 'grid'
      ? `
#${BACKDROP_LAYER_ID}-live > .dsh-live-layer:nth-child(1) {
  inset: -60% -25%;
  background-image:
    linear-gradient(to right, rgb(120 200 255 / 0.28) 1px, transparent 1px),
    linear-gradient(to bottom, rgb(120 200 255 / 0.28) 1px, transparent 1px);
  background-size: 56px 56px;
  transform-origin: center top;
  perspective: 620px;
}
`.trim()
      : '';

  // A hard freeze under the OS preference, plus a switch the plugin itself can
  // flip without touching the media query. When WebGL is healthy its opaque
  // canvas hides this CSS stack completely; leaving the transforms running
  // underneath would make the compositor animate both wallpaper engines at
  // once. Dropping will-change as well lets Chromium release the hidden
  // backing layers until a context loss needs them again.
  const still = `
@media (prefers-reduced-motion: reduce) {
  #${BACKDROP_LAYER_ID}-live > .dsh-live-layer { animation: none !important; }
}
@media (prefers-reduced-transparency: reduce) {
  #${BACKDROP_LAYER_ID}-live { opacity: 0.35; }
}
#${BACKDROP_LAYER_ID}[${SHADER_ACTIVE_ATTR}="true"] > #${BACKDROP_LAYER_ID}-live > .dsh-live-layer {
  animation-play-state: paused !important;
  will-change: auto;
}
`.trim();

  return [keyframes, ...rules, art, still].filter(part => part !== '').join('\n');
}

/**
 * Window-drag repair, for the hosts where a full-window overlay would otherwise
 * cancel DSH's own draggable regions.
 *
 * Two independent problems are covered here; neither depends on the wallpaper or
 * glass switches, so this stylesheet is emitted whenever the plugin is loaded.
 *
 * 1. Windows — Electron derives the draggable region as
 *      (every `-webkit-app-region: drag` rectangle)
 *      MINUS (every `-webkit-app-region: no-drag` rectangle)
 *    and that subtraction ignores `pointer-events`. The dsh-pet "吃白饭"
 *    mini-game mounts `#dsh-pet-baifan-root` as `position:fixed; inset:0` over
 *    the whole window with `-webkit-app-region:none !important`; that single
 *    full-window no-drag rectangle cancels DSH's 40px caption strip, so the
 *    title bar cannot be dragged and double-click-to-maximize stops working
 *    (observed on Windows).
 *    `initial` restores the property to "unset", removing the layer from that
 *    subtraction without touching its pointer behaviour. The selector carries
 *    specificity (1,2,2) + `!important`, outranking the overlay's (1,0,0) +
 *    `!important` while leaving dsh-pet's own code untouched, so updating the
 *    pet plugin cannot break this and this cannot break the pet.
 *
 * 2. macOS (DSH ≥ 0.2.2-rc.2, `window-drag-regions` upgrade guide) — Desktop no
 *    longer grants a global `no-drag` exclusion to controls and ARIA roles
 *    anywhere in the page. Only controls inside `data-window-drag` rows or
 *    `data-window-drag-controls` scopes get one automatically, and a custom
 *    overlay that covers a header must now declare its own region. The wallpaper
 *    layer is such an overlay: it is mounted `position: fixed; inset: 0` over the
 *    window, so the client half marks it with `data-window-drag-exclude` and the
 *    rule below keeps its children out of any inherited drag region. The layer
 *    is `pointer-events: none`, so this changes only the window-region
 *    computation, never click behaviour.
 *
 * Scoped to the platforms that need it, so a plain Web page gets an inert (but
 * harmless) stylesheet.
 *
 * @returns CSS text.
 */
export function buildWindowDragCss() {
  return `
html[data-windows-titlebar] body #dsh-pet-baifan-root,
html[data-windows-titlebar] body [id^="dsh-pet-baifan"] {
  -webkit-app-region: initial !important;
}
html[data-windows-titlebar] body #dsh-pet-baifan-root *,
html[data-windows-titlebar] body [id^="dsh-pet-baifan"] * {
  -webkit-app-region: initial !important;
}
[data-platform="darwin"] #${BACKDROP_LAYER_ID},
[data-platform="darwin"] #${BACKDROP_LAYER_ID} > img,
[data-platform="darwin"] #${BACKDROP_LAYER_ID} > video,
[data-platform="darwin"] #${BACKDROP_LAYER_ID} > .dsh-backdrop-scrim {
  -webkit-app-region: no-drag;
}
`.trim();
}

/**
 * Liquid glass on DSH's composer frame (`[data-composer-card]`, a stable
 * attribute — CSS-module class names are hashed and must not be targeted).
 *
 * The frosted backing holds its shape. A second layer paints the moving light
 * separately, so pointer motion cannot displace the outline or the controls.
 *
 * @param backdrop - normalised backdrop.
 * @returns CSS text.
 */
export function buildGlassCss(backdrop, preview = false) {
  const alpha = num(backdrop.glassOpacity / 100);
  const lite = isLiteGlass(backdrop);
  // The single biggest cost is the backdrop-filter chain. The lite preset uses
  // ONE blur() only; chaining saturate/brightness/contrast forces three extra
  // full-surface passes and is the main reason low-end PCs drop frames.
  const blur = backdrop.performance ? Math.min(backdrop.glassBlur, 8) : backdrop.glassBlur;
  const sat = num(backdrop.glassSaturate / 100);
  const hi = num(backdrop.glassHighlight / 100);
  const sh = num(backdrop.glassShadow / 100);
  const radius = backdrop.glassRadius;
  // The sample is a private settings surface. Never mark it as a real
  // composer or enable the user's glass switch to render a preview.
  const host = preview ? 'body' : `body[${GLASS_ATTR}="on"]`;
  const card = preview ? '.cctAtelier .cctGlassSample' : '[data-composer-card]';
  const normal = ':where(:not([data-error], [aria-invalid="true"], [data-dragging]))';
  const surface = `${host} ${card}${normal}`;
  const day = `${host}:not([data-ds-dark-theme]) ${card}${normal}`;
  // The native workspace picker uses ::after for its own dashed outline.
  const lightSurface = `${surface}:where(:not([class*="_cardWorkspaceTrigger"]))`;
  const water = !lite && !backdrop.performance ? backdrop.refract / 24 : 0;
  const rippleFeather = Math.round(27 - backdrop.refractFrequency * 0.46);
  const filter = lite
    ? `blur(${blur}px)`
    : `blur(${blur}px) saturate(${sat}) brightness(${num(1.05)}) contrast(${num(1.1)})`;
  const transition = lite
    ? 'transition: none;'
    : 'transition: --glass-glow 180ms cubic-bezier(0.22, 1, 0.36, 1);';

  return `
/* ---- Pointer state. Only the INTENSITY is interpolated; position variables
   must never be transitioned (Google's interactive-content-reveal guide:
   animating position produces a lagging trail). ---- */
@property --glass-glow { syntax: '<number>'; inherits: false; initial-value: 0; }
${water > 0 ? `@property --glass-ripple-size { syntax: '<length>'; inherits: true; initial-value: 0px; }
@property --glass-ripple-alpha { syntax: '<number>'; inherits: true; initial-value: 0; }
@property --glass-light-scale { syntax: '<number>'; inherits: true; initial-value: 1; }` : ''}

@supports ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  ${surface} {
    /* Keep the material present while typing. The native border and focus
       shadow still take over when a control inside the card has focus. */
    position: relative;
    isolation: isolate;
    background: transparent;
    border-radius: ${radius}px;
    --glass-x: 50%;
    --glass-y: 16%;
    --glass-glow: 0.30;
    --glass-plate: var(--dsw-specific-input-major, Canvas);
    --glass-tint: var(--dsw-alias-state-business-primary, #609eff);
    --glass-veil: 0%;
    ${transition}
  }
  ${surface}::before {
    content: "";
    position: absolute;
    inset: 0;
    z-index: -1;
    border-radius: inherit;
    pointer-events: none;
    /* Convex liquid-glass sheen + Fresnel grazing perimeter (inspired by PlugFox/g1455). */
    background-image:
      linear-gradient(180deg,
        color-mix(in srgb, var(--glass-plate) var(--glass-veil), transparent) 0%,
        color-mix(in srgb, var(--glass-plate) var(--glass-veil), transparent) 48%,
        transparent 100%),
      linear-gradient(180deg,
        rgba(255,255,255,${num(hi * 0.18)}) 0%,
        rgba(255,255,255,${num(hi * 0.035)}) 26%,
        transparent 58%,
        rgba(255,255,255,${num(hi * 0.08)}) 100%),
      linear-gradient(135deg,
        rgba(186,230,253,${num(hi * 0.14)}) 0%,
        transparent 28%,
        transparent 72%,
        rgba(233,213,255,${num(hi * 0.12)}) 100%);
    background-color: color-mix(in srgb, var(--glass-plate) ${Math.round(alpha * 100)}%, transparent);
    box-shadow:
      inset 0 0 0 1px rgba(255,255,255,${num(hi * 0.36)}),
      inset 0 1px 0.5px rgba(255,255,255,${num(hi * 0.56)}),
      inset 0 -1px 0.5px rgba(0,0,0,${num(hi * 0.24)}),
      inset 1px 0 0.5px rgba(186,230,253,${num(hi * 0.22)}),
      inset -1px 0 0.5px rgba(245,208,254,${num(hi * 0.20)}),
      inset 0 12px 24px -16px rgba(255,255,255,${num(hi * 0.20)});
    -webkit-backdrop-filter: ${filter};
    backdrop-filter: ${filter};
  }
  /* Light-mode optical calibration: keep rim crisp on bright canvases. */
  ${day}::before {
    box-shadow:
      inset 0 0 0 1px rgba(255,255,255,${num(Math.min(0.85, hi * 0.72))}),
      inset 0 1px 0.5px rgba(255,255,255,${num(Math.min(0.95, hi * 0.88))}),
      inset 0 -1px 0.5px rgba(15,23,42,${num(hi * 0.10)}),
      inset 0 10px 22px -14px rgba(255,255,255,${num(hi * 0.35)});
  }
  ${lite ? '' : `${lightSurface}::after {
    content: "";
    position: absolute;
    inset: 2px;
    z-index: -1;
    border-radius: max(0px, ${radius - 2}px);
    pointer-events: none;
    --glass-glow: inherit;
    opacity: max(var(--glass-glow), var(--glass-ripple-alpha, 0));
    ${water > 0 ? 'scale: var(--glass-light-scale) 1;' : ''}
    background-image:
      ${water > 0 ? `radial-gradient(circle at var(--glass-press-x, 50%) var(--glass-press-y, 50%),
        transparent max(0px, calc(var(--glass-ripple-size) - ${rippleFeather}px)),
        rgb(255 255 255 / calc(var(--glass-ripple-alpha) * ${num(0.14 + 0.32 * water)})) var(--glass-ripple-size),
        rgb(186 230 253 / calc(var(--glass-ripple-alpha) * ${num(0.06 + 0.14 * water)})) calc(var(--glass-ripple-size) + ${Math.max(4, Math.round(rippleFeather * 0.45))}px),
        transparent calc(var(--glass-ripple-size) + ${rippleFeather}px)),` : ''}
      ${water > 0 ? `radial-gradient(ellipse 104px 3px at var(--glass-x) 0%,
        rgb(255 255 255 / ${num(hi * 1.16)}) 0%, transparent 100%),
      radial-gradient(ellipse 140px 6px at calc(100% - var(--glass-x)) 100%,
        color-mix(in srgb, var(--glass-tint) ${Math.round(hi * 56)}%, transparent), transparent 100%),` : ''}
      radial-gradient(ellipse 240px 26px at var(--glass-x) -4px,
        rgb(255 255 255 / ${num(hi * 0.46)}) 0%,
        rgb(196 226 255 / ${num(hi * 0.16)}) 46%,
        transparent 100%),
      radial-gradient(ellipse 210px 76px at var(--glass-x) var(--glass-y),
        rgb(255 255 255 / ${num(hi * 0.13)}) 0%, transparent 100%),
      radial-gradient(ellipse 170px 64px at var(--glass-x) var(--glass-y),
        rgb(216 196 255 / ${num(hi * 0.06)}) 0%, transparent 100%),
      radial-gradient(ellipse 220px 18px at calc(100% - var(--glass-x)) calc(100% + 4px),
        rgb(255 255 255 / ${num(hi * 0.16)}) 0%, transparent 100%);
  }`}
  ${surface}:not(:focus-within) {
    border-color: rgba(255,255,255,${num(hi * 0.6)});
    box-shadow:
      0 12px 36px -6px rgba(0,0,0,${sh}),
      0 4px 12px -2px rgba(0,0,0,${num(sh * 0.42)}),
      0 1px 2px rgba(0,0,0,${num(sh * 0.24)});
  }
  ${day}:not(:focus-within) {
    border-color: rgba(15,23,42,${num(Math.max(0.08, hi * 0.18))});
    box-shadow:
      0 12px 32px -8px rgba(15,23,42,${num(sh * 0.55)}),
      0 3px 10px -2px rgba(15,23,42,${num(sh * 0.28)}),
      0 0 0 0.5px rgba(255,255,255,${num(Math.min(0.85, hi * 0.7))});
  }
  ${surface}:focus-within { --glass-glow: 0.58; }
  /* Lift the original input colour behind the draft on focus. Leave the
     footer and the host's focus stroke clear, and respect zero opacity. */
  ${surface}:focus-within { --glass-veil: ${Math.round(Math.min(0.32, alpha * 1.65) * 100)}%; }
  ${lite ? '' : `${surface}:hover { --glass-glow: 1; }`}
}
@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  ${surface} {
    background: color-mix(in srgb, var(--dsw-specific-input-major, #202024) 92%, transparent);
    backdrop-filter: none;
    -webkit-backdrop-filter: none;
  }
}
/* Touch / reduced-motion: fixed light source, no tracking, no transition.
   smoothui and Twilight Echo both keep the GLASS but freeze the motion. */
@media (any-pointer: coarse) and (not (any-pointer: fine)), (prefers-reduced-motion: reduce) {
  ${surface}, ${surface}:hover, ${surface}:focus-within {
    --glass-glow: 0.28;
    transition: none;
  }
}
${water > 0 ? `@media (prefers-reduced-motion: reduce) {
  ${lightSurface}::after { scale: none; }
}` : ''}
@media (prefers-reduced-transparency: reduce), (forced-colors: active) {
  ${surface} {
    background: var(--dsw-specific-input-major, #202024);
    backdrop-filter: none;
    -webkit-backdrop-filter: none;
    filter: none;
  }
  ${surface}::before {
    content: none;
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
  ${lite ? '' : `${lightSurface}::after { content: none; }`}
}
`;
}

/**
 * Compute the pointer-driven CSS variable values for one glass element.
 *
 * Pure function — no DOM. Adapted from high-star, production implementations:
 *   - Twilight Echo (424★, real Electron app): `MAX_ELASTIC_SHIFT_PX = 10`,
 *     "elastic shifts beyond 10px push neighbouring layout" — so the pointer
 *     may nudge the HIGHLIGHT by at most 10px, never the element itself.
 *   - smoothui (1046★): critically damped light, no element wobble.
 *   - Google's interactive-content-reveal guide: only the intensity variable
 *     is interpolated; position variables are written directly (no trail).
 *
 * @param event - `{ clientX, clientY }`.
 * @param rect  - the element's `getBoundingClientRect()` result.
 * @param options - `{ elasticShift }`.
 * @returns a map of CSS custom-property names to string values.
 */
export function pointerGlassVars(event, rect, options = {}) {
  const shift = Number.isFinite(options.elasticShift) ? options.elasticShift : 6;
  const w = Math.max(1, rect.width);
  const h = Math.max(1, rect.height);
  const left = rect.left ?? 0;
  const top = rect.top ?? 0;
  const cx = left + w / 2;
  const cy = top + h / 2;

  // Pointer position inside the element (0..100%).
  const px = Math.min(100, Math.max(0, ((event.clientX - left) / w) * 100));
  const py = Math.min(100, Math.max(0, ((event.clientY - top) / h) * 100));

  // A tiny elastic nudge of the light, clamped to `shift` px. This is the
  // "liquid" give; the element and its layout never move.
  const ex = Math.max(-shift, Math.min(shift, (event.clientX - cx) * 0.012));
  const ey = Math.max(-shift, Math.min(shift, (event.clientY - cy) * 0.012));

  const signed = (base, delta) => (
    delta < 0 ? `calc(${num(base)}% - ${num(-delta)}px)` : `calc(${num(base)}% + ${num(delta)}px)`
  );
  return {
    '--glass-x': signed(px, ex),
    '--glass-y': signed(py, ey),
  };
}

/** Neutral values used when the pointer leaves the glass. */
export function restingGlassVars() {
  return {
    '--glass-x': '50%',
    '--glass-y': '16%',
  };
}

/**
 * Token overrides that make ONLY the large shell surfaces translucent.
 *
 * Isolation is deliberate: `--dsw-alias-bg-layer-1/-2` and
 * `--dsw-alias-bg-overlay` are used by code blocks, trajectory tables, message
 * cards, popovers and settings panels. Making those translucent would bleed the
 * wallpaper into text-heavy surfaces and would effectively rewrite the user's
 * pasted theme mapping there. So only the two full-window shell tokens are
 * touched; every component surface stays exactly as the theme defines it.
 *
 * A `var(--dsw-alias-bg-base)` self-reference cannot be used here:
 * ThemePresenter writes these with `body.style.setProperty(name, value)`, and a
 * value referencing its own property is a cycle. The concrete surface colour is
 * taken from the already-built theme token map and mixed down with `color-mix`.
 *
 * IMPORTANT: there is NO hardcoded fallback. When the user only turns on the
 * wallpaper without pasting a theme, `themeTokens` is empty and substituting
 * `#ffffff` / `#14161a` here would stomp whatever built-in/preset theme DSH
 * actually has active. In that case we emit nothing at all and rely on the body
 * background + scrim for the translucent look, leaving DSH's real shell tokens
 * untouched.
 *
 * @param backdrop - normalised backdrop.
 * @param themeTokens - the theme half's `{ light, dark }` token map (may be empty).
 * @returns token -> `{ light, dark }`; empty when the wallpaper is off or no
 *   real theme value is available for a token.
 */
export function buildBackgroundTokens(backdrop, themeTokens = {}) {
  if (!hasWallpaper(backdrop)) return {};
  // Keep enough of the surface colour that text stays readable; the scrim
  // supplies the rest of the contrast.
  const keep = clampNumber(backdrop.surfaceOpacity, 25, 95, DEFAULT_BACKDROP.surfaceOpacity);
  const out = {};
  for (const name of ['--dsw-alias-bg-base', '--dsw-specific-sidebar-fill']) {
    const entry = themeTokens[name];
    // Only emit a token when BOTH schemes carry a real observed value. Never
    // invent one: an empty themeTokens map must return {} (bug #6).
    if (entry === undefined || entry === null
      || typeof entry.light !== 'string' || typeof entry.dark !== 'string') continue;
    // A nested color-mix expression is still a valid first argument.
    out[name] = {
      light: `color-mix(in srgb, ${entry.light} ${keep}%, transparent)`,
      dark: `color-mix(in srgb, ${entry.dark} ${keep}%, transparent)`,
    };
  }
  return out;
}

/**
 * Descriptor for the media element the client half owns.
 *
 * @param backdrop - normalised backdrop.
 * @returns `{ tag, attributes, pauseOnReducedMotion }`, or null when off.
 */
export function describeMedia(backdrop) {
  if (backdrop.enabled !== true) return null;
  // A live scene has no media element at all: the layer stack is plain divs
  // painted by CSS. The tag `live` tells the client half to build that stack
  // instead of an <img>/<video>.
  if (backdrop.kind === 'live') {
    return { tag: 'live', attributes: {}, pauseOnReducedMotion: true };
  }
  if (backdrop.source === '') return null;
  if (backdrop.kind === 'video') {
    return {
      tag: 'video',
      attributes: { autoplay: true, muted: true, loop: true, playsinline: true, src: backdrop.source },
      pauseOnReducedMotion: backdrop.reducedMotion === true,
    };
  }
  return {
    tag: 'img',
    attributes: { src: backdrop.source, alt: '', decoding: 'async' },
    pauseOnReducedMotion: false,
  };
}

/**
 * Whether a `<video>` should be paused (OS reduced-motion, or page hidden).
 *
 * @param backdrop - normalised backdrop.
 * @param query - optional `(mediaQuery) => boolean` for testing; semantics of
 *   this second argument are unchanged.
 * @param hidden - optional page-hidden override for testing. Defaults to
 *   `document.hidden === true` when a DOM is present, so the pure function
 *   stays unit-testable without a global `document`.
 * @returns true when the caller must pause and remove the `autoplay` attribute.
 */
export function shouldPauseVideo(backdrop, query, hidden) {
  if (backdrop.enabled !== true || backdrop.kind !== 'video') return false;
  if (backdrop.reducedMotion !== true) return false;
  // A hidden document should never keep decoding a looping wallpaper video.
  const isHidden = typeof hidden === 'boolean'
    ? hidden
    : (typeof document !== 'undefined' && document.hidden === true);
  if (isHidden) return true;
  const matches = typeof query === 'function'
    ? query
    : (q) => typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      && window.matchMedia(q).matches;
  return matches('(prefers-reduced-motion: reduce)');
}
