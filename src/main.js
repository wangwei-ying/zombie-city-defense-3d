import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { AssetLibrary } from './assets.js';
import { SFX } from './sfx.js';

const PLAY_MIN_Z = -68, PLAY_MAX_Z = 56, GATE_Z = 62;
const TOOLS = {
  wall:      { kind: 'build', name: '钢筋防爆墙',   cost: 60,  hp: 480, hw: 2.35, hd: 0.85, r: 0,  tip: '点击道路部署混凝土防爆墙 + 铁丝网（注意跳墙猎手和自杀炸弹狂魔！）' },
  launchpad: { kind: 'build', name: '液压弹射板',   cost: 120, hp: 340, hw: 2.1,  hd: 2.1,  r: 4,  tip: '把踩上的尸潮弹飞上天！在跨海大桥地图直接把丧尸弹飞坠海！' },
  grinder:   { kind: 'build', name: '工业绞肉滚筒', cost: 180, hp: 400, hw: 2.5,  hd: 1.2,  r: 3.5, tip: '高速旋转带刺钢滚筒，把尸潮绞成漫天断肢碎肉与满地湿润血泊！' },
  gatling:   { kind: 'build', name: '防空6管加特林', cost: 220, hp: 380, hw: 2.1,  hd: 2.1,  r: 38, tip: '双联6管机炮高速扫射，优先拦截低空翼魔、自杀炸弹狂与跳墙猎手！' },
  tesla:     { kind: 'build', name: '高压特斯拉电塔', cost: 320, hp: 360, hw: 1.9,  hd: 1.9,  r: 28, tip: '释放 6 段高压连锁电弧，瞬间电焦成片尸潮！' },
  tank:      { kind: 'super', name: '派遣M1A2坦克', cost: 200, cd: 2.8, tip: '派出 M1A2 坦克全速碾碎沿途尸潮并连发 120mm 高爆主炮！' },
  airstrike: { kind: 'super', name: '隐身机导弹',   cost: 180, cd: 1.8, tip: '3 架隐身战机超低空俯冲，24 枚巡航导弹连环轰出余烬弹坑！' },
  laser:     { kind: 'super', name: '轨道死星激光', cost: 0,   cd: 0.08, tip: '按住鼠标左键自由拖烧！青白死星光柱瞬间气化沿途尸海！' },
  swords:    { kind: 'super', name: '万剑归宗天雷', cost: 160, cd: 1.2, tip: '降下 32 道光剑雨 + 紫霄天雷，地面与空中翼魔全数斩碎！' },
  kaiju:     { kind: 'super', name: '空投22m巨兽',  cost: 380, cd: 4.2, tip: '空投 22 米机械巨兽踩爆尸海、一脚踩碎攻城锤并喷射原子吐息！' },
  nuke:      { kind: 'super', name: '战术核弹 NUKE', cost: 450, cd: 4.8, tip: '全屏白光 + 3D 火焰蘑菇云 + 48 米冲击波把半张地图炸成血肉焦土！' },
};

const $ = (id) => document.getElementById(id);

// ==================== 1. THREE.JS PBR + UNREAL BLOOM SETUP ====================
const canvas = $('gl-canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x111722);
scene.fog = new THREE.FogExp2(0x131924, 0.0052);

// Studio/Dusk HDR IBL Reflections via PMREM RoomEnvironment
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

const camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.5, 480);

// Post-processing: Real HDR UnrealBloomPass + ACES OutputPass
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.52, 0.42, 0.96);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());

// Dramatic Sunset Directional Sun + Dusk Sky Hemisphere + Dynamic Explosion Flash
const hemi = new THREE.HemisphereLight(0x88b4e6, 0x2c201b, 0.72);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xffcf9e, 2.65);
sun.position.set(-48, 76, 36);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.near = 10;
sun.shadow.camera.far = 230;
sun.shadow.camera.left = -74;
sun.shadow.camera.right = 74;
sun.shadow.camera.top = 74;
sun.shadow.camera.bottom = -74;
sun.shadow.bias = -0.0005;
scene.add(sun);
scene.add(sun.target);

const flashLight = new THREE.PointLight(0xff8833, 0, 75, 1.5);
flashLight.position.set(0, -20, 0);
scene.add(flashLight);

const mapGroup = new THREE.Group();
const entityGroup = new THREE.Group();
const fxGroup = new THREE.Group();
scene.add(mapGroup, entityGroup, fxGroup);

// Ground targeting ring & orbital death star laser
const targetRing = new THREE.Mesh(
  new THREE.RingGeometry(0.86, 1.0, 40),
  new THREE.MeshBasicMaterial({ color: 0x38f2aa, side: THREE.DoubleSide, transparent: true, opacity: 0.85, depthWrite: false })
);
targetRing.rotation.x = -Math.PI / 2;
targetRing.position.y = 0.24;
targetRing.visible = false;
scene.add(targetRing);

const laserGroup = new THREE.Group();
const laserOuter = new THREE.Mesh(
  new THREE.CylinderGeometry(2.6, 2.6, 76, 16, 1, true),
  new THREE.MeshBasicMaterial({ color: 0x38e8ff, transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
);
laserOuter.position.y = 38;
const laserCore = new THREE.Mesh(
  new THREE.CylinderGeometry(0.95, 0.95, 76, 12),
  new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false })
);
laserCore.position.y = 38;
laserGroup.add(laserOuter, laserCore);
laserGroup.visible = false;
scene.add(laserGroup);

const decalGeo = new THREE.PlaneGeometry(1, 1);
decalGeo.rotateX(-Math.PI / 2);
const sphereGeo = new THREE.SphereGeometry(1, 12, 8);
const boxGeo = new THREE.BoxGeometry(1, 1, 1);
const ringGeo = new THREE.RingGeometry(0.84, 1.0, 32);
ringGeo.rotateX(-Math.PI / 2);
const swordGeo = new THREE.BoxGeometry(0.28, 3.6, 0.14);

const assets = new AssetLibrary();
const sfx = new SFX();

// ==================== 2. GAME STATE ====================
const S = {
  running: false, over: false, elapsed: 0,
  mapId: 'city', roadHalf: 21, tool: 'launchpad',
  funds: 2800, gateHp: 1200, gateMax: 1200, wave: 1, waveT: 14, kills: 0, combo: 0, comboT: 0,
  cd: { tank: 0, airstrike: 0, laser: 0, swords: 0, kaiju: 0, nuke: 0 },
  camTx: 0, camTz: 14, camYaw: 0, camPitch: 0.78, camDist: 52, camShake: 0,
  aimX: 0, aimZ: 14, leftHold: false, rightDrag: false, lastM: { x: 0, y: 0 },
  keys: new Set(),
  nukeFlash: 0, bloodVig: 0, flashLife: 0,
  zombies: [], boss: null, defs: [], fuelTanks: [], tanks: [], jets: [], missiles: [], shells: [],
  nukes: [], mushrooms: [], rings: [], bolts: [], rains: [], mechs: [], fireballs: [], sparks: [],
  gibs: [], decals: [], acidPools: [],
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
  S.kills += n;
  S.combo += n;
  S.comboT = 3.2;
  $('combo-box').classList.remove('hidden');
  $('combo-num').textContent = 'x' + S.combo;
  $('combo-num').classList.add('pop');
  clearTimeout(popTimer);
  popTimer = setTimeout(() => $('combo-num').classList.remove('pop'), 90);
  $('combo-rank').textContent = S.combo >= 500 ? '☢️ SLAUGHTER GOD!!' : S.combo >= 220 ? '🩸 BLOODBATH!!' : S.combo >= 90 ? '🔥 CARNAGE!!' : S.combo >= 30 ? '💥 BRUTAL!' : 'MULTI KILL';
}

function triggerFlash(x, y, z, hex, intensity = 38, dur = 0.25) {
  flashLight.position.set(x, y, z);
  flashLight.color.setHex(hex);
  flashLight.intensity = intensity;
  S.flashLife = Math.max(S.flashLife, dur);
}

// ==================== 3. GORE DECALS & VFX ====================
function spawnDecal(x, z, size, type = 'blood') {
  if (S.decals.length >= 350) {
    const old = S.decals.shift();
    fxGroup.remove(old);
  }
  const mat = type === 'crater' ? assets.mats.craterDecal : assets.mats.bloodDecal;
  const m = new THREE.Mesh(decalGeo, mat);
  m.receiveShadow = true;
  m.position.set(x, 0.05 + (S.decals.length % 18) * 0.002, z);
  m.rotation.y = Math.random() * Math.PI * 2;
  m.scale.set(size, 1, size);
  fxGroup.add(m);
  S.decals.push(m);
}

function spawnAcidPool(x, z, r = 4.6, dur = 5.8) {
  const m = new THREE.Mesh(decalGeo, assets.mats.acidDecal);
  m.position.set(x, 0.08, z);
  m.rotation.y = Math.random() * Math.PI * 2;
  m.scale.set(r * 2, 1, r * 2);
  fxGroup.add(m);
  S.acidPools.push({ mesh: m, x, z, r, life: dur });
}

function spawnSpark(x, y, z, hex, spd = 14) {
  if (S.sparks.length >= 220) return;
  const m = new THREE.Mesh(boxGeo, new THREE.MeshBasicMaterial({ color: hex }));
  m.scale.setScalar(0.32);
  m.position.set(x, y, z);
  fxGroup.add(m);
  const a = Math.random() * Math.PI * 2, s = (0.35 + Math.random() * 0.85) * spd;
  S.sparks.push({ mesh: m, vx: Math.cos(a) * s, vy: 5 + Math.random() * 12, vz: Math.sin(a) * s, life: 0.35 + Math.random() * 0.3 });
}

function spawnGore(x, y, z, gibCount = 4, force = 15) {
  spawnDecal(x + (Math.random() - 0.5) * 1.4, z + (Math.random() - 0.5) * 1.4, 2.5 + Math.random() * 2.4, 'blood');
  for (let i = 0; i < gibCount; i++) {
    if (S.gibs.length >= 200) {
      const old = S.gibs.shift();
      fxGroup.remove(old.mesh);
    }
    const g = assets.cloneModel('gore_gib');
    const sc = 0.8 + Math.random() * 0.9;
    g.scale.setScalar(sc);
    g.position.set(x, Math.max(0.5, y), z);
    fxGroup.add(g);
    const a = Math.random() * Math.PI * 2, sp = (0.4 + Math.random() * 0.9) * force;
    S.gibs.push({
      mesh: g, vx: Math.cos(a) * sp, vy: 6 + Math.random() * force * 0.7, vz: Math.sin(a) * sp,
      sx: (Math.random() - 0.5) * 18, sz: (Math.random() - 0.5) * 18, life: 2.3 + Math.random() * 1.3, splashed: false,
    });
  }
  for (let i = 0; i < gibCount * 2; i++) spawnSpark(x, Math.max(0.8, y), z, 0xd8121e, force * 0.8);
  sfx.splat();
}

function spawnFireball(x, y, z, maxS, hex = 0xff6e20) {
  if (S.fireballs.length >= 85) {
    const old = S.fireballs.shift();
    fxGroup.remove(old.mesh);
  }
  const m = new THREE.Mesh(sphereGeo, new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 0.86, blending: THREE.AdditiveBlending, depthWrite: false }));
  m.position.set(x, y, z);
  m.scale.setScalar(0.4);
  fxGroup.add(m);
  S.fireballs.push({ mesh: m, maxS, life: 0.4, maxL: 0.4 });
}

function spawnRing(x, z, maxR, hex = 0xff8c24) {
  const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  m.position.set(x, 0.3, z);
  fxGroup.add(m);
  S.rings.push({ mesh: m, maxR, life: 0.52, maxL: 0.52 });
}

function spawnLightning(from, to, hex = 0x45f6ff) {
  const pts = [from.clone()];
  for (let i = 1; i < 6; i++) {
    const p = from.clone().lerp(to, i / 6);
    p.x += (Math.random() - 0.5) * 1.6;
    p.y += (Math.random() - 0.5) * 1.0;
    p.z += (Math.random() - 0.5) * 1.6;
    pts.push(p);
  }
  pts.push(to.clone());
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: hex }));
  fxGroup.add(line);
  S.bolts.push({ mesh: line, life: 0.16 });
}

// ==================== 4. THREE SWITCHABLE REALISTIC MAPS ====================
function clearGroup(g) {
  while (g.children.length) g.remove(g.children[0]);
}

function addRoadMarkings(isRunway) {
  const wMat = new THREE.MeshStandardMaterial({ color: 0xd8e0e8, roughness: 0.6 });
  const yMat = new THREE.MeshStandardMaterial({ color: 0xe6ab22, roughness: 0.55 });
  if (isRunway) {
    for (let z = -85; z <= 55; z += 14) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.04, 7.5), wMat);
      m.position.set(0, 0.02, z);
      mapGroup.add(m);
    }
    for (const sx of [-24.5, 24.5]) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.04, 190), yMat);
      s.position.set(sx, 0.02, -10);
      mapGroup.add(s);
    }
  } else {
    for (const sx of [-0.35, 0.35]) {
      const dl = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.04, 190), yMat);
      dl.position.set(sx, 0.02, -10);
      mapGroup.add(dl);
    }
    for (const sx of [-7.2, 7.2, -14.4, 14.4]) {
      for (let z = -80; z <= 52; z += 11) {
        const dash = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.04, 4.8), wMat);
        dash.position.set(sx, 0.02, z);
        mapGroup.add(dash);
      }
    }
  }
}

function addFortifiedGate(span) {
  const px = span * 0.5 + 3;
  for (const sx of [-px, px]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(10, 9, 6), assets.mats.concrete);
    p.position.set(sx, 4.5, GATE_Z);
    p.castShadow = true; p.receiveShadow = true;
    mapGroup.add(p);
  }
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(span + 12, 2.4, 4.2), assets.mats.steel);
  lintel.position.set(0, 8.2, GATE_Z);
  lintel.castShadow = true;
  mapGroup.add(lintel);

  const laserLine = new THREE.Mesh(new THREE.BoxGeometry(span, 0.35, 0.65), new THREE.MeshBasicMaterial({ color: 0x38f28c }));
  laserLine.position.set(0, 0.2, GATE_Z - 2.2);
  mapGroup.add(laserLine);
}

function buildMap(mid) {
  clearGroup(mapGroup);
  S.fuelTanks = [];
  S.mapId = mid;

  if (mid === 'bridge') {
    S.roadHalf = 20.5;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(46, 1.0, 220), assets.makeRoadMaterial(false));
    deck.position.set(0, -0.5, 0);
    deck.receiveShadow = true;
    mapGroup.add(deck);
    addRoadMarkings(false);

    for (const sx of [-22.6, 22.6]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.3, 215), assets.mats.concrete);
      rail.position.set(sx, 0.65, 0);
      rail.castShadow = true; rail.receiveShadow = true;
      mapGroup.add(rail);
    }

    const ocean = new THREE.Mesh(new THREE.PlaneGeometry(460, 440, 64, 64), assets.mats.ocean);
    ocean.rotation.x = -Math.PI / 2;
    ocean.position.set(0, -14, 0);
    mapGroup.add(ocean);

    for (const tz of [-38, 26]) {
      const tw = assets.cloneModel('bridge_tower');
      tw.position.set(0, 0, tz);
      mapGroup.add(tw);
    }
    addFortifiedGate(38);
  } else if (mid === 'airport') {
    S.roadHalf = 27.0;
    const runway = new THREE.Mesh(new THREE.BoxGeometry(140, 0.6, 220), assets.makeRoadMaterial(true));
    runway.position.set(0, -0.3, 0);
    runway.receiveShadow = true;
    mapGroup.add(runway);
    addRoadMarkings(true);

    const term = new THREE.Mesh(new THREE.BoxGeometry(20, 15, 110), assets.mats.concrete);
    term.position.set(44, 7.5, -10);
    term.castShadow = true; term.receiveShadow = true;
    mapGroup.add(term);

    const glass = new THREE.Mesh(new THREE.BoxGeometry(0.6, 10, 102), new THREE.MeshStandardMaterial({ color: 0x1a5680, emissive: 0x0d3652, emissiveIntensity: 0.8, roughness: 0.1, metalness: 0.8 }));
    glass.position.set(33.7, 8, -10);
    mapGroup.add(glass);

    const atc = assets.cloneModel('airport_tower');
    atc.position.set(-42, 0, -28);
    mapGroup.add(atc);

    const hangar = new THREE.Mesh(new THREE.CylinderGeometry(12, 12, 28, 16), assets.mats.steel);
    hangar.rotation.x = Math.PI / 2;
    hangar.position.set(-44, 4, 18);
    hangar.castShadow = true;
    mapGroup.add(hangar);

    for (const [fx, fz] of [[-19, -34], [19, -24], [-18, -4], [19, 10]]) {
      const ft = assets.cloneModel('fuel_tank');
      ft.position.set(fx, 0, fz);
      mapGroup.add(ft);
      S.fuelTanks.push({ mesh: ft, x: fx, z: fz, hp: 120, alive: true });
    }
    addFortifiedGate(46);
  } else {
    S.roadHalf = 21.0;
    const road = new THREE.Mesh(new THREE.BoxGeometry(120, 0.6, 220), assets.makeRoadMaterial(false));
    road.position.set(0, -0.3, 0);
    road.receiveShadow = true;
    mapGroup.add(road);
    addRoadMarkings(false);

    for (let i = 0; i < 9; i++) {
      const z = -76 + i * 19;
      [-34, 34].forEach((x, si) => {
        const b = assets.cloneModel('city_building');
        b.position.set(x, 0, z);
        b.scale.y = 0.86 + ((i * 7 + si * 3) % 5) * 0.16;
        if (si === 1) b.rotation.y = Math.PI;
        mapGroup.add(b);
      });
    }

    const cars = [[-15, -46, 0.4, 0xd85548], [12, -38, -0.7, 0x4888c8], [-8, -22, 1.1, 0xa8b4c0], [16, -12, 0.25, 0xd89836], [-17, 4, -0.5, 0x3ea876], [15, 22, 0.85, 0xc84545]];
    for (const [cx, cz, ry, hex] of cars) {
      const c = assets.cloneModel('car_wreck', hex);
      c.position.set(cx, 0, cz);
      c.rotation.y = ry;
      mapGroup.add(c);
    }
    addFortifiedGate(38);
  }
}

// ==================== 5. DEFENSES, SUPERWEAPONS & 8 ZOMBIE ARCHETYPES ====================
function canPlace(x, z, spec) {
  if (Math.abs(x) > S.roadHalf - 1.8 || z < -54 || z > 54) return false;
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
  if (S.zombies.length >= 340) return;
  const spec = {
    walker:   { m: 'zombie_walker', hp: 80,  spd: 6.8 + Math.random() * 2.4,  r: 0.65, dmg: 24,  rw: 14, y: 0, tint: null },
    sprinter: { m: 'zombie_walker', hp: 65,  spd: 12.5 + Math.random() * 2.5, r: 0.60, dmg: 32,  rw: 18, y: 0, tint: 0xff8080 },
    boomer:   { m: 'zombie_boomer', hp: 115, spd: 5.4 + Math.random() * 1.2,  r: 1.05, dmg: 42,  rw: 32, y: 0, tint: null },
    leaper:   { m: 'zombie_leaper', hp: 120, spd: 10.5 + Math.random() * 1.8, r: 0.75, dmg: 52,  rw: 38, y: 0, tint: null },
    ram:      { m: 'zombie_ram',    hp: 620, spd: 4.8 + Math.random() * 0.8,  r: 1.55, dmg: 135, rw: 80, y: 0, tint: null },
    bomber:   { m: 'zombie_bomber', hp: 95,  spd: 11.2 + Math.random() * 1.6, r: 0.75, dmg: 240, rw: 45, y: 0, tint: null },
    flyer:    { m: 'zombie_flyer',  hp: 90,  spd: 11.5 + Math.random() * 2.0, r: 1.0,  dmg: 36,  rw: 35, y: 9.5 + Math.random() * 4, tint: null },
  }[type];

  const mesh = assets.cloneModel(spec.m, spec.tint);
  mesh.position.set(x, spec.y, z);
  mesh.rotation.y = Math.PI; // Faces +Z South toward shelter gate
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
    ['walker', Math.floor(48 * mult)], ['sprinter', Math.floor(20 * mult)],
    ['boomer', Math.floor(9 * mult)], ['leaper', Math.floor(9 * mult)],
    ['ram', Math.floor(5 * mult)], ['bomber', Math.floor(7 * mult)], ['flyer', Math.floor(8 * mult)],
  ]) {
    for (let i = 0; i < cnt; i++) spawnZombie(t, (Math.random() - 0.5) * rw, -50 - Math.random() * 34);
  }
}

function spawnBoss() {
  if (S.boss) { feed('☠ 16 米血肉尸王已在场中肆虐！', 'danger'); return; }
  const m = assets.cloneModel('zombie_boss');
  m.position.set(0, 0, -76);
  m.rotation.y = Math.PI;
  entityGroup.add(m);
  S.boss = { mesh: m, x: 0, z: -76, hp: 12000, maxHp: 12000 };
  sfx.roar();
  S.camShake = 1.25;
  feed('🚨 16 米骨肋血肉尸王 BOSS 踏碎大道而来！立即集火轰炸！', 'danger');
}

function killZombie(zb, vx, vy, vz, gibs = 3) {
  if (zb.flying) return;
  zb.flying = true; zb.flyL = 1.6;
  zb.vx = vx; zb.vy = vy; zb.vz = vz;
  zb.spinX = (Math.random() - 0.5) * 16;
  zb.spinZ = (Math.random() - 0.5) * 16;
  S.funds += zb.rw;
  S.bloodVig = Math.min(1, S.bloodVig + 0.05);
  spawnGore(zb.x, Math.max(0.6, zb.y), zb.z, gibs, 14);

  if (zb.type === 'boomer') {
    spawnAcidPool(zb.x, zb.z, 4.6, 5.8);
    aoeBlast(zb.x, zb.z, 8.5, 220, 22, 0x70ff38, false, true);
  } else if (zb.type === 'bomber') {
    aoeBlast(zb.x, zb.z, 9.5, 260, 24, 0xff6220, true, true);
  }
}

function detonateFuelTank(ft) {
  if (!ft.alive) return;
  ft.alive = false;
  mapGroup.remove(ft.mesh);
  sfx.nuke();
  S.camShake = Math.max(S.camShake, 1.5);
  triggerFlash(ft.x, 8, ft.z, 0xff7824, 65, 0.7);
  spawnRing(ft.x, ft.z, 28, 0xff7824);
  spawnDecal(ft.x, ft.z, 16, 'crater');
  aoeBlast(ft.x, ft.z, 26, 1400, 38, 0xff6618, true, true);
  feed('💥 机场巨型储油罐引爆！连环灭城火海吞噬一切！', 'amber');
}

function destroyBoss() {
  if (!S.boss) return;
  const bx = S.boss.x, bz = S.boss.z;
  spawnGore(bx, 4, bz, 22, 26);
  spawnDecal(bx, bz, 14, 'crater');
  spawnRing(bx, bz, 28, 0xff3038);
  entityGroup.remove(S.boss.mesh);
  S.boss = null;
  S.funds += 1500;
  addKills(40);
  sfx.nuke();
  S.camShake = 1.6;
  feed('🏆 16 米血肉尸王被炸成漫天碎块！奖励 $1,500！', 'green');
}

function aoeBlast(cx, cz, rad, dmg, force, hex, hitsAir = true, makeCrater = true) {
  spawnFireball(cx, 1.4, cz, Math.max(2.4, Math.min(14, rad * 0.44)), hex);
  if (makeCrater && rad >= 6) spawnDecal(cx, cz, Math.max(5, Math.min(18, rad * 0.85)), 'crater');
  for (let i = 0; i < Math.min(12, Math.floor(rad * 0.65)); i++) spawnSpark(cx, 1.2, cz, hex, force * 0.65);

  for (const ft of S.fuelTanks) {
    if (ft.alive && Math.hypot(ft.x - cx, ft.z - cz) < rad + 4.0) {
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
        killZombie(zb, dx * sc * 0.75, force * 0.8 + Math.random() * 9, dz * sc * 0.75, rad < 20 ? 3 : 2);
        k++;
      }
    }
  }
  if (S.boss && Math.hypot(S.boss.x - cx, S.boss.z - cz) < rad + 5.5) {
    S.boss.hp -= dmg;
    if (S.boss.hp <= 0) destroyBoss();
  }
  addKills(k);
}

function spawnMushroom(x, z) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 3.2, 24, 16), new THREE.MeshBasicMaterial({ color: 0xff6e1a, transparent: true, opacity: 0.88, blending: THREE.AdditiveBlending, depthWrite: false }));
  stem.position.y = 12;
  const cap = new THREE.Mesh(new THREE.SphereGeometry(12, 18, 12), new THREE.MeshBasicMaterial({ color: 0xffcc44, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
  cap.position.y = 25; cap.scale.set(1.25, 0.65, 1.25);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(9.6, 1.8, 10, 24), new THREE.MeshBasicMaterial({ color: 0xffe8a8, transparent: true, opacity: 0.82, blending: THREE.AdditiveBlending, depthWrite: false }));
  ring.rotation.x = Math.PI / 2; ring.position.y = 15.5;
  g.add(stem, cap, ring);
  fxGroup.add(g);
  S.mushrooms.push({ mesh: g, life: 4.2, maxL: 4.2 });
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
    m.position.set(x, 0, 56);
    entityGroup.add(m);
    S.tanks.push({ mesh: m, x, z: 56, fireCd: 0.25, life: 13 });
    sfx.boom(1.1);
    feed('🚜 M1A2 主战坦克发车！全速碾碎沿途尸海并连发 120mm 高爆炮！', 'amber');
  } else if (S.tool === 'airstrike') {
    sfx.jet();
    for (let j = 0; j < 3; j++) {
      const m = assets.cloneModel('fighter_jet');
      m.scale.setScalar(1.35);
      const jx = Math.max(-S.roadHalf + 2, Math.min(S.roadHalf - 2, x + (j - 1) * 10));
      m.position.set(jx, 26, 82 + j * 14);
      entityGroup.add(m);
      S.jets.push({ mesh: m, x: jx, z: 82 + j * 14, tx: x, tz: z, dropped: false });
    }
    feed('✈️ 隐身战机编队超低空洗地！24 枚巡航导弹连环轰炸！', 'amber');
  } else if (S.tool === 'swords') {
    sfx.swords();
    const blades = [];
    const sMat = new THREE.MeshBasicMaterial({ color: 0x42ffaa });
    for (let i = 0; i < 32; i++) {
      const bx = x + (Math.random() - 0.5) * 26, bz = z + (Math.random() - 0.5) * 26, by = 26 + Math.random() * 34;
      const sm = new THREE.Mesh(swordGeo, sMat);
      sm.position.set(bx, by, bz);
      fxGroup.add(sm);
      blades.push({ mesh: sm, x: bx, y: by, z: bz, hit: false });
    }
    S.rains.push({ blades, life: 1.35 });
    spawnLightning(new THREE.Vector3(x, 56, z), new THREE.Vector3(x, 0.5, z), 0xb85cff);
    aoeBlast(x, z, 17, 620, 26, 0x9b5cff, true, true);
    feed('⚔️ 万剑归宗 · 紫霄天雷斩落！地面与空中翼魔全灭！', 'green');
  } else if (S.tool === 'kaiju') {
    const m = assets.cloneModel('kaiju_mech');
    m.position.set(x, 58, z);
    entityGroup.add(m);
    S.mechs.push({ mesh: m, x, y: 58, z, land: false, life: 24, bCd: 1.6, bT: 0, step: 0 });
    sfx.roar();
    feed('🤖 22 米机械巨兽空投降临！踩爆尸海并喷射原子吐息！', 'cyan');
  } else if (S.tool === 'nuke') {
    const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.4, 5, 12), new THREE.MeshBasicMaterial({ color: 0xff3024 }));
    wh.position.set(x, 82, z);
    fxGroup.add(wh);
    S.nukes.push({ mesh: wh, x, y: 82, z });
    feed('☢️ 战术核弹已投放！全员隐蔽，准备迎接蘑菇云！', 'danger');
  }
}

// ==================== 6. MATCH RESET & INPUT ====================
function resetMatch() {
  clearGroup(entityGroup);
  clearGroup(fxGroup);
  S.zombies = []; S.boss = null; S.defs = []; S.tanks = []; S.jets = [];
  S.missiles = []; S.shells = []; S.nukes = []; S.mushrooms = []; S.rings = [];
  S.bolts = []; S.rains = []; S.mechs = []; S.fireballs = []; S.sparks = [];
  S.gibs = []; S.decals = []; S.acidPools = [];
  buildMap(S.mapId);

  S.over = false; S.elapsed = 0; S.funds = 2800; S.gateHp = 1200; S.gateMax = 1200;
  S.wave = 1; S.waveT = 14; S.kills = 0; S.combo = 0; S.comboT = 0;
  S.nukeFlash = 0; S.bloodVig = 0;
  for (const k in S.cd) S.cd[k] = 0;
  $('combo-box').classList.add('hidden');
  $('gameover-overlay').classList.add('hidden');

  placeDefense('wall', -9.5, 22, true);
  placeDefense('wall',  9.5, 22, true);
  placeDefense('launchpad', 0, 22, true);
  placeDefense('grinder', -5.5, 31, true);
  placeDefense('grinder',  5.5, 31, true);
  placeDefense('gatling', -14, 38, true);
  placeDefense('gatling',  14, 38, true);
  placeDefense('tesla', 0, 44, true);

  spawnMixedWave(1.15);
  feed('🩸 第 1 波 8 种高危血潮已涌入！全线开火，尽情蹂躏！', 'danger');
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
      city: '🏙 切换至【失陷都市主干道】—— 湿润柏油 + 18 栋废墟摩天楼',
      bridge: '🌉 切换至【跨海悬索大桥】—— 弹射板可直接把尸潮弹飞坠海！',
      airport: '✈️ 切换至【末日国际机场】—— 轰爆 4 座巨型储油罐触发连环火海！',
    };
    feed(msgs[mid], 'cyan');
  } else {
    buildMap(mid);
  }
}

document.querySelectorAll('.tool-btn').forEach((b) => b.addEventListener('click', () => selectTool(b.dataset.tool)));
document.querySelectorAll('.map-btn').forEach((b) => b.addEventListener('click', () => selectMap(b.dataset.map)));
$('btn-horde').addEventListener('click', () => { if (!S.running || S.over) return; spawnMixedWave(1.15); feed('🧟 空投 +180 混合高攻血潮！', 'danger'); });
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
    S.aimX = Math.max(-S.roadHalf + 1.5, Math.min(S.roadHalf - 1.5, hitPt.x));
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
    S.camPitch = Math.max(0.32, Math.min(1.32, S.camPitch + (e.clientY - S.lastM.y) * 0.004));
    S.lastM = { x: e.clientX, y: e.clientY };
  }
  updateAim(e);
});
window.addEventListener('pointerup', (e) => { if (e.button === 0) S.leftHold = false; if (e.button === 2) S.rightDrag = false; });
canvas.addEventListener('wheel', (e) => { S.camDist = Math.max(24, Math.min(96, S.camDist + e.deltaY * 0.04)); }, { passive: true });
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
let lastT = performance.now(), fpsFrames = 0, fpsAcc = 0, fps = 60;
const shellMat = new THREE.MeshBasicMaterial({ color: 0xffd24d });
const missileMat = new THREE.MeshBasicMaterial({ color: 0xff6220 });

function tick(now) {
  requestAnimationFrame(tick);
  const dt = Math.min(0.05, (now - lastT) * 0.001);
  lastT = now;
  fpsFrames++; fpsAcc += dt;
  if (fpsAcc >= 0.5) { fps = Math.round(fpsFrames / fpsAcc); fpsFrames = 0; fpsAcc = 0; }

  assets.oceanUniforms.uTime.value = now * 0.001;

  // Camera WASD pan & shake
  const pan = 44 * dt;
  const fx = -Math.sin(S.camYaw), fz = -Math.cos(S.camYaw);
  const rx = Math.cos(S.camYaw), rz = -Math.sin(S.camYaw);
  if (S.keys.has('KeyW') || S.keys.has('ArrowUp')) { S.camTx += fx * pan; S.camTz += fz * pan; }
  if (S.keys.has('KeyS') || S.keys.has('ArrowDown')) { S.camTx -= fx * pan; S.camTz -= fz * pan; }
  if (S.keys.has('KeyA') || S.keys.has('ArrowLeft')) { S.camTx -= rx * pan; S.camTz -= rz * pan; }
  if (S.keys.has('KeyD') || S.keys.has('ArrowRight')) { S.camTx += rx * pan; S.camTz += rz * pan; }
  S.camTx = Math.max(-26, Math.min(26, S.camTx));
  S.camTz = Math.max(-58, Math.min(56, S.camTz));

  const sh = S.camShake > 0.005 ? S.camShake * 1.5 : 0;
  S.camShake = Math.max(0, S.camShake - dt * 2.8);
  camera.position.set(
    S.camTx + Math.sin(S.camYaw) * Math.cos(S.camPitch) * S.camDist + (Math.random() - 0.5) * sh,
    Math.sin(S.camPitch) * S.camDist + (Math.random() - 0.5) * sh,
    S.camTz + Math.cos(S.camYaw) * Math.cos(S.camPitch) * S.camDist + (Math.random() - 0.5) * sh
  );
  camera.lookAt(S.camTx, 0, S.camTz);
  sun.position.set(S.camTx - 48, 76, S.camTz + 36);
  sun.target.position.set(S.camTx, 0, S.camTz);

  // Target ring
  targetRing.visible = S.running && !S.over;
  targetRing.position.set(S.aimX, 0.24, S.aimZ);
  targetRing.rotation.z += dt * 1.8;
  const sp = TOOLS[S.tool];
  const rad = sp.kind === 'build' ? (sp.r && sp.r < 10 ? sp.r : 3.2) : ({ tank: 4.5, airstrike: 13, laser: 8, swords: 15, kaiju: 8, nuke: 22 }[S.tool] || 8);
  targetRing.scale.set(rad, rad, 1);

  if (S.running && !S.over) {
    S.elapsed += dt;
    for (const k in S.cd) if (S.cd[k] > 0) S.cd[k] = Math.max(0, S.cd[k] - dt);
    if (S.comboT > 0) { S.comboT -= dt; if (S.comboT <= 0) { S.combo = 0; $('combo-box').classList.add('hidden'); } }
    if (S.nukeFlash > 0) { S.nukeFlash = Math.max(0, S.nukeFlash - dt * 1.45); $('nuke-flash').style.opacity = S.nukeFlash; }
    if (S.bloodVig > 0) { S.bloodVig = Math.max(0, S.bloodVig - dt * 0.85); $('blood-vignette').style.opacity = S.bloodVig; }
    if (S.flashLife > 0) { S.flashLife -= dt; if (S.flashLife <= 0) flashLight.intensity = 0; }

    // Waves
    S.waveT -= dt;
    if (S.waveT <= 0) {
      S.wave++;
      S.waveT = Math.max(8.5, 14.5 - S.wave * 0.45);
      spawnMixedWave(1 + S.wave * 0.24);
      feed(`🩸 第 ${S.wave} 波狂暴混编血潮袭来！（含攻城锤/跳墙猎手/翼魔）`, 'danger');
      if (S.wave % 3 === 0 && !S.boss) spawnBoss();
    }

    // Continuous Orbital Death Star Laser
    const laserOn = S.tool === 'laser' && S.leftHold;
    laserGroup.visible = laserOn;
    if (laserOn) {
      laserGroup.position.set(S.aimX, 0, S.aimZ);
      laserGroup.rotation.y += dt * 4.5;
      if (S.cd.laser <= 0) {
        S.cd.laser = 0.08;
        sfx.laser();
        triggerFlash(S.aimX, 6, S.aimZ, 0x38e8ff, 42, 0.14);
        aoeBlast(S.aimX, S.aimZ, 8.2, 240, 20, 0x38e8ff, true, true);
        S.camShake = Math.max(S.camShake, 0.16);
      }
    }

    // Acid pools
    for (let i = S.acidPools.length - 1; i >= 0; i--) {
      const ap = S.acidPools[i]; ap.life -= dt;
      for (const d of S.defs) if (Math.hypot(d.x - ap.x, d.z - ap.z) < ap.r + 1.5) d.hp -= 26 * dt;
      if (ap.life <= 0) { fxGroup.remove(ap.mesh); S.acidPools.splice(i, 1); }
    }

    // Defenses
    for (let i = S.defs.length - 1; i >= 0; i--) {
      const d = S.defs[i];
      if (d.hp <= 0) {
        spawnFireball(d.x, 1.5, d.z, 3.8, 0xff6220);
        spawnDecal(d.x, d.z, 5.5, 'crater');
        sfx.boom(0.8);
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
            if (!zb.flying && zb.type !== 'flyer' && Math.abs(zb.x - d.x) < 3.6 && Math.abs(zb.z - d.z) < 3.6) {
              const sideVx = S.mapId === 'bridge' ? (zb.x >= 0 ? 34 : -34) : (Math.random() - 0.5) * 34;
              killZombie(zb, sideVx, 32 + Math.random() * 12, -34 - Math.random() * 14, 2);
              fl++;
            }
          }
          if (fl > 0) { d.cd = 0.52; d.anim = 0.28; sfx.launchpad(); addKills(fl); }
        }
      } else if (d.type === 'grinder') {
        if (d.animNode) d.animNode.rotation.x += dt * 11.5;
        if (d.cd <= 0) {
          let ch = 0;
          for (const zb of S.zombies) {
            if (!zb.flying && zb.type !== 'flyer' && Math.abs(zb.x - d.x) < 3.5 && Math.abs(zb.z - d.z) < 2.6) {
              zb.hp -= 130;
              if (zb.hp <= 0) { killZombie(zb, (Math.random() - 0.5) * 18, 14, -14, 4); ch++; }
            }
          }
          if (ch > 0) { d.cd = 0.14; sfx.grind(); addKills(ch); }
        }
      } else if (d.type === 'gatling' && d.cd <= 0) {
        let best = null, bs = 9999;
        for (const zb of S.zombies) {
          if (zb.flying) continue;
          const dist = Math.hypot(zb.x - d.x, zb.z - d.z);
          const pri = dist * (zb.type === 'flyer' || zb.type === 'bomber' ? 0.55 : 1);
          if (dist < 38 && pri < bs) { bs = pri; best = { x: zb.x, y: zb.y + 1.1, z: zb.z }; }
        }
        if (!best && S.boss) best = { x: S.boss.x, y: 6, z: S.boss.z };
        if (best) {
          d.cd = 0.11;
          const dx = best.x - d.x, dy = best.y - 2.4, dz = best.z - d.z;
          const len = Math.max(0.1, Math.hypot(dx, dy, dz));
          if (d.animNode) d.animNode.rotation.y = Math.atan2(-dx, -dz);
          const sh = new THREE.Mesh(boxGeo, shellMat);
          sh.scale.set(0.32, 0.32, 1.1);
          sh.position.set(d.x + (dx / len) * 2.5, 2.4 + (dy / len) * 2.5, d.z + (dz / len) * 2.5);
          sh.rotation.y = Math.atan2(-dx, -dz);
          fxGroup.add(sh);
          S.shells.push({ mesh: sh, vx: (dx / len) * 88, vy: (dy / len) * 88, vz: (dz / len) * 88, dmg: 48, cannon: false, life: 0.72 });
          sfx.gatling();
        }
      } else if (d.type === 'tesla' && d.cd <= 0) {
        const hits = [];
        for (const zb of S.zombies) {
          if (!zb.flying && Math.hypot(zb.x - d.x, zb.z - d.z) < 28) {
            hits.push(zb);
            if (hits.length >= 6) break;
          }
        }
        if (hits.length > 0 || (S.boss && Math.hypot(S.boss.x - d.x, S.boss.z - d.z) < 34)) {
          d.cd = 0.72; sfx.tesla();
          const from = new THREE.Vector3(d.x, 6.2, d.z);
          let zk = 0;
          for (const h of hits) {
            spawnLightning(from, new THREE.Vector3(h.x, h.y + 1.2, h.z));
            h.hp -= 125;
            if (h.hp <= 0) { killZombie(h, (Math.random() - 0.5) * 14, 16, -16, 3); zk++; }
          }
          if (S.boss && Math.hypot(S.boss.x - d.x, S.boss.z - d.z) < 34) {
            spawnLightning(from, new THREE.Vector3(S.boss.x, 8, S.boss.z));
            S.boss.hp -= 140;
            if (S.boss.hp <= 0) destroyBoss();
          }
          addKills(zk);
        }
      }
    }

    // M1A2 Tanks
    for (let i = S.tanks.length - 1; i >= 0; i--) {
      const tk = S.tanks[i]; tk.life -= dt; tk.z -= 15 * dt;
      tk.mesh.position.set(tk.x, 0, tk.z);
      let cr = 0;
      for (const zb of S.zombies) {
        if (!zb.flying && zb.type !== 'flyer' && Math.abs(zb.x - tk.x) < 2.8 && Math.abs(zb.z - tk.z) < 4.2) {
          killZombie(zb, zb.x > tk.x ? 18 : -18, 14, -18, 4); cr++;
        }
      }
      addKills(cr);
      tk.fireCd -= dt;
      if (tk.fireCd <= 0) {
        tk.fireCd = 0.58; sfx.boom(0.85);
        const sh = new THREE.Mesh(boxGeo, shellMat);
        sh.scale.set(0.65, 0.65, 1.8);
        sh.position.set(tk.x, 2.1, tk.z - 5.2);
        fxGroup.add(sh);
        S.shells.push({ mesh: sh, vx: 0, vy: 0, vz: -76, dmg: 340, cannon: true, life: 1.4 });
      }
      if (tk.life <= 0 || tk.z < -78) { entityGroup.remove(tk.mesh); S.tanks.splice(i, 1); }
    }

    // Stealth Jets
    for (let i = S.jets.length - 1; i >= 0; i--) {
      const j = S.jets[i]; j.z -= 96 * dt; j.mesh.position.set(j.x, 26, j.z);
      if (!j.dropped && j.z <= j.tz + 28) {
        j.dropped = true;
        for (let k = 0; k < 8; k++) {
          const mm = new THREE.Mesh(boxGeo, missileMat);
          mm.scale.set(0.6, 0.6, 1.8);
          mm.position.set(j.x + (Math.random() - 0.5) * 4, 25, j.z);
          fxGroup.add(mm);
          const tx = j.tx + (Math.random() - 0.5) * 26, tz = j.tz + (Math.random() - 0.5) * 32;
          const dx = tx - mm.position.x, dy = -25, dz = tz - mm.position.z, d = Math.hypot(dx, dy, dz);
          S.missiles.push({ mesh: mm, vx: (dx / d) * 74, vy: (dy / d) * 74, vz: (dz / d) * 74 });
        }
      }
      if (j.z < -115) { entityGroup.remove(j.mesh); S.jets.splice(i, 1); }
    }

    // Missiles
    for (let i = S.missiles.length - 1; i >= 0; i--) {
      const m = S.missiles[i];
      m.mesh.position.x += m.vx * dt; m.mesh.position.y += m.vy * dt; m.mesh.position.z += m.vz * dt;
      if (m.mesh.position.y <= 0.5) {
        sfx.boom(1.0); S.camShake = Math.max(S.camShake, 0.42);
        triggerFlash(m.mesh.position.x, 4, m.mesh.position.z, 0xff7824, 34, 0.22);
        spawnRing(m.mesh.position.x, m.mesh.position.z, 11, 0xff7824);
        aoeBlast(m.mesh.position.x, m.mesh.position.z, 11, 400, 26, 0xff6e20, true, true);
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
        if (Math.hypot(s.mesh.position.x - zb.x, s.mesh.position.y - (zb.y + 1), s.mesh.position.z - zb.z) < zb.r + (s.cannon ? 2.0 : 0.9)) {
          if (s.cannon) aoeBlast(s.mesh.position.x, s.mesh.position.z, 7.8, s.dmg, 22, 0xff8224, false, true);
          else { zb.hp -= s.dmg; if (zb.hp <= 0) { killZombie(zb, (Math.random() - 0.5) * 8, 8, -10, 2); addKills(1); } }
          hit = true; break;
        }
      }
      if (!hit && S.boss && Math.hypot(s.mesh.position.x - S.boss.x, s.mesh.position.z - S.boss.z) < 5.2) {
        S.boss.hp -= s.dmg; if (S.boss.hp <= 0) destroyBoss(); hit = true;
      }
      if (hit || s.life <= 0) { fxGroup.remove(s.mesh); S.shells.splice(i, 1); }
    }

    // Tactical Nukes
    for (let i = S.nukes.length - 1; i >= 0; i--) {
      const nk = S.nukes[i]; nk.y -= 54 * dt; nk.mesh.position.y = nk.y;
      if (nk.y <= 1) {
        sfx.nuke(); S.nukeFlash = 1.0; S.camShake = 2.0;
        triggerFlash(nk.x, 18, nk.z, 0xffaa38, 95, 1.4);
        spawnMushroom(nk.x, nk.z);
        spawnRing(nk.x, nk.z, 48, 0xff8824);
        spawnDecal(nk.x, nk.z, 24, 'crater');
        aoeBlast(nk.x, nk.z, 46, 3200, 46, 0xff7824, true, true);
        fxGroup.remove(nk.mesh); S.nukes.splice(i, 1);
      }
    }

    // Mushroom clouds
    for (let i = S.mushrooms.length - 1; i >= 0; i--) {
      const m = S.mushrooms[i]; m.life -= dt;
      const p = 1 - Math.max(0, m.life / m.maxL);
      m.mesh.scale.setScalar(0.25 + Math.pow(p, 0.45) * 1.45);
      m.mesh.rotation.y += dt * 0.5;
      if (m.life <= 0) { fxGroup.remove(m.mesh); S.mushrooms.splice(i, 1); }
    }

    // Sword Rains
    for (let i = S.rains.length - 1; i >= 0; i--) {
      const sr = S.rains[i]; sr.life -= dt;
      for (const b of sr.blades) {
        if (!b.hit) {
          b.y -= 66 * dt; b.mesh.position.y = Math.max(0.5, b.y);
          if (b.y <= 0.6) { b.hit = true; aoeBlast(b.x, b.z, 4.2, 220, 16, 0x42ffaa, true, false); }
        }
      }
      if (sr.life <= 0) { for (const b of sr.blades) fxGroup.remove(b.mesh); S.rains.splice(i, 1); }
    }

    // 22m Kaiju Mechs
    for (let i = S.mechs.length - 1; i >= 0; i--) {
      const m = S.mechs[i]; m.life -= dt;
      if (!m.land) {
        m.y -= 120 * dt;
        if (m.y <= 0) {
          m.y = 0; m.land = true; sfx.boom(2.0); S.camShake = 1.4;
          spawnRing(m.x, m.z, 26, 0x38e8ff);
          aoeBlast(m.x, m.z, 22, 1100, 34, 0x38e8ff, true, true);
        }
        m.mesh.position.set(m.x, m.y, m.z);
      } else {
        let tx = m.x, tz = m.z - 18;
        if (S.boss) { tx = S.boss.x; tz = S.boss.z; }
        else {
          let bd = 52;
          for (const zb of S.zombies) {
            if (!zb.flying) { const d = Math.hypot(zb.x - m.x, zb.z - m.z); if (d < bd) { bd = d; tx = zb.x; tz = zb.z; } }
          }
        }
        const dx = tx - m.x, dz = tz - m.z, d = Math.hypot(dx, dz);
        if (d > 8) {
          m.x = Math.max(-S.roadHalf + 3, Math.min(S.roadHalf - 3, m.x + (dx / d) * 8 * dt));
          m.z = Math.max(PLAY_MIN_Z + 10, Math.min(PLAY_MAX_Z - 6, m.z + (dz / d) * 8 * dt));
          m.step += dt * 4.5;
        }
        m.mesh.position.set(m.x, Math.abs(Math.sin(m.step)) * 0.85, m.z);
        if (d > 0.2) m.mesh.rotation.y = Math.atan2(-dx, -dz);

        let st = 0;
        for (const zb of S.zombies) {
          if (!zb.flying && zb.type !== 'flyer' && Math.hypot(zb.x - m.x, zb.z - m.z) < 6.2 + zb.r) {
            killZombie(zb, (zb.x - m.x) * 4, 16, (zb.z - m.z) * 4, 2); st++;
          }
        }
        addKills(st);

        m.bCd -= dt;
        if (m.bCd <= 0) { m.bCd = 3.1; m.bT = 1.0; sfx.roar(); triggerFlash(m.x, 12, m.z, 0x38e8ff, 48, 0.8); }
        if (m.bT > 0) {
          m.bT -= dt;
          const bx = -Math.sin(m.mesh.rotation.y), bz = -Math.cos(m.mesh.rotation.y);
          for (let s = 1; s <= 5; s++) {
            spawnFireball(m.x + bx * s * 8, 10, m.z + bz * s * 8, 2.2, 0x38e8ff);
            aoeBlast(m.x + bx * s * 8, m.z + bz * s * 8, 6.4, 240 * dt * 14, 22, 0x38e8ff, true, false);
          }
        }
      }
      if (m.life <= 0) { entityGroup.remove(m.mesh); S.mechs.splice(i, 1); }
    }

    // 8 Zombie Archetypes
    for (let i = S.zombies.length - 1; i >= 0; i--) {
      const zb = S.zombies[i];
      if (zb.flying) {
        zb.flyL -= dt; zb.x += zb.vx * dt; zb.y += zb.vy * dt; zb.z += zb.vz * dt; zb.vy -= 36 * dt;
        const fl = (S.mapId === 'bridge' && Math.abs(zb.x) > 23.5) ? -14 : 0;
        if (zb.y < fl) { zb.y = fl; zb.vy *= -0.3; if (fl === 0) spawnDecal(zb.x, zb.z, 1.9, 'blood'); }
        zb.mesh.position.set(zb.x, zb.y, zb.z);
        zb.mesh.rotation.x += zb.spinX * dt; zb.mesh.rotation.z += zb.spinZ * dt;
        if (zb.flyL <= 0) { entityGroup.remove(zb.mesh); S.zombies.splice(i, 1); }
        continue;
      }
      if (zb.atkCd > 0) zb.atkCd -= dt;
      const vx = Math.sin(S.elapsed * 1.1 + zb.ph) * 1.4, vz = zb.spd;

      if (zb.type === 'flyer') {
        zb.x = Math.max(-S.roadHalf, Math.min(S.roadHalf, zb.x + vx * dt));
        zb.z += vz * dt;
        zb.y = zb.baseY + Math.sin(S.elapsed * 6 + zb.ph) * 1.2;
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
            if (zb.jumpY <= 0.01 && zb.jumpV <= 0) zb.jumpV = 9.5;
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

      if (zb.z >= GATE_Z - 3.2) {
        zb.z = GATE_Z - 3.2;
        if (zb.atkCd <= 0) {
          zb.atkCd = 0.75; S.gateHp -= zb.dmg * 0.55;
          S.camShake = Math.max(S.camShake, 0.18); S.bloodVig = Math.max(S.bloodVig, 0.42);
          if (S.gateHp <= 0) {
            S.gateHp = 0; S.over = true;
            $('go-summary').textContent = `你在第 ${S.wave} 波血腥狂潮中累计碎尸击杀 ${S.kills.toLocaleString()} 只高危丧尸！`;
            $('gameover-overlay').classList.remove('hidden');
          }
        }
      }
    }

    // 16m Boss
    if (S.boss) {
      S.boss.z += 4.2 * dt;
      S.boss.mesh.position.set(S.boss.x, Math.abs(Math.sin(S.elapsed * 3.2)) * 0.85, S.boss.z);
      for (const d of S.defs) if (Math.hypot(d.x - S.boss.x, d.z - S.boss.z) < 6) d.hp -= 180 * dt;
      if (S.boss.z >= GATE_Z - 5.5) {
        S.boss.z = GATE_Z - 5.5; S.gateHp -= 85 * dt; S.bloodVig = Math.max(S.bloodVig, 0.65);
        if (S.gateHp <= 0) {
          S.gateHp = 0; S.over = true;
          $('go-summary').textContent = `16 米血肉尸王踏平了防线！第 ${S.wave} 波累计碎尸击杀 ${S.kills.toLocaleString()} 只！`;
          $('gameover-overlay').classList.remove('hidden');
        }
      }
    }

    // Bouncing Gore Gibs + VFX Updates
    for (let i = S.gibs.length - 1; i >= 0; i--) {
      const g = S.gibs[i]; g.life -= dt;
      g.mesh.position.x += g.vx * dt; g.mesh.position.y += g.vy * dt; g.mesh.position.z += g.vz * dt;
      g.vy -= 34 * dt; g.mesh.rotation.x += g.sx * dt; g.mesh.rotation.z += g.sz * dt;
      const fl = (S.mapId === 'bridge' && Math.abs(g.mesh.position.x) > 23.5) ? -14 : 0.18;
      if (g.mesh.position.y < fl) {
        g.mesh.position.y = fl; g.vy *= -0.35; g.vx *= 0.62; g.vz *= 0.62;
        if (!g.splashed && fl > -1) { g.splashed = true; spawnDecal(g.mesh.position.x, g.mesh.position.z, 1.4 + Math.random() * 1.4, 'blood'); }
      }
      if (g.life <= 0) { fxGroup.remove(g.mesh); S.gibs.splice(i, 1); }
    }
    for (let i = S.fireballs.length - 1; i >= 0; i--) {
      const f = S.fireballs[i]; f.life -= dt; f.mesh.position.y += dt * 3.6;
      const p = 1 - Math.max(0, f.life / f.maxL);
      f.mesh.scale.setScalar(f.maxS * (p < 0.35 ? p / 0.35 : Math.max(0.05, 1 - (p - 0.35) * 1.15)));
      if (f.life <= 0) { fxGroup.remove(f.mesh); S.fireballs.splice(i, 1); }
    }
    for (let i = S.sparks.length - 1; i >= 0; i--) {
      const s = S.sparks[i]; s.life -= dt;
      s.mesh.position.x += s.vx * dt; s.mesh.position.y = Math.max(0.1, s.mesh.position.y + s.vy * dt); s.mesh.position.z += s.vz * dt; s.vy -= 26 * dt;
      if (s.life <= 0) { fxGroup.remove(s.mesh); S.sparks.splice(i, 1); }
    }
    for (let i = S.rings.length - 1; i >= 0; i--) {
      const r = S.rings[i]; r.life -= dt;
      const p = 1 - Math.max(0, r.life / r.maxL);
      r.mesh.scale.setScalar(1.2 + p * r.maxR);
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
    $('decal-val').textContent = String(S.decals.length);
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
  $('load-status').textContent = `加载 Blender 3D 高模与 PBR 贴图中... ${Math.round(pct * 100)}%`;
}).then(() => {
  buildMap('city');
  $('load-status').textContent = '✅ 23 套 Blender PBR 高模 + 20 张 512px 法线/血泊贴图已就绪！';
  const btn = $('btn-start');
  btn.disabled = false;
  btn.textContent = '🔥 进入战场 · 开始血腥蹂躏';
  requestAnimationFrame(tick);
});
