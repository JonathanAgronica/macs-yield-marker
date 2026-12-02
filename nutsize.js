/* Agronica macadamia nut-in-shell size-to-weight index.
   weight_g = a * diameter_mm^3. The primary series is 10% moisture (Australian industry payment basis).
   Coefficients are the official fit in nut_size_weight_index.json (also precached for offline lookup).
   Diameters outside 20–28 mm are extrapolated past the commercial calibration window.
   Pure: no DOM, so Node tests call it directly. The graph is an SVG string. */
(function (root) {
  'use strict';
  var A_10 = 0.0004985444565137446;
  var A_1P5 = 0.0004555228536673809;
  var A_FRESH = 0.0005400578716488754;
  var A_KERNEL_10 = 0.00020627816006792976;
  var A_KERNEL_1P5 = 0.0001884775066610526;
  var A_FRESH_KERNEL = 0.0001800280662246065;
  var A_THIN_1P5 = 0.00041531098174838306;   // A4 / A16 thin shell
  var A_MED_1P5 = 0.0004910814888985271;     // 660 / 741
  var A_THICK_1P5 = 0.0005441074576347872;   // Ikaika
  var SCALE = 1.0944444444444443;            // (1 - 0.015) / (1 - 0.10)
  var A_THIN_10 = A_THIN_1P5 * SCALE;
  var A_THICK_10 = A_THICK_1P5 * SCALE;
  var IMPLIED_KR = 0.41376081385079605;
  var D_MIN = 14, D_MAX = 32, CAL_MIN = 20, CAL_MAX = 28;
  // WMO / AMS round-screen bands. Mid-points match the published index (26+ is read at 27 mm).
  var BANDS = [
    { id: '18-20', label: '18–20 mm', lo: 18, hi: 20, mid: 19 },
    { id: '20-22', label: '20–22 mm', lo: 20, hi: 22, mid: 21 },
    { id: '22-24', label: '22–24 mm', lo: 22, hi: 24, mid: 23 },
    { id: '24-26', label: '24–26 mm', lo: 24, hi: 26, mid: 25 },
    { id: '26+', label: '26+ mm', lo: 26, hi: null, mid: 27 }
  ];
  var index = null;

  function round3(x) { return Math.round(x * 1000) / 1000; }
  function bandById(id) {
    for (var i = 0; i < BANDS.length; i++) if (BANDS[i].id === id || BANDS[i].label === id) return BANDS[i];
    return null;
  }
  function pack(d, nis, low, high, n15, fresh, kernel) {
    return {
      diameterMm: Math.round(d * 100) / 100,
      nisRaw: nis, lowRaw: low, highRaw: high, raw1p5: n15, freshRaw: fresh, kernelRaw: kernel,
      nisG: round3(nis), nisLowG: round3(low), nisHighG: round3(high),
      nis1p5G: round3(n15), freshG: round3(fresh), kernelG: round3(kernel),
      nutsPerKg: nis > 0 ? Math.round(1000 / nis) : null,
      extrapolated: d < CAL_MIN || d > CAL_MAX,
      outOfRange: d < D_MIN || d > D_MAX,
      basis: '10% moisture',
      empty: false
    };
  }
  function fromDiameter(d) {
    d = +d;
    if (!isFinite(d) || d <= 0) return { empty: true, message: 'Enter a nut diameter in millimetres.' };
    var d3 = d * d * d;
    var est = pack(d, A_10 * d3, A_THIN_10 * d3, A_THICK_10 * d3, A_1P5 * d3, A_FRESH * d3, A_KERNEL_10 * d3);
    est.mode = 'diameter';
    return est;
  }
  function fromBand(id) {
    var b = bandById(id);
    if (!b) return { empty: true, message: 'Choose a size band.' };
    var est = fromDiameter(b.mid);
    est.mode = 'band';
    est.band = b.id;
    est.bandLabel = b.label;
    est.bandLo = b.lo;
    est.bandHi = b.hi == null ? D_MAX : b.hi;
    est.bandOpen = b.hi == null;
    return est;
  }
  function fromDistribution(mix, unit) {
    var parts = [], i, b, raw, n;
    for (i = 0; i < BANDS.length; i++) {
      b = BANDS[i];
      raw = mix && (mix[b.id] != null ? mix[b.id] : mix[b.label]);
      n = typeof raw === 'number' ? raw : parseFloat(String(raw == null ? '' : raw).replace(',', '.'));
      if (!(n > 0)) continue;
      parts.push({ band: b, n: n, est: fromDiameter(b.mid) });
    }
    if (!parts.length) return { empty: true, message: 'Enter a count or percent in at least one size band.' };
    var sum = 0;
    for (i = 0; i < parts.length; i++) sum += parts[i].n;
    var meanD = 0, nis = 0, low = 0, high = 0, n15 = 0, fresh = 0, kernel = 0, portionOutside = false;
    for (i = 0; i < parts.length; i++) {
      var f = parts[i].n / sum, e = parts[i].est;
      meanD += f * parts[i].band.mid;
      nis += f * e.nisRaw; low += f * e.lowRaw; high += f * e.highRaw;
      n15 += f * e.raw1p5; fresh += f * e.freshRaw; kernel += f * e.kernelRaw;
      if (e.extrapolated) portionOutside = true;
    }
    var est = pack(meanD, nis, low, high, n15, fresh, kernel);
    est.mode = 'mix';
    est.distribution = true;
    est.unit = unit === 'pct' ? 'pct' : 'count';
    est.total = Math.round(sum * 1000) / 1000;
    est.portionOutside = portionOutside;
    est.parts = parts.map(function (p) { return { band: p.band.id, n: p.n, mid: p.band.mid }; });
    if (est.unit === 'pct' && Math.abs(sum - 100) > 0.5) est.pctNote = 'Percents total ' + (Math.round(sum * 10) / 10) + '. The mean uses the numbers entered.';
    return est;
  }
  // Block TKR, when the grower knows it, replaces the model kernel (the fit implies ~41%, above the ~33% payment standard).
  function applyTkr(est, tkrPct) {
    if (!est || est.empty) return est;
    est.kernelSource = 'model';
    est.impliedKernelRecovery = IMPLIED_KR;
    if (tkrPct == null || tkrPct === '') return est;
    var t = parseFloat(tkrPct);
    if (t > 0 && t <= 1) { est.tkrNote = 'Enter total kernel recovery as a percent, for example 33.'; return est; }
    if (!(t >= 10 && t <= 70)) { est.tkrNote = 'TKR should be a percent between 10 and 70.'; return est; }
    est.kernelG = round3(est.nisRaw * t / 100);
    est.kernelSource = 'tkr';
    est.tkrPct = t;
    return est;
  }
  function appliedGrams(est) {
    if (!est || est.empty || !(est.nisG > 0)) return null;
    return Math.round(est.nisG * 100) / 100;
  }
  function diameterForWeight(g) {
    g = +g;
    if (!(g > 0)) return null;
    return Math.round(Math.pow(g / A_10, 1 / 3) * 10) / 10;
  }

  // ---- graph (SVG, dark field colours) ----
  var GW = 360, GH = 228;
  var PAD = { l: 36, r: 10, t: 12, b: 28 };
  var X0 = 14, X1 = 32, Y0 = 0, Y1 = 20;
  function X(d) { return PAD.l + (d - X0) / (X1 - X0) * (GW - PAD.l - PAD.r); }
  function Y(g) { return PAD.t + (1 - (g - Y0) / (Y1 - Y0)) * (GH - PAD.t - PAD.b); }
  function poly(a) {
    var pts = [], n = 48, i, d;
    for (i = 0; i <= n; i++) { d = X0 + (X1 - X0) * i / n; pts.push(X(d).toFixed(2) + ',' + Y(a * d * d * d).toFixed(2)); }
    return pts.join(' ');
  }
  function bandPoly() {
    var top = [], bot = [], n = 48, i, d, d3;
    for (i = 0; i <= n; i++) {
      d = X0 + (X1 - X0) * i / n; d3 = d * d * d;
      top.push(X(d).toFixed(2) + ',' + Y(A_THICK_10 * d3).toFixed(2));
      bot.push(X(d).toFixed(2) + ',' + Y(A_THIN_10 * d3).toFixed(2));
    }
    return top.concat(bot.reverse()).join(' ');
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function diameterAt(svgX) {
    var plot = GW - PAD.l - PAD.r;
    var x = Math.max(PAD.l, Math.min(GW - PAD.r, +svgX || 0));
    var d = X0 + (x - PAD.l) / plot * (X1 - X0);
    d = Math.round(d * 10) / 10;
    if (d < X0) d = X0;
    if (d > X1) d = X1;
    return d;
  }
  function graphSvg(o) {
    o = o || {};
    var parts = [];
    var label = 'Macadamia nut-in-shell size-to-weight graph, 10% moisture';
    if (o.diameter != null && o.weight != null) label += '. Selected ' + o.diameter + ' mm, ' + round3(o.weight) + ' g';
    if (o.extrapolated) label += '. Extrapolated outside 20 to 28 mm';
    parts.push('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + GW + ' ' + GH + '" role="img" aria-label="' + esc(label) + '" preserveAspectRatio="xMidYMid meet">');
    parts.push('<title>' + esc(label) + '</title>');
    parts.push('<rect width="' + GW + '" height="' + GH + '" rx="10" fill="#101010"/>');
    var plotH = GH - PAD.t - PAD.b, plotW = GW - PAD.l - PAD.r;
    parts.push('<rect class="nut-cal" x="' + X(20).toFixed(2) + '" y="' + PAD.t + '" width="' + (X(28) - X(20)).toFixed(2) + '" height="' + plotH + '" fill="#ffb40014"/>');
    var gy, gx, tick;
    for (gy = 0; gy <= 20; gy += 5) {
      parts.push('<line x1="' + PAD.l + '" y1="' + Y(gy).toFixed(2) + '" x2="' + (GW - PAD.r) + '" y2="' + Y(gy).toFixed(2) + '" stroke="#ffffff18" stroke-width="1"/>');
      parts.push('<text x="' + (PAD.l - 4) + '" y="' + (Y(gy) + 3).toFixed(2) + '" text-anchor="end" fill="#ffffff99" font-size="10" font-family="system-ui,sans-serif">' + gy + '</text>');
    }
    for (tick = 0; tick < [14, 18, 22, 26, 30].length; tick++) {
      gx = [14, 18, 22, 26, 30][tick];
      parts.push('<line x1="' + X(gx).toFixed(2) + '" y1="' + PAD.t + '" x2="' + X(gx).toFixed(2) + '" y2="' + (GH - PAD.b) + '" stroke="#ffffff10" stroke-width="1"/>');
      parts.push('<text x="' + X(gx).toFixed(2) + '" y="' + (GH - 12) + '" text-anchor="middle" fill="#ffffff99" font-size="10" font-family="system-ui,sans-serif">' + gx + '</text>');
    }
    parts.push('<line x1="' + PAD.l + '" y1="' + (GH - PAD.b) + '" x2="' + (GW - PAD.r) + '" y2="' + (GH - PAD.b) + '" stroke="#ffffff55" stroke-width="1"/>');
    parts.push('<line x1="' + PAD.l + '" y1="' + PAD.t + '" x2="' + PAD.l + '" y2="' + (GH - PAD.b) + '" stroke="#ffffff55" stroke-width="1"/>');
    parts.push('<text x="' + (PAD.l + plotW) + '" y="' + (GH - 1) + '" text-anchor="end" fill="#ffffff66" font-size="9" font-family="system-ui,sans-serif">diameter mm</text>');
    parts.push('<polygon class="nut-band" points="' + bandPoly() + '" fill="#ffb40038" stroke="#e0a03088" stroke-width="1" vector-effect="non-scaling-stroke"/>');
    if (o.showFresh) parts.push('<polyline class="nut-curve-fresh" points="' + poly(A_FRESH) + '" fill="none" stroke="#9be59b" stroke-width="1.5" stroke-dasharray="2 3" vector-effect="non-scaling-stroke"/>');
    if (o.show15) parts.push('<polyline class="nut-curve-15" points="' + poly(A_1P5) + '" fill="none" stroke="#8eb6ff" stroke-width="1.6" stroke-dasharray="5 3" vector-effect="non-scaling-stroke"/>');
    parts.push('<polyline class="nut-curve-10" points="' + poly(A_10) + '" fill="none" stroke="#ffb400" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>');
    if (o.showPoints && index && index.measured_points) {
      index.measured_points.forEach(function (p) {
        var d = +p.diameter_mm, g = +p.nis_weight_g;
        if (!(d >= X0 && d <= X1) || !(g > 0)) return;
        var col = /fresh/.test(p.series) ? '#9be59b' : /wild/.test(p.series) ? '#d7b0ff' : '#8eb6ff';
        parts.push('<circle class="nut-point" cx="' + X(d).toFixed(2) + '" cy="' + Y(Math.max(Y0, Math.min(Y1, g))).toFixed(2) + '" r="2.3" fill="' + col + '"><title>' + esc((p.variety || 'Measured') + ', ' + d + ' mm, ' + g + ' g') + '</title></circle>');
      });
    }
    if (o.bandLo != null && o.bandHi != null) {
      var x1 = X(o.bandLo), x2 = X(o.bandHi);
      parts.push('<line class="nut-bracket" x1="' + x1.toFixed(2) + '" y1="' + (GH - PAD.b + 3) + '" x2="' + x2.toFixed(2) + '" y2="' + (GH - PAD.b + 3) + '" stroke="#ffb400" stroke-width="2" stroke-linecap="round"/>');
    }
    if (o.diameter != null && o.weight != null && isFinite(+o.diameter) && isFinite(+o.weight)) {
      var cx = Math.max(PAD.l, Math.min(GW - PAD.r, X(+o.diameter)));
      var cy = Math.max(PAD.t, Math.min(GH - PAD.b, Y(+o.weight)));
      parts.push('<line class="nut-cross" x1="' + cx.toFixed(2) + '" y1="' + PAD.t + '" x2="' + cx.toFixed(2) + '" y2="' + (GH - PAD.b) + '" stroke="#ffffff88" stroke-width="1" stroke-dasharray="3 3"/>');
      parts.push('<line class="nut-cross" x1="' + PAD.l + '" y1="' + cy.toFixed(2) + '" x2="' + (GW - PAD.r) + '" y2="' + cy.toFixed(2) + '" stroke="#ffffff88" stroke-width="1" stroke-dasharray="3 3"/>');
      parts.push('<circle cx="' + cx.toFixed(2) + '" cy="' + cy.toFixed(2) + '" r="6.5" fill="none" stroke="#ffffff" stroke-width="2"/>');
      parts.push('<circle class="nut-dot" cx="' + cx.toFixed(2) + '" cy="' + cy.toFixed(2) + '" r="3.6" fill="#ffb400" stroke="#1a1a1a" stroke-width="1" data-diameter="' + (+o.diameter) + '" data-weight="' + round3(+o.weight) + '"/>');
    }
    parts.push('</svg>');
    return parts.join('');
  }

  function attachIndex(j) { index = j || null; return index; }
  function loadIndex(url) {
    if (index) return Promise.resolve(index);
    if (typeof fetch !== 'function') return Promise.reject(new Error('no fetch'));
    return fetch(url || 'nut_size_weight_index.json').then(function (r) {
      if (!r.ok) throw new Error('index ' + r.status);
      return r.json();
    }).then(attachIndex);
  }
  function lookup(series, diameter) {
    if (!index || !index.index) return null;
    var d = Math.round(+diameter), rows = index.index, i;
    for (i = 0; i < rows.length; i++) if (rows[i].series === series && rows[i].diameter_mm === d) return rows[i];
    return null;
  }

  var api = {
    A_10: A_10, A_1P5: A_1P5, A_FRESH: A_FRESH, A_KERNEL_10: A_KERNEL_10, A_KERNEL_1P5: A_KERNEL_1P5, A_FRESH_KERNEL: A_FRESH_KERNEL,
    A_THIN_1P5: A_THIN_1P5, A_MED_1P5: A_MED_1P5, A_THICK_1P5: A_THICK_1P5, A_THIN_10: A_THIN_10, A_THICK_10: A_THICK_10,
    SCALE_1P5_TO_10: SCALE, IMPLIED_KR: IMPLIED_KR,
    D_MIN: D_MIN, D_MAX: D_MAX, CAL_MIN: CAL_MIN, CAL_MAX: CAL_MAX,
    MODEL: 'weight_g = a * d^3', BANDS: BANDS,
    fromDiameter: fromDiameter, fromBand: fromBand, fromDistribution: fromDistribution, applyTkr: applyTkr,
    appliedGrams: appliedGrams, diameterForWeight: diameterForWeight, round3: round3,
    graphSvg: graphSvg, diameterAt: diameterAt, GW: GW,
    attachIndex: attachIndex, loadIndex: loadIndex, lookup: lookup,
    indexLoaded: function () { return !!index; }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.NutSize = api;
})(typeof self !== 'undefined' ? self : this);
