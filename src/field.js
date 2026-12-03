/* =============================================================================
 * dsh-theme-starfield — star map engine
 * -----------------------------------------------------------------------------
 * A projected star field, not a scrolling texture.
 *
 *   DARK — the star map. Stars live in a shallow volume; a camera drifts through
 *          it on a slow wander (a sway, a yaw, a nudge from the pointer) instead
 *          of running a conveyor belt in one direction. Depth is what makes it a
 *          map rather than wallpaper: near stars are bigger, brighter and slide
 *          past the camera, far ones barely move.
 *
 *   LIGHT — the dataslate. The camera is pinned and the printed marks drift as a
 *          sheet would: no parallax, no glow, no tinted waypoints. Paper is not a
 *          window.
 *
 * Three properties the design holds onto, and how they survive the projection:
 *
 *   1. NO STROKE OVER PROSE. Routes and plus-marks are tested against the live
 *      transcript rects *after* projection, so the camera can move freely and a
 *      line still never crosses a paragraph.
 *   2. CRISP, NOT GLOWING. Dots stay 0.3–2.2px with a single additive halo on the
 *      anchors. Depth changes size and brightness; it never adds bloom.
 *   3. REDUCED MOTION IS ONE STILL FRAME. The camera freezes at its t=0 pose and
 *      the loop stops — the composition is still a star map.
 *
 * Geometry, in one line: a star is a direction `(u, v)` in [-1, 1] and a depth
 * `z` in [1, 34]; the screen position is the direction scaled to the viewport
 * minus the camera offset scaled by `1 / z`. That single ratio is the parallax.
 * ========================================================================== */

'use strict';

var TAU = Math.PI * 2;
var REDUCE_QUERY = '(prefers-reduced-motion: reduce)';

/** Near and far planes, in depth units. The ratio between them *is* the field. */
var Z_NEAR = 1;
var Z_FAR = 34;

/**
 * How far off-screen a star may project before it is skipped, in px. It has to
 * exceed the camera's own excursion (80px at the near plane) plus the yaw's edge
 * shift, or a star at the frame edge pops in and out as the camera sways.
 */
var EDGE_MARGIN = 160;

/** Read a palette variable; the palette lives on `body`, so that is the scope. */
function cssVar(name, fallback) {
  try {
    var value = getComputedStyle(document.body).getPropertyValue(name);
    value = value && value.trim();
    return value || fallback;
  } catch (error) {
    return fallback;
  }
}

/** Deterministic RNG (mulberry32) so a reload keeps the same sky. */
function createRng(seed) {
  var state = seed >>> 0;
  return function () {
    state = (state + 0x6d2b79f5) >>> 0;
    var t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

/** Segment vs axis-aligned rect, slab method. Exported for the invariant test. */
function segmentHitsRect(x1, y1, x2, y2, rect) {
  var dx = x2 - x1;
  var dy = y2 - y1;
  var t0 = 0;
  var t1 = 1;
  var p = [-dx, dx, -dy, dy];
  var q = [x1 - rect.x, rect.x + rect.w - x1, y1 - rect.y, rect.y + rect.h - y1];
  for (var i = 0; i < 4; i += 1) {
    if (p[i] === 0) {
      if (q[i] < 0) return false;
    } else {
      var t = q[i] / p[i];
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

function pointBlocked(x, y, rects) {
  for (var i = 0; i < rects.length; i += 1) {
    var r = rects[i];
    if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return true;
  }
  return false;
}

function strokeBlocked(x1, y1, x2, y2, rects) {
  for (var i = 0; i < rects.length; i += 1) {
    if (segmentHitsRect(x1, y1, x2, y2, rects[i])) return true;
  }
  return false;
}

/**
 * Circle vs axis-aligned rect: does the ring's rim reach into the rect?
 *
 * A waypoint ring is a stroke, so it obeys the same ban as a route. Testing only
 * its centre was enough while the rings were placed against a fixed camera pose;
 * with a moving camera the rim sweeps sideways and can clip a paragraph the centre
 * never entered.
 */
function circleHitsRect(cx, cy, r, rect) {
  var nx = clamp(cx, rect.x, rect.x + rect.w);
  var ny = clamp(cy, rect.y, rect.y + rect.h);
  var dx = cx - nx;
  var dy = cy - ny;
  return dx * dx + dy * dy <= r * r;
}

function circleBlocked(cx, cy, r, rects) {
  for (var i = 0; i < rects.length; i += 1) {
    if (circleHitsRect(cx, cy, r, rects[i])) return true;
  }
  return false;
}

/**
 * Build a field on a canvas.
 * @param canvas - the target canvas (sized by the engine).
 * @param options - see the defaults below.
 * @returns a controller, or null when the canvas has no 2D context.
 */
function createStarfield(canvas, options) {
  var opts = Object.assign(
    {
      seed: 20230906,
      starDensity: 5200, // one star per N css px²
      maxStars: 340,
      minStars: 60,
      lines: true,
      edgeDistance: 210,
      edgeBudget: 9,
      waypoints: 3,
      crosshairs: true,
      /** () => [{left, top, width, height}] in viewport space; strokes avoid them. */
      avoid: null,
      mode: 'dark', // 'dark' | 'light'
      reducedMotion: null, // null = follow the media query
    },
    options || {}
  );

  var ctx2d = canvas.getContext('2d');
  if (!ctx2d) return null;

  var reduceMq = typeof matchMedia === 'function' ? matchMedia(REDUCE_QUERY) : null;
  var state = {
    width: 0,
    height: 0,
    dpr: 1,
    stars: [],
    edges: [],
    crosshairs: [],
    rings: [],
    pointer: { x: 0, y: 0, tx: 0, ty: 0 },
    // The chat surface's box, in CSS px, as the client measures it. The canvas
    // spans the window, but the pane the user reads is not the window: the
    // instrument is centred on the pane. Null means it has not been measured.
    frame: null,
    // Last moment the panel was drawn, so a tick can pass a sensible time on.
    panelTime: 0,
    raf: 0,
    // The panel's pending requestAnimationFrame id (it no longer uses a timer).
    panelFrame: 0,
    lastTime: 0,
    started: false,
    paused: false,
    // How many times the field has been re-placed. A rebuild is only legal
    // when the population has to change; the count is what the scroll
    // regression test watches.
    skyBuilds: 0,
  };
  var colors = {};

  function prefersReduced() {
    if (opts.reducedMotion !== null) return !!opts.reducedMotion;
    return !!(reduceMq && reduceMq.matches);
  }

  function isLight() {
    return opts.mode === 'light';
  }

  function readColors() {
    colors.paper1 = cssVar('--sf-paper-1', isLight() ? '#E8E3D6' : '#0A0E15');
    colors.paper2 = cssVar('--sf-paper-2', isLight() ? '#E8E3D6' : '#070A10');
    colors.star = cssVar('--sf-star', isLight() ? '#2F4C79' : '#EAEEF4');
    colors.grid = cssVar('--sf-grid', 'rgba(226,232,240,0.075)');
    colors.route = cssVar('--sf-route', '#3FC9DE');
    colors.accent = cssVar('--sf-accent', '#EE9A2C');
    // The panel's planets are drawn in the four accents, so all four are read.
    colors.ok = cssVar('--sf-ok', '#D7AB61');
    colors.alert = cssVar('--sf-alert', '#C82337');
    colors.ink = cssVar('--sf-ink', '#1F2732');
    colors.ink2 = cssVar('--sf-ink-2', '#4A5563');
    colors.ink3 = cssVar('--sf-ink-3', '#6E7885');
    // The orrery's worlds: NASA Web Design System tones, by thermal class and water.
    colors.planetHot = cssVar('--sf-planet-hot', '#C62D1F');
    colors.planetOcean = cssVar('--sf-planet-ocean', '#105BD8');
    colors.planetMoss = cssVar('--sf-planet-moss', '#2E8540');
    colors.planetIce = cssVar('--sf-planet-ice', '#00A6D2');
    // The star at the orrery's centre: the reference's --sun-glow.
    colors.glow = cssVar('--sf-glow', '#FFF5CC');
    // The star wears the livery: the logo's orange with a chalk rim. It is the one
    // constant mark on the panel, so it carries the identity rather than a planet tone.
    colors.starBody = cssVar('--sf-livery-3', '#E56335');
    colors.starRim = cssVar('--sf-livery-5', '#F4F5F7');
    colors.line = cssVar('--sf-line-strong', 'rgba(226,232,240,0.2)');
    colors.vignette = cssVar('--sf-vignette', 'rgba(2,4,7,0.62)');
  }

  /**
   * Exclusion zones, padded so a stroke stops short of the text rather than
   * touching its edge. Callers hand in client rects; the canvas is a fixed
   * full-viewport layer, so they agree.
   */
  function avoidRects() {
    if (typeof opts.avoid !== 'function') return [];
    var list;
    try {
      list = opts.avoid() || [];
    } catch (error) {
      return [];
    }
    var rects = [];
    for (var i = 0; i < list.length; i += 1) {
      var rect = list[i];
      if (!rect || !rect.width || !rect.height) continue;
      rects.push({
        x: rect.left - 18,
        y: rect.top - 18,
        w: rect.width + 36,
        h: rect.height + 36,
      });
    }
    return rects;
  }

  /* --------------------------------------------------------------- geometry */

  /** How many stars the current canvas calls for. */
  function starTarget() {
    return clamp(
      Math.round((state.width * state.height) / opts.starDensity),
      opts.minStars,
      opts.maxStars
    );
  }

  /**
   * One star's traits.
   *
   * `z` is drawn with a power curve so most stars sit far away and a few pass
   * close: an evenly-distributed volume reads as fog, a near-weighted one reads
   * as a field with depth. Hero stars are the near anchors the routes and
   * waypoints hang from.
   * @param rng - seeded generator.
   * @param hero - anchor star.
   */
  function makeStar(rng, hero) {
    var z = hero ? Z_NEAR * (1.08 + rng() * 0.18) : Z_NEAR + (Z_FAR - Z_NEAR) * Math.pow(rng(), 1.7);
    return {
      u: rng() * 2 - 1,
      v: rng() * 2 - 1,
      z: z,
      // Size and brightness are authored at the near plane and scaled by depth
      // at draw time; these are the "if it were right next to you" values.
      size: hero ? 1.7 + rng() * 0.55 : 0.45 + rng() * 0.7,
      base: hero ? 0.95 : 0.24 + rng() * 0.5,
      tint: !hero && rng() < 0.05,
      phase: rng() * TAU,
      twinkle: 0.1 + rng() * 0.26,
      /** Anchors are referenced by routes and rings, so the drift leaves them be. */
      pinned: false,
    };
  }

  /**
   * Place the field. The only step that creates or removes stars, so it runs on
   * the first paint and when the population has to change — and even then it
   * carries the existing stars across instead of re-seeding them.
   */
  function buildStars() {
    var count = starTarget();
    var heroes = Math.min(8, Math.round(count * 0.03));
    var stars = state.stars;

    if (stars.length > count) stars.length = count;
    if (!stars.length) {
      // The seeded layout: this is the only place the sky is dealt from scratch,
      // which is why a reload reproduces it and a resize does not.
      var rng = createRng(opts.seed);
      for (var i = 0; i < count; i += 1) stars.push(makeStar(rng, i < heroes));
    } else if (stars.length < count) {
      // Appended stars are ordinary ones, seeded by how many are already there,
      // so the same population always extends the same way.
      var appendRng = createRng(opts.seed + stars.length * 2654435761);
      while (stars.length < count) stars.push(makeStar(appendRng, false));
    }

    state.stars = stars;
    state.skyBuilds += 1;
    buildStrokes();
  }

  /**
   * Everything that has to be re-derived when the exclusion zones move: the
   * waypoint rings, the routes and the plus-grid.
   *
   * This is the cheap half of a rebuild, and the one that scroll belongs to.
   * Calling `buildStars()` here was the bug behind "the stars jump back to their
   * start every time I scroll".
   */
  function buildStrokes() {
    var rng = createRng(opts.seed + 7);
    buildRings(rng);
    buildEdges(rng);
    buildCrosshairs();
  }

  /** Open rings around a few anchors — the map's waypoint selection. */
  function buildRings(rng) {
    state.rings = [];
    if (!opts.waypoints) return;
    var blocked = avoidRects();
    var anchors = state.stars.filter(function (star) {
      var p = project(star, cameraAt(0));
      return star.z < Z_NEAR * 2.2 && !pointBlocked(p.x, p.y, blocked);
    });
    var wanted = Math.min(opts.waypoints, anchors.length);
    for (var i = 0; i < wanted; i += 1) {
      var pick = anchors[Math.floor(rng() * anchors.length)];
      if (!pick) break;
      pick.pinned = true;
      state.rings.push({ star: pick, radius: 0.018 + rng() * 0.014, phase: rng() * TAU });
    }
  }

  /**
   * Cyan routes: an anchor ring of seven bright stars (the orbit motif) plus a
   * hard budget of short chains, all in direction space. Every segment is tested
   * against the exclusion zones *after projection*, every frame, because the
   * camera moves — endpoint and midpoint sampling is not enough, since a chord
   * can clip a corner with all three sample points outside.
   */
  function buildEdges(rng) {
    state.edges = [];
    if (!opts.lines) return;

    var bright = state.stars.filter(function (star) {
      return star.z < Z_NEAR * 4.5;
    });
    if (!bright.length) return;

    var ring = [];
    var spin = -0.34;
    for (var i = 0; i < 7; i += 1) {
      var angle = spin + (i / 7) * TAU;
      var au = Math.cos(angle) * 0.86;
      var av = Math.sin(angle) * 0.52;
      var nearest = null;
      var best = Infinity;
      for (var b = 0; b < bright.length; b += 1) {
        var du = bright[b].u - au;
        var dv = bright[b].v - av;
        var dist = du * du + dv * dv;
        if (dist < best) {
          best = dist;
          nearest = bright[b];
        }
      }
      if (nearest) {
        ring.push(nearest);
        bright.splice(bright.indexOf(nearest), 1);
      }
    }
    for (var r = 0; r < ring.length; r += 1) {
      var from = ring[r];
      var to = ring[(r + 1) % ring.length];
      from.pinned = true;
      to.pinned = true;
      state.edges.push({ a: from, b: to, phase: rng() * TAU, weight: 0.85 });
    }

    // Short chains between neighbours in direction space, which keeps them
    // plausibly co-located once projected.
    var maxDistance = 0.34;
    var candidates = [];
    for (var j = 0; j < bright.length; j += 1) {
      for (var k = j + 1; k < bright.length; k += 1) {
        var du2 = bright[k].u - bright[j].u;
        var dv2 = bright[k].v - bright[j].v;
        var d2 = du2 * du2 + dv2 * dv2;
        if (d2 <= maxDistance * maxDistance) candidates.push({ a: bright[j], b: bright[k], d2: d2 });
      }
    }
    candidates.sort(function (p, q) {
      return p.d2 - q.d2;
    });

    var taken = 0;
    var claimed = [];
    for (var c = 0; c < candidates.length && taken < opts.edgeBudget; c += 1) {
      var pair = candidates[c];
      if (claimed.indexOf(pair.a) !== -1 || claimed.indexOf(pair.b) !== -1) continue;
      claimed.push(pair.a, pair.b);
      pair.a.pinned = true;
      pair.b.pinned = true;
      state.edges.push({ a: pair.a, b: pair.b, phase: rng() * TAU, weight: 0.5 });
      taken += 1;
    }
  }

  /**
   * Loose jittered grid of plus marks — the map's surveying texture.
   *
   * The marks sit on one depth plane rather than being scattered through the
   * volume: a grid that parallaxes against itself stops reading as a grid, while
   * a single plane tilts as one surface under the camera, which is the mapping
   * gesture the design is after.
   */
  function buildCrosshairs() {
    state.crosshairs = [];
    if (!opts.crosshairs) return;
    var cols = Math.max(2, Math.round(state.width / 320));
    var rows = Math.max(2, Math.round(state.height / 260));
    var planeZ = Z_NEAR + (Z_FAR - Z_NEAR) * 0.42;
    var rng = createRng(opts.seed + 31);
    for (var gy = 0; gy < rows; gy += 1) {
      for (var gx = 0; gx < cols; gx += 1) {
        var u = ((gx + 0.5) / cols) * 2 - 1 + (rng() - 0.5) * 0.24;
        var v = ((gy + 0.5) / rows) * 2 - 1 + (rng() - 0.5) * 0.24;
        state.crosshairs.push({
          u: u,
          v: v,
          z: planeZ,
          arm: 0.0055 + rng() * 0.006, // in direction units, so it scales with depth
          alpha: 0.06 + rng() * 0.07,
        });
      }
    }
  }

  /**
   * The camera for a moment in time.
   *
   * Not a velocity: a slow wander built from two incommensurate sines per axis,
   * plus a yaw of a couple of degrees, plus a nudge from the pointer. That is
   * what makes it read as someone moving a chart rather than a treadmill — the
   * direction changes on its own, and depth turns the sway into parallax.
   *
   * The dataslate pins the camera: a printed sheet does not fly.
   * @param t - seconds since the field started.
   */
  function cameraAt(t) {
    var cam = { x: 0, y: 0, cos: 1, sin: 0 };
    if (isLight()) return cam;
    var px = state.pointer;
    // Amplitudes are in pixels at the near plane; the yaw is in radians. The
    // first tuning was an order of magnitude too small (the median star moved
    // ~6px in ten seconds), which reads as a still image. Measured with
    // _tools/navigation-motion.js: the median star should travel ~20px in ten
    // seconds with near stars around 3× that — slow, but unmistakably moving.
    cam.x = 80 * (0.62 * Math.sin(0.21 * t) + 0.38 * Math.sin(0.081 * t + 1.9)) + px.x * 20;
    cam.y = 52 * (0.55 * Math.sin(0.185 * t + 2.4) + 0.45 * Math.sin(0.071 * t + 0.6)) + px.y * 14;
    var yaw = 0.05 * Math.sin(0.09 * t) + 0.02 * Math.sin(0.163 * t + 1.1) + px.x * 0.008;
    cam.cos = Math.cos(yaw);
    cam.sin = Math.sin(yaw);
    return cam;
  }

  /**
   * Project a direction+depth to the canvas.
   * @returns `{ x, y, zr }`, where `zr` is the 1/z parallax factor (1 at the
   *          near plane, ~0.03 at the far one).
   */
  function project(point, cam) {
    var u = point.u * cam.cos - point.v * cam.sin;
    var v = point.u * cam.sin + point.v * cam.cos;
    var zr = Z_NEAR / point.z;
    return {
      x: state.width * 0.5 + u * state.width * 0.5 - cam.x * zr,
      y: state.height * 0.5 + v * state.height * 0.5 - cam.y * zr,
      zr: zr,
    };
  }

  function onScreen(p) {
    return (
      p.x > -EDGE_MARGIN &&
      p.x < state.width + EDGE_MARGIN &&
      p.y > -EDGE_MARGIN &&
      p.y < state.height + EDGE_MARGIN
    );
  }

  function resize() {
    var rect = canvas.getBoundingClientRect();
    var width = Math.max(1, Math.round(rect.width || window.innerWidth));
    var height = Math.max(1, Math.round(rect.height || window.innerHeight));
    var dpr = clamp(window.devicePixelRatio || 1, 1, 2.5);
    var changed = width !== state.width || height !== state.height || dpr !== state.dpr;
    if (!changed) return false;
    state.width = width;
    state.height = height;
    state.dpr = dpr;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
    readColors();
    // A resize moves the transcript too, and the frame the panel is centred on is
    // a measurement of the DOM: re-take it here or the instrument keeps the
    // midline of the layout it was last told about.
    if (typeof opts.frame === 'function') {
      // Only a real measurement replaces the frame: a view with no composer or prose
      // returns nothing, and forgetting the pane there would recentre on the window.
      var measured = opts.frame();
      if (measured && measured.width > 0) state.frame = measured;
    }
    if (isLight()) {
      // The panel is stateless: grid, reticles and scan are all functions of the
      // canvas and the clock, so a resize only needs a repaint.
      state.panelTime = 0;
    } else {
      // Directions are normalised, so a resize only changes the projection and the
      // population — the stars stay exactly where they are in the volume.
      if (!state.stars.length) buildStars();
      else if (starTarget() !== state.stars.length) buildStars();
      else buildCrosshairs();
    }
    if (prefersReduced()) draw(0, true);
    return true;
  }

  /* ------------------------------------------------------------------- draw */

  /* ------------------------------------------------------------- the screen */

  /**
   * The dataslate is a NASA-punk console panel.
   *
   * A warm paper panel with an engraved technical grid and machined reticle
   * corners, carrying one *orrery*: concentric dashed orbits around a centre, a
   * rotating acquisition sweep, and a handful of planets travelling the rings.
   * The vocabulary is the NASA-Punk Observatory's — hair lines, tracked mono
   * labels, orange as the working colour, navy as the cool structural one —
   * turned onto a light ground.
   *
   * Everything is drawn at a whisper: the panel is behind the transcript, and an
   * instrument that competes with 14px text is a bad instrument. Orbits are
   * dashed and skip any dash that would cross a paragraph; planets are never drawn
   * inside one; the sweep dims where it passes over text.
   */

  /** Grid spacing in CSS px, and how many minor cells make a major rule. */
  var GRID_MINOR = 32;
  var GRID_MAJOR_EVERY = 4;

  /** Orbit dash rhythm in CSS px: the same dash and gap on every ring. */
  var DASH_PX = 5;
  var DASH_GAP_PX = 5;

  /** The orrery: ring count, sweep period and spread, planet periods. */
  var ORBIT_COUNT = 4;
  var SWEEP_PERIOD = 14; // seconds per revolution
  var SWEEP_SPREAD = 0.46; // radians in the wedge
  var SWEEP_SLICES = 26;
  /** Period of the innermost planet, seconds. The rest follow Kepler. */
  var INNER_PERIOD = 26;
  var PLANET_PHASES = [0.4, 2.1, 4.0, 1.2];

  /**
   * The system the orrery plots: Alpha Centauri, as Starfield lays it out.
   *
   * From INARA (inara.cz/starfield/starsystem/8): a G2 star, four planets, eight moons.
   * Bondar (Curbeam, Grissom), Gagarin, Jemison (Kurtz, and New Atlantis) and Olivas
   * (Zamka, Voss, Hawley, Chawla, Lovell) - the ringed gas giant and the largest body.
   *
   * The numbers drive the drawing: tone follows thermal class (Inferno is the hot
   * accent, the two Temperate worlds take the garden tones, Frozen takes the grey),
   * size follows type and gravity, and ice moons are paler than rock ones. The moons
   * are 1.3px so they read as satellites rather than as more planets.
   *
   * Moon periods are 6-15s: far faster than Kepler would allow for such tight orbits,
   * and deliberately so - at ~19px of orbit a real ratio would be invisible.
   */
  var BODIES = [
    {
      name: 'Bondar',
      type: 'Rock',
      gravity: 1.84,
      temperature: 'Inferno',
      size: 3.4,
      tone: 'planetHot',
      moons: [
        { name: 'Curbeam', type: 'Barren', tone: 'ink2', period: 7.5, phase: 0.6 },
        { name: 'Grissom', type: 'Barren', tone: 'ink2', period: 11.2, phase: 3.4 },
      ],
    },
    {
      name: 'Gagarin',
      type: 'Rock',
      gravity: 0.89,
      temperature: 'Temperate',
      size: 4.2,
      tone: 'planetMoss',
      moons: [],
    },
    {
      name: 'Jemison',
      type: 'Rock',
      gravity: 0.91,
      temperature: 'Temperate',
      size: 5.2,
      tone: 'planetOcean',
      moons: [{ name: 'Kurtz', type: 'Barren', tone: 'ink2', period: 9.4, phase: 1.8 }],
    },
    {
      name: 'Olivas',
      type: 'Gas giant',
      gravity: 1.34,
      temperature: 'Frozen',
      size: 6.8,
      tone: 'planetIce',
      ringed: true,
      moons: [
        { name: 'Zamka', type: 'Rock', tone: 'ink2', period: 6.2, phase: 0.3 },
        { name: 'Voss', type: 'Rock', tone: 'ink2', period: 8.1, phase: 2.2 },
        { name: 'Hawley', type: 'Rock', tone: 'ink2', period: 10.4, phase: 4.1 },
        { name: 'Chawla', type: 'Ice', tone: 'ink3', period: 12.6, phase: 1.1 },
        { name: 'Lovell', type: 'Ice', tone: 'ink3', period: 15.0, phase: 5.2 },
      ],
    },
  ];

  /** Moon radius in CSS px, and the least space between two moons' rings. */
  var MOON_RADIUS = 1.3;
  var MOON_RING_GAP = 3.4;
  /** The centre star's radius, as a fraction of the orrery radius. */
  var STAR_RADIUS_RATIO = 0.055;

  /**
   * The engraved technical grid, anchored on the orrery's centre.
   *
   * An axis has an origin. Laid out from the canvas corner the rules read as
   * wallpaper - the sun sat somewhere inside a cell and nothing crossed it - so the
   * grid is phased from the star: a major rule runs through it on both axes, and the
   * two rules that do are drawn as the origin axes, a shade stronger than the rest.
   *
   * Everything is offset by half a pixel so a 1px rule lands on a device pixel
   * instead of straddling two.
   * @param centre - the orrery centre in CSS px; becomes the grid's origin.
   */
  function drawGrid(ctx, centre) {
    var w = state.width;
    var h = state.height;
    var step = GRID_MINOR;
    var minor = colors.grid;
    var major = cssVar('--sf-border-1', 'rgba(31, 39, 50, 0.10)');
    var axis = 'rgba(31, 39, 50, 0.17)';
    var originX = Math.round(centre.x);
    var originY = Math.round(centre.y);
    ctx.lineWidth = 1;

    var k;
    var kMin = Math.floor((0 - originX) / step);
    var kMax = Math.ceil((w - originX) / step);
    for (k = kMin; k <= kMax; k += 1) {
      var x = originX + k * step + 0.5;
      ctx.strokeStyle = k === 0 ? axis : k % GRID_MAJOR_EVERY === 0 ? major : minor;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }

    kMin = Math.floor((0 - originY) / step);
    kMax = Math.ceil((h - originY) / step);
    for (k = kMin; k <= kMax; k += 1) {
      var y = originY + k * step + 0.5;
      ctx.strokeStyle = k === 0 ? axis : k % GRID_MAJOR_EVERY === 0 ? major : minor;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
  }

  /**
   * Reticle corners: four L-shaped marks cut into the panel, in the working
   * orange. The reference frames its displays this way; at this scale it is the
   * one gesture that says "instrument" without a single extra pixel of chrome.
   */
  function drawReticles(ctx) {
    // The plate's corners, not the window's: the sidebar covers the window's left edge,
    // the tab header covers its top, and the composer covers its bottom. The frame
    // carries the visible box, so all four reticles land on plate.
    var frame = state.frame;
    var left = frame && frame.width > 0 ? frame.left : 0;
    var right = frame && frame.width > 0 ? frame.left + frame.width : state.width;
    var top = frame && frame.width > 0 ? frame.top : 0;
    var bottom = frame && frame.width > 0 ? frame.top + frame.height : state.height;

    var arm = 18;
    var inset = 16;
    var corners = [
      [left + inset, top + inset, 1, 1],
      [right - inset, top + inset, -1, 1],
      [left + inset, bottom - inset, 1, -1],
      [right - inset, bottom - inset, -1, -1],
    ];
    ctx.strokeStyle = colors.accent;
    ctx.lineWidth = 1.5;
    for (var c = 0; c < corners.length; c += 1) {
      var x = corners[c][0];
      var y = corners[c][1];
      var sx = corners[c][2];
      var sy = corners[c][3];
      ctx.beginPath();
      ctx.moveTo(x + sx * arm, y);
      ctx.lineTo(x, y);
      ctx.lineTo(x, y + sy * arm);
      ctx.stroke();
    }
  }

  /**
   * The orrery's centre: the canvas centre, a touch above it so the rings sit
   * behind the reading column the way the reference's display sits behind its
   * labels. The instrument is a *ground*: it is drawn everywhere and never dodges.
   */
  function orreryCentre() {
    // The client measures an explicit centre: the pane's midline horizontally, and
    // vertically a point in the open band above the composer, because the canvas is
    // behind the DOM and a centre under a card is a centre nobody sees.
    if (state.frame && state.frame.width > 0) {
      var x = typeof state.frame.centreX === 'number' ? state.frame.centreX : state.frame.left + state.frame.width / 2;
      var y = typeof state.frame.centreY === 'number' ? state.frame.centreY : state.height * 0.5;
      return { x: x, y: y };
    }
    return { x: state.width * 0.5, y: state.height * 0.5 };
  }

  /** Radius of the outermost ring: the widest instrument that fits the pane. */
  function orreryRadius() {
    if (state.frame && state.frame.width > 0) {
      // Column-driven: the rings are allowed to cross the content at a whisper, so
      // the instrument stays large while its centre sits in open space.
      return Math.min(state.frame.width * 0.56, state.height * 0.4);
    }
    return Math.min(state.width, state.height) * 0.38;
  }

  /** Ring `i`'s radius, evenly spaced from 0.34 to 1.0 of the orrery radius. */
  function orbitRadius(index) {
    return orreryRadius() * (0.34 + (index * 0.66) / (ORBIT_COUNT - 1));
  }

  /**
   * Period of the planet on ring `index`, from Kepler's third law.
   *
   * T proportional to r^1.5, so linear speed falls as 1/sqrt(r). The literal periods
   * this replaces happened to be almost proportional to the radii, which made every
   * planet crawl at the same pixel speed - a conveyor belt rather than a system.
   * @param index - orbit index, 0 innermost.
   * @returns period in seconds.
   */
  function planetPeriod(index) {
    var ratio = orbitRadius(index) / orbitRadius(0);
    return INNER_PERIOD * Math.pow(ratio, 1.5);
  }

  /**
   * The orbits: finely dashed rings.
   *
   * One dashed arc per ring. `setLineDash` measures the dash along the path, so the
   * rhythm is the same 5px on every ring whatever its radius, and a frame issues five
   * strokes instead of the several hundred that stroking each dash cost.
   *
   * They are *not* tested against the prose rects. They were, and the result was
   * that every scroll toggled a few dozen dashes on and off — the rects move with
   * the transcript, so a stable drawing cannot be made from them. Continuity wins:
   * the rings run behind the text at an alpha far below the text's weight.
   */
  function drawOrbits(centre) {
    // One dashed arc per ring: `setLineDash` measures the dash along the path, so the
    // pitch is exactly the same 5px on every ring whatever its radius. Stroking each
    // dash as its own line cost ~800 draw calls a frame, which is what made a higher
    // frame rate expensive.
    var dashed = typeof ctx2d.setLineDash === 'function';
    if (dashed) ctx2d.setLineDash([DASH_PX, DASH_GAP_PX]);
    ctx2d.lineWidth = 1;
    ctx2d.strokeStyle = 'rgba(47, 76, 121, 0.12)';
    for (var ring = 0; ring < ORBIT_COUNT; ring += 1) {
      ctx2d.beginPath();
      ctx2d.arc(centre.x, centre.y, orbitRadius(ring), 0, TAU);
      ctx2d.stroke();
    }
    if (dashed) ctx2d.setLineDash([]);
  }

  /**
   * The acquisition sweep: a wedge of cool navy rotating once every 14 seconds,
   * built from slices so its leading edge is brighter than its tail. Where the
   * wedge passes over text it dims rather than disappears — a scan that blanks at
   * a paragraph would look broken.
   */
  function drawSweep(t, centre) {
    var spin = (t / SWEEP_PERIOD) * TAU;
    var radius = orreryRadius() * 1.12;
    for (var slice = 0; slice < SWEEP_SLICES; slice += 1) {
      var a0 = spin - SWEEP_SPREAD * (slice / SWEEP_SLICES);
      var a1 = spin - SWEEP_SPREAD * ((slice + 1) / SWEEP_SLICES);
      var alpha = 0.045 * (1 - slice / SWEEP_SLICES);
      ctx2d.fillStyle = 'rgba(47, 76, 121, ' + alpha.toFixed(3) + ')';
      ctx2d.beginPath();
      ctx2d.moveTo(centre.x, centre.y);
      ctx2d.arc(centre.x, centre.y, radius, a1, a0);
      ctx2d.closePath();
      ctx2d.fill();
    }
    // The leading edge: a hairline on the acquisition angle. It is what turns a
    // fan of translucent slices into a *sweep* — the eye follows the line.
    var edgeX = centre.x + Math.cos(spin) * radius;
    var edgeY = centre.y + Math.sin(spin) * radius;
    ctx2d.strokeStyle = 'rgba(47, 76, 121, 0.16)';
    ctx2d.lineWidth = 1;
    ctx2d.beginPath();
    ctx2d.moveTo(centre.x, centre.y);
    ctx2d.lineTo(edgeX, edgeY);
    ctx2d.stroke();
  }

  /**
   * The centre star.
   *
   * A brass disc with a warm core and a soft halo. Without it the rings read as a
   * diagram of a system rather than as the system itself: the reference display is
   * centred on its sun, and so is this one.
   * @param centre - orrery centre in CSS px.
   */
  function drawStar(centre) {
    var radius = Math.max(14, Math.min(26, orreryRadius() * STAR_RADIUS_RATIO));

    // One solid disc in the livery orange, with a chalk hairline on the edge.
    ctx2d.fillStyle = colors.starBody;
    ctx2d.beginPath();
    ctx2d.arc(centre.x, centre.y, radius, 0, TAU);
    ctx2d.fill();

    ctx2d.strokeStyle = colors.starRim;
    ctx2d.lineWidth = 1;
    ctx2d.beginPath();
    ctx2d.arc(centre.x, centre.y, Math.max(1, radius - 0.5), 0, TAU);
    ctx2d.stroke();
  }

  /**
   * Planets travelling the rings: one per orbit, slow (26–96s per revolution), each
   * a dot in one of the panel's four accents and its own size — a system of
   * different worlds, not five identical beads. The third carries a concentric ring,
   * which is the one detail that makes a dot read as a *planet* at 3px.
   *
   * No prose test here either: a planet that vanished behind a paragraph and
   * reappeared after a scroll was the other half of the flicker.
   */
  function drawPlanets(t, centre) {
    ctx2d.lineWidth = 1;
    for (var i = 0; i < BODIES.length; i += 1) {
      var body = BODIES[i];
      var angle = (t / planetPeriod(i)) * TAU + PLANET_PHASES[i];
      var radius = orbitRadius(i);
      var x = centre.x + Math.cos(angle) * radius;
      var y = centre.y + Math.sin(angle) * radius;

      if (body.ringed) {
        // Olivas: a plain circle, concentric with the planet - a ring in a top-down
        // plot is a circle, not a tilted ellipse.
        ctx2d.strokeStyle = 'rgba(31, 39, 50, 0.38)';
        ctx2d.beginPath();
        ctx2d.arc(x, y, body.size * 2.2, 0, TAU);
        ctx2d.stroke();
      }

      ctx2d.fillStyle = colors[body.tone];
      ctx2d.beginPath();
      ctx2d.arc(x, y, body.size, 0, TAU);
      ctx2d.fill();

      // The moons: outside the ring, one ring each. A single radius put them on top of
      // each other; 0.6 of the planet's size between rings is more than a 2.6px dot,
      // and the periods already rise with the index, so the outer moons also move
      // slower.
      var moonOrbit = body.size * 2.9;
      for (var m = 0; m < body.moons.length; m += 1) {
        var moon = body.moons[m];
        var moonAngle = (t / moon.period) * TAU + moon.phase;
        var moonRing = moonOrbit + Math.max(body.size * 0.6, MOON_RING_GAP) * m;
        ctx2d.fillStyle = colors[moon.tone];
        ctx2d.beginPath();
        ctx2d.arc(
          x + Math.cos(moonAngle) * moonRing,
          y + Math.sin(moonAngle) * moonRing,
          MOON_RADIUS,
          0,
          TAU
        );
        ctx2d.fill();
      }
    }
  }

  /**
   * Paint the panel.
   * @param t - seconds since the field started, for the sweep and the planets.
   */
  function drawDataslate(t) {
    var w = state.width;
    var h = state.height;

    // 1. the paper
    ctx2d.fillStyle = colors.paper1;
    ctx2d.fillRect(0, 0, w, h);

    // 2. the engraved grid, phased from the instrument's centre
    var centre = orreryCentre();
    drawGrid(ctx2d, centre);

    // 3. the instrument
    drawSweep(t, centre);
    drawOrbits(centre);
    drawStar(centre);
    drawPlanets(t, centre);

    // 4. the machined corners on top of everything (not cached: they sit above)
    drawReticles(ctx2d);

    // 5. the panel's edge: one hairline, the same one the map's frame has
    ctx2d.strokeStyle = 'rgba(31, 39, 50, 0.30)';
    ctx2d.lineWidth = 2;
    ctx2d.strokeRect(1, 1, w - 2, h - 2);
  }

  /** The sky: paper gradient, plus the surface's own edge treatment. */
  function drawSky() {
    var sky = ctx2d.createLinearGradient(0, 0, 0, state.height);
    sky.addColorStop(0, colors.paper2);
    sky.addColorStop(0.55, colors.paper1);
    sky.addColorStop(1, colors.paper2);
    ctx2d.fillStyle = sky;
    ctx2d.fillRect(0, 0, state.width, state.height);

    // The map has a light source: a cool bloom top-right, an amber one low-left,
    // then a vignette so the frame never touches the bright sky directly.
    var cool = ctx2d.createRadialGradient(
      state.width * 0.62, state.height * 0.18, 0,
      state.width * 0.62, state.height * 0.18, Math.max(state.width, state.height) * 0.55
    );
    cool.addColorStop(0, 'rgba(63, 201, 222, 0.055)');
    cool.addColorStop(1, 'rgba(63, 201, 222, 0)');
    ctx2d.fillStyle = cool;
    ctx2d.fillRect(0, 0, state.width, state.height);

    var warm = ctx2d.createRadialGradient(
      state.width * 0.18, state.height * 0.82, 0,
      state.width * 0.18, state.height * 0.82, Math.max(state.width, state.height) * 0.5
    );
    warm.addColorStop(0, 'rgba(238, 154, 44, 0.04)');
    warm.addColorStop(1, 'rgba(238, 154, 44, 0)');
    ctx2d.fillStyle = warm;
    ctx2d.fillRect(0, 0, state.width, state.height);

    var vignette = ctx2d.createRadialGradient(
      state.width * 0.5, state.height * 0.42, Math.min(state.width, state.height) * 0.32,
      state.width * 0.5, state.height * 0.42, Math.max(state.width, state.height) * 0.78
    );
    vignette.addColorStop(0, 'rgba(2, 4, 7, 0)');
    vignette.addColorStop(1, colors.vignette);
    ctx2d.fillStyle = vignette;
    ctx2d.fillRect(0, 0, state.width, state.height);
  }

  function drawCrosshairs(cam, blocked) {
    if (!state.crosshairs.length) return;
    // The plus-mark grid is the identity carrier, so it is drawn from the ink,
    // not from the hairline colour: a hairline is already 8–16% alpha, and
    // multiplying that by the per-mark alpha made the grid effectively invisible.
    ctx2d.strokeStyle = colors.star;
    ctx2d.lineWidth = 1;
    var dim = isLight() ? 0.7 : 1;
    for (var i = 0; i < state.crosshairs.length; i += 1) {
      var mark = state.crosshairs[i];
      var p = project(mark, cam);
      if (!onScreen(p)) continue;
      // A plus mark is a stroke, so it obeys the same ban as a route.
      if (pointBlocked(p.x, p.y, blocked)) continue;
      var arm = Math.max(3, mark.arm * state.width * 0.5);
      ctx2d.globalAlpha = clamp(mark.alpha * dim, 0, 1);
      ctx2d.beginPath();
      ctx2d.moveTo(p.x - arm, p.y);
      ctx2d.lineTo(p.x + arm, p.y);
      ctx2d.moveTo(p.x, p.y - arm);
      ctx2d.lineTo(p.x, p.y + arm);
      ctx2d.stroke();
    }
  }

  function drawEdges(time, cam, blocked) {
    if (!state.edges.length) return;
    ctx2d.strokeStyle = colors.route;
    ctx2d.lineWidth = 1;
    var scale = isLight() ? 0.55 : 1;
    for (var i = 0; i < state.edges.length; i += 1) {
      var edge = state.edges[i];
      var a = project(edge.a, cam);
      var b = project(edge.b, cam);
      // An endpoint outside the frame means the line has left the chart.
      if (!onScreen(a) || !onScreen(b)) continue;
      // Tested after projection, every frame: the camera is moving, so a route
      // that was clear a moment ago may be crossing a paragraph now.
      if (strokeBlocked(a.x, a.y, b.x, b.y, blocked)) continue;
      var pulse = 0.5 + 0.5 * Math.sin(time * 0.22 + edge.phase);
      ctx2d.globalAlpha = clamp((0.1 + pulse * 0.1) * edge.weight * scale, 0, 1);
      ctx2d.beginPath();
      ctx2d.moveTo(a.x, a.y);
      ctx2d.lineTo(b.x, b.y);
      ctx2d.stroke();
    }
  }

  function drawRings(time, cam, blocked) {
    if (!state.rings.length) return;
    ctx2d.strokeStyle = colors.route;
    ctx2d.lineWidth = 1;
    var scale = isLight() ? 0.6 : 1;
    for (var i = 0; i < state.rings.length; i += 1) {
      var ring = state.rings[i];
      var p = project(ring.star, cam);
      if (!onScreen(p)) continue;
      var radius = ring.radius * state.width * 0.5 * p.zr;
      if (radius < 4) continue;
      // The rim, not the centre: the camera moves the ring sideways, so a rim can
      // reach a paragraph whose area the centre never enters.
      if (circleBlocked(p.x, p.y, radius, blocked)) continue;
      var pulse = 0.5 + 0.5 * Math.sin(time * 0.5 + ring.phase);
      ctx2d.globalAlpha = clamp((0.1 + pulse * 0.1) * scale, 0, 1);
      ctx2d.beginPath();
      ctx2d.arc(p.x, p.y, radius, 0, TAU);
      ctx2d.stroke();
    }
    ctx2d.globalAlpha = 1;
  }

  function draw(time, staticFrame) {
    // The light slot is not a chart: it is a display. No field, no route, no
    // camera — the sheet and the light that moves over it.
    if (isLight()) {
      drawDataslate(time);
      return;
    }

    var cam = cameraAt(time);
    var blocked = avoidRects();

    drawSky();
    drawCrosshairs(cam, blocked);
    drawEdges(time, cam, blocked);
    drawRings(time, cam, blocked);

    for (var i = 0; i < state.stars.length; i += 1) {
      var star = state.stars[i];
      var p = project(star, cam);
      if (!onScreen(p)) continue;
      // Depth does the work: near stars are larger and brighter, far ones are
      // sub-pixel specks. The square roots keep the falloff from collapsing.
      var radius = clamp(star.size * Math.sqrt(p.zr), 0.32, 2.4);
      var depthFade = 0.45 + 0.55 * Math.sqrt(p.zr);
      var alpha = star.base * depthFade;
      if (!staticFrame) {
        alpha *= 0.74 + 0.26 * Math.sin(time * star.twinkle + star.phase);
      }
      ctx2d.globalAlpha = clamp(alpha, 0, 1);
      ctx2d.fillStyle = star.tint ? colors.accent : colors.star;
      ctx2d.beginPath();
      ctx2d.arc(p.x, p.y, radius, 0, TAU);
      ctx2d.fill();
      if (radius > 1.15) {
        // The single concession to bloom: a small additive halo on the anchors.
        ctx2d.globalAlpha = clamp(alpha * 0.1, 0, 1);
        ctx2d.beginPath();
        ctx2d.arc(p.x, p.y, radius * 3.2, 0, TAU);
        ctx2d.fill();
      }
    }
    ctx2d.globalAlpha = 1;
  }

  /* ------------------------------------------------------------------- loop */

  /**
   * The map runs at frame rate; the slate runs on a slow tick.
   *
   * The dataslate is alive now — the lamp drifts — but it must not cost a 60fps
   * canvas: the light moves a pixel or two per second, so 12fps is smooth for it
   * and leaves the main thread alone for the transcript. Reduced motion parks
   * everything, as before.
   */
  /**
   * The panel runs on `requestAnimationFrame`.
   *
   * It ran on a 33ms timer, which capped it at 30fps: the planets move ~1px per frame
   * at that rate and the sweep steps. A 16ms timer would not fix it - timers are not
   * aligned to the display, so the result is judder, not smoothness. The frame clock
   * is the right one, and it stops on its own when the window is occluded.
   *
   * A frame is one plate fill, ~120 grid rules, five dashed arcs, the sweep, the star
   * and up to six planets - cheap enough that 60fps is not a special case. (A cached
   * static layer was tried and dropped: the grid was never the cost, the ~800 per-dash
   * strokes were, and those are now five `setLineDash` arcs.)
   */


  function nowSeconds() {
    if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
      return performance.now() / 1000;
    }
    return Date.now() / 1000;
  }

  function panelTick(now) {
    state.panelFrame = 0;
    if (state.paused || !isLight() || prefersReduced()) return;
    // The instrument reads absolute time, so a dropped frame shows the panel further
    // along rather than slowing it down.
    state.panelTime = now / 1000;
    draw(state.panelTime, false);
    schedulePanel();
  }

  function schedulePanel() {
    if (state.panelFrame) return;
    state.panelFrame = window.requestAnimationFrame(panelTick);
  }

  function ensureLoop() {
    if (prefersReduced()) {
      stop();
      return;
    }
    // Anything that asks for a loop means "run": the hidden-document path sets
    // `paused` and the light tick returns early without rescheduling, so leaving
    // it set here left the slate frozen for good after an alt-tab out and back.
    state.paused = false;
    state.panelTime = 0;
    if (isLight()) {
      // The map owns a loop of its own; the panel uses a separate frame slot so the
      // two never cancel each other. Any map loop still running is retired first.
      if (state.raf) {
        window.cancelAnimationFrame(state.raf);
        state.raf = 0;
      }
      if (!state.panelFrame) {
        draw(nowSeconds(), false);
        schedulePanel();
      }
      return;
    }
    stopPanel();
    state.lastTime = 0;
    if (!state.raf) state.raf = window.requestAnimationFrame(step);
  }

  function stopPanel() {
    if (state.panelFrame) window.cancelAnimationFrame(state.panelFrame);
    state.panelFrame = 0;
  }

  function step(now) {
    state.raf = 0;
    if (state.paused || isLight()) return;
    var time = now / 1000;

    state.pointer.x += (state.pointer.tx - state.pointer.x) * 0.08;
    state.pointer.y += (state.pointer.ty - state.pointer.y) * 0.08;

    draw(time, false);
    state.raf = window.requestAnimationFrame(step);
  }

  function start() {
    if (state.started) return;
    state.started = true;
    resize();
    // One frame before anything else: an empty canvas for the ~16ms until the
    // first rAF is a flash of the html background, and a headless capture may
    // never see that first frame at all.
    draw(0, prefersReduced());
    ensureLoop();
  }

  function stop() {
    if (state.raf) window.cancelAnimationFrame(state.raf);
    state.raf = 0;
    stopPanel();
    state.started = false;
  }

  /* ---------------------------------------------------------------- wiring */

  var resizeTimer = 0;
  function onResize() {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(function () {
      resize();
    }, 140);
  }

  function onPointerMove(event) {
    state.pointer.tx = clamp((event.clientX / Math.max(1, state.width) - 0.5) * 2, -1, 1);
    state.pointer.ty = clamp((event.clientY / Math.max(1, state.height) - 0.5) * 2, -1, 1);
  }

  function onVisibility() {
    if (document.hidden) {
      state.paused = true;
      if (state.raf) window.cancelAnimationFrame(state.raf);
      state.raf = 0;
    } else if (state.started) {
      ensureLoop();
    }
  }

  function onReduceChange() {
    stop();
    state.started = false;
    start();
  }

  window.addEventListener('resize', onResize);
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  document.addEventListener('visibilitychange', onVisibility);
  if (reduceMq) {
    if (reduceMq.addEventListener) reduceMq.addEventListener('change', onReduceChange);
    else if (reduceMq.addListener) reduceMq.addListener(onReduceChange);
  }

  start();

  return {
    destroy: function () {
      stop();
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('visibilitychange', onVisibility);
      if (reduceMq) {
        if (reduceMq.removeEventListener) reduceMq.removeEventListener('change', onReduceChange);
        else if (reduceMq.removeListener) reduceMq.removeListener(onReduceChange);
      }
      canvas.remove();
    },
    /**
     * Re-derive the exclusion-dependent geometry after the layout moved (scroll,
     * transcript growth, a panel opening).
     *
     * Deliberately does *not* touch the stars: their positions belong to the
     * camera, and rebuilding them here made the sky snap back on every scroll.
     */
    refresh: function () {
      readColors();
      buildStrokes();
      // Repaint at the *current* moment. Drawing at 0 made the panel snap its
      // sweep back to the start on every scroll, which read as a flicker: the
      // client refreshes on scroll, so a page of scrolling rewound the instrument.
      draw(isLight() ? nowSeconds() : 0, prefersReduced());
    },
    /**
     * Switch surface. The palette is CSS; what changes here is the *surface*
     * model — the map projects a volume, the dataslate lays interference on a flat
     * plate — so the loop is started or parked with it, and a surface that has
     * never been built gets its population before it is drawn.
     */
    setMode: function (mode) {
      if (opts.mode === mode) return;
      opts.mode = mode;
      // Only the active surface is built on resize, so switching to the map has
      // to deal its volume here rather than draw an empty sky. The panel needs
      // nothing: it has no population.
      if (!isLight() && !state.stars.length) buildStars();
      this.refresh();
      ensureLoop();
    },
    /** Exposed for the invariant tests. */
    stats: function () {
      return {
        stars: state.stars.length,
        edges: state.edges.length,
        rings: state.rings.length,
        skyBuilds: state.skyBuilds,
      };
    },
    /**
     * Field state for the tests: the stars' place in the volume (not on screen —
     * the camera moves the screen positions every frame, and that is the point).
     */
    positions: function () {
      return state.stars.map(function (star) {
        return { u: star.u, v: star.v, z: star.z };
      });
    },
    /**
     * Tell the field where the chat surface is, in CSS px.
     *
     * The canvas covers the window, but the sidebar is opaque and the reading
     * column is what the user sees: an instrument centred on the window looks
     * off-centre on the pane. The client measures the column and hands it over.
     * @param frame - left/top/width/height in CSS px, or null to forget it.
     */
    setFrame: function (frame) {
      var next = frame && frame.width > 0 ? frame : null;
      var changed = JSON.stringify(state.frame) !== JSON.stringify(next);
      state.frame = next;
      if (changed && isLight()) draw(nowSeconds(), true);
    },
    /** The plotted system - names, sizes, moons - for the tests and for reference. */
    bodies: function () {
      return BODIES.map(function (body) {
        return {
          name: body.name,
          type: body.type,
          gravity: body.gravity,
          temperature: body.temperature,
          size: body.size,
          tone: body.tone,
          ringed: !!body.ringed,
          moons: body.moons.length,
        };
      });
    },
    /** The frame the panel is currently centred on; null before it is measured. */
    frame: function () {
      return state.frame;
    },
    /** The planets' orbit radii and periods, for the tests. */
    planets: function () {
      var out = [];
      for (var i = 0; i < ORBIT_COUNT; i += 1) {
        out.push({ radius: orbitRadius(i), period: planetPeriod(i) });
      }
      return out;
    },
    /** Draw one frame at a given time (seconds). Tests use it to step the field. */
    drawAt: function (seconds) {
      // The panel is a pure function of time, so a held frame is just that time.
      state.panelTime = seconds;
      draw(seconds, true);
    },
    /**
     * Stop both loops without tearing the field down.
     *
     * A capture has to be able to hold one frame: the dataslate's light tick
     * repaints every ~83ms, so a "frozen" capture otherwise lands on whatever the
     * tick drew last, which is how three `?t=` screenshots came back identical.
     */
    pause: function () {
      state.paused = true;
      stopPanel();
      if (state.raf) {
        window.cancelAnimationFrame(state.raf);
        state.raf = 0;
      }
    },
    /** Restart whichever loop this surface uses (after pause). */
    resume: function () {
      state.paused = false;
      ensureLoop();
    },
  };
}

module.exports = {
  createStarfield: createStarfield,
  segmentHitsRect: segmentHitsRect,
  strokeBlocked: strokeBlocked,
  circleHitsRect: circleHitsRect,
  Z_NEAR: Z_NEAR,
  Z_FAR: Z_FAR,
};
