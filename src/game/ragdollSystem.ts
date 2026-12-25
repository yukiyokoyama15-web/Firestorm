import * as THREE from 'three';
import { CharacterRig, setCharacterEyesClosed, syncFbxR15Bones } from './models';
import { emitWaterRipple, sampleWaterWaveHeight } from './waterShader';

export type RagdollMode = 'death' | 'knockback';

export interface RagdollMover {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  radius: number;
  mass: number;
  isVehicle?: boolean;
  excludeRig?: CharacterRig;
}

// 16 physical mass nodes representing the full articulated body
const P_PELVIS = 0;
const P_CHEST = 1;
const P_HEAD = 2;
const P_CHEST_FRONT = 3;
const P_L_SHOULDER = 4;
const P_L_ELBOW = 5;
const P_L_HAND = 6;
const P_R_SHOULDER = 7;
const P_R_ELBOW = 8;
const P_R_HAND = 9;
const P_L_HIP = 10;
const P_L_KNEE = 11;
const P_L_FOOT = 12;
const P_R_HIP = 13;
const P_R_KNEE = 14;
const P_R_FOOT = 15;
const PARTICLE_COUNT = 16;

interface DistanceConstraint {
  a: number;
  b: number;
  restLen: number;
  stiffness: number;
}

interface MinDistConstraint {
  a: number;
  b: number;
  minLen: number;
  stiffness: number;
}

interface RagdollEntry {
  rig: CharacterRig;
  mode: RagdollMode;
  pos: Float32Array;
  old: Float32Array;
  invMass: Float32Array;
  radii: Float32Array;
  constraints: DistanceConstraint[];
  minConstraints: MinDistConstraint[];
  pelvisLocalY: number;
  yaw: number;
  inWater: boolean;
  settled: boolean;
  life: number;
  maxLife: number;
  stunDuration: number;
  gettingUp: boolean;
  getUpProgress: number;
  hasBumpCooldown: number;
  getUpStartPos?: Float32Array;
  getUpEndPos?: Float32Array;
  onComplete?: (x: number, y: number, z: number, yaw: number) => void;
}

// Reusable scratch math objects (zero per-frame allocations)
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _xAxis = new THREE.Vector3();
const _yAxis = new THREE.Vector3();
const _zAxis = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _dirW = new THREE.Vector3();
const _dirL = new THREE.Vector3();
const _upY = new THREE.Vector3(0, 1, 0);
const _downY = new THREE.Vector3(0, -1, 0);
const _rightX = new THREE.Vector3(1, 0, 0);
const _qTorso = new THREE.Quaternion();
const _qTorsoInv = new THREE.Quaternion();
const _qThighW = new THREE.Quaternion();
const _qThighInv = new THREE.Quaternion();
const _qUpperW = new THREE.Quaternion();
const _qUpperInv = new THREE.Quaternion();
const _mat4 = new THREE.Matrix4();

function setParticle(arr: Float32Array, idx: number, x: number, y: number, z: number): void {
  const o = idx * 3;
  arr[o] = x;
  arr[o + 1] = y;
  arr[o + 2] = z;
}

function addVel(oldArr: Float32Array, posArr: Float32Array, idx: number, vx: number, vy: number, vz: number, dt: number): void {
  const o = idx * 3;
  oldArr[o] = posArr[o] - vx * dt;
  oldArr[o + 1] = posArr[o + 1] - vy * dt;
  oldArr[o + 2] = posArr[o + 2] - vz * dt;
}

function distParticles(arr: Float32Array, a: number, b: number): number {
  const oa = a * 3;
  const ob = b * 3;
  const dx = arr[ob] - arr[oa];
  const dy = arr[ob + 1] - arr[oa + 1];
  const dz = arr[ob + 2] - arr[oa + 2];
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

function setBoneFromLocalDir(qOut: THREE.Quaternion, restAxis: THREE.Vector3, dirLocal: THREE.Vector3): void {
  const len = dirLocal.length();
  if (len < 1e-5) return;
  _vC.copy(dirLocal).multiplyScalar(1 / len);
  const dot = restAxis.dot(_vC);
  if (dot < -0.9994) {
    // Near 180-degree flip: rotate cleanly around X/right axis
    qOut.setFromAxisAngle(_rightX, Math.PI);
  } else {
    qOut.setFromUnitVectors(restAxis, _vC);
  }
}

/**
 * Pure 16-Particle Verlet Articulated Physics Ragdoll Engine.
 * Zero canned fall animations: every limb falls under real gravity,
 * collides individually with terrain/ramps/decks/walls/water,
 * obeys anatomical distance + knee/elbow hinge constraints,
 * and reacts dynamically when players, bots, or vehicles pass over.
 */
export class RagdollSystem {
  private readonly entries: RagdollEntry[] = [];
  private readonly maxRagdolls = 40;

  public spawn(
    rig: CharacterRig,
    opts: {
      x: number;
      y: number;
      z: number;
      yaw: number;
      mode?: RagdollMode;
      isExplosion?: boolean;
      impulseX?: number;
      impulseY?: number;
      impulseZ?: number;
      isHeadshot?: boolean;
      maxLife?: number;
      stunDuration?: number;
      onComplete?: (x: number, y: number, z: number, yaw: number) => void;
    }
  ): void {
    // Release any active ragdoll on the same rig cleanly
    this.releaseRig(rig);

    const mode: RagdollMode = opts.mode ?? 'death';
    const isExplosion = Boolean(opts.isExplosion);

    // Keep corpse pool large; recycle oldest finite/non-player death corpse only when full
    if (this.entries.length >= this.maxRagdolls) {
      const idx = this.entries.findIndex((e) => e.mode === 'death' && e.maxLife < 9999990);
      if (idx >= 0) {
        const old = this.entries.splice(idx, 1)[0];
        this.resetRigPose(old.rig, true);
      } else {
        const firstDeath = this.entries.findIndex((e) => e.mode === 'death');
        if (firstDeath >= 0) {
          const old = this.entries.splice(firstDeath, 1)[0];
          this.resetRigPose(old.rig, true);
        }
      }
    }

    setCharacterEyesClosed(rig, true);
    rig.parachute.visible = false;
    rig.muzzleFlash.visible = false;
    rig.auraRing.visible = false;
    if (rig.kiAuraGroup) rig.kiAuraGroup.visible = false;
    rig.root.visible = true;

    // Ensure rig's current live animated pose world matrices are up to date at spawn coordinates
    rig.root.position.set(opts.x, opts.y, opts.z);
    rig.root.rotation.set(0, opts.yaw, 0);
    rig.root.updateMatrixWorld(true);

    const pos = new Float32Array(PARTICLE_COUNT * 3);
    const old = new Float32Array(PARTICLE_COUNT * 3);
    const invMass = new Float32Array(PARTICLE_COUNT);
    const radii = new Float32Array(PARTICLE_COUNT);

    // Capture exact live world coordinates of every joint from the character's current pose!
    const pelvisLocalY = 0.92;
    const captureLocal = (obj: THREE.Object3D, lx: number, ly: number, lz: number, pIdx: number) => {
      _vA.set(lx, ly, lz);
      obj.localToWorld(_vA);
      setParticle(pos, pIdx, _vA.x, _vA.y, _vA.z);
    };

    captureLocal(rig.bodyPivot, 0, pelvisLocalY, 0, P_PELVIS);
    captureLocal(rig.torso, 0, 0.50, 0, P_CHEST);
    captureLocal(rig.head, 0, 0.24, 0, P_HEAD);
    captureLocal(rig.torso, 0, 0.28, 0.26, P_CHEST_FRONT);
    captureLocal(rig.leftArm, 0, 0, 0, P_L_SHOULDER);
    captureLocal(rig.leftElbow, 0, 0, 0, P_L_ELBOW);
    captureLocal(rig.leftElbow, 0, -0.26, 0, P_L_HAND);
    captureLocal(rig.rightArm, 0, 0, 0, P_R_SHOULDER);
    captureLocal(rig.rightElbow, 0, 0, 0, P_R_ELBOW);
    captureLocal(rig.rightElbow, 0, -0.26, 0, P_R_HAND);
    captureLocal(rig.leftLeg, 0, 0, 0, P_L_HIP);
    captureLocal(rig.leftKnee, 0, 0, 0, P_L_KNEE);
    captureLocal(rig.leftKnee, 0, -0.44, 0, P_L_FOOT);
    captureLocal(rig.rightLeg, 0, 0, 0, P_R_HIP);
    captureLocal(rig.rightKnee, 0, 0, 0, P_R_KNEE);
    captureLocal(rig.rightKnee, 0, -0.44, 0, P_R_FOOT);

    // Capture exact rest lengths from rig's neutral T-pose hierarchy (not stretched by any emote/crouch)
    const torsoY = rig.torso.position.y;
    const shoulderX = Math.abs(rig.rightArm.position.x) || 0.31;
    const shoulderY = rig.rightArm.position.y || 0.48;
    const hipX = Math.abs(rig.rightLeg.position.x) || 0.13;
    const upperArmLen = rig.leftElbow.position.length() || 0.35;
    const forearmLen = 0.26;
    const thighLen = rig.leftKnee.position.length() || 0.44;
    const shinLen = 0.44;
    const headLen = Math.hypot(0, rig.head.position.y + 0.24 - 0.50) || 0.36;

    // Build neutral torso template positions in local space to extract exact cross-brace truss lengths
    const neutral = new Float32Array(PARTICLE_COUNT * 3);
    setParticle(neutral, P_PELVIS, 0, pelvisLocalY, 0);
    setParticle(neutral, P_CHEST, 0, torsoY + 0.50, 0);
    setParticle(neutral, P_HEAD, 0, torsoY + rig.head.position.y + 0.24, 0);
    setParticle(neutral, P_CHEST_FRONT, 0, torsoY + 0.28, 0.26);
    setParticle(neutral, P_L_SHOULDER, -shoulderX, torsoY + shoulderY, 0);
    setParticle(neutral, P_R_SHOULDER, shoulderX, torsoY + shoulderY, 0);
    setParticle(neutral, P_L_HIP, -hipX, pelvisLocalY, 0);
    setParticle(neutral, P_R_HIP, hipX, pelvisLocalY, 0);

    const constraints: DistanceConstraint[] = [];
    const addLink = (a: number, b: number, restLen: number, stiffness = 1.0) => {
      constraints.push({ a, b, restLen: Math.max(0.05, restLen), stiffness });
    };
    const addTorsoBrace = (a: number, b: number) => {
      addLink(a, b, distParticles(neutral, a, b), 1.0);
    };

    // Rigid 3D tetrahedral torso + pelvis truss (prevents torso from collapsing flat!)
    const torsoNodes = [P_PELVIS, P_CHEST, P_CHEST_FRONT, P_L_SHOULDER, P_R_SHOULDER, P_L_HIP, P_R_HIP];
    for (let i = 0; i < torsoNodes.length; i++) {
      for (let j = i + 1; j < torsoNodes.length; j++) {
        addTorsoBrace(torsoNodes[i], torsoNodes[j]);
      }
    }

    // Neck / Head chain + spinal stabilizer
    addLink(P_CHEST, P_HEAD, headLen, 1.0);

    // Arms (upper arm + forearm)
    addLink(P_L_SHOULDER, P_L_ELBOW, upperArmLen, 1.0);
    addLink(P_L_ELBOW, P_L_HAND, forearmLen, 1.0);
    addLink(P_R_SHOULDER, P_R_ELBOW, upperArmLen, 1.0);
    addLink(P_R_ELBOW, P_R_HAND, forearmLen, 1.0);

    // Legs (thigh + shin)
    addLink(P_L_HIP, P_L_KNEE, thighLen, 1.0);
    addLink(P_L_KNEE, P_L_FOOT, shinLen, 1.0);
    addLink(P_R_HIP, P_R_KNEE, thighLen, 1.0);
    addLink(P_R_KNEE, P_R_FOOT, shinLen, 1.0);

    // Anatomical separation / anti-clipping inequality constraints (pure limits, NOT pose targets)
    const minConstraints: MinDistConstraint[] = [
      { a: P_HEAD, b: P_PELVIS, minLen: 0.62, stiffness: 0.85 },
      { a: P_HEAD, b: P_CHEST_FRONT, minLen: 0.30, stiffness: 0.7 },
      { a: P_L_KNEE, b: P_R_KNEE, minLen: 0.16, stiffness: 0.75 },
      { a: P_L_FOOT, b: P_R_FOOT, minLen: 0.15, stiffness: 0.75 },
      { a: P_L_ELBOW, b: P_CHEST, minLen: 0.25, stiffness: 0.7 },
      { a: P_R_ELBOW, b: P_CHEST, minLen: 0.25, stiffness: 0.7 },
      { a: P_L_HAND, b: P_PELVIS, minLen: 0.22, stiffness: 0.65 },
      { a: P_R_HAND, b: P_PELVIS, minLen: 0.22, stiffness: 0.65 },
      { a: P_L_FOOT, b: P_L_HIP, minLen: 0.24, stiffness: 0.55 },
      { a: P_R_FOOT, b: P_R_HIP, minLen: 0.24, stiffness: 0.55 },
    ];

    // Physically plausible inverse masses (heavier torso/pelvis, lighter hands/feet)
    invMass[P_PELVIS] = 1 / 2.6;
    invMass[P_CHEST] = 1 / 2.8;
    invMass[P_HEAD] = 1 / 1.4;
    invMass[P_CHEST_FRONT] = 1 / 1.1;
    invMass[P_L_SHOULDER] = 1 / 1.2;
    invMass[P_R_SHOULDER] = 1 / 1.2;
    invMass[P_L_HIP] = 1 / 1.4;
    invMass[P_R_HIP] = 1 / 1.4;
    invMass[P_L_KNEE] = 1 / 0.95;
    invMass[P_R_KNEE] = 1 / 0.95;
    invMass[P_L_FOOT] = 1 / 0.8;
    invMass[P_R_FOOT] = 1 / 0.8;
    invMass[P_L_ELBOW] = 1 / 0.7;
    invMass[P_R_ELBOW] = 1 / 0.7;
    invMass[P_L_HAND] = 1 / 0.5;
    invMass[P_R_HAND] = 1 / 0.5;

    // Ground contact radii per joint so boots/cranium/shoulders rest on surface without sinking
    radii[P_PELVIS] = 0.13;
    radii[P_CHEST] = 0.15;
    radii[P_HEAD] = 0.155;
    radii[P_CHEST_FRONT] = 0.12;
    radii[P_L_SHOULDER] = 0.095;
    radii[P_R_SHOULDER] = 0.095;
    radii[P_L_HIP] = 0.11;
    radii[P_R_HIP] = 0.11;
    radii[P_L_KNEE] = 0.09;
    radii[P_R_KNEE] = 0.09;
    radii[P_L_FOOT] = 0.075;
    radii[P_R_FOOT] = 0.075;
    radii[P_L_ELBOW] = 0.065;
    radii[P_R_ELBOW] = 0.065;
    radii[P_L_HAND] = 0.055;
    radii[P_R_HAND] = 0.055;

    // Initialize Verlet old positions with exact physical initial velocities!
    old.set(pos);
    const refDt = 1 / 60;
    const ix = opts.impulseX ?? 0;
    const iy = opts.impulseY ?? 0;
    const iz = opts.impulseZ ?? 0;

    if (isExplosion) {
      // Explosion blast imparts real radial + upward velocity across the entire body with limb torque dispersion
      for (let i = 0; i < PARTICLE_COUNT; i++) {
        const limbScatter = i >= P_L_SHOULDER ? 2.4 : 0.9;
        addVel(
          old,
          pos,
          i,
          ix + (Math.random() - 0.5) * limbScatter,
          iy + (Math.random() - 0.3) * (limbScatter * 0.7),
          iz + (Math.random() - 0.5) * limbScatter,
          refDt
        );
      }
    } else {
      // Realistic localized gunshot/damage impulse:
      // Bullet hits upper chest/head (NOT launching legs upward!) while feet stay grounded under friction.
      // Slight natural asymmetry lets gravity buckle knees & tip the ragdoll organically!
      const hs = Boolean(opts.isHeadshot);
      const bx = ix !== 0 || iz !== 0 ? ix : (Math.random() - 0.5) * 1.4;
      const bz = ix !== 0 || iz !== 0 ? iz : (Math.random() - 0.5) * 1.4;
      const bLen = Math.hypot(bx, bz) || 1;
      const hitSpd = hs ? 3.2 : 1.85;
      const ux = (bx / bLen) * hitSpd;
      const uz = (bz / bLen) * hitSpd;

      // Tiny off-center shoulder twist from bullet entry + small knee perturbation
      const twist = (Math.random() - 0.5) * 1.2;
      addVel(old, pos, P_HEAD, ux * (hs ? 1.45 : 0.95), hs ? 0.35 : -0.15, uz * (hs ? 1.45 : 0.95), refDt);
      addVel(old, pos, P_CHEST, ux + twist * 0.35, -0.35, uz - twist * 0.35, refDt);
      addVel(old, pos, P_CHEST_FRONT, ux, -0.35, uz, refDt);
      addVel(old, pos, P_L_SHOULDER, ux * 0.8 + twist, -0.3, uz * 0.8, refDt);
      addVel(old, pos, P_R_SHOULDER, ux * 0.8 - twist, -0.3, uz * 0.8, refDt);
      addVel(old, pos, P_PELVIS, ux * 0.38, -0.55, uz * 0.38, refDt);
      addVel(old, pos, P_L_HIP, ux * 0.32, -0.55, uz * 0.32, refDt);
      addVel(old, pos, P_R_HIP, ux * 0.32, -0.55, uz * 0.32, refDt);
      const fwdX = Math.sin(opts.yaw);
      const fwdZ = Math.cos(opts.yaw);
      addVel(old, pos, P_L_KNEE, fwdX * 1.05 + (Math.random() - 0.5) * 0.45, -0.45, fwdZ * 1.05, refDt);
      addVel(old, pos, P_R_KNEE, fwdX * 0.85 + (Math.random() - 0.5) * 0.45, -0.45, fwdZ * 0.85, refDt);
    }

    const entry: RagdollEntry = {
      rig,
      mode,
      pos,
      old,
      invMass,
      radii,
      constraints,
      minConstraints,
      pelvisLocalY,
      yaw: opts.yaw,
      inWater: false,
      settled: false,
      life: 0,
      maxLife: opts.maxLife ?? (mode === 'knockback' ? 3.8 : Infinity),
      stunDuration: opts.stunDuration ?? (mode === 'knockback' ? 1.15 : 0),
      gettingUp: false,
      getUpProgress: 0,
      hasBumpCooldown: 0,
      onComplete: opts.onComplete,
    };

    this.entries.push(entry);
    // Apply exact initial frame immediately
    this.applyParticlesToRig(entry);
  }

  public isRigActive(rig: CharacterRig): boolean {
    return this.entries.some((e) => e.rig === rig);
  }

  public getMode(rig: CharacterRig): RagdollMode | null {
    const e = this.entries.find((item) => item.rig === rig);
    return e ? e.mode : null;
  }

  public getPosition(rig: CharacterRig): { x: number; y: number; z: number; yaw: number } | null {
    const e = this.entries.find((item) => item.rig === rig);
    if (!e) return null;
    const p = e.pos;
    const gx = (p[P_L_FOOT * 3] + p[P_R_FOOT * 3] + p[P_PELVIS * 3]) / 3;
    const gz = (p[P_L_FOOT * 3 + 2] + p[P_R_FOOT * 3 + 2] + p[P_PELVIS * 3 + 2]) / 3;
    const minY = Math.min(p[P_PELVIS * 3 + 1], p[P_CHEST * 3 + 1], p[P_L_FOOT * 3 + 1], p[P_R_FOOT * 3 + 1]);
    return { x: gx, y: Math.max(minY - 0.08, p[P_PELVIS * 3 + 1] - 0.55), z: gz, yaw: e.yaw };
  }

  public releaseRig(rig: CharacterRig): void {
    const idx = this.entries.findIndex((e) => e.rig === rig);
    if (idx >= 0) {
      this.entries.splice(idx, 1);
      this.resetRigPose(rig, false);
    }
  }

  public clearAll(): void {
    for (const e of this.entries) {
      this.resetRigPose(e.rig, false);
    }
    this.entries.length = 0;
  }

  private resetRigPose(rig: CharacterRig, hide = false): void {
    setCharacterEyesClosed(rig, false);
    rig.root.rotation.set(0, 0, 0);
    rig.bodyPivot.position.set(0, 0, 0);
    rig.bodyPivot.quaternion.set(0, 0, 0, 1);
    rig.torso.position.set(0, 0.92, 0);
    rig.torso.quaternion.set(0, 0, 0, 1);
    rig.head.quaternion.set(0, 0, 0, 1);
    rig.leftArm.quaternion.set(0, 0, 0, 1);
    rig.rightArm.quaternion.set(0, 0, 0, 1);
    rig.leftElbow.quaternion.set(0, 0, 0, 1);
    rig.rightElbow.quaternion.set(0, 0, 0, 1);
    rig.leftLeg.quaternion.set(0, 0, 0, 1);
    rig.rightLeg.quaternion.set(0, 0, 0, 1);
    rig.leftKnee.quaternion.set(0, 0, 0, 1);
    rig.rightKnee.quaternion.set(0, 0, 0, 1);
    rig.animState.poseInitialized = false;
    syncFbxR15Bones(rig);
    if (hide) rig.root.visible = false;
  }

  public update(
    dt: number,
    elapsed: number,
    getHeight: (x: number, z: number, currentY?: number) => number,
    waterLevel: number,
    onGroundBounce?: (x: number, y: number, z: number, inWater: boolean, intensity?: number) => void,
    movers?: RagdollMover[],
    resolveWorldCollision?: (x: number, y: number, z: number, radius: number) => { x: number; z: number }
  ): void {
    if (this.entries.length === 0) return;

    const frameDt = Math.min(0.05, Math.max(0.001, dt));
    const subSteps = 2;
    const subDt = frameDt / subSteps;

    for (let i = this.entries.length - 1; i >= 0; i--) {
      const e = this.entries[i];
      e.life += frameDt;
      e.hasBumpCooldown = Math.max(0, e.hasBumpCooldown - frameDt);

      if (e.mode === 'death' && e.life >= e.maxLife) {
        this.resetRigPose(e.rig, true);
        this.entries.splice(i, 1);
        continue;
      }

      // Knockback survival recovery: once blast slide settles, smoothly stand back up!
      if (
        e.mode === 'knockback' &&
        !e.gettingUp &&
        e.life >= e.stunDuration &&
        (e.settled || e.life >= e.stunDuration + 1.0)
      ) {
        this.beginGetUp(e, getHeight, waterLevel);
      }

      if (e.gettingUp && e.getUpStartPos && e.getUpEndPos) {
        e.getUpProgress = Math.min(1, e.getUpProgress + frameDt / 0.56);
        // Smooth ease-out curve from fallen particles back to standing particles
        const u = 1 - Math.pow(1 - e.getUpProgress, 2.4);
        for (let k = 0; k < PARTICLE_COUNT * 3; k++) {
          e.pos[k] = e.getUpStartPos[k] + (e.getUpEndPos[k] - e.getUpStartPos[k]) * u;
        }
        // Keep bone lengths intact during recovery blend
        for (let iter = 0; iter < 5; iter++) {
          this.solveConstraints(e, false);
        }
        this.applyParticlesToRig(e);

        if (e.getUpProgress >= 1) {
          const standX = e.pos[P_PELVIS * 3];
          const standZ = e.pos[P_PELVIS * 3 + 2];
          const groundY = getHeight(standX, standZ, e.pos[P_PELVIS * 3 + 1]);
          const standY =
            waterLevel > -500 && groundY < waterLevel - 0.3
              ? waterLevel + sampleWaterWaveHeight(standX, standZ, elapsed) - 1.0
              : groundY;
          const cb = e.onComplete;
          const fyaw = e.yaw;
          this.resetRigPose(e.rig, false);
          e.rig.root.position.set(standX, standY, standZ);
          e.rig.root.rotation.set(0, fyaw, 0);
          this.entries.splice(i, 1);
          cb?.(standX, standY, standZ, fyaw);
        }
        continue;
      }

      // Interactive contact physics with live movers (walking, running, bots, vehicles)
      if (movers && movers.length > 0) {
        this.applyMoverImpulses(e, movers, subDt, waterLevel, onGroundBounce);
      }

      // Verlet integration + iterative constraint solver
      let maxSpeedSq = 0;
      for (let step = 0; step < subSteps; step++) {
        maxSpeedSq = this.stepVerlet(e, subDt, elapsed, getHeight, waterLevel, step === 0 ? onGroundBounce : undefined, resolveWorldCollision);
      }
      e.settled = maxSpeedSq < 0.14 * 0.14;

      this.applyParticlesToRig(e);
    }
  }

  private beginGetUp(
    e: RagdollEntry,
    getHeight: (x: number, z: number, currentY?: number) => number,
    waterLevel: number
  ): void {
    e.gettingUp = true;
    e.getUpProgress = 0;
    setCharacterEyesClosed(e.rig, false);
    e.getUpStartPos = new Float32Array(e.pos);

    const sx = e.pos[P_PELVIS * 3];
    const sz = e.pos[P_PELVIS * 3 + 2];
    const gy = getHeight(sx, sz, e.pos[P_PELVIS * 3 + 1]);
    const baseY = waterLevel > -500 && gy < waterLevel - 0.3 ? waterLevel - 0.98 : gy;

    // Face forward in current ragdoll yaw direction
    e.rig.root.position.set(sx, baseY, sz);
    e.rig.root.rotation.set(0, e.yaw, 0);
    e.rig.bodyPivot.position.set(0, 0, 0);
    e.rig.bodyPivot.quaternion.set(0, 0, 0, 1);
    e.rig.torso.position.set(0, 0.92, 0);
    e.rig.torso.quaternion.set(0, 0, 0, 1);
    e.rig.head.quaternion.set(0, 0, 0, 1);
    e.rig.leftArm.quaternion.set(0, 0, 0, 1);
    e.rig.rightArm.quaternion.set(0, 0, 0, 1);
    e.rig.leftElbow.quaternion.set(0, 0, 0, 1);
    e.rig.rightElbow.quaternion.set(0, 0, 0, 1);
    e.rig.leftLeg.quaternion.set(0, 0, 0, 1);
    e.rig.rightLeg.quaternion.set(0, 0, 0, 1);
    e.rig.leftKnee.quaternion.set(0, 0, 0, 1);
    e.rig.rightKnee.quaternion.set(0, 0, 0, 1);
    e.rig.root.updateMatrixWorld(true);

    const target = new Float32Array(PARTICLE_COUNT * 3);
    const snap = (obj: THREE.Object3D, lx: number, ly: number, lz: number, pIdx: number) => {
      _vA.set(lx, ly, lz);
      obj.localToWorld(_vA);
      setParticle(target, pIdx, _vA.x, _vA.y, _vA.z);
    };
    snap(e.rig.bodyPivot, 0, e.pelvisLocalY, 0, P_PELVIS);
    snap(e.rig.torso, 0, 0.50, 0, P_CHEST);
    snap(e.rig.head, 0, 0.24, 0, P_HEAD);
    snap(e.rig.torso, 0, 0.28, 0.26, P_CHEST_FRONT);
    snap(e.rig.leftArm, 0, 0, 0, P_L_SHOULDER);
    snap(e.rig.leftElbow, 0, 0, 0, P_L_ELBOW);
    snap(e.rig.leftElbow, 0, -0.26, 0, P_L_HAND);
    snap(e.rig.rightArm, 0, 0, 0, P_R_SHOULDER);
    snap(e.rig.rightElbow, 0, 0, 0, P_R_ELBOW);
    snap(e.rig.rightElbow, 0, -0.26, 0, P_R_HAND);
    snap(e.rig.leftLeg, 0, 0, 0, P_L_HIP);
    snap(e.rig.leftKnee, 0, 0, 0, P_L_KNEE);
    snap(e.rig.leftKnee, 0, -0.44, 0, P_L_FOOT);
    snap(e.rig.rightLeg, 0, 0, 0, P_R_HIP);
    snap(e.rig.rightKnee, 0, 0, 0, P_R_KNEE);
    snap(e.rig.rightKnee, 0, -0.44, 0, P_R_FOOT);
    e.getUpEndPos = target;

    // Reapply fallen pose so next frame starts blending smoothly from exact fallen state
    this.applyParticlesToRig(e);
  }

  private applyMoverImpulses(
    e: RagdollEntry,
    movers: RagdollMover[],
    dt: number,
    waterLevel: number,
    onGroundBounce?: (x: number, y: number, z: number, inWater: boolean, intensity?: number) => void
  ): void {
    const pos = e.pos;
    const old = e.old;
    const radii = e.radii;
    const refDt = dt;

    for (let m = 0; m < movers.length; m++) {
      const mv = movers[m];
      if (mv.excludeRig === e.rig) continue;

      // Broadphase check around pelvis/chest
      const pcx = pos[P_PELVIS * 3];
      const pcy = pos[P_PELVIS * 3 + 1];
      const pcz = pos[P_PELVIS * 3 + 2];
      const bdx = pcx - mv.x;
      const bdz = pcz - mv.z;
      const maxReach = mv.radius + 2.15;
      if (bdx * bdx + bdz * bdz > maxReach * maxReach) continue;
      if (Math.abs(pcy - mv.y) > (mv.isVehicle ? 2.6 : 1.9)) continue;

      const mvSpeed = Math.hypot(mv.vx, mv.vz);
      let touchedAny = false;

      // Per-particle solid sphere collision so feet/knees/hands/head react individually!
      for (let i = 0; i < PARTICLE_COUNT; i++) {
        const o = i * 3;
        const px = pos[o];
        const py = pos[o + 1];
        const pz = pos[o + 2];
        const minHeight = mv.y - 0.35;
        const maxHeight = mv.y + (mv.isVehicle ? 1.85 : 1.65);
        if (py < minHeight || py > maxHeight) continue;

        const dx = px - mv.x;
        const dz = pz - mv.z;
        const hitR = mv.radius + radii[i] + (mv.isVehicle ? 0.38 : 0.14);
        const dSq = dx * dx + dz * dz;
        if (dSq >= hitR * hitR) continue;

        const d = Math.sqrt(dSq) || 0.001;
        const overlap = hitR - d;
        const nx = dx / d;
        const nz = dz / d;

        // Physically separate overlapping joint & inject momentum proportional to mover velocity!
        const sepFrac = mv.isVehicle ? 0.92 : 0.58;
        pos[o] += nx * overlap * sepFrac;
        pos[o + 2] += nz * overlap * sepFrac;

        const dirX = mvSpeed > 0.3 ? nx * 0.55 + (mv.vx / mvSpeed) * 0.45 : nx;
        const dirZ = mvSpeed > 0.3 ? nz * 0.55 + (mv.vz / mvSpeed) * 0.45 : nz;
        const dLen = Math.hypot(dirX, dirZ) || 1;
        const kick = mv.isVehicle
          ? Math.min(13.5, 3.2 + mvSpeed * 0.65)
          : Math.min(5.2, 0.9 + mvSpeed * 0.52 + overlap * 4.5);

        old[o] -= (dirX / dLen) * kick * refDt;
        old[o + 2] -= (dirZ / dLen) * kick * refDt;
        if (mv.isVehicle && mvSpeed > 2.5) {
          old[o + 1] -= Math.min(5.5, 1.8 + mvSpeed * 0.2) * refDt;
        } else if (mvSpeed > 1.2) {
          old[o + 1] -= Math.min(1.8, 0.35 + mvSpeed * 0.12) * refDt;
        }
        e.settled = false;
        touchedAny = true;
      }

      if (touchedAny && e.hasBumpCooldown <= 0 && mvSpeed > 0.7) {
        e.hasBumpCooldown = mv.isVehicle ? 0.16 : 0.32;
        if (e.inWater) {
          emitWaterRipple(pcx, pcz, mv.isVehicle ? 1.75 : 0.9);
          onGroundBounce?.(pcx, waterLevel, pcz, true, mv.isVehicle ? 1.15 : 0.45);
        } else {
          onGroundBounce?.(pcx, pcy, pcz, false, mv.isVehicle ? 1.15 : 0.4);
        }
      }
    }
  }

  private stepVerlet(
    e: RagdollEntry,
    dt: number,
    elapsed: number,
    getHeight: (x: number, z: number, currentY?: number) => number,
    waterLevel: number,
    onGroundBounce?: (x: number, y: number, z: number, inWater: boolean, intensity?: number) => void,
    resolveWorldCollision?: (x: number, y: number, z: number, radius: number) => { x: number; z: number }
  ): number {
    const pos = e.pos;
    const old = e.old;
    const radii = e.radii;
    const dtSq = dt * dt;
    const airDrag = 0.994;
    const waterDrag = 0.88;
    const g = -24.0;

    let maxSpeedSq = 0;

    // 1. Integrate every particle independently under gravity & buoyancy
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const o = i * 3;
      const x = pos[o];
      const y = pos[o + 1];
      const z = pos[o + 2];

      const vx = (x - old[o]) / dt;
      const vy = (y - old[o + 1]) / dt;
      const vz = (z - old[o + 2]) / dt;
      const spdSq = vx * vx + vy * vy + vz * vz;
      if (spdSq > maxSpeedSq) maxSpeedSq = spdSq;

      old[o] = x;
      old[o + 1] = y;
      old[o + 2] = z;

      const groundY = getHeight(x, z, y);
      const isDeepWater = waterLevel > -500 && groundY < waterLevel - 0.25;
      const submerged = isDeepWater && y < waterLevel + sampleWaterWaveHeight(x, z, elapsed);

      if (submerged) {
        if (!e.inWater) {
          e.inWater = true;
          emitWaterRipple(x, z, 1.75);
          onGroundBounce?.(x, waterLevel, z, true, 1.1);
        }
        // Chest & pelvis float near surface while feet/boots sink slightly
        const targetFloat = i <= P_CHEST_FRONT ? 26.5 : i >= P_L_KNEE ? 16.5 : 22.0;
        const netAy = g + targetFloat;
        pos[o] = x + (x - old[o]) * waterDrag + vx * dt * waterDrag;
        pos[o + 1] = y + vy * dt * waterDrag + netAy * dtSq;
        pos[o + 2] = z + vz * dt * waterDrag;
      } else {
        pos[o] = x + vx * dt * airDrag;
        pos[o + 1] = y + vy * dt * airDrag + g * dtSq;
        pos[o + 2] = z + vz * dt * airDrag;
      }
    }

    // 2. Iterative bone constraints + anatomical joint limits + ground/wall collisions
    const iterations = 11;
    for (let iter = 0; iter < iterations; iter++) {
      this.solveConstraints(e, true);

      // Terrain & obstacle collision inside solver loop prevents sinking/clipping under tension!
      for (let i = 0; i < PARTICLE_COUNT; i++) {
        const o = i * 3;
        let px = pos[o];
        let py = pos[o + 1];
        let pz = pos[o + 2];

        const groundY = getHeight(px, pz, py);
        const floorY = groundY + radii[i];
        if (py < floorY) {
          const pen = floorY - py;
          py = floorY;
          pos[o + 1] = py;

          if (iter === iterations - 1) {
            // Check impact speed along vertical for ground dust/bounce
            const impactVy = (old[o + 1] - (py - pen)) / dt;
            if (impactVy > 3.8 && e.hasBumpCooldown <= 0 && (i === P_CHEST || i === P_PELVIS || i === P_HEAD)) {
              e.hasBumpCooldown = 0.22;
              onGroundBounce?.(px, floorY, pz, false, Math.min(1.1, impactVy * 0.14));
            }
            // Genuine ground friction (stronger on boots/knees so legs anchor while collapsing!)
            const tx = px - old[o];
            const tz = pz - old[o + 2];
            const isBootOrKnee = i === P_L_FOOT || i === P_R_FOOT || i === P_L_KNEE || i === P_R_KNEE;
            const slideKeep = isBootOrKnee ? 0.14 : 0.34;
            old[o] = px - tx * slideKeep;
            old[o + 2] = pz - tz * slideKeep;
            // Small restitution on fast impact, zero bounce at rest
            const vyPrev = py - old[o + 1];
            if (vyPrev < -2.6 * dt) {
              old[o + 1] = py + vyPrev * 0.18;
            } else {
              old[o + 1] = py;
            }
          }
        }

        // Solid wall/rock/crate collision on core torso/head nodes
        if (resolveWorldCollision && iter === iterations - 1 && i <= P_CHEST_FRONT) {
          const res = resolveWorldCollision(px, py, pz, radii[i] + 0.12);
          if (res.x !== px || res.z !== pz) {
            pos[o] = res.x;
            pos[o + 2] = res.z;
          }
        }
      }
    }

    return maxSpeedSq;
  }

  private solveConstraints(e: RagdollEntry, enforceJointAngles: boolean): void {
    const pos = e.pos;
    const invMass = e.invMass;

    // Exact distance constraints (bones + rigid torso truss)
    for (let i = 0; i < e.constraints.length; i++) {
      const c = e.constraints[i];
      const oa = c.a * 3;
      const ob = c.b * 3;
      const dx = pos[ob] - pos[oa];
      const dy = pos[ob + 1] - pos[oa + 1];
      const dz = pos[ob + 2] - pos[oa + 2];
      const len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
      const wA = invMass[c.a];
      const wB = invMass[c.b];
      const wSum = wA + wB;
      if (wSum <= 0) continue;

      const diff = ((len - c.restLen) / len) * c.stiffness;
      const corr = diff / wSum;
      pos[oa] += dx * corr * wA;
      pos[oa + 1] += dy * corr * wA;
      pos[oa + 2] += dz * corr * wA;
      pos[ob] -= dx * corr * wB;
      pos[ob + 1] -= dy * corr * wB;
      pos[ob + 2] -= dz * corr * wB;
    }

    if (!enforceJointAngles) return;

    // Minimum separation constraints (anti-self-penetration)
    for (let i = 0; i < e.minConstraints.length; i++) {
      const mc = e.minConstraints[i];
      const oa = mc.a * 3;
      const ob = mc.b * 3;
      const dx = pos[ob] - pos[oa];
      const dy = pos[ob + 1] - pos[oa + 1];
      const dz = pos[ob + 2] - pos[oa + 2];
      const lenSq = dx * dx + dy * dy + dz * dz;
      if (lenSq >= mc.minLen * mc.minLen) continue;
      const len = Math.sqrt(lenSq) || 1e-5;
      const wA = invMass[mc.a];
      const wB = invMass[mc.b];
      const wSum = wA + wB;
      if (wSum <= 0) continue;
      const corr = (((len - mc.minLen) / len) * mc.stiffness) / wSum;
      pos[oa] += dx * corr * wA;
      pos[oa + 1] += dy * corr * wA;
      pos[oa + 2] += dz * corr * wA;
      pos[ob] -= dx * corr * wB;
      pos[ob + 1] -= dy * corr * wB;
      pos[ob + 2] -= dz * corr * wB;
    }

    // Anatomical knee & elbow hinge limits (computed purely from torso's current forward vector)
    // Torso center = average of pelvis & chest; forward = toward chestFront
    const tcx = (pos[P_PELVIS * 3] + pos[P_CHEST * 3]) * 0.5;
    const tcy = (pos[P_PELVIS * 3 + 1] + pos[P_CHEST * 3 + 1]) * 0.5;
    const tcz = (pos[P_PELVIS * 3 + 2] + pos[P_CHEST * 3 + 2]) * 0.5;
    _fwd.set(pos[P_CHEST_FRONT * 3] - tcx, pos[P_CHEST_FRONT * 3 + 1] - tcy, pos[P_CHEST_FRONT * 3 + 2] - tcz);
    const fLen = _fwd.length();
    if (fLen < 1e-4) return;
    _fwd.multiplyScalar(1 / fLen);

    // Prevent knees from bending backward (flamingo): knee stays at/ahead of hip-foot chord along torsoFwd
    const enforceHinge = (rootIdx: number, midIdx: number, tipIdx: number, sign: 1 | -1) => {
      const or = rootIdx * 3;
      const om = midIdx * 3;
      const ot = tipIdx * 3;
      const mx = (pos[or] + pos[ot]) * 0.5;
      const my = (pos[or + 1] + pos[ot + 1]) * 0.5;
      const mz = (pos[or + 2] + pos[ot + 2]) * 0.5;
      const bx = pos[om] - mx;
      const by = pos[om + 1] - my;
      const bz = pos[om + 2] - mz;
      const dot = (bx * _fwd.x + by * _fwd.y + bz * _fwd.z) * sign;
      // sign = +1 for knee (bends forward), -1 for elbow (bends backward behind hand-shoulder chord)
      if (dot < -0.025) {
        const push = (-0.025 - dot) * sign * 0.55;
        pos[om] += _fwd.x * push;
        pos[om + 1] += _fwd.y * push;
        pos[om + 2] += _fwd.z * push;
        pos[ot] -= _fwd.x * push * 0.45;
        pos[ot + 1] -= _fwd.y * push * 0.45;
        pos[ot + 2] -= _fwd.z * push * 0.45;
      }
    };

    enforceHinge(P_L_HIP, P_L_KNEE, P_L_FOOT, 1);
    enforceHinge(P_R_HIP, P_R_KNEE, P_R_FOOT, 1);
    enforceHinge(P_L_SHOULDER, P_L_ELBOW, P_L_HAND, -1);
    enforceHinge(P_R_SHOULDER, P_R_ELBOW, P_R_HAND, -1);
  }

  private applyParticlesToRig(e: RagdollEntry): void {
    const p = e.pos;
    const rig = e.rig;

    const getP = (idx: number, out: THREE.Vector3) => {
      const o = idx * 3;
      return out.set(p[o], p[o + 1], p[o + 2]);
    };

    // Keep root at origin so solved world coordinates drive bodyPivot & bones directly
    rig.root.position.set(0, 0, 0);
    rig.root.rotation.set(0, 0, 0);

    // 1. Torso / BodyPivot world orientation & exact pelvis position
    getP(P_PELVIS, _vA);
    getP(P_CHEST, _vB);
    _yAxis.subVectors(_vB, _vA).normalize(); // +Y (pelvis -> chest)

    getP(P_L_SHOULDER, _vB);
    getP(P_R_SHOULDER, _vC);
    _xAxis.subVectors(_vC, _vB).normalize(); // +X (left shoulder -> right shoulder)

    _zAxis.crossVectors(_xAxis, _yAxis);
    if (_zAxis.lengthSq() < 1e-6) {
      _zAxis.set(0, 0, 1);
    } else {
      _zAxis.normalize();
    }
    _xAxis.crossVectors(_yAxis, _zAxis).normalize();

    _mat4.makeBasis(_xAxis, _yAxis, _zAxis);
    _qTorso.setFromRotationMatrix(_mat4);
    _qTorsoInv.copy(_qTorso).invert();

    // Update yaw estimate for get-up / camera tracking
    e.yaw = Math.atan2(_zAxis.x, _zAxis.z);

    // Anchor bodyPivot so local (0, pelvisLocalY, 0) lands cleanly at simulated world pelvis
    _vB.set(0, e.pelvisLocalY, 0).applyQuaternion(_qTorso);
    rig.bodyPivot.position.copy(_vA).sub(_vB);
    rig.bodyPivot.quaternion.copy(_qTorso);
    rig.torso.position.set(0, e.pelvisLocalY, 0);
    rig.torso.quaternion.set(0, 0, 0, 1);

    // 2. Head
    getP(P_CHEST, _vA);
    getP(P_HEAD, _vB);
    _dirW.subVectors(_vB, _vA);
    _dirL.copy(_dirW).applyQuaternion(_qTorsoInv);
    setBoneFromLocalDir(rig.head.quaternion, _upY, _dirL);

    // 3. Left & Right Legs (hip -> knee -> foot)
    const solveLeg = (
      hipIdx: number,
      kneeIdx: number,
      footIdx: number,
      legGroup: THREE.Group,
      kneeGroup: THREE.Group
    ) => {
      getP(hipIdx, _vA);
      getP(kneeIdx, _vB);
      _dirW.subVectors(_vB, _vA);
      _dirL.copy(_dirW).applyQuaternion(_qTorsoInv);
      setBoneFromLocalDir(legGroup.quaternion, _downY, _dirL);

      _qThighW.copy(_qTorso).multiply(legGroup.quaternion);
      _qThighInv.copy(_qThighW).invert();

      getP(footIdx, _vC);
      _dirW.subVectors(_vC, _vB);
      _dirL.copy(_dirW).applyQuaternion(_qThighInv);
      setBoneFromLocalDir(kneeGroup.quaternion, _downY, _dirL);
    };

    solveLeg(P_L_HIP, P_L_KNEE, P_L_FOOT, rig.leftLeg, rig.leftKnee);
    solveLeg(P_R_HIP, P_R_KNEE, P_R_FOOT, rig.rightLeg, rig.rightKnee);

    // 4. Left & Right Arms (shoulder -> elbow -> hand)
    const solveArm = (
      shIdx: number,
      elIdx: number,
      haIdx: number,
      armGroup: THREE.Group,
      elbowGroup: THREE.Group
    ) => {
      getP(shIdx, _vA);
      getP(elIdx, _vB);
      _dirW.subVectors(_vB, _vA);
      _dirL.copy(_dirW).applyQuaternion(_qTorsoInv);
      setBoneFromLocalDir(armGroup.quaternion, _downY, _dirL);

      _qUpperW.copy(_qTorso).multiply(armGroup.quaternion);
      _qUpperInv.copy(_qUpperW).invert();

      getP(haIdx, _vC);
      _dirW.subVectors(_vC, _vB);
      _dirL.copy(_dirW).applyQuaternion(_qUpperInv);
      setBoneFromLocalDir(elbowGroup.quaternion, _downY, _dirL);
    };

    solveArm(P_L_SHOULDER, P_L_ELBOW, P_L_HAND, rig.leftArm, rig.leftElbow);
    solveArm(P_R_SHOULDER, P_R_ELBOW, P_R_HAND, rig.rightArm, rig.rightElbow);

    // Keep FBX skinned rigs (if any) synced with the solved ragdoll pose
    syncFbxR15Bones(rig);
  }
}
