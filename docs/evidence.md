# Evidence & method

This document records *how* the plugin's claims were checked. It is deliberately short:
the raw upstream bundles, scraped tweakcn outputs and headless-Chrome fixtures used during
development are **not** shipped in this repository (they are large, machine-specific, and
mostly third-party code). Everything a contributor needs to re-verify the plugin is in
`tests/` and `scripts/`.

## DSH integration facts

Verified against the installed DeepSeek Harness 0.4.0-rc.2 client and host bundles.
Earlier audits remain below for reference.

### Workspace cleanup on DSH 0.4.0-rc.2 (2027-01-02)

- The native workspace deletion retains session logs and removes the registration.
  The plugin adds a workspace menu entry through `contextMenus.register`. Its host
  reads `getSessionHeaders()` and `archivedSessionIds` to review all unarchived roots.
  The client refreshes the session list after processing to clear stale rows.
- For permanent deletion, v2.7 checks the JSONL backend's delete capability and
  delegates session removal to `workspaceRegistry.deleteSession`. A moved trash item
  returns to its original storage location under the archive flag before this call.
- `tests/workspace-removal.test.mjs` exercises the route, file operations and directory
  checks with disposable folders. A separate local integration check used the installed
  `JsonlSessionPersistence` and `WorkspaceRegistry` with in-memory registry tables
  and temporary v4 compressed JSONL sessions. It verified restoration, direct deletion,
  trash purging and workspace removal both with and without erasing project files.
- Chrome checks used the generated client with mocked session data and responses.
  The desktop check used the linked plugin and stopped at the review dialog. An offline
  Windows drive initially blocked unrelated projects. After reloading the updated
  plugin, reachable projects offered both choices and missing folders stayed protected.

### Live re-verification on DSH 0.4.0-rc.2 (2027-01-01)

- **Version and version gate:** `cordis_inspect` Host `Runtime.getVersion` returned
  `0.4.0-rc.2`. The profile bundle report refused v2.4.1 with `incompatible-version`
  because its `engines.dsh` was `^0.3.0-rc.4`. v2.5.0 declares `^0.4.0-rc.2`.
- **Official upgrade guides:** the installed `docs/upgrade-guide/README.md` was read from
  `v0.3.0-rc.4` through `v0.4.0-rc.2`. Guides whose surfaces this plugin names:
  `workspace-environment`, `workspace-client-environments`, `workspace-identity-by-id`,
  `session-persistence-deletion-members`, `transcript-width-variables`,
  `conversation-scroll-marks`, `cordis-associate-colon`, `cordis-event-options`, and
  `auxiliary-models`. The remaining items (agent factory/loop, compaction, credentials, CUA,
  forge/worktree, session directory readers, tool registry selector, session history/search,
  explicit-host workspace files, client commands, input trigger, PTC, subagents, team menu)
  do not reach an import, service, event, slot, or stored datum this plugin uses.
- **Workspace environment v3 / conversation trash:** the host no longer exposes
  `Workspace.path` or `status()`, but the client `WorkspaceView` still carries `workspaceId`,
  `title`, `path` (the default environment's main directory) and `sessionIds`;
  `workspaces.list.getSnapshot()` / `subscribe()` and `workspaces.delete(id)` remain.
  On the host, `workspaceRegistry.archivedSessionIds`, `archiveSession`,
  `unarchiveSession` and `WorkspaceActiveSessionError.activity` remain, and
  `archiveSession(id)` still rejects an active session with that error. JSONL
  persistence keeps public `config.root`. At v2.5 the plugin only consumed
  `list` / `stat` / `open` / `close`. Session directories
  are still `encodeSegment(id)` (identity for the ids the trash accepts) and project
  directories are `--<projectKey>--`, which still satisfy the trash's safe-name check.
  `--archive-session`-style session stop and session search changes are not used.
- **Theme tokens:** live `Theme.listTokens` now reports the 14 documented built-in tokens.
  `overrideTokens` validation still accepts arbitrary `{ light, dark }` string pairs, and
  `exportInspectTokens()` folds registered themes and override-only names into the report.
  Extracting every `--dsw-*` declaration from the 0.4.0-rc.2 `@deepseek-ai` stylesheets yields
  **453 names, identical to the previous snapshot**; every high-traffic colour token in the
  new usage rows is still emitted by `buildOverrides`. The new
  `--dsw-desktop-window-tint` is declared only in Electron's
  `renderer/assets/window-material.css` / welcome material, not in the Web token sheet, and
  is deliberately not overridden by `ctx.theme.overrideTokens`.
- **Model menu / reasoning slider:** `ModelDirectoryState` keeps `current`, `groups`,
  `routable`, `pending`, `status`, `error`, and `ModelDirectory.select()` keeps its shape.
  `conversation.input.model.options` still has owner props `locked` and `reportFailure`.
  0.4.0-rc.2's `MenuSurface` now renders a non-interactive material `<div>` as the first child
  of the menu root, before the native Model / Effort `button[role="menuitem"]` rows.
  `hideDuplicateNativeEffort` filters direct children by `BUTTON[role="menuitem"]`, so it
  still marks only the Effort row and restores it on unmount. The native root still uses
  `data-model-menu=""` and `role="menu"` for the root pane.
- **Slots / DOM hooks:** live Slots still expose `settings.section`, `settings.section.icon`,
  `conversation.input.model.options`, `shell.overlay`, and
  `sidebar.workspaces.session.menu.item` (the last supplies `sessionId`, `displayTitle` and
  `useMenuOpenState`, unchanged). `data-composer-card` (InputBar), `data-ds-dark-theme`
  (theme presenter), `data-window-drag` (ConversationHeader/TabPanel),
  `data-window-drag-exclude` (TabPanel), and the preload-written `dataset.platform` /
  `dataset.windowsTitlebar` markers all remain in 0.4.0-rc.2.
- **Not used by this plugin:** neither `--dsh-chat-content-width` /
  `--dsh-composer-card-max-width`, nor `data-conversation-overscroll`,
  `data-conversation-scroll-anchor`, `data-conversation-composer-overlay`,
  `data-conversation-scroll` appears in the plugin's sources; the transcript/scroll-mark
  migrations therefore need no code change.
- **Fixtures:** regenerated `dsh-token-defs.txt` (760 declaration lines), `dsh-token-names.json`
  (543 names), and `token-usage.json` (378 rows) from 0.4.0-rc.2's shipped `@deepseek-ai`
  CSS; core tests pass against them. The older 0.3.x tables below are historical.
- **Windows desktop:** the linked plugin appeared as running at version 2.5.0.
  The settings page showed the Balanced sample at 14% and 10 px. A press produced a
  ripple inside the sample. The checked indicator was legible in the stock dark theme.
  The model menu exposed one slider alongside the model and team controls.
  A short drag from the edge of the lens retained the original effort.
- **Isolated Chrome checks:** the built client ran with React and a test directory
  that simulated pending and confirmed selections. Checked the first and last
  stops, long level names, keyboard selection, cancellation, external state changes,
  motion and forced-colour preferences, sample isolation, preset changes, host
  resizing and 320/380/564 px settings widths. The README image uses this fixture.
  No live provider request, macOS test or GPU benchmark was part of this check.

### Live re-verification on DSH 0.3.0-rc.4 (2026-12-18)

- **Version:** `cordis_inspect` Host `Runtime.getVersion` returned `0.3.0-rc.4`, matching the
  packaged CLI manifest and the latest published `dsh-v0.3.0-rc.4` release (2026-12-17).
  The Desktop executable/archive timestamps are 2026-12-17 20:00 local.
- **Official upgrade guides:** the installed `docs/upgrade-guide/README.md` has sections for
  rc.2 (Chat tools, Computer Use skill/default/native cleanup) and rc.1 (CUA bundle retired),
  plus older releases. None renames a theme, settings, conversation-management or model-menu
  surface used here. There are no rc.3/rc.4 guide directories in the packaged index; their
  official release notes cover CUA and Bash compatibility only.
- **Official plugin guidance:** `dsh-doc`'s `practices.md` / `ui-plugin.md` now explicitly say
  not to `require('@deepseek-ai/dsh-client-ui-primitives')`; package internals are replaceable.
  The plugin's only such import (Button/Modal for the confirmation dialog) was replaced with
  its own token-styled dialog. `dsh.client.inject` no longer lists primitives.
- **Model-menu API:** live Slots report `conversation.input.model.options` as
  `list / session` and `conversation.input.model.pane` as `keyed / session`. The rc.4
  `dsh-client-ui-model-selection` README and `ModelSelect.tsx` say root options must be
  `button[role=menuitem|menuitemradio|switch]` (Arrow/Tab visit only those), while rich
  plugin content belongs in the pane addressed by `openPane({key,title})` and
  `data-model-menu-pane`. v2.3.0 briefly followed that pane pattern. After direct user
  feedback that the fold-out was less usable and that native Effort / 推理等级 and the
  plugin's 思考程度 were duplicates, **v2.3.1 deliberately keeps the flagship slider inline**:
  one control only. This is an explicit product deviation from the generic pane guidance,
  not an unnoticed contract violation.
- **Duplicate-row suppression (v2.3.1):** `MenuSurface.tsx` renders the two native rc.4
  root rows as direct `button[role="menuitem"]` children (Model, Effort) before plugin
  options. While the inline slider is mounted, `hideDuplicateNativeEffort` marks only the
  second direct native button with `data-cct-native-effort-hidden="true"` and sets it
  disabled, so the host's `button[role=menuitem]:not([disabled])` arrow-navigation query
  skips it. The plugin CSS hides only that marked row. Cleanup removes the marker and
  restores `disabled`; a model without a multi-level reasoning catalog is never marked.
  The inline header stays a real `button[role="menuitem"]`; Enter/Space/Tab/ArrowUp/Down
  moves focus onto the range, which owns Arrow/Home/End/Page keys. This relies on the
  direct-child shape of rc.4's `ModelSelect` root, covered by tests and pinned to
  `engines.dsh: ^0.3.0-rc.4`.
- **Reasoning policy:** rc.4 `ModelSelect.tsx` hides `off` for `deepseek-account` and
  `deepseek-official` unless it is the model default, and accepts arbitrary adapter levels.
  `reasoningView` mirrors both behaviours and has regression tests.
- **Slots/services:** `settings.section` and `conversation.input.model.options` each list
  `dsh-custom-theme` occupants as active. `shell.overlay` lists
  `custom-theme-conversation-confirm`; `sidebar.workspaces.session.menu.item` lists
  `custom-theme-trash-conversation`; `settings.section.icon` registration remains. Host
  `connection`, `workspaceRegistry`, `sessionPersistence`, `sessions` and Client `theme`
  (`overrideTokens(source,tokens)`) are present with compatible shapes. `modelDirectories`
  is an internal Client service in rc.4's own `service.ts`; the plugin injects it directly
  and no longer touches the private `sessions.subagentAddress` helper.
- **Tokens:** live `Theme.listTokens` returned **194** registered tokens. Seven are absent
  from the frozen rc.5 fixture's registered-token subset but already emitted by
  `buildOverrides`: `--dsw-alias-bg-elevated`, `--dsw-alias-bg-l1`, `--dsw-alias-bg-l2`,
  `--dsw-alias-bg-layer-4`, `--dsw-alias-label-error`, `--dsw-alias-label-quaternary`,
  `--dsw-alias-separator-primary`. No new registered name was left unmapped. The old fixture
  also contains geometry/font/static names that `Theme.listTokens` does not enumerate; that
  snapshot remains frozen for the parser/audit tests rather than being silently rewritten.
- **Verification limit:** live registration and source/runtime contracts were inspected;
  no automated pixel-diff or GPU-profile pass was performed. The inline restoration was
  verified by component tests, reversible DOM-shim tests and live plugin recomposition.

### Appearance Atelier settings redesign (v2.4.0)

- The settings section now renders `.cctRoot.cctAtelier`: an editorial hero, a five-chapter
  sticky rail and grouped `.cctGroup` sections inside `.cctWorkspace`. Existing controls and
  their classes/roles are retained so the behavioural test harness continues to exercise the
  real generated bundle.
- The visual system is CSS-only and derived from DSH tokens (`--dsw-alias-*`, radius, code
  font) through `color-mix`; no remote font, image, script or network request was added.
- Design QA: the actual generated CSS was rendered in local headless Chrome against a static
  representative DOM at 1280px dark, 1280px light and narrow widths. Reviewed hierarchy,
  contrast, alignment, responsive rail and control styling. These are design previews using
  sample palettes, not screenshots of the authenticated live DSH settings panel.

### Compact container correction (v2.4.1)

- The live rc.4 settings shell (`dsh-client-ui-settings-general/src/client/SettingsRoot.module.css`)
  declares `.panel { width: 824px; grid-template-columns: 212px minmax(0, 1fr) }` and
  `.options { padding: 0 24px 24px; overflow-y: auto }`. The theme section therefore receives
  **564px** of inline width on a normal desktop monitor. Viewport media queries never see that
  narrow width, which caused the v2.4.0 wide rail to compress the content.
- v2.4.1 makes `.cctAtelier` a named inline-size container (`cct-studio`) and moves all
  Atelier responsive rules to `@container`. The <=760px tier is the normal desktop settings
  experience: horizontal chapter bar, horizontal quick rows, compact 4-column gallery and
  two-line slider controls. The <=440px tier is the fallback for genuinely narrower panels.
- Design QA repeated with the generated stylesheet constrained to exactly 564px inside a
  1280px desktop viewport, dark and light, plus the narrow 500px check. The live registration
  was hot-recomposed after syncing; the authenticated desktop window remains visually
  unverified by screenshot because Computer Use access was not granted.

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
