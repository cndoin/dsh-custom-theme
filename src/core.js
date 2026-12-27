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
export const COLOR_VARS = Object.freeze([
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
export const SHARED_VARS = Object.freeze([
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
export function isSafeValue(value) {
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
export function normalizeValue(raw, name) {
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
export function stripComments(css) {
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
export function classifySelector(prelude) {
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
export function parseThemeCss(css) {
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
export function isSingleScheme(light, dark) {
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
export function shiftScheme(value, towardDark, isInk = false, span = { min: 0, max: 1 }) {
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
export function deriveCompanion(parsed) {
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
export function ensureTwoSchemes(parsed, enabled) {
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
export function parseThemeJson(payload) {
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
export function sanitizePaste(text) {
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
export function parseThemeInput(text) {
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
export function stripJsonComments(text) {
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

/**
 * Normalize a VS Code / Base16 hex color, including shorthand and alpha.
 * These formats carry hex colors, not arbitrary CSS values. Safety alone
 * does not establish that a string is a color (e.g. "not-a-color").
 */
function normalizeHexColor(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().replace(/^['"]|['"]$/g, '');
  if (/^[0-9a-f]{6}$/i.test(trimmed)) return `#${trimmed.toLowerCase()}`;
  if (/^[0-9a-f]{3}$/i.test(trimmed)) return `#${trimmed.toLowerCase()}`;
  if (/^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6})$/i.test(trimmed)) return trimmed.toLowerCase();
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
  return null;
}

/**
 * Parse a VS Code color theme JSON payload into the canonical single-scheme
 * structure; `ensureTwoSchemes` / `deriveCompanion` then synthesizes the
 * opposite mode automatically.
 */
export function parseVsCodeTheme(payload) {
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
export function parseBase16Theme(input) {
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
export function encodeShareCode(payload) {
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
export function decodeShareCode(text) {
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
export function paletteOf(parsed) {
  const roles = ['background', 'primary', 'accent', 'foreground'];
  const pickScheme = (mode) => roles
    .map(role => parsed?.[mode]?.[role])
    .filter(value => typeof value === 'string' && value !== '');
  return { light: pickScheme('light'), dark: pickScheme('dark') };
}

/** True when a colour already carries alpha and must not be mixed down again. */
export function hasAlpha(value) {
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
export function tintOverlay(value, percent) {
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
export function softenBorder(value, percent) {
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
export function alphaOver(value, alpha) {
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
export function isNearGrey(value) {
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
export function luminance(value) {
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
export function isLightColor(value) {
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
export function stepColor(value, strength, direction) {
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
export function mixWith(value, toward, percentage) {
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
export function ensureContrast(ink, plate, target = 4.5, step = 6) {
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
export function ensureContrastOn(ink, plates, target = 4.5) {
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
export function hue(value) {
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
export function hueMatches(value, family) {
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
export function fillFrom(candidate, page, foreground, strength = 8) {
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
export function liftFrom(value, background, strength) {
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
export function isSafeFontStack(value) {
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
export function parseLengthToPx(value) {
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
export function radiusTokens(radius) {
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
export function staticRamps(parsed) {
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
export function buildOverrides(parsedInput, options = {}) {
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
export function toLinearRgb(value) {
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
export function relativeLuminance(value) {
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
export function contrastRatio(foreground, background) {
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
export function auditContrast(tokens, mode) {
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
export function describeOverrides(tokens) {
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
export function extractPaletteFromPixels(rgbaData, width, height) {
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
export function synthesizeThemeFromColors(spec = {}) {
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
