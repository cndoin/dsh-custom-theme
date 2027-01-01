// Optical Liquid-Glass & Nebula Reasoning Effort Slider.
// Track concept & starfield heritage adapted from Bai-2008/dsh-better-panel (MIT);
// optical liquid-glass lens droplet, Fresnel prism rim, dynamic under-glow, and
// iOS-style refractive drag morph crafted for dsh-custom-theme.
// See LICENSE for upstream copyright notices.
const EFFORT_TRACK_INSET = 11;
const EFFORT_RAIL_INSET = EFFORT_TRACK_INSET + 4;
const EFFORT_THUMB_RADIUS = 14;
export const REASONING_CSS = `
@property --effort-angle {
  syntax: '<angle>';
  inherits: false;
  initial-value: 0deg;
}
/* The flagship slider is intentionally inline: it replaces the native Effort
   row instead of hiding behind a fold-out pane. The plugin marks only that
   duplicate host row with data-cct-native-effort-hidden, sets it disabled so
   host arrow navigation skips it, and restores both on unmount. */
[data-model-menu][role="menu"] > button[data-cct-native-effort-hidden="true"] {
  display: none !important;
}
.cctEffort {
  --effort-cyan: #38bdf8;
  --effort-blue: #4d93f8;
  --effort-indigo: #6d5dfc;
  --effort-violet: #9333ea;
  --effort-orchid: #d946ef;
  --effort-highlight: var(--dsw-alias-state-business-primary, #a881ff);
  --effort-nebula: color-mix(in srgb, #a346ed 82%, var(--effort-highlight));
  --effort-ink: var(--dsw-alias-label-primary, CanvasText);
  --effort-text-blue: #1d58b8;
  --effort-text-violet: #6d28d9;
  --effort-tone: color-mix(in oklab, var(--effort-blue), var(--effort-violet) var(--effort-depth, 0%));
  --effort-glide: 0;
  --effort-stretch: 0;
  min-width: 0;
  box-sizing: border-box;
  user-select: none;
  position: relative;
  isolation: isolate;
  overflow: visible;
  margin: 6px 4px 6px;
  padding: 10px 12px 6px;
  border-radius: 15px;
  color: var(--effort-ink);
  border: 1px solid color-mix(in srgb, var(--effort-ink) 12%, transparent);
  background:
    linear-gradient(165deg,
      rgba(255,255,255,0.52) 0%,
      rgba(255,255,255,0.18) 38%,
      rgba(255,255,255,0.06) 100%),
    color-mix(in srgb, var(--dsw-alias-bg-layer-1, #ffffff) 62%, transparent);
  -webkit-backdrop-filter: blur(18px) saturate(165%);
  backdrop-filter: blur(18px) saturate(165%);
  box-shadow:
    inset 0 1px 0.5px rgba(255,255,255,0.82),
    inset 1px 0 0.5px rgba(186,230,253,0.42),
    inset -1px 0 0.5px rgba(233,213,255,0.38),
    inset 0 -1px 0.5px rgba(15,23,42,0.06),
    0 6px 20px -8px rgba(15,23,42,0.14);
  transition: border-color 240ms ease, box-shadow 260ms ease, background 240ms ease;
}
/* Reactive ambient floor glow that glides beneath the active thumb. */
.cctEffort::before {
  content: "";
  position: absolute;
  inset: 0;
  z-index: -1;
  border-radius: inherit;
  pointer-events: none;
  opacity: 0;
  background:
    radial-gradient(ellipse 112px 50px at calc(27px + (100% - 54px) * var(--effort-pos, 0)) 76%,
      color-mix(in srgb, var(--effort-tone) 22%, transparent) 0%,
      transparent 74%);
  transition: opacity 240ms ease;
}
.cctEffort[data-colored="true"]::before { opacity: 0.9; }
.cctEffort[data-dragging="true"]::before { opacity: 1; }
/* Max-level animated prismatic Fresnel perimeter aura. */
.cctEffort[data-max="true"] {
  border-color: color-mix(in srgb, var(--effort-nebula) 46%, transparent);
  box-shadow:
    inset 0 1px 0.5px rgba(255,255,255,0.88),
    inset 1px 0 0.5px rgba(186,230,253,0.55),
    inset -1px 0 0.5px rgba(245,208,254,0.55),
    0 0 0 1px color-mix(in srgb, var(--effort-nebula) 24%, transparent),
    0 10px 26px -8px color-mix(in srgb, var(--effort-nebula) 38%, transparent);
}
.cctEffort[data-max="true"]::after {
  content: "";
  position: absolute;
  inset: -1px;
  z-index: -1;
  border-radius: inherit;
  padding: 1px;
  pointer-events: none;
  background: conic-gradient(
    from var(--effort-angle),
    color-mix(in srgb, var(--effort-cyan) 65%, transparent),
    color-mix(in srgb, var(--effort-indigo) 70%, transparent),
    color-mix(in srgb, var(--effort-orchid) 75%, transparent),
    color-mix(in srgb, var(--effort-cyan) 65%, transparent)
  );
  -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
  -webkit-mask-composite: xor;
  mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
  mask-composite: exclude;
  opacity: 0.72;
}
/* Dark-mode obsidian liquid-glass calibration. */
body[data-ds-dark-theme] .cctEffort {
  --effort-text-blue: #8cc2ff;
  --effort-text-violet: #d0b2ff;
  border-color: rgba(255,255,255,0.12);
  background:
    linear-gradient(165deg,
      rgba(255,255,255,0.10) 0%,
      rgba(255,255,255,0.03) 40%,
      rgba(0,0,0,0.12) 100%),
    color-mix(in srgb, var(--dsw-alias-bg-layer-1, #181a22) 66%, transparent);
  box-shadow:
    inset 0 1px 0.5px rgba(255,255,255,0.22),
    inset 1px 0 0.5px rgba(186,230,253,0.16),
    inset -1px 0 0.5px rgba(245,208,254,0.15),
    inset 0 -1px 0.5px rgba(0,0,0,0.34),
    0 10px 28px -10px rgba(0,0,0,0.48);
}
body[data-ds-dark-theme] .cctEffort[data-max="true"] {
  border-color: color-mix(in srgb, var(--effort-nebula) 54%, transparent);
  box-shadow:
    inset 0 1px 0.5px rgba(255,255,255,0.30),
    inset 1px 0 0.5px rgba(186,230,253,0.28),
    inset -1px 0 0.5px rgba(245,208,254,0.28),
    0 0 24px -6px color-mix(in srgb, var(--effort-nebula) 52%, transparent),
    0 12px 30px -10px rgba(0,0,0,0.56);
}
/* ---- Header & Optical Status Pill ---- */
.cctEffortHeader {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  width: 100%; box-sizing: border-box; padding: 0 1px 2px; border: 0; background: transparent;
  text-align: start; color: inherit; font: inherit; font-size: 13px; font-weight: 500;
  letter-spacing: -0.01em;
  cursor: pointer;
}
.cctEffortTitleGroup {
  display: inline-flex; align-items: center; gap: 6px; min-width: 0;
}
.cctEffortTitleGroup > span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cctEffortGlyph {
  flex: 0 0 auto; width: 14px; height: 14px; display: block;
  color: var(--dsw-alias-label-secondary, var(--effort-ink));
  opacity: 0.78;
  transform: rotate(calc(var(--effort-pos, 0) * 90deg)) scale(calc(0.92 + var(--effort-pos, 0) * 0.14));
  transition: color 220ms ease, opacity 220ms ease, transform 260ms cubic-bezier(0.22, 1, 0.36, 1), filter 240ms ease;
}
.cctEffort[data-colored="true"] .cctEffortGlyph {
  color: color-mix(in srgb, var(--effort-text-blue), var(--effort-text-violet) var(--effort-depth, 0%));
  opacity: 1;
}
.cctEffort[data-max="true"] .cctEffortGlyph {
  color: var(--effort-nebula);
  filter: drop-shadow(0 0 5px color-mix(in srgb, var(--effort-nebula) 70%, transparent));
}
.cctEffortHeader:focus-visible,
.cctEffortRail:has(.cctEffortRange:focus-visible):not(:has(.cctEffortThumb)) {
  outline: 2px solid var(--effort-text-blue); outline-offset: 2px; border-radius: 6px;
}
.cctEffort:not([data-dragging="true"]) .cctEffortRail:has(.cctEffortRange:focus-visible) .cctEffortThumb {
  outline: 2px solid var(--effort-text-blue); outline-offset: 2px;
}
.cctEffortValue {
  display: inline-flex; align-items: center; gap: 5px;
  min-width: 0; max-width: 62%;
  padding: 2px 9px 2px 7px; border-radius: 999px;
  font-size: 11.5px; line-height: 17px; font-weight: 600;
  letter-spacing: -0.005em;
  color: var(--dsw-alias-label-secondary, var(--effort-ink));
  background: color-mix(in srgb, var(--effort-ink) 7%, transparent);
  box-shadow: inset 0 0 0 0.5px color-mix(in srgb, var(--effort-ink) 11%, transparent);
  transition: color 200ms ease, background 220ms ease, box-shadow 220ms ease;
}
.cctEffortValueText {
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.cctEffortValueDot {
  flex: 0 0 auto; width: 6px; height: 6px; border-radius: 50%;
  background: color-mix(in srgb, var(--effort-ink) 34%, transparent);
  transition: background 200ms ease, box-shadow 200ms ease, transform 200ms ease;
}
.cctEffort[data-colored="true"] .cctEffortValue {
  --effort-val-tone: color-mix(in srgb, var(--effort-text-blue), var(--effort-text-violet) var(--effort-depth, 0%));
  color: var(--effort-val-tone);
  background: color-mix(in srgb, var(--effort-val-tone) 12%, transparent);
  box-shadow:
    inset 0 1px 0 rgba(255,255,255,0.28),
    inset 0 0 0 0.5px color-mix(in srgb, var(--effort-val-tone) 26%, transparent);
}
.cctEffort[data-colored="true"] .cctEffortValueDot {
  background: var(--effort-tone);
  box-shadow: 0 0 6px color-mix(in srgb, var(--effort-tone) 70%, transparent);
}
.cctEffort[data-max="true"] .cctEffortValue {
  color: #ffffff;
  background: linear-gradient(105deg, #2256c7, #6731cc 54%, #8634c4);
  box-shadow:
    inset 0 1px 0 rgba(255,255,255,0.42),
    0 2px 10px -2px color-mix(in srgb, var(--effort-nebula) 62%, transparent);
}
.cctEffort[data-max="true"] .cctEffortValueDot {
  background: #ffffff;
  box-shadow: 0 0 6px #ffffff;
}
/* ---- Rail, Recessed Crystal Channel & Liquid Energy Core ---- */
.cctEffortRail { position: relative; height: 42px; }
.cctEffort[data-dragging="true"] .cctEffortHeader { opacity: 0; }
.cctEffort[data-dragging="true"] .cctEffortVisual::before {
  content: "";
  position: absolute; inset: -15px 2px auto; height: 6px;
  background:
    repeating-linear-gradient(90deg, currentColor 0 1px, transparent 1px 24px),
    repeating-linear-gradient(90deg, currentColor 0 1px, transparent 1px 6px) center left / 100% 3px no-repeat;
  opacity: 0.19;
}
.cctEffortVisual {
  --effort-offset: calc(${EFFORT_TRACK_INSET}px + (100% - ${2 * EFFORT_TRACK_INSET}px) * var(--effort-position));
  position: absolute; inset: 0 4px;
  container-type: inline-size;
  pointer-events: none;
}
.cctEffortTrack {
  position: absolute; inset: 50% 0 auto; height: 16px;
  overflow: hidden; transform: translateY(-50%);
  border-radius: 999px; corner-shape: round;
  background:
    linear-gradient(180deg, rgba(22,36,68,0.07), transparent 70%, rgba(255,255,255,0.15)),
    color-mix(in srgb, var(--effort-ink) 8%, transparent);
  box-shadow:
    inset 0 1.5px 3px rgba(0,0,0,0.12),
    inset 0 -1px 0.5px rgba(255,255,255,0.22),
    inset 0 0 0 0.5px color-mix(in srgb, var(--effort-ink) 13%, transparent);
}
body[data-ds-dark-theme] .cctEffortTrack {
  background:
    linear-gradient(180deg, rgba(0,0,0,0.42), rgba(0,0,0,0.18) 55%, rgba(255,255,255,0.04)),
    rgba(255,255,255,0.06);
  box-shadow:
    inset 0 2px 4px rgba(0,0,0,0.46),
    inset 0 -1px 0.5px rgba(255,255,255,0.10),
    inset 0 0 0 0.5px rgba(255,255,255,0.09);
}
.cctEffortFill {
  position: absolute; inset: 0 auto 0 0; width: var(--effort-offset);
  border-radius: 999px 0 0 999px;
  background: linear-gradient(98deg, #27b9ec, var(--effort-blue) 34%, var(--effort-tone) 96%);
  box-shadow:
    inset 0 1px 0 rgba(255,255,255,0.52),
    inset 0 -1.5px 2px rgba(0,0,0,0.18),
    0 0 14px -2px color-mix(in srgb, var(--effort-tone) 55%, transparent);
  transition: width 240ms cubic-bezier(0.22, 1, 0.36, 1);
}
/* Cylindrical liquid-tube top refraction ridge inside the energy fill. */
.cctEffortFill::before {
  content: "";
  position: absolute;
  inset: 1.5px 2px auto 3px;
  height: 36%;
  border-radius: 999px;
  background: linear-gradient(180deg, rgba(255,255,255,0.50), rgba(255,255,255,0.06));
  pointer-events: none;
}
.cctEffort[data-dragging="true"] .cctEffortFill { transition: none; }
.cctEffort[data-max="true"] .cctEffortFill {
  width: 100%;
  border-radius: 999px;
  background:
    radial-gradient(ellipse 46% 90% at 74% 52%, rgba(244,210,255,0.52), transparent 64%),
    radial-gradient(ellipse 40% 80% at 24% 45%, rgba(125,211,252,0.42), transparent 62%),
    linear-gradient(90deg, #2563eb 0%, #4f46e5 38%, #7c3aed 72%, var(--effort-nebula) 100%);
  box-shadow:
    inset 0 1px 0.5px rgba(255,255,255,0.58),
    inset 0 -1.5px 2px rgba(15,23,42,0.24),
    0 0 18px color-mix(in srgb, var(--effort-nebula) 55%, transparent);
}
.cctEffort[data-colored="false"] .cctEffortFill { display: none; }
.cctEffortStars, .cctEffortSweep { position: absolute; inset: 0; }
.cctEffortSweep {
  background: linear-gradient(108deg,
    transparent 16%,
    rgba(255,255,255,0.48) 48%,
    rgba(196,226,255,0.26) 58%,
    rgba(233,213,255,0.22) 66%,
    transparent 86%);
  opacity: 0;
}
.cctEffortSpark { position: absolute; inset-inline: 0; height: 3px; opacity: 0; }
.cctEffortSpark::after {
  content: ""; position: absolute; left: 100%; top: 0; width: 3px; height: 3px;
  transform: translateX(-50%) scale(var(--effort-brightness));
  border-radius: 50%; corner-shape: round;
  background: #fff;
  box-shadow: 0 0 6px color-mix(in srgb, #f5e8ff 76%, var(--effort-highlight));
  opacity: var(--effort-brightness);
}
.cctEffortSpark[data-plane="far"]::after {
  width: 2px; height: 2px;
  box-shadow: 0 0 4px rgba(186,230,253,0.85);
}
/* ---- Optical Detent Jewels ---- */
.cctEffortStop {
  position: absolute; top: 50%; width: 4px; height: 4px;
  transform: translate(-50%, -50%); border-radius: 50%; corner-shape: round;
  background: color-mix(in srgb, var(--effort-ink) 32%, transparent);
  box-shadow: 0 0.5px 0 rgba(255,255,255,0.22);
  transition: background 180ms ease, box-shadow 180ms ease, transform 180ms cubic-bezier(0.22, 1, 0.36, 1);
}
.cctEffortStop[data-filled="true"] {
  background: rgba(255,255,255,0.86);
  box-shadow: 0 0 5px rgba(255,255,255,0.58);
}
.cctEffort[data-dragging="true"] .cctEffortStop[data-target="true"] {
  transform: translate(-50%, -50%) scale(1.45);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--effort-tone) 36%, transparent);
}
.cctEffort[data-max="true"] .cctEffortStop { visibility: hidden; }
/* The bubble occupies the header's space only during a gesture. Translate by
   a fraction of its own width to keep even a long label inside both ends. */
.cctEffortBubble {
  position: absolute;
  display: flex; align-items: center; gap: 7px;
  box-sizing: border-box; max-width: 100%;
  width: max-content;
  left: calc(var(--effort-position) * 100%);
  bottom: calc(100% + 1px);
  padding: 2px 9px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  line-height: 16px;
  white-space: nowrap;
  color: var(--effort-ink);
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-1, Canvas) 88%, var(--effort-tone));
  -webkit-backdrop-filter: blur(14px) saturate(180%);
  backdrop-filter: blur(14px) saturate(180%);
  border: 1px solid color-mix(in srgb, var(--effort-tone) 32%, transparent);
  box-shadow:
    inset 0 1px 0 rgba(255,255,255,0.45),
    0 3px 8px rgba(12,24,48,0.12);
  transform: translateX(calc(var(--effort-position) * -100%));
  pointer-events: none;
}
.cctEffortOrdinal {
  flex: none; font-size: 10px; font-variant-numeric: tabular-nums;
  color: color-mix(in srgb, var(--effort-ink) 82%, var(--effort-tone));
  border-left: 1px solid color-mix(in srgb, currentColor 22%, transparent);
  padding-left: 7px;
}
/* ---- Glass lens. The optical layer is clipped, never the focus ring. ---- */
.cctEffortThumb {
  position: absolute; top: 50%; left: var(--effort-offset);
  width: ${2 * EFFORT_THUMB_RADIUS}px; height: ${2 * EFFORT_THUMB_RADIUS}px; box-sizing: border-box;
  transform: translate(-50%, -50%) scale(1);
  border-radius: 999px; corner-shape: round; overflow: hidden;
  /* Translucent crystal dome with curved top specular & luminous rim */
  background:
    radial-gradient(ellipse 62% 38% at 34% 16%, #fff, rgba(255,255,255,0.18) 72%, transparent),
    radial-gradient(ellipse at 55% 55%, rgba(255,255,255,0.44) 12%, rgba(243,248,255,0.88) 66%, rgba(209,218,255,0.9));
  -webkit-backdrop-filter: blur(5px) saturate(185%) brightness(1.06);
  backdrop-filter: blur(5px) saturate(185%) brightness(1.06);
  box-shadow:
    inset 0 1.5px 1px rgba(255,255,255,0.98),
    inset 1px 0 1px rgba(186,230,253,0.65),
    inset -1px 0 1px rgba(245,208,254,0.58),
    inset 0 -1.5px 2px rgba(15,23,42,0.16),
    0 3px 9px rgba(0,0,0,0.24),
    0 0 0 0.75px rgba(15,23,42,0.10);
  transition:
    left 240ms cubic-bezier(0.22, 1, 0.36, 1),
    transform 290ms cubic-bezier(0.2, 1.65, 0.32, 1),
    box-shadow 220ms ease;
}
.cctEffortThumb::before {
  content: ""; position: absolute; inset: 1px; border-radius: inherit;
  background:
    radial-gradient(ellipse 32% 11% at calc(34% + var(--effort-glide) * 18%) 11%, #fff, transparent),
    radial-gradient(ellipse 45% 14% at calc(66% - var(--effort-glide) * 16%) 92%, #fff, transparent);
}
/* Luminous energy core jewel inside the glass droplet. */
.cctEffortThumb::after {
  content: "";
  position: absolute;
  inset: 50%;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  transform: translate(-50%, -50%) scale(0.75);
  background: color-mix(in srgb, var(--effort-ink) 28%, transparent);
  opacity: 0.42;
  transition: background 180ms ease, transform 200ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease, box-shadow 200ms ease;
}
.cctEffort[data-colored="true"] .cctEffortThumb::after {
  background: var(--effort-tone);
  opacity: 0.96;
  transform: translate(-50%, -50%) scale(1);
  box-shadow: 0 0 8px color-mix(in srgb, var(--effort-tone) 75%, transparent);
}
.cctEffort:where([data-locked="false"][data-dragging="false"]) .cctEffortRail:hover .cctEffortThumb {
  transform: translate(-50%, -50%) scale(1.07);
}
/* Speed changes the lens shape and direction shifts the highlights. The
   horizontal centre and hit area stay fixed relative to the pointer. */
.cctEffort[data-dragging="true"] .cctEffortRail .cctEffortThumb {
  background:
    radial-gradient(ellipse 85% 40% at calc(42% + var(--effort-glide) * 18%) 12%, #fffe, transparent 84%),
    radial-gradient(ellipse closest-side, transparent 48%, #ffffff40 84%, #ffffffb0),
    linear-gradient(145deg, #d6edff36, #ffffff12 48%, #e8d5ff35);
  -webkit-backdrop-filter: blur(2px) saturate(145%) brightness(1.07);
  backdrop-filter: blur(2px) saturate(145%) brightness(1.07);
  transition:
    transform 120ms cubic-bezier(0.22, 1, 0.36, 1),
    box-shadow 150ms ease;
  transform: translate(-50%, -50%) scale(calc(1.36 + var(--effort-stretch) * 0.36), calc(1.04 - var(--effort-stretch) * 0.14));
  box-shadow:
    inset 0 1.5px 1px rgba(255,255,255,0.96),
    inset 1.5px 0 1.5px rgba(186,230,253,0.78),
    inset -1.5px 0 1.5px rgba(245,208,254,0.74),
    inset 0 -1.5px 2px rgba(0,0,0,0.16),
    0 4px 9px rgba(0,0,0,0.24),
    0 0 0 1px color-mix(in srgb, var(--effort-tone) 46%, transparent);
}
.cctEffort[data-dragging="true"] .cctEffortThumb::after {
  /* Magnify the nearest stop as it passes under the transparent lens. The
     visual's inline container supplies the live travel width, even on zoom. */
  left: calc(50% + (100cqw - ${2 * EFFORT_TRACK_INSET}px) * var(--effort-delta));
  width: 5px; height: 6px;
  opacity: 1;
  background: #fff;
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--effort-tone) 65%, transparent), 0 0 6px #fff;
  transform: translate(-50%, -50%);
  transition: none;
}
.cctEffort[data-max="true"] .cctEffortThumb {
  box-shadow:
    inset 0 1.5px 1px rgba(255,255,255,0.98),
    inset 1px 0 1px rgba(186,230,253,0.78),
    inset -1px 0 1px rgba(245,208,254,0.78),
    0 0 0 1px color-mix(in srgb, var(--effort-nebula) 52%, transparent),
    0 0 16px color-mix(in srgb, var(--effort-nebula) 72%, transparent),
    0 3px 8px rgba(0,0,0,0.24);
}
.cctEffort[data-max="true"] .cctEffortThumb::after {
  background: var(--effort-nebula);
  box-shadow: 0 0 10px var(--effort-nebula);
}
.cctEffortRange {
  position: absolute; inset: 0; width: 100%; height: 100%; box-sizing: border-box;
  margin: 0; padding: 0; border: 0; appearance: none; background: transparent; outline: none;
  cursor: grab; touch-action: none;
}
.cctEffortRange::-webkit-slider-thumb { appearance: none; width: 28px; height: 28px; }
.cctEffortRange::-moz-range-thumb { width: 28px; height: 28px; border: 0; background: transparent; }
.cctEffort[data-dragging="true"] .cctEffortRange { cursor: grabbing; }
.cctEffortRange[aria-disabled="true"], .cctEffortHeader:disabled { cursor: default; }
@media (prefers-reduced-motion: reduce) {
  .cctEffort, .cctEffort::before, .cctEffort *, .cctEffort *::after { transition: none !important; }
  .cctEffort .cctEffortThumb {
    transform: translate(-50%, -50%) !important;
    --effort-glide: 0;
  }
}
@media (prefers-reduced-motion: no-preference) {
  /* The flagship top level is a resting control, not a video: keep its aura
     visible but freeze the 27 continuous animations until the user actually
     hovers, focuses or drags it. This removes idle compositor/raster work
     without changing the animated appearance during interaction. */
  .cctEffort[data-max="true"]::after { animation: cctEffortPrismSpin 5400ms linear infinite; animation-play-state: paused; }
  .cctEffort[data-max="true"] .cctEffortValueDot { animation: cctEffortPulseDot 1800ms ease-in-out infinite; animation-play-state: paused; }
  .cctEffortSweep { animation: cctEffortNebula 2100ms cubic-bezier(0.4, 0, 0.2, 1) infinite; opacity: 1; animation-play-state: paused; }
  .cctEffortSpark { animation: cctEffortStarDrift linear infinite; animation-play-state: paused; }
  .cctEffort[data-max="true"]:is(:hover, :focus-within, [data-dragging="true"])::after,
  .cctEffort[data-max="true"]:is(:hover, :focus-within, [data-dragging="true"]) .cctEffortValueDot,
  .cctEffort[data-max="true"]:is(:hover, :focus-within, [data-dragging="true"]) .cctEffortSweep,
  .cctEffort[data-max="true"]:is(:hover, :focus-within, [data-dragging="true"]) .cctEffortSpark {
    animation-play-state: running;
  }
  @keyframes cctEffortPrismSpin {
    from { --effort-angle: 0deg; }
    to { --effort-angle: 360deg; }
  }
  @keyframes cctEffortPulseDot {
    0%, 100% { transform: scale(1); opacity: 1; }
    50% { transform: scale(1.38); opacity: 0.72; }
  }
  @keyframes cctEffortNebula {
    from { transform: translateX(100%); }
    to { transform: translateX(-100%); }
  }
  @keyframes cctEffortStarDrift {
    0% { transform: translate3d(0,0,0); opacity: 0; }
    6%, 94% { opacity: 1; }
    100% { transform: translate3d(-100%,0,0); opacity: 0; }
  }
}
@media (prefers-reduced-transparency: reduce), (forced-colors: active) {
  .cctEffort, .cctEffortBubble, .cctEffortThumb {
    -webkit-backdrop-filter: none !important;
    backdrop-filter: none !important;
  }
  .cctEffort, .cctEffortBubble { background: var(--dsw-alias-bg-layer-1, Canvas) !important; }
  .cctEffortThumb { background: #ffffff !important; }
  .cctEffortThumb::before, .cctEffort::before { display: none; }
}
@media (forced-colors: active) {
  .cctEffort * { animation: none !important; }
  .cctEffortTrack, .cctEffortStop { forced-color-adjust: none; background: GrayText !important; }
  .cctEffortFill, .cctEffortThumb, .cctEffortStop[data-filled="true"] {
    forced-color-adjust: none; background: Highlight !important;
  }
  .cctEffortThumb { outline: 2px solid CanvasText; }
  .cctEffortThumb::after, .cctEffortFill::before, .cctEffort::before, .cctEffort::after { display: none; }
  .cctEffortStars, .cctEffortSweep { display: none; }
}
`;

// Distribute a two-plane parallax starfield (near bright sparks + far micro stars).
const EFFORT_STARS = Array.from({ length: 24 }, (_, index) => {
  const step = index + 1;
  const plane = index % 3 === 0 ? 'far' : 'near';
  const phase = (step * 0.6180339887498949) % 1;
  const height = 14 + ((step * 13) % 23) / 22 * 64;
  const baseDur = plane === 'far' ? 2.2 : 1.45;
  const duration = baseDur * (0.9 + ((step * 17) % 23) / 22 * 0.2);
  const brightness = plane === 'far'
    ? 0.38 + ((step * 5) % 17) / 48
    : 0.55 + ((step * 7) % 23) / 44;
  return {
    plane,
    style: {
      top: `${height}%`, animationDuration: `${duration}s`,
      animationDelay: `${-phase * duration}s`, '--effort-brightness': brightness,
    },
  };
});

export function reasoningView(state, t) {
  const { current } = state;
  if (current == null || state.routable === false) return null;
  const model = state.groups.find(group => group.id === current.provider)
    ?.models.find(entry => entry.id === current.model);
  const reasoning = model?.reasoning;
  if (!reasoning?.efforts.length) return null;
  // DSH 0.3.0-rc.1+ hides "off" for DeepSeek's own routes unless the adapter
  // made it that model's default: disabling thinking on those routes gives poor
  // results. Match the native model menu so this slider never offers a level
  // the host intentionally removed. Other providers and custom levels pass
  // through unchanged.
  const hideOff = current.provider === 'deepseek-account' || current.provider === 'deepseek-official';
  const offered = hideOff
    ? reasoning.efforts.filter(effort => effort.id !== 'off' || effort.id === reasoning.defaultEffort)
    : reasoning.efforts;
  // DSH's adapter contract orders the explicit levels from least to greatest.
  const lastLevel = offered.length - 1;
  const choices = offered.map((effort, level) => ({
    id: effort.id, label: effort.name, depth: lastLevel === 0 ? 1 : level / lastLevel,
  }));
  if (reasoning.defaultEffort === undefined) {
    choices.unshift({ id: undefined, label: t('reasoning.default'), depth: 0 });
  }
  if (choices.length < 2) return null;
  const key = JSON.stringify([current.provider, current.model, choices.map(choice => choice.id)]);
  const selected = choices.findIndex(choice => choice.id === (current.reasoningEffort ?? reasoning.defaultEffort));
  const pending = state.pending;
  const pendingIndex = pending?.provider === current.provider && pending.model === current.model
    ? choices.findIndex(choice => choice.id === (pending.reasoningEffort ?? reasoning.defaultEffort)) : -1;
  return { current, choices, key, selected, pendingIndex };
}

export function reasoningAppearance({ choices, selected, pendingIndex }, preview, locked) {
  const last = choices.length - 1;
  const visibleIndex = pendingIndex >= 0 ? pendingIndex : selected;
  const position = preview ?? Math.max(0, visibleIndex) / last;
  const index = Math.round(position * last);
  const hasPosition = preview !== null || visibleIndex >= 0;
  const depth = hasPosition ? choices[index].depth : 0;
  const animate = !locked && preview === null && pendingIndex < 0 && selected === last;
  return { position, index, hasPosition, depth, animate };
}

/** A grab inside the thumb preserves the contact point. A track click seeks
 *  directly. Cap the grab zone below half a step on densely spaced models. */
export function effortGrip(rect, clientX, selected, max) {
  const left = rect.left + EFFORT_RAIL_INSET;
  const width = Math.max(1, rect.width - 2 * EFFORT_RAIL_INSET);
  const offset = clientX - (left + width * selected / max);
  const grabbed = selected >= 0 && Math.abs(offset) <= Math.min(EFFORT_THUMB_RADIUS, width * 0.49 / max);
  const origin = left + (grabbed ? offset : 0);
  return x => Math.min(1, Math.max(0, (x - origin) / width));
}

/** Signed velocity in CSS pixels per millisecond, compressed at flick speeds.
 *  Keep the coordinates unfiltered so motion styling never steers the value. */
export function effortGlide(dx, elapsed) {
  if (!Number.isFinite(elapsed) || elapsed <= 0 || elapsed > 100 || !Number.isFinite(dx)) return 0;
  return Math.tanh(dx / Math.max(4, elapsed) / 1.2);
}

/**
 * Latest-wins batching for high-frequency pointer samples.
 *
 * A 1000 Hz mouse can deliver many pointermove events between two displayed
 * frames, but only the newest position can be seen. Keep one scheduled frame,
 * remember the latest value, and hand that single value to its sink. If the
 * environment has no scheduler, apply immediately (same result, no batching).
 *
 * @param schedule - rAF-like `(callback) => id`, or null.
 * @param cancel - cancelAnimationFrame-like `(id) => void`, or null.
 * @returns `{ push(value, sink), cancel() }`.
 */
export function createLatestFrameBatcher(schedule, cancel) {
  let frame = null;
  let latest;
  let sink = null;

  const run = () => {
    frame = null;
    if (sink === null) return;
    const value = latest;
    const apply = sink;
    latest = undefined;
    sink = null;
    apply(value);
  };

  return {
    push(value, apply) {
      latest = value;
      sink = apply;
      if (frame !== null) return;
      if (typeof schedule !== 'function') { run(); return; }
      frame = schedule(run);
    },
    cancel() {
      if (frame !== null && typeof cancel === 'function') cancel(frame);
      frame = null;
      latest = undefined;
      sink = null;
    },
  };
}

const NATIVE_EFFORT_ATTR = 'data-cct-native-effort-hidden';

/**
 * Hide the host's duplicate native Effort row while the flagship inline
 * slider is mounted. 0.4.0-rc.2's ModelSelect renders a material div then two menuitem buttons
 * (Model, Effort) before plugin options. We mark only the second direct host
 * button: disabling it excludes it from the host's arrow-key row query, and
 * the plugin stylesheet hides it. Everything is restored on unmount so turning
 * the plugin slider off brings the native control back untouched.
 *
 * @param root - the mounted `.cctEffort` element (or null in minimal tests).
 * @returns cleanup that restores the host button's original state.
 */
export function hideDuplicateNativeEffort(root) {
  const menu = root?.closest?.('[data-model-menu][role="menu"]');
  if (!menu) return () => {};
  const nativeRows = Array.from(menu.children ?? []).filter(element => (
    element.tagName === 'BUTTON' && element.getAttribute?.('role') === 'menuitem'
  ));
  if (nativeRows.length < 2) return () => {};
  const effortRow = nativeRows[1];
  const wasDisabled = effortRow.hasAttribute?.('disabled') === true || effortRow.disabled === true;
  effortRow.setAttribute(NATIVE_EFFORT_ATTR, 'true');
  effortRow.disabled = true;
  return () => {
    effortRow.removeAttribute(NATIVE_EFFORT_ATTR);
    effortRow.disabled = wasDisabled;
    if (!wasDisabled) effortRow.removeAttribute('disabled');
  };
}

function ReasoningControl({ directory, locked, reportFailure, t }) {
  const { store } = directory;
  const state = React.useSyncExternalStore(
    listener => store.subscribe(listener),
    () => store.getSnapshot(),
  );
  const view = reasoningView(state, t);
  if (view === null) return null;
  return h(ReasoningRange, { key: view.key, view, directory, locked: locked || state.pending != null, reportFailure, t });
}

function ReasoningRange({ view, directory, locked, reportFailure, t }) {
  const [preview, setPreview] = useState(null);
  const gesture = React.useRef(null);
  const range = React.useRef(null);
  const rootRef = React.useRef(null);
  const saving = React.useRef(false);
  const previewFrame = React.useRef(null);
  if (previewFrame.current === null) {
    previewFrame.current = createLatestFrameBatcher(
      typeof requestAnimationFrame === 'function' ? callback => requestAnimationFrame(callback) : null,
      typeof cancelAnimationFrame === 'function' ? id => cancelAnimationFrame(id) : null,
    );
  }
  React.useEffect(() => () => endGesture(), []);
  React.useEffect(() => hideDuplicateNativeEffort(rootRef.current), []);
  const { choices, selected } = view;
  const max = choices.length - 1;
  React.useEffect(() => {
    if (gesture.current && (locked || selected !== gesture.current.selected)) cancelGesture();
  }, [locked, selected]);
  const { position, index, hasPosition, depth, animate } = reasoningAppearance(view, preview?.position ?? null, locked);
  const label = hasPosition ? choices[index].label : view.current.reasoningEffort;
  const effortId = choices[index].id;
  const colored = hasPosition && effortId !== undefined && !/^(?:off|none)$/i.test(effortId);

  async function commit(nextIndex, startedAt = selected) {
    const latest = directory.store.getSnapshot();
    const currentView = reasoningView(latest, t);
    if (locked || saving.current || latest.pending != null || currentView?.key !== view.key
      || currentView.selected !== startedAt || nextIndex === currentView.selected) return;
    const effort = currentView.choices[nextIndex];
    if (effort === undefined) return;
    const { provider, model } = currentView.current;
    saving.current = true;
    try {
      const result = await directory.select({
        provider, model, ...(effort.id === undefined ? {} : { reasoningEffort: effort.id }),
      });
      if (!result?.ok) reportFailure(t('reasoning.error'));
    } catch {
      reportFailure(t('reasoning.error'));
    } finally {
      saving.current = false;
    }
  }

  function endGesture() {
    const active = gesture.current;
    gesture.current = null;
    previewFrame.current?.cancel();
    if (active?.settle != null) clearTimeout(active.settle);
    if (active?.target.hasPointerCapture?.(active.pointerId)) {
      active.target.releasePointerCapture(active.pointerId);
    }
  }

  function cancelGesture() {
    endGesture();
    setPreview(null);
  }

  return h('div', {
    ref: rootRef,
    className: 'cctEffort', 'data-dragging': preview !== null, 'data-max': animate,
    'data-colored': colored, 'data-locked': locked,
    style: {
      '--effort-depth': `${depth * 100}%`, '--effort-pos': position,
      '--effort-glide': preview?.glide ?? 0, '--effort-stretch': Math.abs(preview?.glide ?? 0),
      '--effort-delta': index / max - position,
    },
  },
    h('button', {
      type: 'button', role: 'menuitem', className: 'cctEffortHeader', disabled: locked,
      onClick: () => range.current?.focus(),
      onKeyDown: event => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          event.stopPropagation();
          range.current?.focus();
        }
      },
    },
    h('span', { className: 'cctEffortTitleGroup' },
      h('svg', {
        className: 'cctEffortGlyph', viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true',
      }, h('path', {
        d: 'M8 1.5L9.55 6.45L14.5 8L9.55 9.55L8 14.5L6.45 9.55L1.5 8L6.45 6.45L8 1.5Z',
        fill: 'currentColor',
      })),
      h('span', null, t('reasoning.label'))),
    h('span', { className: 'cctEffortValue', title: label },
      h('span', { className: 'cctEffortValueDot', 'aria-hidden': 'true' }),
      h('span', { className: 'cctEffortValueText' }, label))),
    h('div', { className: 'cctEffortRail', dir: 'ltr' },
      h('div', {
        className: 'cctEffortVisual', 'aria-hidden': true,
        style: { '--effort-position': position },
      },
      h('div', { className: 'cctEffortTrack' },
        h('div', { className: 'cctEffortFill' },
          animate && h('span', { className: 'cctEffortSweep' }),
          animate && h('div', { className: 'cctEffortStars' }, EFFORT_STARS.map((item, star) => h('span', {
            key: star, className: 'cctEffortSpark', 'data-plane': item.plane, style: item.style,
          }))))),
      choices.map((choice, step) => {
        const stop = step / max;
        return h('span', {
          key: choice.id === undefined ? 'provider-default' : `effort:${choice.id}`, className: 'cctEffortStop',
          'data-filled': colored && stop <= position,
          'data-target': index === step,
          style: { left: `calc(${stop * 100}% + ${(1 - 2 * stop) * EFFORT_TRACK_INSET}px)` },
        });
      }),
      preview !== null && h('span', { className: 'cctEffortBubble' },
        h('span', { className: 'cctEffortValueText', dir: 'auto' }, label),
        h('span', { className: 'cctEffortOrdinal' }, `${index + 1} / ${choices.length}`)),
      hasPosition && h('span', { className: 'cctEffortThumb' })),
      h('input', {
        ref: range, className: 'cctEffortRange', type: 'range', min: 0, max, step: 1, value: index,
        'aria-label': t('reasoning.label'), 'aria-valuetext': label, 'aria-disabled': locked,
        onKeyDown: event => {
          if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'].includes(event.key)) {
            event.stopPropagation();
            if (locked || gesture.current !== null) event.preventDefault();
          } else if (event.key === 'Escape' && gesture.current !== null) {
            event.stopPropagation();
            event.preventDefault();
            cancelGesture();
          }
        },
        onBlur: () => { if (gesture.current) cancelGesture(); },
        onChange: event => { if (gesture.current === null) void commit(event.currentTarget.valueAsNumber); },
        onPointerDown: event => {
          if (!event.isPrimary || event.button !== 0) return;
          event.preventDefault();
          if (locked || saving.current || gesture.current !== null) return;
          const target = event.currentTarget;
          target.focus({ preventScroll: true });
          target.setPointerCapture(event.pointerId);
          // Measure once per gesture: layout does not change while the pointer
          // is captured, and every move can reuse the same track rectangle.
          const positionAt = effortGrip(target.getBoundingClientRect(), event.clientX, selected, max);
          gesture.current = {
            pointerId: event.pointerId, selected, target, positionAt,
            x: event.clientX, time: event.timeStamp, settle: null,
          };
          setPreview({ position: positionAt(event.clientX), glide: 0 });
        },
        onPointerMove: event => {
          const active = gesture.current;
          if (active?.pointerId !== event.pointerId) return;
          // Coalesce the flood of high-polling-rate move events into at most
          // one React render per animation frame; the final sample wins.
          previewFrame.current?.push({ x: event.clientX, time: event.timeStamp }, ({ x, time }) => {
            if (gesture.current !== active) return;
            const position = active.positionAt(x);
            const glide = effortGlide(x - active.x, time - active.time);
            active.x = x;
            active.time = time;
            setPreview({ position, glide });
            // Relax on a stationary hold. No polling or idle animation loop.
            if (active.settle != null) clearTimeout(active.settle);
            active.settle = glide === 0 ? null : setTimeout(() => {
              if (gesture.current === active) setPreview({ position, glide: 0 });
            }, 80);
          });
        },
        onPointerUp: event => {
          const active = gesture.current;
          if (active?.pointerId !== event.pointerId) return;
          const startedAt = active.selected;
          const nextIndex = Math.round(active.positionAt(event.clientX) * max);
          cancelGesture();
          void commit(nextIndex, startedAt);
        },
        onPointerCancel: event => {
          if (gesture.current?.pointerId === event.pointerId) cancelGesture();
        },
        onLostPointerCapture: event => {
          if (gesture.current?.pointerId === event.pointerId) cancelGesture();
        },
      })),
  );
}

function registerReasoningSlider(ctx, t, controller) {
  const getEnabled = () => controller.get().reasoningSlider;
  ctx.inject(['modelDirectories'], scope => {
    // Keep the flagship slider inline in the root menu (directly draggable, no
    // fold-out pane). The mounted slider suppresses the duplicate native
    // Effort row; disabling this option restores that native row immediately.
    scope.slots.inject('conversation.input.model.options', () => (
      scope.slots.register({
        name: 'conversation.input.model.options',
        id: 'custom-theme-reasoning',
        inject: sessionId => ({ sessionId }),
      }, function ReasoningInlineSlot({ sessionId, locked, reportFailure }) {
        const enabled = React.useSyncExternalStore(controller.subscribe, getEnabled);
        if (!enabled || sessionId === undefined) return null;
        return h(ReasoningControl, {
          key: sessionId, locked: locked === true, reportFailure, t,
          directory: scope.modelDirectories.directoryFor(sessionId),
        });
      })
    ));
  });
}
