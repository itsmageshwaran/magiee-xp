// Document storage: the site document plus a few small JSON documents (links, guestbook, visits).
// Production: one JSON blob per document in Vercel Blob (private access; falls back to a public blob
// with an unguessable pathname if the store is a public-only store).
// Local dev (no BLOB_READ_WRITE_TOKEN): data/site.json on disk for the site, dev/.data/<name>.json for
// the other documents (dev/ is never deployed and dot folders are never served).
import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import { createHmac, randomBytes } from 'node:crypto';
import { isProd } from './http.js';
import { validateSite } from './validate.js';

const SEED_URL = new URL('../../data/site.json', import.meta.url);
const DATA_DIR = new URL('../../dev/.data/', import.meta.url);
const CACHE_MS = 15_000;
const DOC_CACHE_MS = 5_000;
const DOCS = ['links', 'guestbook', 'visits'];
const BLOB_PREFIX = (process.env.BLOB_PREFIX || 'magesh-xp').replace(/[^a-z0-9_-]/gi, '') || 'magesh-xp';
let cache = null; // { at, site }
const docCache = new Map(); // name -> { at, data }
const queues = new Map(); // name -> tail of the in-process write queue

const hasBlob = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN);
// Explicit access mode only — never auto-downgrade private blobs to public on error (SEC-H1).
const access = process.env.BLOB_ACCESS === 'public' ? 'public' : 'private';
const notConfigured = () => Object.assign(new Error('storage_not_configured: set BLOB_READ_WRITE_TOKEN'), { code: 'storage_not_configured' });

function enqueue(name, fn) {
  const p = (queues.get(name) || Promise.resolve()).then(fn, fn);
  queues.set(name, p.catch(() => {}));
  return p;
}

function pathname(name = 'site') {
  if (access === 'private') return `${BLOB_PREFIX}/${name}.json`;
  const key = process.env.BLOB_PATH_SECRET || process.env.SESSION_SECRET;
  if (!key) throw new Error('missing_blob_path_secret');
  return `${BLOB_PREFIX}/${name}-${createHmac('sha256', key).update(`${name}.json`).digest('hex').slice(0, 32)}.json`;
}

async function readSeed() {
  return JSON.parse(await readFile(SEED_URL, 'utf8'));
}

async function atomicWrite(targetUrl, data) {
  const tmp = new URL(targetUrl.href + '.' + randomBytes(6).toString('hex') + '.tmp');
  await writeFile(tmp, JSON.stringify(data, null, 1) + '\n', 'utf8');
  await rename(tmp, targetUrl);
}

async function blobRead(name = 'site') {
  const { get } = await import('@vercel/blob');
  const r = await get(pathname(name), { access, useCache: false });
  if (!r || r.statusCode !== 200 || !r.stream) return null;
  const text = await new Response(r.stream).text();
  return { data: JSON.parse(text), etag: r.blob?.etag || r.headers?.get?.('etag') || null };
}

async function blobPut(name, data) {
  const { put } = await import('@vercel/blob');
  await put(pathname(name), JSON.stringify(data), {
    contentType: 'application/json; charset=utf-8',
    addRandomSuffix: false, allowOverwrite: true, cacheControlMaxAge: 60,
    access,
  });
}

/** Full site document (including hidden projects). */
export async function getSite({ fresh = false } = {}) {
  if (!hasBlob()) return readSeed(); // dev: always read disk so edits show immediately
  if (!fresh && cache && Date.now() - cache.at < CACHE_MS) return cache.site;
  let site = null;
  try {
    const r = await blobRead('site');
    site = r ? r.data : null;
  } catch (e) {
    console.error('[store] blob read failed:', e?.message);
    if (cache) return cache.site; // serve last good copy
    if (fresh) throw e; // admin must never edit the seed by mistake and overwrite real data
  }
  if (!site) site = await readSeed(); // first run: nothing saved yet
  cache = { at: Date.now(), site };
  return site;
}

/** Validate + store. Returns { ok, site } or { ok:false, errors }. */
export async function putSite(input) {
  const v = validateSite(input);
  if (!v.ok) return v;
  return enqueue('site', async () => {
    if (hasBlob()) {
      await blobPut('site', v.site);
    } else {
      if (isProd()) throw notConfigured();
      await atomicWrite(SEED_URL, v.site);
    }
    cache = { at: Date.now(), site: v.site };
    return v;
  });
}

// ------------------------------------------------------------------ extra documents
const clone = (v) => JSON.parse(JSON.stringify(v ?? {}));
const isDoc = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
function docName(name) {
  if (!DOCS.includes(name)) throw new Error(`unknown document: ${name}`);
  return name;
}
const docFile = (name) => new URL(`${name}.json`, DATA_DIR);

export async function getDoc(name, fallback = {}, { fresh = false } = {}) {
  docName(name);
  if (!hasBlob()) {
    if (isProd()) return clone(fallback); // not configured: nothing to read
    try {
      const data = JSON.parse(await readFile(docFile(name), 'utf8'));
      return isDoc(data) ? data : clone(fallback);
    } catch (e) {
      if (e?.code === 'ENOENT') return clone(fallback);
      throw e;
    }
  }
  const hit = docCache.get(name);
  if (!fresh && hit && Date.now() - hit.at < DOC_CACHE_MS) return hit.data;
  let data = null;
  try {
    const r = await blobRead(name);
    data = r ? r.data : null;
  } catch (e) {
    console.error(`[store] ${name} read failed:`, e?.message);
    if (fresh) throw e; // never build a change on top of a failed read
    return hit ? hit.data : clone(fallback);
  }
  if (!isDoc(data)) data = clone(fallback);
  docCache.set(name, { at: Date.now(), data });
  return data;
}

async function writeDocRaw(name, data) {
  if (hasBlob()) {
    await blobPut(name, data);
    docCache.set(name, { at: Date.now(), data });
    return data;
  }
  if (isProd()) throw notConfigured();
  await mkdir(DATA_DIR, { recursive: true });
  await atomicWrite(docFile(name), data);
  return data;
}

/** Replace one of the extra documents (serialized with updateDoc in-process). */
export function putDoc(name, data) {
  docName(name);
  return enqueue(name, () => writeDocRaw(name, data));
}

/**
 * Read, change, write: serialized per document inside this process.
 * Note: Vercel Blob lacks multi-instance transactions; for high-concurrency prod writes,
 * swap this module for Upstash Redis / Turso / Postgres.
 */
export function updateDoc(name, fallback, mutate) {
  docName(name);
  return enqueue(name, async () => {
    if (!hasBlob() && isProd()) throw notConfigured();
    const next = await mutate(await getDoc(name, fallback, { fresh: true }));
    if (!next) return null;
    return writeDocRaw(name, next);
  });
}
