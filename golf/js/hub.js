/* Career screens: the week, the golfer, the bag and the table. */
(function (root) {
  'use strict';
  var Golf = root.Golf, K = Golf.career, PL = Golf.player, C = Golf.course, A = Golf.app, el = A.el;
  var $ = function (id) { return document.getElementById(id); };
  var tab = 'week', running = 0, bg = 'football';
  function car() { return A.store.career; }
  function kr(n) { return n.toLocaleString('en-GB').replace(/,/g, ' ') + ' kr'; }
  function btn(text, fn, cls) { var b = el('button', text, 'btn' + (cls ? ' ' + cls : '')); b.onclick = fn; return b; }
  function box(title, cls) { var s = el('section', null, 'panel' + (cls ? ' ' + cls : '')); if (title) s.append(el('h2', title, 'panel__title')); return s; }
  function meter(v, cls) { var m = el('span', null, 'meter' + (cls ? ' ' + cls : '')), i = el('i'); i.style.width = Math.max(0, Math.min(100, v)) + '%'; m.append(i); return m; }

  function ask() { $('dlg-ask').showModal(); $('dlg-ask').scrollTop = 0; }

  function line() { var c = car(); return c.name + ', handicap ' + c.hcp + '. ' + K.TIERS[c.tier].name + ', season ' + c.season + ', week ' + c.week + '.'; }

  function open() {
    $('start').hidden = $('game').hidden = true; $('hub').hidden = false;
    var c = car();
    // The round is over once every hole has a score.
    if (c.event && c.event.scores.length === 9 && !running) { settle(); return; }
    draw();
  }

  function draw() {
    var c = car();
    $('hub-name').textContent = c.name; $('hub-when').textContent = 'Season ' + c.season + ', week ' + c.week + ' of ' + K.SEASON;
    $('hub-hcp').textContent = c.hcp; $('hub-money').textContent = kr(c.money); $('hub-energy').textContent = Math.round(c.energy) + '%';
    $('hub-energybar').style.width = c.energy + '%'; $('hub-energybar').className = c.energy < 40 ? 'low' : '';
    document.querySelectorAll('.tabs button').forEach(function (b) { b.setAttribute('aria-current', b.dataset.tab === tab ? 'page' : 'false'); });
    var m = $('hub-main'); m.textContent = '';
    if (tab === 'week') c.event ? weekend(m, c) : week(m, c); else if (tab === 'golfer') golfer(m, c); else if (tab === 'bag') bag(m, c); else table(m, c);
  }
  function go(t) { tab = t; draw(); $('hub-main').scrollTop = 0; }

  /* ---------- Week ---------- */
  function week(m, c) {
    var s, t = K.TIERS[c.tier], ev = K.isEvent(c);
    if (c.offer) {
      var o = K.OFFERS.filter(function (x) { return x.id === c.offer; })[0];
      s = box('An offer'); s.append(el('p', o.text)); var r = el('div', null, 'actions');
      [true, false].forEach(function (yes) { r.append(btn(o[yes ? 'a' : 'b'][0], function () { K.answer(c, yes); A.save(); draw(); })); });
      s.append(r); m.append(s);
    }
    function weekendBox() {
    var s = box('Weekend: ' + (ev ? t.name : 'no event'));
    s.append(el('p', ev ? 'Nine holes from the ' + t.tee + ' tees against eleven others. ' + (t.fee ? 'Entry ' + kr(t.fee) + ', first prize ' : 'First prize ') + kr(t.prize) + '.' : 'A practice round counts for your handicap. Staying home gives you more energy next week.'));
    var acts = el('div', null, 'actions');
    acts.append(btn(ev ? 'Go to the event' : 'Play a practice round', function () { K.startWeekend(c); A.dropRound(); go('week'); }, c.left ? '' : 'btn--primary'));
    if (!ev || c.energy < 40) acts.append(btn('Stay home', function () { var e = K.skipWeekend(c); A.save(); if (e) season(e); else go('week'); }, 'btn--ghost'));
    s.append(acts); m.append(s);
    }
    if (!c.left) weekendBox();
    s = box('Training, ' + (c.left ? c.left + (c.left === 1 ? ' session' : ' sessions') + ' left' : 'done for the week'));
    if (c.left) {
      var rep = K.report(c);
      var tipBox = el('div', null, 'coach'); tipBox.append(el('p', rep.text));
      tipBox.append(btn(K.DRILLS[rep.drill].name, function () { choose(rep.drill, rep.club); }, 'btn--primary'));
      s.append(tipBox);
      var ul = el('ul', null, 'drills');
      Object.keys(K.DRILLS).forEach(function (id) {
        var d = K.DRILLS[id], why = K.canTrain(c, id), li = el('li'), b = el('button'), up = el('span', null, 'drills__top');
        up.append(el('strong', d.name), el('span', (d.cost ? kr(d.cost) + ', ' : '') + (d.energy < 0 ? '+' + -d.energy : '\u2212' + d.energy) + ' energy', 'drills__cost'));
        b.append(up, el('span', why || d.text, 'drills__text')); b.disabled = !!why;
        b.onclick = function () { choose(id); }; li.append(b); ul.append(li);
      });
      s.append(ul);
    }
    m.append(s);
    if (c.left) weekendBox();
    s = box('News'); c.news.slice(0, 5).forEach(function (n) { s.append(el('p', n.text)); }); m.append(s);
  }

  // Picks a club or shot if the drill needs one, then asks how to do it.
  function choose(id, preset) {
    var c = car(), d = K.DRILLS[id], b = $('ask-body');
    if (id === 'rest' || id === 'gym') { apply(id, null, null); return; }
    $('ask-h').textContent = d.name; b.textContent = ''; b.append(el('p', d.text));
    var val = null, sel;
    if (d.pick) {
      sel = el('select'); sel.id = 'ask-pick';
      if (d.pick === 'club') c.bag.forEach(function (k) { var o = el('option', PL.BY_ID[k].name + ', ' + Math.round(c.groove[k]) + '% grooved'); o.value = k; sel.append(o); });
      else Object.keys(K.SHOTS).forEach(function (k) { if (c.learn[k] >= 1) return; var o = el('option', K.SHOTS[k] + ', ' + Math.round(c.learn[k] * 100) + '% learned'); o.value = k; sel.append(o); });
      if (!sel.options.length) { b.append(el('p', 'You already have every shot.')); ask(); return; }
      if (preset && d.pick === 'club') sel.value = preset;
      var l = el('label', d.pick === 'club' ? 'Club' : 'Shot', 'field'); l.append(sel); b.append(l);
    }
    var acts = el('div', null, 'stack');
    function run(fn) { return function () { val = sel ? sel.value : null; $('dlg-ask').close(); fn(); }; }
    if (d.passive) acts.append(btn('Book it', run(function () { apply(id, null, val); }), 'btn--primary btn--wide'));
    else {
      acts.append(btn('Hit the balls yourself', run(function () {
        $('hub').hidden = true;
        Golf.drill.start({ id: id, choice: val, profile: K.profile(c), fmt: A.len, onDone: function (q) { $('hub').hidden = false; if (q == null) { draw(); return; } apply(id, q, val); } });
      }), 'btn--primary btn--wide'));
      acts.append(btn('Simulate the session', run(function () { apply(id, null, val); }), 'btn--wide'));
      acts.append(el('p', 'Good swings teach more than a simulated session. Sloppy ones teach less.', 'hint'));
    }
    b.append(acts); ask();
  }

  function apply(id, q, choice) {
    var c = car(), r = K.train(c, id, q, choice), b = $('ask-body');
    A.save();
    $('ask-h').textContent = r.error ? 'Not now' : q == null ? K.DRILLS[id].name : 'Session score ' + Math.round(q * 100);
    b.textContent = '';
    if (r.error) b.append(el('p', r.error + '.'));
    else {
      var dl = el('dl', null, 'gains');
      r.gains.forEach(function (g) {
        var w = el('div'), f = function (v) { return g.pct ? Math.round(v) + '%' : v.toFixed(1); };
        w.append(el('dt', g.name), el('dd', f(g.from) + ' to ' + f(g.to))); dl.append(w);
        if (g.unlocked) b.append(el('p', g.name + ' unlocked. You can use it on the course now.'));
      });
      b.append(dl);
      if (c.did.length > 1 && c.did.slice(0, -1).indexOf(id) >= 0) b.append(el('p', 'The same drill twice in a week gives less each time.', 'hint'));
    }
    b.append(btn('Continue', function () { $('dlg-ask').close(); }, 'btn--primary btn--wide'));
    draw(); ask();
  }

  /* ---------- Weekend ---------- */
  function weekend(m, c) {
    var e = c.event, n = e.scores.length, s = box(e.event ? K.TIERS[e.tier].name : 'Practice round'), live = A.openRound();
    var par = C.HOLES.slice(0, n).reduce(function (a, h) { return a + h.par; }, 0), tot = e.scores.reduce(function (a, b) { return a + b; }, 0);
    s.append(el('p', running ? 'Playing hole ' + (n + 1) + '\u2026' : n ? 'Through ' + n + ' holes: ' + tot + ' (' + A.toPar(tot - par) + ').' : 'You are on the first tee.'));
    var strip = el('ol', null, 'strip');
    C.HOLES.forEach(function (h, i) { var li = el('li'); li.append(el('span', i + 1), el('b', i < n ? e.scores[i] : '\u00b7')); if (i < n) li.className = e.scores[i] < h.par ? 'under' : e.scores[i] > h.par + 1 ? 'over' : ''; strip.append(li); });
    s.append(strip);
    if (running) s.append(btn('Stop here', function () { running = 0; }, 'btn--wide'));
    else {
      var acts = el('div', null, 'stack'), mid = live && (live.strokes > 0 || live.finished);
      acts.append(btn(mid ? 'Continue hole ' + (n + 1) : n ? 'Play from hole ' + (n + 1) : 'Play all nine', A.careerRound, 'btn--primary btn--wide'));
      if (!mid) {
        if (n < 6) acts.append(btn('Simulate to the last three', function () { sim(6); }, 'btn--wide'));
        acts.append(btn('Simulate the rest', function () { sim(9); }, 'btn--wide'));
      }
      s.append(acts);
      if (e.event && n < 9) s.append(el('p', 'The last three holes test your Composure and Stamina.', 'hint'));
    }
    m.append(s);
    if (e.event && n) m.append(leaders(K.board(c, n)));
  }
  function leaders(rows) {
    var s = box('Leaderboard'), t = el('table', null, 'card'), b = el('tbody');
    rows.forEach(function (r) { var tr = el('tr', null, r.me ? 'me' : ''), nm = el('th', r.name); nm.scope = 'row'; var p = el('td', r.pos); p.style.textAlign = 'left'; tr.append(p, nm, el('td', A.toPar(r.toPar)), el('td', r.total)); b.append(tr); });
    t.append(b); s.append(t); return s;
  }
  function sim(to) {
    var c = car(), id = running = Date.now();
    A.dropRound(); draw();
    (function step() {
      if (running !== id) { A.save(); if (car().event) draw(); return; }
      if (c.event.scores.length >= to) { running = 0; A.save(); open(); return; }
      K.simHole(c, c.event.scores.length); A.save(); draw();
      setTimeout(step, 260);
    })();
  }

  function settle() {
    var c = car(), r = K.finishWeekend(c), b = $('ask-body');
    A.dropRound();
    $('ask-h').textContent = r.event ? 'You finished ' + K.ord(r.pos) : 'Practice round done';
    b.textContent = ''; b.append(el('p', r.total + ' (' + A.toPar(r.toPar) + ')', 'big'));
    if (r.record) b.append(el('p', 'Your best nine holes so far.'));
    b.append(el('p', (r.event ? r.pts + ' points' + (r.prize ? ' and ' + kr(r.prize) : '') + '. ' : '') + 'Handicap ' + (r.hcp === r.from ? 'stays at ' + r.hcp : r.hcp < r.from ? 'down from ' + r.from + ' to ' + r.hcp : 'up from ' + r.from + ' to ' + r.hcp) + '.'));
    if (r.rows) b.append(leaders(r.rows));
    b.append(btn(r.season ? 'Season summary' : 'Next week', function () { $('dlg-ask').close(); if (r.season) season(r.season); }, 'btn--primary btn--wide'));
    tab = 'week'; draw(); ask();
  }
  function season(e) {
    var b = $('ask-body'); tab = 'week'; draw();
    $('ask-h').textContent = e.champion ? 'National champion' : e.up ? 'Promoted' : e.down ? 'Relegated' : 'Season over';
    b.textContent = ''; b.append(el('p', 'You finished ' + K.ord(e.pos) + ' in the ' + e.tier + '.'));
    b.append(el('p', e.champion ? 'From a half set and a slice to the top of the country. Come back and defend it.' : e.up ? 'Next season you play the ' + e.next + '. The field is better, and so is the money.' : e.down ? 'Back to the ' + e.next + ' to rebuild.' : 'The top three go up. Same tour again next season.'));
    b.append(btn('Start the new season', function () { $('dlg-ask').close(); }, 'btn--primary btn--wide'));
    ask();
  }

  /* ---------- Golfer, bag, table ---------- */
  function golfer(m, c) {
    ['Technique', 'Physical', 'Mental'].forEach(function (g) {
      var s = box(g), dl = el('dl', null, 'attrs');
      K.ATTRS.filter(function (a) { return a.group === g; }).forEach(function (a) {
        var v = c.attrs[a.id], w = el('div'), dt = el('dt'); dt.append(el('strong', a.name), el('span', a.what));
        w.append(dt, meter(v * 5), el('dd', v.toFixed(1), v >= 15 ? 'hi' : v >= 10 ? 'mid' : '')); dl.append(w);
      });
      s.append(dl); m.append(s);
    });
    var s = box('Shots'), dl = el('dl', null, 'attrs');
    Object.keys(K.SHOTS).forEach(function (k) { var v = c.learn[k], w = el('div'), dt = el('dt'); dt.append(el('strong', K.SHOTS[k])); w.append(dt, meter(v * 100, 'meter--blue'), el('dd', v >= 1 ? 'Yours' : Math.round(v * 100) + '%')); dl.append(w); });
    s.append(dl); m.append(s);
    s = box('Coach');
    K.COACHES.forEach(function (k, i) {
      var r = el('div', null, 'line'), t = el('div'); t.append(el('strong', k.name), el('span', k.wage ? kr(k.wage) + ' a week, training works ' + Math.round((k.boost - 1) * 100) + '% better' : 'Free'));
      var b = btn(c.coach === i ? 'Current' : 'Choose', function () { K.hire(c, i); A.save(); draw(); }, 'btn--small'); b.disabled = c.coach === i || c.money < k.wage; r.append(t, b); s.append(r);
    });
    m.append(s);
  }

  function bag(m, c) {
    var p = K.profile(c), s = box('Your bag');
    s.append(el('p', 'Grooving a club straightens its slice and tightens the pattern. It fades slowly in weeks without stock shot practice.', 'hint'));
    c.bag.forEach(function (k) {
      var r = el('div', null, 'line'), t = el('div'), g = c.groove[k], bias = p.clubs[k].bias;
      t.append(el('strong', PL.BY_ID[k].name), el('span', A.len(p.clubs[k].carry) + ', ' + (bias < 0.4 ? 'straight' : bias.toFixed(1) + '\u00b0 slice')));
      var gr = el('div', null, 'groove'); gr.append(meter(g, 'meter--blue'), el('span', Math.round(g) + '%')); r.append(t, gr); s.append(r);
    });
    m.append(s);
    var shop = PL.CLUBS.filter(function (k) { return c.bag.indexOf(k.id) < 0; });
    if (!shop.length) return;
    s = box('Used clubs for sale');
    shop.forEach(function (k) {
      var r = el('div', null, 'line'), t = el('div'); t.append(el('strong', k.name), el('span', 'You would carry it ' + A.len(p.clubs[k.id].carry)));
      var b = btn(kr(K.PRICES[k.id]), function () { K.buyClub(c, k.id); A.save(); draw(); }, 'btn--small'); b.disabled = c.money < K.PRICES[k.id]; b.setAttribute('aria-label', 'Buy ' + k.name + ' for ' + kr(K.PRICES[k.id])); r.append(t, b); s.append(r);
    });
    m.append(s);
  }

  function table(m, c) {
    var s = box(K.TIERS[c.tier].name), t = el('table', null, 'card'), b = el('tbody');
    K.standings(c).forEach(function (r, i) {
      var tr = el('tr', null, (r.me ? 'me' : '') + (i === 2 && c.tier < 4 ? ' cut' : '')), p = el('td', i + 1), n = el('th', r.name); n.scope = 'row'; p.style.textAlign = 'left';
      tr.append(p, n, el('td', r.me ? c.hcp : r.hcp), el('td', r.pts)); b.append(tr);
    });
    var h = el('thead'), hr = el('tr'); ['', 'Name', 'Hcp', 'Points'].forEach(function (x) { var q = el('th', x); q.scope = 'col'; hr.append(q); }); h.append(hr);
    t.append(h, b); s.append(t); if (c.tier < 4) s.append(el('p', 'The top three move up to the ' + K.TIERS[c.tier + 1].name + '.', 'hint')); m.append(s);
    if (c.results.length) {
      s = box('Your rounds'); t = el('table', null, 'card'); b = el('tbody'); h = el('thead'); hr = el('tr');
      ['When', 'Place', 'Score', 'Hcp'].forEach(function (x) { var q = el('th', x); q.scope = 'col'; hr.append(q); }); h.append(hr);
      c.results.slice(0, 12).forEach(function (r) { var tr = el('tr'), w = el('th', 'S' + r.season + ' week ' + r.week); w.scope = 'row'; tr.append(w, el('td', r.pos ? K.ord(r.pos) : 'Practice'), el('td', r.total), el('td', r.hcp)); b.append(tr); });
      t.append(h, b); s.append(t); if (c.best) s.append(el('p', 'Best nine holes: ' + c.best + '.', 'hint')); m.append(s);
    }
  }

  /* ---------- New career ---------- */
  function newForm() {
    var w = $('nc-bg'); w.textContent = '';
    K.BACKGROUNDS.forEach(function (b) {
      var l = el('label', null, 'pick'), i = el('input'), t = el('span'); i.type = 'radio'; i.name = 'bg'; i.value = b.id; i.checked = b.id === bg; i.onchange = function () { bg = b.id; };
      t.append(el('strong', b.name), el('span', b.text)); l.append(i, t); w.append(l);
    });
    $('nc-warn').hidden = !A.store.career; $('new-career').hidden = false; $('new-career').scrollIntoView({ block: 'nearest' });
  }
  $('btn-career').onclick = function () { if (car()) open(); else newForm(); };
  $('btn-restart').onclick = newForm;
  $('nc-go').onclick = function () { A.store.career = K.create($('nc-name').value.trim().slice(0, 20), bg); A.dropRound(); tab = 'week'; open(); };
  $('hub-exit').onclick = function () { running = 0; A.home(); $('hub').hidden = true; };
  document.querySelectorAll('.tabs button').forEach(function (b) { b.onclick = function () { go(b.dataset.tab); }; });

  Golf.hub = { open: open, line: line };
  A.home();
})(window);
