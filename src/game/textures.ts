import * as THREE from 'three';

function createCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

// Converts a grayscale height canvas into a true tangent-space RGB Normal Map (Sobel filter)
function heightCanvasToNormalTexture(
  src: HTMLCanvasElement,
  strength: number,
  repeatX = 1,
  repeatY = 1,
  maxAnisotropy = 4
): THREE.CanvasTexture {
  const w = src.width;
  const h = src.height;
  const sCtx = src.getContext('2d')!;
  const sData = sCtx.getImageData(0, 0, w, h).data;

  const [out, oCtx] = createCanvas(w, h);
  const oImg = oCtx.createImageData(w, h);
  const od = oImg.data;

  const sample = (x: number, y: number): number => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return sData[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1.0 / Math.sqrt(dx * dx + dy * dy + dz * dz);

      const idx = (y * w + x) * 4;
      od[idx] = Math.round((dx * invLen * 0.5 + 0.5) * 255);
      od[idx + 1] = Math.round((dy * invLen * 0.5 + 0.5) * 255);
      od[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      od[idx + 3] = 255;
    }
  }

  oCtx.putImageData(oImg, 0, 0);
  const tex = new THREE.CanvasTexture(out);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export interface RoadTextures {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

export function createRoadTextures(
  roadHex: string,
  laneHex: string,
  edgeHex: string,
  maxAnisotropy: number
): RoadTextures {
  const w = 1024;
  const h = 1024;

  // 1. Photorealistic weathered asphalt albedo
  const [c, ctx] = createCanvas(w, h);
  ctx.fillStyle = roadHex;
  ctx.fillRect(0, 0, w, h);

  // Height canvas for Sobel normal map
  const [ch, hCtx] = createCanvas(512, 512);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, 512, 512);

  // Broad patchiness / moisture streaks
  for (let i = 0; i < 160; i++) {
    const px = Math.random() * w;
    const py = Math.random() * h;
    const pr = 40 + Math.random() * 140;
    const g = ctx.createRadialGradient(px, py, 2, px, py, pr);
    const dark = Math.random() > 0.45;
    g.addColorStop(0, dark ? 'rgba(12,14,16,0.08)' : 'rgba(180,175,165,0.05)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(px - pr, py - pr, pr * 2, pr * 2);
  }

  // Fine stone aggregate mineral flecks
  for (let i = 0; i < 65000; i++) {
    const x = Math.random() * w;
    const y = Math.random() * h;
    const s = Math.random() * 2.2 + 0.6;
    const light = Math.random();
    if (light > 0.85) {
      ctx.fillStyle = `rgba(215,212,204,${0.08 + Math.random() * 0.12})`;
    } else if (light < 0.25) {
      ctx.fillStyle = `rgba(10,12,14,${0.12 + Math.random() * 0.16})`;
    } else {
      ctx.fillStyle = `rgba(120,118,112,${0.06 + Math.random() * 0.08})`;
    }
    ctx.fillRect(x, y, s, s);
  }

  for (let i = 0; i < 36000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 50 + Math.floor(Math.random() * 155);
    hCtx.fillStyle = `rgb(${v},${v},${v})`;
    hCtx.fillRect(x, y, 1.5, 1.5);
  }

  // Subtle tar crack repairs
  ctx.strokeStyle = 'rgba(14, 15, 17, 0.58)';
  hCtx.strokeStyle = 'rgb(28,28,28)';
  for (let k = 0; k < 5; k++) {
    let cx = Math.random() * w;
    let cy = Math.random() * h;
    ctx.lineWidth = 2 + Math.random() * 2.5;
    hCtx.lineWidth = 1.6;
    ctx.beginPath();
    hCtx.beginPath();
    ctx.moveTo(cx, cy);
    hCtx.moveTo(cx * 0.5, cy * 0.5);
    for (let s = 0; s < 14; s++) {
      cx += (Math.random() - 0.5) * 44;
      cy += Math.random() * 48;
      ctx.lineTo(cx, cy);
      hCtx.lineTo(cx * 0.5, cy * 0.5);
    }
    ctx.stroke();
    hCtx.stroke();
  }

  // Darkened rubber tire tracks in both lanes
  const drawTrack = (xCenter: number, width: number, alpha: number) => {
    const g = ctx.createLinearGradient(xCenter - width, 0, xCenter + width, 0);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.5, `rgba(8,10,12,${alpha})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(xCenter - width, 0, width * 2, h);
  };
  drawTrack(w * 0.22, w * 0.055, 0.24);
  drawTrack(w * 0.36, w * 0.055, 0.22);
  drawTrack(w * 0.64, w * 0.055, 0.22);
  drawTrack(w * 0.78, w * 0.055, 0.24);

  // Dusty gravel shoulders + edge dirt fade
  const shL = ctx.createLinearGradient(0, 0, w * 0.09, 0);
  shL.addColorStop(0, 'rgba(138,124,98,0.85)');
  shL.addColorStop(0.6, 'rgba(122,110,88,0.32)');
  shL.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = shL;
  ctx.fillRect(0, 0, w * 0.09, h);

  const shR = ctx.createLinearGradient(w, 0, w * 0.91, 0);
  shR.addColorStop(0, 'rgba(138,124,98,0.85)');
  shR.addColorStop(0.6, 'rgba(122,110,88,0.32)');
  shR.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = shR;
  ctx.fillRect(w * 0.91, 0, w * 0.09, h);

  // Slightly weathered thermoplastic outer lines
  ctx.fillStyle = edgeHex;
  ctx.globalAlpha = 0.88;
  ctx.fillRect(w * 0.072, 0, w * 0.015, h);
  ctx.fillRect(w * 0.913, 0, w * 0.015, h);

  // Dashed center line with realistic slight wear
  ctx.fillStyle = laneHex;
  ctx.globalAlpha = 0.86;
  for (let y = 24; y < h; y += 256) {
    ctx.fillRect(w * 0.492, y, w * 0.016, 128);
  }
  ctx.globalAlpha = 1;

  // Wear scuffs across painted lines
  for (let i = 0; i < 600; i++) {
    ctx.fillStyle = 'rgba(42,45,48,0.22)';
    ctx.fillRect(Math.random() * w, Math.random() * h, 6, 3);
  }

  const map = new THREE.CanvasTexture(c);
  map.wrapS = THREE.ClampToEdgeWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const normalMap = heightCanvasToNormalTexture(ch, 2.4, 1, 1, maxAnisotropy);

  // 3. Roughness map: worn tire tracks are smoother (reflect sky/sun), shoulders matte
  const [cr, rCtx] = createCanvas(512, 512);
  rCtx.fillStyle = '#cfcfcf';
  rCtx.fillRect(0, 0, 512, 512);
  // Matte shoulders
  rCtx.fillStyle = '#f2f2f2';
  rCtx.fillRect(0, 0, 512 * 0.07, 512);
  rCtx.fillRect(512 * 0.93, 0, 512 * 0.07, 512);
  // Smoother rubber-polished tire lanes
  const roughTrack = (xc: number) => {
    const g = rCtx.createLinearGradient(xc - 28, 0, xc + 28, 0);
    g.addColorStop(0, 'rgba(130,130,130,0)');
    g.addColorStop(0.5, 'rgba(115,115,115,0.7)');
    g.addColorStop(1, 'rgba(130,130,130,0)');
    rCtx.fillStyle = g;
    rCtx.fillRect(xc - 28, 0, 56, 512);
  };
  roughTrack(512 * 0.22);
  roughTrack(512 * 0.36);
  roughTrack(512 * 0.64);
  roughTrack(512 * 0.78);

  const roughnessMap = new THREE.CanvasTexture(cr);
  roughnessMap.wrapS = THREE.ClampToEdgeWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = maxAnisotropy;

  return { map, normalMap, roughnessMap };
}

export interface TerrainDetailSuite {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

export function createTerrainDetailTextures(maxAnisotropy: number): TerrainDetailSuite {
  const s = 512;
  const [c, ctx] = createCanvas(s, s);
  const [ch, hCtx] = createCanvas(s, s);

  // Neutral-warm micro-albedo multiplier (multiplied with biome vertex/shader colors!)
  ctx.fillStyle = '#e6e4de';
  ctx.fillRect(0, 0, s, s);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, s, s);

  // Organic soil clods, grass grain & pebble patches
  for (let i = 0; i < 420; i++) {
    const x = Math.random() * s;
    const y = Math.random() * s;
    const r = 10 + Math.random() * 34;
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    const v = 195 + Math.floor(Math.random() * 55);
    g.addColorStop(0, `rgba(${v},${v - 2},${v - 6},0.22)`);
    g.addColorStop(1, 'rgba(230,228,222,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);

    const gh = hCtx.createRadialGradient(x, y, 1, x, y, r * 0.8);
    const hv = 90 + Math.floor(Math.random() * 80);
    gh.addColorStop(0, `rgba(${hv},${hv},${hv},0.3)`);
    gh.addColorStop(1, 'rgba(128,128,128,0)');
    hCtx.fillStyle = gh;
    hCtx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Fine crisp surface speckles
  for (let i = 0; i < 28000; i++) {
    const x = Math.random() * s;
    const y = Math.random() * s;
    const sz = Math.random() * 2.2 + 0.5;
    const v = 165 + Math.floor(Math.random() * 85);
    ctx.fillStyle = `rgba(${v},${v - 3},${v - 6},0.28)`;
    ctx.fillRect(x, y, sz, sz);

    const hv = 60 + Math.floor(Math.random() * 140);
    hCtx.fillStyle = `rgba(${hv},${hv},${hv},0.45)`;
    hCtx.fillRect(x, y, sz, sz);
  }

  const repeat = 105;
  const map = new THREE.CanvasTexture(c);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(repeat, repeat);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const normalMap = heightCanvasToNormalTexture(ch, 2.2, repeat, repeat, maxAnisotropy);

  const [cr, rCtx] = createCanvas(256, 256);
  rCtx.fillStyle = '#e5e5e5';
  rCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 8000; i++) {
    const g = 185 + Math.floor(Math.random() * 65);
    rCtx.fillStyle = `rgb(${g},${g},${g})`;
    rCtx.fillRect(Math.random() * 256, Math.random() * 256, 3, 3);
  }
  const roughnessMap = new THREE.CanvasTexture(cr);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(repeat, repeat);

  return { map, normalMap, roughnessMap };
}

// High-detail alpha-cutout Coconut Palm Frond texture!
export function createPalmFrondTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(256, 512);
  ctx.clearRect(0, 0, 256, 512);

  // Central woody rachis stem
  const stemGrad = ctx.createLinearGradient(128, 512, 128, 0);
  stemGrad.addColorStop(0, '#5a6130');
  stemGrad.addColorStop(1, '#486026');
  ctx.strokeStyle = stemGrad;
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(128, 506);
  ctx.quadraticCurveTo(128, 250, 128, 12);
  ctx.stroke();

  // Individual tapering feathered palm leaflets on both sides
  const leafletCount = 34;
  for (let i = 0; i < leafletCount; i++) {
    const t = i / (leafletCount - 1);
    const yBase = 480 - t * 452;
    const lengthFactor = Math.sin(Math.pow(t, 0.72) * Math.PI);
    const len = 28 + lengthFactor * 100;
    const droop = 22 + (1 - t) * 18;

    for (const side of [-1, 1]) {
      const tipX = 128 + side * len;
      const tipY = yBase - droop + (Math.random() - 0.5) * 6;
      const ctrlX = 128 + side * len * 0.55;
      const ctrlY = yBase - droop * 1.15;

      const grad = ctx.createLinearGradient(128, yBase, tipX, tipY);
      const shade = 0.78 + t * 0.28 + (Math.random() - 0.5) * 0.1;
      const r = Math.round(52 * shade);
      const g = Math.round(86 * shade);
      const b = Math.round(32 * shade);
      grad.addColorStop(0, `rgb(${Math.round(r * 0.7)},${Math.round(g * 0.75)},${Math.round(b * 0.65)})`);
      grad.addColorStop(0.65, `rgb(${r},${g},${b})`);
      grad.addColorStop(1, `rgb(${Math.round(r * 1.25)},${Math.round(g * 1.15)},${Math.round(b * 0.85)})`);

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(128, yBase + 4);
      ctx.quadraticCurveTo(ctrlX, ctrlY - 5, tipX, tipY);
      ctx.quadraticCurveTo(ctrlX, ctrlY + 6, 128, yBase - 4);
      ctx.closePath();
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

// High-detail alpha-cutout Botanical Leaf Cluster (Broadleaf / Mango / Banyan / Sakura)
export function createLeafClusterTexture(isSakura: boolean, maxAnisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(512, 512);
  ctx.clearRect(0, 0, 512, 512);

  // Subtle branching twig structure inside cluster
  ctx.strokeStyle = '#3b3024';
  ctx.lineWidth = 7;
  for (let b = 0; b < 6; b++) {
    const a = (b / 6) * Math.PI * 2 + Math.random() * 0.4;
    ctx.beginPath();
    ctx.moveTo(256, 256);
    ctx.lineTo(256 + Math.cos(a) * 140, 256 + Math.sin(a) * 140);
    ctx.stroke();
  }

  // Dense overlapping organic painted leaves
  const leafCount = 195;
  for (let i = 0; i < leafCount; i++) {
    const rDist = Math.pow(Math.random(), 0.58) * 195;
    const ang = Math.random() * Math.PI * 2;
    const cx = 256 + Math.cos(ang) * rDist;
    const cy = 256 + Math.sin(ang) * rDist;
    const leafRot = Math.random() * Math.PI * 2;
    const lw = 18 + Math.random() * 20;
    const lh = 9 + Math.random() * 11;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(leafRot);

    const depth = rDist / 195;
    if (isSakura) {
      const l = 0.72 + depth * 0.25 + (Math.random() - 0.5) * 0.1;
      ctx.fillStyle = `rgb(${Math.round(238 * l)},${Math.round(188 * l)},${Math.round(198 * l)})`;
    } else {
      const bright = 0.52 + depth * 0.52 + (Math.random() - 0.5) * 0.18;
      ctx.fillStyle = `rgb(${Math.round(62 * bright)},${Math.round(92 * bright)},${Math.round(42 * bright)})`;
    }

    ctx.beginPath();
    ctx.moveTo(-lw, 0);
    ctx.quadraticCurveTo(0, -lh * 1.45, lw, 0);
    ctx.quadraticCurveTo(0, lh * 1.45, -lw, 0);
    ctx.fill();

    // Subtle midrib highlight
    ctx.strokeStyle = isSakura ? 'rgba(255,240,245,0.28)' : 'rgba(130,165,88,0.25)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-lw * 0.8, 0);
    ctx.lineTo(lw * 0.8, 0);
    ctx.stroke();

    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

// High-detail alpha-cutout Alpine Pine / Conifer Bough spray
export function createConiferBoughTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(256, 256);
  ctx.clearRect(0, 0, 256, 256);

  ctx.strokeStyle = '#3c2e22';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(128, 250);
  ctx.lineTo(128, 22);
  ctx.stroke();

  for (let i = 0; i < 160; i++) {
    const t = Math.random();
    const y = 240 - t * 210;
    const spread = (1 - t * 0.7) * 95;
    const side = Math.random() > 0.5 ? 1 : -1;
    const len = 18 + Math.random() * spread * 0.6;
    const angle = side * (0.45 + Math.random() * 0.65);

    const shade = 0.65 + (1 - Math.abs(t - 0.6)) * 0.45 + (Math.random() - 0.5) * 0.2;
    ctx.strokeStyle = `rgb(${Math.round(36 * shade)},${Math.round(62 * shade)},${Math.round(44 * shade)})`;
    ctx.lineWidth = 2.6 + Math.random() * 1.4;
    ctx.beginPath();
    ctx.moveTo(128, y);
    ctx.lineTo(128 + Math.sin(angle) * len, y - Math.cos(angle) * len * 0.75);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

// High-detail alpha-cutout Roadside Grass Tuft blades
export function createGrassTuftTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(256, 256);
  ctx.clearRect(0, 0, 256, 256);

  for (let i = 0; i < 42; i++) {
    const bx = 28 + Math.random() * 200;
    const h = 95 + Math.random() * 145;
    const lean = (Math.random() - 0.5) * 76;
    const w = 4 + Math.random() * 5;

    const grad = ctx.createLinearGradient(bx, 256, bx + lean, 256 - h);
    grad.addColorStop(0, '#2a381d');
    grad.addColorStop(0.55, '#4c6131');
    grad.addColorStop(1, Math.random() > 0.4 ? '#7c8541' : '#9c9253');

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(bx - w * 0.5, 256);
    ctx.quadraticCurveTo(bx + lean * 0.4, 256 - h * 0.55, bx + lean, 256 - h);
    ctx.quadraticCurveTo(bx + lean * 0.45 + w * 0.4, 256 - h * 0.5, bx + w * 0.5, 256);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

// Realistic Tree Bark PBR pair
export function createBarkTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
} {
  const [c, ctx] = createCanvas(256, 512);
  const [ch, hCtx] = createCanvas(256, 512);
  ctx.fillStyle = '#4e4134';
  ctx.fillRect(0, 0, 256, 512);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, 256, 512);

  for (let i = 0; i < 160; i++) {
    const x = Math.random() * 256;
    const w = 2 + Math.random() * 7;
    const v = 55 + Math.floor(Math.random() * 48);
    ctx.fillStyle = `rgb(${v + 12},${v + 2},${v - 8})`;
    ctx.fillRect(x, 0, w, 512);
    const hv = 50 + Math.floor(Math.random() * 145);
    hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
    hCtx.fillRect(x, 0, w, 512);
  }
  // Palm / bark horizontal rings
  for (let y = 0; y < 512; y += 22) {
    ctx.fillStyle = 'rgba(28,22,16,0.34)';
    ctx.fillRect(0, y, 256, 4);
    hCtx.fillStyle = 'rgb(30,30,30)';
    hCtx.fillRect(0, y, 256, 5);
  }

  const map = new THREE.CanvasTexture(c);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const normalMap = heightCanvasToNormalTexture(ch, 2.8, 1, 1, maxAnisotropy);
  return { map, normalMap };
}

// Weathered corrugated tin roof PBR (authentic Bangladesh village houses!)
export function createTinRoofTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
} {
  const [c, ctx] = createCanvas(256, 256);
  const [ch, hCtx] = createCanvas(256, 256);

  for (let x = 0; x < 256; x++) {
    const wave = Math.sin((x / 256) * Math.PI * 2 * 20) * 0.5 + 0.5;
    const base = Math.round(92 + wave * 42);
    ctx.fillStyle = `rgb(${base - 4},${base + 6},${base + 14})`;
    ctx.fillRect(x, 0, 1, 256);
    const hv = Math.round(wave * 255);
    hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
    hCtx.fillRect(x, 0, 1, 256);
  }
  // Subtle natural weathering / rust streaks
  for (let i = 0; i < 65; i++) {
    const rx = Math.random() * 256;
    const ry = Math.random() * 256;
    const g = ctx.createRadialGradient(rx, ry, 2, rx, ry, 18 + Math.random() * 24);
    g.addColorStop(0, 'rgba(110,64,38,0.34)');
    g.addColorStop(1, 'rgba(110,64,38,0)');
    ctx.fillStyle = g;
    ctx.fillRect(rx - 40, ry - 40, 80, 80);
  }

  const map = new THREE.CanvasTexture(c);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const normalMap = heightCanvasToNormalTexture(ch, 3.0, 2, 2, maxAnisotropy);
  return { map, normalMap };
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(256, 256);
  const grad = ctx.createRadialGradient(128, 128, 18, 128, 128, 120);
  grad.addColorStop(0, 'rgba(0,0,0,0.82)');
  grad.addColorStop(0.5, 'rgba(0,0,0,0.42)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}

export function createSignTexture(
  text: string,
  bg: string,
  border: string,
  textColor: string,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(512, 192);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 192);

  // Subtle metallic grain & rain weathering
  for (let i = 0; i < 1800; i++) {
    ctx.fillStyle = `rgba(255,255,255,${Math.random() * 0.035})`;
    ctx.fillRect(Math.random() * 512, Math.random() * 192, 2, 2);
  }

  ctx.strokeStyle = border;
  ctx.lineWidth = 9;
  ctx.strokeRect(14, 14, 484, 164);

  const sheen = ctx.createLinearGradient(0, 0, 0, 192);
  sheen.addColorStop(0, 'rgba(255,255,255,0.12)');
  sheen.addColorStop(0.5, 'rgba(255,255,255,0.0)');
  sheen.addColorStop(1, 'rgba(0,0,0,0.22)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, 512, 192);

  ctx.fillStyle = textColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 44px "Plus Jakarta Sans", "Noto Sans Bengali", system-ui, sans-serif';
  ctx.fillText(text, 256, 86, 446);

  ctx.font = '600 20px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.fillText('▲   NATIONAL HIGHWAY', 256, 142);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createBuildingFacadeTexture(
  wallColor: string,
  windowColor: string,
  maxAnisotropy: number
): { map: THREE.CanvasTexture; normalMap: THREE.CanvasTexture } {
  const [c, ctx] = createCanvas(512, 512);
  const [ch, hCtx] = createCanvas(512, 512);

  ctx.fillStyle = wallColor;
  ctx.fillRect(0, 0, 512, 512);
  hCtx.fillStyle = '#c8c8c8';
  hCtx.fillRect(0, 0, 512, 512);

  // Realistic weathered stucco / plaster mottling
  for (let i = 0; i < 4500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    ctx.fillStyle = `rgba(0,0,0,${Math.random() * 0.055})`;
    ctx.fillRect(x, y, 6, 4);
    const hv = 175 + Math.floor(Math.random() * 35);
    hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
    hCtx.fillRect(x, y, 4, 4);
  }

  // Subtle horizontal concrete floor bands
  for (let row = 0; row < 4; row++) {
    const by = row * 128;
    ctx.fillStyle = 'rgba(0,0,0,0.14)';
    ctx.fillRect(0, by + 114, 512, 14);
    hCtx.fillStyle = '#f0f0f0';
    hCtx.fillRect(0, by + 114, 512, 12);

    // Recessed architectural windows with dark mullions & sky reflections
    for (let col = 0; col < 4; col++) {
      const wx = 28 + col * 122;
      const wy = by + 26;
      const ww = 72;
      const wh = 72;

      hCtx.fillStyle = '#2a2a2a';
      hCtx.fillRect(wx, wy, ww, wh);

      const wg = ctx.createLinearGradient(wx, wy, wx + ww, wy + wh);
      wg.addColorStop(0, '#3e5368');
      wg.addColorStop(0.45, windowColor);
      wg.addColorStop(1, '#101822');
      ctx.fillStyle = wg;
      ctx.fillRect(wx, wy, ww, wh);

      // Mullion dividers
      ctx.fillStyle = 'rgba(20,24,28,0.8)';
      ctx.fillRect(wx + ww / 2 - 2, wy, 4, wh);
      ctx.fillRect(wx, wy + wh / 2 - 2, ww, 4);

      // Stone window sill
      ctx.fillStyle = 'rgba(220,214,204,0.65)';
      ctx.fillRect(wx - 5, wy + wh, ww + 10, 7);
    }
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAnisotropy;

  const normalMap = heightCanvasToNormalTexture(ch, 2.5, 1, 1, maxAnisotropy);
  return { map, normalMap };
}

// Woven 2x2 Twill Carbon Fiber PBR suite (for supercar aero, splitter, roof & wing)
export function createCarbonFiberTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
} {
  const [c, ctx] = createCanvas(128, 128);
  const [ch, hCtx] = createCanvas(128, 128);
  const step = 16;

  for (let y = 0; y < 128; y += step) {
    for (let x = 0; x < 128; x += step) {
      const diag = ((x / step) + (y / step)) % 2 === 0;
      const g = ctx.createLinearGradient(x, y, x + step, y + step);
      if (diag) {
        g.addColorStop(0, '#101216');
        g.addColorStop(0.5, '#2b303a');
        g.addColorStop(1, '#101216');
      } else {
        g.addColorStop(0, '#1d2128');
        g.addColorStop(0.5, '#0c0e12');
        g.addColorStop(1, '#1d2128');
      }
      ctx.fillStyle = g;
      ctx.fillRect(x, y, step, step);

      hCtx.fillStyle = diag ? '#c4c4c4' : '#585858';
      hCtx.fillRect(x, y, step, step);
    }
  }

  const map = new THREE.CanvasTexture(c);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(8, 8);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const normalMap = heightCanvasToNormalTexture(ch, 2.0, 8, 8, maxAnisotropy);
  return { map, normalMap };
}

// Radial high-grip Tire Tread normal map
export function createTireTreadNormalMap(maxAnisotropy: number): THREE.CanvasTexture {
  const [ch, hCtx] = createCanvas(256, 256);
  hCtx.fillStyle = '#c8c8c8';
  hCtx.fillRect(0, 0, 256, 256);

  // Circumferential rain grooves
  hCtx.fillStyle = '#202020';
  hCtx.fillRect(46, 0, 12, 256);
  hCtx.fillRect(102, 0, 14, 256);
  hCtx.fillRect(140, 0, 14, 256);
  hCtx.fillRect(198, 0, 12, 256);

  // Diagonal sport sipes
  hCtx.strokeStyle = '#2a2a2a';
  hCtx.lineWidth = 6;
  for (let y = -32; y < 288; y += 28) {
    hCtx.beginPath();
    hCtx.moveTo(0, y);
    hCtx.lineTo(46, y + 18);
    hCtx.moveTo(256, y);
    hCtx.lineTo(210, y + 18);
    hCtx.moveTo(58, y + 10);
    hCtx.lineTo(102, y - 6);
    hCtx.moveTo(198, y + 10);
    hCtx.lineTo(154, y - 6);
    hCtx.stroke();
  }

  return heightCanvasToNormalTexture(ch, 2.8, 1, 3, maxAnisotropy);
}

// Cross-drilled Carbon-Ceramic Brake Rotor texture
export function createBrakeRotorTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(256, 256);
  ctx.fillStyle = '#474e57';
  ctx.fillRect(0, 0, 256, 256);

  const grad = ctx.createRadialGradient(128, 128, 30, 128, 128, 124);
  grad.addColorStop(0, '#1f2329');
  grad.addColorStop(0.45, '#68707a');
  grad.addColorStop(0.95, '#4f565f');
  grad.addColorStop(1, '#2a2f36');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(128, 128, 124, 0, Math.PI * 2);
  ctx.fill();

  // Cross-drilled ventilation holes
  ctx.fillStyle = '#121518';
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    for (const r of [68, 86, 104]) {
      const aOff = a + (r - 68) * 0.008;
      ctx.beginPath();
      ctx.arc(128 + Math.cos(aOff) * r, 128 + Math.sin(aOff) * r, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

// Authentic Bangladesh Rear License Plate texture
export function createLicensePlateTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(512, 128);
  ctx.fillStyle = '#f2f4f2';
  ctx.fillRect(0, 0, 512, 128);

  ctx.strokeStyle = '#18201b';
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, 496, 112);

  // Subtle green stripe like authentic BD plates
  ctx.fillStyle = '#0c5c3a';
  ctx.fillRect(14, 14, 484, 18);

  ctx.fillStyle = '#111613';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 44px "Plus Jakarta Sans", "Noto Sans Bengali", system-ui, sans-serif';
  ctx.fillText('ঢাকা মেট্রো-গ ৭২-৮৮৪০', 256, 76, 460);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

// Soft layered valley mist puff for Sajek / Bandarban clouds & Alpine haze
export function createMistCloudTexture(): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(256, 256);
  const g = ctx.createRadialGradient(128, 128, 12, 128, 128, 124);
  g.addColorStop(0, 'rgba(235, 240, 245, 0.34)');
  g.addColorStop(0.5, 'rgba(220, 230, 238, 0.14)');
  g.addColorStop(1, 'rgba(220, 230, 238, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}

// Fine automotive metallic flake normal map for photorealistic clearcoat paint depth
export function createMetallicFlakeNormalMap(maxAnisotropy: number): THREE.CanvasTexture {
  const [ch, hCtx] = createCanvas(256, 256);
  const img = hCtx.createImageData(256, 256);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const v = 112 + Math.floor(Math.random() * 34);
    d[i] = v;
    d[i + 1] = v;
    d[i + 2] = v;
    d[i + 3] = 255;
  }
  hCtx.putImageData(img, 0, 0);
  return heightCanvasToNormalTexture(ch, 0.42, 6, 6, maxAnisotropy);
}

// Dark honeycomb intake grille mesh texture (front vents, rear heat extractor)
export function createHoneycombTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(128, 128);
  ctx.fillStyle = '#07080a';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#262b33';
  ctx.lineWidth = 2.2;
  const r = 8;
  const dx = r * 1.5;
  const dy = r * Math.sqrt(3);
  for (let row = -1; row < 12; row++) {
    for (let col = -1; col < 14; col++) {
      const cx = col * dx;
      const cy = row * dy + (col % 2 === 0 ? 0 : dy * 0.5);
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const px = cx + Math.cos(a) * r;
        const py = cy + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1.5);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

// Subtle realistic tire sidewall ring texture with sport shoulder ribs
export function createTireSidewallTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(512, 512);
  ctx.fillStyle = '#14161a';
  ctx.fillRect(0, 0, 512, 512);

  const grad = ctx.createRadialGradient(256, 256, 130, 256, 256, 254);
  grad.addColorStop(0, '#0f1114');
  grad.addColorStop(0.55, '#1d2026');
  grad.addColorStop(0.85, '#15181d');
  grad.addColorStop(1, '#0d0f12');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(256, 256, 254, 0, Math.PI * 2);
  ctx.fill();

  // Molded sidewall contour ribs
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(256, 256, 188, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(256, 256, 224, 0, Math.PI * 2);
  ctx.stroke();

  // Subtle embossed sidewall lettering arcs
  ctx.save();
  ctx.translate(256, 256);
  ctx.font = '700 18px "Oxanium", sans-serif';
  ctx.fillStyle = 'rgba(220,224,230,0.42)';
  ctx.textAlign = 'center';
  const label = 'HORIZON PILOT SPORT  •  325/30 ZR20  •  ';
  for (let i = 0; i < label.length; i++) {
    ctx.save();
    ctx.rotate((i / label.length) * Math.PI * 2);
    ctx.fillText(label[i], 0, -200);
    ctx.restore();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

// Weathered alpine horizontal timber plank texture
export function createTimberTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(256, 256);
  ctx.fillStyle = '#5c4028';
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 32) {
    const shade = 0.85 + Math.random() * 0.25;
    ctx.fillStyle = `rgb(${Math.round(92 * shade)},${Math.round(64 * shade)},${Math.round(42 * shade)})`;
    ctx.fillRect(0, y, 256, 30);
    ctx.fillStyle = 'rgba(20,12,6,0.45)';
    ctx.fillRect(0, y + 30, 256, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

// Soft organic monsoon puddle alpha mask (rendered shiny across wet asphalt)
export function createPuddleMaskTexture(): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(256, 256);
  ctx.clearRect(0, 0, 256, 256);
  for (let i = 0; i < 6; i++) {
    const cx = 75 + Math.random() * 106;
    const cy = 65 + Math.random() * 126;
    const rx = 28 + Math.random() * 48;
    const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, rx);
    g.addColorStop(0, 'rgba(210, 228, 248, 0.85)');
    g.addColorStop(0.65, 'rgba(180, 205, 232, 0.48)');
    g.addColorStop(1, 'rgba(180, 205, 232, 0.0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, rx * (0.65 + Math.random() * 0.5), Math.random() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  return new THREE.CanvasTexture(c);
}


