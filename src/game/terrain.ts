import * as THREE from 'three';
import { RegionConfig, SurfaceType } from './types';

// Fast deterministic hash & 2D value noise for seamless terrain generation
function hash2(ix: number, iz: number, seed: number): number {
  let n = ix * 374761393 + iz * 668265263 + seed * 1442695041;
  n = (n ^ (n >> 13)) * 1274126177;
  return ((n ^ (n >> 16)) >>> 0) / 4294967295;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function noise2D(x: number, z: number, seed = 1337): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);

  const a = hash2(ix, iz, seed);
  const b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed);
  const d = hash2(ix + 1, iz + 1, seed);

  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm2D(x: number, z: number, octaves = 5, seed = 1337): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    value += amp * noise2D(x * freq, z * freq, seed + i * 31);
    norm += amp;
    amp *= 0.5;
    freq *= 2.02;
  }
  return value / norm;
}

export function ridged2D(x: number, z: number, octaves = 4, seed = 7331): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    const n = noise2D(x * freq, z * freq, seed + i * 47);
    const r = 1 - Math.abs(n * 2 - 1);
    value += amp * r * r;
    norm += amp;
    amp *= 0.5;
    freq *= 2.1;
  }
  return value / norm;
}

export interface RoadSample {
  x: number;
  y: number;
  z: number;
  tx: number; // tangent x
  tz: number; // tangent z
  nx: number; // right normal x
  nz: number; // right normal z
  t: number;
  isBridge: boolean;
}

export interface WorldTerrainSystem {
  region: RegionConfig;
  curve: THREE.CatmullRomCurve3;
  roadLength: number;
  samples: RoadSample[];
  groundHeightAt: (x: number, z: number) => number;
  roadHeightAt: (x: number, z: number) => {
    dist: number;
    roadY: number;
    sample: RoadSample;
    onRoad: boolean;
  };
  surfaceAt: (x: number, z: number, y: number) => SurfaceType;
  isRiverAt: (x: number, z: number) => boolean;
}

function regionSeed(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h % 9973) + 17;
}

export function createWorldTerrainSystem(region: RegionConfig): WorldTerrainSystem {
  const seed = regionSeed(region.id);
  const pts = region.controlPoints.map(
    (p) => new THREE.Vector3(p.x, p.y ?? region.elevationBase, p.z)
  );
  const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal', 0.5);
  const roadLength = curve.getLength();

  // Pre-sample high-density spline lookup table for ultra-fast collision & terrain shaping
  const sampleCount = 360;
  const samples: RoadSample[] = [];
  const p = new THREE.Vector3();
  const tVec = new THREE.Vector3();

  for (let i = 0; i < sampleCount; i++) {
    const t = i / sampleCount;
    curve.getPointAt(t, p);
    curve.getTangentAt(t, tVec);
    const len2 = Math.hypot(tVec.x, tVec.z) || 1;
    const tx = tVec.x / len2;
    const tz = tVec.z / len2;
    const nx = -tz;
    const nz = tx;

    // Bangladesh Padma Bridge crosses the wide river channel on the eastern side (t ~ 0.25..0.35)
    // Swiss Alps lake bridge on western side (t ~ 0.68..0.75)
    const isBridge =
      (region.id === 'bangladesh' && t > 0.25 && t < 0.36) ||
      (region.id === 'swiss_alps' && t > 0.68 && t < 0.76);

    samples.push({ x: p.x, y: p.y, z: p.z, tx, tz, nx, nz, t, isBridge });
  }

  const isRiverAt = (x: number, z: number): boolean => {
    if (!region.hasWater) return false;
    if (region.id === 'bangladesh') {
      // Wide Bay of Bengal ocean on the south side (z > 385)
      if (z > 385 + Math.sin(x * 0.008) * 32) return true;
      // Wide Padma River delta cutting roughly east-west near x > 260, z ~ -40..-210
      const riverCenterZ = -125 + Math.sin(x * 0.0065) * 45;
      if (x > 250 && x < 720 && Math.abs(z - riverCenterZ) < 62) return true;
      // Sundarbans winding mangrove creek on the west side
      const creekX = -495 + Math.sin(z * 0.011) * 42;
      if (z > -180 && z < 360 && Math.abs(x - creekX) < 34) return true;
    }
    if (region.id === 'swiss_alps') {
      const distLake = Math.hypot(x + 210, z - 80);
      if (distLake < 155) return true;
    }
    if (region.id === 'sahara') {
      // Desert oasis pool
      const distOasis = Math.hypot(x - 190, z + 335);
      if (distOasis < 46) return true;
    }
    if (region.id === 'patagonia') {
      const distLake = Math.hypot(x + 120, z - 40);
      if (distLake < 135) return true;
    }
    if (region.id === 'japan_hakone') {
      const distLake = Math.hypot(x - 160, z - 30);
      if (distLake < 115) return true;
    }
    if (region.id === 'arctic') {
      // Deep glacial fjord bay on the outer southern/eastern rim
      if (z > 375 + Math.sin(x * 0.009) * 36) return true;
      if (Math.hypot(x + 120, z - 60) < 110) return true;
    }
    return false;
  };

  // Pure natural terrain height (before road flattening)
  const rawTerrainHeightAt = (x: number, z: number): number => {
    const n1 = fbm2D(x * region.noiseScale, z * region.noiseScale, 5, seed);
    const r1 = ridged2D(x * region.noiseScale * 1.15, z * region.noiseScale * 1.15, 4, seed + 101);
    const distOrigin = Math.hypot(x, z);

    // Horizon ring elevation: gently frames every outdoor region with mountains/dunes/cliffs
    const rimFactor = smoothstep(520, 1080, distOrigin);

    let h =
      region.elevationBase +
      (n1 - 0.35) * region.elevationScale * 0.65 +
      Math.pow(r1, region.ridgeSharpness) * region.elevationScale * 0.9;

    // Dramatic distant mountains around the horizon
    if (region.id !== 'bangladesh' && region.id !== 'outback') {
      h += rimFactor * (region.elevationScale * 1.35 + r1 * 80);
    } else if (region.id === 'bangladesh') {
      // North side rises into dramatic multi-layered Sylhet / Sajek / Bandarban misty mountain ridges!
      const hillFactor = smoothstep(-25, -520, z);
      const ridge2 = ridged2D(x * 0.0042 + 2.3, z * 0.0042 - 1.1, 4, seed + 251);
      const farRim = smoothstep(560, 1080, distOrigin);
      h =
        1.6 +
        (n1 - 0.45) * 5.0 +
        hillFactor * (r1 * 124 + ridge2 * 48 + n1 * 34) +
        farRim * (z < 40 ? 132 : 24);

      // Gentle Cox's Bazar beach slope toward Bay of Bengal
      const coastSlope = smoothstep(325, 420, z);
      h = h * (1 - coastSlope) + (-2.8) * coastSlope;

      // Carve wide Padma River riverbed
      const riverCenterZ = -125 + Math.sin(x * 0.0065) * 45;
      if (x > 220 && x < 760) {
        const riverDist = Math.abs(z - riverCenterZ);
        const carve = 1 - smoothstep(42, 78, riverDist);
        h = h * (1 - carve) + (-4.2) * carve;
      }

      // Carve Sundarbans creek
      const creekX = -495 + Math.sin(z * 0.011) * 42;
      if (z > -200 && z < 380) {
        const creekDist = Math.abs(x - creekX);
        const carve = 1 - smoothstep(22, 46, creekDist);
        h = h * (1 - carve) + (-2.8) * carve;
      }
    } else if (region.id === 'outback') {
      // Mostly flat ochre plain with gentle swells + Uluru-style monolith silhouette
      h = 2.5 + (n1 - 0.5) * 7.5 + rimFactor * 16;
    }

    // Carve lakes/fjords cleanly
    if (region.id === 'swiss_alps') {
      const d = Math.hypot(x + 210, z - 80);
      const carve = 1 - smoothstep(105, 175, d);
      h = h * (1 - carve) + (-8.5) * carve;
    } else if (region.id === 'sahara') {
      const d = Math.hypot(x - 190, z + 335);
      const carve = 1 - smoothstep(28, 64, d);
      h = h * (1 - carve) + (-3.2) * carve;
    } else if (region.id === 'patagonia') {
      const d = Math.hypot(x + 120, z - 40);
      const carve = 1 - smoothstep(95, 158, d);
      h = h * (1 - carve) + (-6.5) * carve;
    } else if (region.id === 'japan_hakone') {
      const d = Math.hypot(x - 160, z - 30);
      const carve = 1 - smoothstep(82, 130, d);
      h = h * (1 - carve) + (-6.0) * carve;
      // Distant majestic Mount Fuji cone on the northern horizon
      const dFuji = Math.hypot(x - 0, z + 860);
      if (dFuji < 440) {
        const f = 1 - dFuji / 440;
        h += Math.pow(f, 1.35) * 260;
      }
    } else if (region.id === 'arctic') {
      const coastSlope = smoothstep(330, 440, z);
      h = h * (1 - coastSlope) + (-6.0) * coastSlope;
      const dBay = Math.hypot(x + 120, z - 60);
      const carve = 1 - smoothstep(72, 135, dBay);
      h = h * (1 - carve) + (-7.5) * carve;
    }

    return h;
  };

  // Continuous closest point on pre-sampled spline loop segments (eliminates discrete seam bumps & bridge drop-offs)
  const roadHeightAt = (x: number, z: number) => {
    let minDistSq = Infinity;
    let bestIdx = 0;
    let bestProjX = samples[0].x;
    let bestProjZ = samples[0].z;
    let bestProjY = samples[0].y;
    let bestIsBridge = samples[0].isBridge;

    // Coarse search (step 2 for rock-solid accuracy around tight curves & bridge entries)
    for (let i = 0; i < sampleCount; i += 2) {
      const s = samples[i];
      const dx = x - s.x;
      const dz = z - s.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < minDistSq) {
        minDistSq = d2;
        bestIdx = i;
      }
    }

    // Fine continuous point-to-segment projection around fixed anchorIdx (NEVER mutate loop anchor!)
    const anchorIdx = bestIdx;
    let bestSegDistSq = Infinity;
    let bestTx = samples[anchorIdx].tx;
    let bestTz = samples[anchorIdx].tz;
    for (let off = -6; off <= 6; off++) {
      const i0 = (anchorIdx + off + sampleCount) % sampleCount;
      const i1 = (i0 + 1) % sampleCount;
      const a = samples[i0];
      const b = samples[i1];
      const abx = b.x - a.x;
      const abz = b.z - a.z;
      const abLenSq = abx * abx + abz * abz || 1;
      const u = Math.max(0, Math.min(1, ((x - a.x) * abx + (z - a.z) * abz) / abLenSq));
      const px = a.x + abx * u;
      const pz = a.z + abz * u;
      const dx = x - px;
      const dz = z - pz;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestSegDistSq) {
        bestSegDistSq = d2;
        bestProjX = px;
        bestProjZ = pz;
        bestProjY = a.y + (b.y - a.y) * u;
        bestIsBridge = u < 0.5 ? a.isBridge : b.isBridge;
        const tx = a.tx + (b.tx - a.tx) * u;
        const tz = a.tz + (b.tz - a.tz) * u;
        const tLen = Math.hypot(tx, tz) || 1;
        bestTx = tx / tLen;
        bestTz = tz / tLen;
        bestIdx = u < 0.5 ? i0 : i1;
      }
    }

    const baseSample = samples[bestIdx];
    const dist = Math.sqrt(bestSegDistSq);
    const halfWidth = region.roadWidth * 0.5;
    const sample: RoadSample = {
      ...baseSample,
      x: bestProjX,
      y: bestProjY,
      z: bestProjZ,
      tx: bestTx,
      tz: bestTz,
      nx: -bestTz,
      nz: bestTx,
      isBridge: bestIsBridge,
    };
    return {
      dist,
      roadY: bestProjY,
      sample,
      onRoad: dist <= halfWidth + (bestIsBridge ? 1.4 : 0.9),
    };
  };

  const groundHeightAt = (x: number, z: number): number => {
    const raw = rawTerrainHeightAt(x, z);
    const roadInfo = roadHeightAt(x, z);
    const halfWidth = region.roadWidth * 0.5;

    // On bridges, keep the roadway deck continuously solid while letting riverbed stay low outside the deck
    if (roadInfo.sample.isBridge) {
      if (roadInfo.dist <= halfWidth + 2.4) {
        return roadInfo.roadY;
      }
      return raw;
    }

    const flatRadius = halfWidth + 4.2;
    const blendRadius = halfWidth + 32.0;

    if (roadInfo.dist <= flatRadius) {
      return roadInfo.roadY; // Flush road surface & wide shoulder (no sunken tire clipping!)
    }
    if (roadInfo.dist < blendRadius) {
      const t = smoothstep(flatRadius, blendRadius, roadInfo.dist);
      return roadInfo.roadY * (1 - t) + raw * t;
    }
    return raw;
  };

  const surfaceAt = (x: number, z: number, y: number): SurfaceType => {
    const r = roadHeightAt(x, z);
    if (r.onRoad) {
      return r.sample.isBridge ? 'BRIDGE' : 'ASPHALT';
    }
    if (region.hasWater && y < region.waterLevel + 2.2) {
      return region.coastalSurface;
    }
    if (region.id === 'bangladesh' && x < -340) {
      return 'MUD';
    }
    return region.offRoadSurface;
  };

  return {
    region,
    curve,
    roadLength,
    samples,
    groundHeightAt,
    roadHeightAt,
    surfaceAt,
    isRiverAt,
  };
}
