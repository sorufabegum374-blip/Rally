import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CarPaintSwatch } from './types';
import { createCarbonFiberTextures, createHoneycombTexture, createLicensePlateTexture, createMetallicFlakeNormalMap } from './textures';
import { HeroCarRig } from './vehicle';

function addContactShadow(root: THREE.Group, tex: THREE.CanvasTexture, w = 3.5, l = 6.2) {
  const sh = new THREE.Mesh(
    new THREE.PlaneGeometry(w, l),
    new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  sh.rotation.x = -Math.PI / 2;
  sh.position.y = 0.03;
  root.add(sh);
}

function makeSimpleWheel(radius: number, width: number, isOffRoad: boolean, rimMat: THREE.Material, tireMat: THREE.Material, rotorMat: THREE.Material) {
  const spin = new THREE.Group();
  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 28);
  tireGeo.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, tireMat);
  tire.castShadow = true;

  const rimR = radius * (isOffRoad ? 0.56 : 0.66);
  const rimGeo = new THREE.CylinderGeometry(rimR, rimR, width + 0.02, 20);
  rimGeo.rotateZ(Math.PI / 2);
  const rim = new THREE.Mesh(rimGeo, rimMat);

  const rotorGeo = new THREE.CylinderGeometry(rimR * 0.85, rimR * 0.85, width * 0.55, 18);
  rotorGeo.rotateZ(Math.PI / 2);
  const rotor = new THREE.Mesh(rotorGeo, rotorMat);

  spin.add(tire, rotor, rim);
  // Crisp spoke crossbars
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const sp = new THREE.Mesh(new THREE.BoxGeometry(width + 0.04, rimR * 1.85, 0.04), rimMat);
    sp.rotation.x = a;
    spin.add(sp);
  }
  return spin;
}

export function createRallySuv(
  contactShadowTex: THREE.CanvasTexture,
  initialPaint: CarPaintSwatch,
  maxAnisotropy = 4
): HeroCarRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);
  addContactShadow(root, contactShadowTex, 3.6, 6.4);

  const flake = createMetallicFlakeNormalMap(maxAnisotropy);
  const grilleTex = createHoneycombTexture(maxAnisotropy);
  const plateTex = createLicensePlateTexture(maxAnisotropy);
  const carbon = createCarbonFiberTextures(maxAnisotropy);

  const paintMaterial = new THREE.MeshPhysicalMaterial({
    color: initialPaint.hex,
    metalness: Math.min(0.85, initialPaint.metalness),
    roughness: Math.max(0.14, initialPaint.roughness),
    normalMap: flake,
    normalScale: new THREE.Vector2(0.06, 0.06),
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    envMapIntensity: 2.2,
  });
  const blackClad = new THREE.MeshStandardMaterial({ color: 0x15181d, roughness: 0.72, metalness: 0.22 });
  const rackMat = new THREE.MeshStandardMaterial({ map: carbon.map, metalness: 0.55, roughness: 0.42 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x060b12,
    roughness: 0.03,
    metalness: 0.14,
    clearcoat: 1.0,
    envMapIntensity: 2.4,
    transparent: true,
    opacity: 0.78,
  });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 0.92 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0x8f98a3, metalness: 0.9, roughness: 0.24 });
  const headLightMaterial = new THREE.MeshStandardMaterial({ color: 0xf8fafc, emissive: 0xfff5db, emissiveIntensity: 2.0 });
  const tailLightMaterial = new THREE.MeshStandardMaterial({ color: 0x7f1d1d, emissive: 0xef4444, emissiveIntensity: 1.2 });
  const rotorMaterial = new THREE.MeshStandardMaterial({ color: 0x525b66, metalness: 0.85, roughness: 0.35, emissive: 0xff4500, emissiveIntensity: 0 });

  // Sculpted rugged SUV body silhouette
  const shape = new THREE.Shape();
  shape.moveTo(-2.22, 0.52);
  shape.lineTo(-2.12, 1.08);
  shape.lineTo(-1.05, 1.18);
  shape.lineTo(-0.56, 1.88);
  shape.lineTo(1.88, 1.90);
  shape.lineTo(2.14, 1.16);
  shape.lineTo(2.18, 0.54);
  shape.closePath();
  const bodyGeo = new THREE.ExtrudeGeometry(shape, { depth: 1.96, bevelEnabled: true, bevelSegments: 4, bevelSize: 0.08, bevelThickness: 0.08 });
  bodyGeo.center();
  bodyGeo.rotateY(-Math.PI / 2);
  const bodyMesh = new THREE.Mesh(bodyGeo, paintMaterial);
  bodyMesh.position.y = 1.22;
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  bodyGroup.add(bodyMesh);

  // Protective lower cladding + aggressive bumpers + bullbar
  const cladding = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.28, 4.46), blackClad);
  cladding.position.set(0, 0.62, 0);
  const bullBar = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.38, 0.26), blackClad);
  bullBar.position.set(0, 0.82, -2.30);
  const grille = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.36, 0.08), new THREE.MeshStandardMaterial({ map: grilleTex }));
  grille.position.set(0, 0.96, -2.26);
  bodyGroup.add(cladding, bullBar, grille);

  // Wide wraparound tinted windows
  const windF = new THREE.Mesh(new THREE.BoxGeometry(1.84, 0.56, 0.08), glassMat);
  windF.position.set(0, 1.56, -0.84);
  windF.rotation.x = 0.42;
  const sideWin = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.54, 2.38), glassMat);
  sideWin.position.set(0, 1.58, 0.66);
  const windR = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.54, 0.08), glassMat);
  windR.position.set(0, 1.56, 2.08);
  windR.rotation.x = -0.18;
  bodyGroup.add(windF, sideWin, windR);

  // Roof Expedition Rack + LED Auxiliary Light Bar
  const rack = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.14, 2.18), rackMat);
  rack.position.set(0, 2.04, 0.62);
  const lightBar = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.09, 0.12), headLightMaterial);
  lightBar.position.set(0, 2.02, -0.50);
  bodyGroup.add(rack, lightBar);

  // Rear Spare Wheel + License Plate + Taillights + Headlights
  const spare = makeSimpleWheel(0.42, 0.28, true, rimMat, tireMat, rotorMaterial);
  spare.rotation.y = Math.PI / 2;
  spare.position.set(0, 1.24, 2.28);
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.15, 0.03), new THREE.MeshStandardMaterial({ map: plateTex }));
  plate.position.set(0, 0.72, 2.26);
  const tlL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.42, 0.08), tailLightMaterial);
  tlL.position.set(-0.88, 1.05, 2.22);
  const tlR = tlL.clone();
  tlR.position.x = 0.88;
  const hlL = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.2, 0.1), headLightMaterial);
  hlL.position.set(-0.76, 0.96, -2.26);
  const hlR = hlL.clone();
  hlR.position.x = 0.76;
  bodyGroup.add(spare, plate, tlL, tlR, hlL, hlR);

  const steeringWheel = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.02, 8, 18), blackClad);
  steeringWheel.position.set(0.42, 1.38, -0.45);
  bodyGroup.add(steeringWheel);

  // Headlight beams
  const headLights: THREE.SpotLight[] = [];
  for (const sx of [-0.74, 0.74]) {
    const sp = new THREE.SpotLight(0xfff4dd, 0, 140, Math.PI / 5, 0.65, 1.15);
    sp.position.set(sx, 1.05, -2.22);
    sp.target.position.set(sx * 1.4, -0.4, -46);
    bodyGroup.add(sp, sp.target);
    headLights.push(sp);
  }

  // Dual off-road exhausts + flames
  const nitroFlames: THREE.Mesh[] = [];
  const backfireFlashes: THREE.Mesh[] = [];
  const flameMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
  const popMat = new THREE.MeshBasicMaterial({ color: 0xff8c1a, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
  for (const sx of [-0.55, 0.55]) {
    const fl = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.95, 8).rotateX(Math.PI / 2), flameMat);
    fl.position.set(sx, 0.46, 2.75);
    fl.visible = false;
    const pop = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 8), popMat);
    pop.position.set(sx, 0.46, 2.38);
    pop.visible = false;
    bodyGroup.add(fl, pop);
    nitroFlames.push(fl);
    backfireFlashes.push(pop);
  }

  // 4 chunky all-terrain 4x4 wheels
  const wheels: THREE.Group[] = [];
  const frontSteerPivots: THREE.Group[] = [];
  for (const wc of [
    { x: -1.08, z: -1.36, front: true },
    { x: 1.08, z: -1.36, front: true },
    { x: -1.08, z: 1.38, front: false },
    { x: 1.08, z: 1.38, front: false },
  ]) {
    const piv = new THREE.Group();
    piv.position.set(wc.x, 0.46, wc.z);
    root.add(piv);
    const wh = makeSimpleWheel(0.46, 0.34, true, rimMat, tireMat, rotorMaterial);
    piv.add(wh);
    wheels.push(wh);
    if (wc.front) frontSteerPivots.push(piv);
  }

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
    applyPaint: (sw) => {
      paintMaterial.color.set(sw.hex);
      paintMaterial.metalness = Math.min(0.85, sw.metalness);
      paintMaterial.roughness = Math.max(0.14, sw.roughness);
    },
    setLightsNight: (n) => {
      headLightMaterial.emissiveIntensity = n ? 3.8 : 1.9;
      headLights.forEach((s) => (s.intensity = n ? 44 : 0));
    },
    setBrakeGlow: (h) => {
      rotorMaterial.emissiveIntensity = h * 2.2;
    },
  };
}

export function createMuscleCoupe(
  contactShadowTex: THREE.CanvasTexture,
  initialPaint: CarPaintSwatch,
  maxAnisotropy = 4
): HeroCarRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);
  addContactShadow(root, contactShadowTex, 3.4, 6.4);

  const flake = createMetallicFlakeNormalMap(maxAnisotropy);
  const plateTex = createLicensePlateTexture(maxAnisotropy);
  const grilleTex = createHoneycombTexture(maxAnisotropy);

  const paintMaterial = new THREE.MeshPhysicalMaterial({
    color: initialPaint.hex,
    metalness: Math.min(0.92, initialPaint.metalness + 0.08),
    roughness: Math.max(0.1, initialPaint.roughness - 0.04),
    normalMap: flake,
    normalScale: new THREE.Vector2(0.055, 0.055),
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    envMapIntensity: 2.45,
  });
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.25, metalness: 0.35 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, metalness: 0.96, roughness: 0.14 });
  const trimBlack = new THREE.MeshStandardMaterial({ color: 0x101317, roughness: 0.56 });
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x050910, roughness: 0.025, clearcoat: 1.0, envMapIntensity: 2.5, transparent: true, opacity: 0.72 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x131519, roughness: 0.88 });
  const headLightMaterial = new THREE.MeshStandardMaterial({ color: 0xf8fafc, emissive: 0xfff3d4, emissiveIntensity: 2.0 });
  const tailLightMaterial = new THREE.MeshStandardMaterial({ color: 0x7f1d1d, emissive: 0xf42424, emissiveIntensity: 1.3 });
  const rotorMaterial = new THREE.MeshStandardMaterial({ color: 0x525b66, metalness: 0.86, roughness: 0.34, emissive: 0xff4500, emissiveIntensity: 0 });

  // Aggressive long-hood muscle fastback profile
  const mShape = new THREE.Shape();
  mShape.moveTo(-2.34, 0.34);
  mShape.lineTo(-2.22, 0.84);
  mShape.lineTo(-0.78, 0.96);
  mShape.lineTo(-0.18, 1.36);
  mShape.lineTo(0.84, 1.36);
  mShape.lineTo(1.78, 0.98);
  mShape.lineTo(2.26, 0.86);
  mShape.lineTo(2.22, 0.34);
  mShape.closePath();
  const bodyGeo = new THREE.ExtrudeGeometry(mShape, { depth: 1.92, bevelEnabled: true, bevelSegments: 5, bevelSize: 0.085, bevelThickness: 0.085 });
  bodyGeo.center();
  bodyGeo.rotateY(-Math.PI / 2);
  const bodyMesh = new THREE.Mesh(bodyGeo, paintMaterial);
  bodyMesh.position.y = 0.82;
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  bodyGroup.add(bodyMesh);

  // Twin racing stripes along hood, roof & deck
  for (const sx of [-0.22, 0.22]) {
    const hoodStripe = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.02, 1.48), stripeMat);
    hoodStripe.position.set(sx, 0.97, -1.52);
    hoodStripe.rotation.x = 0.08;
    const roofStripe = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.02, 1.05), stripeMat);
    roofStripe.position.set(sx, 1.44, 0.32);
    bodyGroup.add(hoodStripe, roofStripe);
  }

  // Raised chrome V8 Supercharger blower scoop on hood!
  const blower = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.22, 0.72), chromeMat);
  blower.position.set(0, 1.06, -1.32);
  const scoopMouth = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.14, 0.06), new THREE.MeshStandardMaterial({ map: grilleTex }));
  scoopMouth.position.set(0, 1.09, -1.69);
  bodyGroup.add(blower, scoopMouth);

  // Glasshouse + Rear Louvered Ducktail Spoiler
  const glass = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.38, 1.75), glassMat);
  glass.position.set(0, 1.20, 0.28);
  const duckTail = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.18, 0.24), trimBlack);
  duckTail.position.set(0, 1.02, 2.22);
  duckTail.rotation.x = -0.35;
  bodyGroup.add(glass, duckTail);

  // Quad chrome nose headlights + tri-bar rear taillights + BD plate
  const grille = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.22, 0.08), new THREE.MeshStandardMaterial({ map: grilleTex }));
  grille.position.set(0, 0.60, -2.41);
  bodyGroup.add(grille);
  for (const sx of [-0.78, 0.78]) {
    const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.10, 0.08, 14).rotateX(Math.PI / 2), headLightMaterial);
    hl.position.set(sx, 0.64, -2.40);
    bodyGroup.add(hl);
    for (const barOff of [-0.14, 0, 0.14]) {
      const tb = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, 0.06), tailLightMaterial);
      tb.position.set(sx + barOff, 0.72, 2.30);
      bodyGroup.add(tb);
    }
  }
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.15, 0.03), new THREE.MeshStandardMaterial({ map: plateTex }));
  plate.position.set(0, 0.56, 2.32);
  bodyGroup.add(plate);

  const steeringWheel = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.02, 8, 18), trimBlack);
  steeringWheel.position.set(0.36, 1.05, -0.32);
  bodyGroup.add(steeringWheel);

  const headLights: THREE.SpotLight[] = [];
  for (const sx of [-0.76, 0.76]) {
    const sp = new THREE.SpotLight(0xfff4dd, 0, 130, Math.PI / 5, 0.65, 1.15);
    sp.position.set(sx, 0.72, -2.35);
    sp.target.position.set(sx * 1.4, -0.45, -45);
    bodyGroup.add(sp, sp.target);
    headLights.push(sp);
  }

  const nitroFlames: THREE.Mesh[] = [];
  const backfireFlashes: THREE.Mesh[] = [];
  const flameMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
  const popMat = new THREE.MeshBasicMaterial({ color: 0xff8c1a, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
  for (const sx of [-0.60, 0.60]) {
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.24, 16).rotateX(Math.PI / 2), chromeMat);
    tip.position.set(sx, 0.36, 2.28);
    const fl = new THREE.Mesh(new THREE.ConeGeometry(0.08, 1.12, 8).rotateX(Math.PI / 2), flameMat);
    fl.position.set(sx, 0.36, 2.86);
    fl.visible = false;
    const pop = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 8), popMat);
    pop.position.set(sx, 0.36, 2.46);
    pop.visible = false;
    bodyGroup.add(tip, fl, pop);
    nitroFlames.push(fl);
    backfireFlashes.push(pop);
  }

  const wheels: THREE.Group[] = [];
  const frontSteerPivots: THREE.Group[] = [];
  for (const wc of [
    { x: -1.01, z: -1.42, front: true, r: 0.38, w: 0.28 },
    { x: 1.01, z: -1.42, front: true, r: 0.38, w: 0.28 },
    { x: -1.05, z: 1.38, front: false, r: 0.42, w: 0.38 },
    { x: 1.05, z: 1.38, front: false, r: 0.42, w: 0.38 },
  ]) {
    const piv = new THREE.Group();
    piv.position.set(wc.x, wc.r, wc.z);
    root.add(piv);
    const wh = makeSimpleWheel(wc.r, wc.w, false, chromeMat, tireMat, rotorMaterial);
    piv.add(wh);
    wheels.push(wh);
    if (wc.front) frontSteerPivots.push(piv);
  }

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
    applyPaint: (sw) => {
      paintMaterial.color.set(sw.hex);
      paintMaterial.metalness = Math.min(0.92, sw.metalness + 0.08);
      paintMaterial.roughness = Math.max(0.1, sw.roughness - 0.04);
    },
    setLightsNight: (n) => {
      headLightMaterial.emissiveIntensity = n ? 3.8 : 1.9;
      headLights.forEach((s) => (s.intensity = n ? 42 : 0));
    },
    setBrakeGlow: (h) => {
      rotorMaterial.emissiveIntensity = h * 2.5;
    },
  };
}

// Loads ANY user-selected local .GLB / .GLTF 3D car model, auto-scales to real ~4.5m length, grounds flush on road!
export async function loadCustomGlbCar(
  file: File,
  contactShadowTex: THREE.CanvasTexture,
  fallbackPaint: CarPaintSwatch
): Promise<HeroCarRig> {
  const url = URL.createObjectURL(file);
  const loader = new GLTFLoader();
  try {
    const gltf = await loader.loadAsync(url);
    const model = gltf.scene;

    // Normalize bounding box to ~4.55m real car length & flush ground contact
    const box = new THREE.Box3().setFromObject(model);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const maxHoriz = Math.max(size.x, size.z) || 1;
    const scale = 4.55 / maxHoriz;
    model.scale.setScalar(scale);

    // If model was exported facing X instead of Z, rotate to align along Z road direction
    if (size.x > size.z * 1.15) {
      model.rotation.y = Math.PI / 2;
    }

    const scaledBox = new THREE.Box3().setFromObject(model);
    const scaledCenter = new THREE.Vector3();
    scaledBox.getCenter(scaledCenter);
    model.position.x -= scaledCenter.x;
    model.position.z -= scaledCenter.z;
    model.position.y -= scaledBox.min.y;

    const paintMaterial = new THREE.MeshPhysicalMaterial({
      color: fallbackPaint.hex,
      metalness: 0.78,
      roughness: 0.16,
      clearcoat: 1.0,
      envMapIntensity: 2.2,
    });
    const tailLightMaterial = new THREE.MeshStandardMaterial({ color: 0x7f1d1d, emissive: 0xef4444, emissiveIntensity: 1.2 });
    const headLightMaterial = new THREE.MeshStandardMaterial({ color: 0xf8fafc, emissive: 0xe6f2ff, emissiveIntensity: 1.8 });
    const rotorMaterial = new THREE.MeshStandardMaterial({ color: 0x525b66, metalness: 0.85, roughness: 0.35 });

    model.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        if (mesh.material && 'envMapIntensity' in mesh.material) {
          (mesh.material as THREE.MeshStandardMaterial).envMapIntensity = 1.65;
        }
      }
    });

    const root = new THREE.Group();
    const bodyGroup = new THREE.Group();
    bodyGroup.add(model);
    root.add(bodyGroup);
    addContactShadow(root, contactShadowTex, 3.6, 6.4);

    const headLights: THREE.SpotLight[] = [];
    for (const sx of [-0.66, 0.66]) {
      const sp = new THREE.SpotLight(0xfff4dd, 0, 140, Math.PI / 5, 0.65, 1.15);
      sp.position.set(sx, 0.72, -2.2);
      sp.target.position.set(sx * 1.3, -0.45, -45);
      bodyGroup.add(sp, sp.target);
      headLights.push(sp);
    }

    const steeringWheel = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.01, 0.01), new THREE.MeshBasicMaterial({ visible: false }));
    bodyGroup.add(steeringWheel);

    return {
      root,
      bodyGroup,
      wheels: [],
      frontSteerPivots: [],
      steeringWheel,
      paintMaterial,
      tailLightMaterial,
      headLightMaterial,
      rotorMaterial,
      headLights,
      nitroFlames: [],
      backfireFlashes: [],
      applyPaint: (sw) => {
        paintMaterial.color.set(sw.hex);
      },
      setLightsNight: (n) => {
        headLights.forEach((s) => (s.intensity = n ? 42 : 0));
      },
      setBrakeGlow: () => {},
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}
