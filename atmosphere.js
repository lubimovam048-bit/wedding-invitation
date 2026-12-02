/* =========================================================
   «Перевод фокуса» на письмо: фон уходит в боке,
   огоньки гирлянд превращаются в мягкие золотые круги;
   поверх всего медленно падают лепестки пионов.
   ========================================================= */

// где на фоне горят лампочки гирлянд (доли картинки) — из них вырастают круги боке
const LIGHTS = {"portrait": [[0.0277, 0.422], [0.9724, 0.4234], [0.0728, 0.4379], [0.9283, 0.4385], [0.0903, 0.4566], [0.9012, 0.4584], [0.1134, 0.4685], [0.8725, 0.4785], [0.9044, 0.4778], [0.1955, 0.4788], [0.1261, 0.4819], [0.7735, 0.4836], [0.8358, 0.4856], [0.7363, 0.4876], [0.2047, 0.4944], [0.161, 0.4929], [0.8103, 0.4925], [0.0664, 0.4946], [0.7898, 0.5006], [0.2194, 0.5071], [0.7705, 0.5121], [0.2442, 0.5171], [0.7308, 0.5164], [0.2365, 0.5957], [0.0893, 0.5999], [0.1971, 0.5999], [0.8124, 0.6029], [0.9102, 0.6029], [0.1684, 0.6053], [0.8379, 0.6053], [0.7763, 0.6094]], "landscape": [[0.0027, 0.3613], [0.9991, 0.3704], [0.0261, 0.388], [0.9763, 0.4001], [0.0564, 0.4164], [0.948, 0.4178], [0.0821, 0.4309], [0.9185, 0.4332], [0.8923, 0.4426], [0.1037, 0.4564], [0.1322, 0.4655], [0.8686, 0.4698], [0.8463, 0.492], [0.1549, 0.4948], [0.2469, 0.5162], [0.8269, 0.5306], [0.7608, 0.5287], [0.7892, 0.5321], [0.1816, 0.5349], [0.6815, 0.5439], [0.2065, 0.545], [0.0812, 0.5539], [0.2595, 0.5549], [0.6512, 0.5549], [0.1394, 0.5585], [0.7368, 0.5623], [0.2344, 0.5663], [0.3264, 0.5673], [0.3693, 0.5765], [0.2803, 0.5798], [0.7079, 0.5879], [0.6563, 0.5985], [0.3464, 0.6026], [0.6309, 0.6103]]};
const IMG = { portrait: [941, 1672], landscape: [1672, 941] };

export function createAtmosphere({ bokehCanvas, petalsCanvas, getFocus, getBgScale }) {
  const dpr = Math.min(devicePixelRatio, 2);
  const bctx = bokehCanvas.getContext("2d");
  const pctx = petalsCanvas.getContext("2d");
  let W = 0, H = 0;

  // ---- боке ----
  let discs = [];
  function buildDiscs() {
    const mode = innerHeight >= innerWidth ? "portrait" : "landscape";
    const [iw, ih] = IMG[mode];
    const s = Math.max(W / iw, H / ih);
    const ox = (W - iw * s) / 2, oy = (H - ih * s) / 2;
    const rnd = mulberry(7);
    discs = LIGHTS[mode].map(([u, v]) => ({
      x: ox + u * iw * s, y: oy + v * ih * s,
      r: Math.min(W, H) * (0.018 + rnd() * 0.03),
      a: 0.35 + rnd() * 0.4, warm: rnd(), ph: rnd() * 6.28,
    }));
    // солнце за аркой — крупный тёплый ореол и несколько «шальных» кругов в небе
    const sun = mode === "portrait" ? [0.33, 0.47] : [0.4, 0.54];
    discs.push({ x: ox + sun[0] * iw * s, y: oy + sun[1] * ih * s, r: Math.min(W, H) * 0.11, a: 0.45, warm: 1, ph: 0 });
    for (let i = 0; i < 14; i++)
      discs.push({ x: rnd() * W, y: H * (0.15 + rnd() * 0.7), r: Math.min(W, H) * (0.025 + rnd() * 0.05), a: 0.12 + rnd() * 0.18, warm: rnd(), ph: rnd() * 6.28 });
  }
  function drawBokeh(f, t) {
    bctx.clearRect(0, 0, W, H);
    if (f <= 0.001) return;
    const sc = getBgScale();
    bctx.save();
    bctx.globalCompositeOperation = "lighter";
    for (const d of discs) {
      // круги «распускаются» по мере размытия и едва заметно дышат
      const r = d.r * (0.25 + 0.75 * f) * (1 + 0.04 * Math.sin(t * 0.6 + d.ph));
      const x = W / 2 + (d.x - W / 2) * sc, y = H / 2 + (d.y - H / 2) * sc;
      const col = d.warm > 0.5 ? "255, 214, 150" : "255, 236, 205";
      const g = bctx.createRadialGradient(x, y, 0, x, y, r);
      const a = d.a * f;
      g.addColorStop(0, `rgba(${col}, ${a * 0.55})`);
      g.addColorStop(0.78, `rgba(${col}, ${a * 0.7})`);   // настоящее боке чуть ярче по краю
      g.addColorStop(0.92, `rgba(${col}, ${a * 0.85})`);
      g.addColorStop(1, `rgba(${col}, 0)`);
      bctx.fillStyle = g;
      bctx.beginPath(); bctx.arc(x, y, r, 0, Math.PI * 2); bctx.fill();
    }
    bctx.restore();
  }

  // ---- лепестки ----
  const petals = [];
  const rndP = mulberry(42);
  function spawn(initial) {
    const size = Math.min(W, H) * (0.012 + rndP() * 0.016);
    return {
      x: rndP() * W, y: initial ? rndP() * H : -size * 3,
      s: size, vy: 0.012 + rndP() * 0.02,           // доля высоты экрана в секунду — медленно
      sway: 0.4 + rndP() * 0.8, ph: rndP() * 6.28,
      rot: rndP() * 6.28, vr: (rndP() - 0.5) * 1.2,
      flip: rndP() * 6.28, vf: 0.8 + rndP() * 1.4,
      tint: rndP(),
    };
  }
  function petalPath(ctx, s) {
    // лепесток пиона: округлый, с лёгкой выемкой на кончике
    ctx.beginPath();
    ctx.moveTo(0, s * 0.9);
    ctx.bezierCurveTo(s * 0.95, s * 0.55, s * 0.85, -s * 0.75, s * 0.12, -s * 0.85);
    ctx.quadraticCurveTo(0, -s * 0.7, -s * 0.12, -s * 0.85);
    ctx.bezierCurveTo(-s * 0.85, -s * 0.75, -s * 0.95, s * 0.55, 0, s * 0.9);
    ctx.closePath();
  }
  let lastScroll = scrollY;
  function drawPetals(f, t, dt) {
    pctx.clearRect(0, 0, W, H);
    const want = Math.round(f * (W * H > 700000 ? 34 : 20));
    while (petals.length < want) petals.push(spawn(petals.length < want * 0.6));
    const dy = scrollY - lastScroll; lastScroll = scrollY;
    if (f <= 0.001) { petals.length = 0; return; }
    for (let i = petals.length - 1; i >= 0; i--) {
      const p = petals[i];
      p.y += p.vy * H * dt - dy * 0.25;              // при скролле — лёгкий параллакс
      p.x += Math.sin(t * p.sway + p.ph) * 12 * dt;
      p.rot += p.vr * dt; p.flip += p.vf * dt;
      if (p.y > H + p.s * 3 || p.y < -H * 0.5) { if (petals.length > want) { petals.splice(i, 1); continue; } Object.assign(p, spawn(false)); }
      pctx.save();
      pctx.translate(p.x, p.y);
      pctx.rotate(p.rot);
      pctx.scale(Math.max(0.15, Math.abs(Math.cos(p.flip))), 1);   // переворачивается в полёте
      const g = pctx.createLinearGradient(0, -p.s, 0, p.s);
      const edge = p.tint > 0.6 ? "rgba(248, 230, 214, 0.95)" : "rgba(243, 236, 222, 0.95)";
      g.addColorStop(0, "rgba(255, 253, 248, 0.95)");
      g.addColorStop(1, edge);
      pctx.globalAlpha = Math.min(1, f * 1.4) * 0.9;
      pctx.fillStyle = g;
      pctx.shadowColor = "rgba(90, 60, 30, 0.18)"; pctx.shadowBlur = p.s * 0.6; pctx.shadowOffsetY = p.s * 0.25;
      petalPath(pctx, p.s);
      pctx.fill();
      pctx.restore();
    }
  }

  function resize() {
    W = innerWidth; H = innerHeight;
    for (const c of [bokehCanvas, petalsCanvas]) { c.width = W * dpr; c.height = H * dpr; }
    bctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    pctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    buildDiscs();
  }
  addEventListener("resize", resize);
  resize();

  let last = performance.now();
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  function frame(now) {
    const dt = Math.max(0, Math.min((now - last) / 1000, 1 / 20));
    last = now;
    const f = getFocus();
    drawBokeh(f, now / 1000);
    drawPetals(reduce ? 0 : f, now / 1000, dt);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

function mulberry(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
