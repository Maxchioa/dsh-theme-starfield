# Starfield — design record

Theme for DSH, built on **Bethesda's Starfield**. Two references carry the whole
language, both captured in `_reference/`-style screenshots during design:

| Reference | What it is | What we take |
| --- | --- | --- |
| the **star map** | near-black deep blue, crisp dots, cyan route lines, plus-mark grid | the dark surface and the field engine |
| the **dataslate** note | matte gray-lavender paper, slate ink, mid-gray tab bars, dark bezel | the light surface |

This started as "Constellation" (the in-game faction). The result is closer to
the game's **system UI** than to faction branding, so the name may become plain
`starfield` — the palette and components do not depend on it.

## Palette

Defined once in [`preview/tokens.css`](../preview/tokens.css) as `:root` (dark)
and `[data-sf-mode="light"]`. `tools/mockup.py` parses that file, so the rendered
studies cannot drift from the live preview.

### Dark — the star map

| Token | Value | Role |
| --- | --- | --- |
| `--sf-paper-1/2` | `#0A0E15` / `#070A10` | Sky gradient, deep blue-black |
| `--sf-hull` | `#10151E` | Rail, panels |
| `--sf-hull-sunken` | `#0B0F16` | Composer, code wells |
| `--sf-hull-raised` | `#161C26` | User bubble, hover plates |
| `--sf-bar` | `#C7CBD1` | **Stencil plate**: light bar with dark ink |
| `--sf-ink` | `#E9EDF2` | Body ink |
| `--sf-ink-2` | `#A8B0BA` | Labels, secondary |
| `--sf-ink-3` | `#6B747F` | Micro-labels, counts |
| `--sf-route` | `#3FC9DE` | Cyan: routes, selection, focus |
| `--sf-accent` | `#EE9A2C` | Orange: metrics, progress, waypoint dots |
| `--sf-ok` | `#67D14A` | Level / online |
| `--sf-action` | `#E4E8EC` | Primary block with dark ink, like JUMP |

### Light — the dataslate

| Token | Value | Role |
| --- | --- | --- |
| `--sf-paper-1/2` | `#C7C8D3` / `#B1B3C1` | Paper, gray-lavender |
| `--sf-hull-sunken` | `#BCBCC8` | Inset wells |
| `--sf-bar` | `#747879` | Plates, white ink on neutral gray |
| `--sf-ink` | `#363B43` | Slate ink, never black |
| `--sf-action` | `#363B43` | Primary block inverts to dark |
| `--sf-route` | `#267F91` | Teal, darkened for paper contrast |

**Not white.** The dataslate is matte gray-lavender; a pure-white inversion would
read as a website's light mode rather than a piece of hardware.

## Component vocabulary

These are the pieces the game's UI is actually made of, and the theme reuses all
five ([`preview/preview.css`](../preview/preview.css)):

| Class | Reference element | Used here as |
| --- | --- | --- |
| `.sf-plate` | `SYSTEM`, `TRAVEL DATA`, `TEXT LOG` header bars | rail groups, telemetry panel, brand plate |
| `.sf-rows` | `JUMPS 1` / `TYPE ROCK` label-value tables | tool-call details, session telemetry |
| `.sf-key` | boxed `L`, `V`, `TAB`, `X` keycaps | composer hints |
| `.sf-engage` | the big light `JUMP` block | send button |
| `.sf-meter` | `FUEL CONSUMPTION 25.48` bar | context-window usage |

Keycap labels are ASCII (`ENTER`, `SHIFT ENTER`, `CTRL K`): `⌘` and `↵` are
missing from Consolas, so they render as tofu.

## The livery stripe

The game's five-colour stripe — brass `#D4AC63`, red `#CD2435`, orange `#E56335`,
navy `#2B4D7D`, chalk `#F4F5F7` — is in the palette as `--sf-livery-1..5`, and it
appears **once**: as a flag on the brand plate's leading edge.

Four placements were rendered and compared ([`preview/livery.png`](../preview/livery.png),
from [`tools/livery.py`](../tools/livery.py)):

| Variant | Verdict |
| --- | --- |
| **A — flag on the plate edge** | **Chosen.** Contained, structural, survives both surfaces |
| B — ticks painted under the plate | Reads as stray decoration; nothing anchors it |
| C — full-width band across the top | Loud, and the chalk segment vanishes into the light surface |
| D — the four hues on the context meter | Dilutes meaning: orange and red already mean *metric* and *alert* |

Three decisions are encoded in that choice:

1. **A flag, not a bar under the wordmark.** A horizontal multicolour bar in a logo
   lockup is the Google/Slack trope. A vertical stack, flush to a plate's edge, reads
   as a colour code painted on equipment — same colours, different grammar.
2. **Four, not five.** In dark mode the plate is itself light, so a chalk segment has
   nothing to contrast against. Dropping it also keeps the flag identical on both
   surfaces.
3. **Outside the semantic layer.** Route cyan, metric orange and alert red carry
   meaning. The livery is identity only, and lives on one plate so it never competes
   with a state colour.

Known weakness: on the dark surface the plate is light, so **brass** is the quietest
of the four (`#D4AC63` against `#C7CBD1`). The flag is 20px wide partly to give it
mass; if it still reads too faint, the fix is to let the flag overrun the plate
vertically so every bar touches the dark page.

Plate tone was tuned against the dataslate reference: the first mid-gray
(`#9A9AA6`) carried a violet cast that read pink against the paper, so the light
plates are now neutral `#747879` with pure-white ink (~4.4:1) and a darker
`#5D6162` for secondary plates, keeping the inactive-tab hierarchy.

## Typography

- **Chrome and labels:** Bahnschrift at `font-stretch: 88%` — a DIN-flavoured
  variable face that ships with Windows and is the closest system match to the
  game's condensed instrument lettering. Uppercase with `0.17em` tracking.
- **Body prose:** the system UI face. Bahnschrift stays out of paragraphs:
  condensed type at 14px costs readability, and prose is the product.
- **Data:** Cascadia Mono / Consolas, right-aligned in value cells.

## The brand

The wordmark is the real thing: `FISH_LOGO_PATH` and the 17 glyph paths of
`BrandWordmark`, extracted from the shipped bundle by
[`tools/extract-brand-paths.js`](../tools/extract-brand-paths.js) into
[`preview/brand-paths.js`](../preview/brand-paths.js). Every glyph is an SVG path
filled with `currentColor`.

The artwork reads **`deepseek` + small-caps `HARNESS`**. That shape decides the
colour question ([study](../preview/wordmark-study.png)):

| Treatment | Verdict |
| --- | --- |
| **Whale in brand blue, wordmark in plate ink** | **Chosen.** The whale is an icon, so colour on it reads as a mark; letters stay quiet |
| Whale brass, `deep` red, `seek` orange, `harness` navy | Rejected: splits one word at a syllable, which reads as corruption, not design |
| Whale blue, `deep` brass, `seek` red, `harness` orange | Rejected: same split, and red mid-word reads as an error state |
| Everything monochrome | Safe but flat; the mark loses the one colour it owns |

Two structural reasons back the choice, beyond taste:

1. **The slots are already split.** `sidebar.brand.mark` and `sidebar.brand.name`
   are separate slots, so a theme can occupy the mark with the whale in brand blue
   and leave the wordmark to the shell. Per-word colouring has no such seam — it
   needs DOM surgery on paths that are not stored in reading order.
2. **`HARNESS` is small caps at low weight.** Colour on the lightest part of the
   lockup is the least legible place to put a saturated hue.

Brand blue is `#4D6BFE`, deliberately *not* one of the five livery colours: the
livery is equipment marking, the whale is the logo.

## Boot

[`preview/boot.html`](../preview/boot.html) — one sheared band of all five livery
colours crosses the screen once and the boot plate fades out behind it.

- **Timeline** — band 80 → 1780ms, mark 350 → 800ms, plate 1700 → 2120ms. ~2.1s
  total, and nothing is left on screen afterwards.
- **Animation duration is not perceived duration.** The band only reads while it
  is on screen, so the off-screen run-up is a cost paid on every play. The first
  cut ran 1400ms but spent ~40% of it approaching from off-frame, which looked
  like a 0.6s wipe; travel now starts at 60% of a band width plus 18vw of shear
  slack, and the duration is 1.7s.
- **Two bugs worth remembering.** (1) `--skew` held `skewX(…)` while the CSS
  wrapped it again, producing `skewX(skewX(…))` — an invalid transform that
  silently dropped to `none`, so the band sat still at `left: 0` and only faded.
  Variables must hold values, not functions the CSS already applies. (2) The
  `?still=` capture mode builds its own transform in script, so it cannot catch
  that class of bug: it replaces the code under test. `?freeze=<ms>` pauses the
  real keyframes by offsetting `animation-delay` instead, and is the mode to
  verify motion with.
- **Strip widths are allocated, not equal.** Each colour draws a weight from
  `[0.70, 1.40]`, the five are normalised to the band, then clamped to
  `[0.12, 0.31]` so no colour collapses or becomes a wall — an equal-fifths band
  reads as a logo template, uneven strips read as paint. Total band width and the
  shear angle (`-11°…-17°`) are drawn per load as well.
- **Randomisation belongs to the host, not the client.** `index-inject` fires on
  every index response, so the host half can emit the five width variables and
  the angle there — each page load gets a fresh layout while the boot path stays
  pure CSS with no JavaScript.
- **Geometry** — one flex row of five bars, `skewX(var(--skew))`, translated from
  `-band-26vw` to `+138vw` with 16vh overscan, so no band edge is ever visible.
- **Five colours here, four on the plate.** Chalk needs a dark ground; boot has
  one, the brand plate does not.
- **The band is in front of the whale.** The mark fades in behind it, so the wipe
  reveals the logo instead of painting colours over it.
- **`prefers-reduced-motion`** drops the band entirely and skips to the mark, so
  the wipe is never the only thing telling the user the app is starting.
- **The animation must not outlive its interval.** If plugins load faster than
  ~1.8s, a readiness marker on `<html>` should cut the overlay short rather than
  let a swipe play over an app that is already interactive.

The map layer is [`preview/starfield.js`](../preview/starfield.js).

1. **No stroke over prose.** Constituent edges and plus-marks that intersect the
   reading column are dropped, using a real segment/rect intersection. Endpoint
   plus midpoint sampling is *not* enough — a chord can clip a corner with all
   three sample points outside.
2. **Crisp, not glowing.** Dots are 0.4–2px with no bloom, except a small
   additive halo on the nine anchors. Bloom everywhere reads as a 2010s space
   wallpaper; the map has none.
3. **The grid is the texture.** A loose, jittered plus-mark grid (spacing ~⅓ of
   the short edge) does more for the identity than any gradient.
4. **Routes are cyan and rare.** Seven anchor stars on an off-centre ellipse plus
   a budget of ten short chains — never the "link every bright neighbour" web
   that drew ~140 edges and buried the text in the first attempt.
5. **Paper does not bloom.** In light mode the tinted waypoint dots and the halo
   are disabled, drift drops to 35%, and the dots read as printed specks.
6. **Reduced motion = one still frame.** Also pauses while the document is hidden,
   and the layer never takes input.

## Navigating the map

The dark surface used to be a conveyor belt: every star drifted left at its own
speed, forever. It now has a **volume and a camera**, which is what makes it read
as a chart being navigated rather than a texture being scrolled.

**The model.** A star is a direction `(u, v)` in `[-1, 1]` plus a depth `z` in
`[1, 34]`. The screen position is

```
x = w/2 + u·w/2 − camX/z      y = h/2 + v·h/2 − camY/z
```

so depth enters exactly once, as the `1/z` factor on the camera offset. That one
ratio is the parallax: a near star slides with the camera, a far one barely moves.
Depth also drives size (`size·√(1/z)`) and brightness (`0.45 + 0.55·√(1/z)`), so
the volume reads three ways at once.

**The camera is not a velocity.** It is two incommensurate sines per axis plus a
yaw of a few degrees — so the direction changes on its own schedule and never
returns to the same pose. The pointer adds a nudge on top, which is what makes it
feel hand-operated rather than autoplayed.

**The amplitude was tuned against a measurement, not a feeling.**
[`_tools/navigation-motion.js`](../_tools/navigation-motion.js) drives the shipped
engine and reports how far each star actually moves. The first tuning came in at
*6px in ten seconds* — a still image with a slow twinkle, however nice the maths
looked. The current model lands at ~4px in one second, ~16px in five, with near
stars around three times that; slow, but unmistakably under way.

**Rotation and translation are doing different jobs.** Translation moves only the
near stars, yaw moves everything (a rotation, physically). Keeping both means the
depth cue survives a still frame: near stars slide past, the far field turns as a
sheet.

**The dataslate pins the camera.** A printed note does not fly: light mode keeps
one pose and drifts the whole field as one sheet. `_tools/field-app.test.js`
asserts that two moments 37 seconds apart project identically in light mode.

**The exclusion is tested per frame, after projection.** Routes and rings are
tested against the live transcript rects *after* the camera has moved them, so the
invariant holds at every pose rather than at the pose the field was built in — and
rings are tested by their rim, since a moving camera can drag a rim across a
paragraph the centre never enters.

## Known gaps

- **No bundled font.** Bahnschrift is assumed present (Windows 10+). A licensed
  display face would sharpen the identity; so would a real game-style condensed
  grotesque.
- **The brand artwork is extracted, not licensed-in.** `brand-paths.js` is copied
  from the installed bundle for local prototyping. Shipping it inside a theme
  package is a redistribution question, and the honest alternative is to occupy
  the brand slots with artwork the deployment owns.
- **Light mode has no in-game UI reference** beyond the dataslate note, so its
  panel structure is extrapolated rather than observed.

---

# 11. Implementation notes

What the design above cost once it had to become a DSH profile bundle. The
palette and the components did not change; the *seams* did.

## The frame is transparent

DSH paints its frame and transcript column with `--dsw-alias-bg-base`. This theme
maps that token to `transparent`, mounts one fixed canvas behind the app, and
lets the field *be* the page. Everything that must stay readable — cards, menus,
the sidebar, the composer — keeps an opaque layer token, so the field shows
through exactly the surfaces the design wanted empty.

The alternative (field as a translucent overlay on top of the UI) was rejected:
it puts dots over glyphs and needs `mix-blend-mode` to look like light, which is
a different image from a map behind the interface.

## Cards sit on different sides of the two surfaces

The star map's ground is the sky, so a panel is a step *down* into it
(`bg-layer-1` = `--sf-hull`). The dataslate's ground is the paper, so a card is a
plate laid *on top* (`bg-layer-1` = `--sf-hull-raised`, lighter than the paper).
One ramp for both slots buries every card in the paper — which is what the first
light render did.

The rail gets its own variable (`--sf-rail`) for the same reason: in dark it is a
touch darker than the panels, in light a shade below the paper, so the column edge
reads as a stamped seam rather than a colour change.

## The stencil plate is the brand lockup

The game's panel header is a solid light bar with dark ink and a colour code
painted on its leading edge, so the brand sits on one: a `--sf-bar` plate with a
four-bar livery flag flush to its left edge, the whale in brand blue
(`fill: currentColor` on the shipped `<FishLogo>`, so `color` recolours it) and
the wordmark in plate ink.

Four bars, not five: on the dark surface the plate is itself light, so a chalk
segment has nothing to contrast against. The flag is 18px wide to give brass some
mass.

## Typography is applied by selector, not by token

`--dsw-font-family` feeds both chrome and prose, so pointing it at Bahnschrift
would condense paragraphs — which the design rejects at 14px. Instead the token
stays the system UI face, and the display face is applied to chrome by selector:
`button`, `[role=tab]`, `kbd`, `th`, `h1`–`h6`, and the semantic suffixes DSH's
hashed class names keep (`label`, `caption`, `badge`, `header`, `toolbar`,
`count`, `meta`, `brand`). Tracked capitals are narrower still — buttons,
keycaps, table heads and label/caption/badge classes.

The hashes change between builds; the suffixes do not, so no hash is ever written
down in the theme.

## The boot screen is the Host's, not the client's

DSH has already painted its own boot card by the time a plugin is fetched, so the
boot screen can only come from a stylesheet in the served index. The Host writes
one `<style>` row per index response containing:

- a dark pre-plugin canvas, and DSH's boot card silenced only while it still
  carries its spinner (a failed plugin load must still show its error);
- a fixed, opaque curtain in the map's ground colour, retracted when the client
  sets `html[data-sf-live]` (and by a 6s fallback if the client never arrives);
- the whale, faded in at 350ms;
- the sweep: five hard stops in a sheared band, in front of the whale.

**The allocation is baked, not computed in the browser.** Strip weights, band
width, both travel offsets and the shear angle are drawn on the Host and written
as literal values, which is what keeps the boot JavaScript-free. Two consequences
worth remembering:

1. **The stop colours must be literals.** The first version used
   `var(--sf-livery-1)`; `html::before` is not a descendant of `body`, where the
   palette lives, so the variable was empty, the `background` declaration was
   invalid, and the band simply never appeared. A `var()` that resolves to nothing
   takes the whole declaration with it.
2. **The sweep only reads while it is on screen.** With 173vw of travel in 1.7s
   the band crosses the visible frame in roughly half a second; the rest is the
   off-screen run-up and run-out the earlier tuning deliberately kept short.

**The readiness floor is 1.8s** — the point where the band has finished crossing.
Above it the app was slow enough that the sweep had already finished on its own;
below it the flag would cut the signature sweep in half. Either way, a coloured
band never crosses an app the user can see.

## The exclusion zones are the live DOM

The preview handed the engine one fixed reading column. The package derives the
rects from the transcript itself — paragraphs, list items, quotes, code blocks,
table cells, the composer seat and the user bubble — merges touching blocks into
bands, and re-derives them (throttled, and only when the merged signature
changes) as the transcript grows. Dots are allowed behind prose; nothing stroked
is.

## The alias layer is not the whole surface

Seen first in the running app, not in a harness render: **the tool-card headers came
out near-white** (`#F8F8F8`) on a `#C1C2CD` paper — a pasted white sheet, which is
the one thing the dataslate forbids.

The alias layer was complete, so the colour was coming from somewhere the theme
never reaches:

```css
.HOHHba_card { --changes-fill: var(--dsw-static-neutral-50); background: var(--dsw-alias-bg-layer-1) }
body[data-ds-dark-theme] .HOHHba_card { --changes-fill: var(--dsw-static-neutral-850) }
.HOHHba_header { background: var(--changes-fill) }
```

DSH's tool cards paint their *header strip* from a component-local variable bound
to a **static** step, and switch that variable per scheme in their own CSS. There
are **139 such bindings** across the client bundles
([`_tools/asar-static-bindings.js`](../_tools/asar-static-bindings.js)), and the
busiest families are the ones a theme would most want to own:
`neutral-bluish-00` (13), `neutral-bluish-800` (12), `750` (10), `50` (10),
`850` (9), `neutral-50/100` (the card headers), plus the accent statics.

So the earlier conclusion — "statics are referenced almost only by ui-theme's own
sheets, so overriding the alias + specific layers is enough" — was wrong in
effect: statics are rarely referenced *directly* by a component, but they are the
source every component-local fill is bound to. A theme that leaves them alone
leaves those surfaces at DSH's absolute whites.

The statics are also scheme-agnostic by design (a component adds its own
`body[data-ds-dark-theme]` rule and picks a *different step of the same ladder*),
which is what makes a per-slot retune possible without breaking the pattern:
map the ladder per slot, preserving each step's order, and every component's
light fill and dark fill land on the theme's own surfaces.

### The ladder

`STATIC_LADDER` in [`src/palette.js`](../src/palette.js) holds a handful of anchors
per family per slot; every published step is interpolated between them by its
numeric suffix, so a step's *role* (00 = lightest … 1000 = darkest) is preserved
and nothing has to be written 35 times twice. The anchors that matter:

| Step | Light | Dark | Role |
| --- | --- | --- | --- |
| `neutral-50` | `#E3E3EB` | `#E0E5EC` | the strip the tool cards paint their header with |
| `neutral-850` | `#737584` | `#161C26` | the same strip in dark — now this theme's layer-2 |
| `neutral-bluish-875` | `#6E7080` | `#10151E` | layer-1, so a component's dark surface lands on ours |
| `neutral-bluish-1000` | `#363B43` | `#080B10` | "black" — slate ink in light, the void in dark |

Two consequences worth stating plainly:

- **The light ladder never returns white.** Its lightest value is `#E9E9F0`, which
  is the dataslate's raise plate. That is asserted, because "no white in the light
  slot" is the one rule this surface exists for.
- **Only shipped steps are claimed.** A few components reference steps that are
  not defined (`neutral-bluish-310/55/90`, `neutral-875`); those declarations are
  already invalid upstream, and defining them here would change how those
  components paint as a side effect of a theme.

Dark card headers now measure `#161C26` on a `#10151E` body, exactly layers 2 and
1, instead of a stock `#2c2c2e` neutral grey.

### The light slot is a NASA-punk console panel

The light slot was rebuilt from scratch against
[flowersauce/NASA-Punk_Observatory](https://github.com/flowersauce/NASA-Punk_Observatory)
— a Three.js solar-system terminal built in Starfield's aerospace-industrial
language. Its own token sheet is four accents on a dark ground:

| reference token | value | ours (light slot) |
| --- | --- | --- |
| `--const-orange` | `#e06236` | working colour: action block, reticles, metrics |
| `--const-yellow` | `#d7ab61` | nominal readout (`ok`), scrollbars |
| `--const-red` | `#c82337` | faults, deletions |
| `--const-blue` | `#2f4c79` | plates, links, selection, the technical grid |
| `--text-dim` | `#6d7d8c` | tertiary ink |
| `--bg-navy` | `#0e141f` | inverted: the ground becomes cream `#E8E3D6` |

The four accents are kept **exactly**; only the ground and the ink are inverted,
because a light slot needs a light ground and the reference has none. Its type
pairing is kept in the stacks too: **Jura** for display, **Roboto Mono** for data.
Neither is bundled (the package ships no font assets), so both stacks fall back to
Bahnhof/Bahnschrift and Cascadia Mono — and sharpen the day the fonts are installed.

**The panel.** One flat cream fill, an engraved technical grid (a very light rule
every 32px, a slightly heavier one every four cells), reticle corners cut 16px in
from the edges in the working orange, and one *orrery* low and right of the
reading column: five dashed orbit rings, an acquisition sweep rotating once every
14 seconds, and a planet on each ring travelling it in 26–96s. A single hairline
edge closes it.

**The grid has an origin.** It is phased from the orrery's centre rather than laid
out from the canvas corner: a major rule runs through the star on both axes, and the
two rules that do are drawn as the origin axes at 0.17 instead of 0.10. Laid out from
the corner the rules read as wallpaper — the sun sat somewhere inside a cell and
nothing crossed it. Every other rule is a multiple of the 32px spacing away from that
origin, so the reading column and the instrument share one frame of reference.

**The grid is a whisper, deliberately.** At the first pass it ran at 0.10 / 0.24,
which read as strongly as the body text and made paragraphs harder to scan — the
one thing a background may never do. It is now 0.035 minor / 0.10 major with a
wider cell, and the text is unmistakably the figure while the grid is the ground.

**The panel is continuous, and that is a bug fix.** Orbit dashes were tested one at
a time and skipped where they crossed a paragraph, planets were skipped inside prose
rects, and the sweep dimmed under text. It looked principled and it *flickered*: the
rects move with the transcript, so every scroll toggled a few dozen dashes on and
off. A stable drawing cannot be made from rects that move, so the panel no longer
consults them at all — it is drawn everywhere, at alphas far below the text\'s
weight. Continuity is the thing that stops the flicker.

**A second flicker had nothing to do with the drawing.** 
efresh() — which the
client calls on scroll — repainted at 	 = 0, so every scroll rewound the sweep to
its start and snapped the planets back. It now repaints at 
owSeconds(). Both
causes are covered by tests that fail on the old code: a scroll refresh must draw
the same amount as before, at the same moment.

**The pane, not the window — and the composer, not the transcript.** The canvas
spans the whole window, but the sidebar is opaque: an instrument centred on the
window sits roughly 150px left of the pane the user reads, which reads as a mistake
because it is one.

The first version of this measured the pane from the *transcript* — the union of the
merged prose bands. It was centred at start-up and drifted right on every scroll,
maximise or drag, because `mergeBands` gives each merged band the left/width of the
*first* block in its group: the union depended on which blocks happened to be on
screen. A layout cannot be measured from scroll-dependent geometry and stay right.

The box now comes from the **composer**: it spans the reading column and never
scrolls away, so the same column yields the same box whatever the history is doing.
With no composer (a read-only surface, or the very first paint) the fallback unions
the *raw* prose rects, never the merged bands. The engine centres on that box's
midline and sizes to `0.56 × width`, capped at `0.40 × height`, falling back to the
canvas centre when nothing is measurable. The *reticles* frame the **plate**, not the window: the frame carries the visible box
— the pane's left and width, from below the tab row to the pane's bottom edge's top — and
the four corners are cut 16px inside it. They used to sit on the window's corners,
where three of them were covered (sidebar on the left, header on top, composer along
the bottom), so only the bottom-right one ever showed.

**Measured from the layout, not from the transcript.** The pane comes from the app
frame's own centre column — `@deepseek-ai/dsh-client-ui-layout` renders
`[class*="centerCol"]`, and the generated hash is build-specific so the suffix is what is
matched. That column exists on *every* tab, so plugins and automation measure the same
pane as the chat does, and the instrument no longer jumps when you switch tabs.

The fallback chain is now: centre column → sidebar's right edge → composer → prose →
keep the last box. The composer and the prose were the first two sources, and they are
chat-only: that is why a resize on the plugins tab used to fall back to the *window*
centre, ~150px left of the pane.

**A view with nothing to measure keeps the last pane.** The box comes from the
composer (or the prose). The plugins and settings views have neither, so a resize there
measured nothing — and clearing the frame made the engine fall back to the *window*
centre, roughly 150px left of the pane, behind the sidebar. A missing measurement now
means "keep what you have", at both ends: the client skips the update and the engine's
resize path only replaces a frame with a real one.

**The measurement is re-taken whenever the pane moves.** It was measured once and
kept, so after a window resize the engine knew the new canvas but still the old
midline — the orrery drifted off centre, which is the bug this paragraph exists
because of. Two things now keep it honest: the engine accepts a frame *provider* and
re-reads it inside its own resize path, and the client refreshes on 
esize plus a
ResizeObserver on the transcript (#root) and ody, because collapsing the
sidebar moves the pane without resizing the window at all.

**Finely dashed, at one pitch.** The orrery sits on the pane's midline at radius
0.38 of the short side, rings from 0.34 to 1.0 of that. Every ring is dashed at a
fixed **5px dash and 5px gap**, whatever its radius.

The first version counted dashes from the radius (`radius / 2.6`), which keeps the
*angles* even and therefore makes each dash longer the further out it is: the outer
rings visibly coarsened, and an 80-dash floor made the inner ones the odd ones out.
A pixel rhythm is what the reference reads as — the same dotted line at every radius.
All five rings share one weight (navy at 0.12): at 0.035 only the outer ring read at
all and the instrument looked like a single arc.

The star is the one constant mark on the panel, so it wears the **livery** — the five
colours of the brand plate — rather than a planet tone: an orange body with a chalk
hairline. A pale body was tried first and read as a light rather than as the system`s
centre; the livery orange is unmistakable at 14–26px and does not collide with any of
the four worlds.

**The centre is a star, on a fixed centre.** The rings and the sweep are drawn
around a solid disc in the livery orange (`--sf-livery-3`, #E56335) with a single
chalk hairline rim (`--sf-livery-5`, #F4F5F7) — 14–26px of radius, roughly 3.5× the largest planet (`--sf-glow`, the reference's
`--sun-glow`). Without it the rings read as a diagram of a system rather than as the
system itself.

The centre is the pane's midline horizontally and its mid-height vertically, and it
does not move. Two attempts to be cleverer than that failed:

1. The pane's centre is sometimes covered — the canvas sits behind the DOM, and a
   card is opaque. Measured into the "open band" above the composer, the instrument
   was *always* visible and *never* centred: the band's midpoint sits near the
   composer in a long conversation (the star measured y=957 in a 1228px window).
2. That band also moves with the transcript, so every scroll re-placed the centre:
   the background flickered while reading.

A fixed centre cannot do either. It does not need to dodge content, because prose is
transparent — only cards are opaque — so the sun shows through the text and is
occluded only when a card happens to sit exactly on the midline, which is what the
reference does with its own labels.

**The orrery plots Alpha Centauri.** Not five anonymous bodies: the system as
*Starfield* lays it out, from the in-game system map and its wiki diagram —

| planet | moons |
| --- | --- |
| Bondar | Curbeam, Grissom |
| Gagarin | — |
| Jemison | Kurtz |
| **Olivas** (ringed) | Zamka, Voss, Hawley, Chawla, Lovell |

Four orbits, eight moons.

The full table, and which of its facts drive the drawing, is in
[ALPHA-CENTAURI.md](ALPHA-CENTAURI.md): type, gravity, thermal class, atmosphere and
every settlement, from INARA. Note that the game’s Alpha Centauri is a single G2
star, not the real-life triple system. Olivas is the gas giant, so it is the largest body and the one
that carries the ring — the ring the orrery already drew for no reason now has one.
Sizes follow that reading (3.2 / 4.2 / 5.2 / 6.8px), and the tones come from the **NASA
Web Design System palette**, chosen by classification rather than by mood: Inferno takes
`$color-secondary-dark` (#C62D1F), Temperate-with-biological-water takes
`$color-green` (#2E8540), Temperate-with-safe-water takes `$color-primary` (#105BD8),
and the Frozen gas giant takes `$color-primary-alt-dark` (#00A6D2). They are palette
tokens of their own — `--sf-planet-hot`, `-moss`, `-ocean`, `-ice` — deliberately not the
UI accents, because a hot world and an orange link are different ideas. The moons are
1.3px dots, one ring each: 0.6× the planet’s size apart with a 3.4px floor, so a
planet’s moons never overlap whatever their angles, and their periods rise with the
ring so the outer ones move slower.

Moon periods are 6–15s, which is not Kepler — at ~19px of orbit the honest ratio would
be invisible. The planets keep Kepler, because there the spread of orbit radii is wide
enough for it to read.

**The planets obey Kepler.** Periods are not a list: `planetPeriod()` derives them
from `T ∝ r^1.5`, so linear speed falls as `1/√r`. With the innermost at 26s the five
run 26 / 47 / 72 / 100 / 131s, and their speeds 32 / 26 / 23 / 20 / 19 px/s — a 1.7×
spread against the 1.25× the literal list produced. That list was chosen for "slow and
calm" and happened to be nearly proportional to the radii, which is exactly the
condition that flattens linear speed: every planet crawled at the same pixel rate, a
conveyor belt rather than a system.

The disc had a radial glow and a large cream core, which at 14–26px read as a lamp with a thick border: the glow is gone and the core with it, leaving one 1px rim of the sun colour on the edge — enough definition against paper of almost the same value, nothing that looks like a border.

**Planets differ, and are sized against the star.** Radii run 2.6–6.0px, each in one of the panel\'s four accents
(never the ink, which read as a hole in the paper), and the third carries a concentric
ring — the one detail that makes a 3px dot read as a world rather than a bead.

**The sweep, not a scanline.** A rising band was the first moving part and it read
as a loading state. The reference's innovation is the acquisition sweep, and it
does the same job with intent: a 26-slice wedge fading from a hairline leading edge
(0.16) through 0.045 to nothing, rotating at ~4.3°/s. The leading edge is what the
eye follows — it is what turns a fan of translucent slices into a sweep.

**The plate is navy.** `--sf-bar` is `#2F4C79` with cream ink, so the brand plate
reads as a stencilled mission-console header rather than a strip of grey. The
livery flag on its leading edge now ends in **chalk** instead of navy — the fourth
bar has to contrast with the plate it is printed on, which is why that one bar is
the only livery token that changes between slots.

**The action block is orange.** `--sf-action` is `#E06236` with near-black
engraving (`#191D24`), and `--sf-action` also feeds `--dsw-alias-button-primary`,
so the send button and primary buttons invert the way a console key does.

**What it replaced.** Two earlier light surfaces lived here: grain matched to the
in-game note's fibre (measured to 0.7–0.9% and invisible in use) and a cursor-
following lamp (a mood, not an object). Both were attempts to make a static plate
interesting. The NASA-punk panel does it with printed structure and one moving
scan, in less code and with a vocabulary that comes from the reference rather than
from guesswork.

## Two rendering bugs the stills caught

- **A hard alpha edge is a band across the page.** The dataslate's white wash was
  a `fillRect` over 42% of the height, which produced a visible horizontal seam.
  It is a gradient now.
- **The plus-grid was invisible.** Its alpha was multiplied twice — a per-mark
  opacity on top of an already-8%-alpha hairline colour, giving ~0.4% effective.
  It is drawn from the ink colour with a single alpha now.

## The sky is not rebuilt when the layout moves

Found in the running app, not in a still: **the stars jumped back to their start
positions on every scroll.**

The cause was a one-word confusion of two different rebuilds. The client
re-derives its exclusion zones when the transcript moves (scroll, streaming,
panels opening), and the engine's `refresh()` rebuilt *everything* — including
`buildStars()`. The stars are generated from a fixed seed, so every rebuild
teleported them to the seeded layout and discarded whatever drift the animation
loop had accumulated. Scrolling looked like a page-flip of the sky.

The fix splits the two, and the split is the rule now:

| Step | Owns | Runs when |
| --- | --- | --- |
| `buildStars()` | star **positions** | first paint, and a genuine canvas size change |
| `buildStrokes()` | rings, routes, plus-grid | any time the exclusion zones move |

Two properties follow, both asserted in
[`_tools/field-app.test.js`](../_tools/field-app.test.js):

1. **`refresh()` may never re-place the sky.** The engine counts sky builds, and
   the test fails if a scroll-driven refresh increments the count — a drift-free
   assertion, so it does not depend on animation frames having run.
2. **A resize carries the sky across the new size.** Positions are scaled to the
   new canvas and the population is trimmed or extended to the new area, so
   widening the window stretches the field instead of dealing a new one. Only the
   initial paint lays out a fresh sky from the seed.

The strokes also got a seed of their own (`seed + 7`) in the same change. They
used to be drawn from the star generator's sequence, which meant the route set
changed shape whenever the star count did; now the same sky always produces the
same routes.

