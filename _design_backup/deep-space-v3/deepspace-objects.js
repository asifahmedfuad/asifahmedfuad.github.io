/* Deep Space v2 objects layer: Sun, Earth (with Moon and two orbiting
   satellites), a space station drifting across the sky, and a spaceship that
   flies through every so often. Drawn on <canvas id="space-objects">, which
   sits above the starfield (assets/js/deepspace.js) and behind the page.

   Sun, Earth and Moon use NASA imagery (public domain), wrapped onto lit
   spheres in real time. Files live in assets/images/space/:
     earth-day.jpg    Blue Marble: Next Generation (topography + bathymetry,
                      April 2004), NASA Earth Observatory / Reto Stockli
     earth-clouds.jpg Blue Marble 2002 cloud composite, NASA Earth Observatory
     earth-lights.jpg city lights extracted from Black Marble 2016,
                      NASA Earth Observatory
     moon.jpg         LRO colour map (CGI Moon Kit), NASA Scientific
                      Visualization Studio / Lunar Reconnaissance Orbiter
     sun.jpg          SDO/AIA 304 Angstrom image, NASA Solar Dynamics
                      Observatory
   Satellites, station and spaceship are drawn in code. No text. */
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
  var moonLight = [0.5, -0.3, 0.8];                  /* more frontal: gibbous Moon */

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function smooth(a, b, x) { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }

  /* ---- NASA textures ---------------------------------------------------- */
  var me = document.currentScript && document.currentScript.src;
  var IMG_BASE = (me ? me.replace(/assets\/js\/[^\/]*$/, '') : '/') + 'assets/images/space/';
  var TW = 2048, TH = 1024, MW = 1024, MH = 512;
  var tDay = null, tCloud = null, tLights = null, tMoon = null, sunImg = null;
  var earthReady = false, moonReady = false;

  function pixels(im, w, h) {
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    var x = c.getContext('2d');
    x.drawImage(im, 0, 0, w, h);
    return x.getImageData(0, 0, w, h).data;
  }
  function loadImg(name, cb) {
    var im = new Image();
    im.decoding = 'async';
    im.onload = function () { cb(im); };
    im.src = IMG_BASE + name;
  }
  function redrawIfStatic() { if (reduceMotion && L.earth) frame(); }
  function earthLoaded() {
    if (tDay && tCloud && tLights) { earthReady = true; eLastDraw = -1; redrawIfStatic(); }
  }
  loadImg('earth-day.jpg', function (im) { tDay = pixels(im, TW, TH); earthLoaded(); });
  loadImg('earth-clouds.jpg', function (im) { tCloud = pixels(im, TW, TH); earthLoaded(); });
  loadImg('earth-lights.jpg', function (im) { tLights = pixels(im, TW, TH); earthLoaded(); });
  loadImg('moon.jpg', function (im) { tMoon = pixels(im, MW, MH); if (L.moon) buildMoon(L.moon.r); redrawIfStatic(); });
  loadImg('sun.jpg', function (im) { sunImg = im; redrawIfStatic(); });

  /* ---- Earth sphere renderer (per-pixel, cached geometry) --------------- */
  var earthCanvas = document.createElement('canvas'), earthCtx = earthCanvas.getContext('2d');
  var eGeo = null, eImg = null, eRot = 0, eCloudRot = 0, eLastDraw = -1;

  function buildEarthGeometry(R) {
    var pr = Math.min(DPR, 1.25), D = Math.ceil(2 * R * pr) + 2, c = D / 2, Rp = R * pr;
    var ex = L.earth.x, ey = L.earth.y;
    earthCanvas.width = earthCanvas.height = D;
    eImg = earthCtx.createImageData(D, D);
    var tilt = -0.41, ct = Math.cos(tilt), st = Math.sin(tilt);
    var idx = [], row = [], lon = [], dls = [], spec = [], alpha = [], rim = [];
    for (var y = 0; y < D; y++) {
      for (var x = 0; x < D; x++) {
        var dx = (x + 0.5 - c) / Rp, dy = (y + 0.5 - c) / Rp, r2 = dx * dx + dy * dy;
        if (r2 > 1.0) continue;
        var sxp = ex + dx * R, syp = ey + dy * R;               /* skip off-screen pixels */
        if (sxp < -2 || syp < -2 || sxp > W + 2 || syp > H + 2) continue;
        var nz = Math.sqrt(1 - r2);
        var tx = dx * ct - dy * st, ty = dx * st + dy * ct;     /* axial tilt */
        var la = Math.asin(clamp(-ty, -1, 1));
        idx.push((y * D + x) * 4);
        row.push(clamp((0.5 - la / Math.PI) * TH - 0.5, 0, TH - 1.001));
        lon.push(Math.atan2(tx, nz));
        var dl = dx * light[0] + dy * light[1] + nz * light[2];
        dls.push(dl);
        var rv = 2 * dl * nz - light[2];                         /* reflection toward viewer */
        spec.push(dl > 0 && rv > 0 ? Math.pow(rv, 60) : 0);
        alpha.push(clamp((1 - Math.sqrt(r2)) * Rp + 0.5, 0, 1) * 255);
        rim.push(Math.pow(1 - nz, 2.2));
      }
    }
    eGeo = { D: D, n: idx.length, idx: idx, row: row, lon: lon, dl: dls, spec: spec, alpha: alpha, rim: rim };
    eLastDraw = -1;
  }

  function renderEarth() {
    var g = eGeo, d = eImg.data, n = g.n;
    var rotT = eRot / TAU * TW, cldT = eCloudRot / TAU * TW, rowB = TW * 4;
    for (var p = 0; p < n; p++) {
      var vy = g.row[p], j0 = vy | 0, fv = vy - j0, r0 = j0 * rowB, r1 = r0 + rowB;
      var ub = g.lon[p] / TAU * TW;
      /* bilinear samples: day colour + city lights (same longitude), clouds (own drift) */
      var u = ub + rotT, uf = Math.floor(u), fu = u - uf;
      var i0 = ((uf % TW) + TW) % TW, i1 = i0 + 1 === TW ? 0 : i0 + 1;
      var w00 = (1 - fu) * (1 - fv), w10 = fu * (1 - fv), w01 = (1 - fu) * fv, w11 = fu * fv;
      var a = r0 + i0 * 4, b2 = r0 + i1 * 4, c2 = r1 + i0 * 4, e2 = r1 + i1 * 4;
      var r = (tDay[a] * w00 + tDay[b2] * w10 + tDay[c2] * w01 + tDay[e2] * w11) / 255;
      var gg = (tDay[a + 1] * w00 + tDay[b2 + 1] * w10 + tDay[c2 + 1] * w01 + tDay[e2 + 1] * w11) / 255;
      var b = (tDay[a + 2] * w00 + tDay[b2 + 2] * w10 + tDay[c2 + 2] * w01 + tDay[e2 + 2] * w11) / 255;
      var city = (tLights[a] * w00 + tLights[b2] * w10 + tLights[c2] * w01 + tLights[e2] * w11) / 255;
      var uc = ub + cldT, ucf = Math.floor(uc), fc = uc - ucf;
      var k0 = ((ucf % TW) + TW) % TW, k1 = k0 + 1 === TW ? 0 : k0 + 1;
      var cl = ((tCloud[r0 + k0 * 4] * (1 - fc) + tCloud[r0 + k1 * 4] * fc) * (1 - fv) +
                (tCloud[r1 + k0 * 4] * (1 - fc) + tCloud[r1 + k1 * 4] * fc) * fv) / 255;
      cl = cl * cl * (3 - 2 * cl) * 0.95;

      var ocean = clamp((b - r) * 3 - 0.15, 0, 1) * (1 - cl);
      /* work in (approximately) linear light, then back to sRGB */
      r *= r; gg *= gg; b *= b;
      r += (0.92 - r) * cl; gg += (0.93 - gg) * cl; b += (0.95 - b) * cl;
      var dl = g.dl[p], day = smooth(-0.08, 0.14, dl);
      var diff = Math.max(dl, 0) * 1.5 + 0.004;
      var dusk = Math.exp(-((dl - 0.03) * (dl - 0.03)) / 0.004) * 0.55;   /* warm terminator */
      r *= diff * (1 + dusk); gg *= diff * (1 + dusk * 0.35); b *= diff * (1 - dusk * 0.3);
      var sp = g.spec[p] * ocean * 0.55;
      r += sp; gg += sp; b += sp * 0.95;
      var cty = city * city * (1 - day) * (1 - cl * 0.85) * 0.9;
      r += cty; gg += cty * 0.72; b += cty * 0.38;
      var haze = g.rim[p] * (0.08 + 0.92 * day);
      r += 0.10 * haze; gg += 0.22 * haze; b += 0.62 * haze;
      var o = g.idx[p];
      d[o]     = Math.sqrt(r) * 255;
      d[o + 1] = Math.sqrt(gg) * 255;
      d[o + 2] = Math.sqrt(b) * 255;
      d[o + 3] = g.alpha[p];
    }
    earthCtx.putImageData(eImg, 0, 0);
  }

  /* ---- Moon sprite: LRO map on a lit sphere, near side facing us -------- */
  var moonCanvas = document.createElement('canvas');
  function buildMoon(R) {
    if (!tMoon) return;
    var pr = Math.min(DPR, 2), D = Math.ceil(2 * R * pr) + 2, c = D / 2, Rp = R * pr;
    moonCanvas.width = moonCanvas.height = D;
    var mc = moonCanvas.getContext('2d'), img = mc.createImageData(D, D), d = img.data;
    var tilt = 0.12, ct = Math.cos(tilt), st = Math.sin(tilt);
    for (var y = 0; y < D; y++) {
      for (var x = 0; x < D; x++) {
        var dx = (x + 0.5 - c) / Rp, dy = (y + 0.5 - c) / Rp, r2 = dx * dx + dy * dy;
        if (r2 > 1) continue;
        var nz = Math.sqrt(1 - r2);
        var tx = dx * ct - dy * st, ty = dx * st + dy * ct;
        var la = Math.asin(clamp(-ty, -1, 1)), lo = Math.atan2(tx, nz);
        var u = clamp((0.5 + lo / TAU) * MW, 0, MW - 1.001), v = clamp((0.5 - la / Math.PI) * MH, 0, MH - 1.001);
        var i0 = u | 0, j0 = v | 0, fu = u - i0, fv = v - j0;
        var a = (j0 * MW + i0) * 4, b = a + 4, cc = a + MW * 4, e = cc + 4;
        var o = (y * D + x) * 4;
        var dl = dx * moonLight[0] + dy * moonLight[1] + nz * moonLight[2];
        var lt = (Math.max(dl, 0) * 1.25 + 0.003) * smooth(-0.04, 0.18, dl);
        for (var ch = 0; ch < 3; ch++) {
          var s = ((tMoon[a + ch] * (1 - fu) + tMoon[b + ch] * fu) * (1 - fv) +
                   (tMoon[cc + ch] * (1 - fu) + tMoon[e + ch] * fu) * fv) / 255;
          d[o + ch] = Math.sqrt(s * s * lt) * 255;
        }
        d[o + 3] = clamp((1 - Math.sqrt(r2)) * Rp + 0.5, 0, 1) * 255;
      }
    }
    mc.putImageData(img, 0, 0);
    moonReady = true;
  }

  /* ---- layout ----------------------------------------------------------- */
  function layout() {
    var S = Math.min(W, H);
    var R = clamp(S * 0.34, 120, 320);
    L.earth = { x: R * 0.42, y: H - R * 0.30, r: R };
    var sr = clamp(S * 0.05, 24, 58);
    L.sun = { x: W - sr * 1.7 - 8, y: sr * 1.7 + 8, r: sr };
    var vx = L.sun.x - L.earth.x, vy = L.sun.y - L.earth.y, vl = Math.sqrt(vx * vx + vy * vy);
    var lz = 0.48, n = Math.sqrt(1 + lz * lz);
    light = [vx / vl / n, vy / vl / n, lz / n];
    var mz = 1.6, mn = Math.sqrt(1 + mz * mz);
    moonLight = [vx / vl / mn, vy / vl / mn, mz / mn];
    L.moon = { r: R * 0.24 };
    buildEarthGeometry(R);
    buildMoon(L.moon.r);
  }

  /* ---- Sun: SDO photo with a soft glow ---------------------------------- */
  function drawSun() {
    var s = L.sun, r = s.r;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    var gr = r * (7 + 0.25 * Math.sin(t * 0.7));
    var g = ctx.createRadialGradient(s.x, s.y, r * 0.8, s.x, s.y, gr);
    g.addColorStop(0.00, 'rgba(255,170,90,0.42)');
    g.addColorStop(0.12, 'rgba(255,120,50,0.16)');
    g.addColorStop(0.40, 'rgba(255,90,30,0.04)');
    g.addColorStop(1.00, 'rgba(255,80,20,0)');
    ctx.fillStyle = g;
    ctx.fillRect(s.x - gr, s.y - gr, gr * 2, gr * 2);
    if (sunImg) {
      var hs = r * 1.18;
      ctx.drawImage(sunImg, s.x - hs, s.y - hs, hs * 2, hs * 2);
      /* hot core so it reads as a light source */
      var cg = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, r);
      cg.addColorStop(0, 'rgba(255,236,200,0.30)');
      cg.addColorStop(0.7, 'rgba(255,200,140,0.10)');
      cg.addColorStop(1, 'rgba(255,170,100,0)');
      ctx.fillStyle = cg;
      ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  /* ---- Earth + atmosphere ----------------------------------------------- */
  function drawEarth() {
    if (!earthReady) return;
    var e = L.earth;
    if (t - eLastDraw > 0.08 || eLastDraw < 0) { renderEarth(); eLastDraw = t; }
    /* thin atmosphere glow, brighter on the day side */
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    var ox = e.x + light[0] * e.r * 0.06, oy = e.y + light[1] * e.r * 0.06;
    var ag = ctx.createRadialGradient(ox, oy, e.r * 0.97, ox, oy, e.r * 1.09);
    ag.addColorStop(0, 'rgba(120,180,255,0.38)');
    ag.addColorStop(0.4, 'rgba(80,140,255,0.12)');
    ag.addColorStop(1, 'rgba(60,120,255,0)');
    ctx.fillStyle = ag;
    ctx.beginPath(); ctx.arc(ox, oy, e.r * 1.09, 0, TAU); ctx.fill();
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
    if (!moonReady) return;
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
