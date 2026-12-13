# Evidence & method

This document records *how* the plugin's claims were checked. It is deliberately short:
the raw upstream bundles, scraped tweakcn outputs and headless-Chrome fixtures used during
development are **not** shipped in this repository (they are large, machine-specific, and
mostly third-party code). Everything a contributor needs to re-verify the plugin is in
`tests/` and `scripts/`.

## DSH integration facts

Verified against the locally installed DeepSeek Harness client bundles
(`0.3.0-rc.1`, `desktop` profile; every 0.2.2-rc.5 finding below was re-checked against it,
and the rows that changed are marked), by reading the shipped JavaScript — not by guessing
selectors.

| Fact | Where |
| --- | --- |
| `ctx.theme.overrideTokens(source, tokens)` replaces one named layer | `@deepseek-ai/dsh-client-ui-theme` |
| `overrideTokens` rejects a bare string; every token needs `{ light, dark }` | same bundle (`validateOverrides`) |
| `ThemePresenter` writes tokens with `body.style.setProperty(name, value)` | same bundle |
| `settings.section` is declared by the `sidebar.settings` factory as `{ kind: 'list', scope: 'root' }` | `dsh-client-ui-settings-general` |
| `settings.section.icon` is `{ kind: 'list', scope: 'root', inline: true }` and gets `{ size, active }` | same bundle (`renderSlot('settings.section.icon', …)`) |
| A section's `label` may be a function (`resolveSlotLabel` = `typeof e == 'function' ? e() : e`) | `dsh-client-ui-slots` |
| `slots.inject(key, cb)` runs `cb` inside `ctx.effect`, and `ctx.effect` accepts a generator | `dsh-client-ui-renderer`, `@deepseek-ai/cordis` |
| `shell.overlay` is `list` / `root` / `replaceRisk: none` | slot manifest |
| `[data-composer-card]` is the stable `InputBar` attribute | `dsh-client-ui-conversation.js` |
| `[data-chat-running]`, `[data-streaming]`, `[data-holding]` | `dsh-client-ui-chat.js` |
| `SessionHeader.createdAt` is `number` (epoch ms) from 0.3; it was an ISO string in 0.2 | `dsh-session/src/types.ts` |
| `JsonlSessionPersistence` publishes `config.root`; the resolved `root` is private | `dsh-session-persistence-jsonl` |
| `connection.fetch.register` takes `{ path, methods, requestBody, fetch }` and is owner-only | `dsh-client-connection/src/rpc-host.ts` |
| Client packages run on React 19; this plugin uses no API React 19 removed | `dsh-client-ui-primitives` peer deps |
| `data-platform` / `data-windows-titlebar` are written by the Electron preload, not the renderer | `lib/preload-app.cjs` |
| `assistant/live-chunk` concatenates `chunk.text` and re-renders the whole Markdown block | `dsh-client-ui-chat.js` |
| Only pacing is a triple `requestAnimationFrame` flush | `dsh-client-ui-conversation.js` |
| `--dsw-alias-bg-layer-1` used 28 times by trajectory tables / cards | `dsh-client-ui-trajectory.js` |
| 50 tokens are new since 0.2.2-rc.1; 10 of them are read but never declared | `dsh-client-ui-theme` + component bundles |

Consequence: a client plugin has **no per-chunk event**, so it cannot change text arrival
rate. This is why the typing-speed feature was removed rather than faked.

### The 10 tokens DSH reads but never declares

Measured on 0.2.2-rc.5 and re-verified on 0.3.0-rc.1 by scanning every `@deepseek-ai` bundle
for `var(--name)` and then for a matching `--name:` declaration. A custom property that is
never declared inherits, so these
consumers otherwise paint with whatever colour they inherited:

| Token | Consumer |
| --- | --- |
| `--dsw-alias-label-error` | failed-job rows (`dsh-web-frontend`) |
| `--dsw-alias-fill-l1` / `-l2` | jobs list hover / live rows |
| `--dsw-alias-bg-l1` / `-l2` | sidebar-terminal notice, title, status |
| `--dsw-alias-bg-layer-4` | help button, subagent model hover |
| `--dsw-alias-bg-elevated` | tooltip-ish plates (fallback `#fff`) |
| `--dsw-alias-fill-tsp-secondary` | agent-preset header label |
| `--dsw-alias-label-quaternary` | disabled seats / tools |
| `--dsw-alias-separator-primary` | stats pill separator |

This plugin maps `label-error` (the one member of that table a theme can colour
meaningfully) and deliberately leaves the rest alone: they are either geometry-only or fixed
brand surfaces. `--dsw-specific-file-upload-track` is a different case — DSH *does* declare
it (`#00000014`) and rc.5 added it, so it is mapped normally rather than through this table.
The allowlist in `tests/core.test.mjs` asserts these ten stay undeclared upstream, so a
future DSH release that declares one fails the suite instead of silently rotting.

### Text that was painted but unreadable

The readability audit originally graded eight pairs and nothing else, so a theme could ship
captions at 1.5:1 while the settings page showed a clean result. Measuring every emitted ink
against every plate it actually sits on found four separate causes, all now fixed:

| Symptom | Measured | Cause |
| --- | --- | --- |
| Captions/placeholders invisible | 1.5–3.1:1 | `tertiary`/`caption`/`dimmed` were fixed blends toward the page (82/70/55%) |
| Links and brand text faded | 1.86:1 (t3-chat dark) | `link`/`brand-text` reused `primary`, a *fill* colour |
| Error text unreadable | 1.05:1 (t3-chat dark) | `label-error` reused `destructive`, same reason |
| Input fields with 1:1 text | 1.0 (preset 21) | tweakcn's `--input` is the field *border*; it was used as the *fill* |

`ensureContrast` walks a colour's own lightness in both directions and keeps whichever reaches
the floor, because neither direction alone is reliable: a white button label on a mid-light
accent has no headroom above white, and a light ink on a dark page must climb, not sink.
`ensureContrastOn` then requires the result to clear *every* plate, scored by the worst one —
nominating a single "hardest" plate is unreliable when the plates straddle the ink, which is
how a lifted card fill once pushed ink all the way to black at 1.4:1.

Result: all 42 bundled presets pass in both schemes with zero failing pairs (was 14).

### Tokens that are read but deliberately not emitted

Scanning all 81 shipped client bundles for `var(--dsw-*)` and subtracting what the
plugin emits leaves gaps that are **not** all bugs. Keeping this list explicit is what
stops the next person (or the next me) from "fixing" something that is correct:

| Gap | Why it is left alone |
| --- | --- |
| `--dsw-alias-settings-card-fill` / `-stroke` | Declared upstream as `var(--dsw-alias-bg-layer-2)` / `var(--dsw-alias-border-l4)`. Both targets are mapped, so settings cards follow the theme through the alias chain. Emitting them directly would be redundant. |
| `--dsw-static-{green,amber,red,blue,violet}-*` read by `ui-primitives` | File-type icon colours: Excel green, PDF red, PPT amber, code blue. These are semantic brand colours. Recolouring a PDF icon purple because the theme is purple makes the icon lie. |
| `--dsw-static-neutral*` read by `ui-theme` | Appear only as the *values* of alias declarations in DSH's own sheet, not as component ink. The neutral ramps the components really read are rebuilt by `staticRamps()`. |
| `--dsw-alias-bg-presentation-stage` | Fixed near-black slide stage. A light theme would flood it white. |
| `--dsw-alias-json-tree-hover` is emitted but transparent | A hover wash, not ink. The contrast maths correctly returns null for it and the audit never grades it as text. |

The remaining status-colour gaps are per-theme rather than per-release: a theme whose
`destructive` is near-black (chroma ~0.002) has no red to give, and a theme whose
`chart-*` entries are achromatic has no green or amber. Those rows stay `skipped` in the
audit instead of being filled with an invented colour — 4 of the 42 presets hit this,
and each was checked by hand.

## Theme parsing

`src/core.js` is pure logic: no DOM, no imports, no `window`/`document`. It is exercised by

- `tests/core.test.mjs` — 90 tests, including a VM end-to-end paste → tokens → DOM
  injection check and a read-only in-memory rebuild of `client.js`.
- `scripts/format-matrix.mjs` — 18 paste syntaxes.
- `scripts/adversarial-probe.mjs` — 42 hostile / malformed inputs (blacklist bypasses,
  self-referencing `var()`, nested at-rules, grouped selectors, NaN values).
- `scripts/generator-parity.mjs` — 10 real tweakcn generator outputs.
- `scripts/preset-sweep.mjs` — all 42 official tweakcn presets.
- `scripts/audit-findings.mjs` — regressions for every bug found in the upstream audit.
- `scripts/import-placeholder.mjs` — the official import-dialog placeholder format.

Security boundary: pasted text is parsed for `--name: value;` declarations only. It is
never inserted into a stylesheet. `isSafeValue()` rejects `url(` (including `url (`),
`image(`, `image-set(`, `-webkit-image-set(`, `cross-fade(`, `element(`, `paint(`,
`attr(`, `local(`, `@import`, `@charset`, `@font-face`, `expression(`, `javascript:`,
angle brackets, backticks, backslashes, braces, semicolons and `var(--same-name)`.

## Wallpaper & glass

`src/backdrop.js` generates CSS. `tests/backdrop.test.mjs` and
`tests/conversation-trash.test.mjs` (69 tests together) cover URL validation, clamping, token
isolation, video attributes, reduced-motion / hidden-page pausing, the two window-region
repairs, a VM end-to-end DOM injection, and the trash's `createdAt` shapes on both platforms.

Headless-Chrome rule checks (development fixtures, not shipped) confirmed:

- `both` / `glass-only` / `wallpaper-only` scenarios render the intended background and
  frosted composer;
- `composerFilter: "none"` and `svgPresent: false` — no SVG filter on the composer;
- `geometryChanged: false` and `transform: "none"` — the composer's geometry is unchanged;
- `codeOpaque: true` — code blocks and theme mapping are unaffected;
- the specular highlight tracks the pointer from `calc(0% - 4.4px)` to `calc(96% + 2.5px)`.

These are **CSS-rule / computed-style checks**, not a visual pass over the live GUI.

## Default-off performance claim

```text
buildBackdropCss(DEFAULT_BACKDROP)      → ''   (0 bytes)
buildBackgroundTokens(DEFAULT, {})      → {}
has backdrop-filter                    → false
has filter: url(                       → false
```

This is asserted by `tests/backdrop.test.mjs`. An earlier internal revision shipped with
`glass: true` and `refract: 10` by default, putting a `backdrop-filter` plus an SVG
`feTurbulence`/`feDisplacementMap` chain on the composer on every page load. Since the
message list repaints continuously during streaming, that filter was recomputed every
frame. The current implementation keeps blur opt-in and draws the pointer effects on
an inset light layer using gradients.

## Honest gaps

- Network/SSE chunk transport lives on the Host side and was not byte-verified in the
  extracted client bundles; the conclusion above rests on the client-side renderer path.
- No full visual regression against the live authenticated GUI was performed — the GUI
  is served on a loopback port that rejects unauthenticated HTTP probes.
- Hashed CSS-module class names in DSH may change between releases; the plugin anchors on
  stable `data-*` attributes and uses `[class*="markdown"]` only as a fallback.
