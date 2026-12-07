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

    // 3. REALISTIC ADVANCING WILDFIRE-FRONT FLAME SHADER (Cylindrical Billboard + High-Freq Turbulent Licks + Additive Glow!)
    // Zero blocky cubes, zero flat '*' cross-seams, zero muddy grey jelly — crisp low-hugging brushfire flames!
    this.fireUniforms = {
      uTime: animUniforms.uTime,
      uWind: { value: new THREE.Vector2(0.5, 0.3) },
    };
    this.mats.volumetricFire = new THREE.ShaderMaterial({
      uniforms: this.fireUniforms,
      vertexShader: `
        uniform float uTime;
        uniform vec2 uWind;
        varying vec2 vUv;
        varying float vSeed;
        void main() {
          vUv = uv;
          #ifdef USE_INSTANCING
            mat4 wm = modelMatrix * instanceMatrix;
          #else
            mat4 wm = modelMatrix;
          #endif
          vec3 center = wm[3].xyz;
          float sx = length(wm[0].xyz);
          float sy = length(wm[1].xyz);
          vSeed = fract(sin(dot(center.xz, vec2(12.9898, 78.233))) * 43758.5453) * 100.0;

          // Cylindrical billboard facing camera horizontally so flames look full & natural at 45-deg 2.5D & 360-deg orbit!
          vec3 toCam = cameraPosition - center;
          vec3 fwdXZ = normalize(vec3(toCam.x, 0.0, toCam.z) + vec3(1e-5, 0.0, 0.0));
          vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), fwdXZ));
          vec3 up = vec3(0.0, 1.0, 0.0);

          // Tilt slightly toward camera pitch so overhead 2.5D view sees full flame height without foreshortening
          vec3 camUp = normalize(mix(up, normalize(cross(fwdXZ, right)), 0.25));

          // Wind lean & organic upper tip flutter
          float h = position.y; // 0..1
          vec3 windLean = vec3(uWind.x, 0.0, uWind.y) * (h * h) * (sy * 0.24);
          float flutter = sin(uTime * 11.0 + vSeed + h * 5.0) * 0.14 * h * sx;

          vec3 worldPos = center
            + right * (position.x * sx + flutter)
            + camUp * (h * sy)
            + windLean;
          gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
        }
      `,
      fragmentShader: `
        precision highp float;
        uniform float uTime;
        varying vec2 vUv;
        varying float vSeed;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }
        float noise2(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
            mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }
        float fbm(vec2 p) {
          float v = 0.0, a = 0.52;
          for (int i = 0; i < 5; i++) {
            v += a * noise2(p);
            p = p * 2.08 + vec2(7.3, 13.7);
            a *= 0.48;
          }
          return v;
        }

        void main() {
          vec2 uv = vUv;
          float x = (uv.x - 0.5) * 2.0; // -1..1
          float y = uv.y;               // 0..1

          // Rising domain-warped turbulent fire tongues!
          float t = uTime * 3.1 + vSeed;
          float n1 = fbm(vec2(x * 2.6 + vSeed * 0.3, y * 2.8 - t));
          float n2 = fbm(vec2(x * 5.2 - n1 * 1.4, y * 5.4 - t * 1.65));

          // Multi-tongue jagged brushfire silhouette: wide grounded ember base -> sharp flickering licking tips
          float xWarp = x + (n1 - 0.5) * (0.45 + y * 0.72) + (n2 - 0.5) * 0.25;
          float taper = mix(0.88, 0.16, pow(y, 0.82));
          float shape = 1.0 - smoothstep(taper * 0.18, taper, abs(xWarp));

          // Vertical energy decay + sharp flickering tip breakup
          float baseIn = smoothstep(0.0, 0.10, y);
          float tipOut = smoothstep(1.0, 0.18, y + (n2 - 0.48) * 0.55);
          float intensity = shape * baseIn * tipOut * (0.65 + n2 * 0.75);
          intensity = smoothstep(0.14, 0.92, intensity);
          if (intensity < 0.02) discard;

          // Authentic blackbody fire gradient: crimson tip -> vivid orange body -> golden yellow -> hot white-gold base
          float core = clamp(intensity * (1.28 - y * 0.78), 0.0, 1.0);
          vec3 col = mix(vec3(0.75, 0.08, 0.005), vec3(1.0, 0.36, 0.02), smoothstep(0.05, 0.42, core));
          col = mix(col, vec3(1.0, 0.82, 0.26), smoothstep(0.42, 0.78, core));
          col = mix(col, vec3(1.0, 0.97, 0.80), smoothstep(0.78, 0.98, core));

          // Subtle edge fade at bottom so flames kiss charred ground seamlessly
          float alpha = intensity * (0.88 - y * 0.28);
          gl_FragColor = vec4(col * alpha * 1.15, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });

    // 3A. Glowing Rising Wildfire Ember Sparks!
    this.mats.emberSpark = new THREE.MeshBasicMaterial({
      color: 0xffaa33,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    // 3B. TRUE 3D RAY-MARCHED VOLUMETRIC EXPLOSION FIREBALL -> CHURNING SMOKE CLOUD!
    this.createBlastMaterial = (tintHex = 0xffffff) => new THREE.ShaderMaterial({
      uniforms: {
        uTime: animUniforms.uTime,
        uProg: { value: 0.0 },
        uTint: { value: new THREE.Color(tintHex) },
        uSeed: { value: Math.random() * 50.0 },
      },
      vertexShader: `
        varying vec3 vLocalPos;
        varying vec3 vLocalCam;
        void main() {
          vec3 col0 = modelMatrix[0].xyz;
          vec3 col1 = modelMatrix[1].xyz;
          vec3 col2 = modelMatrix[2].xyz;
          float sx = max(0.0001, length(col0));
          float sy = max(0.0001, length(col1));
          float sz = max(0.0001, length(col2));
          vec3 dCam = cameraPosition - modelMatrix[3].xyz;
          vLocalCam = vec3(dot(dCam, col0 / sx) / sx, dot(dCam, col1 / sy) / sy, dot(dCam, col2 / sz) / sz);
          vLocalPos = position;
          gl_Position = projectionMatrix * viewMatrix * (modelMatrix * vec4(position, 1.0));
        }
      `,
      fragmentShader: `
        precision highp float;
        uniform float uTime;
        uniform float uProg;
        uniform vec3 uTint;
        uniform float uSeed;
        varying vec3 vLocalPos;
        varying vec3 vLocalCam;

        float hash31(vec3 p) {
          p = fract(p * 0.1031);
          p += dot(p, p.yzx + 33.33);
          return fract((p.x + p.y) * p.z);
        }
        float noise3(vec3 x) {
          vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(mix(hash31(i+vec3(0,0,0)), hash31(i+vec3(1,0,0)), f.x),
                mix(hash31(i+vec3(0,1,0)), hash31(i+vec3(1,1,0)), f.x), f.y),
            mix(mix(hash31(i+vec3(0,0,1)), hash31(i+vec3(1,0,1)), f.x),
                mix(hash31(i+vec3(0,1,1)), hash31(i+vec3(1,1,1)), f.x), f.y), f.z);
        }
        float fbm(vec3 p) {
          return 0.55 * noise3(p) + 0.30 * noise3(p * 2.1 + 7.3) + 0.15 * noise3(p * 4.3 + 19.1);
        }
        void main() {
          vec3 ro = vLocalCam;
          vec3 rd = normalize(vLocalPos - vLocalCam);
          // Ray-sphere intersection (radius 1.0)
          float b = dot(ro, rd);
          float c = dot(ro, ro) - 1.0;
          float disc = b * b - c;
          if (disc < 0.0) discard;
          float s = sqrt(disc);
          float t0 = max(0.0, -b - s);
          float t1 = -b + s;
          if (t0 >= t1) discard;

          const int STEPS = 10;
          float dt = (t1 - t0) / float(STEPS);
          float dither = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
          float t = t0 + dt * dither;
          vec3 accCol = vec3(0.0);
          float accA = 0.0;
          float fade = 1.0 - smoothstep(0.55, 1.0, uProg);

          for (int i = 0; i < STEPS; i++) {
            vec3 p = ro + rd * t;
            float r = length(p);
            float n = fbm(p * 2.7 - vec3(0.0, uProg * 2.4, 0.0) + vec3(uSeed));
            float edge = 1.0 - smoothstep(0.32, 0.98, r + (n - 0.5) * 0.45);
            float dens = edge * fade * 0.72;
            if (dens > 0.02) {
              // Early stage: white-orange incandescent fireball -> Late stage: glowing fissures inside dark explosion smoke!
              float heat = clamp((1.0 - uProg * 1.15) * (1.25 - r * 0.65) + (n - 0.45) * 0.5, 0.0, 1.0);
              vec3 fireC = mix(vec3(0.95, 0.28, 0.02), vec3(1.0, 0.94, 0.68), smoothstep(0.3, 0.85, heat)) * uTint * 1.5;
              vec3 smokeC = vec3(0.12, 0.11, 0.11);
              vec3 col = mix(smokeC, fireC, smoothstep(0.18, 0.62, heat));
              float a = clamp(dens * dt * 2.8, 0.0, 0.9);
              accCol += (1.0 - accA) * col * a;
              accA += (1.0 - accA) * a;
              if (accA > 0.94) break;
            }
            t += dt;
          }
          if (accA < 0.02) discard;
          gl_FragColor = vec4(accCol, accA);
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.BackSide,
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
