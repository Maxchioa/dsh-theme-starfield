// Measure how far the camera moves the *real* field, in pixels, per star depth.
//
// "Navigating" is a feeling, but it is produced by numbers: at the first tuning
// the median star shifted ~6px in ten seconds, which is a still image with a slow
// twinkle however the motion is authored. This drives the shipped engine and reads
// back where it actually put the dots.
//
// usage: node _tools/navigation-motion.js [seconds...]
'use strict';
const path = require('path');

const engine = require(path.resolve(__dirname, '..', 'src', 'field.js'));

const moments = process.argv.slice(2).map(Number);
if (!moments.length) moments.push(1, 2, 5, 10, 20);

const canvasSize = { width: 1600, height: 1000 };
const dots = [];

function makeContext() {
  let path = [];
  return {
    setTransform() {},
    clearRect() {},
    fillRect() {},
    strokeRect() {},
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
    beginPath() {
      path = [];
    },
    moveTo() {},
    lineTo() {},
    arc(x, y, r) {
      path.push({ x, y, r });
    },
    fill() {
      for (const arc of path) dots.push({ x: arc.x, y: arc.y, r: arc.r });
    },
    stroke() {},
  };
}

const ctx2d = makeContext();
const canvas = {
  width: 0,
  height: 0,
  getContext: () => ctx2d,
  getBoundingClientRect: () => ({ width: canvasSize.width, height: canvasSize.height }),
  remove() {},
};

global.window = {
  innerWidth: canvasSize.width,
  innerHeight: canvasSize.height,
  devicePixelRatio: 1,
  requestAnimationFrame: () => 1,
  cancelAnimationFrame() {},
  setTimeout: () => 0,
  clearTimeout() {},
  addEventListener() {},
  removeEventListener() {},
  matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
};
global.document = { hidden: false, addEventListener() {}, removeEventListener() {}, body: { style: {} } };
global.matchMedia = global.window.matchMedia;
global.getComputedStyle = () => ({ getPropertyValue: () => '' });
global.requestAnimationFrame = global.window.requestAnimationFrame;
global.cancelAnimationFrame = global.window.cancelAnimationFrame;

const field = engine.createStarfield(canvas, { seed: 424242, mode: 'dark', avoid: () => [] });
if (!field) {
  console.error('engine returned null');
  process.exit(1);
}

/** One frame's dots, in draw order (stars are drawn after every stroke layer). */
function frameAt(seconds) {
  dots.length = 0;
  field.drawAt(seconds);
  return dots.slice();
}

const base = frameAt(0);
const world = field.positions();

function percentile(values, q) {
  const sorted = values.slice().sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
}

console.log('displacement of the projected field (px), shipped engine at 1600x1000\n');
console.log('  t(s)   median   p75    p90   near   far    world moved');
for (const t of moments) {
  const now = frameAt(t);
  const pairs = now.map((dot, i) => ({
    d: Math.hypot(dot.x - base[i].x, dot.y - base[i].y),
    r: base[i].r,
  }));
  const near = pairs.filter((p) => p.r > 1.4).map((p) => p.d);
  const far = pairs.filter((p) => p.r < 0.7).map((p) => p.d);
  const mean = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0);
  const moved = JSON.stringify(world) !== JSON.stringify(field.positions());
  console.log(
    '  ' + String(t).padStart(4) + '  ' +
    mean(pairs.map((p) => p.d)).toFixed(1).padStart(6) + '  ' +
    percentile(pairs.map((p) => p.d), 0.75).toFixed(1).padStart(5) + '  ' +
    percentile(pairs.map((p) => p.d), 0.9).toFixed(1).padStart(5) + '  ' +
    mean(near).toFixed(1).padStart(5) + '  ' +
    mean(far).toFixed(1).padStart(5) + '  ' +
    (moved ? 'YES (bug)' : 'no')
  );
}

console.log('\nfield: ' + field.stats().stars + ' stars, ' + field.stats().edges + ' routes, ' +
  field.stats().rings + ' waypoints');
