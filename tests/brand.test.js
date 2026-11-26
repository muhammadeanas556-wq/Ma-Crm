// Unit tests for the central logo helpers (brand.js) — no server or database needed.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');
const createBrand = require('../brand');
const { parseDataUrl, sniff, pngSize, buildIco } = createBrand._internals;

const png180 = fs.readFileSync(path.join(__dirname, '..', 'brand-default', 'apple-touch-icon.png'));
const png32 = fs.readFileSync(path.join(__dirname, '..', 'brand-default', 'favicon-32.png'));

test('default icons have the required sizes', () => {
  for (const [name, size] of Object.entries(createBrand.ICONS)) {
    const buf = fs.readFileSync(path.join(__dirname, '..', 'brand-default', name + '.png'));
    assert.deepStrictEqual(pngSize(buf), { width: size, height: size }, name);
  }
});

test('data URLs are parsed and sniffed by real bytes, not the declared type', () => {
  const p = parseDataUrl('data:image/png;base64,' + png180.toString('base64'));
  assert.strictEqual(sniff(p.buf), 'png');
  const fake = parseDataUrl('data:image/png;base64,' + Buffer.from('<svg onload=alert(1)>').toString('base64'));
  assert.strictEqual(sniff(fake.buf), null);
  assert.strictEqual(parseDataUrl('javascript:alert(1)'), null);
});

test('favicon.ico wraps the 32x32 PNG', () => {
  const ico = buildIco([png32]);
  assert.strictEqual(ico.readUInt16LE(2), 1);           // type = icon
  assert.strictEqual(ico.readUInt16LE(4), 1);           // one image
  assert.strictEqual(ico[6], 32); assert.strictEqual(ico[7], 32);
  assert.ok(ico.slice(22).equals(png32));
});

test('page head gets versioned icon + manifest tags and iOS meta tags', async () => {
  const settings = new Map();
  const brand = createBrand({
    dbRun: async () => ({}), dbAll: async () => [],
    dbGet: async (sql, p) => (settings.has(p[0]) ? { value: settings.get(p[0]) } : undefined),
  });
  const s = await brand.load(true);
  const head = brand.headTags(s);
  for (const needle of ['rel="apple-touch-icon"', 'rel="manifest"', 'apple-mobile-web-app-capable', 'apple-mobile-web-app-title" content="MA CRM"', 'theme-color" content="#000000"'])
    assert.ok(head.includes(needle), needle);
  assert.ok(head.includes('/apple-touch-icon.png?v=' + s.version));
  const m = brand.manifest(s);
  assert.strictEqual(m.display, 'standalone');
  assert.strictEqual(m.background_color, '#ffffff');

  // A new logo → a new version everywhere (cache busting)
  settings.set('macrm_logo', 'data:image/png;base64,' + png180.toString('base64'));
  const s2 = await brand.load(true);
  assert.notStrictEqual(s2.version, s.version);
  assert.ok(brand.manifest(s2).icons.every(i => i.src.endsWith('?v=' + s2.version)));
});
