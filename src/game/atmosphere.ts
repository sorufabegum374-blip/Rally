import * as THREE from 'three';
import { RegionConfig, WeatherType } from './types';

export interface SkySystem {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  sunDir: THREE.Vector3;
  update: (timeOfDay: number, elapsed: number, weather: WeatherType, sunColor: THREE.Color) => void;
}

export function createSkySystem(region: RegionConfig): SkySystem {
  const sunDir = new THREE.Vector3(0.4, 0.35, -0.8).normalize();

  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uSunDir: { value: sunDir.clone() },
      uTime: { value: 0 },
      uDayFactor: { value: 1 },
      uSunsetFactor: { value: 0.2 },
      uOvercast: { value: 0.0 },
      uHasAurora: { value: region.hasAurora ? 1.0 : 0.0 },
      uZenithDay: { value: new THREE.Color(region.skyZenith) },
      uHorizonDay: { value: new THREE.Color(region.skyHorizon) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform float uTime;
      uniform float uDayFactor;
      uniform float uSunsetFactor;
      uniform float uOvercast;
      uniform float uHasAurora;
      uniform vec3 uZenithDay;
      uniform vec3 uHorizonDay;

      varying vec3 vWorldDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash(i);
        float b = hash(i + vec2(1.0, 0.0));
        float c = hash(i + vec2(0.0, 1.0));
        float d = hash(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }
      const mat2 ROT = mat2(0.80, -0.60, 0.60, 0.80);
      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 6; i++) {
          v += a * noise(p);
          p = ROT * p * 2.04 + vec2(1.7, 9.2);
          a *= 0.49;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, 0.0, 1.0);
        // Physical optical depth curve for smooth Rayleigh zenith-to-horizon scattering
        float optical = pow(1.0 - h, 3.1);
        float hazeBand = pow(1.0 - h, 8.5);

        vec3 zenithNight = vec3(0.012, 0.025, 0.058);
        vec3 horizonNight = vec3(0.036, 0.068, 0.125);

        vec3 zenithSunset = vec3(0.11, 0.19, 0.38);
        vec3 horizonSunset = vec3(0.92, 0.45, 0.22);

        vec3 baseZenith = mix(zenithNight, uZenithDay, uDayFactor);
        vec3 baseHorizon = mix(horizonNight, uHorizonDay, uDayFactor);

        baseZenith = mix(baseZenith, zenithSunset, uSunsetFactor * 0.72);
        baseHorizon = mix(baseHorizon, horizonSunset, uSunsetFactor * 0.88);

        // Desaturated humid storm slate sky
        vec3 stormGrey = mix(vec3(0.06, 0.08, 0.11), vec3(0.46, 0.50, 0.55), uDayFactor);
        baseZenith = mix(baseZenith, stormGrey * 0.72, uOvercast * 0.86);
        baseHorizon = mix(baseHorizon, stormGrey, uOvercast * 0.82);

        vec3 sky = mix(baseZenith, baseHorizon, optical);
        // Soft atmospheric perspective aerial haze band right above the horizon
        sky = mix(sky, mix(baseHorizon, vec3(0.86, 0.89, 0.92) * (0.28 + 0.72 * uDayFactor), 0.28), hazeBand * 0.52);

        // Physical sun disc + layered Mie aureole corona
        vec3 sDir = normalize(uSunDir);
        float sunDot = max(dot(dir, sDir), 0.0);
        float mieWide = pow(sunDot, 6.0) * 0.28;
        float mieTight = pow(sunDot, 42.0) * 0.52;
        float mieCore = pow(sunDot, 220.0) * 0.85;
        float sunDisc = smoothstep(0.9986, 0.9995, sunDot) * 3.8 * (1.0 - uOvercast * 0.96);
        vec3 sunGlowColor = mix(vec3(1.0, 0.50, 0.20), vec3(1.0, 0.95, 0.84), clamp(sDir.y * 2.2, 0.0, 1.0));
        sky += sunGlowColor * ((mieWide + mieTight + mieCore) * (1.0 - uOvercast * 0.86) + sunDisc) * max(uDayFactor + uSunsetFactor, 0.0);

        // Night starfield
        float nightAlpha = clamp(1.0 - uDayFactor * 1.6 - uSunsetFactor * 0.8, 0.0, 1.0) * (1.0 - uOvercast * 0.92);
        if (nightAlpha > 0.01 && dir.y > 0.04) {
          vec2 starUV = floor(dir.xz / max(dir.y, 0.15) * 185.0);
          float s = hash(starUV);
          if (s > 0.9942) {
            float twinkle = 0.65 + 0.35 * sin(uTime * 2.4 + s * 60.0);
            sky += vec3(0.84, 0.91, 1.0) * (s - 0.9942) * 185.0 * nightAlpha * twinkle * smoothstep(0.04, 0.35, dir.y);
          }
        }

        // Moon glow
        vec3 moonDir = normalize(vec3(-sDir.x, max(-sDir.y, 0.15), -sDir.z));
        float moonDot = max(dot(dir, moonDir), 0.0);
        sky += vec3(0.60, 0.72, 0.95) * (smoothstep(0.9988, 0.9996, moonDot) * 1.15 + pow(moonDot, 52.0) * 0.20) * nightAlpha;

        // Aurora Borealis ribbons (Arctic)
        if (uHasAurora > 0.5 && dir.y > 0.05 && nightAlpha > 0.1) {
          vec2 aUv = dir.xz / (dir.y + 0.25);
          float wave = sin(aUv.x * 2.1 + uTime * 0.25) * 0.45 + cos(aUv.y * 1.6 - uTime * 0.18) * 0.35;
          float band = exp(-pow(aUv.y * 0.8 - wave, 2.0) * 7.0);
          float streak = fbm(vec2(aUv.x * 3.8 + uTime * 0.08, aUv.y * 0.6));
          vec3 auroraCol = mix(vec3(0.12, 0.92, 0.56), vec3(0.32, 0.55, 0.98), clamp(dir.y * 1.8 - 0.2, 0.0, 1.0));
          sky += auroraCol * band * streak * smoothstep(0.05, 0.35, dir.y) * nightAlpha * 1.35;
        }

        // High-altitude wispy cirrus streaks + billowy sunlit 6-octave cumulus cloud deck
        if (dir.y > 0.012) {
          float horizonFade = smoothstep(0.012, 0.22, dir.y);
          // Cirrus upper veil
          vec2 cirUv = dir.xz / (dir.y + 0.16) * vec2(0.55, 1.95) + vec2(uTime * 0.004, 0.0);
          float cirrus = smoothstep(0.56, 0.88, fbm(cirUv)) * (1.0 - uOvercast * 0.7);
          vec3 cirCol = mix(vec3(0.16, 0.20, 0.28), mix(vec3(0.95, 0.96, 0.99), vec3(1.0, 0.74, 0.52), uSunsetFactor), uDayFactor);
          sky = mix(sky, cirCol, cirrus * 0.28 * horizonFade);

          // Main cumulus deck with directional self-shadowing
          vec2 cUv = dir.xz / (dir.y + 0.22) * 1.25 + vec2(uTime * 0.0075, uTime * 0.0028);
          float c = fbm(cUv) * 0.74 + fbm(cUv * 2.4 + vec2(4.2, -2.3)) * 0.26;
          vec2 sunStep = normalize(sDir.xz + vec2(0.0001)) * 0.11;
          float cLit = fbm(cUv + sunStep);
          float litEdge = clamp((c - cLit) * 3.8 + 0.50, 0.0, 1.0);
          float baseDark = smoothstep(0.42, 0.86, c);

          float cloudMask = smoothstep(0.44 - uOvercast * 0.24, 0.76, c);
          vec3 shadeDay = mix(vec3(0.42, 0.49, 0.60), vec3(0.32, 0.37, 0.46), baseDark * 0.5);
          vec3 litDay = vec3(1.02, 0.99, 0.94);
          vec3 shadeGold = vec3(0.34, 0.26, 0.36);
          vec3 litGold = vec3(1.16, 0.68, 0.40);
          vec3 nightC = vec3(0.08, 0.11, 0.17);

          vec3 cDay = mix(shadeDay, litDay, litEdge);
          vec3 cGold = mix(shadeGold, litGold, litEdge);
          vec3 cloudCol = mix(nightC, cDay, uDayFactor);
          cloudCol = mix(cloudCol, cGold, uSunsetFactor * 0.88);
          cloudCol = mix(cloudCol, vec3(0.30, 0.34, 0.39), uOvercast * 0.72);
          // Natural silver-lining forward scattering near sun
          cloudCol += sunGlowColor * pow(sunDot, 9.0) * (1.0 - cloudMask * 0.45) * 0.62 * uDayFactor;

          sky = mix(sky, cloudCol, cloudMask * horizonFade * (0.64 + uOvercast * 0.34));
        }

        // Rich asphalt/earth lower hemisphere so metallic car paint reflects authentic ground contrast
        if (dir.y < 0.0) {
          vec3 darkGround = baseHorizon * vec3(0.09, 0.11, 0.12);
          sky = mix(baseHorizon * 0.48, darkGround, clamp(-dir.y * 5.8, 0.0, 1.0));
        }

        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });

  const geo = new THREE.SphereGeometry(2200, 40, 24);
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;

  const update = (timeOfDay: number, elapsed: number, weather: WeatherType, sunColor: THREE.Color) => {
    // Solar elevation angle from 0..24h
    const angle = ((timeOfDay - 6) / 24) * Math.PI * 2;
    const elev = Math.sin(angle);
    const azim = Math.cos(angle);
    sunDir.set(azim * 0.82, Math.max(elev, -0.35), -0.45).normalize();

    const dayFactor = THREE.MathUtils.clamp((elev + 0.08) * 1.9, 0, 1);
    const sunsetBand = 1 - THREE.MathUtils.clamp(Math.abs(elev - 0.05) / 0.26, 0, 1);
    const overcast =
      weather === 'storm' ? 1.0 : weather === 'rain' ? 0.8 : weather === 'mist' ? 0.58 : weather === 'dust' ? 0.65 : weather === 'snow' ? 0.55 : 0.0;

    material.uniforms.uSunDir.value.copy(sunDir);
    material.uniforms.uTime.value = elapsed;
    material.uniforms.uDayFactor.value = dayFactor;
    material.uniforms.uSunsetFactor.value = sunsetBand;
    material.uniforms.uOvercast.value = overcast;

    // Warm sun tint near horizon, crisp natural daylight overhead, cool silver moonlight at night
    if (elev > 0.02) {
      sunColor.setRGB(
        1.0,
        THREE.MathUtils.lerp(0.56, 0.93, Math.min(1, elev * 2.2)),
        THREE.MathUtils.lerp(0.28, 0.83, Math.min(1, elev * 2.5))
      );
    } else {
      sunColor.setHex(0x6b89b8);
    }
  };

  return { mesh, material, sunDir, update };
}

export interface WaterSystem {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  update: (elapsed: number, sunDir: THREE.Vector3, fogColor: THREE.Color, fogDensity: number, dayFactor: number) => void;
}

export function createWaterSystem(region: RegionConfig): WaterSystem {
  const material = new THREE.ShaderMaterial({
    transparent: true,
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.4, 0.5, -0.7).normalize() },
      uShallow: { value: new THREE.Color(region.waterColor) },
      uDeep: { value: new THREE.Color(region.waterDeepColor) },
      uSkyRefl: { value: new THREE.Color(region.skyHorizon) },
      uFogColor: { value: new THREE.Color(region.fogColorDay) },
      uFogDensity: { value: region.fogDensity },
      uOpacity: { value: region.waterOpacity },
      uDayFactor: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vWorldPos;
      varying float vWave;
      void main() {
        vec3 pos = position;
        float w1 = sin(pos.x * 0.065 + pos.y * 0.032 + uTime * 1.15) * 0.19;
        float w2 = cos(pos.y * 0.088 - pos.x * 0.041 - uTime * 0.92) * 0.14;
        float w3 = sin((pos.x * 0.038 - pos.y * 0.052) + uTime * 0.65) * 0.12;
        pos.z += (w1 + w2 + w3);
        vWave = w1 + w2 + w3;
        vec4 wp = modelMatrix * vec4(pos, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uShallow;
      uniform vec3 uDeep;
      uniform vec3 uSkyRefl;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform float uOpacity;
      uniform float uDayFactor;
      varying vec3 vWorldPos;
      varying float vWave;

      float hash2(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float n2(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x),
          mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }
      const mat2 WROT = mat2(0.80, -0.60, 0.60, 0.80);
      float waveH(vec2 p, float t) {
        float h = 0.0;
        float a = 0.50;
        vec2 q = p * 0.095;
        for (int i = 0; i < 4; i++) {
          float dirSign = mod(float(i), 2.0) < 0.5 ? 1.0 : -1.0;
          h += a * n2(q + vec2(t * 0.28 * dirSign, t * 0.16));
          q = WROT * q * 2.12;
          a *= 0.48;
        }
        return h;
      }

      void main() {
        vec2 p = vWorldPos.xz;
        // Finite-difference multi-octave normal (zero sine-checkerboard look!)
        float e = 0.45;
        float hC = waveH(p, uTime);
        float hX = waveH(p + vec2(e, 0.0), uTime);
        float hZ = waveH(p + vec2(0.0, e), uTime);
        vec3 N = normalize(vec3((hC - hX) * 2.2, 1.0, (hC - hZ) * 2.2));
        vec3 V = normalize(cameraPosition - vWorldPos);
        float NdotV = max(dot(N, V), 0.0);
        // Physical water Fresnel (F0 = 0.02)
        float fresnel = 0.02 + 0.98 * pow(1.0 - NdotV, 4.2);

        float turbidity = clamp(hC * 0.85 + vWave * 0.55, 0.0, 1.0);
        vec3 waterBody = mix(uDeep, uShallow, turbidity) * (0.18 + 0.82 * uDayFactor);

        // Sky reflection tint modulated by horizon vs zenith angle
        vec3 R = reflect(-V, N);
        vec3 skyReflCol = mix(uSkyRefl, uSkyRefl * vec3(0.38, 0.58, 0.86), clamp(R.y * 1.4, 0.0, 1.0));
        skyReflCol *= (0.14 + 0.86 * uDayFactor);
        vec3 col = mix(waterBody, skyReflCol, clamp(fresnel * 1.18, 0.0, 0.94));

        // Dual-lobe solar glint (sharp diamond sparkle + warm broad reflection path)
        vec3 sDir = normalize(uSunDir);
        vec3 H = normalize(sDir + V);
        float specSharp = pow(max(dot(N, H), 0.0), 480.0) * 4.2;
        float specBroad = pow(max(dot(N, H), 0.0), 52.0) * 0.48;
        col += vec3(1.0, 0.92, 0.78) * (specSharp + specBroad) * uDayFactor;

        // Rolling shoreline surf foam bands along beaches & river edges + wind-cap crest foam
        float coastBand = smoothstep(355.0, 415.0, p.y + sin(p.x * 0.012) * 28.0);
        float surfWave = pow(max(0.0, sin(p.y * 0.24 - uTime * 2.1 + hC * 3.8)), 5.0);
        float surfFoam = coastBand * surfWave * (1.0 - smoothstep(420.0, 520.0, p.y)) * 0.72;
        float capFoam = smoothstep(0.66, 0.85, hC + vWave * 0.35) * 0.34;
        col = mix(col, vec3(0.86, 0.92, 0.95), clamp(surfFoam + capFoam, 0.0, 0.85) * uDayFactor);

        // Exponential distance fog match
        float dist = length(cameraPosition - vWorldPos);
        float fogF = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
        col = mix(col, uFogColor, clamp(fogF, 0.0, 1.0));

        gl_FragColor = vec4(col, clamp(uOpacity + fresnel * 0.14 + surfFoam * 0.18, 0.0, 0.98));
      }
    `,
  });

  const geo = new THREE.PlaneGeometry(2400, 2400, 96, 96);
  const mesh = new THREE.Mesh(geo, material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = region.waterLevel;
  mesh.visible = region.hasWater;

  const update = (
    elapsed: number,
    sunDir: THREE.Vector3,
    fogColor: THREE.Color,
    fogDensity: number,
    dayFactor: number
  ) => {
    material.uniforms.uTime.value = elapsed;
    material.uniforms.uSunDir.value.copy(sunDir);
    material.uniforms.uFogColor.value.copy(fogColor);
    material.uniforms.uFogDensity.value = fogDensity;
    material.uniforms.uDayFactor.value = dayFactor;
  };

  return { mesh, material, update };
}

export interface WeatherParticles {
  points: THREE.Points;
  update: (dt: number, center: THREE.Vector3, weather: WeatherType) => void;
}

export function createWeatherParticles(maxCount: number): WeatherParticles {
  const positions = new Float32Array(maxCount * 3);
  const speeds = new Float32Array(maxCount);
  const span = 120;
  const height = 58;

  for (let i = 0; i < maxCount; i++) {
    positions[i * 3] = (Math.random() - 0.5) * span;
    positions[i * 3 + 1] = Math.random() * height;
    positions[i * 3 + 2] = (Math.random() - 0.5) * span;
    speeds[i] = 0.75 + Math.random() * 0.6;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

  const mat = new THREE.PointsMaterial({
    color: 0xdbeafe,
    size: 0.45,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;

  const update = (dt: number, center: THREE.Vector3, weather: WeatherType) => {
    const active = weather === 'rain' || weather === 'storm' || weather === 'snow' || weather === 'dust';
    points.visible = active;
    if (!active) return;

    if (weather === 'rain' || weather === 'storm') {
      mat.color.setHex(0xcbd5e1);
      mat.size = weather === 'storm' ? 0.58 : 0.42;
      mat.opacity = weather === 'storm' ? 0.65 : 0.45;
    } else if (weather === 'snow') {
      mat.color.setHex(0xf8fafc);
      mat.size = 0.65;
      mat.opacity = 0.85;
    } else {
      mat.color.setHex(0xd6a471);
      mat.size = 1.1;
      mat.opacity = 0.35;
    }

    const posArr = geo.attributes.position.array as Float32Array;
    const fallRate = weather === 'storm' ? 56 : weather === 'rain' ? 42 : weather === 'snow' ? 6.5 : 2.5;
    const driftX = weather === 'dust' ? 24 : weather === 'storm' ? 14 : weather === 'snow' ? 3.5 : 4;

    for (let i = 0; i < maxCount; i++) {
      let x = posArr[i * 3] + driftX * speeds[i] * dt;
      let y = posArr[i * 3 + 1] - fallRate * speeds[i] * dt;
      let z = posArr[i * 3 + 2];

      if (y < center.y - 6) y += height;
      if (x - center.x > span * 0.5) x -= span;
      if (x - center.x < -span * 0.5) x += span;
      if (z - center.z > span * 0.5) z -= span;
      if (z - center.z < -span * 0.5) z += span;

      posArr[i * 3] = x;
      posArr[i * 3 + 1] = y;
      posArr[i * 3 + 2] = z;
    }
    geo.attributes.position.needsUpdate = true;
    points.position.set(0, 0, 0);
  };

  return { points, update };
}
