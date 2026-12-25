/* Game flow, controls and screens. */
(function (root) {
  'use strict';
  var Golf = root.Golf, P = Golf.physics, PL = Golf.player, C = Golf.course, Q = Golf.strategy, S = P.S, DEG = P.DEG;
  var KEY = 'golf.v1', MAX_STROKES = 10, GIMME = 0.45;
  var $ = function (id) { return document.getElementById(id); };
  var wide = root.matchMedia('(min-width: 900px) and (min-height: 521px)');
  var calm = root.matchMedia('(prefers-reduced-motion: reduce)');

  var LAND = {};
  LAND[S.GREEN] = ['green', '#8fd16a']; LAND[S.FRINGE] = ['fringe', '#6fae55']; LAND[S.FAIRWAY] = LAND[S.TEE] = ['fairway', '#4f9a45'];
  LAND[S.ROUGH] = ['rough', '#8a8a4a']; LAND[S.TREES] = ['trees', '#4a5d3a']; LAND[S.SAND] = ['bunker', '#e0c98f'];
  LAND.water = ['water', '#3aa0d8']; LAND.ob = ['out of bounds', '#f2f2f2'];

  var store = load(), scene = null, map = null, hole = null, round = null, cur = null, me = store.profile;
  var spec = { club: 'DR', power: 1, shape: 0, traj: 0, dir: 0 }, putt = { dir: 0, len: 1 }, aimDist = 0, locked = false;
  var mode = 'aim', pattern = null, caddie = null, trail = null, zoom = 'near', cancelAdvice = null, cam = null, anim = null, loop = 0, refine = 0;

  function load() {
    var s = {};
    try { s = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { /* private mode or damaged data: start fresh */ }
    s.profile = s.profile || PL.createProfile(18);
    s.settings = Object.assign({ tee: 'yellow', units: 'm', assist: 'full' }, s.settings);
    return s;
  }
  function save() { if (round) store[round.career ? 'careerRound' : 'round'] = round; try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { /* storage unavailable */ } }

  /* ---------- Formatting ---------- */
  function yards() { return store.settings.units === 'yd'; }
  function toU(m) { return yards() ? m / 0.9144 : m; }
  function fromU(v) { return yards() ? v * 0.9144 : v; }
  function len(m) { var v = toU(m); return (Math.abs(v) < 10 ? v.toFixed(1) : Math.round(v)) + (yards() ? ' yd' : ' m'); }
  function signed(v) { var a = Math.abs(v) < 0.05 ? 0 : v; return a === 0 ? '0.0' : (a > 0 ? '+' : '\u2212') + Math.abs(a).toFixed(1); }
  function toPar(d) { return d === 0 ? 'E' : d > 0 ? '+' + d : '\u2212' + -d; }
  function pct(v) { return Math.round(v * 100) + '%'; }
  function el(tag, text, cls) { var e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; }
  function short(c) { return PL.BY_ID[c].name; }

  /* ---------- Round ---------- */
  function newRound(holes) {
    round = { seed: (Math.random() * 1e6) | 0, holes: holes, pos: 0, scores: [], log: [], strokes: 0, ball: null };
    enter();
  }

  // Career rounds can start part way, after simulated holes.
  function careerRound() {
    var c = store.career, e = c.event, open = store.careerRound;
    if (open && !open.done && open.seed === e.seed) { round = open; if (round.finished) { advance(); return; } enter(); return; }
    round = { career: true, tee: e.tee, seed: e.seed, holes: [0, 1, 2, 3, 4, 5, 6, 7, 8], pos: e.scores.length, log: [], strokes: 0, ball: null,
      scores: e.scores.map(function (n, i) { return { hole: i, par: C.HOLES[i].par, strokes: n }; }) };
    enter();
  }

  function enter() {
    $('start').hidden = $('hub').hidden = true; $('game').hidden = false;
    var no = round.holes[round.pos];
    me = round.career ? Golf.career.profile(store.career, { late: no >= 6, event: store.career.event.event }) : store.profile;
    if (!map) {
      map = Golf.map.create($('map'));
      try { scene = Golf.scene.create($('gl')); } catch (e) { console.error(e); scene = null; }
      if (!scene) { $('btn-pane').hidden = true; $('pane-view').hidden = true; }
    }
    hole = C.build(no, round.tee || store.settings.tee, round.seed + no);
    if (scene) scene.setHole(hole);
    cur = round.ball || { x: hole.tee.x, y: hole.tee.y, surface: S.TEE };
    cur.wind = Golf.career.wind(round.seed, no);
    setup();
    if (round.strokes === 0) {
      var lead = '';
      if (round.career && store.career.event.event && round.pos > 0) {
        var rows = Golf.career.board(store.career, round.pos), mine = rows.filter(function (x) { return x.me; })[0];
        lead = 'You are ' + Golf.career.ord(mine.pos) + (mine.pos > 1 ? ', ' + (mine.total - rows[0].total) + ' behind ' + rows[0].name : ' and leading') + '. ';
      }
      toast(lead + hole.note, 5000);
    }
  }

  function sit() { return { ball: cur, surface: cur.surface, hole: hole, wind: cur.wind, profile: me }; }
  function isPutt() { return cur.surface === S.GREEN; }
  function toPin() { return Q.dist(cur, hole.pin); }

  function setup() {
    mode = 'aim'; caddie = null; trail = null; pattern = null; anim = null; locked = false;
    round.ball = { x: cur.x, y: cur.y, surface: cur.surface };
    save();
    $('review').hidden = true; $('dock').hidden = false; $('skip').hidden = true;
    var d = toPin(), dir = Q.bearing(cur, hole.pin);
    zoom = 'near';
    spec.shape = 0; spec.traj = 0;
    if (isPutt()) { putt = { dir: dir, len: d * 1.04 + 0.35 }; }
    else {
      var reach = Math.min(d, me.clubs[PL.longest(me, cur.surface).id].carry);
      if (d - reach > 25) {
        // Long holes start with the aim down the middle of the hole.
        var ln = hole.line, here = hole.along(cur.x, cur.y).i, i = here + 1;
        while (i < ln.length - 1 && Q.dist(cur, { x: ln[i][0], y: ln[i][1] }) < reach) i++;
        dir = Q.bearing(cur, { x: ln[i][0], y: ln[i][1] });
      }
      setAim(dir, reach);
    }
    $('club-box').querySelectorAll('.step').forEach(function (b) { b.hidden = false; });
    $('club-down').setAttribute('aria-label', isPutt() ? 'Softer putt' : 'Shorter club');
    $('club-up').setAttribute('aria-label', isPutt() ? 'Firmer putt' : 'Longer club');
    $('types').hidden = $('swing').hidden = isPutt();
    $('odds').hidden = !isPutt() && store.settings.assist === 'off';
    $('btn-hit').textContent = isPutt() ? 'Putt' : 'Hit'; $('btn-caddie').disabled = false;
    showPane('map');
    layout();
    refresh(true);
  }

  function setAim(dir, dist) {
    spec.dir = dir; aimDist = dist;
    if (locked) return;
    var best = null, cl = me.clubs;
    var bag = PL.bag(me), last = bag[bag.length - 1].id, chip = bag.some(function (c) { return c.id === 'SW'; }) ? 'SW' : last;
    if (dist < cl[last].carry) { spec.club = chip; spec.power = Math.max(0.1, Math.min(1, dist / cl[chip].carry)); return; }
    bag.forEach(function (c) {
      if (c.id === 'DR' && cur.surface !== S.TEE) return;
      var e = Math.abs(cl[c.id].carry - dist);
      if (!best || e < best.e) best = { id: c.id, e: e };
    });
    spec.club = best.id; spec.power = 1;
  }

  function aimPoint() {
    var d = isPutt() ? putt.len : me.clubs[spec.club].carry * spec.power, a = (isPutt() ? putt.dir : spec.dir) * DEG;
    return { x: cur.x + Math.sin(a) * d, y: cur.y + Math.cos(a) * d };
  }

  /* ---------- Layout and drawing ---------- */
  function showPane(p) {
    $('game').dataset.pane = scene ? p : 'map';
    $('btn-pane').textContent = p === 'map' ? 'View' : 'Map';
  }

  function layout() {
    if (!hole) return;
    var dock = $('review').hidden ? $('dock') : $('review');
    $('game').style.setProperty('--dock-h', dock.offsetHeight + 'px');
    var pts = [], d = toPin(), drv = me.clubs[PL.longest(me, S.TEE).id].carry, cut = zoom === 'near' && d > drv * 1.45 ? drv * 1.35 : 1e9;
    var last = null;
    if (!isPutt()) {
      var here = hole.along(cur.x, cur.y).i;
      hole.line.forEach(function (p, i) { if (i > here) { var q = { x: p[0], y: p[1] }; if (Q.dist(cur, q) < cut) { pts.push(q); last = q; } } });
    }
    if (cut === 1e9 || !last) pts.push(hole.pin);
    if (caddie && !caddie.putt) [caddie.you, caddie.best].forEach(function (r) { if (r) r.pts.slice(0, 40).forEach(function (p) { if (Q.dist(cur, { x: p[0], y: p[1] }) < d * 1.4 + 30) pts.unshift({ x: p[0], y: p[1] }); }); });
    $('btn-zoom').hidden = isPutt() || d <= drv * 1.45;
    $('btn-zoom').textContent = zoom === 'near' ? 'Whole hole' : 'Landing area';
    map.frame(hole, cur, pts, isPutt() ? Math.max(1.2, d * 0.32) : d < 60 ? Math.max(9, d * 0.35) : Math.max(22, Math.min(46, d * 0.22)), scene);
    if (scene && (!anim)) aimCam();
    drawMap();
  }

  function drawMap() {
    if (!map || !hole) return;
    var aiming = mode === 'aim', o = { ball: cur, pin: hole.pin, putt: isPutt(), trail: trail };
    if (aiming) {
      o.aim = aimPoint();
      if (isPutt()) { o.label = len(putt.len); if (store.settings.assist !== 'off') o.errors = PL.puttError(me); }
      else { o.label = len(me.clubs[spec.club].carry * spec.power); if (store.settings.assist !== 'off') o.pattern = pattern; if (caddie) o.best = caddie.best; }
    } else if (mode === 'review') {
      o.ballNow = trail && trail.length ? { x: trail[trail.length - 1][0], y: trail[trail.length - 1][1] } : null;
      if (caddie && !caddie.putt) { o.pattern = caddie.you; if (caddie.cost > 0.04) o.best = caddie.best; }
    }
    map.draw(o);
  }

  function refresh(now) {
    if (mode !== 'aim') return;
    if (!isPutt() && store.settings.assist !== 'off') {
      var s = sit();
      if (store.settings.assist === 'stock') s.wind = { x: 0, y: 0 };
      pattern = Q.evaluate(s, copy(spec), now ? 260 : 70, 5);
      if (!now) { clearTimeout(refine); refine = setTimeout(function () { refresh(true); }, 140); }
    }
    hud(); drawMap(); aimCam();
  }
  function copy(o) { return JSON.parse(JSON.stringify(o)); }

  function hud() {
    var d = toPin(), rise = hole.land.height(hole.pin.x, hole.pin.y) - hole.land.height(cur.x, cur.y);
    $('hud-hole').textContent = 'Hole ' + (hole.index + 1) + ', par ' + hole.par;
    var up = Math.abs(rise) < (isPutt() ? 0.05 : 1) ? '' : isPutt() ? ', ' + Math.round(Math.abs(rise) * 100) + ' cm ' + (rise > 0 ? 'up' : 'down') : ', ' + len(Math.round(Math.abs(rise))).replace('.0', '') + (rise > 0 ? ' up' : ' down');
    $('hud-info').textContent = len(d) + ' to pin' + up;
    var w = cur.wind, ang = (Math.atan2(w.x, w.y) - map.angle()) / DEG;
    $('wind-arrow').setAttribute('transform', 'rotate(' + ang.toFixed(0) + ' 12 12)');
    $('hud-windtext').textContent = Math.round(w.speed) + ' m/s';
    var rel = ((ang % 360) + 360) % 360, words = ['helping', 'helping, to the right', 'to the right', 'into you, to the right', 'into you', 'into you, to the left', 'to the left', 'helping, to the left'];
    $('hud-wind').title = 'Wind ' + words[Math.round(rel / 45) % 8];
    var done = round.scores.reduce(function (a, s) { return a + s.strokes - s.par; }, 0);
    $('hud-score').textContent = toPar(done);
    $('btn-card').setAttribute('aria-label', 'Scorecard. ' + toPar(done) + ' so far');

    if (isPutt()) {
      $('club-name').textContent = 'Putter';
      $('club-dist').textContent = 'Pace for ' + len(putt.len);
      $('odds-bar').hidden = true;
      $('odds-text').textContent = 'Arrows run downhill. Aim for the break.';
      return;
    }
    $('odds-bar').hidden = false;
    $('club-name').textContent = short(spec.club);
    $('club-dist').textContent = 'Carries ' + len(me.clubs[spec.club].carry * spec.power);
    $('swing-val').textContent = pct(spec.power); $('power').value = Math.round(spec.power * 100);
    [['seg-shape', 'shape'], ['seg-traj', 'traj']].forEach(function (a) {
      $(a[0]).querySelectorAll('button').forEach(function (b) { var on = +b.dataset.v === spec[a[1]]; var need = { shape: { '-1': 'draw', 1: 'fade' }, traj: { '-1': 'low', 1: 'high' } }[a[1]][b.dataset.v]; b.disabled = !!need && !PL.knows(me, need); b.title = b.disabled ? 'Learn this shot on the range' : ''; b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1; });
    });
    if (pattern) odds(pattern);
  }

  function odds(r) {
    var bar = $('odds-bar'), rows = merge(r.hit);
    bar.textContent = '';
    rows.forEach(function (x) { var i = el('i'); i.style.width = x.p * 100 + '%'; i.style.background = x.col; bar.appendChild(i); });
    $('odds-text').textContent = rows.filter(function (x) { return x.p >= 0.015; }).sort(function (a, b) { return penal(b) - penal(a) || b.p - a.p; }).slice(0, 4).map(function (x) { return x.name + ' ' + pct(x.p); }).join('  ');
  }
  // Penalties are listed first, so a narrow screen never hides them.
  function penal(x) { return x.name === 'water' || x.name === 'out of bounds' ? 1 : 0; }
  function merge(hit) {
    var by = {};
    Object.keys(hit).forEach(function (k) { var l = LAND[k]; if (!l) return; by[l[0]] = by[l[0]] || { name: l[0], col: l[1], p: 0 }; by[l[0]].p += hit[k]; });
    return ['green', 'fringe', 'fairway', 'rough', 'trees', 'bunker', 'water', 'out of bounds'].map(function (n) { return by[n]; }).filter(Boolean);
  }

  /* ---------- Camera ---------- */
  function viewSize() {
    var c = $('gl'), k = Math.min(root.devicePixelRatio || 1, wide.matches ? 1.5 : 2);
    return { w: Math.max(2, Math.round(c.clientWidth * k)), h: Math.max(2, Math.round(c.clientHeight * k)), k: k };
  }
  function place(x, y, z, yaw, pitch, focus) {
    var v = viewSize();
    cam = { x: x, y: y, z: Math.max(z, hole.land.height(x, y) + 0.9), yaw: yaw, pitch: pitch, w: v.w, h: v.h, k: v.k, fov: (v.h > v.w ? 62 : 46) * DEG, time: performance.now() / 1000, focus: focus, wind: cur.wind };
  }
  function aimCam() {
    if (!scene || anim || !hole) return;
    var p = isPutt(), dir = (p ? putt.dir : spec.dir) * DEG, back = p ? 2.6 + toPin() * 0.10 : 6.5, up = p ? 1.35 + toPin() * 0.03 : 2.5, z = hole.land.height(cur.x, cur.y);
    place(cur.x - Math.sin(dir) * back, cur.y - Math.cos(dir) * back, z + up, dir, p ? -0.24 : -0.09, cur);
    if (mode === 'aim' || mode === 'review') wake();
  }

  function wake() { if (!loop) loop = requestAnimationFrame(tick); }
  function visibleView() { return scene && !$('game').hidden && (wide.matches || $('game').dataset.pane === 'view'); }
  function tick(t) {
    loop = 0;
    if ($('game').hidden) return;
    if (anim) stepAnim(t);
    if (visibleView() && cam) {
      cam.time = t / 1000;
      scene.render(cam); overlay(t);
      // Idle scenes only move water, sky and flag, so stop altogether when motion is unwanted.
      if (!anim && !calm.matches) setTimeout(wake, 50);
    }
    if (anim) wake();
  }

  function overlay(t) {
    var c = $('overlay'), g = c.getContext('2d'), k = cam.k;
    if (c.width !== cam.w || c.height !== cam.h) { c.width = cam.w; c.height = cam.h; }
    g.clearRect(0, 0, c.width, c.height);
    if (isPutt() && mode !== 'review') slopeDots(g, t, k);
    if (mode === 'aim') {
      var a = aimPoint(), n = 26, dash = [];
      for (var i = 1; i <= n; i++) { var f = i / n; dash.push(scene.project(cur.x + (a.x - cur.x) * f, cur.y + (a.y - cur.y) * f, hole.land.height(cur.x + (a.x - cur.x) * f, cur.y + (a.y - cur.y) * f) + 0.02)); }
      g.fillStyle = '#ff71ce';
      dash.forEach(function (p) { if (p) { g.globalAlpha = 0.8; g.beginPath(); g.arc(p.x, p.y, Math.max(1.4 * k, Math.min(3 * k, p.k * 0.05)), 0, 7); g.fill(); } });
      g.globalAlpha = 1;
      var m = scene.project(a.x, a.y, hole.land.height(a.x, a.y));
      if (m) {
        g.strokeStyle = '#fff'; g.lineWidth = 2 * k; g.beginPath(); g.moveTo(m.x, m.y); g.lineTo(m.x, m.y - 40 * k); g.stroke();
        text(g, isPutt() ? len(putt.len) : len(me.clubs[spec.club].carry * spec.power), m.x, m.y - 50 * k, k);
      }
      var fp = scene.project(hole.pin.x, hole.pin.y, hole.land.height(hole.pin.x, hole.pin.y) + 2.3);
      if (fp && !isPutt() && fp.x > 0 && fp.x < cam.w) text(g, len(toPin()), fp.x, fp.y - 14 * k, k, '#fffb96');
    }
    var b = cur, z = hole.land.height(cur.x, cur.y), shown = trail;
    if (anim) { var q = anim.path[anim.i]; b = { x: q[0], y: q[1] }; z = q[2]; shown = anim.path.slice(0, anim.i + 1); }
    else if (mode === 'review' && trail) { q = trail[trail.length - 1]; b = { x: q[0], y: q[1] }; z = q[2]; }
    if (shown && mode !== 'aim') {
      g.lineJoin = 'round'; g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 2.4 * k; g.beginPath();
      var pen = false, st = Math.max(1, Math.floor(shown.length / 160));
      for (i = 0; i < shown.length; i += st) { var s = scene.project(shown[i][0], shown[i][1], shown[i][2] + 0.03); if (!s || s.d < 1.5) { pen = false; continue; } g[pen ? 'lineTo' : 'moveTo'](s.x, s.y); pen = true; }
      g.stroke();
    }
    if (anim && anim.holed && anim.i >= anim.path.length - 1) return;
    var gp = scene.project(b.x, b.y, hole.land.height(b.x, b.y) + 0.005), bp = scene.project(b.x, b.y, z + 0.0214);
    if (!bp) return;
    var r = Math.max(2.4 * k, bp.k * 0.0214);
    if (gp) { g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.ellipse(gp.x + r * 0.4, gp.y, r * 1.1, r * 0.4, 0, 0, 7); g.fill(); }
    var gr = g.createRadialGradient(bp.x - r * 0.3, bp.y - r * 0.4, r * 0.1, bp.x, bp.y, r);
    gr.addColorStop(0, '#fff'); gr.addColorStop(1, '#bfc4cc'); g.fillStyle = gr; g.beginPath(); g.arc(bp.x, bp.y, r, 0, 7); g.fill();
  }
  function text(g, s, x, y, k, col) {
    g.font = '700 ' + 13 * k + 'px "JetBrains Mono", monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 4 * k; g.lineJoin = 'round'; g.strokeStyle = 'rgba(8,8,16,.75)'; g.strokeText(s, x, y); g.fillStyle = col || '#fff'; g.fillText(s, x, y);
  }
  // Dots drift the way the green falls, faster where it is steeper.
  function slopeDots(g, t, k) {
    var gr = [0, 0], d = toPin(), dir = Q.bearing(cur, hole.pin) * DEG, c = Math.cos(dir), s = Math.sin(dir), gap = Math.max(0.5, d / 9);
    g.fillStyle = '#fffb96';
    for (var v = -1; v < d / gap + 3; v++) for (var u = -5; u <= 5; u++) {
      var x = cur.x + u * gap * c + v * gap * s, y = cur.y - u * gap * s + v * gap * c;
      if (hole.land.surface(x, y) !== S.GREEN) continue;
      hole.land.grad(x, y, gr);
      var ph = calm.matches ? 0.8 : (t / 2400 + ((u * 7 + v * 3) % 5) / 5 + 2) % 1, m = gap * 16 * ph;
      var p = scene.project(x - gr[0] * m, y - gr[1] * m, hole.land.height(x - gr[0] * m, y - gr[1] * m) + 0.01);
      if (!p) continue;
      g.globalAlpha = Math.sin(ph * Math.PI) * 0.9; g.beginPath(); g.arc(p.x, p.y, Math.max(1.3 * k, Math.min(3 * k, p.k * 0.018)), 0, 7); g.fill();
    }
    g.globalAlpha = 1;
  }

  /* ---------- Hitting ---------- */
  function hit() {
    if (mode !== 'aim') return;
    var s = sit(), path = [], end, e, adviceSpec;
    if (cancelAdvice) cancelAdvice();
    clearTimeout(refine);
    var before = Q.expected(cur.surface, toPin(), me.hcp, me.puttHcp);
    caddie = null;
    if (isPutt()) {
      e = PL.puttError(me); adviceSpec = copy(putt);
      end = P.putt(cur, putt.dir + e.sdDeg * P.gauss(Math.random), Math.max(0.05, putt.len * (1 + e.sdPace * P.gauss(Math.random))), hole.land, { path: path });
      caddie = Q.advisePutt(s, adviceSpec);
    } else {
      adviceSpec = copy(spec);
      var q = PL.prepare(me, spec, cur.surface), l = PL.sample(q, Math.random), gust = 1 + 0.18 * P.gauss(Math.random);
      end = P.shot(cur, l, { x: cur.wind.x * gust, y: cur.wind.y * gust }, hole.land, { path: path, rand: Math.random });
      end.launch = l;
      cancelAdvice = Q.advise(s, adviceSpec, function (r) { caddie = r; cancelAdvice = null; if (mode === 'review') verdict(); });
    }
    var out = Q.settle(end, cur, cur.surface, hole.land);
    mode = 'fly'; pattern = null; trail = path;
    cur.pending = { end: end, out: out, before: before, spec: adviceSpec, wasPutt: isPutt() };
    $('dock').hidden = true; $('toast').hidden = true;
    if (scene) showPane('view');
    $('skip').hidden = false;
    layoutStageOnly();
    anim = { path: path, i: 0, start: 0, holed: end.holed, putt: isPutt(), fly: end.flightSteps, wait: 0 };
    if (!scene || calm.matches) finish(); else wake();
  }
  function layoutStageOnly() { drawMap(); }

  function stepAnim(t) {
    var a = anim;
    if (!a.start) a.start = t;
    var sec = (t - a.start) / 1000, rate = a.putt ? 1.15 : 1.5;
    a.i = Math.min(a.path.length - 1, Math.floor(sec * rate / 0.02));
    var p = a.path[a.i], from = a.path[0], end = a.path[a.path.length - 1];
    var dx = p[0] - from[0], dy = p[1] - from[1], d = Math.sqrt(dx * dx + dy * dy), total = Math.sqrt(Math.pow(end[0] - from[0], 2) + Math.pow(end[1] - from[1], 2));
    if (!a.putt) {
      // Stay behind the ball at first, then follow it down.
      var dir = Math.atan2(end[0] - from[0], end[1] - from[1]), back = Math.min(26, 6 + total * 0.12), f = Math.max(0, d - back) / Math.max(1, total), ease = f * f * (3 - 2 * f);
      var trailD = Math.max(-6.5, Math.min(d - back, ease * total * 1.05)), cx = from[0] + Math.sin(dir) * trailD, cy = from[1] + Math.cos(dir) * trailD;
      var tz = Math.max(hole.land.height(cx, cy) + 2.5 + Math.min(9, total * 0.05) * Math.min(1, ease * 2), cam ? cam.z * 0.9 + p[2] * 0.05 : 0);
      if (cam) { cx = cam.x + (cx - cam.x) * 0.12; cy = cam.y + (cy - cam.y) * 0.12; tz = cam.z + (tz - cam.z) * 0.10; }
      var gx = p[0] - cx, gy = p[1] - cy, gd = Math.max(2, Math.sqrt(gx * gx + gy * gy));
      place(cx, cy, tz, turn(cam.yaw, Math.atan2(gx, gy), 0.16), cam.pitch + (Math.max(-0.75, Math.min(0.42, Math.atan2(p[2] - tz, gd))) - cam.pitch) * 0.14, { x: p[0], y: p[1] });
    }
    if (a.i >= a.path.length - 1) { if (!a.wait) a.wait = t; if (t - a.wait > 550) finish(); }
  }
  function turn(a, b, k) { var d = ((b - a + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI; return a + d * k; }

  function finish() {
    if (mode !== 'fly') return;
    anim = null; mode = 'review'; $('skip').hidden = true;
    var n = cur.pending, o = n.out, gimme = !o.holed && !o.penalty && o.surface === S.GREEN && Q.dist(o, hole.pin) < GIMME;
    round.strokes += o.strokes + (gimme ? 1 : 0);
    n.gimme = gimme;
    n.over = o.holed || gimme || round.strokes >= MAX_STROKES;
    if (round.strokes > MAX_STROKES) round.strokes = MAX_STROKES;
    // Bank the result now, so closing the page cannot replay the shot.
    if (n.over) round.scores.push({ hole: hole.index, par: hole.par, strokes: round.strokes, picked: !(o.holed || gimme) });
    else round.ball = { x: o.x, y: o.y, surface: o.surface };
    round.finished = n.over;
    save();
    $('review').hidden = false;
    headline(); showPane('map');
    $('btn-next').disabled = !caddie;
    if (caddie) verdict(); else { $('rv-why').textContent = 'Working out what your best option was\u2026'; layout(); }
  }

  function headline() {
    var n = cur.pending, o = n.out, d = Q.dist(o, hole.pin), t, sub = '';
    if (o.holed || n.gimme || n.over) {
      var r = round.strokes - hole.par, names = { '-3': 'Albatross', '-2': 'Eagle', '-1': 'Birdie', 0: 'Par', 1: 'Bogey', 2: 'Double bogey' };
      t = !(o.holed || n.gimme) ? 'Picked up at ' + round.strokes : round.strokes === 1 ? 'Hole in one' : (names[r] || round.strokes + ' strokes');
      if (n.gimme) sub = 'Left ' + Math.round(d * 100) + ' cm. That one is given.';
    } else if (o.penalty) {
      t = o.penalty === 'water' ? 'In the water' : 'Out of bounds';
      sub = 'One penalty stroke. ' + (o.penalty === 'water' ? 'You drop ' + len(d) + ' from the pin.' : 'You play again from the same spot.');
    } else if (n.wasPutt) { t = 'Missed'; sub = len(d) + ' left.'; }
    else {
      var where = (LAND[o.surface] || LAND[S.ROUGH])[0];
      t = ({ green: 'On the green', fringe: 'On the fringe', fairway: 'On the fairway', rough: 'In the rough', trees: 'In the trees', bunker: 'In the bunker' })[where];
      sub = 'Finished ' + len(Q.dist(cur, o)) + ' away, ' + len(d) + ' from the pin.' + (n.end.hitTree ? ' It clipped a tree.' : n.end.launch.mishit ? ' You caught it badly.' : '');
    }
    $('rv-title').textContent = t; $('rv-sub').textContent = sub; $('rv-sub').hidden = !sub;
    $('rv-nums').textContent = ''; $('rv-why').textContent = ''; $('rv-legend').hidden = true;
    $('btn-next').textContent = n.over ? (round.pos < round.holes.length - 1 ? 'Next hole' : 'See how you did') : 'Next shot';
  }

  function verdict() {
    var n = cur.pending, o = n.out, r = caddie, you = r.you, best = r.best;
    if (n.judged) return;
    n.judged = true;
    $('btn-next').disabled = false; $('btn-next').focus({ preventScroll: true });
    var after = o.holed ? 0 : n.gimme ? 1 : Q.expected(o.surface, Q.dist(o, hole.pin), me.hcp, me.puttHcp);
    var swing = o.strokes + after - you.mean, cost = Math.max(0, r.cost);
    var why = explain(n, r, cost), g = cost < 0.04 ? 'Smart' : cost < 0.12 ? 'Fine' : cost < 0.3 ? 'Loose' : 'Costly';
    nums([['Decision', cost < 0.04 ? 'Smart' : g + ', ' + '\u2212' + cost.toFixed(2)], ['Swing', Math.abs(swing) < 0.05 ? 'As expected' : (swing < 0 ? '+' : '\u2212') + Math.abs(swing).toFixed(2)]]);
    $('rv-why').textContent = why.text + (cost < 0.04 && swing > 0.35 ? ' Same choice again next time: this one was the swing, not the plan.' : !r.putt && cost >= 0.12 && swing < -0.2 ? ' You got away with it.' : '');
    $('rv-legend').hidden = r.putt || cost <= 0.04;
    round.log.push({ hole: hole.index, shot: round.strokes, cost: cost, swing: swing, tag: why.tag, text: why.text, putt: !!r.putt });
    save(); layout();
  }
  function nums(rows) {
    var d = $('rv-nums'); d.textContent = '';
    rows.forEach(function (x) { var w = el('div'); w.append(el('dt', x[0]), el('dd', x[1])); d.appendChild(w); });
  }

  function sideWord(m) { return len(Math.abs(m)) + (m < 0 ? ' left' : ' right'); }
  function risk(r) { return (r.hit.water || 0) + (r.hit.ob || 0); }
  function onGreen(r) { return r.hit[S.GREEN] || 0; }

  function describe(b, you) {
    var part = b.spec.power < 0.97 ? 'a ' + pct(b.spec.power) + ' ' : '', low = b.spec.traj < 0 ? ', kept low' : '';
    var reach = me.clubs[b.spec.club].carry * b.spec.power, d = Math.tan((b.spec.dir - you.spec.dir) * DEG) * reach;
    var name = short(b.spec.club), same = b.spec.club === you.spec.club && Math.abs(b.spec.power - you.spec.power) < 0.06;
    var line = Math.abs(d) < Math.max(1.5, reach * 0.02) ? 'on your line' : sideWord(d) + ' of your line';
    return same ? 'the same shot aimed ' + line : part + name.charAt(0).toLowerCase() + name.slice(1) + low + ', ' + line;
  }

  function explain(n, r, cost) {
    if (r.putt) {
      var d = toPin(), off = Math.tan((r.best.dir - Q.bearing(cur, hole.pin)) * DEG) * d * 100;
      var read = Math.abs(off) < 2 ? 'It was close to straight' : 'The read was ' + (Math.abs(off) < 100 ? Math.round(Math.abs(off)) + ' cm ' : len(Math.abs(off) / 100) + ' ') + (off < 0 ? 'left' : 'right') + ' of the cup';
      var t = read + ', with pace for ' + len(r.best.len) + '. You hole that ' + pct(r.best.make) + ' of the time' + (cost >= 0.04 ? ', and ' + pct(r.you.make) + ' the way you hit it.' : '.');
      return { text: t, tag: cost < 0.04 ? null : Math.abs(r.you.len - r.best.len) / r.best.len > 0.15 ? 'pace' : 'read' };
    }
    var y = r.you, b = r.best;
    if (cost < 0.04) {
      var top = merge(y.hit).sort(function (a, c) { return c.p - a.p; })[0];
      return { tag: null, text: 'Nothing beats this by enough to matter. From here you find ' + (top.name === 'out of bounds' ? top.name : 'the ' + top.name) + ' ' + pct(top.p) + ' of the time.' };
    }
    var alt = 'The caddie liked ' + describe(b, y) + '. ', dr = risk(y) - risk(b), sand = (y.hit[S.SAND] || 0) - (b.hit[S.SAND] || 0), tr = (y.hit[S.TREES] || 0) - (b.hit[S.TREES] || 0), gr = onGreen(b) - onGreen(y);
    if (dr > 0.04) return { tag: 'penalty', text: alt + 'Your choice costs a penalty ' + pct(risk(y)) + ' of the time. That one: ' + pct(risk(b)) + '.' };
    if (tr > 0.07) return { tag: 'trees', text: alt + 'Yours ends in the trees ' + pct(y.hit[S.TREES] || 0) + ' of the time, against ' + pct(b.hit[S.TREES] || 0) + '.' };
    if (gr > 0.05) return { tag: 'green', text: alt + 'It holds the green ' + pct(onGreen(b)) + ' of the time. Yours does ' + pct(onGreen(y)) + '.' };
    if (sand > 0.05) return { tag: 'sand', text: alt + 'Yours finds a bunker ' + pct(y.hit[S.SAND] || 0) + ' of the time, against ' + pct(b.hit[S.SAND] || 0) + '.' };
    if (y.left - b.left > 6) return { tag: 'short', text: alt + 'It leaves ' + len(b.left) + ' on average. Yours leaves ' + len(y.left) + ', with just as much trouble.' };
    return { tag: 'other', text: alt + 'It saves a little on average, mostly by leaving easier next shots.' };
  }

  function next() {
    if (mode !== 'review') return;
    var n = cur.pending;
    if (!n.over) { cur = { x: n.out.x, y: n.out.y, surface: n.out.surface, wind: cur.wind }; setup(); return; }
    advance();
  }
  function advance() {
    round.finished = false; round.strokes = 0; round.ball = null;
    if (round.career) store.career.event.scores = round.scores.map(function (x) { return x.strokes; });
    if (round.pos < round.holes.length - 1) { round.pos++; save(); enter(); } else { round.done = true; save(); card(true); }
  }

  function askCaddie() {
    if (mode !== 'aim') return;
    var b = $('btn-caddie'); b.disabled = true;
    if (isPutt()) {
      var r = Q.advisePutt(sit(), null);
      putt = { dir: r.best.dir, len: r.best.len };
      toast('Aim set to the caddie\u2019s read. You hole it ' + pct(r.best.make) + ' of the time.', 5000); refresh(true); return;
    }
    toast('Thinking\u2026', 8000);
    cancelAdvice = Q.advise(sit(), null, function (r) {
      cancelAdvice = null; if (mode !== 'aim') return;
      spec = copy(r.best.spec); locked = true; caddie = null;
      toast(short(spec.club) + (spec.power < 0.97 ? ' at ' + pct(spec.power) : '') + '. Aim set for you.' + (risk(r.best) > 0.02 ? ' Still ' + pct(risk(r.best)) + ' penalty risk.' : ''), 5000); refresh(true);
    });
  }

  var toastTimer = 0;
  function toast(s, ms) { var t = $('toast'); t.textContent = s; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.hidden = true; }, ms || 3000); }

  /* ---------- Scorecard ---------- */
  function card(final) {
    var b = $('card-body'), played = round.scores, strokes = played.reduce(function (a, s) { return a + s.strokes; }, 0), par = played.reduce(function (a, s) { return a + s.par; }, 0);
    var log = round.log, lost = log.reduce(function (a, l) { return a + l.cost; }, 0), swing = log.reduce(function (a, l) { return a + l.swing; }, 0);
    b.textContent = '';
    $('cd-h').textContent = final ? 'How you did' : 'Scorecard';
    $('card-done').textContent = final ? (round.career ? 'See the results' : 'Back to the clubhouse') : 'Back to the course';
    if (played.length) b.append(el('p', strokes + ' (' + toPar(strokes - par) + ')', 'big'));
    if (log.length) {
      b.append(el('p', 'Decisions cost you ' + lost.toFixed(1) + ' strokes. Your swings were worth ' + (Math.abs(swing) < 0.05 ? 'nothing either way' : Math.abs(swing).toFixed(1) + (swing < 0 ? ' better' : ' worse') + ' than your average') + '.'));
      var worst = log.filter(function (l) { return l.cost >= 0.08; }).sort(function (x, y) { return y.cost - x.cost; }).slice(0, 3);
      var tips = advice(log);
      if (tips.length) { b.append(el('h3', 'Work on')); var u = el('ul', null, 'tips'); tips.forEach(function (t) { u.append(el('li', t)); }); b.append(u); }
      if (worst.length) {
        b.append(el('h3', 'Most expensive decisions')); var o = el('ul', null, 'tips');
        worst.forEach(function (w) { o.append(el('li', 'Hole ' + (w.hole + 1) + ', \u2212' + w.cost.toFixed(2) + '. ' + w.text)); }); b.append(o);
      }
    }
    var t = el('table', null, 'card'), h = el('tr');
    ['Hole', 'Name', 'Par', 'Score', 'Lost to decisions'].forEach(function (x) { var c = el('th', x); c.scope = 'col'; h.append(c); });
    var th = el('thead'); th.append(h); t.append(th);
    var body = el('tbody');
    round.holes.forEach(function (i) {
      var s = played.filter(function (p) { return p.hole === i; })[0], row = el('tr'), n = el('th', i + 1); n.scope = 'row';
      var c = log.filter(function (l) { return l.hole === i; }).reduce(function (a, l) { return a + l.cost; }, 0), nm = el('td', C.HOLES[i].name); nm.style.textAlign = 'left';
      row.append(n, nm, el('td', C.HOLES[i].par), el('td', s ? s.strokes + (s.picked ? '*' : '') : '\u2013'), el('td', s ? c.toFixed(1) : '\u2013')); body.append(row);
    });
    t.append(body); var w = el('div', null, 'card-wrap'); w.append(t); b.append(w);
    if (played.some(function (s) { return s.picked; })) b.append(el('p', '* Picked up at ' + MAX_STROKES + '.', 'hint'));
    $('dlg-card').showModal();
  }

  function advice(log) {
    var sum = {}, text = {
      penalty: 'Take water and out of bounds out of play first. Aim so the edge of your pattern, not the middle, touches the trouble.',
      green: 'Aim for the part of the green that holds most of your pattern. Tucked pins are usually bait.',
      trees: 'When the trees are close, pick the line or club that keeps the whole pattern between them.',
      sand: 'Give bunkers more room. A shot that misses on the open side is an easier next one.',
      short: 'You leave distance on the table. When there is no extra trouble, being closer wins.',
      pace: 'Match putting pace to the slope: past the hole uphill, short of it downhill.',
      read: 'Play more break. Look at the arrows near the hole, where the ball is slowest.'
    };
    log.forEach(function (l) { if (l.tag && text[l.tag]) sum[l.tag] = (sum[l.tag] || 0) + l.cost; });
    return Object.keys(sum).filter(function (k) { return sum[k] > 0.15; }).sort(function (a, b) { return sum[b] - sum[a]; }).slice(0, 2).map(function (k) { return text[k] + ' (\u2212' + sum[k].toFixed(1) + ')'; });
  }

  /* ---------- Start and profile ---------- */
  function home() {
    if (mode === 'fly') finish();
    if (cancelAdvice) { cancelAdvice(); cancelAdvice = null; }
    mode = 'home'; anim = null; clearTimeout(refine);
    $('game').hidden = true;
    if (round && round.career) { round = null; Golf.hub.open(); return; }
    $('hub').hidden = true; $('start').hidden = false;
    $('btn-career').textContent = store.career ? 'Continue career' : 'Start a career';
    $('career-line').textContent = store.career ? Golf.hub.line() : '';
    $('btn-restart').hidden = !store.career; $('new-career').hidden = true;
    var open = store.round && !store.round.done;
    $('btn-resume').hidden = !open;
    $('btn-play').textContent = open ? 'Start a new nine' : 'Play nine holes';
    if (open) $('btn-resume').textContent = 'Continue on hole ' + (store.round.holes[store.round.pos] + 1);
    var p = store.profile, src = { handicap: 'Typical spread for your handicap.', stats: 'Shaped by your round stats.', shots: 'Shaped by your real shots.', edited: 'Your own numbers.' }[p.source];
    $('you-text').textContent = 'Handicap ' + p.hcp + '. Driver carries ' + len(p.clubs.DR.carry) + ', 7 iron ' + len(p.clubs['7I'].carry) + '. ' + src;
    ['tee', 'units', 'assist'].forEach(function (k) { $('set-' + k).value = store.settings[k]; });
    var list = $('hole-list'); list.textContent = '';
    C.HOLES.forEach(function (h, i) {
      var b = el('button'); b.append(el('b', i + 1), document.createTextNode(h.name), el('span', 'Par ' + h.par));
      b.onclick = function () { newRound([i]); }; var li = el('li'); li.append(b); list.append(li);
    });
  }

  function fillProfile() {
    var p = store.profile;
    document.querySelectorAll('.u').forEach(function (u) { u.textContent = yards() ? 'yd' : 'm'; });
    $('pf-hcp').value = p.hcp; $('pf-driver').value = Math.round(toU(p.clubs.DR.carry));
    var body = $('club-rows'); body.textContent = '';
    PL.CLUBS.forEach(function (c) {
      var d = p.clubs[c.id], tr = el('tr'), th = el('th', c.name + (d.n ? ' (' + d.n + ')' : '')); th.scope = 'row'; tr.append(th);
      [['carry', 10, 350, 1, 'carry'], ['sdDeg', 1, 20, 0.1, 'left and right spread'], ['sdCarry', 1, 40, 0.1, 'long and short spread'], ['bias', -15, 15, 0.1, 'bias']].forEach(function (f) {
        var i = el('input'); i.type = 'number'; i.min = f[1]; i.max = f[2]; i.step = f[3]; i.inputMode = f[0] === 'bias' ? 'text' : 'decimal';
        i.value = f[0] === 'carry' ? Math.round(toU(d.carry)) : d[f[0]]; i.setAttribute('aria-label', c.name + ' ' + f[4]);
        i.onchange = function () {
          var v = parseFloat(String(i.value).replace(',', '.'));
          if (isFinite(v)) { if (f[0] === 'carry') v = fromU(v); d[f[0]] = Math.max(f[1], Math.min(f[2], v)); p.source = 'edited'; save(); }
          i.value = f[0] === 'carry' ? Math.round(toU(d.carry)) : d[f[0]];
        };
        var td = el('td'); td.append(i); tr.append(td);
      });
      body.append(tr);
    });
  }
  function say(s) { $('pf-msg').textContent = s; }

  function bind() {
    $('btn-play').onclick = function () { newRound([0, 1, 2, 3, 4, 5, 6, 7, 8]); };
    $('btn-resume').onclick = function () { round = store.round; if (round.finished) advance(); else enter(); };
    $('btn-menu').onclick = home;
    $('btn-card').onclick = function () { card(false); };
    $('dlg-card').addEventListener('close', function () { if (round && round.done) home(); });
    ['tee', 'units', 'assist'].forEach(function (k) { $('set-' + k).onchange = function () { store.settings[k] = this.value; save(); home(); }; });

    $('btn-profile').onclick = function () { say(''); fillProfile(); $('im-units').value = store.settings.units; $('dlg-profile').showModal(); $('dlg-profile').querySelector('.sheet__body').scrollTop = 0; };
    $('dlg-profile').addEventListener('close', home);
    $('pf-hcp').onchange = function () {
      var h = parseFloat(String(this.value).replace(',', '.'));
      if (isFinite(h)) { store.profile = PL.createProfile(Math.max(-5, Math.min(54, h))); save(); }
      fillProfile();
    };
    $('pf-driver').onchange = function () {
      var v = fromU(parseFloat(this.value));
      if (isFinite(v)) { store.profile = PL.createProfile(store.profile.hcp, Math.max(60, Math.min(320, v))); save(); }
      fillProfile();
    };
    $('btn-stats').onclick = function () {
      var f = parseFloat($('st-fw').value), p = parseFloat($('st-putts').value), m = $('st-miss').value;
      if (!(f > 0) && !(p > 0) && !m) { say('Fill in at least one number first.'); return; }
      // Rebuild clubs without real shots, so pressing twice does not stack the effect.
      var fresh = PL.createProfile(store.profile.hcp, store.profile.clubs.DR.carry), old = store.profile;
      PL.CLUBS.forEach(function (c) { if (old.clubs[c.id].n) fresh.clubs[c.id] = old.clubs[c.id]; else fresh.clubs[c.id].carry = old.clubs[c.id].carry; });
      PL.applyRoundStats(fresh, { fairways: f, putts: p, miss: m });
      store.profile = fresh; save(); fillProfile(); say('Done. Your clubs and putting now follow those stats.');
    };
    $('btn-import').onclick = function () {
      var r = PL.parseShots($('im-text').value, { units: $('im-units').value, distance: $('im-kind').value });
      if (r.error) { say(r.error); return; }
      var rep = PL.applyShots(store.profile, r.shots, r.kind), sided = rep.some(function (x) { return x.sided; });
      save(); fillProfile();
      say('Used ' + r.shots.length + ' shots across ' + rep.length + (rep.length === 1 ? ' club.' : ' clubs.') + (r.skipped ? ' Skipped ' + r.skipped + ' rows without a known club or distance.' : '') + (sided ? '' : ' No offline numbers, so left and right spread still comes from your handicap.'));
    };
    $('im-file').onchange = function () {
      var f = this.files[0], input = this; if (!f) return;
      if (f.size > 3e6) { say('That file is too large. Export fewer rounds and try again.'); return; }
      f.text().then(function (t) { $('im-text').value = t; $('btn-import').click(); input.value = ''; }, function () { say('That file could not be read.'); });
    };

    $('btn-hit').onclick = hit; $('btn-next').onclick = next; $('btn-caddie').onclick = askCaddie;
    $('btn-pane').onclick = function () { showPane($('game').dataset.pane === 'map' ? 'view' : 'map'); wake(); };
    $('btn-zoom').onclick = function () { zoom = zoom === 'near' ? 'all' : 'near'; layout(); };
    $('power').oninput = function () { spec.power = this.value / 100; locked = true; refresh(); };
    [['aim-left', -1], ['aim-right', 1]].forEach(function (a) { hold($(a[0]), function () { nudge(a[1]); }); });
    [['club-down', -1], ['club-up', 1]].forEach(function (a) { hold($(a[0]), function () { stepClub(a[1]); }); });
    [['seg-shape', 'shape'], ['seg-traj', 'traj']].forEach(function (a) {
      var bs = Array.prototype.slice.call($(a[0]).querySelectorAll('button'));
      bs.forEach(function (b, i) {
        b.onclick = function () { spec[a[1]] = +b.dataset.v; refresh(true); };
        b.onkeydown = function (e) { var d = /Right|Down/.test(e.key) ? 1 : /Left|Up/.test(e.key) ? -1 : 0; if (!d) return; e.preventDefault(); var t = bs[(i + d + 3) % 3]; t.click(); t.focus(); };
      });
    });

    var m = $('map'), drag = null;
    m.addEventListener('pointerdown', function (e) { if (mode !== 'aim' || drag) return; m.setPointerCapture(e.pointerId); drag = { id: e.pointerId, x: e.clientX, y: e.clientY, a: aimPoint(), moved: false }; });
    m.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id || mode !== 'aim') return;
      var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 7) return;
      drag.moved = true; var d = map.delta(dx, dy); aimAt(drag.a.x + d.x, drag.a.y + d.y);
    });
    m.addEventListener('pointerup', function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      if (!drag.moved && mode === 'aim') { var p = map.pick(e.clientX, e.clientY); aimAt(p.x, p.y); }
      drag = null;
    });
    m.addEventListener('pointercancel', function () { drag = null; });
    m.addEventListener('keydown', function (e) {
      var k = { ArrowLeft: [nudge, -1], ArrowRight: [nudge, 1], ArrowUp: [stepClub, 1], ArrowDown: [stepClub, -1] }[e.key];
      if (k && mode === 'aim') { e.preventDefault(); k[0](k[1]); }
    });
    var v = $('overlay'), vx = null;
    v.addEventListener('pointerdown', function (e) { if (mode === 'fly') { finish(); return; } if (mode === 'aim') { v.setPointerCapture(e.pointerId); vx = e.clientX; } });
    v.addEventListener('pointermove', function (e) {
      if (vx == null || mode !== 'aim') return;
      var d = (e.clientX - vx) * (isPutt() ? 0.03 : 0.07); vx = e.clientX;
      if (isPutt()) putt.dir += d; else spec.dir += d;
      refresh();
    });
    ['pointerup', 'pointercancel'].forEach(function (n) { v.addEventListener(n, function () { vx = null; }); });

    var rs = 0;
    root.addEventListener('resize', function () { clearTimeout(rs); rs = setTimeout(function () { if (!$('game').hidden) { layout(); wake(); } }, 120); });
    document.addEventListener('visibilitychange', function () { if (!document.hidden && !$('game').hidden) wake(); });
  }

  function aimAt(x, y) {
    var p = { x: x, y: y }, d = Q.dist(cur, p), dir = Q.bearing(cur, p);
    if (d < (isPutt() ? 0.2 : 2)) return;
    if (isPutt()) { putt.dir = dir; putt.len = Math.min(40, d); } else setAim(dir, d);
    refresh();
  }
  function nudge(s) {
    if (mode !== 'aim') return;
    if (isPutt()) putt.dir += s * Math.min(1, 1.7 / toPin()); // about 3 cm at the hole
    else spec.dir += s * 0.5;
    refresh();
  }
  function stepClub(s) {
    if (mode !== 'aim') return;
    if (isPutt()) { putt.len = Math.max(0.3, Math.min(40, putt.len + s * Math.max(0.1, putt.len * 0.03))); refresh(); return; }
    var set = PL.bag(me).filter(function (c) { return c.id !== 'DR' || cur.surface === S.TEE; }), at = set.map(function (c) { return c.id; }).indexOf(spec.club);
    var i = Math.max(0, Math.min(set.length - 1, at - s)), was = me.clubs[spec.club].carry * spec.power, part = spec.power < 0.995;
    spec.club = set[i].id; locked = true;
    // Part swings keep their distance when the club changes. Full swings stay full.
    if (part) spec.power = Math.max(0.1, Math.min(1, was / me.clubs[spec.club].carry));
    refresh();
  }
  // Repeats while held down. Keyboard activation still arrives as a click.
  function hold(b, fn) {
    var t = 0, pressed = false;
    function stop() { clearTimeout(t); t = 0; }
    b.addEventListener('pointerdown', function (e) { if (e.button) return; pressed = true; fn(); (function again(ms) { t = setTimeout(function () { fn(); again(70); }, ms); })(380); });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (n) { b.addEventListener(n, stop); });
    b.addEventListener('click', function () { if (!pressed) fn(); pressed = false; });
    b.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  }

  Golf.app = { store: store, save: save, home: home, careerRound: careerRound, len: len, toPar: toPar, el: el,
    dropRound: function () { store.careerRound = null; round = null; save(); },
    openRound: function () { var o = store.careerRound; return o && !o.done && store.career.event && o.seed === store.career.event.seed ? o : null; } };
  bind();
})(window);
