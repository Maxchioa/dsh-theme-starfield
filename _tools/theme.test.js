// Offline theme checks: coverage, shape, palette parity, CSS balance.
//
// These are the invariants that can be proven without a running DSH, so they run
// on every build. In-situ rendering is verified separately.
//
// usage: node _tools/theme.test.js
'use strict';
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const { PALETTE_CSS, TOKENS } = require(path.join(root, 'src', 'palette.js'));

let failures = 0;
let checks = 0;
function ok(name, condition, detail) {
  checks += 1;
  if (condition) return;
  failures += 1;
  console.error('FAIL ' + name + (detail ? '\n     ' + detail : ''));
}
function section(title) {
  console.log('\n' + title);
}

/* ------------------------------------------------------------------ 1. shape */
section('token map');
const entries = Object.entries(TOKENS);
ok('non-empty map', entries.length > 100, entries.length + ' entries');
const KNOWN_EXTRAS = new Set(['--ds-font-family-code']);
let badShape = [];
for (const [name, value] of entries) {
  if (!name.startsWith('--dsw-') && !KNOWN_EXTRAS.has(name)) badShape.push(name + ' (not a --dsw- token)');
  if (!value || typeof value !== 'object') { badShape.push(name + ' (not an object)'); continue; }
  if (typeof value.light !== 'string' || value.light.trim() === '') badShape.push(name + '.light');
  if (typeof value.dark !== 'string' || value.dark.trim() === '') badShape.push(name + '.dark');
}
ok('every value is a non-empty { light, dark } pair', badShape.length === 0, badShape.join(', '));

/* --------------------------------------------------------------- 2. coverage */
section('coverage of the shipped inventory');
const inventory = fs
  .readFileSync(path.join(root, '_reference', 'tokens.txt'), 'utf8')
  .split(/\r?\n/)
  .map((s) => s.trim())
  .filter(Boolean);
const aliases = inventory.filter((t) => t.startsWith('--dsw-alias-'));
const mappedAliases = aliases.filter((t) => t in TOKENS);
const missing = aliases.filter((t) => !(t in TOKENS));
ok('every --dsw-alias-* token is mapped', missing.length === 0, missing.join('\n     '));
console.log('  aliases: ' + aliases.length + ' shipped, ' + mappedAliases.length + ' mapped');

// A mapped token that DSH does not publish is a typo, not a feature. The one
// deliberate exception is the code font family: the shipped sheets read it as
// `--ds-font-family-code` (no `w`), so a theme that wants Cascadia Mono has to
// occupy that exact name.
//
// `tokens.txt` is the curated inventory; the recovered table is the complete set
// the sheets actually declare, and it is the authority here — a step that exists
// in one and not the other is exactly how four invented static steps slipped into
// the ladder the first time.
const recoveredPath = path.join(root, '_reference', 'token-values.json');
const recovered = fs.existsSync(recoveredPath)
  ? new Set(JSON.parse(fs.readFileSync(recoveredPath, 'utf8')).tokens.map((t) => t.token))
  : new Set();
const known = new Set([...inventory, ...recovered]);
const invented = entries.map(([n]) => n).filter((n) => !known.has(n) && !KNOWN_EXTRAS.has(n));
ok('no mapped token is outside the shipped inventory', invented.length === 0, invented.join('\n     '));

/* ------------------------------------------------- 2b. the static ladders */
section('static ladders');
const palette = require(path.join(root, 'src', 'palette.js'));
const ladder = palette.buildStaticLadder();

// Every *shipped* step of both ladders, derived from the recovered table rather
// than from the ladder's own list, so the test can disagree with the source.
const shippedSteps = [...recovered].filter((t) => /^--dsw-static-neutral(-bluish)?-\d+$/.test(t));
const missingSteps = shippedSteps.filter((token) => !(token in ladder));
const extraSteps = Object.keys(ladder).filter((token) => recovered.size > 0 && !recovered.has(token));
ok('every shipped static step is mapped', missingSteps.length === 0, missingSteps.join(', '));
ok('no invented static steps are mapped', extraSteps.length === 0, extraSteps.join(', '));
ok('the map carries the ladder', shippedSteps.every((token) => token in TOKENS), 'not merged into TOKENS');
console.log('  steps: ' + shippedSteps.length + ' shipped, ' + Object.keys(ladder).length + ' mapped');

function luminance(hex) {
  const value = hex.replace('#', '');
  const channel = (i) => {
    const c = parseInt(value.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
}

// A component picks *different steps of the same ladder* per scheme, so the
// ladder has to stay monotone in both slots or those picks stop meaning anything.
for (const slot of ['light', 'dark']) {
  for (const [family, steps] of Object.entries(palette.STATIC_STEPS)) {
    const ordered = steps
      .map((step) => ({ step, lum: luminance(ladder['--dsw-static-' + family + '-' + step][slot]) }))
      .sort((a, b) => Number.parseInt(a.step, 10) - Number.parseInt(b.step, 10));
    const regressions = [];
    for (let i = 1; i < ordered.length; i += 1) {
      if (ordered[i].lum > ordered[i - 1].lum + 0.004) {
        regressions.push(ordered[i - 1].step + '->' + ordered[i].step + ' (' + ordered[i - 1].lum.toFixed(2) + '->' + ordered[i].lum.toFixed(2) + ')');
      }
    }
    ok(slot + '/' + family + ': the ladder gets darker, step by step', regressions.length === 0, regressions.join(', '));
  }
}

// The light slot is cream hardware, not paper-white: the lightest value the ladder
// may produce is the raise plate. #F7F4EB (lum 0.91) is the top of the ramp and is
// a cream, not a white — the ceiling is set just under #FFF.
const lightest = Math.max(...shippedSteps.map((token) => luminance(ladder[token].light)));
ok('the light ladder never returns white', lightest < 0.93, 'lightest ' + lightest.toFixed(2));

// The steps components actually pick for dark surfaces must be this theme's own
// dark raises, or every tool card's dark header lands on a stock neutral grey.
const darkAnchors = [
  ['--dsw-static-neutral-bluish-875', '#10151E', 'layer-1'],
  ['--dsw-static-neutral-bluish-850', '#161C26', 'layer-2'],
  ['--dsw-static-neutral-bluish-800', '#1E2531', 'layer-3'],
];
const anchorDrift = darkAnchors
  .filter(([token, want]) => (ladder[token].dark || '').toUpperCase() !== want)
  .map(([token, want, role]) => token + ' (' + role + '): ' + ladder[token].dark + ' != ' + want);
ok('the dark surface anchors are the theme`s own', anchorDrift.length === 0, anchorDrift.join('; '));

// The reported symptom, as an assertion: the tool-card header (neutral-50 in the
// light slot) must read as a plate on the card, not as a pasted white sheet.
const headerFill = ladder['--dsw-static-neutral-50'].light;
const paper = '#C7C8D3';
ok('the light card header is a plate, not white', luminance(headerFill) < luminance('#F0F0F4'),
  headerFill + ' lum ' + luminance(headerFill).toFixed(2));
ok('the light card header sits above the paper', luminance(headerFill) > luminance(paper),
  headerFill + ' vs paper ' + paper);

/* --------------------------------------------------- 3. palette parity (docs) */
section('palette parity with preview/tokens.css');
const previewCss = fs.readFileSync(path.join(root, 'preview', 'tokens.css'), 'utf8');
/** Every `--sf-x: value;` in a block, keyed by `slot|name`. */
function readPaletteVars(css, slot) {
  const map = new Map();
  const re = /(--sf-[a-z0-9-]+)\s*:\s*([^;]+);/gi;
  let m;
  while ((m = re.exec(css)) !== null) map.set(slot + '|' + m[1], m[2].trim());
  return map;
}
function splitPalette(css) {
  // `:root { … }` is the light slot, `body[data-ds-dark-theme] { … }` is the dark
  // slot, and a bare `body { … }` block is slot-independent (livery, type).
  const light = [];
  const dark = [];
  const re = /(body\[data-ds-dark-theme\]|:root|body)\s*\{([^}]*)\}/g;
  let m;
  while ((m = re.exec(css)) !== null) {
    if (m[1] === ':root') light.push(m[2]);
    else if (m[1] === 'body') { light.push(m[2]); dark.push(m[2]); }
    else dark.push(m[2]);
  }
  return { light: light.join('\n'), dark: dark.join('\n') };
}
const shipped = splitPalette(PALETTE_CSS);
const shippedLight = readPaletteVars(shipped.light, 'light');
const shippedDark = readPaletteVars(shipped.dark, 'dark');

const previewDarkBlock = previewCss.slice(previewCss.indexOf(':root'), previewCss.indexOf('[data-sf-mode="light"]'));
const previewLightBlock = previewCss.slice(previewCss.indexOf('[data-sf-mode="light"]'));
const previewDark = readPaletteVars(previewDarkBlock, 'dark');
const previewLight = readPaletteVars(previewLightBlock, 'light');

const norm = (v) => v.replace(/\s+/g, ' ').trim().toLowerCase();
const drift = [];
for (const [key, value] of previewDark) {
  if (!shippedDark.has(key)) continue;
  if (norm(shippedDark.get(key)) !== norm(value)) drift.push(key + ': preview ' + value + ' vs package ' + shippedDark.get(key));
}
for (const [key, value] of previewLight) {
  if (!shippedLight.has(key)) continue;
  if (norm(shippedLight.get(key)) !== norm(value)) drift.push(key + ': preview ' + value + ' vs package ' + shippedLight.get(key));
}
ok('colours shared with the preview are identical', drift.length === 0, drift.join('\n     '));
console.log('  shared with preview: ' + [...previewDark.keys(), ...previewLight.keys()].filter((k) => shippedDark.has(k) || shippedLight.has(k)).length + ' declarations');

// Every --sf-* the map references must exist in the palette. The livery, type
// and tracking block is slot-independent, so "declared in the light block"
// covers it; what must never happen is a var declared in dark only, because the
// light surface would then resolve to nothing.
const referenced = new Set();
for (const value of Object.values(TOKENS)) {
  for (const v of [value.light, value.dark]) {
    const re = /var\((--sf-[a-z0-9-]+)\)/gi;
    let m;
    while ((m = re.exec(v)) !== null) referenced.add(m[1]);
  }
}
const declaredAny = new Set([...shippedLight.keys(), ...shippedDark.keys()].map((k) => k.split('|')[1]));
const undefinedRefs = [...referenced].filter((n) => !declaredAny.has(n));
ok('every --sf-* used by the map is declared', undefinedRefs.length === 0, undefinedRefs.join(', '));
const darkOnly = [...shippedDark.keys()]
  .map((k) => k.split('|')[1])
  .filter((n) => !shippedLight.has('light|' + n));
ok('no --sf-* is declared in the dark block only', darkOnly.length === 0, darkOnly.join(', '));

/* -------------------------------------------------------------- 4. CSS balance */
section('css');
function balanced(css) {
  let depth = 0;
  for (const ch of css) {
    if (ch === '{') depth += 1;
    else if (ch === '}') depth -= 1;
    if (depth < 0) return false;
  }
  return depth === 0;
}
ok('palette CSS is balanced', balanced(PALETTE_CSS));
ok('map values contain no stray semicolon', entries.every(([, v]) => !/[;{}]/.test(v.light + v.dark)));

const components = path.join(root, 'src', 'components.css');
if (fs.existsSync(components)) {
  const css = fs.readFileSync(components, 'utf8');
  ok('components.css is balanced', balanced(css));
  ok('components.css declares no colour literals outside var()/rgba scrims',
    !/#[0-9a-f]{6}\b/i.test(css),
    (css.match(/#[0-9a-f]{6}\b/gi) || []).join(', '));
}

/* -------------------------------------------------------------------- result */
// The orrery's worlds are NASA Web Design System colours, one per classification:
// Inferno hot red, Temperate-with-safe-water ocean blue, Temperate-with-life moss green,
// Frozen gas giant ice blue. Kept out of the UI accents on purpose.
const NASA_WORLDS = {
  '--sf-planet-hot': '#C62D1F',
  '--sf-planet-ocean': '#105BD8',
  '--sf-planet-moss': '#2E8540',
  '--sf-planet-ice': '#00A6D2',
};
const lightBlock = PALETTE_CSS.slice(0, PALETTE_CSS.indexOf('body[data-ds-dark-theme]'));
const wrongWorlds = Object.keys(NASA_WORLDS).filter(
  (token) => !new RegExp(token + '\\s*:\\s*' + NASA_WORLDS[token], 'i').test(lightBlock)
);
ok('the planet tones are the NASA palette values', wrongWorlds.length === 0, wrongWorlds.join(', '));

console.log('\n' + (failures === 0 ? 'PASS' : 'FAIL') + ' — ' + checks + ' checks, ' + failures + ' failure(s)');
process.exit(failures === 0 ? 0 : 1);
