/* The golfer: club distances, scatter, lies, and importing real shot data. */
(function (root) {
  'use strict';
  var Golf = root.Golf = root.Golf || {};
  if (typeof require !== 'undefined' && typeof module !== 'undefined') Golf = require('./physics.js');
  var P = Golf.physics, S = P.S, DEG = P.DEG, RANGE = P.RANGE, CALM = { x: 0, y: 0 };

  // ratio = carry relative to the driver. launch/spin are typical amateur values.
  var CLUBS = [
    { id: 'DR', name: 'Driver', ratio: 1, launch: 12.5, spin: 2900, kind: 'wood' },
    { id: '3W', name: '3 wood', ratio: 0.915, launch: 12.5, spin: 3600, kind: 'wood' },
    { id: '5W', name: '5 wood', ratio: 0.86, launch: 14, spin: 4200, kind: 'wood' },
    { id: '4H', name: '4 hybrid', ratio: 0.80, launch: 14.5, spin: 4500, kind: 'hybrid' },
    { id: '5I', name: '5 iron', ratio: 0.745, launch: 15, spin: 5200, kind: 'iron' },
    { id: '6I', name: '6 iron', ratio: 0.70, launch: 16.5, spin: 5900, kind: 'iron' },
    { id: '7I', name: '7 iron', ratio: 0.65, launch: 18.5, spin: 6600, kind: 'iron' },
    { id: '8I', name: '8 iron', ratio: 0.60, launch: 21, spin: 7400, kind: 'iron' },
    { id: '9I', name: '9 iron', ratio: 0.545, launch: 24, spin: 8000, kind: 'iron' },
    { id: 'PW', name: 'Pitching wedge', ratio: 0.49, launch: 27, spin: 8600, kind: 'wedge' },
    { id: 'GW', name: 'Gap wedge', ratio: 0.43, launch: 30, spin: 8900, kind: 'wedge' },
    { id: 'SW', name: 'Sand wedge', ratio: 0.37, launch: 34, spin: 9200, kind: 'wedge' },
    { id: 'LW', name: 'Lob wedge', ratio: 0.31, launch: 39, spin: 9300, kind: 'wedge' }
  ];
  var BY_ID = {};
  CLUBS.forEach(function (c, i) { c.order = i; BY_ID[c.id] = c; });

  /* Default scatter by handicap. Direction for long tee shots follows Broadie (2008):
     5.4 degrees for 70-83 shooters, 6.4 for 84-97, 8.1 for 97+. Approach numbers are set
     so the simulated median miss lands near his approach errors (8.7%, 12.0%, 17.3% of the distance). */
  function defaults(clubId, hcp, driverCarry) {
    var c = BY_ID[clubId], wood = c.kind === 'wood';
    return {
      carry: Math.round(driverCarry * c.ratio),
      sdDeg: round1(wood ? 4.9 + 0.1 * hcp : c.kind === 'hybrid' ? 4.2 + 0.1 * hcp : 3.9 + 0.13 * hcp),
      sdCarry: round1(4.8 + 0.22 * hcp),
      bias: 0,
      mishit: 0.02 + 0.003 * hcp,
      n: 0
    };
  }

  function defaultDriverCarry(hcp) { return Math.round(232 - 2.2 * hcp); }

  function createProfile(hcp, driverCarry) {
    var p = { hcp: hcp, driverCarry: driverCarry || defaultDriverCarry(hcp), puttHcp: hcp, clubs: {}, source: 'handicap' };
    CLUBS.forEach(function (c) { p.clubs[c.id] = defaults(c.id, hcp, p.driverCarry); });
    return p;
  }

  function round1(v) { return Math.round(v * 10) / 10; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  // Clubs this golfer carries. Free-play golfers carry the full set.
  function bag(p) { return p.bag ? CLUBS.filter(function (c) { return p.bag.indexOf(c.id) >= 0; }) : CLUBS; }
  // Longest club that is sensible from this surface.
  function longest(p, surface) { return bag(p).filter(function (c) { return c.id !== 'DR' || surface === S.TEE; })[0]; }
  function knows(p, shot) { return !p.shots || !!p.shots[shot]; }

  /* ---------- Launch conditions ---------- */
  var cache = {};

  // Finds the ball speed that carries `carry` metres, how carry responds to speed, and how spin tilt curves the ball.
  function calibrate(launch, spin, carry) {
    var key = launch.toFixed(1) + '|' + Math.round(spin / 50) + '|' + carry.toFixed(1);
    if (cache[key]) return cache[key];
    function fly(v, axis) {
      return P.flight({ x: 0, y: 0 }, { speed: v, launch: launch, dir: 0, spin: spin, axis: axis || 0 }, CALM, RANGE, { dt: 0.04 });
    }
    var lo = 1, hi = 95;
    for (var i = 0; i < 22; i++) { var m = (lo + hi) / 2; if (fly(m).y < carry) lo = m; else hi = m; }
    var v = (lo + hi) / 2, short = fly(v * 0.9), bent = fly(v, 10);
    var r = {
      speed: v,
      power: Math.max(1, Math.log(carry / Math.max(0.1, short.y)) / Math.log(1 / 0.9)),
      curve: Math.max(0.01, Math.atan2(bent.x, bent.y) / DEG / 10) // degrees offline per degree of tilt
    };
    cache[key] = r;
    return r;
  }

  var LIES = {};
  LIES[S.TEE] = { label: 'Tee', carry: 1, sd: 1, spin: 1 };
  LIES[S.FAIRWAY] = { label: 'Fairway', carry: 1, sd: 1, spin: 1 };
  LIES[S.FRINGE] = { label: 'Fringe', carry: 1, sd: 1, spin: 1 };
  LIES[S.GREEN] = { label: 'Green', carry: 1, sd: 1, spin: 1 };
  LIES[S.ROUGH] = { label: 'Rough', carry: 0.94, sd: 1.22, spin: 0.68 };
  LIES[S.TREES] = { label: 'Trees', carry: 0.88, sd: 1.35, spin: 0.6 };
  LIES[S.SAND] = { label: 'Bunker', carry: 0.88, sd: 1.45, spin: 0.85 };

  function lieEffect(surface, club, power) {
    var l = LIES[surface] || LIES[S.ROUGH], c = BY_ID[club], carry = l.carry, sd = l.sd;
    if (club === 'DR' && surface !== S.TEE) { carry *= 0.9; sd *= 1.35; }
    if (c.kind === 'wood' && surface !== S.TEE && surface !== S.FAIRWAY) { carry *= 0.9; sd *= 1.2; }
    if (surface === S.SAND) {
      if (c.kind === 'wood' || c.kind === 'hybrid') { carry *= 0.82; sd *= 1.25; }
      if (power < 0.75) sd *= 1.35; // short bunker shots are the hardest distance control in golf
    }
    return { label: l.label, carry: carry, sd: sd, spin: l.spin };
  }

  /* spec: { club, power 0.1-1, shape -1|0|1 (draw/straight/fade), traj -1|0|1 (low/normal/high), dir }
     Returns everything needed to sample launches quickly. */
  function prepare(profile, spec, surface) {
    var c = BY_ID[spec.club], d = profile.clubs[spec.club], lie = lieEffect(surface, spec.club, spec.power);
    var traj = spec.traj || 0, shape = spec.shape || 0, p = spec.power;
    var launch = c.launch * (traj < 0 ? 0.6 : 1) + (traj > 0 ? 5 : 0);
    var carry = Math.max(1.5, d.carry * p * lie.carry * (traj < 0 ? 0.9 : traj > 0 ? 0.94 : 1));
    var spin = c.spin * lie.spin * (traj < 0 ? 0.8 : traj > 0 ? 1.1 : 1) * (0.35 + 0.65 * p);
    var cal = calibrate(launch, spin, carry);
    var tilt = shape * 9, extra = (shape ? 1.12 : 1) * (traj ? 1.08 : 1) * (profile.nerves || 1) * (surface === S.SAND ? profile.sand || 1 : 1);
    return {
      dir: spec.dir, launch: launch, spin: spin, cal: cal, tilt: tilt,
      startOffset: -tilt * cal.curve,
      bias: d.bias,
      sdDeg: d.sdDeg * lie.sd * extra * (0.55 + 0.45 * p),
      // Partial swings lose distance control faster than direction.
      sdCarry: d.sdCarry / 100 * lie.sd * extra * (1 + 1.1 * (1 - p)),
      mishit: d.mishit * (surface === S.TEE || surface === S.FAIRWAY ? 1 : 1.5)
    };
  }

  function sample(q, rand) {
    var gd = P.gauss(rand), gc = P.gauss(rand), u = rand(), fat = u < q.mishit;
    var depth = rand();
    var ang = clamp(q.bias + q.sdDeg * gd * (fat ? 1.6 : 1), -45, 45);
    var f = clamp(1 + q.sdCarry * gc, 0.25, 1.5);
    if (fat) f *= 0.4 + 0.42 * depth;
    return {
      speed: q.cal.speed * Math.pow(f, 1 / q.cal.power),
      launch: Math.max(4, q.launch * (fat ? 0.7 : 1)),
      dir: q.dir + q.startOffset + 0.35 * ang,
      spin: q.spin,
      axis: clamp(q.tilt + 0.65 * ang / q.cal.curve, -50, 50),
      mishit: fat, ang: ang, f: f
    };
  }

  function centre(q) {
    return { speed: q.cal.speed, launch: q.launch, dir: q.dir + q.startOffset + 0.35 * q.bias, spin: q.spin, axis: clamp(q.tilt + 0.65 * q.bias / q.cal.curve, -50, 50) };
  }

  /* Execution error only. Green reading is left to the person playing, so direction is tighter
     than the all-in figure implied by Broadie's 50% make distances (5.8, 5.1, 3.8 ft). */
  function puttError(profile) {
    var h = clamp(profile.puttHcp, -6, 45);
    var pace = clamp(profile.paceHcp == null ? h : profile.paceHcp, -6, 45), n = profile.nerves || 1;
    return { sdDeg: (1.35 + 0.045 * h) * n, sdPace: (0.07 + 0.0025 * pace) * n };
  }

  /* ---------- Real data ---------- */

  // GPS trackers record where the ball finished. Work back to the carry that produces that total.
  function carryFromTotal(clubId, total) {
    var c = BY_ID[clubId], lo = total * 0.6, hi = total;
    for (var i = 0; i < 12; i++) {
      var m = (lo + hi) / 2, cal = calibrate(c.launch, c.spin, m);
      var end = P.shot({ x: 0, y: 0 }, { speed: cal.speed, launch: c.launch, dir: 0, spin: c.spin, axis: 0 }, CALM, RANGE, { dt: 0.04 });
      if (end.y < total) lo = m; else hi = m;
    }
    return (lo + hi) / 2;
  }

  // "7 iron", "7i", "jern 7", "7-jern", "Driver", "PW", "56°" ...
  function clubFromName(raw) {
    var s = String(raw || '').toLowerCase().replace(/["'.]/g, '').trim();
    if (!s || /putt/.test(s)) return null;
    if (/^(dr|d|1w|driver|drv|w1)$/.test(s) || /driver/.test(s)) return 'DR';
    var loft = s.match(/(4[4-9]|5\d|6[0-4])\s*(°|deg|grader|w)?/);
    if (loft) { var l = +loft[1]; return l <= 47 ? 'PW' : l <= 52 ? 'GW' : l <= 56 ? 'SW' : 'LW'; }
    if (/^(pw|p)$|pitch/.test(s)) return 'PW';
    if (/^(gw|aw|uw|g|a)$|gap|approach/.test(s)) return 'GW';
    if (/^(sw|s)$|sand/.test(s)) return 'SW';
    if (/^(lw|l)$|lob/.test(s)) return 'LW';
    var n = (s.match(/\d+/) || [])[0];
    if (!n) return null;
    n = +n;
    if (/w|wood|tre|kølle/.test(s) && !/iron|jern/.test(s)) return n <= 1 ? 'DR' : n <= 4 ? '3W' : '5W';
    if (/h|hy|resc/.test(s)) return '4H';
    if (n >= 2 && n <= 4) return '4H'; // long irons play like the hybrid slot
    return n >= 5 && n <= 9 ? n + 'I' : null;
  }

  function splitLine(line, sep) {
    var out = [], cur = '', q = false;
    for (var i = 0; i < line.length; i++) {
      var ch = line[i];
      if (ch === '"') q = !q; else if (ch === sep && !q) { out.push(cur.trim()); cur = ''; } else cur += ch;
    }
    out.push(cur.trim());
    return out;
  }

  // "12,5" "12.5 m" "8L" "L 8" "-8" "8 venstre" -> number, left is negative.
  function num(raw) {
    if (raw == null) return NaN;
    var s = String(raw).toLowerCase().trim(), m = s.replace(',', '.').match(/-?\d+(\.\d+)?/);
    if (!m) return NaN;
    var v = parseFloat(m[0]);
    return /l|v/.test(s.replace(/m\b|yds?|yards?/g, '')) ? -Math.abs(v) : v;
  }

  /* Parses pasted text or CSV: one row per shot, or one row per club.
     opts: { units: 'm'|'yd', distance: 'carry'|'total' }. A "carry"/"total" header wins over opts.distance. */
  function parseShots(text, opts) {
    opts = opts || {};
    var lines = String(text).split(/\r?\n/).filter(function (l) { return l.trim(); });
    if (!lines.length) return { shots: [], skipped: 0, error: 'There is nothing to import yet.' };
    var sep = [';', '\t', ','].sort(function (a, b) { return lines[0].split(b).length - lines[0].split(a).length; })[0];
    if (lines[0].indexOf(sep) < 0) sep = ' ';
    var head = splitLine(lines[0], sep).map(function (h) { return h.toLowerCase(); });
    var col = { club: -1, carry: -1, total: -1, dist: -1, side: -1 };
    head.forEach(function (h, i) {
      if (col.club < 0 && /club|kølle|kolle/.test(h) && !/speed|path|face/.test(h)) col.club = i;
      else if (col.side < 0 && /offline|side|lateral|avvik|deviation|left|right|dispersion/.test(h) && !/spin|angle/.test(h)) col.side = i;
      else if (col.carry < 0 && /carry/.test(h) && !/dev|std/.test(h)) col.carry = i;
      else if (col.total < 0 && /total/.test(h)) col.total = i;
      else if (col.dist < 0 && /dist|lengde|length|avg|average|meter|yard/.test(h)) col.dist = i;
    });
    var hasHead = col.club >= 0 && (col.carry >= 0 || col.total >= 0 || col.dist >= 0), kind = opts.distance || 'total';
    var useCol, start = 0;
    if (hasHead) {
      start = 1;
      if (col.carry >= 0) { useCol = col.carry; kind = 'carry'; }
      else if (col.total >= 0) { useCol = col.total; kind = 'total'; }
      else useCol = col.dist;
    } else {
      if (isFinite(num(head[head.length - 1])) === false) return { shots: [], skipped: lines.length, error: 'No club and distance columns found. Use a header like: club, distance, offline.' };
      col.club = 0; useCol = 1; col.side = 2;
    }
    var headUnits = head[useCol] || '', yd = /yd|yard/.test(headUnits) || (opts.units === 'yd' && !/\(m\)|meter|metre/.test(headUnits));
    var k = yd ? 0.9144 : 1, shots = [], skipped = 0;
    for (var i = start; i < lines.length; i++) {
      var f = sep === ' ' ? lines[i].trim().split(/\s+/) : splitLine(lines[i], sep);
      var id = clubFromName(f[col.club]), dist = Math.abs(num(f[useCol])) * k, side = col.side >= 0 ? num(f[col.side]) * k : NaN;
      if (!id || !(dist > 5 && dist < 360)) { skipped++; continue; }
      shots.push({ club: id, dist: dist, side: Math.abs(side) < 150 ? side : NaN });
    }
    return { shots: shots, skipped: skipped, kind: kind, error: shots.length ? null : 'No usable rows found. Each row needs a club and a distance.' };
  }

  function median(a) { var b = a.slice().sort(function (x, y) { return x - y; }), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; }

  /* Blends real shots into the profile. A handful of shots says a lot about distance but little about
     spread, so spread starts from the handicap default (worth 8 shots) and moves as shots add up. */
  function applyShots(profile, shots, kind) {
    var groups = {}, report = [];
    shots.forEach(function (s) { (groups[s.club] = groups[s.club] || []).push(s); });
    CLUBS.forEach(function (c) {
      var g = groups[c.id];
      if (!g) return;
      var base = defaults(c.id, profile.hcp, profile.driverCarry), med = median(g.map(function (s) { return s.dist; }));
      var solid = g.filter(function (s) { return s.dist > med * 0.78 && s.dist < med * 1.25; }), n = solid.length;
      if (!n) return;
      var mean = solid.reduce(function (a, s) { return a + s.dist; }, 0) / n;
      var d = {
        carry: Math.round(kind === 'carry' ? mean : carryFromTotal(c.id, mean)),
        bias: base.bias, sdDeg: base.sdDeg, sdCarry: base.sdCarry,
        mishit: (base.mishit * 20 + g.filter(function (s) { return s.dist <= med * 0.78; }).length) / (20 + g.length), n: g.length
      };
      var v = solid.reduce(function (a, s) { return a + Math.pow((s.dist / mean - 1) * 100, 2); }, 0);
      d.sdCarry = round1(Math.sqrt((8 * base.sdCarry * base.sdCarry + v) / (8 + n - 1)));
      var ang = solid.filter(function (s) { return isFinite(s.side); }).map(function (s) { return Math.atan2(s.side, s.dist) / DEG; });
      if (ang.length) {
        var m = ang.reduce(function (a, b) { return a + b; }, 0) / ang.length;
        var va = ang.reduce(function (a, b) { return a + (b - m) * (b - m); }, 0);
        d.bias = round1(m * ang.length / (ang.length + 4));
        d.sdDeg = round1(Math.sqrt((8 * base.sdDeg * base.sdDeg + va) / (8 + ang.length - 1)));
      }
      profile.clubs[c.id] = d;
      report.push({ club: c.id, n: g.length, sided: ang.length });
    });
    if (report.length) {
      profile.source = 'shots';
      fillGaps(profile);
    }
    return report;
  }

  // Clubs without data take their distance from the nearest clubs that have it.
  function fillGaps(profile) {
    var known = CLUBS.filter(function (c) { return profile.clubs[c.id].n > 0; });
    if (!known.length) return;
    CLUBS.forEach(function (c) {
      if (profile.clubs[c.id].n > 0) return;
      var up = known.filter(function (k) { return k.order < c.order; }).pop(), dn = known.filter(function (k) { return k.order > c.order; })[0], r;
      function s(k) { return profile.clubs[k.id].carry / k.ratio; }
      if (up && dn) { var t = (up.ratio - c.ratio) / (up.ratio - dn.ratio); r = s(up) * (1 - t) + s(dn) * t; } else r = s(up || dn);
      profile.clubs[c.id].carry = Math.round(r * c.ratio);
    });
    profile.driverCarry = profile.clubs.DR.carry;
  }

  /* Round stats, for apps that show percentages rather than shots.
     stats: { fairways 0-100, miss 'left'|'right'|'', putts per 18 } */
  function applyRoundStats(profile, stats) {
    var dr = profile.clubs.DR;
    if (stats.miss) {
      var side = stats.miss === 'left' ? -1 : 1;
      CLUBS.forEach(function (c) { if (!profile.clubs[c.id].n) profile.clubs[c.id].bias = side * (c.kind === 'wedge' ? 0.8 : 1.8); });
    }
    if (stats.fairways > 0) {
      // Assumes fairways about 32 m wide at driver distance.
      var half = Math.atan2(16, dr.carry * 1.08) / DEG, want = clamp(stats.fairways, 15, 92) / 100, lo = 0.8, hi = 25;
      for (var i = 0; i < 30; i++) { var m = (lo + hi) / 2, p = cdf((half - dr.bias) / m) - cdf((-half - dr.bias) / m); if (p > want) lo = m; else hi = m; }
      var scale = (lo + hi) / 2 / dr.sdDeg;
      CLUBS.forEach(function (c) {
        var d = profile.clubs[c.id];
        if (d.n) return;
        d.sdDeg = round1(clamp(d.sdDeg * (c.kind === 'wood' ? scale : 1 + (scale - 1) * 0.4), 1.5, 16));
      });
    }
    if (stats.putts > 0) profile.puttHcp = clamp((stats.putts - 31) / 0.22, -6, 45);
    profile.source = 'stats';
  }

  function cdf(z) {
    var t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2), x = Math.abs(z) / Math.SQRT2;
    var e = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
    return z >= 0 ? 0.5 * (1 + e) : 0.5 * (1 - e);
  }

  Golf.player = {
    CLUBS: CLUBS, BY_ID: BY_ID, bag: bag, longest: longest, knows: knows, defaults: defaults, createProfile: createProfile, defaultDriverCarry: defaultDriverCarry, prepare: prepare, sample: sample,
    centre: centre, lieEffect: lieEffect, puttError: puttError, parseShots: parseShots, applyShots: applyShots,
    applyRoundStats: applyRoundStats, clubFromName: clubFromName, carryFromTotal: carryFromTotal
  };
  if (typeof module !== 'undefined') module.exports = Golf;
})(typeof window !== 'undefined' ? window : globalThis);
