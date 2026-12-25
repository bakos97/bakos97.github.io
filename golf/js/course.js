/* The course: nine original holes, turned into 1 m rasters of surface, height and tree canopy.
   Hole space is metres. The back tee is at 0,0 and the hole runs towards +y. */
(function (root) {
  'use strict';
  var Golf = root.Golf = root.Golf || {};
  if (typeof require !== 'undefined' && typeof module !== 'undefined') Golf = require('./physics.js');
  var S = Golf.physics.S, rng = Golf.physics.rng;

  /* path: centre line. fw: [start, end, half-width]. green: [x, y, rx, ry, rotation, tiltX, tiltY] (tilt = rise per metre).
     sand/water blobs: [x, y, rx, ry, rotation]. creek: [half-width, points]. mounds: [x, y, height, radius].
     profile: [distance down hole, elevation]. gap: tree-free distance from the centre line. */
  var HOLES = [
    { name: 'First Light', par: 4, si: 11, path: [[0, 0], [2, 120], [10, 220], [30, 335]], fw: [85, 318, 18],
      green: [31, 338, 13, 15, 0.2, 0.004, 0.022], sand: [[32, 208, 6, 11, 0.2], [14, 330, 5, 8, 0.3], [47, 345, 4, 7, -0.2]],
      mounds: [[-40, 180, 3, 35], [55, 260, 3, 30]], profile: [[0, 3], [150, 0], [340, 2]], gap: 34, density: 0.55,
      pins: [[-4, 4], [5, -5], [4, 6]], note: 'A gentle start. The right bunker is only in play if you chase the corner.' },
    { name: 'The Pond', par: 3, si: 15, path: [[0, 0], [0, 142]], fw: null,
      green: [2, 143, 15, 11, -0.35, -0.010, 0.022], sand: [[-15, 152, 5, 8, 0.6], [6, 158, 8, 4, 0]], water: [[16, 108, 24, 20, 0.2], [-2, 92, 18, 15, 0]],
      mounds: [[-35, 150, 4, 25]], profile: [[0, 4], [80, 0], [142, 1]], gap: 30, density: 0.6,
      pins: [[7, -3], [-6, 2], [0, 3]], note: 'Water short and right. The pin is not always the target.' },
    { name: 'Long Bend', par: 5, si: 5, path: [[0, 0], [4, 130], [2, 230], [-30, 335], [-95, 430], [-118, 462]], fw: [90, 442, 19],
      green: [-121, 466, 14, 16, 0.7, -0.010, 0.020], sand: [[24, 236, 6, 12, 0.1], [-100, 474, 5, 9, 0.5], [-128, 446, 8, 4, 0.5]],
      water: [[-72, 312, 30, 46, 0.45], [-100, 368, 22, 26, 0.4]], mounds: [[50, 330, 5, 45], [-20, 440, 4, 35]],
      profile: [[0, 5], [220, 1], [460, 3]], gap: 36, density: 0.5,
      pins: [[-4, 4], [5, 5], [0, -6]], note: 'Cutting the lake shortens it. Work out how often you make the carry.' },
    { name: 'The Corridor', par: 4, si: 3, path: [[0, 0], [-4, 150], [-2, 250], [6, 368]], fw: [80, 352, 14],
      green: [7, 371, 12, 15, 0, 0.012, 0.018], sand: [[-9, 262, 9, 5, 0.2], [14, 268, 7, 4, -0.2], [-10, 368, 5, 9, 0]],
      mounds: [[40, 120, 3, 30]], profile: [[0, 1], [200, 2], [370, 5]], gap: 22, density: 1,
      pins: [[4, 5], [-5, 0], [2, -7]], note: 'Trees on both sides. How much is another 20 metres worth?' },
    { name: 'Temptation', par: 4, si: 13, path: [[0, 0], [-14, 110], [-14, 190], [8, 268]], fw: [80, 250, 17],
      green: [11, 272, 11, 14, 0.5, 0.012, 0.016], sand: [[-6, 262, 5, 8, 0.4], [4, 250, 8, 4, 0.3], [-36, 205, 5, 10, 0]],
      water: [[34, 212, 18, 48, -0.15], [38, 262, 12, 20, 0]], mounds: [[-55, 230, 4, 35]], profile: [[0, 7], [140, 1], [270, 2]], gap: 34, density: 0.55,
      pins: [[4, -5], [-3, 5], [3, 6]], note: 'Short enough to have a go. Lay up or fire at it?' },
    { name: 'Drop Shot', par: 3, si: 9, path: [[0, 0], [0, 178]], fw: [150, 164, 9],
      green: [1, 181, 13, 16, 0.1, 0.014, 0.014], sand: [[-16, 178, 5, 11, 0.1], [18, 172, 5, 9, -0.2], [17, 192, 4, 6, 0]],
      mounds: [[-45, 160, 6, 35], [45, 190, 5, 32]], profile: [[0, 13], [90, 5], [180, 0]], gap: 30, density: 0.8,
      pins: [[-5, 5], [6, -6], [5, 7]], note: 'Thirteen metres downhill, so it plays shorter than the card.' },
    { name: 'White Stakes', par: 4, si: 1, path: [[0, 0], [2, 140], [10, 250], [22, 388]], fw: [90, 372, 16], ob: [null, 52],
      green: [23, 392, 13, 16, 0.1, -0.012, 0.024], sand: [[-14, 222, 5, 12, 0.1], [8, 388, 5, 10, 0.1], [38, 384, 4, 8, 0]],
      mounds: [[-50, 280, 5, 40]], profile: [[0, 0], [200, 3], [390, 10]], gap: 32, density: 0.6,
      pins: [[-4, 6], [5, 0], [0, -8]], note: 'Out of bounds all down the right, and uphill to the green.' },
    { name: 'Burn Crossing', par: 5, si: 7, path: [[0, 0], [-6, 140], [8, 250], [20, 360], [6, 484]], fw: [90, 466, 18],
      green: [5, 488, 14, 13, -0.2, 0.006, 0.026], sand: [[-20, 236, 6, 12, 0], [36, 246, 5, 10, 0.2], [24, 492, 5, 9, 0], [-14, 494, 4, 8, 0]],
      creek: [3.2, [[-130, 420], [-50, 432], [0, 446], [40, 440], [140, 418]]], mounds: [[-45, 330, 4, 40], [60, 400, 4, 40]],
      profile: [[0, 5], [230, 2], [440, 0], [490, 3]], gap: 36, density: 0.5,
      pins: [[5, -5], [-5, 3], [0, 4]], note: 'The burn cuts across 40 metres short of the green. Pick your side of it.' },
    { name: 'Last Orders', par: 4, si: 17, path: [[0, 0], [10, 130], [8, 240], [-14, 348]], fw: [90, 332, 18],
      green: [-17, 352, 14, 14, 0.4, 0.020, 0.014], sand: [[34, 226, 5, 13, 0], [0, 356, 4, 9, 0.2]],
      water: [[-40, 200, 20, 72, -0.05], [-48, 318, 22, 58, 0.1], [-36, 366, 10, 16, 0]], mounds: [[50, 330, 5, 35]],
      profile: [[0, 4], [180, 1], [350, 1]], gap: 36, density: 0.5,
      pins: [[-6, 0], [5, 4], [3, -6]], note: 'Water the whole way up the left. Finish on dry land.' }
  ];

  // Practice ground: a range with target greens, and a short-game area. Used by the drills.
  var PRACTICE = {
    range: { name: 'Range', par: 3, si: 0, path: [[0, 0], [0, 150], [0, 290]], fw: [14, 290, 46], green: [0, 130, 9, 8, 0, 0, 0.012],
      targets: [[-22, 60, 7, 6, 0], [16, 90, 8, 7, 0], [-26, 165, 9, 8, 0], [20, 200, 10, 8, 0]], sand: [[-30, 128, 5, 4, 0], [34, 168, 5, 4, 0]],
      profile: [[0, 2], [290, 2]], gap: 56, density: 0.9, pins: [[0, 0]], note: '' },
    green: { name: 'Short game', par: 3, si: 0, path: [[0, 0], [0, 30], [0, 60]], fw: [10, 50, 30], green: [0, 34, 17, 15, 0, 0.010, 0.012],
      sand: [[-2, 13.5, 8, 4.5, 0]], profile: [[0, 0], [60, 1]], gap: 40, density: 1, pins: [[0, 0]], note: '' }
  };

  var TEES = { white: 0, yellow: 0.07, red: 0.17 };

  function smooth(t) { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); }

  function spline(pts, per) {
    var out = [];
    for (var i = 0; i < pts.length - 1; i++) {
      var a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], d = pts[Math.min(pts.length - 1, i + 2)];
      for (var j = 0; j < per; j++) {
        var t = j / per, u = t * t, w = u * t;
        out.push([0, 1].map(function (k) {
          return 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * u + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * w);
        }));
      }
    }
    out.push(pts[pts.length - 1].slice());
    return out;
  }

  // Distance to a polyline and distance along it.
  function nearest(line, x, y) {
    var best = 1e9, along = 0, run = 0, bi = 0;
    for (var i = 0; i < line.length - 1; i++) {
      var ax = line[i][0], ay = line[i][1], dx = line[i + 1][0] - ax, dy = line[i + 1][1] - ay, l = Math.sqrt(dx * dx + dy * dy) || 1e-6;
      var t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (l * l)));
      var ex = x - ax - dx * t, ey = y - ay - dy * t, d = Math.sqrt(ex * ex + ey * ey);
      if (d < best) { best = d; along = run + t * l; bi = i; }
      run += l;
    }
    return { d: best, along: along, i: bi, total: run };
  }

  // Approximate signed distance to a wobbly ellipse; negative inside.
  function blob(b, x, y, wob) {
    var c = Math.cos(b[4] || 0), s = Math.sin(b[4] || 0), dx = x - b[0], dy = y - b[1];
    var u = (dx * c + dy * s) / b[2], v = (-dx * s + dy * c) / b[3], r = Math.sqrt(u * u + v * v);
    var th = Math.atan2(v, u), ph = b[0] * 0.7 + b[1] * 0.3;
    var edge = 1 + wob * (Math.sin(2 * th + ph) * 0.5 + Math.sin(3 * th + ph * 2) * 0.5);
    var gx = u / b[2], gy = v / b[3], gl = Math.sqrt(gx * gx + gy * gy);
    var scale = r > 1e-4 ? r / gl : Math.min(b[2], b[3]);
    return (r - edge) * Math.min(scale, Math.max(b[2], b[3]));
  }

  function noise(x, y) {
    return Math.sin(x * 0.021 + 1.3) * Math.cos(y * 0.017 - 0.4) + 0.45 * Math.sin(x * 0.047 + y * 0.031) + 0.25 * Math.cos(x * 0.083 - y * 0.071);
  }

  function lerpProfile(p, d) {
    if (d <= p[0][0]) return p[0][1];
    for (var i = 0; i < p.length - 1; i++) if (d < p[i + 1][0]) return p[i][1] + (p[i + 1][1] - p[i][1]) * smooth((d - p[i][0]) / (p[i + 1][0] - p[i][0]));
    return p[p.length - 1][1];
  }

  function build(index, teeName, pinIndex) {
    var h = PRACTICE[index] || HOLES[index];
    if (PRACTICE[index]) index = 20;
    var line = spline(h.path, 12), rand = rng(900 + index * 77);
    var xs = line.map(function (p) { return p[0]; }), ys = line.map(function (p) { return p[1]; });
    var x0 = Math.floor(Math.min.apply(0, xs) - 85), x1 = Math.ceil(Math.max.apply(0, xs) + 85);
    if (h.ob && h.ob[1] != null) x1 = Math.min(x1, h.ob[1]);
    var y0 = -35, y1 = Math.ceil(Math.max.apply(0, ys) + 60);
    var W = x1 - x0 + 1, H = y1 - y0 + 1, N = W * H;
    var f = { fairway: new Float32Array(N), green: new Float32Array(N), sand: new Float32Array(N), water: new Float32Array(N), tee: new Float32Array(N) };
    var height = new Float32Array(N), canopy = new Float32Array(N), shade = new Float32Array(N), surface = new Uint8Array(N);

    function pathPoint(d) {
      var run = 0;
      for (var i = 0; i < line.length - 1; i++) {
        var dx = line[i + 1][0] - line[i][0], dy = line[i + 1][1] - line[i][1], l = Math.sqrt(dx * dx + dy * dy);
        if (run + l >= d) { var t = (d - run) / l; return { x: line[i][0] + dx * t, y: line[i][1] + dy * t, dir: Math.atan2(dx, dy) }; }
        run += l;
      }
      var a = line[line.length - 1]; return { x: a[0], y: a[1], dir: 0 };
    }
    var total = nearest(line, 0, 0).total;
    var tees = Object.keys(TEES).map(function (k) { var p = pathPoint(TEES[k] * total); p.name = k; return p; });
    var g = h.green, creek = h.creek ? spline(h.creek[1], 10) : null;

    function ground(x, y, along) {
      var z = lerpProfile(h.profile, along) + noise(x + index * 131, y) * 0.55;
      (h.mounds || []).forEach(function (m) { var dx = x - m[0], dy = y - m[1]; z += m[2] * Math.exp(-(dx * dx + dy * dy) / (m[3] * m[3])); });
      return z;
    }
    var gz = ground(g[0], g[1], nearest(line, g[0], g[1]).along) + 0.5;
    var waterLevels = (h.water || []).map(function (w) { return ground(w[0], w[1], nearest(line, w[0], w[1]).along) - 0.9; });
    // Connected ponds share one level.
    var level = waterLevels.length ? Math.min.apply(0, waterLevels) : 0;

    for (var j = 0; j < H; j++) for (var i = 0; i < W; i++) {
      var k = j * W + i, x = x0 + i, y = y0 + j, n = nearest(line, x, y), z = ground(x, y, n.along);
      var fw = 60;
      if (h.fw) {
        var half = h.fw[2] + 2.2 * Math.sin(n.along * 0.045 + index) + 1.2 * Math.sin(n.along * 0.11);
        var ends = Math.max(h.fw[0] - n.along, n.along - h.fw[1]);
        fw = ends > -half ? Math.max(n.d - half, Math.sqrt(Math.pow(Math.max(0, ends + half), 2) + n.d * n.d) - half) : n.d - half;
      }
      var gr = blob(g, x, y, 0.09); (h.targets || []).forEach(function (b) { gr = Math.min(gr, blob(b, x, y, 0.09)); });
      var sa = 60, wa = 60, te = 60;
      h.sand.forEach(function (b) { sa = Math.min(sa, blob(b, x, y, 0.16)); });
      (h.water || []).forEach(function (b) { wa = Math.min(wa, blob(b, x, y, 0.07)); });
      sa = Math.max(sa, 1.2 - gr); // bunkers never eat into the putting surface
      wa = Math.max(wa, 3.2 - gr);
      var lvl = level;
      if (creek) { var c = nearest(creek, x, y); var cd = c.d - h.creek[0]; if (cd < wa) { wa = cd; lvl = ground(x, y, n.along) - 1.2; } }
      tees.forEach(function (t) {
        var dx = x - t.x, dy = y - t.y, a = Math.abs(dx * Math.cos(t.dir) - dy * Math.sin(t.dir)) - 4, b = Math.abs(dx * Math.sin(t.dir) + dy * Math.cos(t.dir)) - 5;
        te = Math.min(te, Math.max(a, b));
      });

      z += 0.35 * smooth(1 - te / 5);
      var plane = gz + g[5] * (x - g[0]) + g[6] * (y - g[1]) + 0.10 * Math.sin((x - g[0]) * 0.28 + index) * Math.cos((y - g[1]) * 0.24);
      z += (plane - z) * smooth(1 - ((h.targets ? blob(g, x, y, 0.09) : gr) - 2) / 11);
      z += 0.28 * smooth(1 - Math.abs(sa - 0.6) / 1.6) * smooth(gr / 2) - 1.0 * smooth(-sa / 2.2);
      z += (lvl - z) * smooth(1 - wa / 9);

      height[k] = z; f.fairway[k] = fw; f.green[k] = gr; f.sand[k] = sa; f.water[k] = wa; f.tee[k] = te;
    }

    // Trees line the hole and thicken with distance from the centre line.
    var trees = [], step = 7;
    for (var ty = y0 + 3; ty < y1 - 2; ty += step) for (var tx = x0 + 3; tx < x1 - 1; tx += step) {
      var px = tx + (rand() - 0.5) * 6, py = ty + (rand() - 0.5) * 6, pick = rand(), sz = rand(), kind = rand();
      var q = nearest(line, px, py), clump = noise(px * 2.3 + 40, py * 2.3) * 0.28 + 0.45;
      var gap = h.gap + 5 * Math.sin(q.along * 0.03 + index * 2);
      if (q.d < gap || pick > h.density * Math.min(1, 0.35 + (q.d - gap) / 26) * (0.55 + clump)) continue;
      if (at(f.water, px, py) < 4 || at(f.sand, px, py) < 4 || at(f.green, px, py) < 9 || at(f.tee, px, py) < 7) continue;
      if (q.along < 60 && q.d < 14) continue;
      var species = kind < 0.45 ? 0 : kind < 0.7 ? 1 : kind < 0.88 ? 2 : 3; // spruce, pine, birch, oak
      var tall = (species < 2 ? 11 : 8) + sz * 8;
      trees.push({ x: px, y: py, h: tall, r: tall * [0.2, 0.24, 0.26, 0.38][species], s: species });
    }
    trees.forEach(function (t) {
      t.z = at(height, t.x, t.y);
      stamp(canopy, t.x, t.y, t.r, function (d, old) { return Math.max(old, t.h * (1 - 0.55 * d * d)); });
      stamp(shade, t.x + t.h * 0.42, t.y - t.h * 0.2, t.r * 1.5, function (d, old) { return Math.max(old, 0.75 * smooth(1.15 - d)); });
      stamp(shade, t.x, t.y, t.r * 0.9, function (d, old) { return Math.max(old, 0.85 * smooth(1.2 - d)); });
    });

    for (k = 0; k < N; k++) {
      surface[k] = f.water[k] < 0 ? S.WATER : f.sand[k] < 0 ? S.SAND : f.green[k] < 0 ? S.GREEN : f.green[k] < 1.6 ? S.FRINGE
        : f.tee[k] < 0 ? S.TEE : f.fairway[k] < 0 ? S.FAIRWAY : canopy[k] > 0 ? S.TREES : S.ROUGH;
    }

    function stamp(arr, cx, cy, r, fn) {
      for (var b = Math.max(y0, Math.floor(cy - r)); b <= Math.min(y1, cy + r); b++) for (var a = Math.max(x0, Math.floor(cx - r)); a <= Math.min(x1, cx + r); a++) {
        var d = Math.sqrt((a - cx) * (a - cx) + (b - cy) * (b - cy)) / r;
        if (d <= 1) { var o = (b - y0) * W + a - x0; arr[o] = fn(d, arr[o]); }
      }
    }
    function at(arr, x, y) {
      var u = Math.max(0, Math.min(W - 1.001, x - x0)), v = Math.max(0, Math.min(H - 1.001, y - y0)), a = u | 0, b = v | 0, o = b * W + a;
      u -= a; v -= b;
      return (arr[o] * (1 - u) + arr[o + 1] * u) * (1 - v) + (arr[o + W] * (1 - u) + arr[o + W + 1] * u) * v;
    }
    function inside(x, y) { return x >= x0 && x <= x1 && y >= y0 && y <= y1; }

    var tee = tees.filter(function (t) { return t.name === teeName; })[0] || tees[0];
    var po = h.pins[(pinIndex || 0) % h.pins.length], pin = { x: g[0] + po[0], y: g[1] + po[1] };
    var land = {
      height: function (x, y) { return at(height, x, y); },
      grad: function (x, y, out) {
        out[0] = (at(height, x + 0.75, y) - at(height, x - 0.75, y)) / 1.5;
        out[1] = (at(height, x, y + 0.75) - at(height, x, y - 0.75)) / 1.5;
      },
      surface: function (x, y) {
        if (!inside(x, y)) return S.OB;
        // Near edges, use the interpolated distances so a bunker lip or water line is exact.
        if (at(f.water, x, y) < 0) return S.WATER;
        if (at(f.sand, x, y) < 0) return S.SAND;
        var gr = at(f.green, x, y);
        if (gr < 0) return S.GREEN;
        if (gr < 1.6) return S.FRINGE;
        return surface[Math.round(y - y0) * W + Math.round(x - x0)] === S.TREES ? S.TREES
          : at(f.tee, x, y) < 0 ? S.TEE : at(f.fairway, x, y) < 0 ? S.FAIRWAY : S.ROUGH;
      },
      canopy: function (x, y) { return inside(x, y) ? canopy[((y - y0 + 0.5) | 0) * W + ((x - x0 + 0.5) | 0)] : 0; },
      pin: pin
    };
    return {
      index: index, name: h.name, par: h.par, si: h.si, note: h.note, line: line, land: land, pin: pin,
      tee: { x: tee.x, y: tee.y }, tees: tees, green: { x: g[0], y: g[1], rx: g[2], ry: g[3] },
      length: Math.round(total - (TEES[teeName] || 0) * total),
      x0: x0, y0: y0, x1: x1, y1: y1, W: W, H: H, fields: f, heightMap: height, shade: shade, trees: trees, ob: h.ob,
      along: function (x, y) { return nearest(line, x, y); }
    };
  }

  Golf.course = { HOLES: HOLES, TEES: TEES, build: build, par: HOLES.reduce(function (a, h) { return a + h.par; }, 0) };
  if (typeof module !== 'undefined') module.exports = Golf;
})(typeof window !== 'undefined' ? window : globalThis);
