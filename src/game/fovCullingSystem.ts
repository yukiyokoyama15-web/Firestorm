import * as THREE from 'three';
import type { ColliderBox } from './world';

/**
 * Shared uniform bundle for GPU vertex-shader FOV clipping on large InstancedMeshes
 * (trees, rocks, grass) so instances behind or beside the camera produce zero rasterized pixels.
 */
export interface FovShaderUniforms {
  uFovActive: { value: number };
  uFovCamPos: { value: THREE.Vector3 };
  uFovCamFwd: { value: THREE.Vector3 };
  uFovCosHalf: { value: number };
  uFovMaxDistSq: { value: number };
}

interface OccluderRect {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
  cx: number;
  cy: number;
  cz: number;
  diagSq: number;
}

interface StaticCullEntry {
  obj: THREE.Object3D;
  box: THREE.Box3;
  center: THREE.Vector3;
  radius: number;
  maxDistSq: number;
  samplePts: THREE.Vector3[];
  isLarge: boolean;
  culledByUs: boolean;
}

export interface FovCullingOptions {
  strict: boolean;
  maxStaticDist: number;
  maxSmallDist: number;
  maxActorDist: number;
  maxLootDist: number;
  occlusionEnabled: boolean;
}

const _projScreen = new THREE.Matrix4();
const _frustum = new THREE.Frustum();
const _camPos = new THREE.Vector3();
const _camFwd = new THREE.Vector3();
const _tmpBox = new THREE.Box3();
const _tmpSize = new THREE.Vector3();
const _tmpCenter = new THREE.Vector3();
const _tmpSphere = new THREE.Sphere();
const _tmpVec = new THREE.Vector3();

/**
 * Attach a lightweight vertex-shader FOV cone + distance clip to any MeshStandardMaterial
 * (used for instanced trees, rocks, and props covering the entire island).
 */
export function attachFovClipToMaterial(
  mat: THREE.MeshStandardMaterial,
  uniforms: FovShaderUniforms,
  cacheKeySuffix: string
): void {
  const prevCompile = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) prevCompile(shader, renderer);
    shader.uniforms.uFovActive = uniforms.uFovActive;
    shader.uniforms.uFovCamPos = uniforms.uFovCamPos;
    shader.uniforms.uFovCamFwd = uniforms.uFovCamFwd;
    shader.uniforms.uFovCosHalf = uniforms.uFovCosHalf;
    shader.uniforms.uFovMaxDistSq = uniforms.uFovMaxDistSq;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uFovActive;
        uniform vec3 uFovCamPos;
        uniform vec3 uFovCamFwd;
        uniform float uFovCosHalf;
        uniform float uFovMaxDistSq;`
      )
      .replace(
        '#include <project_vertex>',
        `
        bool _fovClipOut = false;
        if (uFovActive > 0.5) {
          vec4 _fovInstOrigin = vec4(0.0, 0.0, 0.0, 1.0);
          #ifdef USE_INSTANCING
            _fovInstOrigin = instanceMatrix * _fovInstOrigin;
          #endif
          vec3 _fovWPos = (modelMatrix * _fovInstOrigin).xyz;
          vec3 _fovDelta = _fovWPos - uFovCamPos;
          float _fovDistSq = dot(_fovDelta, _fovDelta);
          if (_fovDistSq > uFovMaxDistSq) {
            _fovClipOut = true;
          } else if (_fovDistSq > 144.0) {
            float _fovInvLen = inversesqrt(_fovDistSq);
            vec3 _fovDir = _fovDelta * _fovInvLen;
            if (dot(_fovDir, uFovCamFwd) < uFovCosHalf) {
              _fovClipOut = true;
            }
          }
        }
        #include <project_vertex>
        if (_fovClipOut) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        }`
      );
  };
  const prevKey = mat.customProgramCacheKey?.() ?? '';
  mat.customProgramCacheKey = () => `${prevKey}|fov-clip-${cacheKeySuffix}`;
  mat.needsUpdate = true;
}

/**
 * Exact Camera Frustum + Solid Building Occlusion Culling system ("Só o que você vê").
 * Designed specifically for mobile GPUs (e.g., Galaxy A71 / Adreno 618) so zero objects
 * outside the player's field of view or strictly behind opaque walls/buildings are rendered.
 */
export class FovVisibilityCuller {
  private staticEntries: StaticCullEntry[] = [];
  private occluders: OccluderRect[] = [];
  private activeOccluders: OccluderRect[] = [];
  private culledDynamic = new WeakSet<THREE.Object3D>();
  private indexed = false;

  public readonly shaderUniforms: FovShaderUniforms = {
    uFovActive: { value: 0 },
    uFovCamPos: { value: new THREE.Vector3() },
    uFovCamFwd: { value: new THREE.Vector3(0, 0, -1) },
    uFovCosHalf: { value: 0.25 },
    uFovMaxDistSq: { value: 260 * 260 },
  };

  private cosHalfH = 0.25;
  private cosHalfV = 0.25;
  private camRight = new THREE.Vector3(1, 0, 0);
  private camUp = new THREE.Vector3(0, 1, 0);
  private tanHalfH = 1;
  private tanHalfV = 0.7;

  private lastScanX = 99999;
  private lastScanZ = 99999;
  private lastScanYaw = 999;
  private frameTick = 0;

  /**
   * Pre-indexes static world objects and solid occluder boxes ONCE per match.
   * Zero whole-scene traversal happens per frame afterwards.
   */
  public indexWorld(
    worldGroup: THREE.Object3D,
    colliders: ColliderBox[],
    protectedObjects: Set<THREE.Object3D>
  ): void {
    this.clear();
    worldGroup.updateMatrixWorld(true);

    // 1. Collect solid opaque occluders (houses, towers, tall thick walls — skip low cover/curbs)
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      const w = c.maxX - c.minX;
      const minY = c.minY ?? 0;
      const h = c.maxY - minY;
      const d = c.maxZ - c.minZ;
      if (h < 2.8) continue;
      if (Math.max(w, d) < 2.6) continue;
      if (Math.min(w, d) < 0.8) continue;
      // Skip massive ground-like slabs that span >140m (would occlude everything!)
      if (w > 140 || d > 140) continue;

      this.occluders.push({
        minX: c.minX,
        minY,
        minZ: c.minZ,
        maxX: c.maxX,
        maxY: c.maxY,
        maxZ: c.maxZ,
        cx: (c.minX + c.maxX) * 0.5,
        cy: (minY + c.maxY) * 0.5,
        cz: (c.minZ + c.maxZ) * 0.5,
        diagSq: w * w + h * h + d * d,
      });
    }

    // 2. Recursively index cullable objects, splitting giant groups (like USDZ Bermuda 2 root)
    //    so each individual house/building/prop can be culled on its own.
    const indexNode = (node: THREE.Object3D, depth: number) => {
      if (protectedObjects.has(node) || node.userData?.neverCull) return;
      if (!node.visible && depth > 0) return;

      // Never hide giant instanced foliage/rocks with a single centroid test — GPU FOV shader handles them!
      if ((node as THREE.InstancedMesh).isInstancedMesh) {
        const inst = node as THREE.InstancedMesh;
        if (inst.count > 16) {
          const mat = inst.material;
          if (mat instanceof THREE.MeshStandardMaterial) {
            attachFovClipToMaterial(mat, this.shaderUniforms, `inst_${inst.uuid.slice(0, 8)}`);
          } else if (Array.isArray(mat)) {
            mat.forEach((m, idx) => {
              if (m instanceof THREE.MeshStandardMaterial) {
                attachFovClipToMaterial(m, this.shaderUniforms, `inst_${inst.uuid.slice(0, 8)}_${idx}`);
              }
            });
          }
        }
        return;
      }

      // Compute tight world bounds for this node
      _tmpBox.makeEmpty();
      _tmpBox.setFromObject(node);
      if (_tmpBox.isEmpty()) return;

      _tmpBox.getSize(_tmpSize);
      const maxSpan = Math.max(_tmpSize.x, _tmpSize.y, _tmpSize.z);

      // Massive terrain / ocean / seabed / sky domes must NEVER be whole-culled
      if (maxSpan > 480) {
        if (node.children.length > 0 && depth < 3) {
          for (let i = 0; i < node.children.length; i++) {
            indexNode(node.children[i], depth + 1);
          }
        }
        return;
      }

      // Large container group (e.g., USDZ root, building cluster) -> recurse into individual children
      if (maxSpan > 55 && node.children.length > 1 && depth < 3) {
        for (let i = 0; i < node.children.length; i++) {
          indexNode(node.children[i], depth + 1);
        }
        return;
      }

      // Skip huge flat ground pads spanning > 110m horizontally
      if (Math.max(_tmpSize.x, _tmpSize.z) > 110 && _tmpSize.y < 12) return;

      _tmpBox.getCenter(_tmpCenter);
      const radius = Math.sqrt(
        _tmpSize.x * _tmpSize.x + _tmpSize.y * _tmpSize.y + _tmpSize.z * _tmpSize.z
      ) * 0.5;
      if (!Number.isFinite(radius) || radius <= 0.01) return;

      const isLarge = maxSpan >= 11 || _tmpSize.y >= 6.5;
      const box = _tmpBox.clone();
      const pad = 0.08;
      const samplePts: THREE.Vector3[] = [
        _tmpCenter.clone(),
        new THREE.Vector3(box.min.x + _tmpSize.x * pad, box.min.y + _tmpSize.y * 0.65, box.min.z + _tmpSize.z * pad),
        new THREE.Vector3(box.max.x - _tmpSize.x * pad, box.min.y + _tmpSize.y * 0.65, box.max.z - _tmpSize.z * pad),
        new THREE.Vector3(box.min.x + _tmpSize.x * pad, box.min.y + _tmpSize.y * 0.65, box.max.z - _tmpSize.z * pad),
        new THREE.Vector3(box.max.x - _tmpSize.x * pad, box.min.y + _tmpSize.y * 0.65, box.min.z + _tmpSize.z * pad),
      ];
      if (isLarge) {
        samplePts.push(new THREE.Vector3(_tmpCenter.x, box.max.y - 0.15, _tmpCenter.z));
      }

      this.staticEntries.push({
        obj: node,
        box,
        center: _tmpCenter.clone(),
        radius,
        maxDistSq: isLarge ? 0 : -1, // resolved dynamically against options
        samplePts,
        isLarge,
        culledByUs: false,
      });
    };

    for (let i = 0; i < worldGroup.children.length; i++) {
      indexNode(worldGroup.children[i], 0);
    }

    this.indexed = true;
    this.lastScanX = 99999;
    this.lastScanZ = 99999;
  }

  /**
   * Restores every object that this culler hid and clears cached world references.
   */
  public clear(): void {
    for (let i = 0; i < this.staticEntries.length; i++) {
      const e = this.staticEntries[i];
      if (e.culledByUs) {
        e.obj.visible = true;
        e.culledByUs = false;
      }
    }
    this.staticEntries = [];
    this.occluders = [];
    this.activeOccluders = [];
    this.culledDynamic = new WeakSet<THREE.Object3D>();
    this.indexed = false;
    this.shaderUniforms.uFovActive.value = 0;
  }

  /**
   * Restores visibility on all statically culled objects without discarding the index
   * (used when the player toggles "Só Campo de Visão" off mid-match).
   */
  public restoreVisibility(): void {
    for (let i = 0; i < this.staticEntries.length; i++) {
      const e = this.staticEntries[i];
      if (e.culledByUs) {
        e.obj.visible = true;
        e.culledByUs = false;
      }
    }
    this.shaderUniforms.uFovActive.value = 0;
  }

  /**
   * Extracts exact camera frustum planes, forward/right/up axes, and active nearby occluders.
   * Call once per frame right before culling static/dynamic objects and calling renderer.render().
   */
  public updateCamera(camera: THREE.PerspectiveCamera, opts: FovCullingOptions): void {
    camera.updateMatrixWorld();
    _projScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_projScreen);

    _camPos.copy(camera.position);
    camera.getWorldDirection(_camFwd);
    if (_camFwd.lengthSq() < 0.0001) _camFwd.set(0, 0, -1);
    else _camFwd.normalize();

    this.camRight.crossVectors(_camFwd, camera.up).normalize();
    if (this.camRight.lengthSq() < 0.0001) this.camRight.set(1, 0, 0);
    this.camUp.crossVectors(this.camRight, _camFwd).normalize();

    const vFovRad = THREE.MathUtils.degToRad(camera.fov);
    // Strict mode uses exact camera FOV (tiny 3° pad so silhouettes never clip abruptly on edges)
    const padRad = opts.strict ? 0.055 : 0.22;
    const halfV = Math.min(Math.PI * 0.48, vFovRad * 0.5 + padRad);
    const halfH = Math.min(Math.PI * 0.48, Math.atan(Math.tan(vFovRad * 0.5) * camera.aspect) + padRad);

    this.tanHalfV = Math.tan(halfV);
    this.tanHalfH = Math.tan(halfH);
    this.cosHalfV = Math.cos(halfV);
    this.cosHalfH = Math.cos(halfH);

    // Push camera cone uniforms to GPU shader (grass + instanced trees & rocks)
    this.shaderUniforms.uFovActive.value = opts.strict ? 1 : 0;
    this.shaderUniforms.uFovCamPos.value.copy(_camPos);
    this.shaderUniforms.uFovCamFwd.value.copy(_camFwd);
    // Use the wider horizontal cone + slight pad for instanced crowns
    this.shaderUniforms.uFovCosHalf.value = Math.max(-0.2, Math.cos(Math.min(Math.PI * 0.49, halfH + 0.14)));
    this.shaderUniforms.uFovMaxDistSq.value = opts.maxStaticDist * opts.maxStaticDist;

    // Collect relevant occluders within range & in front of the camera
    this.activeOccluders.length = 0;
    if (opts.occlusionEnabled && this.occluders.length > 0) {
      const maxOccDist = Math.min(opts.maxStaticDist, 160);
      const maxOccDistSq = maxOccDist * maxOccDist;
      for (let i = 0; i < this.occluders.length; i++) {
        const occ = this.occluders[i];
        const dx = occ.cx - _camPos.x;
        const dy = occ.cy - _camPos.y;
        const dz = occ.cz - _camPos.z;
        const distSq = dx * dx + dy * dy + dz * dz;
        if (distSq > maxOccDistSq + occ.diagSq * 0.25) continue;
        // Skip occluders completely behind camera
        if (distSq > occ.diagSq * 0.4 && dx * _camFwd.x + dy * _camFwd.y + dz * _camFwd.z < -Math.sqrt(occ.diagSq) * 0.6) {
          continue;
        }
        // Skip occluder if the camera itself is standing inside it
        if (
          _camPos.x >= occ.minX - 0.15 &&
          _camPos.x <= occ.maxX + 0.15 &&
          _camPos.y >= occ.minY - 0.15 &&
          _camPos.y <= occ.maxY + 0.15 &&
          _camPos.z >= occ.minZ - 0.15 &&
          _camPos.z <= occ.maxZ + 0.15
        ) {
          continue;
        }
        this.activeOccluders.push(occ);
        if (this.activeOccluders.length >= 96) break;
      }
    }
  }

  /**
   * Returns true if the world point + radius is inside the camera's visible FOV cone & frustum.
   */
  public isSphereInView(
    x: number,
    y: number,
    z: number,
    radius: number,
    maxDist: number
  ): boolean {
    const dx = x - _camPos.x;
    const dy = y - _camPos.y;
    const dz = z - _camPos.z;
    const distSq = dx * dx + dy * dy + dz * dz;
    const maxR = maxDist + radius;
    if (distSq > maxR * maxR) return false;

    // Objects very close to camera stay visible (never flicker weapon/player feet/cover)
    if (distSq <= (radius + 2.5) * (radius + 2.5)) return true;

    const fwdDot = dx * _camFwd.x + dy * _camFwd.y + dz * _camFwd.z;
    if (fwdDot < -radius) return false;

    // Fast horizontal + vertical frustum cone rejection before Three.js Frustum plane check
    const rightDot = Math.abs(dx * this.camRight.x + dy * this.camRight.y + dz * this.camRight.z);
    if (rightDot > Math.max(0, fwdDot) * this.tanHalfH + radius * 1.15) return false;

    const upDot = Math.abs(dx * this.camUp.x + dy * this.camUp.y + dz * this.camUp.z);
    if (upDot > Math.max(0, fwdDot) * this.tanHalfV + radius * 1.15) return false;

    _tmpSphere.center.set(x, y, z);
    _tmpSphere.radius = radius;
    return _frustum.intersectsSphere(_tmpSphere);
  }

  /**
   * Fast slab ray–AABB test: returns true if segment camPos -> (tx, ty, tz) is strictly blocked
   * by any active solid occluder box (skipping boxes containing the target point or overlapping target).
   */
  private isPointOccluded(
    tx: number,
    ty: number,
    tz: number,
    skipBox: THREE.Box3 | null
  ): boolean {
    const dirX = tx - _camPos.x;
    const dirY = ty - _camPos.y;
    const dirZ = tz - _camPos.z;
    const distSq = dirX * dirX + dirY * dirY + dirZ * dirZ;
    if (distSq < 81) return false; // < 9m away: never occlude close objects

    const invX = Math.abs(dirX) > 1e-6 ? 1 / dirX : 1e9;
    const invY = Math.abs(dirY) > 1e-6 ? 1 / dirY : 1e9;
    const invZ = Math.abs(dirZ) > 1e-6 ? 1 / dirZ : 1e9;

    const occs = this.activeOccluders;
    const len = occs.length;
    for (let i = 0; i < len; i++) {
      const b = occs[i];

      // Don't let an object occlude itself
      if (
        skipBox &&
        skipBox.min.x <= b.maxX + 0.65 &&
        skipBox.max.x >= b.minX - 0.65 &&
        skipBox.min.y <= b.maxY + 0.65 &&
        skipBox.max.y >= b.minY - 0.65 &&
        skipBox.min.z <= b.maxZ + 0.65 &&
        skipBox.max.z >= b.minZ - 0.65
      ) {
        continue;
      }

      // Also skip if target point itself sits inside/touching the occluder
      if (
        tx >= b.minX - 0.55 &&
        tx <= b.maxX + 0.55 &&
        ty >= b.minY - 0.55 &&
        ty <= b.maxY + 0.55 &&
        tz >= b.minZ - 0.55 &&
        tz <= b.maxZ + 0.55
      ) {
        continue;
      }

      let t1 = (b.minX - _camPos.x) * invX;
      let t2 = (b.maxX - _camPos.x) * invX;
      let tMin = t1 < t2 ? t1 : t2;
      let tMax = t1 > t2 ? t1 : t2;

      t1 = (b.minY - _camPos.y) * invY;
      t2 = (b.maxY - _camPos.y) * invY;
      const tyMin = t1 < t2 ? t1 : t2;
      const tyMax = t1 > t2 ? t1 : t2;
      if (tyMin > tMin) tMin = tyMin;
      if (tyMax < tMax) tMax = tyMax;
      if (tMin > tMax) continue;

      t1 = (b.minZ - _camPos.z) * invZ;
      t2 = (b.maxZ - _camPos.z) * invZ;
      const tzMin = t1 < t2 ? t1 : t2;
      const tzMax = t1 > t2 ? t1 : t2;
      if (tzMin > tMin) tMin = tzMin;
      if (tzMax < tMax) tMax = tzMax;

      // Intersection lies strictly between camera (0.04) and target (0.94)
      if (tMax >= tMin && tMin > 0.04 && tMin < 0.94) {
        return true;
      }
    }
    return false;
  }

  /**
   * Returns true if ALL sample points of an object are occluded behind solid opaque buildings/walls.
   */
  public isBoxOccluded(box: THREE.Box3, samplePts: THREE.Vector3[]): boolean {
    if (this.activeOccluders.length === 0) return false;
    for (let i = 0; i < samplePts.length; i++) {
      const p = samplePts[i];
      if (!this.isPointOccluded(p.x, p.y, p.z, box)) {
        return false; // At least one corner/point is visible!
      }
    }
    return true;
  }

  /**
   * Runs strict frustum + occlusion culling across all indexed static world objects.
   * Only runs full occlusion checks when camera moves/turns significantly or on a paced tick
   * so CPU overhead stays near zero on Snapdragon 730G / Galaxy A71.
   */
  public cullStaticWorld(opts: FovCullingOptions): void {
    if (!this.indexed) return;
    if (!opts.strict) {
      this.restoreVisibility();
      return;
    }

    this.frameTick++;
    const yawApprox = Math.atan2(_camFwd.x, _camFwd.z);
    const moved =
      Math.abs(_camPos.x - this.lastScanX) > 0.25 ||
      Math.abs(_camPos.z - this.lastScanZ) > 0.25 ||
      Math.abs(yawApprox - this.lastScanYaw) > 0.025;

    // Even when camera moves fast, run frustum check EVERY frame so zero off-screen objects ever render!
    const doOcclusion =
      opts.occlusionEnabled && this.activeOccluders.length > 0 && (moved || (this.frameTick & 3) === 0);

    if (moved) {
      this.lastScanX = _camPos.x;
      this.lastScanZ = _camPos.z;
      this.lastScanYaw = yawApprox;
    }

    const entries = this.staticEntries;
    const len = entries.length;
    for (let i = 0; i < len; i++) {
      const e = entries[i];
      const maxDist = e.isLarge ? opts.maxStaticDist : opts.maxSmallDist;

      // Fast frustum + cone check first
      const inView =
        this.isSphereInView(e.center.x, e.center.y, e.center.z, e.radius, maxDist) &&
        _frustum.intersectsBox(e.box);

      let show = inView;
      if (show && doOcclusion) {
        const dx = e.center.x - _camPos.x;
        const dz = e.center.z - _camPos.z;
        const minOccDist = e.radius + 7.5;
        if (dx * dx + dz * dz > minOccDist * minOccDist) {
          if (this.isBoxOccluded(e.box, e.samplePts)) {
            show = false;
          }
        }
      } else if (show && !doOcclusion && e.culledByUs && !moved) {
        // Preserve previous occlusion state on stationary between-check frames
        show = false;
      }

      if (!show) {
        if (e.obj.visible) {
          e.obj.visible = false;
          e.culledByUs = true;
        }
      } else if (e.culledByUs) {
        e.obj.visible = true;
        e.culledByUs = false;
      }
    }
  }

  /**
   * Tests a single dynamic object (bot, remote player, vehicle, gloo wall, loot pickup, chest)
   * safely without overwriting gameplay-hidden objects (`isLogicallyVisible === false`).
   */
  public applyDynamicVisibility(
    obj: THREE.Object3D,
    isLogicallyVisible: boolean,
    x: number,
    y: number,
    z: number,
    radius: number,
    opts: FovCullingOptions,
    maxDist: number,
    checkOcclusion: boolean
  ): boolean {
    if (!isLogicallyVisible) {
      if (obj.visible) obj.visible = false;
      this.culledDynamic.delete(obj);
      return false;
    }

    if (!opts.strict) {
      if (this.culledDynamic.has(obj)) {
        obj.visible = true;
        this.culledDynamic.delete(obj);
      } else {
        obj.visible = true;
      }
      return true;
    }

    let show = this.isSphereInView(x, y, z, radius, maxDist);

    if (show && checkOcclusion && this.activeOccluders.length > 0) {
      const dx = x - _camPos.x;
      const dy = y - _camPos.y;
      const dz = z - _camPos.z;
      if (dx * dx + dy * dy + dz * dz > (radius + 6.5) * (radius + 6.5)) {
        // Test center + top + slight left/right spread so peeking enemies stay visible!
        const side = Math.min(radius * 0.72, 0.7);
        const rx = this.camRight.x * side;
        const rz = this.camRight.z * side;
        const occludedCenter = this.isPointOccluded(x, y, z, null);
        if (occludedCenter) {
          const occludedHead = this.isPointOccluded(x, y + radius * 0.75, z, null);
          const occludedLeft = occludedHead ? this.isPointOccluded(x - rx, y + 0.1, z - rz, null) : false;
          const occludedRight = occludedLeft ? this.isPointOccluded(x + rx, y + 0.1, z + rz, null) : false;
          if (occludedHead && occludedLeft && occludedRight) {
            show = false;
          }
        }
      }
    }

    if (show) {
      obj.visible = true;
      this.culledDynamic.delete(obj);
    } else {
      obj.visible = false;
      this.culledDynamic.add(obj);
    }
    return show;
  }

  /**
   * Utility for world-space checks (e.g., skipping material animation on hidden ornaments).
   */
  public isPositionInViewFast(x: number, y: number, z: number, radius: number, maxDist: number): boolean {
    _tmpVec.set(x, y, z);
    const dSq = _tmpVec.distanceToSquared(_camPos);
    if (dSq > (maxDist + radius) * (maxDist + radius)) return false;
    return this.isSphereInView(x, y, z, radius, maxDist);
  }
}
