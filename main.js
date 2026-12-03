import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { applyEmboss, embossImage } from "./emboss.js?v=56";

/* =========================================================
   Настройки сцены — всё, что может понадобиться подкрутить
   ========================================================= */
const CONFIG = {
  modelUrl: "assets/bouquet.glb?v=23",       // положи сюда модель — заглушка заменится автоматически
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

  maxBlur: 14,                          // px, размытие букета после приземления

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
scene.children.filter((o) => o.isLight).forEach((l) => cardScene.add(l.clone()));
// свой мягкий «студийный» свет для конверта: сверху-слева-спереди, с тенями
const envKey = new THREE.DirectionalLight(0xfff2e0, 1.7);
envKey.castShadow = true;
envKey.shadow.mapSize.set(1024, 1024);
envKey.shadow.bias = -0.0004;
envKey.shadow.normalBias = 0.002;
cardScene.add(envKey, envKey.target);
const envFill = new THREE.HemisphereLight(0xfff8ef, 0xd8c4a5, 1.25);
cardScene.add(envFill);

const ENV_ASPECT = 1.472;                          // горизонтальный конверт: ширина / высота
const CARD_W = 0.15, CARD_H = CARD_W / ENV_ASPECT; // размер конверта в букете (мировые единицы)
const EW = CARD_W, EH = CARD_H;
const LW = EW / 1.06, LH = LW / 1.5;               // письмо внутри

applyEmboss();
const embossImg = embossImage({ w: 150, h: 100 });

// --- текстуры ---
const texLoader = new THREE.TextureLoader();
const onPaper = [];
const paperTex = texLoader.load("assets/paper.jpg?v=55", () => onPaper.forEach((f) => f()));
paperTex.colorSpace = THREE.SRGBColorSpace;
paperTex.wrapS = paperTex.wrapT = THREE.MirroredRepeatWrapping;
paperTex.anisotropy = 8;
const paperBump = texLoader.load("assets/paper.jpg?v=55");
paperBump.wrapS = paperBump.wrapT = THREE.MirroredRepeatWrapping;
const linerTex = texLoader.load("assets/liner.jpg?v=48");
linerTex.colorSpace = THREE.SRGBColorSpace;
linerTex.anisotropy = 8;

const paperMat = (extra = {}) => new THREE.MeshStandardMaterial({
  map: paperTex, bumpMap: paperBump, bumpScale: 0.6, color: 0xfff9f0, roughness: 0.95, metalness: 0,
  toneMapped: false, fog: false, ...extra,
});
// UV для фигур: по габаритам конверта
function shapeGeo(points, uvW = EW, uvH = EH) {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ShapeGeometry(shape);
  const pos = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / uvW + 0.5, pos.getY(i) / uvH + 0.5);
  return g;
}

// --- сам конверт (ось группы — середина верхнего края, конверт «висит» вниз) ---
const card = new THREE.Group();
const envBody = new THREE.Group();
envBody.position.y = -EH / 2;                     // центр конверта
card.add(envBody);
const T = EW * 0.004;                              // «толщина» слоёв бумаги

// задняя стенка: снаружи — бумага, внутри (к нам) — подкладка
const backIn = new THREE.Mesh(new THREE.PlaneGeometry(EW, EH), new THREE.MeshStandardMaterial({
  map: linerTex, roughness: 0.9, toneMapped: false, fog: false,
}));
backIn.receiveShadow = true;
envBody.add(backIn);
const backOut = new THREE.Mesh(new THREE.PlaneGeometry(EW, EH), paperMat({ side: THREE.BackSide }));
envBody.add(backOut);

// письмо
const letterTexCanvas = document.createElement("canvas");
const letterTex = new THREE.CanvasTexture(letterTexCanvas);
letterTex.colorSpace = THREE.SRGBColorSpace;
letterTex.anisotropy = 8;
const letterMat = new THREE.MeshBasicMaterial({ map: letterTex, toneMapped: false, fog: false, transparent: true });
const letter3d = new THREE.Mesh(new THREE.PlaneGeometry(LW, LH), letterMat);
letter3d.position.z = T;
envBody.add(letter3d);

// карман: боковые и нижний клапаны с вырезом-V сверху; сгибы чуть затенены
const V = EH / 2 - EH * 0.58;                      // нижняя точка выреза
const pocket = new THREE.Mesh(
  shapeGeo([[-EW / 2, EH / 2], [0, V], [EW / 2, EH / 2], [EW / 2, -EH / 2], [-EW / 2, -EH / 2]]),
  paperMat({ map: makePocketTex() })
);
pocket.position.z = T * 2;
pocket.castShadow = true;
pocket.receiveShadow = true;
envBody.add(pocket);

// клапан на шарнире по верхнему краю: снаружи бумага, изнутри подкладка
const flapPivot = new THREE.Group();
flapPivot.position.set(0, 0, T * 3);              // ось — верхний край конверта (начало группы card)
card.add(flapPivot);
const flapGeo = shapeGeo([[-EW / 2, 0], [EW / 2, 0], [0, -EH * 0.55]], EW, EH);
// сдвигаем UV, чтобы подкладка и бумага легли по верхней части листа
{ const uv = flapGeo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) + 0.5); }
const flapOut = new THREE.Mesh(flapGeo, paperMat());
flapOut.castShadow = true;
flapOut.receiveShadow = true;
const flapIn = new THREE.Mesh(flapGeo, new THREE.MeshStandardMaterial({
  map: linerTex, roughness: 0.9, side: THREE.BackSide, toneMapped: false, fog: false,
}));
flapPivot.add(flapOut, flapIn);

// сургучная печать — настоящая 3D-модель, сидит на кончике клапана
const sealHolder = new THREE.Group();
sealHolder.position.set(0, -EH * 0.47, T * 1.5);
flapPivot.add(sealHolder);
{
  const ld = new GLTFLoader();
  ld.setMeshoptDecoder(MeshoptDecoder);
  ld.load("assets/seal.glb?v=49", (gltf) => {
    const obj = gltf.scene;
    const box = new THREE.Box3().setFromObject(obj);
    const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
    obj.position.sub(c);
    const wrap = new THREE.Group();
    wrap.add(obj);
    wrap.scale.setScalar((EW * 0.14) / Math.max(s.x, s.y));
    wrap.position.z = (s.z * wrap.scale.x) / 2;
    obj.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.material.fog = false; } });
    sealHolder.add(wrap);
  });
}

scene.add(card); // пока конверт в букете — он в основной сцене, и цветы его частично закрывают

function drawLetterTexture() {
  // тот же лист, что HTML-письмо: тиснение у края, слева большая дата, справа надписи
  const W = 1500, H = 1000, u = W / 100;          // u = 1cqw
  const cv = letterTexCanvas;
  cv.width = W; cv.height = H;
  const g = cv.getContext("2d");
  g.fillStyle = "#fbf6ee"; g.fillRect(0, 0, W, H);
  if (paperTex.image) { g.globalAlpha = 0.35; g.drawImage(paperTex.image, 0, 0, W, H); g.globalAlpha = 1; }
  if (embossImg.complete && embossImg.naturalWidth) g.drawImage(embossImg, 0, 0, W, H);
  const caps = '"Cormorant Garamond", Georgia, serif';
  const script = '"bickham-script-pro-3", "Great Vibes", cursive';
  g.textBaseline = "middle";
  // дата
  g.font = `500 ${14 * u}px ${caps}`;
  const lines = [["1", "7"], ["0", "7"], ["202", "7"]];
  const dateRight = 10 * u + g.measureText("2027").width;
  const lineH = 14 * u * 0.95;
  lines.forEach(([soft, acc], i) => {
    const y = H / 2 + (i - 1) * lineH;
    const wAcc = g.measureText(acc).width;
    g.textAlign = "right";
    g.fillStyle = "#795025"; g.fillText(acc, dateRight, y);
    g.fillStyle = "#d2b07a"; g.fillText(soft, dateRight - wAcc, y);
  });
  // надписи
  const cx = (dateRight + 6 * u + (W - 10 * u)) / 2;
  g.textAlign = "center";
  const spaced = (txt, y, font, color, sp) => {
    g.font = font; g.fillStyle = color;
    if (g.letterSpacing !== undefined) g.letterSpacing = sp + "px";
    g.fillText(txt, cx, y);
    if (g.letterSpacing !== undefined) g.letterSpacing = "0px";
  };
  spaced("ПРИГЛАШАЕМ НА СВАДЬБУ", H / 2 - 13 * u, `500 ${2.1 * u}px ${caps}`, "#795025", 0.25 * 2.1 * u);
  g.font = `${8 * u}px ${script}`; g.fillStyle = "#795025";
  const left = "Анна ", right = " Михаил";
  g.font = `${8 * u}px ${script}`;
  const wl = g.measureText(left).width, wr = g.measureText(right).width;
  g.font = `italic 400 ${4 * u}px ${caps}`;
  const wa = g.measureText("&").width;
  const x0 = cx - (wl + wa + wr) / 2, ny = H / 2 - 2.5 * u;
  g.textAlign = "left";
  g.font = `${8 * u}px ${script}`; g.fillStyle = "#795025"; g.fillText(left, x0, ny);
  g.font = `italic 400 ${4 * u}px ${caps}`; g.fillStyle = "#b48a5a"; g.fillText("&", x0 + wl, ny);
  g.font = `${8 * u}px ${script}`; g.fillStyle = "#795025"; g.fillText(right, x0 + wl + wa, ny);
  g.textAlign = "center";
  spaced("СУББОТА, 16:00", H / 2 + 8.5 * u, `500 ${2.1 * u}px ${caps}`, "#795025", 0.25 * 2.1 * u);
  spaced("УСАДЬБА «ЛУГОВАЯ»", H / 2 + 13.5 * u, `500 ${2.1 * u}px ${caps}`, "#795025", 0.25 * 2.1 * u);
  letterTex.needsUpdate = true;
}
drawLetterTexture();
embossImg.onload = drawLetterTexture;
onPaper.push(drawLetterTexture);
document.fonts.ready.then(drawLetterTexture);

// карман: бумага + мягкие тени вдоль сгибов
function makePocketTex() {
  const W = 1024, H = Math.round(1024 / ENV_ASPECT);
  const cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const g = cv.getContext("2d");
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  const draw = () => {
    g.clearRect(0, 0, W, H);
    if (paperTex.image) g.drawImage(paperTex.image, 0, 0, W, H); else { g.fillStyle = "#f6ecdc"; g.fillRect(0, 0, W, H); }
    const vx = W / 2, vy = H * 0.58;
    const seam = (x1, y1, x2, y2, a) => {
      g.save();
      g.strokeStyle = `rgba(110, 80, 45, ${a})`; g.lineWidth = 3; g.filter = "blur(2px)";
      g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
      g.restore();
    };
    // нижний клапан чуть светлее, боковые — с лёгкой тенью от сгиба
    g.fillStyle = "rgba(255, 255, 255, 0.12)";
    g.beginPath(); g.moveTo(0, H); g.lineTo(vx, vy); g.lineTo(W, H); g.closePath(); g.fill();
    seam(0, 0, vx, vy, 0.18); seam(W, 0, vx, vy, 0.18);
    seam(0, H, vx, vy, 0.12); seam(W, H, vx, vy, 0.12);
    t.needsUpdate = true;
  };
  draw();
  onPaper.push(draw);
  return t;
}

// где конверт сидит в букете (локально относительно букета): торчит из цветов, чуть наклонён
const inBouquet = new THREE.Matrix4().compose(
  new THREE.Vector3(0.01, 0.28, 0.07),
  new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.4, 0.2, -0.12)),
  new THREE.Vector3(1, 1, 1)
);
const mA = new THREE.Matrix4(), pA = new THREE.Vector3(), qA = new THREE.Quaternion(), sA = new THREE.Vector3();
const pB = new THREE.Vector3(), qB = new THREE.Quaternion(), qTilt = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0);
const envBox = document.querySelector(".env-box");     // невидимая коробка: где стоит конверт
const htmlLetter = document.querySelector(".letter");  // HTML-письмо: где стоит лист
const easeOutBack = (t) => 1 + 2.4 * Math.pow(t - 1, 3) + 1.4 * Math.pow(t - 1, 2);
let flapOpen = 0, letterHandoff = 0;                   // задаются в updateFold()

function updateCard(time) {
  // A — поза в букете
  bouquet.updateMatrixWorld();
  mA.multiplyMatrices(bouquet.matrixWorld, inBouquet).decompose(pA, qA, sA);

  // B — где сейчас стоит конверт на экране (по невидимой коробке, с её сдвигом и масштабом)
  const D = 1.2;
  const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const r = envBox.getBoundingClientRect();
  const worldPerPx = (2 * tanV * D) / innerHeight;
  const scaleB = (r.width * worldPerPx) / CARD_W;
  pB.set(((r.left + r.width / 2) / innerWidth * 2 - 1) * tanV * camera.aspect * D, (1 - (r.top / innerHeight) * 2) * tanV * D, -D);
  qB.identity();

  // c — отрыв и полёт к экрану; s — «прихлоп» к стеклу
  const c = smooth(range(p, 0.5, 0.9));
  const s = range(p, 0.82, 0.97);
  const target = c > 0.001 ? cardScene : scene;
  if (card.parent !== target) target.add(card);

  card.position.lerpVectors(pA, pB, c);
  card.quaternion.slerpQuaternions(qA, qB, c);
  card.scale.setScalar(lerp(1, scaleB, c * c));
  const tilt = c > 0 ? 0.9 * (1 - easeOutBack(s)) * Math.min(1, c * 3) : 0;
  card.quaternion.multiply(qTilt.setFromAxisAngle(X, tilt));

  // клапан откидывается на шарнире; открытый — уходит за письмо
  flapPivot.rotation.x = -Math.PI * flapOpen;
  flapPivot.position.z = flapOpen > 0.97 ? -T : T * 3;

  // письмо: туда же, где HTML-лист (в координатах конверта)
  const lr = htmlLetter.getBoundingClientRect();
  if (r.width > 1) {
    const k = EW / r.width;                              // px → единицы конверта
    letter3d.position.x = (lr.left + lr.width / 2 - (r.left + r.width / 2)) * k;
    letter3d.position.y = -(lr.top + lr.height / 2 - r.top) * k + EH / 2;
    letter3d.scale.setScalar((lr.width * k) / LW);
  }
  letterMat.opacity = 1 - letterHandoff;
  letter3d.visible = letterHandoff < 1;

  // свет конверта следует за ним
  envKey.position.copy(card.position).add(new THREE.Vector3(-0.35, 0.55, 0.9).multiplyScalar(card.scale.x * EW * 6));
  envKey.target.position.copy(card.position);
  const sc = card.scale.x * EW * 1.2;
  Object.assign(envKey.shadow.camera, { left: -sc, right: sc, top: sc, bottom: -sc, near: 0.01, far: sc * 20 });
  envKey.shadow.camera.updateProjectionMatrix();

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

  const groupS = lerp(1, 0.85, rise);
  const cover = Math.max(W / lw, H / lh) * 1.15;
  const letterS = lerp(groupS, cover, fwd * fwd);
  const risenY = (-lh * 0.8 + lh * 0.22) * groupS * rise;          // над конвертом
  flapOpen = flap;
  root.style.setProperty("--env-s", groupS.toFixed(4));
  root.style.setProperty("--env-y", (lh * 0.22 * groupS * rise + H * 0.9 * drop).toFixed(1) + "px");
  // письмо из 3D подменяется HTML-листом, когда полностью вышло из конверта
  letterHandoff = smooth(range(y, H * 0.84, H * 0.9));
  foldEl.style.setProperty("--letter-vis", letterHandoff.toFixed(3));
  foldEl.style.setProperty("--letter-s", letterS.toFixed(4));
  foldEl.style.setProperty("--letter-y", (risenY * (1 - fwd)).toFixed(1) + "px");
  foldEl.style.setProperty("--shadow", (1 - fwd).toFixed(3));
  // надпись остаётся на экране: лист растёт до фона, а текст — только до удобного размера
  const textMax = Math.min((W * 0.9) / lw, (H * 0.75) / lh);
  foldEl.style.setProperty("--text-s", (Math.min(letterS, Math.max(textMax, groupS)) / letterS).toFixed(4));
  // тиснение у края уходит за экран вместе с краями листа; сама рамка гаснет
  foldEl.style.setProperty("--frame-o", (1 - smooth(range(y, H * 1.0, H * 1.3))).toFixed(3));
  root.style.setProperty("--paper-o", smooth(range(y, H * 1.35, H * 1.6)).toFixed(3));

  // фокус переводится на письмо: фон полностью размывается
  focus = smooth(range(y, H * 0.3, H * 1.2));
  root.style.setProperty("--focus", focus.toFixed(3));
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
  const blur = smooth(range(p, 0.74, 0.95)) * CONFIG.maxBlur;
  const shade = range(p, 0.75, 1);
  const bgScale = 1 + 0.06 * smooth(p);
  // надпись «Ловите…» стоит на месте — её перекрывает прилетающее письмо; уходят только подсказки
  root.style.setProperty("--title-o", "1");
  root.style.setProperty("--hint-o", titleO.toFixed(3));
  root.style.setProperty("--date-o", dateO.toFixed(3));
  root.style.setProperty("--blur", blur.toFixed(2) + "px");
  root.style.setProperty("--shade", shade.toFixed(3));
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

/* ---------- countdown ---------- */
const cd = document.querySelector(".countdown");
if (cd) {
  const when = new Date(cd.dataset.date).getTime();
  const tick = () => {
    const ms = Math.max(0, when - Date.now());
    cd.querySelector('[data-cd="d"]').textContent = Math.floor(ms / 864e5);
    cd.querySelector('[data-cd="h"]').textContent = Math.floor((ms / 36e5) % 24);
    cd.querySelector('[data-cd="m"]').textContent = Math.floor((ms / 6e4) % 60);
  };
  tick();
  setInterval(tick, 30000);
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
  const word = intro.querySelector(".intro__word");
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const bgReady = new Promise((r) => {
    const img = new Image();
    img.onload = img.onerror = r;
    img.src = getComputedStyle(document.querySelector(".scene__bg")).backgroundImage.slice(5, -2);
  });
  const show = async (text, ms, cls = "") => {
    word.className = "intro__word";
    void word.offsetWidth;            // перезапуск анимации
    word.textContent = text;
    word.className = "intro__word is-in " + cls;
    await wait(ms);
  };

  document.documentElement.classList.add("is-intro");
  scrollTo(0, 0);
  (async () => {
    // «Готовы?» висит, пока грузятся фон и букет (минимум 1,4 с, максимум 10 с)
    await show("Готовы?", 1400, "is-question");
    // шрифты надписи грузим заранее, чтобы анимация не прыгала
    const fontsReady = Promise.all([
      document.fonts.load('100px "bickham-script-pro-3"', "Ловите"),
      document.fonts.load('100px "Great Vibes"', "Ловите"),
      document.fonts.load('500 30px "Cormorant Garamond"', "ПРИГЛАШЕНИЕ"),
    ]).then(() => document.fonts.ready);
    await Promise.race([Promise.all([bgReady, modelPromise, fontsReady]), wait(10000)]);
    word.classList.add("is-out");
    await wait(500);
    for (const n of ["3", "2", "1"]) await show(n, 900, "is-number");
    intro.classList.add("is-done");    // занавес уходит, сцена фокусируется
    document.documentElement.classList.add("is-revealed"); // проявляется надпись «Ловите»
    document.documentElement.classList.remove("is-intro");
    await wait(1200);
    intro.remove();
  })();
}
