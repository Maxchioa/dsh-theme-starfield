// Headless check for the *app* engine (src/field.js).
//
// The preview's test (_tools/field.test.js) proves the exclusion geometry against
// one fixed column. This one proves the shipped engine against the set the client
// half hands it â€” several prose bands plus the composer â€” and additionally:
//   - the sky is actually painted (the field is the page, not an overlay), and
//   - light mode takes the no-bloom branch.
//
// usage: node _tools/field-app.test.js
'use strict';
const path = require('path');

const engine = require(path.resolve(__dirname, '..', 'src', 'field.js'));

/** Rects as the client half derives them: viewport coordinates, prose + composer. */
const PROSE = [
  { left: 520, top: 90, width: 720, height: 180 },
  { left: 520, top: 300, width: 720, height: 240 },
  { left: 520, top: 570, width: 720, height: 120 },
];
const COMPOSER = { left: 520, top: 820, width: 720, height: 96 };
const AVOID = PROSE.concat([COMPOSER]);

function makeContext() {
  const strokes = [];
  const fills = [];
  const skys = [];
  const radials = [];
  let path = [];
  let cursor = null;

  const gradient = {
    addColorStop() {},
  };

  const ctx = {
    globalAlpha: 1,
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    save() {},
    restore() {},
    setTransform() {},
    clearRect() {},
    createLinearGradient() {
      return gradient;
    },
    // Recorded with its arguments: the dataslate's lamp is a radial gradient, and
    // "the light moves" means those numbers change between frames.
    createRadialGradient(x0, y0, r0, x1, y1, r1) {
      radials.push([x0, y0, r0, x1, y1, r1]);
      return gradient;
    },
    // The dataslate blends a noise pattern; the stub records it as an object
    // fillStyle so the test can see that the grain was actually painted.
    createPattern() {
      return { _pattern: true };
    },
    createImageData(w, h) {
      return { data: new Uint8ClampedArray(w * h * 4) };
    },
    putImageData() {},
    fillRect(x, y, w, h) {
      skys.push({ x, y, w, h, style: this.fillStyle });
    },
    strokeRect() {},
    beginPath() {
      path = [];
      cursor = null;
    },
    moveTo(x, y) {
      cursor = { x, y };
      path.push({ kind: 'move', x, y });
    },
    lineTo(x, y) {
      if (cursor) path.push({ kind: 'line', from: cursor, to: { x, y } });
      cursor = { x, y };
    },
    arc(x, y, r, start, end) {
      // A closed arc is flattened into chords; rings are 9â€“16px, dots are < 3px.
      const steps = Math.abs(end - start) > Math.PI * 1.9 ? 16 : 4;
      const points = [];
      for (let i = 0; i <= steps; i += 1) {
        const a = start + ((end - start) * i) / steps;
        points.push({ x: x + Math.cos(a) * r, y: y + Math.sin(a) * r });
      }
      path.push({ kind: 'arc', points });
      cursor = points[points.length - 1];
    },
    fill() {
      for (const op of path) if (op.kind === 'arc') fills.push(op);
    },
    stroke() {
      for (const op of path) {
        if (op.kind === 'line') strokes.push({ kind: 'line', points: [op.from, op.to] });
        if (op.kind === 'arc') strokes.push({ kind: 'arc', points: op.points });
      }
    },
    _strokes: strokes,
    _fills: fills,
    _skys: skys,
    _radials: radials,
  };
  return ctx;
}

function segmentHitsRect(x1, y1, x2, y2, rect) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  let t0 = 0;
  let t1 = 1;
  const p = [-dx, dx, -dy, dy];
  const q = [x1 - rect.left, rect.left + rect.width - x1, y1 - rect.top, rect.top + rect.height - y1];
  for (let i = 0; i < 4; i += 1) {
    if (p[i] === 0) {
      if (q[i] < 0) return false;
    } else {
      const t = q[i] / p[i];
      if (p[i] < 0) {
        if (t > t1) return false;
        if (t > t0) t0 = t;
      } else {
        if (t < t0) return false;
        if (t < t1) t1 = t;
      }
    }
  }
  return true;
}

function makeWindow() {
  const listeners = new Map();
  // The engine debounces resize; the test keeps the callbacks so it can drive a
  // real resize instead of reaching inside.
  const pending = [];
  const win = {
    innerWidth: 1600,
    innerHeight: 1000,
    devicePixelRatio: 1,
    // Counted, so a test can prove which surface holds which kind of loop.
    frames: 0,
    timers: [],
    requestAnimationFrame: () => {
      win.frames += 1;
      return 1;
    },
    cancelAnimationFrame() {},

    setTimeout: (fn) => {
      // Kept in order, so a test can see *that* a light tick was scheduled without
      // running it (running it would recurse forever).
      win.timers.push(fn);
      pending.push(fn);
      return pending.length;
    },
    clearTimeout(id) {
      if (id) pending[id - 1] = null;
    },
    flushTimers() {
      for (let i = 0; i < pending.length; i += 1) {
        const fn = pending[i];
        pending[i] = null;
        if (typeof fn === 'function') fn();
      }
      pending.length = 0;
    },
    addEventListener(type, fn) {
      listeners.set(type, fn);
    },
    removeEventListener() {},
    emit(type, event) {
      const fn = listeners.get(type);
      if (typeof fn === 'function') fn(event);
    },
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  };
  win.window = win;
  return win;
}

const failures = [];
function check(name, condition, detail) {
  if (condition) return;
  failures.push(name + (detail ? ' â€” ' + detail : ''));
}

/* ------------------------------------------------------------ dark surface */

function run(mode, size) {
  const ctxStub = makeContext();
  const canvasSize = { width: 1600, height: 1000 };
  const canvas = {
    width: 0,
    height: 0,
    style: {},
    getContext: () => ctxStub,
    getBoundingClientRect: () => ({ width: canvasSize.width, height: canvasSize.height }),
    remove() {},
  };
  const win = makeWindow();
  global.window = win;
  // The engine listens for pointerleave/enter on the root element to know when
  // the cursor has left the window, and for visibilitychange on the document; the
  // stub records both so the light tests can fire them.
  const docListeners = new Map();
  global.document = {
    hidden: false,
    addEventListener(type, fn) {
      docListeners.set(type, fn);
    },
    removeEventListener() {},
    body: { style: {} },
    documentElement: {
      addEventListener(type, fn) {
        docListeners.set(type, fn);
      },
      removeEventListener() {},
    },
    // The dataslate builds its grain on an offscreen canvas.
    createElement() {
      return {
        width: 0,
        height: 0,
        getContext: () => ctxStub,
      };
    },
  };
  global.matchMedia = win.matchMedia;
  global.getComputedStyle = () => ({ getPropertyValue: () => '' });
  global.requestAnimationFrame = win.requestAnimationFrame;
  global.cancelAnimationFrame = win.cancelAnimationFrame;

  const field = engine.createStarfield(canvas, {
    seed: 424242,
    mode,
    avoid: () => AVOID,
  });
  check(mode + ': engine constructed', !!field);
  if (!field) return null;

  ctxStub._strokes.length = 0;
  ctxStub._skys.length = 0;
  field.refresh();

  return { field, ctxStub, canvas: canvasSize, win, docListeners, doc: global.document };
}


/* ------------------------------------------------------------ dark surface */

const dark = run('dark');
check('dark: the sky is painted before anything else', dark && dark.ctxStub._skys.length >= 1);

const crossings = [];
let longLines = 0;
for (const stroke of dark.ctxStub._strokes) {
  const points = stroke.points;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    if (stroke.kind === 'line' && Math.hypot(b.x - a.x, b.y - a.y) > 40) longLines += 1;
    for (const rect of AVOID) {
      if (segmentHitsRect(a.x, a.y, b.x, b.y, rect)) {
        crossings.push(stroke.kind);
        i = points.length;
        break;
      }
    }
  }
}

check('dark: routes and marks are drawn at all', longLines >= 3, longLines + ' long strokes');
check('dark: no stroke crosses prose or the composer', crossings.length === 0,
  crossings.length + ' crossings (' + crossings.slice(0, 5).join(', ') + ')');

const stats = dark.field.stats();
check('dark: stars are placed', stats.stars > 50, String(stats.stars));
check('dark: waypoints exist', stats.rings >= 1, String(stats.rings));
check('dark: anchors and dots are filled, not stroked', dark.ctxStub._fills.length > 50,
  String(dark.ctxStub._fills.length));

/* ------------------------------------------- scroll re-derives, never re-places */

// The reported bug: refresh() rebuilt the stars from their seed, so every scroll
// teleported the sky back to its start. The invariant is stronger than "no
// visual jump", and needs no drift to prove: a refresh must not re-place the sky.
const before = dark.field.positions();
check('dark: the engine exposes the field for this test', before.length === stats.stars);
const buildsBefore = dark.field.stats().skyBuilds;
check('dark: the sky has been placed exactly once so far', buildsBefore === 1, String(buildsBefore));

// A scroll moves the prose, so the rects the engine sees move with it.
AVOID.length = 0;
AVOID.push(
  { left: 520, top: 40, width: 720, height: 180 },
  { left: 520, top: 250, width: 720, height: 240 },
  { left: 520, top: 520, width: 720, height: 120 },
  COMPOSER
);
dark.ctxStub._strokes.length = 0;
dark.field.refresh();
const after = dark.field.positions();

check('dark: a scroll refresh does not re-place the sky',
  dark.field.stats().skyBuilds === buildsBefore,
  buildsBefore + ' -> ' + dark.field.stats().skyBuilds);
check('dark: scrolling leaves every star where it was',
  JSON.stringify(before) === JSON.stringify(after),
  'world coordinates changed on scroll');
check('dark: scrolling leaves the routes drawn', dark.ctxStub._strokes.length > 0,
  String(dark.ctxStub._strokes.length));

// ...and the exclusion still holds against the moved rects.
let scrollCrossings = 0;
for (const stroke of dark.ctxStub._strokes) {
  for (let i = 1; i < stroke.points.length; i += 1) {
    const a = stroke.points[i - 1];
    const b = stroke.points[i];
    for (const rect of AVOID) {
      if (segmentHitsRect(a.x, a.y, b.x, b.y, rect)) {
        scrollCrossings += 1;
        i = stroke.points.length;
        break;
      }
    }
  }
}
check('dark: the rebuilt routes still clear the moved prose', scrollCrossings === 0, String(scrollCrossings));

/* ---------------------------------------- the camera navigates, the field stays */

// Geometry is direction + depth, so the *screen* moves every frame while the
// volume stays put. That separation is the point of the projection: the map must
// read as navigated, not scrolled, and nothing may be re-placed to achieve it.
function dotsAt(moment) {
  dark.ctxStub._fills.length = 0;
  dark.field.drawAt(moment);
  return dark.ctxStub._fills.map((arc) => ({
    x: Math.round(arc.points[0].x * 10) / 10,
    y: Math.round(arc.points[0].y * 10) / 10,
  }));
}

const dotsEarly = dotsAt(0);
const dotsMid = dotsAt(19);
const dotsLate = dotsAt(37);
check('the camera draws a field at every moment',
  dotsEarly.length > 40 && dotsMid.length > 40 && dotsLate.length > 40,
  dotsEarly.length + ' / ' + dotsMid.length + ' / ' + dotsLate.length + ' dots');
check('navigating moves the projected sky',
  JSON.stringify(dotsEarly) !== JSON.stringify(dotsLate),
  'identical projections at t=0 and t=37s: the camera is not moving');
check('the wander is not a constant pan',
  JSON.stringify(dotsEarly) !== JSON.stringify(dotsMid) &&
  JSON.stringify(dotsMid) !== JSON.stringify(dotsLate),
  'three moments share a composition, which a fixed velocity would also produce');
check('navigating does not re-place the volume',
  JSON.stringify(dark.field.positions()) === JSON.stringify(before),
  'world coordinates changed with the camera');

// The projection has to keep the field on the chart: only the engine's own margin,
// never the whole field sliding off in one direction.
const offChart = dotsLate.filter((dot) => dot.x < -200 || dot.x > 1800 || dot.y < -200 || dot.y > 1200);
check('the projected field stays inside the viewport margins', offChart.length === 0,
  JSON.stringify(offChart.slice(0, 3)));

// The exclusion is now tested after projection, every frame — so it has to hold
// for every camera pose, not just the one the first frame happened to draw.
let poseCrossings = 0;
for (const moment of [0, 3, 7, 13, 21, 34]) {
  dark.ctxStub._strokes.length = 0;
  dark.field.drawAt(moment);
  for (const stroke of dark.ctxStub._strokes) {
    for (let i = 1; i < stroke.points.length; i += 1) {
      const a = stroke.points[i - 1];
      const b = stroke.points[i];
      for (const rect of AVOID) {
        if (segmentHitsRect(a.x, a.y, b.x, b.y, rect)) {
          poseCrossings += 1;
          i = stroke.points.length;
          break;
        }
      }
    }
  }
}
check('no stroke crosses prose at any camera pose', poseCrossings === 0, String(poseCrossings));

/* ------------------------------------------------- resize keeps the volume */

// A resize changes the projection and the population â€” never a star's place in
// the volume. (The 2D engine had to scale everything; directions do not.)
const resizeBuildsBefore = dark.field.stats().skyBuilds;
dark.canvas.width = 1200;
dark.canvas.height = 800;
dark.win.emit('resize');
dark.win.flushTimers();
const afterResize = dark.field.positions();

check('resize re-places the sky exactly once', dark.field.stats().skyBuilds === resizeBuildsBefore + 1,
  resizeBuildsBefore + ' -> ' + dark.field.stats().skyBuilds);
const kept = Math.min(before.length, afterResize.length);
const movedStars = before.slice(0, kept).filter((p, i) => {
  const q = afterResize[i];
  return !q || Math.abs(q.u - p.u) > 1e-9 || Math.abs(q.v - p.v) > 1e-9 || Math.abs(q.z - p.z) > 1e-9;
});
check('resize leaves every star where it is in the volume', movedStars.length === 0,
  movedStars.length + '/' + kept + ' stars moved');
check('resize trims the population to the smaller area',
  afterResize.length < before.length && afterResize.length >= 60,
  before.length + ' -> ' + afterResize.length);

dark.ctxStub._fills.length = 0;
dark.field.drawAt(0);
const resizedDots = dark.ctxStub._fills.map((arc) => ({ x: arc.points[0].x, y: arc.points[0].y }));
check('the smaller canvas still gets a full field',
  resizedDots.length > 40 && resizedDots.every((d) => d.x > -200 && d.x < 1400 && d.y > -200 && d.y < 1000),
  resizedDots.length + ' dots');

/* ----------------------------------------------------------- light surface */

const light = run('light');
check('light: engine constructed', !!light);
check('light: the surface is painted', light && light.ctxStub._skys.length >= 1);

// The dataslate is a display, not a chart: no stars, no routes, no plus-grid.
check('light: no stars, dots or routes are drawn',
  light.ctxStub._fills.length === 0 && light.ctxStub._strokes.length === 0,
  light.ctxStub._fills.length + ' dots / ' + light.ctxStub._strokes.length + ' strokes');

// ...but it does have a texture: a tiled noise pattern blended over the sheet.
const grainPasses = light.ctxStub._skys.filter((fill) => fill.style && typeof fill.style === 'object');
check('light: the grain is painted from a pattern', grainPasses.length >= 1,
  grainPasses.length + ' pattern fills of ' + light.ctxStub._skys.length + ' fills');

// A still *material* with a moving light: the lamp drifts, the grain and the
// recess do not. Radials are drawn lamp, core, counter-light, recess — in that
// order — so frame-to-frame the lamp and its core must change and the recess
// must not.
function lightRadialsAt(moment) {
  light.ctxStub._radials.length = 0;
  light.field.drawAt(moment);
  return light.ctxStub._radials.slice();
}
const early = lightRadialsAt(0);
const late = lightRadialsAt(40);
check('the dataslate draws lamp, core, counter-light and recess', early.length === 4, String(early.length));
check('the lamp moves over time', JSON.stringify(early[0]) !== JSON.stringify(late[0]),
  'the lamp is at the same place at t=0 and t=40s — the light is baked in');
check('the core moves with the lamp', JSON.stringify(early[1]) !== JSON.stringify(late[1]));
check('the core is centred on the lamp', early[0][0] === early[1][0] && early[0][1] === early[1][1],
  'lamp at ' + JSON.stringify(early[0].slice(0, 2)) + ', core at ' + JSON.stringify(early[1].slice(0, 2)));
check('the counter-light moves too', JSON.stringify(early[2]) !== JSON.stringify(late[2]));
check('the recess is geometry, so it stays put', JSON.stringify(early[3]) === JSON.stringify(late[3]),
  'the recess moved; only the light should');

// It also stays on a slow tick rather than a frame loop: 12fps of light on a still
// sheet, and zero rAF calls in the light slot.
check('light: animation runs on a timer, not on rAF', light.win.frames === 0,
  light.win.frames + ' rAF calls');
check('light: a light tick is scheduled', light.win.timers.length > 0,
  JSON.stringify(light.win.timers));

/* ------------------------------------- the lamp follows the cursor, then centres */

// A held frame after settling is the honest way to read the lamp's position: the
// radial gradient is drawn at `x, y, 0, x, y, r`, so its first two numbers are the
// light's position in canvas space.
function lampPosition() {
  light.ctxStub._radials.length = 0;
  light.field.drawAt(10);
  const radial = light.ctxStub._radials[0];
  return { x: radial[0], y: radial[1] };
}

const centred = lampPosition();
check('with no pointer over the sheet, the light is cast at the centre',
  Math.abs(centred.x - 800) < 20 && Math.abs(centred.y - 460) < 20,
  JSON.stringify(centred));

// The cursor moves to the upper-left quadrant.
light.win.emit('pointermove', { clientX: 400, clientY: 250 });
const followed = lampPosition();
check('the lamp follows the cursor while it is in bounds',
  Math.abs(followed.x - 400) < 6 && Math.abs(followed.y - 250) < 6,
  'expected ~(400, 250), drew ' + JSON.stringify(followed));

// ...and to the lower-right, to prove it is a follow and not a fixed offset.
light.win.emit('pointermove', { clientX: 1200, clientY: 800 });
const followedAgain = lampPosition();
check('the lamp tracks the cursor across the sheet',
  Math.abs(followedAgain.x - 1200) < 6 && Math.abs(followedAgain.y - 800) < 6,
  'expected ~(1200, 800), drew ' + JSON.stringify(followedAgain));

// The pointer leaves the window: the cast returns to the centre.
const leave = light.docListeners.get('pointerleave');
check('the engine watches the window for the pointer leaving', typeof leave === 'function');
if (typeof leave === 'function') leave();
const afterLeave = lampPosition();
check('when the pointer goes out of bounds the light returns to the centre',
  Math.abs(afterLeave.x - 800) < 20 && Math.abs(afterLeave.y - 460) < 20,
  JSON.stringify(afterLeave));

// Coming back in bounds picks the cursor up again.
const enter = light.docListeners.get('pointerenter');
if (typeof enter === 'function') enter();
check('re-entering brings the lamp back to the cursor',
  Math.abs(lampPosition().x - 1200) < 6, 'did not return to the cursor');

/* --------------------------- alt-tab: the two ways tracking used to die for good */

// 1. Window blur sets the cast to centre; focus must restore tracking even though
//    no pointerenter fires when the pointer never left the window.
light.win.emit('blur');
const blurred = lampPosition();
check('blurring the window centres the cast',
  Math.abs(blurred.x - 800) < 20, JSON.stringify(blurred));
light.win.emit('focus');
const refocused = lampPosition();
check('focusing the window restores tracking at the last known cursor position',
  Math.abs(refocused.x - 1200) < 6, 'expected ~1200, drew ' + JSON.stringify(refocused));

// 2. Hiding the document parks the light tick; coming back has to restart it. The
//    old code scheduled a tick with `paused` still set, so the tick returned
//    without rescheduling and the lamp never moved again — the reported bug.
const visibility = light.docListeners.get('visibilitychange');
check('the engine watches document visibility', typeof visibility === 'function');
if (typeof visibility === 'function') {
  light.doc.hidden = true;
  visibility();

  // The pending tick fires while hidden: it must die (paused), which is what
  // leaves nothing armed. This is the state the restore has to recover from.
  const dyingTick = light.win.timers.pop();
  check('a tick was armed before hiding', typeof dyingTick === 'function');
  if (typeof dyingTick === 'function') dyingTick();

  light.doc.hidden = false;
  const timersBeforeRestore = light.win.timers.length;
  visibility();
  check('showing the window re-arms the light tick',
    light.win.timers.length > timersBeforeRestore,
    'timers ' + timersBeforeRestore + ' -> ' + light.win.timers.length);

  // ...and the re-armed tick actually draws and re-arms itself.
  light.ctxStub._radials.length = 0;
  const resumed = light.win.timers[light.win.timers.length - 1];
  const timersBeforeTick = light.win.timers.length;
  if (typeof resumed === 'function') resumed();
  check('the resumed tick draws a frame', light.ctxStub._radials.length > 0,
    String(light.ctxStub._radials.length));
  check('the resumed tick re-arms itself', light.win.timers.length > timersBeforeTick,
    'timers ' + timersBeforeTick + ' -> ' + light.win.timers.length);
}

/* --------------------------------------------------------------- setMode */

light.field.setMode('dark');
light.field.refresh();
check('switching surface keeps the field', light.field.stats().stars > 50,
  String(light.field.stats().stars));

global.window = undefined;
global.document = undefined;

if (failures.length) {
  console.error('FAIL');
  for (const failure of failures) console.error('  - ' + failure);
  process.exit(1);
}
console.log(
  'PASS â€” ' + longLines + ' long strokes, 0 crossing ' + AVOID.length + ' exclusion rects, ' +
  stats.stars + ' stars, ' + stats.edges + ' routes, ' + stats.rings + ' waypoints, ' +
  'camera navigates / light drifts'
);
