/* Career mode: a golfer who starts from nothing, trains week by week and climbs five tours.
   Pure logic with no page access, so whole careers can be simulated in tests. */
(function (root) {
  'use strict';
  var Golf = root.Golf = root.Golf || {};
  if (typeof require !== 'undefined' && typeof module !== 'undefined') { require('./course.js'); Golf = require('./strategy.js'); }
  var P = Golf.physics, PL = Golf.player, C = Golf.course, Q = Golf.strategy, S = P.S;
  var SESSIONS = 3, SEASON = 10, FIELD = 12, MAX = 10;

  // Rated 1 to 20.
  var ATTRS = [
    { id: 'driving', name: 'Driving', group: 'Technique', what: 'Direction with woods' },
    { id: 'irons', name: 'Irons', group: 'Technique', what: 'Direction with irons and hybrids' },
    { id: 'wedges', name: 'Wedges', group: 'Technique', what: 'Direction with wedges' },
    { id: 'bunkers', name: 'Bunkers', group: 'Technique', what: 'Control from sand' },
    { id: 'putting', name: 'Putting', group: 'Technique', what: 'Starting putts on line' },
    { id: 'touch', name: 'Touch', group: 'Technique', what: 'Distance control, full shots and putts' },
    { id: 'power', name: 'Power', group: 'Physical', what: 'How far every club goes' },
    { id: 'stamina', name: 'Stamina', group: 'Physical', what: 'Energy use, and holding up late in rounds' },
    { id: 'contact', name: 'Contact', group: 'Mental', what: 'Avoiding fat and thin shots' },
    { id: 'composure', name: 'Composure', group: 'Mental', what: 'Holding your swing on the last three holes of events' }
  ];

  var BACKGROUNDS = [
    { id: 'football', name: 'Football', text: 'Strong legs, no touch. Hits it far, and rarely where intended.', up: { power: 4, stamina: 3 }, down: { touch: 1 } },
    { id: 'racket', name: 'Racket sports', text: 'Quick hands. A natural around the greens.', up: { touch: 3, wedges: 2, contact: 1 }, down: {} },
    { id: 'chess', name: 'Chess club', text: 'Nothing rattles you. The swing needs work.', up: { composure: 6, putting: 2 }, down: { power: 1 } }
  ];

  var TIERS = [
    { name: 'Beginner Series', hcp: [42, 64], tee: 'red', prize: 600, fee: 0 },
    { name: 'Club Evenings', hcp: [24, 40], tee: 'red', prize: 1500, fee: 150 },
    { name: 'Club Tour', hcp: [11, 24], tee: 'yellow', prize: 4000, fee: 400 },
    { name: 'Regional Tour', hcp: [3, 11], tee: 'yellow', prize: 11000, fee: 900 },
    { name: 'National Tour', hcp: [-3, 4], tee: 'white', prize: 30000, fee: 2000 }
  ];
  // Scratch score for nine holes from each tee.
  var RATING = { red: 34.0, yellow: 35.2, white: 36.4 };
  var POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 3, 2, 1, 0];

  var PRICES = { DR: 2400, '3W': 1800, '4H': 1500, '5I': 700, '6I': 700, '8I': 700, PW: 700, GW: 900, LW: 900 };
  var COACHES = [
    { name: 'No coach', wage: 0, boost: 1 },
    { name: 'Club pro', wage: 350, boost: 1.25 },
    { name: 'Performance coach', wage: 1400, boost: 1.5 }
  ];

  /* gains: attribute points for a perfect session at the bottom of the scale. balls describe the interactive version. */
  var DRILLS = {
    stock: { name: 'Stock shot', where: 'Range', cost: 80, energy: 14, pick: 'club', gains: { contact: 0.65, touch: 0.25 }, groove: 17, text: 'Same club, same target. Straightens that club and removes the slice.' },
    gate: { name: 'Fairway gate', where: 'Range', cost: 80, energy: 16, gains: { driving: 1.15, contact: 0.2 }, groove: 7, text: 'Your longest club through a 30-metre gate.' },
    ladder: { name: 'Wedge ladder', where: 'Range', cost: 80, energy: 12, gains: { wedges: 0.9, touch: 0.65 }, groove: 4, text: 'Three distances, never the same twice.' },
    irons: { name: 'Target irons', where: 'Range', cost: 80, energy: 14, gains: { irons: 1.15, contact: 0.2 }, groove: 5, text: 'A new flag for every ball.' },
    short: { name: 'Short putts', where: 'Green', cost: 0, energy: 8, gains: { putting: 1.05, composure: 0.5 }, text: 'From one to two and a half metres. Miss and you feel it.' },
    lag: { name: 'Lag putts', where: 'Green', cost: 0, energy: 8, gains: { touch: 0.85, putting: 0.4 }, text: 'Long ones. Stop them dead by the hole.' },
    bunker: { name: 'Bunker escapes', where: 'Green', cost: 0, energy: 12, gains: { bunkers: 1.6, touch: 0.2 }, text: 'Out first, close second.' },
    learn: { name: 'Learn a shot', where: 'Range', cost: 80, energy: 16, pick: 'shot', gains: { irons: 0.3, contact: 0.2 }, learn: 0.30, text: 'Draw, fade, low or high. Unlocks it on the course.' },
    gym: { name: 'Gym', where: 'Gym', cost: 0, energy: 20, passive: true, gains: { power: 0.95, stamina: 0.75 }, text: 'Longer shots, and legs that last nine holes.' },
    lesson: { name: 'Lesson', where: 'Range', cost: 900, energy: 8, passive: true, gains: { contact: 0.5 }, groove: 30, pick: 'club', text: 'A pro fixes one club. Expensive, and worth it.' },
    rest: { name: 'Rest', where: 'Home', cost: 0, energy: -32, passive: true, gains: {}, text: 'Get your energy back.' }
  };
  var SHOTS = { low: 'Low punch', draw: 'Draw', fade: 'Fade', high: 'High ball' };

  var FIRST = ['Ingrid', 'Jonas', 'Maja', 'Henrik', 'Sofie', 'Emil', 'Nora', 'Lars', 'Thea', 'Oskar', 'Amir', 'Sara', 'Petter', 'Leah', 'Mikkel', 'Aisha', 'Tobias', 'Frida', 'Sander', 'Vilde', 'Karim', 'Elin', 'Even', 'Marte'];
  var LAST = ['Haugen', 'Dahl', 'Moen', 'Strand', 'Bakke', 'Lunde', 'Hagen', 'Solberg', 'Nygaard', 'Myhre', 'Khan', 'Aas', 'Vik', 'Fjeld', 'Rønning', 'Tangen', 'Holm', 'Skaar', 'Sunde', 'Eide'];

  var OFFERS = [
    { id: 'cap', text: 'The pro shop will pay you 700 kr to wear their cap, but wants you there for a photo day.', a: ['Take the money', { money: 700, energy: -12 }], b: ['No thanks', {}] },
    { id: 'extra', text: 'A colleague is sick. You can take an extra shift for 900 kr.', a: ['Take the shift', { money: 900, energy: -18 }], b: ['Protect your week', {}] },
    { id: 'net', text: 'A neighbour is giving away a practice net. Carrying it home will wear you out.', a: ['Fetch it', { energy: -12, contact: 0.5 }], b: ['Leave it', {}] },
    { id: 'yoga', text: 'The club runs a stretching class this week for 200 kr.', a: ['Join', { money: -200, energy: 12, stamina: 0.3 }], b: ['Skip it', {}] },
    { id: 'bet', text: 'A better player offers a putting match for 400 kr. You would learn something either way.', a: ['Play', { bet: 400, putting: 0.4 }], b: ['Walk away', { composure: 0.2 }] },
    { id: 'late', text: 'Friends want you out on Friday. It will be a late one.', a: ['Go out', { energy: -16, composure: 0.6 }], b: ['Early night', { energy: 8 }] }
  ];

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function rand(c) { c.rolls = (c.rolls || 0) + 1; return P.rng(c.seed + c.rolls * 7919)(); }
  function pick(c, a) { return a[Math.floor(rand(c) * a.length)]; }

  function create(name, bg, seed) {
    var b = BACKGROUNDS.filter(function (x) { return x.id === bg; })[0] || BACKGROUNDS[0];
    var c = {
      v: 1, name: name || 'You', bg: b.id, seed: seed == null ? (Math.random() * 1e9) | 0 : seed, rolls: 0, week: 1, season: 1, tier: 0,
      money: 1200, energy: 90, left: SESSIONS, attrs: {}, groove: {}, bag: ['5W', '7I', '9I', 'SW'], learn: { low: 0, draw: 0, fade: 0, high: 0 },
      coach: 0, diffs: [], hcp: 54, table: [], news: [], offer: null, event: null, results: [], best: null, did: [], last: {}
    };
    ATTRS.forEach(function (a) { c.attrs[a.id] = 2.5 + rand(c) + (b.up[a.id] || 0) - (b.down[a.id] || 0); });
    PL.CLUBS.forEach(function (k) { c.groove[k.id] = 0; });
    c.groove['7I'] = 10;
    newTable(c);
    say(c, 'Welcome. Three training sessions a week, then the weekend. The top three in the ' + TIERS[0].name + ' after ' + SEASON + ' weeks move up.');
    return c;
  }
  function say(c, text) { c.news.unshift({ week: c.week, season: c.season, text: text }); c.news.length = Math.min(c.news.length, 12); }

  function newTable(c) {
    var t = TIERS[c.tier], used = {}, i;
    c.table = [{ me: true, name: c.name, pts: 0 }];
    for (i = 1; i < FIELD; i++) {
      var n; do { n = pick(c, FIRST) + ' ' + pick(c, LAST); } while (used[n]);
      used[n] = 1;
      c.table.push({ name: n, pts: 0, hcp: Math.round((t.hcp[0] + (t.hcp[1] - t.hcp[0]) * (i - 1 + rand(c)) / (FIELD - 1)) * 10) / 10 });
    }
  }

  /* ---------- Attributes to shots ---------- */
  function level(a) { return 47 - 2.55 * a; } // an attribute as the handicap that usually comes with it

  // opts: { late: last three holes, event: true } adds nerves and tired legs.
  function profile(c, opts) {
    opts = opts || {};
    var a = c.attrs, driver = Math.round(124 + 7.2 * a.power), clubs = {}, overall = 0;
    var weight = { driving: 0.16, irons: 0.18, wedges: 0.1, bunkers: 0.04, putting: 0.14, touch: 0.16, power: 0.1, contact: 0.12 };
    Object.keys(weight).forEach(function (k) { overall += level(a[k]) * weight[k]; });
    PL.CLUBS.forEach(function (k) {
      var skill = k.kind === 'wood' ? a.driving : k.kind === 'wedge' ? a.wedges : a.irons, g = c.groove[k.id] / 100;
      var d = PL.defaults(k.id, Math.max(-4, level(skill)), driver), t = PL.defaults(k.id, Math.max(-4, level(a.touch)), driver);
      clubs[k.id] = {
        carry: d.carry, n: 0,
        sdDeg: d.sdDeg * (1.22 - 0.34 * g),
        sdCarry: t.sdCarry * (1.15 - 0.25 * g),
        // Every beginner slices. A grooved club does not.
        bias: (k.kind === 'wood' ? 5 : k.kind === 'wedge' ? 1.5 : 3.2) * Math.pow(1 - g, 1.3),
        mishit: clamp(0.012 + 0.0042 * Math.max(0, level(a.contact)), 0.012, 0.3) * (1.35 - 0.6 * g)
      };
    });
    var nerves = 1 + Math.max(0, 45 - c.energy) / 45 * 0.15;
    if (opts.late) nerves += (20 - a.stamina) / 20 * 0.10 + (opts.event ? (20 - a.composure) / 20 * 0.18 : 0);
    var shots = {};
    Object.keys(c.learn).forEach(function (s) { shots[s] = c.learn[s] >= 1; });
    return { hcp: clamp(overall, -4, 45), driverCarry: driver, puttHcp: level(a.putting), paceHcp: level(a.touch), sand: 0.72 + 0.05 * (20 - a.bunkers) * 0.6, nerves: nerves, clubs: clubs, bag: c.bag, shots: shots, source: 'career' };
  }

  /* ---------- Training ---------- */
  function cost(d) { return DRILLS[d].cost; }
  function canTrain(c, d) {
    if (c.left < 1) return 'No sessions left this week';
    if (c.money < DRILLS[d].cost) return 'Not enough money';
    if (DRILLS[d].energy > 0 && c.energy < DRILLS[d].energy) return 'Too tired. Rest first';
    return null;
  }

  // quality: 0-1 from the interactive drill, or null when simulated. choice: club or shot id.
  function train(c, id, quality, choice) {
    var why = canTrain(c, id), d = DRILLS[id];
    if (why) return { error: why };
    var q = quality == null ? 0.42 + 0.16 * rand(c) : clamp(quality, 0, 1), out = [], repeat = c.did.filter(function (x) { return x === id; }).length;
    var tired = d.energy > 0 && c.energy < 40 ? 0.75 : 1, k = (0.35 + 0.95 * q) * COACHES[c.coach].boost * tired * Math.pow(0.8, repeat);
    if (d.passive) k = COACHES[c.coach].boost * tired * Math.pow(0.8, repeat);
    Object.keys(d.gains).forEach(function (a) { out.push(raise(c, a, d.gains[a] * k)); });
    var club = d.pick === 'club' ? choice : id === 'gate' ? c.bag[0] : null;
    if (d.groove) {
      var clubs = club ? [club] : id === 'ladder' ? c.bag.filter(function (x) { return PL.BY_ID[x].kind === 'wedge'; }) : c.bag.filter(function (x) { return PL.BY_ID[x].kind === 'iron'; });
      clubs.forEach(function (x) {
        var was = c.groove[x]; c.groove[x] = Math.min(100, was + d.groove * k * (1 - was / 135));
        out.push({ name: PL.BY_ID[x].name + ' stock shot', from: was, to: c.groove[x], pct: true });
      });
    }
    if (d.learn) {
      var b = c.learn[choice]; c.learn[choice] = Math.min(1, b + d.learn * k);
      out.push({ name: SHOTS[choice], from: b * 100, to: c.learn[choice] * 100, pct: true, unlocked: b < 1 && c.learn[choice] >= 1 });
    }
    var was = c.energy;
    c.energy = clamp(c.energy - (d.energy > 0 ? d.energy * (1.15 - 0.02 * c.attrs.stamina) : d.energy), 0, 100);
    out.push({ name: 'Energy', from: was, to: c.energy, pct: true });
    c.money -= d.cost; c.left--; c.did.push(id);
    return { gains: out, quality: q };
  }
  function raise(c, a, v) {
    var was = c.attrs[a], room = Math.pow(Math.max(0, 1 - was / 21.5), 0.8);
    c.attrs[a] = clamp(was + v * room, 1, 20);
    var info = ATTRS.filter(function (x) { return x.id === a; })[0];
    return { name: info ? info.name : a, from: was, to: c.attrs[a] };
  }

  /* ---------- Shop ---------- */
  function buyClub(c, id) { if (c.bag.indexOf(id) >= 0 || !PRICES[id] || c.money < PRICES[id]) return false; c.money -= PRICES[id]; c.bag.push(id); c.bag.sort(function (a, b) { return PL.BY_ID[a].order - PL.BY_ID[b].order; }); return true; }
  function hire(c, i) { if (!COACHES[i] || c.money < COACHES[i].wage) return false; c.coach = i; return true; }

  function answer(c, yes) {
    var o = OFFERS.filter(function (x) { return x.id === c.offer; })[0], e = o[yes ? 'a' : 'b'][1], out = [];
    Object.keys(e).forEach(function (k) {
      if (k === 'money') { c.money = Math.max(0, c.money + e[k]); }
      else if (k === 'energy') c.energy = clamp(c.energy + e[k], 0, 100);
      else if (k === 'bet') { var win = rand(c) < clamp(0.2 + c.attrs.putting / 30, 0.2, 0.8); c.money = Math.max(0, c.money + (win ? e[k] : -e[k])); out.push(win ? 'You won the match and ' + e[k] + ' kr.' : 'You lost ' + e[k] + ' kr, and saw how a good stroke looks.'); }
      else raise(c, k, e[k]);
    });
    c.offer = null;
    if (out.length) say(c, out[0]);
    return out[0] || null;
  }

  /* ---------- Weekend ---------- */
  function isEvent(c) { return c.week % 2 === 0; }
  function fee(c) { return isEvent(c) ? TIERS[c.tier].fee : 0; }

  // Sets up the weekend's round. Rivals' cards are drawn now and revealed hole by hole.
  function startWeekend(c) {
    var t = TIERS[c.tier], ev = isEvent(c);
    if (ev) c.money = Math.max(0, c.money - t.fee);
    c.event = { event: ev, tier: c.tier, tee: t.tee, seed: Math.floor(rand(c) * 1e6), scores: [], field: [] };
    if (ev) c.event.field = c.table.filter(function (r) { return !r.me; }).map(function (r) { return { name: r.name, card: rivalCard(c, r.hcp, t.tee) }; });
    return c.event;
  }
  function rivalCard(c, h, tee) {
    var r = P.rng(c.seed + Math.floor(rand(c) * 1e8)), form = P.gauss(r) * 0.12, mean = (RATING[tee] - C.par + h / 2 + 1.2) / 9 + form, sd = 0.66 + 0.014 * Math.max(0, h);
    return C.HOLES.map(function (o) { return clamp(Math.round(o.par + mean + sd * P.gauss(r)), Math.max(2, o.par - 2), MAX); });
  }
  function sum(a) { return a.reduce(function (x, y) { return x + y; }, 0); }

  // Leaderboard after n holes.
  function board(c, n) {
    var e = c.event, par = sum(C.HOLES.slice(0, n).map(function (h) { return h.par; }));
    var rows = e.field.map(function (f) { return { name: f.name, total: sum(f.card.slice(0, n)) }; });
    rows.push({ name: c.name, me: true, total: sum(e.scores.slice(0, n)) });
    rows.sort(function (a, b) { return a.total - b.total || (a.me ? -1 : b.me ? 1 : 0); });
    rows.forEach(function (r) { r.toPar = r.total - par; r.pos = 1 + rows.filter(function (x) { return x.total < r.total; }).length; });
    return rows;
  }

  function wind(seed, i) {
    var r = P.rng(seed + i * 101), a = r() * Math.PI * 2, v = 0.5 + Math.pow(r(), 1.4) * 7;
    return { x: Math.sin(a) * v, y: Math.cos(a) * v, speed: v };
  }

  // Plays one hole without the player. Returns the score.
  function simHole(c, i) {
    var e = c.event, hole = C.build(i, e.tee, e.seed + i), prof = profile(c, { late: i >= 6, event: e.event }), r = P.rng(e.seed * 3 + i * 977 + c.week), w = wind(e.seed, i);
    var ball = { x: hole.tee.x, y: hole.tee.y }, surface = S.TEE, n = 0, err = PL.puttError(prof);
    while (n < MAX) {
      var sit = { ball: ball, surface: surface, hole: hole, wind: w, profile: prof }, end;
      if (surface === S.GREEN) {
        var a = Q.advisePutt(sit, null, true).best, slip = 1.25; // nobody reads every green perfectly
        end = P.putt(ball, a.dir + err.sdDeg * slip * P.gauss(r), Math.max(0.05, a.len * (1 + err.sdPace * slip * P.gauss(r))), hole.land, {});
      } else end = P.shot(ball, PL.sample(PL.prepare(prof, Q.quick(sit), surface), r), w, hole.land, { rand: r, dt: 0.04 });
      var o = Q.settle(end, ball, surface, hole.land);
      n += o.strokes;
      if (o.holed) break;
      if (o.surface === S.GREEN && Q.dist(o, hole.pin) < 0.45) { n++; break; }
      ball = { x: o.x, y: o.y }; surface = o.surface;
    }
    n = Math.min(MAX, n);
    e.scores.push(n);
    return n;
  }

  // World Handicap System table: how many of the last scores count, and the adjustment.
  function handicap(diffs) {
    var d = diffs.slice(-20), n = d.length, t = [[0, 0], [1, -2], [1, -2], [1, -2], [1, -1], [1, 0], [2, -1], [2, 0], [2, 0], [3, 0], [3, 0], [3, 0], [4, 0], [4, 0], [4, 0], [5, 0], [5, 0], [6, 0], [6, 0], [7, 0], [8, 0]][n];
    if (!n) return 54;
    var best = d.slice().sort(function (a, b) { return a - b; }).slice(0, t[0]);
    return Math.min(54, Math.round((sum(best) / t[0] + t[1]) * 10) / 10);
  }

  function finishWeekend(c) {
    var e = c.event, total = sum(e.scores), was = c.hcp, out = { total: total, toPar: total - C.par, event: e.event, from: was };
    c.diffs.push(Math.round((total - RATING[e.tee]) * 20) / 10); c.diffs = c.diffs.slice(-20);
    c.hcp = handicap(c.diffs); out.hcp = c.hcp;
    if (c.best == null || total < c.best) { out.record = c.best != null; c.best = total; }
    c.energy = clamp(c.energy - 14, 0, 100);
    raise(c, 'composure', e.event ? 0.35 : 0.1); raise(c, 'touch', 0.1);
    if (e.event) {
      var rows = board(c, 9), t = TIERS[c.tier];
      rows.forEach(function (r, i) { var row = c.table.filter(function (x) { return x.name === r.name && !!x.me === !!r.me; })[0]; row.pts += POINTS[r.pos - 1]; });
      out.pos = rows.filter(function (r) { return r.me; })[0].pos; out.rows = rows; out.pts = POINTS[out.pos - 1];
      out.prize = Math.round(t.prize * ([1, 0.6, 0.4, 0.2, 0.1][out.pos - 1] || 0));
      c.money += out.prize;
      say(c, 'You finished ' + ord(out.pos) + ' with ' + total + (out.prize ? ' and won ' + out.prize + ' kr.' : '.'));
    } else say(c, 'You shot ' + total + ' in a practice round.' + (c.hcp < was ? ' Handicap down to ' + c.hcp + '.' : ''));
    c.results.unshift({ season: c.season, week: c.week, total: total, pos: out.pos || null, hcp: c.hcp, tier: c.tier }); c.results = c.results.slice(0, 30);
    c.event = null;
    out.season = nextWeek(c);
    return out;
  }

  // Stay home: no score, but more energy for next week.
  function skipWeekend(c) { c.event = null; c.energy = clamp(c.energy + 12, 0, 100); return nextWeek(c); }

  function nextWeek(c) {
    var end = null;
    PL.CLUBS.forEach(function (k) { if (c.did.indexOf('stock') < 0) c.groove[k.id] = Math.max(0, c.groove[k.id] - 0.6); });
    c.week++; c.left = SESSIONS; c.did = [];
    c.energy = clamp(c.energy + 30, 0, 100);
    c.money += 750;
    if (COACHES[c.coach].wage) {
      if (c.money >= COACHES[c.coach].wage) c.money -= COACHES[c.coach].wage;
      else { c.coach = 0; say(c, 'You could not pay your coach, who has moved on.'); }
    }
    if (c.week > SEASON) {
      var t = standings(c), pos = t.map(function (r) { return !!r.me; }).indexOf(true) + 1, up = pos <= 3 && c.tier < TIERS.length - 1, down = pos >= FIELD - 1 && c.tier > 0;
      end = { pos: pos, tier: TIERS[c.tier].name, up: up, down: down, champion: pos === 1 && c.tier === TIERS.length - 1 };
      if (up) c.tier++; else if (down) c.tier--;
      end.next = TIERS[c.tier].name;
      c.week = 1; c.season++;
      newTable(c);
      say(c, 'Season over: ' + ord(pos) + ' in the ' + end.tier + '. ' + (end.champion ? 'You are the national champion.' : up ? 'You move up to the ' + end.next + '.' : down ? 'You drop to the ' + end.next + '.' : 'You stay for another go.'));
    }
    c.offer = rand(c) < 0.4 ? pick(c, OFFERS).id : null;
    return end;
  }
  function standings(c) { return c.table.slice().sort(function (a, b) { return b.pts - a.pts || (a.me ? -1 : 1); }); }
  function ord(n) { return n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'); }

  // One useful sentence a week: the cheapest improvement available.
  function report(c) {
    var a = c.attrs, worst = c.bag.slice().sort(function (x, y) { return c.groove[x] - c.groove[y]; })[0], p = profile(c);
    if (c.energy < 40) return { drill: 'rest', text: 'You are running on empty. Tired sessions teach you less, and tired swings spray.' };
    var need = [['stock', c.groove[worst] / 5, 'Your ' + PL.BY_ID[worst].name.toLowerCase() + ' starts about ' + p.clubs[worst].bias.toFixed(0) + '\u00b0 right of target. Groove a stock shot with it.'],
      ['gate', a.driving, 'Tee shots are finding trouble. Work on direction with your longest club.'], ['irons', a.irons, 'Approaches are missing left and right. Go and hit some flags.'],
      ['ladder', a.wedges, 'Wedges should be easy strokes, and right now they are not.'], ['short', a.putting, 'Too many short putts are slipping by.'],
      ['lag', a.touch, 'Distance control is costing you, on the greens and off them.'], ['gym', a.power - 1, 'You are short off the tee. Some time in the gym makes every hole shorter.'],
      ['bunker', a.bunkers + 3, 'You leave too many in the sand.']].sort(function (x, y) { return x[1] - y[1]; })[0];
    return { drill: need[0], text: need[2], club: worst };
  }

  Golf.career = {
    ATTRS: ATTRS, BACKGROUNDS: BACKGROUNDS, TIERS: TIERS, DRILLS: DRILLS, SHOTS: SHOTS, PRICES: PRICES, COACHES: COACHES, OFFERS: OFFERS, SEASON: SEASON, SESSIONS: SESSIONS, RATING: RATING,
    create: create, profile: profile, train: train, canTrain: canTrain, buyClub: buyClub, hire: hire, answer: answer, isEvent: isEvent, fee: fee, startWeekend: startWeekend,
    simHole: simHole, board: board, wind: wind, finishWeekend: finishWeekend, skipWeekend: skipWeekend, handicap: handicap, standings: standings, report: report, ord: ord
  };
  if (typeof module !== 'undefined') module.exports = Golf;
})(typeof window !== 'undefined' ? window : globalThis);
