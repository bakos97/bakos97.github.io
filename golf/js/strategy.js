/* The caddie. Plays your own shot pattern many times for every sensible option,
   scores each result in expected strokes, and compares your choice with the best one. */
(function (root) {
  'use strict';
  var Golf = root.Golf = root.Golf || {};
  if (typeof require !== 'undefined' && typeof module !== 'undefined') { require('./player.js'); Golf = require('./physics.js'); }
  var P = Golf.physics, PL = Golf.player, S = P.S, DEG = P.DEG, YD = 0.9144;

  /* PGA Tour average strokes to hole out by distance in yards (Broadie 2012, "Assessing Golfer
     Performance on the PGA TOUR"), with an amateur allowance added in `expected`. */
  var X = [0, 20, 40, 60, 80, 100, 120, 140, 160, 180, 200, 220, 240, 260, 280, 300, 320, 340, 360, 380, 400, 420, 440, 460, 480, 500, 520, 540, 560, 580, 600];
  var T = {};
  T.tee = [2.4, 2.6, 2.75, 2.85, 2.9, 2.92, 2.99, 2.97, 2.99, 3.05, 3.12, 3.17, 3.25, 3.45, 3.65, 3.71, 3.79, 3.86, 3.92, 3.96, 3.99, 4.02, 4.08, 4.17, 4.28, 4.41, 4.54, 4.65, 4.74, 4.79, 4.82];
  T.fairway = [2.0, 2.40, 2.60, 2.70, 2.75, 2.80, 2.85, 2.91, 2.98, 3.08, 3.19, 3.32, 3.45, 3.58, 3.69, 3.78, 3.84, 3.88, 3.95, 4.03, 4.11, 4.15, 4.20, 4.29, 4.40, 4.53, 4.66, 4.78, 4.86, 4.91, 4.94];
  T.rough = [2.2, 2.59, 2.78, 2.91, 2.96, 3.02, 3.08, 3.15, 3.23, 3.31, 3.42, 3.53, 3.64, 3.74, 3.83, 3.90, 3.95, 4.02, 4.11, 4.21, 4.30, 4.34, 4.39, 4.48, 4.59, 4.72, 4.85, 4.97, 5.05, 5.10, 5.13];
  T.sand = [2.35, 2.53, 2.82, 3.15, 3.24, 3.23, 3.21, 3.22, 3.28, 3.40, 3.55, 3.70, 3.84, 3.93, 4.00, 4.04, 4.12, 4.26, 4.41, 4.55, 4.69, 4.73, 4.78, 4.87, 4.98, 5.11, 5.24, 5.36, 5.44, 5.49, 5.52];
  T.trees = [2.8, 3.0, 3.3, 3.55, 3.7, 3.80, 3.78, 3.80, 3.81, 3.82, 3.87, 3.92, 3.97, 4.03, 4.10, 4.20, 4.31, 4.44, 4.56, 4.66, 4.75, 4.79, 4.84, 4.93, 5.04, 5.17, 5.30, 5.42, 5.50, 5.55, 5.58];
  var PUTT_FT = [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 15, 20, 30, 40, 50, 60, 90];
  var PUTT = [1, 1.001, 1.009, 1.053, 1.147, 1.256, 1.357, 1.443, 1.515, 1.626, 1.790, 1.878, 1.978, 2.055, 2.135, 2.218, 2.40];

  function interp(xs, ys, x) {
    if (x >= xs[xs.length - 1]) { var n = xs.length - 1; return ys[n] + (x - xs[n]) * (ys[n] - ys[n - 1]) / (xs[n] - xs[n - 1]); }
    var i = 0; while (x > xs[i + 1]) i++;
    return ys[i] + (ys[i + 1] - ys[i]) * (x - xs[i]) / (xs[i + 1] - xs[i]);
  }

  // Average strokes to hole out for this golfer. dist in metres.
  function expected(surface, dist, hcp, puttHcp) {
    var h = Math.max(0, hcp + 3), yd = dist / YD;
    if (surface === S.GREEN) {
      var ft = dist / 0.3048, ph = Math.max(0, (puttHcp == null ? hcp : puttHcp) + 3);
      return interp(PUTT_FT, PUTT, ft) + ph * 0.0075 * Math.min(1, Math.max(0, (ft - 1.5) / 7)) * (1 + Math.min(1, ft / 60));
    }
    var t = surface === S.TEE ? T.tee : surface === S.SAND ? T.sand : surface === S.TREES ? T.trees : surface === S.ROUGH ? T.rough : T.fairway;
    var gain = h * (0.012 + 0.043 * Math.min(1.4, yd / 400));
    if (surface === S.SAND) gain += h * 0.012;
    if (surface === S.TREES) gain += h * 0.008;
    return interp(X, t, yd) + gain;
  }

  function dist(a, b) { var dx = a.x - b.x, dy = a.y - b.y; return Math.sqrt(dx * dx + dy * dy); }

  // Where play resumes, and how many strokes the shot really cost.
  function settle(end, from, fromSurface, land) {
    if (end.holed) return { x: end.x, y: end.y, surface: S.GREEN, strokes: 1, holed: true, penalty: null };
    if (end.surface === S.OB) return { x: from.x, y: from.y, surface: fromSurface, strokes: 2, penalty: 'ob' };
    if (end.surface === S.WATER) {
      // Drop back along the line from where the ball last crossed dry land.
      var x = end.dry.x, y = end.dry.y, d = Math.max(0.01, dist(from, end.dry)), ux = (from.x - x) / d, uy = (from.y - y) / d, m = 0, s;
      do { m += 1; s = land.surface(x + ux * m, y + uy * m); } while (m < d && (s === S.WATER || s === S.OB || m < 3));
      if (m >= d) return { x: from.x, y: from.y, surface: fromSurface, strokes: 2, penalty: 'water' };
      return { x: x + ux * m, y: y + uy * m, surface: s === S.GREEN ? S.FRINGE : s, strokes: 2, penalty: 'water' };
    }
    return { x: end.x, y: end.y, surface: end.surface, strokes: 1, penalty: null };
  }

  // sit: { ball, surface, hole, wind, profile }
  function evaluate(sit, spec, n, seed) {
    var land = sit.hole.land, rand = P.rng(seed || 7), q = PL.prepare(sit.profile, spec, sit.surface);
    var out = { spec: spec, n: n, mean: 0, pts: [], left: 0, hit: {}, penalty: 0 }, opts = { dt: 0.05, rollDt: 0.06, rand: null };
    for (var i = 0; i < n; i++) {
      var l = PL.sample(q, rand);
      opts.rand = rand;
      var end = P.shot(sit.ball, l, sit.wind, land, opts), r = settle(end, sit.ball, sit.surface, land);
      var d = dist(r, sit.hole.pin), key = r.penalty || r.surface;
      out.mean += r.strokes + (r.holed ? 0 : expected(r.surface, d, sit.profile.hcp, sit.profile.puttHcp));
      out.left += d; out.hit[key] = (out.hit[key] || 0) + 1;
      if (r.penalty) out.penalty++;
      out.pts.push([end.x, end.y]);
    }
    out.mean /= n; out.left /= n; out.penalty /= n;
    Object.keys(out.hit).forEach(function (k) { out.hit[k] /= n; });
    return out;
  }

  function bearing(a, b) { return Math.atan2(b.x - a.x, b.y - a.y) / DEG; }

  function candidates(sit) {
    var toPin = dist(sit.ball, sit.hole.pin), pinDir = bearing(sit.ball, sit.hole.pin), list = [], prof = sit.profile;
    var here = sit.hole.along(sit.ball.x, sit.ball.y).along;
    var clubs = PL.bag(prof), top = PL.longest(prof, sit.surface), shortest = prof.clubs[clubs[clubs.length - 1].id].carry;
    // Aim points: a fan around the pin, plus fans around the hole's line for doglegs.
    function dirsFor(reach) {
      var set = {}, span = toPin < 60 ? 8 : 16, st = toPin < 60 ? 2.7 : 2.7, a;
      function add(d) { set[(Math.round(d * 2) / 2).toFixed(1)] = 1; }
      if (reach > toPin * 0.72 || sit.surface === S.TREES) for (a = -span; a <= span; a += st) add(pinDir + a);
      if (reach < toPin * 0.95) {
        var run = 0, ln = sit.hole.line, tgt = ln[ln.length - 1];
        for (var i = 0; i < ln.length - 1; i++) {
          run += dist({ x: ln[i][0], y: ln[i][1] }, { x: ln[i + 1][0], y: ln[i + 1][1] });
          if (run > here && dist(sit.ball, { x: ln[i + 1][0], y: ln[i + 1][1] }) >= reach) { tgt = ln[i + 1]; break; }
        }
        var c = bearing(sit.ball, { x: tgt[0], y: tgt[1] });
        for (a = -11; a <= 11; a += 2.7) add(c + a);
      }
      return Object.keys(set).map(Number);
    }
    var trajs = sit.surface === S.TREES && PL.knows(prof, 'low') ? [0, -1] : [0];
    clubs.forEach(function (c) {
      var carry = prof.clubs[c.id].carry * PL.lieEffect(sit.surface, c.id, 1).carry;
      var powers = [1];
      if (c.kind === 'wedge' && toPin < carry * 1.02) {
        powers = [0.55, 0.7, 0.8, 0.9, 1.0, 1.1].map(function (k) { return Math.max(0.1, Math.min(1, toPin * k / carry)); }).filter(function (p, i, a) { return a.indexOf(p) === i; });
      } else if (carry > toPin + 28 && !(sit.surface === S.TREES)) return;
      if (c.id === 'DR' && sit.surface !== S.TEE) return;
      if (carry < Math.min(shortest, toPin * 0.5) && c.kind !== 'wedge') return;
      // From the tee or fairway a very short layup is never close to best.
      if (sit.surface !== S.TREES && c !== top && toPin > 260 && carry < toPin * 0.3) return;
      powers.forEach(function (p) {
        dirsFor(carry * p).forEach(function (d) { trajs.forEach(function (t) { list.push({ club: c.id, power: p, shape: 0, traj: t, dir: d }); }); });
      });
    });
    if (!list.length) list.push({ club: clubs[clubs.length - 1].id, power: 0.5, shape: 0, traj: 0, dir: pinDir });
    return list;
  }

  // A quick, decent choice for simulated rounds: a few aims with the obvious club, lightly sampled.
  function quick(sit, seed) {
    var prof = sit.profile, d = dist(sit.ball, sit.hole.pin), pinDir = bearing(sit.ball, sit.hole.pin), clubs = PL.bag(prof), picks = [], best = null;
    var top = PL.longest(prof, sit.surface), last = clubs[clubs.length - 1], eff = PL.lieEffect(sit.surface, last.id, 1).carry * prof.clubs[last.id].carry;
    if (d < eff) picks.push([last.id, Math.max(0.1, d * 0.92 / eff)]);
    else {
      var near = clubs.filter(function (c) { return c.id !== 'DR' || sit.surface === S.TEE; }).map(function (c) { return [c.id, Math.abs(prof.clubs[c.id].carry * PL.lieEffect(sit.surface, c.id, 1).carry - d * 0.96)]; }).sort(function (a, b) { return a[1] - b[1]; });
      picks.push([near[0][0], 1]); if (near[1]) picks.push([near[1][0], 1]);
      if (sit.surface === S.TREES || sit.surface === S.SAND) picks.push([last.id, 1]);
    }
    picks.forEach(function (p) {
      var reach = prof.clubs[p[0]].carry * p[1], dirs = [pinDir, pinDir - 4, pinDir + 4];
      if (reach < d - 25) {
        var ln = sit.hole.line, i = sit.hole.along(sit.ball.x, sit.ball.y).i + 1;
        while (i < ln.length - 1 && dist(sit.ball, { x: ln[i][0], y: ln[i][1] }) < reach) i++;
        var c = bearing(sit.ball, { x: ln[i][0], y: ln[i][1] });
        dirs = [c, c - 5, c + 5, pinDir];
      }
      if (sit.surface === S.TREES) dirs = dirs.concat([dirs[0] - 14, dirs[0] + 14]);
      dirs.forEach(function (a) { var r = evaluate(sit, { club: p[0], power: p[1], shape: 0, traj: 0, dir: a }, 14, seed || 3); if (!best || r.mean < best.mean) best = r; });
    });
    return best.spec;
  }

  // Finds the best option and scores `mine` against it. Runs in slices so the page stays responsive.
  function advise(sit, mine, done, sync) {
    var list = candidates(sit), rough = [], i = 0, n1 = 36, n2 = 360, seed = 4242;
    var finals = null, results = [], cancelled = false;
    function slice() {
      if (cancelled) return;
      var t0 = Date.now();
      while (sync || Date.now() - t0 < 12) {
        if (i < list.length) { rough.push(evaluate(sit, list[i++], n1, seed)); continue; }
        if (!finals) {
          rough.sort(function (a, b) { return a.mean - b.mean; });
          finals = rough.slice(0, 8).map(function (r) { return r.spec; });
          if (mine) finals.push(mine);
          i = list.length;
        }
        if (results.length < finals.length) { results.push(evaluate(sit, finals[results.length], n2, 99)); continue; }
        var you = mine ? results.pop() : null;
        results.sort(function (a, b) { return a.mean - b.mean; });
        var best = results[0] || you;
        if (you && you.mean <= best.mean) best = you;
        done({ best: best, you: you, cost: you ? you.mean - best.mean : 0 });
        return;
      }
      setTimeout(slice, 0);
    }
    slice();
    return function () { cancelled = true; };
  }

  /* ---------- Putting ---------- */
  function evalPutt(sit, dir, len, n, seed) {
    var e = PL.puttError(sit.profile), rand = P.rng(seed || 11), made = 0, mean = 0, left = 0;
    for (var i = 0; i < n; i++) {
      var r = P.putt(sit.ball, dir + e.sdDeg * P.gauss(rand), Math.max(0.05, len * (1 + e.sdPace * P.gauss(rand))), sit.hole.land, { rollDt: 0.03 });
      if (r.holed) { made++; mean += 1; continue; }
      var d = dist(r, sit.hole.pin); left += d;
      mean += 1 + expected(r.surface === S.WATER ? S.SAND : r.surface, d, sit.profile.hcp, sit.profile.puttHcp);
    }
    return { dir: dir, len: len, make: made / n, mean: mean / n, left: left / Math.max(1, n - made) };
  }

  function advisePutt(sit, mine, fast) {
    var d = dist(sit.ball, sit.hole.pin), pinDir = bearing(sit.ball, sit.hole.pin), best = null;
    // Solve the read: for each pace, correct the line until the roll finishes on the pin line.
    (fast ? [1.05, 1.25, 1.5, 0.85] : [0.95, 1.02, 1.08, 1.15, 1.25, 1.38, 1.55, 1.75, 0.85, 0.72, 0.6]).forEach(function (k) {
      var dir = pinDir, len = Math.max(0.3, d * k), end;
      for (var i = 0; i < 9; i++) {
        end = nearestPass(sit, dir, len, d, pinDir);
        if (Math.abs(end) < 0.01) break;
        dir -= Math.max(-14, Math.min(14, Math.atan2(end, d) / DEG));
      }
      var r = evalPutt(sit, dir, len, fast ? 16 : 60, 11);
      if (!best || r.mean < best.mean) best = r;
    });
    if (fast) return { best: best, putt: true };
    best = evalPutt(sit, best.dir, best.len, 300, 12);
    var you = mine ? evalPutt(sit, mine.dir, mine.len, 300, 12) : null;
    if (you && you.mean < best.mean) best = you;
    return { best: best, you: you, cost: you ? you.mean - best.mean : 0, putt: true };
  }

  // Signed miss (right positive) where the roll comes closest to the cup.
  function nearestPass(sit, dir, len, d, pinDir) {
    var path = [], pin = sit.hole.pin, land = Object.create(sit.hole.land);
    land.pin = null;
    P.putt(sit.ball, dir, len, land, { rollDt: 0.03, path: path });
    var bd = 1e9, side = 0, c = Math.cos(pinDir * DEG), s = Math.sin(pinDir * DEG);
    path.forEach(function (p) {
      var dx = p[0] - pin.x, dy = p[1] - pin.y, q = dx * dx + dy * dy;
      if (q < bd) { bd = q; side = dx * c - dy * s; }
    });
    return side;
  }

  Golf.strategy = { expected: expected, evaluate: evaluate, quick: quick, advise: advise, advisePutt: advisePutt, settle: settle, dist: dist, bearing: bearing, candidates: candidates };
  if (typeof module !== 'undefined') module.exports = Golf;
})(typeof window !== 'undefined' ? window : globalThis);
