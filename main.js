import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { applyEmboss, embossImage } from "./emboss.js?v=45";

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
   Карточка-приглашение 10:15
   В полёте лежит в букете → на подлёте отделяется и летит к экрану →
   «прилипает» верхним краем и прихлопывается по центру → подменяется HTML-карточкой
   ========================================================= */
const cardCanvas = document.querySelector(".card3d");
const cardRenderer = new THREE.WebGLRenderer({ canvas: cardCanvas, alpha: true, antialias: true });
cardRenderer.setPixelRatio(Math.min(devicePixelRatio, 2));
cardRenderer.outputColorSpace = THREE.SRGBColorSpace;
const cardScene = new THREE.Scene();
// тот же свет, что и в основной сцене, — чтобы при переходе карточки между слоями ничего не прыгало
scene.children.filter((o) => o.isLight).forEach((l) => cardScene.add(l.clone()));

const ENV_ASPECT = 0.699;                         // конверт: ширина / высота
const CARD_W = 0.15, CARD_H = CARD_W / ENV_ASPECT;
applyEmboss();
const embossImg = embossImage();
const cardTex = new THREE.CanvasTexture(drawCardTexture());
embossImg.onload = () => { drawCardTexture(cardTex.image); cardTex.needsUpdate = true; };
cardTex.colorSpace = THREE.SRGBColorSpace;
cardTex.anisotropy = 8;
const cardMat = new THREE.MeshStandardMaterial({
  map: cardTex, roughness: 0.9, side: THREE.DoubleSide, transparent: true,
  emissive: 0xffffff, emissiveMap: cardTex, emissiveIntensity: 0,
  toneMapped: false, fog: false,
});
const cardGeo = new THREE.PlaneGeometry(CARD_W, CARD_H).translate(0, -CARD_H / 2, 0); // ось — верхний край
const card = new THREE.Mesh(cardGeo, cardMat);
scene.add(card); // пока карточка в букете — она в основной сцене, и цветы её частично закрывают
document.fonts.ready.then(() => { drawCardTexture(cardTex.image); cardTex.needsUpdate = true; });

// где карточка сидит в букете (локально относительно букета): торчит из цветов сверху, чуть наклонена
const inBouquet = new THREE.Matrix4().compose(
  new THREE.Vector3(0.01, 0.3, 0.07),
  new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.4, 0.2, -0.12)),
  new THREE.Vector3(1, 1, 1)
);
const mA = new THREE.Matrix4(), pA = new THREE.Vector3(), qA = new THREE.Quaternion(), sA = new THREE.Vector3();
const pB = new THREE.Vector3(), qB = new THREE.Quaternion(), qTilt = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0);
const htmlCard = document.querySelector(".env__back"); // в полёте — закрытый конверт
const easeOutBack = (t) => 1 + 2.4 * Math.pow(t - 1, 3) + 1.4 * Math.pow(t - 1, 2);

function updateCard(time) {
  // A — поза в букете
  bouquet.updateMatrixWorld();
  mA.multiplyMatrices(bouquet.matrixWorld, inBouquet).decompose(pA, qA, sA);

  // B — финальная поза: ровно на месте HTML-карточки по центру экрана
  const D = 1.2;
  const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const wPx = htmlCard.offsetWidth, hPx = htmlCard.offsetHeight;
  const worldPerPx = (2 * tanV * D) / innerHeight;
  const scaleB = (wPx * worldPerPx) / CARD_W;
  const topNdcY = 1 - ((innerHeight - hPx) / 2 / innerHeight) * 2;
  pB.set(0, topNdcY * tanV * D, -D);
  qB.identity();

  // c — отрыв и полёт к экрану; s — финальный «прихлоп» к стеклу
  const c = smooth(range(p, 0.5, 0.9));
  const s = range(p, 0.82, 0.97);

  // оторвалась от букета — переносим в свой слой (он не размывается вместе с букетом)
  const target = c > 0.001 ? cardScene : scene;
  if (card.parent !== target) target.add(card);

  card.position.lerpVectors(pA, pB, c);
  card.quaternion.slerpQuaternions(qA, qB, c);
  card.scale.setScalar(lerp(1, scaleB, c * c));

  // верх прилипает первым: низ отогнут от экрана и прихлопывается с лёгким отскоком
  const tilt = c > 0 ? 0.9 * (1 - easeOutBack(s)) * Math.min(1, c * 3) : 0;
  card.quaternion.multiply(qTilt.setFromAxisAngle(X, tilt));

  // к концу карточка перестаёт зависеть от света — чтобы совпасть с HTML-версией
  cardMat.emissiveIntensity = 0.35 + 0.65 * s;
  cardMat.color.setScalar(1 - s);

  // подмена на HTML-карточку
  const swap = range(p, 0.95, 0.995);
  cardMat.opacity = 1 - swap;
  card.visible = swap < 1;
  root.style.setProperty("--invite-o", swap.toFixed(3));

  if (cardRenderer.domElement.width !== Math.floor(innerWidth * cardRenderer.getPixelRatio()))
    cardRenderer.setSize(innerWidth, innerHeight, false);
  cardRenderer.render(cardScene, camera);
}

// закрытый конверт — так же, как HTML-версия: карман, клапан, печать
function drawCardTexture(cv = document.createElement("canvas")) {
  const W = 1000, H = Math.round(1000 / ENV_ASPECT);
  cv.width = W; cv.height = H;
  const g = cv.getContext("2d");
  g.fillStyle = "#f7efe2"; g.fillRect(0, 0, W, H);
  // карман: линии сгибов
  g.strokeStyle = "rgba(120,92,58,0.22)"; g.lineWidth = 3;
  g.beginPath(); g.moveTo(0, 0); g.lineTo(W / 2, H * 0.58); g.lineTo(W, 0); g.stroke();
  g.strokeStyle = "rgba(120,92,58,0.12)";
  g.beginPath(); g.moveTo(0, H); g.lineTo(W / 2, H * 0.58); g.lineTo(W, H); g.stroke();
  // клапан с тенью
  g.save();
  g.shadowColor = "rgba(90,60,30,0.22)"; g.shadowBlur = 14; g.shadowOffsetY = 6;
  g.fillStyle = "#f9f2e6";
  g.beginPath(); g.moveTo(0, 0); g.lineTo(W, 0); g.lineTo(W / 2, H * 0.47); g.closePath(); g.fill();
  g.restore();
  const lg = g.createLinearGradient(0, 0, 0, H * 0.47);
  lg.addColorStop(0, "rgba(255,255,255,0.4)"); lg.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = lg;
  g.beginPath(); g.moveTo(0, 0); g.lineTo(W, 0); g.lineTo(W / 2, H * 0.47); g.closePath(); g.fill();
  // печать
  const cx = W / 2, cy = H * 0.41, r = W * 0.1;
  if (sealSprite && sealSprite.complete) {
    g.save(); g.shadowColor = "rgba(60,38,15,0.4)"; g.shadowBlur = 14; g.shadowOffsetY = 6;
    g.drawImage(sealSprite, cx - r, cy - r, r * 2, r * 2);
    g.restore();
    return cv;
  }
  const sg = g.createRadialGradient(cx - r * 0.25, cy - r * 0.35, r * 0.05, cx, cy, r);
  sg.addColorStop(0, "#f0d49a"); sg.addColorStop(0.35, "#c99a52"); sg.addColorStop(0.75, "#a87a3c"); sg.addColorStop(1, "#7d5626");
  g.save(); g.shadowColor = "rgba(60,38,15,0.4)"; g.shadowBlur = 12; g.shadowOffsetY = 5;
  g.fillStyle = sg; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill(); g.restore();
  g.strokeStyle = "rgba(70,45,15,0.45)"; g.lineWidth = 4; g.beginPath(); g.arc(cx, cy, r * 0.72, 0, Math.PI * 2); g.stroke();
  g.fillStyle = "rgba(85,55,20,0.85)"; g.textAlign = "center"; g.textBaseline = "middle";
  g.font = `500 ${Math.round(W * 0.05)}px "Cormorant Garamond", serif`;
  g.fillText("A&M", cx, cy + 2);
  return cv;
}

/* ---------- сургучная печать: 3D-модель → картинка для клапана конверта ---------- */
let sealSprite = null;
function renderSealSprite() {
  const size = 512;
  const r = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  r.setSize(size, size, false);
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = 1.15;
  const sc = new THREE.Scene();
  sc.add(new THREE.HemisphereLight(0xfff3e0, 0x6b4a2a, 1.4));
  const key = new THREE.DirectionalLight(0xffe2b8, 2.6);   // тёплый свет сверху-слева — как у тиснения
  key.position.set(-1.2, 1.6, 2.2);
  sc.add(key);
  const rimL = new THREE.DirectionalLight(0xffffff, 0.6);
  rimL.position.set(1.5, -1, 1);
  sc.add(rimL);
  const ld = new GLTFLoader();
  ld.setMeshoptDecoder(MeshoptDecoder);
  ld.load("assets/seal.glb?v=49", (gltf) => {
    const obj = gltf.scene;
    const box = new THREE.Box3().setFromObject(obj);
    const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
    obj.position.sub(c);
    sc.add(obj);
    const half = Math.max(s.x, s.y) * 0.54;
    const cam = new THREE.OrthographicCamera(-half, half, half, -half, 0.01, 100);
    cam.position.set(0, 0, 10);
    cam.lookAt(0, 0, 0);
    r.render(sc, cam);
    const url = r.domElement.toDataURL("image/png");
    sealSprite = new Image();
    sealSprite.onload = () => { drawCardTexture(cardTex.image); cardTex.needsUpdate = true; };
    sealSprite.src = url;
    root.style.setProperty("--seal-img", `url(${url})`);
    document.querySelector(".seal")?.classList.add("has-model");
    r.dispose();
  });
}
renderSealSprite();

/* ---------- складная открытка: раскрытие по сгибу, разворот по центру ---------- */
const inviteEl = document.querySelector(".invite");
const contentEl = document.querySelector(".content");
const foldEl = document.querySelector(".fold");
let focus = 0;
function updateFold() {
  const H = innerHeight, W = innerWidth;
  const y = scrollY - (inviteEl.offsetTop + contentEl.offsetTop);   // 0 — карточка встала по центру
  // конверт: печать → клапан → письмо выезжает → конверт уходит вниз
  const seal = smooth(range(y, H * 0.08, H * 0.25));
  const flap = smooth(range(y, H * 0.15, H * 0.45));
  const rise = smooth(range(y, H * 0.45, H * 0.8));      // письмо выезжает вверх
  const drop = smooth(range(y, H * 0.75, H * 1.05));     // конверт уходит, письмо встаёт по центру
  const lh = foldEl.offsetHeight;
  root.style.setProperty("--seal-lift", seal.toFixed(3));
  root.style.setProperty("--flap", flap.toFixed(4));
  root.style.setProperty("--flap-z", flap > 0.5 ? "0" : "4");   // открытый клапан уходит за письмо
  const groupS = lerp(1, 0.78, rise) + (1 - 0.78) * drop;          // пока письмо выходит — всё чуть уменьшаем, чтобы влезло
  root.style.setProperty("--env-s", groupS.toFixed(4));
  root.style.setProperty("--env-y", (lh * 0.3 * rise * (1 - drop) + innerHeight * 0.8 * drop).toFixed(1) + "px");
  root.style.setProperty("--env-o", (1 - smooth(range(y, H * 0.85, H * 1.05))).toFixed(3));
  foldEl.style.setProperty("--letter-s", groupS.toFixed(4));
  foldEl.style.setProperty("--letter-y", (-lh * 0.62 * rise * (1 - drop) * groupS + lh * 0.3 * rise * (1 - drop)).toFixed(1) + "px");

  const open = smooth(range(y, H * 1.15, H * 1.95));
  const portrait = isPortrait();
  const w = foldEl.offsetWidth, h = foldEl.offsetHeight;

  // раскрываясь, разворот смещается к центру экрана и, если не помещается, чуть уменьшается
  const spreadW = portrait ? w : w * 2, spreadH = portrait ? h * 2 : h;
  const fit = Math.min(1, (W * 0.94) / spreadW, (H * 0.92) / spreadH);
  const s = lerp(1, fit, open);
  const fx = portrait ? 0 : (w / 2) * open * s;
  const fy = portrait ? (h / 2) * open * s : 0;

  foldEl.style.setProperty("--open", open.toFixed(4));
  foldEl.style.setProperty("--crease", Math.sin(Math.PI * open).toFixed(3));
  foldEl.style.setProperty("--fold-x", fx.toFixed(1) + "px");
  foldEl.style.setProperty("--fold-y", fy.toFixed(1) + "px");
  foldEl.style.setProperty("--fold-s", s.toFixed(4));
  // фокус переводится на письмо: фон полностью размывается
  focus = smooth(range(y, H * 0.3, H * 1.2));
  root.style.setProperty("--focus", focus.toFixed(3));
  // надпись «Ловите…» скрыта под открыткой; когда открытка уезжает, надписи уже нет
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


  updateCard(time);
  updateFold();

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
