# dsh-custom-theme

**All-in-one visual customization suite for [DeepSeek Harness](https://github.com/deepseek-ai/DeepSeek-Harness).**
Import themes from **[tweakcn](https://tweakcn.com)**, **VS Code JSON/JSONC**, or **Base16 YAML/JSON**, browse **42 built-in presets**, auto-extract WCAG-safe palettes from wallpapers, customize **IndexedDB image/video wallpapers & theme-synced WebGL shaders**, enable **Fresnel liquid glass**, a **nebula reasoning-effort slider**, a **floating live-tweak dock**, and **10 built-in GPU-composited startup animations** (plus custom image/video intros).

[中文说明](README.zh-CN.md) · [Online Theme Playground](docs/playground/index.html) · [Install with an AI agent](docs/ai-install.md)

**New in v2.7.0** · [Remove a workspace and its chats](#remove-a-workspace-and-its-chats) without sending chats to Ungrouped. [Multi-select](#select-and-delete-multiple-chats) now supports permanent deletion too.

![Light and dark glass previews beside the reasoning slider during a drag and at maximum effort](assets/liquid-glass.png)

These are the plugin controls rendered with sample model data. The active model supplies the levels and labels.

**v2.7.0 targets DeepSeek Harness 0.4.0-rc.2.** If you are on 0.3.0-rc.4, stay on [v2.4.1](https://github.com/cndoin/dsh-custom-theme/releases/tag/v2.4.1).

---

## What you get

| | |
| --- | --- |
| **Two palettes from one paste** | `:root { … }` → light, `:root.dark { … }` → dark. A single-palette theme gains a legible companion automatically. |
| **Whole-UI coverage** | 192–204 design tokens per theme: alias layer, specific surfaces, sidebar glass and wash, onboarding, focus rings, radii, fonts, and 38 static colour ramps. Light and dark are delivered separately. |
| **Master switch** | Turn the theme off without deleting it. Your CSS survives; the stock UI comes back; one click restores the look. |
| **42-preset searchable gallery** | All 42 tweakcn presets rendered as dual light/dark tiles with live search, plus Visual Palette Studio (zero-CSS color pickers) and Saved Theme Library with JSON backup. |
| **Multi-format import** | Accepts tweakcn/shadcn CSS & registry JSON, **VS Code color theme JSON/JSONC**, **Base16/Base24 YAML & JSON**, and `dsct1:` share codes. |
| **WCAG 2.1 readability check** | Twenty-eight text/plate pairs graded in the scheme you are looking at, measured on the tokens actually emitted. Below-AA spots are named instead of hidden. |
| **Share codes** | One `dsct1:…` string carries the CSS *and* the mapping options, so someone else reproduces your theme exactly. |
| **Paste-safety** | Only CSS custom-property *declarations* are read. Pasted content is never inserted as a stylesheet. `url()`, `@import`, `expression()`, `javascript:`, braces and semicolons are rejected. |
| **Wallpaper & WebGL shaders** | Procedural **CSS & theme-synced WebGL scenes**, **IndexedDB local images/videos (up to 150 MB)**, separate dark-mode wallpaper, focus/zoom/surface-opacity sliders, sidebar frost, and **one-click wallpaper color extraction**. |
| **Liquid glass** | Dual-mode calibrated frosted composer with Fresnel grazing rim, subtle chromatic dispersion, pointer-following specular glow, and click ripples. The element itself never scales or transforms. |
| **Custom startup animations** | **10 built-in GPU-composited templates** (Aurora Emblem, Linear Light Beam, Liquid Glass Curtain, Raycast Spotlight, macOS Hello, Hacker Terminal Boot, Cyber Pulse, Synthwave Grid, Zen Ink Wash, Minimal Bloom) plus custom image/video intros and 4 silky exit transitions. |
| **Floating quick dock & conflict guard** | Optional collapsible corner pill for live tweaking while viewing chats, plus automatic conflict detection for overlapping DSH appearance plugins. |
| **Interaction effects** | Optional fade-in for new reply text, button feedback and glass that stays visible while typing. |
| **Reasoning effort** | Drag the slider in the composer's model menu and release to apply a level to the current session. Levels and labels come from the active model. The color gets stronger with higher levels, and only the highest level sparkles. The slider is hidden when there is no choice. To use the keyboard, focus Reasoning effort, press Enter, then use the arrow keys. |
| **Chat management** | Select chats, restore them from trash, delete them permanently or clean up a workspace. Removing project files requires separate confirmation of the full path. |
| **Local storage** | Appearance preferences stay in the renderer. The host handles recoverable chat deletion. Remote wallpapers load from the address you supply. |

Turn the slider on or off under **Settings → Custom theme → Enable reasoning effort slider**.
It starts on. Turn it off to restore the built-in effort menu. Grab the lens anywhere
to preserve your grip, or click the track to jump directly. Speed stretches the lens
and direction shifts the highlights. The floating label shows the level and its position
in the model's list. Press Esc to cancel. The starfield plays on hover or focus once
the host confirms the highest level.
The blue-to-violet track and starfield are adapted from
[Bai-2008/dsh-better-panel](https://github.com/Bai-2008/dsh-better-panel) (MIT).

### Remove a workspace and its chats

Right-click a workspace in the sidebar and select **Remove workspace and chats…**, or open **Settings → Chats and workspaces → Workspaces**. The built-in Harness workspace removal command only unregisters the workspace, leaving its chats in Ungrouped.

Review the count and titles of all unarchived chats, including those hidden in collapsed lists. **Both checkboxes start off and work independently.**

| Selection | Chats | Project folder |
| --- | --- | --- |
| Defaults | Move to recoverable chat trash | Keep |
| Permanently delete chats and original session files | Skip trash and erase session directories, including related subagent and side chats | Keep |
| Also permanently delete the entire project folder | Move to recoverable chat trash | Erase after you enter the exact full path |
| Both | Delete permanently | Erase after you enter the exact full path |

![Sample workspace with defaults on the left and both options selected, awaiting full path confirmation, on the right](assets/workspace-cleanup.png)

**Folder deletion bypasses the system trash.** This includes source code, hidden files, `.git` and uncommitted work. Restoring a chat leaves the folder and workspace registration deleted. The option is disabled for volume roots, protected or unavailable folders, overlapping workspaces and workspaces with multiple folders.

Existing archives are kept. The plugin processes chats before removing the workspace. If a running task, dependent chat or changed list interrupts cleanup, check the results before retrying. Completed actions stay in effect.

- **Chats only** · Single and multi-select confirmations also offer permanent chat deletion. Both keep project files and workspace registrations.
- **Older trash** · Open **Settings → Chats and workspaces → Chat trash**. Permanently delete one item or choose **Empty trash…**, then review the list and check the confirmation box. Permanent deletion is irreversible.
- **Linked installs** · If the version number updates but the preview still fails, disable and re-enable Custom Theme in the plugin manager to reload the host code.

### Select and delete multiple chats

1. Expand the workspaces you want to tidy up. Click **Select chats** in the sidebar header, or choose **⋯ → Select chats** on a chat to start with that chat checked.
2. Click a row to toggle it. **Shift-click** selects a range. Use **Space** or **Enter** from the keyboard. **All** covers the rows in every expanded list, including rows you can scroll to. Expand any additional chats you want to include first.
3. Click **Delete**, review the count and titles, then confirm **Move to trash**. The review shows available workspace names for mixed selections and the last six ID characters for duplicate titles. Press **Esc** to cancel the review and again to exit selection.
4. Check the counts for moved, waiting and unfinished chats. Each failure has a reason. Unfinished rows still in the list stay selected for retry. Restore individual chats under **Settings → Chats and workspaces → Chat trash**.

![Three sample chats selected in a light sidebar and listed in the dark confirmation dialog](assets/batch-chats.png)

*The preview uses the plugin controls with fictional chat titles.*

- **Selection scope** · Blank chats, archived chats and hidden rows are excluded. Collapsing a group clears its hidden selections. Batch deletion keeps workspaces and project files.
- **While work is running** · Active chats and histories needed by a fork are kept. Attached idle chats are hidden first. Once released, open Trash to finish moving them. Trash retries every four seconds for up to 30 attempts. Reopen it to check again.
- **Single chats and archives** · **⋯ → Delete chat…** still works. Harness keeps its own archived chats in place. The plugin never sweeps native archives into trash.

### Streaming and interaction effects

Enable **Streaming and interaction effects** in the plugin settings. Newly committed
reply text fades in over about 145 ms. DSH keeps control of delivery timing and Markdown.
The effect paints text ranges in place, preserving selection and copy, and pauses when
the page is hidden or the system requests reduced motion. It requires browser support
for CSS Custom Highlights. Wallpaper, glass and interaction effects start off.

---

## Install

### Requirements

- **Desktop** users can add `https://github.com/cndoin/dsh-custom-theme` through the in-app
  plugin manager or check for updates on the installed plugin. After applying changes,
  open **Settings → Custom theme → Canvas & glass**. The commands below are for CLI-managed
  profiles such as `web`.
- Node.js 24.22.3 or a newer 24.x, or 26.13.1 and above (see `engines.node`), for development
  and rebuilding `client.js`. **Running the plugin needs no build step**: the generated
  `client.js` is committed.
- **Compatibility (verified 2027-01-02 against the installed 0.4.0-rc.2 build): DSH
  0.4.0-rc.2** — `engines.dsh` is `^0.4.0-rc.2`. Every runtime contract was re-checked
  inside the current `app.asar`: the `__ModuleLoader__.load({ id, factory })` closure
  factory, `ctx.theme.overrideTokens` (still requires a `{ light, dark }` pair),
  `ctx.locale.register` / `bind`, the slots this plugin registers into
  (`settings.section`, `settings.section.icon`, `conversation.input.model.options`,
  `shell.overlay`, `sidebar.workspaces.header.action`, `sidebar.workspaces.session.row.action`,
  `sidebar.workspaces.session.menu.item`), the generator form of
  `ctx.slots.inject` used for the settings section, the `connection.fetch.register`
  exact-route contract (`{ path, methods, requestBody, fetch }`), the host services
  `connection`, `workspaceRegistry`, `sessionPersistence` and `sessions`, and the stable
  `body[data-ds-dark-theme]` / `html[data-windows-titlebar]` /
  `html[data-platform="darwin"]` / `[data-composer-card]` / `[data-window-drag]` /
  `[data-window-drag-exclude]` selectors — none were renamed.
  What 0.4.0-rc.2 changed, and why this release is compatible:
  1. **`engines.dsh` moved to `^0.4.0-rc.2`.** 0.4.0-rc.2 refused v2.4.1 with
     `incompatible-version` because the old `^0.3.0-rc.4` range excludes 0.4.x; the
     bundle and its client entry load again.
  2. **Workspaces own an environment (storage v3).** The host `Workspace.path` /
     `status()` were removed, but the Web projection (`WorkspaceView`) still carries
     `workspaceId`, `title`, `path` (now the default environment's main directory), and
     the client `workspaces.list` snapshot is unchanged. The trash still uses
     `workspaceRegistry.archivedSessionIds` / `archiveSession` / `unarchiveSession`,
     `WorkspaceActiveSessionError.activity`, and `workspaces.delete(id)`; session
     directories and project keys are still `encodeSegment(id)` / `projectKey(cwd)`, so
     the move/restore path logic is unchanged.
  3. **`Theme.listTokens` now reports only the 14 documented built-in tokens.** The full
     shipped stylesheet still declares the same 453 `--dsw-*` names, and `overrideTokens`
     still accepts arbitrary `{ light, dark }` pairs. Every high-traffic colour token
     remains mapped; `--dsw-desktop-window-tint` is a desktop renderer-shell material
     outside the Web token sheet and is deliberately not overridden.
  4. **Model-menu root inserts a non-interactive material `<div>` before its buttons**
     (`MenuSurface`). The duplicate-Effort suppression filters direct children by
     `BUTTON[role="menuitem"]`, so it still marks only the native Effort row and restores
     it on unmount. `ModelDirectoryState` and the `conversation.input.model.options`
     owner props (`locked`, `reportFailure`) are unchanged.
  5. **Transcript width variables and conversation scroll marks moved** to the message
     column and scrollport; this plugin reads neither, and its CSS never depended on them.
  6. **Session persistence.** Trash continues to use `list`, `stat`, `open` and `close`.
     Permanent deletion checks `sessionPersistence.capabilities().delete` and calls
     `workspaceRegistry.deleteSession(id)` for the session files and registry entries.

  The Windows and macOS window adapters (the Windows caption-drag repair, the macOS `no-drag`
  exemption for the wallpaper layer) depend on the `dataset.windowsTitlebar` and
  `dataset.platform` markers that the preload scripts still write in 0.4.0-rc.2, so their
  logic is unchanged.

### Three commands

```bash
git clone https://github.com/cndoin/dsh-custom-theme.git "$HOME/.dsh/plugins/dsh-custom-theme"
dsh plugin --profile web add link:"$HOME/.dsh/plugins/dsh-custom-theme"
dsh plugin --profile web install
```

Then restart the host (`dsh web`) — the host half mounts only at process start.

### Offline / no-git install

Every [release](https://github.com/cndoin/dsh-custom-theme/releases) carries a
`dsh-custom-theme-<version>.tgz` attachment and a `SHA256SUMS.txt` checksum file.
Download both to the same directory and check the hash before extracting.
The archive includes the built `client.js`.

```bash
sha256sum -c SHA256SUMS.txt
mkdir -p "$HOME/.dsh/plugins/dsh-custom-theme"
tar -xzf dsh-custom-theme-2.7.0.tgz -C "$HOME/.dsh/plugins/dsh-custom-theme" --strip-components=1
dsh plugin --profile web add link:"$HOME/.dsh/plugins/dsh-custom-theme"
dsh plugin --profile web install
```

On Windows, compare `Get-FileHash .\dsh-custom-theme-2.7.0.tgz -Algorithm SHA256`
with the value in the checksum file.

> **Not on npm.** The name `dsh-custom-theme` on the public registry belongs to a different
> author (`Sparrived`, v0.10.0) and is unrelated to this project. This plugin is distributed
> through GitHub only; installing `dsh-custom-theme` from npm gets you the other package.

Verify:

```bash
grep -A6 '"dsh"' "$HOME/.dsh/profiles/web/package.json"
# dsh-custom-theme must appear in dsh.profile.bundles
```

> **`declares no dsh.bundle`?** pnpm does not always create a root link for `link:`
> dependencies. Create it yourself — a junction on Windows
> (`New-Item -ItemType Junction -Path "$HOME\.dsh\profiles\web\node_modules\dsh-custom-theme" -Target <clone>`),
> a symlink elsewhere — and declare `"dsh-custom-theme": "link:<abs path>"` under
> `dependencies` in the profile's `package.json`. Then re-run `dsh plugin --profile web install`.

### Desktop profile

The `desktop` profile is managed by the Electron application, not the CLI. If you installed
through the app's plugin manager, the plugin is already active and the `client.js` change
is visible after a reload (`Ctrl+R`) or a Harness restart. State lives in the browser's
`localStorage` under `dsh-custom-theme/v1`, so it persists across reloads but is not synced
between machines.

### Uninstall

```bash
dsh plugin --profile web remove dsh-custom-theme
```

---

## Use

**Settings → Custom theme** (registered into `settings.section` with `order: 32`).

1. Pick a theme at [tweakcn.com](https://tweakcn.com) (or build your own), click **Copy theme**.
2. Paste it into the box and click **Apply theme**.
3. **Restore default** puts everything back.

### Master switch

The first card is an on/off switch. Turning it **off** removes every token the plugin
writes and leaves DSH's own theme in place, while **keeping your saved CSS**. Turning it back
on restores the exact same look.

This exists because the only way to compare against the stock appearance used to be
**Restore default**, which also deletes the CSS you pasted — one misclick away from losing a
theme you had tuned. *Restore default* still exists and still destroys the CSS; the switch is
the non-destructive one.

### Theme gallery

Forty-two built-in presets, each drawn as a two-tone tile: the left half is the preset's light
palette (page / primary / accent / ink), the right half its dark palette. Clicking a tile
**applies it immediately** and fills the paste box for further editing.
Claude / Amethyst Haze / T3 Chat / Catppuccin / Notebook / Nature /
Ocean Breeze / Midnight Bloom / Solar Dusk / Cyberpunk / Starry Night / Neo Brutalism / Mono /
Candyland, and 28 more.

### Readability check

Every applied theme is graded against **WCAG 2.1** contrast for the scheme you are currently
looking at. **Twenty-eight** pairs are measured — body, secondary and card text, inputs, the
primary button, links and brand ink, error text, each dimmed tier (tertiary, caption, dimmed,
disabled), markdown captions and citation rules, menu icons, document previews, the five
status markers the Timeline draws its task levels and status words with, the JSON syntax
palette read inside code blocks, and the toast action link (which sits on an *inverted*
plate, so it is measured against that, never the page) — each against the floor that applies
to it (4.5:1 for body copy, 3:1 for the smallest and for non-text marks).

The earlier version of this check measured eight pairs and only those. Everything else was
never graded, which is how a theme could ship captions at **1.5:1** while the panel showed a
clean result. Those blind spots are now covered, and the mapping was changed so the numbers
pass: the dimmed tiers are no longer fixed blends toward the page colour (they were being
washed out to invisibility), and `link`, `brand-text`, `label-error` and the primary button
label are each held to AA against every plate they actually sit on.

All 42 bundled tweakcn presets now pass the audit in both schemes with **zero** failing pairs.

The numbers are computed from the tokens the plugin **actually produced**, not from the raw
paste, so what you read is what reaches the screen. This is not theoretical: the bundled
Claude preset scores **3.9:1** for white text on its orange primary button in light mode,
which is below AA — the audit says so instead of showing a green tick.

A pair whose two tokens are absent is reported as `—`, never as a pass.

### Share codes

**Copy share code** encodes the CSS *and* the active mapping options into one
`dsct1:…` string. Pasting it into the same box reproduces the theme exactly, options included —
plain CSS alone could not, because the same palette maps differently depending on which
switches were on. Codes are UTF-8 and URL-safe, so non-ASCII theme names survive.

### Wallpaper and glass

Move or tap inside **Glass preview** to try the same material used by the composer,
even with composer glass off. The values show opacity and effective blur after any
performance cap. While typing, a light layer of the input colour supports the text.
With a theme applied, shell opacity now follows live scenes as well as image and video wallpapers.

The wallpaper and glass card is independent of the theme paste; changes are instant and do
not require Apply. Both are **off by default** — enable them only if you want them.

The background has three kinds:

| Kind | What it is |
| --- | --- |
| **Live** | A built-in CSS or WebGL scene. |
| **Image** | An HTTP(S) URL or a local image. If IndexedDB is unavailable, local images are resized and stored as JPEG. |
| **Video** | An HTTP(S) URL or a local MP4, WebM or Ogg video stored in IndexedDB. |

#### Live scenes

Seven built-in scenes in two engines, both with nothing to download:

| Engine | Scenes | What it is |
| --- | --- | --- |
| **CSS** | Aurora · Mesh gradient · Starfield · Grid | CSS keyframes only. Cannot fail, no GPU needed. |
| **GPU** | Nebula · Plasma · Waves | A WebGL fragment shader, one draw call of one triangle. |

Two constraints shaped the CSS engine:

- **Only `transform` and `opacity` animate.** Both are compositor properties, so the motion
  keeps running on the GPU while the renderer is busy streaming reply tokens. Animating
  `background-position` or `filter` would force a full-window main-thread repaint every
  frame — exactly the jank this plugin already fights elsewhere.
- **`prefers-reduced-motion` freezes the scene outright.** A breathing gradient is precisely
  what that preference exists to stop, so it gets a still frame rather than a slower
  animation.

The GPU engine is hand-written GLSL (~150 lines of harness, no dependency) and every GPU
scene also paints a **CSS backing scene underneath**, so a machine with hardware acceleration
off shows a gradient instead of a black window. The render loop:

- caps at **30 fps** — gradients this slow gain nothing from 120;
- stops entirely when the page is hidden, the OS asks for reduced motion, or the wallpaper is
  switched off;
- releases the WebGL context on teardown, including a `WEBGL_lose_context` call, because
  Chromium only allows ~16 live contexts per renderer and a detached canvas can hold one.

> **Why not `vanta.js` / `@paper-design/shaders` / `shader-web-background`?** All three were
> considered. Vanta pulls in three.js and drives an unconditional rAF loop; Paper's own README
> says breaking changes ship on `0.0.x` patch versions and asks you to pin, which is a bad fit
> for a plugin installed by `git pull` into a profile; `shader-web-background` is the closest
> architecturally but is a Closure-compiled distribution with no npm package. Adapting any of
> them to this lifecycle would be larger than owning the harness.

Flow speed and scene strength each have a slider and a discrete-stop dropdown.

#### Why there is no "see-through window" mode

The obvious wish is to put Wallpaper Engine (or any animated desktop) *behind* the app and
make the window translucent. That is **not possible** with the current DSH desktop build, and
the reason is in the main process, not in this plugin:

- Electron can only make a window translucent via the `transparent: true` **creation-time**
  flag. DSH's shipped `lib/main.js` contains **zero** occurrences of `transparent:`.
- On Windows the main window is created with an **opaque** `backgroundColor`
  (`chromeFallbackFill()` → `#1b1b1c` / `#f9fafb`) plus `titleBarStyle: 'hidden'`.
- `backgroundMaterial: 'acrylic'` appears **only on the welcome window**, and `vibrancy` /
  `backgroundColor: '#00000000'` only on macOS.
- The preload exposes no renderer-callable `setBackgroundColor` and no window-control IPC
  channel, so a plugin cannot change any of this at runtime.

Making it work would mean patching and re-signing `app.asar` on every DSH upgrade, and would
turn a self-contained plugin into a fork of the host. The live scenes are the honest
alternative: the animation happens *inside* the window, where a plugin is actually allowed to
draw.

Every numeric parameter now has **both** a discrete-stop dropdown and its original slider
(the two stay in sync); dragging the slider flips the dropdown to "Custom". The glass card
also offers three one-click quality presets: **Smooth** (recommended on low-end machines:
one shallow `blur()` and a static surface), **Balanced** (pointer-following light and press
ripples), and **Fine** (more pronounced light and depth).

**Fonts are off by default.** tweakcn's `--font-sans` is usually Latin-only (e.g.
`Geist, sans-serif`); enabling takeover wrote it INLINE on `<body>` through
`overrideTokens`, beating DSH's built-in `PingFang SC` / `Microsoft YaHei` stack and the
user's own font choice, so CJK text fell back to a system font with synthesized bold. An
existing saved `fonts:true` profile is migrated to `false` on load. Opt in explicitly in
*Mapping options* only if you really want a theme font.

> **Nothing shows up?** The bottom of the card has a **Run status** JSON block. It reports
> the theme layer and the wallpaper layer under **separate keys** — `theme.active` /
> `theme.tokenCount` / `theme.suspended` for the colours, `wallpaper.*` for the background —
> so an enabled theme can no longer look disabled just because the wallpaper is off. It also
> reports the URL validation result, whether the DOM layer was created, and whether the
> browser supports `backdrop-filter`. Copy it into an issue.

---

## Compatibility

The parser is exercised against a matrix of real generator outputs, not just the happy path.

| Input | Example |
| --- | --- |
| tweakcn v4 `:root` / `.dark` | `--background: oklch(1 0 0);` |
| tweakcn v3 / legacy HSL triplets | `--primary: 221 83% 53%;` → wrapped as `hsl(...)` |
| `oklch()` / `hsl()` / `rgb()` / 3-, 4-, 6-, 8-digit hex | including negative hue and alpha |
| `:root`, `:host`, `html`, `body`, `[data-theme="dark"]`, `.dark`, `:is(.dark)`, grouped `:root, .dark` | plus `:not(.dark)` / `:root:not(.dark)` negation |
| `@theme inline` font stacks (v0 exports) | real font lists preserved |
| shadcn registry item JSON, registry index JSON, bare `{ light, dark }` / `cssVars` | fenced JSON, BOM, prose-wrapped JSON, top-level arrays |
| Markdown fences, surrounding prose, BOM, CRLF | stripped before parsing |
| Single-palette community exports | companion dark/light scheme derived from luminance |
| `dsct1:` share codes | decoded to CSS + mapping options, even inside a sentence |

`npm test` runs 204 tests plus six compatibility scripts.

```
ALL FORMATS PASS                 0 case(s) need attention
ALL 10 GENERATOR OUTPUTS PASS   PLACEHOLDER FORMAT PASSES
AUDIT FINDINGS PASS             ALL 42 PRESETS PASS
```

The method behind each claim — which shipped DSH bundles were read, which selectors are
stable, what the headless checks actually prove — is in [docs/evidence.md](docs/evidence.md).

### The readability audit

`contrastRatio()` is real WCAG 2.1 maths, not the `luminance()` proxy used elsewhere in the
mapping: colours are decoded to **linear-light sRGB** (de-gamma'd), including `oklch()` via
Ottosson's OKLab matrices, then scored `(L₁ + 0.05) / (L₂ + 0.05)`. The unit tests pin the
two anchors every implementation must reproduce — black on white is exactly **21:1**, a colour
on itself exactly **1:1** — plus the canonical `#767676`-on-white AA boundary, and check that
`oklch`, `hsl` and hex notations of the same grey agree.

Grading uses the **exact** ratio, never the rounded display value: 4.49 must not round up
into a pass. A pair the theme does not supply is `skipped`, so a missing token can never be
mistaken for a passing one.

### Sidebar glass and the wallpaper

The sidebar paints its own translucent plates from `--dsw-specific-sidebar-glass-*` and
`--dsw-specific-sidebar-wash-*`, which ship as fixed white/black alpha literals
(`#ffffff26`-style). Leaving them stock made the sidebar read as an unrelated grey slab once a
wallpaper was behind it. They are now derived from the theme's raised surface and ring, with
the **shipped alpha preserved** and the theme contributing only the hue — via `alphaOver()`,
which passes an already-translucent colour through untouched rather than diluting it twice.

---

## How it works

### One override layer

`ctx.theme.overrideTokens('dsh-custom-theme', tokens)` is called with a **fixed source id**,
so re-applying replaces the layer instead of stacking. `ThemePresenter` writes each token
with `body.style.setProperty(name, value)`. The plugin therefore never emits a token whose
value is `var(<same name>)` — that would be a self-referencing invalid value.

### Wallpaper isolation

Only two **shell** tokens may become translucent: `--dsw-alias-bg-base` and
`--dsw-specific-sidebar-fill`. `--dsw-alias-bg-layer-1` / `-2`, `--dsw-alias-bg-overlay`
and `--dsw-specific-input-major` are used by code blocks, trajectory tables, message cards
and popovers (`ui-trajectory` alone references layer-1 28 times); they are never touched.
When no custom theme is applied, **no shell token is overridden at all** — hardcoded
fallbacks would otherwise clobber DSH's currently active built-in theme.

### Glass without breaking the composer

The `[data-composer-card]` keeps its geometry and native focus styling. A stationary
pseudo-element paints the frosted backing and rim. A separate inset pseudo-element paints
the moving highlight and expands a press ripple from the pointer. The workspace picker
keeps its native dashed outline. The two decorative layers ignore pointer events.

Pointer tracking is deliberately quiet: a resident low-frequency `pointerover` /
`pointerout` pair, with `pointermove` attached only while the pointer is over the card;
one `requestAnimationFrame` with latest-wins coalescing; values are compared before being
written; all listeners are `passive`; nothing calls `preventDefault` / `stopPropagation`.
Mouse and pen events drive hover lighting. A primary press adds the brief ripple, including
on touch screens. The system reduced-motion preference disables both effects.

Interaction references are [Apple's Liquid Glass documentation](https://developer.apple.com/documentation/SwiftUI/Applying-Liquid-Glass-to-custom-views),
[SmoothUI Glass Card](https://smoothui.dev/docs/components/glass-card), and
[simple-liquid-glass](https://github.com/lucaperullo/simple-liquid-glass).

### Degradation

`@supports not (backdrop-filter)` → solid colour; `prefers-reduced-transparency` → fully
opaque; `prefers-reduced-motion` → static highlight and paused video (also paused when the
page is hidden); `forced-colors` → system colours; performance mode caps blur at 8 px.
Video is always `autoplay muted loop playsinline`.

### Windows caption strip stays draggable

On Windows DSH uses `titleBarStyle: "hidden"` and paints its draggable caption strip as
`[data-windows-titlebar] .frame:before` — a 40 px element with
`-webkit-app-region: drag` whose background is `var(--dsw-specific-sidebar-fill)`. That
strip is what makes the top bar draggable and gives double-click maximize/restore.

Enabling a wallpaper makes that token translucent so the image shows through, which also
makes the caption strip transparent. On an acrylic / transparent Electron window the hit
test then stops treating the strip as part of the window: **dragging the top bar and
double-clicking to maximize both stop working** (observed on Windows, DSH 0.2.2-rc.5).

The fix repaints **only** that pseudo-element with the theme's original opaque colour
(`html[data-windows-titlebar] [class*="frame"]:before`), using a stable attribute + class
substring so a hashed-class rename does not break it. Every other surface keeps its
translucent wallpaper look, and the rule is emitted only while a wallpaper is actually
enabled — so the zero-CSS-by-default guarantee is untouched. Regression test:
`tests/backdrop.test.mjs`.

### Explicit window regions (macOS)

DSH 0.2.2-rc.2 changed how macOS Desktop computes the window drag region (upgrade guide
`window-drag-regions`): it no longer grants a global `no-drag` exclusion to controls and
ARIA roles anywhere in the page. Only controls inside a `data-window-drag` row or a
`data-window-drag-controls` scope get one automatically, so **a custom overlay that covers a
header must now declare its own region**.

The wallpaper layer is exactly such an overlay: it is mounted `position: fixed; inset: 0`
across the whole window. The client half therefore sets `data-window-drag-exclude` on that
element and the stylesheet keeps its children out of any inherited drag region. The layer is
already `pointer-events: none`, so this affects only the region computation and never click
behaviour. scoped to `[data-platform="darwin"]`; Windows and plain Web are untouched.

---

## Architecture

```
src/core.js             Pure theme parsing / mapping / contrast maths. No DOM, no imports. Inlined.
src/backdrop.js         Pure wallpaper + glass CSS generation. Inlined.
src/client.template.js  Settings page, gallery, controller, pointer tracking. Inlined.
src/dictionaries.js     zh / en locale strings. Inlined.
src/presets.json        Forty-two built-in theme examples. Inlined.
scripts/build.mjs       Concatenates the above into client.js (no bundler, no deps).
scripts/build-presets.mjs  Regenerates presets.json from the frozen tweakcn fixture.
client.js               Generated browser half — committed, no build step at install time.
index.js                Registers the host route for chat and workspace management.
conversation-trash.js   Trash, restore and permanent deletion through the host services.
workspace-removal.js    Workspace previews, membership checks and project folder removal.
cordis.patch.yml        Inserts only this plugin's own entry.
tests/                  204 tests, including a VM end-to-end DOM injection check.
tests/fixtures/         Self-contained fact snapshots: 8 theme exports, the 42
                        tweakcn presets, the DSH token-name / declaration sheets.
scripts/                Compatibility / adversarial / generator-parity probes.
docs/                   AI install runbook and the evidence/method notes.
assets/                 Rendered controls and palette illustration.
```

Everything the test suite needs is committed: a plain `git clone` can run `npm test`
with no network access and no extra research checkout. The fixture snapshots are
**fact data** (raw CSS variable values and token names), not bundled upstream source
code — see `tests/fixtures/README.md`.

`client.js` is generated. Do not edit it by hand — `tests/core.test.mjs` re-builds it
**read-only, in memory** and compares byte-for-byte with the sources, so a hand edit fails
the suite without touching the working tree.

The browser half is a `window.__ModuleLoader__.load({ id, factory })` closure factory;
React is injected by the factory parameter, and the theme service comes from Cordis
dependency injection (`inject: ['slots', 'locale', 'theme']`).

The gallery, audit and share features add **no dependencies and no network calls**: the
base64url codec is ~40 lines of plain JavaScript (deliberately not `btoa`/`Buffer`, which are
each missing in one of the two runtimes this file has to work in), and the contrast maths is
the same code the tests import.

---

## Development

```bash
node scripts/build.mjs     # regenerate client.js
npm test                   # 204 tests + 6 compatibility scripts
npm run check              # build + node --check + full test
```

Adding a theme format? Add a case to `scripts/format-matrix.mjs` and a regression test in
`tests/core.test.mjs`. Adding a token? Update `buildOverrides()` in `src/core.js` and re-run
`scripts/dump-mapping.mjs` to inspect the generated light/dark values. Adding a preset? Edit
`CURATED` in `scripts/build-presets.mjs`, run it once, and commit the regenerated
`src/presets.json`.

---

## Known limitations

- Text **arrival rate** is owned by the model response and DSH's renderer; the plugin
  cannot smooth it (see *A deliberate non-feature* above).
- The wallpaper uses two translucent shell tokens. A few DSH components paint directly
  from static colour ramps; those stay opaque by design to keep code and tables readable.
- With glass enabled and no `!important`, a future DSH release could introduce a
  higher-specificity composer background rule that wins over the frosted layer. If that
  happens, the fix is a more specific selector, not an `!important`.
- The bundled `client.js` is verified by headless-Chrome CSS-rule checks and a VM DOM
  harness, not by a full visual pass over the live GUI.
- Success and warning states keep DSH's own colours unless *Tint success and warning states*
  is on, and even then a hue gate refuses a "success" candidate that is not actually green
  (Claude's `chart-3` is beige). The audit will therefore show `state-*` pairs as untouched
  rather than recoloured — that is the intended trade, not a gap.
- The readability audit measures the **token values**, not the composited page. A surface
  that ends up over a wallpaper photo has its contrast changed by the photo; the numbers
  describe the theme as built, which is why they are labelled with the scheme only.
- The share code carries CSS plus mapping options, **not** the wallpaper (a local image can
  be megabytes, and a URL would leak to whoever receives the code). Wallpaper stays local.

---

## License

[MIT](LICENSE). The bundled presets come from tweakcn (Apache-2.0); raw CSS variable
values are not a creative work and are included as format examples only.
