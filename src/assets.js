import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export const ZOMBIE_TYPES = [
  'walker', 'sprinter', 'crawler', 'hazmat', 'riot', 'boomer',
  'spitter', 'leaper', 'ram', 'bomber', 'flyer', 'necro',
];

export const GIB_TYPES = ['gib_head', 'gib_torso', 'gib_limb', 'gore_gib'];

export const ENV_INST_KEYS = ['tree_pine', 'tree_oak', 'grass_tuft'];

const HERO_MODELS = [
  'boss_butcher', 'boss_behemoth', 'boss_colossus',
  'tank_m1a2', 'fighter_jet', 'kaiju_mech', 'cultivator', 'flamer_tank',
  'car_wreck', 'city_building', 'fuel_tank', 'bridge_tower',
  'airport_tower', 'highway_overpass', 'jumbo_wreck',
];

const TEX_DEFS = [
  ['asphalt_albedo', true, true],
  ['asphalt_normal', false, true],
  ['asphalt_roughness', false, true],
  ['concrete_albedo', true, true],
  ['concrete_normal', false, true],
  ['concrete_roughness', false, true],
  ['steel_albedo', true, true],
  ['steel_normal', false, true],
  ['steel_roughness', false, true],
  ['flesh_albedo', true, true],
  ['flesh_normal', false, true],
  ['flesh_roughness', false, true],
  ['decal_blood_1_albedo', true, false],
  ['decal_blood_1_normal', false, false],
  ['decal_blood_2_albedo', true, false],
  ['decal_blood_2_normal', false, false],
  ['decal_blood_3_albedo', true, false],
  ['decal_blood_3_normal', false, false],
  ['decal_crater_albedo', true, false],
  ['decal_crater_normal', false, false],
  ['decal_crater_emission', true, false],
  ['decal_acid_albedo', true, false],
  ['smoke_puff', true, false],
];

export class AssetLibrary {
  constructor() {
    this.models = {};
    this.instGeos = {}; // Single merged BufferGeometry for InstancedMesh (12 zombies + 4 gibs + 3 trees/grass)
    this.tex = {};
    this.mats = {};
    this.bloodMats = [];
    this.oceanUniforms = { uTime: { value: 0 } };
  }

  async loadAll(onProgress) {
    const texLoader = new THREE.TextureLoader();
    const gltfLoader = new GLTFLoader();
    const instKeys = [
      ...ZOMBIE_TYPES.map((t) => ['z_' + t, 'z_' + t]),
      ...GIB_TYPES.map((g) => [g, g]),
      ...ENV_INST_KEYS.map((e) => [e, e]),
    ];
    const total = TEX_DEFS.length + HERO_MODELS.length + instKeys.length;
    let done = 0;
    const step = () => { done++; if (onProgress) onProgress(done / total); };

    // 1. Load 23 PBR/Decal textures
    await Promise.all(TEX_DEFS.map(([key, isSRGB, repeat]) => new Promise((resolve) => {
      texLoader.load(`./textures/${key}.png`, (t) => {
        t.colorSpace = isSRGB ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        if (repeat) {
          t.wrapS = THREE.RepeatWrapping;
          t.wrapT = THREE.RepeatWrapping;
        }
        t.anisotropy = 8;
        this.tex[key] = t;
        step();
        resolve();
      }, undefined, () => { step(); resolve(); });
    })));

    // 2. Load 20 hero / boss / vehicle / building models
    await Promise.all(HERO_MODELS.map((key) => new Promise((resolve) => {
      gltfLoader.load(`./models/${key}.glb`, (gltf) => {
        this._enhanceGLTF(gltf.scene);
        this.models[key] = gltf.scene;
        step();
        resolve();
      }, undefined, () => { step(); resolve(); });
    })));

    // 3. Load 16 single-mesh vertex-colored models for 2,400+ GPU InstancedMesh rendering!
    await Promise.all(instKeys.map(([key, file]) => new Promise((resolve) => {
      gltfLoader.load(`./models/${file}.glb`, (gltf) => {
        let foundGeo = null;
        gltf.scene.updateMatrixWorld(true);
        gltf.scene.traverse((o) => {
          if (o.isMesh && o.geometry && !foundGeo) {
            const g = o.geometry.clone();
            g.applyMatrix4(o.matrixWorld);
            foundGeo = g;
          }
        });
        this.instGeos[key] = foundGeo || new THREE.BoxGeometry(0.8, 1.8, 0.8);
        step();
        resolve();
      }, undefined, () => {
        this.instGeos[key] = new THREE.BoxGeometry(0.8, 1.8, 0.8);
        step();
        resolve();
      });
    })));

    this._buildSharedMaterials();
  }

  _enhanceGLTF(root) {
    root.traverse((obj) => {
      if (!obj.isMesh) return;
      obj.castShadow = true;
      obj.receiveShadow = true;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m || !m.isMeshStandardMaterial) continue;
        m.envMapIntensity = 0.72;
        const name = m.name || '';
        if (name.startsWith('Flesh_')) {
          const isWetBlood = name.includes('Blood') || name.includes('Gib') || name.includes('Gore');
          if (!isWetBlood && this.tex.flesh_albedo) m.map = this.tex.flesh_albedo;
          if (this.tex.flesh_normal) {
            m.normalMap = this.tex.flesh_normal;
            m.normalScale = new THREE.Vector2(1.45, 1.45);
          }
          if (!isWetBlood && this.tex.flesh_roughness) m.roughnessMap = this.tex.flesh_roughness;
          if (isWetBlood) { m.roughness = 0.11; m.metalness = 0.08; m.envMapIntensity = 1.25; }
        } else if (name.startsWith('Steel_')) {
          if (this.tex.steel_albedo) m.map = this.tex.steel_albedo;
          if (this.tex.steel_normal) {
            m.normalMap = this.tex.steel_normal;
            m.normalScale = new THREE.Vector2(1.1, 1.1);
          }
          if (this.tex.steel_roughness) m.roughnessMap = this.tex.steel_roughness;
          m.envMapIntensity = 0.92;
        } else if (name.startsWith('Concrete_')) {
          if (this.tex.concrete_albedo) m.map = this.tex.concrete_albedo;
          if (this.tex.concrete_normal) {
            m.normalMap = this.tex.concrete_normal;
            m.normalScale = new THREE.Vector2(1.35, 1.35);
          }
          if (this.tex.concrete_roughness) m.roughnessMap = this.tex.concrete_roughness;
        }
        m.needsUpdate = true;
      }
    });
  }

  _buildSharedMaterials() {
    // Shared high-detail normal+roughness vertex-colored PBR material for 2,400+ instanced zombies!
    this.mats.instancedZombie = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      normalMap: this.tex.flesh_normal,
      normalScale: new THREE.Vector2(1.4, 1.4),
      roughnessMap: this.tex.flesh_roughness,
      roughness: 0.62,
      metalness: 0.08,
      envMapIntensity: 0.72,
    });

    this.mats.instancedGib = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      normalMap: this.tex.flesh_normal,
      normalScale: new THREE.Vector2(1.5, 1.5),
      roughness: 0.16,
      metalness: 0.08,
      envMapIntensity: 1.15,
    });

    this.mats.instancedNature = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.02,
      envMapIntensity: 0.55,
    });

    this.bloodMats = [1, 2, 3].map((idx) => new THREE.MeshStandardMaterial({
      map: this.tex[`decal_blood_${idx}_albedo`],
      normalMap: this.tex[`decal_blood_${idx}_normal`],
      normalScale: new THREE.Vector2(1.6, 1.6),
      roughness: 0.10,
      metalness: 0.06,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      envMapIntensity: 1.25,
    }));

    this.mats.craterDecal = new THREE.MeshStandardMaterial({
      map: this.tex.decal_crater_albedo,
      normalMap: this.tex.decal_crater_normal,
      normalScale: new THREE.Vector2(2.0, 2.0),
      emissive: new THREE.Color(0.85, 0.24, 0.05),
      emissiveMap: this.tex.decal_crater_emission,
      emissiveIntensity: 0.85,
      roughness: 0.92,
      metalness: 0.04,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });

    this.mats.acidDecal = new THREE.MeshStandardMaterial({
      map: this.tex.decal_acid_albedo,
      roughness: 0.20,
      metalness: 0.05,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    });

    this.mats.concrete = new THREE.MeshStandardMaterial({
      color: 0x7b8085,
      map: this.tex.concrete_albedo,
      normalMap: this.tex.concrete_normal,
      normalScale: new THREE.Vector2(1.3, 1.3),
      roughnessMap: this.tex.concrete_roughness,
      roughness: 0.90,
      metalness: 0.05,
      envMapIntensity: 0.55,
    });

    this.mats.steel = new THREE.MeshStandardMaterial({
      color: 0x62686e,
      map: this.tex.steel_albedo,
      normalMap: this.tex.steel_normal,
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughnessMap: this.tex.steel_roughness,
      roughness: 0.44,
      metalness: 0.78,
      envMapIntensity: 0.85,
    });

    this.mats.smokeDark = new THREE.SpriteMaterial({
      map: this.tex.smoke_puff,
      color: 0x26282a,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });

    this.mats.bloodMist = new THREE.SpriteMaterial({
      map: this.tex.smoke_puff,
      color: 0x6a060a,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
    });

    this.mats.ocean = new THREE.ShaderMaterial({
      uniforms: this.oceanUniforms,
      vertexShader: `
        uniform float uTime;
        varying vec3 vWP;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          float w = sin(wp.x * 0.08 + uTime * 1.35) * 0.8 + cos(wp.z * 0.11 - uTime * 1.05) * 0.65;
          wp.y += w;
          vWP = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        varying vec3 vWP;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p){
          vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y);
        }
        void main() {
          vec2 p = vWP.xz * 0.09;
          float n1 = noise(p + vec2(uTime * 0.36, uTime * 0.26));
          float n2 = noise(p * 2.4 - vec2(uTime * 0.52, -uTime * 0.34));
          vec3 N = normalize(vec3((n1 - 0.5) * 0.65 + (n2 - 0.5) * 0.35, 1.0, (n2 - 0.5) * 0.65));
          vec3 V = normalize(cameraPosition - vWP);
          vec3 L = normalize(vec3(-0.55, 0.58, 0.32));
          vec3 R = reflect(-V, N);
          float fres = pow(1.0 - max(dot(N, V), 0.0), 4.0);
          float sun = pow(max(dot(R, L), 0.0), 64.0);
          vec3 col = mix(vec3(0.05, 0.10, 0.13), vec3(0.28, 0.34, 0.38), fres);
          col += vec3(0.85, 0.80, 0.72) * sun * 0.52 + vec3(0.68, 0.73, 0.76) * smoothstep(0.70, 0.92, n1 * 0.6 + n2 * 0.4) * 0.24;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
  }

  makeRoadMaterial(isRunway, repX = 48, repZ = 48) {
    const texA = this.tex.asphalt_albedo ? this.tex.asphalt_albedo.clone() : null;
    const texN = this.tex.asphalt_normal ? this.tex.asphalt_normal.clone() : null;
    const texR = this.tex.asphalt_roughness ? this.tex.asphalt_roughness.clone() : null;
    for (const t of [texA, texN, texR]) {
      if (!t) continue;
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(repX, repZ);
      t.needsUpdate = true;
    }
    return new THREE.MeshStandardMaterial({
      color: isRunway ? 0x767c80 : 0x565c62,
      map: texA,
      normalMap: texN,
      normalScale: new THREE.Vector2(1.5, 1.5),
      roughnessMap: texR,
      roughness: isRunway ? 0.78 : 0.62,
      metalness: 0.08,
      envMapIntensity: 0.7,
    });
  }

  cloneModel(key, tintHex = null) {
    const src = this.models[key];
    if (!src) {
      return new THREE.Mesh(
        new THREE.BoxGeometry(1, 1.8, 1),
        new THREE.MeshStandardMaterial({ color: tintHex || 0x778088 })
      );
    }
    const clone = src.clone(true);
    if (tintHex !== null) {
      const tint = new THREE.Color(tintHex);
      clone.traverse((o) => {
        if (o.isMesh && o.material) {
          o.material = o.material.clone();
          if (!o.material.name || !o.material.name.startsWith('Emit_')) {
            o.material.color.multiply(tint);
          }
        }
      });
    }
    return clone;
  }
}
