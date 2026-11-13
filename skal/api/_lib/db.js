// Tiny Upstash Redis REST client (no dependencies).
// Vercel's Upstash/KV integration sets KV_REST_API_* or UPSTASH_REDIS_REST_*.
const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

export async function pipeline(cmds) {
  if (!URL_ || !TOKEN) {
    if (process.env.VERCEL) throw new Error('Database er ikke koblet til (mangler KV_REST_API_URL / KV_REST_API_TOKEN).');
    return memory(cmds);
  }
  const res = await fetch(`${URL_}/pipeline`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmds),
  });
  if (!res.ok) throw new Error(`Redis svarte ${res.status}`);
  const out = await res.json();
  return out.map((r) => {
    if (r.error) throw new Error(r.error);
    return r.result;
  });
}

export const cmd = async (...c) => (await pipeline([c]))[0];

export function toObj(flat) {
  const o = {};
  if (!flat) return o;
  if (!Array.isArray(flat)) return flat;
  for (let i = 0; i < flat.length; i += 2) o[flat[i]] = flat[i + 1];
  return o;
}

// ---- In-memory fallback for local development only ----
const mem = globalThis.__skalMem || (globalThis.__skalMem = { kv: new Map(), exp: new Map() });
function alive(k) {
  const e = mem.exp.get(k);
  if (e && e < Date.now()) { mem.kv.delete(k); mem.exp.delete(k); }
  return mem.kv.has(k);
}
function memory(cmds) {
  return cmds.map(([op, k, ...a]) => {
    op = op.toUpperCase();
    alive(k);
    const kv = mem.kv;
    switch (op) {
      case 'GET': return kv.get(k) ?? null;
      case 'SET': {
        const nx = a.includes('NX');
        if (nx && kv.has(k)) return null;
        kv.set(k, String(a[0]));
        const ex = a.indexOf('EX'), px = a.indexOf('PX');
        if (ex > -1) mem.exp.set(k, Date.now() + Number(a[ex + 1]) * 1000);
        else if (px > -1) mem.exp.set(k, Date.now() + Number(a[px + 1]));
        else mem.exp.delete(k);
        return 'OK';
      }
      case 'DEL': return kv.delete(k) ? 1 : 0;
      case 'INCR': { const v = Number(kv.get(k) || 0) + 1; kv.set(k, String(v)); return v; }
      case 'EXPIRE': mem.exp.set(k, Date.now() + Number(a[0]) * 1000); return 1;
      case 'SADD': { const s = kv.get(k) || new Set(); kv.set(k, s); let n = 0; for (const m of a) if (!s.has(m)) { s.add(m); n++; } return n; }
      case 'SMEMBERS': return [...(kv.get(k) || [])];
      case 'HSET': { const h = kv.get(k) || new Map(); kv.set(k, h); let n = 0; for (let i = 0; i < a.length; i += 2) { if (!h.has(a[i])) n++; h.set(a[i], String(a[i + 1])); } return n; }
      case 'HGET': return kv.get(k)?.get(a[0]) ?? null;
      case 'HDEL': { const h = kv.get(k); return h && h.delete(a[0]) ? 1 : 0; }
      case 'HGETALL': return [...(kv.get(k) || new Map())].flat();
      default: throw new Error(`memory: ${op} not supported`);
    }
  });
}
