/* Место → дресс-код.
   Закреплённая сцена: вид сбоку с адресом → облёт камеры к арке (кадры видео по скроллу, в обе стороны) →
   за аркой поднимается «ДРЕСС-КОД», под аркой встаёт пара, остальные пары стоят вдали в поле и меняются местами. */
(() => {
  const root = document.querySelector(".venue");
  if (!root) return;
  const C = window.PALETTE || [];
  const N = C.length;
  const V = "?v=2";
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

  // ---------- видео облёта: проигрывается целиком, назад — перевёрнутый ролик ----------
  const HQ = innerWidth > 760 && innerWidth * (devicePixelRatio || 1) > 1300;
  const SRC = HQ ? "fly" : "fly-720";
  const vf = $(".vn-fly"), vr = $(".vn-fly-rev");
  let videosWanted = false;
  function loadVideos() {
    if (videosWanted) return; videosWanted = true;
    vf.src = `assets/venue/${SRC}.mp4${V}`; vf.load();
  }
  function loadRev() { if (!vr.src) { vr.src = `assets/venue/${SRC}-rev.mp4${V}`; vr.load(); } }
  const RATE = 1;     // ролик уже ускорен при сборке: ~1,9 с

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

  // ---------- состояние ----------
  // state: side → playing → dress → rewinding → side
  let P = 0, rot = 0, cur = 0, mob = false, sw = 0, sh = 0;
  let state = "side", out = 0, reveal = 0, fx = 0.7, showVid = null;
  const placeEls = [...root.querySelectorAll(".vn-m")], cards = [...root.querySelectorAll(".vn-card")];
  const dress = $(".vn-dress");
  function measure() {
    mob = innerWidth <= 760;
    const r = scene.getBoundingClientRect(); sw = r.width; sh = r.height;
  }
  const tw = {};
  function tween(key, from, to, dur, set, done) {
    cancelAnimationFrame(tw[key]);
    if (RM.matches || dur <= 0) { set(to); done && done(); return; }
    const t0 = performance.now();
    const st = (now) => { const t = clamp((now - t0) / dur); set(from + (to - from) * sm(t)); render(); if (t < 1) tw[key] = requestAnimationFrame(st); else done && done(); };
    tw[key] = requestAnimationFrame(st);
  }

  function render() {
    scene.style.setProperty("--fx", mob ? fx.toFixed(4) : "0.5");
    vf.style.opacity = showVid === vf ? 1 : 0; vr.style.opacity = showVid === vr ? 1 : 0;
    const atDress = state === "dress" || (state === "rewinding" && !showVid);
    front.style.opacity = atDress ? 1 : 0;
    arch.style.opacity = atDress ? 1 : 0;
    // тексты места
    const intro = entered ? 1 : 0;
    placeEls.forEach((el, k) => {
      const outT = -105 * sm(clamp(out * 1.6 - k * 0.12));
      el.style.setProperty("--mt", (out > 0 ? outT : intro ? 0 : 105) + "%");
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
    const du = rg(reveal, 0.7, 1);
    dress.style.setProperty("--du", du.toFixed(3));
    dress.style.setProperty("--dv", du > 0.01 ? "visible" : "hidden");
    dress.style.pointerEvents = du > 0.5 ? "" : "none";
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
      if (q.g > 0.01) {
        const gs = f.grass.style;
        gs.backgroundImage = `url(${front.currentSrc || front.src})`;
        gs.backgroundSize = `${sw}px ${sh}px`;
        const gx = xpx - wpx * 0.04, gy = q.y * sh - hpx * 0.045 + hpx * 0.012;
        gs.backgroundPosition = `${(-gx).toFixed(1)}px ${(-gy + sh * 0.012).toFixed(1)}px`;
      }
    }
  }

  // ---------- блокировка скролла на время ролика ----------
  let locked = false;
  const stop = (e) => { if (locked) e.preventDefault(); };
  const KEYS = new Set([" ", "PageDown", "PageUp", "ArrowDown", "ArrowUp", "Home", "End"]);
  addEventListener("wheel", (e) => {
    if (locked) { e.preventDefault(); return; }
    if (state === "dress" && e.deltaY < -2 && P <= T + 0.06 && inView) { e.preventDefault(); playBack(); }
  }, { passive: false });
  let ty0 = null;
  addEventListener("touchstart", (e) => { ty0 = e.touches[0].clientY; }, { passive: true });
  addEventListener("touchmove", (e) => {
    if (locked) { e.preventDefault(); return; }
    if (state === "dress" && ty0 !== null && e.touches[0].clientY - ty0 > 12 && P <= T + 0.06 && inView) { e.preventDefault(); ty0 = null; playBack(); }
  }, { passive: false });
  addEventListener("keydown", (e) => {
    if (locked && KEYS.has(e.key)) { e.preventDefault(); return; }
    if (state === "dress" && (e.key === "ArrowUp" || e.key === "PageUp") && P <= T + 0.06 && inView) { e.preventDefault(); playBack(); }
  });
  const T = 0.3;                                  // где на прокрутке блока срабатывает облёт
  const yAt = (p) => root.getBoundingClientRect().top + scrollY + p * (root.offsetHeight - innerHeight);
  const holdAt = (p) => { const y = yAt(p); document.documentElement.style.scrollBehavior = "auto"; scrollTo(0, y); };

  function playForward() {
    state = "playing"; locked = true; holdAt(T); loadVideos(); loadRev();
    tween("out", out, 1, 700, (v) => (out = v));
    const go = () => {
      showVid = vf; render();
      vf.currentTime = 0; vf.playbackRate = RATE;
      const tick = () => { if (state !== "playing") return; if (mob && vf.duration) fx = lerp(0.7, 0.5, sm(clamp(vf.currentTime / vf.duration / 0.85))); render(); if (!vf.ended) requestAnimationFrame(tick); };
      vf.play().then(() => requestAnimationFrame(tick)).catch(finishForward);
    };
    vf.onended = finishForward;
    if (vf.readyState >= 2) go(); else { vf.addEventListener("canplay", go, { once: true }); setTimeout(() => { if (state === "playing" && showVid !== vf) finishForward(); }, 4000); }
  }
  function finishForward() {
    if (state !== "playing") return;
    state = "dress"; fx = 0.5; render();
    setTimeout(() => { showVid = null; render(); }, 60);
    tween("reveal", reveal, 1, 1800, (v) => (reveal = v), () => { locked = false; kick(); });
    holdAt(T);
    setTimeout(() => { locked = false; }, 900);
  }
  function playBack() {
    state = "rewinding"; locked = true; holdAt(T - 0.01); loadRev();
    tween("reveal", reveal, 0, 500, (v) => (reveal = v), () => {
      const go = () => {
        showVid = vr; render(); vr.currentTime = 0; vr.playbackRate = RATE;
        const tick = () => { if (state !== "rewinding") return; if (mob && vr.duration) fx = lerp(0.5, 0.7, sm(clamp(vr.currentTime / vr.duration / 0.85 - 0.15))); render(); if (!vr.ended) requestAnimationFrame(tick); };
        vr.play().then(() => requestAnimationFrame(tick)).catch(finishBack);
      };
      vr.onended = finishBack;
      if (vr.readyState >= 2) go(); else { vr.addEventListener("canplay", go, { once: true }); setTimeout(() => { if (state === "rewinding" && showVid !== vr) finishBack(); }, 4000); }
    });
  }
  function finishBack() {
    if (state !== "rewinding") return;
    state = "side"; showVid = null; fx = 0.7; render();
    holdAt(T - 0.01);
    tween("out", out, 0, 700, (v) => (out = v), () => { setTimeout(() => { locked = false; }, 250); });
  }
  function snapTo(dress) { // без ролика: пришли по ссылке или перезагрузили страницу посреди блока
    cancelAnimationFrame(tw.out); cancelAnimationFrame(tw.reveal);
    state = dress ? "dress" : "side"; showVid = null; out = dress ? 1 : 0; reveal = dress ? 1 : 0; fx = dress ? 0.5 : 0.7; render(); if (dress) kick();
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
    const f = e.target.closest(".vn-fig"); if (!f || state !== "dress") return;
    const i = +f.dataset.i;
    if (i === cur) location.href = `look.html?c=${C[cur].id}`; else goTo(i);
  });
  // свайп по сцене (только по горизонтали, вертикальный скролл не трогаем)
  let x0 = null, y0 = 0;
  root.addEventListener("touchstart", (e) => { if (state !== "dress") return; x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
  root.addEventListener("touchend", (e) => {
    if (x0 === null) return; const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.3) stepBy(dx < 0 ? 1 : -1);
  }, { passive: true });

  // автопрокрутка, пока дресс-код на экране
  let auto = 0;
  function kick() {
    clearTimeout(auto); if (RM.matches) return;
    auto = setTimeout(() => { if (state === "dress" && reveal > 0.99 && inView && !busy && !document.hidden) stepBy(1); else kick(); }, 2600);
  }

  // ---------- скролл ----------
  let inView = false, entered = false, ticking = false, lastP = -1;
  function onScroll() {
    if (ticking) return; ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      const r = root.getBoundingClientRect(), H = innerHeight;
      P = clamp(-r.top / Math.max(1, r.height - H));
      if (!entered && r.top < H * 0.35) { entered = true; render(); }
      if (!locked) {
        const jump = lastP < 0 || Math.abs(P - lastP) > 0.5;   // переход по ссылке/перезагрузка — без ролика
        if (state === "side" && P >= T) {
          if (RM.matches || jump) snapTo(true); else playForward();
        } else if (state === "dress" && P < T) {
          if (RM.matches || jump) snapTo(false); else playBack();
        }
      }
      lastP = P;
    });
  }
  new IntersectionObserver((es) => es.forEach((e) => { inView = e.isIntersecting; if (inView) { loadVideos(); kick(); } }), { rootMargin: "120% 0px" }).observe(root);
  addEventListener("scroll", onScroll, { passive: true });
  addEventListener("resize", () => { measure(); render(); });
  document.addEventListener("visibilitychange", kick);
  measure(); setName(0, 1); onScroll(); render();
})();
