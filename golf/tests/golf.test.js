/* Run with: node --test golf/tests/ */
'use strict';
var test = require('node:test'), assert = require('node:assert');
require('../js/player.js'); require('../js/course.js');
var Golf = require('../js/strategy.js');
var P = Golf.physics, PL = Golf.player, C = Golf.course, Q = Golf.strategy, S = P.S, CALM = { x: 0, y: 0 };

function fly(speed, launch, spin, wind, axis) {
  return P.flight({ x: 0, y: 0 }, { speed: speed, launch: launch, dir: 0, spin: spin, axis: axis || 0 }, wind || CALM, P.RANGE, {});
}

test('flight matches PGA Tour launch-monitor averages within 5%', function () {
  [[74.7, 10.9, 2686, 251], [70.6, 9.2, 3655, 222], [59, 12.1, 5361, 177], [53.6, 16.3, 7097, 157], [48.7, 20.4, 8647, 135], [45.6, 24.2, 9304, 124]].forEach(function (r) {
    assert.ok(Math.abs(fly(r[0], r[1], r[2]).y / r[3] - 1) < 0.05, r.join() + ' carried ' + fly(r[0], r[1], r[2]).y);
  });
});

test('wind and spin axis push the ball the right way', function () {
  var still = fly(53.6, 16.3, 7097).y;
  assert.ok(fly(53.6, 16.3, 7097, { x: 0, y: -6 }).y < still - 8);
  assert.ok(fly(53.6, 16.3, 7097, { x: 0, y: 6 }).y > still + 4);
  assert.ok(fly(53.6, 16.3, 7097, { x: 6, y: 0 }).x > 5);
  assert.ok(fly(53.6, 16.3, 7097, CALM, 10).x > 3);
});

test('scatter reproduces Broadie amateur approach errors', function () {
  [[5, 8.7], [17, 12.0], [30, 17.3]].forEach(function (c) {
    var q = PL.prepare(PL.createProfile(c[0]), { club: '9I', power: 1, dir: 0 }, S.FAIRWAY), r = P.rng(1), e = [];
    for (var i = 0; i < 1500; i++) e.push(P.shot({ x: 0, y: 0 }, PL.sample(q, r), CALM, P.RANGE, { dt: 0.05 }));
    var mid = e.map(function (a) { return a.y; }).sort(function (a, b) { return a - b; })[750];
    var err = e.map(function (a) { return Math.hypot(a.x, a.y - mid) / mid * 100; }).sort(function (a, b) { return a - b; })[750];
    assert.ok(Math.abs(err - c[1]) < 2, 'handicap ' + c[0] + ': ' + err);
  });
});

test('a flat putt stops where it was paced, and drops only at holeable speed', function () {
  var end = P.putt({ x: 0, y: 0 }, 0, 5, Object.assign({}, P.RANGE, { surface: function () { return S.GREEN; } }), {});
  assert.ok(Math.abs(end.y - 5) < 0.1);
  function at(pace) { return P.putt({ x: 0, y: 0 }, 0, pace, Object.assign({}, P.RANGE, { surface: function () { return S.GREEN; }, pin: { x: 0, y: 3 } }), {}).holed; }
  assert.equal(at(3.5), true); assert.equal(at(2.5), false); assert.equal(at(12), false);
});

test('club names, including Norwegian ones', function () {
  [['7 iron', '7I'], ['7i', '7I'], ['Jern 7', '7I'], ['7-jern', '7I'], ['Driver', 'DR'], ['3 Wood', '3W'], ['3W', '3W'], ['5-tre', '5W'], ['Hybrid 4', '4H'], ['PW', 'PW'], ['Sand Wedge', 'SW'], ['56\u00b0', 'SW'], ['60 deg', 'LW'], ['Putter', null], ['', null]].forEach(function (c) {
    assert.equal(PL.clubFromName(c[0]), c[1], c[0]);
  });
});

test('import reads headers, units, decimal commas and sides', function () {
  var a = PL.parseShots('K\u00f8lle;Lengde;Avvik\nJern 7;138,5;-6\nDriver;210;12 H\nPutter;4;0', {});
  assert.deepEqual(a.shots, [{ club: '7I', dist: 138.5, side: -6 }, { club: 'DR', dist: 210, side: 12 }]);
  assert.equal(a.skipped, 1);
  var b = PL.parseShots('Club,Carry (yd),Offline\n7i,150,8L', { units: 'm' });
  assert.equal(b.kind, 'carry'); assert.ok(Math.abs(b.shots[0].dist - 137.2) < 0.1); assert.ok(b.shots[0].side < 0);
  assert.equal(PL.parseShots('7 iron, 138, -6\n7 iron, 144, 9', {}).shots.length, 2);
  assert.ok(PL.parseShots('hello', {}).error); assert.ok(PL.parseShots('', {}).error);
});

test('real shots move the profile, and few shots barely change spread', function () {
  var p = PL.createProfile(18), base = p.clubs['7I'].sdDeg, shots = [];
  PL.applyShots(p, [{ club: '7I', dist: 140, side: 0 }, { club: '7I', dist: 142, side: 1 }], 'carry');
  assert.equal(p.clubs['7I'].carry, 141); assert.ok(p.clubs['7I'].sdDeg > base * 0.85);
  for (var i = 0; i < 80; i++) shots.push({ club: '7I', dist: 140 + (i % 5) - 2, side: 8 + (i % 3) - 1 });
  PL.applyShots(p, shots, 'carry');
  assert.ok(p.clubs['7I'].sdDeg < base * 0.5); assert.ok(p.clubs['7I'].bias > 2.5);
  assert.ok(p.clubs['8I'].carry < 141 && p.clubs['6I'].carry > 141, 'gaps are filled in order');
});

test('totals are turned back into carry', function () { var c = PL.carryFromTotal('DR', 210); assert.ok(c > 170 && c < 205, c); });

test('round stats set driver accuracy', function () {
  var a = PL.createProfile(18), b = PL.createProfile(18);
  PL.applyRoundStats(a, { fairways: 70 }); PL.applyRoundStats(b, { fairways: 30, miss: 'right', putts: 38 });
  assert.ok(a.clubs.DR.sdDeg < b.clubs.DR.sdDeg); assert.ok(b.clubs.DR.bias > 0); assert.ok(b.puttHcp > 25);
});

test('every hole is sound', function () {
  C.HOLES.forEach(function (h, i) {
    Object.keys(C.TEES).forEach(function (t) {
      var c = C.build(i, t, 0);
      assert.equal(c.land.surface(c.tee.x, c.tee.y), S.TEE, h.name + ' ' + t);
    });
    h.pins.forEach(function (_, k) {
      var c = C.build(i, 'white', k), g = [0, 0];
      assert.equal(c.land.surface(c.pin.x, c.pin.y), S.GREEN, h.name + ' pin ' + k);
      c.land.grad(c.pin.x, c.pin.y, g);
      assert.ok(Math.hypot(g[0], g[1]) < 0.055, h.name + ' pin ' + k + ' is too steep to hold a ball: ' + Math.hypot(g[0], g[1]));
    });
  });
});

test('water costs a stroke and drops on dry land; out of bounds replays the shot', function () {
  var h = C.build(1, 'white', 0), from = h.tee;
  var w = Q.settle({ x: 10, y: 100, surface: S.WATER, dry: { x: 7, y: 78 } }, from, S.TEE, h.land);
  assert.equal(w.strokes, 2); assert.notEqual(w.surface, S.WATER);
  var o = Q.settle({ x: 999, y: 0, surface: S.OB }, from, S.TEE, h.land);
  assert.deepEqual([o.x, o.y, o.strokes], [from.x, from.y, 2]);
});

test('the caddie avoids trouble and never rates your choice above its own', function () {
  var h = C.build(1, 'white', 0), s = { ball: h.tee, surface: S.TEE, hole: h, wind: CALM, profile: PL.createProfile(18) }, r;
  Q.advise(s, { club: 'PW', power: 1, shape: 0, traj: 0, dir: Q.bearing(h.tee, h.pin) }, function (x) { r = x; }, true);
  assert.ok(r.cost > 0.3, 'hitting a wedge into the pond is costly: ' + r.cost);
  assert.ok(r.best.penalty < r.you.penalty);
});

test('expected strokes rise with distance and handicap', function () {
  assert.ok(Q.expected(S.FAIRWAY, 150, 18) > Q.expected(S.FAIRWAY, 80, 18));
  assert.ok(Q.expected(S.FAIRWAY, 150, 18) > Q.expected(S.FAIRWAY, 150, 2));
  assert.ok(Q.expected(S.SAND, 30, 18) > Q.expected(S.FAIRWAY, 30, 18));
  assert.ok(Q.expected(S.GREEN, 0.3, 18) < 1.05);
});
