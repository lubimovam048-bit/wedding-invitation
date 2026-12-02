import * as THREE from "three";

/* =========================================================
   Фата — живая симуляция ткани (Verlet)
   Закреплена у правого края экрана (там, где будет пучок невесты),
   развевается ветром влево поверх страницы. Скролл даёт порывы.
   ========================================================= */
export const VEIL = {
  cols: 34,            // узлов вдоль длины фаты
  rows: 22,            // узлов поперёк
  length: 0.95,        // длина фаты (доля видимой ширины экрана)
  widthEnd: 0.55,      // ширина у свободного края (доля видимой высоты)
  widthPin: 0.05,      // ширина у крепления (собрана в пучок)
  pinX: 1.02,          // крепление чуть за правым краем экрана (доля половины ширины)
  pinY: 0.18,          // высота крепления (−1 низ … 1 верх)
  gravity: 0.35,
  wind: 1.6,           // сила ровного ветра
  gustFromScroll: 3.5, // насколько скролл раздувает фату
  opacity: 0.92,       // непрозрачность в момент взмаха
  iterations: 6,
};

export function createVeil({ canvas, getProgress }) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 50);
  const Z = -3;

  // свет: тёплое солнце сзади (просвечивает тюль) + мягкий общий
  scene.add(new THREE.HemisphereLight(0xfff3e4, 0xd9c2a0, 1.2));
  const sun = new THREE.DirectionalLight(0xffd29a, 1.8);
  sun.position.set(-2, 2, -4);
  scene.add(sun);

  const C = VEIL.cols, R = VEIL.rows, N = C * R;
  const pos = new Float32Array(N * 3);
  const prev = new Float32Array(N * 3);
  const acc = new Float32Array(N * 3);
  const pinned = new Uint8Array(N);
  const pinRest = new Float32Array(N * 3);
  // две формы: «собранная» у края и «развёрнутая» на весь экран; взмах переводит одну в другую
  const shapeA = new Float32Array(N * 3), shapeB = new Float32Array(N * 3);
  const idx = (c, r) => r * C + c;

  // геометрия
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const uv = new Float32Array(N * 2);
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
    color: 0xfff8ee,
    emissive: 0xffdcae,
    emissiveIntensity: 0.35,
    roughness: 0.95,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    alphaMap: makeTulleAlpha(),
  });
  const mesh = new THREE.Mesh(geo, mat);
  scene.add(mesh);

  // связи
  const cons = [];
  const link = (i, j, stiff = 1) => cons.push([i, j, 0, stiff, 0, 0]); // [i, j, rest, stiff, restA, restB]
  for (let r = 0; r < R; r++)
    for (let c = 0; c < C; c++) {
      if (c < C - 1) link(idx(c, r), idx(c + 1, r));
      if (r < R - 1) link(idx(c, r), idx(c, r + 1));
      if (c < C - 1 && r < R - 1) { link(idx(c, r), idx(c + 1, r + 1), 0.6); link(idx(c + 1, r), idx(c, r + 1), 0.6); }
      if (c < C - 2) link(idx(c, r), idx(c + 2, r), 0.25); // лёгкая упругость на изгиб
    }

  let visW = 1, visH = 1;
  function layout() {
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    visH = 2 * Math.tan(THREE.MathUtils.degToRad(17.5)) * -Z;
    visW = visH * camera.aspect;
    reset();
  }

  function reset() {
    const px = (visW / 2) * VEIL.pinX, py = (visH / 2) * VEIL.pinY;
    const L = visW * VEIL.length;
    for (let r = 0; r < R; r++)
      for (let c = 0; c < C; c++) {
        const u = c / (C - 1), v = r / (R - 1) - 0.5;
        const i = idx(c, r) * 3;
        // A — собрана у пучка невесты
        const w = visH * (VEIL.widthPin + (VEIL.widthEnd - VEIL.widthPin) * Math.pow(u, 0.7));
        shapeA[i] = px - u * L;
        shapeA[i + 1] = py + v * w - u * 0.15 * visH;
        shapeA[i + 2] = Z + Math.sin(u * 3 + v * 2) * 0.02;
        // B — расправлена во весь экран: крепление тянется по всему правому краю
        shapeB[i] = (visW / 2) * 1.06 - u * visW * 1.3;
        shapeB[i + 1] = v * visH * 1.5;
        shapeB[i + 2] = Z + 0.1;
        pos[i] = prev[i] = shapeA[i];
        pos[i + 1] = prev[i + 1] = shapeA[i + 1];
        pos[i + 2] = prev[i + 2] = shapeA[i + 2];
        pinned[idx(c, r)] = c === 0 ? 1 : 0;
      }
    const len = (arr, a, b) => Math.hypot(arr[b] - arr[a], arr[b + 1] - arr[a + 1], arr[b + 2] - arr[a + 2]);
    for (const k of cons) {
      const a = k[0] * 3, b = k[1] * 3;
      k[4] = len(shapeA, a, b);
      k[5] = len(shapeB, a, b);
      k[2] = k[4];
    }
  }
  addEventListener("resize", layout);
  layout();

  // порывы от скролла
  let lastY = scrollY, gust = 0;
  addEventListener("scroll", () => {
    const dy = scrollY - lastY;
    lastY = scrollY;
    gust = Math.min(1.5, gust + Math.abs(dy) / 400);
  }, { passive: true });

  const va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3(), n = new THREE.Vector3();
  function step(dt, t) {
    acc.fill(0);
    // гравитация
    for (let i = 0; i < N; i++) acc[i * 3 + 1] -= VEIL.gravity * (1 - 0.7 * sweep);

    // ветер: давит на ткань по нормали каждого треугольника — так она надувается и даёт складки
    const g = 1 + gust * VEIL.gustFromScroll + sweep * 2.5;
    const wx = -VEIL.wind * (0.8 + 0.35 * Math.sin(t * 0.9) + 0.25 * Math.sin(t * 2.3 + 1)) * g;
    const wy = (0.25 * Math.sin(t * 0.7) + 0.12 * Math.sin(t * 1.9)) * g;
    const wz = (0.5 * Math.sin(t * 1.3) + 0.3 * Math.cos(t * 0.6)) * g;
    for (let k = 0; k < index.length; k += 3) {
      const a = index[k] * 3, b = index[k + 1] * 3, c = index[k + 2] * 3;
      va.fromArray(pos, a); vb.fromArray(pos, b); vc.fromArray(pos, c);
      n.subVectors(vb, va).cross(vc.sub(va));
      const area = n.length() * 0.5;
      if (area < 1e-8) continue;
      n.normalize();
      // скорость треугольника (Verlet: pos − prev)
      const vx = (pos[a] - prev[a] + pos[b] - prev[b] + pos[c] - prev[c]) / (3 * dt);
      const vy = (pos[a + 1] - prev[a + 1] + pos[b + 1] - prev[b + 1] + pos[c + 1] - prev[c + 1]) / (3 * dt);
      const vz = (pos[a + 2] - prev[a + 2] + pos[b + 2] - prev[b + 2] + pos[c + 2] - prev[c + 2]) / (3 * dt);
      // местная турбулентность — разная по длине фаты
      const px = va.x;
      const tx = wx * (1 + 0.3 * Math.sin(px * 4 + t * 3));
      const tz = wz + 0.6 * Math.sin(px * 6 - t * 2.4);
      const dot = n.x * (tx - vx) + n.y * (wy - vy) + n.z * (tz - vz);
      const f = (dot * area * 60) / 3;
      for (const i of [a, b, c]) { acc[i] += n.x * f; acc[i + 1] += n.y * f; acc[i + 2] += n.z * f; }
    }

    // интеграция Verlet с затуханием (тюль лёгкий — воздух сильно гасит)
    const damp = 0.975, dt2 = dt * dt;
    for (let p = 0; p < N; p++) {
      const i = p * 3;
      if (pinned[p]) {
        // крепление: от пучка невесты — к правому краю целиком; чуть «дышит»
        pos[i] = shapeA[i] + (shapeB[i] - shapeA[i]) * sweep;
        pos[i + 1] = shapeA[i + 1] + (shapeB[i + 1] - shapeA[i + 1]) * sweep + Math.sin(t * 0.8) * 0.01;
        pos[i + 2] = shapeA[i + 2] + (shapeB[i + 2] - shapeA[i + 2]) * sweep;
        prev[i] = pos[i]; prev[i + 1] = pos[i + 1]; prev[i + 2] = pos[i + 2];
        continue;
      }
      for (let k = 0; k < 3; k++) {
        const x = pos[i + k];
        pos[i + k] = x + (x - prev[i + k]) * damp + acc[i + k] * dt2;
        prev[i + k] = x;
      }
    }

    // связи
    for (let it = 0; it < VEIL.iterations; it++)
      for (const [pi, pj, rest, stiff] of cons) {
        const a = pi * 3, b = pj * 3;
        const dx = pos[b] - pos[a], dy = pos[b + 1] - pos[a + 1], dz = pos[b + 2] - pos[a + 2];
        const len = Math.hypot(dx, dy, dz) || 1e-6;
        // тюль почти не тянется, но может свободно сминаться
        const diff = len > rest ? ((len - rest) / len) * stiff : ((len - rest) / len) * stiff * 0.15;
        const wa = pinned[pi] ? 0 : 1, wb = pinned[pj] ? 0 : 1, ws = wa + wb;
        if (!ws) continue;
        const ka = (diff * wa) / ws, kb = (diff * wb) / ws;
        pos[a] += dx * ka; pos[a + 1] += dy * ka; pos[a + 2] += dz * ka;
        pos[b] -= dx * kb; pos[b + 1] -= dy * kb; pos[b + 2] -= dz * kb;
      }

    // не даём уйти сквозь камеру
    for (let p = 0; p < N; p++) if (pos[p * 3 + 2] > Z + 1.4) pos[p * 3 + 2] = Z + 1.4;
  }

  const clock = new THREE.Clock();
  let simTime = 0, sweep = 0;
  function frame() {
    const dtReal = Math.min(clock.getDelta(), 1 / 20);
    // T: 0 — фата ещё у края, 1 — взмах закончился, фон сменился
    const T = getProgress();
    sweep = T * T * (3 - 2 * T);
    for (const k of cons) k[2] = k[4] + (k[5] - k[4]) * sweep;
    const sm = (x) => x * x * (3 - 2 * x);
    const vis = sm(Math.min(1, T / 0.18)) * (1 - sm(Math.max(0, (T - 0.78) / 0.22)));
    canvas.style.opacity = vis > 0 ? "1" : "0";
    if (vis > 0) {
      const sub = 2, dt = 1 / 120;
      const steps = Math.max(1, Math.round(dtReal / (1 / 60))) * sub;
      for (let s = 0; s < steps; s++) { simTime += dt; step(dt, simTime); }
      gust *= Math.pow(0.2, dtReal); // порыв быстро стихает
      geo.attributes.position.needsUpdate = true;
      geo.computeVertexNormals();
      mat.opacity = VEIL.opacity * vis;
      mat.emissiveIntensity = 0.35 + 0.4 * sweep;
      renderer.render(scene, camera);
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

// текстура тюля: мелкая сетка + плотнее у крепления, тает к свободному краю и по кромкам
function makeTulleAlpha() {
  const W = 512, H = 256;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d");
  const img = g.createImageData(W, H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const u = x / (W - 1), v = y / (H - 1);
      const net = 0.78 + 0.22 * Math.abs(Math.sin(x * 1.3) * Math.sin(y * 1.3));
      const along = 1 - 0.65 * Math.pow(u, 1.4);                 // к концу тоньше
      const edge = Math.min(1, Math.min(v, 1 - v) * 9);           // мягкие кромки
      const tail = Math.min(1, (1 - u) * 6);                      // растворяется на конце
      const a = Math.max(0, Math.min(1, net * along * edge * tail));
      const o = (y * W + x) * 4;
      img.data[o] = img.data[o + 1] = img.data[o + 2] = a * 255;
      img.data[o + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}
