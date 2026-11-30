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

// The dataslate is a display, not a chart: no stars, no arcs, no routes.
check('light: no stars, dots or routes are drawn',
  light.ctxStub._fills.length === 0 && light.ctxStub._strokes.length === 0,
  light.ctxStub._fills.length + ' dots / ' + light.ctxStub._strokes.length + ' strokes');

// The plate is flat: one full-canvas fill in the paper colour and *no* gradients
// at all. The lamp, the sheen and the recess are gone by design.
check('light: the plate is a single flat fill', light.ctxStub._radials.length === 0,
  light.ctxStub._radials.length + ' radial gradients (the plate must be flat)');
const plate = light.ctxStub._skys[0];
check('light: the first fill covers the canvas in a colour',
  plate && plate.w === 1600 && plate.h === 1000 && typeof plate.style === 'string',
  JSON.stringify({ w: plate && plate.w, h: plate && plate.h, style: typeof (plate && plate.style) }));

/* ------------------------------------------------ interference rises upward */

// Blocks are drawn after the plate, as small `fillRect`s, so a frame's fill list is
// the plate plus every visible block.
function frameTransfer(moment) {
  light.ctxStub._skys.length = 0;
  light.field.drawAt(moment);
  return light.ctxStub._skys.slice(1);
}

const first = frameTransfer(0);
check('the dataslate has interference marks', first.length > 200, String(first.length));
check('marks are pixels and streaks, never sheets',
  first.every((block) => block.w >= 1 && block.w <= 46 && block.h >= 1 && block.h <= 5),
  JSON.stringify(first.slice(0, 3)));

// Both kinds must exist: single pixels are the texture, streaks are what actually
// reads as interference on a plate this size.
const widths = first.map((block) => block.w);
check('the field mixes single pixels with streaks',
  widths.some((w) => w <= 5) && widths.some((w) => w >= 8),
  'widths ' + JSON.stringify(widths.slice(0, 8)));

// Everything rises: after a second and a half, every block that did not respawn is
// higher than it was. A respawn is allowed to be lower only if it landed *below*
// the frame, which is what makes the field read as scrolling up.
const blocksBefore = light.field.blocks();
light.ctxStub._skys.length = 0;
light.field.drawAt(1.5);
const blocksAfter = light.field.blocks();
check('the field keeps its population', blocksAfter.length === blocksBefore.length,
  blocksBefore.length + ' -> ' + blocksAfter.length);

const wrongWay = [];
for (let i = 0; i < blocksAfter.length; i += 1) {
  const moved = blocksAfter[i].y - blocksBefore[i].y;
  if (moved > 0 && blocksAfter[i].y < 1000) {
    wrongWay.push({ i, from: blocksBefore[i].y, to: blocksAfter[i].y });
  }
}
check('every block rises, or respawns below the frame', wrongWay.length === 0,
  wrongWay.length + ' blocks moved down inside the frame: ' + JSON.stringify(wrongWay.slice(0, 3)));

check('the field is not static',
  JSON.stringify(blocksBefore) !== JSON.stringify(blocksAfter),
  'the blocks did not move between t=0 and t=1.5s');

// ...and nothing wanders off the plate.
const strayed = blocksAfter.filter(
  (block) => block.x < -8 || block.x > 1608 || block.y < -40 || block.y > 1060
);
check('blocks stay on the plate', strayed.length === 0, JSON.stringify(strayed.slice(0, 3)));

// The surface runs on a timer, not on requestAnimationFrame: zero rAF calls.
check('light: animation runs on a timer, not on rAF', light.win.frames === 0,
  light.win.frames + ' rAF calls');
check('light: a tick is scheduled', light.win.timers.length > 0,
  JSON.stringify(light.win.timers.length));

/* --------------------------- alt-tab: the tick that used to die for good */

// Hiding the document parks the tick; coming back has to restart it. The old code
// scheduled a tick with `paused` still set, so the tick returned without
// rescheduling and the surface froze for good — the reported bug.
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
  check('showing the window re-arms the tick',
    light.win.timers.length > timersBeforeRestore,
    'timers ' + timersBeforeRestore + ' -> ' + light.win.timers.length);

  // ...and the re-armed tick advances the field, draws, and re-arms itself.
  const blocksBeforeTick = JSON.stringify(light.field.blocks());
  light.ctxStub._skys.length = 0;
  const resumed = light.win.timers[light.win.timers.length - 1];
  const timersBeforeTick = light.win.timers.length;
  if (typeof resumed === 'function') resumed();
  check('the resumed tick draws a frame', light.ctxStub._skys.length > 0,
    String(light.ctxStub._skys.length));
  check('the resumed tick re-arms itself', light.win.timers.length > timersBeforeTick,
    'timers ' + timersBeforeTick + ' -> ' + light.win.timers.length);
  check('the resumed tick advances the field',
    JSON.stringify(light.field.blocks()) !== blocksBeforeTick,
    'the field did not move after coming back from hidden');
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
  'camera navigates / interference rises'
);
