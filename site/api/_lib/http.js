// Small HTTP helpers that work on Vercel's Node runtime and on dev/server.mjs.

export function send(res, status, data, headers = {}) {
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  if (!res.getHeader('Cache-Control')) res.setHeader('Cache-Control', 'no-store');
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(data));
}

export function methodNotAllowed(res, allowed) {
  res.setHeader('Allow', allowed.join(', '));
  send(res, 405, { error: 'method_not_allowed' });
}

/** Parsed JSON body (Vercel pre-parses into req.body; dev server does the same). */
export function jsonBody(req) {
  let b;
  try { b = req.body; } catch { return null; } // Vercel's lazy parser throws on malformed JSON
  if (b && typeof b === 'object' && !Buffer.isBuffer(b)) return b;
  if (typeof b === 'string' && b) { try { return JSON.parse(b); } catch { return null; } }
  if (Buffer.isBuffer(b) && b.length) { try { return JSON.parse(b.toString('utf8')); } catch { return null; } }
  return null;
}

export function isJson(req) {
  return /^application\/json\b/i.test(req.headers['content-type'] || '');
}

export function query(req) {
  if (req.query && typeof req.query === 'object') return req.query;
  const u = new URL(req.url, 'http://x');
  return Object.fromEntries(u.searchParams);
}

export function cookies(req) {
  const out = {};
  const h = req.headers.cookie || '';
  for (const part of h.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    if (!k) continue;
    try { out[k] = decodeURIComponent(part.slice(i + 1).trim()); } catch { /* skip bad cookie */ }
  }
  return out;
}

export function clientIp(req) {
  // Prefer platform-verified IP header on Vercel; sanitize length/chars (SEC-H4).
  const vff = req.headers['x-vercel-forwarded-for'];
  if (vff) return String(vff).split(',')[0].trim().slice(0, 64);
  const xff = req.headers['x-forwarded-for'];
  if (xff) return String(xff).split(',')[0].trim().slice(0, 64);
  return String(req.headers['x-real-ip'] || req.socket?.remoteAddress || 'unknown').slice(0, 64);
}

export const isProd = () => process.env.VERCEL_ENV === 'production' || process.env.VERCEL === '1' || process.env.NODE_ENV === 'production';

/**
 * Reject cross-site mutating requests. SameSite=Strict already blocks the cookie;
 * checks Sec-Fetch-Site, Origin, and Referer host (+ scheme in prod) (SEC-M6).
 */
export function sameOrigin(req) {
  const sfs = req.headers['sec-fetch-site'];
  if (sfs && sfs !== 'same-origin' && sfs !== 'none') return false;
  const host = String(req.headers.host || '').trim();
  const origin = req.headers.origin;
  const checkUrl = (val) => {
    try {
      const u = new URL(val);
      if (isProd() && u.protocol !== 'https:') return false;
      return Boolean(host) && u.host === host;
    } catch { return false; }
  };
  if (origin) return checkUrl(origin);
  if (req.headers.referer) return checkUrl(req.headers.referer);
  return true; // non-browser client without Origin/Referer/cross-site Sec-Fetch-Site
}

/** In-memory fixed-window rate limiter with bounded map eviction (SEC-H4). */
export function rateLimiter({ limit, windowMs, maxKeys = 5000 }) {
  const hits = new Map();
  function prune(now) {
    for (const [k, v] of hits) if (v.reset <= now) hits.delete(k);
    while (hits.size > maxKeys) {
      const first = hits.keys().next().value;
      if (first === undefined) break;
      hits.delete(first);
    }
  }
  return {
    check(key) {
      const now = Date.now();
      if (hits.size > maxKeys) prune(now);
      const e = hits.get(key);
      if (!e || e.reset <= now) return { ok: true, remaining: limit };
      return e.count >= limit ? { ok: false, retryAfter: Math.ceil((e.reset - now) / 1000) } : { ok: true, remaining: limit - e.count };
    },
    hit(key) {
      const now = Date.now();
      if (hits.size >= maxKeys) prune(now);
      const e = hits.get(key);
      if (!e || e.reset <= now) hits.set(key, { count: 1, reset: now + windowMs });
      else e.count++;
    },
    clear(key) { hits.delete(key); },
  };
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** fetch with timeout. */
export async function fetchT(url, opts = {}, ms = 5000) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), ms);
  try { return await fetch(url, { ...opts, signal: ac.signal }); }
  finally { clearTimeout(t); }
}

/** Read at most `max` bytes of a fetch Response body as text. */
export async function readCapped(resp, max = 512 * 1024) {
  if (!resp.body) return '';
  const reader = resp.body.getReader();
  const chunks = [];
  let n = 0;
  try {
    while (n < max) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      n += value.length;
    }
  } finally { reader.cancel().catch(() => {}); }
  return Buffer.concat(chunks.map((c) => Buffer.from(c))).subarray(0, max).toString('utf8');
}
