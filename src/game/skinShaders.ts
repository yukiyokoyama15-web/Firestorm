import * as THREE from 'three';
import type { WeaponSkinId } from './types';

export interface SkinUniformHandle {
  uTime: { value: number };
}

const activeSkinHandles = new Set<SkinUniformHandle>();

/**
 * Enhances a themed weapon MeshPhysicalMaterial with live animated shader effects
 * (sweeping metallic sheen on Gold, pulsing dragon embers on Crimson, hologram
 * scanlines on Cyberpunk, flowing magma cracks on Lava, and iridescent aurora
 * prism shimmer on Ice) while preserving full PBR reflections and clearcoat.
 */
export function attachAnimatedSkinShader(
  mat: THREE.MeshPhysicalMaterial,
  skinId: WeaponSkinId
): void {
  if (skinId === 'default') return;

  const handle: SkinUniformHandle = {
    uTime: { value: 0 },
  };
  mat.userData.skinUniforms = handle;
  activeSkinHandles.add(handle);

  const modeIndex =
    skinId === 'gold'
      ? 1
      : skinId === 'crimson'
      ? 2
      : skinId === 'cyberpunk'
      ? 3
      : skinId === 'lava'
      ? 4
      : 5; // ice

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSkinTime = handle.uTime;
    shader.uniforms.uSkinMode = { value: modeIndex };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vSkinLocalPos;
        varying vec3 vSkinWorldPos;
        varying vec3 vSkinWorldNormal;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vSkinLocalPos = position;
        vec4 sWp = modelMatrix * vec4(transformed, 1.0);
        vSkinWorldPos = sWp.xyz;
        vSkinWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uSkinTime;
        uniform float uSkinMode;
        varying vec3 vSkinLocalPos;
        varying vec3 vSkinWorldPos;
        varying vec3 vSkinWorldNormal;`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        vec3 sViewDir = normalize(cameraPosition - vSkinWorldPos);
        float sFres = pow(1.0 - max(dot(sViewDir, normalize(vSkinWorldNormal)), 0.0), 3.0);

        if (uSkinMode < 1.5) {
          // GOLD: Luxury sweeping anisotropic specular gleam across brushed 24k gold
          float sweep = sin(vSkinLocalPos.z * 9.0 + vSkinLocalPos.y * 5.0 - uSkinTime * 2.8);
          float glint = pow(max(0.0, sweep), 10.0);
          totalEmissiveRadiance += vec3(1.0, 0.88, 0.42) * (glint * 0.65 + sFres * 0.25);
        } else if (uSkinMode < 2.5) {
          // CRIMSON: Breathing dragon ember veins + crimson rim aura
          float pulse = 0.55 + 0.45 * sin(uSkinTime * 3.8 + vSkinLocalPos.z * 6.0);
          totalEmissiveRadiance *= (0.75 + 0.75 * pulse);
          totalEmissiveRadiance += vec3(1.0, 0.28, 0.12) * sFres * (0.38 + 0.25 * pulse);
        } else if (uSkinMode < 3.5) {
          // CYBERPUNK: Traveling cyan/magenta hologram scanlines & circuit wave
          float scan = sin(vSkinLocalPos.z * 26.0 - uSkinTime * 8.5);
          float band = smoothstep(0.65, 0.99, scan);
          float colorMix = 0.5 + 0.5 * sin(uSkinTime * 2.2 + vSkinLocalPos.y * 4.0);
          vec3 cyberGlow = mix(vec3(0.08, 0.92, 1.0), vec3(0.95, 0.22, 0.68), colorMix);
          totalEmissiveRadiance *= 1.1;
          totalEmissiveRadiance += cyberGlow * (band * 0.52 + sFres * 0.55);
        } else if (uSkinMode < 4.5) {
          // LAVA: Flowing molten magma pulses radiating heat cracks
          float flow = sin(vSkinLocalPos.z * 11.0 - uSkinTime * 3.2 + sin(vSkinLocalPos.y * 10.0 + uSkinTime * 1.9));
          float heat = 0.55 + 0.45 * flow;
          totalEmissiveRadiance *= (0.75 + 0.95 * heat);
          totalEmissiveRadiance += vec3(1.0, 0.45, 0.08) * (heat * 0.25 + sFres * 0.35);
        } else {
          // ICE: Iridescent aurora frost crystal prism shimmer
          float prism = 0.5 + 0.5 * sin(vSkinLocalPos.z * 12.0 + sFres * 5.0 - uSkinTime * 2.4);
          vec3 aurora = mix(vec3(0.22, 0.78, 1.0), vec3(0.76, 0.94, 1.0), prism);
          float sparkle = pow(max(0.0, sin(vSkinLocalPos.z * 32.0 + uSkinTime * 4.0) * cos(vSkinLocalPos.y * 28.0 - uSkinTime * 3.3)), 12.0);
          totalEmissiveRadiance += aurora * (sFres * 0.62 + sparkle * 0.85);
        }`
      );
  };

  mat.customProgramCacheKey = () => `firestorm-skin-anim-v1-${skinId}`;
}

export function updateAllSkinShaderUniforms(elapsedTime: number): void {
  for (const h of activeSkinHandles) {
    h.uTime.value = elapsedTime;
  }
}

export function clearDisposedSkinHandles(): void {
  // Keep global set bounded only if it ever grows excessively (materials are usually cached/reused)
  if (activeSkinHandles.size > 120) {
    activeSkinHandles.clear();
  }
}
