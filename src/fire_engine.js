import * as THREE from 'three';
import {
  BatchedRenderer,
  ParticleSystem,
  RenderMode,
  ConstantValue,
  IntervalValue,
  ConstantColor,
  Gradient,
  PiecewiseBezier,
  Bezier,
  FrameOverLife,
  SizeOverLife,
  ColorOverLife,
  RotationOverLife,
  ApplyForce,
  Noise,
  Vector3 as QVector3,
  Vector4 as QVector4,
} from 'three.quarks';

/**
 * Open-Source Fire & Wildfire Engine
 * ----------------------------------
 * 1. VFX Particle Engine: `three.quarks` (MIT, Unity Shuriken-compatible GPU BatchedRenderer,
 *    built-in GPU sub-frame flipbook blending `blendTiles`, Curl/Simplex `Noise`, `ApplyForce`).
 * 2. Fluid-Simulated Flipbook Textures & 3-Layer Fire Recipe: `mkkellogg/Photons2` (MIT) —
 *    `base_flame.png` (18-frame billowing fire-to-smoke dissipation),
 *    `bright_flame.png` (16-frame incandescent flame tongues),
 *    `ember.png` (soft glowing floating sparks).
 * 3. Wildfire Propagation Physics: Alexandridis et al. (2008) Cellular Automata Model
 *    (referenced from `XC-Li/Parallel_CellularAutomaton_Wildfire` & `Cell2Fire`):
 *      p_burn = p_h * (1 + p_veg) * (1 + p_den) * p_w * p_s * w_diag
 *      p_w = exp(c1 * V) * exp(V * c2 * (cos(theta) - 1))   [wind vector elongation]
 *      p_s = exp(a * atan((h_neighbor - h_self) / d))       [terrain slope acceleration]
 *    Fuel depletes naturally so the burned center cools to blackened ash while only the
 *    advancing outer perimeter ring actively burns.
 */

export const FIRE_CELL_STATE = {
  NON_FLAMMABLE: 0, // Asphalt roads, concrete skyscraper footprints
  UNBURNED: 1,      // Dry grass / forest fuel
  BURNING: 2,       // Active combustion along the fire front
  BURNED: 3,        // Fuel exhausted -> blackened scorched earth
};

const DIRS_8 = [
  [1, 0, 1.0],
  [-1, 0, 1.0],
  [0, 1, 1.0],
  [0, -1, 1.0],
  [1, 1, 0.7071],
  [-1, 1, 0.7071],
  [1, -1, 0.7071],
  [-1, -1, 0.7071],
];

// Alexandridis et al. (2008) wind/slope parameters (calibrated for real-time 10m game cells)
const ALEX_PH = 0.42;
const ALEX_C1 = 0.045;
const ALEX_C2 = 0.131;
const ALEX_SLOPE_A = 0.078;

/**
 * Custom `three.quarks` EmitterShape that spawns particles directly along the live
 * visible wildfire perimeter anchors (grass frontlines + burning tree crowns).
 */
class WildfirePerimeterShape {
  constructor(anchorsRef, mode = 'base') {
    this.type = 'wildfire_perimeter';
    this.anchorsRef = anchorsRef;
    this.mode = mode; // 'base' | 'bright' | 'ember'
    this.cursor = 0;
  }

  initialize(p) {
    const anchors = this.anchorsRef.list;
    const len = anchors.length;
    if (len === 0) {
      p.position.set(0, -5000, 0);
      p.life = 0.01;
      return;
    }
    const idx = (this.cursor++ + Math.floor(Math.random() * 3)) % len;
    const a = anchors[idx];

    // Spread organically along the frontier tangent so the fireline reads as a continuous natural ribbon
    const along = (Math.random() - 0.5) * a.spread;
    const across = (Math.random() - 0.5) * (a.isTree ? 2.4 : 2.6);
    const px = a.x + a.tx * along + a.ox * across;
    const pz = a.z + a.tz * along + a.oz * across;
    const yOff = this.mode === 'ember'
      ? 0.8 + Math.random() * (a.isTree ? 5.5 : 1.8)
      : (a.isTree ? 1.2 + Math.random() * 3.8 : 0.45 + Math.random() * 0.65);

    p.position.set(px, a.y + yOff, pz);

    // Scale particle by anchor intensity (low 2.5m-4m brushfire vs tall 7m-10m tree crown)
    p.startSize.multiplyScalar(a.scale);

    const wx = this.anchorsRef.windX;
    const wz = this.anchorsRef.windZ;
    if (this.mode === 'ember') {
      p.velocity.set(
        wx * (3.5 + Math.random() * 4.5) + (Math.random() - 0.5) * 3.0,
        3.2 + Math.random() * 4.8 * a.scale,
        wz * (3.5 + Math.random() * 4.5) + (Math.random() - 0.5) * 3.0
      );
    } else if (this.mode === 'bright') {
      p.velocity.set(
        wx * (1.2 + Math.random() * 1.4) + (Math.random() - 0.5) * 1.1,
        (1.8 + Math.random() * 2.2) * Math.min(1.6, a.scale),
        wz * (1.2 + Math.random() * 1.4) + (Math.random() - 0.5) * 1.1
      );
    } else {
      p.velocity.set(
        wx * (1.4 + Math.random() * 1.8) + (Math.random() - 0.5) * 1.4,
        (2.1 + Math.random() * 2.4) * Math.min(1.6, a.scale),
        wz * (1.4 + Math.random() * 1.8) + (Math.random() - 0.5) * 1.4
      );
    }
  }

  update() {}
  toJSON() { return { type: this.type }; }
  clone() { return new WildfirePerimeterShape(this.anchorsRef, this.mode); }
}

/**
 * Custom `three.quarks` EmitterShape for one-shot explosive bursts (shells, bombs, fuel tanks).
 */
class ExplosionBurstShape {
  constructor(mode = 'base') {
    this.type = 'explosion_burst';
    this.mode = mode;
    this.x = 0; this.y = 0; this.z = 0;
    this.radius = 6;
    this.tintR = 1; this.tintG = 1; this.tintB = 1;
  }

  setTarget(x, y, z, radius, hex = 0xffffff) {
    this.x = x; this.y = y; this.z = z;
    this.radius = radius;
    const c = new THREE.Color(hex);
    this.tintR = c.r; this.tintG = c.g; this.tintB = c.b;
  }

  initialize(p) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(Math.random() * 0.85); // Upper hemisphere bias
    const dirX = Math.sin(phi) * Math.cos(theta);
    const dirY = Math.cos(phi);
    const dirZ = Math.sin(phi) * Math.sin(theta);

    const rScale = Math.max(0.6, Math.min(3.4, this.radius / 6.5));
    const jitterR = Math.random() * this.radius * 0.35;
    p.position.set(
      this.x + dirX * jitterR,
      this.y + Math.max(0.2, dirY * jitterR * 0.7),
      this.z + dirZ * jitterR
    );
    p.startSize.multiplyScalar(rScale);

    if (this.tintR !== 1 || this.tintG !== 1 || this.tintB !== 1) {
      p.startColor.set(this.tintR, this.tintG, this.tintB, p.startColor.w);
      p.color.copy(p.startColor);
    }

    if (this.mode === 'ember') {
      const spd = (8 + Math.random() * 18) * Math.sqrt(rScale);
      p.velocity.set(dirX * spd, (0.4 + dirY) * spd, dirZ * spd);
    } else if (this.mode === 'bright') {
      const spd = (2.5 + Math.random() * 5.5) * Math.sqrt(rScale);
      p.velocity.set(dirX * spd, (0.5 + dirY) * spd + 2.0, dirZ * spd);
    } else {
      const spd = (3.5 + Math.random() * 7.5) * Math.sqrt(rScale);
      p.velocity.set(dirX * spd, (0.65 + dirY) * spd + 3.0, dirZ * spd);
    }
  }

  update() {}
  toJSON() { return { type: this.type }; }
  clone() { return new ExplosionBurstShape(this.mode); }
}

export class FireEngine {
  constructor(scene, worldSpan = 1600, gridSize = 160) {
    this.scene = scene;
    this.worldSpan = worldSpan;
    this.worldHalf = worldSpan * 0.5;
    this.gridSize = gridSize;
    this.cellSize = worldSpan / gridSize;

    // Alexandridis CA state buffers
    const N = gridSize * gridSize;
    this.state = new Uint8Array(N);
    this.fuel = new Float32Array(N);
    this.vegFactor = new Float32Array(N); // p_veg (0.15 grass, 0.55 dense forest)
    this.denFactor = new Float32Array(N); // p_den (0.10 grass, 0.45 forest)
    this.activeCells = [];

    this.windX = 0.75;
    this.windZ = 0.42;
    this.windSpeed = 7.5; // m/s (Alexandridis V parameter)

    // Visible fireline anchors fed to three.quarks emitters every frame
    this.anchorsRef = { list: [], windX: this.windX, windZ: this.windZ };

    // three.quarks GPU BatchedRenderer
    this.batchRenderer = new BatchedRenderer();
    this.batchRenderer.frustumCulled = false;
    this.scene.add(this.batchRenderer);

    this.textures = {};
    this.systems = null;
    this.ready = false;
    this.tmpSphere = new THREE.Sphere(new THREE.Vector3(), 10);
  }

  async init() {
    const loader = new THREE.TextureLoader();
    const loadTex = (url) => new Promise((resolve) => {
      loader.load(url, (t) => {
        t.colorSpace = THREE.SRGBColorSpace;
        t.wrapS = THREE.ClampToEdgeWrapping;
        t.wrapT = THREE.ClampToEdgeWrapping;
        t.needsUpdate = true;
        resolve(t);
      }, undefined, () => resolve(null));
    });

    const [baseFlame, brightFlame, ember] = await Promise.all([
      loadTex('./textures/vfx/base_flame.png'),
      loadTex('./textures/vfx/bright_flame.png'),
      loadTex('./textures/vfx/ember.png'),
    ]);

    this.textures = { baseFlame, brightFlame, ember };
    this._buildQuarksSystems();
    this.ready = true;
  }

  _buildQuarksSystems() {
    const { baseFlame, brightFlame, ember } = this.textures;

    const baseMat = new THREE.MeshBasicMaterial({
      map: baseFlame,
      blending: THREE.NormalBlending,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const brightMat = new THREE.MeshBasicMaterial({
      map: brightFlame,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const emberMat = new THREE.MeshBasicMaterial({
      map: ember,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    // 1. Wildfire Base Flame -> Rolling Smoke System (Photons2 18-frame 8x4 flipbook, GPU tile blending!)
    const wfBaseShape = new WildfirePerimeterShape(this.anchorsRef, 'base');
    const wfBase = new ParticleSystem({
      duration: 5,
      looping: true,
      worldSpace: true,
      startLife: new IntervalValue(0.85, 1.38),
      startSpeed: new ConstantValue(0),
      startSize: new IntervalValue(3.4, 5.4),
      startRotation: new IntervalValue(-Math.PI, Math.PI),
      startColor: new ConstantColor(new QVector4(1, 1, 1, 1)),
      emissionOverTime: new ConstantValue(0),
      shape: wfBaseShape,
      material: baseMat,
      renderMode: RenderMode.BillBoard,
      uTileCount: 8,
      vTileCount: 4,
      blendTiles: true,
      startTileIndex: new ConstantValue(0),
      renderOrder: 10,
    });
    wfBase.addBehavior(new FrameOverLife(new PiecewiseBezier([[new Bezier(0, 5.6, 11.4, 17), 0]])));
    wfBase.addBehavior(new SizeOverLife(new PiecewiseBezier([
      [new Bezier(0.52, 0.85, 1.05, 1.15), 0],
      [new Bezier(1.15, 1.28, 1.35, 1.25), 0.5],
    ])));
    wfBase.addBehavior(new ColorOverLife(new Gradient(
      [
        [new QVector3(1.0, 0.92, 0.82), 0.0],
        [new QVector3(1.35, 1.05, 0.80), 0.30],
        [new QVector3(0.55, 0.42, 0.36), 0.68],
        [new QVector3(0.18, 0.17, 0.17), 1.0],
      ],
      [
        [0.0, 0.0],
        [0.62, 0.18],
        [0.50, 0.56],
        [0.0, 1.0],
      ]
    )));
    wfBase.addBehavior(new RotationOverLife(new IntervalValue(-1.1, 1.1)));
    wfBase.addBehavior(new ApplyForce(new QVector3(this.windX * 0.45, 1.0, this.windZ * 0.45), new ConstantValue(3.8)));
    wfBase.addBehavior(new Noise(new ConstantValue(0.32), new ConstantValue(1.5), new ConstantValue(1.0)));

    // 2. Wildfire Bright Core Flame Tongues (Photons2 16-frame 4x4 flipbook, Additive + GPU tile blending!)
    const wfBrightShape = new WildfirePerimeterShape(this.anchorsRef, 'bright');
    const wfBright = new ParticleSystem({
      duration: 5,
      looping: true,
      worldSpace: true,
      startLife: new IntervalValue(0.52, 0.92),
      startSpeed: new ConstantValue(0),
      startSize: new IntervalValue(2.8, 4.5),
      startRotation: new IntervalValue(-0.42, 0.42),
      startColor: new ConstantColor(new QVector4(1, 1, 1, 1)),
      emissionOverTime: new ConstantValue(0),
      shape: wfBrightShape,
      material: brightMat,
      renderMode: RenderMode.BillBoard,
      uTileCount: 4,
      vTileCount: 4,
      blendTiles: true,
      startTileIndex: new ConstantValue(0),
      renderOrder: 11,
    });
    wfBright.addBehavior(new FrameOverLife(new PiecewiseBezier([[new Bezier(0, 5.0, 10.0, 15), 0]])));
    wfBright.addBehavior(new SizeOverLife(new PiecewiseBezier([
      [new Bezier(0.45, 0.95, 1.1, 1.0), 0],
      [new Bezier(1.0, 0.85, 0.48, 0.16), 0.45],
    ])));
    wfBright.addBehavior(new ColorOverLife(new Gradient(
      [
        [new QVector3(1.0, 0.96, 0.78), 0.0],
        [new QVector3(1.55, 1.15, 0.62), 0.32],
        [new QVector3(1.15, 0.50, 0.14), 0.68],
        [new QVector3(0.65, 0.08, 0.0), 1.0],
      ],
      [
        [0.0, 0.0],
        [0.88, 0.16],
        [0.72, 0.62],
        [0.0, 1.0],
      ]
    )));
    wfBright.addBehavior(new RotationOverLife(new IntervalValue(-0.7, 0.7)));
    wfBright.addBehavior(new ApplyForce(new QVector3(this.windX * 0.4, 1.0, this.windZ * 0.4), new ConstantValue(4.2)));
    wfBright.addBehavior(new Noise(new ConstantValue(0.65), new ConstantValue(1.3), new ConstantValue(0.9)));

    // 3. Wildfire Floating Glowing Embers (Photons2 ember.png, swirling downwind!)
    const wfEmberShape = new WildfirePerimeterShape(this.anchorsRef, 'ember');
    const wfEmber = new ParticleSystem({
      duration: 5,
      looping: true,
      worldSpace: true,
      startLife: new IntervalValue(1.3, 2.5),
      startSpeed: new ConstantValue(0),
      startSize: new IntervalValue(0.55, 1.35),
      startColor: new ConstantColor(new QVector4(1, 0.75, 0.25, 1)),
      emissionOverTime: new ConstantValue(0),
      shape: wfEmberShape,
      material: emberMat,
      renderMode: RenderMode.BillBoard,
      renderOrder: 12,
    });
    wfEmber.addBehavior(new SizeOverLife(new PiecewiseBezier([[new Bezier(0.6, 1.0, 0.85, 0.15), 0]])));
    wfEmber.addBehavior(new ColorOverLife(new Gradient(
      [
        [new QVector3(1.0, 0.85, 0.35), 0.0],
        [new QVector3(1.0, 0.55, 0.12), 0.55],
        [new QVector3(0.9, 0.20, 0.02), 1.0],
      ],
      [
        [0.0, 0.0],
        [0.95, 0.18],
        [0.85, 0.75],
        [0.0, 1.0],
      ]
    )));
    wfEmber.addBehavior(new ApplyForce(new QVector3(this.windX * 1.15, 0.85, this.windZ * 1.15), new ConstantValue(4.8)));
    wfEmber.addBehavior(new Noise(new ConstantValue(0.85), new ConstantValue(3.4), new ConstantValue(1.5)));

    // 4. Pooled One-Shot Explosion Burst Systems (shares the EXACT same 3 BatchedRenderer batches!)
    const expBaseShape = new ExplosionBurstShape('base');
    const expBase = new ParticleSystem({
      duration: 5,
      looping: true,
      worldSpace: true,
      startLife: new IntervalValue(0.95, 1.75),
      startSpeed: new ConstantValue(0),
      startSize: new IntervalValue(6.5, 10.5),
      startRotation: new IntervalValue(-Math.PI, Math.PI),
      startColor: new ConstantColor(new QVector4(1, 1, 1, 1)),
      emissionOverTime: new ConstantValue(0),
      shape: expBaseShape,
      material: baseMat,
      renderMode: RenderMode.BillBoard,
      uTileCount: 8,
      vTileCount: 4,
      blendTiles: true,
      startTileIndex: new ConstantValue(0),
      renderOrder: 10,
    });
    expBase.addBehavior(new FrameOverLife(new PiecewiseBezier([[new Bezier(0, 5.8, 11.6, 17), 0]])));
    expBase.addBehavior(new SizeOverLife(new PiecewiseBezier([[new Bezier(0.45, 1.1, 1.45, 1.65), 0]])));
    expBase.addBehavior(new ColorOverLife(new Gradient(
      [
        [new QVector3(1.3, 1.0, 0.75), 0.0],
        [new QVector3(1.15, 0.72, 0.42), 0.25],
        [new QVector3(0.32, 0.28, 0.26), 0.62],
        [new QVector3(0.14, 0.14, 0.15), 1.0],
      ],
      [
        [0.0, 0.0],
        [0.78, 0.10],
        [0.58, 0.55],
        [0.0, 1.0],
      ]
    )));
    expBase.addBehavior(new RotationOverLife(new IntervalValue(-1.2, 1.2)));
    expBase.addBehavior(new ApplyForce(new QVector3(0, 1, 0), new ConstantValue(4.5)));

    const expBrightShape = new ExplosionBurstShape('bright');
    const expBright = new ParticleSystem({
      duration: 5,
      looping: true,
      worldSpace: true,
      startLife: new IntervalValue(0.42, 0.78),
      startSpeed: new ConstantValue(0),
      startSize: new IntervalValue(5.5, 9.2),
      startRotation: new IntervalValue(-Math.PI, Math.PI),
      startColor: new ConstantColor(new QVector4(1, 1, 1, 1)),
      emissionOverTime: new ConstantValue(0),
      shape: expBrightShape,
      material: brightMat,
      renderMode: RenderMode.BillBoard,
      uTileCount: 4,
      vTileCount: 4,
      blendTiles: true,
      startTileIndex: new ConstantValue(0),
      renderOrder: 11,
    });
    expBright.addBehavior(new FrameOverLife(new PiecewiseBezier([[new Bezier(0, 5.0, 10.0, 15), 0]])));
    expBright.addBehavior(new SizeOverLife(new PiecewiseBezier([[new Bezier(0.4, 1.25, 1.15, 0.35), 0]])));
    expBright.addBehavior(new ColorOverLife(new Gradient(
      [
        [new QVector3(1.8, 1.5, 1.05), 0.0],
        [new QVector3(1.5, 0.95, 0.38), 0.35],
        [new QVector3(1.0, 0.30, 0.05), 0.75],
        [new QVector3(0.4, 0.05, 0.0), 1.0],
      ],
      [
        [0.95, 0.0],
        [0.90, 0.35],
        [0.0, 1.0],
      ]
    )));

    const expEmberShape = new ExplosionBurstShape('ember');
    const expEmber = new ParticleSystem({
      duration: 5,
      looping: true,
      worldSpace: true,
      startLife: new IntervalValue(0.75, 1.65),
      startSpeed: new ConstantValue(0),
      startSize: new IntervalValue(0.65, 1.55),
      startColor: new ConstantColor(new QVector4(1, 0.8, 0.35, 1)),
      emissionOverTime: new ConstantValue(0),
      shape: expEmberShape,
      material: emberMat,
      renderMode: RenderMode.BillBoard,
      renderOrder: 12,
    });
    expEmber.addBehavior(new ApplyForce(new QVector3(0, -1, 0), new ConstantValue(14.0)));
    expEmber.addBehavior(new ColorOverLife(new Gradient(
      [
        [new QVector3(1.2, 0.95, 0.5), 0.0],
        [new QVector3(1.0, 0.45, 0.08), 0.6],
        [new QVector3(0.7, 0.1, 0.0), 1.0],
      ],
      [
        [1.0, 0.0],
        [0.85, 0.6],
        [0.0, 1.0],
      ]
    )));

    const all = [wfBase, wfBright, wfEmber, expBase, expBright, expEmber];
    for (const ps of all) {
      this.scene.add(ps.emitter);
      this.batchRenderer.addSystem(ps);
    }

    this.systems = {
      wfBase, wfBright, wfEmber,
      expBase, expBright, expEmber,
      expBaseShape, expBrightShape, expEmberShape,
    };
  }

  worldToCell(wx, wz) {
    const cx = Math.floor((wx + this.worldHalf) / this.cellSize);
    const cz = Math.floor((wz + this.worldHalf) / this.cellSize);
    if (cx < 0 || cx >= this.gridSize || cz < 0 || cz >= this.gridSize) return -1;
    return cz * this.gridSize + cx;
  }

  resetGrid(windX = 0.75, windZ = 0.42) {
    this.windX = windX;
    this.windZ = windZ;
    this.anchorsRef.windX = windX;
    this.anchorsRef.windZ = windZ;
    this.anchorsRef.list.length = 0;
    this.activeCells.length = 0;

    for (let cz = 0; cz < this.gridSize; cz++) {
      const wz = (cz + 0.5) * this.cellSize - this.worldHalf;
      for (let cx = 0; cx < this.gridSize; cx++) {
        const wx = (cx + 0.5) * this.cellSize - this.worldHalf;
        const idx = cz * this.gridSize + cx;
        const onRoad = Math.abs(wx) < 24 || Math.abs(wz) < 24;
        if (onRoad) {
          this.state[idx] = FIRE_CELL_STATE.NON_FLAMMABLE;
          this.fuel[idx] = 0;
          this.vegFactor[idx] = 0;
          this.denFactor[idx] = 0;
        } else {
          this.state[idx] = FIRE_CELL_STATE.UNBURNED;
          this.fuel[idx] = 1.0;
          this.vegFactor[idx] = 0.22;
          this.denFactor[idx] = 0.14;
        }
      }
    }

    if (this.systems) {
      for (const ps of [this.systems.wfBase, this.systems.wfBright, this.systems.wfEmber, this.systems.expBase, this.systems.expBright, this.systems.expEmber]) {
        ps.restart();
      }
    }
  }

  markNonFlammableFootprint(wx, wz, cellRadius = 1) {
    const c0x = Math.floor((wx + this.worldHalf) / this.cellSize);
    const c0z = Math.floor((wz + this.worldHalf) / this.cellSize);
    for (let dz = -cellRadius; dz <= cellRadius; dz++) {
      for (let dx = -cellRadius; dx <= cellRadius; dx++) {
        const cx = c0x + dx, cz = c0z + dz;
        if (cx < 0 || cx >= this.gridSize || cz < 0 || cz >= this.gridSize) continue;
        const idx = cz * this.gridSize + cx;
        this.state[idx] = FIRE_CELL_STATE.NON_FLAMMABLE;
        this.fuel[idx] = 0;
      }
    }
  }

  markForestCell(wx, wz) {
    const idx = this.worldToCell(wx, wz);
    if (idx < 0 || this.state[idx] !== FIRE_CELL_STATE.UNBURNED) return;
    this.fuel[idx] = 2.4;
    this.vegFactor[idx] = 0.55;
    this.denFactor[idx] = 0.42;
  }

  isUnburned(idx) {
    return idx >= 0 && this.state[idx] === FIRE_CELL_STATE.UNBURNED;
  }

  /**
   * Ignite a wildfire ring at (wx, wz).
   * Blast interior is immediately carbonized (BURNED), while the outer grass perimeter ignites (BURNING).
   */
  ignite(wx, wz, radius = 16, paintSurface = null) {
    const steps = Math.max(1, Math.ceil(radius / this.cellSize));
    const c0x = Math.floor((wx + this.worldHalf) / this.cellSize);
    const c0z = Math.floor((wz + this.worldHalf) / this.cellSize);
    const innerR = Math.max(0, radius - this.cellSize * 1.15);

    for (let dz = -steps; dz <= steps; dz++) {
      for (let dx = -steps; dx <= steps; dx++) {
        const cx = c0x + dx, cz = c0z + dz;
        if (cx < 0 || cx >= this.gridSize || cz < 0 || cz >= this.gridSize) continue;
        const dist = Math.hypot(dx * this.cellSize, dz * this.cellSize);
        if (dist > radius + 3) continue;
        const idx = cz * this.gridSize + cx;
        if (this.state[idx] !== FIRE_CELL_STATE.UNBURNED) continue;

        if (dist < innerR) {
          this.state[idx] = FIRE_CELL_STATE.BURNED;
          this.fuel[idx] = 0;
          if (paintSurface) {
            const cw = (cx + 0.5) * this.cellSize - this.worldHalf;
            const ch = (cz + 0.5) * this.cellSize - this.worldHalf;
            paintSurface(cw, ch, 7.6, 'char', 0);
          }
        } else if (this.activeCells.length < 560) {
          this.state[idx] = FIRE_CELL_STATE.BURNING;
          this.fuel[idx] = Math.max(1.0, this.fuel[idx]) * (2.5 + Math.random() * 1.4);
          this.activeCells.push({ idx, cx, cz, stepT: 0.35 + Math.random() * 0.45 });
        }
      }
    }
  }

  /**
   * Spawn a realistic 3-layer fluid-flipbook explosion using three.quarks BatchedRenderer!
   */
  spawnExplosion(x, y, z, radius = 10, hex = 0xffffff) {
    if (!this.ready || !this.systems) return;
    const { expBase, expBright, expEmber, expBaseShape, expBrightShape, expEmberShape } = this.systems;
    const scaleCount = Math.max(1, Math.min(2.6, radius / 9));

    expBaseShape.setTarget(x, y, z, radius, 0xffffff);
    expBase.spawn(Math.round(6 * scaleCount), expBase.emissionState, expBase.emitter.matrixWorld);

    expBrightShape.setTarget(x, y + 0.8, z, radius, hex);
    expBright.spawn(Math.round(5 * scaleCount), expBright.emissionState, expBright.emitter.matrixWorld);

    expEmberShape.setTarget(x, y + 1.2, z, radius, 0xffffff);
    expEmber.spawn(Math.round(10 * scaleCount), expEmber.emissionState, expEmber.emitter.matrixWorld);
  }

  /**
   * Step Alexandridis Cellular Automata wildfire propagation + update three.quarks GPU particle batches.
   */
  update(dt, ctx) {
    const {
      getTerrainH,
      paintSurface,
      camFrustum,
      trees,
      grassTufts,
      fireSpreadMul,
      onCellBurnTick,
      onGrassBurned,
    } = ctx;

    const anchors = this.anchorsRef.list;
    anchors.length = 0;

    const windMag = Math.max(0.01, Math.hypot(this.windX, this.windZ));
    const wDirX = this.windX / windMag;
    const wDirZ = this.windZ / windMag;
    const V = this.windSpeed;

    for (let i = this.activeCells.length - 1; i >= 0; i--) {
      const fc = this.activeCells[i];
      const idx = fc.idx;
      const wx = (fc.cx + 0.5) * this.cellSize - this.worldHalf;
      const wz = (fc.cz + 0.5) * this.cellSize - this.worldHalf;
      const wy = getTerrainH(wx, wz);

      // Compute frontier normal pointing toward adjacent UNBURNED fuel cells
      let unburnedNeighbors = 0;
      let edgeNX = 0, edgeNZ = 0;
      for (let d = 0; d < 8; d++) {
        const dx = DIRS_8[d][0], dz = DIRS_8[d][1];
        const nx = fc.cx + dx, nz = fc.cz + dz;
        if (nx >= 0 && nx < this.gridSize && nz >= 0 && nz < this.gridSize) {
          if (this.state[nz * this.gridSize + nx] === FIRE_CELL_STATE.UNBURNED) {
            unburnedNeighbors++;
            edgeNX += dx;
            edgeNZ += dz;
          }
        }
      }

      // Natural fuel consumption: oxygen-starved interior cells finish burning quickly -> matte black char!
      const burnRate = unburnedNeighbors === 0 ? 3.8 : 0.76;
      this.fuel[idx] -= dt * burnRate;

      fc.stepT -= dt * fireSpreadMul;
      if (fc.stepT <= 0) {
        fc.stepT = 0.50 + Math.random() * 0.45;
        paintSurface(wx, wz, 7.4, unburnedNeighbors > 0 ? 'ember' : 'char', 0);

        for (let g = 0; g < grassTufts.length; g++) {
          if (grassTufts[g].alive && grassTufts[g].cell === idx) {
            grassTufts[g].alive = false;
            onGrassBurned();
          }
        }
        for (let t = 0; t < trees.length; t++) {
          const tr = trees[t];
          if (tr.state === 'stand' && !tr.burning && Math.hypot(tr.x - wx, tr.z - wz) < 11) {
            tr.burning = true;
            tr.burnT = 5.0;
          }
        }

        if (onCellBurnTick) onCellBurnTick(wx, wy, wz);

        // Alexandridis et al. (2008) 8-neighbor Cellular Automata propagation equation:
        //   p_burn = p_h * (1 + p_veg) * (1 + p_den) * p_w * p_s * w_diag
        for (let d = 0; d < 8; d++) {
          const dx = DIRS_8[d][0], dz = DIRS_8[d][1], wDiag = DIRS_8[d][2];
          const nx = fc.cx + dx, nz = fc.cz + dz;
          if (nx < 0 || nx >= this.gridSize || nz < 0 || nz >= this.gridSize) continue;
          const nIdx = nz * this.gridSize + nx;
          if (this.state[nIdx] !== FIRE_CELL_STATE.UNBURNED) continue;
          if (this.activeCells.length >= 560) break;

          const nwx = (nx + 0.5) * this.cellSize - this.worldHalf;
          const nwz = (nz + 0.5) * this.cellSize - this.worldHalf;
          const nwy = getTerrainH(nwx, nwz);

          const distM = this.cellSize / wDiag;
          const dirLen = Math.hypot(dx, dz);
          const cosTheta = (dx * wDirX + dz * wDirZ) / dirLen;
          const pWind = Math.exp(ALEX_C1 * V) * Math.exp(V * ALEX_C2 * (cosTheta - 1.0));

          const slopeRad = Math.atan((nwy - wy) / distM);
          const slopeDeg = slopeRad * (180 / Math.PI);
          const pSlope = Math.exp(ALEX_SLOPE_A * Math.max(-25, Math.min(35, slopeDeg)));

          const pBurn = Math.min(
            0.88,
            ALEX_PH * (1 + this.vegFactor[nIdx]) * (1 + this.denFactor[nIdx]) * pWind * pSlope * wDiag
          );

          if (Math.random() < pBurn) {
            this.state[nIdx] = FIRE_CELL_STATE.BURNING;
            this.fuel[nIdx] = Math.max(1.0, this.fuel[nIdx]) * (2.5 + Math.random() * 1.4);
            this.activeCells.push({ idx: nIdx, cx: nx, cz: nz, stepT: 0.45 + Math.random() * 0.48 });
          }
        }
      }

      // Register visible advancing frontier cells as three.quarks emitter anchors!
      if (unburnedNeighbors > 0 && anchors.length < 220) {
        this.tmpSphere.center.set(wx, wy + 2.5, wz);
        this.tmpSphere.radius = 12;
        if (camFrustum.intersectsSphere(this.tmpSphere)) {
          const nLen = Math.max(0.01, Math.hypot(edgeNX, edgeNZ));
          const ox = edgeNX / nLen, oz = edgeNZ / nLen;
          const tx = -oz, tz = ox;
          const intensity = Math.max(0.6, Math.min(1.15, this.fuel[idx] * 0.45));
          anchors.push({
            x: wx + ox * 4.2,
            y: getTerrainH(wx + ox * 4.2, wz + oz * 4.2),
            z: wz + oz * 4.2,
            ox, oz, tx, tz,
            spread: 9.2,
            scale: 0.85 * intensity,
            isTree: false,
          });
        }
      }

      if (this.fuel[idx] <= 0) {
        this.state[idx] = FIRE_CELL_STATE.BURNED;
        paintSurface(wx, wz, 7.8, 'char', 0);
        this.activeCells.splice(i, 1);
      }
    }

    // Also register visible BURNING TREES as tall crown-fire anchors!
    for (let t = 0; t < trees.length; t++) {
      const tr = trees[t];
      if (!tr.burning || tr.state !== 'stand') continue;
      this.tmpSphere.center.set(tr.x, tr.y + 5, tr.z);
      this.tmpSphere.radius = 12;
      if (camFrustum.intersectsSphere(this.tmpSphere) && anchors.length < 260) {
        anchors.push({
          x: tr.x,
          y: tr.y + 1.0,
          z: tr.z,
          ox: 1, oz: 0, tx: 0, tz: 1,
          spread: 3.5,
          scale: 1.95 * tr.s,
          isTree: true,
        });
      }
    }

    // Scale three.quarks emission rates dynamically with visible fireline length so density stays lush at 60 FPS!
    if (this.ready && this.systems) {
      const visCount = anchors.length;
      this.systems.wfBase.emissionOverTime.value = visCount === 0 ? 0 : Math.min(280, 22 + visCount * 3.8);
      this.systems.wfBright.emissionOverTime.value = visCount === 0 ? 0 : Math.min(260, 20 + visCount * 3.6);
      this.systems.wfEmber.emissionOverTime.value = visCount === 0 ? 0 : Math.min(180, 12 + visCount * 2.2);
      this.batchRenderer.update(dt);
    }
  }
}
