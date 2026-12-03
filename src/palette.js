/* =============================================================================
 * dsh-theme-starfield — palette + token map
 * -----------------------------------------------------------------------------
 * Two surfaces, one per DSH colour-scheme slot, exactly as the design record
 * (docs/DESIGN.md) locks them:
 *
 *   DARK  — the star map   → body[data-ds-dark-theme]
 *   LIGHT — the dataslate  → everywhere else (DSH's light slot)
 *
 * The palette is declared once as CSS custom properties; the token map then
 * refers to those properties, so a colour is written in one place and both
 * DSH slots resolve through it. Only genuinely per-slot *structure* differences
 * get an explicit pair.
 *
 * Why the map is this broad: DSH's light token sheet resolves many surfaces to
 * pure white, so a partial palette leaves white cards under light text. Every
 * `--dsw-alias-*` token in the shipped inventory is mapped (coverage is asserted
 * by _tools/theme.test.js), plus the `--dsw-specific-*` surface tokens the
 * appearance system publishes, plus the font and radius scales, plus the two
 * static ladders — see STATIC_LADDER for why those are not optional.
 * ========================================================================== */

'use strict';

/**
 * The identity colours, written once.
 *
 * The livery and the brand blue are *not* palette steps — they are the game's
 * equipment marking and DeepSeek's logo — so they are constants that both the
 * palette CSS and the Host boot screen interpolate. One source, two consumers.
 */
const LIVERY = ['#D4AC63', '#CD2435', '#E56335', '#2B4D7D', '#F4F5F7'];
const BRAND_BLUE = '#4D6BFE';

/* -----------------------------------------------------------------------------
 * The static ladders
 * -----------------------------------------------------------------------------
 * `--dsw-static-*` is DSH's absolute palette, and it is *scheme-agnostic*: the
 * same step means the same colour in both slots. Components therefore do not
 * paint these directly; they bind component-local variables to them and choose a
 * different step per scheme in their own CSS:
 *
 *   .Card        { --fill: var(--dsw-static-neutral-50);  background: … }   (light)
 *   body[data-ds-dark-theme] .Card { --fill: var(--dsw-static-neutral-850) } (dark)
 *
 * There are 139 such bindings in the shipped client (see
 * _tools/asar-static-bindings.js), so a theme that leaves the statics alone
 * leaves every one of those surfaces at DSH's absolute whites — which is exactly
 * how the tool-card headers ended up near-white (#FAFAFA) on the dataslate.
 *
 * Because the pattern is "different step of the same ladder", the ladders can be
 * retuned per slot: each slot gets its own anchors, every step between them is
 * interpolated, and each step keeps its *role* (00 = lightest … 1000 = darkest).
 * A component's light fill and its dark fill then both land on this theme's own
 * surfaces, without the theme having to know which component it is.
 */
const STATIC_LADDER = {
  'neutral-bluish': {
    light: [
      [0, '#F7F4EB'], // 00:  the lightest plate. Cream, never pure white.
      [100, '#EDE8DB'],
      [300, '#E0DACB'],
      [400, '#D8D2C1'], // the panel the alias layer calls layer-1
      [500, '#CFC8B6'], // the rail
      [700, '#A79F8D'],
      [875, '#6E6C63'],
      [1000, '#1F2732'], // "black" here is navy engraving, never #000
    ],
    dark: [
      [0, '#E9EDF2'], // 00: ink, i.e. what white means on the star map
      [100, '#D6DCE5'],
      [300, '#A8B0BA'],
      [400, '#8B94A0'],
      [500, '#737C88'],
      [700, '#454E5A'],
      [800, '#1E2531'], // the dark raises, at the steps components actually pick
      [850, '#161C26'],
      [875, '#10151E'],
      [950, '#0B0F16'],
      [1000, '#080B10'],
    ],
  },
  neutral: {
    light: [
      [0, '#F8F5EC'],
      [100, '#EFEADC'],
      [300, '#E2DCCC'],
      [400, '#DAD4C2'],
      [500, '#D1CAB7'],
      [700, '#A8A08E'],
      [875, '#6F6D64'],
      [1000, '#1F2732'],
    ],
    dark: [
      [0, '#EDF1F7'],
      [100, '#DCE2EA'],
      [300, '#AEB6C1'],
      [400, '#8F98A4'],
      [500, '#757E8A'],
      [700, '#464F5B'],
      [800, '#1E2531'],
      [850, '#161C26'],
      [875, '#10151E'],
      [950, '#0B0F16'],
      [1000, '#080B10'],
    ],
  },
};

/**
 * The steps DSH publishes in the two ladders (00 → 1000, no dark variants).
 *
 * Exactly the shipped sets, derived from `_reference/token-values.json` — not a
 * tidy sequence. Some components reference steps that are *not* defined
 * (`neutral-bluish-310`, `-55`, `-90`, `neutral-875`); those declarations are
 * already invalid upstream, and defining them here would silently change how
 * those components paint. A theme should not repair another package's typo as a
 * side effect.
 */
const STATIC_STEPS = {
  'neutral-bluish': ['00', '50', '60', '75', '100', '150', '200', '300', '400', '500', '600',
    '700', '750', '800', '850', '875', '900', '950', '1000'],
  neutral: ['00', '50', '100', '150', '200', '250', '300', '400', '500', '550', '600', '700',
    '800', '850', '900', '1000'],
};

/** `#rrggbb` → `[r, g, b]`. */
function hexToRgb(hex) {
  const value = hex.replace('#', '');
  return [
    parseInt(value.slice(0, 2), 16),
    parseInt(value.slice(2, 4), 16),
    parseInt(value.slice(4, 6), 16),
  ];
}

/** `[r, g, b]` → `#rrggbb`. */
function rgbToHex(rgb) {
  return '#' + rgb.map((c) => Math.round(c).toString(16).padStart(2, '0')).join('');
}

/**
 * Position on a ladder, in the ladder's own units (0…1000). A step's numeric
 * suffix *is* its position — `00` is the lightest, `1000` the darkest — which is
 * what makes the two slots interchangeable without touching any component's code.
 * @param step - the suffix, e.g. `'00'`, `'50'`, `'875'`.
 */
function stepPosition(step) {
  return Number.parseInt(step, 10);
}

/**
 * Interpolate a ladder's anchors at one position.
 * @param anchors - `[[position, '#rrggbb'], …]`, ascending, in ladder units.
 * @param position - ladder units, 0…1000.
 */
function rampAt(anchors, position) {
  if (position <= anchors[0][0]) return anchors[0][1];
  const last = anchors[anchors.length - 1];
  if (position >= last[0]) return last[1];
  for (let i = 1; i < anchors.length; i += 1) {
    const [toPos, toHex] = anchors[i];
    if (position <= toPos) {
      const [fromPos, fromHex] = anchors[i - 1];
      const t = (position - fromPos) / (toPos - fromPos);
      const from = hexToRgb(fromHex);
      const to = hexToRgb(toHex);
      return rgbToHex([
        from[0] + (to[0] - from[0]) * t,
        from[1] + (to[1] - from[1]) * t,
        from[2] + (to[2] - from[2]) * t,
      ]);
    }
  }
  return last[1];
}

/**
 * Build the `--dsw-static-*` overrides for both slots.
 * @returns token → `{ light, dark }`, one entry per published step.
 */
function buildStaticLadder() {
  const tokens = {};
  for (const [family, steps] of Object.entries(STATIC_STEPS)) {
    const anchors = STATIC_LADDER[family];
    for (const step of steps) {
      const position = stepPosition(step);
      tokens['--dsw-static-' + family + '-' + step] = {
        light: rampAt(anchors.light, position),
        dark: rampAt(anchors.dark, position),
      };
    }
  }
  return tokens;
}

/**
 * The boot screen's own colours. The launcher is always the star map, in both
 * DSH slots: it is the theme's own surface, shown before the app has decided
 * which palette it is in, and a dark curtain cannot flash.
 */
const BOOT = {
  ground: '#070A10',
  void: '#080B10',
  ink: '#E9EDF2',
  dim: '#6B747F',
};

/** `--sf-*` custom properties for both surfaces. */
const PALETTE_CSS = `
/* ---------------------------------------------------------------------------
 * LIGHT — the dataslate. Default, because DSH marks dark explicitly.
 * Matte gray-lavender paper, slate ink, mid-gray plates, dark primary block.
 * Never white: a pure-white inversion reads as a website, not as hardware.
 * ------------------------------------------------------------------------- */
:root {
  /* =========================================================================
   * NASA-punk cream. The light slot is a 1970s mission-console panel, not a
   * darkened web page: warm paper stock, navy ink, orange as the working colour,
   * brass as the nominal readout, red for faults, and navy plates for the
   * stencilled headers.
   *
   * The palette is the NASA-Punk Observatory's own token set, inverted for a
   * light ground (their sheet runs #0e141f ground with #e06236 / #d7ab61 /
   * #c82337 / #2f4c79): the four accents are kept exactly, the ground becomes
   * the paper and the ink becomes the panel's engraving.
   * ========================================================================= */
  --sf-void:        #E8E3D6;
  --sf-hull-sunken: #DAD4C4;
  --sf-hull:        #E2DCCD;
  --sf-rail:        #D3CDBC;
  --sf-hull-raised: #F2EEE3;
  --sf-hull-high:   #F7F4EB;
  --sf-raise-hover: #FBF9F2;

  /* A stencilled navy plate: the mission-console header, printed on the panel. */
  --sf-bar:         #2F4C79;
  --sf-bar-ink:     #F4F1E7;
  --sf-bar-dim:     #26405F;
  --sf-bar-dim-ink: #E9E4D8;

  --sf-border-1:    rgba(31, 39, 50, 0.10);
  --sf-border-2:    rgba(31, 39, 50, 0.16);
  --sf-border-3:    rgba(31, 39, 50, 0.24);
  --sf-border-4:    rgba(31, 39, 50, 0.34);
  --sf-line:        rgba(31, 39, 50, 0.18);
  --sf-line-strong: rgba(31, 39, 50, 0.30);

  --sf-ink:         #1F2732;
  --sf-ink-2:       #4A5563;
  --sf-ink-3:       #6E7885;
  --sf-ink-inverse: #F2EEE3;

  /* The action block is the console's orange key: dark engraving on it. */
  --sf-action:        #E06236;
  --sf-action-hover:  #C9542C;
  --sf-action-dimmed: rgba(224, 98, 54, 0.42);
  --sf-action-ink:    #191D24;

  --sf-route:      #2F4C79;
  --sf-route-tint: rgba(47, 76, 121, 0.16);
  --sf-accent:     #E06236;
  --sf-ok:         #D7AB61;
  --sf-glow:       #FFF5CC;
  --sf-alert:      #C82337;

  /* The orrery's worlds, from the NASA Web Design System palette: thermal class and
     water decide the colour. Deliberately separate from the UI accents - a hot planet
     and an orange link are not the same idea. */
  --sf-planet-hot:   #C62D1F; /* Inferno           - NASA secondary-dark    */
  --sf-planet-ocean: #105BD8; /* Temperate, safe   - NASA primary          */
  --sf-planet-moss:  #2E8540; /* Temperate, living - NASA green            */
  --sf-planet-ice:   #00A6D2; /* Frozen gas giant  - NASA primary-alt-dark */

  --sf-cell-key:        rgba(31, 39, 50, 0.08);
  --sf-cell-key-strong: rgba(31, 39, 50, 0.16);
  --sf-cell-val:        rgba(31, 39, 50, 0.04);
  --sf-cell-alt:        rgba(255, 255, 255, 0.30);

  --sf-scrim-1:            rgba(20, 26, 35, 0.30);
  --sf-scrim-2:            rgba(20, 26, 35, 0.16);
  --sf-scrim-3:            rgba(20, 26, 35, 0.52);
  --sf-scrim-drop:         rgba(232, 227, 214, 0.75);
  --sf-scrim-toolbar:      rgba(31, 39, 50, 0.10);
  --sf-scrim-toolbar-strong: rgba(31, 39, 50, 0.18);
  --sf-scrim-invisible:    rgba(31, 39, 50, 0.06);
  --sf-skeleton:           rgba(31, 39, 50, 0.07);
  --sf-shimmer:            rgba(31, 39, 50, 0.22);
  --sf-switch-thumb:       #FFFFFF;

  --sf-scroll:       #B9B3A2;
  --sf-scroll-hover: #A39D8C;
  --sf-scroll-2:     #C4BEAD;
  --sf-scroll-hover-2: #AFA997;

  /* Plotter paper: the technical grid is navy, the marks on it are ink. */
  --sf-star:     #2F4C79;
  --sf-grid:     rgba(31, 39, 50, 0.035);
  --sf-vignette: rgba(60, 52, 36, 0.18);
  --sf-paper-1:  #E8E3D6;
  --sf-paper-2:  #E8E3D6;
}

body[data-ds-dark-theme] {
  --sf-void:        #080B10;
  --sf-hull-sunken: #0B0F16;
  --sf-hull:        #10151E;
  /* A touch darker than the panels, so the rail is the frame and the panels sit
     inside it rather than the other way round. */
  --sf-rail:        #0C1018;
  --sf-hull-raised: #161C26;
  --sf-hull-high:   #1E2531;
  --sf-raise-hover: #232B38;

  --sf-bar:         #C7CBD1;
  --sf-bar-ink:     #191D24;
  --sf-bar-dim:     #939AA4;
  --sf-bar-dim-ink: #10141A;

  --sf-border-1:    rgba(226, 232, 240, 0.08);
  --sf-border-2:    rgba(226, 232, 240, 0.12);
  --sf-border-3:    rgba(226, 232, 240, 0.18);
  --sf-border-4:    rgba(226, 232, 240, 0.26);
  --sf-line:        rgba(226, 232, 240, 0.10);
  --sf-line-strong: rgba(226, 232, 240, 0.20);

  --sf-ink:         #E9EDF2;
  --sf-ink-2:       #A8B0BA;
  --sf-ink-3:       #6B747F;
  --sf-ink-inverse: #0D1117;

  --sf-action:        #E4E8EC;
  --sf-action-hover:  #F2F5F8;
  --sf-action-dimmed: rgba(228, 232, 236, 0.42);
  --sf-action-ink:    #10141A;

  --sf-route:      #3FC9DE;
  --sf-route-tint: rgba(63, 201, 222, 0.18);
  --sf-accent:     #EE9A2C;
  --sf-ok:         #67D14A;
  --sf-alert:      #E0564B;

  /* The same four worlds, lifted for a near-black ground. */
  --sf-planet-hot:   #FF6B5A;
  --sf-planet-ocean: #4C8DFF;
  --sf-planet-moss:  #57B26C;
  --sf-planet-ice:   #5FD3F0;

  --sf-cell-key:        rgba(226, 232, 240, 0.12);
  --sf-cell-key-strong: rgba(226, 232, 240, 0.20);
  --sf-cell-val:        rgba(3, 6, 10, 0.34);
  --sf-cell-alt:        rgba(226, 232, 240, 0.03);

  --sf-scrim-1:            rgba(0, 0, 0, 0.42);
  --sf-scrim-2:            rgba(0, 0, 0, 0.24);
  --sf-scrim-3:            rgba(0, 0, 0, 0.56);
  --sf-scrim-drop:         rgba(7, 10, 16, 0.72);
  --sf-scrim-toolbar:      rgba(226, 232, 240, 0.08);
  --sf-scrim-toolbar-strong: rgba(226, 232, 240, 0.14);
  --sf-scrim-invisible:    rgba(0, 0, 0, 0.14);
  --sf-skeleton:           rgba(226, 232, 240, 0.06);
  --sf-shimmer:            rgba(233, 237, 242, 0.30);
  --sf-switch-thumb:       #E9EDF2;

  --sf-scroll:       #2C3440;
  --sf-scroll-hover: #3A4453;
  --sf-scroll-2:     #333C49;
  --sf-scroll-hover-2: #414C5C;

  --sf-star:     #EAEEF4;
  --sf-grid:     rgba(226, 232, 240, 0.075);
  --sf-vignette: rgba(2, 4, 7, 0.62);
  --sf-paper-1:  #0A0E15;
  --sf-paper-2:  #070A10;
}

/* The livery is identity, not state, and does not change between surfaces —
   except its fourth bar, which has to contrast with the plate it is printed on:
   navy on the star map's light plate, chalk on NASA-punk's navy plate. */
body {
  --sf-livery-1: ${LIVERY[0]};
  --sf-livery-2: ${LIVERY[1]};
  --sf-livery-3: ${LIVERY[2]};
  --sf-livery-4: ${LIVERY[3]};
  --sf-livery-5: ${LIVERY[4]};
  --sf-flag-4: ${LIVERY[4]};

  /* DeepSeek brand blue — deliberately not one of the five livery colours:
     the livery is equipment marking, the whale is the logo. */
  --sf-brand-blue: ${BRAND_BLUE};

  /* The NASA-Punk Observatory's own pairing: Jura for display, Roboto Mono for
     data. Neither is bundled (both are OFL/Apache, but the package ships no font
     assets), so each stack falls back to the closest thing Windows already has —
     and gets sharper the day someone installs them. */
  --sf-font-display: "Jura", Bahnschrift, "DIN Alternate", "Segoe UI", system-ui, sans-serif;
  --sf-font-ui: "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif;
  --sf-font-mono: "Roboto Mono", "Cascadia Mono", Consolas, ui-monospace, monospace;
  --sf-tracking-label: 0.17em;
  --sf-stretch: 88%;
  --sf-tracking-data: 0.05em;
}

body[data-ds-dark-theme] {
  --sf-flag-4: ${LIVERY[3]};
}
`;

/** Value used in both slots — most of the map, since the palette does the work. */
const both = (value) => ({ light: value, dark: value });

/**
 * Alias-token map: `--dsw-*` name → `{ light, dark }`.
 *
 * Values stay symbolic (`var(--sf-…)`) rather than baked colours: the presenter
 * writes them onto `body` as inline custom properties, and they resolve against
 * the palette block above, which is the one place a colour is edited.
 *
 * Grouped by the job the token does in DSH's own vocabulary.
 */
const TOKENS = {
  /* -- surfaces -------------------------------------------------------------
   * `bg-base` is the frame and the transcript column. It is deliberately
   * transparent: the star field is the page, and every surface that must stay
   * legible (cards, menus, the composer) paints one of the layer tokens.
   *
   * The two surfaces disagree about which way a card sits, and that is not an
   * accident. On the star map the sky is the ground and a panel is a step *down*
   * into it, so layer-1 is the hull. On the dataslate the paper is the ground
   * and a card is a plate laid *on top* of it, so layer-1 is the lighter raise —
   * mapping both slots to one ramp would bury every card in the paper. */
  '--dsw-alias-bg-base': both('transparent'),
  '--dsw-alias-bg-layer-1': { light: 'var(--sf-hull-raised)', dark: 'var(--sf-hull)' },
  '--dsw-alias-bg-layer-2': { light: 'var(--sf-hull-high)', dark: 'var(--sf-hull-raised)' },
  '--dsw-alias-bg-layer-3': { light: 'var(--sf-raise-hover)', dark: 'var(--sf-hull-high)' },
  '--dsw-alias-bg-overlay': { light: 'var(--sf-hull-high)', dark: 'var(--sf-hull-raised)' },
  '--dsw-alias-bg-document-preview': both('var(--sf-hull-sunken)'),
  '--dsw-alias-bg-module-platform': both('var(--sf-hull-sunken)'),
  '--dsw-alias-bg-multi-select': { light: 'var(--sf-raise-hover)', dark: 'var(--sf-hull-high)' },
  '--dsw-alias-bg-document-selection': both('color-mix(in srgb, var(--sf-route) 38%, transparent)'),
  '--dsw-alias-bg-skeleton': both('var(--sf-skeleton)'),

  /* -- scrims (masks, photo drops, toolbar chips) -------------------------- */
  '--dsw-alias-bg-mask-1': both('var(--sf-scrim-1)'),
  '--dsw-alias-bg-mask-2': both('var(--sf-scrim-2)'),
  '--dsw-alias-bg-mask-3': both('var(--sf-scrim-3)'),
  '--dsw-alias-bg-mask-drop': both('var(--sf-scrim-drop)'),
  '--dsw-alias-bg-mask-photo': both('rgba(0, 0, 0, 0.88)'),

  /* -- hairlines ------------------------------------------------------------ */
  '--dsw-alias-border-l1': both('var(--sf-border-1)'),
  '--dsw-alias-border-l2': both('var(--sf-border-2)'),
  '--dsw-alias-border-l2-darkmode-thin': both('var(--sf-border-1)'),
  '--dsw-alias-border-l3': both('var(--sf-border-3)'),
  '--dsw-alias-border-l4': both('var(--sf-border-4)'),
  '--dsw-alias-border-inverted': both('var(--sf-line)'),
  '--dsw-alias-border-inverted2': both('var(--sf-line-strong)'),

  /* -- brand ----------------------------------------------------------------
   * The wordmark is monochrome plate ink; the whale keeps the blue and is
   * painted by CSS, not through these tokens (see components.css). */
  '--dsw-alias-brand-primary': both('var(--sf-ink)'),
  '--dsw-alias-brand-primary-invert': both('var(--sf-ink-inverse)'),
  '--dsw-alias-brand-primary-new-colorprimary-new-color': both('var(--sf-brand-blue)'),
  '--dsw-alias-brand-text': both('var(--sf-ink)'),

  /* -- buttons --------------------------------------------------------------
   * The primary block is the "JUMP" grammar: a solid block that inverts against
   * the surface, with dark ink on the light dark-mode block and vice versa. */
  '--dsw-alias-button-primary-fill': both('var(--sf-action)'),
  '--dsw-alias-button-primary-hover': both('var(--sf-action-hover)'),
  '--dsw-alias-button-primary-dimmed': both('var(--sf-action-dimmed)'),
  '--dsw-alias-button-contrast-fill': both('var(--sf-action)'),
  '--dsw-alias-button-elevated-fill': both('var(--sf-hull-raised)'),
  '--dsw-alias-button-floating-fill': both('var(--sf-hull-high)'),
  '--dsw-alias-button-floating-hover': both('var(--sf-raise-hover)'),
  '--dsw-alias-button-ghost-active-border': both('var(--sf-line-strong)'),
  '--dsw-alias-button-ghost-active-fill': both('var(--sf-cell-key)'),
  '--dsw-alias-button-ghost-active-hover': both('var(--sf-cell-key-strong)'),
  '--dsw-alias-button-info-fill': both('var(--sf-route-tint)'),
  '--dsw-alias-button-info-hover': both('color-mix(in srgb, var(--sf-route) 28%, transparent)'),
  '--dsw-alias-button-tool-bar-fill': both('var(--sf-scrim-toolbar)'),
  '--dsw-alias-button-tool-bar-fill-invisible': both('var(--sf-scrim-invisible)'),
  '--dsw-alias-button-tool-bar-hover': both('var(--sf-scrim-toolbar-strong)'),

  /* -- interaction tints --------------------------------------------------- */
  '--dsw-alias-interactive-bg-hover': both('var(--sf-cell-key)'),
  '--dsw-alias-interactive-bg-active': both('var(--sf-cell-key-strong)'),
  '--dsw-alias-interactive-bg-hover-accent': both('color-mix(in srgb, var(--sf-route) 16%, transparent)'),
  '--dsw-alias-interactive-bg-hover-danger': both('color-mix(in srgb, var(--sf-alert) 16%, transparent)'),
  '--dsw-alias-interactive-bg-hover-solid': both('var(--sf-hull-high)'),

  /* -- labels --------------------------------------------------------------
   * Three ink steps only. Captions stay on the third; nothing is pure black. */
  '--dsw-alias-label-primary': both('var(--sf-ink)'),
  '--dsw-alias-label-primary-bluish': both('var(--sf-ink)'),
  '--dsw-alias-label-primary-dimmed': both('var(--sf-ink-2)'),
  '--dsw-alias-label-primary-foreground': both('var(--sf-action-ink)'),
  '--dsw-alias-label-primary-inverted': both('var(--sf-ink-inverse)'),
  '--dsw-alias-label-secondary': both('var(--sf-ink-2)'),
  '--dsw-alias-label-tertiary': both('var(--sf-ink-3)'),
  '--dsw-alias-label-caption': both('var(--sf-ink-3)'),
  '--dsw-alias-label-dimmed': both('var(--sf-ink-3)'),
  '--dsw-alias-label-document-preview': both('var(--sf-ink-2)'),
  '--dsw-alias-label-shimmer': both('var(--sf-shimmer)'),
  '--dsw-alias-link': both('var(--sf-route)'),

  /* The activity label is a route signal, so it takes the cyan — the one
     "something is happening" colour the map owns. */
  '--dsw-alias-label-deep-diving': both('var(--sf-route)'),
  '--dsw-alias-label-deep-diving-shimmer': both('color-mix(in srgb, var(--sf-route) 30%, transparent)'),

  /* -- markdown ------------------------------------------------------------ */
  '--dsw-alias-markdown-citation': both('var(--sf-cell-key)'),
  '--dsw-alias-markdown-code-block': both('var(--sf-hull-sunken)'),
  '--dsw-alias-markdown-code-block-banner': both('var(--sf-hull)'),
  '--dsw-alias-markdown-code-segment-selected': both('var(--sf-hull-high)'),
  '--dsw-alias-markdown-code-segment-unselected': both('var(--sf-hull-sunken)'),
  '--dsw-alias-markdown-inline-code': both('var(--sf-cell-key)'),
  '--dsw-alias-markdown-placeholder': both('var(--sf-ink-3)'),
  '--dsw-alias-markdown-tag': both('var(--sf-hull-high)'),

  /* -- menus, toasts, tooltips ---------------------------------------------
   * Both the toast and the tooltip are stencil plates: a solid bar with dark
   * ink, the same grammar as a panel header in the game. */
  '--dsw-alias-menu-group-header-fill': both('color-mix(in srgb, var(--sf-hull-raised) 94%, transparent)'),
  '--dsw-alias-menu-icon': both('var(--sf-ink-2)'),
  '--dsw-alias-toast-bg': both('var(--sf-bar)'),
  '--dsw-alias-toast-label': both('var(--sf-bar-ink)'),
  '--dsw-alias-tooltip-bg': both('var(--sf-bar)'),
  '--dsw-alias-tooltip-key-bg': both('var(--sf-bar-dim)'),
  '--dsw-alias-turn-trigger-bg': both('var(--sf-hull)'),
  '--dsw-alias-turn-trigger-bg-hover': both('var(--sf-hull-high)'),

  /* -- states -------------------------------------------------------------
   * Business = route cyan (selection, focus, brand). Warn = metric orange.
     Error = alert red. Success = level green. Four meanings, four hues, and
     the livery never touches any of them. */
  '--dsw-alias-state-business-primary': both('var(--sf-route)'),
  '--dsw-alias-state-business-tertiary': both('color-mix(in srgb, var(--sf-route) 14%, transparent)'),
  '--dsw-alias-state-error-primary': both('var(--sf-alert)'),
  '--dsw-alias-state-error-secondary': both('color-mix(in srgb, var(--sf-alert) 70%, var(--sf-ink))'),
  '--dsw-alias-state-idle-primary': both('var(--sf-ink-3)'),
  '--dsw-alias-state-success-primary': both('var(--sf-ok)'),
  '--dsw-alias-state-success-secondary': both('var(--sf-ok)'),
  '--dsw-alias-state-success-tertiary': both('color-mix(in srgb, var(--sf-ok) 14%, transparent)'),
  '--dsw-alias-state-warn-primary': both('var(--sf-accent)'),
  '--dsw-alias-state-warn-secondary': both('var(--sf-accent)'),
  '--dsw-alias-state-warn-label': both('var(--sf-accent)'),
  '--dsw-alias-state-warn-tertiary': both('color-mix(in srgb, var(--sf-accent) 14%, transparent)'),

  /* -- diffs --------------------------------------------------------------- */
  '--dsw-alias-code-diff-added': both('color-mix(in srgb, var(--sf-ok) 14%, transparent)'),
  '--dsw-alias-code-diff-deleted': both('color-mix(in srgb, var(--sf-alert) 14%, transparent)'),
  '--dsw-alias-file-diff-added-bg': both('color-mix(in srgb, var(--sf-ok) 12%, var(--sf-hull-sunken))'),
  '--dsw-alias-file-diff-added-gutter': both('color-mix(in srgb, var(--sf-ok) 20%, var(--sf-hull-sunken))'),
  '--dsw-alias-file-diff-added-marker': both('var(--sf-ok)'),
  '--dsw-alias-file-diff-deleted-bg': both('color-mix(in srgb, var(--sf-alert) 12%, var(--sf-hull-sunken))'),
  '--dsw-alias-file-diff-deleted-gutter': both('color-mix(in srgb, var(--sf-alert) 20%, var(--sf-hull-sunken))'),
  '--dsw-alias-file-diff-deleted-marker': both('var(--sf-alert)'),

  /* -- controls ------------------------------------------------------------ */
  '--dsw-alias-switch-thumb': both('var(--sf-switch-thumb)'),
  '--dsw-alias-scrollbar-bg-l1': both('var(--sf-scroll)'),
  '--dsw-alias-scrollbar-bg-l2': both('var(--sf-scroll-2)'),
  '--dsw-alias-scrollbar-hover-l1': both('var(--sf-scroll-hover)'),
  '--dsw-alias-scrollbar-hover-l2': both('var(--sf-scroll-hover-2)'),

  /* -- settings + onboarding ---------------------------------------------- */
  '--dsw-alias-settings-card-fill': { light: 'var(--sf-hull-raised)', dark: 'var(--sf-hull)' },
  '--dsw-alias-settings-card-stroke': both('var(--sf-border-4)'),
  '--dsw-alias-onboarding-accent': both('var(--sf-route)'),
  '--dsw-alias-onboarding-card-fill': both('color-mix(in srgb, var(--sf-hull-raised) 85%, transparent)'),
  '--dsw-alias-onboarding-secondary-fill': both('var(--sf-hull-raised)'),
  '--dsw-alias-onboarding-checkbox-border': both('var(--sf-border-3)'),

  /* -- surface tokens DSH publishes outside the alias namespace ------------
   * These are what the sidebar, the user bubble and the menu actually paint
   * with; leaving them stock is what leaves a white column under a theme. */
  '--dsw-specific-sidebar-fill': {
    // The rail is the same material as the screen, not a separate slab: 6% of it
    // lets the grain behind show through, so the sidebar reads as part of the
    // device instead of a flat CSS block sitting next to it.
    light: 'color-mix(in srgb, var(--sf-rail) 94%, transparent)',
    dark: 'var(--sf-rail)',
  },
  '--dsw-specific-sidebar-nav-item-active': both('var(--sf-hull-raised)'),
  '--dsw-specific-sidebar-nav-item-active-accent': both('color-mix(in srgb, var(--sf-route) 18%, transparent)'),
  '--dsw-specific-sidebar-nav-item-hover': both('var(--sf-hull-raised)'),
  '--dsw-specific-bubble': { light: 'var(--sf-hull-high)', dark: 'var(--sf-hull-raised)' },
  '--dsw-specific-bubble-highlight': { light: 'var(--sf-raise-hover)', dark: 'var(--sf-hull-high)' },
  '--dsw-specific-input-major': both('var(--sf-hull)'),
  '--dsw-specific-login-input': both('var(--sf-hull-sunken)'),
  '--dsw-specific-selector': { light: 'var(--sf-raise-hover)', dark: 'var(--sf-hull-high)' },
  '--dsw-specific-tip': { light: 'var(--sf-hull-raised)', dark: 'var(--sf-hull-raised)' },
  '--dsw-specific-menu': {
    light: 'color-mix(in srgb, var(--sf-hull-high) 98%, transparent)',
    dark: 'color-mix(in srgb, var(--sf-hull-raised) 98%, transparent)',
  },
  '--dsw-menu-surface-fill': {
    light: 'color-mix(in srgb, var(--sf-hull-high) 97%, transparent)',
    dark: 'color-mix(in srgb, var(--sf-hull-raised) 97%, transparent)',
  },

  /* -- type scale -----------------------------------------------------------
   * Chrome and labels take Bahnschrift (on the width axis, see components.css);
   * prose keeps the system UI face, which is the readable one at 14px.
   * The code family is `--ds-font-family-code` (not `--dsw-`): the token sheets
   * reference it directly, so it has to be overridden under its own name. */
  '--dsw-font-family': both('var(--sf-font-ui)'),
  '--ds-font-family-code': both('var(--sf-font-mono)'),
  '--dsw-font-family-brand': both('var(--sf-font-display)'),

  /* -- corner scale ---------------------------------------------------------
   * The game's chrome is square with a small machined radius; DSH's defaults
   * are much rounder, which is the largest single tell that a theme is a
   * recolour rather than a design. */
  '--dsw-radius-xs': both('2px'),
  '--dsw-radius-sm': both('2px'),
  '--dsw-radius-md': both('3px'),
  '--dsw-radius-lg': both('4px'),
  '--dsw-radius-xl': both('6px'),
  '--dsw-radius-panel': both('4px'),
};

/* The static ladders join the map last, and they are the one layer DSH's alias
   tokens do not read: components bind their own variables to these steps, so they
   are the only way to reach a card header, a plan strip or a schedule plate. */
Object.assign(TOKENS, buildStaticLadder());

module.exports = {
  PALETTE_CSS,
  TOKENS,
  LIVERY,
  BRAND_BLUE,
  BOOT,
  STATIC_LADDER,
  STATIC_STEPS,
  buildStaticLadder,
};
