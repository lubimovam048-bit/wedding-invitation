/* Дресс-код: палитра в образах.
   Карусель пар (по кругу, с глубиной) → экран образа (фон в цвет, огромное имя) → оттенки вещей.
   Вступление: шесть пар в ряд, при появлении блока ряд перетекает в карусель. */
(() => {
  const root = document.querySelector(".lb");
  if (!root) return;
  const V = "?v=1";
  const A = "assets/palette/";

  // ---------- данные ----------
  const C = [
    { id: "mauve", name: "Мальва", tag: "Пыльная роза, шёлк и атлас", ring: "Атлас · шерсть · бархат",
      eye: "01 — Романтичный вечер", dtag: "Приглушённый розово-лиловый", chips: ["Шёлк", "Атлас", "Бархат"],
      p: "Мягкий розово-лиловый, приглушённый серым. На тканях с блеском цвет переливается от розового к сливовому.",
      d: "#b58c8f", g: "#a57a7d", ink: "#3b1a21",
      items: [["Платье", "она", "#A77A7C", "пыльная мальва"], ["Клатч", "она", "#9B6570", "розовая мальва"], ["Пиджак", "он", "#734F55", "тёмная мальва"], ["Рубашка", "он", "#4F2636", "слива"]] },
    { id: "ivory", name: "Жемчуг", tag: "Слоновая кость и сливки", ring: "Креп · жемчуг · шерсть",
      eye: "02 — Тихая роскошь", dtag: "Тёплые молочные оттенки", chips: ["Креп", "Жемчуг", "Шерсть"],
      p: "Сливочные и песочные тона вместо белого: так образ остаётся светлым и не спорит с платьем невесты.",
      d: "#e2d7cb", g: "#d4c6b6", ink: "#4e3b2c",
      items: [["Платье", "она", "#D9CDC5", "слоновая кость"], ["Клатч", "она", "#CAB8A6", "жемчуг"], ["Пиджак", "он", "#D1C3B7", "сливки"], ["Брюки", "он", "#AC9F97", "песок"]] },
    { id: "burgundy", name: "Бордо", tag: "Вино и чёрная вишня", ring: "Атлас · бархат · кожа",
      eye: "03 — Вечерний", dtag: "Глубокий винный", chips: ["Атлас", "Бархат", "Кожа"],
      p: "Глубокий винный цвет для вечернего света. Бархат делает его темнее и богаче, атлас — ярче.",
      d: "#6a2129", g: "#5a1a21", ink: "#f6e6e3",
      items: [["Платье", "она", "#602227", "вино"], ["Клатч", "она", "#431D1D", "бордо"], ["Пиджак", "он", "#3A1215", "чёрная вишня"], ["Брюки", "он", "#351D20", "тёмный бордо"]] },
    { id: "camel", name: "Кэмел", tag: "Карамель и каштан", ring: "Шёлк · лён · замша",
      eye: "04 — Тёплый танец", dtag: "Тёплый песочно-коричневый", chips: ["Шёлк", "Лён", "Замша"],
      p: "Тёплый песочно-коричневый лучше всего раскрывается в лёгких тканях, которые двигаются вместе с вами.",
      d: "#c29e7e", g: "#b28c6b", ink: "#3a2516",
      items: [["Платье", "она", "#B38662", "кэмел"], ["Босоножки", "она", "#C19075", "карамель"], ["Пиджак", "он", "#B59377", "светлый кэмел"], ["Брюки", "он", "#9F7858", "каштан"]] },
    { id: "graphite", name: "Графит", tag: "От светлого серого до угольного", ring: "Шерсть · бархат · атлас",
      eye: "05 — Строгий минимализм", dtag: "Глубокий серый вместо чёрного", chips: ["Шерсть", "Бархат", "Атлас"],
      p: "Соберите образ из нескольких оттенков графита, а блеск добавьте атласными лацканами или украшениями.",
      d: "#4b484a", g: "#3e3b3d", ink: "#efe9e5",
      items: [["Жакет", "она", "#5A5658", "графит"], ["Брюки", "она", "#424042", "антрацит"], ["Пиджак", "он", "#3D3B3E", "мокрый асфальт"], ["Брюки", "он", "#373637", "уголь"]] },
    { id: "blush", name: "Пудра", tag: "Нежно-розовый и румянец", ring: "Фатин · атлас · лён",
      eye: "06 — Лёгкий и весёлый", dtag: "Самый светлый цвет палитры", chips: ["Фатин", "Атлас", "Лён"],
      p: "Фатин и лён делают пудровый воздушным, атлас — праздничным. Самый лёгкий цвет нашей палитры.",
      d: "#e3c6c0", g: "#d6b2ab", ink: "#5a2c34",
      items: [["Платье", "она", "#D4B5AE", "пудра"], ["Сумочка", "она", "#D7C1BC", "розовый жемчуг"], ["Пиджак", "он", "#BB9998", "пыльная роза"], ["Брюки", "он", "#BB9A99", "пыльная роза"]] },
  ];
  const N = C.length;
  const STAGE0 = "#f2e9e4", INK0 = "#6b1f2a";

  // ---------- утилиты ----------
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (t) => t * t * (3 - 2 * t);
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const mix = (a, b, t) => { const x = hex(a), y = hex(b); return `rgb(${x.map((v, i) => Math.round(lerp(v, y[i], t))).join(",")})`; };
  const bez = (x1, y1, x2, y2) => (t) => {
    if (t <= 0) return 0; if (t >= 1) return 1;
    let x = t;
    for (let i = 0; i < 6; i++) {
      const cx = 3 * x * (1 - x) * (1 - x) * x1 + 3 * x * x * (1 - x) * x2 + x * x * x - t;
      const d = 3 * (1 - x) * (1 - x) * x1 + 6 * (1 - x) * x * (x2 - x1) + 3 * x * x * (1 - x2);
      if (Math.abs(d) < 1e-6) break; x -= cx / d;
    }
    x = clamp(x);
    return 3 * x * (1 - x) * (1 - x) * y1 + 3 * x * x * (1 - x) * y2 + x * x * x;
  };
  const SOFT = bez(0.25, 0.75, 0.2, 1), MOVE = bez(0.45, 0, 0.1, 1), CAR = bez(0.45, 0.05, 0.12, 1);
  const RM = matchMedia("(prefers-reduced-motion: reduce)");
  const wrap = (x) => { x = ((x + N / 2) % N + N) % N - N / 2; return x; };
  const tw = {};
  function tween(key, from, to, dur, ease, set, done) {
    cancelAnimationFrame(tw[key]);
    if (RM.matches || dur <= 0) { set(to); done && done(); return; }
    const t0 = performance.now();
    const step = (now) => {
      const t = clamp((now - t0) / dur);
      set(from + (to - from) * ease(t));
      if (t < 1) tw[key] = requestAnimationFrame(step); else { tw[key] = 0; done && done(); }
    };
    tw[key] = requestAnimationFrame(step);
  }
  const anim = (el, kf, o) => (RM.matches || !el.animate ? null : el.animate(kf, o));
  const $ = (s) => root.querySelector(s);

  // ---------- разметка ----------
  const figsEl = $(".lb-figs"), thumbsEl = $(".lb-thumbs");
  const figs = C.map((c, i) => {
    const f = document.createElement("div");
    f.className = "fig";
    f.innerHTML = `<div class="fig__in"><img class="idle" alt="Пара в цвете «${c.name}»" decoding="async"
      src="${A}${c.id}-550.webp${V}" srcset="${A}${c.id}-550.webp${V} 550w, ${A}${c.id}.webp${V} 1100w" sizes="(max-width: 760px) 100vw, 60vh">${
      c.pose ? `<img class="pose" alt="" decoding="async" src="${A}${c.pose}${V}">` : ""}</div>`;
    f.dataset.i = i;
    figsEl.appendChild(f);
    const b = document.createElement("button");
    b.className = "lb-thumb"; b.type = "button"; b.style.setProperty("--c", c.items[0][2]);
    b.setAttribute("role", "tab"); b.setAttribute("aria-label", c.name);
    b.addEventListener("click", () => goTo(i));
    thumbsEl.appendChild(b);
    return { el: f, in: f.firstElementChild, idle: f.querySelector(".idle"), pose: f.querySelector(".pose") };
  });
  const thumbs = [...thumbsEl.children];
  // пьедестал из травы: стоит на месте передней пары, пары сменяются на нём
  const ped = document.createElement("img");
  ped.className = "lb-ped"; ped.alt = ""; ped.decoding = "async";
  ped.src = `${A}podium-660.webp${V}`; ped.srcset = `${A}podium-660.webp${V} 670w, ${A}podium.webp${V} 1339w`; ped.sizes = "(max-width: 760px) 100vw, 80vh";
  figsEl.appendChild(ped);
  const PED_R = 399 / 1339, PED_FEET = 0.52;   // высота/ширина; где на картинке стоят ноги (доля высоты)

  // ---------- геометрия ----------
  // доли кадра: cx — от ширины, top и h — от высоты; h — высота холста пары (1100×1300, пара занимает 7…98 %)
  const SLOT = [
    { cx: 0.5, top: 0.06, h: 0.76, op: 1, bl: 0 },
    { cx: 0.79, top: 0.33, h: 0.5, op: 0.6, bl: 1.2 },
    { cx: 0.655, top: 0.41, h: 0.38, op: 0.42, bl: 2.2 },
    { cx: 0.5, top: 0.45, h: 0.3, op: 0, bl: 3 },
  ];
  const SLOTM = [
    { cx: 0.5, top: 0.19, h: 0.54, op: 1, bl: 0 },
    { cx: 0.9, top: 0.3, h: 0.34, op: 0.5, bl: 1.4 },
    { cx: 0.72, top: 0.34, h: 0.27, op: 0.3, bl: 2.4 },
    { cx: 0.5, top: 0.36, h: 0.22, op: 0, bl: 3 },
  ];
  const RATIO = 1100 / 1300;
  let fw = 1, fh = 1, mob = false, boxH = 0;

  function slot(p) {
    const S = mob ? SLOTM : SLOT;
    const a = Math.min(Math.abs(p), 3), i0 = Math.floor(a), i1 = Math.min(3, i0 + 1), t = a - i0;
    const q = {};
    for (const k of ["cx", "top", "h", "op", "bl"]) q[k] = lerp(S[i0][k], S[i1][k], t);
    if (p < 0) q.cx = 1 - q.cx;
    q.z = 100 - Math.round(Math.abs(p) * 10);
    return q;
  }
  const row = (i) => (mob ? { cx: 0.5 + (i - 2.5) * 0.165, top: 0.42, h: 0.22, op: 1, bl: 0 } : { cx: 0.1 + i * 0.16, top: 0.4, h: 0.36, op: 1, bl: 0 });
  const DET = () => (mob ? { cx: 0.5, top: 0.2, h: 0.56 } : { cx: 0.5, top: 0.08, h: 0.9 });
  const SHOP = () => (mob ? { cx: 0.5, top: 0.2, h: 0.34 } : { cx: 0.4, top: 0.1, h: 0.86 });

  function measure() {
    const r = root.getBoundingClientRect();
    fw = r.width; fh = r.height; mob = fw <= 760;
    const nb = Math.round(fh * (mob ? 0.56 : 0.9));
    if (nb !== boxH) {
      boxH = nb;
      for (const f of figs) { f.el.style.width = Math.round(boxH * RATIO) + "px"; f.el.style.height = boxH + "px"; }
    }
  }

  // ---------- состояние ----------
  let rot = 0, cur = 0, m = 0, s = 0, L = 1, started = false, busy = false, inView = false;

  function render() {
    const de = clamp(m * 1.6);
    for (let i = 0; i < N; i++) {
      const f = figs[i];
      let q = slot(wrap(i - rot));
      if (L > 0) { const r = row(i); q = { ...q, cx: lerp(q.cx, r.cx, L), top: lerp(q.top, r.top, L), h: lerp(q.h, r.h, L), op: lerp(q.op, 1, L), bl: lerp(q.bl, 0, L) }; }
      if (m > 0) {
        if (i === cur) {
          const d = DET(), sh = SHOP(), e = m;
          let t = { cx: lerp(q.cx, d.cx, e), top: lerp(q.top, d.top, e), h: lerp(q.h, d.h, e) };
          if (s > 0) t = { cx: lerp(t.cx, sh.cx, s), top: lerp(t.top, sh.top, s), h: lerp(t.h, sh.h, s) };
          q = { ...q, ...t, op: 1, bl: lerp(q.bl, 0, e), z: 120 };
        } else {
          const side = q.cx < 0.5 || (q.cx === 0.5 && wrap(i - rot) < 0) ? -1 : 1;
          q = { ...q, cx: q.cx + side * (mob ? 0.6 : 0.36) * de, op: q.op * (1 - de), bl: q.bl + 3 * de };
        }
      }
      const hpx = q.h * fh, wpx = hpx * RATIO, x = q.cx * fw - wpx / 2, y = q.top * fh, k = hpx / boxH;
      const st = f.el.style;
      st.transform = `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0) scale(${k.toFixed(4)})`;
      st.opacity = q.op; st.visibility = q.op < 0.01 ? "hidden" : "visible"; st.zIndex = q.z;
      st.filter = q.bl > 0.15 ? `blur(${(q.bl / k).toFixed(1)}px) saturate(.85)` : "none";
      if (f.pose) {
        const po = i === cur ? smooth(clamp((m - 0.18) / 0.6)) : 0;
        f.pose.style.opacity = po; f.idle.style.opacity = 1 - po;
      }
    }
    { // пьедестал под передней парой
      const q0 = (mob ? SLOTM : SLOT)[0], feet = (q0.top + q0.h * 0.977) * fh;
      const pw = mob ? Math.min(fw * 0.98, fh * 0.56) : fh * 0.74, ph = pw * PED_R;
      const pst = ped.style, k = 1 - 0.08 * m;
      pst.width = pw + "px";
      pst.transform = `translate3d(${(fw - pw) / 2}px,${(feet - ph * PED_FEET + m * fh * 0.12).toFixed(1)}px,0) scale(${k})`;
      pst.opacity = (1 - L) * clamp(1 - m * 1.6);
    }
    const c = C[cur];
    root.style.setProperty("--stage", mix(STAGE0, c.d, m));
    root.style.setProperty("--lbink", mix(INK0, c.ink, m));
    const ui = clamp(1 - m * 2.2) * (1 - L);
    line.style.opacity = ui; line.style.pointerEvents = ui > 0.5 ? "" : "none";
    ghost.style.opacity = (1 - L) * clamp(1 - m * 2);
    brand.style.opacity = started ? L * 0.95 : 0;
    gname.style.opacity = clamp((m - 0.2) / 0.6);
    gname.style.transform = `translateY(${((1 - SOFT(clamp((m - 0.1) / 0.9))) * 60).toFixed(1)}px)`;
    gname.style.color = c.g;
  }
  const line = $(".lb-line"), ghost = $(".lb-ghost"), brand = $(".lb-brand"), gname = $(".lb-gname");

  // ---------- тексты ----------
  function letters(el, txt, dir) {
    if (RM.matches) { el.textContent = txt; return; }
    for (const o of [...el.children]) {
      const r = o.getBoundingClientRect(), pr = el.getBoundingClientRect();
      o.style.position = "absolute"; o.style.left = r.left - pr.left + "px"; o.style.top = r.top - pr.top + "px";
    }
    [...el.children].forEach((o, k) => {
      const a = anim(o, [{ transform: "translateY(0)", opacity: 1 }, { transform: `translateY(${-dir * 105}%)`, opacity: 0 }],
        { duration: 440, delay: k * 22, easing: "cubic-bezier(.45,0,.55,1)", fill: "forwards" });
      if (a) a.onfinish = () => o.remove(); else o.remove();
    });
    [...txt].forEach((ch, k) => {
      const i = document.createElement("i");
      i.innerHTML = ch === " " ? "&nbsp;" : ch;
      el.appendChild(i);
      anim(i, [{ transform: `translateY(${dir * 105}%)`, opacity: 0 }, { transform: "translateY(0)", opacity: 1 }],
        { duration: 900, delay: 200 + k * 38, easing: "cubic-bezier(.22,.8,.22,1)", fill: "backwards" });
    });
  }
  function lineSwap(el, txt, dir, delay = 0) {
    let sp = el.firstElementChild;
    if (!sp || sp.tagName !== "SPAN") { el.textContent = ""; sp = document.createElement("span"); el.appendChild(sp); }
    sp.getAnimations && sp.getAnimations().forEach((a) => a.cancel());
    if (RM.matches || !sp.textContent) { sp.textContent = txt; return; }
    const out = anim(sp, [{ transform: "translateY(0)", opacity: 1 }, { transform: `translateY(${-dir * 100}%)`, opacity: 0 }],
      { duration: 380, easing: "cubic-bezier(.45,0,.55,1)", fill: "forwards" });
    out.onfinish = () => {
      out.cancel(); sp.textContent = txt;
      anim(sp, [{ transform: `translateY(${dir * 100}%)`, opacity: 0 }, { transform: "none", opacity: 1 }],
        { duration: 820, delay, easing: "cubic-bezier(.22,.8,.22,1)", fill: "backwards" });
    };
  }
  const nameEl = $(".lb-name"), tagEl = $(".lb-tag"), cntEl = $(".lb-count__n");
  function setName(i, dir = 1) {
    const c = C[i];
    letters(nameEl, c.name.toUpperCase(), dir);
    lineSwap(tagEl, c.tag, dir, 60);
    lineSwap(cntEl, String(i + 1).padStart(2, "0"), dir, 0);
    thumbs.forEach((t, k) => { t.classList.toggle("on", k === i); t.setAttribute("aria-selected", k === i); });
    gname.textContent = c.name.toUpperCase();
  }

  // ---------- карусель ----------
  let auto = 0;
  function kick() {
    clearTimeout(auto);
    if (RM.matches) return;
    auto = setTimeout(() => {
      if (m === 0 && L === 0 && !drag && !busy && inView && !document.hidden) step(1); else kick();
    }, 1500);
  }
  function goTo(i, dur = 1200) {
    if (m > 0 || L > 0) return;
    const d = wrap(i - rot); if (Math.abs(d) < 0.01) return;
    const to = rot + d, dir = Math.sign(d);
    cur = ((i % N) + N) % N; setName(cur, dir); busy = true;
    tween("rot", rot, to, dur * Math.min(1.6, 0.75 + 0.25 * Math.abs(d)), CAR, (v) => { rot = v; render(); }, () => { busy = false; kick(); });
    kick();
  }
  const step = (d) => goTo(Math.round(rot) + d);
  $(".lb-prev").addEventListener("click", () => step(-1));
  $(".lb-next").addEventListener("click", () => step(1));

  // перетаскивание: по горизонтали, вертикальный скролл страницы не трогаем
  let drag = false, px0 = 0, py0 = 0, rot0 = 0, moved = false, pid = null;
  const stage = $(".lb-stage");
  stage.addEventListener("pointerdown", (e) => {
    if (e.target.closest("button,a") || m > 0 || L > 0) return;
    pid = e.pointerId; px0 = e.clientX; py0 = e.clientY; rot0 = rot; moved = false; drag = false;
  });
  stage.addEventListener("pointermove", (e) => {
    if (e.pointerId !== pid) return;
    const dx = e.clientX - px0, dy = e.clientY - py0;
    if (!drag) {
      if (Math.abs(dx) < 6 || Math.abs(dx) < Math.abs(dy)) { if (Math.abs(dy) > 10) pid = null; return; }
      drag = true; moved = true; cancelAnimationFrame(tw.rot); busy = false;
      try { stage.setPointerCapture(pid); } catch (_) {}
    }
    rot = rot0 - dx / (fw * (mob ? 0.55 : 0.3));
    const c = ((Math.round(rot) % N) + N) % N;
    if (c !== cur) { const dir = Math.sign(wrap(c - cur)); cur = c; setName(cur, dir); }
    render();
  });
  const up = (e) => {
    if (e.pointerId !== pid) return;
    pid = null;
    if (drag) { drag = false; tween("rot", rot, Math.round(rot), 950, SOFT, (v) => { rot = v; render(); }, kick); return; }
    if (!moved) {
      const f = e.target.closest && e.target.closest(".fig");
      if (f) { const i = +f.dataset.i; if (i === cur) openDetail(); else goTo(i); }
    }
  };
  stage.addEventListener("pointerup", up);
  stage.addEventListener("pointercancel", (e) => { if (e.pointerId === pid) { pid = null; if (drag) { drag = false; tween("rot", rot, Math.round(rot), 600, SOFT, (v) => { rot = v; render(); }, kick); } } });
  addEventListener("keydown", (e) => {
    if (!inView || e.target.closest("input,textarea,select")) return;
    if (e.key === "ArrowRight" && m === 0) step(1);
    else if (e.key === "ArrowLeft" && m === 0) step(-1);
    else if (e.key === "Escape" && m > 0) back();
  });

  // ---------- образ и оттенки ----------
  const det = $(".lb-detail"), dEye = $(".lb-d-eye"), dName = $(".lb-d-name"), dTag = $(".lb-d-tag"), chips = $(".lb-chips");
  const intro = $(".lb-intro"), introP = $(".lb-intro__p"), cards = $(".lb-cards"), total = $(".lb-total"), totalSw = $(".lb-total__sw");
  const stop = (el) => el.getAnimations && el.getAnimations().forEach((a) => a.cancel());
  const show = (el, delay, dy = 18, dur = 950) => (stop(el), anim(el, [{ opacity: 0, transform: `translateY(${dy}px)` }, { opacity: 1, transform: "none" }],
    { duration: dur, delay, easing: "cubic-bezier(.25,.75,.2,1)", fill: "both" }) || (el.style.opacity = 1));
  const hide = (el, dur = 300) => { const o = getComputedStyle(el).opacity; stop(el); return anim(el, [{ opacity: o }, { opacity: 0 }], { duration: dur, fill: "both" }) || (el.style.opacity = 0); };
  let mode = 0; // 0 карусель, 1 образ, 2 оттенки

  function fillDetail() {
    const c = C[cur];
    dEye.textContent = c.eye; dTag.textContent = c.dtag;
    chips.innerHTML = c.chips.map((x) => `<span>${x}</span>`).join("");
    introP.textContent = c.p;
    cards.innerHTML = c.items.map((it, k) => `<div class="lb-card"><img src="${A}${c.id}-${k}.webp${V}" alt="" loading="lazy">
      <div class="lb-card__t"><p class="lb-card__n">${it[0]}</p><p class="lb-card__s">${it[1]} · ${it[3]}</p></div>
      <div class="lb-card__c"><i style="--c:${it[2]}"></i>${it[2]}</div></div>`).join("");
    totalSw.innerHTML = c.items.map((it) => `<i style="--c:${it[2]}" title="${it[2]}"></i>`).join("");
  }
  function openDetail() {
    if (mode || L > 0) return;
    mode = 1; clearTimeout(auto); cancelAnimationFrame(tw.rot); rot = Math.round(rot); busy = false;
    cur = ((rot % N) + N) % N;
    fillDetail(); root.classList.add("is-detail"); det.setAttribute("aria-hidden", "false");
    tween("m", m, 1, 1350, MOVE, (v) => { m = v; render(); });
    dName.textContent = ""; letters(dName, C[cur].name.toUpperCase(), 1);
    show(dEye, 380); show(dName, 260, 0, 600); show(dTag, 560); show(chips, 650); show(intro, 620); show($(".lb-back"), 720, 10);
  }
  function openShop() {
    if (mode === 0) openDetail();
    if (mode === 2) return;
    mode = 2; root.classList.add("is-shop"); hide(intro);
    tween("s", s, 1, 1200, MOVE, (v) => { s = v; render(); });
    [...cards.children].forEach((el, k) => stop(el) || anim(el, [{ opacity: 0, transform: "translateX(60px)" }, { opacity: 1, transform: "none" }],
      { duration: 1000, delay: 300 + k * 120, easing: "cubic-bezier(.25,.75,.2,1)", fill: "both" }) || (el.style.opacity = 1));
    show(total, 300 + 4 * 120 + 60, 24);
  }
  function back() {
    if (mode === 2) {
      mode = 1; root.classList.remove("is-shop");
      [...cards.children].forEach((el) => hide(el)); hide(total);
      tween("s", s, 0, 1100, MOVE, (v) => { s = v; render(); });
      show(intro, 380); return;
    }
    if (mode === 1) {
      mode = 0;
      root.querySelectorAll(".dt").forEach((el) => hide(el, 360));
      tween("m", m, 0, 1250, MOVE, (v) => { m = v; render(); }, () => { root.classList.remove("is-detail"); det.setAttribute("aria-hidden", "true"); kick(); });
    }
  }
  $(".lb-open").addEventListener("click", openDetail);
  $(".lb-shopbtn").addEventListener("click", openShop);
  $(".lb-back").addEventListener("click", () => { if (mode === 2) { back(); setTimeout(back, 500); } else back(); });

  // ---------- вступление: ряд → карусель, когда блок показался ----------
  function start() {
    if (started) return; started = true;
    setName(0, 1); render();
    figs.forEach((f, i) => anim(f.in, [{ opacity: 0, transform: "translateY(40px)" }, { opacity: 1, transform: "none" }],
      { duration: 900, delay: 120 + i * 70, easing: "cubic-bezier(.25,.75,.2,1)", fill: "both" }) || (f.in.style.opacity = 1, f.in.style.transform = "none"));
    anim(brand, [{ transform: "translateY(30px)" }, { transform: "none" }], { duration: 900, easing: "cubic-bezier(.25,.75,.2,1)", fill: "both" });
    const loads = figs.map((f) => (f.idle.complete ? Promise.resolve() : new Promise((r) => { f.idle.onload = f.idle.onerror = r; })));
    Promise.race([Promise.all(loads), new Promise((r) => setTimeout(r, 12000))])
      .then(() => new Promise((r) => setTimeout(r, RM.matches ? 0 : 1000)))
      .then(() => tween("L", 1, 0, 1500, MOVE, (v) => { L = v; render(); }, kick));
  }

  measure(); render();
  addEventListener("resize", () => { measure(); render(); });
  document.addEventListener("visibilitychange", kick);
  new IntersectionObserver((es) => {
    for (const e of es) {
      inView = e.intersectionRatio > 0.35;
      if (inView) { measure(); start(); kick(); }
    }
  }, { threshold: [0, 0.35, 0.6] }).observe(root);
})();
