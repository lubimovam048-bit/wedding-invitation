import * as THREE from "three";

/* =========================================================
   Фата — управляется только скроллом (без собственного ветра):
   листаешь — она колышется и разворачивается, остановился — замерла.

   S — прогресс сцены 0…1:
     0.00–0.15  невеста выходит у правого края, фата спокойно спадает от пучка
     0.20–0.80  взмах: фата разворачивается и застилает весь экран
     0.78–1.00  фата растворяется, остаётся светлый фон
   ========================================================= */
export const VEIL = {
  cols: 48,
  rows: 28,
  waves: 16,          // сколько «волн» проходит по фате за всю сцену
  opacityRest: 0.7,   // у невесты
  opacityPeak: 0.95,  // в момент взмаха
  sweep: [0.42, 0.85], // когда идёт взмах (доли прогресса сцены)
  fade: [0.84, 1],     // когда фата растворяется
};

export function createVeil({ canvas, getProgress, getPin }) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 50);
  const Z = -3;

  // нейтральный белый свет — фата белая, а не жёлтая; лёгкий контровой даёт объём складкам
  scene.add(new THREE.HemisphereLight(0xffffff, 0xe9e4dc, 1.5));
  const key = new THREE.DirectionalLight(0xffffff, 1.1);
  key.position.set(-1.5, 2, 3);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xfff6ec, 0.8);
  rim.position.set(2, 1, -3);
  scene.add(rim);

  const C = VEIL.cols, R = VEIL.rows, N = C * R;
  const pos = new Float32Array(N * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const uv = new Float32Array(N * 2);
  const idx = (c, r) => r * C + c;
  for (let r = 0; r < R; r++)
    for (let c = 0; c < C; c++) {
      uv[idx(c, r) * 2] = c / (C - 1);
      uv[idx(c, r) * 2 + 1] = r / (R - 1);
    }
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  const index = [];
  for (let r = 0; r < R - 1; r++)
    for (let c = 0; c < C - 1; c++) {
      const a = idx(c, r), b = idx(c + 1, r), d = idx(c, r + 1), e = idx(c + 1, r + 1);
      index.push(a, d, b, b, d, e);
    }
  geo.setIndex(index);

  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xffffff,
    emissiveIntensity: 0.22,
    roughness: 1,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    alphaMap: makeTulleAlpha(),
  });
  scene.add(new THREE.Mesh(geo, mat));

  let visW = 1, visH = 1;
  function layout() {
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    visH = 2 * Math.tan(THREE.MathUtils.degToRad(17.5)) * -Z;
    visW = visH * camera.aspect;
    lastS = -1;
  }

  const sm = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
  const rng = (v, a, b) => Math.min(1, Math.max(0, (v - a) / (b - a)));
  const lerp = (a, b, t) => a + (b - a) * t;
  const TAU = Math.PI * 2;

  function shape(S) {
    const e = sm(rng(S, VEIL.sweep[0], VEIL.sweep[1])); // разворот на весь экран
    const ph = S * VEIL.waves * TAU;             // фаза волн — только от скролла

    // крепление всегда у пучка и всегда узкое — фата собрана под заколкой
    const pin = getPin();                        // экранные px
    const pinX = (pin.x / innerWidth - 0.5) * visW;
    const pinY = (0.5 - pin.y / innerHeight) * visH;
    const pinSpan = 0.03 * visH;
    const L = lerp(0.62, 1.25, e) * visW;
    const wEnd = lerp(0.42, 2.2, e) * visH;
    const droop = (1 - e) * 0.32 * visH;         // у невесты фата спадает вниз
    const toCam = e * 2.3;                       // на взмахе ткань летит к камере и закрывает весь кадр

    for (let r = 0; r < R; r++)
      for (let c = 0; c < C; c++) {
        const u = c / (C - 1), v = r / (R - 1) - 0.5;
        const w = lerp(pinSpan, wEnd, Math.pow(u, lerp(1.15, 0.8, e)));
        const amp = u * (0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, e * 1.4 + 0.15))); // в разгар взмаха — сильнее
        const i = idx(c, r) * 3;
        pos[i] = pinX - u * L + Math.sin(TAU * 1.2 * u - ph) * 0.035 * visW * amp;
        pos[i + 1] =
          pinY + v * w - droop * Math.pow(u, 1.4)
          + Math.sin(TAU * (0.9 * u + 0.5 * v) - ph * 1.1) * 0.07 * visH * amp;
        pos[i + 2] =
          Z
          + toCam * Math.pow(u, 1.3) * (1 - 0.35 * u)
          + Math.sin(Math.PI * (v + 0.5)) * 0.22 * u * (0.4 + e)                    // парусность
          + Math.sin(TAU * (1.5 * u + 0.8 * v) - ph * 1.4) * 0.16 * amp
          + Math.sin(TAU * (3.1 * u - 1.2 * v) - ph * 2.0) * 0.06 * amp;          // мелкая рябь
      }
    geo.attributes.position.needsUpdate = true;
    geo.computeVertexNormals();
    return e;
  }

  let lastS = -1, lastPin = "";
  addEventListener("resize", layout);
  layout();

  function frame() {
    const S = getProgress();
    const vis = sm(rng(S, 0.0, 0.06)) * (1 - sm(rng(S, VEIL.fade[0], VEIL.fade[1])));
    canvas.style.opacity = vis > 0 ? "1" : "0";
    const p = getPin(), pinKey = p.x.toFixed(1) + "," + p.y.toFixed(1);
    if (vis > 0 && (S !== lastS || pinKey !== lastPin)) {
      const e = shape(S);
      mat.opacity = lerp(VEIL.opacityRest, VEIL.opacityPeak, Math.sin(Math.PI * e)) * vis;
      renderer.render(scene, camera);
    }
    lastS = S;
    lastPin = pinKey;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

// текстура тюля: мелкая сетка, плотнее у крепления, тает к свободному краю и по кромкам
function makeTulleAlpha() {
  const W = 512, H = 256;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d");
  const img = g.createImageData(W, H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const u = x / (W - 1), v = y / (H - 1);
      const net = 0.9 + 0.1 * Math.abs(Math.sin(x * 1.3) * Math.sin(y * 1.3));
      const along = 1 - 0.55 * Math.pow(u, 1.3);
      const edge = Math.min(1, Math.min(v, 1 - v) * 10);
      const tail = Math.min(1, (1 - u) * 5);
      const root = Math.min(1, u * 14);                           // у пучка тюль собран — без резкого края
      const a = Math.max(0, Math.min(1, net * along * edge * tail * root));
      const o = (y * W + x) * 4;
      img.data[o] = img.data[o + 1] = img.data[o + 2] = a * 255;
      img.data[o + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  return new THREE.CanvasTexture(c);
}
