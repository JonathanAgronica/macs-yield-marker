// Nut size calculator inside Mac's Yield Marker, phone viewport 390x844.
// Run: python3 -m http.server 8231 &
//      NODE_PATH=/workspace/testenv/node_modules node tests/nutsize-ui.test.js [baseUrl] [shotDir]
const puppeteer = require('puppeteer-core');
const fs = require('fs'), path = require('path'), assert = require('assert');
const BASE = process.argv[2] || 'http://localhost:8231/';
const SHOTS = process.argv[3] || '/tmp/nutsize-shots';
fs.mkdirSync(SHOTS, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let passed = 0;
const ok = name => { passed++; console.log('ok -', name); };

(async () => {
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-gpu'] });
  const ctx = browser.defaultBrowserContext();
  await ctx.overridePermissions(new URL(BASE).origin, ['geolocation']);
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/favicon|ERR_FILE_NOT_FOUND|Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await page.setRequestInterception(true);
  page.on('request', r => {
    if (/\/config\.js(\?|$)/.test(r.url())) return r.respond({ status: 200, contentType: 'application/javascript',
      body: "window.YM_CONFIG={INGEST_URL:'',INGEST_KEY:'',INGEST_URL_PLACEHOLDER:'',AI_COUNT_URL:'',FARM:'',APP_VERSION:'v4'};" });
    r.continue();
  });
  await page.setGeolocation({ latitude: -24.98, longitude: 152.38, accuracy: 3 });
  await page.goto(BASE, { waitUntil: 'networkidle0' });
  await page.click('#startStop');
  await page.waitForFunction(() => document.querySelector('#status b').textContent === 'GPS OK', { timeout: 10000 });
  await page.click('#tabPhoto');
  await sleep(200);

  const placed = await page.evaluate(() => {
    const nis = document.getElementById('phNis'), btn = document.getElementById('phNisCalc');
    const a = nis.getBoundingClientRect(), b = btn.getBoundingClientRect();
    return { sameRow: Math.abs(a.top - b.top) < 8, beside: b.left >= a.right - 2, gap: b.left - a.right, h: b.height, label: btn.textContent.trim(), nis: nis.value };
  });
  assert.ok(placed.sameRow && placed.beside, 'Size button sits beside the NIS field: ' + JSON.stringify(placed));
  assert.ok(placed.h >= 40, 'Size button height ' + placed.h);
  assert.equal(placed.label, 'Size');
  assert.equal(placed.nis, '7.5');
  ok('Size button sits beside the NIS weight field; grams stay at 7.5 until applied');

  await page.evaluate(() => document.getElementById('phNisCalc').click());
  await sleep(150);
  const open = await page.evaluate(() => ({
    expanded: document.getElementById('phNisCalc').getAttribute('aria-expanded'),
    hidden: document.getElementById('nutCalc').classList.contains('hidden'),
    title: document.querySelector('#nutCalc .card-title').textContent,
    d: document.getElementById('nutDV').textContent,
    svg: !!document.querySelector('#nutGraph svg .nut-curve-10'),
    band: !!document.querySelector('#nutGraph svg .nut-band'),
    dot: document.querySelector('#nutGraph svg .nut-dot') && document.querySelector('#nutGraph svg .nut-dot').getAttribute('data-diameter'),
    weight: document.querySelector('#nutStats b').textContent,
    curves: document.querySelector('#nutGraph svg').innerHTML.includes('nut-curve-15')
  }));
  assert.equal(open.expanded, 'true');
  assert.equal(open.hidden, false);
  assert.match(open.title, /Nut size calculator/);
  assert.match(open.title, /10% moisture/);
  assert.equal(open.d, '24.0');
  assert.ok(open.svg && open.band, 'graph has the 10% curve and the shell band');
  assert.equal(open.dot, '24');
  assert.equal(open.weight, '6.89 g');
  assert.equal(open.curves, false, '1.5% and fresh curves stay off until asked');
  ok('calculator opens on a 24.0 mm nut: 6.89 g at 10% moisture, with the shell band on the graph');

  await page.evaluate(() => { document.getElementById('nutShow15').click(); document.getElementById('nutShowFresh').click(); document.getElementById('nutPoints').click(); });
  await page.waitForFunction(() => document.querySelectorAll('#nutGraph .nut-point').length > 10, { timeout: 5000 });
  const curves = await page.evaluate(() => {
    const svg = document.querySelector('#nutGraph svg').innerHTML;
    return { c15: svg.includes('nut-curve-15'), fresh: svg.includes('nut-curve-fresh'), pts: document.querySelectorAll('#nutGraph .nut-point').length, loaded: NutSize.indexLoaded() };
  });
  assert.ok(curves.c15 && curves.fresh && curves.pts >= 20 && curves.loaded, JSON.stringify(curves));
  ok('optional 1.5% and fresh curves, plus ' + curves.pts + ' published points from the offline index');

  // scroll the graph into the phone frame and capture it
  await page.evaluate(() => document.getElementById('nutGraph').scrollIntoView({ block: 'center' }));
  await sleep(200);
  await page.screenshot({ path: path.join(SHOTS, 'nut_size_calculator_graph.png') });
  const graphEl = await page.$('#nutCalc');
  await graphEl.screenshot({ path: path.join(SHOTS, 'nut_size_calculator_full.png') });

  const lay = await page.evaluate(() => {
    const pane = document.querySelector('#viewPhoto .scroll').getBoundingClientRect();
    const els = [...document.querySelectorAll('#nutCalc button, #nutCalc input, #phNis, #phNisCalc')].filter(e => {
      if (!e.offsetParent) return false;
      const b = e.getBoundingClientRect();
      return b.width > 1 && b.height > 1 && b.top >= pane.top + 1 && b.bottom <= pane.bottom - 1;
    });
    const R = els.map(e => { const b = e.getBoundingClientRect(); return { id: e.id || e.getAttribute('data-band') || e.getAttribute('data-mode') || e.getAttribute('data-unit') || e.type, type: e.type || 'button', x: b.left, y: b.top, w: b.width, h: b.height }; });
    const bad = [];
    for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) {
      const a = R[i], b = R[j];
      if (a.x < b.x + b.w - 1 && b.x < a.x + a.w - 1 && a.y < b.y + b.h - 1 && b.y < a.y + a.h - 1) bad.push(a.id + ' x ' + b.id);
    }
    const off = R.filter(a => a.x < -1 || a.x + a.w > innerWidth + 1).map(a => a.id);
    const taps = R.filter(a => a.type !== 'checkbox').map(a => a.h);
    return { n: R.length, bad, off, minTap: taps.length ? Math.round(Math.min(...taps)) : 0, w: innerWidth, h: innerHeight };
  });
  assert.equal(lay.w, 390); assert.equal(lay.h, 844);
  assert.deepEqual(lay.bad, [], 'overlaps: ' + lay.bad.join(', '));
  assert.deepEqual(lay.off, [], 'off-screen: ' + lay.off.join(', '));
  assert.ok(lay.minTap >= 36, 'min button/field ' + lay.minTap);
  ok('390×844: ' + lay.n + ' calculator controls on screen, no overlaps, min button/field ' + lay.minTap + ' px');

  // extrapolation
  await page.evaluate(() => { const el = document.getElementById('nutD'); el.value = 30; el.dispatchEvent(new Event('input', { bubbles: true })); });
  await sleep(50);
  const ext = await page.evaluate(() => ({
    note: document.getElementById('nutNote').textContent,
    warn: document.getElementById('nutNote').classList.contains('warn'),
    d: Photo.nut().d,
    dot: document.querySelector('#nutGraph .nut-dot').getAttribute('data-diameter'),
    nis: document.getElementById('phNis').value
  }));
  assert.equal(ext.d, 30); assert.equal(ext.dot, '30');
  assert.match(ext.note, /extrapolation/i);
  assert.ok(ext.warn);
  assert.equal(ext.nis, '7.5', 'moving the slider does not overwrite a typed weight');
  ok('30 mm is flagged as an extrapolation and the 7.5 g field is left alone');
  await page.evaluate(() => document.getElementById('nutGraph').scrollIntoView({ block: 'center' }));
  await sleep(100);
  await page.screenshot({ path: path.join(SHOTS, 'nut_size_extrapolated.png') });

  // back inside the window, then a processor band
  await page.evaluate(() => document.querySelector('#nutMode [data-mode="band"]').click());
  await sleep(50);
  await page.evaluate(() => document.querySelector('#nutBands [data-band="22-24"]').click());
  await sleep(50);
  const band = await page.evaluate(() => ({
    on: document.querySelector('#nutBands [data-band="22-24"]').classList.contains('on'),
    text: document.getElementById('nutStats').innerText,
    note: document.getElementById('nutNote').textContent,
    dot: document.querySelector('#nutGraph .nut-dot').getAttribute('data-diameter')
  }));
  assert.ok(band.on);
  assert.match(band.text, /6\.07 g/);
  assert.equal(band.dot, '23');
  assert.match(band.note, /round screen/i);
  assert.ok(!/extrapolation/i.test(band.note));
  ok('22–24 mm band reads 6.07 g at the 23 mm mid-point');
  await page.evaluate(() => document.getElementById('nutBands').scrollIntoView({ block: 'center' }));
  await sleep(100);
  await page.screenshot({ path: path.join(SHOTS, 'nut_size_band.png') });

  // distribution
  await page.evaluate(() => document.querySelector('#nutMode [data-mode="mix"]').click());
  await sleep(50);
  await page.evaluate(() => {
    const set = (id, v) => { const el = document.querySelector('#nutMix [data-band="' + id + '"]'); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
    set('22-24', '10'); set('24-26', '30');
  });
  await sleep(80);
  const mix = await page.evaluate(() => ({ text: document.getElementById('nutStats').innerText, note: document.getElementById('nutNote').textContent, mode: Photo.nut().mode }));
  assert.equal(mix.mode, 'mix');
  assert.match(mix.text, /24\.5 mm/);
  assert.match(mix.note, /diameter cubed|cubed/i);
  ok('a 10 / 30 mix of 22–24 and 24–26 mm gives a 24.5 mm count-weighted mean');

  // photo so the yield numbers actually move, then Use weight
  const before = await page.evaluate(async () => {
    const im = new Image(); im.src = 'tests/photos/p1.jpg'; await im.decode();
    Photo.setImage(im, { ts: Date.now(), pos: App.lastPos(), row: '3', tree: '4', block: 'Block 7', variety: 'A16' });
    await new Promise(r => setTimeout(r, 900));
    return { n: Photo.count(), e: Photo.calc().e, nis: document.getElementById('phNis').value };
  });
  assert.ok(before.n > 0, 'photo found nuts');
  assert.equal(before.nis, '7.5');
  await page.evaluate(() => document.querySelector('#nutMode [data-mode="diameter"]').click());
  await page.evaluate(() => { const el = document.getElementById('nutD'); el.value = 32; el.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.evaluate(() => document.getElementById('nutUse').click());
  await sleep(100);
  const applied = await page.evaluate(() => {
    const e = Photo.calc().e, nut = Photo.nut();
    return { nis: document.getElementById('phNis').value, out: document.getElementById('phOut').innerText, e, manual: nut.manual, d: nut.applied && nut.applied.diameterMm, status: document.getElementById('nutStatus').textContent };
  });
  assert.ok(Math.abs(+applied.nis - 16.34) < 0.02, 'applied grams ' + applied.nis);
  assert.equal(applied.manual, false);
  assert.equal(applied.d, 32);
  assert.match(applied.out, /kg per tree/);
  assert.match(applied.out, /kg\/ha/);
  assert.match(applied.out, /t\/ha/);
  assert.ok(applied.e.kgHa > before.e.kgHa, 'kg/ha rose from ' + before.e.kgHa + ' to ' + applied.e.kgHa);
  assert.ok(applied.e.kgTree > before.e.kgTree);
  assert.match(applied.status, /using 16\.34 g/);
  ok('Use weight sets ' + applied.nis + ' g and the yield moves from ' + before.e.kgHa + ' to ' + applied.e.kgHa + ' kg/ha (' + applied.e.kgTree + ' kg/tree)');

  await page.evaluate(() => {
    const sc = document.querySelector('#viewPhoto .scroll');
    const sticky = document.querySelector('.ph-stage').getBoundingClientRect().height;
    const out = document.getElementById('phOut');
    sc.scrollTop = out.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop - sticky - 12;
  });
  await sleep(200);
  await page.screenshot({ path: path.join(SHOTS, 'nut_size_yield_applied.png') });
  const outEl = await page.$('#phOut');
  if (outEl) await outEl.screenshot({ path: path.join(SHOTS, 'nut_size_yield_numbers.png') });

  const saved = await page.evaluate(() => {
    document.getElementById('phSave').click();
    const m = App.state().marks.slice(-1)[0];
    return { nisG: m.nisG, nisDiameterMm: m.nisDiameterMm, nutsPerKg: m.nutsPerKg, nisKernelG: m.nisKernelG, nisExtrapolated: m.nisExtrapolated, estKgHa: m.estKgHa, basis: m.nisBasis };
  });
  assert.equal(saved.nisDiameterMm, 32);
  assert.equal(saved.nisExtrapolated, true);
  assert.equal(saved.nisG, +applied.nis);
  assert.ok(saved.nutsPerKg > 0 && saved.nisKernelG > 0);
  assert.equal(saved.basis, '10% moisture');
  assert.equal(saved.estKgHa, applied.e.kgHa);
  ok('the saved mark keeps diameter, shell metadata and the updated kg/ha');

  // manual grams win, and survive a slider move
  await page.evaluate(() => { const el = document.getElementById('phNis'); el.value = '9.5'; el.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.evaluate(() => { const el = document.getElementById('nutD'); el.value = 22; el.dispatchEvent(new Event('input', { bubbles: true })); });
  const manual = await page.evaluate(() => ({ nis: document.getElementById('phNis').value, manual: Photo.nut().manual, sync: document.getElementById('nutSync').checked, e: Photo.calc().e.nisG }));
  assert.equal(manual.nis, '9.5');
  assert.equal(manual.manual, true);
  assert.equal(manual.sync, false);
  assert.equal(manual.e, 9.5);
  ok('typing 9.5 g keeps the manual weight when the diameter slider moves');

  // live sync
  await page.evaluate(() => document.getElementById('nutSync').click());
  await page.evaluate(() => { const el = document.getElementById('nutD'); el.value = 25; el.dispatchEvent(new Event('input', { bubbles: true })); });
  const synced = await page.evaluate(() => ({ nis: +document.getElementById('phNis').value, manual: Photo.nut().manual, d: Photo.nut().d }));
  assert.equal(synced.d, 25);
  assert.equal(synced.manual, false);
  assert.ok(Math.abs(synced.nis - 7.79) < 0.02, 'synced grams ' + synced.nis);
  ok('with sync on, 25 mm writes 7.79 g straight into the yield');

  await page.reload({ waitUntil: 'networkidle0' });
  await page.click('#tabPhoto');
  await sleep(200);
  const kept = await page.evaluate(() => ({ nis: document.getElementById('phNis').value, d: Photo.nut().d, sync: Photo.nut().sync, open: Photo.nut().open }));
  assert.equal(+kept.nis, synced.nis);
  assert.equal(kept.d, 25);
  assert.equal(kept.sync, true);
  ok('diameter, sync and the NIS weight persist across a reload');

  assert.deepEqual(errors, [], errors.join('\n'));
  ok('no page or console errors at 390×844');
  console.log('\n' + passed + ' nut-size UI checks passed');
  console.log('shots: ' + SHOTS);
  await browser.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
