/* Zine geometry core. Pure functions, no DOM. All lengths in cm unless noted. */
(function (root) {
  'use strict';

  var PT_PER_CM = 72 / 2.54;
  /* A frame preset is 'fill page' or '<orientation> <ratio>'; a ratio is long side : short side, except the legacy '1:2'. */
  var ORIENTS = ['portrait', 'landscape'];
  var RATIOS = ['1:1', '4:3', '3:2', '1:2', '65:24'];
  var combos = function (orients) {
    var out = ['fill page'];
    orients.forEach(function (o) { RATIOS.forEach(function (r) { out.push(o + ' ' + r); }); });
    return out;
  };
  var PRESETS = combos(ORIENTS);
  var SPREAD_PRESETS = combos(['landscape']);
  var RATIO = {};  // preset -> width / height
  PRESETS.forEach(function (p) {
    if (p === 'fill page') return;
    var a = p.split(' '), n = a[1].split(':'), r = Math.max(+n[0], +n[1]) / Math.min(+n[0], +n[1]);
    RATIO[p] = a[0] === 'portrait' ? 1 / r : r;
  });
  var FONTS = [
    { id: 'inter', name: 'Inter' },
    { id: 'dm-sans', name: 'DM Sans' },
    { id: 'space-grotesk', name: 'Space Grotesk' },
    { id: 'work-sans', name: 'Work Sans' },
    { id: 'archivo', name: 'Archivo' },
    { id: 'ibm-plex-mono', name: 'IBM Plex Mono' },
    { id: 'eb-garamond', name: 'EB Garamond' },
    { id: 'cormorant-garamond', name: 'Cormorant Garamond' },
    { id: 'playfair-display', name: 'Playfair Display' },
    { id: 'libre-baskerville', name: 'Libre Baskerville' }
  ];
  var DIN = [['A4', 29.7, 21], ['A3', 42, 29.7], ['A2', 59.4, 42], ['A1', 84.1, 59.4], ['A0', 118.9, 84.1]];
  var SLUG = 2; // cm of free paper around the trimmed sheet, for marks and page numbers
  var GAP = 0.4; // default cm between pictures that share a page

  var clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };
  var round1 = function (v) { return Math.round(v * 10) / 10; };

  function defaultSettings() {
    return {
      w: 15, h: 20, pages: 16, margin: 1, bleed: 0.3, thickness: 0, gap: GAP,
      paper: 'auto', holes: 'auto',
      fontBody: 'inter', fontTitle: 'inter', titleBold: true,
      bodySize: 8, titleSize: 22,
      spreadOn: true, spreadPreset: 'landscape 1:2',
      wrapOn: false, wrapPreset: 'fill page'
    };
  }

  function ownGap(o) { return !!o && o.gap != null && !isNaN(+o.gap); }  // o (settings or page overrides) has a gap of its own

  function normalizeSettings(s) {
    var d = defaultSettings(), o = {}, k;
    for (k in d) o[k] = (s && s[k] !== undefined) ? s[k] : d[k];
    o.w = clamp(Math.round(+o.w * 2) / 2, 8, 30);
    o.h = clamp(Math.round(+o.h * 2) / 2, 8, 30);
    o.pages = clamp(Math.round(+o.pages / 4) * 4, 4, 64);
    o.margin = clamp(+o.margin, 0.5, 3);
    o.gap = ownGap(o) ? clamp(+o.gap, 0, 3) : GAP;
    o.bleed = clamp(+o.bleed, 0, 0.5);
    o.thickness = clamp(+o.thickness, 0, 0.5);
    o.bodySize = clamp(+o.bodySize, 6, 14);
    o.titleSize = clamp(+o.titleSize, 12, 48);
    o.titleBold = !!o.titleBold;
    o.spreadOn = !!o.spreadOn;
    if (SPREAD_PRESETS.indexOf(o.spreadPreset) < 0) o.spreadPreset = 'landscape 1:2';
    o.wrapOn = !!o.wrapOn;
    if (SPREAD_PRESETS.indexOf(o.wrapPreset) < 0) o.wrapPreset = 'fill page';
    if (!FONTS.some(function (f) { return f.id === o.fontBody; })) o.fontBody = 'inter';
    if (!FONTS.some(function (f) { return f.id === o.fontTitle; })) o.fontTitle = 'inter';
    return o;
  }

  function newId() {
    return 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  function defaultProject(name) {
    return {
      v: 1, id: newId(), name: name || 'Untitled zine',
      title: '', byline: '',
      s: defaultSettings(),
      pages: {},                 // "n" -> overrides of pageDefaults
      spread: { photo: null, crop: { cx: 0.5, cy: 0.5, z: 1 } },
      wrap: { photo: null, crop: { cx: 0.5, cy: 0.5, z: 1 } },   // one picture across back (left) and front (right) cover
      photos: {}                 // photoId -> { w, h, name }
    };
  }

  function pageDefaults(n, N) {
    var text = (n === 2 || n === N - 1 || n === N);
    return { kind: text ? 'text' : 'photo', preset: 'portrait 4:3', photo: null,
      crop: { cx: 0.5, cy: 0.5, z: 1 }, caption: '', text: '',
      count: 1, dir: 'row',      // up to 4 pictures, side by side ('row') or stacked ('column')
      lines: null,               // pictures per line for two lines, e.g. [1, 2]: each line runs along dir, the lines sit across it
      gap: null,                 // cm between them; null: the zine's gap s.gap
      fit: 'match',              // 'match': framed pictures share one height (side by side) or width (stacked); 'equal': equal parts
      native: false,             // frame takes the photo's own aspect ratio instead of the preset's (preset is kept to switch back)
      pics: [] };                // pictures 2 to 4: [{ photo, crop, preset, native }]
  }

  function normCrop(c) {
    c = c || {};
    return { cx: c.cx != null ? c.cx : 0.5, cy: c.cy != null ? c.cy : 0.5, z: c.z || 1 };
  }

  function getPage(proj, n) {
    var d = pageDefaults(n, proj.s.pages), o = (proj.pages && proj.pages[n]) || {};
    var r = {}, k;
    for (k in d) r[k] = o[k] !== undefined ? o[k] : d[k];
    r.crop = normCrop(o.crop);
    r.count = clamp(Math.round(+r.count) || 1, 1, 4);
    r.dir = r.dir === 'column' ? 'column' : 'row';
    var ln = r.lines, sum = 0;
    if (ln && ln.length === 2) ln.forEach(function (c) { sum += c >= 1 && c % 1 === 0 ? c : 99; });
    r.lines = sum === r.count ? ln.slice() : [r.count];
    r.fit = r.fit === 'equal' ? 'equal' : 'match';
    r.gap = clamp(ownGap(o) ? +o.gap : ownGap(proj.s) ? +proj.s.gap : GAP, 0, 3);
    if (PRESETS.indexOf(r.preset) < 0) r.preset = d.preset;
    r.native = !!r.native;
    var pics = o.pics || [];
    r.pics = [0, 1, 2].map(function (i) {
      var q = pics[i] || {};
      return { photo: q.photo || null, crop: normCrop(q.crop), preset: PRESETS.indexOf(q.preset) < 0 ? r.preset : q.preset, native: !!q.native };
    });
    return r;
  }

  function spreadInfo(proj) {
    var N = proj.s.pages;
    var on = !!proj.s.spreadOn && N >= 8;
    return { on: on, left: N / 2, right: N / 2 + 1 };
  }

  function wrapInfo(proj) {
    return { on: !!proj.s.wrapOn, left: proj.s.pages, right: 1 };
  }

  function pageRole(proj, n) {
    var sp = spreadInfo(proj), wr = wrapInfo(proj);
    if (sp.on && n === sp.left) return 'spread-l';
    if (sp.on && n === sp.right) return 'spread-r';
    if (wr.on && n === wr.left) return 'wrap-l';
    if (wr.on && n === wr.right) return 'wrap-r';
    if (n === 1) return 'cover';
    return getPage(proj, n).kind;
  }

  /* 'spread' or 'wrap' when page n is half of a two-page picture, else null */
  function wideAt(proj, n) {
    var r = pageRole(proj, n);
    return r === 'spread-l' || r === 'spread-r' ? 'spread' : r === 'wrap-l' || r === 'wrap-r' ? 'wrap' : null;
  }

  /* width / height of the photo itself, or null */
  function photoRatio(proj, id) {
    var m = id && proj.photos && proj.photos[id];
    return m && m.w > 0 && m.h > 0 ? m.w / m.h : null;
  }
  /* width / height of a framed picture {photo, preset, native}: the photo's own when native, else the preset's */
  function frameRatio(proj, q, dflt) {
    return (q.native && photoRatio(proj, q.photo)) || RATIO[q.preset] || dflt;
  }

  /* Elements are in page-local cm, origin top-left of the trimmed page. */
  function layoutPage(proj, n, opt) {
    opt = opt || {};
    var s = proj.s, W = s.w, H = s.h, m = s.margin, N = s.pages;
    var bleed = opt.bleed == null ? s.bleed : opt.bleed;
    var creep = opt.creep || 0;
    var side = (n % 2 === 0) ? 'left' : 'right';
    var dx = side === 'left' ? creep : -creep;
    var role = pageRole(proj, n);
    var out = { n: n, side: side, role: role, w: W, h: H, els: [] };
    if (wideAt(proj, n)) return out;
    var pg = getPage(proj, n), cover = (n === 1);
    if (cover || pg.kind === 'photo') {
      var k = pg.count, row = pg.dir === 'row', g = pg.gap, i, lines = pg.lines, G = lines.length;
      var at = []; // [line, place in line, pictures in line] for each picture
      lines.forEach(function (c, j) { for (var q = 0; q < c; q++) at.push([j, q, c]); });
      var pics = [pg].concat(pg.pics.slice(0, k - 1));
      var isFill = pics.map(function (q) { return q.preset === 'fill page'; });
      var fill = isFill.indexOf(true) >= 0, cells = [];
      var rW = Math.max(1, W - 2 * m), rH = Math.max(1, H - 2 * m - (cover ? 3.75 : 1.75));
      if (fill || pg.fit === 'equal') {
        // equal parts: filled pictures take their part of the trimmed page, framed ones their part of the area inside the margins
        for (i = 0; i < k; i++) {
          var j = at[i][0], q = at[i][1], c = at[i][2];
          var ix = row ? q : j, iy = row ? j : q, nx = row ? c : G, ny = row ? G : c;
          var cw = (W - (nx - 1) * g) / nx, ch = (H - (ny - 1) * g) / ny;
          var pw = Math.max(0.5, (rW - (nx - 1) * g) / nx), ph = Math.max(0.5, (rH - (ny - 1) * g) / ny);
          var x0 = ix * (cw + g), y0 = iy * (ch + g), x1 = x0 + cw, y1 = y0 + ch;
          var eL = ix === 0, eR = ix === nx - 1, eT = iy === 0, eB = iy === ny - 1;
          if (isFill[i]) { // run into the bleed on the outer edges, never across the spine
            if (eL && side === 'left') x0 = -bleed;
            if (eR && side === 'right') x1 = W + bleed;
            if (eT) y0 = -bleed;
            if (eB) y1 = H + bleed;
            cells.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
          } else {
            var px0 = m + ix * (pw + g), py0 = m + iy * (ph + g), px1 = px0 + pw, py1 = py0 + ph;
            // next to a filled picture, stay out of its part
            if (fill) { px0 = Math.max(px0, x0); py0 = Math.max(py0, y0); px1 = Math.min(px1, x1); py1 = Math.min(py1, y1); }
            x0 = px0; y0 = py0;
            var r = frameRatio(proj, pics[i], 0.75), bw = Math.max(0.5, px1 - px0), bh = Math.max(0.5, py1 - py0);
            var w = Math.min(bw, bh * r), h = w / r;
            cells.push({ x: x0 + (bw - w) / 2 + dx, y: y0 + (bh - h) / 2, w: w, h: h });
          }
        }
      } else if (G > 1) {
        // two packed lines of one length L along dir; the pictures of line j share their size across it, cc[j]
        var fs = pics.map(function (q) { var r = frameRatio(proj, q, 0.75); return row ? r : 1 / r; });
        var aR = row ? rW : rH, cR = row ? rH : rW, S = [0, 0], A = [0, 0], inv = 0, off = 0, cc = [];
        at.forEach(function (t, i) { S[t[0]] += fs[i]; });
        lines.forEach(function (c, j) { A[j] = (c - 1) * g; inv += 1 / S[j]; off += A[j] / S[j]; });
        var L = Math.min(aR, (Math.max(0.5, cR - (G - 1) * g) + off) / inv), T = (G - 1) * g;
        lines.forEach(function (c, j) { cc[j] = Math.max(0.1, (L - A[j]) / S[j]); T += cc[j]; });
        var a0 = (aR - L) / 2, pos = (cR - T) / 2, ap = a0;
        at.forEach(function (t, i) {
          var j = t[0], len = cc[j] * fs[i];
          if (t[1] === 0) { ap = a0 + (L - A[j] - cc[j] * S[j]) / 2; if (j) pos += cc[j - 1] + g; }
          cells.push(row ? { x: m + ap + dx, y: m + pos, w: len, h: cc[j] } : { x: m + pos + dx, y: m + ap, w: cc[j], h: len });
          ap += len + g;
        });
      } else {
        // packed group: same height side by side, same width stacked
        var rs = pics.map(function (q) { return frameRatio(proj, q, 0.75); }), sum = 0;
        rs.forEach(function (r) { sum += row ? r : 1 / r; });
        var cross = row ? Math.min(rH, Math.max(0.5, rW - (k - 1) * g) / sum) : Math.min(rW, Math.max(0.5, rH - (k - 1) * g) / sum);
        var sizes = rs.map(function (r) { return row ? { w: cross * r, h: cross } : { w: cross, h: cross / r }; });
        var gw = row ? (k - 1) * g : cross, gh = row ? cross : (k - 1) * g;
        sizes.forEach(function (z) { if (row) gw += z.w; else gh += z.h; });
        var cx = m + (rW - gw) / 2 + dx, cy = m + (rH - gh) / 2;
        sizes.forEach(function (z) {
          cells.push({ x: row ? cx : cx + (gw - z.w) / 2, y: row ? cy + (gh - z.h) / 2 : cy, w: z.w, h: z.h });
          if (row) cx += z.w + g; else cy += z.h + g;
        });
      }
      var light = false, fr = null;
      cells.forEach(function (c, i) {
        var pic = pics[i];
        if (pic.photo && isFill[i]) light = true;
        out.els.push({ type: 'photo', slot: i ? n + ':' + i : n, n: n, fill: isFill[i], photo: pic.photo, crop: pic.crop,
          x: c.x, y: c.y, w: c.w, h: c.h });
        if (isFill[i]) return;
        // bounds of the framed pictures, for the caption
        if (!fr) fr = { x: c.x, y: c.y, r: c.x + c.w, b: c.y + c.h };
        else { fr.x = Math.min(fr.x, c.x); fr.y = Math.min(fr.y, c.y); fr.r = Math.max(fr.r, c.x + c.w); fr.b = Math.max(fr.b, c.y + c.h); }
      });
      if (cover) {
        var tx = fill || !fr ? m + dx : fr.x;
        out.els.push({ type: 'text', field: 'title', text: proj.title || '', ph: 'Title', x: tx, y: H - m - 1.3, w: W - 2 * m,
          size: s.titleSize, font: 'title', bold: s.titleBold, lineH: 1.15, anchor: 'bottom', color: light ? '#ffffff' : '#111111' });
        out.els.push({ type: 'text', field: 'byline', text: proj.byline || '', ph: 'Name — year', x: tx, y: H - m, w: W - 2 * m,
          size: 8, font: 'body', bold: false, lineH: 1.4, anchor: 'bottom', color: light ? '#ffffff' : '#111111' });
      } else if (fr) {
        out.els.push({ type: 'text', field: 'caption', text: pg.caption || '', ph: 'Caption', x: fr.x, y: fr.b + 0.3, w: fr.r - fr.x,
          size: 7, font: 'body', bold: false, lineH: 1.4, anchor: 'top', color: '#111111' });
      }
    } else if (pg.kind === 'text') {
      out.els.push({ type: 'text', field: 'text', text: pg.text || '', ph: 'Text', x: m + dx, y: H - m, w: Math.min(8, W - 2 * m),
        size: s.bodySize, font: 'body', bold: false, lineH: 1.6, anchor: 'bottom', color: '#111111' });
    }
    return out;
  }

  /* Two-page picture in spread-local cm (width 2W): the middle spread, or with key 'wrap'
     the back cover (left half) and front cover (right half) with the title on the front. */
  function layoutSpread(proj, opt, key) {
    opt = opt || {};
    key = key || 'spread';
    var s = proj.s, W = s.w, H = s.h, m = s.margin, wrap = key === 'wrap';
    var bleed = opt.bleed == null ? s.bleed : opt.bleed;
    var preset = wrap ? s.wrapPreset : s.spreadPreset, data = proj[key] || { photo: null, crop: { cx: 0.5, cy: 0.5, z: 1 } };
    var fill = preset === 'fill page', fr;
    if (fill) fr = { x: -bleed, y: -bleed, w: 2 * W + 2 * bleed, h: H + 2 * bleed };
    else {
      var r = frameRatio(proj, { photo: data.photo, preset: preset, native: data.native }, 2), rH = Math.max(1, H - 2 * m - (wrap ? 3.75 : 0));
      var w = Math.min(2 * W - 2 * m, rH * r), h = w / r;
      fr = { x: W - w / 2, y: m + (rH - h) / 2, w: w, h: h };
    }
    var els = [{ type: 'photo', slot: key, fill: fill, photo: data.photo,
      crop: data.crop, x: fr.x, y: fr.y, w: fr.w, h: fr.h }];
    if (wrap) {
      var col = fill && data.photo ? '#ffffff' : '#111111';
      els.push({ type: 'text', field: 'title', text: proj.title || '', ph: 'Title', x: W + m, y: H - m - 1.3, w: W - 2 * m,
        size: s.titleSize, font: 'title', bold: s.titleBold, lineH: 1.15, anchor: 'bottom', color: col });
      els.push({ type: 'text', field: 'byline', text: proj.byline || '', ph: 'Name — year', x: W + m, y: H - m, w: W - 2 * m,
        size: 8, font: 'body', bold: false, lineH: 1.4, anchor: 'bottom', color: col });
    }
    return { w: 2 * W, h: H, els: els };
  }

  function imposition(proj) {
    var N = proj.s.pages, sheets = [], i;
    for (i = 0; i < N / 4; i++) {
      sheets.push({
        i: i, shift: i * proj.s.thickness / 10,
        front: { l: N - 2 * i, r: 2 * i + 1 },
        back: { l: 2 * i + 2, r: N - 2 * i - 1 }
      });
    }
    return sheets;
  }

  function sheetGeo(proj) {
    var W = proj.s.w, H = proj.s.h, need = [2 * W + 2 * SLUG, H + 2 * SLUG];
    var list = DIN, i, hit = null;
    if (proj.s.paper && proj.s.paper !== 'auto') {
      list = DIN.filter(function (d) { return d[0] === proj.s.paper; });
    }
    for (i = 0; i < list.length && !hit; i++) {
      var d = list[i];
      if (need[0] <= d[1] && need[1] <= d[2]) hit = { name: d[0], w: d[1], h: d[2], orient: 'landscape', fits: true };
      else if (need[0] <= d[2] && need[1] <= d[1]) hit = { name: d[0], w: d[2], h: d[1], orient: 'portrait', fits: true };
    }
    if (!hit && list.length) { // forced size that is too small: show it anyway, flagged
      var f = list[0];
      hit = { name: f[0], w: f[1], h: f[2], orient: 'landscape', fits: false };
    }
    if (!hit) hit = { name: 'LARGER THAN A0', w: need[0], h: need[1], orient: 'landscape', fits: false };
    return { paper: hit, W: W, H: H, MX: (hit.w - 2 * W) / 2, MT: (hit.h - H) / 2, slug: SLUG };
  }

  function jigInfo(proj) {
    var H = proj.s.h, jm = Math.min(2, H / 8), n;
    if (proj.s.holes !== 'auto' && +proj.s.holes >= 2) n = Math.round(+proj.s.holes);
    else {
      n = Math.max(1, Math.round((H - 2 * jm) / 4.5)) + 1;
      if (n % 2 === 0) n += 1;
      n = Math.max(3, n);
    }
    var holes = [], k;
    for (k = 0; k < n; k++) holes.push({ k: k + 1, d: jm + k * (H - 2 * jm) / (n - 1) });
    return { n: n, jm: jm, holes: holes, width: 4, length: H };
  }

  function sheetLabel(proj, sh, side, geo) {
    var f = side === 'front' ? sh.front : sh.back;
    return 'SHEET ' + (sh.i + 1) + ' ' + side.toUpperCase() + ' · PP. ' + f.l + ' | ' + f.r +
      ' · TRIM ' + round1(2 * proj.s.w) + ' × ' + round1(proj.s.h) + ' CM · ' + geo.paper.name + ' ' + geo.paper.orient.toUpperCase() +
      ' · FLIP LEFT TO RIGHT (' + (geo.paper.orient === 'landscape' ? 'SHORT' : 'LONG') + ' EDGE)' +
      (geo.paper.fits ? '' : ' · DOES NOT FIT THIS PAPER');
  }

  function cropRegion(iw, ih, crop, fa) {
    var z = Math.max(1, crop.z || 1);
    var rw = Math.min(iw, ih * fa), rh = rw / fa;
    rw /= z; rh /= z;
    var cx = clamp((crop.cx == null ? 0.5 : crop.cx) * iw, rw / 2, iw - rw / 2);
    var cy = clamp((crop.cy == null ? 0.5 : crop.cy) * ih, rh / 2, ih - rh / 2);
    return { sx: cx - rw / 2, sy: cy - rh / 2, sw: rw, sh: rh };
  }

  function wrapText(text, maxW, measure) {
    var out = [], paras = String(text || '').split('\n'), p, words, line, i, t;
    for (p = 0; p < paras.length; p++) {
      words = paras[p].split(/\s+/).filter(Boolean);
      if (!words.length) { out.push(''); continue; }
      line = words[0];
      for (i = 1; i < words.length; i++) {
        t = line + ' ' + words[i];
        if (measure(t) <= maxW) line = t; else { out.push(line); line = words[i]; }
      }
      out.push(line);
    }
    return out;
  }

  /* Pages that can move: all but the cover and the halves of two-page pictures, which stay put. */
  function movablePages(proj) {
    var out = [], n;
    for (n = 2; n <= proj.s.pages; n++) if (!wideAt(proj, n)) out.push(n);
    return out;
  }
  /* Move page a to position b among the movable pages; the ones between shift by one. Its kind is stored, since the default depends on n. */
  function movePage(proj, a, b) {
    var list = movablePages(proj), i = list.indexOf(a), j = list.indexOf(b);
    if (i < 0 || j < 0 || i === j) return false;
    var data = list.map(function (n) {
      var o = {}, src = proj.pages[n] || {}, k;
      for (k in src) o[k] = src[k];
      o.kind = getPage(proj, n).kind;
      return o;
    });
    data.splice(j, 0, data.splice(i, 1)[0]);
    list.forEach(function (n, x) { proj.pages[n] = data[x]; });
    return true;
  }

  /* Before page n drops to c pictures: take out up to k - c empty frames, last ones first, and close up the rest in order,
     so photos are dropped only when there are more than c. A picture moves whole (photo, crop, frame). Returns true if anything moved. */
  function packPics(proj, n, c) {
    var pg = getPage(proj, n), k = pg.count, i, drop = k - c;
    if (c >= k) return false;
    var all = [pg].concat(pg.pics.slice(0, k - 1)), out = all.slice(), gone = [];
    for (i = k - 1; i >= 0 && gone.length < drop; i--) if (!out[i].photo) gone.unshift(out.splice(i, 1)[0]);
    out = out.concat(gone);
    if (out.every(function (q, i) { return q === all[i]; })) return false;
    var raw = proj.pages[n] = proj.pages[n] || {};
    raw.pics = raw.pics || [];
    out.map(function (q) { return { photo: q.photo, crop: q.crop, preset: q.preset, native: q.native }; }).forEach(function (q, i) {
      var o = i ? (raw.pics[i - 1] = raw.pics[i - 1] || {}) : raw;
      o.photo = q.photo; o.crop = q.crop; o.preset = q.preset; o.native = q.native;
    });
    return true;
  }

  function photoPages(proj) { // reading-order list of slots that take a picture
    var N = proj.s.pages, list = [], n;
    for (n = 1; n <= N; n++) {
      var role = pageRole(proj, n);
      if (role === 'spread-l') list.push('spread');
      else if (role === 'wrap-r') list.push('wrap');
      else if (role === 'spread-r' || role === 'wrap-l') continue;
      else if (role === 'cover' || role === 'photo') {
        list.push(n);
        for (var i = 1; i < getPage(proj, n).count; i++) list.push(n + ':' + i);
      }
    }
    return list;
  }

  /* photoId -> slots that hold it, across all stored data (hidden pages included) */
  function photoRefs(proj) {
    var refs = {}, add = function (id, slot) { if (id) (refs[id] = refs[id] || []).push(slot); };
    Object.keys(proj.pages || {}).forEach(function (k) {
      var pg = proj.pages[k], n = +k; if (!pg || isKeep(k)) return;
      add(pg.photo, n);
      (pg.pics || []).forEach(function (q, i) { if (q) add(q.photo, n + ':' + (i + 1)); });
    });
    if (proj.spread) add(proj.spread.photo, 'spread');
    if (proj.wrap) add(proj.wrap.photo, 'wrap');
    return refs;
  }

  /* photos no slot holds, oldest first */
  function unplacedPhotos(proj) {
    var refs = photoRefs(proj);
    return Object.keys(proj.photos || {}).filter(function (id) { return !refs[id]; });
  }

  /* Older app copies delete, on leaving the editor, every photo their gcPhotos can't see. The oldest one only looks at
     pages[k].photo (any key) and spread.photo, so saved data gets a stub page 'keep:<id>' {photo} for every other photo.
     Stubs exist only in stored data: withKeep adds them on save, stripKeep removes them on open. */
  var KEEP = 'keep:';
  function isKeep(k) { return String(k).indexOf(KEEP) === 0; }
  function withKeep(proj) {
    var out = {}, pages = {}, seen = {};
    Object.keys(proj).forEach(function (k) { out[k] = proj[k]; });
    Object.keys(proj.pages || {}).forEach(function (k) {
      var pg = proj.pages[k]; if (isKeep(k)) return;
      pages[k] = pg; if (pg && pg.photo) seen[pg.photo] = 1;
    });
    if (proj.spread && proj.spread.photo) seen[proj.spread.photo] = 1;
    Object.keys(proj.photos || {}).forEach(function (id) { if (!seen[id]) pages[KEEP + id] = { photo: id }; });
    out.pages = pages;
    return out;
  }
  function stripKeep(proj) {
    Object.keys(proj.pages || {}).forEach(function (k) { if (isKeep(k)) delete proj.pages[k]; });
    return proj;
  }

  var api = {
    PT_PER_CM: PT_PER_CM, GAP: GAP, ORIENTS: ORIENTS, RATIOS: RATIOS, PRESETS: PRESETS, SPREAD_PRESETS: SPREAD_PRESETS, RATIO: RATIO, FONTS: FONTS, DIN: DIN, SLUG: SLUG,
    clamp: clamp, round1: round1, defaultSettings: defaultSettings, normalizeSettings: normalizeSettings,
    defaultProject: defaultProject, newId: newId, pageDefaults: pageDefaults, getPage: getPage, ownGap: ownGap, spreadInfo: spreadInfo,
    wrapInfo: wrapInfo, wideAt: wideAt, pageRole: pageRole, layoutPage: layoutPage, layoutSpread: layoutSpread, imposition: imposition, sheetGeo: sheetGeo,
    jigInfo: jigInfo, movablePages: movablePages, movePage: movePage, packPics: packPics, sheetLabel: sheetLabel, cropRegion: cropRegion, wrapText: wrapText, photoPages: photoPages,
    photoRatio: photoRatio, frameRatio: frameRatio, photoRefs: photoRefs, unplacedPhotos: unplacedPhotos, withKeep: withKeep, stripKeep: stripKeep
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ZL = api;
})(typeof self !== 'undefined' ? self : this);
