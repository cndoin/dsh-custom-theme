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
    /**
 * Pure theme logic: turn a tweakcn / shadcn CSS paste into DSH `--dsw-*` token
 * overrides.
 *
 * This module is deliberately DOM-free and side-effect-free so it can be unit
 * tested with plain Node and inlined verbatim into the browser bundle. Only two
 * things are read out of a paste:
 *
 *   - CSS custom-property declarations (`--name: value;`), and
 *   - which block each one lives in (`:root` -> light, `.dark` -> dark).
 *
 * Every other construct a Tailwind theme file carries (@theme inline, @layer,
 * @apply, plain rules) is ignored except as block structure.
 *
 * No ESM imports are allowed here: build.mjs inlines this source verbatim into
 * a closure-factory browser artifact.
 *
 * @module dsh-custom-theme/core
 */

/** Longest accepted single CSS value; anything longer is not a theme value. */
const MAX_VALUE_LENGTH = 240;

/**
 * Substrings that must never reach a CSS custom property: a theme paste is
 * untrusted text, and these are the primitives a browser would actually fetch,
 * execute, or escape the declaration with.
 */
const FORBIDDEN_FRAGMENTS = [
  'url(', 'image(', 'image-set(', '-webkit-image-set(', 'cross-fade(', 'element(',
  'paint(', 'attr(', 'local(', '@import', '@charset', '@font-face',
  'expression(', 'javascript:', '<', '>', '`', '\\',
  '{', '}', ';',
];

/** The 32 colour variables tweakcn emits. Only these receive the bare-triplet fix. */
const COLOR_VARS = Object.freeze([
  'background', 'foreground',
  'card', 'card-foreground',
  'popover', 'popover-foreground',
  'primary', 'primary-foreground',
  'secondary', 'secondary-foreground',
  'muted', 'muted-foreground',
  'accent', 'accent-foreground',
  'destructive', 'destructive-foreground',
  'border', 'input', 'ring',
  'chart-1', 'chart-2', 'chart-3', 'chart-4', 'chart-5',
  'sidebar', 'sidebar-foreground',
  'sidebar-primary', 'sidebar-primary-foreground',
  'sidebar-accent', 'sidebar-accent-foreground',
  'sidebar-border', 'sidebar-ring',
]);

const COLOR_SET = new Set(COLOR_VARS);

/**
 * Variables that describe the theme as a whole rather than one colour scheme.
 * tweakcn writes them into both blocks; `@tracking-normal` and `@spacing` land
 * only in `:root`.
 */
const SHARED_VARS = Object.freeze([
  'font-sans', 'font-serif', 'font-mono',
  'radius', 'tracking-normal', 'spacing',
  'shadow-color', 'shadow-opacity', 'shadow-blur', 'shadow-spread',
  'shadow-x', 'shadow-y',
]);

const SHARED_SET = new Set(SHARED_VARS);

/** Variables that only exist inside Tailwind's `@theme inline` alias block. */
const DERIVED_VARS = new Set([
  'radius-sm', 'radius-md', 'radius-lg', 'radius-xl',
  'tracking-tighter', 'tracking-tight', 'tracking-wide', 'tracking-wider', 'tracking-widest',
]);

/**
 * Report whether one CSS value is safe to hand to `style.setProperty`.
 *
 * @param value - the normalized value.
 * @returns true when the value contains no fetch/execute/escape primitive.
 */
function isSafeValue(value) {
  if (typeof value !== 'string') return false;
  if (value.length === 0 || value.length > MAX_VALUE_LENGTH) return false;
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(value)) return false;
  const lower = value.toLowerCase();
  for (const fragment of FORBIDDEN_FRAGMENTS) {
    if (lower.includes(fragment.toLowerCase())) return false;
  }
  // `url (` with whitespace between the name and the parenthesis is still a
  // fetch primitive; the substring list above only catches the unspaced form.
  if (/\burl\s*\(/i.test(value)) return false;
  return true;
}

/**
 * Normalize one declared value.
 *
 * Tailwind v3 themes store colours as bare HSL triplets (`0 0% 9%`) because the
 * generated `tailwind.config` wraps them in `hsl(var(--primary))`. A bare
 * triplet is not a colour on its own, so it is wrapped here — exactly what
 * tweakcn's own importer does.
 *
 * A declaration whose value merely points back at itself (`--x: var(--x)` or
 * `var(--x, fallback)`) is a guaranteed-invalid value once it reaches the
 * browser, so it is dropped here too.
 *
 * @param raw - the text after the colon, before the semicolon.
 * @param name - the custom property name without leading dashes.
 * @returns the normalized value, or null when it must be dropped.
 */
function normalizeValue(raw, name) {
  let value = String(raw).trim();
  if (value === '') return null;
  value = value.replace(/!important\s*$/i, '').trim();
  value = value.replace(/\s+/g, ' ');
  if (value === '') return null;
  // A Tailwind v3 theme stores colours as bare HSL triplets: `<hue> <sat>% <l>%`
  // (e.g. `0 0% 9%`, `221.5 83.2% 53.1%`, `-120 50% 40%`, `120deg 50% 40%`).
  // Anchor on the two trailing percentages so only a genuine triplet is
  // wrapped; `\d*\.?\d+` rejects malformed numbers such as `1..2` and a bare
  // `.`. A trailing `deg` is stripped before wrapping so the result stays a
  // valid colour.
  const triplet = value.match(/^(-?\d*\.?\d+)(deg)?(\s+\d*\.?\d+%){2}$/i);
  if (COLOR_SET.has(name) && triplet !== null) {
    // `triplet[2]` is the optional `deg` suffix; drop it, keep the number.
    value = `hsl(${triplet[1]}${value.slice(triplet[1].length + (triplet[2] ? 3 : 0))})`;
  }
  if (!isSafeValue(value)) return null;
  // A custom property that refers to itself is a guaranteed-invalid value.
  if (isSelfReference(value, name)) return null;
  return value;
}

/** Whether `value` is `var(--name)` (with an optional fallback) for `name`. */
function isSelfReference(value, name) {
  if (typeof name !== 'string' || name === '') return false;
  const match = value.match(/^var\(\s*--([A-Za-z0-9_-]+)\s*(?:,[^)]*)?\)$/i);
  return match !== null && match[1] === name;
}

/**
 * Strip `/* … *``/` comments while preserving string literals.
 *
 * A brace or semicolon inside a comment is not syntax, and unterminated
 * comments are common in hand-trimmed pastes; the remainder is dropped rather
 * than guessed at.
 *
 * @param css - source text.
 * @returns source text with comments replaced by a single space.
 */
function stripComments(css) {
  let out = '';
  let index = 0;
  while (index < css.length) {
    const char = css[index];
    const next = css[index + 1];
    if (char === '/' && next === '*') {
      const end = css.indexOf('*/', index + 2);
      if (end === -1) return `${out} `;
      out += ' ';
      index = end + 2;
      continue;
    }
    if (char === '"' || char === "'") {
      const quote = char;
      out += char;
      index += 1;
      while (index < css.length) {
        const inner = css[index];
        if (inner === '\\' && index + 1 < css.length) {
          out += inner + css[index + 1];
          index += 2;
          continue;
        }
        out += inner;
        index += 1;
        if (inner === quote) break;
      }
      continue;
    }
    out += char;
    index += 1;
  }
  return out;
}

/**
 * Find the index of the `}` matching the `{` at `open`.
 *
 * @param text - source text.
 * @param open - index of the opening brace.
 * @returns index of the matching close brace, or the text length when unclosed.
 */
function matchBrace(text, open) {
  let depth = 0;
  let index = open;
  while (index < text.length) {
    const char = text[index];
    if (char === '"' || char === "'") {
      const quote = char;
      index += 1;
      while (index < text.length) {
        if (text[index] === '\\') { index += 2; continue; }
        if (text[index] === quote) { index += 1; break; }
        index += 1;
      }
      continue;
    }
    if (char === '{') depth += 1;
    else if (char === '}') {
      depth -= 1;
      if (depth === 0) return index;
    }
    index += 1;
  }
  return text.length;
}

/**
 * Collect every plain rule, descending through at-rules.
 *
 * `@theme inline` blocks are kept with a marker so the parser can salvage the
 * genuine font stacks v0 exports put there without importing the self-
 * referential aliases. A non-`inline` `@theme` carries real values and is
 * treated exactly like a `:root` palette block.
 *
 * A plain rule whose body contains another `{` (CSS nesting, e.g. an embedded
 * `@media`) is re-scanned with `collectRules` so the inner at-rule gets its own
 * block rather than being folded into the outer declarations.
 *
 * @param text - source text with comments removed.
 * @param state - inherited block context.
 * @param out - accumulator.
 * @returns the accumulator.
 */
function collectRules(text, state, out) {
  let index = 0;
  let prelude = '';
  while (index < text.length) {
    const char = text[index];
    if (char === '{') {
      const head = prelude.trim();
      prelude = '';
      const close = matchBrace(text, index);
      const body = text.slice(index + 1, close);
      index = close + 1;
      if (head.startsWith('@')) {
        const name = head.slice(1).split(/[\s({;]/)[0].toLowerCase();
        if (name === 'theme') {
          if (/\binline\b/i.test(head)) {
            // Tailwind v4's `@theme inline` is almost entirely self-referential
            // aliases (`--color-background: var(--background)`), which must be
            // dropped. But the v0 export puts *real* font stacks in there while
            // `:root` has no `--font-*` at all. Keep the block with a marker so
            // the parser can salvage genuine values without importing aliases.
            out.push({ prelude: '@theme', body, themeInline: true,
              conditional: state.conditional, darkMedia: state.darkMedia });
          } else {
            // A plain `@theme` is a real palette block, not an alias sheet.
            out.push({ prelude: ':root', body, themeInline: false,
              conditional: state.conditional, darkMedia: state.darkMedia });
          }
          continue;
        }
        const isConditional = name === 'media' || name === 'supports' || name === 'container';
        const darkMedia = state.darkMedia
          || (isConditional && name === 'media' && /prefers-color-scheme\s*:\s*dark/i.test(head));
        collectRules(body, {
          conditional: state.conditional || isConditional,
          darkMedia,
        }, out);
      } else if (head !== '') {
        // CSS nesting: declarations plus an inner at-rule sharing one body. Keep
        // the declarations that precede the first nested block, then recurse
        // into the remaining text so the inner rule is classified on its own.
        const nested = body.indexOf('{');
        if (nested !== -1) {
          const direct = body.slice(0, body.lastIndexOf(';', nested) + 1);
          if (direct.trim() !== '') {
            out.push({ prelude: head, body: direct, conditional: state.conditional, darkMedia: state.darkMedia });
          }
          collectRules(body.slice(body.lastIndexOf(';', nested) + 1), state, out);
        } else {
          out.push({ prelude: head, body, conditional: state.conditional, darkMedia: state.darkMedia });
        }
      }
      continue;
    }
    if (char === '}') { prelude = ''; index += 1; continue; }
    if (char === ';') {
      // A semicolon at this level terminates a *statement*, not a rule.
      // tweakcn's exports all start with
      //   @import "tailwindcss";
      //   @custom-variant dark (&:is(.dark *));
      // If those stay in `prelude`, the next `{` belongs to `:root` but its
      // head now starts with `@`, so the whole light palette gets mistaken for
      // an at-rule body and silently dropped. Clearing on `;` keeps each
      // statement separate — that was the single biggest reason community
      // themes appeared to do nothing.
      prelude = '';
      index += 1;
      continue;
    }
    prelude += char;
    index += 1;
  }
  return out;
}

/**
 * Remove a balanced `fn(...)` group (`:not`, `:is`, `:where`) from a selector,
 * including nested parentheses and comma-separated argument lists.
 *
 * @param selector - lowercased selector text.
 * @param fn - the pseudo-class name without the colon.
 * @returns the selector with every balanced `fn(...)` group removed.
 */
function stripFunctionalPseudo(selector, fn) {
  let out = selector;
  const open = `:${fn}(`;
  let at = out.indexOf(open);
  while (at !== -1) {
    let depth = 1;
    let i = at + open.length;
    while (i < out.length && depth > 0) {
      if (out[i] === '(') depth += 1;
      else if (out[i] === ')') depth -= 1;
      i += 1;
    }
    if (depth !== 0) break; // unbalanced: leave the rest alone
    out = out.slice(0, at) + out.slice(i);
    at = out.indexOf(open);
  }
  return out;
}

/**
 * Split a selector list on top-level commas only. Commas inside `:not(…)`,
 * `:is(…)` or an attribute value are arguments, not list separators.
 *
 * @param selector - one lowercased selector (may contain nested groups).
 * @returns the individual compound selectors.
 */
function splitSelectorList(selector) {
  const out = [];
  let depth = 0;
  let inAttr = false;
  let start = 0;
  for (let i = 0; i < selector.length; i += 1) {
    const ch = selector[i];
    if (ch === '[') { inAttr = true; continue; }
    if (ch === ']') { inAttr = false; continue; }
    if (inAttr) continue;
    if (ch === '(') { depth += 1; continue; }
    if (ch === ')') { depth = Math.max(0, depth - 1); continue; }
    if (ch === ',' && depth === 0) {
      out.push(selector.slice(start, i).trim());
      start = i + 1;
    }
  }
  out.push(selector.slice(start).trim());
  return out.filter(Boolean);
}

/**
 * Whether a compound selector contains a descendant combinator: whitespace
 * outside attribute brackets and functional pseudo-class parentheses.
 *
 * @param selector - one lowercased compound selector.
 * @returns true when the selector targets a descendant rather than the root.
 */
function hasDescendantCombinator(selector) {
  let depth = 0;
  let inAttr = false;
  for (let i = 0; i < selector.length; i += 1) {
    const ch = selector[i];
    if (ch === '[') { inAttr = true; continue; }
    if (ch === ']') { inAttr = false; continue; }
    if (inAttr) continue;
    if (ch === '(') { depth += 1; continue; }
    if (ch === ')') { depth = Math.max(0, depth - 1); continue; }
    if (/\s/.test(ch) && depth === 0) return true;
  }
  return false;
}

/**
 * Decide which colour scheme a rule's selector list targets.
 *
 * @param prelude - the selector text.
 * @returns `'light'`, `'dark'`, `'both'`, or `null` when the rule is not a palette block.
 */
function classifySelector(prelude) {
  const parts = splitSelectorList(String(prelude ?? '').toLowerCase());
  // A selector list containing a descendant combinator is not a palette block:
  // applying its declarations to a whole scheme was the old
  // `[data-theme="dark"] body` / `:root, .dark .card` bug. Reject the whole
  // rule rather than emit one scheme from a mixed list.
  if (parts.some(hasDescendantCombinator)) return null;

  let light = false;
  let dark = false;
  for (const selector of parts) {
    // Dark markers live on the selector itself, not inside a negation. Strip
    // balanced `:not(...)` groups (including comma-separated and nested
    // arguments): `:root:not(.dark, .night)` must stay light, while a real
    // `.dark` outside the negation still wins.
    const forDark = stripFunctionalPseudo(selector, 'not');
    const isDark = /\.dark\b/.test(forDark)
      || /\[data-theme\s*=\s*['"]?dark/.test(forDark)
      || /\[data-mode\s*=\s*['"]?dark/.test(forDark)
      || /data-ds-dark-theme/.test(forDark)
      || /\.dark-theme\b/.test(forDark)
      || /\.theme-dark\b/.test(forDark)
      || (/\[class~=/.test(forDark) && /dark/.test(forDark));
    if (isDark) { dark = true; continue; }

    // `[data-theme="light"]` (and `[data-mode="light"]`) is an explicit light
    // palette; the dark equivalents were handled above.
    if (/^\[data-(?:theme|mode)\s*=\s*['"]?light['"]?\]$/.test(selector)) { light = true; continue; }

    // A compound `:root`/`html`/`:host`/`body` with attributes, classes or
    // pseudo-classes is still the light palette (`:root.light`,
    // `html[data-theme="light"]`, `body:not(.dark)`, `:root:not(:is(.dark))`).
    // A trailing `.dark` or `.theme-dark` would have been caught by `isDark`.
    const withoutAttributes = selector.replace(/\[[^\]]*\]/g, '');
    const base = /^(:root|:host|html|body)(?::root)?/.exec(withoutAttributes);
    let isLight = false;
    if (base !== null) {
      const rest = withoutAttributes.slice(base[0].length);
      // The remainder may be any chain of classes, IDs and functional
      // pseudo-classes, but must not contain a descendant or a stray token.
      isLight = stripFunctionalPseudo(stripFunctionalPseudo(stripFunctionalPseudo(rest, 'not'), 'is'), 'where')
        .replace(/\.[A-Za-z0-9_-]+/g, '')
        .replace(/#[A-Za-z0-9_-]+/g, '').trim() === '';
    }
    if (!isLight) isLight = /^(:root|html)(?:\[[^\]]*\])+$/.test(selector)
      || /^:host\([^)]*\)$/.test(selector);
    if (isLight) light = true;
  }
  if (light && dark) return 'both';
  if (dark) return 'dark';
  if (light) return 'light';
  return null;
}

/** Match one declaration inside a block body. */
const DECLARATION = /--([A-Za-z0-9_-]+)\s*:\s*([^;{}]+)/g;

/**
 * Parse a tweakcn (or shadcn) theme paste into per-scheme variable maps.
 *
 * @param css - the pasted text.
 * @returns a parsed theme.
 */
function parseThemeCss(css) {
  const warnings = [];
  const light = {};
  const dark = {};
  const lightConditional = {};
  const darkConditional = {};
  let groupedBoth = false;

  const source = sanitizePaste(css);
  if (typeof source !== 'string' || source.trim() === '') {
    return {
      light, dark, shared: {}, warnings: ['empty input'], counts: { light: 0, dark: 0 }, source: 'css',
    };
  }

  const rules = collectRules(stripComments(source), { conditional: false, darkMedia: false }, []);
  if (rules.length === 0) warnings.push('no CSS rules found');

  // `@theme inline` in a v0 export carries the real font stacks, while the
  // editor's own v4 export only puts `var(--font-sans)` self-references there.
  // Salvage the former, ignore the latter. These are shared (not per-scheme)
  // values, so they land in `shared` and never touch the colour maps.
  const themeFonts = {};
  for (const rule of rules) {
    if (rule.themeInline !== true) continue;
    DECLARATION.lastIndex = 0;
    let m = DECLARATION.exec(rule.body);
    while (m !== null) {
      const name = m[1];
      const raw = m[2].trim();
      // Keep only font stacks whose value is a literal, not `var(--font-sans)`.
      if (/^font-(sans|serif|mono)$/.test(name) && !raw.includes('var(')) {
        const value = normalizeValue(raw, name);
        if (value !== null && isSafeFontStack(value)) themeFonts[name] = value;
      }
      m = DECLARATION.exec(rule.body);
    }
  }

  for (const rule of rules) {
    if (rule.themeInline === true) continue;
    let target = classifySelector(rule.prelude);
    if (target === null) continue;
    // A `:root` block inside `@media (prefers-color-scheme: dark)` is the dark palette.
    if (rule.darkMedia && target === 'light') target = 'dark';
    if (target === 'both') {
      warnings.push(`selector "${rule.prelude}" targets both schemes; applied to both`);
      // A grouped `:root, .dark` selector explicitly declares ONE palette for
      // both schemes. That is the author's choice, not tweakcn's silent
      // light-into-dark copy, so companion derivation must leave it alone.
      groupedBoth = true;
    }

    DECLARATION.lastIndex = 0;
    let match = DECLARATION.exec(rule.body);
    while (match !== null) {
      const name = match[1];
      const value = normalizeValue(match[2], name);
      if (value !== null) {
        if (DERIVED_VARS.has(name)) {
          warnings.push(`ignored derived variable --${name} (Tailwind @theme alias)`);
        } else if (target === 'both') {
          // A grouped selector (`:root, .dark { … }`) declares one palette for
          // both schemes. Writing only to `light` leaves `dark` empty, and
          // `overrideTokens` then emits no colour pair at all — the theme
          // silently does nothing. Both schemes must receive the declaration.
          (rule.conditional ? lightConditional : light)[name] = value;
          (rule.conditional ? darkConditional : dark)[name] = value;
        } else if (target === 'light') {
          (rule.conditional ? lightConditional : light)[name] = value;
        } else if (target === 'dark') {
          (rule.conditional ? darkConditional : dark)[name] = value;
        }
      } else {
        warnings.push(`dropped unsafe or empty value for --${name}`);
      }
      match = DECLARATION.exec(rule.body);
    }
  }

  // Conditional blocks are a fallback only: an explicit block always wins.
  for (const [name, value] of Object.entries(lightConditional)) {
    if (!(name in light)) light[name] = value;
  }
  for (const [name, value] of Object.entries(darkConditional)) {
    if (!(name in dark)) dark[name] = value;
  }

  const shared = {};
  for (const name of SHARED_VARS) {
    const value = light[name] ?? dark[name];
    if (value !== undefined) shared[name] = value;
  }
  // A literal font stack salvaged from v0's `@theme inline` fills the slot only
  // when the palette blocks did not declare one themselves.
  for (const [name, value] of Object.entries(themeFonts)) {
    if (shared[name] === undefined) shared[name] = value;
  }

  const counts = { light: Object.keys(light).length, dark: Object.keys(dark).length };
  if (counts.light === 0 && counts.dark === 0) warnings.push('no theme variables found in the paste');
  if (counts.light > 0 && counts.dark === 0) warnings.push('no dark block: dark mode keeps the built-in palette');
  if (counts.dark > 0 && counts.light === 0) warnings.push('no light block: light mode keeps the built-in palette');

  // A very large share of tweakcn community themes ship one palette only: the
  // `.dark` block is a copy of `:root` with, at most, different shadow values.
  // That is tweakcn's own behaviour (`mergePresetWithDefaults` spreads `light`
  // into `dark`), so it is not a paste error — but it does mean switching
  // Light/Dark in Harness shows no difference. Flag it so the user understands
  // why, and let `deriveCompanion` fill in the missing scheme.
  if (isSingleScheme(light, dark)) warnings.push('single-scheme theme: light and dark palettes are identical');

  const result = { light, dark, shared, warnings, counts, source: 'css' };
  if (groupedBoth) {
    // Non-enumerable: does not disturb deepEqual / key comparisons of the parse
    // result, but lets ensureTwoSchemes honour the explicit grouped declaration.
    Object.defineProperty(result, 'groupedBoth', { value: true, enumerable: false });
  }
  return result;
}

/** True when a paste explicitly grouped both schemes into one palette block. */
function isExplicitlyGrouped(parsed) {
  return parsed?.groupedBoth === true;
}

/**
 * Decide whether two schemes are really the same palette.
 *
 * Only colour variables count: a theme whose `.dark` differs from `:root` just
 * in shadow geometry or letter-spacing still has one colour scheme.
 *
 * There is no `compared >= 8` gate any more: seven identical variables are as
 * single-scheme as forty. Differences are measured perceptually, so a value
 * rewritten into an indistinguishable colour (`#fff` vs `#feffff`) does not
 * count as a second scheme. A small share of genuinely different variables is
 * still tolerated (tweakcn's community exports differ in `sidebar-border` and
 * `sidebar-ring` while shipping one palette everywhere else).
 *
 * @param light - the light variable map.
 * @param dark - the dark variable map.
 * @returns true when both schemes resolve to the same colours.
 */
function isSingleScheme(light, dark) {
  const colours = COLOR_VARS.filter(name => !/^shadow|^font|^radius|^tracking|^spacing/.test(name));
  let compared = 0;
  let different = 0;
  for (const name of colours) {
    const a = light[name];
    const b = dark[name];
    if (a === undefined || b === undefined) continue;
    compared += 1;
    if (a === b) continue;
    const la = luminance(a);
    const lb = luminance(b);
    // Visually identical values in different notations are not a difference.
    if (la !== null && lb !== null && Math.abs(la - lb) < 0.004) continue;
    different += 1;
  }
  return compared > 0 && different / compared < 0.1;
}

/** Colour variables that denote ink (text), not a surface. */
const INK_VARS = /^(foreground|card-foreground|popover-foreground|primary-foreground|secondary-foreground|muted-foreground|accent-foreground|destructive-foreground|sidebar-foreground|sidebar-primary-foreground|sidebar-accent-foreground)$/;

/**
 * Shift a colour into the opposite scheme, keeping its hue and chroma.
 *
 * A full inversion (`1 - L`) sends a near-white page to near-black, which is
 * harsher than any real dark theme: shadcn dark pages sit around L≈0.20 and
 * light pages around L≈0.98. So the target is a measured band, not a mirror.
 *
 * Ink and surfaces must move in *opposite* directions: on a light page the ink
 * is dark, on a dark page the ink is bright. `isInk` carries that distinction —
 * without it a derived white-on-white or black-on-black scheme is illegible.
 *
 * `span` is the original scheme's lightness range. Mapping the whole range onto
 * a target band (rather than clamping every colour to one value) preserves the
 * ladder: card, muted and border stay distinguishable from the page.
 *
 * @param value - a CSS colour.
 * @param towardDark - true to build a dark version, false for a light version.
 * @param isInk - true when the variable is text rather than a surface.
 * @param span - `{ min, max }` lightness of the base scheme's surfaces.
 * @returns the shifted colour.
 */
function shiftScheme(value, towardDark, isInk = false, span = { min: 0, max: 1 }) {
  const lightness = luminance(value);
  if (lightness === null) return value;

  const min = Number.isFinite(span?.min) ? span.min : 0;
  const max = Number.isFinite(span?.max) ? span.max : 1;

  let target;
  if (isInk) {
    target = towardDark ? 0.88 : 0.25;
  } else {
    // Normalise within the source ladder, then place it in the target band.
    const width = Math.max(0.001, max - min);
    const position = Math.min(1, Math.max(0, (lightness - min) / width));
    // Surfaces span a narrow band around the page: raised ones are slightly
    // lighter in a dark scheme, slightly darker in a light one.
    const low = towardDark ? 0.16 : 0.9;
    const high = towardDark ? 0.32 : 1.0;
    target = towardDark ? low + (1 - position) * (high - low) : high - position * (high - low);
  }

  const other = target > lightness ? 'white' : 'black';
  const distance = other === 'white' ? 1 - lightness : lightness;
  const goal = other === 'white' ? 1 - target : target;
  if (distance <= 0) return value;
  // Keep enough of the original to land near the target band, but never less
  // than 12% so a slight tint survives instead of becoming a flat neutral.
  const keep = Math.round(Math.max(12, Math.min(100, (goal / distance) * 100)));
  return mixWith(value, other, keep);
}

/** Pick the first readable surface colour from a scheme, for direction inference. */
function readableSurface(parsed, mode, candidates) {
  for (const name of candidates) {
    const value = pick(parsed, mode, name);
    if (value === null) continue;
    const level = luminance(value);
    if (level !== null) return level > 0.55;
  }
  return null;
}

/**
 * Synthesise the missing colour scheme from a single-scheme theme.
 *
 * tweakcn community exports frequently declare the same palette under `:root`
 * and `.dark`. Harness needs two real schemes or switching Light/Dark does
 * nothing. The single palette is kept in the scheme it was *designed* for
 * (a black page is a dark theme, whatever tweakcn calls the blocks), and the
 * other scheme is derived from it. Emphasis colours the author chose —
 * primary, destructive, ring, chart — are kept in both schemes: those are brand
 * decisions, not lightness decisions.
 *
 * The direction is inferred with a THREE-state test: an unreadable background
 * (var(), 8-digit hex, NaN) is "unknown", not "dark", so a light theme is
 * never mistaken for a dark one. Other readable surfaces are consulted, and
 * only if none can be read do we default to light (the common case).
 *
 * The parsed object is never mutated; a new one is returned.
 *
 * @param parsed - the parse result.
 * @returns a parse result with both schemes populated.
 */
function deriveCompanion(parsed) {
  const surfaces = ['background', 'card', 'popover', 'muted', 'secondary', 'accent', 'sidebar'];
  const lightRead = readableSurface(parsed, 'light', surfaces);
  const darkRead = readableSurface(parsed, 'dark', surfaces);
  // `baseIsDark === true` only when a readable surface says dark. Unknown and
  // light both keep the original palette in the light slot.
  const baseIsDark = lightRead === false || (lightRead === null && darkRead === false);
  const keepAsIs = /^(primary|primary-foreground|destructive|destructive-foreground|ring|chart-[1-5])$/;

  // Build the companion from the single palette the author supplied.
  // Measure the source ladder so the derived one keeps its internal ordering.
  const surfaceVars = ['background', 'card', 'popover', 'muted', 'secondary', 'accent',
    'border', 'input', 'sidebar', 'sidebar-border', 'sidebar-accent'];
  const levels = surfaceVars
    .map(name => luminance(parsed.light[name]))
    .filter(level => level !== null);
  const span = levels.length > 0
    ? { min: Math.min(...levels), max: Math.max(...levels) }
    : { min: 0, max: 1 };

  const companion = {};
  for (const [name, value] of Object.entries(parsed.light)) {
    if (SHARED_SET.has(name)) continue;
    companion[name] = keepAsIs.test(name)
      ? value
      : shiftScheme(value, !baseIsDark, INK_VARS.test(name), span);
  }

  const light = baseIsDark ? companion : { ...parsed.light };
  const dark = baseIsDark ? { ...parsed.light } : companion;

  return {
    ...parsed,
    light,
    dark,
    counts: { light: Object.keys(light).length, dark: Object.keys(dark).length },
    warnings: parsed.warnings.filter(w => w !== 'single-scheme theme: light and dark palettes are identical'),
  };
}

/**
 * Guarantee that both colour schemes have a palette before mapping.
 *
 * `overrideTokens` insists on a `{ light, dark }` pair for every token. A paste
 * that declares only `:root` (very common — users copy one block from a blog)
 * used to produce *zero* tokens, i.e. the plugin silently did nothing. Three
 * cases are handled here:
 *
 *   - both schemes present and genuinely different — untouched;
 *   - both present but identical (tweakcn's `mergePresetWithDefaults` copies
 *     light into dark) — derive a companion scheme;
 *   - only one scheme present — use it for both, then derive the other so the
 *     Light/Dark switch still shows a difference.
 *
 * @param parsed - the parse result.
 * @param enabled - whether to synthesise a second scheme.
 * @returns the parse result to map from.
 */
function ensureTwoSchemes(parsed, enabled) {
  const hasLight = Object.keys(parsed.light ?? {}).length > 0;
  const hasDark = Object.keys(parsed.dark ?? {}).length > 0;
  if (!hasLight && !hasDark) return parsed;

  // A single declared block must be mirrored into the missing map even when
  // companion derivation is off: without it `overrideTokens` has no pair to
  // emit and the whole theme collapses to zero tokens. Filling is mandatory;
  // deriving a *different* companion is the optional part.
  if (!hasLight || !hasDark) {
    const source = hasLight ? parsed.light : parsed.dark;
    const filled = {
      ...parsed,
      light: { ...source },
      dark: { ...source },
      counts: { light: Object.keys(source).length, dark: Object.keys(source).length },
      warnings: (parsed.warnings ?? []).filter(w =>
        w !== 'no dark block: dark mode keeps the built-in palette'
        && w !== 'no light block: light mode keeps the built-in palette'),
    };
    return enabled && !isExplicitlyGrouped(parsed) ? deriveCompanion(filled) : filled;
  }

  if (!enabled) return parsed;
  if (isExplicitlyGrouped(parsed)) return parsed;
  if (!isSingleScheme(parsed.light, parsed.dark)) return parsed;
  return deriveCompanion(parsed);
}

/** True when a section is a non-empty object of declarations. */
function usableSection(section) {
  return section !== null && typeof section === 'object' && !Array.isArray(section)
    && Object.keys(section).length > 0;
}

/** Pick the first non-empty section out of a list of candidates. */
function firstUsable(...sections) {
  return sections.find(usableSection) ?? null;
}

/**
 * Map a tweakcn registry payload (`/r/themes/{id}` JSON) onto the same shape.
 *
 * Accepts: a bare `{ light, dark }`, `{ cssVars: { theme, light, dark } }`,
 * `{ theme: { light, dark } }` with sibling `light`/`dark`, a registry index
 * `{ items: [...] }`, and a top-level array of any of those. An empty
 * `cssVars`/`theme` wrapper never shadows a usable sibling section.
 *
 * @param payload - parsed JSON with a `cssVars` object.
 * @returns a parsed theme.
 */
function parseThemeJson(payload) {
  const warnings = [];
  let source = payload;
  let name = '';

  const collectName = (obj, force = false) => {
    if ((name === '' || force) && obj !== null && typeof obj === 'object' && typeof obj.name === 'string') {
      name = obj.name;
    }
  };
  collectName(payload);

  // A top-level array, or a registry index's `items[]`: take the first entry
  // that actually carries a usable section. An all-empty item must not stop the
  // search, and if none is usable we still try the outer object's own sections.
  let candidates = [];
  if (Array.isArray(source)) {
    candidates = source;
  } else if (source !== null && typeof source === 'object' && Array.isArray(source.items)) {
    candidates = source.items;
  }
  let chosen = null;
  for (const item of candidates) {
    if (item === null || typeof item !== 'object') continue;
    const vars = item.cssVars;
    const found = firstUsable(vars?.light, vars?.dark, vars?.theme,
      item.theme?.light, item.theme?.dark, item.theme, item.light, item.dark);
    if (found !== null) { chosen = item; collectName(item, true); break; }
  }
  if (chosen !== null) source = chosen;

  // Find the first non-empty section across all supported wrappers. `??` used
  // to pick an empty `{}` and then stop, discarding real values in `theme` or
  // in bare `light`/`dark`.
  const outerTheme = source?.theme;
  let cssVars = firstUsable(
    source?.cssVars?.light, source?.cssVars?.dark, source?.cssVars?.theme,
    source?.cssVars,
    outerTheme?.light, outerTheme?.dark, outerTheme,
    source?.light, source?.dark,
  );
  if (cssVars === null) {
    cssVars = firstUsable(source?.cssVars, outerTheme);
  }
  // A wrapper whose only keys are `light`/`dark`/`theme` is a cssVars object
  // itself; a bare `{ light, dark }` is used directly.
  const asSections = (obj) => {
    if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) return null;
    const hasSections = ['light', 'dark', 'theme'].some(key => key in obj);
    return hasSections ? obj : null;
  };
  let sections = asSections(cssVars);
  if (sections === null) {
    sections = firstUsable(
      asSections(source?.cssVars), asSections(outerTheme), asSections(source),
    );
  }
  if (sections === null) sections = {};

  // tweakcn's registry JSON uses the *editor* field names; the CSS export uses
  // the emitted variable names. Normalise back to the CSS spelling.
  const alias = {
    'shadow-offset-x': 'shadow-x',
    'shadow-offset-y': 'shadow-y',
    'letter-spacing': 'tracking-normal',
  };
  const read = (section) => {
    const out = {};
    if (!usableSection(section)) return out;
    for (const [rawName, rawValue] of Object.entries(section)) {
      if (typeof rawValue !== 'string') continue;
      const name = alias[rawName] ?? rawName;
      const value = normalizeValue(rawValue, name);
      if (value !== null && !DERIVED_VARS.has(name)) out[name] = value;
    }
    return out;
  };
  const themeSection = read(sections.theme);
  const light = { ...themeSection, ...read(sections.light) };
  const dark = { ...themeSection, ...read(sections.dark) };
  // A wrapper that is itself a flat declaration table (no light/dark split)
  // still carries values; treat it as both schemes.
  if (Object.keys(light).length === 0 && Object.keys(dark).length === 0
    && sections !== source?.cssVars && sections !== outerTheme) {
    const flat = read(sections);
    Object.assign(light, flat);
    Object.assign(dark, flat);
  }
  const shared = {};
  for (const name of SHARED_VARS) {
    if (light[name] !== undefined) shared[name] = light[name];
    else if (dark[name] !== undefined) shared[name] = dark[name];
  }
  const counts = { light: Object.keys(light).length, dark: Object.keys(dark).length };
  if (counts.light === 0 && counts.dark === 0) warnings.push('no theme variables found in the JSON');
  else if (counts.light === 0) warnings.push('JSON light section is empty or missing');
  else if (counts.dark === 0) warnings.push('JSON dark section is empty or missing');
  return { light, dark, shared, warnings, counts, source: 'json', name };
}

/**
 * Strip the non-CSS wrapping people routinely paste around a theme.
 *
 * Users copy from a README, a chat message or a docs site, so the clipboard
 * often contains a Markdown fence, a "Here is my theme:" sentence, or a BOM.
 * `collectRules` accumulates text into a selector prelude until it sees `{`, so
 * any leading prose becomes part of the selector and the real `:root {` is
 * misread as an at-rule — silently dropping the whole light palette.
 *
 * Bare JSON has no `--name:` declarations, so the old guard returned the whole
 * paste unchanged. Fences are now stripped unconditionally (for both CSS and
 * JSON), and prose is dropped by locating the first real construct: a JSON
 * object/array, or a CSS line. A prose line containing a JSON object is cut
 * down to that object.
 *
 * @param text - raw pasted text.
 * @returns the cleaned text.
 */
function sanitizePaste(text) {
  if (typeof text !== 'string') return '';
  let out = text.replace(/^\uFEFF/, '');

  // Markdown fences: ```css … ``` (also ~~~), with or without a language tag.
  // Applied unconditionally: a fenced JSON payload has no CSS variable
  // declarations, so the old "contains --name:" guard left it wrapped.
  const fence = out.match(/^\s*(?:```|~~~)[^\n]*\n([\s\S]*?)(?:```|~~~)\s*$/m);
  if (fence !== null) out = fence[1];

  // A JSON object/array embedded in prose: keep from the first brace/bracket
  // through the matching close. This also handles a BOM-only/whitespace prefix
  // and a trailing "hope it helps" sentence.
  const jsonStart = out.search(/[{[]/);
  if (jsonStart !== -1) {
    const openChar = out[jsonStart];
    const closeChar = openChar === '{' ? '}' : ']';
    const jsonEnd = out.lastIndexOf(closeChar);
    if (jsonEnd > jsonStart) {
      const candidate = out.slice(jsonStart, jsonEnd + 1);
      // Only treat it as JSON when it really parses; CSS also contains braces.
      try {
        JSON.parse(candidate);
        return candidate.trim();
      } catch {
        // Not JSON — fall through to CSS prose handling.
      }
    }
  }

  if (!/--[A-Za-z0-9_-]+\s*:/.test(out)) return out;

  // Drop prose lines before the first CSS construct. A line is kept when it
  // looks like CSS: an at-rule, a selector, a variable declaration, a comment
  // or a closing brace. Everything before that is discarded.
  const lines = out.split(/\r?\n/);
  const firstCss = lines.findIndex(line => {
    const t = line.trim();
    return t.startsWith('@') || t.startsWith(':root') || t.startsWith('.dark')
      || t.startsWith('html') || t.startsWith('body') || t.startsWith(':host')
      || t.startsWith('[data-') || t.startsWith('--') || t.startsWith('/*')
      || t.startsWith('}') || t.startsWith('{')
      || /^[.#:[a-z][^{]*\{/.test(t);
  });
  if (firstCss > 0) out = lines.slice(firstCss).join('\n');
  return out;
}

/**
 * Accept either a CSS paste or a tweakcn registry JSON payload.
 *
 * Fences, BOM and surrounding prose are stripped unconditionally first, then
 * the first balanced JSON object/array is parsed (a top-level JSON array is
 * accepted too). Only when no JSON object is present is the text treated as
 * CSS.
 *
 * @param text - whatever the user pasted.
 * @returns a parsed theme.
 */
function parseThemeInput(text) {
  let trimmed = typeof text === 'string' ? sanitizePaste(text).trim() : '';
  if (trimmed === '') {
    return parseThemeCss('');
  }
  // A share code is recognised before anything else: it is the one input that is
  // neither CSS nor JSON, and failing it as "no theme variables found" would
  // hide the real cause.
  if (trimmed.includes(SHARE_PREFIX)) {
    const shared = decodeShareCode(trimmed);
    if (shared.ok === true) {
      const result = parseThemeInput(shared.css);
      return { ...result, shareName: shared.name, shareOptions: shared.options };
    }
    return {
      light: {}, dark: {}, shared: {},
      warnings: [`share code could not be read (${shared.reason})`],
      counts: { light: 0, dark: 0 },
      source: 'share',
    };
  }
  // A JSON payload starts with `{` (or `[` for a top-level array). A CSS paste
  // can start with `[` too (`[data-theme="dark"]{…}`), so the array case is
  // attempted as JSON first and falls back to CSS on a parse failure.
  if (trimmed.startsWith('{')) return parseJsonInput(trimmed);
  if (trimmed.startsWith('[')) {
    try {
      JSON.parse(stripJsonComments(trimmed));
    } catch {
      return parseThemeCss(trimmed);
    }
    return parseJsonInput(trimmed);
  }
  // Base16 / Base24 YAML (e.g. `base00: "1e1e2e"` without CSS custom properties).
  if (/^\s*base00\s*:/im.test(trimmed) && !/--[A-Za-z0-9_-]+\s*:/.test(trimmed)) {
    return parseBase16Theme(trimmed);
  }
  return parseThemeCss(trimmed);
}

/**
 * Strip `//`, `/* ... *\/` comments and trailing commas from JSONC payloads
 * (VS Code color theme files routinely include both).
 */
function stripJsonComments(text) {
  if (typeof text !== 'string') return '';
  let out = '';
  let inString = false;
  let escape = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];
    if (inString) {
      out += ch;
      if (escape) escape = false;
      else if (ch === '\\') escape = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }
    if (ch === '/' && next === '/') {
      while (i < text.length && text[i] !== '\n') i += 1;
      if (i < text.length) out += '\n';
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) i += 1;
      i += 1;
      continue;
    }
    out += ch;
  }
  // Remove trailing commas before `}` or `]` outside strings.
  return out.replace(/,\s*([}\]])/g, '$1');
}

/** Parse a verified JSON (or JSONC) string, routing tweakcn, VS Code, and Base16 formats. */
function parseJsonInput(text) {
  let payload;
  try {
    payload = JSON.parse(text);
  } catch {
    try {
      payload = JSON.parse(stripJsonComments(text));
    } catch {
      return {
        light: {}, dark: {}, shared: {},
        warnings: ['input starts like JSON but could not be parsed; paste the CSS export instead'],
        counts: { light: 0, dark: 0 },
        source: 'json',
      };
    }
  }
  // VS Code theme JSON: carries a `colors` map with dot-separated workbench keys.
  if (isVsCodeThemePayload(payload)) {
    return parseVsCodeTheme(payload);
  }
  // Base16 / Base24 JSON: carries `base00`..`base0F` at top-level or under `palette`.
  if (isBase16Payload(payload)) {
    return parseBase16Theme(payload);
  }
  return parseThemeJson(payload);
}

/** Detect a VS Code color theme JSON object. */
function isVsCodeThemePayload(payload) {
  if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) return false;
  if (payload.colors === null || typeof payload.colors !== 'object' || Array.isArray(payload.colors)) return false;
  const keys = Object.keys(payload.colors);
  return keys.some(k => k.includes('.'));
}

/** Detect a Base16 / Base24 JSON object. */
function isBase16Payload(payload) {
  if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) return false;
  const bag = (payload.palette && typeof payload.palette === 'object') ? payload.palette : payload;
  return typeof bag.base00 === 'string' && (typeof bag.base05 === 'string' || typeof bag.base0D === 'string');
}

/** Normalize a hex string that may omit `#` or carry 8-digit RGBA alpha. */
function normalizeHexColor(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().replace(/^['"]|['"]$/g, '');
  if (/^[0-9a-f]{6}$/i.test(trimmed)) return `#${trimmed.toLowerCase()}`;
  if (/^[0-9a-f]{3}$/i.test(trimmed)) return `#${trimmed.toLowerCase()}`;
  if (/^#[0-9a-f]{8}$/i.test(trimmed)) {
    // Strip alpha only when fully opaque (`ff`); keep translucent hex as rgba().
    const alphaHex = trimmed.slice(7, 9).toLowerCase();
    if (alphaHex === 'ff') return trimmed.slice(0, 7).toLowerCase();
    const r = parseInt(trimmed.slice(1, 3), 16);
    const g = parseInt(trimmed.slice(3, 5), 16);
    const b = parseInt(trimmed.slice(5, 7), 16);
    const a = Math.round((parseInt(alphaHex, 16) / 255) * 100) / 100;
    return `rgba(${r}, ${g}, ${b}, ${a})`;
  }
  return isSafeValue(trimmed) ? trimmed : null;
}

/**
 * Parse a VS Code color theme JSON payload into the canonical single-scheme
 * structure; `ensureTwoSchemes` / `deriveCompanion` then synthesizes the
 * opposite mode automatically.
 */
function parseVsCodeTheme(payload) {
  const warnings = [];
  const colors = payload?.colors && typeof payload.colors === 'object' ? payload.colors : {};
  const name = typeof payload?.name === 'string' ? payload.name.trim() : '';
  const first = (...keys) => {
    for (const key of keys) {
      const val = normalizeHexColor(colors[key]);
      if (val !== null) return val;
    }
    return null;
  };

  const background = first('editor.background', 'panel.background', 'sideBar.background');
  const foreground = first('editor.foreground', 'foreground', 'sideBar.foreground');
  const card = first('editorWidget.background', 'panel.background', 'editorGroupHeader.tabsBackground', 'sideBar.background') ?? background;
  const cardFg = first('editorWidget.foreground', 'panelTitle.activeForeground', 'editor.foreground', 'foreground') ?? foreground;
  const popover = first('menu.background', 'dropdown.background', 'editorHoverWidget.background', 'editorWidget.background') ?? card;
  const popoverFg = first('menu.foreground', 'dropdown.foreground', 'editor.foreground', 'foreground') ?? foreground;
  const sidebar = first('sideBar.background', 'activityBar.background', 'panel.background') ?? card;
  const sidebarFg = first('sideBar.foreground', 'activityBar.foreground', 'foreground') ?? foreground;
  const primary = first('button.background', 'activityBarBadge.background', 'textLink.foreground', 'focusBorder', 'statusBar.background');
  const primaryFg = first('button.foreground', 'activityBarBadge.foreground', 'statusBar.foreground');
  const secondary = first('button.secondaryBackground', 'badge.background', 'input.background', 'editorGroupHeader.tabsBackground');
  const secondaryFg = first('button.secondaryForeground', 'badge.foreground', 'foreground');
  const muted = first('input.background', 'editorGroupHeader.tabsBackground', 'sideBarSectionHeader.background', 'sideBar.background');
  const mutedFg = first('descriptionForeground', 'editorLineNumber.foreground', 'tab.inactiveForeground', 'sideBarTitle.foreground');
  const accent = first('list.activeSelectionBackground', 'list.hoverBackground', 'editor.selectionBackground', 'button.hoverBackground');
  const accentFg = first('list.activeSelectionForeground', 'list.hoverForeground', 'foreground');
  const destructive = first('errorForeground', 'editorError.foreground', 'inputValidation.errorBorder', 'terminal.ansiRed');
  const border = first('panel.border', 'editorGroup.border', 'sideBar.border', 'input.border', 'contrastBorder', 'widget.border');
  const input = first('input.border', 'input.background', 'panel.border') ?? border;
  const ring = first('focusBorder', 'button.background', 'textLink.foreground') ?? primary;
  const sidebarBorder = first('sideBar.border', 'activityBar.border', 'panel.border') ?? border;
  const sidebarPrimary = first('activityBarBadge.background', 'button.background', 'textLink.foreground') ?? primary;
  const sidebarAccent = first('list.hoverBackground', 'list.activeSelectionBackground') ?? accent;
  const chart1 = first('terminal.ansiBlue', 'textLink.foreground', 'button.background');
  const chart2 = first('terminal.ansiGreen', 'gitDecoration.addedResourceForeground');
  const chart3 = first('terminal.ansiYellow', 'editorWarning.foreground', 'gitDecoration.modifiedResourceForeground');
  const chart4 = first('terminal.ansiMagenta', 'terminal.ansiCyan');

  const scheme = {};
  const set = (k, v) => { if (v !== null && v !== undefined) scheme[k] = v; };
  set('background', background);
  set('foreground', foreground);
  set('card', card);
  set('card-foreground', cardFg);
  set('popover', popover);
  set('popover-foreground', popoverFg);
  set('primary', primary);
  set('primary-foreground', primaryFg);
  set('secondary', secondary);
  set('secondary-foreground', secondaryFg);
  set('muted', muted);
  set('muted-foreground', mutedFg);
  set('accent', accent);
  set('accent-foreground', accentFg);
  set('destructive', destructive);
  set('border', border);
  set('input', input);
  set('ring', ring);
  set('sidebar', sidebar);
  set('sidebar-foreground', sidebarFg);
  set('sidebar-primary', sidebarPrimary);
  set('sidebar-accent', sidebarAccent);
  set('sidebar-border', sidebarBorder);
  set('chart-1', chart1);
  set('chart-2', chart2);
  set('chart-3', chart3);
  set('chart-4', chart4);

  const declaredType = typeof payload?.type === 'string' ? payload.type.toLowerCase() : '';
  const isLight = declaredType === 'light' || declaredType === 'hclight'
    ? true
    : (declaredType === 'dark' || declaredType === 'hcdark'
      ? false
      : (background ? isLightColor(background) === true : false));

  const light = isLight ? scheme : {};
  const dark = isLight ? {} : scheme;
  const counts = { light: Object.keys(light).length, dark: Object.keys(dark).length };
  if (counts.light === 0 && counts.dark === 0) {
    warnings.push('no usable workbench colors found in VS Code theme JSON');
  }
  return { light, dark, shared: {}, warnings, counts, source: 'vscode', name };
}

/**
 * Parse a Base16 / Base24 theme from either a JSON object or YAML text.
 */
function parseBase16Theme(input) {
  const warnings = [];
  const rawMap = {};
  let name = '';

  if (typeof input === 'string') {
    for (const line of input.split(/\r?\n/)) {
      const clean = line.replace(/#(?![0-9a-f]{3,8}\b).*$/i, '').trim();
      if (clean === '') continue;
      const m = clean.match(/^([A-Za-z0-9_-]+)\s*:\s*(.+)$/);
      if (m === null) continue;
      const key = m[1].toLowerCase();
      const val = m[2].trim().replace(/^['"]|['"]$/g, '');
      if (key === 'scheme' || key === 'name') {
        if (name === '') name = val;
      } else if (/^base[0-9a-f]{2}$/i.test(key)) {
        rawMap[key] = val;
      }
    }
  } else if (input !== null && typeof input === 'object') {
    if (typeof input.scheme === 'string') name = input.scheme.trim();
    else if (typeof input.name === 'string') name = input.name.trim();
    const bag = (input.palette && typeof input.palette === 'object') ? input.palette : input;
    for (const [k, v] of Object.entries(bag)) {
      if (typeof v === 'string' && /^base[0-9a-f]{2}$/i.test(k)) {
        rawMap[k.toLowerCase()] = v;
      }
    }
  }

  const get = (k) => normalizeHexColor(rawMap[k]);
  const b00 = get('base00');
  const b01 = get('base01');
  const b02 = get('base02');
  const b03 = get('base03');
  const b04 = get('base04');
  const b05 = get('base05');
  const b08 = get('base08');
  const b0a = get('base0a');
  const b0b = get('base0b');
  const b0c = get('base0c');
  const b0d = get('base0d');
  const b0e = get('base0e');

  const scheme = {};
  const set = (k, v) => { if (v !== null && v !== undefined) scheme[k] = v; };
  set('background', b00);
  set('foreground', b05);
  set('card', b01 ?? b00);
  set('card-foreground', b05);
  set('popover', b01 ?? b00);
  set('popover-foreground', b05);
  set('sidebar', b01 ?? b00);
  set('sidebar-foreground', b04 ?? b05);
  set('sidebar-border', b02 ?? b01);
  set('primary', b0d ?? b0e ?? b0c);
  set('primary-foreground', b00);
  set('secondary', b02 ?? b01);
  set('secondary-foreground', b05);
  set('muted', b01 ?? b00);
  set('muted-foreground', b03 ?? b04);
  set('accent', b02 ?? b0e);
  set('accent-foreground', b05);
  set('destructive', b08);
  set('border', b02 ?? b01);
  set('input', b02 ?? b01);
  set('ring', b0d ?? b0e ?? b0c);
  set('sidebar-primary', b0d ?? b0e);
  set('sidebar-accent', b02 ?? b01);
  set('chart-1', b0d);
  set('chart-2', b0b);
  set('chart-3', b0a);
  set('chart-4', b0c ?? b0e);

  const isLight = b00 ? isLightColor(b00) === true : false;
  const light = isLight ? scheme : {};
  const dark = isLight ? {} : scheme;
  const counts = { light: Object.keys(light).length, dark: Object.keys(dark).length };
  if (counts.light === 0 && counts.dark === 0) {
    warnings.push('no Base16 color keys (base00..base0F) found');
  }
  return { light, dark, shared: {}, warnings, counts, source: 'base16', name };
}

// ---------------------------------------------------------------------------
// Share codes
// ---------------------------------------------------------------------------

/** Marker that makes a share code recognisable on sight and in a paste box. */
const SHARE_PREFIX = 'dsct1:';

/**
 * Encode a theme into a self-contained, URL-safe share code.
 *
 * Why not just share the CSS: a theme is only reproducible together with the
 * mapping options that were active when it was captured, and those switch
 * ~100 tokens on or off. Shipping the code keeps the recipient at the same
 * starting point, and the `dsct1:` marker lets `parseThemeInput` recognise a
 * code pasted into the CSS box instead of failing on it.
 *
 * UTF-8 then base64url: `btoa` alone throws on any non-Latin-1 character, and
 * themes do carry non-ASCII font names.
 *
 * @param payload - `{ css, name, options }`.
 * @returns the share code, or '' when nothing can be encoded.
 */
function encodeShareCode(payload) {
  const css = typeof payload?.css === 'string' ? payload.css : '';
  if (css.trim() === '') return '';
  const body = JSON.stringify({
    v: 1,
    n: typeof payload?.name === 'string' ? payload.name : '',
    o: payload?.options ?? {},
    c: css,
  });
  return SHARE_PREFIX + base64UrlEncode(body);
}

/**
 * Decode a share code produced by {@link encodeShareCode}.
 *
 * Never throws: a mangled code returns `{ ok: false, reason }` so the paste box
 * can explain itself rather than blanking out.
 *
 * @param text - the code, with or without surrounding whitespace.
 * @returns `{ ok: true, css, name, options }` or `{ ok: false, reason }`.
 */
function decodeShareCode(text) {
  const trimmed = typeof text === 'string' ? text.trim() : '';
  const start = trimmed.indexOf(SHARE_PREFIX);
  if (start < 0) return { ok: false, reason: 'not-a-share-code' };
  // Tolerate a code embedded in a chat message: take the first token-shaped run
  // after the marker rather than insisting the whole paste is the code.
  const rest = trimmed.slice(start + SHARE_PREFIX.length);
  const encoded = (rest.match(/[A-Za-z0-9_-]+/) ?? [''])[0];
  if (encoded === '') return { ok: false, reason: 'empty' };
  let json;
  try {
    json = base64UrlDecode(encoded);
  } catch {
    return { ok: false, reason: 'bad-base64' };
  }
  let payload;
  try {
    payload = JSON.parse(json);
  } catch {
    return { ok: false, reason: 'bad-json' };
  }
  if (payload === null || typeof payload !== 'object') return { ok: false, reason: 'bad-json' };
  if (payload.v !== 1) return { ok: false, reason: 'unsupported-version' };
  if (typeof payload.c !== 'string' || payload.c.trim() === '') return { ok: false, reason: 'empty' };
  return {
    ok: true,
    css: payload.c,
    name: typeof payload.n === 'string' ? payload.n : '',
    options: payload.o ?? {},
  };
}

/** base64url alphabet, no padding. */
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const B64_INVERSE = (() => {
  const table = new Map();
  for (let index = 0; index < B64.length; index += 1) table.set(B64[index], index);
  return table;
})();

/**
 * Base64url encode, implemented in plain JavaScript.
 *
 * Deliberately NOT `btoa` or `Buffer`: the browser half runs inside a closure
 * factory with no Node globals, and test/CI sandboxes have no `btoa`. A local
 * 20-line implementation is smaller than the branching and works everywhere.
 *
 * @param text - UTF-16 string.
 * @returns URL-safe base64 without padding.
 */
function base64UrlEncode(text) {
  const bytes = utf8Bytes(text);
  let out = '';
  let index = 0;
  while (index + 2 < bytes.length) {
    const chunk = (bytes[index] << 16) | (bytes[index + 1] << 8) | bytes[index + 2];
    out += B64[(chunk >> 18) & 63] + B64[(chunk >> 12) & 63]
      + B64[(chunk >> 6) & 63] + B64[chunk & 63];
    index += 3;
  }
  const tail = bytes.length - index;
  if (tail === 1) {
    const chunk = bytes[index] << 16;
    out += B64[(chunk >> 18) & 63] + B64[(chunk >> 12) & 63];
  } else if (tail === 2) {
    const chunk = (bytes[index] << 16) | (bytes[index + 1] << 8);
    out += B64[(chunk >> 18) & 63] + B64[(chunk >> 12) & 63] + B64[(chunk >> 6) & 63];
  }
  return out;
}

/**
 * Inverse of {@link base64UrlEncode}; throws on malformed input.
 *
 * @param encoded - URL-safe base64, padding optional.
 * @returns the decoded string.
 */
function base64UrlDecode(encoded) {
  const clean = encoded.replace(/=+$/, '');
  const bytes = [];
  let buffer = 0;
  let bits = 0;
  for (const character of clean) {
    const value = B64_INVERSE.get(character);
    if (value === undefined) throw new Error('malformed base64url');
    buffer = (buffer << 6) | value;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >> bits) & 0xff);
    }
  }
  // Strict UTF-8 decode over the recovered bytes.
  let out = '';
  let index = 0;
  while (index < bytes.length) {
    const byte = bytes[index];
    if (byte < 0x80) { out += String.fromCharCode(byte); index += 1; continue; }
    if (byte >= 0xc0 && byte < 0xe0 && index + 1 < bytes.length) {
      out += String.fromCharCode(((byte & 0x1f) << 6) | (bytes[index + 1] & 0x3f));
      index += 2;
      continue;
    }
    if (byte >= 0xe0 && byte < 0xf0 && index + 2 < bytes.length) {
      out += String.fromCharCode(
        ((byte & 0x0f) << 12) | ((bytes[index + 1] & 0x3f) << 6) | (bytes[index + 2] & 0x3f),
      );
      index += 3;
      continue;
    }
    if (byte >= 0xf0 && index + 3 < bytes.length) {
      const code = ((byte & 0x07) << 18) | ((bytes[index + 1] & 0x3f) << 12)
        | ((bytes[index + 2] & 0x3f) << 6) | (bytes[index + 3] & 0x3f);
      out += String.fromCodePoint(code);
      index += 4;
      continue;
    }
    throw new Error('malformed utf-8');
  }
  return out;
}

/** UTF-8 encode a string without depending on TextEncoder being present. */
function utf8Bytes(text) {
  const bytes = [];
  for (const character of text) {
    const code = character.codePointAt(0);
    if (code < 0x80) bytes.push(code);
    else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code < 0x10000) {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    } else {
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f),
      );
    }
  }
  return bytes;
}

/**
 * The palette a preset card shows: four representative colours per scheme.
 *
 * Reads the raw theme variables, so a card can be drawn before the mapping
 * runs. Falls back to `null` for a scheme the theme does not declare, which
 * lets the card render a placeholder instead of an invented colour.
 *
 * @param parsed - a `parseThemeInput()` result.
 * @returns `{ light, dark }`, each an array of CSS colour strings.
 */
function paletteOf(parsed) {
  const roles = ['background', 'primary', 'accent', 'foreground'];
  const pickScheme = (mode) => roles
    .map(role => parsed?.[mode]?.[role])
    .filter(value => typeof value === 'string' && value !== '');
  return { light: pickScheme('light'), dark: pickScheme('dark') };
}

/** True when a colour already carries alpha and must not be mixed down again. */
function hasAlpha(value) {
  if (typeof value !== 'string') return false;
  const text = value.trim();
  if (/^#[0-9a-f]{4}$/i.test(text) || /^#[0-9a-f]{8}$/i.test(text)) return true;
  if (/^(rgba|hsla)\(/i.test(text)) return true;
  if (/\/(\s*(0|1|0?\.\d+|\d+%)\s*)\)$/i.test(text)) return true;
  return false;
}

/**
 * Blend a solid theme colour down to a translucent overlay matching DSH's
 * hover/active convention.
 *
 * `percent` is clamped; a non-finite value becomes 0 so no `NaN%` or
 * `undefined%` can reach the stylesheet.
 *
 * @param value - the theme colour.
 * @param percent - how much of the colour survives.
 * @returns a CSS value, or null when there is no input.
 */
function tintOverlay(value, percent) {
  if (typeof value !== 'string' || value === '') return null;
  if (hasAlpha(value)) return value;
  return `color-mix(in srgb, ${value} ${limitPercent(percent)}%, transparent)`;
}

/**
 * Blend a solid theme colour down to the alpha level DSH's border tokens use.
 *
 * @param value - the theme colour.
 * @param percent - how much of the colour survives.
 * @returns a CSS value, or null when there is no input.
 */
function softenBorder(value, percent) {
  if (typeof value !== 'string' || value === '') return null;
  if (hasAlpha(value)) return value;
  return `color-mix(in srgb, ${value} ${limitPercent(percent)}%, transparent)`;
}

/**
 * Wrap a colour in an explicit `color-mix` alpha overlay.
 *
 * Distinct from {@link tintOverlay} on purpose: those tokens (`-hover`,
 * `-overlay`) are consumed as washes where DSH already expects partial alpha,
 * whereas the sidebar-glass and wash tokens ship as *fixed* `#ffffff26`-style
 * alpha literals. Using a 0..1 fraction here keeps the call sites readable next
 * to those shipped values, and a colour that already carries alpha is passed
 * through untouched so an overlay is never double-diluted.
 *
 * @param value - the theme colour.
 * @param alpha - 0..1 opacity of the colour.
 * @returns a CSS value, or null when there is no input.
 */
function alphaOver(value, alpha) {
  if (typeof value !== 'string' || value === '') return null;
  if (hasAlpha(value)) return value;
  const share = Number.isFinite(alpha) ? Math.max(0, Math.min(1, alpha)) : 0;
  // `color-mix` needs a percentage; 6 decimals is finer than 8-bit alpha.
  return `color-mix(in srgb, ${value} ${Math.round(share * 1000000) / 10000}%, transparent)`;
}

/**
 * Rough chroma of a colour, used to reject near-grey "error" colours.
 *
 * oklch/hsl expose chroma/saturation directly; hex and rgb() need max−min of
 * the RGB channels. An 8-digit hex ignores its alpha nibble.
 *
 * @param value - a CSS colour.
 * @returns true when the colour is (near) achromatic.
 */
function isNearGrey(value) {
  if (typeof value !== 'string') return false;
  const oklch = value.match(/oklch\(\s*-?\d*\.?\d+%?\s+(-?\d*\.?\d+)/i);
  if (oklch !== null) {
    const c = Number(oklch[1]);
    return Number.isFinite(c) && c < 0.03;
  }
  const hsl = value.match(/hsla?\(\s*-?\d*\.?\d+(?:deg)?\s*[, ]\s*(-?\d*\.?\d+)%/i);
  if (hsl !== null) {
    const s = Number(hsl[1]);
    return Number.isFinite(s) && s < 4;
  }
  let r;
  let g;
  let b;
  const hex = value.match(/^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i);
  if (hex !== null) {
    let digits = hex[1].slice(0, 6);
    if (digits.length === 3 || digits.length === 4) {
      const short = digits.slice(0, 3);
      digits = short.split('').map(c => c + c).join('');
    }
    const n = Number.parseInt(digits, 16);
    r = (n >> 16) & 255;
    g = (n >> 8) & 255;
    b = n & 255;
  } else {
    const rgb = value.match(/rgba?\(\s*(-?\d*\.?\d+)\s*[, ]\s*(-?\d*\.?\d+)\s*[, ]\s*(-?\d*\.?\d+)/i);
    if (rgb === null) return false;
    [r, g, b] = [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  }
  if (![r, g, b].every(Number.isFinite)) return false;
  return Math.max(r, g, b) - Math.min(r, g, b) < 12;
}

/**
 * Relative luminance of a colour, on a 0 (black) to 1 (white) scale.
 *
 * Themes mix `oklch()`, `hsl()`, `rgb()` and hex, so all four are read. The
 * result only drives ordering decisions (which surface is darker than which),
 * not colour output, so an approximation is enough. Every parsed number is
 * checked with `Number.isFinite`, so a malformed value can never leak NaN into
 * the derived colours.
 *
 * @param value - a CSS colour.
 * @returns the luminance, or null when the value cannot be read.
 */
function luminance(value) {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (/^white$/i.test(text)) return 1;
  if (/^black$/i.test(text)) return 0;
  if (/^transparent$/i.test(text)) return null;

  // A derived step is a `color-mix(in srgb, <a> <p>%, <b>)` (stepColor), or
  // `color-mix(in srgb, <a> <p>%, <b>)` / `color-mix(in srgb, <a>, <b> <p>%)`
  // (mixWith). Measuring it lets the tests and the mapping table verify that a
  // ladder really climbs instead of just trusting the first endpoint. This is
  // an approximation in sRGB, which is exactly how the browser will resolve
  // the expression.
  const mixFirst = text.match(/^color-mix\([^,]+,\s*(.+?)\s+(\d*\.?\d+)%\s*,\s*(.+)\)$/i);
  const mixSecond = text.match(/^color-mix\([^,]+,\s*(.+?)\s*,\s*(.+?)\s+(\d*\.?\d+)%\s*\)$/i);
  const mix = mixFirst ?? mixSecond;
  if (mix !== null) {
    const a = luminance(mix[1]);
    const b = luminance(mixFirst !== null ? mix[3] : mix[2]);
    const share = Number(mixFirst !== null ? mix[2] : mix[3]) / 100;
    if (a !== null && b !== null && Number.isFinite(share)) {
      // `mixFirst` gives the share of the FIRST colour. `mixSecond` gives the
      // share of the SECOND colour, so the first colour's share is `1 - share`.
      const firstShare = mixFirst !== null ? share : 1 - share;
      return unit(a * firstShare + b * (1 - firstShare));
    }
  }

  const oklch = text.match(/oklch\(\s*(-?\d*\.?\d+)(%?)\s+(-?\d*\.?\d+)\s+(-?\d*\.?\d+)/i);
  if (oklch !== null) {
    const raw = Number(oklch[1]);
    if (!Number.isFinite(raw)) return null;
    // `oklch(0.98 …)` and `oklch(98.18% …)` are the same colour.
    return unit(oklch[2] === '%' ? raw / 100 : (raw > 1 ? raw / 100 : raw));
  }

  const hsl = text.match(/hsla?\(\s*(-?\d*\.?\d+)(?:deg)?[\s,]+(-?\d*\.?\d+)%[\s,]+(-?\d*\.?\d+)%/i);
  if (hsl !== null) {
    // HSL lightness is a poor luminance proxy; weight it toward the actual
    // perceived value by mixing in the maximum chroma contribution.
    const lightness = Number(hsl[3]) / 100;
    const saturation = Number(hsl[2]) / 100;
    if (!Number.isFinite(lightness) || !Number.isFinite(saturation)) return null;
    return unit(lightness - saturation * 0.06 * (1 - Math.abs(lightness - 0.5) * 2));
  }

  const rgb = text.match(/rgba?\(\s*(-?\d*\.?\d+)\s*[, ]\s*(-?\d*\.?\d+)\s*[, ]\s*(-?\d*\.?\d+)/i);
  if (rgb !== null) {
    const [r, g, b] = [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
    if (![r, g, b].every(Number.isFinite)) return null;
    return unit((0.2126 * r + 0.7152 * g + 0.0722 * b) / 255);
  }

  const hex = text.match(/^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i);
  if (hex !== null) {
    let digits = hex[1].slice(0, 6); // ignore the alpha nibble(s)
    if (digits.length === 3 || digits.length === 4) {
      const short = digits.slice(0, 3);
      digits = short.split('').map(c => c + c).join('');
    }
    const n = Number.parseInt(digits, 16);
    if (!Number.isFinite(n)) return null;
    const r = (n >> 16) & 255;
    const g = (n >> 8) & 255;
    const b = n & 255;
    return unit((0.2126 * r + 0.7152 * g + 0.0722 * b) / 255);
  }

  return null;
}

/**
 * Whether a colour is light enough that dark text sits on it.
 *
 * @param value - a CSS colour.
 * @returns true for light colours; false when unknown. Kept for callers that
 *   need a boolean; `deriveCompanion` uses the tri-state `luminance === null`
 *   test instead so an unreadable value is never mistaken for a dark one.
 */
function isLightColor(value) {
  const level = luminance(value);
  return level === null ? false : level > 0.55;
}

/**
 * Shift a colour toward white or black by one step of a surface ladder.
 *
 * A theme gives a handful of surface colours; DSH's alias layer wants a whole
 * ladder (base, three raised layers, overlay, sidebar, input, menu). Deriving
 * the missing rungs with `color-mix` keeps them within the theme's own hue
 * instead of inventing unrelated greys.
 *
 * @param value - the base colour.
 * @param strength - how far to move, as a percentage of white/black mixed in.
 * @param direction - `'lighter'` mixes white, `'darker'` mixes black.
 * @returns the mixed value, or null when there is no input.
 */
function stepColor(value, strength, direction) {
  if (typeof value !== 'string' || value === '') return null;
  const amount = limitPercent(strength);
  if (amount === 0) return value;
  const other = direction === 'lighter' ? 'white' : 'black';
  return `color-mix(in srgb, ${value}, ${other} ${amount}%)`;
}

/**
 * Mix two theme colours, keeping `percentage` of the first.
 *
 * Used to build the steps of a hierarchy (a dimmed label, a tinted code block)
 * out of the theme's own colours, so every derived surface stays in the theme's
 * hue instead of drifting toward a neutral the author never chose.
 *
 * @param value - the colour to keep.
 * @param toward - the colour to blend in.
 * @param percentage - how much of `value` survives.
 * @returns the mixed value, or null when either input is missing.
 */
function mixWith(value, toward, percentage) {
  if (typeof value !== 'string' || value === '') return null;
  if (typeof toward !== 'string' || toward === '') return value;
  const amount = limitPercent(percentage);
  if (amount === 100) return value;
  if (amount === 0) return toward;
  return `color-mix(in srgb, ${value} ${amount}%, ${toward})`;
}

/**
 * Lighten or darken one colour until it reaches a contrast target against a
 * plate, keeping its hue.
 *
 * The dimmed hierarchy tokens are the ones that go unreadable in practice: a
 * fixed "keep 55% of the ink" mix is fine for a theme whose muted-foreground is
 * already dark, and catastrophic for one whose muted-foreground sits close to
 * its page colour — the result is text a hair away from its own background.
 * Blending toward the page is a guess about a colour we cannot see; this walks
 * the colour toward the opposite end of its own lightness until the ratio is
 * met, and only then gives up.
 *
 * `light-dark()` is deliberately not used: DSH applies one token value per
 * scheme, so the safe end is chosen from the plate's own luminance.
 *
 * @param ink - the colour to keep recognisable (a CSS colour).
 * @param plate - the background the ink sits on (a CSS colour).
 * @param target - the minimum contrast ratio to reach (WCAG AA is 4.5).
 * @param step - lightness change per attempt, 0..100.
 * @returns the first value meeting the target, else the best value found.
 */
function ensureContrast(ink, plate, target = 4.5, step = 6) {
  if (typeof ink !== 'string' || ink === '' || typeof plate !== 'string' || plate === '') return ink;
  const base = contrastRatio(ink, plate);
  // A plate built by `liftFrom`/`mixWith` is a nested color-mix the contrast maths
  // cannot read. Treating that as "ratio 0" made the search walk light ink toward
  // black — the opposite of the answer — so an unreadable plate is a no-op here;
  // callers that need a real floor must pass a literal colour.
  if (base === null) return ink;
  // An unreadable input (unsupported syntax, e.g. a var() chain) cannot be
  // improved by guessing at its channels; hand it back untouched.
  if (base >= target) return ink;
  // Walk away from the plate in BOTH directions and keep whichever actually
  // reads better. Deciding the direction up front is unreliable: a white button
  // label on a mid-light accent (claude's 3.9:1) has no headroom above white, so
  // "lighten the ink" stalls at grey-and-worse, while "darken the ink" reaches a
  // legible dark label. Trying both costs a handful of comparisons and removes
  // the guess.
  let best = ink;
  let bestRatio = base;
  for (const direction of ['lighter', 'darker']) {
    // Include the 100% endpoint explicitly: a fixed step skips it (6, 12, … 96),
    // and that last step is often the only one that clears a mid-light plate —
    // claude's accent needs a fully dark label (5.38:1) while every partial mix
    // stays under 4:1.
    const strengths = [];
    for (let strength = step; strength < 100; strength += step) strengths.push(strength);
    strengths.push(100);
    for (const strength of strengths) {
      const candidate = stepColor(ink, strength, direction);
      if (candidate === null) break;
      const ratio = contrastRatio(candidate, plate);
      if (ratio === null) break;
      if (ratio > bestRatio) { best = candidate; bestRatio = ratio; }
      if (ratio >= target) return candidate;
    }
  }
  return best;
}

/**
 * Two-plate guard for text that renders on more than one surface.
 *
 * `label-primary` and friends sit on the page, on lifted cards, and inside
 * inputs, and each plate is a slightly different colour. Raising the ink for the
 * darkest/lightest of them is what keeps a theme that "just passes" on the page
 * from failing inside a card. The second plate is checked first because the
 * shift it demands is always the larger one.
 *
 * @param ink - the theme's text colour.
 * @param plates - every plate the text is drawn on.
 * @param target - the minimum ratio for each plate.
 * @returns an ink meeting the target on all plates, or the best available.
 */
function ensureContrastOn(ink, plates, target = 4.5) {
  const usable = plates.filter(plate => typeof plate === 'string' && plate !== '');
  if (usable.length === 0) return ink;

  /** Worst ratio this candidate achieves across every plate (null = unreadable). */
  const worstOf = (candidate) => {
    let worst = Number.POSITIVE_INFINITY;
    for (const plate of usable) {
      const ratio = contrastRatio(candidate, plate);
      if (ratio === null) return null;
      if (ratio < worst) worst = ratio;
    }
    return worst;
  };

  // Search the ink's own lightness ladder for a step that clears EVERY plate,
  // judged by the worst plate rather than a nominated one. Per-plate adjustment
  // oscillates (satisfying one plate is what breaks the other), and picking a
  // "hardest" plate up front is unreliable when the plates straddle the ink — a
  // lifted fill can sit on the opposite side of the page, which is exactly how
  // preset 29's ink got walked to black at 1.4:1 while its page was satisfied.
  let best = ink;
  let bestWorst = worstOf(ink);
  if (bestWorst === null) return ink;
  if (bestWorst >= target) return ink;
  for (const direction of ['lighter', 'darker']) {
    for (let strength = 6; strength <= 100; strength += 6) {
      const candidate = stepColor(ink, strength, direction);
      if (candidate === null) break;
      const worst = worstOf(candidate);
      if (worst === null) break;
      if (worst > bestWorst) { best = candidate; bestWorst = worst; }
      if (worst >= target) return candidate;
    }
    const full = stepColor(ink, 100, direction);
    if (full !== null) {
      const worst = worstOf(full);
      if (worst !== null && worst > bestWorst) { best = full; bestWorst = worst; }
      if (worst !== null && worst >= target) return full;
    }
  }
  return best;
}

/**
 * Hue angle in degrees, for deciding whether a colour is the colour we hope it
 * is. `chart-3` is nominally green but is beige in real themes. Negative hues
 * are normalised into 0..360.
 *
 * @param value - a CSS colour.
 * @returns the hue in degrees, or null when it cannot be read.
 */
function hue(value) {
  if (typeof value !== 'string') return null;
  const ok = value.match(/oklch\(\s*-?\d*\.?\d+%?\s+-?\d*\.?\d+\s+(-?\d*\.?\d+)/i);
  const hsl = value.match(/hsla?\(\s*(-?\d*\.?\d+)(?:deg)?[\s,]+-?\d*\.?\d+%[\s,]+-?\d*\.?\d+%/i);
  const raw = ok !== null ? ok[1] : (hsl !== null ? hsl[1] : null);
  if (raw === null) return null;
  const angle = Number(raw);
  if (!Number.isFinite(angle)) return null;
  return ((angle % 360) + 360) % 360;
}

/**
 * Whether a colour plausibly is the hue family we want to use it for.
 *
 * Used to refuse a "success green" that is actually beige: a status colour the
 * user cannot decode is worse than DSH's own green.
 *
 * @param value - a CSS colour.
 * @param family - `'green'` or `'amber'`.
 * @returns true when the hue fits, or when the hue is unreadable (hex/rgb).
 */
function hueMatches(value, family) {
  const angle = hue(value);
  if (angle === null) return true;
  // Green sits roughly 110°..170° in oklch. A beige "chart-3" lands near 90°
  // and must not pass, so the window deliberately excludes the yellow border.
  if (family === 'green') return angle >= 110 && angle <= 175;
  // Amber/yellow spans the beige range; orange-red (Claude's chart-4 sits near
  // 42°, which reads as an error colour) is excluded.
  if (family === 'amber') return angle >= 55 && angle <= 105;
  return true;
}

/**
 * Turn a candidate colour into a usable fill that sits on the given surface.
 *
 * tweakcn's `secondary` and `accent` mean "the secondary/accent *plate*" in some
 * themes and "the secondary/accent *ink*" in others — Claude's dark palette sets
 * `--secondary` to near-white. Painting that as a ghost-button fill gives a
 * blinding white block in dark mode, so a candidate that is far from the page is
 * treated as ink and the fill is derived from the page instead.
 *
 * @param candidate - the theme colour proposed as a fill.
 * @param page - the background it must sit on.
 * @param foreground - the ink used to tint the derived fill.
 * @param strength - how strongly to tint the derived fill, in percent.
 * @returns the fill, or null when there is no candidate.
 */
function fillFrom(candidate, page, foreground, strength = 8) {
  if (typeof candidate !== 'string' || candidate === '') return null;
  const mine = luminance(candidate);
  const theirs = luminance(page);
  if (mine === null || theirs === null) return candidate;
  // A fill is a shallow step from the page; anything further away is ink.
  if (Math.abs(mine - theirs) <= 0.14) return candidate;
  // Use the real mixed value. The old code computed `mixWith(...)` only to
  // check for null and then built a string by hand, so a null foreground
  // produced `color-mix(in srgb, null 6%, …)` instead of a safe fallback.
  const mixed = mixWith(foreground, page, 100 - limitPercent(strength));
  return mixed === null ? candidate : `color-mix(in srgb, ${foreground} ${limitPercent(strength)}%, ${page})`;
}

/**
 * Move a colour one rung away from its background, so a derived surface stays
 * visible against the page it sits on.
 *
 * The direction is measured, not assumed: a light theme lifts raised surfaces
 * by going *slightly darker* than a pure-white page, while a dark theme lifts
 * them by going *lighter* than a near-black one. Both are "away from the page".
 * When the colour is already at the extreme (white page, white card) the only
 * way to stay distinguishable is toward the page, so it flips.
 *
 * @param value - the colour to move.
 * @param background - the surface it sits on.
 * @param strength - mix strength, in percent.
 * @returns the moved colour, or the input when the direction is unknowable.
 */
function liftFrom(value, background, strength) {
  if (typeof value !== 'string' || value === '') return null;
  const mine = luminance(value);
  const theirs = luminance(background);
  if (mine === null || theirs === null) return value;

  // Whichever end of the scale the page is at, move toward the other end.
  const pageIsLight = theirs >= 0.5;
  const direction = pageIsLight ? 'darker' : 'lighter';
  return stepColor(value, strength, direction);
}

/** Family-name stacks may only contain characters a font list needs. */
function isSafeFontStack(value) {
  if (typeof value !== 'string' || value === '') return false;
  if (value.length > MAX_VALUE_LENGTH) return false;
  return /^[A-Za-z0-9 ,'"_.\-]+$/.test(value);
}

/**
 * Parse a CSS length into pixels.
 *
 * @param value - e.g. `0.625rem`, `10px`, `0`.
 * @returns pixels, or null.
 */
function parseLengthToPx(value) {
  if (typeof value !== 'string') return null;
  const match = value.trim().match(/^(-?\d*\.?\d+)\s*(px|rem|em)?$/i);
  if (match === null) return null;
  const number = Number(match[1]);
  if (!Number.isFinite(number)) return null;
  const unit = (match[2] ?? 'px').toLowerCase();
  if (unit === 'rem' || unit === 'em') return number * 16;
  return number;
}

/**
 * Derive DSH's fixed radius scale from a theme's single `--radius`.
 *
 * tweakcn's `--radius` is the `lg` step of its own scale; DSH's component radius
 * is `--dsw-radius-md`, so `lg` maps to `md` and the rest fan out from there.
 *
 * @param radius - the theme's raw `--radius` value.
 * @returns token -> value pairs, or an empty object when unparseable.
 */
function radiusTokens(radius) {
  const base = parseLengthToPx(radius);
  if (base === null) return {};
  const md = clamp(base + 2, 4, 20);
  return {
    '--dsw-radius-xs': `${clamp(md - 8, 2, 8)}px`,
    '--dsw-radius-sm': `${clamp(md - 4, 2, 16)}px`,
    '--dsw-radius-md': `${md}px`,
    '--dsw-radius-lg': `${clamp(md + 4, 6, 24)}px`,
    '--dsw-radius-xl': `${clamp(md + 8, 10, 28)}px`,
    '--dsw-radius-panel': `${clamp(md + 16, 12, 36)}px`,
  };
}

/** Clamp a percentage to 0..100, keeping fractions; non-finite becomes 0. */
function limitPercent(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Math.max(0, Math.min(100, number));
}

/** Clamp to a range and round, used by the numeric derivations. */
function clamp(value, min, max) {
  return Math.max(min, Math.min(max, Math.round(value)));
}

/**
 * Clamp a 0..1 fraction without rounding it away.
 *
 * Separate from {@link clamp} on purpose: that one rounds because it feeds
 * pixel values, and rounding here would collapse every light colour to 1 and
 * every dark one to 0, making all ordering comparisons useless. A non-finite
 * input collapses to 0 rather than leaking NaN into CSS.
 */
function unit(value) {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

/**
 * Rebuild DSH's fixed colour ramps from theme colours.
 *
 * This is the piece that makes the whole window follow a theme. The alias layer
 * is only half the story: several shipped components (`deliverables`, `plan`,
 * `schedule`, `sidebar-files`, `sidebar-right`) paint directly with
 * `var(--dsw-static-neutral-*)`, bypassing the alias layer entirely. Remapping
 * the ramps is the only way the theme reaches them.
 *
 * The two ramps are one fixed white→black scale per colour: stop `00` is the
 * lightest and stop `1000` the darkest, in **both** schemes. The stock sheets
 * keep that meaning and simply pick different ends — light reads `bluish-00`
 * for its page and `bluish-1000` for ink, dark reads `bluish-950` for its page
 * and `bluish-50` for ink. So the ramp is not re-inverted per scheme; each
 * scheme supplies its own two endpoints and every stop is interpolated between
 * them, which leaves the scale's meaning intact.
 *
 * @param parsed - the parse result.
 * @returns ramp token -> `{ light, dark }`, or an empty object when the theme
 *   lacks the colours the interpolation needs.
 */
function staticRamps(parsed) {
  // Light: page is the light end, ink the dark end.
  const lightPage = pick(parsed, 'light', 'background');
  const lightInk = pick(parsed, 'light', 'foreground');
  // Dark: ink is the light end, page the dark end.
  const darkInk = pick(parsed, 'dark', 'foreground');
  const darkPage = pick(parsed, 'dark', 'background');
  if (lightPage === null || lightInk === null || darkPage === null || darkInk === null) return {};

  /**
   * Interpolate one stop; `position` is 0 (lightest) .. 1000 (darkest).
   *
   * The ramp is one fixed white→black scale, and both schemes read it the same
   * way — low stops are the light end, high stops the dark end. What differs per
   * scheme is only the two colours that scale spans. The shipped alias table
   * confirms it: light reads `-00` for its page (white) and `-1000` for ink
   * (near black); dark reads `-950` for its page (near black) and `-50` for ink
   * (near white). Same direction, different endpoints.
   */
  const stop = (position) => {
    // How much of the *light* endpoint survives at this stop.
    const keepLight = 100 - position / 10;
    return {
      light: mixWith(lightPage, lightInk, keepLight),
      dark: mixWith(darkInk, darkPage, keepLight),
    };
  };

  const ramps = {};

  /**
   * The two ramps do not share a stop list — `neutral` has 16 stops and
   * `neutral-bluish` has 22 — so they are declared separately. These are read
   * from the shipped stylesheet; inventing stops would emit overrides that
   * silently do nothing.
   */
  const RAMP_STOPS = {
    neutral: [0, 50, 100, 150, 200, 250, 300, 400, 500, 550, 600, 700, 800, 850, 900, 1000],
    'neutral-bluish': [0, 50, 55, 60, 75, 90, 100, 150, 200, 300, 310, 400, 500, 600, 700, 750, 800, 850, 875, 900, 950, 1000],
  };

  for (const [family, stops] of Object.entries(RAMP_STOPS)) {
    for (const position of stops) {
      ramps[`--dsw-static-${family}-${position === 0 ? '00' : position}`] = stop(position);
    }
  }
  return ramps;
}

/** First defined variable among the candidates, per colour scheme. */
function pick(parsed, mode, ...names) {
  const table = parsed[mode] ?? {};
  for (const name of names) {
    if (typeof table[name] === 'string' && table[name] !== '') return table[name];
  }
  return null;
}

/**
 * One DSH token resolved from one tweakcn variable, for both colour schemes.
 *
 * @param parsed - parse result.
 * @param resolver - given the scheme, returns the value or null.
 * @returns `{ light, dark }` or null when either scheme has no value.
 */
function pair(parsed, resolver) {
  const light = resolver('light');
  const dark = resolver('dark');
  if (light === null || dark === null) return null;
  return { light, dark };
}

/**
 * Build `ctx.theme.overrideTokens` input from a parsed theme.
 *
 * Tokens are only emitted when **both** schemes resolve: `overrideTokens`
 * requires a `{light, dark}` pair, and a theme that covers one scheme must not
 * half-break the other.
 *
 * @param parsed - the parse result.
 * @param options - mapping switches.
 * @returns the override layer plus a report.
 */
function buildOverrides(parsedInput, options = {}) {
  const settings = {
    borders: options.borders ?? 'soft',
    radius: options.radius ?? 'fit',
    fonts: options.fonts ?? false,
    statusTint: options.statusTint ?? false,
    extras: options.extras ?? true,
    ramps: options.ramps ?? true,
    companion: options.companion ?? true,
  };
  // Many tweakcn community themes declare the same palette in both blocks, so
  // switching Light/Dark would show no difference. Derive the missing scheme
  // once, here, so every caller (apply, preview, detail) sees the same result.
  const parsed = ensureTwoSchemes(parsedInput, settings.companion);
  const tokens = {};
  const warnings = [...(parsed.warnings ?? [])];

  const put = (token, modes) => {
    if (modes === null) return;
    // Final safety net: a token must carry two finite string values. A value
    // containing `NaN`/`undefined` is a derivation bug, never a CSS value.
    if (typeof modes?.light !== 'string' || typeof modes?.dark !== 'string') return;
    if (/NaN|undefined|\[object Object\]/.test(modes.light) || /NaN|undefined|\[object Object\]/.test(modes.dark)) return;
    tokens[token] = { light: modes.light, dark: modes.dark };
  };

  // --- surfaces ---------------------------------------------------------
  // A theme names eight surfaces; DSH's alias layer wants a ladder of about
  // twenty. The theme's own colours are used wherever one exists, and the
  // missing rungs are derived *from the theme's page colour* so they keep its
  // hue. Measured against the real fixtures, `card` frequently equals
  // `background` and `input` sits on the opposite side of it in each scheme, so
  // nothing here is assumed from the name alone.
  const page = mode => pick(parsed, mode, 'background');
  const raised = mode => pick(parsed, mode, 'card', 'popover', 'background');
  const overlaySurface = mode => pick(parsed, mode, 'popover', 'card', 'background');
  const sunken = mode => pick(parsed, mode, 'muted', 'secondary', 'card', 'background');

  put('--dsw-alias-bg-base', pair(parsed, page));
  put('--dsw-alias-bg-layer-1', pair(parsed, raised));
  put('--dsw-alias-bg-layer-2', pair(parsed, overlaySurface));
  put('--dsw-alias-bg-layer-3',
    pair(parsed, mode => liftFrom(pick(parsed, mode, 'muted', 'card', 'background'), page(mode), 8)));
  put('--dsw-alias-bg-overlay', pair(parsed, overlaySurface));
  put('--dsw-alias-bg-module-platform', pair(parsed, sunken));
  put('--dsw-alias-bg-multi-select', pair(parsed, sunken));
  put('--dsw-alias-bg-document-preview', pair(parsed, mode => pick(parsed, mode, 'muted', 'card', 'background')));
  put('--dsw-alias-bg-document-selection',
    pair(parsed, mode => tintOverlay(pick(parsed, mode, 'ring', 'primary'), 40)));
  // Read by primitives' help button and the subagent model hover, never declared
  // upstream. It is a raised plate one step above `layer-3`, so an undeclared
  // value means a hover surface that keeps the parent's (possibly much darker)
  // fill while its own ink brightens.
  put('--dsw-alias-bg-layer-4',
    pair(parsed, mode => liftFrom(pick(parsed, mode, 'muted', 'card', 'background'), page(mode), 14)));
  // Tooltip-ish plates; undeclared upstream and read with a `#fff` fallback, so
  // left alone they stay stark white under a dark theme.
  put('--dsw-alias-bg-elevated', pair(parsed, mode => liftFrom(pick(parsed, mode, 'popover', 'card', 'background'), page(mode), 6)));
  // Sidebar-terminal notice and status rows.
  put('--dsw-alias-bg-l1', pair(parsed, mode => pick(parsed, mode, 'muted', 'card', 'background')));
  put('--dsw-alias-bg-l2', pair(parsed, mode => liftFrom(pick(parsed, mode, 'muted', 'card', 'background'), page(mode), 6)));
  put('--dsw-specific-sidebar-fill', pair(parsed, mode => pick(parsed, mode, 'sidebar', 'background')));
  // `--dsw-specific-input-major` is the input FIELD FILL, and tweakcn's `--input`
  // is not a fill: in every shadcn-derived theme it sits beside `--border` and is
  // the field's border. Using it as the plate produced nonsense on ordinary
  // themes — preset 21 sets `--input: #000000` on a white page, which turned the
  // field black and its body ink to 1:1. The fill is the card/page surface, lifted
  // just enough to read as a well; `--input` belongs on the border token instead.
  put('--dsw-specific-input-major',
    pair(parsed, mode => pick(parsed, mode, 'card', 'background')));
  put('--dsw-specific-login-input',
    pair(parsed, mode => pick(parsed, mode, 'card', 'background')));
  put('--dsw-specific-selector', pair(parsed, mode => pick(parsed, mode, 'secondary', 'muted')));
  put('--dsw-specific-tip', pair(parsed, sunken));
  put('--dsw-menu-surface-fill',
    pair(parsed, mode => mixWith(overlaySurface(mode), 'transparent', 88)));
  put('--dsw-specific-menu', pair(parsed, mode => mixWith(overlaySurface(mode), 'transparent', 88)));
  put('--dsw-alias-menu-group-header-fill',
    pair(parsed, mode => mixWith(sunken(mode), 'transparent', 92)));

  // DSH's tooltip, toast and contrast buttons are deliberately inverted plates
  // in both schemes; the theme's foreground is the closest colour it owns.
  const invertedPlate = mode => pick(parsed, mode, 'foreground', 'primary');
  put('--dsw-alias-tooltip-bg', pair(parsed, invertedPlate));
  put('--dsw-alias-tooltip-key-bg',
    pair(parsed, mode => stepColor(invertedPlate(mode), 18, 'lighter')));
  put('--dsw-alias-toast-bg', pair(parsed, invertedPlate));
  put('--dsw-alias-toast-label', pair(parsed, page));
  put('--dsw-alias-button-contrast-fill', pair(parsed, mode => pick(parsed, mode, 'primary', 'foreground')));
  put('--dsw-alias-button-elevated-fill', pair(parsed, raised));
  put('--dsw-alias-button-floating-fill', pair(parsed, overlaySurface));
  put('--dsw-alias-button-floating-hover',
    pair(parsed, mode => fillFrom(pick(parsed, mode, 'accent', 'secondary'), page(mode), pick(parsed, mode, 'foreground'), 6)));
  put('--dsw-alias-button-ghost-active-fill',
    pair(parsed, mode => fillFrom(pick(parsed, mode, 'secondary', 'muted'), page(mode), pick(parsed, mode, 'foreground'), 5)));
  put('--dsw-alias-button-ghost-active-hover',
    pair(parsed, mode => fillFrom(pick(parsed, mode, 'secondary', 'muted'), page(mode), pick(parsed, mode, 'foreground'), 9)));
  put('--dsw-alias-button-primary-hover',
    pair(parsed, mode => stepColor(
      pick(parsed, mode, 'primary'),
      12,
      // On a light theme a button darkens on hover; on a dark theme it lifts.
      isLightColor(page(mode)) ? 'darker' : 'lighter')));
  put('--dsw-alias-button-primary-dimmed',
    pair(parsed, mode => mixWith(pick(parsed, mode, 'primary'), page(mode), 22)));
  put('--dsw-alias-button-info-hover',
    pair(parsed, mode => stepColor(pick(parsed, mode, 'primary', 'ring'), 12, 'lighter')));
  put('--dsw-alias-turn-trigger-bg', pair(parsed, sunken));
  put('--dsw-alias-turn-trigger-bg-hover',
    pair(parsed, mode => liftFrom(pick(parsed, mode, 'muted', 'secondary'), page(mode), 8)));
  put('--dsw-alias-bg-skeleton',
    pair(parsed, mode => tintOverlay(pick(parsed, mode, 'foreground'), 5)));
  // Selection ring of the Appearance picker (added in DSH 0.3). It is a border
  // role, so it follows the theme's accent ring exactly as `border-selected`.
  put('--dsw-alias-appearance-selected-fill',
    pair(parsed, mode => pick(parsed, mode, 'accent', 'secondary', 'muted')));
  put('--dsw-alias-appearance-selected-border',
    pair(parsed, mode => pick(parsed, mode, 'ring', 'primary')));
  // `--dsw-alias-bg-presentation-stage` is deliberately NOT mapped: DSH declares
  // it as a fixed near-black backdrop behind slide decks and screenshots, reads
  // it exactly once, and a theme has no role that improves on it. Mapping it
  // would also emit one token for an empty paste, which the "reject before
  // touching the live layer" path relies on not happening.

  // --- text -------------------------------------------------------------
  // Body ink stays exactly the theme's foreground. Lifting it to also clear AA
  // inside `layer-3` controls moved claude's dark text 12% toward white — a
  // visible repaint of every paragraph to rescue two input fields. The tiered
  // tokens below absorb the corrections instead; primary text is the one thing a
  // theme author is entitled to have reproduced verbatim.
  put('--dsw-alias-label-primary', pair(parsed, mode => pick(parsed, mode, 'foreground')));
  put('--dsw-alias-label-secondary',
    // Secondary copy is body text on cards and menu rows, so it is held to AA on
    // every plate it lands on: the page, the card fill, and the lifted layer-1
    // surface (which on a mid-grey theme like preset 8 is DARKER than the page and
    // therefore the binding constraint).
    pair(parsed, (mode) => {
      // Both plates must be literal colours: the page, and the card fill lifted
      // the way `layer-1` is. Passing the lifted value through `liftFrom` would be
      // a nested color-mix that the ratio maths cannot read, so the constrained
      // plate would be skipped and the floor silently unenforced.
      const plates = [
        page(mode),
        pick(parsed, mode, 'muted', 'card', 'background'),
        liftFrom(pick(parsed, mode, 'muted', 'card', 'background'), page(mode), 8),
      ].filter(plate => typeof plate === 'string' && plate !== '');
      return ensureContrastOn(
        pick(parsed, mode, 'muted-foreground', 'secondary-foreground', 'foreground'),
        plates, 4.5);
    }));
  // The three dimmed text rungs.
  //
  // These used to be a fixed blend toward the page (82% / 70% / 55% of the ink
  // kept). That is a guess that only works when the theme's muted-foreground is
  // already far from its page colour: `tertiary` is drawn on `bg-base` by every
  // caption, `caption` is the placeholder/description/label ink in 20+ bundles,
  // and `dimmed` is the disabled ink. Measured on the shipped fixtures the old
  // values landed at 1.5-3.1:1 — text that is technically painted but cannot be
  // read. Each rung now starts from the theme's own ink and is only deepened as
  // far as its plate requires, so a good theme keeps its exact colours and a
  // weak one stops being invisible.
  //
  // The floors differ on purpose: `tertiary` carries body-adjacent copy, so it
  // uses the AA 4.5:1 floor; `caption` and `dimmed` are 11-12px supporting text
  // and DSH itself ships them lighter, so they use the 3:1 large/incidental
  // floor rather than trading the theme's hierarchy for a uniform grey wall.
  put('--dsw-alias-label-tertiary',
    pair(parsed, mode => ensureContrast(
      pick(parsed, mode, 'muted-foreground', 'foreground'), page(mode), 4.5)));
  put('--dsw-alias-label-caption',
    pair(parsed, mode => ensureContrast(
      pick(parsed, mode, 'muted-foreground', 'foreground'), page(mode), 4.5)));
  put('--dsw-alias-label-dimmed',
    pair(parsed, mode => ensureContrast(
      pick(parsed, mode, 'muted-foreground', 'foreground'), page(mode), 3)));
  put('--dsw-alias-label-primary-dimmed',
    pair(parsed, mode => mixWith(pick(parsed, mode, 'foreground'), page(mode), 78)));
  put('--dsw-alias-label-primary-inverted', pair(parsed, page));
  put('--dsw-alias-label-document-preview',
    // Read as text in the sidebar's document preview, on a lifted plate.
    // The plate must be a literal colour the contrast maths can read: `liftFrom`
    // returns a nested `color-mix`, and handing that to `ensureContrast` made it
    // treat an unreadable plate as the hardest one, which walked light ink toward
    // black (preset 29: 1.62:1). Use the layer-1 fill the preview actually sits on.
    pair(parsed, mode => ensureContrast(
      pick(parsed, mode, 'muted-foreground', 'foreground'),
      pick(parsed, mode, 'card', 'muted', 'background'), 4.5)));
  put('--dsw-alias-menu-icon',
    pair(parsed, mode => pick(parsed, mode, 'muted-foreground', 'foreground')));
  // A link is text, and the theme's `primary` is often a saturated fill colour
  // chosen to carry white text on a button — not to sit on the page. Measured on
  // the shipped fixtures the raw value lands at 1.86:1 (t3-chat dark) and 3.64:1
  // (amethyst light): visible as a "link" only if you already know it is there.
  put('--dsw-alias-link', pair(parsed, mode => ensureContrastOn(
    pick(parsed, mode, 'primary', 'ring'),
    [page(mode), pick(parsed, mode, 'muted', 'card', 'background')], 4.5)));
  put('--dsw-alias-markdown-placeholder',
    // The "no result"/"empty block" caption inside a code card. The card's plate
    // is `markdown-code-block`, not the page, so the target is measured against
    // that plate instead of the page colour this used to blend toward.
    pair(parsed, mode => ensureContrast(
      pick(parsed, mode, 'muted-foreground', 'foreground'),
      pick(parsed, mode, 'muted', 'card', 'background'), 3)));

  // --- brand ------------------------------------------------------------
  put('--dsw-alias-brand-primary', pair(parsed, mode => pick(parsed, mode, 'primary')));
  put('--dsw-alias-brand-primary-invert', pair(parsed, mode => pick(parsed, mode, 'primary')));
  // Text, not a fill: same rule as `link`. t3-chat's dark primary is 2.09:1 on
  // its own page, which is how a themed product name disappears.
  put('--dsw-alias-brand-text', pair(parsed, mode => ensureContrastOn(
    pick(parsed, mode, 'primary'),
    [page(mode), pick(parsed, mode, 'muted', 'card', 'background')], 4.5)));
  // This awkwardly named token is the real accent the components reach for
  // (`var(--dsw-alias-brand-primary-new-colorprimary-new-color)`); it is used
  // more often than `--dsw-alias-brand-primary` itself.
  put('--dsw-alias-brand-primary-new-colorprimary-new-color',
    pair(parsed, mode => pick(parsed, mode, 'primary')));
  // The focus ring resolves through `state-business-primary`, so mapping that
  // moves every focus outline with the theme.
  put('--dsw-focus-ring-color', pair(parsed, mode => pick(parsed, mode, 'ring', 'primary')));
  put('--dsw-alias-button-primary-fill', pair(parsed, mode => pick(parsed, mode, 'primary')));
  put('--dsw-alias-button-info-fill', pair(parsed, mode => pick(parsed, mode, 'ring', 'primary')));
  put('--dsw-alias-label-primary-foreground',
    // Ink that sits on the primary button fill. Several themes pair a white
    // foreground with an accent that is too light to carry it (claude: 3.12:1),
    // so the button label washes out at exactly the moment it is the primary
    // action. Keep the author's choice when it already works, otherwise push it
    // away from the fill until it does.
    pair(parsed, mode => ensureContrast(
      pick(parsed, mode, 'primary-foreground', 'background'),
      pick(parsed, mode, 'primary'), 4.5)));
  put('--dsw-alias-switch-thumb',
    pair(parsed, mode => pick(parsed, mode, 'primary-foreground', 'background')));
  put('--dsw-alias-label-primary-bluish', pair(parsed, mode => pick(parsed, mode, 'primary')));
  put('--dsw-alias-state-business-primary',
    // Also a marker: the "active" task colour in Timeline and the focus outline.
    pair(parsed, mode => ensureContrast(pick(parsed, mode, 'ring', 'primary'), page(mode), 3)));
  put('--dsw-alias-state-business-tertiary',
    pair(parsed, mode => mixWith(pick(parsed, mode, 'primary'), page(mode), 18)));

  // --- status -----------------------------------------------------------
  const errorPair = pair(parsed, mode => {
    const value = pick(parsed, mode, 'destructive');
    if (value === null) return null;
    if (isNearGrey(value)) return null;
    // A status MARKER (error dot, failed-job bar, timeline level) needs the 3:1
    // non-text floor against the page. t3-chat's destructive is 1.05:1 in dark —
    // a red bar that is invisible exactly where failures are reported.
    return ensureContrast(value, page(mode), 3);
  });
  if (errorPair !== null) {
    put('--dsw-alias-state-error-primary', errorPair);
    put('--dsw-alias-state-error-secondary',
      pair(parsed, mode => stepColor(errorPair[mode], 16, 'lighter')));
    put('--dsw-alias-interactive-bg-hover-danger',
      pair(parsed, mode => tintOverlay(pick(parsed, mode, 'destructive'), 12)));
  } else if (pick(parsed, 'light', 'destructive') !== null) {
    warnings.push('destructive colour is near-grey; keeping the built-in error colour');
  }
  put('--dsw-alias-state-idle-primary', pair(parsed, mode => pick(parsed, mode, 'muted-foreground', 'border')));

  // tweakcn has no success/warning variable; `chart-3`/`chart-4` are the only
  // siblings. They are also frequently *not* green (Claude's chart-3 is beige),
  // so a hue check decides whether they may stand in for a status colour.
  const statusCandidate = (mode, family) => {
    for (const name of family === 'green' ? ['chart-3', 'chart-2'] : ['chart-4', 'chart-5']) {
      const value = pick(parsed, mode, name);
      if (value !== null && hueMatches(value, family)) return value;
    }
    return null;
  };
  const success = mode => statusCandidate(mode, 'green');
  const warn = mode => statusCandidate(mode, 'amber');

  /* Status colours are MARKERS, not decoration: the Timeline draws its task
     levels and status words with them, the jobs list marks running work, and the
     chat rows show completion. Leaving them unmapped means a themed window keeps
     DSH's stock blue/green/amber bars, which is the "some details are still the
     wrong colour" report.

     Two rules apply, and they are why this is no longer behind an opt-in switch:

     1. A marker must be visible against the page it is drawn on. Measured on the
        shipped fixtures the raw chart entries landed at 1.47:1 (`warn`, light) and
        1.84:1 (`done`, light) — bars you cannot see — and t3-chat's `state-error`
        hit 1.05:1 in dark. `ensureContrast` raises each marker to the 3:1 non-text
        floor, which is the WCAG requirement for a graphical object.
     2. A hue stand-in is only used when it really matches. Tweaks whose `chart-3`
        is beige must not become "success", so the family check stays. When no
        chart entry matches, success/warn still need *something*: falling back to
        the theme's own ink is wrong (it would make a success tick look like body
        text), so a hue-correct derivation from the matched hue is skipped and the
        DSH value is left alone — an honest "this theme has no green". */
  const markerPrimary = (mode, family) => {
    const candidate = statusCandidate(mode, family);
    if (candidate === null) return null;
    return ensureContrast(candidate, page(mode), 3);
  };
  put('--dsw-alias-state-success-primary', pair(parsed, mode => markerPrimary(mode, 'green')));
  put('--dsw-alias-state-success-secondary',
    pair(parsed, mode => {
      const ink = markerPrimary(mode, 'green');
      return ink === null ? null : stepColor(ink, 16, 'lighter');
    }));
  put('--dsw-alias-state-success-tertiary',
    pair(parsed, mode => {
      const ink = markerPrimary(mode, 'green');
      return ink === null ? null : mixWith(ink, page(mode), 18);
    }));
  put('--dsw-alias-state-warn-primary', pair(parsed, mode => markerPrimary(mode, 'amber')));
  put('--dsw-alias-state-warn-secondary',
    pair(parsed, mode => {
      const ink = markerPrimary(mode, 'amber');
      return ink === null ? null : stepColor(ink, 16, 'lighter');
    }));
  put('--dsw-alias-state-warn-tertiary',
    pair(parsed, mode => {
      const ink = markerPrimary(mode, 'amber');
      return ink === null ? null : mixWith(ink, page(mode), 18);
    }));
  // `state-warn-label` is TEXT on a warn tertiary wash, so it needs the text
  // floor, not the marker floor.
  put('--dsw-alias-state-warn-label',
    pair(parsed, mode => {
      const ink = statusCandidate(mode, 'amber');
      return ink === null ? null : ensureContrast(ink, page(mode), 4.5);
    }));
  put('--dsw-alias-state-done-primary',
    pair(parsed, mode => {
      const ink = pick(parsed, mode, 'chart-5', 'chart-4');
      return ink === null ? null : ensureContrast(ink, page(mode), 3);
    }));

  // --- surfaces added in DSH 0.2.2-rc.5 ---------------------------------
  // Placed here because these reuse `invertedPlate` (tooltips above) and
  // `success` (status block above); declaring them earlier would be a TDZ error.
  //
  // Card plates. The shipped sheet reads `neutral-50` / `neutral-100` in light
  // and `neutral-850` / `neutral-800` in dark — one and two rungs above the page,
  // the same relationship `raised` already encodes, so they reuse that ladder.
  put('--dsw-alias-card-fill', pair(parsed, raised));
  put('--dsw-alias-card-fill-hover', pair(parsed, mode => liftFrom(raised(mode), page(mode), 6)));

  /* JSON tree syntax palette.
     DSH ships these as fixed literals (`#202124` punctuation, `#1c00cf` keys,
     `#c41a16` strings) chosen for Google's light JSON viewer. They are read by
     `JsonTree`, which every tool payload and every `JsonBlock` renders inside
     `markdown-code-block` — a surface the theme DOES recolour. So a dark theme
     leaves near-black punctuation on its own dark code plate: the payload is
     unreadable. Keep the syntax *meaning* (keys distinguish from strings, which
     distinguish from numbers) but derive each from the theme's own colours, and
     hold each to the 3:1 marker floor against the code plate it is drawn on. */
  const codePlate = mode => pick(parsed, mode, 'muted', 'card', 'background');
  const syntax = (mode, ink, fallback) => {
    const value = ink ?? fallback;
    if (value === null) return null;
    return ensureContrast(value, codePlate(mode), 3);
  };
  // Property keys and array indices: the theme's own label ink.
  put('--dsw-alias-json-tree-property',
    pair(parsed, mode => syntax(mode, pick(parsed, mode, 'muted-foreground', 'foreground'))));
  // Punctuation and braces are structure, not data: the dimmest readable ink.
  put('--dsw-alias-json-tree-punctuation',
    pair(parsed, mode => syntax(mode, pick(parsed, mode, 'muted-foreground', 'foreground'))));
  // The cursor/expander glyph.
  put('--dsw-alias-json-tree-icon',
    pair(parsed, mode => syntax(mode, pick(parsed, mode, 'muted-foreground', 'foreground'))));
  // Strings, numbers and keywords keep distinct hues so the tree still parses at a
  // glance; they fall back to the theme accent family when the palette has none.
  put('--dsw-alias-json-tree-string',
    pair(parsed, mode => syntax(mode, pick(parsed, mode, 'chart-1'), pick(parsed, mode, 'primary'))));
  put('--dsw-alias-json-tree-number',
    pair(parsed, mode => syntax(mode, pick(parsed, mode, 'chart-2'), pick(parsed, mode, 'primary'))));
  put('--dsw-alias-json-tree-keyword',
    pair(parsed, mode => syntax(mode, pick(parsed, mode, 'chart-3'), pick(parsed, mode, 'primary'))));
  // Hover wash over a row.
  put('--dsw-alias-json-tree-hover',
    pair(parsed, mode => tintOverlay(pick(parsed, mode, 'foreground'), 6)));

  /* Toast action link ("Retry", "Undo").
     DSH hardcodes it to `deepseek-400`, a mid blue chosen for its own dark toast
     plate. Two things make that wrong here: the theme recolours `toast-bg`, and
     that plate is INVERTED — `foreground` in every scheme, so it is dark in light
     mode and light in dark mode. Measuring the accent against the page (instead of
     against the toast plate) produced 1.52:1 on claude. The link must be measured
     against the plate it actually sits on: the inverted one. */
  put('--dsw-alias-toast-action',
    pair(parsed, mode => {
      const plate = invertedPlate(mode);
      if (plate === null) return null;
      // The accent is the author's intent, but a saturated primary rarely carries
      // text: push it away from the inverted plate until it reads.
      return ensureContrast(pick(parsed, mode, 'primary', 'ring'), plate, 4.5);
    }));
  // Shipped as `neutral-00` at 50% light / 5% dark: a wash, not a surface.
  put('--dsw-alias-card-tile-fill',
    pair(parsed, mode => tintOverlay(pick(parsed, mode, 'foreground'), isLightColor(page(mode)) ? 5 : 4)));

  // Hover cards are a deliberately inverted plate in both schemes (shipped dark
  // `neutral-bluish-850` under near-white labels), exactly like tooltips.
  const hoverInk = mode => pick(parsed, mode, 'background', 'primary-foreground');
  put('--dsw-alias-hovercard-bg', pair(parsed, mode => tintOverlay(invertedPlate(mode), 92)));
  put('--dsw-alias-hovercard-label-primary', pair(parsed, hoverInk));
  put('--dsw-alias-hovercard-label-secondary',
    pair(parsed, mode => mixWith(hoverInk(mode), page(mode), 30)));
  put('--dsw-alias-hovercard-label-tertiary',
    pair(parsed, mode => mixWith(hoverInk(mode), page(mode), 45)));
  put('--dsw-alias-hovercard-state-done', pair(parsed, success));
  put('--dsw-alias-hovercard-state-error', pair(parsed, mode => pick(parsed, mode, 'destructive')));

  // Text on a saturated plate (shipped `neutral-bluish-00`, i.e. white).
  put('--dsw-alias-label-on-color',
    pair(parsed, mode => pick(parsed, mode, 'primary-foreground', 'background')));
  // Read only by failed-job rows. DSH never declares it, so leaving it unmapped
  // would make those rows inherit a colour instead of the error state.
  // Error text, held to the same AA floor as body copy. A theme's `destructive`
  // is chosen to be a strong *fill* (often a deep red on a light page); reused
  // as ink it measured 1.05:1 on t3-chat dark and 2.0:1 on the legacy fixture,
  // i.e. an error toast whose message could not be read at the moment it
  // mattered most.
  put('--dsw-alias-label-error', pair(parsed, mode => ensureContrastOn(
    pick(parsed, mode, 'destructive'),
    [page(mode), pick(parsed, mode, 'muted', 'card', 'background')], 4.5)));
  // `label-quaternary` is read by disabled seats (agent-preset, sidebar-browser)
  // but DSH never declares it, so without a value those disabled labels inherit
  // whatever colour their container happens to have — in practice a dark ink on
  // a dark plate once the theme darkens the panel. It is the disabled rung, so it
  // is held to the same 3:1 incidental floor as `caption`/`dimmed`.
  put('--dsw-alias-label-quaternary',
    // Feed `ensureContrast` a literal colour, not a pre-mixed one: a nested
    // color-mix cannot be parsed back into channels, so the guard would return it
    // unchanged and silently fail the very floor it was added to enforce.
    pair(parsed, mode => ensureContrast(
      pick(parsed, mode, 'muted-foreground', 'foreground'), page(mode), 3)));
  // Same story: read by the chat footer as a separator dot/marker and by
  // nothing else. Undeclared upstream, so it needs the theme's border ink.
  put('--dsw-alias-separator-primary',
    pair(parsed, mode => ensureContrast(
      pick(parsed, mode, 'border', 'muted-foreground', 'foreground'), page(mode), 3)));

  put('--dsw-alias-border-selected', pair(parsed, mode => pick(parsed, mode, 'ring', 'primary')));

  // --- sidebar glass and wash -------------------------------------------
  // `ui-sidebar` and `ui-layout` paint their own translucent sidebar plates
  // from these. They matter specifically because this plugin can put a
  // wallpaper behind the window: leaving them at DSH's stock white/black washes
  // makes the sidebar read as an unrelated grey slab over a coloured photo.
  // Each is an alpha overlay (the shipped values are `#ffffff26`-style), so the
  // theme supplies the HUE and the shipped alpha is preserved.
  const sidebarGlassInk = mode => pick(parsed, mode, 'sidebar-foreground', 'foreground');
  put('--dsw-specific-sidebar-glass-fill', pair(parsed, mode => alphaOver(raised(mode), 0.15)));
  put('--dsw-specific-sidebar-glass-hover', pair(parsed, mode => alphaOver(raised(mode), 0.27)));
  put('--dsw-specific-sidebar-glass-collapsed-fill',
    pair(parsed, mode => alphaOver(raised(mode), 0.19)));
  put('--dsw-specific-sidebar-glass-collapsed-hover',
    pair(parsed, mode => alphaOver(raised(mode), 0.3)));
  // The wash is a faint gradient at the top and bottom of the sidebar, shipped
  // as a blue-ish tint; the theme's accent takes that role.
  const wash = mode => alphaOver(pick(parsed, mode, 'ring', 'primary', 'accent'), 0.09);
  put('--dsw-specific-sidebar-wash-top', pair(parsed, wash));
  put('--dsw-specific-sidebar-wash-bottom', pair(parsed, wash));
  put('--dsw-specific-sidebar-wash-top-clear',
    pair(parsed, mode => alphaOver(pick(parsed, mode, 'ring', 'primary', 'accent'), 0)));
  put('--dsw-specific-sidebar-wash-bottom-clear',
    pair(parsed, mode => alphaOver(pick(parsed, mode, 'ring', 'primary', 'accent'), 0)));
  // Seeded from the sidebar ink so the tint tracks the sidebar's own text hue.
  put('--dsw-specific-sidebar-tint',
    pair(parsed, mode => alphaOver(sidebarGlassInk(mode), 0.03)));
  put('--dsw-specific-sidebar-right-flash',
    pair(parsed, mode => tintOverlay(pick(parsed, mode, 'ring', 'primary'), 14)));
  put('--dsw-specific-guide-hero',
    pair(parsed, mode => tintOverlay(pick(parsed, mode, 'primary'), 12)));

  // Onboarding is a real surface in Settings → Account, not fixed brand art, so
  // it follows the theme like everything else.
  put('--dsw-alias-onboarding-accent', pair(parsed, mode => pick(parsed, mode, 'primary')));
  put('--dsw-alias-onboarding-card-fill', pair(parsed, raised));
  put('--dsw-alias-onboarding-secondary-fill', pair(parsed, sunken));
  put('--dsw-alias-onboarding-checkbox-border',
    pair(parsed, mode => pick(parsed, mode, 'border', 'input')));
  // "Deep diving" is the reasoning state label; the theme's accent is its role.
  put('--dsw-alias-label-deep-diving',
    pair(parsed, mode => mixWith(pick(parsed, mode, 'primary', 'ring'), page(mode), 12)));
  put('--dsw-alias-label-deep-diving-shimmer',
    pair(parsed, mode => mixWith(pick(parsed, mode, 'primary', 'ring'), page(mode), 42)));
  put('--dsw-alias-chart-messages', pair(parsed, mode => pick(parsed, mode, 'chart-1', 'primary')));
  put('--dsw-alias-chart-system',
    pair(parsed, mode => pick(parsed, mode, 'chart-2', 'muted-foreground')));
  put('--dsw-alias-chart-tools',
    pair(parsed, mode => pick(parsed, mode, 'chart-3', 'chart-4', 'primary')));
  put('--dsw-alias-trajectory-accent',
    pair(parsed, mode => pick(parsed, mode, 'chart-2', 'ring', 'primary')));
  put('--dsw-specific-file-upload-track',
    pair(parsed, mode => tintOverlay(pick(parsed, mode, 'foreground'), 8)));

  // --- borders ----------------------------------------------------------
  if (settings.borders !== 'off') {
    const soften = settings.borders === 'soft';
    const borderOf = mode => pick(parsed, mode, 'border', 'input');
    if (soften) {
      put('--dsw-alias-border-l1', pair(parsed, mode => softenBorder(borderOf(mode), 45)));
      put('--dsw-alias-border-l2', pair(parsed, mode => softenBorder(borderOf(mode), 80)));
      put('--dsw-alias-border-l2-darkmode-thin', pair(parsed, mode => softenBorder(borderOf(mode), 45)));
      put('--dsw-alias-border-l3', pair(parsed, mode => softenBorder(borderOf(mode), 100)));
      put('--dsw-alias-border-l4', pair(parsed, mode => softenBorder(borderOf(mode), 100)));
    } else {
      for (const token of [
        '--dsw-alias-border-l1',
        '--dsw-alias-border-l2',
        '--dsw-alias-border-l2-darkmode-thin',
        '--dsw-alias-border-l3',
        '--dsw-alias-border-l4',
      ]) {
        put(token, pair(parsed, borderOf));
      }
    }
    put('--dsw-alias-border-inverted', pair(parsed, mode => softenBorder(page(mode), 12)));
    put('--dsw-alias-border-inverted2', pair(parsed, mode => softenBorder(page(mode), 18)));
    put('--dsw-alias-button-ghost-active-border', pair(parsed, borderOf));
    put('--dsw-alias-interactive-bg-hover',
      pair(parsed, mode => tintOverlay(pick(parsed, mode, 'accent', 'foreground'), 8)));
    put('--dsw-alias-interactive-bg-active',
      pair(parsed, mode => tintOverlay(pick(parsed, mode, 'accent', 'foreground'), 14)));
  }

  // --- optional polish --------------------------------------------------
  if (settings.extras) {
    put('--dsw-alias-markdown-code-block', pair(parsed, sunken));
    put('--dsw-alias-markdown-code-block-banner',
      pair(parsed, mode => liftFrom(sunken(mode), page(mode), 6)));
    put('--dsw-alias-markdown-inline-code',
      pair(parsed, mode => pick(parsed, mode, 'muted', 'secondary', 'card')));
    put('--dsw-alias-markdown-code-segment-selected', pair(parsed, raised));
    put('--dsw-alias-markdown-code-segment-unselected', pair(parsed, sunken));
    put('--dsw-alias-markdown-tag', pair(parsed, mode => pick(parsed, mode, 'secondary', 'muted')));
    // NOT a text colour: `markdown-citation` paints the 2px rule down the side of
    // a quoted passsage (`trajectory`'s thinkingQuote). A rule that blends into
    // the page is the same as no rule at all, which is what the old
    // `mixWith(..., page, 55)` produced — measured at 1.04:1, i.e. invisible. Keep
    // the theme's border strength, then only nudge it if the border colour itself
    // is too close to the page to register as a line.
    put('--dsw-alias-markdown-citation', pair(parsed, mode => ensureContrast(
      pick(parsed, mode, 'border', 'muted-foreground', 'foreground'), page(mode), 3)));
    put('--dsw-alias-interactive-bg-hover-solid',
      pair(parsed, mode => pick(parsed, mode, 'accent', 'secondary')));
    put('--dsw-alias-interactive-bg-hover-accent',
      pair(parsed, mode => tintOverlay(pick(parsed, mode, 'ring', 'primary'), 22)));
    put('--dsw-specific-sidebar-nav-item-active',
      pair(parsed, mode => pick(parsed, mode, 'sidebar-accent', 'accent', 'secondary')));
    put('--dsw-specific-sidebar-nav-item-active-accent',
      pair(parsed, mode => pick(parsed, mode, 'sidebar-primary', 'primary')));
    put('--dsw-specific-bubble', pair(parsed, mode => pick(parsed, mode, 'muted', 'secondary', 'card')));
    put('--dsw-specific-bubble-highlight',
      pair(parsed, mode => pick(parsed, mode, 'accent', 'secondary', 'muted')));
    put('--dsw-alias-scrollbar-bg-l1',
      pair(parsed, mode => mixWith(pick(parsed, mode, 'muted-foreground', 'border'), page(mode), 45)));
    put('--dsw-alias-scrollbar-bg-l2',
      pair(parsed, mode => mixWith(pick(parsed, mode, 'muted-foreground', 'border'), page(mode), 60)));
    put('--dsw-alias-scrollbar-hover-l1',
      pair(parsed, mode => mixWith(pick(parsed, mode, 'muted-foreground', 'border'), page(mode), 62)));
    put('--dsw-alias-scrollbar-hover-l2',
      pair(parsed, mode => mixWith(pick(parsed, mode, 'muted-foreground', 'border'), page(mode), 78)));
    put('--dsw-alias-label-shimmer',
      pair(parsed, mode => mixWith(pick(parsed, mode, 'muted-foreground', 'foreground'), page(mode), 35)));
    put('--dsw-alias-illustration-background', pair(parsed, mode => pick(parsed, mode, 'muted', 'secondary')));
    put('--dsw-alias-illustration-surface', pair(parsed, raised));
    put('--dsw-alias-illustration-backing',
      pair(parsed, mode => liftFrom(pick(parsed, mode, 'muted', 'secondary'), page(mode), 12)));
    put('--dsw-alias-illustration-detail',
      pair(parsed, mode => mixWith(pick(parsed, mode, 'muted-foreground'), page(mode), 60)));
    put('--dsw-alias-illustration-inset', pair(parsed, raised));
    put('--dsw-alias-illustration-shadow', pair(parsed, mode => pick(parsed, mode, 'border', 'muted')));
    put('--dsw-alias-file-diff-added-bg', pair(parsed, mode => tintOverlay(success(mode), 16)));
    put('--dsw-alias-file-diff-added-gutter', pair(parsed, mode => tintOverlay(success(mode), 8)));
    put('--dsw-alias-file-diff-added-marker', pair(parsed, success));
    put('--dsw-alias-file-diff-deleted-bg', pair(parsed, mode => tintOverlay(pick(parsed, mode, 'destructive'), 14)));
    put('--dsw-alias-file-diff-deleted-gutter', pair(parsed, mode => tintOverlay(pick(parsed, mode, 'destructive'), 7)));
    put('--dsw-alias-file-diff-deleted-marker', pair(parsed, mode => pick(parsed, mode, 'destructive')));
    put('--dsw-alias-code-diff-added', pair(parsed, mode => tintOverlay(success(mode), 10)));
    put('--dsw-alias-code-diff-deleted', pair(parsed, mode => tintOverlay(pick(parsed, mode, 'destructive'), 10)));
  }

  // --- radius -----------------------------------------------------------
  if (settings.radius !== 'off' && typeof parsed.shared?.radius === 'string') {
    for (const [token, value] of Object.entries(radiusTokens(parsed.shared.radius))) {
      tokens[token] = { light: value, dark: value };
    }
  }

  // --- fonts ------------------------------------------------------------
  // `--dsh-font-family-*` belong to the theme presenter (it rewrites them from
  // the user's font settings on every publish), so the theme writes the derived
  // body variables instead — those are plain `var()` chains the presenter
  // leaves alone.
  if (settings.fonts) {
    const sans = parsed.shared?.['font-sans'];
    if (typeof sans === 'string') {
      if (isSafeFontStack(sans)) tokens['--dsw-font-family'] = { light: sans, dark: sans };
      else warnings.push('ignored --font-sans: characters outside a font list');
    }
    const mono = parsed.shared?.['font-mono'];
    if (typeof mono === 'string') {
      if (isSafeFontStack(mono)) tokens['--ds-font-family-code'] = { light: mono, dark: mono };
      else warnings.push('ignored --font-mono: characters outside a font list');
    }
  }

  // --- static ramps -----------------------------------------------------
  // Components that bypass the alias layer (`deliverables`, `plan`, `schedule`,
  // `sidebar-files`, `sidebar-right`) paint with these ramps directly, so they
  // have to move too or those panels keep their stock colours.
  if (settings.ramps) {
    for (const [token, modes] of Object.entries(staticRamps(parsed))) {
      put(token, modes);
    }
  }

  if (Object.keys(tokens).length === 0) warnings.push('nothing to apply');
  return { tokens, warnings, count: Object.keys(tokens).length };
}

// ---------------------------------------------------------------------------
// Readability audit (WCAG 2.1 contrast)
// ---------------------------------------------------------------------------

/**
 * Decode a CSS colour into linear-light sRGB channels.
 *
 * `luminance()` above is a *proxy* — good enough to decide which end of a
 * scale a colour belongs to, but not to compute a contrast ratio with. WCAG
 * needs real relative luminance, which means de-gamma'd channels, so that is
 * computed here from actual sRGB values.
 *
 * @param value - a CSS colour.
 * @returns `{ r, g, b }` in linear light (0..1 each), or null when unknown.
 */
function toLinearRgb(value) {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (text === '') return null;
  if (/^white$/i.test(text)) return { r: 1, g: 1, b: 1 };
  if (/^black$/i.test(text)) return { r: 0, g: 0, b: 0 };
  if (/^transparent$/i.test(text)) return null;

  // A derived step is a `color-mix(...)`; interpolate its endpoints in linear
  // light, which is the space the contrast ratio is defined in.
  const mixFirst = text.match(/^color-mix\([^,]+,\s*(.+?)\s+(\d*\.?\d+)%\s*,\s*(.+)\)$/i);
  const mixSecond = text.match(/^color-mix\([^,]+,\s*(.+?)\s*,\s*(.+?)\s+(\d*\.?\d+)%\s*\)$/i);
  const mix = mixFirst ?? mixSecond;
  if (mix !== null) {
    const a = toLinearRgb(mix[1]);
    const b = toLinearRgb(mixFirst !== null ? mix[3] : mix[2]);
    const share = Number(mixFirst !== null ? mix[2] : mix[3]) / 100;
    if (a !== null && b !== null && Number.isFinite(share)) {
      const firstShare = mixFirst !== null ? share : 1 - share;
      return {
        r: a.r * firstShare + b.r * (1 - firstShare),
        g: a.g * firstShare + b.g * (1 - firstShare),
        b: a.b * firstShare + b.b * (1 - firstShare),
      };
    }
    return null;
  }

  let srgb = null;

  const oklch = text.match(/oklch\(\s*(-?\d*\.?\d+)(%?)\s+(-?\d*\.?\d+)\s+(-?\d*\.?\d+)/i);
  if (oklch !== null) {
    const rawL = Number(oklch[1]);
    const chroma = Number(oklch[3]);
    const angle = Number(oklch[4]);
    if (![rawL, chroma, angle].every(Number.isFinite)) return null;
    const L = oklch[2] === '%' ? rawL / 100 : (rawL > 1 ? rawL / 100 : rawL);
    // OKLCH -> OKLab -> linear sRGB (Björn Ottosson's matrices).
    const rad = (angle * Math.PI) / 180;
    const A = chroma * Math.cos(rad);
    const B = chroma * Math.sin(rad);
    const l_ = L + 0.3963377774 * A + 0.2158037573 * B;
    const m_ = L - 0.1055613458 * A - 0.0638541728 * B;
    const s_ = L - 0.0894841775 * A - 1.2914855480 * B;
    const l3 = l_ * l_ * l_;
    const m3 = m_ * m_ * m_;
    const s3 = s_ * s_ * s_;
    const lin = {
      r: 4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3,
      g: -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3,
      b: -0.0041960863 * l3 - 0.7034186147 * m3 + 1.7076147010 * s3,
    };
    // Out-of-gamut results cannot be displayed; clamp exactly as the browser
    // does when it paints an sRGB surface.
    return {
      r: unit(lin.r), g: unit(lin.g), b: unit(lin.b),
    };
  }

  const hsl = text.match(/hsla?\(\s*(-?\d*\.?\d+)(?:deg)?[\s,]+(-?\d*\.?\d+)%[\s,]+(-?\d*\.?\d+)%/i);
  if (hsl !== null) {
    const h = ((Number(hsl[1]) % 360) + 360) % 360;
    const sat = Number(hsl[2]) / 100;
    const light = Number(hsl[3]) / 100;
    if (![h, sat, light].every(Number.isFinite)) return null;
    const c = (1 - Math.abs(2 * light - 1)) * sat;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = light - c / 2;
    const table = [
      [c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x],
    ];
    const [r, g, b] = table[Math.floor(h / 60) % 6];
    srgb = { r: r + m, g: g + m, b: b + m };
  }

  if (srgb === null) {
    const rgb = text.match(/rgba?\(\s*(-?\d*\.?\d+)\s*[, ]\s*(-?\d*\.?\d+)\s*[, ]\s*(-?\d*\.?\d+)/i);
    if (rgb !== null) {
      const [r, g, b] = [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
      if (![r, g, b].every(Number.isFinite)) return null;
      srgb = { r: unit(r / 255), g: unit(g / 255), b: unit(b / 255) };
    }
  }

  if (srgb === null) {
    const hex = text.match(/^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i);
    if (hex !== null) {
      let digits = hex[1].slice(0, 6); // the alpha nibble(s) never change hue
      if (digits.length === 3 || digits.length === 4) {
        digits = digits.slice(0, 3).split('').map(ch => ch + ch).join('');
      }
      const n = Number.parseInt(digits, 16);
      if (!Number.isFinite(n)) return null;
      srgb = {
        r: ((n >> 16) & 255) / 255,
        g: ((n >> 8) & 255) / 255,
        b: (n & 255) / 255,
      };
    }
  }

  if (srgb === null) return null;
  // De-gamma: sRGB transfer function -> linear light.
  const channel = (c) => {
    const v = unit(c);
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return { r: channel(srgb.r), g: channel(srgb.g), b: channel(srgb.b) };
}

/**
 * WCAG 2.1 relative luminance of a CSS colour.
 *
 * @param value - a CSS colour.
 * @returns 0..1, or null when the format is not understood.
 */
function relativeLuminance(value) {
  const lin = toLinearRgb(value);
  if (lin === null) return null;
  return unit(0.2126 * lin.r + 0.7152 * lin.g + 0.0722 * lin.b);
}

/**
 * WCAG 2.1 contrast ratio between two colours (1..21).
 *
 * @param foreground - text / icon colour.
 * @param background - plate it sits on.
 * @returns the ratio, or null when either colour is unreadable.
 */
function contrastRatio(foreground, background) {
  const a = relativeLuminance(foreground);
  const b = relativeLuminance(background);
  if (a === null || b === null) return null;
  const lighter = Math.max(a, b);
  const darker = Math.min(a, b);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * The pairs that decide whether a theme is actually readable.
 *
 * Each entry names the ink and the plate it is painted on, plus the WCAG floor
 * that applies. `large: true` uses the 3:1 large-text floor (WCAG 1.4.3 counts
 * 18.66px bold or 24px regular as large; the Harness UI has both 11px captions
 * and 14px body, so the caption row is judged at the lower floor and labelled).
 */
const CONTRAST_PAIRS = [
  { id: 'body', ink: '--dsw-alias-label-primary', plate: '--dsw-alias-bg-base', min: 4.5 },
  { id: 'secondary', ink: '--dsw-alias-label-secondary', plate: '--dsw-alias-bg-base', min: 4.5 },
  { id: 'card', ink: '--dsw-alias-label-primary', plate: '--dsw-alias-card-fill', min: 4.5 },
  /* Input fields: the theme's own input fill against the theme's own body ink.
     4.5 is the right floor and some themes (claude) sit at 4.38 — that is a real,
     reportable near-miss in the theme's palette, not something the plugin may fix
     by repainting `label-primary`, which must stay the author's ink. It is left
     in the audit so the number is visible instead of being optimised away. */
  { id: 'input', ink: '--dsw-alias-label-primary', plate: '--dsw-specific-input-major', min: 4.5 },
  { id: 'button', ink: '--dsw-alias-label-primary-foreground', plate: '--dsw-alias-button-primary-fill', min: 4.5 },
  { id: 'link', ink: '--dsw-alias-link', plate: '--dsw-alias-bg-base', min: 4.5 },
  { id: 'error', ink: '--dsw-alias-label-error', plate: '--dsw-alias-bg-base', min: 4.5 },
  { id: 'caption', ink: '--dsw-alias-label-tertiary', plate: '--dsw-alias-bg-base', min: 3, large: true },
  /* The rows below are the ones that were previously never measured. Every one of
     them is text or a rule a user actually reads, and an unmeasured pair is how a
     theme shipped with 1.5:1 captions while the panel still showed a pass. */
  // The dimmed hierarchy, on the plate each rung is actually drawn on.
  { id: 'caption-plate', ink: '--dsw-alias-label-caption', plate: '--dsw-alias-bg-base', min: 3, large: true },
  { id: 'dimmed', ink: '--dsw-alias-label-dimmed', plate: '--dsw-alias-bg-base', min: 3, large: true },
  { id: 'disabled', ink: '--dsw-alias-label-quaternary', plate: '--dsw-alias-bg-base', min: 3, large: true },
  // Secondary copy also lands on cards, which sit one step off the page.
  { id: 'secondary-card', ink: '--dsw-alias-label-secondary', plate: '--dsw-alias-bg-layer-1', min: 4.5 },
  // Brand ink and the accent link, on the page.
  { id: 'brand', ink: '--dsw-alias-brand-text', plate: '--dsw-alias-bg-base', min: 4.5 },
  // Markdown surfaces: the empty-block caption sits on the code plate, and a
  // citation rule must register as a line at the 3:1 non-text floor.
  { id: 'code-caption', ink: '--dsw-alias-markdown-placeholder', plate: '--dsw-alias-markdown-code-block', min: 3, large: true },
  { id: 'citation-rule', ink: '--dsw-alias-markdown-citation', plate: '--dsw-alias-bg-base', min: 3, large: true },
  // Document preview and menu icons are read as text in the sidebar.
  { id: 'preview', ink: '--dsw-alias-label-document-preview', plate: '--dsw-alias-bg-layer-1', min: 4.5 },
  { id: 'menu-icon', ink: '--dsw-alias-menu-icon', plate: '--dsw-alias-bg-layer-2', min: 3, large: true },
  /* Status markers. The Timeline draws its task levels and status words with
     these, so an invisible one is a broken surface, not a taste question. Held to
     the 3:1 non-text floor. */
  { id: 'state-done', ink: '--dsw-alias-state-done-primary', plate: '--dsw-alias-bg-base', min: 3, large: true },
  { id: 'state-business', ink: '--dsw-alias-state-business-primary', plate: '--dsw-alias-bg-base', min: 3, large: true },
  { id: 'state-error', ink: '--dsw-alias-state-error-primary', plate: '--dsw-alias-bg-base', min: 3, large: true },
  { id: 'state-success', ink: '--dsw-alias-state-success-primary', plate: '--dsw-alias-bg-base', min: 3, large: true },
  { id: 'state-warn', ink: '--dsw-alias-state-warn-primary', plate: '--dsw-alias-bg-base', min: 3, large: true },
  /* JSON payload syntax, read inside the code plate the theme recolours. */
  { id: 'json-property', ink: '--dsw-alias-json-tree-property', plate: '--dsw-alias-markdown-code-block', min: 3, large: true },
  { id: 'json-punctuation', ink: '--dsw-alias-json-tree-punctuation', plate: '--dsw-alias-markdown-code-block', min: 3, large: true },
  { id: 'json-string', ink: '--dsw-alias-json-tree-string', plate: '--dsw-alias-markdown-code-block', min: 3, large: true },
  { id: 'json-number', ink: '--dsw-alias-json-tree-number', plate: '--dsw-alias-markdown-code-block', min: 3, large: true },
  { id: 'json-keyword', ink: '--dsw-alias-json-tree-keyword', plate: '--dsw-alias-markdown-code-block', min: 3, large: true },
  /* Text on the inverted toast plate — the "Retry"/"Undo" affordance. Measured
     against `toast-bg` (the inverted fill), never the page. */
  { id: 'toast-action', ink: '--dsw-alias-toast-action', plate: '--dsw-alias-toast-bg', min: 4.5 },
];

/**
 * Grade a built override layer for readability.
 *
 * Deliberately measures the tokens the plugin produced rather than the theme's
 * raw variables: the interesting number is the contrast the user will actually
 * see after DSH's derivation ladder, not the contrast the author typed.
 *
 * A pair whose two tokens are not both present is reported as `skipped`, never
 * as a pass — silence must not read as approval.
 *
 * @param tokens - the `buildOverrides()` output map.
 * @param mode - `'light'` or `'dark'`.
 * @returns `{ rows, worst, failing, checked }`.
 */
function auditContrast(tokens, mode) {
  const rows = [];
  for (const pair of CONTRAST_PAIRS) {
    const inkModes = tokens?.[pair.ink];
    const plateModes = tokens?.[pair.plate];
    const ink = inkModes === null || inkModes === undefined ? null : inkModes[mode];
    const plate = plateModes === null || plateModes === undefined ? null : plateModes[mode];
    if (typeof ink !== 'string' || typeof plate !== 'string') {
      rows.push({ ...pair, ratio: null, verdict: 'skipped' });
      continue;
    }
    const ratio = contrastRatio(ink, plate);
    if (ratio === null) {
      rows.push({ ...pair, ratio: null, verdict: 'skipped', ink, plate });
      continue;
    }
    // Round to one decimal for display, but grade on the exact value: rounding
    // 4.49 up to 4.5 would turn a fail into a pass.
    const verdict = ratio >= pair.min ? (ratio >= pair.min + 3 ? 'aaa' : 'pass') : 'fail';
    rows.push({ ...pair, ink, plate, ratio: Math.round(ratio * 100) / 100, verdict });
  }
  const checked = rows.filter(row => row.ratio !== null);
  const failing = checked.filter(row => row.verdict === 'fail');
  return {
    rows,
    checked: checked.length,
    failing: failing.length,
    worst: checked.length === 0
      ? null
      : checked.reduce((low, row) => (row.ratio < low.ratio ? row : low), checked[0]),
  };
}

/**
 * Human-readable summary of one applied layer, for the settings page.
 *
 * A mode value must be a real string with no leaked `NaN`/`undefined`; an
 * invalid entry is dropped rather than rendered into the UI.
 *
 * @param tokens - override layer.
 * @returns one row per token with valid `light`/`dark` strings.
 */
function describeOverrides(tokens) {
  if (tokens === null || typeof tokens !== 'object') return [];
  const safe = (value) => typeof value === 'string' && value !== ''
    && !/NaN|undefined|\[object Object\]/.test(value);
  return Object.entries(tokens)
    .filter(([, modes]) => modes !== null && typeof modes === 'object'
      && safe(modes.light) && safe(modes.dark))
    .map(([name, modes]) => ({
      name,
      light: modes.light,
      dark: modes.dark,
    }));
}

// ---------------------------------------------------------------------------
// Visual Color Tweaker & Wallpaper Palette Extraction
// ---------------------------------------------------------------------------

/** Convert 0..255 RGB channels to a lowercase `#rrggbb` hex string. */
function rgbToHex(r, g, b) {
  const byte = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${byte(r)}${byte(g)}${byte(b)}`;
}

/** Compute HSL (h in 0..360, s/l in 0..1) from 0..255 RGB. */
function rgbToHsl(r, g, b) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) * 60;
  else if (max === gn) h = ((bn - rn) / d + 2) * 60;
  else h = ((rn - gn) / d + 4) * 60;
  return { h, s, l };
}

/** Convert HSL (h in 0..360, s/l in 0..1) to `#rrggbb`. */
function hslToHex(h, s, l) {
  const hn = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0; let g = 0; let b = 0;
  if (hn < 60) { r = c; g = x; }
  else if (hn < 120) { r = x; g = c; }
  else if (hn < 180) { g = c; b = x; }
  else if (hn < 240) { g = x; b = c; }
  else if (hn < 300) { r = x; b = c; }
  else { r = c; b = x; }
  return rgbToHex((r + m) * 255, (g + m) * 255, (b + m) * 255);
}

/**
 * Extract a dominant background mood and two vibrant accent colors from raw
 * RGBA pixel data (e.g. from a downscaled wallpaper `<canvas>`).
 *
 * Pure and DOM-free so it is unit-testable in Node. Uses 5-bit per channel
 * color bucketing (32×32×32) with saturation/luminance weighting so the primary
 * accent never collapses into muddy grey or pure black/white.
 *
 * @param rgbaData - Uint8ClampedArray or numeric array of length >= width*height*4.
 * @param width - sampled image width.
 * @param height - sampled image height.
 * @returns `{ background, primary, accent, isDark, dominantHex }` or `null`.
 */
function extractPaletteFromPixels(rgbaData, width, height) {
  if (!rgbaData || rgbaData.length < 4 || width <= 0 || height <= 0) return null;
  const totalPixels = Math.min(Math.floor(rgbaData.length / 4), width * height);
  const stride = Math.max(1, Math.floor(totalPixels / 4096));
  const buckets = new Map();
  let lumaSum = 0;
  let sampleCount = 0;

  for (let p = 0; p < totalPixels; p += stride) {
    const idx = p * 4;
    const a = rgbaData[idx + 3];
    if (a < 128) continue;
    const r = rgbaData[idx];
    const g = rgbaData[idx + 1];
    const b = rgbaData[idx + 2];
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    let entry = buckets.get(key);
    if (entry === undefined) {
      entry = { count: 0, r: 0, g: 0, b: 0 };
      buckets.set(key, entry);
    }
    entry.count += 1;
    entry.r += r;
    entry.g += g;
    entry.b += b;
    lumaSum += (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    sampleCount += 1;
  }
  if (sampleCount === 0) return null;

  const avgLuma = lumaSum / sampleCount;
  const isDark = avgLuma < 0.52;

  const swatches = [];
  for (const entry of buckets.values()) {
    const r = entry.r / entry.count;
    const g = entry.g / entry.count;
    const b = entry.b / entry.count;
    const hsl = rgbToHsl(r, g, b);
    const weight = entry.count / sampleCount;
    // Vibrant score favors saturated, mid-lightness colors with meaningful area.
    const lumaFitness = 1 - Math.min(1, Math.abs(hsl.l - 0.52) * 2.1);
    const vibrantScore = (hsl.s * 0.75 + 0.1) * lumaFitness * Math.sqrt(weight);
    swatches.push({ r, g, b, hsl, weight, vibrantScore });
  }
  swatches.sort((a, b) => b.weight - a.weight);
  const dominant = swatches[0];
  const dominantHex = rgbToHex(dominant.r, dominant.g, dominant.b);

  const byVibrant = [...swatches].sort((a, b) => b.vibrantScore - a.vibrantScore);
  const primarySwatch = byVibrant[0] ?? dominant;
  // Pick an accent at least 35° away in hue from primary when available.
  const accentSwatch = byVibrant.find(s => {
    const diff = Math.abs(s.hsl.h - primarySwatch.hsl.h);
    const hueDist = Math.min(diff, 360 - diff);
    return hueDist >= 35 && s.hsl.s >= 0.18;
  }) ?? primarySwatch;

  // Tame the page background so it carries the wallpaper's hue without washing
  // out text contrast: gentle tint on dark (L≈0.11) or light (L≈0.97).
  const bgHue = dominant.hsl.h;
  const bgSat = Math.min(0.22, dominant.hsl.s * 0.45);
  const background = isDark
    ? hslToHex(bgHue, bgSat, 0.11)
    : hslToHex(bgHue, Math.min(0.18, bgSat), 0.97);

  const primarySat = Math.max(0.45, Math.min(0.82, primarySwatch.hsl.s || 0.55));
  const primary = isDark
    ? hslToHex(primarySwatch.hsl.h, primarySat, 0.64)
    : hslToHex(primarySwatch.hsl.h, primarySat, 0.44);

  const accentHue = accentSwatch === primarySwatch ? (primarySwatch.hsl.h + 30) % 360 : accentSwatch.hsl.h;
  const accentSat = Math.max(0.28, Math.min(0.65, accentSwatch.hsl.s || 0.35));
  const accent = isDark
    ? hslToHex(accentHue, accentSat, 0.22)
    : hslToHex(accentHue, accentSat, 0.92);

  return { background, primary, accent, isDark, dominantHex };
}

/**
 * Synthesize a complete, tweakcn-compatible `:root` + `.dark` CSS string from
 * a small set of visual color picks (used by both the Visual Color Tweaker and
 * the Wallpaper Auto-Theme extractor).
 *
 * Companion mode is derived through `deriveCompanion()` so both light and dark
 * palettes stay coherent and pass the 28-pair WCAG audit.
 */
function synthesizeThemeFromColors(spec = {}) {
  const requestedDark = spec.mode === 'dark';
  const label = typeof spec.name === 'string' && spec.name.trim() !== ''
    ? spec.name.trim().replace(/\*\//g, '')
    : 'Custom Palette';

  const safeColor = (val, fallback) => {
    if (typeof val !== 'string') return fallback;
    const trimmed = val.trim();
    return trimmed !== '' && isSafeValue(trimmed) ? trimmed : fallback;
  };

  const bg = safeColor(spec.background, requestedDark ? '#14151a' : '#fafafa');
  const isDark = isLightColor(bg) === false;
  const primary = safeColor(spec.primary, isDark ? '#7c8cff' : '#4f46e5');
  const radius = typeof spec.radius === 'string' && /^\d+(?:\.\d+)?(?:px|rem|em)$/.test(spec.radius.trim())
    ? spec.radius.trim()
    : '0.625rem';

  const primaryHue = hue(primary) ?? 230;
  const bgHue = hue(bg) ?? primaryHue;

  const buildScheme = (darkMode, useExact) => {
    const pageBg = useExact
      ? bg
      : (darkMode ? hslToHex(bgHue, 0.16, 0.11) : hslToHex(bgHue, 0.14, 0.98));
    const fgRaw = useExact
      ? safeColor(spec.foreground, darkMode ? '#f2f4f8' : '#18181b')
      : (darkMode ? '#f2f4f8' : '#18181b');
    const fg = ensureContrast(fgRaw, pageBg, 7.0) ?? fgRaw;
    const cardBg = useExact && spec.card
      ? safeColor(spec.card, darkMode ? '#1c1e26' : '#ffffff')
      : (darkMode ? hslToHex(bgHue, 0.14, 0.15) : '#ffffff');
    const sidebarBg = useExact && spec.sidebar
      ? safeColor(spec.sidebar, darkMode ? '#101218' : '#f4f5f7')
      : (darkMode ? hslToHex(bgHue, 0.16, 0.09) : hslToHex(bgHue, 0.12, 0.95));
    const mutedBg = darkMode ? hslToHex(bgHue, 0.12, 0.19) : hslToHex(bgHue, 0.10, 0.93);
    const mutedFg = ensureContrast(darkMode ? '#a1a8b8' : '#525866', pageBg, 4.6)
      ?? (darkMode ? '#b8bfd0' : '#474d59');
    const schemePrimary = useExact
      ? primary
      : (darkMode ? hslToHex(primaryHue, 0.68, 0.66) : hslToHex(primaryHue, 0.68, 0.42));
    const primaryFg = isLightColor(schemePrimary) ? '#111113' : '#ffffff';
    const accentBg = useExact && spec.accent
      ? safeColor(spec.accent, darkMode ? hslToHex(primaryHue, 0.28, 0.22) : hslToHex(primaryHue, 0.35, 0.92))
      : (darkMode ? hslToHex(primaryHue, 0.28, 0.22) : hslToHex(primaryHue, 0.35, 0.92));
    const accentFg = ensureContrast(fg, accentBg, 4.6) ?? fg;
    const borderCol = useExact && spec.border
      ? safeColor(spec.border, darkMode ? '#2d3140' : '#d8dce5')
      : (darkMode ? hslToHex(bgHue, 0.12, 0.24) : hslToHex(bgHue, 0.10, 0.86));

    return {
      background: pageBg,
      foreground: fg,
      card: cardBg,
      'card-foreground': fg,
      popover: cardBg,
      'popover-foreground': fg,
      primary: schemePrimary,
      'primary-foreground': primaryFg,
      secondary: mutedBg,
      'secondary-foreground': fg,
      muted: mutedBg,
      'muted-foreground': mutedFg,
      accent: accentBg,
      'accent-foreground': accentFg,
      destructive: darkMode ? '#f87171' : '#dc2626',
      border: borderCol,
      input: borderCol,
      ring: schemePrimary,
      sidebar: sidebarBg,
      'sidebar-foreground': fg,
      'sidebar-primary': schemePrimary,
      'sidebar-primary-foreground': primaryFg,
      'sidebar-accent': accentBg,
      'sidebar-accent-foreground': accentFg,
      'sidebar-border': borderCol,
      'sidebar-ring': schemePrimary,
      radius,
    };
  };

  const lightVars = buildScheme(false, !isDark);
  const darkVars = buildScheme(true, isDark);
  const renderBlock = (vars) => Object.entries(vars)
    .map(([k, v]) => `  --${k}: ${v};`)
    .join('\n');

  return `/* ${label} — generated by dsh-custom-theme */\n:root {\n${renderBlock(lightVars)}\n}\n\n.dark {\n${renderBlock(darkVars)}\n}\n`;
}

    // ---------------------------------------------------------------------
    // Background + liquid-glass layer (generated from src/backdrop.js).
    // ---------------------------------------------------------------------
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
const MAX_DATA_URL_BYTES = 1_500_000;

/** IndexedDB media key prefix and upload cap (150 MiB for local videos/images). */
const IDB_MEDIA_PREFIX = 'idb:';
const MAX_IDB_MEDIA_BYTES = 150 * 1024 * 1024;

/** Return true when a wallpaper source points to a persisted IndexedDB blob. */
function isIdbMediaSource(source) {
  return typeof source === 'string' && /^idb:[a-z0-9_-]{1,64}$/i.test(source.trim());
}

/** Stable IDs/attributes used by the client half. */
const BACKDROP_LAYER_ID = 'dsh-custom-theme-backdrop';
const BACKDROP_ATTR = 'data-dsh-backdrop';
const GLASS_ATTR = 'data-dsh-glass';
/** Set on the wallpaper layer while an opaque WebGL canvas covers the live CSS stack. */
const SHADER_ACTIVE_ATTR = 'data-dsh-shader-active';

const DEFAULT_BACKDROP = Object.freeze({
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
const SLIDER_STEPS = Object.freeze({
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
const LIVE_SCENES = Object.freeze({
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
const LIVE_SCENE_IDS = Object.freeze(Object.keys(LIVE_SCENES));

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
const GPU_SCENE_IDS = Object.freeze(['aurora', 'nebula', 'plasma', 'waves']);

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
function liveEngineOf(id) {
  if (Object.prototype.hasOwnProperty.call(LIVE_SCENES, id)) return 'css';
  if (GPU_SCENE_IDS.includes(id)) return 'gpu';
  return null;
}

/** Every live scene id, CSS first then GPU, in display order. */
function allLiveSceneIds() {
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
function backingSceneOf(id) {
  return liveEngineOf(id) === 'gpu' ? (GPU_FALLBACK_SCENE[id] ?? DEFAULT_BACKDROP.live) : id;
}

/**
 * One-click glass "looks". They exist so a user never has to hunt through
 * eleven sliders to get a usable frame rate — the reported problem. `lite` is
 * the recommended default on low-end machines: shallow blur, no refraction,
 * no per-pointer repaint, and a capped backdrop-filter chain.
 */
const GLASS_PRESETS = Object.freeze({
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
function isLiteGlass(backdrop) {
  return backdrop.glassPreset === 'lite';
}

/** Which named preset (if any) the current numbers correspond to. */
function matchGlassPreset(backdrop) {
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
function checkBackgroundUrl(raw, kind) {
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
function normalizeBackdrop(raw) {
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
function hasWallpaper(backdrop) {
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
function buildBackdropCss(backdrop, captionFill) {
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
function buildLiveSceneCss(backdrop) {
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
function buildWindowDragCss() {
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
function buildGlassCss(backdrop, preview = false) {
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
function pointerGlassVars(event, rect, options = {}) {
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
function restingGlassVars() {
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
function buildBackgroundTokens(backdrop, themeTokens = {}) {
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
function describeMedia(backdrop) {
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
function shouldPauseVideo(backdrop, query, hidden) {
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

    // ---------------------------------------------------------------------
    // GPU shader wallpapers (generated from src/shader.js).
    // ---------------------------------------------------------------------
    /**
 * GPU shader wallpapers.
 *
 * The CSS scenes in `backdrop.js` are free and never fail, but they are limited
 * to what gradient layers can express. This module adds real fragment-shader
 * scenes for the effects CSS cannot do: domain-warped fluid, volumetric haze,
 * plasma.
 *
 * ## Why this is hand-written instead of a dependency
 *
 * The obvious candidates were considered and rejected for this plugin's shape:
 *
 *   - **`vanta.js`** (MIT, ~6.6k★) pulls in three.js for effects that are one
 *     fragment shader each, and drives its own rAF loop with no pause hook.
 *   - **`@paper-design/shaders`** (Apache-2.0 / MIT dual, ~3.9k★) is the best of
 *     the bunch, but its own README says breaking changes ship on `0.0.x` patch
 *     versions and asks you to pin — a bad fit for a plugin installed by
 *     `git pull` into a profile.
 *   - **`shader-web-background`** (MIT-ish, ~230★) is architecturally the closest
 *     match — canvas background + shader + fallback class — but it is a
 *     Closure-compiled distribution with no npm package and no ES module.
 *
 * More importantly, all three drive their own animation loop. This plugin has to
 * stop rendering when the window is hidden, when the OS asks for reduced motion,
 * and when the user turns the wallpaper off, and it has to release the GL
 * context on teardown. Owning ~150 lines of harness is smaller than adapting
 * someone else's lifecycle, and it keeps the "no build step, no dependencies"
 * property that makes this plugin installable by copying a folder.
 *
 * ## Chromium's context budget
 *
 * Chromium caps a renderer at ~16 live WebGL contexts and silently evicts the
 * oldest. Checked against the shipped `app.asar`: the only two bundles that call
 * `getContext('webgl')` are inside `dsh-experimental-inspector` (the DevTools
 * layer viewer and a Console Insights GPU probe), neither of which is on the
 * normal UI path, and `@xterm/addon-webgl` is not shipped at all. One context
 * for the wallpaper therefore has the whole budget to itself — but it is still
 * released eagerly, because "the app now draws a terminal blank" is not a bug
 * worth risking.
 *
 * @module dsh-custom-theme/shader
 */

/**
 * Shared vertex shader: one oversized triangle covering the viewport.
 *
 * A single triangle rather than a quad: no diagonal seam, one fewer vertex, and
 * the interpolation is identical across the whole surface.
 */
const VERTEX_SOURCE = `
attribute vec2 aPos;
void main() {
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`.trim();

/** Header shared by every fragment shader: precision, uniforms, cheap noise. */
const FRAGMENT_HEADER = `
precision mediump float;

uniform vec2 uResolution;
uniform float uTime;
uniform float uSpeed;
uniform float uIntensity;
uniform vec3 uTint;
uniform float uTintMix;

// Ashima / Stefan Gustavson 2-D simplex noise (MIT).
vec3 permute(vec3 x) { return mod(((x * 34.0) + 1.0) * x, 289.0); }
float snoise(vec2 v) {
  const vec4 C = vec4(0.211324865405187, 0.366025403784439,
                     -0.577350269189626, 0.024390243902439);
  vec2 i  = floor(v + dot(v, C.yy));
  vec2 x0 = v - i + dot(i, C.xx);
  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;
  i = mod(i, 289.0);
  vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0))
                 + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
  m = m * m; m = m * m;
  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 ox = floor(x + 0.5);
  vec3 a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
  vec3 g;
  g.x = a0.x * x0.x + h.x * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}

// Fractal Brownian motion: four octaves is the point where the eye stops
// seeing added detail on a blurred, scrim-covered background.
float fbm(vec2 p) {
  float value = 0.0;
  float amplitude = 0.5;
  for (int i = 0; i < 4; i++) {
    value += amplitude * snoise(p);
    p *= 2.02;
    amplitude *= 0.5;
  }
  return value;
}

// Aspect-correct so circles stay circular in a wide window.
vec2 uvCentered() {
  vec2 uv = gl_FragCoord.xy / uResolution.xy;
  uv.x *= uResolution.x / uResolution.y;
  return uv;
}

// 0..1 progress, slowed or sped up by the speed slider.
float phase() { return uTime * uSpeed; }

float saturate(float v) { return clamp(v, 0.0, 1.0); }

// Optional theme-synced color grading: preserves luminance structure while
// steering the scene's chroma toward the active theme's primary hue.
vec3 applyThemeTint(vec3 col) {
  float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
  vec3 tinted = mix(col * 0.45, uTint * (0.35 + lum * 1.15), 0.78);
  return mix(col, clamp(tinted, 0.0, 1.0), saturate(uTintMix));
}
`.trim();

/** One fragment shader per scene, each ending in `gl_FragColor`. */
const FRAGMENT_BODIES = {
  /**
   * Aurora — a vertical curtain sheared by two layers of domain warping.
   *
   * The trick is that the noise field is sampled at a position that is itself
   * displaced by another noise field; that second-order warp is what turns
   * smooth blobs into the streaked, folded look of real aurora.
   */
  aurora: `
void main() {
  vec2 uv = uvCentered();
  float t = phase() * 0.12;

  // First warp.
  vec2 q = vec2(fbm(uv * 1.5 + vec2(0.0, t)),
                fbm(uv * 1.5 + vec2(5.2, 1.3) - vec2(t, 0.0)));
  // Second warp, driven by the first.
  vec2 r = vec2(fbm(uv * 1.9 + 3.5 * q + vec2(1.7, 9.2) + 0.15 * t),
                fbm(uv * 1.9 + 3.5 * q + vec2(8.3, 2.8) - 0.12 * t));
  float f = fbm(uv * 1.4 + 2.6 * r);

  // Curtain: the field is flattened vertically so it reads as hanging light.
  float curtain = saturate(f * 0.5 + 0.5);
  curtain *= saturate(1.0 - abs(uv.y - 0.55) * 1.35);

  vec3 deep   = vec3(0.03, 0.05, 0.11);
  vec3 teal   = vec3(0.13, 0.62, 0.55);
  vec3 violet = vec3(0.42, 0.28, 0.78);
  vec3 glow   = vec3(0.62, 0.90, 0.78);

  vec3 col = mix(deep, teal, saturate(curtain * 1.6));
  col = mix(col, violet, saturate(length(r) * 0.55));
  col = mix(col, glow, saturate(pow(curtain, 3.0) * 1.1));
  col *= mix(0.55, 1.0, uIntensity);

  gl_FragColor = vec4(applyThemeTint(col), 1.0);
}
`.trim(),

  /**
   * Nebula — fbm cloud with a colour ramp and a sparse star field.
   *
   * Stars come from a hash on the cell index rather than a texture: no asset, and
   * they stay sharp at any resolution.
   */
  nebula: `
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

void main() {
  vec2 uv = uvCentered();
  float t = phase() * 0.05;

  vec2 warp = vec2(fbm(uv * 0.9 + t), fbm(uv * 0.9 - t + 4.1));
  float cloud = fbm(uv * 1.2 + 2.0 * warp);
  cloud = saturate(cloud * 0.7 + 0.5);

  vec3 col = vec3(0.02, 0.02, 0.06);
  col = mix(col, vec3(0.16, 0.10, 0.36), saturate(cloud * 1.5));
  col = mix(col, vec3(0.42, 0.20, 0.55), saturate(pow(cloud, 2.4)));
  col = mix(col, vec3(0.85, 0.55, 0.75), saturate(pow(cloud, 6.0) * 0.8));

  // Stars: one candidate per 40px cell, kept when the hash clears a threshold.
  vec2 cell = floor(gl_FragCoord.xy / 40.0);
  float star = step(0.995, hash21(cell));
  float twinkle = 0.6 + 0.4 * sin(uTime * 1.5 + hash21(cell + 7.0) * 6.2831);
  col += star * twinkle * vec3(0.9, 0.95, 1.0) * 0.9;

  col *= mix(0.6, 1.0, uIntensity);
  gl_FragColor = vec4(applyThemeTint(col), 1.0);
}
`.trim(),

  /**
   * Plasma — the classic layered-sine field, phase-shifted by a slow radial term.
   *
   * Kept because it is cheap, unmistakably "wallpaper", and reads well behind a
   * scrim at any size.
   */
  plasma: `
void main() {
  vec2 uv = uvCentered() * 3.0;
  float t = phase() * 0.3;

  float v = sin(uv.x + t);
  v += sin((uv.y + t) * 0.5);
  v += sin((uv.x + uv.y + t) * 0.5);
  float cx = uv.x + 0.5 * sin(t * 0.33);
  float cy = uv.y + 0.5 * cos(t * 0.41);
  v += sin(sqrt(cx * cx + cy * cy + 1.0) + t);
  v *= 0.25;

  float f = saturate(v * 0.5 + 0.5);
  vec3 col = mix(vec3(0.05, 0.06, 0.14), vec3(0.55, 0.22, 0.62), f);
  col = mix(col, vec3(0.20, 0.62, 0.72), saturate(pow(f, 2.0)));
  col *= mix(0.55, 1.0, uIntensity);

  gl_FragColor = vec4(applyThemeTint(col), 1.0);
}
`.trim(),

  /**
   * Waves — layered sine bands with per-band phase drift, giving slow horizontal
   * swells. The calmest of the four, closest to a still wallpaper.
   */
  waves: `
void main() {
  vec2 uv = uvCentered();
  float t = phase() * 0.18;

  float sum = 0.0;
  float amp = 0.5;
  float freq = 2.0;
  for (int i = 0; i < 5; i++) {
    sum += amp * sin(uv.x * freq + t * (1.0 + float(i) * 0.35) + uv.y * 1.2);
    amp *= 0.55;
    freq *= 1.9;
  }
  float band = saturate(sum * 0.5 + 0.5);
  band *= saturate(1.0 - uv.y * 0.85);

  vec3 low  = vec3(0.04, 0.10, 0.18);
  vec3 mid  = vec3(0.10, 0.42, 0.62);
  vec3 high = vec3(0.55, 0.85, 0.92);

  vec3 col = mix(low, mid, band);
  col = mix(col, high, saturate(pow(band, 4.0)));
  col *= mix(0.6, 1.0, uIntensity);

  gl_FragColor = vec4(applyThemeTint(col), 1.0);
}
`.trim(),
};

/** Scene ids backed by a shader, in display order. */
const SHADER_SCENE_IDS = Object.freeze(Object.keys(FRAGMENT_BODIES));

/**
 * The complete GLSL pair for one shader scene.
 *
 * @param id - a {@link SHADER_SCENE_IDS} entry.
 * @returns `{ vertex, fragment }`; unknown ids fall back to `aurora`.
 */
function shaderSourceFor(id) {
  const body = FRAGMENT_BODIES[id] ?? FRAGMENT_BODIES.aurora;
  return {
    vertex: VERTEX_SOURCE,
    fragment: `${FRAGMENT_HEADER}\n\n${body}`,
  };
}

/**
 * Absolute ceiling for one wallpaper canvas, independent of display size/DPR.
 *
 * A DPR cap alone still grows the fragment count with the window: a 4K window
 * at the 1.5 ceiling asked for 18.7M pixels, and the heaviest scenes evaluate
 * 12 noise fields per pixel. Four million pixels is above 1080p @1.5
 * (4.67M is reduced only slightly), keeps 1440p and 4K in the same bounded
 * fill-rate class, and still looks smooth behind the scrim and blur.
 */
const MAX_SHADER_PIXELS = 4_000_000;

/**
 * Render size for the canvas, capped by DPR and then by total pixel area.
 *
 * The wallpaper sits behind a scrim and is usually blurred, so it does not need
 * full devicePixelRatio. 1.5 is the point where a soft gradient stops showing
 * resampling artefacts; 2.0 doubles the fragment count for no visible gain.
 * The second, absolute cap stops large/retina windows from multiplying that
 * allowance into tens of millions of shaded pixels per frame.
 *
 * @param cssWidth - layout width in CSS pixels.
 * @param cssHeight - layout height in CSS pixels.
 * @param dpr - `window.devicePixelRatio`.
 * @param maxDpr - ceiling, defaults to 1.5.
 * @returns `{ width, height }` in device pixels, at least 1×1.
 */
function renderSizeFor(cssWidth, cssHeight, dpr, maxDpr = 1.5) {
  const ratio = Math.min(
    Number.isFinite(dpr) && dpr > 0 ? dpr : 1,
    Number.isFinite(maxDpr) && maxDpr > 0 ? maxDpr : 1.5,
  );
  const px = (value) => Math.max(1, Math.round((Number.isFinite(value) ? value : 1) * ratio));
  const width = px(cssWidth);
  const height = px(cssHeight);
  const pixels = width * height;
  if (!Number.isFinite(pixels) || pixels <= MAX_SHADER_PIXELS) return { width, height };
  // Preserve the aspect ratio and round down, so the product can never exceed
  // the budget by a rounding pixel.
  const scale = Math.sqrt(MAX_SHADER_PIXELS / pixels);
  return {
    width: Math.max(1, Math.floor(width * scale)),
    height: Math.max(1, Math.floor(height * scale)),
  };
}

/**
 * Whether the next frame should be drawn.
 *
 * Three independent reasons to skip: the user disabled the wallpaper, the page
 * is hidden (Chromium throttles rAF but a hidden Electron window can still get
 * frames), or the OS asked for reduced motion. Returns a reason so callers can
 * tell "paused" from "off" in diagnostics.
 *
 * @param state - `{ enabled, hidden, reducedMotion, contextLost }`.
 * @returns `{ render: boolean, reason: string }`.
 */
function frameDecision(state) {
  if (state?.enabled !== true) return { render: false, reason: 'disabled' };
  if (state?.contextLost === true) return { render: false, reason: 'context-lost' };
  if (state?.hidden === true) return { render: false, reason: 'hidden' };
  if (state?.reducedMotion === true) return { render: false, reason: 'reduced-motion' };
  return { render: true, reason: 'ok' };
}

/**
 * Frame budget: aim at a target refresh rate rather than display refresh.
 *
 * A wallpaper does not need 120 fps, and shading a full window at 120 fps would
 * compete with the compositor for the GPU while a reply streams. 30 fps is
 * indistinguishable for gradients this slow.
 *
 * @param lastTimestamp - previous frame time in ms.
 * @param now - current frame time in ms.
 * @param targetFps - cap, defaults to 30.
 * @returns true when this frame should be drawn.
 */
function shouldDrawFrame(lastTimestamp, now, targetFps = 30) {
  const budget = 1000 / (Number.isFinite(targetFps) && targetFps > 0 ? targetFps : 30);
  if (!Number.isFinite(lastTimestamp)) return true;
  if (!Number.isFinite(now)) return false;
  return now - lastTimestamp >= budget - 1.5;
}

/**
 * Compile one shader, reporting the GLSL log on failure.
 *
 * @returns the compiled shader, or null (already deleted).
 */
function compile(gl, type, source) {
  const shader = gl.createShader(type);
  if (shader === null) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS) === true) return shader;
  // Deliberately not thrown: a driver without mediump float support must fall
  // back to the CSS scenes, not break the settings page.
  gl.deleteShader(shader);
  return null;
}

/**
 * Build a renderer over an existing canvas.
 *
 * Never throws. A failure returns `ok: false` with a reason, so the caller can
 * silently fall back to the CSS scene of the same name.
 *
 * @param canvas - the `<canvas>` element to draw into.
 * @param sceneId - shader scene id.
 * @returns `{ ok, reason?, frame?, resize?, dispose?, isLost? }`.
 */
function createShaderRenderer(canvas, sceneId) {
  if (canvas === null || canvas === undefined || typeof canvas.getContext !== 'function') {
    return { ok: false, reason: 'no-canvas' };
  }
  // `preserveDrawingBuffer: false` + `alpha: false`: the wallpaper is opaque and
  // is never read back, so both save a full-buffer copy per frame.
  const attributes = {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: false,
    preserveDrawingBuffer: false,
    powerPreference: 'low-power',
    failIfMajorPerformanceCaveat: false,
  };
  let gl = null;
  try {
    gl = canvas.getContext('webgl', attributes)
      ?? canvas.getContext('experimental-webgl', attributes);
  } catch {
    gl = null;
  }
  if (gl === null || gl === undefined) return { ok: false, reason: 'no-webgl' };

  const { vertex, fragment } = shaderSourceFor(sceneId);
  const vs = compile(gl, gl.VERTEX_SHADER, vertex);
  const fs = compile(gl, gl.FRAGMENT_SHADER, fragment);
  if (vs === null || fs === null) {
    if (vs !== null) gl.deleteShader(vs);
    if (fs !== null) gl.deleteShader(fs);
    return { ok: false, reason: 'shader-compile' };
  }

  const program = gl.createProgram();
  if (program === null) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return { ok: false, reason: 'no-program' };
  }
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (gl.getProgramParameter(program, gl.LINK_STATUS) !== true) {
    gl.deleteProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return { ok: false, reason: 'link-failed' };
  }
  gl.useProgram(program);

  // One triangle: (-1,-1) (3,-1) (-1,3) covers the clip space with room to spare.
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const aPos = gl.getAttribLocation(program, 'aPos');
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

  const uResolution = gl.getUniformLocation(program, 'uResolution');
  const uTime = gl.getUniformLocation(program, 'uTime');
  const uSpeed = gl.getUniformLocation(program, 'uSpeed');
  const uIntensity = gl.getUniformLocation(program, 'uIntensity');
  const uTint = gl.getUniformLocation(program, 'uTint');
  const uTintMix = gl.getUniformLocation(program, 'uTintMix');

  let lost = gl.isContextLost() === true;
  let released = false;

  return {
    ok: true,
    get isLost() { return lost; },
    /** Sync the drawing buffer to layout size. */
    resize(width, height) {
      if (lost || canvas.width === width && canvas.height === height) return;
      canvas.width = width;
      canvas.height = height;
      gl.viewport(0, 0, width, height);
    },
    /** Draw one frame. `time` is seconds; `speed`/`intensity` are 0..1-ish; optional `tint` is `[r,g,b]` in 0..1. */
    frame(time, speed = 1, intensity = 1, tint = null) {
      if (lost) return;
      gl.useProgram(program);
      if (uResolution !== null) gl.uniform2f(uResolution, canvas.width, canvas.height);
      if (uTime !== null) gl.uniform1f(uTime, time);
      if (uSpeed !== null) gl.uniform1f(uSpeed, speed);
      if (uIntensity !== null) gl.uniform1f(uIntensity, intensity);
      if (uTint !== null && uTintMix !== null && typeof gl.uniform3f === 'function') {
        if (Array.isArray(tint) && tint.length >= 3) {
          gl.uniform3f(uTint, tint[0], tint[1], tint[2]);
          gl.uniform1f(uTintMix, 0.68);
        } else {
          gl.uniform3f(uTint, 0.0, 0.0, 0.0);
          gl.uniform1f(uTintMix, 0.0);
        }
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    /**
     * Mark the context lost (called from `webglcontextlost`).
     *
     * Once lost, drawing is a no-op until the browser restores it — which it may
     * never do, hence the caller's CSS fallback.
     */
    markLost() { lost = true; },
    markRestored() { lost = gl.isContextLost() === true; },
    /**
     * Release everything.
     *
     * The explicit `loseContext` extension call is what actually returns the
     * context to Chromium's budget; dropping the canvas alone can leave it alive
     * until GC, and there are only ~16 to go round.
     *
     * Cleanup runs even after `markLost()`: a context can be reported lost while
     * the objects we created are still ours to delete, and skipping them would
     * leak the program and shaders. The one thing that must not happen twice is
     * `loseContext`, hence `released`.
     */
    dispose() {
      if (released) return;
      released = true;
      try {
        gl.deleteBuffer(buffer);
        gl.deleteProgram(program);
        gl.deleteShader(vs);
        gl.deleteShader(fs);
        // `WEBGL_lose_context` throws or returns null on an already-lost context
        // in some drivers, which is why it is last and guarded.
        const ext = gl.getExtension('WEBGL_lose_context');
        if (ext !== null && ext !== undefined) ext.loseContext();
      } catch { /* the context may already be gone */ }
      lost = true;
    },
  };
}

    // ---------------------------------------------------------------------
    // Custom startup / splash animation (generated from src/splash.js).
    // ---------------------------------------------------------------------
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

const SPLASH_OVERLAY_ID = 'dsh-custom-theme-splash';
const SPLASH_PRESET_IDS = Object.freeze([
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
const SPLASH_EXIT_IDS = Object.freeze([
  'zoom-blur',
  'fade',
  'curtain-up',
  'iris',
]);

const DEFAULT_SPLASH = Object.freeze({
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
function checkSplashUrl(raw, kind) {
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
function normalizeSplash(raw) {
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
const SPLASH_CSS = `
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

    // Optical Liquid-Glass & Nebula Reasoning Effort Slider.
// Track concept & starfield heritage adapted from Bai-2008/dsh-better-panel (MIT);
// optical liquid-glass lens droplet, Fresnel prism rim, dynamic under-glow, and
// iOS-style refractive drag morph crafted for dsh-custom-theme.
// See LICENSE for upstream copyright notices.
const EFFORT_TRACK_INSET = 11;
const EFFORT_RAIL_INSET = EFFORT_TRACK_INSET + 4;
const EFFORT_THUMB_RADIUS = 14;
const REASONING_CSS = `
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

function reasoningView(state, t) {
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

function reasoningAppearance({ choices, selected, pendingIndex }, preview, locked) {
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
function effortGrip(rect, clientX, selected, max) {
  const left = rect.left + EFFORT_RAIL_INSET;
  const width = Math.max(1, rect.width - 2 * EFFORT_RAIL_INSET);
  const offset = clientX - (left + width * selected / max);
  const grabbed = selected >= 0 && Math.abs(offset) <= Math.min(EFFORT_THUMB_RADIUS, width * 0.49 / max);
  const origin = left + (grabbed ? offset : 0);
  return x => Math.min(1, Math.max(0, (x - origin) / width));
}

/** Signed velocity in CSS pixels per millisecond, compressed at flick speeds.
 *  Keep the coordinates unfiltered so motion styling never steers the value. */
function effortGlide(dx, elapsed) {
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
function createLatestFrameBatcher(schedule, cancel) {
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
function hideDuplicateNativeEffort(root) {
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
    const CONVERSATION_MANAGEMENT_CSS = `
.cctConversationRow {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  padding: 9px 0; border-top: 1px solid var(--dsw-alias-border-l2);
}
.cctConversationRowText { min-width: 0; overflow-wrap: anywhere; }
.cctConversationRow { flex-wrap: wrap; gap: 8px; }
.cctConversationRowText { flex: 1 1 144px; }
.cctTrashActions { display: flex; flex-wrap: wrap; gap: 6px; margin-inline-start: auto; }
.cctTrashActions .cctButton { padding: 5px 9px; }
.cctTrashHeading { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; justify-content: space-between; }
.cctRemovalOption { padding: 10px 12px; margin-top: 10px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 10px; }
.cctRemovalOption label { display: flex; align-items: start; gap: 8px; font-size: 13px; font-weight: 500; line-height: 19px; cursor: pointer; }
.cctRemovalOption input[type=checkbox] { flex: none; margin: 2px 0; width: 15px; height: 15px; accent-color: var(--dsw-alias-state-error-primary); }
.cctRemovalOption:has(input:checked) {
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 6%, transparent);
  border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 45%, transparent);
}
.cctRemovalOption:has(input:checked) label { color: var(--dsw-alias-state-error-primary); }
.cctRemovalOption .cctModalStatus { margin-top: 5px; overflow-wrap: anywhere; }
.cctRemovalPath { margin: 8px 0; font: 12px/18px ui-monospace, monospace; overflow-wrap: anywhere; user-select: text; }
.cctRemovalOption .cctInput {
  width: 100%; height: 36px; min-height: 0; margin-top: 8px; padding: 8px 10px; resize: none;
}
.cctModal:has(.cctRemovalOption) .cctBatchList { max-height: min(22vh, 178px); }
.cctModalFooter .cctPermanent { border-color: currentColor; font-weight: 550; }
.cctConversationRow button { flex: none; }
.cctConversationMenuAction {
  display: block; width: 100%; padding: 7px 9px; border: 0; border-radius: 6px;
  background: none; color: var(--dsw-alias-state-error-primary, #c53647);
  font: inherit; text-align: start; cursor: pointer;
}
.cctConversationMenuAction:hover, .cctConversationMenuAction:focus-visible {
  background: var(--dsw-alias-interactive-bg-hover);
}
.cctConversationError { margin: 8px 0 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-state-error-primary, #c53647); }
.cctModalStatus { margin: 8px 0 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
/* Owned confirmation surface: DSH rc.4 documents ui-primitives as replaceable
   internals that plugins must not import. These tokens keep the dialog native
   in both schemes without depending on the primitive package's private API. */
.cctModalBackdrop {
  position: fixed; inset: 0; z-index: 2147482000;
  display: flex; align-items: center; justify-content: center;
  box-sizing: border-box; padding: 24px;
  background: rgba(0, 0, 0, 0.46);
  -webkit-app-region: no-drag;
}
.cctModal {
  box-sizing: border-box; width: min(420px, 100%); max-height: calc(100vh - 48px); overflow: auto;
  padding: 20px; border-radius: var(--dsw-radius-lg, 14px);
  border: 0.5px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-layer-1));
  color: var(--dsw-alias-label-primary);
  box-shadow: var(--dsw-elevation-prominent, 0 16px 48px rgba(0, 0, 0, 0.32));
  outline: none;
}
.cctModalTitle { margin: 0 0 8px; color: var(--dsw-alias-label-primary); font-size: 16px; line-height: 24px; font-weight: 600; }
.cctModalDescription { margin: 0; color: var(--dsw-alias-label-secondary); font-size: 13px; line-height: 20px; overflow-wrap: anywhere; }
.cctModalFooter { display: flex; justify-content: flex-end; flex-wrap: wrap; gap: 8px; margin-top: 18px; }
.cctModalFooter .cctButton { min-width: 72px; }
/* Expand only our own active action in the host's 36px workspace header.
   Other sidebar tools and native chat actions return when selection ends. */
[data-sidebar-workspace-header]:has(.cctBatchBar) {
  padding-inline: 4px !important; margin-inline: 0 !important; gap: 0;
}
[data-sidebar-workspace-header]:has(.cctBatchBar) > :not(:has(.cctBatchBar)),
[data-sidebar-workspace-header]:has(.cctBatchBar) [data-slot-item]:not(:has(.cctBatchBar)) {
  display: none !important;
}
[data-sidebar-workspace-header] > :has(.cctBatchBar),
[data-sidebar-workspace-header] :is([data-slot], [data-slot-item]):has(.cctBatchBar) {
  flex: 1; width: 100%; max-width: none !important; min-width: 0; visibility: visible;
  opacity: 1; pointer-events: auto; transform: none; transition: none;
}
.cctBatchStart, .cctBatchBar, .cctBatchPick { -webkit-app-region: no-drag; }
.cctBatchBar {
  container-type: inline-size; box-sizing: border-box; width: 100%; display: flex;
  align-items: center; gap: 4px; padding: 2px 3px; border-radius: 10px;
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 7%, transparent);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--dsw-alias-state-business-primary) 15%, transparent);
  color: var(--dsw-alias-label-primary); font-size: 12px; white-space: nowrap;
}
[data-sidebar-workspace-header] .cctBatchBar button, button.cctBatchPick {
  display: inline-flex; flex: none; justify-content: center; align-items: center;
  gap: 5px; width: auto; min-width: 28px; height: 28px; padding: 0 6px;
  border: none; border-radius: 7px; color: inherit; font: inherit; background: none; cursor: pointer;
}
[data-sidebar-workspace-header] .cctBatchBar .cctBatchExit { padding: 0; color: var(--dsw-alias-label-secondary); }
[data-sidebar-workspace-header] .cctBatchBar .cctBatchDelete {
  color: var(--dsw-alias-state-error-primary); font-weight: 500;
  background: color-mix(in srgb, currentColor 10%, transparent);
}
[data-sidebar-workspace-header] .cctBatchBar .cctBatchDelete:hover:not(:disabled) {
  background: color-mix(in srgb, currentColor 18%, transparent);
}
[data-sidebar-workspace-header] .cctBatchBar button:disabled { opacity: .45; cursor: default; }
.cctBatchCount {
  flex: 1; min-width: 0; text-align: center; font-variant-numeric: tabular-nums;
  overflow: hidden; text-overflow: ellipsis; font-weight: 500;
}
@container (max-width: 232px) {
  .cctBatchBar .cctBatchCaption { display: none; }
}
.cctBatchBox {
  box-sizing: border-box; display: inline-grid; place-items: center; width: 16px; height: 16px;
  border: 1.25px solid var(--dsw-alias-label-tertiary); border-radius: 5px;
}
.cctBatchBox svg { width: 14px; height: 14px; stroke-width: 2.5; }
[aria-checked="true"] > .cctBatchBox, [aria-checked="mixed"] > .cctBatchBox {
  border-color: transparent; color: var(--dsw-alias-label-primary-foreground);
  background: var(--dsw-alias-button-primary-fill);
}
/* A row's action strip normally appears only on hover. Keep the checkbox
   visible on mouse, touch and keyboard, without hiding the leading activity. */
[data-row-key^="session:"] > :has(.cctBatchPick) { display: inline-flex !important; gap: 0; }
[data-row-key^="session:"] > :has(.cctBatchPick) > :not(:has(.cctBatchPick)),
[data-row-key^="session:"] > :has(.cctBatchPick) [data-slot-item]:not(:has(.cctBatchPick)),
[data-row-key^="session:"]:has(.cctBatchPick) > :nth-last-child(2) { display: none !important; }
[data-row-key^="session:"] :is([data-slot], [data-slot-item]):has(.cctBatchPick),
[data-row-key^="session:"] button.cctBatchPick { display: inline-flex !important; }
[data-row-key^="session:"]:has(.cctBatchPick[aria-checked="true"]) {
  background-color: color-mix(in srgb, var(--dsw-alias-state-business-primary) 13%, transparent);
}
.cctBatchPick:focus-visible, .cctBatchBar button:focus-visible {
  outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: -2px;
}
.cctBatchList {
  margin: 12px 0 0; padding: 0; list-style: none; overflow: auto; max-height: min(32vh, 260px);
  border: 1px solid var(--dsw-alias-border-l2); border-radius: 10px; font-size: 13px; line-height: 19px;
}
.cctBatchList li { padding: 8px 12px; overflow-wrap: anywhere; }
.cctBatchList li + li { border-top: 1px solid var(--dsw-alias-border-l2); }
.cctBatchDetail { font-size: 12px; color: var(--dsw-alias-label-secondary); }
.cctBatchList .cctConversationError { margin: 2px 0 0; }
.cctBatchProgress { width: 100%; height: 6px; accent-color: var(--dsw-alias-state-business-primary); }
.cctConversationMenuAction.cctBatchMenu { color: var(--dsw-alias-label-primary); }
@media (forced-colors: active) {
  .cctBatchBox { border-color: ButtonText !important; color: ButtonText !important; }
  .cctBatchPick:focus-visible, .cctBatchBar button:focus-visible { outline-color: Highlight; }
}
`;

// The order is the host's current row order, never a workspace's full history.
// Project rows, placeholders and collapsed groups have no mounted picker.
function selectChats(previous, rows, target, range = false) {
  const ids = rows.map(row => row.id);
  const selected = new Set(ids.filter(id => previous.selected.has(id)));
  let anchor = ids.includes(previous.anchor) ? previous.anchor : null;
  if (target === 'all') {
    return { selected: selected.size === ids.length ? new Set() : new Set(ids), anchor: null, count: ids.length };
  }
  const end = ids.indexOf(target);
  if (end !== -1) {
    const start = range && anchor !== null ? ids.indexOf(anchor) : end;
    const remove = selected.has(target);
    for (let i = Math.min(start, end); i <= Math.max(start, end); i++) {
      if (remove) selected.delete(ids[i]);
      else selected.add(ids[i]);
    }
    if (!range || anchor === null) anchor = target;
  }
  return { selected, anchor, count: ids.length };
}

// Add context to the review, without storing it in trash or sending paths.
function reviewChats(rows, projects) {
  const byId = new Map();
  const titles = new Set();
  const repeated = new Set();
  for (const project of projects) {
    for (const id of project.sessionIds ?? []) byId.set(id, project);
  }
  for (const { title } of rows) {
    if (titles.has(title)) repeated.add(title);
    titles.add(title);
  }
  const multiple = new Set(rows.map(row => byId.get(row.id))).size > 1;
  return rows.map(row => {
    const duplicate = repeated.has(row.title);
    const project = multiple || duplicate ? byId.get(row.id)?.title : '';
    const detail = [project, duplicate && `…${row.id.slice(-6)}`].filter(Boolean).join(' · ');
    return { ...row, detail };
  });
}

// Reuse the same protected, size-bounded request as single-chat deletion.
// One outstanding request at a time lets the host finish its archive/rollback
// and keeps later rows independent of an active chat or a failed file move.
async function trashChats(rows, send, onProgress, { permanent = false, fromTrash = false, token } = {}) {
  const report = { moved: 0, queued: 0, purged: 0, failures: [] };
  const unique = new Map(rows.map(row => [row.id, row]));
  let completed = 0;
  for (const row of unique.values()) {
    const { id, title } = row;
    try {
      const result = permanent
        ? await send('purge', { id, source: fromTrash ? 'trash' : 'live', queuedAt: row.queuedAt,
          confirm: 'permanently-delete', token })
        : await send('queue', { id, title: title.slice(0, 300), skipArchived: true, token });
      if (permanent) {
        if (result?.purged !== true) throw new Error('failed');
        report.purged++;
      } else if (result?.moved === true) report.moved++;
      else if (result?.moved === false) report.queued++;
      else throw new Error('failed');
    } catch (error) {
      report.failures.push({ ...row, error });
    }
    onProgress(++completed);
  }
  return report;
}


async function conversationTrashRequest(action, target = {}) {
  const response = await fetch('/api/custom-theme/conversation-trash', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-dsh-custom-theme': 'conversation-trash' },
    body: JSON.stringify({ action, ...target }),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || data?.value === undefined) {
    if (response.status === 400 && data?.error === 'invalid' && ['plan', 'begin', 'purge', 'finish'].includes(action)) {
      throw new Error('reload');
    }
    throw new Error(data?.error ?? (response.status === 404 ? 'unavailable' : 'failed'));
  }
  return data.value;
}

function registerConversationManagement(ctx, t) {
  ctx.inject(['workspaces', 'sessions', 'contextMenus', 'remoteAccess'], scope => {
    const listeners = new Set();
    let state = { request: null, revision: 0, batch: null };
    const subscribe = listener => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    };
    const snapshot = () => state;
    const update = patch => {
      state = { ...state, ...patch };
      listeners.forEach(listener => listener());
    };
    const show = request => {
      if (request && state.request) return;
      update({ request });
      if (!request && state.batch) rowsChanged();
    };
    const subscribeWorkspaces = listener => scope.workspaces.list.subscribe(listener);
    const getWorkspaces = () => scope.workspaces.list.getSnapshot();
    const errorLabel = error => {
      const reason = error?.message;
      const codes = ['active', 'archived', 'dependent', 'unsupported', 'changed', 'missing', 'conflict',
        'unavailable', 'reload', 'protected', 'shared', 'confirmation', 'partial', 'failed'];
      return t(codes.includes(reason) ? `conversation.error.${reason}` : 'conversation.error.failed');
    };

    const emptyBatch = () => ({ selected: new Set(), anchor: null, count: 0 });
    let browser = null;
    const pickers = new WeakMap();
    const batchRows = () => {
      const rows = new Map();
      const archived = new Set(getWorkspaces().archivedSessionIds);
      // Take IDs and titles only from our own slot props. The DOM supplies
      // display order, including pinned rows and the host's flat-list mode.
      for (const mark of browser?.querySelectorAll('[data-sidebar-list-area] .cctBatchPick') ?? []) {
        const item = pickers.get(mark);
        if (!item || archived.has(item.id) || mark.closest('[hidden], [inert], [aria-hidden="true"]')) continue;
        rows.set(item.id, item);
      }
      return [...rows.values()];
    };
    const select = (id, range) => {
      if (!state.batch || state.request) return;
      const next = selectChats(state.batch, batchRows(), id, range);
      if (id === undefined && next.count === state.batch.count
        && next.selected.size === state.batch.selected.size && next.anchor === state.batch.anchor) return;
      update({ batch: next });
    };
    let scheduled = false;
    const rowsChanged = () => {
      if (scheduled) return;
      scheduled = true;
      // All pickers for a workspace mount/unmount in the same React commit.
      queueMicrotask(() => {
        scheduled = false;
        if (browser) select();
        else if (state.batch && !state.request) update({ batch: null });
      });
    };
    const startBatch = id => {
      if (state.request) return;
      const batch = emptyBatch();
      if (id) {
        batch.selected.add(id);
        batch.anchor = id;
      }
      update({ batch });
    };
    const exitBatch = () => {
      if (!state.request) update({ batch: null });
    };
    const reviewBatch = () => {
      if (!state.batch || state.request) return;
      const rows = batchRows().filter(row => state.batch.selected.has(row.id));
      if (rows.length) show({ action: 'batch', rows: reviewChats(rows, getWorkspaces().items) });
      else select();
    };
    const icon = d => h('svg', {
      viewBox: '0 0 20 20', width: 17, height: 17, fill: 'none', stroke: 'currentColor',
      strokeWidth: 1.65, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
    }, h('path', { d }));
    const tick = checked => h('span', { className: 'cctBatchBox', 'aria-hidden': true },
      checked && icon(checked === 'mixed' ? 'M5 10h10' : 'M4.5 10l3.5 3.5 7.5-8'));

    function BatchBar() {
      const ref = React.useRef(null);
      const { batch } = React.useSyncExternalStore(subscribe, snapshot);
      React.useLayoutEffect(() => {
        const root = ref.current?.closest('[data-sidebar-workspace-header]')?.parentElement;
        if (!root) return;
        browser = root;
        rowsChanged();
        // The host normally opens, drags or renames a chat when its row is
        // activated. Intercept only mounted chat pickers while selecting.
        const handleRow = event => {
          const row = event.target.closest?.('[data-row-key^="session:"]');
          const mark = row?.querySelector('.cctBatchPick');
          const item = pickers.get(mark);
          if (!item || !row.closest('[data-sidebar-list-area]')) return;
          if (event.type === 'keydown' && !['Enter', ' '].includes(event.key)) return;
          event.preventDefault();
          event.stopPropagation();
          if ((event.type === 'click' && event.detail <= 1) || (event.type === 'keydown' && !event.repeat)) {
            mark.focus({ preventScroll: true });
            select(item.id, event.shiftKey);
          }
        };
        const escape = event => {
          if (event.key !== 'Escape' || state.request || event.isComposing || event.defaultPrevented) return;
          event.preventDefault();
          event.stopPropagation();
          exitBatch();
        };
        const events = ['click', 'keydown', 'dblclick', 'dragstart', 'contextmenu'];
        events.forEach(name => root.addEventListener(name, handleRow, true));
        document.addEventListener('keydown', escape, true);
        ref.current.querySelector('button')?.focus({ preventScroll: true });
        return () => {
          events.forEach(name => root.removeEventListener(name, handleRow, true));
          document.removeEventListener('keydown', escape, true);
          browser = null;
          rowsChanged();
        };
      }, []);
      if (!batch) return null;
      const size = batch.selected.size;
      const checked = size === 0 ? false : size === batch.count ? true : 'mixed';
      const allLabel = t(checked === true ? 'conversation.batch.clear' : 'conversation.batch.allHint');
      return h('div', { className: 'cctBatchBar', ref, role: 'group', 'aria-label': t('conversation.batch.start') },
        h('button', {
          type: 'button', role: 'checkbox', 'aria-checked': checked, 'aria-label': allLabel, title: allLabel,
          className: 'cctBatchAll', onClick: () => select('all'),
        }, tick(checked), h('span', { className: 'cctBatchCaption' }, t('conversation.batch.all'))),
        h('span', { className: 'cctBatchCount', role: 'status', 'aria-atomic': true },
          format(t('conversation.batch.count'), { count: size })),
        h('button', {
          type: 'button', className: 'cctBatchDelete', disabled: !size, onClick: reviewBatch,
          'aria-label': t('conversation.batch.delete'), title: t('conversation.batch.delete'),
        }, icon('M3 5h14M7 5V3h6v2M5 5l1 12h8l1-12M8.5 8.5v5m3-5v5'),
        h('span', { className: 'cctBatchCaption' }, t('conversation.batch.delete'))),
        h('button', {
          type: 'button', className: 'cctBatchExit', onClick: exitBatch,
          'aria-label': t('conversation.batch.exit'), title: t('conversation.batch.exit'), 'aria-keyshortcuts': 'Escape',
        }, icon('M5 5l10 10M15 5 5 15')));
    }

    const selecting = () => state.batch !== null;
    function BatchHeader() {
      const active = React.useSyncExternalStore(subscribe, selecting);
      const button = React.useRef(null);
      const wasActive = React.useRef(false);
      React.useLayoutEffect(() => {
        if (!active && wasActive.current) button.current?.focus({ preventScroll: true });
        wasActive.current = active;
      }, [active]);
      return active ? h(BatchBar) : h('button', {
        ref: button, type: 'button', className: 'cctBatchStart',
        title: t('conversation.batch.start'), 'aria-label': t('conversation.batch.start'),
        onClick: () => startBatch(),
      }, icon('M2.5 5l1.7 1.7L7.3 3.5M10 5.2h7.5M2.5 12l1.7 1.7 3.1-3.2M10 12.2h7.5M10 16.5h7.5'));
    }

    function BatchPick({ sessionId, displayTitle, checked }) {
      const ref = React.useRef(null);
      const title = displayTitle || t('conversation.untitled');
      const archived = React.useSyncExternalStore(subscribeWorkspaces,
        () => getWorkspaces().archivedSessionIds.includes(sessionId));
      React.useLayoutEffect(() => {
        const mark = ref.current;
        if (!mark) return;
        pickers.set(mark, { id: sessionId, title });
        rowsChanged();
        return () => { pickers.delete(mark); rowsChanged(); };
      }, [archived, sessionId, title]);
      if (archived) return null;
      return h('button', {
        ref, type: 'button', role: 'checkbox', className: 'cctBatchPick',
        'aria-label': title, 'aria-checked': checked,
        onClick: event => { event.stopPropagation(); select(sessionId, event.shiftKey); },
      }, tick(checked));
    }

    function BatchRow(props) {
      const checked = React.useSyncExternalStore(subscribe, () => state.batch?.selected.has(props.sessionId));
      return checked === undefined ? null : h(BatchPick, { ...props, checked });
    }

    function Confirm({ request }) {
      const inFlight = React.useRef(false);
      const dialog = React.useRef(null);
      const restoreFocus = React.useRef(null);
      const [busy, setBusy] = useState(false);
      const [error, setError] = useState(null);
      const [result, setResult] = useState(null);
      const [completed, setCompleted] = useState(0);
      const kind = request.action;
      const project = kind === 'project';
      const restoring = kind === 'restore';
      const fromTrash = kind === 'purge';
      const [plan, setPlan] = useState(null);
      const [permanent, setPermanent] = useState(fromTrash);
      const [removeFiles, setRemoveFiles] = useState(false);
      const [typedPath, setTypedPath] = useState('');
      const [ack, setAck] = useState(false);
      const rows = project ? (plan?.rows ?? []) : (request.rows ?? [request]);
      const failures = result?.failures ?? [];
      const preview = result ? failures : restoring || kind === 'queue' ? [] : rows;
      const count = rows.length;
      const irreversible = permanent || removeFiles;
      const locked = busy || (project && !plan) || (fromTrash && !ack)
        || (removeFiles && (!plan || typedPath !== plan.path));
      useEffect(() => {
        if (!project) return;
        let current = true;
        conversationTrashRequest('plan', { id: request.id }).then(value => {
          if (!current) return;
          const list = scope.sessions.list.getSnapshot().byId;
          const rows = value.ids.map(id => ({
            id, title: list[id]?.displayTitle || list[id]?.title || t('conversation.untitled'),
          }));
          setPlan({ ...value, rows: reviewChats(rows, getWorkspaces().items) });
        }).catch(cause => { if (current) setError(errorLabel(cause)); });
        return () => { current = false; };
      }, [request]);

      const close = () => { if (!inFlight.current) show(null); };
      useEffect(() => {
        restoreFocus.current = typeof document !== 'undefined' ? document.activeElement : null;
        const root = dialog.current;
        const initial = root?.querySelector?.('[data-modal-autofocus]');
        initial?.focus?.();
        const onKeyDown = (event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            if (!inFlight.current) show(null);
            return;
          }
          if (event.key !== 'Tab' || root === null || root === undefined) return;
          const focusable = Array.from(root.querySelectorAll?.(
            'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
          ) ?? []).filter(element => !element.hidden);
          if (focusable.length === 0) {
            event.preventDefault();
            root.focus?.();
            return;
          }
          const first = focusable[0];
          const last = focusable[focusable.length - 1];
          const active = document.activeElement;
          if (event.shiftKey && (active === first || !root.contains?.(active))) {
            event.preventDefault();
            last.focus?.();
          } else if (!event.shiftKey && (active === last || !root.contains?.(active))) {
            event.preventDefault();
            first.focus?.();
          }
        };
        document.addEventListener('keydown', onKeyDown, true);
        return () => {
          document.removeEventListener('keydown', onKeyDown, true);
          try { restoreFocus.current?.focus?.(); } catch { /* opener is gone */ }
        };
      }, []);
      useEffect(() => {
        if (result !== null && !busy) dialog.current?.querySelector?.('[data-modal-autofocus]')?.focus?.();
      }, [result, busy]);
      async function submit() {
        if (inFlight.current || locked || result) return;
        inFlight.current = true;
        setBusy(true);
        setError(null);
        setCompleted(0);
        try {
          if (restoring) {
            await conversationTrashRequest('restore', { id: request.id });
            setResult({});
          } else {
            if (project) {
              await conversationTrashRequest('begin', {
                token: plan.token, mode: permanent ? 'purge' : 'queue', confirmation: removeFiles ? typedPath : null,
              });
            }
            const report = await trashChats(rows, conversationTrashRequest, setCompleted, {
              permanent, fromTrash, token: plan?.token,
            });
            if (kind === 'batch') {
              const retry = new Set(report.failures.map(item => item.id));
              update({ batch: retry.size && browser ? { ...emptyBatch(), selected: retry } : null });
            }
            if (project && report.failures.length === 0) {
              try {
                report.project = await conversationTrashRequest('finish', { token: plan.token });
              } catch (cause) { setError(errorLabel(cause)); }
            }
            setResult(report);
          }
          update({ revision: snapshot().revision + 1 });
          // The host drops workspace memberships before the sidebar refreshes
          // its list of cold sessions. Expire stale rows in every grouping.
          try { await scope.sessions.refresh(); }
          catch { setError(t('conversation.error.refresh')); }
        } catch (cause) { setError(errorLabel(cause)); }
        finally { inFlight.current = false; setBusy(false); }
      }
      const choice = (key, checked, change, hint, disabled = false, extra = null) =>
        h('div', { className: 'cctRemovalOption' },
          h('label', null, h('input', {
            type: 'checkbox', checked, disabled: disabled || busy,
            onChange: event => change(event.target.checked),
          }), t('conversation.' + key)),
          h('p', { className: 'cctModalStatus' }, hint), extra);
      const title = result
        ? t(restoring ? 'conversation.restored' : project ? 'conversation.project.result' : 'conversation.result')
        : project ? t('conversation.action.project') : restoring ? t('conversation.action.restore')
          : format(t(permanent ? 'conversation.purge.title' : 'conversation.batch.title'), { count });
      const description = result
        ? restoring ? request.title : format(t(permanent ? 'conversation.purge.summary' : 'conversation.batch.summary'),
          { ...result, failed: failures.length })
        : project ? format(t('conversation.confirm.project'), { name: request.title })
          : restoring ? format(t('conversation.confirm.restore'), { name: request.title })
            : kind === 'queue' ? request.title : t(permanent ? 'conversation.purge.hint' : 'conversation.confirm.batch');
      const submitText = restoring ? 'restore' : removeFiles ? 'files' : project ? (permanent ? 'projectPurge' : 'project')
        : permanent ? 'purge' : 'queue';
      return h('div', {
        className: 'cctModalBackdrop',
        onMouseDown: event => { if (event.target === event.currentTarget) close(); },
      },
      h('div', {
        ref: dialog, className: 'cctModal', role: 'dialog', 'aria-modal': 'true',
        'aria-labelledby': 'cctConfirmTitle', 'aria-describedby': 'cctConfirmDescription', tabIndex: -1,
      },
      h('h2', { id: 'cctConfirmTitle', className: 'cctModalTitle' }, title),
      h('p', { id: 'cctConfirmDescription', className: 'cctModalDescription' }, description),
      project && !plan && !error && h('p', { className: 'cctModalStatus' }, t('conversation.working')),
      plan && !result && h('p', { className: 'cctModalStatus' },
        format(t('conversation.project.count'), { count, archived: plan.archived })),
      preview.length > 0 && h('ul', { className: 'cctBatchList', tabIndex: 0 },
        preview.map(row => h('li', { key: row.id }, row.title,
          row.detail && h('div', { className: 'cctBatchDetail' }, row.detail),
          row.error && h('div', { className: 'cctConversationError' }, errorLabel(row.error))))),
      !result && !restoring && !fromTrash && count > 0 &&
        choice('purge.option', permanent, setPermanent,
          t(permanent ? 'conversation.purge.hint' : 'conversation.recoverable')),
      !result && fromTrash && choice('purge.ack', ack, setAck, t('conversation.purge.noUndo')),
      !result && plan && choice('files.option', removeFiles, value => { setRemoveFiles(value); setTypedPath(''); },
        plan.blocked ? errorLabel(new Error(plan.blocked)) : t('conversation.files.hint'), Boolean(plan.blocked),
        h(React.Fragment, null,
          h('div', { className: 'cctRemovalPath', dir: 'ltr' }, plan.path),
          removeFiles && h('input', {
            type: 'text', className: 'cctInput', value: typedPath, autoComplete: 'off', spellCheck: false,
            'aria-label': t('conversation.files.type'), placeholder: t('conversation.files.type'),
            disabled: busy, onChange: event => setTypedPath(event.target.value),
          }))),
      busy && !result && h('p', { role: 'status', className: 'cctModalStatus' },
        count ? format(t('conversation.batch.progress'), { done: completed, count }) : t('conversation.working')),
      busy && !result && count > 1 && h('progress', { className: 'cctBatchProgress', value: completed, max: count,
        'aria-label': t('conversation.working') }),
      result?.queued > 0 && h('p', { className: 'cctModalStatus' }, t('conversation.queued')),
      kind === 'batch' && failures.length > 0 && h('p', { className: 'cctModalStatus' }, t('conversation.batch.retry')),
      result && project && h('p', { role: 'status', className: 'cctModalStatus' },
        t(!result.project ? 'conversation.project.kept' : result.project.files
          ? 'conversation.files.removed' : 'conversation.removedProject')),
      error !== null && h('p', { role: 'alert', className: 'cctConversationError' }, error),
      h('div', { className: 'cctModalFooter' },
        h('button', {
          type: 'button', className: 'cctButton', disabled: busy, onClick: close,
          'data-modal-autofocus': true,
        }, t(result === null ? 'conversation.cancel' : 'conversation.close')),
        result === null && h('button', {
          type: 'button', disabled: locked, onClick: submit,
          className: restoring ? 'cctButton' : 'cctButton cctButtonDanger' + (irreversible ? ' cctPermanent' : ''),
        }, t('conversation.action.' + submitText)))));
    }

    function Overlay() {
      const { request } = React.useSyncExternalStore(subscribe, snapshot);
      return request === null ? null : h(Confirm, { key: `${request.action}:${request.id ?? ''}`, request });
    }

    function ManagementSection() {
      const { revision } = React.useSyncExternalStore(subscribe, snapshot);
      const workspaces = React.useSyncExternalStore(subscribeWorkspaces, getWorkspaces);
      const [trash, setTrash] = useState({ rows: [], status: 'loading', error: null });
      useEffect(() => {
        let current = true;
        // Retry while any row is still waiting to move. A chat that is open when
        // you delete it cannot be moved until it closes, and nothing else would
        // wake this page up again — without the poll the user sees "waiting to
        // move" forever and concludes the delete did nothing.
        //
        // Bounded on purpose: a row that can never move (a permission error, a
        // session held open elsewhere) must not turn into an endless 4-second
        // request loop while this page is open. After the cap the row keeps its
        // "waiting" label and the user can reload to try again.
        const MAX_POLLS = 30;
        let timer = null;
        let polls = 0;
        let inFlight = false;
        const load = () => {
          // Never overlap two list requests: a slow host plus a 4 s timer would
          // otherwise queue up calls faster than they complete.
          if (inFlight) return;
          inFlight = true;
          conversationTrashRequest('list').then(rows => {
            if (!current) return;
            setTrash({ rows, status: 'ready', error: null });
            const waiting = rows.some(row => row.moved === false);
            if (waiting && polls < MAX_POLLS) {
              polls += 1;
              timer = setTimeout(load, 4000);
            }
          }).catch(cause => {
            if (current) setTrash({ rows: [], status: 'error', error: errorLabel(cause) });
          }).finally(() => { inFlight = false; });
        };
        load();
        return () => { current = false; if (timer !== null) clearTimeout(timer); };
      }, [revision]);

      const purge = entries => show({
        action: 'purge', rows: reviewChats(entries.map(item => ({
          ...item, title: item.title || t('conversation.untitled'),
        })), workspaces.items),
      });
      const row = (id, title, detail, action, entry) => h('div', { className: 'cctConversationRow', key: id },
        h('div', { className: 'cctConversationRowText' },
          h('div', { className: 'cctTitle' }, title),
          h('div', { className: 'cctHint' }, detail)),
        h('div', { className: 'cctTrashActions' }, h('button', {
          type: 'button', className: action === 'project' ? 'cctButton cctButtonDanger' : 'cctButton',
          onClick: () => show({ id, title, action }),
          'aria-label': `${t(`conversation.action.${action}`)} · ${title}`,
        }, t(`conversation.action.${action}`)),
        entry && h('button', {
          type: 'button', className: 'cctButton cctButtonDanger', onClick: () => purge([entry]),
          'aria-label': t('conversation.action.purge') + ' · ' + title,
        }, t('conversation.action.purge'))));

      return h('div', { className: 'cctRoot' },
        h('section', { className: 'cctCard' },
          h('div', { className: 'cctTrashHeading' },
            h('h3', { className: 'cctTitle' }, t('conversation.trash')),
            trash.rows.length > 0 && h('button', {
              type: 'button', className: 'cctButton cctButtonDanger', onClick: () => purge(trash.rows),
            }, t('conversation.purge.all'))),
          h('div', { className: 'cctHint' }, t('conversation.trashHint')),
          trash.status === 'loading' && h('div', { role: 'status' }, t('conversation.working')),
          trash.error !== null && h('div', { role: 'alert', className: 'cctConversationError' }, trash.error),
          trash.status === 'ready' && trash.rows.length === 0 && h('div', { className: 'cctHint' }, t('conversation.empty')),
          trash.rows.map(entry => row(entry.id, entry.title || t('conversation.untitled'),
            t(entry.moved ? 'conversation.trashed' : 'conversation.waiting'), 'restore', entry))),
        h('section', { className: 'cctCard' },
          h('h3', { className: 'cctTitle' }, t('conversation.projects')),
          h('div', { className: 'cctHint' }, t('conversation.projectsHint')),
          workspaces.items.map(project => row(project.workspaceId, project.title || project.path, project.path, 'project'))));
    }

    // Keep DSH's original workspace action available for people who
    // deliberately want to keep the chats in Ungrouped.
    scope.effect(() => scope.contextMenus.register({
      id: 'custom-theme.workspace-cleanup', target: 'workspace', order: 290,
      resolve: ({ workspaceId, displayTitle }) =>
        scope.remoteAccess.source('workspace', workspaceId, 'workspace/delete').getSnapshot()
          ? [{
            id: 'cleanup', label: t('conversation.project.menu'), icon: { key: 'workspace.delete' },
            danger: true, separatorBefore: true,
            run: () => show({ id: workspaceId, title: displayTitle, action: 'project' }),
          }] : [],
    }), 'custom-theme: workspace cleanup');
    const register = (name, id, Component, options = {}) => {
      scope.slots.inject(name, function* () { yield scope.slots.register({ name, id, ...options }, Component); });
    };
    register('settings.section', 'custom-theme-conversations', ManagementSection, {
      order: 33, label: () => t('conversation.nav'),
    });
    register('shell.overlay', 'custom-theme-conversation-confirm', Overlay);
    register('sidebar.workspaces.header.action', 'custom-theme-batch-header', BatchHeader);
    register('sidebar.workspaces.session.row.action', 'custom-theme-batch-row', BatchRow, { order: 10 });
    register('sidebar.workspaces.session.menu.item', 'custom-theme-select-conversations',
      function SelectChatsItem({ sessionId, useMenuOpenState }) {
        const [, setOpen] = useMenuOpenState();
        const archived = React.useSyncExternalStore(subscribeWorkspaces,
          () => getWorkspaces().archivedSessionIds.includes(sessionId));
        return archived ? null : h('button', {
          type: 'button', role: 'menuitem', className: 'cctConversationMenuAction cctBatchMenu',
          onClick: () => { setOpen(false); startBatch(sessionId); },
        }, t('conversation.batch.start'));
      }, { order: 405 });
    register('sidebar.workspaces.session.menu.item', 'custom-theme-trash-conversation',
      function TrashMenuItem({ sessionId, displayTitle, useMenuOpenState }) {
        const [, setOpen] = useMenuOpenState();
        return h('button', {
          type: 'button', role: 'menuitem', className: 'cctConversationMenuAction',
          onClick: () => {
            setOpen(false);
            show({ action: 'queue', id: sessionId, title: displayTitle || t('conversation.untitled') });
          },
        }, t('conversation.menu'));
      }, { order: 410 });
  });
}

    // ---------------------------------------------------------------------
    // Built-in presets (copied from tweakcn, oklch export shape).
    // ---------------------------------------------------------------------
    const PRESETS = [
  {
    "id": "claude",
    "label": "Claude",
    "css": "/* Claude — copied from https://tweakcn.com (Tailwind v4 / oklch export shape). */\n/* Only CSS custom-property declarations matter; selectors are shown for realism. */\n\n@import \"tailwindcss\";\n\n@custom-variant dark (&:is(.dark *));\n\n:root {\n  --background: #faf9f5;\n  --foreground: #3d3929;\n  --card: #faf9f5;\n  --card-foreground: #141413;\n  --popover: #ffffff;\n  --popover-foreground: #28261b;\n  --primary: #c96442;\n  --primary-foreground: #ffffff;\n  --secondary: #e9e6dc;\n  --secondary-foreground: #535146;\n  --muted: #ede9de;\n  --muted-foreground: #83827d;\n  --accent: #e9e6dc;\n  --accent-foreground: #28261b;\n  --destructive: #141413;\n  --destructive-foreground: #ffffff;\n  --border: #dad9d4;\n  --input: #b4b2a7;\n  --ring: #c96442;\n  --chart-1: #b05730;\n  --chart-2: #9c87f5;\n  --chart-3: #ded8c4;\n  --chart-4: #dbd3f0;\n  --chart-5: #b4552d;\n  --sidebar: #f5f4ee;\n  --sidebar-foreground: #3d3d3a;\n  --sidebar-primary: #c96442;\n  --sidebar-primary-foreground: #fbfbfb;\n  --sidebar-accent: #e9e6dc;\n  --sidebar-accent-foreground: #343434;\n  --sidebar-border: #ebebeb;\n  --sidebar-ring: #b5b5b5;\n  --radius: 0.5rem;\n}\n\n.dark {\n  --background: #262624;\n  --foreground: #c3c0b6;\n  --card: #262624;\n  --card-foreground: #faf9f5;\n  --popover: #30302e;\n  --popover-foreground: #e5e5e2;\n  --primary: #d97757;\n  --primary-foreground: #ffffff;\n  --secondary: #faf9f5;\n  --secondary-foreground: #30302e;\n  --muted: #1b1b19;\n  --muted-foreground: #b7b5a9;\n  --accent: #1a1915;\n  --accent-foreground: #f5f4ee;\n  --destructive: #ef4444;\n  --destructive-foreground: #ffffff;\n  --border: #3e3e38;\n  --input: #52514a;\n  --ring: #d97757;\n  --chart-1: #b05730;\n  --chart-2: #9c87f5;\n  --chart-3: #1a1915;\n  --chart-4: #2f2b48;\n  --chart-5: #b4552d;\n  --sidebar: #1f1e1d;\n  --sidebar-foreground: #c3c0b6;\n  --sidebar-primary: #343434;\n  --sidebar-primary-foreground: #fbfbfb;\n  --sidebar-accent: #0f0f0e;\n  --sidebar-accent-foreground: #c3c0b6;\n  --sidebar-border: #ebebeb;\n  --sidebar-ring: #b5b5b5;\n}\n\n@theme inline {\n  --color-background: var(--background);\n  --color-foreground: var(--foreground);\n  --color-card: var(--card);\n  --color-card-foreground: var(--card-foreground);\n  --color-popover: var(--popover);\n  --color-popover-foreground: var(--popover-foreground);\n  --color-primary: var(--primary);\n  --color-primary-foreground: var(--primary-foreground);\n  --color-secondary: var(--secondary);\n  --color-secondary-foreground: var(--secondary-foreground);\n  --color-muted: var(--muted);\n  --color-muted-foreground: var(--muted-foreground);\n  --color-accent: var(--accent);\n  --color-accent-foreground: var(--accent-foreground);\n  --color-destructive: var(--destructive);\n  --color-destructive-foreground: var(--destructive-foreground);\n  --color-border: var(--border);\n  --color-input: var(--input);\n  --color-ring: var(--ring);\n  --color-chart-1: var(--chart-1);\n  --color-chart-2: var(--chart-2);\n  --color-chart-3: var(--chart-3);\n  --color-chart-4: var(--chart-4);\n  --color-chart-5: var(--chart-5);\n  --color-sidebar: var(--sidebar);\n  --color-sidebar-foreground: var(--sidebar-foreground);\n  --color-sidebar-primary: var(--sidebar-primary);\n  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);\n  --color-sidebar-accent: var(--sidebar-accent);\n  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);\n  --color-sidebar-border: var(--sidebar-border);\n  --color-sidebar-ring: var(--sidebar-ring);\n  --radius-sm: calc(var(--radius) - 4px);\n  --radius-md: calc(var(--radius) - 2px);\n  --radius-lg: var(--radius);\n  --radius-xl: calc(var(--radius) + 4px);\n}\n\n@layer base {\n  * {\n    @apply border-border outline-ring/50;\n  }\n  body {\n    @apply bg-background text-foreground;\n  }\n}\n"
  },
  {
    "id": "amethyst-haze",
    "label": "Amethyst Haze",
    "css": "/* Amethyst Haze — copied from https://tweakcn.com (Tailwind v4 / oklch export shape). */\n/* Only CSS custom-property declarations matter; selectors are shown for realism. */\n\n@import \"tailwindcss\";\n\n@custom-variant dark (&:is(.dark *));\n\n:root {\n  --background: #f8f7fa;\n  --foreground: #3d3c4f;\n  --card: #ffffff;\n  --card-foreground: #3d3c4f;\n  --popover: #ffffff;\n  --popover-foreground: #3d3c4f;\n  --primary: #8a79ab;\n  --primary-foreground: #f8f7fa;\n  --secondary: #dfd9ec;\n  --secondary-foreground: #3d3c4f;\n  --muted: #dcd9e3;\n  --muted-foreground: #6b6880;\n  --accent: #e6a5b8;\n  --accent-foreground: #4b2e36;\n  --destructive: #d95c5c;\n  --destructive-foreground: #f8f7fa;\n  --border: #cec9d9;\n  --input: #eae7f0;\n  --ring: #8a79ab;\n  --chart-1: #8a79ab;\n  --chart-2: #e6a5b8;\n  --chart-3: #77b8a1;\n  --chart-4: #f0c88d;\n  --chart-5: #a0bbe3;\n  --sidebar: #f1eff5;\n  --sidebar-foreground: #3d3c4f;\n  --sidebar-primary: #8a79ab;\n  --sidebar-primary-foreground: #f8f7fa;\n  --sidebar-accent: #e6a5b8;\n  --sidebar-accent-foreground: #4b2e36;\n  --sidebar-border: #d7d2e0;\n  --sidebar-ring: #8a79ab;\n  --font-sans: Geist, sans-serif;\n  --radius: 0.5rem;\n  --shadow-color: hsl(0 0% 0%);\n  --shadow-opacity: 0.06;\n  --shadow-blur: 5px;\n  --shadow-spread: 1px;\n  --shadow-offset-x: 1px;\n  --shadow-offset-y: 2px;\n  --letter-spacing: 0em;\n  --spacing: 0.25rem;\n}\n\n.dark {\n  --background: #1a1823;\n  --foreground: #e0ddef;\n  --card: #232030;\n  --card-foreground: #e0ddef;\n  --popover: #232030;\n  --popover-foreground: #e0ddef;\n  --primary: #a995c9;\n  --primary-foreground: #1a1823;\n  --secondary: #5a5370;\n  --secondary-foreground: #e0ddef;\n  --muted: #242031;\n  --muted-foreground: #a09aad;\n  --accent: #372e3f;\n  --accent-foreground: #f2b8c6;\n  --destructive: #e57373;\n  --destructive-foreground: #1a1823;\n  --border: #302c40;\n  --input: #2a273a;\n  --ring: #a995c9;\n  --chart-1: #a995c9;\n  --chart-2: #f2b8c6;\n  --chart-3: #77b8a1;\n  --chart-4: #f0c88d;\n  --chart-5: #a0bbe3;\n  --sidebar: #16141e;\n  --sidebar-foreground: #e0ddef;\n  --sidebar-primary: #a995c9;\n  --sidebar-primary-foreground: #1a1823;\n  --sidebar-accent: #372e3f;\n  --sidebar-accent-foreground: #f2b8c6;\n  --sidebar-border: #2a273a;\n  --sidebar-ring: #a995c9;\n}\n\n@theme inline {\n  --color-background: var(--background);\n  --color-foreground: var(--foreground);\n  --color-card: var(--card);\n  --color-card-foreground: var(--card-foreground);\n  --color-popover: var(--popover);\n  --color-popover-foreground: var(--popover-foreground);\n  --color-primary: var(--primary);\n  --color-primary-foreground: var(--primary-foreground);\n  --color-secondary: var(--secondary);\n  --color-secondary-foreground: var(--secondary-foreground);\n  --color-muted: var(--muted);\n  --color-muted-foreground: var(--muted-foreground);\n  --color-accent: var(--accent);\n  --color-accent-foreground: var(--accent-foreground);\n  --color-destructive: var(--destructive);\n  --color-destructive-foreground: var(--destructive-foreground);\n  --color-border: var(--border);\n  --color-input: var(--input);\n  --color-ring: var(--ring);\n  --color-chart-1: var(--chart-1);\n  --color-chart-2: var(--chart-2);\n  --color-chart-3: var(--chart-3);\n  --color-chart-4: var(--chart-4);\n  --color-chart-5: var(--chart-5);\n  --color-sidebar: var(--sidebar);\n  --color-sidebar-foreground: var(--sidebar-foreground);\n  --color-sidebar-primary: var(--sidebar-primary);\n  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);\n  --color-sidebar-accent: var(--sidebar-accent);\n  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);\n  --color-sidebar-border: var(--sidebar-border);\n  --color-sidebar-ring: var(--sidebar-ring);\n  --color-letter-spacing: var(--letter-spacing);\n  --radius-sm: calc(var(--radius) - 4px);\n  --radius-md: calc(var(--radius) - 2px);\n  --radius-lg: var(--radius);\n  --radius-xl: calc(var(--radius) + 4px);\n}\n\n@layer base {\n  * {\n    @apply border-border outline-ring/50;\n  }\n  body {\n    @apply bg-background text-foreground;\n  }\n}\n"
  },
  {
    "id": "t3-chat",
    "label": "T3 Chat",
    "css": "/* T3 Chat — copied from https://tweakcn.com (Tailwind v4 / oklch export shape). */\n/* Only CSS custom-property declarations matter; selectors are shown for realism. */\n\n@import \"tailwindcss\";\n\n@custom-variant dark (&:is(.dark *));\n\n:root {\n  --background: #faf5fa;\n  --foreground: #501854;\n  --card: #faf5fa;\n  --card-foreground: #501854;\n  --popover: #ffffff;\n  --popover-foreground: #501854;\n  --primary: #a84370;\n  --primary-foreground: #ffffff;\n  --secondary: #f1c4e6;\n  --secondary-foreground: #77347c;\n  --muted: #f6e5f3;\n  --muted-foreground: #834588;\n  --accent: #f1c4e6;\n  --accent-foreground: #77347c;\n  --destructive: #ab4347;\n  --destructive-foreground: #ffffff;\n  --border: #efbdeb;\n  --input: #e7c1dc;\n  --ring: #db2777;\n  --chart-1: #d926a2;\n  --chart-2: #6c12b9;\n  --chart-3: #274754;\n  --chart-4: #e8c468;\n  --chart-5: #f4a462;\n  --sidebar: #f3e4f6;\n  --sidebar-foreground: #ac1668;\n  --sidebar-primary: #454554;\n  --sidebar-primary-foreground: #faf1f7;\n  --sidebar-accent: #f8f8f7;\n  --sidebar-accent-foreground: #454554;\n  --sidebar-border: #eceae9;\n  --sidebar-ring: #db2777;\n  --radius: 0.5rem;\n}\n\n.dark {\n  --background: #221d27;\n  --foreground: #d2c4de;\n  --card: #2c2632;\n  --card-foreground: #dbc5d2;\n  --popover: #100a0e;\n  --popover-foreground: #f8f1f5;\n  --primary: #a3004c;\n  --primary-foreground: #efc0d8;\n  --secondary: #362d3d;\n  --secondary-foreground: #d4c7e1;\n  --muted: #28222d;\n  --muted-foreground: #c2b6cf;\n  --accent: #463753;\n  --accent-foreground: #f8f1f5;\n  --destructive: #301015;\n  --destructive-foreground: #ffffff;\n  --border: #3b3237;\n  --input: #3e343c;\n  --ring: #db2777;\n  --chart-1: #a84370;\n  --chart-2: #934dcb;\n  --chart-3: #e88c30;\n  --chart-4: #af57db;\n  --chart-5: #e23670;\n  --sidebar: #181117;\n  --sidebar-foreground: #e0cad6;\n  --sidebar-primary: #1d4ed8;\n  --sidebar-primary-foreground: #ffffff;\n  --sidebar-accent: #261922;\n  --sidebar-accent-foreground: #f4f4f5;\n  --sidebar-border: #000000;\n  --sidebar-ring: #db2777;\n}\n\n@theme inline {\n  --color-background: var(--background);\n  --color-foreground: var(--foreground);\n  --color-card: var(--card);\n  --color-card-foreground: var(--card-foreground);\n  --color-popover: var(--popover);\n  --color-popover-foreground: var(--popover-foreground);\n  --color-primary: var(--primary);\n  --color-primary-foreground: var(--primary-foreground);\n  --color-secondary: var(--secondary);\n  --color-secondary-foreground: var(--secondary-foreground);\n  --color-muted: var(--muted);\n  --color-muted-foreground: var(--muted-foreground);\n  --color-accent: var(--accent);\n  --color-accent-foreground: var(--accent-foreground);\n  --color-destructive: var(--destructive);\n  --color-destructive-foreground: var(--destructive-foreground);\n  --color-border: var(--border);\n  --color-input: var(--input);\n  --color-ring: var(--ring);\n  --color-chart-1: var(--chart-1);\n  --color-chart-2: var(--chart-2);\n  --color-chart-3: var(--chart-3);\n  --color-chart-4: var(--chart-4);\n  --color-chart-5: var(--chart-5);\n  --color-sidebar: var(--sidebar);\n  --color-sidebar-foreground: var(--sidebar-foreground);\n  --color-sidebar-primary: var(--sidebar-primary);\n  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);\n  --color-sidebar-accent: var(--sidebar-accent);\n  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);\n  --color-sidebar-border: var(--sidebar-border);\n  --color-sidebar-ring: var(--sidebar-ring);\n  --radius-sm: calc(var(--radius) - 4px);\n  --radius-md: calc(var(--radius) - 2px);\n  --radius-lg: var(--radius);\n  --radius-xl: calc(var(--radius) + 4px);\n}\n\n@layer base {\n  * {\n    @apply border-border outline-ring/50;\n  }\n  body {\n    @apply bg-background text-foreground;\n  }\n}\n"
  },
  {
    "id": "catppuccin",
    "label": "Catppuccin",
    "css": "/* Catppuccin — copied from https://tweakcn.com (Tailwind v4 / oklch export shape). */\n/* Only CSS custom-property declarations matter; selectors are shown for realism. */\n\n@import \"tailwindcss\";\n\n@custom-variant dark (&:is(.dark *));\n\n:root {\n  --background: #eff1f5;\n  --foreground: #4c4f69;\n  --card: #ffffff;\n  --card-foreground: #4c4f69;\n  --popover: #ccd0da;\n  --popover-foreground: #4c4f69;\n  --primary: #8839ef;\n  --primary-foreground: #ffffff;\n  --secondary: #ccd0da;\n  --secondary-foreground: #4c4f69;\n  --muted: #dce0e8;\n  --muted-foreground: #6c6f85;\n  --accent: #04a5e5;\n  --accent-foreground: #ffffff;\n  --destructive: #d20f39;\n  --destructive-foreground: #ffffff;\n  --border: #bcc0cc;\n  --input: #ccd0da;\n  --ring: #8839ef;\n  --chart-1: #8839ef;\n  --chart-2: #04a5e5;\n  --chart-3: #40a02b;\n  --chart-4: #fe640b;\n  --chart-5: #dc8a78;\n  --sidebar: #e6e9ef;\n  --sidebar-foreground: #4c4f69;\n  --sidebar-primary: #8839ef;\n  --sidebar-primary-foreground: #ffffff;\n  --sidebar-accent: #04a5e5;\n  --sidebar-accent-foreground: #ffffff;\n  --sidebar-border: #bcc0cc;\n  --sidebar-ring: #8839ef;\n  --font-sans: Montserrat, sans-serif;\n  --font-serif: Georgia, serif;\n  --font-mono: Fira Code, monospace;\n  --radius: 0.35rem;\n  --shadow-color: hsl(240 30% 25%);\n  --shadow-opacity: 0.12;\n  --shadow-blur: 6px;\n  --shadow-spread: 0px;\n  --shadow-offset-x: 0px;\n  --shadow-offset-y: 4px;\n}\n\n.dark {\n  --background: #181825;\n  --foreground: #cdd6f4;\n  --card: #1e1e2e;\n  --card-foreground: #cdd6f4;\n  --popover: #45475a;\n  --popover-foreground: #cdd6f4;\n  --primary: #cba6f7;\n  --primary-foreground: #1e1e2e;\n  --secondary: #585b70;\n  --secondary-foreground: #cdd6f4;\n  --muted: #292c3c;\n  --muted-foreground: #a6adc8;\n  --accent: #89dceb;\n  --accent-foreground: #1e1e2e;\n  --destructive: #f38ba8;\n  --destructive-foreground: #1e1e2e;\n  --border: #313244;\n  --input: #313244;\n  --ring: #cba6f7;\n  --chart-1: #cba6f7;\n  --chart-2: #89dceb;\n  --chart-3: #a6e3a1;\n  --chart-4: #fab387;\n  --chart-5: #f5e0dc;\n  --sidebar: #11111b;\n  --sidebar-foreground: #cdd6f4;\n  --sidebar-primary: #cba6f7;\n  --sidebar-primary-foreground: #1e1e2e;\n  --sidebar-accent: #89dceb;\n  --sidebar-accent-foreground: #1e1e2e;\n  --sidebar-border: #45475a;\n  --sidebar-ring: #cba6f7;\n}\n\n@theme inline {\n  --color-background: var(--background);\n  --color-foreground: var(--foreground);\n  --color-card: var(--card);\n  --color-card-foreground: var(--card-foreground);\n  --color-popover: var(--popover);\n  --color-popover-foreground: var(--popover-foreground);\n  --color-primary: var(--primary);\n  --color-primary-foreground: var(--primary-foreground);\n  --color-secondary: var(--secondary);\n  --color-secondary-foreground: var(--secondary-foreground);\n  --color-muted: var(--muted);\n  --color-muted-foreground: var(--muted-foreground);\n  --color-accent: var(--accent);\n  --color-accent-foreground: var(--accent-foreground);\n  --color-destructive: var(--destructive);\n  --color-destructive-foreground: var(--destructive-foreground);\n  --color-border: var(--border);\n  --color-input: var(--input);\n  --color-ring: var(--ring);\n  --color-chart-1: var(--chart-1);\n  --color-chart-2: var(--chart-2);\n  --color-chart-3: var(--chart-3);\n  --color-chart-4: var(--chart-4);\n  --color-chart-5: var(--chart-5);\n  --color-sidebar: var(--sidebar);\n  --color-sidebar-foreground: var(--sidebar-foreground);\n  --color-sidebar-primary: var(--sidebar-primary);\n  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);\n  --color-sidebar-accent: var(--sidebar-accent);\n  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);\n  --color-sidebar-border: var(--sidebar-border);\n  --color-sidebar-ring: var(--sidebar-ring);\n  --radius-sm: calc(var(--radius) - 4px);\n  --radius-md: calc(var(--radius) - 2px);\n  --radius-lg: var(--radius);\n  --radius-xl: calc(var(--radius) + 4px);\n}\n\n@layer base {\n  * {\n    @apply border-border outline-ring/50;\n  }\n  body {\n    @apply bg-background text-foreground;\n  }\n}\n"
  },
  {
    "id": "notebook",
    "label": "Notebook",
    "css": "/* Notebook — copied from https://tweakcn.com (Tailwind v4 / oklch export shape). */\n/* Only CSS custom-property declarations matter; selectors are shown for realism. */\n\n@import \"tailwindcss\";\n\n@custom-variant dark (&:is(.dark *));\n\n:root {\n  --background: #f9f9f9;\n  --foreground: #3a3a3a;\n  --card: #ffffff;\n  --card-foreground: #3a3a3a;\n  --popover: #ffffff;\n  --popover-foreground: #3a3a3a;\n  --primary: #606060;\n  --primary-foreground: #f0f0f0;\n  --secondary: #dedede;\n  --secondary-foreground: #3a3a3a;\n  --muted: #e3e3e3;\n  --muted-foreground: #505050;\n  --accent: #f3eac8;\n  --accent-foreground: #5d4037;\n  --destructive: #c87a7a;\n  --destructive-foreground: #ffffff;\n  --border: #747272;\n  --input: #ffffff;\n  --ring: #a0a0a0;\n  --chart-1: #333333;\n  --chart-2: #555555;\n  --chart-3: #777777;\n  --chart-4: #999999;\n  --chart-5: #bbbbbb;\n  --sidebar: #f0f0f0;\n  --sidebar-foreground: #3a3a3a;\n  --sidebar-primary: #606060;\n  --sidebar-primary-foreground: #f0f0f0;\n  --sidebar-accent: #f3eac8;\n  --sidebar-accent-foreground: #5d4037;\n  --sidebar-border: #c0c0c0;\n  --sidebar-ring: #a0a0a0;\n  --font-sans: Architects Daughter, sans-serif;\n  --radius: 0.625rem;\n  --shadow-color: #000000;\n  --shadow-opacity: 0.03;\n  --shadow-blur: 5px;\n  --shadow-spread: 0px;\n  --shadow-offset-x: 1px;\n  --shadow-offset-y: 4px;\n  --letter-spacing: 0.5px;\n  --spacing: 0.25rem;\n}\n\n.dark {\n  --background: #2b2b2b;\n  --foreground: #dcdcdc;\n  --card: #333333;\n  --card-foreground: #dcdcdc;\n  --popover: #333333;\n  --popover-foreground: #dcdcdc;\n  --primary: #b0b0b0;\n  --primary-foreground: #2b2b2b;\n  --secondary: #5a5a5a;\n  --secondary-foreground: #c0c0c0;\n  --muted: #454545;\n  --muted-foreground: #a0a0a0;\n  --accent: #e0e0e0;\n  --accent-foreground: #333333;\n  --destructive: #d9afaf;\n  --destructive-foreground: #2b2b2b;\n  --border: #4f4f4f;\n  --input: #333333;\n  --ring: #c0c0c0;\n  --chart-1: #efefef;\n  --chart-2: #d0d0d0;\n  --chart-3: #b0b0b0;\n  --chart-4: #909090;\n  --chart-5: #707070;\n  --sidebar: #212121;\n  --sidebar-foreground: #dcdcdc;\n  --sidebar-primary: #b0b0b0;\n  --sidebar-primary-foreground: #212121;\n  --sidebar-accent: #e0e0e0;\n  --sidebar-accent-foreground: #333333;\n  --sidebar-border: #4f4f4f;\n  --sidebar-ring: #c0c0c0;\n  --font-sans: Architects Daughter, sans-serif;\n  --font-serif: Georgia, serif;\n  --radius: 0.625rem;\n  --shadow-color: #000000;\n  --shadow-opacity: 0.03;\n  --shadow-blur: 5px;\n  --shadow-spread: 0px;\n  --shadow-offset-x: 1px;\n  --shadow-offset-y: 4px;\n  --letter-spacing: 0.5px;\n  --spacing: 0.25rem;\n}\n\n@theme inline {\n  --color-background: var(--background);\n  --color-foreground: var(--foreground);\n  --color-card: var(--card);\n  --color-card-foreground: var(--card-foreground);\n  --color-popover: var(--popover);\n  --color-popover-foreground: var(--popover-foreground);\n  --color-primary: var(--primary);\n  --color-primary-foreground: var(--primary-foreground);\n  --color-secondary: var(--secondary);\n  --color-secondary-foreground: var(--secondary-foreground);\n  --color-muted: var(--muted);\n  --color-muted-foreground: var(--muted-foreground);\n  --color-accent: var(--accent);\n  --color-accent-foreground: var(--accent-foreground);\n  --color-destructive: var(--destructive);\n  --color-destructive-foreground: var(--destructive-foreground);\n  --color-border: var(--border);\n  --color-input: var(--input);\n  --color-ring: var(--ring);\n  --color-chart-1: var(--chart-1);\n  --color-chart-2: var(--chart-2);\n  --color-chart-3: var(--chart-3);\n  --color-chart-4: var(--chart-4);\n  --color-chart-5: var(--chart-5);\n  --color-sidebar: var(--sidebar);\n  --color-sidebar-foreground: var(--sidebar-foreground);\n  --color-sidebar-primary: var(--sidebar-primary);\n  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);\n  --color-sidebar-accent: var(--sidebar-accent);\n  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);\n  --color-sidebar-border: var(--sidebar-border);\n  --color-sidebar-ring: var(--sidebar-ring);\n  --color-letter-spacing: var(--letter-spacing);\n  --radius-sm: calc(var(--radius) - 4px);\n  --radius-md: calc(var(--radius) - 2px);\n  --radius-lg: var(--radius);\n  --radius-xl: calc(var(--radius) + 4px);\n}\n\n@layer base {\n  * {\n    @apply border-border outline-ring/50;\n  }\n  body {\n    @apply bg-background text-foreground;\n  }\n}\n"
  },
  {
    "id": "nature",
    "label": "Nature",
    "css": "/* Nature — copied from https://tweakcn.com (Tailwind v4 / oklch export shape). */\n/* Only CSS custom-property declarations matter; selectors are shown for realism. */\n\n@import \"tailwindcss\";\n\n@custom-variant dark (&:is(.dark *));\n\n:root {\n  --background: #f8f5f0;\n  --foreground: #3e2723;\n  --card: #f8f5f0;\n  --card-foreground: #3e2723;\n  --popover: #f8f5f0;\n  --popover-foreground: #3e2723;\n  --primary: #2e7d32;\n  --primary-foreground: #ffffff;\n  --secondary: #e8f5e9;\n  --secondary-foreground: #1b5e20;\n  --muted: #f0e9e0;\n  --muted-foreground: #6d4c41;\n  --accent: #c8e6c9;\n  --accent-foreground: #1b5e20;\n  --destructive: #c62828;\n  --destructive-foreground: #ffffff;\n  --border: #e0d6c9;\n  --input: #e0d6c9;\n  --ring: #2e7d32;\n  --chart-1: #4caf50;\n  --chart-2: #388e3c;\n  --chart-3: #2e7d32;\n  --chart-4: #1b5e20;\n  --chart-5: #0a1f0c;\n  --radius: 0.5rem;\n  --sidebar: #f0e9e0;\n  --sidebar-foreground: #3e2723;\n  --sidebar-primary: #2e7d32;\n  --sidebar-primary-foreground: #ffffff;\n  --sidebar-accent: #c8e6c9;\n  --sidebar-accent-foreground: #1b5e20;\n  --sidebar-border: #e0d6c9;\n  --sidebar-ring: #2e7d32;\n  --font-sans: Montserrat, sans-serif;\n  --font-serif: Merriweather, serif;\n  --font-mono: Source Code Pro, monospace;\n}\n\n.dark {\n  --background: #1c2a1f;\n  --foreground: #f0ebe5;\n  --card: #2d3a2e;\n  --card-foreground: #f0ebe5;\n  --popover: #2d3a2e;\n  --popover-foreground: #f0ebe5;\n  --primary: #4caf50;\n  --primary-foreground: #0a1f0c;\n  --secondary: #3e4a3d;\n  --secondary-foreground: #d7e0d6;\n  --muted: #252f26;\n  --muted-foreground: #d7cfc4;\n  --accent: #388e3c;\n  --accent-foreground: #f0ebe5;\n  --destructive: #c62828;\n  --destructive-foreground: #f0ebe5;\n  --border: #3e4a3d;\n  --input: #3e4a3d;\n  --ring: #4caf50;\n  --chart-1: #81c784;\n  --chart-2: #66bb6a;\n  --chart-3: #4caf50;\n  --chart-4: #43a047;\n  --chart-5: #388e3c;\n  --radius: 0.5rem;\n  --sidebar: #1c2a1f;\n  --sidebar-foreground: #f0ebe5;\n  --sidebar-primary: #4caf50;\n  --sidebar-primary-foreground: #0a1f0c;\n  --sidebar-accent: #388e3c;\n  --sidebar-accent-foreground: #f0ebe5;\n  --sidebar-border: #3e4a3d;\n  --sidebar-ring: #4caf50;\n}\n\n@theme inline {\n  --color-background: var(--background);\n  --color-foreground: var(--foreground);\n  --color-card: var(--card);\n  --color-card-foreground: var(--card-foreground);\n  --color-popover: var(--popover);\n  --color-popover-foreground: var(--popover-foreground);\n  --color-primary: var(--primary);\n  --color-primary-foreground: var(--primary-foreground);\n  --color-secondary: var(--secondary);\n  --color-secondary-foreground: var(--secondary-foreground);\n  --color-muted: var(--muted);\n  --color-muted-foreground: var(--muted-foreground);\n  --color-accent: var(--accent);\n  --color-accent-foreground: var(--accent-foreground);\n  --color-destructive: var(--destructive);\n  --color-destructive-foreground: var(--destructive-foreground);\n  --color-border: var(--border);\n  --color-input: var(--input);\n  --color-ring: var(--ring);\n  --color-chart-1: var(--chart-1);\n  --color-chart-2: var(--chart-2);\n  --color-chart-3: var(--chart-3);\n  --color-chart-4: var(--chart-4);\n  --color-chart-5: var(--chart-5);\n  --color-sidebar: var(--sidebar);\n  --color-sidebar-foreground: var(--sidebar-foreground);\n  --color-sidebar-primary: var(--sidebar-primary);\n  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);\n  --color-sidebar-accent: var(--sidebar-accent);\n  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);\n  --color-sidebar-border: var(--sidebar-border);\n  --color-sidebar-ring: var(--sidebar-ring);\n  --radius-sm: calc(var(--radius) - 4px);\n  --radius-md: calc(var(--radius) - 2px);\n  --radius-lg: var(--radius);\n  --radius-xl: calc(var(--radius) + 4px);\n}\n\n@layer base {\n  * {\n    @apply border-border outline-ring/50;\n  }\n  body {\n    @apply bg-background text-foreground;\n  }\n}\n"
  },
  {
    "id": "ocean-breeze",
    "label": "Ocean Breeze",
    "css": "/* Ocean Breeze — copied from https://tweakcn.com (Tailwind v4 / oklch export shape). */\n/* Only CSS custom-property declarations matter; selectors are shown for realism. */\n\n@import \"tailwindcss\";\n\n@custom-variant dark (&:is(.dark *));\n\n:root {\n  --background: #f0f8ff;\n  --foreground: #374151;\n  --card: #ffffff;\n  --card-foreground: #374151;\n  --popover: #ffffff;\n  --popover-foreground: #374151;\n  --primary: #22c55e;\n  --primary-foreground: #ffffff;\n  --secondary: #e0f2fe;\n  --secondary-foreground: #4b5563;\n  --muted: #f3f4f6;\n  --muted-foreground: #6b7280;\n  --accent: #d1fae5;\n  --accent-foreground: #374151;\n  --destructive: #ef4444;\n  --destructive-foreground: #ffffff;\n  --border: #e5e7eb;\n  --input: #e5e7eb;\n  --ring: #22c55e;\n  --chart-1: #22c55e;\n  --chart-2: #10b981;\n  --chart-3: #059669;\n  --chart-4: #047857;\n  --chart-5: #065f46;\n  --radius: 0.5rem;\n  --sidebar: #e0f2fe;\n  --sidebar-foreground: #374151;\n  --sidebar-primary: #22c55e;\n  --sidebar-primary-foreground: #ffffff;\n  --sidebar-accent: #d1fae5;\n  --sidebar-accent-foreground: #374151;\n  --sidebar-border: #e5e7eb;\n  --sidebar-ring: #22c55e;\n  --font-sans: DM Sans, sans-serif;\n  --font-serif: Lora, serif;\n  --font-mono: IBM Plex Mono, monospace;\n  --shadow-color: hsl(0 0% 0%);\n  --shadow-opacity: 0.1;\n  --shadow-blur: 8px;\n  --shadow-spread: -1px;\n  --shadow-offset-x: 0px;\n  --shadow-offset-y: 4px;\n}\n\n.dark {\n  --background: #0f172a;\n  --foreground: #d1d5db;\n  --card: #1e293b;\n  --card-foreground: #d1d5db;\n  --popover: #1e293b;\n  --popover-foreground: #d1d5db;\n  --primary: #34d399;\n  --primary-foreground: #0f172a;\n  --secondary: #2d3748;\n  --secondary-foreground: #a1a1aa;\n  --muted: #19212e;\n  --muted-foreground: #6b7280;\n  --accent: #374151;\n  --accent-foreground: #a1a1aa;\n  --destructive: #ef4444;\n  --destructive-foreground: #0f172a;\n  --border: #4b5563;\n  --input: #4b5563;\n  --ring: #34d399;\n  --chart-1: #34d399;\n  --chart-2: #2dd4bf;\n  --chart-3: #22c55e;\n  --chart-4: #10b981;\n  --chart-5: #059669;\n  --radius: 0.5rem;\n  --sidebar: #1e293b;\n  --sidebar-foreground: #d1d5db;\n  --sidebar-primary: #34d399;\n  --sidebar-primary-foreground: #0f172a;\n  --sidebar-accent: #374151;\n  --sidebar-accent-foreground: #a1a1aa;\n  --sidebar-border: #4b5563;\n  --sidebar-ring: #34d399;\n}\n\n@theme inline {\n  --color-background: var(--background);\n  --color-foreground: var(--foreground);\n  --color-card: var(--card);\n  --color-card-foreground: var(--card-foreground);\n  --color-popover: var(--popover);\n  --color-popover-foreground: var(--popover-foreground);\n  --color-primary: var(--primary);\n  --color-primary-foreground: var(--primary-foreground);\n  --color-secondary: var(--secondary);\n  --color-secondary-foreground: var(--secondary-foreground);\n  --color-muted: var(--muted);\n  --color-muted-foreground: var(--muted-foreground);\n  --color-accent: var(--accent);\n  --color-accent-foreground: var(--accent-foreground);\n  --color-destructive: var(--destructive);\n  --color-destructive-foreground: var(--destructive-foreground);\n  --color-border: var(--border);\n  --color-input: var(--input);\n  --color-ring: var(--ring);\n  --color-chart-1: var(--chart-1);\n  --color-chart-2: var(--chart-2);\n  --color-chart-3: var(--chart-3);\n  --color-chart-4: var(--chart-4);\n  --color-chart-5: var(--chart-5);\n  --color-sidebar: var(--sidebar);\n  --color-sidebar-foreground: var(--sidebar-foreground);\n  --color-sidebar-primary: var(--sidebar-primary);\n  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);\n  --color-sidebar-accent: var(--sidebar-accent);\n  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);\n  --color-sidebar-border: var(--sidebar-border);\n  --color-sidebar-ring: var(--sidebar-ring);\n  --radius-sm: calc(var(--radius) - 4px);\n  --radius-md: calc(var(--radius) - 2px);\n  --radius-lg: var(--radius);\n  --radius-xl: calc(var(--radius) + 4px);\n}\n\n@layer base {\n  * {\n    @apply border-border outline-ring/50;\n  }\n  body {\n    @apply bg-background text-foreground;\n  }\n}\n"
  },
  {
    "id": "midnight-bloom",
    "label": "Midnight Bloom",
    "css": "/* Midnight Bloom — copied from https://tweakcn.com (Tailwind v4 / oklch export shape). */\n/* Only CSS custom-property declarations matter; selectors are shown for realism. */\n\n@import \"tailwindcss\";\n\n@custom-variant dark (&:is(.dark *));\n\n:root {\n  --background: #f9f9f9;\n  --foreground: #333333;\n  --card: #ffffff;\n  --card-foreground: #333333;\n  --popover: #ffffff;\n  --popover-foreground: #333333;\n  --primary: #6c5ce7;\n  --primary-foreground: #ffffff;\n  --secondary: #a1c9f2;\n  --secondary-foreground: #333333;\n  --muted: #c9c4b5;\n  --muted-foreground: #6e6e6e;\n  --accent: #8b9467;\n  --accent-foreground: #ffffff;\n  --destructive: #ef4444;\n  --destructive-foreground: #ffffff;\n  --border: #d4d4d4;\n  --input: #d4d4d4;\n  --ring: #6c5ce7;\n  --chart-1: #6c5ce7;\n  --chart-2: #8e44ad;\n  --chart-3: #4b0082;\n  --chart-4: #6495ed;\n  --chart-5: #4682b4;\n  --radius: 0.5rem;\n  --sidebar: #f9f9f9;\n  --sidebar-foreground: #333333;\n  --sidebar-primary: #6c5ce7;\n  --sidebar-primary-foreground: #ffffff;\n  --sidebar-accent: #8b9467;\n  --sidebar-accent-foreground: #ffffff;\n  --sidebar-border: #d4d4d4;\n  --sidebar-ring: #6c5ce7;\n  --font-sans: Montserrat, sans-serif;\n  --font-serif: Playfair Display, serif;\n  --font-mono: Source Code Pro, monospace;\n  --shadow-color: hsl(0 0% 0%);\n  --shadow-opacity: 0.1;\n  --shadow-blur: 10px;\n  --shadow-spread: -2px;\n  --shadow-offset-x: 0px;\n  --shadow-offset-y: 5px;\n}\n\n.dark {\n  --background: #1a1d23;\n  --foreground: #e5e5e5;\n  --card: #2f3436;\n  --card-foreground: #e5e5e5;\n  --popover: #2f3436;\n  --popover-foreground: #e5e5e5;\n  --primary: #6c5ce7;\n  --primary-foreground: #ffffff;\n  --secondary: #4b0082;\n  --secondary-foreground: #e5e5e5;\n  --muted: #444444;\n  --muted-foreground: #a3a3a3;\n  --accent: #6495ed;\n  --accent-foreground: #e5e5e5;\n  --destructive: #ef4444;\n  --destructive-foreground: #ffffff;\n  --border: #444444;\n  --input: #444444;\n  --ring: #6c5ce7;\n  --chart-1: #6c5ce7;\n  --chart-2: #8e44ad;\n  --chart-3: #4b0082;\n  --chart-4: #6495ed;\n  --chart-5: #4682b4;\n  --radius: 0.5rem;\n  --sidebar: #1a1d23;\n  --sidebar-foreground: #e5e5e5;\n  --sidebar-primary: #6c5ce7;\n  --sidebar-primary-foreground: #ffffff;\n  --sidebar-accent: #6495ed;\n  --sidebar-accent-foreground: #e5e5e5;\n  --sidebar-border: #444444;\n  --sidebar-ring: #6c5ce7;\n}\n\n@theme inline {\n  --color-background: var(--background);\n  --color-foreground: var(--foreground);\n  --color-card: var(--card);\n  --color-card-foreground: var(--card-foreground);\n  --color-popover: var(--popover);\n  --color-popover-foreground: var(--popover-foreground);\n  --color-primary: var(--primary);\n  --color-primary-foreground: var(--primary-foreground);\n  --color-secondary: var(--secondary);\n  --color-secondary-foreground: var(--secondary-foreground);\n  --color-muted: var(--muted);\n  --color-muted-foreground: var(--muted-foreground);\n  --color-accent: var(--accent);\n  --color-accent-foreground: var(--accent-foreground);\n  --color-destructive: var(--destructive);\n  --color-destructive-foreground: var(--destructive-foreground);\n  --color-border: var(--border);\n  --color-input: var(--input);\n  --color-ring: var(--ring);\n  --color-chart-1: var(--chart-1);\n  --color-chart-2: var(--chart-2);\n  --color-chart-3: var(--chart-3);\n  --color-chart-4: var(--chart-4);\n  --color-chart-5: var(--chart-5);\n  --color-sidebar: var(--sidebar);\n  --color-sidebar-foreground: var(--sidebar-foreground);\n  --color-sidebar-primary: var(--sidebar-primary);\n  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);\n  --color-sidebar-accent: var(--sidebar-accent);\n  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);\n  --color-sidebar-border: var(--sidebar-border);\n  --color-sidebar-ring: var(--sidebar-ring);\n  --radius-sm: calc(var(--radius) - 4px);\n  --radius-md: calc(var(--radius) - 2px);\n  --radius-lg: var(--radius);\n  --radius-xl: calc(var(--radius) + 4px);\n}\n\n@layer base {\n  * {\n    @apply border-border outline-ring/50;\n  }\n  body {\n    @apply bg-background text-foreground;\n  }\n}\n"
  },
  {
    "id": "solar-dusk",
    "label": "Solar Dusk",
    "css": "/* Solar Dusk — copied from https://tweakcn.com (Tailwind v4 / oklch export shape). */\n/* Only CSS custom-property declarations matter; selectors are shown for realism. */\n\n@import \"tailwindcss\";\n\n@custom-variant dark (&:is(.dark *));\n\n:root {\n  --background: #FDFBF7;\n  --foreground: #4A3B33;\n  --card: #F8F4EE;\n  --card-foreground: #4A3B33;\n  --popover: #F8F4EE;\n  --popover-foreground: #4A3B33;\n  --primary: #B45309;\n  --primary-foreground: #FFFFFF;\n  --secondary: #E4C090;\n  --secondary-foreground: #57534E;\n  --muted: #F1E9DA;\n  --muted-foreground: #78716C;\n  --accent: #f2daba;\n  --accent-foreground: #57534E;\n  --destructive: #991B1B;\n  --destructive-foreground: #FFFFFF;\n  --border: #E4D9BC;\n  --input: #E4D9BC;\n  --ring: #B45309;\n  --chart-1: #B45309;\n  --chart-2: #78716C;\n  --chart-3: #A16207;\n  --chart-4: #78716C;\n  --chart-5: #CA8A04;\n  --radius: 0.3rem;\n  --sidebar: #F1E9DA;\n  --sidebar-foreground: #4A3B33;\n  --sidebar-primary: #B45309;\n  --sidebar-primary-foreground: #FFFFFF;\n  --sidebar-accent: #A16207;\n  --sidebar-accent-foreground: #FFFFFF;\n  --sidebar-border: #E4D9BC;\n  --sidebar-ring: #B45309;\n  --font-sans: Oxanium, sans-serif;\n  --font-serif: Merriweather, serif;\n  --font-mono: Fira Code, monospace;\n  --shadow-color: hsl(28 18% 25%);\n  --shadow-opacity: 0.18;\n  --shadow-blur: 3px;\n  --shadow-spread: 0px;\n  --shadow-offset-x: 0px;\n  --shadow-offset-y: 2px;\n}\n\n.dark {\n  --background: #1C1917;\n  --foreground: #F5F5F4;\n  --card: #292524;\n  --card-foreground: #F5F5F4;\n  --popover: #292524;\n  --popover-foreground: #F5F5F4;\n  --primary: #F97316;\n  --primary-foreground: #FFFFFF;\n  --secondary: #57534E;\n  --secondary-foreground: #E7E5E4;\n  --muted: #201d1a;\n  --muted-foreground: #A8A29E;\n  --accent: #1e4252;\n  --accent-foreground: #E7E5E4;\n  --destructive: #DC2626;\n  --destructive-foreground: #FFFFFF;\n  --border: #44403C;\n  --input: #44403C;\n  --ring: #F97316;\n  --chart-1: #F97316;\n  --chart-2: #0EA5E9;\n  --chart-3: #EAB308;\n  --chart-4: #A8A29E;\n  --chart-5: #78716C;\n  --radius: 0.3rem;\n  --sidebar: #292524;\n  --sidebar-foreground: #F5F5F4;\n  --sidebar-primary: #F97316;\n  --sidebar-primary-foreground: #FFFFFF;\n  --sidebar-accent: #0EA5E9;\n  --sidebar-accent-foreground: #0C2A4D;\n  --sidebar-border: #44403C;\n  --sidebar-ring: #F97316;\n  --shadow-color: hsl(0 0% 5%);\n}\n\n@theme inline {\n  --color-background: var(--background);\n  --color-foreground: var(--foreground);\n  --color-card: var(--card);\n  --color-card-foreground: var(--card-foreground);\n  --color-popover: var(--popover);\n  --color-popover-foreground: var(--popover-foreground);\n  --color-primary: var(--primary);\n  --color-primary-foreground: var(--primary-foreground);\n  --color-secondary: var(--secondary);\n  --color-secondary-foreground: var(--secondary-foreground);\n  --color-muted: var(--muted);\n  --color-muted-foreground: var(--muted-foreground);\n  --color-accent: var(--accent);\n  --color-accent-foreground: var(--accent-foreground);\n  --color-destructive: var(--destructive);\n  --color-destructive-foreground: var(--destructive-foreground);\n  --color-border: var(--border);\n  --color-input: var(--input);\n  --color-ring: var(--ring);\n  --color-chart-1: var(--chart-1);\n  --color-chart-2: var(--chart-2);\n  --color-chart-3: var(--chart-3);\n  --color-chart-4: var(--chart-4);\n  --color-chart-5: var(--chart-5);\n  --color-sidebar: var(--sidebar);\n  --color-sidebar-foreground: var(--sidebar-foreground);\n  --color-sidebar-primary: var(--sidebar-primary);\n  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);\n  --color-sidebar-accent: var(--sidebar-accent);\n  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);\n  --color-sidebar-border: var(--sidebar-border);\n  --color-sidebar-ring: var(--sidebar-ring);\n  --radius-sm: calc(var(--radius) - 4px);\n  --radius-md: calc(var(--radius) - 2px);\n  --radius-lg: var(--radius);\n  --radius-xl: calc(var(--radius) + 4px);\n}\n\n@layer base {\n  * {\n    @apply border-border outline-ring/50;\n  }\n  body {\n    @apply bg-background text-foreground;\n  }\n}\n"
  },
  {
    "id": "cyberpunk",
    "label": "Cyberpunk",
    "css": "/* Cyberpunk — copied from https://tweakcn.com (Tailwind v4 / oklch export shape). */\n/* Only CSS custom-property declarations matter; selectors are shown for realism. */\n\n@import \"tailwindcss\";\n\n@custom-variant dark (&:is(.dark *));\n\n:root {\n  --background: #f8f9fa;\n  --foreground: #0c0c1d;\n  --card: #ffffff;\n  --card-foreground: #0c0c1d;\n  --popover: #ffffff;\n  --popover-foreground: #0c0c1d;\n  --primary: #ff00c8;\n  --primary-foreground: #ffffff;\n  --secondary: #f0f0ff;\n  --secondary-foreground: #0c0c1d;\n  --muted: #f0f0ff;\n  --muted-foreground: #0c0c1d;\n  --accent: #00ffcc;\n  --accent-foreground: #0c0c1d;\n  --destructive: #ff3d00;\n  --destructive-foreground: #ffffff;\n  --border: #dfe6e9;\n  --input: #dfe6e9;\n  --ring: #ff00c8;\n  --chart-1: #ff00c8;\n  --chart-2: #9000ff;\n  --chart-3: #00e5ff;\n  --chart-4: #00ffcc;\n  --chart-5: #ffe600;\n  --radius: 0.5rem;\n  --sidebar: #f0f0ff;\n  --sidebar-foreground: #0c0c1d;\n  --sidebar-primary: #ff00c8;\n  --sidebar-primary-foreground: #ffffff;\n  --sidebar-accent: #00ffcc;\n  --sidebar-accent-foreground: #0c0c1d;\n  --sidebar-border: #dfe6e9;\n  --sidebar-ring: #ff00c8;\n  --font-sans: Outfit, sans-serif;\n  --font-mono: Fira Code, monospace;\n  --shadow-color: hsl(0 0% 0%);\n  --shadow-opacity: 0.1;\n  --shadow-blur: 8px;\n  --shadow-spread: -2px;\n  --shadow-offset-x: 0px;\n  --shadow-offset-y: 4px;\n}\n\n.dark {\n  --background: #0c0c1d;\n  --foreground: #eceff4;\n  --card: #1e1e3f;\n  --card-foreground: #eceff4;\n  --popover: #1e1e3f;\n  --popover-foreground: #eceff4;\n  --primary: #ff00c8;\n  --primary-foreground: #ffffff;\n  --secondary: #1e1e3f;\n  --secondary-foreground: #eceff4;\n  --muted: #151530;\n  --muted-foreground: #8085a6;\n  --accent: #00ffcc;\n  --accent-foreground: #0c0c1d;\n  --destructive: #ff3d00;\n  --destructive-foreground: #ffffff;\n  --border: #2e2e5e;\n  --input: #2e2e5e;\n  --ring: #ff00c8;\n  --chart-1: #ff00c8;\n  --chart-2: #9000ff;\n  --chart-3: #00e5ff;\n  --chart-4: #00ffcc;\n  --chart-5: #ffe600;\n  --radius: 0.5rem;\n  --sidebar: #0c0c1d;\n  --sidebar-foreground: #eceff4;\n  --sidebar-primary: #ff00c8;\n  --sidebar-primary-foreground: #ffffff;\n  --sidebar-accent: #00ffcc;\n  --sidebar-accent-foreground: #0c0c1d;\n  --sidebar-border: #2e2e5e;\n  --sidebar-ring: #ff00c8;\n}\n\n@theme inline {\n  --color-background: var(--background);\n  --color-foreground: var(--foreground);\n  --color-card: var(--card);\n  --color-card-foreground: var(--card-foreground);\n  --color-popover: var(--popover);\n  --color-popover-foreground: var(--popover-foreground);\n  --color-primary: var(--primary);\n  --color-primary-foreground: var(--primary-foreground);\n  --color-secondary: var(--secondary);\n  --color-secondary-foreground: var(--secondary-foreground);\n  --color-muted: var(--muted);\n  --color-muted-foreground: var(--muted-foreground);\n  --color-accent: var(--accent);\n  --color-accent-foreground: var(--accent-foreground);\n  --color-destructive: var(--destructive);\n  --color-destructive-foreground: var(--destructive-foreground);\n  --color-border: var(--border);\n  --color-input: var(--input);\n  --color-ring: var(--ring);\n  --color-chart-1: var(--chart-1);\n  --color-chart-2: var(--chart-2);\n  --color-chart-3: var(--chart-3);\n  --color-chart-4: var(--chart-4);\n  --color-chart-5: var(--chart-5);\n  --color-sidebar: var(--sidebar);\n  --color-sidebar-foreground: var(--sidebar-foreground);\n  --color-sidebar-primary: var(--sidebar-primary);\n  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);\n  --color-sidebar-accent: var(--sidebar-accent);\n  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);\n  --color-sidebar-border: var(--sidebar-border);\n  --color-sidebar-ring: var(--sidebar-ring);\n  --radius-sm: calc(var(--radius) - 4px);\n  --radius-md: calc(var(--radius) - 2px);\n  --radius-lg: var(--radius);\n  --radius-xl: calc(var(--radius) + 4px);\n}\n\n@layer base {\n  * {\n    @apply border-border outline-ring/50;\n  }\n  body {\n    @apply bg-background text-foreground;\n  }\n}\n"
  },
  {
    "id": "starry-night",
    "label": "Starry Night",
    "css": "/* Starry Night — copied from https://tweakcn.com (Tailwind v4 / oklch export shape). */\n/* Only CSS custom-property declarations matter; selectors are shown for realism. */\n\n@import \"tailwindcss\";\n\n@custom-variant dark (&:is(.dark *));\n\n:root {\n  --background: #f5f7fa;\n  --foreground: #1a2238;\n  --card: #e3eaf2;\n  --card-foreground: #1a2238;\n  --popover: #fffbe6;\n  --popover-foreground: #1a2238;\n  --primary: #3a5ba0;\n  --primary-foreground: #fffbe6;\n  --secondary: #f7c873;\n  --secondary-foreground: #1a2238;\n  --muted: #e5e5df;\n  --muted-foreground: #3a5ba0;\n  --accent: #6ea3c1;\n  --accent-foreground: #fffbe6;\n  --destructive: #2d1e2f;\n  --destructive-foreground: #fffbe6;\n  --border: #b0b8c1;\n  --input: #6ea3c1;\n  --ring: #f7c873;\n  --chart-1: #3a5ba0;\n  --chart-2: #f7c873;\n  --chart-3: #6ea3c1;\n  --chart-4: #b0b8c1;\n  --chart-5: #2d1e2f;\n  --sidebar: #e3eaf2;\n  --sidebar-foreground: #1a2238;\n  --sidebar-primary: #3a5ba0;\n  --sidebar-primary-foreground: #fffbe6;\n  --sidebar-accent: #f7c873;\n  --sidebar-accent-foreground: #1a2238;\n  --sidebar-border: #b0b8c1;\n  --sidebar-ring: #f7c873;\n  --font-sans: Libre Baskerville, serif;\n  --radius: 0.5rem;\n}\n\n.dark {\n  --background: #181a24;\n  --foreground: #e6eaf3;\n  --card: #23243a;\n  --card-foreground: #e6eaf3;\n  --popover: #23243a;\n  --popover-foreground: #ffe066;\n  --primary: #3a5ba0;\n  --primary-foreground: #ffe066;\n  --secondary: #ffe066;\n  --secondary-foreground: #23243a;\n  --muted: #1d1e2f;\n  --muted-foreground: #7a88a1;\n  --accent: #bccdf0;\n  --accent-foreground: #181a24;\n  --destructive: #a04a6c;\n  --destructive-foreground: #ffe066;\n  --border: #2d2e3e;\n  --input: #3a5ba0;\n  --ring: #ffe066;\n  --chart-1: #3a5ba0;\n  --chart-2: #ffe066;\n  --chart-3: #6ea3c1;\n  --chart-4: #7a88a1;\n  --chart-5: #a04a6c;\n  --sidebar: #23243a;\n  --sidebar-foreground: #e6eaf3;\n  --sidebar-primary: #3a5ba0;\n  --sidebar-primary-foreground: #ffe066;\n  --sidebar-accent: #ffe066;\n  --sidebar-accent-foreground: #23243a;\n  --sidebar-border: #2d2e3e;\n  --sidebar-ring: #ffe066;\n  --radius: 0.5rem;\n}\n\n@theme inline {\n  --color-background: var(--background);\n  --color-foreground: var(--foreground);\n  --color-card: var(--card);\n  --color-card-foreground: var(--card-foreground);\n  --color-popover: var(--popover);\n  --color-popover-foreground: var(--popover-foreground);\n  --color-primary: var(--primary);\n  --color-primary-foreground: var(--primary-foreground);\n  --color-secondary: var(--secondary);\n  --color-secondary-foreground: var(--secondary-foreground);\n  --color-muted: var(--muted);\n  --color-muted-foreground: var(--muted-foreground);\n  --color-accent: var(--accent);\n  --color-accent-foreground: var(--accent-foreground);\n  --color-destructive: var(--destructive);\n  --color-destructive-foreground: var(--destructive-foreground);\n  --color-border: var(--border);\n  --color-input: var(--input);\n  --color-ring: var(--ring);\n  --color-chart-1: var(--chart-1);\n  --color-chart-2: var(--chart-2);\n  --color-chart-3: var(--chart-3);\n  --color-chart-4: var(--chart-4);\n  --color-chart-5: var(--chart-5);\n  --color-sidebar: var(--sidebar);\n  --color-sidebar-foreground: var(--sidebar-foreground);\n  --color-sidebar-primary: var(--sidebar-primary);\n  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);\n  --color-sidebar-accent: var(--sidebar-accent);\n  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);\n  --color-sidebar-border: var(--sidebar-border);\n  --color-sidebar-ring: var(--sidebar-ring);\n  --radius-sm: calc(var(--radius) - 4px);\n  --radius-md: calc(var(--radius) - 2px);\n  --radius-lg: var(--radius);\n  --radius-xl: calc(var(--radius) + 4px);\n}\n\n@layer base {\n  * {\n    @apply border-border outline-ring/50;\n  }\n  body {\n    @apply bg-background text-foreground;\n  }\n}\n"
  },
  {
    "id": "neo-brutalism",
    "label": "Neo Brutalism",
    "css": "/* Neo Brutalism — copied from https://tweakcn.com (Tailwind v4 / oklch export shape). */\n/* Only CSS custom-property declarations matter; selectors are shown for realism. */\n\n@import \"tailwindcss\";\n\n@custom-variant dark (&:is(.dark *));\n\n:root {\n  --background: #ffffff;\n  --foreground: #000000;\n  --card: #ffffff;\n  --card-foreground: #000000;\n  --popover: #ffffff;\n  --popover-foreground: #000000;\n  --primary: #ff3333;\n  --primary-foreground: #ffffff;\n  --secondary: #ffff00;\n  --secondary-foreground: #000000;\n  --muted: #f0f0f0;\n  --muted-foreground: #333333;\n  --accent: #0066ff;\n  --accent-foreground: #ffffff;\n  --destructive: #000000;\n  --destructive-foreground: #ffffff;\n  --border: #000000;\n  --input: #000000;\n  --ring: #ff3333;\n  --chart-1: #ff3333;\n  --chart-2: #ffff00;\n  --chart-3: #0066ff;\n  --chart-4: #00cc00;\n  --chart-5: #cc00cc;\n  --radius: 0px;\n  --sidebar: #f0f0f0;\n  --sidebar-foreground: #000000;\n  --sidebar-primary: #ff3333;\n  --sidebar-primary-foreground: #ffffff;\n  --sidebar-accent: #0066ff;\n  --sidebar-accent-foreground: #ffffff;\n  --sidebar-border: #000000;\n  --sidebar-ring: #ff3333;\n  --font-sans: DM Sans, sans-serif;\n  --font-mono: Space Mono, monospace;\n  --shadow-color: hsl(0 0% 0%);\n  --shadow-opacity: 1;\n  --shadow-blur: 0px;\n  --shadow-spread: 0px;\n  --shadow-offset-x: 4px;\n  --shadow-offset-y: 4px;\n}\n\n.dark {\n  --background: #000000;\n  --foreground: #ffffff;\n  --card: #333333;\n  --card-foreground: #ffffff;\n  --popover: #333333;\n  --popover-foreground: #ffffff;\n  --primary: #ff6666;\n  --primary-foreground: #000000;\n  --secondary: #ffff33;\n  --secondary-foreground: #000000;\n  --muted: #1a1a1a;\n  --muted-foreground: #cccccc;\n  --accent: #3399ff;\n  --accent-foreground: #000000;\n  --destructive: #ffffff;\n  --destructive-foreground: #000000;\n  --border: #ffffff;\n  --input: #ffffff;\n  --ring: #ff6666;\n  --chart-1: #ff6666;\n  --chart-2: #ffff33;\n  --chart-3: #3399ff;\n  --chart-4: #33cc33;\n  --chart-5: #cc33cc;\n  --radius: 0px;\n  --sidebar: #000000;\n  --sidebar-foreground: #ffffff;\n  --sidebar-primary: #ff6666;\n  --sidebar-primary-foreground: #000000;\n  --sidebar-accent: #3399ff;\n  --sidebar-accent-foreground: #000000;\n  --sidebar-border: #ffffff;\n  --sidebar-ring: #ff6666;\n}\n\n@theme inline {\n  --color-background: var(--background);\n  --color-foreground: var(--foreground);\n  --color-card: var(--card);\n  --color-card-foreground: var(--card-foreground);\n  --color-popover: var(--popover);\n  --color-popover-foreground: var(--popover-foreground);\n  --color-primary: var(--primary);\n  --color-primary-foreground: var(--primary-foreground);\n  --color-secondary: var(--secondary);\n  --color-secondary-foreground: var(--secondary-foreground);\n  --color-muted: var(--muted);\n  --color-muted-foreground: var(--muted-foreground);\n  --color-accent: var(--accent);\n  --color-accent-foreground: var(--accent-foreground);\n  --color-destructive: var(--destructive);\n  --color-destructive-foreground: var(--destructive-foreground);\n  --color-border: var(--border);\n  --color-input: var(--input);\n  --color-ring: var(--ring);\n  --color-chart-1: var(--chart-1);\n  --color-chart-2: var(--chart-2);\n  --color-chart-3: var(--chart-3);\n  --color-chart-4: var(--chart-4);\n  --color-chart-5: var(--chart-5);\n  --color-sidebar: var(--sidebar);\n  --color-sidebar-foreground: var(--sidebar-foreground);\n  --color-sidebar-primary: var(--sidebar-primary);\n  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);\n  --color-sidebar-accent: var(--sidebar-accent);\n  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);\n  --color-sidebar-border: var(--sidebar-border);\n  --color-sidebar-ring: var(--sidebar-ring);\n  --radius-sm: calc(var(--radius) - 4px);\n  --radius-md: calc(var(--radius) - 2px);\n  --radius-lg: var(--radius);\n  --radius-xl: calc(var(--radius) + 4px);\n}\n\n@layer base {\n  * {\n    @apply border-border outline-ring/50;\n  }\n  body {\n    @apply bg-background text-foreground;\n  }\n}\n"
  },
  {
    "id": "mono",
    "label": "Mono",
    "css": "/* Mono — copied from https://tweakcn.com (Tailwind v4 / oklch export shape). */\n/* Only CSS custom-property declarations matter; selectors are shown for realism. */\n\n@import \"tailwindcss\";\n\n@custom-variant dark (&:is(.dark *));\n\n:root {\n  --background: #ffffff;\n  --foreground: #0a0a0a;\n  --card: #ffffff;\n  --card-foreground: #0a0a0a;\n  --popover: #ffffff;\n  --popover-foreground: #0a0a0a;\n  --primary: #737373;\n  --primary-foreground: #fafafa;\n  --secondary: #f5f5f5;\n  --secondary-foreground: #171717;\n  --muted: #f5f5f5;\n  --muted-foreground: #717171;\n  --accent: #f5f5f5;\n  --accent-foreground: #171717;\n  --destructive: #e7000b;\n  --destructive-foreground: #f5f5f5;\n  --border: #e5e5e5;\n  --input: #e5e5e5;\n  --ring: #a1a1a1;\n  --chart-1: #737373;\n  --chart-2: #737373;\n  --chart-3: #737373;\n  --chart-4: #737373;\n  --chart-5: #737373;\n  --sidebar: #fafafa;\n  --sidebar-foreground: #0a0a0a;\n  --sidebar-primary: #171717;\n  --sidebar-primary-foreground: #fafafa;\n  --sidebar-accent: #f5f5f5;\n  --sidebar-accent-foreground: #171717;\n  --sidebar-border: #e5e5e5;\n  --sidebar-ring: #a1a1a1;\n  --font-sans: Geist Mono, monospace;\n  --font-serif: Geist Mono, monospace;\n  --font-mono: Geist Mono, monospace;\n  --radius: 0rem;\n  --shadow-color: hsl(0 0% 0%);\n  --shadow-opacity: 0;\n  --shadow-blur: 0px;\n  --shadow-spread: 0px;\n  --shadow-offset-x: 0px;\n  --shadow-offset-y: 1px;\n}\n\n.dark {\n  --background: #0a0a0a;\n  --foreground: #fafafa;\n  --card: #191919;\n  --card-foreground: #fafafa;\n  --popover: #262626;\n  --popover-foreground: #fafafa;\n  --primary: #737373;\n  --primary-foreground: #fafafa;\n  --secondary: #262626;\n  --secondary-foreground: #fafafa;\n  --muted: #262626;\n  --muted-foreground: #a1a1a1;\n  --accent: #404040;\n  --accent-foreground: #fafafa;\n  --destructive: #ff6467;\n  --destructive-foreground: #262626;\n  --border: #383838;\n  --input: #525252;\n  --ring: #737373;\n  --chart-1: #737373;\n  --chart-2: #737373;\n  --chart-3: #737373;\n  --chart-4: #737373;\n  --chart-5: #737373;\n  --sidebar: #171717;\n  --sidebar-foreground: #fafafa;\n  --sidebar-primary: #fafafa;\n  --sidebar-primary-foreground: #171717;\n  --sidebar-accent: #262626;\n  --sidebar-accent-foreground: #fafafa;\n  --sidebar-border: #ffffff;\n  --sidebar-ring: #525252;\n}\n\n@theme inline {\n  --color-background: var(--background);\n  --color-foreground: var(--foreground);\n  --color-card: var(--card);\n  --color-card-foreground: var(--card-foreground);\n  --color-popover: var(--popover);\n  --color-popover-foreground: var(--popover-foreground);\n  --color-primary: var(--primary);\n  --color-primary-foreground: var(--primary-foreground);\n  --color-secondary: var(--secondary);\n  --color-secondary-foreground: var(--secondary-foreground);\n  --color-muted: var(--muted);\n  --color-muted-foreground: var(--muted-foreground);\n  --color-accent: var(--accent);\n  --color-accent-foreground: var(--accent-foreground);\n  --color-destructive: var(--destructive);\n  --color-destructive-foreground: var(--destructive-foreground);\n  --color-border: var(--border);\n  --color-input: var(--input);\n  --color-ring: var(--ring);\n  --color-chart-1: var(--chart-1);\n  --color-chart-2: var(--chart-2);\n  --color-chart-3: var(--chart-3);\n  --color-chart-4: var(--chart-4);\n  --color-chart-5: var(--chart-5);\n  --color-sidebar: var(--sidebar);\n  --color-sidebar-foreground: var(--sidebar-foreground);\n  --color-sidebar-primary: var(--sidebar-primary);\n  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);\n  --color-sidebar-accent: var(--sidebar-accent);\n  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);\n  --color-sidebar-border: var(--sidebar-border);\n  --color-sidebar-ring: var(--sidebar-ring);\n  --radius-sm: calc(var(--radius) - 4px);\n  --radius-md: calc(var(--radius) - 2px);\n  --radius-lg: var(--radius);\n  --radius-xl: calc(var(--radius) + 4px);\n}\n\n@layer base {\n  * {\n    @apply border-border outline-ring/50;\n  }\n  body {\n    @apply bg-background text-foreground;\n  }\n}\n"
  },
  {
    "id": "candyland",
    "label": "Candyland",
    "css": "/* Candyland — copied from https://tweakcn.com (Tailwind v4 / oklch export shape). */\n/* Only CSS custom-property declarations matter; selectors are shown for realism. */\n\n@import \"tailwindcss\";\n\n@custom-variant dark (&:is(.dark *));\n\n:root {\n  --background: #f7f9fa;\n  --foreground: #333333;\n  --card: #ffffff;\n  --card-foreground: #333333;\n  --popover: #ffffff;\n  --popover-foreground: #333333;\n  --primary: #ffc0cb;\n  --primary-foreground: #000000;\n  --secondary: #87ceeb;\n  --secondary-foreground: #000000;\n  --muted: #ddd9c4;\n  --muted-foreground: #6e6e6e;\n  --accent: #ffff00;\n  --accent-foreground: #000000;\n  --destructive: #ef4444;\n  --destructive-foreground: #ffffff;\n  --border: #d4d4d4;\n  --input: #d4d4d4;\n  --ring: #ffc0cb;\n  --chart-1: #ffc0cb;\n  --chart-2: #87ceeb;\n  --chart-3: #ffff00;\n  --chart-4: #ff99cc;\n  --chart-5: #33cc33;\n  --radius: 0.5rem;\n  --sidebar: #f7f9fa;\n  --sidebar-foreground: #333333;\n  --sidebar-primary: #ffc0cb;\n  --sidebar-primary-foreground: #000000;\n  --sidebar-accent: #ffff00;\n  --sidebar-accent-foreground: #000000;\n  --sidebar-border: #d4d4d4;\n  --sidebar-ring: #ffc0cb;\n  --font-sans: Poppins, sans-serif;\n  --font-mono: Roboto Mono, monospace;\n}\n\n.dark {\n  --background: #1a1d23;\n  --foreground: #e5e5e5;\n  --card: #2f3436;\n  --card-foreground: #e5e5e5;\n  --popover: #2f3436;\n  --popover-foreground: #e5e5e5;\n  --primary: #ff99cc;\n  --primary-foreground: #000000;\n  --secondary: #33cc33;\n  --secondary-foreground: #000000;\n  --muted: #444444;\n  --muted-foreground: #a3a3a3;\n  --accent: #87ceeb;\n  --accent-foreground: #000000;\n  --destructive: #ef4444;\n  --destructive-foreground: #ffffff;\n  --border: #444444;\n  --input: #444444;\n  --ring: #ff99cc;\n  --chart-1: #ff99cc;\n  --chart-2: #33cc33;\n  --chart-3: #87ceeb;\n  --chart-4: #ffff00;\n  --chart-5: #ffcc00;\n  --radius: 0.5rem;\n  --sidebar: #1a1d23;\n  --sidebar-foreground: #e5e5e5;\n  --sidebar-primary: #ff99cc;\n  --sidebar-primary-foreground: #000000;\n  --sidebar-accent: #87ceeb;\n  --sidebar-accent-foreground: #000000;\n  --sidebar-border: #444444;\n  --sidebar-ring: #ff99cc;\n}\n\n@theme inline {\n  --color-background: var(--background);\n  --color-foreground: var(--foreground);\n  --color-card: var(--card);\n  --color-card-foreground: var(--card-foreground);\n  --color-popover: var(--popover);\n  --color-popover-foreground: var(--popover-foreground);\n  --color-primary: var(--primary);\n  --color-primary-foreground: var(--primary-foreground);\n  --color-secondary: var(--secondary);\n  --color-secondary-foreground: var(--secondary-foreground);\n  --color-muted: var(--muted);\n  --color-muted-foreground: var(--muted-foreground);\n  --color-accent: var(--accent);\n  --color-accent-foreground: var(--accent-foreground);\n  --color-destructive: var(--destructive);\n  --color-destructive-foreground: var(--destructive-foreground);\n  --color-border: var(--border);\n  --color-input: var(--input);\n  --color-ring: var(--ring);\n  --color-chart-1: var(--chart-1);\n  --color-chart-2: var(--chart-2);\n  --color-chart-3: var(--chart-3);\n  --color-chart-4: var(--chart-4);\n  --color-chart-5: var(--chart-5);\n  --color-sidebar: var(--sidebar);\n  --color-sidebar-foreground: var(--sidebar-foreground);\n  --color-sidebar-primary: var(--sidebar-primary);\n  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);\n  --color-sidebar-accent: var(--sidebar-accent);\n  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);\n  --color-sidebar-border: var(--sidebar-border);\n  --color-sidebar-ring: var(--sidebar-ring);\n  --radius-sm: calc(var(--radius) - 4px);\n  --radius-md: calc(var(--radius) - 2px);\n  --radius-lg: var(--radius);\n  --radius-xl: calc(var(--radius) + 4px);\n}\n\n@layer base {\n  * {\n    @apply border-border outline-ring/50;\n  }\n  body {\n    @apply bg-background text-foreground;\n  }\n}\n"
  },
  {
    "id": "modern-minimal",
    "label": "Modern Minimal",
    "css": "/* Modern Minimal — copied from https://tweakcn.com (Tailwind v4 / oklch export shape). */\n/* Only CSS custom-property declarations matter; selectors are shown for realism. */\n\n@import \"tailwindcss\";\n\n@custom-variant dark (&:is(.dark *));\n\n:root {\n  --background: #ffffff;\n  --foreground: #333333;\n  --card: #ffffff;\n  --card-foreground: #333333;\n  --popover: #ffffff;\n  --popover-foreground: #333333;\n  --primary: #3b82f6;\n  --primary-foreground: #ffffff;\n  --secondary: #f3f4f6;\n  --secondary-foreground: #4b5563;\n  --muted: #f9fafb;\n  --muted-foreground: #6b7280;\n  --accent: #e0f2fe;\n  --accent-foreground: #1e3a8a;\n  --destructive: #ef4444;\n  --destructive-foreground: #ffffff;\n  --border: #e5e7eb;\n  --input: #e5e7eb;\n  --ring: #3b82f6;\n  --chart-1: #3b82f6;\n  --chart-2: #2563eb;\n  --chart-3: #1d4ed8;\n  --chart-4: #1e40af;\n  --chart-5: #1e3a8a;\n  --radius: 0.375rem;\n  --sidebar: #f9fafb;\n  --sidebar-foreground: #333333;\n  --sidebar-primary: #3b82f6;\n  --sidebar-primary-foreground: #ffffff;\n  --sidebar-accent: #e0f2fe;\n  --sidebar-accent-foreground: #1e3a8a;\n  --sidebar-border: #e5e7eb;\n  --sidebar-ring: #3b82f6;\n  --font-sans: Inter, sans-serif;\n  --font-serif: Source Serif 4, serif;\n  --font-mono: JetBrains Mono, monospace;\n}\n\n.dark {\n  --background: #171717;\n  --foreground: #e5e5e5;\n  --card: #262626;\n  --card-foreground: #e5e5e5;\n  --popover: #262626;\n  --popover-foreground: #e5e5e5;\n  --primary: #3b82f6;\n  --primary-foreground: #ffffff;\n  --secondary: #262626;\n  --secondary-foreground: #e5e5e5;\n  --muted: #1f1f1f;\n  --muted-foreground: #a3a3a3;\n  --accent: #1e3a8a;\n  --accent-foreground: #bfdbfe;\n  --destructive: #ef4444;\n  --destructive-foreground: #ffffff;\n  --border: #404040;\n  --input: #404040;\n  --ring: #3b82f6;\n  --chart-1: #60a5fa;\n  --chart-2: #3b82f6;\n  --chart-3: #2563eb;\n  --chart-4: #1d4ed8;\n  --chart-5: #1e40af;\n  --radius: 0.375rem;\n  --sidebar: #171717;\n  --sidebar-foreground: #e5e5e5;\n  --sidebar-primary: #3b82f6;\n  --sidebar-primary-foreground: #ffffff;\n  --sidebar-accent: #1e3a8a;\n  --sidebar-accent-foreground: #bfdbfe;\n  --sidebar-border: #404040;\n  --sidebar-ring: #3b82f6;\n}\n\n@theme inline {\n  --color-background: var(--background);\n  --color-foreground: var(--foreground);\n  --color-card: var(--card);\n  --color-card-foreground: var(--card-foreground);\n  --color-popover: var(--popover);\n  --color-popover-foreground: var(--popover-foreground);\n  --color-primary: var(--primary);\n  --color-primary-foreground: var(--primary-foreground);\n  --color-secondary: var(--secondary);\n  --color-secondary-foreground: var(--secondary-foreground);\n  --color-muted: var(--muted);\n  --color-muted-foreground: var(--muted-foreground);\n  --color-accent: var(--accent);\n  --color-accent-foreground: var(--accent-foreground);\n  --color-destructive: var(--destructive);\n  --color-destructive-foreground: var(--destructive-foreground);\n  --color-border: var(--border);\n  --color-input: var(--input);\n  --color-ring: var(--ring);\n  --color-chart-1: var(--chart-1);\n  --color-chart-2: var(--chart-2);\n  --color-chart-3: var(--chart-3);\n  --color-chart-4: var(--chart-4);\n  --color-chart-5: var(--chart-5);\n  --color-sidebar: var(--sidebar);\n  --color-sidebar-foreground: var(--sidebar-foreground);\n  --color-sidebar-primary: var(--sidebar-primary);\n  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);\n  --color-sidebar-accent: var(--sidebar-accent);\n  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);\n  --color-sidebar-border: var(--sidebar-border);\n  --color-sidebar-ring: var(--sidebar-ring);\n  --radius-sm: calc(var(--radius) - 4px);\n  --radius-md: calc(var(--radius) - 2px);\n  --radius-lg: var(--radius);\n  --radius-xl: calc(var(--radius) + 4px);\n}\n\n@layer base {\n  * {\n    @apply border-border outline-ring/50;\n  }\n  body {\n    @apply bg-background text-foreground;\n  }\n}\n"
  },
  {
    "id": "violet-bloom",
    "label": "Violet Bloom",
    "css": "/* Violet Bloom — copied from https://tweakcn.com (Tailwind v4 / oklch export shape). */\n/* Only CSS custom-property declarations matter; selectors are shown for realism. */\n\n@import \"tailwindcss\";\n\n@custom-variant dark (&:is(.dark *));\n\n:root {\n  --background: #fdfdfd;\n  --foreground: #000000;\n  --card: #fdfdfd;\n  --card-foreground: #000000;\n  --popover: #fcfcfc;\n  --popover-foreground: #000000;\n  --primary: #7033ff;\n  --primary-foreground: #ffffff;\n  --secondary: #edf0f4;\n  --secondary-foreground: #080808;\n  --muted: #f5f5f5;\n  --muted-foreground: #525252;\n  --accent: #e2ebff;\n  --accent-foreground: #1e69dc;\n  --destructive: #e54b4f;\n  --destructive-foreground: #ffffff;\n  --border: #e7e7ee;\n  --input: #ebebeb;\n  --ring: #000000;\n  --chart-1: #4ac885;\n  --chart-2: #7033ff;\n  --chart-3: #fd822b;\n  --chart-4: #3276e4;\n  --chart-5: #747474;\n  --sidebar: #f5f8fb;\n  --sidebar-foreground: #000000;\n  --sidebar-primary: #000000;\n  --sidebar-primary-foreground: #ffffff;\n  --sidebar-accent: #ebebeb;\n  --sidebar-accent-foreground: #000000;\n  --sidebar-border: #ebebeb;\n  --sidebar-ring: #000000;\n  --font-sans: Plus Jakarta Sans, sans-serif;\n  --font-serif: Lora, serif;\n  --font-mono: IBM Plex Mono, monospace;\n  --radius: 1.4rem;\n  --shadow-color: hsl(0 0% 0%);\n  --shadow-opacity: 0.16;\n  --shadow-blur: 3px;\n  --shadow-spread: 0px;\n  --shadow-offset-x: 0px;\n  --shadow-offset-y: 2px;\n  --letter-spacing: -0.025em;\n  --spacing: 0.27rem;\n}\n\n.dark {\n  --background: #1a1b1e;\n  --foreground: #f0f0f0;\n  --card: #222327;\n  --card-foreground: #f0f0f0;\n  --popover: #222327;\n  --popover-foreground: #f0f0f0;\n  --primary: #8c5cff;\n  --primary-foreground: #ffffff;\n  --secondary: #2a2c33;\n  --secondary-foreground: #f0f0f0;\n  --muted: #2a2c33;\n  --muted-foreground: #a0a0a0;\n  --accent: #1e293b;\n  --accent-foreground: #79c0ff;\n  --destructive: #f87171;\n  --destructive-foreground: #ffffff;\n  --border: #33353a;\n  --input: #33353a;\n  --ring: #8c5cff;\n  --chart-1: #4ade80;\n  --chart-2: #8c5cff;\n  --chart-3: #fca5a5;\n  --chart-4: #5993f4;\n  --chart-5: #a0a0a0;\n  --sidebar: #161618;\n  --sidebar-foreground: #f0f0f0;\n  --sidebar-primary: #8c5cff;\n  --sidebar-primary-foreground: #ffffff;\n  --sidebar-accent: #2a2c33;\n  --sidebar-accent-foreground: #8c5cff;\n  --sidebar-border: #33353a;\n  --sidebar-ring: #8c5cff;\n  --font-sans: Plus Jakarta Sans, sans-serif;\n  --font-serif: Lora, serif;\n  --font-mono: IBM Plex Mono, monospace;\n  --radius: 1.4rem;\n  --shadow-color: hsl(0 0% 0%);\n  --shadow-opacity: 0.16;\n  --shadow-blur: 3px;\n  --shadow-spread: 0px;\n  --shadow-offset-x: 0px;\n  --shadow-offset-y: 2px;\n  --letter-spacing: -0.025em;\n  --spacing: 0.27rem;\n}\n\n@theme inline {\n  --color-background: var(--background);\n  --color-foreground: var(--foreground);\n  --color-card: var(--card);\n  --color-card-foreground: var(--card-foreground);\n  --color-popover: var(--popover);\n  --color-popover-foreground: var(--popover-foreground);\n  --color-primary: var(--primary);\n  --color-primary-foreground: var(--primary-foreground);\n  --color-secondary: var(--secondary);\n  --color-secondary-foreground: var(--secondary-foreground);\n  --color-muted: var(--muted);\n  --color-muted-foreground: var(--muted-foreground);\n  --color-accent: var(--accent);\n  --color-accent-foreground: var(--accent-foreground);\n  --color-destructive: var(--destructive);\n  --color-destructive-foreground: var(--destructive-foreground);\n  --color-border: var(--border);\n  --color-input: var(--input);\n  --color-ring: var(--ring);\n  --color-chart-1: var(--chart-1);\n  --color-chart-2: var(--chart-2);\n  --color-chart-3: var(--chart-3);\n  --color-chart-4: var(--chart-4);\n  --color-chart-5: var(--chart-5);\n  --color-sidebar: var(--sidebar);\n  --color-sidebar-foreground: var(--sidebar-foreground);\n  --color-sidebar-primary: var(--sidebar-primary);\n  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);\n  --color-sidebar-accent: var(--sidebar-accent);\n  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);\n  --color-sidebar-border: var(--sidebar-border);\n  --color-sidebar-ring: var(--sidebar-ring);\n  --color-letter-spacing: var(--letter-spacing);\n  --radius-sm: calc(var(--radius) - 4px);\n  --radius-md: calc(var(--radius) - 2px);\n  --radius-lg: var(--radius);\n  --radius-xl: calc(var(--radius) + 4px);\n}\n\n@layer base {\n  * {\n    @apply border-border outline-ring/50;\n  }\n  body {\n    @apply bg-background text-foreground;\n  }\n}\n"
  },
  {
    "id": "twitter",
    "label": "Twitter",
    "css": "/* Twitter — copied from https://tweakcn.com (Tailwind v4 / oklch export shape). */\n/* Only CSS custom-property declarations matter; selectors are shown for realism. */\n\n@import \"tailwindcss\";\n\n@custom-variant dark (&:is(.dark *));\n\n:root {\n  --background: #ffffff;\n  --foreground: #0f1419;\n  --card: #f7f8f8;\n  --card-foreground: #0f1419;\n  --popover: #ffffff;\n  --popover-foreground: #0f1419;\n  --primary: #1e9df1;\n  --primary-foreground: #ffffff;\n  --secondary: #0f1419;\n  --secondary-foreground: #ffffff;\n  --muted: #E5E5E6;\n  --muted-foreground: #0f1419;\n  --accent: #E3ECF6;\n  --accent-foreground: #1e9df1;\n  --destructive: #f4212e;\n  --destructive-foreground: #ffffff;\n  --border: #e1eaef;\n  --input: #f7f9fa;\n  --ring: #1da1f2;\n  --chart-1: #1e9df1;\n  --chart-2: #00b87a;\n  --chart-3: #f7b928;\n  --chart-4: #17bf63;\n  --chart-5: #e0245e;\n  --sidebar: #f7f8f8;\n  --sidebar-foreground: #0f1419;\n  --sidebar-primary: #1e9df1;\n  --sidebar-primary-foreground: #ffffff;\n  --sidebar-accent: #E3ECF6;\n  --sidebar-accent-foreground: #1e9df1;\n  --sidebar-border: #e1e8ed;\n  --sidebar-ring: #1da1f2;\n  --font-sans: Open Sans, sans-serif;\n  --font-serif: Georgia, serif;\n  --font-mono: Menlo, monospace;\n  --radius: 1.3rem;\n  --shadow-color: rgba(29,161,242,0.15);\n  --shadow-opacity: 0;\n  --shadow-blur: 0px;\n  --shadow-spread: 0px;\n  --shadow-offset-x: 0px;\n  --shadow-offset-y: 2px;\n}\n\n.dark {\n  --background: #000000;\n  --foreground: #e7e9ea;\n  --card: #17181c;\n  --card-foreground: #d9d9d9;\n  --popover: #000000;\n  --popover-foreground: #e7e9ea;\n  --primary: #1c9cf0;\n  --primary-foreground: #ffffff;\n  --secondary: #f0f3f4;\n  --secondary-foreground: #0f1419;\n  --muted: #181818;\n  --muted-foreground: #72767a;\n  --accent: #061622;\n  --accent-foreground: #1c9cf0;\n  --destructive: #f4212e;\n  --destructive-foreground: #ffffff;\n  --border: #242628;\n  --input: #22303c;\n  --ring: #1da1f2;\n  --chart-1: #1e9df1;\n  --chart-2: #00b87a;\n  --chart-3: #f7b928;\n  --chart-4: #17bf63;\n  --chart-5: #e0245e;\n  --sidebar: #17181c;\n  --sidebar-foreground: #d9d9d9;\n  --sidebar-primary: #1da1f2;\n  --sidebar-primary-foreground: #ffffff;\n  --sidebar-accent: #061622;\n  --sidebar-accent-foreground: #1c9cf0;\n  --sidebar-border: #38444d;\n  --sidebar-ring: #1da1f2;\n  --shadow-color: rgba(29,161,242,0.25);\n}\n\n@theme inline {\n  --color-background: var(--background);\n  --color-foreground: var(--foreground);\n  --color-card: var(--card);\n  --color-card-foreground: var(--card-foreground);\n  --color-popover: var(--popover);\n  --color-popover-foreground: var(--popover-foreground);\n  --color-primary: var(--primary);\n  --color-primary-foreground: var(--primary-foreground);\n  --color-secondary: var(--secondary);\n  --color-secondary-foreground: var(--secondary-foreground);\n  --color-muted: var(--muted);\n  --color-muted-foreground: var(--muted-foreground);\n  --color-accent: var(--accent);\n  --color-accent-foreground: var(--accent-foreground);\n  --color-destructive: var(--destructive);\n  --color-destructive-foreground: var(--destructive-foreground);\n  --color-border: var(--border);\n  --color-input: var(--input);\n  --color-ring: var(--ring);\n  --color-chart-1: var(--chart-1);\n  --color-chart-2: var(--chart-2);\n  --color-chart-3: var(--chart-3);\n  --color-chart-4: var(--chart-4);\n  --color-chart-5: var(--chart-5);\n  --color-sidebar: var(--sidebar);\n  --color-sidebar-foreground: var(--sidebar-foreground);\n  --color-sidebar-primary: var(--sidebar-primary);\n  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);\n  --color-sidebar-accent: var(--sidebar-accent);\n  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);\n  --color-sidebar-border: var(--sidebar-border);\n  --color-sidebar-ring: var(--sidebar-ring);\n  --radius-sm: calc(var(--radius) - 4px);\n  --radius-md: calc(var(--radius) - 2px);\n  --radius-lg: var(--radius);\n  --radius-xl: calc(var(--radius) + 4px);\n}\n\n@layer base {\n  * {\n    @apply border-border outline-ring/50;\n  }\n  body {\n    @apply bg-background text-foreground;\n  }\n}\n"
  },
  {
    "id": "mocha-mousse",
    "label": "Mocha Mousse",
    "css": "/* Mocha Mousse — copied from https://tweakcn.com (Tailwind v4 / oklch export shape). */\n/* Only CSS custom-property declarations matter; selectors are shown for realism. */\n\n@import \"tailwindcss\";\n\n@custom-variant dark (&:is(.dark *));\n\n:root {\n  --background: #F1F0E5;\n  --foreground: #56453F;\n  --card: #F1F0E5;\n  --card-foreground: #56453F;\n  --popover: #FFFFFF;\n  --popover-foreground: #56453F;\n  --primary: #A37764;\n  --primary-foreground: #FFFFFF;\n  --secondary: #BAAB92;\n  --secondary-foreground: #ffffff;\n  --muted: #E4C7B8;\n  --muted-foreground: #8A655A;\n  --accent: #E4C7B8;\n  --accent-foreground: #56453F;\n  --destructive: #1f1a17;\n  --destructive-foreground: #FFFFFF;\n  --border: #BAAB92;\n  --input: #BAAB92;\n  --ring: #A37764;\n  --chart-1: #A37764;\n  --chart-2: #8A655A;\n  --chart-3: #C39E88;\n  --chart-4: #BAAB92;\n  --chart-5: #A28777;\n  --sidebar: #ebd6cb;\n  --sidebar-foreground: #56453F;\n  --sidebar-primary: #A37764;\n  --sidebar-primary-foreground: #FFFFFF;\n  --sidebar-accent: #C39E88;\n  --sidebar-accent-foreground: #ffffff;\n  --sidebar-border: #A28777;\n  --sidebar-ring: #A37764;\n  --font-sans: DM Sans, sans-serif;\n  --font-serif: Georgia, serif;\n  --font-mono: Menlo, monospace;\n  --radius: 0.5rem;\n  --shadow-color: hsl(20 18% 51% / 0.4);\n  --shadow-opacity: 0.11;\n  --shadow-blur: 0px;\n  --shadow-spread: 0px;\n  --shadow-offset-x: 2px;\n  --shadow-offset-y: 2px;\n}\n\n.dark {\n  --background: #2d2521;\n  --foreground: #F1F0E5;\n  --card: #3c332e;\n  --card-foreground: #F1F0E5;\n  --popover: #3c332e;\n  --popover-foreground: #F1F0E5;\n  --primary: #C39E88;\n  --primary-foreground: #2d2521;\n  --secondary: #8A655A;\n  --secondary-foreground: #F1F0E5;\n  --muted: #56453F;\n  --muted-foreground: #c5aa9b;\n  --accent: #BAAB92;\n  --accent-foreground: #2d2521;\n  --destructive: #E57373;\n  --destructive-foreground: #2d2521;\n  --border: #56453F;\n  --input: #56453F;\n  --ring: #C39E88;\n  --chart-1: #C39E88;\n  --chart-2: #BAAB92;\n  --chart-3: #A37764;\n  --chart-4: #8A655A;\n  --chart-5: #A28777;\n  --sidebar: #1f1a17;\n  --sidebar-foreground: #F1F0E5;\n  --sidebar-primary: #C39E88;\n  --sidebar-primary-foreground: #1f1a17;\n  --sidebar-accent: #BAAB92;\n  --sidebar-accent-foreground: #1f1a17;\n  --sidebar-border: #56453F;\n  --sidebar-ring: #C39E88;\n  --shadow-color: hsl(20 18% 30% / 0.5);\n}\n\n@theme inline {\n  --color-background: var(--background);\n  --color-foreground: var(--foreground);\n  --color-card: var(--card);\n  --color-card-foreground: var(--card-foreground);\n  --color-popover: var(--popover);\n  --color-popover-foreground: var(--popover-foreground);\n  --color-primary: var(--primary);\n  --color-primary-foreground: var(--primary-foreground);\n  --color-secondary: var(--secondary);\n  --color-secondary-foreground: var(--secondary-foreground);\n  --color-muted: var(--muted);\n  --color-muted-foreground: var(--muted-foreground);\n  --color-accent: var(--accent);\n  --color-accent-foreground: var(--accent-foreground);\n  --color-destructive: var(--destructive);\n  --color-destructive-foreground: var(--destructive-foreground);\n  --color-border: var(--border);\n  --color-input: var(--input);\n  --color-ring: var(--ring);\n  --color-chart-1: var(--chart-1);\n  --color-chart-2: var(--chart-2);\n  --color-chart-3: var(--chart-3);\n  --color-chart-4: var(--chart-4);\n  --color-chart-5: var(--chart-5);\n  --color-sidebar: var(--sidebar);\n  --color-sidebar-foreground: var(--sidebar-foreground);\n  --color-sidebar-primary: var(--sidebar-primary);\n  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);\n  --color-sidebar-accent: var(--sidebar-accent);\n  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);\n  --color-sidebar-border: var(--sidebar-border);\n  --color-sidebar-ring: var(--sidebar-ring);\n  --radius-sm: calc(var(--radius) - 4px);\n  --radius-md: calc(var(--radius) - 2px);\n  --radius-lg: var(--radius);\n  --radius-xl: calc(var(--radius) + 4px);\n}\n\n@layer base {\n  * {\n    @apply border-border outline-ring/50;\n  }\n  body {\n    @apply bg-background text-foreground;\n  }\n}\n"
  },
  {
    "id": "bubblegum",
    "label": "Bubblegum",
    "css": "/* Bubblegum — copied from https://tweakcn.com (Tailwind v4 / oklch export shape). */\n/* Only CSS custom-property declarations matter; selectors are shown for realism. */\n\n@import \"tailwindcss\";\n\n@custom-variant dark (&:is(.dark *));\n\n:root {\n  --background: #f6e6ee;\n  --foreground: #5b5b5b;\n  --card: #fdedc9;\n  --card-foreground: #5b5b5b;\n  --popover: #ffffff;\n  --popover-foreground: #5b5b5b;\n  --primary: #d04f99;\n  --primary-foreground: #ffffff;\n  --secondary: #8acfd1;\n  --secondary-foreground: #333333;\n  --muted: #b2e1eb;\n  --muted-foreground: #7a7a7a;\n  --accent: #fbe2a7;\n  --accent-foreground: #333333;\n  --destructive: #f96f70;\n  --destructive-foreground: #ffffff;\n  --border: #d04f99;\n  --input: #e4e4e4;\n  --ring: #e670ab;\n  --chart-1: #e670ab;\n  --chart-2: #84d2e2;\n  --chart-3: #fbe2a7;\n  --chart-4: #f3a0ca;\n  --chart-5: #d7488e;\n  --sidebar: #f8d8ea;\n  --sidebar-foreground: #333333;\n  --sidebar-primary: #ec4899;\n  --sidebar-primary-foreground: #ffffff;\n  --sidebar-accent: #f9a8d4;\n  --sidebar-accent-foreground: #333333;\n  --sidebar-border: #f3e8ff;\n  --sidebar-ring: #ec4899;\n  --font-sans: Poppins, sans-serif;\n  --font-serif: Lora, serif;\n  --font-mono: Fira Code, monospace;\n  --radius: 0.4rem;\n  --shadow-color: hsl(325.78 58.18% 56.86% / 0.5);\n  --shadow-opacity: 1.0;\n  --shadow-blur: 0px;\n  --shadow-spread: 0px;\n  --shadow-offset-x: 3px;\n  --shadow-offset-y: 3px;\n}\n\n.dark {\n  --background: #12242e;\n  --foreground: #f3e3ea;\n  --card: #1c2e38;\n  --card-foreground: #f3e3ea;\n  --popover: #1c2e38;\n  --popover-foreground: #f3e3ea;\n  --primary: #fbe2a7;\n  --primary-foreground: #12242e;\n  --secondary: #e4a2b1;\n  --secondary-foreground: #12242e;\n  --muted: #24272b;\n  --muted-foreground: #e4a2b1;\n  --accent: #c67b96;\n  --accent-foreground: #f3e3ea;\n  --destructive: #e35ea4;\n  --destructive-foreground: #12242e;\n  --border: #324859;\n  --input: #20333d;\n  --ring: #50afb6;\n  --chart-1: #50afb6;\n  --chart-2: #e4a2b1;\n  --chart-3: #c67b96;\n  --chart-4: #175c6c;\n  --chart-5: #24272b;\n  --sidebar: #101f28;\n  --sidebar-foreground: #f3f4f6;\n  --sidebar-primary: #ec4899;\n  --sidebar-primary-foreground: #ffffff;\n  --sidebar-accent: #f9a8d4;\n  --sidebar-accent-foreground: #1f2937;\n  --sidebar-border: #374151;\n  --sidebar-ring: #ec4899;\n  --font-sans: Poppins, sans-serif;\n  --font-serif: Lora, serif;\n  --font-mono: Fira Code, monospace;\n  --shadow-color: #324859;\n}\n\n@theme inline {\n  --color-background: var(--background);\n  --color-foreground: var(--foreground);\n  --color-card: var(--card);\n  --color-card-foreground: var(--card-foreground);\n  --color-popover: var(--popover);\n  --color-popover-foreground: var(--popover-foreground);\n  --color-primary: var(--primary);\n  --color-primary-foreground: var(--primary-foreground);\n  --color-secondary: var(--secondary);\n  --color-secondary-foreground: var(--secondary-foreground);\n  --color-muted: var(--muted);\n  --color-muted-foreground: var(--muted-foreground);\n  --color-accent: var(--accent);\n  --color-accent-foreground: var(--accent-foreground);\n  --color-destructive: var(--destructive);\n  --color-destructive-foreground: var(--destructive-foreground);\n  --color-border: var(--border);\n  --color-input: var(--input);\n  --color-ring: var(--ring);\n  --color-chart-1: var(--chart-1);\n  --color-chart-2: var(--chart-2);\n  --color-chart-3: var(--chart-3);\n  --color-chart-4: var(--chart-4);\n  --color-chart-5: var(--chart-5);\n  --color-sidebar: var(--sidebar);\n  --color-sidebar-foreground: var(--sidebar-foreground);\n  --color-sidebar-primary: var(--sidebar-primary);\n  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);\n  --color-sidebar-accent: var(--sidebar-accent);\n  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);\n  --color-sidebar-border: var(--sidebar-border);\n  --color-sidebar-ring: var(--sidebar-ring);\n  --radius-sm: calc(var(--radius) - 4px);\n  --radius-md: calc(var(--radius) - 2px);\n  --radius-lg: var(--radius);\n  --radius-xl: calc(var(--radius) + 4px);\n}\n\n@layer base {\n  * {\n    @apply border-border outline-ring/50;\n  }\n  body {\n    @apply bg-background text-foreground;\n  }\n}\n"
  },
  {
    "id": "doom-64",
    "label": "Doom 64",
    "css": "/* Doom 64 — copied from https://tweakcn.com (Tailwind v4 / oklch export shape). */\n/* Only CSS custom-property declarations matter; selectors are shown for realism. */\n\n@import \"tailwindcss\";\n\n@custom-variant dark (&:is(.dark *));\n\n:root {\n  --background: #cccccc;\n  --foreground: #1f1f1f;\n  --card: #b0b0b0;\n  --card-foreground: #1f1f1f;\n  --popover: #b0b0b0;\n  --popover-foreground: #1f1f1f;\n  --primary: #b71c1c;\n  --primary-foreground: #ffffff;\n  --secondary: #556b2f;\n  --secondary-foreground: #ffffff;\n  --muted: #b8b8b8;\n  --muted-foreground: #4a4a4a;\n  --accent: #4682b4;\n  --accent-foreground: #ffffff;\n  --destructive: #ff6f00;\n  --destructive-foreground: #000000;\n  --border: #505050;\n  --input: #505050;\n  --ring: #b71c1c;\n  --chart-1: #b71c1c;\n  --chart-2: #556b2f;\n  --chart-3: #4682b4;\n  --chart-4: #ff6f00;\n  --chart-5: #8d6e63;\n  --sidebar: #b0b0b0;\n  --sidebar-foreground: #1f1f1f;\n  --sidebar-primary: #b71c1c;\n  --sidebar-primary-foreground: #ffffff;\n  --sidebar-accent: #4682b4;\n  --sidebar-accent-foreground: #ffffff;\n  --sidebar-border: #505050;\n  --sidebar-ring: #b71c1c;\n  --radius: 0px;\n  --shadow-color: hsl(0 0% 0%);\n  --shadow-opacity: 0.4;\n  --shadow-blur: 4px;\n  --shadow-spread: 0px;\n  --shadow-offset-x: 0px;\n  --shadow-offset-y: 2px;\n  --letter-spacing: 0em;\n  --spacing: 0.25rem;\n}\n\n.dark {\n  --background: #1a1a1a;\n  --foreground: #e0e0e0;\n  --card: #2a2a2a;\n  --card-foreground: #e0e0e0;\n  --popover: #2a2a2a;\n  --popover-foreground: #e0e0e0;\n  --primary: #e53935;\n  --primary-foreground: #ffffff;\n  --secondary: #689f38;\n  --secondary-foreground: #000000;\n  --muted: #252525;\n  --muted-foreground: #a0a0a0;\n  --accent: #64b5f6;\n  --accent-foreground: #000000;\n  --destructive: #ffa000;\n  --destructive-foreground: #000000;\n  --border: #4a4a4a;\n  --input: #4a4a4a;\n  --ring: #e53935;\n  --chart-1: #e53935;\n  --chart-2: #689f38;\n  --chart-3: #64b5f6;\n  --chart-4: #ffa000;\n  --chart-5: #a1887f;\n  --sidebar: #141414;\n  --sidebar-foreground: #e0e0e0;\n  --sidebar-primary: #e53935;\n  --sidebar-primary-foreground: #ffffff;\n  --sidebar-accent: #64b5f6;\n  --sidebar-accent-foreground: #000000;\n  --sidebar-border: #4a4a4a;\n  --sidebar-ring: #e53935;\n  --radius: 0px;\n  --shadow-color: hsl(0 0% 0%);\n  --shadow-opacity: 0.6;\n  --shadow-blur: 5px;\n  --shadow-spread: 0px;\n  --shadow-offset-x: 0px;\n  --shadow-offset-y: 2px;\n  --letter-spacing: 0em;\n  --spacing: 0.25rem;\n}\n\n@theme inline {\n  --color-background: var(--background);\n  --color-foreground: var(--foreground);\n  --color-card: var(--card);\n  --color-card-foreground: var(--card-foreground);\n  --color-popover: var(--popover);\n  --color-popover-foreground: var(--popover-foreground);\n  --color-primary: var(--primary);\n  --color-primary-foreground: var(--primary-foreground);\n  --color-secondary: var(--secondary);\n  --color-secondary-foreground: var(--secondary-foreground);\n  --color-muted: var(--muted);\n  --color-muted-foreground: var(--muted-foreground);\n  --color-accent: var(--accent);\n  --color-accent-foreground: var(--accent-foreground);\n  --color-destructive: var(--destructive);\n  --color-destructive-foreground: var(--destructive-foreground);\n  --color-border: var(--border);\n  --color-input: var(--input);\n  --color-ring: var(--ring);\n  --color-chart-1: var(--chart-1);\n  --color-chart-2: var(--chart-2);\n  --color-chart-3: var(--chart-3);\n  --color-chart-4: var(--chart-4);\n  --color-chart-5: var(--chart-5);\n  --color-sidebar: var(--sidebar);\n  --color-sidebar-foreground: var(--sidebar-foreground);\n  --color-sidebar-primary: var(--sidebar-primary);\n  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);\n  --color-sidebar-accent: var(--sidebar-accent);\n  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);\n  --color-sidebar-border: var(--sidebar-border);\n  --color-sidebar-ring: var(--sidebar-ring);\n  --color-letter-spacing: var(--letter-spacing);\n  --radius-sm: calc(var(--radius) - 4px);\n  --radius-md: calc(var(--radius) - 2px);\n  --radius-lg: var(--radius);\n  --radius-xl: calc(var(--radius) + 4px);\n}\n\n@layer base {\n  * {\n    @apply border-border outline-ring/50;\n  }\n  body {\n    @apply bg-background text-foreground;\n  }\n}\n"
  },
  {
    "id": "graphite",
    "label": "Graphite",
    "css": "/* Graphite — copied from https://tweakcn.com (Tailwind v4 / oklch export shape). */\n/* Only CSS custom-property declarations matter; selectors are shown for realism. */\n\n@import \"tailwindcss\";\n\n@custom-variant dark (&:is(.dark *));\n\n:root {\n  --background: #f0f0f0;\n  --foreground: #333333;\n  --card: #f5f5f5;\n  --card-foreground: #333333;\n  --popover: #f5f5f5;\n  --popover-foreground: #333333;\n  --primary: #606060;\n  --primary-foreground: #ffffff;\n  --secondary: #e0e0e0;\n  --secondary-foreground: #333333;\n  --muted: #d9d9d9;\n  --muted-foreground: #666666;\n  --accent: #c0c0c0;\n  --accent-foreground: #333333;\n  --destructive: #cc3333;\n  --destructive-foreground: #ffffff;\n  --border: #d0d0d0;\n  --input: #e0e0e0;\n  --ring: #606060;\n  --chart-1: #606060;\n  --chart-2: #476666;\n  --chart-3: #909090;\n  --chart-4: #a8a8a8;\n  --chart-5: #c0c0c0;\n  --sidebar: #eaeaea;\n  --sidebar-foreground: #333333;\n  --sidebar-primary: #606060;\n  --sidebar-primary-foreground: #ffffff;\n  --sidebar-accent: #c0c0c0;\n  --sidebar-accent-foreground: #333333;\n  --sidebar-border: #d0d0d0;\n  --sidebar-ring: #606060;\n  --font-sans: Montserrat, sans-serif;\n  --font-serif: Georgia, serif;\n  --font-mono: Fira Code, monospace;\n  --radius: 0.35rem;\n  --shadow-color: hsl(0 0% 20% / 0.1);\n  --shadow-opacity: 0.15;\n  --shadow-blur: 0px;\n  --shadow-spread: 0px;\n  --shadow-offset-x: 0px;\n  --shadow-offset-y: 2px;\n}\n\n.dark {\n  --background: #1a1a1a;\n  --foreground: #d9d9d9;\n  --card: #202020;\n  --card-foreground: #d9d9d9;\n  --popover: #202020;\n  --popover-foreground: #d9d9d9;\n  --primary: #a0a0a0;\n  --primary-foreground: #1a1a1a;\n  --secondary: #303030;\n  --secondary-foreground: #d9d9d9;\n  --muted: #2a2a2a;\n  --muted-foreground: #808080;\n  --accent: #404040;\n  --accent-foreground: #d9d9d9;\n  --destructive: #e06666;\n  --destructive-foreground: #ffffff;\n  --border: #353535;\n  --input: #303030;\n  --ring: #a0a0a0;\n  --chart-1: #a0a0a0;\n  --chart-2: #7e9ca0;\n  --chart-3: #707070;\n  --chart-4: #585858;\n  --chart-5: #404040;\n  --sidebar: #1f1f1f;\n  --sidebar-foreground: #d9d9d9;\n  --sidebar-primary: #a0a0a0;\n  --sidebar-primary-foreground: #1a1a1a;\n  --sidebar-accent: #404040;\n  --sidebar-accent-foreground: #d9d9d9;\n  --sidebar-border: #353535;\n  --sidebar-ring: #a0a0a0;\n  --font-sans: Inter, sans-serif;\n  --font-serif: Georgia, serif;\n  --font-mono: Fira Code, monospace;\n}\n\n@theme inline {\n  --color-background: var(--background);\n  --color-foreground: var(--foreground);\n  --color-card: var(--card);\n  --color-card-foreground: var(--card-foreground);\n  --color-popover: var(--popover);\n  --color-popover-foreground: var(--popover-foreground);\n  --color-primary: var(--primary);\n  --color-primary-foreground: var(--primary-foreground);\n  --color-secondary: var(--secondary);\n  --color-secondary-foreground: var(--secondary-foreground);\n  --color-muted: var(--muted);\n  --color-muted-foreground: var(--muted-foreground);\n  --color-accent: var(--accent);\n  --color-accent-foreground: var(--accent-foreground);\n  --color-destructive: var(--destructive);\n  --color-destructive-foreground: var(--destructive-foreground);\n  --color-border: var(--border);\n  --color-input: var(--input);\n  --color-ring: var(--ring);\n  --color-chart-1: var(--chart-1);\n  --color-chart-2: var(--chart-2);\n  --color-chart-3: var(--chart-3);\n  --color-chart-4: var(--chart-4);\n  --color-chart-5: var(--chart-5);\n  --color-sidebar: var(--sidebar);\n  --color-sidebar-foreground: var(--sidebar-foreground);\n  --color-sidebar-primary: var(--sidebar-primary);\n  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);\n  --color-sidebar-accent: var(--sidebar-accent);\n  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);\n  --color-sidebar-border: var(--sidebar-border);\n  --color-sidebar-ring: var(--sidebar-ring);\n  --radius-sm: calc(var(--radius) - 4px);\n  --radius-md: calc(var(--radius) - 2px);\n  --radius-lg: var(--radius);\n  --radius-xl: calc(var(--radius) + 4px);\n}\n\n@layer base {\n  * {\n    @apply border-border outline-ring/50;\n  }\n  body {\n    @apply bg-background text-foreground;\n  }\n}\n"
  },
  {
    "id": "perpetuity",
    "label": "Perpetuity",
    "css": "/* Perpetuity — copied from https://tweakcn.com (Tailwind v4 / oklch export shape). */\n/* Only CSS custom-property declarations matter; selectors are shown for realism. */\n\n@import \"tailwindcss\";\n\n@custom-variant dark (&:is(.dark *));\n\n:root {\n  --background: #e8f0f0;\n  --foreground: #0a4a55;\n  --card: #f2f7f7;\n  --card-foreground: #0a4a55;\n  --popover: #f2f7f7;\n  --popover-foreground: #0a4a55;\n  --primary: #06858e;\n  --primary-foreground: #ffffff;\n  --secondary: #d9eaea;\n  --secondary-foreground: #0a4a55;\n  --muted: #e0eaea;\n  --muted-foreground: #427a7e;\n  --accent: #c9e5e7;\n  --accent-foreground: #0a4a55;\n  --destructive: #d13838;\n  --destructive-foreground: #ffffff;\n  --border: #cde0e2;\n  --input: #d9eaea;\n  --ring: #06858e;\n  --chart-1: #06858e;\n  --chart-2: #1e9ea6;\n  --chart-3: #37b6be;\n  --chart-4: #5dc7ce;\n  --chart-5: #8ad8dd;\n  --sidebar: #daebed;\n  --sidebar-foreground: #0a4a55;\n  --sidebar-primary: #06858e;\n  --sidebar-primary-foreground: #ffffff;\n  --sidebar-accent: #c9e5e7;\n  --sidebar-accent-foreground: #0a4a55;\n  --sidebar-border: #cde0e2;\n  --sidebar-ring: #06858e;\n  --font-sans: Courier New, monospace;\n  --font-serif: Courier New, monospace;\n  --font-mono: Courier New, monospace;\n  --radius: 0.125rem;\n  --shadow-color: hsl(185 70% 30% / 0.15);\n  --shadow-opacity: 0.15;\n  --shadow-blur: 2px;\n  --shadow-spread: 0px;\n  --shadow-offset-x: 1px;\n  --shadow-offset-y: 1px;\n}\n\n.dark {\n  --background: #0a1a20;\n  --foreground: #4de8e8;\n  --card: #0c2025;\n  --card-foreground: #4de8e8;\n  --popover: #0c2025;\n  --popover-foreground: #4de8e8;\n  --primary: #4de8e8;\n  --primary-foreground: #0a1a20;\n  --secondary: #164955;\n  --secondary-foreground: #4de8e8;\n  --muted: #0f3039;\n  --muted-foreground: #36a5a5;\n  --accent: #164955;\n  --accent-foreground: #4de8e8;\n  --destructive: #e83c3c;\n  --destructive-foreground: #f2f2f2;\n  --border: #164955;\n  --input: #164955;\n  --ring: #4de8e8;\n  --chart-1: #4de8e8;\n  --chart-2: #36a5a5;\n  --chart-3: #2d8a8a;\n  --chart-4: #19595e;\n  --chart-5: #0e383c;\n  --sidebar: #0a1a20;\n  --sidebar-foreground: #4de8e8;\n  --sidebar-primary: #4de8e8;\n  --sidebar-primary-foreground: #0a1a20;\n  --sidebar-accent: #164955;\n  --sidebar-accent-foreground: #4de8e8;\n  --sidebar-border: #164955;\n  --sidebar-ring: #4de8e8;\n  --font-sans: Source Code Pro, monospace;\n  --font-serif: Source Code Pro, monospace;\n  --font-mono: Source Code Pro, monospace;\n  --radius: 0.125rem;\n  --shadow-color: hsl(180 70% 60% / 0.2);\n  --shadow-opacity: 0.2;\n  --shadow-blur: 2px;\n  --shadow-spread: 0px;\n  --shadow-offset-x: 1px;\n  --shadow-offset-y: 1px;\n}\n\n@theme inline {\n  --color-background: var(--background);\n  --color-foreground: var(--foreground);\n  --color-card: var(--card);\n  --color-card-foreground: var(--card-foreground);\n  --color-popover: var(--popover);\n  --color-popover-foreground: var(--popover-foreground);\n  --color-primary: var(--primary);\n  --color-primary-foreground: var(--primary-foreground);\n  --color-secondary: var(--secondary);\n  --color-secondary-foreground: var(--secondary-foreground);\n  --color-muted: var(--muted);\n  --color-muted-foreground: var(--muted-foreground);\n  --color-accent: var(--accent);\n  --color-accent-foreground: var(--accent-foreground);\n  --color-destructive: var(--destructive);\n  --color-destructive-foreground: var(--destructive-foreground);\n  --color-border: var(--border);\n  --color-input: var(--input);\n  --color-ring: var(--ring);\n  --color-chart-1: var(--chart-1);\n  --color-chart-2: var(--chart-2);\n  --color-chart-3: var(--chart-3);\n  --color-chart-4: var(--chart-4);\n  --color-chart-5: var(--chart-5);\n  --color-sidebar: var(--sidebar);\n  --color-sidebar-foreground: var(--sidebar-foreground);\n  --color-sidebar-primary: var(--sidebar-primary);\n  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);\n  --color-sidebar-accent: var(--sidebar-accent);\n  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);\n  --color-sidebar-border: var(--sidebar-border);\n  --color-sidebar-ring: var(--sidebar-ring);\n  --radius-sm: calc(var(--radius) - 4px);\n  --radius-md: calc(var(--radius) - 2px);\n  --radius-lg: var(--radius);\n  --radius-xl: calc(var(--radius) + 4px);\n}\n\n@layer base {\n  * {\n    @apply border-border outline-ring/50;\n  }\n  body {\n    @apply bg-background text-foreground;\n  }\n}\n"
  },
  {
    "id": "kodama-grove",
    "label": "Kodama Grove",
    "css": "/* Kodama Grove — copied from https://tweakcn.com (Tailwind v4 / oklch export shape). */\n/* Only CSS custom-property declarations matter; selectors are shown for realism. */\n\n@import \"tailwindcss\";\n\n@custom-variant dark (&:is(.dark *));\n\n:root {\n  --background: #e4d7b0;\n  --foreground: #5c4b3e;\n  --card: #e7dbbf;\n  --card-foreground: #5c4b3e;\n  --popover: #f3ead2;\n  --popover-foreground: #5c4b3e;\n  --primary: #8d9d4f;\n  --primary-foreground: #fdfbf6;\n  --secondary: #decea0;\n  --secondary-foreground: #5c4b3e;\n  --muted: #decea0;\n  --muted-foreground: #85766a;\n  --accent: #dbc894;\n  --accent-foreground: #5c4b3e;\n  --destructive: #d98b7e;\n  --destructive-foreground: #faf8f2;\n  --border: #b19681;\n  --input: #dbc894;\n  --ring: #9db18c;\n  --chart-1: #9db18c;\n  --chart-2: #8a9f7b;\n  --chart-3: #bac9b4;\n  --chart-4: #71856a;\n  --chart-5: #5e6e58;\n  --sidebar: #e2d1a2;\n  --sidebar-foreground: #5c4b3e;\n  --sidebar-primary: #9db18c;\n  --sidebar-primary-foreground: #fdfbf6;\n  --sidebar-accent: #eae5d9;\n  --sidebar-accent-foreground: #5c4b3e;\n  --sidebar-border: #e5e0d4;\n  --sidebar-ring: #9db18c;\n  --font-sans: Merriweather, serif;\n  --font-serif: Source Serif 4, serif;\n  --font-mono: JetBrains Mono, monospace;\n  --radius: 0.425rem;\n  --shadow-color: hsl(88 22% 35% / 0.15);\n  --shadow-opacity: 0.15;\n  --shadow-blur: 2px;\n  --shadow-spread: 0px;\n  --shadow-offset-x: 3px;\n  --shadow-offset-y: 3px;\n}\n\n.dark {\n  --background: #3a3529;\n  --foreground: #ede4d4;\n  --card: #413c33;\n  --card-foreground: #ede4d4;\n  --popover: #413c33;\n  --popover-foreground: #ede4d4;\n  --primary: #8a9f7b;\n  --primary-foreground: #2a2521;\n  --secondary: #5a5345;\n  --secondary-foreground: #ede4d4;\n  --muted: #4a4439;\n  --muted-foreground: #a8a096;\n  --accent: #a18f5c;\n  --accent-foreground: #2a2521;\n  --destructive: #b5766a;\n  --destructive-foreground: #f0e9db;\n  --border: #5a5345;\n  --input: #5a5345;\n  --ring: #8a9f7b;\n  --chart-1: #8a9f7b;\n  --chart-2: #9db18c;\n  --chart-3: #71856a;\n  --chart-4: #a18f5c;\n  --chart-5: #5e6e58;\n  --sidebar: #3a3529;\n  --sidebar-foreground: #ede4d4;\n  --sidebar-primary: #8a9f7b;\n  --sidebar-primary-foreground: #2a2521;\n  --sidebar-accent: #a18f5c;\n  --sidebar-accent-foreground: #2a2521;\n  --sidebar-border: #5a5345;\n  --sidebar-ring: #8a9f7b;\n}\n\n@theme inline {\n  --color-background: var(--background);\n  --color-foreground: var(--foreground);\n  --color-card: var(--card);\n  --color-card-foreground: var(--card-foreground);\n  --color-popover: var(--popover);\n  --color-popover-foreground: var(--popover-foreground);\n  --color-primary: var(--primary);\n  --color-primary-foreground: var(--primary-foreground);\n  --color-secondary: var(--secondary);\n  --color-secondary-foreground: var(--secondary-foreground);\n  --color-muted: var(--muted);\n  --color-muted-foreground: var(--muted-foreground);\n  --color-accent: var(--accent);\n  --color-accent-foreground: var(--accent-foreground);\n  --color-destructive: var(--destructive);\n  --color-destructive-foreground: var(--destructive-foreground);\n  --color-border: var(--border);\n  --color-input: var(--input);\n  --color-ring: var(--ring);\n  --color-chart-1: var(--chart-1);\n  --color-chart-2: var(--chart-2);\n  --color-chart-3: var(--chart-3);\n  --color-chart-4: var(--chart-4);\n  --color-chart-5: var(--chart-5);\n  --color-sidebar: var(--sidebar);\n  --color-sidebar-foreground: var(--sidebar-foreground);\n  --color-sidebar-primary: var(--sidebar-primary);\n  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);\n  --color-sidebar-accent: var(--sidebar-accent);\n  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);\n  --color-sidebar-border: var(--sidebar-border);\n  --color-sidebar-ring: var(--sidebar-ring);\n  --radius-sm: calc(var(--radius) - 4px);\n  --radius-md: calc(var(--radius) - 2px);\n  --radius-lg: var(--radius);\n  --radius-xl: calc(var(--radius) + 4px);\n}\n\n@layer base {\n  * {\n    @apply border-border outline-ring/50;\n  }\n  body {\n    @apply bg-background text-foreground;\n  }\n}\n"
  },
  {
    "id": "cosmic-night",
    "label": "Cosmic Night",
    "css": "/* Cosmic Night — copied from https://tweakcn.com (Tailwind v4 / oklch export shape). */\n/* Only CSS custom-property declarations matter; selectors are shown for realism. */\n\n@import \"tailwindcss\";\n\n@custom-variant dark (&:is(.dark *));\n\n:root {\n  --background: #f5f5ff;\n  --foreground: #2a2a4a;\n  --card: #ffffff;\n  --card-foreground: #2a2a4a;\n  --popover: #ffffff;\n  --popover-foreground: #2a2a4a;\n  --primary: #6e56cf;\n  --primary-foreground: #ffffff;\n  --secondary: #e4dfff;\n  --secondary-foreground: #4a4080;\n  --muted: #f0f0fa;\n  --muted-foreground: #6c6c8a;\n  --accent: #d8e6ff;\n  --accent-foreground: #2a2a4a;\n  --destructive: #ff5470;\n  --destructive-foreground: #ffffff;\n  --border: #e0e0f0;\n  --input: #e0e0f0;\n  --ring: #6e56cf;\n  --chart-1: #6e56cf;\n  --chart-2: #9e8cfc;\n  --chart-3: #5d5fef;\n  --chart-4: #7c75fa;\n  --chart-5: #4740b3;\n  --radius: 0.5rem;\n  --sidebar: #f0f0fa;\n  --sidebar-foreground: #2a2a4a;\n  --sidebar-primary: #6e56cf;\n  --sidebar-primary-foreground: #ffffff;\n  --sidebar-accent: #d8e6ff;\n  --sidebar-accent-foreground: #2a2a4a;\n  --sidebar-border: #e0e0f0;\n  --sidebar-ring: #6e56cf;\n  --font-sans: Inter, sans-serif;\n  --font-serif: Georgia, serif;\n  --font-mono: JetBrains Mono, monospace;\n  --shadow-color: hsl(240 30% 25%);\n  --shadow-opacity: 0.12;\n  --shadow-blur: 10px;\n  --shadow-spread: 0px;\n  --shadow-offset-x: 0px;\n  --shadow-offset-y: 4px;\n}\n\n.dark {\n  --background: #0f0f1a;\n  --foreground: #e2e2f5;\n  --card: #1a1a2e;\n  --card-foreground: #e2e2f5;\n  --popover: #1a1a2e;\n  --popover-foreground: #e2e2f5;\n  --primary: #a48fff;\n  --primary-foreground: #0f0f1a;\n  --secondary: #2d2b55;\n  --secondary-foreground: #c4c2ff;\n  --muted: #222244;\n  --muted-foreground: #a0a0c0;\n  --accent: #303060;\n  --accent-foreground: #e2e2f5;\n  --destructive: #ff5470;\n  --destructive-foreground: #ffffff;\n  --border: #303052;\n  --input: #303052;\n  --ring: #a48fff;\n  --chart-1: #a48fff;\n  --chart-2: #7986cb;\n  --chart-3: #64b5f6;\n  --chart-4: #4db6ac;\n  --chart-5: #ff79c6;\n  --radius: 0.5rem;\n  --sidebar: #1a1a2e;\n  --sidebar-foreground: #e2e2f5;\n  --sidebar-primary: #a48fff;\n  --sidebar-primary-foreground: #0f0f1a;\n  --sidebar-accent: #303060;\n  --sidebar-accent-foreground: #e2e2f5;\n  --sidebar-border: #303052;\n  --sidebar-ring: #a48fff;\n}\n\n@theme inline {\n  --color-background: var(--background);\n  --color-foreground: var(--foreground);\n  --color-card: var(--card);\n  --color-card-foreground: var(--card-foreground);\n  --color-popover: var(--popover);\n  --color-popover-foreground: var(--popover-foreground);\n  --color-primary: var(--primary);\n  --color-primary-foreground: var(--primary-foreground);\n  --color-secondary: var(--secondary);\n  --color-secondary-foreground: var(--secondary-foreground);\n  --color-muted: var(--muted);\n  --color-muted-foreground: var(--muted-foreground);\n  --color-accent: var(--accent);\n  --color-accent-foreground: var(--accent-foreground);\n  --color-destructive: var(--destructive);\n  --color-destructive-foreground: var(--destructive-foreground);\n  --color-border: var(--border);\n  --color-input: var(--input);\n  --color-ring: var(--ring);\n  --color-chart-1: var(--chart-1);\n  --color-chart-2: var(--chart-2);\n  --color-chart-3: var(--chart-3);\n  --color-chart-4: var(--chart-4);\n  --color-chart-5: var(--chart-5);\n  --color-sidebar: var(--sidebar);\n  --color-sidebar-foreground: var(--sidebar-foreground);\n  --color-sidebar-primary: var(--sidebar-primary);\n  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);\n  --color-sidebar-accent: var(--sidebar-accent);\n  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);\n  --color-sidebar-border: var(--sidebar-border);\n  --color-sidebar-ring: var(--sidebar-ring);\n  --radius-sm: calc(var(--radius) - 4px);\n  --radius-md: calc(var(--radius) - 2px);\n  --radius-lg: var(--radius);\n  --radius-xl: calc(var(--radius) + 4px);\n}\n\n@layer base {\n  * {\n    @apply border-border outline-ring/50;\n  }\n  body {\n    @apply bg-background text-foreground;\n  }\n}\n"
  },
  {
    "id": "tangerine",
    "label": "Tangerine",
    "css": "/* Tangerine — copied from https://tweakcn.com (Tailwind v4 / oklch export shape). */\n/* Only CSS custom-property declarations matter; selectors are shown for realism. */\n\n@import \"tailwindcss\";\n\n@custom-variant dark (&:is(.dark *));\n\n:root {\n  --background: #e8ebed;\n  --foreground: #333333;\n  --card: #ffffff;\n  --card-foreground: #333333;\n  --popover: #ffffff;\n  --popover-foreground: #333333;\n  --primary: #e05d38;\n  --primary-foreground: #ffffff;\n  --secondary: #f3f4f6;\n  --secondary-foreground: #4b5563;\n  --muted: #f9fafb;\n  --muted-foreground: #6b7280;\n  --accent: #d6e4f0;\n  --accent-foreground: #1e3a8a;\n  --destructive: #ef4444;\n  --destructive-foreground: #ffffff;\n  --border: #dcdfe2;\n  --input: #f4f5f7;\n  --ring: #e05d38;\n  --chart-1: #86a7c8;\n  --chart-2: #eea591;\n  --chart-3: #5a7ca6;\n  --chart-4: #466494;\n  --chart-5: #334c82;\n  --sidebar: #dddfe2;\n  --sidebar-foreground: #333333;\n  --sidebar-primary: #e05d38;\n  --sidebar-primary-foreground: #ffffff;\n  --sidebar-accent: #d6e4f0;\n  --sidebar-accent-foreground: #1e3a8a;\n  --sidebar-border: #e5e7eb;\n  --sidebar-ring: #e05d38;\n  --font-sans: Inter, sans-serif;\n  --font-serif: Source Serif 4, serif;\n  --font-mono: JetBrains Mono, monospace;\n  --radius: 0.75rem;\n  --shadow-color: hsl(0 0% 0%);\n  --shadow-opacity: 0.1;\n  --shadow-blur: 3px;\n  --shadow-spread: 0px;\n  --shadow-offset-x: 0px;\n  --shadow-offset-y: 1px;\n}\n\n.dark {\n  --background: #1c2433;\n  --foreground: #e5e5e5;\n  --card: #2a3040;\n  --card-foreground: #e5e5e5;\n  --popover: #262b38;\n  --popover-foreground: #e5e5e5;\n  --primary: #e05d38;\n  --primary-foreground: #ffffff;\n  --secondary: #2a303e;\n  --secondary-foreground: #e5e5e5;\n  --muted: #2a303e;\n  --muted-foreground: #a3a3a3;\n  --accent: #2a3656;\n  --accent-foreground: #bfdbfe;\n  --destructive: #ef4444;\n  --destructive-foreground: #ffffff;\n  --border: #3d4354;\n  --input: #3d4354;\n  --ring: #e05d38;\n  --chart-1: #86a7c8;\n  --chart-2: #e6a08f;\n  --chart-3: #5a7ca6;\n  --chart-4: #466494;\n  --chart-5: #334c82;\n  --sidebar: #2a303f;\n  --sidebar-foreground: #e5e5e5;\n  --sidebar-primary: #e05d38;\n  --sidebar-primary-foreground: #ffffff;\n  --sidebar-accent: #2a3656;\n  --sidebar-accent-foreground: #bfdbfe;\n  --sidebar-border: #3d4354;\n  --sidebar-ring: #e05d38;\n}\n\n@theme inline {\n  --color-background: var(--background);\n  --color-foreground: var(--foreground);\n  --color-card: var(--card);\n  --color-card-foreground: var(--card-foreground);\n  --color-popover: var(--popover);\n  --color-popover-foreground: var(--popover-foreground);\n  --color-primary: var(--primary);\n  --color-primary-foreground: var(--primary-foreground);\n  --color-secondary: var(--secondary);\n  --color-secondary-foreground: var(--secondary-foreground);\n  --color-muted: var(--muted);\n  --color-muted-foreground: var(--muted-foreground);\n  --color-accent: var(--accent);\n  --color-accent-foreground: var(--accent-foreground);\n  --color-destructive: var(--destructive);\n  --color-destructive-foreground: var(--destructive-foreground);\n  --color-border: var(--border);\n  --color-input: var(--input);\n  --color-ring: var(--ring);\n  --color-chart-1: var(--chart-1);\n  --color-chart-2: var(--chart-2);\n  --color-chart-3: var(--chart-3);\n  --color-chart-4: var(--chart-4);\n  --color-chart-5: var(--chart-5);\n  --color-sidebar: var(--sidebar);\n  --color-sidebar-foreground: var(--sidebar-foreground);\n  --color-sidebar-primary: var(--sidebar-primary);\n  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);\n  --color-sidebar-accent: var(--sidebar-accent);\n  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);\n  --color-sidebar-border: var(--sidebar-border);\n  --color-sidebar-ring: var(--sidebar-ring);\n  --radius-sm: calc(var(--radius) - 4px);\n  --radius-md: calc(var(--radius) - 2px);\n  --radius-lg: var(--radius);\n  --radius-xl: calc(var(--radius) + 4px);\n}\n\n@layer base {\n  * {\n    @apply border-border outline-ring/50;\n  }\n  body {\n    @apply bg-background text-foreground;\n  }\n}\n"
  },
  {
    "id": "quantum-rose",
    "label": "Quantum Rose",
    "css": "/* Quantum Rose — copied from https://tweakcn.com (Tailwind v4 / oklch export shape). */\n/* Only CSS custom-property declarations matter; selectors are shown for realism. */\n\n@import \"tailwindcss\";\n\n@custom-variant dark (&:is(.dark *));\n\n:root {\n  --background: #fff0f8;\n  --foreground: #91185c;\n  --card: #fff7fc;\n  --card-foreground: #91185c;\n  --popover: #fff7fc;\n  --popover-foreground: #91185c;\n  --primary: #e6067a;\n  --primary-foreground: #ffffff;\n  --secondary: #ffd6ff;\n  --secondary-foreground: #91185c;\n  --muted: #ffe3f2;\n  --muted-foreground: #c04283;\n  --accent: #ffc1e3;\n  --accent-foreground: #91185c;\n  --destructive: #d13869;\n  --destructive-foreground: #ffffff;\n  --border: #ffc7e6;\n  --input: #ffd6ff;\n  --ring: #e6067a;\n  --chart-1: #e6067a;\n  --chart-2: #c44b97;\n  --chart-3: #9969b6;\n  --chart-4: #7371bf;\n  --chart-5: #5e84ff;\n  --sidebar: #ffedf6;\n  --sidebar-foreground: #91185c;\n  --sidebar-primary: #e6067a;\n  --sidebar-primary-foreground: #ffffff;\n  --sidebar-accent: #ffc1e3;\n  --sidebar-accent-foreground: #91185c;\n  --sidebar-border: #ffddf0;\n  --sidebar-ring: #e6067a;\n  --font-sans: Poppins, sans-serif;\n  --font-serif: Playfair Display, serif;\n  --font-mono: Space Mono, monospace;\n  --radius: 0.5rem;\n  --shadow-color: hsl(330 70% 30% / 0.12);\n  --shadow-opacity: 0.18;\n  --shadow-blur: 0px;\n  --shadow-spread: 0px;\n  --shadow-offset-x: 0px;\n  --shadow-offset-y: 3px;\n}\n\n.dark {\n  --background: #1a0922;\n  --foreground: #ffb3ff;\n  --card: #2a1435;\n  --card-foreground: #ffb3ff;\n  --popover: #2a1435;\n  --popover-foreground: #ffb3ff;\n  --primary: #ff6bef;\n  --primary-foreground: #180518;\n  --secondary: #46204f;\n  --secondary-foreground: #ffb3ff;\n  --muted: #331941;\n  --muted-foreground: #d67ad6;\n  --accent: #5a1f5d;\n  --accent-foreground: #ffb3ff;\n  --destructive: #ff2876;\n  --destructive-foreground: #f9f9f9;\n  --border: #4a1b5f;\n  --input: #46204f;\n  --ring: #ff6bef;\n  --chart-1: #ff6bef;\n  --chart-2: #c359e3;\n  --chart-3: #9161ff;\n  --chart-4: #6f73e2;\n  --chart-5: #547aff;\n  --sidebar: #1c0d25;\n  --sidebar-foreground: #ffb3ff;\n  --sidebar-primary: #ff6bef;\n  --sidebar-primary-foreground: #180518;\n  --sidebar-accent: #5a1f5d;\n  --sidebar-accent-foreground: #ffb3ff;\n  --sidebar-border: #4a1b5f;\n  --sidebar-ring: #ff6bef;\n  --font-sans: Quicksand, sans-serif;\n  --font-serif: Playfair Display, serif;\n  --font-mono: Space Mono, monospace;\n  --shadow-color: hsl(300 80% 50% / 0.25);\n}\n\n@theme inline {\n  --color-background: var(--background);\n  --color-foreground: var(--foreground);\n  --color-card: var(--card);\n  --color-card-foreground: var(--card-foreground);\n  --color-popover: var(--popover);\n  --color-popover-foreground: var(--popover-foreground);\n  --color-primary: var(--primary);\n  --color-primary-foreground: var(--primary-foreground);\n  --color-secondary: var(--secondary);\n  --color-secondary-foreground: var(--secondary-foreground);\n  --color-muted: var(--muted);\n  --color-muted-foreground: var(--muted-foreground);\n  --color-accent: var(--accent);\n  --color-accent-foreground: var(--accent-foreground);\n  --color-destructive: var(--destructive);\n  --color-destructive-foreground: var(--destructive-foreground);\n  --color-border: var(--border);\n  --color-input: var(--input);\n  --color-ring: var(--ring);\n  --color-chart-1: var(--chart-1);\n  --color-chart-2: var(--chart-2);\n  --color-chart-3: var(--chart-3);\n  --color-chart-4: var(--chart-4);\n  --color-chart-5: var(--chart-5);\n  --color-sidebar: var(--sidebar);\n  --color-sidebar-foreground: var(--sidebar-foreground);\n  --color-sidebar-primary: var(--sidebar-primary);\n  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);\n  --color-sidebar-accent: var(--sidebar-accent);\n  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);\n  --color-sidebar-border: var(--sidebar-border);\n  --color-sidebar-ring: var(--sidebar-ring);\n  --radius-sm: calc(var(--radius) - 4px);\n  --radius-md: calc(var(--radius) - 2px);\n  --radius-lg: var(--radius);\n  --radius-xl: calc(var(--radius) + 4px);\n}\n\n@layer base {\n  * {\n    @apply border-border outline-ring/50;\n  }\n  body {\n    @apply bg-background text-foreground;\n  }\n}\n"
  },
  {
    "id": "bold-tech",
    "label": "Bold Tech",
    "css": "/* Bold Tech — copied from https://tweakcn.com (Tailwind v4 / oklch export shape). */\n/* Only CSS custom-property declarations matter; selectors are shown for realism. */\n\n@import \"tailwindcss\";\n\n@custom-variant dark (&:is(.dark *));\n\n:root {\n  --background: #ffffff;\n  --foreground: #312e81;\n  --card: #ffffff;\n  --card-foreground: #312e81;\n  --popover: #ffffff;\n  --popover-foreground: #312e81;\n  --primary: #8b5cf6;\n  --primary-foreground: #ffffff;\n  --secondary: #f3f0ff;\n  --secondary-foreground: #4338ca;\n  --muted: #f5f3ff;\n  --muted-foreground: #7c3aed;\n  --accent: #dbeafe;\n  --accent-foreground: #1e40af;\n  --destructive: #ef4444;\n  --destructive-foreground: #ffffff;\n  --border: #e0e7ff;\n  --input: #e0e7ff;\n  --ring: #8b5cf6;\n  --chart-1: #8b5cf6;\n  --chart-2: #7c3aed;\n  --chart-3: #6d28d9;\n  --chart-4: #5b21b6;\n  --chart-5: #4c1d95;\n  --radius: 0.625rem;\n  --sidebar: #f5f3ff;\n  --sidebar-foreground: #312e81;\n  --sidebar-primary: #8b5cf6;\n  --sidebar-primary-foreground: #ffffff;\n  --sidebar-accent: #dbeafe;\n  --sidebar-accent-foreground: #1e40af;\n  --sidebar-border: #e0e7ff;\n  --sidebar-ring: #8b5cf6;\n  --font-sans: Roboto, sans-serif;\n  --font-serif: Playfair Display, serif;\n  --font-mono: Fira Code, monospace;\n  --shadow-color: hsl(255 86% 66%);\n  --shadow-opacity: 0.2;\n  --shadow-blur: 4px;\n  --shadow-spread: 0px;\n  --shadow-offset-x: 2px;\n  --shadow-offset-y: 2px;\n}\n\n.dark {\n  --background: #0f172a;\n  --foreground: #e0e7ff;\n  --card: #1e1b4b;\n  --card-foreground: #e0e7ff;\n  --popover: #1e1b4b;\n  --popover-foreground: #e0e7ff;\n  --primary: #8b5cf6;\n  --primary-foreground: #ffffff;\n  --secondary: #1e1b4b;\n  --secondary-foreground: #e0e7ff;\n  --muted: #171447;\n  --muted-foreground: #c4b5fd;\n  --accent: #4338ca;\n  --accent-foreground: #e0e7ff;\n  --destructive: #ef4444;\n  --destructive-foreground: #ffffff;\n  --border: #2e1065;\n  --input: #2e1065;\n  --ring: #8b5cf6;\n  --chart-1: #a78bfa;\n  --chart-2: #8b5cf6;\n  --chart-3: #7c3aed;\n  --chart-4: #6d28d9;\n  --chart-5: #5b21b6;\n  --radius: 0.625rem;\n  --sidebar: #0f172a;\n  --sidebar-foreground: #e0e7ff;\n  --sidebar-primary: #8b5cf6;\n  --sidebar-primary-foreground: #ffffff;\n  --sidebar-accent: #4338ca;\n  --sidebar-accent-foreground: #e0e7ff;\n  --sidebar-border: #2e1065;\n  --sidebar-ring: #8b5cf6;\n}\n\n@theme inline {\n  --color-background: var(--background);\n  --color-foreground: var(--foreground);\n  --color-card: var(--card);\n  --color-card-foreground: var(--card-foreground);\n  --color-popover: var(--popover);\n  --color-popover-foreground: var(--popover-foreground);\n  --color-primary: var(--primary);\n  --color-primary-foreground: var(--primary-foreground);\n  --color-secondary: var(--secondary);\n  --color-secondary-foreground: var(--secondary-foreground);\n  --color-muted: var(--muted);\n  --color-muted-foreground: var(--muted-foreground);\n  --color-accent: var(--accent);\n  --color-accent-foreground: var(--accent-foreground);\n  --color-destructive: var(--destructive);\n  --color-destructive-foreground: var(--destructive-foreground);\n  --color-border: var(--border);\n  --color-input: var(--input);\n  --color-ring: var(--ring);\n  --color-chart-1: var(--chart-1);\n  --color-chart-2: var(--chart-2);\n  --color-chart-3: var(--chart-3);\n  --color-chart-4: var(--chart-4);\n  --color-chart-5: var(--chart-5);\n  --color-sidebar: var(--sidebar);\n  --color-sidebar-foreground: var(--sidebar-foreground);\n  --color-sidebar-primary: var(--sidebar-primary);\n  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);\n  --color-sidebar-accent: var(--sidebar-accent);\n  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);\n  --color-sidebar-border: var(--sidebar-border);\n  --color-sidebar-ring: var(--sidebar-ring);\n  --radius-sm: calc(var(--radius) - 4px);\n  --radius-md: calc(var(--radius) - 2px);\n  --radius-lg: var(--radius);\n  --radius-xl: calc(var(--radius) + 4px);\n}\n\n@layer base {\n  * {\n    @apply border-border outline-ring/50;\n  }\n  body {\n    @apply bg-background text-foreground;\n  }\n}\n"
  },
  {
    "id": "elegant-luxury",
    "label": "Elegant Luxury",
    "css": "/* Elegant Luxury — copied from https://tweakcn.com (Tailwind v4 / oklch export shape). */\n/* Only CSS custom-property declarations matter; selectors are shown for realism. */\n\n@import \"tailwindcss\";\n\n@custom-variant dark (&:is(.dark *));\n\n:root {\n  --background: #faf7f5;\n  --foreground: #1a1a1a;\n  --card: #faf7f5;\n  --card-foreground: #1a1a1a;\n  --popover: #faf7f5;\n  --popover-foreground: #1a1a1a;\n  --primary: #9b2c2c;\n  --primary-foreground: #ffffff;\n  --secondary: #fdf2d6;\n  --secondary-foreground: #805500;\n  --muted: #f0ebe8;\n  --muted-foreground: #57534e;\n  --accent: #fef3c7;\n  --accent-foreground: #7f1d1d;\n  --destructive: #991b1b;\n  --destructive-foreground: #ffffff;\n  --border: #f5e8d2;\n  --input: #f5e8d2;\n  --ring: #9b2c2c;\n  --chart-1: #b91c1c;\n  --chart-2: #9b2c2c;\n  --chart-3: #7f1d1d;\n  --chart-4: #b45309;\n  --chart-5: #92400e;\n  --radius: 0.375rem;\n  --sidebar: #f0ebe8;\n  --sidebar-foreground: #1a1a1a;\n  --sidebar-primary: #9b2c2c;\n  --sidebar-primary-foreground: #ffffff;\n  --sidebar-accent: #fef3c7;\n  --sidebar-accent-foreground: #7f1d1d;\n  --sidebar-border: #f5e8d2;\n  --sidebar-ring: #9b2c2c;\n  --font-sans: Poppins, sans-serif;\n  --font-serif: Libre Baskerville, serif;\n  --font-mono: IBM Plex Mono, monospace;\n  --shadow-color: hsl(0 63% 18%);\n  --shadow-opacity: 0.12;\n  --shadow-blur: 16px;\n  --shadow-spread: -2px;\n  --shadow-offset-x: 1px;\n  --shadow-offset-y: 1px;\n}\n\n.dark {\n  --background: #1c1917;\n  --foreground: #f5f5f4;\n  --card: #292524;\n  --card-foreground: #f5f5f4;\n  --popover: #292524;\n  --popover-foreground: #f5f5f4;\n  --primary: #b91c1c;\n  --primary-foreground: #faf7f5;\n  --secondary: #92400e;\n  --secondary-foreground: #fef3c7;\n  --muted: #1f1c1a;\n  --muted-foreground: #d6d3d1;\n  --accent: #b45309;\n  --accent-foreground: #fef3c7;\n  --destructive: #ef4444;\n  --destructive-foreground: #ffffff;\n  --border: #44403c;\n  --input: #44403c;\n  --ring: #b91c1c;\n  --chart-1: #f87171;\n  --chart-2: #ef4444;\n  --chart-3: #dc2626;\n  --chart-4: #fbbf24;\n  --chart-5: #f59e0b;\n  --radius: 0.375rem;\n  --sidebar: #1c1917;\n  --sidebar-foreground: #f5f5f4;\n  --sidebar-primary: #b91c1c;\n  --sidebar-primary-foreground: #faf7f5;\n  --sidebar-accent: #b45309;\n  --sidebar-accent-foreground: #fef3c7;\n  --sidebar-border: #44403c;\n  --sidebar-ring: #b91c1c;\n}\n\n@theme inline {\n  --color-background: var(--background);\n  --color-foreground: var(--foreground);\n  --color-card: var(--card);\n  --color-card-foreground: var(--card-foreground);\n  --color-popover: var(--popover);\n  --color-popover-foreground: var(--popover-foreground);\n  --color-primary: var(--primary);\n  --color-primary-foreground: var(--primary-foreground);\n  --color-secondary: var(--secondary);\n  --color-secondary-foreground: var(--secondary-foreground);\n  --color-muted: var(--muted);\n  --color-muted-foreground: var(--muted-foreground);\n  --color-accent: var(--accent);\n  --color-accent-foreground: var(--accent-foreground);\n  --color-destructive: var(--destructive);\n  --color-destructive-foreground: var(--destructive-foreground);\n  --color-border: var(--border);\n  --color-input: var(--input);\n  --color-ring: var(--ring);\n  --color-chart-1: var(--chart-1);\n  --color-chart-2: var(--chart-2);\n  --color-chart-3: var(--chart-3);\n  --color-chart-4: var(--chart-4);\n  --color-chart-5: var(--chart-5);\n  --color-sidebar: var(--sidebar);\n  --color-sidebar-foreground: var(--sidebar-foreground);\n  --color-sidebar-primary: var(--sidebar-primary);\n  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);\n  --color-sidebar-accent: var(--sidebar-accent);\n  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);\n  --color-sidebar-border: var(--sidebar-border);\n  --color-sidebar-ring: var(--sidebar-ring);\n  --radius-sm: calc(var(--radius) - 4px);\n  --radius-md: calc(var(--radius) - 2px);\n  --radius-lg: var(--radius);\n  --radius-xl: calc(var(--radius) + 4px);\n}\n\n@layer base {\n  * {\n    @apply border-border outline-ring/50;\n  }\n  body {\n    @apply bg-background text-foreground;\n  }\n}\n"
  },
  {
    "id": "amber-minimal",
    "label": "Amber Minimal",
    "css": "/* Amber Minimal — copied from https://tweakcn.com (Tailwind v4 / oklch export shape). */\n/* Only CSS custom-property declarations matter; selectors are shown for realism. */\n\n@import \"tailwindcss\";\n\n@custom-variant dark (&:is(.dark *));\n\n:root {\n  --background: #ffffff;\n  --foreground: #262626;\n  --card: #ffffff;\n  --card-foreground: #262626;\n  --popover: #ffffff;\n  --popover-foreground: #262626;\n  --primary: #f59e0b;\n  --primary-foreground: #000000;\n  --secondary: #f3f4f6;\n  --secondary-foreground: #4b5563;\n  --muted: #f9fafb;\n  --muted-foreground: #6b7280;\n  --accent: #fffbeb;\n  --accent-foreground: #92400e;\n  --destructive: #ef4444;\n  --destructive-foreground: #ffffff;\n  --border: #e5e7eb;\n  --input: #e5e7eb;\n  --ring: #f59e0b;\n  --chart-1: #f59e0b;\n  --chart-2: #d97706;\n  --chart-3: #b45309;\n  --chart-4: #92400e;\n  --chart-5: #78350f;\n  --sidebar: #f9fafb;\n  --sidebar-foreground: #262626;\n  --sidebar-primary: #f59e0b;\n  --sidebar-primary-foreground: #ffffff;\n  --sidebar-accent: #fffbeb;\n  --sidebar-accent-foreground: #92400e;\n  --sidebar-border: #e5e7eb;\n  --sidebar-ring: #f59e0b;\n  --font-sans: Inter, sans-serif;\n  --font-serif: Source Serif 4, serif;\n  --font-mono: JetBrains Mono, monospace;\n  --radius: 0.375rem;\n  --shadow-color: hsl(0 0% 0%);\n  --shadow-opacity: 0.1;\n  --shadow-blur: 8px;\n  --shadow-spread: -1px;\n  --shadow-offset-x: 0px;\n  --shadow-offset-y: 4px;\n  --letter-spacing: 0em;\n  --spacing: 0.25rem;\n}\n\n.dark {\n  --background: #171717;\n  --foreground: #e5e5e5;\n  --card: #262626;\n  --card-foreground: #e5e5e5;\n  --popover: #262626;\n  --popover-foreground: #e5e5e5;\n  --primary: #f59e0b;\n  --primary-foreground: #000000;\n  --secondary: #262626;\n  --secondary-foreground: #e5e5e5;\n  --muted: #1f1f1f;\n  --muted-foreground: #a3a3a3;\n  --accent: #92400e;\n  --accent-foreground: #fde68a;\n  --destructive: #ef4444;\n  --destructive-foreground: #ffffff;\n  --border: #404040;\n  --input: #404040;\n  --ring: #f59e0b;\n  --chart-1: #fbbf24;\n  --chart-2: #d97706;\n  --chart-3: #92400e;\n  --chart-4: #b45309;\n  --chart-5: #92400e;\n  --sidebar: #0f0f0f;\n  --sidebar-foreground: #e5e5e5;\n  --sidebar-primary: #f59e0b;\n  --sidebar-primary-foreground: #ffffff;\n  --sidebar-accent: #92400e;\n  --sidebar-accent-foreground: #fde68a;\n  --sidebar-border: #404040;\n  --sidebar-ring: #f59e0b;\n}\n\n@theme inline {\n  --color-background: var(--background);\n  --color-foreground: var(--foreground);\n  --color-card: var(--card);\n  --color-card-foreground: var(--card-foreground);\n  --color-popover: var(--popover);\n  --color-popover-foreground: var(--popover-foreground);\n  --color-primary: var(--primary);\n  --color-primary-foreground: var(--primary-foreground);\n  --color-secondary: var(--secondary);\n  --color-secondary-foreground: var(--secondary-foreground);\n  --color-muted: var(--muted);\n  --color-muted-foreground: var(--muted-foreground);\n  --color-accent: var(--accent);\n  --color-accent-foreground: var(--accent-foreground);\n  --color-destructive: var(--destructive);\n  --color-destructive-foreground: var(--destructive-foreground);\n  --color-border: var(--border);\n  --color-input: var(--input);\n  --color-ring: var(--ring);\n  --color-chart-1: var(--chart-1);\n  --color-chart-2: var(--chart-2);\n  --color-chart-3: var(--chart-3);\n  --color-chart-4: var(--chart-4);\n  --color-chart-5: var(--chart-5);\n  --color-sidebar: var(--sidebar);\n  --color-sidebar-foreground: var(--sidebar-foreground);\n  --color-sidebar-primary: var(--sidebar-primary);\n  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);\n  --color-sidebar-accent: var(--sidebar-accent);\n  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);\n  --color-sidebar-border: var(--sidebar-border);\n  --color-sidebar-ring: var(--sidebar-ring);\n  --color-letter-spacing: var(--letter-spacing);\n  --radius-sm: calc(var(--radius) - 4px);\n  --radius-md: calc(var(--radius) - 2px);\n  --radius-lg: var(--radius);\n  --radius-xl: calc(var(--radius) + 4px);\n}\n\n@layer base {\n  * {\n    @apply border-border outline-ring/50;\n  }\n  body {\n    @apply bg-background text-foreground;\n  }\n}\n"
  },
  {
    "id": "supabase",
    "label": "Supabase",
    "css": "/* Supabase — copied from https://tweakcn.com (Tailwind v4 / oklch export shape). */\n/* Only CSS custom-property declarations matter; selectors are shown for realism. */\n\n@import \"tailwindcss\";\n\n@custom-variant dark (&:is(.dark *));\n\n:root {\n  --background: #fcfcfc;\n  --foreground: #171717;\n  --card: #fcfcfc;\n  --card-foreground: #171717;\n  --popover: #fcfcfc;\n  --popover-foreground: #525252;\n  --primary: #72e3ad;\n  --primary-foreground: #1e2723;\n  --secondary: #fdfdfd;\n  --secondary-foreground: #171717;\n  --muted: #ededed;\n  --muted-foreground: #202020;\n  --accent: #ededed;\n  --accent-foreground: #202020;\n  --destructive: #ca3214;\n  --destructive-foreground: #fffcfc;\n  --border: #dfdfdf;\n  --input: #f6f6f6;\n  --ring: #72e3ad;\n  --chart-1: #72e3ad;\n  --chart-2: #3b82f6;\n  --chart-3: #8b5cf6;\n  --chart-4: #f59e0b;\n  --chart-5: #10b981;\n  --sidebar: #fcfcfc;\n  --sidebar-foreground: #707070;\n  --sidebar-primary: #72e3ad;\n  --sidebar-primary-foreground: #1e2723;\n  --sidebar-accent: #ededed;\n  --sidebar-accent-foreground: #202020;\n  --sidebar-border: #dfdfdf;\n  --sidebar-ring: #72e3ad;\n  --font-sans: Outfit, sans-serif;\n  --font-mono: monospace;\n  --radius: 0.5rem;\n  --shadow-color: #000000;\n  --shadow-opacity: 0.17;\n  --shadow-blur: 3px;\n  --shadow-spread: 0px;\n  --shadow-offset-x: 0px;\n  --shadow-offset-y: 1px;\n  --letter-spacing: 0.025em;\n}\n\n.dark {\n  --background: #121212;\n  --foreground: #e2e8f0;\n  --card: #171717;\n  --card-foreground: #e2e8f0;\n  --popover: #242424;\n  --popover-foreground: #a9a9a9;\n  --primary: #006239;\n  --primary-foreground: #dde8e3;\n  --secondary: #242424;\n  --secondary-foreground: #fafafa;\n  --muted: #1f1f1f;\n  --muted-foreground: #a2a2a2;\n  --accent: #313131;\n  --accent-foreground: #fafafa;\n  --destructive: #541c15;\n  --destructive-foreground: #ede9e8;\n  --border: #292929;\n  --input: #242424;\n  --ring: #4ade80;\n  --chart-1: #4ade80;\n  --chart-2: #60a5fa;\n  --chart-3: #a78bfa;\n  --chart-4: #fbbf24;\n  --chart-5: #2dd4bf;\n  --sidebar: #121212;\n  --sidebar-foreground: #898989;\n  --sidebar-primary: #006239;\n  --sidebar-primary-foreground: #dde8e3;\n  --sidebar-accent: #313131;\n  --sidebar-accent-foreground: #fafafa;\n  --sidebar-border: #292929;\n  --sidebar-ring: #4ade80;\n}\n\n@theme inline {\n  --color-background: var(--background);\n  --color-foreground: var(--foreground);\n  --color-card: var(--card);\n  --color-card-foreground: var(--card-foreground);\n  --color-popover: var(--popover);\n  --color-popover-foreground: var(--popover-foreground);\n  --color-primary: var(--primary);\n  --color-primary-foreground: var(--primary-foreground);\n  --color-secondary: var(--secondary);\n  --color-secondary-foreground: var(--secondary-foreground);\n  --color-muted: var(--muted);\n  --color-muted-foreground: var(--muted-foreground);\n  --color-accent: var(--accent);\n  --color-accent-foreground: var(--accent-foreground);\n  --color-destructive: var(--destructive);\n  --color-destructive-foreground: var(--destructive-foreground);\n  --color-border: var(--border);\n  --color-input: var(--input);\n  --color-ring: var(--ring);\n  --color-chart-1: var(--chart-1);\n  --color-chart-2: var(--chart-2);\n  --color-chart-3: var(--chart-3);\n  --color-chart-4: var(--chart-4);\n  --color-chart-5: var(--chart-5);\n  --color-sidebar: var(--sidebar);\n  --color-sidebar-foreground: var(--sidebar-foreground);\n  --color-sidebar-primary: var(--sidebar-primary);\n  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);\n  --color-sidebar-accent: var(--sidebar-accent);\n  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);\n  --color-sidebar-border: var(--sidebar-border);\n  --color-sidebar-ring: var(--sidebar-ring);\n  --color-letter-spacing: var(--letter-spacing);\n  --radius-sm: calc(var(--radius) - 4px);\n  --radius-md: calc(var(--radius) - 2px);\n  --radius-lg: var(--radius);\n  --radius-xl: calc(var(--radius) + 4px);\n}\n\n@layer base {\n  * {\n    @apply border-border outline-ring/50;\n  }\n  body {\n    @apply bg-background text-foreground;\n  }\n}\n"
  },
  {
    "id": "claymorphism",
    "label": "Claymorphism",
    "css": "/* Claymorphism — copied from https://tweakcn.com (Tailwind v4 / oklch export shape). */\n/* Only CSS custom-property declarations matter; selectors are shown for realism. */\n\n@import \"tailwindcss\";\n\n@custom-variant dark (&:is(.dark *));\n\n:root {\n  --background: #e7e5e4;\n  --foreground: #1e293b;\n  --card: #f5f5f4;\n  --card-foreground: #1e293b;\n  --popover: #f5f5f4;\n  --popover-foreground: #1e293b;\n  --primary: #6366f1;\n  --primary-foreground: #ffffff;\n  --secondary: #d6d3d1;\n  --secondary-foreground: #4b5563;\n  --muted: #e7e5e4;\n  --muted-foreground: #6b7280;\n  --accent: #f3e5f5;\n  --accent-foreground: #374151;\n  --destructive: #ef4444;\n  --destructive-foreground: #ffffff;\n  --border: #d6d3d1;\n  --input: #d6d3d1;\n  --ring: #6366f1;\n  --chart-1: #6366f1;\n  --chart-2: #4f46e5;\n  --chart-3: #4338ca;\n  --chart-4: #3730a3;\n  --chart-5: #312e81;\n  --radius: 1.25rem;\n  --sidebar: #d6d3d1;\n  --sidebar-foreground: #1e293b;\n  --sidebar-primary: #6366f1;\n  --sidebar-primary-foreground: #ffffff;\n  --sidebar-accent: #f3e5f5;\n  --sidebar-accent-foreground: #374151;\n  --sidebar-border: #d6d3d1;\n  --sidebar-ring: #6366f1;\n  --font-sans: Plus Jakarta Sans, sans-serif;\n  --font-serif: Lora, serif;\n  --font-mono: Roboto Mono, monospace;\n  --shadow-color: hsl(240 4% 60%);\n  --shadow-opacity: 0.18;\n  --shadow-blur: 10px;\n  --shadow-spread: 4px;\n  --shadow-offset-x: 2px;\n  --shadow-offset-y: 2px;\n}\n\n.dark {\n  --background: #1e1b18;\n  --foreground: #e2e8f0;\n  --card: #2c2825;\n  --card-foreground: #e2e8f0;\n  --popover: #2c2825;\n  --popover-foreground: #e2e8f0;\n  --primary: #818cf8;\n  --primary-foreground: #1e1b18;\n  --secondary: #3a3633;\n  --secondary-foreground: #d1d5db;\n  --muted: #1f1c19;\n  --muted-foreground: #9ca3af;\n  --accent: #484441;\n  --accent-foreground: #d1d5db;\n  --destructive: #ef4444;\n  --destructive-foreground: #1e1b18;\n  --border: #3a3633;\n  --input: #3a3633;\n  --ring: #818cf8;\n  --chart-1: #818cf8;\n  --chart-2: #6366f1;\n  --chart-3: #4f46e5;\n  --chart-4: #4338ca;\n  --chart-5: #3730a3;\n  --radius: 1.25rem;\n  --sidebar: #3a3633;\n  --sidebar-foreground: #e2e8f0;\n  --sidebar-primary: #818cf8;\n  --sidebar-primary-foreground: #1e1b18;\n  --sidebar-accent: #484441;\n  --sidebar-accent-foreground: #d1d5db;\n  --sidebar-border: #3a3633;\n  --sidebar-ring: #818cf8;\n  --shadow-color: hsl(0 0% 0%);\n}\n\n@theme inline {\n  --color-background: var(--background);\n  --color-foreground: var(--foreground);\n  --color-card: var(--card);\n  --color-card-foreground: var(--card-foreground);\n  --color-popover: var(--popover);\n  --color-popover-foreground: var(--popover-foreground);\n  --color-primary: var(--primary);\n  --color-primary-foreground: var(--primary-foreground);\n  --color-secondary: var(--secondary);\n  --color-secondary-foreground: var(--secondary-foreground);\n  --color-muted: var(--muted);\n  --color-muted-foreground: var(--muted-foreground);\n  --color-accent: var(--accent);\n  --color-accent-foreground: var(--accent-foreground);\n  --color-destructive: var(--destructive);\n  --color-destructive-foreground: var(--destructive-foreground);\n  --color-border: var(--border);\n  --color-input: var(--input);\n  --color-ring: var(--ring);\n  --color-chart-1: var(--chart-1);\n  --color-chart-2: var(--chart-2);\n  --color-chart-3: var(--chart-3);\n  --color-chart-4: var(--chart-4);\n  --color-chart-5: var(--chart-5);\n  --color-sidebar: var(--sidebar);\n  --color-sidebar-foreground: var(--sidebar-foreground);\n  --color-sidebar-primary: var(--sidebar-primary);\n  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);\n  --color-sidebar-accent: var(--sidebar-accent);\n  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);\n  --color-sidebar-border: var(--sidebar-border);\n  --color-sidebar-ring: var(--sidebar-ring);\n  --radius-sm: calc(var(--radius) - 4px);\n  --radius-md: calc(var(--radius) - 2px);\n  --radius-lg: var(--radius);\n  --radius-xl: calc(var(--radius) + 4px);\n}\n\n@layer base {\n  * {\n    @apply border-border outline-ring/50;\n  }\n  body {\n    @apply bg-background text-foreground;\n  }\n}\n"
  },
  {
    "id": "pastel-dreams",
    "label": "Pastel Dreams",
    "css": "/* Pastel Dreams — copied from https://tweakcn.com (Tailwind v4 / oklch export shape). */\n/* Only CSS custom-property declarations matter; selectors are shown for realism. */\n\n@import \"tailwindcss\";\n\n@custom-variant dark (&:is(.dark *));\n\n:root {\n  --background: #f7f3f9;\n  --foreground: #374151;\n  --card: #ffffff;\n  --card-foreground: #374151;\n  --popover: #ffffff;\n  --popover-foreground: #374151;\n  --primary: #a78bfa;\n  --primary-foreground: #ffffff;\n  --secondary: #e9d8fd;\n  --secondary-foreground: #4b5563;\n  --muted: #f3e8ff;\n  --muted-foreground: #6b7280;\n  --accent: #f3e5f5;\n  --accent-foreground: #374151;\n  --destructive: #fca5a5;\n  --destructive-foreground: #ffffff;\n  --border: #e9d8fd;\n  --input: #e9d8fd;\n  --ring: #a78bfa;\n  --chart-1: #a78bfa;\n  --chart-2: #8b5cf6;\n  --chart-3: #7c3aed;\n  --chart-4: #6d28d9;\n  --chart-5: #5b21b6;\n  --radius: 1.5rem;\n  --sidebar: #e9d8fd;\n  --sidebar-foreground: #374151;\n  --sidebar-primary: #a78bfa;\n  --sidebar-primary-foreground: #ffffff;\n  --sidebar-accent: #f3e5f5;\n  --sidebar-accent-foreground: #374151;\n  --sidebar-border: #e9d8fd;\n  --sidebar-ring: #a78bfa;\n  --font-sans: Open Sans, sans-serif;\n  --font-serif: Source Serif 4, serif;\n  --font-mono: IBM Plex Mono, monospace;\n  --shadow-color: hsl(0 0% 0%);\n  --shadow-opacity: 0.08;\n  --shadow-blur: 16px;\n  --shadow-spread: -4px;\n  --shadow-offset-x: 0px;\n  --shadow-offset-y: 8px;\n}\n\n.dark {\n  --background: #1c1917;\n  --foreground: #e0e7ff;\n  --card: #2d2535;\n  --card-foreground: #e0e7ff;\n  --popover: #2d2535;\n  --popover-foreground: #e0e7ff;\n  --primary: #c0aafd;\n  --primary-foreground: #1c1917;\n  --secondary: #3f324a;\n  --secondary-foreground: #d1d5db;\n  --muted: #20182b;\n  --muted-foreground: #9ca3af;\n  --accent: #4a3d5a;\n  --accent-foreground: #d1d5db;\n  --destructive: #fca5a5;\n  --destructive-foreground: #1c1917;\n  --border: #3f324a;\n  --input: #3f324a;\n  --ring: #c0aafd;\n  --chart-1: #c0aafd;\n  --chart-2: #a78bfa;\n  --chart-3: #8b5cf6;\n  --chart-4: #7c3aed;\n  --chart-5: #6d28d9;\n  --radius: 1.5rem;\n  --sidebar: #3f324a;\n  --sidebar-foreground: #e0e7ff;\n  --sidebar-primary: #c0aafd;\n  --sidebar-primary-foreground: #1c1917;\n  --sidebar-accent: #4a3d5a;\n  --sidebar-accent-foreground: #d1d5db;\n  --sidebar-border: #3f324a;\n  --sidebar-ring: #c0aafd;\n}\n\n@theme inline {\n  --color-background: var(--background);\n  --color-foreground: var(--foreground);\n  --color-card: var(--card);\n  --color-card-foreground: var(--card-foreground);\n  --color-popover: var(--popover);\n  --color-popover-foreground: var(--popover-foreground);\n  --color-primary: var(--primary);\n  --color-primary-foreground: var(--primary-foreground);\n  --color-secondary: var(--secondary);\n  --color-secondary-foreground: var(--secondary-foreground);\n  --color-muted: var(--muted);\n  --color-muted-foreground: var(--muted-foreground);\n  --color-accent: var(--accent);\n  --color-accent-foreground: var(--accent-foreground);\n  --color-destructive: var(--destructive);\n  --color-destructive-foreground: var(--destructive-foreground);\n  --color-border: var(--border);\n  --color-input: var(--input);\n  --color-ring: var(--ring);\n  --color-chart-1: var(--chart-1);\n  --color-chart-2: var(--chart-2);\n  --color-chart-3: var(--chart-3);\n  --color-chart-4: var(--chart-4);\n  --color-chart-5: var(--chart-5);\n  --color-sidebar: var(--sidebar);\n  --color-sidebar-foreground: var(--sidebar-foreground);\n  --color-sidebar-primary: var(--sidebar-primary);\n  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);\n  --color-sidebar-accent: var(--sidebar-accent);\n  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);\n  --color-sidebar-border: var(--sidebar-border);\n  --color-sidebar-ring: var(--sidebar-ring);\n  --radius-sm: calc(var(--radius) - 4px);\n  --radius-md: calc(var(--radius) - 2px);\n  --radius-lg: var(--radius);\n  --radius-xl: calc(var(--radius) + 4px);\n}\n\n@layer base {\n  * {\n    @apply border-border outline-ring/50;\n  }\n  body {\n    @apply bg-background text-foreground;\n  }\n}\n"
  },
  {
    "id": "clean-slate",
    "label": "Clean Slate",
    "css": "/* Clean Slate — copied from https://tweakcn.com (Tailwind v4 / oklch export shape). */\n/* Only CSS custom-property declarations matter; selectors are shown for realism. */\n\n@import \"tailwindcss\";\n\n@custom-variant dark (&:is(.dark *));\n\n:root {\n  --background: #f8fafc;\n  --foreground: #1e293b;\n  --card: #ffffff;\n  --card-foreground: #1e293b;\n  --popover: #ffffff;\n  --popover-foreground: #1e293b;\n  --primary: #6366f1;\n  --primary-foreground: #ffffff;\n  --secondary: #e5e7eb;\n  --secondary-foreground: #374151;\n  --muted: #f3f4f6;\n  --muted-foreground: #6b7280;\n  --accent: #e0e7ff;\n  --accent-foreground: #374151;\n  --destructive: #ef4444;\n  --destructive-foreground: #ffffff;\n  --border: #d1d5db;\n  --input: #d1d5db;\n  --ring: #6366f1;\n  --chart-1: #6366f1;\n  --chart-2: #4f46e5;\n  --chart-3: #4338ca;\n  --chart-4: #3730a3;\n  --chart-5: #312e81;\n  --radius: 0.5rem;\n  --sidebar: #f3f4f6;\n  --sidebar-foreground: #1e293b;\n  --sidebar-primary: #6366f1;\n  --sidebar-primary-foreground: #ffffff;\n  --sidebar-accent: #e0e7ff;\n  --sidebar-accent-foreground: #374151;\n  --sidebar-border: #d1d5db;\n  --sidebar-ring: #6366f1;\n  --font-sans: Inter, sans-serif;\n  --font-serif: Merriweather, serif;\n  --font-mono: JetBrains Mono, monospace;\n  --shadow-color: hsl(0 0% 0%);\n  --shadow-opacity: 0.1;\n  --shadow-blur: 8px;\n  --shadow-spread: -1px;\n  --shadow-offset-x: 0px;\n  --shadow-offset-y: 4px;\n}\n\n.dark {\n  --background: #0f172a;\n  --foreground: #e2e8f0;\n  --card: #1e293b;\n  --card-foreground: #e2e8f0;\n  --popover: #1e293b;\n  --popover-foreground: #e2e8f0;\n  --primary: #818cf8;\n  --primary-foreground: #0f172a;\n  --secondary: #2d3748;\n  --secondary-foreground: #d1d5db;\n  --muted: #152032;\n  --muted-foreground: #9ca3af;\n  --accent: #374151;\n  --accent-foreground: #d1d5db;\n  --destructive: #ef4444;\n  --destructive-foreground: #0f172a;\n  --border: #4b5563;\n  --input: #4b5563;\n  --ring: #818cf8;\n  --chart-1: #818cf8;\n  --chart-2: #6366f1;\n  --chart-3: #4f46e5;\n  --chart-4: #4338ca;\n  --chart-5: #3730a3;\n  --radius: 0.5rem;\n  --sidebar: #1e293b;\n  --sidebar-foreground: #e2e8f0;\n  --sidebar-primary: #818cf8;\n  --sidebar-primary-foreground: #0f172a;\n  --sidebar-accent: #374151;\n  --sidebar-accent-foreground: #d1d5db;\n  --sidebar-border: #4b5563;\n  --sidebar-ring: #818cf8;\n}\n\n@theme inline {\n  --color-background: var(--background);\n  --color-foreground: var(--foreground);\n  --color-card: var(--card);\n  --color-card-foreground: var(--card-foreground);\n  --color-popover: var(--popover);\n  --color-popover-foreground: var(--popover-foreground);\n  --color-primary: var(--primary);\n  --color-primary-foreground: var(--primary-foreground);\n  --color-secondary: var(--secondary);\n  --color-secondary-foreground: var(--secondary-foreground);\n  --color-muted: var(--muted);\n  --color-muted-foreground: var(--muted-foreground);\n  --color-accent: var(--accent);\n  --color-accent-foreground: var(--accent-foreground);\n  --color-destructive: var(--destructive);\n  --color-destructive-foreground: var(--destructive-foreground);\n  --color-border: var(--border);\n  --color-input: var(--input);\n  --color-ring: var(--ring);\n  --color-chart-1: var(--chart-1);\n  --color-chart-2: var(--chart-2);\n  --color-chart-3: var(--chart-3);\n  --color-chart-4: var(--chart-4);\n  --color-chart-5: var(--chart-5);\n  --color-sidebar: var(--sidebar);\n  --color-sidebar-foreground: var(--sidebar-foreground);\n  --color-sidebar-primary: var(--sidebar-primary);\n  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);\n  --color-sidebar-accent: var(--sidebar-accent);\n  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);\n  --color-sidebar-border: var(--sidebar-border);\n  --color-sidebar-ring: var(--sidebar-ring);\n  --radius-sm: calc(var(--radius) - 4px);\n  --radius-md: calc(var(--radius) - 2px);\n  --radius-lg: var(--radius);\n  --radius-xl: calc(var(--radius) + 4px);\n}\n\n@layer base {\n  * {\n    @apply border-border outline-ring/50;\n  }\n  body {\n    @apply bg-background text-foreground;\n  }\n}\n"
  },
  {
    "id": "caffeine",
    "label": "Caffeine",
    "css": "/* Caffeine — copied from https://tweakcn.com (Tailwind v4 / oklch export shape). */\n/* Only CSS custom-property declarations matter; selectors are shown for realism. */\n\n@import \"tailwindcss\";\n\n@custom-variant dark (&:is(.dark *));\n\n:root {\n  --background: #f9f9f9;\n  --foreground: #202020;\n  --card: #fcfcfc;\n  --card-foreground: #202020;\n  --popover: #fcfcfc;\n  --popover-foreground: #202020;\n  --primary: #644a40;\n  --primary-foreground: #ffffff;\n  --secondary: #ffdfb5;\n  --secondary-foreground: #582d1d;\n  --muted: #efefef;\n  --muted-foreground: #646464;\n  --accent: #e8e8e8;\n  --accent-foreground: #202020;\n  --destructive: #e54d2e;\n  --destructive-foreground: #ffffff;\n  --border: #d8d8d8;\n  --input: #d8d8d8;\n  --ring: #644a40;\n  --chart-1: #644a40;\n  --chart-2: #ffdfb5;\n  --chart-3: #e8e8e8;\n  --chart-4: #ffe6c4;\n  --chart-5: #66493e;\n  --sidebar: #fbfbfb;\n  --sidebar-foreground: #252525;\n  --sidebar-primary: #343434;\n  --sidebar-primary-foreground: #fbfbfb;\n  --sidebar-accent: #f7f7f7;\n  --sidebar-accent-foreground: #343434;\n  --sidebar-border: #ebebeb;\n  --sidebar-ring: #b5b5b5;\n  --radius: 0.5rem;\n}\n\n.dark {\n  --background: #111111;\n  --foreground: #eeeeee;\n  --card: #191919;\n  --card-foreground: #eeeeee;\n  --popover: #191919;\n  --popover-foreground: #eeeeee;\n  --primary: #ffe0c2;\n  --primary-foreground: #081a1b;\n  --secondary: #393028;\n  --secondary-foreground: #ffe0c2;\n  --muted: #222222;\n  --muted-foreground: #b4b4b4;\n  --accent: #2a2a2a;\n  --accent-foreground: #eeeeee;\n  --destructive: #e54d2e;\n  --destructive-foreground: #ffffff;\n  --border: #201e18;\n  --input: #484848;\n  --ring: #ffe0c2;\n  --chart-1: #ffe0c2;\n  --chart-2: #393028;\n  --chart-3: #2a2a2a;\n  --chart-4: #42382e;\n  --chart-5: #ffe0c1;\n  --sidebar: #18181b;\n  --sidebar-foreground: #f4f4f5;\n  --sidebar-primary: #1d4ed8;\n  --sidebar-primary-foreground: #ffffff;\n  --sidebar-accent: #27272a;\n  --sidebar-accent-foreground: #f4f4f5;\n  --sidebar-border: #27272a;\n  --sidebar-ring: #d4d4d8;\n  --radius: 0.5rem;\n}\n\n@theme inline {\n  --color-background: var(--background);\n  --color-foreground: var(--foreground);\n  --color-card: var(--card);\n  --color-card-foreground: var(--card-foreground);\n  --color-popover: var(--popover);\n  --color-popover-foreground: var(--popover-foreground);\n  --color-primary: var(--primary);\n  --color-primary-foreground: var(--primary-foreground);\n  --color-secondary: var(--secondary);\n  --color-secondary-foreground: var(--secondary-foreground);\n  --color-muted: var(--muted);\n  --color-muted-foreground: var(--muted-foreground);\n  --color-accent: var(--accent);\n  --color-accent-foreground: var(--accent-foreground);\n  --color-destructive: var(--destructive);\n  --color-destructive-foreground: var(--destructive-foreground);\n  --color-border: var(--border);\n  --color-input: var(--input);\n  --color-ring: var(--ring);\n  --color-chart-1: var(--chart-1);\n  --color-chart-2: var(--chart-2);\n  --color-chart-3: var(--chart-3);\n  --color-chart-4: var(--chart-4);\n  --color-chart-5: var(--chart-5);\n  --color-sidebar: var(--sidebar);\n  --color-sidebar-foreground: var(--sidebar-foreground);\n  --color-sidebar-primary: var(--sidebar-primary);\n  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);\n  --color-sidebar-accent: var(--sidebar-accent);\n  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);\n  --color-sidebar-border: var(--sidebar-border);\n  --color-sidebar-ring: var(--sidebar-ring);\n  --radius-sm: calc(var(--radius) - 4px);\n  --radius-md: calc(var(--radius) - 2px);\n  --radius-lg: var(--radius);\n  --radius-xl: calc(var(--radius) + 4px);\n}\n\n@layer base {\n  * {\n    @apply border-border outline-ring/50;\n  }\n  body {\n    @apply bg-background text-foreground;\n  }\n}\n"
  },
  {
    "id": "retro-arcade",
    "label": "Retro Arcade",
    "css": "/* Retro Arcade — copied from https://tweakcn.com (Tailwind v4 / oklch export shape). */\n/* Only CSS custom-property declarations matter; selectors are shown for realism. */\n\n@import \"tailwindcss\";\n\n@custom-variant dark (&:is(.dark *));\n\n:root {\n  --background: #fdf6e3;\n  --foreground: #073642;\n  --card: #eee8d5;\n  --card-foreground: #073642;\n  --popover: #eee8d5;\n  --popover-foreground: #073642;\n  --primary: #d33682;\n  --primary-foreground: #ffffff;\n  --secondary: #2aa198;\n  --secondary-foreground: #ffffff;\n  --muted: #93a1a1;\n  --muted-foreground: #073642;\n  --accent: #cb4b16;\n  --accent-foreground: #ffffff;\n  --destructive: #dc322f;\n  --destructive-foreground: #ffffff;\n  --border: #839496;\n  --input: #839496;\n  --ring: #d33682;\n  --chart-1: #268bd2;\n  --chart-2: #2aa198;\n  --chart-3: #d33682;\n  --chart-4: #cb4b16;\n  --chart-5: #dc322f;\n  --radius: 0.25rem;\n  --sidebar: #fdf6e3;\n  --sidebar-foreground: #073642;\n  --sidebar-primary: #d33682;\n  --sidebar-primary-foreground: #ffffff;\n  --sidebar-accent: #2aa198;\n  --sidebar-accent-foreground: #ffffff;\n  --sidebar-border: #839496;\n  --sidebar-ring: #d33682;\n  --font-sans: Outfit, sans-serif;\n  --font-mono: Space Mono, monospace;\n  --shadow-color: hsl(196 83% 10%);\n  --shadow-opacity: 0.15;\n  --shadow-blur: 4px;\n  --shadow-spread: 0px;\n  --shadow-offset-x: 2px;\n  --shadow-offset-y: 2px;\n}\n\n.dark {\n  --background: #002b36;\n  --foreground: #93a1a1;\n  --card: #073642;\n  --card-foreground: #93a1a1;\n  --popover: #073642;\n  --popover-foreground: #93a1a1;\n  --primary: #d33682;\n  --primary-foreground: #ffffff;\n  --secondary: #2aa198;\n  --secondary-foreground: #ffffff;\n  --muted: #586e75;\n  --muted-foreground: #93a1a1;\n  --accent: #cb4b16;\n  --accent-foreground: #ffffff;\n  --destructive: #dc322f;\n  --destructive-foreground: #ffffff;\n  --border: #586e75;\n  --input: #586e75;\n  --ring: #d33682;\n  --chart-1: #268bd2;\n  --chart-2: #2aa198;\n  --chart-3: #d33682;\n  --chart-4: #cb4b16;\n  --chart-5: #dc322f;\n  --radius: 0.25rem;\n  --sidebar: #002b36;\n  --sidebar-foreground: #93a1a1;\n  --sidebar-primary: #d33682;\n  --sidebar-primary-foreground: #ffffff;\n  --sidebar-accent: #2aa198;\n  --sidebar-accent-foreground: #ffffff;\n  --sidebar-border: #586e75;\n  --sidebar-ring: #d33682;\n}\n\n@theme inline {\n  --color-background: var(--background);\n  --color-foreground: var(--foreground);\n  --color-card: var(--card);\n  --color-card-foreground: var(--card-foreground);\n  --color-popover: var(--popover);\n  --color-popover-foreground: var(--popover-foreground);\n  --color-primary: var(--primary);\n  --color-primary-foreground: var(--primary-foreground);\n  --color-secondary: var(--secondary);\n  --color-secondary-foreground: var(--secondary-foreground);\n  --color-muted: var(--muted);\n  --color-muted-foreground: var(--muted-foreground);\n  --color-accent: var(--accent);\n  --color-accent-foreground: var(--accent-foreground);\n  --color-destructive: var(--destructive);\n  --color-destructive-foreground: var(--destructive-foreground);\n  --color-border: var(--border);\n  --color-input: var(--input);\n  --color-ring: var(--ring);\n  --color-chart-1: var(--chart-1);\n  --color-chart-2: var(--chart-2);\n  --color-chart-3: var(--chart-3);\n  --color-chart-4: var(--chart-4);\n  --color-chart-5: var(--chart-5);\n  --color-sidebar: var(--sidebar);\n  --color-sidebar-foreground: var(--sidebar-foreground);\n  --color-sidebar-primary: var(--sidebar-primary);\n  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);\n  --color-sidebar-accent: var(--sidebar-accent);\n  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);\n  --color-sidebar-border: var(--sidebar-border);\n  --color-sidebar-ring: var(--sidebar-ring);\n  --radius-sm: calc(var(--radius) - 4px);\n  --radius-md: calc(var(--radius) - 2px);\n  --radius-lg: var(--radius);\n  --radius-xl: calc(var(--radius) + 4px);\n}\n\n@layer base {\n  * {\n    @apply border-border outline-ring/50;\n  }\n  body {\n    @apply bg-background text-foreground;\n  }\n}\n"
  },
  {
    "id": "northern-lights",
    "label": "Northern Lights",
    "css": "/* Northern Lights — copied from https://tweakcn.com (Tailwind v4 / oklch export shape). */\n/* Only CSS custom-property declarations matter; selectors are shown for realism. */\n\n@import \"tailwindcss\";\n\n@custom-variant dark (&:is(.dark *));\n\n:root {\n  --background: #f9f9fa;\n  --foreground: #333333;\n  --card: #ffffff;\n  --card-foreground: #333333;\n  --popover: #ffffff;\n  --popover-foreground: #333333;\n  --primary: #34a85a;\n  --primary-foreground: #ffffff;\n  --secondary: #6495ed;\n  --secondary-foreground: #ffffff;\n  --muted: #ddd9c4;\n  --muted-foreground: #6e6e6e;\n  --accent: #66d9ef;\n  --accent-foreground: #333333;\n  --destructive: #ef4444;\n  --destructive-foreground: #ffffff;\n  --border: #d4d4d4;\n  --input: #d4d4d4;\n  --ring: #34a85a;\n  --chart-1: #34a85a;\n  --chart-2: #6495ed;\n  --chart-3: #66d9ef;\n  --chart-4: #4682b4;\n  --chart-5: #1a9641;\n  --radius: 0.5rem;\n  --sidebar: #f9f9fa;\n  --sidebar-foreground: #333333;\n  --sidebar-primary: #34a85a;\n  --sidebar-primary-foreground: #ffffff;\n  --sidebar-accent: #66d9ef;\n  --sidebar-accent-foreground: #333333;\n  --sidebar-border: #d4d4d4;\n  --sidebar-ring: #34a85a;\n  --font-sans: Plus Jakarta Sans, sans-serif;\n  --font-serif: Source Serif 4, serif;\n  --font-mono: JetBrains Mono, monospace;\n}\n\n.dark {\n  --background: #1a1d23;\n  --foreground: #e5e5e5;\n  --card: #2f3436;\n  --card-foreground: #e5e5e5;\n  --popover: #2f3436;\n  --popover-foreground: #e5e5e5;\n  --primary: #34a85a;\n  --primary-foreground: #ffffff;\n  --secondary: #4682b4;\n  --secondary-foreground: #e5e5e5;\n  --muted: #444444;\n  --muted-foreground: #a3a3a3;\n  --accent: #6495ed;\n  --accent-foreground: #e5e5e5;\n  --destructive: #ef4444;\n  --destructive-foreground: #ffffff;\n  --border: #444444;\n  --input: #444444;\n  --ring: #34a85a;\n  --chart-1: #34a85a;\n  --chart-2: #4682b4;\n  --chart-3: #6495ed;\n  --chart-4: #66d9ef;\n  --chart-5: #1a9641;\n  --radius: 0.5rem;\n  --sidebar: #1a1d23;\n  --sidebar-foreground: #e5e5e5;\n  --sidebar-primary: #34a85a;\n  --sidebar-primary-foreground: #ffffff;\n  --sidebar-accent: #6495ed;\n  --sidebar-accent-foreground: #e5e5e5;\n  --sidebar-border: #444444;\n  --sidebar-ring: #34a85a;\n}\n\n@theme inline {\n  --color-background: var(--background);\n  --color-foreground: var(--foreground);\n  --color-card: var(--card);\n  --color-card-foreground: var(--card-foreground);\n  --color-popover: var(--popover);\n  --color-popover-foreground: var(--popover-foreground);\n  --color-primary: var(--primary);\n  --color-primary-foreground: var(--primary-foreground);\n  --color-secondary: var(--secondary);\n  --color-secondary-foreground: var(--secondary-foreground);\n  --color-muted: var(--muted);\n  --color-muted-foreground: var(--muted-foreground);\n  --color-accent: var(--accent);\n  --color-accent-foreground: var(--accent-foreground);\n  --color-destructive: var(--destructive);\n  --color-destructive-foreground: var(--destructive-foreground);\n  --color-border: var(--border);\n  --color-input: var(--input);\n  --color-ring: var(--ring);\n  --color-chart-1: var(--chart-1);\n  --color-chart-2: var(--chart-2);\n  --color-chart-3: var(--chart-3);\n  --color-chart-4: var(--chart-4);\n  --color-chart-5: var(--chart-5);\n  --color-sidebar: var(--sidebar);\n  --color-sidebar-foreground: var(--sidebar-foreground);\n  --color-sidebar-primary: var(--sidebar-primary);\n  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);\n  --color-sidebar-accent: var(--sidebar-accent);\n  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);\n  --color-sidebar-border: var(--sidebar-border);\n  --color-sidebar-ring: var(--sidebar-ring);\n  --radius-sm: calc(var(--radius) - 4px);\n  --radius-md: calc(var(--radius) - 2px);\n  --radius-lg: var(--radius);\n  --radius-xl: calc(var(--radius) + 4px);\n}\n\n@layer base {\n  * {\n    @apply border-border outline-ring/50;\n  }\n  body {\n    @apply bg-background text-foreground;\n  }\n}\n"
  },
  {
    "id": "vintage-paper",
    "label": "Vintage Paper",
    "css": "/* Vintage Paper — copied from https://tweakcn.com (Tailwind v4 / oklch export shape). */\n/* Only CSS custom-property declarations matter; selectors are shown for realism. */\n\n@import \"tailwindcss\";\n\n@custom-variant dark (&:is(.dark *));\n\n:root {\n  --background: #f5f1e6;\n  --foreground: #4a3f35;\n  --card: #fffcf5;\n  --card-foreground: #4a3f35;\n  --popover: #fffcf5;\n  --popover-foreground: #4a3f35;\n  --primary: #a67c52;\n  --primary-foreground: #ffffff;\n  --secondary: #e2d8c3;\n  --secondary-foreground: #5c4d3f;\n  --muted: #ece5d8;\n  --muted-foreground: #7d6b56;\n  --accent: #d4c8aa;\n  --accent-foreground: #4a3f35;\n  --destructive: #b54a35;\n  --destructive-foreground: #ffffff;\n  --border: #dbd0ba;\n  --input: #dbd0ba;\n  --ring: #a67c52;\n  --chart-1: #a67c52;\n  --chart-2: #8d6e4c;\n  --chart-3: #735a3a;\n  --chart-4: #b3906f;\n  --chart-5: #c0a080;\n  --radius: 0.25rem;\n  --sidebar: #ece5d8;\n  --sidebar-foreground: #4a3f35;\n  --sidebar-primary: #a67c52;\n  --sidebar-primary-foreground: #ffffff;\n  --sidebar-accent: #d4c8aa;\n  --sidebar-accent-foreground: #4a3f35;\n  --sidebar-border: #dbd0ba;\n  --sidebar-ring: #a67c52;\n  --font-sans: Libre Baskerville, serif;\n  --font-serif: Lora, serif;\n  --font-mono: IBM Plex Mono, monospace;\n  --shadow-color: hsl(28 13% 20%);\n  --shadow-opacity: 0.12;\n  --shadow-blur: 5px;\n  --shadow-spread: 0px;\n  --shadow-offset-x: 2px;\n  --shadow-offset-y: 3px;\n}\n\n.dark {\n  --background: #2d2621;\n  --foreground: #ece5d8;\n  --card: #3a322c;\n  --card-foreground: #ece5d8;\n  --popover: #3a322c;\n  --popover-foreground: #ece5d8;\n  --primary: #c0a080;\n  --primary-foreground: #2d2621;\n  --secondary: #4a4039;\n  --secondary-foreground: #ece5d8;\n  --muted: #312b26;\n  --muted-foreground: #c5bcac;\n  --accent: #59493e;\n  --accent-foreground: #ece5d8;\n  --destructive: #b54a35;\n  --destructive-foreground: #ffffff;\n  --border: #4a4039;\n  --input: #4a4039;\n  --ring: #c0a080;\n  --chart-1: #c0a080;\n  --chart-2: #b3906f;\n  --chart-3: #a67c52;\n  --chart-4: #8d6e4c;\n  --chart-5: #735a3a;\n  --radius: 0.25rem;\n  --sidebar: #2d2621;\n  --sidebar-foreground: #ece5d8;\n  --sidebar-primary: #c0a080;\n  --sidebar-primary-foreground: #2d2621;\n  --sidebar-accent: #59493e;\n  --sidebar-accent-foreground: #ece5d8;\n  --sidebar-border: #4a4039;\n  --sidebar-ring: #c0a080;\n}\n\n@theme inline {\n  --color-background: var(--background);\n  --color-foreground: var(--foreground);\n  --color-card: var(--card);\n  --color-card-foreground: var(--card-foreground);\n  --color-popover: var(--popover);\n  --color-popover-foreground: var(--popover-foreground);\n  --color-primary: var(--primary);\n  --color-primary-foreground: var(--primary-foreground);\n  --color-secondary: var(--secondary);\n  --color-secondary-foreground: var(--secondary-foreground);\n  --color-muted: var(--muted);\n  --color-muted-foreground: var(--muted-foreground);\n  --color-accent: var(--accent);\n  --color-accent-foreground: var(--accent-foreground);\n  --color-destructive: var(--destructive);\n  --color-destructive-foreground: var(--destructive-foreground);\n  --color-border: var(--border);\n  --color-input: var(--input);\n  --color-ring: var(--ring);\n  --color-chart-1: var(--chart-1);\n  --color-chart-2: var(--chart-2);\n  --color-chart-3: var(--chart-3);\n  --color-chart-4: var(--chart-4);\n  --color-chart-5: var(--chart-5);\n  --color-sidebar: var(--sidebar);\n  --color-sidebar-foreground: var(--sidebar-foreground);\n  --color-sidebar-primary: var(--sidebar-primary);\n  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);\n  --color-sidebar-accent: var(--sidebar-accent);\n  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);\n  --color-sidebar-border: var(--sidebar-border);\n  --color-sidebar-ring: var(--sidebar-ring);\n  --radius-sm: calc(var(--radius) - 4px);\n  --radius-md: calc(var(--radius) - 2px);\n  --radius-lg: var(--radius);\n  --radius-xl: calc(var(--radius) + 4px);\n}\n\n@layer base {\n  * {\n    @apply border-border outline-ring/50;\n  }\n  body {\n    @apply bg-background text-foreground;\n  }\n}\n"
  },
  {
    "id": "sunset-horizon",
    "label": "Sunset Horizon",
    "css": "/* Sunset Horizon — copied from https://tweakcn.com (Tailwind v4 / oklch export shape). */\n/* Only CSS custom-property declarations matter; selectors are shown for realism. */\n\n@import \"tailwindcss\";\n\n@custom-variant dark (&:is(.dark *));\n\n:root {\n  --background: #fff9f5;\n  --foreground: #3d3436;\n  --card: #ffffff;\n  --card-foreground: #3d3436;\n  --popover: #ffffff;\n  --popover-foreground: #3d3436;\n  --primary: #ff7e5f;\n  --primary-foreground: #ffffff;\n  --secondary: #ffedea;\n  --secondary-foreground: #b35340;\n  --muted: #fff0eb;\n  --muted-foreground: #78716C;\n  --accent: #feb47b;\n  --accent-foreground: #3d3436;\n  --destructive: #e63946;\n  --destructive-foreground: #ffffff;\n  --border: #ffe0d6;\n  --input: #ffe0d6;\n  --ring: #ff7e5f;\n  --chart-1: #ff7e5f;\n  --chart-2: #feb47b;\n  --chart-3: #ffcaa7;\n  --chart-4: #ffad8f;\n  --chart-5: #ce6a57;\n  --radius: 0.625rem;\n  --sidebar: #fff0eb;\n  --sidebar-foreground: #3d3436;\n  --sidebar-primary: #ff7e5f;\n  --sidebar-primary-foreground: #ffffff;\n  --sidebar-accent: #feb47b;\n  --sidebar-accent-foreground: #3d3436;\n  --sidebar-border: #ffe0d6;\n  --sidebar-ring: #ff7e5f;\n  --font-sans: Montserrat, sans-serif;\n  --font-serif: Merriweather, serif;\n  --font-mono: Ubuntu Mono, monospace;\n  --shadow-color: hsl(0 0% 0%);\n  --shadow-opacity: 0.09;\n  --shadow-blur: 12px;\n  --shadow-spread: -3px;\n  --shadow-offset-x: 0px;\n  --shadow-offset-y: 6px;\n}\n\n.dark {\n  --background: #2a2024;\n  --foreground: #f2e9e4;\n  --card: #392f35;\n  --card-foreground: #f2e9e4;\n  --popover: #392f35;\n  --popover-foreground: #f2e9e4;\n  --primary: #ff7e5f;\n  --primary-foreground: #ffffff;\n  --secondary: #463a41;\n  --secondary-foreground: #f2e9e4;\n  --muted: #30272c;\n  --muted-foreground: #d7c6bc;\n  --accent: #feb47b;\n  --accent-foreground: #2a2024;\n  --destructive: #e63946;\n  --destructive-foreground: #ffffff;\n  --border: #463a41;\n  --input: #463a41;\n  --ring: #ff7e5f;\n  --chart-1: #ff7e5f;\n  --chart-2: #feb47b;\n  --chart-3: #ffcaa7;\n  --chart-4: #ffad8f;\n  --chart-5: #ce6a57;\n  --radius: 0.625rem;\n  --sidebar: #2a2024;\n  --sidebar-foreground: #f2e9e4;\n  --sidebar-primary: #ff7e5f;\n  --sidebar-primary-foreground: #ffffff;\n  --sidebar-accent: #feb47b;\n  --sidebar-accent-foreground: #2a2024;\n  --sidebar-border: #463a41;\n  --sidebar-ring: #ff7e5f;\n}\n\n@theme inline {\n  --color-background: var(--background);\n  --color-foreground: var(--foreground);\n  --color-card: var(--card);\n  --color-card-foreground: var(--card-foreground);\n  --color-popover: var(--popover);\n  --color-popover-foreground: var(--popover-foreground);\n  --color-primary: var(--primary);\n  --color-primary-foreground: var(--primary-foreground);\n  --color-secondary: var(--secondary);\n  --color-secondary-foreground: var(--secondary-foreground);\n  --color-muted: var(--muted);\n  --color-muted-foreground: var(--muted-foreground);\n  --color-accent: var(--accent);\n  --color-accent-foreground: var(--accent-foreground);\n  --color-destructive: var(--destructive);\n  --color-destructive-foreground: var(--destructive-foreground);\n  --color-border: var(--border);\n  --color-input: var(--input);\n  --color-ring: var(--ring);\n  --color-chart-1: var(--chart-1);\n  --color-chart-2: var(--chart-2);\n  --color-chart-3: var(--chart-3);\n  --color-chart-4: var(--chart-4);\n  --color-chart-5: var(--chart-5);\n  --color-sidebar: var(--sidebar);\n  --color-sidebar-foreground: var(--sidebar-foreground);\n  --color-sidebar-primary: var(--sidebar-primary);\n  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);\n  --color-sidebar-accent: var(--sidebar-accent);\n  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);\n  --color-sidebar-border: var(--sidebar-border);\n  --color-sidebar-ring: var(--sidebar-ring);\n  --radius-sm: calc(var(--radius) - 4px);\n  --radius-md: calc(var(--radius) - 2px);\n  --radius-lg: var(--radius);\n  --radius-xl: calc(var(--radius) + 4px);\n}\n\n@layer base {\n  * {\n    @apply border-border outline-ring/50;\n  }\n  body {\n    @apply bg-background text-foreground;\n  }\n}\n"
  },
  {
    "id": "vercel",
    "label": "Vercel",
    "css": "/* Vercel — copied from https://tweakcn.com (Tailwind v4 / oklch export shape). */\n/* Only CSS custom-property declarations matter; selectors are shown for realism. */\n\n@import \"tailwindcss\";\n\n@custom-variant dark (&:is(.dark *));\n\n:root {\n  --background: oklch(0.99 0 0);\n  --foreground: oklch(0 0 0);\n  --card: oklch(1.00 0 0);\n  --card-foreground: oklch(0 0 0);\n  --popover: oklch(0.99 0 0);\n  --popover-foreground: oklch(0 0 0);\n  --primary: oklch(0 0 0);\n  --primary-foreground: oklch(1.00 0 0);\n  --secondary: oklch(0.94 0 0);\n  --secondary-foreground: oklch(0 0 0);\n  --muted: oklch(0.97 0 0);\n  --muted-foreground: oklch(0.44 0 0);\n  --accent: oklch(0.94 0 0);\n  --accent-foreground: oklch(0 0 0);\n  --destructive: oklch(0.63 0.19 23.03);\n  --destructive-foreground: oklch(1.00 0 0);\n  --border: oklch(0.92 0 0);\n  --input: oklch(0.94 0 0);\n  --ring: oklch(0 0 0);\n  --chart-1: oklch(0.81 0.17 75.35);\n  --chart-2: oklch(0.55 0.22 264.53);\n  --chart-3: oklch(0.72 0 0);\n  --chart-4: oklch(0.92 0 0);\n  --chart-5: oklch(0.56 0 0);\n  --sidebar: oklch(0.99 0 0);\n  --sidebar-foreground: oklch(0 0 0);\n  --sidebar-primary: oklch(0 0 0);\n  --sidebar-primary-foreground: oklch(1.00 0 0);\n  --sidebar-accent: oklch(0.94 0 0);\n  --sidebar-accent-foreground: oklch(0 0 0);\n  --sidebar-border: oklch(0.94 0 0);\n  --sidebar-ring: oklch(0 0 0);\n  --font-sans: Geist, sans-serif;\n  --font-serif: Georgia, serif;\n  --font-mono: Geist Mono, monospace;\n  --radius: 0.5rem;\n  --shadow-color: hsl(0 0% 0%);\n  --shadow-opacity: 0.18;\n  --shadow-blur: 2px;\n  --shadow-spread: 0px;\n  --shadow-offset-x: 0px;\n  --shadow-offset-y: 1px;\n}\n\n.dark {\n  --background: oklch(0 0 0);\n  --foreground: oklch(1.00 0 0);\n  --card: oklch(0.14 0 0);\n  --card-foreground: oklch(1.00 0 0);\n  --popover: oklch(0.18 0 0);\n  --popover-foreground: oklch(1.00 0 0);\n  --primary: oklch(1.00 0 0);\n  --primary-foreground: oklch(0 0 0);\n  --secondary: oklch(0.25 0 0);\n  --secondary-foreground: oklch(1.00 0 0);\n  --muted: oklch(0.23 0 0);\n  --muted-foreground: oklch(0.72 0 0);\n  --accent: oklch(0.32 0 0);\n  --accent-foreground: oklch(1.00 0 0);\n  --destructive: oklch(0.69 0.20 23.91);\n  --destructive-foreground: oklch(0 0 0);\n  --border: oklch(0.26 0 0);\n  --input: oklch(0.32 0 0);\n  --ring: oklch(0.72 0 0);\n  --chart-1: oklch(0.81 0.17 75.35);\n  --chart-2: oklch(0.58 0.21 260.84);\n  --chart-3: oklch(0.56 0 0);\n  --chart-4: oklch(0.44 0 0);\n  --chart-5: oklch(0.92 0 0);\n  --sidebar: oklch(0.18 0 0);\n  --sidebar-foreground: oklch(1.00 0 0);\n  --sidebar-primary: oklch(1.00 0 0);\n  --sidebar-primary-foreground: oklch(0 0 0);\n  --sidebar-accent: oklch(0.32 0 0);\n  --sidebar-accent-foreground: oklch(1.00 0 0);\n  --sidebar-border: oklch(0.32 0 0);\n  --sidebar-ring: oklch(0.72 0 0);\n  --font-sans: Geist, sans-serif;\n  --font-serif: Georgia, serif;\n  --font-mono: Geist Mono, monospace;\n}\n\n@theme inline {\n  --color-background: var(--background);\n  --color-foreground: var(--foreground);\n  --color-card: var(--card);\n  --color-card-foreground: var(--card-foreground);\n  --color-popover: var(--popover);\n  --color-popover-foreground: var(--popover-foreground);\n  --color-primary: var(--primary);\n  --color-primary-foreground: var(--primary-foreground);\n  --color-secondary: var(--secondary);\n  --color-secondary-foreground: var(--secondary-foreground);\n  --color-muted: var(--muted);\n  --color-muted-foreground: var(--muted-foreground);\n  --color-accent: var(--accent);\n  --color-accent-foreground: var(--accent-foreground);\n  --color-destructive: var(--destructive);\n  --color-destructive-foreground: var(--destructive-foreground);\n  --color-border: var(--border);\n  --color-input: var(--input);\n  --color-ring: var(--ring);\n  --color-chart-1: var(--chart-1);\n  --color-chart-2: var(--chart-2);\n  --color-chart-3: var(--chart-3);\n  --color-chart-4: var(--chart-4);\n  --color-chart-5: var(--chart-5);\n  --color-sidebar: var(--sidebar);\n  --color-sidebar-foreground: var(--sidebar-foreground);\n  --color-sidebar-primary: var(--sidebar-primary);\n  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);\n  --color-sidebar-accent: var(--sidebar-accent);\n  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);\n  --color-sidebar-border: var(--sidebar-border);\n  --color-sidebar-ring: var(--sidebar-ring);\n  --radius-sm: calc(var(--radius) - 4px);\n  --radius-md: calc(var(--radius) - 2px);\n  --radius-lg: var(--radius);\n  --radius-xl: calc(var(--radius) + 4px);\n}\n\n@layer base {\n  * {\n    @apply border-border outline-ring/50;\n  }\n  body {\n    @apply bg-background text-foreground;\n  }\n}\n"
  },
  {
    "id": "darkmatter",
    "label": "Darkmatter",
    "css": "/* Darkmatter — copied from https://tweakcn.com (Tailwind v4 / oklch export shape). */\n/* Only CSS custom-property declarations matter; selectors are shown for realism. */\n\n@import \"tailwindcss\";\n\n@custom-variant dark (&:is(.dark *));\n\n:root {\n  --background: #ffffff;\n  --foreground: #111827;\n  --card: #ffffff;\n  --card-foreground: #111827;\n  --popover: #ffffff;\n  --popover-foreground: #111827;\n  --primary: #d87943;\n  --primary-foreground: #ffffff;\n  --secondary: #527575;\n  --secondary-foreground: #ffffff;\n  --muted: #f3f4f6;\n  --muted-foreground: #6b7280;\n  --accent: #eeeeee;\n  --accent-foreground: #111827;\n  --destructive: #ef4444;\n  --destructive-foreground: #fafafa;\n  --border: #e5e7eb;\n  --input: #e5e7eb;\n  --ring: #d87943;\n  --chart-1: #5f8787;\n  --chart-2: #e78a53;\n  --chart-3: #fbcb97;\n  --chart-4: #888888;\n  --chart-5: #999999;\n  --sidebar: #f3f4f6;\n  --sidebar-foreground: #111827;\n  --sidebar-primary: #d87943;\n  --sidebar-primary-foreground: #ffffff;\n  --sidebar-accent: #ffffff;\n  --sidebar-accent-foreground: #111827;\n  --sidebar-border: #e5e7eb;\n  --sidebar-ring: #d87943;\n  --font-sans: Geist Mono, ui-monospace, monospace;\n  --font-serif: serif;\n  --font-mono: JetBrains Mono, monospace;\n  --radius: 0.75rem;\n  --shadow-color: #000000;\n  --shadow-opacity: 0.05;\n  --shadow-blur: 4px;\n  --shadow-spread: 0px;\n  --shadow-offset-x: 0px;\n  --shadow-offset-y: 1px;\n  --letter-spacing: 0rem;\n  --spacing: 0.25rem;\n}\n\n.dark {\n  --background: #121113;\n  --foreground: #c1c1c1;\n  --card: #121212;\n  --card-foreground: #c1c1c1;\n  --popover: #121113;\n  --popover-foreground: #c1c1c1;\n  --primary: #e78a53;\n  --primary-foreground: #121113;\n  --secondary: #5f8787;\n  --secondary-foreground: #121113;\n  --muted: #222222;\n  --muted-foreground: #888888;\n  --accent: #333333;\n  --accent-foreground: #c1c1c1;\n  --destructive: #5f8787;\n  --destructive-foreground: #121113;\n  --border: #222222;\n  --input: #222222;\n  --ring: #e78a53;\n  --chart-1: #5f8787;\n  --chart-2: #e78a53;\n  --chart-3: #fbcb97;\n  --chart-4: #888888;\n  --chart-5: #999999;\n  --sidebar: #121212;\n  --sidebar-foreground: #c1c1c1;\n  --sidebar-primary: #e78a53;\n  --sidebar-primary-foreground: #121113;\n  --sidebar-accent: #333333;\n  --sidebar-accent-foreground: #c1c1c1;\n  --sidebar-border: #222222;\n  --sidebar-ring: #e78a53;\n  --shadow-color: #000000;\n}\n\n@theme inline {\n  --color-background: var(--background);\n  --color-foreground: var(--foreground);\n  --color-card: var(--card);\n  --color-card-foreground: var(--card-foreground);\n  --color-popover: var(--popover);\n  --color-popover-foreground: var(--popover-foreground);\n  --color-primary: var(--primary);\n  --color-primary-foreground: var(--primary-foreground);\n  --color-secondary: var(--secondary);\n  --color-secondary-foreground: var(--secondary-foreground);\n  --color-muted: var(--muted);\n  --color-muted-foreground: var(--muted-foreground);\n  --color-accent: var(--accent);\n  --color-accent-foreground: var(--accent-foreground);\n  --color-destructive: var(--destructive);\n  --color-destructive-foreground: var(--destructive-foreground);\n  --color-border: var(--border);\n  --color-input: var(--input);\n  --color-ring: var(--ring);\n  --color-chart-1: var(--chart-1);\n  --color-chart-2: var(--chart-2);\n  --color-chart-3: var(--chart-3);\n  --color-chart-4: var(--chart-4);\n  --color-chart-5: var(--chart-5);\n  --color-sidebar: var(--sidebar);\n  --color-sidebar-foreground: var(--sidebar-foreground);\n  --color-sidebar-primary: var(--sidebar-primary);\n  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);\n  --color-sidebar-accent: var(--sidebar-accent);\n  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);\n  --color-sidebar-border: var(--sidebar-border);\n  --color-sidebar-ring: var(--sidebar-ring);\n  --color-letter-spacing: var(--letter-spacing);\n  --radius-sm: calc(var(--radius) - 4px);\n  --radius-md: calc(var(--radius) - 2px);\n  --radius-lg: var(--radius);\n  --radius-xl: calc(var(--radius) + 4px);\n}\n\n@layer base {\n  * {\n    @apply border-border outline-ring/50;\n  }\n  body {\n    @apply bg-background text-foreground;\n  }\n}\n"
  },
  {
    "id": "soft-pop",
    "label": "Soft Pop",
    "css": "/* Soft Pop — copied from https://tweakcn.com (Tailwind v4 / oklch export shape). */\n/* Only CSS custom-property declarations matter; selectors are shown for realism. */\n\n@import \"tailwindcss\";\n\n@custom-variant dark (&:is(.dark *));\n\n:root {\n  --background: #f7f9f3;\n  --foreground: #000000;\n  --card: #ffffff;\n  --card-foreground: #000000;\n  --popover: #ffffff;\n  --popover-foreground: #000000;\n  --primary: #4f46e5;\n  --primary-foreground: #ffffff;\n  --secondary: #14b8a6;\n  --secondary-foreground: #ffffff;\n  --muted: #f0f0f0;\n  --muted-foreground: #333333;\n  --accent: #f59e0b;\n  --accent-foreground: #000000;\n  --destructive: #ef4444;\n  --destructive-foreground: #ffffff;\n  --border: #000000;\n  --input: #737373;\n  --ring: #a5b4fc;\n  --chart-1: #4f46e5;\n  --chart-2: #14b8a6;\n  --chart-3: #f59e0b;\n  --chart-4: #ec4899;\n  --chart-5: #22c55e;\n  --sidebar: #f7f9f3;\n  --sidebar-foreground: #000000;\n  --sidebar-primary: #4f46e5;\n  --sidebar-primary-foreground: #ffffff;\n  --sidebar-accent: #f59e0b;\n  --sidebar-accent-foreground: #000000;\n  --sidebar-border: #000000;\n  --sidebar-ring: #a5b4fc;\n  --font-sans: DM Sans, sans-serif;\n  --font-serif: DM Sans, sans-serif;\n  --font-mono: Space Mono, monospace;\n  --radius: 1rem;\n  --shadow-color: #1a1a1a;\n  --shadow-opacity: 0.05;\n  --shadow-blur: 0px;\n  --shadow-spread: 0px;\n  --shadow-offset-x: 0px;\n  --shadow-offset-y: 0px;\n  --letter-spacing: normal;\n  --spacing: 0.25rem;\n}\n\n.dark {\n  --background: #000000;\n  --foreground: #ffffff;\n  --card: #1a212b;\n  --card-foreground: #ffffff;\n  --popover: #1a212b;\n  --popover-foreground: #ffffff;\n  --primary: #818cf8;\n  --primary-foreground: #000000;\n  --secondary: #2dd4bf;\n  --secondary-foreground: #000000;\n  --muted: #333333;\n  --muted-foreground: #cccccc;\n  --accent: #fcd34d;\n  --accent-foreground: #000000;\n  --destructive: #f87171;\n  --destructive-foreground: #000000;\n  --border: #545454;\n  --input: #ffffff;\n  --ring: #818cf8;\n  --chart-1: #818cf8;\n  --chart-2: #2dd4bf;\n  --chart-3: #fcd34d;\n  --chart-4: #f472b6;\n  --chart-5: #4ade80;\n  --sidebar: #000000;\n  --sidebar-foreground: #ffffff;\n  --sidebar-primary: #818cf8;\n  --sidebar-primary-foreground: #000000;\n  --sidebar-accent: #fcd34d;\n  --sidebar-accent-foreground: #000000;\n  --sidebar-border: #ffffff;\n  --sidebar-ring: #818cf8;\n  --font-sans: DM Sans, sans-serif;\n  --font-serif: DM Sans, sans-serif;\n  --font-mono: Space Mono, monospace;\n  --radius: 1rem;\n  --shadow-color: #1a1a1a;\n  --shadow-opacity: 0.05;\n  --shadow-blur: 0px;\n  --shadow-spread: 0px;\n  --shadow-offset-x: 0px;\n  --shadow-offset-y: 0px;\n  --letter-spacing: normal;\n  --spacing: 0.25rem;\n}\n\n@theme inline {\n  --color-background: var(--background);\n  --color-foreground: var(--foreground);\n  --color-card: var(--card);\n  --color-card-foreground: var(--card-foreground);\n  --color-popover: var(--popover);\n  --color-popover-foreground: var(--popover-foreground);\n  --color-primary: var(--primary);\n  --color-primary-foreground: var(--primary-foreground);\n  --color-secondary: var(--secondary);\n  --color-secondary-foreground: var(--secondary-foreground);\n  --color-muted: var(--muted);\n  --color-muted-foreground: var(--muted-foreground);\n  --color-accent: var(--accent);\n  --color-accent-foreground: var(--accent-foreground);\n  --color-destructive: var(--destructive);\n  --color-destructive-foreground: var(--destructive-foreground);\n  --color-border: var(--border);\n  --color-input: var(--input);\n  --color-ring: var(--ring);\n  --color-chart-1: var(--chart-1);\n  --color-chart-2: var(--chart-2);\n  --color-chart-3: var(--chart-3);\n  --color-chart-4: var(--chart-4);\n  --color-chart-5: var(--chart-5);\n  --color-sidebar: var(--sidebar);\n  --color-sidebar-foreground: var(--sidebar-foreground);\n  --color-sidebar-primary: var(--sidebar-primary);\n  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);\n  --color-sidebar-accent: var(--sidebar-accent);\n  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);\n  --color-sidebar-border: var(--sidebar-border);\n  --color-sidebar-ring: var(--sidebar-ring);\n  --color-letter-spacing: var(--letter-spacing);\n  --radius-sm: calc(var(--radius) - 4px);\n  --radius-md: calc(var(--radius) - 2px);\n  --radius-lg: var(--radius);\n  --radius-xl: calc(var(--radius) + 4px);\n}\n\n@layer base {\n  * {\n    @apply border-border outline-ring/50;\n  }\n  body {\n    @apply bg-background text-foreground;\n  }\n}\n"
  },
  {
    "id": "sage-garden",
    "label": "Sage Garden",
    "css": "/* Sage Garden — copied from https://tweakcn.com (Tailwind v4 / oklch export shape). */\n/* Only CSS custom-property declarations matter; selectors are shown for realism. */\n\n@import \"tailwindcss\";\n\n@custom-variant dark (&:is(.dark *));\n\n:root {\n  --background: #f8f7f4;\n  --foreground: #1a1f2e;\n  --card: #ffffff;\n  --card-foreground: #1a1f2e;\n  --popover: #ffffff;\n  --popover-foreground: #1a1f2e;\n  --primary: #7c9082;\n  --primary-foreground: #ffffff;\n  --secondary: #ced4bf;\n  --secondary-foreground: #1a1f2e;\n  --muted: #e8e6e1;\n  --muted-foreground: #6b7280;\n  --accent: #bfc9bb;\n  --accent-foreground: #1a1f2e;\n  --destructive: #c73e3a;\n  --destructive-foreground: #ffffff;\n  --border: #e8e6e1;\n  --input: #ffffff;\n  --ring: #7c9082;\n  --chart-1: #7c9082;\n  --chart-2: #a0aa88;\n  --chart-3: #8b9d83;\n  --chart-4: #6b7280;\n  --chart-5: #e8e6e1;\n  --sidebar: #fafaf8;\n  --sidebar-foreground: #1a1f2e;\n  --sidebar-primary: #7c9082;\n  --sidebar-primary-foreground: #ffffff;\n  --sidebar-accent: #e8e6e1;\n  --sidebar-accent-foreground: #1a1f2e;\n  --sidebar-border: #e8e6e1;\n  --sidebar-ring: #7c9082;\n  --font-sans: Antic, ui-sans-serif, sans-serif, system-ui;\n  --font-serif: Signifier, Georgia, serif;\n  --font-mono: JetBrains Mono, Courier New, monospace;\n  --radius: 0.35rem;\n  --shadow-color: #1a1f2e;\n  --shadow-opacity: 0.04;\n  --shadow-blur: 2px;\n  --shadow-spread: 0px;\n  --shadow-offset-x: 0px;\n  --shadow-offset-y: 1px;\n  --letter-spacing: 0em;\n  --spacing: 0.23rem;\n}\n\n.dark {\n  --background: #0a0a0a;\n  --foreground: #f5f5f5;\n  --card: #121212;\n  --card-foreground: #f5f5f5;\n  --popover: #121212;\n  --popover-foreground: #f5f5f5;\n  --primary: #7c9082;\n  --primary-foreground: #000000;\n  --secondary: #1a1a1a;\n  --secondary-foreground: #f5f5f5;\n  --muted: #1a1a1a;\n  --muted-foreground: #a0a0a0;\n  --accent: #36443a;\n  --accent-foreground: #f5f5f5;\n  --destructive: #ef4444;\n  --destructive-foreground: #ffffff;\n  --border: #2a2a2a;\n  --input: #121212;\n  --ring: #7c9082;\n  --chart-1: #7c9082;\n  --chart-2: #a0aa88;\n  --chart-3: #8b9d83;\n  --chart-4: #6b7280;\n  --chart-5: #5a6b5e;\n  --sidebar: #0f0f0f;\n  --sidebar-foreground: #f5f5f5;\n  --sidebar-primary: #7c9082;\n  --sidebar-primary-foreground: #ffffff;\n  --sidebar-accent: #1a1a1a;\n  --sidebar-accent-foreground: #f5f5f5;\n  --sidebar-border: #2a2a2a;\n  --sidebar-ring: #7c9082;\n  --shadow-color: #000000;\n}\n\n@theme inline {\n  --color-background: var(--background);\n  --color-foreground: var(--foreground);\n  --color-card: var(--card);\n  --color-card-foreground: var(--card-foreground);\n  --color-popover: var(--popover);\n  --color-popover-foreground: var(--popover-foreground);\n  --color-primary: var(--primary);\n  --color-primary-foreground: var(--primary-foreground);\n  --color-secondary: var(--secondary);\n  --color-secondary-foreground: var(--secondary-foreground);\n  --color-muted: var(--muted);\n  --color-muted-foreground: var(--muted-foreground);\n  --color-accent: var(--accent);\n  --color-accent-foreground: var(--accent-foreground);\n  --color-destructive: var(--destructive);\n  --color-destructive-foreground: var(--destructive-foreground);\n  --color-border: var(--border);\n  --color-input: var(--input);\n  --color-ring: var(--ring);\n  --color-chart-1: var(--chart-1);\n  --color-chart-2: var(--chart-2);\n  --color-chart-3: var(--chart-3);\n  --color-chart-4: var(--chart-4);\n  --color-chart-5: var(--chart-5);\n  --color-sidebar: var(--sidebar);\n  --color-sidebar-foreground: var(--sidebar-foreground);\n  --color-sidebar-primary: var(--sidebar-primary);\n  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);\n  --color-sidebar-accent: var(--sidebar-accent);\n  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);\n  --color-sidebar-border: var(--sidebar-border);\n  --color-sidebar-ring: var(--sidebar-ring);\n  --color-letter-spacing: var(--letter-spacing);\n  --radius-sm: calc(var(--radius) - 4px);\n  --radius-md: calc(var(--radius) - 2px);\n  --radius-lg: var(--radius);\n  --radius-xl: calc(var(--radius) + 4px);\n}\n\n@layer base {\n  * {\n    @apply border-border outline-ring/50;\n  }\n  body {\n    @apply bg-background text-foreground;\n  }\n}\n"
  }
];

    // ---------------------------------------------------------------------
    // Dictionaries
    // ---------------------------------------------------------------------
    /**
 * Browser dictionaries. `zh` is the key-set source of truth; every other locale
 * must carry the same keys.
 *
 * Kept as a plain object literal inside `client.js` because the client module
 * system has no JSON import and the plugin ships no build step.
 */
const DICTIONARIES = {
  zh: {
    nav: '自定义主题',
    'hero.eyebrow': 'APPEARANCE ATELIER · 外观工坊',
    'hero.title': '把每一次对话，调成你的颜色。',
    'hero.subtitle': '主题、壁纸、液态玻璃与动效，都收进这一间属于你的外观工作室。',
    'hero.live': '主题生效中',
    'hero.paused': '主题已暂停',
    'hero.empty': '等待第一套主题',
    'hero.tokens': '{count} 个设计令牌',
    'nav.overview': '概览',
    'nav.themes': '主题',
    'nav.canvas': '背景与玻璃',
    'nav.motion': '动效与启动',
    'nav.precision': '精调与诊断',
    'group.overview.title': '体验开关',
    'group.overview.hint': '一键掌控配色、星云思考滑条与随身调色浮窗。',
    'group.themes.title': '主题工作室',
    'group.themes.hint': '从 42 套策展配色中挑选，或用调色盘、CSS 与主题库创造自己的风格。',
    'group.canvas.title': '氛围画布',
    'group.canvas.hint': '让窗口成为一幅会呼吸的画，并给输入框一层恰到好处的玻璃质感。',
    'group.motion.title': '动效与开场',
    'group.motion.hint': '控制回复的呼吸感，以及每次启动 DSH 时第一眼的仪式感。',
    'group.precision.title': '精调与诊断',
    'group.precision.hint': '分享、映射、对比度与运行状态，把每一处细节都调到心安。',
    'conversation.nav': '对话与项目',
    'conversation.menu': '删除对话…',
    'conversation.trash': '对话回收站',
    'conversation.trashHint': '点击侧栏工作区标题旁的「多选对话」，或打开对话的「⋯」菜单。移入回收站的对话可在这里恢复。',
    'conversation.batch.start': '多选对话',
    'conversation.batch.all': '全选',
    'conversation.batch.allHint': '全选已展开列表中的对话',
    'conversation.batch.clear': '取消全选',
    'conversation.batch.count': '已选 {count}',
    'conversation.batch.delete': '删除',
    'conversation.batch.exit': '退出多选（Esc）',
    'conversation.batch.title': '将 {count} 条对话移入回收站？',
    'conversation.confirm.batch': '请核对以下对话。项目文件会保留，已删除的对话可在「设置 → 对话与项目」中恢复。',
    'conversation.batch.progress': '正在处理 {done} / {count}',
    'conversation.batch.done': '已处理 {count} 条对话',
    'conversation.batch.summary': '已移入回收站 {moved} 条，等待搬移 {queued} 条，未完成 {failed} 条。',
    'conversation.batch.retry': '关闭后，列表中仍可见的未完成对话会保持选中，方便重试。',
    'conversation.error.archived': '这条对话已在其他位置归档，已跳过。',
    'conversation.projects': '工作区项目',
    'conversation.projectsHint': '删除工作区及对话时，默认把未归档对话移入回收站。项目目录默认保留。',
    'conversation.empty': '回收站为空',
    'conversation.untitled': '未命名对话',
    'conversation.action.queue': '移入回收站',
    'conversation.action.restore': '恢复对话',
    'conversation.action.project': '删除工作区及对话',
    'conversation.confirm.queue': '将「{name}」移入可恢复的回收站。原工作区里的文件会保留。',
    'conversation.confirm.restore': '将「{name}」恢复到会话列表。',
    'conversation.confirm.project': '移除「{name}」前会先处理以下对话。若有未完成的对话，将保留工作区。',
    'conversation.close': '关闭',
    'conversation.cancel': '取消',
    'conversation.working': '正在处理…',
    'conversation.restored': '对话已恢复。',
    'conversation.removedProject': '已移除工作区，项目目录已保留。',
    'conversation.trashed': '已移入回收站',
    'conversation.queued': '对话已从列表隐藏。会话释放后，打开回收站或重启 DSH 可继续搬移。',
    'conversation.waiting': '等待搬移，可撤回',
    'conversation.error.active': '仍有正在运行或被占用的会话。请在任务结束后重试。',
    'conversation.error.dependent': '另一个派生对话仍依赖这条记录，已保留。',
    'conversation.error.unsupported': '当前会话存储不支持此操作。',
    'conversation.error.changed': '记录或目录已改变。请关闭窗口，重新核对。',
    'conversation.error.missing': '没有找到这条对话的记录。',
    'conversation.error.conflict': '已有同 ID 的对话，无法覆盖恢复。',
    'conversation.error.unavailable': '当前 DSH 宿主未加载回收站服务。',
    'conversation.error.reload': '宿主可能仍在运行旧版主题。请在插件管理器中停用并重新启用「自定义主题」，再试一次。',
    'conversation.error.failed': '操作没有完成，请刷新后重试。',
    'conversation.error.confirmation': '完整路径与预览不符。请重新确认。',
    'conversation.error.protected': '该目录受保护、不可用或包含多个工作目录，仅可处理对话和工作区登记。',
    'conversation.error.shared': '另一个工作区也使用该目录或与其嵌套。已禁止删除目录。',
    'conversation.error.partial': '清理目录时遇到错误，部分文件可能已删除。请核对目录后再继续。',
    'conversation.error.refresh': '请重新加载客户端以刷新对话列表。',
    'conversation.result': '对话处理结果',
    'conversation.project.menu': '删除工作区及对话…',
    'conversation.project.count': '将处理 {count} 条对话，保留 {archived} 条已归档记录。',
    'conversation.project.kept': '工作区清理未完成。请核对处理结果后再试。',
    'conversation.project.result': '工作区处理结果',
    'conversation.action.projectPurge': '彻底删除对话并移除工作区',
    'conversation.purge.title': '彻底删除 {count} 条对话？',
    'conversation.purge.option': '彻底删除对话及原始会话文件',
    'conversation.purge.hint': '跳过回收站。会清除会话目录、关联的子智能体记录和旁支对话，删除后不可恢复。',
    'conversation.purge.noUndo': '会话原始文件会被永久清除，项目目录和代码文件保留。',
    'conversation.purge.ack': '我确认永久删除以上对话',
    'conversation.purge.all': '清空回收站…',
    'conversation.action.purge': '彻底删除',
    'conversation.purge.summary': '已彻底删除 {purged} 条，未完成 {failed} 条。',
    'conversation.recoverable': '默认移入回收站，可从「设置 → 对话与项目」恢复。',
    'conversation.files.option': '同时永久删除整个项目目录',
    'conversation.files.hint': '包含源代码、隐藏文件和未提交的修改。文件不进入回收站，删除后不可恢复。',
    'conversation.files.type': '输入上方完整目录路径以确认',
    'conversation.action.files': '永久删除目录并移除工作区',
    'conversation.files.removed': '工作区及项目目录已删除。',
    'reasoning.label': '思考程度',
    'reasoning.enable': '启用思考程度滑条',
    'reasoning.hint': '在模型菜单里拖动预览，松开选定档位，按 Esc 取消。关闭滑条后恢复原生推理等级菜单。',
    'reasoning.default': '随供应商',
    'reasoning.error': '思考程度未能应用，请再试一次。',
    'intro.title': '从 tweakcn 导入主题',
    'intro.hint1': '在',
    'intro.hint2': '挑选或调好一套主题，点「复制主题 / Copy theme」把 CSS 粘贴到下面即可。',
    'intro.rule': '只会读取 CSS 变量声明（--primary: … 这种），并映射到 Harness 自己的设计令牌；选择器、@apply 等规则一律忽略，粘贴内容不会作为样式表插入页面。',
    'motion.enable': '流式回复与交互动效',
    'motion.hint': '回复的新文字短暂淡入，输入框按钮有悬停和按压反馈。跟随系统的减少动态效果设置。',
    'paste.title': '主题 CSS',
    'paste.placeholder': ':root {\n  --background: oklch(0.98 0.004 95);\n  --primary: oklch(0.62 0.14 39);\n  …\n}\n\n.dark {\n  --background: oklch(0.29 0 0);\n  --primary: oklch(0.76 0 0);\n  …\n}',
    'paste.apply': '应用主题',
    'paste.reset': '恢复默认',
    'paste.showDetail': '查看映射（{count}）',
    'paste.hideDetail': '收起映射',
    'paste.loadApplied': '载入已应用',
    'preset.label': '内置预设',
    'preset.placeholder': '选一个预设…',
    'gallery.title': '主题画廊',
    'gallery.hint': '点一张卡片把它的 CSS 填进下面的输入框（不会直接生效）。左边是浅色配色，右边是深色。',
    'master.title': '启用自定义主题',
    'master.active': '正在使用你的主题配色。关掉可以临时看看原生外观。',
    'master.suspended': '已暂时关闭，配色保留着。打开就恢复。',
    'master.empty': '还没有可用的主题，先从下面的画廊挑一个或者粘贴一份。',
    'master.on': '已重新启用主题。',
    'master.off': '已暂时关闭主题（配色保留，随时可以打开）。',
    'audit.title': '可读性检查（{mode}）',
    'audit.light': '浅色',
    'audit.dark': '深色',
    'audit.hint': '按 WCAG 2.1 计算文字与底色的对比度：正文要 4.5:1，小字注释 3:1。数值偏低说明这套主题在某个位置看着会有点糊。',
    'audit.allPass': '全部达标',
    'audit.failing': '{count} 项偏低',
    'audit.skipped': '这项主题没提供对应的颜色，沿用 Harness 默认值。',
    'audit.pair.body': '正文',
    'audit.pair.secondary': '次要文字',
    'audit.pair.card': '卡片文字',
    'audit.pair.input': '输入框',
    'audit.pair.button': '主按钮',
    'audit.pair.link': '链接',
    'audit.pair.error': '错误提示',
    'audit.pair.caption': '极小注释',
    'share.hint': '把下面这段分享码发给别人，对方粘进上面的输入框就能得到一模一样的主题（配色 + 映射选项）。',
    'share.copy': '复制分享码',
    'share.copiedShort': '已复制',
    'share.copied': '分享码已复制到剪贴板。',
    'share.copyFailed': '浏览器不允许直接写剪贴板，请手动选中上面那段文字复制。',
    'mapping.title': '映射选项',
    'mapping.hint': '主题里的颜色会映射到 Harness 的界面令牌。这些开关控制额外接管哪些部分。',
    'mapping.borders': '接管边框颜色',
    'mapping.fonts': '接管字体（可能让中文变粗，默认关闭；建议保持关闭）',
    'mapping.radius': '按主题圆角换算圆角档位',
    'mapping.extras': '接管代码块、滚动条、悬停等细节',
    'mapping.statusTint': '用主题配色给成功 / 警告状态上色',
    'mapping.companion': '单套配色时自动推导另一套（浅色 / 深色）',
    'warn.singleScheme': '这套主题的浅色和深色块是同一套配色，切换深浅色看不出区别；已开启「自动推导另一套」。',
    'bg.title': '自定义背景与液态玻璃',
    'bg.hint': '给整个窗口铺一层图片或视频背景，并可选把输入框变成毛玻璃。参数实时生效。',
    'bg.enable': '启用自定义背景',
    'bg.kind': '类型',
    'bg.kindLive': '动态（内置场景）',
    'bg.kindImage': '图片',
    'bg.kindVideo': '视频',
    'bg.liveHint': '纯 CSS 生成的动态背景：不用下载、不联网、不占显存做解码。动效由 GPU 合成，不会拖慢流式回复。',
    'bg.liveSpeed': '流动速度',
    'bg.liveIntensity': '场景浓度',
    'bg.liveMotion': '系统开启「减少动态效果」时会自动冻结成静态画面（这是刻意的：这类呼吸感渐变正是该设置要停的东西）。',
    'bg.scene.aurora': '极光',
    'bg.scene.mesh': '网格渐变',
    'bg.scene.starfield': '星野',
    'bg.scene.grid': '网格',
    'bg.scene.nebula': '星云',
    'bg.scene.plasma': '等离子',
    'bg.scene.waves': '波纹',
    'bg.engineCss': '纯 CSS，任何设备都能跑',
    'bg.engineGpu': 'GPU 着色器，画面更细腻',
    'bg.gpuNote': '标 GPU 的场景用 WebGL 实时计算，效果更立体；如果显卡加速被关掉，会自动退回到同名的纯 CSS 场景，不会变成黑屏。',
    'bg.fitCover': '铺满裁切',
    'bg.fitContain': '完整显示',
    'bg.urlPlaceholder': '粘贴背景链接，按 Enter 应用',
    'bg.localImage': '正在使用本地图片',
    'bg.pickFile': '选择本地图片',
    'bg.clear': '清除地址',
    'bg.security': '可用 HTTP(S) 链接或本地图片、视频。单个文件最大 150 MiB，本地视频保存在此设备的 IndexedDB 中。',
    'bg.blur': '背景模糊',
    'bg.dim': '背景暗化',
    'bg.tint': '着色',
    'bg.tintClear': '清除着色',
    'bg.tintStrength': '着色强度',
    'bg.glass': '输入框液态玻璃',
    'bg.glassPreview': '玻璃预览',
    'bg.glassHint': '在预览上移动或点按，查看高光和水波。预览显示表面浓度与实际模糊半径。打开液态玻璃后，输入框会同步应用这些设置。',
    'bg.stepSelect': '选择档位',
    'bg.stepCustom': '自定义',
    'bg.glassPreset': '玻璃档位',
    'bg.glassPresetLite': '流畅（静态）',
    'bg.glassPresetBalanced': '均衡',
    'bg.glassPresetFine': '精细（高配）',
    'bg.glassPresetHint': '流畅档使用静态玻璃，均衡和精细档支持动态高光。',
    'bg.presetApplied': '已应用玻璃档位。',
    'bg.glassOpacity': '玻璃实色占比（越低越透）',
    'bg.glassBlur': '玻璃模糊',
    'bg.glassSaturate': '玻璃饱和度',
    'bg.glassRadius': '玻璃圆角',
    'bg.glassHighlight': '边缘高光',
    'bg.glassShadow': '立体阴影',
    'bg.refract': '水纹强度（0 关闭）',
    'bg.refractFrequency': '点击水波收边（越高越窄）',
    'bg.performance': '性能模式（关闭水纹、限制模糊）',
    'bg.reducedMotion': '跟随系统「减少动态效果」暂停视频',
    'bg.perfHint': '系统开启「减少动态效果」时会停止高光跟随，开启「减少透明效果」时会使用实色背景。',
    'bg.errImageOnly': '只能选择图片文件。',
    'bg.errTooLarge': '图片太大，无法保存。请换一张小图，或改用图片链接。',
    'bg.errRead': '读取图片失败。',
    'bg.errUrl': '背景地址不被允许（{reason}），已忽略。',
    'bg.pickOk': '图片已压缩并应用为背景。',
    'bg.diagTitle': '运行状态（如果没效果，把这段发给我）',
    'preview.title': '颜色预览（浅色）',
    'preview.hint': '下面是从主题里读到的原始变量，右侧是它的值。',
    'warn.title': '解析提示',
    'detail.title': '已映射到 Harness 的令牌（{count}）',
    'detail.hint': '每个格子两个色块：左边是浅色模式的值，右边是深色模式的值。',
    'status.applied': '已应用，共接管 {count} 个设计令牌。',
    'status.preset': '已载入预设「{name}」，点「应用主题」生效。',
    'status.reset': '已恢复默认外观。',
    'status.empty': '请先粘贴主题 CSS。',
    'status.nothing': '这份主题里没有能用的变量。支持 tweakcn CSS/JSON、VS Code 主题 JSON、Base16 YAML/JSON 与分享码。',
    'status.saveFailed': '主题已生效，但保存失败',
    'gallery.search': '搜索 42 套内置预设…',
    'gallery.empty': '没有匹配的预设。',
    'library.title': '我的主题库 & 备份',
    'library.hint': '保存多套常用配色，一键切换；支持整套配置 JSON 导入与导出。',
    'library.namePlaceholder': '给当前主题起个名字…',
    'library.save': '保存到主题库',
    'library.empty': '还没有保存的主题。应用一套主题后点击「保存到主题库」。',
    'library.apply': '切换',
    'library.delete': '删除',
    'library.exportJson': '导出配置备份',
    'library.importJson': '导入配置备份',
    'library.saved': '已保存「{name}」到主题库。',
    'library.imported': '已导入配置备份。',
    'library.importErr': '无法读取配置备份 JSON。',
    'visual.title': '可视化调色盘（免写 CSS）',
    'visual.hint': '直接挑选基础颜色，自动生成浅色 + 深色双套配色并通过 WCAG 2.1 可读性修正。',
    'visual.mode': '基准模式',
    'visual.modeLight': '浅色基准',
    'visual.modeDark': '深色基准',
    'visual.bg': '页面底色',
    'visual.card': '卡片/面板',
    'visual.primary': '主题主色',
    'visual.accent': '强调底色',
    'visual.fg': '正文文字',
    'visual.border': '边框线',
    'visual.radius': '圆角',
    'visual.apply': '生成并应用配色',
    'visual.applied': '已根据可视化调色盘生成双模式主题并应用。',
    'bg.pickMedia': '选择本地图片或视频（≤150MB）',
    'bg.localMedia': '正在使用本地媒体（IndexedDB 持久化）',
    'bg.pickVideoOk': '本地视频已存入 IndexedDB 并应用为背景。',
    'bg.pickIdbOk': '本地图片已存入 IndexedDB 并应用为背景。',
    'bg.errMediaOnly': '只支持常见图片（PNG/JPG/WebP/GIF/AVIF）或视频（MP4/WebM）。',
    'bg.errMediaTooLarge': '文件超过 150MB 限制，请压缩后再试。',
    'bg.extractTheme': '从当前壁纸自动提取配色',
    'bg.extractOk': '已从壁纸提取主色并生成 WCAG 达标的双模式主题！',
    'bg.extractErr': '当前没有可读取像素的壁纸（跨域外链图片受浏览器安全限制，请使用本地上传的壁纸）。',
    'bg.darkSourcePlaceholder': '深色模式独立壁纸 URL（留空则共用上面的壁纸）',
    'bg.posX': '水平焦点',
    'bg.posY': '垂直焦点',
    'bg.scale': '缩放比例',
    'bg.surfaceOpacity': '主界面不透明度',
    'bg.liveFollowTheme': '动态场景跟随当前主题主色染色',
    'bg.sidebarGlass': '侧边栏开启毛玻璃',
    'dock.enable': '显示页面内实时调色悬浮条',
    'dock.hint': '在右下角显示可折叠的轻量浮窗，边看真实聊天界面边调主题、壁纸和玻璃。',
    'dock.title': '外观快捷调校',
    'dock.toggle': '快捷外观面板',
    'dock.theme': '主题总开关',
    'dock.bg': '自定义背景',
    'dock.glass': '液态玻璃',
    'conflict.title': '检测到可能冲突的外观插件',
    'conflict.hint': '发现以下第三方外观层同时生效，可能互相覆盖样式：{list}',
    'splash.title': '自定义开机动画',
    'splash.hint': '启动 DeepSeek Harness 时播放丝滑入场动画：支持内置动效、静态/动态图片、本地或外链视频。仅使用 GPU 合成属性，不卡顿。',
    'splash.enable': '启用自定义开机动画',
    'splash.kind': '动画形式',
    'splash.kindPreset': '内置动效（零加载）',
    'splash.kindImage': '静态 / 动态图片',
    'splash.kindVideo': '开场视频（MP4 / WebM）',
    'splash.preset': '内置场景',
    'splash.preset.aurora-emblem': '极光徽章',
    'splash.preset.linear-beam': '星芒光束（Linear 风）',
    'splash.preset.liquid-curtain': '液态玻璃幕布',
    'splash.preset.spotlight-reveal': '聚光灯扫掠（Raycast 风）',
    'splash.preset.mac-hello': '苹果流光 Hello（macOS 风）',
    'splash.preset.terminal-boot': '极客终端启动（BIOS 风）',
    'splash.preset.cyber-pulse': '脉冲星环',
    'splash.preset.neon-grid': '赛博透视网格（Synthwave）',
    'splash.preset.ink-wash': '东方水墨晕染（禅意）',
    'splash.preset.minimal-bloom': '极简绽放',
    'splash.exit': '退场过渡',
    'splash.exit.zoom-blur': '景深放大淡出（推荐）',
    'splash.exit.fade': '丝滑淡出',
    'splash.exit.curtain-up': '幕布上拉',
    'splash.exit.iris': '光圈收束',
    'splash.duration': '停留时长',
    'splash.headline': '主标题（留空隐藏）',
    'splash.subheadline': '副标题（可选）',
    'splash.urlPlaceholder': '粘贴图片或视频 URL 后回车',
    'splash.localMedia': '已使用本地开机媒体（IndexedDB 持久化）',
    'splash.pickMedia': '选择本地图片 / 视频（≤150MB）',
    'splash.clear': '清除媒体',
    'splash.skipOnClick': '允许点击屏幕或按 Esc 立即跳过',
    'splash.skipBtn': '跳过 (Esc)',
    'splash.preview': '立即预览开机动画',
    'splash.pickOk': '已保存本地开机媒体到 IndexedDB。',
    'splash.errMedia': '只支持图片（PNG/JPG/WebP/GIF/AVIF）或视频（MP4/WebM）。',
    'splash.errTooLarge': '文件超过 150MB 限制。',
  },
  en: {
    nav: 'Custom theme',
    'hero.eyebrow': 'APPEARANCE ATELIER',
    'hero.title': 'Make every conversation feel like yours.',
    'hero.subtitle': 'Themes, wallpapers, liquid glass and motion, gathered into one private studio for your Harness.',
    'hero.live': 'Theme live',
    'hero.paused': 'Theme paused',
    'hero.empty': 'Waiting for your first theme',
    'hero.tokens': '{count} design tokens',
    'nav.overview': 'Overview',
    'nav.themes': 'Themes',
    'nav.canvas': 'Canvas & glass',
    'nav.motion': 'Motion & startup',
    'nav.precision': 'Precision & diagnostics',
    'group.overview.title': 'Experience switches',
    'group.overview.hint': 'One touch for colour, the nebula reasoning slider and your floating live-tweak dock.',
    'group.themes.title': 'Theme atelier',
    'group.themes.hint': 'Choose from 42 curated palettes, or shape your own with the palette studio, CSS and saved library.',
    'group.canvas.title': 'Atmosphere canvas',
    'group.canvas.hint': 'Turn the window into a living backdrop and give the composer a measured layer of liquid glass.',
    'group.motion.title': 'Motion & opening',
    'group.motion.hint': 'Set the breathing pace of replies and the first impression every time Harness opens.',
    'group.precision.title': 'Precision & diagnostics',
    'group.precision.hint': 'Sharing, mapping, contrast and live diagnostics for the moments you want every detail just right.',
    'conversation.nav': 'Chats and workspaces',
    'conversation.menu': 'Delete chat…',
    'conversation.trash': 'Chat trash',
    'conversation.trashHint': 'Use Select chats in the sidebar header or open a chat’s ⋯ menu. Restore trashed chats here.',
    'conversation.batch.start': 'Select chats',
    'conversation.batch.all': 'All',
    'conversation.batch.allHint': 'Select all chats in expanded lists',
    'conversation.batch.clear': 'Clear selection',
    'conversation.batch.count': '{count} selected',
    'conversation.batch.delete': 'Delete',
    'conversation.batch.exit': 'Exit selection (Esc)',
    'conversation.batch.title': 'Move selected chats to trash? ({count})',
    'conversation.confirm.batch': 'Review your selection. Workspace files are kept. Restore chats in Settings → Chats and workspaces.',
    'conversation.batch.progress': 'Processing {done} of {count}',
    'conversation.batch.done': 'Chats processed ({count})',
    'conversation.batch.summary': 'Moved to trash ({moved}) · Waiting to move ({queued}) · Unfinished ({failed})',
    'conversation.batch.retry': 'Unfinished chats still in the list stay selected for retry after you close this window.',
    'conversation.error.archived': 'This chat was archived elsewhere and was skipped.',
    'conversation.projects': 'Workspaces',
    'conversation.projectsHint': 'Remove a workspace and move its unarchived chats to trash. Project folders are kept by default.',
    'conversation.empty': 'Trash is empty',
    'conversation.untitled': 'Untitled chat',
    'conversation.action.queue': 'Move to trash',
    'conversation.action.restore': 'Restore chat',
    'conversation.action.project': 'Remove workspace and chats',
    'conversation.confirm.queue': 'Move “{name}” to recoverable trash. Files in its workspace are kept.',
    'conversation.confirm.restore': 'Restore “{name}” to the chat list.',
    'conversation.confirm.project': 'The chats below will be processed before removing “{name}”. If any fail, the workspace stays.',
    'conversation.close': 'Close',
    'conversation.cancel': 'Cancel',
    'conversation.working': 'Working…',
    'conversation.restored': 'Chat restored.',
    'conversation.removedProject': 'Workspace removed. Its folder was kept.',
    'conversation.trashed': 'Moved to trash',
    'conversation.queued': 'The chat is hidden. After it closes, open Trash or restart DSH to finish moving it.',
    'conversation.waiting': 'Waiting to move. You can still restore it.',
    'conversation.error.active': 'A chat is running or in use. Try again after it finishes.',
    'conversation.error.dependent': 'A fork still needs this history. The chat was kept.',
    'conversation.error.unsupported': 'This chat storage does not support the requested action.',
    'conversation.error.changed': 'The record or folder changed. Close this window and review again.',
    'conversation.error.missing': 'The chat record could not be found.',
    'conversation.error.conflict': 'A chat with the same ID already exists.',
    'conversation.error.unavailable': 'This DSH host has not loaded the trash service.',
    'conversation.error.reload': 'The host may still be running an earlier version. Disable and re-enable Custom Theme in the plugin manager, then retry.',
    'conversation.error.failed': 'The operation did not complete. Refresh and try again.',
    'conversation.error.confirmation': 'The full path must match the preview.',
    'conversation.error.protected': 'This folder is protected, unavailable or part of a multi-folder workspace. Only chats and the registration can be removed.',
    'conversation.error.shared': 'Another workspace shares or overlaps this folder. Folder deletion is disabled.',
    'conversation.error.partial': 'Folder cleanup was interrupted. Some files may already be gone. Check the directory before continuing.',
    'conversation.error.refresh': 'Reload the client to refresh the chat list.',
    'conversation.result': 'Chat results',
    'conversation.project.menu': 'Remove workspace and chats…',
    'conversation.project.count': 'Selected chats ({count}) · Existing archives kept ({archived})',
    'conversation.project.kept': 'Workspace cleanup was incomplete. Check the results before retrying.',
    'conversation.project.result': 'Workspace results',
    'conversation.action.projectPurge': 'Delete chats forever and remove workspace',
    'conversation.purge.title': 'Permanently delete selected chats ({count})?',
    'conversation.purge.option': 'Permanently delete chats and original session files',
    'conversation.purge.hint': 'Skip trash and erase the session directories, including related subagent and side conversations. This cannot be undone.',
    'conversation.purge.noUndo': 'Original session files will be erased. Project folders and code will be kept.',
    'conversation.purge.ack': 'I confirm permanent deletion of the listed chats',
    'conversation.purge.all': 'Empty trash…',
    'conversation.action.purge': 'Delete forever',
    'conversation.purge.summary': 'Permanently deleted ({purged}) · Unfinished ({failed})',
    'conversation.recoverable': 'By default, restore trashed chats from Settings → Chats and workspaces.',
    'conversation.files.option': 'Also permanently delete the entire project folder',
    'conversation.files.hint': 'Includes source code, hidden files and uncommitted changes. Files bypass trash and cannot be recovered.',
    'conversation.files.type': 'Enter the full folder path above to confirm',
    'conversation.action.files': 'Erase folder and remove workspace',
    'conversation.files.removed': 'Workspace and project folder deleted.',
    'reasoning.label': 'Reasoning effort',
    'reasoning.enable': 'Enable reasoning effort slider',
    'reasoning.hint': 'Drag to preview a level in the model menu. Release to apply or press Esc to cancel. Turn off the slider to restore the built-in effort menu.',
    'reasoning.default': 'Provider default',
    'reasoning.error': 'Could not apply the reasoning effort. Try again.',
    'intro.title': 'Import a theme from tweakcn',
    'intro.hint1': 'Pick or tune a theme on',
    'intro.hint2': 'then click “Copy theme” and paste the CSS below.',
    'intro.rule': 'Only CSS variable declarations (--primary: …) are read and mapped onto the Harness design tokens; selectors and @apply rules are ignored and the paste is never inserted as a stylesheet.',
    'motion.enable': 'Streaming and interaction effects',
    'motion.hint': 'New reply text fades in briefly. Composer buttons respond to hover and press. Follows the system reduced-motion preference.',
    'paste.title': 'Theme CSS',
    'paste.placeholder': ':root {\n  --background: oklch(0.98 0.004 95);\n  --primary: oklch(0.62 0.14 39);\n  …\n}\n\n.dark {\n  --background: oklch(0.29 0 0);\n  --primary: oklch(0.76 0 0);\n  …\n}',
    'paste.apply': 'Apply theme',
    'paste.reset': 'Reset',
    'paste.showDetail': 'Show mapping ({count})',
    'paste.hideDetail': 'Hide mapping',
    'paste.loadApplied': 'Load applied',
    'preset.label': 'Built-in presets',
    'preset.placeholder': 'Choose a preset…',
    'gallery.title': 'Theme gallery',
    'gallery.hint': 'Click a card to load its CSS into the box below — it does not apply by itself. The left half is the light palette, the right half the dark one.',
    'master.title': 'Use my custom theme',
    'master.active': 'Your theme colours are live. Switch off to peek at the stock look.',
    'master.suspended': 'Paused — your theme is kept. Switch back on to restore it.',
    'master.empty': 'No theme yet. Pick one from the gallery below, or paste your own.',
    'master.on': 'Theme re-enabled.',
    'master.off': 'Theme paused (your colours are kept and one click away).',
    'audit.title': 'Readability check ({mode})',
    'audit.light': 'light',
    'audit.dark': 'dark',
    'audit.hint': 'WCAG 2.1 contrast between text and the plate behind it: 4.5:1 for body text, 3:1 for tiny captions. A low number means that spot looks washed out.',
    'audit.allPass': 'All passing',
    'audit.failing': '{count} below',
    'audit.skipped': 'This theme supplies no colour for that pair, so the Harness default stays.',
    'audit.pair.body': 'Body text',
    'audit.pair.secondary': 'Secondary',
    'audit.pair.card': 'Card text',
    'audit.pair.input': 'Input',
    'audit.pair.button': 'Primary button',
    'audit.pair.link': 'Link',
    'audit.pair.error': 'Error text',
    'audit.pair.caption': 'Tiny caption',
    'share.hint': 'Send the share code below to someone else; pasted into the box above it reproduces this exact theme — colours plus mapping options.',
    'share.copy': 'Copy share code',
    'share.copiedShort': 'Copied',
    'share.copied': 'Share code copied to the clipboard.',
    'share.copyFailed': 'The browser refused clipboard access; select the text above and copy it manually.',
    'mapping.title': 'Mapping options',
    'mapping.hint': 'Theme colours map onto Harness interface tokens. These switches decide what else the theme takes over.',
    'mapping.borders': 'Take over border colours',
    'mapping.fonts': 'Take over fonts (can make CJK text look bold — off by default)',
    'mapping.radius': 'Derive the radius scale from the theme',
    'mapping.extras': 'Take over code blocks, scrollbars, hover fills',
    'mapping.statusTint': 'Tint success and warning states with the theme',
    'mapping.companion': 'Derive the other scheme for single-palette themes',
    'warn.singleScheme': 'This theme declares the same palette for light and dark; switching modes would show no difference. Automatic companion derivation is on.',
    'bg.title': 'Custom background & liquid glass',
    'bg.hint': 'Put an image or video behind the whole window, and optionally give the composer a frosted-glass look. Changes apply live.',
    'bg.enable': 'Enable custom background',
    'bg.kind': 'Type',
    'bg.kindLive': 'Live (built-in scene)',
    'bg.kindImage': 'Image',
    'bg.kindVideo': 'Video',
    'bg.liveHint': 'A CSS-generated moving background: nothing to download, no network, no video decoding. The motion is GPU-composited, so streaming replies stay smooth.',
    'bg.liveSpeed': 'Flow speed',
    'bg.liveIntensity': 'Scene strength',
    'bg.liveMotion': 'The system reduced-motion preference freezes the scene into a still frame — deliberately, since a breathing gradient is exactly what that setting exists to stop.',
    'bg.scene.aurora': 'Aurora',
    'bg.scene.mesh': 'Mesh gradient',
    'bg.scene.starfield': 'Starfield',
    'bg.scene.grid': 'Grid',
    'bg.scene.nebula': 'Nebula',
    'bg.scene.plasma': 'Plasma',
    'bg.scene.waves': 'Waves',
    'bg.engineCss': 'Pure CSS, runs anywhere',
    'bg.engineGpu': 'GPU shader, more detail',
    'bg.gpuNote': 'Scenes marked GPU are computed live with WebGL for real depth; if hardware acceleration is off they fall back to a matching CSS scene instead of going black.',
    'bg.fitCover': 'Cover',
    'bg.fitContain': 'Contain',
    'bg.urlPlaceholder': 'Paste a wallpaper URL and press Enter',
    'bg.localImage': 'Using a local image',
    'bg.pickFile': 'Choose a local image',
    'bg.clear': 'Clear URL',
    'bg.security': 'Use an HTTP(S) URL or a local image or video up to 150 MiB. Local videos stay in IndexedDB on this device.',
    'bg.blur': 'Background blur',
    'bg.dim': 'Background dimming',
    'bg.tint': 'Colour cast',
    'bg.tintClear': 'Clear cast',
    'bg.tintStrength': 'Cast strength',
    'bg.glass': 'Liquid glass on the composer',
    'bg.glassPreview': 'Glass preview',
    'bg.glassHint': 'Move or tap here to try the light and ripple. The preview shows opacity and effective blur. Enable glass to apply these settings to the composer.',
    'bg.stepSelect': 'Choose a step',
    'bg.stepCustom': 'Custom',
    'bg.glassPreset': 'Glass quality',
    'bg.glassPresetLite': 'Smooth (static)',
    'bg.glassPresetBalanced': 'Balanced',
    'bg.glassPresetFine': 'Fine (high-end)',
    'bg.glassPresetHint': 'Smooth keeps the glass still. Balanced and Fine add moving highlights.',
    'bg.presetApplied': 'Glass quality applied.',
    'bg.glassOpacity': 'Glass solidity (lower = clearer)',
    'bg.glassBlur': 'Glass blur',
    'bg.glassSaturate': 'Glass saturation',
    'bg.glassRadius': 'Glass radius',
    'bg.glassHighlight': 'Edge highlight',
    'bg.glassShadow': 'Depth shadow',
    'bg.refract': 'Water highlight strength (0 = off)',
    'bg.refractFrequency': 'Ripple sharpness (higher = narrower)',
    'bg.performance': 'Performance mode (water effects off, capped blur)',
    'bg.reducedMotion': 'Pause the video when the OS asks for reduced motion',
    'bg.perfHint': 'The system reduced-motion setting stops pointer tracking. The reduced-transparency setting uses a solid background.',
    'bg.errImageOnly': 'Only image files can be chosen.',
    'bg.errTooLarge': 'The image is too large to save. Use a smaller one or an image URL.',
    'bg.errRead': 'Could not read the image.',
    'bg.errUrl': 'Background URL rejected ({reason}); ignored.',
    'bg.pickOk': 'Image downscaled and applied as the wallpaper.',
    'bg.diagTitle': 'Live status (send me this if nothing happens)',
    'preview.title': 'Colour preview (light)',
    'preview.hint': 'The theme variables read from the paste, with their values.',
    'warn.title': 'Parser notes',
    'detail.title': 'Harness tokens overridden ({count})',
    'detail.hint': 'Two chips per row: the light-mode value, then the dark-mode value.',
    'status.applied': 'Applied — {count} design tokens overridden.',
    'status.preset': 'Loaded the “{name}” preset; click “Apply theme”.',
    'status.reset': 'Restored the default appearance.',
    'status.empty': 'Paste a theme CSS first.',
    'status.nothing': 'No usable variables in this theme. Supports tweakcn CSS/JSON, VS Code theme JSON, Base16 YAML/JSON, and share codes.',
    'status.saveFailed': 'Theme applied, but saving failed',
    'gallery.search': 'Search 42 built-in presets…',
    'gallery.empty': 'No matching presets.',
    'library.title': 'Saved Theme Library & Backup',
    'library.hint': 'Save multiple themes for one-click switching, and export/import full settings backups.',
    'library.namePlaceholder': 'Name the current theme…',
    'library.save': 'Save to library',
    'library.empty': 'No saved themes yet. Apply a theme and click “Save to library”.',
    'library.apply': 'Switch',
    'library.delete': 'Delete',
    'library.exportJson': 'Export backup JSON',
    'library.importJson': 'Import backup JSON',
    'library.saved': 'Saved “{name}” to library.',
    'library.imported': 'Backup imported.',
    'library.importErr': 'Could not read the backup JSON.',
    'visual.title': 'Visual Palette Studio (No CSS)',
    'visual.hint': 'Pick core colors directly; generates both light and dark schemes with automatic WCAG 2.1 contrast correction.',
    'visual.mode': 'Base mode',
    'visual.modeLight': 'Light base',
    'visual.modeDark': 'Dark base',
    'visual.bg': 'Page',
    'visual.card': 'Card',
    'visual.primary': 'Primary',
    'visual.accent': 'Accent',
    'visual.fg': 'Text',
    'visual.border': 'Border',
    'visual.radius': 'Radius',
    'visual.apply': 'Generate & apply',
    'visual.applied': 'Generated and applied a dual-mode palette.',
    'bg.pickMedia': 'Choose local image or video (≤150MB)',
    'bg.localMedia': 'Using local media (stored in IndexedDB)',
    'bg.pickVideoOk': 'Local video saved in IndexedDB and applied.',
    'bg.pickIdbOk': 'Local image saved in IndexedDB and applied.',
    'bg.errMediaOnly': 'Only common images (PNG/JPG/WebP/GIF/AVIF) or videos (MP4/WebM) are supported.',
    'bg.errMediaTooLarge': 'File exceeds the 150MB limit.',
    'bg.extractTheme': 'Auto-generate theme from wallpaper',
    'bg.extractOk': 'Extracted dominant colors and applied a WCAG-safe dual-mode theme!',
    'bg.extractErr': 'No readable wallpaper pixels available (cross-origin URLs are blocked by canvas CORS; upload a local file instead).',
    'bg.darkSourcePlaceholder': 'Optional dark-mode wallpaper URL (empty = share main wallpaper)',
    'bg.posX': 'Horizontal focus',
    'bg.posY': 'Vertical focus',
    'bg.scale': 'Zoom scale',
    'bg.surfaceOpacity': 'Surface opacity',
    'bg.liveFollowTheme': 'Tint WebGL live scene with active theme primary color',
    'bg.sidebarGlass': 'Frosted glass on sidebar',
    'dock.enable': 'Show floating live-tweak dock',
    'dock.hint': 'Adds a collapsible corner pill so you can tweak themes, blur, and glass while viewing the live chat.',
    'dock.title': 'Quick Appearance',
    'dock.toggle': 'Quick appearance panel',
    'dock.theme': 'Custom theme',
    'dock.bg': 'Wallpaper',
    'dock.glass': 'Liquid glass',
    'conflict.title': 'Possible appearance plugin conflict',
    'conflict.hint': 'Other appearance layers are active and may override tokens: {list}',
    'splash.title': 'Custom Startup Animation',
    'splash.hint': 'Play a smooth GPU-composited entrance animation when DeepSeek Harness opens: built-in presets, static/animated images, or intro videos.',
    'splash.enable': 'Enable custom startup animation',
    'splash.kind': 'Animation type',
    'splash.kindPreset': 'Built-in preset (instant)',
    'splash.kindImage': 'Static / animated image',
    'splash.kindVideo': 'Intro video (MP4 / WebM)',
    'splash.preset': 'Built-in scene',
    'splash.preset.aurora-emblem': 'Aurora Emblem',
    'splash.preset.linear-beam': 'Linear Light Beam',
    'splash.preset.liquid-curtain': 'Liquid Glass Curtain',
    'splash.preset.spotlight-reveal': 'Spotlight Reveal (Raycast)',
    'splash.preset.mac-hello': 'Iridescent Hello (macOS)',
    'splash.preset.terminal-boot': 'Hacker Terminal Boot',
    'splash.preset.cyber-pulse': 'Cyber Pulse Rings',
    'splash.preset.neon-grid': 'Synthwave Neon Grid',
    'splash.preset.ink-wash': 'Zen Ink Wash',
    'splash.preset.minimal-bloom': 'Minimal Bloom',
    'splash.exit': 'Exit transition',
    'splash.exit.zoom-blur': 'Zoom dissolve (recommended)',
    'splash.exit.fade': 'Silk fade',
    'splash.exit.curtain-up': 'Curtain lift',
    'splash.exit.iris': 'Radial iris',
    'splash.duration': 'Display duration',
    'splash.headline': 'Title (leave empty to hide)',
    'splash.subheadline': 'Subtitle (optional)',
    'splash.urlPlaceholder': 'Paste image or video URL and press Enter',
    'splash.localMedia': 'Using local startup media (IndexedDB)',
    'splash.pickMedia': 'Choose local image / video (≤150MB)',
    'splash.clear': 'Clear media',
    'splash.skipOnClick': 'Allow click or Esc to skip immediately',
    'splash.skipBtn': 'Skip (Esc)',
    'splash.preview': 'Preview startup animation',
    'splash.pickOk': 'Saved local startup media to IndexedDB.',
    'splash.errMedia': 'Only images (PNG/JPG/WebP/GIF/AVIF) or videos (MP4/WebM) are supported.',
    'splash.errTooLarge': 'File exceeds the 150MB limit.',
  },
};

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
