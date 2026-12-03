import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { AssetLibrary, ZOMBIE_TYPES, GIB_TYPES } from './assets.js';
import { SFX } from './sfx.js';

// MASSIVE 480m x 480m 360-DEGREE MULTI-INTERSECTION CITY BATTLEFIELD!
const MAP_HALF = 235;
const CITADEL_R = 22;

const TOOLS = {
  wall:      { kind: 'build', name: '钢筋防爆墙',   cost: 60,  hp: 620, hw: 2.35, hd: 1.4, r: 0,  tip: '在四面大道与十字路口部署混凝土防爆墙（支持 360° 全方向布防）' },
  launchpad: { kind: 'build', name: '液压弹射板',   cost: 120, hp: 420, hw: 2.2,  hd: 2.2, r: 5,  tip: '把冲来的尸海弹飞撕碎！在跨海四向巨桥上直接弹飞坠入大海！' },
  grinder:   { kind: 'build', name: '工业绞肉滚筒', cost: 180, hp: 480, hw: 2.6,  hd: 1.6, r: 4.4, tip: '高速带刺钢滚筒，把成百上千丧尸绞成漫天断头残肢与滚滚血雾！' },
  gatling:   { kind: 'build', name: '防空6管加特林', cost: 220, hp: 440, hw: 2.1,  hd: 2.1, r: 62, tip: '360° 双联6管防空机炮，优先点杀翼魔、喷酸尸、死灵母体与炸弹狂！' },
  tesla:     { kind: 'build', name: '高压特斯拉电塔', cost: 320, hp: 420, hw: 1.9,  hd: 1.9, r: 48, tip: '释放 9 段高压连锁电弧，成片秒杀高密度尸潮！' },
  tank:      { kind: 'super', name: '派遣M1A2坦克', cost: 200, cd: 2.2, tip: '从中心堡垒朝点击方向派出 M1A2 坦克全速碾压尸潮并连发 120mm 炮！' },
  airstrike: { kind: 'super', name: '隐身机导弹',   cost: 180, cd: 1.6, tip: '3 架 F-22 编队超低空掠过 480m 战区，28 枚重磅导弹洗地轰出黑烟弹坑！' },
  laser:     { kind: 'super', name: '轨道死星激光', cost: 0,   cd: 0.08, tip: '按住左键自由拖烧！高能轨道光束把沿途数百丧尸瞬间气化！' },
  swords:    { kind: 'super', name: '万剑归宗天雷', cost: 160, cd: 1.2, tip: '降下 40 道天剑雨 + 雷暴轰击，地面与空中翼魔全灭！' },
  kaiju:     { kind: 'super', name: '空投22m巨兽',  cost: 380, cd: 3.8, tip: '空投 22 米重装军事巨兽迎战 44 米巨型尸王并倾泻重炮火力！' },
  nuke:      { kind: 'super', name: '战术核弹 NUKE', cost: 450, cd: 4.2, tip: '战术核打击 + 巨型蘑菇云 + 78 米冲击波，瞬间清空整条大街数千尸潮！' },
};

const BOSS_CATALOG = [
  { key: 'boss_butcher',  name: '32m 缝合屠夫巨兽 ABOMINATION', hp: 22000, spd: 6.2, r: 9.5,  dmg: 140, reward: 2200 },
  { key: 'boss_behemoth', name: '38m 骨刺巨兽 BONE BEHEMOTH',    hp: 30000, spd: 6.8, r: 11.0, dmg: 170, reward: 3000 },
  { key: 'boss_colossus', name: '44m 四臂末日尸神 FLESH COLOSSUS', hp: 42000, spd: 5.4, r: 13.5, dmg: 220, reward: 4500 },
];

const Z_CAP = {
  walker: 850, sprinter: 420, crawler: 220, hazmat: 200, riot: 160, boomer: 140,
  spitter: 120, leaper: 140, ram: 90, bomber: 120, flyer: 140, necro: 50,
};

const Z_SPEC = {
  walker:   { hp: 80,  spd: 9.2,  r: 0.65, dmg: 22,  rw: 10, y: 0 },
  sprinter: { hp: 65,  spd: 16.5, r: 0.60, dmg: 30,  rw: 14, y: 0 },
  crawler:  { hp: 55,  spd: 5.5,  r: 0.60, dmg: 24,  rw: 12, y: 0 },
  hazmat:   { hp: 165, spd: 8.6,  r: 0.72, dmg: 28,  rw: 20, y: 0 },
  riot:     { hp: 380, spd: 7.4,  r: 0.85, dmg: 40,  rw: 34, y: 0 },
  boomer:   { hp: 140, spd: 6.8,  r: 1.05, dmg: 44,  rw: 28, y: 0 },
  spitter:  { hp: 95,  spd: 8.8,  r: 0.68, dmg: 36,  rw: 30, y: 0 },
  leaper:   { hp: 125, spd: 13.5, r: 0.75, dmg: 52,  rw: 32, y: 0 },
  ram:      { hp: 740, spd: 6.2,  r: 1.75, dmg: 165, rw: 75, y: 0 },
  bomber:   { hp: 95,  spd: 14.2, r: 0.75, dmg: 280, rw: 38, y: 0 },
  flyer:    { hp: 95,  spd: 15.0, r: 1.05, dmg: 36,  rw: 30, y: 12 },
  necro:    { hp: 340, spd: 6.4,  r: 0.90, dmg: 35,  rw: 65, y: 0 },
};

const $ = (id) => document.getElementById(id);

// ==================== 1. GRITTY DAYLIGHT-DUSK PBR RENDERER (ZERO LIGHT POLLUTION) ====================
const canvas = $('gl-canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.02;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x636c74);
scene.fog = new THREE.FogExp2(0x5b636b, 0.00145);

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.06).texture;

const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.8, 1400);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.15, 0.24, 1.9);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());

const hemi = new THREE.HemisphereLight(0xaabed0, 0x3b352f, 1.08);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xfff0d8, 2.55);
sun.position.set(-110, 165, 85);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.near = 20;
sun.shadow.camera.far = 520;
sun.shadow.camera.left = -165;
sun.shadow.camera.right = 165;
sun.shadow.camera.top = 165;
sun.shadow.camera.bottom = -165;
sun.shadow.bias = -0.0005;
scene.add(sun);
scene.add(sun.target);

const flashLight = new THREE.PointLight(0xff842c, 0, 120, 1.6);
flashLight.position.set(0, -40, 0);
scene.add(flashLight);

const mapGroup = new THREE.Group();
const entityGroup = new THREE.Group();
const fxGroup = new THREE.Group();
const instGroup = new THREE.Group();
scene.add(mapGroup, instGroup, entityGroup, fxGroup);

const targetRing = new THREE.Mesh(
  new THREE.RingGeometry(0.90, 1.0, 44),
  new THREE.MeshBasicMaterial({ color: 0xffe4b5, side: THREE.DoubleSide, transparent: true, opacity: 0.65, depthWrite: false })
);
targetRing.rotation.x = -Math.PI / 2;
targetRing.position.y = 0.28;
targetRing.visible = false;
scene.add(targetRing);

const laserGroup = new THREE.Group();
const laserOuter = new THREE.Mesh(
  new THREE.CylinderGeometry(3.2, 3.2, 140, 16, 1, true),
  new THREE.MeshBasicMaterial({ color: 0xff9636, transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
);
laserOuter.position.y = 70;
const laserCore = new THREE.Mesh(
  new THREE.CylinderGeometry(1.05, 1.05, 140, 12),
  new THREE.MeshBasicMaterial({ color: 0xfff6e0, transparent: true, opacity: 0.88, depthWrite: false })
);
laserCore.position.y = 70;
laserGroup.add(laserOuter, laserCore);
laserGroup.visible = false;
scene.add(laserGroup);

const decalGeo = new THREE.PlaneGeometry(1, 1);
decalGeo.rotateX(-Math.PI / 2);
const sphereGeo = new THREE.SphereGeometry(1, 10, 8);
const boxGeo = new THREE.BoxGeometry(1, 1, 1);
const ringGeo = new THREE.RingGeometry(0.88, 1.0, 36);
ringGeo.rotateX(-Math.PI / 2);
const swordGeo = new THREE.BoxGeometry(0.32, 4.8, 0.16);

const assets = new AssetLibrary();
const sfx = new SFX();

// GPU InstancedMesh registries:
// - 12 live zombie batches (2,400+ active)
// - 4 flying gib batches + 4 PERMANENT grounded severed-part batches (3,000 EACH = 12,000 permanent!)
// - 1 PERMANENT fallen whole-corpse batch (4,500 permanent!) -> 16,500+ NEVER-VANISHING CORPSES!
// - 1 juicy 3D blood-glob burst fountain batch (2,200 droplets!)
const zInst = {};
const flyGibInst = {};
const permGibInst = {};
const permGibCount = {};
let corpseBodyInst = null;
let corpseBodyCount = 0;
let bloodGlobInst = null;
const PERM_GIB_CAP = 3000;
const PERM_BODY_CAP = 4500;
const BLOOD_GLOB_CAP = 2200;
const dummy = new THREE.Object3D();

// ==================== PERSISTENT 2048x2048 NEVER-DRYING "SEA OF BLOOD" CANVAS ====================
const BLOOD_TEX_SIZE = 2048;
const BLOOD_WORLD_SPAN = 540; // covers -270..+270m
const bloodCanvas = document.createElement('canvas');
bloodCanvas.width = BLOOD_TEX_SIZE;
bloodCanvas.height = BLOOD_TEX_SIZE;
const bloodCtx = bloodCanvas.getContext('2d');
const bloodTex = new THREE.CanvasTexture(bloodCanvas);
bloodTex.colorSpace = THREE.SRGBColorSpace;
bloodTex.anisotropy = 8;
let bloodSeaMesh = null;
let bloodTexDirty = false;
let bloodFlushTimer = 0;
const pileHeightMap = new Map(); // 2.5m x 2.5m corpse stacking heightmap!

function clearBloodSea() {
  bloodCtx.clearRect(0, 0, BLOOD_TEX_SIZE, BLOOD_TEX_SIZE);
  bloodTex.needsUpdate = true;
  bloodTexDirty = false;
  pileHeightMap.clear();
}

function paintBloodSea(wx, wz, worldRadius, splashes = 3) {
  if (S.mapId === 'bridge' && !isOnBridgeDeck(wx, wz)) return;
  const u = (wx + BLOOD_WORLD_SPAN * 0.5) / BLOOD_WORLD_SPAN;
  const v = (wz + BLOOD_WORLD_SPAN * 0.5) / BLOOD_WORLD_SPAN;
  if (u < 0 || u > 1 || v < 0 || v > 1) return;
  const cx = u * BLOOD_TEX_SIZE;
  const cy = v * BLOOD_TEX_SIZE;
  const pxR = Math.max(4, (worldRadius / BLOOD_WORLD_SPAN) * BLOOD_TEX_SIZE);

  // Thick glossy dark-venous center + juicy bright arterial crimson outer splash!
  const grad = bloodCtx.createRadialGradient(cx, cy, pxR * 0.12, cx, cy, pxR);
  grad.addColorStop(0.0, 'rgba(72, 2, 5, 0.94)');
  grad.addColorStop(0.55, 'rgba(128, 6, 11, 0.86)');
  grad.addColorStop(0.85, 'rgba(155, 10, 14, 0.52)');
  grad.addColorStop(1.0, 'rgba(110, 4, 8, 0.0)');
  bloodCtx.fillStyle = grad;
  bloodCtx.beginPath();
  bloodCtx.arc(cx, cy, pxR, 0, Math.PI * 2);
  bloodCtx.fill();

  // Organic bursting blood lobes & arterial spray droplets around the main pool
  for (let i = 0; i < splashes; i++) {
    const a = Math.random() * Math.PI * 2;
    const d = pxR * (0.35 + Math.random() * 0.95);
    const r = pxR * (0.14 + Math.random() * 0.36);
    const sx = cx + Math.cos(a) * d;
    const sy = cy + Math.sin(a) * d;
    bloodCtx.fillStyle = i % 2 === 0 ? 'rgba(110, 4, 8, 0.84)' : 'rgba(148, 8, 12, 0.72)';
    bloodCtx.beginPath();
    bloodCtx.ellipse(sx, sy, r * 1.35, r * 0.72, a, 0, Math.PI * 2);
    bloodCtx.fill();
  }
  bloodTexDirty = true;
}

function getPileY(x, z) {
  const k = ((x / 2.5) | 0) + ',' + ((z / 2.5) | 0);
  const h = pileHeightMap.get(k) || 0;
  pileHeightMap.set(k, Math.min(3.4, h + 0.11));
  return h;
}

function addPermanentGib(type, x, z, rx, ry, rz, s) {
  const im = permGibInst[type];
  if (!im) return;
  const slot = permGibCount[type] % PERM_GIB_CAP;
  const py = getPileY(x, z) + 0.14;
  dummy.position.set(x, py, z);
  dummy.rotation.set(rx, ry, rz);
  dummy.scale.setScalar(s);
  dummy.updateMatrix();
  im.setMatrixAt(slot, dummy.matrix);
  permGibCount[type]++;
  im.count = Math.min(PERM_GIB_CAP, permGibCount[type]);
  im.instanceMatrix.needsUpdate = true;
  S.permCorpseTotal++;
}

function addPermanentCorpseBody(x, z, rotY) {
  if (!corpseBodyInst) return;
  if (S.mapId === 'bridge' && !isOnBridgeDeck(x, z)) return;
  const slot = corpseBodyCount % PERM_BODY_CAP;
  const py = getPileY(x, z) + 0.22;
  const faceDown = Math.random() < 0.5;
  dummy.position.set(x, py, z);
  dummy.rotation.set(faceDown ? Math.PI * 0.48 : -Math.PI * 0.48, rotY + (Math.random() - 0.5) * 1.4, (Math.random() - 0.5) * 0.35);
  dummy.scale.set(1.0, 0.88, 1.0);
  dummy.updateMatrix();
  corpseBodyInst.setMatrixAt(slot, dummy.matrix);
  corpseBodyCount++;
  corpseBodyInst.count = Math.min(PERM_BODY_CAP, corpseBodyCount);
  corpseBodyInst.instanceMatrix.needsUpdate = true;
  S.permCorpseTotal++;
}

function initInstancedMeshes() {
  for (const t of ZOMBIE_TYPES) {
    const im = new THREE.InstancedMesh(assets.instGeos['z_' + t], assets.mats.instancedZombie, Z_CAP[t]);
    im.castShadow = true;
    im.receiveShadow = true;
    im.frustumCulled = false;
    im.count = 0;
    instGroup.add(im);
    zInst[t] = im;
  }
  for (const g of GIB_TYPES) {
    const fly = new THREE.InstancedMesh(assets.instGeos[g], assets.mats.instancedGib, 360);
    fly.castShadow = false; fly.receiveShadow = true; fly.frustumCulled = false; fly.count = 0;
    instGroup.add(fly);
    flyGibInst[g] = fly;

    const perm = new THREE.InstancedMesh(assets.instGeos[g], assets.mats.instancedGib, PERM_GIB_CAP);
    perm.castShadow = false; perm.receiveShadow = true; perm.frustumCulled = false; perm.count = 0;
    instGroup.add(perm);
    permGibInst[g] = perm;
    permGibCount[g] = 0;
  }

  // Permanent blood-soaked whole zombie corpses piling up on the battlefield!
  const corpseMat = assets.mats.instancedZombie.clone();
  corpseMat.color = new THREE.Color(0x6e282c); // soaked in dark crimson blood
  corpseMat.roughness = 0.24;
  corpseBodyInst = new THREE.InstancedMesh(assets.instGeos.z_walker, corpseMat, PERM_BODY_CAP);
  corpseBodyInst.castShadow = false;
  corpseBodyInst.receiveShadow = true;
  corpseBodyInst.frustumCulled = false;
  corpseBodyInst.count = 0;
  instGroup.add(corpseBodyInst);

  // Juicy high-pressure 3D wet blood globs & flying crimson ribbons (2,200 capacity!)
  const globGeo = new THREE.SphereGeometry(0.24, 7, 5);
  const globMat = new THREE.MeshStandardMaterial({
    color: 0x8c0408, roughness: 0.06, metalness: 0.12, envMapIntensity: 1.7,
  });
  bloodGlobInst = new THREE.InstancedMesh(globGeo, globMat, BLOOD_GLOB_CAP);
  bloodGlobInst.castShadow = false;
  bloodGlobInst.receiveShadow = false;
  bloodGlobInst.frustumCulled = false;
  bloodGlobInst.count = 0;
  instGroup.add(bloodGlobInst);

  // Glossy wet persistent 2048x2048 Sea-of-Blood floor overlay (NEVER DRIES!)
  const seaNorm = assets.tex.flesh_normal ? assets.tex.flesh_normal.clone() : null;
  if (seaNorm) { seaNorm.wrapS = THREE.RepeatWrapping; seaNorm.wrapT = THREE.RepeatWrapping; seaNorm.repeat.set(52, 52); seaNorm.needsUpdate = true; }
  const seaMat = new THREE.MeshStandardMaterial({
    map: bloodTex,
    normalMap: seaNorm,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.06,
    metalness: 0.15,
    envMapIntensity: 1.85,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  bloodSeaMesh = new THREE.Mesh(new THREE.PlaneGeometry(BLOOD_WORLD_SPAN, BLOOD_WORLD_SPAN), seaMat);
  bloodSeaMesh.rotation.x = -Math.PI / 2;
  bloodSeaMesh.position.y = 0.08;
  bloodSeaMesh.receiveShadow = true;
  instGroup.add(bloodSeaMesh);
}

// ==================== 2. GAME STATE & SPATIAL HASH GRID ====================
const S = {
  running: false, over: false, elapsed: 0,
  mapId: 'city', tool: 'grinder',
  funds: 5500, gateHp: 2600, gateMax: 2600, wave: 1, waveT: 16, kills: 0, combo: 0, comboT: 0,
  bossCycle: 0, bloodLiters: 0, permCorpseTotal: 0,
  cd: { tank: 0, airstrike: 0, laser: 0, swords: 0, kaiju: 0, nuke: 0 },
  camTx: 0, camTz: 0, camYaw: 0.42, camPitch: 0.72, camDist: 128, camShake: 0,
  aimX: 0, aimZ: -45, leftHold: false, rightDrag: false, lastM: { x: 0, y: 0 },
  keys: new Set(),
  nukeFlash: 0, bloodVig: 0, flashLife: 0,
  zombies: [], bosses: [], defs: [], fuelTanks: [], tanks: [], jets: [], missiles: [], shells: [],
  acidGlobs: [], nukes: [], mushrooms: [], rings: [], bolts: [], rains: [], mechs: [], fireballs: [],
  bloodGlobs: [], bloodPops: [], smokePuffs: [], gibs: [], decals: [], acidPools: [], burningWrecks: [],
};

// Ultra-fast Spatial Hash Grid (12m cells) for 2,400+ zombies at 60 FPS!
const CELL = 12;
let zGrid = new Map();
function rebuildGrid() {
  zGrid = new Map();
  for (let i = 0; i < S.zombies.length; i++) {
    const zb = S.zombies[i];
    if (zb.dead) continue;
    const k = ((zb.x / CELL) | 0) + ',' + ((zb.z / CELL) | 0);
    let arr = zGrid.get(k);
    if (!arr) { arr = []; zGrid.set(k, arr); }
    arr.push(zb);
  }
}

function queryGrid(cx, cz, rad, cb) {
  const minX = ((cx - rad) / CELL) | 0, maxX = ((cx + rad) / CELL) | 0;
  const minZ = ((cz - rad) / CELL) | 0, maxZ = ((cz + rad) / CELL) | 0;
  for (let gx = minX; gx <= maxX; gx++) {
    for (let gz = minZ; gz <= maxZ; gz++) {
      const arr = zGrid.get(gx + ',' + gz);
      if (!arr) continue;
      for (let i = 0; i < arr.length; i++) cb(arr[i]);
    }
  }
}

function feed(txt, cls = '') {
  const d = document.createElement('div');
  d.className = 'feed-msg ' + cls;
  d.textContent = txt;
  $('feed-list').prepend(d);
  while ($('feed-list').children.length > 4) $('feed-list').removeChild($('feed-list').lastChild);
}

let popTimer = null;
function addKills(n) {
  if (n <= 0) return;
  S.kills += n; S.combo += n; S.comboT = 3.6;
  $('combo-box').classList.remove('hidden');
  $('combo-num').textContent = 'x' + S.combo;
  $('combo-num').classList.add('pop');
  clearTimeout(popTimer);
  popTimer = setTimeout(() => $('combo-num').classList.remove('pop'), 90);
  $('combo-rank').textContent = S.combo >= 1200 ? '☢️ APOCALYPSE GOD!!' : S.combo >= 500 ? '🩸 EXTINCTION!!' : S.combo >= 180 ? '🔥 MASSACRE!!' : S.combo >= 40 ? '💥 BRUTAL!' : 'MULTI KILL';
}

function triggerFlash(x, y, z, hex, intensity = 32, dur = 0.22) {
  flashLight.position.set(x, y, z);
  flashLight.color.setHex(hex);
  flashLight.intensity = intensity;
  S.flashLife = Math.max(S.flashLife, dur);
}

// ==================== 3. SEA OF BLOOD, JUICY "爆浆" POPS & PERMANENT CORPSES ====================
function spawnDecal(x, z, size, type = 'blood') {
  if (type === 'blood') {
    // Paint directly onto the NEVER-DRYING 2048x2048 Sea-of-Blood texture!
    paintBloodSea(x, z, size * 0.95, 4);
    S.bloodLiters += size * 1.4;
    return;
  }
  if (S.decals.length >= 420) {
    const old = S.decals.shift();
    fxGroup.remove(old);
  }
  const m = new THREE.Mesh(decalGeo, assets.mats.craterDecal);
  m.receiveShadow = true;
  m.position.set(x, 0.06 + (S.decals.length % 20) * 0.002, z);
  m.rotation.y = Math.random() * Math.PI * 2;
  m.scale.set(size * (0.85 + Math.random() * 0.35), 1, size * (0.85 + Math.random() * 0.35));
  fxGroup.add(m);
  S.decals.push(m);
}

function spawnAcidPool(x, z, r = 5.6, dur = 6.5) {
  const m = new THREE.Mesh(decalGeo, assets.mats.acidDecal);
  m.position.set(x, 0.11, z);
  m.rotation.y = Math.random() * Math.PI * 2;
  m.scale.set(r * 2, 1, r * 2);
  fxGroup.add(m);
  S.acidPools.push({ mesh: m, x, z, r, life: dur });
}

function spawnSmoke(x, y, z, scale = 5.5, isBloodMist = false, life = 1.9) {
  if (S.smokePuffs.length >= 180) {
    const old = S.smokePuffs.shift();
    fxGroup.remove(old.mesh);
    old.mat.dispose();
  }
  const mat = (isBloodMist ? assets.mats.bloodMist : assets.mats.smokeDark).clone();
  const sp = new THREE.Sprite(mat);
  sp.position.set(x, y, z);
  sp.scale.setScalar(scale * 0.45);
  fxGroup.add(sp);
  S.smokePuffs.push({
    mesh: sp, mat, maxS: scale, life, maxL: life,
    vx: (Math.random() - 0.5) * (isBloodMist ? 7.5 : 3.2),
    vy: isBloodMist ? (2.8 + Math.random() * 3.8) : (5.0 + Math.random() * 4.5),
    vz: (Math.random() - 0.5) * (isBloodMist ? 7.5 : 3.2),
    baseOp: isBloodMist ? 0.88 : 0.68,
  });
}

function spawnBloodDroplet(x, y, z, spd = 18, big = false) {
  if (S.bloodGlobs.length >= BLOOD_GLOB_CAP) S.bloodGlobs.shift();
  const a = Math.random() * Math.PI * 2;
  const s = (0.35 + Math.random() * 1.05) * spd;
  S.bloodGlobs.push({
    x, y, z,
    vx: Math.cos(a) * s, vy: 7 + Math.random() * (spd * 0.85), vz: Math.sin(a) * s,
    s: big ? (1.2 + Math.random() * 1.1) : (0.65 + Math.random() * 0.85),
    life: 1.4,
  });
}

const bloodPopMat = new THREE.MeshStandardMaterial({ color: 0x99040a, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.88, depthWrite: false });
function spawnBloodPop(x, y, z, maxR = 2.6) {
  if (S.bloodPops.length >= 60) { const old = S.bloodPops.shift(); fxGroup.remove(old.mesh); }
  const m = new THREE.Mesh(sphereGeo, bloodPopMat);
  m.position.set(x, y, z);
  m.scale.setScalar(0.35);
  fxGroup.add(m);
  S.bloodPops.push({ mesh: m, maxR, life: 0.16, maxL: 0.16 });
}

function spawnDismemberment(x, y, z, parts = 3, force = 18, dropBody = true, rotY = 0) {
  // 1. Paint HUGE permanent wet blood pool onto the 2048x2048 Sea-of-Blood!
  paintBloodSea(x, z, 3.8 + Math.random() * 2.8, 6);
  S.bloodLiters += 6.5 + Math.random() * 4.0;

  // 2. Juicy "爆浆" crimson pop globe + dense arterial mist cloud!
  spawnBloodPop(x, Math.max(0.9, y + 0.5), z, 2.0 + Math.random() * 1.4);
  if (Math.random() < 0.65) spawnSmoke(x, Math.max(1.1, y + 0.4), z, 4.4 + Math.random() * 2.8, true, 0.95);

  // 3. Permanent fallen whole corpse soaked in blood (NEVER DISAPPEARS!)
  if (dropBody) addPermanentCorpseBody(x + (Math.random() - 0.5) * 0.8, z + (Math.random() - 0.5) * 0.8, rotY);

  // 4. Flying severed heads, ribcage torsos, limbs -> bounce, splash blood, & STAY PERMANENTLY!
  for (let i = 0; i < parts; i++) {
    if (S.gibs.length >= 340) {
      // Settle oldest flying gib permanently right where it is instead of deleting it!
      const old = S.gibs.shift();
      addPermanentGib(old.type, old.x, old.z, old.rx, old.ry, old.rz, old.s);
    }
    const type = GIB_TYPES[Math.floor(Math.random() * GIB_TYPES.length)];
    const a = Math.random() * Math.PI * 2, sp = (0.38 + Math.random() * 0.95) * force;
    S.gibs.push({
      type, x: x + (Math.random() - 0.5) * 0.6, y: Math.max(0.6, y + Math.random() * 0.8), z: z + (Math.random() - 0.5) * 0.6,
      vx: Math.cos(a) * sp, vy: 7 + Math.random() * force * 0.78, vz: Math.sin(a) * sp,
      rx: Math.random() * 6, ry: Math.random() * 6, rz: Math.random() * 6,
      sx: (Math.random() - 0.5) * 18, sz: (Math.random() - 0.5) * 18,
      s: type === 'gore_gib' ? (0.95 + Math.random() * 0.9) : (1.05 + Math.random() * 0.25),
      bounces: 0, life: 3.2,
    });
  }

  // 5. High-pressure juicy 爆浆 blood geyser fountain (8-12 3D glossy globs painting blood on landing!)
  const drops = Math.min(12, 6 + parts * 2);
  for (let i = 0; i < drops; i++) spawnBloodDroplet(x, Math.max(0.9, y + 0.4), z, force * 1.05, i < 3);
  sfx.splat();
}

function spawnFireball(x, y, z, maxS, hex = 0xff5a14) {
  if (S.fireballs.length >= 65) { const old = S.fireballs.shift(); fxGroup.remove(old.mesh); }
  const m = new THREE.Mesh(sphereGeo, new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 0.82, depthWrite: false }));
  m.position.set(x, y, z); m.scale.setScalar(0.5);
  fxGroup.add(m);
  S.fireballs.push({ mesh: m, maxS, life: 0.34, maxL: 0.34 });
  spawnSmoke(x + (Math.random() - 0.5) * 3, y + 2, z + (Math.random() - 0.5) * 3, maxS * 2.2, false, 2.4);
}

function spawnRing(x, z, maxR, hex = 0xd9b890) {
  const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }));
  m.position.set(x, 0.35, z);
  fxGroup.add(m);
  S.rings.push({ mesh: m, maxR, life: 0.5, maxL: 0.5 });
}

function spawnLightning(from, to, hex = 0xb8e4ff) {
  const pts = [from.clone()];
  for (let i = 1; i < 6; i++) {
    const p = from.clone().lerp(to, i / 6);
    p.x += (Math.random() - 0.5) * 2.0; p.y += (Math.random() - 0.5) * 1.2; p.z += (Math.random() - 0.5) * 2.0;
    pts.push(p);
  }
  pts.push(to.clone());
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: hex }));
  fxGroup.add(line);
  S.bolts.push({ mesh: line, life: 0.14 });
}

// ==================== 4. 480m x 480m MULTI-INTERSECTION 360-DEGREE MAPS ====================
function clearGroup(g) { while (g.children.length) g.remove(g.children[0]); }

function addCentralCitadel() {
  // Fortified Octagonal Central Evacuation Citadel at (0, 0)
  const base = new THREE.Mesh(new THREE.CylinderGeometry(CITADEL_R, CITADEL_R + 2.5, 4.5, 8), assets.mats.concrete);
  base.position.set(0, 2.25, 0);
  base.castShadow = true; base.receiveShadow = true;
  mapGroup.add(base);

  const upper = new THREE.Mesh(new THREE.CylinderGeometry(14, 15.5, 7.5, 8), assets.mats.concrete);
  upper.position.set(0, 8.0, 0);
  upper.castShadow = true; upper.receiveShadow = true;
  mapGroup.add(upper);

  // Command tower + radar dish + helipad H marking on top
  const tower = new THREE.Mesh(new THREE.BoxGeometry(10, 6.5, 10), assets.mats.steel);
  tower.position.set(0, 14.5, 0);
  tower.castShadow = true;
  mapGroup.add(tower);

  const heliRing = new THREE.Mesh(new THREE.RingGeometry(10.5, 12.0, 32), new THREE.MeshStandardMaterial({ color: 0xc29828, roughness: 0.7, side: THREE.DoubleSide }));
  heliRing.rotation.x = -Math.PI / 2;
  heliRing.position.set(0, 11.82, 0);
  mapGroup.add(heliRing);

  // 4 concrete bastion corner turrets around the Citadel perimeter
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI * 0.5 + Math.PI * 0.25;
    const p = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.8, 8.5, 8), assets.mats.concrete);
    p.position.set(Math.cos(a) * 19.5, 4.25, Math.sin(a) * 19.5);
    p.castShadow = true; p.receiveShadow = true;
    mapGroup.add(p);
  }
}

function addCrossroadMarkings() {
  const yMat = new THREE.MeshStandardMaterial({ color: 0xc29224, roughness: 0.75 });
  const wMat = new THREE.MeshStandardMaterial({ color: 0xbec4c8, roughness: 0.78 });

  // Double yellow lines along N-S and E-W main boulevards
  for (const off of [-0.45, 0.45]) {
    const ns = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.04, 480), yMat);
    ns.position.set(off, 0.02, 0); mapGroup.add(ns);
    const ew = new THREE.Mesh(new THREE.BoxGeometry(480, 0.04, 0.28), yMat);
    ew.position.set(0, 0.02, off); mapGroup.add(ew);
  }
  // Dashed lane lines on all 4 avenues + outer ring roads!
  for (const lane of [-14, 14, -135, 135]) {
    for (let d = -225; d <= 225; d += 18) {
      if (Math.abs(d) < 32) continue;
      const d1 = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.04, 7.5), wMat);
      d1.position.set(lane, 0.02, d); mapGroup.add(d1);
      const d2 = new THREE.Mesh(new THREE.BoxGeometry(7.5, 0.04, 0.32), wMat);
      d2.position.set(d, 0.02, lane); mapGroup.add(d2);
    }
  }
}

function isOnBridgeDeck(x, z) {
  return Math.abs(x) < 32 || Math.abs(z) < 32 || Math.hypot(x, z) < 46;
}

function buildMap(mid) {
  clearGroup(mapGroup);
  S.fuelTanks = [];
  S.burningWrecks = [];
  S.mapId = mid;

  if (mid === 'bridge') {
    // 480m x 480m 4-WAY CROSS SUSPENSION BRIDGE INTERCHANGE OVER CHOPPY OCEAN!
    const roadMat = assets.makeRoadMaterial(false, 20, 48);
    const nsDeck = new THREE.Mesh(new THREE.BoxGeometry(62, 1.8, 490), roadMat);
    nsDeck.position.set(0, -0.9, 0); nsDeck.receiveShadow = true; mapGroup.add(nsDeck);
    const ewDeck = new THREE.Mesh(new THREE.BoxGeometry(490, 1.8, 62), roadMat);
    ewDeck.position.set(0, -0.92, 0); ewDeck.receiveShadow = true; mapGroup.add(ewDeck);

    // Central Octagonal Sea-Fortress Plaza
    const plaza = new THREE.Mesh(new THREE.CylinderGeometry(48, 52, 2.2, 8), assets.mats.concrete);
    plaza.position.set(0, -1.0, 0); plaza.receiveShadow = true; mapGroup.add(plaza);

    const ocean = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400, 80, 80), assets.mats.ocean);
    ocean.rotation.x = -Math.PI / 2; ocean.position.set(0, -18, 0); mapGroup.add(ocean);

    // 8 Colossal 76m Crimson Suspension Towers across N/S/E/W bridges!
    for (const d of [-145, 145]) {
      const tNS = assets.cloneModel('bridge_tower');
      tNS.scale.set(0.72, 1.0, 1.0); tNS.position.set(0, 0, d); mapGroup.add(tNS);
      const tEW = assets.cloneModel('bridge_tower');
      tEW.scale.set(0.72, 1.0, 1.0); tEW.rotation.y = Math.PI * 0.5; tEW.position.set(d, 0, 0); mapGroup.add(tEW);
    }

    // Burnt wrecks on all 4 bridge arms
    for (const [cx, cz, ry] of [[-12, -105, 0.5], [14, 110, -0.4], [-115, 10, 1.2], [108, -14, -1.1]]) {
      const c = assets.cloneModel('car_wreck', 0x7c3832);
      c.position.set(cx, 0, cz); c.rotation.y = ry; mapGroup.add(c);
      S.burningWrecks.push({ x: cx, z: cz });
    }
    addCentralCitadel();
  } else if (mid === 'airport') {
    // 480m x 480m INTERNATIONAL AIRPORT DUAL X-RUNWAYS & 16 EXPLODING FUEL TANKS!
    const tarmac = new THREE.Mesh(new THREE.BoxGeometry(520, 1.0, 520), assets.makeRoadMaterial(true, 46, 46));
    tarmac.position.set(0, -0.5, 0); tarmac.receiveShadow = true; mapGroup.add(tarmac);
    addCrossroadMarkings();

    // 4 Crashed Smoking Jumbo Airliners in the 4 quadrants!
    for (const [jx, jz, ry] of [[-115, -110, 0.65], [120, -105, -0.8], [-110, 118, 2.3], [115, 112, -2.4]]) {
      const jb = assets.cloneModel('jumbo_wreck');
      jb.position.set(jx, 0, jz); jb.rotation.y = ry; mapGroup.add(jb);
      S.burningWrecks.push({ x: jx, z: jz });
    }

    // ATC Towers & Perimeter Hangars
    const atc = assets.cloneModel('airport_tower');
    atc.position.set(-185, 0, -185); mapGroup.add(atc);
    for (const [hx, hz, ry] of [[190, -180, 0], [190, 180, 0], [-190, 185, Math.PI * 0.5]]) {
      const hg = new THREE.Mesh(new THREE.CylinderGeometry(20, 20, 52, 16), assets.mats.steel);
      hg.rotation.x = Math.PI / 2; hg.rotation.z = ry; hg.position.set(hx, 6, hz);
      hg.castShadow = true; mapGroup.add(hg);
    }

    // 16 Chain-Detonating Giant Aviation Fuel Tanks across all 4 approaches!
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2 + 0.18;
      const dist = k % 2 === 0 ? 78 : 148;
      const fx = Math.cos(a) * dist, fz = Math.sin(a) * dist;
      const ft = assets.cloneModel('fuel_tank');
      ft.position.set(fx, 0, fz); mapGroup.add(ft);
      S.fuelTanks.push({ mesh: ft, x: fx, z: fz, hp: 140, alive: true });
    }
    addCentralCitadel();
  } else {
    // 480m x 480m FULL METROPOLITAN DISTRICT — 9 INTERSECTIONS, 4 MAIN AVENUES + 4 RING ROADS + 48 SKYSCRAPERS!
    const ground = new THREE.Mesh(new THREE.BoxGeometry(540, 1.0, 540), assets.makeRoadMaterial(false, 48, 48));
    ground.position.set(0, -0.5, 0); ground.receiveShadow = true; mapGroup.add(ground);
    addCrossroadMarkings();

    // 4 Giant Highway Overpasses across North, South, East, West avenues!
    for (const [ox, oz, ry] of [[0, -102, 0], [0, 102, 0], [-102, 0, Math.PI * 0.5], [102, 0, Math.PI * 0.5]]) {
      const ov = assets.cloneModel('highway_overpass');
      ov.scale.set(0.68, 1.0, 1.0);
      ov.position.set(ox, 0, oz); ov.rotation.y = ry; mapGroup.add(ov);
    }

    // 48 High-Rise Architectural Buildings organized into real city blocks (leaving 4 main avenues + 4 ring streets open!)
    const blockCoords = [
      // Inner 4 city-block quadrants (between main avenues |x|=28 and ring roads |x|=135)
      [-62, -62], [-96, -62], [-62, -96], [-96, -96],
      [ 62, -62], [ 96, -62], [ 62, -96], [ 96, -96],
      [-62,  62], [-96,  62], [-62,  96], [-96,  96],
      [ 62,  62], [ 96,  62], [ 62,  96], [ 96,  96],
      // Outer ring skyscraper clusters framing all 8 perimeter entrances!
      [-182, -62], [-182, -96], [-182, 62], [-182, 96],
      [ 182, -62], [ 182, -96], [ 182, 62], [ 182, 96],
      [-62, -182], [-96, -182], [ 62, -182], [ 96, -182],
      [-62,  182], [-96,  182], [ 62,  182], [ 96,  182],
      [-182, -182], [182, -182], [-182, 182], [182, 182],
    ];
    blockCoords.forEach(([bx, bz], idx) => {
      const b = assets.cloneModel('city_building');
      b.position.set(bx, 0, bz);
      const hs = 0.85 + ((idx * 7) % 6) * 0.24;
      b.scale.set(1.38, hs, 1.38);
      b.rotation.y = (idx % 4) * (Math.PI * 0.5);
      mapGroup.add(b);
    });

    // Abandoned burning cars across all 4 avenues & intersections
    const wrecks = [
      [-12, -75, 0.4], [14, -145, -0.5], [-14, 78, 0.8], [12, 148, -0.6],
      [-76, 12, 1.3], [-148, -14, -1.2], [82, -12, 1.1], [146, 14, -1.4],
      [-132, -128, 0.5], [134, -132, -0.7], [-136, 134, 0.9], [132, 130, -0.4],
    ];
    wrecks.forEach(([cx, cz, ry], i) => {
      const c = assets.cloneModel('car_wreck', i % 2 === 0 ? 0x823832 : 0x3b5870);
      c.position.set(cx, 0, cz); c.rotation.y = ry; mapGroup.add(c);
      if (i % 2 === 0) S.burningWrecks.push({ x: cx, z: cz });
    });

    addCentralCitadel();
  }
}

// ==================== 5. DEFENSES, 12 INSTANCED ZOMBIES & 3 COLOSSAL 32-44m BOSSES ====================
function isInsideBuildingBlock(x, z) {
  if (S.mapId !== 'city') return false;
  const ax = Math.abs(x), az = Math.abs(z);
  const inInner = ax > 42 && ax < 116 && az > 42 && az < 116;
  const inOuter = (ax > 158 && az > 42 && az < 116) || (az > 158 && ax > 42 && ax < 116) || (ax > 158 && az > 158);
  return inInner || inOuter;
}

function canPlace(x, z, spec) {
  if (Math.hypot(x, z) < CITADEL_R + 4) return false;
  if (Math.abs(x) > MAP_HALF - 8 || Math.abs(z) > MAP_HALF - 8) return false;
  if (S.mapId === 'bridge' && !isOnBridgeDeck(x, z)) return false;
  if (isInsideBuildingBlock(x, z)) return false;
  for (const d of S.defs) {
    if (Math.hypot(x - d.x, z - d.z) < Math.max(d.hw, d.hd) + Math.max(spec.hw, spec.hd) - 0.3) return false;
  }
  return true;
}

function placeDefense(type, x, z, free = false) {
  const spec = TOOLS[type];
  if (!free && (S.funds < spec.cost || !canPlace(x, z, spec))) return false;
  if (!free) { S.funds -= spec.cost; sfx.build(); }

  const group = new THREE.Group();
  group.position.set(x, 0, z);
  // Orient barricades & grinders perpendicular to radial direction from center Citadel!
  const faceAngle = Math.atan2(-x, -z);
  if (type === 'wall' || type === 'grinder' || type === 'launchpad') group.rotation.y = faceAngle;

  let anim = null;
  if (type === 'wall') group.add(assets.cloneModel('wall_barricade'));
  else if (type === 'launchpad') { anim = assets.cloneModel('trap_launchpad'); group.add(anim); }
  else if (type === 'grinder') {
    group.add(assets.cloneModel('trap_grinder_base'));
    anim = assets.cloneModel('trap_grinder_drum');
    anim.position.y = 1.05;
    group.add(anim);
  } else if (type === 'gatling') {
    group.add(assets.cloneModel('turret_gatling_base'));
    anim = assets.cloneModel('turret_gatling_head');
    anim.position.y = 1.85;
    group.add(anim);
  } else if (type === 'tesla') group.add(assets.cloneModel('tower_tesla'));

  entityGroup.add(group);
  S.defs.push({ type, mesh: group, animNode: anim, x, z, hp: spec.hp, hw: spec.hw, hd: spec.hd, cd: 0, anim: 0 });
  return true;
}

function getSpawnPoint() {
  if (S.mapId === 'airport') {
    const a = Math.random() * Math.PI * 2;
    const dist = 195 + Math.random() * 40;
    return [Math.cos(a) * dist, Math.sin(a) * dist];
  }
  // 4 Major Avenues (N, S, E, W) + 4 Outer Ring Intersections!
  const lane = Math.floor(Math.random() * (S.mapId === 'city' ? 8 : 4));
  const jitter = (Math.random() - 0.5) * 44;
  const depth = 185 + Math.random() * 48;
  if (lane === 0) return [jitter, -depth];       // North Avenue
  if (lane === 1) return [jitter, depth];        // South Avenue
  if (lane === 2) return [-depth, jitter];       // West Avenue
  if (lane === 3) return [depth, jitter];        // East Avenue
  // 4 Secondary Cross-Street Entrances (City Grid!)
  if (lane === 4) return [-135 + jitter * 0.4, -depth];
  if (lane === 5) return [ 135 + jitter * 0.4, -depth];
  if (lane === 6) return [-135 + jitter * 0.4,  depth];
  return [135 + jitter * 0.4, depth];
}

function spawnZombie(type, x, z) {
  if (S.zombies.length >= 2400) return;
  const sp = Z_SPEC[type];
  S.zombies.push({
    type, x, y: sp.y ? sp.y + Math.random() * 6 : 0, baseY: sp.y ? sp.y + Math.random() * 6 : 0, z,
    hp: sp.hp, spd: sp.spd * (0.88 + Math.random() * 0.24), r: sp.r, dmg: sp.dmg, rw: sp.rw,
    rotY: 0, dead: false, atkCd: Math.random() * 0.5, specialCd: 2.5 + Math.random() * 3.0,
    jumpY: 0, jumpV: 0, ph: Math.random() * Math.PI * 2, trailT: Math.random(),
  });
}

function spawnMassiveWave(totalCount = 500) {
  const weights = [
    ['walker', 0.34], ['sprinter', 0.16], ['crawler', 0.08], ['hazmat', 0.08],
    ['riot', 0.06], ['boomer', 0.05], ['spitter', 0.05], ['leaper', 0.05],
    ['ram', 0.03], ['bomber', 0.04], ['flyer', 0.045], ['necro', 0.015],
  ];
  for (const [type, w] of weights) {
    const cnt = Math.max(2, Math.floor(totalCount * w));
    for (let i = 0; i < cnt; i++) {
      const [sx, sz] = getSpawnPoint();
      spawnZombie(type, sx, sz);
    }
  }
}

function spawnColossalBoss() {
  if (S.bosses.length >= 3) {
    feed('☠ 场上已有 3 头摩天楼级巨型尸王在肆虐！', 'danger');
    return;
  }
  const spec = BOSS_CATALOG[S.bossCycle % BOSS_CATALOG.length];
  S.bossCycle++;
  const dirs = [[0, -210], [0, 210], [-210, 0], [210, 0]];
  const [bx, bz] = dirs[S.bossCycle % dirs.length];
  const mesh = assets.cloneModel(spec.key);
  mesh.position.set(bx, 0, bz);
  entityGroup.add(mesh);

  S.bosses.push({
    ...spec, mesh, x: bx, z: bz, maxHp: spec.hp, slamCd: 4.0, stepT: 0,
  });
  sfx.roar();
  S.camShake = 1.6;
  feed(`🚨 ${spec.name} 踏碎城区大道降临（血量 ${spec.hp.toLocaleString()}）！`, 'danger');
}

function killZombie(zb, force = 18, gibParts = 3) {
  if (zb.dead) return;
  zb.dead = true;
  S.funds += zb.rw;
  S.bloodVig = Math.min(0.92, S.bloodVig + 0.032);
  spawnDismemberment(zb.x, Math.max(0.6, zb.y), zb.z, gibParts, force, zb.type !== 'flyer', zb.rotY);

  if (zb.type === 'boomer') {
    spawnAcidPool(zb.x, zb.z, 6.2, 7.0);
    paintBloodSea(zb.x, zb.z, 9.5, 10);
    aoeBlast(zb.x, zb.z, 11, 240, 24, 0x628a24, false, true);
  } else if (zb.type === 'bomber') {
    paintBloodSea(zb.x, zb.z, 9.0, 10);
    aoeBlast(zb.x, zb.z, 12, 300, 28, 0xff5a18, true, true);
  }
}

function destroyBoss(idx) {
  const b = S.bosses[idx];
  // Colossal Boss explodes into a massive 28m lake of blood + 45 permanent severed chunks + 60 blood globs!
  paintBloodSea(b.x, b.z, 28.0, 24);
  S.bloodLiters += 650;
  spawnBloodPop(b.x, 12, b.z, 16.0);
  spawnDismemberment(b.x, 12, b.z, 36, 36, false, 0);
  for (let k = 0; k < 50; k++) spawnBloodDroplet(b.x, 12, b.z, 34, true);
  spawnDecal(b.x, b.z, 26, 'crater');
  spawnRing(b.x, b.z, 42, 0x9e1c20);
  for (let k = 0; k < 8; k++) spawnSmoke(b.x + (Math.random() - 0.5) * 16, 8 + k * 4, b.z + (Math.random() - 0.5) * 16, 20, true, 2.8);
  entityGroup.remove(b.mesh);
  S.bosses.splice(idx, 1);
  S.funds += b.reward;
  addKills(80);
  sfx.nuke();
  S.camShake = 2.0;
  feed(`🏆 ${b.name} 爆浆成漫天血雨与血海！奖励 $${b.reward.toLocaleString()}！`, 'green');
}

function detonateFuelTank(ft) {
  if (!ft.alive) return;
  ft.alive = false;
  mapGroup.remove(ft.mesh);
  sfx.nuke();
  S.camShake = Math.max(S.camShake, 1.5);
  triggerFlash(ft.x, 12, ft.z, 0xff6e1e, 60, 0.55);
  spawnRing(ft.x, ft.z, 38, 0xd8a878);
  spawnDecal(ft.x, ft.z, 24, 'crater');
  for (let k = 0; k < 5; k++) spawnSmoke(ft.x + (Math.random() - 0.5) * 10, 4 + k * 3, ft.z + (Math.random() - 0.5) * 10, 16, false, 3.6);
  aoeBlast(ft.x, ft.z, 36, 1800, 44, 0xff5a14, true, true);
  feed('💥 巨型航空储油罐连环引爆！烈焰黑烟吞噬整片尸潮！', 'amber');
}

function aoeBlast(cx, cz, rad, dmg, force, hex, hitsAir = true, makeCrater = true) {
  spawnFireball(cx, 1.8, cz, Math.max(2.8, Math.min(18, rad * 0.40)), hex);
  if (makeCrater && rad >= 6) spawnDecal(cx, cz, Math.max(6, Math.min(26, rad * 0.9)), 'crater');

  for (const ft of S.fuelTanks) {
    if (ft.alive && Math.hypot(ft.x - cx, ft.z - cz) < rad + 5.5) {
      ft.hp -= dmg;
      if (ft.hp <= 0) detonateFuelTank(ft);
    }
  }

  let k = 0;
  queryGrid(cx, cz, rad + 2.5, (zb) => {
    if (zb.dead) return;
    if (zb.type === 'flyer' && !hitsAir) return;
    if (Math.hypot(zb.x - cx, zb.z - cz) < rad + zb.r) {
      zb.hp -= dmg;
      if (zb.hp <= 0) {
        killZombie(zb, force, rad > 25 ? 1 : 2);
        k++;
      }
    }
  });

  for (let i = S.bosses.length - 1; i >= 0; i--) {
    const b = S.bosses[i];
    if (Math.hypot(b.x - cx, b.z - cz) < rad + b.r) {
      b.hp -= dmg;
      if (b.hp <= 0) destroyBoss(i);
    }
  }
  addKills(k);
}

function spawnMushroom(x, z) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(9.0, 5.2, 46, 16), new THREE.MeshStandardMaterial({ color: 0x3b2a22, emissive: 0xcc4410, emissiveIntensity: 0.7, roughness: 0.95 }));
  stem.position.y = 23;
  const cap = new THREE.Mesh(new THREE.SphereGeometry(24, 18, 12), new THREE.MeshStandardMaterial({ color: 0x453228, emissive: 0xff6e1a, emissiveIntensity: 0.9, roughness: 0.9 }));
  cap.position.y = 48; cap.scale.set(1.3, 0.65, 1.3);
  g.add(stem, cap);
  fxGroup.add(g);
  for (let k = 0; k < 10; k++) spawnSmoke(x + (Math.random() - 0.5) * 24, 10 + k * 5, z + (Math.random() - 0.5) * 24, 28, false, 4.8);
  S.mushrooms.push({ mesh: g, life: 4.8, maxL: 4.8 });
}

function triggerTool(x, z) {
  const sp = TOOLS[S.tool];
  if (sp.kind === 'build') {
    if (!placeDefense(S.tool, x, z, false)) feed('无法部署：资金不足、位于大楼内或位置重叠！', 'danger');
    return;
  }
  if (S.tool === 'laser') return;
  if (S.cd[S.tool] > 0 || S.funds < sp.cost) { feed('资金不足或冷却中！', 'danger'); return; }
  S.funds -= sp.cost;
  S.cd[S.tool] = sp.cd;

  if (S.tool === 'tank') {
    // Launch M1A2 Tank outward from Citadel straight down whichever avenue you clicked!
    const dist = Math.max(1, Math.hypot(x, z));
    const dx = x / dist, dz = z / dist;
    const sx = dx * (CITADEL_R + 6), sz = dz * (CITADEL_R + 6);
    const m = assets.cloneModel('tank_m1a2');
    m.position.set(sx, 0, sz);
    m.rotation.y = Math.atan2(-dx, -dz);
    entityGroup.add(m);
    S.tanks.push({ mesh: m, x: sx, z: sz, dx, dz, fireCd: 0.25, life: 16, treadT: 0 });
    sfx.boom(1.1);
    feed('🚜 M1A2 坦克出击！沿选定大道碾出血路并连发 120mm 主炮！', 'amber');
  } else if (S.tool === 'airstrike') {
    sfx.jet();
    const ang = Math.atan2(x, z);
    const dx = Math.sin(ang), dz = Math.cos(ang);
    const px = -dz, pz = dx;
    for (let j = -1; j <= 1; j++) {
      const m = assets.cloneModel('fighter_jet');
      m.scale.setScalar(1.65);
      const sx = x - dx * 210 + px * j * 18, sz = z - dz * 210 + pz * j * 18;
      m.position.set(sx, 44, sz);
      m.rotation.y = Math.atan2(-dx, -dz);
      entityGroup.add(m);
      S.jets.push({ mesh: m, x: sx, z: sz, dx, dz, tx: x, tz: z, dropped: false, life: 3.4 });
    }
    feed('✈️ F-22 编队超低空掠过 480m 城区！28 枚重磅导弹洗地！', 'amber');
  } else if (S.tool === 'swords') {
    sfx.swords();
    const blades = [];
    const sMat = new THREE.MeshStandardMaterial({ color: 0xcfd8e0, metalness: 0.9, roughness: 0.2, emissive: 0x3a6a80, emissiveIntensity: 0.5 });
    for (let i = 0; i < 40; i++) {
      const bx = x + (Math.random() - 0.5) * 42, bz = z + (Math.random() - 0.5) * 42, by = 38 + Math.random() * 48;
      const sm = new THREE.Mesh(swordGeo, sMat);
      sm.position.set(bx, by, bz); fxGroup.add(sm);
      blades.push({ mesh: sm, x: bx, y: by, z: bz, hit: false });
    }
    S.rains.push({ blades, life: 1.4 });
    spawnLightning(new THREE.Vector3(x, 86, z), new THREE.Vector3(x, 0.5, z), 0xdbeeff);
    aoeBlast(x, z, 26, 720, 30, 0xff7a28, true, true);
    feed('⚔️ 万剑归宗天雷斩落！整条路口尸潮灰飞烟灭！', 'green');
  } else if (S.tool === 'kaiju') {
    const m = assets.cloneModel('kaiju_mech');
    m.position.set(x, 85, z); entityGroup.add(m);
    S.mechs.push({ mesh: m, x, y: 85, z, land: false, life: 30, bCd: 1.5, bT: 0, step: 0 });
    sfx.roar();
    feed('🤖 22 米军事巨兽空投降临！迎战尸潮与摩天楼巨型尸王！', 'cyan');
  } else if (S.tool === 'nuke') {
    const wh = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.8, 7, 12), new THREE.MeshStandardMaterial({ color: 0x2d3238, metalness: 0.8, roughness: 0.35 }));
    wh.position.set(x, 145, z); fxGroup.add(wh);
    S.nukes.push({ mesh: wh, x, y: 145, z });
    feed('☢️ 战术核弹已投放！准备迎接 78 米毁灭冲击波！', 'danger');
  }
}

// ==================== 6. MATCH RESET & 4-DIRECTION STARTER KILLBOX ====================
function resetMatch() {
  clearGroup(entityGroup);
  clearGroup(fxGroup);
  S.zombies = []; S.bosses = []; S.defs = []; S.tanks = []; S.jets = [];
  S.missiles = []; S.shells = []; S.acidGlobs = []; S.nukes = []; S.mushrooms = []; S.rings = [];
  S.bolts = []; S.rains = []; S.mechs = []; S.fireballs = []; S.bloodGlobs = []; S.bloodPops = [];
  S.smokePuffs = []; S.gibs = []; S.decals = []; S.acidPools = [];
  S.bloodLiters = 0; S.permCorpseTotal = 0;
  for (const t of ZOMBIE_TYPES) zInst[t].count = 0;
  for (const g of GIB_TYPES) { flyGibInst[g].count = 0; permGibInst[g].count = 0; permGibCount[g] = 0; }
  if (corpseBodyInst) { corpseBodyInst.count = 0; corpseBodyCount = 0; }
  if (bloodGlobInst) bloodGlobInst.count = 0;
  clearBloodSea();

  buildMap(S.mapId);
  S.over = false; S.elapsed = 0; S.funds = 5500; S.gateHp = 2600; S.gateMax = 2600;
  S.wave = 1; S.waveT = 16; S.kills = 0; S.combo = 0; S.comboT = 0;
  S.nukeFlash = 0; S.bloodVig = 0;
  for (const k in S.cd) S.cd[k] = 0;
  $('combo-box').classList.add('hidden');
  $('gameover-overlay').classList.add('hidden');

  // 360-degree starter fortifications guarding ALL 4 avenues (North, South, East, West)!
  const cardinal = [[0, -1], [0, 1], [-1, 0], [1, 0]];
  for (const [dx, dz] of cardinal) {
    const px = -dz, pz = dx;
    placeDefense('grinder', dx * 44 + px * 7, dz * 44 + pz * 7, true);
    placeDefense('grinder', dx * 44 - px * 7, dz * 44 - pz * 7, true);
    placeDefense('launchpad', dx * 56, dz * 56, true);
    placeDefense('gatling', dx * 34 + px * 14, dz * 34 + pz * 14, true);
    placeDefense('gatling', dx * 34 - px * 14, dz * 34 - pz * 14, true);
    placeDefense('tesla', dx * 29, dz * 29, true);
  }

  // Unleash 650+ zombies immediately from ALL 4 avenues & side streets!
  spawnMassiveWave(650);
  feed('🩸 650+ 混编 12 种丧尸从东西南北 8 个路口同时涌入 480m 城区！', 'danger');
}

function selectTool(tid) {
  if (!TOOLS[tid]) return;
  S.tool = tid;
  document.querySelectorAll('.tool-btn').forEach((b) => b.classList.toggle('active', b.dataset.tool === tid));
  $('mode-tip').textContent = TOOLS[tid].tip;
}

function selectMap(mid) {
  document.querySelectorAll('.map-btn').forEach((b) => b.classList.toggle('active', b.dataset.map === mid));
  S.mapId = mid;
  if (S.running) {
    resetMatch();
    const msgs = {
      city: '🏙 切换至【480m 失陷大都会 · 9 路口 48 栋高楼】—— 四面八方全线告急！',
      bridge: '🌉 切换至【480m 跨海四向巨型立交桥】—— 4 条大桥汇聚中央海堡，弹飞坠海！',
      airport: '✈️ 切换至【480m 国际机场双交叉跑道】—— 4 架坠毁客机 + 16 座连爆储油罐！',
    };
    feed(msgs[mid], 'cyan');
  } else {
    buildMap(mid);
  }
}

document.querySelectorAll('.tool-btn').forEach((b) => b.addEventListener('click', () => selectTool(b.dataset.tool)));
document.querySelectorAll('.map-btn').forEach((b) => b.addEventListener('click', () => selectMap(b.dataset.map)));
$('btn-horde').addEventListener('click', () => {
  if (!S.running || S.over) return;
  spawnMassiveWave(500);
  feed('🧟 8 路口同时空投 +500 混合 12 种血潮！', 'danger');
});
$('btn-boss').addEventListener('click', () => { if (!S.running || S.over) return; spawnColossalBoss(); });
$('btn-start').addEventListener('click', () => { sfx.unlock(); $('start-overlay').classList.add('hidden'); S.running = true; resetMatch(); });
$('btn-restart').addEventListener('click', () => { sfx.unlock(); resetMatch(); });

const raycaster = new THREE.Raycaster();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const mouseNDC = new THREE.Vector2();
const hitPt = new THREE.Vector3();

function updateAim(e) {
  mouseNDC.x = (e.clientX / window.innerWidth) * 2 - 1;
  mouseNDC.y = -(e.clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(mouseNDC, camera);
  if (raycaster.ray.intersectPlane(groundPlane, hitPt)) {
    S.aimX = Math.max(-MAP_HALF, Math.min(MAP_HALF, hitPt.x));
    S.aimZ = Math.max(-MAP_HALF, Math.min(MAP_HALF, hitPt.z));
  }
}

canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('pointerdown', (e) => {
  sfx.unlock(); updateAim(e);
  if (e.button === 2) { S.rightDrag = true; S.lastM = { x: e.clientX, y: e.clientY }; return; }
  if (e.button === 0 && S.running && !S.over) { S.leftHold = true; triggerTool(S.aimX, S.aimZ); }
});
window.addEventListener('pointermove', (e) => {
  if (S.rightDrag) {
    S.camYaw -= (e.clientX - S.lastM.x) * 0.005;
    S.camPitch = Math.max(0.22, Math.min(1.42, S.camPitch + (e.clientY - S.lastM.y) * 0.004));
    S.lastM = { x: e.clientX, y: e.clientY };
  }
  updateAim(e);
});
window.addEventListener('pointerup', (e) => { if (e.button === 0) S.leftHold = false; if (e.button === 2) S.rightDrag = false; });
canvas.addEventListener('wheel', (e) => { S.camDist = Math.max(20, Math.min(310, S.camDist + e.deltaY * 0.14)); }, { passive: true });
window.addEventListener('keydown', (e) => {
  S.keys.add(e.code);
  const hk = { Digit1: 'wall', Digit2: 'launchpad', Digit3: 'grinder', Digit4: 'gatling', Digit5: 'tesla', KeyQ: 'tank', KeyE: 'airstrike', KeyR: 'laser', KeyF: 'swords', KeyT: 'kaiju', KeyG: 'nuke' };
  if (hk[e.code]) selectTool(hk[e.code]);
});
window.addEventListener('keyup', (e) => S.keys.delete(e.code));
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
});

// ==================== 7. MAIN 60 FPS GPU-INSTANCED SIMULATION LOOP ====================
let lastT = performance.now(), fpsFrames = 0, fpsAcc = 0, fps = 60, wreckSmokeT = 0;
const shellMat = new THREE.MeshBasicMaterial({ color: 0xffe090 });
const missileMat = new THREE.MeshStandardMaterial({ color: 0x454b52, metalness: 0.7, roughness: 0.35 });
const acidGlobMat = new THREE.MeshBasicMaterial({ color: 0x84c928 });

function tick(now) {
  requestAnimationFrame(tick);
  const dt = Math.min(0.05, (now - lastT) * 0.001);
  lastT = now;
  fpsFrames++; fpsAcc += dt;
  if (fpsAcc >= 0.5) { fps = Math.round(fpsFrames / fpsAcc); fpsFrames = 0; fpsAcc = 0; }

  assets.oceanUniforms.uTime.value = now * 0.001;

  wreckSmokeT -= dt;
  if (wreckSmokeT <= 0 && S.burningWrecks.length > 0) {
    wreckSmokeT = 0.45;
    const w = S.burningWrecks[Math.floor(Math.random() * S.burningWrecks.length)];
    spawnSmoke(w.x, 2.2, w.z, 9.5, false, 3.4);
  }

  // Camera pan across entire 480m x 480m city!
  const pan = (80 + S.camDist * 0.55) * dt;
  const fx = -Math.sin(S.camYaw), fz = -Math.cos(S.camYaw);
  const rx = Math.cos(S.camYaw), rz = -Math.sin(S.camYaw);
  if (S.keys.has('KeyW') || S.keys.has('ArrowUp')) { S.camTx += fx * pan; S.camTz += fz * pan; }
  if (S.keys.has('KeyS') || S.keys.has('ArrowDown')) { S.camTx -= fx * pan; S.camTz -= fz * pan; }
  if (S.keys.has('KeyA') || S.keys.has('ArrowLeft')) { S.camTx -= rx * pan; S.camTz -= rz * pan; }
  if (S.keys.has('KeyD') || S.keys.has('ArrowRight')) { S.camTx += rx * pan; S.camTz += rz * pan; }
  S.camTx = Math.max(-210, Math.min(210, S.camTx));
  S.camTz = Math.max(-210, Math.min(210, S.camTz));

  const sh = S.camShake > 0.005 ? S.camShake * 1.8 : 0;
  S.camShake = Math.max(0, S.camShake - dt * 2.8);
  camera.position.set(
    S.camTx + Math.sin(S.camYaw) * Math.cos(S.camPitch) * S.camDist + (Math.random() - 0.5) * sh,
    Math.sin(S.camPitch) * S.camDist + (Math.random() - 0.5) * sh,
    S.camTz + Math.cos(S.camYaw) * Math.cos(S.camPitch) * S.camDist + (Math.random() - 0.5) * sh
  );
  camera.lookAt(S.camTx, 0, S.camTz);
  sun.position.set(S.camTx - 110, 165, S.camTz + 85);
  sun.target.position.set(S.camTx, 0, S.camTz);

  targetRing.visible = S.running && !S.over;
  targetRing.position.set(S.aimX, 0.28, S.aimZ);
  const sp = TOOLS[S.tool];
  const rad = sp.kind === 'build' ? (sp.r && sp.r < 12 ? sp.r : 3.4) : ({ tank: 6, airstrike: 22, laser: 12, swords: 22, kaiju: 12, nuke: 40 }[S.tool] || 12);
  targetRing.scale.set(rad, rad, 1);

  if (S.running && !S.over) {
    S.elapsed += dt;
    for (const k in S.cd) if (S.cd[k] > 0) S.cd[k] = Math.max(0, S.cd[k] - dt);
    if (S.comboT > 0) { S.comboT -= dt; if (S.comboT <= 0) { S.combo = 0; $('combo-box').classList.add('hidden'); } }
    if (S.nukeFlash > 0) { S.nukeFlash = Math.max(0, S.nukeFlash - dt * 1.45); $('nuke-flash').style.opacity = S.nukeFlash; }
    if (S.bloodVig > 0) { S.bloodVig = Math.max(0, S.bloodVig - dt * 0.75); $('blood-vignette').style.opacity = S.bloodVig; }
    if (S.flashLife > 0) { S.flashLife -= dt; if (S.flashLife <= 0) flashLight.intensity = 0; }

    rebuildGrid();

    // Massive Multi-Intersection Waves
    S.waveT -= dt;
    if (S.waveT <= 0) {
      S.wave++;
      S.waveT = Math.max(10.0, 16.5 - S.wave * 0.35);
      const cnt = Math.min(900, 480 + S.wave * 110);
      spawnMassiveWave(cnt);
      feed(`🩸 第 ${S.wave} 波（+${cnt} 只 12 种丧尸）从 8 个路口同时涌入！`, 'danger');
      if (S.wave % 2 === 0) spawnColossalBoss();
    }

    // Continuous Orbital Laser
    const laserOn = S.tool === 'laser' && S.leftHold;
    laserGroup.visible = laserOn;
    if (laserOn) {
      laserGroup.position.set(S.aimX, 0, S.aimZ);
      laserGroup.rotation.y += dt * 4.5;
      if (S.cd.laser <= 0) {
        S.cd.laser = 0.08; sfx.laser();
        triggerFlash(S.aimX, 10, S.aimZ, 0xffaa44, 34, 0.14);
        aoeBlast(S.aimX, S.aimZ, 12.5, 280, 24, 0xff8828, true, true);
        S.camShake = Math.max(S.camShake, 0.16);
      }
    }

    // Acid pools & spitter acid globs
    for (let i = S.acidPools.length - 1; i >= 0; i--) {
      const ap = S.acidPools[i]; ap.life -= dt;
      for (const d of S.defs) if (Math.hypot(d.x - ap.x, d.z - ap.z) < ap.r + 1.5) d.hp -= 30 * dt;
      if (ap.life <= 0) { fxGroup.remove(ap.mesh); S.acidPools.splice(i, 1); }
    }
    for (let i = S.acidGlobs.length - 1; i >= 0; i--) {
      const ag = S.acidGlobs[i];
      ag.mesh.position.x += ag.vx * dt; ag.mesh.position.y += ag.vy * dt; ag.mesh.position.z += ag.vz * dt; ag.vy -= 22 * dt;
      if (ag.mesh.position.y <= 0.3) {
        spawnAcidPool(ag.mesh.position.x, ag.mesh.position.z, 4.2, 4.5);
        fxGroup.remove(ag.mesh); S.acidGlobs.splice(i, 1);
      }
    }

    // Defenses (Spatial-Hash accelerated!)
    for (let i = S.defs.length - 1; i >= 0; i--) {
      const d = S.defs[i];
      if (d.hp <= 0) {
        spawnFireball(d.x, 1.5, d.z, 4.5, 0xff5a18);
        spawnDecal(d.x, d.z, 7, 'crater');
        sfx.boom(0.9); entityGroup.remove(d.mesh); S.defs.splice(i, 1); continue;
      }
      d.cd = Math.max(0, d.cd - dt); d.anim = Math.max(0, d.anim - dt);

      if (d.type === 'launchpad') {
        if (d.animNode) d.animNode.position.y = Math.sin(d.anim * 16) * 0.55;
        if (d.cd <= 0) {
          let fl = 0;
          queryGrid(d.x, d.z, 5.2, (zb) => {
            if (!zb.dead && zb.type !== 'flyer' && Math.hypot(zb.x - d.x, zb.z - d.z) < 4.8) {
              killZombie(zb, 34, 2); fl++;
            }
          });
          if (fl > 0) { d.cd = 0.45; d.anim = 0.28; sfx.launchpad(); addKills(fl); }
        }
      } else if (d.type === 'grinder') {
        if (d.animNode) d.animNode.rotation.x += dt * 13.5;
        if (d.cd <= 0) {
          let ch = 0;
          queryGrid(d.x, d.z, 5.0, (zb) => {
            if (!zb.dead && zb.type !== 'flyer' && Math.hypot(zb.x - d.x, zb.z - d.z) < 4.5) {
              zb.hp -= 160;
              if (zb.hp <= 0) { killZombie(zb, 20, 3); ch++; }
            }
          });
          if (ch > 0) { d.cd = 0.11; sfx.grind(); addKills(ch); }
        }
      } else if (d.type === 'gatling' && d.cd <= 0) {
        let best = null, bs = 9999;
        queryGrid(d.x, d.z, 62, (zb) => {
          if (zb.dead) return;
          const dist = Math.hypot(zb.x - d.x, zb.z - d.z);
          const pri = dist * (zb.type === 'flyer' || zb.type === 'bomber' || zb.type === 'necro' || zb.type === 'spitter' ? 0.5 : 1);
          if (dist < 62 && pri < bs) { bs = pri; best = { x: zb.x, y: zb.y + 1.1, z: zb.z }; }
        });
        if (!best && S.bosses.length > 0) {
          const b = S.bosses[0];
          if (Math.hypot(b.x - d.x, b.z - d.z) < 95) best = { x: b.x, y: 12, z: b.z };
        }
        if (best) {
          d.cd = 0.085;
          const dx = best.x - d.x, dy = best.y - 2.4, dz = best.z - d.z;
          const len = Math.max(0.1, Math.hypot(dx, dy, dz));
          if (d.animNode) d.animNode.rotation.y = Math.atan2(-dx, -dz);
          const sh = new THREE.Mesh(boxGeo, shellMat);
          sh.scale.set(0.24, 0.24, 1.6);
          sh.position.set(d.x + (dx / len) * 2.6, 2.4 + (dy / len) * 2.6, d.z + (dz / len) * 2.6);
          sh.rotation.y = Math.atan2(-dx, -dz);
          fxGroup.add(sh);
          S.shells.push({ mesh: sh, vx: (dx / len) * 120, vy: (dy / len) * 120, vz: (dz / len) * 120, dmg: 60, cannon: false, life: 0.72 });
          sfx.gatling();
        }
      } else if (d.type === 'tesla' && d.cd <= 0) {
        const hits = [];
        queryGrid(d.x, d.z, 48, (zb) => {
          if (!zb.dead && hits.length < 9 && Math.hypot(zb.x - d.x, zb.z - d.z) < 48) hits.push(zb);
        });
        let hitBoss = null;
        for (const b of S.bosses) if (Math.hypot(b.x - d.x, b.z - d.z) < 58) { hitBoss = b; break; }
        if (hits.length > 0 || hitBoss) {
          d.cd = 0.60; sfx.tesla();
          const from = new THREE.Vector3(d.x, 6.2, d.z);
          let zk = 0;
          for (const h of hits) {
            spawnLightning(from, new THREE.Vector3(h.x, h.y + 1.2, h.z));
            h.hp -= 155;
            if (h.hp <= 0) { killZombie(h, 18, 2); zk++; }
          }
          if (hitBoss) {
            spawnLightning(from, new THREE.Vector3(hitBoss.x, 14, hitBoss.z));
            hitBoss.hp -= 180;
            const bi = S.bosses.indexOf(hitBoss);
            if (bi >= 0 && hitBoss.hp <= 0) destroyBoss(bi);
          }
          addKills(zk);
        }
      }
    }

    // M1A2 Tanks (360° Outward Avenue Assault!)
    for (let i = S.tanks.length - 1; i >= 0; i--) {
      const tk = S.tanks[i]; tk.life -= dt; tk.treadT -= dt;
      tk.x += tk.dx * 20 * dt; tk.z += tk.dz * 20 * dt;
      tk.mesh.position.set(tk.x, 0, tk.z);
      let cr = 0;
      queryGrid(tk.x, tk.z, 5.5, (zb) => {
        if (!zb.dead && zb.type !== 'flyer' && Math.hypot(zb.x - tk.x, zb.z - tk.z) < 4.5) {
          killZombie(zb, 22, 2); cr++;
        }
      });
      if (cr > 0) {
        addKills(cr);
        if (tk.treadT <= 0) {
          tk.treadT = 0.14;
          spawnDecal(tk.x - tk.dz * 1.5, tk.z + tk.dx * 1.5, 2.4, 'blood');
          spawnDecal(tk.x + tk.dz * 1.5, tk.z - tk.dx * 1.5, 2.4, 'blood');
        }
      }
      tk.fireCd -= dt;
      if (tk.fireCd <= 0) {
        tk.fireCd = 0.50; sfx.boom(0.85);
        spawnSmoke(tk.x + tk.dx * 5.5, 2.2, tk.z + tk.dz * 5.5, 3.6, false, 0.9);
        const sh = new THREE.Mesh(boxGeo, shellMat);
        sh.scale.set(0.6, 0.6, 2.2);
        sh.position.set(tk.x + tk.dx * 5.5, 2.1, tk.z + tk.dz * 5.5);
        sh.rotation.y = tk.mesh.rotation.y;
        fxGroup.add(sh);
        S.shells.push({ mesh: sh, vx: tk.dx * 110, vy: 0, vz: tk.dz * 110, dmg: 440, cannon: true, life: 1.8 });
      }
      if (tk.life <= 0 || Math.abs(tk.x) > MAP_HALF + 10 || Math.abs(tk.z) > MAP_HALF + 10) {
        entityGroup.remove(tk.mesh); S.tanks.splice(i, 1);
      }
    }

    // F-22 Stealth Jets
    for (let i = S.jets.length - 1; i >= 0; i--) {
      const j = S.jets[i]; j.life -= dt;
      j.x += j.dx * 150 * dt; j.z += j.dz * 150 * dt;
      j.mesh.position.set(j.x, 44, j.z);
      if (!j.dropped && Math.hypot(j.x - j.tx, j.z - j.tz) < 55) {
        j.dropped = true;
        for (let k = 0; k < 9; k++) {
          const mm = new THREE.Mesh(boxGeo, missileMat);
          mm.scale.set(0.6, 0.6, 2.4);
          mm.position.set(j.x + (Math.random() - 0.5) * 8, 42, j.z + (Math.random() - 0.5) * 8);
          fxGroup.add(mm);
          const tx = j.tx + (Math.random() - 0.5) * 48, tz = j.tz + (Math.random() - 0.5) * 48;
          const dx = tx - mm.position.x, dy = -42, dz = tz - mm.position.z, d = Math.hypot(dx, dy, dz);
          S.missiles.push({ mesh: mm, vx: (dx / d) * 105, vy: (dy / d) * 105, vz: (dz / d) * 105 });
        }
      }
      if (j.life <= 0) { entityGroup.remove(j.mesh); S.jets.splice(i, 1); }
    }

    // Missiles
    for (let i = S.missiles.length - 1; i >= 0; i--) {
      const m = S.missiles[i];
      m.mesh.position.x += m.vx * dt; m.mesh.position.y += m.vy * dt; m.mesh.position.z += m.vz * dt;
      if (m.mesh.position.y <= 0.5) {
        sfx.boom(1.0); S.camShake = Math.max(S.camShake, 0.42);
        triggerFlash(m.mesh.position.x, 6, m.mesh.position.z, 0xff6e1e, 32, 0.18);
        spawnRing(m.mesh.position.x, m.mesh.position.z, 16, 0xd8b892);
        aoeBlast(m.mesh.position.x, m.mesh.position.z, 16, 520, 30, 0xff5a18, true, true);
        fxGroup.remove(m.mesh); S.missiles.splice(i, 1);
      }
    }

    // Shells & Bullets (Spatial-Hash fast collision!)
    for (let i = S.shells.length - 1; i >= 0; i--) {
      const s = S.shells[i]; s.life -= dt;
      s.mesh.position.x += s.vx * dt; s.mesh.position.y += s.vy * dt; s.mesh.position.z += s.vz * dt;
      let hit = false;
      queryGrid(s.mesh.position.x, s.mesh.position.z, s.cannon ? 4.0 : 2.2, (zb) => {
        if (hit || zb.dead) return;
        if (Math.hypot(s.mesh.position.x - zb.x, s.mesh.position.y - (zb.y + 1), s.mesh.position.z - zb.z) < zb.r + (s.cannon ? 2.4 : 1.1)) {
          if (s.cannon) aoeBlast(s.mesh.position.x, s.mesh.position.z, 11.5, s.dmg, 26, 0xff681a, false, true);
          else {
            zb.hp -= s.dmg;
            if (Math.random() < 0.35) spawnBloodDroplet(zb.x, zb.y + 1.1, zb.z, 12);
            if (zb.hp <= 0) { killZombie(zb, 14, 2); addKills(1); }
          }
          hit = true;
        }
      });
      if (!hit) {
        for (let bIdx = S.bosses.length - 1; bIdx >= 0; bIdx--) {
          const b = S.bosses[bIdx];
          if (Math.hypot(s.mesh.position.x - b.x, s.mesh.position.z - b.z) < b.r) {
            b.hp -= s.dmg;
            if (b.hp <= 0) destroyBoss(bIdx);
            hit = true; break;
          }
        }
      }
      if (hit || s.life <= 0) { fxGroup.remove(s.mesh); S.shells.splice(i, 1); }
    }

    // Nukes
    for (let i = S.nukes.length - 1; i >= 0; i--) {
      const nk = S.nukes[i]; nk.y -= 82 * dt; nk.mesh.position.y = nk.y;
      if (nk.y <= 1) {
        sfx.nuke(); S.nukeFlash = 0.92; S.camShake = 2.4;
        triggerFlash(nk.x, 32, nk.z, 0xff9a34, 95, 1.4);
        spawnMushroom(nk.x, nk.z);
        spawnRing(nk.x, nk.z, 82, 0xe8c498);
        spawnDecal(nk.x, nk.z, 42, 'crater');
        aoeBlast(nk.x, nk.z, 78, 4800, 56, 0xff6418, true, true);
        fxGroup.remove(nk.mesh); S.nukes.splice(i, 1);
      }
    }

    for (let i = S.mushrooms.length - 1; i >= 0; i--) {
      const m = S.mushrooms[i]; m.life -= dt;
      const p = 1 - Math.max(0, m.life / m.maxL);
      m.mesh.scale.setScalar(0.28 + Math.pow(p, 0.45) * 1.65);
      m.mesh.rotation.y += dt * 0.4;
      if (m.life <= 0) { fxGroup.remove(m.mesh); S.mushrooms.splice(i, 1); }
    }

    for (let i = S.rains.length - 1; i >= 0; i--) {
      const sr = S.rains[i]; sr.life -= dt;
      for (const b of sr.blades) {
        if (!b.hit) {
          b.y -= 88 * dt; b.mesh.position.y = Math.max(0.5, b.y);
          if (b.y <= 0.6) { b.hit = true; aoeBlast(b.x, b.z, 6.2, 280, 20, 0xff8028, true, false); }
        }
      }
      if (sr.life <= 0) { for (const b of sr.blades) fxGroup.remove(b.mesh); S.rains.splice(i, 1); }
    }

    // 22m Kaiju Mechs
    for (let i = S.mechs.length - 1; i >= 0; i--) {
      const m = S.mechs[i]; m.life -= dt;
      if (!m.land) {
        m.y -= 145 * dt;
        if (m.y <= 0) {
          m.y = 0; m.land = true; sfx.boom(2.0); S.camShake = 1.5;
          spawnRing(m.x, m.z, 34, 0xd4c2a8);
          aoeBlast(m.x, m.z, 30, 1400, 38, 0xff6e1e, true, true);
        }
        m.mesh.position.set(m.x, m.y, m.z);
      } else {
        let tx = m.x * 1.15, tz = m.z * 1.15;
        if (S.bosses.length > 0) { tx = S.bosses[0].x; tz = S.bosses[0].z; }
        else {
          let bd = 120;
          queryGrid(m.x, m.z, 90, (zb) => {
            if (!zb.dead) { const d = Math.hypot(zb.x - m.x, zb.z - m.z); if (d < bd) { bd = d; tx = zb.x; tz = zb.z; } }
          });
        }
        const dx = tx - m.x, dz = tz - m.z, d = Math.hypot(dx, dz);
        if (d > 10) {
          m.x = Math.max(-MAP_HALF + 10, Math.min(MAP_HALF - 10, m.x + (dx / d) * 14 * dt));
          m.z = Math.max(-MAP_HALF + 10, Math.min(MAP_HALF - 10, m.z + (dz / d) * 14 * dt));
          m.step += dt * 4.8;
        }
        m.mesh.position.set(m.x, Math.abs(Math.sin(m.step)) * 0.9, m.z);
        if (d > 0.3) m.mesh.rotation.y = Math.atan2(-dx, -dz);

        let st = 0;
        queryGrid(m.x, m.z, 9, (zb) => {
          if (!zb.dead && zb.type !== 'flyer' && Math.hypot(zb.x - m.x, zb.z - m.z) < 7.5 + zb.r) {
            killZombie(zb, 24, 2); st++;
          }
        });
        addKills(st);

        m.bCd -= dt;
        if (m.bCd <= 0) { m.bCd = 2.8; m.bT = 1.0; sfx.roar(); triggerFlash(m.x, 12, m.z, 0xff922e, 45, 0.7); }
        if (m.bT > 0) {
          m.bT -= dt;
          const bx = -Math.sin(m.mesh.rotation.y), bz = -Math.cos(m.mesh.rotation.y);
          for (let s = 1; s <= 6; s++) {
            spawnFireball(m.x + bx * s * 10, 9, m.z + bz * s * 10, 2.6, 0xff7820);
            aoeBlast(m.x + bx * s * 10, m.z + bz * s * 10, 8.5, 300 * dt * 14, 24, 0xff6e1a, true, false);
          }
        }
      }
      if (m.life <= 0) { entityGroup.remove(m.mesh); S.mechs.splice(i, 1); }
    }

    // ==================== 2,400+ ZOMBIES 360° MULTI-INTERSECTION NAVIGATION ====================
    const typeCounts = {};
    for (const t of ZOMBIE_TYPES) typeCounts[t] = 0;

    for (let i = S.zombies.length - 1; i >= 0; i--) {
      const zb = S.zombies[i];
      if (zb.dead) { S.zombies.splice(i, 1); continue; }
      if (zb.atkCd > 0) zb.atkCd -= dt;
      zb.specialCd -= dt;

      // Smart street-grid steering toward Central Citadel (0,0) — avoids building blocks cleanly!
      let gx = 0, gz = 0;
      if (S.mapId === 'city' && zb.type !== 'flyer') {
        const ax = Math.abs(zb.x), az = Math.abs(zb.z);
        if (ax > 26 && az > 26) {
          // On a cross-street: steer toward nearest main avenue (x=0 or z=0) first!
          if (ax < az) { gx = 0; gz = zb.z; }
          else { gx = zb.x; gz = 0; }
        }
      }
      const dx = gx - zb.x, dz = gz - zb.z;
      const distGoal = Math.max(0.1, Math.hypot(dx, dz));
      const wobble = Math.sin(S.elapsed * 1.4 + zb.ph) * 0.14;
      let vx = (dx / distGoal - (dz / distGoal) * wobble) * zb.spd;
      let vz = (dz / distGoal + (dx / distGoal) * wobble) * zb.spd;

      // Necromancer summons fresh zombies around itself!
      if (zb.type === 'necro' && zb.specialCd <= 0 && S.zombies.length < 2350) {
        zb.specialCd = 5.5;
        for (let k = 0; k < 5; k++) {
          spawnZombie(k % 2 === 0 ? 'walker' : 'sprinter', zb.x + (Math.random() - 0.5) * 10, zb.z + (Math.random() - 0.5) * 10);
        }
        spawnSmoke(zb.x, 1.5, zb.z, 6, true, 1.1);
      }

      // Crawler leaves continuous bloody smear trails!
      if (zb.type === 'crawler') {
        zb.trailT -= dt;
        if (zb.trailT <= 0) { zb.trailT = 0.85; spawnDecal(zb.x, zb.z, 1.6, 'blood'); }
      }

      // Spitter lobs acid globs at turrets from 38m range!
      if (zb.type === 'spitter' && zb.specialCd <= 0 && S.acidGlobs.length < 24) {
        for (const d of S.defs) {
          if (Math.hypot(d.x - zb.x, d.z - zb.z) < 42) {
            zb.specialCd = 3.8;
            const g = new THREE.Mesh(sphereGeo, acidGlobMat);
            g.scale.setScalar(0.45); g.position.set(zb.x, 1.8, zb.z); fxGroup.add(g);
            S.acidGlobs.push({ mesh: g, vx: (d.x - zb.x) * 0.9, vy: 11.5, vz: (d.z - zb.z) * 0.9 });
            break;
          }
        }
      }

      if (zb.type === 'flyer') {
        zb.x += vx * dt; zb.z += vz * dt;
        zb.y = zb.baseY + Math.sin(S.elapsed * 6 + zb.ph) * 1.4;
      } else {
        const nx = zb.x + vx * dt, nz = zb.z + vz * dt;
        let blk = null;
        for (let j = 0; j < S.defs.length; j++) {
          const d = S.defs[j];
          if (d.type === 'launchpad' || d.type === 'grinder') continue;
          if (Math.hypot(nx - d.x, nz - d.z) < Math.max(d.hw, d.hd) + zb.r) { blk = d; break; }
        }
        if (blk) {
          if (zb.type === 'leaper' && blk.type === 'wall') {
            if (zb.jumpY <= 0.01 && zb.jumpV <= 0) zb.jumpV = 10.5;
            zb.x = nx; zb.z = nz;
          } else if (zb.type === 'bomber') {
            blk.hp -= zb.dmg; sfx.boom(1.2); S.camShake = Math.max(S.camShake, 0.45); S.bloodVig = Math.max(S.bloodVig, 0.42);
            killZombie(zb, 24, 3); continue;
          } else if (zb.atkCd <= 0) { zb.atkCd = 0.72; blk.hp -= zb.dmg; }
        } else {
          zb.x = nx; zb.z = nz;
        }
        if (zb.jumpY > 0 || zb.jumpV > 0) { zb.jumpY += zb.jumpV * dt; zb.jumpV -= 24 * dt; if (zb.jumpY < 0) { zb.jumpY = 0; zb.jumpV = 0; } }
        zb.y = zb.jumpY;
      }

      zb.rotY = Math.atan2(-vx, -vz);

      // Attack Central Citadel!
      const distCit = Math.hypot(zb.x, zb.z);
      if (distCit < CITADEL_R + zb.r + 1.0) {
        const push = (CITADEL_R + zb.r + 1.0) / Math.max(0.1, distCit);
        zb.x *= push; zb.z *= push;
        if (zb.atkCd <= 0) {
          zb.atkCd = 0.75; S.gateHp -= zb.dmg * 0.42;
          S.camShake = Math.max(S.camShake, 0.16); S.bloodVig = Math.max(S.bloodVig, 0.42);
          if (S.gateHp <= 0) {
            S.gateHp = 0; S.over = true;
            $('go-summary').textContent = `中央堡垒在第 ${S.wave} 波沦陷！累计肢解击杀 ${S.kills.toLocaleString()} 只丧尸！`;
            $('gameover-overlay').classList.remove('hidden');
          }
        }
      }

      // Write matrix to GPU InstancedMesh batch!
      const idx = typeCounts[zb.type];
      if (idx < Z_CAP[zb.type]) {
        const bob = zb.type === 'flyer' || zb.type === 'crawler' ? 0 : Math.abs(Math.sin(S.elapsed * (zb.type === 'sprinter' ? 16 : 10) + zb.ph)) * 0.22;
        dummy.position.set(zb.x, zb.y + bob, zb.z);
        dummy.rotation.set(0, zb.rotY, zb.type === 'crawler' ? 0 : Math.sin(S.elapsed * 9 + zb.ph) * 0.08);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        zInst[zb.type].setMatrixAt(idx, dummy.matrix);
        typeCounts[zb.type] = idx + 1;
      }
    }

    for (const t of ZOMBIE_TYPES) {
      zInst[t].count = typeCounts[t];
      zInst[t].instanceMatrix.needsUpdate = true;
    }

    // 3 Colossal Skyscraper-Tall Titan Bosses (32m / 38m / 44m!)
    for (let i = S.bosses.length - 1; i >= 0; i--) {
      const b = S.bosses[i];
      const dist = Math.max(0.1, Math.hypot(b.x, b.z));
      const dx = -b.x / dist, dz = -b.z / dist;
      if (dist > CITADEL_R + b.r) {
        b.x += dx * b.spd * dt; b.z += dz * b.spd * dt;
        b.stepT += dt * 3.0;
      } else {
        S.gateHp -= b.dmg * dt;
        S.bloodVig = Math.max(S.bloodVig, 0.65);
        if (S.gateHp <= 0) {
          S.gateHp = 0; S.over = true;
          $('go-summary').textContent = `${b.name} 踏平了中央堡垒！累计肢解击杀 ${S.kills.toLocaleString()} 只丧尸！`;
          $('gameover-overlay').classList.remove('hidden');
        }
      }
      b.mesh.position.set(b.x, Math.abs(Math.sin(b.stepT)) * 1.4, b.z);
      b.mesh.rotation.y = Math.atan2(-dx, -dz);

      // Crush defenses underfoot + periodic shockwave ground slam!
      for (const d of S.defs) if (Math.hypot(d.x - b.x, d.z - b.z) < b.r + 3.5) d.hp -= 260 * dt;
      b.slamCd -= dt;
      if (b.slamCd <= 0) {
        b.slamCd = 4.2;
        sfx.boom(1.6); S.camShake = Math.max(S.camShake, 0.85);
        spawnRing(b.x, b.z, b.r * 2.2, 0xc8b49a);
        spawnSmoke(b.x, 3, b.z, 18, false, 2.2);
      }
    }

    // Flying Dismembered Gore Parts -> Bounce, Splash Blood Sea, & Settle PERMANENTLY into 3D Corpse Piles (NEVER DISAPPEAR!)
    const fCounts = {};
    for (const g of GIB_TYPES) fCounts[g] = 0;

    for (let i = S.gibs.length - 1; i >= 0; i--) {
      const g = S.gibs[i]; g.life -= dt;
      g.x += g.vx * dt; g.y += g.vy * dt; g.z += g.vz * dt;
      g.vy -= 36 * dt; g.rx += g.sx * dt; g.rz += g.sz * dt;
      const fl = (S.mapId === 'bridge' && !isOnBridgeDeck(g.x, g.z)) ? -18 : 0.16;
      if (g.y < fl) {
        g.y = fl; g.vy *= -0.32; g.vx *= 0.54; g.vz *= 0.54; g.sx *= 0.5; g.sz *= 0.5; g.bounces++;
        if (g.bounces <= 2 && fl > -1) paintBloodSea(g.x, g.z, 1.8 + Math.random() * 1.4, 2);
        if ((g.bounces >= 2 && Math.abs(g.vy) < 1.5 && fl > -1) || (g.life <= 0 && fl > -1)) {
          addPermanentGib(g.type, g.x, g.z, g.rx, g.ry, g.rz, g.s);
          S.gibs.splice(i, 1); continue;
        }
      }
      if (g.life <= 0) {
        if (fl > -1) addPermanentGib(g.type, g.x, g.z, g.rx, g.ry, g.rz, g.s);
        S.gibs.splice(i, 1); continue;
      }
      const idx = fCounts[g.type];
      if (idx < 360) {
        dummy.position.set(g.x, g.y, g.z); dummy.rotation.set(g.rx, g.ry, g.rz); dummy.scale.setScalar(g.s); dummy.updateMatrix();
        flyGibInst[g.type].setMatrixAt(idx, dummy.matrix);
        fCounts[g.type] = idx + 1;
      }
    }
    for (const g of GIB_TYPES) {
      flyGibInst[g].count = fCounts[g];
      flyGibInst[g].instanceMatrix.needsUpdate = true;
    }

    // Juicy 2,200-Instance 3D Glossy Blood Globs & Spurting Jets (every drop splashes onto the Sea of Blood!)
    let globCount = 0;
    for (let i = S.bloodGlobs.length - 1; i >= 0; i--) {
      const b = S.bloodGlobs[i]; b.life -= dt;
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.vy -= 36 * dt;
      if (b.y <= 0.10) {
        paintBloodSea(b.x, b.z, 0.9 + b.s * 0.95, 1);
        S.bloodLiters += 0.35;
        S.bloodGlobs.splice(i, 1); continue;
      }
      if (b.life <= 0) { S.bloodGlobs.splice(i, 1); continue; }
      if (globCount < BLOOD_GLOB_CAP) {
        dummy.position.set(b.x, b.y, b.z);
        dummy.rotation.set(0, Math.atan2(b.vx, b.vz), 0);
        // Stretch glob along flight velocity for high-pressure arterial jet look!
        dummy.scale.set(b.s * 0.85, b.s * 0.85, b.s * 2.2);
        dummy.updateMatrix();
        bloodGlobInst.setMatrixAt(globCount++, dummy.matrix);
      }
    }
    bloodGlobInst.count = globCount;
    bloodGlobInst.instanceMatrix.needsUpdate = true;

    // Instant juicy crimson "爆浆" pop globes
    for (let i = S.bloodPops.length - 1; i >= 0; i--) {
      const bp = S.bloodPops[i]; bp.life -= dt;
      const p = 1 - Math.max(0, bp.life / bp.maxL);
      bp.mesh.scale.setScalar(bp.maxR * (0.25 + p * 0.95));
      if (bp.life <= 0) { fxGroup.remove(bp.mesh); S.bloodPops.splice(i, 1); }
    }

    // Flush persistent 2048x2048 Sea-of-Blood canvas to GPU smoothly (up to 16Hz)
    bloodFlushTimer -= dt;
    if (bloodTexDirty && bloodFlushTimer <= 0) {
      bloodTex.needsUpdate = true;
      bloodTexDirty = false;
      bloodFlushTimer = 0.06;
    }

    // Smoke & VFX updates
    for (let i = S.smokePuffs.length - 1; i >= 0; i--) {
      const sm = S.smokePuffs[i]; sm.life -= dt;
      sm.mesh.position.x += sm.vx * dt; sm.mesh.position.y += sm.vy * dt; sm.mesh.position.z += sm.vz * dt;
      const p = 1 - Math.max(0, sm.life / sm.maxL);
      sm.mesh.scale.setScalar(sm.maxS * (0.4 + p * 1.4));
      sm.mat.opacity = sm.baseOp * (1 - p);
      if (sm.life <= 0) { fxGroup.remove(sm.mesh); sm.mat.dispose(); S.smokePuffs.splice(i, 1); }
    }
    for (let i = S.fireballs.length - 1; i >= 0; i--) {
      const f = S.fireballs[i]; f.life -= dt; f.mesh.position.y += dt * 4.2;
      const p = 1 - Math.max(0, f.life / f.maxL);
      f.mesh.scale.setScalar(f.maxS * (p < 0.35 ? p / 0.35 : Math.max(0.05, 1 - (p - 0.35) * 1.25)));
      if (f.life <= 0) { fxGroup.remove(f.mesh); S.fireballs.splice(i, 1); }
    }
    for (let i = S.rings.length - 1; i >= 0; i--) {
      const r = S.rings[i]; r.life -= dt;
      const p = 1 - Math.max(0, r.life / r.maxL);
      r.mesh.scale.setScalar(1.8 + p * r.maxR);
      if (r.life <= 0) { fxGroup.remove(r.mesh); S.rings.splice(i, 1); }
    }
    for (let i = S.bolts.length - 1; i >= 0; i--) {
      S.bolts[i].life -= dt;
      if (S.bolts[i].life <= 0) { fxGroup.remove(S.bolts[i].mesh); S.bolts.splice(i, 1); }
    }

    // HUD sync
    const gp = Math.max(0, Math.round((S.gateHp / S.gateMax) * 100));
    $('gate-fill').style.width = gp + '%'; $('gate-hp').textContent = gp + '%';
    $('wave-num').textContent = 'WAVE ' + S.wave;
    $('funds-val').textContent = '$' + Math.floor(S.funds).toLocaleString();
    $('swarm-val').textContent = String(S.zombies.length + S.bosses.length);
    $('kills-val').textContent = S.kills.toLocaleString();
    $('decal-val').textContent = `🩸${Math.floor(S.bloodLiters).toLocaleString()}L · 尸山${S.permCorpseTotal.toLocaleString()}`;
    $('perf-val').textContent = `${fps} FPS`;
    if (S.bosses.length > 0) {
      const b = S.bosses[0];
      $('boss-bar').classList.remove('hidden');
      const bp = Math.max(0, Math.round((b.hp / b.maxHp) * 100));
      $('boss-fill').style.width = bp + '%';
      document.querySelector('#boss-bar .boss-head span').textContent = `☠ ${b.name} (${S.bosses.length}头在场)`;
      $('boss-hp-text').textContent = `${bp}% (${Math.max(0, Math.ceil(b.hp)).toLocaleString()})`;
    } else $('boss-bar').classList.add('hidden');
    for (const k in S.cd) {
      const el = $('cd-' + k);
      if (el && TOOLS[k].cd) el.style.width = Math.min(100, (S.cd[k] / TOOLS[k].cd) * 100) + '%';
    }
  }

  composer.render();
}

// ==================== 8. BOOTSTRAP ====================
assets.loadAll((pct) => {
  $('load-fill').style.width = Math.round(pct * 100) + '%';
  $('load-status').textContent = `加载 12 种雕刻高模丧尸 + 3 头 44m 摩天楼巨型尸王 + 480m 多路口城区... ${Math.round(pct * 100)}%`;
}).then(() => {
  initInstancedMeshes();
  buildMap('city');
  selectTool('grinder');
  $('load-status').textContent = '✅ 2,400+ GPU 实例化尸海 · 12 种丧尸 + 44m 尸神 · 480m 9路口战区已就绪！';
  const btn = $('btn-start');
  btn.disabled = false;
  btn.textContent = '🔥 进入 480m 失陷大都会 · 迎战千尸狂潮';
  requestAnimationFrame(tick);
});
