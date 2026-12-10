/* Место → дресс-код.
   Закреплённая сцена: вид сбоку с адресом → облёт камеры к арке (кадры видео по скроллу, в обе стороны) →
   за аркой поднимается «ДРЕСС-КОД», под аркой встаёт пара, остальные пары стоят вдали в поле и меняются местами. */
(() => {
  const root = document.querySelector(".venue");
  if (!root) return;
  const C = window.PALETTE || [];
  const N = C.length;
  const V = "?v=1";
  const RM = matchMedia("(prefers-reduced-motion: reduce)");
  const $ = (s) => root.querySelector(s);
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const lerp = (a, b, t) => a + (b - a) * t;
  const sm = (t) => t * t * (3 - 2 * t);
  const rg = (x, a, b) => clamp((x - a) / (b - a));

  // пары: снятая в сцене («Жемчуг») и студийные заглушки, пока не пришли остальные
  const FIG = {
    mauve: { src: "mauve", hk: 1, studio: true }, ivory: { src: "ivory", hk: 1 }, burgundy: { src: "burgundy", hk: 1, studio: true },
    camel: { src: "camel", hk: 1.05, studio: true }, graphite: { src: "graphite", hk: 1, studio: true }, blush: { src: "blush", hk: 1, studio: true },
  };

  // ---------- кадры облёта ----------
  const FR = 81, frames = new Array(FR), cam = $(".vn-cam"), cx = cam.getContext("2d");
  // компьютер — кадры 1600 px, телефон — лёгкие 1024 px
  const HQ = innerWidth > 760 && innerWidth * (devicePixelRatio || 1) > 1300;
  const DIR = HQ ? "f16" : "f", CW = HQ ? 1600 : 1024, CH = HQ ? 900 : 576;
  cam.width = CW; cam.height = CH;
  let framesWanted = false;
  function loadFrames() {
    if (framesWanted) return; framesWanted = true;
    // сначала каждый 8-й (быстро появляется грубая версия), потом остальные
    const order = [];
    for (let s = 8; s >= 1; s = s >> 1) for (let i = 0; i < FR; i += s) if (!order.includes(i)) order.push(i);
    let k = 0;
    const next = () => {
      if (k >= order.length) return;
      const i = order[k++], im = new Image();
      im.decoding = "async";
      im.onload = () => { frames[i] = im; if (Math.abs(i - lastF) < 3) drawFrame(curV, true); next(); };
      im.onerror = next;
      im.src = `assets/venue/${DIR}/${String(i).padStart(3, "0")}.webp${V}`;
    };
    for (let j = 0; j < 4; j++) next();
  }
  let lastF = -1, curV = 0;
  function nearest(i) {
    for (let d = 0; d < FR; d++) { if (frames[i - d]) return i - d; if (frames[i + d]) return i + d; }
    return -1;
  }
  function drawFrame(v, force) {
    const f = v * (FR - 1), i0 = Math.floor(f), t = f - i0;
    const a = nearest(i0), b = nearest(Math.min(FR - 1, i0 + 1));
    if (a < 0) return;
    if (!force && a === lastF && t < 0.02) return;
    lastF = a;
    cx.globalAlpha = 1; cx.drawImage(frames[a], 0, 0, CW, CH);
    if (b >= 0 && b !== a && t > 0.02) { cx.globalAlpha = t; cx.drawImage(frames[b], 0, 0, CW, CH); cx.globalAlpha = 1; }
  }

  // ---------- слово за аркой ----------
  const word = $(".vn-word");
  const WORD = "ДРЕСС-КОД";
  word.innerHTML = [...WORD].map((ch) => `<span>${ch}</span>`).join("");
  const letters = [...word.children];
  const ORDER = [0, 1, 4, 3, 2, 5, 8, 6, 7]; // порядок появления букв, как в референсе — не подряд

  // ---------- пары ----------
  const scene = $(".vn-scene"), arch = $(".vn-arch"), front = $(".vn-front");
  const figs = C.map((c, i) => {
    const d = FIG[c.id] || { src: c.id, hk: 1, studio: true };
    const url = `assets/venue/c/${d.src}.webp${V}`;
    const el = document.createElement("div");
    el.className = "vn-fig"; el.dataset.i = i;
    el.innerHTML = `<img class="cast" alt="" src="${url}"><i class="ao"></i><img class="body" alt="Пара в цвете «${c.name}»" src="${url}" decoding="async" loading="lazy">` +
      `<i class="tone" style="-webkit-mask-image:url(${url});mask-image:url(${url})"></i>` +
      `<i class="haze" style="-webkit-mask-image:url(${url});mask-image:url(${url})"></i><i class="grass"></i>`;
    scene.appendChild(el);
    return { el, body: el.querySelector(".body"), grass: el.querySelector(".grass"), hk: d.hk, studio: !!d.studio, ratio: 0.55 };
  });
  figs.forEach((f) => { f.body.addEventListener("load", () => { f.ratio = f.body.naturalWidth / f.body.naturalHeight; render(); }); });

  // места в сцене (доли кадра 16:9): x — центр, y — линия ног, h — рост пары, hz — дымка, bl — размытие
  const SLOT = [
    { x: 0.498, y: 0.931, h: 0.654, hz: 0, bl: 0, op: 1 },
    { x: 0.79, y: 0.585, h: 0.125, hz: 1, bl: 1.6, op: 0.95 },
    { x: 0.905, y: 0.6, h: 0.135, hz: 1, bl: 1.9, op: 0.9 },
    { x: 0.5, y: 0.56, h: 0.1, hz: 1, bl: 2.4, op: 0 },
  ];
  const SLOTM = [
    { x: 0.498, y: 0.931, h: 0.654, hz: 0, bl: 0, op: 1 },
    { x: 0.6, y: 0.585, h: 0.12, hz: 1, bl: 1.6, op: 0.6 },
    { x: 0.66, y: 0.6, h: 0.12, hz: 1, bl: 2, op: 0 },
    { x: 0.5, y: 0.56, h: 0.1, hz: 1, bl: 2.4, op: 0 },
  ];
  const wrapN = (x) => { x = ((x + N / 2) % N + N) % N - N / 2; return x; };
  function slot(p, mob) {
    const S = mob ? SLOTM : SLOT, a = Math.min(Math.abs(p), 3), i0 = Math.floor(a), i1 = Math.min(3, i0 + 1);
    const t = i0 === 0 ? sm(a) : a - i0, q = {};
    for (const k of ["x", "y", "h", "hz", "bl", "op"]) q[k] = lerp(S[i0][k], S[i1][k], t);
    if (p < 0) q.x = 1 - q.x;
    q.g = clamp(1 - Math.abs(p) * 2.5); // тени и трава — только у пары под аркой
    q.z = Math.abs(p) < 0.5 ? 6 : 4;     // ближе середины пути — перед аркой, дальше — за ней
    return q;
  }

  // ---------- прогресс скролла ----------
  let P = 0, rot = 0, cur = 0, mob = false, sw = 0, sh = 0;
  const placeEls = [...root.querySelectorAll(".vn-m")], cards = [...root.querySelectorAll(".vn-card")];
  const dress = $(".vn-dress");
  function measure() {
    mob = innerWidth <= 760;
    const r = scene.getBoundingClientRect(); sw = r.width; sh = r.height;
  }

  function render() {
    const p = P;
    // фазы: 0–.07 вид сбоку, .07–.5 облёт, .5–.62 слово и пары, дальше — дресс-код
    const pin = rg(p, 0, 0.07), v = rg(p, 0.07, 0.5), arrive = rg(p, 0.48, 0.56), reveal = rg(p, 0.52, 0.64);
    curV = sm(v);
    if (framesWanted) drawFrame(curV);
    root.style.setProperty("--v", curV.toFixed(4));
    // кадрирование на телефоне: в начале держим арку справа, к концу — центр
    scene.style.setProperty("--fx", mob ? lerp(0.7, 0.5, sm(rg(v, 0, 0.85))).toFixed(4) : "0.5");
    cam.style.opacity = v > 0.004 ? 1 : 0;   // в покое — чёткий кадр, в движении — кадры видео
    front.style.opacity = arrive;
    arch.style.opacity = arrive > 0.99 ? 1 : 0;
    // тексты места: въезжают из масок, уходят в маски с началом облёта
    const out = rg(v, 0, 0.14);
    const intro = entered ? 1 : 0;
    placeEls.forEach((el, k) => {
      const inT = intro ? 0 : 105, outT = -105 * sm(clamp(out * 1.6 - k * 0.12));
      el.style.setProperty("--mt", (out > 0 ? outT : inT) + "%");
    });
    cards.forEach((el, k) => {
      const o = clamp(out * 1.5 - k * 0.15);
      el.style.opacity = intro * (1 - o);
      el.style.setProperty("--ct", (intro ? 0 : 40) + o * 60 + "px");
    });
    // буквы встают из-за арки по одной
    letters.forEach((el, k) => {
      const t = sm(rg(reveal, ORDER.indexOf(k) * 0.06, ORDER.indexOf(k) * 0.06 + 0.45));
      el.style.opacity = t; el.style.transform = `translateY(${((1 - t) * 0.55).toFixed(3)}em)`;
    });
    // интерфейс дресс-кода
    const du = rg(p, 0.6, 0.66);
    dress.style.setProperty("--du", du.toFixed(3));
    dress.style.setProperty("--dv", du > 0.01 ? "visible" : "hidden");
    dress.style.pointerEvents = du > 0.5 ? "" : "none";
    // пары
    const appear = sm(rg(reveal, 0.15, 0.85));
    for (let i = 0; i < N; i++) {
      const f = figs[i], q = slot(wrapN(i - rot), mob), st = f.el.style;
      const hpx = q.h * f.hk * sh, wpx = hpx * f.ratio, xpx = q.x * sw - wpx / 2, ypx = q.y * sh - hpx;
      const rise = (1 - appear) * (q.g > 0.5 ? 0.04 : 0.01) * sh;
      st.left = xpx.toFixed(1) + "px"; st.top = (ypx + rise).toFixed(1) + "px"; st.height = hpx.toFixed(1) + "px";
      st.zIndex = q.z;
      st.opacity = (q.op * appear).toFixed(3);
      st.visibility = q.op * appear < 0.01 ? "hidden" : "visible";
      const warm = f.studio ? " sepia(.12) brightness(.95)" : "";
      st.filter = (q.bl > 0.1 ? `blur(${q.bl.toFixed(1)}px) ` : "") + `saturate(${lerp(1.12, 0.7, q.hz).toFixed(2)}) brightness(${lerp(1, 0.86, q.hz).toFixed(2)})` + warm;
      st.setProperty("--g", (q.g * appear).toFixed(3));
      st.setProperty("--hz", q.hz.toFixed(3));
      // трава поверх подошв — кусок того же кадра, выровненный по месту в сцене
      if (q.g > 0.01) {
        const gs = f.grass.style;
        gs.backgroundImage = `url(${front.currentSrc || front.src})`;
        gs.backgroundSize = `${sw}px ${sh}px`;
        const gx = xpx - wpx * 0.04, gy = q.y * sh - hpx * 0.045 + hpx * 0.012;
        gs.backgroundPosition = `${(-gx).toFixed(1)}px ${(-gy + sh * 0.012).toFixed(1)}px`;
      }
    }
  }

  // ---------- имя и переключение ----------
  const nameEl = $(".vn-name"), tagEl = $(".vn-tag"), cntEl = $(".vn-count__n"), openA = $(".vn-open"), swEl = $(".vn-sw");
  const anim = (el, kf, o) => (RM.matches || !el.animate ? null : el.animate(kf, o));
  function letterSwap(el, txt, dir) {
    if (RM.matches) { el.textContent = txt; return; }
    for (const o of [...el.children]) {
      const r = o.getBoundingClientRect(), pr = el.getBoundingClientRect();
      o.style.position = "absolute"; o.style.left = r.left - pr.left + "px"; o.style.top = r.top - pr.top + "px";
    }
    [...el.children].forEach((o, k) => {
      const a = anim(o, [{ transform: "none", opacity: 1 }, { transform: `translateY(${-dir * 105}%)`, opacity: 0 }], { duration: 440, delay: k * 22, easing: "cubic-bezier(.45,0,.55,1)", fill: "forwards" });
      if (a) a.onfinish = () => o.remove(); else o.remove();
    });
    [...txt].forEach((ch, k) => {
      const i = document.createElement("i"); i.innerHTML = ch === " " ? "&nbsp;" : ch; el.appendChild(i);
      anim(i, [{ transform: `translateY(${dir * 105}%)`, opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 900, delay: 200 + k * 38, easing: "cubic-bezier(.22,.8,.22,1)", fill: "backwards" });
    });
  }
  function lineSwap(el, txt, dir, delay = 0) {
    let sp = el.firstElementChild;
    if (!sp || sp.tagName !== "SPAN") { el.textContent = ""; sp = document.createElement("span"); el.appendChild(sp); }
    sp.getAnimations && sp.getAnimations().forEach((a) => a.cancel());
    if (RM.matches || !sp.textContent) { sp.textContent = txt; return; }
    const o = anim(sp, [{ transform: "none", opacity: 1 }, { transform: `translateY(${-dir * 100}%)`, opacity: 0 }], { duration: 380, easing: "cubic-bezier(.45,0,.55,1)", fill: "forwards" });
    o.onfinish = () => { o.cancel(); sp.textContent = txt; anim(sp, [{ transform: `translateY(${dir * 100}%)`, opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 820, delay, easing: "cubic-bezier(.22,.8,.22,1)", fill: "backwards" }); };
  }
  const sws = C.map((c, i) => {
    const b = document.createElement("button");
    b.type = "button"; b.style.setProperty("--c", c.items[0][2]); b.setAttribute("role", "tab"); b.setAttribute("aria-label", c.name);
    b.addEventListener("click", () => goTo(i)); swEl.appendChild(b); return b;
  });
  function setName(i, dir) {
    const c = C[i];
    letterSwap(nameEl, c.name.toUpperCase(), dir);
    lineSwap(tagEl, c.tag, dir, 60);
    lineSwap(cntEl, String(i + 1).padStart(2, "0"), dir);
    sws.forEach((b, k) => { b.classList.toggle("on", k === i); b.setAttribute("aria-selected", k === i); });
    openA.href = `look.html?c=${c.id}`;
  }

  const CAR = (t) => { // мягкий разгон и долгий доводчик
    const x1 = 0.45, y1 = 0.05, x2 = 0.12, y2 = 1; let x = t;
    for (let i = 0; i < 6; i++) { const c = 3 * x * (1 - x) ** 2 * x1 + 3 * x * x * (1 - x) * x2 + x ** 3 - t, d = 3 * (1 - x) ** 2 * x1 + 6 * (1 - x) * x * (x2 - x1) + 3 * x * x * (1 - x2); if (Math.abs(d) < 1e-6) break; x -= c / d; }
    x = clamp(x); return 3 * x * (1 - x) ** 2 * y1 + 3 * x * x * (1 - x) * y2 + x ** 3;
  };
  let raf = 0, busy = false;
  function goTo(i, dur = 1400) {
    const d = wrapN(i - rot); if (Math.abs(d) < 0.01) return;
    const from = rot, to = rot + d, dir = Math.sign(d), t0 = performance.now();
    cur = ((i % N) + N) % N; setName(cur, dir); busy = true;
    cancelAnimationFrame(raf);
    if (RM.matches) { rot = to; busy = false; render(); return; }
    const T = dur * Math.min(1.6, 0.75 + 0.25 * Math.abs(d));
    const step = (now) => { const t = clamp((now - t0) / T); rot = from + (to - from) * CAR(t); render(); if (t < 1) raf = requestAnimationFrame(step); else { busy = false; kick(); } };
    raf = requestAnimationFrame(step);
    kick();
  }
  const stepBy = (d) => goTo(Math.round(rot) + d);
  $(".vn-prev").addEventListener("click", () => stepBy(-1));
  $(".vn-next").addEventListener("click", () => stepBy(1));
  scene.addEventListener("click", (e) => {
    const f = e.target.closest(".vn-fig"); if (!f || P < 0.6) return;
    const i = +f.dataset.i;
    if (i === cur) location.href = `look.html?c=${C[cur].id}`; else goTo(i);
  });
  // свайп по сцене (только по горизонтали, вертикальный скролл не трогаем)
  let x0 = null, y0 = 0;
  root.addEventListener("touchstart", (e) => { if (P < 0.6) return; x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
  root.addEventListener("touchend", (e) => {
    if (x0 === null) return; const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.3) stepBy(dx < 0 ? 1 : -1);
  }, { passive: true });

  // автопрокрутка, пока дресс-код на экране
  let auto = 0;
  function kick() {
    clearTimeout(auto); if (RM.matches) return;
    auto = setTimeout(() => { if (P >= 0.64 && inView && !busy && !document.hidden) stepBy(1); else kick(); }, 2600);
  }

  // ---------- скролл ----------
  let inView = false, entered = false, ticking = false;
  function onScroll() {
    if (ticking) return; ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      const r = root.getBoundingClientRect(), H = innerHeight;
      P = clamp(-r.top / Math.max(1, r.height - H));
      if (!entered && r.top < H * 0.35) entered = true;
      render();
    });
  }
  new IntersectionObserver((es) => es.forEach((e) => { inView = e.isIntersecting; if (inView) { loadFrames(); kick(); } }), { rootMargin: "150% 0px" }).observe(root);
  addEventListener("scroll", onScroll, { passive: true });
  addEventListener("resize", () => { measure(); render(); });
  document.addEventListener("visibilitychange", kick);
  measure(); setName(0, 1); render();
})();
