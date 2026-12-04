// Smoke test for the client half: does the *shipped* bundle install the theme?
//
// This loads package/client.js — the artifact DSH actually serves — through a
// stub `__ModuleLoader__`, so it covers the build (inlined stylesheet, bundled
// modules) as well as the install path. There is no jsdom on purpose: the client
// touches a small, known DOM surface, and a hand-written stub keeps the test
// honest about which APIs the theme depends on. A future edit that reaches for
// something new fails here instead of in the app.
//
// usage: node _tools/client.test.js   (build first: node tools/build-package.js)
'use strict';
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const bundlePath = path.join(root, 'package', 'client.js');

let failures = 0;
let checks = 0;
function ok(name, condition, detail) {
  checks += 1;
  if (condition) return;
  failures += 1;
  console.error('FAIL ' + name + (detail ? '\n     ' + detail : ''));
}

if (!fs.existsSync(bundlePath)) {
  console.error('FAIL package/client.js is missing — run node tools/build-package.js');
  process.exit(1);
}

const { TOKENS } = require(path.join(root, 'src', 'palette.js'));

/* ------------------------------------------------------------------- the stub */

const timers = [];

function makeElement(tag, doc) {
  const element = {
    tagName: tag.toUpperCase(),
    id: '',
    style: { setProperty() {}, removeProperty() {} },
    attributes: {},
    children: [],
    textContent: '',
    parentNode: null,
    setAttribute(name, value) {
      this.attributes[name] = String(value);
    },
    getAttribute(name) {
      return this.attributes[name];
    },
    removeAttribute(name) {
      delete this.attributes[name];
    },
    appendChild(child) {
      child.parentNode = this;
      this.children.push(child);
      return child;
    },
    remove() {
      if (!this.parentNode) return;
      const at = this.parentNode.children.indexOf(this);
      if (at !== -1) this.parentNode.children.splice(at, 1);
      this.parentNode = null;
    },
    addEventListener() {},
    removeEventListener() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1600, height: 1000 }),
  };
  void doc;
  return element;
}

const body = makeElement('body');
body.hasAttribute = function (name) {
  return Object.prototype.hasOwnProperty.call(this.attributes, name);
};
const head = makeElement('head');
const documentElement = makeElement('html');
const rootNode = makeElement('div');

// The composer spans the reading column and does not scroll; the prose does.
// Reported: the orrery was centred only at start-up, then drifted right on scroll,
// because the frame was the union of the *merged* prose bands (which carry the
// left/width of the first block in each group).
// The layout's own columns. `AppFrame.module.css` generates `BynINW_centerCol`, so the
// class is matched by its suffix; the centre column exists on every tab.
// The conversation view's tab row: the plate starts below it. It is structural and
// fixed, unlike the transcript - which is why the reticles no longer travel on scroll.
const tabListNode = {
  getBoundingClientRect: () => ({ left: 300, top: 40, width: 1000, height: 56 }),
};
let centreColumnNode = null;
let sidebarNode = null;
const composerNode = {
  getBoundingClientRect: () => ({ left: 500, top: 880, width: 760, height: 90 }),
};
const proseNode = {
  textContent: 'A paragraph of prose that a route must not cross.',
  getBoundingClientRect: () => ({ left: 520, top: 120, width: 700, height: 60 }),
};

function make2d() {
  const noop = () => {};
  return {
    globalAlpha: 1,
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    setTransform: noop,
    clearRect: noop,
    fillRect: noop,
    strokeRect: noop,
    beginPath: noop,
    moveTo: noop,
    lineTo: noop,
    arc: noop,
    closePath: noop,
    fill: noop,
    stroke: noop,
    createLinearGradient: () => ({ addColorStop: noop }),
    createRadialGradient: () => ({ addColorStop: noop }),
  };
}

const document = {
  head,
  body,
  documentElement,
  createElement(tag) {
    const element = makeElement(tag, document);
    if (tag === 'canvas') {
      element.getContext = () => make2d();
      element.width = 0;
      element.height = 0;
    }
    return element;
  },
  getElementById(id) {
    return id === 'root' ? rootNode : null;
  },
  querySelectorAll(selector) {
    if (/centerCol/.test(selector)) return centreColumnNode ? [centreColumnNode] : [];
    if (/tablist/.test(selector)) return [tabListNode];
    if (/sidebarCol/.test(selector)) return sidebarNode ? [sidebarNode] : [];
    // The prose list is broader than the composer list and *contains* the composer
    // selector, so route on the prose entries first: this is what lets the tests
    // tell "measured from the composer" apart from "measured from prose".
    if (/#root p/.test(selector)) return [proseNode];
    if (/composer/i.test(selector)) return [composerNode];
    return [];
  },
  addEventListener() {},
  removeEventListener() {},
};

const windowStub = {
  document,
  innerWidth: 1600,
  innerHeight: 1000,
  devicePixelRatio: 1,
  requestAnimationFrame: () => 1,
  cancelAnimationFrame() {},
  setTimeout(fn, ms) {
    timers.push({ fn, ms });
    return timers.length;
  },
  clearTimeout() {},
  setInterval() {
    return 1;
  },
  clearInterval() {},
  addEventListener(type, fn) {
    windowListeners.push(type);
    void fn;
  },
  removeEventListener() {},
  matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
};
const windowListeners = [];

const layoutObservers = [];
class ResizeObserver {
  constructor(callback) {
    this.callback = callback;
    this.observed = [];
    layoutObservers.push(this);
  }
  observe(target) {
    this.observed.push(target);
  }
  disconnect() {
    this.disconnected = true;
  }
}

const observers = [];
class MutationObserver {
  constructor(callback) {
    this.callback = callback;
    this.observations = [];
    observers.push(this);
  }
  observe(target, options) {
    this.observations.push({ target, options });
  }
  disconnect() {
    this.disconnected = true;
  }
}

global.window = windowStub;
global.document = document;
global.MutationObserver = MutationObserver;
global.ResizeObserver = ResizeObserver;
global.performance = { now: () => 250 };
global.getComputedStyle = () => ({
  getPropertyValue: (name) => (name === '--sf-paper-1' ? '#0A0E15' : '#EAEEF4'),
});
global.matchMedia = windowStub.matchMedia;

/* ------------------------------------------------------ load the real bundle */

const loads = [];
windowStub.__ModuleLoader__ = {
  load(definition) {
    loads.push(definition);
  },
};
require(bundlePath);

ok('the bundle registers exactly one module', loads.length === 1, String(loads.length));
ok('the module id is the package id', loads[0] && loads[0].id === 'dsh-theme-starfield', loads[0] && loads[0].id);

const plugin = loads[0].factory();
ok('the module exposes apply', typeof plugin.apply === 'function');

/* ------------------------------------------------------------------ the test */

const overrides = [];
const themeService = {
  overrideTokens(source, tokens) {
    overrides.push({ source, tokens });
    return () => {
      overrides.disposed = true;
    };
  },
};

const effects = [];
const ctx = {
  get(name) {
    return name === 'theme' ? themeService : null;
  },
  on() {
    return () => {};
  },
  effect(fn, label) {
    effects.push({ label, dispose: fn() });
    return () => {};
  },
};

plugin.apply(ctx);

ok('one stylesheet is appended to <head>', head.children.length === 1 && head.children[0].tagName === 'STYLE');
const css = head.children[0] ? head.children[0].textContent : '';
ok('the stylesheet carries the palette', css.includes('--sf-void'));
ok('the stylesheet carries the structural rules', css.includes('#sf-field'));

// The wordmark's build chip is a currentColor rect whose letters use
// --dsw-alias-label-primary-inverted. On the navy plate both resolved to cream in
// the light slot, so the letters vanished; the plate now derives them itself.
ok('the plate derives the wordmark badge ink',
  css.includes('--dsw-alias-label-primary-inverted: var(--sf-bar)'));
ok('the stylesheet is the built artifact, not a placeholder', css.length > 8000, css.length + ' bytes');

ok('the token layer is registered once', overrides.length === 1, String(overrides.length));
ok('the token layer is named after the package', overrides[0] && overrides[0].source === 'dsh-theme-starfield');

const applied = overrides[0] ? overrides[0].tokens : {};
const aliasCount = Object.keys(TOKENS).filter((name) => name.startsWith('--dsw-alias-')).length;
ok('every alias token reached the theme service',
  Object.keys(applied).filter((n) => n.startsWith('--dsw-alias-')).length === aliasCount,
  Object.keys(applied).filter((n) => n.startsWith('--dsw-alias-')).length + '/' + aliasCount);
ok('every value is a { light, dark } pair',
  Object.values(applied).every((v) => v && typeof v.light === 'string' && typeof v.dark === 'string'));

const canvas = body.children.find((child) => child.id === 'sf-field');
ok('the field canvas is mounted on <body>', !!canvas);

// The panel is centred on the chat pane, and the pane moves when the window or the
// layout changes: both have to reach the field, or the instrument keeps the midline
// of the layout it was last told about.
ok('the client refreshes on window resize',
  windowListeners.includes('resize'), JSON.stringify(windowListeners));
ok('the client watches the transcript\'s own box',
  layoutObservers.length === 1 && layoutObservers[0].observed.length >= 1,
  layoutObservers.length + ' layout observers');
ok('the canvas is decorative', canvas && canvas.attributes['aria-hidden'] === 'true');

// The frame the panel is centred on is the composer's column, not whatever prose
// happens to be on screen: it must survive a scroll.
const field = (windowStub.__dshThemeStarfield && windowStub.__dshThemeStarfield.field) || null;
const frame = field && typeof field.frame === 'function' ? field.frame() : null;
ok('the field is told where the chat pane is', !!frame);
ok('the pane is measured from the composer', frame && frame.left === 500 && frame.width === 760,
  JSON.stringify(frame));

// The centre is fixed: midline horizontally, mid-height vertically. An "open band"
// measurement was tried and reverted - it sat near the composer in a long
// conversation and moved with the transcript on every scroll.
// The frame also carries the plate's vertical extent, which the reticles need: below the
// header, above the composer. Without it they sat on the window's corners and three were
// covered.
ok('the frame carries the plate extent',
  frame && frame.top === 106 && frame.height === 894, JSON.stringify(frame));

ok('the centre is the pane midline and mid-height',
  frame && frame.centreX === 880 && frame.centreY === 500, JSON.stringify(frame));

// ...and scrolling the history does not move it. The prose node moves; the frame
// must not, which is exactly the bug that made the orrery drift right.
if (field && proseNode) {
  ok('the client refreshes on scroll', windowListeners.includes('scroll'),
    JSON.stringify(windowListeners));
  // The history scrolls: the prose node moves off to the right and up.
  proseNode.getBoundingClientRect = () => ({ left: 900, top: -400, width: 300, height: 60 });
  // Run the client's debounced refresh, which re-measures and hands the frame over.
  const pendingRefresh = timers[timers.length - 1];
  if (pendingRefresh && typeof pendingRefresh.fn === 'function') pendingRefresh.fn();
  const after = field.frame();
  ok('a scroll does not move the pane',
    after && after.left === 500 && after.width === 760, JSON.stringify(after));
  ok('a scroll does not move the centre either',
    after && after.centreX === 880 && after.centreY === 500, JSON.stringify(after));

  // The plugins tab has no composer and no prose. Measuring nothing must not clear the
  // pane, or the instrument recentres on the window - ~150px left, behind the sidebar.
  const original = document.querySelectorAll;
  document.querySelectorAll = () => [];
  const pending = timers[timers.length - 1];
  if (pending && typeof pending.fn === 'function') pending.fn();
  document.querySelectorAll = original;
  const kept = field.frame();
  ok('a view with nothing to measure keeps the pane',
    kept && kept.left === 500 && kept.width === 760, JSON.stringify(kept));
}

const allObservations = observers.flatMap((o) => o.observations);
ok('the surface is observed for changes',
  allObservations.some((o) => o.options && o.options.attributeFilter),
  JSON.stringify(allObservations.map((o) => Object.keys(o.options || {}))));
ok('the transcript is observed for growth', allObservations.some((o) => o.options && o.options.childList));
ok('only <body> is observed for attributes', allObservations.some((o) => o.options && o.options.attributeFilter && o.target === body));

const liveTimer = timers.find((t) => t.ms === 1800 - 250);
ok('the readiness flag is scheduled after the sweep floor', !!liveTimer, JSON.stringify(timers.map((t) => t.ms)));
if (liveTimer) {
  liveTimer.fn();
  ok('the readiness flag lands on <html>', documentElement.attributes['data-sf-live'] === '');
}

ok('teardown is registered with the context', effects.length === 1);

// A duplicate activation (HMR racing, a duplicated bundle row) must not mount a
// second canvas or register a second token layer.
plugin.apply(ctx);
ok('a second activation while installed is a no-op',
  overrides.length === 1 && body.children.filter((c) => c.id === 'sf-field').length === 1,
  'overrides=' + overrides.length + ' canvases=' + body.children.filter((c) => c.id === 'sf-field').length);

if (effects.length === 1) {
  effects[0].dispose();
  ok('teardown disconnects the observer', observers.every((o) => o.disconnected));
  ok('teardown withdraws the token layer', overrides.disposed === true);
  ok('teardown removes the stylesheet and the canvas',
    head.children.length === 0 && !body.children.some((c) => c.id === 'sf-field'),
    'head=' + head.children.length + ' body=' + body.children.length);

  // ...and the guard must release, or a re-enable in Settings would do nothing.
  // The re-install is also the mount that measures the centre column: plugins and
  // automation have no composer and no prose, and keeping the last box did not survive
  // a resize, so the pane comes from the layout itself.
  centreColumnNode = {
    getBoundingClientRect: () => ({ left: 300, top: 0, width: 1000, height: 800 }),
  };
  plugin.apply(ctx);
  const installedField = windowStub.__dshThemeStarfield && windowStub.__dshThemeStarfield.field;
  const centrePane = installedField && typeof installedField.frame === 'function' ? installedField.frame() : null;
  ok('the pane is measured from the layout centre column',
    centrePane && centrePane.left === 300 && centrePane.centreX === 800,
    JSON.stringify(centrePane));
  ok('the theme installs again after teardown',
    overrides.length === 2 && body.children.filter((c) => c.id === 'sf-field').length === 1,
    'overrides=' + overrides.length);
}

console.log('\n' + (failures === 0 ? 'PASS' : 'FAIL') + ' — ' + checks + ' checks, ' + failures + ' failure(s)');
process.exit(failures === 0 ? 0 : 1);
