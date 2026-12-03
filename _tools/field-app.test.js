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
  const linears = [];
  const blits = [];
  const dashPatterns = [];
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
    createLinearGradient(x0, y0, x1, y1) {
      // Recorded with its arguments: the panel's scan is a linear gradient, so
      // "the scan moves" is those numbers changing between frames.
      linears.push([x0, y0, x1, y1]);
      return gradient;
    },
    // Recorded with its arguments: a radial gradient would mean the plate is no
    // longer flat.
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
    drawImage() { blits.push(1); },
    setLineDash(pattern) { dashPatterns.push((pattern || []).slice()); },
    beginPath() {
      path = [];
      cursor = null;
    },
    moveTo(x, y) {
      cursor = { x, y };
      path.push({ kind: 'move', x, y });
    },
    closePath() {
      cursor = null;
    },
    lineTo(x, y) {
      if (cursor) path.push({ kind: 'line', from: cursor, to: { x, y } });
      cursor = { x, y };
    },
    arc(x, y, r, start, end) {
      // A closed arc is flattened into chords, and its geometry is kept: the
      // orrery's sweep wedges and its planets are both arcs, told apart by radius.
      const steps = Math.abs(end - start) > Math.PI * 1.9 ? 16 : 4;
      const points = [];
      for (let i = 0; i <= steps; i += 1) {
        const a = start + ((end - start) * i) / steps;
        points.push({ x: x + Math.cos(a) * r, y: y + Math.sin(a) * r });
      }
      path.push({ kind: 'arc', x, y, r, start, end, points });
      cursor = points[points.length - 1];
    },
    fill() {
      for (const op of path) if (op.kind === 'arc') fills.push(op);
    },
    stroke() {
      for (const op of path) {
        if (op.kind === 'line') strokes.push({ kind: 'line', points: [op.from, op.to], style: this.strokeStyle });
        if (op.kind === 'arc') strokes.push({ kind: 'arc', x: op.x, y: op.y, r: op.r, points: op.points, style: this.strokeStyle });
      }
    },
    _strokes: strokes,
    _fills: fills,
    _skys: skys,
    _radials: radials,
    _linears: linears,
    _blits: blits,
    _dashes: dashPatterns,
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
    frameCallbacks: [],
    frameClock: 0,
    timers: [],
    requestAnimationFrame: (fn) => {
      win.frames += 1;
      win.frameCallbacks.push(fn);
      return win.frames;
    },
    cancelAnimationFrame() {},
    // Runs the most recently requested frame, once. The panel re-arms itself, so
    // running everything would loop forever.
    stepFrame() {
      const fn = win.frameCallbacks.pop();
      if (typeof fn === 'function') fn(win.frameClock || 0);
      return typeof fn === 'function';
    },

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

function run(mode, size, extra) {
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

  const field = engine.createStarfield(canvas, Object.assign({
    seed: 424242,
    mode,
    avoid: () => AVOID,
  }, extra || {}));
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

/* ------------------------------------------------- spot: the NASA-punk panel */

const light = run('light');
check('light: engine constructed', !!light);
check('light: the panel is painted', light && light.ctxStub._skys.length >= 1);

// The panel is a chart, not a star field: the only curve stroked is the ringed
// planet's ring, and it is tiny.
const curves = light.ctxStub._strokes.filter((s) => s.kind !== 'line');
check('light: the curves are four orbits, the planet ring and the star rim',
  curves.length === 6 && curves.filter((s) => s.r > 100).length === 4,
  curves.length + ' curved strokes');


// The plate is flat: one full-canvas fill in the paper colour. Asserted below,
// against a single frame - the stub accumulates until it is reset.
const plate = light.ctxStub._skys[0];
check('light: the first fill covers the canvas in a colour',
  plate && plate.w === 1600 && plate.h === 1000 && typeof plate.style === 'string',
  JSON.stringify({ w: plate && plate.w, h: plate && plate.h, style: typeof (plate && plate.style) }));

/* ---------------------------------------------------- grid, reticles, orrery */

function panelFrame(moment) {
  light.ctxStub._strokes.length = 0;
  light.ctxStub._fills.length = 0;
  light.ctxStub._linears.length = 0;
  light.ctxStub._radials.length = 0;
  light.field.drawAt(moment);
  return {
    strokes: light.ctxStub._strokes.slice(),
    fills: light.ctxStub._fills.slice(),
  };
}

const frame0 = panelFrame(0);
// No radial gradient at all: the plate is flat and the star's glow is gone, replaced by
// a hairline rim.
check('light: the plate is a single flat fill', light.ctxStub._radials.length === 0,
  light.ctxStub._radials.length + ' radial gradients in a frame (the plate must be flat)');
const verticals = frame0.strokes.filter((s) => s.points[0].x === s.points[1].x);
const horizontals = frame0.strokes.filter((s) => s.points[0].y === s.points[1].y);
check('light: the technical grid is drawn',
  verticals.length >= 20 && horizontals.length >= 12,
  verticals.length + ' vertical, ' + horizontals.length + ' horizontal rules');

// The grid is phased from the orrery's centre, not from the canvas corner: a rule
// runs through the star on both axes, and every other rule is a multiple of the
// spacing away from it. Laid out from the corner it read as wallpaper.
const axisVertical = verticals.filter((s) => Math.abs(s.points[0].x - 800.5) < 0.01);
const axisHorizontal = horizontals.filter((s) => Math.abs(s.points[0].y - 500.5) < 0.01);
check('light: a grid axis runs through the star',
  axisVertical.length === 1 && axisHorizontal.length === 1,
  axisVertical.length + ' vertical axis, ' + axisHorizontal.length + ' horizontal axis');
// Only full-height rules are grid rules; the short ones are the reticle corners.
const gridRules = verticals.filter((s) => s.points[0].y === 0 && s.points[1].y === 1000);
const offGrid = gridRules.filter((s) => {
  const offset = (s.points[0].x - 0.5 - 800) % 32;
  return Math.abs(offset) > 0.01 && Math.abs(Math.abs(offset) - 32) > 0.01;
});
check('light: every rule is a multiple of the spacing from the star',
  offGrid.length === 0, offGrid.length + ' off-grid rules: ' + JSON.stringify(offGrid.slice(0, 3)));

// Reticle corners: short segments in the working orange, at the four corners.
const corners = frame0.strokes.filter((s) => {
  const xs = [s.points[0].x, s.points[1].x];
  const ys = [s.points[0].y, s.points[1].y];
  const nearX = Math.min(...xs) < 40 || Math.max(...xs) > 1560;
  const nearY = Math.min(...ys) < 40 || Math.max(...ys) > 960;
  return nearX && nearY;
});
check('light: reticle corners are cut into the panel', corners.length >= 8,
  corners.length + ' corner segments');

// The orbits are four dashed arcs. The pitch is the dash *pattern*, not a count:
// canvas measures it along the path, so it is identical on every ring whatever its
// radius - which is what the per-dash loop used to emulate with trigonometry, at ~800
// draw calls a frame.
const ringArcs = frame0.strokes.filter((s) => s.kind === 'arc' && s.r > 100);
check('light: the orbits are stroked as four dashed arcs', ringArcs.length === 4,
  String(ringArcs.length));
check('light: every orbit is dashed at 5px on, 5px off',
  light.ctxStub._dashes.some((p) => p.length === 2 && p[0] === 5 && p[1] === 5),
  JSON.stringify(light.ctxStub._dashes));


// The sweep is a fan of large arcs; the planets are small filled dots. Both exist,
// and the planets are few — this is an instrument, not a star field.
const wedges = frame0.fills.filter((f) => f.r > 100);
// The star sits at the centre, so its disc and core are identified by position, not
// by radius: one of its arcs is small enough to be mistaken for a planet otherwise.
const starFills = frame0.fills.filter(
  (f) => f.r <= 100 && Math.abs(f.x - 800) < 1 && Math.abs(f.y - 500) < 1
);
const planets = frame0.fills.filter(
  (f) => f.r >= 2.5 && f.r <= 8 && !(Math.abs(f.x - 800) < 1 && Math.abs(f.y - 500) < 1)
);
check('light: the acquisition sweep is drawn', wedges.length >= 10, wedges.length + ' wedge slices');
check('light: the planets are drawn', planets.length === 4, planets.length + ' planets');

// Eight moons, 1.3px: Alpha Centauri's - Bondar 2, Jemison 1, Olivas 5. They are drawn
// on short orbits around their planet, so they are the small fills.
const moons = frame0.fills.filter((f) => f.r < 2);
check('light: the moons are drawn', moons.length === 8, moons.length + ' moons');

// A planet's moons must not sit on one ring: the radii are staggered by 0.6 of the
// planet's size, so consecutive moons are always more than a dot apart whatever their
// angles happen to be.
const moonGaps = [];
for (const planet of planets) {
  const around = frame0.fills.filter(
    (f) => f.r < 2 && Math.hypot(f.x - planet.x, f.y - planet.y) < planet.r * 8
  );
  const radii = around
    .map((f) => Math.hypot(f.x - planet.x, f.y - planet.y))
    .sort((a, b) => a - b);
  for (let i = 1; i < radii.length; i += 1) moonGaps.push(radii[i] - radii[i - 1]);
}
check('light: a planet\'s moons ride separate rings',
  moonGaps.length >= 5 && moonGaps.every((gap) => gap > 2.4),
  'gaps ' + moonGaps.map((g) => g.toFixed(1)).join(','));


// ...and the planet's ring is a plain circle centred on its own planet: it was a
// rotated ellipse, which read as a body tilted out of a top-down plot.
const planetRing = frame0.strokes.find((s) => s.kind === 'arc' && s.r < 15);
const ringedPlanet = planetRing
  ? frame0.fills.find((f) => Math.abs(f.x - planetRing.x) < 0.5 && Math.abs(f.y - planetRing.y) < 0.5)
  : null;
check('light: the ringed planet has a concentric ring',
  !!planetRing && !!ringedPlanet && planetRing.r > 4 && planetRing.r < 16,
  JSON.stringify(planetRing && { x: planetRing.x, r: planetRing.r }));

// The star must read as the larger body: it is the one thing that gives the instrument
// a scale. Asserted as a ratio, so the sizes can be retuned but not flattened.
const starFills0 = frame0.fills.filter(
  (f) => Math.abs(f.x - 800) < 1 && Math.abs(f.y - 500) < 1 && f.r < 100
);
const starRadiusPx = starFills0.length ? Math.max(...starFills0.map((f) => f.r)) : 0;
const biggestPlanetPx = planets.length ? Math.max(...planets.map((f) => f.r)) : 1;
check('light: the star is visibly larger than any planet',
  starRadiusPx > biggestPlanetPx * 2.5,
  'star ' + starRadiusPx.toFixed(1) + 'px vs planet ' + biggestPlanetPx.toFixed(1) + 'px');

// Periods follow Kepler's third law, so linear speed falls as 1/sqrt(r): the inner
// worlds hurry and the outer ones drift. The literal periods this replaced were
// almost proportional to the radii, which made every planet crawl at the same speed.
const orbits = light.field.planets();
check('light: the engine exposes the orbits for this test', orbits.length === 4,
  String(orbits.length));

// The system is Alpha Centauri, and the data is the game's: four planets in orbital
// order, Olivas the only ringed one, and eight moons across them.
const bodies = light.field.bodies();
check('light: the orrery plots Alpha Centauri',
  bodies.map((b) => b.name).join(',') === 'Bondar,Gagarin,Jemison,Olivas',
  bodies.map((b) => b.name).join(','));
check('light: Olivas is the ringed gas giant',
  bodies[3] && bodies[3].ringed && bodies.filter((b) => b.ringed).length === 1,
  JSON.stringify(bodies.map((b) => b.ringed)));
check('light: the eight moons match the system map',
  bodies.map((b) => b.moons).join(',') === '2,0,1,5',
  bodies.map((b) => b.moons).join(','));

// The INARA record, as data: type, thermal class and gravity per planet, so the drawing
// cannot drift from the system it claims to plot.
check('light: the planets carry their INARA types',
  bodies.map((b) => b.type).join(',') === 'Rock,Rock,Rock,Gas giant',
  bodies.map((b) => b.type).join(','));
check('light: the thermal classes are the system map\'s',
  bodies.map((b) => b.temperature).join(',') === 'Inferno,Temperate,Temperate,Frozen',
  bodies.map((b) => b.temperature).join(','));
// The classification picks the colour: hot red, moss, ocean, ice - four distinct worlds,
// none of them borrowing a UI accent.
check('light: each world takes its NASA tone',
  bodies.map((b) => b.tone).join(',') === 'planetHot,planetMoss,planetOcean,planetIce',
  bodies.map((b) => b.tone).join(','));

check('light: gravity follows the record',
  bodies.map((b) => b.gravity).join(',') === '1.84,0.89,0.91,1.34',
  bodies.map((b) => b.gravity).join(','));
check('light: the innermost period is the base period', Math.abs(orbits[0].period - 26) < 1e-6,
  String(orbits[0].period));
const keplerError = orbits.map((orbit, i) => {
  const ratio = orbit.radius / orbits[0].radius;
  const expected = orbits[0].period * Math.pow(ratio, 1.5);
  return Math.abs(orbit.period - expected) / expected;
});
check('light: periods follow T proportional to r^1.5',
  keplerError.every((error) => error < 1e-9),
  JSON.stringify(keplerError));
const speeds = orbits.map((orbit) => (2 * Math.PI * orbit.radius) / orbit.period);
const speedSpread = Math.max(...speeds) / Math.min(...speeds);
check('light: the planets do not share one absolute speed', speedSpread > 1.5,
  'spread ' + speedSpread.toFixed(2) + 'x');

// The reference display is centred on its sun; without one the rings read as a
// diagram of a system rather than as the system.
check('light: the orrery has a star at its centre', starFills.length >= 1,
  starFills.length + ' star arcs');
// A hairline rim, not a glow: one stroke on the disc's edge, 14-26px out.
const starRim = frame0.strokes.find(
  (s) => s.kind === 'arc' && Math.abs(s.x - 800) < 1 && Math.abs(s.y - 500) < 1 && s.r > 12 && s.r <= 28
);
check('light: the star has a thin rim rather than a glow',
  !!starRim && starRim.r >= 12 && starRim.r <= 28,
  JSON.stringify(starRim && { r: starRim.r }));

// ...and they are not the same size: a system, not five beads.
const sizes = [...new Set(planets.map((p) => Math.round(p.r * 10) / 10))];
check('light: planets differ in size', sizes.length >= 3, JSON.stringify(sizes));

// With no frame measured yet, the orrery falls back to the canvas centre.
check('light: the orrery falls back to the canvas centre',
  wedges.every((w) => Math.abs(w.x - 800) < 1 && Math.abs(w.y - 500) < 1),
  JSON.stringify(wedges.slice(0, 2).map((w) => [w.x, w.y])));

// The pane, not the window: the client hands over the transcript's box, and the
// instrument centres on that instead. Reported: the orrery looked off-centre
// because it was centred on the window, whose left third is an opaque sidebar.
light.field.setFrame({ left: 600, top: 40, width: 720, height: 900 });
const framedFrame = panelFrame(6);
const framedWedges = framedFrame.fills.filter((f) => f.r > 100);
check('light: the orrery centres on the chat pane',
  framedWedges.every((w) => Math.abs(w.x - 960) < 1 && Math.abs(w.y - 500) < 1),
  JSON.stringify(framedWedges.slice(0, 2).map((w) => [w.x, w.y])));
// The sweep runs 12% past the outermost ring, which is the widest thing drawn.
// The reticles used to sit 16px inside the *window* corners, so three of them were
// covered - sidebar on the left, tab header on top, composer along the bottom. They now
// frame the plate: four corners, two arms each, all inside the pane box.
const reticleArms = framedFrame.strokes.filter((s) => {
  const length = Math.hypot(s.points[1].x - s.points[0].x, s.points[1].y - s.points[0].y);
  return Math.abs(length - 18) < 0.6;
});
check('light: the reticles are four corners of two arms', reticleArms.length === 8,
  reticleArms.length + ' arms');
check('light: every reticle sits inside the pane',
  reticleArms.every((s) => s.points.every((pt) => pt.x >= 600 && pt.x <= 1320)),
  JSON.stringify(reticleArms.slice(0, 2).map((s) => s.points)));
check('light: reticles stay off the header and the composer',
  reticleArms.every((s) => s.points.every((pt) => pt.y >= 40 && pt.y <= 940)),
  JSON.stringify(reticleArms.slice(0, 2).map((s) => s.points)));

check('light: the orrery is sized to the pane',
  framedWedges.every((w) => w.r <= 720 * 0.56 * 1.12 + 1),
  'sweep radius ' + (framedWedges[0] && framedWedges[0].r) + ' for a 720px pane');
light.field.setFrame(null);


/* --------------------------------------------------------- the instrument moves */

const later = panelFrame(20);
check('light: the field is not static',
  JSON.stringify(frame0.fills.map((f) => f.x)) !== JSON.stringify(later.fills.map((f) => f.x)),
  'the orrery drew the same geometry at t=0 and t=20s');

// The sweep rotates: its wedge angles change.
const anglesAt = (fills) => fills.filter((f) => f.r > 100).map((f) => Math.round(f.start * 1000) / 1000);
check('light: the sweep rotates', JSON.stringify(anglesAt(frame0.fills)) !== JSON.stringify(anglesAt(later.fills)),
  'the sweep sits at the same angle at both moments');

// The planets travel their rings, and stay on them.
const planetAt = (fills) => fills.filter((f) => f.r >= 2.5 && f.r <= 8);
const movedPlanets = planetAt(later.fills).filter((p, i) => {
  const then = planetAt(frame0.fills)[i];
  return !then || Math.hypot(p.x - then.x, p.y - then.y) > 1;
});
check('light: the planets travel', movedPlanets.length >= 1,
  movedPlanets.length + ' planets moved over 20s');

// Still a timer, not a frame loop.
// The panel runs on the frame clock: a timer is not aligned to the display, so 16ms
// would judder rather than smooth out, and 33ms was the cap being complained about.
check('light: the panel asks for animation frames', light.win.frames > 0,
  light.win.frames + ' rAF requests');
check('light: a frame is pending', light.win.frameCallbacks.length > 0,
  String(light.win.frameCallbacks.length));

/* ------------------------------------- scrolling must not touch the instrument */

// The reported flicker. Two causes, both fixed, both asserted here:
//  (a) refresh() repainted at t=0, so every scroll rewound the sweep;
//  (b) orbit dashes were rect-tested, so the rects moved with the transcript and
//      toggled a few dozen dashes on and off.
const beforeScroll = frame0.strokes.length;
AVOID.length = 0;
AVOID.push(
  { left: 560, top: 24, width: 700, height: 220 },
  { left: 560, top: 300, width: 700, height: 260 },
  COMPOSER
);
// The engine asks performance.now() for the panel's clock, so the test can pin it.
global.performance = { now: () => 21000 };
light.ctxStub._strokes.length = 0;
light.ctxStub._fills.length = 0;
light.field.refresh();
const afterScroll = light.ctxStub._strokes.slice();
check('light: scrolling does not change how much the panel draws',
  afterScroll.length === beforeScroll,
  beforeScroll + ' -> ' + afterScroll.length + ' strokes');
const sweepOnRefresh = anglesAt(light.ctxStub._fills.slice());
const sweepAt21 = anglesAt(panelFrame(21).fills);
check('light: a scroll refresh repaints the current moment',
  JSON.stringify(sweepOnRefresh) === JSON.stringify(sweepAt21),
  'refresh drew a different moment than t=21s');
check('light: a scroll refresh does not rewind the sweep',
  JSON.stringify(sweepOnRefresh) !== JSON.stringify(anglesAt(frame0.fills)),
  'the sweep snapped back to its start on refresh');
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
  const armed = light.win.frameCallbacks.length > 0;
  check('a frame was armed before hiding', armed);
  light.win.stepFrame();

  light.doc.hidden = false;
  const framesBeforeRestore = light.win.frameCallbacks.length;
  visibility();
  check('showing the window re-arms the frame',
    light.win.frameCallbacks.length > framesBeforeRestore,
    'frames ' + framesBeforeRestore + ' -> ' + light.win.frameCallbacks.length);

  // ...and the re-armed tick repaints, and re-arms itself.
  light.ctxStub._skys.length = 0;
  light.ctxStub._linears.length = 0;
  const framesBeforeTick = light.win.frameCallbacks.length;
  light.win.stepFrame();
  check('the resumed tick draws a frame', light.ctxStub._skys.length > 0,
    String(light.ctxStub._skys.length));
  check('the resumed frame re-arms itself',
    light.win.frameCallbacks.length >= framesBeforeTick,
    'frames ' + framesBeforeTick + ' -> ' + light.win.frameCallbacks.length);
  check('the resumed tick draws the instrument', light.ctxStub._fills.length >= 1,
    'no sweep or planet in the resumed frame');
}

/* ------------------------------------------- a resize re-takes the measurement */

// Reported: the orrery drifts off centre after resizing. The frame is a
// measurement of the DOM, and a resize moves the transcript: the engine has to
// re-take it rather than keep the midline of the layout it was last told about.
let paneBox = { left: 300, top: 0, width: 700, height: 900 };
const resizedRun = run('light', undefined, { frame: () => paneBox });
const centreOf = (fills) => {
  const wedge = fills.filter((f) => f.r > 100);
  return wedge.length ? { x: wedge[0].x, y: wedge[0].y } : null;
};
resizedRun.field.drawAt(6);
const beforeCentre = centreOf(resizedRun.ctxStub._fills.slice());
check('light: the frame provider drives the centre',
  beforeCentre && Math.abs(beforeCentre.x - (300 + 700 / 2)) < 1,
  JSON.stringify(beforeCentre));

// A narrower window, and the pane moving left as the sidebar stays put.
paneBox = { left: 280, top: 0, width: 520, height: 880 };
resizedRun.canvas.width = 1100;
resizedRun.win.emit('resize');
// Only the resize debounce: flushing everything would also run the light tick,
// which re-arms itself and never terminates.
const pendingTimers = resizedRun.win.timers;
const resizeDebounce = pendingTimers[pendingTimers.length - 1];
if (typeof resizeDebounce === 'function') resizeDebounce();
resizedRun.ctxStub._fills.length = 0;
resizedRun.field.drawAt(6);
const afterCentre = centreOf(resizedRun.ctxStub._fills.slice());
// A view with no composer and no prose (the plugins tab) yields nothing to measure;
// the engine must keep the pane it already had rather than fall back to the window.
paneBox = null;
resizedRun.win.emit('resize');
const afterEmpty = resizedRun.win.timers;
void afterEmpty;
const debounce = resizedRun.win.timers[resizedRun.win.timers.length - 1];
if (typeof debounce === 'function') debounce();
const keptFrame = resizedRun.field.frame();
const keptCentre = keptFrame
  ? (typeof keptFrame.centreX === 'number' ? keptFrame.centreX : keptFrame.left + keptFrame.width / 2)
  : null;
check('light: a view with nothing to measure keeps the last pane',
  keptCentre !== null && Math.abs(keptCentre - (280 + 520 / 2)) < 1, JSON.stringify(keptFrame));

check('light: a resize re-measures the pane',
  afterCentre && Math.abs(afterCentre.x - (280 + 520 / 2)) < 1,
  JSON.stringify(afterCentre) + ' for pane midline ' + (280 + 520 / 2));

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
  'camera navigates / panel scans'
);
