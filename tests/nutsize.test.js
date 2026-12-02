// Agronica nut size-to-weight index: cubic model, shell envelope, bands, mix, extrapolation, graph, export.
// Run: NODE_PATH=/workspace/testenv/node_modules node tests/nutsize.test.js
const assert = require('assert');
const { DOMParser } = require('@xmldom/xmldom');
const NS = require('../nutsize.js');
const Y = require('../yield.js');
const idx = require('../nut_size_weight_index.json');
NS.attachIndex(idx);
let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok -', name); };
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, (msg || '') + ' ' + a + ' vs ' + b);

t('coefficients match the published index exactly', () => {
  const fit = idx.model.dry_commercial_fit, ker = idx.model.kernel_dry_fit, fr = idx.model.fresh_penoni_fit;
  assert.equal(NS.A_10, 0.0004985444565137446);
  assert.equal(NS.A_10, fit.a_at_10_moisture);
  assert.equal(NS.A_1P5, fit.a_at_approx_1p5_moisture);
  assert.equal(NS.A_THIN_1P5, fit.thin_shell_a_1p5_A4_A16);
  assert.equal(NS.A_MED_1P5, fit.medium_shell_a_1p5_660_741);
  assert.equal(NS.A_THICK_1P5, fit.thick_shell_a_1p5_Ikaika);
  assert.equal(NS.A_KERNEL_10, ker.a_at_10_moisture);
  assert.equal(NS.A_KERNEL_1P5, ker.a_at_approx_1p5_moisture);
  assert.equal(NS.A_FRESH, fr.a);
  assert.equal(NS.A_FRESH_KERNEL, fr.kernel_a);
  assert.equal(NS.SCALE_1P5_TO_10, idx.model.moisture_conversion.from_1p5_to_10_scale);
  assert.ok(Math.abs(NS.SCALE_1P5_TO_10 - (1 - 0.015) / (1 - 0.10)) < 1e-12);
  assert.equal(NS.IMPLIED_KR, ker.implied_kernel_recovery);
  assert.equal(NS.MODEL, 'weight_g = a * d^3');
  assert.equal(NS.A_THIN_10, NS.A_THIN_1P5 * NS.SCALE_1P5_TO_10);
  assert.equal(NS.A_THICK_10, NS.A_THICK_1P5 * NS.SCALE_1P5_TO_10);
});

t('10% moisture weight is a * d^3, rounded like the index', () => {
  const raw = NS.A_10 * 24 * 24 * 24;
  const e = NS.fromDiameter(24);
  assert.equal(e.nisG, NS.round3(raw));
  assert.equal(e.nisG, 6.892);
  assert.equal(e.nutsPerKg, Math.round(1000 / raw));
  assert.equal(e.nutsPerKg, 145);
  assert.equal(e.basis, '10% moisture');
  assert.equal(e.extrapolated, false);
  assert.equal(NS.appliedGrams(e), 6.89);
});

t('every published millimetre matches the cubic model (10%, 1.5%, fresh, shell, kernel)', () => {
  const rows = idx.index;
  assert.equal(rows.length, 57);
  const by = {};
  rows.forEach(r => { (by[r.series] = by[r.series] || []).push(r); });
  assert.equal(by.index_10pct_industry.length, 19);
  by.index_10pct_industry.forEach(r => {
    const e = NS.fromDiameter(r.diameter_mm);
    near(e.nisG, r.nis_weight_g, 0.001, '10% ' + r.diameter_mm);
    near(e.nisLowG, r.nis_weight_low_g, 0.001, 'low ' + r.diameter_mm);
    near(e.nisHighG, r.nis_weight_high_g, 0.001, 'high ' + r.diameter_mm);
    near(e.kernelG, r.kernel_weight_g, 0.001, 'kernel ' + r.diameter_mm);
    const outside = r.diameter_mm < 20 || r.diameter_mm > 28;
    assert.equal(e.extrapolated, outside, 'extrapolated flag ' + r.diameter_mm);
    assert.equal(/Extrapolated/.test(r.notes), outside);
    assert.equal(/Interpolated within/.test(r.notes), !outside);
  });
  by.index_1p5pct.forEach(r => {
    const e = NS.fromDiameter(r.diameter_mm);
    near(e.nis1p5G, r.nis_weight_g, 0.001, '1.5% ' + r.diameter_mm);
    near(NS.round3(NS.A_KERNEL_1P5 * r.diameter_mm ** 3), r.kernel_weight_g, 0.001, 'kernel 1.5% ' + r.diameter_mm);
  });
  by.index_fresh_penoni.forEach(r => {
    const e = NS.fromDiameter(r.diameter_mm);
    near(e.freshG, r.nis_weight_g, 0.001, 'fresh ' + r.diameter_mm);
    near(NS.round3(NS.A_FRESH_KERNEL * r.diameter_mm ** 3), r.kernel_weight_g, 0.001, 'fresh kernel ' + r.diameter_mm);
    assert.equal(r.nis_weight_low_g, '');
  });
});

t('diameters outside 20–28 mm are flagged as extrapolated', () => {
  assert.equal(NS.fromDiameter(14).extrapolated, true);
  assert.equal(NS.fromDiameter(19.9).extrapolated, true);
  assert.equal(NS.fromDiameter(20).extrapolated, false);
  assert.equal(NS.fromDiameter(28).extrapolated, false);
  assert.equal(NS.fromDiameter(28.1).extrapolated, true);
  assert.equal(NS.fromDiameter(32).extrapolated, true);
  assert.equal(NS.fromDiameter(32).outOfRange, false);
  assert.equal(NS.fromDiameter(13).outOfRange, true);
  assert.equal(NS.fromDiameter(33).outOfRange, true);
  assert.equal(NS.fromDiameter(0).empty, true);
  assert.ok(NS.lookup('index_10pct_industry', 24).nis_weight_g === NS.fromDiameter(24).nisG);
});

t('WMO/AMS bands use the published mid-point on the 10% curve', () => {
  assert.deepEqual(NS.BANDS.map(b => b.id), ['18-20', '20-22', '22-24', '24-26', '26+']);
  assert.deepEqual(NS.BANDS.map(b => b.mid), [19, 21, 23, 25, 27]);
  idx.processor_size_bands.bands.forEach(b => {
    const e = NS.fromDiameter(b.mid_diameter_mm);
    near(e.nisG, b.modelled_nis_g_10pct, 0.006, b.band + ' 10%');
    near(e.nisLowG, b.modelled_nis_g_10pct_low, 0.006, b.band + ' low');
    near(e.nisHighG, b.modelled_nis_g_10pct_high, 0.006, b.band + ' high');
    near(e.nis1p5G, b.modelled_nis_g_1p5pct, 0.006, b.band + ' 1.5%');
    near(e.freshG, b.modelled_nis_g_fresh, 0.006, b.band + ' fresh');
    near(e.kernelG, b.modelled_kernel_g_10pct, 0.006, b.band + ' kernel');
  });
  const band = NS.fromBand('22-24');
  assert.equal(band.diameterMm, 23);
  assert.equal(band.band, '22-24');
  assert.equal(band.nisG, NS.fromDiameter(23).nisG);
  assert.equal(band.extrapolated, false);
  assert.equal(NS.fromBand('18-20').extrapolated, true, '18–20 mm is read at 19 mm');
  assert.equal(NS.fromBand('26+').diameterMm, 27);
  assert.equal(NS.fromBand('26+').extrapolated, false);
  assert.equal(NS.fromBand('nope').empty, true);
});

t('a size mix is the count-weighted mean diameter and the mean of the modelled weights', () => {
  const mix = NS.fromDistribution({ '22-24': 10, '24-26': 30 }, 'count');
  assert.equal(mix.diameterMm, 24.5);
  assert.equal(mix.extrapolated, false);
  const avg = (10 * NS.fromDiameter(23).nisRaw + 30 * NS.fromDiameter(25).nisRaw) / 40;
  near(mix.nisRaw, avg, 1e-9);
  near(mix.lowRaw, (10 * NS.fromDiameter(23).lowRaw + 30 * NS.fromDiameter(25).lowRaw) / 40, 1e-9);
  assert.equal(mix.nutsPerKg, Math.round(1000 / avg));
  assert.ok(mix.nisG > NS.fromDiameter(24.5).nisG, 'mean of cubes is above the cube of the mean');
  const one = NS.fromDistribution({ '24-26': 100 }, 'pct');
  assert.equal(one.nisG, NS.fromBand('24-26').nisG);
  assert.equal(one.diameterMm, 25);
  assert.equal(one.pctNote, undefined);
  const short = NS.fromDistribution({ '22-24': 40, '24-26': 40 }, 'pct');
  assert.match(short.pctNote, /80/);
  const edge = NS.fromDistribution({ '18-20': 5, '22-24': 5 }, 'count');
  assert.equal(edge.portionOutside, true);
  assert.equal(edge.diameterMm, 21);
  assert.equal(edge.extrapolated, false);
  assert.equal(NS.fromDistribution({ '18-20': 0, '20-22': '' }, 'count').empty, true);
  assert.match(NS.fromDistribution({}, 'count').message, /at least one/);
});

t('block TKR replaces the model kernel; a fraction is not treated as a percent', () => {
  const base = NS.fromDiameter(24);
  assert.equal(base.kernelSource, undefined);
  const model = NS.applyTkr(Object.assign({}, base), '');
  assert.equal(model.kernelSource, 'model');
  assert.equal(model.kernelG, base.kernelG);
  const tkr = NS.applyTkr(Object.assign({}, base), '33');
  assert.equal(tkr.kernelSource, 'tkr');
  assert.equal(tkr.kernelG, NS.round3(base.nisRaw * 0.33));
  assert.ok(tkr.kernelG < base.kernelG, '33% TKR is under the ~41% model kernel');
  const frac = NS.applyTkr(Object.assign({}, base), 0.33);
  assert.equal(frac.kernelSource, 'model');
  assert.match(frac.tkrNote, /percent/);
  assert.match(NS.applyTkr(Object.assign({}, base), 5).tkrNote, /10 and 70/);
});

t('the graph draws the 10% curve, shell band, optional curves and a live dot', () => {
  const w = NS.fromDiameter(24).nisRaw;
  const svg = NS.graphSvg({ diameter: 24, weight: w, show15: true, showFresh: true, showPoints: true, bandLo: 22, bandHi: 24, extrapolated: false });
  assert.match(svg, /<svg/);
  assert.match(svg, /class="nut-band"/);
  assert.match(svg, /class="nut-curve-10"/);
  assert.match(svg, /class="nut-curve-15"/);
  assert.match(svg, /class="nut-curve-fresh"/);
  assert.match(svg, /class="nut-dot"/);
  assert.match(svg, /data-diameter="24"/);
  assert.match(svg, /class="nut-cal"/);
  assert.match(svg, /class="nut-bracket"/);
  const points = svg.match(/class="nut-point"/g) || [];
  assert.ok(points.length >= 20, 'published points plotted: ' + points.length);
  const plain = NS.graphSvg({ diameter: 30, weight: NS.fromDiameter(30).nisRaw, extrapolated: true });
  assert.ok(!/nut-curve-15/.test(plain) && !/nut-curve-fresh/.test(plain) && !/nut-point/.test(plain));
  assert.match(plain, /Extrapolated outside 20 to 28 mm/);
  assert.match(plain, /data-diameter="30"/);
  const X = d => 36 + (d - 14) / 18 * (NS.GW - 36 - 10);
  assert.equal(NS.diameterAt(X(24)), 24);
  assert.equal(NS.diameterAt(X(14)), 14);
  assert.equal(NS.diameterAt(X(32)), 32);
  assert.equal(NS.diameterAt(X(26.4)), 26.4);
  assert.equal(NS.diameterAt(-50), 14);
  assert.equal(NS.diameterAt(9999), 32);
});

t('size metadata round-trips in CSV and KML and is not an upload field', () => {
  const mark = { id: 'n1', ts: 1730000008000, lat: -24.9, lon: 152.3, rating: 'high', block: 'B7', variety: 'A16', session: 's1',
    photoCount: 40, estNutsPerTree: 400, estKgHa: 1100, nisG: 6.89, nisDiameterMm: 24, nisBand: '22-24',
    nisShellLowG: 6.28, nisShellHighG: 8.23, nisKernelG: 2.85, nutsPerKg: 145, nisExtrapolated: true, nisBasis: '10% moisture', nisMode: 'band' };
  const back = Y.parseCsv(Y.buildCsv({ marks: [mark] })).marks[0];
  assert.equal(back.nisG, 6.89); assert.equal(back.nisDiameterMm, 24); assert.equal(back.nisBand, '22-24');
  assert.equal(back.nisShellLowG, 6.28); assert.equal(back.nisShellHighG, 8.23); assert.equal(back.nisKernelG, 2.85);
  assert.equal(back.nutsPerKg, 145); assert.equal(back.nisExtrapolated, true);
  const k = Y.parseKml(Y.buildKml({ marks: [mark] }), DOMParser).marks[0];
  assert.equal(k.nisG, 6.89); assert.equal(k.nisDiameterMm, 24); assert.equal(k.nisBand, '22-24');
  assert.equal(k.nutsPerKg, 145); assert.equal(k.nisExtrapolated, true); assert.equal(k.nisBasis, '10% moisture'); assert.equal(k.nisMode, 'band');
  assert.ok(Y.buildKml({ marks: [mark] }).includes('nisDiameterMm'));
});

console.log('\n' + n + ' nut-size checks passed');
