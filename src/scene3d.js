/**
 * AMB · 01 — Real-Time Responsive 3D Motion Stage (Three.js + Meshopt GLB)
 * High-performance WebGL pipeline:
 *  - Meshopt + quantized GLB decoding
 *  - Shared PBR material pool + full disposal of unused GLTF/env resources
 *  - Zero per-frame heap allocations in the render loop
 *  - Frame-rate independent exponential damping (60Hz / 120Hz / 144Hz)
 *  - Automatic pause on hidden tab + adaptive DPR protection on weak GPUs
 *  - Shader pre-compilation before lifting preloader
 */
import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  Group,
  HemisphereLight,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PMREMGenerator,
  PointLight,
  Points,
  PointsMaterial,
  Quaternion,
  Scene,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { MeshoptDecoder } from '../vendor/meshopt_decoder.mjs';

// Desktop (landscape >= 1024px) asymmetric framing presets
const DESKTOP_PRESETS = {
  inicio: {
    pos: new Vector3(0.22, 0.038, 0.42),
    target: new Vector3(-0.048, -0.004, 0.025),
    fov: 31,
    explode: 0.0,
  },
  optica: {
    pos: new Vector3(0.088, 0.020, 0.255),
    target: new Vector3(0.006, 0.012, 0.090),
    fov: 25,
    explode: 0.0,
  },
  filamento: {
    pos: new Vector3(0.245, -0.008, 0.225),
    target: new Vector3(0.058, 0.005, 0.022),
    fov: 27,
    explode: 0.0,
  },
  implante: {
    pos: new Vector3(0.195, 0.056, 0.068),
    target: new Vector3(0.065, 0.045, 0.044),
    fov: 20,
    explode: 0.0,
  },
  arquitectura: {
    pos: new Vector3(0.285, 0.052, 0.265),
    target: new Vector3(0.072, 0.024, 0.012),
    fov: 29,
    explode: 1.0,
  },
  especificaciones: {
    pos: new Vector3(0.26, 0.045, 0.46),
    target: new Vector3(0.015, 0.008, 0.020),
    fov: 30,
    explode: 0.22,
  },
  adquirir: {
    pos: new Vector3(0.21, 0.032, 0.41),
    target: new Vector3(-0.052, -0.004, 0.025),
    fov: 30,
    explode: 0.0,
  },
};

// Portrait / Mobile / Tablet Portrait centered-top framing presets
const PORTRAIT_PRESETS = {
  inicio: {
    pos: new Vector3(0.21, 0.035, 0.43),
    target: new Vector3(0.022, -0.068, 0.025),
    fov: 38,
    explode: 0.0,
  },
  optica: {
    pos: new Vector3(0.10, 0.020, 0.265),
    target: new Vector3(0.034, -0.028, 0.088),
    fov: 32,
    explode: 0.0,
  },
  filamento: {
    pos: new Vector3(0.25, 0.005, 0.255),
    target: new Vector3(0.052, -0.045, 0.045),
    fov: 34,
    explode: 0.0,
  },
  implante: {
    pos: new Vector3(0.215, 0.052, 0.072),
    target: new Vector3(0.068, 0.014, 0.028),
    fov: 28,
    explode: 0.0,
  },
  arquitectura: {
    pos: new Vector3(0.295, 0.050, 0.305),
    target: new Vector3(0.045, -0.048, 0.045),
    fov: 36,
    explode: 1.0,
  },
  especificaciones: {
    pos: new Vector3(0.24, 0.040, 0.48),
    target: new Vector3(0.018, -0.020, 0.022),
    fov: 36,
    explode: 0.22,
  },
  adquirir: {
    pos: new Vector3(0.21, 0.035, 0.46),
    target: new Vector3(0.020, -0.075, 0.025),
    fov: 38,
    explode: 0.0,
  },
};

// Local +Y exploded-view offsets (meters)
const EXPLODE_SPEC = [
  ['Monocle_Lens_Glass', 0.022],
  ['Monocle_Bezel_Violet', 0.013],
  ['Monocle_Frame_Chrome', 0.005],
  ['Monocle_Trim_Violet', -0.004],
  ['Chip_AmbLogo_Navy_02002C', 0.016],
  ['Chip_AmbLogo_Green_00AA78', 0.016],
  ['Chip_Traces_Orange_FFB700', 0.0095],
  ['Chip_Traces_Cyan_00FDFF', 0.0095],
  ['Chip_Vias_Orange_FFB700', 0.0095],
  ['Chip_Vias_Cyan_00FDFF', 0.0095],
  ['Chip_Pins_TopBottom', 0.0055],
  ['Chip_Pins_LeftRight', 0.0055],
  ['Chip_Bezel_Chrome', 0.003],
];

const MATERIAL_PRESET_MAP = {
  chrome: 'inicio',
  violet: 'optica',
  amber: 'optica',
  orange: 'implante',
  cyan: 'implante',
};

const UP_Y = new Vector3(0, 1, 0);
const RIGHT_X = new Vector3(1, 0, 0);

// Convert 60fps lerp factor to frame-rate independent exponential smoothing
function damp(lambda, dt) {
  return 1 - Math.exp(-lambda * dt);
}

export class Scene3D {
  constructor(canvas, onLoaded, onProgress) {
    this.canvas = canvas;
    this.onLoaded = onLoaded;
    this.onProgress = onProgress;

    this.scene = new Scene();
    this.elapsed = 0;
    this._lastFrameTime = 0;
    this._rafId = 0;
    this._paused = false;
    this._disposed = false;

    this.viewportW = window.innerWidth;
    this.viewportH = Math.max(window.innerHeight, 1);
    this.layoutMode = this._computeLayoutMode(this.viewportW, this.viewportH);

    this.camera = new PerspectiveCamera(
      31,
      this.viewportW / this.viewportH,
      0.01,
      10
    );

    this.renderer = new WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      stencil: false,
      powerPreference: 'high-performance',
    });

    this._maxDpr = Math.min(window.devicePixelRatio || 1, 2);
    this._currentDpr = this._maxDpr;
    this._slowFrameAccum = 0;
    this._slowFrameCount = 0;

    this.renderer.setPixelRatio(this._currentDpr);
    this.renderer.setSize(this.viewportW, this.viewportH, false);
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.outputColorSpace = SRGBColorSpace;

    // Studio PMREM reflection environment — dispose temporary RoomEnvironment immediately
    const pmrem = new PMREMGenerator(this.renderer);
    const envScene = new RoomEnvironment();
    this.envRT = pmrem.fromScene(envScene, 0.04);
    this.envTex = this.envRT.texture;
    this.scene.environment = this.envTex;
    this.scene.environmentIntensity = 0.72;
    envScene.dispose();
    pmrem.dispose();

    this._setupLights();

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.enablePan = false;
    this.controls.minDistance = 0.11;
    this.controls.maxDistance = 0.72;
    this.controls.enabled = false;

    this.rootGroup = new Group();
    this.scene.add(this.rootGroup);

    this.parts = Object.create(null);
    this.headMeshes = [];
    this.headMaterial = null;
    this.orangeMaterial = null;
    this.cyanMaterial = null;
    this._sharedMaterials = [];
    this._explodeEntries = [];
    this.chipGeoCache = null;
    this.monocleGeoCache = null;

    this.currentPreset = 'inicio';
    this.targetPos = new Vector3();
    this.targetLook = new Vector3();
    this.currentLook = new Vector3();
    this.targetFov = 31;

    // Reusable scratch vectors (zero per-frame allocations)
    this._desiredPos = new Vector3();
    this._tmpDir = new Vector3();
    this._computedPos = new Vector3();
    this._computedTarget = new Vector3();

    this.pointer = { x: 0, y: 0, smoothX: 0, smoothY: 0 };
    this.freeMode = false;
    this.manualExplode = false;
    this.hardwareOnly = false;
    this.explodeAmount = 0.0;
    this.targetExplode = 0.0;
    this._lastAppliedExplode = -1;
    this._headSettled = true;
    this.pulseEnergy = 0.0;
    this.turntableMode = false;
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    this._applyResponsivePreset('inicio', true);
    this.camera.lookAt(this.currentLook);

    this._setupAmbientDust();
    this._tick = this._animate.bind(this);
    this._loadModel();
    this._bindEvents();
    this._startLoop();
  }

  _computeLayoutMode(w, h) {
    const aspect = w / Math.max(h, 1);
    if (w < 900 || aspect < 1.02) return 'portrait';
    if (w < 1200 || h < 760) return 'compact';
    return 'desktop';
  }

  _computeResponsivePreset(name) {
    const mode = this.layoutMode;
    const aspect = this.viewportW / this.viewportH;
    const pos = this._computedPos;
    const target = this._computedTarget;

    if (mode === 'portrait') {
      const base = PORTRAIT_PRESETS[name] || PORTRAIT_PRESETS.inicio;
      pos.copy(base.pos);
      target.copy(base.target);
      const narrowBoost = aspect < 0.62 ? (0.62 - aspect) * 28 : 0;
      const fov = base.fov + narrowBoost;

      if (name === 'implante' && this.chipGeoCache) {
        const { world, normal } = this.chipGeoCache;
        target.copy(world);
        target.y -= 0.022;
        pos.copy(target).addScaledVector(normal, 0.148);
        pos.y += 0.012;
        pos.z += 0.022;
      } else if (name === 'optica' && this.monocleGeoCache) {
        const { world, normal } = this.monocleGeoCache;
        target.copy(world);
        target.y -= 0.030;
        pos.copy(target).addScaledVector(normal, 0.195);
        pos.x += 0.025;
        pos.y += 0.010;
      }

      return { pos, target, fov, explode: base.explode || 0.0 };
    }

    const base = DESKTOP_PRESETS[name] || DESKTOP_PRESETS.inicio;
    pos.copy(base.pos);
    target.copy(base.target);
    let fov = base.fov;

    if (name === 'implante' && this.chipGeoCache) {
      const { world, normal, right } = this.chipGeoCache;
      target.copy(world).addScaledVector(right, -0.014);
      pos.copy(target).addScaledVector(normal, 0.132).addScaledVector(right, -0.016);
      pos.y += 0.008;
    } else if (name === 'optica' && this.monocleGeoCache) {
      const { world, normal, right } = this.monocleGeoCache;
      target.copy(world).addScaledVector(right, -0.022);
      pos.copy(target).addScaledVector(normal, 0.165).addScaledVector(right, 0.032);
      pos.y += 0.008;
    }

    if (mode === 'compact') {
      this._tmpDir.copy(pos).sub(target);
      pos.copy(target).addScaledVector(this._tmpDir, 1.09);
      fov += 2.0;
    }

    return { pos, target, fov, explode: base.explode || 0.0 };
  }

  _applyResponsivePreset(name, instant = false) {
    const p = this._computeResponsivePreset(name);
    this.targetPos.copy(p.pos);
    this.targetLook.copy(p.target);
    this.targetFov = p.fov;
    if (!this.manualExplode) {
      this.targetExplode = p.explode;
    }
    if (instant) {
      this.camera.position.copy(p.pos);
      this.currentLook.copy(p.target);
      this.camera.fov = p.fov;
      this.camera.updateProjectionMatrix();
    }
  }

  _setupLights() {
    // Dramatic chiaroscuro studio lighting sculpted for the realistic head & fitted monocle
    const key = new DirectionalLight(0xf6f8ff, 2.55);
    key.position.set(-0.55, 0.78, 0.72);
    this.scene.add(key);

    const rim = new DirectionalLight(0xd4ebff, 3.4);
    rim.position.set(0.88, 0.68, -0.62);
    this.scene.add(rim);

    const amberGraze = new PointLight(0xffd278, 0.55, 1.4);
    amberGraze.position.set(0.18, 0.06, 0.36);
    this.scene.add(amberGraze);

    const chipLight = new PointLight(0xeef8ff, 0.62, 0.75);
    chipLight.position.set(0.28, 0.14, 0.12);
    this.scene.add(chipLight);

    // Deep chiaroscuro shadow floor — velvet contrast on the dark side of the bust
    const hemi = new HemisphereLight(0xb8c2cc, 0x07080c, 0.22);
    this.scene.add(hemi);
  }

  _setupAmbientDust() {
    const count = 80;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const palette = [
      new Color('#C7CDD1'),
      new Color('#C7CDD1'),
      new Color('#FFDB80'),
      new Color('#00FDFF'),
      new Color('#FFB700'),
    ];

    for (let i = 0; i < count; i++) {
      const r = 0.24 + Math.random() * 0.42;
      const theta = Math.random() * Math.PI * 2;
      const y = (Math.random() - 0.5) * 0.45;
      const i3 = i * 3;
      positions[i3] = Math.cos(theta) * r;
      positions[i3 + 1] = y;
      positions[i3 + 2] = Math.sin(theta) * r;
      const col = palette[i % palette.length];
      colors[i3] = col.r;
      colors[i3 + 1] = col.g;
      colors[i3 + 2] = col.b;
    }

    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(positions, 3));
    geo.setAttribute('color', new BufferAttribute(colors, 3));
    const mat = new PointsMaterial({
      size: 0.0026,
      vertexColors: true,
      transparent: true,
      opacity: 0.4,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    this.dust = new Points(geo, mat);
    this.scene.add(this.dust);
  }

  _createMaterialPool() {
    const head = new MeshStandardMaterial({
      color: 0x1d1f24,
      metalness: 0.06,
      roughness: 0.48,
      envMapIntensity: 0.52,
      transparent: false,
      opacity: 1.0,
    });
    const chrome = new MeshPhysicalMaterial({
      color: 0xc7cdd1,
      metalness: 1.0,
      roughness: 0.055,
      clearcoat: 0.55,
      clearcoatRoughness: 0.05,
      envMapIntensity: 1.9,
    });
    const violet = new MeshPhysicalMaterial({
      color: 0x5a4a4f,
      metalness: 0.58,
      roughness: 0.26,
      clearcoat: 0.38,
      clearcoatRoughness: 0.14,
      envMapIntensity: 1.35,
    });
    const glass = new MeshPhysicalMaterial({
      color: 0xffd268,
      emissive: 0xb87d10,
      emissiveIntensity: 0.20,
      metalness: 0.04,
      roughness: 0.02,
      transparent: true,
      opacity: 0.36,
      clearcoat: 1.0,
      clearcoatRoughness: 0.015,
      reflectivity: 0.96,
      envMapIntensity: 2.35,
      depthWrite: false,
      side: DoubleSide,
    });
    const orange = new MeshStandardMaterial({
      color: 0xffb700,
      emissive: 0xffb700,
      emissiveIntensity: 2.2,
      metalness: 0.25,
      roughness: 0.2,
    });
    const cyan = new MeshStandardMaterial({
      color: 0x00fdff,
      emissive: 0x00fdff,
      emissiveIntensity: 2.0,
      metalness: 0.25,
      roughness: 0.2,
    });
    const navy = new MeshPhysicalMaterial({
      color: 0x02002c,
      metalness: 0.16,
      roughness: 0.16,
      clearcoat: 0.85,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.3,
    });
    const green = new MeshPhysicalMaterial({
      color: 0x00aa78,
      metalness: 0.1,
      roughness: 0.22,
      clearcoat: 0.55,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.15,
    });
    const substrate = new MeshStandardMaterial({
      color: 0x6d757b,
      metalness: 0.88,
      roughness: 0.28,
      envMapIntensity: 1.35,
    });
    const icBlock = new MeshStandardMaterial({
      color: 0x22262c,
      metalness: 0.78,
      roughness: 0.3,
      envMapIntensity: 1.0,
    });

    this.headMaterial = head;
    this.orangeMaterial = orange;
    this.cyanMaterial = cyan;
    this._sharedMaterials = [
      head, chrome, violet, glass, orange, cyan, navy, green, substrate, icBlock,
    ];
    return { head, chrome, violet, glass, orange, cyan, navy, green, substrate, icBlock };
  }

  _loadModel() {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);

    loader.load(
      './models/monocle_implant.glb?v=3',
      (gltf) => {
        if (this._disposed) return;
        const model = gltf.scene;
        this.rootGroup.add(model);

        const pool = this._createMaterialPool();
        const oldMaterials = new Set();

        model.traverse((obj) => {
          if (obj.name) this.parts[obj.name] = obj;
          if (!obj.isMesh) return;

          const prevMat = obj.material;
          const mName = prevMat?.name || '';
          let nextMat = null;

          if (obj.name.startsWith('Head_')) {
            nextMat = pool.head;
            this.headMeshes.push(obj);
          } else if (
            mName.includes('Chrome_C7CDD1') ||
            obj.name === 'Cable_Chrome' ||
            obj.name === 'Monocle_Frame_Chrome' ||
            obj.name === 'Chip_Bezel_Chrome' ||
            obj.name.includes('Chip_Pins')
          ) {
            nextMat = pool.chrome;
          } else if (
            mName.includes('Violet') ||
            obj.name.includes('Violet') ||
            obj.name.includes('Connector')
          ) {
            nextMat = pool.violet;
          } else if (mName.includes('Glass') || obj.name.includes('Lens')) {
            nextMat = pool.glass;
            obj.renderOrder = 2;
          } else if (mName.includes('Orange') || obj.name.includes('Orange')) {
            nextMat = pool.orange;
          } else if (mName.includes('Cyan') || obj.name.includes('Cyan')) {
            nextMat = pool.cyan;
          } else if (mName.includes('Navy') || obj.name.includes('Navy')) {
            nextMat = pool.navy;
          } else if (mName.includes('Green') || obj.name.includes('Green')) {
            nextMat = pool.green;
          } else if (obj.name.includes('Substrate')) {
            nextMat = pool.substrate;
          } else if (obj.name.includes('IC_Block')) {
            nextMat = pool.icBlock;
          }

          if (nextMat) {
            if (prevMat) oldMaterials.add(prevMat);
            obj.material = nextMat;
          }
        });

        // Dispose replaced GLTF materials immediately
        for (const m of oldMaterials) m.dispose();

        // Pre-build flat array for zero-allocation exploded offsets
        this._explodeEntries.length = 0;
        for (let i = 0; i < EXPLODE_SPEC.length; i++) {
          const [name, offsetY] = EXPLODE_SPEC[i];
          const obj = this.parts[name];
          if (obj) {
            this._explodeEntries.push({
              obj,
              restY: obj.position.y,
              offsetY,
            });
          }
        }

        // Cache exact world anchors & local +Y outward normals for macro views
        const q = new Quaternion();
        if (this.parts.MiniChip_Root) {
          this.parts.MiniChip_Root.updateWorldMatrix(true, false);
          const world = new Vector3();
          this.parts.MiniChip_Root.getWorldPosition(world);
          this.parts.MiniChip_Root.getWorldQuaternion(q);
          this.chipGeoCache = {
            world,
            normal: UP_Y.clone().applyQuaternion(q).normalize(),
            right: RIGHT_X.clone().applyQuaternion(q).normalize(),
          };
        }
        if (this.parts.Monocle_Root) {
          this.parts.Monocle_Root.updateWorldMatrix(true, false);
          const world = new Vector3();
          this.parts.Monocle_Root.getWorldPosition(world);
          this.parts.Monocle_Root.getWorldQuaternion(q);
          this.monocleGeoCache = {
            world,
            normal: UP_Y.clone().applyQuaternion(q).normalize(),
            right: RIGHT_X.clone().applyQuaternion(q).normalize(),
          };
        }

        this._applyResponsivePreset(this.currentPreset, true);
        this.camera.lookAt(this.currentLook);

        // Pre-compile all GPU shader programs while preloader curtain is still up
        this.renderer.compile(this.scene, this.camera);
        this.renderer.render(this.scene, this.camera);

        if (this.onLoaded) this.onLoaded();
      },
      (xhr) => {
        if (this.onProgress && xhr.lengthComputable && xhr.total > 0) {
          this.onProgress(xhr.loaded / xhr.total);
        }
      },
      (err) => {
        console.error('Error loading GLB:', err);
        if (this.onLoaded) this.onLoaded(err);
      }
    );
  }

  setPreset(name) {
    this.currentPreset = name;
    this.turntableMode = name === 'adquirir';
    if (!this.freeMode) {
      this._applyResponsivePreset(name, false);
    } else if (!this.manualExplode) {
      this.targetExplode = this._computeResponsivePreset(name).explode;
    }
  }

  setFreeMode(enabled) {
    this.freeMode = enabled;
    this.controls.enabled = enabled;
    this.canvas.style.pointerEvents = enabled ? 'auto' : 'none';
    if (enabled) {
      this.controls.target.set(0.025, 0.015, 0.032);
      this.controls.update();
    } else {
      this._applyResponsivePreset(this.currentPreset, false);
    }
  }

  setExplode(enabled) {
    this.manualExplode = enabled;
    this.targetExplode = enabled
      ? 1.0
      : this._computeResponsivePreset(this.currentPreset).explode;
  }

  setHardwareOnly(enabled) {
    if (this.hardwareOnly !== enabled) {
      this.hardwareOnly = enabled;
      this._headSettled = false;
    }
  }

  triggerNeuralPulse() {
    this.pulseEnergy = 1.0;
  }

  spotlightMaterial(key) {
    const targetPreset = MATERIAL_PRESET_MAP[key];
    if (!this.freeMode && targetPreset) {
      this.setPreset(targetPreset);
    }
    if (key === 'orange' || key === 'cyan') {
      this.triggerNeuralPulse();
    }
  }

  _applyExplodedOffsets(t) {
    const e = t * t * (3 - 2 * t);
    const list = this._explodeEntries;
    for (let i = 0, len = list.length; i < len; i++) {
      const item = list[i];
      item.obj.position.y = item.restY + item.offsetY * e;
    }
    this._lastAppliedExplode = t;
  }

  _bindEvents() {
    let resizeRaf = 0;
    this._onResize = () => {
      if (resizeRaf) return;
      resizeRaf = requestAnimationFrame(() => {
        resizeRaf = 0;
        this.viewportW = window.innerWidth;
        this.viewportH = Math.max(window.innerHeight, 1);
        this.layoutMode = this._computeLayoutMode(this.viewportW, this.viewportH);
        this._maxDpr = Math.min(window.devicePixelRatio || 1, 2);
        if (this._currentDpr > this._maxDpr) {
          this._currentDpr = this._maxDpr;
          this.renderer.setPixelRatio(this._currentDpr);
        }
        this.camera.aspect = this.viewportW / this.viewportH;
        this.renderer.setSize(this.viewportW, this.viewportH, false);
        if (!this.freeMode) {
          this._applyResponsivePreset(this.currentPreset, false);
        }
        this.camera.updateProjectionMatrix();
      });
    };

    this._onPointerMove = (ev) => {
      if (ev.pointerType !== 'mouse') return;
      this.pointer.x = (ev.clientX / this.viewportW - 0.5) * 2;
      this.pointer.y = (ev.clientY / this.viewportH - 0.5) * 2;
    };

    this._onVisibility = () => {
      if (document.hidden) {
        this._stopLoop();
      } else {
        this._startLoop();
      }
    };

    window.addEventListener('resize', this._onResize, { passive: true });
    window.addEventListener('pointermove', this._onPointerMove, { passive: true });
    document.addEventListener('visibilitychange', this._onVisibility);
  }

  _startLoop() {
    if (this._disposed || this._rafId) return;
    this._paused = false;
    this._lastFrameTime = performance.now();
    this._rafId = requestAnimationFrame(this._tick);
  }

  _stopLoop() {
    this._paused = true;
    if (this._rafId) {
      cancelAnimationFrame(this._rafId);
      this._rafId = 0;
    }
  }

  _animate(now) {
    if (this._paused || this._disposed) return;
    this._rafId = requestAnimationFrame(this._tick);

    const rawMs = now - this._lastFrameTime;
    this._lastFrameTime = now;
    const dt = Math.min(Math.max(rawMs * 0.001, 0.001), 0.05);
    this.elapsed += dt;
    const elapsed = this.elapsed;

    // Adaptive DPR safeguard: only triggers on sustained slow GPUs (>28ms avg over 45 frames)
    if (this._currentDpr > 1.25 && rawMs < 120) {
      this._slowFrameAccum += rawMs;
      this._slowFrameCount++;
      if (this._slowFrameCount === 45) {
        if (this._slowFrameAccum / 45 > 28) {
          this._currentDpr = Math.max(1.25, this._currentDpr - 0.25);
          this.renderer.setPixelRatio(this._currentDpr);
        }
        this._slowFrameAccum = 0;
        this._slowFrameCount = 0;
      }
    }

    const dPtr = damp(3.7, dt);
    this.pointer.smoothX += (this.pointer.x - this.pointer.smoothX) * dPtr;
    this.pointer.smoothY += (this.pointer.y - this.pointer.smoothY) * dPtr;

    if (!this.freeMode) {
      const parallaxScale = this.layoutMode === 'portrait' ? 0.35 : 1.0;
      const motionScale = this.reducedMotion ? 0.25 : 1.0;
      const dRot = damp(3.1, dt);
      const dCam = damp(3.7, dt);
      const dLook = damp(4.35, dt);

      this.rootGroup.position.y = Math.sin(elapsed * 1.15) * 0.0020 * motionScale;
      const targetRotY = this.turntableMode
        ? Math.sin(elapsed * 0.45) * 0.30 * motionScale
        : this.pointer.smoothX * 0.07 * parallaxScale * motionScale;
      const targetRotX = this.pointer.smoothY * 0.035 * parallaxScale * motionScale;

      this.rootGroup.rotation.y += (targetRotY - this.rootGroup.rotation.y) * dRot;
      this.rootGroup.rotation.x += (targetRotX - this.rootGroup.rotation.x) * dRot;

      this._desiredPos.set(
        this.targetPos.x + this.pointer.smoothX * 0.010 * parallaxScale * motionScale,
        this.targetPos.y - this.pointer.smoothY * 0.007 * parallaxScale * motionScale,
        this.targetPos.z
      );
      this.camera.position.lerp(this._desiredPos, dCam);
      this.currentLook.lerp(this.targetLook, dLook);
      this.camera.lookAt(this.currentLook);

      if (Math.abs(this.camera.fov - this.targetFov) > 0.02) {
        this.camera.fov += (this.targetFov - this.camera.fov) * dLook;
        this.camera.updateProjectionMatrix();
      }
    } else {
      const dReset = damp(5.0, dt);
      this.rootGroup.rotation.y += (0 - this.rootGroup.rotation.y) * dReset;
      this.rootGroup.rotation.x += (0 - this.rootGroup.rotation.x) * dReset;
      this.rootGroup.position.y += (0 - this.rootGroup.position.y) * dReset;
      this.controls.update();
    }

    // Exploded view animation — skip work completely once settled
    const expDiff = this.targetExplode - this.explodeAmount;
    if (Math.abs(expDiff) > 0.0005) {
      this.explodeAmount += expDiff * damp(5.0, dt);
      this._applyExplodedOffsets(this.explodeAmount);
    } else if (this._lastAppliedExplode !== this.targetExplode) {
      this.explodeAmount = this.targetExplode;
      this._applyExplodedOffsets(this.explodeAmount);
    }

    // Hardware-only head fade — shared single material, skipped once settled
    if (!this._headSettled && this.headMaterial) {
      const targetOp = this.hardwareOnly ? 0.0 : 1.0;
      const cur = this.headMaterial.opacity;
      let next = cur + (targetOp - cur) * damp(6.3, dt);
      if (Math.abs(targetOp - next) < 0.004) {
        next = targetOp;
        this._headSettled = true;
      }
      this.headMaterial.opacity = next;
      const needTransp = next < 0.99;
      if (this.headMaterial.transparent !== needTransp) {
        this.headMaterial.transparent = needTransp;
        this.headMaterial.needsUpdate = true;
      }
      const vis = next > 0.02;
      for (let i = 0; i < this.headMeshes.length; i++) {
        this.headMeshes[i].visible = vis;
      }
    }

    // Dual neural bus emissive pulse (2 shared materials directly)
    if (this.pulseEnergy > 0) {
      this.pulseEnergy = Math.max(0, this.pulseEnergy - dt * 1.15);
    }
    if (this.orangeMaterial) {
      this.orangeMaterial.emissiveIntensity =
        1.95 + Math.sin(elapsed * 2.6) * 0.45 + this.pulseEnergy * 4.5;
    }
    if (this.cyanMaterial) {
      this.cyanMaterial.emissiveIntensity =
        1.85 + Math.sin(elapsed * 2.6 + Math.PI * 0.7) * 0.45 + this.pulseEnergy * 4.8;
    }

    if (this.dust && !this.reducedMotion) {
      this.dust.rotation.y = elapsed * 0.028;
      this.dust.rotation.x = Math.sin(elapsed * 0.15) * 0.04;
    }

    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this._disposed = true;
    this._stopLoop();
    window.removeEventListener('resize', this._onResize);
    window.removeEventListener('pointermove', this._onPointerMove);
    document.removeEventListener('visibilitychange', this._onVisibility);
    this.controls.dispose();
    if (this.dust) {
      this.dust.geometry.dispose();
      this.dust.material.dispose();
    }
    this.rootGroup.traverse((o) => {
      if (o.isMesh && o.geometry) o.geometry.dispose();
    });
    for (const m of this._sharedMaterials) m.dispose();
    if (this.envRT) this.envRT.dispose();
    this.renderer.dispose();
  }
}
