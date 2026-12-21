import * as THREE from 'three';

export interface WaterUniformHandle {
  uTime: { value: number };
  uWaveScale: { value: number };
  uWaveSpeed: { value: number };
  uUltra: { value: number };
  uDeepColor: { value: THREE.Color };
  uFoamColor: { value: THREE.Color };
}

export interface AnimatedWaterOptions {
  color: number;
  deepColor?: number;
  foamColor?: number;
  opacity?: number;
  roughness?: number;
  metalness?: number;
  waveScale?: number;
  waveSpeed?: number;
}

const activeWaterHandles = new Set<WaterUniformHandle>();

/**
 * Computes CPU-side water elevation ripple matching the GPU shader waves so
 * swimmers, boats, and surfboards bob naturally with moving waves.
 */
export function sampleWaterWaveHeight(
  x: number,
  z: number,
  time: number,
  waveScale = 0.08
): number {
  const w1 = Math.sin(x * 0.14 + time * 1.9) * Math.cos(z * 0.12 - time * 1.35);
  const w2 = Math.sin((x + z) * 0.09 - time * 1.5) * 0.55;
  const w3 = Math.cos(z * 0.22 + time * 2.4) * 0.25;
  return (w1 + w2 + w3) * waveScale;
}

/**
 * Creates a MeshStandardMaterial augmented with animated directional waves,
 * Fresnel sky reflection, sunlit wave glints, and crisp seafoam highlights.
 */
export function createAnimatedWaterMaterial(
  opts: AnimatedWaterOptions
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: opts.color,
    roughness: opts.roughness ?? 0.16,
    metalness: opts.metalness ?? 0.36,
    transparent: (opts.opacity ?? 0.88) < 1,
    opacity: opts.opacity ?? 0.88,
  });

  const handle: WaterUniformHandle = {
    uTime: { value: 0 },
    uWaveScale: { value: opts.waveScale ?? 0.085 },
    uWaveSpeed: { value: opts.waveSpeed ?? 1.0 },
    uUltra: { value: 0 },
    uDeepColor: { value: new THREE.Color(opts.deepColor ?? 0x03396c) },
    uFoamColor: { value: new THREE.Color(opts.foamColor ?? 0xe0f7fa) },
  };

  mat.userData.waterUniforms = handle;
  activeWaterHandles.add(handle);

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = handle.uTime;
    shader.uniforms.uWaveScale = handle.uWaveScale;
    shader.uniforms.uWaveSpeed = handle.uWaveSpeed;
    shader.uniforms.uUltra = handle.uUltra;
    shader.uniforms.uDeepColor = handle.uDeepColor;
    shader.uniforms.uFoamColor = handle.uFoamColor;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uWaveScale;
        uniform float uWaveSpeed;
        varying vec3 vWaterWorldPos;
        varying float vWaveCrest;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 wPosPre = modelMatrix * vec4(transformed, 1.0);
        float wt = uTime * uWaveSpeed;
        float wave1 = sin(wPosPre.x * 0.14 + wt * 1.9) * cos(wPosPre.z * 0.12 - wt * 1.35);
        float wave2 = sin((wPosPre.x + wPosPre.z) * 0.09 - wt * 1.5) * 0.55;
        float wave3 = cos(wPosPre.z * 0.22 + wt * 2.4) * 0.25;
        float disp = (wave1 + wave2 + wave3) * uWaveScale;
        transformed.y += disp;
        vWaveCrest = clamp((wave1 + wave2) * 0.5 + 0.5, 0.0, 1.0);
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
        uniform vec3 uFoamColor;
        varying vec3 vWaterWorldPos;
        varying float vWaveCrest;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float ft = uTime * uWaveSpeed;
        float rippleA = sin(vWaterWorldPos.x * 0.65 + ft * 2.6 + sin(vWaterWorldPos.z * 0.35 - ft * 1.4));
        float rippleB = cos(vWaterWorldPos.z * 0.72 - ft * 2.2 + cos(vWaterWorldPos.x * 0.42 + ft * 1.7));
        float microGlint = smoothstep(0.58, 0.98, (rippleA + rippleB) * 0.5);
        diffuseColor.rgb = mix(uDeepColor, diffuseColor.rgb, 0.42 + 0.58 * vWaveCrest);
        float glintBoost = mix(0.18, 0.36, uUltra);
        diffuseColor.rgb = mix(diffuseColor.rgb, uFoamColor, microGlint * glintBoost);
        float crestFoam = smoothstep(0.84, 0.99, vWaveCrest) * mix(0.12, 0.28, uUltra);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.98, 1.0), crestFoam);`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        vec3 viewDirW = normalize(cameraPosition - vWaterWorldPos);
        float fresnelW = pow(1.0 - max(dot(viewDirW, vec3(0.0, 1.0, 0.0)), 0.0), 3.2);
        vec3 skyReflect = mix(vec3(0.12, 0.46, 0.72), vec3(0.68, 0.90, 1.0), fresnelW);
        totalEmissiveRadiance += skyReflect * fresnelW * mix(0.22, 0.48, uUltra);
        float sunSpec = pow(max(0.0, sin(vWaterWorldPos.x * 0.45 + uTime * 2.4) * cos(vWaterWorldPos.z * 0.48 - uTime * 2.0)), 6.0);
        totalEmissiveRadiance += vec3(1.0, 0.96, 0.85) * sunSpec * mix(0.08, 0.32, uUltra);`
      );
  };

  mat.customProgramCacheKey = () => 'firestorm-animated-water-v1';
  return mat;
}

export function updateAllWaterUniforms(elapsedTime: number, isUltra: boolean): void {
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
