import { CarSpec, SurfaceType, WeatherType } from './types';
import { WorldTerrainSystem } from './terrain';

export interface DrivingInput {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  handbrake: boolean;
  nitro: boolean;
  steer?: number; // continuous analog steering (-1 right .. +1 left) for Wheel Slider & Gyro Tilt
}

export interface VehicleState {
  x: number;
  y: number;
  z: number;
  heading: number; // radians, 0 faces -Z
  vx: number;
  vz: number;
  speed: number; // signed forward speed (m/s)
  steerAngle: number;
  wheelSpin: number;
  bodyPitch: number;
  bodyRoll: number;
  terrainPitch: number;
  terrainRoll: number;
  rpm: number;
  gear: number; // -1 = R, 0 = N, 1..6
  nitro: number; // 0..100
  isNitroActive: boolean;
  isDrifting: boolean;
  isBraking: boolean;
  surface: SurfaceType;
  distanceMeters: number;
  cameraShake: number;
}

const SURFACE_STATS: Record<SurfaceType, { grip: number; drag: number }> = {
  ASPHALT: { grip: 1.0, drag: 0.006 },
  BRIDGE: { grip: 0.98, drag: 0.006 },
  GRAVEL: { grip: 0.72, drag: 0.013 },
  GRASS: { grip: 0.68, drag: 0.016 },
  'WET SAND': { grip: 0.62, drag: 0.019 },
  SAND: { grip: 0.54, drag: 0.025 },
  MUD: { grip: 0.48, drag: 0.029 },
  SNOW: { grip: 0.52, drag: 0.02 },
  ICE: { grip: 0.34, drag: 0.008 },
};

export function createInitialVehicleState(terrainSys: WorldTerrainSystem): VehicleState {
  const s = terrainSys.samples[0];
  const heading = Math.atan2(-s.tx, -s.tz);
  const startY = s.isBridge ? s.y : terrainSys.groundHeightAt(s.x, s.z);
  return {
    x: s.x,
    y: startY,
    z: s.z,
    heading,
    vx: 0,
    vz: 0,
    speed: 0,
    steerAngle: 0,
    wheelSpin: 0,
    bodyPitch: 0,
    bodyRoll: 0,
    terrainPitch: 0,
    terrainRoll: 0,
    rpm: 1100,
    gear: 1,
    nitro: 100,
    isNitroActive: false,
    isDrifting: false,
    isBraking: false,
    surface: 'ASPHALT',
    distanceMeters: 0,
    cameraShake: 0,
  };
}

export function stepVehiclePhysics(
  state: VehicleState,
  input: DrivingInput,
  dt: number,
  terrainSys: WorldTerrainSystem,
  weather: WeatherType,
  carSpec?: CarSpec
) {
  const forwardX = -Math.sin(state.heading);
  const forwardZ = -Math.cos(state.heading);
  const rightX = Math.cos(state.heading);
  const rightZ = -Math.sin(state.heading);

  // Decompose velocity into forward / lateral
  let vForward = state.vx * forwardX + state.vz * forwardZ;
  let vLateral = state.vx * rightX + state.vz * rightZ;

  // Detect surface under car
  const surface = terrainSys.surfaceAt(state.x, state.z, state.y);
  state.surface = surface;
  const sStats = SURFACE_STATS[surface];
  const isOffRoad = surface !== 'ASPHALT' && surface !== 'BRIDGE';
  const wetMult = weather === 'rain' || weather === 'storm' ? 0.78 : weather === 'snow' ? 0.72 : 1.0;
  const gripBase = sStats.grip + (isOffRoad ? carSpec?.offRoadGripBonus ?? 0 : 0);
  const grip = gripBase * (carSpec?.gripMult ?? 1.0) * wetMult;

  // Nitro boost logic
  const wantsNitro = input.nitro && input.forward && state.nitro > 4;
  state.isNitroActive = wantsNitro;
  if (wantsNitro) {
    state.nitro = Math.max(0, state.nitro - 28 * dt);
  } else {
    state.nitro = Math.min(100, state.nitro + (state.isDrifting ? 14 : 5.5) * dt);
  }

  // Throttle, braking, reverse
  const maxSpeed = wantsNitro ? (carSpec?.nitroSpeedMs ?? 74) : (carSpec?.maxSpeedMs ?? 58);
  const accelForce = wantsNitro ? (carSpec?.accel ?? 25) * 1.65 : (carSpec?.accel ?? 25);
  const brakeForce = carSpec?.brake ?? 38;
  state.isBraking = (input.backward && vForward > 1.5) || input.handbrake;

  if (input.forward) {
    if (vForward < 0) vForward += brakeForce * dt;
    else vForward += accelForce * (1 - Math.max(0, vForward / maxSpeed) * 0.78) * dt;
  } else if (input.backward) {
    if (vForward > 1.5) vForward -= brakeForce * dt;
    else vForward = Math.max(-18, vForward - 16 * dt);
  } else {
    // Engine braking
    vForward *= Math.exp(-0.55 * dt);
  }

  if (input.handbrake) {
    vForward *= Math.exp(-2.1 * dt);
  }

  // Rolling & aerodynamic drag
  const aeroDrag = 0.00024 * vForward * Math.abs(vForward);
  vForward -= (vForward * sStats.drag * 8 + aeroDrag) * dt;

  // Steering: smooth analog input (wheel/gyro) OR crisp button steering
  const buttonSteer = (input.left ? 1 : 0) - (input.right ? 1 : 0);
  const steerInput =
    typeof input.steer === 'number' && Math.abs(input.steer) > 0.01
      ? Math.max(-1, Math.min(1, input.steer))
      : buttonSteer;
  const targetSteer = steerInput * (input.handbrake ? 0.62 : 0.48);
  state.steerAngle += (targetSteer - state.steerAngle) * (1 - Math.exp(-11 * dt));

  const speedFactor = Math.min(1, Math.abs(vForward) / 9);
  const highSpeedDamp = 1 / (1 + Math.abs(vForward) * 0.022);
  const dirSign = vForward >= -0.2 ? 1 : -1;
  const yawRate = steerInput * 2.15 * speedFactor * highSpeedDamp * dirSign * (input.handbrake ? 1.48 : 1.0);
  state.heading += yawRate * dt;

  // Lateral grip & drift slide (tuned by vehicle driftEase!)
  const driftEase = carSpec?.driftEase ?? 1.0;
  const latGrip = (input.handbrake ? 1.6 : 6.4 * grip) / driftEase;
  vLateral *= Math.exp(-latGrip * dt);

  state.isDrifting = Math.abs(vLateral) > 3.2 && Math.abs(vForward) > 8;

  // Recombine velocity
  const newFwdX = -Math.sin(state.heading);
  const newFwdZ = -Math.cos(state.heading);
  const newRightX = Math.cos(state.heading);
  const newRightZ = -Math.sin(state.heading);

  state.vx = newFwdX * vForward + newRightX * vLateral;
  state.vz = newFwdZ * vForward + newRightZ * vLateral;
  state.speed = vForward;

  const prevX = state.x;
  const prevZ = state.z;
  state.x += state.vx * dt;
  state.z += state.vz * dt;

  // Check road/bridge geometry around new position so car never drops off Padma Bridge or hits an invisible wall!
  const roadInfo = terrainSys.roadHeightAt(state.x, state.z);
  const halfW = terrainSys.region.roadWidth * 0.5;
  // Signed perpendicular offset across the bridge deck (positive = right side, negative = left side)
  const rdx = state.x - roadInfo.sample.x;
  const rdz = state.z - roadInfo.sample.z;
  const latSigned = rdx * roadInfo.sample.nx + rdz * roadInfo.sample.nz;
  const onBridgeCorridor = roadInfo.sample.isBridge && Math.abs(latSigned) < halfW + 4.0 && roadInfo.dist < halfW + 5.0;

  if (onBridgeCorridor) {
    // Smooth concrete bridge barrier glide strictly along perpendicular normal (NEVER blocks forward/backward travel!)
    const maxLat = halfW + 0.35; // aligns cleanly with visible inner face of concrete jersey barriers
    if (Math.abs(latSigned) > maxLat) {
      const side = latSigned > 0 ? 1 : -1;
      const nx = roadInfo.sample.nx * side;
      const nz = roadInfo.sample.nz * side;
      const excess = Math.abs(latSigned) - maxLat;
      state.x -= nx * excess;
      state.z -= nz * excess;
      // Remove only outward sideways velocity so forward momentum glides effortlessly along the bridge rail
      const vDotN = state.vx * nx + state.vz * nz;
      if (vDotN > 0) {
        state.vx -= nx * vDotN * 1.0;
        state.vz -= nz * vDotN * 1.0;
      }
      state.cameraShake = Math.min(0.18, state.cameraShake + 0.04);
    }
  } else if (terrainSys.region.hasWater && !roadInfo.onRoad && roadInfo.dist > halfW + 4.5) {
    // Soft shoreline guide strictly off-road & clear of bridge approaches so Padma River never pushes cars off ramps
    const targetY = terrainSys.groundHeightAt(state.x, state.z);
    if (targetY < terrainSys.region.waterLevel - 0.35) {
      const toRoadX = roadInfo.sample.x - state.x;
      const toRoadZ = roadInfo.sample.z - state.z;
      const len = Math.hypot(toRoadX, toRoadZ) || 1;
      const rx = toRoadX / len;
      const rz = toRoadZ / len;
      state.x += rx * 0.85;
      state.z += rz * 0.85;
      const vDotToRoad = state.vx * rx + state.vz * rz;
      if (vDotToRoad < 0) {
        state.vx -= rx * vDotToRoad * 1.05;
        state.vz -= rz * vDotToRoad * 1.05;
      }
      state.cameraShake = Math.min(0.2, state.cameraShake + 0.05);
    }
  }

  // Natural world outer perimeter soft bounce (prevents driving into infinity void)
  const maxRadius = 780;
  const distFromCenter = Math.hypot(state.x, state.z);
  if (distFromCenter > maxRadius) {
    const nx = state.x / distFromCenter;
    const nz = state.z / distFromCenter;
    state.x = nx * maxRadius;
    state.z = nz * maxRadius;
    const vDotN = state.vx * nx + state.vz * nz;
    if (vDotN > 0) {
      state.vx -= nx * vDotN * 1.2;
      state.vz -= nz * vDotN * 1.2;
    }
    state.cameraShake = Math.min(0.35, state.cameraShake + 0.14);
  }

  const finalY = onBridgeCorridor
    ? roadInfo.roadY
    : terrainSys.groundHeightAt(state.x, state.z);
  state.y += (finalY - state.y) * (1 - Math.exp(-22 * dt));
  state.distanceMeters += Math.hypot(state.x - prevX, state.z - prevZ);

  // Align chassis pitch & roll smoothly (on bridges sample spline roadY so edges never snap roll toward riverbed!)
  const sampleH = (sx: number, sz: number) => {
    const ri = terrainSys.roadHeightAt(sx, sz);
    if (onBridgeCorridor || (ri.sample.isBridge && ri.dist <= halfW + 2.4)) {
      return ri.roadY;
    }
    return terrainSys.groundHeightAt(sx, sz);
  };
  const hFront = sampleH(state.x + newFwdX * 2.1, state.z + newFwdZ * 2.1);
  const hBack = sampleH(state.x - newFwdX * 2.1, state.z - newFwdZ * 2.1);
  const hRight = sampleH(state.x + newRightX * 1.1, state.z + newRightZ * 1.1);
  const hLeft = sampleH(state.x - newRightX * 1.1, state.z - newRightZ * 1.1);

  const desiredPitch = Math.max(-0.35, Math.min(0.35, Math.atan2(hFront - hBack, 4.2)));
  const desiredRoll = Math.max(-0.28, Math.min(0.28, Math.atan2(hLeft - hRight, 2.2)));
  state.terrainPitch += (desiredPitch - state.terrainPitch) * (1 - Math.exp(-10 * dt));
  state.terrainRoll += (desiredRoll - state.terrainRoll) * (1 - Math.exp(-10 * dt));

  // Dynamic suspension body dive/squat & cornering weight-transfer roll
  const rollMult = carSpec?.bodyRollMult ?? 1.0;
  const accelTransfer = input.forward && vForward < maxSpeed - 2 ? (wantsNitro ? 0.056 : 0.04) : 0;
  const brakeTransfer = state.isBraking ? 0.058 : 0;
  const targetBodyPitch = (accelTransfer - brakeTransfer) * rollMult;
  const targetBodyRoll =
    (steerInput * Math.min(Math.abs(vForward) / 26, 1) * 0.068 +
    Math.max(-0.04, Math.min(0.04, vLateral * 0.0045))) * rollMult;
  state.bodyPitch += (targetBodyPitch - state.bodyPitch) * (1 - Math.exp(-8.5 * dt));
  state.bodyRoll += (targetBodyRoll - state.bodyRoll) * (1 - Math.exp(-9.0 * dt));

  // Wheel rotation
  state.wheelSpin += (vForward / 0.39) * dt;

  // Automatic 6-gear transmission + RPM curve
  const speedKmh = Math.abs(vForward) * 3.6;
  if (vForward < -0.8) {
    state.gear = -1;
    state.rpm = 1600 + (speedKmh / 65) * 5800;
  } else if (speedKmh < 2.5) {
    state.gear = 1;
    state.rpm = 1100 + (input.forward ? 2200 : 0);
  } else {
    const thresholds = [0, 38, 72, 110, 152, 198, 280];
    let g = 1;
    for (let i = 1; i <= 6; i++) {
      if (speedKmh >= thresholds[i - 1]) g = i;
    }
    state.gear = g;
    const low = thresholds[g - 1];
    const high = thresholds[g];
    const ratio = Math.max(0, Math.min(1, (speedKmh - low) / (high - low)));
    state.rpm = 2400 + ratio * 5700 + (wantsNitro ? 420 : 0);
  }

  // Decay camera shake smoothly
  state.cameraShake *= Math.exp(-6.5 * dt);
}
