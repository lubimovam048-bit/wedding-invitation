import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { applyEmboss, embossImage } from "./emboss.js?v=56";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { createEnvelope, loadEnvelopeTextures } from "./envelope.js?v=12";

/* =========================================================
   Настройки сцены — всё, что может понадобиться подкрутить
   ========================================================= */
const CONFIG = {
  modelUrl: "assets/bouquet.glb?v=60",       // положи сюда модель — заглушка заменится автоматически
  modelRotation: [0, 0, 0],             // поправка ориентации модели (радианы), если сервис отдал её «лёжа»
  bouquetSize: 0.5,                     // высота букета в единицах сцены

  // точка вылета — центр арки на фоне (доли ширины/высоты картинки)
  anchor: {
    // at — ладонь поднятой руки невесты, букет у неё в руке;
    // archWidth — ширина арки в долях ширины картинки
    landscape: { img: [1672, 941], at: [0.4981, 0.5244], archWidth: 0.242 },
    portrait:  { img: [941, 1672], at: [0.4797, 0.492], archWidth: 0.436 },
  },

  // куда букет «приземляется» (экранные координаты NDC: -1..1) и на каком расстоянии от камеры
  // после приземления купол букета — полукруг на всю ширину экрана:
  // центр на нижней кромке, диаметр = ширина экрана × landFill
  landFill: 1.04,
  inHands: 0.095,      // размер букета у невесты: ~30 см при арке ~2,2 м

  // физика броска
  throwHeight: 0.15,   // высота дуги (доля расстояния до арки)
  gripOffset: 0.13,    // насколько центр букета выше ладони (единицы сцены)
  tumbles: 2.25,       // сколько раз перевернётся через «голову» (x.25 → ляжет цветами к нам)
  spins: 0.6,          // оборотов вокруг стебля
  drift: 0.04,         // снос в сторону (доля расстояния до арки)
  slowmo: 1.25,        // >1 — букет замедляется на подлёте (1 — без замедления)

  maxBlur: 14,
  // букет по расстоянию: вдали — как арка (мягче, тусклее), рядом — светлее и чётче
  distance: {
    exposureFar: 1.12, exposureNear: 1.25,   // вдали тёплый и светлый, как цветы на арке
    satFar: 0.86, satNear: 0.98,
    sepiaFar: 0.18, sepiaNear: 0.06,
    contrastFar: 0.95, contrastNear: 1.03,
    softFar: 0,                              // без размытия: маленький букет и так мягкий
  },                          // px, размытие букета после приземления

  // «фотографичность» материала модели
  material: {
    specular: 0.12,      // сервис выкрутил блеск в 2 раза — отсюда «пластик»
    roughness: 0.85,     // лепестки матовые: карту шероховатости из модели не используем
    sheen: 0.15,         // бархатистость лепестков, ловит контровой свет
    sheenColor: 0xfff1dc,
    glow: 0.0,           // лёгкое тёплое свечение — имитация просвечивающих лепестков
  },
};

/* ---------- helpers ---------- */
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const range = (v, a, b) => clamp((v - a) / (b - a));
const smooth = (t) => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;
const root = document.documentElement;
const isPortrait = () => innerHeight >= innerWidth;

/* ---------- renderer ---------- */
const canvas = document.querySelector(".scene__canvas");
const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.2;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(35, 1, 0.05, 200);

/* ---------- light: golden hour, sun behind the arch ---------- */
scene.add(new THREE.HemisphereLight(0xffe4c4, 0x9a9468, 1.3));
// тёплая дымка: вдали букет тонет в золотом воздухе, как всё в кадре
scene.fog = new THREE.Fog(0xf3cfa4, 3, 70);
const sun = new THREE.DirectionalLight(0xffc27a, 3.5); // контровой — со стороны солнца за аркой
sun.position.set(-4, 3, -8);
scene.add(sun);
const fill = new THREE.DirectionalLight(0xffeedd, 0.9); // мягкий фронтальный
fill.position.set(1, 1.5, 4);
scene.add(fill);

/* ---------- bouquet ---------- */
const bouquet = new THREE.Group();
scene.add(bouquet);
let model = makePlaceholderBouquet();
bouquet.add(model);

let modelReady;
const modelPromise = new Promise((r) => (modelReady = r));
const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
loader.load(
  CONFIG.modelUrl,
  (gltf) => {
    const m = gltf.scene;
    m.traverse((o) => {
      if (!o.isMesh) return;
      o.material = makePetalMaterial(o.material);
    });
    m.rotation.set(...CONFIG.modelRotation);
    const box = new THREE.Box3().setFromObject(m);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const s = CONFIG.bouquetSize / Math.max(size.x, size.y, size.z);
    domeDiameter = Math.max(size.x, size.z) * s;
    const wrap = new THREE.Group();
    m.position.sub(center);
    wrap.add(m);
    wrap.scale.setScalar(s);
    bouquet.remove(model);
    model = wrap;
    bouquet.add(model);
    modelReady();
  },
  undefined,
  () => modelReady() // модели нет — остаётся заглушка
);

function makePetalMaterial(src) {
  const c = CONFIG.material;
  const m = new THREE.MeshPhysicalMaterial({
    map: src.map,
    normalMap: src.normalMap,
    metalnessMap: src.metalnessMap,
    metalness: 0,
    roughness: c.roughness,
    specularIntensity: c.specular,
    sheen: c.sheen,
    sheenColor: new THREE.Color(c.sheenColor),
    sheenRoughness: 0.8,
    emissive: new THREE.Color(0xffd9a8),
    emissiveMap: src.map,
    emissiveIntensity: c.glow,
    side: THREE.DoubleSide,
  });
  if (src.normalScale) m.normalScale.copy(src.normalScale);
  return m;
}

function makePlaceholderBouquet() {
  const g = new THREE.Group();
  const petal = new THREE.MeshStandardMaterial({ color: 0xf8f2e7, roughness: 0.75 });
  const bud = new THREE.MeshStandardMaterial({ color: 0xf3ecdf, roughness: 0.45 });
  const leaf = new THREE.MeshStandardMaterial({ color: 0x8ea397, roughness: 0.8, side: THREE.DoubleSide });
  const satin = new THREE.MeshStandardMaterial({ color: 0xefe3cf, roughness: 0.35 });
  const pearl = new THREE.MeshStandardMaterial({ color: 0xfffbf2, roughness: 0.15, metalness: 0.1 });
  const stem = new THREE.MeshStandardMaterial({ color: 0x6f8a3e, roughness: 0.6 });

  // «пион» — смятая сфера
  const peonyGeo = new THREE.IcosahedronGeometry(0.075, 3);
  const p = peonyGeo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(p, i);
    const n = 1 + 0.12 * Math.sin(v.x * 90) * Math.sin(v.y * 80) * Math.sin(v.z * 70);
    v.multiplyScalar(n);
    v.y *= 0.8;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  peonyGeo.computeVertexNormals();
  const budGeo = new THREE.SphereGeometry(0.04, 20, 16);
  const leafGeo = new THREE.CircleGeometry(0.03, 16);

  const R = 0.2;
  const N = 46;
  for (let i = 0; i < N; i++) {
    // точки по куполу (верхняя полусфера)
    const y = 1 - (i / (N - 1)) * 0.95;
    const r = Math.sqrt(1 - y * y);
    const th = i * 2.39996;
    const dir = new THREE.Vector3(Math.cos(th) * r, y, Math.sin(th) * r);
    const isBud = i % 4 === 3;
    const m = new THREE.Mesh(isBud ? budGeo : peonyGeo, isBud ? bud : petal);
    m.position.copy(dir).multiplyScalar(R * (isBud ? 1.02 : 0.95));
    m.lookAt(dir.clone().multiplyScalar(2));
    m.scale.setScalar(0.85 + ((i * 37) % 10) / 30);
    g.add(m);
  }
  for (let i = 0; i < 70; i++) {
    const th = i * 2.39996;
    const y = 0.75 - (i / 70) * 0.85;
    const r = Math.sqrt(1 - y * y);
    const dir = new THREE.Vector3(Math.cos(th) * r, y, Math.sin(th) * r);
    const m = new THREE.Mesh(leafGeo, leaf);
    m.position.copy(dir).multiplyScalar(R * 1.12);
    m.lookAt(dir.clone().multiplyScalar(3));
    m.rotateX(0.6);
    g.add(m);
  }
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.03, 0.24, 24), satin);
  handle.position.y = -0.17;
  g.add(handle);
  for (let i = 0; i < 6; i++) {
    const pr = new THREE.Mesh(new THREE.SphereGeometry(0.007, 12, 8), pearl);
    pr.position.set(0, -0.08 - i * 0.035, 0.035);
    g.add(pr);
  }
  const stems = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.03, 0.09, 16), stem);
  stems.position.y = -0.335;
  g.add(stems);

  g.scale.setScalar(CONFIG.bouquetSize / 0.6);
  return g;
}

/* ---------- falling petals ---------- */
const petals = new THREE.Group();
scene.add(petals);
{
  const geo = new THREE.PlaneGeometry(0.06, 0.08);
  const mat = new THREE.MeshStandardMaterial({ color: 0xfbf5ea, roughness: 0.8, side: THREE.DoubleSide, transparent: true, opacity: 0.9 });
  for (let i = 0; i < 26; i++) {
    const m = new THREE.Mesh(geo, mat);
    m.userData = {
      x: (Math.random() - 0.5) * 6,
      z: -2 - Math.random() * 10,
      y0: Math.random() * 6,
      speed: 0.15 + Math.random() * 0.25,
      spin: Math.random() * 6,
    };
    petals.add(m);
  }
}

/* ---------- layout ---------- */
function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize);
resize();

// экранная позиция центра арки с учётом object-fit: cover и лёгкого наезда фона
function anchorNDC(bgScale) {
  const o = isPortrait() ? CONFIG.anchor.portrait : CONFIG.anchor.landscape;
  const [iw, ih] = o.img;
  const s = Math.max(innerWidth / iw, innerHeight / ih);
  const w = iw * s, h = ih * s;
  let x = (innerWidth - w) / 2 + o.at[0] * w;
  let y = (innerHeight - h) / 2 + o.at[1] * h;
  const ox = innerWidth * o.at[0], oy = innerHeight * o.at[1];
  x = ox + (x - ox) * bgScale;
  y = oy + (y - oy) * bgScale;
  archScreenFrac = (o.archWidth * w * bgScale) / innerWidth;
  return [(x / innerWidth) * 2 - 1, -((y / innerHeight) * 2 - 1)];
}

const tmp = new THREE.Vector3();
function ndcToWorld(nx, ny, dist, out) {
  tmp.set(nx, ny, 0.5).unproject(camera).sub(camera.position).normalize();
  return out.copy(camera.position).addScaledVector(tmp, dist);
}
// точка приземления в координатах камеры: центр купола на нижней кромке экрана,
// расстояние подобрано так, чтобы диаметр купола занял всю ширину
let domeDiameter = CONFIG.bouquetSize * 0.85;
let archScreenFrac = 0.4;
// стартовое расстояние: букет в арке занимает startFill ширины экрана
function startDistance() {
  const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  return domeDiameter / (CONFIG.inHands * archScreenFrac * 2 * tanV * camera.aspect);
}
function landPoint(out) {
  const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const visibleWidthPerUnit = 2 * tanV * camera.aspect;
  const d = (domeDiameter / CONFIG.landFill) / visibleWidthPerUnit;
  return out.set(0, -tanV * d, -d);
}
const P0 = new THREE.Vector3(), P1 = new THREE.Vector3();
const Y = new THREE.Vector3(0, 1, 0);
const tumbleAxis = new THREE.Vector3();
const qTumble = new THREE.Quaternion(), qSpin = new THREE.Quaternion(), qRock = new THREE.Quaternion();
const rock = new THREE.Euler();
const qHover = new THREE.Quaternion(), hoverEuler = new THREE.Euler();



/* ---------- scroll ---------- */
const hero = document.querySelector(".hero");
let target = 0;
let p = 0;
function readScroll() {
  const max = hero.offsetHeight - innerHeight;
  target = clamp(scrollY / max);
}
addEventListener("scroll", readScroll, { passive: true });
readScroll();
p = target;

/* =========================================================
   3D-конверт
   В полёте лежит в букете → отрывается и «прилипает» к экрану →
   печать на клапане, клапан откидывается на шарнире, письмо выезжает из кармана →
   письмо подменяется HTML-листом, который летит вперёд и становится фоном страницы.
   Положение и размер конверта/письма берутся с невидимых HTML-коробок (.env-box, .letter),
   поэтому 3D и HTML всегда совпадают.
   ========================================================= */
const cardCanvas = document.querySelector(".card3d");
const cardRenderer = new THREE.WebGLRenderer({ canvas: cardCanvas, alpha: true, antialias: true });
cardRenderer.setPixelRatio(Math.min(devicePixelRatio, 2));
cardRenderer.outputColorSpace = THREE.SRGBColorSpace;
cardRenderer.shadowMap.enabled = true;
cardRenderer.shadowMap.type = THREE.PCFSoftShadowMap;
const cardScene = new THREE.Scene();
// свет конверта как на стенде: мягкое нейтральное окружение, тёплое низкое солнце сверху-слева
// (скользящий — читаются фактура, сгибы и толщина), слабая фронтальная заливка
cardRenderer.toneMapping = THREE.ACESFilmicToneMapping;
cardRenderer.toneMappingExposure = 1.0;
{
  const pm = new THREE.PMREMGenerator(cardRenderer);
  cardScene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  cardScene.environmentIntensity = 0.32;
}
const envKey = new THREE.DirectionalLight(0xffcf96, 3.4);
envKey.castShadow = true;
envKey.shadow.mapSize.set(2048, 2048);
envKey.shadow.radius = 2;
envKey.shadow.intensity = 0.6; // тень от поднятого клапана мягче, без «грязного» треугольника
cardScene.add(envKey, envKey.target);
const envFillLight = new THREE.DirectionalLight(0xfff4e8, 0.45);
cardScene.add(envFillLight, envFillLight.target);
const SUN_DIR = new THREE.Vector3(-0.2, 0.287, 0.13).normalize();
const FILL_DIR = new THREE.Vector3(0.1, -0.05, 1).normalize();

const ENV_ASPECT = 1.5;                             // 150 × 100 мм
const CARD_W = 0.15, CARD_H = CARD_W / ENV_ASPECT;  // размер конверта в букете (мировые единицы)
const EW = CARD_W, EH = CARD_H;

applyEmboss();
const embossImg = embossImage({ w: 150, h: 100 });

// письмо: та же раскладка, что у HTML-листа
const letterPaper = new Image();
letterPaper.src = "assets/env/letter_paper.jpg?v=4";
const letterTexCanvas = document.createElement("canvas");
const letterTex = new THREE.CanvasTexture(letterTexCanvas);
letterTex.colorSpace = THREE.SRGBColorSpace;
letterTex.anisotropy = 8;

// --- процедурный конверт (envelope.js): ось группы — середина верхнего края, конверт «висит» вниз ---
const card = new THREE.Group();
const env = createEnvelope({ textures: loadEnvelopeTextures("assets/env/", "?v=4"), letterTexture: letterTex, letterUnlit: true });
env.root.position.y = -EH / 2;
card.add(env.root);
env.root.traverse((o) => { if (o.isMesh) [].concat(o.material).forEach((m) => (m.fog = false)); });
{
  const ld = new GLTFLoader();
  ld.setMeshoptDecoder(MeshoptDecoder);
  ld.load("assets/seal.glb?v=49", (gltf) => {
    gltf.scene.traverse((o) => { if (o.isMesh) o.material.fog = false; });
    env.setSealModel(gltf.scene);
  });
}
const LETTER_MM = env.config.letterW, ENV_MM = env.config.W;

scene.add(card); // пока конверт в букете — он в основной сцене, и цветы его частично закрывают

function drawLetterTexture() {
  // тот же лист, что HTML-письмо: тиснение у края, слева большая дата, справа надписи
  const W = 1605, H = 980;                         // пропорции макета письма
  const cv = letterTexCanvas;
  cv.width = W; cv.height = H;
  const g = cv.getContext("2d");
  g.fillStyle = "#faf5eb"; g.fillRect(0, 0, W, H);
  // та же бумага, что у HTML-листа (тайл 60 мм на 138 мм, от центра) — подмена незаметна
  if (letterPaper.complete && letterPaper.naturalWidth) {
    const tile = W * 60 / 138, ox = W / 2 - tile / 2, oy = H / 2 - tile / 2;
    for (let x = ox - Math.ceil(ox / tile) * tile; x < W; x += tile)
      for (let y = oy - Math.ceil(oy / tile) * tile; y < H; y += tile) g.drawImage(letterPaper, x, y, tile, tile);
  }
  // текст рисуем ровно там, где он стоит в HTML-листе: каждую строку меряем через Range,
  // берём её шрифт, цвет и разрядку — при подмене 3D → HTML ничего не сдвигается и не двоится
  const foldEl = document.querySelector(".letter");
  const body = foldEl.querySelector(".letter__body");
  if (body && foldEl.offsetWidth) {
    const prevTs = foldEl.style.getPropertyValue("--text-s");
    foldEl.style.setProperty("--text-s", "1");
    const lr = foldEl.getBoundingClientRect();
    const k = W / lr.width;                         // px экрана → px холста (с учётом масштаба листа)
    const kf = W / foldEl.offsetWidth;              // css-размеры шрифта → px холста
    const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    g.textBaseline = "alphabetic";
    g.textAlign = "left";
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const raw = n.textContent;
      if (!raw.trim()) continue;
      const el = n.parentElement, cs = getComputedStyle(el);
      const fs = parseFloat(cs.fontSize) * kf;
      g.font = `${cs.fontStyle} ${cs.fontWeight} ${fs}px ${cs.fontFamily}`;
      g.fillStyle = cs.color;
      const ls = cs.letterSpacing === "normal" ? 0 : parseFloat(cs.letterSpacing) * kf;
      if ("letterSpacing" in g) g.letterSpacing = ls + "px";
      // строка может переноситься — рисуем по прямоугольникам строк
      let txt = cs.textTransform === "uppercase" ? raw.toUpperCase() : raw;
      range.selectNodeContents(n);
      const rects = [...range.getClientRects()].filter((r) => r.width > 0);
      if (!rects.length) continue;
      const m = g.measureText("Hg");
      const asc = m.fontBoundingBoxAscent ?? fs * 0.8, desc = m.fontBoundingBoxDescent ?? fs * 0.2;
      if (rects.length === 1) {
        const r = rects[0];
        const lead = txt.length - txt.trimStart().length;
        txt = txt.trim();
        const x = (r.left - lr.left) * k + (lead ? g.measureText(" ").width : 0);
        const cy = (r.top + r.height / 2 - lr.top) * k;
        g.fillText(txt, x, cy + (asc - desc) / 2);
      } else {
        // разбиваем по словам на строки
        const words = txt.trim().split(/\s+/);
        let wi = 0;
        rects.forEach((r) => {
          let line = "";
          while (wi < words.length) {
            const t = line ? line + " " + words[wi] : words[wi];
            if (g.measureText(t).width > r.width * k + 2 && line) break;
            line = t; wi++;
          }
          g.fillText(line, (r.left - lr.left) * k, (r.top + r.height / 2 - lr.top) * k + (asc - desc) / 2);
        });
      }
    }
    if ("letterSpacing" in g) g.letterSpacing = "0px";
    // картинки в листе (макет письма) — туда же, где они стоят в HTML
    body.querySelectorAll("img").forEach((im) => {
      if (!im.complete || !im.naturalWidth) return;
      const r = im.getBoundingClientRect();
      g.drawImage(im, (r.left - lr.left) * k, (r.top - lr.top) * k, r.width * k, r.height * k);
    });
    if (prevTs) foldEl.style.setProperty("--text-s", prevTs); else foldEl.style.removeProperty("--text-s");
  }
  letterTex.needsUpdate = true;
}
drawLetterTexture();
embossImg.onload = drawLetterTexture;
letterPaper.onload = drawLetterTexture;
document.querySelector(".letter__art")?.addEventListener("load", drawLetterTexture);
document.fonts.ready.then(drawLetterTexture);
addEventListener("resize", () => requestAnimationFrame(drawLetterTexture));

// конверт привязан лентой к стеблям букета, под цветами (координаты — в системе букета:
// стебли идут по −Y, ось стеблей ≈ (−0.008, y, 0.004); D — направление на зрителя в начальной позе)
const STEM = new THREE.Vector3(-0.008, -0.06, 0.004);
const STEM_R = 0.037;
const RIB_D = new THREE.Vector3(-0.384, 0, 0.923).normalize();   // к зрителю
const RIB_S = new THREE.Vector3(0, 1, 0).cross(RIB_D).normalize(); // вправо
const RIB_Y = new THREE.Vector3(0, 1, 0);
const KNOT = STEM.clone().addScaledVector(RIB_D, STEM_R + 0.003);
const inBouquet = new THREE.Matrix4().compose(
  KNOT.clone().addScaledVector(RIB_D, 0.006).addScaledVector(RIB_Y, -0.006), // верхний край конверта — под узлом
  new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.07, Math.atan2(RIB_D.x, RIB_D.z), 0.05, "YXZ")),
  new THREE.Vector3(1, 1, 1)
);

// атласная лента: обмотка стеблей, бант и два хвоста, свисающие поверх конверта
function ribbonStrip(points, widthDirs, width) {
  const pos = [], idx = [];
  points.forEach((p, i) => {
    const w = widthDirs[i];
    pos.push(p.x + w.x * width / 2, p.y + w.y * width / 2, p.z + w.z * width / 2);
    pos.push(p.x - w.x * width / 2, p.y - w.y * width / 2, p.z - w.z * width / 2);
    if (i) { const a = (i - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
function makeRibbon() {
  const g = new THREE.Group();
  const mat = new THREE.MeshPhysicalMaterial({
    color: 0xf2e7d4, roughness: 0.42, metalness: 0, sheen: 1, sheenColor: new THREE.Color(0xfff3e0), sheenRoughness: 0.35,
    side: THREE.DoubleSide,
  });
  const W = 0.011, N = 48;
  const add = (pts, dirs, w = W) => { const m = new THREE.Mesh(ribbonStrip(pts, dirs, w), mat); m.castShadow = true; g.add(m); };
  // обмотка вокруг стеблей
  {
    const pts = [], dirs = [];
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2;
      const r = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      pts.push(STEM.clone().addScaledVector(r, STEM_R + 0.001 * Math.sin(a * 3)));
      dirs.push(RIB_Y);
    }
    add(pts, dirs, W * 1.1);
  }
  const K = KNOT.clone().addScaledVector(RIB_D, 0.004);
  // петли банта
  for (const side of [-1, 1]) {
    const pts = [], dirs = [];
    const a = 0.017, b = 0.0085;
    for (let i = 0; i <= N; i++) {
      const t = (i / N) * Math.PI * 2;
      const q = K.clone()
        .addScaledVector(RIB_S, side * a * (1 - Math.cos(t)))
        .addScaledVector(RIB_Y, b * Math.sin(t) + a * 0.35 * (1 - Math.cos(t)))
        .addScaledVector(RIB_D, 0.004 * (1 - Math.cos(t)));
      pts.push(q);
      dirs.push(RIB_D.clone().addScaledVector(RIB_Y, 0.25 * side * Math.sin(t)).normalize());
    }
    add(pts, dirs);
  }
  // узелок
  {
    const pts = [], dirs = [];
    for (let i = 0; i <= N; i++) {
      const t = (i / N) * Math.PI * 2;
      pts.push(K.clone().addScaledVector(RIB_Y, Math.cos(t) * 0.0045).addScaledVector(RIB_D, 0.002 + Math.sin(t) * 0.0045));
      dirs.push(RIB_S);
    }
    add(pts, dirs, W * 0.75);
  }
  // хвосты: свисают поверх верха конверта, расходясь в стороны, с лёгким поворотом ленты
  for (const [side, len] of [[-1, 0.072], [1, 0.06]]) {
    const pts = [], dirs = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      pts.push(K.clone()
        .addScaledVector(RIB_Y, -len * t)
        .addScaledVector(RIB_S, side * (0.004 + 0.03 * t * (1.2 - 0.2 * t)))
        .addScaledVector(RIB_D, 0.012 + 0.004 * Math.sin(Math.PI * t)));
      const tw = side * 0.5 * Math.sin(Math.PI * t * 1.3);
      dirs.push(RIB_S.clone().multiplyScalar(Math.cos(tw)).addScaledVector(RIB_D, Math.sin(tw)).normalize());
    }
    add(pts, dirs);
  }
  return g;
}
bouquet.add(makeRibbon());

const slipM = new THREE.Matrix4(), slipP = new THREE.Vector3(), slipQ = new THREE.Quaternion(), slipE = new THREE.Euler(), slipS = new THREE.Vector3(1, 1, 1);
const mA = new THREE.Matrix4(), pA = new THREE.Vector3(), qA = new THREE.Quaternion(), sA = new THREE.Vector3();
const bz1 = new THREE.Vector3(), bz2 = new THREE.Vector3(), Zax = new THREE.Vector3(0, 0, 1);
const pB = new THREE.Vector3(), qB = new THREE.Quaternion(), qTilt = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0);
const envBox = document.querySelector(".env-box");     // невидимая коробка: где стоит конверт
const htmlLetter = document.querySelector(".letter");  // HTML-письмо: где стоит лист
const easeOutBack = (t) => 1 + 2.4 * Math.pow(t - 1, 3) + 1.4 * Math.pow(t - 1, 2);
let envProgress = 0.24, letterHandoff = 0, envHidden = false;            // задаются в updateFold()

function updateCard(time) {
  // A — поза в букете; сначала лента ослабевает: конверт соскальзывает по стеблям и чуть качается
  // до отрыва конверт крепко сидит на ленте; лишь перед самым отрывом чуть отходит от стеблей
  const slip = smooth(range(p, 0.52, 0.56));
  slipM.compose(slipP.set(0, 0.004 * slip, 0.006 * slip), slipQ.setFromEuler(slipE.set(-0.05 * slip, 0, 0)), slipS);
  bouquet.updateMatrixWorld();
  mA.multiplyMatrices(bouquet.matrixWorld, inBouquet).multiply(slipM).decompose(pA, qA, sA);

  // B — где сейчас стоит конверт на экране (по невидимой коробке, с её сдвигом и масштабом)
  const D = 1.2;
  const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const r = envBox.getBoundingClientRect();
  const worldPerPx = (2 * tanV * D) / innerHeight;
  const scaleB = (r.width * worldPerPx) / CARD_W;
  pB.set(((r.left + r.width / 2) / innerWidth * 2 - 1) * tanV * camera.aspect * D, (1 - (r.top / innerHeight) * 2) * tanV * D, -D);
  qB.identity();

  // c — отрыв и полёт к экрану; s — «прихлоп» к стеклу
  // плавный разгон и торможение (ease-in-out), без рывка в начале
  const c0 = range(p, 0.56, 0.9);
  const c = c0 < 0.5 ? 4 * c0 * c0 * c0 : 1 - Math.pow(-2 * c0 + 2, 3) / 2;
  const s = range(p, 0.82, 0.97);
  // на передний слой переносим, только когда конверт уже ближе к зрителю, чем любая часть букета, —
  // иначе он «перескакивает» из-за стеблей вперёд

  // траектория: письмо отрывается от падающего букета, взлетает над кадром перед ним
  // и сверху падает на своё место (кубическая кривая Безье)
  const topY = tanV * D;                                    // верх кадра на глубине конверта
  bz1.copy(pA).lerp(pB, 0.35); bz1.y = Math.max(pA.y, pB.y) + topY * 0.9;
  bz2.copy(pB); bz2.y = pB.y + topY * 1.6;                  // прямо над местом посадки, выше кадра
  const u1 = 1 - c;
  card.position.set(0, 0, 0)
    .addScaledVector(pA, u1 * u1 * u1)
    .addScaledVector(bz1, 3 * u1 * u1 * c)
    .addScaledVector(bz2, 3 * u1 * c * c)
    .addScaledVector(pB, c * c * c);
  // быстро разворачивается клапаном с печатью к зрителю и, падая, слегка покачивается, как бумага
  card.quaternion.slerpQuaternions(qA, qB, smooth(range(c, 0, 0.45)));
  const sway = Math.sin(c * Math.PI * 3) * (1 - c) * smooth(range(c, 0.1, 0.4));
  card.quaternion.multiply(qTilt.setFromAxisAngle(Zax, 0.22 * sway));
  card.scale.setScalar(lerp(1, scaleB, c * c));
  const frontOfBouquet = c > 0.6 ||
    camera.position.distanceTo(card.position) < camera.position.distanceTo(bouquet.position) - CONFIG.bouquetSize * 0.6;
  const target = c > 0.001 && frontOfBouquet ? cardScene : scene;
  if (card.parent !== target) target.add(card);
  const tilt = c > 0 ? 0.9 * (1 - easeOutBack(s)) * Math.min(1, c * 3) : 0;
  card.quaternion.multiply(qTilt.setFromAxisAngle(X, tilt));

  // конверт: клапан с печатью и изгиб письма — по прогрессу участка
  env.update(envProgress);
  // письмо: туда же, где HTML-лист (в миллиметрах конверта)
  const lr = htmlLetter.getBoundingClientRect();
  if (r.width > 1) {
    const k = ENV_MM / r.width;                          // px → мм конверта
    env.letter.position.x = (lr.left + lr.width / 2 - (r.left + r.width / 2)) * k;
    env.letter.position.y = -(lr.top + lr.height / 2 - (r.top + r.height / 2)) * k;
    env.letter.scale.setScalar((lr.width * k) / LETTER_MM);
  }
  env.setLetterOpacity(letterHandoff > 0.995 ? 0 : 1); // HTML-лист проявляется поверх непрозрачного 3D-листа

  // свет и тени следуют за конвертом (масштаб меняется в полёте)
  const cs = card.scale.x;
  envKey.target.position.copy(card.position);
  envKey.position.copy(card.position).addScaledVector(SUN_DIR, 0.4 * cs);
  envFillLight.target.position.copy(card.position);
  envFillLight.position.copy(card.position).addScaledVector(FILL_DIR, 0.4 * cs);
  Object.assign(envKey.shadow.camera, { left: -0.16 * cs, right: 0.16 * cs, top: 0.2 * cs, bottom: -0.16 * cs, near: 0.001 * cs, far: 1 * cs });
  envKey.shadow.camera.updateProjectionMatrix();
  envKey.shadow.bias = -0.000005 * cs;
  envKey.shadow.normalBias = 0.00001 * cs;

  const hide = envHidden && c > 0.5;
  if (cardCanvas.style.visibility !== (hide ? "hidden" : "visible")) cardCanvas.style.visibility = hide ? "hidden" : "visible";
  if (hide) return;
  if (cardRenderer.domElement.width !== Math.floor(innerWidth * cardRenderer.getPixelRatio()))
    cardRenderer.setSize(innerWidth, innerHeight, false);
  cardRenderer.render(cardScene, camera);
}

/* ---------- складная открытка: раскрытие по сгибу, разворот по центру ---------- */
const inviteEl = document.querySelector(".invite");
const contentEl = document.querySelector(".content");
const foldEl = document.querySelector(".letter");
let focus = 0;
function updateFold() {
  const H = innerHeight, W = innerWidth;
  const y = scrollY - (inviteEl.offsetTop + contentEl.offsetTop);   // 0 — конверт встал по центру
  const lw = foldEl.offsetWidth, lh = foldEl.offsetHeight;

  // 1) клапан с печатью откидывается
  const flap = smooth(range(y, H * 0.15, H * 0.45));
  // 2) письмо выезжает из конверта вверх (всё чуть уменьшено, чтобы влезло в кадр)
  const rise = smooth(range(y, H * 0.45, H * 0.85));
  // 3) письмо летит вперёд на нас и вырастает до размеров экрана; конверт уходит вниз
  const fwd = smooth(range(y, H * 0.85, H * 1.6));
  const drop = smooth(range(y, H * 0.85, H * 1.15));

  const groupS = lerp(1, 0.72, rise);          // уменьшаем, чтобы конверт и вышедшее письмо влезли в кадр
  const cover = Math.max(W / lw, H / lh) * 1.15;
  const letterS = lerp(groupS, cover, fwd * fwd);
  // письмо выходит из кармана целиком (нижний край выше конверта), группа центрируется в кадре
  const envY = lh * 0.53 * groupS * rise;
  const risenY = (0.53 - 1.1) * lh * groupS * rise;
  // прогресс конверта (envelope.js): 0.24–0.48 клапан, 0.5–0.77 письмо выезжает
  const flapRaw = range(y, H * 0.15, H * 0.45), riseRaw = range(y, H * 0.45, H * 0.85);
  envProgress = riseRaw > 0 ? 0.5 + 0.27 * riseRaw : 0.24 + 0.24 * flapRaw;
  root.style.setProperty("--env-s", groupS.toFixed(4));
  root.style.setProperty("--env-y", (envY + H * 1.2 * drop).toFixed(1) + "px");
  // лист письма закрыл экран — конверт больше не рисуем (иначе он виден сквозь страницу)
  envHidden = y > H * 1.45;
  // письмо из 3D подменяется HTML-листом, когда полностью вышло из конверта
  letterHandoff = smooth(range(y, H * 0.84, H * 0.9));
  foldEl.style.setProperty("--letter-vis", letterHandoff.toFixed(3));
  foldEl.style.setProperty("--letter-s", letterS.toFixed(4));
  root.style.setProperty("--paper-tile", (lw * 60 / 138 * cover).toFixed(1) + "px"); // фон = тот же лист в конечном масштабе
  foldEl.style.setProperty("--letter-y", (risenY * (1 - fwd)).toFixed(1) + "px");
  foldEl.style.setProperty("--shadow", (1 - fwd).toFixed(3));
  // надпись остаётся на экране: лист растёт до фона, а текст — только до удобного размера
  const textMax = Math.min((W * 0.9) / lw, (H * 0.75) / lh);
  foldEl.style.setProperty("--text-s", (Math.min(letterS, Math.max(textMax, groupS)) / letterS).toFixed(4));
  // тиснение у края уходит за экран вместе с краями листа; сама рамка гаснет
  foldEl.style.setProperty("--frame-o", (1 - smooth(range(y, H * 1.0, H * 1.3))).toFixed(3));
  root.style.setProperty("--paper-o", smooth(range(y, H * 1.35, H * 1.6)).toFixed(3));
  // письмо приблизилось: дальше его блок едет со страницей, а бумагой служит неподвижный фон
  foldEl.classList.toggle("is-page", y > H * 1.58);
  root.classList.toggle("is-site", y > H * 1.58); // письмо стало частью сайта — показываем меню наверху

  // фокус переводится на письмо: фон полностью размывается
  focus = smooth(range(y, H * 0.3, H * 1.2));
  root.style.setProperty("--title-o", (1 - focus).toFixed(3));
}

/* ---------- loop ---------- */
const clock = new THREE.Clock();
function frame() {
  const time = clock.getElapsedTime();
  p += (target - p) * 0.12;

  // — тексты и атмосфера —
  const titleO = 1 - range(p, 0.05, 0.2);
  const dateO = range(p, 0.22, 0.34) * (1 - range(p, 0.58, 0.7));
  // конверт подлетает — фон и цветы одинаково уходят в размытие и чуть темнеют: в центре конверт
  const ap = Math.max(smooth(range(p, 0.6, 0.92)), focus);
  const blur = ap * Math.max(innerWidth, innerHeight) * 0.015;  // как у заранее размытого фона (вдвое мягче)
  const shade = ap * 0.6;                                         // лёгкое затемнение
  const bgScale = 1 + 0.06 * smooth(p);
  // надпись «Ловите…» стоит на месте — её перекрывает прилетающее письмо; уходят только подсказки
  root.style.setProperty("--title-o", "1");
  root.style.setProperty("--hint-o", titleO.toFixed(3));
  root.style.setProperty("--date-o", dateO.toFixed(3));
  root.style.setProperty("--shade", shade.toFixed(3));
  root.style.setProperty("--focus", ap.toFixed(3));
  root.style.setProperty("--bg-scale", bgScale.toFixed(4));

  // — букет: левитирует в арке → его подбрасывает → летит к нам —
  const [ax, ay] = anchorNDC(bgScale);
  const d0 = startDistance();
  ndcToWorld(ax, ay, d0, P0);
  landPoint(P1);

  // букет в руке невесты: ладонь держит ручку, купол выше ладони
  P0.y += CONFIG.gripOffset;
  // полёт начинается сразу со скроллом
  const fly = range(p, 0.01, 0.7);
  const u = 1 - Math.pow(1 - fly, CONFIG.slowmo);

  bouquet.position.lerpVectors(P0, P1, u);
  bouquet.position.y += CONFIG.throwHeight * d0 * 4 * u * (1 - u);       // парабола: вверх, зависание, падение
  bouquet.position.x += Math.sin(u * Math.PI) * CONFIG.drift * d0;       // лёгкий снос ветром

  // в полёте: кувырки через «голову» с постоянной угловой скоростью + вращение вокруг стебля
  tumbleAxis.set(1, 0.18 * Math.sin(u * 5.0), 0.12 * Math.cos(u * 3.0)).normalize();
  qTumble.setFromAxisAngle(tumbleAxis, CONFIG.tumbles * Math.PI * 2 * u);
  qSpin.setFromAxisAngle(Y, CONFIG.spins * Math.PI * 2 * u);

  // в руке букет чуть наклонён; наклон плавно уходит в полёте
  const held = 1 - fly;
  // рука невесты поверх стебля, пока букет у неё; как только полетел — убираем
  root.style.setProperty("--hand-o", (1 - range(fly, 0.0, 0.03)).toFixed(3));
  qHover.setFromEuler(hoverEuler.set(0.08 * held, 0.4 * held, 0.04 * held));

  // приземление: два затухающих подскока и покачивание, пока не уляжется
  const land = range(p, 0.7, 0.88);
  const after = p > 0.7 ? land : 0;
  const decay = Math.pow(1 - after, 2);
  bouquet.position.y += 0.04 * P1.length() * Math.abs(Math.sin(after * Math.PI * 2)) * decay;
  qRock.setFromEuler(rock.set(
    0.32 * Math.sin(after * Math.PI * 2.5) * decay,
    0,
    0.18 * Math.sin(after * Math.PI * 1.7) * decay
  ));

  bouquet.quaternion.copy(qRock).multiply(qHover).multiply(qTumble).multiply(qSpin);

  // воздушная перспектива: вдали букет как арка на фото — мягче, тусклее, менее насыщенный;
  // подлетая, плавно становится светлее, сочнее и чётче
  const near = smooth(range(camera.position.distanceTo(bouquet.position), d0 * 0.95, d0 * 0.18));
  const L = CONFIG.distance;
  renderer.toneMappingExposure = lerp(L.exposureFar, L.exposureNear, near);
  root.style.setProperty("--b-sat", lerp(L.satFar, L.satNear, near).toFixed(3));
  root.style.setProperty("--b-sep", lerp(L.sepiaFar, L.sepiaNear, near).toFixed(3));
  root.style.setProperty("--b-con", lerp(L.contrastFar, L.contrastNear, near).toFixed(3));
  root.style.setProperty("--blur", Math.max(blur, (1 - near) * L.softFar).toFixed(2) + "px");


  updateFold();
  updateCard(time);

  // — лепестки —
  petals.children.forEach((m) => {
    const u = m.userData;
    const y = 3 - ((u.y0 + time * u.speed + p * 4) % 6);
    m.position.set(u.x + Math.sin(time * 0.7 + u.spin) * 0.3, y, u.z);
    m.rotation.set(time * 0.8 + u.spin, time * 0.5, u.spin);
  });

  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

/* ---------- Отрывной календарь: падение, отрыв листов N+3…N+1, рукописная фраза ---------- */
{
  const cal = document.querySelector(".countcal");
  if (cal) {
    const face = cal.querySelector(".cc-face");
    const calEl = cal.querySelector(".cc-cal");
    const [Y, M, D] = cal.dataset.date.split("-").map(Number);
    const daysLeft = () => {
      const t = new Date();
      return Math.round((Date.UTC(Y, M - 1, D) - Date.UTC(t.getFullYear(), t.getMonth(), t.getDate())) / 864e5);
    };
    const plural = (n, one, few, many) => {
      const a = Math.abs(n) % 100, b = a % 10;
      return a > 10 && a < 20 ? many : b === 1 ? one : b >= 2 && b <= 4 ? few : many;
    };
    const fill = (root, n) => {
      const num = root.querySelector(".cc-num"), unit = root.querySelector(".cc-unit");
      if (n > 0) { num.textContent = n; unit.innerHTML = plural(n, "день", "дня", "дней") + " до&nbsp;свадьбы"; }
      else if (n === 0) { num.textContent = "Сегодня"; unit.innerHTML = "ждём вас в&nbsp;16:00"; }
      else { num.textContent = "Спасибо"; unit.innerHTML = "что были с&nbsp;нами"; }
    };
    const N = daysLeft();
    fill(face, N);
    cal.querySelector(".cc-sr").textContent =
      N > 0 ? `До свадьбы ${N} ${plural(N, "день", "дня", "дней")}, 17 июля 2027. Мы уже считаем дни` : "Мы уже считаем дни";

    // финальные позы листов (в долях ширины листа F) — как в макете
    const poses = () => innerWidth <= 760
      ? [ // мобильный: короче траектории, листы у углов, под календарём
          { dx: -0.5, dy: 0.3, r: -13, s: 0.42, curl: null, down: true },
          { dx: 0.5, dy: -0.4, r: 9, s: 0.38, curl: "left", down: true },
          { dx: 0.54, dy: 0.38, r: 7, s: 0.34, curl: "right", down: true } ]
      : [ { dx: -1.28, dy: 0.3, r: -13, s: 0.68, curl: null },         // N+1 — слева внизу
          { dx: 1.08, dy: -0.44, r: 9, s: 0.56, curl: "left" },         // N+2 — справа вверху
          { dx: 1.26, dy: 0.52, r: 7, s: 0.42, curl: "right" } ];       // N+3 — дальше справа внизу

    const makeLeaf = (n, pose) => {
      const el = document.createElement("div");
      el.className = "cc-leaf";
      const curl = pose.curl ? `assets/calendar/leaf-curl-${pose.curl}.webp?v=1` : "assets/calendar/leaf-front.webp?v=1";
      el.innerHTML = `
        <div class="cc-leaf__side">
          <img class="cc-look" src="assets/calendar/calendar-face.webp?v=1" alt="">
          <img class="cc-torn" src="assets/calendar/leaf-front.webp?v=1" alt="">
          <img class="cc-curl" src="${curl}" alt="">
          <div class="cc-text"><b class="cc-num"></b><span class="cc-unit"></span><i class="cc-rule"></i><span class="cc-date">17 июля 2027</span></div>
        </div>
        <div class="cc-leaf__side cc-leaf__side--back"><img src="assets/calendar/leaf-back.webp?v=1" alt=""></div>`;
      fill(el, n);
      return el;
    };
    const finalT = (p, F) => `translate(${p.dx * F}px, ${p.dy * F}px) rotate(${p.r}deg) scale(${p.s})`;
    const leaves = [];

    const showFinal = () => {
      const F = face.getBoundingClientRect().width * 373 / 480;
      if (N > 0) poses().forEach((p, i) => {
        const el = makeLeaf(N + 1 + i, p);
        el.classList.add("is-torn", "is-settled");
        if (p.down) el.classList.add("is-down");
        el.style.transform = finalT(p, F);
        el.style.opacity = "0.62";
        calEl.appendChild(el);
        leaves.push(el);
      });
      cal.classList.add("is-ready", "is-played", "is-done", "is-writing");
    };

    const play = () => {
      const F = face.getBoundingClientRect().width * 373 / 480;
      const P = poses();
      cal.classList.add("is-played");                 // 0–450 мс: падение
      if (N <= 0) { setTimeout(() => cal.classList.add("is-writing", "is-done"), 600); return; }
      // три верхних листа лежат стопкой поверх лица: сверху N+3
      const stack = [1, 2, 3].map((k) => {   // вставляем снизу вверх: N+3 — верхний лист
        const el = makeLeaf(N + k, P[k - 1]);
        calEl.insertBefore(el, calEl.querySelector(".cc-binding"));
        return { el, k, pose: P[k - 1] };
      });
      fill(face, N);
      // траектории: N+3 скользит низко у бумаги, N+2 уходит по дуге, N+1 переворачивается
      const paths = {
        3: (p) => [
          { transform: "none" },
          { transform: "translateY(-1%) rotateX(-22deg)", offset: 0.16 },
          { transform: `translate(${p.dx * F * 0.35}px, ${p.dy * F * 0.2 + F * 0.06}px) rotate(${p.r * 0.5}deg) rotateX(-6deg) scale(0.9)`, offset: 0.45 },
          { transform: finalT(p, F) } ],
        2: (p) => [
          { transform: "none" },
          { transform: "translateY(-1%) rotateX(-24deg)", offset: 0.16 },
          { transform: `translate(${p.dx * F * 0.55}px, ${-F * 0.75}px) rotate(${p.r * 2.4}deg) rotateX(-14deg) scale(0.78)`, offset: 0.55 },
          { transform: finalT(p, F) } ],
        1: (p) => [
          { transform: "none" },
          { transform: "translateY(-1%) rotateX(-24deg)", offset: 0.15 },
          { transform: `translate(${p.dx * F * 0.5}px, ${-F * 0.28}px) rotateY(180deg) rotate(${p.r}deg) scale(0.82)`, offset: 0.55 },
          { transform: `${finalT(p, F)} rotateY(360deg)` } ],
      };
      const starts = { 3: 500, 2: 760, 1: 1000 };
      const durs = { 3: 640, 2: 720, 1: 760 };
      stack.forEach(({ el, k, pose }) => {
        setTimeout(() => {
          setTimeout(() => el.classList.add("is-torn"), durs[k] * 0.16);           // оторвался по перфорации
          const anim = el.animate(paths[k](pose), { duration: durs[k], easing: "cubic-bezier(.4,.05,.3,1)", fill: "forwards" });
          el.animate([{ opacity: 1 }, { opacity: 1, offset: 0.6 }, { opacity: 0.62 }], { duration: durs[k] + 500, fill: "forwards" });
          anim.finished.then(() => {
            el.style.transform = finalT(pose, F);   // rotateY(360deg) ≡ без поворота
            if (pose.down) el.classList.add("is-down");
            el.classList.add("is-settled");
          });
          if (k === 1) setTimeout(() => cal.classList.add("is-writing"), 150); // 1150 мс — фраза пишется
        }, starts[k]);
      });
      setTimeout(() => cal.classList.add("is-done"), 2600);
    };

    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce || !("IntersectionObserver" in window)) showFinal();
    else {
      cal.classList.add("is-ready");
      const io = new IntersectionObserver((es) => {
        if (es.some((e) => e.isIntersecting)) { io.disconnect(); play(); }
      }, { threshold: 0.55 });
      io.observe(cal.querySelector(".cc-anchor"));
    }
    // в полночь число тихо обновляется
    let shownN = N;
    setInterval(() => { const n = daysLeft(); if (n !== shownN) { shownN = n; fill(face, n); } }, 60000);
  }
}

// для отладки в консоли: __wedding.bouquet, __wedding.camera
window.__wedding = { bouquet, camera };


/* =========================================================
   Загрузочный экран: «Готовы?» → 3 → 2 → 1 → бросок
   Пока идёт загрузка, висит «Готовы?»; отсчёт стартует, когда всё загрузилось.
   ========================================================= */
const intro = document.querySelector(".intro");
if (!intro) document.fonts.ready.then(() => document.documentElement.classList.add("is-revealed"));
if (intro) {
  const html = document.documentElement;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const bgReady = new Promise((r) => {
    const img = new Image();
    img.onload = img.onerror = r;
    img.src = getComputedStyle(document.querySelector(".scene__bg")).backgroundImage.slice(5, -2);
  });
  const fontsReady = Promise.all([
    document.fonts.load('100px "bickham-script-pro-3"', "Ловите"),
    document.fonts.load('100px "Great Vibes"', "Ловите"),
    document.fonts.load('500 30px "Cormorant Garamond"', "ПРИГЛАШЕНИЕ"),
  ]).then(() => document.fonts.ready);

  html.classList.add("is-intro");
  html.style.setProperty("--load", "0");
  scrollTo(0, 0);

  // группа надписи по центру экрана: смещение от её места на первом экране
  const group = document.querySelector(".catch-group");
  const place = () => {
    const prev = group.style.transform;
    group.style.transform = "none";
    const r = group.getBoundingClientRect();
    group.style.transform = prev;
    html.style.setProperty("--catch-y", (innerHeight / 2 - (r.top + r.height / 2)).toFixed(1) + "px");
  };

  // прогресс загрузки: фон, шрифты, букет — линия растёт плавно, не быстрее чем за ~1.8 с
  const tasks = [bgReady, fontsReady, modelPromise];
  let done = 0;
  tasks.forEach((t) => t.then(() => done++));
  const t0 = performance.now();
  let load = 0, finished = false;
  const tickLoad = (now) => {
    // линия идёт не быстрее надписи: строки (~1 с) + «Ловите» от руки (~2.5 с)
    const target = Math.min(done / tasks.length, (now - t0) / 3900 + 0.02);
    load += (target - load) * 0.08;
    if (done === tasks.length && target >= 1 && load > 0.995) load = 1;
    html.style.setProperty("--load", load.toFixed(4));
    if (load < 1) requestAnimationFrame(tickLoad); else finished = true;
  };

  (async () => {
    await fontsReady;
    place();
    addEventListener("resize", place);
    html.classList.add("is-writing");       // «Ловите» пишется, строки проявляются
    requestAnimationFrame(tickLoad);
    await Promise.race([Promise.all(tasks), wait(12000)]);
    done = tasks.length;
    while (!finished) await wait(50);
    await wait(80);                         // линия с бантом прорисовалась целиком — короткая пауза
    intro.classList.add("is-done");         // фон загрузки растворяется, под ним поле
    html.classList.add("is-revealed");      // надпись уменьшается и уезжает на место
    html.classList.remove("is-intro");
    removeEventListener("resize", place);
    await wait(800);
    intro.remove();
  })();
}

/* ---------- Приветствие: появляется один раз при прокрутке ---------- */
{
  // появление секций — один раз при прокрутке (приветствие, место)
  const items = [[".welcome", 0.3]];
  if ("IntersectionObserver" in window && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    document.documentElement.classList.add("has-io");
    for (const [sel, th] of items) {
      const el = document.querySelector(sel);
      if (!el) continue;
      const host = el.closest("section") || el;
      const io = new IntersectionObserver((es) => {
        if (es.some((e) => e.isIntersecting)) { host.classList.add("is-in"); io.disconnect(); }
      }, { threshold: th });
      io.observe(el);
    }
  }
}

/* ---------- Место: панорама раскрывается по скроллу (в обе стороны) ---------- */
{
  const fig = document.querySelector(".place__photo");
  if (fig && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    let raf = 0;
    const upd = () => {
      raf = 0;
      const r = fig.getBoundingClientRect(), H = innerHeight;
      const mobile = innerWidth <= 760;
      // начинает раскрываться, когда верх фото у нижнего края экрана; полностью — когда фото в середине кадра
      const t = Math.min(1, Math.max(0, (H * 0.95 - r.top) / (H * (mobile ? 0.35 : 0.6))));
      const e = t * t * (3 - 2 * t);
      fig.style.setProperty("--open", e.toFixed(4));
    };
    const req = () => { if (!raf) raf = requestAnimationFrame(upd); };
    addEventListener("scroll", req, { passive: true });
    addEventListener("resize", req);
    upd();
  }
}

/* ---------- Меню: сцена сервировки по скроллу ---------- */
{
  const sec = document.querySelector(".dinner");
  if (sec) {
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const cl = (v) => Math.min(1, Math.max(0, v));
    const rg = (v, a, b) => cl((v - a) / (b - a));
    const ease = (t) => 1 - Math.pow(1 - t, 3);
    const sm = (t) => t * t * (3 - 2 * t);
    let raf = 0;
    const set = (k, v) => sec.style.setProperty(k, v);
    const render = (p) => {
      // плавный перелив: свет от бокала и от вилки течёт через стол навстречу и мягко расходится
      const b = p;
      const flow = sm(b);                                  // движение пятен через весь проход
      set("--ax", (87 - 52 * flow).toFixed(2) + "%"); set("--ay", (15 + 45 * flow).toFixed(2) + "%");
      set("--bx2", (19 + 50 * flow).toFixed(2) + "%"); set("--by2", (38 + 14 * flow).toFixed(2) + "%");
      const swell = Math.sin(Math.PI * b);                 // нарастает и спадает плавно
      set("--glare", (0.95 * swell).toFixed(3));
      set("--lift", (0.38 * Math.pow(swell, 2)).toFixed(3));
      set("--glint", (0.3 + 0.5 * swell).toFixed(3));
      // карточка: возникает на пике вспышки и ложится, пока свет уходит
      const appear = sm(rg(b, 0.44, 0.56));
      const lay = sm(rg(b, 0.5, 0.74));
      const ty = (1 - lay) * 6, rz = 2 * (1 - lay), rx = -7 * (1 - lay);
      set("--card-t", `translateY(${ty.toFixed(2)}%) perspective(1600px) rotateX(${rx.toFixed(2)}deg) rotate(${rz.toFixed(2)}deg)`);
      set("--card-o", appear.toFixed(3));
      const near = lay;
      const y = 6 - 5.2 * near, bl = 9 - 7.6 * near, a = 0.16 + 0.22 * near;
      set("--card-sh", `0 ${y.toFixed(2)}cqw ${bl.toFixed(2)}cqw rgba(30,10,5,${a.toFixed(3)}), 0 ${(0.15 + 0.05 * near).toFixed(2)}cqw ${(0.5 - 0.2 * near).toFixed(2)}cqw rgba(30,10,5,${(0.35 * near).toFixed(3)})`);
      // после — свет теплеет у верхнего края бумаги и затихает
      set("--warm", Math.sin(Math.PI * rg(p, 0.7, 1)).toFixed(3));
    };
    // «Ждём вас» → камера наезжает на тарелку → под ней проявляется стол → по скроллу ложится карточка
    const sticky = sec.querySelector(".dn-sticky"), zoom = sec.querySelector(".dn-zoom"), wl = sec.querySelector(".dn-welcome");
    const wplate = sec.querySelector(".dn-wplate"), scene = sec.querySelector(".dn-scene");
    const IW = 1122, TX = 1, TY = 386, TW = 1120;
    let from = null, W0 = null;
    const measure = () => {
      zoom.style.transform = "none";
      const st = sticky.getBoundingClientRect(), pr = wplate.getBoundingClientRect(), zr = zoom.getBoundingClientRect();
      from = { x: pr.left - st.left, y: pr.top - st.top, w: pr.width };
      W0 = { x: zr.left - st.left, y: zr.top - st.top };
    };
    const lerp = (a, b, t) => a + (b - a) * t;
    const inout = (t) => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    const check = () => {
      raf = 0;
      if (!from || !from.w) measure();
      const r = sec.getBoundingClientRect(), H = innerHeight;
      const p = cl(-r.top / Math.max(1, r.height - H));
      const st = sticky.getBoundingClientRect(), sc = scene.getBoundingClientRect(), k = sc.width / TW;
      const to = { x: sc.left - st.left - TX * k, y: sc.top - st.top - TY * k, w: IW * k };
      const e = inout(rg(p, 0.04, 0.42));
      const S = to.w / from.w, s = Math.pow(S, e), u = S === 1 ? e : (s - 1) / (S - 1);
      const x = lerp(from.x, to.x, u), y = lerp(from.y, to.y, u);
      const tx = x - W0.x - (from.x - W0.x) * s, ty = y - W0.y - (from.y - W0.y) * s;
      zoom.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${s.toFixed(5)})`;
      set("--wtx", (1 - rg(e, 0.12, 0.5)).toFixed(3));
      const bg = 1 - sm(rg(p, 0.42, 0.56));
      wl.style.setProperty("--wbg", bg.toFixed(3));
      wl.style.setProperty("--wpl", (1 - rg(p, 0.57, 0.6)).toFixed(3));
      wl.style.setProperty("--wsh", (1 - rg(p, 0.3, 0.5)).toFixed(3));
      wl.style.pointerEvents = bg > 0.5 ? "" : "none";
      render(rg(p, 0.56, 0.86));
    };
    render(reduce ? 1 : 0);
    addEventListener("scroll", () => { if (!raf) raf = requestAnimationFrame(check); }, { passive: true });
    addEventListener("resize", () => { from = null; check(); });
    wplate.addEventListener("load", () => { from = null; check(); });
    check();
  }
}
