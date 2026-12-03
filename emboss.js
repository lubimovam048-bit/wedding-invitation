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
  // узкая полоса тиснения прямо у края листа
  const cx = W / 2, cy = H / 2, a = 6.2;       // a — отступ фигурной рамки от края
  const r = 4.5;                                // скругление углов рамки
  return `
  <rect x="1.5" y="1.5" width="${W - 3}" height="${H - 3}" rx="0.8"/>
  <rect x="2.9" y="2.9" width="${W - 5.8}" height="${H - 5.8}" rx="1.1"/>
  ${beads(cx - 6, 1.5, 2, 0, 7, 0.6)}
  ${beads(cx - 6, H - 1.5, 2, 0, 7, 0.6)}
  ${beads(1.5, cy - 8, 0, 2, 9, 0.6)}
  ${beads(W - 1.5, cy - 8, 0, 2, 9, 0.6)}
  <!-- фигурная рамка: небольшие арки по центру верха и низа, завитки на стыках -->
  <path d="M${a + r} ${a} L${cx - 15} ${a} C${cx - 13} ${a} ${cx - 12.5} ${a - 0.4} ${cx - 12} ${a - 1.2}
           C${cx - 10.5} ${a - 3} ${cx - 6} ${a - 3.6} ${cx} ${a - 3.6} C${cx + 6} ${a - 3.6} ${cx + 10.5} ${a - 3} ${cx + 12} ${a - 1.2}
           C${cx + 12.5} ${a - 0.4} ${cx + 13} ${a} ${cx + 15} ${a} L${W - a - r} ${a}
           Q${W - a} ${a} ${W - a} ${a + r} L${W - a} ${H - a - r} Q${W - a} ${H - a} ${W - a - r} ${H - a}
           L${cx + 15} ${H - a} C${cx + 13} ${H - a} ${cx + 12.5} ${H - a + 0.4} ${cx + 12} ${H - a + 1.2}
           C${cx + 10.5} ${H - a + 3} ${cx + 6} ${H - a + 3.6} ${cx} ${H - a + 3.6} C${cx - 6} ${H - a + 3.6} ${cx - 10.5} ${H - a + 3} ${cx - 12} ${H - a + 1.2}
           C${cx - 12.5} ${H - a + 0.4} ${cx - 13} ${H - a} ${cx - 15} ${H - a} L${a + r} ${H - a}
           Q${a} ${H - a} ${a} ${H - a - r} L${a} ${a + r} Q${a} ${a} ${a + r} ${a} Z"/>
  <circle cx="${cx - 12}" cy="${a - 1.2}" r="0.8"/><circle cx="${cx + 12}" cy="${a - 1.2}" r="0.8"/>
  <circle cx="${cx - 12}" cy="${H - a + 1.2}" r="0.8"/><circle cx="${cx + 12}" cy="${H - a + 1.2}" r="0.8"/>
  <!-- тонкий второй кант -->
  <rect x="${a + 1.6}" y="${a + 1.6}" width="${W - 2 * a - 3.2}" height="${H - 2 * a - 3.2}" rx="${r - 1}"/>
  <!-- маленькие веточки в углах, внутри рамки -->
  <g transform="translate(${a + 3.6} ${a + 3.6}) scale(0.5)">${SPRIG}</g>
  <g transform="translate(${W - a - 3.6} ${a + 3.6}) scale(-0.5 0.5)">${SPRIG}</g>
  <g transform="translate(${a + 3.6} ${H - a - 3.6}) scale(0.5 -0.5)">${SPRIG}</g>
  <g transform="translate(${W - a - 3.6} ${H - a - 3.6}) scale(-0.5 -0.5)">${SPRIG}</g>`;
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
export function embossImage(opts = {}) {
  const img = new Image();
  img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(embossSVG(opts));
  return img;
}
