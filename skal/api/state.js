import { cmd, pipeline, toObj } from './_lib/db.js';
import { json, currentUser, wrap } from './_lib/util.js';

// GET -> { me, needsCode, users: [{ id, name, emoji, created, entries: [[id, type, ts], ...] }] }
export const GET = wrap(async (req) => {
  const [me, ids] = await Promise.all([currentUser(req), cmd('SMEMBERS', 'users')]);
  // With a group code, strangers who aren't logged in see nothing
  const list = process.env.GROUP_CODE && !me ? [] : ids || [];
  const res = list.length
    ? await pipeline(list.flatMap((id) => [['HGETALL', `user:${id}`], ['HGETALL', `entries:${id}`]]))
    : [];
  const users = list.map((id, i) => {
    const u = toObj(res[i * 2]);
    const e = toObj(res[i * 2 + 1]);
    const entries = Object.entries(e)
      .map(([eid, v]) => { const [t, ts] = String(v).split(':'); return [eid, t, Number(ts)]; })
      .sort((a, b) => a[2] - b[2]);
    return { id, name: u.name || id, emoji: u.emoji || '🍺', created: Number(u.created) || 0, entries };
  }).filter((u) => u.created);
  return json({ me: me || null, needsCode: Boolean(process.env.GROUP_CODE), users, now: Date.now() });
});
