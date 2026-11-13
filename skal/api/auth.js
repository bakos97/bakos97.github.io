import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { pipeline, cmd, toObj } from './_lib/db.js';
import { json, fail, readBody, cleanName, uidOf, wrap, EMOJIS } from './_lib/util.js';

const hash = (pin, salt) => scryptSync(pin, salt, 32).toString('hex');
const YEAR = 60 * 60 * 24 * 365;

async function newSession(uid) {
  const token = randomBytes(32).toString('hex');
  await cmd('SET', `session:${token}`, uid, 'EX', YEAR);
  return token;
}

// POST { action: 'register' | 'login' | 'logout', name, pin, emoji, code }
export const POST = wrap(async (req) => {
  const b = await readBody(req);
  const name = cleanName(b.name);
  const uid = uidOf(name);
  const pin = String(b.pin || '');

  if (b.action === 'logout') {
    const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
    if (/^[a-f0-9]{64}$/.test(token)) await cmd('DEL', `session:${token}`);
    return json({ ok: true });
  }

  if (!/^[\p{L}\p{N} ._-]{2,20}$/u.test(name)) return fail('Navnet må være 2–20 tegn (bokstaver, tall, mellomrom).');
  if (!/^\d{4}$/.test(pin)) return fail('PIN-koden må være 4 sifre.');

  if (b.action === 'register') {
    const group = process.env.GROUP_CODE;
    if (group && String(b.code || '').trim().toLowerCase() !== group.trim().toLowerCase()) {
      return fail('Feil gruppekode. Spør den som delte appen.', 403);
    }
    const emoji = EMOJIS.includes(b.emoji) ? b.emoji : EMOJIS[0];
    const added = await cmd('SADD', 'users', uid);
    if (!added) return fail('Det navnet er tatt. Logg inn i stedet, eller velg et annet.', 409);
    const salt = randomBytes(16).toString('hex');
    await cmd('HSET', `user:${uid}`, 'name', name, 'emoji', emoji, 'salt', salt, 'pin', hash(pin, salt), 'created', Date.now());
    return json({ token: await newSession(uid), me: uid });
  }

  if (b.action === 'login') {
    const [user, fails] = await pipeline([['HGETALL', `user:${uid}`], ['GET', `fail:${uid}`]]);
    const u = toObj(user);
    if (!u.pin) return fail('Fant ingen bruker med det navnet.', 404);
    if (Number(fails) >= 10) return fail('For mange feil forsøk. Prøv igjen om 15 min.', 429);
    const ok = timingSafeEqual(Buffer.from(hash(pin, u.salt), 'hex'), Buffer.from(u.pin, 'hex'));
    if (!ok) {
      await pipeline([['INCR', `fail:${uid}`], ['EXPIRE', `fail:${uid}`, 900]]);
      return fail('Feil PIN-kode.', 401);
    }
    await cmd('DEL', `fail:${uid}`);
    return json({ token: await newSession(uid), me: uid });
  }

  return fail('Ukjent handling.');
});
