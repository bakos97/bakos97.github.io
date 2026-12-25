/* Ball flight, bounce, roll and putting.
   Units are SI. x = right of the hole's start line, y = down the hole, z = up. */
(function (root) {
  'use strict';
  var Golf = root.Golf = root.Golf || {};

  var G = 9.81;
  var BALL_R = 0.02135;
  var K = 0.5 * 1.225 * Math.PI * BALL_R * BALL_R / 0.04593; // 0.5*rho*A/m
  var CUP_R = 0.054;
  var DEG = Math.PI / 180;

  // Surface ids, shared by the course raster, the physics and the scoring model.
  var S = { OB: 0, ROUGH: 1, FAIRWAY: 2, GREEN: 3, FRINGE: 4, SAND: 5, WATER: 6, TEE: 7, TREES: 8 };

  // e = bounce height, keep = share of forward speed kept, roll = rolling deceleration (m/s2).
  // Green roll of 0.55 m/s2 is a stimpmeter reading of about 10.
  var GROUND = [];
  GROUND[S.OB] = GROUND[S.ROUGH] = { e: 0.24, keep: 0.62, roll: 3.6 };
  GROUND[S.FAIRWAY] = { e: 0.34, keep: 0.82, roll: 1.7 };
  GROUND[S.GREEN] = { e: 0.30, keep: 0.80, roll: 0.55 };
  GROUND[S.FRINGE] = { e: 0.32, keep: 0.80, roll: 1.1 };
  GROUND[S.SAND] = { e: 0.05, keep: 0.22, roll: 9 };
  GROUND[S.WATER] = { e: 0, keep: 0, roll: 50 };
  GROUND[S.TEE] = GROUND[S.FAIRWAY];
  GROUND[S.TREES] = { e: 0.22, keep: 0.5, roll: 4.5 };

  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function gauss(rand) {
    return Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
  }

  // Flat, open ground. Used to calibrate clubs and to draw the "stock" pattern.
  var RANGE = {
    height: function () { return 0; },
    grad: function (x, y, out) { out[0] = 0; out[1] = 0; },
    surface: function () { return S.FAIRWAY; },
    canopy: function () { return 0; },
    pin: null
  };

  /* launch: { speed, launch, dir, spin, axis } (m/s, degrees, degrees clockwise, rpm, degrees; + axis curves right)
     wind:   { x, y } in m/s at 10 m height, pointing where the air is going
     opts:   { dt, path, carryOnly, rand } */
  function flight(from, launch, wind, land, opts) {
    var dt = opts.dt || 0.02;
    var rand = opts.rand;
    var path = opts.path;
    var x = from.x, y = from.y, z = land.height(from.x, from.y) + 0.03;
    var la = launch.launch * DEG, d = launch.dir * DEG, ax = launch.axis * DEG;
    var vx = launch.speed * Math.cos(la) * Math.sin(d);
    var vy = launch.speed * Math.cos(la) * Math.cos(d);
    var vz = launch.speed * Math.sin(la);
    var w = launch.spin * Math.PI / 30;
    // Spin axis: horizontal and right of the start line for pure backspin, tilted for curve.
    var sx = Math.cos(d) * Math.cos(ax), sy = -Math.sin(d) * Math.cos(ax), sz = -Math.sin(ax);
    var decay = Math.exp(-0.04 * dt);
    var t = 0, apex = z, hitTree = false, dry = { x: x, y: y }, inTree = 0;
    if (path) path.push([x, y, z]);

    while (t < 14) {
      // Midpoint integration.
      var a1 = accel(vx, vy, vz, z), mx = vx + a1[0] * dt / 2, my = vy + a1[1] * dt / 2, mz = vz + a1[2] * dt / 2;
      var a2 = accel(mx, my, mz, z);
      var px = x, py = y, pz = z;
      vx += a2[0] * dt; vy += a2[1] * dt; vz += a2[2] * dt;
      x += mx * dt; y += my * dt; z += mz * dt;
      w *= decay; t += dt;
      if (z > apex) apex = z;

      var g = land.height(x, y);
      if (z <= g) {
        var pg = land.height(px, py), f = (pz - pg) / Math.max(1e-6, (pz - pg) - (z - g));
        f = Math.max(0, Math.min(1, f));
        x = px + (x - px) * f; y = py + (y - py) * f; z = land.height(x, y);
        break;
      }
      if (rand) {
        var top = land.canopy(x, y);
        if (top > 0 && z - g < top && z - g > 1.4) {
          // Trees are mostly air: each metre of canopy has a 22% chance of a solid hit.
          var step = Math.sqrt(mx * mx + my * my + mz * mz) * dt;
          if (rand() > Math.pow(0.78, step)) {
            hitTree = true; inTree++;
            var keep = 0.08 + 0.22 * rand(), turn = (rand() - 0.5) * 2.6;
            var c = Math.cos(turn), s = Math.sin(turn), ox = vx;
            vx = (ox * c + vy * s) * keep; vy = (vy * c - ox * s) * keep; vz = -Math.abs(vz) * keep;
            w *= 0.2;
          }
        }
        if (land.surface(x, y) !== S.WATER) { dry.x = x; dry.y = y; }
      }
      if (path) path.push([x, y, z]);
    }
    if (path) path.push([x, y, z]);
    return { x: x, y: y, z: z, vx: vx, vy: vy, vz: vz, w: w, t: t, apex: apex, hitTree: hitTree, dry: dry };

    function accel(ux, uy, uz, h) {
      var shear = Math.pow(Math.max(1, h) / 10, 0.14);
      var rx = ux - wind.x * shear, ry = uy - wind.y * shear, rz = uz;
      var v = Math.sqrt(rx * rx + ry * ry + rz * rz) || 1e-6;
      var sp = w * BALL_R / v;
      // Fitted to published PGA Tour launch-monitor averages; see tests/golf.test.js.
      var cd = 0.231 + 0.229 * sp, cl = Math.min(0.306, sp / (0.424 + 1.39 * sp));
      var kd = K * cd * v, kl = K * cl * v;
      return [
        -kd * rx + kl * (sy * rz - sz * ry),
        -kd * ry + kl * (sz * rx - sx * rz),
        -G - kd * rz + kl * (sx * ry - sy * rx)
      ];
    }
  }

  // Rolls the ball to rest. Handles slopes, surface changes, water and the cup.
  function roll(b, land, opts) {
    var x = b.x, y = b.y, vx = b.vx, vy = b.vy, dt = opts.rollDt || 0.02, path = opts.path, gr = [0, 0], t = 0;
    var dry = b.dry || { x: x, y: y };
    while (t < 45) {
      var s = land.surface(x, y);
      if (s === S.WATER) return { x: x, y: y, surface: s, dry: dry, holed: false };
      dry = { x: x, y: y };
      land.grad(x, y, gr);
      var v = Math.sqrt(vx * vx + vy * vy), mu = GROUND[s].roll;
      var gx = -G * 5 / 7 * gr[0], gy = -G * 5 / 7 * gr[1];
      if (v < 0.04 && Math.sqrt(gx * gx + gy * gy) <= mu * 1.02) break;
      var drop = Math.min(mu, v / dt);
      if (v > 1e-6) { vx -= vx / v * drop * dt; vy -= vy / v * drop * dt; }
      vx += gx * dt; vy += gy * dt;
      var nx = x + vx * dt, ny = y + vy * dt;
      if (land.pin && cupCatches(x, y, nx, ny, Math.sqrt(vx * vx + vy * vy), land.pin)) {
        if (path) path.push([land.pin.x, land.pin.y, land.height(land.pin.x, land.pin.y)]);
        return { x: land.pin.x, y: land.pin.y, surface: S.GREEN, dry: dry, holed: true };
      }
      x = nx; y = ny; t += dt;
      if (path) path.push([x, y, land.height(x, y)]);
    }
    return { x: x, y: y, surface: land.surface(x, y), dry: dry, holed: false };
  }

  // A ball falls if it crosses the cup slowly enough: about 1.6 m/s dead centre, less off the edge.
  function cupCatches(x0, y0, x1, y1, v, pin) {
    var dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy;
    var t = l2 > 0 ? ((pin.x - x0) * dx + (pin.y - y0) * dy) / l2 : 0;
    t = Math.max(0, Math.min(1, t));
    var ox = x0 + dx * t - pin.x, oy = y0 + dy * t - pin.y, b2 = (ox * ox + oy * oy) / (CUP_R * CUP_R);
    return b2 < 1 && v < 1.6 * Math.sqrt(1 - b2);
  }

  // Full shot: flight, bounces, roll.
  function shot(from, launch, wind, land, opts) {
    var b = flight(from, launch, wind, land, opts);
    var carry = { x: b.x, y: b.y }, gr = [0, 0], path = opts.path;
    var flightSteps = path ? path.length : 0;
    for (var i = 0; i < 12; i++) {
      var s = land.surface(b.x, b.y);
      if (s === S.WATER) break;
      b.dry = { x: b.x, y: b.y };
      var q = GROUND[s];
      land.grad(b.x, b.y, gr);
      var nl = Math.sqrt(gr[0] * gr[0] + gr[1] * gr[1] + 1);
      var nx = -gr[0] / nl, ny = -gr[1] / nl, nz = 1 / nl;
      var vn = b.vx * nx + b.vy * ny + b.vz * nz;
      var tx = b.vx - vn * nx, ty = b.vy - vn * ny, tz = b.vz - vn * nz, tv = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1e-6;
      // Sliding contact: friction pulls the ball towards rolling, and backspin fights forward speed.
      var out = (5 / 7 * tv - 2 / 7 * BALL_R * b.w) * q.keep;
      var steep = Math.min(1, Math.abs(vn) / 30);
      out *= 1 - 0.45 * steep;
      var up = -vn * q.e * (1 - 0.35 * steep);
      b.vx = tx / tv * out + nx * up; b.vy = ty / tv * out + ny * up; b.vz = tz / tv * out + nz * up;
      b.w = Math.max(0, out / BALL_R) * -0.5;
      if (up < 0.7) break;
      // Bounces are short, so spin and drag no longer matter.
      var bt = 0, bdt = 0.02, z = b.z;
      do {
        b.vz -= G * bdt; b.x += b.vx * bdt; b.y += b.vy * bdt; z += b.vz * bdt; bt += bdt;
        if (path) path.push([b.x, b.y, Math.max(z, land.height(b.x, b.y))]);
      } while (z > land.height(b.x, b.y) && bt < 5);
      b.z = land.height(b.x, b.y);
    }
    var end = land.surface(b.x, b.y) === S.WATER
      ? { x: b.x, y: b.y, surface: S.WATER, dry: b.dry, holed: false }
      : roll(b, land, opts);
    end.carry = carry; end.apex = b.apex; end.time = b.t; end.hitTree = b.hitTree; end.flightSteps = flightSteps;
    return end;
  }

  // Speed that rolls a ball `dist` metres on a flat green.
  function puttSpeed(dist) { return Math.sqrt(2 * GROUND[S.GREEN].roll * Math.max(0.05, dist)); }

  function putt(from, dir, dist, land, opts) {
    var v = puttSpeed(dist), d = dir * DEG;
    if (opts.path) opts.path.push([from.x, from.y, land.height(from.x, from.y)]);
    var r = roll({ x: from.x, y: from.y, vx: v * Math.sin(d), vy: v * Math.cos(d) }, land, opts);
    r.carry = { x: r.x, y: r.y }; r.flightSteps = 0;
    return r;
  }

  Golf.physics = { S: S, DEG: DEG, CUP_R: CUP_R, RANGE: RANGE, rng: rng, gauss: gauss, flight: flight, shot: shot, putt: putt };
  if (typeof module !== 'undefined') module.exports = Golf;
})(typeof window !== 'undefined' ? window : globalThis);
