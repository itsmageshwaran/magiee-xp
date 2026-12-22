// Validate + sanitise the site document before it is stored.
import { normalizeUrl, normalizeAssetUrl, toEmbedUrl, detectType, slugify, spotifyPlaylistId } from '../../admin/embed.js';

export const LIMITS = {
  displayName: 80, nickname: 40, role: 200, location: 120, about: 4000,
  contactEmail: 254, url: 2048,
  title: 140, category: 60, year: 12, description: 1200, id: 60,
  architecture: 2400, statusNote: 300, repoVisibility: 40,
  stackItem: 60, stackMax: 24,
  featureItem: 240, featuresMax: 12,
  metricLabel: 60, metricValue: 120, metricsMax: 8,
  screenshotsMax: 8,
  projects: 200,
};
export const TYPES = ['page', 'video', 'image'];
const SETTINGS_TEXT = ['displayName', 'nickname', 'role', 'location', 'about'];
const EMAIL_RE = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/;

// Strip control characters (keep \n and \t in long text).
const clean = (v, multiline = false) => String(v ?? '')
  .replace(multiline ? /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g : /[\u0000-\u001F\u007F]/g, '')
  .replace(/\r\n?/g, '\n')
  .trim();

/**
 * @returns {{ ok: true, site: object } | { ok: false, errors: string[] }}
 */
export function validateSite(input) {
  const errors = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { ok: false, errors: ['body must be an object {settings, projects}'] };
  const sIn = input.settings;
  const pIn = input.projects;
  if (!sIn || typeof sIn !== 'object' || Array.isArray(sIn)) errors.push('settings must be an object');
  if (!Array.isArray(pIn)) errors.push('projects must be an array');
  if (errors.length) return { ok: false, errors };

  // ---- settings
  const settings = {};
  for (const k of SETTINGS_TEXT) {
    const v = clean(sIn[k], k === 'about');
    if (v.length > LIMITS[k]) errors.push(`settings.${k} is too long (max ${LIMITS[k]} characters)`);
    settings[k] = v;
  }
  if (!settings.displayName) errors.push('settings.displayName is required');

  const email = clean(sIn.contactEmail);
  if (email && (email.length > LIMITS.contactEmail || !EMAIL_RE.test(email))) errors.push('settings.contactEmail is not a valid email address');
  settings.contactEmail = email;

  for (const k of ['linkedin', 'resumePdfUrl']) {
    const raw = clean(sIn[k]);
    if (!raw) { settings[k] = ''; continue; }
    const u = k === 'resumePdfUrl' ? normalizeAssetUrl(raw) : normalizeUrl(raw);
    if (!u) errors.push(`settings.${k} must be an http(s) URL${k === 'resumePdfUrl' ? ' or /path' : ''}`);
    else if (u.length > LIMITS.url) errors.push(`settings.${k} is too long`);
    settings[k] = u;
  }

  const sp = clean(sIn.spotifyPlaylist);
  if (!sp) settings.spotifyPlaylist = '';
  else {
    const id = spotifyPlaylistId(sp);
    if (!id) errors.push('settings.spotifyPlaylist must be a Spotify playlist link, URI or embed code');
    settings.spotifyPlaylist = id ? `https://open.spotify.com/playlist/${id}` : '';
  }

  // Guestbook: show new entries without approval (optional, off by default).
  if (sIn.guestbookAuto !== undefined && sIn.guestbookAuto !== null && typeof sIn.guestbookAuto !== 'boolean') errors.push('settings.guestbookAuto must be true or false');
  settings.guestbookAuto = sIn.guestbookAuto === true;

  // ---- projects
  if (pIn.length > LIMITS.projects) errors.push(`too many projects (max ${LIMITS.projects})`);
  const projects = [];
  const seen = new Set();
  pIn.slice(0, LIMITS.projects).forEach((p, i) => {
    const at = `projects[${i}]`;
    if (!p || typeof p !== 'object' || Array.isArray(p)) { errors.push(`${at} must be an object`); return; }
    const title = clean(p.title);
    const label = title ? `${at} ("${title.slice(0, 40)}")` : at;
    if (!title) errors.push(`${at}.title is required`);
    if (title.length > LIMITS.title) errors.push(`${label}.title is too long (max ${LIMITS.title})`);

    const category = clean(p.category);
    if (category.length > LIMITS.category) errors.push(`${label}.category is too long (max ${LIMITS.category})`);
    const year = clean(p.year);
    if (year.length > LIMITS.year) errors.push(`${label}.year is too long (max ${LIMITS.year})`);
    const description = clean(p.description, true);
    if (description.length > LIMITS.description) errors.push(`${label}.description is too long (max ${LIMITS.description})`);

    const rawUrl = clean(p.url);
    const url = rawUrl ? toEmbedUrl(rawUrl) : '';
    if (rawUrl && !url) errors.push(`${label}.url must be an http(s) link or an <iframe> embed code`);
    else if (url.length > LIMITS.url) errors.push(`${label}.url is too long`);

    let type = p.type == null || p.type === '' ? detectType(url) : String(p.type);
    if (!TYPES.includes(type)) errors.push(`${label}.type must be one of ${TYPES.join(', ')}`);

    const coverRaw = clean(p.cover);
    const cover = coverRaw ? normalizeAssetUrl(coverRaw) : '';
    if (coverRaw && !cover) errors.push(`${label}.cover must be an http(s) image URL or /path`);
    else if (cover.length > LIMITS.url) errors.push(`${label}.cover is too long`);

    // Optional rich dossier fields (architecture, stack, features, metrics, screenshots, links)
    const extra = {};
    if (p.architecture) extra.architecture = clean(p.architecture, true).slice(0, LIMITS.architecture);
    if (p.statusNote) extra.statusNote = clean(p.statusNote).slice(0, LIMITS.statusNote);
    if (p.repoVisibility) extra.repoVisibility = clean(p.repoVisibility).slice(0, LIMITS.repoVisibility);
    for (const k of ['githubUrl', 'demoUrl']) {
      const v = clean(p[k]);
      if (!v) continue;
      const nu = normalizeUrl(v);
      if (!nu) errors.push(`${label}.${k} must be an http(s) URL`);
      else if (nu.length > LIMITS.url) errors.push(`${label}.${k} is too long`);
      else extra[k] = nu;
    }
    if (Array.isArray(p.stack)) {
      extra.stack = p.stack.slice(0, LIMITS.stackMax).map((s) => clean(s).slice(0, LIMITS.stackItem)).filter(Boolean);
    }
    if (Array.isArray(p.features)) {
      extra.features = p.features.slice(0, LIMITS.featuresMax).map((s) => clean(s).slice(0, LIMITS.featureItem)).filter(Boolean);
    }
    if (Array.isArray(p.metrics)) {
      extra.metrics = p.metrics.slice(0, LIMITS.metricsMax).map((m) => {
        if (typeof m === 'string') return clean(m).slice(0, LIMITS.metricValue);
        if (m && typeof m === 'object') {
          const ml = clean(m.label).slice(0, LIMITS.metricLabel);
          const mv = clean(m.value).slice(0, LIMITS.metricValue);
          return ml || mv ? { label: ml, value: mv } : null;
        }
        return null;
      }).filter(Boolean);
    }
    if (Array.isArray(p.screenshots)) {
      extra.screenshots = p.screenshots.slice(0, LIMITS.screenshotsMax).map((sc) => {
        if (typeof sc === 'string') return normalizeAssetUrl(clean(sc));
        if (sc && typeof sc === 'object') {
          const src = normalizeAssetUrl(clean(sc.src));
          return src ? { src, caption: clean(sc.caption).slice(0, 140) } : null;
        }
        return null;
      }).filter(Boolean);
    }

    // Slug: from given id, else from title. Unique: append -2, -3 ...
    let base = slugify(p.id) || slugify(title) || 'project';
    base = base.slice(0, LIMITS.id - 4).replace(/-+$/, '') || 'project';
    let id = base;
    for (let n = 2; seen.has(id); n++) id = `${base}-${n}`;
    seen.add(id);

    projects.push({
      id, title, category, year, description, url, type,
      cover, visible: p.visible === undefined ? true : p.visible === true,
      ...extra,
    });
  });

  // The project that opens by itself when the desktop starts ('' = none: the Welcome window shows instead).
  const feat = slugify(clean(sIn.featured));
  settings.featured = feat && projects.some((p) => p.id === feat) ? feat : '';

  return errors.length ? { ok: false, errors } : { ok: true, site: { settings, projects } };
}

/** Public view: visible projects only, stored order. */
export function publicView(site) {
  return {
    settings: site.settings,
    projects: (site.projects || []).filter((p) => p && p.visible !== false),
  };
}
