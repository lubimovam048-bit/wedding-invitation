import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

/* =========================================================
   Настройки сцены — всё, что может понадобиться подкрутить
   ========================================================= */
const CONFIG = {
  modelUrl: "assets/bouquet.glb",       // положи сюда модель — заглушка заменится автоматически
  modelRotation: [0, 0, 0],             // поправка ориентации модели (радианы), если сервис отдал её «лёжа»
  bouquetSize: 0.5,                     // высота букета в единицах сцены

  // точка вылета — центр арки на фоне (доли ширины/высоты картинки)
  anchor: {
    landscape: { img: [1672, 941], at: [0.504, 0.64] },
    portrait:  { img: [941, 1672], at: [0.489, 0.55] },
  },

  // куда букет «приземляется» (экранные координаты NDC: -1..1) и на каком расстоянии от камеры
  land: { landscape: [0.0, -0.62], portrait: [0.0, -0.5] },
  startDistance: 45,
  endDistance: { landscape: 1.25, portrait: 1.6 },

  maxBlur: 14,                          // px, размытие букета после приземления

  // «фотографичность» материала модели
  material: {
    specular: 0.35,      // сервис выкрутил блеск в 2 раза — отсюда «пластик»
    roughness: 1.0,      // множитель к карте шероховатости
    sheen: 0.7,          // бархатистость лепестков, ловит контровой свет
    sheenColor: 0xfff1dc,
    glow: 0.06,          // лёгкое тёплое свечение — имитация просвечивающих лепестков
  },
};

/* ---------- helpers ---------- */
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const range = (v, a, b) => clamp((v - a) / (b - a));
const smooth = (t) => t * t * (3 - 2 * t);
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const lerp = (a, b, t) => a + (b - a) * t;
const root = document.documentElement;
const isPortrait = () => innerHeight >= innerWidth;

/* ---------- renderer ---------- */
const canvas = document.querySelector(".scene__canvas");
const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(35, 1, 0.05, 200);

/* ---------- light: golden hour, sun behind the arch ---------- */
scene.add(new THREE.HemisphereLight(0xffe4c4, 0x7f8b5c, 1.1));
const sun = new THREE.DirectionalLight(0xffc27a, 4.0); // контровой — со стороны солнца за аркой
sun.position.set(-4, 3, -8);
scene.add(sun);
const fill = new THREE.DirectionalLight(0xfff0dd, 0.9); // мягкий фронтальный
fill.position.set(1, 1.5, 4);
scene.add(fill);

/* ---------- bouquet ---------- */
const bouquet = new THREE.Group();
scene.add(bouquet);
let model = makePlaceholderBouquet();
bouquet.add(model);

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
    const wrap = new THREE.Group();
    m.position.sub(center);
    wrap.add(m);
    wrap.scale.setScalar(s);
    bouquet.remove(model);
    model = wrap;
    bouquet.add(model);
  },
  undefined,
  () => {} // модели пока нет — остаётся заглушка
);

function makePetalMaterial(src) {
  const c = CONFIG.material;
  const m = new THREE.MeshPhysicalMaterial({
    map: src.map,
    normalMap: src.normalMap,
    roughnessMap: src.roughnessMap,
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
  return [(x / innerWidth) * 2 - 1, -((y / innerHeight) * 2 - 1)];
}

const tmp = new THREE.Vector3();
function placeAtNDC(obj, nx, ny, dist) {
  tmp.set(nx, ny, 0.5).unproject(camera).sub(camera.position).normalize();
  obj.position.copy(camera.position).addScaledVector(tmp, dist);
}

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

/* ---------- loop ---------- */
const clock = new THREE.Clock();
function frame() {
  const time = clock.getElapsedTime();
  p += (target - p) * 0.12;

  // — тексты и атмосфера —
  const titleO = 1 - range(p, 0.1, 0.28);
  const dateO = range(p, 0.32, 0.46) * (1 - range(p, 0.7, 0.82));
  const blur = smooth(range(p, 0.8, 1)) * CONFIG.maxBlur;
  const shade = range(p, 0.82, 1);
  const bgScale = 1 + 0.06 * smooth(p);
  root.style.setProperty("--title-o", titleO.toFixed(3));
  root.style.setProperty("--date-o", dateO.toFixed(3));
  root.style.setProperty("--blur", blur.toFixed(2) + "px");
  root.style.setProperty("--shade", shade.toFixed(3));
  root.style.setProperty("--bg-scale", bgScale.toFixed(4));

  // — полёт букета —
  const mode = isPortrait() ? "portrait" : "landscape";
  const t = range(p, 0.04, 0.84);
  const e = easeInOut(t);
  const [ax, ay] = anchorNDC(bgScale);
  const [lx, ly] = CONFIG.land[mode];
  const arc = Math.sin(Math.PI * t) * 0.35;           // взлёт по дуге
  const sway = Math.sin(t * Math.PI * 3) * 0.12 * (1 - t);
  const nx = lerp(ax, lx, e) + sway;
  const ny = lerp(ay, ly, e) + arc;
  const dist = Math.exp(lerp(Math.log(CONFIG.startDistance), Math.log(CONFIG.endDistance[mode]), e));
  placeAtNDC(bouquet, nx, ny, dist);

  // приземление с лёгким отскоком
  const land = range(p, 0.84, 0.95);
  bouquet.position.y += Math.sin(land * Math.PI) * 0.04 * (1 - land);

  // вращение: кувырки в полёте → лежит, повернувшись к нам цветами
  bouquet.rotation.set(
    lerp(0.2, 1.15, e) + Math.sin(t * Math.PI * 2) * 0.5 * (1 - e),
    t * Math.PI * 2.5,
    lerp(-0.3, 0.35, e) + Math.sin(t * 9) * 0.15 * (1 - e)
  );
  // пока на заднем плане — чуть покачивается, как будто держат в руках
  if (t === 0) bouquet.rotation.z += Math.sin(time * 1.2) * 0.05;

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
