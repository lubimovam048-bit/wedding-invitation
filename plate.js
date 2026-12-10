/* Тарелка из «Ждём вас» перелетает на стол сцены «Меню».
   Лежит под нижним краем песочного листа, по скроллу растёт и встаёт точно на своё место на столе,
   стол проявляется вокруг неё. Картинка тарелки вырезана из того же кадра стола, поэтому на посадке
   она совпадает с тарелкой на фоне пиксель в пиксель. */
(() => {
  const plate = document.querySelector(".fly-plate");
  const welcome = document.querySelector(".welcome");
  const grid = document.querySelector(".welcome__grid");
  const spot = document.querySelector(".welcome__plate");
  const dinner = document.querySelector(".dinner");
  const scene = document.querySelector(".dn-scene");
  if (!plate || !welcome || !grid || !dinner || !scene || !spot) return;
  const RM = matchMedia("(prefers-reduced-motion: reduce)");
  // геометрия картинки (1122×1402): где в ней стол сцены и где сама тарелка с салфеткой
  const IW = 1122, TBL = { x: 1, y: 386, w: 1120 }, BB = { x: 17, y: 126, w: 1026, h: 1144 };
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const rg = (x, a, b) => clamp((x - a) / (b - a));
  const ease = (t) => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;   // быстрый разгон и мягкая посадка
  const lerp = (a, b, t) => a + (b - a) * t;

  let raf = 0;
  function update() {
    raf = 0;
    const H = innerHeight, W = innerWidth, mob = W <= 760;
    const d = dinner.getBoundingClientRect();
    // 0 — тарелка ещё лежит на листе, 1 — сцена «Меню» заняла экран
    const t = clamp((H * 0.85 - d.top) / (H * 0.85));
    // куда лететь: тарелка на столе
    const s = scene.getBoundingClientRect(), k = s.width / TBL.w;
    const to = { x: s.left - TBL.x * k, y: s.top - TBL.y * k, w: IW * k };
    // откуда: место на листе справа от текста (тарелка без полей вписана в него)
    const r = spot.getBoundingClientRect(), kr = r.width / BB.w;
    const from = { x: r.left - BB.x * kr, y: r.top - BB.y * kr, w: IW * kr };
    const e = RM.matches ? (t > 0.6 ? 1 : 0) : ease(t);
    const x = lerp(from.x, to.x, e), y = lerp(from.y, to.y, e), w = lerp(from.w, to.w, e);
    const st = plate.style;
    const visible = r.bottom > -H && t < 1;
    st.visibility = visible ? "visible" : "hidden";
    st.width = w.toFixed(1) + "px";
    st.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
    st.zIndex = 5;
    st.opacity = (1 - rg(t, 0.94, 1)).toFixed(3);
    // стол проявляется вокруг тарелки; до этого — тёмная скатерть сцены
    dinner.style.setProperty("--tbl", rg(t, 0.55, 0.95).toFixed(3));
    st.filter = `drop-shadow(0 ${(18 * (1 - e) + 6).toFixed(0)}px ${(30 * (1 - e) + 10).toFixed(0)}px rgba(30, 16, 10, ${(0.35 - 0.15 * e).toFixed(2)}))`;
  }
  const req = () => { if (!raf) raf = requestAnimationFrame(update); };
  addEventListener("scroll", req, { passive: true });
  addEventListener("resize", req);
  plate.addEventListener("load", req);
  update();
})();
