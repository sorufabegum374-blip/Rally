import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  ActiveEventState,
  ActivityResultToast,
  CameraMode,
  CAR_PAINTS,
  CAR_SPECS,
  CarId,
  CarPaintSwatch,
  CarSpec,
  DiscoveryToast,
  GRAPHICS_PRESETS,
  GraphicsPreset,
  HudSnapshot,
  RegionConfig,
  RegionId,
  TimePreset,
  WeatherType,
} from './types';
import { REGIONS } from './regions';
import { createWorldTerrainSystem, WorldTerrainSystem } from './terrain';
import { createSkySystem, createWaterSystem, createWeatherParticles, SkySystem, WaterSystem, WeatherParticles } from './atmosphere';
import { createHeroCar, HeroCarRig } from './vehicle';
import { createMuscleCoupe, createRallySuv, loadCustomGlbCar } from './garageCars';
import { ActivitySystem, createActivitySystem } from './activities';
import { buildRegionalWorld, BuiltWorld } from './worldBuilder';
import { createInitialVehicleState, DrivingInput, stepVehiclePhysics, VehicleState } from './physics';
import { ProceduralAudioEngine } from './audio';
import { createMistCloudTexture } from './textures';

// Module-scope scratch math objects (zero GC in the animation loop)
const _camDesired = new THREE.Vector3();
const _camLook = new THREE.Vector3();
const _sunColor = new THREE.Color();
const _fogColor = new THREE.Color();
const _fogDay = new THREE.Color();
const _fogGold = new THREE.Color();
const _fogNight = new THREE.Color();
const _playerVec = new THREE.Vector3();
const _skidDummy = new THREE.Object3D();

const DISCOVERY_STORAGE_KEY = 'earth_horizon_discovered_v1';

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onDiscovery: (toast: DiscoveryToast) => void;
  onDiscoveredIdsChange: (ids: string[]) => void;
  onActivityResult?: (toast: ActivityResultToast) => void;
  onContextLost?: () => void;
}

export class EarthHorizonEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private fxaaPass: ShaderPass | null = null;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private pmrem: THREE.PMREMGenerator;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private isSoftwareGl: boolean;
  private maxAnisotropy: number;

  private hemiLight: THREE.HemisphereLight;
  private sunLight: THREE.DirectionalLight;

  private region: RegionConfig;
  private terrainSys: WorldTerrainSystem;
  private skySys: SkySystem;
  private waterSys: WaterSystem;
  private weatherSys: WeatherParticles;
  private builtWorld: BuiltWorld;
  private activitySys: ActivitySystem;
  private carRig: HeroCarRig;
  private vehicleState: VehicleState;
  private audio = new ProceduralAudioEngine();

  private currentPaint: CarPaintSwatch = CAR_PAINTS[0];
  private activeCarSpec: CarSpec = CAR_SPECS[0];
  private activeCarId: CarId = 'gt_apex';
  private graphicsPreset: GraphicsPreset = 'high';
  private cameraMode: CameraMode = 'chase';
  private weather: WeatherType;
  private timeOfDay: number;
  private autoTimeCycle = false;
  private isStarted = false;
  private isPaused = false;
  private discoveredIds: Set<string>;
  private activeEvent: ActiveEventState | null = null;
  private totalStars = 0;
  private credits = 0;

  private keysHeld = new Set<string>();
  private touchInput: Partial<DrivingInput> = {};

  private dustPoints: THREE.Points;
  private dustPositions: Float32Array;
  private dustLife: Float32Array;
  private dustVel: Float32Array;
  private dustCursor = 0;

  // Persistent pooled tire skid marks
  private skidMesh: THREE.InstancedMesh;
  private skidCursor = 0;
  private skidTimer = 0;
  private skidMax = 280;

  // Dynamic car & storm FX state
  private brakeHeat = 0;
  private backfireTimer = 0;
  private wasNitroActive = false;
  private lightningCooldown = 5.5;
  private lightningFlash = 0;
  private puddleOpacity = 0;

  private frameId = 0;
  private lastTime = 0;
  private elapsed = 0;
  private hudTimer = 0;
  private disposed = false;

  constructor(container: HTMLElement, initialRegionId: RegionId, callbacks: EngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.region = REGIONS[initialRegionId];
    this.weather = this.region.defaultWeather;
    this.timeOfDay = this.region.defaultTimeOfDay;

    // Load persisted discoveries
    try {
      const saved = JSON.parse(localStorage.getItem(DISCOVERY_STORAGE_KEY) || '[]');
      this.discoveredIds = new Set(Array.isArray(saved) ? saved : []);
    } catch {
      this.discoveredIds = new Set();
    }
    this.callbacks.onDiscoveredIdsChange(Array.from(this.discoveredIds));

    // Software WebGL probe (cost-only adjustments, identical scene content)
    this.isSoftwareGl = (() => {
      try {
        const gl = document.createElement('canvas').getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(w, h);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.94;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, GRAPHICS_PRESETS[this.graphicsPreset].pixelRatioCap)
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.maxAnisotropy = this.renderer.capabilities.getMaxAnisotropy();

    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost, false);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(this.region.fogColorDay, this.region.fogDensity);

    // Real procedural outdoor sky PMREM reflection environment!
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.camera = new THREE.PerspectiveCamera(56, w / h, 0.3, 2800);

    // Photographic GPU post-processing: high-threshold bloom + filmic split-grade + FXAA anti-aliasing
    if (!this.isSoftwareGl) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.18, 0.36, 1.15);
      this.composer.addPass(this.bloomPass);
      const gradeShader = {
        uniforms: {
          tDiffuse: { value: null },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform sampler2D tDiffuse;
          varying vec2 vUv;
          void main() {
            vec4 tex = texture2D(tDiffuse, vUv);
            vec3 col = tex.rgb;
            // Balanced natural photographic contrast (zero neon cartoon saturation!)
            float luma = dot(col, vec3(0.299, 0.587, 0.114));
            col = mix(vec3(luma), col, 1.04);
            // Subtle cool slate shadows & warm sunlit highlights split-grade
            col += vec3(-0.008, 0.001, 0.014) * (1.0 - smoothstep(0.04, 0.42, luma));
            col += vec3(0.014, 0.006, -0.005) * smoothstep(0.58, 0.98, luma);
            // Subtle optical lens vignette
            vec2 d = vUv - 0.5;
            float vig = 1.0 - dot(d, d) * 0.38;
            col *= clamp(vig, 0.76, 1.0);
            gl_FragColor = vec4(col, tex.a);
          }
        `,
      };
      this.composer.addPass(new ShaderPass(gradeShader));
      this.composer.addPass(new OutputPass());
      this.fxaaPass = new ShaderPass(FXAAShader);
      const pr = this.renderer.getPixelRatio();
      this.fxaaPass.material.uniforms['resolution'].value.set(1 / (w * pr), 1 / (h * pr));
      this.composer.addPass(this.fxaaPass);
    }

    // Studio warm/cool outdoor lighting rig (rich sunlit contrast, deeper realistic shadows!)
    this.hemiLight = new THREE.HemisphereLight(this.region.ambientCool, this.region.groundTint, 0.46);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(this.region.sunWarmth, 3.35);
    this.sunLight.position.set(120, 140, -100);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.width = GRAPHICS_PRESETS[this.graphicsPreset].shadowMapSize;
    this.sunLight.shadow.mapSize.height = GRAPHICS_PRESETS[this.graphicsPreset].shadowMapSize;
    const d = 48;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.near = 18;
    this.sunLight.shadow.camera.far = 360;
    this.sunLight.shadow.bias = -0.0003;
    this.sunLight.shadow.normalBias = 0.015;
    this.sunLight.shadow.radius = 2.0;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Build initial region world
    this.terrainSys = createWorldTerrainSystem(this.region);
    this.skySys = createSkySystem(this.region);
    this.scene.add(this.skySys.mesh);

    this.waterSys = createWaterSystem(this.region);
    this.scene.add(this.waterSys.mesh);

    this.weatherSys = createWeatherParticles(GRAPHICS_PRESETS[this.graphicsPreset].weatherParticles);
    this.scene.add(this.weatherSys.points);

    this.builtWorld = buildRegionalWorld(
      this.terrainSys,
      this.maxAnisotropy,
      GRAPHICS_PRESETS[this.graphicsPreset].treeMultiplier
    );
    this.scene.add(this.builtWorld.root);
    this.syncDiscoveredBeacons();

    // Open-world Speed Traps, Drift Zone & Checkpoint Sprint
    this.activitySys = createActivitySystem(this.terrainSys);
    this.scene.add(this.activitySys.root);
    const totals = this.activitySys.getTotals();
    this.totalStars = totals.totalStars;
    this.credits = totals.credits;

    // Hero supercar with high-anisotropy PBR maps & visible interior cockpit
    this.carRig = createHeroCar(this.builtWorld.contactShadowTex, this.currentPaint, this.maxAnisotropy);
    this.scene.add(this.carRig.root);
    this.vehicleState = createInitialVehicleState(this.terrainSys);

    // Pooled tire skid mark decals on asphalt/roads
    const skidGeo = new THREE.PlaneGeometry(0.38, 1.08);
    skidGeo.rotateX(-Math.PI / 2);
    const skidMat = new THREE.MeshBasicMaterial({
      color: 0x0b0c0f,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    this.skidMesh = new THREE.InstancedMesh(skidGeo, skidMat, this.skidMax);
    this.skidMesh.frustumCulled = false;
    _skidDummy.position.set(0, -999, 0);
    _skidDummy.updateMatrix();
    for (let i = 0; i < this.skidMax; i++) {
      this.skidMesh.setMatrixAt(i, _skidDummy.matrix);
    }
    this.skidMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.skidMesh);

    // Soft volumetric tire dust / smoke / water-spray puff particle pool
    const dustMax = 180;
    this.dustPositions = new Float32Array(dustMax * 3);
    this.dustLife = new Float32Array(dustMax);
    this.dustVel = new Float32Array(dustMax * 3);
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(this.dustPositions, 3));
    const dustTex = createMistCloudTexture();
    const dustMat = new THREE.PointsMaterial({
      color: 0xd6d3c9,
      map: dustTex,
      size: 3.4,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.dustPoints = new THREE.Points(dustGeo, dustMat);
    this.dustPoints.frustumCulled = false;
    this.scene.add(this.dustPoints);

    this.skySys.update(this.timeOfDay, this.elapsed, this.weather, _sunColor);
    this.bakeSkyEnvironment();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Event listeners
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);

    this.lastTime = performance.now();
    this.tick();
  }

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    this.callbacks.onContextLost?.();
  };

  private bakeSkyEnvironment() {
    // Capture our real GLSL atmospheric sky shader into the PBR reflection map!
    const envScene = new THREE.Scene();
    const skyClone = new THREE.Mesh(
      new THREE.SphereGeometry(50, 24, 16),
      this.skySys.material
    );
    envScene.add(skyClone);
    const nextRT = this.pmrem.fromScene(envScene, 0.02);
    if (this.envRT) this.envRT.dispose();
    this.envRT = nextRT;
    this.scene.environment = nextRT.texture;
    skyClone.geometry.dispose();
  }

  private handleResize = () => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.composer) {
      this.composer.setSize(w, h);
    }
    if (this.bloomPass) {
      this.bloomPass.resolution.set(w, h);
    }
    if (this.fxaaPass) {
      const pr = this.renderer.getPixelRatio();
      this.fxaaPass.material.uniforms['resolution'].value.set(1 / (w * pr), 1 / (h * pr));
    }
  };

  private handleKeyDown = (e: KeyboardEvent) => {
    const code = e.code;
    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space'
    ) {
      e.preventDefault();
    }
    this.keysHeld.add(code);
    this.audio.unlock();
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.keysHeld.delete(e.code);
  };

  private handleBlur = () => {
    this.keysHeld.clear();
    this.touchInput = {};
  };

  public startDriving() {
    this.isStarted = true;
    this.isPaused = false;
    this.audio.unlock();
  }

  public setPaused(p: boolean) {
    this.isPaused = p;
    if (p) {
      this.keysHeld.clear();
      this.touchInput = {};
    }
  }

  public setTouchInput(input: Partial<DrivingInput>) {
    // Merge updates so multi-touch (holding GAS while steering LEFT/RIGHT) works simultaneously!
    this.touchInput = { ...this.touchInput, ...input };
    this.audio.unlock();
  }

  public setPaint(swatch: CarPaintSwatch) {
    this.currentPaint = swatch;
    this.carRig.applyPaint(swatch);
  }

  public switchCar(carId: Exclude<CarId, 'custom_glb'>) {
    const spec = CAR_SPECS.find((c) => c.id === carId) ?? CAR_SPECS[0];
    this.activeCarSpec = spec;
    this.activeCarId = spec.id;
    this.audio.setEngineStyle(spec.engineStyle);

    this.scene.remove(this.carRig.root);
    if (carId === 'rally_suv') {
      this.carRig = createRallySuv(this.builtWorld.contactShadowTex, this.currentPaint, this.maxAnisotropy);
    } else if (carId === 'muscle_v8') {
      this.carRig = createMuscleCoupe(this.builtWorld.contactShadowTex, this.currentPaint, this.maxAnisotropy);
    } else {
      this.carRig = createHeroCar(this.builtWorld.contactShadowTex, this.currentPaint, this.maxAnisotropy);
    }
    this.scene.add(this.carRig.root);
    this.emitHud();
  }

  public async loadGlbCar(file: File): Promise<void> {
    const rig = await loadCustomGlbCar(file, this.builtWorld.contactShadowTex, this.currentPaint);
    if (this.disposed) return;
    this.scene.remove(this.carRig.root);
    this.carRig = rig;
    this.activeCarId = 'custom_glb';
    this.activeCarSpec = {
      ...CAR_SPECS[0],
      id: 'custom_glb',
      name: file.name.replace(/\.(glb|gltf)$/i, ''),
      category: 'Custom Imported 3D Model',
      suspensionClearance: 0.05,
    };
    this.audio.setEngineStyle('v8_gt');
    this.scene.add(this.carRig.root);
    this.emitHud();
  }

  public startSprint() {
    this.activitySys.startSprint();
    this.audio.unlock();
    this.audio.playEventChime();
    this.emitHud();
  }

  public setCameraMode(mode: CameraMode) {
    this.cameraMode = mode;
  }

  public cycleCameraMode(): CameraMode {
    const modes: CameraMode[] = ['chase', 'far', 'hood', 'orbit'];
    const idx = (modes.indexOf(this.cameraMode) + 1) % modes.length;
    this.cameraMode = modes[idx];
    return this.cameraMode;
  }

  public setWeather(w: WeatherType) {
    this.weather = w;
    this.skySys.update(this.timeOfDay, this.elapsed, this.weather, _sunColor);
    this.bakeSkyEnvironment();
  }

  public setTimePreset(preset: TimePreset) {
    this.autoTimeCycle = false;
    const map: Record<TimePreset, number> = {
      dawn: 6.1,
      noon: 12.6,
      golden: 16.5,
      sunset: 18.1,
      night: 22.8,
    };
    this.timeOfDay = map[preset];
    this.skySys.update(this.timeOfDay, this.elapsed, this.weather, _sunColor);
    this.bakeSkyEnvironment();
  }

  public setTimeOfDay(hours: number) {
    this.timeOfDay = ((hours % 24) + 24) % 24;
  }

  public setAutoTimeCycle(on: boolean) {
    this.autoTimeCycle = on;
  }

  public setMuted(m: boolean) {
    this.audio.unlock();
    this.audio.setMuted(m);
  }

  public setGraphicsPreset(preset: GraphicsPreset) {
    this.graphicsPreset = preset;
    const cfg = GRAPHICS_PRESETS[preset];
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, cfg.pixelRatioCap));
    this.camera.far = cfg.drawDistance + 800;
    this.camera.updateProjectionMatrix();
    if (!this.isSoftwareGl) {
      this.sunLight.shadow.mapSize.width = cfg.shadowMapSize;
      this.sunLight.shadow.mapSize.height = cfg.shadowMapSize;
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
    }
  }

  public resetCarToRoad() {
    const info = this.terrainSys.roadHeightAt(this.vehicleState.x, this.vehicleState.z);
    const s = info.sample;
    this.vehicleState.x = s.x;
    this.vehicleState.z = s.z;
    this.vehicleState.y = s.isBridge ? s.y : this.terrainSys.groundHeightAt(s.x, s.z);
    this.vehicleState.vx = 0;
    this.vehicleState.vz = 0;
    this.vehicleState.speed = 0;
    this.vehicleState.heading = Math.atan2(-s.tx, -s.tz);
  }

  public getTerrainSystem(): WorldTerrainSystem {
    return this.terrainSys;
  }

  public getCurrentRegion(): RegionConfig {
    return this.region;
  }

  public switchRegion(regionId: RegionId) {
    if (regionId === this.region.id) return;
    this.region = REGIONS[regionId];
    this.weather = this.region.defaultWeather;
    this.timeOfDay = this.region.defaultTimeOfDay;

    // Dispose old world cleanly
    this.scene.remove(this.builtWorld.root);
    this.scene.remove(this.activitySys.root);
    this.scene.remove(this.skySys.mesh);
    this.scene.remove(this.waterSys.mesh);
    this.builtWorld.dispose();
    this.activitySys.dispose();
    this.skySys.mesh.geometry.dispose();
    this.skySys.material.dispose();
    this.waterSys.mesh.geometry.dispose();
    this.waterSys.material.dispose();

    // Rebuild new region
    this.terrainSys = createWorldTerrainSystem(this.region);
    this.skySys = createSkySystem(this.region);
    this.scene.add(this.skySys.mesh);

    this.waterSys = createWaterSystem(this.region);
    this.scene.add(this.waterSys.mesh);

    this.builtWorld = buildRegionalWorld(
      this.terrainSys,
      this.maxAnisotropy,
      GRAPHICS_PRESETS[this.graphicsPreset].treeMultiplier
    );
    this.scene.add(this.builtWorld.root);
    this.syncDiscoveredBeacons();

    this.activitySys = createActivitySystem(this.terrainSys);
    this.scene.add(this.activitySys.root);
    this.activeEvent = null;
    const totals = this.activitySys.getTotals();
    this.totalStars = totals.totalStars;
    this.credits = totals.credits;

    // Reset car to new region scenic start
    this.vehicleState = createInitialVehicleState(this.terrainSys);
    this.hemiLight.color.set(this.region.ambientCool);
    this.hemiLight.groundColor.set(this.region.groundTint);

    // Clear dust particles, skid marks & FX state
    this.dustLife.fill(0);
    this.clearSkidMarks();
    this.brakeHeat = 0;
    this.backfireTimer = 0;
    this.lightningFlash = 0;
    this.puddleOpacity = 0;
    this.skySys.update(this.timeOfDay, this.elapsed, this.weather, _sunColor);
    this.bakeSkyEnvironment();
    this.emitHud();
  }

  private clearSkidMarks() {
    _skidDummy.position.set(0, -999, 0);
    _skidDummy.scale.set(1, 1, 1);
    _skidDummy.updateMatrix();
    for (let i = 0; i < this.skidMax; i++) {
      this.skidMesh.setMatrixAt(i, _skidDummy.matrix);
    }
    this.skidMesh.instanceMatrix.needsUpdate = true;
    this.skidCursor = 0;
  }

  private stampSkidMark(x: number, y: number, z: number, heading: number, pitch: number, roll: number) {
    _skidDummy.position.set(x, y + 0.12, z);
    _skidDummy.rotation.order = 'YXZ';
    _skidDummy.rotation.set(pitch, heading, roll);
    _skidDummy.scale.set(1, 1, 1);
    _skidDummy.updateMatrix();
    this.skidMesh.setMatrixAt(this.skidCursor, _skidDummy.matrix);
    this.skidCursor = (this.skidCursor + 1) % this.skidMax;
    this.skidMesh.instanceMatrix.needsUpdate = true;
  }

  private syncDiscoveredBeacons() {
    for (const lm of this.builtWorld.landmarks) {
      if (this.discoveredIds.has(lm.id)) {
        lm.discovered = true;
        (lm.beaconRing.material as THREE.MeshBasicMaterial).color.setHex(0x10b981);
        (lm.beaconRing.material as THREE.MeshBasicMaterial).opacity = 0.22;
      }
    }
  }

  private spawnDust(x: number, y: number, z: number, colorHex: number) {
    const idx = this.dustCursor;
    this.dustCursor = (this.dustCursor + 1) % this.dustLife.length;
    this.dustPositions[idx * 3] = x + (Math.random() - 0.5) * 0.6;
    this.dustPositions[idx * 3 + 1] = y + 0.25;
    this.dustPositions[idx * 3 + 2] = z + (Math.random() - 0.5) * 0.6;
    this.dustVel[idx * 3] = (Math.random() - 0.5) * 2.2;
    this.dustVel[idx * 3 + 1] = 1.6 + Math.random() * 1.4;
    this.dustVel[idx * 3 + 2] = (Math.random() - 0.5) * 2.2;
    this.dustLife[idx] = 0.75 + Math.random() * 0.45;
    (this.dustPoints.material as THREE.PointsMaterial).color.setHex(colorHex);
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = () => {
    if (this.disposed) return;

    const now = performance.now();
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
    this.elapsed += dt;

    if (this.autoTimeCycle && !this.isPaused) {
      this.timeOfDay = (this.timeOfDay + dt * 0.12) % 24;
    }

    // Read input (keyboard + multi-touch buttons + analog wheel/tilt steering)
    const input: DrivingInput = {
      forward: Boolean(this.keysHeld.has('KeyW') || this.keysHeld.has('ArrowUp') || this.touchInput.forward),
      backward: Boolean(this.keysHeld.has('KeyS') || this.keysHeld.has('ArrowDown') || this.touchInput.backward),
      left: Boolean(this.keysHeld.has('KeyA') || this.keysHeld.has('ArrowLeft') || this.touchInput.left),
      right: Boolean(this.keysHeld.has('KeyD') || this.keysHeld.has('ArrowRight') || this.touchInput.right),
      handbrake: Boolean(this.keysHeld.has('Space') || this.touchInput.handbrake),
      nitro: Boolean(this.keysHeld.has('ShiftLeft') || this.keysHeld.has('ShiftRight') || this.touchInput.nitro),
      steer: this.touchInput.steer,
    };

    if (this.isStarted && !this.isPaused) {
      stepVehiclePhysics(this.vehicleState, input, dt, this.terrainSys, this.weather, this.activeCarSpec);
    }

    const vs = this.vehicleState;
    _playerVec.set(vs.x, vs.y, vs.z);

    // Sync hero 3D car transform (per-car suspension clearance flush on road & bridge!)
    this.carRig.root.position.set(vs.x, vs.y + this.activeCarSpec.suspensionClearance + 0.04, vs.z);
    this.carRig.root.rotation.order = 'YXZ';
    this.carRig.root.rotation.y = vs.heading;
    this.carRig.root.rotation.x = vs.terrainPitch;
    this.carRig.root.rotation.z = vs.terrainRoll;

    this.carRig.bodyGroup.rotation.x = vs.bodyPitch;
    this.carRig.bodyGroup.rotation.z = vs.bodyRoll;

    for (const piv of this.carRig.frontSteerPivots) {
      piv.rotation.y = vs.steerAngle;
    }
    for (const wh of this.carRig.wheels) {
      wh.rotation.x = -vs.wheelSpin;
    }
    this.carRig.steeringWheel.rotation.z = vs.steerAngle * 1.85;

    const speedKmh = Math.abs(vs.speed) * 3.6;

    // glowing cross-drilled carbon-ceramic brake rotors
    if (vs.isBraking && speedKmh > 30) {
      this.brakeHeat = Math.min(1, this.brakeHeat + dt * 1.8);
    } else {
      this.brakeHeat = Math.max(0, this.brakeHeat - dt * 0.42);
    }
    this.carRig.setBrakeGlow(this.brakeHeat);

    // Trigger exhaust pop flash on Nitro ignition
    if (vs.isNitroActive && !this.wasNitroActive) {
      this.backfireTimer = 0.12;
      this.audio.playExhaustPop(1.0);
    }
    this.wasNitroActive = vs.isNitroActive;

    // Dynamic brake light bar, nitro exhaust cones & backfire pop flashes
    this.carRig.tailLightMaterial.emissiveIntensity = vs.isBraking ? 4.2 : 0.95;
    for (const fl of this.carRig.nitroFlames) {
      fl.visible = vs.isNitroActive;
      if (vs.isNitroActive) {
        fl.scale.set(1 + Math.random() * 0.25, 1 + Math.random() * 0.25, 0.8 + Math.random() * 0.55);
      }
    }
    if (this.backfireTimer > 0) {
      this.backfireTimer -= dt;
      for (const pop of this.carRig.backfireFlashes) {
        pop.visible = true;
        const s = 0.75 + Math.random() * 0.9;
        pop.scale.set(s, s, s * 1.4);
      }
    } else {
      for (const pop of this.carRig.backfireFlashes) pop.visible = false;
    }

    // Persistent tire skid marks on asphalt/bridge while drifting or hard braking
    const isOffRoad = vs.surface !== 'ASPHALT' && vs.surface !== 'BRIDGE';
    this.skidTimer -= dt;
    if (this.isStarted && !isOffRoad && (vs.isDrifting || (vs.isBraking && speedKmh > 48)) && this.skidTimer <= 0) {
      this.skidTimer = 0.025;
      const fx = -Math.sin(vs.heading);
      const fz = -Math.cos(vs.heading);
      const rx = Math.cos(vs.heading);
      const rz = -Math.sin(vs.heading);
      for (const side of [-0.98, 0.98]) {
        this.stampSkidMark(
          vs.x - fx * 1.38 + rx * side,
          vs.y,
          vs.z - fz * 1.38 + rz * side,
          vs.heading,
          vs.terrainPitch,
          vs.terrainRoll
        );
      }
    }

    // Soft dual rear-wheel tire dust / drift smoke / wet-road water spray plumes
    if (this.isStarted && Math.abs(vs.speed) > 9 && (vs.isDrifting || isOffRoad || this.weather === 'rain' || this.weather === 'storm')) {
      const col =
        (this.weather === 'rain' || this.weather === 'storm') && !isOffRoad
          ? 0xdcebf7
          : vs.surface === 'SAND' || vs.surface === 'WET SAND'
          ? 0xc9a87a
          : vs.surface === 'SNOW'
          ? 0xeef2f6
          : isOffRoad
          ? 0x9b8c74
          : 0xb8bcc2;
      const fx = -Math.sin(vs.heading);
      const fz = -Math.cos(vs.heading);
      const rx = Math.cos(vs.heading);
      const rz = -Math.sin(vs.heading);
      for (const side of [-0.94, 0.94]) {
        this.spawnDust(
          vs.x - fx * 1.48 + rx * side,
          vs.y + 0.14,
          vs.z - fz * 1.48 + rz * side,
          col
        );
      }
    }
    for (let i = 0; i < this.dustLife.length; i++) {
      if (this.dustLife[i] > 0) {
        this.dustLife[i] -= dt;
        this.dustPositions[i * 3] += this.dustVel[i * 3] * dt;
        this.dustPositions[i * 3 + 1] += this.dustVel[i * 3 + 1] * dt;
        this.dustPositions[i * 3 + 2] += this.dustVel[i * 3 + 2] * dt;
      } else {
        this.dustPositions[i * 3 + 1] = -999;
      }
    }
    this.dustPoints.geometry.attributes.position.needsUpdate = true;

    // Sky, Sun, Fog & Day-Night mood
    this.skySys.update(this.timeOfDay, this.elapsed, this.weather, _sunColor);
    const elev = this.skySys.sunDir.y;
    const dayFactor = THREE.MathUtils.clamp((elev + 0.08) * 1.9, 0, 1);
    const sunsetBand = 1 - THREE.MathUtils.clamp(Math.abs(elev - 0.05) / 0.26, 0, 1);
    const isNight = dayFactor < 0.28;

    // Dynamic Storm Lightning Flashes + Thunder Audio
    if (this.weather === 'storm' && !this.isPaused) {
      this.lightningCooldown -= dt;
      if (this.lightningCooldown <= 0) {
        this.lightningCooldown = 5.2 + Math.random() * 7.5;
        this.lightningFlash = 1.0;
        if (this.isStarted) this.audio.playThunder();
      }
    }
    this.lightningFlash = Math.max(0, this.lightningFlash - dt * 4.2);

    this.sunLight.color.copy(_sunColor);
    if (this.lightningFlash > 0.05) {
      this.sunLight.color.lerp(new THREE.Color(0xcfe4ff), this.lightningFlash * 0.9);
    }
    const baseSunInt = isNight ? 0.38 : 2.35 + dayFactor * 1.15;
    this.sunLight.intensity = baseSunInt + this.lightningFlash * 4.8;
    this.sunLight.position.set(
      vs.x + this.skySys.sunDir.x * 160,
      vs.y + Math.max(this.skySys.sunDir.y, 0.2) * 160,
      vs.z + this.skySys.sunDir.z * 160
    );
    this.sunLight.target.position.set(vs.x, vs.y, vs.z);

    this.hemiLight.intensity = (isNight ? 0.26 : 0.44 + dayFactor * 0.14) + this.lightningFlash * 1.4;
    this.carRig.setLightsNight(isNight || this.weather === 'storm' || this.weather === 'mist');

    // Wet specular asphalt + mirror-like monsoon puddle fade-in + drifting world-space cloud shadows
    const isWet = this.weather === 'rain' || this.weather === 'storm';
    this.builtWorld.roadMaterial.roughness = isWet ? 0.19 : 0.78;
    this.builtWorld.roadMaterial.metalness = isWet ? 0.35 : 0.08;
    this.builtWorld.roadMaterial.envMapIntensity = isWet ? 2.4 : 1.05;
    const targetPuddle = isWet ? 0.74 : 0.0;
    this.puddleOpacity += (targetPuddle - this.puddleOpacity) * Math.min(1, dt * 1.6);
    this.builtWorld.puddleMaterial.opacity = this.puddleOpacity;
    this.builtWorld.envUniforms.uTime.value = this.elapsed;
    this.builtWorld.envUniforms.uWetness.value = THREE.MathUtils.clamp(this.puddleOpacity / 0.74, 0, 1);

    // Highway lanterns illuminate automatically at dusk/night
    for (const lm of this.builtWorld.streetLightMaterials) {
      lm.emissiveIntensity = isNight ? 3.2 : this.weather === 'mist' || this.weather === 'storm' ? 1.5 : 0.15;
    }

    // Horizon fog matching sky
    _fogDay.set(this.region.fogColorDay);
    _fogGold.set(this.region.fogColorGolden);
    _fogNight.set(this.region.fogColorNight);
    _fogColor.copy(_fogNight).lerp(_fogDay, dayFactor).lerp(_fogGold, sunsetBand * 0.65);
    const fogMult =
      this.weather === 'mist' ? 2.1 : this.weather === 'dust' ? 2.4 : this.weather === 'storm' ? 1.8 : this.weather === 'rain' ? 1.45 : this.weather === 'snow' ? 1.55 : 1.0;
    const fogDensity = this.region.fogDensity * fogMult;
    (this.scene.fog as THREE.FogExp2).color.copy(_fogColor);
    (this.scene.fog as THREE.FogExp2).density = fogDensity;

    // Water & Weather particles
    this.waterSys.update(this.elapsed, this.skySys.sunDir, _fogColor, fogDensity, dayFactor);
    this.weatherSys.update(dt, _playerVec, this.weather);

    // Silky-smooth interpolated living traffic vehicles along continuous road spline (zero snapping!)
    const roadLen = this.terrainSys.roadLength;
    const sampleArr = this.terrainSys.samples;
    const sampleLen = sampleArr.length;
    for (const tv of this.builtWorld.traffic) {
      tv.t = (tv.t + (tv.speed * tv.direction * dt) / roadLen + 1) % 1;
      const fIdx = tv.t * sampleLen;
      const i0 = Math.floor(fIdx) % sampleLen;
      const i1 = (i0 + 1) % sampleLen;
      const u = fIdx - Math.floor(fIdx);
      const a = sampleArr[i0];
      const b = sampleArr[i1];

      const sx = a.x + (b.x - a.x) * u;
      const sy = a.y + (b.y - a.y) * u;
      const sz = a.z + (b.z - a.z) * u;
      const rtx = a.tx + (b.tx - a.tx) * u;
      const rtz = a.tz + (b.tz - a.tz) * u;
      const rLen = Math.hypot(rtx, rtz) || 1;
      const stx = rtx / rLen;
      const stz = rtz / rLen;
      const snx = -stz;
      const snz = stx;

      const tx = sx + snx * tv.laneOffset;
      const tz = sz + snz * tv.laneOffset;
      const isBr = u < 0.5 ? a.isBridge : b.isBridge;
      const ty = isBr ? sy : this.terrainSys.groundHeightAt(tx, tz);
      const segDist = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const slopePitch = Math.atan2((b.y - a.y) * tv.direction, segDist);

      tv.mesh.position.set(tx, ty + 0.09, tz);
      tv.mesh.rotation.order = 'YXZ';
      tv.mesh.rotation.y = Math.atan2(-stx * tv.direction, -stz * tv.direction);
      tv.mesh.rotation.x = Math.max(-0.22, Math.min(0.22, slopePitch));
      tv.headMat.emissiveIntensity = isNight ? 2.8 : 0.65;
      for (const wm of tv.wheelMeshes) {
        wm.rotation.x -= (tv.speed / 0.34) * dt;
      }

      // Gentle glancing collision response (never pins player against Padma Bridge barrier!)
      const dx = vs.x - tx;
      const dz = vs.z - tz;
      const d = Math.hypot(dx, dz);
      if (this.isStarted && d < 2.85 && d > 0.01) {
        const push = Math.min(0.45, (2.85 - d) * 0.35);
        const nx = dx / d;
        const nz = dz / d;
        vs.x += nx * push;
        vs.z += nz * push;
        const vDotN = vs.vx * nx + vs.vz * nz;
        if (vDotN < 0) {
          vs.vx -= nx * vDotN * 0.85;
          vs.vz -= nz * vDotN * 0.85;
        }
        vs.cameraShake = Math.min(0.35, vs.cameraShake + 0.16);
        this.audio.playImpact(0.45);
      }
    }

    // Soaring wildlife birds
    for (const b of this.builtWorld.birds) {
      const ang = this.elapsed * b.speed + b.phase;
      const bx = b.center.x + Math.cos(ang) * b.radius;
      const bz = b.center.z + Math.sin(ang) * b.radius;
      b.group.position.set(bx, b.altitude + Math.sin(ang * 2) * 3, bz);
      b.group.rotation.y = -ang;
      const flap = Math.sin(this.elapsed * 8 + b.phase) * 0.48;
      b.leftWing.rotation.z = flap;
      b.rightWing.rotation.z = -flap;
    }

    // Drifting river boats & fishing vessels
    for (const boat of this.builtWorld.boats) {
      const a = this.elapsed * boat.speed + boat.phase;
      boat.group.position.x = boat.baseX + Math.sin(a) * boat.driftX;
      boat.group.position.z = boat.baseZ + Math.cos(a * 0.7) * boat.driftZ;
      boat.group.rotation.y = Math.atan2(Math.cos(a) * boat.driftX, -Math.sin(a * 0.7) * boat.driftZ);
      boat.group.rotation.z = Math.sin(this.elapsed * 1.4 + boat.phase) * 0.04;
    }

    // Drifting valley mist puffs (Sajek, Bandarban, Alps, Hakone)
    for (const mp of this.builtWorld.mistPuffs) {
      const mPhase = this.elapsed * mp.speed + mp.phase;
      mp.mesh.position.x = mp.baseX + Math.sin(mPhase) * mp.driftRange;
      mp.mesh.position.y = mp.baseY + Math.cos(mPhase * 0.6) * 2.2;
    }

    // Landmark discovery beacons & proximity check
    for (const lm of this.builtWorld.landmarks) {
      lm.beaconRing.rotation.y += dt * 0.65;
      if (this.isStarted && !lm.discovered) {
        const dist = Math.hypot(vs.x - lm.position.x, vs.z - lm.position.z);
        if (dist < 26) {
          lm.discovered = true;
          this.discoveredIds.add(lm.id);
          localStorage.setItem(DISCOVERY_STORAGE_KEY, JSON.stringify(Array.from(this.discoveredIds)));
          (lm.beaconRing.material as THREE.MeshBasicMaterial).color.setHex(0x10b981);
          (lm.beaconRing.material as THREE.MeshBasicMaterial).opacity = 0.22;
          this.audio.playDiscoveryChime();
          const def = this.region.landmarks.find((l) => l.id === lm.id);
          if (def) {
            this.callbacks.onDiscovery({
              id: def.id,
              name: def.name,
              subName: def.subName,
              regionName: this.region.name,
              biome: def.biome,
              elevationM: def.elevationM,
              description: def.description,
              isNew: true,
            });
          }
          this.callbacks.onDiscoveredIdsChange(Array.from(this.discoveredIds));
        }
      }
    }

    // Open-World Activities (Speed Traps, Drift Zone, Checkpoint Sprint)
    const act = this.activitySys.update(
      dt,
      vs.x,
      vs.y,
      vs.z,
      speedKmh,
      vs.isDrifting,
      this.isStarted && !this.isPaused
    );
    this.activeEvent = act.activeEvent;
    this.totalStars = act.totalStars;
    this.credits = act.credits;
    if (act.result) {
      this.audio.playEventChime();
      this.callbacks.onActivityResult?.(act.result);
    }

    // Dynamic Camera Choreography (smooth exponential damping)
    const fwdX = -Math.sin(vs.heading);
    const fwdZ = -Math.cos(vs.heading);

    // Slight FOV widening for exhilarating Forza speed sensation
    const targetFov = !this.isStarted ? 52 : this.cameraMode === 'hood' ? 68 : 58 + Math.min(speedKmh / 240, 1) * 14 + (vs.isNitroActive ? 5 : 0);
    this.camera.fov += (targetFov - this.camera.fov) * (1 - Math.exp(-5 * dt));
    this.camera.updateProjectionMatrix();

    if (!this.isStarted || this.cameraMode === 'orbit') {
      const orbitAng = this.elapsed * 0.14 + vs.heading + 0.58;
      const dist = !this.isStarted ? 7.0 : 8.2;
      _camDesired.set(
        vs.x + Math.sin(orbitAng) * dist,
        vs.y + (!this.isStarted ? 2.05 : 2.55),
        vs.z + Math.cos(orbitAng) * dist
      );
      _camLook.set(vs.x, vs.y + 0.92, vs.z);
    } else if (this.cameraMode === 'hood') {
      _camDesired.set(vs.x + fwdX * 0.35, vs.y + 1.30, vs.z + fwdZ * 0.35);
      _camLook.set(vs.x + fwdX * 36, vs.y + 1.05, vs.z + fwdZ * 36);
    } else {
      const dist = this.cameraMode === 'far' ? 10.6 : 6.75;
      const height = this.cameraMode === 'far' ? 3.8 : 2.38;
      _camDesired.set(vs.x - fwdX * dist, vs.y + height, vs.z - fwdZ * dist);
      _camLook.set(vs.x + fwdX * 16, vs.y + 1.18, vs.z + fwdZ * 16);
    }

    // Subtle high-speed rumble & off-road washboard micro-shake
    const speedShake =
      this.isStarted && speedKmh > 165 ? ((speedKmh - 165) / 140) * 0.06 : 0;
    const offRoadShake =
      this.isStarted && isOffRoad && speedKmh > 20 ? Math.min(0.08, (speedKmh / 140) * 0.065) : 0;
    const totalShake = vs.cameraShake + speedShake + offRoadShake;
    if (totalShake > 0.004) {
      _camDesired.x += (Math.random() - 0.5) * totalShake;
      _camDesired.y += (Math.random() - 0.5) * totalShake;
    }

    // Keep camera above ground terrain
    const camFloor = this.terrainSys.groundHeightAt(_camDesired.x, _camDesired.z) + 1.1;
    if (_camDesired.y < camFloor) _camDesired.y = camFloor;

    const damp = this.cameraMode === 'hood' ? 18 : 7.5;
    this.camera.position.lerp(_camDesired, 1 - Math.exp(-damp * dt));
    this.camera.lookAt(_camLook);

    // Web Audio update (multi-layer twin-turbo V8 + shift pops + blow-off valve)
    const audioFx = this.audio.update(
      this.isStarted && !this.isPaused,
      vs.rpm,
      vs.gear,
      input.forward ? 1 : 0,
      vs.isDrifting,
      isOffRoad,
      speedKmh,
      vs.isNitroActive,
      this.weather
    );
    if (audioFx.didShiftPop) {
      this.backfireTimer = 0.11;
    }

    if (this.composer && !this.isSoftwareGl) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    // Emit HUD snapshot ~20Hz so React never throttles the 60fps render loop
    this.hudTimer += dt;
    if (this.hudTimer >= 0.05) {
      this.hudTimer = 0;
      this.emitHud();
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private emitHud() {
    const vs = this.vehicleState;
    const headingDeg = (((-vs.heading * 180) / Math.PI) % 360 + 360) % 360;

    // Nearest landmark for subtle compass readout
    let nearest: HudSnapshot['nearestLandmark'] = null;
    let bestD = Infinity;
    for (const lm of this.builtWorld.landmarks) {
      const d = Math.hypot(vs.x - lm.position.x, vs.z - lm.position.z);
      if (d < bestD) {
        bestD = d;
        const def = this.region.landmarks.find((l) => l.id === lm.id);
        if (def) {
          nearest = { name: def.name, distanceM: Math.round(d), discovered: lm.discovered };
        }
      }
    }

    this.callbacks.onHudUpdate({
      speedKmh: Math.round(Math.abs(vs.speed) * 3.6),
      rpm: Math.round(vs.rpm),
      gear: vs.gear === -1 ? 'R' : String(vs.gear),
      nitro: Math.round(vs.nitro),
      isNitroActive: vs.isNitroActive,
      isDrifting: vs.isDrifting,
      isBraking: vs.isBraking,
      surface: vs.surface,
      headingDeg: Math.round(headingDeg),
      elevationM: Math.round(vs.y + this.region.elevationBase * 4),
      distanceKm: Number((vs.distanceMeters / 1000).toFixed(2)),
      lat: this.region.coordinates.lat + vs.z * 0.00018,
      lon: this.region.coordinates.lon + vs.x * 0.00018,
      regionId: this.region.id,
      timeOfDay: this.timeOfDay,
      weather: this.weather,
      cameraMode: this.cameraMode,
      nearestLandmark: nearest,
      playerX: vs.x,
      playerZ: vs.z,
      activeEvent: this.activeEvent,
      totalStars: this.totalStars,
      credits: this.credits,
      carId: this.activeCarId,
    });
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.builtWorld.dispose();
    this.activitySys.dispose();
    this.skidMesh.geometry.dispose();
    (this.skidMesh.material as THREE.Material).dispose();
    this.dustPoints.geometry.dispose();
    (this.dustPoints.material as THREE.Material).dispose();
    if (this.envRT) this.envRT.dispose();
    this.pmrem.dispose();
    this.audio.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
