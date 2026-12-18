import * as THREE from 'three';
import { ActiveEventState, ActivityResultToast } from './types';
import { WorldTerrainSystem } from './terrain';

const PROGRESS_KEY = 'earth_horizon_events_v1';

interface SavedProgress {
  credits: number;
  bests: Record<string, { value: number; stars: number }>;
}

function loadProgress(): SavedProgress {
  try {
    const raw = JSON.parse(localStorage.getItem(PROGRESS_KEY) || '{}');
    return {
      credits: typeof raw.credits === 'number' ? raw.credits : 0,
      bests: raw.bests && typeof raw.bests === 'object' ? raw.bests : {},
    };
  } catch {
    return { credits: 0, bests: {} };
  }
}

function saveProgress(p: SavedProgress) {
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(p));
  } catch {
    // ignore storage quota errors
  }
}

interface SpeedTrapDef {
  id: string;
  name: string;
  t: number;
  starTargets: [number, number, number]; // km/h for 1, 2, 3 stars
  pos: THREE.Vector3;
  cooldown: number;
}

interface DriftZoneDef {
  id: string;
  name: string;
  tStart: number;
  tEnd: number;
  starTargets: [number, number, number]; // drift points
  active: boolean;
  score: number;
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  points: THREE.Vector3[];
}

interface CheckpointDef {
  t: number;
  pos: THREE.Vector3;
  ring: THREE.Mesh;
}

export interface ActivitySystem {
  root: THREE.Group;
  update: (
    dt: number,
    playerX: number,
    playerY: number,
    playerZ: number,
    speedKmh: number,
    isDrifting: boolean,
    activeDriving: boolean
  ) => {
    activeEvent: ActiveEventState | null;
    result: ActivityResultToast | null;
    totalStars: number;
    credits: number;
  };
  startSprint: () => void;
  getTotals: () => { totalStars: number; credits: number };
  dispose: () => void;
}

function makeBannerCanvas(title: string, accent: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#090d14';
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 496, 112);
  ctx.fillStyle = accent;
  ctx.font = '700 40px "Oxanium", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 256, 66);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createActivitySystem(terrainSys: WorldTerrainSystem): ActivitySystem {
  const root = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const region = terrainSys.region;
  const samples = terrainSys.samples;
  const roadW = region.roadWidth;
  const hw = roadW * 0.5;
  const progress = loadProgress();

  const totalStarsOf = () =>
    Object.values(progress.bests).reduce((acc, b) => acc + (b.stars || 0), 0);

  const sampleAtT = (t: number) => samples[Math.floor(((t % 1) + 1) % 1 * samples.length) % samples.length];

  // Shared materials
  const poleMat = track(new THREE.MeshStandardMaterial({ color: 0x1e2530, metalness: 0.78, roughness: 0.3 }));
  const amberGlow = track(new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0xf59e0b, emissiveIntensity: 2.2 }));
  const orangeGlow = track(new THREE.MeshStandardMaterial({ color: 0xffedd5, emissive: 0xf97316, emissiveIntensity: 2.0 }));
  const tealGlow = track(new THREE.MeshStandardMaterial({ color: 0xccfbf1, emissive: 0x14b8a6, emissiveIntensity: 2.2 }));
  const trapGeo = track(new THREE.CylinderGeometry(0.22, 0.28, 7.2, 10));

  // 1. SPEED TRAPS (2 per region placed along fast straight stretches)
  const traps: SpeedTrapDef[] = [
    {
      id: `${region.id}_trap_1`,
      name: region.isBangladesh ? 'Expressway Speed Trap' : 'Horizon Speed Trap',
      t: 0.09,
      starTargets: [110, 165, 220],
      pos: new THREE.Vector3(),
      cooldown: 0,
    },
    {
      id: `${region.id}_trap_2`,
      name: region.isBangladesh ? 'Marine Drive Trap' : 'Summit Speed Trap',
      t: 0.58,
      starTargets: [120, 175, 230],
      pos: new THREE.Vector3(),
      cooldown: 0,
    },
  ];

  const trapTex = track(makeBannerCanvas('SPEED TRAP', '#f59e0b'));
  const trapBoardMat = track(new THREE.MeshStandardMaterial({ map: trapTex, emissiveMap: trapTex, emissive: 0xf59e0b, emissiveIntensity: 0.65 }));

  for (const trap of traps) {
    const s = sampleAtT(trap.t);
    const y = s.isBridge ? s.y : terrainSys.groundHeightAt(s.x, s.z);
    trap.pos.set(s.x, y, s.z);

    const g = new THREE.Group();
    g.position.set(s.x, y, s.z);
    g.rotation.y = Math.atan2(s.tx, s.tz);

    const pL = new THREE.Mesh(trapGeo, poleMat);
    pL.position.set(-(hw + 1.1), 3.6, 0);
    const pR = pL.clone();
    pR.position.x = hw + 1.1;

    const beam = new THREE.Mesh(track(new THREE.BoxGeometry(roadW + 2.8, 1.3, 0.28)), trapBoardMat);
    beam.position.set(0, 6.8, 0);

    const stripL = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 6.4, 0.18)), amberGlow);
    stripL.position.set(-(hw + 0.9), 3.2, 0);
    const stripR = stripL.clone();
    stripR.position.x = hw + 0.9;

    g.add(pL, pR, beam, stripL, stripR);
    root.add(g);
  }

  // 2. DRIFT ZONE (sweeping curve section with roadside glowing orange flags)
  const driftZone: DriftZoneDef = {
    id: `${region.id}_drift_1`,
    name: region.isBangladesh ? 'Sylhet Curve Drift Zone' : 'Apex Drift Zone',
    tStart: 0.72,
    tEnd: 0.85,
    starTargets: [800, 1800, 3200],
    active: false,
    score: 0,
    startPos: new THREE.Vector3(),
    endPos: new THREE.Vector3(),
    points: [],
  };

  const flagPoleGeo = track(new THREE.CylinderGeometry(0.06, 0.08, 3.8, 6));
  const flagGeo = track(new THREE.PlaneGeometry(1.1, 1.6));
  for (let i = 0; i <= 10; i++) {
    const t = driftZone.tStart + (driftZone.tEnd - driftZone.tStart) * (i / 10);
    const s = sampleAtT(t);
    const y = s.isBridge ? s.y : terrainSys.groundHeightAt(s.x, s.z);
    if (i === 0) driftZone.startPos.set(s.x, y, s.z);
    if (i === 10) driftZone.endPos.set(s.x, y, s.z);
    driftZone.points.push(new THREE.Vector3(s.x, y, s.z));

    for (const sd of [-1, 1]) {
      const fx = s.x + s.nx * (hw + 1.4) * sd;
      const fz = s.z + s.nz * (hw + 1.4) * sd;
      const fy = s.isBridge ? s.y : terrainSys.groundHeightAt(fx, fz);
      const pole = new THREE.Mesh(flagPoleGeo, poleMat);
      pole.position.set(fx, fy + 1.9, fz);
      const flag = new THREE.Mesh(flagGeo, orangeGlow);
      flag.position.set(fx, fy + 3.0, fz);
      flag.rotation.y = Math.atan2(s.tx, s.tz) + Math.PI / 2;
      root.add(pole, flag);
    }
  }

  // 3. CHECKPOINT SPRINT (6 glowing teal checkpoints around the loop)
  const sprintCheckpoints: CheckpointDef[] = [];
  const sprintTs = [0.16, 0.28, 0.42, 0.54, 0.68, 0.88];
  const archGeo = track(new THREE.TorusGeometry(hw + 1.2, 0.28, 10, 28, Math.PI));

  for (const t of sprintTs) {
    const s = sampleAtT(t);
    const y = s.isBridge ? s.y : terrainSys.groundHeightAt(s.x, s.z);
    const ring = new THREE.Mesh(archGeo, tealGlow.clone());
    ring.position.set(s.x, y + 0.1, s.z);
    ring.rotation.y = Math.atan2(s.nx, s.nz) - Math.PI / 2;
    ring.visible = false;
    root.add(ring);
    sprintCheckpoints.push({ t, pos: new THREE.Vector3(s.x, y, s.z), ring });
  }

  let sprintActive = false;
  let sprintIdx = 0;
  let sprintTimer = 0;

  const startSprint = () => {
    sprintActive = true;
    sprintIdx = 0;
    sprintTimer = 0;
    sprintCheckpoints.forEach((cp, idx) => {
      cp.ring.visible = idx === 0;
      (cp.ring.material as THREE.MeshStandardMaterial).emissive.setHex(0x14b8a6);
    });
  };

  const awardBest = (id: string, value: number, targets: [number, number, number], higherIsBetter: boolean) => {
    let stars = 1;
    if (higherIsBetter) {
      if (value >= targets[2]) stars = 3;
      else if (value >= targets[1]) stars = 2;
    } else {
      if (value <= targets[2]) stars = 3;
      else if (value <= targets[1]) stars = 2;
    }
    const prev = progress.bests[id];
    const isNewBest = !prev || (higherIsBetter ? value > prev.value : value < prev.value);
    if (isNewBest) {
      progress.bests[id] = { value, stars: Math.max(stars, prev?.stars ?? 0) };
    }
    const creditsEarned = stars * 1500 + (isNewBest ? 1000 : 0);
    progress.credits += creditsEarned;
    saveProgress(progress);
    return { stars, creditsEarned, isNewBest };
  };

  const update = (
    dt: number,
    playerX: number,
    _playerY: number,
    playerZ: number,
    speedKmh: number,
    isDrifting: boolean,
    activeDriving: boolean
  ) => {
    let activeEvent: ActiveEventState | null = null;
    let result: ActivityResultToast | null = null;

    if (!activeDriving) {
      return { activeEvent, result, totalStars: totalStarsOf(), credits: progress.credits };
    }

    // 1. Speed Traps check
    for (const trap of traps) {
      if (trap.cooldown > 0) trap.cooldown -= dt;
      const dist = Math.hypot(playerX - trap.pos.x, playerZ - trap.pos.z);
      if (dist < hw + 2.5 && trap.cooldown <= 0 && speedKmh > 45) {
        trap.cooldown = 10;
        const speedRounded = Math.round(speedKmh);
        const res = awardBest(trap.id, speedRounded, trap.starTargets, true);
        result = {
          id: `${trap.id}_${Date.now()}`,
          kind: 'speed_trap',
          name: trap.name,
          valueText: `${speedRounded} km/h`,
          ...res,
        };
      }
    }

    // 2. Drift Zone live scoring
    const nearDriftStart = Math.hypot(playerX - driftZone.startPos.x, playerZ - driftZone.startPos.z) < hw + 4;
    const nearDriftEnd = Math.hypot(playerX - driftZone.endPos.x, playerZ - driftZone.endPos.z) < hw + 5;
    let minDistToZone = Infinity;
    for (const pt of driftZone.points) {
      const d = Math.hypot(playerX - pt.x, playerZ - pt.z);
      if (d < minDistToZone) minDistToZone = d;
    }

    if (!driftZone.active && nearDriftStart) {
      driftZone.active = true;
      driftZone.score = 0;
    }
    if (driftZone.active) {
      if (isDrifting && speedKmh > 25) {
        driftZone.score += speedKmh * dt * 11.5;
      }
      if (nearDriftEnd && driftZone.score > 120) {
        driftZone.active = false;
        const finalPts = Math.round(driftZone.score);
        const res = awardBest(driftZone.id, finalPts, driftZone.starTargets, true);
        result = {
          id: `${driftZone.id}_${Date.now()}`,
          kind: 'drift_zone',
          name: driftZone.name,
          valueText: `${finalPts.toLocaleString()} PTS`,
          ...res,
        };
      } else if (minDistToZone > hw + 38) {
        driftZone.active = false;
        driftZone.score = 0;
      } else {
        activeEvent = {
          kind: 'drift',
          label: driftZone.name,
          valueLabel: `${Math.round(driftZone.score).toLocaleString()} PTS`,
          subLabel: isDrifting ? 'SLIDING!' : 'Drift through flags',
          progress: Math.min(1, driftZone.score / driftZone.starTargets[2]),
        };
      }
    }

    // 3. Checkpoint Sprint live race
    if (sprintActive) {
      sprintTimer += dt;
      const cp = sprintCheckpoints[sprintIdx];
      const distCp = Math.hypot(playerX - cp.pos.x, playerZ - cp.pos.z);
      if (distCp < hw + 5.5) {
        cp.ring.visible = false;
        sprintIdx++;
        if (sprintIdx >= sprintCheckpoints.length) {
          sprintActive = false;
          const timeSec = Number(sprintTimer.toFixed(1));
          const res = awardBest(`${region.id}_sprint`, timeSec, [120, 88, 66], false);
          result = {
            id: `sprint_${Date.now()}`,
            kind: 'sprint',
            name: `${region.name} Sprint`,
            valueText: `${timeSec.toFixed(1)}s`,
            ...res,
          };
        } else {
          sprintCheckpoints[sprintIdx].ring.visible = true;
        }
      }
      if (sprintActive) {
        const nextCp = sprintCheckpoints[sprintIdx];
        const nextD = Math.round(Math.hypot(playerX - nextCp.pos.x, playerZ - nextCp.pos.z));
        activeEvent = {
          kind: 'sprint',
          label: `CHECKPOINT ${sprintIdx + 1}/${sprintCheckpoints.length}`,
          valueLabel: `${sprintTimer.toFixed(1)}s`,
          subLabel: `${nextD} m ahead`,
          progress: sprintIdx / sprintCheckpoints.length,
        };
      }
    }

    return {
      activeEvent,
      result,
      totalStars: totalStarsOf(),
      credits: progress.credits,
    };
  };

  return {
    root,
    update,
    startSprint,
    getTotals: () => ({ totalStars: totalStarsOf(), credits: progress.credits }),
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}
