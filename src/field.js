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
    pointer: { x: 0, y: 0, tx: 0, ty: 0, in: false },
    // Where the dataslate's lamp currently is, eased towards lightTarget(). Starts
    // centred: with no pointer over the sheet, the light is cast at the centre.
    light: { x: 0.5, y: 0.46 },
    // Timestamp of the previous light tick, for frame-rate independent easing.
    lastLightTick: 0,
    raf: 0,
    // Timer id for the dataslate's slow light tick (it deliberately does not use
    // requestAnimationFrame — see ensureLoop).
    lightTimer: 0,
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
    colors.paper1 = cssVar('--sf-paper-1', isLight() ? '#C7C8D3' : '#0A0E15');
    colors.paper2 = cssVar('--sf-paper-2', isLight() ? '#C0C1CE' : '#070A10');
    colors.star = cssVar('--sf-star', isLight() ? '#4A5158' : '#EAEEF4');
    colors.grid = cssVar('--sf-grid', 'rgba(226,232,240,0.075)');
    colors.route = cssVar('--sf-route', '#3FC9DE');
    colors.accent = cssVar('--sf-accent', '#EE9A2C');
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
    // Directions are normalised, so a resize only changes the projection and the
    // population — the stars stay exactly where they are in the volume.
    if (!state.stars.length) buildStars();
    else if (starTarget() !== state.stars.length) buildStars();
    else buildCrosshairs();
    if (prefersReduced()) draw(0, true);
    return true;
  }

  /* ------------------------------------------------------------------- draw */

  /* ------------------------------------------------------------- the screen */

  /** Lazily built noise tile. `null` once we know the platform will not give one. */
  var grain = null;
  var grainReady = false;

  /** How strong the grain blend is. Tuned against the in-game note. */
  var GRAIN_ALPHA = 0.12;

  /**
   * Tileable value noise on a `grid × grid` lattice, sampled in [0, 1).
   *
   * White noise was the wrong material: measured against the in-game note, the
   * note's fibre is *broad* (0.8% of luminance at 48px) and almost absent at 1px
   * (0.1%), while a per-pixel tile gave 4.4% at 1px — five times too much, and at
   * the wrong scale. It read as television static rather than as a material.
   * @param rng - seeded generator.
   * @param grid - lattice size; integer, so the sampler wraps and the tile tiles.
   * @returns `(u, v) => value in [0, 1)`.
   */
  function valueNoise(rng, grid) {
    var lattice = [];
    for (var i = 0; i < grid * grid; i += 1) lattice.push(rng());
    var wrap = function (n) {
      return ((n % grid) + grid) % grid;
    };
    var at = function (ix, iy) {
      return lattice[wrap(iy) * grid + wrap(ix)];
    };
    return function (u, v) {
      var x = u * grid;
      var y = v * grid;
      var x0 = Math.floor(x);
      var y0 = Math.floor(y);
      // Smoothstep between lattice points: bilinear alone leaves visible creases.
      var fx = x - x0;
      var fy = y - y0;
      fx = fx * fx * (3 - 2 * fx);
      fy = fy * fy * (3 - 2 * fy);
      var a = at(x0, y0);
      var b = at(x0 + 1, y0);
      var c = at(x0, y0 + 1);
      var d = at(x0 + 1, y0 + 1);
      return a * (1 - fx) * (1 - fy) + b * fx * (1 - fy) + c * (1 - fx) * fy + d * fx * fy;
    };
  }

  /**
   * The dataslate's grain: three octaves of value noise on one tile, blended in
   * so it reads as stock.
   *
   * Octaves are weighted towards the broad end because that is what the reference
   * has: fine fibre on a display is a *hint* (0.1% at 1px), and the visible
   * material is the 4–20px mottling. One tile, one pattern, built once — the
   * sheet does not move, so the grain must not either.
   * @returns a CanvasPattern, or null when this environment cannot make one.
   */
  function grainPattern() {
    if (grainReady) return grain;
    grainReady = true;
    try {
      var size = 256;
      var tile = document.createElement('canvas');
      tile.width = size;
      tile.height = size;
      var tileCtx = tile.getContext('2d');
      if (!tileCtx || typeof ctx2d.createPattern !== 'function') return null;

      var seedRng = createRng(opts.seed + 991);
      // Lattice sizes are integer divisors of the tile, so every octave wraps.
      var fine = valueNoise(seedRng, size); // 1px fibre
      var mid = valueNoise(seedRng, 64); // ~4px mottle
      var broad = valueNoise(seedRng, 20); // ~13px cloud

      var image = tileCtx.createImageData(size, size);
      for (var y = 0; y < size; y += 1) {
        for (var x = 0; x < size; x += 1) {
          var u = x / size;
          var v = y / size;
          // Weights sum to 1; the fine octave is deliberately the smallest share.
          var n = 0.55 * fine(u, v) + 0.30 * mid(u, v) + 0.15 * broad(u, v);
          var level = 128 + (n - 0.5) * 255;
          var at = (y * size + x) * 4;
          image.data[at] = level;
          image.data[at + 1] = level;
          image.data[at + 2] = level;
          image.data[at + 3] = 255;
        }
      }
      tileCtx.putImageData(image, 0, 0);
      grain = ctx2d.createPattern(tile, 'repeat');
      return grain;
    } catch (error) {
      grain = null;
      return null;
    }
  }

  /**
   * The dataslate surface, taken from the in-game note rather than from the map.
   *
   * The note is a display, not paper: light falls on it from above, it has grain,
   * and it sits recessed inside a machined bezel so its edges lose the light. That
   * is the whole difference between "a light theme" and "a slate you are holding",
   * and none of it is expressible as a palette token — which is why it is drawn.
   *
   * There is deliberately no star field here. Recolouring the map for the light
   * slot would have produced a pale chart; the note is not a chart.
   */
  /**
   * Where the light is, at a moment in time.
   *
   * The first version baked the lamp into a single frame, which is why the slate
   * read as a photograph of a screen rather than a screen. A lamp is a *position*:
   * it drifts on two slow incommensurate sines, it brightens and dims a little as
   * it moves, and the pointer pulls it a couple of percent — the same "someone is
   * holding this" cue the map's camera gives. The periods are long (30–150s) on
   * purpose: a reading surface may be alive, it may not be busy.
   *
   * In direction units of the viewport, with the light allowed to sit outside the
   * frame: a source *above* the screen lights it more plausibly than one on it.
   * @param t - seconds since the field started.
   * @returns the lamp, the counter-light and the sheen for this moment.
   */
  /**
   * Where the lamp *wants* to be, right now.
   *
   * The cursor is the lamp when it is over the sheet: the light is held, not
   * merely nudged. With the pointer out of bounds (left the window, or the window
   * lost focus) the cast falls back to the centre of the sheet, and a very slow
   * orbit plus a breathing radius keep the idle surface from looking frozen.
   *
   * In fractions of the viewport, so the same pose survives a resize.
   * @param t - seconds since the field started.
   * @returns `{ x, y }` in 0..1 of the viewport.
   */
  function lightTarget(t) {
    if (!state.pointer.in || prefersReduced()) {
      return {
        x: 0.5 + 0.015 * Math.sin(0.05 * t),
        y: 0.46 + 0.01 * Math.sin(0.037 * t + 1.3),
      };
    }
    // A little inset from the edges, so the pool of light is still a pool when the
    // cursor is against the bezel.
    return {
      x: clamp(0.5 + state.pointer.x * 0.5, 0.04, 0.96),
      y: clamp(0.5 + state.pointer.y * 0.5, 0.04, 0.96),
    };
  }

  /** Exponential approach that does not depend on the frame rate. */
  function approach(current, target, dt, tau) {
    var k = 1 - Math.exp(-dt / tau);
    return current + (target - current) * k;
  }

  /**
   * Advance the light by `dt` seconds, eased. Called from the light tick, so the
   * pole follows the cursor smoothly instead of snapping on every pointer event.
   */
  function advanceLight(t, dt) {
    var target = lightTarget(t);
    var tau = 0.12;
    state.light.x = approach(state.light.x, target.x, dt, tau);
    state.light.y = approach(state.light.y, target.y, dt, tau);
  }

  /**
   * The dataslate's light, for this moment.
   *
   * `state.light` is where the lamp currently *is* (eased); the rest is ambience
   * that never stops: a breathing radius and intensity, a counter-light in the
   * opposite corner, and a sheen sliding across the sheet.
   * @param t - seconds since the field started.
   * @returns the lamp, the counter-light and the sheen for this moment.
   */
  function lightPose(t) {
    return {
      x: state.light.x,
      y: state.light.y,
      // Two-part lamp. A single broad gradient is a *lift*: even at 28% it reads as
      // an uneven sheet rather than a source. The core is what makes it a pool —
      // bright where the cursor is, falling away quickly, while the base keeps the
      // rest of the sheet from looking unlit.
      radius: 0.40 + 0.035 * Math.sin(0.033 * t),
      alpha: 0.22 + 0.03 * Math.sin(0.027 * t + 2.2),
      coreRadius: 0.15 + 0.02 * Math.sin(0.041 * t + 0.7),
      coreAlpha: 0.2 + 0.035 * Math.sin(0.037 * t + 1.1),
      // The counter-light comes from the opposite corner, out of phase, so the
      // sheen reads as one source moving over a surface rather than a pulse.
      counterX: 0.88 + 0.09 * Math.sin(0.037 * t + 3.1),
      counterY: 1.12 + 0.06 * Math.sin(0.029 * t + 1.4),
      counterAlpha: 0.07 + 0.02 * Math.sin(0.031 * t + 0.4),
      // A broad diagonal band that slides across the sheet very slowly.
      sheenX: 0.5 + 0.5 * Math.sin(0.017 * t),
      sheenAlpha: 0.05 + 0.015 * Math.sin(0.023 * t + 1.9),
    };
  }

  /**
   * The dataslate surface, taken from the in-game note rather than from the map.
   *
   * The note is a display, not paper: light falls on it from above, it has grain,
   * and it sits recessed inside a machined bezel so its edges lose the light. That
   * is the whole difference between "a light theme" and "a slate you are holding",
   * and none of it is expressible as a palette token — which is why it is drawn.
   *
   * The sheet, the grain and the recess are fixed: the material does not move. Only
   * the light does, which is what makes the grain read as *under* something.
   *
   * There is deliberately no star field here. Recolouring the map for the light
   * slot would have produced a pale chart; the note is not a chart.
   * @param t - seconds since the field started.
   */
  function drawDataslate(t) {
    var w = state.width;
    var h = state.height;
    var pose = lightPose(t);

    // 1. the sheet: brightest across the top, falling away toward the bottom rail
    var sheet = ctx2d.createLinearGradient(0, 0, 0, h);
    sheet.addColorStop(0, colors.paper1);
    sheet.addColorStop(0.58, colors.paper1);
    sheet.addColorStop(1, colors.paper2);
    ctx2d.fillStyle = sheet;
    ctx2d.fillRect(0, 0, w, h);

    // 2. the lamp's base: the sheet is lit, broadly
    var lamp = ctx2d.createRadialGradient(
      w * pose.x, h * pose.y, 0,
      w * pose.x, h * pose.y, Math.max(w, h) * pose.radius
    );
    lamp.addColorStop(0, 'rgba(255, 255, 255, ' + pose.alpha.toFixed(3) + ')');
    lamp.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx2d.fillStyle = lamp;
    ctx2d.fillRect(0, 0, w, h);

    // 2b. the lamp's core: bright where the source is, so the pool has a centre
    var coreRadius = Math.max(w, h) * pose.coreRadius;
    var core = ctx2d.createRadialGradient(
      w * pose.x, h * pose.y, 0,
      w * pose.x, h * pose.y, coreRadius
    );
    core.addColorStop(0, 'rgba(255, 255, 255, ' + pose.coreAlpha.toFixed(3) + ')');
    core.addColorStop(0.55, 'rgba(255, 255, 255, ' + (pose.coreAlpha * 0.42).toFixed(3) + ')');
    core.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx2d.fillStyle = core;
    ctx2d.fillRect(0, 0, w, h);

    // 3. the counter-light: a cool reflection from the lower right, so the sheet
    //    has two sources and the movement between them is legible
    var counter = ctx2d.createRadialGradient(
      w * pose.counterX, h * pose.counterY, 0,
      w * pose.counterX, h * pose.counterY, Math.max(w, h) * 0.46
    );
    counter.addColorStop(0, 'rgba(214, 226, 255, ' + pose.counterAlpha.toFixed(3) + ')');
    counter.addColorStop(1, 'rgba(214, 226, 255, 0)');
    ctx2d.fillStyle = counter;
    ctx2d.fillRect(0, 0, w, h);

    // 4. the sheen: a diagonal band sliding slowly across the sheet
    var sheen = ctx2d.createLinearGradient(
      w * (pose.sheenX - 0.34), 0,
      w * (pose.sheenX + 0.34), h
    );
    sheen.addColorStop(0, 'rgba(255, 255, 255, 0)');
    sheen.addColorStop(0.5, 'rgba(255, 255, 255, ' + pose.sheenAlpha.toFixed(3) + ')');
    sheen.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx2d.fillStyle = sheen;
    ctx2d.fillRect(0, 0, w, h);

    // 5. the grain: fixed in the material, so the light moves *over* it
    var pattern = grainPattern();
    if (pattern && typeof ctx2d.save === 'function') {
      ctx2d.save();
      ctx2d.globalCompositeOperation = 'overlay';
      ctx2d.globalAlpha = GRAIN_ALPHA;
      ctx2d.fillStyle = pattern;
      ctx2d.fillRect(0, 0, w, h);
      ctx2d.restore();
    }

    // 6. the recess: the screen is set into the body, so its edges lose light
    //    before the bezel starts. Fixed, like the grain — this is geometry.
    var recess = ctx2d.createRadialGradient(
      w * 0.5, h * 0.46, Math.min(w, h) * 0.30,
      w * 0.5, h * 0.46, Math.max(w, h) * 0.74
    );
    recess.addColorStop(0, 'rgba(38, 42, 52, 0)');
    recess.addColorStop(1, 'rgba(38, 42, 52, 0.20)');
    ctx2d.fillStyle = recess;
    ctx2d.fillRect(0, 0, w, h);

    // 7. the screen edge: one hairline, the same one the map's frame has
    ctx2d.strokeStyle = 'rgba(52, 56, 66, 0.34)';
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
  var LIGHT_TICK_MS = 83;

  function nowSeconds() {
    if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
      return performance.now() / 1000;
    }
    return Date.now() / 1000;
  }

  function lightTick() {
    state.lightTimer = 0;
    if (state.paused || !isLight() || prefersReduced()) return;
    var now = nowSeconds();
    var dt = state.lastLightTick ? clamp(now - state.lastLightTick, 0.001, 0.25) : 0.08;
    state.lastLightTick = now;
    state.pointer.x = approach(state.pointer.x, state.pointer.tx, dt, 0.07);
    state.pointer.y = approach(state.pointer.y, state.pointer.ty, dt, 0.07);
    advanceLight(now, dt);
    draw(now, false);
    scheduleLight();
  }

  /**
   * The slate does not need 12fps while the light is settled, and it does need
   * more while the cursor is dragging it: the tick is fast while the lamp is
   * still travelling to the pointer and slow once it has arrived.
   */
  function scheduleLight() {
    if (state.lightTimer) return;
    var target = lightTarget(nowSeconds());
    var travel = Math.abs(target.x - state.light.x) + Math.abs(target.y - state.light.y);
    var delay = travel > 0.004 ? 33 : LIGHT_TICK_MS;
    state.lightTimer = window.setTimeout(lightTick, delay);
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
    state.lastLightTick = 0;
    if (isLight()) {
      // No requestAnimationFrame here: the surface is a slow light on a still
      // sheet, and a 60fps loop for it would be a warm GPU for nothing. Any map
      // loop still running is retired first.
      if (state.raf) {
        window.cancelAnimationFrame(state.raf);
        state.raf = 0;
      }
      if (!state.lightTimer) {
        draw(nowSeconds(), false);
        scheduleLight();
      }
      return;
    }
    stopLightTick();
    state.lastTime = 0;
    if (!state.raf) state.raf = window.requestAnimationFrame(step);
  }

  function stopLightTick() {
    if (state.lightTimer) window.clearTimeout(state.lightTimer);
    state.lightTimer = 0;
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
    stopLightTick();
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
    // Any move means the pointer is over the sheet, which is what puts the lamp
    // under it: the light follows the cursor while it is in bounds.
    state.pointer.in = true;
  }

  /** The pointer left the window (or the window lost focus): cast at the centre. */
  function onPointerOut() {
    state.pointer.in = false;
  }

  /**
   * The window is back.
   *
   * Alt-tabbing away blurs the window, which drops the lamp to the centre; coming
   * back does not necessarily fire a `pointerenter` (the pointer never moved), so
   * tracking has to be restored here or the light stays centred over a sheet the
   * cursor is actually pointing at. The last known pointer position is the best
   * evidence available, and the next real move corrects it either way.
   */
  function onPointerEnter() {
    state.pointer.in = true;
  }

  function onVisibility() {
    if (document.hidden) {
      state.paused = true;
      if (state.raf) window.cancelAnimationFrame(state.raf);
      state.raf = 0;
      // A hidden window has no cursor over it, so the light goes back to centre.
      state.pointer.in = false;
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
  window.addEventListener('blur', onPointerOut);
  // Focus is the "came back" half of blur: with the pointer still over the window
  // no pointerenter follows, so without this the lamp would stay centred.
  window.addEventListener('focus', onPointerEnter);
  document.addEventListener('visibilitychange', onVisibility);
  // `pointerleave` on the root fires when the pointer leaves the window; the
  // mousemove/blur pair covers the cases where that event does not.
  var rootElement = document.documentElement;
  if (rootElement && typeof rootElement.addEventListener === 'function') {
    rootElement.addEventListener('pointerleave', onPointerOut);
    rootElement.addEventListener('pointerenter', onPointerEnter);
  }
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
      window.removeEventListener('blur', onPointerOut);
      window.removeEventListener('focus', onPointerEnter);
      document.removeEventListener('visibilitychange', onVisibility);
      var rootElement = document.documentElement;
      if (rootElement && typeof rootElement.removeEventListener === 'function') {
        rootElement.removeEventListener('pointerleave', onPointerOut);
        rootElement.removeEventListener('pointerenter', onPointerEnter);
      }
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
      draw(0, prefersReduced());
    },
    /**
     * Switch surface. The palette is CSS; what changes here is the *surface*
     * model — the map puts a camera in the volume, the dataslate is a still
     * display — so the loop is started or parked with it.
     */
    setMode: function (mode) {
      if (opts.mode === mode) return;
      opts.mode = mode;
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
    /** Draw one frame at a given time (seconds). Tests use it to watch the camera. */
    drawAt: function (seconds) {
      // Settle first: a held frame must show where the light belongs for the
      // current pointer, not where an easing left it mid-flight.
      state.pointer.x = state.pointer.tx;
      state.pointer.y = state.pointer.ty;
      var target = lightTarget(seconds);
      state.light.x = target.x;
      state.light.y = target.y;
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
      stopLightTick();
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
    /**
     * Set the grain blend (0–1) and repaint. Exposed so the visual harness can
     * put candidate strengths side by side at 1:1; the shipped value is
     * `GRAIN_ALPHA`.
     */
    setGrain: function (alpha) {
      GRAIN_ALPHA = clamp(Number(alpha) || 0, 0, 1);
      grainReady = false;
      draw(0, true);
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
