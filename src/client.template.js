/**
 * Browser half of the custom-theme plugin.
 *
 * The user pastes a theme copied from tweakcn.com (or any shadcn-style theme)
 * into the Settings page this module registers. Only CSS custom-property
 * declarations are read; the paste never reaches the DOM as a stylesheet, so no
 * selector, `@apply`, or `url()` in it can do anything. The declarations are
 * then mapped onto DSH's own `--dsw-*` tokens and handed to
 * `ctx.theme.overrideTokens()`, which keeps the base theme intact and lets this
 * layer be removed again.
 *
 * The artifact is a closure-factory bundle (`window.__ModuleLoader__.load`), the
 * only shape the client module system accepts. `react`, the theme service and
 * the locale service arrive through the injected `require`/`ctx` tables, so the
 * package ships no build step.
 */
window.__ModuleLoader__.load({
  id: 'dsh-custom-theme',
  factory: (require) => {
    const React = require('react');
    const { createElement: h, useState, useEffect, useMemo, useCallback } = React;

    const PLUGIN_ID = 'dsh-custom-theme';
    const NAMESPACE = 'custom-theme';
    const STORAGE_KEY = 'dsh-custom-theme/v1';
    const TOKEN_PREFIX = '--dsw-';
    const MOTION_ATTR = 'data-dsh-custom-theme-motion';
    const STREAM_SELECTOR = 'div[data-streaming]';
    const FADE_STEPS = [48, 65, 80, 92];
    const FADE_STEP_MS = 36;

    // ---------------------------------------------------------------------
    // Theme core (generated from src/core.js by scripts/build.mjs).
    // ---------------------------------------------------------------------
    /*__CORE__*/

    // ---------------------------------------------------------------------
    // Background + liquid-glass layer (generated from src/backdrop.js).
    // ---------------------------------------------------------------------
    /*__BACKDROP__*/

    // ---------------------------------------------------------------------
    // GPU shader wallpapers (generated from src/shader.js).
    // ---------------------------------------------------------------------
    /*__SHADER__*/

    // ---------------------------------------------------------------------
    // Custom startup / splash animation (generated from src/splash.js).
    // ---------------------------------------------------------------------
    /*__SPLASH__*/

    /*__REASONING__*/
    /*__CONVERSATIONS__*/

    // ---------------------------------------------------------------------
    // Built-in presets (copied from tweakcn, oklch export shape).
    // ---------------------------------------------------------------------
    /*__PRESETS__*/

    // ---------------------------------------------------------------------
    // Dictionaries
    // ---------------------------------------------------------------------
    /*__DICTIONARIES__*/

    // ---------------------------------------------------------------------
    // Text
    // ---------------------------------------------------------------------

    /**
     * Substitute `{name}` placeholders in one already-translated string.
     *
     * The locale service owns lookup and fallback; interpolation stays local so
     * this plugin does not depend on an undocumented second translate argument.
     *
     * @param text - the translated template.
     * @param values - replacement values.
     * @returns the filled-in string.
     */
    function format(text, values) {
      if (values === undefined) return text;
      return String(text).replace(/\{(\w+)\}/g, (whole, name) => (
        Object.prototype.hasOwnProperty.call(values, name) ? String(values[name]) : whole
      ));
    }

    // ---------------------------------------------------------------------
    // Persistence
    // ---------------------------------------------------------------------

    /** Default mapping switches; each one is a checkbox in the settings page. */
    const DEFAULT_OPTIONS = Object.freeze({
      borders: 'soft',
      radius: 'fit',
      // OFF by default. tweakcn's --font-sans stacks are Latin-only
      // ("Geist, sans-serif"), and overrideTokens writes them INLINE on <body>,
      // which beats DSH's built-in stack containing "PingFang SC" /
      // "Microsoft YaHei". Chinese then falls back to a system font and
      // font-synthesis fakes bold for the UI's many font-weight:500 elements —
      // the reported "字体又是厚" problem. Leaving DSH's own font stack alone
      // (and respecting the user's font settings) is the safe default. Users
      // who really want a theme font can still opt in explicitly.
      fonts: false,
      statusTint: false,
      extras: true,
      ramps: true,
      companion: true,
    });

    /** IndexedDB media store for large local images & videos (up to 150MB). */
    const IDB_DB_NAME = 'dsh-custom-theme-media';
    const IDB_STORE_NAME = 'blobs';
    const mediaStore = (() => {
      const hasIdb = () => typeof indexedDB !== 'undefined' && indexedDB !== null && typeof indexedDB.open === 'function';
      const openDb = () => new Promise((resolve, reject) => {
        if (!hasIdb()) { reject(new Error('indexedDB unavailable')); return; }
        const req = indexedDB.open(IDB_DB_NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(IDB_STORE_NAME)) db.createObjectStore(IDB_STORE_NAME);
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error ?? new Error('indexedDB open failed'));
      });
      return {
        available: hasIdb,
        async put(key, blob) {
          const db = await openDb();
          try {
            await new Promise((resolve, reject) => {
              const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
              tx.objectStore(IDB_STORE_NAME).put(blob, key);
              tx.oncomplete = () => resolve();
              tx.onerror = () => reject(tx.error ?? new Error('indexedDB write failed'));
            });
          } finally { db.close(); }
        },
        async get(key) {
          if (!hasIdb()) return null;
          const db = await openDb();
          try {
            return await new Promise((resolve, reject) => {
              const tx = db.transaction(IDB_STORE_NAME, 'readonly');
              const req = tx.objectStore(IDB_STORE_NAME).get(key);
              req.onsuccess = () => resolve(req.result ?? null);
              req.onerror = () => reject(req.error ?? new Error('indexedDB read failed'));
            });
          } finally { db.close(); }
        },
        async remove(key) {
          if (!hasIdb()) return;
          const db = await openDb();
          try {
            await new Promise((resolve, reject) => {
              const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
              tx.objectStore(IDB_STORE_NAME).delete(key);
              tx.oncomplete = () => resolve();
              tx.onerror = () => reject(tx.error ?? new Error('indexedDB delete failed'));
            });
          } finally { db.close(); }
        },
      };
    })();

    /** Detect other installed DSH appearance plugins that may clash on tokens or backdrop layers. */
    function detectPluginConflicts() {
      if (typeof document === 'undefined' || !document.head) return [];
      const found = new Set();
      const known = [
        ['dsh-ui-appearance', /dsh-ui-appearance/i],
        ['dsh-any-background', /dsh-any-background|dsh-any-bg/i],
        ['dsh-deep-whale', /deep-whale|maid-atelier|orca-link/i],
        ['dsh-liquid-glass', /dsh-liquid-glass/i],
        ['deepseek-colorful', /deepseek-colorful/i],
      ];
      try {
        const styles = document.head.querySelectorAll('style[data-plugin], style[id]');
        for (const el of styles) {
          const id = `${el.getAttribute('data-plugin') ?? ''} ${el.id ?? ''}`;
          if (id.includes(PLUGIN_ID)) continue;
          for (const [label, re] of known) {
            if (re.test(id)) found.add(label);
          }
        }
      } catch { /* ignore in minimal test DOMs */ }
      return [...found];
    }

    /** Normalize the saved theme library array. */
    function normalizeSavedThemes(raw) {
      if (!Array.isArray(raw)) return [];
      const out = [];
      for (const item of raw) {
        if (item === null || typeof item !== 'object') continue;
        if (typeof item.css !== 'string' || item.css.trim() === '') continue;
        const id = typeof item.id === 'string' && item.id !== '' ? item.id : `t-${out.length + 1}`;
        const name = typeof item.name === 'string' && item.name.trim() !== '' ? item.name.trim().slice(0, 60) : 'Untitled';
        out.push({
          id,
          name,
          css: item.css,
          options: normalizeOptions(item.options),
          savedAt: typeof item.savedAt === 'number' ? item.savedAt : Date.now(),
        });
        if (out.length >= 50) break;
      }
      return out;
    }

    /**
     * Read the saved theme, tolerating an unreadable or foreign value.
     *
     * @returns `{ css, name, enabled, options, backdrop, savedThemes, quickDock }`.
     */
    function loadSaved() {
      const fallback = {
        css: '', name: '', enabled: false,
        suspended: false,
        motion: false,
        reasoningSlider: true,
        quickDock: false,
        savedThemes: [],
        options: { ...DEFAULT_OPTIONS },
        backdrop: { ...DEFAULT_BACKDROP },
        splash: { ...DEFAULT_SPLASH },
      };
      let raw;
      try {
        raw = window.localStorage.getItem(STORAGE_KEY);
      } catch {
        return fallback;
      }
      if (raw === null) return fallback;
      try {
        const parsed = JSON.parse(raw);
        if (parsed === null || typeof parsed !== 'object') return fallback;
        const options = normalizeOptions(parsed.options);
        // MIGRATION (font-weight / "字体变厚" fix): older builds defaulted
        // `fonts` to true and persisted it. Re-applying that value on every
        // startup silently replaced DSH's CJK font stack with the theme's
        // Latin-only stack. Reset it once, record the migration, and persist so
        // an existing user is fixed without losing the rest of their settings.
        if (parsed.fontsMigrationV2 !== true && options.fonts === true) {
          options.fonts = false;
          try {
            window.localStorage.setItem(STORAGE_KEY, JSON.stringify({
              ...parsed, options, fontsMigrationV2: true,
            }));
          } catch { /* settings still work for this session */ }
        }
        return {
          css: typeof parsed.css === 'string' ? parsed.css : '',
          name: typeof parsed.name === 'string' ? parsed.name : '',
          enabled: parsed.enabled === true,
          suspended: parsed.suspended === true,
          motion: parsed.motion === true,
          reasoningSlider: parsed.reasoningSlider !== false,
          quickDock: parsed.quickDock === true,
          savedThemes: normalizeSavedThemes(parsed.savedThemes),
          options,
          backdrop: normalizeBackdrop(parsed.backdrop).backdrop,
          splash: normalizeSplash(parsed.splash).splash,
        };
      } catch {
        return fallback;
      }
    }

    /** Merge a stored options object over the defaults. */
    function normalizeOptions(raw) {
      const options = { ...DEFAULT_OPTIONS };
      if (raw === null || typeof raw !== 'object') return options;
      if (raw.borders === 'soft' || raw.borders === 'solid' || raw.borders === 'off') options.borders = raw.borders;
      if (raw.radius === 'fit' || raw.radius === 'off') options.radius = raw.radius;
      if (typeof raw.fonts === 'boolean') options.fonts = raw.fonts;
      if (typeof raw.statusTint === 'boolean') options.statusTint = raw.statusTint;
      if (typeof raw.extras === 'boolean') options.extras = raw.extras;
      if (typeof raw.companion === 'boolean') options.companion = raw.companion;
      if (typeof raw.ramps === 'boolean') options.ramps = raw.ramps;
      return options;
    }

    /**
     * Persist the theme. A failed write is reported, never thrown: the theme is
     * already live and losing the save must not roll it back.
     *
     * @returns null on success, or a message.
     */
    function save(state) {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...state, fontsMigrationV2: true }));
        return null;
      } catch (error) {
        return error instanceof Error ? error.message : String(error);
      }
    }

    // ---------------------------------------------------------------------
    // Styles
    // ---------------------------------------------------------------------

    const CSS = `
/* Keep the settings page from synthesizing fake bold (the UI uses
   font-weight:500/700 while DSH ships no font-synthesis declaration). This is
   scoped to our own card only; the app-wide fix is the fonts-default-off
   migration in loadSaved(). */
.cctRoot { display: flex; flex-direction: column; gap: 18px; font-synthesis: none; }
.cctLibList { display: flex; flex-direction: column; gap: 6px; }
.cctLibItem {
  display: flex; align-items: center; gap: 8px; padding: 8px 10px;
  border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-sm);
  background: var(--dsw-specific-input-major);
}
.cctLibName { flex: 1 1 auto; font-size: 13px; color: var(--dsw-alias-label-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cctVisualGrid { display: grid; grid-template-columns: repeat(auto-fill, minmax(132px, 1fr)); gap: 10px; }
.cctColorField { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.cctColorField input[type="color"] { width: 28px; height: 24px; padding: 0; border: 0.5px solid var(--dsw-alias-border-l2); border-radius: 4px; background: transparent; cursor: pointer; }
.cctConflict {
  padding: 10px 12px; border-radius: var(--dsw-radius-sm);
  border: 0.5px solid var(--dsw-alias-label-warning, #d97706);
  background: color-mix(in srgb, var(--dsw-alias-label-warning, #d97706) 10%, transparent);
  color: var(--dsw-alias-label-primary); font-size: 12px; line-height: 18px;
}
#dsh-custom-theme-dock {
  position: fixed;
  right: max(16px, env(safe-area-inset-right, 0px));
  bottom: max(16px, env(safe-area-inset-bottom, 0px));
  z-index: 9998;
  font-family: inherit; font-size: 12px; color: var(--dsw-alias-label-primary);
  -webkit-app-region: no-drag;
}
#dsh-custom-theme-dock * { -webkit-app-region: no-drag; }
#dsh-custom-theme-dock .cctDockPill {
  appearance: none; cursor: pointer; border-radius: 999px; padding: 6px 12px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-1) 82%, transparent);
  -webkit-backdrop-filter: blur(12px); backdrop-filter: blur(12px);
  color: var(--dsw-alias-label-primary); font: inherit; font-weight: 500;
  box-shadow: 0 4px 16px rgba(0,0,0,0.18);
}
#dsh-custom-theme-dock .cctDockPanel {
  margin-bottom: 8px; width: 248px; padding: 12px; border-radius: 12px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-1) 88%, transparent);
  -webkit-backdrop-filter: blur(16px); backdrop-filter: blur(16px);
  box-shadow: 0 10px 30px rgba(0,0,0,0.26);
  display: flex; flex-direction: column; gap: 8px;
}
#dsh-custom-theme-dock .cctDockRow { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
#dsh-custom-theme-dock input[type="range"] { width: 115px; }
#dsh-custom-theme-dock select { max-width: 135px; font-size: 12px; background: var(--dsw-specific-input-major); color: var(--dsw-alias-label-primary); border: 0.5px solid var(--dsw-alias-border-l2); border-radius: 6px; padding: 2px 6px; }
.cctCard {
  border: 0.5px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-1);
  border-radius: var(--dsw-radius-md);
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.cctTitle { color: var(--dsw-alias-label-primary); font-size: 14px; font-weight: 500; line-height: 22px; }
.cctHint { color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; }
.cctHint a { color: var(--dsw-alias-link); }
.cctRow { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.cctGrow { flex: 1 1 auto; }
.cctInput {
  box-sizing: border-box;
  width: 100%;
  min-height: 190px;
  resize: vertical;
  font-family: var(--ds-font-family-code);
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-specific-input-major);
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-sm);
  padding: 10px 12px;
  outline: none;
}
.cctInput:focus-visible { border-color: var(--dsw-alias-brand-primary); }
.cctButton {
  appearance: none;
  font: inherit;
  font-size: 13px;
  line-height: 20px;
  padding: 6px 14px;
  border-radius: var(--dsw-radius-sm);
  border: 0.5px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  cursor: pointer;
  transition: background 0.16s, border-color 0.16s;
}
.cctButton:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover-solid); }
.cctButton:disabled { opacity: 0.45; cursor: default; }
.cctButtonPrimary {
  background: var(--dsw-alias-button-primary-fill);
  border-color: transparent;
  color: var(--dsw-alias-label-primary-foreground);
  font-weight: 500;
}
.cctButtonPrimary:hover:not(:disabled) { background: var(--dsw-alias-button-primary-fill); filter: brightness(1.08); }
.cctButtonDanger { color: var(--dsw-alias-state-error-primary); }
.cctSelect {
  font: inherit;
  font-size: 13px;
  line-height: 20px;
  padding: 6px 10px;
  border-radius: var(--dsw-radius-sm);
  border: 0.5px solid var(--dsw-alias-border-l2);
  background: var(--dsw-specific-input-major);
  color: var(--dsw-alias-label-primary);
}
.cctSwatches { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px; }
.cctSwatch {
  display: flex;
  align-items: center;
  gap: 8px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-sm);
  padding: 6px 8px;
  background: var(--dsw-alias-bg-layer-2);
  min-width: 0;
}
.cctChip {
  width: 22px;
  height: 22px;
  border-radius: 5px;
  border: 0.5px solid var(--dsw-alias-border-l3);
  flex: none;
  background-clip: padding-box;
}
.cctSwatchText { min-width: 0; display: flex; flex-direction: column; }
.cctSwatchName {
  font-size: 11px;
  line-height: 15px;
  color: var(--dsw-alias-label-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.cctSwatchValue {
  font-family: var(--ds-font-family-code);
  font-size: 10px;
  line-height: 14px;
  color: var(--dsw-alias-label-tertiary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.cctCheck { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; color: var(--dsw-alias-label-primary); cursor: pointer; }
.cctCheck input { accent-color: var(--dsw-alias-brand-primary); }
.cctInlineLabel { font-size: 12px; color: var(--dsw-alias-label-secondary); }
.cctSliderRow { display: grid; grid-template-columns: minmax(110px, 1fr) 88px 2fr 48px; gap: 10px; align-items: center; }
.cctSliderLabel { font-size: 12px; color: var(--dsw-alias-label-primary); }
.cctSliderValue { font-family: var(--ds-font-family-code); font-size: 11px; color: var(--dsw-alias-label-secondary); text-align: right; }
.cctSliderRow input[type=range] { width: 100%; accent-color: var(--dsw-alias-brand-primary); }
.cctStepSelect {
  font-family: var(--ds-font-family-code);
  font-size: 11px;
  line-height: 18px;
  padding: 3px 6px;
  border-radius: var(--dsw-radius-sm);
  border: 0.5px solid var(--dsw-alias-border-l2);
  background: var(--dsw-specific-input-major);
  color: var(--dsw-alias-label-primary);
  width: 100%;
}
.cctStepSelect:focus-visible { border-color: var(--dsw-alias-brand-primary); }
.cctPresetRow { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.cctPresetHint { font-size: 12px; color: var(--dsw-alias-label-secondary); }
.cctSliderRow input[type=color] { width: 40px; height: 28px; padding: 0; border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-sm); background: transparent; }
.cctInputSmall {
  box-sizing: border-box; width: 100%;
  font-family: var(--ds-font-family-code); font-size: 12px; line-height: 18px;
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-specific-input-major);
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-sm);
  padding: 6px 10px; outline: none;
}
.cctInputSmall:focus-visible { border-color: var(--dsw-alias-brand-primary); }
.cctDiag {
  margin: 0;
  padding: 8px 10px;
  font-family: var(--ds-font-family-code);
  font-size: 10px;
  line-height: 15px;
  color: var(--dsw-alias-label-secondary);
  background: var(--dsw-alias-bg-layer-2);
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-sm);
  max-height: 160px;
  overflow: auto;
  white-space: pre-wrap;
  word-break: break-all;
}
.cctStatus { font-size: 12px; line-height: 18px; }
.cctStatusOk { color: var(--dsw-alias-state-success-primary); }
.cctStatusErr { color: var(--dsw-alias-state-error-primary); }
.cctWarnList {
  margin: 0;
  padding-left: 18px;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-state-warn-primary);
  max-height: 132px;
  overflow: auto;
}
/* --- live scenes ------------------------------------------------------ */
.cctLive { display: flex; flex-direction: column; gap: 10px; }
.cctLiveGrid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(104px, 1fr));
  gap: 8px;
}
.cctSceneSwatch {
  display: block;
  height: 44px;
  /* The swatch is a miniature of the scene, painted with the same palette the
     real layer uses. Static: a grid of eight animating previews would cost more
     than the one background it is previewing. */
  background-color: var(--dsw-alias-bg-layer-2);
}
.cctSceneSwatch[data-scene='aurora'] {
  background-image:
    radial-gradient(circle at 18% 12%, rgb(72 120 255 / 0.85), transparent 60%),
    radial-gradient(circle at 82% 78%, rgb(150 90 255 / 0.7), transparent 62%),
    radial-gradient(circle at 50% 100%, rgb(40 200 190 / 0.55), transparent 65%);
}
.cctSceneSwatch[data-scene='mesh'] {
  background-image:
    radial-gradient(circle at 10% 20%, rgb(255 110 160 / 0.8), transparent 58%),
    radial-gradient(circle at 90% 15%, rgb(120 140 255 / 0.75), transparent 60%),
    radial-gradient(circle at 20% 90%, rgb(80 220 200 / 0.7), transparent 60%),
    radial-gradient(circle at 80% 85%, rgb(255 200 100 / 0.6), transparent 58%);
}
.cctSceneSwatch[data-scene='starfield'] {
  background-color: #0b1020;
  background-image:
    radial-gradient(circle, rgb(255 255 255 / 0.95) 0 1px, transparent 1.5px),
    radial-gradient(circle, rgb(190 210 255 / 0.8) 0 1px, transparent 1.5px);
  background-size: 26px 26px, 17px 17px;
  background-position: 0 0, 8px 11px;
}
.cctSceneSwatch[data-scene='grid'] {
  background-color: #0a1420;
  background-image:
    linear-gradient(to right, rgb(120 200 255 / 0.5) 1px, transparent 1px),
    linear-gradient(to bottom, rgb(120 200 255 / 0.5) 1px, transparent 1px);
  background-size: 14px 14px;
}
/* GPU scenes get a miniature that echoes what the shader actually draws — the
   swatch can never be a live GL preview, so it approximates the palette instead
   of pretending to be a screenshot. */
.cctSceneSwatch[data-scene='nebula'] {
  background-color: #070410;
  background-image:
    radial-gradient(circle at 30% 28%, rgb(120 60 190 / 0.9), transparent 55%),
    radial-gradient(circle at 72% 68%, rgb(190 90 170 / 0.75), transparent 58%),
    radial-gradient(circle at 55% 40%, rgb(240 200 255 / 0.55), transparent 30%);
}
.cctSceneSwatch[data-scene='plasma'] {
  background-image:
    linear-gradient(135deg, rgb(20 24 52) 0%, rgb(150 66 170) 45%, rgb(60 160 190) 100%);
}
.cctSceneSwatch[data-scene='waves'] {
  background-color: #06121c;
  background-image:
    radial-gradient(ellipse 120% 40% at 20% 78%, rgb(30 110 160 / 0.85), transparent 70%),
    radial-gradient(ellipse 120% 35% at 70% 88%, rgb(140 210 230 / 0.6), transparent 70%);
}
.cctSceneBadge {
  display: inline-block;
  margin-left: 5px;
  padding: 0 4px;
  border-radius: 3px;
  font-size: 9px;
  line-height: 13px;
  letter-spacing: 0.02em;
  color: var(--dsw-alias-label-tertiary);
  border: 0.5px solid var(--dsw-alias-border-l2);
  vertical-align: 1px;
}
.cctSceneBadge[data-engine='gpu'] {
  color: var(--dsw-alias-label-on-color);
  background: var(--dsw-alias-state-business-primary);
  border-color: transparent;
}
/* The shader canvas sits above the CSS backing stack and below the scrim. */
#dsh-custom-theme-backdrop .dsh-shader-canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
}
.cctDivider { height: 0.5px; background: var(--dsw-alias-border-l1); }
/* --- master switch ---------------------------------------------------- */
.cctMaster {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 14px;
  border-radius: var(--dsw-radius-md);
  border: 0.5px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-card-fill);
}
.cctMasterText { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.cctMasterTitle { font-size: 14px; font-weight: 500; line-height: 22px; color: var(--dsw-alias-label-primary); }
.cctMasterHint { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
/* A real switch, not a checkbox: it is the page's primary control. */
.cctSwitch {
  position: relative;
  flex: none;
  width: 42px;
  height: 24px;
  border-radius: 999px;
  border: 0.5px solid var(--dsw-alias-border-l3);
  background: var(--dsw-alias-bg-layer-2);
  cursor: pointer;
  padding: 0;
  transition: background 0.16s, border-color 0.16s;
}
.cctSwitch[data-on='true'] {
  background: var(--dsw-alias-button-primary-fill);
  border-color: transparent;
}
.cctSwitch::after {
  content: '';
  position: absolute;
  top: 2px;
  left: 2px;
  width: 18px;
  height: 18px;
  border-radius: 999px;
  background: #fff;
  box-shadow: 0 1px 2px rgb(0 0 0 / 0.25);
  transition: transform 0.16s;
}
.cctSwitch[data-on='true']::after { transform: translateX(18px); }
.cctSwitch:focus-visible { outline: 2px solid var(--dsw-focus-ring-color); outline-offset: 2px; }
/* --- preset gallery --------------------------------------------------- */
.cctGallery {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(128px, 1fr));
  gap: 8px;
}
.cctTile {
  appearance: none;
  font: inherit;
  text-align: left;
  cursor: pointer;
  padding: 0;
  overflow: hidden;
  border-radius: var(--dsw-radius-md);
  border: 0.5px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-1);
  transition: border-color 0.16s, transform 0.16s;
}
.cctTile:hover { border-color: var(--dsw-alias-border-l3); transform: translateY(-1px); }
.cctTile[data-active='true'] {
  border-color: var(--dsw-alias-brand-primary);
  box-shadow: 0 0 0 1px var(--dsw-alias-brand-primary) inset;
}
.cctTile:focus-visible { outline: 2px solid var(--dsw-focus-ring-color); outline-offset: 2px; }
/* The preview is drawn from the preset's own colours, so it must not inherit
   any themed token: fixed white/black here would fight the light/dark switch. */
.cctTileSwatch {
  display: grid;
  grid-template-columns: 1fr 1fr;
  height: 46px;
}
.cctTileHalf { display: flex; flex-direction: column; }
.cctTileBand { flex: 1 1 auto; }
.cctTileLabel {
  display: block;
  padding: 6px 8px;
  font-size: 11px;
  line-height: 15px;
  color: var(--dsw-alias-label-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* --- readability audit ------------------------------------------------ */
.cctAuditRow {
  display: grid;
  grid-template-columns: 88px 1fr 56px;
  gap: 8px;
  align-items: center;
  font-size: 12px;
  line-height: 18px;
}
.cctAuditName { color: var(--dsw-alias-label-primary); }
.cctAuditBar {
  height: 6px;
  border-radius: 999px;
  background: var(--dsw-alias-bg-layer-2);
  overflow: hidden;
}
.cctAuditFill { height: 100%; border-radius: 999px; }
.cctAuditScore {
  font-family: var(--ds-font-family-code);
  font-size: 11px;
  text-align: right;
  color: var(--dsw-alias-label-secondary);
}
.cctAuditRow[data-verdict='fail'] .cctAuditScore { color: var(--dsw-alias-state-error-primary); }
.cctBadge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 11px;
  line-height: 16px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  color: var(--dsw-alias-label-secondary);
}
.cctBadge[data-tone='good'] {
  color: var(--dsw-alias-label-on-color);
  background: var(--dsw-alias-state-success-primary);
  border-color: transparent;
}
.cctBadge[data-tone='bad'] {
  color: var(--dsw-alias-label-on-color);
  background: var(--dsw-alias-state-error-primary);
  border-color: transparent;
}
/* --- share code ------------------------------------------------------- */
.cctShare {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 8px;
  align-items: center;
}
.cctShareCode {
  font-family: var(--ds-font-family-code);
  font-size: 11px;
  line-height: 16px;
  color: var(--dsw-alias-label-secondary);
  background: var(--dsw-alias-bg-layer-2);
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-sm);
  padding: 6px 8px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
@media (max-width: 640px) {
  .cctSliderRow { grid-template-columns: minmax(0, 1fr) 85px; }
  .cctSliderValue { text-align: center; }
  .cctAuditRow { grid-template-columns: 76px 1fr 48px; }
}
@media (prefers-reduced-motion: reduce) {
  .cctButton { transition: none; }
  .cctTile { transition: none; }
  .cctSwitch, .cctSwitch::after { transition: none; }
}

/* =====================================================================
   ATELIER — a cohesive, editorial appearance studio for the settings page.
   Everything is derived from DSH theme tokens so light, dark and all 42
   palettes keep their own character while sharing one refined material.
   ===================================================================== */
.cctAtelier {
  --cct-line: color-mix(in srgb, var(--dsw-alias-border-l2) 78%, transparent);
  --cct-line-strong: color-mix(in srgb, var(--dsw-alias-border-l3, var(--dsw-alias-border-l2)) 78%, transparent);
  --cct-accent: var(--dsw-alias-brand-primary, #7c8cff);
  /* In the stock dark scheme brand-primary is nearly white. Use the host's
     paired button ink for selection marks and badges on that surface. */
  --cct-control-fill: var(--dsw-alias-button-primary-fill, var(--cct-accent));
  --cct-control-ink: var(--dsw-alias-label-primary-foreground, #fff);
  --cct-accent-soft: color-mix(in srgb, var(--cct-accent) 14%, transparent);
  --cct-accent-ink: color-mix(in srgb, var(--cct-accent) 58%, var(--dsw-alias-label-primary));
  --cct-radius: 22px;
  --cct-shadow: 0 22px 48px -34px rgb(0 0 0 / 0.42), 0 2px 8px -4px rgb(0 0 0 / 0.10);
  --cct-inset: inset 0 1px 0 rgb(255 255 255 / 0.10);
  position: relative;
  isolation: isolate;
  container-type: inline-size;
  container-name: cct-studio;
  display: flex;
  flex-direction: column;
  gap: 24px;
  width: 100%;
  max-width: 1160px;
  margin: 0 auto;
  padding: 2px 2px 34px;
  box-sizing: border-box;
  color: var(--dsw-alias-label-primary);
  font-synthesis: none;
  -webkit-font-smoothing: antialiased;
}
body[data-ds-dark-theme] .cctAtelier {
  --cct-shadow: 0 26px 56px -34px rgb(0 0 0 / 0.78), 0 2px 10px -4px rgb(0 0 0 / 0.36);
  --cct-inset: inset 0 1px 0 rgb(255 255 255 / 0.065);
}

/* ---- Hero ------------------------------------------------------------ */
.cctHero {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  box-sizing: border-box;
  min-height: 188px;
  padding: clamp(24px, 3.2vw, 36px);
  display: flex;
  align-items: center;
  border-radius: 30px;
  border: 1px solid color-mix(in srgb, var(--cct-accent) 24%, var(--cct-line));
  background:
    radial-gradient(100% 160% at 92% 0%, color-mix(in srgb, var(--cct-accent) 34%, transparent) 0%, transparent 58%),
    radial-gradient(80% 150% at 68% 118%, color-mix(in srgb, var(--dsw-alias-state-business-primary, #38bdf8) 24%, transparent) 0%, transparent 62%),
    linear-gradient(135deg, color-mix(in srgb, var(--dsw-alias-bg-layer-1) 96%, transparent), color-mix(in srgb, var(--dsw-alias-bg-layer-2) 86%, var(--cct-accent) 7%));
  box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.22), var(--cct-shadow);
}
body[data-ds-dark-theme] .cctHero {
  box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.10), var(--cct-shadow);
}
.cctHero::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  pointer-events: none;
  opacity: 0.55;
  background-image: radial-gradient(color-mix(in srgb, var(--dsw-alias-label-primary) 28%, transparent) 0.65px, transparent 0.85px);
  background-size: 19px 19px;
  -webkit-mask-image: linear-gradient(100deg, transparent 8%, #000 48%, transparent 88%);
  mask-image: linear-gradient(100deg, transparent 8%, #000 48%, transparent 88%);
}
.cctHeroMain {
  position: relative;
  z-index: 2;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 12px;
  max-width: min(650px, 72%);
}
.cctHeroBadge {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 6px 11px 6px 10px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--cct-accent) 26%, transparent);
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-1) 55%, transparent);
  color: var(--cct-accent-ink);
  font-size: 10px;
  line-height: 15px;
  font-weight: 650;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.12);
}
.cctHeroBadge::before {
  content: '✦';
  font-size: 10px;
  line-height: 1;
  color: var(--cct-accent);
}
.cctHeroTitle {
  margin: 0;
  color: var(--dsw-alias-label-primary);
  font-size: clamp(27px, 3.5vw, 38px);
  line-height: 1.2;
  font-weight: 700;
  letter-spacing: -0.035em;
  text-wrap: balance;
}
.cctHeroSubtitle {
  margin: 0;
  max-width: 570px;
  color: var(--dsw-alias-label-secondary);
  font-size: 13.5px;
  line-height: 1.72;
  letter-spacing: 0.002em;
}
.cctHeroMeta { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 4px; }
.cctHeroStatus, .cctHeroTokens {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 5px 10px;
  border-radius: 999px;
  border: 1px solid var(--cct-line);
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-1) 62%, transparent);
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  line-height: 16px;
  font-weight: 550;
  box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.08);
}
.cctHeroStatusDot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--dsw-alias-label-tertiary);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--dsw-alias-label-tertiary) 14%, transparent);
}
.cctHeroStatus[data-state='live'] { color: var(--dsw-alias-label-primary); }
.cctHeroStatus[data-state='live'] .cctHeroStatusDot {
  background: var(--dsw-alias-state-success-primary);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--dsw-alias-state-success-primary) 18%, transparent);
}
.cctHeroStatus[data-state='paused'] .cctHeroStatusDot {
  background: var(--dsw-alias-state-warn-primary);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--dsw-alias-state-warn-primary) 18%, transparent);
}
.cctHeroTokens { font-family: var(--ds-font-family-code, ui-monospace, monospace); font-size: 10.5px; letter-spacing: 0.01em; }
.cctHeroArt {
  position: absolute;
  z-index: 1;
  right: 10px;
  top: 50%;
  width: 310px;
  height: 250px;
  transform: translateY(-50%);
  pointer-events: none;
}
.cctHeroOrb { position: absolute; display: block; border-radius: 50%; }
.cctHeroOrbA {
  width: 154px;
  height: 154px;
  right: 58px;
  top: 32px;
  background:
    radial-gradient(circle at 32% 26%, rgb(255 255 255 / 0.82) 0%, rgb(255 255 255 / 0.10) 30%, transparent 48%),
    conic-gradient(from 205deg, color-mix(in srgb, var(--cct-accent) 90%, #fff), color-mix(in srgb, var(--dsw-alias-state-business-primary, #38bdf8) 78%, transparent), color-mix(in srgb, var(--dsw-alias-chart-messages, #c084fc) 72%, transparent), color-mix(in srgb, var(--cct-accent) 90%, #fff));
  box-shadow: inset -12px -14px 24px rgb(0 0 0 / 0.18), inset 10px 12px 24px rgb(255 255 255 / 0.24), 0 28px 52px -18px color-mix(in srgb, var(--cct-accent) 58%, transparent);
  opacity: 0.88;
}
.cctHeroOrbB {
  width: 82px;
  height: 82px;
  right: 186px;
  top: 128px;
  border: 1px solid rgb(255 255 255 / 0.38);
  background: linear-gradient(145deg, rgb(255 255 255 / 0.38), rgb(255 255 255 / 0.05) 48%, color-mix(in srgb, var(--cct-accent) 20%, transparent));
  -webkit-backdrop-filter: blur(10px) saturate(150%);
  backdrop-filter: blur(10px) saturate(150%);
  box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.42), 0 16px 28px -14px rgb(0 0 0 / 0.32);
}
.cctHeroOrbC {
  width: 44px;
  height: 44px;
  right: 38px;
  top: 150px;
  border: 1px solid color-mix(in srgb, var(--cct-accent) 48%, rgb(255 255 255 / 0.4));
  background: radial-gradient(circle at 36% 30%, rgb(255 255 255 / 0.55), transparent 58%);
  box-shadow: 0 10px 24px -12px color-mix(in srgb, var(--cct-accent) 52%, transparent);
  opacity: 0.82;
}
body[data-dsh-custom-theme-motion] .cctHeroOrbA { animation: cctHeroFloatA 10s ease-in-out infinite alternate; }
body[data-dsh-custom-theme-motion] .cctHeroOrbB { animation: cctHeroFloatB 8s ease-in-out infinite alternate; }
@keyframes cctHeroFloatA { from { transform: translate3d(0, -4px, 0) rotate(-2deg); } to { transform: translate3d(-7px, 7px, 0) rotate(3deg); } }
@keyframes cctHeroFloatB { from { transform: translate3d(0, 3px, 0); } to { transform: translate3d(6px, -6px, 0); } }

/* ---- Studio layout + sticky chapter rail ------------------------------- */
.cctWorkspace {
  display: grid;
  grid-template-columns: 174px minmax(0, 1fr);
  gap: 24px;
  align-items: start;
}
.cctRail { position: sticky; top: 16px; z-index: 4; }
.cctNav {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 9px;
  border-radius: 20px;
  border: 1px solid var(--cct-line);
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-1) 72%, transparent);
  -webkit-backdrop-filter: blur(18px) saturate(145%);
  backdrop-filter: blur(18px) saturate(145%);
  box-shadow: 0 14px 32px -26px rgb(0 0 0 / 0.42), inset 0 1px 0 rgb(255 255 255 / 0.09);
}
.cctNavItem {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 9px 10px;
  border-radius: 12px;
  color: var(--dsw-alias-label-secondary);
  text-decoration: none;
  font-size: 12.5px;
  line-height: 18px;
  font-weight: 500;
  transition: background 0.18s ease, color 0.18s ease, transform 0.18s ease;
}
.cctNavItem:hover {
  color: var(--dsw-alias-label-primary);
  background: color-mix(in srgb, var(--cct-accent) 10%, transparent);
  transform: translateX(2px);
}
.cctNavItem:focus-visible { outline: 2px solid var(--cct-accent); outline-offset: -2px; }
.cctNavIndex {
  flex: none;
  font-family: var(--ds-font-family-code, ui-monospace, monospace);
  font-size: 9px;
  line-height: 14px;
  letter-spacing: 0.08em;
  color: var(--dsw-alias-label-tertiary);
}
.cctNavItem:hover .cctNavIndex { color: var(--cct-accent); }
.cctMain { display: flex; flex-direction: column; gap: 38px; min-width: 0; }
.cctGroup { display: flex; flex-direction: column; gap: 14px; min-width: 0; scroll-margin-top: 22px; }
.cctGroupHead { display: flex; flex-direction: column; gap: 3px; padding: 0 4px; }
.cctGroupEyebrow {
  font-family: var(--ds-font-family-code, ui-monospace, monospace);
  font-size: 9.5px;
  line-height: 14px;
  letter-spacing: 0.16em;
  font-weight: 600;
  color: var(--cct-accent-ink);
}
.cctGroupTitle {
  margin: 0;
  color: var(--dsw-alias-label-primary);
  font-size: 20px;
  line-height: 28px;
  font-weight: 650;
  letter-spacing: -0.025em;
}
.cctGroupHint {
  margin: 2px 0 0;
  max-width: 660px;
  color: var(--dsw-alias-label-secondary);
  font-size: 12.5px;
  line-height: 1.68;
}

/* ---- Shared cards, typography, form controls -------------------------- */
.cctAtelier .cctCard {
  position: relative;
  gap: 14px;
  padding: 22px;
  border-radius: var(--cct-radius);
  border: 1px solid var(--cct-line);
  background: linear-gradient(156deg,
    color-mix(in srgb, var(--dsw-alias-bg-layer-1) 97%, transparent) 0%,
    color-mix(in srgb, var(--dsw-alias-bg-layer-1) 91%, var(--dsw-alias-bg-layer-2)) 100%);
  box-shadow: var(--cct-inset), var(--cct-shadow);
}
.cctAtelier .cctCard > .cctTitle {
  display: flex;
  align-items: center;
  gap: 9px;
  margin: 0;
  color: var(--dsw-alias-label-primary);
  font-size: 15.5px;
  line-height: 23px;
  font-weight: 650;
  letter-spacing: -0.018em;
}
.cctAtelier .cctCard > .cctTitle::before {
  content: '';
  flex: none;
  width: 4px;
  height: 16px;
  border-radius: 999px;
  background: linear-gradient(180deg, var(--cct-accent), color-mix(in srgb, var(--cct-accent) 38%, transparent));
  box-shadow: 0 0 12px color-mix(in srgb, var(--cct-accent) 36%, transparent);
}
.cctAtelier .cctHint {
  color: var(--dsw-alias-label-secondary);
  font-size: 12.5px;
  line-height: 1.7;
  max-width: 76ch;
}
.cctAtelier .cctHint a { color: var(--dsw-alias-link); text-decoration-thickness: 1px; text-underline-offset: 2px; }
.cctAtelier .cctTitle .cctGrow { flex: 1 1 auto; }
.cctAtelier .cctRow { gap: 9px; }
.cctAtelier .cctDivider {
  height: 1px;
  margin: 4px 0;
  background: linear-gradient(90deg, transparent, var(--cct-line) 10%, var(--cct-line) 90%, transparent);
}
.cctAtelier .cctButton {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  box-sizing: border-box;
  min-height: 34px;
  padding: 7px 14px;
  border-radius: 11px;
  border: 1px solid var(--cct-line);
  background: linear-gradient(180deg,
    color-mix(in srgb, var(--dsw-alias-bg-layer-1) 96%, rgb(255 255 255 / 0.04)),
    color-mix(in srgb, var(--dsw-alias-bg-layer-1) 91%, var(--dsw-alias-bg-layer-2)));
  color: var(--dsw-alias-label-primary);
  font-size: 12.5px;
  line-height: 18px;
  font-weight: 550;
  letter-spacing: -0.005em;
  box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.09), 0 1px 2px rgb(0 0 0 / 0.08);
  transition: transform 0.16s ease, border-color 0.16s ease, background 0.16s ease, box-shadow 0.16s ease, filter 0.16s ease;
}
.cctAtelier .cctButton:hover:not(:disabled) {
  transform: translateY(-1px);
  border-color: color-mix(in srgb, var(--cct-accent) 30%, var(--cct-line));
  background: linear-gradient(180deg,
    color-mix(in srgb, var(--dsw-alias-bg-layer-1) 90%, var(--cct-accent) 5%),
    color-mix(in srgb, var(--dsw-alias-bg-layer-1) 86%, var(--cct-accent) 8%));
  box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.10), 0 7px 16px -10px color-mix(in srgb, var(--cct-accent) 46%, transparent);
}
.cctAtelier .cctButton:active:not(:disabled) { transform: translateY(0); }
.cctAtelier .cctButton:focus-visible { outline: 2px solid var(--cct-accent); outline-offset: 2px; }
.cctAtelier .cctButton:disabled { opacity: 0.42; cursor: default; box-shadow: none; }
.cctAtelier .cctButtonPrimary {
  border-color: transparent;
  background: linear-gradient(135deg, var(--dsw-alias-button-primary-fill), color-mix(in srgb, var(--dsw-alias-button-primary-fill) 78%, var(--cct-accent)));
  color: var(--dsw-alias-label-primary-foreground);
  font-weight: 600;
  box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.28), 0 10px 22px -12px color-mix(in srgb, var(--cct-accent) 68%, transparent);
}
.cctAtelier .cctButtonPrimary:hover:not(:disabled) {
  border-color: transparent;
  background: linear-gradient(135deg, var(--dsw-alias-button-primary-fill), color-mix(in srgb, var(--dsw-alias-button-primary-fill) 72%, var(--cct-accent)));
  filter: brightness(1.06) saturate(1.04);
  box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.32), 0 12px 24px -10px color-mix(in srgb, var(--cct-accent) 72%, transparent);
}
.cctAtelier .cctButtonDanger {
  color: var(--dsw-alias-state-error-primary);
  border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 26%, var(--cct-line));
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 7%, var(--dsw-alias-bg-layer-1));
}
.cctAtelier .cctButtonDanger:hover:not(:disabled) {
  border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 42%, var(--cct-line));
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 12%, var(--dsw-alias-bg-layer-1));
  box-shadow: 0 7px 16px -12px color-mix(in srgb, var(--dsw-alias-state-error-primary) 48%, transparent);
}
.cctAtelier .cctInputSmall,
.cctAtelier .cctSelect,
.cctAtelier .cctStepSelect {
  box-sizing: border-box;
  border: 1px solid var(--cct-line);
  border-radius: 11px;
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 58%, var(--dsw-alias-bg-layer-1));
  color: var(--dsw-alias-label-primary);
  box-shadow: inset 0 1px 2px rgb(0 0 0 / 0.09);
  transition: border-color 0.16s ease, box-shadow 0.16s ease, background 0.16s ease;
}
.cctAtelier .cctInputSmall { padding: 8px 12px; line-height: 18px; }
.cctAtelier .cctSelect { padding: 7px 11px; line-height: 20px; min-height: 34px; }
.cctAtelier .cctStepSelect { padding: 4px 7px; line-height: 18px; border-radius: 8px; }
.cctAtelier .cctInputSmall:hover,
.cctAtelier .cctSelect:hover,
.cctAtelier .cctStepSelect:hover { border-color: color-mix(in srgb, var(--cct-accent) 24%, var(--cct-line)); }
.cctAtelier .cctInputSmall:focus-visible,
.cctAtelier .cctSelect:focus-visible,
.cctAtelier .cctStepSelect:focus-visible {
  outline: none;
  border-color: color-mix(in srgb, var(--cct-accent) 62%, var(--cct-line));
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--cct-accent) 16%, transparent), inset 0 1px 2px rgb(0 0 0 / 0.08);
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 66%, var(--dsw-alias-bg-layer-1));
}
.cctAtelier input[type='search'].cctInputSmall {
  width: 100%;
  padding: 10px 16px;
  border-radius: 999px;
  font-family: inherit;
  font-size: 12.5px;
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 62%, transparent);
}
.cctAtelier input::placeholder,
.cctAtelier textarea::placeholder { color: var(--dsw-alias-label-tertiary); opacity: 1; }
.cctAtelier .cctInput {
  min-height: 236px;
  padding: 16px 18px;
  border-radius: 16px;
  border: 1px solid var(--cct-line);
  background:
    linear-gradient(180deg, color-mix(in srgb, var(--dsw-alias-bg-layer-2) 72%, transparent), color-mix(in srgb, var(--dsw-alias-bg-layer-1) 84%, var(--dsw-alias-bg-layer-2)));
  box-shadow: inset 0 2px 8px rgb(0 0 0 / 0.12);
  font-size: 12px;
  line-height: 1.7;
  tab-size: 2;
  caret-color: var(--cct-accent);
  transition: border-color 0.16s ease, box-shadow 0.16s ease;
}
.cctAtelier .cctInput:hover { border-color: color-mix(in srgb, var(--cct-accent) 24%, var(--cct-line)); }
.cctAtelier .cctInput:focus-visible {
  border-color: color-mix(in srgb, var(--cct-accent) 62%, var(--cct-line));
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--cct-accent) 15%, transparent), inset 0 2px 8px rgb(0 0 0 / 0.12);
}
.cctAtelier .cctInlineLabel {
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 18px;
  font-weight: 500;
}
.cctAtelier .cctCheck {
  gap: 8px;
  align-items: flex-start;
  color: var(--dsw-alias-label-primary);
  font-size: 12.5px;
  line-height: 18px;
}
.cctAtelier .cctCheck input[type='checkbox'] {
  appearance: none;
  -webkit-appearance: none;
  position: relative;
  flex: none;
  width: 17px;
  height: 17px;
  margin: 0;
  border-radius: 5.5px;
  border: 1px solid var(--cct-line-strong);
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 68%, var(--dsw-alias-bg-layer-1));
  box-shadow: inset 0 1px 2px rgb(0 0 0 / 0.12);
  cursor: pointer;
  transition: background 0.16s ease, border-color 0.16s ease, box-shadow 0.16s ease;
}
.cctAtelier .cctCheck input[type='checkbox']:checked {
  border-color: transparent;
  background: var(--cct-control-fill);
  box-shadow: 0 3px 8px -3px color-mix(in srgb, var(--cct-accent) 56%, transparent), inset 0 1px 0 rgb(255 255 255 / 0.26);
}
.cctAtelier .cctCheck input[type='checkbox']:checked::after {
  content: '';
  position: absolute;
  left: 5px;
  top: 2px;
  width: 4px;
  height: 8px;
  box-sizing: content-box;
  border: solid var(--cct-control-ink);
  border-width: 0 2px 2px 0;
  transform: rotate(42deg);
}
.cctAtelier .cctCheck input[type='checkbox']:focus-visible { outline: 2px solid var(--cct-accent); outline-offset: 2px; }
.cctAtelier .cctCard > .cctCheck { font-weight: 550; font-size: 13px; }
.cctAtelier .cctCheckGrid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(218px, 1fr));
  gap: 8px 10px;
}
.cctAtelier .cctCheckGrid .cctCheck {
  padding: 9px 11px;
  border-radius: 12px;
  border: 1px solid transparent;
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 42%, transparent);
  transition: border-color 0.16s ease, background 0.16s ease;
}
.cctAtelier .cctCheckGrid .cctCheck:hover {
  border-color: var(--cct-line);
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 58%, transparent);
}

/* ---- Primary switches + quick cards ----------------------------------- */
.cctQuickGrid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
.cctAtelier .cctMaster {
  position: relative;
  align-items: flex-start;
  min-height: 134px;
  padding: 16px;
  border-radius: 20px;
  border: 1px solid var(--cct-line);
  background:
    radial-gradient(110% 130% at 100% 0%, color-mix(in srgb, var(--cct-accent) 10%, transparent), transparent 58%),
    linear-gradient(150deg, color-mix(in srgb, var(--dsw-alias-bg-layer-1) 96%, transparent), color-mix(in srgb, var(--dsw-alias-bg-layer-2) 86%, var(--dsw-alias-bg-layer-1)));
  box-shadow: var(--cct-inset), 0 14px 30px -26px rgb(0 0 0 / 0.44);
  transition: transform 0.22s cubic-bezier(0.2, 0.8, 0.2, 1), border-color 0.22s ease, box-shadow 0.22s ease;
}
.cctAtelier .cctMaster:hover {
  transform: translateY(-2px);
  border-color: color-mix(in srgb, var(--cct-accent) 28%, var(--cct-line));
  box-shadow: var(--cct-inset), 0 18px 32px -24px color-mix(in srgb, var(--cct-accent) 34%, transparent);
}
.cctAtelier .cctMasterText { gap: 5px; align-items: flex-start; }
.cctMasterIcon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  margin-bottom: 5px;
  border-radius: 11px;
  border: 1px solid color-mix(in srgb, var(--cct-accent) 24%, transparent);
  background: linear-gradient(145deg, color-mix(in srgb, var(--cct-accent) 22%, transparent), color-mix(in srgb, var(--cct-accent) 7%, transparent));
  color: var(--cct-accent-ink);
  box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.16);
}
.cctMasterIcon svg { width: 16px; height: 16px; display: block; }
.cctAtelier .cctMasterTitle { font-size: 13.5px; line-height: 20px; font-weight: 600; letter-spacing: -0.01em; }
.cctAtelier .cctMasterHint { font-size: 11.5px; line-height: 1.65; color: var(--dsw-alias-label-secondary); }
.cctAtelier .cctSwitch {
  width: 46px;
  height: 26px;
  border: 1px solid var(--cct-line-strong);
  background: color-mix(in srgb, var(--dsw-alias-label-tertiary) 16%, var(--dsw-alias-bg-layer-2));
  box-shadow: inset 0 1px 3px rgb(0 0 0 / 0.16);
  transition: background 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease;
}
.cctAtelier .cctSwitch[data-on='true'] {
  border-color: transparent;
  background: var(--cct-control-fill);
  box-shadow: 0 5px 12px -5px color-mix(in srgb, var(--cct-accent) 62%, transparent), inset 0 1px 0 rgb(255 255 255 / 0.24);
}
.cctAtelier .cctSwitch::after {
  top: 2px;
  left: 2px;
  width: 20px;
  height: 20px;
  background: radial-gradient(circle at 38% 30%, #ffffff, #f0f2f7 78%);
  box-shadow: 0 2px 5px rgb(0 0 0 / 0.28), 0 0 0 0.5px rgb(0 0 0 / 0.08);
  transition: transform 0.2s cubic-bezier(0.2, 0.9, 0.3, 1.15);
}
.cctAtelier .cctSwitch[data-on='true']::after {
  transform: translateX(20px);
  background: radial-gradient(ellipse 60% 45% at 40% 18%, #ffffff6b, transparent), var(--cct-control-ink);
}
.cctAtelier .cctSwitch:disabled { opacity: 0.42; cursor: default; }
.cctAtelier .cctConflict {
  padding: 12px 15px;
  border-radius: 14px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-state-warn-primary, #d97706) 36%, transparent);
  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary, #d97706) 10%, transparent);
  color: var(--dsw-alias-label-primary);
  line-height: 1.65;
}

/* ---- Curated gallery + scene cards ------------------------------------ */
.cctAtelier .cctGallery { grid-template-columns: repeat(auto-fill, minmax(138px, 1fr)); gap: 12px; }
.cctAtelier .cctTile {
  position: relative;
  border-radius: 16px;
  border: 1px solid var(--cct-line);
  background: linear-gradient(160deg, color-mix(in srgb, var(--dsw-alias-bg-layer-1) 96%, transparent), color-mix(in srgb, var(--dsw-alias-bg-layer-2) 78%, var(--dsw-alias-bg-layer-1)));
  box-shadow: 0 7px 16px -13px rgb(0 0 0 / 0.36), inset 0 1px 0 rgb(255 255 255 / 0.08);
  transition: transform 0.22s cubic-bezier(0.2, 0.8, 0.2, 1), border-color 0.22s ease, box-shadow 0.22s ease;
}
.cctAtelier .cctTile:hover {
  transform: translateY(-3px) scale(1.012);
  border-color: color-mix(in srgb, var(--cct-accent) 32%, var(--cct-line));
  box-shadow: 0 16px 26px -16px color-mix(in srgb, var(--cct-accent) 38%, transparent), inset 0 1px 0 rgb(255 255 255 / 0.1);
}
.cctAtelier .cctTile[data-active='true'] {
  border-color: color-mix(in srgb, var(--cct-accent) 78%, var(--cct-line));
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--cct-accent) 22%, transparent), 0 16px 28px -18px color-mix(in srgb, var(--cct-accent) 48%, transparent);
}
.cctAtelier .cctTile:focus-visible { outline: 2px solid var(--cct-accent); outline-offset: 2px; }
.cctAtelier .cctTileSwatch { position: relative; height: 68px; overflow: hidden; }
.cctAtelier .cctTileSwatch::after {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: linear-gradient(135deg, rgb(255 255 255 / 0.20), transparent 38%, rgb(0 0 0 / 0.10));
}
.cctAtelier .cctTileLabel {
  padding: 10px 12px 11px;
  font-size: 12px;
  line-height: 16px;
  font-weight: 550;
  letter-spacing: -0.005em;
}
.cctAtelier .cctTile[data-active='true'] .cctTileLabel::after {
  content: '✓';
  float: right;
  color: var(--cct-accent);
  font-weight: 700;
}
.cctAtelier .cctLive { gap: 12px; }
.cctAtelier .cctLiveGrid { grid-template-columns: repeat(auto-fill, minmax(108px, 1fr)); gap: 10px; }
.cctAtelier .cctSceneSwatch { height: 64px; }
.cctAtelier .cctSceneBadge {
  margin-left: 5px;
  padding: 1px 5px;
  border-radius: 999px;
  font-family: var(--ds-font-family-code, ui-monospace, monospace);
  font-size: 8px;
  line-height: 12px;
  letter-spacing: 0.06em;
  border: 1px solid var(--cct-line);
  color: var(--dsw-alias-label-tertiary);
  vertical-align: 1px;
}
.cctAtelier .cctSceneBadge[data-engine='gpu'] {
  color: var(--cct-control-ink);
  background: var(--cct-control-fill);
  border-color: transparent;
}

/* ---- Sliders, numeric pills and live panels --------------------------- */
.cctAtelier .cctCard > .cctSliderRow {
  grid-template-columns: minmax(118px, 1fr) 96px minmax(110px, 2fr) 56px;
  grid-template-areas: 'label select range value';
  gap: 10px;
  padding: 8px 10px;
  border-radius: 12px;
  border: 1px solid transparent;
  transition: background 0.18s ease, border-color 0.18s ease;
}
.cctAtelier .cctCard > .cctSliderRow:hover {
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 46%, transparent);
  border-color: color-mix(in srgb, var(--cct-line) 72%, transparent);
}
.cctAtelier .cctCard > .cctSliderRow > .cctSliderLabel { grid-area: label; }
.cctAtelier .cctCard > .cctSliderRow > .cctStepSelect { grid-area: select; }
.cctAtelier .cctCard > .cctSliderRow > input[type='range'] { grid-area: range; }
.cctAtelier .cctCard > .cctSliderRow > .cctSliderValue { grid-area: value; }
.cctAtelier .cctSliderLabel { font-size: 12px; line-height: 18px; font-weight: 500; }
.cctAtelier .cctSliderValue {
  padding: 3px 7px;
  border-radius: 8px;
  border: 1px solid color-mix(in srgb, var(--cct-accent) 16%, transparent);
  background: color-mix(in srgb, var(--cct-accent) 10%, transparent);
  color: var(--cct-accent-ink);
  font-family: var(--ds-font-family-code, ui-monospace, monospace);
  font-size: 10.5px;
  line-height: 16px;
  font-weight: 550;
  text-align: center;
  white-space: nowrap;
}
.cctAtelier .cctSlider { display: flex; flex-direction: column; gap: 7px; }
.cctAtelier .cctSlider > .cctSliderRow { padding: 0; }
.cctAtelier .cctRange { width: 100%; }
.cctAtelier input[type='range'] {
  appearance: none;
  -webkit-appearance: none;
  height: 24px;
  margin: 0;
  padding: 0;
  background: transparent;
  accent-color: var(--cct-accent);
  cursor: grab;
  --cct-fill: color-mix(in srgb, var(--cct-accent) 80%, var(--dsw-alias-state-business-primary, #647aff));
  --cct-well: color-mix(in srgb, var(--cct-accent) 13%, var(--dsw-alias-bg-layer-2));
  --cct-tip: calc(8px + (100% - 16px) * var(--cct-progress, 0));
}
.cctAtelier input[type='range']:active { cursor: grabbing; }
.cctAtelier input[type='range']::-webkit-slider-runnable-track {
  height: 6px;
  border-radius: 999px;
  background: linear-gradient(90deg, var(--cct-fill) var(--cct-tip), var(--cct-well) var(--cct-tip));
  box-shadow: inset 0 1px 1px rgb(0 0 0 / 0.18);
}
.cctAtelier input[type='range']::-webkit-slider-thumb {
  appearance: none;
  -webkit-appearance: none;
  width: 16px;
  height: 16px;
  margin-top: -5px;
  border-radius: 50%;
  border: 1px solid color-mix(in srgb, var(--cct-accent) 38%, var(--cct-line));
  background: radial-gradient(circle at 35% 30%, #ffffff, #eef0f7 74%);
  box-shadow: 0 2px 6px rgb(0 0 0 / 0.28), 0 0 0 3px color-mix(in srgb, var(--cct-accent) 11%, transparent);
  transition: transform 0.15s ease, box-shadow 0.15s ease;
}
.cctAtelier input[type='range']:hover::-webkit-slider-thumb {
  transform: scale(1.12);
  box-shadow: 0 3px 8px rgb(0 0 0 / 0.30), 0 0 0 4px color-mix(in srgb, var(--cct-accent) 18%, transparent);
}
.cctAtelier input[type='range']:active::-webkit-slider-thumb {
  transform: scale(1.45, 1.08);
  background: radial-gradient(ellipse 68% 52% at 42% 12%, #fff, #fffa 50%, #ffffff29),
    color-mix(in srgb, var(--cct-fill) 22%, #ffffff85);
  box-shadow: inset 0 0 0 1px #ffffffb0, inset 0 -2px 3px #aaa4ff80, 0 3px 8px #16246140;
}
.cctAtelier input[type='range']:focus-visible { outline: none; }
.cctAtelier input[type='range']:focus-visible::-webkit-slider-thumb {
  box-shadow: 0 0 0 4px color-mix(in srgb, var(--cct-accent) 28%, transparent), 0 2px 6px rgb(0 0 0 / 0.28);
}
.cctAtelier input[type='range']::-moz-range-track {
  height: 6px;
  border-radius: 999px;
  background: var(--cct-well);
}
.cctAtelier input[type='range']::-moz-range-progress {
  height: 6px; border-radius: 999px; background: var(--cct-fill);
}
.cctAtelier input[type='range']::-moz-range-thumb {
  width: 15px;
  height: 15px;
  border-radius: 50%;
  border: 1px solid color-mix(in srgb, var(--cct-accent) 38%, var(--cct-line));
  background: #f7f8fc;
  box-shadow: 0 2px 6px rgb(0 0 0 / 0.28);
}
.cctAtelier .cctFlagRow {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 18px;
  padding: 4px 2px;
}
/* A stationary colour field makes blur, tint, radius and the moving rim
   visible against both smooth gradients and the fine curved lines. */
.cctGlassStage {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  padding: 23px clamp(16px, 7cqw, 48px);
  border-radius: 18px;
  background:
    radial-gradient(ellipse 38% 140% at 89% 8%, #ffcfed, transparent),
    radial-gradient(ellipse 65% 150% at 27% 120%, #78ddfa, transparent),
    linear-gradient(115deg, #adc0ff, #f2f4ff 40%, #ae9fff);
}
body[data-ds-dark-theme] .cctGlassStage {
  background:
    radial-gradient(ellipse 40% 130% at 83% 8%, #9d61bd, transparent),
    radial-gradient(ellipse 65% 140% at 22% 135%, #0875ae, transparent),
    linear-gradient(118deg, #0a345b, #182148 48%, #522c93);
}
.cctGlassStage::before {
  content: "";
  position: absolute; inset: 0; z-index: -1;
  background: repeating-radial-gradient(ellipse 87% 240% at 7% -98%, #ffffff78 0 1px, transparent 1.5px 10px);
  mask-image: linear-gradient(116deg, transparent 25%, #000 84%, transparent 105%);
}
.cctGlassSample {
  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
  min-height: 70px;
  gap: 6px 12px; padding: 14px 19px;
  font-size: 13px; font-weight: 600; letter-spacing: 0;
  color: var(--dsw-alias-label-primary);
  user-select: none;
}
.cctGlassSample > span { display: inline-flex; align-items: center; gap: 8px; }
.cctGlassSample > small { font-size: 12px; font-weight: 500; font-variant-numeric: tabular-nums; }
@media (prefers-reduced-motion: reduce) {
  .cctAtelier input[type='range']::-webkit-slider-thumb { transition: none; }
}
@media (forced-colors: active) {
  .cctAtelier .cctCheck input[type='checkbox'] { appearance: auto; }
  .cctAtelier .cctCheck input[type='checkbox']:checked::after { content: none; }
  .cctAtelier .cctSwitch[data-on='true'] { background: Highlight; forced-color-adjust: none; }
  .cctAtelier .cctSwitch[data-on='true']::after { background: HighlightText; }
  .cctAtelier input[type='range'] { appearance: auto; }
  .cctAtelier input[type='range']:focus-visible { outline: 2px solid Highlight; }
}
.cctAtelier .cctPresetRow { gap: 10px; }
.cctAtelier .cctPresetHint { font-size: 12px; line-height: 1.65; color: var(--dsw-alias-label-secondary); }
.cctAtelier .cctDiag {
  max-height: 220px;
  padding: 12px 14px;
  border-radius: 14px;
  border: 1px solid var(--cct-line);
  background: linear-gradient(180deg, color-mix(in srgb, var(--dsw-alias-bg-layer-2) 76%, transparent), color-mix(in srgb, var(--dsw-alias-bg-layer-2) 58%, var(--dsw-alias-bg-layer-1)));
  box-shadow: inset 0 2px 8px rgb(0 0 0 / 0.10);
  font-size: 10px;
  line-height: 1.65;
}

/* ---- Saved themes, palette studio, code/share ------------------------- */
.cctAtelier .cctLibList { gap: 8px; }
.cctAtelier .cctLibItem {
  gap: 9px;
  padding: 10px 12px;
  border-radius: 14px;
  border: 1px solid var(--cct-line);
  background: linear-gradient(120deg, color-mix(in srgb, var(--dsw-alias-bg-layer-2) 56%, transparent), color-mix(in srgb, var(--dsw-alias-bg-layer-1) 78%, transparent));
  box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.06);
  transition: border-color 0.18s ease, background 0.18s ease;
}
.cctAtelier .cctLibItem:hover { border-color: color-mix(in srgb, var(--cct-accent) 26%, var(--cct-line)); }
.cctAtelier .cctLibName { font-size: 13px; font-weight: 550; letter-spacing: -0.008em; }
.cctAtelier .cctVisualGrid { grid-template-columns: repeat(auto-fill, minmax(146px, 1fr)); gap: 10px; }
.cctAtelier .cctColorField {
  position: relative;
  padding: 9px 11px;
  border-radius: 13px;
  border: 1px solid var(--cct-line);
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 50%, transparent);
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: border-color 0.18s ease, background 0.18s ease, transform 0.18s ease;
}
.cctAtelier .cctColorField:hover {
  transform: translateY(-1px);
  border-color: color-mix(in srgb, var(--cct-accent) 32%, var(--cct-line));
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 62%, transparent);
}
.cctAtelier .cctColorField input[type='color'] {
  width: 36px;
  height: 30px;
  padding: 0;
  border: 1px solid rgb(255 255 255 / 0.18);
  border-radius: 9px;
  overflow: hidden;
  background: transparent;
  box-shadow: 0 3px 8px -4px rgb(0 0 0 / 0.35);
  cursor: pointer;
}
.cctAtelier .cctColorField input[type='color']::-webkit-color-swatch-wrapper { padding: 0; }
.cctAtelier .cctColorField input[type='color']::-webkit-color-swatch { border: none; border-radius: 8px; }
.cctAtelier .cctRow > input[type='color'] {
  width: 38px;
  height: 30px;
  padding: 0;
  border: 1px solid rgb(255 255 255 / 0.18);
  border-radius: 9px;
  overflow: hidden;
  background: transparent;
  box-shadow: 0 3px 8px -4px rgb(0 0 0 / 0.35);
}
.cctAtelier .cctShare { gap: 9px; }
.cctAtelier .cctShareCode {
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid var(--cct-line);
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 62%, transparent);
  color: var(--dsw-alias-label-secondary);
  font-size: 10.5px;
  line-height: 16px;
  box-shadow: inset 0 1px 2px rgb(0 0 0 / 0.08);
}
.cctAtelier .cctCallout {
  background:
    radial-gradient(100% 150% at 100% 0%, color-mix(in srgb, var(--cct-accent) 10%, transparent), transparent 62%),
    linear-gradient(150deg, color-mix(in srgb, var(--dsw-alias-bg-layer-1) 94%, transparent), color-mix(in srgb, var(--dsw-alias-bg-layer-1) 88%, var(--cct-accent) 4%));
  border-color: color-mix(in srgb, var(--cct-accent) 20%, var(--cct-line));
}
.cctAtelier .cctCallout > .cctTitle { font-size: 13.5px; }
.cctAtelier .cctMotionCard {
  flex-direction: row;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 16px;
}
.cctAtelier .cctMotionCard > .cctHint { flex: 1 1 320px; }

/* ---- Readability dashboard + token swatches --------------------------- */
.cctAtelier .cctAuditRow {
  grid-template-columns: 104px 1fr 62px;
  gap: 12px;
  padding: 6px 8px;
  border-radius: 9px;
  transition: background 0.16s ease;
}
.cctAtelier .cctAuditRow:hover { background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 38%, transparent); }
.cctAtelier .cctAuditName { font-size: 12px; font-weight: 500; }
.cctAtelier .cctAuditBar {
  height: 7px;
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 80%, var(--dsw-alias-bg-layer-1));
  box-shadow: inset 0 1px 2px rgb(0 0 0 / 0.14);
}
.cctAtelier .cctAuditFill { box-shadow: 0 0 8px -2px currentColor; }
.cctAtelier .cctAuditScore {
  padding: 2px 5px;
  border-radius: 7px;
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 46%, transparent);
  font-size: 10.5px;
  line-height: 16px;
  font-weight: 600;
  text-align: center;
}
.cctAtelier .cctAuditRow[data-verdict='fail'] .cctAuditScore { background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, transparent); }
.cctAtelier .cctBadge {
  gap: 6px;
  padding: 3px 10px;
  border-radius: 999px;
  font-size: 11px;
  line-height: 17px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 58%, transparent);
  border: 1px solid var(--cct-line);
  box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.07);
}
.cctAtelier .cctBadge::before { content: ''; width: 6px; height: 6px; border-radius: 50%; background: var(--dsw-alias-label-tertiary); }
.cctAtelier .cctBadge[data-tone='good'] {
  color: var(--dsw-alias-label-primary);
  background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 13%, var(--dsw-alias-bg-layer-1));
  border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 32%, transparent);
}
.cctAtelier .cctBadge[data-tone='good']::before { background: var(--dsw-alias-state-success-primary); box-shadow: 0 0 0 3px color-mix(in srgb, var(--dsw-alias-state-success-primary) 16%, transparent); }
.cctAtelier .cctBadge[data-tone='bad'] {
  color: var(--dsw-alias-label-primary);
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 12%, var(--dsw-alias-bg-layer-1));
  border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 32%, transparent);
}
.cctAtelier .cctBadge[data-tone='bad']::before { background: var(--dsw-alias-state-error-primary); box-shadow: 0 0 0 3px color-mix(in srgb, var(--dsw-alias-state-error-primary) 16%, transparent); }
.cctAtelier .cctSwatches { grid-template-columns: repeat(auto-fill, minmax(178px, 1fr)); gap: 10px; }
.cctAtelier .cctSwatch {
  gap: 10px;
  padding: 8px 10px;
  border-radius: 13px;
  border: 1px solid var(--cct-line);
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 48%, transparent);
  transition: border-color 0.16s ease, background 0.16s ease, transform 0.16s ease;
}
.cctAtelier .cctSwatch:hover {
  transform: translateY(-1px);
  border-color: color-mix(in srgb, var(--cct-accent) 26%, var(--cct-line));
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 62%, transparent);
}
.cctAtelier .cctChip {
  width: 28px;
  height: 28px;
  border-radius: 9px;
  border: 1px solid rgb(255 255 255 / 0.18);
  box-shadow: inset 0 1px 1px rgb(255 255 255 / 0.22), 0 3px 6px -3px rgb(0 0 0 / 0.32);
}
.cctAtelier .cctSwatchName { font-size: 11.5px; line-height: 16px; font-weight: 550; }
.cctAtelier .cctSwatchValue { font-size: 10px; line-height: 14px; }
.cctAtelier .cctWarnList { line-height: 1.7; padding-left: 20px; }
.cctAtelier .cctStatus {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  align-self: flex-start;
  padding: 5px 10px;
  border-radius: 999px;
  font-size: 11.5px;
  line-height: 17px;
  font-weight: 550;
  background: color-mix(in srgb, currentColor 9%, transparent);
}
.cctAtelier .cctStatus::before { content: ''; width: 6px; height: 6px; border-radius: 50%; background: currentColor; }

/* ---- Container-responsive studio --------------------------------------
   DSH Desktop opens Settings in an 824px modal: a 212px settings rail plus
   24px padding on both sides leaves this plugin only 564px. Media queries see
   the full monitor and would keep the wide layout, so the studio responds to
   its own inline size instead. <=760px is the real desktop settings layout. */
@container cct-studio (max-width: 760px) {
  .cctWorkspace { grid-template-columns: minmax(0, 1fr); gap: 15px; }
  .cctRail { top: 0; margin: 0 -2px; z-index: 6; }
  .cctNav {
    flex-direction: row;
    align-items: center;
    overflow-x: auto;
    padding: 5px;
    border-radius: 999px;
    scrollbar-width: none;
  }
  .cctNav::-webkit-scrollbar { display: none; }
  .cctNavItem {
    flex: none;
    gap: 0;
    padding: 7px 11px;
    border-radius: 999px;
    font-size: 12px;
    line-height: 17px;
    white-space: nowrap;
  }
  .cctNavItem:hover { transform: none; }
  .cctNavIndex { display: none; }
  .cctMain { gap: 28px; }
  .cctGroup { gap: 12px; scroll-margin-top: 48px; }
  .cctGroupHead { gap: 2px; padding: 0 2px; }
  .cctGroupEyebrow { font-size: 9px; line-height: 13px; }
  .cctGroupTitle { font-size: 19px; line-height: 26px; }
  .cctGroupHint { font-size: 12px; line-height: 1.62; }

  .cctHero { min-height: 166px; padding: 24px; border-radius: 24px; }
  .cctHeroMain { max-width: 91%; gap: 9px; }
  .cctHeroTitle { font-size: clamp(25px, 5.1cqw, 30px); letter-spacing: -0.032em; }
  .cctHeroSubtitle { max-width: 480px; font-size: 12.5px; line-height: 1.66; }
  .cctHeroArt { right: -80px; opacity: 0.42; transform: translateY(-50%) scale(0.9); }
  .cctHeroMeta { margin-top: 3px; gap: 6px; }
  .cctHeroBadge { padding: 5px 9px; font-size: 9.5px; }
  .cctHeroStatus, .cctHeroTokens { padding: 4px 9px; font-size: 10.5px; }

  /* Compact horizontal setting rows: glyph · copy · switch. */
  .cctQuickGrid { grid-template-columns: minmax(0, 1fr); gap: 9px; }
  .cctAtelier .cctMaster {
    align-items: center;
    min-height: 0;
    padding: 13px 14px;
    border-radius: 17px;
    gap: 12px;
  }
  .cctAtelier .cctMaster:hover { transform: translateY(-1px); }
  .cctAtelier .cctMasterText {
    flex: 1 1 auto;
    display: grid;
    grid-template-columns: 32px minmax(0, 1fr);
    grid-template-areas: 'icon title' 'icon hint';
    column-gap: 11px;
    row-gap: 2px;
    align-items: center;
  }
  .cctMasterIcon { grid-area: icon; margin-bottom: 0; }
  .cctAtelier .cctMasterTitle { grid-area: title; font-size: 13px; line-height: 19px; }
  .cctAtelier .cctMasterHint { grid-area: hint; font-size: 11px; line-height: 1.56; }

  .cctAtelier .cctCard { gap: 12px; padding: 18px; border-radius: 20px; }
  .cctAtelier .cctCard > .cctTitle { font-size: 15px; line-height: 22px; }
  .cctAtelier .cctHint { font-size: 12px; line-height: 1.66; }
  .cctAtelier .cctButton { min-height: 32px; padding: 6px 12px; font-size: 12px; }
  .cctAtelier .cctSelect { min-height: 32px; padding: 6px 10px; font-size: 12px; }
  .cctAtelier .cctInputSmall { padding: 7px 11px; font-size: 11.5px; }
  .cctAtelier input[type='search'].cctInputSmall { padding: 9px 14px; font-size: 12px; }
  .cctAtelier .cctInput { min-height: 208px; padding: 14px 15px; border-radius: 14px; }
  .cctAtelier .cctCheckGrid { grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 7px 8px; }
  .cctAtelier .cctCheckGrid .cctCheck { padding: 8px 10px; font-size: 12px; }
  .cctAtelier .cctColorField { padding: 8px 9px; gap: 8px; font-size: 11.5px; }
  .cctAtelier .cctColorField input[type='color'] { width: 32px; height: 28px; border-radius: 8px; }
  .cctAtelier .cctVisualGrid { grid-template-columns: repeat(auto-fill, minmax(128px, 1fr)); gap: 8px; }

  .cctAtelier .cctGallery { grid-template-columns: repeat(auto-fill, minmax(112px, 1fr)); gap: 9px; }
  .cctAtelier .cctTileSwatch { height: 56px; }
  .cctAtelier .cctTileLabel { padding: 8px 10px 9px; font-size: 11.5px; line-height: 16px; }
  .cctAtelier .cctLiveGrid { grid-template-columns: repeat(auto-fill, minmax(102px, 1fr)); gap: 8px; }
  .cctAtelier .cctSceneSwatch { height: 52px; }

  /* Two-line sliders keep the long wallpaper workbench scannable in 564px. */
  .cctAtelier .cctCard > .cctSliderRow {
    grid-template-columns: minmax(0, 1fr) 92px 56px;
    grid-template-areas: 'label select value' 'range range range';
    gap: 6px 9px;
    padding: 8px 9px;
  }
  .cctAtelier .cctSliderLabel { font-size: 12px; }
  .cctAtelier .cctStepSelect { font-size: 12px; padding: 3px 6px; }
  .cctAtelier .cctSliderValue { padding: 2px 5px; font-size: 11.5px; }
  .cctAtelier .cctCard > .cctSliderRow > input[type='range'] { width: 100%; }
  .cctAtelier .cctPresetRow { gap: 8px; }
  .cctAtelier .cctFlagRow { gap: 8px 16px; }
  .cctAtelier .cctMotionCard { align-items: flex-start; gap: 6px; }
  .cctAtelier .cctMotionCard > .cctHint { flex: 1 1 auto; }

  .cctAtelier .cctAuditRow { grid-template-columns: 88px 1fr 54px; gap: 8px; padding: 5px 4px; }
  .cctAtelier .cctAuditName { font-size: 11.5px; }
  .cctAtelier .cctSwatches { grid-template-columns: repeat(auto-fill, minmax(156px, 1fr)); gap: 8px; }
  .cctAtelier .cctSwatch { padding: 7px 8px; gap: 8px; }
  .cctAtelier .cctChip { width: 25px; height: 25px; border-radius: 8px; }
}
@container cct-studio (max-width: 440px) {
  .cctHero { min-height: 158px; padding: 21px; border-radius: 22px; }
  .cctHeroMain { max-width: 100%; }
  .cctHeroTitle { font-size: 25px; }
  .cctHeroArt { right: -112px; opacity: 0.30; }
  .cctGroupTitle { font-size: 18px; }
  .cctAtelier .cctCard { padding: 16px; border-radius: 18px; }
  .cctAtelier .cctGallery { grid-template-columns: repeat(auto-fill, minmax(104px, 1fr)); gap: 8px; }
  .cctAtelier .cctCard > .cctSliderRow {
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-areas: 'label value' 'range range' 'select select';
    gap: 6px 9px;
    padding: 8px 9px;
  }
  .cctAtelier .cctCard > .cctSliderRow > .cctStepSelect { max-width: 160px; justify-self: start; }
  .cctAtelier .cctCheckGrid { grid-template-columns: minmax(0, 1fr); }
  .cctAtelier .cctSwatches { grid-template-columns: repeat(auto-fill, minmax(146px, 1fr)); }
  .cctAtelier .cctAuditRow { grid-template-columns: 78px 1fr 52px; gap: 7px; }
}
@media (prefers-reduced-motion: reduce) {
  .cctAtelier *,
  .cctAtelier *::before,
  .cctAtelier *::after { animation: none !important; transition: none !important; }
  .cctAtelier .cctMaster:hover,
  .cctAtelier .cctTile:hover,
  .cctAtelier .cctButton:hover:not(:disabled),
  .cctAtelier .cctColorField:hover,
  .cctAtelier .cctSwatch:hover { transform: none; }
}
`;

    // ---------------------------------------------------------------------
    // Pointer-driven liquid glass
    // ---------------------------------------------------------------------

    /**
     * Pointer-driven specular light for the composer glass.
     *
     * Architecture follows the highest-star, production implementations:
     *   - Px-asen/Twilight_Echo (424★, real Electron app): a low-frequency
     *     `pointerover/pointerout` pair stays resident; the high-frequency
     *     `pointermove` is attached only while the pointer is over the card.
     *     Frames are coalesced (latest-wins) and capped at ~32ms so a blurred,
     *     moving light never starves scrolling.
     *   - educlopez/smoothui (1046★): only the LIGHT moves, with a critically
     *     damped spring; the element itself never scales (scaling it squeezed
     *     the whole page — the user's exact complaint).
     *   - Google's interactive-content-reveal guide: never transition position
     *     variables, only an intensity variable, and `pointer-events: none`.
     *
     * Isolation guarantees: passive listeners, never `preventDefault` /
     * `stopPropagation`; only `[data-composer-card]` is written to; no child
     * nodes, no global variables; fully removed on disable/dispose.
     *
     * @returns `{ enable, disable }`.
     */
    function createPointerGlass(boundary = null) {
      const SELECTOR = boundary ? '.cctGlassSample' : '[data-composer-card]';
      let enabled = false;
      let moveAttached = false;
      let frame = 0;
      let pending = null;
      let card = null;
      let rect = null;
      let observer = null;
      let boundaryAttached = false;
      // Only the light layer moves. Custom performance mode can still cap its
      // updates, while Balanced and Fine follow the display's animation frames.
      let intervalMs = 0;
      let pressEnabled = false;
      let pressMotion = null;
      let lastFlush = 0;
      let timer = 0;
      const now = () => (typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now() : Date.now());

      const mq = (q) => (typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia(q) : null);
      const reduceMQ = mq('(prefers-reduced-motion: reduce), (prefers-reduced-transparency: reduce), (forced-colors: active)');
      const isStatic = () => reduceMQ?.matches === true;

      const doc = typeof document === 'undefined' ? null : document;
      const area = boundary ?? doc;
      const win = typeof window === 'undefined' ? null : window;
      const canListen = doc !== null && win !== null
        && typeof doc.addEventListener === 'function'
        && typeof win.addEventListener === 'function'
        && typeof doc.removeEventListener === 'function'
        && typeof win.removeEventListener === 'function';

      const write = (vars) => {
        if (card === null) return;
        const style = card.style;
        for (const [name, value] of Object.entries(vars)) {
          // Skip writes when the coalesced coordinates are unchanged.
          if (style.getPropertyValue(name) !== value) style.setProperty(name, value);
        }
      };

      const reset = () => {
        if (card !== null) write(restingGlassVars());
        observer?.disconnect();
        observer = null;
        card = null;
        rect = null;
        pending = null;
        if (frame !== 0 && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(frame);
        frame = 0;
        if (timer !== 0 && typeof clearTimeout === 'function') clearTimeout(timer);
        timer = 0;
        detachMove();
      };

      // A `pointerover` arriving without a preceding `pointerenter` still
      // arms the card; `pointerout` with a null relatedTarget (common when
      // leaving the window / Electron chrome) is treated as a real leave.
      const canTrack = event => event.pointerType !== 'touch';

      const flush = () => {
        frame = 0;
        if (timer !== 0 && typeof clearTimeout === 'function') clearTimeout(timer);
        timer = 0;
        // B3: re-arming a frame when the pointer already left keeps an
        // unnecessary rAF alive for every drag across the window.
        const event = pending;
        pending = null;
        if (event === null || card === null) return;
        if (isStatic() || !card.isConnected) { reset(); return; }
        rect ??= card.getBoundingClientRect();
        lastFlush = now();
        write(pointerGlassVars(event, rect, { elasticShift: 6 }));
      };

      const onMove = (event) => {
        if (!enabled || card === null || !canTrack(event)) return;
        pending = { clientX: event.clientX, clientY: event.clientY };
        if (intervalMs <= 0) {
          if (frame === 0 && typeof requestAnimationFrame === 'function') {
            frame = requestAnimationFrame(flush);
          }
          return;
        }
        // Throttled path: at most one repaint per intervalMs. A trailing timer
        // guarantees the LAST pointer position is still flushed after a burst.
        const elapsed = now() - lastFlush;
        if (elapsed >= intervalMs) {
          if (frame === 0 && typeof requestAnimationFrame === 'function') {
            frame = requestAnimationFrame(flush);
          }
        } else if (timer === 0 && typeof setTimeout === 'function') {
          timer = setTimeout(() => {
            timer = 0;
            if (frame === 0 && typeof requestAnimationFrame === 'function') {
              frame = requestAnimationFrame(flush);
            }
          }, Math.max(0, intervalMs - elapsed));
        }
      };

      const resolveCard = (target) => (
        typeof Element !== 'undefined' && target instanceof Element
          ? target.closest(SELECTOR) : null
      );

      const onOver = (event) => {
        if (!enabled || !canTrack(event) || isStatic()) return;
        const next = resolveCard(event.target);
        if (next === null) return;
        if (next !== card) {
          reset();
          card = next;
          rect = next.getBoundingClientRect();      // measured ONCE on enter
          // A multiline draft or attachment can resize the card without a
          // window resize. Only observe the currently hovered surface.
          if (typeof ResizeObserver === 'function') {
            observer = new ResizeObserver(invalidateRect);
            observer.observe(next);
          }
        }
        attachMove();
        onMove(event);                              // no first-frame delay
      };

      const onOut = (event) => {
        if (!enabled || !canTrack(event)) return;
        const from = resolveCard(event.target);
        const to = resolveCard(event.relatedTarget);
        if (from === to) return;                    // moving between children
        if (to === null && from !== null) {
          // Synchronous cleanup — a fast pass must not leave a stale highlight.
          reset();
        }
      };

      const onPress = (event) => {
        if (!pressEnabled || isStatic() || event.button !== 0 || event.isPrimary === false) return;
        const target = event.target;
        const pressed = resolveCard(target);
        if (pressed === null || pressed.matches('[data-error], [aria-invalid="true"], [data-dragging], [class*="_cardWorkspaceTrigger"]')
          || target.closest(':disabled, [aria-disabled="true"]') || typeof pressed.animate !== 'function') return;
        pressMotion?.cancel();
        const bounds = pressed.getBoundingClientRect();
        const position = pointerGlassVars(event, bounds, { elasticShift: 0 });
        const reach = Math.round(Math.max(155, Math.min(300, bounds.width * 0.38)));
        // The animated properties are inherited by the inner light layer.
        // Neither resizing nor applying a filter to the interactive card is needed.
        const keyframe = (offset, size, alpha, scale) => ({
          offset, '--glass-ripple-size': `${size}px`, '--glass-ripple-alpha': alpha,
          '--glass-light-scale': scale, '--glass-press-x': position['--glass-x'],
          '--glass-press-y': position['--glass-y'],
        });
        const animation = pressed.animate([
          keyframe(0, 12, 0.54, 0.96),
          keyframe(0.19, 48, 1, 0.985),
          keyframe(0.42, Math.round(reach * 0.61), 0.74, 1),
          keyframe(0.63, Math.round(reach * 0.83), 0.45, 0.996),
          keyframe(1, reach, 0, 1),
        ], { duration: 460, easing: 'cubic-bezier(0.18, 0.62, 0.32, 1)' });
        pressMotion = animation;
        animation.onfinish = () => { if (pressMotion === animation) pressMotion = null; };
      };

      const invalidateRect = () => { rect = null; };
      const onWindowBlur = () => { if (card !== null) reset(); pressMotion?.cancel(); pressMotion = null; };
      const onVisibility = () => { if (doc?.visibilityState === 'hidden') onWindowBlur(); };

      function attachMove() {
        if (moveAttached || !canListen) return;
        win.addEventListener('pointermove', onMove, { capture: true, passive: true });
        moveAttached = true;
      }
      function detachMove() {
        if (!moveAttached) return;
        win.removeEventListener('pointermove', onMove, true);
        moveAttached = false;
      }

      const attachBoundary = () => {
        if (!canListen || boundaryAttached) return;
        area.addEventListener('pointerover', onOver, { capture: true, passive: true });
        area.addEventListener('pointerout', onOut, { capture: true, passive: true });
        area.addEventListener('pointerdown', onPress, { capture: true, passive: true });
        win.addEventListener('blur', onWindowBlur);
        reduceMQ?.addEventListener?.('change', onWindowBlur);
        doc.addEventListener('visibilitychange', onVisibility);
        win.addEventListener('resize', invalidateRect, { passive: true });
        doc.addEventListener('scroll', invalidateRect, { capture: true, passive: true });
        boundaryAttached = true;
      };
      const detachBoundary = () => {
        if (!canListen || !boundaryAttached) return;
        area.removeEventListener('pointerover', onOver, true);
        area.removeEventListener('pointerout', onOut, true);
        area.removeEventListener('pointerdown', onPress, true);
        win.removeEventListener('blur', onWindowBlur);
        reduceMQ?.removeEventListener?.('change', onWindowBlur);
        doc.removeEventListener('visibilitychange', onVisibility);
        win.removeEventListener('resize', invalidateRect);
        doc.removeEventListener('scroll', invalidateRect, { capture: true });
        boundaryAttached = false;
      };

      return {
        /** @param ms - minimum interval between light updates, or zero for rAF only. */
        enable(ms = 0, water = false) {
          intervalMs = Number.isFinite(ms) && ms > 0 ? ms : 0;
          pressEnabled = water;
          if (!water) pressMotion?.cancel();
          if (enabled || !canListen) return;
          enabled = true;
          attachBoundary();
        },
        disable() {
          if (!enabled) return;
          enabled = false;
          pressMotion?.cancel();
          pressMotion = null;
          reset();
          detachBoundary();
        },
      };
    }
    /** Show the actual material, including the Lite and accessibility paths,
     * even before glass is enabled on the live composer. */
    function GlassPreview({ backdrop, t }) {
      const ref = React.useRef(null);
      const lite = isLiteGlass(backdrop);
      const water = !backdrop.performance && backdrop.refract > 0;
      const blur = backdrop.performance ? Math.min(backdrop.glassBlur, 8) : backdrop.glassBlur;
      useEffect(() => {
        if (lite || !ref.current) return;
        const tracker = createPointerGlass(ref.current);
        tracker.enable(backdrop.performance ? 32 : 0, water);
        return () => tracker.disable();
      }, [lite, backdrop.performance, water]);
      return h('div', { className: 'cctGlassStage' },
        h('style', null, buildGlassCss(backdrop, true)),
        h('div', { className: 'cctGlassSample', ref },
          h('span', null,
            h('svg', { width: 18, height: 18, viewBox: '0 0 20 20', fill: 'none', 'aria-hidden': true },
              h('circle', { cx: 8, cy: 12, r: 6, stroke: 'currentColor', strokeWidth: 1.5 }),
              h('circle', { cx: 12, cy: 8, r: 6, stroke: 'currentColor', strokeWidth: 1.5, opacity: 0.65 })),
            t('bg.glassPreview')),
          h('small', null, `${backdrop.glassOpacity}% · ${blur} px`)));
    }

    // ---------------------------------------------------------------------
    // Optional interface motion
    // ---------------------------------------------------------------------

    const MOTION_CSS = `
@media (prefers-reduced-motion: no-preference) {
  body[${MOTION_ATTR}] :is(.cctButton, [data-composer-card] button):not(:disabled, [aria-disabled="true"]) {
    transition: translate 140ms ease-out, opacity 140ms ease-out,
      background-color 140ms ease-out, border-color 140ms ease-out, color 140ms ease-out;
  }
  body[${MOTION_ATTR}] :is(.cctButton, [data-composer-card] button):active:not(:disabled, [aria-disabled="true"]) {
    translate: 0 1px;
    opacity: 0.82;
    transition-duration: 75ms;
  }
  body[${MOTION_ATTR}] .cctStatus { animation: dsh-custom-theme-enter 160ms ease-out; }
  @keyframes dsh-custom-theme-enter { from { opacity: 0; translate: 0 3px; } }
}
@media (prefers-reduced-motion: no-preference) and (hover: hover) and (pointer: fine) {
  body[${MOTION_ATTR}] [data-composer-card] button:hover:not(:active, :disabled, [aria-disabled="true"]) {
    translate: 0 -1px;
  }
}
@media (prefers-reduced-motion: no-preference) and (forced-colors: none) {
  ${FADE_STEPS.map((opacity, index) => `body[${MOTION_ATTR}] :is(${STREAM_SELECTOR}, ${STREAM_SELECTOR} *)::highlight(dsh-custom-theme-stream-${index}) {
    color: color-mix(in srgb, currentColor ${opacity}%, transparent);
  }`).join('\n')}
}
`;

    /** Fade newly committed text in place, with no extra nodes or layout reads. */
    function observeStreamReveal(doc, win) {
      const registry = win.CSS?.highlights;
      if (!registry || typeof win.Highlight !== 'function' || typeof win.StaticRange !== 'function'
        || typeof win.MutationObserver !== 'function' || typeof win.matchMedia !== 'function') return () => {};

      const preference = win.matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)');
      const names = FADE_STEPS.map((_, index) => `dsh-custom-theme-stream-${index}`);
      const streams = new Map();
      const dirty = new Set();
      const textLimit = 24_000;
      const duration = names.length * FADE_STEP_MS;
      let timer = null;

      function paint() {
        if (timer !== null) win.clearTimeout(timer);
        timer = null;
        const now = win.performance.now();
        const buckets = names.map(() => []);
        let nextPaint = Infinity;
        for (const [root, stream] of streams) {
          if (!root.isConnected || !root.matches(STREAM_SELECTOR)) {
            streams.delete(root);
            continue;
          }
          if (dirty.has(root)) {
            const text = root.textContent;
            const previous = stream.text;
            if (text.length <= textLimit && previous !== null && text.startsWith(previous)) {
              if (text.length > previous.length) stream.spans.push({
                start: previous.length, end: text.length, time: now,
              });
            } else {
              stream.spans = [];
              // A streaming paragraph can precede an existing Markdown block.
              // Highlight an insertion there while skipping true rewrites.
              if (previous !== null && text.length <= textLimit && text.length > previous.length) {
                let start = 0;
                while (start < previous.length && text[start] === previous[start]) start++;
                if (text.endsWith(previous.slice(start))) stream.spans.push({
                  start, end: start + text.length - previous.length, time: now,
                });
              }
            }
            stream.text = text.length <= textLimit ? text : null;
            stream.ranges = [];
          }
          stream.spans = stream.spans.filter(span => now - span.time < duration);
          if (stream.spans.length === 0) {
            stream.ranges = [];
            continue;
          }

          if (dirty.has(root)) {
            const walker = doc.createTreeWalker(root, win.NodeFilter.SHOW_TEXT);
            let offset = 0;
            let first = 0;
            for (let node = walker.nextNode(); node && first < stream.spans.length; node = walker.nextNode()) {
              const end = offset + node.length;
              while (first < stream.spans.length && stream.spans[first].end <= offset) first++;
              for (let index = first; index < stream.spans.length && stream.spans[index].start < end; index++) {
                const span = stream.spans[index];
                if (span.end <= offset || end === offset
                  || node.parentElement?.closest('pre, code, button, [aria-hidden="true"]')) continue;
                stream.ranges.push({ time: span.time, range: new win.StaticRange({
                  startContainer: node, endContainer: node,
                  startOffset: Math.max(0, span.start - offset), endOffset: Math.min(node.length, span.end - offset),
                }) });
              }
              offset = end;
            }
          }
          stream.ranges = stream.ranges.filter(({ time }) => now - time < duration);
          for (const { time, range } of stream.ranges) {
            const age = now - time;
            buckets[Math.floor(age / FADE_STEP_MS)].push(range);
            nextPaint = Math.min(nextPaint, FADE_STEP_MS - age % FADE_STEP_MS);
          }
        }
        dirty.clear();
        for (const [index, ranges] of buckets.entries()) {
          if (ranges.length) registry.set(names[index], new win.Highlight(...ranges));
          else registry.delete(names[index]);
        }
        if (nextPaint !== Infinity) timer = win.setTimeout(paint, nextPaint);
      }

      function track(root, animate) {
        if (!streams.has(root)) {
          const text = animate ? '' : root.textContent;
          streams.set(root, { text: text.length <= textLimit ? text : null, spans: [], ranges: [] });
        }
        if (animate) dirty.add(root);
      }

      const observer = new win.MutationObserver(records => {
        let changed = false;
        for (const record of records) {
          const target = record.target.nodeType === 1 ? record.target : record.target.parentElement;
          const root = target?.closest(STREAM_SELECTOR);
          if (root) track(root, true);
          if (record.type === 'attributes' || (streams.size && record.removedNodes.length)) changed = true;
          if (root || record.type !== 'childList') continue;
          for (const node of record.addedNodes) {
            if (node.nodeType !== 1) continue;
            if (node.matches(STREAM_SELECTOR)) track(node, true);
            for (const child of node.querySelectorAll(STREAM_SELECTOR)) track(child, true);
          }
        }
        // Mutation observers run before the next paint. Register the new tone
        // now so a fresh letter cannot flash at full contrast before fading in.
        if (changed || dirty.size) paint();
      });

      function sync() {
        observer.disconnect();
        if (timer !== null) win.clearTimeout(timer);
        timer = null;
        streams.clear();
        dirty.clear();
        for (const name of names) registry.delete(name);
        if (preference.matches || doc.hidden) return;
        for (const root of doc.body.querySelectorAll(STREAM_SELECTOR)) track(root, false);
        observer.observe(doc.body, { subtree: true, childList: true, characterData: true,
          attributes: true, attributeFilter: ['data-streaming'] });
      }

      preference.addEventListener('change', sync);
      doc.addEventListener('visibilitychange', sync);
      sync();
      return () => {
        observer.disconnect();
        if (timer !== null) win.clearTimeout(timer);
        preference.removeEventListener('change', sync);
        doc.removeEventListener('visibilitychange', sync);
        for (const name of names) registry.delete(name);
      };
    }

    // ---------------------------------------------------------------------
    // Theme controller
    // ---------------------------------------------------------------------

    /**
     * Owns the one override layer this plugin stacks on the active theme.
     *
     * Exactly one layer exists at a time, under one fixed source, so re-applying
     * replaces it instead of piling layers up. Every mutation re-derives the
     * token map and re-stacks the layer; listeners re-render the settings page.
     *
     * @param resolveTheme - returns the live `ctx.theme` service.
     */
    function createController(resolveTheme) {
      const listeners = new Set();
      const pointerGlass = createPointerGlass();
      let state = loadSaved();
      let disposer = null;
      let lastCount = 0;
      let dom = { style: null, layer: null, media: null, mediaKey: '' };
      let disposed = false;
      let captionFill = null;
      let captionDrag = null;

      /** Detect hardware/engine tier for automatic device adaptation across Windows/macOS/Web. */
      const deviceProfile = (() => {
        const nav = typeof navigator !== 'undefined' ? navigator : null;
        const cores = typeof nav?.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : 8;
        const mem = typeof nav?.deviceMemory === 'number' ? nav.deviceMemory : 8;
        const lowPower = cores <= 4 || mem <= 4;
        const platform = typeof document !== 'undefined'
          ? (document.documentElement?.getAttribute?.('data-platform')
            ?? (document.documentElement?.hasAttribute?.('data-windows-titlebar') ? 'win32' : 'web'))
          : 'node';
        return { lowPower, maxShaderDpr: lowPower ? 1.0 : 1.5, platform };
      })();
      // Query the media list once and follow its change event. Calling
      // window.matchMedia() from every animation frame creates a fresh
      // MediaQueryList at display refresh even though the preference rarely
      // changes.
      const reducedMotionQuery = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
      let reducedMotion = reducedMotionQuery?.matches === true;
      let detachReducedMotion = () => {};
      let detachShaderVisibility = () => {};
      let stopMotion = null;

      const applyMotion = () => {
        if (!state.motion) {
          stopMotion?.();
          stopMotion = null;
          return;
        }
        if (stopMotion !== null || !document.body) return;
        const body = document.body;
        const style = document.createElement('style');
        style.dataset.plugin = PLUGIN_ID;
        style.dataset.pluginCss = `${PLUGIN_ID}/motion`;
        style.textContent = MOTION_CSS;
        document.head.appendChild(style);
        body.setAttribute(MOTION_ATTR, '');
        const stopReveal = observeStreamReveal(document, window);
        stopMotion = () => {
          stopReveal();
          body.removeAttribute(MOTION_ATTR);
          style.remove();
        };
      };

      const emit = () => {
        if (disposed) return;
        for (const listener of listeners) listener();
      };

      // -------------------------------------------------------------------
      // GPU shader wallpaper
      // -------------------------------------------------------------------

      // The rAF loop and its renderer live outside `state` because they are
      // hardware resources, not settings. `shaderScene` is the id currently
      // rendering, so a scene change is detectable without re-reading the DOM.
      let shaderRenderer = null;
      let shaderScene = '';
      let shaderFrame = 0;
      let shaderLast = Number.NaN;
      let shaderStarted = 0;
      let shaderCanvas = null;
      let activeObjectUrl = null;
      let activePrimaryRgb = null;
      let themeAttrObserver = null;

      /** Watch `body[data-ds-dark-theme]` so `darkSource` swaps live when toggling light/dark. */
      const syncThemeAttrObserver = () => {
        const needsWatch = !disposed && state.backdrop.enabled === true
          && state.backdrop.kind !== 'live'
          && typeof state.backdrop.darkSource === 'string'
          && state.backdrop.darkSource !== '';
        if (!needsWatch) {
          if (themeAttrObserver !== null) { themeAttrObserver.disconnect(); themeAttrObserver = null; }
          return;
        }
        if (themeAttrObserver !== null || typeof MutationObserver !== 'function'
          || typeof document === 'undefined' || !document.body) return;
        themeAttrObserver = new MutationObserver(() => {
          if (!disposed) applyDom();
        });
        try {
          themeAttrObserver.observe(document.body, { attributes: true, attributeFilter: ['data-ds-dark-theme'] });
        } catch {
          themeAttrObserver = null;
        }
      };

      /** Revoke any session blob URL created from IndexedDB media. */
      const revokeObjectUrl = () => {
        if (activeObjectUrl !== null) {
          try { URL.revokeObjectURL(activeObjectUrl); } catch { /* noop */ }
          activeObjectUrl = null;
        }
      };

      /** Resolve effective backdrop for the current light/dark mode (`darkSource` override). */
      const effectiveBackdrop = (bd) => {
        if (bd.kind !== 'live' && typeof bd.darkSource === 'string' && bd.darkSource !== ''
          && typeof document !== 'undefined' && document.body?.hasAttribute?.('data-ds-dark-theme')) {
          return { ...bd, source: bd.darkSource };
        }
        return bd;
      };

      /** Cached OS reduced-motion preference, kept current by its change event. */
      const wantsReducedMotion = () => reducedMotion;

      /** Mark the CSS fallback as covered (or uncovered) by the live GL canvas. */
      const setShaderActive = (active, canvas = shaderCanvas) => {
        const host = canvas?.parentElement;
        if (host === null || host === undefined) return;
        if (active) host.setAttribute(SHADER_ACTIVE_ATTR, 'true');
        else host.removeAttribute(SHADER_ACTIVE_ATTR);
      };

      /** Stop the loop and release the GL context. Safe to call repeatedly. */
      const stopShader = () => {
        if (shaderFrame !== 0) {
          try { window.cancelAnimationFrame(shaderFrame); } catch { /* noop */ }
        }
        shaderFrame = 0;
        shaderLast = Number.NaN;
        if (shaderRenderer !== null) {
          setShaderActive(false);
          shaderRenderer.dispose();
          shaderRenderer = null;
        }
        shaderScene = '';
        shaderCanvas = null;
      };

      /**
       * One frame.
       *
       * Re-evaluates every pause condition per frame rather than caching: the
       * window can be hidden, the theme paused, or reduced-motion toggled at any
       * time, and a wallpaper that keeps shading a hidden window is a battery
       * bug that is hard to attribute later.
       */
      const shaderTick = (timestamp) => {
        shaderFrame = 0;
        if (shaderRenderer === null || disposed) return;
        const decision = frameDecision({
          enabled: state.backdrop.enabled === true && state.backdrop.kind === 'live',
          hidden: typeof document !== 'undefined' && document.hidden === true,
          reducedMotion: wantsReducedMotion(),
          contextLost: shaderRenderer.isLost === true,
        });
        // Hidden, reduced-motion and context-loss are wake-up driven: keep no
        // idle rAF chain alive, resumeShader() re-arms it when the condition
        // clears. The visibility listener also cancels a pending frame when
        // hidden, so a suspended callback cannot leave the loop stuck.
        if (decision.render !== true) return;
        if (!shouldDrawFrame(shaderLast, timestamp)) {
          // Not this frame, but keep the loop alive.
          shaderFrame = window.requestAnimationFrame(shaderTick);
          return;
        }
        shaderLast = timestamp;
        const seconds = (timestamp - shaderStarted) / 1000;
        const bd = state.backdrop;
        const tint = bd.liveFollowTheme === true ? activePrimaryRgb : null;
        try {
          shaderRenderer.frame(seconds, (bd.liveSpeed ?? 100) / 100, (bd.liveIntensity ?? 100) / 100, tint);
        } catch {
          // A driver throwing mid-frame leaves nothing usable; drop to the CSS
          // backing scene, which is already painted underneath.
          stopShader();
          return;
        }
        shaderFrame = window.requestAnimationFrame(shaderTick);
      };

      /** Re-arm the draw loop after a pause, unless a pause condition still holds. */
      const resumeShader = () => {
        if (disposed || shaderRenderer === null || shaderRenderer.isLost === true) return;
        if (reducedMotion || (typeof document !== 'undefined' && document.hidden === true)) return;
        if (shaderFrame !== 0 || typeof window === 'undefined'
          || typeof window.requestAnimationFrame !== 'function') return;
        shaderLast = Number.NaN;
        shaderFrame = window.requestAnimationFrame(shaderTick);
      };

      const onShaderMotionPreference = () => {
        const next = reducedMotionQuery?.matches === true;
        if (next === reducedMotion) return;
        reducedMotion = next;
        if (!reducedMotion) resumeShader();
      };
      const onShaderVisibility = () => {
        if (typeof document === 'undefined') return;
        if (document.hidden === true) {
          if (shaderFrame !== 0 && typeof window !== 'undefined'
            && typeof window.cancelAnimationFrame === 'function') {
            try { window.cancelAnimationFrame(shaderFrame); } catch { /* already gone */ }
          }
          shaderFrame = 0;
          return;
        }
        resumeShader();
      };
      if (reducedMotionQuery !== null) {
        if (typeof reducedMotionQuery.addEventListener === 'function') {
          reducedMotionQuery.addEventListener('change', onShaderMotionPreference);
          detachReducedMotion = () => reducedMotionQuery.removeEventListener('change', onShaderMotionPreference);
        } else if (typeof reducedMotionQuery.addListener === 'function') {
          reducedMotionQuery.addListener(onShaderMotionPreference);
          detachReducedMotion = () => reducedMotionQuery.removeListener(onShaderMotionPreference);
        }
      }
      if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
        document.addEventListener('visibilitychange', onShaderVisibility);
        detachShaderVisibility = () => document.removeEventListener('visibilitychange', onShaderVisibility);
      }

      /**
       * Mount, resize or tear down the GPU canvas for the current scene.
       *
       * `liveSize` is the last layout size, so a resize does not have to come
       * from a ResizeObserver.
       */
      const syncShader = (host, sceneId) => {
        if (host === null || host === undefined || typeof window === 'undefined'
          || typeof window.requestAnimationFrame !== 'function') {
          stopShader();
          return 'unavailable';
        }
        if (shaderRenderer !== null && shaderScene === sceneId) return 'running';

        stopShader();
        const canvas = document.createElement('canvas');
        canvas.className = 'dsh-shader-canvas';
        canvas.setAttribute('aria-hidden', 'true');
        canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;';
        const rect = typeof host.getBoundingClientRect === 'function' ? host.getBoundingClientRect() : null;
        const size = renderSizeFor(
          rect?.width ?? window.innerWidth ?? 1,
          rect?.height ?? window.innerHeight ?? 1,
          window.devicePixelRatio,
          deviceProfile.maxShaderDpr,
        );
        canvas.width = size.width;
        canvas.height = size.height;

        // A lost context is not fatal: Chromium may restore it, and until then
        // the CSS backing scene shows. Releasing on `lost` also frees the
        // budget slot so another canvas can take it.
        canvas.addEventListener('webglcontextlost', (event) => {
          event.preventDefault();
          shaderRenderer?.markLost();
          if (shaderCanvas === canvas) setShaderActive(false, canvas);
        });
        canvas.addEventListener('webglcontextrestored', () => {
          shaderRenderer?.markRestored();
          if (shaderRenderer?.isLost !== true && shaderCanvas === canvas) {
            setShaderActive(true, canvas);
            resumeShader();
          }
        });

        const renderer = createShaderRenderer(canvas, sceneId);
        if (renderer.ok !== true) return renderer.reason ?? 'failed';

        host.appendChild(canvas);
        shaderRenderer = renderer;
        shaderScene = sceneId;
        shaderCanvas = canvas;
        setShaderActive(true, canvas);
        shaderStarted = typeof performance !== 'undefined' && typeof performance.now === 'function'
          ? performance.now()
          : Date.now();
        shaderLast = Number.NaN;
        shaderFrame = window.requestAnimationFrame(shaderTick);
        return 'running';
      };

      /** Resize the shader canvas to its host without restarting the scene. */
      const resizeShader = () => {
        if (shaderRenderer === null || shaderCanvas === null) return;
        const host = shaderCanvas.parentElement;
        if (host === null || host === undefined || typeof host.getBoundingClientRect !== 'function') return;
        const rect = host.getBoundingClientRect();
        if (rect.width < 1 || rect.height < 1) return;
        const size = renderSizeFor(rect.width, rect.height, window.devicePixelRatio, deviceProfile.maxShaderDpr);
        shaderRenderer.resize(size.width, size.height);
      };

      /** Drop the current token layer; a no-op when none is stacked. */
      const clear = () => {
        try {
          if (typeof disposer === 'function') disposer();
        } finally {
          disposer = null;
          lastCount = 0;
        }
      };

      /** Remove every DOM node this plugin created for the wallpaper. */
      const teardownDom = () => {
        // Release the GL context first: the canvas is about to be detached, and
        // a detached-but-live context still occupies one of Chromium's ~16 slots.
        stopShader();
        if (themeAttrObserver !== null) { themeAttrObserver.disconnect(); themeAttrObserver = null; }
        revokeObjectUrl();
        if (captionDrag !== null) captionDrag.remove();
        captionDrag = null;
        if (dom.media !== null && dom.media.tagName === 'VIDEO') {
          try { dom.media.pause(); } catch { /* already gone */ }
          dom.media.removeAttribute('src');
          try { dom.media.load(); } catch { /* noop */ }
        }
        if (dom.style !== null) dom.style.remove();
        // B1: the wallpaper layer itself used to be left in the document on
        // every teardown, so repeated enable/disable accumulated duplicate
        // #dsh-custom-theme-backdrop nodes (and their media elements).
        if (dom.layer !== null) dom.layer.remove();
        const body = typeof document === 'undefined' ? null : document.body;
        if (body !== undefined && body !== null && typeof body.removeAttribute === 'function') {
          body.removeAttribute(BACKDROP_ATTR);
          body.removeAttribute(GLASS_ATTR);
        }
        dom = { style: null, layer: null, media: null, mediaKey: '' };
      };

      /**
       * Update the wallpaper layer.
       *
       * Dragging a slider must not reload a `<video>` (that restarts decoding
       * every frame), so the media element is reused whenever its source and
       * kind are unchanged; only the stylesheet is replaced. A source/kind
       * change rebuilds the element.
       */
      const applyDom = () => {
        const bd = effectiveBackdrop(state.backdrop);
        const css = buildBackdropCss(bd, captionFill);
        const body = typeof document === 'undefined' ? null : document.body;
        if (css === '' || body === null || body === undefined
          || typeof body.appendChild !== 'function') { teardownDom(); return; }

        const mediaInfo = describeMedia(bd);
        // A live scene's identity is the scene id: changing it must rebuild the
        // layer stack, because the number of bands differs per scene.
        const mediaKey = mediaInfo === null
          ? ''
          : (mediaInfo.tag === 'live' ? `live:${bd.live}` : `${mediaInfo.tag}:${mediaInfo.attributes.src}`);

        // Full rebuild only when the media identity changes.
        if (dom.layer !== null && dom.mediaKey !== mediaKey) {
          revokeObjectUrl();
          if (dom.media !== null && dom.media.tagName === 'VIDEO') {
            try { dom.media.pause(); } catch { /* noop */ }
            dom.media.removeAttribute('src');
            try { dom.media.load(); } catch { /* noop */ }
          }
          dom.layer.remove();
          dom.layer = null;
          dom.media = null;
          dom.mediaKey = '';
        }

        if (dom.style === null) {
          const style = document.createElement('style');
          style.dataset.plugin = PLUGIN_ID;
          style.dataset.pluginCss = `${PLUGIN_ID}/backdrop`;
          style.textContent = css;
          document.head.appendChild(style);
          dom.style = style;
        } else if (dom.style.textContent !== css) {
          dom.style.textContent = css;
        }

        const needsCaptionDrag = hasWallpaper(bd)
          && document.documentElement.hasAttribute('data-windows-titlebar');
        if (needsCaptionDrag && captionDrag === null) {
          captionDrag = document.createElement('div');
          captionDrag.id = 'dsh-custom-theme-window-drag';
          captionDrag.setAttribute('aria-hidden', 'true');
          body.appendChild(captionDrag);
        } else if (!needsCaptionDrag && captionDrag !== null) {
          captionDrag.remove();
          captionDrag = null;
        }

        if (dom.layer === null && mediaInfo !== null) {
          const layer = document.createElement('div');
          layer.id = BACKDROP_LAYER_ID;
          // DSH >= 0.2.2-rc.2 (macOS "window-drag-regions"): Desktop no longer
          // grants a global no-drag exclusion to arbitrary content, so an
          // overlay that can cover a header must declare its own region. This
          // layer covers the whole window, so it declares itself as excluded —
          // otherwise it would contribute a draggable rectangle over the header.
          // It is also `pointer-events: none`, so this only affects the window
          // region computation, never clicks. Harmless on Web and Windows,
          // where the attribute is not read.
          layer.setAttribute('data-window-drag-exclude', '');
          if (mediaInfo.tag === 'live') {
            // One element per scene layer; the CSS paints and animates them.
            // No media element and no network — nothing here can decode.
            const live = document.createElement('div');
            live.id = `${BACKDROP_LAYER_ID}-live`;
            live.setAttribute('aria-hidden', 'true');
            // A GPU scene still gets the CSS backing stack underneath; its
            // canvas is appended on top afterwards, so a failed context leaves
            // a painted wallpaper rather than a black window.
            const scene = LIVE_SCENES[backingSceneOf(bd.live)] ?? LIVE_SCENES[DEFAULT_BACKDROP.live];
            for (const layerSpec of scene.layers) {
              const band = document.createElement('div');
              band.className = 'dsh-live-layer';
              band.dataset.tone = layerSpec.tone;
              live.appendChild(band);
            }
            layer.appendChild(live);
            dom.media = live;
          } else {
            const media = document.createElement(mediaInfo.tag);
            const rawSrc = mediaInfo.attributes.src;
            for (const [key, value] of Object.entries(mediaInfo.attributes)) {
              if (key === 'src' && isIdbMediaSource(rawSrc)) continue;
              if (value === true) media.setAttribute(key, '');
              else if (value !== false) media.setAttribute(key, String(value));
            }
            if (isIdbMediaSource(rawSrc)) {
              const idbKey = rawSrc.slice(IDB_MEDIA_PREFIX.length);
              const expectedKey = mediaKey;
              mediaStore.get(idbKey).then((blob) => {
                if (disposed || dom.mediaKey !== expectedKey || !blob) return;
                revokeObjectUrl();
                const objUrl = URL.createObjectURL(blob);
                activeObjectUrl = objUrl;
                media.setAttribute('src', objUrl);
                if (media.tagName === 'VIDEO' && !shouldPauseVideo(bd)) {
                  try { const p = media.play(); if (p && p.catch) p.catch(() => {}); } catch { /* noop */ }
                }
              }).catch(() => {});
            }
            layer.appendChild(media);
            dom.media = media;
          }
          const scrim = document.createElement('div');
          scrim.className = 'dsh-backdrop-scrim';
          layer.appendChild(scrim);
          body.appendChild(layer);
          dom.layer = layer;
          dom.mediaKey = mediaKey;

          if (mediaInfo.tag === 'video' && shouldPauseVideo(bd)) {
            try { dom.media.pause(); dom.media.removeAttribute('autoplay'); } catch { /* noop */ }
          }
        } else if (dom.media !== null && dom.media.tagName === 'VIDEO') {
          // Reduced-motion may change without the media identity changing.
          if (shouldPauseVideo(bd)) {
            try { dom.media.pause(); dom.media.removeAttribute('autoplay'); } catch { /* noop */ }
          } else if (!dom.media.hasAttribute('autoplay')) {
            dom.media.setAttribute('autoplay', '');
            try { const play = dom.media.play(); if (play && play.catch) play.catch(() => {}); } catch { /* noop */ }
          }
        }

        // GPU scene: mount, reuse or release the shader canvas. Done after the
        // layer exists so the canvas has a sized host to measure.
        if (mediaInfo !== null && mediaInfo.tag === 'live' && liveEngineOf(bd.live) === 'gpu') {
          if (shaderRenderer !== null && shaderScene === bd.live) resizeShader();
          else if (dom.layer !== null) syncShader(dom.layer, bd.live);
        } else if (shaderRenderer !== null) {
          // Switched to a CSS scene, an image, a video, or the wallpaper is off.
          const staleCanvas = shaderCanvas;
          stopShader();
          staleCanvas?.remove?.();
        }

        if (hasWallpaper(bd)) body.setAttribute(BACKDROP_ATTR, 'on');
        else body.removeAttribute(BACKDROP_ATTR);
        if (bd.glass) body.setAttribute(GLASS_ATTR, 'on');
        else body.removeAttribute(GLASS_ATTR);
        syncThemeAttrObserver();
      };

      /**
       * Stack the current state's tokens on top of the active theme. The theme
       * colours and the wallpaper translucency share one override layer so a
       * single teardown removes everything.
       */
      const reapply = (prepared) => {
        clear();
        const theme = resolveTheme();
        if (theme === undefined) return { count: 0, warnings: [] };

        const tokens = {};
        let warnings = [];
        // `suspended` is the master switch: the saved CSS stays on disk and in
        // the box, but no token is written, so the UI falls back to DSH's own
        // theme. Distinct from `reset`, which destroys the CSS.
        if (state.enabled && state.suspended !== true && state.css.trim() !== '') {
          const built = prepared ?? buildOverrides(parseThemeInput(state.css), state.options);
          Object.assign(tokens, built.tokens);
          warnings = built.warnings;
        }
        // Wallpaper translucency uses the theme's concrete surface colours.
        // Save the ORIGINAL opaque sidebar fill before it is replaced, so the
        // Windows caption strip (which shares that token) can be repainted
        // opaque and stay draggable — see buildBackdropCss().
        captionFill = (() => {
          const original = tokens['--dsw-specific-sidebar-fill'];
          if (original && typeof original.light === 'string' && typeof original.dark === 'string') {
            return { light: original.light, dark: original.dark };
          }
          return null;
        })();
        activePrimaryRgb = (() => {
          const primaryTok = tokens['--dsw-alias-brand-primary'];
          const pick = primaryTok?.dark ?? primaryTok?.light;
          if (typeof pick !== 'string') return null;
          const lin = toLinearRgb(pick);
          if (lin === null) return null;
          const toSrgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
          return [toSrgb(lin[0]), toSrgb(lin[1]), toSrgb(lin[2])];
        })();
        Object.assign(tokens, buildBackgroundTokens(state.backdrop, tokens));
        if (Object.keys(tokens).length === 0) return { count: 0, warnings };

        disposer = theme.overrideTokens(PLUGIN_ID, tokens);
        lastCount = Object.keys(tokens).length;
        return { count: lastCount, warnings };
      };

      /**
       * Re-render tokens and DOM. `tokensDirty` is false when only backdrop
       * sliders changed: the ~260 token writes and style-table reparse are
       * then skipped, which keeps the settings page from stalling a live
       * stream on every keystroke.
       */
      const refresh = (tokensDirty = true, prepared) => {
        let warnings = [];
        if (tokensDirty) warnings = reapply(prepared).warnings;
        applyDom();
        const bd = state.backdrop;
        if (bd.glass !== true) {
          // Glass off: no listeners, no per-frame work at all.
          pointerGlass.disable();
        } else if (isLiteGlass(bd)) {
          // "流畅 / lite": the biggest win for low-end PCs. A static specular
          // surface needs zero pointer listeners and zero CSS-variable writes
          // while the user types — only one shallow blur() remains.
          pointerGlass.disable();
        } else {
          pointerGlass.enable(bd.performance ? 32 : 0, !bd.performance && bd.refract > 0);
        }
        return { count: lastCount, warnings };
      };

      const persist = () => save({ ...state });

      return {
        /** Current state, for the settings page. */
        get() { return state; },
        /** How many tokens the live layer overrides. */
        count() { return lastCount; },
        /**
         * Which scheme the user is currently looking at.
         *
         * Read from the theme service's own snapshot first (authoritative, and
         * already resolved from `preference` + the OS setting), then from the
         * DOM marker DSH paints, so the readability audit grades the colours on
         * screen instead of an assumed mode.
         */
        scheme() {
          const theme = resolveTheme();
          if (theme !== undefined && typeof theme.getTheme === 'function') {
            const snapshot = theme.getTheme();
            const declared = snapshot?.active?.colorScheme;
            if (declared === 'dark' || declared === 'light') return declared;
          }
          if (typeof document !== 'undefined' && document.body !== null && document.body !== undefined
            && typeof document.body.hasAttribute === 'function') {
            return document.body.hasAttribute('data-ds-dark-theme') ? 'dark' : 'light';
          }
          return 'light';
        },
        /**
         * Live runtime facts, shown in the settings page so a broken visual
         * result can be diagnosed without devtools.
         *
         * The theme block and the wallpaper block are reported separately and
         * under distinct keys: an earlier version used one flat `enabled` for
         * the wallpaper, which made a perfectly applied theme look switched off.
         */
        diagnose() {
          const bd = state.backdrop;
          const checked = bd.source === '' ? null : checkBackgroundUrl(bd.source, bd.kind);
          return {
            theme: {
              cssLength: state.css.length,
              active: lastCount > 0,
              suspended: state.suspended === true,
              tokenCount: lastCount,
            },
            wallpaper: {
              enabled: bd.enabled,
              glass: bd.glass,
              sourceLength: bd.source.length,
              sourceError: checked !== null && checked.ok === false ? checked.reason : null,
              cssLength: buildBackdropCss(bd).length,
              layerPresent: typeof document !== 'undefined'
                && typeof document.getElementById === 'function'
                && document.getElementById(BACKDROP_LAYER_ID) !== null,
              bodyMarked: typeof document !== 'undefined' && document.body !== undefined
                && document.body !== null && typeof document.body.getAttribute === 'function'
                && document.body.getAttribute(BACKDROP_ATTR) === 'on',
              glassMarked: typeof document !== 'undefined' && document.body !== undefined
                && document.body !== null && typeof document.body.getAttribute === 'function'
                && document.body.getAttribute(GLASS_ATTR) === 'on',
            },
            motion: state.motion,
            quickDock: state.quickDock === true,
            savedThemesCount: Array.isArray(state.savedThemes) ? state.savedThemes.length : 0,
            device: deviceProfile,
            conflicts: detectPluginConflicts(),
            streamingFadeSupported: typeof window.Highlight === 'function' && !!window.CSS?.highlights,
            backdropFilterSupported: typeof window.CSS?.supports === 'function'
              ? window.CSS.supports('backdrop-filter', 'blur(1px)')
                || window.CSS.supports('-webkit-backdrop-filter', 'blur(1px)')
              : null,
            // GPU scene state, separated so "the wallpaper is a CSS one" is not
            // reported as "the shader failed".
            shader: liveEngineOf(state.backdrop.live) !== 'gpu'
              ? { requested: false }
              : {
                requested: true,
                scene: state.backdrop.live,
                running: shaderRenderer !== null && shaderRenderer.isLost !== true,
                contextLost: shaderRenderer !== null && shaderRenderer.isLost === true,
                // A GPU scene always has a CSS backing scene underneath, so
                // "fallback" is what the user sees if GL never came up.
                fallbackScene: backingSceneOf(state.backdrop.live),
              },
          };
        },
        /**
         * Merge new state and re-stack the layer.
         *
         * @param patch - state fields to replace.
         * @returns `{ count, warnings, saveError }`.
         */
        update(patch) {
          if (disposed) return { count: 0, warnings: [], saveError: null };
          const prev = state;
          // A partial backdrop patch merges into the existing settings instead
          // of resetting every other slider back to its default.
          let backdrop = prev.backdrop;
          if (patch.backdrop !== undefined) {
            const normalized = normalizeBackdrop({ ...prev.backdrop, ...patch.backdrop });
            if (patch.backdrop.source !== undefined && normalized.sourceError !== null) {
              return { count: lastCount, warnings: [], saveError: null, sourceError: normalized.sourceError };
            }
            backdrop = normalized.backdrop;
          }
          let splash = prev.splash ?? { ...DEFAULT_SPLASH };
          if (patch.splash !== undefined) {
            const normalizedSplash = normalizeSplash({ ...splash, ...patch.splash });
            if (patch.splash.source !== undefined && normalizedSplash.sourceError !== null) {
              return { count: lastCount, warnings: [], saveError: null, sourceError: normalizedSplash.sourceError };
            }
            splash = normalizedSplash.splash;
          }
          const next = { ...prev, ...patch, backdrop, splash };
          if (patch.options !== undefined) next.options = normalizeOptions(patch.options);
          let prepared;
          if (patch.css !== undefined && next.enabled) {
            prepared = buildOverrides(parseThemeInput(next.css), next.options);
            if (Object.keys(prepared.tokens).length === 0) {
              return { count: 0, warnings: prepared.warnings, saveError: null, rejected: true };
            }
          }
          state = next;
          // Shell transparency depends on the presence of active wallpaper.
          // Sliders and valid-to-valid source changes need no token writes.
          const tokensDirty = patch.css !== undefined || patch.enabled !== undefined
            || patch.suspended !== undefined
            || patch.options !== undefined || hasWallpaper(prev.backdrop) !== hasWallpaper(backdrop)
            || prev.backdrop.surfaceOpacity !== backdrop.surfaceOpacity;
          if (prev.motion !== next.motion) applyMotion();
          const result = refresh(tokensDirty, prepared);
          const saveError = persist();
          emit();
          return {
            count: result.count,
            warnings: result.warnings,
            saveError,
            sourceError: null,
          };
        },
        /** Remove the theme colours (the wallpaper is an independent setting). */
        reset() {
          if (disposed) return { saveError: null, count: 0 };
          state = { ...state, css: '', name: '', enabled: false };
          const result = refresh(true);
          const saveError = persist();
          emit();
          return { saveError, count: result.count };
        },
        /** Stack the saved layer as soon as the plugin runs. */
        restore() {
          if (disposed) return 0;
          applyMotion();
          const result = refresh(true);
          emit();
          return result.count;
        },
        /** Drop everything (plugin teardown). */
        dispose() {
          if (disposed) return;
          disposed = true;
          clear();
          stopMotion?.();
          pointerGlass.disable();
          detachReducedMotion();
          detachShaderVisibility();
          // teardownDom() already calls stopShader(); repeated here so the GL
          // context is released even if the layer never mounted.
          stopShader();
          if (themeAttrObserver !== null) { themeAttrObserver.disconnect(); themeAttrObserver = null; }
          teardownDom();
          listeners.clear();
        },
        /** Subscribe to state changes; returns the unsubscriber. */
        subscribe(listener) {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
      };
    }

    // ---------------------------------------------------------------------
    // Settings page
    // ---------------------------------------------------------------------

    /**
     * One-shot / on-demand GPU-composited startup animation player.
     *
     * Plays at most once per page load when `splash.enabled` is true; calling
     * `play(config, true)` previews it on demand from Settings.
     */
    function createSplashPlayer(t) {
      let playedOnce = false;
      let activeCleanup = null;

      const stop = () => {
        if (typeof activeCleanup === 'function') {
          const fn = activeCleanup;
          activeCleanup = null;
          fn();
        }
      };

      const play = (rawConfig, force = false) => {
        if (typeof document === 'undefined' || !document.body || typeof document.createElement !== 'function') return false;
        const { splash } = normalizeSplash(rawConfig);
        if (!force && (splash.enabled !== true || playedOnce)) return false;
        if (!force) playedOnce = true;
        stop();

        const reduced = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
          && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const holdMs = reduced ? Math.min(400, splash.duration) : splash.duration;

        const overlay = document.createElement('div');
        overlay.id = SPLASH_OVERLAY_ID;
        overlay.setAttribute('data-window-drag-exclude', '');
        overlay.setAttribute('data-exit', splash.exit);
        overlay.setAttribute('data-kind', splash.kind);
        if (splash.kind === 'preset') overlay.setAttribute('data-preset', splash.preset);
        if (typeof overlay.style?.setProperty === 'function') {
          overlay.style.setProperty('--splash-fit', splash.fit);
          overlay.style.setProperty('--splash-duration', `${holdMs}ms`);
        }

        let objectUrl = null;
        let holdTimer = 0;
        let removeTimer = 0;
        let exiting = false;

        const schedule = (fn, ms) => (typeof setTimeout === 'function' ? setTimeout(fn, ms) : 0);
        const unschedule = (id) => { if (id && typeof clearTimeout === 'function') clearTimeout(id); };

        const cleanup = () => {
          unschedule(holdTimer); holdTimer = 0;
          unschedule(removeTimer); removeTimer = 0;
          if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
            window.removeEventListener('keydown', onKey);
          }
          if (objectUrl !== null) {
            try { URL.revokeObjectURL(objectUrl); } catch { /* noop */ }
            objectUrl = null;
          }
          if (overlay.parentNode) overlay.remove();
        };

        const beginExit = () => {
          if (exiting) return;
          exiting = true;
          unschedule(holdTimer); holdTimer = 0;
          overlay.setAttribute('data-exiting', 'true');
          removeTimer = schedule(() => {
            if (activeCleanup === cleanup) activeCleanup = null;
            cleanup();
          }, reduced ? 200 : 580);
          if (removeTimer === 0) {
            if (activeCleanup === cleanup) activeCleanup = null;
            cleanup();
          }
        };

        const onKey = (event) => {
          if ((event.key === 'Escape' || event.key === ' ' || event.key === 'Enter') && splash.skipOnClick) {
            event.preventDefault?.();
            event.stopPropagation?.();
            beginExit();
          }
        };

        if (splash.kind === 'preset') {
          const bg = document.createElement('div');
          bg.className = 'cctSplashBg';
          overlay.appendChild(bg);
          if (splash.preset === 'cyber-pulse') {
            const ring1 = document.createElement('div');
            ring1.className = 'cctSplashRing';
            const ring2 = document.createElement('div');
            ring2.className = 'cctSplashRing';
            ring2.style.animationDelay = '650ms';
            overlay.append(ring1, ring2);
          }
        } else if (splash.source !== '') {
          const media = document.createElement(splash.kind === 'video' ? 'video' : 'img');
          media.className = 'cctSplashMedia';
          if (splash.kind === 'video') {
            media.setAttribute('autoplay', '');
            media.setAttribute('muted', '');
            media.setAttribute('playsinline', '');
            media.muted = true;
            if (typeof media.addEventListener === 'function') {
              media.addEventListener('ended', beginExit);
              media.addEventListener('error', () => {
                media.remove();
                overlay.setAttribute('data-preset', 'aurora-emblem');
                const fallbackBg = document.createElement('div');
                fallbackBg.className = 'cctSplashBg';
                overlay.prepend(fallbackBg);
              });
            }
          } else {
            media.setAttribute('alt', '');
            if (typeof media.addEventListener === 'function') {
              media.addEventListener('error', () => {
                media.remove();
                overlay.setAttribute('data-preset', 'aurora-emblem');
                const fallbackBg = document.createElement('div');
                fallbackBg.className = 'cctSplashBg';
                overlay.prepend(fallbackBg);
              });
            }
          }
          if (isIdbMediaSource(splash.source)) {
            const key = splash.source.slice(IDB_MEDIA_PREFIX.length);
            mediaStore.get(key).then((blob) => {
              if (!blob || !overlay.isConnected) return;
              objectUrl = URL.createObjectURL(blob);
              media.setAttribute('src', objectUrl);
              if (splash.kind === 'video') {
                try { const p = media.play(); if (p && p.catch) p.catch(() => {}); } catch { /* noop */ }
              }
            }).catch(() => {});
          } else {
            media.setAttribute('src', splash.source);
          }
          overlay.appendChild(media);
          const scrim = document.createElement('div');
          scrim.className = 'cctSplashScrim';
          overlay.appendChild(scrim);
        }

        if (splash.title.trim() !== '' || splash.subtitle.trim() !== '' || (splash.kind === 'preset' && splash.preset === 'terminal-boot')) {
          const center = document.createElement('div');
          center.className = 'cctSplashCenter';
          if (splash.kind === 'preset' && splash.preset !== 'mac-hello' && splash.preset !== 'terminal-boot') {
            const emblem = document.createElement('div');
            emblem.className = 'cctSplashEmblem';
            emblem.textContent = splash.preset === 'ink-wash' ? '墨' : '✦';
            center.appendChild(emblem);
          }
          if (splash.title.trim() !== '') {
            const titleEl = document.createElement('div');
            titleEl.className = 'cctSplashTitle';
            titleEl.textContent = splash.title;
            center.appendChild(titleEl);
          }
          if (splash.subtitle.trim() !== '') {
            const subEl = document.createElement('div');
            subEl.className = 'cctSplashSubtitle';
            subEl.textContent = splash.subtitle;
            center.appendChild(subEl);
          }
          if (splash.kind === 'preset' && splash.preset === 'terminal-boot') {
            const term = document.createElement('div');
            term.className = 'cctSplashTerm';
            const lines = [
              '[OK] Loading DeepSeek Harness runtime...',
              '[OK] Mounting custom theme tokens & WCAG 2.1 guard',
              '[OK] Initializing GPU backdrop & liquid glass',
              '[READY] Workspace online _',
            ];
            lines.forEach((text, i) => {
              const row = document.createElement('div');
              row.className = 'cctSplashTermLine';
              row.style.animationDelay = `${i * 150}ms`;
              row.textContent = text;
              term.appendChild(row);
            });
            center.appendChild(term);
          }
          const bar = document.createElement('div');
          bar.className = 'cctSplashBar';
          const barFill = document.createElement('div');
          barFill.className = 'cctSplashBarFill';
          bar.appendChild(barFill);
          center.appendChild(bar);
          overlay.appendChild(center);
        }

        if (splash.skipOnClick) {
          if (typeof overlay.addEventListener === 'function') overlay.addEventListener('click', beginExit);
          const skipBtn = document.createElement('button');
          skipBtn.type = 'button';
          skipBtn.className = 'cctSplashSkip';
          skipBtn.textContent = t('splash.skipBtn');
          skipBtn.onclick = (e) => { e.stopPropagation(); beginExit(); };
          overlay.appendChild(skipBtn);
          if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
            window.addEventListener('keydown', onKey);
          }
        }

        document.body.appendChild(overlay);
        activeCleanup = cleanup;
        holdTimer = schedule(beginExit, holdMs);
        return true;
      };

      return { play, stop };
    }

    /**
     * Build the settings section component.
     *
     * @param t - the bound translate function.
     * @param controller - the theme controller.
     * @param splashPlayer - optional startup animation player.
     * @returns the React component.
     */
    function makeSection(t, controller, splashPlayer) {
      return function CustomThemeSection() {
        const [, bump] = useState(0);
        const [draft, setDraft] = useState(() => controller.get().css);
        const [status, setStatus] = useState(null);
        const [showDetail, setShowDetail] = useState(false);
        const [backdropStatus, setBackdropStatus] = useState(null);
        const [splashStatus, setSplashStatus] = useState(null);
        const [splashUrlDraft, setSplashUrlDraft] = useState(null);
        const [urlDraft, setUrlDraft] = useState(null);
        const [darkUrlDraft, setDarkUrlDraft] = useState(null);
        const [galleryQuery, setGalleryQuery] = useState('');
        const [libraryName, setLibraryName] = useState('');
        const [libraryStatus, setLibraryStatus] = useState(null);
        const [visualMode, setVisualMode] = useState('dark');
        const [visualColors, setVisualColors] = useState({
          background: '#14151a',
          card: '#1c1e26',
          primary: '#7c8cff',
          accent: '#2a2e42',
          foreground: '#f2f4f8',
          border: '#2d3140',
          radius: '0.625rem',
        });

        // Re-render when the controller changes state anywhere else.
        useEffect(() => controller.subscribe(() => bump(value => value + 1)), [controller]);

        const state = controller.get();
        const options = state.options;
        const applied = state.enabled && state.css !== '' ? state : null;

        const appliedParsed = useMemo(
          () => (applied === null ? null : parseThemeInput(applied.css)),
          [applied === null ? '' : applied.css],
        );
        const draftParsed = useMemo(() => (draft.trim() === '' ? null : parseThemeInput(draft)), [draft]);
        const preview = draftParsed ?? appliedParsed;

        const onApply = useCallback(() => {
          if (draft.trim() === '') {
            setStatus({ kind: 'err', text: t('status.empty') });
            return;
          }
          const result = controller.update({ css: draft, name: '', enabled: true });
          if (result.rejected || result.count === 0) {
            setStatus({ kind: 'err', text: t('status.nothing') });
            return;
          }
          if (result.saveError !== null) {
            setStatus({ kind: 'err', text: `${t('status.saveFailed')}: ${result.saveError}` });
            return;
          }
          setStatus({ kind: 'ok', text: format(t('status.applied'), { count: result.count }) });
        }, [draft, controller, t]);

        const onReset = useCallback(() => {
          const result = controller.reset();
          setStatus({
            kind: result.saveError === null ? 'ok' : 'err',
            text: result.saveError === null
              ? t('status.reset')
              : `${t('status.saveFailed')}: ${result.saveError}`,
          });
        }, [controller, t]);

        /**
         * Apply a picked preset immediately.
         *
         * A gallery tile is an act, not a suggestion: the user clicked the thing
         * they want to see. Only filling the textarea (the previous behaviour)
         * left the theme untouched until a second click on Apply, which reads as
         * a dead button — the tile even highlighted, because `activeId` already
         * tracked the draft, making it look as though it had worked.
         *
         * The draft is set as well so the textarea and the detail panel stay in
         * sync and the user can tweak from the preset rather than from nothing.
         */
        const onPickPreset = useCallback((preset) => {
          setDraft(preset.css);
          // Picking a preset is also a request to see it. If the master switch
          // is off the CSS would be stored but nothing would paint, which looks
          // exactly like the dead-button bug this handler was fixed for — so a
          // preset pick re-arms the layer rather than silently saving into a
          // suspended state.
          const patch = { css: preset.css, name: '', enabled: true };
          if (controller.get().suspended === true) patch.suspended = false;
          const result = controller.update(patch);
          if (result.rejected || result.count === 0) {
            setStatus({ kind: 'err', text: t('status.nothing') });
            return;
          }
          if (result.saveError !== null) {
            setStatus({ kind: 'err', text: `${t('status.saveFailed')}: ${result.saveError}` });
            return;
          }
          setStatus({ kind: 'ok', text: format(t('status.preset'), { name: preset.label }) });
        }, [controller, t]);

        const onLoadCurrent = useCallback(() => {
          const current = controller.get();
          if (current.css !== '') setDraft(current.css);
        }, [controller]);

        /** One mapping switch re-stacks the live layer immediately. */
        const setOption = useCallback((key, value) => {
          const next = { ...controller.get().options, [key]: value };
          const result = controller.update({ options: next });
          if (result.saveError !== null) {
            setStatus({ kind: 'err', text: `${t('status.saveFailed')}: ${result.saveError}` });
          }
        }, [controller, t]);

        /** One wallpaper control; merges into current settings. */
        const GLASS_KEYS = new Set([
          'glassOpacity', 'glassBlur', 'glassSaturate', 'glassRadius',
          'glassHighlight', 'glassShadow', 'refract', 'refractFrequency',
          'performance',
        ]);

        const updateBackdrop = useCallback((patch) => {
          const result = controller.update({ backdrop: patch });
          if (result.saveError !== null) {
            setBackdropStatus({ kind: 'err', text: `${t('status.saveFailed')}: ${result.saveError}` });
          } else if (result.sourceError !== null && result.sourceError !== undefined) {
            setBackdropStatus({ kind: 'err', text: t('bg.errUrl').replace('{reason}', result.sourceError) });
          } else {
            setBackdropStatus(null);
            return true;
          }
          return false;
        }, [controller, t]);

        const setBackdrop = (key, value) => updateBackdrop(GLASS_KEYS.has(key)
          ? { [key]: value, glassPreset: 'custom' } : { [key]: value });

        /** Apply a whole named glass look in one controller update. */
        const setGlassPreset = useCallback((id) => {
          const values = GLASS_PRESETS[id];
          if (updateBackdrop({ ...values, glassPreset: id }) && values !== undefined) {
            setBackdropStatus({ kind: 'ok', text: t('bg.presetApplied') });
          }
        }, [updateBackdrop, t]);

        const bd = state.backdrop;
        const sp = state.splash ?? DEFAULT_SPLASH;

        const setSplash = useCallback((key, value) => {
          const res = controller.update({ splash: { [key]: value } });
          if (res.sourceError) {
            setSplashStatus({ kind: 'err', text: format(t('bg.errUrl'), { reason: res.sourceError }) });
            return false;
          }
          setSplashStatus(null);
          return true;
        }, [controller, t]);

        const onPickSplashFile = useCallback((event) => {
          const file = event.target.files?.[0];
          if (!file) return;
          const isImg = /^image\/(png|jpe?g|webp|gif|avif|bmp)$/i.test(file.type);
          const isVid = /^video\/(mp4|webm|ogg)$/i.test(file.type);
          if (!isImg && !isVid) {
            setSplashStatus({ kind: 'err', text: t('splash.errMedia') });
            return;
          }
          if (file.size > MAX_IDB_MEDIA_BYTES) {
            setSplashStatus({ kind: 'err', text: t('splash.errTooLarge') });
            return;
          }
          if (mediaStore.available()) {
            const key = 'splash-media';
            mediaStore.put(key, file).then(() => {
              controller.update({ splash: { enabled: true, kind: isVid ? 'video' : 'image', source: `${IDB_MEDIA_PREFIX}${key}` } });
              setSplashUrlDraft(null);
              setSplashStatus({ kind: 'ok', text: t('splash.pickOk') });
            }).catch((error) => {
              setSplashStatus({ kind: 'err', text: `${t('bg.errRead')}: ${String(error)}` });
            });
            return;
          }
          if (isVid) { setSplashStatus({ kind: 'err', text: t('bg.errImageOnly') }); return; }
          const reader = new FileReader();
          reader.onload = () => {
            if (typeof reader.result === 'string' && reader.result.length <= MAX_DATA_URL_BYTES) {
              controller.update({ splash: { enabled: true, kind: 'image', source: reader.result } });
              setSplashUrlDraft(null);
              setSplashStatus({ kind: 'ok', text: t('splash.pickOk') });
            } else {
              setSplashStatus({ kind: 'err', text: t('bg.errTooLarge') });
            }
          };
          reader.readAsDataURL(file);
        }, [controller, t]);

        /**
         * A labelled range input PLUS a discrete-stop dropdown. Both are kept
         * (the user asked for a choice instead of only dragging): picking a
         * stop sets the exact value, dragging the slider moves the dropdown to
         * "custom". The two controls read/write the same state, so they stay
         * in sync automatically.
         */
        const slider = (key, label, min, max, step, suffix) => {
          const stops = SLIDER_STEPS[key] ?? [];
          const current = bd[key];
          const selected = stops.includes(current) ? String(current) : 'custom';
          return h('div', { key: `s-${key}`, className: 'cctSliderRow' }, [
            h('label', { key: 'l', className: 'cctSliderLabel', htmlFor: `cct-${key}` }, label),
            stops.length === 0 ? null : h('select', {
              key: 'd', className: 'cctStepSelect', value: selected,
              'aria-label': `${label} · ${t('bg.stepSelect')}`,
              onChange: event => {
                if (event.target.value === 'custom') return;
                setBackdrop(key, Number(event.target.value));
              },
            }, [
              ...stops.map(value => h('option', { key: String(value), value: String(value) }, `${value}${suffix ?? ''}`)),
              h('option', { key: 'custom', value: 'custom' }, t('bg.stepCustom')),
            ]),
            h('input', {
              key: 'i', id: `cct-${key}`, type: 'range', min, max, step,
              value: current,
              style: { '--cct-progress': (current - min) / (max - min) },
              'aria-valuetext': `${current}${suffix ?? ''}`,
              onChange: event => setBackdrop(key, Number(event.target.value)),
            }),
            h('span', { key: 'v', className: 'cctSliderValue' }, `${current}${suffix ?? ''}`),
          ]);
        };

        const toggle = (key, label) => h('label', { key: `c-${key}`, className: 'cctCheck' }, [
          h('input', {
            key: 'i', type: 'checkbox', checked: bd[key] === true,
            onChange: event => setBackdrop(key, event.target.checked),
          }),
          label,
        ]);

        /**
         * Pick a local image or video. When IndexedDB is available, store the
         * full-resolution image or local video (up to 150MB) cleanly without
         * touching localStorage's ~5MB quota; otherwise fall back to downscaled
         * JPEG data URL for images.
         */
        const onPickFile = useCallback((event) => {
          const file = event.target.files?.[0];
          if (file === undefined) return;
          const isImg = /^image\/(png|jpe?g|webp|gif|avif|bmp)$/i.test(file.type);
          const isVid = /^video\/(mp4|webm|ogg)$/i.test(file.type);
          if (!isImg && !isVid) {
            setBackdropStatus({ kind: 'err', text: t('bg.errMediaOnly') });
            return;
          }
          if (file.size > MAX_IDB_MEDIA_BYTES) {
            setBackdropStatus({ kind: 'err', text: t('bg.errMediaTooLarge') });
            return;
          }
          if (mediaStore.available()) {
            const key = 'wallpaper-main';
            mediaStore.put(key, file).then(() => {
              const targetKind = isVid ? 'video' : 'image';
              if (updateBackdrop({ enabled: true, kind: targetKind, source: `${IDB_MEDIA_PREFIX}${key}` })) {
                setUrlDraft(null);
                setBackdropStatus({ kind: 'ok', text: t(isVid ? 'bg.pickVideoOk' : 'bg.pickIdbOk') });
              }
            }).catch((error) => {
              setBackdropStatus({ kind: 'err', text: `${t('bg.errRead')}: ${String(error)}` });
            });
            return;
          }
          if (isVid) {
            setBackdropStatus({ kind: 'err', text: t('bg.errImageOnly') });
            return;
          }
          const reader = new FileReader();
          reader.onerror = () => setBackdropStatus({ kind: 'err', text: t('bg.errRead') });
          reader.onload = () => {
            if (typeof reader.result !== 'string') return;
            const img = new Image();
            img.onerror = () => {
              setBackdropStatus({ kind: 'err', text: t('bg.errRead') });
            };
            img.onload = () => {
              try {
                const maxSide = 1920;
                const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
                const canvas = document.createElement('canvas');
                canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
                canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
                const g = canvas.getContext('2d');
                if (g === null) throw new Error('no 2d context');
                g.drawImage(img, 0, 0, canvas.width, canvas.height);
                let out = canvas.toDataURL('image/jpeg', 0.82);
                if (out.length > MAX_DATA_URL_BYTES) out = canvas.toDataURL('image/jpeg', 0.6);
                if (out.length > MAX_DATA_URL_BYTES) {
                  setBackdropStatus({ kind: 'err', text: t('bg.errTooLarge') });
                  return;
                }
                if (updateBackdrop({ kind: 'image', source: out })) {
                  setUrlDraft(null);
                  setBackdropStatus({ kind: 'ok', text: t('bg.pickOk') });
                }
              } catch (error) {
                setBackdropStatus({ kind: 'err', text: `${t('bg.errRead')}: ${String(error)}` });
              }
            };
            img.src = reader.result;
          };
          reader.readAsDataURL(file);
        }, [updateBackdrop, t]);

        /** Extract dominant colors from the active wallpaper element and apply a WCAG-safe theme. */
        const onExtractWallpaperTheme = useCallback(() => {
          try {
            const layer = typeof document !== 'undefined' ? document.getElementById(BACKDROP_LAYER_ID) : null;
            const media = layer?.querySelector('img, video');
            if (!media) {
              setBackdropStatus({ kind: 'err', text: t('bg.extractErr') });
              return;
            }
            const canvas = document.createElement('canvas');
            canvas.width = 64;
            canvas.height = 64;
            const ctx2d = canvas.getContext('2d');
            if (!ctx2d) throw new Error('no 2d context');
            ctx2d.drawImage(media, 0, 0, 64, 64);
            const pixels = ctx2d.getImageData(0, 0, 64, 64).data;
            const extracted = extractPaletteFromPixels(pixels, 64, 64);
            if (!extracted) {
              setBackdropStatus({ kind: 'err', text: t('bg.extractErr') });
              return;
            }
            const css = synthesizeThemeFromColors({
              background: extracted.background,
              primary: extracted.primary,
              accent: extracted.accent,
              mode: extracted.isDark ? 'dark' : 'light',
              name: 'Wallpaper Auto',
            });
            setDraft(css);
            const res = controller.update({ css, name: 'Wallpaper Auto', enabled: true, suspended: false });
            if (res.rejected) {
              setBackdropStatus({ kind: 'err', text: t('bg.extractErr') });
            } else {
              setBackdropStatus({ kind: 'ok', text: t('bg.extractOk') });
            }
          } catch {
            setBackdropStatus({ kind: 'err', text: t('bg.extractErr') });
          }
        }, [controller, t]);

        /** Generate & apply a dual-mode theme from the Visual Palette Studio pickers. */
        const onApplyVisual = useCallback(() => {
          const css = synthesizeThemeFromColors({
            ...visualColors,
            mode: visualMode,
            name: 'Visual Studio',
          });
          setDraft(css);
          const res = controller.update({ css, name: 'Visual Studio', enabled: true, suspended: false });
          setStatus(res.rejected
            ? { kind: 'err', text: t('status.nothing') }
            : { kind: 'ok', text: t('visual.applied') });
        }, [visualColors, visualMode, controller, t]);

        /** Save the current theme into the multi-theme library. */
        const onSaveToLibrary = useCallback(() => {
          const st = controller.get();
          const css = (draft.trim() !== '' ? draft : st.css).trim();
          if (css === '') { setLibraryStatus({ kind: 'err', text: t('status.empty') }); return; }
          const label = (libraryName.trim() || st.name || 'Custom Theme').slice(0, 60);
          const entry = {
            id: `t-${Date.now().toString(36)}`,
            name: label,
            css,
            options: st.options,
            savedAt: Date.now(),
          };
          const nextList = [entry, ...(st.savedThemes ?? []).filter(x => x.name !== label)].slice(0, 50);
          controller.update({ savedThemes: nextList });
          setLibraryName('');
          setLibraryStatus({ kind: 'ok', text: format(t('library.saved'), { name: label }) });
        }, [controller, draft, libraryName, t]);

        const onExportBackup = useCallback(() => {
          const st = controller.get();
          const payload = JSON.stringify({ version: 2, exportedAt: new Date().toISOString(), state: st }, null, 2);
          try {
            const blob = new Blob([payload], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = 'dsh-custom-theme-backup.json';
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
          } catch { /* fallback ignored in non-DOM test env */ }
        }, [controller]);

        const onImportBackup = useCallback((event) => {
          const file = event.target.files?.[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = () => {
            try {
              const parsed = JSON.parse(String(reader.result ?? ''));
              const incoming = parsed?.state ?? parsed;
              if (!incoming || typeof incoming !== 'object') throw new Error('invalid');
              controller.update({
                css: typeof incoming.css === 'string' ? incoming.css : '',
                name: typeof incoming.name === 'string' ? incoming.name : '',
                enabled: incoming.enabled === true,
                suspended: incoming.suspended === true,
                motion: incoming.motion === true,
                quickDock: incoming.quickDock === true,
                options: normalizeOptions(incoming.options),
                backdrop: normalizeBackdrop(incoming.backdrop).backdrop,
                savedThemes: normalizeSavedThemes(incoming.savedThemes),
              });
              if (typeof incoming.css === 'string') setDraft(incoming.css);
              setLibraryStatus({ kind: 'ok', text: t('library.imported') });
            } catch {
              setLibraryStatus({ kind: 'err', text: t('library.importErr') });
            }
          };
          reader.readAsText(file);
        }, [controller, t]);

        const detail = useMemo(() => {
          if (appliedParsed === null) return null;
          return buildOverrides(appliedParsed, options);
        }, [appliedParsed, options]);

        const swatches = useMemo(() => {
          if (preview === null) return [];
          const light = preview.light ?? {};
          const picks = [
            ['--background', light.background],
            ['--foreground', light.foreground],
            ['--primary', light.primary],
            ['--secondary', light.secondary],
            ['--muted', light.muted],
            ['--accent', light.accent],
            ['--destructive', light.destructive],
            ['--border', light.border],
            ['--sidebar', light.sidebar],
          ];
          return picks.filter(([, value]) => typeof value === 'string' && value !== '');
        }, [preview]);

        const warnings = useMemo(() => {
          const list = (preview?.warnings ?? []).map((text) => (
            text === 'single-scheme theme: light and dark palettes are identical'
              ? t('warn.singleScheme')
              : text
          ));
          return [...new Set(list)].slice(0, 24);
        }, [preview, t]);

        const overrideRows = useMemo(() => {
          if (detail === null) return [];
          return describeOverrides(detail.tokens);
        }, [detail]);

        // --- readability audit --------------------------------------------
        // Grade the scheme the user is actually looking at, resolved from the
        // theme service rather than assumed. Re-runs on every state change so
        // flipping light/dark in DSH re-scores without a reload.
        const [scheme, setScheme] = useState(() => controller.scheme());
        useEffect(() => {
          const sync = () => setScheme(controller.scheme());
          sync();
          if (typeof MutationObserver !== 'function' || typeof document === 'undefined') return undefined;
          const observer = new MutationObserver(sync);
          observer.observe(document.body, { attributes: true, attributeFilter: ['data-ds-dark-theme'] });
          return () => observer.disconnect();
        }, [controller]);

        const audit = useMemo(() => {
          if (detail === null) return null;
          return { mode: scheme, ...auditContrast(detail.tokens, scheme) };
        }, [detail, scheme, state]);

        // --- preset gallery -----------------------------------------------
        // Each tile paints itself with the preset's own colours, so the
        // preview is honest without applying anything.
        const tiles = useMemo(() => PRESETS.map((preset) => {
          const parsed = parseThemeInput(preset.css);
          const palette = paletteOf(parsed);
          return { preset, palette };
        }), []);

        const activeId = useMemo(() => {
          const current = (applied?.css ?? draft).trim();
          if (current === '') return '';
          const hit = PRESETS.find(entry => entry.css.trim() === current);
          return hit === undefined ? '' : hit.id;
        }, [applied, draft]);

        // --- share code ---------------------------------------------------
        const shareCode = useMemo(() => {
          const css = (applied?.css ?? '').trim();
          if (css === '') return '';
          return encodeShareCode({
            css,
            name: applied?.name ?? '',
            options: applied?.options ?? options,
          });
        }, [applied, options]);

        const [copied, setCopied] = useState(null);
        const onCopyShare = useCallback(() => {
          if (shareCode === '') return;
          const done = () => {
            setCopied('ok');
            setStatus({ kind: 'ok', text: t('share.copied') });
          };
          const failed = () => setStatus({ kind: 'err', text: t('share.copyFailed') });
          const clipboard = typeof navigator === 'undefined' ? undefined : navigator.clipboard;
          if (clipboard !== undefined && clipboard !== null && typeof clipboard.writeText === 'function') {
            try {
              const pending = clipboard.writeText(shareCode);
              if (pending !== undefined && typeof pending.then === 'function') pending.then(done, failed);
              else done();
              return;
            } catch { /* fall through to the manual path */ }
          }
          // No clipboard permission: leave the code selectable instead.
          failed();
        }, [shareCode, t]);

        /** Master switch: suspend the layer without touching the saved CSS. */
        const onToggleTheme = useCallback(() => {
          const result = controller.update({ suspended: !(controller.get().suspended === true) });
          setStatus(result.saveError === null
            ? { kind: 'ok', text: controller.get().suspended === true ? t('master.off') : t('master.on') }
            : { kind: 'err', text: `${t('status.saveFailed')}: ${result.saveError}` });
        }, [controller, t]);

        const heroState = applied === null ? 'empty' : (state.suspended === true ? 'paused' : 'live');
        const heroStatusKey = heroState === 'live' ? 'hero.live' : (heroState === 'paused' ? 'hero.paused' : 'hero.empty');
        const groupHead = (index, titleKey, hintKey) => h('header', { className: 'cctGroupHead', key: `head-${index}` }, [
          h('span', { className: 'cctGroupEyebrow', key: 'eyebrow' }, `0${index} · STUDIO`),
          h('h3', { className: 'cctGroupTitle', key: 'title' }, t(titleKey)),
          h('p', { className: 'cctGroupHint', key: 'hint' }, t(hintKey)),
        ]);
        const masterGlyph = (paths) => h('svg', {
          viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.65',
          'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true',
        }, paths.map((d, index) => h('path', { key: index, d })));
        const heroIcon = h('span', { className: 'cctMasterIcon', key: 'icon', 'aria-hidden': 'true' },
          masterGlyph(['M12 2.8l1.9 6.1 6.3 2.1-6.3 2.1L12 19.2l-1.9-6.1L3.8 11l6.3-2.1L12 2.8Z']));
        const reasoningIcon = h('span', { className: 'cctMasterIcon', key: 'icon', 'aria-hidden': 'true' },
          masterGlyph(['M12 3.6l2.2 5.8 5.8 2.2-5.8 2.2L12 19.6l-2.2-5.8L4 11.6l5.8-2.2L12 3.6Z', 'M12 8.3l1.1 2.4 2.4 1.1-2.4 1.1L12 15.3l-1.1-2.4-2.4-1.1 2.4-1.1L12 8.3Z']));
        const dockIcon = h('span', { className: 'cctMasterIcon', key: 'icon', 'aria-hidden': 'true' },
          masterGlyph(['M4 8h9M17 8h3M4 16h3M11 16h9', 'M15 5.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5ZM7 13.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z']));

        return h('div', { className: 'cctRoot cctAtelier' }, [
          h('section', { className: 'cctHero', key: 'hero', 'aria-labelledby': 'cctHeroTitle' }, [
            h('div', { className: 'cctHeroMain', key: 'main' }, [
              h('span', { className: 'cctHeroBadge', key: 'badge' }, t('hero.eyebrow')),
              h('h2', { className: 'cctHeroTitle', key: 'title', id: 'cctHeroTitle' }, t('hero.title')),
              h('p', { className: 'cctHeroSubtitle', key: 'subtitle' }, t('hero.subtitle')),
              h('div', { className: 'cctHeroMeta', key: 'meta' }, [
                h('span', { className: 'cctHeroStatus', key: 'status', 'data-state': heroState }, [
                  h('span', { className: 'cctHeroStatusDot', key: 'dot', 'aria-hidden': 'true' }),
                  h('span', { key: 'label' }, t(heroStatusKey)),
                ]),
                overrideRows.length === 0 ? null : h('span', { className: 'cctHeroTokens', key: 'tokens' },
                  format(t('hero.tokens'), { count: overrideRows.length })),
              ]),
            ]),
            h('div', { className: 'cctHeroArt', key: 'art', 'aria-hidden': 'true' }, [
              h('span', { className: 'cctHeroOrb cctHeroOrbA', key: 'a' }),
              h('span', { className: 'cctHeroOrb cctHeroOrbB', key: 'b' }),
              h('span', { className: 'cctHeroOrb cctHeroOrbC', key: 'c' }),
            ]),
          ]),

          h('div', { className: 'cctWorkspace', key: 'workspace' }, [
            h('aside', { className: 'cctRail', key: 'rail' }, [
              h('nav', { className: 'cctNav', 'aria-label': t('nav') }, [
                ['cct-overview', 'nav.overview'],
                ['cct-themes', 'nav.themes'],
                ['cct-canvas', 'nav.canvas'],
                ['cct-motion', 'nav.motion'],
                ['cct-precision', 'nav.precision'],
              ].map(([id, key], index) => h('a', { key: id, className: 'cctNavItem', href: `#${id}` }, [
                h('span', { className: 'cctNavIndex', key: 'index' }, `0${index + 1}`),
                h('span', { key: 'label' }, t(key)),
              ]))),
            ]),
            h('main', { className: 'cctMain', key: 'main' }, [
              h('section', { className: 'cctGroup', id: 'cct-overview', key: 'overview' }, [
                groupHead(1, 'group.overview.title', 'group.overview.hint'),
                h('div', { className: 'cctQuickGrid', key: 'quick' }, [
                  // ---- master switch ------------------------------------
                  // Sits first because it is the answer to "turn this thing
                  // off for a moment", which used to require destroying CSS.
                  h('div', { className: 'cctMaster', key: 'master' }, [
                    h('div', { className: 'cctMasterText', key: 'text' }, [
                      heroIcon,
                      h('div', { className: 'cctMasterTitle', key: 't' }, t('master.title')),
                      h('div', { className: 'cctMasterHint', key: 'h' }, applied === null
                        ? t('master.empty')
                        : (state.suspended === true ? t('master.suspended') : t('master.active'))),
                    ]),
                    h('button', {
                      key: 'switch',
                      type: 'button',
                      className: 'cctSwitch',
                      role: 'switch',
                      'aria-checked': applied !== null && state.suspended !== true,
                      'aria-label': t('master.title'),
                      'data-on': applied !== null && state.suspended !== true ? 'true' : 'false',
                      disabled: applied === null,
                      onClick: onToggleTheme,
                    }),
                  ]),

          h('div', { className: 'cctMaster', key: 'reasoning-slider' }, [
            h('div', { className: 'cctMasterText', key: 'text' }, [
              reasoningIcon,
              h('div', { className: 'cctMasterTitle', key: 'title' }, t('reasoning.enable')),
              h('div', { className: 'cctMasterHint', key: 'hint' }, t('reasoning.hint')),
            ]),
            h('button', {
              key: 'switch',
              type: 'button',
              className: 'cctSwitch',
              role: 'switch',
              'aria-checked': state.reasoningSlider,
              'aria-label': t('reasoning.enable'),
              'data-on': String(state.reasoningSlider),
              onClick: () => {
                const { saveError } = controller.update({ reasoningSlider: !controller.get().reasoningSlider });
                setStatus(saveError === null ? null
                  : { kind: 'err', text: `${t('status.saveFailed')}: ${saveError}` });
              },
            }),
          ]),

          h('div', { className: 'cctMaster', key: 'quick-dock' }, [
            h('div', { className: 'cctMasterText', key: 'text' }, [
              dockIcon,
              h('div', { className: 'cctMasterTitle', key: 'title' }, t('dock.enable')),
              h('div', { className: 'cctMasterHint', key: 'hint' }, t('dock.hint')),
            ]),
            h('button', {
              key: 'switch',
              type: 'button',
              className: 'cctSwitch',
              role: 'switch',
              'aria-checked': state.quickDock === true,
              'aria-label': t('dock.enable'),
              'data-on': String(state.quickDock === true),
              onClick: () => {
                controller.update({ quickDock: !(controller.get().quickDock === true) });
              },
            }),
          ]),
                ]),
                (() => {
                  const conflicts = detectPluginConflicts();
                  if (conflicts.length === 0) return null;
                  return h('div', { className: 'cctConflict', key: 'conflicts', role: 'alert' }, [
                    h('strong', { key: 't' }, `${t('conflict.title')}: `),
                    format(t('conflict.hint'), { list: conflicts.join(', ') }),
                  ]);
                })(),
              ]),

              h('section', { className: 'cctGroup', id: 'cct-themes', key: 'themes' }, [
                groupHead(2, 'group.themes.title', 'group.themes.hint'),
                // ---- preset gallery -------------------------------------
                h('div', { className: 'cctCard', key: 'gallery' }, [
            h('div', { className: 'cctTitle', key: 'title' }, t('gallery.title')),
            h('div', { className: 'cctHint', key: 'hint' }, t('gallery.hint')),
            h('input', {
              key: 'search',
              type: 'search',
              className: 'cctInputSmall',
              value: galleryQuery,
              placeholder: t('gallery.search'),
              'aria-label': t('gallery.search'),
              onChange: event => setGalleryQuery(event.target.value),
            }),
            (() => {
              const q = galleryQuery.trim().toLowerCase();
              const filtered = q === '' ? tiles
                : tiles.filter(({ preset }) => preset.label.toLowerCase().includes(q) || preset.id.includes(q));
              if (filtered.length === 0) {
                return h('div', { className: 'cctHint', key: 'empty' }, t('gallery.empty'));
              }
              return h('div', { className: 'cctGallery', key: 'grid' }, filtered.map(({ preset, palette }) => h('button', {
                key: preset.id,
                type: 'button',
                className: 'cctTile',
                'data-preset': preset.id,
                'data-active': activeId === preset.id ? 'true' : 'false',
                'aria-label': preset.label,
                title: preset.label,
                onClick: () => onPickPreset(preset),
              }, [
                h('span', { key: 'sw', className: 'cctTileSwatch' }, [
                  // Light half, then dark half: the same four roles in each
                  // scheme, so the tile shows both palettes at once.
                  h('span', { key: 'l', className: 'cctTileHalf' }, (palette.light.length === 0
                    ? ['transparent']
                    : palette.light).map((colour, index) => h('span', {
                    key: `l${index}`,
                    className: 'cctTileBand',
                    style: { background: colour },
                  }))),
                  h('span', { key: 'd', className: 'cctTileHalf' }, (palette.dark.length === 0
                    ? ['transparent']
                    : palette.dark).map((colour, index) => h('span', {
                    key: `d${index}`,
                    className: 'cctTileBand',
                    style: { background: colour },
                  }))),
                ]),
                h('span', { key: 'label', className: 'cctTileLabel' }, preset.label),
              ])));
            })(),
          ]),

          // ---- Saved Theme Library & Backup ------------------------------
          h('div', { className: 'cctCard', key: 'library' }, [
            h('div', { className: 'cctTitle', key: 'title' }, t('library.title')),
            h('div', { className: 'cctHint', key: 'hint' }, t('library.hint')),
            h('div', { className: 'cctRow', key: 'saveRow' }, [
              h('input', {
                key: 'name',
                type: 'text',
                className: 'cctInputSmall cctGrow',
                value: libraryName,
                placeholder: t('library.namePlaceholder'),
                onChange: event => setLibraryName(event.target.value),
              }),
              h('button', {
                key: 'save', type: 'button', className: 'cctButton',
                onClick: onSaveToLibrary,
              }, t('library.save')),
            ]),
            (state.savedThemes ?? []).length === 0
              ? h('div', { className: 'cctHint', key: 'empty' }, t('library.empty'))
              : h('div', { className: 'cctLibList', key: 'list' }, state.savedThemes.map((item) => h('div', {
                key: item.id, className: 'cctLibItem',
              }, [
                h('span', { key: 'n', className: 'cctLibName' }, item.name),
                h('button', {
                  key: 'apply', type: 'button', className: 'cctButton',
                  onClick: () => {
                    setDraft(item.css);
                    controller.update({ css: item.css, name: item.name, options: item.options, enabled: true, suspended: false });
                  },
                }, t('library.apply')),
                h('button', {
                  key: 'del', type: 'button', className: 'cctButton cctButtonDanger',
                  onClick: () => {
                    controller.update({ savedThemes: state.savedThemes.filter(x => x.id !== item.id) });
                  },
                }, t('library.delete')),
              ]))),
            h('div', { className: 'cctRow', key: 'backupRow' }, [
              h('button', { key: 'exp', type: 'button', className: 'cctButton', onClick: onExportBackup }, t('library.exportJson')),
              h('label', { key: 'impL', className: 'cctButton', htmlFor: 'cct-backup-file' }, t('library.importJson')),
              h('input', {
                key: 'impI', id: 'cct-backup-file', type: 'file', accept: 'application/json,.json',
                style: { position: 'absolute', width: 1, height: 1, opacity: 0 },
                onChange: onImportBackup,
              }),
            ]),
            libraryStatus === null ? null : h('div', {
              key: 'libStatus', role: 'status',
              className: `cctStatus ${libraryStatus.kind === 'ok' ? 'cctStatusOk' : 'cctStatusErr'}`,
            }, libraryStatus.text),
          ]),

          // ---- Visual Palette Studio (zero-CSS) -------------------------
          h('div', { className: 'cctCard', key: 'visual' }, [
            h('div', { className: 'cctTitle', key: 'title' }, t('visual.title')),
            h('div', { className: 'cctHint', key: 'hint' }, t('visual.hint')),
            h('div', { className: 'cctRow', key: 'modeRow' }, [
              h('label', { key: 'l', className: 'cctInlineLabel' }, t('visual.mode')),
              h('select', {
                key: 'm', className: 'cctSelect', 'data-role': 'visual-mode', value: visualMode,
                onChange: event => {
                  const nextMode = event.target.value;
                  setVisualMode(nextMode);
                  const css = synthesizeThemeFromColors({ ...visualColors, mode: nextMode, name: 'Visual Studio' });
                  setDraft(css);
                  controller.update({ css, name: 'Visual Studio', enabled: true, suspended: false });
                },
              }, [
                h('option', { key: 'light', value: 'light' }, t('visual.modeLight')),
                h('option', { key: 'dark', value: 'dark' }, t('visual.modeDark')),
              ]),
              h('label', { key: 'rl', className: 'cctInlineLabel' }, t('visual.radius')),
              h('select', {
                key: 'r', className: 'cctSelect', 'data-role': 'visual-radius', value: visualColors.radius,
                onChange: event => {
                  const nextColors = { ...visualColors, radius: event.target.value };
                  setVisualColors(nextColors);
                  const css = synthesizeThemeFromColors({ ...nextColors, mode: visualMode, name: 'Visual Studio' });
                  setDraft(css);
                  controller.update({ css, name: 'Visual Studio', enabled: true, suspended: false });
                },
              }, [
                h('option', { key: 'r0', value: '0px' }, '0px'),
                h('option', { key: 'r1', value: '0.375rem' }, '6px'),
                h('option', { key: 'r2', value: '0.625rem' }, '10px'),
                h('option', { key: 'r3', value: '1rem' }, '16px'),
              ]),
            ]),
            h('div', { className: 'cctVisualGrid', key: 'grid' }, [
              ['background', 'visual.bg'],
              ['card', 'visual.card'],
              ['primary', 'visual.primary'],
              ['accent', 'visual.accent'],
              ['foreground', 'visual.fg'],
              ['border', 'visual.border'],
            ].map(([field, labelKey]) => h('label', { key: field, className: 'cctColorField' }, [
              h('input', {
                key: 'c', type: 'color', value: visualColors[field],
                onChange: event => setVisualColors(prev => ({ ...prev, [field]: event.target.value })),
              }),
              h('span', { key: 't' }, t(labelKey)),
            ]))),
            h('div', { className: 'cctRow', key: 'applyRow' }, [
              h('button', {
                key: 'visualApply', type: 'button', className: 'cctButton',
                onClick: onApplyVisual,
              }, t('visual.apply')),
            ]),
          ]),

          h('div', { className: 'cctCard cctCallout', key: 'intro' }, [
            h('div', { className: 'cctTitle', key: 'title' }, t('intro.title')),
            h('div', { className: 'cctHint', key: 'hint' }, [
              t('intro.hint1') + ' ',
              h('a', {
                key: 'link',
                href: 'https://tweakcn.com/',
                target: '_blank',
                rel: 'noreferrer noopener',
              }, 'tweakcn.com'),
              ' ' + t('intro.hint2'),
            ]),
            h('div', { className: 'cctHint', key: 'rule' }, t('intro.rule')),
          ]),
              ]),

              h('section', { className: 'cctGroup', id: 'cct-canvas', key: 'canvas' }, [
                groupHead(3, 'group.canvas.title', 'group.canvas.hint'),
                // ---- Wallpaper + liquid glass --------------------------------
                h('div', { className: 'cctCard', key: 'backdrop' }, [
            h('div', { className: 'cctTitle', key: 'title' }, t('bg.title')),
            h('div', { className: 'cctHint', key: 'hint' }, t('bg.hint')),

            toggle('enabled', t('bg.enable')),

            h('div', { className: 'cctRow', key: 'kind' }, [
              h('label', { key: 'l', className: 'cctInlineLabel' }, t('bg.kind')),
              h('select', {
                key: 's', className: 'cctSelect', value: bd.kind,
                'data-role': 'kind',
                onChange: event => setBackdrop('kind', event.target.value),
              }, [
                h('option', { key: 'live', value: 'live' }, t('bg.kindLive')),
                h('option', { key: 'img', value: 'image' }, t('bg.kindImage')),
                h('option', { key: 'vid', value: 'video' }, t('bg.kindVideo')),
              ]),
              bd.kind === 'live' ? null : h('select', {
                key: 'fit', className: 'cctSelect', value: bd.fit,
                onChange: event => setBackdrop('fit', event.target.value),
              }, [
                h('option', { key: 'cover', value: 'cover' }, t('bg.fitCover')),
                h('option', { key: 'contain', value: 'contain' }, t('bg.fitContain')),
              ]),
            ]),

            // ---- procedural scenes ------------------------------------
            // No URL, no file, no network: the scene is CSS keyframes, so the
            // whole feature works offline and adds nothing to the package.
            bd.kind !== 'live' ? null : h('div', { key: 'live', className: 'cctLive' }, [
              h('div', { className: 'cctHint', key: 'h' }, t('bg.liveHint')),
              h('div', { className: 'cctLiveGrid', key: 'grid' }, allLiveSceneIds().map((id) => {
                const engine = liveEngineOf(id);
                return h('button', {
                  key: id,
                  type: 'button',
                  className: 'cctTile',
                  'data-scene': id,
                  'data-engine': engine,
                  'data-active': bd.live === id ? 'true' : 'false',
                  'aria-label': t(`bg.scene.${id}`),
                  title: `${t(`bg.scene.${id}`)} — ${t(engine === 'gpu' ? 'bg.engineGpu' : 'bg.engineCss')}`,
                  onClick: () => setBackdrop('live', id),
                }, [
                  h('span', {
                    key: 'sw',
                    className: 'cctSceneSwatch',
                    // The swatch mirrors what will actually be drawn: a GPU
                    // scene shows its own artwork key, a CSS scene its own.
                    'data-scene': id,
                    'data-engine': engine,
                    'aria-hidden': 'true',
                  }),
                  h('span', { key: 'label', className: 'cctTileLabel' }, [
                    t(`bg.scene.${id}`),
                    h('span', {
                      key: 'badge',
                      className: 'cctSceneBadge',
                      'data-engine': engine,
                    }, engine === 'gpu' ? 'GPU' : 'CSS'),
                  ]),
                ]);
              })),
              slider('liveSpeed', t('bg.liveSpeed'), 20, 300, 10, '%'),
              slider('liveIntensity', t('bg.liveIntensity'), 20, 100, 5, '%'),
              toggle('liveFollowTheme', t('bg.liveFollowTheme')),
              h('div', { className: 'cctHint', key: 'perf' }, t('bg.liveMotion')),
              h('div', { className: 'cctHint', key: 'gpuNote' }, t('bg.gpuNote')),
            ]),

            bd.kind === 'live' ? null : h('input', {
              key: 'url', className: 'cctInputSmall', type: 'text',
              value: urlDraft ?? (bd.source.startsWith('data:') || isIdbMediaSource(bd.source) ? '' : bd.source),
              placeholder: t(isIdbMediaSource(bd.source) ? 'bg.localMedia'
                : (bd.source.startsWith('data:') ? 'bg.localImage' : 'bg.urlPlaceholder')),
              'aria-label': t('bg.urlPlaceholder'),
              spellCheck: false,
              onChange: event => setUrlDraft(event.target.value),
              onBlur: () => {
                if (urlDraft !== null && setBackdrop('source', urlDraft)) setUrlDraft(null);
              },
              onKeyDown: event => { if (event.key === 'Enter') event.currentTarget.blur(); },
            }),
            bd.kind === 'live' ? null : h('input', {
              key: 'darkUrl', className: 'cctInputSmall', type: 'text',
              value: darkUrlDraft ?? (bd.darkSource ?? ''),
              placeholder: t('bg.darkSourcePlaceholder'),
              'aria-label': t('bg.darkSourcePlaceholder'),
              spellCheck: false,
              onChange: event => setDarkUrlDraft(event.target.value),
              onBlur: () => {
                if (darkUrlDraft !== null && setBackdrop('darkSource', darkUrlDraft)) setDarkUrlDraft(null);
              },
              onKeyDown: event => { if (event.key === 'Enter') event.currentTarget.blur(); },
            }),
            bd.kind === 'live' ? null : h('div', { className: 'cctRow', key: 'filerow' }, [
              h('label', { key: 'f', className: 'cctButton', htmlFor: 'cct-bg-file' }, t('bg.pickMedia')),
              h('input', {
                key: 'i', id: 'cct-bg-file', type: 'file',
                accept: 'image/png,image/jpeg,image/webp,image/gif,image/avif,video/mp4,video/webm',
                // `display:none` file inputs are unreliable in some Electron
                // renderers; keep it focusable but visually hidden instead.
                style: { position: 'absolute', width: 1, height: 1, opacity: 0 },
                onChange: onPickFile,
              }),
              h('button', {
                key: 'extract', type: 'button', className: 'cctButton',
                onClick: onExtractWallpaperTheme,
              }, t('bg.extractTheme')),
              h('button', {
                key: 'clear', type: 'button', className: 'cctButton',
                'data-role': 'clear-source',
                onClick: () => {
                  if (isIdbMediaSource(bd.source)) void mediaStore.remove(bd.source.slice(IDB_MEDIA_PREFIX.length)).catch(() => {});
                  setUrlDraft(null);
                  setBackdrop('source', '');
                },
              }, t('bg.clear')),
            ]),
            backdropStatus === null ? null : h('div', {
              key: 'bgStatus', role: 'status',
              className: `cctStatus ${backdropStatus.kind === 'ok' ? 'cctStatusOk' : 'cctStatusErr'}`,
            }, backdropStatus.text),
            h('div', { className: 'cctHint', key: 'sec' }, t('bg.security')),

            slider('blur', t('bg.blur'), 0, 40, 1, 'px'),
            slider('dim', t('bg.dim'), 0, 70, 1, '%'),
            slider('surfaceOpacity', t('bg.surfaceOpacity'), 25, 95, 5, '%'),
            bd.kind === 'live' ? null : slider('scale', t('bg.scale'), 100, 200, 5, '%'),
            bd.kind === 'live' ? null : slider('posX', t('bg.posX'), 0, 100, 5, '%'),
            bd.kind === 'live' ? null : slider('posY', t('bg.posY'), 0, 100, 5, '%'),
            toggle('sidebarGlass', t('bg.sidebarGlass')),
            h('div', { className: 'cctRow', key: 'tint' }, [
              h('label', { key: 'l', className: 'cctInlineLabel' }, t('bg.tint')),
              h('input', {
                key: 'c', type: 'color', value: bd.tint === '' ? '#1b2030' : bd.tint,
                onChange: event => setBackdrop('tint', event.target.value),
              }),
              h('button', {
                key: 'x', type: 'button', className: 'cctButton',
                onClick: () => { setBackdrop('tint', ''); },
              }, t('bg.tintClear')),
            ]),
            slider('tintStrength', t('bg.tintStrength'), 0, 40, 1, '%'),

            h('div', { className: 'cctDivider', key: 'div1' }),

            toggle('glass', t('bg.glass')),
            // One-click looks: the fastest way to get a usable frame rate on
            // a low-end PC. Both the dropdown AND the sliders below remain
            // available and stay in sync.
            h('div', { className: 'cctPresetRow', key: 'glassPreset' }, [
              h('label', { key: 'l', className: 'cctInlineLabel', htmlFor: 'cct-glass-preset' }, t('bg.glassPreset')),
              h('select', {
                key: 's', id: 'cct-glass-preset', className: 'cctSelect',
                value: bd.glassPreset,
                onChange: event => setGlassPreset(event.target.value),
              }, [
                h('option', { key: 'lite', value: 'lite' }, t('bg.glassPresetLite')),
                h('option', { key: 'balanced', value: 'balanced' }, t('bg.glassPresetBalanced')),
                h('option', { key: 'fine', value: 'fine' }, t('bg.glassPresetFine')),
                h('option', { key: 'custom', value: 'custom' }, t('bg.stepCustom')),
              ]),
              h('span', { key: 'h', className: 'cctPresetHint' }, t('bg.glassPresetHint')),
            ]),
            h(GlassPreview, { key: 'glassPreview', backdrop: bd, t }),
            h('div', { className: 'cctHint', key: 'glassHint' }, t('bg.glassHint')),
            slider('glassOpacity', t('bg.glassOpacity'), 0, 70, 1, '%'),
            slider('glassBlur', t('bg.glassBlur'), 0, 32, 1, 'px'),
            slider('glassSaturate', t('bg.glassSaturate'), 100, 220, 5, '%'),
            slider('glassRadius', t('bg.glassRadius'), 0, 32, 1, 'px'),
            slider('glassHighlight', t('bg.glassHighlight'), 0, 80, 1, '%'),
            slider('glassShadow', t('bg.glassShadow'), 0, 60, 1, '%'),
            slider('refract', t('bg.refract'), 0, 24, 1, ''),
            slider('refractFrequency', t('bg.refractFrequency'), 5, 30, 1, ''),

            h('div', { className: 'cctRow cctFlagRow', key: 'flags' }, [
              toggle('performance', t('bg.performance')),
              toggle('reducedMotion', t('bg.reducedMotion')),
            ]),
            h('div', { className: 'cctHint', key: 'perfHint' }, t('bg.perfHint')),

            // Live diagnostics: if anything looks wrong the user can read the
            // exact reason here without opening devtools.
            h('div', { className: 'cctDivider', key: 'div2' }),
            h('div', { className: 'cctHint', key: 'diagTitle' }, t('bg.diagTitle')),
            h('pre', { key: 'diag', className: 'cctDiag' },
              JSON.stringify(controller.diagnose(), null, 2)),
                ]),
              ]),

              h('section', { className: 'cctGroup', id: 'cct-motion', key: 'motion-group' }, [
                groupHead(4, 'group.motion.title', 'group.motion.hint'),
                h('div', { className: 'cctCard cctMotionCard', key: 'motion' }, [
                  h('label', { key: 'toggle', className: 'cctCheck' }, [
                    h('input', {
                      key: 'input', type: 'checkbox', checked: state.motion,
                      onChange: event => {
                        const { saveError } = controller.update({ motion: event.target.checked });
                        setStatus(saveError === null ? null
                          : { kind: 'err', text: `${t('status.saveFailed')}: ${saveError}` });
                      },
                    }),
                    t('motion.enable'),
                  ]),
                  h('div', { key: 'hint', className: 'cctHint' }, t('motion.hint')),
                ]),
                // ---- Custom Startup / Splash Animation ----------------------
                h('div', { className: 'cctCard', key: 'splash' }, [
            h('div', { className: 'cctTitle', key: 'title' }, t('splash.title')),
            h('div', { className: 'cctHint', key: 'hint' }, t('splash.hint')),
            h('label', { key: 'en', className: 'cctCheck' }, [
              h('input', {
                key: 'i', type: 'checkbox', checked: sp.enabled === true,
                onChange: event => setSplash('enabled', event.target.checked),
              }),
              t('splash.enable'),
            ]),
            h('div', { className: 'cctRow', key: 'kindRow' }, [
              h('label', { key: 'kl', className: 'cctInlineLabel' }, t('splash.kind')),
              h('select', {
                key: 'ks', className: 'cctSelect', 'data-role': 'splash-kind', value: sp.kind,
                onChange: event => setSplash('kind', event.target.value),
              }, [
                h('option', { key: 'p', value: 'preset' }, t('splash.kindPreset')),
                h('option', { key: 'i', value: 'image' }, t('splash.kindImage')),
                h('option', { key: 'v', value: 'video' }, t('splash.kindVideo')),
              ]),
              sp.kind === 'preset' ? h('select', {
                key: 'ps', className: 'cctSelect', 'data-role': 'splash-preset', value: sp.preset,
                onChange: event => setSplash('preset', event.target.value),
              }, SPLASH_PRESET_IDS.map(id => h('option', { key: id, value: id }, t(`splash.preset.${id}`))))
                : h('select', {
                  key: 'fs', className: 'cctSelect', 'data-role': 'splash-fit', value: sp.fit,
                  onChange: event => setSplash('fit', event.target.value),
                }, [
                  h('option', { key: 'cover', value: 'cover' }, t('bg.fitCover')),
                  h('option', { key: 'contain', value: 'contain' }, t('bg.fitContain')),
                ]),
            ]),
            h('div', { className: 'cctRow', key: 'exitRow' }, [
              h('label', { key: 'el', className: 'cctInlineLabel' }, t('splash.exit')),
              h('select', {
                key: 'es', className: 'cctSelect', 'data-role': 'splash-exit', value: sp.exit,
                onChange: event => setSplash('exit', event.target.value),
              }, SPLASH_EXIT_IDS.map(id => h('option', { key: id, value: id }, t(`splash.exit.${id}`)))),
            ]),
            sp.kind === 'preset' ? null : h('input', {
              key: 'spUrl', className: 'cctInputSmall', type: 'text',
              value: splashUrlDraft ?? (sp.source.startsWith('data:') || isIdbMediaSource(sp.source) ? '' : sp.source),
              placeholder: t(isIdbMediaSource(sp.source) ? 'splash.localMedia' : 'splash.urlPlaceholder'),
              spellCheck: false,
              onChange: event => setSplashUrlDraft(event.target.value),
              onBlur: () => {
                if (splashUrlDraft !== null && setSplash('source', splashUrlDraft)) setSplashUrlDraft(null);
              },
              onKeyDown: event => { if (event.key === 'Enter') event.currentTarget.blur(); },
            }),
            sp.kind === 'preset' ? null : h('div', { className: 'cctRow', key: 'spFileRow' }, [
              h('label', { key: 'f', className: 'cctButton', htmlFor: 'cct-splash-file' }, t('splash.pickMedia')),
              h('input', {
                key: 'i', id: 'cct-splash-file', type: 'file',
                accept: 'image/png,image/jpeg,image/webp,image/gif,image/avif,video/mp4,video/webm',
                style: { position: 'absolute', width: 1, height: 1, opacity: 0 },
                onChange: onPickSplashFile,
              }),
              h('button', {
                key: 'clr', type: 'button', className: 'cctButton',
                onClick: () => {
                  if (isIdbMediaSource(sp.source)) void mediaStore.remove(sp.source.slice(IDB_MEDIA_PREFIX.length)).catch(() => {});
                  setSplashUrlDraft(null);
                  setSplash('source', '');
                },
              }, t('splash.clear')),
            ]),
            h('div', { className: 'cctSlider', key: 'spDur' }, [
              h('div', { className: 'cctSliderRow', key: 'r' }, [
                h('label', { key: 'l', className: 'cctSliderLabel', htmlFor: 'cct-splash-dur' }, t('splash.duration')),
                h('span', { key: 'v', className: 'cctSliderValue' }, `${(sp.duration / 1000).toFixed(1)}s`),
              ]),
              h('input', {
                key: 's', id: 'cct-splash-dur', className: 'cctRange', type: 'range',
                min: 600, max: 6000, step: 200, value: sp.duration,
                style: { '--cct-progress': (sp.duration - 600) / 5400 },
                'aria-valuetext': `${(sp.duration / 1000).toFixed(1)}s`,
                onChange: event => setSplash('duration', Number(event.target.value)),
              }),
            ]),
            h('div', { className: 'cctRow', key: 'spTextRow' }, [
              h('input', {
                key: 't1', className: 'cctInputSmall cctGrow', type: 'text',
                value: sp.title, placeholder: t('splash.headline'),
                onChange: event => setSplash('title', event.target.value),
              }),
              h('input', {
                key: 't2', className: 'cctInputSmall cctGrow', type: 'text',
                value: sp.subtitle, placeholder: t('splash.subheadline'),
                onChange: event => setSplash('subtitle', event.target.value),
              }),
            ]),
            h('label', { key: 'skip', className: 'cctCheck' }, [
              h('input', {
                key: 'i', type: 'checkbox', checked: sp.skipOnClick !== false,
                onChange: event => setSplash('skipOnClick', event.target.checked),
              }),
              t('splash.skipOnClick'),
            ]),
            h('div', { className: 'cctRow', key: 'spActions' }, [
              h('button', {
                key: 'preview', type: 'button', className: 'cctButton',
                'data-role': 'splash-preview',
                onClick: () => { splashPlayer?.play(controller.get().splash, true); },
              }, t('splash.preview')),
            ]),
            splashStatus === null ? null : h('div', {
              key: 'spStatus', role: 'status',
              className: `cctStatus ${splashStatus.kind === 'ok' ? 'cctStatusOk' : 'cctStatusErr'}`,
            }, splashStatus.text),
                ]),
              ]),

              h('section', { className: 'cctGroup', id: 'cct-precision', key: 'precision' }, [
                groupHead(5, 'group.precision.title', 'group.precision.hint'),
                h('div', { className: 'cctCard', key: 'paste' }, [
            h('div', { className: 'cctTitle', key: 'title' }, t('paste.title')),
            h('textarea', {
              key: 'input',
              className: 'cctInput',
              value: draft,
              spellCheck: false,
              placeholder: t('paste.placeholder'),
              onChange: event => setDraft(event.target.value),
            }),
            h('div', { className: 'cctRow', key: 'row' }, [
              h('button', {
                key: 'apply',
                type: 'button',
                className: 'cctButton cctButtonPrimary',
                'data-role': 'apply',
                disabled: draft.trim() === '',
                onClick: onApply,
              }, t('paste.apply')),
              h('button', {
                key: 'reset',
                type: 'button',
                className: 'cctButton cctButtonDanger',
                'data-role': 'reset',
                disabled: applied === null,
                onClick: onReset,
              }, t('paste.reset')),
              h('button', {
                key: 'detail',
                type: 'button',
                className: 'cctButton',
                'data-role': 'detail',
                disabled: overrideRows.length === 0,
                onClick: () => setShowDetail(value => !value),
              }, showDetail ? t('paste.hideDetail') : format(t('paste.showDetail'), { count: overrideRows.length })),
              h('span', { key: 'spacer', className: 'cctGrow' }),
              h('button', {
                key: 'load',
                type: 'button',
                className: 'cctButton',
                'data-role': 'load',
                disabled: (applied?.css ?? '') === '' || applied?.css === draft,
                onClick: onLoadCurrent,
              }, t('paste.loadApplied')),
            ]),
            status === null ? null : h('div', {
              key: 'status',
              className: `cctStatus ${status.kind === 'ok' ? 'cctStatusOk' : 'cctStatusErr'}`,
            }, status.text),

            // ---- share code ------------------------------------------
            // A share code carries the CSS *and* the mapping options, so a
            // theme can be handed to someone else and look the same. The CSS
            // box alone could not do that.
            shareCode === '' ? null : h('div', { key: 'share' }, [
              h('div', { className: 'cctDivider', key: 'd' }),
              h('div', { className: 'cctHint', key: 'h' }, t('share.hint')),
              h('div', { className: 'cctShare', key: 'row' }, [
                h('code', { key: 'code', className: 'cctShareCode', title: shareCode },
                  `${shareCode.slice(0, 48)}…`),
                h('button', {
                  key: 'copy', type: 'button', className: 'cctButton',
                  'data-role': 'copy-share',
                  onClick: onCopyShare,
                }, copied === 'ok' ? t('share.copiedShort') : t('share.copy')),
              ]),
            ]),
          ]),

          h('div', { className: 'cctCard', key: 'mapping' }, [
            h('div', { className: 'cctTitle', key: 'title' }, t('mapping.title')),
            h('div', { className: 'cctHint', key: 'hint' }, t('mapping.hint')),
            h('div', { className: 'cctRow cctCheckGrid', key: 'row' }, [
              h('label', { key: 'borders', className: 'cctCheck' }, [
                h('input', {
                  key: 'i',
                  type: 'checkbox',
                  checked: options.borders !== 'off',
                  onChange: event => setOption('borders', event.target.checked ? 'soft' : 'off'),
                }),
                t('mapping.borders'),
              ]),
              h('label', { key: 'fonts', className: 'cctCheck' }, [
                h('input', {
                  key: 'i',
                  type: 'checkbox',
                  checked: options.fonts,
                  onChange: event => setOption('fonts', event.target.checked),
                }),
                t('mapping.fonts'),
              ]),
              h('label', { key: 'radius', className: 'cctCheck' }, [
                h('input', {
                  key: 'i',
                  type: 'checkbox',
                  checked: options.radius !== 'off',
                  onChange: event => setOption('radius', event.target.checked ? 'fit' : 'off'),
                }),
                t('mapping.radius'),
              ]),
              h('label', { key: 'extras', className: 'cctCheck' }, [
                h('input', {
                  key: 'i',
                  type: 'checkbox',
                  checked: options.extras,
                  onChange: event => setOption('extras', event.target.checked),
                }),
                t('mapping.extras'),
              ]),
              h('label', { key: 'status', className: 'cctCheck' }, [
                h('input', {
                  key: 'i',
                  type: 'checkbox',
                  checked: options.statusTint,
                  onChange: event => setOption('statusTint', event.target.checked),
                }),
                t('mapping.statusTint'),
              ]),
              h('label', { key: 'companion', className: 'cctCheck' }, [
                h('input', {
                  key: 'i',
                  type: 'checkbox',
                  checked: options.companion,
                  onChange: event => setOption('companion', event.target.checked),
                }),
                t('mapping.companion'),
              ]),
            ]),
          ]),

          // ---- readability audit ----------------------------------------
          // Measures the tokens this plugin actually produced, in the scheme
          // the user is looking at, against the WCAG 2.1 floor for each pair.
          audit === null || audit.checked === 0 ? null : h('div', { className: 'cctCard', key: 'audit' }, [
            h('div', { className: 'cctRow', key: 'head' }, [
              h('div', { className: 'cctTitle cctGrow', key: 't' }, format(t('audit.title'), {
                mode: audit.mode === 'dark' ? t('audit.dark') : t('audit.light'),
              })),
              h('span', {
                key: 'badge',
                className: 'cctBadge',
                'data-tone': audit.failing === 0 ? 'good' : 'bad',
              }, audit.failing === 0
                ? t('audit.allPass')
                : format(t('audit.failing'), { count: audit.failing })),
            ]),
            h('div', { className: 'cctHint', key: 'hint' }, t('audit.hint')),
            ...audit.rows.map(row => h('div', {
              key: row.id,
              className: 'cctAuditRow',
              'data-verdict': row.verdict,
              title: row.ratio === null
                ? t('audit.skipped')
                : `${row.id}: ${row.ratio}:1 (WCAG AA needs ${row.min}:1)`,
            }, [
              h('span', { key: 'n', className: 'cctAuditName' }, t(`audit.pair.${row.id}`)),
              h('span', { key: 'bar', className: 'cctAuditBar' }, [
                h('span', {
                  key: 'fill',
                  className: 'cctAuditFill',
                  style: {
                    width: `${Math.min(100, row.ratio === null ? 0 : (row.ratio / 12) * 100)}%`,
                    // Green past the floor, amber just under it, red when the
                    // text is genuinely hard to read at that size.
                    background: row.ratio === null
                      ? 'transparent'
                      : (row.verdict === 'fail'
                        ? (row.ratio >= row.min - 0.8
                          ? 'var(--dsw-alias-state-warn-primary)'
                          : 'var(--dsw-alias-state-error-primary)')
                        : 'var(--dsw-alias-state-success-primary)'),
                  },
                }),
              ]),
              h('span', { key: 'v', className: 'cctAuditScore' },
                row.ratio === null ? '—' : `${row.ratio.toFixed(1)}:1`),
            ])),
          ]),

          swatches.length === 0 ? null : h('div', { className: 'cctCard', key: 'preview' }, [
            h('div', { className: 'cctTitle', key: 'title' }, t('preview.title')),
            h('div', { className: 'cctHint', key: 'hint' }, t('preview.hint')),
            h('div', { className: 'cctSwatches', key: 'grid' }, swatches.map(([name, value]) => h('div', {
              key: name,
              className: 'cctSwatch',
              title: `${name}: ${value}`,
            }, [
              h('span', {
                key: 'chip',
                className: 'cctChip',
                style: { background: value },
              }),
              h('span', { key: 'text', className: 'cctSwatchText' }, [
                h('span', { key: 'n', className: 'cctSwatchName' }, name),
                h('span', { key: 'v', className: 'cctSwatchValue' }, value),
              ]),
            ]))),
          ]),

          warnings.length === 0 ? null : h('div', { className: 'cctCard', key: 'warn' }, [
            h('div', { className: 'cctTitle', key: 'title' }, t('warn.title')),
            h('ul', { key: 'list', className: 'cctWarnList' }, warnings.map((text, index) => h('li', {
              key: String(index),
            }, text))),
          ]),

          !showDetail || overrideRows.length === 0 ? null : h('div', { className: 'cctCard', key: 'detail' }, [
            h('div', { className: 'cctTitle', key: 'title' }, format(t('detail.title'), { count: overrideRows.length })),
            h('div', { className: 'cctHint', key: 'hint' }, t('detail.hint')),
            h('div', { className: 'cctSwatches', key: 'grid' }, overrideRows.map(row => h('div', {
              key: row.name,
              className: 'cctSwatch',
              title: `${row.name}\nlight: ${row.light}\ndark: ${row.dark}`,
            }, [
              h('span', {
                key: 'c1',
                className: 'cctChip',
                style: { background: row.light },
              }),
              h('span', {
                key: 'c2',
                className: 'cctChip',
                style: { background: row.dark },
              }),
              h('span', { key: 'text', className: 'cctSwatchText' }, [
                h('span', { key: 'n', className: 'cctSwatchName' }, row.name.replace(TOKEN_PREFIX, '')),
                h('span', { key: 'v', className: 'cctSwatchValue' }, row.dark),
              ]),
            ]))),
          ]),
              ]),
            ]),
          ]),
        ]);
      };
    }

    // ---------------------------------------------------------------------
    // Plugin body
    // ---------------------------------------------------------------------

    /**
     * Plugin entry.
     *
     * @param ctx - client cordis context.
     */
    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NAMESPACE, DICTIONARIES), 'custom-theme: dictionaries');
      const t = ctx.locale.bind(NAMESPACE);

      ctx.effect(() => {
        const tag = document.createElement('style');
        tag.dataset.plugin = PLUGIN_ID;
        tag.dataset.pluginCss = `${PLUGIN_ID}/section`;
        tag.textContent = CSS + REASONING_CSS + CONVERSATION_MANAGEMENT_CSS + SPLASH_CSS;
        document.head.appendChild(tag);
        return () => tag.remove();
      }, 'custom-theme: section stylesheet');

      // Windows window-drag repair. Independent of the wallpaper/glass
      // switches: a third-party overlay covers the whole window with
      // `-webkit-app-region:none`, which cancels DSH's draggable caption strip.
      // Scoped to `html[data-windows-titlebar]`, so other platforms get an
      // inert (but harmless) stylesheet.
      ctx.effect(() => {
        const dragCss = buildWindowDragCss();
        if (dragCss === '') return () => {};
        const tag = document.createElement('style');
        tag.dataset.plugin = PLUGIN_ID;
        tag.dataset.pluginCss = `${PLUGIN_ID}/window-drag`;
        tag.textContent = dragCss;
        document.head.appendChild(tag);
        return () => tag.remove();
      }, 'custom-theme: window drag repair');

      /** The theme service is a hard dependency; `inject` guarantees it here. */
      const resolveTheme = () => {
        const found = ctx.theme ?? ctx.get('theme');
        if (found === undefined || typeof found.overrideTokens !== 'function') return undefined;
        return found;
      };

      const controller = createController(resolveTheme);
      const splashPlayer = createSplashPlayer(t);

      /** Mount/unmount the optional floating quick-tweak dock (updates controls in-place so dragging never breaks). */
      const syncQuickDock = (() => {
        let root = null;
        let open = false;
        let builtOpen = null;
        let builtThemesSig = '';
        let refs = null;

        const remove = () => {
          if (root !== null) { root.remove(); root = null; }
          builtOpen = null;
          builtThemesSig = '';
          refs = null;
        };

        const syncValues = (st) => {
          if (refs === null) return;
          if (refs.themeCb) refs.themeCb.checked = st.enabled && st.suspended !== true;
          if (refs.bgCb) refs.bgCb.checked = st.backdrop.enabled;
          if (refs.glassCb) refs.glassCb.checked = st.backdrop.glass;
          for (const [key, entry] of Object.entries(refs.ranges)) {
            const val = st.backdrop[key] ?? 0;
            entry.label.textContent = `${entry.title} (${val})`;
            if (entry.input.value !== String(val)) entry.input.value = String(val);
          }
        };

        const render = () => {
          if (typeof document === 'undefined' || !document.body) return;
          const st = controller.get();
          if (st.quickDock !== true) { remove(); return; }
          if (root === null) {
            root = document.createElement('div');
            root.id = 'dsh-custom-theme-dock';
            root.setAttribute('data-window-drag-exclude', '');
            document.body.appendChild(root);
          }
          const themesSig = (st.savedThemes ?? []).map(x => `${x.id}:${x.name}`).join('|');
          if (builtOpen === open && builtThemesSig === themesSig && refs !== null) {
            syncValues(st);
            return;
          }
          builtOpen = open;
          builtThemesSig = themesSig;
          refs = { ranges: {} };
          root.textContent = '';

          if (open) {
            const panel = document.createElement('div');
            panel.className = 'cctDockPanel';
            const addToggle = (refKey, label, checked, onChange) => {
              const row = document.createElement('label');
              row.className = 'cctDockRow';
              const span = document.createElement('span');
              span.textContent = label;
              const inp = document.createElement('input');
              inp.type = 'checkbox';
              inp.checked = checked;
              inp.onchange = () => onChange(inp.checked);
              refs[refKey] = inp;
              row.append(span, inp);
              panel.appendChild(row);
            };
            addToggle('themeCb', t('dock.theme'), st.enabled && st.suspended !== true, (v) => {
              controller.update({ suspended: !v });
            });
            addToggle('bgCb', t('dock.bg'), st.backdrop.enabled, (v) => {
              controller.update({ backdrop: { enabled: v } });
            });
            addToggle('glassCb', t('dock.glass'), st.backdrop.glass, (v) => {
              controller.update({ backdrop: { glass: v } });
            });
            if (Array.isArray(st.savedThemes) && st.savedThemes.length > 0) {
              const row = document.createElement('div');
              row.className = 'cctDockRow';
              const sel = document.createElement('select');
              const opt0 = document.createElement('option');
              opt0.value = '';
              opt0.textContent = st.name || t('library.title');
              sel.appendChild(opt0);
              for (const item of st.savedThemes) {
                const opt = document.createElement('option');
                opt.value = item.id;
                opt.textContent = item.name;
                sel.appendChild(opt);
              }
              sel.onchange = () => {
                const chosen = st.savedThemes.find(x => x.id === sel.value);
                if (chosen) controller.update({ css: chosen.css, name: chosen.name, options: chosen.options, enabled: true, suspended: false });
              };
              const span = document.createElement('span');
              span.textContent = t('library.apply');
              row.append(span, sel);
              panel.appendChild(row);
            }
            const addRange = (title, key, min, max, val) => {
              const row = document.createElement('label');
              row.className = 'cctDockRow';
              const span = document.createElement('span');
              span.textContent = `${title} (${val})`;
              const inp = document.createElement('input');
              inp.type = 'range';
              inp.min = String(min);
              inp.max = String(max);
              inp.value = String(val);
              inp.oninput = () => controller.update({ backdrop: { [key]: Number(inp.value) } });
              refs.ranges[key] = { title, label: span, input: inp };
              row.append(span, inp);
              panel.appendChild(row);
            };
            addRange(t('bg.blur'), 'blur', 0, 40, st.backdrop.blur);
            addRange(t('bg.dim'), 'dim', 0, 70, st.backdrop.dim);
            addRange(t('bg.surfaceOpacity'), 'surfaceOpacity', 25, 95, st.backdrop.surfaceOpacity ?? 55);
            addRange(t('bg.glassBlur'), 'glassBlur', 0, 32, st.backdrop.glassBlur);
            root.appendChild(panel);
          }
          const pill = document.createElement('button');
          pill.type = 'button';
          pill.className = 'cctDockPill';
          pill.textContent = open ? '× ' + t('dock.title') : '🎨 ' + t('dock.title');
          pill.setAttribute('aria-label', t('dock.toggle'));
          pill.onclick = () => { open = !open; render(); };
          root.appendChild(pill);
        };
        return { render, remove };
      })();

      // Stack the saved theme as soon as the plugin runs, so a reload keeps it
      // even when the user never opens Settings. `theme` is injected, so the
      // service is already mounted and no retry loop is needed.
      ctx.effect(() => {
        controller.restore();
        splashPlayer.play(controller.get().splash, false);
        syncQuickDock.render();
        const unsub = controller.subscribe(() => syncQuickDock.render());
        return () => { unsub(); syncQuickDock.remove(); splashPlayer.stop(); controller.dispose(); };
      }, 'custom-theme: saved theme layer');


      const Section = makeSection(t, controller, splashPlayer);
      if (typeof ctx.inject === 'function') {
        registerReasoningSlider(ctx, t, controller);
        registerConversationManagement(ctx, t);
      }
      // `inject` runs per render, so the page follows a language switch without
      // re-registering the slot.
      ctx.slots.inject('settings.section', function* registerSection() {
        yield ctx.slots.register({
          name: 'settings.section',
          id: 'custom-theme',
          order: 32,
          label: () => t('nav'),
          inject: () => ({ t }),
        }, Section);
      });

      // `settings.section.icon` is a `list` slot the settings shell declares as
      // `{ kind: 'list', scope: 'root', inline: true }` and renders next to each
      // section label with `{ size, active }`. Without an entry the shell falls
      // back to a generic gear, so this section would look like every other
      // third-party one.
      ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
        name: 'settings.section.icon',
        id: 'custom-theme',
        order: 32,
      }, function CustomThemeIcon(props) {
        const size = typeof props?.size === 'number' ? props.size : 16;
        // A palette, drawn on a 16-unit grid so it stays crisp at 16px.
        return h('svg', {
          width: size,
          height: size,
          viewBox: '0 0 16 16',
          fill: 'none',
          'aria-hidden': 'true',
          focusable: 'false',
          style: { display: 'block' },
        }, [
          h('path', {
            key: 'outline',
            d: 'M8 1.75a6.25 6.25 0 1 0 0 12.5c.9 0 1.5-.55 1.5-1.3 0-.72-.55-1.2-.55-1.95 0-.7.57-1.25 1.3-1.25h.75A3.25 3.25 0 0 0 14.25 6.5C14.25 3.9 11.45 1.75 8 1.75Z',
            stroke: 'currentColor',
            'stroke-width': '1.3',
            'stroke-linejoin': 'round',
          }),
          h('circle', { key: 'dot-a', cx: '5.4', cy: '6.2', r: '0.95', fill: 'currentColor' }),
          h('circle', { key: 'dot-b', cx: '8.1', cy: '4.6', r: '0.95', fill: 'currentColor' }),
          h('circle', { key: 'dot-c', cx: '5.4', cy: '9.2', r: '0.95', fill: 'currentColor' }),
        ]);
      }));
    }

    return {
      name: PLUGIN_ID,
      inject: ['slots', 'locale', 'theme'],
      apply,
    };
  },
});
