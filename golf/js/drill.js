/* Interactive practice. Drag back, swipe through: the swipe's direction, length and tempo are
   compared with a target, and good reps teach the golfer more. */
(function (root) {
  'use strict';
  var Golf = root.Golf, P = Golf.physics, PL = Golf.player, Q = Golf.strategy, S = P.S, DEG = P.DEG, CALM = { x: 0, y: 0 };
  var $ = function (id) { return document.getElementById(id); };
  var grounds = {}, scene = null, d = null, loop = 0;
  var still = root.matchMedia('(prefers-reduced-motion: reduce)');

  function start(o) {
    $('drill').hidden = false;
    if (!scene) { try { scene = Golf.scene.create($('dr-gl')); } catch (e) { console.error(e); } }
    var D = Golf.career.DRILLS[o.id], key = D.where === 'Green' ? 'green' : 'range';
    var hole = grounds[key] = grounds[key] || Golf.course.build(key, 'white', 0);
    if (scene) scene.setHole(hole);
    d = { id: o.id, choice: o.choice, name: D.name, prof: soften(o.profile), hole: hole, n: 0, total: key === 'green' ? 6 : 8, scores: [], marks: [], done: o.onDone, fmt: o.fmt, state: 'ready', trail: null, swipe: null };
    $('dr-title').textContent = D.name;
    $('dr-tip').textContent = tip(o.id, o.choice);
    nextBall();
    size(); wake();
    $('dr-pad').focus({ preventScroll: true });
  }

  // On the range your own swipe supplies part of the miss, so the golfer's scatter supplies less.
  function soften(p) {
    var c = JSON.parse(JSON.stringify(p));
    Object.keys(c.clubs).forEach(function (k) { c.clubs[k].sdDeg *= 0.6; c.clubs[k].sdCarry *= 0.6; c.clubs[k].mishit *= 0.5; });
    return c;
  }
  function tip(id, shot) {
    if (id === 'learn') return { draw: 'Swipe out to the right along the blue line. The ball starts right and turns back.', fade: 'Swipe across to the left along the blue line. The ball starts left and turns back.', low: 'Shorter backswing. Stop at the line, then swipe through.', high: 'Longer backswing, all the way to the line.' }[shot];
    return 'Drag back to the line, then swipe up through the ball. Slow back, quick through.';
  }

  function nextBall() {
    if (d.n >= d.total) { finish(); return; }
    var pr = d.prof, bag = PL.bag(pr), r = Math.random, b = { from: { x: 0, y: 0 }, surface: S.TEE, club: null, power: 1, shape: 0, traj: 0, path: 0, back: 1, dir: 0 };
    var short = bag[bag.length - 1].id, irons = bag.filter(function (c) { return c.kind === 'iron'; });
    if (d.id === 'stock') b.club = d.choice;
    else if (d.id === 'gate') { b.club = bag[0].id; b.gate = 15; }
    else if (d.id === 'ladder') { b.club = short; b.power = [0.4, 0.65, 0.9][d.n % 3] + (r() - 0.5) * 0.12; }
    else if (d.id === 'irons') { b.club = irons[d.n % irons.length].id; b.dir = (r() - 0.5) * 20; }
    else if (d.id === 'learn') {
      b.club = irons[0].id;
      if (d.choice === 'draw') { b.shape = -1; b.path = 9; } else if (d.choice === 'fade') { b.shape = 1; b.path = -9; } else if (d.choice === 'low') { b.traj = -1; b.back = 0.7; } else { b.traj = 1; b.back = 1.12; }
    } else {
      var g = d.hole.green, pin = d.hole.pin, a = r() * 6.28, m = d.id === 'short' ? 1 + r() * 1.5 : 6 + r() * 8;
      if (d.id === 'bunker') { pin.x = g.x + (r() - 0.5) * 12; pin.y = g.y - 3 + r() * 8; b.from = { x: -4 + r() * 4, y: 13 }; b.surface = S.SAND; b.club = short; }
      else {
        b.putt = true; pin.x = g.x + (r() - 0.5) * 6; pin.y = g.y + (r() - 0.5) * 6; b.surface = S.GREEN;
        do { b.from = { x: pin.x + Math.sin(a) * m, y: pin.y + Math.cos(a) * m }; a += 0.5; m *= 0.98; } while (d.hole.land.surface(b.from.x, b.from.y) !== S.GREEN);
      }
    }
    if (b.putt) {
      var read = Q.advisePutt({ ball: b.from, surface: S.GREEN, hole: d.hole, profile: pr }, null, true).best;
      b.dir = read.dir; b.len = read.len; b.dist = Q.dist(b.from, d.hole.pin); b.back = Math.max(0.28, Math.min(1, 0.22 + b.dist / 15)); b.target = d.hole.pin;
    } else {
      if (d.id === 'bunker') { b.dist = Q.dist(b.from, d.hole.pin); b.dir = Q.bearing(b.from, d.hole.pin); b.power = Math.max(0.15, Math.min(1, b.dist * 0.95 / (pr.clubs[short].carry * PL.lieEffect(S.SAND, short, 0.4).carry))); b.target = d.hole.pin; }
      else {
        b.dist = pr.clubs[b.club].carry * b.power * (b.traj < 0 ? 0.9 : b.traj > 0 ? 0.94 : 1);
        b.target = { x: b.from.x + Math.sin(b.dir * DEG) * b.dist, y: b.from.y + Math.cos(b.dir * DEG) * b.dist };
        d.hole.pin.x = b.target.x; d.hole.pin.y = b.target.y;
      }
      if (b.power < 0.99) b.back = 0.45 + 0.55 * b.power;
    }
    d.ball = b; d.state = 'ready'; d.trail = null; d.swipe = null; d.cam = null; d.score = null;
    $('dr-count').textContent = 'Ball ' + (d.n + 1) + ' of ' + d.total;
    $('dr-target').textContent = b.putt ? d.fmt(b.dist) + ' putt' : PL.BY_ID[b.club].name + ', ' + d.fmt(b.dist);
    $('dr-read').textContent = '';
    drawPad();
  }

  /* ---------- Swipe ---------- */
  function geom() {
    var c = $('dr-pad'), h = c.clientHeight, w = c.clientWidth;
    return { w: w, h: h, x: w / 2, y: h * 0.32, len: h * 0.56 * (d ? d.ball.back : 1) };
  }
  function begin(x, y, t) { if (!d || d.state !== 'ready') return; d.swipe = { pts: [[x, y, t]], low: [x, y, t], lowEnd: t, first: t, moved: false }; d.state = 'swing'; }
  function move(x, y, t) {
    if (!d || d.state !== 'swing') return;
    var s = d.swipe, g = geom();
    s.pts.push([x, y, t]);
    if (!s.moved && y - s.pts[0][1] > 6) { s.moved = true; s.first = t; }
    if (y >= s.low[1]) { s.low = [x, y, t]; s.lowEnd = t; } else if (s.low[1] - y < 4) s.lowEnd = t;
    // The strike happens as the finger passes the ball on the way back up.
    if (s.moved && y < g.y - 6 && s.low[1] - g.y > 14) strike(x, y, t); else drawPad();
  }
  function end() {
    if (!d || d.state !== 'swing') return;
    var s = d.swipe, g = geom();
    // Lifted just short of the ball still counts; anything else is a practice swing.
    var p = s.pts[s.pts.length - 1];
    if (s.moved && s.low[1] - p[1] > (s.low[1] - g.y) * 0.7 && s.low[1] - g.y > 14) { strike(p[0], p[1], p[2]); return; }
    d.state = 'ready'; d.swipe = null; drawPad();
  }
  function strike(x, y, t) {
    var s = d.swipe, g = geom(), b = d.ball;
    var ang = Math.atan2(x - s.low[0], s.low[1] - y) / DEG - b.path, len = (s.low[1] - g.y) / g.len - 1;
    var back = Math.max(30, s.low[2] - s.first), down = Math.max(16, t - s.lowEnd);
    s.end = [x, y];
    hit(ang, len, Math.log(back / down / (b.putt ? 2 : 3)));
  }

  // Errors: degrees off the path, share of backswing length, log of the tempo ratio.
  function hit(ang, len, tempo) {
    var b = d.ball, path = [], out, land = d.hole.land;
    var score = 100 - Math.max(0, Math.abs(ang) - 2) * 6 - Math.max(0, Math.abs(len) - 0.05) * 170 - Math.max(0, Math.abs(tempo) - 0.3) * 55;
    score = Math.max(0, Math.min(100, Math.round(score)));
    var a = Math.max(-25, Math.min(25, ang)), l = Math.max(-0.6, Math.min(0.4, len));
    if (b.putt) {
      var e = PL.puttError(d.prof);
      out = P.putt(b.from, b.dir + a * 0.22 + e.sdDeg * 0.5 * P.gauss(Math.random), Math.max(0.1, b.len * (1 + l * 0.8 + e.sdPace * 0.5 * P.gauss(Math.random))), land, { path: path });
    } else {
      var q = PL.prepare(d.prof, { club: b.club, power: b.power, shape: b.shape, traj: b.traj, dir: b.dir }, b.surface), s = PL.sample(q, Math.random);
      s.dir += a * 0.3; s.axis = Math.max(-55, Math.min(55, s.axis + a * 0.45 / q.cal.curve)); s.speed *= 1 + l * 0.5;
      if (Math.abs(tempo) > 0.9) { s.speed *= 0.86; s.launch *= 0.8; }
      d.fat = s.mishit;
      out = P.shot(b.from, s, CALM, land, { path: path, rand: Math.random });
    }
    d.scores.push(score); d.n++; d.score = score; d.out = out;
    d.faults = [ang, len, tempo]; d.trail = path; d.state = 'fly'; d.t0 = 0; d.i = 0;
    drawPad();
    if (still.matches || !scene) landed(); else wake();
  }

  function landed() {
    if (d.state !== 'fly') return;
    var b = d.ball, o = d.out, f = d.faults, dx = o.x - b.from.x, dy = o.y - b.from.y, c = Math.cos(b.dir * DEG), s = Math.sin(b.dir * DEG), side = dx * c - dy * s, cd = Q.dist(b.from, o.carry);
    d.i = d.trail.length - 1; d.state = 'shown';
    d.marks.push({ x: o.x, y: o.y, s: d.score });
    var fix = [[Math.max(0, Math.abs(f[0]) - 2) * 6, 'Swipe went ' + Math.round(Math.abs(f[0])) + '\u00b0 too far ' + (f[0] > 0 ? 'right' : 'left')], [Math.max(0, Math.abs(f[1]) - 0.05) * 170, f[1] > 0 ? 'Backswing too long' : 'Backswing too short'], [Math.max(0, Math.abs(f[2]) - 0.3) * 55, f[2] > 0 ? 'Rushed the way through' : 'Too quick going back']].sort(function (x, y) { return y[0] - x[0]; })[0];
    var word = d.score >= 90 ? 'Pure' : fix[0] > 0 ? fix[1] : 'Good';
    if (!b.putt && d.fat && d.score >= 60) word = 'Good swing, poor contact';
    var res = b.putt ? (o.holed ? 'Holed.' : d.fmt(Q.dist(o, d.hole.pin)) + ' away.') : d.id === 'bunker' ? (o.surface === S.SAND ? 'Still in the sand.' : d.fmt(Q.dist(o, d.hole.pin)) + ' from the flag.') : b.gate ? (Math.abs(side) <= b.gate ? 'Through the gate.' : d.fmt(Math.abs(side)) + (side < 0 ? ' left.' : ' right.')) : 'Carried ' + d.fmt(cd) + ', ' + d.fmt(Math.abs(side)) + (side < 0 ? ' left.' : ' right.');
    $('dr-read').textContent = d.score + '  ' + word + '. ' + res;
    drawPad();
    var run = d; setTimeout(function () { if (d === run && d.state === 'shown') nextBall(); }, 1500);
  }

  function finish() {
    var avg = d.scores.reduce(function (a, b) { return a + b; }, 0) / d.scores.length, cb = d.done;
    close(); cb(avg / 100);
  }
  function close() { $('drill').hidden = true; d = null; }

  /* ---------- Drawing ---------- */
  function size() {
    var c = $('dr-pad'), k = Math.min(2, root.devicePixelRatio || 1);
    c.width = Math.max(1, c.clientWidth * k); c.height = Math.max(1, c.clientHeight * k);
    drawPad();
  }
  function drawPad() {
    if (!d || !d.ball) return;
    var c = $('dr-pad'), g = c.getContext('2d'), k = c.width / Math.max(1, c.clientWidth), m = geom(), t = Math.tan(d.ball.path * DEG), b = d.ball;
    g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, m.w, m.h);
    // Target path, and the line that marks the top of the backswing.
    g.strokeStyle = '#01cdfe'; g.lineCap = 'round'; g.lineWidth = 3; g.globalAlpha = 0.85;
    g.beginPath(); g.moveTo(m.x - t * m.len, m.y + m.len); g.lineTo(m.x + t * (m.y - 8), 8); g.stroke();
    g.globalAlpha = 0.16; g.lineWidth = 34; g.beginPath(); g.moveTo(m.x - t * m.len, m.y + m.len); g.lineTo(m.x + t * m.y, 0); g.stroke();
    g.globalAlpha = 1; g.lineWidth = 3; var bx = m.x - t * m.len; g.beginPath(); var arm = m.w < 300 ? 22 : 46; g.moveTo(bx - arm, m.y + m.len); g.lineTo(bx + arm, m.y + m.len); g.stroke();
    g.fillStyle = '#c8c8d8'; g.font = '13px "JetBrains Mono", monospace'; g.textAlign = 'left'; g.fillText('Back to here', bx + arm + 8, m.y + m.len + 4);
    if (d.swipe) {
      g.strokeStyle = '#ff71ce'; g.lineWidth = 4; g.lineJoin = 'round'; g.beginPath();
      d.swipe.pts.forEach(function (p, i) { g[i ? 'lineTo' : 'moveTo'](p[0], p[1]); }); g.stroke();
    }
    if (d.state === 'ready' || d.state === 'swing') { g.fillStyle = '#fff'; g.beginPath(); g.arc(m.x, m.y, 11, 0, 7); g.fill(); }
    // One tick per ball, coloured by how good the swing was.
    for (var i = 0; i < d.total; i++) { g.fillStyle = i < d.scores.length ? colour(d.scores[i]) : 'rgba(255,255,255,.16)'; g.beginPath(); g.arc(18, m.h / 2 + (i - (d.total - 1) / 2) * 20, 5, 0, 7); g.fill(); }
  }
  function colour(s) { return s >= 80 ? '#8fd16a' : s >= 55 ? '#fffb96' : '#ff8a7a'; }

  function wake() { if (!loop) loop = requestAnimationFrame(tick); }
  function tick(t) {
    loop = 0;
    if (!d) return;
    var b = d.ball, land = d.hole.land, c = $('dr-gl'), k = Math.min(2, root.devicePixelRatio || 1), at = b.from, z;
    if (d.state === 'fly') {
      if (!d.t0) d.t0 = t;
      d.i = Math.min(d.trail.length - 1, Math.floor((t - d.t0) / 1000 * (b.putt ? 1.3 : 1.7) / 0.02));
      if (d.i >= d.trail.length - 1) landed();
      if (!d) return;
      b = d.ball;
    }
    if (scene) {
      var dir = b.dir * DEG, back = b.putt ? 2.4 + b.dist * 0.12 : d.id === 'bunker' ? 5 : 8, up = b.putt ? 1.3 + b.dist * 0.05 : d.id === 'bunker' ? 2.4 : 5, yaw = dir, pitch = b.putt ? -0.26 : -0.13, x = b.from.x - Math.sin(dir) * back, y = b.from.y - Math.cos(dir) * back;
      z = Math.max(land.height(x, y) + 0.9, land.height(b.from.x, b.from.y) + up);
      if (d.trail && !b.putt) {
        var p = d.trail[d.i], gx = p[0] - x, gy = p[1] - y;
        yaw = Math.atan2(gx, gy); pitch = Math.max(-0.12, Math.min(0.42, Math.atan2(p[2] - z, Math.sqrt(gx * gx + gy * gy)) - 0.05));
      }
      d.cam = d.cam || { yaw: dir, pitch: pitch };
      d.cam.yaw += (yaw - d.cam.yaw) * 0.12; d.cam.pitch += (pitch - d.cam.pitch) * 0.12;
      var w = Math.max(2, Math.round(c.clientWidth * k)), h = Math.max(2, Math.round(c.clientHeight * k));
      scene.render({ x: x, y: y, z: z, yaw: d.cam.yaw, pitch: d.cam.pitch, w: w, h: h, k: k, fov: (h > w ? 60 : 44) * DEG, time: t / 1000, focus: b.from, wind: { x: 2, y: 0 } });
      overlay(w, h, k);
    }
    // At rest only the flag and sky move, so slow right down.
    if (d.state === 'fly') wake(); else setTimeout(function () { if (d) wake(); }, still.matches ? 300 : 50);
  }

  function overlay(w, h, k) {
    var c = $('dr-over'), g = c.getContext('2d'), land = d.hole.land, b = d.ball, i, p;
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    g.clearRect(0, 0, w, h);
    function pr(x, y, up) { return scene.project(x, y, land.height(x, y) + (up || 0.02)); }
    if (b.gate) [-1, 1].forEach(function (s) {
      var q = pr(s * b.gate, b.dist), top = pr(s * b.gate, b.dist, 5); if (!q || !top) return;
      g.strokeStyle = '#fffb96'; g.lineWidth = 4 * k; g.beginPath(); g.moveTo(q.x, q.y); g.lineTo(top.x, top.y); g.stroke();
    });
    else {
      var r = b.putt ? 0.3 : Math.max(2, b.dist * 0.06); g.strokeStyle = '#01cdfe'; g.lineWidth = 2.5 * k; g.beginPath();
      for (i = 0; i <= 30; i++) { p = pr(b.target.x + Math.cos(i / 30 * 6.283) * r, b.target.y + Math.sin(i / 30 * 6.283) * r); if (p) g[i ? 'lineTo' : 'moveTo'](p.x, p.y); }
      g.stroke();
    }
    if (b.putt && d.state !== 'fly' && d.state !== 'shown') for (i = 1; i < 9; i++) { p = pr(b.from.x + Math.sin(b.dir * DEG) * b.dist * i / 12, b.from.y + Math.cos(b.dir * DEG) * b.dist * i / 12); if (p) { g.fillStyle = '#01cdfe'; g.beginPath(); g.arc(p.x, p.y, 2.5 * k, 0, 7); g.fill(); } }
    if (!b.putt && d.id !== 'bunker' && d.id !== 'irons') d.marks.forEach(function (m) { p = pr(m.x, m.y); if (p) { g.fillStyle = colour(m.s); g.strokeStyle = '#111'; g.lineWidth = k; g.beginPath(); g.arc(p.x, p.y, 3.4 * k, 0, 7); g.fill(); g.stroke(); } });
    var q = d.trail ? d.trail[d.i] : [b.from.x, b.from.y, land.height(b.from.x, b.from.y)];
    if (d.trail) {
      g.strokeStyle = '#fff'; g.lineWidth = 2.4 * k; g.lineJoin = 'round'; g.beginPath(); var pen = false, st = Math.max(1, Math.floor(d.i / 130));
      for (i = 0; i <= d.i; i += st) { p = scene.project(d.trail[i][0], d.trail[i][1], d.trail[i][2] + 0.03); if (!p) { pen = false; continue; } g[pen ? 'lineTo' : 'moveTo'](p.x, p.y); pen = true; }
      g.stroke();
      if (d.out.holed && d.state === 'shown') return;
    }
    p = scene.project(q[0], q[1], q[2] + 0.021); if (!p) return;
    var br = Math.max(2.6 * k, p.k * 0.0214); g.fillStyle = 'rgba(0,0,0,.35)';
    if (!d.trail) { g.beginPath(); g.ellipse(p.x + br * 0.4, p.y + br * 0.8, br * 1.1, br * 0.4, 0, 0, 7); g.fill(); }
    g.fillStyle = '#fff'; g.beginPath(); g.arc(p.x, p.y, br, 0, 7); g.fill();
  }

  /* ---------- Input ---------- */
  (function () {
    var c = $('dr-pad'), id = null, key = 0;
    function rel(e) { var r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top, e.timeStamp]; }
    c.addEventListener('pointerdown', function (e) { if (id !== null) return; id = e.pointerId; c.setPointerCapture(id); var p = rel(e); begin(p[0], p[1], p[2]); });
    c.addEventListener('pointermove', function (e) {
      if (e.pointerId !== id) return;
      var list = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
      (list.length ? list : [e]).forEach(function (q) { var p = rel(q); move(p[0], p[1], p[2]); });
    });
    ['pointerup', 'pointercancel'].forEach(function (n) { c.addEventListener(n, function (e) { if (e.pointerId === id) { id = null; end(); } }); });
    // Keyboard: hold space for the backswing, let go to swing. A full backswing takes 0.9 seconds.
    c.addEventListener('keydown', function (e) { if (e.code !== 'Space') return; e.preventDefault(); if (!e.repeat && d && d.state === 'ready') { key = e.timeStamp; $('dr-read').textContent = 'Backswing\u2026'; } });
    c.addEventListener('keyup', function (e) { if (e.code !== 'Space' || !key || !d || d.state !== 'ready') return; e.preventDefault(); var l = (e.timeStamp - key) / (900 * d.ball.back) - 1; key = 0; hit(P.gauss(Math.random) * 2.5, l, 0); });
    $('dr-quit').onclick = function () { if (d) { var cb = d.done; close(); cb(null); } };
    $('dr-over').addEventListener('pointerdown', function () { if (d && d.state === 'fly') landed(); else if (d && d.state === 'shown') nextBall(); });
    root.addEventListener('resize', function () { if (d) size(); });
  })();

  Golf.drill = { start: start };
})(window);
