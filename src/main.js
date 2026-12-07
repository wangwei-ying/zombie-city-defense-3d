import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { AssetLibrary, ZOMBIE_TYPES, GIB_TYPES } from './assets.js';
import { SFX } from './sfx.js';
import { PhysicsWorld } from './physics.js';

// ==================== WORLD CONSTANTS: 1,600m x 1,600m + 24,000 LIVE ZOMBIES + 300,000 STREAMED CORPSES ====================
const WORLD_SPAN = 1600;
const WORLD_HALF = 800;
const TERRAIN_SEGS = 160;
const FIRE_GRID = 160;
const FIRE_CELL = WORLD_SPAN / FIRE_GRID;
const MATCH_SECONDS = 180;

// 24,000 Live Moving Zombies stored in Zero-GC TypedArrays + 32x32 (50m) Live Density Heatmap!
const Z_MAX = 24000;
const DENS_GRID = 32;
const DENS_CELL = WORLD_SPAN / DENS_GRID; // 50m per heatmap cell!

// Max simultaneously rendered on-screen live zombies per archetype (frustum-culled, up to 7,500 on screen!)
const Z_VIS_CAP = {
  walker: 2400, sprinter: 1100, crawler: 600, hazmat: 500, riot: 450, boomer: 420,
  spitter: 350, leaper: 420, ram: 260, bomber: 360, flyer: 420, necro: 220,
};
const Z_SPEC_LIST = [
  { key: 'walker',   hp: 70,  spd: 10.0, r: 0.72, rw: 8,  y: 0,  w: 0.34 },
  { key: 'sprinter', hp: 55,  spd: 18.0, r: 0.68, rw: 11, y: 0,  w: 0.16 },
  { key: 'crawler',  hp: 45,  spd: 6.0,  r: 0.68, rw: 9,  y: 0,  w: 0.08 },
  { key: 'hazmat',   hp: 145, spd: 9.0,  r: 0.78, rw: 14, y: 0,  w: 0.08 },
  { key: 'riot',     hp: 300, spd: 7.8,  r: 0.92, rw: 22, y: 0,  w: 0.06 },
  { key: 'boomer',   hp: 110, spd: 7.4,  r: 1.15, rw: 20, y: 0,  w: 0.06 },
  { key: 'spitter',  hp: 80,  spd: 9.2,  r: 0.72, rw: 18, y: 0,  w: 0.04 },
  { key: 'leaper',   hp: 100, spd: 15.0, r: 0.82, rw: 20, y: 0,  w: 0.05 },
  { key: 'ram',      hp: 580, spd: 6.8,  r: 1.75, rw: 50, y: 0,  w: 0.03 },
  { key: 'bomber',   hp: 75,  spd: 14.5, r: 0.82, rw: 24, y: 0,  w: 0.04 },
  { key: 'flyer',    hp: 80,  spd: 16.0, r: 1.15, rw: 20, y: 15, w: 0.04 },
  { key: 'necro',    hp: 250, spd: 7.0,  r: 0.95, rw: 42, y: 0,  w: 0.02 },
];
const BOSS_CATALOG = [
  { key: 'boss_butcher',  name: '32m 缝合屠夫巨兽', hp: 22000, spd: 7.0, r: 11.0, rw: 950 },
  { key: 'boss_behemoth', name: '38m 骨刺巨兽',     hp: 30000, spd: 7.6, r: 12.5, rw: 1300 },
  { key: 'boss_colossus', name: '44m 四臂末日尸神', hp: 42000, spd: 6.2, r: 15.0, rw: 2000 },
];

const UNIT_META = {
  tank:       { icon: '🚜', label: 'M1A2坦克',   model: 'tank_m1a2',   spd: 15.5, turnSpd: 1.7, isoDist: 78,  scale: 1.0 },
  flamer:     { icon: '🔥', label: '喷火战车',   model: 'flamer_tank', spd: 18.0, turnSpd: 2.0, isoDist: 78,  scale: 1.0 },
  tesla:      { icon: '⚡', label: '磁暴坦克',   model: 'tesla_tank',  spd: 14.5, turnSpd: 1.7, isoDist: 82,  scale: 1.0 },
  apache:     { icon: '🚁', label: '阿帕奇炮艇', model: 'apache_heli', spd: 30.0, turnSpd: 2.3, isoDist: 96,  scale: 1.35 },
  cultivator: { icon: '⚔️', label: '御剑剑仙',   model: 'cultivator',  spd: 32.0, turnSpd: 2.6, isoDist: 74,  scale: 1.45 },
  jet:        { icon: '✈️', label: 'F-22战机',   model: 'fighter_jet', spd: 62.0, turnSpd: 1.35, isoDist: 125, scale: 1.85 },
  kaiju:      { icon: '🤖', label: '22m机甲',    model: 'kaiju_mech',  spd: 12.5, turnSpd: 1.4, isoDist: 118, scale: 1.0 },
};

// ==================== 8 STARTER APEX SQUADS ====================
const STARTER_CARDS = [
  { id: 's_tank',   icon: '🚜', tag: '重装装甲师', name: 'M1A2 坦克连 (×3)', desc: '3 辆全自动 M1A2 主战坦克！120mm 高爆炮 + 同轴重机枪边跑边扫射，碾碎尸海炸塌大楼！', fn: () => spawnUnit('tank', 3) },
  { id: 's_cult',   icon: '⚔️', tag: '东方修仙宗门', name: '蜀山御剑剑仙 (×3)', desc: '3 名御剑飞空剑仙！高速追猎最密尸潮，自动降下万剑归宗 + 紫霄天雷 + 焚天剑火！', fn: () => spawnUnit('cultivator', 3) },
  { id: 's_apache', icon: '🚁', tag: '陆航武装中队', name: '阿帕奇炮艇 (×3)', desc: '3 架低空盘旋 AH-64 炮艇！30mm 链炮持续点射 + 齐射海德拉火箭弹幕洗地！', fn: () => spawnUnit('apache', 3) },
  { id: 's_tesla',  icon: '⚡', tag: '红警磁暴军团', name: '特斯拉磁暴坦克 (×3)', desc: '3 辆高压磁暴坦克！每次放电触发 10 连弹射高压电弧，成片烤焦密集群尸！', fn: () => spawnUnit('tesla', 3) },
  { id: 's_flam',   icon: '🔥', tag: '炼狱焦土纵火团', name: '凝固汽油喷火车 (×3)', desc: '3 辆重装喷火战车！所过之处瞬间引燃千里草原与森林野火，顺风蔓延烧烤万尸！', fn: () => spawnUnit('flamer', 3) },
  { id: 's_jet',    icon: '✈️', tag: '战略隐身空军', name: 'F-22 轰炸编队 (×3)', desc: '3 架隐身轰炸机锁定全图热力最高尸海，高频地毯式投掷巡航燃烧弹！', fn: () => spawnUnit('jet', 3) },
  { id: 's_kaiju',  icon: '🤖', tag: '猎人巨兽计划', name: '22m 机甲巨兽 (×2)', desc: '2 台 22 米重装军事机甲！踩碎高楼尸海，持续横扫 90 米宽幅原子等离子吐息！', fn: () => spawnUnit('kaiju', 2) },
  { id: 's_nuke',   icon: '☢️', tag: '末日联合特遣', name: '坦克×2 + 轨道核卫星', desc: '2 辆坦克先遣开路 + 轨道核卫星自动锁定全图最密尸堆定时降下战术核弹！', fn: () => { spawnUnit('tank', 2); S.upg.nukeSats++; launchAutoNuke(); } },
];

// ==================== 36 ROGUELIKE CARDS (6 SYNERGY SCHOOLS + 4 RARITIES!) ====================
const ROGUE_CARDS = [
  // --- A. 兵种增援系 (10张) ---
  { id: 'c_tank',    rarity: 'rare',   icon: '🚜', tag: '装甲增援', name: '增派 M1A2 坦克 ×2', desc: '空降 2 辆 M1A2 坦克独立分片清图，双管火炮与重机枪疯狂扫荡！', apply: () => spawnUnit('tank', 2) },
  { id: 'c_apache',  rarity: 'rare',   icon: '🚁', tag: '陆航增援', name: '增派阿帕奇炮艇 ×2', desc: '2 架武装直升机低空突入最密尸海，火箭巢与链炮狂倾弹雨！', apply: () => spawnUnit('apache', 2) },
  { id: 'c_tesla',   rarity: 'epic',   icon: '⚡', tag: '磁暴增援', name: '增派特斯拉磁暴坦克 ×2', desc: '2 辆磁暴坦克加入战场，高压连环闪电成排电碎尸群！', apply: () => spawnUnit('tesla', 2) },
  { id: 'c_cult',    rarity: 'epic',   icon: '⚔️', tag: '仙宗增援', name: '召唤蜀山剑仙 ×2', desc: '2 名御剑剑仙御风降临，自动索敌狂放万剑归宗与九霄神雷！', apply: () => spawnUnit('cultivator', 2) },
  { id: 'c_flam',    rarity: 'rare',   icon: '🔥', tag: '纵火增援', name: '增派炼狱喷火车 ×2', desc: '2 辆凝固汽油战车冲锋点火，把 1,600m 草原森林烧成焦土火海！', apply: () => spawnUnit('flamer', 2) },
  { id: 'c_jet',     rarity: 'epic',   icon: '✈️', tag: '空军增援', name: '增派 F-22 轰炸机 ×2', desc: '2 架隐身战机加入空袭，精准锁定全图密度最高尸堆地毯轰炸！', apply: () => spawnUnit('jet', 2) },
  { id: 'c_kaiju',   rarity: 'legend', icon: '🤖', tag: '传说巨兽', name: '空投 22m 机甲巨兽 ×1', desc: '空投 1 台 22 米巨型机甲踏平城镇高楼并横扫原子光束！', apply: () => spawnUnit('kaiju', 1) },
  { id: 'c_nuke',    rarity: 'legend', icon: '☢️', tag: '传说卫星', name: '轨道核打击卫星 +1', desc: '新增一颗自动核打击卫星，并立刻锁定最密尸堆投放 1 发战术核弹！', apply: () => { S.upg.nukeSats++; launchAutoNuke(); } },
  { id: 'c_mix',     rarity: 'legend', icon: '🎖️', tag: '合成旅空投', name: '联合合成旅空降', desc: '同时空降 M1A2坦克×1 + 阿帕奇×1 + 磁暴坦克×1 + 剑仙×1！', apply: () => { spawnUnit('tank', 1); spawnUnit('apache', 1); spawnUnit('tesla', 1); spawnUnit('cultivator', 1); } },
  { id: 'c_mythic',  rarity: 'mythic', icon: '👑', tag: '神话·末日军团', name: '诸神黄昏全军降临', desc: '同时派出 22m机甲×1 + F-22×2 + 剑仙×2 + 核卫星+1，瞬间引爆全图大屠杀！', apply: () => { spawnUnit('kaiju', 1); spawnUnit('jet', 2); spawnUnit('cultivator', 2); S.upg.nukeSats++; launchAutoNuke(); } },

  // --- B. 重炮与空军火力质变 (9张) ---
  { id: 'u_twin',    rarity: 'epic',   icon: '💥', tag: '坦克质变', name: '多联装主炮 + 爆破扩张', desc: '所有坦克齐射炮弹 +1、全局爆炸半径 +28%、真 3D 弹坑更深！', apply: () => { S.upg.tankMulti++; S.upg.blastMul *= 1.28; } },
  { id: 'u_cluster', rarity: 'epic',   icon: '💣', tag: '弹药质变', name: '集束子母高爆弹', desc: '坦克炮弹与战机导弹落地额外裂变出 4 颗子母榴弹二次轰炸！', apply: () => { S.upg.clusterLvl++; } },
  { id: 'u_hmg',     rarity: 'rare',   icon: '🔫', tag: '机枪超频', name: '坦克同轴贫铀火神炮', desc: '所有坦克与阿帕奇近防机枪射速翻倍、单发穿甲伤害 +80%！', apply: () => { S.upg.mgPow *= 1.8; } },
  { id: 'u_hydra',   rarity: 'epic',   icon: '🚀', tag: '陆航质变', name: '阿帕奇地狱火齐射舱', desc: '阿帕奇每次火箭齐射数量 +4、爆炸半径 +25%！', apply: () => { S.upg.heliRockets += 4; S.upg.blastMul *= 1.15; } },
  { id: 'u_carpet',  rarity: 'epic',   icon: '🛫', tag: '空军质变', name: 'F-22 战略饱和轰炸', desc: 'F-22 每次俯冲投弹量 +6 枚，整条街道瞬间化作焦土血海！', apply: () => { S.upg.jetBombs += 6; } },
  { id: 'u_beam',    rarity: 'legend', icon: '🔥', tag: '机甲质变', name: '机甲过载等离子横扫', desc: '22m 机甲原子吐息射程 +45%、伤害 +90% 且沿途引燃大片野火！', apply: () => { S.upg.kaijuPow *= 1.9; } },
  { id: 'u_nukecd',  rarity: 'legend', icon: '☄️', tag: '核平超频', name: '热核速射装填 + 立即核爆', desc: '立刻降下 1 发战术核弹洗地，所有轨道核卫星冷却缩减 35%！', apply: () => { S.upg.nukeCdMul *= 0.65; launchAutoNuke(); } },
  { id: 'u_ion',     rarity: 'mythic', icon: '🛰️', tag: '神话·天基武器', name: '天基离子轨道炮阵', desc: '每 5 秒自动锁定全图最密尸堆降下高能离子天火柱，瞬间汽化上千丧尸！', apply: () => { S.upg.ionLvl++; } },
  { id: 'u_globald', rarity: 'rare',   icon: '⚔️', tag: '全局火力', name: '全军穿甲高爆弹药', desc: '所有单位全局伤害 +45%，对 44m 巨型尸神伤害额外 +60%！', apply: () => { S.upg.dmgMul *= 1.45; S.upg.bossMul *= 1.6; } },

  // --- C. 修仙与雷电连锁系 (6张) ---
  { id: 'u_sword',   rarity: 'epic',   icon: '🗡️', tag: '剑道飞升', name: '万剑归宗 · 剑阵翻倍', desc: '剑仙每次御剑齐发飞剑数 +55%、剑气穿透范围更大！', apply: () => { S.upg.swordPow *= 1.55; } },
  { id: 'u_thunder', rarity: 'epic',   icon: '🌩️', tag: '雷法神通', name: '紫霄九天引雷诀', desc: '剑仙每次放剑阵额外召唤 5 道紫霄天雷劈炸尸海并炸塌高楼！', apply: () => { S.upg.thunderLvl++; } },
  { id: 'u_tesla_b', rarity: 'epic',   icon: '⚡', tag: '磁暴质变', name: '超导高压链式电弧', desc: '特斯拉磁暴坦克闪电弹射次数 +8、跳跃范围扩大 45%！', apply: () => { S.upg.teslaChain += 8; S.upg.teslaDmg *= 1.4; } },
  { id: 'u_emp',     rarity: 'legend', icon: '🌀', tag: '电磁风暴', name: '球状闪电雷暴核心', desc: '磁暴闪电末端 50% 概率引爆高能球状雷爆，连锁引燃周围草地！', apply: () => { S.upg.teslaBlast++; } },
  { id: 'u_swordf',  rarity: 'rare',   icon: '🏮', tag: '仙火融合', name: '三昧真火御剑术', desc: '飞剑落地自带三昧真火，点燃大面积野火且野火伤害 +80%！', apply: () => { S.upg.fireDmg *= 1.8; S.upg.swordPow *= 1.25; } },
  { id: 'u_ascend',  rarity: 'mythic', icon: '☯️', tag: '神话·渡劫飞升', name: '诛仙剑阵 · 天雷地火', desc: '额外召唤 2 名剑仙，飞剑数量 ×1.8 且每次攻击附带全屏天雷震荡！', apply: () => { spawnUnit('cultivator', 2); S.upg.swordPow *= 1.8; S.upg.thunderLvl += 2; } },

  // --- D. 血腥爆浆与连环尸爆系 (5张) ---
  { id: 'u_chain',   rarity: 'legend', icon: '🩸', tag: '血腥质变', name: '爆浆血瘟连环引爆', desc: '丧尸死亡 36% 概率剧烈爆浆自爆，连锁炸死周围尸群并狂喷血海！', apply: () => { S.upg.bloodChain = Math.min(0.85, S.upg.bloodChain + 0.36); } },
  { id: 'u_geyser',  rarity: 'epic',   icon: '🌋', tag: '血海质变', name: '高压血泉碎尸冲击', desc: '爆浆连锁半径 +40%、伤害翻倍，炸飞漫天断肢堆成尸山！', apply: () => { S.upg.chainRad += 5; S.upg.chainDmg *= 1.8; } },
  { id: 'u_frenzy',  rarity: 'epic',   icon: '😈', tag: '嗜血狂暴', name: '血海狂热 · 越杀越快', desc: '全军开火速度 +40%、移动与巡航速度 +25%，进入无休止收割模式！', apply: () => { S.upg.fireRate *= 1.4; S.upg.unitSpd *= 1.25; } },
  { id: 'u_bossk',   rarity: 'rare',   icon: '☠️', tag: '猎神专精', name: '弑神穿甲重弹', desc: '对 32m–44m 尸神伤害 +150%，击杀尸神立即额外掉落 1 次肉鸽进化！', apply: () => { S.upg.bossMul *= 2.5; S.upg.bossBonusDraft = true; } },
  { id: 'u_plague',  rarity: 'mythic', icon: '☣️', tag: '神话·血瘟纪元', name: '猩红灭世连锁瘟疫', desc: '血瘟尸爆触发率拉满 + 范围翻倍，一发炮弹就能引发整条街道多米诺骨牌尸爆！', apply: () => { S.upg.bloodChain = Math.min(0.92, S.upg.bloodChain + 0.50); S.upg.chainRad += 7; S.upg.chainDmg *= 2.2; } },

  // --- E. 野火蔓延与物理毁灭系 (4张) ---
  { id: 'u_napalm',  rarity: 'rare',   icon: '🔥', tag: '野火质变', name: '凝固汽油 · 烈风野火', desc: '草地与森林火焰蔓延速度 ×2.0、灼烧伤害 ×2.4，千里草原瞬间化炼狱！', apply: () => { S.upg.fireSpread *= 2.0; S.upg.fireDmg *= 2.4; } },
  { id: 'u_demo',    rarity: 'epic',   icon: '🏢', tag: '拆楼狂魔', name: '高楼爆破连锁殉爆', desc: '每栋被摧毁的高楼倒塌时引发 45m 巨型废墟爆炸，瞬间碾杀周边数百丧尸！', apply: () => { S.upg.bldBomb++; } },
  { id: 'u_quake',   rarity: 'epic',   icon: '🌍', tag: '地形破坏', name: '地震深坑冲击波', desc: '每次轰出 3D 地形弹坑时范围额外扩大 35%，震碎沿途树木与尸群！', apply: () => { S.upg.blastMul *= 1.32; S.upg.craterMul *= 1.45; } },
  { id: 'u_meteor',  rarity: 'legend', icon: '☄️', tag: '天灾降临', name: '末日陨石火雨', desc: '每 6 秒向全图最密尸海随机砸下 4 颗燃烧陨石，轰出深坑并点燃千里野火！', apply: () => { S.upg.meteorLvl++; } },

  // --- F. 经济与黑科技光环 (2张) ---
  { id: 'u_econ',    rarity: 'rare',   icon: '💰', tag: '战争经济', name: '战功暴涨 · 抽卡打折', desc: '立刻获得 $800 战功，所有击杀战功 +60% 且抽卡涨价大幅降低！', apply: () => { S.funds += 800; S.upg.fundMul *= 1.6; S.draftCost = Math.max(250, Math.floor(S.draftCost * 0.72)); } },
  { id: 'u_hyper',   rarity: 'legend', icon: '⚡', tag: '全军超频', name: '全军量子超频引擎', desc: '所有单位攻速 +55%、移速 +35%、全局爆炸半径 +20%！', apply: () => { S.upg.fireRate *= 1.55; S.upg.unitSpd *= 1.35; S.upg.blastMul *= 1.2; } },
];

const RIVALS_BASE = [
  { name: '☠ 核平狂魔·老王', rate: 145 },
  { name: '⚔️ 蜀山大剑宗',   rate: 118 },
  { name: '🚁 陆航屠尸大队', rate: 95 },
  { name: '⚡ 红警磁暴师',   rate: 78 },
  { name: '🔥 千里焦土团',   rate: 62 },
  { name: '✈️ 幽灵空军团',   rate: 48 },
  { name: '🧟 末日新人指挥官', rate: 30 },
];

const $ = (id) => document.getElementById(id);

// ==================== 1. RENDERER + MAIN CAMERA + LIVE SECOND-PERSON PiP CAMERA ====================
const canvas = $('gl-canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.autoClear = false;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x6b7782);
scene.fog = new THREE.FogExp2(0x64707a, 0.00078);

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.06).texture;

const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 1.0, 2200);
const pipCamera = new THREE.PerspectiveCamera(56, 302 / 174, 1.0, 1400);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.16, 0.25, 1.85);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());

const hemi = new THREE.HemisphereLight(0xb8cde0, 0x3f3a32, 1.15);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xfff1d8, 2.55);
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
const phys = new PhysicsWorld();
const tmpQuat = new THREE.Quaternion();
const tmpOff = new THREE.Vector3();

// ==================== 2. 1,600m PROCEDURAL DEFORMABLE TERRAIN + 2048px BLOOD/ASH CANVAS ====================
let mapSeed = Math.floor(Math.random() * 99999);
let terrainGeo = null;
let terrainMesh = null;
let terrainBaseH = new Float32Array((TERRAIN_SEGS + 1) * (TERRAIN_SEGS + 1));
let terrainCrater = new Float32Array((TERRAIN_SEGS + 1) * (TERRAIN_SEGS + 1));
let terrainGeoDirty = false;
let terrainNormTimer = 0;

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
  const pxR = Math.max(4, (worldRadius / WORLD_SPAN) * SURF_TEX);

  if (kind === 'blood') {
    if (assets.bloodStampImgs.length > 0) {
      const img = assets.bloodStampImgs[(Math.random() * assets.bloodStampImgs.length) | 0];
      const sz = pxR * 2.55;
      surfCtx.save();
      surfCtx.translate(cx, cy);
      surfCtx.rotate(Math.random() * Math.PI * 2);
      surfCtx.globalAlpha = 0.88;
      surfCtx.drawImage(img, -sz * 0.5, -sz * 0.5, sz, sz);
      surfCtx.restore();
      // Add extra fine arterial spatter streaks outward
      for (let i = 0; i < Math.min(3, splashes); i++) {
        const a = Math.random() * Math.PI * 2, d = pxR * (0.4 + Math.random() * 1.15), r = pxR * (0.10 + Math.random() * 0.24);
        surfCtx.fillStyle = i % 2 === 0 ? 'rgba(84, 3, 7, 0.84)' : 'rgba(138, 7, 11, 0.72)';
        surfCtx.beginPath(); surfCtx.ellipse(cx + Math.cos(a) * d, cy + Math.sin(a) * d, r * 1.9, r * 0.55, a, 0, Math.PI * 2); surfCtx.fill();
      }
    } else {
      const grad = surfCtx.createRadialGradient(cx, cy, pxR * 0.1, cx, cy, pxR);
      grad.addColorStop(0.0, 'rgba(72, 2, 5, 0.94)');
      grad.addColorStop(0.65, 'rgba(132, 6, 10, 0.80)');
      grad.addColorStop(1.0, 'rgba(110, 4, 8, 0.0)');
      surfCtx.fillStyle = grad;
      surfCtx.beginPath(); surfCtx.arc(cx, cy, pxR, 0, Math.PI * 2); surfCtx.fill();
    }
  } else if (kind === 'ember') {
    // Glowing orange-red ember scorch rim along the active advancing wildfire edge!
    const grad = surfCtx.createRadialGradient(cx, cy, pxR * 0.25, cx, cy, pxR);
    grad.addColorStop(0.0, 'rgba(20, 17, 15, 0.90)');
    grad.addColorStop(0.68, 'rgba(72, 24, 8, 0.78)');
    grad.addColorStop(0.88, 'rgba(215, 78, 14, 0.62)');
    grad.addColorStop(1.0, 'rgba(215, 78, 14, 0.0)');
    surfCtx.fillStyle = grad;
    surfCtx.beginPath(); surfCtx.arc(cx, cy, pxR, 0, Math.PI * 2); surfCtx.fill();
  } else {
    // Matte blackened scorched ash left behind after the fire front passes!
    const grad = surfCtx.createRadialGradient(cx, cy, pxR * 0.2, cx, cy, pxR);
    grad.addColorStop(0.0, 'rgba(18, 16, 15, 0.95)');
    grad.addColorStop(0.72, 'rgba(28, 25, 22, 0.78)');
    grad.addColorStop(1.0, 'rgba(28, 25, 22, 0.0)');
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
  const effD = depth * S.upg.craterMul;

  for (let iz = minZ; iz <= maxZ; iz++) {
    const vz = (iz / TERRAIN_SEGS) * WORLD_SPAN - WORLD_HALF;
    for (let ix = minX; ix <= maxX; ix++) {
      const vx = (ix / TERRAIN_SEGS) * WORLD_SPAN - WORLD_HALF;
      const d = Math.hypot(vx - wx, vz - wz);
      if (d < rad * 1.25) {
        const idx = iz * stride + ix;
        const n = d / rad;
        const delta = n < 1.0 ? -effD * Math.cos(n * Math.PI * 0.5) : effD * 0.22 * (1.25 - n) * 4.0;
        terrainCrater[idx] = Math.max(-18.0, terrainCrater[idx] + delta);
        pos.setY(idx, terrainBaseH[idx] + terrainCrater[idx]);
      }
    }
  }
  terrainGeoDirty = true;
  paintSurface(wx, wz, rad * 1.25, 'char', 0);
}

// ==================== 3. FLAMMABLE GRASS WILDFIRE CELLULAR PHYSICS (80x80 GRID) ====================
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

function igniteGrass(wx, wz, radius = 16) {
  const steps = Math.max(1, Math.ceil(radius / FIRE_CELL));
  const c0x = Math.floor((wx + WORLD_HALF) / FIRE_CELL);
  const c0z = Math.floor((wz + WORLD_HALF) / FIRE_CELL);
  const innerR = Math.max(0, radius - FIRE_CELL * 1.15);
  for (let dz = -steps; dz <= steps; dz++) {
    for (let dx = -steps; dx <= steps; dx++) {
      const cx = c0x + dx, cz = c0z + dz;
      if (cx < 0 || cx >= FIRE_GRID || cz < 0 || cz >= FIRE_GRID) continue;
      const dist = Math.hypot(dx * FIRE_CELL, dz * FIRE_CELL);
      if (dist > radius + 3) continue;
      const idx = cz * FIRE_GRID + cx;
      if (fireState[idx] !== 0) continue;
      if (dist < innerR) {
        // Interior of blast is instantly scorched black — flames ONLY burn along the advancing outer ring!
        fireState[idx] = 2;
        fireFuel[idx] = 0;
      } else if (activeFireCells.length < 620) {
        fireState[idx] = 1;
        fireFuel[idx] = 2.6 + Math.random() * 1.6;
        activeFireCells.push({ idx, cx, cz, spreadT: 0.35 + Math.random() * 0.45 });
      }
    }
  }
}

// ==================== 4. DATA-ORIENTED 24,000 ZOMBIES + 32x32 LIVE DENSITY HEATMAP (ZERO-GC!) ====================
const zType = new Uint8Array(Z_MAX);
const zX = new Float32Array(Z_MAX);
const zY = new Float32Array(Z_MAX);
const zZ = new Float32Array(Z_MAX);
const zHp = new Float32Array(Z_MAX);
const zSpd = new Float32Array(Z_MAX);
const zRotY = new Float32Array(Z_MAX);
const zBurn = new Float32Array(Z_MAX);
const zPh = new Float32Array(Z_MAX);
const zDead = new Uint8Array(Z_MAX);
let zCount = 0;

// Linked-list spatial hash & 50m density heatmap (32x32 = 1,024 cells)
const cellHead = new Int32Array(DENS_GRID * DENS_GRID);
const cellDensity = new Int32Array(DENS_GRID * DENS_GRID);
const zNext = new Int32Array(Z_MAX);

function rebuildZombieHeatmap() {
  cellHead.fill(-1);
  cellDensity.fill(0);
  // Compact dead zombies with O(1) swap-remove while building spatial linked-lists!
  let i = 0;
  while (i < zCount) {
    if (zDead[i]) {
      zCount--;
      if (i < zCount) {
        zType[i] = zType[zCount]; zX[i] = zX[zCount]; zY[i] = zY[zCount]; zZ[i] = zZ[zCount];
        zHp[i] = zHp[zCount]; zSpd[i] = zSpd[zCount]; zRotY[i] = zRotY[zCount];
        zBurn[i] = zBurn[zCount]; zPh[i] = zPh[zCount]; zDead[i] = zDead[zCount];
      }
      continue;
    }
    const cx = Math.max(0, Math.min(DENS_GRID - 1, Math.floor((zX[i] + WORLD_HALF) / DENS_CELL)));
    const cz = Math.max(0, Math.min(DENS_GRID - 1, Math.floor((zZ[i] + WORLD_HALF) / DENS_CELL)));
    const cIdx = cz * DENS_GRID + cx;
    zNext[i] = cellHead[cIdx];
    cellHead[cIdx] = i;
    cellDensity[cIdx]++;
    i++;
  }
}

function queryZombies(wx, wz, rad, cb) {
  const minX = Math.max(0, Math.floor(((wx - rad) + WORLD_HALF) / DENS_CELL));
  const maxX = Math.min(DENS_GRID - 1, Math.floor(((wx + rad) + WORLD_HALF) / DENS_CELL));
  const minZ = Math.max(0, Math.floor(((wz - rad) + WORLD_HALF) / DENS_CELL));
  const maxZ = Math.min(DENS_GRID - 1, Math.floor(((wz + rad) + WORLD_HALF) / DENS_CELL));
  for (let cz = minZ; cz <= maxZ; cz++) {
    const row = cz * DENS_GRID;
    for (let cx = minX; cx <= maxX; cx++) {
      let zi = cellHead[row + cx];
      while (zi !== -1) {
        const nxt = zNext[zi];
        if (!zDead[zi]) cb(zi);
        zi = nxt;
      }
    }
  }
}

// SMART SECTOR-SWEEP HEATMAP AI: role-specialized targeting + anti-clumping + cluster-center aiming!
const claimedHeatCells = new Set();
function findBestHordeCell(fromX, fromZ, unitType, preferLocal = true) {
  let bestScore = -1, bestCell = -1, bestX = 0, bestZ = 0;
  const distPenalty = preferLocal ? 0.018 : 0.0014;

  // 22m Kaiju Mechs actively prioritize roaming 32m-44m Colossal Bosses within 420m!
  if (unitType === 'kaiju') {
    let bestBoss = null, bestBD = 420;
    for (const b of S.bosses) {
      const d = Math.hypot(b.x - fromX, b.z - fromZ);
      if (d < bestBD) { bestBD = d; bestBoss = b; }
    }
    if (bestBoss) return { x: bestBoss.x, z: bestBoss.z, cell: -1 };
  }

  for (let cz = 0; cz < DENS_GRID; cz++) {
    const wz = (cz + 0.5) * DENS_CELL - WORLD_HALF;
    const row = cz * DENS_GRID;
    for (let cx = 0; cx < DENS_GRID; cx++) {
      const cIdx = row + cx;
      const cnt = cellDensity[cIdx];
      if (cnt < 2) continue;
      const wx = (cx + 0.5) * DENS_CELL - WORLD_HALF;
      const d = Math.hypot(wx - fromX, wz - fromZ);
      const claimMul = claimedHeatCells.has(cIdx) ? 0.30 : 1.0;
      // Add 3x3 neighborhood bonus so units march into true megahordes, not isolated strays!
      let neigh = cnt;
      if (cx > 0) neigh += cellDensity[cIdx - 1] * 0.35;
      if (cx < DENS_GRID - 1) neigh += cellDensity[cIdx + 1] * 0.35;
      if (cz > 0) neigh += cellDensity[cIdx - DENS_GRID] * 0.35;
      if (cz < DENS_GRID - 1) neigh += cellDensity[cIdx + DENS_GRID] * 0.35;
      const sc = (neigh * claimMul) / (1.0 + d * distPenalty);
      if (sc > bestScore) { bestScore = sc; bestCell = cIdx; bestX = wx; bestZ = wz; }
    }
  }

  for (const b of S.bosses) {
    const d = Math.hypot(b.x - fromX, b.z - fromZ);
    const sc = 115 / (1.0 + d * distPenalty);
    if (sc > bestScore) { bestScore = sc; bestCell = -1; bestX = b.x; bestZ = b.z; }
  }

  if (bestCell >= 0) {
    claimedHeatCells.add(bestCell);
    // Compute exact centroid of up to 10 living zombies in that cell for dead-center slaughter!
    let sx = 0, sz = 0, scnt = 0, zi = cellHead[bestCell];
    while (zi !== -1 && scnt < 10) {
      if (!zDead[zi]) { sx += zX[zi]; sz += zZ[zi]; scnt++; }
      zi = zNext[zi];
    }
    if (scnt > 0) { bestX = sx / scnt; bestZ = sz / scnt; }
  }
  return { x: bestX, z: bestZ, cell: bestCell };
}

function findBestAimClusterInRange(wx, wz, range) {
  // Finds the DENSEST zombie cluster center inside weapon range (never wastes 120mm shells on 1 stray!)
  const minX = Math.max(0, Math.floor(((wx - range) + WORLD_HALF) / DENS_CELL));
  const maxX = Math.min(DENS_GRID - 1, Math.floor(((wx + range) + WORLD_HALF) / DENS_CELL));
  const minZ = Math.max(0, Math.floor(((wz - range) + WORLD_HALF) / DENS_CELL));
  const maxZ = Math.min(DENS_GRID - 1, Math.floor(((wz + range) + WORLD_HALF) / DENS_CELL));
  let bestCell = -1, bestScore = 0;
  for (let cz = minZ; cz <= maxZ; cz++) {
    const row = cz * DENS_GRID;
    const cellZ = (cz + 0.5) * DENS_CELL - WORLD_HALF;
    for (let cx = minX; cx <= maxX; cx++) {
      const cIdx = row + cx;
      const cnt = cellDensity[cIdx];
      if (cnt <= 0) continue;
      const cellX = (cx + 0.5) * DENS_CELL - WORLD_HALF;
      const d = Math.hypot(cellX - wx, cellZ - wz);
      if (d > range + 28) continue;
      const sc = cnt / (1.0 + d * 0.008);
      if (sc > bestScore) { bestScore = sc; bestCell = cIdx; }
    }
  }
  if (bestCell >= 0) {
    let sx = 0, sz = 0, n = 0, zi = cellHead[bestCell];
    while (zi !== -1 && n < 8) {
      if (!zDead[zi] && Math.hypot(zX[zi] - wx, zZ[zi] - wz) <= range) { sx += zX[zi]; sz += zZ[zi]; n++; }
      zi = zNext[zi];
    }
    if (n > 0) return { x: sx / n, z: sz / n };
  }
  // Check bosses in range too!
  for (const b of S.bosses) {
    if (Math.hypot(b.x - wx, b.z - wz) <= range + b.r) return { x: b.x, z: b.z };
  }
  return null;
}

function findNearestZombieInRange(wx, wz, range) {
  let bestZi = -1, bestD2 = range * range;
  queryZombies(wx, wz, range, (zi) => {
    const dx = zX[zi] - wx, dz = zZ[zi] - wz;
    const d2 = dx * dx + dz * dz;
    if (d2 < bestD2) { bestD2 = d2; bestZi = zi; }
  });
  return bestZi;
}

// ==================== 5. SPATIAL CHUNKED STREAMING (300,000+ CORPSES -> FRUSTUM-CULLED GPU VIEWPORT!) ====================
const zInst = {};
const flyGibInst = {};
const permGibInst = {};
let corpseBodyInst = null;
let bloodGlobInst = null;
let pineTrunkInst = null, pineLeafInst = null, oakTrunkInst = null, oakLeafInst = null;
let grassInst = null, fireConeInst = null, emberInst = null, rubbleInst = null;
const embers = [];

const STREAM_GRID = 16;
const STREAM_CELL = WORLD_SPAN / STREAM_GRID;
const MAX_WORLD_CORPSES = 300000;
const VIS_BODY_BUDGET = 3600;
const VIS_GIB_BUDGET = 1200;
const BLOOD_GLOB_CAP = 2200;
const TREE_CAP = 420, GRASS_CAP = 2600, FIRE_VIS_CAP = 1400, EMBER_CAP = 700, RUBBLE_CAP = 360;

const dummy = new THREE.Object3D();
const pileHeightMap = new Map();
const camFrustum = new THREE.Frustum();
const pipFrustum = new THREE.Frustum();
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
  pileHeightMap.set(k, Math.min(4.8, h + 0.10));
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
  ch.total++; S.permCorpses++; streamDirty = true;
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
  ch.total++; S.permCorpses++; streamDirty = true;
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
    for (let i = 0; i < visChunks.length; i++) {
      const b = getBucket(visChunks[i].ch);
      if (b.count === 0) continue;
      dst.set(b.data.subarray(0, b.count * 16), written * 16);
      written += b.count;
    }
  } else {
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

function streamCorpsesInView(frustum = camFrustum, cx = S.camTx, cz = S.camTz, dist = S.camDist) {
  if (!corpseBodyInst || corpseChunks.length === 0) return;
  const viewRange = Math.max(290, dist * 2.5 + 150);
  const viewRangeSq = viewRange * viewRange;
  const visChunks = [];

  for (let i = 0; i < corpseChunks.length; i++) {
    const ch = corpseChunks[i];
    if (ch.total === 0) continue;
    const dx = ch.midX - cx, dz = ch.midZ - cz;
    const dSq = dx * dx + dz * dz;
    if (dSq > viewRangeSq) continue;
    if (!frustum.intersectsBox(ch.box)) continue;
    visChunks.push({ ch, dSq });
  }
  visChunks.sort((a, b) => a.dSq - b.dSq);

  let rendered = fillInstFromVisibleChunks(corpseBodyInst, VIS_BODY_BUDGET, visChunks, (c) => c.body);
  for (const g of GIB_TYPES) {
    rendered += fillInstFromVisibleChunks(permGibInst[g], VIS_GIB_BUDGET, visChunks, (c) => c.gibs[g]);
  }
  if (frustum === camFrustum) {
    S.renderedCorpses = rendered;
    streamDirty = false;
  }
}

function updateFrustumFor(cam, outFrustum) {
  cam.updateMatrixWorld();
  camProjView.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
  outFrustum.setFromProjectionMatrix(camProjView);
}

function buildCrossCardsGeo(width, height, planes = 3, yOffset = 0) {
  const pos = [], nrm = [], uvs = [], idx = [];
  for (let p = 0; p < planes; p++) {
    const a = (p / planes) * Math.PI;
    const ca = Math.cos(a) * width * 0.5, sa = Math.sin(a) * width * 0.5;
    const nx = -Math.sin(a), nz = Math.cos(a);
    const base = p * 4;
    pos.push(-ca, yOffset, -sa,  ca, yOffset, sa,  ca, yOffset + height, sa,  -ca, yOffset + height, -sa);
    nrm.push(nx, 0, nz,  nx, 0, nz,  nx, 0, nz,  nx, 0, nz);
    uvs.push(0, 0,  1, 0,  1, 1,  0, 1);
    idx.push(base, base + 1, base + 2,  base, base + 2, base + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  return geo;
}

function initInstancedMeshes() {
  resetCorpseChunks();
  for (const t of ZOMBIE_TYPES) {
    const im = new THREE.InstancedMesh(assets.instGeos['z_' + t], assets.zombieMats[t], Z_VIS_CAP[t]);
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

  corpseBodyInst = new THREE.InstancedMesh(assets.instGeos.z_walker, assets.mats.corpseBody, VIS_BODY_BUDGET);
  corpseBodyInst.receiveShadow = true; corpseBodyInst.frustumCulled = false; corpseBodyInst.count = 0;
  instGroup.add(corpseBodyInst);

  // V7 Textured Directional Arterial Blood Splash Streaks (ZERO Red Marbles!)
  const streakGeo = buildCrossCardsGeo(0.75, 1.45, 2, -0.72);
  streakGeo.rotateX(Math.PI * 0.5);
  bloodGlobInst = new THREE.InstancedMesh(streakGeo, assets.mats.bloodStreak, BLOOD_GLOB_CAP);
  bloodGlobInst.frustumCulled = false; bloodGlobInst.count = 0; instGroup.add(bloodGlobInst);

  // V7 AAA Organic Furrowed-Bark + Alpha-Cutout Foliage Trees (ZERO Cones/Lumps!)
  pineTrunkInst = new THREE.InstancedMesh(assets.instGeos.tree_pine_trunk, assets.mats.treeBark, TREE_CAP);
  pineTrunkInst.castShadow = true; pineTrunkInst.receiveShadow = true; pineTrunkInst.frustumCulled = false; pineTrunkInst.count = 0;
  instGroup.add(pineTrunkInst);

  pineLeafInst = new THREE.InstancedMesh(assets.instGeos.tree_pine_leaves, assets.mats.pineLeaves, TREE_CAP);
  pineLeafInst.castShadow = true; pineLeafInst.receiveShadow = true; pineLeafInst.frustumCulled = false; pineLeafInst.count = 0;
  instGroup.add(pineLeafInst);

  oakTrunkInst = new THREE.InstancedMesh(assets.instGeos.tree_oak_trunk, assets.mats.treeBark, TREE_CAP);
  oakTrunkInst.castShadow = true; oakTrunkInst.receiveShadow = true; oakTrunkInst.frustumCulled = false; oakTrunkInst.count = 0;
  instGroup.add(oakTrunkInst);

  oakLeafInst = new THREE.InstancedMesh(assets.instGeos.tree_oak_leaves, assets.mats.oakLeaves, TREE_CAP);
  oakLeafInst.castShadow = true; oakLeafInst.receiveShadow = true; oakLeafInst.frustumCulled = false; oakLeafInst.count = 0;
  instGroup.add(oakLeafInst);

  grassInst = new THREE.InstancedMesh(assets.instGeos.grass_tuft, assets.mats.instancedNature, GRASS_CAP);
  grassInst.receiveShadow = true; grassInst.frustumCulled = false; grassInst.count = 0;
  instGroup.add(grassInst);

  // V9 ADVANCING FIRE-FRONT CYLINDRICAL BILLBOARD FLAME TONGUES + RISING GLOWING EMBER SPARKS!
  const fGeo = new THREE.PlaneGeometry(1, 1);
  fGeo.translate(0, 0.5, 0);
  fireConeInst = new THREE.InstancedMesh(fGeo, assets.mats.volumetricFire, FIRE_VIS_CAP);
  fireConeInst.frustumCulled = false; fireConeInst.count = 0; instGroup.add(fireConeInst);

  emberInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.18, 0.18, 0.18), assets.mats.emberSpark, EMBER_CAP);
  emberInst.frustumCulled = false; emberInst.count = 0; instGroup.add(emberInst);

  rubbleInst = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1.6, 1.2, 1.4),
    assets.mats.concrete,
    RUBBLE_CAP
  );
  rubbleInst.castShadow = true; rubbleInst.frustumCulled = false; rubbleInst.count = 0;
  instGroup.add(rubbleInst);
}

// ==================== 6. GAME STATE ====================
const S = {
  running: false, paused: false, finished: false, timeLeft: MATCH_SECONDS, elapsed: 0, simSpeed: 1,
  kills: 0, funds: 200, draftCost: 350, rerollCost: 120,
  level: 1, xp: 0, xpNext: 800, pendingDrafts: 0, autoPop: false, lastAutoPopT: -99,
  cardStacks: {},
  bloodLiters: 0, permCorpses: 0, renderedCorpses: 0, renderedZombies: 0, destroyedBlds: 0, destroyedTrees: 0,
  combo: 0, comboT: 0, nukeFlash: 0, bloodVig: 0, flashLife: 0,
  camMode: 'chase', // 'free' | 'chase' (2nd-person over-the-shoulder action view!)
  camTx: 0, camTz: 0, camYaw: 0.55, camPitch: 0.78, camDist: 95, camShake: 0,
  camTargetYaw: 0.55, camTargetPitch: 0.78, camTargetDist: 95, pipYaw: 0.62,
  followIdx: 0, pipIdx: 1, pipOpen: true,
  rightDrag: false, lastM: { x: 0, y: 0 }, keys: new Set(),
  upg: {},
  rivals: [],
  units: [], bosses: [], buildings: [], trees: [], grassTufts: [], fuelTanks: [],
  shells: [], missiles: [], rains: [], nukes: [], mushrooms: [], fireballs: [], rings: [], bolts: [], beams: [],
  smokePuffs: [], bloodGlobs: [], bloodPops: [], gibs: [], rubble: [],
};

function resetUpgrades() {
  S.upg = {
    tankMulti: 1, blastMul: 1.0, craterMul: 1.0, clusterLvl: 0, mgPow: 1.0,
    heliRockets: 6, jetBombs: 10, kaijuPow: 1.0, swordPow: 1.0, thunderLvl: 0,
    teslaChain: 10, teslaDmg: 1.0, teslaBlast: 0,
    fireSpread: 1.0, fireDmg: 1.0, fireRate: 1.0, unitSpd: 1.0,
    dmgMul: 1.0, bossMul: 1.0, bossBonusDraft: false, fundMul: 1.0,
    bloodChain: 0.0, chainRad: 13, chainDmg: 240, bldBomb: 0,
    nukeSats: 0, nukeCdMul: 1.0, nukeTimer: 6.0,
    ionLvl: 0, ionTimer: 4.0, meteorLvl: 0, meteorTimer: 5.0,
  };
  S.cardStacks = {};
}
resetUpgrades();

function feed(txt, cls = '') {
  const d = document.createElement('div');
  d.className = 'feed-msg ' + cls;
  d.textContent = txt;
  $('feed-list').prepend(d);
  while ($('feed-list').children.length > 4) $('feed-list').removeChild($('feed-list').lastChild);
}

function updatePendingDraftUI() {
  const btn = $('btn-pending-draft');
  if (S.pendingDrafts > 0) {
    btn.classList.remove('hidden');
    $('pending-text').textContent = `🎁 领取肉鸽进化 ×${S.pendingDrafts}`;
  } else {
    btn.classList.add('hidden');
  }
}

let popT = null;
function addKills(n, killerUnit = null) {
  if (n <= 0) return;
  if (killerUnit) killerUnit.kills += n;
  S.kills += n; S.xp += n; S.combo += n; S.comboT = 3.5;
  $('combo-box').classList.remove('hidden');
  $('combo-num').textContent = 'x' + S.combo;
  $('combo-num').classList.add('pop');
  clearTimeout(popT); popT = setTimeout(() => $('combo-num').classList.remove('pop'), 85);
  $('combo-rank').textContent = S.combo >= 3000 ? '☢️ WORLD ENDER!!' : S.combo >= 1200 ? '🩸 EXTINCTION!!' : S.combo >= 350 ? '🔥 MASSACRE!!' : 'SLAUGHTER';

  // Smooth exponential pacing (800 -> 1800 -> 3200 -> 5200...) + Non-interruptive pending queue!
  while (S.xp >= S.xpNext && !S.finished) {
    S.xp -= S.xpNext;
    S.level++;
    S.xpNext = Math.floor(800 + (S.level - 1) * 1000 + Math.pow(S.level - 1, 2) * 350);
    S.pendingDrafts++;
    feed(`🎉 军团升至 LV.${S.level}！获得 1 次肉鸽进化（当前待领 ×${S.pendingDrafts} · 按 [E] 随时三选一）`, 'amber');
    updatePendingDraftUI();
  }
  if (S.autoPop && S.pendingDrafts > 0 && !S.paused && !S.finished && (S.elapsed - S.lastAutoPopT) >= 16.0) {
    S.lastAutoPopT = S.elapsed;
    openPendingDraft();
  }
}

function triggerFlash(x, y, z, hex, intensity = 38, dur = 0.22) {
  flashLight.position.set(x, y, z); flashLight.color.setHex(hex); flashLight.intensity = intensity;
  S.flashLife = Math.max(S.flashLife, dur);
}

// ==================== 7. PROCEDURAL 1,600m WORLD + 24,000 DENSE LIVING ZOMBIES ====================
function clearGroup(g) { while (g.children.length) g.remove(g.children[0]); }

function generateRandomWorld(seed) {
  mapSeed = seed;
  const rnd = seededRand(seed);
  windX = (rnd() - 0.5) * 1.4;
  windZ = (rnd() - 0.5) * 1.4;
  if (Math.hypot(windX, windZ) < 0.3) { windX = 0.8; windZ = 0.4; }

  clearGroup(worldGroup); clearGroup(entityGroup); clearGroup(fxGroup);
  S.units = []; S.bosses = []; S.buildings = []; S.trees = []; S.grassTufts = []; S.fuelTanks = [];
  S.shells = []; S.missiles = []; S.rains = []; S.nukes = []; S.mushrooms = []; S.fireballs = []; S.rings = [];
  S.bolts = []; S.beams = []; S.smokePuffs = []; S.bloodGlobs = []; S.bloodPops = []; S.gibs = []; S.rubble = [];
  zCount = 0; zDead.fill(0);
  activeFireCells = []; embers.length = 0; pileHeightMap.clear();
  resetCorpseChunks();
  S.permCorpses = 0; S.renderedCorpses = 0; S.renderedZombies = 0;
  for (const t of ZOMBIE_TYPES) zInst[t].count = 0;
  for (const g of GIB_TYPES) { flyGibInst[g].count = 0; permGibInst[g].count = 0; }
  corpseBodyInst.count = 0;
  bloodGlobInst.count = 0; fireConeInst.count = 0; emberInst.count = 0; rubbleInst.count = 0;

  // 1. Deformable 3D Terrain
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
  phys.resetWorld(terrainBaseH, TERRAIN_SEGS, WORLD_SPAN);
  if (assets.fireUniforms) assets.fireUniforms.uWind.value.set(windX, windZ);

  surfCtx.fillStyle = '#485935';
  surfCtx.fillRect(0, 0, SURF_TEX, SURF_TEX);
  for (let i = 0; i < 420; i++) {
    const px = rnd() * SURF_TEX, py = rnd() * SURF_TEX, r = 30 + rnd() * 140;
    surfCtx.fillStyle = i % 3 === 0 ? 'rgba(92, 98, 52, 0.25)' : i % 3 === 1 ? 'rgba(52, 74, 38, 0.28)' : 'rgba(84, 72, 52, 0.22)';
    surfCtx.beginPath(); surfCtx.arc(px, py, r, 0, Math.PI * 2); surfCtx.fill();
  }
  const hwW = (44 / WORLD_SPAN) * SURF_TEX;
  surfCtx.fillStyle = '#3d4247';
  surfCtx.fillRect(SURF_TEX * 0.5 - hwW * 0.5, 0, hwW, SURF_TEX);
  surfCtx.fillRect(0, SURF_TEX * 0.5 - hwW * 0.5, SURF_TEX, hwW);
  surfCtx.strokeStyle = '#c49628'; surfCtx.lineWidth = 3;
  surfCtx.beginPath(); surfCtx.moveTo(SURF_TEX * 0.5, 0); surfCtx.lineTo(SURF_TEX * 0.5, SURF_TEX);
  surfCtx.moveTo(0, SURF_TEX * 0.5); surfCtx.lineTo(SURF_TEX, SURF_TEX * 0.5); surfCtx.stroke();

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

  // 2. 6 Urban Towns (110+ Destructible Baked Skyscrapers + 18 Exploding Fuel Tanks)
  const townCenters = [
    [0, 0],
    [(rnd() - 0.5) * 380 - 340, (rnd() - 0.5) * 380 - 300],
    [(rnd() - 0.5) * 380 + 340, (rnd() - 0.5) * 380 - 300],
    [(rnd() - 0.5) * 380 - 340, (rnd() - 0.5) * 380 + 300],
    [(rnd() - 0.5) * 380 + 340, (rnd() - 0.5) * 380 + 300],
    [(rnd() - 0.5) * 860, (rnd() - 0.5) * 860],
  ];
  for (const [tcx, tcz] of townCenters) {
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
        physHandle: phys.addBuildingCollider(bx, by - 1.5, bz, 12, 30 * hs),
        hp: 420, maxHp: 420, collapsing: false, collapseT: 0, tiltX: (rnd() - 0.5) * 0.9, tiltZ: (rnd() - 0.5) * 0.9, dead: false,
      });
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const fIdx = worldToFireCell(bx + dx * FIRE_CELL, bz + dz * FIRE_CELL);
          if (fIdx >= 0) fireState[fIdx] = 3;
        }
      }
    }
    for (let f = 0; f < 3; f++) {
      const fx = tcx + (rnd() - 0.5) * 180, fz = tcz + (rnd() - 0.5) * 180;
      if (Math.abs(fx) < 28 || Math.abs(fz) < 28) continue;
      const ft = assets.cloneModel('fuel_tank');
      ft.position.set(fx, getTerrainH(fx, fz), fz);
      worldGroup.add(ft);
      S.fuelTanks.push({ mesh: ft, x: fx, z: fz, hp: 90, alive: true });
    }
  }

  // 3. 560+ Organic Cycles-Baked Pine & Oak Trees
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

  // 4. 2,400 Flammable 3D Grass Tufts
  for (let i = 0; i < 2400; i++) {
    const gx = (rnd() - 0.5) * (WORLD_SPAN - 60);
    const gz = (rnd() - 0.5) * (WORLD_SPAN - 60);
    const fIdx = worldToFireCell(gx, gz);
    if (fIdx < 0 || fireState[fIdx] !== 0) continue;
    S.grassTufts.push({ x: gx, z: gz, y: getTerrainH(gx, gz) - 0.1, s: 1.1 + rnd() * 1.3, rotY: rnd() * 6.28, cell: fIdx, alive: true });
  }

  surfTex.needsUpdate = true;
  const detailNrm = assets.tex.tex_terrain_detail_normal || assets.tex.asphalt_normal;
  if (detailNrm) { detailNrm.repeat.set(96, 96); detailNrm.needsUpdate = true; }
  const terrainMat = new THREE.MeshStandardMaterial({
    map: surfTex,
    normalMap: detailNrm,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughness: 0.76,
    metalness: 0.05,
    envMapIntensity: 0.72,
  });
  terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  worldGroup.add(terrainMesh);

  // 5. PACK THE ENTIRE 1,600m WORLD WITH 24,000 DENSE LIVING ZOMBIES + 6 COLOSSAL BOSSES!
  populateHorde(24000, true, townCenters);
  for (let b = 0; b < 6; b++) {
    const spec = BOSS_CATALOG[b % BOSS_CATALOG.length];
    const [tcx, tcz] = townCenters[b % townCenters.length];
    spawnBossAt(spec, tcx + (rnd() - 0.5) * 140 + (b === 0 ? 95 : 0), tcz + (rnd() - 0.5) * 140 + (b === 0 ? -75 : 0));
  }
  rebuildZombieHeatmap();
  S.camTx = 0; S.camTz = 0; S.camDist = 110;
  syncNatureInstanced(false);
  renderInitialZombiesSnapshot();
}

function populateHorde(count, everywhere = true, townCenters = null) {
  // Dense World-War-Z megaclusters along central highways, towns, and prairies!
  const clusters = [];
  if (everywhere) {
    // Guarantee huge thick swarms right around center & highways so action begins in 1 second!
    clusters.push([75, 0], [-75, 0], [0, 75], [0, -75], [140, 120], [-140, -120], [140, -120], [-140, 120]);
    if (townCenters) for (const tc of townCenters) clusters.push([tc[0], tc[1]]);
    for (let c = 0; c < 30; c++) {
      const r = 130 + Math.random() * 610;
      const a = Math.random() * Math.PI * 2;
      clusters.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
  } else {
    for (let c = 0; c < 20; c++) {
      const r = 200 + Math.random() * 540;
      const a = Math.random() * Math.PI * 2;
      clusters.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
  }

  for (let ti = 0; ti < Z_SPEC_LIST.length; ti++) {
    const sp = Z_SPEC_LIST[ti];
    const n = Math.floor(count * sp.w);
    for (let k = 0; k < n; k++) {
      if (zCount >= Z_MAX) return;
      const cl = clusters[(k + ti * 7) % clusters.length];
      // Tight dense packs (spread ~65m) so zombies look truly wall-to-wall!
      const ang = Math.random() * Math.PI * 2;
      const rad = Math.sqrt(Math.random()) * 78;
      const zx = Math.max(-WORLD_HALF + 18, Math.min(WORLD_HALF - 18, cl[0] + Math.cos(ang) * rad));
      const zz = Math.max(-WORLD_HALF + 18, Math.min(WORLD_HALF - 18, cl[1] + Math.sin(ang) * rad));
      const idx = zCount++;
      zType[idx] = ti;
      zX[idx] = zx; zZ[idx] = zz;
      zY[idx] = getTerrainH(zx, zz) + sp.y;
      zHp[idx] = sp.hp;
      zSpd[idx] = sp.spd * (0.85 + Math.random() * 0.3);
      zRotY[idx] = Math.random() * 6.28;
      zBurn[idx] = 0;
      zPh[idx] = Math.random() * 6.28;
      zDead[idx] = 0;
    }
  }
}

function renderInitialZombiesSnapshot() {
  const counts = new Int32Array(ZOMBIE_TYPES.length);
  for (let i = 0; i < zCount; i++) {
    if (zDead[i]) continue;
    const dx = zX[i] - S.camTx, dz = zZ[i] - S.camTz;
    if (dx * dx + dz * dz > 420 * 420) continue;
    const ti = zType[i];
    const key = ZOMBIE_TYPES[ti];
    if (counts[ti] >= Z_VIS_CAP[key]) continue;
    dummy.position.set(zX[i], zY[i], zZ[i]);
    dummy.rotation.set(0, zRotY[i], 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    zInst[key].setMatrixAt(counts[ti]++, dummy.matrix);
  }
  for (let ti = 0; ti < ZOMBIE_TYPES.length; ti++) {
    const key = ZOMBIE_TYPES[ti];
    zInst[key].count = counts[ti];
    zInst[key].instanceMatrix.needsUpdate = true;
  }
}

function spawnBossAt(spec, bx, bz) {
  const m = assets.cloneModel(spec.key);
  m.position.set(bx, getTerrainH(bx, bz), bz);
  entityGroup.add(m);
  S.bosses.push({ ...spec, mesh: m, x: bx, z: bz, maxHp: spec.hp, stepT: 0 });
}

// ==================== 8. DESTRUCTION, CHAIN LIGHTNING, EXPLOSIONS & JUICY BLOOD SEA ====================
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

function spawnBloodPop(x, y, z, maxR = 3.6) {
  if (S.bloodPops.length >= 70) { const old = S.bloodPops.shift(); fxGroup.remove(old.mesh); old.mat.dispose(); }
  const mat = assets.mats.bloodBurst.clone();
  mat.rotation = Math.random() * Math.PI * 2;
  const sp = new THREE.Sprite(mat);
  sp.position.set(x, y, z); sp.scale.setScalar(maxR * 0.45); fxGroup.add(sp);
  S.bloodPops.push({ mesh: sp, mat, maxR: maxR * 1.9, life: 0.24, maxL: 0.24 });
}

function spawnFireball(x, y, z, maxS, hex = 0xff7a22) {
  if (S.fireballs.length >= 42) { const old = S.fireballs.shift(); fxGroup.remove(old.mesh); old.mat.dispose(); }
  const isFire = hex === 0xff5a14 || hex === 0xff681a || hex === 0xff5a18 || hex === 0xff6418 || hex === 0xff7820 || hex === 0xff5a12 || hex === 0xff7a22;
  const mat = assets.createBlastMaterial(isFire ? 0xffffff : hex);
  const m = new THREE.Mesh(sphereGeo, mat);
  m.position.set(x, y + maxS * 0.45, z);
  m.scale.setScalar(maxS * 0.45);
  fxGroup.add(m);
  S.fireballs.push({ mesh: m, mat, maxS: Math.max(4.5, maxS * 1.45), life: 0.78, maxL: 0.78 });
  if (Math.random() < 0.45) spawnSmoke(x + (Math.random() - 0.5) * 4, y + 3, z + (Math.random() - 0.5) * 4, maxS * 2.1, false, 2.4);
}

function spawnRing(x, z, maxR, hex = 0xd9b890) {
  const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }));
  m.position.set(x, getTerrainH(x, z) + 0.5, z); fxGroup.add(m);
  S.rings.push({ mesh: m, maxR, life: 0.48, maxL: 0.48 });
}

function spawnLightningArc(x1, y1, z1, x2, y2, z2, hex = 0x5eeeff) {
  if (S.bolts.length >= 90) { const old = S.bolts.shift(); fxGroup.remove(old.line); old.line.geometry.dispose(); }
  const pts = [];
  for (let i = 0; i <= 5; i++) {
    const t = i / 5;
    const j = (i === 0 || i === 5) ? 0 : 1.8;
    pts.push(new THREE.Vector3(
      x1 + (x2 - x1) * t + (Math.random() - 0.5) * j,
      y1 + (y2 - y1) * t + (Math.random() - 0.5) * j,
      z1 + (z2 - z1) * t + (Math.random() - 0.5) * j
    ));
  }
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: hex }));
  fxGroup.add(line);
  S.bolts.push({ line, life: 0.14 });
}

function spawnBeamColumn(x, z, rad, hex = 0x48e8ff, dur = 0.7) {
  const y0 = getTerrainH(x, z);
  const m = new THREE.Mesh(
    new THREE.CylinderGeometry(rad, rad * 1.4, 240, 12, 1, true),
    new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthWrite: false })
  );
  m.position.set(x, y0 + 120, z);
  fxGroup.add(m);
  S.beams.push({ mesh: m, life: dur, maxL: dur });
}

function spawnRubble(x, y, z, count = 14) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2, sp = 10 + Math.random() * 24;
    phys.spawnRubbleBody(
      x + (Math.random() - 0.5) * 14, y + Math.random() * 14, z + (Math.random() - 0.5) * 14,
      Math.cos(a) * sp, 8 + Math.random() * 18, Math.sin(a) * sp,
      0.9 + Math.random() * 1.6
    );
  }
}

function killZombieIdx(zi, force = 20, gibParts = 2, allowChain = true, killerUnit = null) {
  if (zDead[zi]) return;
  zDead[zi] = 1;
  const ti = zType[zi], sp = Z_SPEC_LIST[ti];
  const x = zX[zi], y = zY[zi], z = zZ[zi], rotY = zRotY[zi];

  S.funds += sp.rw * S.upg.fundMul;
  S.bloodLiters += 7.5 + Math.random() * 4.5;
  S.bloodVig = Math.min(0.85, S.bloodVig + 0.009);

  paintSurface(x, z, 4.2 + Math.random() * 2.8, 'blood', 4);
  if (Math.random() < 0.32) spawnBloodPop(x, y + 1.0, z, 2.3 + Math.random() * 1.4);
  if (Math.random() < 0.25) spawnSmoke(x, y + 1.2, z, 4.5, true, 0.8);
  if (sp.key !== 'flyer') addPermanentCorpseBody(x, z, rotY);

  // Only spawn flying 3D gib physics if within 320m of main camera (off-screen kills deposit directly to chunks!)
  const nearCam = (x - S.camTx) ** 2 + (z - S.camTz) ** 2 < 320 * 320;
  for (let i = 0; i < gibParts; i++) {
    const type = GIB_TYPES[Math.floor(Math.random() * GIB_TYPES.length)];
    if (!nearCam || S.gibs.length >= 320) {
      addPermanentGib(type, x + (Math.random() - 0.5) * 3.5, z + (Math.random() - 0.5) * 3.5, Math.random() * 6, Math.random() * 6, Math.random() * 6, 1.12);
    } else {
      const a = Math.random() * Math.PI * 2, spd = (0.38 + Math.random() * 0.95) * force;
      S.gibs.push({
        type, x, y: y + 0.9, z,
        vx: Math.cos(a) * spd, vy: 7 + Math.random() * force * 0.78, vz: Math.sin(a) * spd,
        rx: Math.random() * 6, ry: Math.random() * 6, rz: Math.random() * 6,
        sx: (Math.random() - 0.5) * 18, sz: (Math.random() - 0.5) * 18,
        s: type === 'gore_gib' ? 1.15 : 1.12, bounces: 0, life: 2.8,
      });
    }
  }
  if (nearCam) {
    const drops = Math.min(6, 3 + gibParts);
    for (let i = 0; i < drops; i++) spawnBloodDroplet(x, y + 1.0, z, force, i === 0);
    sfx.splat();
  }

  // Roguelike Blood-Plague Chain Detonation!
  if (allowChain && (sp.key === 'boomer' || sp.key === 'bomber' || (S.upg.bloodChain > 0 && Math.random() < S.upg.bloodChain))) {
    aoeDestruction(x, z, S.upg.chainRad, S.upg.chainDmg, 26, 0xa80a10, false, 0, false, killerUnit);
  }
}

function aoeDestruction(cx, cz, rad, dmg, force, hex = 0xff5a14, ignite = true, craterDepth = 1.6, allowChain = true, killerUnit = null) {
  const effRad = rad * S.upg.blastMul;
  const effDmg = dmg * S.upg.dmgMul;
  const cy = getTerrainH(cx, cz);
  spawnFireball(cx, cy + 2.0, cz, Math.max(3.0, Math.min(28, effRad * 0.44)), hex);

  if (craterDepth > 0.2 && effRad >= 8) deformTerrainCrater(cx, cz, Math.min(62, effRad * 0.72), craterDepth);
  if (ignite) igniteGrass(cx, cz, effRad * 0.95);
  phys.applyExplosionImpulse(cx, cy + 1.5, cz, effRad * 1.5, Math.min(2.6, force / 22));

  // Buildings collapse & crush zombies!
  for (const b of S.buildings) {
    if (b.dead || b.collapsing) continue;
    if (Math.hypot(b.x - cx, b.z - cz) < effRad + b.r) {
      b.hp -= effDmg;
      if (b.hp <= 0) {
        b.collapsing = true; b.collapseT = 0;
        phys.removeBuildingCollider(b.physHandle);
        S.destroyedBlds++; S.funds += 65 * S.upg.fundMul;
        spawnRubble(b.x, b.baseY + b.h * 0.4, b.z, 16);
        for (let k = 0; k < 4; k++) spawnSmoke(b.x + (Math.random() - 0.5) * 14, b.baseY + 8 + k * 4, b.z + (Math.random() - 0.5) * 14, 18, false, 3.2);
        S.camShake = Math.max(S.camShake, 0.55);
        sfx.boom(1.3);
        const crRad = S.upg.bldBomb > 0 ? 45 : 22;
        if (S.upg.bldBomb > 0) spawnRing(b.x, b.z, 45, 0xff8838);
        let cr = 0;
        queryZombies(b.x, b.z, crRad, (zi) => {
          if (Math.hypot(zX[zi] - b.x, zZ[zi] - b.z) < crRad) { killZombieIdx(zi, 26, 2, false, killerUnit); cr++; }
        });
        addKills(cr, killerUnit);
      }
    }
  }

  // Trees snap & launch via real Rapier3D dynamic rigid bodies!
  for (const tr of S.trees) {
    if (tr.state !== 'stand') continue;
    const dx = tr.x - cx, dz = tr.z - cz, d = Math.hypot(dx, dz);
    if (d < effRad + 4) {
      tr.hp -= effDmg;
      if (tr.hp <= 0) {
        tr.state = 'fall'; S.destroyedTrees++;
        const ivx = (dx / Math.max(1, d)) * force * 0.55;
        const ivy = 4 + Math.random() * 9;
        const ivz = (dz / Math.max(1, d)) * force * 0.55;
        tr.fallDir = Math.atan2(dx, dz);
        tr.vx = ivx; tr.vy = ivy; tr.vz = ivz;
        phys.spawnFallingTreeBody(tr, ivx, ivy, ivz);
        if (ignite) { tr.burning = true; tr.burnT = 6.0; }
      }
    }
  }

  // Chain-exploding fuel tanks!
  for (const ft of S.fuelTanks) {
    if (ft.alive && Math.hypot(ft.x - cx, ft.z - cz) < effRad + 6) {
      ft.hp -= effDmg;
      if (ft.hp <= 0) {
        ft.alive = false; worldGroup.remove(ft.mesh);
        sfx.nuke(); S.camShake = Math.max(S.camShake, 1.4);
        spawnRing(ft.x, ft.z, 46, 0xff8838);
        aoeDestruction(ft.x, ft.z, 46, 1800, 44, 0xff5a14, true, 4.2, true, killerUnit);
        feed('💥 城镇储油罐连环殉爆！方圆 46 米夷为平地！', 'amber');
      }
    }
  }

  // Massacre Zombies via Zero-GC Spatial Linked List!
  let k = 0;
  const r2Check = (effRad + 1.5) * (effRad + 1.5);
  queryZombies(cx, cz, effRad + 2, (zi) => {
    const dx = zX[zi] - cx, dz = zZ[zi] - cz;
    if (dx * dx + dz * dz < r2Check) {
      zHp[zi] -= effDmg;
      if (ignite) zBurn[zi] = 5.5;
      if (zHp[zi] <= 0) {
        killZombieIdx(zi, force, effRad > 32 ? 1 : 2, allowChain, killerUnit);
        k++;
      }
    }
  });

  // Damage Colossal Bosses!
  for (let i = S.bosses.length - 1; i >= 0; i--) {
    const b = S.bosses[i];
    if (Math.hypot(b.x - cx, b.z - cz) < effRad + b.r) {
      b.hp -= effDmg * S.upg.bossMul;
      if (b.hp <= 0) {
        paintSurface(b.x, b.z, 34, 'blood', 20); S.bloodLiters += 750;
        spawnBloodPop(b.x, getTerrainH(b.x, b.z) + 12, b.z, 18);
        for (let d = 0; d < 40; d++) spawnBloodDroplet(b.x, getTerrainH(b.x, b.z) + 12, b.z, 36, true);
        for (let g = 0; g < 22; g++) addPermanentGib(GIB_TYPES[g % 4], b.x + (Math.random() - 0.5) * 18, b.z + (Math.random() - 0.5) * 18, Math.random() * 6, Math.random() * 6, Math.random() * 6, 2.2);
        entityGroup.remove(b.mesh); S.bosses.splice(i, 1);
        S.funds += b.rw * S.upg.fundMul; k += 220; sfx.nuke(); S.camShake = 2.0;
        if (S.upg.bossBonusDraft) { S.pendingDrafts++; updatePendingDraftUI(); }
        feed(`🏆 ${b.name} 被轰成血海！击杀 +220 · 战功 +$${Math.floor(b.rw * S.upg.fundMul)}！`, 'green');
      }
    }
  }
  addKills(k, killerUnit);
}

// ==================== 9. 8 AUTONOMOUS UNIT CLASSES + CLICKABLE SECOND-PERSON CAMERA SWITCHER ====================
let unitIdSeq = 1;
function spawnUnit(type, count = 1) {
  const meta = UNIT_META[type];
  if (!meta) return;
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const dist = 16 + Math.random() * 42;
    const ux = Math.cos(a) * dist, uz = Math.sin(a) * dist;
    const uy = type === 'jet' ? 58 : type === 'apache' ? 25 : type === 'cultivator' ? 16 : getTerrainH(ux, uz);
    const mesh = assets.cloneModel(meta.model);
    if (meta.scale !== 1.0) mesh.scale.setScalar(meta.scale);
    mesh.position.set(ux, uy, uz);
    entityGroup.add(mesh);
    const t = findBestHordeCell(ux, uz, type, type !== 'jet');
    S.units.push({
      id: unitIdSeq++, type, mesh, x: ux, y: uy, z: uz, rotY: 0,
      tx: t.x, tz: t.z, targetCell: t.cell, retargetT: 1.5 + Math.random() * 1.5,
      fireCd: 0.1 + Math.random() * 0.25, mgCd: 0.1,
      step: Math.random() * 6, breathT: 0, treadT: 0, kills: 0,
    });
  }
  if (S.units.length >= 2 && S.pipIdx === S.followIdx) S.pipIdx = (S.followIdx + 1) % S.units.length;
  updateRosterHUD();
}

function launchAutoNuke() {
  // Always lock onto the #1 DENSEST 50m sector on the entire 1,600m map!
  const t = findBestHordeCell(0, 0, 'jet', false);
  const wh = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2.4, 9, 12), new THREE.MeshStandardMaterial({ color: 0x2d3238, metalness: 0.8, roughness: 0.35 }));
  wh.position.set(t.x, 195, t.z); fxGroup.add(wh);
  S.nukes.push({ mesh: wh, x: t.x, y: 195, z: t.z });
  feed('☢️ 轨道核卫星锁定全图最密尸海，战术核弹正在坠落！', 'danger');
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
  const box = $('roster-list');
  box.innerHTML = '';
  if (S.units.length === 0) { box.textContent = '等待选择初始王牌...'; return; }
  // Show clickable unit switcher pills (cap display at 18 + summary pill if huge army)
  const limit = Math.min(S.units.length, 18);
  for (let i = 0; i < limit; i++) {
    const u = S.units[i];
    const m = UNIT_META[u.type];
    const btn = document.createElement('button');
    btn.className = 'unit-pill' + (S.camMode === 'chase' && S.followIdx === i ? ' active-main' : '') + (S.pipOpen && S.pipIdx === i ? ' active-pip' : '');
    btn.textContent = `${m.icon} ${m.label}#${u.id}`;
    btn.title = '左键切主屏第二视角 · 右键切右下角副屏导播';
    btn.addEventListener('click', () => selectMainChaseUnit(i));
    btn.addEventListener('contextmenu', (e) => { e.preventDefault(); selectPipUnit(i); });
    box.appendChild(btn);
  }
  if (S.units.length > limit) {
    const more = document.createElement('span');
    more.className = 'unit-pill';
    more.textContent = `+${S.units.length - limit} 单位`;
    box.appendChild(more);
  }
  if (S.upg.nukeSats > 0) {
    const nk = document.createElement('span');
    nk.className = 'unit-pill';
    nk.textContent = `☢️ 核卫星 ×${S.upg.nukeSats}`;
    box.appendChild(nk);
  }
}

function selectMainChaseUnit(idx) {
  if (S.units.length === 0) return;
  S.followIdx = ((idx % S.units.length) + S.units.length) % S.units.length;
  S.camMode = 'chase';
  const u = S.units[S.followIdx];
  const m = UNIT_META[u.type];
  S.camTargetDist = m.isoDist;
  S.camTargetPitch = 0.78; // Rock-steady 2.5D isometric tactical angle (~45 deg), freely rotatable 360 deg!
  if (S.units.length > 1 && S.pipIdx === S.followIdx) {
    S.pipIdx = (S.followIdx + 1) % S.units.length;
  }
  $('btn-cam-mode').textContent = `🎥 2.5D跟随:${m.icon}${m.label}#${u.id} [TAB切]`;
  updateRosterHUD();
}

function selectPipUnit(idx) {
  if (S.units.length === 0) return;
  S.pipIdx = ((idx % S.units.length) + S.units.length) % S.units.length;
  const pu = S.units[S.pipIdx];
  if (pu) { pipSmooth.x = pu.x; pipSmooth.y = pu.y; pipSmooth.z = pu.z; pipSmooth.init = true; }
  S.pipOpen = true;
  $('pip-frame').classList.remove('hidden');
  $('pip-restore').classList.add('hidden');
  updateRosterHUD();
}

function setFreeGodView() {
  S.camMode = 'free';
  S.camTargetPitch = 0.78;
  S.camTargetDist = Math.max(120, S.camTargetDist);
  $('btn-cam-mode').textContent = '🎥 2.5D自由视角 [TAB切部队]';
  updateRosterHUD();
}

// ==================== 10. 36-CARD ROGUELIKE DRAFT + REROLL + STARTER SELECTION ====================
let currentDraftOptions = [];
let currentDraftKind = 'pending'; // 'pending' | 'paid'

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
  S.timeLeft = MATCH_SECONDS; S.elapsed = 0; S.kills = 0; S.funds = 250; S.draftCost = 350; S.rerollCost = 120;
  S.level = 1; S.xp = 0; S.xpNext = 800; S.pendingDrafts = 0; S.lastAutoPopT = -99;
  S.bloodLiters = 0; S.destroyedBlds = 0; S.destroyedTrees = 0; S.combo = 0; S.comboT = 0;
  resetUpgrades();
  S.rivals = RIVALS_BASE.map((r) => ({ name: r.name, kills: 0, rate: r.rate * (0.85 + Math.random() * 0.35) }));

  unitIdSeq = 1;
  card.fn();
  selectMainChaseUnit(0);
  if (S.units.length > 1) selectPipUnit(1);
  else selectPipUnit(0);
  updatePendingDraftUI();
  feed(`🚀 已派出【${card.name}】主动入侵 24,000 活尸世界！按 TAB 切换部队第二视角！`, 'green');
}

function rollThreeCards() {
  // Weighted rarity roll across the 36-card pool
  const pool = [...ROGUE_CARDS].sort(() => Math.random() - 0.5).slice(0, 3);
  currentDraftOptions = pool;
  const box = $('draft-cards');
  box.innerHTML = '';
  pool.forEach((c, idx) => {
    const lv = (S.cardStacks[c.id] || 0);
    const el = document.createElement('button');
    el.className = 'rogue-card ' + (c.rarity || '');
    el.innerHTML = `
      <div class="rc-top"><span class="rc-icon">${c.icon}</span>${lv > 0 ? `<span class="rc-lv">已叠 LV.${lv} → ${lv + 1}</span>` : `<span class="rc-lv">${(c.rarity || 'rare').toUpperCase()}</span>`}</div>
      <div class="rc-tag">${c.tag}</div>
      <div class="rc-name">${c.name}</div>
      <div class="rc-desc">${c.desc}</div>
      <div class="rc-key">按 [${idx + 1}] 快速选择</div>
    `;
    el.addEventListener('click', () => pickDraftCard(idx));
    box.appendChild(el);
  });
  $('btn-reroll').textContent = `🔄 刷新牌库 ($${S.rerollCost})`;
  $('btn-reroll').disabled = S.funds < S.rerollCost;
}

function openPendingDraft() {
  if (!S.running || S.finished || S.pendingDrafts <= 0) return;
  currentDraftKind = 'pending';
  S.paused = true;
  $('draft-title').textContent = `🎁 肉鸽进化三选一（剩余待领 ×${S.pendingDrafts}） [按 1 / 2 / 3]`;
  rollThreeCards();
  $('draft-overlay').classList.remove('hidden');
}

function triggerPaidDraft() {
  if (!S.running || S.paused || S.finished) return;
  if (S.funds < S.draftCost) { feed(`战功不足！需要 $${S.draftCost}`, 'danger'); return; }
  S.funds -= S.draftCost;
  S.draftCost = Math.floor(S.draftCost * 1.18 + 75);
  currentDraftKind = 'paid';
  S.paused = true;
  $('draft-title').textContent = '🃏 战功抽卡增援 · 36 卡肉鸽池三选一 [按 1 / 2 / 3]';
  rollThreeCards();
  $('draft-overlay').classList.remove('hidden');
}

function pickDraftCard(idx) {
  const c = currentDraftOptions[idx];
  if (!c) return;
  sfx.build();
  S.cardStacks[c.id] = (S.cardStacks[c.id] || 0) + 1;
  c.apply();
  if (currentDraftKind === 'pending' && S.pendingDrafts > 0) S.pendingDrafts--;
  updatePendingDraftUI();
  updateRosterHUD();
  feed(`🃏 肉鸽卡牌生效：【${c.name}】(LV.${S.cardStacks[c.id]})！`, 'cyan');
  $('draft-overlay').classList.add('hidden');
  S.paused = false;
  currentDraftOptions = [];
}

function finishMatch() {
  S.finished = true; S.running = false;
  $('pip-frame').classList.add('hidden');
  const all = [...S.rivals.map((r) => ({ name: r.name, kills: Math.floor(r.kills), me: false })), { name: '⭐ 我（当前指挥官）', kills: S.kills, me: true }];
  all.sort((a, b) => b.kills - a.kills);
  const myRank = all.findIndex((x) => x.me) + 1;
  $('res-rank-title').textContent = myRank === 1 ? '🏆 第 1 名 · 全服末日屠戮冠军！' : `第 ${myRank} 名 · 3 分钟屠杀 ${S.kills.toLocaleString()} 只丧尸！`;
  $('res-stats').innerHTML = `
    <div class="res-box"><span>累计屠杀丧尸</span><strong>${S.kills.toLocaleString()}</strong></div>
    <div class="res-box"><span>摧毁高楼 / 树木</span><strong>${S.destroyedBlds} / ${S.destroyedTrees}</strong></div>
    <div class="res-box"><span>制造血海总升数</span><strong>${Math.floor(S.bloodLiters).toLocaleString()} L</strong></div>
    <div class="res-box"><span>30万库永久尸山</span><strong>${S.permCorpses.toLocaleString()}</strong></div>
  `;
  $('res-lb').innerHTML = all.map((r, i) => `<div class="lb-row ${r.me ? 'me' : ''}"><span>#${i + 1} ${r.name}</span><span>${r.kills.toLocaleString()} 杀</span></div>`).join('');
  $('result-overlay').classList.remove('hidden');
}

// ==================== 11. UI, PiP & CAMERA CONTROLS ====================
$('btn-draft').addEventListener('click', triggerPaidDraft);
$('btn-pending-draft').addEventListener('click', openPendingDraft);
$('btn-reroll').addEventListener('click', () => {
  if (S.funds < S.rerollCost) return;
  S.funds -= S.rerollCost;
  S.rerollCost = Math.floor(S.rerollCost * 1.25 + 30);
  sfx.build();
  rollThreeCards();
});
$('btn-close-draft').addEventListener('click', () => {
  if (currentDraftKind === 'paid') S.pendingDrafts++; // refund paid draft into pending queue!
  updatePendingDraftUI();
  $('draft-overlay').classList.add('hidden');
  S.paused = false;
  currentDraftOptions = [];
});
$('btn-more-z').addEventListener('click', () => {
  if (!S.running) return;
  populateHorde(3000, false);
  rebuildZombieHeatmap();
  feed('🧟 远端荒野疯狂涌入 +3,000 活尸海！', 'danger');
});
$('btn-spawn-boss').addEventListener('click', () => {
  if (!S.running) return;
  const spec = BOSS_CATALOG[Math.floor(Math.random() * BOSS_CATALOG.length)];
  const a = Math.random() * Math.PI * 2, d = 80 + Math.random() * 120;
  spawnBossAt(spec, Math.max(-720, Math.min(720, S.camTx + Math.cos(a) * d)), Math.max(-720, Math.min(720, S.camTz + Math.sin(a) * d)));
  sfx.roar(); feed(`☠ 空投【${spec.name}】！`, 'danger');
});
$('btn-cam-mode').addEventListener('click', () => {
  if (S.units.length === 0) return;
  if (S.camMode === 'free') selectMainChaseUnit(S.followIdx);
  else if (S.followIdx < S.units.length - 1) selectMainChaseUnit(S.followIdx + 1);
  else setFreeGodView();
});
$('btn-autopop').addEventListener('click', () => {
  S.autoPop = !S.autoPop;
  $('btn-autopop').textContent = S.autoPop ? '🔔 自动弹窗: 开' : '🔔 自动弹窗: 关';
});
$('btn-speed').addEventListener('click', () => {
  S.simSpeed = S.simSpeed === 1 ? 2 : 1;
  $('btn-speed').textContent = `⏩ ${S.simSpeed}x`;
});
$('btn-reseed').addEventListener('click', () => {
  generateRandomWorld(Math.floor(Math.random() * 999999));
  S.running = false; S.paused = false; S.finished = false;
  $('pip-frame').classList.add('hidden');
  $('start-overlay').classList.remove('hidden');
});
$('btn-play-again').addEventListener('click', () => {
  generateRandomWorld(Math.floor(Math.random() * 999999));
  $('result-overlay').classList.add('hidden');
  $('start-overlay').classList.remove('hidden');
});

// PiP 2.5D Second-Perspective Director Controls!
$('pip-prev').addEventListener('click', () => selectPipUnit(S.pipIdx - 1));
$('pip-next').addEventListener('click', () => selectPipUnit(S.pipIdx + 1));
$('pip-rot').addEventListener('click', () => { S.pipYaw += Math.PI * 0.25; });
$('pip-swap').addEventListener('click', () => {
  if (S.units.length === 0) return;
  const oldMain = S.followIdx;
  selectMainChaseUnit(S.pipIdx);
  if (S.units.length > 1) selectPipUnit(oldMain);
});
$('pip-toggle').addEventListener('click', () => {
  S.pipOpen = false;
  $('pip-frame').classList.add('hidden');
  $('pip-restore').classList.remove('hidden');
});
$('pip-restore').addEventListener('click', () => {
  S.pipOpen = true;
  $('pip-frame').classList.remove('hidden');
  $('pip-restore').classList.add('hidden');
});
$('btn-rot-l').addEventListener('click', () => { S.camTargetYaw += Math.PI * 0.25; });
$('btn-rot-r').addEventListener('click', () => { S.camTargetYaw -= Math.PI * 0.25; });

canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('pointerdown', (e) => {
  sfx.unlock();
  if (e.button === 2 || e.button === 0 || e.button === 1) {
    S.rightDrag = true;
    S.lastM = { x: e.clientX, y: e.clientY };
    canvas.style.cursor = 'grabbing';
  }
});
window.addEventListener('pointermove', (e) => {
  if (S.rightDrag) {
    S.camTargetYaw -= (e.clientX - S.lastM.x) * 0.0065;
    S.camTargetPitch = Math.max(0.18, Math.min(1.42, S.camTargetPitch + (e.clientY - S.lastM.y) * 0.0045));
    S.lastM = { x: e.clientX, y: e.clientY };
  }
});
window.addEventListener('pointerup', () => { S.rightDrag = false; canvas.style.cursor = 'grab'; });
canvas.addEventListener('wheel', (e) => { S.camTargetDist = Math.max(18, Math.min(560, S.camTargetDist + e.deltaY * 0.22)); }, { passive: true });
window.addEventListener('keydown', (e) => {
  S.keys.add(e.code);
  if (S.paused && currentDraftOptions.length > 0) {
    if (e.code === 'Digit1') pickDraftCard(0);
    else if (e.code === 'Digit2') pickDraftCard(1);
    else if (e.code === 'Digit3') pickDraftCard(2);
    return;
  }
  if (e.code === 'Space') { e.preventDefault(); triggerPaidDraft(); }
  else if (e.code === 'KeyE') { if (S.pendingDrafts > 0) openPendingDraft(); }
  else if (e.code === 'Tab') { e.preventDefault(); if (S.units.length) selectMainChaseUnit(S.followIdx + 1); }
  else if (e.code === 'KeyQ') { if (S.units.length) selectPipUnit(S.pipIdx + 1); }
  else if (e.code === 'KeyR') { S.camTargetPitch = 0.78; S.camTargetYaw = 0.55; }
});
window.addEventListener('keyup', (e) => S.keys.delete(e.code));
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
});

// ==================== 12. FRUSTUM-CULLED NATURE + LIVE ZOMBIE GPU STREAMING + SIMULATION TICK ====================
function syncNatureInstanced(useFrustum = true) {
  let pc = 0, oc = 0;
  const grassMaxSq = Math.pow(Math.max(320, S.camDist * 2.1), 2);
  for (const tr of S.trees) {
    if (useFrustum) {
      tmpSphere.center.set(tr.x, tr.y + 6, tr.z); tmpSphere.radius = 12;
      if (!camFrustum.intersectsSphere(tmpSphere)) continue;
    }
    const isPine = tr.type === 'pine';
    const idx = isPine ? pc : oc;
    if (idx >= TREE_CAP) continue;
    dummy.position.set(tr.x, tr.y, tr.z);
    if (tr.quat) {
      dummy.quaternion.copy(tr.quat);
    } else if (tr.state === 'stand') {
      dummy.rotation.set(0, tr.rotY, 0);
    } else {
      dummy.rotation.set(Math.cos(tr.fallDir) * tr.fallAng, tr.rotY, Math.sin(tr.fallDir) * tr.fallAng);
    }
    dummy.scale.setScalar(tr.s);
    dummy.updateMatrix();
    if (isPine) {
      pineTrunkInst.setMatrixAt(idx, dummy.matrix);
      pineLeafInst.setMatrixAt(idx, dummy.matrix);
      pc++;
    } else {
      oakTrunkInst.setMatrixAt(idx, dummy.matrix);
      oakLeafInst.setMatrixAt(idx, dummy.matrix);
      oc++;
    }
  }
  pineTrunkInst.count = pc; pineTrunkInst.instanceMatrix.needsUpdate = true;
  pineLeafInst.count = pc; pineLeafInst.instanceMatrix.needsUpdate = true;
  oakTrunkInst.count = oc; oakTrunkInst.instanceMatrix.needsUpdate = true;
  oakLeafInst.count = oc; oakLeafInst.instanceMatrix.needsUpdate = true;

  let gc = 0;
  for (const g of S.grassTufts) {
    if (!g.alive || gc >= GRASS_CAP) continue;
    if (useFrustum) {
      const dx = g.x - S.camTx, dz = g.z - S.camTz;
      if (dx * dx + dz * dz > grassMaxSq) continue;
      tmpSphere.center.set(g.x, g.y + 1, g.z); tmpSphere.radius = 5;
      if (!camFrustum.intersectsSphere(tmpSphere)) continue;
    }
    dummy.position.set(g.x, g.y, g.z); dummy.rotation.set(0, g.rotY, 0); dummy.scale.setScalar(g.s); dummy.updateMatrix();
    grassInst.setMatrixAt(gc++, dummy.matrix);
  }
  grassInst.count = gc; grassInst.instanceMatrix.needsUpdate = true;
}

function uploadVisibleZombiesForFrustum(frustum) {
  const counts = new Int32Array(ZOMBIE_TYPES.length);
  let totalVis = 0;
  for (let i = 0; i < zCount; i++) {
    if (zDead[i]) continue;
    const ti = zType[i];
    const key = ZOMBIE_TYPES[ti];
    if (counts[ti] >= Z_VIS_CAP[key]) continue;
    tmpSphere.center.set(zX[i], zY[i] + 1.0, zZ[i]);
    tmpSphere.radius = 4.2;
    if (!frustum.intersectsSphere(tmpSphere)) continue;
    dummy.position.set(zX[i], zY[i], zZ[i]);
    dummy.rotation.set(0, zRotY[i], 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    zInst[key].setMatrixAt(counts[ti]++, dummy.matrix);
    totalVis++;
  }
  for (let ti = 0; ti < ZOMBIE_TYPES.length; ti++) {
    const key = ZOMBIE_TYPES[ti];
    zInst[key].count = counts[ti];
    zInst[key].instanceMatrix.needsUpdate = true;
  }
  return totalVis;
}

function lerpAngle(a, b, t) {
  let diff = ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  return a + diff * t;
}

let lastT = performance.now(), fpsFrames = 0, fpsAcc = 0, fps = 60, lbTimer = 0, natureDirty = false, frameIdx = 0;
const shellMat = new THREE.MeshBasicMaterial({ color: 0xffe090 });
const missileMat = new THREE.MeshStandardMaterial({ color: 0x454b52, metalness: 0.7, roughness: 0.35 });

let camLookY = 0;
const pipSmooth = { x: 0, y: 0, z: 0, init: false };

function tick(now) {
  requestAnimationFrame(tick);
  frameIdx++;
  const rawDt = Math.min(0.05, (now - lastT) * 0.001);
  lastT = now;
  fpsFrames++; fpsAcc += rawDt;
  if (fpsAcc >= 0.5) { fps = Math.round(fpsFrames / fpsAcc); fpsFrames = 0; fpsAcc = 0; }

  // 1. Main Camera Control (Rock-Steady 2.5D + Smooth 360-deg 3D Orbit Rotation via Drag or Z/C!)
  if (S.keys.has('KeyZ')) S.camTargetYaw += 1.65 * rawDt;
  if (S.keys.has('KeyC')) S.camTargetYaw -= 1.65 * rawDt;
  const rotSmooth = Math.min(1, rawDt * 12.0);
  S.camYaw += (S.camTargetYaw - S.camYaw) * rotSmooth;
  S.camPitch += (S.camTargetPitch - S.camPitch) * rotSmooth;
  S.camDist += (S.camTargetDist - S.camDist) * Math.min(1, rawDt * 10.0);

  const pan = (120 + S.camDist * 0.65) * rawDt;
  const fx = -Math.sin(S.camYaw), fz = -Math.cos(S.camYaw);
  const rx = Math.cos(S.camYaw), rz = -Math.sin(S.camYaw);
  let manualMove = false;
  if (S.keys.has('KeyW') || S.keys.has('ArrowUp')) { S.camTx += fx * pan; S.camTz += fz * pan; manualMove = true; }
  if (S.keys.has('KeyS') || S.keys.has('ArrowDown')) { S.camTx -= fx * pan; S.camTz -= fz * pan; manualMove = true; }
  if (S.keys.has('KeyA') || S.keys.has('ArrowLeft')) { S.camTx -= rx * pan; S.camTz -= rz * pan; manualMove = true; }
  if (S.keys.has('KeyD') || S.keys.has('ArrowRight')) { S.camTx += rx * pan; S.camTz += rz * pan; manualMove = true; }
  if (manualMove && S.camMode === 'chase') setFreeGodView();

  let targetLookY = getTerrainH(S.camTx, S.camTz);
  if (S.camMode === 'chase' && S.units[S.followIdx]) {
    const u = S.units[S.followIdx];
    const followSmooth = Math.min(1, rawDt * 4.2);
    S.camTx += (u.x - S.camTx) * followSmooth;
    S.camTz += (u.z - S.camTz) * followSmooth;
    // Smooth ground-anchored 2.5D target (never bounces wildly with unit steps or snaps yaw!)
    targetLookY = getTerrainH(u.x, u.z) + (u.type === 'jet' ? 24 : u.type === 'apache' ? 12 : u.type === 'kaiju' ? 8 : 2.0);
  }
  camLookY += (targetLookY - camLookY) * Math.min(1, rawDt * 4.5);
  S.camTx = Math.max(-740, Math.min(740, S.camTx));
  S.camTz = Math.max(-740, Math.min(740, S.camTz));

  // Very subtle, low-amplitude rumble ONLY on huge explosions/nukes (zero dizzy jitter!)
  const sh = S.camShake > 0.35 ? Math.min(0.65, (S.camShake - 0.35) * 0.45) : 0;
  S.camShake = Math.max(0, S.camShake - rawDt * 3.5);
  camera.position.set(
    S.camTx + Math.sin(S.camYaw) * Math.cos(S.camPitch) * S.camDist + (Math.random() - 0.5) * sh,
    camLookY + Math.sin(S.camPitch) * S.camDist + (Math.random() - 0.5) * sh,
    S.camTz + Math.cos(S.camYaw) * Math.cos(S.camPitch) * S.camDist + (Math.random() - 0.5) * sh
  );
  camera.lookAt(S.camTx, camLookY, S.camTz);
  updateFrustumFor(camera, camFrustum);
  sun.position.set(S.camTx - 160, camLookY + 220, S.camTz + 120);
  sun.target.position.set(S.camTx, camLookY, S.camTz);

  // Dynamic Frustum-Culled Streaming for 300k Corpses + Trees + Grass!
  const camMoved =
    Math.abs(S.camTx - lastStreamCam.x) > 3.0 || Math.abs(S.camTz - lastStreamCam.z) > 3.0 ||
    Math.abs(S.camYaw - lastStreamCam.yaw) > 0.035 || Math.abs(S.camPitch - lastStreamCam.pitch) > 0.035 ||
    Math.abs(S.camDist - lastStreamCam.dist) > 6.0;
  streamTimer -= rawDt;
  if (camMoved) {
    lastStreamCam = { x: S.camTx, z: S.camTz, yaw: S.camYaw, pitch: S.camPitch, dist: S.camDist };
    streamCorpsesInView(camFrustum, S.camTx, S.camTz, S.camDist);
    syncNatureInstanced(true);
    natureDirty = false;
    streamTimer = 0.05;
  } else if (streamDirty && streamTimer <= 0) {
    streamCorpsesInView(camFrustum, S.camTx, S.camTz, S.camDist);
    streamTimer = 0.065;
  }

  // 2. Simulation Step
  if (S.running && !S.paused && !S.finished) {
    const dt = rawDt * S.simSpeed;
    S.elapsed += dt;
    assets.zombieAnimUniforms.uTime.value = S.elapsed;
    S.timeLeft -= dt;
    if (S.timeLeft <= 0) { S.timeLeft = 0; finishMatch(); return; }

    if (S.comboT > 0) { S.comboT -= dt; if (S.comboT <= 0) { S.combo = 0; $('combo-box').classList.add('hidden'); } }
    if (S.nukeFlash > 0) { S.nukeFlash = Math.max(0, S.nukeFlash - rawDt * 1.4); $('nuke-flash').style.opacity = S.nukeFlash; }
    if (S.bloodVig > 0) { S.bloodVig = Math.max(0, S.bloodVig - rawDt * 0.75); $('blood-vignette').style.opacity = S.bloodVig; }
    if (S.flashLife > 0) { S.flashLife -= rawDt; if (S.flashLife <= 0) flashLight.intensity = 0; }

    rebuildZombieHeatmap();

    // Keep 1,600m world ALWAYS packed with 18,500–24,000 living zombies!
    if (zCount < 18500) populateHorde(4000, false);

    // Autonomous Orbital Nuclear Satellites + Ion Beam + Meteor Shower
    if (S.upg.nukeSats > 0) {
      S.upg.nukeTimer -= dt;
      if (S.upg.nukeTimer <= 0) {
        S.upg.nukeTimer = Math.max(3.0, (12.0 / S.upg.nukeSats) * S.upg.nukeCdMul);
        launchAutoNuke();
      }
    }
    if (S.upg.ionLvl > 0) {
      S.upg.ionTimer -= dt;
      if (S.upg.ionTimer <= 0) {
        S.upg.ionTimer = Math.max(1.8, 5.0 / Math.sqrt(S.upg.ionLvl));
        const t = findBestHordeCell(0, 0, 'jet', false);
        spawnBeamColumn(t.x, t.z, 12 + S.upg.ionLvl * 2, 0x38e8ff, 0.75);
        sfx.tesla();
        aoeDestruction(t.x, t.z, 34 + S.upg.ionLvl * 5, 1600 * S.upg.ionLvl, 38, 0x38e8ff, true, 3.2, true);
      }
    }
    if (S.upg.meteorLvl > 0) {
      S.upg.meteorTimer -= dt;
      if (S.upg.meteorTimer <= 0) {
        S.upg.meteorTimer = Math.max(2.0, 5.5 / Math.sqrt(S.upg.meteorLvl));
        const strikes = 3 + S.upg.meteorLvl;
        for (let m = 0; m < strikes; m++) {
          const t = findBestHordeCell((Math.random() - 0.5) * 900, (Math.random() - 0.5) * 900, 'jet', true);
          spawnRing(t.x, t.z, 36, 0xff7820);
          aoeDestruction(t.x, t.z, 32, 1200, 38, 0xff5a12, true, 3.8, true);
        }
        sfx.boom(1.8);
      }
    }

    // ==================== REALISTIC PERIMETER-ONLY ADVANCING WILDFIRE FRONT (160x160 = 10m CELLS!) ====================
    // Real brushfires burn ONLY along the advancing outer boundary against unburned grass, leaving charred black earth inside!
    let fireVis = 0;
    const dirs4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (let i = activeFireCells.length - 1; i >= 0; i--) {
      const fc = activeFireCells[i], idx = fc.idx;
      const wx = (fc.cx + 0.5) * FIRE_CELL - WORLD_HALF;
      const wz = (fc.cz + 0.5) * FIRE_CELL - WORLD_HALF;
      const wy = getTerrainH(wx, wz);

      // Detect which edges border UNBURNED green grass (state === 0) -> ONLY edge cells carry active flames!
      let unburnedEdges = 0;
      let edgeNX = 0, edgeNZ = 0;
      for (let d = 0; d < 4; d++) {
        const nx = fc.cx + dirs4[d][0], nz = fc.cz + dirs4[d][1];
        if (nx >= 0 && nx < FIRE_GRID && nz >= 0 && nz < FIRE_GRID) {
          if (fireState[nz * FIRE_GRID + nx] === 0) {
            unburnedEdges++;
            edgeNX += dirs4[d][0];
            edgeNZ += dirs4[d][1];
          }
        }
      }

      // Interior cells surrounded by burned/burning grass extinguish quickly into charred black earth!
      if (unburnedEdges === 0) {
        fireFuel[idx] -= dt * 3.6;
        if (fireFuel[idx] <= 0) {
          fireState[idx] = 2;
          paintSurface(wx, wz, 7.6, 'char', 0);
          activeFireCells.splice(i, 1);
          continue;
        }
      } else {
        fireFuel[idx] -= dt * 0.72;
      }

      fc.spreadT -= dt * S.upg.fireSpread;
      if (fc.spreadT <= 0) {
        fc.spreadT = 0.52 + Math.random() * 0.45;
        paintSurface(wx, wz, 7.4, unburnedEdges > 0 ? 'ember' : 'char', 0);
        for (const g of S.grassTufts) if (g.alive && g.cell === idx) { g.alive = false; natureDirty = true; }
        for (const tr of S.trees) if (tr.state === 'stand' && !tr.burning && Math.hypot(tr.x - wx, tr.z - wz) < 11) { tr.burning = true; tr.burnT = 4.8; }

        let fk = 0;
        queryZombies(wx, wz, 11, (zi) => {
          if (Z_SPEC_LIST[zType[zi]].key !== 'flyer' && Math.hypot(zX[zi] - wx, zZ[zi] - wz) < 11) {
            zHp[zi] -= 65 * S.upg.fireDmg;
            if (zHp[zi] <= 0) { killZombieIdx(zi, 14, 1, true); fk++; }
          }
        });
        addKills(fk);
        if (Math.random() < 0.16) spawnSmoke(wx, wy + 2.6, wz, 7.5, false, 2.4);

        // Spread fire front outward into adjacent UNBURNED grass cells (biased downwind!)
        for (let d = 0; d < 4; d++) {
          const dx = dirs4[d][0], dz = dirs4[d][1];
          const nx = fc.cx + dx, nz = fc.cz + dz;
          if (nx < 0 || nx >= FIRE_GRID || nz < 0 || nz >= FIRE_GRID) continue;
          const nIdx = nz * FIRE_GRID + nx;
          if (fireState[nIdx] !== 0) continue;
          const bias = (dx * windX + dz * windZ) > 0 ? 0.62 : 0.28;
          if (Math.random() < bias && activeFireCells.length < 620) {
            fireState[nIdx] = 1;
            fireFuel[nIdx] = 2.6 + Math.random() * 1.6;
            activeFireCells.push({ idx: nIdx, cx: nx, cz: nz, spreadT: 0.42 + Math.random() * 0.5 });
          }
        }
      }

      // Render LOW, CRISP, CONTINUOUS GROUND-HUGGING FLAME RIBBONS ONLY ALONG THE ADVANCING EDGE!
      if (unburnedEdges > 0 && fireVis < FIRE_VIS_CAP - 4) {
        tmpSphere.center.set(wx, wy + 2.5, wz); tmpSphere.radius = 10;
        if (camFrustum.intersectsSphere(tmpSphere)) {
          const len = Math.max(0.01, Math.hypot(edgeNX, edgeNZ));
          const ox = edgeNX / len, oz = edgeNZ / len; // Outward frontier normal toward green grass
          const tx = -oz, tz = ox;                     // Tangent vector along the fire front line!
          const intensity = Math.max(0.45, Math.min(1.15, fireFuel[idx] * 0.42));

          // 3 overlapping low brushfire flame licks spaced cleanly along the tangent edge (2.2m - 4.0m tall!)
          for (let s = -1; s <= 1; s++) {
            const jitter = Math.sin(idx * 3.7 + s * 2.1) * 1.1;
            const fx = wx + ox * 4.1 + tx * (s * 3.4 + jitter);
            const fz = wz + oz * 4.1 + tz * (s * 3.4 + jitter);
            const fy = getTerrainH(fx, fz) - 0.15;
            const w = (3.4 + ((idx + s) & 3) * 0.45) * intensity;
            const h = (2.2 + ((idx * 3 + s) & 3) * 0.55) * intensity;
            dummy.position.set(fx, fy, fz);
            dummy.rotation.set(0, 0, 0);
            dummy.scale.set(w, h, 1.0);
            dummy.updateMatrix();
            fireConeInst.setMatrixAt(fireVis++, dummy.matrix);
          }

          // Spawn rising glowing orange ember sparks along the active fire line!
          if (Math.random() < 0.28 && embers.length < EMBER_CAP) {
            embers.push({
              x: wx + ox * 3.8 + (Math.random() - 0.5) * 6,
              y: wy + 0.8 + Math.random() * 1.4,
              z: wz + oz * 3.8 + (Math.random() - 0.5) * 6,
              vx: windX * (4 + Math.random() * 5) + (Math.random() - 0.5) * 2.5,
              vy: 3.5 + Math.random() * 5.0,
              vz: windZ * (4 + Math.random() * 5) + (Math.random() - 0.5) * 2.5,
              life: 0.9 + Math.random() * 1.2,
            });
          }
        }
      }

      if (fireFuel[idx] <= 0) {
        fireState[idx] = 2;
        paintSurface(wx, wz, 7.6, 'char', 0);
        activeFireCells.splice(i, 1);
      }
    }

    // Step Open-Source Rapier3D WASM Rigid-Body Physics World!
    phys.step(dt);

    // Collapsing Buildings & Rapier3D Dynamic Falling Trees (Burning trees flare up tall!)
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
        if (Math.random() < 0.08) spawnSmoke(tr.x, tr.y + 8, tr.z, 9.5, false, 2.2);
        // Burning trees get tall dramatic localized crown flames (7.5m-10.5m)!
        if (fireVis < FIRE_VIS_CAP - 2) {
          tmpSphere.center.set(tr.x, tr.y + 5, tr.z); tmpSphere.radius = 10;
          if (camFrustum.intersectsSphere(tmpSphere)) {
            dummy.position.set(tr.x, tr.y + 1.2, tr.z);
            dummy.rotation.set(0, 0, 0);
            dummy.scale.set(5.4 * tr.s, 8.8 * tr.s, 1.0);
            dummy.updateMatrix();
            fireConeInst.setMatrixAt(fireVis++, dummy.matrix);
          }
        }
        if (tr.burnT <= 0) {
          tr.state = 'fall'; tr.burning = false; S.destroyedTrees++;
          igniteGrass(tr.x, tr.z, 14);
          phys.spawnFallingTreeBody(tr, windX * 8, 3, windZ * 8);
        }
      }
      if (tr.physBody) {
        const p = tr.physBody.translation();
        const q = tr.physBody.rotation();
        if (!tr.quat) tr.quat = new THREE.Quaternion();
        tr.quat.set(q.x, q.y, q.z, q.w);
        tmpOff.set(0, -tr.physHalfH, 0).applyQuaternion(tr.quat);
        tr.x = p.x + tmpOff.x;
        tr.y = p.y + tmpOff.y;
        tr.z = p.z + tmpOff.z;
        natureDirty = true;
      } else if (tr.state === 'fall') {
        tr.fallAng = Math.min(Math.PI * 0.49, tr.fallAng + dt * 2.2);
        tr.x += tr.vx * dt; tr.z += tr.vz * dt; tr.y += tr.vy * dt; tr.vy -= 26 * dt;
        const th = getTerrainH(tr.x, tr.z) + 0.4;
        if (tr.y < th) { tr.y = th; tr.vx *= 0.4; tr.vz *= 0.4; tr.vy = 0; }
        if (tr.fallAng >= Math.PI * 0.48 && Math.abs(tr.vx) < 0.5) tr.state = 'down';
        natureDirty = true;
      }
    }
    fireConeInst.count = fireVis;
    fireConeInst.instanceMatrix.needsUpdate = true;

    // Update Rising Glowing Wildfire Ember Sparks!
    let ec = 0;
    for (let i = embers.length - 1; i >= 0; i--) {
      const em = embers[i];
      em.life -= dt;
      if (em.life <= 0) { embers.splice(i, 1); continue; }
      em.x += (em.vx + Math.sin(S.elapsed * 9 + i) * 1.5) * dt;
      em.y += em.vy * dt;
      em.z += (em.vz + Math.cos(S.elapsed * 8 + i) * 1.5) * dt;
      if (ec < EMBER_CAP) {
        const sc = Math.min(1.0, em.life * 1.5) * 1.1;
        dummy.position.set(em.x, em.y, em.z);
        dummy.rotation.set(S.elapsed * 5 + i, i, 0);
        dummy.scale.setScalar(sc);
        dummy.updateMatrix();
        emberInst.setMatrixAt(ec++, dummy.matrix);
      }
    }
    emberInst.count = ec;
    emberInst.instanceMatrix.needsUpdate = true;
    if (natureDirty) { syncNatureInstanced(true); natureDirty = false; }

    // ==================== SMART SECTOR-SWEEP HEATMAP AI + ANTI-CLIPPING COLLISION PHYSICS ====================
    claimedHeatCells.clear();
    for (const u of S.units) {
      if (u.targetCell >= 0) claimedHeatCells.add(u.targetCell);
    }

    // 1. Pairwise unit-to-unit soft separation so squads NEVER clip/merge into each other!
    for (let i = 0; i < S.units.length; i++) {
      const a = S.units[i];
      const aAir = a.type === 'jet' || a.type === 'apache' || a.type === 'cultivator';
      for (let j = i + 1; j < S.units.length; j++) {
        const b = S.units[j];
        const bAir = b.type === 'jet' || b.type === 'apache' || b.type === 'cultivator';
        if (aAir !== bAir) continue;
        const minSep = (a.type === 'kaiju' || b.type === 'kaiju') ? 17.0 : aAir ? 15.0 : 9.8;
        const sdx = a.x - b.x, sdz = a.z - b.z;
        const d2 = sdx * sdx + sdz * sdz;
        if (d2 < minSep * minSep && d2 > 0.001) {
          const d = Math.sqrt(d2);
          const push = (minSep - d) * 0.45;
          const nx = sdx / d, nz = sdz / d;
          a.x += nx * push; a.z += nz * push;
          b.x -= nx * push; b.z -= nz * push;
        }
      }
    }

    const alignVehicleSlope = (u, yLift = 0) => {
      const th = getTerrainH(u.x, u.z) + yLift;
      u.y += (th - u.y) * Math.min(1, dt * 8.0);
      const fx = -Math.sin(u.rotY), fz = -Math.cos(u.rotY);
      const rx = Math.cos(u.rotY), rz = -Math.sin(u.rotY);
      const hF = getTerrainH(u.x + fx * 3.2, u.z + fz * 3.2);
      const hB = getTerrainH(u.x - fx * 3.2, u.z - fz * 3.2);
      const hR = getTerrainH(u.x + rx * 2.2, u.z + rz * 2.2);
      const hL = getTerrainH(u.x - rx * 2.2, u.z - rz * 2.2);
      const tgtPitch = Math.max(-0.42, Math.min(0.42, Math.atan2(hF - hB, 6.4)));
      const tgtRoll = Math.max(-0.36, Math.min(0.36, Math.atan2(hL - hR, 4.4)));
      u.pitch = (u.pitch || 0) + (tgtPitch - (u.pitch || 0)) * Math.min(1, dt * 7.0);
      u.roll = (u.roll || 0) + (tgtRoll - (u.roll || 0)) * Math.min(1, dt * 7.0);
      u.mesh.rotation.order = 'YXZ';
      u.mesh.position.set(u.x, u.y, u.z);
      u.mesh.rotation.set(u.pitch, u.rotY, u.roll);
    };

    for (const u of S.units) {
      const meta = UNIT_META[u.type];
      u.retargetT -= dt; u.fireCd -= dt * S.upg.fireRate; u.mgCd -= dt * S.upg.fireRate; u.treadT -= dt;
      u.stuckT = (u.stuckT || 0) + dt;
      const isGround = u.type === 'tank' || u.type === 'flamer' || u.type === 'tesla' || u.type === 'kaiju';

      // Anti-stuck watchdog for ground vehicles: if wedged, blast obstacle & re-route cleanly!
      if (isGround && u.stuckT >= 1.5) {
        const moved = Math.hypot(u.x - (u.lastCheckX ?? u.x), u.z - (u.lastCheckZ ?? u.z));
        if (moved < 2.8) {
          aoeDestruction(u.x - Math.sin(u.rotY) * 14, u.z - Math.cos(u.rotY) * 14, 18, 520, 26, 0xff7820, true, 0.8, true, u);
          u.retargetT = 0;
        }
        u.lastCheckX = u.x; u.lastCheckZ = u.z; u.stuckT = 0;
      }

      const cellEmpty = u.targetCell >= 0 && cellDensity[u.targetCell] < 5;
      const distToTarget = Math.hypot(u.tx - u.x, u.tz - u.z);
      if (u.retargetT <= 0 || cellEmpty || (u.type !== 'apache' && u.type !== 'cultivator' && distToTarget < 18)) {
        const preferLocal = u.type !== 'jet';
        const t = findBestHordeCell(u.x, u.z, u.type, preferLocal);
        u.tx = t.x; u.tz = t.z; u.targetCell = t.cell;
        u.retargetT = u.type === 'jet' ? 2.6 : 2.0;
      }

      // Role-specific tactical steering: Apache & Cultivator orbit dense swarms at 38m instead of stalling!
      let steerX = u.tx, steerZ = u.tz;
      if ((u.type === 'apache' || u.type === 'cultivator') && distToTarget < 52) {
        const ang = Math.atan2(u.z - u.tz, u.x - u.tx) + 0.75;
        steerX = u.tx + Math.cos(ang) * 40;
        steerZ = u.tz + Math.sin(ang) * 40;
      }

      const dx = steerX - u.x, dz = steerZ - u.z, dist = Math.max(0.1, Math.hypot(dx, dz));
      const desiredYaw = Math.atan2(-dx, -dz);
      let yawDiff = ((desiredYaw - u.rotY + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      const maxTurn = meta.turnSpd * dt;
      const appliedTurn = Math.max(-maxTurn, Math.min(maxTurn, yawDiff));
      u.rotY += appliedTurn;
      u.bank = ((u.bank || 0) * 0.88) + Math.max(-0.48, Math.min(0.48, (appliedTurn / Math.max(0.001, dt)) * -0.22)) * 0.12;

      const targetSpd = meta.spd * Math.min(1.65, S.upg.unitSpd) * (u.type === 'jet' ? 1.0 : Math.max(0.35, Math.cos(Math.min(Math.PI * 0.5, Math.abs(yawDiff)))));
      u.curSpd = (u.curSpd || 0) + (targetSpd - (u.curSpd || 0)) * Math.min(1, dt * 2.8);
      const fwdX = -Math.sin(u.rotY), fwdZ = -Math.cos(u.rotY);
      u.x = Math.max(-WORLD_HALF + 25, Math.min(WORLD_HALF - 25, u.x + fwdX * u.curSpd * dt));
      u.z = Math.max(-WORLD_HALF + 25, Math.min(WORLD_HALF - 25, u.z + fwdZ * u.curSpd * dt));

      // Ground unit vs Intact Skyscraper ANTI-CLIPPING collision! (Kaiju physically smashes walls; tanks slide around!)
      if (isGround) {
        const uRad = u.type === 'kaiju' ? 8.2 : 4.6;
        for (const b of S.buildings) {
          if (b.dead || b.collapsing) continue;
          const bdx = u.x - b.x, bdz = u.z - b.z;
          const minD = b.r + uRad;
          const d2 = bdx * bdx + bdz * bdz;
          if (d2 < minD * minD && d2 > 0.001) {
            const d = Math.sqrt(d2);
            const nx = bdx / d, nz = bdz / d;
            u.x = b.x + nx * minD;
            u.z = b.z + nz * minD;
            if (u.type === 'kaiju') {
              // 22m Mech smashes straight through concrete buildings with physical impact!
              b.hp -= 520 * dt;
              if (b.hp <= 0) aoeDestruction(b.x, b.z, 18, 600, 30, 0xff8224, false, 0, true, u);
            }
          }
        }
      }

      if (u.type === 'jet') {
        const ty = getTerrainH(u.x, u.z) + 52;
        u.y += (ty - u.y) * Math.min(1, dt * 3.5);
        u.mesh.rotation.order = 'YXZ';
        u.mesh.position.set(u.x, u.y, u.z); u.mesh.rotation.set(0, u.rotY, u.bank);
        if (distToTarget < 155 && u.fireCd <= 0) {
          u.fireCd = 1.55; sfx.jet();
          for (let k = 0; k < S.upg.jetBombs; k++) {
            const mm = new THREE.Mesh(boxGeo, missileMat); mm.scale.set(0.7, 0.7, 2.5);
            mm.position.set(u.x + (Math.random() - 0.5) * 10, u.y - 3, u.z + (Math.random() - 0.5) * 10);
            fxGroup.add(mm);
            // Linear carpet-bombing spread along the flight path across the megahorde!
            const along = (k - (S.upg.jetBombs - 1) * 0.5) * 9.5;
            const tx = u.tx + fwdX * along + (Math.random() - 0.5) * 24;
            const tz = u.tz + fwdZ * along + (Math.random() - 0.5) * 24;
            const ddx = tx - mm.position.x, ddy = getTerrainH(tx, tz) - mm.position.y, ddz = tz - mm.position.z;
            const len = Math.max(1, Math.hypot(ddx, ddy, ddz));
            S.missiles.push({ mesh: mm, vx: (ddx / len) * 128, vy: (ddy / len) * 128, vz: (ddz / len) * 128, owner: u });
          }
        }
      } else if (u.type === 'apache') {
        u.step += dt * 10;
        const ty = getTerrainH(u.x, u.z) + 23 + Math.sin(u.step * 0.25) * 0.9;
        u.y += (ty - u.y) * Math.min(1, dt * 4.0);
        u.mesh.rotation.order = 'YXZ';
        u.mesh.position.set(u.x, u.y, u.z); u.mesh.rotation.set(0.10, u.rotY, u.bank * 0.85);
        if (u.mgCd <= 0) {
          u.mgCd = 0.14;
          const cl = findBestAimClusterInRange(u.x, u.z, 120);
          if (cl) {
            spawnLightningArc(u.x, u.y - 1.5, u.z, cl.x, getTerrainH(cl.x, cl.z) + 1, cl.z, 0xffcc55);
            aoeDestruction(cl.x, cl.z, 9.5, 175 * S.upg.mgPow, 20, 0xff922e, false, 0, true, u);
          }
        }
        if (u.fireCd <= 0) {
          const cl = findBestAimClusterInRange(u.x, u.z, 150);
          if (cl) {
            u.fireCd = 1.25; sfx.boom(0.95);
            for (let k = 0; k < S.upg.heliRockets; k++) {
              const mm = new THREE.Mesh(boxGeo, shellMat); mm.scale.set(0.45, 0.45, 2.0);
              mm.position.set(u.x + (Math.random() - 0.5) * 6, u.y - 2, u.z + (Math.random() - 0.5) * 6);
              fxGroup.add(mm);
              const tx = cl.x + (Math.random() - 0.5) * 34, tz = cl.z + (Math.random() - 0.5) * 34;
              const ddx = tx - mm.position.x, ddy = getTerrainH(tx, tz) - mm.position.y, ddz = tz - mm.position.z;
              const len = Math.max(1, Math.hypot(ddx, ddy, ddz));
              S.missiles.push({ mesh: mm, vx: (ddx / len) * 122, vy: (ddy / len) * 122, vz: (ddz / len) * 122, owner: u });
            }
          }
        }
      } else if (u.type === 'tesla') {
        alignVehicleSlope(u, 0);
        let cr = 0;
        queryZombies(u.x, u.z, 6, (zi) => { if (Math.hypot(zX[zi] - u.x, zZ[zi] - u.z) < 5.2) { killZombieIdx(zi, 20, 2, true, u); cr++; } });
        addKills(cr, u);
        if (u.fireCd <= 0) {
          const cl = findBestAimClusterInRange(u.x, u.z, 115);
          const firstZi = cl ? findNearestZombieInRange(cl.x, cl.z, 35) : findNearestZombieInRange(u.x, u.z, 115);
          if (firstZi >= 0) {
            u.fireCd = 0.50; sfx.tesla();
            let curX = u.x, curY = u.y + 5.2, curZ = u.z;
            let curZi = firstZi;
            const hitSet = new Set();
            let tk = 0;
            for (let b = 0; b < S.upg.teslaChain && curZi >= 0; b++) {
              hitSet.add(curZi);
              const nx = zX[curZi], ny = zY[curZi] + 1.2, nz = zZ[curZi];
              spawnLightningArc(curX, curY, curZ, nx, ny, nz, 0x52ecff);
              zHp[curZi] -= 340 * S.upg.teslaDmg * S.upg.dmgMul;
              if (zHp[curZi] <= 0) { killZombieIdx(curZi, 24, 2, true, u); tk++; }
              if (S.upg.teslaBlast > 0 && Math.random() < 0.5) aoeDestruction(nx, nz, 12, 220, 22, 0x42e4ff, true, 0, true, u);
              curX = nx; curY = ny; curZ = nz;
              let nextZi = -1, bestD2 = (30 + S.upg.teslaChain) ** 2;
              queryZombies(curX, curZ, 38, (cand) => {
                if (hitSet.has(cand)) return;
                const d2 = (zX[cand] - curX) ** 2 + (zZ[cand] - curZ) ** 2;
                if (d2 < bestD2) { bestD2 = d2; nextZi = cand; }
              });
              curZi = nextZi;
            }
            addKills(tk, u);
          }
        }
      } else if (u.type === 'cultivator') {
        u.step += dt * 3.6;
        const ty = getTerrainH(u.x, u.z) + 15 + Math.sin(u.step) * 1.4;
        u.y += (ty - u.y) * Math.min(1, dt * 4.5);
        u.mesh.rotation.order = 'YXZ';
        u.mesh.position.set(u.x, u.y, u.z); u.mesh.rotation.set(0, u.rotY, u.bank * 0.5);
        if (u.fireCd <= 0) {
          const cl = findBestAimClusterInRange(u.x, u.z, 130);
          if (cl) {
            u.fireCd = 1.02; sfx.swords();
            const blades = [];
            const cnt = Math.min(60, Math.floor(26 * S.upg.swordPow));
            const sMat = new THREE.MeshStandardMaterial({ color: 0x62f5c8, emissive: 0x24a880, emissiveIntensity: 0.75 });
            for (let k = 0; k < cnt; k++) {
              const bx = cl.x + (Math.random() - 0.5) * 44, bz = cl.z + (Math.random() - 0.5) * 44;
              const sm = new THREE.Mesh(swordGeo, sMat);
              sm.position.set(bx, u.y + 24 + Math.random() * 26, bz); fxGroup.add(sm);
              blades.push({ mesh: sm, x: bx, y: sm.position.y, z: bz, hit: false });
            }
            S.rains.push({ blades, life: 1.15, owner: u });
            aoeDestruction(cl.x, cl.z, 27, 640 * S.upg.swordPow, 28, 0x38e8b0, true, 1.4, true, u);
            if (S.upg.thunderLvl > 0) {
              for (let l = 0; l < 3 + S.upg.thunderLvl * 2; l++) {
                const lx = cl.x + (Math.random() - 0.5) * 52, lz = cl.z + (Math.random() - 0.5) * 52;
                spawnLightningArc(lx, getTerrainH(lx, lz) + 120, lz, lx, getTerrainH(lx, lz), lz, 0xc084fc);
                aoeDestruction(lx, lz, 18, 480, 28, 0xa855f7, true, 1.8, true, u);
              }
            }
          }
        }
      } else if (u.type === 'flamer') {
        alignVehicleSlope(u, 0);
        if (u.treadT <= 0) { u.treadT = 0.22; igniteGrass(u.x, u.z, 24); }
        let cr = 0;
        queryZombies(u.x, u.z, 7, (zi) => { if (Math.hypot(zX[zi] - u.x, zZ[zi] - u.z) < 6.5) { killZombieIdx(zi, 22, 2, true, u); cr++; } });
        addKills(cr, u);
        if (u.fireCd <= 0) {
          u.fireCd = 0.16;
          const cl = findBestAimClusterInRange(u.x, u.z, 55);
          const ax = cl ? cl.x : (u.x + fwdX * 20);
          const az = cl ? cl.z : (u.z + fwdZ * 20);
          igniteGrass(ax, az, 28);
          aoeDestruction(ax, az, 20, 260 * S.upg.fireDmg, 22, 0xff5a12, true, 0, true, u);
        }
      } else if (u.type === 'kaiju') {
        u.step += dt * 3.8;
        alignVehicleSlope(u, Math.abs(Math.sin(u.step)) * 0.9);
        let st = 0;
        queryZombies(u.x, u.z, 12, (zi) => { if (Math.hypot(zX[zi] - u.x, zZ[zi] - u.z) < 11.0) { killZombieIdx(zi, 30, 2, true, u); st++; } });
        addKills(st, u);
        for (const tr of S.trees) if (tr.state === 'stand' && Math.hypot(tr.x - u.x, tr.z - u.z) < 9.5) { tr.state = 'fall'; tr.fallDir = u.rotY; S.destroyedTrees++; phys.spawnFallingTreeBody(tr, fwdX * 18, 5, fwdZ * 18); natureDirty = true; }
        if (u.fireCd <= 0) { u.fireCd = 1.85; u.breathT = 1.25; sfx.roar(); triggerFlash(u.x, u.y + 14, u.z, 0xff922e, 55, 0.7); }
        if (u.breathT > 0) {
          u.breathT -= dt;
          const steps = Math.min(9, Math.floor(6 * Math.sqrt(S.upg.kaijuPow)));
          for (let s = 1; s <= steps; s++) {
            aoeDestruction(u.x + fwdX * s * 14, u.z + fwdZ * s * 14, 15, 420 * S.upg.kaijuPow * dt * 10, 28, 0xff7820, true, 0.45, true, u);
          }
        }
      } else {
        // M1A2 Main Battle Tank: Slope-aligned hull + cluster-aiming 120mm HE-FRAG + coaxial HMG!
        alignVehicleSlope(u, 0);
        let cr = 0;
        queryZombies(u.x, u.z, 6.5, (zi) => { if (Z_SPEC_LIST[zType[zi]].key !== 'flyer' && Math.hypot(zX[zi] - u.x, zZ[zi] - u.z) < 5.6) { killZombieIdx(zi, 24, 2, true, u); cr++; } });
        if (cr > 0) { addKills(cr, u); if (u.treadT <= 0) { u.treadT = 0.16; paintSurface(u.x, u.z, 3.4, 'blood', 2); } }
        for (const tr of S.trees) if (tr.state === 'stand' && Math.hypot(tr.x - u.x, tr.z - u.z) < 5.8) { tr.state = 'fall'; tr.fallDir = u.rotY; S.destroyedTrees++; phys.spawnFallingTreeBody(tr, fwdX * 14, 4, fwdZ * 14); natureDirty = true; }

        if (u.mgCd <= 0) {
          const cl = findBestAimClusterInRange(u.x, u.z, 90);
          if (cl) {
            u.mgCd = 0.15;
            spawnLightningArc(u.x, u.y + 3.0, u.z, cl.x, getTerrainH(cl.x, cl.z) + 1.0, cl.z, 0xffe488);
            aoeDestruction(cl.x, cl.z, 7.5, 145 * S.upg.mgPow, 18, 0xffaa30, false, 0, true, u);
          }
        }
        if (u.fireCd <= 0) {
          // Aim 120mm cannon directly into the DENSEST cluster center inside 145m!
          const cl = findBestAimClusterInRange(u.x, u.z, 145);
          if (cl) {
            const aimDx = cl.x - u.x, aimDz = cl.z - u.z;
            u.fireCd = 0.46; sfx.boom(0.82);
            const shots = Math.min(4, S.upg.tankMulti);
            for (let s = 0; s < shots; s++) {
              const spread = (s - (shots - 1) * 0.5) * 0.08;
              const ang = Math.atan2(aimDx, aimDz) + spread;
              const vx = Math.sin(ang), vz = Math.cos(ang);
              const sh = new THREE.Mesh(boxGeo, shellMat); sh.scale.set(0.65, 0.65, 2.2);
              sh.position.set(u.x + vx * 5.5, u.y + 2.3, u.z + vz * 5.5); sh.rotation.y = Math.atan2(-vx, -vz);
              fxGroup.add(sh);
              S.shells.push({ mesh: sh, vx: vx * 145, vy: 1.8, vz: vz * 145, life: 1.4, owner: u });
            }
          }
        }
      }
    }

    // Projectiles: Tank Shells, Jet/Apache Missiles, Sword Rains, Tactical Nukes
    for (let i = S.shells.length - 1; i >= 0; i--) {
      const s = S.shells[i]; s.life -= dt;
      s.mesh.position.x += s.vx * dt; s.mesh.position.y += s.vy * dt; s.mesh.position.z += s.vz * dt; s.vy -= 12 * dt;
      const gh = getTerrainH(s.mesh.position.x, s.mesh.position.z);
      let hit = s.mesh.position.y <= gh + 0.5;
      if (!hit) {
        const hitZi = findNearestZombieInRange(s.mesh.position.x, s.mesh.position.z, 4.5);
        if (hitZi >= 0) hit = true;
      }
      if (hit || s.life <= 0) {
        if (hit) {
          aoeDestruction(s.mesh.position.x, s.mesh.position.z, 17, 460, 28, 0xff681a, true, 1.8, true, s.owner);
          for (let c = 0; c < S.upg.clusterLvl * 3; c++) {
            const ca = Math.random() * 6.28, cr = 10 + Math.random() * 18;
            aoeDestruction(s.mesh.position.x + Math.cos(ca) * cr, s.mesh.position.z + Math.sin(ca) * cr, 11, 240, 22, 0xff8224, true, 0.6, true, s.owner);
          }
        }
        fxGroup.remove(s.mesh); S.shells.splice(i, 1);
      }
    }
    for (let i = S.missiles.length - 1; i >= 0; i--) {
      const m = S.missiles[i];
      m.mesh.position.x += m.vx * dt; m.mesh.position.y += m.vy * dt; m.mesh.position.z += m.vz * dt;
      if (m.mesh.position.y <= getTerrainH(m.mesh.position.x, m.mesh.position.z) + 0.6) {
        sfx.boom(0.95); S.camShake = Math.max(S.camShake, 0.42);
        spawnRing(m.mesh.position.x, m.mesh.position.z, 22, 0xd8b892);
        aoeDestruction(m.mesh.position.x, m.mesh.position.z, 22, 620, 32, 0xff5a18, true, 2.4, true, m.owner);
        for (let c = 0; c < S.upg.clusterLvl * 2; c++) {
          const ca = Math.random() * 6.28, cr = 12 + Math.random() * 20;
          aoeDestruction(m.mesh.position.x + Math.cos(ca) * cr, m.mesh.position.z + Math.sin(ca) * cr, 12, 260, 24, 0xff7820, true, 0.8, true, m.owner);
        }
        fxGroup.remove(m.mesh); S.missiles.splice(i, 1);
      }
    }
    for (let i = S.rains.length - 1; i >= 0; i--) {
      const sr = S.rains[i]; sr.life -= dt;
      for (const b of sr.blades) {
        if (!b.hit) {
          b.y -= 98 * dt; b.mesh.position.y = b.y;
          if (b.y <= getTerrainH(b.x, b.z) + 0.8) { b.hit = true; aoeDestruction(b.x, b.z, 11, 320 * S.upg.swordPow, 22, 0x38e8b0, true, 0.6, true, sr.owner); }
        }
      }
      if (sr.life <= 0) { for (const b of sr.blades) fxGroup.remove(b.mesh); S.rains.splice(i, 1); }
    }
    for (let i = S.nukes.length - 1; i >= 0; i--) {
      const nk = S.nukes[i]; nk.y -= 98 * dt; nk.mesh.position.y = nk.y;
      if (nk.y <= getTerrainH(nk.x, nk.z) + 1.5) {
        sfx.nuke(); S.nukeFlash = 0.92; S.camShake = 2.6;
        triggerFlash(nk.x, 45, nk.z, 0xff9a34, 120, 1.5);
        spawnMushroom(nk.x, nk.z);
        spawnRing(nk.x, nk.z, 115, 0xe8c498);
        aoeDestruction(nk.x, nk.z, 105, 6500, 62, 0xff6418, true, 7.8, true);
        fxGroup.remove(nk.mesh); S.nukes.splice(i, 1);
      }
    }

    // ==================== 24,000 LIVE ZOMBIES 2-TIER SIMULATION (NEAR=60Hz, FAR=4-SLICE STAGGERED!) ====================
    const slice = frameIdx & 3;
    const uLen = S.units.length;
    for (let i = 0; i < zCount; i++) {
      if (zDead[i]) continue;
      const x = zX[i], z = zZ[i];
      const nearCam = (x - S.camTx) ** 2 + (z - S.camTz) ** 2 < 290 * 290;
      let nearestU = null, nd2 = 155 * 155;
      for (let u = 0; u < uLen; u++) {
        const un = S.units[u];
        if (un.type === 'jet') continue;
        const d2 = (un.x - x) ** 2 + (un.z - z) ** 2;
        if (d2 < nd2) { nd2 = d2; nearestU = un; }
      }
      const isActive = nearCam || nearestU !== null;
      if (!isActive && (i & 3) !== slice) continue;
      const zdt = isActive ? dt : dt * 4.0;

      if (zBurn[i] > 0) {
        zBurn[i] -= zdt; zHp[i] -= 48 * S.upg.fireDmg * zdt;
        if (zHp[i] <= 0) { killZombieIdx(i, 14, 1, true); addKills(1); continue; }
      }

      let vx, vz;
      if (nearestU) {
        const inv = zSpd[i] / Math.max(1.0, Math.sqrt(nd2));
        vx = (nearestU.x - x) * inv;
        vz = (nearestU.z - z) * inv;
      } else {
        vx = Math.sin(S.elapsed * 0.4 + zPh[i]) * zSpd[i] * 0.42;
        vz = Math.cos(S.elapsed * 0.35 + zPh[i]) * zSpd[i] * 0.42;
      }

      let nx = Math.max(-WORLD_HALF + 15, Math.min(WORLD_HALF - 15, x + vx * zdt));
      let nz = Math.max(-WORLD_HALF + 15, Math.min(WORLD_HALF - 15, z + vz * zdt));
      const sp = Z_SPEC_LIST[zType[i]];
      // Anti-clipping: keep ground zombies outside intact skyscraper walls so hordes flow down streets!
      if (isActive && sp.y === 0) {
        for (let bi = 0; bi < S.buildings.length; bi++) {
          const b = S.buildings[bi];
          if (b.dead || b.collapsing) continue;
          const bdx = nx - b.x, bdz = nz - b.z;
          const minD = b.r + 1.1;
          const d2 = bdx * bdx + bdz * bdz;
          if (d2 < minD * minD && d2 > 0.001) {
            const invD = minD / Math.sqrt(d2);
            nx = b.x + bdx * invD;
            nz = b.z + bdz * invD;
            break;
          }
        }
      }
      zX[i] = nx; zZ[i] = nz;
      zRotY[i] = Math.atan2(-vx, -vz);
      zY[i] = sp.y > 0 ? getTerrainH(nx, nz) + sp.y + Math.sin(S.elapsed * 6 + zPh[i]) * 2.0 : getTerrainH(nx, nz);
    }

    // Roaming 32m-44m Colossal Bosses
    for (const b of S.bosses) {
      let target = S.units.find((u) => u.type !== 'jet');
      if (target) {
        const dx = target.x - b.x, dz = target.z - b.z, d = Math.max(1, Math.hypot(dx, dz));
        b.x += (dx / d) * b.spd * dt; b.z += (dz / d) * b.spd * dt; b.stepT += dt * 3;
        b.mesh.rotation.y = Math.atan2(-dx, -dz);
      }
      b.mesh.position.set(b.x, getTerrainH(b.x, b.z) + Math.abs(Math.sin(b.stepT)) * 1.2, b.z);
    }

    // Flying Gibs -> 300k Chunked Permanent Corpses!
    const fCounts = {}; for (const g of GIB_TYPES) fCounts[g] = 0;
    for (let i = S.gibs.length - 1; i >= 0; i--) {
      const g = S.gibs[i]; g.life -= dt;
      g.x += g.vx * dt; g.y += g.vy * dt; g.z += g.vz * dt; g.vy -= 36 * dt; g.rx += g.sx * dt; g.rz += g.sz * dt;
      const fl = getTerrainH(g.x, g.z) + 0.16;
      if (g.y < fl) {
        g.y = fl; g.vy *= -0.32; g.vx *= 0.54; g.vz *= 0.54; g.bounces++;
        if (g.bounces === 1) paintSurface(g.x, g.z, 2.2, 'blood', 2);
        if ((g.bounces >= 2 && Math.abs(g.vy) < 1.6) || g.life <= 0) {
          addPermanentGib(g.type, g.x, g.z, g.rx, g.ry, g.rz, g.s); S.gibs.splice(i, 1); continue;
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

    // Rapier3D Rigid-Body Tumbling Concrete Rubble (real bounces, friction & hill rolling!)
    let rc = 0;
    for (let i = 0; i < phys.rubbleBodies.length && rc < RUBBLE_CAP; i++) {
      const item = phys.rubbleBodies[i];
      const p = item.rb.translation();
      const q = item.rb.rotation();
      dummy.position.set(p.x, p.y, p.z);
      dummy.quaternion.set(q.x, q.y, q.z, q.w);
      dummy.scale.setScalar(item.s);
      dummy.updateMatrix();
      rubbleInst.setMatrixAt(rc++, dummy.matrix);
    }
    rubbleInst.count = rc; rubbleInst.instanceMatrix.needsUpdate = true;

    let globCount = 0;
    for (let i = S.bloodGlobs.length - 1; i >= 0; i--) {
      const b = S.bloodGlobs[i]; b.life -= dt;
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.vy -= 36 * dt;
      if (b.y <= getTerrainH(b.x, b.z) + 0.12) { paintSurface(b.x, b.z, 1.4 + b.s, 'blood', 1); S.bloodLiters += 0.4; S.bloodGlobs.splice(i, 1); continue; }
      if (b.life <= 0) { S.bloodGlobs.splice(i, 1); continue; }
      if (globCount < BLOOD_GLOB_CAP) {
        dummy.position.set(b.x, b.y, b.z); dummy.rotation.set(0, Math.atan2(b.vx, b.vz), 0); dummy.scale.set(b.s * 0.85, b.s * 0.85, b.s * 2.2); dummy.updateMatrix();
        bloodGlobInst.setMatrixAt(globCount++, dummy.matrix);
      }
    }
    bloodGlobInst.count = globCount; bloodGlobInst.instanceMatrix.needsUpdate = true;

    for (let i = S.bloodPops.length - 1; i >= 0; i--) {
      const bp = S.bloodPops[i]; bp.life -= dt;
      const p = 1 - Math.max(0, bp.life / bp.maxL);
      bp.mesh.scale.setScalar(bp.maxR * (0.35 + p * 0.95));
      bp.mat.opacity = 0.94 * (1 - p * p);
      if (bp.life <= 0) { fxGroup.remove(bp.mesh); bp.mat.dispose(); S.bloodPops.splice(i, 1); }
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
      const p = 1 - Math.max(0, f.life / f.maxL);
      f.mesh.scale.setScalar(f.maxS * (0.28 + Math.pow(p, 0.45) * 0.92));
      if (f.mat.uniforms && f.mat.uniforms.uProg) f.mat.uniforms.uProg.value = p;
      if (f.life <= 0) { fxGroup.remove(f.mesh); f.mat.dispose(); S.fireballs.splice(i, 1); }
    }
    for (let i = S.rings.length - 1; i >= 0; i--) {
      const r = S.rings[i]; r.life -= dt; r.mesh.scale.setScalar(2.0 + (1 - Math.max(0, r.life / r.maxL)) * r.maxR);
      if (r.life <= 0) { fxGroup.remove(r.mesh); S.rings.splice(i, 1); }
    }
    for (let i = S.bolts.length - 1; i >= 0; i--) {
      S.bolts[i].life -= dt;
      if (S.bolts[i].life <= 0) { fxGroup.remove(S.bolts[i].line); S.bolts[i].line.geometry.dispose(); S.bolts.splice(i, 1); }
    }
    for (let i = S.beams.length - 1; i >= 0; i--) {
      const bm = S.beams[i]; bm.life -= dt; bm.mesh.material.opacity = Math.max(0, bm.life / bm.maxL) * 0.72;
      if (bm.life <= 0) { fxGroup.remove(bm.mesh); S.beams.splice(i, 1); }
    }

    // Flush terrain texture & 3D crater normals
    surfFlushTimer -= rawDt;
    if (surfDirty && surfFlushTimer <= 0) { surfTex.needsUpdate = true; surfDirty = false; surfFlushTimer = 0.065; }
    terrainNormTimer -= rawDt;
    if (terrainGeoDirty && terrainNormTimer <= 0) {
      terrainGeo.attributes.position.needsUpdate = true;
      terrainGeo.computeVertexNormals();
      terrainGeoDirty = false; terrainNormTimer = 0.16;
    }

    // Rival Leaderboard & HUD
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
    $('swarm-val').textContent = `${(zCount + S.bosses.length).toLocaleString()} (${S.renderedZombies.toLocaleString()}显)`;
    $('gore-val').textContent = `${S.permCorpses.toLocaleString()}存 (${S.renderedCorpses.toLocaleString()}显)`;
    $('dest-val').textContent = `${S.destroyedBlds} / ${S.destroyedTrees}`;
    $('perf-val').textContent = String(fps);
    $('lv-label').textContent = `军团等级 LV.${S.level}`;
    $('xp-text').textContent = `再屠杀 ${Math.max(0, S.xpNext - S.xp).toLocaleString()} 只获得【肉鸽三选一进化】`;
    $('xp-fill').style.width = Math.min(100, (S.xp / S.xpNext) * 100) + '%';
    $('draft-cost').textContent = '$' + S.draftCost;
    $('btn-draft').disabled = S.funds < S.draftCost;
  }

  // 3. Upload Frustum-Culled Live Zombies & Render Main Viewport
  S.renderedZombies = uploadVisibleZombiesForFrustum(camFrustum);
  renderer.setScissorTest(false);
  renderer.setViewport(0, 0, window.innerWidth, window.innerHeight);
  composer.render();

  // 4. Render Live Picture-in-Picture (PiP) 2.5D Isometric Second-Perspective Director Camera!
  if (S.running && S.pipOpen && !S.paused && S.units[S.pipIdx]) {
    const vp = $('pip-viewport');
    const rect = vp.getBoundingClientRect();
    if (rect.width > 20 && rect.height > 20) {
      const pu = S.units[S.pipIdx];
      const pm = UNIT_META[pu.type];
      if (!pipSmooth.init) { pipSmooth.x = pu.x; pipSmooth.y = pu.y; pipSmooth.z = pu.z; pipSmooth.init = true; }
      const pLerp = Math.min(1, rawDt * 4.5);
      pipSmooth.x += (pu.x - pipSmooth.x) * pLerp;
      pipSmooth.z += (pu.z - pipSmooth.z) * pLerp;
      const tgtPy = getTerrainH(pu.x, pu.z) + (pu.type === 'jet' ? 24 : pu.type === 'apache' ? 12 : pu.type === 'kaiju' ? 8 : 2.0);
      pipSmooth.y += (tgtPy - pipSmooth.y) * pLerp;

      // Rock-steady user-rotatable 2.5D oblique isometric angle (smooth damped rotation!)
      const pipPitch = 0.80;
      pipSmooth.yaw = (pipSmooth.yaw ?? S.pipYaw) + (S.pipYaw - (pipSmooth.yaw ?? S.pipYaw)) * Math.min(1, rawDt * 8.0);
      const pipYaw = pipSmooth.yaw;
      const dist = pm.isoDist * 0.92;
      pipCamera.aspect = rect.width / rect.height;
      pipCamera.updateProjectionMatrix();
      pipCamera.position.set(
        pipSmooth.x + Math.sin(pipYaw) * Math.cos(pipPitch) * dist,
        pipSmooth.y + Math.sin(pipPitch) * dist,
        pipSmooth.z + Math.cos(pipYaw) * Math.cos(pipPitch) * dist
      );
      pipCamera.lookAt(pipSmooth.x, pipSmooth.y, pipSmooth.z);
      updateFrustumFor(pipCamera, pipFrustum);

      // Stream zombies around PiP unit so the 2.5D second camera sees its own live horde battle!
      uploadVisibleZombiesForFrustum(pipFrustum);

      const bottom = window.innerHeight - rect.bottom;
      renderer.setScissorTest(true);
      renderer.setViewport(rect.left, bottom, rect.width, rect.height);
      renderer.setScissor(rect.left, bottom, rect.width, rect.height);
      renderer.clear(true, true, false);
      renderer.render(scene, pipCamera);
      renderer.setScissorTest(false);

      $('pip-title').textContent = `🎥 2.5D第二视角 · ${pm.icon} ${pm.label}#${pu.id}`;
      $('pip-kills').textContent = `${pu.kills.toLocaleString()} 杀`;
    }
  }
}

// ==================== 13. BOOTSTRAP ====================
Promise.all([
  phys.init(),
  assets.loadAll((pct) => {
    $('load-fill').style.width = Math.round(pct * 100) + '%';
    $('load-status').textContent = `加载 Rapier3D 开源刚体物理引擎 + 3D 体积光追火焰 + 24,000 活尸海... ${Math.round(pct * 100)}%`;
  }),
]).then(() => {
  initInstancedMeshes();
  generateRandomWorld(mapSeed);
  renderStarterCards();
  $('load-status').textContent = '✅ Rapier3D 刚体物理 + 3D 光线步进体积火焰 + 24,000 活尸世界已就绪！';
  requestAnimationFrame(tick);
});
