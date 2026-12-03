import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { AssetLibrary } from './assets.js';
import { SFX } from './sfx.js';

// MASSIVE 310m x 88m+ THEATER BATTLEFIELD!
const PLAY_MIN_Z = -195, PLAY_MAX_Z = 105, GATE_Z = 115;
const TOOLS = {
  wall:      { kind: 'build', name: '钢筋防爆墙',   cost: 60,  hp: 540, hw: 2.35, hd: 0.85, r: 0,  tip: '部署混凝土拒马防爆墙 + 铁丝网，可在 300 米大道建立多层纵深防线' },
  launchpad: { kind: 'build', name: '液压弹射板',   cost: 120, hp: 380, hw: 2.1,  hd: 2.1,  r: 4.5, tip: '将尸潮弹飞上天摔成血泥！在跨海大桥可直接弹飞坠入大海！' },
  grinder:   { kind: 'build', name: '工业绞肉滚筒', cost: 180, hp: 440, hw: 2.5,  hd: 1.2,  r: 3.8, tip: '高速带刺钢滚筒把尸群绞成漫天断头/断肢与喷涌血雾！' },
  gatling:   { kind: 'build', name: '防空6管加特林', cost: 220, hp: 400, hw: 2.1,  hd: 2.1,  r: 56, tip: '双联6管机炮超远距压制，枪枪飙血，优先拦截翼魔与炸弹狂魔！' },
  tesla:     { kind: 'build', name: '高压特斯拉电塔', cost: 320, hp: 380, hw: 1.9,  hd: 1.9,  r: 42, tip: '释放高压连锁电弧，把成片尸群电爆碎尸！' },
  tank:      { kind: 'super', name: '派遣M1A2坦克', cost: 200, cd: 2.6, tip: '派出 M1A2 坦克沿 300 米大道逆冲，履带碾出血痕并连发 120mm 榴弹！' },
  airstrike: { kind: 'super', name: '隐身机导弹',   cost: 180, cd: 1.8, tip: '3 架 F-22 隐身机超低空洗地，24 枚导弹炸起滚滚黑烟与漫天断肢！' },
  laser:     { kind: 'super', name: '轨道死星激光', cost: 0,   cd: 0.08, tip: '按住左键自由拖烧！高能光束瞬间气化尸海并留下焦黑弹坑！' },
  swords:    { kind: 'super', name: '万剑归宗天雷', cost: 160, cd: 1.2, tip: '降下 36 道天剑雨 + 雷暴轰击，把地面与空中翼魔全数斩碎！' },
  kaiju:     { kind: 'super', name: '空投22m巨兽',  cost: 380, cd: 4.0, tip: '空投 22 米重装军事巨兽踩碎尸海并倾泻重炮火力！' },
  nuke:      { kind: 'super', name: '战术核弹 NUKE', cost: 450, cd: 4.5, tip: '战术核打击 + 巨型火焰黑烟蘑菇云 + 65 米冲击波，半条大道化为焦土血海！' },
};

const $ = (id) => document.getElementById(id);

// ==================== 1. GRITTY DAYLIGHT-DUSK REALISTIC RENDERER (ZERO LIGHT POLLUTION!) ====================
const canvas = $('gl-canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.02;

const scene = new THREE.Scene();
// Realistic smoky overcast warzone sky (World War Z / Battlefield gritty realism — NO neon darkness!)
scene.background = new THREE.Color(0x636c74);
scene.fog = new THREE.FogExp2(0x5b636b, 0.0022);

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.06).texture;

const camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.5, 950);

// Ultra-subtle fire-only bloom: threshold 1.85 means ZERO neon glow on buildings/units/ground!
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.16, 0.25, 1.85);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());

// Gritty natural daylight sun + overcast sky fill
const hemi = new THREE.HemisphereLight(0xaabed0, 0x3b352f, 1.05);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xfff0d8, 2.55);
sun.position.set(-75, 115, 55);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.near = 15;
sun.shadow.camera.far = 360;
sun.shadow.camera.left = -115;
sun.shadow.camera.right = 115;
sun.shadow.camera.top = 115;
sun.shadow.camera.bottom = -115;
sun.shadow.bias = -0.0005;
scene.add(sun);
scene.add(sun.target);

const flashLight = new THREE.PointLight(0xff842c, 0, 90, 1.6);
flashLight.position.set(0, -30, 0);
scene.add(flashLight);

const mapGroup = new THREE.Group();
const entityGroup = new THREE.Group();
const fxGroup = new THREE.Group();
const corpseGroup = new THREE.Group();
scene.add(mapGroup, corpseGroup, entityGroup, fxGroup);

// Clean subtle white tactical reticle (NO bright neon cyan glow!)
const targetRing = new THREE.Mesh(
  new THREE.RingGeometry(0.90, 1.0, 44),
  new THREE.MeshBasicMaterial({ color: 0xffe4b5, side: THREE.DoubleSide, transparent: true, opacity: 0.65, depthWrite: false })
);
targetRing.rotation.x = -Math.PI / 2;
targetRing.position.y = 0.26;
targetRing.visible = false;
scene.add(targetRing);

// Tactical thermal orbital beam (focused white-amber heat beam, restrained opacity)
const laserGroup = new THREE.Group();
const laserOuter = new THREE.Mesh(
  new THREE.CylinderGeometry(2.4, 2.4, 110, 16, 1, true),
  new THREE.MeshBasicMaterial({ color: 0xff9a3c, transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
);
laserOuter.position.y = 55;
const laserCore = new THREE.Mesh(
  new THREE.CylinderGeometry(0.85, 0.85, 110, 12),
  new THREE.MeshBasicMaterial({ color: 0xfff6e0, transparent: true, opacity: 0.88, depthWrite: false })
);
laserCore.position.y = 55;
laserGroup.add(laserOuter, laserCore);
laserGroup.visible = false;
scene.add(laserGroup);

const decalGeo = new THREE.PlaneGeometry(1, 1);
decalGeo.rotateX(-Math.PI / 2);
const sphereGeo = new THREE.SphereGeometry(1, 12, 8);
const boxGeo = new THREE.BoxGeometry(1, 1, 1);
const ringGeo = new THREE.RingGeometry(0.88, 1.0, 36);
ringGeo.rotateX(-Math.PI / 2);
const swordGeo = new THREE.BoxGeometry(0.28, 4.2, 0.14);

const assets = new AssetLibrary();
const sfx = new SFX();

// ==================== 2. GAME STATE ====================
const S = {
  running: false, over: false, elapsed: 0,
  mapId: 'city', roadHalf: 44, tool: 'grinder',
  funds: 3800, gateHp: 1600, gateMax: 1600, wave: 1, waveT: 15, kills: 0, combo: 0, comboT: 0,
  cd: { tank: 0, airstrike: 0, laser: 0, swords: 0, kaiju: 0, nuke: 0 },
  camTx: 0, camTz: 28, camYaw: 0, camPitch: 0.72, camDist: 86, camShake: 0,
  aimX: 0, aimZ: 28, leftHold: false, rightDrag: false, lastM: { x: 0, y: 0 },
  keys: new Set(),
  nukeFlash: 0, bloodVig: 0, flashLife: 0,
  zombies: [], boss: null, defs: [], fuelTanks: [], tanks: [], jets: [], missiles: [], shells: [],
  nukes: [], mushrooms: [], rings: [], bolts: [], rains: [], mechs: [], fireballs: [], sparks: [],
  smokePuffs: [], gibs: [], groundedCorpses: [], decals: [], acidPools: [], burningWrecks: [],
};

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
  S.kills += n; S.combo += n; S.comboT = 3.4;
  $('combo-box').classList.remove('hidden');
  $('combo-num').textContent = 'x' + S.combo;
  $('combo-num').classList.add('pop');
  clearTimeout(popTimer);
  popTimer = setTimeout(() => $('combo-num').classList.remove('pop'), 90);
  $('combo-rank').textContent = S.combo >= 600 ? '☢️ SLAUGHTER GOD!!' : S.combo >= 250 ? '🩸 BLOODBATH!!' : S.combo >= 100 ? '🔥 CARNAGE!!' : S.combo >= 30 ? '💥 BRUTAL!' : 'MULTI KILL';
}

function triggerFlash(x, y, z, hex, intensity = 28, dur = 0.20) {
  flashLight.position.set(x, y, z);
  flashLight.color.setHex(hex);
  flashLight.intensity = intensity;
  S.flashLife = Math.max(S.flashLife, dur);
}

// ==================== 3. HEAVY VISCERAL GORE, PERSISTENT CORPSES & REALISTIC SMOKE ====================
function spawnDecal(x, z, size, type = 'blood') {
  if (S.decals.length >= 900) {
    const old = S.decals.shift();
    fxGroup.remove(old);
  }
  const mat = type === 'crater'
    ? assets.mats.craterDecal
    : assets.bloodMats[Math.floor(Math.random() * assets.bloodMats.length)];
  const m = new THREE.Mesh(decalGeo, mat);
  m.receiveShadow = true;
  m.position.set(x, 0.05 + (S.decals.length % 24) * 0.002, z);
  m.rotation.y = Math.random() * Math.PI * 2;
  m.scale.set(size * (0.85 + Math.random() * 0.35), 1, size * (0.85 + Math.random() * 0.35));
  fxGroup.add(m);
  S.decals.push(m);
}

function spawnAcidPool(x, z, r = 5.4, dur = 6.5) {
  const m = new THREE.Mesh(decalGeo, assets.mats.acidDecal);
  m.position.set(x, 0.09, z);
  m.rotation.y = Math.random() * Math.PI * 2;
  m.scale.set(r * 2, 1, r * 2);
  fxGroup.add(m);
  S.acidPools.push({ mesh: m, x, z, r, life: dur });
}

function spawnSmoke(x, y, z, scale = 4.5, isBloodMist = false, life = 1.8) {
  if (S.smokePuffs.length >= 160) {
    const old = S.smokePuffs.shift();
    fxGroup.remove(old.mesh);
  }
  const mat = (isBloodMist ? assets.mats.bloodMist : assets.mats.smokeDark).clone();
  const sp = new THREE.Sprite(mat);
  sp.position.set(x, y, z);
  sp.scale.setScalar(scale * 0.45);
  fxGroup.add(sp);
  S.smokePuffs.push({
    mesh: sp, mat, maxS: scale, life, maxL: life,
    vx: (Math.random() - 0.5) * (isBloodMist ? 6.0 : 2.8),
    vy: isBloodMist ? (2.2 + Math.random() * 3.0) : (4.5 + Math.random() * 4.0),
    vz: (Math.random() - 0.5) * (isBloodMist ? 6.0 : 2.8),
    baseOp: isBloodMist ? 0.78 : 0.68,
  });
}

function spawnBloodDroplet(x, y, z, spd = 16) {
  if (S.sparks.length >= 260) return;
  const m = new THREE.Mesh(sphereGeo, new THREE.MeshStandardMaterial({ color: 0x5c0306, roughness: 0.1 }));
  m.scale.set(0.16, 0.16, 0.28);
  m.position.set(x, y, z);
  fxGroup.add(m);
  const a = Math.random() * Math.PI * 2, s = (0.35 + Math.random() * 0.95) * spd;
  S.sparks.push({ mesh: m, vx: Math.cos(a) * s, vy: 5 + Math.random() * 14, vz: Math.sin(a) * s, life: 0.45 + Math.random() * 0.35, isBlood: true });
}

function spawnHitSpurt(x, y, z) {
  spawnDecal(x + (Math.random() - 0.5) * 1.6, z + (Math.random() - 0.5) * 1.6, 1.4 + Math.random() * 1.6, 'blood');
  for (let i = 0; i < 4; i++) spawnBloodDroplet(x, y, z, 13);
  if (Math.random() < 0.45) spawnSmoke(x, y, z, 2.2, true, 0.55);
}

const GIB_KEYS = ['gib_head', 'gib_torso', 'gib_limb', 'gore_gib'];
function spawnDismemberment(x, y, z, parts = 4, force = 16, persist = true) {
  // Multiple layered arterial pools
  spawnDecal(x, z, 3.6 + Math.random() * 3.0, 'blood');
  spawnDecal(x + (Math.random() - 0.5) * 2.8, z + (Math.random() - 0.5) * 2.8, 2.2 + Math.random() * 2.4, 'blood');
  spawnSmoke(x, Math.max(1.0, y), z, 3.8 + Math.random() * 2.2, true, 0.85);

  for (let i = 0; i < parts; i++) {
    if (S.gibs.length >= 220) {
      const old = S.gibs.shift();
      fxGroup.remove(old.mesh);
    }
    const key = GIB_KEYS[i < 3 ? i : Math.floor(Math.random() * GIB_KEYS.length)];
    const g = assets.cloneModel(key);
    const sc = key === 'gore_gib' ? (0.85 + Math.random() * 0.9) : (0.95 + Math.random() * 0.25);
    g.scale.setScalar(sc);
    g.position.set(x + (Math.random() - 0.5) * 0.6, Math.max(0.5, y + Math.random() * 0.8), z + (Math.random() - 0.5) * 0.6);
    fxGroup.add(g);
    const a = Math.random() * Math.PI * 2, sp = (0.35 + Math.random() * 0.95) * force;
    S.gibs.push({
      mesh: g, vx: Math.cos(a) * sp, vy: 6 + Math.random() * force * 0.72, vz: Math.sin(a) * sp,
      sx: (Math.random() - 0.5) * 18, sz: (Math.random() - 0.5) * 18,
      bounces: 0, persist: persist && i < 2, life: 3.0 + Math.random() * 1.5,
    });
  }
  for (let i = 0; i < parts * 3; i++) spawnBloodDroplet(x, Math.max(0.8, y), z, force * 0.9);
  sfx.splat();
}

function spawnFireball(x, y, z, maxS, hex = 0xff5a14) {
  if (S.fireballs.length >= 65) {
    const old = S.fireballs.shift();
    fxGroup.remove(old.mesh);
  }
  const m = new THREE.Mesh(sphereGeo, new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 0.82, depthWrite: false }));
  m.position.set(x, y, z);
  m.scale.setScalar(0.5);
  fxGroup.add(m);
  S.fireballs.push({ mesh: m, maxS, life: 0.34, maxL: 0.34 });

  // Gritty black-gray billowing warzone smoke accompanies EVERY blast!
  spawnSmoke(x + (Math.random() - 0.5) * 2.5, y + 1.5, z + (Math.random() - 0.5) * 2.5, maxS * 2.2, false, 2.2 + Math.random());
}

function spawnRing(x, z, maxR, hex = 0xd9b890) {
  const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }));
  m.position.set(x, 0.32, z);
  fxGroup.add(m);
  S.rings.push({ mesh: m, maxR, life: 0.48, maxL: 0.48 });
}

function spawnLightning(from, to, hex = 0xb8e4ff) {
  const pts = [from.clone()];
  for (let i = 1; i < 6; i++) {
    const p = from.clone().lerp(to, i / 6);
    p.x += (Math.random() - 0.5) * 1.8;
    p.y += (Math.random() - 0.5) * 1.2;
    p.z += (Math.random() - 0.5) * 1.8;
    pts.push(p);
  }
  pts.push(to.clone());
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: hex }));
  fxGroup.add(line);
  S.bolts.push({ mesh: line, life: 0.14 });
}

// ==================== 4. MASSIVE 310m x 88m+ REALISTIC BATTLEFIELD MAPS ====================
function clearGroup(g) {
  while (g.children.length) g.remove(g.children[0]);
}

function addRoadMarkings(isRunway) {
  const wMat = new THREE.MeshStandardMaterial({ color: 0xbec4c8, roughness: 0.78 });
  const yMat = new THREE.MeshStandardMaterial({ color: 0xc29224, roughness: 0.75 });
  if (isRunway) {
    for (let z = -220; z <= 115; z += 18) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.04, 9.5), wMat);
      m.position.set(0, 0.02, z);
      mapGroup.add(m);
    }
    for (const sx of [-48, 48]) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.04, 380), yMat);
      s.position.set(sx, 0.02, -45);
      mapGroup.add(s);
    }
  } else {
    // 12-lane metropolitan boulevard markings!
    for (const sx of [-0.45, 0.45]) {
      const dl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.04, 380), yMat);
      dl.position.set(sx, 0.02, -45);
      mapGroup.add(dl);
    }
    for (const sx of [-11, 11, -22, 22, -33, 33]) {
      for (let z = -220; z <= 110; z += 14) {
        const dash = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.04, 6.0), wMat);
        dash.position.set(sx, 0.02, z);
        mapGroup.add(dash);
      }
    }
  }
}

function addFortifiedGate(span) {
  const px = span * 0.5 + 5;
  for (const sx of [-px, px]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(14, 14, 9), assets.mats.concrete);
    p.position.set(sx, 7, GATE_Z);
    p.castShadow = true; p.receiveShadow = true;
    mapGroup.add(p);
  }
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(span + 20, 3.6, 6.2), assets.mats.steel);
  lintel.position.set(0, 12.2, GATE_Z);
  lintel.castShadow = true;
  mapGroup.add(lintel);

  // Gritty yellow-black painted defense stop line (NO neon green laser!)
  const stopLine = new THREE.Mesh(new THREE.BoxGeometry(span, 0.08, 1.4), new THREE.MeshStandardMaterial({ color: 0xb88618, roughness: 0.72 }));
  stopLine.position.set(0, 0.04, GATE_Z - 3.5);
  mapGroup.add(stopLine);
}

function buildMap(mid) {
  clearGroup(mapGroup);
  S.fuelTanks = [];
  S.burningWrecks = [];
  S.mapId = mid;

  if (mid === 'bridge') {
    S.roadHalf = 42.0;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(92, 1.4, 420), assets.makeRoadMaterial(false));
    deck.position.set(0, -0.7, -45);
    deck.receiveShadow = true;
    mapGroup.add(deck);
    addRoadMarkings(false);

    for (const sx of [-45.5, 45.5]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.5, 420), assets.mats.concrete);
      rail.position.set(sx, 0.75, -45);
      rail.castShadow = true; rail.receiveShadow = true;
      mapGroup.add(rail);
    }

    const ocean = new THREE.Mesh(new THREE.PlaneGeometry(980, 920, 72, 72), assets.mats.ocean);
    ocean.rotation.x = -Math.PI / 2;
    ocean.position.set(0, -18, -45);
    mapGroup.add(ocean);

    for (const tz of [-155, -45, 65]) {
      const tw = assets.cloneModel('bridge_tower');
      tw.position.set(0, 0, tz);
      mapGroup.add(tw);
    }
    // Abandoned wrecks along bridge deck
    for (const [cx, cz, ry, hex] of [[-24, -120, 0.5, 0x8e3c32], [28, -80, -0.6, 0x3b5872], [-18, -20, 1.1, 0x6c7278], [22, 35, -0.4, 0x8a6428]]) {
      const c = assets.cloneModel('car_wreck', hex);
      c.position.set(cx, 0, cz); c.rotation.y = ry;
      mapGroup.add(c);
      S.burningWrecks.push({ x: cx, z: cz });
    }
    addFortifiedGate(86);
  } else if (mid === 'airport') {
    S.roadHalf = 52.0;
    const runway = new THREE.Mesh(new THREE.BoxGeometry(240, 0.8, 420), assets.makeRoadMaterial(true));
    runway.position.set(0, -0.4, -45);
    runway.receiveShadow = true;
    mapGroup.add(runway);
    addRoadMarkings(true);

    // Massive concrete airport terminal on East side
    const term = new THREE.Mesh(new THREE.BoxGeometry(32, 20, 240), assets.mats.concrete);
    term.position.set(78, 10, -45);
    term.castShadow = true; term.receiveShadow = true;
    mapGroup.add(term);

    const glass = new THREE.Mesh(new THREE.BoxGeometry(0.8, 13, 224), new THREE.MeshStandardMaterial({ color: 0x162834, roughness: 0.14, metalness: 0.72 }));
    glass.position.set(61.8, 11, -45);
    mapGroup.add(glass);

    const atc = assets.cloneModel('airport_tower');
    atc.position.set(-76, 0, -90);
    mapGroup.add(atc);

    for (const hz of [-150, 25]) {
      const hangar = new THREE.Mesh(new THREE.CylinderGeometry(18, 18, 46, 18), assets.mats.steel);
      hangar.rotation.x = Math.PI / 2;
      hangar.position.set(-80, 6, hz);
      hangar.castShadow = true;
      mapGroup.add(hangar);
    }

    // 8 Chain-Detonating Giant Aviation Fuel Tanks spread across the huge apron!
    const tankLocs = [
      [-36, -150], [36, -135], [-38, -80], [38, -65],
      [-36, -10],  [36, 5],    [-38, 52],  [38, 62],
    ];
    for (const [fx, fz] of tankLocs) {
      const ft = assets.cloneModel('fuel_tank');
      ft.position.set(fx, 0, fz);
      mapGroup.add(ft);
      S.fuelTanks.push({ mesh: ft, x: fx, z: fz, hp: 140, alive: true });
    }
    addFortifiedGate(100);
  } else {
    // MASSIVE 12-LANE METROPOLITAN AVENUE (88m wide x 310m playable depth!)
    S.roadHalf = 44.0;
    const road = new THREE.Mesh(new THREE.BoxGeometry(240, 0.8, 440), assets.makeRoadMaterial(false));
    road.position.set(0, -0.4, -45);
    road.receiveShadow = true;
    mapGroup.add(road);
    addRoadMarkings(false);

    // Sidewalk curbs
    for (const sx of [-45.5, 45.5]) {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.55, 420), assets.mats.concrete);
      curb.position.set(sx, 0.25, -45);
      curb.receiveShadow = true;
      mapGroup.add(curb);
    }

    // 2 Massive Concrete Highway Overpasses spanning the 88m avenue!
    for (const oz of [-125, -18]) {
      const ov = assets.cloneModel('highway_overpass');
      ov.position.set(0, 0, oz);
      mapGroup.add(ov);
    }

    // 32 Detailed Architectural High-Rises lining both sides for 380 meters!
    for (let i = 0; i < 16; i++) {
      const z = -225 + i * 24;
      [-60, 60].forEach((x, si) => {
        const b = assets.cloneModel('city_building');
        b.position.set(x, 0, z);
        b.scale.set(1.15, 0.9 + ((i * 7 + si * 3) % 6) * 0.22, 1.15);
        if (si === 1) b.rotation.y = Math.PI;
        mapGroup.add(b);
      });
    }

    // 14 Abandoned & Smoking Vehicle Wrecks along the avenue
    const cars = [
      [-32, -165, 0.4, 0x8c3a32], [24, -148, -0.7, 0x3b5870], [-14, -110, 1.1, 0x6e747a],
      [34, -92, 0.25, 0x8e6628], [-34, -60, -0.5, 0x34644e], [18, -42, 0.85, 0x7c3434],
      [-26, -4, 0.3, 0x525860], [32, 14, -0.9, 0x82442e], [-30, 42, 0.6, 0x3c5266],
      [26, 62, -0.3, 0x6a6e72],
    ];
    for (let i = 0; i < cars.length; i++) {
      const [cx, cz, ry, hex] = cars[i];
      const c = assets.cloneModel('car_wreck', hex);
      c.position.set(cx, 0, cz); c.rotation.y = ry;
      mapGroup.add(c);
      if (i % 2 === 0) S.burningWrecks.push({ x: cx, z: cz });
    }
    addFortifiedGate(88);
  }
}

// ==================== 5. DEFENSES, SUPERWEAPONS & 8 ZOMBIE ARCHETYPES ====================
function canPlace(x, z, spec) {
  if (Math.abs(x) > S.roadHalf - 2.0 || z < PLAY_MIN_Z + 12 || z > PLAY_MAX_Z) return false;
  for (const d of S.defs) {
    if (Math.abs(x - d.x) < d.hw + spec.hw - 0.35 && Math.abs(z - d.z) < d.hd + spec.hd - 0.35) return false;
  }
  return true;
}

function placeDefense(type, x, z, free = false) {
  const spec = TOOLS[type];
  if (!free && (S.funds < spec.cost || !canPlace(x, z, spec))) return false;
  if (!free) { S.funds -= spec.cost; sfx.build(); }

  const group = new THREE.Group();
  group.position.set(x, 0, z);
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

function spawnZombie(type, x, z) {
  if (S.zombies.length >= 460) return;
  const spec = {
    walker:   { m: 'zombie_walker', hp: 85,  spd: 8.0 + Math.random() * 2.8,  r: 0.65, dmg: 26,  rw: 14, y: 0, tint: null },
    sprinter: { m: 'zombie_walker', hp: 70,  spd: 14.5 + Math.random() * 2.8, r: 0.60, dmg: 34,  rw: 18, y: 0, tint: 0xb87474 },
    boomer:   { m: 'zombie_boomer', hp: 130, spd: 6.2 + Math.random() * 1.4,  r: 1.05, dmg: 44,  rw: 32, y: 0, tint: null },
    leaper:   { m: 'zombie_leaper', hp: 130, spd: 12.0 + Math.random() * 2.0, r: 0.75, dmg: 55,  rw: 38, y: 0, tint: null },
    ram:      { m: 'zombie_ram',    hp: 680, spd: 5.5 + Math.random() * 1.0,  r: 1.55, dmg: 145, rw: 85, y: 0, tint: null },
    bomber:   { m: 'zombie_bomber', hp: 100, spd: 12.8 + Math.random() * 1.8, r: 0.75, dmg: 260, rw: 45, y: 0, tint: null },
    flyer:    { m: 'zombie_flyer',  hp: 95,  spd: 13.5 + Math.random() * 2.2, r: 1.0,  dmg: 38,  rw: 35, y: 11 + Math.random() * 5, tint: null },
  }[type];

  const mesh = assets.cloneModel(spec.m, spec.tint);
  mesh.position.set(x, spec.y, z);
  mesh.rotation.y = Math.PI;
  entityGroup.add(mesh);

  S.zombies.push({
    type, mesh, x, y: spec.y, baseY: spec.y, z, vx: 0, vy: 0, vz: 0,
    hp: spec.hp, spd: spec.spd, r: spec.r, dmg: spec.dmg, rw: spec.rw,
    flying: false, flyL: 0, spinX: 0, spinZ: 0, atkCd: Math.random() * 0.4,
    jumpY: 0, jumpV: 0, ph: Math.random() * Math.PI * 2,
  });
}

function spawnMixedWave(mult = 1) {
  const rw = S.roadHalf * 1.88;
  for (const [t, cnt] of [
    ['walker', Math.floor(66 * mult)], ['sprinter', Math.floor(28 * mult)],
    ['boomer', Math.floor(12 * mult)], ['leaper', Math.floor(12 * mult)],
    ['ram', Math.floor(7 * mult)], ['bomber', Math.floor(10 * mult)], ['flyer', Math.floor(10 * mult)],
  ]) {
    for (let i = 0; i < cnt; i++) spawnZombie(t, (Math.random() - 0.5) * rw, -145 - Math.random() * 75);
  }
}

function spawnBoss() {
  if (S.boss) { feed('☠ 16 米血肉尸王已在场中肆虐！', 'danger'); return; }
  const m = assets.cloneModel('zombie_boss');
  m.position.set(0, 0, -185);
  m.rotation.y = Math.PI;
  entityGroup.add(m);
  S.boss = { mesh: m, x: 0, z: -185, hp: 14000, maxHp: 14000 };
  sfx.roar();
  S.camShake = 1.3;
  feed('🚨 16 米骨肋血肉尸王 BOSS 踏碎 300 米大道而来！', 'danger');
}

function killZombie(zb, vx, vy, vz, gibs = 4) {
  if (zb.flying) return;
  zb.flying = true;
  zb.flyL = 0.01; // Instant gruesome dismemberment — zombie explodes into flying severed head/torso/limbs!
  S.funds += zb.rw;
  S.bloodVig = Math.min(0.95, S.bloodVig + 0.065);
  const spd = Math.max(12, Math.min(28, Math.hypot(vx, vy, vz) * 0.55));
  spawnDismemberment(zb.x, Math.max(0.6, zb.y), zb.z, gibs, spd, true);

  if (zb.type === 'boomer') {
    spawnAcidPool(zb.x, zb.z, 5.5, 6.5);
    aoeBlast(zb.x, zb.z, 10, 240, 24, 0x628a24, false, true);
  } else if (zb.type === 'bomber') {
    aoeBlast(zb.x, zb.z, 11, 280, 26, 0xff5a18, true, true);
  }
}

function detonateFuelTank(ft) {
  if (!ft.alive) return;
  ft.alive = false;
  mapGroup.remove(ft.mesh);
  sfx.nuke();
  S.camShake = Math.max(S.camShake, 1.5);
  triggerFlash(ft.x, 10, ft.z, 0xff6e1e, 55, 0.55);
  spawnRing(ft.x, ft.z, 34, 0xd8a878);
  spawnDecal(ft.x, ft.z, 20, 'crater');
  for (let k = 0; k < 5; k++) spawnSmoke(ft.x + (Math.random() - 0.5) * 8, 4 + k * 2, ft.z + (Math.random() - 0.5) * 8, 14, false, 3.6);
  aoeBlast(ft.x, ft.z, 32, 1600, 42, 0xff5a14, true, true);
  feed('💥 机场巨型储油罐引爆！黑烟火海吞噬周边尸潮！', 'amber');
}

function destroyBoss() {
  if (!S.boss) return;
  const bx = S.boss.x, bz = S.boss.z;
  spawnDismemberment(bx, 5, bz, 26, 28, true);
  spawnDecal(bx, bz, 18, 'crater');
  spawnRing(bx, bz, 32, 0x9e1c20);
  entityGroup.remove(S.boss.mesh);
  S.boss = null;
  S.funds += 1800;
  addKills(45);
  sfx.nuke();
  S.camShake = 1.6;
  feed('🏆 16 米血肉尸王被彻底肢解轰碎！奖励 $1,800！', 'green');
}

function aoeBlast(cx, cz, rad, dmg, force, hex, hitsAir = true, makeCrater = true) {
  spawnFireball(cx, 1.6, cz, Math.max(2.6, Math.min(16, rad * 0.42)), hex);
  if (makeCrater && rad >= 6) spawnDecal(cx, cz, Math.max(6, Math.min(22, rad * 0.9)), 'crater');

  for (const ft of S.fuelTanks) {
    if (ft.alive && Math.hypot(ft.x - cx, ft.z - cz) < rad + 5.0) {
      ft.hp -= dmg;
      if (ft.hp <= 0) detonateFuelTank(ft);
    }
  }

  let k = 0;
  for (const zb of S.zombies) {
    if (zb.flying) continue;
    if (zb.type === 'flyer' && !hitsAir) continue;
    const dx = zb.x - cx, dz = zb.z - cz, d = Math.hypot(dx, dz);
    if (d < rad + zb.r) {
      zb.hp -= dmg;
      if (zb.hp <= 0) {
        const sc = force / Math.max(1.2, d);
        killZombie(zb, dx * sc * 0.8, force * 0.85 + Math.random() * 10, dz * sc * 0.8, rad < 22 ? 4 : 3);
        k++;
      } else {
        spawnHitSpurt(zb.x, zb.y + 1.1, zb.z);
      }
    }
  }
  if (S.boss && Math.hypot(S.boss.x - cx, S.boss.z - cz) < rad + 6.5) {
    S.boss.hp -= dmg;
    spawnHitSpurt(S.boss.x, 6, S.boss.z);
    if (S.boss.hp <= 0) destroyBoss();
  }
  addKills(k);
}

function spawnMushroom(x, z) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 4.2, 34, 16), new THREE.MeshStandardMaterial({ color: 0x3b2a22, emissive: 0xcc4410, emissiveIntensity: 0.7, roughness: 0.95 }));
  stem.position.y = 17;
  const cap = new THREE.Mesh(new THREE.SphereGeometry(18, 18, 12), new THREE.MeshStandardMaterial({ color: 0x453228, emissive: 0xff6e1a, emissiveIntensity: 0.9, roughness: 0.9 }));
  cap.position.y = 35; cap.scale.set(1.3, 0.65, 1.3);
  g.add(stem, cap);
  fxGroup.add(g);
  for (let k = 0; k < 8; k++) spawnSmoke(x + (Math.random() - 0.5) * 18, 8 + k * 4, z + (Math.random() - 0.5) * 18, 22, false, 4.5);
  S.mushrooms.push({ mesh: g, life: 4.5, maxL: 4.5 });
}

function triggerTool(x, z) {
  const sp = TOOLS[S.tool];
  if (sp.kind === 'build') {
    if (!placeDefense(S.tool, x, z, false)) feed('无法部署：资金不足或位置重叠！', 'danger');
    return;
  }
  if (S.tool === 'laser') return;
  if (S.cd[S.tool] > 0 || S.funds < sp.cost) { feed('资金不足或冷却中！', 'danger'); return; }
  S.funds -= sp.cost;
  S.cd[S.tool] = sp.cd;

  if (S.tool === 'tank') {
    const m = assets.cloneModel('tank_m1a2');
    m.position.set(x, 0, PLAY_MAX_Z);
    entityGroup.add(m);
    S.tanks.push({ mesh: m, x, z: PLAY_MAX_Z, fireCd: 0.25, life: 22, treadT: 0 });
    sfx.boom(1.1);
    feed('🚜 M1A2 主战坦克发车！全速碾压 300 米大道并连发 120mm 高爆炮！', 'amber');
  } else if (S.tool === 'airstrike') {
    sfx.jet();
    for (let j = 0; j < 3; j++) {
      const m = assets.cloneModel('fighter_jet');
      m.scale.setScalar(1.5);
      const jx = Math.max(-S.roadHalf + 4, Math.min(S.roadHalf - 4, x + (j - 1) * 16));
      m.position.set(jx, 34, GATE_Z + 35 + j * 18);
      entityGroup.add(m);
      S.jets.push({ mesh: m, x: jx, z: GATE_Z + 35 + j * 18, tx: x, tz: z, dropped: false });
    }
    feed('✈️ F-22 隐身机编队超低空俯冲！24 枚重磅导弹洗地！', 'amber');
  } else if (S.tool === 'swords') {
    sfx.swords();
    const blades = [];
    const sMat = new THREE.MeshStandardMaterial({ color: 0xcfd8e0, metalness: 0.9, roughness: 0.2, emissive: 0x3a6a80, emissiveIntensity: 0.5 });
    for (let i = 0; i < 36; i++) {
      const bx = x + (Math.random() - 0.5) * 34, bz = z + (Math.random() - 0.5) * 34, by = 32 + Math.random() * 44;
      const sm = new THREE.Mesh(swordGeo, sMat);
      sm.position.set(bx, by, bz);
      fxGroup.add(sm);
      blades.push({ mesh: sm, x: bx, y: by, z: bz, hit: false });
    }
    S.rains.push({ blades, life: 1.4 });
    spawnLightning(new THREE.Vector3(x, 76, z), new THREE.Vector3(x, 0.5, z), 0xdbeeff);
    aoeBlast(x, z, 22, 680, 28, 0xff7a28, true, true);
    feed('⚔️ 万剑归宗天雷斩落！成片尸海被彻底切碎！', 'green');
  } else if (S.tool === 'kaiju') {
    const m = assets.cloneModel('kaiju_mech');
    m.position.set(x, 72, z);
    entityGroup.add(m);
    S.mechs.push({ mesh: m, x, y: 72, z, land: false, life: 28, bCd: 1.6, bT: 0, step: 0 });
    sfx.roar();
    feed('🤖 22 米重装军事巨兽空投降临！踩碎尸群并倾泻重炮！', 'cyan');
  } else if (S.tool === 'nuke') {
    const wh = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.6, 6, 12), new THREE.MeshStandardMaterial({ color: 0x2d3238, metalness: 0.8, roughness: 0.35 }));
    wh.position.set(x, 120, z);
    fxGroup.add(wh);
    S.nukes.push({ mesh: wh, x, y: 120, z });
    feed('☢️ 战术核弹已投放！准备迎接 65 米核爆冲击波！', 'danger');
  }
}

// ==================== 6. MATCH RESET & INPUT ====================
function resetMatch() {
  clearGroup(entityGroup);
  clearGroup(fxGroup);
  clearGroup(corpseGroup);
  S.zombies = []; S.boss = null; S.defs = []; S.tanks = []; S.jets = [];
  S.missiles = []; S.shells = []; S.nukes = []; S.mushrooms = []; S.rings = [];
  S.bolts = []; S.rains = []; S.mechs = []; S.fireballs = []; S.sparks = [];
  S.smokePuffs = []; S.gibs = []; S.groundedCorpses = []; S.decals = []; S.acidPools = [];
  buildMap(S.mapId);

  S.over = false; S.elapsed = 0; S.funds = 3800; S.gateHp = 1600; S.gateMax = 1600;
  S.wave = 1; S.waveT = 15; S.kills = 0; S.combo = 0; S.comboT = 0;
  S.nukeFlash = 0; S.bloodVig = 0;
  for (const k in S.cd) S.cd[k] = 0;
  $('combo-box').classList.add('hidden');
  $('gameover-overlay').classList.add('hidden');

  // Pre-build a multi-layered realistic killbox across the massive 88m avenue!
  for (const wx of [-24, -14, 14, 24]) placeDefense('wall', wx, 10, true);
  placeDefense('launchpad', -4.5, 10, true);
  placeDefense('launchpad',  4.5, 10, true);
  for (const gx of [-18, -6, 6, 18]) placeDefense('grinder', gx, 28, true);
  for (const tx of [-28, 0, 28]) placeDefense('gatling', tx, 48, true);
  placeDefense('tesla', -14, 62, true);
  placeDefense('tesla',  14, 62, true);

  spawnMixedWave(1.3);
  feed('🩸 第 1 波 8 种高危血潮沿 300 米大道涌来！纵深防线全线开火！', 'danger');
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
      city: '🏙 切换至【300m 都市 12 车道高速大道】—— 双立交桥 + 32 栋写实高楼',
      bridge: '🌉 切换至【300m 跨海巨型悬索大桥】—— 弹射板把尸群直接弹飞坠海！',
      airport: '✈️ 切换至【300m 末日国际机场】—— 8 座巨型航空储油罐连环引爆！',
    };
    feed(msgs[mid], 'cyan');
  } else {
    buildMap(mid);
  }
}

document.querySelectorAll('.tool-btn').forEach((b) => b.addEventListener('click', () => selectTool(b.dataset.tool)));
document.querySelectorAll('.map-btn').forEach((b) => b.addEventListener('click', () => selectMap(b.dataset.map)));
$('btn-horde').addEventListener('click', () => { if (!S.running || S.over) return; spawnMixedWave(1.3); feed('🧟 空投 +200 混合高攻血潮！', 'danger'); });
$('btn-boss').addEventListener('click', () => { if (!S.running || S.over) return; spawnBoss(); });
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
    S.aimX = Math.max(-S.roadHalf + 2, Math.min(S.roadHalf - 2, hitPt.x));
    S.aimZ = Math.max(PLAY_MIN_Z, Math.min(PLAY_MAX_Z, hitPt.z));
  }
}

canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('pointerdown', (e) => {
  sfx.unlock();
  updateAim(e);
  if (e.button === 2) { S.rightDrag = true; S.lastM = { x: e.clientX, y: e.clientY }; return; }
  if (e.button === 0 && S.running && !S.over) { S.leftHold = true; triggerTool(S.aimX, S.aimZ); }
});
window.addEventListener('pointermove', (e) => {
  if (S.rightDrag) {
    S.camYaw -= (e.clientX - S.lastM.x) * 0.005;
    S.camPitch = Math.max(0.24, Math.min(1.36, S.camPitch + (e.clientY - S.lastM.y) * 0.004));
    S.lastM = { x: e.clientX, y: e.clientY };
  }
  updateAim(e);
});
window.addEventListener('pointerup', (e) => { if (e.button === 0) S.leftHold = false; if (e.button === 2) S.rightDrag = false; });
canvas.addEventListener('wheel', (e) => { S.camDist = Math.max(18, Math.min(175, S.camDist + e.deltaY * 0.08)); }, { passive: true });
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

// ==================== 7. MAIN SIMULATION & RENDER LOOP ====================
let lastT = performance.now(), fpsFrames = 0, fpsAcc = 0, fps = 60, wreckSmokeT = 0;
const shellMat = new THREE.MeshBasicMaterial({ color: 0xffe090 });
const missileMat = new THREE.MeshStandardMaterial({ color: 0x454b52, metalness: 0.7, roughness: 0.35 });

function tick(now) {
  requestAnimationFrame(tick);
  const dt = Math.min(0.05, (now - lastT) * 0.001);
  lastT = now;
  fpsFrames++; fpsAcc += dt;
  if (fpsAcc >= 0.5) { fps = Math.round(fpsFrames / fpsAcc); fpsFrames = 0; fpsAcc = 0; }

  assets.oceanUniforms.uTime.value = now * 0.001;

  // Ambient smoke rising from burnt-out wrecks on the battlefield
  wreckSmokeT -= dt;
  if (wreckSmokeT <= 0 && S.burningWrecks.length > 0) {
    wreckSmokeT = 0.55;
    const w = S.burningWrecks[Math.floor(Math.random() * S.burningWrecks.length)];
    spawnSmoke(w.x, 1.5, w.z, 7.5, false, 3.2);
  }

  // Camera pan across the full 310m x 88m battlefield!
  const pan = (65 + S.camDist * 0.45) * dt;
  const fx = -Math.sin(S.camYaw), fz = -Math.cos(S.camYaw);
  const rx = Math.cos(S.camYaw), rz = -Math.sin(S.camYaw);
  if (S.keys.has('KeyW') || S.keys.has('ArrowUp')) { S.camTx += fx * pan; S.camTz += fz * pan; }
  if (S.keys.has('KeyS') || S.keys.has('ArrowDown')) { S.camTx -= fx * pan; S.camTz -= fz * pan; }
  if (S.keys.has('KeyA') || S.keys.has('ArrowLeft')) { S.camTx -= rx * pan; S.camTz -= rz * pan; }
  if (S.keys.has('KeyD') || S.keys.has('ArrowRight')) { S.camTx += rx * pan; S.camTz += rz * pan; }
  S.camTx = Math.max(-54, Math.min(54, S.camTx));
  S.camTz = Math.max(-180, Math.min(105, S.camTz));

  const sh = S.camShake > 0.005 ? S.camShake * 1.6 : 0;
  S.camShake = Math.max(0, S.camShake - dt * 2.8);
  camera.position.set(
    S.camTx + Math.sin(S.camYaw) * Math.cos(S.camPitch) * S.camDist + (Math.random() - 0.5) * sh,
    Math.sin(S.camPitch) * S.camDist + (Math.random() - 0.5) * sh,
    S.camTz + Math.cos(S.camYaw) * Math.cos(S.camPitch) * S.camDist + (Math.random() - 0.5) * sh
  );
  camera.lookAt(S.camTx, 0, S.camTz);
  sun.position.set(S.camTx - 75, 115, S.camTz + 55);
  sun.target.position.set(S.camTx, 0, S.camTz);

  targetRing.visible = S.running && !S.over;
  targetRing.position.set(S.aimX, 0.26, S.aimZ);
  const sp = TOOLS[S.tool];
  const rad = sp.kind === 'build' ? (sp.r && sp.r < 10 ? sp.r : 3.2) : ({ tank: 5, airstrike: 18, laser: 10, swords: 18, kaiju: 10, nuke: 32 }[S.tool] || 10);
  targetRing.scale.set(rad, rad, 1);

  if (S.running && !S.over) {
    S.elapsed += dt;
    for (const k in S.cd) if (S.cd[k] > 0) S.cd[k] = Math.max(0, S.cd[k] - dt);
    if (S.comboT > 0) { S.comboT -= dt; if (S.comboT <= 0) { S.combo = 0; $('combo-box').classList.add('hidden'); } }
    if (S.nukeFlash > 0) { S.nukeFlash = Math.max(0, S.nukeFlash - dt * 1.45); $('nuke-flash').style.opacity = S.nukeFlash; }
    if (S.bloodVig > 0) { S.bloodVig = Math.max(0, S.bloodVig - dt * 0.75); $('blood-vignette').style.opacity = S.bloodVig; }
    if (S.flashLife > 0) { S.flashLife -= dt; if (S.flashLife <= 0) flashLight.intensity = 0; }

    S.waveT -= dt;
    if (S.waveT <= 0) {
      S.wave++;
      S.waveT = Math.max(9.0, 15.5 - S.wave * 0.4);
      spawnMixedWave(1.15 + S.wave * 0.25);
      feed(`🩸 第 ${S.wave} 波大规模血潮沿 300 米大道狂涌而来！`, 'danger');
      if (S.wave % 3 === 0 && !S.boss) spawnBoss();
    }

    // Continuous Orbital Laser
    const laserOn = S.tool === 'laser' && S.leftHold;
    laserGroup.visible = laserOn;
    if (laserOn) {
      laserGroup.position.set(S.aimX, 0, S.aimZ);
      laserGroup.rotation.y += dt * 4.5;
      if (S.cd.laser <= 0) {
        S.cd.laser = 0.08;
        sfx.laser();
        triggerFlash(S.aimX, 8, S.aimZ, 0xffaa44, 30, 0.14);
        aoeBlast(S.aimX, S.aimZ, 10.0, 260, 22, 0xff8828, true, true);
        S.camShake = Math.max(S.camShake, 0.16);
      }
    }

    for (let i = S.acidPools.length - 1; i >= 0; i--) {
      const ap = S.acidPools[i]; ap.life -= dt;
      for (const d of S.defs) if (Math.hypot(d.x - ap.x, d.z - ap.z) < ap.r + 1.5) d.hp -= 28 * dt;
      if (ap.life <= 0) { fxGroup.remove(ap.mesh); S.acidPools.splice(i, 1); }
    }

    // Defenses
    for (let i = S.defs.length - 1; i >= 0; i--) {
      const d = S.defs[i];
      if (d.hp <= 0) {
        spawnFireball(d.x, 1.5, d.z, 4.2, 0xff5a18);
        spawnDecal(d.x, d.z, 6.5, 'crater');
        sfx.boom(0.9);
        entityGroup.remove(d.mesh);
        S.defs.splice(i, 1);
        continue;
      }
      d.cd = Math.max(0, d.cd - dt);
      d.anim = Math.max(0, d.anim - dt);

      if (d.type === 'launchpad') {
        if (d.animNode) d.animNode.position.y = Math.sin(d.anim * 16) * 0.55;
        if (d.cd <= 0) {
          let fl = 0;
          for (const zb of S.zombies) {
            if (!zb.flying && zb.type !== 'flyer' && Math.abs(zb.x - d.x) < 4.0 && Math.abs(zb.z - d.z) < 4.0) {
              const sideVx = S.mapId === 'bridge' ? (zb.x >= 0 ? 48 : -48) : (Math.random() - 0.5) * 38;
              killZombie(zb, sideVx, 34 + Math.random() * 14, -38 - Math.random() * 16, 4);
              fl++;
            }
          }
          if (fl > 0) { d.cd = 0.48; d.anim = 0.28; sfx.launchpad(); addKills(fl); }
        }
      } else if (d.type === 'grinder') {
        if (d.animNode) d.animNode.rotation.x += dt * 13.0;
        if (d.cd <= 0) {
          let ch = 0;
          for (const zb of S.zombies) {
            if (!zb.flying && zb.type !== 'flyer' && Math.abs(zb.x - d.x) < 3.8 && Math.abs(zb.z - d.z) < 2.8) {
              zb.hp -= 145;
              spawnHitSpurt(zb.x, 1.1, zb.z);
              if (zb.hp <= 0) { killZombie(zb, (Math.random() - 0.5) * 20, 16, -16, 5); ch++; }
            }
          }
          if (ch > 0) { d.cd = 0.12; sfx.grind(); addKills(ch); }
        }
      } else if (d.type === 'gatling' && d.cd <= 0) {
        let best = null, bs = 9999;
        for (const zb of S.zombies) {
          if (zb.flying) continue;
          const dist = Math.hypot(zb.x - d.x, zb.z - d.z);
          const pri = dist * (zb.type === 'flyer' || zb.type === 'bomber' ? 0.55 : 1);
          if (dist < 56 && pri < bs) { bs = pri; best = { x: zb.x, y: zb.y + 1.1, z: zb.z }; }
        }
        if (!best && S.boss && Math.hypot(S.boss.x - d.x, S.boss.z - d.z) < 70) best = { x: S.boss.x, y: 6, z: S.boss.z };
        if (best) {
          d.cd = 0.095;
          const dx = best.x - d.x, dy = best.y - 2.4, dz = best.z - d.z;
          const len = Math.max(0.1, Math.hypot(dx, dy, dz));
          if (d.animNode) d.animNode.rotation.y = Math.atan2(-dx, -dz);
          const sh = new THREE.Mesh(boxGeo, shellMat);
          sh.scale.set(0.22, 0.22, 1.4);
          sh.position.set(d.x + (dx / len) * 2.5, 2.4 + (dy / len) * 2.5, d.z + (dz / len) * 2.5);
          sh.rotation.y = Math.atan2(-dx, -dz);
          fxGroup.add(sh);
          S.shells.push({ mesh: sh, vx: (dx / len) * 105, vy: (dy / len) * 105, vz: (dz / len) * 105, dmg: 52, cannon: false, life: 0.78 });
          sfx.gatling();
        }
      } else if (d.type === 'tesla' && d.cd <= 0) {
        const hits = [];
        for (const zb of S.zombies) {
          if (!zb.flying && Math.hypot(zb.x - d.x, zb.z - d.z) < 42) {
            hits.push(zb);
            if (hits.length >= 7) break;
          }
        }
        if (hits.length > 0 || (S.boss && Math.hypot(S.boss.x - d.x, S.boss.z - d.z) < 48)) {
          d.cd = 0.68; sfx.tesla();
          const from = new THREE.Vector3(d.x, 6.2, d.z);
          let zk = 0;
          for (const h of hits) {
            spawnLightning(from, new THREE.Vector3(h.x, h.y + 1.2, h.z));
            h.hp -= 135;
            if (h.hp <= 0) { killZombie(h, (Math.random() - 0.5) * 14, 16, -16, 4); zk++; }
          }
          if (S.boss && Math.hypot(S.boss.x - d.x, S.boss.z - d.z) < 48) {
            spawnLightning(from, new THREE.Vector3(S.boss.x, 8, S.boss.z));
            S.boss.hp -= 150;
            if (S.boss.hp <= 0) destroyBoss();
          }
          addKills(zk);
        }
      }
    }

    // M1A2 Tanks (crushing zombies leaves bloody dual tread marks on asphalt!)
    for (let i = S.tanks.length - 1; i >= 0; i--) {
      const tk = S.tanks[i]; tk.life -= dt; tk.z -= 17 * dt; tk.treadT -= dt;
      tk.mesh.position.set(tk.x, 0, tk.z);
      let cr = 0;
      for (const zb of S.zombies) {
        if (!zb.flying && zb.type !== 'flyer' && Math.abs(zb.x - tk.x) < 3.0 && Math.abs(zb.z - tk.z) < 4.5) {
          killZombie(zb, zb.x > tk.x ? 20 : -20, 14, -18, 4); cr++;
        }
      }
      if (cr > 0) {
        addKills(cr);
        if (tk.treadT <= 0) {
          tk.treadT = 0.14;
          spawnDecal(tk.x - 1.4, tk.z + 2.5, 2.2, 'blood');
          spawnDecal(tk.x + 1.4, tk.z + 2.5, 2.2, 'blood');
        }
      }
      tk.fireCd -= dt;
      if (tk.fireCd <= 0) {
        tk.fireCd = 0.55; sfx.boom(0.85);
        spawnSmoke(tk.x, 2.2, tk.z - 5.5, 3.2, false, 0.9);
        const sh = new THREE.Mesh(boxGeo, shellMat);
        sh.scale.set(0.55, 0.55, 2.0);
        sh.position.set(tk.x, 2.1, tk.z - 5.5);
        fxGroup.add(sh);
        S.shells.push({ mesh: sh, vx: 0, vy: 0, vz: -92, dmg: 380, cannon: true, life: 2.0 });
      }
      if (tk.life <= 0 || tk.z < PLAY_MIN_Z - 15) { entityGroup.remove(tk.mesh); S.tanks.splice(i, 1); }
    }

    // Stealth Jets
    for (let i = S.jets.length - 1; i >= 0; i--) {
      const j = S.jets[i]; j.z -= 125 * dt; j.mesh.position.set(j.x, 34, j.z);
      if (!j.dropped && j.z <= j.tz + 36) {
        j.dropped = true;
        for (let k = 0; k < 8; k++) {
          const mm = new THREE.Mesh(boxGeo, missileMat);
          mm.scale.set(0.55, 0.55, 2.2);
          mm.position.set(j.x + (Math.random() - 0.5) * 6, 32, j.z);
          fxGroup.add(mm);
          const tx = j.tx + (Math.random() - 0.5) * 38, tz = j.tz + (Math.random() - 0.5) * 44;
          const dx = tx - mm.position.x, dy = -32, dz = tz - mm.position.z, d = Math.hypot(dx, dy, dz);
          S.missiles.push({ mesh: mm, vx: (dx / d) * 88, vy: (dy / d) * 88, vz: (dz / d) * 88 });
        }
      }
      if (j.z < -260) { entityGroup.remove(j.mesh); S.jets.splice(i, 1); }
    }

    // Missiles
    for (let i = S.missiles.length - 1; i >= 0; i--) {
      const m = S.missiles[i];
      m.mesh.position.x += m.vx * dt; m.mesh.position.y += m.vy * dt; m.mesh.position.z += m.vz * dt;
      if (m.mesh.position.y <= 0.5) {
        sfx.boom(1.0); S.camShake = Math.max(S.camShake, 0.42);
        triggerFlash(m.mesh.position.x, 5, m.mesh.position.z, 0xff6e1e, 28, 0.18);
        spawnRing(m.mesh.position.x, m.mesh.position.z, 14, 0xd8b892);
        aoeBlast(m.mesh.position.x, m.mesh.position.z, 13.5, 440, 28, 0xff5a18, true, true);
        fxGroup.remove(m.mesh); S.missiles.splice(i, 1);
      }
    }

    // Shells & Bullets
    for (let i = S.shells.length - 1; i >= 0; i--) {
      const s = S.shells[i]; s.life -= dt;
      s.mesh.position.x += s.vx * dt; s.mesh.position.y += s.vy * dt; s.mesh.position.z += s.vz * dt;
      let hit = false;
      for (const zb of S.zombies) {
        if (zb.flying) continue;
        if (Math.hypot(s.mesh.position.x - zb.x, s.mesh.position.y - (zb.y + 1), s.mesh.position.z - zb.z) < zb.r + (s.cannon ? 2.2 : 1.0)) {
          if (s.cannon) aoeBlast(s.mesh.position.x, s.mesh.position.z, 9.5, s.dmg, 24, 0xff681a, false, true);
          else {
            zb.hp -= s.dmg;
            spawnHitSpurt(zb.x, zb.y + 1.1, zb.z);
            if (zb.hp <= 0) { killZombie(zb, (Math.random() - 0.5) * 10, 10, -12, 3); addKills(1); }
          }
          hit = true; break;
        }
      }
      if (!hit && S.boss && Math.hypot(s.mesh.position.x - S.boss.x, s.mesh.position.z - S.boss.z) < 6.0) {
        S.boss.hp -= s.dmg; spawnHitSpurt(S.boss.x, 6, S.boss.z);
        if (S.boss.hp <= 0) destroyBoss(); hit = true;
      }
      if (hit || s.life <= 0) { fxGroup.remove(s.mesh); S.shells.splice(i, 1); }
    }

    // Tactical Nukes
    for (let i = S.nukes.length - 1; i >= 0; i--) {
      const nk = S.nukes[i]; nk.y -= 68 * dt; nk.mesh.position.y = nk.y;
      if (nk.y <= 1) {
        sfx.nuke(); S.nukeFlash = 0.92; S.camShake = 2.2;
        triggerFlash(nk.x, 24, nk.z, 0xff9a34, 85, 1.3);
        spawnMushroom(nk.x, nk.z);
        spawnRing(nk.x, nk.z, 68, 0xe8c498);
        spawnDecal(nk.x, nk.z, 34, 'crater');
        aoeBlast(nk.x, nk.z, 65, 3600, 52, 0xff6418, true, true);
        fxGroup.remove(nk.mesh); S.nukes.splice(i, 1);
      }
    }

    for (let i = S.mushrooms.length - 1; i >= 0; i--) {
      const m = S.mushrooms[i]; m.life -= dt;
      const p = 1 - Math.max(0, m.life / m.maxL);
      m.mesh.scale.setScalar(0.28 + Math.pow(p, 0.45) * 1.55);
      m.mesh.rotation.y += dt * 0.4;
      if (m.life <= 0) { fxGroup.remove(m.mesh); S.mushrooms.splice(i, 1); }
    }

    for (let i = S.rains.length - 1; i >= 0; i--) {
      const sr = S.rains[i]; sr.life -= dt;
      for (const b of sr.blades) {
        if (!b.hit) {
          b.y -= 78 * dt; b.mesh.position.y = Math.max(0.5, b.y);
          if (b.y <= 0.6) { b.hit = true; aoeBlast(b.x, b.z, 5.2, 240, 18, 0xff8028, true, false); }
        }
      }
      if (sr.life <= 0) { for (const b of sr.blades) fxGroup.remove(b.mesh); S.rains.splice(i, 1); }
    }

    // 22m Kaiju Mechs
    for (let i = S.mechs.length - 1; i >= 0; i--) {
      const m = S.mechs[i]; m.life -= dt;
      if (!m.land) {
        m.y -= 135 * dt;
        if (m.y <= 0) {
          m.y = 0; m.land = true; sfx.boom(2.0); S.camShake = 1.4;
          spawnRing(m.x, m.z, 30, 0xd4c2a8);
          aoeBlast(m.x, m.z, 26, 1200, 36, 0xff6e1e, true, true);
        }
        m.mesh.position.set(m.x, m.y, m.z);
      } else {
        let tx = m.x, tz = m.z - 22;
        if (S.boss) { tx = S.boss.x; tz = S.boss.z; }
        else {
          let bd = 80;
          for (const zb of S.zombies) {
            if (!zb.flying) { const d = Math.hypot(zb.x - m.x, zb.z - m.z); if (d < bd) { bd = d; tx = zb.x; tz = zb.z; } }
          }
        }
        const dx = tx - m.x, dz = tz - m.z, d = Math.hypot(dx, dz);
        if (d > 8) {
          m.x = Math.max(-S.roadHalf + 4, Math.min(S.roadHalf - 4, m.x + (dx / d) * 10 * dt));
          m.z = Math.max(PLAY_MIN_Z + 12, Math.min(PLAY_MAX_Z - 6, m.z + (dz / d) * 10 * dt));
          m.step += dt * 4.5;
        }
        m.mesh.position.set(m.x, Math.abs(Math.sin(m.step)) * 0.9, m.z);
        if (d > 0.2) m.mesh.rotation.y = Math.atan2(-dx, -dz);

        let st = 0;
        for (const zb of S.zombies) {
          if (!zb.flying && zb.type !== 'flyer' && Math.hypot(zb.x - m.x, zb.z - m.z) < 6.8 + zb.r) {
            killZombie(zb, (zb.x - m.x) * 4, 16, (zb.z - m.z) * 4, 3); st++;
          }
        }
        addKills(st);

        m.bCd -= dt;
        if (m.bCd <= 0) { m.bCd = 3.0; m.bT = 1.0; sfx.roar(); triggerFlash(m.x, 12, m.z, 0xff922e, 40, 0.7); }
        if (m.bT > 0) {
          m.bT -= dt;
          const bx = -Math.sin(m.mesh.rotation.y), bz = -Math.cos(m.mesh.rotation.y);
          for (let s = 1; s <= 6; s++) {
            spawnFireball(m.x + bx * s * 9, 9, m.z + bz * s * 9, 2.4, 0xff7820);
            aoeBlast(m.x + bx * s * 9, m.z + bz * s * 9, 7.5, 260 * dt * 14, 24, 0xff6e1a, true, false);
          }
        }
      }
      if (m.life <= 0) { entityGroup.remove(m.mesh); S.mechs.splice(i, 1); }
    }

    // 8 Zombie Archetypes
    for (let i = S.zombies.length - 1; i >= 0; i--) {
      const zb = S.zombies[i];
      if (zb.flying) {
        entityGroup.remove(zb.mesh);
        S.zombies.splice(i, 1);
        continue;
      }
      if (zb.atkCd > 0) zb.atkCd -= dt;
      const vx = Math.sin(S.elapsed * 1.1 + zb.ph) * 1.6, vz = zb.spd;

      if (zb.type === 'flyer') {
        zb.x = Math.max(-S.roadHalf, Math.min(S.roadHalf, zb.x + vx * dt));
        zb.z += vz * dt;
        zb.y = zb.baseY + Math.sin(S.elapsed * 6 + zb.ph) * 1.4;
        zb.mesh.position.set(zb.x, zb.y, zb.z);
        zb.mesh.rotation.y = Math.atan2(-vx, -vz);
      } else {
        const nx = Math.max(-S.roadHalf, Math.min(S.roadHalf, zb.x + vx * dt)), nz = zb.z + vz * dt;
        let blk = null;
        for (const d of S.defs) {
          if (d.type === 'launchpad' || d.type === 'grinder') continue;
          if (Math.abs(nx - d.x) < d.hw + zb.r && Math.abs(nz - d.z) < d.hd + zb.r) { blk = d; break; }
        }
        if (blk) {
          if (zb.type === 'leaper' && blk.type === 'wall') {
            if (zb.jumpY <= 0.01 && zb.jumpV <= 0) zb.jumpV = 9.8;
            zb.x = nx; zb.z = nz;
          } else if (zb.type === 'bomber') {
            blk.hp -= zb.dmg; sfx.boom(1.2); S.camShake = Math.max(S.camShake, 0.45); S.bloodVig = Math.max(S.bloodVig, 0.42);
            killZombie(zb, 0, 18, -10, 5); continue;
          } else if (zb.atkCd <= 0) { zb.atkCd = 0.72; blk.hp -= zb.dmg; }
        } else { zb.x = nx; zb.z = nz; }
        if (zb.jumpY > 0 || zb.jumpV > 0) { zb.jumpY += zb.jumpV * dt; zb.jumpV -= 24 * dt; if (zb.jumpY < 0) { zb.jumpY = 0; zb.jumpV = 0; } }
        const bob = Math.abs(Math.sin(S.elapsed * (zb.type === 'sprinter' ? 15 : 10) + zb.ph)) * 0.18;
        zb.y = zb.jumpY;
        zb.mesh.position.set(zb.x, zb.y + bob, zb.z);
        zb.mesh.rotation.y = Math.atan2(-vx, -vz);
        zb.mesh.rotation.z = Math.sin(S.elapsed * 9 + zb.ph) * 0.08;
      }

      if (zb.z >= GATE_Z - 4.0) {
        zb.z = GATE_Z - 4.0;
        if (zb.atkCd <= 0) {
          zb.atkCd = 0.75; S.gateHp -= zb.dmg * 0.55;
          S.camShake = Math.max(S.camShake, 0.18); S.bloodVig = Math.max(S.bloodVig, 0.45);
          if (S.gateHp <= 0) {
            S.gateHp = 0; S.over = true;
            $('go-summary').textContent = `你在第 ${S.wave} 波血腥狂潮中累计肢解击杀 ${S.kills.toLocaleString()} 只丧尸！`;
            $('gameover-overlay').classList.remove('hidden');
          }
        }
      }
    }

    // 16m Boss
    if (S.boss) {
      S.boss.z += 5.2 * dt;
      S.boss.mesh.position.set(S.boss.x, Math.abs(Math.sin(S.elapsed * 3.2)) * 0.9, S.boss.z);
      for (const d of S.defs) if (Math.hypot(d.x - S.boss.x, d.z - S.boss.z) < 6.5) d.hp -= 190 * dt;
      if (S.boss.z >= GATE_Z - 6.5) {
        S.boss.z = GATE_Z - 6.5; S.gateHp -= 90 * dt; S.bloodVig = Math.max(S.bloodVig, 0.65);
        if (S.gateHp <= 0) {
          S.gateHp = 0; S.over = true;
          $('go-summary').textContent = `16 米血肉尸王踏平了防线！第 ${S.wave} 波累计肢解击杀 ${S.kills.toLocaleString()} 只！`;
          $('gameover-overlay').classList.remove('hidden');
        }
      }
    }

    // Bouncing Dismembered Body Parts -> Settle into PERSISTENT Ground Carnage Piles!
    for (let i = S.gibs.length - 1; i >= 0; i--) {
      const g = S.gibs[i]; g.life -= dt;
      g.mesh.position.x += g.vx * dt; g.mesh.position.y += g.vy * dt; g.mesh.position.z += g.vz * dt;
      g.vy -= 34 * dt; g.mesh.rotation.x += g.sx * dt; g.mesh.rotation.z += g.sz * dt;
      const fl = (S.mapId === 'bridge' && Math.abs(g.mesh.position.x) > 46.5) ? -18 : 0.16;
      if (g.mesh.position.y < fl) {
        g.mesh.position.y = fl; g.vy *= -0.32; g.vx *= 0.58; g.vz *= 0.58;
        g.sx *= 0.5; g.sz *= 0.5;
        g.bounces++;
        if (g.bounces <= 2 && fl > -1) spawnDecal(g.mesh.position.x, g.mesh.position.z, 1.5 + Math.random() * 1.5, 'blood');
        if (g.persist && g.bounces >= 2 && Math.abs(g.vy) < 1.2 && fl > -1) {
          fxGroup.remove(g.mesh);
          corpseGroup.add(g.mesh);
          S.groundedCorpses.push(g.mesh);
          if (S.groundedCorpses.length > 360) corpseGroup.remove(S.groundedCorpses.shift());
          S.gibs.splice(i, 1);
          continue;
        }
      }
      if (g.life <= 0) { fxGroup.remove(g.mesh); S.gibs.splice(i, 1); }
    }

    // Billowing Smoke & Blood Mist
    for (let i = S.smokePuffs.length - 1; i >= 0; i--) {
      const sp = S.smokePuffs[i]; sp.life -= dt;
      sp.mesh.position.x += sp.vx * dt; sp.mesh.position.y += sp.vy * dt; sp.mesh.position.z += sp.vz * dt;
      const p = 1 - Math.max(0, sp.life / sp.maxL);
      sp.mesh.scale.setScalar(sp.maxS * (0.4 + p * 1.35));
      sp.mat.opacity = sp.baseOp * (1 - p);
      if (sp.life <= 0) { fxGroup.remove(sp.mesh); sp.mat.dispose(); S.smokePuffs.splice(i, 1); }
    }

    for (let i = S.fireballs.length - 1; i >= 0; i--) {
      const f = S.fireballs[i]; f.life -= dt; f.mesh.position.y += dt * 4.0;
      const p = 1 - Math.max(0, f.life / f.maxL);
      f.mesh.scale.setScalar(f.maxS * (p < 0.35 ? p / 0.35 : Math.max(0.05, 1 - (p - 0.35) * 1.25)));
      if (f.life <= 0) { fxGroup.remove(f.mesh); S.fireballs.splice(i, 1); }
    }
    for (let i = S.sparks.length - 1; i >= 0; i--) {
      const s = S.sparks[i]; s.life -= dt;
      s.mesh.position.x += s.vx * dt; s.mesh.position.y = Math.max(0.08, s.mesh.position.y + s.vy * dt); s.mesh.position.z += s.vz * dt; s.vy -= 28 * dt;
      if (s.life <= 0) { fxGroup.remove(s.mesh); S.sparks.splice(i, 1); }
    }
    for (let i = S.rings.length - 1; i >= 0; i--) {
      const r = S.rings[i]; r.life -= dt;
      const p = 1 - Math.max(0, r.life / r.maxL);
      r.mesh.scale.setScalar(1.5 + p * r.maxR);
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
    $('swarm-val').textContent = String(S.zombies.length + (S.boss ? 1 : 0));
    $('kills-val').textContent = S.kills.toLocaleString();
    $('decal-val').textContent = `${S.decals.length} / 残肢 ${S.groundedCorpses.length}`;
    $('perf-val').textContent = `${fps} FPS`;
    if (S.boss) {
      $('boss-bar').classList.remove('hidden');
      const bp = Math.max(0, Math.round((S.boss.hp / S.boss.maxHp) * 100));
      $('boss-fill').style.width = bp + '%';
      $('boss-hp-text').textContent = `${bp}% (${Math.max(0, Math.ceil(S.boss.hp))})`;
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
  $('load-status').textContent = `加载 26 套高精雕刻 Blender PBR 模型与 1024px 真实贴图中... ${Math.round(pct * 100)}%`;
}).then(() => {
  buildMap('city');
  selectTool('grinder');
  $('load-status').textContent = '✅ 26 套高模 + 1024px 写实 PBR 贴图 + 300m 巨型战区已就绪！';
  const btn = $('btn-start');
  btn.disabled = false;
  btn.textContent = '🔥 进入 300m 写实战区 · 开始血腥蹂躏';
  requestAnimationFrame(tick);
});
