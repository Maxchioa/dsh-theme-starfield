# Handoff — read this first

Everything a fresh session needs to continue this project without re-deriving it.

**Status: packaged, built, offline-verified and installed into the desktop
profile — awaiting an app restart.** The theme exists as a real DSH profile
bundle in [`package/`](../package) (generated from [`src/`](../src)), passes its
tests, and has been copied to
`$DSH_HOME/profiles/desktop/node_modules/dsh-theme-starfield` with
`dsh.profile.bundles` set to `dsh-base, dsh-web-app, dsh-theme-starfield` (the
Marathon entry was dropped; its folder and its `app.asar` shell patch are
untouched, and the original manifest is at
`profiles/desktop/package.json.starfield.bak`).

What has *not* happened is the in-situ step: the app has not been restarted, so
the theme has never rendered inside DSH itself. That is the next task (§8).

Screenshots of the *packaged* theme on a DSH-shaped DOM are in `preview/`:
[`app-dark.png`](../preview/app-dark.png) (star map),
[`app-light.png`](../preview/app-light.png) (dataslate),
[`boot-sweep-400.png`](../preview/boot-sweep-400.png),
[`boot-sweep-900.png`](../preview/boot-sweep-900.png).

---

## 1. What this is

A theme for **DSH** (DeepSeek Harness) built on **Bethesda's Starfield** system
UI — not a literal star field, and no longer the Constellation *faction*.

Two surfaces, mapped onto DSH's own light/dark slots:

| DSH slot | Surface | Reference | Character |
| --- | --- | --- | --- |
| **dark** | the star map | the system/star map | near-black deep blue, crisp dots, cyan routes, plus-mark grid, light stencil plates |
| **light** | the dataslate | the in-game note | matte gray-lavender paper, slate ink, mid-gray plates, dark primary block |

The theme follows the app's Appearance setting; it never forces a scheme.

## 2. Locked decisions — do not relitigate without a reason

- **Two surfaces = DSH's two slots.** Light is *not* "dark minus colour".
- **Brand art is the real thing**: 17 per-glyph SVG paths + the fish path from the
  shipped bundle. The whale keeps DeepSeek blue `#4D6BFE`; the wordmark stays
  monochrome. See [`preview/wordmark-study.png`](../preview/wordmark-study.png).
- **Livery stripe** (`#D4AC63 #CD2435 #E56335 #2B4D7D #F4F5F7`) is *identity, not
  state*; it appears once, as a four-bar flag on the brand plate's leading edge.
  Boot uses all five (it has a dark ground); the plate uses four.
- **Boot is a 1.7s livery sweep**, CSS-only, widths allocated per load with bounds
  `[0.12, 0.31]`. The band passes **in front of** the whale.
- **The chart never crosses the reading column** — a real segment/rect
  intersection, covered by tests.
- **Typography**: Bahnschrift at `font-stretch: 88%` for chrome and labels, the
  system UI face for prose, Cascadia Mono for data.

## 3. File map

| Path | Purpose |
| --- | --- |
| [`src/palette.js`](../src/palette.js) | **Palette + token map source of truth**: `--sf-*` for both slots, all 107 `--dsw-alias-*` + surface tokens |
| [`src/components.css`](../src/components.css) | The four things a token cannot express: transparent frame + field layer, typography, brand plate, texture |
| [`src/field.js`](../src/field.js) | Field engine: sky, dots, plus-grid, waypoint rings, cyan routes, DOM-driven `avoid` |
| [`src/client.js`](../src/client.js) | Client half: token layer, stylesheet, canvas mount, refusal to cut the boot early |
| [`src/host.js`](../src/host.js) | Host half: index-injection row — pre-plugin canvas, curtain, livery sweep with per-load geometry |
| [`tools/build-package.js`](../tools/build-package.js) | Builds `package/` from `src/` (+ the whale data URI); `--check` proves it is current |
| [`tools/install-theme.ps1`](../tools/install-theme.ps1) | Copies the bundle into the profile, edits `dsh.profile.bundles`; dry-run by default |
| [`tools/preview-shots.ps1`](../tools/preview-shots.ps1) | Regenerates the harness screenshots with headless Edge |
| [`_tools/harness.html`](../_tools/harness.html) | **The visual harness**: a mock of DSH's client that mounts the *built* bundle |
| [`_tools/theme.test.js`](../_tools/theme.test.js) | Alias coverage, palette parity with `preview/tokens.css`, CSS balance |
| [`_tools/field.test.js`](../_tools/field.test.js) | The preview engine's invariant (kept, still passes) |
| [`_tools/field-app.test.js`](../_tools/field-app.test.js) | The shipped engine: sky painted, no stroke over prose or composer |
| [`_tools/boot.test.js`](../_tools/boot.test.js) | Allocation bounds, band geometry, readiness cut, regression guards |
| [`_tools/client.test.js`](../_tools/client.test.js) | Loads `package/client.js`, asserts install/teardown/idempotency |
| [`_tools/asar-*.js`](../_tools) | Read DSH's packed `app.asar`: list paths, pull one file, count token usage |
| [`tools/extract-token-values.js`](../tools/extract-token-values.js) | Rebuilds `_reference/token-values.json` (every shipped token, both slots) |
| [`preview/`](../preview) | The design-stage preview shell (still the palette study source) |
| [`_reference/`](../_reference) | Extracted DSH packages, token inventory, token values (research) |
| [`docs/DESIGN.md`](DESIGN.md) | Palette tables, components, livery, boot, field rules **+ implementation notes (§11)** |

## 4. DSH internals this depends on

**A theme is a profile bundle package**, not a stylesheet. Two halves:

- **Host** (`index.js`, CJS) — hooks `webserver/index-inject`, which fires on
  *every* index response. That is how the pre-plugin boot screen gets styled, and
  the seam used for per-load randomisation (literal values, no client JS).
- **Client** (`client.js`) — registers through
  `window.__ModuleLoader__.load({ id, factory })`; `apply(ctx)` overrides tokens
  via `ctx.get('theme').overrideTokens(id, { '--dsw-alias-…': { light, dark } })`
  and injects CSS.

Wiring: `package.json` → `dsh.bundle.patch` + `dsh.client.inject`/`platform`, the
package goes in `$DSH_HOME/profiles/desktop/node_modules/`, and its name is added
to `dsh.profile.bundles` in the profile `package.json`. **A new bundle only loads
after the desktop app restarts.**

Facts established while packaging (all verified in the shipped code):

1. **`overrideTokens` accepts any CSS custom-property name**, not just aliases —
   `validateOverrides` only checks the `{ light, dark }` string-pair shape. That
   is why the `--dsw-specific-*` surfaces (sidebar, bubble, menu) could be claimed
   too; leaving them stock is what leaves a white column under a theme.
2. **The presenter writes the active scheme's values as inline custom properties
   on `body`** and sets `body[data-ds-dark-theme]`. So token values may be
   symbolic (`var(--sf-hull)`) and the palette CSS is what makes them per-slot.
3. **Both schemes compose through the same layer** — our `--sf-*` palette is
   declared on `:root` (light) and `body[data-ds-dark-theme]` (dark), so DSH's
   Appearance switch changes everything with no JS of ours in the path.
4. **A `var()` that resolves to nothing kills the whole declaration.** The boot
   band first shipped as `linear-gradient(… var(--sf-livery-1) …)`; `html::before`
   is not a descendant of `body`, where those variables are declared, so the
   background was invalid and the band never appeared. The Host now bakes literal
   colours (§11 of DESIGN.md).
5. **There are 107 `--dsw-alias-*` tokens, 403 `--dsw-*` in total.** Static
   (`--dsw-static-*`) tokens are rarely referenced *directly* by a component, but
   they are the source that **139 component-local variables** are bound to
   (`--changes-fill: var(--dsw-static-neutral-50)` and friends), and those paint
   surfaces the alias layer never reaches. The theme therefore claims the two
   neutral ladders too, with per-slot anchors (`STATIC_LADDER` in
   `src/palette.js`) — a component picks a different step of the same ladder per
   scheme, so retuning the ladder per slot reaches every tool card without the
   theme knowing the component exists. Only *shipped* steps are claimed; see
   DESIGN.md "The alias layer is not the whole surface".
6. **The code font family is `--ds-font-family-code`** (no `w`), which is why the
   map carries one `--ds-*` entry.
7. **Brand is slot-based**: `sidebar.brand.mark` / `sidebar.brand.name`, and the
   official occupant renders `<FishLogo>` with `fill: currentColor`. The whale is
   therefore recoloured with plain CSS (`[class*='brandMark'] svg`), no slot
   registration needed.
8. **Currently installed and active: `dsh-theme-mls-desktop`.** It owns the token
   layer today, and its shell patch modified `app.asar` (transparent window,
   hidden captions, opens maximised). Pristine backup:
   `<install>/resources/app.asar.dsh-theme-marathon.bak`. Those shell changes
   survive this theme's install and are a separate decision.
9. **Star positions belong to the camera, not to a rebuild.** The field is a
   projected volume — each star is a direction `(u, v)` and a depth `z` — and the
   dark surface is navigated by a wandering camera (two incommensurate sines per
   axis plus a few degrees of yaw; the light surface pins it). `refresh()` (scroll,
   transcript growth, Appearance change) re-derives only the exclusion-dependent
   strokes; `buildStars()` runs on first paint and when the population changes,
   and never re-seeds existing stars. Rebuilding on every scroll was the "stars
   jump on scroll" bug — the regression test watches a build counter, not
   coordinates, so it holds without animation frames.
10. **Motion has to be measured, not eyeballed.** `_tools/navigation-motion.js`
    drives the shipped engine and reports per-star displacement; the first camera
    tuning moved the median star 6px in ten seconds, i.e. nothing. The working
    numbers are ~4px in 1s, ~16px in 5s, near stars ~3× that. Tune the amplitudes
    and frequencies at the top of `cameraAt()` and re-run the tool.
11. **The light slot is a NASA-punk console panel, rebuilt from the reference.**
    [flowersauce/NASA-Punk_Observatory](https://github.com/flowersauce/NASA-Punk_Observatory)
    supplies its token sheet: orange #e06236, brass #d7ab61, red #c82337, navy
    #2f4c79, dim #6d7d8c on a #0e141f ground, with Jura and Roboto Mono. The four
    accents are kept exactly; only the ground (cream #E8E3D6) and the ink (#1F2732)
    are inverted, because the reference has no light slot of its own. The panel is
    one flat fill + a whisper-light engraved grid (32px minor, 128px major, 0.035 /
    0.10 - at 0.10/0.24 it competed with 14px text, which is the one thing a
    background may never do), PHASED FROM THE ORRERY CENTRE so a major rule runs
    through the star on both axes and those two rules are drawn as the origin axes at
    0.17 (laid out from the canvas corner it read as wallpaper) + orange reticle corners + an ORRERY: five dashed
    orbit rings, a 26-slice acquisition sweep with a hairline leading edge rotating
    once per 14s, and the system IS ALPHA CENTAURI: Bondar (moons Curbeam, Grissom),
    Gagarin, Jemison (Kurtz) and Olivas - the ringed gas giant, moons Zamka, Voss,
    Hawley, Chawla, Lovell. Four planets, eight moons, from the in-game system map;
    BODIES in field.js is the data and field.bodies() exposes it. BODIES carries type, gravity, thermal class and per-moon type/tone from
    INARA (inara.cz/starfield/starsystem/8); docs/ALPHA-CENTAURI.md holds the full
    table. The game system is a single G2 star (Gl 559A), not a triple system. Moon periods are
    6-15s (not Kepler - at ~19px of orbit the honest ratio is invisible); the planets
    follow Kepler (T proportional
    to r^1.5, so linear speed falls as 1/sqrt(r): 26/47/72/100/131s, 32 to 19 px/s).
    The literal period list this replaced was nearly proportional to the radii, which
    made every planet crawl at the same pixel speed. **The orrery is centred
    on the chat pane, not the window:** the canvas spans the window, so
    canvas-centre put it ~150px left of the reading column. The client measures the
    transcript (frameOf: union of the merged prose bands) and calls
    field.setFrame(); the engine centres on that box's midline and sizes to
    0.56*width (capped at 0.40*height), falling back to the canvas centre when there
    is no transcript yet. **The box is the composer's, not the transcript's:** the
    first version unioned the *merged* prose bands, and those carry the left/width
    of the first block in each group - so the union followed whichever blocks were
    on screen and the orrery drifted right on every scroll, maximise or drag. The
    composer never scrolls, so it is scroll-invariant by construction; with no
    composer the fallback unions the RAW prose rects, never the merged bands.
    **The pane is measured from the layout centre column** (`[class*="centerCol"]` from
    @deepseek-ai/dsh-client-ui-layout; the hash is build-specific, so match the suffix).
    It exists on every tab, so plugins and automation measure the same pane as chat - the
    earlier chain started with the composer and the prose, which are chat-only, so a
    resize on those tabs fell back to the window centre. Fallback order: centre column,
    sidebar right edge, composer, prose, keep the last box.
    **A view with nothing to measure keeps the last pane:** the plugins and settings
    views have no composer and no prose, so a resize there measured nothing - and
    clearing the frame fell back to the WINDOW centre, ~150px left, behind the
    sidebar (a reported bug). Both ends now treat "no measurement" as "keep what
    you have".
    **The frame is re-measured, not cached:** the client passes a frame *provider*,
    which the engine re-reads inside its own resize path, and the client also
    refreshes on window resize and on a ResizeObserver over #root + body (collapsing
    the sidebar moves the pane with no resize event at all). Reticles frame the PLATE, not the window: the frame carries the visible box (below the
    tab header, above the composer) and all four are cut 16px inside it. On the window
    corners three were covered - sidebar, header, composer - and only the bottom-right
    ever showed.
    Rings are dashed at a fixed 5px pitch (5px dash, 5px gap, whatever the radius -
    counting dashes from the radius keeps the angles even and coarsens the outer rings);
    planets run 2.6-6.0px,
    one carrying a concentric ring. **There is a star at the centre** (14-26px radius, ~3.5x the largest planet, brass disc, hot core,
    and a body in the livery orange --sf-livery-3 (#E56335, the brand plate`s orange), --sun-glow), and its position
    sits on a FIXED centre: the pane midline horizontally, mid-height vertically. An
    "open band" placement (between the last prose block and the composer) was tried
    and reverted on two reports - it sits near the composer in a long conversation,
    so the instrument read as off-centre (star at y=957 in a 1228px window), and the
    band moves with the transcript, so every scroll re-placed the centre and the
    background flickered. Prose is transparent, so a fixed centre still shows the sun
    through the text; only a card on the exact midline occludes it. Do not make this
    placement content-dependent again: it cannot be both stable and always-visible.
    **Two flicker bugs, both fixed and both tested:** the panel used to skip dashes
    and planets inside prose rects, which toggled dozens of them on every scroll -
    it now ignores the rects entirely and stays continuous at alphas below the text
    weight; and refresh() repainted at t=0, rewinding the sweep on every scroll - it
    now repaints at nowSeconds(). Plates are navy and the action block is orange.
    The livery flag's fourth bar is the only livery token that changes per slot
    (chalk on navy, navy on the star map light plate). The panel runs on
    **requestAnimationFrame** - it ran on a 33ms timer, which capped it at 30fps and
    stepped visibly (the planets move ~1px a frame at that rate); a 16ms timer would
    have juddered instead, since timers are not aligned to the display. What made 60fps
    affordable was not a cache but the dash: the orbits are five `setLineDash([5, 5])`
    arcs rather than ~800 per-dash strokes (a cached static layer was tried and
    dropped - the grid was never the cost). The panel is stateless:
    grid/orbits/sweep are functions of the canvas and the clock. Tests: the plate is a
    single flat fill, grid + reticles drawn, five dashed arcs at a 5/5 pattern, a frame
    is requested, and a hidden-then-shown window re-arms the frame.
12. **The reference is a screen, and a screen is defined by what moves on it.**
    Measured against the in-game note: grain matched at 0.7-0.9% (invisible in use),
    a lamp with a 31.8-level falloff (a mood, not an object). What survives is the
    note bright tone (~#A6A9B1) and the grammar. Two traps worth keeping: a raw
    sigma over a tall crop reports the reference shading, not its texture - use
    high-pass residuals per scale; and the reference *crops* are magnified and
    re-encoded, so they look far grainier than the screen is (matching them produced
    plaster). 	ools/grain-compare.py stacks 1:1 patches if the question returns.
12. **Grain is matched by *scale profile*, not by one sigma.** Three octaves of
    value noise (256/64/20) at 12% overlay give 0.7–0.9% of luminance at 1.5–24px,
    which is what the reference screen measures; white noise at the same strength
    gave 4.4% at 1px and read as static. Two traps: the reference *crops* are
    magnified and re-encoded, so they look far grainier than the screen actually is
    (matching them produced plaster), and a raw σ over a tall crop reports the
    shading rather than the texture — use high-pass residuals per scale.
    `tools/grain-compare.py` stacks 1:1 patches; the harness takes `?grain=0..1`.
10. **A client-only change does not need an app restart.** The module URL carries
    `?rev=<mtimeMs>/<size>`, so a page reload picks up a rewritten `client.js` —
    the roster's rev is what the browser caches against. Host-half changes are
    read per index response too, but anything in the *profile* (bundles list,
    installed package name) is resolved at startup only.

## 5. Environment traps (this cost the most time)

1. **The workspace root must grant `WRITE_OWNER`.** DSH's sandbox stamps a Low
   integrity label via `LABEL_SECURITY_INFORMATION`. Repair:
   `icacls <folder> /grant '<user>:(OI)(CI)F'`.
2. **Elevated writes are undeletable from the sandbox** (Medium integrity). Clean
   them up with an escalated command too.
3. **Headless Chrome fails under the sandbox** (crashpad `OpenProcess: Access is
   denied`). Edge works, and needs `danger-full-access`:
   `msedge --headless=new --disable-gpu --disable-crashpad --disable-breakpad
   --allow-file-access-from-files --user-data-dir=<tmp> --virtual-time-budget=4000
   --window-size=1600,1000 --screenshot=<png> "file:///…"`.
4. **Virtual-time screenshots do not advance CSS animations.** A 220ms fade can
   be captured at 30% and look like a permanent veil. Freeze motion with
   `animation-delay` + `animation-play-state: paused` (the harness `?t=`), never by
   computing a transform in script.
5. **There is no `pwsh` here** — only Windows PowerShell 5.1 (`powershell.exe`).
   Scripts must be ASCII-only and must not assign `$args`.
6. **PS 5.1 `Get-Content -Raw` reads UTF-8 without a BOM as ANSI.** Editing a
   UTF-8 script with `Get-Content`/`Set-Content` mangles every em dash. Use the
   editing tool, and write JSON with `[IO.File]::WriteAllText(path, json,
   UTF8Encoding($false))` so no BOM appears.
7. **A native command that writes to stderr aborts a `-File` script** when
   `$ErrorActionPreference = 'Stop'`. Edge does this on every run; scope the
   preference around the call (see `tools/preview-shots.ps1`).
8. **`app.asar` extraction**: the header is a padded pickle — payload starts at
   `8 + uint32@4`, JSON length is `uint32@12`. Naive header walkers silently
   return 0 bytes; use [`_tools/asar-one.js`](../_tools/asar-one.js).
9. **`localhost:19387` returns 401 to a plain fetch** (loopback token). The theme
   cannot be screenshot through the served page from outside the app.
10. **`--skew` / `--from` style variables must hold values, not functions** (from
    the preview build): CSS already wraps them, so `skewX(skewX(…))` is invalid and
    silently drops to `transform: none`.

## 6. Verification recipes

```powershell
# everything that can be proven offline
npm test                # or: node _tools/theme.test.js && … (see package.json)

# the package is current with src/
node tools/build-package.js --check

# rebuild after editing src/
node tools/build-package.js

# review screenshots (needs danger-full-access for the browser)
powershell -NoProfile -File tools/preview-shots.ps1

# what the installer would do (writes nothing)
powershell -NoProfile -File tools/install-theme.ps1

# install + register (then restart the app)
powershell -NoProfile -File tools/install-theme.ps1 -Apply
```

## 7. Repo hygiene / open questions

- **`_reference/` is tracked** (extracted DSH packages, DeepSeek's LICENSE and
  brand artwork). Fine for a private repo; untrack before publishing:
  `git rm -r --cached _reference`.
- **The whale path is DeepSeek artwork.** It now ships inside `package/` as a data
  URI in the Host half and as CSS in the brand plate. Shipping it in a published
  theme is a redistribution question.
- `package/` and `_tools/boot-sample.css` are build outputs and gitignored.
- The name may become `starfield` rather than `dsh-theme-starfield`.
- **Uppercase + tracking is applied by heuristic** (`button`, `[class*='label']`,
  `[class*='caption']`, `kbd`, `th`, `[role=tab]`). If it proves shouty on a real
  surface, narrow the list in `src/components.css` — nothing else depends on it.

## 8. Next steps, in order

1. **Done — installed.** `tools/install-theme.ps1 -Apply` copied the bundle and
   rewrote `dsh.profile.bundles`
   (`…/profiles/desktop/package.json.starfield.bak` is the original). Re-running
   it is idempotent; `-Revert -Apply` puts the manifest back and deletes the
   folder.
2. **Restart the desktop app**, then look at both Appearance settings. The known
   unknowns:
   - whether any DSH surface still paints an opaque background over the field
     (the theme makes `bg-base` transparent and assumes cards/menus keep layers);
   - whether the transcript column is the only wide transparent region;
   - whether the boot sweep reads against DSH's real first paint, and whether the
     readiness cut lands at the right moment on this machine.
3. **Capture proof** — screenshot the running app on both slots; put them in
   `preview/` next to the harness shots and note in this file that they are real.
4. **Tune what only the app can show**: composer contrast over the field, sidebar
   rail tone, whether the brand plate's plate-and-flag survives DSH's own sidebar
   padding, and whether uppercase-on-buttons is too loud.
5. **Decide the shell patch question** — the window is currently MLS's patch
   (transparent, no captions, maximised). Either revert to the pristine
   `app.asar.dsh-theme-marathon.bak` or adopt it as part of this theme.
6. **Only then** consider the packaging polish: a publishable README/LICENSE for
   the bundle, a versioned build, and the artwork question in §7.
