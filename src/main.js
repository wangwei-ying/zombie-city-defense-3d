import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { AssetLibrary, ZOMBIE_TYPES, GIB_TYPES } from './assets.js';
import { SFX } from './sfx.js';

// ==================== WORLD CONSTANTS: 1,600m x 1,600m (11x LARGER PROCEDURAL WORLD!) ====================
const WORLD_SPAN = 1600;
const WORLD_HALF = 800;
const TERRAIN_SEGS = 160; // 10m per vertex — supports REAL 3D physical blast crater deformation!
const FIRE_GRID = 80;     // 20m per flammable grass cell (80x80 = 6,400 grass wildfire cells!)
const FIRE_CELL = WORLD_SPAN / FIRE_GRID;
const MATCH_SECONDS = 180; // 3-minute timed slaughter championship!

const Z_CAP = {
  walker: 1150, sprinter: 520, crawler: 280, hazmat: 240, riot: 200, boomer: 180,
  spitter: 140, leaper: 180, ram: 110, bomber: 150, flyer: 180, necro: 70,
};
const Z_SPEC = {
  walker:   { hp: 75,  spd: 9.5,  r: 0.7,  rw: 10, y: 0 },
  sprinter: { hp: 60,  spd: 17.5, r: 0.65, rw: 14, y: 0 },
  crawler:  { hp: 50,  spd: 5.8,  r: 0.65, rw: 12, y: 0 },
  hazmat:   { hp: 150, spd: 8.8,  r: 0.75, rw: 18, y: 0 },
  riot:     { hp: 320, spd: 7.5,  r: 0.9,  rw: 28, y: 0 },
  boomer:   { hp: 120, spd: 7.0,  r: 1.1,  rw: 25, y: 0 },
  spitter:  { hp: 85,  spd: 9.0,  r: 0.7,  rw: 24, y: 0 },
  leaper:   { hp: 110, spd: 14.5, r: 0.8,  rw: 26, y: 0 },
  ram:      { hp: 620, spd: 6.5,  r: 1.8,  rw: 65, y: 0 },
  bomber:   { hp: 85,  spd: 14.0, r: 0.8,  rw: 32, y: 0 },
  flyer:    { hp: 85,  spd: 15.5, r: 1.1,  rw: 26, y: 14 },
  necro:    { hp: 280, spd: 6.8,  r: 0.95, rw: 55, y: 0 },
};
const BOSS_CATALOG = [
  { key: 'boss_butcher',  name: '32m 缝合屠夫巨兽', hp: 18000, spd: 6.5, r: 10.5, rw: 900 },
  { key: 'boss_behemoth', name: '38m 骨刺巨兽',     hp: 24000, spd: 7.2, r: 12.0, rw: 1200 },
  { key: 'boss_colossus', name: '44m 四臂末日尸神', hp: 34000, spd: 5.8, r: 14.5, rw: 1800 },
];

// ==================== STARTER SQUADS & ROGUELIKE CARD POOL ====================
const STARTER_CARDS = [
  { id: 'start_tank', icon: '🚜', tag: '重装装甲师', name: 'M1A2 坦克连 (×3)', desc: '空降 3 辆全自动 M1A2 坦克！自动冲锋碾压尸潮、120mm 榴弹炸塌大楼并在地面轰出真 3D 弹坑！', unit: 'tank', count: 3 },
  { id: 'start_cult', icon: '⚔️', tag: '东方修仙宗门', name: '蜀山御剑剑仙 (×3)', desc: '派出 3 名御剑飞空修仙者！高速穿梭 1600m 尸海，自动降下万剑归宗 + 紫霄天雷 + 焚林天火！', unit: 'cultivator', count: 3 },
  { id: 'start_flam', icon: '🔥', tag: '炼狱焦土纵火团', name: '凝固汽油喷火车 (×3)', desc: '派出 3 辆重装纵火战车！所到之处瞬间点燃 1600m 草原与森林，物理蔓延千里野火活活烧烤数千丧尸！', unit: 'flamer', count: 3 },
  { id: 'start_jet',  icon: '✈️', tag: '战略空军中队', name: 'F-22 轰炸编队 (×3)', desc: '3 架隐身战机全图自动扫描最密集尸堆，俯冲地毯式投掷巡航导弹夷平城镇与林海！', unit: 'jet', count: 3 },
  { id: 'start_kaiju', icon: '🤖', tag: '猎人巨兽计划', name: '22m 机甲巨兽 (×2)', desc: '空投 2 台 22 米重装军事巨兽！一脚踩碎百尸、撞塌高楼，并持续喷射毁灭原子吐息！', unit: 'kaiju', count: 2 },
  { id: 'start_nuke', icon: '☢️', tag: '末日核打击部', name: '坦克×2 + 轨道核卫星', desc: '2 辆坦克先遣开路 + 激活轨道核打击卫星，自动锁定全图最大尸海定时降下 100m 战术核弹！', unit: 'nuke_combo', count: 1 },
];

const ROGUE_CARDS = [
  // Unit reinforcement cards
  { id: 'add_tank',  rarity: 'rare',   icon: '🚜', tag: '增援卡牌', name: '增派 M1A2 坦克 ×2', desc: '空投 2 辆全自动 M1A2 坦克加入冲锋，碾碎森林与尸海并狂轰高楼！', apply: () => { spawnUnit('tank', 2); } },
  { id: 'add_cult',  rarity: 'epic',   icon: '⚔️', tag: '增援卡牌', name: '召唤御剑剑仙 ×2', desc: '2 名蜀山剑仙御剑降临，自动索敌释放万剑归宗与紫霄天雷！', apply: () => { spawnUnit('cultivator', 2); } },
  { id: 'add_jet',   rarity: 'epic',   icon: '✈️', tag: '增援卡牌', name: '增派 F-22 轰炸机 ×2', desc: '2 架隐身轰炸机升空巡航，自动对最大尸堆实施地毯式导弹洗地！', apply: () => { spawnUnit('jet', 2); } },
  { id: 'add_flam',  rarity: 'rare',   icon: '🔥', tag: '纵火增援', name: '增派炼狱喷火车 ×2', desc: '2 辆凝固汽油喷火战车高速冲锋，瞬间点燃大片草原与森林！', apply: () => { spawnUnit('flamer', 2); } },
  { id: 'add_kaiju', rarity: 'legend', icon: '🤖', tag: '传说巨兽', name: '空投 22m 机甲巨兽 ×1', desc: '空投 1 台 22 米巨兽踏平废墟大楼，追杀 44m 尸神并喷射原子吐息！', apply: () => { spawnUnit('kaiju', 1); } },
  { id: 'add_nuke',  rarity: 'legend', icon: '☢️', tag: '传说卫星', name: '轨道核打击卫星 +1', desc: '新增一颗自动核打击卫星，定时锁定全图最密尸群降下巨型核爆！', apply: () => { S.upg.nukeSats++; feed('☢️ 新增一颗自动轨道核打击卫星！', 'danger'); } },
  // Roguelike synergy mutations
  { id: 'u_twin',    rarity: 'epic',   icon: '💥', tag: '肉鸽质变', name: '双联重炮 + 爆破扩张', desc: '所有坦克双联齐射、爆炸半径 +35%、地形 3D 弹坑更深，拆楼效率翻倍！', apply: () => { S.upg.tankMulti++; S.upg.blastMul *= 1.32; } },
  { id: 'u_sword',   rarity: 'epic',   icon: '🌩️', tag: '剑道飞升', name: '万剑归宗 · 九霄天火', desc: '剑仙飞剑雨数量 +60% 且剑气附带焚天烈火，所过之处森林草原全燃！', apply: () => { S.upg.swordPow *= 1.55; S.upg.fireSpread *= 1.3; } },
  { id: 'u_napalm',  rarity: 'rare',   icon: '🌋', tag: '野火质变', name: '凝固汽油 · 烈风野火', desc: '草地与森林火焰蔓延速度 ×2.0、灼烧伤害 ×2.5，整张地图化为炼狱火海！', apply: () => { S.upg.fireSpread *= 1.9; S.upg.fireDmg *= 2.4; } },
  { id: 'u_cluster', rarity: 'epic',   icon: '🚀', tag: '空军质变', name: '战机集束燃烧弹舱', desc: 'F-22 每次俯冲投弹量 +60%，炸出漫天血雨并大面积引燃草地建筑！', apply: () => { S.upg.jetBombs += 5; S.upg.blastMul *= 1.15; } },
  { id: 'u_haste',   rarity: 'rare',   icon: '⚡', tag: '全军超频', name: '全军狂暴超频引擎', desc: '所有自动单位开火频率 +35%、移动与巡航速度 +25%！', apply: () => { S.upg.fireRate *= 1.35; S.upg.unitSpd *= 1.25; } },
  { id: 'u_chain',   rarity: 'legend', icon: '🩸', tag: '血腥质变', name: '爆浆血瘟连环引爆', desc: '丧尸被击杀时 38% 概率剧烈爆浆自爆，连环炸死周围尸群并狂喷血海！', apply: () => { S.upg.bloodChain = Math.min(0.85, S.upg.bloodChain + 0.38); } },
  { id: 'u_nukecd',  rarity: 'legend', icon: '☄️', tag: '核平加速', name: '热核装填超频 + 免费核打击', desc: '立刻降下 1 发战术核弹洗地，且所有轨道核卫星装填速度 +45%！', apply: () => { S.upg.nukeCdMul *= 0.65; launchAutoNuke(); } },
];

const RIVALS_BASE = [
  { name: '☠ 核平狂魔·老王', rate: 26.5 },
  { name: '⚔️ 蜀山大剑宗',   rate: 21.0 },
  { name: '🚜 钢铁洪流装甲师', rate: 17.5 },
  { name: '🔥 千里焦土纵火犯', rate: 14.5 },
  { name: '✈️ 隐身幽灵空军', rate: 11.8 },
  { name: '🤖 太平洋机甲团', rate: 9.0 },
  { name: '🧟 末日新人指挥官', rate: 6.2 },
];

const $ = (id) => document.getElementById(id);

// ==================== 1. GRITTY DAYLIGHT REALISTIC RENDERER ====================
const canvas = $('gl-canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.04;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x6b7782);
scene.fog = new THREE.FogExp2(0x64707a, 0.00082);

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.06).texture;

const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 1.0, 2200);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.16, 0.25, 1.85);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());

const hemi = new THREE.HemisphereLight(0xb8cde0, 0x3f3a32, 1.08);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xfff1d8, 2.5);
sun.position.set(-160, 220, 120);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.near = 25;
sun.shadow.camera.far = 750;
sun.shadow.camera.left = -220;
sun.shadow.camera.right = 220;
sun.shadow.camera.top = 220;
sun.shadow.camera.bottom = -220;
sun.shadow.bias = -0.0006;
scene.add(sun);
scene.add(sun.target);

const flashLight = new THREE.PointLight(0xff842c, 0, 160, 1.5);
flashLight.position.set(0, -50, 0);
scene.add(flashLight);

const worldGroup = new THREE.Group();
const entityGroup = new THREE.Group();
const fxGroup = new THREE.Group();
const instGroup = new THREE.Group();
scene.add(worldGroup, instGroup, entityGroup, fxGroup);

const sphereGeo = new THREE.SphereGeometry(1, 10, 8);
const boxGeo = new THREE.BoxGeometry(1, 1, 1);
const ringGeo = new THREE.RingGeometry(0.88, 1.0, 36);
ringGeo.rotateX(-Math.PI / 2);
const swordGeo = new THREE.BoxGeometry(0.36, 5.4, 0.18);

const assets = new AssetLibrary();
const sfx = new SFX();

// ==================== 2. 1,600m PROCEDURAL DEFORMABLE TERRAIN + 2048px BLOOD/ASH CANVAS ====================
let mapSeed = Math.floor(Math.random() * 99999);
let terrainGeo = null;
let terrainMesh = null;
let terrainBaseH = new Float32Array((TERRAIN_SEGS + 1) * (TERRAIN_SEGS + 1));
let terrainCrater = new Float32Array((TERRAIN_SEGS + 1) * (TERRAIN_SEGS + 1));
let terrainGeoDirty = false;
let terrainNormTimer = 0;

// 2048x2048 Persistent World Surface Texture (Grasslands + Roads + Charred Wildfire Ash + NEVER-DRYING Sea of Blood!)
const SURF_TEX = 2048;
const surfCanvas = document.createElement('canvas');
surfCanvas.width = SURF_TEX; surfCanvas.height = SURF_TEX;
const surfCtx = surfCanvas.getContext('2d');
const surfTex = new THREE.CanvasTexture(surfCanvas);
surfTex.colorSpace = THREE.SRGBColorSpace;
surfTex.anisotropy = 8;
let surfDirty = false;
let surfFlushTimer = 0;

function seededRand(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}

function calcProceduralH(x, z, seed) {
  // Flat along main cross-highways (|x|<26 or |z|<26), smooth hills & valleys elsewhere!
  const roadBlend = Math.min(1, Math.max(0, (Math.min(Math.abs(x), Math.abs(z)) - 22) / 36));
  const ph1 = (seed % 97) * 0.13, ph2 = (seed % 53) * 0.21;
  const h1 = Math.sin(x * 0.0055 + ph1) * Math.cos(z * 0.0052 - ph2) * 14.0;
  const h2 = Math.sin((x + z) * 0.009 + ph2) * 6.5;
  const h3 = Math.cos(x * 0.017 - z * 0.014 + ph1) * 2.5;
  return Math.max(0, (h1 + h2 + h3 + 8.0) * roadBlend);
}

function getTerrainH(x, z) {
  const gx = ((x + WORLD_HALF) / WORLD_SPAN) * TERRAIN_SEGS;
  const gz = ((z + WORLD_HALF) / WORLD_SPAN) * TERRAIN_SEGS;
  const ix = Math.max(0, Math.min(TERRAIN_SEGS - 1, Math.floor(gx)));
  const iz = Math.max(0, Math.min(TERRAIN_SEGS - 1, Math.floor(gz)));
  const fx = gx - ix, fz = gz - iz;
  const stride = TERRAIN_SEGS + 1;
  const i00 = iz * stride + ix;
  const h00 = terrainBaseH[i00] + terrainCrater[i00];
  const h10 = terrainBaseH[i00 + 1] + terrainCrater[i00 + 1];
  const h01 = terrainBaseH[i00 + stride] + terrainCrater[i00 + stride];
  const h11 = terrainBaseH[i00 + stride + 1] + terrainCrater[i00 + stride + 1];
  return (h00 * (1 - fx) + h10 * fx) * (1 - fz) + (h01 * (1 - fx) + h11 * fx) * fz;
}

function paintSurface(wx, wz, worldRadius, kind = 'blood', splashes = 3) {
  const u = (wx + WORLD_HALF) / WORLD_SPAN;
  const v = (wz + WORLD_HALF) / WORLD_SPAN;
  if (u < 0 || u > 1 || v < 0 || v > 1) return;
  const cx = u * SURF_TEX, cy = v * SURF_TEX;
  const pxR = Math.max(3, (worldRadius / WORLD_SPAN) * SURF_TEX);

  if (kind === 'blood') {
    const grad = surfCtx.createRadialGradient(cx, cy, pxR * 0.1, cx, cy, pxR);
    grad.addColorStop(0.0, 'rgba(72, 2, 5, 0.94)');
    grad.addColorStop(0.55, 'rgba(132, 6, 10, 0.84)');
    grad.addColorStop(0.88, 'rgba(155, 10, 14, 0.45)');
    grad.addColorStop(1.0, 'rgba(110, 4, 8, 0.0)');
    surfCtx.fillStyle = grad;
    surfCtx.beginPath(); surfCtx.arc(cx, cy, pxR, 0, Math.PI * 2); surfCtx.fill();
    for (let i = 0; i < splashes; i++) {
      const a = Math.random() * Math.PI * 2, d = pxR * (0.35 + Math.random() * 0.95), r = pxR * (0.15 + Math.random() * 0.35);
      surfCtx.fillStyle = i % 2 === 0 ? 'rgba(105, 4, 8, 0.82)' : 'rgba(148, 8, 12, 0.70)';
      surfCtx.beginPath(); surfCtx.ellipse(cx + Math.cos(a) * d, cy + Math.sin(a) * d, r * 1.4, r * 0.72, a, 0, Math.PI * 2); surfCtx.fill();
    }
  } else {
    // Charred black wildfire ash / blast crater soot!
    const grad = surfCtx.createRadialGradient(cx, cy, pxR * 0.15, cx, cy, pxR);
    grad.addColorStop(0.0, 'rgba(20, 18, 17, 0.92)');
    grad.addColorStop(0.65, 'rgba(34, 30, 26, 0.72)');
    grad.addColorStop(1.0, 'rgba(34, 30, 26, 0.0)');
    surfCtx.fillStyle = grad;
    surfCtx.beginPath(); surfCtx.arc(cx, cy, pxR, 0, Math.PI * 2); surfCtx.fill();
  }
  surfDirty = true;
}

function deformTerrainCrater(wx, wz, rad, depth) {
  if (!terrainGeo) return;
  const pos = terrainGeo.attributes.position;
  const stride = TERRAIN_SEGS + 1;
  const minX = Math.max(0, Math.floor(((wx - rad * 1.3 + WORLD_HALF) / WORLD_SPAN) * TERRAIN_SEGS));
  const maxX = Math.min(TERRAIN_SEGS, Math.ceil(((wx + rad * 1.3 + WORLD_HALF) / WORLD_SPAN) * TERRAIN_SEGS));
  const minZ = Math.max(0, Math.floor(((wz - rad * 1.3 + WORLD_HALF) / WORLD_SPAN) * TERRAIN_SEGS));
  const maxZ = Math.min(TERRAIN_SEGS, Math.ceil(((wz + rad * 1.3 + WORLD_HALF) / WORLD_SPAN) * TERRAIN_SEGS));

  for (let iz = minZ; iz <= maxZ; iz++) {
    const vz = (iz / TERRAIN_SEGS) * WORLD_SPAN - WORLD_HALF;
    for (let ix = minX; ix <= maxX; ix++) {
      const vx = (ix / TERRAIN_SEGS) * WORLD_SPAN - WORLD_HALF;
      const d = Math.hypot(vx - wx, vz - wz);
      if (d < rad * 1.25) {
        const idx = iz * stride + ix;
        const n = d / rad;
        const delta = n < 1.0 ? -depth * Math.cos(n * Math.PI * 0.5) : depth * 0.22 * (1.25 - n) * 4.0;
        terrainCrater[idx] = Math.max(-18.0, terrainCrater[idx] + delta);
        pos.setY(idx, terrainBaseH[idx] + terrainCrater[idx]);
      }
    }
  }
  terrainGeoDirty = true;
  paintSurface(wx, wz, rad * 1.25, 'char', 0);
}

// ==================== 3. FLAMMABLE GRASS WILDFIRE CELLULAR PHYSICS (80x80 GRID!) ====================
// state: 0=flammable grass, 1=burning, 2=charred, 3=non-flammable road/concrete
const fireState = new Uint8Array(FIRE_GRID * FIRE_GRID);
const fireFuel = new Float32Array(FIRE_GRID * FIRE_GRID);
let activeFireCells = [];
let windX = 0.7, windZ = 0.4;

function worldToFireCell(wx, wz) {
  const cx = Math.floor((wx + WORLD_HALF) / FIRE_CELL);
  const cz = Math.floor((wz + WORLD_HALF) / FIRE_CELL);
  if (cx < 0 || cx >= FIRE_GRID || cz < 0 || cz >= FIRE_GRID) return -1;
  return cz * FIRE_GRID + cx;
}

function igniteGrass(wx, wz, radius = 18) {
  const steps = Math.max(1, Math.ceil(radius / FIRE_CELL));
  const c0x = Math.floor((wx + WORLD_HALF) / FIRE_CELL);
  const c0z = Math.floor((wz + WORLD_HALF) / FIRE_CELL);
  for (let dz = -steps; dz <= steps; dz++) {
    for (let dx = -steps; dx <= steps; dx++) {
      const cx = c0x + dx, cz = c0z + dz;
      if (cx < 0 || cx >= FIRE_GRID || cz < 0 || cz >= FIRE_GRID) continue;
      if (Math.hypot(dx * FIRE_CELL, dz * FIRE_CELL) > radius + 8) continue;
      const idx = cz * FIRE_GRID + cx;
      if (fireState[idx] === 0 && activeFireCells.length < 480) {
        fireState[idx] = 1;
        fireFuel[idx] = 6.0 + Math.random() * 4.0;
        activeFireCells.push({ idx, cx, cz, spreadT: 0.4 + Math.random() * 0.5 });
      }
    }
  }
}

// ==================== 4. SPATIAL CHUNKED STREAMING (300,000+ PERMANENT CORPSES -> FRUSTUM-CULLED GPU VIEWPORT!) ====================
const zInst = {};
const flyGibInst = {};
const permGibInst = {};
let corpseBodyInst = null;
let bloodGlobInst = null;
let pineInst = null, oakInst = null, grassInst = null, fireConeInst = null, rubbleInst = null;

// Unlimited-feel 300,000+ permanent world storage in 16x16 (100m x 100m) spatial chunks (~19MB RAM max),
// dynamically streamed into lightweight GPU viewport budgets ONLY for chunks inside the camera frustum!
const STREAM_GRID = 16;
const STREAM_CELL = WORLD_SPAN / STREAM_GRID;
const MAX_WORLD_CORPSES = 300000;
const VIS_BODY_BUDGET = 3600;     // Max fallen whole corpses rendered on GPU per frame (in camera view)
const VIS_GIB_BUDGET = 1200;      // Max severed limbs per gib type (x4 = 4,800) rendered on GPU per frame
const BLOOD_GLOB_CAP = 2200;
const TREE_CAP = 420, GRASS_CAP = 2600, FIRE_VIS_CAP = 650, RUBBLE_CAP = 360;

const dummy = new THREE.Object3D();
const pileHeightMap = new Map();
const camFrustum = new THREE.Frustum();
const camProjView = new THREE.Matrix4();
const tmpSphere = new THREE.Sphere(new THREE.Vector3(), 4.5);

let corpseChunks = [];
let streamDirty = false;
let streamTimer = 0;
let lastStreamCam = { x: 1e9, z: 1e9, yaw: 1e9, pitch: 1e9, dist: 1e9 };

function resetCorpseChunks() {
  corpseChunks = [];
  for (let cz = 0; cz < STREAM_GRID; cz++) {
    const z0 = cz * STREAM_CELL - WORLD_HALF;
    for (let cx = 0; cx < STREAM_GRID; cx++) {
      const x0 = cx * STREAM_CELL - WORLD_HALF;
      const gibs = {};
      for (const g of GIB_TYPES) gibs[g] = { data: null, count: 0, cap: 0 };
      corpseChunks.push({
        cx, cz, midX: x0 + STREAM_CELL * 0.5, midZ: z0 + STREAM_CELL * 0.5,
        box: new THREE.Box3(new THREE.Vector3(x0, -25, z0), new THREE.Vector3(x0 + STREAM_CELL, 55, z0 + STREAM_CELL)),
        total: 0,
        body: { data: null, count: 0, cap: 0 },
        gibs,
      });
    }
  }
  streamDirty = true;
}

function getStreamChunk(wx, wz) {
  const cx = Math.max(0, Math.min(STREAM_GRID - 1, Math.floor((wx + WORLD_HALF) / STREAM_CELL)));
  const cz = Math.max(0, Math.min(STREAM_GRID - 1, Math.floor((wz + WORLD_HALF) / STREAM_CELL)));
  return corpseChunks[cz * STREAM_GRID + cx];
}

function pushBucketMat(bucket, matElements) {
  if (bucket.count >= bucket.cap) {
    const nextCap = bucket.cap === 0 ? 64 : bucket.cap * 2;
    const next = new Float32Array(nextCap * 16);
    if (bucket.data) next.set(bucket.data);
    bucket.data = next;
    bucket.cap = nextCap;
  }
  bucket.data.set(matElements, bucket.count * 16);
  bucket.count++;
}

function getPileY(x, z) {
  const k = ((x / 3.0) | 0) + ',' + ((z / 3.0) | 0);
  const h = pileHeightMap.get(k) || 0;
  pileHeightMap.set(k, Math.min(4.8, h + 0.11));
  return getTerrainH(x, z) + h;
}

function addPermanentGib(type, x, z, rx, ry, rz, s) {
  if (S.permCorpses >= MAX_WORLD_CORPSES) return;
  const ch = getStreamChunk(x, z);
  if (!ch || !ch.gibs[type]) return;
  dummy.position.set(x, getPileY(x, z) + 0.16, z);
  dummy.rotation.set(rx, ry, rz);
  dummy.scale.setScalar(s);
  dummy.updateMatrix();
  pushBucketMat(ch.gibs[type], dummy.matrix.elements);
  ch.total++;
  S.permCorpses++;
  streamDirty = true;
}

function addPermanentCorpseBody(x, z, rotY) {
  if (S.permCorpses >= MAX_WORLD_CORPSES) return;
  const ch = getStreamChunk(x, z);
  if (!ch) return;
  const faceDown = Math.random() < 0.5;
  dummy.position.set(x, getPileY(x, z) + 0.24, z);
  dummy.rotation.set(faceDown ? Math.PI * 0.48 : -Math.PI * 0.48, rotY + (Math.random() - 0.5) * 1.4, (Math.random() - 0.5) * 0.35);
  dummy.scale.set(1.0, 0.88, 1.0);
  dummy.updateMatrix();
  pushBucketMat(ch.body, dummy.matrix.elements);
  ch.total++;
  S.permCorpses++;
  streamDirty = true;
}

function fillInstFromVisibleChunks(instMesh, budget, visChunks, getBucket) {
  let totalAvail = 0;
  for (let i = 0; i < visChunks.length; i++) totalAvail += getBucket(visChunks[i].ch).count;
  if (totalAvail === 0) {
    if (instMesh.count !== 0) { instMesh.count = 0; instMesh.instanceMatrix.needsUpdate = true; }
    return 0;
  }

  const dst = instMesh.instanceMatrix.array;
  let written = 0;

  if (totalAvail <= budget) {
    // FAST PATH: Bulk native Float32Array.set() memcpy — 100% of every corpse in view rendered in <0.1ms!
    for (let i = 0; i < visChunks.length; i++) {
      const b = getBucket(visChunks[i].ch);
      if (b.count === 0) continue;
      dst.set(b.data.subarray(0, b.count * 16), written * 16);
      written += b.count;
    }
  } else {
    // HIGH-ALTITUDE / DENSE BATTLEFIELD LOD STRIDE PATH:
    // Closest chunks get full detail; farther chunks stride evenly so entire visible battlefield stays carpeted!
    const nearLimit = Math.floor(budget * 0.45);
    let idx = 0;
    for (; idx < visChunks.length && idx < 3 && written < nearLimit; idx++) {
      const b = getBucket(visChunks[idx].ch);
      if (b.count === 0) continue;
      const take = Math.min(b.count, nearLimit - written);
      if (take === b.count) {
        dst.set(b.data.subarray(0, b.count * 16), written * 16);
        written += b.count;
      } else {
        const st = b.count / take;
        for (let k = 0; k < take; k++) {
          const srcOff = Math.floor(k * st) * 16;
          dst.set(b.data.subarray(srcOff, srcOff + 16), written * 16);
          written++;
        }
      }
    }
    let remAvail = 0;
    for (let j = idx; j < visChunks.length; j++) remAvail += getBucket(visChunks[j].ch).count;
    const remBudget = budget - written;
    if (remAvail > 0 && remBudget > 0) {
      const stride = Math.max(1, remAvail / remBudget);
      let acc = 0;
      for (let j = idx; j < visChunks.length && written < budget; j++) {
        const b = getBucket(visChunks[j].ch);
        if (b.count === 0) continue;
        while (acc < b.count && written < budget) {
          const srcOff = Math.floor(acc) * 16;
          dst.set(b.data.subarray(srcOff, srcOff + 16), written * 16);
          written++;
          acc += stride;
        }
        acc -= b.count;
      }
    }
  }

  instMesh.count = written;
  instMesh.instanceMatrix.needsUpdate = true;
  return written;
}

function streamCorpsesInView() {
  if (!corpseBodyInst || corpseChunks.length === 0) return;
  const viewRange = Math.max(290, S.camDist * 2.5 + 150);
  const viewRangeSq = viewRange * viewRange;
  const visChunks = [];

  for (let i = 0; i < corpseChunks.length; i++) {
    const ch = corpseChunks[i];
    if (ch.total === 0) continue;
    const dx = ch.midX - S.camTx, dz = ch.midZ - S.camTz;
    const dSq = dx * dx + dz * dz;
    if (dSq > viewRangeSq) continue;
    if (!camFrustum.intersectsBox(ch.box)) continue;
    visChunks.push({ ch, dSq });
  }
  visChunks.sort((a, b) => a.dSq - b.dSq);

  let rendered = fillInstFromVisibleChunks(corpseBodyInst, VIS_BODY_BUDGET, visChunks, (c) => c.body);
  for (const g of GIB_TYPES) {
    rendered += fillInstFromVisibleChunks(permGibInst[g], VIS_GIB_BUDGET, visChunks, (c) => c.gibs[g]);
  }
  S.renderedCorpses = rendered;
  streamDirty = false;
}

function updateCameraFrustum() {
  camera.updateMatrixWorld();
  camProjView.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  camFrustum.setFromProjectionMatrix(camProjView);
}

function initInstancedMeshes() {
  resetCorpseChunks();
  for (const t of ZOMBIE_TYPES) {
    const im = new THREE.InstancedMesh(assets.instGeos['z_' + t], assets.mats.instancedZombie, Z_CAP[t]);
    im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false; im.count = 0;
    instGroup.add(im);
    zInst[t] = im;
  }
  for (const g of GIB_TYPES) {
    const fly = new THREE.InstancedMesh(assets.instGeos[g], assets.mats.instancedGib, 360);
    fly.frustumCulled = false; fly.count = 0; instGroup.add(fly); flyGibInst[g] = fly;

    const perm = new THREE.InstancedMesh(assets.instGeos[g], assets.mats.instancedGib, VIS_GIB_BUDGET);
    perm.receiveShadow = true; perm.frustumCulled = false; perm.count = 0; instGroup.add(perm);
    permGibInst[g] = perm;
  }

  const corpseMat = assets.mats.instancedZombie.clone();
  corpseMat.color = new THREE.Color(0x6e282c); corpseMat.roughness = 0.24;
  corpseBodyInst = new THREE.InstancedMesh(assets.instGeos.z_walker, corpseMat, VIS_BODY_BUDGET);
  corpseBodyInst.receiveShadow = true; corpseBodyInst.frustumCulled = false; corpseBodyInst.count = 0;
  instGroup.add(corpseBodyInst);

  bloodGlobInst = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.28, 7, 5),
    new THREE.MeshStandardMaterial({ color: 0x8c0408, roughness: 0.06, metalness: 0.12, envMapIntensity: 1.6 }),
    BLOOD_GLOB_CAP
  );
  bloodGlobInst.frustumCulled = false; bloodGlobInst.count = 0; instGroup.add(bloodGlobInst);

  pineInst = new THREE.InstancedMesh(assets.instGeos.tree_pine, assets.mats.instancedNature, TREE_CAP);
  pineInst.castShadow = true; pineInst.receiveShadow = true; pineInst.frustumCulled = false; pineInst.count = 0;
  instGroup.add(pineInst);

  oakInst = new THREE.InstancedMesh(assets.instGeos.tree_oak, assets.mats.instancedNature, TREE_CAP);
  oakInst.castShadow = true; oakInst.receiveShadow = true; oakInst.frustumCulled = false; oakInst.count = 0;
  instGroup.add(oakInst);

  grassInst = new THREE.InstancedMesh(assets.instGeos.grass_tuft, assets.mats.instancedNature, GRASS_CAP);
  grassInst.receiveShadow = true; grassInst.frustumCulled = false; grassInst.count = 0;
  instGroup.add(grassInst);

  // Wildfire roaring 3D flame plumes
  const fGeo = new THREE.ConeGeometry(2.6, 8.5, 6);
  fGeo.translate(0, 4.25, 0);
  fireConeInst = new THREE.InstancedMesh(
    fGeo,
    new THREE.MeshBasicMaterial({ color: 0xff5a12, transparent: true, opacity: 0.85, depthWrite: false }),
    FIRE_VIS_CAP
  );
  fireConeInst.frustumCulled = false; fireConeInst.count = 0; instGroup.add(fireConeInst);

  // Flying concrete rubble chunks from collapsing skyscrapers!
  rubbleInst = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1.6, 1.2, 1.4),
    assets.mats.concrete,
    RUBBLE_CAP
  );
  rubbleInst.castShadow = true; rubbleInst.frustumCulled = false; rubbleInst.count = 0;
  instGroup.add(rubbleInst);
}

// ==================== 5. GAME STATE & SPATIAL HASH ====================
const S = {
  running: false, paused: false, finished: false, timeLeft: MATCH_SECONDS, elapsed: 0, simSpeed: 1,
  kills: 0, funds: 150, draftCost: 350, level: 1, xp: 0, xpNext: 120,
  bloodLiters: 0, permCorpses: 0, renderedCorpses: 0, destroyedBlds: 0, destroyedTrees: 0,
  combo: 0, comboT: 0, nukeFlash: 0, bloodVig: 0, flashLife: 0,
  camTx: 0, camTz: 0, camYaw: 0.55, camPitch: 0.68, camDist: 165, camShake: 0,
  followIdx: -1, rightDrag: false, lastM: { x: 0, y: 0 }, keys: new Set(),
  upg: { tankMulti: 1, blastMul: 1.0, swordPow: 1.0, fireSpread: 1.0, fireDmg: 1.0, jetBombs: 8, fireRate: 1.0, unitSpd: 1.0, bloodChain: 0.0, nukeSats: 0, nukeCdMul: 1.0, nukeTimer: 5.0 },
  rivals: [],
  units: [], zombies: [], bosses: [], buildings: [], trees: [], grassTufts: [], fuelTanks: [],
  shells: [], missiles: [], rains: [], nukes: [], mushrooms: [], fireballs: [], rings: [], bolts: [],
  smokePuffs: [], bloodGlobs: [], bloodPops: [], gibs: [], rubble: [],
};

const CELL = 20;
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

function findDensestTarget(fromX, fromZ, maxDist = 1600) {
  // Sample 16 random live zombies or bosses and pick the cluster with highest nearby density!
  let bestX = (Math.random() - 0.5) * 600, bestZ = (Math.random() - 0.5) * 600, bestScore = -1;
  for (const b of S.bosses) {
    const d = Math.hypot(b.x - fromX, b.z - fromZ);
    if (d < maxDist) {
      const sc = 40 - d * 0.03;
      if (sc > bestScore) { bestScore = sc; bestX = b.x; bestZ = b.z; }
    }
  }
  const n = S.zombies.length;
  for (let k = 0; k < Math.min(18, n); k++) {
    const zb = S.zombies[(Math.random() * n) | 0];
    if (!zb || zb.dead) continue;
    const d = Math.hypot(zb.x - fromX, zb.z - fromZ);
    if (d > maxDist) continue;
    const cellArr = zGrid.get(((zb.x / CELL) | 0) + ',' + ((zb.z / CELL) | 0));
    const density = cellArr ? cellArr.length : 1;
    const sc = density * 2.2 - d * 0.045;
    if (sc > bestScore) { bestScore = sc; bestX = zb.x; bestZ = zb.z; }
  }
  return { x: bestX, z: bestZ };
}

function feed(txt, cls = '') {
  const d = document.createElement('div');
  d.className = 'feed-msg ' + cls;
  d.textContent = txt;
  $('feed-list').prepend(d);
  while ($('feed-list').children.length > 4) $('feed-list').removeChild($('feed-list').lastChild);
}

let popT = null;
function addKills(n) {
  if (n <= 0) return;
  S.kills += n; S.xp += n; S.combo += n; S.comboT = 3.5;
  $('combo-box').classList.remove('hidden');
  $('combo-num').textContent = 'x' + S.combo;
  $('combo-num').classList.add('pop');
  clearTimeout(popT); popT = setTimeout(() => $('combo-num').classList.remove('pop'), 85);
  $('combo-rank').textContent = S.combo >= 1500 ? '☢️ WORLD ENDER!!' : S.combo >= 600 ? '🩸 EXTINCTION!!' : S.combo >= 200 ? '🔥 MASSACRE!!' : 'SLAUGHTER';

  if (S.xp >= S.xpNext && !S.paused && !S.finished) {
    S.xp -= S.xpNext;
    S.level++;
    S.xpNext = Math.floor(120 + S.level * 95 + S.level * S.level * 12);
    openRoguelikeDraft(`🎉 军团升级 LV.${S.level}！三选一肉鸽强化 [按 1 / 2 / 3]`);
  }
}

function triggerFlash(x, y, z, hex, intensity = 38, dur = 0.22) {
  flashLight.position.set(x, y, z); flashLight.color.setHex(hex); flashLight.intensity = intensity;
  S.flashLife = Math.max(S.flashLife, dur);
}

// ==================== 6. PROCEDURAL 1,600m WORLD GENERATION (TERRAIN + TOWNS + FORESTS + GRASS + 3,000 ZOMBIES) ====================
function clearGroup(g) { while (g.children.length) g.remove(g.children[0]); }

function generateRandomWorld(seed) {
  mapSeed = seed;
  const rnd = seededRand(seed);
  windX = (rnd() - 0.5) * 1.4;
  windZ = (rnd() - 0.5) * 1.4;
  if (Math.hypot(windX, windZ) < 0.3) { windX = 0.8; windZ = 0.4; }

  clearGroup(worldGroup); clearGroup(entityGroup); clearGroup(fxGroup);
  S.units = []; S.zombies = []; S.bosses = []; S.buildings = []; S.trees = []; S.grassTufts = []; S.fuelTanks = [];
  S.shells = []; S.missiles = []; S.rains = []; S.nukes = []; S.mushrooms = []; S.fireballs = []; S.rings = [];
  S.bolts = []; S.smokePuffs = []; S.bloodGlobs = []; S.bloodPops = []; S.gibs = []; S.rubble = [];
  activeFireCells = []; pileHeightMap.clear();
  resetCorpseChunks();
  S.permCorpses = 0; S.renderedCorpses = 0;
  for (const t of ZOMBIE_TYPES) zInst[t].count = 0;
  for (const g of GIB_TYPES) { flyGibInst[g].count = 0; permGibInst[g].count = 0; }
  corpseBodyInst.count = 0;
  bloodGlobInst.count = 0; fireConeInst.count = 0; rubbleInst.count = 0;

  // 1. Build 1,600m x 1,600m Deformable 3D Terrain Mesh
  terrainGeo = new THREE.PlaneGeometry(WORLD_SPAN, WORLD_SPAN, TERRAIN_SEGS, TERRAIN_SEGS);
  terrainGeo.rotateX(-Math.PI / 2);
  const pos = terrainGeo.attributes.position;
  terrainBaseH.fill(0); terrainCrater.fill(0);
  for (let i = 0; i < pos.count; i++) {
    const h = calcProceduralH(pos.getX(i), pos.getZ(i), seed);
    terrainBaseH[i] = h;
    pos.setY(i, h);
  }
  terrainGeo.computeVertexNormals();

  // Paint procedural 2048px base ground: wild olive/green prairies, dry hills, cross-highways, concrete town pads!
  surfCtx.fillStyle = '#485935';
  surfCtx.fillRect(0, 0, SURF_TEX, SURF_TEX);
  for (let i = 0; i < 420; i++) {
    const px = rnd() * SURF_TEX, py = rnd() * SURF_TEX, r = 30 + rnd() * 140;
    surfCtx.fillStyle = i % 3 === 0 ? 'rgba(92, 98, 52, 0.25)' : i % 3 === 1 ? 'rgba(52, 74, 38, 0.28)' : 'rgba(84, 72, 52, 0.22)';
    surfCtx.beginPath(); surfCtx.arc(px, py, r, 0, Math.PI * 2); surfCtx.fill();
  }
  // Cross highways (asphalt gray + faded yellow centerlines)
  const hwW = (44 / WORLD_SPAN) * SURF_TEX;
  surfCtx.fillStyle = '#3d4247';
  surfCtx.fillRect(SURF_TEX * 0.5 - hwW * 0.5, 0, hwW, SURF_TEX);
  surfCtx.fillRect(0, SURF_TEX * 0.5 - hwW * 0.5, SURF_TEX, hwW);
  surfCtx.strokeStyle = '#c49628'; surfCtx.lineWidth = 3;
  surfCtx.beginPath(); surfCtx.moveTo(SURF_TEX * 0.5, 0); surfCtx.lineTo(SURF_TEX * 0.5, SURF_TEX);
  surfCtx.moveTo(0, SURF_TEX * 0.5); surfCtx.lineTo(SURF_TEX, SURF_TEX * 0.5); surfCtx.stroke();

  // Initialize 80x80 flammable grass wildfire grid
  for (let cz = 0; cz < FIRE_GRID; cz++) {
    const wz = (cz + 0.5) * FIRE_CELL - WORLD_HALF;
    for (let cx = 0; cx < FIRE_GRID; cx++) {
      const wx = (cx + 0.5) * FIRE_CELL - WORLD_HALF;
      const idx = cz * FIRE_GRID + cx;
      const onRoad = Math.abs(wx) < 24 || Math.abs(wz) < 24;
      fireState[idx] = onRoad ? 3 : 0;
      fireFuel[idx] = onRoad ? 0 : 1.0;
    }
  }

  // 2. Generate 6 Random Urban Towns (110+ DESTRUCTIBLE High-Rise Buildings!) + 16 Exploding Fuel Tanks
  const townCenters = [
    [0, 0],
    [(rnd() - 0.5) * 400 - 340, (rnd() - 0.5) * 400 - 300],
    [(rnd() - 0.5) * 400 + 340, (rnd() - 0.5) * 400 - 300],
    [(rnd() - 0.5) * 400 - 340, (rnd() - 0.5) * 400 + 300],
    [(rnd() - 0.5) * 400 + 340, (rnd() - 0.5) * 400 + 300],
    [(rnd() - 0.5) * 900, (rnd() - 0.5) * 900],
  ];
  for (const [tcx, tcz] of townCenters) {
    // Concrete town slab on surface canvas
    const u = (tcx + WORLD_HALF) / WORLD_SPAN * SURF_TEX;
    const v = (tcz + WORLD_HALF) / WORLD_SPAN * SURF_TEX;
    surfCtx.fillStyle = 'rgba(72, 76, 80, 0.78)';
    surfCtx.fillRect(u - 110, v - 110, 220, 220);

    for (let k = 0; k < 18; k++) {
      const bx = tcx + (rnd() - 0.5) * 210;
      const bz = tcz + (rnd() - 0.5) * 210;
      if (Math.abs(bx) < 34 || Math.abs(bz) < 34 || Math.abs(bx) > WORLD_HALF - 45 || Math.abs(bz) > WORLD_HALF - 45) continue;
      let overlap = false;
      for (const b of S.buildings) if (Math.hypot(b.x - bx, b.z - bz) < 28) { overlap = true; break; }
      if (overlap) continue;
      const by = getTerrainH(bx, bz);
      const bMesh = assets.cloneModel('city_building');
      const hs = 0.75 + rnd() * 1.15;
      bMesh.position.set(bx, by - 1.5, bz);
      bMesh.scale.set(1.15, hs, 1.15);
      bMesh.rotation.y = Math.floor(rnd() * 4) * (Math.PI * 0.5);
      worldGroup.add(bMesh);
      S.buildings.push({
        mesh: bMesh, x: bx, z: bz, baseY: by - 1.5, h: 30 * hs, r: 12,
        hp: 420, maxHp: 420, collapsing: false, collapseT: 0, tiltX: (rnd() - 0.5) * 0.9, tiltZ: (rnd() - 0.5) * 0.9, dead: false,
      });
      const fIdx = worldToFireCell(bx, bz);
      if (fIdx >= 0) fireState[fIdx] = 3;
    }

    // 2-3 Exploding Aviation Fuel Tanks per town!
    for (let f = 0; f < 3; f++) {
      const fx = tcx + (rnd() - 0.5) * 180, fz = tcz + (rnd() - 0.5) * 180;
      if (Math.abs(fx) < 28 || Math.abs(fz) < 28) continue;
      const ft = assets.cloneModel('fuel_tank');
      ft.position.set(fx, getTerrainH(fx, fz), fz);
      worldGroup.add(ft);
      S.fuelTanks.push({ mesh: ft, x: fx, z: fz, hp: 90, alive: true });
    }
  }

  // 3. Generate 560+ Destructible Forest Trees (Pine & Oak clusters across hills & valleys!)
  for (let i = 0; i < 560; i++) {
    const tx = (rnd() - 0.5) * (WORLD_SPAN - 90);
    const tz = (rnd() - 0.5) * (WORLD_SPAN - 90);
    if (Math.abs(tx) < 28 || Math.abs(tz) < 28) continue;
    let blocked = false;
    for (const b of S.buildings) if (Math.hypot(b.x - tx, b.z - tz) < 18) { blocked = true; break; }
    if (blocked) continue;
    const type = rnd() < 0.55 ? 'pine' : 'oak';
    S.trees.push({
      type, x: tx, z: tz, y: getTerrainH(tx, tz) - 0.3, s: 0.9 + rnd() * 0.85,
      rotY: rnd() * Math.PI * 2, hp: 55, state: 'stand',
      vx: 0, vy: 0, vz: 0, fallAng: 0, fallDir: rnd() * Math.PI * 2, burning: false, burnT: 0,
    });
  }

  // 4. Generate 2,400 Flammable 3D Grass Tufts across the prairies!
  for (let i = 0; i < 2400; i++) {
    const gx = (rnd() - 0.5) * (WORLD_SPAN - 60);
    const gz = (rnd() - 0.5) * (WORLD_SPAN - 60);
    const fIdx = worldToFireCell(gx, gz);
    if (fIdx < 0 || fireState[fIdx] !== 0) continue;
    S.grassTufts.push({ x: gx, z: gz, y: getTerrainH(gx, gz) - 0.1, s: 1.1 + rnd() * 1.3, rotY: rnd() * 6.28, cell: fIdx, alive: true });
  }

  surfTex.needsUpdate = true;
  const terrainMat = new THREE.MeshStandardMaterial({
    map: surfTex,
    normalMap: assets.tex.asphalt_normal,
    normalScale: new THREE.Vector2(0.7, 0.7),
    roughness: 0.72,
    metalness: 0.06,
    envMapIntensity: 0.75,
  });
  terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  worldGroup.add(terrainMesh);

  // 5. PACK THE ENTIRE 1,600m WORLD WITH 4,000+ DENSE ZOMBIES + 6 COLOSSAL 32m-44m BOSSES!
  populateHorde(4000, true);
  for (let b = 0; b < 6; b++) {
    const spec = BOSS_CATALOG[b % BOSS_CATALOG.length];
    const [tcx, tcz] = townCenters[b % townCenters.length];
    const bx = tcx + (rnd() - 0.5) * 140 + (b === 0 ? 110 : 0);
    const bz = tcz + (rnd() - 0.5) * 140 + (b === 0 ? -90 : 0);
    spawnBossAt(spec, bx, bz);
  }
  S.followIdx = -1;
  S.camTx = 0; S.camTz = 0;
  syncNatureInstanced(false);
  // Immediately render spawned zombies so the start screen backdrop is packed with hordes!
  const initCounts = {};
  for (const t of ZOMBIE_TYPES) initCounts[t] = 0;
  for (const zb of S.zombies) {
    const idx = initCounts[zb.type];
    if (idx < Z_CAP[zb.type]) {
      dummy.position.set(zb.x, zb.y, zb.z);
      dummy.rotation.set(0, zb.rotY, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      zInst[zb.type].setMatrixAt(idx, dummy.matrix);
      initCounts[zb.type] = idx + 1;
    }
  }
  for (const t of ZOMBIE_TYPES) { zInst[t].count = initCounts[t]; zInst[t].instanceMatrix.needsUpdate = true; }
}

function populateHorde(count, everywhere = true) {
  const weights = [
    ['walker', 0.34], ['sprinter', 0.16], ['crawler', 0.08], ['hazmat', 0.08],
    ['riot', 0.06], ['boomer', 0.06], ['spitter', 0.04], ['leaper', 0.05],
    ['ram', 0.03], ['bomber', 0.04], ['flyer', 0.04], ['necro', 0.02],
  ];
  // Create dense megaclusters across cities & plains so it truly looks packed with zombies!
  const clusters = [];
  for (let c = 0; c < 18; c++) {
    const r = everywhere ? (90 + Math.random() * 640) : (260 + Math.random() * 480);
    const a = Math.random() * Math.PI * 2;
    clusters.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  for (const [type, w] of weights) {
    const n = Math.floor(count * w);
    for (let i = 0; i < n; i++) {
      if (S.zombies.length >= 4200) return;
      const cl = clusters[i % clusters.length];
      const zx = Math.max(-WORLD_HALF + 20, Math.min(WORLD_HALF - 20, cl[0] + (Math.random() - 0.5) * 140));
      const zz = Math.max(-WORLD_HALF + 20, Math.min(WORLD_HALF - 20, cl[1] + (Math.random() - 0.5) * 140));
      const sp = Z_SPEC[type];
      S.zombies.push({
        type, x: zx, y: getTerrainH(zx, zz) + sp.y, z: zz,
        hp: sp.hp, spd: sp.spd * (0.85 + Math.random() * 0.3), r: sp.r, rw: sp.rw,
        rotY: Math.random() * 6.28, dead: false, burning: 0, ph: Math.random() * 6.28,
      });
    }
  }
}

function spawnBossAt(spec, bx, bz) {
  const m = assets.cloneModel(spec.key);
  m.position.set(bx, getTerrainH(bx, bz), bz);
  entityGroup.add(m);
  S.bosses.push({ ...spec, mesh: m, x: bx, z: bz, maxHp: spec.hp, stepT: 0 });
}

// ==================== 7. DESTRUCTION, EXPLOSIONS & JUICY BLOOD SEA ====================
function spawnSmoke(x, y, z, scale = 7, isBloodMist = false, life = 2.0) {
  if (S.smokePuffs.length >= 190) {
    const old = S.smokePuffs.shift(); fxGroup.remove(old.mesh); old.mat.dispose();
  }
  const mat = (isBloodMist ? assets.mats.bloodMist : assets.mats.smokeDark).clone();
  const sp = new THREE.Sprite(mat);
  sp.position.set(x, y, z); sp.scale.setScalar(scale * 0.45);
  fxGroup.add(sp);
  S.smokePuffs.push({
    mesh: sp, mat, maxS: scale, life, maxL: life,
    vx: (Math.random() - 0.5) * (isBloodMist ? 7.5 : 4.0) + windX * 3.5,
    vy: isBloodMist ? (3.0 + Math.random() * 4.0) : (6.0 + Math.random() * 5.0),
    vz: (Math.random() - 0.5) * (isBloodMist ? 7.5 : 4.0) + windZ * 3.5,
    baseOp: isBloodMist ? 0.88 : 0.72,
  });
}

function spawnBloodDroplet(x, y, z, spd = 20, big = false) {
  if (S.bloodGlobs.length >= BLOOD_GLOB_CAP) S.bloodGlobs.shift();
  const a = Math.random() * Math.PI * 2, s = (0.35 + Math.random() * 1.05) * spd;
  S.bloodGlobs.push({
    x, y, z, vx: Math.cos(a) * s, vy: 7 + Math.random() * (spd * 0.85), vz: Math.sin(a) * s,
    s: big ? (1.3 + Math.random() * 1.2) : (0.7 + Math.random() * 0.9), life: 1.5,
  });
}

const bloodPopMat = new THREE.MeshStandardMaterial({ color: 0x99040a, roughness: 0.08, transparent: true, opacity: 0.88, depthWrite: false });
function spawnBloodPop(x, y, z, maxR = 2.8) {
  if (S.bloodPops.length >= 65) { const old = S.bloodPops.shift(); fxGroup.remove(old.mesh); }
  const m = new THREE.Mesh(sphereGeo, bloodPopMat);
  m.position.set(x, y, z); m.scale.setScalar(0.35); fxGroup.add(m);
  S.bloodPops.push({ mesh: m, maxR, life: 0.16, maxL: 0.16 });
}

function spawnFireball(x, y, z, maxS, hex = 0xff5a14) {
  if (S.fireballs.length >= 75) { const old = S.fireballs.shift(); fxGroup.remove(old.mesh); }
  const m = new THREE.Mesh(sphereGeo, new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 0.84, depthWrite: false }));
  m.position.set(x, y, z); m.scale.setScalar(0.6); fxGroup.add(m);
  S.fireballs.push({ mesh: m, maxS, life: 0.36, maxL: 0.36 });
  spawnSmoke(x + (Math.random() - 0.5) * 4, y + 2, z + (Math.random() - 0.5) * 4, maxS * 2.4, false, 2.5);
}

function spawnRing(x, z, maxR, hex = 0xd9b890) {
  const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }));
  m.position.set(x, getTerrainH(x, z) + 0.5, z); fxGroup.add(m);
  S.rings.push({ mesh: m, maxR, life: 0.5, maxL: 0.5 });
}

function spawnRubble(x, y, z, count = 14) {
  for (let i = 0; i < count; i++) {
    if (S.rubble.length >= RUBBLE_CAP) S.rubble.shift();
    const a = Math.random() * Math.PI * 2, sp = 8 + Math.random() * 24;
    S.rubble.push({
      x: x + (Math.random() - 0.5) * 14, y: y + Math.random() * 14, z: z + (Math.random() - 0.5) * 14,
      vx: Math.cos(a) * sp, vy: 8 + Math.random() * 18, vz: Math.sin(a) * sp,
      rx: Math.random() * 6, ry: Math.random() * 6, rz: Math.random() * 6,
      sx: (Math.random() - 0.5) * 10, sz: (Math.random() - 0.5) * 10, s: 0.8 + Math.random() * 1.8, life: 5.0,
    });
  }
}

function killZombie(zb, force = 20, gibParts = 2, allowChain = true) {
  if (zb.dead) return;
  zb.dead = true;
  S.funds += zb.rw;
  S.bloodLiters += 7.5 + Math.random() * 4.5;
  S.bloodVig = Math.min(0.85, S.bloodVig + 0.015);

  paintSurface(zb.x, zb.z, 4.4 + Math.random() * 3.0, 'blood', 5);
  if (Math.random() < 0.45) spawnBloodPop(zb.x, zb.y + 1.0, zb.z, 2.4 + Math.random() * 1.4);
  if (Math.random() < 0.35) spawnSmoke(zb.x, zb.y + 1.2, zb.z, 4.6, true, 0.85);
  if (zb.type !== 'flyer') addPermanentCorpseBody(zb.x, zb.z, zb.rotY);

  for (let i = 0; i < gibParts; i++) {
    if (S.gibs.length >= 340) {
      const old = S.gibs.shift();
      addPermanentGib(old.type, old.x, old.z, old.rx, old.ry, old.rz, old.s);
    }
    const type = GIB_TYPES[Math.floor(Math.random() * GIB_TYPES.length)];
    const a = Math.random() * Math.PI * 2, sp = (0.38 + Math.random() * 0.95) * force;
    S.gibs.push({
      type, x: zb.x, y: zb.y + 0.9, z: zb.z,
      vx: Math.cos(a) * sp, vy: 7 + Math.random() * force * 0.78, vz: Math.sin(a) * sp,
      rx: Math.random() * 6, ry: Math.random() * 6, rz: Math.random() * 6,
      sx: (Math.random() - 0.5) * 18, sz: (Math.random() - 0.5) * 18,
      s: type === 'gore_gib' ? 1.15 : 1.12, bounces: 0, life: 3.0,
    });
  }
  const drops = Math.min(8, 4 + gibParts * 2);
  for (let i = 0; i < drops; i++) spawnBloodDroplet(zb.x, zb.y + 1.0, zb.z, force, i < 2);
  sfx.splat();

  // Roguelike Blood-Plague Chain Detonation!
  if (allowChain && (zb.type === 'boomer' || zb.type === 'bomber' || (S.upg.bloodChain > 0 && Math.random() < S.upg.bloodChain))) {
    aoeDestruction(zb.x, zb.z, 13, 240, 26, 0xa80a10, false, 0, false);
  }
}

function aoeDestruction(cx, cz, rad, dmg, force, hex = 0xff5a14, ignite = true, craterDepth = 1.6, allowChain = true) {
  const effRad = rad * S.upg.blastMul;
  const cy = getTerrainH(cx, cz);
  spawnFireball(cx, cy + 2.0, cz, Math.max(3.0, Math.min(26, effRad * 0.44)), hex);

  // 1. REAL 3D TERRAIN CRATER DEFORMATION!
  if (craterDepth > 0.2 && effRad >= 8) {
    deformTerrainCrater(cx, cz, Math.min(58, effRad * 0.72), craterDepth);
  }
  // 2. IGNITE FLAMMABLE GRASS WILDFIRE!
  if (ignite) igniteGrass(cx, cz, effRad * 0.9);

  // 3. DESTRUCTIBLE BUILDINGS (Collapse & crush zombies underneath!)
  for (const b of S.buildings) {
    if (b.dead || b.collapsing) continue;
    if (Math.hypot(b.x - cx, b.z - cz) < effRad + b.r) {
      b.hp -= dmg;
      if (b.hp <= 0) {
        b.collapsing = true; b.collapseT = 0;
        S.destroyedBlds++; S.funds += 65;
        spawnRubble(b.x, b.baseY + b.h * 0.4, b.z, 18);
        for (let k = 0; k < 4; k++) spawnSmoke(b.x + (Math.random() - 0.5) * 14, b.baseY + 8 + k * 4, b.z + (Math.random() - 0.5) * 14, 18, false, 3.2);
        S.camShake = Math.max(S.camShake, 0.55);
        sfx.boom(1.3);
        // Collapsing building crushes nearby zombies!
        let cr = 0;
        queryGrid(b.x, b.z, 22, (zb) => { if (!zb.dead && Math.hypot(zb.x - b.x, zb.z - b.z) < 20) { killZombie(zb, 24, 2, false); cr++; } });
        addKills(cr);
      }
    }
  }

  // 4. DESTRUCTIBLE FOREST TREES (Topple, fly & catch fire!)
  for (const tr of S.trees) {
    if (tr.state !== 'stand') continue;
    const dx = tr.x - cx, dz = tr.z - cz, d = Math.hypot(dx, dz);
    if (d < effRad + 4) {
      tr.hp -= dmg;
      if (tr.hp <= 0) {
        tr.state = 'fall'; S.destroyedTrees++;
        tr.fallDir = Math.atan2(dx, dz);
        tr.vx = (dx / Math.max(1, d)) * force * 0.45;
        tr.vy = 4 + Math.random() * 9;
        tr.vz = (dz / Math.max(1, d)) * force * 0.45;
        if (ignite) { tr.burning = true; tr.burnT = 6.0; }
      }
    }
  }

  // 5. CHAIN-EXPLODING FUEL TANKS!
  for (const ft of S.fuelTanks) {
    if (ft.alive && Math.hypot(ft.x - cx, ft.z - cz) < effRad + 6) {
      ft.hp -= dmg;
      if (ft.hp <= 0) {
        ft.alive = false; worldGroup.remove(ft.mesh);
        sfx.nuke(); S.camShake = Math.max(S.camShake, 1.5);
        spawnRing(ft.x, ft.z, 44, 0xff8838);
        aoeDestruction(ft.x, ft.z, 42, 1600, 44, 0xff5a14, true, 4.2, true);
        feed('💥 城镇储油罐连环引爆！方圆 40 米夷为平地并引燃野火！', 'amber');
      }
    }
  }

  // 6. MASSACRE ZOMBIES & COLOSSAL BOSSES!
  let k = 0;
  queryGrid(cx, cz, effRad + 2, (zb) => {
    if (zb.dead) return;
    if (Math.hypot(zb.x - cx, zb.z - cz) < effRad + zb.r) {
      zb.hp -= dmg;
      if (ignite) zb.burning = 5.0;
      if (zb.hp <= 0) { killZombie(zb, force, effRad > 30 ? 1 : 2, allowChain); k++; }
    }
  });
  for (let i = S.bosses.length - 1; i >= 0; i--) {
    const b = S.bosses[i];
    if (Math.hypot(b.x - cx, b.z - cz) < effRad + b.r) {
      b.hp -= dmg;
      if (b.hp <= 0) {
        paintSurface(b.x, b.z, 32, 'blood', 20); S.bloodLiters += 700;
        spawnBloodPop(b.x, getTerrainH(b.x, b.z) + 12, b.z, 18);
        for (let d = 0; d < 45; d++) spawnBloodDroplet(b.x, getTerrainH(b.x, b.z) + 12, b.z, 36, true);
        for (let g = 0; g < 22; g++) addPermanentGib(GIB_TYPES[g % 4], b.x + (Math.random() - 0.5) * 18, b.z + (Math.random() - 0.5) * 18, Math.random() * 6, Math.random() * 6, Math.random() * 6, 2.2);
        entityGroup.remove(b.mesh); S.bosses.splice(i, 1);
        S.funds += b.rw; k += 120; sfx.nuke(); S.camShake = 2.0;
        feed(`🏆 ${b.name} 被我军轰成血海！击杀 +120 · 战功 +$${b.rw}！`, 'green');
      }
    }
  }
  addKills(k);
}

// ==================== 8. AUTONOMOUS INVASION ARMY SPAWNING (ZERO MANUAL CONTROL!) ====================
function spawnUnit(type, count = 1) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const dist = 16 + Math.random() * 38;
    const ux = Math.cos(a) * dist, uz = Math.sin(a) * dist;
    const uy = type === 'jet' ? 62 : type === 'cultivator' ? 16 : getTerrainH(ux, uz);
    const modelMap = { tank: 'tank_m1a2', flamer: 'flamer_tank', jet: 'fighter_jet', cultivator: 'cultivator', kaiju: 'kaiju_mech' };
    const mesh = assets.cloneModel(modelMap[type]);
    if (type === 'jet') mesh.scale.setScalar(1.8);
    if (type === 'cultivator') mesh.scale.setScalar(1.6);
    mesh.position.set(ux, uy, uz);
    entityGroup.add(mesh);
    const t = findDensestTarget(ux, uz);
    S.units.push({
      type, mesh, x: ux, y: uy, z: uz, rotY: 0,
      tx: t.x, tz: t.z, retargetT: 1.5 + Math.random() * 2, fireCd: 0.2 + Math.random() * 0.4,
      step: Math.random() * 6, breathT: 0, treadT: 0,
    });
  }
  updateRosterHUD();
}

function launchAutoNuke() {
  const t = findDensestTarget(0, 0, 1600);
  const wh = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2.4, 9, 12), new THREE.MeshStandardMaterial({ color: 0x2d3238, metalness: 0.8, roughness: 0.35 }));
  wh.position.set(t.x, 190, t.z); fxGroup.add(wh);
  S.nukes.push({ mesh: wh, x: t.x, y: 190, z: t.z });
  feed('☢️ 轨道核打击卫星锁定最密尸海，战术核弹正在坠落！', 'danger');
}

function spawnMushroom(x, z) {
  const y0 = getTerrainH(x, z);
  const g = new THREE.Group(); g.position.set(x, y0, z);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(12, 7, 65, 16), new THREE.MeshStandardMaterial({ color: 0x3b2a22, emissive: 0xcc4410, emissiveIntensity: 0.7, roughness: 0.95 }));
  stem.position.y = 32;
  const cap = new THREE.Mesh(new THREE.SphereGeometry(32, 18, 12), new THREE.MeshStandardMaterial({ color: 0x453228, emissive: 0xff6e1a, emissiveIntensity: 0.9, roughness: 0.9 }));
  cap.position.y = 66; cap.scale.set(1.3, 0.65, 1.3);
  g.add(stem, cap); fxGroup.add(g);
  for (let k = 0; k < 12; k++) spawnSmoke(x + (Math.random() - 0.5) * 35, y0 + 15 + k * 6, z + (Math.random() - 0.5) * 35, 36, false, 5.2);
  S.mushrooms.push({ mesh: g, life: 5.0, maxL: 5.0 });
}

function updateRosterHUD() {
  const cnt = { tank: 0, flamer: 0, jet: 0, cultivator: 0, kaiju: 0 };
  for (const u of S.units) cnt[u.type] = (cnt[u.type] || 0) + 1;
  const pills = [];
  if (cnt.tank) pills.push(`<span class="unit-pill">🚜 M1A2坦克 ×${cnt.tank}</span>`);
  if (cnt.cultivator) pills.push(`<span class="unit-pill">⚔️ 御剑剑仙 ×${cnt.cultivator}</span>`);
  if (cnt.flamer) pills.push(`<span class="unit-pill">🔥 喷火战车 ×${cnt.flamer}</span>`);
  if (cnt.jet) pills.push(`<span class="unit-pill">✈️ F-22轰炸机 ×${cnt.jet}</span>`);
  if (cnt.kaiju) pills.push(`<span class="unit-pill">🤖 22m巨兽 ×${cnt.kaiju}</span>`);
  if (S.upg.nukeSats) pills.push(`<span class="unit-pill">☢️ 核卫星 ×${S.upg.nukeSats}</span>`);
  $('roster-list').innerHTML = pills.join('') || '暂无单位';
}

// ==================== 9. ROGUELIKE 3-CHOICE CARD DRAFT & STARTER SELECTION ====================
let currentDraftOptions = [];

function renderStarterCards() {
  const grid = $('starter-cards');
  grid.innerHTML = '';
  STARTER_CARDS.forEach((c) => {
    const el = document.createElement('button');
    el.className = 'rogue-card';
    el.innerHTML = `<div class="rc-icon">${c.icon}</div><div class="rc-tag">${c.tag}</div><div class="rc-name">${c.name}</div><div class="rc-desc">${c.desc}</div>`;
    el.addEventListener('click', () => startMatchWithCard(c));
    grid.appendChild(el);
  });
}

function startMatchWithCard(card) {
  sfx.unlock();
  $('start-overlay').classList.add('hidden');
  $('result-overlay').classList.add('hidden');
  S.running = true; S.paused = false; S.finished = false;
  S.timeLeft = MATCH_SECONDS; S.elapsed = 0; S.kills = 0; S.funds = 200; S.draftCost = 350;
  S.level = 1; S.xp = 0; S.xpNext = 120; S.bloodLiters = 0; S.permCorpses = 0;
  S.destroyedBlds = 0; S.destroyedTrees = 0; S.combo = 0; S.comboT = 0;
  S.upg = { tankMulti: 1, blastMul: 1.0, swordPow: 1.0, fireSpread: 1.0, fireDmg: 1.0, jetBombs: 8, fireRate: 1.0, unitSpd: 1.0, bloodChain: 0.0, nukeSats: 0, nukeCdMul: 1.0, nukeTimer: 6.0 };
  S.rivals = RIVALS_BASE.map((r) => ({ name: r.name, kills: 0, rate: r.rate * (0.85 + Math.random() * 0.35) }));

  if (card.unit === 'nuke_combo') {
    spawnUnit('tank', 2);
    S.upg.nukeSats = 1;
    launchAutoNuke();
  } else {
    spawnUnit(card.unit, card.count);
  }
  S.followIdx = 0; // Start by following your apex invasion unit!
  $('btn-follow').textContent = '🎥 跟随王牌中 (点击切换)';
  updateRosterHUD();
  feed(`🚀 已派出【${card.name}】主动入侵 1,600m 丧尸世界！3 分钟屠杀竞赛开始！`, 'green');
}

function openRoguelikeDraft(titleText) {
  S.paused = true;
  $('draft-title').textContent = titleText;
  const pool = [...ROGUE_CARDS].sort(() => Math.random() - 0.5).slice(0, 3);
  currentDraftOptions = pool;
  const box = $('draft-cards');
  box.innerHTML = '';
  pool.forEach((c, idx) => {
    const el = document.createElement('button');
    el.className = 'rogue-card ' + (c.rarity || '');
    el.innerHTML = `<div class="rc-icon">${c.icon}</div><div class="rc-tag">${c.tag}</div><div class="rc-name">${c.name}</div><div class="rc-desc">${c.desc}</div><div class="rc-key">按 [${idx + 1}] 快速选择</div>`;
    el.addEventListener('click', () => pickDraftCard(idx));
    box.appendChild(el);
  });
  $('draft-overlay').classList.remove('hidden');
}

function pickDraftCard(idx) {
  const c = currentDraftOptions[idx];
  if (!c) return;
  sfx.build();
  c.apply();
  updateRosterHUD();
  feed(`🃏 肉鸽强化生效：【${c.name}】！`, 'cyan');
  $('draft-overlay').classList.add('hidden');
  S.paused = false;
  currentDraftOptions = [];
}

function triggerPaidDraft() {
  if (!S.running || S.paused || S.finished) return;
  if (S.funds < S.draftCost) { feed(`战功不足！需要 $${S.draftCost}`, 'danger'); return; }
  S.funds -= S.draftCost;
  S.draftCost = Math.floor(S.draftCost * 1.25 + 80);
  openRoguelikeDraft('🃏 战功抽卡增援 · 三选一 [按 1 / 2 / 3]');
}

function finishMatch() {
  S.finished = true; S.running = false;
  const all = [...S.rivals.map((r) => ({ name: r.name, kills: Math.floor(r.kills), me: false })), { name: '⭐ 我（当前指挥官）', kills: S.kills, me: true }];
  all.sort((a, b) => b.kills - a.kills);
  const myRank = all.findIndex((x) => x.me) + 1;
  $('res-rank-title').textContent = myRank === 1 ? '🏆 第 1 名 · 全服末日屠戮冠军！' : `第 ${myRank} 名 · 3 分钟屠杀 ${S.kills.toLocaleString()} 只丧尸！`;
  $('res-stats').innerHTML = `
    <div class="res-box"><span>累计屠杀丧尸</span><strong>${S.kills.toLocaleString()}</strong></div>
    <div class="res-box"><span>摧毁高楼 / 树木</span><strong>${S.destroyedBlds} / ${S.destroyedTrees}</strong></div>
    <div class="res-box"><span>制造血海总升数</span><strong>${Math.floor(S.bloodLiters).toLocaleString()} L</strong></div>
    <div class="res-box"><span>永久堆叠尸山</span><strong>${S.permCorpses.toLocaleString()}</strong></div>
  `;
  $('res-lb').innerHTML = all.map((r, i) => `<div class="lb-row ${r.me ? 'me' : ''}"><span>#${i + 1} ${r.name}</span><span>${r.kills.toLocaleString()} 杀</span></div>`).join('');
  $('result-overlay').classList.remove('hidden');
}

// ==================== 10. UI & CAMERA CONTROLS ====================
$('btn-draft').addEventListener('click', triggerPaidDraft);
$('btn-more-z').addEventListener('click', () => { if (!S.running) return; populateHorde(600, false); feed('🧟 远端荒野新涌入 +600 尸潮！', 'danger'); });
$('btn-spawn-boss').addEventListener('click', () => {
  if (!S.running) return;
  const spec = BOSS_CATALOG[Math.floor(Math.random() * BOSS_CATALOG.length)];
  const a = Math.random() * Math.PI * 2, d = 90 + Math.random() * 140;
  spawnBossAt(spec, Math.max(-720, Math.min(720, S.camTx + Math.cos(a) * d)), Math.max(-720, Math.min(720, S.camTz + Math.sin(a) * d)));
  sfx.roar(); feed(`☠ 在附近空投【${spec.name}】！`, 'danger');
});
$('btn-follow').addEventListener('click', () => {
  if (S.units.length === 0) return;
  S.followIdx = S.followIdx >= S.units.length - 1 ? -1 : S.followIdx + 1;
  $('btn-follow').textContent = S.followIdx < 0 ? '🎥 自由视角' : `🎥 跟随 #${S.followIdx + 1} (${S.units[S.followIdx].type})`;
});
$('btn-speed').addEventListener('click', () => {
  S.simSpeed = S.simSpeed === 1 ? 2 : 1;
  $('btn-speed').textContent = `⏩ ${S.simSpeed}x`;
});
$('btn-reseed').addEventListener('click', () => {
  generateRandomWorld(Math.floor(Math.random() * 999999));
  S.running = false; S.paused = false; S.finished = false;
  $('start-overlay').classList.remove('hidden');
});
$('btn-play-again').addEventListener('click', () => {
  generateRandomWorld(Math.floor(Math.random() * 999999));
  $('result-overlay').classList.add('hidden');
  $('start-overlay').classList.remove('hidden');
});

canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('pointerdown', (e) => {
  sfx.unlock();
  if (e.button === 2 || e.button === 0) { S.rightDrag = true; S.lastM = { x: e.clientX, y: e.clientY }; }
});
window.addEventListener('pointermove', (e) => {
  if (S.rightDrag) {
    S.camYaw -= (e.clientX - S.lastM.x) * 0.005;
    S.camPitch = Math.max(0.20, Math.min(1.42, S.camPitch + (e.clientY - S.lastM.y) * 0.004));
    S.lastM = { x: e.clientX, y: e.clientY };
  }
});
window.addEventListener('pointerup', () => { S.rightDrag = false; });
canvas.addEventListener('wheel', (e) => { S.camDist = Math.max(25, Math.min(560, S.camDist + e.deltaY * 0.22)); }, { passive: true });
window.addEventListener('keydown', (e) => {
  S.keys.add(e.code);
  if (S.paused && currentDraftOptions.length > 0) {
    if (e.code === 'Digit1') pickDraftCard(0);
    else if (e.code === 'Digit2') pickDraftCard(1);
    else if (e.code === 'Digit3') pickDraftCard(2);
    return;
  }
  if (e.code === 'Space') { e.preventDefault(); triggerPaidDraft(); }
});
window.addEventListener('keyup', (e) => S.keys.delete(e.code));
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
});

// ==================== 11. NATURE / FIRE / ARMY SIMULATION TICK ====================
function syncNatureInstanced(useFrustum = true) {
  let pc = 0, oc = 0;
  const grassMaxSq = Math.pow(Math.max(320, S.camDist * 2.1), 2);
  for (const tr of S.trees) {
    if (useFrustum) {
      tmpSphere.center.set(tr.x, tr.y + 6, tr.z);
      tmpSphere.radius = 12;
      if (!camFrustum.intersectsSphere(tmpSphere)) continue;
    }
    const im = tr.type === 'pine' ? pineInst : oakInst;
    const idx = tr.type === 'pine' ? pc : oc;
    if (idx >= TREE_CAP) continue;
    dummy.position.set(tr.x, tr.y, tr.z);
    if (tr.state === 'stand') dummy.rotation.set(0, tr.rotY, 0);
    else dummy.rotation.set(Math.cos(tr.fallDir) * tr.fallAng, tr.rotY, Math.sin(tr.fallDir) * tr.fallAng);
    dummy.scale.setScalar(tr.s);
    dummy.updateMatrix();
    im.setMatrixAt(idx, dummy.matrix);
    if (tr.type === 'pine') pc++; else oc++;
  }
  pineInst.count = pc; pineInst.instanceMatrix.needsUpdate = true;
  oakInst.count = oc; oakInst.instanceMatrix.needsUpdate = true;

  let gc = 0;
  for (const g of S.grassTufts) {
    if (!g.alive || gc >= GRASS_CAP) continue;
    if (useFrustum) {
      const dx = g.x - S.camTx, dz = g.z - S.camTz;
      if (dx * dx + dz * dz > grassMaxSq) continue;
      tmpSphere.center.set(g.x, g.y + 1, g.z);
      tmpSphere.radius = 5;
      if (!camFrustum.intersectsSphere(tmpSphere)) continue;
    }
    dummy.position.set(g.x, g.y, g.z);
    dummy.rotation.set(0, g.rotY, 0);
    dummy.scale.setScalar(g.s);
    dummy.updateMatrix();
    grassInst.setMatrixAt(gc++, dummy.matrix);
  }
  grassInst.count = gc; grassInst.instanceMatrix.needsUpdate = true;
}

let lastT = performance.now(), fpsFrames = 0, fpsAcc = 0, fps = 60, lbTimer = 0, natureDirty = false;
const shellMat = new THREE.MeshBasicMaterial({ color: 0xffe090 });
const missileMat = new THREE.MeshStandardMaterial({ color: 0x454b52, metalness: 0.7, roughness: 0.35 });
const flameJetMat = new THREE.MeshBasicMaterial({ color: 0xff6a14 });

function tick(now) {
  requestAnimationFrame(tick);
  const rawDt = Math.min(0.05, (now - lastT) * 0.001);
  lastT = now;
  fpsFrames++; fpsAcc += rawDt;
  if (fpsAcc >= 0.5) { fps = Math.round(fpsFrames / fpsAcc); fpsFrames = 0; fpsAcc = 0; }

  // Camera movement (WASD breaks follow mode smoothly!)
  const pan = (120 + S.camDist * 0.65) * rawDt;
  const fx = -Math.sin(S.camYaw), fz = -Math.cos(S.camYaw);
  const rx = Math.cos(S.camYaw), rz = -Math.sin(S.camYaw);
  let manualMove = false;
  if (S.keys.has('KeyW') || S.keys.has('ArrowUp')) { S.camTx += fx * pan; S.camTz += fz * pan; manualMove = true; }
  if (S.keys.has('KeyS') || S.keys.has('ArrowDown')) { S.camTx -= fx * pan; S.camTz -= fz * pan; manualMove = true; }
  if (S.keys.has('KeyA') || S.keys.has('ArrowLeft')) { S.camTx -= rx * pan; S.camTz -= rz * pan; manualMove = true; }
  if (S.keys.has('KeyD') || S.keys.has('ArrowRight')) { S.camTx += rx * pan; S.camTz += rz * pan; manualMove = true; }
  if (manualMove && S.followIdx >= 0) { S.followIdx = -1; $('btn-follow').textContent = '🎥 自由视角'; }

  if (S.followIdx >= 0 && S.units[S.followIdx]) {
    const u = S.units[S.followIdx];
    S.camTx += (u.x - S.camTx) * Math.min(1, rawDt * 4.5);
    S.camTz += (u.z - S.camTz) * Math.min(1, rawDt * 4.5);
  }
  S.camTx = Math.max(-740, Math.min(740, S.camTx));
  S.camTz = Math.max(-740, Math.min(740, S.camTz));

  const sh = S.camShake > 0.005 ? S.camShake * 2.0 : 0;
  S.camShake = Math.max(0, S.camShake - rawDt * 2.8);
  const camBaseY = getTerrainH(S.camTx, S.camTz);
  camera.position.set(
    S.camTx + Math.sin(S.camYaw) * Math.cos(S.camPitch) * S.camDist + (Math.random() - 0.5) * sh,
    camBaseY + Math.sin(S.camPitch) * S.camDist + (Math.random() - 0.5) * sh,
    S.camTz + Math.cos(S.camYaw) * Math.cos(S.camPitch) * S.camDist + (Math.random() - 0.5) * sh
  );
  camera.lookAt(S.camTx, camBaseY, S.camTz);
  updateCameraFrustum();
  sun.position.set(S.camTx - 160, camBaseY + 220, S.camTz + 120);
  sun.target.position.set(S.camTx, camBaseY, S.camTz);

  // Dynamic Frustum-Culled Streaming: stream ONLY corpses, trees & grass inside camera viewport!
  const camMoved =
    Math.abs(S.camTx - lastStreamCam.x) > 3.0 ||
    Math.abs(S.camTz - lastStreamCam.z) > 3.0 ||
    Math.abs(S.camYaw - lastStreamCam.yaw) > 0.035 ||
    Math.abs(S.camPitch - lastStreamCam.pitch) > 0.035 ||
    Math.abs(S.camDist - lastStreamCam.dist) > 6.0;
  streamTimer -= rawDt;
  if (camMoved) {
    lastStreamCam = { x: S.camTx, z: S.camTz, yaw: S.camYaw, pitch: S.camPitch, dist: S.camDist };
    streamCorpsesInView();
    syncNatureInstanced(true);
    natureDirty = false;
    streamTimer = 0.05;
  } else if (streamDirty && streamTimer <= 0) {
    streamCorpsesInView();
    streamTimer = 0.065;
  }

  if (S.running && !S.paused && !S.finished) {
    const dt = rawDt * S.simSpeed;
    S.elapsed += dt;
    S.timeLeft -= dt;
    if (S.timeLeft <= 0) { S.timeLeft = 0; finishMatch(); composer.render(); return; }

    if (S.comboT > 0) { S.comboT -= dt; if (S.comboT <= 0) { S.combo = 0; $('combo-box').classList.add('hidden'); } }
    if (S.nukeFlash > 0) { S.nukeFlash = Math.max(0, S.nukeFlash - rawDt * 1.4); $('nuke-flash').style.opacity = S.nukeFlash; }
    if (S.bloodVig > 0) { S.bloodVig = Math.max(0, S.bloodVig - rawDt * 0.75); $('blood-vignette').style.opacity = S.bloodVig; }
    if (S.flashLife > 0) { S.flashLife -= rawDt; if (S.flashLife <= 0) flashLight.intensity = 0; }

    rebuildGrid();

    // Replenish outer sectors so 1,600m world ALWAYS stays packed with 3,000-4,200+ zombies!
    if (S.zombies.length < 3000) populateHorde(700, false);

    // Autonomous Orbital Nuclear Satellites
    if (S.upg.nukeSats > 0) {
      S.upg.nukeTimer -= dt;
      if (S.upg.nukeTimer <= 0) {
        S.upg.nukeTimer = Math.max(3.5, (14.0 / S.upg.nukeSats) * S.upg.nukeCdMul);
        launchAutoNuke();
      }
    }

    // ==================== SPREADING GRASS WILDFIRE PHYSICS ====================
    let fireVis = 0;
    for (let i = activeFireCells.length - 1; i >= 0; i--) {
      const fc = activeFireCells[i];
      const idx = fc.idx;
      fireFuel[idx] -= dt * 0.65;
      fc.spreadT -= dt * S.upg.fireSpread;
      const wx = (fc.cx + 0.5) * FIRE_CELL - WORLD_HALF;
      const wz = (fc.cz + 0.5) * FIRE_CELL - WORLD_HALF;
      const wy = getTerrainH(wx, wz);

      // Spread wildfire downwind & radially to flammable grass!
      if (fc.spreadT <= 0) {
        fc.spreadT = 0.65 + Math.random() * 0.55;
        paintSurface(wx, wz, 14, 'char', 0);
        // Burn 3D grass tufts inside this cell
        for (const g of S.grassTufts) if (g.alive && g.cell === idx) { g.alive = false; natureDirty = true; }
        // Ignite forest trees inside burning cell!
        for (const tr of S.trees) {
          if (tr.state === 'stand' && !tr.burning && Math.hypot(tr.x - wx, tr.z - wz) < 15) { tr.burning = true; tr.burnT = 5.0; }
        }
        // Roast zombies caught in wildfire!
        let fk = 0;
        queryGrid(wx, wz, 14, (zb) => {
          if (!zb.dead && zb.type !== 'flyer' && Math.hypot(zb.x - wx, zb.z - wz) < 14) {
            zb.hp -= 55 * S.upg.fireDmg;
            if (zb.hp <= 0) { killZombie(zb, 14, 2, true); fk++; }
          }
        });
        addKills(fk);

        if (Math.random() < 0.35) spawnSmoke(wx, wy + 5, wz, 11, false, 2.2);

        // Spread to 1-2 neighbor cells biased by wind!
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const bias = (dx * windX + dz * windZ) > 0 ? 0.55 : 0.24;
          if (Math.random() < bias) {
            const nx = fc.cx + dx, nz = fc.cz + dz;
            if (nx >= 0 && nx < FIRE_GRID && nz >= 0 && nz < FIRE_GRID) {
              const nIdx = nz * FIRE_GRID + nx;
              if (fireState[nIdx] === 0 && activeFireCells.length < 480) {
                fireState[nIdx] = 1; fireFuel[nIdx] = 5.5 + Math.random() * 4.0;
                activeFireCells.push({ idx: nIdx, cx: nx, cz: nz, spreadT: 0.5 + Math.random() * 0.6 });
              }
            }
          }
        }
      }

      // Render animated 3D flame plumes for burning cells
      if (fireVis < FIRE_VIS_CAP - 1) {
        const flick = 0.75 + Math.sin(S.elapsed * 14 + idx) * 0.35;
        dummy.position.set(wx + Math.sin(idx) * 4, wy, wz + Math.cos(idx) * 4);
        dummy.rotation.set(windX * 0.25, S.elapsed * 2 + idx, windZ * 0.25);
        dummy.scale.set(1.2, flick * Math.min(1.4, fireFuel[idx] * 0.35), 1.2);
        dummy.updateMatrix();
        fireConeInst.setMatrixAt(fireVis++, dummy.matrix);
      }

      if (fireFuel[idx] <= 0) {
        fireState[idx] = 2;
        activeFireCells.splice(i, 1);
      }
    }
    fireConeInst.count = fireVis;
    fireConeInst.instanceMatrix.needsUpdate = true;

    // ==================== COLLAPSING BUILDINGS & FALLING TREES PHYSICS ====================
    for (const b of S.buildings) {
      if (!b.collapsing || b.dead) continue;
      b.collapseT += dt;
      const p = Math.min(1, b.collapseT / 2.2);
      b.mesh.position.y = b.baseY - p * b.h * 0.92;
      b.mesh.position.x = b.x + Math.sin(S.elapsed * 38) * (1 - p) * 0.8;
      b.mesh.rotation.x = p * b.tiltX * 0.45;
      b.mesh.rotation.z = p * b.tiltZ * 0.45;
      if (p >= 1) { b.dead = true; worldGroup.remove(b.mesh); }
    }

    for (const tr of S.trees) {
      if (tr.burning && tr.state === 'stand') {
        tr.burnT -= dt;
        if (Math.random() < 0.08) spawnSmoke(tr.x, tr.y + 7, tr.z, 9, false, 2.0);
        if (tr.burnT <= 0) { tr.state = 'fall'; tr.burning = false; S.destroyedTrees++; igniteGrass(tr.x, tr.z, 16); }
      }
      if (tr.state === 'fall') {
        tr.fallAng = Math.min(Math.PI * 0.49, tr.fallAng + dt * 2.2);
        tr.x += tr.vx * dt; tr.z += tr.vz * dt; tr.y += tr.vy * dt; tr.vy -= 26 * dt;
        const th = getTerrainH(tr.x, tr.z) + 0.4;
        if (tr.y < th) { tr.y = th; tr.vx *= 0.4; tr.vz *= 0.4; tr.vy = 0; }
        if (tr.fallAng >= Math.PI * 0.48 && Math.abs(tr.vx) < 0.5) tr.state = 'down';
        natureDirty = true;
      }
    }
    if (natureDirty) { syncNatureInstanced(); natureDirty = false; }

    // ==================== 100% AUTONOMOUS INVASION ARMY AI ====================
    for (const u of S.units) {
      u.retargetT -= dt; u.fireCd -= dt * S.upg.fireRate; u.treadT -= dt;
      if (u.retargetT <= 0 || Math.hypot(u.tx - u.x, u.tz - u.z) < 22) {
        const t = findDensestTarget(u.x, u.z, u.type === 'jet' ? 1600 : 750);
        u.tx = t.x; u.tz = t.z;
        u.retargetT = u.type === 'jet' ? 3.5 : 2.6;
      }

      const dx = u.tx - u.x, dz = u.tz - u.z, dist = Math.max(0.1, Math.hypot(dx, dz));
      const spdMap = { tank: 24, flamer: 30, jet: 125, cultivator: 58, kaiju: 22 };
      const spd = spdMap[u.type] * S.upg.unitSpd;
      u.x = Math.max(-WORLD_HALF + 25, Math.min(WORLD_HALF - 25, u.x + (dx / dist) * spd * dt));
      u.z = Math.max(-WORLD_HALF + 25, Math.min(WORLD_HALF - 25, u.z + (dz / dist) * spd * dt));
      u.rotY = Math.atan2(-dx, -dz);

      if (u.type === 'jet') {
        u.y = getTerrainH(u.x, u.z) + 56;
        u.mesh.position.set(u.x, u.y, u.z); u.mesh.rotation.set(0, u.rotY, 0);
        if (dist < 110 && u.fireCd <= 0) {
          u.fireCd = 2.4; sfx.jet();
          for (let k = 0; k < S.upg.jetBombs; k++) {
            const mm = new THREE.Mesh(boxGeo, missileMat); mm.scale.set(0.7, 0.7, 2.5);
            mm.position.set(u.x + (Math.random() - 0.5) * 10, u.y - 3, u.z + (Math.random() - 0.5) * 10);
            fxGroup.add(mm);
            const tx = u.tx + (Math.random() - 0.5) * 58, tz = u.tz + (Math.random() - 0.5) * 58;
            const ddx = tx - mm.position.x, ddy = getTerrainH(tx, tz) - mm.position.y, ddz = tz - mm.position.z;
            const len = Math.max(1, Math.hypot(ddx, ddy, ddz));
            S.missiles.push({ mesh: mm, vx: (ddx / len) * 115, vy: (ddy / len) * 115, vz: (ddz / len) * 115 });
          }
        }
      } else if (u.type === 'cultivator') {
        u.step += dt * 4;
        u.y = getTerrainH(u.x, u.z) + 15 + Math.sin(u.step) * 2.2;
        u.mesh.position.set(u.x, u.y, u.z); u.mesh.rotation.set(0, u.rotY, 0);
        if (dist < 95 && u.fireCd <= 0) {
          u.fireCd = 1.45; sfx.swords();
          const blades = [];
          const cnt = Math.min(48, Math.floor(22 * S.upg.swordPow));
          const sMat = new THREE.MeshStandardMaterial({ color: 0x62f5c8, emissive: 0x24a880, emissiveIntensity: 0.75 });
          for (let k = 0; k < cnt; k++) {
            const bx = u.tx + (Math.random() - 0.5) * 44, bz = u.tz + (Math.random() - 0.5) * 44;
            const sm = new THREE.Mesh(swordGeo, sMat);
            sm.position.set(bx, u.y + 26 + Math.random() * 28, bz); fxGroup.add(sm);
            blades.push({ mesh: sm, x: bx, y: sm.position.y, z: bz, hit: false });
          }
          S.rains.push({ blades, life: 1.25 });
          aoeDestruction(u.tx, u.tz, 24, 580 * S.upg.swordPow, 28, 0x38e8b0, true, 1.4, true);
        }
      } else if (u.type === 'flamer') {
        u.y = getTerrainH(u.x, u.z);
        u.mesh.position.set(u.x, u.y, u.z); u.mesh.rotation.set(0, u.rotY, 0);
        // Continuously ignite prairies & crush zombies!
        if (u.treadT <= 0) { u.treadT = 0.25; igniteGrass(u.x, u.z, 22); }
        let cr = 0;
        queryGrid(u.x, u.z, 7, (zb) => { if (!zb.dead && Math.hypot(zb.x - u.x, zb.z - u.z) < 6) { killZombie(zb, 20, 2, true); cr++; } });
        addKills(cr);
        if (u.fireCd <= 0) {
          u.fireCd = 0.22;
          const fx2 = u.x + (dx / dist) * 16, fz2 = u.z + (dz / dist) * 16;
          igniteGrass(fx2, fz2, 26);
          spawnFireball(fx2, getTerrainH(fx2, fz2) + 2, fz2, 5.2, 0xff5a12);
          aoeDestruction(fx2, fz2, 16, 180 * S.upg.fireDmg, 20, 0xff5a12, true, 0, true);
        }
      } else if (u.type === 'kaiju') {
        u.step += dt * 4.2;
        u.y = getTerrainH(u.x, u.z) + Math.abs(Math.sin(u.step)) * 1.1;
        u.mesh.position.set(u.x, u.y, u.z); u.mesh.rotation.set(0, u.rotY, 0);
        let st = 0;
        queryGrid(u.x, u.z, 11, (zb) => { if (!zb.dead && Math.hypot(zb.x - u.x, zb.z - u.z) < 9.5) { killZombie(zb, 28, 2, true); st++; } });
        addKills(st);
        // Crush trees & buildings in path!
        for (const tr of S.trees) if (tr.state === 'stand' && Math.hypot(tr.x - u.x, tr.z - u.z) < 9) { tr.state = 'fall'; tr.fallDir = u.rotY; S.destroyedTrees++; natureDirty = true; }
        if (u.fireCd <= 0) { u.fireCd = 2.6; u.breathT = 1.05; sfx.roar(); triggerFlash(u.x, u.y + 14, u.z, 0xff922e, 55, 0.7); }
        if (u.breathT > 0) {
          u.breathT -= dt;
          const bx = -Math.sin(u.rotY), bz = -Math.cos(u.rotY);
          for (let s = 1; s <= 5; s++) aoeDestruction(u.x + bx * s * 14, u.z + bz * s * 14, 12, 320 * dt * 10, 28, 0xff7820, true, 0.4, true);
        }
      } else {
        // M1A2 Main Battle Tank
        u.y = getTerrainH(u.x, u.z);
        u.mesh.position.set(u.x, u.y, u.z); u.mesh.rotation.set(0, u.rotY, 0);
        let cr = 0;
        queryGrid(u.x, u.z, 6, (zb) => { if (!zb.dead && zb.type !== 'flyer' && Math.hypot(zb.x - u.x, zb.z - u.z) < 5.2) { killZombie(zb, 22, 2, true); cr++; } });
        if (cr > 0) {
          addKills(cr);
          if (u.treadT <= 0) { u.treadT = 0.16; paintSurface(u.x, u.z, 3.2, 'blood', 2); }
        }
        // Knock down trees on contact!
        for (const tr of S.trees) if (tr.state === 'stand' && Math.hypot(tr.x - u.x, tr.z - u.z) < 5.5) { tr.state = 'fall'; tr.fallDir = u.rotY; S.destroyedTrees++; natureDirty = true; }
        if (u.fireCd <= 0) {
          u.fireCd = 0.65; sfx.boom(0.85);
          const shots = Math.min(3, S.upg.tankMulti);
          for (let s = 0; s < shots; s++) {
            const spread = (s - (shots - 1) * 0.5) * 0.08;
            const ang = Math.atan2(dx, dz) + spread;
            const vx = Math.sin(ang), vz = Math.cos(ang);
            const sh = new THREE.Mesh(boxGeo, shellMat); sh.scale.set(0.65, 0.65, 2.2);
            sh.position.set(u.x + vx * 5.5, u.y + 2.3, u.z + vz * 5.5); sh.rotation.y = Math.atan2(-vx, -vz);
            fxGroup.add(sh);
            S.shells.push({ mesh: sh, vx: vx * 130, vy: 2.0, vz: vz * 130, life: 1.5 });
          }
        }
      }
    }

    // Projectiles: Tank Shells, Jet Missiles, Sword Rains, Tactical Nukes
    for (let i = S.shells.length - 1; i >= 0; i--) {
      const s = S.shells[i]; s.life -= dt;
      s.mesh.position.x += s.vx * dt; s.mesh.position.y += s.vy * dt; s.mesh.position.z += s.vz * dt; s.vy -= 12 * dt;
      const gh = getTerrainH(s.mesh.position.x, s.mesh.position.z);
      let hit = s.mesh.position.y <= gh + 0.5;
      if (!hit) queryGrid(s.mesh.position.x, s.mesh.position.z, 4, (zb) => { if (!zb.dead && Math.hypot(zb.x - s.mesh.position.x, zb.z - s.mesh.position.z) < 3.5) hit = true; });
      if (hit || s.life <= 0) {
        if (hit) aoeDestruction(s.mesh.position.x, s.mesh.position.z, 15, 420, 28, 0xff681a, true, 1.8, true);
        fxGroup.remove(s.mesh); S.shells.splice(i, 1);
      }
    }
    for (let i = S.missiles.length - 1; i >= 0; i--) {
      const m = S.missiles[i];
      m.mesh.position.x += m.vx * dt; m.mesh.position.y += m.vy * dt; m.mesh.position.z += m.vz * dt;
      if (m.mesh.position.y <= getTerrainH(m.mesh.position.x, m.mesh.position.z) + 0.6) {
        sfx.boom(1.0); S.camShake = Math.max(S.camShake, 0.45);
        spawnRing(m.mesh.position.x, m.mesh.position.z, 20, 0xd8b892);
        aoeDestruction(m.mesh.position.x, m.mesh.position.z, 20, 560, 32, 0xff5a18, true, 2.4, true);
        fxGroup.remove(m.mesh); S.missiles.splice(i, 1);
      }
    }
    for (let i = S.rains.length - 1; i >= 0; i--) {
      const sr = S.rains[i]; sr.life -= dt;
      for (const b of sr.blades) {
        if (!b.hit) {
          b.y -= 95 * dt; b.mesh.position.y = b.y;
          if (b.y <= getTerrainH(b.x, b.z) + 0.8) { b.hit = true; aoeDestruction(b.x, b.z, 9, 280 * S.upg.swordPow, 22, 0x38e8b0, true, 0.6, true); }
        }
      }
      if (sr.life <= 0) { for (const b of sr.blades) fxGroup.remove(b.mesh); S.rains.splice(i, 1); }
    }
    for (let i = S.nukes.length - 1; i >= 0; i--) {
      const nk = S.nukes[i]; nk.y -= 95 * dt; nk.mesh.position.y = nk.y;
      if (nk.y <= getTerrainH(nk.x, nk.z) + 1.5) {
        sfx.nuke(); S.nukeFlash = 0.92; S.camShake = 2.6;
        triggerFlash(nk.x, 45, nk.z, 0xff9a34, 120, 1.5);
        spawnMushroom(nk.x, nk.z);
        spawnRing(nk.x, nk.z, 105, 0xe8c498);
        aoeDestruction(nk.x, nk.z, 95, 5800, 62, 0xff6418, true, 7.5, true);
        fxGroup.remove(nk.mesh); S.nukes.splice(i, 1);
      }
    }

    // ==================== 3,400+ ZOMBIES FREE-ROAM & AGGRO SWARM AI ====================
    const typeCounts = {};
    for (const t of ZOMBIE_TYPES) typeCounts[t] = 0;

    for (let i = S.zombies.length - 1; i >= 0; i--) {
      const zb = S.zombies[i];
      if (zb.dead) { S.zombies.splice(i, 1); continue; }
      if (zb.burning > 0) {
        zb.burning -= dt; zb.hp -= 45 * S.upg.fireDmg * dt;
        if (zb.hp <= 0) { killZombie(zb, 14, 2, true); addKills(1); continue; }
      }

      // Zombies wander in huge hordes across the 1,600m world; if an invasion unit comes within 130m, swarm toward it!
      let vx = Math.sin(S.elapsed * 0.4 + zb.ph) * zb.spd * 0.35;
      let vz = Math.cos(S.elapsed * 0.35 + zb.ph) * zb.spd * 0.35;
      let nearest = null, nd = 135;
      for (let u = 0; u < S.units.length; u++) {
        const un = S.units[u];
        if (un.type === 'jet') continue;
        const d = Math.hypot(un.x - zb.x, un.z - zb.z);
        if (d < nd) { nd = d; nearest = un; }
      }
      if (nearest) {
        vx = ((nearest.x - zb.x) / Math.max(1, nd)) * zb.spd;
        vz = ((nearest.z - zb.z) / Math.max(1, nd)) * zb.spd;
      }

      zb.x = Math.max(-WORLD_HALF + 15, Math.min(WORLD_HALF - 15, zb.x + vx * dt));
      zb.z = Math.max(-WORLD_HALF + 15, Math.min(WORLD_HALF - 15, zb.z + vz * dt));
      zb.rotY = Math.atan2(-vx, -vz);
      const th = getTerrainH(zb.x, zb.z);
      zb.y = zb.type === 'flyer' ? th + 14 + Math.sin(S.elapsed * 6 + zb.ph) * 2.0 : th;

      const idx = typeCounts[zb.type];
      if (idx < Z_CAP[zb.type]) {
        tmpSphere.center.set(zb.x, zb.y + 1.0, zb.z);
        tmpSphere.radius = 4.2;
        if (camFrustum.intersectsSphere(tmpSphere)) {
          const bob = zb.type === 'flyer' || zb.type === 'crawler' ? 0 : Math.abs(Math.sin(S.elapsed * 11 + zb.ph)) * 0.22;
          dummy.position.set(zb.x, zb.y + bob, zb.z);
          dummy.rotation.set(0, zb.rotY, 0);
          dummy.scale.setScalar(1);
          dummy.updateMatrix();
          zInst[zb.type].setMatrixAt(idx, dummy.matrix);
          typeCounts[zb.type] = idx + 1;
        }
      }
    }
    for (const t of ZOMBIE_TYPES) { zInst[t].count = typeCounts[t]; zInst[t].instanceMatrix.needsUpdate = true; }

    // Roaming 32m-44m Colossal Titan Bosses
    for (const b of S.bosses) {
      let target = S.units.find((u) => u.type !== 'jet');
      if (target) {
        const dx = target.x - b.x, dz = target.z - b.z, d = Math.max(1, Math.hypot(dx, dz));
        b.x += (dx / d) * b.spd * dt; b.z += (dz / d) * b.spd * dt; b.stepT += dt * 3;
        b.mesh.rotation.y = Math.atan2(-dx, -dz);
      }
      b.mesh.position.set(b.x, getTerrainH(b.x, b.z) + Math.abs(Math.sin(b.stepT)) * 1.2, b.z);
    }

    // Flying Gibs -> Permanent Stacked Corpse Piles!
    const fCounts = {}; for (const g of GIB_TYPES) fCounts[g] = 0;
    for (let i = S.gibs.length - 1; i >= 0; i--) {
      const g = S.gibs[i]; g.life -= dt;
      g.x += g.vx * dt; g.y += g.vy * dt; g.z += g.vz * dt; g.vy -= 36 * dt; g.rx += g.sx * dt; g.rz += g.sz * dt;
      const fl = getTerrainH(g.x, g.z) + 0.16;
      if (g.y < fl) {
        g.y = fl; g.vy *= -0.32; g.vx *= 0.54; g.vz *= 0.54; g.bounces++;
        if (g.bounces === 1) paintSurface(g.x, g.z, 2.2, 'blood', 2);
        if ((g.bounces >= 2 && Math.abs(g.vy) < 1.6) || g.life <= 0) {
          addPermanentGib(g.type, g.x, g.z, g.rx, g.ry, g.rz, g.s);
          S.gibs.splice(i, 1); continue;
        }
      }
      if (g.life <= 0) { addPermanentGib(g.type, g.x, g.z, g.rx, g.ry, g.rz, g.s); S.gibs.splice(i, 1); continue; }
      const idx = fCounts[g.type];
      if (idx < 360) {
        dummy.position.set(g.x, g.y, g.z); dummy.rotation.set(g.rx, g.ry, g.rz); dummy.scale.setScalar(g.s); dummy.updateMatrix();
        flyGibInst[g.type].setMatrixAt(idx, dummy.matrix); fCounts[g.type] = idx + 1;
      }
    }
    for (const g of GIB_TYPES) { flyGibInst[g].count = fCounts[g]; flyGibInst[g].instanceMatrix.needsUpdate = true; }

    // Flying Concrete Rubble from Collapsing Skyscrapers
    let rc = 0;
    for (let i = S.rubble.length - 1; i >= 0; i--) {
      const rb = S.rubble[i]; rb.life -= dt;
      rb.x += rb.vx * dt; rb.y += rb.vy * dt; rb.z += rb.vz * dt; rb.vy -= 30 * dt; rb.rx += rb.sx * dt; rb.rz += rb.sz * dt;
      const fl = getTerrainH(rb.x, rb.z) + 0.5;
      if (rb.y < fl) { rb.y = fl; rb.vy *= -0.25; rb.vx *= 0.5; rb.vz *= 0.5; }
      if (rb.life <= 0) { S.rubble.splice(i, 1); continue; }
      if (rc < RUBBLE_CAP) {
        dummy.position.set(rb.x, rb.y, rb.z); dummy.rotation.set(rb.rx, rb.ry, rb.rz); dummy.scale.setScalar(rb.s); dummy.updateMatrix();
        rubbleInst.setMatrixAt(rc++, dummy.matrix);
      }
    }
    rubbleInst.count = rc; rubbleInst.instanceMatrix.needsUpdate = true;

    // 2,200 Glossy Blood Globs splashing onto 2048px terrain Sea-of-Blood!
    let globCount = 0;
    for (let i = S.bloodGlobs.length - 1; i >= 0; i--) {
      const b = S.bloodGlobs[i]; b.life -= dt;
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.vy -= 36 * dt;
      if (b.y <= getTerrainH(b.x, b.z) + 0.12) {
        paintSurface(b.x, b.z, 1.4 + b.s, 'blood', 1); S.bloodLiters += 0.4;
        S.bloodGlobs.splice(i, 1); continue;
      }
      if (b.life <= 0) { S.bloodGlobs.splice(i, 1); continue; }
      if (globCount < BLOOD_GLOB_CAP) {
        dummy.position.set(b.x, b.y, b.z); dummy.rotation.set(0, Math.atan2(b.vx, b.vz), 0); dummy.scale.set(b.s * 0.85, b.s * 0.85, b.s * 2.2); dummy.updateMatrix();
        bloodGlobInst.setMatrixAt(globCount++, dummy.matrix);
      }
    }
    bloodGlobInst.count = globCount; bloodGlobInst.instanceMatrix.needsUpdate = true;

    for (let i = S.bloodPops.length - 1; i >= 0; i--) {
      const bp = S.bloodPops[i]; bp.life -= dt;
      bp.mesh.scale.setScalar(bp.maxR * (0.25 + (1 - Math.max(0, bp.life / bp.maxL)) * 0.95));
      if (bp.life <= 0) { fxGroup.remove(bp.mesh); S.bloodPops.splice(i, 1); }
    }
    for (let i = S.mushrooms.length - 1; i >= 0; i--) {
      const m = S.mushrooms[i]; m.life -= dt;
      m.mesh.scale.setScalar(0.3 + Math.pow(1 - Math.max(0, m.life / m.maxL), 0.45) * 1.65); m.mesh.rotation.y += dt * 0.4;
      if (m.life <= 0) { fxGroup.remove(m.mesh); S.mushrooms.splice(i, 1); }
    }
    for (let i = S.smokePuffs.length - 1; i >= 0; i--) {
      const sm = S.smokePuffs[i]; sm.life -= dt;
      sm.mesh.position.x += sm.vx * dt; sm.mesh.position.y += sm.vy * dt; sm.mesh.position.z += sm.vz * dt;
      const p = 1 - Math.max(0, sm.life / sm.maxL); sm.mesh.scale.setScalar(sm.maxS * (0.4 + p * 1.4)); sm.mat.opacity = sm.baseOp * (1 - p);
      if (sm.life <= 0) { fxGroup.remove(sm.mesh); sm.mat.dispose(); S.smokePuffs.splice(i, 1); }
    }
    for (let i = S.fireballs.length - 1; i >= 0; i--) {
      const f = S.fireballs[i]; f.life -= dt; f.mesh.position.y += dt * 4.5;
      const p = 1 - Math.max(0, f.life / f.maxL); f.mesh.scale.setScalar(f.maxS * (p < 0.35 ? p / 0.35 : Math.max(0.05, 1 - (p - 0.35) * 1.25)));
      if (f.life <= 0) { fxGroup.remove(f.mesh); S.fireballs.splice(i, 1); }
    }
    for (let i = S.rings.length - 1; i >= 0; i--) {
      const r = S.rings[i]; r.life -= dt; r.mesh.scale.setScalar(2.0 + (1 - Math.max(0, r.life / r.maxL)) * r.maxR);
      if (r.life <= 0) { fxGroup.remove(r.mesh); S.rings.splice(i, 1); }
    }

    // Flush 2048px blood/ash terrain texture & 3D crater vertex normals smoothly!
    surfFlushTimer -= rawDt;
    if (surfDirty && surfFlushTimer <= 0) { surfTex.needsUpdate = true; surfDirty = false; surfFlushTimer = 0.065; }
    terrainNormTimer -= rawDt;
    if (terrainGeoDirty && terrainNormTimer <= 0) {
      terrainGeo.attributes.position.needsUpdate = true;
      terrainGeo.computeVertexNormals();
      terrainGeoDirty = false; terrainNormTimer = 0.16;
    }

    // Rival AI Leaderboard simulation & HUD update
    for (const r of S.rivals) r.kills += r.rate * dt * (0.75 + Math.random() * 0.55);
    lbTimer -= rawDt;
    if (lbTimer <= 0) {
      lbTimer = 0.4;
      const all = [...S.rivals.map((r) => ({ name: r.name, kills: Math.floor(r.kills), me: false })), { name: '⭐ 我', kills: S.kills, me: true }];
      all.sort((a, b) => b.kills - a.kills);
      $('lb-rows').innerHTML = all.map((r, i) => `<div class="lb-row ${r.me ? 'me' : ''}"><span>#${i + 1} ${r.name}</span><span>${r.kills.toLocaleString()}</span></div>`).join('');
    }

    const mm = String(Math.floor(S.timeLeft / 60)).padStart(2, '0');
    const ss = String(Math.floor(S.timeLeft % 60)).padStart(2, '0');
    $('timer-val').textContent = `${mm}:${ss}`;
    $('kills-val').textContent = S.kills.toLocaleString();
    $('funds-val').textContent = '$' + Math.floor(S.funds).toLocaleString();
    $('swarm-val').textContent = String(S.zombies.length + S.bosses.length);
    $('dest-val').textContent = `${S.destroyedBlds}楼 · ${S.destroyedTrees}树`;
    $('gore-val').textContent = `${S.permCorpses.toLocaleString()}存 (${S.renderedCorpses.toLocaleString()}屏显)`;
    $('perf-val').textContent = String(fps);
    $('lv-label').textContent = `军团等级 LV.${S.level}`;
    $('xp-text').textContent = `再屠杀 ${Math.max(0, S.xpNext - S.xp)} 只触发【肉鸽三选一进化】`;
    $('xp-fill').style.width = Math.min(100, (S.xp / S.xpNext) * 100) + '%';
    $('draft-cost').textContent = '$' + S.draftCost;
    $('btn-draft').disabled = S.funds < S.draftCost;
  }

  composer.render();
}

// ==================== 12. BOOTSTRAP ====================
assets.loadAll((pct) => {
  $('load-fill').style.width = Math.round(pct * 100) + '%';
  $('load-status').textContent = `加载 1,600m 随机可破坏世界 + 12 种丧尸 + 6 大自动王牌军团... ${Math.round(pct * 100)}%`;
}).then(() => {
  initInstancedMeshes();
  generateRandomWorld(mapSeed);
  renderStarterCards();
  $('load-status').textContent = '✅ 1,600m×1,600m 随机世界已就绪（4,000+ 活尸 · 30 万永久尸山视锥流式动态渲染）！';
  requestAnimationFrame(tick);
});
