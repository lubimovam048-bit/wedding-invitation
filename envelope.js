// Процедурный 3D-конверт. Все размеры — миллиметры, группа масштабируется в мир через CONFIG.unit.
// Ось X вдоль длинной стороны, +Y вверх, +Z к камере (сторона клапана).
import * as THREE from "three";

export const ENV_CONFIG = {
  unit: 0.001,              // мм → мировые единицы (конверт 150 мм = 0.15)
  W: 150, H: 100,           // корпус
  t: 0.42,                  // толщина листа конверта
  tLiner: 0.14,             // подкладка
  tLetter: 0.7,             // письмо
  letterW: 138, letterH: 84.26,  // пропорции макета письма 1605 × 980
  linerInset: 3,            // отступ подкладки от края
  edgeSeg: 4,               // сегменты скругления торца
  cornerR: 0.9,             // скругление углов корпуса
  tipR: 1.6,                // скругление кончиков клапанов
  // карман
  sideTip: [0, 0.6],        // кончики боковых клапанов (вход V)
  bottomApexY: -4,          // вершина нижнего клапана
  pocketEdgeZ: 0.85,        // высота кармана у сгиба (центр листа)
  pocketTopZ: 1.7,          // высота кармана над письмом
  bulge: 0.9,               // выпуклость кармана в середине
  ramp: 4,                  // мм, на которых карман поднимается от сгиба
  aoWidth: 2.4, aoStrength: 0.38, // контактная тень у кромок нахлёста
  // клапан
  flapTipY: -2,             // кончик закрытого клапана
  openAngle: 183,           // градусы раскрытия: >180 — клапан ложится чуть назад, письмо проходит перед ним
  releaseBend: 3.5,         // мм, на сколько печать удерживает кончик в начале подъёма
  // печать
  sealY: 3, sealD: 22, sealLift: 0,
  wax: { color: 0xb49458, roughness: 0.5, metalness: 0.15 },
  // письмо
  letterBow: 0.15,          // мм, изгиб письма при выезде (в кармане места почти нет)
  letterOutY: 104,          // центр письма, когда оно вышло целиком
  // таймлайн внутри участка конверта (0..1)
  tl: { open: [0.24, 0.48], release: 0.16, slide: [0.5, 0.77] },
  // материалы
  paper: { normalScale: 0.22, color: 0xffffff, tile: 60 },
  edgeColor: 0xdfcfb5,
  damask: { normalScale: 0.7, roughness: 0.78, tile: 56 },
  letterColor: 0xfaf5eb,
};

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const range = (v, a, b) => clamp((v - a) / (b - a));
const sstep = (a, b, v) => { const t = range(v, a, b); return t * t * (3 - 2 * t); };

/* ---------- контуры ---------- */
// скругляем углы многоугольника (CCW) и равномерно добиваем точками
function roundedOutline(pts, radii, step = 2.5) {
  const out = [];
  const n = pts.length;
  const corners = pts.map((P, i) => {
    const A = pts[(i - 1 + n) % n], B = pts[(i + 1) % n];
    const u = new THREE.Vector2().subVectors(A, P).normalize();
    const v = new THREE.Vector2().subVectors(B, P).normalize();
    const ang = Math.acos(clamp(u.dot(v), -1, 1));
    const r = Array.isArray(radii) ? radii[i] : radii;
    const d = r / Math.tan(ang / 2);
    const s = P.clone().addScaledVector(u, d), e = P.clone().addScaledVector(v, d);
    const bis = u.clone().add(v).normalize();
    const C = P.clone().addScaledVector(bis, r / Math.sin(ang / 2));
    return { s, e, C, r };
  });
  for (let i = 0; i < n; i++) {
    const c = corners[i];
    let a0 = Math.atan2(c.s.y - c.C.y, c.s.x - c.C.x), a1 = Math.atan2(c.e.y - c.C.y, c.e.x - c.C.x);
    // обходим по короткой дуге
    let da = a1 - a0; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
    const segs = Math.max(2, Math.ceil(Math.abs(da) / 0.25));
    for (let k = 0; k <= segs; k++) {
      const a = a0 + (da * k) / segs;
      out.push(new THREE.Vector2(c.C.x + Math.cos(a) * c.r, c.C.y + Math.sin(a) * c.r));
    }
    const nx = corners[(i + 1) % n];
    const len = c.e.distanceTo(nx.s), m = Math.max(1, Math.ceil(len / step));
    for (let k = 1; k < m; k++) out.push(c.e.clone().lerp(nx.s, k / m));
  }
  return out;
}

/* ---------- лист бумаги с толщиной ----------
   Верхняя грань (группа 0, +Z), нижняя (группа 1), торец со скруглением (группа 2).
   zFn(x, y) — высота средней линии листа. Геометрия хранит базовые координаты,
   чтобы при анимации деформировать её без пересборки. */
function paperSheet(outline, t, { rings = 16, zFn = () => 0, uvTile = 70, edgeSeg = 4, ao = null } = {}) {
  const n = outline.length;
  const C = outline.reduce((a, p) => a.add(p), new THREE.Vector2()).multiplyScalar(1 / n);
  // внутренний контур: смещаем внутрь на t/2, чтобы торец не выходил за габарит
  const nrm2 = outline.map((p, i) => {
    const a = outline[(i - 1 + n) % n], b = outline[(i + 1) % n];
    const tng = new THREE.Vector2().subVectors(b, a).normalize();
    return new THREE.Vector2(tng.y, -tng.x); // наружная нормаль для CCW
  });
  const inner = outline.map((p, i) => p.clone().addScaledVector(nrm2[i], -t / 2));

  const pos = [], uv = [], col = [], idx = [], groups = [];
  const xy = []; // базовые x,y для деформаций
  const pushV = (x, y, z, aoV = 1) => { pos.push(x, y, z); xy.push(x, y); uv.push(x / uvTile + 0.5, y / uvTile + 0.5); col.push(aoV, aoV, aoV); return pos.length / 3 - 1; };

  const surface = (sign) => {
    const start = idx.length;
    const base = pos.length / 3;
    const cIdx = pushV(C.x, C.y, zFn(C.x, C.y) + sign * t / 2, ao ? ao(C.x, C.y) : 1);
    for (let r = 1; r <= rings; r++) {
      const f = r / rings;
      for (let i = 0; i < n; i++) {
        const x = C.x + (inner[i].x - C.x) * f, y = C.y + (inner[i].y - C.y) * f;
        pushV(x, y, zFn(x, y) + sign * t / 2, ao ? ao(x, y) : 1);
      }
    }
    const ring = (r, i) => base + 1 + (r - 1) * n + (i % n);
    for (let i = 0; i < n; i++) sign > 0 ? idx.push(cIdx, ring(1, i), ring(1, i + 1)) : idx.push(cIdx, ring(1, i + 1), ring(1, i));
    for (let r = 1; r < rings; r++)
      for (let i = 0; i < n; i++) {
        const a = ring(r, i), b = ring(r, i + 1), c = ring(r + 1, i), d = ring(r + 1, i + 1);
        if (sign > 0) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
      }
    groups.push([start, idx.length - start, sign > 0 ? 0 : 1]);
  };
  surface(1);
  surface(-1);

  // торец — полукруглый профиль
  const start = idx.length, base = pos.length / 3, S = edgeSeg;
  const zBase = [];
  for (let i = 0; i < n; i++) {
    const zc = zFn(inner[i].x, inner[i].y);
    for (let k = 0; k <= S; k++) {
      const a = Math.PI / 2 - (Math.PI * k) / S;
      const x = inner[i].x + nrm2[i].x * (t / 2) * Math.cos(a), y = inner[i].y + nrm2[i].y * (t / 2) * Math.cos(a);
      pos.push(x, y, zc + (t / 2) * Math.sin(a));
      xy.push(inner[i].x, inner[i].y); // деформация берётся по точке на контуре
      zBase.push((t / 2) * Math.sin(a));
      uv.push(i / n, k / S); col.push(1, 1, 1);
    }
  }
  for (let i = 0; i < n; i++)
    for (let k = 0; k < S; k++) {
      const a = base + i * (S + 1) + k, b = base + ((i + 1) % n) * (S + 1) + k;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  groups.push([start, idx.length - start, 2]);

  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  groups.forEach(([s, c, m]) => g.addGroup(s, c, m));
  g.computeVertexNormals();
  // базовые данные для деформаций: для поверхностей смещение = ±t/2, для торца — профиль
  const offs = new Float32Array(pos.length / 3);
  const zs = g.attributes.position.array;
  for (let i = 0; i < offs.length; i++) offs[i] = zs[i * 3 + 2] - zFn(xy[i * 2], xy[i * 2 + 1]);
  g.userData = { xy: new Float32Array(xy), offs, zFn };
  return g;
}

// пересчитать высоты листа по новой функции (анимация изгиба)
function deformSheet(g, zFn) {
  const { xy, offs } = g.userData;
  const p = g.attributes.position.array;
  for (let i = 0; i < offs.length; i++) p[i * 3 + 2] = zFn(xy[i * 2], xy[i * 2 + 1]) + offs[i];
  g.attributes.position.needsUpdate = true;
  g.computeVertexNormals();
}

/* ---------- мягкий сгиб: изогнутая полоса с толщиной ----------
   Строится вдоль X длиной L, дуга в плоскости (Y,Z): старт в начале координат,
   направление +Y, загибается к +Z. sweep — угол сгиба. */
function foldStrip(L, t, segA = 10, segL = 2) {
  const g = new THREE.BufferGeometry();
  const cols = segA + 1, rowsPerSide = segL + 1;
  const count = 2 * rowsPerSide * cols;
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(count * 3).fill(1), 3));
  const idx = [];
  for (let side = 0; side < 2; side++) {
    const off = side * rowsPerSide * cols;
    for (let r = 0; r < segL; r++)
      for (let c = 0; c < segA; c++) {
        const a = off + r * cols + c, b = a + 1, d = a + cols, e = d + 1;
        side === 0 ? idx.push(a, b, d, b, e, d) : idx.push(a, d, b, b, d, e);
      }
  }
  g.setIndex(idx);
  g.addGroup(0, segL * segA * 6, 0);       // наружная сторона сгиба
  g.addGroup(segL * segA * 6, segL * segA * 6, 1); // внутренняя
  g.userData = { L, t, segA, segL, cols, rowsPerSide };
  return g;
}
function setFold(g, R, sweep, uvTile = 70) {
  const { L, t, segA, segL, cols, rowsPerSide } = g.userData;
  const p = g.attributes.position.array, uv = g.attributes.uv.array;
  for (let side = 0; side < 2; side++) {
    const rr = side === 0 ? R + t / 2 : Math.max(R - t / 2, 0.01); // 0 — снаружи дуги
    for (let r = 0; r < rowsPerSide; r++)
      for (let c = 0; c < cols; c++) {
        const i = side * rowsPerSide * cols + r * cols + c;
        const s = (sweep * c) / segA;
        const x = -L / 2 + (L * r) / segL;
        p[i * 3] = x;
        p[i * 3 + 1] = rr * Math.sin(s);
        p[i * 3 + 2] = R - rr * Math.cos(s);
        uv[i * 2] = x / uvTile + 0.5; uv[i * 2 + 1] = (R * s) / uvTile + 0.5;
      }
  }
  g.attributes.position.needsUpdate = true;
  g.attributes.uv.needsUpdate = true;
  g.computeVertexNormals();
}

/* ---------- материалы ---------- */
export function loadEnvelopeTextures(base = "assets/env/", v = "") {
  const L = new THREE.TextureLoader();
  const ld = (f, srgb) => {
    const tx = L.load(base + f + v);
    tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
    tx.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tx.anisotropy = 8;
    return tx;
  };
  return {
    paperColor: ld("paper_color.jpg", true),
    paperNormal: ld("paper_normal.jpg", false),
    paperRough: ld("paper_rough.jpg", false),
    damaskColor: ld("damask_color.jpg", true),
    damaskNormal: ld("damask_normal.jpg", false),
  };
}

function makeMaterials(tx, C) {
  const paper = new THREE.MeshStandardMaterial({
    color: C.paper.color, map: tx.paperColor, normalMap: tx.paperNormal,
    normalScale: new THREE.Vector2(C.paper.normalScale, C.paper.normalScale),
    roughnessMap: tx.paperRough, roughness: 1, metalness: 0, vertexColors: true,
  });
  const edge = new THREE.MeshStandardMaterial({ color: C.edgeColor, roughness: 0.95, metalness: 0 });
  const damask = new THREE.MeshStandardMaterial({
    map: tx.damaskColor, normalMap: tx.damaskNormal,
    normalScale: new THREE.Vector2(C.damask.normalScale, C.damask.normalScale),
    roughness: C.damask.roughness, metalness: 0,
  });
  return { paper, edge, damask };
}

/* ---------- сборка конверта ---------- */
export function createEnvelope({ textures, letterTexture = null, letterUnlit = false, config = {} } = {}) {
  const C = { ...ENV_CONFIG, ...config };
  const tx = textures || loadEnvelopeTextures();
  const M = makeMaterials(tx, C);
  const { W, H, t } = C;
  const hw = W / 2, hh = H / 2;
  const V2 = (x, y) => new THREE.Vector2(x, y);
  const step = 2.5;

  const root = new THREE.Group();          // мировой масштаб
  root.scale.setScalar(C.unit);
  const body = new THREE.Group();          // корпус (мм)
  root.add(body);

  const mesh = (geo, mats, { cast = true, recv = true } = {}) => {
    const m = new THREE.Mesh(geo, mats);
    m.castShadow = cast; m.receiveShadow = recv;
    return m;
  };

  /* --- высоты слоёв --- */
  const zBack = t / 2;                                  // центр задней стенки
  const zLiner = t + C.tLiner / 2 + 0.01;
  const zLetter = t + C.tLiner + 0.04 + C.tLetter / 2;
  const letterTop = zLetter + C.tLetter / 2;

  // карман: поднимается от сгибов, мягко выпуклый над письмом
  const pocketZ = (x, y) => {
    const d = Math.min(hw - Math.abs(x), y + hh);
    const rise = sstep(0, C.ramp, d);
    const dome = Math.sin((Math.PI * clamp((x + hw) / W)) ) * Math.sin(Math.PI * clamp((y + hh) / (hh + 8)));
    return C.pocketEdgeZ + (C.pocketTopZ - C.pocketEdgeZ) * rise + C.bulge * dome * rise;
  };
  const zSideFlap = (x, y) => pocketZ(x, y);
  const zBottomFlap = (x, y) => pocketZ(x, y) + t + 0.02;

  /* --- задняя стенка (вся целая) --- */
  const backOutline = roundedOutline([V2(-hw, -hh), V2(hw, -hh), V2(hw, hh), V2(-hw, hh)], C.cornerR, step);
  const back = mesh(paperSheet(backOutline, t, { rings: 10, zFn: () => zBack, uvTile: C.paper.tile }), [M.paper, M.paper, M.edge]);
  body.add(back);

  /* --- подкладка основы: отдельный вклеенный лист --- */
  const li = C.linerInset;
  const linerOutline = roundedOutline([V2(-hw + li, -hh + li), V2(hw - li, -hh + li), V2(hw - li, hh), V2(-hw + li, hh)], 0.6, step);
  const liner = mesh(paperSheet(linerOutline, C.tLiner, { rings: 6, zFn: () => zLiner, uvTile: C.damask.tile, edgeSeg: 2 }), [M.damask, M.paper, M.edge], { cast: false });
  body.add(liner);

  /* --- письмо --- */
  const lw = C.letterW / 2, lh = C.letterH / 2;
  const letterOutline = roundedOutline([V2(-lw, -lh), V2(lw, -lh), V2(lw, lh), V2(-lw, lh)], 0.7, step);
  const letterGeo = paperSheet(letterOutline, C.tLetter, { rings: 14, zFn: () => 0, uvTile: 1 });
  // UV письма — на всю карточку (для текстуры с текстом)
  {
    const uv = letterGeo.attributes.uv.array, xy = letterGeo.userData.xy;
    for (let i = 0; i < xy.length / 2; i++) { uv[i * 2] = (xy[i * 2] + lw) / C.letterW; uv[i * 2 + 1] = (xy[i * 2 + 1] + lh) / C.letterH; }
  }
  // letterUnlit: лицевая сторона письма без освещения — один в один как HTML-лист, в который она превращается
  const letterFront = letterUnlit
    ? new THREE.MeshBasicMaterial({ map: letterTexture, toneMapped: false })
    : new THREE.MeshStandardMaterial({
    color: letterTexture ? 0xffffff : C.letterColor, map: letterTexture,
    normalMap: tx.paperNormal, normalScale: new THREE.Vector2(0.18, 0.18),
    roughnessMap: tx.paperRough, roughness: 1, metalness: 0,
  });
  const letterBack = new THREE.MeshStandardMaterial({ color: C.letterColor, roughness: 0.9, metalness: 0 });
  const letterEdge = M.edge.clone();
  const letterMats = [letterFront, letterBack, letterEdge];
  const letter = mesh(letterGeo, letterMats);
  // плавная передача письма HTML-листу
  function setLetterOpacity(a) {
    const tr = a < 0.999;
    letterMats.forEach((m) => { if (m.transparent !== tr) { m.transparent = tr; m.needsUpdate = true; } m.opacity = a; });
    letter.visible = a > 0.001;
    letter.castShadow = a > 0.5;
  }
  letter.position.z = zLetter;
  body.add(letter);

  /* --- карман: боковые клапаны и нижний, нижний поверх боковых --- */
  const [tipX, tipY] = C.sideTip;
  // нижняя кромка боковых клапанов уходит под нижний клапан — без щелей
  const under = C.bottomApexY - 5;
  const leftOutline = roundedOutline([V2(-hw, -hh), V2(-tipX - 0.8, under), V2(-tipX - 0.3, tipY), V2(-hw, hh)], [C.cornerR, 0.8, C.tipR * 0.6, C.cornerR], step);
  const rightOutline = roundedOutline([V2(hw, -hh), V2(hw, hh), V2(tipX + 0.3, tipY), V2(tipX + 0.8, under)], [C.cornerR, C.cornerR, C.tipR * 0.6, 0.8], step);
  const bottomOutline = roundedOutline([V2(-hw, -hh), V2(hw, -hh), V2(0, C.bottomApexY)], [C.cornerR, C.cornerR, C.tipR], step);

  // контактная тень на боковых клапанах у кромки нижнего
  const bottomEdgeDist = (x, y) => {
    // расстояние до кромок нижнего клапана, если точка вне его
    const ax = Math.abs(x);
    const k = (C.bottomApexY + hh) / hw; // наклон кромки
    const yEdge = C.bottomApexY - k * ax;
    const d = (y - yEdge) / Math.sqrt(1 + k * k);
    return d; // >0 — выше кромки (на боковом клапане)
  };
  const sideAO = (x, y) => {
    const d = bottomEdgeDist(x, y);
    if (d < 0) return 1;
    return 1 - C.aoStrength * (1 - sstep(0, C.aoWidth, d));
  };
  const left = mesh(paperSheet(leftOutline, t, { rings: 14, zFn: zSideFlap, uvTile: C.paper.tile, ao: sideAO }), [M.paper, M.paper, M.edge]);
  const right = mesh(paperSheet(rightOutline, t, { rings: 14, zFn: zSideFlap, uvTile: C.paper.tile, ao: sideAO }), [M.paper, M.paper, M.edge]);
  const bottom = mesh(paperSheet(bottomOutline, t, { rings: 14, zFn: zBottomFlap, uvTile: C.paper.tile }), [M.paper, M.paper, M.edge]);
  body.add(left, right, bottom);

  /* --- сгибы по периметру кармана --- */
  const addFold = (L, zTo, place) => {
    const R = (zTo - zBack) / 2;
    const g = foldStrip(L, t, 8, 2);
    setFold(g, R, Math.PI, C.paper.tile);
    const m = mesh(g, [M.paper, M.paper]);
    place(m, R);
    body.add(m);
    return m;
  };
  // левый: сгиб у x=-hw, дуга уходит наружу (−X) и возвращается к +Z
  addFold(H - 2 * C.cornerR, C.pocketEdgeZ, (m) => { m.rotation.set(0, 0, Math.PI / 2); m.position.set(-hw + 0.05, 0, zBack); });
  addFold(H - 2 * C.cornerR, C.pocketEdgeZ, (m) => { m.rotation.set(0, 0, -Math.PI / 2); m.position.set(hw - 0.05, 0, zBack); });
  addFold(W - 2 * C.cornerR, C.pocketEdgeZ + t + 0.02, (m) => { m.rotation.set(0, 0, Math.PI); m.position.set(0, -hh + 0.05, zBack); });

  /* --- верхний клапан ---
     Локальная система клапана: корень на y=0, кончик на y=+L, +Z — внутренняя (дамасская) сторона.
     В закрытом виде поворот на π укладывает его поверх кармана. */
  const flapL = hh - C.flapTipY;
  const zClosedTop = (x, y) => {
    // на что ложится клапан в закрытом виде: письмо выше входа, карман ниже
    const k = (hh - tipY) / hw;
    const sd = ((tipY + k * Math.abs(x)) - y) / Math.sqrt(1 + k * k); // >0 — внутри кармана
    const over = sstep(-4, 0.5, sd);
    const onLetter = letterTop + t / 2 + 0.05;
    const onPocket = zSideFlap(x, y) + t + 0.06;
    return onLetter + (Math.max(onLetter, onPocket) - onLetter) * over;
  };
  const Rf = (letterTop + t / 2 + 0.05 - zBack) / 2; // радиус сгиба клапана
  const zRoot = zBack + 2 * Rf;
  const flapOutline = roundedOutline([V2(-hw, 0), V2(hw, 0), V2(0, flapL)], [C.cornerR * 0.6, C.cornerR * 0.6, C.tipR], step);
  // драпировка: локальное смещение по Z, чтобы лечь на карман (в закрытом виде)
  const drape = (x, ly) => zRoot - zClosedTop(x, hh - ly);
  const flapGeo = paperSheet(flapOutline, t, { rings: 16, zFn: () => 0, uvTile: C.paper.tile });
  const flap = mesh(flapGeo, [M.paper, M.paper, M.edge]);
  const flapPivot = new THREE.Group();
  flapPivot.add(flap);
  body.add(flapPivot);

  // подкладка клапана — отдельный лист на внутренней стороне с отступом
  const fl = C.linerInset;
  const kk = flapL / hw;
  const flapLinerOutline = roundedOutline(
    [V2(-hw + fl * (1 + 1 / kk) + fl, fl), V2(hw - fl * (1 + 1 / kk) - fl, fl), V2(0, flapL - fl * Math.sqrt(1 + kk * kk) - fl * 0.4)],
    [0.5, 0.5, C.tipR], step);
  const flapLinerGeo = paperSheet(flapLinerOutline, C.tLiner, { rings: 12, zFn: () => 0, uvTile: C.damask.tile, edgeSeg: 2 });
  const flapLiner = mesh(flapLinerGeo, [M.damask, M.paper, M.edge], { cast: false });
  flap.add(flapLiner);
  const linerOff = t / 2 + C.tLiner / 2 + 0.01;

  // сгиб клапана — анимируемая дуга
  const hingeGeo = foldStrip(W - 2 * C.cornerR, t, 12, 2);
  const hinge = mesh(hingeGeo, [M.paper, M.damask]);
  hinge.position.set(0, hh - 0.05, zBack);
  body.add(hinge);

  /* --- сургуч: дочерний к клапану, на наружной стороне --- */
  const seal = new THREE.Group();
  flap.add(seal);
  function setSealModel(obj) {
    const box = new THREE.Box3().setFromObject(obj);
    const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
    obj.position.sub(c);
    const wrap = new THREE.Group();
    wrap.add(obj);
    const k = C.sealD / Math.max(s.x, s.y);
    wrap.scale.setScalar(k);
    wrap.position.z = (s.z * k) / 2;
    const flip = new THREE.Group();
    flip.rotation.x = Math.PI; // монограмма смотрит наружу (−Z клапана) и стоит ровно в закрытом виде
    flip.add(wrap);
    obj.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true; o.receiveShadow = true;
      // тёплое античное золото без «монеты»: почти без металла, широкий мягкий блик
      const m = o.material;
      m.metalness = C.wax.metalness; m.metalnessMap = null;
      m.roughness = C.wax.roughness; m.roughnessMap = null;
      if (!m.map) m.color.set(C.wax.color);
      m.envMapIntensity = 0.8;
      m.needsUpdate = true;
    });
    seal.clear();
    seal.add(flip);
  }

  /* --- анимация --- */
  const state = { progress: -1 };
  function update(progress) {
    if (progress === state.progress) return;
    state.progress = progress;
    const [o0, o1] = C.tl.open;
    const open = range(progress, o0, o1);
    const rel = range(open, 0, C.tl.release);           // фаза отрыва печати
    const lift = sstep(C.tl.release * 0.6, 1, open);   // основной подъём
    const closedness = 1 - sstep(0, 0.35, lift);
    const openRad = (C.openAngle * Math.PI) / 180;
    // угол сгиба: π закрыт → π − openAngle открыт; в фазе отрыва клапан чуть приподнимается у корня
    const phi = Math.PI - (rel * 0.06 + lift * (openRad - 0.06 * rel));
    // печать держит кончик в начале подъёма, затем отпускает
    const pin = rel < 1 ? Math.sin(rel * Math.PI * 0.5) : Math.max(0, 1 - (open - C.tl.release) / 0.08);
    const pinAmt = C.releaseBend * pin * (1 - lift);
    // мягкий изгиб листа при подъёме (бумага не идеально жёсткая)
    const bow = Math.sin(Math.PI * lift) * 1.2;

    const zf = (x, ly) => {
      const u = ly / flapL;
      return drape(x, ly) * closedness + pinAmt * u * u - bow * Math.sin(Math.PI * u) * 0.5;
    };
    deformSheet(flapGeo, zf);
    deformSheet(flapLinerGeo, (x, ly) => zf(x, ly) + linerOff);

    setFold(hingeGeo, Rf, phi, C.damask.tile);
    flapPivot.position.set(0, hh - 0.05 + Rf * Math.sin(phi), zBack + Rf - Rf * Math.cos(phi));
    flapPivot.rotation.x = phi;

    // печать — на наружной стороне у кончика, с выступом за край
    const sl = hh - C.sealY;
    seal.position.set(0, sl, zf(0, Math.min(sl, flapL - 3)) - t / 2 - C.sealLift);

    // письмо: выезжает по +Y, слегка выгибаясь
    const [s0, s1] = C.tl.slide;
    const sl2 = sstep(0, 1, range(progress, s0, s1));
    letter.position.y = sl2 * C.letterOutY;
    const bend = Math.sin(Math.PI * sl2) * C.letterBow;
    deformSheet(letterGeo, (x) => bend * (1 - (x / lw) ** 2));
    letter.position.z = zLetter; // в кармане зазор ~0.2 мм — письмо не должно проходить сквозь него
  }
  update(0);

  return { root, body, letter, seal, flap, setSealModel, setLetterOpacity, update, config: C, materials: M };
}
