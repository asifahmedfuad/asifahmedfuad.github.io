/* Deep Space background: a black starfield that the viewer drifts slowly
   forward through. Stars sit at random depths and stream gently outward from
   the centre of the screen (near stars faster than far ones), each twinkling
   on its own rhythm. Most stars are white; a few are pale blue/cyan or warm
   orange with a larger soft glow. No text, no interaction.
   Draws into <canvas id="deep-space"> (see _includes/particles.html). */
(function () {
  'use strict';

  var canvas = document.getElementById('deep-space');
  if (!canvas || !canvas.getContext) return;
  var ctx = canvas.getContext('2d');

  var reduceMotion = window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---- tunables -------------------------------------------------------- */
  var DENSITY   = 0.0013;   /* stars per CSS pixel of screen area          */
  var MAX_STARS = 4500;
  var NEAR = 0.16, FAR = 1.2;  /* depth range; smaller z = closer           */
  var SPEED = 0.0015;          /* depth units per second (forward drift)    */
  var SPREAD = 1.25;           /* how far beyond the screen edge stars live */

  /* colour palette: [weight, r, g, b, glowScale] */
  var PALETTE = [
    [0.52, 255, 255, 255, 1.0],   /* white            */
    [0.14, 232, 238, 255, 1.0],   /* cool white       */
    [0.10, 255, 244, 228, 1.0],   /* warm white       */
    [0.09, 120, 220, 255, 1.3],   /* cyan             */
    [0.06, 150, 165, 255, 1.2],   /* pale blue/violet */
    [0.09, 255, 128, 40, 1.6]     /* orange           */
  ];

  var W = 0, H = 0, DPR = 1, stars = [], sprites = [], last = 0, t = 0;

  /* pre-render one soft star sprite per colour: bright core + glow */
  function makeSprite(r, g, b) {
    var s = 64, c = document.createElement('canvas');
    c.width = c.height = s;
    var x = c.getContext('2d');
    var grd = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    /* core: white for white stars, a light tint of the colour otherwise */
    var cr = Math.round((r + 255) / 2), cg = Math.round((g + 255) / 2), cb = Math.round((b + 255) / 2);
    grd.addColorStop(0.00, 'rgba(' + cr + ',' + cg + ',' + cb + ',1)');
    grd.addColorStop(0.07, 'rgba(' + r + ',' + g + ',' + b + ',0.95)');
    grd.addColorStop(0.16, 'rgba(' + r + ',' + g + ',' + b + ',0.38)');
    grd.addColorStop(0.36, 'rgba(' + r + ',' + g + ',' + b + ',0.10)');
    grd.addColorStop(1.00, 'rgba(' + r + ',' + g + ',' + b + ',0)');
    x.fillStyle = grd;
    x.fillRect(0, 0, s, s);
    return c;
  }
  for (var i = 0; i < PALETTE.length; i++) {
    sprites.push(makeSprite(PALETTE[i][1], PALETTE[i][2], PALETTE[i][3]));
  }

  function pickColour() {
    var u = Math.random(), acc = 0;
    for (var i = 0; i < PALETTE.length; i++) {
      acc += PALETTE[i][0];
      if (u <= acc) return i;
    }
    return 0;
  }

  /* brightness classes: lots of faint dust, fewer bright stars */
  function pickMag() {
    var u = Math.random();
    if (u < 0.55) return 0.25 + Math.random() * 0.25;  /* faint  */
    if (u < 0.88) return 0.5 + Math.random() * 0.3;   /* medium */
    return 0.8 + Math.random() * 0.45;                /* bright */
  }

  function spawn(s, anywhere) {
    s.z = anywhere ? NEAR + Math.random() * (FAR - NEAR) : FAR;
    /* position in world units so the projected star lands inside the
       (slightly enlarged) screen at its depth */
    s.x = (Math.random() * 2 - 1) * SPREAD * s.z;
    s.y = (Math.random() * 2 - 1) * SPREAD * s.z;
    s.c = pickColour();
    s.mag = pickMag();
    s.tw = 0.6 + Math.random() * 2.6;           /* twinkle speed (rad/s)   */
    s.ph = Math.random() * Math.PI * 2;
    s.td = 0.25 + Math.random() * 0.5;          /* twinkle depth           */
    s.born = anywhere ? -10 : t;                /* for fade-in             */
    return s;
  }

  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

    var want = Math.min(MAX_STARS, Math.round(W * H * DENSITY));
    while (stars.length < want) stars.push(spawn({}, true));
    if (stars.length > want) stars.length = want;
    if (reduceMotion) draw();
  }

  function draw() {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);

    var cx = W / 2, cy = H / 2;
    var sx = W / 2, sy = H / 2;                /* world unit -> pixels at z=1 */

    for (var i = 0; i < stars.length; i++) {
      var s = stars[i];
      var px = cx + (s.x / s.z) * sx;
      var py = cy + (s.y / s.z) * sy;

      /* closer stars appear a little bigger and brighter */
      var near = (FAR - s.z) / (FAR - NEAR);   /* 0 far .. 1 near */
      var tw = 1 - s.td * (0.5 + 0.5 * Math.sin(t * s.tw + s.ph));
      var fade = Math.min(1, (t - s.born) / 2.5);  /* fade in new far stars */
      var a = s.mag * tw * fade * (0.55 + 0.45 * near);
      if (a <= 0.02) continue;

      var size = (3.6 + 8.5 * s.mag * s.mag) * (0.8 + 0.5 * near) * PALETTE[s.c][4];
      if (px < -size || py < -size || px > W + size || py > H + size) continue;

      ctx.globalAlpha = a > 1 ? 1 : a;
      ctx.drawImage(sprites[s.c], px - size / 2, py - size / 2, size, size);
    }
    ctx.globalAlpha = 1;
  }

  function step(now) {
    var dt = last ? Math.min((now - last) / 1000, 0.1) : 0;
    last = now;
    t += dt;
    for (var i = 0; i < stars.length; i++) {
      var s = stars[i];
      s.z -= SPEED * dt;
      if (s.z <= NEAR || Math.abs(s.x / s.z) > SPREAD || Math.abs(s.y / s.z) > SPREAD) spawn(s, false);
    }
    draw();
    window.requestAnimationFrame(step);
  }

  window.addEventListener('resize', resize);
  resize();
  if (reduceMotion) draw();
  else window.requestAnimationFrame(step);
})();
