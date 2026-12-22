// GET /api/admin/oembed?url=<link or iframe code>
// -> { url, embedUrl, type, provider, title, thumbnail, description }
// Best effort: YouTube/Vimeo oEmbed, otherwise read og:/twitter:/<title> from the page HTML.
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { requireAdmin } from '../_lib/auth.js';
import { send, methodNotAllowed, query, fetchT, readCapped } from '../_lib/http.js';
import { normalizeUrl, toEmbedUrl, detectType, providerName, youtubeId, vimeoId } from '../../admin/embed.js';

const UA = 'Mozilla/5.0 (compatible; MagieeXP-preview/1.0)';

function ipv4Private(ip) {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b, c] = parts;
  return a === 0 || a === 10 || a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0 && (c === 0 || c === 2)) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113) ||
    a >= 224;
}

function expandIpv6(raw) {
  let s = raw.toLowerCase().split('%')[0];
  if (s.includes('.')) {
    const last = s.lastIndexOf(':');
    const tail = s.slice(last + 1).split('.').map(Number);
    if (tail.length !== 4 || tail.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
    const h1 = ((tail[0] << 8) | tail[1]).toString(16);
    const h2 = ((tail[2] << 8) | tail[3]).toString(16);
    s = `${s.slice(0, last)}:${h1}:${h2}`;
  }
  const halves = s.split('::');
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves[1] ? halves[1].split(':') : [];
  const missing = 8 - left.length - right.length;
  if ((halves.length === 1 && missing !== 0) || missing < 0) return null;
  const groups = [...left, ...Array(missing).fill('0'), ...right];
  if (groups.length !== 8) return null;
  const nums = groups.map((g) => parseInt(g || '0', 16));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 0xffff)) return null;
  return nums;
}

function privateIp(ip) {
  const kind = isIP(ip);
  if (kind === 4) return ipv4Private(ip);
  if (kind !== 6) return true;
  const g = expandIpv6(ip);
  if (!g) return true;
  const allZero = g.slice(0, 7).every((x) => x === 0);
  if (allZero && (g[7] === 0 || g[7] === 1)) return true; // :: and ::1
  if (g[0] === 0x0100 && g[1] === 0 && g[2] === 0 && g[3] === 0) return true; // 100::/64 discard
  if (g[0] === 0x0064 && g[1] === 0xff9b) return true; // NAT64 64:ff9b::/96 and local 64:ff9b:1::/48
  if (g[0] === 0x2001 && (g[1] === 0x0000 || g[1] === 0x0db8)) return true; // Teredo & docs
  if (g[0] === 0x2002) return true; // 6to4
  if ((g[0] & 0xfe00) === 0xfc00) return true; // fc00::/7 ULA
  if ((g[0] & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
  if ((g[0] & 0xffc0) === 0xfec0) return true; // fec0::/10 deprecated site-local
  if ((g[0] & 0xff00) === 0xff00) return true; // ff00::/8 multicast
  // IPv4-mapped (::ffff:0:0/96) and deprecated IPv4-compatible (::/96)
  if (g[0] === 0 && g[1] === 0 && g[2] === 0 && g[3] === 0 && g[4] === 0 && (g[5] === 0xffff || g[5] === 0)) {
    const v4 = `${g[6] >> 8}.${g[6] & 0xff}.${g[7] >> 8}.${g[7] & 0xff}`;
    return ipv4Private(v4);
  }
  return false;
}

async function assertPublicHost(u) {
  if (u.port && u.port !== '80' && u.port !== '443') throw new Error('blocked_host');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (/^localhost$|\.localhost$|\.local$|\.internal$/i.test(host)) throw new Error('blocked_host');
  const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  if (!addrs.length || addrs.some((a) => privateIp(a.address))) throw new Error('blocked_host');
}

/** GET with manual redirects (each hop checked against private networks + total deadline). */
async function safeGet(url, accept, maxHops = 4, deadline = Date.now() + 12_000) {
  let u = new URL(url);
  for (let hop = 0; hop <= maxHops; hop++) {
    const left = deadline - Date.now();
    if (left <= 0) throw new Error('timeout');
    if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('bad_protocol');
    await assertPublicHost(u);
    const r = await fetchT(u.href, { redirect: 'manual', headers: { 'User-Agent': UA, Accept: accept, 'Accept-Language': 'en' } }, Math.min(5000, left));
    if (r.status >= 300 && r.status < 400 && r.headers.get('location')) {
      r.body?.cancel().catch(() => {});
      u = new URL(r.headers.get('location'), u);
      continue;
    }
    return { r, finalUrl: u.href };
  }
  throw new Error('too_many_redirects');
}

const decode = (s) => String(s || '')
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
  .replace(/&amp;/g, '&')
  .replace(/\s+/g, ' ').trim();

function meta(html, names) {
  for (const name of names) {
    const re1 = new RegExp(`<meta[^>]+(?:property|name)\\s*=\\s*["']${name}["'][^>]*content\\s*=\\s*["']([^"']*)["']`, 'i');
    const re2 = new RegExp(`<meta[^>]+content\\s*=\\s*["']([^"']*)["'][^>]*(?:property|name)\\s*=\\s*["']${name}["']`, 'i');
    const m = html.match(re1) || html.match(re2);
    if (m && m[1].trim()) return decode(m[1]);
  }
  return '';
}

async function oembed(endpoint) {
  const { r } = await safeGet(endpoint, 'application/json');
  if (!r.ok) { r.body?.cancel().catch(() => {}); return null; }
  return JSON.parse(await readCapped(r, 64 * 1024));
}

export default async function handler(req, res) {
  if (req.method !== 'GET') return methodNotAllowed(res, ['GET']);
  if (!requireAdmin(req, res)) return;

  const raw = String(query(req).url || '').slice(0, 4096);
  const url = normalizeUrl(raw);
  if (!url) return send(res, 400, { error: 'bad_url', message: 'Paste an http(s) link or an <iframe> embed code.' });

  const out = {
    url, embedUrl: toEmbedUrl(url), type: detectType(url), provider: providerName(url),
    title: '', thumbnail: '', description: '',
  };

  try {
    const yt = youtubeId(url);
    const vm = vimeoId(url);
    if (yt) {
      const j = await oembed(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent('https://www.youtube.com/watch?v=' + yt)}`);
      if (j) { out.title = decode(j.title); out.thumbnail = j.thumbnail_url || `https://i.ytimg.com/vi/${yt}/hqdefault.jpg`; out.description = decode(j.author_name ? `by ${j.author_name}` : ''); }
      else out.thumbnail = `https://i.ytimg.com/vi/${yt}/hqdefault.jpg`;
    } else if (vm) {
      const page = `https://vimeo.com/${vm.id}${vm.hash ? '/' + encodeURIComponent(vm.hash) : ''}`;
      const j = await oembed(`https://vimeo.com/api/oembed.json?url=${encodeURIComponent(page)}`);
      if (j) { out.title = decode(j.title); out.thumbnail = j.thumbnail_url || ''; out.description = decode(j.description || '').slice(0, 300); }
    } else if (out.type === 'image') {
      out.thumbnail = url;
      out.title = decodeURIComponent(new URL(url).pathname.split('/').pop() || '').replace(/\.[a-z0-9]+$/i, '').replace(/[-_]+/g, ' ').trim();
    } else if (out.type === 'page') {
      const { r, finalUrl } = await safeGet(url, 'text/html,application/xhtml+xml');
      const ct = r.headers.get('content-type') || '';
      if (r.ok && /html/i.test(ct)) {
        const html = await readCapped(r, 512 * 1024);
        out.title = meta(html, ['og:title', 'twitter:title']) || decode((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1]);
        const img = meta(html, ['og:image:secure_url', 'og:image', 'twitter:image', 'twitter:image:src']);
        if (img) { try { out.thumbnail = normalizeUrl(new URL(img, finalUrl).href); } catch { /* ignore */ } }
        out.description = meta(html, ['og:description', 'description', 'twitter:description']).slice(0, 300);
      } else {
        r.body?.cancel().catch(() => {});
        if (/^image\//i.test(ct)) { out.type = 'image'; out.thumbnail = url; }
        else if (/^video\//i.test(ct)) out.type = 'video';
      }
    }
  } catch (e) {
    out.warning = e?.message === 'blocked_host' ? 'That address is not reachable from the server.' : 'Could not read details from that link (you can still add it).';
  }
  if (out.provider === 'Playbook') {
    // Playbook sometimes serves its generic app shell; its real titles read "<Board> by <owner>".
    if (/^Playbook\b/i.test(out.title)) { out.title = ''; out.description = ''; }
    out.title = out.title.replace(/\s+by\s+[^,|]{1,40}$/i, '');
    if (/shared on Playbook\s*$/i.test(out.description)) out.description = '';
  }
  out.title = out.title.slice(0, 140);
  send(res, 200, out);
}
