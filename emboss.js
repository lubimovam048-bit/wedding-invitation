/* =========================================================
   «Слепое» тиснение на бумаге приглашения (как на дорогой полиграфии):
   рисунок того же цвета, что бумага; читается за счёт светлой кромки
   сверху-слева и мягкой тени снизу-справа.
   Карточка 10:15 → viewBox 100 × 150.
   ========================================================= */

// одна цветочная веточка (для угла); остальные углы — зеркальные копии
const SPRIG = `
  <g>
    <circle cx="0" cy="0" r="1.1"/>
    <path d="M0 -1.1 C-1.6 -3.4 1.6 -3.4 0 -1.1 M1.05 -0.35 C3.3 -1.4 3.6 1.6 1.05 -0.35
             M0.65 0.9 C2.3 3 -0.2 4 0.65 0.9 M-0.65 0.9 C0.2 4 -2.3 3 -0.65 0.9
             M-1.05 -0.35 C-3.6 1.6 -3.3 -1.4 -1.05 -0.35"/>
    <g transform="translate(4.6 2.6) scale(0.7)">
      <circle cx="0" cy="0" r="1.1"/>
      <path d="M0 -1.1 C-1.6 -3.4 1.6 -3.4 0 -1.1 M1.05 -0.35 C3.3 -1.4 3.6 1.6 1.05 -0.35
               M0.65 0.9 C2.3 3 -0.2 4 0.65 0.9 M-0.65 0.9 C0.2 4 -2.3 3 -0.65 0.9
               M-1.05 -0.35 C-3.6 1.6 -3.3 -1.4 -1.05 -0.35"/>
    </g>
    <path d="M1.2 1.6 C3 4 5 5.5 8 6.2 M3.6 4.3 C3.2 6 4 7 5.2 7.2 C5 5.8 4.6 4.9 3.6 4.3
             M5.8 5.6 C6.4 4.2 7.6 3.8 8.6 4.1 C8 5.2 7 5.7 5.8 5.6
             M-1.4 1.2 C-2.4 3 -2.2 4.6 -1.2 5.8 M-2 3.2 C-3.4 3.3 -4.2 4.2 -4.3 5.2 C-3.2 5.1 -2.4 4.4 -2 3.2"/>
  </g>`;

// бусины: ряд маленьких кругов
const beads = (x0, y0, dx, dy, n, r = 0.85) =>
  Array.from({ length: n }, (_, i) => `<circle cx="${(x0 + dx * i).toFixed(2)}" cy="${(y0 + dy * i).toFixed(2)}" r="${r}"/>`).join("");

// сам рисунок тиснения (без цвета — он задаётся слоями); W×H — пропорции листа
function art(W, H) {
  const cx = W / 2, cy = H / 2;
  return `
  <rect x="2.6" y="2.6" width="${W - 5.2}" height="${H - 5.2}" rx="1.2"/>
  <rect x="4.4" y="4.4" width="${W - 8.8}" height="${H - 8.8}" rx="1.6"/>
  ${beads(cx - 8.7, 2.6, 2.9, 0, 7, 0.95)}
  ${beads(cx - 8.7, H - 2.6, 2.9, 0, 7, 0.95)}
  ${beads(2.6, cy - 11.6, 0, 2.9, 9, 0.95)}
  ${beads(W - 2.6, cy - 11.6, 0, 2.9, 9, 0.95)}
  <path d="M${cx - 23} 20 C${cx - 23} 11 ${cx - 17} 8.5 ${cx} 8.5 C${cx + 17} 8.5 ${cx + 23} 11 ${cx + 23} 20
           M${cx - 23} 20 C${cx - 23} 22.5 ${cx - 25} 23.5 ${cx - 27} 23 M${cx + 23} 20 C${cx + 23} 22.5 ${cx + 25} 23.5 ${cx + 27} 23
           M${cx - 27} 23 L23 23 C15.5 23.5 12 27 12 35 L12 ${H - 35} C12 ${H - 27} 15.5 ${H - 23.5} 23 ${H - 23} L${cx - 27} ${H - 23}
           M${cx + 27} 23 L${W - 23} 23 C${W - 15.5} 23.5 ${W - 12} 27 ${W - 12} 35 L${W - 12} ${H - 35} C${W - 12} ${H - 27} ${W - 15.5} ${H - 23.5} ${W - 23} ${H - 23} L${cx + 27} ${H - 23}
           M${cx - 23} ${H - 20} C${cx - 23} ${H - 11} ${cx - 17} ${H - 8.5} ${cx} ${H - 8.5} C${cx + 17} ${H - 8.5} ${cx + 23} ${H - 11} ${cx + 23} ${H - 20}
           M${cx - 23} ${H - 20} C${cx - 23} ${H - 22.5} ${cx - 25} ${H - 23.5} ${cx - 27} ${H - 23} M${cx + 23} ${H - 20} C${cx + 23} ${H - 22.5} ${cx + 25} ${H - 23.5} ${cx + 27} ${H - 23}"/>
  <circle cx="${cx - 25.4}" cy="21.4" r="1.4"/><circle cx="${cx + 25.4}" cy="21.4" r="1.4"/>
  <circle cx="${cx - 25.4}" cy="${H - 21.4}" r="1.4"/><circle cx="${cx + 25.4}" cy="${H - 21.4}" r="1.4"/>
  <path d="M15 37 C15 30 18 26.5 24 26 M${W - 15} 37 C${W - 15} 30 ${W - 18} 26.5 ${W - 24} 26
           M15 ${H - 37} C15 ${H - 30} 18 ${H - 26.5} 24 ${H - 26} M${W - 15} ${H - 37} C${W - 15} ${H - 30} ${W - 18} ${H - 26.5} ${W - 24} ${H - 26}
           M15 37 L15 ${H - 37} M${W - 15} 37 L${W - 15} ${H - 37}"/>
  <g transform="translate(12 12)">${SPRIG}</g>
  <g transform="translate(${W - 12} 12) scale(-1 1)">${SPRIG}</g>
  <g transform="translate(12 ${H - 12}) scale(1 -1)">${SPRIG}</g>
  <g transform="translate(${W - 12} ${H - 12}) scale(-1 -1)">${SPRIG}</g>`;
}

// слои: тень снизу-справа → светлая кромка сверху-слева → «тело» цвета бумаги
export function embossSVG({ paper = "#fbf6ee", w = 100, h = 150 } = {}) {
  const ART = art(w, h);
  const style = (stroke, w) => `fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">
    <defs><filter id="soft" x="-5%" y="-5%" width="110%" height="110%"><feGaussianBlur stdDeviation="0.18"/></filter></defs>
    <g filter="url(#soft)">
      <g transform="translate(0.32 0.42)" ${style("rgba(120, 92, 58, 0.30)", 0.62)}>${ART}</g>
      <g transform="translate(-0.26 -0.32)" ${style("rgba(255, 255, 255, 0.95)", 0.6)}>${ART}</g>
      <g ${style(paper, 0.46)}>${ART}</g>
    </g>
  </svg>`;
}

// вставить тиснение во все страницы открытки
export function applyEmboss(root = document) {
  root.querySelectorAll(".invite__frame").forEach((el) => {
    el.innerHTML = embossSVG({ w: +(el.dataset.w || 100), h: +(el.dataset.h || 150) });
  });
}

// картинка тиснения для 3D-карточки в полёте
export function embossImage() {
  const img = new Image();
  img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(embossSVG());
  return img;
}
