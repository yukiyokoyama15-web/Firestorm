import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Coffee, Crosshair, Flashlight, Zap } from 'lucide-react';
import { animateCharacterRig, createCharacterModel, createWeaponModel } from '../game/models';

export interface GlobalUpdateOverlayProps {
  /** Real download/update progress from 0 to 100 */
  progress: number;
  /** Current status label shown beside the real progress bar */
  statusText: string;
  /** True when download/update has finished (triggers armory grab -> power on -> 3s countdown) */
  updateFinished: boolean;
  /** Optional version/build label */
  buildLabel?: string;
  /** Called when the 3-second countdown hits 0 and the match should resume */
  onComplete: () => void;
}

type ScenePhase = 'dark_walk' | 'kitchen_coffee' | 'armory_grab' | 'power_on' | 'countdown';

const _camPosTarget = new THREE.Vector3();
const _camLookTarget = new THREE.Vector3();
const _camLookCurrent = new THREE.Vector3(0, 1.35, 0);

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createConcreteFloorTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#33363c';
  ctx.fillRect(0, 0, 512, 512);
  ctx.strokeStyle = '#23262b';
  ctx.lineWidth = 4;
  for (let i = 0; i <= 512; i += 128) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }
  for (let i = 0; i < 1600; i += 1) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 38 + Math.floor(Math.random() * 28);
    ctx.fillStyle = `rgba(${v},${v},${v + 2},0.35)`;
    ctx.fillRect(x, y, 2, 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 3);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createKitchenTileTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const size = 64;
  for (let y = 0; y < 4; y += 1) {
    for (let x = 0; x < 4; x += 1) {
      ctx.fillStyle = (x + y) % 2 === 0 ? '#e7e1d6' : '#574e47';
      ctx.fillRect(x * size, y * size, size, size);
      ctx.strokeStyle = 'rgba(0,0,0,0.22)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x * size, y * size, size, size);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createHazardStripeTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#27272a';
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = '#eab308';
  for (let i = -256; i < 512; i += 48) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 22, 0);
    ctx.lineTo(i - 234, 256);
    ctx.lineTo(i - 256, 256);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = '#27272a';
  ctx.fillRect(0, 26, 256, 204);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createWallSignTexture(title: string, subtitle: string, accent: string, maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#18181b';
  ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 496, 144);
  ctx.fillStyle = accent;
  ctx.font = 'bold 54px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, 256, 82);
  ctx.fillStyle = '#e4e4e7';
  ctx.font = '600 26px sans-serif';
  ctx.fillText(subtitle, 256, 126);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createFlashlightGroup(): { group: THREE.Group; lensMat: THREE.MeshStandardMaterial } {
  const group = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.032, 0.036, 0.24, 12),
    new THREE.MeshStandardMaterial({ color: 0x27272a, metalness: 0.8, roughness: 0.3 })
  );
  body.rotation.x = Math.PI / 2;
  group.add(body);

  const grip = new THREE.Mesh(
    new THREE.CylinderGeometry(0.037, 0.037, 0.1, 12),
    new THREE.MeshStandardMaterial({ color: 0x09090b, metalness: 0.1, roughness: 0.9 })
  );
  grip.rotation.x = Math.PI / 2;
  grip.position.z = -0.02;
  group.add(grip);

  const bezel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.056, 0.036, 0.07, 14),
    new THREE.MeshStandardMaterial({ color: 0x52525b, metalness: 0.9, roughness: 0.2 })
  );
  bezel.rotation.x = Math.PI / 2;
  bezel.position.z = 0.14;
  group.add(bezel);

  const lensMat = new THREE.MeshStandardMaterial({
    color: 0xfffbeb,
    emissive: 0xfde68a,
    emissiveIntensity: 3.0,
    roughness: 0.1,
  });
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.048, 16), lensMat);
  lens.position.z = 0.176;
  group.add(lens);

  const cone = new THREE.Mesh(
    new THREE.ConeGeometry(1.15, 4.4, 24, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xfef3c7,
      transparent: true,
      opacity: 0.12,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  cone.rotation.x = -Math.PI / 2;
  cone.position.z = 2.38;
  group.add(cone);

  return { group, lensMat };
}

function createCoffeeMugGroup(): THREE.Group {
  const group = new THREE.Group();
  const profile = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.056, 0),
    new THREE.Vector2(0.062, 0.015),
    new THREE.Vector2(0.065, 0.13),
    new THREE.Vector2(0.061, 0.14),
    new THREE.Vector2(0.052, 0.14),
    new THREE.Vector2(0.052, 0.018),
    new THREE.Vector2(0, 0.018),
  ];
  const cup = new THREE.Mesh(
    new THREE.LatheGeometry(profile, 18),
    new THREE.MeshStandardMaterial({ color: 0xfafaf9, roughness: 0.25, metalness: 0.05 })
  );
  group.add(cup);

  const handle = new THREE.Mesh(
    new THREE.TorusGeometry(0.036, 0.009, 8, 16, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.3, metalness: 0.1 })
  );
  handle.rotation.z = -Math.PI / 2;
  handle.position.set(0.062, 0.075, 0);
  group.add(handle);

  const coffee = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.05, 0.01, 16),
    new THREE.MeshStandardMaterial({ color: 0x3b1f0e, roughness: 0.18, metalness: 0.15 })
  );
  coffee.position.y = 0.125;
  group.add(coffee);

  return group;
}

class UpdateAudioFX {
  private ctx: AudioContext | null = null;
  private ensure(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return null;
      this.ctx = new AudioCtor();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  playTone(freqStart: number, freqEnd: number, duration: number, type: OscillatorType, gainVal: number) {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playPowerOut() {
    this.playTone(190, 42, 0.65, 'sawtooth', 0.08);
    this.playTone(95, 28, 0.75, 'triangle', 0.1);
  }

  playClick() {
    this.playTone(980, 320, 0.055, 'square', 0.06);
  }

  playSip() {
    this.playTone(520, 760, 0.12, 'sine', 0.05);
  }

  playWeaponGrab() {
    this.playTone(260, 620, 0.09, 'square', 0.06);
    setTimeout(() => this.playTone(840, 420, 0.08, 'triangle', 0.07), 90);
  }

  playPowerOn() {
    this.playTone(140, 520, 0.45, 'sawtooth', 0.06);
    setTimeout(() => this.playTone(440, 660, 0.35, 'triangle', 0.08), 110);
    setTimeout(() => this.playTone(554.37, 880, 0.45, 'sine', 0.07), 220);
  }

  playCountdown(go = false) {
    if (go) {
      this.playTone(523.25, 1046.5, 0.28, 'triangle', 0.1);
    } else {
      this.playTone(620, 440, 0.12, 'sine', 0.08);
    }
  }

  dispose() {
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}

export const GlobalUpdateOverlay: React.FC<GlobalUpdateOverlayProps> = ({
  progress,
  statusText,
  updateFinished,
  buildLabel,
  onComplete,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const progressRef = useRef(progress);
  const updateFinishedRef = useRef(updateFinished);
  const onCompleteRef = useRef(onComplete);

  const [phase, setPhase] = useState<ScenePhase>('dark_walk');
  const [caption, setCaption] = useState('Quem está aí?! ...');
  const [countdownNum, setCountdownNum] = useState<number | null>(null);

  useEffect(() => {
    progressRef.current = Math.max(0, Math.min(100, progress));
  }, [progress]);

  useEffect(() => {
    updateFinishedRef.current = updateFinished;
  }, [updateFinished]);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const audio = new UpdateAudioFX();

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x05070c);
    scene.fog = new THREE.FogExp2(0x05070c, 0.055);

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    const camera = new THREE.PerspectiveCamera(48, width / height, 0.1, 60);
    camera.position.set(0.4, 2.2, 6.2);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.25;
    pmremGenerator.dispose();

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const floorTex = createConcreteFloorTexture(maxAniso);
    const kitchenTileTex = createKitchenTileTexture(maxAniso);
    const hazardTex = createHazardStripeTexture(maxAniso);
    const kitchenSignTex = createWallSignTexture('COZINHA', 'CAFÉ & ENERGIA', '#f97316', maxAniso);
    const armorySignTex = createWallSignTexture('ARSENAL', 'EQUIPAMENTOS', '#ef4444', maxAniso);

    // --- Lights ---
    const hemiLight = new THREE.HemisphereLight(0x8ba8d9, 0x26262a, 0.16);
    scene.add(hemiLight);

    const mainRoomKey = new THREE.DirectionalLight(0xfff1dc, 0.0);
    mainRoomKey.position.set(2.5, 7.5, 5.0);
    mainRoomKey.castShadow = !isSoftwareGl;
    mainRoomKey.shadow.mapSize.set(1024, 1024);
    mainRoomKey.shadow.camera.left = -8;
    mainRoomKey.shadow.camera.right = 8;
    mainRoomKey.shadow.camera.top = 5;
    mainRoomKey.shadow.camera.bottom = -5;
    mainRoomKey.shadow.bias = -0.0005;
    mainRoomKey.shadow.normalBias = 0.02;
    scene.add(mainRoomKey);

    const ceilingBulbLeft = new THREE.PointLight(0xffedd5, 0.0, 11);
    ceilingBulbLeft.position.set(-4.2, 3.6, -0.5);
    scene.add(ceilingBulbLeft);

    const ceilingBulbMid = new THREE.PointLight(0xe0f2fe, 0.0, 12);
    ceilingBulbMid.position.set(0, 3.7, 0.2);
    scene.add(ceilingBulbMid);

    const ceilingBulbRight = new THREE.PointLight(0xfee2e2, 0.0, 11);
    ceilingBulbRight.position.set(4.2, 3.6, -0.5);
    scene.add(ceilingBulbRight);

    const emergencyLight = new THREE.PointLight(0xef4444, 0.9, 9);
    emergencyLight.position.set(0, 3.2, -2.5);
    scene.add(emergencyLight);

    const coffeeWarmLight = new THREE.PointLight(0xfb923c, 0.0, 5.5);
    coffeeWarmLight.position.set(-4.4, 1.8, -1.35);
    scene.add(coffeeWarmLight);

    // --- Bunker Room Shell ---
    const roomGroup = new THREE.Group();
    scene.add(roomGroup);

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(16, 10),
      new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.85, metalness: 0.08 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    roomGroup.add(floor);

    const backWall = new THREE.Mesh(
      new THREE.BoxGeometry(16, 4.6, 0.3),
      new THREE.MeshStandardMaterial({ color: 0x262930, roughness: 0.9, metalness: 0.05 })
    );
    backWall.position.set(0, 2.3, -2.85);
    backWall.receiveShadow = true;
    roomGroup.add(backWall);

    const leftWall = new THREE.Mesh(
      new THREE.BoxGeometry(0.3, 4.6, 10),
      new THREE.MeshStandardMaterial({ color: 0x23252b, roughness: 0.92, metalness: 0.04 })
    );
    leftWall.position.set(-7.85, 2.3, 2);
    roomGroup.add(leftWall);

    const rightWall = new THREE.Mesh(
      new THREE.BoxGeometry(0.3, 4.6, 10),
      new THREE.MeshStandardMaterial({ color: 0x23252b, roughness: 0.92, metalness: 0.04 })
    );
    rightWall.position.set(7.85, 2.3, 2);
    roomGroup.add(rightWall);

    const ceiling = new THREE.Mesh(
      new THREE.PlaneGeometry(16, 10),
      new THREE.MeshStandardMaterial({ color: 0x181a1f, roughness: 0.95 })
    );
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.y = 4.6;
    roomGroup.add(ceiling);

    // Overhead fluorescent light fixtures
    const lampMats: THREE.MeshStandardMaterial[] = [];
    for (const lx of [-4.2, 0, 4.2]) {
      const fixture = new THREE.Group();
      const housing = new THREE.Mesh(
        new THREE.BoxGeometry(1.7, 0.12, 0.32),
        new THREE.MeshStandardMaterial({ color: 0x3f3f46, metalness: 0.75, roughness: 0.35 })
      );
      fixture.add(housing);
      const lampMat = new THREE.MeshStandardMaterial({
        color: 0xe4e4e7,
        emissive: 0xfff7ed,
        emissiveIntensity: 0.05,
        roughness: 0.2,
      });
      lampMats.push(lampMat);
      const tube = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.06, 0.18), lampMat);
      tube.position.y = -0.07;
      fixture.add(tube);
      fixture.position.set(lx, 4.45, -0.4);
      roomGroup.add(fixture);
    }

    // Center Power Breaker Panel
    const breakerGroup = new THREE.Group();
    const breakerBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 1.35, 0.26),
      new THREE.MeshStandardMaterial({ color: 0x3f3f46, metalness: 0.78, roughness: 0.38 })
    );
    breakerBox.position.y = 1.65;
    breakerGroup.add(breakerBox);
    const breakerLedMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xef4444,
      emissiveIntensity: 2.2,
      roughness: 0.2,
    });
    const breakerLed = new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 12), breakerLedMat);
    breakerLed.position.set(0, 2.02, 0.15);
    breakerGroup.add(breakerLed);
    const breakerLever = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.08, 0.16),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.2, roughness: 0.5 })
    );
    breakerLever.position.set(0, 1.62, 0.16);
    breakerGroup.add(breakerLever);
    breakerGroup.position.set(0, 0, -2.6);
    roomGroup.add(breakerGroup);

    // --- Kitchen Zone (Left: x = -4.2) ---
    const kitchenGroup = new THREE.Group();
    kitchenGroup.position.set(-4.2, 0, 0);
    roomGroup.add(kitchenGroup);

    const kFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(4.8, 4.2),
      new THREE.MeshStandardMaterial({
        map: kitchenTileTex,
        roughness: 0.4,
        metalness: 0.08,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    kFloor.rotation.x = -Math.PI / 2;
    kFloor.position.set(0, 0.02, -0.7);
    kFloor.receiveShadow = true;
    kitchenGroup.add(kFloor);

    const kSign = new THREE.Mesh(
      new THREE.PlaneGeometry(2.3, 0.72),
      new THREE.MeshStandardMaterial({ map: kitchenSignTex, roughness: 0.4, metalness: 0.2 })
    );
    kSign.position.set(0, 3.05, -2.68);
    kitchenGroup.add(kSign);

    const counterBase = new THREE.Mesh(
      new THREE.BoxGeometry(3.4, 0.96, 1.05),
      new THREE.MeshStandardMaterial({ color: 0x5c3d2e, roughness: 0.72, metalness: 0.04 })
    );
    counterBase.position.set(0, 0.48, -2.05);
    counterBase.castShadow = !isSoftwareGl;
    counterBase.receiveShadow = true;
    kitchenGroup.add(counterBase);

    const counterTop = new THREE.Mesh(
      new THREE.BoxGeometry(3.55, 0.08, 1.18),
      new THREE.MeshStandardMaterial({ color: 0xe7e5e4, roughness: 0.28, metalness: 0.12 })
    );
    counterTop.position.set(0, 1.0, -2.05);
    kitchenGroup.add(counterTop);

    // Espresso Coffee Machine (multi-part composite)
    const coffeeMachine = new THREE.Group();
    const cmBase = new THREE.Mesh(
      new THREE.BoxGeometry(0.58, 0.12, 0.46),
      new THREE.MeshStandardMaterial({ color: 0x18181b, metalness: 0.7, roughness: 0.35 })
    );
    cmBase.position.y = 0.06;
    coffeeMachine.add(cmBase);
    const cmTower = new THREE.Mesh(
      new THREE.BoxGeometry(0.54, 0.48, 0.32),
      new THREE.MeshStandardMaterial({ color: 0xb91c1c, metalness: 0.65, roughness: 0.26 })
    );
    cmTower.position.set(0, 0.36, -0.07);
    coffeeMachine.add(cmTower);
    const cmHead = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.16, 0.26),
      new THREE.MeshStandardMaterial({ color: 0xa1a1aa, metalness: 0.92, roughness: 0.2 })
    );
    cmHead.position.set(0, 0.52, 0.14);
    coffeeMachine.add(cmHead);
    const cmLed = new THREE.Mesh(
      new THREE.SphereGeometry(0.028, 10, 10),
      new THREE.MeshStandardMaterial({ color: 0xfb923c, emissive: 0xf97316, emissiveIntensity: 3.0 })
    );
    cmLed.position.set(0.16, 0.52, 0.28);
    coffeeMachine.add(cmLed);
    coffeeMachine.position.set(-0.45, 1.04, -2.02);
    kitchenGroup.add(coffeeMachine);

    // Upper cabinet
    const cabinet = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 0.85, 0.52),
      new THREE.MeshStandardMaterial({ color: 0x44403c, roughness: 0.68, metalness: 0.1 })
    );
    cabinet.position.set(0.35, 2.25, -2.4);
    kitchenGroup.add(cabinet);

    // Counter mug (hidden when Kael picks it up)
    const counterMug = createCoffeeMugGroup();
    counterMug.position.set(0.38, 1.04, -1.85);
    kitchenGroup.add(counterMug);

    // --- Armory Zone (Right: x = +4.2) ---
    const armoryGroup = new THREE.Group();
    armoryGroup.position.set(4.2, 0, 0);
    roomGroup.add(armoryGroup);

    const aFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(4.8, 4.2),
      new THREE.MeshStandardMaterial({
        map: hazardTex,
        roughness: 0.55,
        metalness: 0.15,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    aFloor.rotation.x = -Math.PI / 2;
    aFloor.position.set(0, 0.02, -0.7);
    aFloor.receiveShadow = true;
    armoryGroup.add(aFloor);

    const aSign = new THREE.Mesh(
      new THREE.PlaneGeometry(2.3, 0.72),
      new THREE.MeshStandardMaterial({ map: armorySignTex, roughness: 0.4, metalness: 0.2 })
    );
    aSign.position.set(0, 3.05, -2.68);
    armoryGroup.add(aSign);

    // Steel Weapon Rack
    const rackGroup = new THREE.Group();
    const rackBack = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 1.85, 0.12),
      new THREE.MeshStandardMaterial({ color: 0x27272a, metalness: 0.85, roughness: 0.35 })
    );
    rackBack.position.set(0, 1.35, -2.55);
    rackGroup.add(rackBack);
    for (const px of [-1.52, 1.52]) {
      const post = new THREE.Mesh(
        new THREE.BoxGeometry(0.1, 2.1, 0.24),
        new THREE.MeshStandardMaterial({ color: 0x52525b, metalness: 0.9, roughness: 0.25 })
      );
      post.position.set(px, 1.05, -2.48);
      rackGroup.add(post);
    }
    const rackShelf = new THREE.Mesh(
      new THREE.BoxGeometry(3.1, 0.08, 0.48),
      new THREE.MeshStandardMaterial({ color: 0x3f3f46, metalness: 0.85, roughness: 0.32 })
    );
    rackShelf.position.set(0, 0.92, -2.35);
    rackGroup.add(rackShelf);
    armoryGroup.add(rackGroup);

    // 3 mounted weapons on the rack (middle one gets grabbed by Kael!)
    const rackRifleLeft = createWeaponModel('ak47', 'gold');
    rackRifleLeft.position.set(-0.95, 1.58, -2.38);
    rackRifleLeft.rotation.y = Math.PI / 2;
    armoryGroup.add(rackRifleLeft);

    const rackRifleHero = createWeaponModel('m4a1', 'crimson');
    rackRifleHero.position.set(0, 1.58, -2.38);
    rackRifleHero.rotation.y = Math.PI / 2;
    armoryGroup.add(rackRifleHero);

    const rackRifleRight = createWeaponModel('awm', 'cyberpunk');
    rackRifleRight.position.set(0.95, 1.58, -2.38);
    rackRifleRight.rotation.y = Math.PI / 2;
    armoryGroup.add(rackRifleRight);

    // Ammo crates flush on floor
    for (const [cx, cz, ry] of [
      [-1.35, -1.6, 0.14],
      [1.35, -1.65, -0.2],
      [1.1, -1.05, 0.38],
    ]) {
      const crate = new THREE.Mesh(
        new THREE.BoxGeometry(0.75, 0.46, 0.52),
        new THREE.MeshStandardMaterial({ color: 0x3f4f2f, roughness: 0.78, metalness: 0.15 })
      );
      crate.position.set(cx, 0.23, cz);
      crate.rotation.y = ry;
      armoryGroup.add(crate);
    }

    // --- Kael Character Rig ---
    const kael = createCharacterModel('kael');
    kael.root.position.set(0, 0, 1.2);
    kael.root.rotation.y = Math.PI * 0.1;
    scene.add(kael.root);

    // Flashlight + real SpotLight attached to Kael's right hand mount
    const flashlight = createFlashlightGroup();
    flashlight.group.position.set(0, -0.02, 0.12);
    kael.weaponMount.add(flashlight.group);

    const spotLight = new THREE.SpotLight(0xfff4c2, 16, 15, Math.PI / 5.2, 0.55, 1.1);
    spotLight.position.set(0, 0, 0.15);
    const spotTarget = new THREE.Object3D();
    spotTarget.position.set(0, -0.1, 6.0);
    flashlight.group.add(spotLight);
    flashlight.group.add(spotTarget);
    spotLight.target = spotTarget;

    // Coffee mug held by Kael in kitchen phase
    const handMug = createCoffeeMugGroup();
    handMug.position.set(0.02, -0.06, 0.1);
    handMug.rotation.x = Math.PI / 2;
    handMug.visible = false;
    kael.weaponMount.add(handMug);

    // Hero rifle grabbed by Kael in armory phase
    const handRifle = createWeaponModel('m4a1', 'crimson');
    handRifle.visible = false;
    kael.weaponMount.add(handRifle);

    // Rising coffee steam particles
    const steamGroup = new THREE.Group();
    const steamMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
    });
    const steamPuffs: Array<{ mesh: THREE.Mesh; offset: number }> = [];
    for (let i = 0; i < 6; i += 1) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), steamMat.clone());
      steamGroup.add(puff);
      steamPuffs.push({ mesh: puff, offset: i / 6 });
    }
    scene.add(steamGroup);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // --- State Machine ---
    let disposed = false;
    let frameId = 0;
    let lastTs = performance.now();
    let elapsed = 0;
    let phaseTime = 0;
    let currentPhase: ScenePhase = 'dark_walk';
    let lastSipTime = 0;
    let lastCountdownInt = -1;
    let finishedSent = false;

    const enterPhase = (next: ScenePhase) => {
      currentPhase = next;
      phaseTime = 0;
      setPhase(next);
      if (next === 'dark_walk') {
        audio.playPowerOut();
        setTimeout(() => audio.playClick(), 320);
        setCaption('Quem está aí?! Espera... acabou a energia porque está atualizando!');
      } else if (next === 'kitchen_coffee') {
        setCaption('Vou entrar na cozinha e tomar um café enquanto atualiza...');
      } else if (next === 'armory_grab') {
        audio.playClick();
        setCaption('Atualização pronta! Bora pro arsenal pegar minha arma!');
      } else if (next === 'power_on') {
        audio.playWeaponGrab();
        setTimeout(() => audio.playPowerOn(), 260);
        setCaption('DE VOLTA PRA BATALHA UUUUUU!');
      } else if (next === 'countdown') {
        setCaption('Voltando exatamente de onde você parou!');
      }
    };

    enterPhase('dark_walk');

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function updateScene(dt: number) {
      elapsed += dt;
      phaseTime += dt;

      let powerLevel = 0; // 0 = blackout, 1 = full bright power on
      let speed = 0;
      let hasWeaponPose = false;

      if (currentPhase === 'dark_walk') {
        flashlight.group.visible = true;
        handMug.visible = false;
        counterMug.visible = true;
        handRifle.visible = false;
        rackRifleHero.visible = true;
        spotLight.intensity = 18;
        emergencyLight.intensity = 0.75 + Math.sin(elapsed * 5.0) * 0.25;
        coffeeWarmLight.intensity = 0.35;

        const walkT = Math.min(1, phaseTime / 3.8);
        const sweep = Math.sin(elapsed * 2.2) * 0.75;
        kael.root.position.set(
          THREE.MathUtils.lerp(0.6, -1.6, walkT),
          0,
          THREE.MathUtils.lerp(1.4, -0.35, walkT)
        );
        kael.root.rotation.y = THREE.MathUtils.lerp(0.15, -Math.PI * 0.45, walkT) + sweep * 0.45;
        speed = walkT < 1 ? 2.5 : 0.3;

        _camPosTarget.set(0.9, 2.05, 5.2);
        _camLookTarget.set(kael.root.position.x, 1.32, kael.root.position.z - 0.3);

        if (phaseTime >= 3.8) {
          enterPhase('kitchen_coffee');
        }
      } else if (currentPhase === 'kitchen_coffee') {
        const walkToCounter = Math.min(1, phaseTime / 2.2);
        kael.root.position.set(
          THREE.MathUtils.lerp(-1.6, -3.75, walkToCounter),
          0,
          THREE.MathUtils.lerp(-0.35, -1.05, walkToCounter)
        );
        kael.root.rotation.y =
          walkToCounter < 1
            ? THREE.MathUtils.lerp(-Math.PI * 0.45, Math.PI * 0.92, walkToCounter)
            : THREE.MathUtils.damp(kael.root.rotation.y, 0.25, 3, dt);

        speed = walkToCounter < 0.98 ? 2.8 : 0;
        const holdingMug = walkToCounter >= 0.85;
        flashlight.group.visible = !holdingMug;
        spotLight.intensity = holdingMug ? 0 : 14;
        handMug.visible = holdingMug;
        counterMug.visible = !holdingMug;
        coffeeWarmLight.intensity = 2.6 + Math.sin(elapsed * 3.0) * 0.2;
        emergencyLight.intensity = 0.55;

        if (holdingMug && elapsed - lastSipTime > 2.4) {
          lastSipTime = elapsed;
          audio.playSip();
        }

        _camPosTarget.set(-2.3, 1.95, 2.95);
        _camLookTarget.set(-3.9, 1.32, -1.35);

        if (updateFinishedRef.current && progressRef.current >= 100 && phaseTime >= 2.8) {
          enterPhase('armory_grab');
        }
      } else if (currentPhase === 'armory_grab') {
        const runT = Math.min(1, phaseTime / 2.4);
        flashlight.group.visible = false;
        spotLight.intensity = 0;
        handMug.visible = false;
        counterMug.visible = true;
        coffeeWarmLight.intensity = 1.2;

        kael.root.position.set(
          THREE.MathUtils.lerp(-3.75, 4.15, runT),
          0,
          THREE.MathUtils.lerp(-1.05, -1.35, runT)
        );
        kael.root.rotation.y =
          runT < 0.92
            ? Math.PI * 0.5
            : THREE.MathUtils.damp(kael.root.rotation.y, Math.PI, 8, dt);
        speed = runT < 0.98 ? 4.8 : 0;

        const grabbed = phaseTime >= 2.25;
        handRifle.visible = grabbed;
        rackRifleHero.visible = !grabbed;
        hasWeaponPose = grabbed;

        _camPosTarget.set(THREE.MathUtils.lerp(-1.2, 2.7, runT), 2.1, 3.6);
        _camLookTarget.set(kael.root.position.x, 1.35, -1.6);

        if (phaseTime >= 2.75) {
          enterPhase('power_on');
        }
      } else if (currentPhase === 'power_on') {
        handRifle.visible = true;
        rackRifleHero.visible = false;
        flashlight.group.visible = false;
        handMug.visible = false;
        counterMug.visible = true;
        hasWeaponPose = true;

        // Realistic fluorescent power-back-on flicker then full brightness!
        if (phaseTime < 0.25) powerLevel = 0.2;
        else if (phaseTime < 0.36) powerLevel = 0.85;
        else if (phaseTime < 0.48) powerLevel = 0.12;
        else if (phaseTime < 0.62) powerLevel = 1.0;
        else powerLevel = 1.0;

        const turnT = Math.min(1, phaseTime / 0.65);
        kael.root.position.set(
          THREE.MathUtils.lerp(4.15, 0.35, Math.min(1, phaseTime / 1.15)),
          0,
          THREE.MathUtils.lerp(-1.35, 0.35, Math.min(1, phaseTime / 1.15))
        );
        kael.root.rotation.y = THREE.MathUtils.lerp(Math.PI, 0.1, turnT);
        speed = phaseTime < 1.0 ? 3.5 : 0;
        emergencyLight.intensity = 0.1;
        coffeeWarmLight.intensity = 1.4;

        _camPosTarget.set(0.55, 1.75, 4.15);
        _camLookTarget.set(kael.root.position.x, 1.38, kael.root.position.z);

        if (phaseTime >= 2.55) {
          enterPhase('countdown');
        }
      } else if (currentPhase === 'countdown') {
        powerLevel = 1.0;
        handRifle.visible = true;
        rackRifleHero.visible = false;
        hasWeaponPose = true;
        kael.root.position.set(0.35, 0, 0.35);
        kael.root.rotation.y = Math.sin(elapsed * 2.0) * 0.08;
        _camPosTarget.set(0.45, 1.7, 3.8);
        _camLookTarget.set(0.35, 1.42, 0.25);

        const remaining = Math.ceil(3.0 - phaseTime);
        if (remaining > 0 && remaining !== lastCountdownInt) {
          lastCountdownInt = remaining;
          setCountdownNum(remaining);
          audio.playCountdown(false);
        } else if (remaining <= 0 && lastCountdownInt !== 0) {
          lastCountdownInt = 0;
          setCountdownNum(0);
          audio.playCountdown(true);
        }

        if (phaseTime >= 3.45 && !finishedSent) {
          finishedSent = true;
          onCompleteRef.current();
        }
      }

      // Apply lighting response to powerLevel
      mainRoomKey.intensity = THREE.MathUtils.damp(mainRoomKey.intensity, powerLevel * 2.35, 9, dt);
      hemiLight.intensity = THREE.MathUtils.damp(hemiLight.intensity, 0.16 + powerLevel * 0.95, 9, dt);
      ceilingBulbLeft.intensity = powerLevel * 5.0;
      ceilingBulbMid.intensity = powerLevel * 6.0;
      ceilingBulbRight.intensity = powerLevel * 5.0;
      scene.environmentIntensity = 0.2 + powerLevel * 0.65;
      const bgHex = powerLevel > 0.5 ? 0x161c28 : 0x05070c;
      (scene.background as THREE.Color).lerp(new THREE.Color(bgHex), Math.min(1, dt * 8));
      (scene.fog as THREE.FogExp2).color.copy(scene.background as THREE.Color);
      for (const m of lampMats) {
        m.emissiveIntensity = 0.05 + powerLevel * 2.4;
      }
      if (powerLevel > 0.6) {
        breakerLedMat.color.setHex(0x22c55e);
        breakerLedMat.emissive.setHex(0x22c55e);
        breakerLever.position.y = 1.72;
      } else {
        breakerLedMat.color.setHex(0xef4444);
        breakerLedMat.emissive.setHex(0xef4444);
        breakerLever.position.y = 1.54;
      }

      // Animate Kael
      animateCharacterRig(kael, elapsed, speed, {
        hasWeapon: hasWeaponPose,
        aiming: currentPhase === 'power_on' || currentPhase === 'countdown',
        headLookYaw:
          currentPhase === 'dark_walk' ? Math.sin(elapsed * 2.6) * 0.45 : 0,
      });

      // Custom arm poses for flashlight sweep, coffee sipping, and heroic rifle raise
      if (currentPhase === 'dark_walk') {
        kael.rightArm.rotation.x = -1.15;
        kael.rightArm.rotation.z = Math.sin(elapsed * 2.2) * 0.35;
        kael.rightElbow.rotation.x = -0.35;
      } else if (currentPhase === 'kitchen_coffee' && handMug.visible) {
        const sipWave = Math.pow(Math.max(0, Math.sin(elapsed * 1.4)), 4);
        kael.rightArm.rotation.x = -0.85 - sipWave * 0.62;
        kael.rightElbow.rotation.x = -0.95 - sipWave * 0.35;
        kael.head.rotation.x = -sipWave * 0.22;
      } else if (currentPhase === 'power_on' && phaseTime > 0.55) {
        const pump = Math.sin(elapsed * 8.0) * 0.12;
        kael.rightArm.rotation.x = -1.6 + pump;
        kael.leftArm.rotation.x = -1.25 - pump;
      }

      // Rising coffee steam puffs above whichever mug is visible
      const steamOrigin = handMug.visible
        ? handMug.getWorldPosition(_vec3Steam)
        : counterMug.getWorldPosition(_vec3Steam);
      steamGroup.visible = currentPhase === 'kitchen_coffee' || currentPhase === 'dark_walk';
      for (const puff of steamPuffs) {
        const cyc = (elapsed * 0.55 + puff.offset) % 1;
        puff.mesh.position.set(
          steamOrigin.x + Math.sin(elapsed * 2 + puff.offset * 10) * 0.045,
          steamOrigin.y + 0.14 + cyc * 0.42,
          steamOrigin.z + Math.cos(elapsed * 1.7 + puff.offset * 8) * 0.04
        );
        const s = 0.7 + cyc * 1.4;
        puff.mesh.scale.setScalar(s);
        (puff.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - cyc) * 0.38;
      }

      // Smooth damped camera tracking
      camera.position.x = THREE.MathUtils.damp(camera.position.x, _camPosTarget.x, 4.2, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, _camPosTarget.y, 4.2, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, _camPosTarget.z, 4.2, dt);
      _camLookCurrent.x = THREE.MathUtils.damp(_camLookCurrent.x, _camLookTarget.x, 5.0, dt);
      _camLookCurrent.y = THREE.MathUtils.damp(_camLookCurrent.y, _camLookTarget.y, 5.0, dt);
      _camLookCurrent.z = THREE.MathUtils.damp(_camLookCurrent.z, _camLookTarget.z, 5.0, dt);
      camera.lookAt(_camLookCurrent);
    }

    const _vec3Steam = new THREE.Vector3();

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      updateScene(dt);
      renderer.render(scene, camera);
      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };

    const handleResize = () => {
      if (!container || disposed) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);
    frameId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      window.removeEventListener('resize', handleResize);
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).geometry) {
          (obj as THREE.Mesh).geometry.dispose();
        }
        const mat = (obj as THREE.Mesh).material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else if (mat) mat.dispose();
      });
      floorTex.dispose();
      kitchenTileTex.dispose();
      hazardTex.dispose();
      kitchenSignTex.dispose();
      armorySignTex.dispose();
      envTarget.dispose();
      roomEnv.dispose();
      renderer.dispose();
      audio.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  const clampedProgress = Math.max(0, Math.min(100, Math.round(progress)));
  const PhaseIcon =
    phase === 'dark_walk'
      ? Flashlight
      : phase === 'kitchen_coffee'
      ? Coffee
      : phase === 'armory_grab'
      ? Crosshair
      : Zap;

  return (
    <div className="fixed inset-0 z-[90] overflow-hidden bg-zinc-950 select-none">
      {/* Isolated 3D WebGL Canvas */}
      <div ref={mountRef} className="absolute inset-0 h-full w-full" />

      {/* Minimal Top Badge */}
      <div className="pointer-events-none absolute top-4 left-1/2 -translate-x-1/2 flex items-center gap-2 rounded-xl border border-amber-500/40 bg-zinc-950/88 px-4 py-2 shadow-2xl">
        <PhaseIcon className="h-4 w-4 text-amber-400" />
        <span className="font-display text-xs sm:text-sm font-black tracking-widest text-amber-300 uppercase">
          ATUALIZAÇÃO GLOBAL
        </span>
        {buildLabel && (
          <span className="font-mono-num text-[11px] text-zinc-400">
            {buildLabel}
          </span>
        )}
      </div>

      {/* Big 3-Second Resume Countdown */}
      {phase === 'countdown' && countdownNum !== null && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="text-center">
            <div className="font-display text-8xl sm:text-9xl font-black italic text-amber-400 drop-shadow-[0_8px_28px_rgba(0,0,0,0.95)]">
              {countdownNum > 0 ? countdownNum : 'VAI!'}
            </div>
            <div className="mt-2 rounded-lg bg-zinc-950/88 px-4 py-1.5 font-display text-xs sm:text-sm font-bold tracking-widest text-white uppercase">
              RETOMANDO A PARTIDA...
            </div>
          </div>
        </div>
      )}

      {/* Compact Bottom Dock: Kael Dialogue + REAL Progress Bar */}
      <div className="pointer-events-none absolute bottom-5 left-1/2 w-[min(680px,92vw)] -translate-x-1/2 rounded-2xl border border-zinc-700/90 bg-zinc-950/92 p-4 shadow-2xl space-y-2.5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="font-display text-[11px] font-black tracking-widest text-red-400 uppercase">
              KAEL
            </div>
            <p className="text-sm sm:text-base font-bold text-white">“{caption}”</p>
          </div>
          <div className="font-mono-num text-lg sm:text-xl font-black text-amber-400 shrink-0">
            {clampedProgress}%
          </div>
        </div>

        <div className="h-3 w-full overflow-hidden rounded-full bg-zinc-800 border border-zinc-700">
          <div
            className="h-full rounded-full bg-gradient-to-r from-orange-500 via-amber-400 to-emerald-400 transition-all duration-200"
            style={{ width: `${clampedProgress}%` }}
          />
        </div>

        <div className="flex items-center justify-between text-[11px] text-zinc-400">
          <span>{statusText}</span>
          <span>
            {phase === 'dark_walk'
              ? 'Energia caiu'
              : phase === 'kitchen_coffee'
              ? 'Hora do café'
              : phase === 'armory_grab'
              ? 'Indo ao arsenal'
              : phase === 'power_on'
              ? 'Energia restabelecida!'
              : 'Retomando posições'}
          </span>
        </div>
      </div>
    </div>
  );
};
