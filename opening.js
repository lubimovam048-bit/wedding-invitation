/* =========================================================
   Начало сайта.
   1) Экран загрузки: конверт с печатью, вокруг тонкое кольцо — заполняется по реальному
      прогрессу (кадры, 3D-букет, шрифты).
   2) Арка сбоку, пара под аркой: «Свадебное приглашение», внизу «Листайте, чтобы поймать букет».
   3) Первый жест вниз — переход к виду спереди (без видео): камера наезжает на пару,
      кадр уходит в размытие движения, навстречу выезжает вид спереди и встаёт на место.
   4) Вид спереди: пишется «Ловите букет!», дальше обычный скролл бросает букет.
   3D-букет всё время в руке невесты: на виде сбоку, весь переход и спереди (позиция, размер
   и поворот считаются здесь и отдаются в main.js через anchor()).
   Жест вверх в самом верху страницы — тот же переход назад.
   ========================================================= */

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const range = (v, a, b) => clamp((v - a) / (b - a));
const smooth = (t) => t * t * (3 - 2 * t);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const lerp = (a, b, t) => a + (b - a) * t;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// скачивание с прогрессом по байтам; отдаёт blob-ссылку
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

/* Точки на кадрах (в пикселях исходных картинок):
   fist — кулак невесты (туда ставится 3D-букет), focus — середина пары (на неё «наезжает» камера),
   arm — длина руки от кулака до макушки: по ней подгоняется размер букета между кадрами. */
const SIDE = { src: "assets/venue/side-couple.jpg?v=1", w: 1672, h: 941, fist: [1210, 466], focus: [1235, 560], arm: 27 };
const FRONT = {
  landscape: { w: 1672, h: 941, focus: [0.505 * 1672, 0.62 * 941], arm: 36 },
  portrait: { w: 941, h: 1672, focus: [0.531 * 941, 0.568 * 1672], arm: 40 },
};
const DURATION = 1500, BACK_DURATION = 1300;
const SIDE_YAW = 0.65;   // на виде сбоку букет повёрнут к нам другим боком (радианы)

export function initOpening({ modelProgress, modelPromise, anchors }) {
  const html = document.documentElement;
  const RM = matchMedia("(prefers-reduced-motion: reduce)");
  const loader = document.querySelector(".loader");
  const bar = loader?.querySelector(".loader__bar");
  const pct = loader?.querySelector(".loader__pct");
  const layer = document.querySelector(".opening");
  const side = layer.querySelector(".opening__side");
  const front = layer.querySelector(".opening__front");
  const startAtTop = scrollY < 8 && !location.hash;
  const frontSrc = getComputedStyle(document.querySelector(".scene__bg")).backgroundImage.slice(5, -2);

  /* ---------- 1. загрузка ---------- */
  const parts = {
    model: { w: 2.6e6, p: 0 },
    side: { w: 0.29e6, p: 0 },
    front: { w: 0.28e6, p: 0 },
    fonts: { w: 0.15e6, p: 0 },
  };
  const totalW = Object.values(parts).reduce((s, x) => s + x.w, 0);
  const progress = () => {
    parts.model.p = Math.max(parts.model.p, clamp(modelProgress()));
    return Object.values(parts).reduce((s, x) => s + x.w * x.p, 0) / totalW;
  };
  const loadImg = (img, url, part) =>
    fetchWithProgress(url, (p) => (part.p = p), part.w)
      .then((u) => { img.src = u; })
      .catch(() => { img.src = url; })
      .finally(() => { part.p = 1; return img.decode?.().catch(() => {}); });
  const sideReady = loadImg(side, SIDE.src, parts.side);
  const frontReady = loadImg(front, frontSrc, parts.front);
  const fontsReady = Promise.all([
    document.fonts.load('100px "Great Vibes"', "Свадебное"),
    document.fonts.load('500 30px "Cormorant Garamond"', "ПРИГЛАШЕНИЕ"),
  ]).catch(() => {}).then(() => document.fonts.ready).then(() => { parts.fonts.p = 1; });
  const modelDone = modelPromise.then(() => { parts.model.p = 1; });
  const everything = Promise.all([sideReady, frontReady, fontsReady, modelDone]);

  html.classList.add("is-loading");
  if (startAtTop) { html.classList.add("is-side"); scrollTo(0, 0); }

  // кольцо: плавно догоняет реальный прогресс (по времени, а не по кадрам); не быстрее ~1,2 с
  const t0 = performance.now();
  let shown = 0, allDone = false, last = t0;
  everything.then(() => (allDone = true));
  setTimeout(() => (allDone = true), 15000);   // что-то зависло — всё равно пускаем
  const ringDone = new Promise((resolve) => {
    const tick = (now) => {
      const real = allDone ? 1 : Math.min(progress(), 0.98);
      const target = Math.min(real, (now - t0) / 1200);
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

  /* ---------- 2–4. переход ---------- */
  // u: 0 — вид сбоку, 1 — вид спереди (совпадает с настоящим фоном сцены пиксель в пиксель)
  let u = startAtTop ? 0 : 1;
  let anchor = null;   // для main.js: { x, y (px экрана), k (масштаб букета), yaw, blur } или null — обычный режим

  const portrait = () => innerHeight >= innerWidth;
  // object-fit: cover — где на экране точка картинки (до наезда камеры)
  const cover = (iw, ih, px, py) => {
    const W = innerWidth, H = innerHeight, s = Math.max(W / iw, H / ih);
    return { s, at: ([x, y]) => [(W - iw * s) * px + x * s, (H - ih * s) * py + y * s] };
  };

  function render() {
    const W = innerWidth, H = innerHeight, por = portrait();
    // сдвиг кадра не больше, чем позволяет наезд: картинка всегда закрывает весь экран
    const fit = (t, z) => [clamp(t[0], W - z * W, 0), clamp(t[1], H - z * H, 0)];
    // вид сбоку: на узком экране кадр сдвинут к арке
    const cs = cover(SIDE.w, SIDE.h, por ? 0.82 : 0.5, 0.5);
    const F = por ? FRONT.portrait : FRONT.landscape;
    const cf = cover(F.w, F.h, 0.5, 0.5);
    const a = por ? anchors.portrait : anchors.landscape;
    const frontFist = [a.at[0] * F.w, a.at[1] * F.h];

    // Оба кадра движутся вокруг кулака невесты: он идёт по одной линии от места на виде сбоку
    // к месту на виде спереди. Поэтому на перекрёстном растворении руки совпадают, и букет в руке.
    const ps = cs.at(SIDE.fist), pf = cf.at(frontFist);
    const q = easeInOut(u);
    const Q = [lerp(ps[0], pf[0], q), lerp(ps[1], pf[1], q)];
    // сбоку: камера наезжает, кадр уходит в размытие и гаснет
    const zsAt = (x) => 1 + 1.0 * easeInOut(range(x, 0, 0.75));
    const zs = zsAt(u);
    const ts = fit([Q[0] - zs * ps[0], Q[1] - zs * ps[1]], zs);
    const sideO = 1 - smooth(range(u, 0.4, 0.72));
    const sideBlur = 10 * smooth(range(u, 0.22, 0.62));
    // спереди: выходит крупным планом, в размытии, и отъезжает точно на место.
    // Начальный наезд подобран так, чтобы в середине растворения пара на обоих кадрах была одного роста.
    const ratio = (SIDE.arm * cs.s) / (F.arm * cf.s);          // во сколько раз пара сбоку крупнее, чем спереди
    const MID = 0.56, e2At = (x) => easeOut(range(x, 0.38, 1));
    const zfStart = Math.min(4, Math.max(1.2, (ratio * zsAt(MID) - e2At(MID)) / (1 - e2At(MID))));
    const zf = lerp(zfStart, 1, e2At(u));
    const tf = fit([Q[0] - zf * pf[0], Q[1] - zf * pf[1]], zf);
    const frontO = smooth(range(u, 0.38, 0.7));
    const frontBlur = 10 * (1 - smooth(range(u, 0.45, 0.95)));

    side.style.transform = `translate(${ts[0].toFixed(1)}px, ${ts[1].toFixed(1)}px) scale(${zs.toFixed(4)})`;
    side.style.opacity = sideO.toFixed(3);
    side.style.filter = sideBlur > 0.05 ? `blur(${sideBlur.toFixed(2)}px)` : "";
    front.style.transform = `translate(${tf[0].toFixed(1)}px, ${tf[1].toFixed(1)}px) scale(${zf.toFixed(4)})`;
    front.style.opacity = frontO.toFixed(3);
    front.style.filter = frontBlur > 0.05 ? `blur(${frontBlur.toFixed(2)}px)` : "";
    layer.style.visibility = u >= 1 ? "hidden" : "visible";

    // 3D-букет: в кулаке невесты на обоих кадрах; на перекрёстном растворении — между ними
    if (u >= 1) { anchor = null; return; }
    const sideP = [ts[0] + zs * ps[0], ts[1] + zs * ps[1]];
    const frontP = [tf[0] + zf * pf[0], tf[1] + zf * pf[1]];
    const kSide = ratio * zs;
    const w = smooth(range(u, 0.4, 0.72));   // чей кадр сейчас главный
    anchor = {
      x: lerp(sideP[0], frontP[0], w), y: lerp(sideP[1], frontP[1], w),
      k: lerp(kSide, zf, w),
      yaw: SIDE_YAW * (1 - w),
      blur: lerp(sideBlur, frontBlur, w) * 0.6,
    };
  }

  /* ---------- состояния ---------- */
  // state: side → playing → front → rewinding → side
  let state = startAtTop ? "side" : "front";
  let locked = true;   // до конца загрузки
  const setState = (s) => {
    state = s;
    html.classList.toggle("is-side", s === "side" || s === "playing");
    html.classList.toggle("is-flying", s === "playing" || s === "rewinding");
    html.classList.toggle("is-front", s === "front");
  };
  const writeCatch = () => {
    // «Ловите» пишется заново при каждом приходе к арке
    html.classList.remove("is-writing");
    void html.offsetWidth;
    html.classList.add("is-writing");
  };

  let raf = 0;
  function animate(to, dur, done) {
    cancelAnimationFrame(raf);
    const from = u, start = performance.now();
    if (RM.matches) dur = 0;
    const step = (now) => {
      const t = dur ? clamp((now - start) / dur) : 1;
      u = lerp(from, to, t);
      render();
      if (t < 1) raf = requestAnimationFrame(step); else done();
    };
    raf = requestAnimationFrame(step);
  }

  function goFront() {
    cancelAnimationFrame(raf);
    u = 1; render(); setState("front"); writeCatch();
  }
  function playForward() {
    setState("playing"); locked = true;
    animate(1, DURATION, () => { setState("front"); writeCatch(); unlockSoon(800); });
  }
  function playBack() {
    setState("rewinding"); locked = true;
    html.classList.remove("is-writing");
    animate(0, BACK_DURATION, () => { setState("side"); unlockSoon(500); });
  }

  // хвост инерции трекпада не должен сразу запустить бросок букета
  let unlockTimer = 0;
  function unlockSoon(ms = 300) { clearTimeout(unlockTimer); unlockTimer = setTimeout(() => (locked = false), ms); }

  /* ---------- жесты ---------- */
  const atTop = () => scrollY <= 2;
  addEventListener("wheel", (e) => {
    if (state !== "front" || locked) e.preventDefault();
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

  // «К деталям ↓» и любые ссылки-якоря: пропускаем переход
  document.addEventListener("click", (e) => {
    const a = e.target.closest?.('a[href^="#"]');
    if (!a || state === "front") return;
    goFront(); locked = false;
  }, true);

  // повернули телефон — фон сцены сменился на другую картинку: копия спереди должна совпадать с ним
  addEventListener("resize", () => {
    const url = getComputedStyle(document.querySelector(".scene__bg")).backgroundImage.slice(5, -2);
    if (url && front.dataset.url !== url) { front.dataset.url = url; front.src = url; }
    render();
  });
  front.dataset.url = frontSrc;
  render();
  if (!startAtTop) goFront();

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

  // для отладки в консоли: __openingAt(0.5) — показать середину перехода
  window.__openingAt = (x) => { cancelAnimationFrame(raf); u = clamp(x); render(); };
  return { anchor: () => anchor };
}
