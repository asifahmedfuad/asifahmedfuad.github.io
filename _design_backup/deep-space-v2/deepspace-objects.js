/* Deep Space v2 objects layer: Sun, Earth (with Moon and two orbiting
   satellites), a space station drifting across the sky, and a spaceship that
   flies through every so often. Drawn on <canvas id="space-objects">, which
   sits above the starfield (assets/js/deepspace.js) and behind the page.
   Everything is procedural: no images, no text. */
(function () {
  'use strict';

  var canvas = document.getElementById('space-objects');
  if (!canvas || !canvas.getContext) return;
  var ctx = canvas.getContext('2d');
  var reduceMotion = window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var TAU = Math.PI * 2;
  var W = 0, H = 0, DPR = 1, t = 0, last = 0;
  var L = { sun: null, earth: null, moon: null };   /* layout */
  var light = [0.7, -0.5, 0.5];                      /* unit vector to the Sun */

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function smooth(a, b, x) { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }

  /* ---- deterministic noise (3D value noise + fbm) ----------------------- */
  function hash(x, y, z, s) {
    var h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) +
             Math.imul(z, 1103515245) + Math.imul(s, 1442695041)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h = h ^ (h >>> 16);
    return (h >>> 0) / 4294967296;
  }
  function vnoise(x, y, z, s) {
    var xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    var xf = x - xi, yf = y - yi, zf = z - zi;
    var u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
    function lerp(a, b, k) { return a + (b - a) * k; }
    var c000 = hash(xi, yi, zi, s), c100 = hash(xi + 1, yi, zi, s);
    var c010 = hash(xi, yi + 1, zi, s), c110 = hash(xi + 1, yi + 1, zi, s);
    var c001 = hash(xi, yi, zi + 1, s), c101 = hash(xi + 1, yi, zi + 1, s);
    var c011 = hash(xi, yi + 1, zi + 1, s), c111 = hash(xi + 1, yi + 1, zi + 1, s);
    return lerp(lerp(lerp(c000, c100, u), lerp(c010, c110, u), v),
                lerp(lerp(c001, c101, u), lerp(c011, c111, u), v), w);
  }
  /* each octave is rotated so the noise grid never lines up with the axes
     (avoids square, stair-stepped coastlines and clouds) */
  function fbm(x, y, z, s, oct) {
    var a = 0.5, sum = 0, norm = 0, nx, ny, nz;
    for (var i = 0; i < oct; i++) {
      sum += a * vnoise(x, y, z, s + i * 17);
      norm += a; a *= 0.5;
      nx = (0.80 * y + 0.60 * z) * 2.03;
      ny = (-0.80 * x + 0.36 * y - 0.48 * z) * 2.03;
      nz = (-0.60 * x - 0.48 * y + 0.64 * z) * 2.03;
      x = nx + 1.7; y = ny + 9.2; z = nz + 4.3;
    }
    return sum / norm;
  }
  function percentile(arr, p) {
    var c = Array.prototype.slice.call(arr).sort(function (a, b) { return a - b; });
    return c[Math.floor(c.length * p)];
  }

  /* ---- Earth texture (equirectangular), built once ---------------------- */
  var TW = 512, TH = 256;
  var texRGB = new Uint8ClampedArray(TW * TH * 3);
  var texCloud = new Uint8ClampedArray(TW * TH);
  var texCity = new Uint8ClampedArray(TW * TH);

  (function buildEarthTexture() {
    var hgt = new Float32Array(TW * TH), cld = new Float32Array(TW * TH), dry = new Float32Array(TW * TH);
    var i, j, k;
    for (j = 0; j < TH; j++) {
      var lat = (0.5 - (j + 0.5) / TH) * Math.PI;
      for (i = 0; i < TW; i++) {
        var lon = (i + 0.5) / TW * TAU;
        var px = Math.cos(lat) * Math.cos(lon), py = Math.sin(lat), pz = Math.cos(lat) * Math.sin(lon);
        k = j * TW + i;
        hgt[k] = fbm(px * 1.9 + 5, py * 1.9 + 5, pz * 1.9 + 5, 11, 6);
        cld[k] = fbm(px * 3.2 + 9, py * 5.0 + 9, pz * 3.2 + 9, 47, 5);
        dry[k] = fbm(px * 2.5 + 2, py * 2.5 + 2, pz * 2.5 + 2, 83, 3);
      }
    }
    var sea = percentile(hgt, 0.68);          /* ~32% land */
    var top = percentile(hgt, 0.985);
    var cl0 = percentile(cld, 0.50), cl1 = percentile(cld, 0.82);
    for (j = 0; j < TH; j++) {
      var latd = Math.abs(90 - (j + 0.5) / TH * 180);
      for (i = 0; i < TW; i++) {
        k = j * TW + i;
        var h = hgt[k], r, g, b;
        if (h < sea) {
          var d = smooth(sea - 0.12, sea, h);           /* depth -> shallow */
          r = 8 + 22 * d; g = 32 + 70 * d; b = 82 + 88 * d;
        } else {
          var e = smooth(sea, top, h);                   /* elevation */
          var desert = smooth(0.52, 0.62, dry[k]) * (latd < 40 ? 1 : 0.3);
          r = 46 + 70 * e; g = 98 + 18 * e; b = 44 + 40 * e;            /* green -> highland */
          r = r + (196 - r) * desert * 0.8; g = g + (160 - g) * desert * 0.8; b = b + (102 - b) * desert * 0.8;
          if (Math.random() < 0.035 && latd < 58) texCity[k] = 150 + Math.random() * 105;
        }
        var ice = smooth(64, 74, latd + (h - 0.5) * 30);
        r = r + (232 - r) * ice; g = g + (240 - g) * ice; b = b + (248 - b) * ice;
        texRGB[k * 3] = r; texRGB[k * 3 + 1] = g; texRGB[k * 3 + 2] = b;
        texCloud[k] = 255 * smooth(cl0, cl1, cld[k]) * 0.92;
      }
    }
  })();

  /* ---- Earth sphere renderer (per-pixel, cached geometry) --------------- */
  var earthCanvas = document.createElement('canvas'), earthCtx = earthCanvas.getContext('2d');
  var eGeo = null, eImg = null, eRot = 0, eCloudRot = 0, eLastDraw = -1;

  function buildEarthGeometry(R) {
    var pr = Math.min(DPR, 1.25), D = Math.ceil(2 * R * pr) + 2, c = D / 2, Rp = R * pr;
    var ex = L.earth.x, ey = L.earth.y;
    earthCanvas.width = earthCanvas.height = D;
    eImg = earthCtx.createImageData(D, D);
    var tilt = -0.41, ct = Math.cos(tilt), st = Math.sin(tilt);
    var idx = [], row = [], lon = [], lit = [], day = [], alpha = [], rim = [];
    for (var y = 0; y < D; y++) {
      for (var x = 0; x < D; x++) {
        var dx = (x + 0.5 - c) / Rp, dy = (y + 0.5 - c) / Rp, r2 = dx * dx + dy * dy;
        if (r2 > 1.0) continue;
        var sxp = ex + dx * R, syp = ey + dy * R;               /* skip off-screen pixels */
        if (sxp < -2 || syp < -2 || sxp > W + 2 || syp > H + 2) continue;
        var nz = Math.sqrt(1 - r2);
        var tx = dx * ct - dy * st, ty = dx * st + dy * ct;          /* axial tilt */
        var la = Math.asin(clamp(-ty, -1, 1));
        idx.push((y * D + x) * 4);
        row.push(clamp((0.5 - la / Math.PI) * TH - 0.5, 0, TH - 1.001));
        lon.push(Math.atan2(tx, nz));
        var dl = dx * light[0] + dy * light[1] + nz * light[2];
        lit.push(Math.max(dl, 0));
        day.push(smooth(-0.15, 0.1, dl));
        alpha.push(clamp((1 - Math.sqrt(r2)) * Rp + 0.5, 0, 1) * 255);
        rim.push(Math.pow(1 - nz, 3));                                 /* for atmosphere haze */
      }
    }
    eGeo = { D: D, n: idx.length, idx: idx, row: row, lon: lon, lit: lit, day: day, alpha: alpha, rim: rim };
    eLastDraw = -1;
  }

  function renderEarth() {
    var g = eGeo, d = eImg.data, n = g.n;
    var rotT = eRot / TAU * TW, cldT = eCloudRot / TAU * TW;
    for (var p = 0; p < n; p++) {
      var vy = g.row[p], j0 = vy | 0, fv = vy - j0, r0 = j0 * TW, r1 = r0 + TW;
      var ub = g.lon[p] / TAU * TW;
      /* bilinear sample of the colour map */
      var u = ub + rotT, uf = Math.floor(u), fu = u - uf;
      var i0 = ((uf % TW) + TW) % TW, i1 = i0 + 1 === TW ? 0 : i0 + 1;
      var w00 = (1 - fu) * (1 - fv), w10 = fu * (1 - fv), w01 = (1 - fu) * fv, w11 = fu * fv;
      var a = (r0 + i0) * 3, b2 = (r0 + i1) * 3, c2 = (r1 + i0) * 3, e2 = (r1 + i1) * 3;
      var r = texRGB[a] * w00 + texRGB[b2] * w10 + texRGB[c2] * w01 + texRGB[e2] * w11;
      var gg = texRGB[a + 1] * w00 + texRGB[b2 + 1] * w10 + texRGB[c2 + 1] * w01 + texRGB[e2 + 1] * w11;
      var b = texRGB[a + 2] * w00 + texRGB[b2 + 2] * w10 + texRGB[c2 + 2] * w01 + texRGB[e2 + 2] * w11;
      var city = (texCity[r0 + i0] * w00 + texCity[r0 + i1] * w10 + texCity[r1 + i0] * w01 + texCity[r1 + i1] * w11);
      /* bilinear sample of the cloud map */
      var uc = ub + cldT, ucf = Math.floor(uc), fc = uc - ucf;
      var k0 = ((ucf % TW) + TW) % TW, k1 = k0 + 1 === TW ? 0 : k0 + 1;
      var cl = ((texCloud[r0 + k0] * (1 - fc) + texCloud[r0 + k1] * fc) * (1 - fv) +
                (texCloud[r1 + k0] * (1 - fc) + texCloud[r1 + k1] * fc) * fv) / 255;
      r += (246 - r) * cl; gg += (248 - gg) * cl; b += (252 - b) * cl;
      var lt = 0.05 + 1.05 * g.lit[p], dy = g.day[p];
      city *= (1 - dy) * (1 - cl);
      var haze = g.rim[p] * (0.2 + 0.8 * dy);
      var o = g.idx[p];
      d[o]     = r * lt + city + 90 * haze;
      d[o + 1] = gg * lt + city * 0.78 + 150 * haze;
      d[o + 2] = b * lt + city * 0.45 + 255 * haze;
      d[o + 3] = g.alpha[p];
    }
    earthCtx.putImageData(eImg, 0, 0);
  }

  /* ---- Moon sprite (static, lit from the Sun) --------------------------- */
  var moonCanvas = document.createElement('canvas');
  function buildMoon(R) {
    var pr = Math.min(DPR, 2), D = Math.ceil(2 * R * pr) + 2, c = D / 2, Rp = R * pr;
    moonCanvas.width = moonCanvas.height = D;
    var mc = moonCanvas.getContext('2d'), img = mc.createImageData(D, D), d = img.data;
    var craters = [], rnd = 0.37;
    function rr() { rnd = (rnd * 9301 + 49297) % 233280; return rnd / 233280; }
    for (var i = 0; i < 26; i++) {
      var a = rr() * TAU, m = Math.sqrt(rr()) * 0.85;
      craters.push([Math.cos(a) * m, Math.sin(a) * m, 0.04 + rr() * rr() * 0.22]);
    }
    for (var y = 0; y < D; y++) {
      for (var x = 0; x < D; x++) {
        var dx = (x + 0.5 - c) / Rp, dy = (y + 0.5 - c) / Rp, r2 = dx * dx + dy * dy;
        if (r2 > 1) continue;
        var nz = Math.sqrt(1 - r2);
        var base = 0.78 + 0.16 * fbm(dx * 3 + 4, dy * 3 + 4, nz * 3, 5, 4);
        var maria = smooth(0.5, 0.62, fbm(dx * 1.4 + 1, dy * 1.4 + 1, nz, 9, 3));
        base -= 0.22 * maria;
        var nx = dx, ny = dy;
        for (var q = 0; q < craters.length; q++) {
          var cx = dx - craters[q][0], cy = dy - craters[q][1], cr = craters[q][2];
          var cd = Math.sqrt(cx * cx + cy * cy) / cr;
          if (cd < 1) {
            base -= 0.06 * (1 - cd * cd);
            if (cd > 0.8) { var rimk = (cd - 0.8) * 5 * (1 - cd) * 4; nx += cx / cr * 0.12 * rimk; ny += cy / cr * 0.12 * rimk; }  /* soft raised rim */
          }
        }
        var nl = Math.sqrt(nx * nx + ny * ny + nz * nz);
        var dl = (nx * light[0] + ny * light[1] + nz * light[2]) / nl;
        var lt = 0.04 + 1.1 * smooth(-0.18, 0.6, dl);            /* soft terminator */
        var v = clamp(base * lt * 255, 0, 255), o = (y * D + x) * 4;
        d[o] = v; d[o + 1] = v * 0.98; d[o + 2] = v * 0.95;
        d[o + 3] = clamp((1 - Math.sqrt(r2)) * Rp + 0.5, 0, 1) * 255;
      }
    }
    mc.putImageData(img, 0, 0);
  }

  /* ---- layout ----------------------------------------------------------- */
  function layout() {
    var S = Math.min(W, H);
    var R = clamp(S * 0.34, 120, 320);
    L.earth = { x: R * 0.42, y: H - R * 0.30, r: R };
    L.sun = { x: W - clamp(W * 0.045, 40, 110), y: clamp(H * 0.10, 60, 110), r: clamp(S * 0.042, 20, 44) };
    var vx = L.sun.x - L.earth.x, vy = L.sun.y - L.earth.y, vl = Math.sqrt(vx * vx + vy * vy);
    var lz = 0.32, n = Math.sqrt(1 + lz * lz);
    light = [vx / vl / n, vy / vl / n, lz / n];
    L.moon = { r: R * 0.24 };
    buildEarthGeometry(R);
    buildMoon(L.moon.r);
  }

  /* ---- Sun -------------------------------------------------------------- */
  function drawSun() {
    var s = L.sun, r = s.r * (1 + 0.025 * Math.sin(t * 0.9));
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    var g = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, r * 9);
    g.addColorStop(0.00, 'rgba(255,244,214,0.55)');
    g.addColorStop(0.10, 'rgba(255,214,140,0.28)');
    g.addColorStop(0.30, 'rgba(255,170,80,0.08)');
    g.addColorStop(1.00, 'rgba(255,150,60,0)');
    ctx.fillStyle = g;
    ctx.fillRect(s.x - r * 9, s.y - r * 9, r * 18, r * 18);
    /* slowly turning rays */
    ctx.translate(s.x, s.y);
    ctx.rotate(t * 0.02);
    for (var i = 0; i < 14; i++) {
      var len = r * (2.6 + 1.2 * Math.sin(i * 2.3 + t * 0.4));
      var rg = ctx.createLinearGradient(0, 0, len, 0);
      rg.addColorStop(0, 'rgba(255,226,160,0.11)');
      rg.addColorStop(1, 'rgba(255,200,120,0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.moveTo(r * 0.6, -r * 0.13);
      ctx.lineTo(len, 0);
      ctx.lineTo(r * 0.6, r * 0.13);
      ctx.closePath();
      ctx.fill();
      ctx.rotate(TAU / 14);
    }
    ctx.restore();
    /* disc with limb darkening */
    var dg = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, r);
    dg.addColorStop(0.0, '#fffef6');
    dg.addColorStop(0.55, '#fff1c4');
    dg.addColorStop(0.85, '#ffd47a');
    dg.addColorStop(1.0, '#ffb24a');
    ctx.fillStyle = dg;
    ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, TAU); ctx.fill();
  }

  /* ---- Earth + atmosphere ----------------------------------------------- */
  function drawEarth() {
    var e = L.earth;
    if (t - eLastDraw > 0.08 || eLastDraw < 0) { renderEarth(); eLastDraw = t; }
    /* atmosphere glow, brighter toward the Sun */
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    var ox = e.x + light[0] * e.r * 0.05, oy = e.y + light[1] * e.r * 0.05;
    var ag = ctx.createRadialGradient(ox, oy, e.r * 0.96, ox, oy, e.r * 1.13);
    ag.addColorStop(0, 'rgba(110,180,255,0.42)');
    ag.addColorStop(0.35, 'rgba(80,150,255,0.16)');
    ag.addColorStop(1, 'rgba(60,120,255,0)');
    ctx.fillStyle = ag;
    ctx.beginPath(); ctx.arc(ox, oy, e.r * 1.13, 0, TAU); ctx.fill();
    ctx.restore();
    var pad = 1 / Math.min(DPR, 1.25);
    ctx.drawImage(earthCanvas, e.x - e.r - pad, e.y - e.r - pad, e.r * 2 + 2 * pad, e.r * 2 + 2 * pad);
  }

  /* orbit position around Earth; z > 0 means in front of the planet */
  function orbit(rx, ry, tiltA, ang) {
    var e = L.earth, x = Math.cos(ang) * rx, y = Math.sin(ang) * ry;
    var c = Math.cos(tiltA), s = Math.sin(tiltA);
    return { x: e.x + x * c - y * s, y: e.y + x * s + y * c, z: Math.sin(ang),
             hx: -Math.sin(ang) * rx * c - Math.cos(ang) * ry * s,
             hy: -Math.sin(ang) * rx * s + Math.cos(ang) * ry * c };
  }

  function drawMoonAt(p) {
    var m = L.moon, k = 1 + 0.08 * p.z, r = m.r * k;
    ctx.drawImage(moonCanvas, p.x - r, p.y - r, r * 2, r * 2);
  }

  /* ---- satellites ------------------------------------------------------- */
  function drawSatellite(x, y, ang, sc, blinkPhase) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    ctx.scale(sc, sc);
    ctx.strokeStyle = 'rgba(200,210,220,0.9)';
    ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.moveTo(-15, 0); ctx.lineTo(15, 0); ctx.stroke();
    for (var side = -1; side <= 1; side += 2) {
      var px = side * 16 - (side < 0 ? 10 : 0);
      var pg = ctx.createLinearGradient(px, -4, px + 10, 4);
      pg.addColorStop(0, '#2a4f9e'); pg.addColorStop(1, '#4f86d8');
      ctx.fillStyle = pg;
      ctx.fillRect(px, -4.5, 10, 9);
      ctx.strokeStyle = 'rgba(170,200,255,0.55)';
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(px + 3.3, -4.5); ctx.lineTo(px + 3.3, 4.5);
      ctx.moveTo(px + 6.6, -4.5); ctx.lineTo(px + 6.6, 4.5);
      ctx.moveTo(px, 0); ctx.lineTo(px + 10, 0);
      ctx.stroke();
    }
    var bg = ctx.createLinearGradient(-4, -5, 4, 5);
    bg.addColorStop(0, '#f6d78a'); bg.addColorStop(1, '#b58a2e');
    ctx.fillStyle = bg;
    ctx.fillRect(-4, -5, 8, 10);
    ctx.fillStyle = '#d9dee4';
    ctx.beginPath(); ctx.ellipse(0, -7, 3.2, 1.4, 0, 0, TAU); ctx.fill();
    if (Math.sin(t * 4 + blinkPhase) > 0.85) {
      ctx.fillStyle = 'rgba(255,90,80,0.95)';
      ctx.beginPath(); ctx.arc(0, 5.5, 1.3, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  /* space station: bigger, two pairs of long panels and a truss */
  function drawStation(x, y, ang, sc) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    ctx.scale(sc, sc);
    ctx.strokeStyle = 'rgba(205,212,220,0.95)';
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(-26, 0); ctx.lineTo(26, 0); ctx.stroke();
    var xs = [-24, -15, 11, 20];
    for (var i = 0; i < xs.length; i++) {
      for (var s = -1; s <= 1; s += 2) {
        var pg = ctx.createLinearGradient(xs[i], 0, xs[i] + 5, s * 16);
        pg.addColorStop(0, '#9a7a3a'); pg.addColorStop(1, '#d8b465');
        ctx.fillStyle = pg;
        ctx.fillRect(xs[i], s > 0 ? 2 : -18, 5, 16);
      }
    }
    ctx.fillStyle = '#e4e8ec';
    ctx.fillRect(-7, -3.5, 14, 7);
    ctx.fillRect(-2.5, -9, 5, 18);
    ctx.fillStyle = '#aeb6bf';
    ctx.fillRect(-7, 1.5, 14, 2);
    if (Math.sin(t * 3) > 0.9) {
      ctx.fillStyle = 'rgba(120,255,150,0.95)';
      ctx.beginPath(); ctx.arc(26, 0, 1.4, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  /* ---- spaceship -------------------------------------------------------- */
  var ship = null, nextShip = 4, exhaust = [];
  function launchShip() {
    var ltr = Math.random() < 0.5;
    var y0 = H * (0.18 + Math.random() * 0.6), y1 = H * (0.12 + Math.random() * 0.7);
    ship = {
      t0: t, dur: 11 + Math.random() * 5,
      p0: { x: ltr ? -90 : W + 90, y: y0 },
      p1: { x: ltr ? W + 90 : -90, y: y1 },
      pc: { x: W * (0.3 + Math.random() * 0.4), y: H * (0.05 + Math.random() * 0.9) }
    };
  }
  function bez(a, c, b, u) {
    var v = 1 - u;
    return { x: v * v * a.x + 2 * v * u * c.x + u * u * b.x, y: v * v * a.y + 2 * v * u * c.y + u * u * b.y };
  }
  function drawShip(x, y, ang) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    /* engine flame */
    var fl = 16 + 6 * Math.sin(t * 40) + 4 * Math.random();
    var fg = ctx.createLinearGradient(-20, 0, -20 - fl, 0);
    fg.addColorStop(0, 'rgba(210,240,255,0.95)');
    fg.addColorStop(0.3, 'rgba(120,190,255,0.75)');
    fg.addColorStop(0.7, 'rgba(255,150,70,0.35)');
    fg.addColorStop(1, 'rgba(255,120,50,0)');
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.moveTo(-19, -4); ctx.quadraticCurveTo(-20 - fl, 0, -19, 4); ctx.closePath();
    ctx.fill();
    /* wings */
    ctx.fillStyle = '#5d6d7e';
    ctx.beginPath();
    ctx.moveTo(-2, -5); ctx.lineTo(-17, -17); ctx.lineTo(-22, -16); ctx.lineTo(-15, -5); ctx.closePath();
    ctx.moveTo(-2, 5); ctx.lineTo(-17, 17); ctx.lineTo(-22, 16); ctx.lineTo(-15, 5); ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#2ba7cc';
    ctx.fillRect(-19, -16.5, 3, 2); ctx.fillRect(-19, 14.5, 3, 2);
    /* fuselage */
    var bg = ctx.createLinearGradient(0, -7, 0, 7);
    bg.addColorStop(0, '#f4f7fa'); bg.addColorStop(0.55, '#c9d2db'); bg.addColorStop(1, '#7d8a97');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.moveTo(30, 0);
    ctx.bezierCurveTo(22, -7, 4, -7.5, -20, -6);
    ctx.lineTo(-20, 6);
    ctx.bezierCurveTo(4, 7.5, 22, 7, 30, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#1f4e5f';
    ctx.fillRect(-12, -1, 22, 2);
    /* cockpit */
    var cg = ctx.createLinearGradient(12, -3, 20, 3);
    cg.addColorStop(0, '#bff3ff'); cg.addColorStop(1, '#1d6f9a');
    ctx.fillStyle = cg;
    ctx.beginPath(); ctx.ellipse(16, -1.2, 6, 2.8, 0, 0, TAU); ctx.fill();
    /* nozzle */
    ctx.fillStyle = '#3a434c';
    ctx.fillRect(-22, -4.5, 3, 9);
    ctx.restore();
  }
  function updateShip(dt) {
    if (!ship) {
      if (t >= nextShip) launchShip();
    } else {
      var u = (t - ship.t0) / ship.dur;
      if (u >= 1) { ship = null; nextShip = t + 7 + Math.random() * 10; }
      else {
        var p = bez(ship.p0, ship.pc, ship.p1, u), q = bez(ship.p0, ship.pc, ship.p1, Math.min(u + 0.01, 1));
        ship.x = p.x; ship.y = p.y; ship.ang = Math.atan2(q.y - p.y, q.x - p.x);
        var ca = Math.cos(ship.ang), sa = Math.sin(ship.ang);
        for (var i = 0; i < 2; i++) {
          exhaust.push({ x: p.x - ca * 24, y: p.y - sa * 24,
            vx: -ca * (30 + Math.random() * 30) + (Math.random() - 0.5) * 14,
            vy: -sa * (30 + Math.random() * 30) + (Math.random() - 0.5) * 14,
            life: 0, max: 0.9 + Math.random() * 0.6 });
        }
      }
    }
    for (var j = exhaust.length - 1; j >= 0; j--) {
      var e = exhaust[j];
      e.life += dt; e.x += e.vx * dt; e.y += e.vy * dt;
      if (e.life > e.max) exhaust.splice(j, 1);
    }
  }
  function drawExhaust() {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (var i = 0; i < exhaust.length; i++) {
      var e = exhaust[i], k = 1 - e.life / e.max;
      ctx.fillStyle = 'rgba(' + Math.round(150 + 105 * k) + ',' + Math.round(170 + 60 * k) + ',255,' + (0.35 * k).toFixed(3) + ')';
      ctx.beginPath(); ctx.arc(e.x, e.y, 1 + 2.2 * (1 - k), 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  /* ---- frame ------------------------------------------------------------ */
  function frame() {
    ctx.clearRect(0, 0, W, H);
    drawSun();

    var e = L.earth, R = e.r;
    var moon = orbit(R * 1.6, R * 0.34, -1.3, t * TAU / 90 + 0.35);
    var sat1 = orbit(R * 1.2, R * 0.3, 0.55, t * TAU / 24);
    var sat2 = orbit(R * 1.32, R * 0.36, -0.12, -t * TAU / 37 + 1.3);
    var behind = [], front = [];
    (moon.z < 0 ? behind : front).push(function () { drawMoonAt(moon); });
    (sat1.z < 0 ? behind : front).push(function () { drawSatellite(sat1.x, sat1.y, Math.atan2(sat1.hy, sat1.hx), 0.75 + 0.1 * sat1.z, 0); });
    (sat2.z < 0 ? behind : front).push(function () { drawSatellite(sat2.x, sat2.y, Math.atan2(sat2.hy, sat2.hx), 0.7 + 0.1 * sat2.z, 2); });
    for (var i = 0; i < behind.length; i++) behind[i]();
    drawEarth();
    for (var j = 0; j < front.length; j++) front[j]();

    /* station drifting across the upper sky, one pass every ~80 s */
    var span = W + 160, sp = ((t / 80) % 1) * span - 80;
    drawStation(sp, H * 0.24 + Math.sin(t * 0.12) * H * 0.04, -0.18 + Math.sin(t * 0.05) * 0.15, 0.85);

    drawExhaust();
    if (ship && ship.x !== undefined) drawShip(ship.x, ship.y, ship.ang);
  }

  function step(now) {
    var dt = last ? Math.min((now - last) / 1000, 0.1) : 0;
    last = now; t += dt;
    eRot += dt * TAU / 150;
    eCloudRot += dt * TAU / 120;
    updateShip(dt);
    frame();
    window.requestAnimationFrame(step);
  }

  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    layout();
    if (reduceMotion) { t = 30; eRot = 1.2; eCloudRot = 1.6; frame(); }
  }

  var rt = null;
  window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(resize, 150); });
  resize();
  if (!reduceMotion) window.requestAnimationFrame(step);
})();
