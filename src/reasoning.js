// Optical Liquid-Glass & Nebula Reasoning Effort Slider.
// Track concept & starfield heritage adapted from Bai-2008/dsh-better-panel (MIT);
// optical liquid-glass lens droplet, Fresnel prism rim, dynamic under-glow, and
// iOS-style refractive drag morph crafted for dsh-custom-theme.
// See LICENSE for upstream copyright notices.
const EFFORT_TRACK_INSET = 11;
export const REASONING_CSS = `
@property --effort-angle {
  syntax: '<angle>';
  inherits: false;
  initial-value: 0deg;
}
/* Root model-menu entry: a regular role=menuitem row owned by the host menu.
   rc.4 reaches only button[role=menuitem|menuitemradio|switch] with arrow keys
   and Tab; the rich slider lives in the matching model-menu detail pane. */
.cctEffortOption {
  box-sizing: border-box;
  display: flex; align-items: center; gap: 6px;
  width: 100%; min-width: 100%; height: 34px; padding: 0 8px;
  border: 0; border-radius: var(--dsw-radius-md, 8px);
  background: transparent; color: var(--dsw-alias-label-primary, CanvasText);
  font: inherit; font-size: 13px; font-weight: 400; line-height: 20px;
  text-align: start; cursor: pointer; outline: none;
}
.cctEffortOption:disabled { opacity: 0.5; cursor: default; }
.cctEffortOption:focus-visible { background: var(--dsw-alias-interactive-bg-hover, transparent); }
@media (hover: hover) {
  .cctEffortOption:not(:disabled):hover { background: var(--dsw-alias-interactive-bg-hover, transparent); }
}
.cctEffortOptionGlyph {
  flex: 0 0 auto; width: 14px; height: 14px; display: block;
  color: var(--dsw-alias-label-secondary, currentColor);
}
.cctEffortOptionLabel { flex: 0 0 auto; white-space: nowrap; }
.cctEffortOptionValue {
  flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis;
  white-space: nowrap; text-align: right; color: var(--dsw-alias-label-tertiary, currentColor);
}
.cctEffortOptionChevron {
  flex: 0 0 auto; width: 12px; height: 12px; display: block;
  color: var(--dsw-alias-label-tertiary, currentColor);
}
.cctEffort {
  --effort-cyan: #38bdf8;
  --effort-blue: #4d93f8;
  --effort-indigo: #6d5dfc;
  --effort-violet: #9333ea;
  --effort-orchid: #d946ef;
  --effort-highlight: var(--dsw-alias-brand-primary, #a881ff);
  --effort-nebula: color-mix(in srgb, #ad49ea 74%, var(--effort-highlight));
  --effort-ink: var(--dsw-alias-label-primary, CanvasText);
  --effort-text-blue: #1d58b8;
  --effort-text-violet: #6d28d9;
  --effort-tone: color-mix(in srgb, var(--effort-blue), var(--effort-violet) var(--effort-depth, 0%));
  position: relative;
  isolation: isolate;
  overflow: visible;
  margin: 0;
  padding: 10px 12px 5px;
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
    radial-gradient(ellipse 130px 52px at calc(12px + (100% - 24px) * var(--effort-pos, 0)) 78%,
      color-mix(in srgb, var(--effort-tone) 26%, transparent) 0%,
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
  width: 100%; padding: 0 1px 2px; border: 0; background: transparent;
  text-align: start; color: inherit; font: inherit; font-size: 13px; font-weight: 500;
  letter-spacing: -0.01em;
  cursor: default;
}
.cctEffortTitleGroup {
  display: inline-flex; align-items: center; gap: 6px; min-width: 0;
}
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
  background: linear-gradient(105deg, #3b82f6, #7c3aed 54%, var(--effort-nebula));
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
.cctEffortVisual {
  --effort-offset: calc(${EFFORT_TRACK_INSET}px + (100% - ${2 * EFFORT_TRACK_INSET}px) * var(--effort-position));
  position: absolute; inset: 0 4px;
  pointer-events: none;
}
.cctEffortTrack {
  position: absolute; inset: 50% 0 auto; height: 22px;
  overflow: hidden; transform: translateY(-50%);
  border-radius: 999px; corner-shape: round;
  background:
    linear-gradient(180deg, rgba(0,0,0,0.10), rgba(0,0,0,0.03) 55%, rgba(255,255,255,0.08)),
    color-mix(in srgb, var(--effort-ink) 10%, transparent);
  box-shadow:
    inset 0 1.5px 3px rgba(0,0,0,0.18),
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
  background: linear-gradient(90deg, var(--effort-cyan) 0%, var(--effort-blue) 42%, var(--effort-tone) 100%);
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
  height: 44%;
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
.cctEffort[data-max="true"] .cctEffortStop { visibility: hidden; }
/* ---- Floating Liquid-Glass Lens Bubble (visible only while dragging) ---- */
.cctEffortBubble {
  position: absolute;
  left: var(--effort-offset);
  bottom: calc(100% - 2px);
  padding: 3px 10px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  line-height: 16px;
  white-space: nowrap;
  color: var(--effort-ink);
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-1, #1b1d26) 80%, transparent);
  -webkit-backdrop-filter: blur(14px) saturate(180%);
  backdrop-filter: blur(14px) saturate(180%);
  border: 0.5px solid rgba(255,255,255,0.34);
  box-shadow:
    inset 0 1px 0 rgba(255,255,255,0.45),
    0 6px 18px rgba(0,0,0,0.28);
  opacity: 0;
  transform: translate(-50%, 6px) scale(0.88);
  transition: opacity 150ms ease, transform 180ms cubic-bezier(0.22, 1, 0.36, 1);
  pointer-events: none;
}
.cctEffort[data-dragging="true"] .cctEffortBubble {
  opacity: 1;
  transform: translate(-50%, 0) scale(1);
}
/* ---- Apple iOS 26-Inspired Liquid-Glass Optical Lens Droplet Thumb ---- */
.cctEffortThumb {
  position: absolute; top: 50%; left: var(--effort-offset);
  width: 28px; height: 28px; box-sizing: border-box;
  transform: translate(-50%, -50%) scale(1);
  border-radius: 999px; corner-shape: round;
  /* Translucent crystal dome with curved top specular & luminous rim */
  background:
    radial-gradient(ellipse 68% 46% at 38% 24%, rgba(255,255,255,0.96) 0%, rgba(255,255,255,0.32) 60%, transparent 100%),
    radial-gradient(circle at 50% 65%, rgba(255,255,255,0.68) 0%, rgba(235,241,252,0.82) 100%);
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
    width 200ms cubic-bezier(0.22, 1, 0.36, 1),
    height 200ms cubic-bezier(0.22, 1, 0.36, 1),
    transform 180ms cubic-bezier(0.22, 1, 0.36, 1),
    background 200ms ease,
    box-shadow 220ms ease;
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
.cctEffortRail:hover .cctEffortThumb {
  transform: translate(-50%, -50%) scale(1.07);
}
/* Active drag: morphs into a crystal-clear refractive liquid-glass capsule! */
.cctEffort[data-dragging="true"] .cctEffortThumb {
  width: 34px;
  height: 24px;
  background:
    radial-gradient(ellipse 75% 44% at 45% 22%, rgba(255,255,255,0.88) 0%, rgba(255,255,255,0.18) 65%, transparent 100%),
    linear-gradient(180deg, rgba(255,255,255,0.34), rgba(255,255,255,0.14));
  -webkit-backdrop-filter: blur(3px) saturate(210%) brightness(1.12) contrast(1.08);
  backdrop-filter: blur(3px) saturate(210%) brightness(1.12) contrast(1.08);
  transition:
    width 160ms cubic-bezier(0.22, 1, 0.36, 1),
    height 160ms cubic-bezier(0.22, 1, 0.36, 1),
    transform 150ms cubic-bezier(0.22, 1, 0.36, 1),
    background 150ms ease,
    box-shadow 150ms ease;
  transform: translate(-50%, -50%) scale(1.06);
  box-shadow:
    inset 0 1.5px 1px rgba(255,255,255,0.96),
    inset 1.5px 0 1.5px rgba(186,230,253,0.78),
    inset -1.5px 0 1.5px rgba(245,208,254,0.74),
    inset 0 -1.5px 2px rgba(0,0,0,0.16),
    0 5px 16px rgba(0,0,0,0.28),
    0 0 0 2.5px color-mix(in srgb, var(--effort-tone) 34%, transparent);
}
.cctEffort[data-dragging="true"] .cctEffortThumb::after {
  opacity: 0.28;
  transform: translate(-50%, -50%) scale(0.65);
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
  margin: 0; appearance: none; background: transparent; outline: none;
  cursor: grab; touch-action: none;
}
.cctEffortRange::-webkit-slider-thumb { appearance: none; width: 28px; height: 28px; }
.cctEffortRange::-moz-range-thumb { width: 28px; height: 28px; border: 0; background: transparent; }
.cctEffort[data-dragging="true"] .cctEffortRange { cursor: grabbing; }
.cctEffortRange[aria-disabled="true"] { cursor: default; }
@media (prefers-reduced-motion: reduce) {
  .cctEffort, .cctEffort::before, .cctEffortFill, .cctEffortThumb,
  .cctEffortThumb::after, .cctEffortValue, .cctEffortValueDot,
  .cctEffortStop, .cctEffortGlyph, .cctEffortBubble {
    transition: none;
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
@media (prefers-reduced-transparency: reduce) {
  .cctEffort, .cctEffortBubble, .cctEffortThumb {
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
  .cctEffort { background: var(--dsw-alias-bg-layer-1, #1e2028); }
  .cctEffortThumb { background: #ffffff; }
}
@media (forced-colors: active) {
  .cctEffortTrack, .cctEffortStop { forced-color-adjust: none; background: GrayText; }
  .cctEffortFill, .cctEffortThumb, .cctEffortStop[data-filled="true"] {
    forced-color-adjust: none; background: Highlight;
  }
  .cctEffortThumb { outline: 1px solid CanvasText; }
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

const REASONING_PANE_KEY = 'custom-theme-reasoning';

/**
 * Compact root-menu row. The host menu's arrow/Tab navigation intentionally
 * visits only button[role=menuitem|menuitemradio|switch]; the interactive
 * slider is opened in the matching detail pane instead of being embedded as a
 * non-menu input inside role=menu.
 */
function ReasoningOption({ openPane, locked, directory, t }) {
  const { store } = directory;
  const state = React.useSyncExternalStore(
    listener => store.subscribe(listener),
    () => store.getSnapshot(),
  );
  const view = reasoningView(state, t);
  if (view === null) return null;
  const { choices, selected, pendingIndex } = view;
  const visibleIndex = pendingIndex >= 0 ? pendingIndex : selected;
  const label = visibleIndex >= 0 ? choices[visibleIndex].label : view.current.reasoningEffort;
  const title = t('reasoning.label');
  return h('button', {
    type: 'button', role: 'menuitem', className: 'cctEffortOption',
    'data-model-menu-pane': REASONING_PANE_KEY,
    'aria-label': `${title}: ${label}`,
    disabled: locked === true || state.pending != null || typeof openPane !== 'function',
    onClick: () => { openPane({ key: REASONING_PANE_KEY, title }); },
  },
  h('svg', {
    className: 'cctEffortOptionGlyph', viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true',
  }, h('path', {
    d: 'M8 1.5L9.55 6.45L14.5 8L9.55 9.55L8 14.5L6.45 9.55L1.5 8L6.45 6.45L8 1.5Z',
    fill: 'currentColor',
  })),
  h('span', { className: 'cctEffortOptionLabel' }, title),
  h('span', { className: 'cctEffortOptionValue', title: label }, label),
  h('svg', {
    className: 'cctEffortOptionChevron', viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true',
  }, h('path', {
    d: 'M6 3.5L10.5 8L6 12.5', stroke: 'currentColor', 'stroke-width': '1.5',
    'stroke-linecap': 'round', 'stroke-linejoin': 'round',
  })));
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
  const saving = React.useRef(false);
  const previewFrame = React.useRef(null);
  if (previewFrame.current === null) {
    previewFrame.current = createLatestFrameBatcher(
      typeof requestAnimationFrame === 'function' ? callback => requestAnimationFrame(callback) : null,
      typeof cancelAnimationFrame === 'function' ? id => cancelAnimationFrame(id) : null,
    );
  }
  React.useEffect(() => () => previewFrame.current?.cancel(), []);
  const { choices, selected } = view;
  const max = choices.length - 1;
  const { position, index, hasPosition, depth, animate } = reasoningAppearance(view, preview, locked);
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

  function pointerPosition(clientX, rect) {
    const inset = EFFORT_TRACK_INSET + 4;
    return Math.min(1, Math.max(0, (clientX - rect.left - inset) / Math.max(1, rect.width - 2 * inset)));
  }

  function cancelGesture() {
    gesture.current = null;
    previewFrame.current?.cancel();
    setPreview(null);
  }

  return h('div', {
    className: 'cctEffort', 'data-dragging': preview !== null, 'data-max': animate,
    'data-colored': colored,
    style: { '--effort-depth': `${depth * 100}%`, '--effort-pos': position },
  },
    h('div', { className: 'cctEffortHeader' },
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
          key: choice.id ?? 'provider-default', className: 'cctEffortStop',
          'data-filled': colored && stop <= position,
          style: { left: `calc(${stop * 100}% + ${(1 - 2 * stop) * EFFORT_TRACK_INSET}px)` },
        });
      }),
      hasPosition && h('span', { className: 'cctEffortBubble' }, label),
      hasPosition && h('span', { className: 'cctEffortThumb' })),
      h('input', {
        ref: range, className: 'cctEffortRange', type: 'range', min: 0, max, step: 1, value: index,
        'aria-label': t('reasoning.label'), 'aria-valuetext': label, 'aria-disabled': locked, autoFocus: true,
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
        onChange: event => { if (gesture.current === null) void commit(event.currentTarget.valueAsNumber); },
        onPointerDown: event => {
          if (locked || saving.current || gesture.current !== null || !event.isPrimary || event.button !== 0) return;
          event.preventDefault();
          event.currentTarget.focus({ preventScroll: true });
          event.currentTarget.setPointerCapture(event.pointerId);
          // Measure once per gesture: layout does not change while the pointer
          // is captured, and every move can reuse the same track rectangle.
          const rect = event.currentTarget.getBoundingClientRect();
          gesture.current = { pointerId: event.pointerId, selected, rect };
          setPreview(pointerPosition(event.clientX, rect));
        },
        onPointerMove: event => {
          const active = gesture.current;
          if (active?.pointerId !== event.pointerId) return;
          // Coalesce the flood of high-polling-rate move events into at most
          // one React render per animation frame; the final sample wins.
          previewFrame.current?.push(event.clientX, clientX => {
            if (gesture.current === active) setPreview(pointerPosition(clientX, active.rect));
          });
        },
        onPointerUp: event => {
          const active = gesture.current;
          if (active?.pointerId !== event.pointerId) return;
          const startedAt = active.selected;
          const nextIndex = Math.round(pointerPosition(event.clientX, active.rect) * max);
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
    // rc.4 model menu: one standard menuitem in the root menu opens the rich
    // slider in the keyed detail pane. Both entries share the same session
    // ModelDirectory, so pending/failed state stays in sync with native rows.
    scope.slots.inject('conversation.input.model.options', () => (
      scope.slots.register({
        name: 'conversation.input.model.options',
        id: 'custom-theme-reasoning',
        inject: sessionId => ({ sessionId }),
      }, function ReasoningOptionSlot({ sessionId, openPane, locked }) {
        const enabled = React.useSyncExternalStore(controller.subscribe, getEnabled);
        if (!enabled || sessionId === undefined) return null;
        return h(ReasoningOption, {
          key: sessionId, openPane, locked, t, directory: scope.modelDirectories.directoryFor(sessionId),
        });
      })
    ));
    scope.slots.inject('conversation.input.model.pane', () => (
      scope.slots.register({
        name: 'conversation.input.model.pane',
        key: REASONING_PANE_KEY,
        inject: sessionId => ({ sessionId }),
      }, function ReasoningPaneSlot({ sessionId, locked, reportFailure }) {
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
