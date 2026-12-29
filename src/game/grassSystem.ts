import * as THREE from 'three';

export interface GrassExclusionBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  maxY?: number;
}

export interface GrassFieldConfig {
  radius: number;
  count: number;
  waterLevel: number;
  getHeight: (x: number, z: number) => number;
  minGroundY?: number;
  maxGroundY?: number;
  exclusions?: GrassExclusionBox[];
  canPlace?: (x: number, z: number, y: number) => boolean;
  snowy?: boolean;
}

/**
 * High-FPS dense carpet-style interactive 3D grass field (single InstancedMesh draw call).
 * - 7 fine, sleek, curved grass blades per tuft (realistic lawn/meadow height, NOT tall weeds!)
 * - Two-zone ultra-dense packing right around the player + smooth organic meadow height variation
 * - Rolling sunlit wind waves + real-time player & vehicle trampling
 * - Spatial-filtered exclusions so zero grass pokes through houses, walls, concrete pads, or pools
 */
export class InteractiveGrassField {
  public readonly mesh: THREE.InstancedMesh;
  private readonly count: number;
  private readonly radius: number;
  private readonly minGroundY: number;
  private readonly maxGroundY: number;
  private readonly getHeight: (x: number, z: number) => number;
  private readonly exclusions: GrassExclusionBox[];
  private readonly canPlace?: (x: number, z: number, y: number) => boolean;

  private readonly cellX: Float32Array;
  private readonly cellZ: Float32Array;
  private readonly scaleArr: Float32Array;
  private readonly rotArr: Float32Array;
  private readonly nearBoxes: GrassExclusionBox[] = [];

  private readonly uTime = { value: 0 };
  private readonly uPlayerPos = { value: new THREE.Vector3(99999, 0, 99999) };
  private readonly uVehiclePos = { value: new THREE.Vector3(99999, 0, 99999) };
  private readonly uVehicleRadius = { value: 0 };
  private readonly uFovClipActive = { value: 0 };
  private readonly uCamPos = { value: new THREE.Vector3() };
  private readonly uCamFwd = { value: new THREE.Vector3(0, 0, -1) };
  private readonly uCosHalfFov = { value: 0.25 };
  private readonly uMaxGrassDistSq = { value: 36 * 36 };

  private lastCenterX = 99999;
  private lastCenterZ = 99999;

  private readonly dummy = new THREE.Object3D();

  constructor(config: GrassFieldConfig) {
    this.count = config.count;
    this.radius = config.radius;
    this.minGroundY = config.minGroundY ?? config.waterLevel + 0.35;
    this.maxGroundY = config.maxGroundY ?? 95.0;
    this.getHeight = config.getHeight;
    this.exclusions = config.exclusions ?? [];
    this.canPlace = config.canPlace;

    this.cellX = new Float32Array(this.count);
    this.cellZ = new Float32Array(this.count);
    this.scaleArr = new Float32Array(this.count);
    this.rotArr = new Float32Array(this.count);

    const geo = buildLushGrassTuftGeometry();

    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.74,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });

    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uGrassTime = this.uTime;
      shader.uniforms.uPlayerPos = this.uPlayerPos;
      shader.uniforms.uVehiclePos = this.uVehiclePos;
      shader.uniforms.uVehicleRadius = this.uVehicleRadius;
      shader.uniforms.uFovClipActive = this.uFovClipActive;
      shader.uniforms.uCamPos = this.uCamPos;
      shader.uniforms.uCamFwd = this.uCamFwd;
      shader.uniforms.uCosHalfFov = this.uCosHalfFov;
      shader.uniforms.uMaxGrassDistSq = this.uMaxGrassDistSq;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uGrassTime;
          uniform vec3 uPlayerPos;
          uniform vec3 uVehiclePos;
          uniform float uVehicleRadius;
          uniform float uFovClipActive;
          uniform vec3 uCamPos;
          uniform vec3 uCamFwd;
          uniform float uCosHalfFov;
          uniform float uMaxGrassDistSq;
          varying float vBladeTip;
          varying float vWindGust;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float tipFactor = clamp(position.y / 0.56, 0.0, 1.0);
          float bend = tipFactor * tipFactor;
          vBladeTip = tipFactor;

          vec4 instWorldOrigin = vec4(0.0, 0.0, 0.0, 1.0);
          #ifdef USE_INSTANCING
            instWorldOrigin = instanceMatrix * instWorldOrigin;
          #endif
          vec3 wOrigin = (modelMatrix * instWorldOrigin).xyz;

          bool _gClipOut = false;
          if (uFovClipActive > 0.5) {
            vec3 _gDelta = wOrigin - uCamPos;
            float _gDistSq = dot(_gDelta, _gDelta);
            if (_gDistSq > uMaxGrassDistSq) {
              _gClipOut = true;
            } else if (_gDistSq > 12.25) {
              vec3 _gDir = _gDelta * inversesqrt(_gDistSq);
              if (dot(_gDir, uCamFwd) < uCosHalfFov) {
                _gClipOut = true;
              }
            }
          }

          if (!_gClipOut) {
            // Silky rolling wind gusts sweeping across the grass carpet
            float gust = sin(wOrigin.x * 0.18 + uGrassTime * 2.35 + cos(wOrigin.z * 0.14 - uGrassTime * 1.5));
            float flutter = sin(wOrigin.x * 0.85 + wOrigin.z * 0.72 + uGrassTime * 5.0) * 0.25;
            float windPush = (gust * 0.21 + 0.07 + flutter * 0.09) * bend;
            vWindGust = clamp(gust * 0.5 + 0.5, 0.0, 1.0);

            transformed.x += windPush;
            transformed.z += (cos(wOrigin.z * 0.22 + uGrassTime * 2.0) * 0.11 + 0.03) * bend;

            // Real-time player trampling — grass parts cleanly & flattens under your boots
            vec2 toPlayer = wOrigin.xz - uPlayerPos.xz;
            float pDist = length(toPlayer);
            float pPush = (1.0 - smoothstep(0.2, 2.05, pDist)) * (1.0 - smoothstep(1.2, 2.8, abs(wOrigin.y - uPlayerPos.y)));
            if (pPush > 0.001) {
              vec2 pDir = pDist > 0.001 ? toPlayer / pDist : vec2(1.0, 0.0);
              transformed.xz += pDir * pPush * 0.48 * bend;
              transformed.y -= pPush * 0.34 * bend;
            }

            // Real-time vehicle trampling — wide flattened tire wake
            if (uVehicleRadius > 0.1) {
              vec2 toVeh = wOrigin.xz - uVehiclePos.xz;
              float vDist = length(toVeh);
              float vPush = (1.0 - smoothstep(0.35, uVehicleRadius, vDist)) * (1.0 - smoothstep(1.4, 3.8, abs(wOrigin.y - uVehiclePos.y)));
              if (vPush > 0.001) {
                vec2 vDir = vDist > 0.001 ? toVeh / vDist : vec2(1.0, 0.0);
                transformed.xz += vDir * vPush * 0.72 * bend;
                transformed.y -= vPush * 0.45 * bend;
              }
            }
          } else {
            vWindGust = 0.0;
          }`
        )
        .replace(
          '#include <project_vertex>',
          `#include <project_vertex>
          if (_gClipOut) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          }`
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          varying float vBladeTip;
          varying float vWindGust;`
        )
        .replace(
          '#include <color_fragment>',
          config.snowy
            ? `#include <color_fragment>
          // Frosted winter snow tips shimmering across cold evergreen grass
          vec3 frostTip = vec3(0.86, 0.94, 1.0);
          diffuseColor.rgb = mix(diffuseColor.rgb, frostTip, vBladeTip * (0.55 + 0.35 * vWindGust));`
            : `#include <color_fragment>
          // Sunlit golden-emerald subsurface shimmer on wind-swept tips
          vec3 sunTip = vec3(0.45, 0.72, 0.18);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb + sunTip * 0.25, vBladeTip * (0.35 + 0.65 * vWindGust));`
        );
    };
    mat.customProgramCacheKey = () =>
      config.snowy ? 'firestorm-interactive-grass-v4-snow-fov' : 'firestorm-interactive-grass-v4-carpet-fov';

    this.mesh = new THREE.InstancedMesh(geo, mat, this.count);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.castShadow = false;

    const palette = config.snowy
      ? [
          new THREE.Color(0x88b4b8),
          new THREE.Color(0xaed4e6),
          new THREE.Color(0x6f9e8c),
          new THREE.Color(0xc5e3f2),
          new THREE.Color(0xd9effa),
          new THREE.Color(0x7ba89b),
        ]
      : [
          new THREE.Color(0x4d7c0f),
          new THREE.Color(0x65a30d),
          new THREE.Color(0x3f6e1c),
          new THREE.Color(0x5c9420),
          new THREE.Color(0x74a82a),
          new THREE.Color(0x4c8524),
        ];

    let seed = 482713;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    const innerSpan = this.radius * 0.56;
    for (let i = 0; i < this.count; i++) {
      // Two-zone ultra-dense carpet: 65% packed super tight near player, 35% filling outer meadow
      const isInner = i < this.count * 0.65;
      const spread = isInner ? innerSpan : this.radius;
      this.cellX[i] = (rand() - 0.5) * spread * 2;
      this.cellZ[i] = (rand() - 0.5) * spread * 2;
      this.scaleArr[i] = isInner ? 0.85 + rand() * 0.48 : 0.95 + rand() * 0.55;
      this.rotArr[i] = rand() * Math.PI * 2;
      this.mesh.setColorAt(i, palette[i % palette.length]);
    }
    if (this.mesh.instanceColor) {
      this.mesh.instanceColor.needsUpdate = true;
    }
  }

  public update(
    elapsedTime: number,
    playerX: number,
    playerY: number,
    playerZ: number,
    vehiclePos?: { x: number; y: number; z: number; radius: number } | null
  ): void {
    this.uTime.value = elapsedTime;
    this.uPlayerPos.value.set(playerX, playerY, playerZ);
    if (vehiclePos) {
      this.uVehiclePos.value.set(vehiclePos.x, vehiclePos.y, vehiclePos.z);
      this.uVehicleRadius.value = vehiclePos.radius;
    } else {
      this.uVehicleRadius.value = 0;
    }

    const snap = 2.0;
    const cx = Math.floor(playerX / snap) * snap;
    const cz = Math.floor(playerZ / snap) * snap;
    if (Math.abs(cx - this.lastCenterX) < 2.6 && Math.abs(cz - this.lastCenterZ) < 2.6) {
      return;
    }
    this.lastCenterX = cx;
    this.lastCenterZ = cz;

    // Pre-filter exclusion boxes within current grass window so inner loop stays ultra-fast
    const winPad = this.radius + 4;
    this.nearBoxes.length = 0;
    for (let i = 0; i < this.exclusions.length; i++) {
      const b = this.exclusions[i];
      if (b.maxX >= cx - winPad && b.minX <= cx + winPad && b.maxZ >= cz - winPad && b.minZ <= cz + winPad) {
        this.nearBoxes.push(b);
      }
    }

    const innerCount = Math.floor(this.count * 0.65);
    const innerHalf = this.radius * 0.56;
    const innerSpan = innerHalf * 2;
    const outerHalf = this.radius;
    const outerSpan = outerHalf * 2;
    const d = this.dummy;
    const nearLen = this.nearBoxes.length;

    for (let i = 0; i < this.count; i++) {
      const isInner = i < innerCount;
      const half = isInner ? innerHalf : outerHalf;
      const span = isInner ? innerSpan : outerSpan;

      let wx = this.cellX[i] - cx;
      let wz = this.cellZ[i] - cz;
      wx = ((((wx + half) % span) + span) % span) - half + cx;
      wz = ((((wz + half) % span) + span) % span) - half + cz;

      const wy = this.getHeight(wx, wz);
      let valid = Number.isFinite(wy) && wy >= this.minGroundY && wy <= this.maxGroundY;

      if (valid && this.canPlace && !this.canPlace(wx, wz, wy)) {
        valid = false;
      }

      if (valid && nearLen > 0) {
        for (let bIdx = 0; bIdx < nearLen; bIdx++) {
          const b = this.nearBoxes[bIdx];
          if (wx >= b.minX - 0.35 && wx <= b.maxX + 0.35 && wz >= b.minZ - 0.35 && wz <= b.maxZ + 0.35) {
            valid = false;
            break;
          }
        }
      }

      if (!valid) {
        d.position.set(wx, -999, wz);
        d.scale.setScalar(0.001);
      } else {
        // Gentle organic lawn height variation so grass looks like a lush natural carpet
        const patchNoise = 0.78 + 0.34 * Math.abs(Math.sin(wx * 0.17 + Math.cos(wz * 0.19) * 1.4));
        const s = this.scaleArr[i];
        d.position.set(wx, wy - 0.03, wz);
        d.rotation.set(0, this.rotArr[i], 0);
        d.scale.set(s * 1.15, s * patchNoise, s * 1.15);
      }
      d.updateMatrix();
      this.mesh.setMatrixAt(i, d.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  public setCameraFovClip(
    active: boolean,
    camPos: THREE.Vector3,
    camFwd: THREE.Vector3,
    cosHalfFov: number,
    maxDist: number
  ): void {
    this.uFovClipActive.value = active ? 1 : 0;
    if (active) {
      this.uCamPos.value.copy(camPos);
      this.uCamFwd.value.copy(camFwd);
      this.uCosHalfFov.value = cosHalfFov;
      this.uMaxGrassDistSq.value = maxDist * maxDist;
    }
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

function buildLushGrassTuftGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];

  // 7 slender, curved lawn-height grass blades fanning out cleanly (full lush carpet look, NOT giant weeds!)
  const blades = [
    { angle: 0.0, offsetX: 0.0, offsetZ: 0.0, height: 0.56, width: 0.105, curve: 0.14 },
    { angle: 0.90, offsetX: 0.18, offsetZ: 0.08, height: 0.48, width: 0.10, curve: 0.12 },
    { angle: 1.80, offsetX: -0.14, offsetZ: 0.16, height: 0.52, width: 0.10, curve: 0.13 },
    { angle: 2.70, offsetX: -0.22, offsetZ: -0.05, height: 0.42, width: 0.095, curve: 0.11 },
    { angle: 3.60, offsetX: -0.08, offsetZ: -0.20, height: 0.50, width: 0.10, curve: 0.13 },
    { angle: 4.50, offsetX: 0.16, offsetZ: -0.17, height: 0.45, width: 0.095, curve: 0.12 },
    { angle: 5.40, offsetX: 0.24, offsetZ: -0.02, height: 0.40, width: 0.095, curve: 0.11 },
  ];

  const baseColor = [0.28, 0.46, 0.14];
  const midColor = [0.58, 0.84, 0.24];
  const tipColor = [0.92, 0.98, 0.46];

  let vOffset = 0;

  for (const b of blades) {
    const ca = Math.cos(b.angle);
    const sa = Math.sin(b.angle);
    const px = -sa;
    const pz = ca;

    const pushVert = (y: number, side: number, curveAmt: number, col: number[]) => {
      const rx = b.offsetX + px * (side * b.width) + ca * curveAmt;
      const rz = b.offsetZ + pz * (side * b.width) + sa * curveAmt;
      positions.push(rx, y, rz);
      colors.push(col[0], col[1], col[2]);
      normals.push(0, 0.92, 0.39);
    };

    pushVert(0.0, -0.5, 0.0, baseColor);
    pushVert(0.0, 0.5, 0.0, baseColor);
    pushVert(b.height * 0.56, -0.34, b.curve * 0.36, midColor);
    pushVert(b.height * 0.56, 0.34, b.curve * 0.36, midColor);
    pushVert(b.height, 0.0, b.curve, tipColor);

    indices.push(
      vOffset + 0, vOffset + 1, vOffset + 2,
      vOffset + 1, vOffset + 3, vOffset + 2,
      vOffset + 2, vOffset + 3, vOffset + 4
    );
    vOffset += 5;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);
  return geo;
}
