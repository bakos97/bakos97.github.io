import { randomBytes } from 'node:crypto';
import { cmd } from './_lib/db.js';
import { json, fail, readBody, currentUser, wrap } from './_lib/util.js';

const TYPES = { beer: 'b', drink: 'd' };

// POST { type: 'beer' | 'drink' } -> { entry: [id, t, ts] }
export const POST = wrap(async (req) => {
  const uid = await currentUser(req);
  if (!uid) return fail('Du er ikke logget inn.', 401);
  const b = await readBody(req);
  const t = TYPES[b.type];
  if (!t) return fail('Ukjent type.');
  // Guard against accidental double taps
  const free = await cmd('SET', `cool:${uid}`, '1', 'PX', 1200, 'NX');
  if (!free) return fail('Rolig nå – vent et sekund 🙂', 429);
  const ts = Date.now();
  const id = ts.toString(36) + randomBytes(3).toString('hex');
  await cmd('HSET', `entries:${uid}`, id, `${t}:${ts}`);
  return json({ entry: [id, t, ts] });
});

// DELETE { id }
export const DELETE = wrap(async (req) => {
  const uid = await currentUser(req);
  if (!uid) return fail('Du er ikke logget inn.', 401);
  const { id } = await readBody(req);
  if (!/^[a-z0-9]{6,24}$/.test(String(id || ''))) return fail('Ugyldig id.');
  const n = await cmd('HDEL', `entries:${uid}`, id);
  return n ? json({ ok: true }) : fail('Fant ikke registreringen.', 404);
});
