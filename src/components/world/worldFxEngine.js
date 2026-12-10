// ── The world map's one-time animations: the drawing ──────────────────────
// Seventeen short scenes drawn on one canvas over the world map, each the first time something
// happens (Brennan approved them from the mock, 9 Dec 2026). Which one plays and when is
// lib/world/milestones.ts; the wiring, and where each lands, is WorldFx.tsx.
//
// Like the weather engine (components/fx/engine.js): every position is a pure function of the
// time `t` and a fixed pseudo-random table, so any frame can be drawn on its own (the test does).
// Unlike it, these land on real pins: the stage gives the screen points (the pin, home, the
// equator as the globe draws it), so nothing lands off the globe. The drawing is in a space
// 375 units across the SHORT side of the screen, so a phone held sideways gets the same sizes and
// the scene spreads into the width (W and H are that space's width and height).
//
// Plain JS on purpose: generated from the approved mock (scratchpad gen-worldfx.cjs); edit here.

export const WORLD_FX_KINDS = ['firstPin', 'firstWish', 'country', 'continent', 'booked', 'journeyEnd', 'milestone', 'open', 'far', 'south', 'cruise', 'seven', 'back', 'wishVisited', 'arctic', 'together', 'year'];
var LENGTH = { firstPin: 4.8, firstWish: 5.0, country: 5.4, continent: 5.4, booked: 5.4, journeyEnd: 5.6, milestone: 5.4, far: 5.8, south: 5.4, cruise: 5.6, seven: 5.4, back: 4.8, wishVisited: 5.0, arctic: 5.4, together: 5.0 };
/** Seconds the scene runs, fades included (the opening and the year depend on how many places). */
export function worldFxLength(kind, stage) {
  var n = stage && stage.pts ? stage.pts.length : 0;
  if (kind === 'open') return 2.5 + Math.min(n, 8) * 0.6 + 2.2;
  if (kind === 'year') return 0.6 + Math.min(0.62, 3.1 / Math.max(1, n - 1)) * Math.max(1, n - 1) + 2.4;
  return LENGTH[kind] || 0;
}

/**
 * @param {HTMLCanvasElement} cv
 * @param {{ width: number, height: number, dpr?: number }} size the viewport, in CSS pixels
 */
export function createWorldFx(cv, size) {
  var W = 375, H = 812, K = 1, U = 1, CX = 187.5, CY = 390;
  var ctx = cv.getContext('2d');
  var mode = null, raw = null, S = null, G = { cx: 187.5, cy: 405, r: 212 }, t0 = 0, raf = 0, skipAt = -1, onDone = null;
  function fit(s) {
    U = Math.min(s.width, s.height) / 375;
    var dpr = Math.min(s.dpr || 1, 2);
    W = s.width / U; H = s.height / U; K = U * dpr; CX = W / 2; CY = H * 0.48;
    cv.width = Math.round(s.width * dpr); cv.height = Math.round(s.height * dpr);
    if (raw) S = toSpace(raw);
  }
  // The stage arrives in CSS pixels; the scenes draw in the 375 space.
  function pt(p) { return p ? [p[0] / U, p[1] / U].concat(p.slice(2)) : null; }
  function toSpace(st) {
    var o = {}; for (var k in st) o[k] = st[k];
    o.P = pt(st.P) || [CX, CY]; o.home = pt(st.home);
    o.pts = (st.pts || []).map(pt); o.eq = (st.eq || []).map(pt); o.arc = (st.arc || []).map(pt);
    var g = st.globe || { cx: W * U / 2, cy: H * U / 2, r: Math.min(W, H) * U * 0.45 };
    G = { cx: g.cx / U, cy: g.cy / U, r: g.r / U };
    o.fill = st.fill || '#1D9E75'; o.icon = st.icon === undefined ? 'tick' : st.icon;
    o.text = st.text || ''; o.name = st.name || ''; o.stamp = (st.stamp || st.name || '').toUpperCase();
    o.year = String(st.year || new Date().getFullYear()); o.n = st.n || 0; o.km = st.km || 0;
    o.prev = st.prev || []; o.years = st.years || ['', '']; o.people = st.people || [];
    o.coords = st.coords || ''; o.stampTop = (st.stampTop || st.name || '').toUpperCase().slice(0, 12); o.dates = st.dates || '';
    return o;
  }
  fit(size);

  /** A line across the globe (the equator, the Arctic Circle) as the map draws it: its y at x. */
  function lineY(poly, x, fallback) {
    if (!poly || poly.length < 2) return fallback;
    if (x <= poly[0][0]) return poly[0][1];
    for (var i = 1; i < poly.length; i++) if (x <= poly[i][0]) { var a = poly[i - 1], b = poly[i], k = (x - a[0]) / ((b[0] - a[0]) || 1); return a[1] + (b[1] - a[1]) * k; }
    return poly[poly.length - 1][1];
  }
  /** A name in a set width: the font shrinks until it fits. */
  function fitText(text, x, y, maxW, size0, weight, family, align) {
    var sz = size0;
    ctx.font = weight + sz + 'px ' + family;
    while (sz > 9 && ctx.measureText(text).width > maxW) { sz -= 1; ctx.font = weight + sz + 'px ' + family; }
    ctx.textAlign = align || 'left'; ctx.fillText(text, x, y);
  }
  function env(t) {
    var d = worldFxLength(mode, raw), a = clamp(t / 0.3);
    var fadeStart = skipAt >= 0 ? skipAt : d - 0.9, fadeLen = skipAt >= 0 ? 0.35 : 0.9;
    return a * (t < fadeStart ? 1 : clamp(1 - (t - fadeStart) / fadeLen));
  }
  function endTime() { return skipAt >= 0 ? skipAt + 0.35 : worldFxLength(mode, raw); }

    // ── Helpers (the weather engine's: fixed randoms, so every play is the same) ──
    function R(i, k) { var x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); }
    function clamp(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
    function ease(v) { v = clamp(v); return v * v * (3 - 2 * v); }
    function out(v) { v = clamp(v); return 1 - Math.pow(1 - v, 3); }
    function inq(v) { v = clamp(v); return v * v * v; }
    function back(v) { v = clamp(v); var c = 1.70158, c3 = c + 1; return 1 + c3 * Math.pow(v - 1, 3) + c * Math.pow(v - 1, 2); }
    function lerp(a, b, v) { return a + (b - a) * v; }
    function oval(x, y, rx, ry, rot) { ctx.beginPath(); ctx.ellipse(x, y, Math.max(0, rx), Math.max(0, ry), rot || 0, 0, Math.PI * 2); ctx.fill(); }
    function rr(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
    function sparkle(x, y, r) {
      ctx.beginPath(); ctx.moveTo(x, y - r);
      ctx.quadraticCurveTo(x, y, x + r, y); ctx.quadraticCurveTo(x, y, x, y + r);
      ctx.quadraticCurveTo(x, y, x - r, y); ctx.quadraticCurveTo(x, y, x, y - r); ctx.fill();
    }
    function glow(x, y, r, rgb, a) {
      var g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(' + rgb + ',' + a + ')'); g.addColorStop(1, 'rgba(' + rgb + ',0)');
      ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    function wash(c) { ctx.fillStyle = c; ctx.fillRect(0, 0, W, H); }

    var INK = '#1A1A2E', GREEN = '#1D9E75', PERI = '#7C83D6', CLAY = '#B0541F', GOLD = '#F2B544';
    var PIN = new Path2D('M13 31s10.5-9.8 10.5-18A10.5 10.5 0 002.5 13c0 8.2 10.5 18 10.5 18z');
    var HEART_I = new Path2D('M13 19s-4.6-2.8-4.6-6.1A2.6 2.6 0 0113 11.4a2.6 2.6 0 014.6 1.5c0 3.3-4.6 6.1-4.6 6.1z');
    var TICK_I = new Path2D('M8.5 13.5l3 3 6-6');
    var PLANE = new Path2D('M21 16v-2l-8-5V3.5a1.5 1.5 0 00-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z');

    /** A Roam pin, tip at (x, y). icon: 'heart' | 'tick' | 'plane' | null; tickP draws the tick part-way. */
    function pin(x, y, s, fill, icon, sx, sy, tickP) {
      ctx.save(); ctx.translate(x, y); ctx.scale(s * (sx || 1), s * (sy || 1)); ctx.translate(-13, -31);
      ctx.shadowColor = 'rgba(0,0,0,0.25)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 2;
      ctx.fillStyle = fill; ctx.fill(PIN); ctx.shadowColor = 'transparent';
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.6; ctx.stroke(PIN);
      if (icon === 'heart') { ctx.fillStyle = '#fff'; ctx.fill(HEART_I); }
      if (icon === 'tick') {
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        if (tickP !== undefined) { ctx.setLineDash([14, 14]); ctx.lineDashOffset = 14 * (1 - clamp(tickP)); }
        ctx.stroke(TICK_I); ctx.setLineDash([]);
      }
      if (icon === 'plane') { ctx.save(); ctx.translate(6.4, 6.2); ctx.scale(0.55, 0.55); ctx.fillStyle = '#fff'; ctx.fill(PLANE); ctx.restore(); }
      ctx.restore();
    }
    /** The pop a pin makes as it lands: squash and stretch that settles. */
    function squash(a) { var w = Math.exp(-7 * a) * Math.sin(a * 22) * 0.32; return [1 + w, 1 - w]; }
    function rings(x, y, a, rgb, n) {
      ctx.lineWidth = 2;
      for (var i = 0; i < (n || 2); i++) {
        var b = a - i * 0.16; if (b < 0 || b > 1.1) continue;
        var r = 8 + out(b / 1.1) * 70;
        ctx.strokeStyle = 'rgba(' + rgb + ',' + 0.8 * (1 - b / 1.1) + ')';
        ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.38, 0, 0, Math.PI * 2); ctx.stroke();
      }
    }
    function burst(x, y, a, n, cols, speed, seed) {
      if (a < 0 || a > 1.3) return;
      var f = clamp(1 - a / 1.3);
      for (var i = 0; i < n; i++) {
        var ang = Math.PI * 2 * i / n + R(i, seed) * 0.5, v = (speed || 120) * (0.6 + R(i, seed + 1) * 0.6);
        var k = (1 - Math.exp(-3 * a)) / 3;
        ctx.fillStyle = cols[i % cols.length]; ctx.globalAlpha *= f;
        sparkle(x + Math.cos(ang) * v * k, y + Math.sin(ang) * v * k + 30 * a * a, (2 + R(i, seed + 2) * 3.5) * (0.5 + f * 0.5));
        ctx.globalAlpha /= f;
      }
    }
    /** The toast that names what happened: Roam's navy pill, springing up. */
    function pill(text, t, at) {
      if (t < at) return;
      var p = clamp((t - at) / 0.55), y = H - 104 + (1 - back(p)) * 50;
      ctx.save(); ctx.globalAlpha *= clamp(p * 2);
      ctx.font = '600 15px "DM Sans", system-ui, sans-serif';
      var w = ctx.measureText(text).width + 40;
      ctx.shadowColor = 'rgba(0,0,0,0.25)'; ctx.shadowBlur = 18; ctx.shadowOffsetY = 6;
      ctx.fillStyle = INK; rr(W / 2 - w / 2, y, w, 42, 21); ctx.fill();
      ctx.shadowColor = 'transparent'; ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(text, W / 2, y + 21.5);
      ctx.restore();
    }
    function paperPlane(x, y, rot, s) {
      ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s, s);
      ctx.shadowColor = 'rgba(0,0,0,0.22)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 6;
      ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.moveTo(18, 0); ctx.lineTo(-14, -11); ctx.lineTo(-7, 0); ctx.lineTo(-14, 11); ctx.closePath(); ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = '#d9dce6'; ctx.beginPath(); ctx.moveTo(18, 0); ctx.lineTo(-7, 0); ctx.lineTo(-14, 11); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#b8bccb'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(18, 0); ctx.lineTo(-7, 0); ctx.stroke();
      ctx.restore();
    }
    function jet(x, y, rot, s, col) {
      ctx.save(); ctx.translate(x, y); ctx.rotate(rot + Math.PI / 2); ctx.scale(s, s); ctx.translate(-12, -12);
      ctx.shadowColor = 'rgba(0,0,0,0.3)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 4;
      ctx.fillStyle = col || INK; ctx.fill(PLANE); ctx.restore();
    }
    function cloud(x, y, s, a) {
      ctx.save(); ctx.globalAlpha *= a; ctx.fillStyle = '#ffffff';
      oval(x, y, 46 * s, 20 * s); oval(x - 30 * s, y + 6 * s, 30 * s, 15 * s); oval(x + 32 * s, y + 5 * s, 34 * s, 16 * s); oval(x + 6 * s, y - 14 * s, 28 * s, 18 * s);
      ctx.restore();
    }
    function confetti(t, from, n, cols, seed) {
      for (var i = 0; i < n; i++) {
        var st = from + R(i, seed) * 1.4, a = t - st; if (a < 0) continue;
        var x = R(i, seed + 1) * W + Math.sin(a * (2 + R(i, seed + 2) * 3) + i) * 22, y = -16 + a * (180 + R(i, seed + 3) * 190);
        if (y > H + 20) continue;
        ctx.save(); ctx.translate(x, y); ctx.rotate(a * (3 + R(i, seed + 4) * 6) + i); ctx.scale(1, Math.cos(a * (5 + R(i, seed + 5) * 5) + i));
        ctx.fillStyle = cols[i % cols.length]; var w = 5 + R(i, seed + 6) * 5;
        if (i % 4 === 0) { ctx.beginPath(); ctx.arc(0, 0, w * 0.45, 0, Math.PI * 2); ctx.fill(); } else ctx.fillRect(-w / 2, -w * 0.3, w, w * 0.6);
        ctx.restore();
      }
    }
    function heart(x, y, s, rot, fill) {
      ctx.save(); ctx.translate(x, y); ctx.rotate(rot || 0); ctx.fillStyle = fill;
      ctx.beginPath(); ctx.moveTo(0, 0.9 * s);
      ctx.bezierCurveTo(-1.35 * s, 0.05 * s, -0.75 * s, -1.0 * s, 0, -0.35 * s);
      ctx.bezierCurveTo(0.75 * s, -1.0 * s, 1.35 * s, 0.05 * s, 0, 0.9 * s); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.4)'; oval(-0.42 * s, -0.36 * s, 0.14 * s, 0.22 * s, -0.6);
      ctx.restore();
    }

    // ── 1. First pin: a paper plane loops in and lands as the pin ──
    function s1(t) {
      var T = S.P;
      function pos(u) {
        var x = -40 + 290 * u - 78 * Math.sin(2 * Math.PI * (u - 0.5));
        var y = 740 - 480 * u - 60 * (1 + Math.cos(2 * Math.PI * (u - 0.5)));
        return [x * W / 375, y * H / 812];
      }
      function at(tt) {
        if (tt < 2.0) return pos(out(clamp((tt - 0.15) / 1.85)) );
        var d = inq(clamp((tt - 2.0) / 0.45)), e = pos(1);
        return [lerp(e[0], T[0], d), lerp(e[1], T[1] - 18, d)];
      }
      var LAND = 2.45;
      if (t > 0.15 && t < LAND) {
        for (var k = 1; k < 46; k++) {
          var tk = t - k * 0.025; if (tk < 0.15) break;
          var a = at(tk), b = at(tk + 0.025);
          ctx.strokeStyle = 'rgba(26,26,46,' + 0.45 * (1 - k / 46) + ')'; ctx.lineWidth = 2; ctx.setLineDash([3, 5]);
          ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
        }
        ctx.setLineDash([]);
        var p = at(t), q = at(t + 0.01);
        paperPlane(p[0], p[1], Math.atan2(q[1] - p[1], q[0] - p[0]), 1.15);
      }
      var a2 = t - LAND;
      if (a2 > 0) {
        glow(T[0], T[1] - 14, 70, '29,158,117', 0.35 * clamp(1 - a2 / 2));
        rings(T[0], T[1], a2, '29,158,117', 3);
        burst(T[0], T[1] - 16, a2, 18, ['#F2B544', '#ffffff', '#1D9E75'], 130, 11);
        var sq = squash(a2);
        pin(T[0], T[1], 1.25 * back(clamp(a2 / 0.3)), S.fill, S.icon, sq[0], sq[1]);
      }
      pill(S.text, t, 2.9);
    }

    // ── 2. First wishlist place: hearts swirl in and become the pin ──
    function s2(t) {
      wash('rgba(124,131,214,' + 0.12 * ease(t / 0.6) + ')');
      var T = S.P, C = ['#7C83D6', '#A9AEEA', '#5D64C2', '#C9CCF4', '#e8314f'];
      for (var i = 0; i < 38; i++) {
        var st = R(i, 21) * 0.9, p = (t - st) / 1.55; if (p < 0 || p >= 1) continue;
        var th = R(i, 22) * Math.PI * 2 + (1 - p) * 3.4 * (i % 2 ? 1 : -1), r = (360 + R(i, 23) * 260) * Math.pow(1 - ease(p), 1.25);
        heart(T[0] + Math.cos(th) * r, T[1] - 30 + Math.sin(th) * r * 0.85, (7 + R(i, 24) * 9) * (0.4 + 0.6 * (1 - p)), th, C[i % C.length]);
      }
      var HB = 1.7, POP = 2.75;
      if (t > HB && t < POP) {
        var g = ease((t - HB) / 0.35), beat = 1 + 0.1 * Math.max(0, Math.sin((t - HB) * 10)) * Math.max(0, Math.sin((t - HB) * 5));
        glow(T[0], T[1] - 40, 120, '124,131,214', 0.45 * g);
        var shrink = t > POP - 0.2 ? 1 - ease((t - (POP - 0.2)) / 0.2) * 0.75 : 1;
        heart(T[0], T[1] - 40, 46 * g * beat * shrink, 0, PERI);
      }
      var a = t - POP;
      if (a > 0) {
        for (var k = 0; k < 14; k++) {
          if (a > 1.4) break;
          var ang = Math.PI * 2 * k / 14, v = 90 + R(k, 25) * 50, kk = (1 - Math.exp(-3 * a)) / 3, f = clamp(1 - a / 1.4);
          ctx.globalAlpha *= f; heart(T[0] + Math.cos(ang) * v * kk, T[1] - 18 + Math.sin(ang) * v * kk, 5 + R(k, 26) * 4, a * 3, C[k % 4]); ctx.globalAlpha /= f;
        }
        rings(T[0], T[1], a, '124,131,214', 2);
        var sq = squash(a); pin(T[0], T[1], 1.3 * back(clamp(a / 0.3)), PERI, 'heart', sq[0], sq[1]);
      }
      pill(S.text, t, 3.1);
    }

    // ── 3. New country: a postcard flies in, is postmarked, and drops the pin ──
    function s3(t) {
      var T = S.P, fly = clamp((t - 2.75) / 0.6);
      if (t < 3.35) {
        var p = out(clamp((t - 0.15) / 1.0));
        var x = lerp(W + 185, CX, p), y = lerp(CY - 140, CY, p) + Math.sin(t * 2.2) * 3, rot = lerp(0.7, -0.06, p), sx = lerp(0.3, 1, p);
        if (fly > 0) { var f = inq(fly); x = lerp(CX, T[0], f); y = lerp(CY, T[1] - 20, f); rot = -0.06 + f * 2.5; sx = 1 - f * 0.95; }
        ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(sx, fly > 0 ? sx : 1);
        ctx.shadowColor = 'rgba(0,0,0,0.25)'; ctx.shadowBlur = 24; ctx.shadowOffsetY = 12;
        ctx.fillStyle = '#FBF7EE'; rr(-135, -88, 270, 176, 6); ctx.fill(); ctx.shadowColor = 'transparent';
        ctx.strokeStyle = 'rgba(176,84,31,0.35)'; ctx.lineWidth = 1; rr(-127, -80, 254, 160, 4); ctx.stroke();
        ctx.fillStyle = INK; ctx.font = 'italic 700 36px Georgia, serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
        fitText(S.name, -112, -14, 150, 36, 'italic 700 ', 'Georgia, serif');
        ctx.font = '500 11px "DM Sans", sans-serif'; ctx.fillStyle = '#6b6f7a'; ctx.fillText(S.coords, -110, 8);
        ctx.strokeStyle = 'rgba(26,26,46,0.18)'; ctx.lineWidth = 1;
        for (var l = 0; l < 3; l++) { ctx.beginPath(); ctx.moveTo(-110, 32 + l * 16); ctx.lineTo(20, 32 + l * 16); ctx.stroke(); }
        // The stamp: scalloped edge, a tiny volcano.
        ctx.save(); ctx.translate(82, -40);
        ctx.fillStyle = '#ffffff'; ctx.fillRect(-28, -33, 56, 66);
        ctx.fillStyle = '#FBF7EE'; for (var e = 0; e < 7; e++) { oval(-28 + e * 9.3, -33, 3, 3); oval(-28 + e * 9.3, 33, 3, 3); } for (var e2 = 0; e2 < 8; e2++) { oval(-28, -33 + e2 * 9.4, 3, 3); oval(28, -33 + e2 * 9.4, 3, 3); }
        ctx.fillStyle = '#8ECDF0'; ctx.fillRect(-22, -27, 44, 54);
        ctx.fillStyle = GREEN; ctx.beginPath(); ctx.moveTo(-22, 27); ctx.lineTo(-4, -4); ctx.lineTo(6, 6); ctx.lineTo(14, -2); ctx.lineTo(22, 27); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(-9, 4); ctx.lineTo(-4, -4); ctx.lineTo(1, 2); ctx.closePath(); ctx.fill();
        ctx.fillStyle = GOLD; oval(10, -16, 6, 6);
        ctx.restore();
        // The postmark lands with a thunk.
        var pm = clamp((t - 1.45) / 0.18);
        if (pm > 0) {
          var ps = lerp(1.6, 1, out(pm));
          ctx.save(); ctx.translate(58, -18); ctx.scale(ps, ps); ctx.rotate(-0.25); ctx.globalAlpha *= pm;
          ctx.strokeStyle = 'rgba(26,26,46,0.62)'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(0, 0, 25, 0, Math.PI * 2); ctx.stroke();
          ctx.beginPath(); ctx.arc(0, 0, 19, 0, Math.PI * 2); ctx.stroke();
          ctx.font = '700 8px "DM Sans", sans-serif'; ctx.fillStyle = 'rgba(26,26,46,0.7)'; ctx.textAlign = 'center'; ctx.fillText(S.stampTop, 0, -3); ctx.fillText(S.year, 0, 8);
          for (var wv = 0; wv < 3; wv++) {
            ctx.beginPath();
            for (var xx = 30; xx < 96; xx += 3) { var yy = -9 + wv * 9 + Math.sin(xx * 0.18) * 3; if (xx === 30) ctx.moveTo(xx, yy); else ctx.lineTo(xx, yy); }
            ctx.stroke();
          }
          ctx.restore();
        }
        ctx.restore();
      }
      var a = t - 3.35;
      if (a > 0) {
        glow(T[0], T[1] - 14, 60, '29,158,117', 0.4 * clamp(1 - a / 1.6));
        rings(T[0], T[1], a, '29,158,117', 2);
        burst(T[0], T[1] - 14, a, 14, ['#ffffff', '#F2B544'], 100, 31);
        var sq = squash(a); pin(T[0], T[1], 1.2 * back(clamp(a / 0.3)), S.fill, S.icon, sq[0], sq[1]);
      }
      pill(S.text, t, 3.55);
    }

    // ── 4. New continent: the passport opens and is stamped ──
    function s4(t) {
      wash('rgba(16,18,38,' + 0.42 * ease(t / 0.5) + ')');
      var up = out(clamp((t - 0.1) / 0.7)), cy = lerp(H + 160, CY, up);
      var open = ease(clamp((t - 0.95) / 0.6));
      ctx.save(); ctx.translate(CX - 187, cy - 400);
      // Right page (always there under the cover), then left page as the cover swings.
      function page(x0, w) {
        ctx.fillStyle = '#FBF7EE'; rr(x0, 295, w, 210, 6); ctx.fill();
        ctx.strokeStyle = 'rgba(124,131,214,0.18)'; ctx.lineWidth = 1;
        for (var g = 0; g < 9; g++) { ctx.beginPath(); for (var x = x0 + 8; x < x0 + w - 8; x += 4) { var y = 310 + g * 22 + Math.sin(x * 0.09 + g) * 4; if (x === x0 + 8) ctx.moveTo(x, y); else ctx.lineTo(x, y); } ctx.stroke(); }
      }
      ctx.shadowColor = 'rgba(0,0,0,0.4)'; ctx.shadowBlur = 30; ctx.shadowOffsetY = 16;
      ctx.fillStyle = '#16223F'; rr(lerp(112, 32, open), 290, lerp(152, 312, open), 220, 10); ctx.fill(); ctx.shadowColor = 'transparent';
      var hinge = lerp(112, 187, open);
      page(hinge, 152);
      if (open > 0.5) {
        page(hinge - 152, 152);
        // Two older stamps on the left page.
        ctx.save(); ctx.translate(hinge - 96, 360); ctx.rotate(0.2); ctx.strokeStyle = 'rgba(29,158,117,0.45)'; ctx.lineWidth = 2; rr(-34, -20, 68, 40, 6); ctx.stroke();
        ctx.fillStyle = 'rgba(29,158,117,0.5)'; ctx.font = '700 12px "DM Sans", sans-serif'; ctx.textAlign = 'center'; ctx.fillText(S.prev[0] || '', 0, 4); ctx.restore();
        ctx.save(); ctx.translate(hinge - 70, 445); ctx.rotate(-0.15); ctx.strokeStyle = 'rgba(124,131,214,0.55)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 26, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = 'rgba(124,131,214,0.6)'; ctx.font = '700 9px "DM Sans", sans-serif'; ctx.textAlign = 'center'; ctx.fillText(S.prev[1] || '', 0, 3); ctx.restore();
      }
      // The cover, hinged at the spine.
      var cw = 152 * Math.cos(open * Math.PI);
      ctx.save(); ctx.translate(hinge, 0);
      if (cw > 0) {
        ctx.fillStyle = '#1E2A4A'; rr(0, 295, cw, 210, 8); ctx.fill();
        ctx.save(); ctx.translate(cw / 2, 380); ctx.scale(cw / 152, 1);
        ctx.strokeStyle = '#D9B86A'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(0, 0, 26, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.ellipse(0, 0, 12, 26, 0, 0, Math.PI * 2); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-26, 0); ctx.lineTo(26, 0); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-23, -12); ctx.lineTo(23, -12); ctx.moveTo(-23, 12); ctx.lineTo(23, 12); ctx.stroke();
        ctx.fillStyle = '#D9B86A'; ctx.font = '700 12px "DM Sans", sans-serif'; ctx.textAlign = 'center'; ctx.fillText('P A S S P O R T', 0, 62);
        ctx.restore();
      } else if (open < 0.98) { ctx.fillStyle = '#EDE6D6'; rr(cw, 295, -cw, 210, 8); ctx.fill(); }
      ctx.restore();
      // The rubber stamp comes down, slams, lifts.
      var SL = 2.3, SX = 262, SY = 400;
      var down = t < SL ? inq(clamp((t - 1.6) / (SL - 1.6))) : 1 - out(clamp((t - SL - 0.15) / 0.5));
      if (t > 1.6 && t < SL + 0.7) {
        var hy = lerp(-120, SY - 44, down);
        ctx.fillStyle = 'rgba(0,0,0,' + 0.25 * down + ')'; oval(SX, SY + 4, 46 * (0.5 + down * 0.5), 14 * (0.5 + down * 0.5));
        ctx.fillStyle = '#8A5A3B'; rr(SX - 13, hy - 70, 26, 56, 10); ctx.fill(); oval(SX, hy - 74, 20, 16);
        ctx.fillStyle = '#5c3b26'; rr(SX - 40, hy - 16, 80, 18, 4); ctx.fill();
        ctx.fillStyle = '#2b2b2b'; rr(SX - 44, hy + 2, 88, 10, 3); ctx.fill();
      }
      if (t > SL) {
        var a = t - SL, ink = clamp(a / 0.08);
        ctx.save(); ctx.translate(SX, SY + 8); ctx.rotate(-0.18); ctx.globalAlpha *= ink;
        ctx.strokeStyle = CLAY; ctx.fillStyle = CLAY;
        for (var ring = 0; ring < 2; ring++) {
          var rad = ring ? 36 : 46; ctx.lineWidth = ring ? 2 : 3.2; ctx.beginPath();
          for (var s = 0; s <= 60; s++) { var an = s / 60 * Math.PI * 2, jr = rad + (R(s, 41 + ring) - 0.5) * 2.2; if (s === 0) ctx.moveTo(Math.cos(an) * jr, Math.sin(an) * jr); else ctx.lineTo(Math.cos(an) * jr, Math.sin(an) * jr); }
          ctx.stroke();
        }
        ctx.textAlign = 'center'; ctx.font = '800 22px "DM Sans", sans-serif'; fitText(S.stamp, 0, 4, 64, 22, '800 ', '"DM Sans", sans-serif', 'center');
        ctx.font = '700 9px "DM Sans", sans-serif'; ctx.fillText('CONTINENT ' + S.n + ' / 7', 0, 20); ctx.fillText('★  ' + S.year + '  ★', 0, -18);
        for (var d = 0; d < 26; d++) { var dr = 48 + R(d, 44) * 22, da = R(d, 45) * Math.PI * 2; ctx.globalAlpha = ink * (0.25 + R(d, 46) * 0.5); oval(Math.cos(da) * dr, Math.sin(da) * dr, 0.8 + R(d, 47) * 1.6, 0.8 + R(d, 47) * 1.6); }
        ctx.restore();
        burst(SX, SY, a, 16, ['rgba(255,255,255,0.9)', '#F2B544'], 150, 48);
      }
      ctx.restore();
      pill(S.text, t, 3.0);
    }
    function shakeAt(t) {
      if (mode !== 'continent' || t < 2.3 || t > 2.85) return [0, 0];
      var a = t - 2.3, m = 8 * Math.exp(-9 * a);
      return [Math.sin(a * 70) * m, Math.cos(a * 55) * m * 0.7];
    }

    // ── 5. Wishlist → booked: a boarding pass prints, the pin flips, the plane takes off ──
    function s5(t) {
      wash('rgba(247,246,243,' + 0.62 * ease(t / 0.5) + ')');
      ctx.save(); ctx.translate(CX - 187, CY - 70 - 330);
      var P = [187, 330], SZ = 2.5;
      // The pass prints out of the pin's foot, then the stub tears off.
      var pr = out(clamp((t - 0.75) / 0.9)), TEAR = 1.95;
      if (pr > 0) {
        ctx.save(); ctx.beginPath(); ctx.rect(0, P[1] + 6, W, H); ctx.clip();
        var top = P[1] + 6 - 120 + pr * 128;
        ctx.shadowColor = 'rgba(0,0,0,0.18)'; ctx.shadowBlur = 16; ctx.shadowOffsetY = 6;
        ctx.fillStyle = '#ffffff'; rr(77, top, 160, 120, 10); ctx.fill(); ctx.shadowColor = 'transparent';
        ctx.fillStyle = INK; ctx.font = '700 9px "DM Sans", sans-serif'; ctx.textAlign = 'left'; ctx.fillText('BOARDING PASS', 92, top + 22);
        fitText(S.name, 92, top + 54, 136, 24, '700 ', '"DM Sans", sans-serif');
        ctx.font = '500 10px "DM Sans", sans-serif'; ctx.fillStyle = '#6b6f7a'; ctx.textAlign = 'left'; ctx.fillText(S.dates, 92, top + 72);
        for (var b = 0; b < 30; b++) { ctx.fillStyle = INK; ctx.fillRect(92 + b * 4.5, top + 86, R(b, 51) > 0.5 ? 2.2 : 1, 20); }
        ctx.restore();
        // The stub, the part to the right of the perforation, tears away and falls.
        var a = t - TEAR;
        var stx = 245, sty = top;
        ctx.save();
        if (a > 0) { ctx.translate(stx + a * 60, sty + 60 + a * a * 420); ctx.rotate(a * 2.2); ctx.translate(-stx, -sty - 60); ctx.globalAlpha *= clamp(1 - a / 1.2); }
        else { ctx.beginPath(); ctx.rect(0, P[1] + 6, W, H); ctx.clip(); }
        if (pr > 0) {
          ctx.fillStyle = '#ffffff'; ctx.shadowColor = 'rgba(0,0,0,0.15)'; ctx.shadowBlur = 10; rr(240, sty, 48, 120, 8); ctx.fill(); ctx.shadowColor = 'transparent';
          ctx.fillStyle = PERI; ctx.font = '700 10px "DM Sans", sans-serif'; ctx.textAlign = 'center'; ctx.fillText(S.n > 1 ? 'PARTY' : 'GOING', 264, sty + 40); ctx.font = '700 18px "DM Sans", sans-serif'; ctx.fillText(S.n > 1 ? String(S.n) : '✓', 264, sty + 62);
          ctx.strokeStyle = 'rgba(26,26,46,0.25)'; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(240, sty + 6); ctx.lineTo(240, sty + 114); ctx.stroke(); ctx.setLineDash([]);
        }
        ctx.restore();
      }
      // The pin: heart, flipping to the plane.
      var popIn = back(clamp((t - 0.15) / 0.4)), FLIP = 2.1, fl = clamp((t - FLIP) / 0.4), c = Math.cos(fl * Math.PI);
      if (t > 0.15) {
        if (c > 0) pin(P[0], P[1], SZ * popIn, PERI, 'heart', Math.max(0.02, c), 1);
        else pin(P[0], P[1], SZ, INK, 'plane', Math.max(0.02, -c), 1);
      }
      if (fl >= 1) burst(P[0], P[1] - 40, t - FLIP - 0.4, 14, [GOLD, '#fff', PERI], 120, 52);
      // Take-off: a little jet climbs out to the top right with a contrail.
      var to = (t - 2.7) / 1.8;
      if (to > 0 && to < 1.2) {
        function jp(u) { u = clamp(u); return [P[0] + 30 + u * 260, P[1] - 50 - u * u * 360]; }
        var u = ease(to);
        for (var k = 1; k < 40; k++) {
          var uk = u - k * 0.012; if (uk < 0) break;
          var p1 = jp(uk), p2 = jp(uk + 0.012), fa = 0.5 * (1 - k / 40);
          ctx.strokeStyle = 'rgba(26,26,46,' + fa * 0.4 + ')'; ctx.lineWidth = 2.5 - k * 0.04;
          ctx.beginPath(); ctx.moveTo(p1[0] - 4, p1[1] + 3); ctx.lineTo(p2[0] - 4, p2[1] + 3); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(p1[0] + 4, p1[1] - 3); ctx.lineTo(p2[0] + 4, p2[1] - 3); ctx.stroke();
        }
        var j0 = jp(u), j1 = jp(u + 0.01);
        jet(j0[0], j0[1], Math.atan2(j1[1] - j0[1], j1[0] - j0[0]), 1.2 - u * 0.5);
        for (var cl = 0; cl < 3; cl++) cloud(330 - cl * 120 - to * (60 + cl * 30), 140 + cl * 70, 0.7 + cl * 0.15, 0.85 * clamp(to * 3) * clamp((1.2 - to) * 3));
      }
      ctx.restore();
      pill(S.text, t, 2.5);
    }

    // ── 6. A journey ends: the plane lands, the pin turns green, a sticker slaps on ──
    function s6(t) {
      var T = S.P, LAND = 2.0;
      var greenP = clamp((t - 2.2) / 0.35);
      if (t > 0.1) {
        var pulse = t > 2.2 ? 1 + 0.25 * Math.exp(-6 * (t - 2.2)) * Math.sin((t - 2.2) * 16) : 1;
        if (greenP < 1) pin(T[0], T[1], 1.25 * pulse, INK, 'plane');
        if (greenP > 0) { ctx.save(); ctx.globalAlpha *= greenP; pin(T[0], T[1], 1.25 * pulse, GREEN, 'tick', 1, 1, clamp((t - 2.45) / 0.35)); ctx.restore(); }
      }
      // The approach: big and close at first, settling onto the pin.
      var p = clamp((t - 0.1) / (LAND - 0.1)), u = ease(p);
      if (t < LAND + 0.5) {
        var x = lerp(-60, T[0] - 4, u), y = lerp(80, T[1] - 30, u), s = lerp(3.2, 0.9, u);
        if (t > LAND) { var after = t - LAND; x += after * 120; s *= clamp(1 - after / 0.5); }
        glow(x + 30 * s, y + 18 * s, 60 * s, '255,236,180', 0.35);
        ctx.save(); ctx.globalAlpha *= clamp(1 - Math.max(0, t - LAND) / 0.5);
        jet(x, y, Math.atan2(T[1] - 30 - 80, T[0] + 60), s, INK);
        ctx.restore();
      }
      var a = t - LAND;
      if (a > 0 && a < 1.6) {
        for (var i = 0; i < 9; i++) {
          var sa = a - i * 0.03; if (sa < 0) continue;
          ctx.fillStyle = 'rgba(210,210,215,' + 0.55 * clamp(1 - sa / 1.2) + ')';
          oval(T[0] + 10 + i * 9 + sa * 30, T[1] - 26 - sa * 18 - R(i, 61) * 8, 6 + sa * 22, 5 + sa * 15);
        }
      }
      if (t > 2.6) { rings(T[0], T[1], t - 2.6, '29,158,117', 3); burst(T[0], T[1] - 16, t - 2.6, 16, [GREEN, '#fff', GOLD], 140, 63); }
      // The luggage sticker.
      var st = clamp((t - 2.9) / 0.32);
      if (st > 0) {
        var sc = lerp(2.4, 1, back(st));
        ctx.save(); ctx.translate(T[0] + 64, T[1] - 82); ctx.rotate(0.12); ctx.scale(sc, sc); ctx.globalAlpha *= clamp(st * 3);
        ctx.shadowColor = 'rgba(0,0,0,0.25)'; ctx.shadowBlur = 10; ctx.shadowOffsetY = 4;
        ctx.fillStyle = '#ffffff'; rr(-52, -26, 104, 52, 14); ctx.fill(); ctx.shadowColor = 'transparent';
        ctx.fillStyle = CLAY; rr(-47, -21, 94, 42, 10); ctx.fill();
        ctx.fillStyle = GOLD; ctx.fillRect(-47, 9, 94, 5); ctx.fillStyle = '#ffffff'; ctx.fillRect(-47, 14, 94, 2);
        ctx.fillStyle = '#ffffff'; ctx.font = '800 20px "DM Sans", sans-serif'; ctx.textAlign = 'center'; fitText(S.stamp, 0, 4, 86, 20, '800 ', '"DM Sans", sans-serif', 'center');
        ctx.restore();
      }
      pill(S.text, t, 3.3);
    }

    // ── 7. Milestone: hot-air balloons rise with the count ──
    function balloon(x, y, s, cols, label, t, i) {
      var sway = Math.sin(t * 1.4 + i) * 0.05;
      ctx.save(); ctx.translate(x, y); ctx.rotate(sway); ctx.scale(s, s);
      ctx.strokeStyle = 'rgba(80,60,40,0.8)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(-18, 36); ctx.lineTo(-9, 72); ctx.moveTo(18, 36); ctx.lineTo(9, 72); ctx.stroke();
      ctx.fillStyle = '#8A5A3B'; rr(-11, 70, 22, 16, 3); ctx.fill();
      ctx.save();
      ctx.beginPath(); ctx.moveTo(0, -58); ctx.bezierCurveTo(46, -58, 52, 0, 20, 34); ctx.lineTo(-20, 34); ctx.bezierCurveTo(-52, 0, -46, -58, 0, -58); ctx.closePath(); ctx.clip();
      for (var st = -5; st < 5; st++) { ctx.fillStyle = cols[(st + 10) % cols.length]; ctx.beginPath(); ctx.ellipse(st * 11 + 5, -10, 8, 70, 0, 0, Math.PI * 2); ctx.fillRect(st * 11, -70, 11, 110); }
      ctx.fillStyle = 'rgba(255,255,255,0.22)'; oval(-16, -28, 8, 18, -0.3);
      ctx.restore();
      if (label) {
        ctx.fillStyle = '#ffffff'; oval(0, -12, 22, 22);
        ctx.fillStyle = INK; ctx.font = (label.length > 2 ? '800 17px' : '800 22px') + ' "DM Sans", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(label, 0, -11); ctx.textBaseline = 'alphabetic';
      }
      ctx.restore();
    }
    function s7(t) {
      wash('rgba(255,236,200,' + 0.22 * ease(t / 0.8) + ')');
      var B = [[W * 0.21, 0.15, 0.85, [GREEN, '#ffffff']], [W * 0.8, 0.35, 0.95, [PERI, '#ffffff']], [CX, 0.0, 1.9, [INK, GOLD], String(S.n)]];
      for (var i = 0; i < B.length; i++) {
        var b = B[i], a = t - b[1]; if (a < 0) continue;
        var y = lerp(H + 140, (i === 2 ? 330 : 230 + i * 40) * Math.max(0.55, H / 812), out(a / 2.4)) - Math.max(0, a - 2.4) * 12;
        balloon(b[0], y, b[2], b[3], b[4], t, i);
      }
      confetti(t, 1.1, 120, ['#1D9E75', '#7C83D6', '#F2B544', '#1A1A2E', '#E07A5F'], 71);
      pill(S.text, t, 2.2);
    }

    // ── 8. First open: space parts to show your globe; each year's places light up in turn ──
    // The map itself is under the canvas: the stars cover it, then a hole the globe's size opens.
    // Each light lands on a real pin (S.pts: [x, y, year, booked]), oldest first.
    var STEP8 = 0.6, FIRST8 = 2.5;
    function s8(t) {
      var PINS8 = S.pts.slice(0, 8);
      var z = ease((t - 0.3) / 2.0), dark = 1 - ease((t - 2.0) / 0.5);
      var gs = lerp(0.06, 1.04, z);
      if (dark > 0) {
        ctx.save(); ctx.globalAlpha *= dark;
        ctx.fillStyle = '#0B1026'; ctx.fillRect(0, 0, W, H);
        for (var i = 0; i < 110; i++) {
          var tw = 0.55 + 0.45 * Math.sin(t * (1.5 + R(i, 92) * 3) + i), par = 1 + R(i, 96) * 0.6 * z;
          var sx = G.cx + (R(i, 94) * W - G.cx) * par, sy = G.cy + (R(i, 95) * H - G.cy) * par;
          ctx.fillStyle = 'rgba(255,255,255,' + tw * 0.9 + ')'; oval(sx, sy, 0.5 + R(i, 93) * 1.3, 0.5 + R(i, 93) * 1.3);
        }
        // A shooting star crosses early on.
        var ss = (t - 0.5) / 0.7;
        if (ss > 0 && ss < 1) { var x0 = lerp(W - 35, 40, ss), y0 = lerp(90, 250, ss), g0 = ctx.createLinearGradient(x0, y0, x0 + 70, y0 - 37);
          g0.addColorStop(0, 'rgba(255,255,255,0.95)'); g0.addColorStop(1, 'rgba(255,255,255,0)'); ctx.strokeStyle = g0; ctx.lineWidth = 2; ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x0 + 70, y0 - 37); ctx.stroke(); }
        // The globe opens out of the dark: a soft-edged hole, then its atmosphere.
        ctx.globalCompositeOperation = 'destination-out';
        var rad = G.r * gs, hole = ctx.createRadialGradient(G.cx, G.cy, rad * 0.92, G.cx, G.cy, rad * 1.02);
        hole.addColorStop(0, 'rgba(0,0,0,1)'); hole.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = hole; ctx.beginPath(); ctx.arc(G.cx, G.cy, rad * 1.02, 0, Math.PI * 2); ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
        glow(G.cx, G.cy, rad * 1.4, '142,205,240', 0.25);
        ctx.strokeStyle = 'rgba(200,235,255,0.6)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(G.cx, G.cy, rad, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      }
      // Year by year: a light falls on each of that year's places, it rings and sparkles, the year flag rises.
      for (var p = 0; p < PINS8.length; p++) {
        var P = PINS8[p], col = P[3] ? '242,181,68' : '29,158,117', land = FIRST8 + p * STEP8, a = t - land;
        var m = (a + 0.4) / 0.4;
        if (m > 0 && m < 1) {
          var mx = lerp(P[0] + 110, P[0], inq(m)), my = lerp(P[1] - 230, P[1] - 14, inq(m));
          var g = ctx.createLinearGradient(mx, my, mx + 44, my - 92); g.addColorStop(0, 'rgba(255,244,214,0.95)'); g.addColorStop(1, 'rgba(255,244,214,0)');
          ctx.strokeStyle = g; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(mx + 44, my - 92); ctx.stroke();
          ctx.fillStyle = '#fff'; oval(mx, my, 3, 3);
        }
        if (a > 0) {
          glow(P[0], P[1] - 14, 46, col, 0.5 * clamp(1 - a / 1.2));
          rings(P[0], P[1], a, col, 2);
          burst(P[0], P[1] - 14, a, 12, ['#fff', GOLD], 80, 80 + p);
          var fl = clamp(a / 0.3) * clamp((1.5 - a) / 0.4);
          if (fl > 0 && P[2]) {
            ctx.save(); ctx.globalAlpha *= fl; var fy = P[1] - 46 - out(clamp(a / 0.3)) * 8;
            ctx.font = '700 12px "DM Sans", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillStyle = '#ffffff'; ctx.shadowColor = 'rgba(0,0,0,0.2)'; ctx.shadowBlur = 6; rr(P[0] - 22, fy - 11, 44, 22, 11); ctx.fill(); ctx.shadowColor = 'transparent';
            ctx.fillStyle = INK; ctx.fillText(String(P[2]), P[0], fy + 0.5); ctx.restore();
          }
        }
      }
      // The departure-board year at the top, when the places have years.
      var years = PINS8.map(function (q) { return q[2] ? String(q[2]) : ''; });
      if (t > FIRST8 - 0.3 && years.some(function (y) { return y.length === 4; })) {
        var idx = Math.max(0, Math.min(PINS8.length - 1, Math.floor((t - FIRST8) / STEP8)));
        while (idx > 0 && years[idx].length !== 4) idx--;
        var cur = years[idx].length === 4 ? years[idx] : years.find(function (y) { return y.length === 4; }), prev = idx > 0 && years[idx - 1].length === 4 ? years[idx - 1] : cur;
        var phase = clamp(((t - FIRST8) - idx * STEP8) / 0.2), ap = clamp((t - FIRST8 + 0.3) / 0.4), BY = 96;
        ctx.save(); ctx.globalAlpha *= ap;
        ctx.shadowColor = 'rgba(0,0,0,0.25)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 4;
        ctx.fillStyle = INK; rr(W / 2 - 92, BY, 184, 64, 14); ctx.fill(); ctx.shadowColor = 'transparent';
        for (var d = 0; d < 4; d++) {
          var cx = W / 2 - 66 + d * 44;
          ctx.fillStyle = '#2A2A44'; rr(cx - 18, BY + 8, 36, 48, 6); ctx.fill();
          ctx.save(); rr(cx - 18, BY + 8, 36, 48, 6); ctx.clip();
          ctx.fillStyle = '#ffffff'; ctx.font = '700 32px "DM Sans", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          var changed = cur[d] !== prev[d] && t >= FIRST8, off = changed ? (1 - out(phase)) * 48 : 0;
          ctx.fillText(cur[d], cx, BY + 33 + off); if (changed && phase < 1) ctx.fillText(prev[d], cx, BY + 33 + off - 48);
          ctx.restore();
          ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(cx - 18, BY + 31.5, 36, 1);
        }
        ctx.restore();
      }
      pill(S.text, t, FIRST8 + PINS8.length * STEP8 + 0.2);
    }

    // ── 9. Far away: fly there through the clouds ──
    function s9(t) {
      var B = S.P, A = S.home || [B[0] < CX ? W + 30 : -30, B[1] - 160], C = [(A[0] + B[0]) / 2 + (B[0] < A[0] ? -1 : 1) * 60, Math.min(A[1], B[1]) - 140], DUR = 3.0, T0 = 0.5;
      function bz(u) { var v = 1 - u; return [v * v * A[0] + 2 * v * u * C[0] + u * u * B[0], v * v * A[1] + 2 * v * u * C[1] + u * u * B[1]]; }
      var u = ease((t - T0) / DUR);
      if (S.home) { ctx.fillStyle = INK; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(A[0], A[1] - 14, 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
      if (t > T0) {
        ctx.strokeStyle = 'rgba(26,26,46,0.75)'; ctx.lineWidth = 2.4; ctx.setLineDash([2, 7]); ctx.lineCap = 'round';
        ctx.beginPath(); for (var k = 0; k <= 60; k++) { var q = bz(u * k / 60); if (k === 0) ctx.moveTo(q[0], q[1] - 14); else ctx.lineTo(q[0], q[1] - 14); } ctx.stroke(); ctx.setLineDash([]);
        if (u < 1) { var p0 = bz(u), p1 = bz(Math.min(1, u + 0.01)); jet(p0[0], p0[1] - 14, Math.atan2(p1[1] - p0[1], p1[0] - p0[0]), 1.15 + Math.sin(u * Math.PI) * 0.5); }
      }
      // Clouds rush past in front: near ones big and fast, far ones small and slow.
      var vis = clamp((t - 0.3) / 0.5) * clamp((3.9 - t) / 0.6);
      if (vis > 0) {
        for (var c = 0; c < 9; c++) {
          var depth = R(c, 91), sp = 140 + depth * 420, x = ((R(c, 92) * (W + 300) - (t - 0.3) * sp) % (W + 300) + (W + 300)) % (W + 300) - 150;
          cloud(x, 120 + R(c, 93) * (H - 250), 0.6 + depth * 1.4, vis * (0.35 + depth * 0.45));
        }
      }
      var arrive = t - (T0 + DUR);
      if (arrive > 0) {
        glow(B[0], B[1] - 14, 70, '124,131,214', 0.4 * clamp(1 - arrive / 1.6));
        rings(B[0], B[1], arrive, '124,131,214', 3); burst(B[0], B[1] - 16, arrive, 16, ['#fff', GOLD, PERI], 120, 95);
        var sq = squash(arrive); pin(B[0], B[1], 1.25 * back(clamp(arrive / 0.3)), S.fill, S.icon, sq[0], sq[1]);
      }
      if (t > 0.6) {
        var km = Math.round(S.km * u / 100) * 100;
        pill(km.toLocaleString('en-CA') + ' km from home', t, 0.6);
      }
    }

    // ── 10. The equator: it lights up, a sailboat crosses it ──
    function eqY(x) { return lineY(S.eq, x, G.cy + G.r * 0.6); }
    function s10(t) {
      // A compass rose spins in and settles pointing south.
      var cr = ease(t / 0.8), spin = (1 - out(clamp(t / 2.4))) * 7 + Math.PI;
      ctx.save(); ctx.translate(CX, Math.max(96, G.cy - G.r - 30)); ctx.rotate(spin); ctx.globalAlpha *= 0.85 * cr;
      for (var i = 0; i < 8; i++) {
        var L = i % 2 ? 26 : 52; ctx.rotate(Math.PI / 4);
        ctx.fillStyle = i % 2 ? '#7a8090' : INK; ctx.beginPath(); ctx.moveTo(0, -L); ctx.lineTo(7, 0); ctx.lineTo(-7, 0); ctx.closePath(); ctx.fill();
        ctx.fillStyle = i % 2 ? '#c7cad3' : GOLD; ctx.beginPath(); ctx.moveTo(0, -L); ctx.lineTo(7, 0); ctx.lineTo(0, 0); ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = '#fff'; oval(0, 0, 6, 6); ctx.restore();
      // The line draws across the globe, glowing.
      var dp = ease((t - 0.3) / 1.2), x1 = lerp(-30, W + 30, dp);
      ctx.save(); ctx.beginPath(); ctx.arc(G.cx, G.cy, G.r, 0, Math.PI * 2); ctx.clip();
      ctx.lineCap = 'round';
      for (var pass = 0; pass < 2; pass++) {
        ctx.strokeStyle = pass ? '#FFF4D6' : 'rgba(242,181,68,0.55)'; ctx.lineWidth = pass ? 2.2 : 9;
        ctx.beginPath(); for (var x = -30; x <= x1; x += 4) { if (x === -30) ctx.moveTo(x, eqY(x)); else ctx.lineTo(x, eqY(x)); } ctx.stroke();
      }
      // A shimmer runs along it.
      if (t > 1.4) { var sx = ((t - 1.4) * 260) % (W + 145) - 60; ctx.fillStyle = 'rgba(255,255,255,0.9)'; sparkle(sx, eqY(sx), 6); glow(sx, eqY(sx), 30, '255,244,214', 0.7); }
      ctx.restore();
      // The sailboat sails south across it, to the place.
      var BX0 = S.P[0] - 88, BY0 = Math.min(eqY(S.P[0] - 44), S.P[1]) - 66;
      var bp = ease((t - 1.0) / 2.6);
      if (t > 1.0) {
        var bx = lerp(BX0, S.P[0], bp), by = lerp(BY0, S.P[1] + 16, bp) + Math.sin(t * 5) * 1.5, rk = Math.sin(t * 4) * 0.08;
        for (var w = 1; w < 18; w++) {
          var wp = bp - w * 0.02; if (wp < 0) break;
          ctx.fillStyle = 'rgba(255,255,255,' + 0.5 * (1 - w / 18) + ')'; oval(lerp(BX0, S.P[0], wp), lerp(BY0, S.P[1] + 16, wp) + 6, 4 + w * 0.6, 1.5 + w * 0.2);
        }
        ctx.save(); ctx.translate(bx, by); ctx.rotate(rk); ctx.scale(1.3, 1.3);
        ctx.fillStyle = '#8A5A3B'; ctx.beginPath(); ctx.moveTo(-16, 0); ctx.lineTo(16, 0); ctx.lineTo(11, 7); ctx.lineTo(-11, 7); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = INK; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -30); ctx.stroke();
        ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.moveTo(1.5, -29); ctx.lineTo(15, -3); ctx.lineTo(1.5, -3); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#f3efe6'; ctx.beginPath(); ctx.moveTo(-1.5, -24); ctx.lineTo(-12, -3); ctx.lineTo(-1.5, -3); ctx.closePath(); ctx.fill();
        ctx.fillStyle = CLAY; ctx.beginPath(); ctx.moveTo(0, -30); ctx.lineTo(7, -27); ctx.lineTo(0, -24); ctx.closePath(); ctx.fill();
        ctx.restore();
      }
      // The splash as it crosses.
      var cross = 2.3, a = t - cross;
      if (a > 0) { var cx = lerp(BX0, S.P[0], ease((cross - 1.0) / 2.6)); burst(cx, eqY(cx), a, 20, [GOLD, '#fff', '#8ECDF0'], 150, 101); rings(cx, eqY(cx) + 4, a, '242,181,68', 3); }
      if (t > 3.5) { var aa = t - 3.5, sq = squash(aa); pin(S.P[0], S.P[1], 1.2 * back(clamp(aa / 0.3)), S.fill, S.icon, sq[0], sq[1]); rings(S.P[0], S.P[1], aa, '29,158,117', 2); }
      pill(S.text, t, 2.6);
    }

    // ── 11. First cruise: the sea rises up the screen and a big ship sails across it ──
    function sea(t, top, a) {
      ctx.save(); ctx.globalAlpha *= a;
      var g = ctx.createLinearGradient(0, top, 0, H); g.addColorStop(0, '#5FB4E6'); g.addColorStop(1, '#1F6FA8');
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(0, H);
      for (var x = 0; x <= W; x += 6) ctx.lineTo(x, top + Math.sin(x * 0.03 + t * 2) * 5 + Math.sin(x * 0.07 - t * 3) * 2);
      ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
      for (var r = 0; r < 7; r++) {
        var yy = top + 22 + r * 26;
        ctx.strokeStyle = 'rgba(255,255,255,' + (0.18 + r * 0.03) + ')'; ctx.lineWidth = 1.5; ctx.beginPath();
        for (var x2 = -10; x2 <= W + 10; x2 += 6) { var y2 = yy + Math.sin(x2 * (0.05 - r * 0.004) + t * (2.4 + r * 0.3) + r) * (2 + r * 0.6); if (x2 === -10) ctx.moveTo(x2, y2); else ctx.lineTo(x2, y2); }
        ctx.stroke();
      }
      for (var s = 0; s < 22; s++) { var gx = R(s, 111) * W, gy = top + 10 + R(s, 112) * (H - top - 20), tw = Math.max(0, Math.sin(t * 4 + s * 1.7)); ctx.fillStyle = 'rgba(255,255,255,' + 0.8 * tw + ')'; sparkle(gx, gy, 1.5 + tw * 2.5); }
      ctx.restore();
    }
    function liner(x, y, s, t) {
      ctx.save(); ctx.translate(x, y); ctx.rotate(Math.sin(t * 2.2) * 0.012); ctx.scale(s, s);
      // Hull.
      ctx.fillStyle = INK; ctx.beginPath(); ctx.moveTo(-120, -6); ctx.lineTo(118, -6); ctx.quadraticCurveTo(132, -6, 140, -22); ctx.lineTo(140, -6); ctx.lineTo(120, 22); ctx.lineTo(-108, 22); ctx.quadraticCurveTo(-124, 10, -120, -6); ctx.closePath(); ctx.fill();
      ctx.fillStyle = CLAY; ctx.fillRect(-114, 14, 230, 4);
      // Decks, each a little shorter, with rows of balconies.
      var decks = [[-112, -26, 236, 20], [-100, -44, 206, 18], [-84, -60, 168, 16], [-56, -74, 110, 14]];
      for (var d = 0; d < decks.length; d++) {
        var D = decks[d]; ctx.fillStyle = '#ffffff'; rr(D[0], D[1], D[2], D[3], 3); ctx.fill();
        ctx.fillStyle = d === 0 ? '#3D7FB5' : '#8ECDF0';
        for (var w = D[0] + 6; w < D[0] + D[2] - 8; w += 7) ctx.fillRect(w, D[1] + D[3] * 0.35, 4, D[3] * 0.35);
      }
      // Lifeboats.
      ctx.fillStyle = '#F2B544'; for (var lb = 0; lb < 6; lb++) { rr(-92 + lb * 30, -32, 18, 6, 3); ctx.fill(); }
      // Two funnels in Roam's clay.
      for (var f = 0; f < 2; f++) { var fx = -20 + f * 36; ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.moveTo(fx - 9, -74); ctx.lineTo(fx - 6, -104); ctx.lineTo(fx + 12, -104); ctx.lineTo(fx + 12, -74); ctx.closePath(); ctx.fill(); ctx.fillStyle = CLAY; ctx.fillRect(fx - 6.5, -104, 18.5, 8); ctx.fillStyle = INK; ctx.fillRect(fx - 6.5, -104, 18.5, 2.5); }
      // Bunting from bow to stern over a mast.
      ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(60, -60); ctx.lineTo(60, -112); ctx.stroke();
      var FC = [CLAY, GOLD, GREEN, PERI, '#ffffff'];
      function flags(x0, y0, x1, y1) {
        ctx.strokeStyle = 'rgba(26,26,46,0.6)'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo((x0 + x1) / 2, Math.max(y0, y1) + 10, x1, y1); ctx.stroke();
        for (var k = 1; k < 9; k++) { var u = k / 9, fxp = lerp(x0, x1, u), fyp = lerp(y0, y1, u) + Math.sin(u * Math.PI) * 9 + Math.sin(t * 6 + k) * 0.8;
          ctx.fillStyle = FC[k % FC.length]; ctx.beginPath(); ctx.moveTo(fxp - 3, fyp); ctx.lineTo(fxp + 3, fyp); ctx.lineTo(fxp, fyp + 7); ctx.closePath(); ctx.fill(); }
      }
      flags(-110, -30, 60, -112); flags(60, -112, 136, -24);
      ctx.restore();
    }
    function gull(x, y, s, t, i) {
      var fl = Math.sin(t * 9 + i) * 0.6;
      ctx.strokeStyle = 'rgba(40,40,60,0.85)'; ctx.lineWidth = 1.6 * s; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x - 9 * s, y - fl * 6 * s); ctx.quadraticCurveTo(x - 4 * s, y - 5 * s, x, y); ctx.quadraticCurveTo(x + 4 * s, y - 5 * s, x + 9 * s, y - fl * 6 * s); ctx.stroke();
    }
    function s11(t) {
      // Warm late-afternoon light, then the sea rises over the bottom of the screen.
      wash('rgba(255,214,160,' + 0.25 * ease(t / 0.8) + ')');
      var PORTS = S.pts, seaTop = lerp(H + 20, H * 0.62, out(clamp((t - 0.1) / 0.8)));
      // The route on the map above draws as the ship goes, ports lighting up.
      var u = ease((t - 0.7) / 3.3);
      ctx.strokeStyle = 'rgba(26,26,46,0.75)'; ctx.lineWidth = 2.4; ctx.setLineDash([2, 6]); ctx.lineCap = 'round';
      ctx.beginPath(); var n = Math.max(1, PORTS.length - 1);
      for (var k = 0; k <= 60 && PORTS.length > 1; k++) { var f = u * k / 60 * n, i = Math.min(n - 1, Math.floor(f)), kk = f - i, px = lerp(PORTS[i][0], PORTS[i + 1][0], kk), py = lerp(PORTS[i][1], PORTS[i + 1][1], kk) + Math.sin(kk * Math.PI) * 6; if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py); }
      ctx.stroke(); ctx.setLineDash([]);
      for (var p = 0; p < PORTS.length; p++) {
        var a = t - (0.7 + 3.3 * p / n);
        ctx.fillStyle = a > 0 ? CLAY : 'rgba(26,26,46,0.3)'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(PORTS[p][0], PORTS[p][1], a > 0 ? 5 + 3 * Math.exp(-6 * a) : 3.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        if (a > 0) { rings(PORTS[p][0], PORTS[p][1], a, '176,84,31', 1); burst(PORTS[p][0], PORTS[p][1], a, 8, ['#fff', GOLD], 50, 120 + p); }
      }
      sea(t, seaTop, 1);
      // The ship crosses the sea, left to right, rising and falling on the swell.
      var sx = t < 3.4 ? lerp(-230, CX + 9, out(clamp((t - 0.5) / 1.8))) : lerp(CX + 9, W + 280, inq(clamp((t - 3.4) / 1.6))), sy = seaTop + 92 * Math.max(0.6, H / 812) + Math.sin(t * 2.2) * 3;
      if (t > 0.5) {
        // Smoke from both funnels.
        for (var sm = 0; sm < 14; sm++) { var fa = (t * 0.9 + sm / 14) % 1, fx = sx + (sm % 2 ? 12 : -6) * 0.95 - fa * 60, fy = sy - 104 * 0.95 - fa * 50;
          ctx.fillStyle = 'rgba(240,240,244,' + 0.75 * (1 - fa) + ')'; oval(fx, fy, 4 + fa * 14, 4 + fa * 10); }
        // Bow spray and wake.
        for (var w = 0; w < 26; w++) { var wa = (t * 1.6 + w / 26) % 1; ctx.fillStyle = 'rgba(255,255,255,' + 0.8 * (1 - wa) + ')'; oval(sx - 110 * 0.95 - wa * 120, sy + 20 + Math.sin(w) * 4, 6 + wa * 10, 2 + wa * 2); }
        for (var bs = 0; bs < 10; bs++) { var ba = (t * 2.2 + bs / 10) % 1; ctx.fillStyle = 'rgba(255,255,255,' + 0.9 * (1 - ba) + ')'; oval(sx + 128 * 0.95 + ba * 14, sy + 14 - ba * 18 + ba * ba * 20, 2.5, 2.5); }
        liner(sx, sy, 1.15, t);
      }
      // Horn: two blasts, rings off the front funnel.
      [1.3, 3.2].forEach(function (h) { var a = t - h; if (a < 0 || a > 1) return;
        for (var r = 0; r < 3; r++) { var rad = 14 + r * 10 + a * 40; ctx.strokeStyle = 'rgba(26,26,46,' + 0.55 * (1 - a) + ')'; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.arc(sx - 14, sy - 104 * 0.95, rad, -2.4, -0.7); ctx.stroke(); } });
      // Gulls riding along.
      for (var gI = 0; gI < 4; gI++) gull(sx + 40 + gI * 34 + Math.sin(t * 1.3 + gI) * 10, seaTop - 120 - gI * 14 + Math.sin(t * 2 + gI) * 6, 1.1 - gI * 0.12, t, gI);
      pill(S.text, t, 3.6);
    }

    // ── 12. All seven continents: each glows gold in turn, light lines join them, a gold ring closes round the globe ──
    var CONT0 = [[122, 330], [270, 262], [338, 360], [318, 480], [262, 586], [168, 612], [220, 520]], CONT = [];
    var CNAME = ['North America', 'Europe', 'Asia', 'Africa', 'Oceania', 'Antarctica', 'South America'];
    function arcPts(A, B, lift) { var C = [(A[0] + B[0]) / 2 + (G.cx - (A[0] + B[0]) / 2) * 0.35, (A[1] + B[1]) / 2 + (G.cy - (A[1] + B[1]) / 2) * 0.35 - lift]; return function (v) { var w = 1 - v; return [w * w * A[0] + 2 * w * v * C[0] + v * v * B[0], w * w * A[1] + 2 * w * v * C[1] + v * v * B[1]]; }; }
    function s12(t) {
      wash('rgba(16,18,38,' + 0.35 * ease(t / 0.6) + ')');
      var T0 = 0.5, step = 0.38, gk = Math.min(G.r, Math.min(W, H) * 0.46) / 212;
      CONT = CONT0.map(function (c) { return [G.cx + (c[0] - 187) * gk, G.cy + (c[1] - 405) * gk]; });
      ctx.save(); ctx.beginPath(); ctx.arc(G.cx, G.cy, G.r, 0, Math.PI * 2); ctx.clip();
      for (var i = 0; i < CONT.length; i++) {
        var a = t - (T0 + i * step); if (a < 0) continue;
        var c = CONT[i];
        glow(c[0], c[1], 70 + 10 * Math.sin(t * 3 + i), '255,206,100', 0.55 * clamp(a / 0.3));
        if (i > 0) {
          var q = arcPts(CONT[i - 1], c, 30), u = ease(clamp(a / 0.35));
          ctx.strokeStyle = 'rgba(255,214,120,0.95)'; ctx.lineWidth = 2.2; ctx.setLineDash([2, 5]); ctx.lineCap = 'round';
          ctx.beginPath(); for (var k = 0; k <= 30; k++) { var p = q(u * k / 30); if (k === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]); } ctx.stroke(); ctx.setLineDash([]);
          if (u < 1) { var h = q(u); glow(h[0], h[1], 16, '255,240,200', 0.9); }
        }
      }
      var cl = t - (T0 + 7 * step);
      if (cl > 0) { var q2 = arcPts(CONT[6], CONT[0], 30), u2 = ease(clamp(cl / 0.35)); ctx.strokeStyle = 'rgba(255,214,120,0.95)'; ctx.lineWidth = 2.2; ctx.setLineDash([2, 5]); ctx.beginPath(); for (var k2 = 0; k2 <= 30; k2++) { var p2 = q2(u2 * k2 / 30); if (k2 === 0) ctx.moveTo(p2[0], p2[1]); else ctx.lineTo(p2[0], p2[1]); } ctx.stroke(); ctx.setLineDash([]); }
      ctx.restore();
      for (var j = 0; j < CONT.length; j++) {
        var b = t - (T0 + j * step); if (b < 0) continue;
        var cx = CONT[j][0], cy = CONT[j][1];
        rings(cx, cy, b, '255,214,120', 2);
        ctx.fillStyle = GOLD; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cx, cy, 5 + 4 * Math.exp(-6 * b), 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        var cs = back(clamp((b - 0.05) / 0.3)); ctx.save(); ctx.translate(Math.min(W - 52, Math.max(52, cx)), cy + 20); ctx.scale(cs, cs); ctx.font = '700 11px "DM Sans", sans-serif'; var cw = ctx.measureText(CNAME[j]).width + 16;
        ctx.fillStyle = 'rgba(255,255,255,0.95)'; rr(-cw / 2, -10, cw, 20, 10); ctx.fill(); ctx.fillStyle = '#7A520C'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(CNAME[j], 0, 0.5); ctx.restore();
      }
      // The ring closes round the globe and a shine runs along it.
      var rc = ease((t - (T0 + 6 * step + 0.3)) / 0.7);
      if (rc > 0) {
        ctx.save(); ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(255,206,100,0.35)'; ctx.lineWidth = 16; ctx.beginPath(); ctx.arc(G.cx, G.cy, 220 * gk, -Math.PI / 2, -Math.PI / 2 + rc * Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = GOLD; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(G.cx, G.cy, 220 * gk, -Math.PI / 2, -Math.PI / 2 + rc * Math.PI * 2); ctx.stroke();
        var sa = -Math.PI / 2 + ((t * 0.6) % 1) * Math.PI * 2;
        if (rc >= 1) { glow(G.cx + Math.cos(sa) * 220 * gk, G.cy + Math.sin(sa) * 220 * gk, 30, '255,255,255', 0.8); ctx.fillStyle = '#fff'; sparkle(G.cx + Math.cos(sa) * 220 * gk, G.cy + Math.sin(sa) * 220 * gk, 8); }
        ctx.restore();
        var bt = t - (T0 + 6 * step + 1.0);
        burst(CX, G.cy - 220 * gk, bt, 26, [GOLD, '#fff', CLAY], 190, 300); burst(G.cx - 117 * gk, G.cy - 105 * gk, bt - 0.2, 16, [GOLD, '#fff'], 120, 305); burst(G.cx + 117 * gk, G.cy - 75 * gk, bt - 0.35, 16, ['#fff', GOLD], 120, 309);
      }
      // Tally card, same as "Your year".
      var n = Math.max(1, Math.min(7, Math.floor((t - T0) / step) + 1)), ap = clamp((t - 0.3) / 0.4);
      ctx.save(); ctx.globalAlpha *= ap; ctx.shadowColor = 'rgba(0,0,0,0.3)'; ctx.shadowBlur = 16;
      ctx.fillStyle = '#ffffff'; rr(W / 2 - 110, 110, 220, 74, 16); ctx.fill(); ctx.shadowColor = 'transparent';
      ctx.fillStyle = INK; ctx.textAlign = 'center'; ctx.font = '800 30px "DM Sans", sans-serif'; ctx.fillText(n + ' / 7', W / 2, 146);
      ctx.font = '600 13px "DM Sans", sans-serif'; ctx.fillStyle = '#5f6573'; ctx.fillText('continents', W / 2, 170);
      ctx.restore();
      pill(S.text, t, T0 + 6 * step + 1.0);
    }

    // ── 13. Going back: the first trip's line traces faintly, this trip's line traces bright, the pin gets a double halo ──
    function s13(t) {
      wash('rgba(16,18,38,' + 0.35 * ease(t / 0.6) + ')');
      var P = S.P;
      function trace(A, at, dur, col, alpha, label) {
        var a = t - at; if (a < 0) return;
        var q = arcPts(A, [P[0], P[1] - 14], 70), u = ease(clamp(a / dur));
        ctx.strokeStyle = 'rgba(' + col + ',' + alpha + ')'; ctx.lineWidth = 2.4; ctx.setLineDash([2, 5]); ctx.lineCap = 'round';
        ctx.beginPath(); for (var k = 0; k <= 40; k++) { var p = q(u * k / 40); if (k === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]); } ctx.stroke(); ctx.setLineDash([]);
        if (u < 1) { var h = q(u); glow(h[0], h[1], 18, col, alpha); ctx.fillStyle = 'rgba(255,255,255,' + alpha + ')'; oval(h[0], h[1], 3, 3); }
        // Year flag at the start of the line.
        var f = back(clamp(a / 0.35));
        ctx.save(); ctx.translate(A[0], A[1] - 26); ctx.scale(f, f); ctx.globalAlpha *= alpha;
        ctx.fillStyle = '#fff'; ctx.shadowColor = 'rgba(0,0,0,0.25)'; ctx.shadowBlur = 6; rr(-22, -11, 44, 22, 11); ctx.fill(); ctx.shadowColor = 'transparent';
        ctx.fillStyle = INK; ctx.font = '700 12px "DM Sans", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(label, 0, 0.5); ctx.restore();
        ctx.fillStyle = 'rgba(' + col + ',' + alpha + ')'; ctx.beginPath(); ctx.arc(A[0], A[1], 4, 0, Math.PI * 2); ctx.fill();
      }
      trace([Math.max(30, P[0] - 106), Math.max(80, P[1] - 53)], 0.4, 1.0, '200,200,220', 0.6, S.years[0]);
      var a1 = t - 1.4; if (a1 > 0) { glow(P[0], P[1] - 14, 40, '200,200,220', 0.4 * clamp(1 - a1)); rings(P[0], P[1], a1, '200,200,220', 1); }
      trace([Math.max(30, P[0] - 44), Math.min(H - 150, P[1] + 114)], 1.7, 1.0, '255,214,120', 1, S.years[1]);
      var a2 = t - 2.7;
      if (a2 > 0) {
        glow(P[0], P[1] - 14, 90, '255,214,120', 0.6 * clamp(1 - a2 / 1.6));
        rings(P[0], P[1], a2, '255,214,120', 3); burst(P[0], P[1] - 18, a2, 20, [GOLD, '#fff', GREEN], 130, 310);
        // Two halos settle round the pin: one for each visit.
        for (var r = 0; r < 2; r++) { var hs = back(clamp((a2 - r * 0.2) / 0.4)); ctx.strokeStyle = r ? 'rgba(255,214,120,0.95)' : 'rgba(255,255,255,0.8)'; ctx.lineWidth = 2.5;
          ctx.beginPath(); ctx.ellipse(P[0], P[1], (16 + r * 10) * hs, (5 + r * 3.5) * hs, 0, 0, Math.PI * 2); ctx.stroke(); }
      }
      var pulse = a2 > 0 ? 1 + 0.35 * Math.exp(-6 * a2) * Math.sin(a2 * 18) : 1;
      pin(P[0], P[1], 1.3 * pulse, S.fill, S.icon);
      if (a2 > 0) {
        var bs = back(clamp((a2 - 0.25) / 0.35));
        ctx.save(); ctx.translate(P[0] + 17, P[1] - 42); ctx.scale(bs, bs);
        ctx.fillStyle = GOLD; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(0, 0, 13, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = INK; ctx.font = '800 12px "DM Sans", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('×' + S.n, 0, 0.5); ctx.restore();
      }
      pill(S.text, t, 3.0);
    }

    // ── 16. A wishlist place visited: the heart pin cracks open into the tick ──
    function s16(t) {
      var P = S.P;
      wash('rgba(247,246,243,' + 0.5 * ease(t / 0.4) * clamp((4.6 - t) / 0.6) + ')');
      var g = out(clamp((t - 0.1) / 0.6)), SZ = lerp(1, 2.6, g), X = lerp(P[0], CX, g), Y = lerp(P[1], CY, g);
      var CR = 1.6, SPLIT = 2.3;
      if (t < SPLIT) {
        var shake2 = t > 1.3 ? Math.sin(t * 60) * 2.5 * clamp((t - 1.3) / 0.6) : 0;
        pin(X + shake2, Y, SZ, PERI, 'heart');
        var cr = clamp((t - CR) / 0.6);
        if (cr > 0) {
          ctx.save(); ctx.translate(X + shake2, Y); ctx.scale(SZ, SZ);
          ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.4 / SZ * 2; ctx.lineJoin = 'round';
          var pts = [[0, -27], [-2, -21], [2, -16], [-2, -11], [1, -6]], m = Math.max(1, Math.floor(cr * pts.length));
          ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (var i = 1; i < m; i++) ctx.lineTo(pts[i][0], pts[i][1]); ctx.stroke();
          ctx.restore();
          glow(X, Y - 18 * SZ, 50 * SZ, '255,244,214', 0.5 * cr);
        }
      } else {
        var a = t - SPLIT;
        // The two halves fly apart and fall.
        [-1, 1].forEach(function (side) {
          ctx.save(); ctx.translate(X + side * a * 120, Y + a * a * 420 - a * 80); ctx.rotate(side * a * 3); ctx.globalAlpha *= clamp(1 - a / 1.0);
          ctx.beginPath(); if (side < 0) ctx.rect(-80, -120, 80, 200); else ctx.rect(0, -120, 80, 200); ctx.clip();
          ctx.translate(-X, -Y); pin(X, Y, SZ, PERI, 'heart'); ctx.restore();
        });
        glow(X, Y - 30, 130, '29,158,117', 0.5 * clamp(1 - a / 1.6));
        burst(X, Y - 30, a, 22, [GREEN, GOLD, '#fff', PERI], 170, 160);
        rings(X, Y, a, '29,158,117', 3);
        var sq = squash(a); var back3 = ease(clamp((a - 1.0) / 0.6));
        pin(lerp(X, P[0], back3), lerp(Y, P[1], back3), lerp(SZ, 1, back3) * back(clamp(a / 0.3)), GREEN, 'tick', sq[0], sq[1], clamp((a - 0.1) / 0.3));
      }
      pill(S.text, t, 2.7);
    }

    // ── 17. Above the Arctic Circle: the northern lights ripple over the globe ──
    function s17(t) {
      var a0 = ease(t / 0.9) * clamp((5.0 - t) / 0.9);
      ctx.save(); ctx.globalAlpha *= a0;
      var dk = ctx.createLinearGradient(0, 0, 0, 420); dk.addColorStop(0, 'rgba(8,14,40,0.85)'); dk.addColorStop(1, 'rgba(8,14,40,0)');
      ctx.fillStyle = dk; ctx.fillRect(0, 0, W, 420);
      for (var i = 0; i < 50; i++) { ctx.fillStyle = 'rgba(255,255,255,' + (0.4 + 0.5 * Math.sin(t * 3 + i)) * 0.8 + ')'; oval(R(i, 171) * W, R(i, 172) * 260, 0.6 + R(i, 173), 0.6 + R(i, 173)); }
      // Curtains of light: vertical strokes along a waving line, green fading to violet.
      for (var band = 0; band < 3; band++) {
        for (var x = -10; x < W + 10; x += 3) {
          var base = 150 + band * 40 + Math.sin(x * 0.02 + t * 1.2 + band) * 26 + Math.sin(x * 0.05 - t * 0.8) * 10;
          var h = 70 + 40 * Math.sin(x * 0.03 + t * 2 + band * 2);
          var g = ctx.createLinearGradient(0, base - h, 0, base);
          var col = band === 1 ? '150,110,240' : '80,240,170';
          g.addColorStop(0, 'rgba(' + col + ',0)'); g.addColorStop(0.7, 'rgba(' + col + ',' + (0.22 + 0.12 * Math.sin(x * 0.1 + t * 4)) + ')'); g.addColorStop(1, 'rgba(' + col + ',0.05)');
          ctx.fillStyle = g; ctx.fillRect(x, base - h, 3.2, h);
        }
      }
      ctx.restore();
      // The Arctic Circle traced across the top of the globe.
      var tr = ease((t - 0.6) / 1.2);
      ctx.save(); ctx.beginPath(); ctx.arc(G.cx, G.cy, G.r, 0, Math.PI * 2); ctx.clip();
      ctx.strokeStyle = 'rgba(180,255,220,0.9)'; ctx.lineWidth = 2; ctx.setLineDash([5, 5]);
      ctx.beginPath(); for (var x2 = 0; x2 <= W * tr; x2 += 4) { var y2 = lineY(S.arc, x2, G.cy - G.r * 0.68); if (x2 === 0) ctx.moveTo(x2, y2); else ctx.lineTo(x2, y2); } ctx.stroke(); ctx.setLineDash([]);
      ctx.restore();
      var a = t - 2.1, P = S.P;
      if (a > 0) { glow(P[0], P[1] - 14, 60, '80,240,170', 0.5 * clamp(1 - a / 1.5)); rings(P[0], P[1], a, '80,240,170', 3); burst(P[0], P[1] - 14, a, 16, ['#fff', '#7DF5C4', '#C8B6FF'], 110, 175);
        var sq = squash(a); pin(P[0], P[1], 1.25 * back(clamp(a / 0.3)), S.fill, S.icon, sq[0], sq[1]); }
      pill(S.text, t, 2.5);
    }

    // ── 19. First journey with others: everyone's faces fly in and gather on the pin ──
    function s19(t) {
      var P = S.P, PEOPLE = S.people, NP = PEOPLE.length;
      pin(P[0], P[1], 1.3, S.fill, S.icon);
      for (var i = 0; i < PEOPLE.length; i++) {
        var st = 0.3 + i * 0.35, a = (t - st) / 0.9; if (a < 0) continue;
        var from = [[-40, 150], [W + 40, 200], [-40, H - 172], [W + 40, H - 212]][i % 4], to = [Math.min(W - 26, Math.max(26, P[0] - (NP - 1) * 23 + i * 46)), Math.max(70, P[1] - 92)];
        var u = out(a), x = lerp(from[0], to[0], u), y = lerp(from[1], to[1], u) - Math.sin(u * Math.PI) * 80;
        var land = t - (st + 0.9), bounce = land > 0 ? -Math.abs(Math.sin(land * 8)) * 10 * Math.exp(-3 * land) : 0;
        ctx.save(); ctx.translate(x, y + bounce);
        ctx.shadowColor = 'rgba(0,0,0,0.25)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 3;
        ctx.fillStyle = '#ffffff'; oval(0, 0, 22, 22); ctx.shadowColor = 'transparent';
        ctx.fillStyle = PEOPLE[i][1]; oval(0, 0, 19, 19);
        ctx.fillStyle = '#fff'; ctx.font = '800 15px "DM Sans", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        // No name to hand: a head and shoulders instead of initials.
        if (PEOPLE[i][0]) ctx.fillText(PEOPLE[i][0], 0, 0.5); else { oval(0, -5, 5.5, 5.5); ctx.beginPath(); ctx.arc(0, 11, 10, Math.PI, 0); ctx.fill(); }
        ctx.restore();
        if (land > 0) burst(to[0], to[1], land, 6, [PEOPLE[i][1], '#fff'], 40, 190 + i);
      }
      var all = t - 2.4;
      if (all > 0) {
        for (var h = 0; h < 10; h++) { var ha = all - h * 0.08; if (ha < 0 || ha > 1.6) continue; var f = clamp(1 - ha / 1.6); ctx.globalAlpha *= f; heart(P[0] - 40 + R(h, 195) * 80, P[1] - 80 - ha * 90, 5 + R(h, 196) * 4, Math.sin(ha * 4 + h) * 0.3, ['#E07A5F', PERI, GOLD][h % 3]); ctx.globalAlpha /= f; }
        rings(P[0], P[1], all, '26,26,46', 2);
      }
      pill(S.text, t, 2.6);
    }

    // ── 20. Your year: this year's places replay in order, joined by flight lines ──
    function s20(t) {
      wash('rgba(16,18,38,' + 0.35 * ease(t / 0.6) + ')');
      var YEAR20 = S.pts, seg = Math.min(0.62, 3.1 / Math.max(1, YEAR20.length - 1)), T0 = 0.6, LAST = Math.max(1, YEAR20.length - 1);
      for (var i = 0; i < YEAR20.length - 1; i++) {
        var a = (t - T0 - i * seg) / seg; if (a < 0) continue;
        var A = YEAR20[i], B = YEAR20[i + 1], C = [(A[0] + B[0]) / 2, Math.min(A[1], B[1]) - 60], u = ease(Math.min(1, a));
        function q(v) { var w = 1 - v; return [w * w * A[0] + 2 * w * v * C[0] + v * v * B[0], w * w * (A[1] - 14) + 2 * w * v * C[1] + v * v * (B[1] - 14)]; }
        ctx.strokeStyle = 'rgba(255,214,120,0.95)'; ctx.lineWidth = 2.2; ctx.setLineDash([2, 5]); ctx.lineCap = 'round';
        ctx.beginPath(); for (var k = 0; k <= 30; k++) { var p = q(u * k / 30); if (k === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]); } ctx.stroke(); ctx.setLineDash([]);
        if (a < 1) { var p0 = q(u), p1 = q(Math.min(1, u + 0.02)); jet(p0[0], p0[1], Math.atan2(p1[1] - p0[1], p1[0] - p0[0]), 0.8, '#ffffff'); }
      }
      for (var j = 0; j < YEAR20.length; j++) {
        var at = T0 + (j - 1) * seg + seg, a2 = j === 0 ? t - T0 + 0.2 : t - at; if (a2 < 0) continue;
        glow(YEAR20[j][0], YEAR20[j][1] - 14, 34, '255,214,120', 0.6 * clamp(1 - a2 / 1.2));
        rings(YEAR20[j][0], YEAR20[j][1], a2, '255,214,120', 1);
        ctx.fillStyle = GOLD; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(YEAR20[j][0], YEAR20[j][1] - 14, 4.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
      // The tally card.
      var n = Math.max(1, Math.min(YEAR20.length, Math.floor((t - T0) / seg) + 1)), ap = clamp((t - 0.4) / 0.4);
      ctx.save(); ctx.globalAlpha *= ap; ctx.shadowColor = 'rgba(0,0,0,0.3)'; ctx.shadowBlur = 16;
      ctx.fillStyle = '#ffffff'; rr(W / 2 - 110, 110, 220, 74, 16); ctx.fill(); ctx.shadowColor = 'transparent';
      ctx.fillStyle = INK; ctx.textAlign = 'center'; ctx.font = '800 30px "DM Sans", sans-serif'; ctx.fillText(S.year, W / 2, 146);
      ctx.font = '600 13px "DM Sans", sans-serif'; ctx.fillStyle = '#5f6573'; ctx.fillText(n + (n === 1 ? ' place' : ' places') + ' · ' + (Math.round(S.km * clamp((t - T0) / (seg * LAST)) / 100) * 100).toLocaleString('en-CA') + ' km', W / 2, 170);
      ctx.restore();
      if (t > T0 + seg * LAST) { var fw = t - T0 - seg * LAST; burst(CX, CY - 100, fw, 26, [GOLD, '#fff', CLAY, PERI], 190, 200); burst(CX - 77, CY - 150, fw - 0.25, 18, [GOLD, '#fff'], 130, 205); burst(CX + 83, CY - 70, fw - 0.45, 18, ['#fff', PERI], 130, 209); }
      pill(S.text, t, T0 + seg * LAST + 0.3);
    }


  var DRAW = { firstPin: s1, firstWish: s2, country: s3, continent: s4, booked: s5, journeyEnd: s6, milestone: s7, open: s8, far: s9, south: s10, cruise: s11, seven: s12, back: s13, wishVisited: s16, arctic: s17, together: s19, year: s20 };

  function draw(t) {
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height);
    if (!mode || !DRAW[mode] || t >= endTime()) return false;
    var sh = shakeAt(t);
    ctx.setTransform(K, 0, 0, K, sh[0] * K, sh[1] * K);
    ctx.globalAlpha = env(t);
    DRAW[mode](t);
    ctx.globalAlpha = 1;
    return true;
  }
  function frame(now) {
    var t = (now - t0) / 1000;
    if (draw(t)) { raf = requestAnimationFrame(frame); return; }
    raf = 0; var cb = onDone; onDone = null; mode = null; if (cb) cb();
  }
  return {
    /** Play `kind` once on `stage` (screen points in CSS pixels); `done` runs when it has gone. */
    play: function (kind, stage, done) {
      if (raf) cancelAnimationFrame(raf);
      mode = kind; raw = stage; S = toSpace(stage); skipAt = -1; onDone = done || null; t0 = performance.now();
      raf = requestAnimationFrame(frame);
    },
    /** Draw one moment of `kind` and hold it (the tests and the preview). Returns false when nothing was drawn. */
    still: function (kind, stage, t) { mode = kind; raw = stage; S = toSpace(stage); skipAt = -1; return draw(t); },
    /** A tap: fade out now. */
    skip: function () { if (raf && skipAt < 0) skipAt = (performance.now() - t0) / 1000; },
    stop: function () { if (raf) cancelAnimationFrame(raf); raf = 0; mode = null; onDone = null; ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); },
    resize: function (s) { fit(s); },
  };
}
