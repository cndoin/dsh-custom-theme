# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [2.7.0] - 2027-01-02

### Added

- **Remove workspace and chats…** reviews all unarchived chats, including collapsed
  ones. It moves them to recoverable trash before unregistering the workspace so
  they stay out of Ungrouped. Existing archives and project files are kept by default.
- Permanently delete a chat, a selection or the chats in a workspace, including
  original session files. Purge an older trash entry or empty the reviewed list.
- Separately opt in to erasing the project folder by entering its full path.
  The host checks the folder identity, other workspaces, active sessions and
  current membership. It blocks shared, nested, missing and protected folders.

### Verification

- 204 tests, six compatibility scripts and all 42 presets passed locally.
- Checked Chinese and English dialogs in Chrome with sample data. Tested actual file
  operations with the installed Harness 0.4.0-rc.2 modules in temporary directories.
  Verified the desktop preview and cancelled without deleting user data.

## [2.6.0] - 2027-01-02

### Added

- Select chats from the workspace header or a chat menu. Click rows, Shift-click a range,
  or select all listed chats across expanded workspaces. Esc exits selection.
- Review titles once before moving chats to recoverable trash. Mixed selections show
  workspace names when available. Duplicate titles include a short ID.
- Track progress and see separate totals for moved, waiting and unfinished chats.
  Unfinished rows stay selected if still visible. Active chats, histories needed by forks,
  existing archives, unselected chats and project files are preserved.

### Verification

- Windows Harness 0.4.0-rc.2 loaded the sidebar controls. Checked selection, confirmation
  preview, cancellation, select all, clear and Esc without removing personal chats.
- Tested moves and restores against temporary JSONL directories via the host route.
  A React browser fixture covered range selection, partial failure, retry, keyboard
  controls, collapsed groups, narrow layouts and both locales in light and dark modes.
- 193 Node tests and six compatibility scripts passed, including all 42 presets.

## [2.5.0] - 2027-01-01

### Added

- Drag the reasoning lens from its edge without a jump. Its shape responds to
  speed, reflections follow direction, and a single bounded label shows both
  the model's level name and its position. Release to apply, or press Esc to cancel.
- Try glass inside **Settings → Custom theme → Canvas & glass** before enabling
  it on the composer. The sample shares the actual lighting, blur cap, presets,
  press ripple and system accessibility preferences. Range tracks show their fill.

### Fixed

- Losing focus or capture, changing models, or receiving an external selection
  clears stale drag state. The highest-level effect waits for confirmation.
- The composer tracks size changes as the draft grows. A layer of the input
  colour behind focused text preserves the shape of the original controls.
- Shell opacity now updates for URL-free live scenes. Checked boxes, switches
  and GPU labels use the host's paired control colours in dark and light mode.
- Updated English and Chinese install, checksum, gallery and wallpaper instructions.

### Verification

- All 188 Node tests and six compatibility scripts passed, including 42 preset checks.
- In Windows Harness 0.4.0-rc.2 the installed plugin reported 2.5.0 and running.
  Verified the preview, dark-mode control marks, a single inline effort slider
  and a short drag that retained the current level.
- Chrome with the built client, React and a simulated model directory covered
  cross-level selection, cancellation, keyboard input, host changes during drag,
  long labels, reduced motion, forced colours and 320/380/564 px settings widths.

### Compatibility — DSH 0.4.0-rc.2

- **Version gate moved to the tested runtime.** `engines.dsh` is now `^0.4.0-rc.2`.
  DSH 0.4.0-rc.2 refused v2.4.1 with `incompatible-version` because `^0.3.0-rc.4` excludes
  0.4.x; the bundle and its client half load again.
- **Relevant API changes since `v0.3.0-rc.4`** are recorded in the compatibility audit.
  - `workspace-environment` / `workspace-client-environments` / `workspace-identity-by-id`:
    the host `Workspace.path` and `status()` are gone and storage moved to v3, but the Web
    projection `WorkspaceView` still supplies `workspaceId`, `title`, `path` (now the default
    environment's main directory) and `sessionIds`; `workspaces.list` and `workspaces.delete`
    are unchanged. The trash still uses host `workspaceRegistry.archivedSessionIds`,
    `archiveSession`, `unarchiveSession`, and `WorkspaceActiveSessionError.activity`.
  - `session-persistence-deletion-members`: the JSONL backend implements the new deletion
    members; this plugin is only a consumer of `list` / `stat` / `open` / `close` and keeps
    reading `config.root`. Session directories (`encodeSegment(id)` — identity for accepted
    ids) and project directories (`--<projectKey>--`) still satisfy the trash path checks.
  - `transcript-width-variables` / `conversation-scroll-marks`: not used — the plugin never
    reads `--dsh-chat-content-width`, `--dsh-composer-card-max-width`, or the Conversation
    scroll-mark attributes.
  - `cordis-associate-colon` / `cordis-event-options` / `auxiliary-models`: not used; no
    dotted associated service keys, boolean `ctx.on` shorthand, or auxiliary-model config.
- **Theme token sheet re-verified for 0.4.0-rc.2.** Live `Theme.listTokens` now reports the
  14 documented public built-in tokens; `overrideTokens` still accepts arbitrary
  `{ light, dark }` pairs and the full shipped stylesheet still declares the same 453
  `--dsw-*` names. Every high-traffic colour token read in 0.4.0-rc.2 is still mapped, so no
  new colour mapping was needed. `--dsw-desktop-window-tint` is a desktop renderer-shell
  material outside the Web token sheet and is deliberately not overridden.
- **Model menu / reasoning slider re-verified.** 0.4.0-rc.2's `MenuSurface` now inserts a
  non-interactive material `<div>` before the native Model / Effort
  `button[role="menuitem"]` rows. `hideDuplicateNativeEffort` filters direct children by
  `BUTTON[role="menuitem"]`, so it still hides only the duplicate native Effort row and
  restores it on unmount. `ModelDirectoryState` and the `locked` / `reportFailure` owner
  props of `conversation.input.model.options` are unchanged.
- **Tests and fixtures refreshed.** `dsh-token-defs.txt` (760 declaration lines),
  `dsh-token-names.json` (543 names) and `token-usage.json` (378 rows) were regenerated from
  0.4.0-rc.2's shipped `@deepseek-ai` CSS. README compatibility notes, preset/test counts
  and the Host-half description were corrected to the current implementation.

## [2.4.1] - 2026-12-18

### Fixed

- **Atelier now fits DSH's real centered Settings modal.** Official rc.4
  `SettingsRoot.module.css` gives the modal `width: 824px`, a `212px` settings
  rail and `24px` horizontal padding on both sides: this plugin's content area
  is only **564px**, while the monitor viewport is still wide. v2.4.0 used
  viewport media queries, so its wide rail never collapsed and squeezed the
  content.
- `.cctAtelier` is now an inline-size query container. Below 760px it switches
  to the real compact layout: horizontal chapter pills, three full-width
  horizontal quick-setting rows (glyph + copy + switch), 4-column gallery at
  564px, two-column palette studio, two-line slider rows, compact cards and
  spacing. A second 440px container tier stacks slider selects and mapping
  switches for very narrow panels.
- Desktop wide mode remains available only when the plugin itself is rendered
  in a genuinely wide container; it no longer depends on the monitor width.
- Re-rendered the actual generated CSS at a 564px container inside a desktop
  viewport in both dark and light palettes and reviewed the compact layout.

## [2.4.0] - 2026-12-18

### Redesigned — Appearance Atelier settings studio

- **A complete editorial redesign of `设置 → 自定义主题`.** The flat wall of
  boxes is now a cohesive Atelier: a hero with live theme status and token
  count, a theme-derived prism artwork, and a sticky five-chapter rail
  (`概览 / 主题 / 背景与玻璃 / 动效与启动 / 精调与诊断`). All existing
  controls, handlers, IDs, roles and persistence keys are preserved.
- **One material language derived from the active DSH theme.** Layered
  22–30px surfaces, hairline accent borders, inset highlights, soft ambient
  shadows and accent-lit focus states follow the active light/dark palette
  instead of hard-coding one look.
- **Every control family redrawn:** three quick-switch cards with bespoke
  glyphs, a polished iOS-like switch, custom checkboxes, glass range sliders
  with a tinted numeric readout, rounded select/input/search fields, primary
  gradient and tinted danger buttons, raised preset tiles with active check,
  scene cards, palette chips and a readability dashboard with status pills.
- **Clearer information architecture:** overview switches first; Theme Atelier
  gathers gallery, saved library, visual palette studio and CSS import; the
  wallpaper/liquid-glass workbench becomes Atmosphere Canvas; interaction and
  startup animations share Motion & Opening; import/share/mapping/audit/
  diagnostics live together under Precision. Mapping switches use a responsive
  checkbox grid and the tweakcn guidance becomes a subtle callout.
- **Responsive and respectful of motion:** desktop uses the sticky side rail;
  below 860px it becomes a horizontal chapter bar, cards collapse to a single
  column, quick switches stack, and slider rows become two-line controls.
  `prefers-reduced-motion` disables every new transition/float animation.
- Fully localized in 简体中文 and English; `tests/compat.test.mjs` pins the
  Atelier shell, CSS presence and dictionary key parity. Checked with headless
  Chrome static renders in dark, light and narrow layouts using the actual
  generated stylesheet (design previews only, not shipped as UI screenshots).

## [2.3.1] - 2026-12-18

### Changed

- **The flagship Optical Liquid-Glass & Cosmic Prism slider is inline again.**
  The v2.3.0 compact `思考程度` row and fold-out detail pane were removed after
  user feedback: the original full glass card with its lens thumb, fluid fill,
  starfield and value pill now renders directly in the model menu again and is
  draggable without an extra click.
- **Only one reasoning control is shown.** While the inline slider is mounted,
  the plugin marks the second direct native `menuitem` row (DSH rc.4's built-in
  Effort / 推理等级 row) with `data-cct-native-effort-hidden` and disables it so
  the host's Arrow/Tab navigation skips it. The plugin stylesheet hides only
  that marked row. On unmount, plugin disable, or a model without a multi-level
  reasoning catalog, the native row is restored untouched.
- The inline header remains a real `button[role="menuitem"]`; Enter, Space,
  Tab or ArrowUp/Down moves focus onto the range, whose Arrow/Home/End/Page keys
  adjust effort directly. Drag coalescing, one measurement per gesture,
  reduced-motion pausing and the DeepSeek `off` policy from v2.3.0 are kept.
- The self-owned confirmation dialog, removal of the private UI primitives
  import, `engines.dsh: ^0.3.0-rc.4`, and 2.3.0 performance optimizations remain
  in place.

### Tests

- Updated component tests to require the range inline with no pane
  registration, and added a DOM-shim regression proving only the native Effort
  row is marked, disabled while mounted, and fully restored by cleanup.

## [2.3.0] - 2026-12-18

### Compatibility — DSH 0.3.0-rc.4

- **Reasoning slider moved to the documented rc.4 model-menu contract.**
  `conversation.input.model.options` now contributes one compact
  `button[role="menuitem"]` summary with `data-model-menu-pane`; activating it
  opens the starfield slider in the keyed
  `conversation.input.model.pane` slot (`custom-theme-reasoning`). The slider
  auto-focuses, keeps Escape/Shift+Tab return-to-root behaviour, and stays
  pending/failure-synchronised through the shared session `ModelDirectory`.
  It no longer embeds a non-menu `<input type="range">` inside the host's
  `role="menu"` or depends on the private `sessions.subagentAddress` helper, so
  local continuable subagents can use it too.
- **No direct import of replaceable UI primitives.** Conversation confirmation
  now uses the plugin's own token-styled dialog and buttons with dialog/alert
  semantics, initial focus, Tab containment, Escape dismissal and opener focus
  restoration. The runtime `require('@deepseek-ai/dsh-client-ui-primitives')`
  and its `dsh.client.inject` ordering entry were removed.
- **Reasoning choices mirror the rc.4 DeepSeek policy.** `off` is hidden on
  `deepseek-account` / `deepseek-official` routes unless the adapter made it
  that model's default. Third-party routes and arbitrary adapter-defined level
  ids/names remain untouched.
- **Compatibility range now names the tested runtime.** `engines.dsh` is
  `^0.3.0-rc.4`; the unverified legacy `^0.2.2-rc.5` claim was dropped. Live
  `Theme.listTokens` returned 194 registered tokens; all seven registered names
  new to the older fixture (`bg-elevated`, `bg-l1/l2`, `bg-layer-4`,
  `label-error`, `label-quaternary`, `separator-primary`) were already emitted.
- **Verified official docs:** the installed rc.4 upgrade-guide index only lists
  rc.1/rc.2 items (CUA, Chat tools, agent/session internals); none renames a
  surface this theme uses. The rc.1 release notes and current plugin-development
  guidance prompted the primitives decoupling, and the rc.4 model-selection
  README/source prompted the menu-to-pane migration. Host services
  `connection`, `workspaceRegistry`, `sessionPersistence`, `sessions` and the
  live slots used by the plugin were all present at runtime.

### Improved

- **GPU wallpaper fill is now bounded in pixels, not just DPR.** `renderSizeFor`
  applies a 4,000,000-pixel ceiling after the DPR cap, preserving aspect ratio.
  A 4K canvas at DPR 1.5 drops from 5760×3240 (18.7M pixels) to 2666×1500
  (4.0M), while 1080p@1.5 is only mildly reduced to 2666×1500. The canvas still
  stretches over the full viewport behind the scrim.
- **Only one wallpaper engine animates while WebGL is healthy.** The opaque GPU
  canvas marks its host active, pausing the hidden CSS fallback layers and
  releasing their `will-change`; context loss, frame errors, switching scenes or
  teardown removes the marker so the fallback resumes. The shader loop also
  stops polling while hidden, reduced-motion or context-lost and now genuinely
  re-arms on visibility/preference restoration or `webglcontextrestored`.
- **No per-frame `matchMedia()` allocation.** The shader caches one reduced-motion
  `MediaQueryList` and follows its change event instead of creating a new query
  on every display frame.
- **Reasoning slider drag is frame-coalesced.** High-polling-rate pointer moves
  keep only the newest sample per `requestAnimationFrame`, measure the track
  once per gesture instead of per event, and cancel pending work on pointer
  cancel/lost capture/unmount. The final pointer position still commits on
  release. At the top effort level the 27 infinite decorative animations stay
  frozen while the control is at rest and run only while hovered, focused or
  dragged, keeping the animated appearance during interaction without idle
  raster/compositor work.

### Tests

- Added `tests/perf.test.mjs` with pixel-budget, CSS fallback pause/restore,
  reduced-motion wake-up, 1000-move drag coalescing, final-level commit and
  cancellation/unmount coverage, plus `scripts/perf-probe.mjs` for repeatable
  host-side before/after counts.
- Added `tests/compat.test.mjs` and component-level checks for the rc.4
  `menuitem` → keyed-pane flow, removal of private primitive imports, manifest
  targeting and the DeepSeek `off` policy.

## [2.2.0] - 2026-12-14

### Improved

- **Flagship Optical Liquid-Glass & Cosmic Prism Reasoning Slider (`src/reasoning.js`)**:
  - **Liquid-glass lens droplet thumb**: crystal-dome frosted orb with Fresnel
    cyan/orchid edge refraction and glowing energy core at rest, morphing
    smoothly into an iOS-style stretched translucent refractive glass capsule
    (`34×24px`) while dragging so the glowing fluid track shines right through.
  - **Floating drag lens bubble**: frosted glass tooltip pops cleanly above the
    thumb while dragging to show the snapped effort level with zero resting
    clutter.
  - **Recessed crystal channel & cylindrical fluid fill**: deeply recessed track
    bevel, upper liquid refraction ridge, two-plane 24-star parallax starfield,
    and oblique iridescent light sweep.
  - **Living glass enclosure**: dual-mode light/dark frosted housing with a
    moving ambient floor glow that tracks underneath the thumb, rotating 4-point
    spark glyph, optical status pill with breathing indicator dot, and animated
    prismatic conic-gradient border aura at the highest reasoning level (fully
    respecting `prefers-reduced-motion`, `prefers-reduced-transparency`, and
    `forced-colors`).

## [2.1.0] - 2026-12-14

### Added

- **Custom Startup / Splash Animation (`src/splash.js`)**:
  - **10 built-in GPU-composited templates**: Aurora Emblem, Linear Light Beam,
    Liquid Glass Curtain, Raycast Spotlight Reveal, macOS Iridescent Hello,
    Hacker Terminal Boot, Cyber Pulse Rings, Synthwave Neon Grid, Zen Ink Wash,
    and Minimal Bloom.
  - **Custom static/animated image & MP4/WebM video intros** via URL or local
    upload persisted in IndexedDB (up to 150 MB), with automatic aurora fallback
    on broken media URLs.
  - **4 GPU-composited exit transitions** (`zoom-blur`, `fade`, `curtain-up`,
    `iris`), staggered entrance choreography, 2px GPU progress hairline, click /
    `Esc` / `Space` / `Enter` instant skip, and one-click **Preview Now** in
    Settings.
- **Device & cross-platform adaptation**: automatic low-power hardware detection
  (`deviceProfile`, capping WebGL DPR to `1.0` on ≤4-core/≤4GB devices),
  `env(safe-area-inset-*)` dock margins, `MutationObserver` live dark-mode
  wallpaper swapping, and `-webkit-app-region: no-drag` /
  `data-window-drag-exclude` across Windows, macOS, and Web.

### Improved

- **Liquid glass optics (inspired by `PlugFox/g1455`)**: added Fresnel grazing
  perimeter lighting and subtle opposite-edge cyan/violet chromatic dispersion
  using pure GPU-composited CSS layers (zero SVG filter readback overhead).
- **Floating quick dock interaction**: updates slider labels and values in-place
  so dragging never loses pointer capture mid-drag.
- **Storage hygiene**: clearing wallpaper or splash media now removes orphaned
  IndexedDB blobs automatically; pressing `Esc` on splash preview no longer
  closes the underlying settings modal.

### Tests

- 167 unit assertions (94 core + 73 backdrop/splash/trash) + all 6 compatibility
  and 42-preset sweep scripts pass.

## [2.0.0] - 2026-12-14

### Added

- **Multi-format theme importer**: now parses **VS Code color theme JSON/JSONC**
  (with `//` and `/* */` comments, trailing commas, and 8-digit RGBA hex) and
  **Base16 / Base24 YAML & JSON** in addition to tweakcn/shadcn CSS, registry
  JSON, and `dsct1:` share codes.
- **Full 42-preset gallery with live search**: expanded the built-in gallery
  from 14 to all 42 curated presets with instant filtering.
- **IndexedDB local media storage (up to 150 MB)**: upload high-resolution local
  images (PNG/JPG/WebP/GIF/AVIF) and local looping videos (MP4/WebM) persisted
  in IndexedDB (`idb:` references) without hitting `localStorage`'s ~5 MB quota,
  with automatic JPEG fallback when IndexedDB is unavailable.
- **Wallpaper auto-theme extraction**: one-click dominant & accent color
  extraction from the active wallpaper, synthesized into a dual-mode palette
  that passes the 28-pair WCAG 2.1 contrast audit with zero failures.
- **Visual Palette Studio (no CSS required)**: 6 color pickers, base-mode
  selector, and border-radius selector that generate and apply dual-mode themes
  in real time.
- **Saved Theme Library & full JSON backup**: store up to 50 named themes for
  one-click switching, plus export/import full settings backups.
- **Wallpaper layout & multi-zone controls**: zoom scale (100%–200%), horizontal
  and vertical focus (`object-position`), surface opacity slider, optional
  dark-mode separate wallpaper (`darkSource` with live `data-ds-dark-theme`
  watching), and optional sidebar frosted glass.
- **Theme-synced WebGL shaders**: all 4 GPU scenes (`aurora`, `nebula`,
  `plasma`, `waves`) can optionally grade their palette toward the active
  theme's primary hue via `uTint` / `uTintMix`.
- **Floating live-tweak dock & conflict detection**: optional collapsible corner
  dock (with `-webkit-app-region: no-drag` and `data-window-drag-exclude` for
  Windows & macOS) to tweak appearance while viewing live chats, plus automatic
  conflict detection for overlapping DSH appearance plugins.
- **Standalone Theme Playground & Release CI**: zero-dependency browser preview
  at `docs/playground/index.html` and automated `.github/workflows/release.yml`.

### Improved

- **Liquid glass optics**: calibrated separate light-mode and dark-mode specular
  rims, added convex top caustic + bottom bounce sheen, subtle prismatic
  chromatic dispersion on Balanced/Fine, and three-layer depth shadows while
  keeping Lite mode single-pass `blur()`.
- **Reasoning effort slider**: added spring glide transitions on click/keyboard
  (with zero-lag 1:1 tracking during drag), recessed glass track, glossy fill,
  jewel thumb with color-reactive center dot, pill value badge, and top-level
  nebula card aura.

### Tests

- 165 unit assertions (94 core + 71 backdrop/trash) + all 6 compatibility,
  adversarial, parity, and 42-preset sweep scripts pass.

## [1.10.0] - 2026-12-14

### Fixed

- **Timeline, jobs and status markers kept DSH's stock colours.** Status colours
  were behind an opt-in switch that defaulted to off, so task levels, the "done"
  and "blocked" words, running-work bars and completion dots stayed DSH blue and
  green on a themed window. Measured on the shipped fixtures the raw values were
  also far too faint to see (1.47:1 for `warn`, 1.84:1 for `done` in light;
  t3-chat's error marker hit 1.05:1 in dark). Every status marker is now emitted
  by default and raised to the 3:1 non-text floor.
- **JSON payloads were unreadable on a dark theme.** `json-tree-*` ships as fixed
  literals chosen for a light JSON viewer (`#202124` punctuation, `#1c00cf` keys).
  They are read inside `markdown-code-block`, a surface the theme recolours, so a
  dark theme painted near-black punctuation on its own dark plate. The syntax
  palette now derives from the theme and keeps the 3:1 floor on that plate while
  still separating keys, strings and numbers.
- **The toast action link was 1.52:1.** DSH hardcodes it to a mid blue, but the
  toast plate is *inverted* (`foreground` in both schemes) and the theme recolours
  it — so the "Retry"/"Undo" affordance was nearly invisible. It is now measured
  against the inverted plate it actually sits on (claude: 5.11:1 in dark).

### Changed

- The readability audit grades **28** pairs, up from 17: the five status markers,
  the five JSON syntax colours and the toast action link joined it.

### Tests

- 161 assertions (91 core + 70 backdrop/trash). New coverage pins that status
  markers are emitted without opting in and clear 3:1, that a faint marker is
  raised rather than shipped, and that the toast link clears 4.5:1 on the
  inverted plate. All 42 presets still pass both schemes with zero failures.

## [1.9.1] - 2026-12-14

### Fixed

- **1.9.0 mistook DSH's own Archive for a failed deletion.** DSH ships an
  **Archive chat** action that writes the same `archivedSessionIds` set this
  plugin uses to gate trash moves. 1.9.0 swept every archived session with no
  trash record and adopted it — so a chat the user archived on purpose would
  have been pulled into the trash and its files moved on the next pass. The sweep
  is gone: a half-finished deletion is recognised by its own debris (`entry.json`
  is written before the archive call, so a record without a moved `session/`
  directory is ours to finish), and that path was already handled.
- **A chat deleted while open stayed "waiting to move" forever.** A session that
  is still mounted cannot be moved, and the settings page loaded the trash list
  exactly once — so after the chat closed nothing retried and the delete looked
  like it had silently failed. The page now polls while any row is still pending,
  which is what makes "close it and it finishes" actually true.
- The poll is bounded (30 attempts) and never overlaps itself. A row that can
  never move — a permission error, a chat held open elsewhere — must not become an
  endless four-second request loop while the page stays open.

### Tests

- 160 assertions (90 core + 70 backdrop/trash). Two new cases pin the boundary
  from both sides: a plain DSH archive is left completely alone, and a record
  whose move never completed is finished by the next list call.

## [1.9.0] - 2026-12-14

### Fixed

- **Text that could not be read.** The dimmed text rungs were fixed blends toward
  the page colour (82% / 70% / 55% of the ink kept). On the shipped fixtures that
  landed at **1.5–3.1:1** — captions, placeholders and descriptions were painted
  but invisible. Each rung now starts from the theme's own ink and is only
  deepened as far as its plate requires, so a good theme keeps its exact colours
  and a weak one stops being unreadable.
- **Links and brand text at 1.86:1.** `link` and `brand-text` reused the theme's
  `primary`, which is a fill colour chosen to carry white button text, not ink for
  the page. Both are now held to AA against every plate they land on.
- **Error text at 1.05:1.** `label-error` reused `destructive` the same way. An
  error message is the one string that must be legible when it matters.
- **Inputs painted with the border colour.** `--dsw-specific-input-major` used
  tweakcn's `--input` as the field *fill*, but `--input` is the field's *border*
  (it sits beside `--border` in every shadcn-derived theme). Preset 21 sets
  `--input: #000000` on a white page, which turned fields black with 1:1 body
  text. The fill is now the card/page surface; `--input` already drove the border.
- **Dimmed text that disappeared into a lifted card.** `label-document-preview`
  was measured against a nested `color-mix` the ratio maths could not resolve, so
  the floor was silently unenforced (preset 29: 1.62:1). It is measured against a
  literal plate now.
- **A half-finished deletion left an invisible orphan.** `archiveSession` ran
  before the file move; when the move failed the error was swallowed and reported
  as `moved: false`. The chat vanished from the sidebar, its files stayed on disk,
  and the trash held no record — it could be neither seen nor restored. The
  archive write is now rolled back and the caller gets a real error.
- **Orphaned archives are recoverable.** `list()` now also reports archived
  sessions that have no trash record, and adopts them so the normal move/restore
  path can finish the job. On the maintainer's own profile this recovered **8**
  sessions that had been unreachable.

### Changed

- The readability audit grades **17** ink/plate pairs instead of 8: the dimmed
  tiers, cards, brand ink, markdown captions and citation rules, menu icons and
  document previews were previously never measured at all.

### Tests

- 159 assertions (90 core + 69 backdrop/trash), up from 154. New coverage:
  `ensureContrast` (both directions, unreadable input), `ensureContrastOn` (every
  plate must clear), every dimmed tier on three real fixtures, the failed-move
  rollback, and orphan adoption.
- All 42 tweakcn presets now pass the audit in both schemes with **zero** failing
  pairs, down from 14.

## [1.8.0] - 2026-12-14

### Added

- **DSH 0.3.0 support.** `engines.dsh` is now `^0.2.2-rc.5 || ^0.3.0-rc.1`, so one build
  runs on both releases.
- `--dsw-alias-appearance-selected-fill` / `-border` are mapped: the Appearance picker's
  selected cell follows the theme's accent and ring instead of staying DSH's stock neutral.
  `--dsw-alias-bg-presentation-stage` is deliberately **not** mapped — it is DSH's fixed
  near-black slide stage, and a light theme would flood it white.

### Fixed

- **Chat deletion and restore stopped working on DSH 0.3.** `SessionHeader.createdAt` changed
  from an ISO string to epoch milliseconds, and the trash's "unchanged" guard compared the two
  as strings, so every request failed as `changed`. Both shapes are normalised to one unit;
  nothing else in the trash protocol moved.
- The trash reads the storage root from `persistence.config.root` as well as the legacy
  `persistence.root`, because the JSONL backend stopped publishing the resolved path directly.

### Changed

- `engines.node` follows DSH 0.3's runtime floor: `^24.22.3 || >=26.13.1`.
- The three frozen DSH token snapshots under `tests/fixtures/` were regenerated from
  0.3.0-rc.1 (623 declaration lines / 480 names / 382 usage rows).

### Tests

- 154 assertions (87 core + 67 backdrop/trash), up from 149. New coverage: numeric-`createdAt`
  trunks, `config.root` fallback, an ISO trash record read against a numeric header, and a
  storage root containing spaces and CJK characters.

## [1.7.1] - 2026-12-06

### Fixed

- Delete and restore imported conversations whose session IDs are bare UUIDs.

## [1.7.0] - 2026-12-06

### Added

- Delete chats from the sidebar menu. Closed chat records move to recoverable
  trash. Attached chats are archived and can be moved after they are released.
  Running work and dependent forks block deletion.
- Restore chats and remove workspace registrations in **Chats and workspaces**.
  Workspace removal keeps project files and conversations.

## [1.6.0] - 2026-12-05

### Added

- A reasoning slider in the native model menu with the blue-to-violet track,
  white knob and drifting starfield adapted from Bai-2008's MIT-licensed
  dsh-better-panel. The slider reads the active model's levels and applies the
  selected level on release. Theme accents tint the highest level's nebula and
  knob glow. The starfield honors reduced motion.
- A saved slider switch in Custom theme settings. Turning it off hides the
  slider immediately and leaves the built-in effort menu available.

## [1.5.3] - 2026-12-01

### Fixed

- **`LICENSE` named the wrong copyright holder.** It said `lindz` while `package.json`
  declares `cndoin` and the repository lives under `cndoin`. The git history confirms `lindz`
  and `going-ahead` are earlier identities of the same author (same two account emails), so
  this was a leftover rather than a second contributor — but an MIT licence naming somebody
  the manifest does not mention is exactly the kind of ambiguity a downstream user should not
  have to resolve. Now `cndoin`, matching the manifest.

### Verified for a first-time user

Checked by simulating a stranger's install rather than assuming it:

- **Anonymous clone** of the public repository succeeds with no credentials, and the clone
  builds (`node scripts/build.mjs`) and passes all 140 tests on a machine that had never seen
  the project.
- **The release asset is publicly reachable** without authentication, and its SHA-256 matches
  the one published in the release notes.
- **The documented tarball install works end to end**: download → `tar -xzf --strip-components=1`
  → 14 files → host half loads as real ESM (`name: custom-theme`, `apply` is a function) →
  client half registers a `__ModuleLoader__.load` factory → `cordis.patch.yml` parses.

## [1.5.2] - 2026-12-01

A hardening pass over the paths a user actually hits but the click-through tests did not
reach: reload, teardown, and a damaged profile. No behaviour changed — five new tests now pin
what was already correct, so a future refactor cannot quietly break it.

### Added

- `tests/harness.mjs` gained three capabilities the lifecycle tests needed: a `rawSeed` mode
  (store a payload verbatim, so a half-written localStorage entry can be simulated),
  `failWrites` (make `setItem` throw, as a locked profile or full disk does), and
  `snapshotDom()` / `dispose()` (prove teardown leaves nothing behind).

### Tests

140 unit tests (84 core + 56 backdrop). The five new ones:

- **A saved theme repaints on reload with both schemes.** The service takes a flat map of
  `{ light, dark }` pairs; a token carrying only one scheme would silently fall back to the
  stock colour in the other theme. All 131 emitted tokens are checked for both.
- **A suspended layer paints nothing but keeps its CSS** — the master switch is not a delete.
- **A corrupt saved state degrades instead of crashing** — truncated JSON, wrong types, `null`,
  an empty string, and unknown future keys all render the gallery instead of killing the
  section. A crashed write leaves exactly these behind.
- **A failing storage write is reported, not thrown** — clicking a preset under a full disk
  must not escape the handler.
- **Teardown leaves no node or attribute behind**, checked against a before/after DOM snapshot
  with the wallpaper and glass both active.

### Verified, not changed

- The 66 exports across `core.js` / `backdrop.js` / `shader.js` have no name collisions, so
  inlining them into one closure cannot silently shadow a helper.
- `client.js` contains no `console.log`, no `debugger`, no `TODO`, no leftover template
  placeholder, no `eval`, no `innerHTML`, no `document.write`.

## [1.5.1] - 2026-12-01

### Fixed

- **Gallery tiles did nothing.** Clicking a preset wrote the CSS into the textarea but never
  applied it: the tile called `setDraft()` alone and left the user to find the Apply button.
  Worse, the tile *did* highlight, because `activeId` was derived from the draft, so the
  interface actively reassured you that the click had worked. A tile is an act, not a
  suggestion — it now applies immediately.
- **A preset picked while the master switch was off saved into a suspended layer**, which is
  the same dead-button symptom from a different cause. Picking a preset now re-arms the layer.
- `dispose()` skipped resource deletion once `markLost()` had run, leaking the shader program
  and both GLSL shaders. Cleanup now always runs; only `loseContext` is guarded so it cannot
  fire twice.

### Added

- `data-role` hooks on the apply, reset, detail, load, copy-share and clear-source buttons.
  Before this, addressing a control in a test meant guessing at its class name, and a guessed
  wrong name silently produced a "this button does nothing" false positive.
- `tests/harness.mjs`: one React/DOM/Cordis stand-in shared by every end-to-end test, replacing
  two hand-rolled copies (~4 KB of duplication).

### Tests

135 unit tests (84 core + 51 backdrop). Three of them exist specifically so this class of bug
cannot return silently:

- clicking a tile must write tokens **and** persist, and exactly one tile must end up active;
- **every** interactive control in the settings page is clicked in turn, and any control whose
  handler changes nothing fails the build;
- the wallpaper layer is asserted to be `pointer-events: none` and `z-index: -1`, since a
  full-window overlay that swallowed clicks would look identical to "nothing responds".

## [1.5.0] - 2026-12-01

### Added

- **GPU shader wallpapers.** Three new scenes — **Nebula**, **Plasma** and **Waves** — plus
  **Aurora** promoted to a shader version. Each is a fragment shader over a single
  full-viewport triangle, written by hand: no three.js, no Vanta, no `@paper-design/shaders`,
  no Closure bundle. The scene grid now labels every tile `CSS` or `GPU`.
- `src/shader.js`: GLSL sources, a render-size helper that caps `devicePixelRatio` at 1.5, a
  frame-budget helper, and a renderer whose `dispose()` calls `WEBGL_lose_context`.
- A **CSS backing scene** under every GPU scene. Hardware acceleration is off by default on
  plenty of Windows laptops, and a black window is worse than a simpler wallpaper, so
  `backingSceneOf()` picks a gradient namesake that paints whether or not WebGL comes up.

### Why not an existing library

All three realistic candidates were evaluated and rejected for *this* plugin's shape:

- **`vanta.js`** (MIT) pulls in three.js for what is one fragment shader per effect, and runs
  its own unconditional rAF loop with no pause hook.
- **`@paper-design/shaders`** (Apache-2.0/MIT dual, the best of the three artistically) states
  in its own README that breaking changes ship on `0.0.x` **patch** versions and asks callers
  to pin — unacceptable for a plugin installed by `git pull` into a profile.
- **`shader-web-background`** (MIT-ish) is architecturally the closest match, but ships as a
  Closure-compiled distribution with no npm package and no ES module.

More decisively, all of them own their animation lifecycle. This plugin must stop rendering
when the window is hidden, when the OS asks for reduced motion, and when the user switches the
wallpaper off; and it must hand the GL context back. Owning ~150 lines of harness is smaller
and more honest than adapting someone else's loop.

### Verified before shipping

- **Chromium's context budget.** It caps a renderer at ~16 live WebGL contexts and silently
  evicts the oldest. Checked against the shipped `app.asar`: the only two bundles calling
  `getContext('webgl')` are inside `dsh-experimental-inspector` (the DevTools layer viewer and
  a Console Insights GPU probe), neither on the normal UI path, and `@xterm/addon-webgl` is not
  shipped at all. One context for the wallpaper has the budget to itself — but it is still
  released eagerly on every teardown.
- **The loop stops on three conditions**, each with its own reason string in `diagnose()`:
  `disabled`, `hidden`, `reduced-motion`, plus `context-lost`.

### Fixed

- `dispose()` used to skip resource deletion once `markLost()` had run, leaking the program and
  both shaders. Cleanup now always runs; only `loseContext` is guarded by a `released` flag so
  it cannot fire twice.

### Tests

129 unit tests (84 core + 45 backdrop). The new ones pin the GLSL contract (every uniform the
harness sets is declared, braces balance, `gl_FragColor` is written), the CSS/GPU catalogue
agreeing in both directions, the frame-budget maths, the DPR cap, and an end-to-end VM run
that mounts a GPU scene and asserts the context is released when the user switches to an image.

## [1.4.0] - 2026-12-01

### Added

- **Procedural live wallpapers.** A third background kind alongside image and video: four
  built-in scenes (**Aurora**, **Mesh gradient**, **Starfield**, **Grid**) generated as CSS
  keyframes. No canvas, no WebGL, no shader, no bundled asset, no network — so the feature
  works offline and adds nothing to the package. Flow speed and scene strength are adjustable.
  Only `transform` and `opacity` animate, which keeps the motion on the GPU compositor while
  the renderer streams tokens; `prefers-reduced-motion` freezes the scene to a still frame
  instead of merely slowing it.

### Documented

- **Why there is no see-through-window mode.** Putting Wallpaper Engine behind the app and
  making the window translucent is impossible with the shipped desktop build, and the reason
  is verifiable rather than assumed: DSH's `lib/main.js` (848,505 bytes) contains **zero**
  occurrences of `transparent:`; the Windows main window uses an opaque `backgroundColor`
  (`chromeFallbackFill()`), `backgroundMaterial: 'acrylic'` appears only on the welcome window,
  and `vibrancy` / `#00000000` only on macOS. The preload exposes no renderer-callable
  `setBackgroundColor` and no window-control IPC, so no plugin can change it at runtime.
  Doing it anyway would require patching and re-signing `app.asar` on every DSH upgrade. Live
  scenes are the honest alternative: the animation happens inside the window.

### Changed

- `describeMedia()` returns a `live` descriptor with no attributes, and `hasMedia` now asks
  the *kind* rather than the source string, because a scene legitimately has no URL.
- Switching to a live scene clears any stored URL, so switching back cannot resurrect a
  wallpaper the user thought they had replaced, and a URL handed to a live scene is reported
  as an error rather than silently dropped.

## [1.3.0] - 2026-12-01

Four changes, each one answering something measurable rather than a hunch.

### Added

- **Master switch.** The theme can be turned off without being deleted. Previously the only
  way to compare against DSH's stock look was **Restore default**, which also erased the
  pasted CSS — one misclick away from losing a tuned theme. A `suspended` flag now gates the
  override layer: `restore()` and `suspended` are independent, the CSS stays in storage and in
  the paste box, and switching back on re-stacks the identical mapping.
- **14-preset gallery** (was 3). Each preset renders as a two-tone tile drawn from its own raw
  variables — left half the light palette, right half the dark one — before any mapping runs,
  so the preview cannot disagree with what applying it produces. Clicking loads into the paste
  box; it still does not apply. New: Catppuccin, Notebook, Nature, Ocean Breeze, Midnight
  Bloom, Solar Dusk, Cyberpunk, Starry Night, Neo Brutalism, Mono, Candyland.
  Regenerate with `node scripts/build-presets.mjs`.
- **WCAG 2.1 readability audit.** Eight text/plate pairs (body, secondary, card, input, primary
  button, link, error, tiny caption) graded in the scheme the user is currently looking at —
  resolved from `theme.getTheme().active.colorScheme`, with a `MutationObserver` on
  `body[data-ds-dark-theme]` as the fallback — and measured on the tokens actually emitted.
  `contrastRatio()` is real WCAG maths over linear-light sRGB, including `oklch()` decoded via
  Ottosson's OKLab matrices; the unit tests pin 21:1 for black-on-white, 1:1 for a colour on
  itself, and the `#767676`-on-white AA boundary. Grading uses the exact ratio, so 4.49 cannot
  round up into a pass, and a pair the theme does not supply is `skipped` rather than approved.
- **Share codes.** `encodeShareCode()` packs the CSS *and* the mapping options into one
  URL-safe `dsct1:` string, and `parseThemeInput()` recognises a code pasted into the CSS box
  — including one embedded in a chat message. Plain CSS could not do this: the same palette
  maps differently depending on which switches were on.

### Changed

- **18 more tokens are mapped** (163 → 180): the sidebar glass and wash family
  (`sidebar-glass-fill/-hover/-collapsed-fill/-collapsed-hover`, `sidebar-wash-top/-bottom`
  and their `-clear` endpoints, `sidebar-tint`), `sidebar-right-flash`, `guide-hero`, the four
  `onboarding-*` surfaces, and `label-deep-diving` / `-shimmer`. These matter specifically
  because this plugin can put a wallpaper behind the window: leaving the sidebar plates at
  DSH's stock white/black alpha made the sidebar read as an unrelated grey slab over a photo.
  New `alphaOver()` supplies the theme's hue while preserving the alpha DSH shipped, and
  passes an already-translucent colour through instead of diluting it twice.
- **The run-status JSON now separates `theme.*` from `wallpaper.*`.** It used to report a flat
  `enabled` that meant "wallpaper enabled", so a perfectly applied theme read as switched off.
  `theme.active`, `theme.tokenCount` and `theme.suspended` answer the theme question directly.
- The preset `<select>` is gone; the gallery replaces it.

### Fixed

- A theme gallery tile, the audit rows and the share code all recompute from the state that is
  actually live, so toggling the master switch or the light/dark preference updates them
  without a reload.

### Notes

- The bundled Claude preset scores **3.9:1** for white text on its orange primary button in
  light mode — below AA. That is the theme's own choice, and the audit now says so instead of
  showing a green tick. The plugin does not silently "fix" a preset's palette.
- Success and warning states still keep DSH's colours unless *Tint success and warning states*
  is enabled, and the hue gate still refuses a "success" candidate that is not green.

## [1.2.0] - 2026-11-23

- Added opt-in reply text fade-in and composer button motion that follow the system reduced-motion preference.
- Kept the frosted effect while typing. Added a soft reflection that follows the upper edge and a brief press ripple on a separate layer.
- Made wallpaper toggles update the shell transparency immediately, preserved the saved theme when an import fails, and remembered explicit font choices across restarts.

## [1.1.0] - 2026-11-19

Track DSH **0.2.2-rc.5** (the current stable build and the `nightly` feed; rc.5 is the
latest — checked against `…/feeds/win-x64/nightly.yml`, which still reports `0.2.2-rc.5`).
Every runtime contract the plugin uses was re-verified inside the shipped `app.asar`; no
breaking change affected it. Three of DSH's own changes did need work, and one existing
bug was confirmed still present.

### Added

- **17 tokens introduced in rc.5 are now mapped**, so those surfaces follow the theme
  instead of staying stock: the card plates (`card-fill`, `card-fill-hover`,
  `card-tile-fill`), the inverted hover cards and their four labels
  (`hovercard-bg`, `hovercard-label-primary/-secondary/-tertiary`,
  `hovercard-state-done/-error`), `label-on-color`, `label-error`, `border-selected`,
  the three activity charts (`chart-messages/-system/-tools`) and `trajectory-accent`.
- **A palette icon for the Settings section.** rc.5 renders a `settings.section.icon`
  list slot (`{ size, active }`) next to each section label; without an entry the shell
  falls back to a generic gear, which made this section indistinguishable from any other
  third-party one. The icon is inline SVG on a 16-unit grid and inherits `currentColor`.
- Regression tests for the new tokens and for both window-region repairs, plus an
  allowlist test that fails if DSH ever starts declaring one of the ten tokens it
  currently reads but never defines.

### Fixed

- **macOS window dragging with a wallpaper enabled.** DSH 0.2.2-rc.2 removed the global
  `no-drag` exclusion that arbitrary content used to inherit (upgrade guide
  `window-drag-regions`), so a custom overlay covering the header must now declare its own
  region. The wallpaper layer is mounted `position: fixed; inset: 0` across the window, so
  the client half now sets `data-window-drag-exclude` on it. It is already
  `pointer-events: none`, so only the region computation changes — never click behaviour.

### Changed

- **Test fixtures regenerated from 0.2.2-rc.5.** `dsh-token-defs.txt` grew from 441 to 477
  names (`token-usage.json` from 196 to 288 rows). The usage snapshot now counts `var()`
  reads in the built `lib/` bundles only, since the shipped `src/` CSS repeats the same
  rules and would double-count.
- Token coverage is now **155–171 tokens per theme** (was 140–156).
- 108 unit tests (was 97): 75 core + 33 backdrop.

### Verified, unchanged

- `__ModuleLoader__.load({ id, factory })`, `ctx.theme.overrideTokens` (still requires a
  `{ light, dark }` pair and still rejects a bare string), `ctx.locale.register` / `bind`,
  `ctx.slots.inject('settings.section')` (still `{ kind: 'list', scope: 'root' }`, function
  `label`, `order` sorting), the generator form of `ctx.effect` that `slots.inject` relies
  on, and the stable `data-ds-dark-theme` / `data-windows-titlebar` / `data-composer-card` /
  `data-window-drag` selectors.
- **A DSH-side gap, documented rather than worked around:** ten tokens that shipped
  components read (`--dsw-alias-label-error`, `--dsw-alias-fill-l1`, `--dsw-alias-bg-l2`, …)
  are never declared by DSH itself, so those consumers inherit a colour. Since an
  undeclared custom property inherits, mapping `label-error` from the theme is correct and
  the other nine stay untouched. Full table in `docs/evidence.md`.

### Documentation

- Version references corrected from 0.2.2-rc.1 to 0.2.2-rc.5 (README ×2, README.zh-CN,
  docs/evidence, CHANGELOG).
- `docs/ai-install.md` no longer reads as if installing into `desktop` were forbidden
  outright: the `dsh` CLI cannot write that profile, but the app's plugin manager can, and
  that is how a Desktop-only machine installs the plugin.

---

## [1.0.1] - 2026-11-11

Compatibility check against the installed DSH **0.2.2-rc.1** (the same build the
plugin was written against; the apparent 2026-11-09 "update" was a same-version
re-download that failed with Windows error 32). Every runtime contract the plugin
uses — the `__ModuleLoader__` closure factory, `ctx.theme.overrideTokens`,
`ctx.locale`, `ctx.slots.inject('settings.section')`, the three injected client
packages and the stable `data-*` selectors — is unchanged. **No compatibility
changes were needed.**

### Fixed

- **Fonts no longer look bold / unusable (CJK).** `buildOverrides()` and the
  settings page both defaulted `fonts` to `true`, which wrote tweakcn's
  Latin-only `--font-sans` (e.g. `Geist, sans-serif`) INLINE on `<body>` through
  `overrideTokens`. That beat DSH's built-in stack containing `PingFang SC` /
  `Microsoft YaHei` and ignored the user's own font settings; Chinese fell back
  to a system font and `font-synthesis` faked bold for the UI's many
  `font-weight:500` elements. Font takeover is now **off by default**, an
  existing saved `fonts:true` profile is migrated to `false` on load, and the
  settings page adds `font-synthesis: none` to its own cards. Explicit opt-in
  still works.

### Added

- **Dropdown choice next to every slider, with both controls kept.** Eleven
  numeric parameters now have discrete stops in a `<select>`; picking one sets
  the exact value and dragging the slider moves the dropdown to "Custom". The
  two controls read/write the same state.
- **One-click glass quality presets** — `Smooth` (recommended for low-end PCs),
  `Balanced` (the shipped defaults) and `Fine` — plus an honest `Custom` label
  whenever the numbers are hand-edited.

### Changed (performance: the reported frame drops)

- `Smooth` uses a **single `blur()`** instead of a four-pass
  `blur · saturate · brightness · contrast` chain, no refraction SVG, no hover
  transition and **no pointer-tracking listeners at all** (a static specular
  light). `Balanced` caps pointer repaints at ~30 fps with a trailing flush so
  the last cursor position is never lost; `Fine` keeps the original path.
- `glassPreset` is a persisted, validated field; stored custom numbers are
  never mislabelled as a named look.

### Tests

- 105 unit tests (73 core + 32 backdrop) plus all six compatibility / generator
  / adversarial / preset-sweep scripts. New regressions cover the font default,
  dropdown stop ranges, preset round-trips, the cheap `Smooth` CSS and the
  custom-label migration.

---

## [1.0.0] - 2026-11-08

First public release.

### Added

- **Two-palette theme import** from [tweakcn](https://tweakcn.com) CSS. Supports v4
  `oklch()`, v3 HSL triplets, `:root` / `.dark` / `[data-theme]` / `:host` / grouped
  selectors, `@theme inline` font stacks, shadcn registry JSON, markdown fences, BOM,
  CRLF and prose-wrapped pastes.
- **Single-palette companion derivation** so a light-only or dark-only community export
  still produces a legible second scheme.
- **140–156 design tokens** mapped onto DSH's alias / specific / radius / font / static-ramp
  token surface, delivered separately for light and dark.
- **Custom wallpaper**: image or video, blur / dim / tint, local image downscaling to
  1920 px + JPEG re-encode, independent of the theme paste.
- **Liquid-glass composer**: frosted `[data-composer-card]` with a pointer-following white
  specular highlight, no element transform.
- **Paste safety**: only custom-property declarations are read; the paste is never inserted
  as a stylesheet.
- **Settings page** (`settings.section`, `order: 32`) with three presets, live status,
  run-status diagnostics, and zh / en locales.
- **97 unit tests** plus six compatibility / adversarial / generator-parity probes and a
  read-only byte-for-byte freshness check for the generated `client.js`.
- **Self-contained test fixtures** — a plain `git clone` runs `npm test` offline with no
  extra checkout. Snapshots are fact data (CSS variable values / token names), not
  bundled upstream source.

### Design decisions

- **Zero CSS by default.** With glass and wallpaper off, the plugin injects no stylesheet,
  no SVG filter and no token override, so it adds no per-frame compositing cost to a live
  stream. An earlier internal revision enabled an SVG displacement filter by default; it
  was identified as the most likely cause of janky output and removed.
- **No typing-speed feature.** DSH owns chunk arrival; a client plugin cannot change it
  without rewriting the conversation renderer. The feature was removed rather than shipped
  as a cosmetic approximation.
- **Only two shell tokens** may become translucent; layer-1/2, overlay, input-major and
  static ramps stay opaque to protect code blocks, tables and popovers.
- **No `!important`** in the glass rules, so DSH's focus and error states survive.

### Removed before release

- The streaming "tail caret" / orb module (source, stylesheet, tests, settings, docs).
  It could not reliably sit at the text end without rewriting the conversation renderer.

---

[1.0.0]: https://github.com/cndoin/dsh-custom-theme/releases/tag/v1.0.0
[1.1.0]: https://github.com/cndoin/dsh-custom-theme/releases/tag/v1.1.0
[1.2.0]: https://github.com/cndoin/dsh-custom-theme/releases/tag/v1.2.0
