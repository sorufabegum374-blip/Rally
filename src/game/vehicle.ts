import * as THREE from 'three';
import { CarPaintSwatch } from './types';
import {
  createBrakeRotorTexture,
  createCarbonFiberTextures,
  createHoneycombTexture,
  createLicensePlateTexture,
  createMetallicFlakeNormalMap,
  createTireSidewallTexture,
  createTireTreadNormalMap,
} from './textures';

export interface HeroCarRig {
  root: THREE.Group;
  bodyGroup: THREE.Group; // pitches/rolls on suspension
  wheels: THREE.Group[]; // 4 wheel spin groups
  frontSteerPivots: THREE.Group[]; // FL, FR steering pivots
  steeringWheel: THREE.Mesh;
  paintMaterial: THREE.MeshPhysicalMaterial;
  tailLightMaterial: THREE.MeshStandardMaterial;
  headLightMaterial: THREE.MeshStandardMaterial;
  rotorMaterial: THREE.MeshStandardMaterial;
  headLights: THREE.SpotLight[];
  nitroFlames: THREE.Mesh[];
  backfireFlashes: THREE.Mesh[];
  applyPaint: (swatch: CarPaintSwatch) => void;
  setLightsNight: (isNight: boolean) => void;
  setBrakeGlow: (heat: number) => void;
}

function smoothStep(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

interface BodyStation {
  z: number; // longitudinal coordinate (-2.28 front nose to +2.24 rear tail)
  halfWidth: number; // outer widest half-width
  lowerY: number; // rocker/underbody edge height
  beltY: number; // shoulder / fender crest height
  centerY: number; // hood / engine-deck center height (creates sculpted fender valleys!)
  tumblehome: number; // inward curve of upper shoulder
  noseRound: number; // rounding factor across nose/tail
}

// Parametric multi-station lofted supercar shell (smooth doubly-curved organic bodywork!)
function createSculptedSupercarBody(): THREE.BufferGeometry {
  const stations: BodyStation[] = [
    // Low pointed aerodynamic nose & front bumper
    { z: -2.28, halfWidth: 0.44, lowerY: 0.24, beltY: 0.40, centerY: 0.41, tumblehome: 0.14, noseRound: 0.28 },
    { z: -2.18, halfWidth: 0.72, lowerY: 0.20, beltY: 0.50, centerY: 0.46, tumblehome: 0.15, noseRound: 0.20 },
    { z: -2.02, halfWidth: 0.90, lowerY: 0.19, beltY: 0.62, centerY: 0.54, tumblehome: 0.14, noseRound: 0.12 },
    { z: -1.80, halfWidth: 0.98, lowerY: 0.19, beltY: 0.75, centerY: 0.64, tumblehome: 0.12, noseRound: 0.08 },
    // Front wheel arch peak (muscular raised front fenders framing sunken hood)
    { z: -1.56, halfWidth: 1.03, lowerY: 0.19, beltY: 0.85, centerY: 0.70, tumblehome: 0.11, noseRound: 0.05 },
    { z: -1.36, halfWidth: 1.05, lowerY: 0.19, beltY: 0.89, centerY: 0.74, tumblehome: 0.10, noseRound: 0.04 },
    { z: -1.14, halfWidth: 1.03, lowerY: 0.19, beltY: 0.86, centerY: 0.78, tumblehome: 0.10, noseRound: 0.03 },
    { z: -0.92, halfWidth: 0.98, lowerY: 0.19, beltY: 0.84, centerY: 0.82, tumblehome: 0.09, noseRound: 0.02 },
    // A-pillar cowl & sculpted pinched aero doors (waist narrows for dramatic supercar hips!)
    { z: -0.68, halfWidth: 0.95, lowerY: 0.18, beltY: 0.86, centerY: 0.84, tumblehome: 0.09, noseRound: 0.02 },
    { z: -0.35, halfWidth: 0.92, lowerY: 0.18, beltY: 0.87, centerY: 0.84, tumblehome: 0.10, noseRound: 0.02 },
    { z: 0.02, halfWidth: 0.90, lowerY: 0.18, beltY: 0.88, centerY: 0.85, tumblehome: 0.11, noseRound: 0.02 },
    { z: 0.38, halfWidth: 0.94, lowerY: 0.18, beltY: 0.91, centerY: 0.87, tumblehome: 0.12, noseRound: 0.02 },
    // Aggressive side intake kick-out into widebody rear haunches!
    { z: 0.72, halfWidth: 1.01, lowerY: 0.19, beltY: 0.95, centerY: 0.90, tumblehome: 0.13, noseRound: 0.03 },
    { z: 1.04, halfWidth: 1.06, lowerY: 0.19, beltY: 0.99, centerY: 0.92, tumblehome: 0.14, noseRound: 0.04 },
    // Rear wheel arch peak
    { z: 1.38, halfWidth: 1.08, lowerY: 0.19, beltY: 1.00, centerY: 0.91, tumblehome: 0.14, noseRound: 0.04 },
    { z: 1.68, halfWidth: 1.04, lowerY: 0.21, beltY: 0.97, centerY: 0.88, tumblehome: 0.14, noseRound: 0.06 },
    { z: 1.96, halfWidth: 0.97, lowerY: 0.26, beltY: 0.91, centerY: 0.84, tumblehome: 0.13, noseRound: 0.10 },
    // Kamm-tail rear fascia wrap
    { z: 2.16, halfWidth: 0.86, lowerY: 0.32, beltY: 0.84, centerY: 0.81, tumblehome: 0.12, noseRound: 0.16 },
    { z: 2.24, halfWidth: 0.68, lowerY: 0.36, beltY: 0.78, centerY: 0.78, tumblehome: 0.10, noseRound: 0.22 },
  ];

  // Carve authentic cylindrical wheel-well clearance around front (-1.36) and rear (+1.38) wheels
  const wheelCenters = [
    { z: -1.36, y: 0.39, r: 0.44 },
    { z: 1.38, y: 0.39, r: 0.455 },
  ];

  // Cross-section profile parameter u goes from -1 (left rocker) -> 0 (center top) -> +1 (right rocker)
  const ringSegs = 28;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < stations.length; i++) {
    const s = stations[i];
    const v = i / (stations.length - 1);

    for (let j = 0; j <= ringSegs; j++) {
      const u = (j / ringSegs) * 2 - 1; // -1 .. +1
      const au = Math.abs(u);
      const sign = u < 0 ? -1 : 1;

      let x = 0;
      let y = 0;

      if (au > 0.66) {
        // Curved lower side flank / flared fender side wall
        const tSide = (1 - au) / 0.34; // 0 bottom rocker -> 1 beltline shoulder
        const bulge = Math.sin(tSide * Math.PI) * 0.055;
        x = sign * (s.halfWidth + bulge - Math.pow(tSide, 2.4) * s.tumblehome * 0.45);
        y = s.lowerY + (s.beltY - s.lowerY) * Math.pow(tSide, 0.85);
      } else {
        // Upper sculpted fender crown sweeping into sunken hood/deck center valley
        const tTop = au / 0.66; // 0 center -> 1 outer fender crest
        const topWidth = s.halfWidth - s.tumblehome * 0.45;
        x = sign * topWidth * tTop;
        // Double-humped muscle profile (crest at tTop ~ 0.72, slight valley in middle!)
        const fenderArch = Math.sin(smoothStep(0.18, 0.92, tTop) * Math.PI * 0.68);
        y = THREE.MathUtils.lerp(s.centerY, s.beltY, fenderArch);
        // Smooth round-off toward outer shoulder
        y -= Math.pow(Math.max(0, tTop - 0.78) / 0.22, 2.0) * 0.032;
      }

      // Slight nose/tail curvature in Z so bumper isn't flat
      const zCurve = Math.pow(au, 1.8) * s.noseRound * (s.z < 0 ? 1 : -1);
      const z = s.z + zCurve;

      // Real recessed wheel-arch lip sculpting directly in the outer body skin
      if (au > 0.68) {
        for (const wc of wheelCenters) {
          const dz = z - wc.z;
          if (Math.abs(dz) < wc.r) {
            const archTop = wc.y + Math.sqrt(Math.max(0, wc.r * wc.r - dz * dz));
            if (y < archTop) {
              // Pull rocker upward around wheel opening & recess inward cleanly
              const lift = (archTop - y) * smoothStep(0.68, 0.92, au);
              y += lift * 0.96;
              x -= sign * 0.055 * smoothStep(0.75, 1.0, au);
            } else if (y < archTop + 0.09) {
              // Subtle flared rolled fender lip catching sunlit specular highlights!
              x += sign * 0.025 * (1 - (y - archTop) / 0.09);
            }
          }
        }
      }

      positions.push(x, y, z);
      uvs.push(j / ringSegs, v);
    }
  }

  const stride = ringSegs + 1;
  for (let i = 0; i < stations.length - 1; i++) {
    for (let j = 0; j < ringSegs; j++) {
      const a = i * stride + j;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  // Close front nose & rear tail caps smoothly
  const addCap = (stationIdx: number, centerZ: number, centerY: number, flip: boolean) => {
    const baseIdx = positions.length / 3;
    positions.push(0, centerY, centerZ);
    uvs.push(0.5, 0.5);
    const rowStart = stationIdx * stride;
    for (let j = 0; j < ringSegs; j++) {
      const a = rowStart + j;
      const b = a + 1;
      if (flip) indices.push(baseIdx, b, a);
      else indices.push(baseIdx, a, b);
    }
  };
  addCap(0, -2.31, 0.34, false);
  addCap(stations.length - 1, 2.26, 0.58, true);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Teardrop curved glasshouse canopy (smooth wrapped windshield + side glass + fastback rear)
function createTeardropCanopy(): THREE.BufferGeometry {
  const stations = [
    { z: -0.96, halfW: 0.72, baseY: 0.80, topY: 0.84, dome: 0.03 },
    { z: -0.78, halfW: 0.78, baseY: 0.82, topY: 0.99, dome: 0.08 },
    { z: -0.52, halfW: 0.79, baseY: 0.83, topY: 1.18, dome: 0.14 },
    { z: -0.22, halfW: 0.77, baseY: 0.84, topY: 1.28, dome: 0.18 },
    { z: 0.10, halfW: 0.74, baseY: 0.85, topY: 1.29, dome: 0.18 },
    { z: 0.44, halfW: 0.70, baseY: 0.87, topY: 1.24, dome: 0.15 },
    { z: 0.82, halfW: 0.64, baseY: 0.89, topY: 1.11, dome: 0.10 },
    { z: 1.26, halfW: 0.56, baseY: 0.90, topY: 0.97, dome: 0.06 },
    { z: 1.62, halfW: 0.48, baseY: 0.88, topY: 0.90, dome: 0.03 },
  ];

  const segs = 20;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < stations.length; i++) {
    const s = stations[i];
    const v = i / (stations.length - 1);
    for (let j = 0; j <= segs; j++) {
      const a = (j / segs) * Math.PI; // 0 right -> PI left
      const x = Math.cos(a) * s.halfW;
      const sinA = Math.sin(a);
      const y = s.baseY + Math.pow(sinA, 0.78) * (s.topY - s.baseY) + Math.pow(sinA, 2.0) * s.dome * 0.25;
      // Wrap windshield gently forward along center
      const zWrap = (1 - Math.abs(Math.cos(a))) * (s.z < 0 ? -0.10 : 0.06);
      positions.push(x, y, s.z + zWrap);
      uvs.push(j / segs, v);
    }
  }

  const stride = segs + 1;
  for (let i = 0; i < stations.length - 1; i++) {
    for (let j = 0; j < segs; j++) {
      const a = i * stride + j;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Realistic rounded-profile sport tire built via LatheGeometry (true curved sidewalls!)
function createSportTireGeometry(radius: number, width: number): THREE.BufferGeometry {
  const hw = width * 0.5;
  const rimR = radius * 0.68;
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(rimR, -hw * 0.90),
    new THREE.Vector2(rimR + 0.03, -hw * 0.99),
    new THREE.Vector2(radius * 0.87, -hw * 1.02),
    new THREE.Vector2(radius * 0.96, -hw * 0.95),
    new THREE.Vector2(radius, -hw * 0.82),
    new THREE.Vector2(radius, hw * 0.82),
    new THREE.Vector2(radius * 0.96, hw * 0.95),
    new THREE.Vector2(radius * 0.87, hw * 1.02),
    new THREE.Vector2(rimR + 0.03, hw * 0.99),
    new THREE.Vector2(rimR, hw * 0.90),
  ];
  const geo = new THREE.LatheGeometry(pts, 40);
  geo.rotateZ(Math.PI / 2);
  return geo;
}

export function createHeroCar(
  contactShadowTex: THREE.CanvasTexture,
  initialPaint: CarPaintSwatch,
  maxAnisotropy = 4
): HeroCarRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  // Soft wide ambient-occlusion contact shadow grounded cleanly on the road
  const shadowMat = new THREE.MeshBasicMaterial({
    map: contactShadowTex,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const shadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 6.2), shadowMat);
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.03;
  root.add(shadowPlane);

  // High-detail procedural automotive PBR maps
  const carbonTex = createCarbonFiberTextures(maxAnisotropy);
  const flakeNormal = createMetallicFlakeNormalMap(maxAnisotropy);
  const tireNormal = createTireTreadNormalMap(maxAnisotropy);
  const sidewallTex = createTireSidewallTexture(maxAnisotropy);
  const rotorTex = createBrakeRotorTexture(maxAnisotropy);
  const honeycombTex = createHoneycombTexture(maxAnisotropy);
  const plateTex = createLicensePlateTexture(maxAnisotropy);

  // Mirror-smooth multi-layer metallic clearcoat paint calibrated for crisp sky reflections
  const paintMaterial = new THREE.MeshPhysicalMaterial({
    color: initialPaint.hex,
    metalness: Math.min(0.92, initialPaint.metalness + 0.12),
    roughness: Math.max(0.09, initialPaint.roughness - 0.05),
    normalMap: flakeNormal,
    normalScale: new THREE.Vector2(0.055, 0.055),
    clearcoat: 1.0,
    clearcoatRoughness: 0.018,
    reflectivity: 1.0,
    envMapIntensity: 2.55,
  });

  const carbonMat = new THREE.MeshStandardMaterial({
    map: carbonTex.map,
    normalMap: carbonTex.normalMap,
    normalScale: new THREE.Vector2(0.9, 0.9),
    metalness: 0.48,
    roughness: 0.24,
    envMapIntensity: 1.55,
  });

  const trimBlackMat = new THREE.MeshStandardMaterial({
    color: 0x0d1014,
    metalness: 0.28,
    roughness: 0.56,
  });

  const grilleMat = new THREE.MeshStandardMaterial({
    map: honeycombTex,
    roughness: 0.72,
    metalness: 0.35,
  });

  const seatMat = new THREE.MeshStandardMaterial({
    color: 0x1a1c22,
    roughness: 0.9,
    metalness: 0.04,
  });

  const redValveMat = new THREE.MeshStandardMaterial({
    color: 0x991b1b,
    metalness: 0.42,
    roughness: 0.34,
  });

  // High-IOR sky-reflecting automotive curved glass
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x050910,
    metalness: 0.12,
    roughness: 0.02,
    clearcoat: 1.0,
    clearcoatRoughness: 0.012,
    reflectivity: 1.0,
    envMapIntensity: 2.6,
    transparent: true,
    opacity: 0.66,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x131519,
    normalMap: tireNormal,
    normalScale: new THREE.Vector2(1.15, 1.15),
    metalness: 0.04,
    roughness: 0.88,
  });

  const sidewallMat = new THREE.MeshStandardMaterial({
    map: sidewallTex,
    roughness: 0.78,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });

  const forgedRimMat = new THREE.MeshStandardMaterial({
    color: 0xb6beca,
    metalness: 0.96,
    roughness: 0.14,
    envMapIntensity: 2.2,
  });

  const titaniumTipMat = new THREE.MeshStandardMaterial({
    color: 0x8ea9cc,
    metalness: 0.96,
    roughness: 0.16,
    envMapIntensity: 2.1,
  });

  const rotorMaterial = new THREE.MeshStandardMaterial({
    map: rotorTex,
    metalness: 0.88,
    roughness: 0.32,
    emissive: 0xff4500,
    emissiveIntensity: 0.0,
  });

  const caliperMat = new THREE.MeshStandardMaterial({
    color: 0xc81e1e,
    metalness: 0.45,
    roughness: 0.22,
  });

  const headLightMaterial = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    emissive: 0xe6f2ff,
    emissiveIntensity: 2.0,
    roughness: 0.06,
  });

  const tailLightMaterial = new THREE.MeshStandardMaterial({
    color: 0x6b1414,
    emissive: 0xf42424,
    emissiveIntensity: 1.25,
    roughness: 0.12,
  });

  const amberSignalMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.8,
    roughness: 0.2,
  });

  // 1. SCULPTED LOFTED SUPERCAR BODY SHELL
  const bodyGeo = createSculptedSupercarBody();
  const bodyMesh = new THREE.Mesh(bodyGeo, paintMaterial);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  bodyGroup.add(bodyMesh);

  // Solid dark underbody chassis pan & recessed wheel-well inner tubs
  const underPan = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.1, 4.18), trimBlackMat);
  underPan.position.set(0, 0.21, -0.02);
  bodyGroup.add(underPan);

  const wellDrumGeo = new THREE.CylinderGeometry(0.425, 0.425, 0.42, 22, 1, false, 0, Math.PI);
  wellDrumGeo.rotateZ(Math.PI / 2);
  for (const wx of [-0.88, 0.88]) {
    for (const wz of [-1.36, 1.38]) {
      const liner = new THREE.Mesh(wellDrumGeo, trimBlackMat);
      liner.position.set(wx, 0.39, wz);
      bodyGroup.add(liner);
    }
  }

  // Side intake recessed carbon honeycomb aero blades
  for (const side of [-1, 1]) {
    const scoopBacking = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.34, 0.82), grilleMat);
    scoopBacking.position.set(side * 0.94, 0.62, 0.56);
    scoopBacking.rotation.y = side * 0.14;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.38, 0.14), carbonMat);
    blade.position.set(side * 0.99, 0.63, 0.48);
    blade.rotation.x = 0.22;
    blade.rotation.y = side * 0.1;
    bodyGroup.add(scoopBacking, blade);
  }

  // 2. VISIBLE INTERIOR COCKPIT & MID-ENGINE TWIN-TURBO V8 BAY
  const floorTub = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.12, 1.5), trimBlackMat);
  floorTub.position.set(0, 0.68, -0.05);
  bodyGroup.add(floorTub);

  // Twin racing bucket seats with red stitching bolster accents
  for (const sx of [-0.34, 0.34]) {
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.12, 0.46), seatMat);
    base.position.set(sx, 0.78, 0.04);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.48, 0.10), seatMat);
    back.position.set(sx, 1.00, 0.24);
    back.rotation.x = -0.26;
    const headrest = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.09), seatMat);
    headrest.position.set(sx, 1.24, 0.30);
    bodyGroup.add(base, back, headrest);
  }

  const consoleBox = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.24, 1.12), carbonMat);
  consoleBox.position.set(0, 0.80, -0.06);
  const dash = new THREE.Mesh(new THREE.BoxGeometry(1.30, 0.22, 0.36), trimBlackMat);
  dash.position.set(0, 0.88, -0.58);
  const cluster = new THREE.Mesh(
    new THREE.BoxGeometry(0.30, 0.09, 0.02),
    new THREE.MeshStandardMaterial({ color: 0x0ea5e9, emissive: 0x38bdf8, emissiveIntensity: 1.5 })
  );
  // Right-hand-drive cockpit for Bangladesh authenticity
  cluster.position.set(0.34, 0.96, -0.40);
  bodyGroup.add(consoleBox, dash, cluster);

  const steeringWheel = new THREE.Mesh(new THREE.TorusGeometry(0.125, 0.02, 10, 22), trimBlackMat);
  steeringWheel.position.set(0.34, 0.96, -0.32);
  steeringWheel.rotation.x = -0.26;
  bodyGroup.add(steeringWheel);

  // Visible Twin-Turbo V8 engine block inside rear fastback bay beneath clear glass!
  const engBay = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.16, 0.94), carbonMat);
  engBay.position.set(0, 0.82, 1.02);
  const plenum = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.16, 0.68), forgedRimMat);
  plenum.position.set(0, 0.94, 1.02);
  const valveL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.62), redValveMat);
  valveL.position.set(-0.31, 0.92, 1.02);
  valveL.rotation.z = 0.28;
  const valveR = valveL.clone();
  valveR.position.x = 0.31;
  valveR.rotation.z = -0.28;
  bodyGroup.add(engBay, plenum, valveL, valveR);

  // 3. TEARDROP CURVED GLASSHOUSE CANOPY & STRUCTURAL A/B/C PILLARS
  const canopyMesh = new THREE.Mesh(createTeardropCanopy(), glassMat);
  canopyMesh.renderOrder = 2;
  bodyGroup.add(canopyMesh);

  // Gloss black painted A-pillars & roof arch rails so greenhouse reads like a real car!
  const pillarGeo = new THREE.CylinderGeometry(0.026, 0.032, 0.78, 8);
  for (const side of [-1, 1]) {
    const aPillar = new THREE.Mesh(pillarGeo, trimBlackMat);
    aPillar.position.set(side * 0.66, 1.08, -0.62);
    aPillar.rotation.x = 0.92;
    aPillar.rotation.z = side * -0.14;
    const bPillar = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.44, 8), trimBlackMat);
    bPillar.position.set(side * 0.69, 1.08, 0.28);
    bPillar.rotation.z = side * -0.24;
    // Swept painted C-pillar flying buttresses framing the glass engine bay!
    const buttress = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 1.24), paintMaterial);
    buttress.position.set(side * 0.56, 1.08, 0.96);
    buttress.rotation.x = 0.29;
    buttress.rotation.y = side * -0.14;
    buttress.castShadow = true;
    bodyGroup.add(aPillar, bPillar, buttress);
  }

  // Sculpted carbon roof panel cap + subtle aero spine & shark-fin antenna
  const roofCap = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.04, 0.86), carbonMat);
  roofCap.position.set(0, 1.32, -0.02);
  roofCap.castShadow = true;
  const sharkFin = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.12, 4), carbonMat);
  sharkFin.scale.set(0.4, 1.0, 1.9);
  sharkFin.position.set(0, 1.37, 0.36);
  const wiper = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.018, 0.022), trimBlackMat);
  wiper.position.set(0.12, 0.86, -0.92);
  wiper.rotation.z = 0.08;
  bodyGroup.add(roofCap, sharkFin, wiper);

  // 4. FRONT CARBON SPLITTER, HONEYCOMB INTAKES, SIDE SKIRTS & REAR DIFFUSER
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.045, 0.56), carbonMat);
  splitter.position.set(0, 0.21, -2.06);
  splitter.castShadow = true;
  bodyGroup.add(splitter);

  // Deep front bumper honeycomb radiator ducts
  const frontGrilleC = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.16, 0.06), grilleMat);
  frontGrilleC.position.set(0, 0.30, -2.27);
  bodyGroup.add(frontGrilleC);
  for (const side of [-1, 1]) {
    const sideIntake = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.17, 0.08), grilleMat);
    sideIntake.position.set(side * 0.62, 0.32, -2.18);
    sideIntake.rotation.y = side * -0.34;
    const canard = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.02, 0.32), carbonMat);
    canard.position.set(side * 0.96, 0.36, -1.96);
    canard.rotation.y = side * 0.24;
    canard.rotation.z = side * -0.25;
    bodyGroup.add(sideIntake, canard);
  }

  for (const side of [-1, 1]) {
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.065, 2.22), carbonMat);
    skirt.position.set(side * 0.96, 0.21, 0.0);
    bodyGroup.add(skirt);
  }

  // Sculpted Rear Fascia Honeycomb Mesh + Carbon Diffuser Strakes + BD Plate
  const rearVent = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.20, 0.08), grilleMat);
  rearVent.position.set(0, 0.68, 2.18);
  bodyGroup.add(rearVent);

  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.22, 0.38), carbonMat);
  diffuser.position.set(0, 0.30, 2.10);
  bodyGroup.add(diffuser);
  for (const fx of [-0.66, -0.33, 0, 0.33, 0.66]) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.19, 0.32), carbonMat);
    fin.position.set(fx, 0.28, 2.22);
    bodyGroup.add(fin);
  }

  const plate = new THREE.Mesh(
    new THREE.BoxGeometry(0.60, 0.15, 0.03),
    new THREE.MeshStandardMaterial({ map: plateTex, roughness: 0.34, metalness: 0.15 })
  );
  plate.position.set(0, 0.49, 2.26);
  bodyGroup.add(plate);

  // 5. SWAN-NECK AIRFOIL GT CARBON WING
  const wingShape = new THREE.Shape();
  wingShape.moveTo(-0.18, 0);
  wingShape.quadraticCurveTo(-0.04, 0.055, 0.19, 0.015);
  wingShape.lineTo(0.19, -0.008);
  wingShape.quadraticCurveTo(-0.04, 0.012, -0.18, -0.012);
  wingShape.closePath();
  const wingGeo = new THREE.ExtrudeGeometry(wingShape, { depth: 2.02, bevelEnabled: false });
  wingGeo.center();
  wingGeo.rotateY(-Math.PI / 2);
  const wingBlade = new THREE.Mesh(wingGeo, carbonMat);
  wingBlade.position.set(0, 1.24, 2.04);
  wingBlade.rotation.x = 0.08;
  wingBlade.castShadow = true;
  bodyGroup.add(wingBlade);

  for (const side of [-1, 1]) {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.42, 0.18), carbonMat);
    strut.position.set(side * 0.54, 1.06, 1.98);
    strut.rotation.x = 0.24;
    const endPlate = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.22, 0.46), paintMaterial);
    endPlate.position.set(side * 1.01, 1.22, 2.04);
    bodyGroup.add(strut, endPlate);
  }

  // 6. SCULPTED TEARDROP WING MIRRORS ON STALKS
  for (const side of [-1, 1]) {
    const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.035, 0.06), trimBlackMat);
    stalk.position.set(side * 0.94, 0.86, -0.62);
    stalk.rotation.z = side * 0.26;
    const housing = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 10), paintMaterial);
    housing.scale.set(1.22, 0.58, 0.78);
    housing.position.set(side * 1.04, 0.90, -0.60);
    const sig = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.016, 0.025), amberSignalMat);
    sig.position.set(side * 1.06, 0.90, -0.68);
    bodyGroup.add(stalk, housing, sig);
  }

  // 7. DEEP-SET MULTI-ELEMENT LED HEADLIGHTS + PROJECTOR LENSES + DRL BLADES
  for (const side of [-1, 1]) {
    const bucket = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.10, 0.22), trimBlackMat);
    bucket.position.set(side * 0.70, 0.62, -1.98);
    bucket.rotation.y = side * -0.28;
    bucket.rotation.x = 0.24;
    const drl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.024, 0.06), headLightMaterial);
    drl.position.set(side * 0.71, 0.61, -2.07);
    drl.rotation.y = side * -0.28;
    const proj = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 8), headLightMaterial);
    proj.position.set(side * 0.64, 0.64, -2.02);
    const proj2 = proj.clone();
    proj2.position.set(side * 0.76, 0.64, -1.99);
    bodyGroup.add(bucket, drl, proj, proj2);
  }

  const headLights: THREE.SpotLight[] = [];
  for (const side of [-0.66, 0.66]) {
    const spot = new THREE.SpotLight(0xfff4e0, 0, 140, Math.PI / 5, 0.65, 1.15);
    spot.position.set(side, 0.64, -2.05);
    spot.target.position.set(side * 1.35, -0.5, -46);
    bodyGroup.add(spot);
    bodyGroup.add(spot.target);
    headLights.push(spot);
  }

  // 8. FULL-WIDTH SCULPTED LED TAILLIGHT SIGNATURE BAR + THIRD BRAKE LIGHT + REFLECTORS + HOOD VENTS
  const tailBar = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.055, 0.08), tailLightMaterial);
  tailBar.position.set(0, 0.74, 2.20);
  const thirdBrake = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.024, 0.04), tailLightMaterial);
  thirdBrake.position.set(0, 1.31, 0.44);
  bodyGroup.add(tailBar, thirdBrake);

  for (const side of [-1, 1]) {
    // Rear bumper fog reflectors
    const reflector = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.028, 0.04), tailLightMaterial);
    reflector.position.set(side * 0.72, 0.44, 2.21);
    // Flush recessed door handles
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.032, 0.18), carbonMat);
    handle.position.set(side * 0.93, 0.79, -0.02);
    // Front hood aero heat extractors
    const hoodVent = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.025, 0.34), grilleMat);
    hoodVent.position.set(side * 0.32, 0.72, -1.42);
    hoodVent.rotation.x = 0.22;
    bodyGroup.add(reflector, handle, hoodVent);
  }

  // 9. QUAD HEAT-BLUED TITANIUM EXHAUSTS + NITRO FLAMES + BACKFIRE FLASHES
  const exhaustGeo = new THREE.CylinderGeometry(0.056, 0.064, 0.22, 20);
  exhaustGeo.rotateX(Math.PI / 2);
  const boreGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.24, 14);
  boreGeo.rotateX(Math.PI / 2);
  const flameGeo = new THREE.ConeGeometry(0.072, 1.1, 10);
  flameGeo.rotateX(Math.PI / 2);
  const flameMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const popMat = new THREE.MeshBasicMaterial({
    color: 0xff8c1a,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const nitroFlames: THREE.Mesh[] = [];
  const backfireFlashes: THREE.Mesh[] = [];

  for (const side of [-0.52, -0.34, 0.34, 0.52]) {
    const tip = new THREE.Mesh(exhaustGeo, titaniumTipMat);
    tip.position.set(side, 0.36, 2.21);
    const bore = new THREE.Mesh(boreGeo, trimBlackMat);
    bore.position.set(side, 0.36, 2.22);
    bodyGroup.add(tip, bore);

    if (Math.abs(side) > 0.4) {
      const flame = new THREE.Mesh(flameGeo, flameMat);
      flame.position.set(side, 0.36, 2.78);
      flame.visible = false;
      bodyGroup.add(flame);
      nitroFlames.push(flame);

      const pop = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), popMat);
      pop.position.set(side, 0.36, 2.40);
      pop.visible = false;
      bodyGroup.add(pop);
      backfireFlashes.push(pop);
    }
  }

  // 10. 4 HYPER-DETAILED WHEELS (Lathe curved tires, sidewall text, concave Y-spoke forged rims, rotors, calipers)
  const wheelCoords = [
    { x: -0.98, z: -1.36, front: true, r: 0.385, w: 0.29 },
    { x: 0.98, z: -1.36, front: true, r: 0.385, w: 0.29 },
    { x: -1.01, z: 1.38, front: false, r: 0.40, w: 0.34 },
    { x: 1.01, z: 1.38, front: false, r: 0.40, w: 0.34 },
  ];

  const wheels: THREE.Group[] = [];
  const frontSteerPivots: THREE.Group[] = [];

  for (const wc of wheelCoords) {
    const steerPivot = new THREE.Group();
    steerPivot.position.set(wc.x, wc.r, wc.z);
    root.add(steerPivot);

    const outSign = wc.x < 0 ? -1 : 1;
    // Sculpted 6-piston Brembo-style red brake caliper
    const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.23, 0.14), caliperMat);
    caliper.position.set(-outSign * 0.04, 0.08, 0.16);
    steerPivot.add(caliper);

    const spinGroup = new THREE.Group();
    steerPivot.add(spinGroup);

    // True curved tire profile via LatheGeometry
    const tire = new THREE.Mesh(createSportTireGeometry(wc.r, wc.w), tireMat);
    tire.castShadow = true;
    spinGroup.add(tire);

    // Crisp outer tire sidewall disc with sport lettering contour
    const wallDiscGeo = new THREE.RingGeometry(wc.r * 0.67, wc.r * 0.92, 36);
    wallDiscGeo.rotateY(outSign < 0 ? -Math.PI / 2 : Math.PI / 2);
    const wallDisc = new THREE.Mesh(wallDiscGeo, sidewallMat);
    wallDisc.position.x = outSign * (wc.w * 0.502);
    spinGroup.add(wallDisc);

    // Cross-drilled glowing carbon-ceramic brake rotor
    const rotorGeo = new THREE.CylinderGeometry(wc.r * 0.58, wc.r * 0.58, 0.08, 28);
    rotorGeo.rotateZ(Math.PI / 2);
    const rotor = new THREE.Mesh(rotorGeo, rotorMaterial);
    rotor.position.x = outSign * (wc.w * 0.14);
    spinGroup.add(rotor);

    // Machined forged barrel & outer rim lip
    const rimRadius = wc.r * 0.68;
    const lipGeo = new THREE.TorusGeometry(rimRadius, 0.022, 12, 38);
    lipGeo.rotateY(Math.PI / 2);
    const outerLip = new THREE.Mesh(lipGeo, forgedRimMat);
    outerLip.position.x = outSign * (wc.w * 0.44);
    spinGroup.add(outerLip);

    // Inner dark barrel
    const barrelGeo = new THREE.CylinderGeometry(rimRadius - 0.01, rimRadius - 0.01, wc.w * 0.78, 32, 1, true);
    barrelGeo.rotateZ(Math.PI / 2);
    const barrel = new THREE.Mesh(barrelGeo, trimBlackMat);
    spinGroup.add(barrel);

    // Center-lock forged hub nut
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.075, 0.12, 16), carbonMat);
    hub.rotation.z = Math.PI / 2;
    hub.position.x = outSign * (wc.w * 0.30);
    const lockNut = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.15, 6), caliperMat);
    lockNut.rotation.z = Math.PI / 2;
    lockNut.position.x = outSign * (wc.w * 0.32);
    spinGroup.add(hub, lockNut);

    // Concave split-5-spoke (Y-spoke) forged alloy rim geometry
    for (let s = 0; s < 5; s++) {
      const baseAngle = (s / 5) * Math.PI * 2;
      for (const spread of [-0.14, 0.14]) {
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.032, rimRadius * 0.96, 0.026), forgedRimMat);
        const midR = rimRadius * 0.50;
        const a = baseAngle + spread;
        spoke.position.set(
          outSign * (wc.w * 0.36),
          Math.cos(a) * midR,
          Math.sin(a) * midR
        );
        spoke.rotation.x = a;
        // Concave dish tilt inward toward center hub!
        spoke.rotation.z = outSign * -0.22;
        spinGroup.add(spoke);
      }
    }

    wheels.push(spinGroup);
    if (wc.front) frontSteerPivots.push(steerPivot);
  }

  const applyPaint = (swatch: CarPaintSwatch) => {
    paintMaterial.color.set(swatch.hex);
    paintMaterial.metalness = Math.min(0.92, swatch.metalness + 0.1);
    paintMaterial.roughness = Math.max(0.11, swatch.roughness - 0.04);
    paintMaterial.clearcoat = swatch.clearcoat;
  };

  const setLightsNight = (isNight: boolean) => {
    headLightMaterial.emissiveIntensity = isNight ? 3.8 : 1.9;
    for (const sp of headLights) {
      sp.intensity = isNight ? 42 : 0;
    }
  };

  const setBrakeGlow = (heat: number) => {
    rotorMaterial.emissiveIntensity = heat * 2.6;
  };

  return {
    root,
    bodyGroup,
    wheels,
    frontSteerPivots,
    steeringWheel,
    paintMaterial,
    tailLightMaterial,
    headLightMaterial,
    rotorMaterial,
    headLights,
    nitroFlames,
    backfireFlashes,
    applyPaint,
    setLightsNight,
    setBrakeGlow,
  };
}

export interface TrafficVehicle {
  mesh: THREE.Group;
  t: number;
  speed: number;
  direction: 1 | -1;
  laneOffset: number;
  headMat: THREE.MeshStandardMaterial;
  wheelMeshes: THREE.Mesh[];
}

// Upgraded realistic beveled/sculpted traffic vehicles (sedan, BD CNG, bus, truck)
export function createTrafficVehicleMesh(
  variant: 'sedan' | 'cng' | 'bus' | 'truck',
  colorHex: string,
  contactShadowTex: THREE.CanvasTexture
): { group: THREE.Group; headMat: THREE.MeshStandardMaterial; wheelMeshes: THREE.Mesh[] } {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: colorHex,
    metalness: variant === 'sedan' ? 0.78 : 0.42,
    roughness: variant === 'sedan' ? 0.16 : 0.36,
    clearcoat: variant === 'sedan' ? 1.0 : 0.65,
    clearcoatRoughness: variant === 'sedan' ? 0.03 : 0.08,
    envMapIntensity: variant === 'sedan' ? 2.35 : 1.75,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x060c14,
    roughness: 0.025,
    metalness: 0.18,
    clearcoat: 1.0,
    clearcoatRoughness: 0.015,
    reflectivity: 1.0,
    envMapIntensity: 2.5,
  });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x131519, roughness: 0.88, metalness: 0.04 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xbcc4ce, metalness: 0.94, roughness: 0.18, envMapIntensity: 2.0 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xd0d6de, metalness: 0.96, roughness: 0.14, envMapIntensity: 2.1 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x0d1014, roughness: 0.54, metalness: 0.25 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, emissive: 0xfff0cc, emissiveIntensity: 0.75, roughness: 0.08 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x7a1616, emissive: 0xef2b2b, emissiveIntensity: 0.95, roughness: 0.14 });
  const amberMat = new THREE.MeshStandardMaterial({ color: 0xd97706, emissive: 0xf59e0b, emissiveIntensity: 0.45 });

  const wheelMeshes: THREE.Mesh[] = [];
  const addWheel = (x: number, y: number, z: number, r = 0.34, w = 0.24) => {
    const tireGeo = new THREE.CylinderGeometry(r, r, w, 24);
    tireGeo.rotateZ(Math.PI / 2);
    const m = new THREE.Mesh(tireGeo, tireMat);
    m.position.set(x, y, z);
    m.castShadow = true;
    const rimGeo = new THREE.CylinderGeometry(r * 0.64, r * 0.64, w + 0.02, 16);
    rimGeo.rotateZ(Math.PI / 2);
    m.add(new THREE.Mesh(rimGeo, rimMat));
    // 5-spoke visual accent so spinning wheels read crisply in motion!
    const spokeGeo = new THREE.BoxGeometry(w + 0.035, r * 1.16, r * 0.14);
    for (let s = 0; s < 3; s++) {
      const sp = new THREE.Mesh(spokeGeo, trimMat);
      sp.rotation.x = (s / 3) * Math.PI;
      m.add(sp);
    }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.18, r * 0.18, w + 0.05, 10), chromeMat);
    hub.rotation.z = Math.PI / 2;
    m.add(hub);
    group.add(m);
    wheelMeshes.push(m);
  };

  if (variant === 'cng') {
    // Authentic rounded green & yellow Bangladesh CNG auto-rickshaw with mirrors & bumper bars
    const cngGreen = new THREE.MeshPhysicalMaterial({ color: 0x0e5e32, roughness: 0.28, metalness: 0.42, clearcoat: 0.85, envMapIntensity: 1.8 });
    const canopyMat = new THREE.MeshStandardMaterial({ color: 0x1a2026, roughness: 0.88 });
    const yellowMat = new THREE.MeshStandardMaterial({ color: 0xd4a017, roughness: 0.36, metalness: 0.2 });
    const chassisShape = new THREE.Shape();
    chassisShape.moveTo(-1.12, 0.26);
    chassisShape.quadraticCurveTo(-1.18, 0.82, -0.78, 0.96);
    chassisShape.lineTo(1.06, 0.96);
    chassisShape.lineTo(1.12, 0.26);
    chassisShape.closePath();
    const cGeo = new THREE.ExtrudeGeometry(chassisShape, { depth: 1.24, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 3 });
    cGeo.center();
    cGeo.rotateY(-Math.PI / 2);
    const base = new THREE.Mesh(cGeo, cngGreen);
    base.position.set(0, 0.56, 0);
    base.castShadow = true;
    const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.72, 2.02, 14, 1, false, 0, Math.PI), canopyMat);
    roof.rotation.z = Math.PI / 2;
    roof.rotation.y = Math.PI / 2;
    roof.scale.set(0.32, 1.0, 1.0);
    roof.position.set(0, 1.38, 0.06);
    const wind = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.56, 0.06), glassMat);
    wind.position.set(0, 1.12, -0.88);
    wind.rotation.x = 0.24;
    const yellowTrim = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.1, 2.3), yellowMat);
    yellowTrim.position.set(0, 0.72, 0);
    const fenderF = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.16, 0.56), cngGreen);
    fenderF.position.set(0, 0.44, -0.96);
    const barGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.62, 6);
    for (const sx of [-0.58, 0.58]) {
      const post = new THREE.Mesh(barGeo, chromeMat);
      post.position.set(sx, 1.12, -0.78);
      const mir = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 0.05), trimMat);
      mir.position.set(sx * 1.24, 1.05, -0.86);
      group.add(post, mir);
    }
    const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 14), headMat);
    hl.rotation.x = Math.PI / 2;
    hl.position.set(0, 0.62, -1.21);
    const tlL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.06), tailMat);
    tlL.position.set(-0.46, 0.58, 1.18);
    const tlR = tlL.clone();
    tlR.position.x = 0.46;
    group.add(base, roof, wind, yellowTrim, fenderF, hl, tlL, tlR);
    addWheel(0, 0.24, -0.94, 0.24, 0.16);
    addWheel(-0.62, 0.24, 0.78, 0.24, 0.16);
    addWheel(0.62, 0.24, 0.78, 0.24, 0.16);
  } else if (variant === 'bus') {
    // Realistic highway intercity coach bus with tinted panoramic glass, pillars, destination board & wing mirrors
    const busShape = new THREE.Shape();
    busShape.moveTo(-4.35, 0.44);
    busShape.lineTo(-4.35, 2.38);
    busShape.quadraticCurveTo(-4.32, 2.78, -3.88, 2.78);
    busShape.lineTo(4.06, 2.78);
    busShape.quadraticCurveTo(4.35, 2.78, 4.35, 2.4);
    busShape.lineTo(4.35, 0.44);
    busShape.closePath();
    const bGeo = new THREE.ExtrudeGeometry(busShape, { depth: 2.36, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 3 });
    bGeo.center();
    bGeo.rotateY(-Math.PI / 2);
    const body = new THREE.Mesh(bGeo, bodyMat);
    body.position.set(0, 1.62, 0);
    body.castShadow = true;
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.2, 8.78), new THREE.MeshStandardMaterial({ color: 0xd4a017, roughness: 0.32 }));
    stripe.position.set(0, 1.16, 0);
    const windows = new THREE.Mesh(new THREE.BoxGeometry(2.54, 0.92, 8.05), glassMat);
    windows.position.set(0, 2.02, 0);
    // Vertical black window mullions separating coach panes
    for (let z = -3.2; z <= 3.2; z += 1.6) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(2.58, 0.96, 0.12), trimMat);
      m.position.set(0, 2.02, z);
      group.add(m);
    }
    const windF = new THREE.Mesh(new THREE.BoxGeometry(2.26, 1.12, 0.08), glassMat);
    windF.position.set(0, 1.98, -4.44);
    const destBoard = new THREE.Mesh(
      new THREE.BoxGeometry(1.45, 0.26, 0.06),
      new THREE.MeshStandardMaterial({ color: 0x052e16, emissive: 0xf59e0b, emissiveIntensity: 0.5 })
    );
    destBoard.position.set(0, 2.66, -4.43);
    const acPod = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.24, 2.65), new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.45 }));
    acPod.position.set(0, 2.92, -0.4);
    const bumperF = new THREE.Mesh(new THREE.BoxGeometry(2.44, 0.34, 0.16), trimMat);
    bumperF.position.set(0, 0.58, -4.46);
    const grille = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.28, 0.08), trimMat);
    grille.position.set(0, 0.92, -4.45);
    const mirL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.44, 0.12), trimMat);
    mirL.position.set(-1.38, 1.85, -4.35);
    const mirR = mirL.clone();
    mirR.position.x = 1.38;
    const hlL = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.16, 0.08), headMat);
    hlL.position.set(-0.84, 0.82, -4.48);
    const hlR = hlL.clone();
    hlR.position.x = 0.84;
    const tl = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.14, 0.08), tailMat);
    tl.position.set(0, 0.88, 4.46);
    group.add(body, stripe, windows, windF, destBoard, acPod, bumperF, grille, mirL, mirR, hlL, hlR, tl);
    addWheel(-1.18, 0.48, -2.75, 0.48, 0.34);
    addWheel(1.18, 0.48, -2.75, 0.48, 0.34);
    addWheel(-1.18, 0.48, 2.65, 0.48, 0.34);
    addWheel(1.18, 0.48, 2.65, 0.48, 0.34);
  } else if (variant === 'truck') {
    const cabShape = new THREE.Shape();
    cabShape.moveTo(-1.15, 0.42);
    cabShape.lineTo(-1.15, 1.48);
    cabShape.quadraticCurveTo(-1.1, 2.38, -0.45, 2.42);
    cabShape.lineTo(1.1, 2.42);
    cabShape.lineTo(1.1, 0.42);
    cabShape.closePath();
    const cabGeo = new THREE.ExtrudeGeometry(cabShape, { depth: 2.1, bevelEnabled: true, bevelSize: 0.07, bevelThickness: 0.07, bevelSegments: 3 });
    cabGeo.center();
    cabGeo.rotateY(-Math.PI / 2);
    const cab = new THREE.Mesh(cabGeo, bodyMat);
    cab.position.set(0, 1.42, -2.25);
    cab.castShadow = true;
    const cargo = new THREE.Mesh(new THREE.BoxGeometry(2.38, 2.18, 4.95), new THREE.MeshStandardMaterial({ color: 0x5c321c, roughness: 0.86 }));
    cargo.position.set(0, 1.66, 1.5);
    cargo.castShadow = true;
    const tarpTop = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.18, 4.9, 12, 1, false, 0, Math.PI), new THREE.MeshStandardMaterial({ color: 0x2f4352, roughness: 0.88 }));
    tarpTop.rotation.z = Math.PI / 2;
    tarpTop.rotation.y = Math.PI / 2;
    tarpTop.scale.set(0.32, 1, 1);
    tarpTop.position.set(0, 2.75, 1.5);
    const wind = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.68, 0.08), glassMat);
    wind.position.set(0, 1.88, -3.41);
    wind.rotation.x = 0.22;
    const bumper = new THREE.Mesh(new THREE.BoxGeometry(2.28, 0.3, 0.24), trimMat);
    bumper.position.set(0, 0.56, -3.46);
    const grille = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.42, 0.08), chromeMat);
    grille.position.set(0, 0.98, -3.42);
    const mirL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.38, 0.1), trimMat);
    mirL.position.set(-1.24, 1.78, -3.05);
    const mirR = mirL.clone();
    mirR.position.x = 1.24;
    const hlL = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.16, 0.08), headMat);
    hlL.position.set(-0.78, 0.85, -3.48);
    const hlR = hlL.clone();
    hlR.position.x = 0.78;
    const tlL = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.14, 0.08), tailMat);
    tlL.position.set(-0.85, 0.64, 3.98);
    const tlR = tlL.clone();
    tlR.position.x = 0.85;
    const sideRailL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 2.5), chromeMat);
    sideRailL.position.set(-1.12, 0.62, 0.2);
    const sideRailR = sideRailL.clone();
    sideRailR.position.x = 1.12;
    group.add(cab, cargo, tarpTop, wind, bumper, grille, mirL, mirR, hlL, hlR, tlL, tlR, sideRailL, sideRailR);
    addWheel(-1.05, 0.44, -2.2, 0.44, 0.3);
    addWheel(1.05, 0.44, -2.2, 0.44, 0.3);
    addWheel(-1.08, 0.44, 2.1, 0.44, 0.32);
    addWheel(1.08, 0.44, 2.1, 0.44, 0.32);
    addWheel(-1.08, 0.44, 3.05, 0.44, 0.32);
    addWheel(1.08, 0.44, 3.05, 0.44, 0.32);
  } else {
    // High-detail metallic clearcoat sport sedan matching hero car quality!
    const sShape = new THREE.Shape();
    sShape.moveTo(-2.22, 0.30);
    sShape.lineTo(-2.06, 0.70);
    sShape.quadraticCurveTo(-1.35, 0.82, -0.96, 0.84);
    sShape.lineTo(-0.34, 1.35);
    sShape.quadraticCurveTo(0.32, 1.40, 0.88, 1.32);
    sShape.lineTo(1.52, 0.90);
    sShape.lineTo(2.14, 0.84);
    sShape.lineTo(2.22, 0.32);
    sShape.closePath();
    const sGeo = new THREE.ExtrudeGeometry(sShape, { depth: 1.78, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 4 });
    sGeo.center();
    sGeo.rotateY(-Math.PI / 2);
    const body = new THREE.Mesh(sGeo, bodyMat);
    body.position.y = 0.82;
    body.castShadow = true;

    // Sloped flush windshield, rear fastback glass & side glasshouse (replaces boxy cube!)
    const windF = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.56, 0.06), glassMat);
    windF.position.set(0, 1.11, -0.66);
    windF.rotation.x = 0.82;
    const windR = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.62, 0.06), glassMat);
    windR.position.set(0, 1.12, 1.18);
    windR.rotation.x = -0.96;
    const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.36, 1.56), glassMat);
    sideGlass.position.set(0, 1.13, 0.24);
    const roofCap = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.05, 1.18), trimMat);
    roofCap.position.set(0, 1.37, 0.26);
    // Wing mirrors
    const mirL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.09, 0.14), bodyMat);
    mirL.position.set(-1.02, 0.94, -0.58);
    const mirR = mirL.clone();
    mirR.position.x = 1.02;
    // Lower splitter, front grille, side skirts & rear diffuser with twin chrome exhausts
    const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.06, 0.28), trimMat);
    splitter.position.set(0, 0.26, -2.18);
    const grille = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.22, 0.08), trimMat);
    grille.position.set(0, 0.54, -2.26);
    const grilleBar = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.035, 0.09), chromeMat);
    grilleBar.position.set(0, 0.56, -2.27);
    const diff = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.18, 0.14), trimMat);
    diff.position.set(0, 0.34, 2.22);
    for (const ex of [-0.52, 0.52]) {
      const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.14, 10), chromeMat);
      tip.rotation.x = Math.PI / 2;
      tip.position.set(ex, 0.32, 2.29);
      group.add(tip);
    }
    const hlL = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.09, 0.08), headMat);
    hlL.position.set(-0.62, 0.67, -2.23);
    const hlR = hlL.clone();
    hlR.position.x = 0.62;
    const tl = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.075, 0.08), tailMat);
    tl.position.set(0, 0.78, 2.25);
    const sigL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 0.08), amberMat);
    sigL.position.set(-0.82, 0.78, 2.25);
    const sigR = sigL.clone();
    sigR.position.x = 0.82;
    group.add(body, windF, windR, sideGlass, roofCap, mirL, mirR, splitter, grille, grilleBar, diff, hlL, hlR, tl, sigL, sigR);
    addWheel(-0.92, 0.34, -1.36, 0.34, 0.24);
    addWheel(0.92, 0.34, -1.36, 0.34, 0.24);
    addWheel(-0.92, 0.34, 1.36, 0.34, 0.24);
    addWheel(0.92, 0.34, 1.36, 0.34, 0.24);
  }

  const sw = variant === 'cng' ? 2.0 : 3.2;
  const sl = variant === 'bus' ? 9.6 : variant === 'truck' ? 8.2 : variant === 'cng' ? 3.2 : 5.2;
  const sh = new THREE.Mesh(
    new THREE.PlaneGeometry(sw, sl),
    new THREE.MeshBasicMaterial({ map: contactShadowTex, transparent: true, opacity: 0.62, depthWrite: false })
  );
  sh.rotation.x = -Math.PI / 2;
  sh.position.y = 0.04;
  group.add(sh);

  return { group, headMat, wheelMeshes };
}
