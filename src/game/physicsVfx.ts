import * as THREE from 'three';

interface DynamicParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  rvx: number;
  rvy: number;
  rvz: number;
  scale: number;
  life: number;
  maxLife: number;
  gravity: number;
  bounce: number;
  kind: 'shell' | 'debris' | 'spark' | 'splash' | 'dust';
  color: THREE.Color;
}

interface ShockwaveRing {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  maxScale: number;
  isWater: boolean;
}

const MAX_SHELLS = 72;
const MAX_DEBRIS = 96;
const MAX_DROPLETS = 110;
const MAX_SPARKS = 80;
const MAX_RINGS = 24;

/**
 * Pooled zero-GC physics VFX manager for:
 * - Bouncing brass shell casings (gravity + spin + ground bounce)
 * - Explosive debris & burning embers (real parabolic arcs + bounce)
 * - Water splash droplet arcs & expanding white surface wake rings
 * - Ricochet sparks on metal/concrete/gloo & dust plumes on grass/dirt
 * - Ground explosion shockwave rings
 * - Ambient floating sunlit pollen / firefly motes
 */
export class PhysicsVfxSystem {
  public readonly group = new THREE.Group();

  private readonly shellsInst: THREE.InstancedMesh;
  private readonly debrisInst: THREE.InstancedMesh;
  private readonly dropletsInst: THREE.InstancedMesh;
  private readonly sparksInst: THREE.InstancedMesh;

  private readonly shells: DynamicParticle[] = [];
  private readonly debris: DynamicParticle[] = [];
  private readonly droplets: DynamicParticle[] = [];
  private readonly sparks: DynamicParticle[] = [];
  private readonly rings: ShockwaveRing[] = [];

  private readonly dummy = new THREE.Object3D();
  private readonly ringGeo: THREE.RingGeometry;
  private readonly tmpColor = new THREE.Color();

  // Ambient floating sunlit pollen/fireflies
  private readonly motesPoints: THREE.Points;
  private readonly motesPos: Float32Array;
  private readonly motesBase: Float32Array;
  private readonly motesCount = 90;

  constructor() {
    // 1. Brass Shell Casings (readable from 3rd-person camera)
    const shellGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.14, 7);
    shellGeo.rotateZ(Math.PI / 2);
    const shellMat = new THREE.MeshStandardMaterial({
      color: 0xfde047,
      metalness: 0.9,
      roughness: 0.2,
      emissive: 0xd97706,
      emissiveIntensity: 0.42,
    });
    this.shellsInst = new THREE.InstancedMesh(shellGeo, shellMat, MAX_SHELLS);
    this.shellsInst.frustumCulled = false;
    this.shellsInst.setColorAt(0, new THREE.Color(0xfde047));
    this.shellsInst.count = 0;

    // 2. Tumbling Debris / Dirt / Ember Chunks
    const debrisGeo = new THREE.DodecahedronGeometry(0.22, 0);
    const debrisMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.78,
      metalness: 0.12,
    });
    this.debrisInst = new THREE.InstancedMesh(debrisGeo, debrisMat, MAX_DEBRIS);
    this.debrisInst.frustumCulled = false;
    this.debrisInst.setColorAt(0, new THREE.Color(0xf97316));
    this.debrisInst.count = 0;

    // 3. Water Splash Droplets & Dust Puffs
    const dropGeo = new THREE.SphereGeometry(0.18, 6, 5);
    const dropMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
    });
    this.dropletsInst = new THREE.InstancedMesh(dropGeo, dropMat, MAX_DROPLETS);
    this.dropletsInst.frustumCulled = false;
    this.dropletsInst.setColorAt(0, new THREE.Color(0xe0f2fe));
    this.dropletsInst.count = 0;

    // 4. Ricochet Sparks / Burning Embers
    const sparkGeo = new THREE.BoxGeometry(0.065, 0.065, 0.36);
    const sparkMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.98,
    });
    this.sparksInst = new THREE.InstancedMesh(sparkGeo, sparkMat, MAX_SPARKS);
    this.sparksInst.frustumCulled = false;
    this.sparksInst.setColorAt(0, new THREE.Color(0xfef08a));
    this.sparksInst.count = 0;

    this.ringGeo = new THREE.RingGeometry(0.65, 1.0, 28);
    this.ringGeo.rotateX(-Math.PI / 2);

    // 5. Ambient floating sunlit pollen / firefly motes
    this.motesPos = new Float32Array(this.motesCount * 3);
    this.motesBase = new Float32Array(this.motesCount * 3);
    for (let i = 0; i < this.motesCount; i++) {
      const rx = (Math.random() - 0.5) * 44;
      const ry = 0.6 + Math.random() * 6.5;
      const rz = (Math.random() - 0.5) * 44;
      this.motesBase[i * 3] = rx;
      this.motesBase[i * 3 + 1] = ry;
      this.motesBase[i * 3 + 2] = rz;
      this.motesPos[i * 3] = rx;
      this.motesPos[i * 3 + 1] = ry;
      this.motesPos[i * 3 + 2] = rz;
    }
    const motesGeo = new THREE.BufferGeometry();
    motesGeo.setAttribute('position', new THREE.BufferAttribute(this.motesPos, 3));
    const motesMat = new THREE.PointsMaterial({
      color: 0xfef08a,
      size: 0.14,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.motesPoints = new THREE.Points(motesGeo, motesMat);
    this.motesPoints.frustumCulled = false;

    this.group.add(
      this.shellsInst,
      this.debrisInst,
      this.dropletsInst,
      this.sparksInst,
      this.motesPoints
    );
  }

  public spawnShellCasing(
    x: number,
    y: number,
    z: number,
    rightX: number,
    rightZ: number,
    fwdX: number,
    fwdZ: number
  ): void {
    if (this.shells.length >= MAX_SHELLS) this.shells.shift();
    const sideSpd = 2.6 + Math.random() * 1.4;
    const upSpd = 2.4 + Math.random() * 1.2;
    this.shells.push({
      x,
      y,
      z,
      vx: rightX * sideSpd - fwdX * (0.4 + Math.random() * 0.6) + (Math.random() - 0.5) * 0.6,
      vy: upSpd,
      vz: rightZ * sideSpd - fwdZ * (0.4 + Math.random() * 0.6) + (Math.random() - 0.5) * 0.6,
      rx: Math.random() * Math.PI,
      ry: Math.random() * Math.PI,
      rz: 0,
      rvx: (Math.random() - 0.5) * 26,
      rvy: (Math.random() - 0.5) * 22,
      rvz: (Math.random() - 0.5) * 24,
      scale: 1.0,
      life: 0,
      maxLife: 2.2,
      gravity: 16.5,
      bounce: 0.44,
      kind: 'shell',
      color: new THREE.Color(0xfbbf24),
    });
  }

  public spawnWaterSplash(x: number, y: number, z: number, count = 12, power = 1.0): void {
    for (let i = 0; i < count; i++) {
      if (this.droplets.length >= MAX_DROPLETS) this.droplets.shift();
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
      const spd = (1.6 + Math.random() * 3.4) * power;
      this.droplets.push({
        x: x + Math.cos(ang) * 0.25,
        y: y + 0.08,
        z: z + Math.sin(ang) * 0.25,
        vx: Math.cos(ang) * spd,
        vy: (2.8 + Math.random() * 3.8) * power,
        vz: Math.sin(ang) * spd,
        rx: 0,
        ry: 0,
        rz: 0,
        rvx: 0,
        rvy: 0,
        rvz: 0,
        scale: (0.7 + Math.random() * 0.9) * Math.min(1.6, power),
        life: 0,
        maxLife: 0.55 + Math.random() * 0.35,
        gravity: 14.5,
        bounce: 0,
        kind: 'splash',
        color: new THREE.Color(Math.random() > 0.3 ? 0xe0f2fe : 0x7dd3fc),
      });
    }
    this.spawnRing(x, y + 0.05, z, 2.8 * power, 0.85, 0xe0f2fe, true);
  }

  public spawnImpact(
    x: number,
    y: number,
    z: number,
    surface: 'metal' | 'dirt' | 'water' | 'blood'
  ): void {
    if (surface === 'water') {
      this.spawnWaterSplash(x, y, z, 8, 0.75);
      return;
    }

    if (surface === 'metal') {
      for (let i = 0; i < 6; i++) {
        if (this.sparks.length >= MAX_SPARKS) this.sparks.shift();
        const ang = Math.random() * Math.PI * 2;
        const spd = 4.0 + Math.random() * 6.5;
        this.sparks.push({
          x,
          y,
          z,
          vx: Math.cos(ang) * spd,
          vy: 2.2 + Math.random() * 4.2,
          vz: Math.sin(ang) * spd,
          rx: 0,
          ry: ang,
          rz: 0,
          rvx: 0,
          rvy: 0,
          rvz: 0,
          scale: 0.7 + Math.random() * 0.6,
          life: 0,
          maxLife: 0.22 + Math.random() * 0.16,
          gravity: 14.0,
          bounce: 0.35,
          kind: 'spark',
          color: new THREE.Color(Math.random() > 0.4 ? 0xfef08a : 0xf97316),
        });
      }
      return;
    }

    const colHex = surface === 'blood' ? 0xdc2626 : 0xa38d6d;
    for (let i = 0; i < 4; i++) {
      if (this.droplets.length >= MAX_DROPLETS) this.droplets.shift();
      const ang = Math.random() * Math.PI * 2;
      const spd = 1.4 + Math.random() * 2.6;
      this.droplets.push({
        x,
        y,
        z,
        vx: Math.cos(ang) * spd,
        vy: 1.8 + Math.random() * 2.4,
        vz: Math.sin(ang) * spd,
        rx: 0,
        ry: 0,
        rz: 0,
        rvx: 0,
        rvy: 0,
        rvz: 0,
        scale: surface === 'blood' ? 0.65 : 1.05 + Math.random() * 0.6,
        life: 0,
        maxLife: surface === 'blood' ? 0.34 : 0.52,
        gravity: surface === 'blood' ? 13.0 : 3.5,
        bounce: 0,
        kind: 'dust',
        color: new THREE.Color(colHex),
      });
    }
  }

  public spawnExplosionBurst(x: number, y: number, z: number, radius: number): void {
    // 1. Expanding ground shockwave ring
    this.spawnRing(x, y - 0.15, z, radius * 1.15, 0.55, 0xfbbf24, false);

    // 2. Tumbling rock/charred debris chunks with real gravity & ground bounce
    const debrisCount = 16;
    for (let i = 0; i < debrisCount; i++) {
      if (this.debris.length >= MAX_DEBRIS) this.debris.shift();
      const ang = Math.random() * Math.PI * 2;
      const spd = 4.5 + Math.random() * 9.5;
      const isEmber = i % 3 === 0;
      this.debris.push({
        x: x + (Math.random() - 0.5) * 0.8,
        y: y + 0.3,
        z: z + (Math.random() - 0.5) * 0.8,
        vx: Math.cos(ang) * spd,
        vy: 6.5 + Math.random() * 9.0,
        vz: Math.sin(ang) * spd,
        rx: Math.random() * Math.PI,
        ry: Math.random() * Math.PI,
        rz: Math.random() * Math.PI,
        rvx: (Math.random() - 0.5) * 14,
        rvy: (Math.random() - 0.5) * 14,
        rvz: (Math.random() - 0.5) * 14,
        scale: isEmber ? 0.7 : 0.8 + Math.random() * 1.35,
        life: 0,
        maxLife: 1.1 + Math.random() * 0.9,
        gravity: 21.0,
        bounce: 0.42,
        kind: 'debris',
        color: new THREE.Color(isEmber ? 0xf97316 : i % 2 === 0 ? 0x3f3f46 : 0x713f12),
      });
    }

    // 3. Hot flying sparks
    for (let i = 0; i < 18; i++) {
      if (this.sparks.length >= MAX_SPARKS) this.sparks.shift();
      const ang = Math.random() * Math.PI * 2;
      const spd = 7.0 + Math.random() * 12.0;
      this.sparks.push({
        x,
        y: y + 0.2,
        z,
        vx: Math.cos(ang) * spd,
        vy: 4.5 + Math.random() * 8.0,
        vz: Math.sin(ang) * spd,
        rx: 0,
        ry: ang,
        rz: 0,
        rvx: 0,
        rvy: 0,
        rvz: 0,
        scale: 1.1 + Math.random() * 1.0,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.4,
        gravity: 15.0,
        bounce: 0.35,
        kind: 'spark',
        color: new THREE.Color(Math.random() > 0.35 ? 0xfde047 : 0xef4444),
      });
    }
  }

  public spawnDustPuff(x: number, y: number, z: number, colorHex = 0xc2b280, scale = 1.1): void {
    if (this.droplets.length >= MAX_DROPLETS) this.droplets.shift();
    this.droplets.push({
      x: x + (Math.random() - 0.5) * 0.35,
      y: y + 0.14,
      z: z + (Math.random() - 0.5) * 0.35,
      vx: (Math.random() - 0.5) * 1.6,
      vy: 0.9 + Math.random() * 1.2,
      vz: (Math.random() - 0.5) * 1.6,
      rx: 0,
      ry: 0,
      rz: 0,
      rvx: 0,
      rvy: 0,
      rvz: 0,
      scale,
      life: 0,
      maxLife: 0.55 + Math.random() * 0.25,
      gravity: -0.4, // gentle upward drift
      bounce: 0,
      kind: 'dust',
      color: new THREE.Color(colorHex),
    });
  }

  private spawnRing(
    x: number,
    y: number,
    z: number,
    maxScale: number,
    maxLife: number,
    colorHex: number,
    isWater: boolean
  ): void {
    if (this.rings.length >= MAX_RINGS) {
      const old = this.rings.shift()!;
      this.group.remove(old.mesh);
      (old.mesh.material as THREE.Material).dispose();
    }
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: isWater ? 0.65 : 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.ringGeo, mat);
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(0.3);
    this.group.add(mesh);
    this.rings.push({ mesh, life: 0, maxLife, maxScale, isWater });
  }

  public update(
    dt: number,
    elapsedTime: number,
    playerX: number,
    playerY: number,
    playerZ: number,
    getHeight: (x: number, z: number) => number
  ): void {
    this.stepList(this.shells, this.shellsInst, dt, getHeight, true);
    this.stepList(this.debris, this.debrisInst, dt, getHeight, true);
    this.stepList(this.droplets, this.dropletsInst, dt, getHeight, false);
    this.stepList(this.sparks, this.sparksInst, dt, getHeight, true);

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life += dt;
      const p = r.life / r.maxLife;
      if (p >= 1) {
        this.group.remove(r.mesh);
        (r.mesh.material as THREE.Material).dispose();
        this.rings.splice(i, 1);
      } else {
        const ease = 1 - Math.pow(1 - p, 2.2);
        r.mesh.scale.setScalar(0.3 + ease * r.maxScale);
        (r.mesh.material as THREE.MeshBasicMaterial).opacity = (r.isWater ? 0.62 : 0.85) * (1 - p);
      }
    }

    // Gently float ambient sunlit pollen/fireflies around the player
    const mArr = this.motesPos;
    const bArr = this.motesBase;
    for (let i = 0; i < this.motesCount; i++) {
      const i3 = i * 3;
      mArr[i3] = playerX + bArr[i3] + Math.sin(elapsedTime * 0.45 + i * 1.7) * 1.4;
      mArr[i3 + 1] = playerY + bArr[i3 + 1] + Math.cos(elapsedTime * 0.62 + i * 2.1) * 0.55;
      mArr[i3 + 2] = playerZ + bArr[i3 + 2] + Math.cos(elapsedTime * 0.38 + i * 1.3) * 1.4;
    }
    this.motesPoints.geometry.attributes.position.needsUpdate = true;
  }

  private stepList(
    list: DynamicParticle[],
    inst: THREE.InstancedMesh,
    dt: number,
    getHeight: (x: number, z: number) => number,
    collideGround: boolean
  ): void {
    const d = this.dummy;
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        list.splice(i, 1);
        continue;
      }

      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.rx += p.rvx * dt;
      p.ry += p.rvy * dt;
      p.rz += p.rvz * dt;

      if (collideGround) {
        const gy = getHeight(p.x, p.z) + 0.04;
        if (p.y < gy) {
          p.y = gy;
          if (Math.abs(p.vy) > 0.7 && p.bounce > 0) {
            p.vy = -p.vy * p.bounce;
            p.vx *= 0.68;
            p.vz *= 0.68;
            p.rvx *= 0.55;
            p.rvy *= 0.55;
            p.rvz *= 0.55;
          } else {
            p.vy = 0;
            p.vx *= 0.85;
            p.vz *= 0.85;
            p.rvx *= 0.7;
            p.rvy *= 0.7;
            p.rvz *= 0.7;
          }
        }
      }
    }

    inst.count = list.length;
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      const frac = 1 - p.life / p.maxLife;
      const sc =
        p.kind === 'dust'
          ? p.scale * (0.65 + (1 - frac) * 1.45) * Math.min(1, frac * 2.5)
          : p.kind === 'shell'
          ? p.scale * Math.min(1, frac * 3.0)
          : p.scale * Math.max(0.05, frac);
      d.position.set(p.x, p.y, p.z);
      if (p.kind === 'spark') {
        d.lookAt(p.x + p.vx, p.y + p.vy, p.z + p.vz);
      } else {
        d.rotation.set(p.rx, p.ry, p.rz);
      }
      d.scale.setScalar(sc);
      d.updateMatrix();
      inst.setMatrixAt(i, d.matrix);
      this.tmpColor.copy(p.color);
      inst.setColorAt(i, this.tmpColor);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  }

  public dispose(): void {
    this.shellsInst.geometry.dispose();
    (this.shellsInst.material as THREE.Material).dispose();
    this.debrisInst.geometry.dispose();
    (this.debrisInst.material as THREE.Material).dispose();
    this.dropletsInst.geometry.dispose();
    (this.dropletsInst.material as THREE.Material).dispose();
    this.sparksInst.geometry.dispose();
    (this.sparksInst.material as THREE.Material).dispose();
    this.ringGeo.dispose();
    for (const r of this.rings) {
      (r.mesh.material as THREE.Material).dispose();
    }
    this.rings.length = 0;
    this.motesPoints.geometry.dispose();
    (this.motesPoints.material as THREE.Material).dispose();
  }
}
