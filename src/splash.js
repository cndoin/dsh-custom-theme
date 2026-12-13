/**
 * Custom startup / splash animation — pure logic & GPU-composited CSS.
 *
 * Supports:
 *   - Built-in GPU-composited animated presets (zero network, instant paint),
 *   - Static / animated images (URL, data URL, or IndexedDB `idb:` up to 150MB),
 *   - Intro videos (URL or local MP4/WebM via IndexedDB `idb:`).
 *
 * Performance & safety invariants:
 *   - Only animates GPU-composited properties (`transform`, `opacity`, `clip-path`),
 *     never layout properties, so entrance/exit stays locked at 60–120fps.
 *   - Never traps the user: click/Escape skips immediately and a hard timeout
 *     always tears down the overlay and revokes any object URL.
 *   - Respects `prefers-reduced-motion: reduce`, `data-window-drag-exclude`, and
 *     `-webkit-app-region: no-drag` across Windows, macOS, and Web.
 *
 * @module dsh-custom-theme/splash
 */

export const SPLASH_OVERLAY_ID = 'dsh-custom-theme-splash';
export const SPLASH_PRESET_IDS = Object.freeze([
  'aurora-emblem',
  'linear-beam',
  'liquid-curtain',
  'spotlight-reveal',
  'mac-hello',
  'terminal-boot',
  'cyber-pulse',
  'neon-grid',
  'ink-wash',
  'minimal-bloom',
]);
export const SPLASH_EXIT_IDS = Object.freeze([
  'zoom-blur',
  'fade',
  'curtain-up',
  'iris',
]);

export const DEFAULT_SPLASH = Object.freeze({
  enabled: false,
  kind: 'preset',             // 'preset' | 'image' | 'video'
  preset: 'aurora-emblem',    // one of SPLASH_PRESET_IDS
  source: '',                 // http(s) URL, raster data URL, or idb:<key>
  fit: 'cover',               // 'cover' | 'contain'
  duration: 1800,             // 600..6000 ms before exit begins
  exit: 'zoom-blur',          // one of SPLASH_EXIT_IDS
  title: 'DeepSeek Harness',  // optional headline (empty = hide text)
  subtitle: '',               // optional subtitle
  skipOnClick: true,          // click or Escape dismisses immediately
});

/** Clamp a numeric splash value safely. */
function clampSplashNumber(value, min, max, fallback) {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

/**
 * Validate a splash media URL (same security boundary as wallpaper URLs:
 * allows `http(s):`, `idb:<key>`, and raster `data:image/...` for images;
 * refuses `javascript:`, `file:`, `blob:`, SVG data URLs, and unsafe chars).
 */
export function checkSplashUrl(raw, kind) {
  if (kind === 'preset') {
    const val = typeof raw === 'string' ? raw.trim() : '';
    return val === '' ? { ok: true, value: '' } : { ok: false, reason: 'a preset splash takes no URL' };
  }
  if (typeof raw !== 'string' || raw.trim() === '') return { ok: false, reason: 'empty' };
  const value = raw.trim();
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(value)) return { ok: false, reason: 'control characters' };
  if (/["'`\\<>(){}]/.test(value)) return { ok: false, reason: 'unsafe characters' };
  if (/^idb:/i.test(value)) {
    return /^idb:[a-z0-9_-]{1,64}$/i.test(value)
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
    if (value.length > 1_500_000) return { ok: false, reason: 'image is too large to store' };
  }
  if (/^blob:/i.test(value)) {
    return { ok: false, reason: 'blob URLs are session-only and cannot be persisted' };
  }
  return { ok: true, value };
}

/** Normalize a stored/edited splash config over defaults. */
export function normalizeSplash(raw) {
  const input = raw !== null && typeof raw === 'object' ? raw : {};
  const kind = ['image', 'video'].includes(input.kind) ? input.kind : 'preset';
  const rawSource = typeof input.source === 'string' ? input.source.trim() : '';
  const checked = kind === 'preset' || rawSource === ''
    ? { ok: true, value: '' }
    : checkSplashUrl(rawSource, kind);

  const splash = {
    enabled: typeof input.enabled === 'boolean' ? input.enabled : DEFAULT_SPLASH.enabled,
    kind,
    preset: SPLASH_PRESET_IDS.includes(input.preset) ? input.preset : DEFAULT_SPLASH.preset,
    source: kind === 'preset' ? '' : (checked.ok ? checked.value : ''),
    fit: input.fit === 'contain' ? 'contain' : 'cover',
    duration: clampSplashNumber(input.duration, 600, 6000, DEFAULT_SPLASH.duration),
    exit: SPLASH_EXIT_IDS.includes(input.exit) ? input.exit : DEFAULT_SPLASH.exit,
    title: typeof input.title === 'string' ? input.title.slice(0, 80) : DEFAULT_SPLASH.title,
    subtitle: typeof input.subtitle === 'string' ? input.subtitle.slice(0, 120) : DEFAULT_SPLASH.subtitle,
    skipOnClick: typeof input.skipOnClick === 'boolean' ? input.skipOnClick : DEFAULT_SPLASH.skipOnClick,
  };
  return { splash, sourceError: checked.ok ? null : checked.reason };
}

/** Pure GPU-composited stylesheet for the startup overlay. */
export const SPLASH_CSS = `
#${SPLASH_OVERLAY_ID} {
  position: fixed;
  inset: 0;
  z-index: 2147483000;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  background: var(--dsw-alias-bg-base, #0e1016);
  color: var(--dsw-alias-label-primary, #f4f6fb);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
  -webkit-app-region: no-drag;
  user-select: none;
  will-change: transform, opacity, clip-path;
  animation: cctSplashIn 340ms cubic-bezier(0.22, 1, 0.36, 1) both;
}
#${SPLASH_OVERLAY_ID} * { -webkit-app-region: no-drag; }
@keyframes cctSplashIn {
  from { opacity: 0; }
  to { opacity: 1; }
}
/* ---- Exit transitions (GPU-composited only) ---- */
#${SPLASH_OVERLAY_ID}[data-exiting="true"][data-exit="fade"] {
  transition: opacity 460ms cubic-bezier(0.4, 0, 0.2, 1);
  opacity: 0;
  pointer-events: none;
}
#${SPLASH_OVERLAY_ID}[data-exiting="true"][data-exit="zoom-blur"] {
  transition: opacity 480ms cubic-bezier(0.22, 1, 0.36, 1), transform 520ms cubic-bezier(0.22, 1, 0.36, 1);
  opacity: 0;
  transform: scale(1.07);
  pointer-events: none;
}
#${SPLASH_OVERLAY_ID}[data-exiting="true"][data-exit="curtain-up"] {
  transition: transform 560ms cubic-bezier(0.22, 1, 0.36, 1), opacity 480ms ease;
  transform: translate3d(0, -100%, 0);
  opacity: 0.92;
  pointer-events: none;
}
#${SPLASH_OVERLAY_ID}[data-exiting="true"][data-exit="iris"] {
  transition: clip-path 560ms cubic-bezier(0.22, 1, 0.36, 1), opacity 420ms ease 120ms;
  clip-path: circle(0% at 50% 50%);
  opacity: 0;
  pointer-events: none;
}
#${SPLASH_OVERLAY_ID}[data-exit="iris"] {
  clip-path: circle(120% at 50% 50%);
}
/* ---- Media backdrop (image / video) ---- */
#${SPLASH_OVERLAY_ID} .cctSplashMedia {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: var(--splash-fit, cover);
  object-position: center;
  will-change: transform, opacity;
  animation: cctSplashMediaIn 900ms cubic-bezier(0.22, 1, 0.36, 1) both;
}
@keyframes cctSplashMediaIn {
  from { opacity: 0; transform: scale(1.04); }
  to { opacity: 1; transform: scale(1); }
}
#${SPLASH_OVERLAY_ID} .cctSplashScrim {
  position: absolute;
  inset: 0;
  background: radial-gradient(circle at 50% 48%, rgba(0,0,0,0.12), rgba(0,0,0,0.48));
  pointer-events: none;
}
/* ---- Built-in preset visuals ---- */
#${SPLASH_OVERLAY_ID} .cctSplashBg {
  position: absolute;
  inset: -20%;
  pointer-events: none;
  will-change: transform, opacity;
}
#${SPLASH_OVERLAY_ID}[data-preset="aurora-emblem"] .cctSplashBg {
  background:
    radial-gradient(ellipse 55% 42% at 36% 42%, color-mix(in srgb, var(--dsw-alias-brand-primary, #5b8cff) 52%, transparent), transparent 68%),
    radial-gradient(ellipse 48% 40% at 66% 56%, color-mix(in srgb, #9333ea 45%, transparent), transparent 70%),
    radial-gradient(ellipse 42% 35% at 50% 34%, color-mix(in srgb, #22d3ee 32%, transparent), transparent 72%);
  animation: cctSplashAurora 3600ms cubic-bezier(0.22, 1, 0.36, 1) infinite alternate;
}
@keyframes cctSplashAurora {
  from { transform: translate3d(-2%, 1%, 0) scale(1); opacity: 0.82; }
  to { transform: translate3d(2%, -2%, 0) scale(1.08); opacity: 1; }
}
#${SPLASH_OVERLAY_ID}[data-preset="liquid-curtain"] .cctSplashBg {
  background:
    linear-gradient(125deg,
      color-mix(in srgb, var(--dsw-alias-bg-base, #11131a) 90%, #1d2438) 0%,
      color-mix(in srgb, var(--dsw-alias-brand-primary, #6366f1) 24%, var(--dsw-alias-bg-base, #11131a)) 50%,
      color-mix(in srgb, var(--dsw-alias-bg-base, #11131a) 92%, #0b0d14) 100%);
}
#${SPLASH_OVERLAY_ID}[data-preset="liquid-curtain"] .cctSplashBg::after {
  content: "";
  position: absolute;
  inset: 0;
  background: linear-gradient(108deg, transparent 30%, rgba(255,255,255,0.16) 50%, transparent 70%);
  animation: cctSplashSheen 1800ms cubic-bezier(0.22, 1, 0.36, 1) both;
}
@keyframes cctSplashSheen {
  from { transform: translate3d(-65%, 0, 0); }
  to { transform: translate3d(65%, 0, 0); }
}
#${SPLASH_OVERLAY_ID}[data-preset="cyber-pulse"] .cctSplashBg {
  background:
    radial-gradient(circle at 50% 50%, color-mix(in srgb, var(--dsw-alias-brand-primary, #38bdf8) 28%, transparent) 0%, transparent 56%);
}
#${SPLASH_OVERLAY_ID}[data-preset="cyber-pulse"] .cctSplashRing {
  position: absolute;
  width: 220px;
  height: 220px;
  border-radius: 50%;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-brand-primary, #38bdf8) 55%, transparent);
  box-shadow: 0 0 28px color-mix(in srgb, var(--dsw-alias-brand-primary, #38bdf8) 32%, transparent);
  animation: cctSplashPulse 1700ms cubic-bezier(0.16, 1, 0.3, 1) infinite;
  pointer-events: none;
}
@keyframes cctSplashPulse {
  0% { transform: scale(0.55); opacity: 0.9; }
  100% { transform: scale(1.9); opacity: 0; }
}
#${SPLASH_OVERLAY_ID}[data-preset="minimal-bloom"] .cctSplashBg {
  background: radial-gradient(circle at 50% 50%, color-mix(in srgb, var(--dsw-alias-brand-primary, #7c8cff) 16%, transparent), transparent 62%);
}
#${SPLASH_OVERLAY_ID}[data-preset="linear-beam"] .cctSplashBg {
  background:
    radial-gradient(ellipse 65% 28% at 50% 50%, color-mix(in srgb, var(--dsw-alias-brand-primary, #6366f1) 34%, transparent), transparent 70%),
    linear-gradient(180deg, transparent 48.5%, rgba(255,255,255,0.22) 50%, transparent 51.5%);
  animation: cctSplashBeam 1600ms cubic-bezier(0.16, 1, 0.3, 1) both;
}
@keyframes cctSplashBeam {
  from { opacity: 0; transform: scaleX(0.35); }
  to { opacity: 1; transform: scaleX(1); }
}
#${SPLASH_OVERLAY_ID}[data-preset="spotlight-reveal"] .cctSplashBg {
  background:
    conic-gradient(from 160deg at 50% -12%, transparent 0deg, color-mix(in srgb, var(--dsw-alias-brand-primary, #7c8cff) 34%, rgba(255,255,255,0.22)) 20deg, transparent 40deg),
    radial-gradient(ellipse 52% 38% at 50% 42%, color-mix(in srgb, var(--dsw-alias-brand-primary, #7c8cff) 20%, transparent), transparent 72%);
  animation: cctSplashSpotlight 1800ms cubic-bezier(0.16, 1, 0.3, 1) both;
}
@keyframes cctSplashSpotlight {
  from { opacity: 0; transform: translate3d(0, -8%, 0) scale(0.92); }
  to { opacity: 1; transform: translate3d(0, 0, 0) scale(1); }
}
#${SPLASH_OVERLAY_ID}[data-preset="mac-hello"] .cctSplashBg {
  background:
    radial-gradient(ellipse 60% 45% at 25% 40%, rgba(244,114,182,0.34), transparent 68%),
    radial-gradient(ellipse 55% 45% at 75% 45%, rgba(56,189,248,0.34), transparent 68%),
    radial-gradient(ellipse 50% 45% at 50% 72%, rgba(167,139,250,0.34), transparent 68%);
  animation: cctSplashAurora 3000ms ease-in-out infinite alternate;
}
#${SPLASH_OVERLAY_ID}[data-preset="mac-hello"] .cctSplashTitle {
  font-size: 32px;
  font-weight: 700;
  letter-spacing: -0.03em;
  background: linear-gradient(95deg, #f472b6, #a78bfa 38%, #38bdf8 72%, #34d399);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  text-shadow: none;
}
#${SPLASH_OVERLAY_ID}[data-preset="terminal-boot"] {
  background: #090b0f;
  color: #a7f3d0;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
#${SPLASH_OVERLAY_ID}[data-preset="terminal-boot"] .cctSplashBg {
  background: radial-gradient(circle at 50% 50%, rgba(16,185,129,0.12), transparent 65%);
}
#${SPLASH_OVERLAY_ID}[data-preset="terminal-boot"] .cctSplashTerm {
  position: relative;
  z-index: 2;
  margin-top: 8px;
  padding: 12px 16px;
  border-radius: 10px;
  border: 1px solid rgba(52,211,153,0.28);
  background: rgba(6, 12, 10, 0.72);
  text-align: left;
  font-size: 12px;
  line-height: 1.65;
  color: #6ee7b7;
  min-width: 280px;
  box-shadow: 0 12px 36px rgba(0,0,0,0.45);
}
#${SPLASH_OVERLAY_ID}[data-preset="terminal-boot"] .cctSplashTermLine {
  opacity: 0;
  animation: cctSplashTextIn 320ms ease forwards;
}
#${SPLASH_OVERLAY_ID}[data-preset="neon-grid"] .cctSplashBg {
  background:
    radial-gradient(ellipse 60% 34% at 50% 42%, rgba(236,72,153,0.30), transparent 68%),
    linear-gradient(rgba(56,189,248,0.14) 1px, transparent 1px),
    linear-gradient(90deg, rgba(56,189,248,0.14) 1px, transparent 1px);
  background-size: 100% 100%, 44px 44px, 44px 44px;
  transform: perspective(520px) rotateX(56deg) translateY(18%);
  opacity: 0.72;
  animation: cctSplashGrid 2400ms linear infinite;
}
@keyframes cctSplashGrid {
  from { transform: perspective(520px) rotateX(56deg) translate3d(0, 14%, 0); }
  to { transform: perspective(520px) rotateX(56deg) translate3d(0, 22%, 0); }
}
#${SPLASH_OVERLAY_ID}[data-preset="ink-wash"] .cctSplashBg {
  background:
    radial-gradient(circle at 46% 48%, color-mix(in srgb, var(--dsw-alias-label-primary, #1f242c) 26%, transparent) 0%, transparent 46%),
    radial-gradient(circle at 58% 54%, color-mix(in srgb, var(--dsw-alias-brand-primary, #5b8cff) 18%, transparent) 0%, transparent 56%);
  animation: cctSplashInk 1800ms cubic-bezier(0.16, 1, 0.3, 1) both;
}
@keyframes cctSplashInk {
  from { opacity: 0; transform: scale(0.72); }
  to { opacity: 0.92; transform: scale(1.06); }
}
/* ---- Center card / emblem + staggered typography ---- */
#${SPLASH_OVERLAY_ID} .cctSplashCenter {
  position: relative;
  z-index: 2;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 28px 36px;
  text-align: center;
  will-change: transform, opacity;
  animation: cctSplashCenterIn 520ms cubic-bezier(0.16, 1, 0.3, 1) both;
}
#${SPLASH_OVERLAY_ID}[data-preset="liquid-curtain"] .cctSplashCenter,
#${SPLASH_OVERLAY_ID}[data-preset="linear-beam"] .cctSplashCenter {
  border-radius: 24px;
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-1, #181b24) 48%, transparent);
  -webkit-backdrop-filter: blur(22px) saturate(180%);
  backdrop-filter: blur(22px) saturate(180%);
  border: 1px solid rgba(255,255,255,0.20);
  box-shadow:
    inset 0 1px 0 rgba(255,255,255,0.40),
    inset 1px 0 0 rgba(186,230,253,0.18),
    inset -1px 0 0 rgba(245,208,254,0.16),
    0 24px 64px rgba(0,0,0,0.38);
}
@keyframes cctSplashCenterIn {
  from { opacity: 0; transform: translate3d(0, 16px, 0) scale(0.95); }
  to { opacity: 1; transform: translate3d(0, 0, 0) scale(1); }
}
#${SPLASH_OVERLAY_ID} .cctSplashEmblem {
  position: relative;
  width: 58px;
  height: 58px;
  border-radius: 17px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: linear-gradient(135deg, var(--dsw-alias-brand-primary, #5b8cff), #9333ea);
  box-shadow:
    inset 0 1px 0 rgba(255,255,255,0.52),
    0 12px 32px color-mix(in srgb, var(--dsw-alias-brand-primary, #5b8cff) 46%, transparent);
  color: #fff;
  font-size: 24px;
  font-weight: 700;
  letter-spacing: -0.02em;
  animation: cctSplashEmblemIn 620ms cubic-bezier(0.16, 1, 0.3, 1) 70ms both;
}
@keyframes cctSplashEmblemIn {
  from { opacity: 0; transform: scale(0.76) translate3d(0, 8px, 0); }
  to { opacity: 1; transform: scale(1) translate3d(0, 0, 0); }
}
#${SPLASH_OVERLAY_ID} .cctSplashTitle {
  font-size: 24px;
  font-weight: 600;
  letter-spacing: -0.02em;
  line-height: 1.25;
  text-shadow: 0 2px 18px rgba(0,0,0,0.28);
  animation: cctSplashTextIn 540ms cubic-bezier(0.16, 1, 0.3, 1) 160ms both;
}
#${SPLASH_OVERLAY_ID} .cctSplashSubtitle {
  font-size: 13px;
  opacity: 0.78;
  max-width: 420px;
  line-height: 1.45;
  animation: cctSplashTextIn 540ms cubic-bezier(0.16, 1, 0.3, 1) 240ms both;
}
@keyframes cctSplashTextIn {
  from { opacity: 0; transform: translate3d(0, 10px, 0); }
  to { opacity: 1; transform: translate3d(0, 0, 0); }
}
/* ---- GPU-composited progress hairline ---- */
#${SPLASH_OVERLAY_ID} .cctSplashBar {
  position: relative;
  width: 140px;
  height: 2px;
  margin-top: 6px;
  border-radius: 999px;
  overflow: hidden;
  background: rgba(255,255,255,0.14);
}
#${SPLASH_OVERLAY_ID} .cctSplashBarFill {
  position: absolute;
  inset: 0;
  transform-origin: left center;
  background: linear-gradient(90deg, var(--dsw-alias-brand-primary, #5b8cff), #c084fc);
  will-change: transform;
  animation: cctSplashProgress var(--splash-duration, 1800ms) cubic-bezier(0.25, 0.8, 0.25, 1) forwards;
}
@keyframes cctSplashProgress {
  from { transform: scaleX(0); }
  to { transform: scaleX(1); }
}
#${SPLASH_OVERLAY_ID} .cctSplashSkip {
  position: absolute;
  right: 20px;
  bottom: 18px;
  z-index: 3;
  padding: 5px 12px;
  border-radius: 999px;
  border: 1px solid rgba(255,255,255,0.22);
  background: rgba(0,0,0,0.28);
  -webkit-backdrop-filter: blur(10px);
  backdrop-filter: blur(10px);
  color: rgba(255,255,255,0.86);
  font-size: 12px;
  cursor: pointer;
}
@media (prefers-reduced-motion: reduce) {
  #${SPLASH_OVERLAY_ID},
  #${SPLASH_OVERLAY_ID} .cctSplashBg,
  #${SPLASH_OVERLAY_ID} .cctSplashBg::after,
  #${SPLASH_OVERLAY_ID} .cctSplashRing,
  #${SPLASH_OVERLAY_ID} .cctSplashCenter,
  #${SPLASH_OVERLAY_ID} .cctSplashMedia {
    animation: none !important;
  }
  #${SPLASH_OVERLAY_ID}[data-exiting="true"] {
    transition: opacity 180ms ease !important;
    transform: none !important;
    clip-path: none !important;
  }
}
`;
