// Skål – tell øl og drinker med gjengen
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const MIN = 6e4, HOUR = 36e5, DAY = 864e5;
const PTS = { b: 1, d: 1.5 };
const EMOJIS = ['🍺', '🍻', '🍸', '🍹', '🥂', '🦊', '🐻', '🦄', '🐸', '🐙', '🔥', '⚡', '🎸', '🏴‍☠️', '👑', '🤠'];
const MILESTONES = [10, 25, 50, 100, 250, 500, 1000, 2500];
const GLASS_FULL = 10; // poeng i kveld før glasset er fullt

const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};

let token = store.get('skal.token');
let state = { me: null, users: [], needsCode: false };
let period = 'tonight';
let mode = 'login';
let pickedEmoji = EMOJIS[0];

// ---------- formatting ----------
const fmt = (n) => n.toLocaleString('nb-NO', { maximumFractionDigits: 1 });
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clock = (ts) => new Date(ts).toLocaleTimeString('nb-NO', { hour: '2-digit', minute: '2-digit' });
function ago(ts) {
  const diff = Date.now() - ts;
  if (diff < MIN) return 'nå nettopp';
  if (diff < HOUR) return `${Math.floor(diff / MIN)} min siden`;
  const d = new Date(ts), now = new Date();
  if (d.toDateString() === now.toDateString()) return `i dag ${clock(ts)}`;
  const y = new Date(now); y.setDate(y.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return `i går ${clock(ts)}`;
  return `${d.toLocaleDateString('nb-NO', { day: 'numeric', month: 'short' })} ${clock(ts)}`;
}
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const breakdown = (t) => [t.b && `${plural(t.b, 'øl', 'øl')}`, t.d && `${plural(t.d, 'drink', 'drinker')}`].filter(Boolean).join(' · ');

// ---------- time windows (en «kveld» varer til kl. 06) ----------
function tonightStart(now = Date.now()) {
  const d = new Date(now); d.setHours(6, 0, 0, 0);
  if (d.getTime() > now) d.setDate(d.getDate() - 1);
  return d.getTime();
}
function weekStart(now = Date.now()) {
  const d = new Date(tonightStart(now));
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
}
const periodStart = (p) => (p === 'tonight' ? tonightStart() : p === 'week' ? weekStart() : 0);
function dayNum(ts) { const d = new Date(ts - 6 * HOUR); return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY); }

// ---------- stats ----------
function tally(entries, from = 0) {
  let b = 0, d = 0;
  for (const [, t, ts] of entries) if (ts >= from) (t === 'b' ? b++ : d++);
  return { b, d, pts: b * PTS.b + d * PTS.d };
}
function within(ts, n, ms) {
  for (let i = 0; i + n - 1 < ts.length; i++) if (ts[i + n - 1] - ts[i] <= ms) return true;
  return false;
}
function profile(entries) {
  const ts = entries.map((e) => e[2]);
  const days = new Map();
  for (const [, t, s] of entries) { const k = dayNum(s); if (!days.has(k)) days.set(k, { types: new Set(), pts: 0 }); const x = days.get(k); x.types.add(t); x.pts += PTS[t]; }
  const sorted = [...days.keys()].sort((a, b) => a - b);
  let run = 0, best = 0;
  sorted.forEach((k, i) => { run = i && k === sorted[i - 1] + 1 ? run + 1 : 1; best = Math.max(best, run); });
  return {
    ...tally(entries), n: entries.length, ts, days, streak: best,
    hours: ts.map((t) => new Date(t).getHours()),
    bestNight: Math.max(0, ...[...days.values()].map((x) => x.pts)),
  };
}

const BADGES = [
  { id: 'first', e: '🍺', n: 'Første slurk', d: 'Logg din første enhet', t: (p) => p.n >= 1 },
  { id: 'p10', e: '🔟', n: 'Tierklubben', d: '10 poeng totalt', t: (p) => p.pts >= 10 },
  { id: 'p25', e: '🥉', n: 'Kvartsjef', d: '25 poeng totalt', t: (p) => p.pts >= 25 },
  { id: 'p50', e: '🥈', n: 'Halvt hundre', d: '50 poeng totalt', t: (p) => p.pts >= 50 },
  { id: 'p100', e: '💯', n: 'Hundreklubben', d: '100 poeng totalt', t: (p) => p.pts >= 100 },
  { id: 'p250', e: '🥇', n: 'Tørstig legende', d: '250 poeng totalt', t: (p) => p.pts >= 250 },
  { id: 'p500', e: '👑', n: 'Ølkonge', d: '500 poeng totalt', t: (p) => p.pts >= 500 },
  { id: 'quick', e: '⚡', n: 'Lynrask', d: '2 enheter innen 10 min', t: (p) => within(p.ts, 2, 10 * MIN) },
  { id: 'hat', e: '🎩', n: 'Hat trick', d: '3 enheter innen 1 time', t: (p) => within(p.ts, 3, HOUR) },
  { id: 'five', e: '🖐️', n: 'Femmer\'n', d: '5 enheter innen 2 timer', t: (p) => within(p.ts, 5, 2 * HOUR) },
  { id: 'marathon', e: '🏃', n: 'Maraton', d: '10 enheter på én kveld', t: (p) => within(p.ts, 10, 12 * HOUR) },
  { id: 'cocktail', e: '🍸', n: 'Cocktailsjef', d: '10 drinker totalt', t: (p) => p.d >= 10 },
  { id: 'mix', e: '🔀', n: 'Miksmaster', d: 'Øl og drink samme kveld', t: (p) => [...p.days.values()].some((x) => x.types.size === 2) },
  { id: 'early', e: '☀️', n: 'Formiddagspils', d: 'Logg mellom 06 og 12', t: (p) => p.hours.some((h) => h >= 6 && h < 12) },
  { id: 'owl', e: '🦉', n: 'Nattugle', d: 'Logg mellom 02 og 05', t: (p) => p.hours.some((h) => h >= 2 && h < 5) },
  { id: 'weekend', e: '🎉', n: 'Helgekriger', d: 'Fredag, lørdag og søndag samme helg', t: (p) => [...p.days.keys()].some((k) => new Date(k * DAY).getUTCDay() === 5 && p.days.has(k + 1) && p.days.has(k + 2)) },
  { id: 'streak', e: '🔥', n: 'Tre på rad', d: 'Logg tre dager på rad', t: (p) => p.streak >= 3 },
  { id: 'regular', e: '🪑', n: 'Stamgjest', d: 'Logg på 10 ulike dager', t: (p) => p.days.size >= 10 },
];
const earned = (entries) => { const p = profile(entries); return BADGES.filter((b) => b.t(p)); };

const meUser = () => state.users.find((u) => u.id === state.me);
const userById = (id) => state.users.find((u) => u.id === id);

function standings(p) {
  const from = periodStart(p);
  const rows = state.users.map((u) => ({ u, ...tally(u.entries, from) }))
    .sort((a, b) => b.pts - a.pts || a.u.name.localeCompare(b.u.name, 'nb'));
  let rank = 0, last = null;
  rows.forEach((r, i) => { if (r.pts !== last) { rank = i + 1; last = r.pts; } r.rank = rank; });
  return rows;
}

// ---------- API ----------
async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(data.error || `Noe gikk galt (${res.status})`); e.status = res.status; throw e; }
  return data;
}

async function load() {
  const data = await api('/api/state');
  state = data;
  if (token && !data.me) { token = null; store.del('skal.token'); }
  return data;
}

// ---------- UI: auth ----------
function showAuth() {
  $('#shell').hidden = true;
  $('#install').hidden = true;
  $('#auth').hidden = false;
  $('#codeField').hidden = !state.needsCode;
  renderQuickNames();
}
function setMode(m) {
  mode = m;
  $$('#authForm .seg__btn').forEach((b) => { const on = b.dataset.mode === m; b.classList.toggle('is-active', on); b.setAttribute('aria-selected', on); });
  $('.register-only').hidden = m !== 'register';
  $('#authSubmit').textContent = m === 'register' ? 'Lag bruker' : 'Logg inn';
  $('#fPin').autocomplete = m === 'register' ? 'new-password' : 'current-password';
  $('#authErr').textContent = '';
  renderQuickNames();
}
function renderQuickNames() {
  let box = $('#quickNames');
  if (!box) { box = document.createElement('div'); box.id = 'quickNames'; box.className = 'mini-badges quick-names'; $('#fName').closest('.field').after(box); }
  const users = mode === 'login' ? state.users.slice().sort((a, b) => b.entries.length - a.entries.length).slice(0, 12) : [];
  box.hidden = !users.length;
  box.innerHTML = users.map((u) => `<button type="button" data-name="${esc(u.name)}"><span>${u.emoji}</span>${esc(u.name)}</button>`).join('');
}
function renderEmojiPick() {
  $('#emojiPick').innerHTML = EMOJIS.map((e) => `<button type="button" role="radio" aria-checked="${e === pickedEmoji}" aria-label="${e}">${e}</button>`).join('');
}

// ---------- UI: app ----------
function showApp() {
  $('#auth').hidden = true;
  $('#shell').hidden = false;
  if (window.__showInstall) $('#install').hidden = false;
  render();
}

function render() {
  const me = meUser();
  if (!me) return;
  $('#meBtn').textContent = me.emoji;

  // Hero
  const tonight = tally(me.entries, tonightStart());
  const total = tally(me.entries);
  const week = tally(me.entries, weekStart());
  const tp = $('#tonightPts');
  if (tp.textContent !== fmt(tonight.pts)) { tp.textContent = fmt(tonight.pts); tp.classList.remove('bump'); void tp.offsetWidth; tp.classList.add('bump'); }
  $('#tonightBreak').innerHTML = tonight.pts ? `<b>${breakdown(tonight)}</b> i kveld` : 'Ingenting ennå – tid for en kald en?';
  setGlass(Math.min(1, tonight.pts / GLASS_FULL));

  const next = MILESTONES.find((m) => m > total.pts);
  const prev = [...MILESTONES].reverse().find((m) => m <= total.pts) || 0;
  const nb = next && BADGES.find((b) => b.id === `p${next}`);
  $('#msBar').style.width = next ? `${((total.pts - prev) / (next - prev)) * 100}%` : '100%';
  $('#msText').innerHTML = next
    ? `<b>${fmt(next - total.pts)}</b> poeng til ${nb ? `${nb.e} ${nb.n}` : `${next} poeng`}`
    : 'Du har nådd alle milepæler. Respekt. 🫡';

  $('#sTotal').textContent = fmt(total.pts);
  $('#sWeek').textContent = fmt(week.pts);
  const mine = earned(me.entries);
  $('#sBadges').textContent = mine.length;

  renderRankChip();
  renderMyList(me);
  renderBoard();
  renderFeed();
  renderBadges(mine);
  checkNewBadges(mine);
}

function setGlass(f) {
  const top = 8, h = 126;
  const y = top + (1 - Math.max(f, f > 0 ? 0.06 : 0)) * h;
  $('#beerFill').style.transform = `translateY(${f > 0 ? y : 150}px)`;
  const bubbles = $('#bubbles');
  const fillH = 134 - y;
  if (f <= 0) { bubbles.innerHTML = ''; return; }
  if (bubbles.dataset.h === String(Math.round(fillH))) return;
  bubbles.dataset.h = Math.round(fillH);
  let html = '';
  const count = Math.round(4 + f * 10);
  for (let i = 0; i < count; i++) {
    const x = 28 + Math.random() * 46, r = 1 + Math.random() * 2.2, dur = 1.8 + Math.random() * 2.5, del = -Math.random() * dur;
    html += `<circle class="bubble" cx="${x.toFixed(1)}" cy="132" r="${r.toFixed(1)}" style="animation-duration:${dur.toFixed(2)}s;animation-delay:${del.toFixed(2)}s;--h:${fillH.toFixed(0)}px"/>`;
  }
  bubbles.innerHTML = html;
}

function renderRankChip() {
  const rows = standings('tonight').filter((r) => r.pts > 0);
  const chip = $('#rankChip');
  if (!rows.length) { chip.hidden = true; return; }
  const mine = rows.find((r) => r.u.id === state.me);
  chip.hidden = false;
  if (!mine) {
    chip.innerHTML = `${rows[0].u.emoji} <b>${esc(rows[0].u.name)}</b> leder i kveld med <b>${fmt(rows[0].pts)}</b> poeng. Henger du med?`;
  } else if (mine.rank === 1) {
    const second = rows.find((r) => r.u.id !== state.me);
    chip.innerHTML = second
      ? (second.pts === mine.pts ? `Delt ledelse i kveld med <b>${esc(second.u.name)}</b> 🤝` : `👑 Du leder i kveld – <b>${fmt(mine.pts - second.pts)}</b> foran ${esc(second.u.name)}`)
      : '👑 Du leder i kveld. Ingen andre har startet ennå!';
  } else {
    const ahead = rows[rows.indexOf(mine) - 1];
    chip.innerHTML = `Du er <b>#${mine.rank}</b> i kveld – <b>${fmt(ahead.pts - mine.pts)}</b> bak ${ahead.u.emoji} ${esc(ahead.u.name)}`;
  }
}

function renderMyList(me) {
  const items = me.entries.slice(-10).reverse();
  $('#myList').innerHTML = items.length
    ? items.map(([id, t, ts]) => `
      <li class="row">
        <span class="row__icon" aria-hidden="true">${t === 'b' ? '🍺' : '🍸'}</span>
        <div class="row__main"><div class="row__title">${t === 'b' ? 'Øl' : 'Drink'} <span class="row__sub">+${fmt(PTS[t])}</span></div><div class="row__sub">${ago(ts)}</div></div>
        <button class="row__del" data-del="${id}" aria-label="Slett denne">✕</button>
      </li>`).join('')
    : '<li class="empty">Ingen registreringer ennå. Trykk på en knapp over når glasset er i hånda 🍻</li>';
}

function renderBoard() {
  const rows = standings(period);
  const badgeCount = new Map(state.users.map((u) => [u.id, earned(u.entries).length]));
  $('#board').innerHTML = rows.map((r) => {
    const top = r.pts > 0 && r.rank <= 3 ? ` brow--${r.rank}` : '';
    const rankLabel = r.pts > 0 ? r.rank : '–';
    const sub = [breakdown(r) || 'Ingen enheter', `${badgeCount.get(r.u.id)} 🎖️`].join(' · ');
    return `<li><button class="brow${top}${r.u.id === state.me ? ' is-me' : ''}" data-user="${esc(r.u.id)}">
      <span class="brow__rank">${rankLabel}</span>
      <span class="brow__av${r.rank === 1 && r.pts > 0 ? ' crown' : ''}" aria-hidden="true">${r.u.emoji}</span>
      <span><span class="brow__name">${esc(r.u.name)}${r.u.id === state.me ? ' <span class="brow__sub">(deg)</span>' : ''}</span><br><span class="brow__sub">${sub}</span></span>
      <span class="brow__pts">${fmt(r.pts)}<small>poeng</small></span>
    </button></li>`;
  }).join('') || '<li class="empty">Ingen brukere ennå.</li>';
}

function renderFeed() {
  const all = state.users.flatMap((u) => u.entries.map((e) => ({ u, t: e[1], ts: e[2] })))
    .sort((a, b) => b.ts - a.ts).slice(0, 25);
  $('#feed').innerHTML = all.length
    ? all.map((x) => `<li class="row">
        <span class="row__icon" aria-hidden="true">${x.u.emoji}</span>
        <div class="row__main"><div class="row__title">${esc(x.u.name)} tok ${x.t === 'b' ? 'en øl' : 'en drink'}</div><div class="row__sub">${ago(x.ts)}</div></div>
        <span class="row__end" aria-hidden="true">${x.t === 'b' ? '🍺' : '🍸'}</span>
      </li>`).join('')
    : '<li class="empty">Stille her… Noen må ta første skål.</li>';
}

function badgeCard(b, has) {
  return `<div class="badge${has ? '' : ' is-locked'}">
    <span class="badge__e" aria-hidden="true">${has ? b.e : '🔒'}</span>
    <span class="badge__n">${b.n}</span>
    <span class="badge__d">${b.d}</span>
  </div>`;
}
function renderBadges(mine) {
  const ids = new Set(mine.map((b) => b.id));
  $('#bCount').textContent = ids.size;
  $('#bTotal').textContent = BADGES.length;
  $('#bBar').style.width = `${(ids.size / BADGES.length) * 100}%`;
  $('#badgeGrid').innerHTML = [...BADGES].sort((a, b) => ids.has(b.id) - ids.has(a.id)).map((b) => badgeCard(b, ids.has(b.id))).join('');
}

// ---------- new badge celebration ----------
let celebrateQueue = [];
function checkNewBadges(mine) {
  const key = `skal.seen.${state.me}`;
  const raw = store.get(key);
  let seen;
  try { seen = new Set(JSON.parse(raw || '[]')); } catch { seen = new Set(); }
  const fresh = mine.filter((b) => !seen.has(b.id));
  store.set(key, JSON.stringify([...seen, ...fresh.map((b) => b.id)]));
  if (raw === null || !fresh.length) return; // første gang på denne enheten: ikke spam
  celebrateQueue.push(...fresh);
  if ($('#celebrate').hidden) nextCelebration();
}
function nextCelebration() {
  const b = celebrateQueue.shift();
  if (!b) { $('#celebrate').hidden = true; return; }
  $('#celEmoji').textContent = b.e;
  $('#celTitle').textContent = b.n;
  $('#celDesc').textContent = b.d;
  const el = $('#celebrate');
  el.hidden = false;
  el.firstElementChild.style.animation = 'none'; void el.offsetWidth; el.firstElementChild.style.animation = '';
  confetti();
  $('#celOk').focus();
}

// ---------- sheets ----------
function openSheet(html) {
  $('#sheetBody').innerHTML = html;
  $('#sheet').hidden = false;
}
const closeSheet = () => { $('#sheet').hidden = true; };

function openUser(id) {
  const u = userById(id);
  if (!u) return;
  const p = profile(u.entries);
  const mine = earned(u.entries);
  const isMe = id === state.me;
  const last = u.entries.at(-1);
  openSheet(`
    <div class="profile">
      <div class="profile__av" aria-hidden="true">${u.emoji}</div>
      <h3 id="sheetTitle">${esc(u.name)}</h3>
      <p>${last ? `Sist aktiv ${ago(last[2])}` : 'Ikke startet ennå'}</p>
      <div class="stat-row">
        <div class="stat"><span class="stat__n">${fmt(p.pts)}</span><span class="stat__l">poeng</span></div>
        <div class="stat"><span class="stat__n">${p.b}</span><span class="stat__l">øl</span></div>
        <div class="stat"><span class="stat__n">${p.d}</span><span class="stat__l">drinker</span></div>
        <div class="stat"><span class="stat__n">${fmt(p.bestNight)}</span><span class="stat__l">beste kveld</span></div>
        <div class="stat"><span class="stat__n">${p.days.size}</span><span class="stat__l">kvelder</span></div>
        <div class="stat"><span class="stat__n">${mine.length}</span><span class="stat__l">merker</span></div>
      </div>
    </div>
    <h2 class="h2">Merker</h2>
    <div class="mini-badges">${mine.length ? mine.map((b) => `<span>${b.e} ${b.n}</span>`).join('') : '<p class="row__sub">Ingen merker ennå.</p>'}</div>
    ${isMe ? '<div class="sheet__actions"><button class="btn btn--ghost btn--block" data-close>Lukk</button><button class="btn btn--danger btn--block" id="logoutBtn">Logg ut</button></div>' : '<div class="sheet__actions"><button class="btn btn--ghost btn--block" data-close>Lukk</button></div>'}
  `);
}

// ---------- effects ----------
let toastTimer;
function toast(msg, err = false) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.toggle('is-err', err);
  t.classList.add('is-on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('is-on'), 2600);
}

function tapFx(btn, ev, label) {
  const r = btn.getBoundingClientRect();
  const x = (ev.clientX || r.left + r.width / 2), y = (ev.clientY || r.top + r.height / 2);
  const rip = document.createElement('span');
  const size = Math.max(r.width, r.height) * 2.2;
  rip.className = 'ripple';
  Object.assign(rip.style, { width: `${size}px`, height: `${size}px`, left: `${x - r.left}px`, top: `${y - r.top}px` });
  btn.append(rip);
  setTimeout(() => rip.remove(), 650);
  const f = document.createElement('span');
  f.className = 'float-pts';
  f.textContent = label;
  Object.assign(f.style, { left: `${x}px`, top: `${y - 20}px` });
  document.body.append(f);
  setTimeout(() => f.remove(), 950);
  navigator.vibrate?.(18);
}

function confetti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = $('#fx'), ctx = c.getContext('2d');
  const dpr = Math.min(2, devicePixelRatio || 1);
  c.width = innerWidth * dpr; c.height = innerHeight * dpr;
  ctx.scale(dpr, dpr);
  const colors = ['#ffb22e', '#fff3dc', '#ff5d8f', '#ffd25e', '#9be36a'];
  const parts = Array.from({ length: 140 }, () => ({
    x: innerWidth / 2, y: innerHeight * 0.42,
    vx: (Math.random() - 0.5) * 14, vy: -Math.random() * 14 - 4,
    w: 5 + Math.random() * 6, h: 8 + Math.random() * 8,
    r: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.4,
    c: colors[(Math.random() * colors.length) | 0],
  }));
  const t0 = performance.now();
  (function frame(t) {
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    for (const p of parts) {
      p.vy += 0.38; p.vx *= 0.985; p.x += p.vx; p.y += p.vy; p.r += p.vr;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); ctx.restore();
    }
    if (t - t0 < 2600) requestAnimationFrame(frame); else ctx.clearRect(0, 0, innerWidth, innerHeight);
  })(t0);
}

// ---------- actions ----------
async function logDrink(type, btn, ev) {
  const me = meUser();
  if (!me) return;
  const t = type === 'beer' ? 'b' : 'd';
  tapFx(btn, ev, `+${fmt(PTS[t])}`);
  const temp = [`tmp${Date.now()}`, t, Date.now()];
  me.entries.push(temp);
  render();
  try {
    const { entry } = await api('/api/entries', { method: 'POST', body: { type } });
    temp[0] = entry[0]; temp[2] = entry[2];
    render();
  } catch (e) {
    me.entries.splice(me.entries.indexOf(temp), 1);
    render();
    if (e.status === 401) return logout();
    toast(e.message, true);
  }
}

async function deleteEntry(id) {
  const me = meUser();
  const i = me.entries.findIndex((e) => e[0] === id);
  if (i < 0) return;
  const [removed] = me.entries.splice(i, 1);
  render();
  try {
    await api('/api/entries', { method: 'DELETE', body: { id } });
    toast('Slettet 🗑️');
  } catch (e) {
    me.entries.splice(i, 0, removed);
    render();
    toast(e.message, true);
  }
}

async function logout() {
  try { await api('/api/auth', { method: 'POST', body: { action: 'logout' } }); } catch {}
  token = null; store.del('skal.token');
  closeSheet();
  await load().catch(() => {});
  setMode('login');
  showAuth();
}

function switchView(v) {
  $$('.view').forEach((el) => el.classList.toggle('is-active', el.id === `view-${v}`));
  $$('.tabs__btn').forEach((b) => b.classList.toggle('is-active', b.dataset.view === v));
  scrollTo({ top: 0, behavior: 'instant' });
}

// ---------- events ----------
function bind() {
  $$('#authForm .seg__btn').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
  $('#emojiPick').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    pickedEmoji = b.textContent; renderEmojiPick();
  });
  $('#auth').addEventListener('click', (e) => {
    const b = e.target.closest('[data-name]'); if (!b) return;
    $('#fName').value = b.dataset.name; $('#fPin').focus();
  });
  $('#fPin').addEventListener('input', (e) => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 4); });
  $('#authForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('#authSubmit');
    $('#authErr').textContent = '';
    btn.disabled = true;
    try {
      const data = await api('/api/auth', { method: 'POST', body: { action: mode, name: $('#fName').value, pin: $('#fPin').value, emoji: pickedEmoji, code: $('#fCode').value } });
      token = data.token; store.set('skal.token', token);
      await load();
      $('#fPin').value = '';
      showApp();
      toast(mode === 'register' ? 'Velkommen! Skål 🍻' : `Velkommen tilbake, ${meUser()?.name}!`);
    } catch (err) {
      $('#authErr').textContent = err.message;
    } finally { btn.disabled = false; }
  });

  $$('.drink-btn').forEach((b) => b.addEventListener('click', (e) => logDrink(b.dataset.type, b, e)));

  $('#myList').addEventListener('click', (e) => {
    const b = e.target.closest('[data-del]'); if (!b) return;
    if (b.classList.contains('is-armed')) return deleteEntry(b.dataset.del);
    b.classList.add('is-armed'); b.textContent = 'Slett?'; b.style.width = 'auto'; b.style.padding = '0 12px'; b.style.color = '#ff9b9b';
    setTimeout(() => { if (b.isConnected) { b.classList.remove('is-armed'); b.textContent = '✕'; b.removeAttribute('style'); } }, 3000);
  });

  $$('.tabs__btn').forEach((b) => b.addEventListener('click', () => switchView(b.dataset.view)));
  $('#periodSeg').addEventListener('click', (e) => {
    const b = e.target.closest('[data-period]'); if (!b) return;
    period = b.dataset.period;
    $$('#periodSeg .seg__btn').forEach((x) => { const on = x === b; x.classList.toggle('is-active', on); x.setAttribute('aria-selected', on); });
    renderBoard();
  });
  $('#board').addEventListener('click', (e) => { const b = e.target.closest('[data-user]'); if (b) openUser(b.dataset.user); });
  $('#meBtn').addEventListener('click', () => openUser(state.me));
  $('#sheet').addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) closeSheet();
    if (e.target.closest('#logoutBtn')) logout();
  });
  $('#celOk').addEventListener('click', nextCelebration);
  addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeSheet(); if (!$('#celebrate').hidden) nextCelebration(); } });

  // Install hint for iPhone Safari
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  window.__showInstall = ios && !standalone && !store.get('skal.installDismissed');
  $('#installX').addEventListener('click', () => { $('#install').hidden = true; window.__showInstall = false; store.set('skal.installDismissed', '1'); });

  // Keep things fresh
  const refresh = async () => {
    if (document.hidden || $('#shell').hidden) return;
    try { await load(); if (state.me) render(); else showAuth(); } catch {}
  };
  setInterval(refresh, 20000);
  document.addEventListener('visibilitychange', refresh);
}

// ---------- boot ----------
(async function boot() {
  renderEmojiPick();
  bind();
  try {
    await load();
  } catch (e) {
    showAuth();
    $('#authErr').textContent = e.message;
    return;
  }
  if (state.me) showApp(); else showAuth();
})();
