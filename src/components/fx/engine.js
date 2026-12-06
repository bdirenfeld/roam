// ── The once-a-day animation: the drawing ────────────────────────────────
// Fourteen short animations drawn on one canvas over the app. Which one plays
// and when is lib/dailyFx/pick.ts; the wiring is DailyFx.tsx.
//
// Everything is drawn in a 375-wide space scaled to the phone, and every
// position is a pure function of the time `t` (seconds) and a fixed
// pseudo-random table, so any frame can be drawn on its own: that is what
// lets /dev/fx freeze a frame and engine.test.ts draw without a clock.
//
// Plain JS on purpose: it came straight from the approved mock and is all
// canvas calls. Generated from that mock; edit here from now on.

export const FX_LENGTH = { rainbow: 5.6, night: 5.0, newyear: 6.6, lunar: 6.4, valentine: 5.8, birthday: 5.2, xmas: 6.3 };
export const FX_DEFAULT_LENGTH = 4.6;
/** Seconds the animation for `kind` runs, fades included. */
export function fxLength(kind) { return FX_LENGTH[kind] || FX_DEFAULT_LENGTH; }

/**
 * @param {HTMLCanvasElement} cv
 * @param {{ width: number, height: number, dpr?: number }} size the viewport, in CSS pixels
 */
export function createFx(cv, size) {
  var W = 375, H = 812, K = 1;
  var YEAR = String(new Date().getFullYear() + (new Date().getMonth() >= 6 ? 1 : 0));
  var ctx = cv.getContext('2d');
  var mode = null, t0 = 0, raf = 0, skipAt = -1, onDone = null;
  function dur() { return fxLength(mode); }
  function fit(s) {
    var scale = s.width / W, dpr = Math.min(s.dpr || 1, 2);
    H = s.height / scale; K = scale * dpr;
    cv.width = Math.round(s.width * dpr); cv.height = Math.round(s.height * dpr);
  }
  fit(size);

  // Fixed pseudo-random numbers so every play looks the same and a frame can be drawn for any moment.
  function R(i, k) { var x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); }
  function clamp(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function ease(v) { v = clamp(v); return v * v * (3 - 2 * v); }


  function env(t) {
    var a = clamp(t / 0.5);
    var fadeStart = skipAt >= 0 ? skipAt : dur() - 1.1;
    var fadeLen = skipAt >= 0 ? 0.35 : 1.1;
    var b = t < fadeStart ? 1 : clamp(1 - (t - fadeStart) / fadeLen);
    return a * b;
  }
  function endTime() { return skipAt >= 0 ? skipAt + 0.35 : dur(); }

  function wash(top, all) {
    ctx.fillStyle = all; ctx.fillRect(0, 0, W, H);
    var g = ctx.createLinearGradient(0, 0, 0, H * 0.5);
    g.addColorStop(0, top); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H * 0.5);
  }

  function streaks(t, count, slant, strength) {
    ctx.lineCap = 'round';
    for (var i = 0; i < count; i++) {
      var depth = R(i, 1), len = 12 + depth * 20, sp = (780 + depth * 620) * (1 + slant);
      var span = H + len + 40;
      var y = ((R(i, 2) * span + sp * t) % span) - len - 20;
      var x = R(i, 3) * (W + 260) - slant * y;
      ctx.strokeStyle = 'rgba(55,90,135,' + (0.22 + depth * 0.3) * strength + ')';
      ctx.lineWidth = 0.8 + depth * 0.9;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - slant * len, y + len); ctx.stroke();
    }
  }

  function beads(t, count) {
    for (var j = 0; j < count; j++) {
      var ta = 0.25 + R(j, 11) * 2.3, hold = 0.5 + R(j, 12) * 0.9;
      if (t < ta) continue;
      var r = 3.5 + R(j, 13) * 4, bx = 24 + R(j, 14) * (W - 48), by0 = 70 + R(j, 15) * (H - 260);
      var s = Math.max(0, t - ta - hold), by = by0 + 260 * s * s;
      if (by > H + 20) continue;
      var base = ctx.globalAlpha;
      ctx.globalAlpha = base * clamp((t - ta) / 0.15);
      if (s > 0) {
        var tg = ctx.createLinearGradient(0, by0, 0, by);
        tg.addColorStop(0, 'rgba(90,125,170,0)'); tg.addColorStop(1, 'rgba(90,125,170,0.22)');
        ctx.strokeStyle = tg; ctx.lineWidth = r * 0.8;
        ctx.beginPath(); ctx.moveTo(bx, by0); ctx.lineTo(bx, by); ctx.stroke();
      }
      var g = ctx.createRadialGradient(bx - r * 0.35, by - r * 0.4, 0.2, bx, by, r * 1.15);
      g.addColorStop(0, 'rgba(255,255,255,0.95)');
      g.addColorStop(0.55, 'rgba(150,180,215,0.38)');
      g.addColorStop(1, 'rgba(50,85,130,0.55)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(bx, by, r, r * 1.18, 0, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = base;
    }
  }

  function rain(t) {
    wash('rgba(55,75,105,0.30)', 'rgba(70,95,130,0.12)');
    streaks(t, 120, 0.17, 1);
    beads(t, 13);
  }

  // Two strikes; each one flickers twice.
  function flash(t) {
    var S = [1.0, 2.45], best = 0, which = -1;
    for (var i = 0; i < S.length; i++) {
      var d = t - S[i];
      if (d < 0 || d > 0.55) continue;
      var v = d < 0.07 ? 1 : d < 0.13 ? 0.25 : d < 0.2 ? 0.85 : Math.max(0, 1 - (d - 0.2) / 0.35) * 0.6;
      if (v > best) { best = v; which = i; }
    }
    return [best, which];
  }

  function bolt(seed, x0) {
    var pts = [[x0, -10]], x = x0, y = -10, i = 0;
    while (y < 330) { y += 22 + R(seed, i) * 26; x += (R(seed, i + 40) - 0.5) * 58; pts.push([x, y]); i++; }
    function line(p, w) {
      ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(p[0][0], p[0][1]);
      for (var k = 1; k < p.length; k++) ctx.lineTo(p[k][0], p[k][1]);
      ctx.stroke();
    }
    ctx.save();
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.shadowColor = 'rgba(150,180,255,0.95)'; ctx.shadowBlur = 16;
    ctx.strokeStyle = 'rgba(200,215,255,0.9)'; line(pts, 4.5);
    ctx.shadowBlur = 0; ctx.strokeStyle = '#ffffff'; line(pts, 1.8);
    // One side branch.
    var m = Math.floor(pts.length / 2), br = [pts[m]], bx = pts[m][0], by = pts[m][1];
    for (var b = 0; b < 4; b++) { bx += 16 + R(seed, b + 80) * 22; by += 18 + R(seed, b + 90) * 20; br.push([bx, by]); }
    ctx.strokeStyle = 'rgba(235,240,255,0.9)'; line(br, 1.2);
    ctx.restore();
  }

  function storm(t) {
    var f = flash(t), dark = 1 - f[0] * 0.75;
    ctx.fillStyle = 'rgba(22,30,52,' + 0.46 * dark + ')'; ctx.fillRect(0, 0, W, H);
    var g = ctx.createLinearGradient(0, 0, 0, H * 0.55);
    g.addColorStop(0, 'rgba(14,20,40,' + 0.5 * dark + ')'); g.addColorStop(1, 'rgba(14,20,40,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H * 0.55);
    if (f[0] > 0.2) {
      ctx.fillStyle = 'rgba(225,232,255,' + f[0] * 0.3 + ')'; ctx.fillRect(0, 0, W, H);
      var base = ctx.globalAlpha; ctx.globalAlpha = base * Math.min(1, f[0] * 1.3);
      bolt(f[1] * 7 + 3, f[1] === 0 ? 250 : 110);
      ctx.globalAlpha = base;
    }
    streaks(t, 230, 0.3, 1.25);
    beads(t, 16);
  }

  function snow(t) {
    wash('rgba(120,150,195,0.34)', 'rgba(125,155,200,0.16)');
    ctx.save();
    ctx.shadowColor = 'rgba(70,100,150,0.55)'; ctx.shadowBlur = 3;
    for (var i = 0; i < 110; i++) {
      var depth = R(i, 21), r = 1.4 + depth * 3.4, sp = 34 + depth * 62;
      var span = H + 30;
      var y = ((R(i, 22) * span + sp * (t + 6)) % span) - 15;
      var x2 = R(i, 23) * W + Math.sin(t * (0.6 + R(i, 24)) + R(i, 25) * 6.28) * (8 + depth * 10);
      ctx.fillStyle = 'rgba(255,255,255,' + (0.75 + depth * 0.25) + ')';
      ctx.beginPath(); ctx.arc(x2, y, r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function sun(t) {
    var p = ease(t / 2.6), sx = 338 - 22 * p, sy = -34 + 58 * p;
    var g = ctx.createRadialGradient(sx, sy, 0, sx, sy, 640);
    g.addColorStop(0, 'rgba(255,190,70,0.70)');
    g.addColorStop(0.4, 'rgba(255,208,120,0.30)');
    g.addColorStop(1, 'rgba(255,220,150,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    for (var i = 0; i < 12; i++) {
      var a = t * 0.1 + i * (Math.PI * 2 / 12), w = 0.05 + R(i, 31) * 0.05, len = 560 + R(i, 32) * 260;
      var rg = ctx.createRadialGradient(sx, sy, 30, sx, sy, len);
      rg.addColorStop(0, 'rgba(255,196,80,0.26)'); rg.addColorStop(1, 'rgba(255,196,80,0)');
      ctx.fillStyle = rg;
      ctx.beginPath(); ctx.moveTo(sx, sy);
      ctx.lineTo(sx + Math.cos(a - w) * len, sy + Math.sin(a - w) * len);
      ctx.lineTo(sx + Math.cos(a + w) * len, sy + Math.sin(a + w) * len);
      ctx.closePath(); ctx.fill();
    }
    var d = ctx.createRadialGradient(sx, sy, 0, sx, sy, 58);
    d.addColorStop(0, 'rgba(255,252,235,1)'); d.addColorStop(0.45, 'rgba(255,222,120,0.95)'); d.addColorStop(1, 'rgba(255,190,70,0)');
    ctx.fillStyle = d; ctx.beginPath(); ctx.arc(sx, sy, 58, 0, Math.PI * 2); ctx.fill();
    var cx = W / 2, cy = H / 2, F = [[0.32, 13, '255,170,60', 0.24], [0.55, 27, '255,120,110', 0.13], [0.8, 8, '120,170,255', 0.26], [1.1, 42, '255,200,90', 0.12], [1.38, 17, '130,210,170', 0.18], [1.7, 30, '255,150,90', 0.11]];
    for (var k = 0; k < F.length; k++) {
      var fx = sx + (cx - sx) * F[k][0] * 1.25, fy = sy + (cy - sy) * F[k][0] * 1.25, fr = F[k][1];
      ctx.fillStyle = 'rgba(' + F[k][2] + ',' + F[k][3] + ')';
      ctx.beginPath(); ctx.arc(fx, fy, fr, 0, Math.PI * 2); ctx.fill();
      if (fr > 20) { ctx.strokeStyle = 'rgba(' + F[k][2] + ',' + (F[k][3] * 1.6) + ')'; ctx.lineWidth = 1; ctx.stroke(); }
    }
  }

  // Heat: a warm glow rising from below, with ripples of hot air.
  function heat(t) {
    var g = ctx.createLinearGradient(0, H, 0, H * 0.3);
    g.addColorStop(0, 'rgba(255,105,30,0.42)'); g.addColorStop(0.5, 'rgba(255,150,60,0.16)'); g.addColorStop(1, 'rgba(255,170,80,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,175,90,0.10)'; ctx.fillRect(0, 0, W, H);
    // Faint rising ripples of hot air.
    for (var i = 0; i < 7; i++) {
      var span = H * 0.75, yy = H - ((R(i, 51) * span + 95 * t) % span), a = 0.16 * clamp((yy - H * 0.25) / 200);
      ctx.strokeStyle = 'rgba(255,235,200,' + a + ')'; ctx.lineWidth = 5;
      ctx.beginPath();
      for (var x = -10; x <= W + 10; x += 12) { var wy = yy + Math.sin(x * 0.045 + t * 3 + i * 2) * 5; if (x === -10) ctx.moveTo(x, wy); else ctx.lineTo(x, wy); }
      ctx.stroke();
    }
  }

  // Fog: banks roll in from both sides, thicken, then thin out to show the day.
  function fog(t) {
    var thick = ease(t / 1.3) * (1 - 0.55 * ease((t - 2.3) / 1.2));
    ctx.fillStyle = 'rgba(214,218,224,' + 0.5 * thick + ')'; ctx.fillRect(0, 0, W, H);
    for (var i = 0; i < 22; i++) {
      var r = 110 + R(i, 61) * 130, side = i % 2 ? 1 : -1;
      var startX = side > 0 ? W + r : -r, endX = R(i, 62) * W;
      var p = ease((t - R(i, 63) * 0.5) / 1.6);
      var x = startX + (endX - startX) * p + side * -18 * t, y = R(i, 64) * H;
      var g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(226,229,234,' + 0.62 * thick + ')'); g.addColorStop(1, 'rgba(226,229,234,0)');
      ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
  }

  // Wind: gust lines and leaves tumbling across.
  function wind(t) {
    ctx.lineCap = 'round';
    for (var i = 0; i < 9; i++) {
      var sp = 520 + R(i, 71) * 300, span = W + 520, len = 120 + R(i, 72) * 150;
      var x = ((R(i, 73) * span + sp * t) % span) - 320, y = 40 + R(i, 74) * (H - 80);
      var g = ctx.createLinearGradient(x, 0, x + len, 0);
      g.addColorStop(0, 'rgba(110,125,150,0)'); g.addColorStop(0.6, 'rgba(110,125,150,0.30)'); g.addColorStop(1, 'rgba(110,125,150,0)');
      ctx.strokeStyle = g; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(x, y);
      ctx.bezierCurveTo(x + len * 0.35, y - 12, x + len * 0.65, y + 12, x + len, y - 4);
      ctx.stroke();
    }
    var C = ['#6f9a3c', '#8bb04a', '#c79a2e', '#d9772b', '#5d8a3a', '#b8552a'];
    for (var j = 0; j < 36; j++) {
      var lsp = 250 + R(j, 81) * 260, lspan = W + 140, start = R(j, 82) * 2.6;
      if (t < start) continue;
      var lx = -40 + (t - start) * lsp;
      if (lx > lspan) continue;
      var ly = 30 + R(j, 83) * (H - 120) + Math.sin((t - start) * (2.4 + R(j, 84) * 2) + j) * (26 + R(j, 85) * 30) + (t - start) * 40;
      var rot = (t - start) * (3 + R(j, 86) * 5) + j, s = 9 + R(j, 87) * 9, flip = 0.35 + 0.65 * Math.abs(Math.cos((t - start) * (4 + R(j, 88) * 3)));
      ctx.save();
      ctx.translate(lx, ly); ctx.rotate(rot); ctx.scale(1, flip);
      ctx.fillStyle = C[j % C.length];
      ctx.shadowColor = 'rgba(40,40,30,0.25)'; ctx.shadowBlur = 2; ctx.shadowOffsetY = 1;
      ctx.beginPath(); ctx.moveTo(-s, 0); ctx.quadraticCurveTo(0, -s * 0.62, s, 0); ctx.quadraticCurveTo(0, s * 0.62, -s, 0); ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 0.7;
      ctx.beginPath(); ctx.moveTo(-s * 0.85, 0); ctx.lineTo(s * 0.85, 0); ctx.stroke();
      ctx.restore();
    }
  }

  // Clear night: the screen dims to deep blue, stars come out, one shooting star crosses.
  function night(t) {
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, 'rgba(8,12,40,0.86)'); g.addColorStop(1, 'rgba(22,30,70,0.74)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    var mg = ctx.createRadialGradient(306, 78, 0, 306, 78, 120);
    mg.addColorStop(0, 'rgba(200,215,255,0.30)'); mg.addColorStop(1, 'rgba(200,215,255,0)');
    ctx.fillStyle = mg; ctx.fillRect(186, -42, 240, 240);
    ctx.fillStyle = 'rgba(248,246,230,0.96)';
    ctx.beginPath(); ctx.arc(306, 78, 21, 0, Math.PI * 2); ctx.arc(297, 72, 18, 0, Math.PI * 2, true); ctx.fill('evenodd');
    for (var i = 0; i < 95; i++) {
      var born = R(i, 91) * 1.4;
      if (t < born) continue;
      var tw = 0.55 + 0.45 * Math.sin(t * (1.5 + R(i, 92) * 3) + i), r = 0.5 + R(i, 93) * 1.5;
      ctx.fillStyle = 'rgba(255,255,255,' + clamp((t - born) / 0.4) * tw + ')';
      ctx.beginPath(); ctx.arc(R(i, 94) * W, R(i, 95) * H, r, 0, Math.PI * 2); ctx.fill();
      if (r > 1.7) {
        ctx.strokeStyle = 'rgba(255,255,255,' + 0.5 * tw + ')'; ctx.lineWidth = 0.6;
        var sx = R(i, 94) * W, sy = R(i, 95) * H;
        ctx.beginPath(); ctx.moveTo(sx - 5, sy); ctx.lineTo(sx + 5, sy); ctx.moveTo(sx, sy - 5); ctx.lineTo(sx, sy + 5); ctx.stroke();
      }
    }
    var p = (t - 1.9) / 0.85;
    if (p > 0 && p < 1) {
      var hx = 330 - 300 * p, hy = 150 + 190 * p, tail = 110 * Math.sin(p * Math.PI);
      var tx = hx + tail * 0.845, ty = hy - tail * 0.535;
      var sg = ctx.createLinearGradient(hx, hy, tx, ty);
      sg.addColorStop(0, 'rgba(255,255,255,0.95)'); sg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.strokeStyle = sg; ctx.lineWidth = 2; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(tx, ty); ctx.stroke();
      ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(hx, hy, 1.8, 0, Math.PI * 2); ctx.fill();
    }
  }

  // Rain clearing: the shower thins out, the light warms, a rainbow draws across.
  function rainbow(t) {
    var wet = 1 - ease((t - 0.9) / 1.3), base = ctx.globalAlpha;
    if (wet > 0) { ctx.globalAlpha = base * wet; wash('rgba(55,75,105,0.30)', 'rgba(70,95,130,0.12)'); streaks(t, 110, 0.17, 1); ctx.globalAlpha = base; }
    var dry = ease((t - 1.0) / 1.2);
    if (dry <= 0) return;
    ctx.globalAlpha = base * dry;
    var g = ctx.createRadialGradient(W * 0.8, -40, 0, W * 0.8, -40, 600);
    g.addColorStop(0, 'rgba(255,214,130,0.38)'); g.addColorStop(1, 'rgba(255,225,160,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = base;
    var sweep = ease((t - 1.3) / 1.6);
    if (sweep <= 0) return;
    var B = ['226,60,60', '240,140,40', '245,205,50', '90,185,90', '60,150,225', '80,90,200', '140,80,190'];
    var cx = W / 2, cy = 470, r0 = 330, bw = 9;
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, W * sweep + 30 * sweep, H); ctx.clip();
    ctx.lineCap = 'butt';
    for (var i = 0; i < B.length; i++) {
      ctx.strokeStyle = 'rgba(' + B[i] + ',0.50)'; ctx.lineWidth = bw + 0.6;
      ctx.beginPath(); ctx.arc(cx, cy, r0 - i * bw, Math.PI, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
  }

  function flakes(t, count) {
    ctx.save();
    ctx.shadowColor = 'rgba(70,100,150,0.6)'; ctx.shadowBlur = 3;
    for (var i = 0; i < count; i++) {
      var depth = R(i, 21), r = 1.4 + depth * 3, sp = 34 + depth * 62, span = H + 30;
      var y = ((R(i, 22) * span + sp * (t + 6)) % span) - 15;
      var x = R(i, 23) * W + Math.sin(t * (0.6 + R(i, 24)) + R(i, 25) * 6.28) * (8 + depth * 10);
      ctx.fillStyle = 'rgba(255,255,255,' + (0.8 + depth * 0.2) + ')';
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }



  function dusk(top, bottom) {
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, top); g.addColorStop(1, bottom);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }




  // Birthday: confetti falls and a few balloons float up.
  function birthday(t) {
    var C = ['#f0484e', '#f7a81b', '#f5d231', '#3fb56b', '#3a8fe8', '#9a5fe0', '#f066a8'];
    for (var b = 0; b < 7; b++) {
      var bst = 0.2 + R(b, 151) * 1.3, ba = t - bst;
      if (ba < 0) continue;
      var bx = 36 + R(b, 152) * (W - 72) + Math.sin(ba * 1.6 + b) * 12, by = H + 50 - ba * (190 + R(b, 153) * 90);
      if (by < -110) continue;
      var col = C[(b * 2 + 1) % C.length];
      ctx.strokeStyle = 'rgba(90,90,100,0.6)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(bx, by + 30);
      ctx.bezierCurveTo(bx + 8, by + 50, bx - 8, by + 68, bx + 3, by + 90); ctx.stroke();
      ctx.save(); ctx.globalAlpha *= 0.93;
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.ellipse(bx, by, 23, 28, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.moveTo(bx, by + 27); ctx.lineTo(bx - 4, by + 33); ctx.lineTo(bx + 4, by + 33); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.beginPath(); ctx.ellipse(bx - 8, by - 11, 4.5, 8, -0.5, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    for (var i = 0; i < 170; i++) {
      var st = R(i, 161) * 1.5, a = t - st;
      if (a < 0) continue;
      var x = R(i, 162) * W + Math.sin(a * (2 + R(i, 163) * 3) + i) * 22, y = -16 + a * (190 + R(i, 164) * 190);
      if (y > H + 20) continue;
      ctx.save();
      ctx.translate(x, y); ctx.rotate(a * (3 + R(i, 165) * 6) + i); ctx.scale(1, Math.cos(a * (5 + R(i, 166) * 5) + i));
      ctx.fillStyle = C[i % C.length];
      var w = 5 + R(i, 167) * 5;
      if (i % 4 === 0) { ctx.beginPath(); ctx.arc(0, 0, w * 0.45, 0, Math.PI * 2); ctx.fill(); }
      else ctx.fillRect(-w / 2, -w * 0.3, w, w * 0.6);
      ctx.restore();
    }
  }

  function starsky(t, n) {
    for (var i = 0; i < n; i++) {
      var born = R(i, 91) * 1.0;
      if (t < born) continue;
      var tw = 0.55 + 0.45 * Math.sin(t * (1.5 + R(i, 92) * 3) + i);
      ctx.fillStyle = 'rgba(255,255,255,' + clamp((t - born) / 0.4) * tw + ')';
      ctx.beginPath(); ctx.arc(R(i, 94) * W, R(i, 95) * H, 0.5 + R(i, 93) * 1.4, 0, Math.PI * 2); ctx.fill();
    }
  }
  function sparkle(x, y, r) {
    ctx.beginPath(); ctx.moveTo(x, y - r);
    ctx.quadraticCurveTo(x, y, x + r, y); ctx.quadraticCurveTo(x, y, x, y + r);
    ctx.quadraticCurveTo(x, y, x - r, y); ctx.quadraticCurveTo(x, y, x, y - r); ctx.fill();
  }
  function poly(pts) {
    ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
    for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath(); ctx.fill();
  }
  function oval(x, y, rx, ry, rot) { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot || 0, 0, Math.PI * 2); ctx.fill(); }
  function seg(a, b, c, d) { ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, d); ctx.stroke(); }

  // One reindeer, facing right, galloping. `mono` draws it as a flat silhouette.
  function deer(ph, lead, mono) {
    var B = mono || '#9a6539', D = mono || '#5d3a1e';
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = D; ctx.lineWidth = 2.4;
    var L = [[9, ph], [6, ph + 0.6], [-9, ph + Math.PI], [-12, ph + Math.PI + 0.6]];
    for (var i = 0; i < 4; i++) {
      var a = Math.sin(L[i][1]) * 0.85, kx = L[i][0] + Math.sin(a) * 8, ky = 5 + Math.cos(a) * 8;
      ctx.beginPath(); ctx.moveTo(L[i][0], 4); ctx.lineTo(kx, ky); ctx.lineTo(kx + Math.sin(a - 0.5) * 8, ky + Math.cos(a - 0.5) * 8); ctx.stroke();
    }
    ctx.fillStyle = B;
    oval(0, 0, 16, 7.5);
    poly([[8, -3], [16, -17], [21, -14], [15, 2]]);
    oval(21, -17, 6.2, 4, -0.25);
    oval(16.5, -21, 1.6, 3.2, -0.5);
    ctx.strokeStyle = mono || '#dcbb84'; ctx.lineWidth = 1.3;
    seg(18, -21, 16, -31); seg(17, -26, 13, -29); seg(20, -21, 22, -31); seg(21.3, -27, 25, -30);
    ctx.fillStyle = mono || '#ffffff'; oval(-16, -3, 2.6, 2);
    if (!mono) {
      ctx.fillStyle = '#c8202c'; ctx.fillRect(2, -7.6, 3.2, 15);
      ctx.fillStyle = '#f0c043'; oval(3.6, 7.4, 1.6, 1.6);
      ctx.fillStyle = '#1c1c22'; oval(22.5, -18.3, 0.9, 0.9);
    }
    if (lead && !mono) {
      var g = ctx.createRadialGradient(27, -16.5, 0, 27, -16.5, 11);
      g.addColorStop(0, 'rgba(255,60,50,0.85)'); g.addColorStop(1, 'rgba(255,60,50,0)');
      ctx.fillStyle = g; ctx.fillRect(16, -27.5, 22, 22);
      ctx.fillStyle = '#ff2a2a'; oval(27, -16.5, 2.3, 2.3);
    } else { ctx.fillStyle = D; oval(27, -16.5, 1.5, 1.5); }
  }

  function sleigh(mono) {
    var red = mono || '#c8202c', gold = mono || '#f0c043', white = mono || '#ffffff';
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.fillStyle = mono || '#3f7d4c'; oval(-13, -12, 10, 10);
    if (!mono) { ctx.fillStyle = '#f0c043'; ctx.fillRect(-9, -26, 7, 6); ctx.fillStyle = '#3a8fe8'; ctx.fillRect(-19, -24, 6, 6); }
    ctx.fillStyle = red; oval(2, -9, 8.5, 8.5);
    ctx.strokeStyle = red; ctx.lineWidth = 4; seg(4, -9, 15, -7);
    ctx.fillStyle = mono || '#22222a'; oval(16, -7, 2, 2);
    ctx.fillStyle = mono || '#f1c9a5'; oval(4, -21, 4.8, 4.8);
    ctx.fillStyle = white; oval(5.5, -17.3, 5, 4.6);
    ctx.fillStyle = red; poly([[-1, -23], [9, -25], [-5, -35]]);
    ctx.strokeStyle = white; ctx.lineWidth = 2.6; seg(-1.5, -23.5, 9, -25.2);
    ctx.fillStyle = white; oval(-5.5, -35, 2.3, 2.3);
    ctx.fillStyle = red;
    ctx.beginPath(); ctx.moveTo(-22, -14); ctx.lineTo(-22, 4); ctx.quadraticCurveTo(-22, 10, -14, 10); ctx.lineTo(14, 10);
    ctx.quadraticCurveTo(24, 10, 26, -2); ctx.quadraticCurveTo(27, -8, 22, -10); ctx.quadraticCurveTo(20, -4, 12, -2);
    ctx.lineTo(-12, -2); ctx.lineTo(-14, -14); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = gold; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(-14, -14); ctx.lineTo(-12, -2); ctx.lineTo(12, -2); ctx.quadraticCurveTo(20, -4, 22, -10); ctx.stroke();
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-24, 16); ctx.lineTo(18, 16); ctx.quadraticCurveTo(28, 16, 28, 7); ctx.stroke();
    seg(-12, 10, -12, 16); seg(10, 10, 10, 16);
  }

  // Santa, the sleigh and four reindeer, drawn from the sleigh forward.
  function team(x, y, rot, sc, dir, t, mono) {
    ctx.save();
    ctx.translate(x, y); ctx.scale(dir * sc, sc); ctx.rotate(rot);
    var X = [56, 94, 132, 170], bob = [];
    for (var i = 0; i < 4; i++) bob.push(Math.sin(t * 9 + i * 1.3) * 2.4);
    var sb = Math.sin(t * 9 - 1) * 1.6;
    ctx.strokeStyle = mono || '#f0c043'; ctx.lineWidth = 0.9;
    ctx.beginPath(); ctx.moveTo(16, sb - 7);
    for (var j = 0; j < 4; j++) ctx.lineTo(X[j] + 3, bob[j] - 7);
    ctx.stroke();
    for (var k = 3; k >= 0; k--) { ctx.save(); ctx.translate(X[k], bob[k]); deer(t * 14 + k * 0.9, k === 3, mono); ctx.restore(); }
    ctx.save(); ctx.translate(0, sb); sleigh(mono); ctx.restore();
    ctx.restore();
  }

  // Christmas: night falls with snow, Santa crosses the moon far away, then flies past up close.
  function xmas2(t) {
    dusk('rgba(8,14,44,0.9)', 'rgba(24,38,84,0.8)');
    starsky(t, 70);
    var mg = ctx.createRadialGradient(252, 132, 0, 252, 132, 150);
    mg.addColorStop(0, 'rgba(215,225,255,0.42)'); mg.addColorStop(1, 'rgba(215,225,255,0)');
    ctx.fillStyle = mg; ctx.fillRect(102, -18, 300, 300);
    ctx.fillStyle = 'rgba(250,247,228,0.97)'; oval(252, 132, 58, 58);
    ctx.fillStyle = 'rgba(225,220,195,0.5)'; oval(236, 116, 10, 10); oval(272, 146, 13, 13); oval(246, 160, 6, 6);
    var q = (t - 0.5) / 1.9;
    if (q > 0 && q < 1) team(W + 95 - q * (W + 200), 180 - Math.sin(q * Math.PI) * 52, -0.12, 0.42, -1, t, '#151b40');
    var T0 = 2.0, TL = 3.0;
    function path(p) { return [-285 + p * (W + 325), 520 - p * 250 + Math.sin(p * Math.PI * 2) * 16]; }
    var p = (t - T0) / TL;
    if (p > 0 && p < 1.25) {
      // Stardust left behind the sleigh.
      var step = 0.028, n0 = Math.floor(t / step);
      for (var n = n0; n > n0 - 52; n--) {
        var te = n * step, age = t - te, pp = (te - T0) / TL;
        if (pp < 0 || pp > 1.1 || age > 1.5) continue;
        var c = path(pp), life = 1 - age / 1.5;
        var sx = c[0] - 30 + (R(n, 201) - 0.5) * (14 + age * 70), sy = c[1] + 12 + (R(n, 202) - 0.35) * (10 + age * 50) + age * age * 34;
        ctx.fillStyle = (n % 3 ? 'rgba(255,220,130,' : 'rgba(255,255,255,') + life * (0.6 + 0.4 * Math.sin(t * 20 + n)) + ')';
        sparkle(sx, sy, (2.2 + R(n, 203) * 4.2) * (0.4 + 0.6 * life));
      }
      if (p < 1.05) { var c0 = path(p); team(c0[0], c0[1], -0.22 + Math.cos(p * Math.PI * 2) * 0.06, 1.3, 1, t, null); }
    }
    flakes(t, 44);
  }


  function fwPos(S, ca, sa, v, drag, grav, aa) {
    var k = (1 - Math.exp(-drag * aa)) / drag;
    return [S[1] + ca * v * k, S[2] + sa * v * k + grav * aa * aa];
  }
  // Each show: [burst time, x, y, colour, sparks, size, kind, second colour].
  // Kinds: 0 round burst, 1 willow (long drooping gold trails), 2 clean ring, 3 two-colour double burst.
  function fireworks2(t, shows) {
    ctx.lineCap = 'round';
    for (var s = 0; s < shows.length; s++) {
      var S = shows[s], a = t - S[0], kind = S[6] || 0;
      if (a < 0) {
        var ra = (a + 0.7) / 0.7;
        if (ra > 0) {
          var ry = H - (H - S[2]) * (1 - (1 - ra) * (1 - ra)), rx = S[1] + Math.sin(ra * 14 + s) * 2.5;
          var rg = ctx.createLinearGradient(0, ry, 0, ry + 60);
          rg.addColorStop(0, 'rgba(255,235,190,0.95)'); rg.addColorStop(1, 'rgba(255,200,120,0)');
          ctx.strokeStyle = rg; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(S[1], ry + 60); ctx.stroke();
          ctx.fillStyle = 'rgba(255,255,255,0.95)'; ctx.beginPath(); ctx.arc(rx, ry, 1.8, 0, Math.PI * 2); ctx.fill();
        }
        continue;
      }
      var life = kind === 1 ? 2.7 : 2.1;
      if (a > life) continue;
      var fade = clamp(1 - a / life); fade = fade * (2 - fade);
      var gl = ctx.createRadialGradient(S[1], S[2], 0, S[1], S[2], 130 * S[5]);
      gl.addColorStop(0, 'rgba(' + S[3] + ',' + (a < 0.15 ? 0.6 : 0.2 * fade) + ')'); gl.addColorStop(1, 'rgba(' + S[3] + ',0)');
      ctx.fillStyle = gl; ctx.fillRect(S[1] - 140 * S[5], S[2] - 140 * S[5], 280 * S[5], 280 * S[5]);
      if (a < 0.14) {
        var fg = ctx.createRadialGradient(S[1], S[2], 0, S[1], S[2], 60);
        fg.addColorStop(0, 'rgba(255,255,255,' + (1 - a / 0.14) + ')'); fg.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = fg; ctx.fillRect(S[1] - 60, S[2] - 60, 120, 120);
      }
      var grav = kind === 1 ? 78 : 34, drag = kind === 1 ? 1.8 : 2.3, tail = kind === 1 ? 0.42 : 0.17;
      for (var i = 0; i < S[4]; i++) {
        var inner = kind === 3 && i % 2 === 1, c = inner && S[7] ? S[7] : S[3];
        var ang = Math.PI * 2 * i / S[4] + (kind === 2 ? 0 : R(i, s + 100) * 0.35);
        var v = (kind === 2 ? 185 : 120 + R(i, s + 120) * 125) * S[5] * (inner ? 0.52 : 1);
        var ca = Math.cos(ang), sa = Math.sin(ang), tw = 0.7 + 0.3 * Math.sin(t * 24 + i * 1.7);
        var prev = fwPos(S, ca, sa, v, drag, grav, a);
        for (var j = 1; j <= 4; j++) {
          var q = fwPos(S, ca, sa, v, drag, grav, Math.max(0, a - tail * j / 4));
          ctx.strokeStyle = 'rgba(' + c + ',' + fade * tw * (1.05 - j * 0.22) + ')'; ctx.lineWidth = 2.4 - j * 0.4;
          ctx.beginPath(); ctx.moveTo(prev[0], prev[1]); ctx.lineTo(q[0], q[1]); ctx.stroke();
          prev = q;
        }
        var hp = fwPos(S, ca, sa, v, drag, grav, a);
        ctx.fillStyle = 'rgba(255,255,255,' + fade * tw + ')';
        ctx.beginPath(); ctx.arc(hp[0], hp[1], 1.3, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  function fallingBits(t, from, count, C, seed) {
    for (var i = 0; i < count; i++) {
      var st = from + R(i, seed) * 1.6, a = t - st;
      if (a < 0) continue;
      var x = R(i, seed + 1) * W + Math.sin(a * (2 + R(i, seed + 2) * 3) + i) * 20, y = -16 + a * (170 + R(i, seed + 3) * 170);
      if (y > H + 20) continue;
      ctx.save();
      ctx.translate(x, y); ctx.rotate(a * (3 + R(i, seed + 4) * 6) + i); ctx.scale(1, Math.cos(a * (5 + R(i, seed + 5) * 5) + i));
      ctx.fillStyle = C[i % C.length];
      var w = 5 + R(i, seed + 6) * 6;
      ctx.fillRect(-w / 2, -w * 0.28, w, w * 0.56);
      ctx.restore();
    }
  }

  // New Year's: a full show of rockets, the year lights up in gold, gold confetti comes down.
  function newyear2(t) {
    dusk('rgba(6,9,34,0.92)', 'rgba(20,26,66,0.84)');
    starsky(t, 50);
    var G = '255,205,90';
    fireworks2(t, [[0.8, 110, 230, G, 54, 1.0, 0], [1.15, 275, 170, '255,110,170', 48, 0.95, 3, '255,255,255'], [1.55, 185, 120, '110,220,255', 40, 0.9, 2],
      [2.0, 70, 400, '190,140,255', 46, 0.85, 0], [2.3, 300, 420, G, 60, 1.05, 1], [2.75, 190, 250, '255,255,255', 56, 1.15, 3, G],
      [3.2, 90, 160, '120,235,170', 40, 0.85, 2], [3.5, 290, 240, '255,120,90', 50, 0.95, 0], [3.9, 185, 380, G, 64, 1.2, 1]]);
    var yr = ease((t - 1.5) / 0.5);
    if (yr > 0) {
      ctx.save();
      ctx.translate(W / 2, 560); ctx.scale(0.82 + 0.18 * yr, 0.82 + 0.18 * yr);
      ctx.globalAlpha *= yr;
      ctx.font = '700 92px "DM Sans", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(255,200,90,0.9)'; ctx.shadowBlur = 26;
      var tg = ctx.createLinearGradient(0, -46, 0, 46);
      tg.addColorStop(0, '#fff3c4'); tg.addColorStop(0.5, '#f6c64a'); tg.addColorStop(1, '#d99a1e');
      ctx.fillStyle = tg; ctx.fillText(YEAR, 0, 0);
      ctx.restore();
      for (var k = 0; k < 14; k++) {
        var tw = Math.sin(t * 6 + k * 2.1);
        if (tw < 0.2) continue;
        ctx.fillStyle = 'rgba(255,250,225,' + tw * yr + ')';
        sparkle(W / 2 - 120 + R(k, 301) * 240, 560 - 52 + R(k, 302) * 104, 3 + R(k, 303) * 5);
      }
    }
    fallingBits(t, 1.9, 90, ['#f3c84b', '#fff1b8', '#dfe4ee', '#e9b530'], 310);
  }

  function lantern(x, len, s, t, i) {
    var sw = Math.sin(t * 1.7 + i * 1.3) * 0.11;
    ctx.save();
    ctx.translate(x, -4); ctx.rotate(sw);
    ctx.strokeStyle = '#f2b632'; ctx.lineWidth = 1.2; seg(0, 0, 0, len);
    ctx.translate(0, len + s * 1.2);
    var fl = 0.8 + 0.2 * Math.sin(t * 8 + i * 2);
    var g = ctx.createRadialGradient(0, 0, 0, 0, 0, s * 2.6);
    g.addColorStop(0, 'rgba(255,170,60,' + 0.55 * fl + ')'); g.addColorStop(1, 'rgba(255,170,60,0)');
    ctx.fillStyle = g; ctx.fillRect(-s * 2.6, -s * 2.6, s * 5.2, s * 5.2);
    var bg = ctx.createRadialGradient(0, 0, 0, 0, 0, s * 1.2);
    bg.addColorStop(0, '#ff6a3a'); bg.addColorStop(0.6, '#e3262b'); bg.addColorStop(1, '#b5161d');
    ctx.fillStyle = bg; oval(0, 0, s, s * 1.12);
    ctx.strokeStyle = 'rgba(120,10,16,0.55)'; ctx.lineWidth = 1;
    for (var r = -1; r <= 1; r++) { ctx.beginPath(); ctx.ellipse(0, 0, Math.abs(r) * s * 0.62 + 0.01, s * 1.12, 0, 0, Math.PI * 2); ctx.stroke(); }
    ctx.fillStyle = '#f2b632';
    ctx.fillRect(-s * 0.45, -s * 1.24, s * 0.9, s * 0.2); ctx.fillRect(-s * 0.45, s * 1.04, s * 0.9, s * 0.2);
    ctx.strokeStyle = '#f2b632'; ctx.lineWidth = 1.6;
    for (var k = -1; k <= 1; k++) seg(k * s * 0.16, s * 1.24, k * s * 0.22 + Math.sin(t * 3 + i + k) * 2, s * 2.0);
    ctx.restore();
  }

  function dragonAt(sT) {
    var a = sT - 0.7;
    return [-100 + a * 168, 450 + 96 * Math.sin(a * 2.7) + 30 * Math.sin(a * 4.9 + 1)];
  }

  // Lunar New Year: red lanterns drop in, a dragon dances across chasing a pearl.
  function lunar(t) {
    dusk('rgba(64,6,14,0.9)', 'rgba(120,16,20,0.82)');
    fireworks2(t, [[1.3, 95, 250, '255,205,90', 44, 0.8, 0], [2.6, 290, 300, '255,205,90', 50, 0.85, 1], [3.7, 150, 210, '255,120,90', 44, 0.8, 2]]);
    for (var k = 0; k < 26; k++) {
      var tw = Math.sin(t * 4 + k * 1.9);
      if (tw < 0) continue;
      ctx.fillStyle = 'rgba(255,214,120,' + tw * 0.8 + ')';
      sparkle(R(k, 321) * W, R(k, 322) * H, 2 + R(k, 323) * 3.5);
    }
    var N = 30, gap = 0.052, P = [];
    for (var i = 0; i < N; i++) P.push(dragonAt(t - i * gap));
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    // Tail flame.
    var T1 = P[N - 1], T2 = P[N - 2], ta = Math.atan2(T1[1] - T2[1], T1[0] - T2[0]);
    ctx.save(); ctx.translate(T1[0], T1[1]); ctx.rotate(ta);
    ctx.fillStyle = '#f2b632'; poly([[0, -5], [20, -10 + Math.sin(t * 9) * 3], [12, 0], [24, 6 + Math.sin(t * 9 + 1) * 3], [0, 5]]);
    ctx.restore();
    for (var j = N - 1; j >= 1; j--) {
      var p = P[j], q = P[j - 1], an = Math.atan2(q[1] - p[1], q[0] - p[0]), r = Math.max(7, 22 - j * 0.5);
      ctx.save(); ctx.translate(p[0], p[1]); ctx.rotate(an);
      if (j % 2 === 0) { ctx.fillStyle = '#f2b632'; poly([[-r * 0.5, -r * 0.7], [0, -r * 1.75], [r * 0.6, -r * 0.7]]); }
      ctx.fillStyle = '#f7cf5a'; oval(0, r * 0.38, r * 0.9, r * 0.8);
      ctx.fillStyle = '#d8232a'; oval(0, -r * 0.12, r, r * 0.9);
      ctx.strokeStyle = 'rgba(242,182,50,0.85)'; ctx.lineWidth = 1.1;
      ctx.beginPath(); ctx.arc(-r * 0.2, -r * 0.1, r * 0.55, -1.1, 1.1); ctx.stroke();
      if (j === 6 || j === 17) {
        ctx.strokeStyle = '#b5161d'; ctx.lineWidth = 3.2; var lg = Math.sin(t * 10 + j) * 5;
        ctx.beginPath(); ctx.moveTo(0, r * 0.6); ctx.lineTo(4 + lg, r * 0.6 + 12); ctx.lineTo(10 + lg, r * 0.6 + 13); ctx.stroke();
      }
      ctx.restore();
    }
    var h = P[0], h1 = P[1], ha = Math.atan2(h[1] - h1[1], h[0] - h1[0]);
    // The pearl it chases.
    var px = h[0] + Math.cos(ha) * 88, py = h[1] + Math.sin(ha) * 88 + Math.sin(t * 6) * 6;
    var pg = ctx.createRadialGradient(px, py, 0, px, py, 26);
    pg.addColorStop(0, 'rgba(255,240,180,0.9)'); pg.addColorStop(1, 'rgba(255,220,120,0)');
    ctx.fillStyle = pg; ctx.fillRect(px - 26, py - 26, 52, 52);
    ctx.fillStyle = '#fff6d2'; oval(px, py, 7.5, 7.5);
    ctx.fillStyle = 'rgba(255,255,255,0.95)'; sparkle(px, py, 13 + Math.sin(t * 9) * 3);
    ctx.save(); ctx.translate(h[0], h[1]); ctx.rotate(ha); ctx.scale(1.75, 1.75);
    ctx.fillStyle = '#f2b632';
    poly([[-4, -15], [-22, -22], [-13, -8], [-27, -3], [-13, 3], [-24, 14], [-4, 13]]);
    ctx.strokeStyle = '#f2b632'; ctx.lineWidth = 2.4;
    seg(0, -11, -10, -27); seg(-6, -20, -14, -19); seg(6, -12, 1, -29); seg(3, -22, 9, -25);
    var jaw = 0.18 + 0.14 * Math.sin(t * 7);
    ctx.fillStyle = '#b5161d'; ctx.save(); ctx.translate(8, 8); ctx.rotate(jaw); oval(11, 2, 11, 4.5); ctx.restore();
    ctx.fillStyle = '#d8232a'; oval(4, 0, 17, 13); oval(21, 1, 11, 7.5);
    ctx.fillStyle = '#ffffff'; poly([[22, 7], [25, 12], [27, 7]]); poly([[15, 8], [18, 13], [20, 8]]);
    ctx.fillStyle = '#f2b632'; poly([[1, -13], [15, -11], [6, -5]]); poly([[8, 12], [13, 25], [18, 13]]);
    ctx.fillStyle = '#ffffff'; oval(9, -4.5, 4.4, 4.4);
    ctx.fillStyle = '#1b1026'; oval(10.3, -4.5, 2.1, 2.1); oval(28.5, -1.5, 1.2, 1.2);
    ctx.strokeStyle = '#f2b632'; ctx.lineWidth = 1.4;
    var w = Math.sin(t * 5) * 5;
    ctx.beginPath(); ctx.moveTo(27, 3); ctx.quadraticCurveTo(42, -12 + w, 50, 2 + w); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(26, 5); ctx.quadraticCurveTo(40, 16 - w, 46, 22 - w); ctx.stroke();
    ctx.restore();
    var drop = ease(t / 0.8), LX = [[46, 46, 19], [136, 78, 23], [240, 58, 21], [330, 88, 18]];
    for (var l = 0; l < LX.length; l++) lantern(LX[l][0], LX[l][1] * drop - 80 * (1 - drop), LX[l][2], t, l);
  }

  function heart(x, y, s, rot, fill) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot || 0);
    ctx.fillStyle = fill;
    ctx.beginPath(); ctx.moveTo(0, 0.9 * s);
    ctx.bezierCurveTo(-1.35 * s, 0.05 * s, -0.75 * s, -1.0 * s, 0, -0.35 * s);
    ctx.bezierCurveTo(0.75 * s, -1.0 * s, 1.35 * s, 0.05 * s, 0, 0.9 * s);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.4)'; oval(-0.42 * s, -0.36 * s, 0.14 * s, 0.22 * s, -0.6);
    ctx.restore();
  }

  // Valentine's Day: hearts float up, one big heart beats, an arrow goes through it and it bursts.
  function valentine(t) {
    dusk('rgba(255,120,150,0.20)', 'rgba(255,150,170,0.34)');
    var C = ['#e8314f', '#f0577a', '#ff8fab', '#d81e5b', '#ff6f91'];
    for (var i = 0; i < 26; i++) {
      var st = R(i, 331) * 3.4, a = t - st;
      if (a < 0) continue;
      var s = 7 + R(i, 332) * 13, y = H + 30 - a * (150 + R(i, 333) * 120);
      if (y < -40) continue;
      heart(R(i, 334) * W + Math.sin(a * (1.4 + R(i, 335)) + i) * 22, y, s, Math.sin(a * 2 + i) * 0.25, C[i % C.length]);
    }
    var HX = W / 2, HY = 330, HIT = 2.75;
    if (t > 1.1 && t < HIT) {
      var grow = ease((t - 1.1) / 0.45), beat = 1 + 0.09 * Math.max(0, Math.sin((t - 1.1) * 9.5)) * Math.max(0, Math.sin((t - 1.1) * 4.75));
      var g = ctx.createRadialGradient(HX, HY, 0, HX, HY, 150);
      g.addColorStop(0, 'rgba(255,90,130,' + 0.4 * grow + ')'); g.addColorStop(1, 'rgba(255,90,130,0)');
      ctx.fillStyle = g; ctx.fillRect(HX - 150, HY - 150, 300, 300);
      heart(HX, HY - 8, 62 * grow * beat, 0, '#e8314f');
    }
    var ap = (t - 2.25) / 0.9;
    if (ap > 0 && ap < 1) {
      var ax = -130 + ap * (W + 260), ay = HY + 22 - ap * 44;
      ctx.save(); ctx.translate(ax, ay); ctx.rotate(-0.12);
      ctx.strokeStyle = '#b07a2e'; ctx.lineWidth = 3; ctx.lineCap = 'round'; seg(-70, 0, 60, 0);
      ctx.fillStyle = '#f2b632'; poly([[58, -9], [80, 0], [58, 9]]);
      ctx.fillStyle = '#ff8fab'; poly([[-70, 0], [-84, -10], [-66, -10], [-56, 0]]); poly([[-70, 0], [-84, 10], [-66, 10], [-56, 0]]);
      ctx.restore();
    }
    var b = t - HIT;
    if (b > 0 && b < 1.9) {
      var fade = clamp(1 - b / 1.8), base = ctx.globalAlpha;
      if (b < 0.18) {
        var fg = ctx.createRadialGradient(HX, HY, 0, HX, HY, 120);
        fg.addColorStop(0, 'rgba(255,255,255,' + (1 - b / 0.18) * 0.9 + ')'); fg.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = fg; ctx.fillRect(HX - 120, HY - 120, 240, 240);
      }
      ctx.globalAlpha = base * fade;
      for (var k = 0; k < 34; k++) {
        var ang = Math.PI * 2 * k / 34 + R(k, 341) * 0.4, v = 120 + R(k, 342) * 190, kk = (1 - Math.exp(-2.2 * b)) / 2.2;
        heart(HX + Math.cos(ang) * v * kk, HY + Math.sin(ang) * v * kk + 60 * b * b, 6 + R(k, 343) * 10, b * (2 + R(k, 344) * 3) * (k % 2 ? 1 : -1), C[k % C.length]);
      }
      ctx.globalAlpha = base;
    }
  }

  var DRAW = { rain: rain, storm: storm, snow: snow, sun: sun, heat: heat, fog: fog, wind: wind, night: night, rainbow: rainbow,
    xmas: xmas2, newyear: newyear2, lunar: lunar, valentine: valentine, birthday: birthday };

  function clear() { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); }

  function draw(m, t) {
    clear();
    var fn = DRAW[m];
    if (!fn) return;
    var e = env(t);
    if (e <= 0) return;
    ctx.setTransform(K, 0, 0, K, 0, 0);
    ctx.globalAlpha = e;
    fn(t);
    ctx.globalAlpha = 1;
  }

  function finish() {
    raf = 0; clear();
    var cb = onDone; onDone = null; mode = null;
    if (cb) cb();
  }

  function frame(now) {
    var t = (now - t0) / 1000;
    if (t >= endTime()) { finish(); return; }
    draw(mode, t);
    raf = requestAnimationFrame(frame);
  }

  return {
    /** Play `kind` once from the start; `done` is called when it has faded out. */
    play: function (kind, done) {
      if (raf) cancelAnimationFrame(raf);
      if (!DRAW[kind]) { if (done) done(); return; }
      mode = kind; skipAt = -1; onDone = done || null; t0 = performance.now(); raf = requestAnimationFrame(frame);
    },
    /** Fade out now (a tap). Does nothing once the normal fade has begun. */
    skip: function () { if (raf && mode && skipAt < 0) { var t = (performance.now() - t0) / 1000; if (t < dur() - 1.1) skipAt = t; } },
    /** Draw one frozen frame of `kind` at `t` seconds. */
    still: function (kind, t) { mode = kind; skipAt = -1; draw(kind, t); },
    resize: fit,
    stop: function () { if (raf) cancelAnimationFrame(raf); raf = 0; onDone = null; mode = null; clear(); }
  };
}
