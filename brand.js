// ════════════════════════════════════════════════════════════
//  MA CRM — brand.js : ONE central source for the CRM logo.
//
//  The logo the admin uploads (settings key "macrm_logo") is the single source of truth.
//  When it changes, the admin's browser renders the icon sizes from that exact image
//  (no cropping, no recolouring) and sends them here with it; they are stored in the
//  database (brand_assets table), so they survive every Render redeploy.
//
//  Public URLs served from here (no login needed — browsers, iOS and Android fetch
//  these without the CRM session):
//    /favicon.ico               32x32 (ICO, PNG inside)
//    /favicon-32.png            32x32
//    /apple-touch-icon.png      180x180  (iPhone / iPad "Add to Home Screen")
//    /icon-192.png  /icon-512.png  /icon-maskable-512.png   (PWA / Android)
//    /manifest.json (= /manifest.webmanifest)
//    /brand/logo                the original uploaded logo
//
//  Crop / position: the admin can zoom and move the logo separately for each shape
//  (dashboard rounded square, login circle, iPhone rounded-square icon). Those settings are
//  stored in settings key "macrm_logo_crop" (JSON); the original upload is never changed.
//
//  Cache busting: every logo gets a version = 12 hex chars of SHA-256(logo + ICON_STYLE + crop).
//  HTML pages are rendered with "?v=<version>" on every icon / manifest URL.
//    URL with the CURRENT version → cached for a year (immutable; a new logo = a new URL)
//    URL without / with an OLD version → always revalidated (no-cache + ETag)
// ════════════════════════════════════════════════════════════
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const LOGO_KEY = 'macrm_logo';
const CROP_KEY = 'macrm_logo_crop';
// name → pixel size. Every one is a square PNG.
const ICONS = {
  'favicon-32': 32,
  'apple-touch-icon': 180,
  'icon-192': 192,
  'icon-512': 512,
  'icon-maskable-512': 512,
};
const ICON_NAMES = Object.keys(ICONS);
const LOGO_MIMES = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' };
const MAX_LOGO_BYTES = 2 * 1024 * 1024;
const MAX_ICON_BYTES = 1.5 * 1024 * 1024;
const RELOAD_MS = 5 * 60 * 1000;   // re-read from the DB now and then (e.g. edited from the Supabase dashboard)
const YEAR = 'public, max-age=31536000, immutable';
const REVALIDATE = 'public, no-cache';

const sha = buf => crypto.createHash('sha256').update(buf).digest('hex');
// Bump when the way icons are drawn changes: every logo gets a new version, so the old
// icons stop matching, the admin's browser redraws them once, and all ?v= URLs change.
const ICON_STYLE = '4';   // 4 = whole image fitted inside the icon by default, admin's zoom / position (crop) on top
const logoVersion = (raw, cropJson) => sha(raw + '\n' + ICON_STYLE + '\n' + (cropJson || '')).slice(0, 12);

// Crop settings → clean object (or null). Each shape: z = zoom (1 = fills the shape),
// x / y = shift of the image centre, as a fraction of the shape's width.
const CROP_SHAPES = ['dash', 'login', 'ios'];
function cleanCrop(c) {
  if (!c || typeof c !== 'object') return null;
  const num = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n * 1000) / 1000)) : d; };
  const out = {};
  for (const k of CROP_SHAPES) {
    const p = c[k] || {};
    out[k] = { z: num(p.z, 0.1, 5, 1), x: num(p.x, -1.5, 1.5, 0), y: num(p.y, -1.5, 1.5, 0) };
  }
  const bg = String(c.bg || '');
  // '#rrggbb', 'transparent' or 'auto' (= the image's own edge colours)
  out.bg = /^#[0-9a-f]{6}$/i.test(bg) ? bg.toLowerCase() : (bg === 'transparent' || bg === 'auto' ? bg : 'auto');
  return out;
}
function parseCrop(json) {
  if (!json) return null;
  try { return cleanCrop(JSON.parse(json)); } catch (e) { return null; }
}
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// "data:image/png;base64,...." → { mime, buf } | null
function parseDataUrl(s) {
  const m = /^data:([a-z0-9.+/-]+);base64,([A-Za-z0-9+/=\s]+)$/i.exec(String(s || '').trim());
  if (!m) return null;
  return { mime: m[1].toLowerCase(), buf: Buffer.from(m[2].replace(/\s+/g, ''), 'base64') };
}
// Real file type from the first bytes — never trust the declared mime.
function sniff(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return null;
}
function pngSize(buf) {
  if (sniff(buf) !== 'png' || buf.length < 24 || buf.toString('ascii', 12, 16) !== 'IHDR') return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}
// Windows .ico holding PNG images (supported by every current browser).
function buildIco(pngs) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(pngs.length, 4);
  const entries = [], bodies = [];
  let offset = 6 + 16 * pngs.length;
  for (const png of pngs) {
    const { width, height } = pngSize(png);
    const e = Buffer.alloc(16);
    e.writeUInt8(width >= 256 ? 0 : width, 0); e.writeUInt8(height >= 256 ? 0 : height, 1);
    e.writeUInt8(0, 2); e.writeUInt8(0, 3);
    e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6);
    e.writeUInt32LE(png.length, 8); e.writeUInt32LE(offset, 12);
    offset += png.length;
    entries.push(e); bodies.push(png);
  }
  return Buffer.concat([header, ...entries, ...bodies]);
}

module.exports = function createBrand({
  dbRun, dbGet, dbAll,
  defaultsDir = path.join(__dirname, 'brand-default'),
  appName = 'MA CRM',
  themeColor = '#000000',
  backgroundColor = '#ffffff',
} = {}) {
  // Built-in "MA" icons, used only while no logo has been uploaded.
  const defaults = {};
  for (const name of ICON_NAMES) defaults[name] = fs.readFileSync(path.join(defaultsDir, name + '.png'));
  const defaultVersion = 'd' + sha(Buffer.concat(ICON_NAMES.map(n => defaults[n]))).slice(0, 11);

  let state = null, loadedAt = 0, loading = null;

  async function init() {
    await dbRun(`CREATE TABLE IF NOT EXISTS brand_assets (
      name TEXT PRIMARY KEY, version TEXT NOT NULL, mime TEXT NOT NULL,
      data TEXT NOT NULL, updated_at BIGINT NOT NULL)`);
    await load(true);
  }

  async function readState() {
    const row = await dbGet(`SELECT value FROM settings WHERE key = ?`, [LOGO_KEY]);
    const raw = row && row.value ? String(row.value) : '';
    const parsed = raw ? parseDataUrl(raw) : null;
    const kind = parsed && sniff(parsed.buf);
    if (!kind) {
      if (raw) console.warn('[brand] saved logo is not a PNG/JPG/WEBP data URL — using the default icons');
      return { hasLogo: false, version: defaultVersion, crop: null, logo: null, icons: { ...defaults }, iconsFresh: true };
    }
    const cropRow = await dbGet(`SELECT value FROM settings WHERE key = ?`, [CROP_KEY]);
    const crop = parseCrop(cropRow && cropRow.value);
    const cropJson = crop ? JSON.stringify(crop) : '';
    const version = logoVersion(raw, cropJson);
    const rows = await dbAll(`SELECT name, version, data FROM brand_assets`);
    const icons = {};
    for (const r of rows) if (r.version === version && ICONS[r.name]) icons[r.name] = Buffer.from(r.data, 'base64');
    const iconsFresh = ICON_NAMES.every(n => icons[n]);
    return { hasLogo: true, version, raw, crop, logo: { buf: parsed.buf, mime: LOGO_MIMES[kind] }, icons, iconsFresh };
  }

  async function load(force) {
    if (!force && state && Date.now() - loadedAt < RELOAD_MS) return state;
    if (!loading) {
      loading = readState()
        .then(s => { state = s; loadedAt = Date.now(); return s; })
        .catch(e => { console.error('[brand] load failed:', e.message); if (state) return state; throw e; })
        .finally(() => { loading = null; });
    }
    return loading;
  }
  // Call after anything else writes the "macrm_logo" setting.
  const invalidate = () => { loadedAt = 0; };
  const current = () => state;

  // The bytes to serve for one icon. If the sized icons for the current logo have not been
  // made yet (logo saved by an older CRM version), the original logo is served instead —
  // the browser scales it — until the admin's browser fills them in (see /api/brand/icons).
  function asset(s, name) {
    if (s.icons[name]) return { buf: s.icons[name], mime: 'image/png' };
    return { buf: s.logo.buf, mime: s.logo.mime };
  }

  function send(req, res, buf, mime, s) {
    const etag = '"' + sha(buf).slice(0, 20) + '"';
    let v = null;
    try { v = new URL(req.originalUrl || req.url, 'http://x').searchParams.get('v'); } catch (e) {}
    res.setHeader('Content-Type', mime);
    res.setHeader('ETag', etag);
    // Long cache ONLY when the URL names the version being served; anything else revalidates.
    res.setHeader('Cache-Control', v && v === s.version && s.iconsFresh ? YEAR : REVALIDATE);
    res.setHeader('X-Brand-Version', s.version);
    if (String(req.headers['if-none-match'] || '').split(/\s*,\s*/).includes(etag)) {
      res.statusCode = 304; return res.end();
    }
    res.statusCode = 200;
    res.setHeader('Content-Length', buf.length);
    res.end(req.method === 'HEAD' ? undefined : buf);
  }

  const q = s => '?v=' + encodeURIComponent(s.version);

  function manifest(s) {
    const icon = (name, purpose) => {
      const a = asset(s, name);
      return { src: `/${name}.png${q(s)}`, sizes: `${ICONS[name]}x${ICONS[name]}`, type: a.mime, purpose };
    };
    return {
      id: '/',
      name: appName,
      short_name: appName,
      start_url: '/',
      scope: '/',
      display: 'standalone',
      background_color: backgroundColor,
      theme_color: themeColor,
      icons: [icon('icon-192', 'any'), icon('icon-512', 'any'), icon('icon-maskable-512', 'maskable')],
    };
  }

  // Tags placed in <head> of every CRM page (replaces <!--MACRM_BRAND_HEAD-->).
  function headTags(s) {
    const v = q(s);
    return [
      `<link id="favicon" rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png${v}"/>`,
      `<link id="favicon-ico" rel="icon" sizes="any" href="/favicon.ico${v}"/>`,
      `<link id="apple-touch-icon" rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png${v}"/>`,
      `<link id="app-manifest" rel="manifest" href="/manifest.json${v}"/>`,
      `<meta name="theme-color" content="${esc(themeColor)}"/>`,
      `<meta name="application-name" content="${esc(appName)}"/>`,
      `<meta name="mobile-web-app-capable" content="yes"/>`,
      `<meta name="apple-mobile-web-app-capable" content="yes"/>`,
      `<meta name="apple-mobile-web-app-title" content="${esc(appName)}"/>`,
      `<meta name="apple-mobile-web-app-status-bar-style" content="black"/>`,
      `<script>window.MACRM_BRAND=${JSON.stringify({ version: s.version, hasLogo: s.hasLogo, iconsFresh: s.iconsFresh, crop: s.crop || null }).replace(/</g, '\\u003c')};</script>`,
    ].join('\n');
  }

  // HTML file → same HTML with the brand tags in <head>. File reads are cached by mtime.
  const fileCache = new Map();
  function readCached(file) {
    const st = fs.statSync(file);
    const c = fileCache.get(file);
    if (c && c.mtimeMs === st.mtimeMs && c.size === st.size) return c.text;
    const text = fs.readFileSync(file, 'utf8');
    fileCache.set(file, { mtimeMs: st.mtimeMs, size: st.size, text });
    return text;
  }
  async function renderHtml(file) {
    const s = await load();
    const html = readCached(file);
    const tags = headTags(s);
    if (html.includes('<!--MACRM_BRAND_HEAD-->')) return html.replace('<!--MACRM_BRAND_HEAD-->', () => tags);
    return html.replace(/<\/head>/i, () => tags + '\n</head>');
  }
  // Express handler: sends an HTML page with the brand tags. Always revalidated.
  function htmlHandler(file) {
    return async (req, res, next) => {
      try {
        if (!fs.existsSync(file)) return next();
        const html = await renderHtml(file);
        res.setHeader('Cache-Control', 'no-cache');
        res.type('html').send(html);   // express adds an ETag → unchanged page = 304
      } catch (e) { next(e); }
    };
  }

  // ── validation of what the admin's browser sends ─────────
  function checkIcons(icons) {
    if (!icons || typeof icons !== 'object') return { error: 'icons missing' };
    const out = {};
    for (const name of ICON_NAMES) {
      const p = parseDataUrl(icons[name]);
      if (!p) return { error: `icon "${name}" missing` };
      const size = pngSize(p.buf);
      if (!size) return { error: `icon "${name}" must be a PNG` };
      if (size.width !== ICONS[name] || size.height !== ICONS[name]) return { error: `icon "${name}" must be ${ICONS[name]}x${ICONS[name]}` };
      if (p.buf.length > MAX_ICON_BYTES) return { error: `icon "${name}" too large` };
      out[name] = p.buf;
    }
    return { icons: out };
  }

  async function saveIcons(version, icons) {
    const now = Date.now();
    for (const name of ICON_NAMES) {
      await dbRun(`INSERT INTO brand_assets (name, version, mime, data, updated_at) VALUES (?,?,?,?,?)
                   ON CONFLICT (name) DO UPDATE SET version=excluded.version, mime=excluded.mime, data=excluded.data, updated_at=excluded.updated_at`,
        [name, version, 'image/png', icons[name].toString('base64'), now]);
    }
  }

  async function saveCrop(cropJson) {
    if (!cropJson) return dbRun(`DELETE FROM settings WHERE key = ?`, [CROP_KEY]);
    await dbRun(`INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT (key) DO UPDATE SET value=excluded.value`, [CROP_KEY, cropJson]);
  }

  const info = s => ({
    success: true,
    version: s.version,
    hasLogo: s.hasLogo,
    iconsFresh: s.iconsFresh,
    crop: s.crop || null,
    urls: {
      logo: s.hasLogo ? `/brand/logo${q(s)}` : null,
      favicon: `/favicon.ico${q(s)}`,
      favicon32: `/favicon-32.png${q(s)}`,
      appleTouchIcon: `/apple-touch-icon.png${q(s)}`,
      icon192: `/icon-192.png${q(s)}`,
      icon512: `/icon-512.png${q(s)}`,
      iconMaskable512: `/icon-maskable-512.png${q(s)}`,
      manifest: `/manifest.json${q(s)}`,
    },
  });

  // ── routes ───────────────────────────────────────────────
  function register(app, { requireAdmin }) {
    const wrap = fn => async (req, res, next) => { try { await fn(req, res, next); } catch (e) { next(e); } };

    // Public icon files (also at the fixed root paths iOS / browsers ask for on their own)
    const iconRoute = name => wrap(async (req, res) => { const s = await load(); const a = asset(s, name); send(req, res, a.buf, a.mime, s); });
    for (const name of ICON_NAMES) app.get('/' + name + '.png', iconRoute(name));
    app.get(['/apple-touch-icon-precomposed.png', '/apple-touch-icon-180x180.png'], iconRoute('apple-touch-icon'));
    app.get('/favicon.ico', wrap(async (req, res) => {
      const s = await load();
      if (s.icons['favicon-32']) return send(req, res, buildIco([s.icons['favicon-32']]), 'image/x-icon', s);
      const a = asset(s, 'favicon-32'); send(req, res, a.buf, a.mime, s);
    }));
    app.get('/brand/logo', wrap(async (req, res) => {
      const s = await load();
      if (!s.hasLogo) return send(req, res, defaults['icon-512'], 'image/png', s);
      send(req, res, s.logo.buf, s.logo.mime, s);
    }));
    app.get(['/manifest.json', '/manifest.webmanifest'], wrap(async (req, res) => {
      const s = await load();
      send(req, res, Buffer.from(JSON.stringify(manifest(s), null, 2)), 'application/manifest+json; charset=utf-8', s);
    }));

    // Logged-in users: which logo version is live (the CRM page checks this to refresh its icons).
    app.get('/api/brand', wrap(async (req, res) => res.json(info(await load(true)))));

    // Admin: replace (or remove) the logo together with all of its icon sizes, in one request.
    app.post('/api/brand/logo', requireAdmin, wrap(async (req, res) => {
      const body = req.body || {};
      if (body.logo === null || body.logo === '') {
        await dbRun(`DELETE FROM settings WHERE key = ?`, [LOGO_KEY]);
        await dbRun(`DELETE FROM settings WHERE key = ?`, [CROP_KEY]);
        await dbRun(`DELETE FROM brand_assets`);
        return res.json(info(await load(true)));
      }
      const raw = String(body.logo || '').trim();
      const p = parseDataUrl(raw);
      if (!p || !sniff(p.buf)) return res.status(400).json({ success: false, message: 'Logo PNG, JPG ya WEBP honi chahiye' });
      if (p.buf.length > MAX_LOGO_BYTES) return res.status(400).json({ success: false, message: 'Logo 2MB se choti honi chahiye' });
      const c = checkIcons(body.icons);
      if (c.error) return res.status(400).json({ success: false, message: 'Icons theek nahi bane: ' + c.error });
      const crop = cleanCrop(body.crop);
      const cropJson = crop ? JSON.stringify(crop) : '';
      const version = logoVersion(raw, cropJson);
      // Icons first, then crop + logo: if a later write fails, nothing points at half-saved data.
      await saveIcons(version, c.icons);
      await saveCrop(cropJson);
      await dbRun(`INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT (key) DO UPDATE SET value=excluded.value`, [LOGO_KEY, raw]);
      res.json(info(await load(true)));
    }));

    // Admin: change only the zoom / position (crop) of the current logo, with the icons
    // redrawn for it. The uploaded original stays exactly as it is.
    app.post('/api/brand/logo/crop', requireAdmin, wrap(async (req, res) => {
      const s = await load(true);
      const body = req.body || {};
      if (!s.hasLogo) return res.status(409).json({ success: false, message: 'Koi logo saved nahi hai' });
      if (body.version !== s.version) return res.status(409).json({ success: false, message: 'Logo badal chuka hai — page refresh karein', version: s.version });
      const crop = cleanCrop(body.crop);
      if (!crop) return res.status(400).json({ success: false, message: 'Crop settings theek nahi hain' });
      const c = checkIcons(body.icons);
      if (c.error) return res.status(400).json({ success: false, message: 'Icons theek nahi bane: ' + c.error });
      const cropJson = JSON.stringify(crop);
      await saveIcons(logoVersion(s.raw, cropJson), c.icons);
      await saveCrop(cropJson);
      res.json(info(await load(true)));
    }));

    // Admin: fill in icons for a logo that was saved without them (older CRM version).
    app.post('/api/brand/icons', requireAdmin, wrap(async (req, res) => {
      const s = await load(true);
      const body = req.body || {};
      if (!s.hasLogo) return res.status(409).json({ success: false, message: 'Koi logo saved nahi hai' });
      if (body.version !== s.version) return res.status(409).json({ success: false, message: 'Logo badal chuka hai — page refresh karein', version: s.version });
      const c = checkIcons(body.icons);
      if (c.error) return res.status(400).json({ success: false, message: 'Icons theek nahi bane: ' + c.error });
      await saveIcons(s.version, c.icons);
      res.json(info(await load(true)));
    }));
  }

  return { init, load, invalidate, current, register, renderHtml, htmlHandler, headTags, manifest, ICONS, LOGO_KEY };
};

module.exports.ICONS = ICONS;
module.exports._internals = { parseDataUrl, sniff, pngSize, buildIco, cleanCrop };
