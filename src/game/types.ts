export type RegionId =
  | 'bangladesh'
  | 'swiss_alps'
  | 'grand_canyon'
  | 'sahara'
  | 'patagonia'
  | 'japan_hakone'
  | 'wadi_rum'
  | 'outback'
  | 'arctic';

export type WeatherType = 'clear' | 'mist' | 'rain' | 'storm' | 'dust' | 'snow';

export type TimePreset = 'dawn' | 'noon' | 'golden' | 'sunset' | 'night';

export type CameraMode = 'chase' | 'far' | 'hood' | 'orbit';

export type GraphicsPreset = 'low' | 'medium' | 'high' | 'ultra';

export type SurfaceType =
  | 'ASPHALT'
  | 'BRIDGE'
  | 'SAND'
  | 'WET SAND'
  | 'GRASS'
  | 'GRAVEL'
  | 'SNOW'
  | 'ICE'
  | 'MUD';

export interface CarPaintSwatch {
  id: string;
  name: string;
  hex: string;
  metalness: number;
  roughness: number;
  clearcoat: number;
}

export interface LandmarkDef {
  id: string;
  name: string;
  subName: string;
  biome: string;
  elevationM: number;
  latLabel: string;
  lonLabel: string;
  t: number; // position along road spline [0..1)
  sideOffset: number; // lateral offset from road center
  description: string;
  kind:
    | 'bridge'
    | 'mosque'
    | 'tea_pavilion'
    | 'beach_arch'
    | 'viewpoint'
    | 'mangrove_pier'
    | 'torii'
    | 'chalet'
    | 'rock_arch'
    | 'oasis'
    | 'glacier'
    | 'monolith';
}

export interface RoadControlPoint {
  x: number;
  z: number;
  y?: number; // target elevation offset above auto terrain
}

export interface RegionConfig {
  id: RegionId;
  name: string;
  country: string;
  continent: string;
  tagline: string;
  biomeLabel: string;
  coordinates: { lat: number; lon: number; label: string };
  mapPos: { x: number; y: number }; // 0..1000 x 0..500 equirectangular world map position
  trafficSide: 'left' | 'right';
  defaultWeather: WeatherType;
  allowedWeathers: WeatherType[];
  defaultTimeOfDay: number; // 0..24 hours
  waterLevel: number;
  hasWater: boolean;
  waterColor: string;
  waterDeepColor: string;
  waterOpacity: number;
  roadWidth: number;
  roadColor: string;
  laneColor: string;
  edgeColor: string;
  baseTerrainColor: string;
  midTerrainColor: string;
  highTerrainColor: string;
  beachColor: string;
  fogColorDay: string;
  fogColorGolden: string;
  fogColorNight: string;
  fogDensity: number;
  sunWarmth: string;
  ambientCool: string;
  groundTint: string;
  skyZenith: string;
  skyHorizon: string;
  hasAurora?: boolean;
  hasCherryBlossoms?: boolean;
  treeStyle: 'tropical' | 'conifer' | 'desert' | 'sakura' | 'eucalyptus' | 'arctic' | 'savanna';
  treeCount: number;
  rockCount: number;
  buildingCount: number;
  boatCount: number;
  birdCount: number;
  birdColor: string;
  signTexts: string[];
  signBg: string;
  signBorder: string;
  signTextColor: string;
  elevationScale: number;
  elevationBase: number;
  ridgeSharpness: number;
  noiseScale: number;
  offRoadSurface: SurfaceType;
  coastalSurface: SurfaceType;
  controlPoints: RoadControlPoint[];
  landmarks: LandmarkDef[];
  subZones?: { name: string; label: string; biome: string }[];
  trafficPalette: string[];
  isBangladesh?: boolean;
}

export interface HudSnapshot {
  speedKmh: number;
  rpm: number; // 0..8500
  gear: string; // 'R', 'N', '1'..'6'
  nitro: number; // 0..100
  isNitroActive: boolean;
  isDrifting: boolean;
  isBraking: boolean;
  surface: SurfaceType;
  headingDeg: number;
  elevationM: number;
  distanceKm: number;
  lat: number;
  lon: number;
  regionId: RegionId;
  timeOfDay: number;
  weather: WeatherType;
  cameraMode: CameraMode;
  nearestLandmark: {
    name: string;
    distanceM: number;
    discovered: boolean;
  } | null;
  playerX: number;
  playerZ: number;
  activeEvent: ActiveEventState | null;
  totalStars: number;
  credits: number;
  carId: CarId;
}

export type CarId = 'gt_apex' | 'rally_suv' | 'muscle_v8' | 'custom_glb';

export type SteeringMode = 'buttons' | 'wheel' | 'tilt';

export interface CarSpec {
  id: CarId;
  name: string;
  category: string;
  maxSpeedMs: number;
  nitroSpeedMs: number;
  accel: number;
  brake: number;
  gripMult: number;
  offRoadGripBonus: number;
  driftEase: number;
  bodyRollMult: number;
  suspensionClearance: number;
  engineStyle: 'v8_gt' | 'suv_turbo' | 'muscle_v8';
  stats: { speed: number; handling: number; offroad: number };
}

export const CAR_SPECS: CarSpec[] = [
  {
    id: 'gt_apex',
    name: 'Horizon GT-R',
    category: 'Twin-Turbo Supercar',
    maxSpeedMs: 62,
    nitroSpeedMs: 78,
    accel: 27,
    brake: 41,
    gripMult: 1.06,
    offRoadGripBonus: 0.0,
    driftEase: 1.0,
    bodyRollMult: 0.85,
    suspensionClearance: 0.06,
    engineStyle: 'v8_gt',
    stats: { speed: 96, handling: 94, offroad: 62 },
  },
  {
    id: 'rally_suv',
    name: 'Nomad 4x4 Apex',
    category: 'Off-Road Expedition SUV',
    maxSpeedMs: 50,
    nitroSpeedMs: 64,
    accel: 22,
    brake: 34,
    gripMult: 0.94,
    offRoadGripBonus: 0.34,
    driftEase: 0.85,
    bodyRollMult: 1.35,
    suspensionClearance: 0.14,
    engineStyle: 'suv_turbo',
    stats: { speed: 78, handling: 80, offroad: 98 },
  },
  {
    id: 'muscle_v8',
    name: 'Valkyrie V8 Fastback',
    category: 'Supercharged Muscle Coupe',
    maxSpeedMs: 60,
    nitroSpeedMs: 75,
    accel: 30,
    brake: 36,
    gripMult: 0.92,
    offRoadGripBonus: 0.08,
    driftEase: 1.35,
    bodyRollMult: 1.15,
    suspensionClearance: 0.07,
    engineStyle: 'muscle_v8',
    stats: { speed: 92, handling: 82, offroad: 68 },
  },
];

export interface ActiveEventState {
  kind: 'drift' | 'sprint';
  label: string;
  valueLabel: string;
  subLabel: string;
  progress: number; // 0..1
}

export interface ActivityResultToast {
  id: string;
  kind: 'speed_trap' | 'drift_zone' | 'sprint';
  name: string;
  valueText: string;
  stars: number; // 1..3
  creditsEarned: number;
  isNewBest: boolean;
}

export interface DiscoveryToast {
  id: string;
  name: string;
  subName: string;
  regionName: string;
  biome: string;
  elevationM: number;
  description: string;
  isNew: boolean;
}

export interface GraphicsConfig {
  label: string;
  pixelRatioCap: number;
  shadowMapSize: number;
  drawDistance: number;
  treeMultiplier: number;
  weatherParticles: number;
}

export const GRAPHICS_PRESETS: Record<GraphicsPreset, GraphicsConfig> = {
  low: {
    label: 'Low',
    pixelRatioCap: 1.0,
    shadowMapSize: 512,
    drawDistance: 950,
    treeMultiplier: 0.55,
    weatherParticles: 600,
  },
  medium: {
    label: 'Medium',
    pixelRatioCap: 1.35,
    shadowMapSize: 1024,
    drawDistance: 1350,
    treeMultiplier: 0.8,
    weatherParticles: 1100,
  },
  high: {
    label: 'High',
    pixelRatioCap: 1.75,
    shadowMapSize: 2048,
    drawDistance: 1800,
    treeMultiplier: 1.0,
    weatherParticles: 1800,
  },
  ultra: {
    label: 'Ultra',
    pixelRatioCap: 2.0,
    shadowMapSize: 2048,
    drawDistance: 2400,
    treeMultiplier: 1.25,
    weatherParticles: 2400,
  },
};

export const CAR_PAINTS: CarPaintSwatch[] = [
  { id: 'padma_crimson', name: 'Padma Crimson', hex: '#b81d2c', metalness: 0.72, roughness: 0.22, clearcoat: 1.0 },
  { id: 'sundarbans_emerald', name: 'Sundarbans Emerald', hex: '#0d5e43', metalness: 0.78, roughness: 0.2, clearcoat: 1.0 },
  { id: 'alpine_pearl', name: 'Alpine Pearl', hex: '#e8edf2', metalness: 0.28, roughness: 0.18, clearcoat: 1.0 },
  { id: 'obsidian_carbon', name: 'Obsidian Carbon', hex: '#1c2028', metalness: 0.85, roughness: 0.26, clearcoat: 0.9 },
  { id: 'sahara_amber', name: 'Sahara Amber', hex: '#d4821a', metalness: 0.74, roughness: 0.24, clearcoat: 1.0 },
  { id: 'glacier_cobalt', name: 'Glacier Cobalt', hex: '#19549c', metalness: 0.82, roughness: 0.2, clearcoat: 1.0 },
];

