/* =========================================================
   Начало сайта.
   1) Экран загрузки: конверт с печатью, вокруг тонкое кольцо — заполняется по реальному
      прогрессу (видео облёта, 3D-букет, кадры, шрифты).
   2) Арка сбоку: «Свадебное приглашение», внизу «Листайте, чтобы поймать букет».
   3) Первый жест вниз — облёт камеры к арке (ролик целиком, скролл на это время заблокирован).
   4) Арка спереди, у невесты букет: пишется «Ловите букет!», дальше обычный скролл бросает букет.
   Жест вверх в самом верху страницы — облёт назад, к виду сбоку.
   ========================================================= */

const V = "?v=2";
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// скачивание с прогрессом по байтам; отдаёт blob-ссылку (видео потом играет без подгрузки)
async function fetchWithProgress(url, onProgress, fallbackSize) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(res.status);
  const total = +res.headers.get("content-length") || fallbackSize;
  if (!res.body || !res.body.getReader) {
    const b = await res.blob(); onProgress(1); return URL.createObjectURL(b);
  }
  const reader = res.body.getReader(), chunks = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value); got += value.length;
    onProgress(clamp(got / total));
  }
  onProgress(1);
  return URL.createObjectURL(new Blob(chunks, { type: res.headers.get("content-type") || "" }));
}

export function initOpening({ modelProgress, modelPromise }) {
  const html = document.documentElement;
  const RM = matchMedia("(prefers-reduced-motion: reduce)");
  const loader = document.querySelector(".loader");
  const bar = loader?.querySelector(".loader__bar");
  const pct = loader?.querySelector(".loader__pct");
  const layer = document.querySelector(".opening");
  const side = layer.querySelector(".opening__side");
  const vf = layer.querySelector(".opening__fly");
  const vr = layer.querySelector(".opening__rev");

  const HQ = innerWidth > 760 && innerWidth * (devicePixelRatio || 1) > 1300;
  const SRC = `assets/venue/${HQ ? "fly" : "fly-720"}`;
  const startAtTop = scrollY < 8 && !location.hash;

  /* ---------- 1. загрузка ---------- */
  // веса — примерные размеры файлов (байты), чтобы кольцо шло равномерно
  const parts = {
    video: { w: HQ ? 2.85e6 : 1.53e6, p: 0 },
    model: { w: 2.6e6, p: 0 },
    side: { w: 0.37e6, p: 0 },
    bg: { w: 0.28e6, p: 0 },
    fonts: { w: 0.15e6, p: 0 },
  };
  const totalW = Object.values(parts).reduce((s, x) => s + x.w, 0);
  const progress = () => {
    parts.model.p = Math.max(parts.model.p, clamp(modelProgress()));
    return Object.values(parts).reduce((s, x) => s + x.w * x.p, 0) / totalW;
  };

  const videoReady = fetchWithProgress(`${SRC}.mp4${V}`, (p) => (parts.video.p = p), parts.video.w)
    .then((url) => { vf.src = url; })
    .catch(() => { vf.src = `${SRC}.mp4${V}`; })
    .finally(() => { parts.video.p = 1; vf.load(); });
  const sideReady = fetchWithProgress(`assets/venue/side.jpg?v=1`, (p) => (parts.side.p = p), parts.side.w)
    .then((url) => { side.src = url; })
    .catch(() => { side.src = "assets/venue/side.jpg?v=1"; })
    .finally(() => { parts.side.p = 1; return side.decode?.().catch(() => {}); });
  const bgReady = new Promise((r) => {
    const img = new Image();
    img.onload = img.onerror = () => { parts.bg.p = 1; r(); };
    img.src = getComputedStyle(document.querySelector(".scene__bg")).backgroundImage.slice(5, -2);
  });
  const fontsReady = Promise.all([
    document.fonts.load('100px "Great Vibes"', "Свадебное"),
    document.fonts.load('500 30px "Cormorant Garamond"', "ПРИГЛАШЕНИЕ"),
  ]).catch(() => {}).then(() => document.fonts.ready).then(() => { parts.fonts.p = 1; });
  const modelDone = modelPromise.then(() => { parts.model.p = 1; });
  const everything = Promise.all([videoReady, sideReady, bgReady, fontsReady, modelDone]);
  // для отладки в консоли: __opening.parts — доли загрузки, __opening.t — когда что догрузилось (мс)
  const dbg = (window.__opening = { parts, t: {} });
  [["video", videoReady], ["side", sideReady], ["bg", bgReady], ["fonts", fontsReady], ["model", modelDone]]
    .forEach(([k, p]) => p.then(() => (dbg.t[k] = Math.round(performance.now()))));

  html.classList.add("is-loading");
  if (startAtTop) { html.classList.add("is-side"); scrollTo(0, 0); }

  // кольцо: плавно догоняет реальный прогресс; не быстрее ~1,2 с, чтобы не мелькало
  const t0 = performance.now();
  let shown = 0, allDone = false, last = t0;
  everything.then(() => (allDone = true));
  setTimeout(() => (allDone = true), 15000);   // что-то зависло — всё равно пускаем
  const ringDone = new Promise((resolve) => {
    const tick = (now) => {
      const real = allDone ? 1 : Math.min(progress(), 0.98);
      const target = Math.min(real, (now - t0) / 1200);
      // догоняет по времени, а не по кадрам: на медленном телефоне кольцо не отстаёт
      shown += (target - shown) * (1 - Math.exp(-(now - last) / 110));
      last = now;
      if (allDone && target >= 1 && shown > 0.995) shown = 1;
      if (bar) bar.style.strokeDashoffset = (1 - shown).toFixed(4);
      if (pct) pct.textContent = Math.round(shown * 100) + "%";
      loader?.setAttribute("aria-valuenow", Math.round(shown * 100));
      if (shown < 1) requestAnimationFrame(tick); else resolve();
    };
    requestAnimationFrame(tick);
  });

  /* ---------- 2–4. сцена ---------- */
  // state: side → playing → front → rewinding → side
  let state = startAtTop ? "side" : "front";
  let locked = true;   // до конца загрузки
  const setState = (s) => {
    state = s;
    html.classList.toggle("is-side", s === "side" || s === "playing");
    html.classList.toggle("is-flying", s === "playing" || s === "rewinding");
    html.classList.toggle("is-front", s === "front");
    html.classList.toggle("is-rewinding", s === "rewinding");
  };
  const writeCatch = () => {
    // «Ловите» пишется заново при каждом приходе к арке
    html.classList.remove("is-writing");
    void html.offsetWidth;
    html.classList.add("is-writing");
  };
  // на узком экране кадр едет от арки (82%) к центру (50%) вместе с камерой
  const FX0 = 82, FX1 = 50;
  const follow = (v, from, to) => {
    const tick = () => {
      if (v.paused || v.ended || !v.duration) return;
      const t = clamp(v.currentTime / v.duration / 0.85);
      layer.style.setProperty("--fx", (from + (to - from) * t * t * (3 - 2 * t)).toFixed(2) + "%");
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };
  const show = (el) => { for (const x of [side, vf, vr]) x.style.opacity = x === el ? 1 : 0; };

  function goFront(instant) {
    setState("front"); writeCatch();
    if (instant) layer.style.transition = "none";
    layer.style.opacity = 0;
    if (instant) { void layer.offsetWidth; layer.style.transition = ""; }
    if (!vr.src) { vr.src = `${SRC}-rev.mp4${V}`; vr.preload = "auto"; vr.load(); }
  }

  function playForward() {
    if (RM.matches) { goFront(); unlockSoon(); return; }
    setState("playing"); locked = true;
    const go = () => {
      vf.currentTime = 0;
      layer.style.setProperty("--fx", FX0 + "%");
      vf.play().then(() => { show(vf); follow(vf, FX0, FX1); }).catch(finish);
    };
    const finish = () => {
      if (state !== "playing") return;
      layer.style.setProperty("--fx", FX1 + "%");
      goFront(); unlockSoon(900);
    };
    vf.onended = finish;
    if (vf.readyState >= 2) go();
    else { vf.addEventListener("canplay", go, { once: true }); setTimeout(() => { if (state === "playing" && vf.paused) finish(); }, 4000); }
  }

  function playBack() {
    if (RM.matches) { setState("side"); layer.style.setProperty("--fx", FX0 + "%"); show(side); layer.style.opacity = 1; unlockSoon(); return; }
    setState("rewinding"); locked = true;
    html.classList.remove("is-writing");
    // слой с последним кадром облёта проявляется поверх пары, потом ролик идёт назад
    show(vf); layer.style.setProperty("--fx", FX1 + "%"); layer.style.opacity = 1;
    const finish = () => {
      if (state !== "rewinding") return;
      layer.style.setProperty("--fx", FX0 + "%");
      show(side); setState("side"); unlockSoon(600);
    };
    setTimeout(() => {
      const go = () => { vr.currentTime = 0; vr.play().then(() => { show(vr); follow(vr, FX1, FX0); }).catch(finish); };
      vr.onended = finish;
      if (vr.readyState >= 2) go();
      else { vr.addEventListener("canplay", go, { once: true }); vr.load(); setTimeout(() => { if (state === "rewinding" && vr.paused) finish(); }, 4000); }
    }, 550);
  }

  // хвост инерции трекпада не должен сразу запустить бросок букета
  let unlockTimer = 0;
  function unlockSoon(ms = 300) { clearTimeout(unlockTimer); unlockTimer = setTimeout(() => (locked = false), ms); }

  /* ---------- жесты ---------- */
  const atTop = () => scrollY <= 2;
  addEventListener("wheel", (e) => {
    if (state !== "front" || locked) { e.preventDefault(); }
    if (locked) return;
    if (state === "side" && e.deltaY > 4) playForward();
    else if (state === "front" && atTop() && e.deltaY < -4) { e.preventDefault(); playBack(); }
  }, { passive: false });

  let ty0 = null;
  addEventListener("touchstart", (e) => { ty0 = e.touches[0].clientY; }, { passive: true });
  addEventListener("touchmove", (e) => {
    if (ty0 === null) return;
    const dy = e.touches[0].clientY - ty0;
    if (state !== "front" || locked) e.preventDefault();
    if (locked) return;
    if (state === "side" && dy < -24) { ty0 = null; playForward(); }
    else if (state === "front" && atTop() && dy > 24) { e.preventDefault(); ty0 = null; playBack(); }
  }, { passive: false });

  const DOWN = new Set([" ", "PageDown", "ArrowDown", "End"]), UP = new Set(["PageUp", "ArrowUp", "Home"]);
  addEventListener("keydown", (e) => {
    if (e.target.closest?.("input, textarea")) return;
    const down = DOWN.has(e.key), up = UP.has(e.key);
    if (!down && !up) return;
    if (state !== "front" || locked) e.preventDefault();
    if (locked) return;
    if (state === "side" && down) playForward();
    else if (state === "front" && atTop() && up) { e.preventDefault(); playBack(); }
  });

  // «К деталям ↓» и любые ссылки-якоря: пропускаем облёт
  document.addEventListener("click", (e) => {
    const a = e.target.closest?.('a[href^="#"]');
    if (!a || state === "front") return;
    goFront(true); locked = false;
  }, true);

  /* ---------- старт после загрузки ---------- */
  if (!startAtTop) { show(side); goFront(true); }
  else show(side);

  (async () => {
    await ringDone;
    await wait(220);
    loader?.classList.add("is-done");
    html.classList.remove("is-loading");
    html.classList.add("is-open");
    if (state === "front") locked = false;
    else unlockSoon(700);
    await wait(900);
    loader?.remove();
  })();
}
