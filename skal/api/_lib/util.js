import { cmd } from './db.js';

export const EMOJIS = ['🍺', '🍻', '🍸', '🍹', '🥂', '🦊', '🐻', '🦄', '🐸', '🐙', '🔥', '⚡', '🎸', '🏴‍☠️', '👑', '🤠'];

export function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

export const fail = (msg, status = 400) => json({ error: msg }, status);

export async function readBody(req) {
  try { return await req.json(); } catch { return {}; }
}

export function cleanName(name) {
  return String(name || '').normalize('NFC').trim().replace(/\s+/g, ' ');
}

export const uidOf = (name) => cleanName(name).toLowerCase();

export async function currentUser(req) {
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!/^[a-f0-9]{64}$/.test(token)) return null;
  return cmd('GET', `session:${token}`);
}

export function wrap(fn) {
  return async (req) => {
    try { return await fn(req); } catch (e) {
      console.error(e);
      return fail(e.message || 'Noe gikk galt', 500);
    }
  };
}
