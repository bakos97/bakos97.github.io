/* Overhead map: draws the hole, the aim line, shot patterns and green slopes. */
(function (root) {
  'use strict';
  var Golf = root.Golf, P = Golf.physics, S = P.S, DEG = P.DEG;
  var YOU = '#ff71ce', CADDIE = '#01cdfe';
  var SPECIES = [['#26421f', '#3f6532'], ['#3a5328', '#58763b'], ['#5a7330', '#81994a'], ['#34521f', '#557a33']];
  var FLAT = {};
  FLAT[S.OB] = FLAT[S.ROUGH] = [52, 74, 28]; FLAT[S.TREES] = [40, 58, 24]; FLAT[S.FAIRWAY] = FLAT[S.TEE] = [88, 130, 48];
  FLAT[S.FRINGE] = [96, 140, 54]; FLAT[S.GREEN] = [118, 164, 70]; FLAT[S.SAND] = [214, 196, 152]; FLAT[S.WATER] = [38, 84, 104];

  function create(canvas) {
    var g = canvas.getContext('2d'), base = document.createElement('canvas'), bg = base.getContext('2d'), view = null, dpr = 1;

    // Fits the given points, with the direction of play pointing up.
    function frame(hole, ball, points, margin, scene) {
      dpr = Math.min(2, root.devicePixelRatio || 1);
      var w = Math.max(1, Math.round(canvas.clientWidth * dpr)), h = Math.max(1, Math.round(canvas.clientHeight * dpr));
      canvas.width = base.width = w; canvas.height = base.height = h;
      var last = points[points.length - 1], angle = Math.atan2(last.x - ball.x, last.y - ball.y), c = Math.cos(angle), s = Math.sin(angle);
      var a = [1e9, -1e9, 1e9, -1e9];
      [ball].concat(points).forEach(function (p) {
        var u = p.x * c - p.y * s, v = p.x * s + p.y * c;
        a[0] = Math.min(a[0], u - margin); a[1] = Math.max(a[1], u + margin); a[2] = Math.min(a[2], v - margin * 0.3); a[3] = Math.max(a[3], v + margin * 0.6);
      });
      var padB = 58 * dpr, padT = 14 * dpr, scale = Math.min(w / (a[1] - a[0]), (h - padT - padB) / (a[3] - a[2]));
      var mu = (a[0] + a[1]) / 2, mv = (a[2] + a[3]) / 2;
      view = { angle: angle, scale: scale, cx: mu * c + mv * s, cy: -mu * s + mv * c, px: w / 2, py: padT + (h - padT - padB) / 2, c: c, s: s, w: w, h: h, hole: hole };
      if (scene) scene.renderMap(view, w, h, bg); else paintFlat(hole);
      trees(hole);
    }

    function paintFlat(hole) {
      var q = 3, w = Math.ceil(view.w / q), h = Math.ceil(view.h / q), t = document.createElement('canvas'), im;
      t.width = w; t.height = h;
      im = t.getContext('2d').createImageData(w, h);
      for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
        var p = toWorld(x * q, y * q), c = FLAT[hole.land.surface(p.x, p.y)], o = (y * w + x) * 4;
        im.data[o] = c[0]; im.data[o + 1] = c[1]; im.data[o + 2] = c[2]; im.data[o + 3] = 255;
      }
      t.getContext('2d').putImageData(im, 0, 0);
      bg.drawImage(t, 0, 0, w * q, h * q);
    }

    function trees(hole) {
      hole.trees.forEach(function (t) {
        var p = toScreen(t.x, t.y), r = t.r * view.scale * 1.12;
        if (p.x < -r || p.y < -r || p.x > view.w + r || p.y > view.h + r) return;
        var col = SPECIES[t.s], gr = bg.createRadialGradient(p.x - r * 0.35, p.y - r * 0.35, r * 0.1, p.x, p.y, r);
        gr.addColorStop(0, col[1]); gr.addColorStop(1, col[0]);
        bg.fillStyle = gr; bg.beginPath();
        for (var i = 0; i <= 14; i++) {
          var a = i / 14 * 6.2832, k = r * (0.9 + 0.12 * Math.sin(i * 2.6 + t.x * 9));
          bg.lineTo(p.x + Math.cos(a) * k, p.y + Math.sin(a) * k);
        }
        bg.fill();
      });
      bg.strokeStyle = 'rgba(255,255,255,.75)'; bg.lineWidth = 1.5 * dpr; bg.setLineDash([6 * dpr, 5 * dpr]); bg.beginPath();
      [[hole.x0, hole.y0], [hole.x1, hole.y0], [hole.x1, hole.y1], [hole.x0, hole.y1], [hole.x0, hole.y0]].forEach(function (q, i) {
        var p = toScreen(q[0], q[1]); bg[i ? 'lineTo' : 'moveTo'](p.x, p.y);
      });
      bg.stroke(); bg.setLineDash([]);
    }

    function toScreen(x, y) {
      var dx = x - view.cx, dy = y - view.cy;
      return { x: view.px + (dx * view.c - dy * view.s) * view.scale, y: view.py - (dx * view.s + dy * view.c) * view.scale };
    }
    function toWorld(sx, sy) {
      var u = (sx - view.px) / view.scale, v = -(sy - view.py) / view.scale;
      return { x: view.cx + u * view.c + v * view.s, y: view.cy - u * view.s + v * view.c };
    }

    /* o: { ball, pin, aim, pattern, best, trail, putt, errors, label, ballNow } */
    function draw(o) {
      if (!view) return;
      g.drawImage(base, 0, 0);
      if (o.putt) slopes(o);
      if (o.best) { pattern(o.best.pts, CADDIE); line(o.ball, along(o.ball, o.best.spec.dir, reach(o.ball, o.best.pts)), CADDIE, true); }
      if (o.pattern) pattern(o.pattern.pts, YOU);
      if (o.trail && o.trail.length) {
        g.strokeStyle = '#fff'; g.lineWidth = 2 * dpr; g.beginPath();
        o.trail.forEach(function (p, i) { var q = toScreen(p[0], p[1]); g[i ? 'lineTo' : 'moveTo'](q.x, q.y); });
        g.stroke();
      }
      if (o.aim) {
        if (o.errors) fan(o);
        line(o.ball, o.aim, YOU);
        cross(toScreen(o.aim.x, o.aim.y));
      }
      flag(toScreen(o.pin.x, o.pin.y));
      ball(toScreen(o.ball.x, o.ball.y), o.ballNow ? 0.5 : 1);
      if (o.ballNow) ball(toScreen(o.ballNow.x, o.ballNow.y), 1);
      if (o.aim && o.label) tag(toScreen(o.aim.x, o.aim.y), o.label);
    }

    function along(b, dir, d) { return { x: b.x + Math.sin(dir * DEG) * d, y: b.y + Math.cos(dir * DEG) * d }; }
    function reach(b, pts) { var d = pts.map(function (p) { return Math.hypot(p[0] - b.x, p[1] - b.y); }).sort(function (x, y) { return x - y; }); return d[d.length >> 1] || 0; }

    function line(a, b, col, dash) {
      var p = toScreen(a.x, a.y), q = toScreen(b.x, b.y);
      g.lineWidth = 2 * dpr; g.strokeStyle = col; g.setLineDash(dash ? [5 * dpr, 4 * dpr] : []);
      g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); g.stroke(); g.setLineDash([]);
    }
    function cross(p) {
      var r = 11 * dpr;
      [['rgba(0,0,0,.55)', 4], ['#fff', 2]].forEach(function (s) {
        g.strokeStyle = s[0]; g.lineWidth = s[1] * dpr; g.beginPath(); g.arc(p.x, p.y, r, 0, 7);
        g.moveTo(p.x - r * 1.5, p.y); g.lineTo(p.x - r * 0.5, p.y); g.moveTo(p.x + r * 0.5, p.y); g.lineTo(p.x + r * 1.5, p.y);
        g.moveTo(p.x, p.y - r * 1.5); g.lineTo(p.x, p.y - r * 0.5); g.moveTo(p.x, p.y + r * 0.5); g.lineTo(p.x, p.y + r * 1.5); g.stroke();
      });
    }
    function ball(p, a) { g.globalAlpha = a; g.fillStyle = '#fff'; g.strokeStyle = '#111'; g.lineWidth = 1.5 * dpr; g.beginPath(); g.arc(p.x, p.y, 5 * dpr, 0, 7); g.fill(); g.stroke(); g.globalAlpha = 1; }
    function flag(p) {
      var k = dpr;
      g.fillStyle = '#111'; g.beginPath(); g.arc(p.x, p.y, Math.max(2.2 * k, 0.054 * view.scale), 0, 7); g.fill();
      g.strokeStyle = '#fff'; g.lineWidth = 1.8 * k; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x, p.y - 20 * k); g.stroke();
      g.fillStyle = '#ee3a50'; g.beginPath(); g.moveTo(p.x, p.y - 20 * k); g.lineTo(p.x + 12 * k, p.y - 15.5 * k); g.lineTo(p.x, p.y - 11 * k); g.fill();
    }
    function tag(p, text) {
      g.font = '700 ' + 13 * dpr + 'px "JetBrains Mono", monospace';
      var w = g.measureText(text).width + 14 * dpr, h = 24 * dpr, x = Math.max(6 * dpr, Math.min(view.w - w - 6 * dpr, p.x + 20 * dpr)), y = Math.max(6 * dpr, Math.min(view.h - h - 6 * dpr, p.y - 34 * dpr));
      if (p.x + 20 * dpr + w > view.w) x = Math.max(6 * dpr, p.x - w - 20 * dpr);
      g.fillStyle = 'rgba(12,12,20,.82)'; g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, 6 * dpr) : g.rect(x, y, w, h); g.fill();
      g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillText(text, x + 7 * dpr, y + h / 2 + dpr);
    }

    // Dots for individual shots, plus an outline that holds about 85% of the solid ones.
    function pattern(pts, col) {
      var show = Math.min(pts.length, 150);
      g.fillStyle = col; g.strokeStyle = 'rgba(10,10,20,.55)'; g.lineWidth = dpr * 0.8;
      for (var i = 0; i < show; i++) { var p = toScreen(pts[i][0], pts[i][1]); g.globalAlpha = 0.85; g.beginPath(); g.arc(p.x, p.y, 2.3 * dpr, 0, 7); g.fill(); g.stroke(); }
      g.globalAlpha = 1;
      var mx = med(0), my = med(1), kept = pts.map(function (q) { return { q: q, d: Math.hypot(q[0] - mx, q[1] - my) }; }).sort(function (a, b) { return a.d - b.d; }).slice(0, Math.ceil(pts.length * 0.92));
      var n = kept.length, ax = 0, ay = 0, xx = 0, yy = 0, xy = 0;
      kept.forEach(function (k) { ax += k.q[0] / n; ay += k.q[1] / n; });
      kept.forEach(function (k) { var u = k.q[0] - ax, v = k.q[1] - ay; xx += u * u / n; yy += v * v / n; xy += u * v / n; });
      var th = 0.5 * Math.atan2(2 * xy, xx - yy), m = (xx + yy) / 2, r = Math.sqrt(Math.pow((xx - yy) / 2, 2) + xy * xy);
      var a = Math.sqrt(m + r) * 2.05, b = Math.sqrt(Math.max(0, m - r)) * 2.05, c = Math.cos(th), s = Math.sin(th);
      g.beginPath();
      for (i = 0; i <= 48; i++) { var t = i / 48 * 6.2832, e = toScreen(ax + a * Math.cos(t) * c - b * Math.sin(t) * s, ay + a * Math.cos(t) * s + b * Math.sin(t) * c); g.lineTo(e.x, e.y); }
      g.fillStyle = col; g.globalAlpha = 0.14; g.fill(); g.globalAlpha = 1;
      g.strokeStyle = col; g.lineWidth = 2 * dpr; g.stroke();
      function med(k) { var v = pts.map(function (q) { return q[k]; }).sort(function (x, y) { return x - y; }); return v[v.length >> 1]; }
    }

    // Putting spread on a flat green: the break is for the player to read.
    function fan(o) {
      var d = Math.hypot(o.aim.x - o.ball.x, o.aim.y - o.ball.y), dir = Math.atan2(o.aim.x - o.ball.x, o.aim.y - o.ball.y) / DEG, e = o.errors, i, p;
      g.beginPath();
      for (i = 0; i <= 40; i++) {
        var t = i / 40 * 6.2832; p = along(o.ball, dir + 1.6 * e.sdDeg * Math.sin(t), d * (1 + 1.6 * e.sdPace * Math.cos(t)));
        p = toScreen(p.x, p.y); g.lineTo(p.x, p.y);
      }
      g.fillStyle = YOU; g.globalAlpha = 0.28; g.fill(); g.globalAlpha = 1; g.strokeStyle = YOU; g.lineWidth = 1.5 * dpr; g.stroke();
    }

    // Arrows point downhill and grow with the slope.
    function slopes(o) {
      var gap = Math.max(0.6, 48 * dpr / view.scale), gr = [0, 0], a = toWorld(0, view.h), b = toWorld(view.w, 0), c = toWorld(0, 0), d = toWorld(view.w, view.h);
      var x0 = Math.min(a.x, b.x, c.x, d.x), x1 = Math.max(a.x, b.x, c.x, d.x), y0 = Math.min(a.y, b.y, c.y, d.y), y1 = Math.max(a.y, b.y, c.y, d.y);
      g.strokeStyle = 'rgba(8,30,12,.55)'; g.lineWidth = 1.8 * dpr; g.lineCap = 'round';
      for (var y = y0; y < y1; y += gap) for (var x = x0; x < x1; x += gap) {
        if (view.hole.land.surface(x, y) !== S.GREEN) continue;
        view.hole.land.grad(x, y, gr);
        var m = Math.hypot(gr[0], gr[1]); if (m < 0.003) continue;
        var l = Math.min(1, m / 0.045) * 0.42 * gap + 0.1 * gap, ux = -gr[0] / m, uy = -gr[1] / m;
        var p = toScreen(x - ux * l, y - uy * l), q = toScreen(x + ux * l, y + uy * l), an = Math.atan2(q.y - p.y, q.x - p.x), hd = 5 * dpr;
        g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y);
        g.moveTo(q.x - Math.cos(an - 0.6) * hd, q.y - Math.sin(an - 0.6) * hd); g.lineTo(q.x, q.y); g.lineTo(q.x - Math.cos(an + 0.6) * hd, q.y - Math.sin(an + 0.6) * hd); g.stroke();
      }
      g.lineCap = 'butt';
    }

    return {
      frame: frame, draw: draw,
      pick: function (cx, cy) { var r = canvas.getBoundingClientRect(); return toWorld((cx - r.left) * dpr, (cy - r.top) * dpr); },
      screen: function (x, y) { var p = toScreen(x, y), r = canvas.getBoundingClientRect(); return { x: p.x / dpr + r.left, y: p.y / dpr + r.top }; },
      delta: function (dx, dy) { var u = dx * dpr / view.scale, v = -dy * dpr / view.scale; return { x: u * view.c + v * view.s, y: -u * view.s + v * view.c }; },
      angle: function () { return view ? view.angle : 0; }
    };
  }
  Golf.map = { create: create };
})(window);
