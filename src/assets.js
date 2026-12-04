import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export const ZOMBIE_TYPES = [
  'walker', 'sprinter', 'crawler', 'hazmat', 'riot', 'boomer',
  'spitter', 'leaper', 'ram', 'bomber', 'flyer', 'necro',
];

export const GIB_TYPES = ['gib_head', 'gib_torso', 'gib_limb', 'gore_gib'];

export const ENV_INST_KEYS = [
  'tree_pine_trunk', 'tree_pine_leaves',
  'tree_oak_trunk', 'tree_oak_leaves',
  'grass_tuft',
];

const HERO_MODELS = [
  'boss_butcher', 'boss_behemoth', 'boss_colossus',
  'tank_m1a2', 'flamer_tank', 'tesla_tank', 'apache_heli',
  'fighter_jet', 'kaiju_mech', 'cultivator',
  'car_wreck', 'city_building', 'fuel_tank',
];

const TEX_DEFS = [
  ['asphalt_albedo', true, true, 'png'],
  ['asphalt_normal', false, true, 'png'],
  ['asphalt_roughness', false, true, 'png'],
  ['concrete_albedo', true, true, 'png'],
  ['concrete_normal', false, true, 'png'],
  ['concrete_roughness', false, true, 'png'],
  ['steel_albedo', true, true, 'png'],
  ['steel_normal', false, true, 'png'],
  ['steel_roughness', false, true, 'png'],
  ['flesh_albedo', true, true, 'png'],
  ['flesh_normal', false, true, 'png'],
  ['flesh_roughness', false, true, 'png'],
  ['smoke_puff', true, false, 'png'],
  // V7 High-Res Realistic Fire, Blood, Alpha-Cutout Foliage, Furrowed Bark & Terrain Micro-Normal!
  ['fx_flame_sheet', true, false, 'png'],
  ['fx_blood_splash', true, false, 'png'],
  ['fx_blood_burst', true, false, 'png'],
  ['tex_pine_bough', true, false, 'png'],
  ['tex_oak_foliage', true, false, 'png'],
  ['tex_bark_albedo', true, true, 'jpg'],
  ['tex_bark_normal', false, true, 'jpg'],
  ['tex_terrain_detail_normal', false, true, 'jpg'],
];

export class AssetLibrary {
  constructor() {
    this.models = {};
    this.instGeos = {};
    this.tex = {};
    this.mats = {};
    this.zombieMats = {};
    this.bloodStampImgs = []; // Raw HTMLImageElement stamps for 2048px terrain Sea of Blood!
    this.zombieAnimUniforms = { uTime: { value: 0 } };
  }

  async loadAll(onProgress) {
    const texLoader = new THREE.TextureLoader();
    const gltfLoader = new GLTFLoader();

    const allTexDefs = [...TEX_DEFS];
    for (const zt of ZOMBIE_TYPES) {
      allTexDefs.push([`zb_${zt}_albedo`, true, false, 'jpg']);
      allTexDefs.push([`zb_${zt}_normal`, false, false, 'jpg']);
    }

    const instKeys = [
      ...ZOMBIE_TYPES.map((t) => ['z_' + t, 'z_' + t]),
      ...GIB_TYPES.map((g) => [g, g]),
      ...ENV_INST_KEYS.map((e) => [e, e]),
    ];
    const total = allTexDefs.length + HERO_MODELS.length + instKeys.length + 2;
    let done = 0;
    const step = () => { done++; if (onProgress) onProgress(done / total); };

    // 0. Load organic jagged terrain blood splatter stamp images for 2D canvas stamping
    await Promise.all([1, 2].map((idx) => new Promise((resolve) => {
      const img = new Image();
      img.onload = () => { this.bloodStampImgs.push(img); step(); resolve(); };
      img.onerror = () => { step(); resolve(); };
      img.src = `./textures/fx_blood_splat_${idx}.png`;
    })));

    // 1. Load PBR + Cycles-baked + V7 Realistic FX/Foliage textures
    await Promise.all(allTexDefs.map(([key, isSRGB, repeat, ext]) => new Promise((resolve) => {
      texLoader.load(`./textures/${key}.${ext}`, (t) => {
        t.colorSpace = isSRGB ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        // GLTF UVs use flipY = false for Cycles-baked UV atlases and glTF-exported tree cards!
        if (key.startsWith('zb_') || key === 'tex_pine_bough' || key === 'tex_oak_foliage') {
          t.flipY = false;
        }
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

    // 2. Load Hero Vehicles, Xianxia Cultivator, Bosses & Buildings
    await Promise.all(HERO_MODELS.map((key) => new Promise((resolve) => {
      gltfLoader.load(`./models/${key}.glb`, (gltf) => {
        this._enhanceGLTF(gltf.scene);
        this.models[key] = gltf.scene;
        step();
        resolve();
      }, undefined, () => { step(); resolve(); });
    })));

    // 3. Load Sculpted UV-mapped Instanced Geometries (12 zombies + 4 gibs + 4 alpha-card trees + grass)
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
        m.envMapIntensity = 0.82;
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
        } else if (name.startsWith('Baked_')) {
          m.envMapIntensity = 0.92;
          if (m.normalMap) m.normalScale = new THREE.Vector2(1.25, 1.25);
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
    const animUniforms = this.zombieAnimUniforms;

    // 1. 12 Cycles-Baked Sculpted PBR Zombie Materials + GPU Vertex-Shader Stride Animation
    for (const zt of ZOMBIE_TYPES) {
      const m = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: this.tex[`zb_${zt}_albedo`] || null,
        normalMap: this.tex[`zb_${zt}_normal`] || this.tex.flesh_normal,
        normalScale: new THREE.Vector2(1.35, 1.35),
        roughness: zt === 'riot' ? 0.42 : 0.64,
        metalness: zt === 'riot' ? 0.25 : 0.06,
        envMapIntensity: 0.78,
      });

      const isFlyer = zt === 'flyer';
      const isCrawler = zt === 'crawler';
      const spdMul = zt === 'sprinter' || zt === 'leaper' ? 12.5 : 8.5;
      m.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = animUniforms.uTime;
        shader.vertexShader = `uniform float uTime;\n` + shader.vertexShader;
        shader.vertexShader = shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          #ifdef USE_INSTANCING
            float zPh = instanceMatrix[3].x * 0.41 + instanceMatrix[3].z * 0.57;
            float cyc = uTime * ${spdMul.toFixed(1)} + zPh;
            ${isFlyer ? `
              float wingMask = smoothstep(0.22, 1.0, abs(transformed.x));
              transformed.y += sin(cyc * 1.35) * wingMask * 0.42;
            ` : isCrawler ? `
              float drag = sin(cyc * 0.85);
              transformed.z += drag * 0.10 * step(0.12, transformed.y);
              transformed.x += cos(cyc * 0.85) * 0.06;
            ` : `
              if (transformed.y < 0.86) {
                float legW = (0.86 - transformed.y);
                float sideSign = transformed.x < 0.0 ? 1.0 : -1.0;
                transformed.z += sin(cyc) * sideSign * legW * 0.34;
                transformed.y += max(0.0, cos(cyc) * sideSign) * legW * 0.10;
              } else {
                float upperW = transformed.y - 0.86;
                transformed.x += sin(cyc * 0.5) * upperW * 0.11;
                transformed.z += cos(cyc) * upperW * 0.06;
              }
            `}
          #endif`
        );
      };
      this.zombieMats[zt] = m;
    }

    this.mats.corpseBody = new THREE.MeshStandardMaterial({
      color: 0x7c2c30,
      map: this.tex.zb_walker_albedo || null,
      normalMap: this.tex.zb_walker_normal || this.tex.flesh_normal,
      normalScale: new THREE.Vector2(1.4, 1.4),
      roughness: 0.20,
      metalness: 0.08,
      envMapIntensity: 1.2,
    });

    this.mats.instancedGib = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      normalMap: this.tex.flesh_normal,
      normalScale: new THREE.Vector2(1.5, 1.5),
      roughness: 0.14,
      metalness: 0.08,
      envMapIntensity: 1.2,
    });

    // 2. AAA Furrowed Organic Bark & Alpha-Cutout Foliage Materials (with subtle wind sway!)
    if (this.tex.tex_bark_albedo) this.tex.tex_bark_albedo.repeat.set(2, 3);
    if (this.tex.tex_bark_normal) this.tex.tex_bark_normal.repeat.set(2, 3);
    this.mats.treeBark = new THREE.MeshStandardMaterial({
      color: 0xd8cfc4,
      map: this.tex.tex_bark_albedo || null,
      normalMap: this.tex.tex_bark_normal || null,
      normalScale: new THREE.Vector2(1.75, 1.75),
      roughness: 0.92,
      metalness: 0.02,
      envMapIntensity: 0.48,
    });

    const addWindSway = (mat) => {
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = animUniforms.uTime;
        shader.vertexShader = `uniform float uTime;\n` + shader.vertexShader;
        shader.vertexShader = shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          #ifdef USE_INSTANCING
            float wPh = instanceMatrix[3].x * 0.13 + instanceMatrix[3].z * 0.17;
            float sway = sin(uTime * 1.9 + wPh + transformed.y * 0.35) * max(0.0, transformed.y - 2.0) * 0.025;
            transformed.x += sway;
            transformed.z += sway * 0.6;
          #endif`
        );
      };
    };

    this.mats.pineLeaves = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.tex.tex_pine_bough || null,
      alphaTest: 0.34,
      side: THREE.DoubleSide,
      roughness: 0.78,
      metalness: 0.02,
      envMapIntensity: 0.55,
    });
    addWindSway(this.mats.pineLeaves);

    this.mats.oakLeaves = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.tex.tex_oak_foliage || null,
      alphaTest: 0.34,
      side: THREE.DoubleSide,
      roughness: 0.76,
      metalness: 0.02,
      envMapIntensity: 0.58,
    });
    addWindSway(this.mats.oakLeaves);

    this.mats.instancedNature = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.02,
      envMapIntensity: 0.55,
    });

    // 3. VOLUMETRIC ANIMATED GLSL WILDFIRE SHADER (Crossed Alpha Flame Cards — ZERO Cones!)
    this.mats.volumetricFire = new THREE.ShaderMaterial({
      uniforms: {
        uTime: animUniforms.uTime,
        uMap: { value: this.tex.fx_flame_sheet },
      },
      vertexShader: `
        uniform float uTime;
        varying vec2 vUv;
        varying float vPhase;
        void main() {
          vUv = uv;
          #ifdef USE_INSTANCING
            vPhase = instanceMatrix[3].x * 0.27 + instanceMatrix[3].z * 0.39;
            vec3 pos = position;
            // Realistic flickering wind-bend on upper flame tips!
            float bend = uv.y * uv.y;
            pos.x += sin(uTime * 8.5 + vPhase + uv.y * 5.0) * 0.45 * bend;
            pos.z += cos(uTime * 7.2 + vPhase * 1.3 + uv.y * 4.0) * 0.35 * bend;
            vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(pos, 1.0);
          #else
            vPhase = 0.0;
            vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          #endif
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform sampler2D uMap;
        varying vec2 vUv;
        varying float vPhase;
        void main() {
          // Animated turbulent flame UV licking upward!
          vec2 uv = vUv;
          float wave = sin(uv.y * 10.0 - uTime * 11.0 + vPhase) * 0.055 * uv.y;
          float wave2 = cos(uv.y * 17.0 - uTime * 16.0 + vPhase * 1.7) * 0.025 * uv.y;
          uv.x = clamp(uv.x + wave + wave2, 0.01, 0.99);
          vec4 tex = texture2D(uMap, uv);
          float flick = 0.84 + 0.26 * sin(uTime * 15.0 + vPhase * 3.1);
          if (tex.a < 0.06) discard;
          // Boost hot inner fire core subtly while keeping natural dark outer smoke tips
          gl_FragColor = vec4(tex.rgb * flick * 1.25, tex.a * 0.92);
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.NormalBlending,
    });

    // 4. REALISTIC TEXTURED ARTERIAL BLOOD STREAKS & VISCERAL BURST SPRITES (ZERO Red Marbles/Balloons!)
    this.mats.bloodStreak = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.tex.fx_blood_splash || null,
      transparent: true,
      alphaTest: 0.14,
      side: THREE.DoubleSide,
      roughness: 0.08,
      metalness: 0.10,
      envMapIntensity: 1.5,
      depthWrite: false,
    });

    this.mats.bloodBurst = new THREE.SpriteMaterial({
      map: this.tex.fx_blood_burst || this.tex.smoke_puff,
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    });

    this.mats.explosionFlame = new THREE.SpriteMaterial({
      map: this.tex.fx_flame_sheet || this.tex.smoke_puff,
      color: 0xffffff,
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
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

    this.mats.smokeDark = new THREE.SpriteMaterial({
      map: this.tex.smoke_puff,
      color: 0x26282a,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });

    this.mats.bloodMist = new THREE.SpriteMaterial({
      map: this.tex.fx_blood_burst || this.tex.smoke_puff,
      color: 0xaa080d,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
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
