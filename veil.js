import * as THREE from "three";

/* =========================================================
   Фата — настоящая ткань (Verlet), по мотивам «пластичной» симуляции:
   связи по соседям + диагонали + жёсткость на изгиб (через 2 и через 5 узлов),
   «привязи» к креплению, мягкие заломы в форме покоя, затухание, 8 подшагов.

   Крепление — узкий край у пучка невесты, всегда неподвижный относительно неё.
   Ветер даёт только скролл: листаешь — ткань подхватывает, перестал — она оседает.

   S — прогресс сцены 0…1 (панорама → взмах → светлый фон).
   ========================================================= */
export const VEIL = {
  cols: 40,            // узлов вдоль фаты (от пучка к свободному краю)
  rows: 24,            // узлов поперёк
  length: 1.25,        // длина фаты (доля видимой ширины экрана)
  widthEnd: 0.95,      // ширина свободного края (доля видимой высоты)
  widthPin: 0.03,      // ширина у пучка
  damping: 0.3,
  stiffness: 0.6,      // жёсткость на изгиб
  crumple: 0.35,       // мягкие заломы ткани
  gravity: 2.6,        // в долях высоты экрана в секунду²
  maxSpeed: 12,
  steps: 8,
  windFromScroll: 2.2, // как сильно скролл раздувает фату
  sweepWind: 7.5,      // ветер на взмахе — уносит ткань к камере, она застилает кадр
  sweep: [0.42, 0.85],
  fade: [0.84, 1],
  opacityRest: 0.72,
  opacityPeak: 0.95,
  // фата из точек — как сетка тюля
  dotsU: 190,          // точек вдоль фаты
  dotsV: 110,          // точек поперёк
  dotSize: 2.4,        // размер точки (px при обычном удалении)
  filmOpacity: 0.1,    // едва заметная «плёнка» под точками, чтобы читалась ткань
  // частицы: как облако точек, которое плавно держится формы фаты
  follow: 4.5,         // как быстро точка догоняет своё место на ткани (меньше — плавнее, тягучее)
  drift: 0.006,        // постоянный мягкий дрейф (доля высоты экрана)
  stir: 0.05,          // насколько скролл взбалтывает точки
  scatter: 0.35,       // разлёт в конце, когда фон становится светлым
};

export function createVeil({ canvas, getProgress, getPin }) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.05, 50);
  const Z = -3;

  scene.add(new THREE.HemisphereLight(0xffffff, 0xe9e4dc, 1.5));
  const key = new THREE.DirectionalLight(0xffffff, 1.1);
  key.position.set(-1.5, 2, 3);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xfff6ec, 0.8);
  rim.position.set(2, 1, -3);
  scene.add(rim);

  const C = VEIL.cols, R = VEIL.rows, N = C * R;
  const id = (c, r) => r * C + c;
  const pos = new Float32Array(N * 3), prev = new Float32Array(N * 3);
  const rest = new Float32Array(N * 3);          // форма покоя относительно центра крепления
  const pinOff = new Float32Array(R * 3);        // смещения узлов крепления от центра пучка
  const tether = new Float32Array(N);            // «привязь»: макс. расстояние до пучка

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const uv = new Float32Array(N * 2);
  for (let r = 0; r < R; r++)
    for (let c = 0; c < C; c++) { uv[id(c, r) * 2] = c / (C - 1); uv[id(c, r) * 2 + 1] = r / (R - 1); }
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  const index = [];
  for (let r = 0; r < R - 1; r++)
    for (let c = 0; c < C - 1; c++) {
      const a = id(c, r), b = id(c + 1, r), d = id(c, r + 1), e = id(c + 1, r + 1);
      index.push(a, d, b, b, d, e);
    }
  geo.setIndex(index);

  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.22, roughness: 1,
    side: THREE.DoubleSide, transparent: true, opacity: 0, depthWrite: false,
    alphaMap: makeTulleAlpha(),
  });
  scene.add(new THREE.Mesh(geo, mat));

  /* --- точки: плотная сетка тюля, интерполированная по симуляции ткани --- */
  const DU = VEIL.dotsU, DV = VEIL.dotsV, DN = DU * DV;
  const dPos = new Float32Array(DN * 3);       // где точка сейчас (рисуем)
  const dTgt = new Float32Array(DN * 3);       // её место на ткани
  let dotsReady = false;
  const dU = new Float32Array(DN), dV = new Float32Array(DN), dRnd = new Float32Array(DN);
  for (let j = 0; j < DV; j++)
    for (let i = 0; i < DU; i++) {
      const k = j * DU + i;
      // соты: каждый второй ряд сдвинут на полшага — как ячейки тюля
      dU[k] = Math.min(1, (i + (j & 1) * 0.5) / (DU - 1));
      dV[k] = j / (DV - 1);
      dRnd[k] = Math.random();
    }
  const dGeo = new THREE.BufferGeometry();
  dGeo.setAttribute("position", new THREE.BufferAttribute(dPos, 3));
  dGeo.setAttribute("aU", new THREE.BufferAttribute(dU, 1));
  dGeo.setAttribute("aV", new THREE.BufferAttribute(dV, 1));
  dGeo.setAttribute("aRnd", new THREE.BufferAttribute(dRnd, 1));
  const dMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: {
      uTime: { value: 0 }, uOpacity: { value: 0 }, uDissolve: { value: 0 },
      uSize: { value: VEIL.dotSize * Math.min(devicePixelRatio, 2) },
    },
    vertexShader: `
      attribute float aU, aV, aRnd;
      uniform float uTime, uSize, uDissolve;
      varying float vA;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = uSize * (3.0 / -mv.z) * (0.8 + 0.5 * aRnd);
        // плотнее у пучка, тает к свободному краю и по кромкам
        float edge = smoothstep(0.0, 0.12, aV) * smoothstep(0.0, 0.12, 1.0 - aV);
        float tail = smoothstep(0.0, 0.25, 1.0 - aU);
        float root = smoothstep(0.0, 0.08, aU);
        float twinkle = 0.75 + 0.25 * sin(uTime * (1.5 + 2.0 * aRnd) + aRnd * 40.0);
        // в конце точки рассыпаются: каждая гаснет в свой момент
        float keep = 1.0 - smoothstep(aRnd - 0.15, aRnd, uDissolve * 1.15);
        vA = edge * tail * root * twinkle * keep * (1.0 - 0.45 * aU);
      }`,
    fragmentShader: `
      uniform float uOpacity;
      varying float vA;
      void main() {
        vec2 d = gl_PointCoord - 0.5;
        float r = length(d);
        float a = smoothstep(0.5, 0.15, r);          // мягкая круглая точка
        gl_FragColor = vec4(1.0, 0.985, 0.96, a * vA * uOpacity);
      }`,
  });
  const dots = new THREE.Points(dGeo, dMat);
  dots.frustumCulled = false;
  scene.add(dots);

  // место каждой точки на ткани — билинейно из сетки симуляции
  function sampleTargets() {
    for (let k = 0; k < DN; k++) {
      const fu = dU[k] * (C - 1), fv = dV[k] * (R - 1);
      const c0 = Math.min(C - 2, Math.floor(fu)), r0 = Math.min(R - 2, Math.floor(fv));
      const tu = fu - c0, tv = fv - r0;
      const a = id(c0, r0) * 3, b = id(c0 + 1, r0) * 3, c = id(c0, r0 + 1) * 3, d = id(c0 + 1, r0 + 1) * 3;
      for (let q = 0; q < 3; q++) {
        const top = pos[a + q] + (pos[b + q] - pos[a + q]) * tu;
        const bot = pos[c + q] + (pos[d + q] - pos[c + q]) * tu;
        dTgt[k * 3 + q] = top + (bot - top) * tv;
      }
    }
  }

  // вихревой шум (curl от суммы синусов) — плавный, без «дрожи»
  function curl(x, y, z, t, out) {
    out[0] = Math.cos(1.7 * y + 0.6 * t) - Math.sin(1.3 * z - 0.4 * t) + 0.5 * Math.cos(3.1 * y - 0.9 * t);
    out[1] = Math.cos(1.5 * z + 0.5 * t) - Math.sin(1.9 * x + 0.7 * t) + 0.5 * Math.cos(2.7 * z + 0.8 * t);
    out[2] = Math.cos(1.6 * x - 0.5 * t) - Math.sin(1.4 * y + 0.6 * t) + 0.5 * Math.cos(2.9 * x - 0.7 * t);
  }
  const cv = [0, 0, 0];

  function updateDots(dt, t, stirAmt, scatterAmt) {
    sampleTargets();
    if (!dotsReady) { dPos.set(dTgt); dotsReady = true; }
    const k = 1 - Math.exp(-VEIL.follow * (1 - 0.85 * scatterAmt) * dt);
    const amp = visH * (VEIL.drift + VEIL.stir * stirAmt + VEIL.scatter * scatterAmt * scatterAmt);
    const f = 2.2 / visH;
    for (let i = 0; i < DN; i++) {
      const o = i * 3;
      const x = dPos[o], y = dPos[o + 1], z = dPos[o + 2];
      // у пучка точки держатся крепче, к свободному краю — свободнее
      const free = 0.25 + 0.75 * dU[i];
      curl(x * f + dRnd[i] * 3, y * f, z * f, t * 0.6 + dRnd[i], cv);
      const tx = dTgt[o] + cv[0] * amp * free;
      const ty = dTgt[o + 1] + cv[1] * amp * free;
      const tz = dTgt[o + 2] + cv[2] * amp * free;
      dPos[o] = x + (tx - x) * k;
      dPos[o + 1] = y + (ty - y) * k;
      dPos[o + 2] = Math.min(-0.2, z + (tz - z) * k);
    }
    dGeo.attributes.position.needsUpdate = true;
  }

  // связи: [i, j, restLen, stiffness]
  const links = [];
  const bend = 0.02 + (0.6 - 0.02) * VEIL.stiffness;
  function buildLinks() {
    links.length = 0;
    const add = (a, b, k) => {
      const dx = rest[b * 3] - rest[a * 3], dy = rest[b * 3 + 1] - rest[a * 3 + 1], dz = rest[b * 3 + 2] - rest[a * 3 + 2];
      links.push([a, b, Math.hypot(dx, dy, dz), k]);
    };
    for (let r = 0; r < R; r++)
      for (let c = 0; c < C; c++) {
        if (c + 1 < C) add(id(c, r), id(c + 1, r), 1);
        if (r + 1 < R) add(id(c, r), id(c, r + 1), 1);
        if (c + 1 < C && r + 1 < R) { add(id(c, r), id(c + 1, r + 1), 0.5); add(id(c + 1, r), id(c, r + 1), 0.5); }
        if (c + 2 < C) add(id(c, r), id(c + 2, r), bend);
        if (r + 2 < R) add(id(c, r), id(c, r + 2), bend);
        if (c + 5 < C) add(id(c, r), id(c + 5, r), bend * 0.5);
        if (r + 5 < R) add(id(c, r), id(c, r + 5), bend * 0.5);
      }
  }

  let visW = 1, visH = 1;
  const ridge = (x) => Math.sqrt(Math.sin(x) ** 2 + 0.03) - 0.64;
  function buildRest() {
    const L = VEIL.length * visW;
    for (let r = 0; r < R; r++)
      for (let c = 0; c < C; c++) {
        const u = c / (C - 1), v = r / (R - 1);
        const w = visH * (VEIL.widthPin + (VEIL.widthEnd - VEIL.widthPin) * Math.pow(u, 0.8));
        const crease = VEIL.crumple * 0.045 * visH * (
          ridge(2.7 * u + 2.9 * v + 0.7) + 0.8 * ridge(-2.6 * u + 3.3 * v + 2.1) +
          0.5 * Math.sin(4.9 * u - 1.4 * v + 2.2) + 0.55 * ridge(1.1 * u + 6.4 * v + 1.3));
        const i = id(c, r) * 3;
        // в покое фата свисает от пучка вниз, чуть уходя влево; ширина — поперёк
        rest[i] = -u * L * 0.35 + (v - 0.5) * w;
        rest[i + 1] = -u * L * 0.94;
        rest[i + 2] = crease * u;
        tether[id(c, r)] = Math.hypot(rest[i], rest[i + 1], rest[i + 2]) * 1.02;
      }
    for (let r = 0; r < R; r++)
      for (let a = 0; a < 3; a++) pinOff[r * 3 + a] = rest[id(0, r) * 3 + a];
    buildLinks();
  }

  const pin = new THREE.Vector3();
  function readPin() {
    const p = getPin();
    pin.set((p.x / innerWidth - 0.5) * visW, (0.5 - p.y / innerHeight) * visH, Z);
  }

  let T = 0, flip = false;
  // wind — сила ветра (0 — штиль)
  function step(h, wind, dampingOverride) {
    T += h;
    flip = !flip;
    const damping = dampingOverride ?? VEIL.damping;
    const damp = Math.exp(-(0.15 + 5.85 * damping) * h);
    const g = VEIL.gravity * visH * (1 - Math.min(0.85, wind / 6));
    const vmax = VEIL.maxSpeed * visH * h;
    const h2 = h * h;
    for (let r = 0; r < R; r++)
      for (let c = 1; c < C; c++) {
        const i = id(c, r) * 3;
        const u = c / (C - 1), v = r / (R - 1);
        const s1 = Math.sin(9.1 * u - 3.7 * v + 3.1 * T);
        const s2 = Math.sin(6.3 * u + 7.9 * v - 2.3 * T + 1.3);
        const s3 = Math.sin(2.9 * u + 1.7 * T + 0.8 * Math.sin(0.5 * T)) * Math.cos(2.3 * v - 0.9 * T);
        // ветер: влево и к камере, с рябью по ткани; свободный край ловит больше
        const reach = 0.25 + 0.75 * u;
        const acc0 = -wind * reach * (0.9 + 0.25 * Math.sin(3.3 * v + 1.1 * T + u));
        const acc1 = wind * 0.35 * s2 * reach - g;
        const acc2 = wind * reach * (0.55 + 0.45 * s1 + 0.35 * s2 + 0.3 * s3);
        for (let a = 0; a < 3; a++) {
          const acc = a === 0 ? acc0 : a === 1 ? acc1 : acc2;
          let vel = (pos[i + a] - prev[i + a]) * damp + acc * h2;
          if (vel > vmax) vel = vmax; else if (vel < -vmax) vel = -vmax;
          prev[i + a] = pos[i + a];
          pos[i + a] += vel;
        }
      }
    // крепление — жёстко у пучка
    for (let r = 0; r < R; r++) {
      const i = id(0, r) * 3;
      pos[i] = prev[i] = pin.x + pinOff[r * 3];
      pos[i + 1] = prev[i + 1] = pin.y + pinOff[r * 3 + 1];
      pos[i + 2] = prev[i + 2] = pin.z + pinOff[r * 3 + 2];
    }
    // связи — проход то вперёд, то назад
    const n = links.length;
    for (let q = 0; q < n; q++) {
      const lk = links[flip ? q : n - 1 - q];
      const a = lk[0], b = lk[1];
      const fa = a % C === 0 ? 0 : 1, fb = b % C === 0 ? 0 : 1, ws = fa + fb;
      if (!ws) continue;
      const ia = a * 3, ib = b * 3;
      const dx = pos[ib] - pos[ia], dy = pos[ib + 1] - pos[ia + 1], dz = pos[ib + 2] - pos[ia + 2];
      const len = Math.hypot(dx, dy, dz) || 1e-9;
      const corr = ((len - lk[2]) / len) * lk[3];
      const ca = (corr * fa) / ws, cb = (corr * fb) / ws;
      pos[ia] += dx * ca; pos[ia + 1] += dy * ca; pos[ia + 2] += dz * ca;
      pos[ib] -= dx * cb; pos[ib + 1] -= dy * cb; pos[ib + 2] -= dz * cb;
    }
    // «привязи»: ни одна точка не уходит от пучка дальше, чем позволяет ткань
    for (let k = 0; k < N; k++) {
      if (k % C === 0) continue;
      const i = k * 3;
      const dx = pos[i] - pin.x, dy = pos[i + 1] - pin.y, dz = pos[i + 2] - pin.z;
      const d = Math.hypot(dx, dy, dz), m = tether[k];
      if (d > m) { const s = m / d; pos[i] = pin.x + dx * s; pos[i + 1] = pin.y + dy * s; pos[i + 2] = pin.z + dz * s; }
      if (pos[i + 2] > -0.25) pos[i + 2] = -0.25;   // не пускаем ткань за камеру
    }
  }

  function resetPose() {
    readPin();
    for (let k = 0; k < N; k++)
      for (let a = 0; a < 3; a++) pos[k * 3 + a] = prev[k * 3 + a] = (a === 0 ? pin.x : a === 1 ? pin.y : pin.z) + rest[k * 3 + a];
    // «отвисеть» заранее, чтобы фата никогда не появлялась плоским листом
    for (let s = 0; s < 360; s++) step(1 / 240, 0, 1);
  }

  function layout() {
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    visH = 2 * Math.tan(THREE.MathUtils.degToRad(17.5)) * -Z;
    visW = visH * camera.aspect;
    buildRest();
    resetPose();
  }

  // скорость скролла → порыв (быстро гаснет)
  let lastY = scrollY, gust = 0;
  addEventListener("scroll", () => {
    gust = Math.min(2, gust + Math.abs(scrollY - lastY) / 350);
    lastY = scrollY;
  }, { passive: true });

  addEventListener("resize", layout);
  layout();

  const sm = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
  const rng = (v, a, b) => Math.min(1, Math.max(0, (v - a) / (b - a)));
  let last = performance.now(), wasVisible = false;

  function frame(now) {
    const dt = Math.max(0, Math.min((now - last) / 1000, 1 / 30));
    last = now;
    const S = getProgress();
    const e = sm(rng(S, VEIL.sweep[0], VEIL.sweep[1]));
    const vis = sm(rng(S, 0, 0.06)) * (1 - sm(rng(S, VEIL.fade[0], VEIL.fade[1])));
    canvas.style.opacity = vis > 0 ? "1" : "0";
    if (vis > 0) {
      if (!wasVisible) { resetPose(); dotsReady = false; }
      readPin();
      const wind = gust * VEIL.windFromScroll + Math.sin(Math.PI * Math.min(1, e * 1.15)) * VEIL.sweepWind + e * 2.5;
      const h = dt / VEIL.steps;
      for (let s = 0; s < VEIL.steps; s++) step(h, wind);
      gust *= Math.pow(0.15, dt);
      geo.attributes.position.needsUpdate = true;
      geo.computeVertexNormals();
      const op = (VEIL.opacityRest + (VEIL.opacityPeak - VEIL.opacityRest) * Math.sin(Math.PI * e)) * vis;
      mat.opacity = op * VEIL.filmOpacity;
      updateDots(dt, now / 1000, Math.min(1, gust), sm(rng(S, VEIL.fade[0] - 0.12, VEIL.fade[1])));
      dMat.uniforms.uTime.value = now / 1000;
      dMat.uniforms.uOpacity.value = Math.min(1, op * 1.25);
      dMat.uniforms.uDissolve.value = sm(rng(S, VEIL.fade[0] - 0.1, VEIL.fade[1]));
      renderer.render(scene, camera);
    }
    wasVisible = vis > 0;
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
      const root = Math.min(1, u * 14);
      const a = Math.max(0, Math.min(1, net * along * edge * tail * root));
      const o = (y * W + x) * 4;
      img.data[o] = img.data[o + 1] = img.data[o + 2] = a * 255;
      img.data[o + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  return new THREE.CanvasTexture(c);
}
