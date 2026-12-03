import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const MODEL_KEYS = [
  'zombie_walker', 'zombie_boomer', 'zombie_leaper', 'zombie_ram',
  'zombie_bomber', 'zombie_flyer', 'zombie_boss', 'gore_gib',
  'tank_m1a2', 'fighter_jet', 'kaiju_mech',
  'wall_barricade', 'trap_launchpad',
  'trap_grinder_base', 'trap_grinder_drum',
  'turret_gatling_base', 'turret_gatling_head', 'tower_tesla',
  'car_wreck', 'city_building', 'fuel_tank', 'bridge_tower', 'airport_tower',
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
  ['decal_blood_albedo', true, false],
  ['decal_blood_normal', false, false],
  ['decal_blood_orm', false, false],
  ['decal_crater_albedo', true, false],
  ['decal_crater_normal', false, false],
  ['decal_crater_emission', true, false],
  ['decal_acid_albedo', true, false],
  ['decal_acid_emission', true, false],
];

export class AssetLibrary {
  constructor() {
    this.models = {};
    this.tex = {};
    this.mats = {};
    this.oceanUniforms = { uTime: { value: 0 } };
  }

  async loadAll(onProgress) {
    const texLoader = new THREE.TextureLoader();
    const gltfLoader = new GLTFLoader();
    const total = TEX_DEFS.length + MODEL_KEYS.length;
    let done = 0;
    const step = () => { done++; if (onProgress) onProgress(done / total); };

    // 1. Load 20 PBR & Decal PNG textures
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

    // 2. Load 23 Blender 4.0 PBR .glb models
    await Promise.all(MODEL_KEYS.map((key) => new Promise((resolve) => {
      gltfLoader.load(`./models/${key}.glb`, (gltf) => {
        const root = gltf.scene;
        this._enhanceGLTF(root);
        this.models[key] = root;
        step();
        resolve();
      }, undefined, () => { step(); resolve(); });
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
        m.envMapIntensity = 1.2;
        const name = m.name || '';
        if (name.startsWith('Flesh_')) {
          if (this.tex.flesh_normal) {
            m.normalMap = this.tex.flesh_normal;
            m.normalScale = new THREE.Vector2(1.15, 1.15);
          }
          if (this.tex.flesh_roughness) m.roughnessMap = this.tex.flesh_roughness;
        } else if (name.startsWith('Steel_')) {
          if (this.tex.steel_normal) {
            m.normalMap = this.tex.steel_normal;
            m.normalScale = new THREE.Vector2(0.85, 0.85);
          }
          if (this.tex.steel_roughness) m.roughnessMap = this.tex.steel_roughness;
          m.envMapIntensity = 1.45;
        } else if (name.startsWith('Concrete_')) {
          if (this.tex.concrete_normal) {
            m.normalMap = this.tex.concrete_normal;
            m.normalScale = new THREE.Vector2(1.1, 1.1);
          }
          if (this.tex.concrete_roughness) m.roughnessMap = this.tex.concrete_roughness;
        }
        m.needsUpdate = true;
      }
    });
  }

  _buildSharedMaterials() {
    this.mats.bloodDecal = new THREE.MeshStandardMaterial({
      map: this.tex.decal_blood_albedo,
      normalMap: this.tex.decal_blood_normal,
      normalScale: new THREE.Vector2(1.4, 1.4),
      roughness: 0.14,
      metalness: 0.08,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      envMapIntensity: 1.6,
    });

    this.mats.craterDecal = new THREE.MeshStandardMaterial({
      map: this.tex.decal_crater_albedo,
      normalMap: this.tex.decal_crater_normal,
      normalScale: new THREE.Vector2(1.8, 1.8),
      emissive: new THREE.Color(1.0, 0.45, 0.12),
      emissiveMap: this.tex.decal_crater_emission,
      emissiveIntensity: 2.2,
      roughness: 0.88,
      metalness: 0.05,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });

    this.mats.acidDecal = new THREE.MeshStandardMaterial({
      map: this.tex.decal_acid_albedo,
      emissive: new THREE.Color(0.35, 1.0, 0.2),
      emissiveMap: this.tex.decal_acid_emission,
      emissiveIntensity: 2.0,
      roughness: 0.18,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    });

    this.mats.concrete = new THREE.MeshStandardMaterial({
      color: 0x697480,
      map: this.tex.concrete_albedo,
      normalMap: this.tex.concrete_normal,
      roughnessMap: this.tex.concrete_roughness,
      roughness: 0.86,
      metalness: 0.1,
    });

    this.mats.steel = new THREE.MeshStandardMaterial({
      color: 0x5c6a78,
      map: this.tex.steel_albedo,
      normalMap: this.tex.steel_normal,
      roughnessMap: this.tex.steel_roughness,
      roughness: 0.34,
      metalness: 0.84,
      envMapIntensity: 1.4,
    });

    // Animated realistic sunset ocean shader for Bay Suspension Bridge
    this.mats.ocean = new THREE.ShaderMaterial({
      uniforms: this.oceanUniforms,
      vertexShader: `
        uniform float uTime;
        varying vec3 vWP;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          float w = sin(wp.x * 0.11 + uTime * 1.4) * 0.55 + cos(wp.z * 0.15 - uTime * 1.1) * 0.45;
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
          vec2 p = vWP.xz * 0.14;
          float n1 = noise(p + vec2(uTime * 0.4, uTime * 0.3));
          float n2 = noise(p * 2.5 - vec2(uTime * 0.6, -uTime * 0.4));
          vec3 N = normalize(vec3((n1 - 0.5) * 0.6 + (n2 - 0.5) * 0.3, 1.0, (n2 - 0.5) * 0.6));
          vec3 V = normalize(cameraPosition - vWP);
          vec3 L = normalize(vec3(-0.52, 0.45, 0.36));
          vec3 R = reflect(-V, N);
          float fres = pow(1.0 - max(dot(N, V), 0.0), 4.0);
          float sun = pow(max(dot(R, L), 0.0), 48.0);
          vec3 col = mix(vec3(0.02, 0.07, 0.13), vec3(0.08, 0.22, 0.32), fres);
          col += vec3(1.2, 0.72, 0.38) * sun * 1.2 + vec3(0.75, 0.85, 0.92) * smoothstep(0.68, 0.92, n1 * 0.6 + n2 * 0.4) * 0.28;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
  }

  makeRoadMaterial(isRunway) {
    const texA = this.tex.asphalt_albedo ? this.tex.asphalt_albedo.clone() : null;
    const texN = this.tex.asphalt_normal ? this.tex.asphalt_normal.clone() : null;
    const texR = this.tex.asphalt_roughness ? this.tex.asphalt_roughness.clone() : null;
    for (const t of [texA, texN, texR]) {
      if (!t) continue;
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(isRunway ? 14 : 12, 24);
      t.needsUpdate = true;
    }
    return new THREE.MeshStandardMaterial({
      color: isRunway ? 0x626b74 : 0x3b424c,
      map: texA,
      normalMap: texN,
      normalScale: new THREE.Vector2(1.3, 1.3),
      roughnessMap: texR,
      roughness: isRunway ? 0.68 : 0.42,
      metalness: 0.14,
      envMapIntensity: 1.35,
    });
  }

  cloneModel(key, tintHex = null) {
    const src = this.models[key];
    if (!src) {
      return new THREE.Mesh(
        new THREE.BoxGeometry(1, 1.8, 1),
        new THREE.MeshStandardMaterial({ color: tintHex || 0x8899aa })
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
