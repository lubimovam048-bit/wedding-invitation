/* Тарелка из «Ждём вас» перелетает на стол сцены «Меню».
   Лежит под нижним краем песочного листа, по скроллу растёт и встаёт точно на своё место на столе,
   стол проявляется вокруг неё. Картинка тарелки вырезана из того же кадра стола, поэтому на посадке
   она совпадает с тарелкой на фоне пиксель в пиксель. */
(() => {
  const plate = document.querySelector(".fly-plate");
  const welcome = document.querySelector(".welcome");
  const grid = document.querySelector(".welcome__grid");
  const dinner = document.querySelector(".dinner");
  const scene = document.querySelector(".dn-scene");
  if (!plate || !welcome || !grid || !dinner || !scene) return;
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
    // 0 — сцена «Меню» только появилась снизу, 1 — заняла экран
    const t = clamp((H - d.top) / H);
    // куда лететь: тарелка на столе
    const s = scene.getBoundingClientRect(), k = s.width / TBL.w;
    const to = { x: s.left - TBL.x * k, y: s.top - TBL.y * k, w: IW * k };
    // откуда: выглядывает из-под нижнего края листа
    const pad = parseFloat(getComputedStyle(welcome).getPropertyValue("--w-pad")) || 100;
    const sheetBottom = grid.getBoundingClientRect().bottom + pad;
    const bw = mob ? W * 0.82 : Math.min(W * 0.4, 560), kr = bw / BB.w;
    const from = { x: W * (mob ? 0.5 : 0.56) - (BB.x + BB.w / 2) * kr, y: sheetBottom - BB.y * kr - BB.h * kr * 0.34, w: IW * kr };
    const e = RM.matches ? (t > 0.6 ? 1 : 0) : ease(rg(t, 0.28, 1));
    const x = lerp(from.x, to.x, e), y = lerp(from.y, to.y, e), w = lerp(from.w, to.w, e);
    const st = plate.style;
    const visible = d.top < H * 1.05 && t < 1;
    st.visibility = visible ? "visible" : "hidden";
    st.width = w.toFixed(1) + "px";
    st.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) rotate(${((1 - e) * -6).toFixed(2)}deg)`;
    // пока край листа перекрывает тарелку — она под листом; вылетела — над всем
    const bboxTop = y + BB.y * (w / IW);
    st.zIndex = bboxTop > sheetBottom + 2 || e > 0.2 ? 5 : 2;
    st.opacity = (1 - rg(t, 0.94, 1)).toFixed(3);
    // стол проявляется вокруг тарелки; до этого — тёмная скатерть сцены
    dinner.style.setProperty("--tbl", rg(t, 0.5, 0.92).toFixed(3));
    st.filter = `drop-shadow(0 ${(18 * (1 - e) + 6).toFixed(0)}px ${(30 * (1 - e) + 10).toFixed(0)}px rgba(30, 16, 10, ${(0.35 - 0.15 * e).toFixed(2)}))`;
  }
  const req = () => { if (!raf) raf = requestAnimationFrame(update); };
  addEventListener("scroll", req, { passive: true });
  addEventListener("resize", req);
  plate.addEventListener("load", req);
  update();
})();
