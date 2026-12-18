import * as THREE from 'three';
import { RegionConfig } from './types';
import { WorldTerrainSystem, noise2D } from './terrain';
import {
  createBarkTextures,
  createBuildingFacadeTexture,
  createConiferBoughTexture,
  createContactShadowTexture,
  createGrassTuftTexture,
  createLeafClusterTexture,
  createMistCloudTexture,
  createPalmFrondTexture,
  createPuddleMaskTexture,
  createRoadTextures,
  createSignTexture,
  createTerrainDetailTextures,
  createTimberTexture,
  createTinRoofTextures,
} from './textures';
import { createTrafficVehicleMesh, TrafficVehicle } from './vehicle';

export interface LandmarkInstance {
  id: string;
  position: THREE.Vector3;
  beaconRing: THREE.Mesh;
  discovered: boolean;
}

export interface BirdActor {
  group: THREE.Group;
  leftWing: THREE.Mesh;
  rightWing: THREE.Mesh;
  center: THREE.Vector3;
  radius: number;
  speed: number;
  phase: number;
  altitude: number;
}

export interface BoatActor {
  group: THREE.Group;
  baseX: number;
  baseZ: number;
  driftX: number;
  driftZ: number;
  speed: number;
  phase: number;
}

export interface MistPuffActor {
  mesh: THREE.Mesh;
  baseX: number;
  baseY: number;
  baseZ: number;
  driftRange: number;
  speed: number;
  phase: number;
}

export interface BuiltWorld {
  root: THREE.Group;
  roadMaterial: THREE.MeshStandardMaterial;
  puddleMaterial: THREE.MeshStandardMaterial;
  streetLightMaterials: THREE.MeshStandardMaterial[];
  traffic: TrafficVehicle[];
  landmarks: LandmarkInstance[];
  birds: BirdActor[];
  boats: BoatActor[];
  mistPuffs: MistPuffActor[];
  contactShadowTex: THREE.CanvasTexture;
  envUniforms: {
    uTime: { value: number };
    uWetness: { value: number };
  };
  dispose: () => void;
}

function smoothStep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

// Helper: build a photorealistic curved alpha-cutout palm frond blade geometry
function createCurvedFrondGeometry(): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(1.95, 5.4, 2, 7);
  // Shift pivot to stem base at (0, 0, 0), grow outward along +Z with graceful downward droop
  geo.translate(0, 2.7, 0);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const t = y / 5.4; // 0 base -> 1 tip
    // Natural arch: lifts slightly near base, curves downward toward tip, gentle V-fold across width
    const outZ = t * 5.1;
    const archY = Math.sin(t * Math.PI * 0.85) * 1.45 - t * t * 1.9 - Math.abs(x) * 0.22;
    pos.setXYZ(i, x, archY, outZ);
  }
  geo.computeVertexNormals();
  return geo;
}

// Helper: build a crossed-card botanical cluster geometry (3 intersecting curved planes)
function createCrossedClusterGeometry(radius = 2.8): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const angles = [0, Math.PI / 3, (Math.PI * 2) / 3];
  let vertOffset = 0;

  for (const ang of angles) {
    const cos = Math.cos(ang);
    const sin = Math.sin(ang);
    const hw = radius;
    const hh = radius * 0.86;
    const corners = [
      [-hw * cos, -hh * 0.72, -hw * sin],
      [hw * cos, -hh * 0.72, hw * sin],
      [-hw * cos, hh * 1.05, -hw * sin],
      [hw * cos, hh * 1.05, hw * sin],
    ];
    for (const c of corners) positions.push(c[0], c[1], c[2]);
    uvs.push(0, 0, 1, 0, 0, 1, 1, 1);
    indices.push(vertOffset, vertOffset + 1, vertOffset + 2, vertOffset + 1, vertOffset + 3, vertOffset + 2);
    vertOffset += 4;
  }

  // Plus a slightly tilted crown cap plane for lush overhead density
  const capY = radius * 0.42;
  const ch = radius * 0.9;
  positions.push(-ch, capY, -ch, ch, capY, -ch, -ch, capY + 0.35, ch, ch, capY + 0.35, ch);
  uvs.push(0, 0, 1, 0, 0, 1, 1, 1);
  indices.push(vertOffset, vertOffset + 1, vertOffset + 2, vertOffset + 1, vertOffset + 3, vertOffset + 2);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Helper: build a crossed-card pine tier geometry
function createConiferTierGeometry(radius: number, height: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vo = 0;

  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI;
    const c = Math.cos(a) * radius;
    const s = Math.sin(a) * radius;
    positions.push(-c, 0, -s, c, 0, s, -c * 0.25, height, -s * 0.25, c * 0.25, height, s * 0.25);
    uvs.push(0, 0, 1, 0, 0.2, 1, 0.8, 1);
    indices.push(vo, vo + 1, vo + 2, vo + 1, vo + 3, vo + 2);
    vo += 4;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Helper: organic noise-displaced natural rock boulder geometry (no faceted primitives)
function createNaturalBoulderGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(2.0, 14, 12);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n1 = noise2D(x * 0.9 + 5.2, z * 0.9 + y * 0.6, 409);
    const n2 = noise2D(z * 1.9 + 1.1, y * 1.7 + x * 0.8, 811);
    const disp = 0.72 + n1 * 0.42 + (n2 - 0.5) * 0.18;
    const flatBase = y < -0.6 ? 0.62 : 1.0;
    pos.setXYZ(i, x * disp, y * disp * flatBase * 0.82, z * disp);
  }
  geo.computeVertexNormals();
  return geo;
}

export function buildRegionalWorld(
  terrainSys: WorldTerrainSystem,
  maxAnisotropy: number,
  treeMultiplier: number
): BuiltWorld {
  const region = terrainSys.region;
  const root = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const contactShadowTex = track(createContactShadowTexture());
  const detailTex = createTerrainDetailTextures(maxAnisotropy);
  track(detailTex.map);
  track(detailTex.normalMap);
  track(detailTex.roughnessMap);

  const envUniforms = {
    uTime: { value: 0 },
    uWetness: { value: 0 },
  };

  // 1. HIGH-RESOLUTION NORMAL-MAPPED TERRAIN WITH SLOPE-BASED ROCK EXPOSURE
  const size = 2150;
  const segs = 200;
  const terrainGeo = track(new THREE.PlaneGeometry(size, size, segs, segs));
  terrainGeo.rotateX(-Math.PI / 2);

  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    posAttr.setY(i, terrainSys.groundHeightAt(x, z));
  }
  terrainGeo.computeVertexNormals();
  const normAttr = terrainGeo.attributes.normal as THREE.BufferAttribute;

  // Natural desaturated photographic biome palette (no cartoon candy greens!)
  const colors = new Float32Array(posAttr.count * 3);
  const cBase = new THREE.Color(region.baseTerrainColor).multiplyScalar(0.80);
  const cMid = new THREE.Color(region.midTerrainColor).multiplyScalar(0.78);
  const cHigh = new THREE.Color(region.highTerrainColor).multiplyScalar(0.84);
  const cBeach = new THREE.Color(region.beachColor);
  const cRockCliff = new THREE.Color(
    region.id === 'grand_canyon' || region.id === 'wadi_rum' || region.id === 'outback'
      ? '#7c4732'
      : region.id === 'sahara'
      ? '#8f6b47'
      : '#5d605d'
  );
  const cPaddyGold = new THREE.Color('#8c8244');
  const cPaddyOlive = new THREE.Color('#41592c');
  const cTeaDark = new THREE.Color('#274325');
  const cSoil = new THREE.Color('#5a4e3c');
  const cWork = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);
    const ny = normAttr.getY(i); // slope indicator (1 = flat, < 0.78 = steep cliff)
    const nVar = noise2D(x * 0.012, z * 0.012, 77);
    const nFine = noise2D(x * 0.055, z * 0.055, 211);
    const hNorm = THREE.MathUtils.clamp((y - region.elevationBase) / Math.max(region.elevationScale, 16), 0, 1);

    if (region.hasWater && y < region.waterLevel + 2.4) {
      cWork.copy(cBeach);
      if (y < region.waterLevel + 0.55) cWork.multiplyScalar(0.68); // wet shoreline sand
    } else if (region.id === 'bangladesh') {
      if (z < -175 && y > 9) {
        const terrace = Math.sin(y * 1.55 + nVar * 2.0) * 0.5 + 0.5;
        cWork.copy(cTeaDark).lerp(cMid, terrace * 0.35 + hNorm * 0.25);
      } else {
        const gridX = Math.floor((x + 1200) / 56);
        const gridZ = Math.floor((z + 1200) / 56);
        const fieldKind = noise2D(gridX * 3.1, gridZ * 2.7, 303);
        const bund = Math.abs(((x + 1200) % 56) - 28) > 26.2 || Math.abs(((z + 1200) % 56) - 28) > 26.2;
        if (bund) {
          cWork.copy(cSoil); // earthen rice paddy embankments!
        } else if (fieldKind > 0.65) {
          cWork.copy(cPaddyGold).lerp(cPaddyOlive, nFine * 0.35);
        } else if (fieldKind < 0.26) {
          cWork.copy(cPaddyOlive).lerp(cBase, 0.45);
        } else {
          cWork.copy(cBase).lerp(cSoil, nFine * 0.14);
        }
      }
    } else if (region.id === 'grand_canyon' || region.id === 'wadi_rum') {
      const strata = Math.sin(y * 0.48 + nVar * 1.4) * 0.5 + 0.5;
      cWork.copy(cBase).lerp(cMid, strata * 0.85).lerp(cHigh, smoothStep(0.55, 0.92, hNorm));
    } else {
      cWork.copy(cBase).lerp(cMid, smoothStep(0.18, 0.55, hNorm)).lerp(cHigh, smoothStep(0.62, 0.92, hNorm));
    }

    // Automatic exposed rock cliff blending based on terrain slope!
    if (ny < 0.88 && region.id !== 'sahara') {
      const rockMix = smoothStep(0.88, 0.68, ny);
      cWork.lerp(cRockCliff, rockMix * 0.9);
    }

    // Roadside dirt/gravel shoulder transition blend
    const rDist = terrainSys.roadHeightAt(x, z).dist;
    const hw = region.roadWidth * 0.5;
    if (rDist > hw && rDist < hw + 10) {
      const shoulder = 1 - smoothStep(hw + 0.5, hw + 9.5, rDist);
      cWork.lerp(cSoil, shoulder * 0.55);
    }

    cWork.offsetHSL(0, -0.04, (nVar - 0.5) * 0.09 + (nFine - 0.5) * 0.05);
    colors[i * 3] = cWork.r;
    colors[i * 3 + 1] = cWork.g;
    colors[i * 3 + 2] = cWork.b;
  }

  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const terrainMat = track(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: detailTex.map,
      normalMap: detailTex.normalMap,
      normalScale: new THREE.Vector2(1.55, 1.55),
      roughnessMap: detailTex.roughnessMap,
      roughness: 0.93,
      metalness: 0.02,
    })
  );
  terrainMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = envUniforms.uTime;
    shader.uniforms.uWetness = envUniforms.uWetness;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTerrainWp;')
      .replace(
        '#include <worldpos_vertex>',
        '#include <worldpos_vertex>\nvTerrainWp = (modelMatrix * vec4(transformed, 1.0)).xyz;'
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uWetness;
        varying vec3 vTerrainWp;
        float _ehHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
        float _ehNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(_ehHash(i), _ehHash(i + vec2(1.0, 0.0)), f.x),
            mix(_ehHash(i + vec2(0.0, 1.0)), _ehHash(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        // Zero-tiling world-space multi-scale soil/grass micro-detail + drifting cloud shadows!
        float _macro = _ehNoise(vTerrainWp.xz * 0.011 + vec2(4.2, -1.7));
        float _mid = _ehNoise(vTerrainWp.xz * 0.085);
        float _micro = _ehNoise(vTerrainWp.xz * 0.92);
        float _grit = _ehNoise(vTerrainWp.xz * 3.8);
        float _cloudDrift = _ehNoise(vTerrainWp.xz * 0.0042 + vec2(uTime * 0.022, uTime * 0.009));
        float _cloudShadow = mix(1.0, 0.66, smoothstep(0.46, 0.74, _cloudDrift));
        float _wetDark = mix(1.0, 0.70, uWetness * (0.45 + 0.55 * _mid));
        float _detailMul = (0.86 + _macro * 0.24) * (0.90 + _mid * 0.18) * (0.91 + _micro * 0.16) * (0.94 + _grit * 0.12);
        diffuseColor.rgb *= _detailMul * _cloudShadow * _wetDark;`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float _tWetR = _ehNoise(vTerrainWp.xz * 0.065);
        roughnessFactor = mix(roughnessFactor, clamp(0.28 + _tWetR * 0.35, 0.22, 0.78), uWetness * 0.72);`
      );
  };
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  root.add(terrainMesh);

  // 2. PHOTOREALISTIC NORMAL-MAPPED ASPHALT ROAD RIBBON
  const roadTex = createRoadTextures(region.roadColor, region.laneColor, region.edgeColor, maxAnisotropy);
  track(roadTex.map);
  track(roadTex.normalMap);
  track(roadTex.roughnessMap);

  const roadSegs = terrainSys.samples.length;
  const halfW = region.roadWidth * 0.5;
  const roadPositions: number[] = [];
  const roadUvs: number[] = [];
  const roadIndices: number[] = [];
  let accumLen = 0;

  for (let i = 0; i <= roadSegs; i++) {
    const s = terrainSys.samples[i % roadSegs];
    const prev = terrainSys.samples[(i - 1 + roadSegs) % roadSegs];
    if (i > 0) accumLen += Math.hypot(s.x - prev.x, s.z - prev.z);

    const lx = s.x - s.nx * halfW;
    const lz = s.z - s.nz * halfW;
    const rx = s.x + s.nx * halfW;
    const rz = s.z + s.nz * halfW;
    const ry = s.y + 0.09;

    roadPositions.push(lx, ry, lz, rx, ry, rz);
    const vCoord = accumLen / 18;
    roadUvs.push(0, vCoord, 1, vCoord);

    if (i < roadSegs) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      // Counter-clockwise upward (+Y) facing triangles so asphalt road is NEVER back-face culled!
      roadIndices.push(a, b, c, b, d, c);
    }
  }

  const roadGeo = track(new THREE.BufferGeometry());
  roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(roadPositions, 3));
  roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roadUvs, 2));
  roadGeo.setIndex(roadIndices);
  roadGeo.computeVertexNormals();

  const roadMaterial = track(
    new THREE.MeshStandardMaterial({
      map: roadTex.map,
      normalMap: roadTex.normalMap,
      normalScale: new THREE.Vector2(1.65, 1.65),
      roughnessMap: roadTex.roughnessMap,
      roughness: 0.74,
      metalness: 0.1,
      envMapIntensity: 1.15,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  roadMaterial.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = envUniforms.uTime;
    shader.uniforms.uWetness = envUniforms.uWetness;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRoadWp;')
      .replace(
        '#include <worldpos_vertex>',
        '#include <worldpos_vertex>\nvRoadWp = (modelMatrix * vec4(transformed, 1.0)).xyz;'
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uWetness;
        varying vec3 vRoadWp;
        float _rdHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
        float _rdNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(_rdHash(i), _rdHash(i + vec2(1.0, 0.0)), f.x),
            mix(_rdHash(i + vec2(0.0, 1.0)), _rdHash(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        // Photorealistic weathered tarmac patches, fine aggregate speckle & drifting cloud shadows
        float _rdPatch = _rdNoise(vRoadWp.xz * 0.048);
        float _rdGrain = _rdNoise(vRoadWp.xz * 2.9);
        float _rdCloud = _rdNoise(vRoadWp.xz * 0.0042 + vec2(uTime * 0.022, uTime * 0.009));
        float _rdShadow = mix(1.0, 0.68, smoothstep(0.46, 0.74, _rdCloud));
        float _rdWear = 0.88 + _rdPatch * 0.22;
        float _rdWetDark = mix(1.0, 0.56, uWetness * (0.5 + 0.5 * _rdPatch));
        diffuseColor.rgb *= _rdWear * (0.93 + _rdGrain * 0.14) * _rdShadow * _rdWetDark;`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float _rPuddle = _rdNoise(vRoadWp.xz * 0.072);
        float _dryRough = clamp(roughnessFactor * (0.85 + 0.28 * _rPuddle), 0.36, 0.96);
        float _wetRough = clamp(0.05 + 0.24 * _rPuddle, 0.04, 0.34);
        roughnessFactor = mix(_dryRough, _wetRough, uWetness);`
      );
  };
  const roadMesh = new THREE.Mesh(roadGeo, roadMaterial);
  roadMesh.receiveShadow = true;
  root.add(roadMesh);

  // Continuous earthen/gravel shoulder apron flanking both sides of the asphalt highway
  const shoulderMat = track(
    new THREE.MeshStandardMaterial({
      color: region.id === 'bangladesh' ? 0x5c5342 : 0x6b6355,
      normalMap: detailTex.normalMap,
      normalScale: new THREE.Vector2(1.2, 1.2),
      roughness: 0.94,
      metalness: 0.02,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const apronExtra = 3.2;
  const apronPositions: number[] = [];
  const apronIndices: number[] = [];
  let apV = 0;
  for (let i = 0; i < roadSegs; i++) {
    const s = terrainSys.samples[i];
    const next = terrainSys.samples[(i + 1) % roadSegs];
    if (s.isBridge || next.isBridge) continue;
    for (const side of [-1, 1]) {
      const inner = halfW - 0.1;
      const outer = halfW + apronExtra;
      const yIn = s.y + 0.05;
      const yOut = terrainSys.groundHeightAt(s.x + s.nx * outer * side, s.z + s.nz * outer * side) + 0.02;
      const nyIn = next.y + 0.05;
      const nyOut = terrainSys.groundHeightAt(next.x + next.nx * outer * side, next.z + next.nz * outer * side) + 0.02;
      apronPositions.push(
        s.x + s.nx * inner * side, yIn, s.z + s.nz * inner * side,
        s.x + s.nx * outer * side, yOut, s.z + s.nz * outer * side,
        next.x + next.nx * inner * side, nyIn, next.z + next.nz * inner * side,
        next.x + next.nx * outer * side, nyOut, next.z + next.nz * outer * side
      );
      apronIndices.push(apV, apV + 1, apV + 2, apV + 1, apV + 3, apV + 2);
      apV += 4;
    }
  }
  if (apronPositions.length > 0) {
    const apronGeo = track(new THREE.BufferGeometry());
    apronGeo.setAttribute('position', new THREE.Float32BufferAttribute(apronPositions, 3));
    apronGeo.setIndex(apronIndices);
    apronGeo.computeVertexNormals();
    const apronMesh = new THREE.Mesh(apronGeo, shoulderMat);
    apronMesh.receiveShadow = true;
    root.add(apronMesh);
  }

  // 3. GALVANIZED STEEL GUARDRAILS, BRIDGE TRUSSES & STREET LAMPS
  const steelMat = track(new THREE.MeshStandardMaterial({ color: 0xaab2ba, metalness: 0.82, roughness: 0.34 }));
  const bridgeSteelMat = track(
    new THREE.MeshStandardMaterial({
      color: region.id === 'bangladesh' ? 0xcfd6dc : 0x5c646d,
      metalness: 0.78,
      roughness: 0.32,
    })
  );
  const concreteMat = track(new THREE.MeshStandardMaterial({ color: 0x868d94, roughness: 0.9, metalness: 0.04 }));

  const pierGeo = track(new THREE.BoxGeometry(3.2, 28, 3.4));
  const pylonGeo = track(new THREE.BoxGeometry(1.15, 18.5, 1.15));
  const beamGeo = track(new THREE.BoxGeometry(region.roadWidth + 3.6, 0.95, 1.15));
  const diagMat = track(
    new THREE.MeshStandardMaterial({
      color: region.id === 'bangladesh' ? 0xd2d8de : 0x5c646d,
      metalness: 0.82,
      roughness: 0.30,
    })
  );

  // Continuous gap-free bridge decks + sloped jersey barriers + Warren steel trusses (Padma Bridge!)
  let prevBridgePylonL: THREE.Vector3 | null = null;
  let prevBridgePylonR: THREE.Vector3 | null = null;
  let prevBridgeBaseL: THREE.Vector3 | null = null;
  let prevBridgeBaseR: THREE.Vector3 | null = null;

  const addSteelStrut = (a: THREE.Vector3, b: THREE.Vector3, thickness = 0.42) => {
    const dist = a.distanceTo(b);
    if (dist < 0.2 || dist > 60) return;
    const strut = new THREE.Mesh(track(new THREE.BoxGeometry(thickness, thickness, dist)), diagMat);
    strut.position.copy(a).lerp(b, 0.5);
    strut.lookAt(b);
    strut.castShadow = true;
    root.add(strut);
  };

  for (let i = 0; i < roadSegs; i++) {
    const s = terrainSys.samples[i];
    const next = terrainSys.samples[(i + 1) % roadSegs];
    const angle = Math.atan2(s.tx, s.tz);

    if (s.isBridge) {
      const midX = (s.x + next.x) * 0.5;
      const midY = (s.y + next.y) * 0.5;
      const midZ = (s.z + next.z) * 0.5;
      const segLen = Math.hypot(next.x - s.x, next.z - s.z) + 0.8;
      const slopeAng = -Math.atan2(next.y - s.y, Math.hypot(next.x - s.x, next.z - s.z) || 1);
      const segYaw = Math.atan2(next.x - s.x, next.z - s.z);

      // Continuous thick concrete box-girder roadbed flush just underneath asphalt (zero gaps!)
      const deck = new THREE.Mesh(
        track(new THREE.BoxGeometry(region.roadWidth + 2.8, 1.75, segLen)),
        concreteMat
      );
      deck.position.set(midX, midY - 0.86, midZ);
      deck.rotation.order = 'YXZ';
      deck.rotation.y = segYaw;
      deck.rotation.x = slopeAng;
      deck.receiveShadow = true;
      root.add(deck);

      // Continuous concrete jersey barriers on both edges
      for (const side of [-1, 1]) {
        const rail = new THREE.Mesh(
          track(new THREE.BoxGeometry(0.55, 1.15, segLen)),
          concreteMat
        );
        rail.position.set(
          midX + s.nx * (halfW + 0.88) * side,
          midY + 0.52,
          midZ + s.nz * (halfW + 0.88) * side
        );
        rail.rotation.order = 'YXZ';
        rail.rotation.y = segYaw;
        rail.rotation.x = slopeAng;
        root.add(rail);
      }

      if (i % 4 === 0) {
        if (i % 8 === 0) {
          for (const side of [-1, 1]) {
            const pier = new THREE.Mesh(pierGeo, concreteMat);
            pier.position.set(s.x + s.nx * (halfW * 0.65) * side, s.y - 14.5, s.z + s.nz * (halfW * 0.65) * side);
            root.add(pier);
          }
        }
        if (region.id === 'bangladesh') {
          const baseL = new THREE.Vector3(s.x - s.nx * (halfW + 0.9), s.y + 0.6, s.z - s.nz * (halfW + 0.9));
          const baseR = new THREE.Vector3(s.x + s.nx * (halfW + 0.9), s.y + 0.6, s.z + s.nz * (halfW + 0.9));
          const topL = new THREE.Vector3(baseL.x, s.y + 17.6, baseL.z);
          const topR = new THREE.Vector3(baseR.x, s.y + 17.6, baseR.z);

          for (const side of [-1, 1]) {
            const pylon = new THREE.Mesh(pylonGeo, bridgeSteelMat);
            pylon.position.set(s.x + s.nx * (halfW + 0.9) * side, s.y + 9.0, s.z + s.nz * (halfW + 0.9) * side);
            pylon.castShadow = true;
            root.add(pylon);
          }
          const topBeam = new THREE.Mesh(beamGeo, bridgeSteelMat);
          topBeam.position.set(s.x, s.y + 17.6, s.z);
          topBeam.rotation.y = angle;
          root.add(topBeam);

          // Iconic Padma Bridge upper chords & diagonal Warren truss steel members!
          if (prevBridgePylonL && prevBridgePylonR && prevBridgeBaseL && prevBridgeBaseR) {
            addSteelStrut(prevBridgePylonL, topL, 0.56);
            addSteelStrut(prevBridgePylonR, topR, 0.56);
            addSteelStrut(prevBridgeBaseL, topL, 0.36);
            addSteelStrut(prevBridgePylonL, baseL, 0.36);
            addSteelStrut(prevBridgeBaseR, topR, 0.36);
            addSteelStrut(prevBridgePylonR, baseR, 0.36);
            addSteelStrut(prevBridgePylonL, topR, 0.28);
            addSteelStrut(prevBridgePylonR, topL, 0.28);
          }
          prevBridgePylonL = topL;
          prevBridgePylonR = topR;
          prevBridgeBaseL = baseL;
          prevBridgeBaseR = baseR;
        }
      }
    } else {
      prevBridgePylonL = null;
      prevBridgePylonR = null;
      prevBridgeBaseL = null;
      prevBridgeBaseR = null;

      if (i % 4 === 0 && (s.y > 9 || (region.id === 'bangladesh' && Math.abs(s.z) > 250))) {
        // Realistic galvanized steel W-beam highway guardrails on elevated curves & coastal drives
        for (const side of [-1, 1]) {
          const gx = s.x + s.nx * (halfW + 1.1) * side;
          const gz = s.z + s.nz * (halfW + 1.1) * side;
          const gy = terrainSys.groundHeightAt(gx, gz);
          const rail = new THREE.Mesh(track(new THREE.BoxGeometry(0.16, 0.34, 8.2)), steelMat);
          rail.position.set(gx, gy + 0.78, gz);
          rail.rotation.y = angle;
          root.add(rail);
          const post = new THREE.Mesh(track(new THREE.BoxGeometry(0.16, 1.0, 0.16)), steelMat);
          post.position.set(gx, gy + 0.45, gz);
          root.add(post);
        }
      }
    }
  }

  // Street lamps
  const streetLightMaterials: THREE.MeshStandardMaterial[] = [];
  const poleMat = track(new THREE.MeshStandardMaterial({ color: 0x3b424a, metalness: 0.8, roughness: 0.38 }));
  const lampMat = track(new THREE.MeshStandardMaterial({ color: 0xfff5d6, emissive: 0xffd082, emissiveIntensity: 0.25 }));
  streetLightMaterials.push(lampMat);

  const poleGeo = track(new THREE.CylinderGeometry(0.09, 0.15, 7.6, 8));
  const armGeo = track(new THREE.BoxGeometry(2.3, 0.12, 0.14));
  const bulbGeo = track(new THREE.BoxGeometry(0.62, 0.14, 0.26));

  for (let i = 0; i < roadSegs; i += 12) {
    const s = terrainSys.samples[i];
    const side = (i / 12) % 2 === 0 ? 1 : -1;
    const distOut = halfW + 1.5;
    const px = s.x + s.nx * distOut * side;
    const pz = s.z + s.nz * distOut * side;
    const py = s.isBridge ? s.y : terrainSys.groundHeightAt(px, pz);
    const angle = Math.atan2(s.nx * side, s.nz * side);

    const g = new THREE.Group();
    g.position.set(px, py, pz);
    g.rotation.y = angle - Math.PI / 2;

    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.y = 3.8;
    const arm = new THREE.Mesh(armGeo, poleMat);
    arm.position.set(-1.0, 7.45, 0);
    const bulb = new THREE.Mesh(bulbGeo, lampMat);
    bulb.position.set(-1.9, 7.34, 0);
    g.add(pole, arm, bulb);
    root.add(g);
  }

  // Roadside rural utility poles with sagging overhead catenary power lines & curve chevron markers
  const wireMat = track(new THREE.LineBasicMaterial({ color: 0x1c2128, transparent: true, opacity: 0.72 }));
  const chevronRedMat = track(new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45 }));
  const chevronWhiteMat = track(new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.42 }));
  const utilPoleGeo = track(new THREE.CylinderGeometry(0.11, 0.16, 8.8, 7));
  const crossArmGeo = track(new THREE.BoxGeometry(2.1, 0.14, 0.14));
  const kmPostGeo = track(new THREE.BoxGeometry(0.28, 0.92, 0.16));
  const chevronBoardGeo = track(new THREE.BoxGeometry(0.75, 0.56, 0.08));
  const chevronPostGeo = track(new THREE.CylinderGeometry(0.04, 0.04, 1.45, 6));

  let prevWireL: THREE.Vector3 | null = null;
  let prevWireR: THREE.Vector3 | null = null;
  for (let i = 0; i < roadSegs; i += 10) {
    const s = terrainSys.samples[i];
    const next = terrainSys.samples[(i + 1) % roadSegs];
    const prev = terrainSys.samples[(i - 1 + roadSegs) % roadSegs];
    if (s.isBridge) {
      prevWireL = null;
      prevWireR = null;
      continue;
    }

    const side = region.trafficSide === 'left' ? -1 : 1;
    const distOut = halfW + 5.8;
    const px = s.x + s.nx * distOut * side;
    const pz = s.z + s.nz * distOut * side;
    const py = terrainSys.groundHeightAt(px, pz);
    const angle = Math.atan2(s.tx, s.tz);

    // Concrete / wooden utility pole + crossarm
    const ug = new THREE.Group();
    ug.position.set(px, py, pz);
    ug.rotation.y = angle;
    const upole = new THREE.Mesh(utilPoleGeo, concreteMat);
    upole.position.y = 4.4;
    const uarm = new THREE.Mesh(crossArmGeo, poleMat);
    uarm.position.y = 8.15;
    ug.add(upole, uarm);
    root.add(ug);

    // Connect overhead sagging catenary wires to previous pole
    const curL = new THREE.Vector3(px - s.nz * 0.85, py + 8.12, pz + s.nx * 0.85);
    const curR = new THREE.Vector3(px + s.nz * 0.85, py + 8.12, pz - s.nx * 0.85);
    if (prevWireL && prevWireR && prevWireL.distanceTo(curL) < 95) {
      for (const [a, b] of [[prevWireL, curL], [prevWireR, curR]] as const) {
        const mid = a.clone().lerp(b, 0.5);
        mid.y -= 1.15; // realistic gravity sag
        const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
        const wGeo = track(new THREE.BufferGeometry().setFromPoints(curve.getPoints(8)));
        root.add(new THREE.Line(wGeo, wireMat));
      }
    }
    prevWireL = curL;
    prevWireR = curR;

    // Curve hazard chevron signs where road curvature is sharp
    const dot = prev.tx * next.tx + prev.tz * next.tz;
    if (dot < 0.9965) {
      const outerSide = (prev.tx * next.tz - prev.tz * next.tx) > 0 ? 1 : -1;
      const cx = s.x + s.nx * (halfW + 1.9) * outerSide;
      const cz = s.z + s.nz * (halfW + 1.9) * outerSide;
      const cy = terrainSys.groundHeightAt(cx, cz);
      const cg = new THREE.Group();
      cg.position.set(cx, cy, cz);
      cg.rotation.y = angle;
      const cPost = new THREE.Mesh(chevronPostGeo, poleMat);
      cPost.position.y = 0.72;
      const cBoard = new THREE.Mesh(chevronBoardGeo, i % 20 === 0 ? chevronRedMat : chevronWhiteMat);
      cBoard.position.y = 1.48;
      cg.add(cPost, cBoard);
      root.add(cg);
    }

    // Roadside white/red concrete kilometre posts every 30 segments
    if (i % 30 === 0) {
      const kx = s.x - s.nx * (halfW + 2.2) * side;
      const kz = s.z - s.nz * (halfW + 2.2) * side;
      const ky = terrainSys.groundHeightAt(kx, kz);
      const kp = new THREE.Mesh(kmPostGeo, chevronWhiteMat);
      kp.position.set(kx, ky + 0.42, kz);
      kp.rotation.y = angle;
      const cap = new THREE.Mesh(track(new THREE.BoxGeometry(0.3, 0.24, 0.18)), chevronRedMat);
      cap.position.set(kx, ky + 0.86, kz);
      cap.rotation.y = angle;
      root.add(kp, cap);
    }
  }

  // Reflective cat-eye center road studs & painted red/white apex curbs on sharp curves
  const studMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.75,
      roughness: 0.2,
    })
  );
  const studGeo = track(new THREE.BoxGeometry(0.16, 0.06, 0.22));
  const curbGeo = track(new THREE.BoxGeometry(0.55, 0.12, 3.1));
  const studPositions: THREE.Vector3[] = [];
  for (let i = 0; i < roadSegs; i += 3) {
    const s = terrainSys.samples[i];
    studPositions.push(new THREE.Vector3(s.x, s.y + 0.115, s.z));
    // Apex rumble curbs on tighter turns
    const prev = terrainSys.samples[(i - 1 + roadSegs) % roadSegs];
    const next = terrainSys.samples[(i + 1) % roadSegs];
    const dot = prev.tx * next.tx + prev.tz * next.tz;
    if (dot < 0.9978 && !s.isBridge) {
      const ang = Math.atan2(s.tx, s.tz);
      for (const sd of [-1, 1]) {
        const curb = new THREE.Mesh(curbGeo, i % 6 === 0 ? chevronRedMat : chevronWhiteMat);
        curb.position.set(s.x + s.nx * (halfW - 0.12) * sd, s.y + 0.10, s.z + s.nz * (halfW - 0.12) * sd);
        curb.rotation.y = ang;
        curb.receiveShadow = true;
        root.add(curb);
      }
    }
  }
  const studInst = new THREE.InstancedMesh(studGeo, studMat, studPositions.length);
  const sDummy = new THREE.Object3D();
  studPositions.forEach((p, idx) => {
    sDummy.position.copy(p);
    sDummy.updateMatrix();
    studInst.setMatrixAt(idx, sDummy.matrix);
  });
  studInst.instanceMatrix.needsUpdate = true;
  root.add(studInst);

  // Regional Highway Signboards (authentic Unicode Bengali & local scripts)
  region.signTexts.forEach((label, idx) => {
    const sampleIdx = Math.floor(((idx + 0.32) / region.signTexts.length) * roadSegs) % roadSegs;
    const s = terrainSys.samples[sampleIdx];
    const side = region.trafficSide === 'left' ? -1 : 1;
    const px = s.x + s.nx * (halfW + 4.1) * side;
    const pz = s.z + s.nz * (halfW + 4.1) * side;
    const py = s.isBridge ? s.y : terrainSys.groundHeightAt(px, pz);
    const angle = Math.atan2(s.tx, s.tz);

    const signGroup = new THREE.Group();
    signGroup.position.set(px, py, pz);
    signGroup.rotation.y = angle;

    const postL = new THREE.Mesh(track(new THREE.CylinderGeometry(0.11, 0.13, 4.9, 8)), poleMat);
    postL.position.set(-1.8, 2.45, 0);
    const postR = postL.clone();
    postR.position.x = 1.8;

    const tex = track(createSignTexture(label, region.signBg, region.signBorder, region.signTextColor, maxAnisotropy));
    const board = new THREE.Mesh(
      track(new THREE.BoxGeometry(5.8, 2.15, 0.16)),
      [
        poleMat,
        poleMat,
        poleMat,
        poleMat,
        track(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.38, metalness: 0.25 })),
        track(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.38, metalness: 0.25 })),
      ]
    );
    board.position.y = 4.9;
    board.castShadow = true;
    signGroup.add(postL, postR, board);
    root.add(signGroup);
  });

  // 4. PHOTOREALISTIC ALPHA-CUTOUT FOLIAGE (NO DODECAHEDRONS OR CONES!)
  populateRealisticFlora(root, terrainSys, region, Math.floor(region.treeCount * treeMultiplier), maxAnisotropy, track);

  // 5. ROADSIDE ALPHA-CUTOUT GRASS TUFTS & SHRUBS (Forza Horizon ground-level density!)
  if (region.id !== 'sahara' && region.id !== 'wadi_rum') {
    populateRoadsideGrass(root, terrainSys, region, Math.floor(1150 * treeMultiplier), maxAnisotropy, envUniforms, track);
    populateRoadsideShrubs(root, terrainSys, region, Math.floor(240 * treeMultiplier), maxAnisotropy, track);
  }

  // 6. ORGANIC NOISE-DISPLACED BOULDERS (NO FACETED LOW-POLY ROCKS!)
  populateNaturalRocks(root, terrainSys, region, Math.floor(region.rockCount * treeMultiplier), detailTex.normalMap, track);

  // 7. REALISTIC WEATHERED ARCHITECTURE (CORRUGATED TIN ROOFS, STUCCO NORMAL MAPS, VERANDAS)
  populateRealisticBuildings(root, terrainSys, region, maxAnisotropy, contactShadowTex, track);

  // 8. SIGNATURE LANDMARKS
  const landmarks = buildLandmarks(root, terrainSys, region, track);

  // 9. LIVING TRAFFIC
  const traffic = spawnTraffic(root, terrainSys, region, contactShadowTex);

  // 10. SOARING BIRDS, RIVER BOATS & DRIFTING VALLEY MIST
  const birds = spawnBirds(root, region, track);
  const boats = spawnBoats(root, terrainSys, region, track);
  const mistPuffs = spawnValleyMist(root, terrainSys, region, track);

  // 11. DYNAMIC MONSOON PUDDLE DECALS (mirror reflections when raining / storming)
  const puddleMask = track(createPuddleMaskTexture());
  const puddleMaterial = track(
    new THREE.MeshStandardMaterial({
      color: 0xd8e8f8,
      map: puddleMask,
      alphaMap: puddleMask,
      transparent: true,
      opacity: 0.0,
      roughness: 0.05,
      metalness: 0.62,
      envMapIntensity: 2.9,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  const puddleGeo = track(new THREE.PlaneGeometry(5.6, 8.8));
  puddleGeo.rotateX(-Math.PI / 2);
  for (let i = 0; i < 48; i++) {
    const s = terrainSys.samples[Math.floor((i / 48) * roadSegs) % roadSegs];
    if (s.isBridge) continue;
    const laneShift = (Math.random() - 0.5) * (region.roadWidth * 0.56);
    const px = s.x + s.nx * laneShift;
    const pz = s.z + s.nz * laneShift;
    const puddle = new THREE.Mesh(puddleGeo, puddleMaterial);
    puddle.position.set(px, s.y + 0.115, pz);
    puddle.rotation.y = Math.atan2(s.tx, s.tz) + (Math.random() - 0.5) * 0.35;
    const sx = 0.7 + Math.random() * 0.85;
    const sz = 0.7 + Math.random() * 0.9;
    puddle.scale.set(sx, 1, sz);
    root.add(puddle);
  }

  // 12. EXPANDED BANGLADESH WORLD PROPS (Toll Plaza, Bazaar Tea Stalls, Cox's Bazar Beach, Tea Hedgerows, Brick Kilns)
  if (region.id === 'bangladesh') {
    buildBangladeshProps(root, terrainSys, region, maxAnisotropy, track);
  }

  return {
    root,
    roadMaterial,
    puddleMaterial,
    streetLightMaterials,
    traffic,
    landmarks,
    birds,
    boats,
    mistPuffs,
    contactShadowTex,
    envUniforms,
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}

function buildBangladeshProps(
  root: THREE.Group,
  terrainSys: WorldTerrainSystem,
  region: RegionConfig,
  maxAnisotropy: number,
  track: <T extends { dispose: () => void }>(item: T) => T
) {
  const samples = terrainSys.samples;
  const hw = region.roadWidth * 0.5;
  const concreteMat = track(new THREE.MeshStandardMaterial({ color: 0x7d838a, roughness: 0.90, metalness: 0.04 }));
  const canopyGreenMat = track(new THREE.MeshStandardMaterial({ color: 0x134232, roughness: 0.52, metalness: 0.28 }));
  const fasciaWhiteMat = track(new THREE.MeshStandardMaterial({ color: 0xbec5cc, roughness: 0.56, metalness: 0.12 }));
  const laneGreenGlow = track(new THREE.MeshStandardMaterial({ color: 0x4ade80, emissive: 0x22c55e, emissiveIntensity: 1.9 }));
  const lanternGlow = track(new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0xf59e0b, emissiveIntensity: 2.0 }));
  const boothGlassMat = track(new THREE.MeshPhysicalMaterial({ color: 0x102230, roughness: 0.08, metalness: 0.25, clearcoat: 1.0 }));
  const woodMat = track(new THREE.MeshStandardMaterial({ color: 0x5c3d28, roughness: 0.9 }));

  // A. Padma Approach Toll Plaza spanning highway at t ~ 0.23
  let tollSample = samples[Math.floor(0.23 * samples.length) % samples.length];
  if (tollSample.isBridge) {
    // Pick nearest non-bridge approach segment
    for (let off = 1; off < 40; off++) {
      const cand = samples[(Math.floor(0.23 * samples.length) - off + samples.length) % samples.length];
      if (!cand.isBridge) {
        tollSample = cand;
        break;
      }
    }
  }
  if (!tollSample.isBridge) {
    const tollY = terrainSys.groundHeightAt(tollSample.x, tollSample.z);
    const tg = new THREE.Group();
    tg.position.set(tollSample.x, tollY, tollSample.z);
    tg.rotation.y = Math.atan2(tollSample.tx, tollSample.tz);

    const spanW = region.roadWidth + 10.5;
    // Cantilevered twin-layer roof canopy
    const roof = new THREE.Mesh(track(new THREE.BoxGeometry(spanW, 1.3, 9.6)), canopyGreenMat);
    roof.position.y = 7.2;
    roof.castShadow = true;
    const fascia = new THREE.Mesh(track(new THREE.BoxGeometry(spanW + 0.4, 0.55, 10.0)), fasciaWhiteMat);
    fascia.position.y = 6.55;
    tg.add(roof, fascia);

    // Overhead Bangla/English toll sign board
    const signTex = track(createSignTexture('পদ্মা সেতু টোল প্লাজা', '#0c5c3a', '#facc15', '#ffffff', maxAnisotropy));
    const signMat = track(new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.35, metalness: 0.2 }));
    const signBoard = new THREE.Mesh(track(new THREE.BoxGeometry(10.2, 2.0, 0.24)), signMat);
    signBoard.position.set(0, 8.6, 4.95);
    const signBoardBack = signBoard.clone();
    signBoardBack.position.z = -4.95;
    tg.add(signBoard, signBoardBack);

    // 4 concrete support piers & glazed toll booths along road edges & outer islands (keeps main lanes wide open!)
    const pierGeo = track(new THREE.BoxGeometry(1.1, 7.2, 4.8));
    const boothGeo = track(new THREE.BoxGeometry(1.8, 3.0, 3.6));
    const islandPositions = [-(hw + 3.4), -(hw + 0.6), hw + 0.6, hw + 3.4];
    for (const ix of islandPositions) {
      const pier = new THREE.Mesh(pierGeo, concreteMat);
      pier.position.set(ix, 3.5, 0);
      pier.castShadow = true;
      tg.add(pier);
    }
    for (const bx of [-(hw + 2.0), hw + 2.0]) {
      const booth = new THREE.Mesh(boothGeo, boothGlassMat);
      booth.position.set(bx, 1.5, 0);
      tg.add(booth);
    }
    // Glowing green ETC / Fast-Lane overhead arrows
    for (const lx of [-hw * 0.5, 0, hw * 0.5]) {
      const arrow = new THREE.Mesh(track(new THREE.BoxGeometry(1.2, 0.55, 0.18)), laneGreenGlow);
      arrow.position.set(lx, 6.1, 4.85);
      const arrowB = arrow.clone();
      arrowB.position.z = -4.85;
      tg.add(arrow, arrowB);
    }
    root.add(tg);
  }

  // B. Roadside Bazaar & Tea Stalls (colorful tarpaulin awnings, benches, warm hanging lanterns)
  const tarpColors = [0x264166, 0x7c4824, 0x244f32, 0x6b2824, 0x204d4b];
  const tarpMats = tarpColors.map((hex) =>
    track(new THREE.MeshStandardMaterial({ color: hex, roughness: 0.88, side: THREE.DoubleSide }))
  );
  const tarpGeo = track(new THREE.BoxGeometry(4.8, 0.08, 3.4));
  const postGeo = track(new THREE.CylinderGeometry(0.06, 0.06, 2.7, 6));
  const benchGeo = track(new THREE.BoxGeometry(2.6, 0.14, 0.55));
  const bulbGeo = track(new THREE.SphereGeometry(0.14, 8, 8));

  for (let i = 0; i < 18; i++) {
    const s = samples[Math.floor(((i + 0.05) / 18) * samples.length) % samples.length];
    if (s.isBridge) continue;
    const side = i % 2 === 0 ? 1 : -1;
    const dist = hw + 7.2 + (i % 3) * 1.4;
    const x = s.x + s.nx * dist * side;
    const z = s.z + s.nz * dist * side;
    const y = terrainSys.groundHeightAt(x, z);
    if (region.hasWater && y < region.waterLevel + 1.0) continue;

    const sg = new THREE.Group();
    sg.position.set(x, y, z);
    sg.rotation.y = Math.atan2(s.tx, s.tz) + (side === 1 ? -Math.PI / 2 : Math.PI / 2);

    const roof = new THREE.Mesh(tarpGeo, tarpMats[i % tarpMats.length]);
    roof.position.set(0, 2.65, 0);
    roof.rotation.x = 0.16;
    roof.castShadow = true;
    sg.add(roof);

    for (const px of [-2.1, 2.1]) {
      for (const pz of [-1.4, 1.4]) {
        const p = new THREE.Mesh(postGeo, woodMat);
        p.position.set(px, 1.35, pz);
        sg.add(p);
      }
    }
    const counter = new THREE.Mesh(track(new THREE.BoxGeometry(3.8, 0.85, 0.9)), woodMat);
    counter.position.set(0, 0.42, -0.7);
    const bench = new THREE.Mesh(benchGeo, woodMat);
    bench.position.set(0, 0.48, 0.95);
    const bulb = new THREE.Mesh(bulbGeo, lanternGlow);
    bulb.position.set(0, 2.38, 0.6);
    sg.add(counter, bench, bulb);
    root.add(sg);
  }

  // C. Cox's Bazar Beach Umbrellas & Red/White Lifeguard Watchtower (southern coastline z ~ 365..385)
  const umbMats = [0x8c2929, 0x9c6e26, 0x255b7a, 0x822c40].map((hex) =>
    track(new THREE.MeshStandardMaterial({ color: hex, roughness: 0.84, side: THREE.DoubleSide }))
  );
  const umbTopGeo = track(new THREE.ConeGeometry(2.1, 0.85, 8));
  const umbPoleGeo = track(new THREE.CylinderGeometry(0.05, 0.05, 2.8, 6));
  for (let i = 0; i < 16; i++) {
    const ux = -240 + i * 32 + (Math.random() - 0.5) * 10;
    const uz = 368 + Math.random() * 17;
    if (terrainSys.roadHeightAt(ux, uz).dist < hw + 8) continue;
    const uy = terrainSys.groundHeightAt(ux, uz);
    if (uy < region.waterLevel + 0.3) continue;

    const ug = new THREE.Group();
    ug.position.set(ux, uy, uz);
    const pole = new THREE.Mesh(umbPoleGeo, woodMat);
    pole.position.y = 1.4;
    const top = new THREE.Mesh(umbTopGeo, umbMats[i % umbMats.length]);
    top.position.y = 2.75;
    top.rotation.z = (Math.random() - 0.5) * 0.14;
    top.castShadow = true;
    ug.add(pole, top);
    root.add(ug);
  }

  // Lifeguard Tower
  const towerX = 48;
  const towerZ = 374;
  if (terrainSys.roadHeightAt(towerX, towerZ).dist > hw + 7) {
    const ty = terrainSys.groundHeightAt(towerX, towerZ);
    const lg = new THREE.Group();
    lg.position.set(towerX, ty, towerZ);
    for (const sx of [-1.2, 1.2]) {
      for (const sz of [-1.2, 1.2]) {
        const leg = new THREE.Mesh(track(new THREE.CylinderGeometry(0.12, 0.16, 4.4, 6)), woodMat);
        leg.position.set(sx, 2.2, sz);
        lg.add(leg);
      }
    }
    const cabin = new THREE.Mesh(track(new THREE.BoxGeometry(3.2, 2.2, 3.2)), fasciaWhiteMat);
    cabin.position.y = 5.2;
    cabin.castShadow = true;
    const redRoof = new THREE.Mesh(track(new THREE.ConeGeometry(2.8, 1.2, 4)), umbMats[0]);
    redRoof.position.y = 6.9;
    redRoof.rotation.y = Math.PI / 4;
    lg.add(cabin, redRoof);
    root.add(lg);
  }

  // D. Sylhet / Sreemangal Northern Tea-Garden Contour Hedgerows (z < -175)
  const teaMat = track(new THREE.MeshStandardMaterial({ color: 0x2f5a29, roughness: 0.88 }));
  const hedgeGeo = track(new THREE.BoxGeometry(16, 1.05, 2.1));
  const hedgeMatrices: THREE.Matrix4[] = [];
  const hDummy = new THREE.Object3D();
  for (let row = 0; row < 28; row++) {
    const hz = -195 - row * 12;
    for (let col = -12; col <= 12; col++) {
      const hx = col * 24 + (row % 2) * 8;
      if (terrainSys.roadHeightAt(hx, hz).dist < hw + 10) continue;
      const hy = terrainSys.groundHeightAt(hx, hz);
      if (hy < 8) continue;
      hDummy.position.set(hx, hy + 0.42, hz);
      hDummy.rotation.set(0, Math.sin(hx * 0.01 + hz * 0.01) * 0.25, 0);
      hDummy.scale.set(0.9 + (Math.abs(col) % 3) * 0.25, 1, 1);
      hDummy.updateMatrix();
      hedgeMatrices.push(hDummy.matrix.clone());
    }
  }
  if (hedgeMatrices.length > 0) {
    const hedgeInst = new THREE.InstancedMesh(hedgeGeo, teaMat, hedgeMatrices.length);
    hedgeInst.receiveShadow = true;
    hedgeMatrices.forEach((m, i) => hedgeInst.setMatrixAt(i, m));
    hedgeInst.instanceMatrix.needsUpdate = true;
    root.add(hedgeInst);
  }

  // E. Distant Brick Kiln Chimneys (iconic Padma basin rural horizon silhouette)
  const brickMat = track(new THREE.MeshStandardMaterial({ color: 0x7c3b29, roughness: 0.94 }));
  const kilnCoords = [
    [-260, -90],
    [-390, 45],
    [220, 120],
    [340, 220],
    [-145, 165],
  ];
  for (const [kx, kz] of kilnCoords) {
    if (terrainSys.roadHeightAt(kx, kz).dist < hw + 28) continue;
    const ky = terrainSys.groundHeightAt(kx, kz);
    if (region.hasWater && ky < region.waterLevel + 1.0) continue;
    const kg = new THREE.Group();
    kg.position.set(kx, ky, kz);
    const base = new THREE.Mesh(track(new THREE.CylinderGeometry(8.5, 10.5, 4.2, 12)), brickMat);
    base.position.y = 2.0;
    const chimney = new THREE.Mesh(track(new THREE.CylinderGeometry(1.1, 2.35, 32, 10)), brickMat);
    chimney.position.y = 18;
    chimney.castShadow = true;
    const rim = new THREE.Mesh(track(new THREE.CylinderGeometry(1.35, 1.35, 0.7, 10)), concreteMat);
    rim.position.y = 34.2;
    kg.add(base, chimney, rim);
    root.add(kg);
  }
}

function populateRealisticFlora(
  root: THREE.Group,
  terrainSys: WorldTerrainSystem,
  region: RegionConfig,
  count: number,
  maxAnisotropy: number,
  track: <T extends { dispose: () => void }>(item: T) => T
) {
  const bark = createBarkTextures(maxAnisotropy);
  track(bark.map);
  track(bark.normalMap);

  const barkMat = track(
    new THREE.MeshStandardMaterial({
      map: bark.map,
      normalMap: bark.normalMap,
      normalScale: new THREE.Vector2(1.4, 1.4),
      color: region.treeStyle === 'eucalyptus' ? 0xb4afa4 : 0x7a6a58,
      roughness: 0.94,
    })
  );

  if (region.treeStyle === 'tropical') {
    // 55% Coconut Palms with 8 feathered curved fronds + 45% lush broadleaf mango/banyan/mangrove!
    const palmCount = Math.floor(count * 0.56);
    const broadCount = count - palmCount;

    const frondTex = track(createPalmFrondTexture(maxAnisotropy));
    const frondMat = track(
      new THREE.MeshStandardMaterial({
        map: frondTex,
        alphaTest: 0.42,
        side: THREE.DoubleSide,
        roughness: 0.62,
        metalness: 0.04,
      })
    );
    const frondGeo = track(createCurvedFrondGeometry());
    const palmTrunkGeo = track(new THREE.CylinderGeometry(0.16, 0.34, 10.6, 8, 5));
    palmTrunkGeo.translate(0, 5.3, 0);
    // Subtle graceful natural curve in palm trunk
    const pPos = palmTrunkGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pPos.count; i++) {
      const py = pPos.getY(i);
      const t = py / 10.6;
      pPos.setX(i, pPos.getX(i) + Math.sin(t * 2.2) * 0.72);
    }
    palmTrunkGeo.computeVertexNormals();

    const palmTrunks = new THREE.InstancedMesh(palmTrunkGeo, barkMat, palmCount);
    const frondTotal = palmCount * 8;
    const palmFronds = new THREE.InstancedMesh(frondGeo, frondMat, frondTotal);
    palmTrunks.castShadow = true;
    palmFronds.castShadow = true;
    palmFronds.receiveShadow = true;

    const dummy = new THREE.Object3D();
    const fDummy = new THREE.Object3D();
    const fColor = new THREE.Color();
    let placedPalm = 0;
    let placedFronds = 0;
    let att = 0;

    while (placedPalm < palmCount && att < palmCount * 14) {
      att++;
      const x = (Math.random() - 0.5) * 1480;
      const z = (Math.random() - 0.5) * 1480;
      if (terrainSys.roadHeightAt(x, z).dist < region.roadWidth * 0.5 + 8.5) continue;
      const y = terrainSys.groundHeightAt(x, z);
      if (region.hasWater && y < region.waterLevel + 0.9) continue;

      const s = 0.78 + Math.random() * 0.48;
      const rotY = Math.random() * Math.PI * 2;
      dummy.position.set(x, y - 0.25, z);
      dummy.rotation.set((Math.random() - 0.5) * 0.08, rotY, (Math.random() - 0.5) * 0.08);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      palmTrunks.setMatrixAt(placedPalm, dummy.matrix);

      // Attach 8 radially arrayed arched feathered palm fronds at curved crown apex
      const topX = x + Math.cos(rotY) * Math.sin(2.2) * 0.72 * s;
      const topZ = z - Math.sin(rotY) * Math.sin(2.2) * 0.72 * s;
      const topY = y + 10.1 * s;
      for (let f = 0; f < 8; f++) {
        const fa = (f / 8) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
        fDummy.position.set(topX, topY, topZ);
        fDummy.rotation.set(-0.18 + (f % 2) * 0.26, fa, 0);
        const fs = s * (0.88 + Math.random() * 0.22);
        fDummy.scale.set(fs, fs, fs);
        fDummy.updateMatrix();
        palmFronds.setMatrixAt(placedFronds, fDummy.matrix);
        fColor.setHex(0xd8e0cc).offsetHSL((Math.random() - 0.5) * 0.04, 0, (Math.random() - 0.5) * 0.14);
        palmFronds.setColorAt(placedFronds, fColor);
        placedFronds++;
      }
      placedPalm++;
    }
    palmTrunks.count = placedPalm;
    palmFronds.count = placedFronds;
    palmTrunks.computeBoundingSphere();
    palmFronds.computeBoundingSphere();
    root.add(palmTrunks, palmFronds);

    // Lush broadleaf canopy trees (mango, banyan, Sundarbans mangrove)
    const leafTex = track(createLeafClusterTexture(false, maxAnisotropy));
    const leafMat = track(
      new THREE.MeshStandardMaterial({
        map: leafTex,
        alphaTest: 0.44,
        side: THREE.DoubleSide,
        roughness: 0.72,
      })
    );
    const broadTrunkGeo = track(new THREE.CylinderGeometry(0.28, 0.52, 5.2, 8));
    broadTrunkGeo.translate(0, 2.6, 0);
    const broadCrownGeo = track(createCrossedClusterGeometry(4.1));
    broadCrownGeo.translate(0, 6.4, 0);

    const bTrunks = new THREE.InstancedMesh(broadTrunkGeo, barkMat, broadCount);
    const bCrowns = new THREE.InstancedMesh(broadCrownGeo, leafMat, broadCount);
    bTrunks.castShadow = true;
    bCrowns.castShadow = true;
    bCrowns.receiveShadow = true;

    let bp = 0;
    let ba = 0;
    while (bp < broadCount && ba < broadCount * 14) {
      ba++;
      const x = (Math.random() - 0.5) * 1480;
      const z = (Math.random() - 0.5) * 1480;
      if (terrainSys.roadHeightAt(x, z).dist < region.roadWidth * 0.5 + 9.5) continue;
      const y = terrainSys.groundHeightAt(x, z);
      if (region.hasWater && y < region.waterLevel + 1.0) continue;

      const s = 0.75 + Math.random() * 0.58;
      dummy.position.set(x, y - 0.25, z);
      dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
      dummy.scale.set(s, s * (0.85 + Math.random() * 0.28), s);
      dummy.updateMatrix();
      bTrunks.setMatrixAt(bp, dummy.matrix);
      bCrowns.setMatrixAt(bp, dummy.matrix);
      fColor.setHex(x < -340 ? 0x9ab094 : 0xcdd8be).offsetHSL(0, 0, (Math.random() - 0.5) * 0.16);
      bCrowns.setColorAt(bp, fColor);
      bp++;
    }
    bTrunks.count = bp;
    bCrowns.count = bp;
    bTrunks.computeBoundingSphere();
    bCrowns.computeBoundingSphere();
    root.add(bTrunks, bCrowns);
  } else if (region.treeStyle === 'conifer' || region.treeStyle === 'arctic') {
    const boughTex = track(createConiferBoughTexture(maxAnisotropy));
    const boughMat = track(
      new THREE.MeshStandardMaterial({
        map: boughTex,
        alphaTest: 0.4,
        side: THREE.DoubleSide,
        roughness: 0.78,
      })
    );
    const trunkGeo = track(new THREE.CylinderGeometry(0.18, 0.36, 9.8, 7));
    trunkGeo.translate(0, 4.9, 0);
    const tier1 = track(createConiferTierGeometry(3.3, 4.2));
    tier1.translate(0, 2.2, 0);
    const tier2 = track(createConiferTierGeometry(2.5, 3.8));
    tier2.translate(0, 5.1, 0);
    const tier3 = track(createConiferTierGeometry(1.6, 3.6));
    tier3.translate(0, 7.8, 0);

    const trunks = new THREE.InstancedMesh(trunkGeo, barkMat, count);
    const t1 = new THREE.InstancedMesh(tier1, boughMat, count);
    const t2 = new THREE.InstancedMesh(tier2, boughMat, count);
    const t3 = new THREE.InstancedMesh(tier3, boughMat, count);
    trunks.castShadow = true;
    t1.castShadow = true;
    t2.castShadow = true;
    t3.castShadow = true;

    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    let placed = 0;
    let att = 0;
    while (placed < count && att < count * 12) {
      att++;
      const x = (Math.random() - 0.5) * 1480;
      const z = (Math.random() - 0.5) * 1480;
      if (terrainSys.roadHeightAt(x, z).dist < region.roadWidth * 0.5 + 8.5) continue;
      const y = terrainSys.groundHeightAt(x, z);
      if (region.hasWater && y < region.waterLevel + 1.0) continue;

      const s = 0.78 + Math.random() * 0.65;
      dummy.position.set(x, y - 0.25, z);
      dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
      dummy.scale.set(s, s * (0.9 + Math.random() * 0.28), s);
      dummy.updateMatrix();
      trunks.setMatrixAt(placed, dummy.matrix);
      t1.setMatrixAt(placed, dummy.matrix);
      t2.setMatrixAt(placed, dummy.matrix);
      t3.setMatrixAt(placed, dummy.matrix);
      col.setHex(region.treeStyle === 'arctic' ? 0xbecfd0 : 0xc2d0c2).offsetHSL(0, 0, (Math.random() - 0.5) * 0.16);
      t1.setColorAt(placed, col);
      t2.setColorAt(placed, col);
      t3.setColorAt(placed, col);
      placed++;
    }
    trunks.count = t1.count = t2.count = t3.count = placed;
    trunks.computeBoundingSphere();
    t1.computeBoundingSphere();
    t2.computeBoundingSphere();
    t3.computeBoundingSphere();
    root.add(trunks, t1, t2, t3);
  } else {
    // Broadleaf / Sakura / Eucalyptus / Savanna crossed alpha-cutout leaf cluster trees
    const isSakura = region.treeStyle === 'sakura';
    const leafTex = track(createLeafClusterTexture(isSakura, maxAnisotropy));
    const leafMat = track(
      new THREE.MeshStandardMaterial({
        map: leafTex,
        alphaTest: 0.42,
        side: THREE.DoubleSide,
        roughness: 0.74,
      })
    );
    const trunkGeo = track(new THREE.CylinderGeometry(0.24, 0.44, 5.4, 7));
    trunkGeo.translate(0, 2.7, 0);
    const crownGeo = track(createCrossedClusterGeometry(region.treeStyle === 'savanna' ? 4.8 : 3.7));
    crownGeo.translate(0, 6.2, 0);

    const trunks = new THREE.InstancedMesh(trunkGeo, barkMat, count);
    const crowns = new THREE.InstancedMesh(crownGeo, leafMat, count);
    trunks.castShadow = true;
    crowns.castShadow = true;
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    let placed = 0;
    let att = 0;
    while (placed < count && att < count * 12) {
      att++;
      const x = (Math.random() - 0.5) * 1480;
      const z = (Math.random() - 0.5) * 1480;
      if (terrainSys.roadHeightAt(x, z).dist < region.roadWidth * 0.5 + 8.5) continue;
      const y = terrainSys.groundHeightAt(x, z);
      if (region.hasWater && y < region.waterLevel + 1.0) continue;

      const s = 0.74 + Math.random() * 0.58;
      dummy.position.set(x, y - 0.25, z);
      dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
      dummy.scale.set(s, s * (region.treeStyle === 'savanna' ? 0.65 : 0.92), s);
      dummy.updateMatrix();
      trunks.setMatrixAt(placed, dummy.matrix);
      crowns.setMatrixAt(placed, dummy.matrix);
      col.setHex(0xd4d8cf).offsetHSL(0, 0, (Math.random() - 0.5) * 0.16);
      crowns.setColorAt(placed, col);
      placed++;
    }
    trunks.count = crowns.count = placed;
    trunks.computeBoundingSphere();
    crowns.computeBoundingSphere();
    root.add(trunks, crowns);
  }
}

function populateRoadsideGrass(
  root: THREE.Group,
  terrainSys: WorldTerrainSystem,
  region: RegionConfig,
  count: number,
  maxAnisotropy: number,
  envUniforms: { uTime: { value: number }; uWetness: { value: number } },
  track: <T extends { dispose: () => void }>(item: T) => T
) {
  const grassTex = track(createGrassTuftTexture(maxAnisotropy));
  const grassMat = track(
    new THREE.MeshStandardMaterial({
      map: grassTex,
      alphaTest: 0.42,
      side: THREE.DoubleSide,
      roughness: 0.88,
    })
  );
  grassMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = envUniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float _swayH = clamp(position.y, 0.0, 1.5);
        #ifdef USE_INSTANCING
          float _phase = instanceMatrix[3][0] * 0.17 + instanceMatrix[3][2] * 0.13;
        #else
          float _phase = 0.0;
        #endif
        transformed.x += sin(uTime * 1.9 + _phase) * 0.14 * _swayH * _swayH;`
      );
  };

  // Two crossed vertical grass planes
  const gPos = [
    -1.05, 0, 0, 1.05, 0, 0, -1.05, 1.45, 0, 1.05, 1.45, 0,
    0, 0, -1.05, 0, 0, 1.05, 0, 1.45, -1.05, 0, 1.45, 1.05,
  ];
  const gUv = [0, 0, 1, 0, 0, 1, 1, 1, 0, 0, 1, 0, 0, 1, 1, 1];
  const gIdx = [0, 1, 2, 1, 3, 2, 4, 5, 6, 5, 7, 6];
  const tuftGeo = track(new THREE.BufferGeometry());
  tuftGeo.setAttribute('position', new THREE.Float32BufferAttribute(gPos, 3));
  tuftGeo.setAttribute('uv', new THREE.Float32BufferAttribute(gUv, 2));
  tuftGeo.setIndex(gIdx);
  tuftGeo.computeVertexNormals();

  const mesh = new THREE.InstancedMesh(tuftGeo, grassMat, count);
  mesh.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  const hw = region.roadWidth * 0.5;
  let placed = 0;

  for (let i = 0; i < count; i++) {
    const sIdx = Math.floor(Math.random() * terrainSys.samples.length);
    const s = terrainSys.samples[sIdx];
    if (s.isBridge) continue;
    const side = Math.random() > 0.5 ? 1 : -1;
    const dOut = hw + 0.9 + Math.random() * 16;
    const x = s.x + s.nx * dOut * side + (Math.random() - 0.5) * 4;
    const z = s.z + s.nz * dOut * side + (Math.random() - 0.5) * 4;
    const y = terrainSys.groundHeightAt(x, z);
    if (region.hasWater && y < region.waterLevel + 0.6) continue;

    const sc = 0.68 + Math.random() * 0.68;
    dummy.position.set(x, y - 0.08, z);
    dummy.rotation.set(0, Math.random() * Math.PI, 0);
    dummy.scale.set(sc, sc * (0.75 + Math.random() * 0.5), sc);
    dummy.updateMatrix();
    mesh.setMatrixAt(placed, dummy.matrix);
    col.setHex(region.id === 'arctic' ? 0xcad6d6 : 0xd0d8c0).offsetHSL(0, 0, (Math.random() - 0.5) * 0.16);
    mesh.setColorAt(placed, col);
    placed++;
  }
  mesh.count = placed;
  mesh.computeBoundingSphere();
  root.add(mesh);
}

function populateRoadsideShrubs(
  root: THREE.Group,
  terrainSys: WorldTerrainSystem,
  region: RegionConfig,
  count: number,
  maxAnisotropy: number,
  track: <T extends { dispose: () => void }>(item: T) => T
) {
  const leafTex = track(createLeafClusterTexture(region.treeStyle === 'sakura', maxAnisotropy));
  const shrubMat = track(
    new THREE.MeshStandardMaterial({
      map: leafTex,
      alphaTest: 0.44,
      side: THREE.DoubleSide,
      roughness: 0.78,
    })
  );
  const shrubGeo = track(createCrossedClusterGeometry(1.55));
  const inst = new THREE.InstancedMesh(shrubGeo, shrubMat, count);
  inst.castShadow = true;
  inst.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  const hw = region.roadWidth * 0.5;
  let placed = 0;

  for (let i = 0; i < count; i++) {
    const s = terrainSys.samples[Math.floor(Math.random() * terrainSys.samples.length)];
    if (s.isBridge) continue;
    const side = Math.random() > 0.5 ? 1 : -1;
    const dOut = hw + 3.2 + Math.random() * 14;
    const x = s.x + s.nx * dOut * side + (Math.random() - 0.5) * 3;
    const z = s.z + s.nz * dOut * side + (Math.random() - 0.5) * 3;
    const y = terrainSys.groundHeightAt(x, z);
    if (region.hasWater && y < region.waterLevel + 0.7) continue;

    const sc = 0.75 + Math.random() * 0.85;
    dummy.position.set(x, y + 0.45 * sc, z);
    dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
    dummy.scale.set(sc * 1.25, sc * 0.82, sc * 1.25);
    dummy.updateMatrix();
    inst.setMatrixAt(placed, dummy.matrix);
    col.setHex(region.id === 'arctic' ? 0xb8c9c9 : 0xc2d0b4).offsetHSL(0, 0, (Math.random() - 0.5) * 0.14);
    inst.setColorAt(placed, col);
    placed++;
  }
  inst.count = placed;
  inst.computeBoundingSphere();
  root.add(inst);
}

function populateNaturalRocks(
  root: THREE.Group,
  terrainSys: WorldTerrainSystem,
  region: RegionConfig,
  count: number,
  rockNormalMap: THREE.CanvasTexture,
  track: <T extends { dispose: () => void }>(item: T) => T
) {
  const geo = track(createNaturalBoulderGeometry());
  const mat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      normalMap: rockNormalMap,
      normalScale: new THREE.Vector2(1.4, 1.4),
      roughness: 0.92,
      metalness: 0.03,
    })
  );
  const rocks = new THREE.InstancedMesh(geo, mat, count);
  rocks.castShadow = true;
  rocks.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const baseColor = new THREE.Color(
    region.id === 'grand_canyon' || region.id === 'wadi_rum' || region.id === 'outback'
      ? '#7c412d'
      : region.id === 'sahara'
      ? '#9b744b'
      : '#606466'
  );
  const c = new THREE.Color();

  let placed = 0;
  let attempts = 0;
  while (placed < count && attempts < count * 8) {
    attempts++;
    const x = (Math.random() - 0.5) * 1450;
    const z = (Math.random() - 0.5) * 1450;
    if (terrainSys.roadHeightAt(x, z).dist < region.roadWidth * 0.5 + 8.0) continue;
    const y = terrainSys.groundHeightAt(x, z);
    if (region.hasWater && y < region.waterLevel - 0.8) continue;

    const sx = 0.8 + Math.random() * 3.1;
    const sy = 0.5 + Math.random() * 2.0;
    const sz = 0.8 + Math.random() * 2.8;
    dummy.position.set(x, y + sy * 0.3, z);
    dummy.rotation.set(Math.random() * 0.3, Math.random() * Math.PI * 2, Math.random() * 0.3);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    rocks.setMatrixAt(placed, dummy.matrix);
    c.copy(baseColor).offsetHSL(0, 0, (Math.random() - 0.5) * 0.16);
    rocks.setColorAt(placed, c);
    placed++;
  }

  rocks.count = placed;
  rocks.computeBoundingSphere();
  root.add(rocks);
}

function populateRealisticBuildings(
  root: THREE.Group,
  terrainSys: WorldTerrainSystem,
  region: RegionConfig,
  maxAnisotropy: number,
  contactShadowTex: THREE.CanvasTexture,
  track: <T extends { dispose: () => void }>(item: T) => T
) {
  const wallTex = createBuildingFacadeTexture(
    region.id === 'swiss_alps' ? '#6c4f38' : region.id === 'bangladesh' ? '#bfb5a8' : '#aba59a',
    region.id === 'bangladesh' ? '#182430' : '#1f2b36',
    maxAnisotropy
  );
  track(wallTex.map);
  track(wallTex.normalMap);

  const wallMat = track(
    new THREE.MeshStandardMaterial({
      map: wallTex.map,
      normalMap: wallTex.normalMap,
      normalScale: new THREE.Vector2(1.55, 1.55),
      roughness: 0.88,
      metalness: 0.02,
    })
  );

  const brickTrimMat = track(new THREE.MeshStandardMaterial({ color: 0x6f4030, roughness: 0.94 }));
  const railingMat = track(new THREE.MeshStandardMaterial({ color: 0x2a2f36, metalness: 0.72, roughness: 0.42 }));
  const acUnitMat = track(new THREE.MeshStandardMaterial({ color: 0xc2c6cc, roughness: 0.56, metalness: 0.25 }));
  const windowGlowMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffd796,
      emissive: 0xffaa44,
      emissiveIntensity: 0.15,
      roughness: 0.25,
    })
  );

  const tinRoof = createTinRoofTextures(maxAnisotropy);
  track(tinRoof.map);
  track(tinRoof.normalMap);
  const tinRoofMat = track(
    new THREE.MeshStandardMaterial({
      map: tinRoof.map,
      normalMap: tinRoof.normalMap,
      normalScale: new THREE.Vector2(1.85, 1.85),
      metalness: 0.54,
      roughness: 0.46,
    })
  );

  const terraRoofMat = track(new THREE.MeshStandardMaterial({ color: 0x733524, roughness: 0.88 }));
  const alpineRoofMat = track(new THREE.MeshStandardMaterial({ color: 0x342620, roughness: 0.88 }));
  const timberTex = track(createTimberTexture(maxAnisotropy));
  const timberMat = track(new THREE.MeshStandardMaterial({ map: timberTex, roughness: 0.88 }));
  const concreteCapMat = track(new THREE.MeshStandardMaterial({ color: 0x868c94, roughness: 0.92 }));
  const waterTankMat = track(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.42, metalness: 0.22 }));
  const woodPostMat = track(new THREE.MeshStandardMaterial({ color: 0x4b3b2c, roughness: 0.92 }));
  const plinthMat = track(new THREE.MeshStandardMaterial({ color: 0x5d574f, roughness: 0.96 }));
  const doorMat = track(new THREE.MeshStandardMaterial({ color: 0x3e2a1d, roughness: 0.82 }));

  const shadowMat = track(
    new THREE.MeshBasicMaterial({ map: contactShadowTex, transparent: true, opacity: 0.55, depthWrite: false })
  );

  // Helper: authentic pitched gable roof ExtrudeGeometry (replaces unrealistic pyramid cones!)
  const makeGableRoof = (w: number, d: number, peakH: number, mat: THREE.Material) => {
    const hw = w * 0.5 + 0.65;
    const shape = new THREE.Shape();
    shape.moveTo(-hw, 0);
    shape.lineTo(0, peakH);
    shape.lineTo(hw, 0);
    shape.closePath();
    const g = track(new THREE.ExtrudeGeometry(shape, { depth: d + 1.3, bevelEnabled: false }));
    g.center();
    const mesh = new THREE.Mesh(g, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  };

  for (let i = 0; i < region.buildingCount; i++) {
    const t = ((i + 0.15) / region.buildingCount + Math.random() * 0.01) % 1;
    const s = terrainSys.samples[Math.floor(t * terrainSys.samples.length)];
    if (s.isBridge) continue;
    const side = i % 2 === 0 ? 1 : -1;
    const dist = region.roadWidth * 0.5 + 16 + Math.random() * 34;
    const x = s.x + s.nx * dist * side;
    const z = s.z + s.nz * dist * side;
    const y = terrainSys.groundHeightAt(x, z);
    if (region.hasWater && y < region.waterLevel + 1.2) continue;

    const g = new THREE.Group();
    const w = 6.4 + Math.random() * 5.2;
    const d = 5.8 + Math.random() * 4.4;
    const isModernBD = region.id === 'bangladesh' && i % 3 === 0;
    const h = isModernBD ? 8.2 + Math.random() * 7.2 : region.id === 'bangladesh' ? 4.0 + Math.random() * 2.8 : 5.2 + Math.random() * 4.6;

    // Raised weathered masonry plinth foundation + front entrance steps
    const plinth = new THREE.Mesh(track(new THREE.BoxGeometry(w + 1.3, 0.72, d + 2.0)), plinthMat);
    plinth.position.y = 0.25;
    plinth.receiveShadow = true;
    const step1 = new THREE.Mesh(track(new THREE.BoxGeometry(2.4, 0.28, 0.85)), concreteCapMat);
    step1.position.set(0, 0.14, d * 0.5 + 1.32);
    g.add(plinth, step1);

    // Main plastered/timber structural shell
    const body = new THREE.Mesh(
      track(new THREE.BoxGeometry(w, h, d)),
      region.id === 'swiss_alps' ? timberMat : wallMat
    );
    body.position.y = 0.55 + h * 0.5;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    // Brick/concrete corner structural pilasters for crisp architectural silhouette
    for (const cx of [-w * 0.5, w * 0.5]) {
      for (const cz of [-d * 0.5, d * 0.5]) {
        const pilaster = new THREE.Mesh(track(new THREE.BoxGeometry(0.32, h + 0.08, 0.32)), brickTrimMat);
        pilaster.position.set(cx, 0.55 + h * 0.5, cz);
        g.add(pilaster);
      }
    }

    // Recessed wooden front doorway
    const doorFrame = new THREE.Mesh(track(new THREE.BoxGeometry(1.38, 2.35, 0.18)), concreteCapMat);
    doorFrame.position.set(0, 1.72, d * 0.5 + 0.03);
    const doorLeaf = new THREE.Mesh(track(new THREE.BoxGeometry(1.12, 2.15, 0.16)), doorMat);
    doorLeaf.position.set(0, 1.66, d * 0.5 + 0.06);
    g.add(doorFrame, doorLeaf);

    // Warm lit interior window pane accents flanking front facade
    if (i % 2 === 0) {
      for (const wx of [-w * 0.3, w * 0.3]) {
        const lit = new THREE.Mesh(track(new THREE.PlaneGeometry(1.05, 0.92)), windowGlowMat);
        lit.position.set(wx, 2.15, d * 0.5 + 0.05);
        g.add(lit);
      }
    }

    if (isModernBD) {
      // Authentic South Asian concrete rooftop: parapet, stairwell penthouse, dual water tanks, AC compressor & balcony rails!
      const slab = new THREE.Mesh(track(new THREE.BoxGeometry(w + 0.65, 0.3, d + 0.65)), concreteCapMat);
      slab.position.y = 0.55 + h + 0.15;
      const pFront = new THREE.Mesh(track(new THREE.BoxGeometry(w + 0.65, 0.85, 0.26)), wallMat);
      pFront.position.set(0, 0.55 + h + 0.62, d * 0.5 + 0.18);
      const pBack = pFront.clone();
      pBack.position.z = -d * 0.5 - 0.18;
      const pLeft = new THREE.Mesh(track(new THREE.BoxGeometry(0.26, 0.85, d + 0.45)), wallMat);
      pLeft.position.set(-w * 0.5 - 0.18, 0.55 + h + 0.62, 0);
      const pRight = pLeft.clone();
      pRight.position.x = w * 0.5 + 0.18;
      // Rooftop stairwell room (chhad er room)
      const stair = new THREE.Mesh(track(new THREE.BoxGeometry(2.6, 2.35, 2.8)), wallMat);
      stair.position.set(-w * 0.22, 0.55 + h + 1.35, -d * 0.14);
      stair.castShadow = true;
      const stairCap = new THREE.Mesh(track(new THREE.BoxGeometry(2.9, 0.2, 3.1)), concreteCapMat);
      stairCap.position.set(-w * 0.22, 0.55 + h + 2.58, -d * 0.14);
      // Black cylindrical overhead water tank on concrete stand
      const tank = new THREE.Mesh(track(new THREE.CylinderGeometry(0.62, 0.62, 1.38, 16)), waterTankMat);
      tank.position.set(w * 0.24, 0.55 + h + 1.25, -d * 0.2);
      const tankStand = new THREE.Mesh(track(new THREE.BoxGeometry(1.15, 0.5, 1.15)), concreteCapMat);
      tankStand.position.set(w * 0.24, 0.55 + h + 0.45, -d * 0.2);
      // Concrete balcony slab + dark steel railing + wall AC outdoor unit
      const ledge = new THREE.Mesh(track(new THREE.BoxGeometry(w * 0.72, 0.24, 1.25)), concreteCapMat);
      ledge.position.set(0, 0.55 + h * 0.50, d * 0.5 + 0.58);
      const balRail = new THREE.Mesh(track(new THREE.BoxGeometry(w * 0.70, 0.75, 0.08)), railingMat);
      balRail.position.set(0, 0.55 + h * 0.50 + 0.48, d * 0.5 + 1.15);
      const acBox = new THREE.Mesh(track(new THREE.BoxGeometry(0.82, 0.56, 0.36)), acUnitMat);
      acBox.position.set(w * 0.34, 0.55 + h * 0.65, d * 0.5 + 0.19);
      g.add(slab, pFront, pBack, pLeft, pRight, stair, stairCap, tank, tankStand, ledge, balRail, acBox);
    } else {
      // True pitched gable roof with metallic ridge cap & overhanging fascia!
      const roofMat =
        region.id === 'bangladesh' ? (Math.random() > 0.28 ? tinRoofMat : terraRoofMat) : alpineRoofMat;
      const peakH = region.id === 'swiss_alps' ? 2.6 : 2.05;
      const roof = makeGableRoof(w, d, peakH, roofMat);
      roof.position.y = 0.55 + h + peakH * 0.5 - 0.08;
      // Ridge cap beam sealing the roof peak
      const ridgeCap = new THREE.Mesh(track(new THREE.BoxGeometry(0.32, 0.18, d + 1.38)), brickTrimMat);
      ridgeCap.position.y = 0.55 + h + peakH - 0.04;
      g.add(roof, ridgeCap);

      // Front veranda awning, timber columns & low horizontal porch rail
      const awning = new THREE.Mesh(track(new THREE.BoxGeometry(w + 0.6, 0.14, 1.95)), roofMat);
      awning.position.set(0, 0.55 + h * 0.68, d * 0.5 + 0.85);
      awning.rotation.x = 0.2;
      g.add(awning);
      for (const px of [-w * 0.42, 0, w * 0.42]) {
        const col = new THREE.Mesh(track(new THREE.CylinderGeometry(0.085, 0.095, h * 0.65, 8)), woodPostMat);
        col.position.set(px, 0.55 + h * 0.32, d * 0.5 + 1.44);
        g.add(col);
      }
      const porchRailL = new THREE.Mesh(track(new THREE.BoxGeometry(w * 0.34, 0.09, 0.09)), woodPostMat);
      porchRailL.position.set(-w * 0.27, 1.38, d * 0.5 + 1.44);
      const porchRailR = porchRailL.clone();
      porchRailR.position.x = w * 0.27;
      g.add(porchRailL, porchRailR);
    }

    // Low weathered perimeter boundary wall on larger village plots
    if (i % 3 === 1 && region.id === 'bangladesh') {
      const fWallL = new THREE.Mesh(track(new THREE.BoxGeometry(w * 0.48, 1.15, 0.28)), brickTrimMat);
      fWallL.position.set(-w * 0.36, 0.55, d * 0.5 + 2.8);
      const fWallR = fWallL.clone();
      fWallR.position.x = w * 0.36;
      g.add(fWallL, fWallR);
    }

    const sh = new THREE.Mesh(track(new THREE.PlaneGeometry(w * 1.72, d * 1.72)), shadowMat);
    sh.rotation.x = -Math.PI / 2;
    sh.position.y = 0.05;
    g.add(sh);

    g.position.set(x, y - 0.12, z);
    g.rotation.y = Math.atan2(s.tx, s.tz) + (Math.random() - 0.5) * 0.28;
    root.add(g);
  }

  // Stepped Dhaka commercial skyline across the Padma River (setbacks + glass crowns + red aviation lights)
  if (region.id === 'bangladesh') {
    const towerTex = createBuildingFacadeTexture('#4d5b69', '#5a87b5', maxAnisotropy);
    track(towerTex.map);
    track(towerTex.normalMap);
    const towerMat = track(
      new THREE.MeshStandardMaterial({
        map: towerTex.map,
        normalMap: towerTex.normalMap,
        metalness: 0.62,
        roughness: 0.24,
        envMapIntensity: 1.5,
      })
    );
    const beaconMat = track(new THREE.MeshBasicMaterial({ color: 0xff3b30 }));
    for (let i = 0; i < 18; i++) {
      const tx = 640 + Math.random() * 165;
      const tz = -270 + (i - 9) * 28;
      const th = 32 + Math.random() * 72;
      const tw = 15 + Math.random() * 16;
      const baseY = terrainSys.groundHeightAt(tx, tz) - 3;

      const tower = new THREE.Mesh(track(new THREE.BoxGeometry(tw, th, tw)), towerMat);
      tower.position.set(tx, baseY + th * 0.5, tz);
      const crown = new THREE.Mesh(track(new THREE.BoxGeometry(tw * 0.68, th * 0.2, tw * 0.68)), towerMat);
      crown.position.set(tx, baseY + th + th * 0.1, tz);
      root.add(tower, crown);
      if (th > 62) {
        const spire = new THREE.Mesh(track(new THREE.CylinderGeometry(0.18, 0.35, 14, 6)), concreteCapMat);
        spire.position.set(tx, baseY + th * 1.2 + 7, tz);
        const light = new THREE.Mesh(track(new THREE.SphereGeometry(0.65, 6, 6)), beaconMat);
        light.position.set(tx, baseY + th * 1.2 + 14.2, tz);
        root.add(spire, light);
      }
    }
  }
}

function buildLandmarks(
  root: THREE.Group,
  terrainSys: WorldTerrainSystem,
  region: RegionConfig,
  track: <T extends { dispose: () => void }>(item: T) => T
): LandmarkInstance[] {
  const results: LandmarkInstance[] = [];
  const terraMat = track(new THREE.MeshStandardMaterial({ color: 0x8f4330, roughness: 0.86 }));
  const creamMat = track(new THREE.MeshStandardMaterial({ color: 0xd9d2c5, roughness: 0.82 }));
  const toriiMat = track(new THREE.MeshStandardMaterial({ color: 0xb32020, roughness: 0.45 }));
  const rockMat = track(new THREE.MeshStandardMaterial({ color: 0x86422c, roughness: 0.92 }));

  const beaconMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.36,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );

  for (const lm of region.landmarks) {
    const sIdx = Math.floor(lm.t * terrainSys.samples.length) % terrainSys.samples.length;
    const s = terrainSys.samples[sIdx];
    const x = s.x + s.nx * lm.sideOffset;
    const z = s.z + s.nz * lm.sideOffset;
    const y = s.isBridge ? s.y : terrainSys.groundHeightAt(x, z);

    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = Math.atan2(s.tx, s.tz);

    if (lm.kind === 'mosque') {
      const hall = new THREE.Mesh(track(new THREE.BoxGeometry(22, 7.5, 16)), terraMat);
      hall.position.y = 3.75;
      hall.castShadow = true;
      g.add(hall);
      for (const dx of [-6.5, 0, 6.5]) {
        for (const dz of [-4, 4]) {
          const dome = new THREE.Mesh(track(new THREE.SphereGeometry(2.6, 18, 12)), creamMat);
          dome.scale.y = 0.72;
          dome.position.set(dx, 8.2, dz);
          g.add(dome);
        }
      }
      for (const cx of [-11, 11]) {
        for (const cz of [-8, 8]) {
          const turret = new THREE.Mesh(track(new THREE.CylinderGeometry(1.1, 1.35, 11.2, 12)), terraMat);
          turret.position.set(cx, 5.6, cz);
          g.add(turret);
        }
      }
    } else if (lm.kind === 'torii') {
      const pillarL = new THREE.Mesh(track(new THREE.CylinderGeometry(0.65, 0.75, 13, 14)), toriiMat);
      pillarL.position.set(-7.5, 6.5, 0);
      const pillarR = pillarL.clone();
      pillarR.position.x = 7.5;
      const topBeam = new THREE.Mesh(track(new THREE.BoxGeometry(21, 1.2, 1.4)), toriiMat);
      topBeam.position.set(0, 12.6, 0);
      const midBeam = new THREE.Mesh(track(new THREE.BoxGeometry(18, 0.85, 0.9)), toriiMat);
      midBeam.position.set(0, 9.6, 0);
      g.add(pillarL, pillarR, topBeam, midBeam);
    } else if (lm.kind === 'rock_arch') {
      const arch = new THREE.Mesh(track(new THREE.TorusGeometry(14, 3.4, 12, 28, Math.PI)), rockMat);
      arch.position.y = 1.0;
      arch.castShadow = true;
      g.add(arch);
    } else if (lm.kind === 'monolith') {
      const mono = new THREE.Mesh(track(createNaturalBoulderGeometry()), rockMat);
      mono.scale.set(34, 12, 20);
      mono.position.y = 10;
      g.add(mono);
    } else if (lm.kind === 'tea_pavilion' || lm.kind === 'viewpoint') {
      const deck = new THREE.Mesh(track(new THREE.BoxGeometry(9, 0.8, 9)), creamMat);
      deck.position.y = 0.4;
      const roof = new THREE.Mesh(track(new THREE.ConeGeometry(7.2, 3.0, 4)), terraMat);
      roof.position.y = 6.2;
      roof.rotation.y = Math.PI / 4;
      g.add(deck, roof);
      for (const sx of [-3.6, 3.6]) {
        for (const sz of [-3.6, 3.6]) {
          const post = new THREE.Mesh(track(new THREE.CylinderGeometry(0.18, 0.18, 5.2, 8)), terraMat);
          post.position.set(sx, 2.8, sz);
          g.add(post);
        }
      }
    }

    const ring = new THREE.Mesh(
      track(new THREE.CylinderGeometry(4.2, 4.2, 16, 20, 1, true)),
      beaconMat.clone()
    );
    ring.position.set(s.x, (s.isBridge ? s.y : terrainSys.groundHeightAt(s.x, s.z)) + 8, s.z);
    root.add(g, ring);

    results.push({
      id: lm.id,
      position: new THREE.Vector3(s.x, s.y, s.z),
      beaconRing: ring,
      discovered: false,
    });
  }

  return results;
}

function spawnTraffic(
  root: THREE.Group,
  terrainSys: WorldTerrainSystem,
  region: RegionConfig,
  contactShadowTex: THREE.CanvasTexture
): TrafficVehicle[] {
  const traffic: TrafficVehicle[] = [];
  const count = region.isBangladesh ? 14 : 9;
  const sideSign = region.trafficSide === 'left' ? -1 : 1;

  for (let i = 0; i < count; i++) {
    const t = i / count;
    const direction: 1 | -1 = i % 2 === 0 ? 1 : -1;
    const laneOffset = sideSign * direction * (region.roadWidth * 0.24);

    let variant: 'sedan' | 'cng' | 'bus' | 'truck' = 'sedan';
    if (region.isBangladesh) {
      if (i % 4 === 0) variant = 'cng';
      else if (i % 5 === 1) variant = 'bus';
      else if (i % 7 === 2) variant = 'truck';
    } else if (i % 5 === 0) {
      variant = 'truck';
    }

    const col = region.trafficPalette[i % region.trafficPalette.length];
    const built = createTrafficVehicleMesh(variant, col, contactShadowTex);
    root.add(built.group);

    traffic.push({
      mesh: built.group,
      t,
      speed: variant === 'cng' ? 11 + Math.random() * 4 : variant === 'bus' ? 14 + Math.random() * 4 : 18 + Math.random() * 8,
      direction,
      laneOffset,
      headMat: built.headMat,
      wheelMeshes: built.wheelMeshes,
    });
  }
  return traffic;
}

function spawnBirds(
  root: THREE.Group,
  region: RegionConfig,
  track: <T extends { dispose: () => void }>(item: T) => T
): BirdActor[] {
  const birds: BirdActor[] = [];
  const mat = track(new THREE.MeshBasicMaterial({ color: region.birdColor, side: THREE.DoubleSide }));
  const wingGeo = track(new THREE.PlaneGeometry(1.4, 0.42));

  for (let i = 0; i < region.birdCount; i++) {
    const g = new THREE.Group();
    const lw = new THREE.Mesh(wingGeo, mat);
    lw.position.x = -0.7;
    const rw = new THREE.Mesh(wingGeo, mat);
    rw.position.x = 0.7;
    g.add(lw, rw);
    root.add(g);

    birds.push({
      group: g,
      leftWing: lw,
      rightWing: rw,
      center: new THREE.Vector3((Math.random() - 0.5) * 480, 0, (Math.random() - 0.5) * 480),
      radius: 36 + Math.random() * 80,
      speed: 0.25 + Math.random() * 0.28,
      phase: Math.random() * Math.PI * 2,
      altitude: 42 + Math.random() * 55,
    });
  }
  return birds;
}

function spawnBoats(
  root: THREE.Group,
  terrainSys: WorldTerrainSystem,
  region: RegionConfig,
  track: <T extends { dispose: () => void }>(item: T) => T
): BoatActor[] {
  const boats: BoatActor[] = [];
  if (!region.hasWater || region.boatCount <= 0) return boats;

  const hullMat = track(new THREE.MeshStandardMaterial({ color: 0x3b2618, roughness: 0.88 }));
  const canopyMat = track(new THREE.MeshStandardMaterial({ color: 0x9e7a4c, roughness: 0.92 }));

  for (let i = 0; i < region.boatCount; i++) {
    const g = new THREE.Group();
    const hull = new THREE.Mesh(track(new THREE.BoxGeometry(2.2, 0.9, 7.6)), hullMat);
    hull.position.y = 0.4;
    const arch = new THREE.Mesh(
      track(new THREE.CylinderGeometry(1.15, 1.15, 3.6, 10, 1, false, 0, Math.PI)),
      canopyMat
    );
    arch.rotation.z = Math.PI / 2;
    arch.rotation.y = Math.PI / 2;
    arch.position.y = 0.85;
    g.add(hull, arch);

    let bx = 0;
    let bz = 440 + Math.random() * 110;
    if (region.id === 'bangladesh') {
      if (i % 3 === 0) {
        bx = 340 + Math.random() * 240;
        bz = -125 + (Math.random() - 0.5) * 65;
      } else {
        bx = (Math.random() - 0.5) * 640;
        bz = 435 + Math.random() * 140;
      }
    } else if (region.id === 'swiss_alps') {
      bx = -210 + (Math.random() - 0.5) * 90;
      bz = 80 + (Math.random() - 0.5) * 90;
    } else if (region.id === 'japan_hakone') {
      bx = 160 + (Math.random() - 0.5) * 70;
      bz = 30 + (Math.random() - 0.5) * 70;
    } else {
      bx = (Math.random() - 0.5) * 180;
      bz = 420 + Math.random() * 90;
    }

    g.position.set(bx, region.waterLevel + 0.15, bz);
    root.add(g);
    boats.push({
      group: g,
      baseX: bx,
      baseZ: bz,
      driftX: Math.random() > 0.5 ? 24 : 8,
      driftZ: Math.random() > 0.5 ? 8 : 20,
      speed: 0.18 + Math.random() * 0.16,
      phase: Math.random() * Math.PI * 2,
    });
  }
  return boats;
}

function spawnValleyMist(
  root: THREE.Group,
  terrainSys: WorldTerrainSystem,
  region: RegionConfig,
  track: <T extends { dispose: () => void }>(item: T) => T
): MistPuffActor[] {
  const puffs: MistPuffActor[] = [];
  const shouldMist =
    region.id === 'bangladesh' ||
    region.id === 'swiss_alps' ||
    region.id === 'japan_hakone' ||
    region.id === 'patagonia' ||
    region.id === 'arctic';
  if (!shouldMist) return puffs;

  const mistTex = track(createMistCloudTexture());
  const mistMat = track(
    new THREE.MeshBasicMaterial({
      map: mistTex,
      transparent: true,
      opacity: region.id === 'bangladesh' ? 0.34 : 0.4,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const mistGeo = track(new THREE.PlaneGeometry(165, 92));

  const count = region.id === 'bangladesh' ? 22 : 18;
  for (let i = 0; i < count; i++) {
    const mx = (Math.random() - 0.5) * 980;
    // Concentrate Bangladesh mist over Sajek / Bandarban / Sylhet northern hills
    const mz = region.id === 'bangladesh' ? -140 - Math.random() * 440 : (Math.random() - 0.5) * 920;
    const my = terrainSys.groundHeightAt(mx, mz) + 12 + Math.random() * 24;

    const mesh = new THREE.Mesh(mistGeo, mistMat);
    mesh.position.set(mx, my, mz);
    mesh.rotation.x = -Math.PI / 2 + (Math.random() - 0.5) * 0.28;
    mesh.rotation.z = Math.random() * Math.PI * 2;
    const sc = 0.8 + Math.random() * 0.9;
    mesh.scale.set(sc, sc, 1);
    root.add(mesh);

    puffs.push({
      mesh,
      baseX: mx,
      baseY: my,
      baseZ: mz,
      driftRange: 30 + Math.random() * 55,
      speed: 0.08 + Math.random() * 0.09,
      phase: Math.random() * Math.PI * 2,
    });
  }
  return puffs;
}

