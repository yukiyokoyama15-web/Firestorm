import * as THREE from 'three';

const MAX_RIPPLES = 8;

export interface WaterUniformHandle {
  uTime: { value: number };
  uWaveScale: { value: number };
  uWaveSpeed: { value: number };
  uUltra: { value: number };
  uDeepColor: { value: THREE.Color };
  uShallowColor: { value: THREE.Color };
  uFoamColor: { value: THREE.Color };
  uSunDir: { value: THREE.Vector3 };
  uRipples: { value: THREE.Vector4[] };
}

export interface AnimatedWaterOptions {
  color: number;
  deepColor?: number;
  shallowColor?: number;
  foamColor?: number;
  opacity?: number;
  roughness?: number;
  metalness?: number;
  waveScale?: number;
  waveSpeed?: number;
}

const activeWaterHandles = new Set<WaterUniformHandle>();

// Shared global ripple ring buffer (x, z, startTime, intensity)
const globalRipples: THREE.Vector4[] = Array.from(
  { length: MAX_RIPPLES },
  () => new THREE.Vector4(99999, 99999, -99, 0)
);
let nextRippleSlot = 0;
let lastWaterTime = 0;

/**
 * Triggers an expanding interactive concentric ripple on all active water shaders.
 * Safe to call frequently (overwrites oldest ring slot, zero allocations).
 */
export function emitWaterRipple(x: number, z: number, intensity = 1.0, timeOverride?: number): void {
  const slot = globalRipples[nextRippleSlot];
  nextRippleSlot = (nextRippleSlot + 1) % MAX_RIPPLES;
  slot.set(x, z, timeOverride ?? lastWaterTime, Math.max(0.25, Math.min(2.8, intensity)));
}

export function clearWaterRipples(): void {
  for (let i = 0; i < MAX_RIPPLES; i++) {
    globalRipples[i].set(99999, 99999, -99, 0);
  }
  nextRippleSlot = 0;
}

/**
 * Computes CPU-side water elevation ripple matching the GPU Gerstner-layered shader waves
 * so swimmers, boats, and surfboards bob naturally with moving waves and interactive ripples.
 */
export function sampleWaterWaveHeight(
  x: number,
  z: number,
  time: number,
  waveScale = 0.085
): number {
  const w1 = Math.sin(x * 0.14 + time * 1.9) * Math.cos(z * 0.12 - time * 1.35);
  const w2 = Math.sin((x + z) * 0.09 - time * 1.5) * 0.55;
  const w3 = Math.cos(z * 0.22 + time * 2.4) * 0.25;
  const w4 = Math.sin((x * 0.19 - z * 0.16) + time * 2.15) * 0.22;
  let disp = (w1 + w2 + w3 + w4) * waveScale;

  // Include active interactive ripples for authentic bobbing
  for (let i = 0; i < MAX_RIPPLES; i++) {
    const r = globalRipples[i];
    if (r.w <= 0.01) continue;
    const age = time - r.z;
    if (age < 0 || age > 4.2) continue;
    const dist = Math.hypot(x - r.x, z - r.y);
    const waveFront = age * 7.5;
    const band = Math.exp(-Math.pow(dist - waveFront, 2) * 0.18);
    const fade = Math.max(0, 1 - age / 4.2);
    disp += Math.sin((dist - waveFront) * 2.4) * band * fade * 0.18 * r.w;
  }

  return disp;
}

/**
 * Creates a physically-grounded animated water MeshStandardMaterial featuring:
 * - Layered Gerstner-like wave displacement
 * - Analytic wave normals for crisp sun glints & realistic Fresnel sky reflections
 * - Animated underwater caustics & turquoise shallow-to-deep color blending
 * - Real-time interactive concentric ripple rings from players, vehicles, bullets & explosions
 * - Seafoam crests & sparkling micro-ripples
 */
export function createAnimatedWaterMaterial(
  opts: AnimatedWaterOptions
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: opts.color,
    roughness: opts.roughness ?? 0.11,
    metalness: opts.metalness ?? 0.42,
    transparent: (opts.opacity ?? 0.87) < 1,
    opacity: opts.opacity ?? 0.87,
  });

  const handle: WaterUniformHandle = {
    uTime: { value: 0 },
    uWaveScale: { value: opts.waveScale ?? 0.09 },
    uWaveSpeed: { value: opts.waveSpeed ?? 1.0 },
    uUltra: { value: 0 },
    uDeepColor: { value: new THREE.Color(opts.deepColor ?? 0x032b4f) },
    uShallowColor: { value: new THREE.Color(opts.shallowColor ?? 0x0ea5e9) },
    uFoamColor: { value: new THREE.Color(opts.foamColor ?? 0xecfeff) },
    uSunDir: { value: new THREE.Vector3(0.42, 0.72, 0.35).normalize() },
    uRipples: { value: globalRipples },
  };

  mat.userData.waterUniforms = handle;
  activeWaterHandles.add(handle);

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = handle.uTime;
    shader.uniforms.uWaveScale = handle.uWaveScale;
    shader.uniforms.uWaveSpeed = handle.uWaveSpeed;
    shader.uniforms.uUltra = handle.uUltra;
    shader.uniforms.uDeepColor = handle.uDeepColor;
    shader.uniforms.uShallowColor = handle.uShallowColor;
    shader.uniforms.uFoamColor = handle.uFoamColor;
    shader.uniforms.uSunDir = handle.uSunDir;
    shader.uniforms.uRipples = handle.uRipples;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uWaveScale;
        uniform float uWaveSpeed;
        uniform vec4 uRipples[${MAX_RIPPLES}];
        varying vec3 vWaterWorldPos;
        varying float vWaveCrest;
        varying float vRippleEnergy;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 wPosPre = modelMatrix * vec4(transformed, 1.0);
        float wt = uTime * uWaveSpeed;
        float wave1 = sin(wPosPre.x * 0.14 + wt * 1.9) * cos(wPosPre.z * 0.12 - wt * 1.35);
        float wave2 = sin((wPosPre.x + wPosPre.z) * 0.09 - wt * 1.5) * 0.55;
        float wave3 = cos(wPosPre.z * 0.22 + wt * 2.4) * 0.25;
        float wave4 = sin((wPosPre.x * 0.19 - wPosPre.z * 0.16) + wt * 2.15) * 0.22;
        float disp = (wave1 + wave2 + wave3 + wave4) * uWaveScale;

        // Interactive concentric ripple rings (from swimmers, boats, shots, explosions)
        float ripSum = 0.0;
        float ripFoam = 0.0;
        for (int i = 0; i < ${MAX_RIPPLES}; i++) {
          vec4 rp = uRipples[i];
          float age = uTime - rp.z;
          if (rp.w > 0.01 && age >= 0.0 && age < 4.2) {
            float d = distance(wPosPre.xz, rp.xy);
            float front = age * 7.5;
            float env = exp(-(d - front) * (d - front) * 0.16) * (1.0 - age / 4.2);
            float ringWave = sin((d - front) * 2.4) * env * rp.w;
            ripSum += ringWave * 0.34;
            ripFoam += env * rp.w;
          }
        }

        transformed.y += disp + ripSum;
        vWaveCrest = clamp((wave1 + wave2 + wave4) * 0.45 + 0.5, 0.0, 1.0);
        vRippleEnergy = clamp(ripFoam, 0.0, 1.5);
        vWaterWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uWaveSpeed;
        uniform float uUltra;
        uniform vec3 uDeepColor;
        uniform vec3 uShallowColor;
        uniform vec3 uFoamColor;
        uniform vec3 uSunDir;
        uniform vec4 uRipples[${MAX_RIPPLES}];
        varying vec3 vWaterWorldPos;
        varying float vWaveCrest;
        varying float vRippleEnergy;

        float waterCaustic(vec2 p, float t) {
          vec2 p1 = p * 0.42 + vec2(t * 0.35, -t * 0.24);
          vec2 p2 = p * 0.58 + vec2(-t * 0.28, t * 0.31);
          float a = sin(p1.x * 2.1 + sin(p1.y * 1.9 + t * 0.8));
          float b = cos(p2.y * 2.3 + cos(p2.x * 1.7 - t * 0.9));
          return pow(max(0.0, (a + b) * 0.5), 3.0);
        }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float ft = uTime * uWaveSpeed;
        vec2 wp = vWaterWorldPos.xz;

        // Multi-scale animated capillary ripples
        float rA = sin(wp.x * 0.55 + ft * 2.6 + sin(wp.y * 0.38 - ft * 1.5));
        float rB = cos(wp.y * 0.62 - ft * 2.3 + cos(wp.x * 0.45 + ft * 1.8));
        float rC = sin((wp.x * 0.9 - wp.y * 0.85) + ft * 3.1);
        float micro = (rA + rB + rC * 0.6) / 2.6;
        float microGlint = smoothstep(0.45, 0.95, micro);

        // Animated underwater caustics
        float caust = waterCaustic(wp, ft) * mix(0.28, 0.52, uUltra);

        // Crisp interactive ripple rings in fragment shader for razor-sharp visual feedback
        float fragRipFoam = vRippleEnergy * 0.38;
        vec2 ripGrad = vec2(0.0);
        for (int i = 0; i < ${MAX_RIPPLES}; i++) {
          vec4 rp = uRipples[i];
          float age = uTime - rp.z;
          if (rp.w > 0.01 && age >= 0.0 && age < 4.2) {
            vec2 dv = wp - rp.xy;
            float d = length(dv) + 0.001;
            float front = age * 7.5;
            float ringEnv = exp(-(d - front) * (d - front) * 0.28) * (1.0 - age / 4.2) * rp.w;
            float ringWave = cos((d - front) * 3.4);
            fragRipFoam += smoothstep(0.15, 0.92, ringWave) * ringEnv * 0.88;
            ripGrad += (dv / d) * ringWave * ringEnv * 0.45;
          }
        }

        // Depth-style turquoise gradient modulated by crests
        vec3 bodyCol = mix(uDeepColor, diffuseColor.rgb, 0.36 + 0.64 * vWaveCrest);
        bodyCol = mix(bodyCol, uShallowColor, caust * (0.5 + 0.5 * vWaveCrest));
        diffuseColor.rgb = bodyCol;

        // Seafoam on wave crests & interactive ripple rings
        float crestFoam = smoothstep(0.79, 0.98, vWaveCrest + micro * 0.14) * mix(0.2, 0.42, uUltra);
        float totalFoam = clamp(crestFoam + microGlint * mix(0.14, 0.30, uUltra) + fragRipFoam, 0.0, 0.92);
        diffuseColor.rgb = mix(diffuseColor.rgb, uFoamColor, totalFoam);`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        // Perturbed analytic normal for realistic moving sun glints & Fresnel sky reflections
        float nx = cos(wp.x * 0.55 + ft * 2.6) * 0.16 + sin(wp.y * 0.85 - ft * 2.2) * 0.11 + ripGrad.x;
        float nz = -sin(wp.y * 0.62 - ft * 2.3) * 0.16 + cos(wp.x * 0.72 + ft * 2.0) * 0.11 + ripGrad.y;
        vec3 waterN = normalize(vec3(nx, 1.0, nz));
        vec3 viewDirW = normalize(cameraPosition - vWaterWorldPos);

        // Fresnel sky + horizon reflection
        float ndotv = max(dot(viewDirW, waterN), 0.0);
        float fresnelW = pow(1.0 - ndotv, 3.4);
        vec3 skyZenith = vec3(0.14, 0.50, 0.82);
        vec3 skyHorizon = vec3(0.76, 0.94, 1.0);
        vec3 skyReflect = mix(skyZenith, skyHorizon, fresnelW);
        totalEmissiveRadiance += skyReflect * fresnelW * mix(0.28, 0.56, uUltra);

        // Sharp sun specular sparkle (GGX-like tight glint over wave facets)
        vec3 halfV = normalize(uSunDir + viewDirW);
        float specSharp = pow(max(dot(waterN, halfV), 0.0), mix(96.0, 160.0, uUltra));
        float specWide = pow(max(dot(waterN, halfV), 0.0), 18.0);
        totalEmissiveRadiance += vec3(1.0, 0.96, 0.86) * (specSharp * mix(0.9, 1.65, uUltra) + specWide * 0.12);

        // Subtle caustic subsurface glow inside crests & interactive ripples
        totalEmissiveRadiance += vec3(0.08, 0.42, 0.55) * (caust * 0.18 + clamp(fragRipFoam, 0.0, 1.0) * 0.15);`
      );
  };

  mat.customProgramCacheKey = () => 'firestorm-animated-water-v2-interactive';
  return mat;
}

export function updateAllWaterUniforms(elapsedTime: number, isUltra: boolean): void {
  lastWaterTime = elapsedTime;
  const ultraVal = isUltra ? 1 : 0;
  for (const h of activeWaterHandles) {
    h.uTime.value = elapsedTime;
    h.uUltra.value = ultraVal;
  }
}

export function updateWaterMeshUniforms(
  mesh: THREE.Object3D | null | undefined,
  elapsedTime: number,
  isUltra: boolean
): void {
  updateAllWaterUniforms(elapsedTime, isUltra);
  if (!mesh || !(mesh instanceof THREE.Mesh)) return;
  const mat = mesh.material;
  if (mat && !Array.isArray(mat) && mat.userData?.waterUniforms) {
    const h = mat.userData.waterUniforms as WaterUniformHandle;
    h.uTime.value = elapsedTime;
    h.uUltra.value = isUltra ? 1 : 0;
  }
}
