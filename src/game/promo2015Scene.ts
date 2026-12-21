import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  animateCharacterRig,
  CharacterRig,
  createCharacterModel,
  createGlooWallModel,
  createLootChestModel,
  createWeaponModel,
  LootChestModelData,
} from './models';
import { createGlooHexTexture } from './textures';

export interface Promo2015Telemetry {
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  isMuted: boolean;
  actIndex: 1 | 2 | 3 | 4;
  actTitle: string;
  speaker: 'kael' | 'friend' | 'narrator' | null;
  dialogueText: string;
  recordingState: 'idle' | 'recording' | 'ready' | 'unsupported';
  recordingProgress: number; // 0..100
  videoBlobUrl: string | null;
  videoMimeType: string;
  pendingDownload: boolean;
}

interface DialogueCue {
  id: string;
  start: number;
  end: number;
  speaker: 'kael' | 'friend' | 'narrator';
  speakerLabel: string;
  text: string;
  ttsText: string;
  pitch: number;
  rate: number;
}

interface TracerShot {
  mesh: THREE.Mesh;
  startX: number;
  startY: number;
  startZ: number;
  endX: number;
  endY: number;
  endZ: number;
  triggerTime: number;
  duration: number;
}

const DURATION = 19.5;
const VIDEO_W = 1280;
const VIDEO_H = 720;

const DIALOGUE_CUES: DialogueCue[] = [
  {
    id: 'kael_ask_game',
    start: 1.55,
    end: 3.55,
    speaker: 'kael',
    speakerLabel: 'Kael (de vermelho)',
    text: 'Ei, o que você tá jogando?',
    ttsText: 'Ei, o que você tá jogando?',
    pitch: 1.06,
    rate: 1.05,
  },
  {
    id: 'friend_answer',
    start: 3.65,
    end: 5.35,
    speaker: 'friend',
    speakerLabel: 'Carinha no PC',
    text: 'Jogando Firestorm, uai!',
    ttsText: 'Jogando Firestorm, uai!',
    pitch: 0.86,
    rate: 1.02,
  },
  {
    id: 'kael_ask_join',
    start: 5.45,
    end: 6.95,
    speaker: 'kael',
    speakerLabel: 'Kael (de vermelho)',
    text: 'Posso jogar também?',
    ttsText: 'Posso jogar também?',
    pitch: 1.12,
    rate: 1.06,
  },
  {
    id: 'friend_yes',
    start: 7.05,
    end: 8.25,
    speaker: 'friend',
    speakerLabel: 'Carinha no PC',
    text: 'Pode!',
    ttsText: 'Pode!',
    pitch: 0.88,
    rate: 1.0,
  },
  {
    id: 'outro_cta',
    start: 16.35,
    end: 19.3,
    speaker: 'narrator',
    speakerLabel: 'FIRESTORM ROYALE',
    text: 'Firestorm! Jogue agora via navegador!',
    ttsText: 'Firestorm! Jogue agora via navegador!',
    pitch: 0.78,
    rate: 0.96,
  },
];

// Reusable math objects (Zero-GC in animation loop)
const _camPos = new THREE.Vector3();
const _camLook = new THREE.Vector3();
const _tmpV1 = new THREE.Vector3();
const _tmpV2 = new THREE.Vector3();
const _tmpV3 = new THREE.Vector3();
const _upAxis = new THREE.Vector3(0, 1, 0);

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeInOutCubic(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function easeOutBack(t: number): number {
  const x = clamp01(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

export class Promo2015Theater {
  private container: HTMLElement;
  private onTelemetry: (t: Promo2015Telemetry) => void;

  private compositorCanvas: HTMLCanvasElement;
  private ctx2d: CanvasRenderingContext2D;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private envTexture: THREE.Texture | null = null;

  // Scene groups
  private roomGroup: THREE.Group;
  private arenaGroup: THREE.Group;
  private finaleGroup: THREE.Group;

  // Room animated refs
  private gamerRig!: CharacterRig;
  private kaelRoomRig!: CharacterRig;
  private gamingChairGroup!: THREE.Group;
  private rgbFans: THREE.Group[] = [];
  private monitorScreenCanvas: HTMLCanvasElement;
  private monitorScreenCtx: CanvasRenderingContext2D;
  private monitorScreenTex!: THREE.CanvasTexture;
  private monitorLight!: THREE.PointLight;
  private pcCaseLight!: THREE.PointLight;

  // Arena animated refs
  private kaelArenaRig!: CharacterRig;
  private allyArenaRig!: CharacterRig;
  private enemy1Rig!: CharacterRig;
  private enemy2Rig!: CharacterRig;
  private enemy1Chest!: LootChestModelData;
  private enemy2Chest!: LootChestModelData;
  private bgChest!: LootChestModelData;
  private glooWall1!: THREE.Group;
  private glooWall2!: THREE.Group;
  private tracers: TracerShot[] = [];
  private impactFlash!: THREE.Mesh;
  private explosionSphere!: THREE.Mesh;
  private emberPoints!: THREE.Points;
  private emberPositions!: Float32Array;

  // Audio + TTS + Recording
  private audioCtx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private mediaAudioDest: MediaStreamAudioDestinationNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private mediaRecorder: MediaRecorder | null = null;
  private recordedChunks: Blob[] = [];
  private videoBlobUrl: string | null = null;
  private videoMimeType = 'video/webm';
  private recordingState: Promo2015Telemetry['recordingState'] = 'idle';
  private recordingProgress = 0;
  private pendingDownload = false;

  // Playback state
  private currentTime = 0;
  private isPlaying = false;
  private isMuted = false;
  private disposed = false;
  private frameId = 0;
  private lastTickMs = 0;
  private lastMusicBeat = -1;
  private triggeredDialogueIds = new Set<string>();
  private triggeredSfxIds = new Set<string>();
  private lastTelemetryEmit = 0;

  // Disposables registry
  private disposables: Array<{ dispose: () => void }> = [];

  constructor(container: HTMLElement, onTelemetry: (t: Promo2015Telemetry) => void) {
    this.container = container;
    this.onTelemetry = onTelemetry;

    // 1. Compositor 2D Canvas (visible to user AND source for MediaRecorder captureStream)
    this.compositorCanvas = document.createElement('canvas');
    this.compositorCanvas.width = VIDEO_W;
    this.compositorCanvas.height = VIDEO_H;
    this.compositorCanvas.className = 'w-full h-full object-contain bg-black rounded-xl';
    this.container.innerHTML = '';
    this.container.appendChild(this.compositorCanvas);
    const ctx2d = this.compositorCanvas.getContext('2d');
    if (!ctx2d) {
      throw new Error('Canvas 2D indisponível');
    }
    this.ctx2d = ctx2d;

    // Dynamic monitor screen canvas
    this.monitorScreenCanvas = document.createElement('canvas');
    this.monitorScreenCanvas.width = 512;
    this.monitorScreenCanvas.height = 288;
    this.monitorScreenCtx = this.monitorScreenCanvas.getContext('2d')!;

    // 2. Detect Software WebGL & Mobile devices (avoids second heavy WebGL context crash on mobile)
    const isMobileDevice =
      typeof window !== 'undefined' &&
      (window.matchMedia?.('(pointer: coarse)').matches ||
        window.innerWidth <= 900 ||
        /Android|iPhone|iPad|iPod/i.test(navigator.userAgent));

    this.isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    // 3. Offscreen WebGLRenderer (lighter settings on mobile so dual WebGL contexts succeed)
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && !isMobileDevice,
      powerPreference: isMobileDevice ? 'default' : 'high-performance',
      preserveDrawingBuffer: true,
    });
    this.renderer.setSize(VIDEO_W, VIDEO_H, false);
    this.renderer.setPixelRatio(isMobileDevice ? 0.6 : 1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && !isMobileDevice;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    // 4. Scene, Environment & Camera
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b0e17);
    this.scene.fog = new THREE.FogExp2(0x0b0e17, 0.018);

    if (!isMobileDevice) {
      try {
        const pmrem = new THREE.PMREMGenerator(this.renderer);
        this.envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
        this.scene.environment = this.envTexture;
        pmrem.dispose();
      } catch {
        this.envTexture = null;
      }
    } else {
      this.envTexture = null;
    }

    this.camera = new THREE.PerspectiveCamera(50, VIDEO_W / VIDEO_H, 0.05, 180);

    this.roomGroup = new THREE.Group();
    this.arenaGroup = new THREE.Group();
    this.finaleGroup = new THREE.Group();
    this.scene.add(this.roomGroup, this.arenaGroup, this.finaleGroup);

    this.buildLighting();
    this.buildGamerRoom();
    this.buildFirestormArena();
    this.buildFinaleEmbers();

    // Pre-warm shaders when hardware GPU
    if (!this.isSoftwareGl) {
      try {
        this.renderer.compile(this.scene, this.camera);
      } catch {
        // ignore shader pre-warm issues
      }
    }

    // Render initial frame cleanly & start loop
    this.renderAtTime(0);
    this.emitTelemetry(true);
    this.startLoop();
  }

  private buildLighting() {
    const hemi = new THREE.HemisphereLight(0xbae6fd, 0x1e1b2e, 0.85);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff1dc, 1.55);
    key.position.set(5, 9, 6);
    if (!this.isSoftwareGl) {
      key.castShadow = true;
      key.shadow.mapSize.set(1024, 1024);
      key.shadow.camera.left = -10;
      key.shadow.camera.right = 10;
      key.shadow.camera.top = 10;
      key.shadow.camera.bottom = -10;
      key.shadow.bias = -0.0005;
      key.shadow.normalBias = 0.02;
    }
    this.scene.add(key);

    const rim = new THREE.DirectionalLight(0xf97316, 0.65);
    rim.position.set(-6, 4, -5);
    this.scene.add(rim);
  }

  private buildGamerRoom() {
    // Floor + Dark Gamer Rug
    const floorMat = new THREE.MeshStandardMaterial({ color: 0x18181f, roughness: 0.78, metalness: 0.1 });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 12), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.roomGroup.add(floor);

    const rug = new THREE.Mesh(
      new THREE.BoxGeometry(3.4, 0.02, 2.6),
      new THREE.MeshStandardMaterial({ color: 0x272038, roughness: 0.92, metalness: 0.02 })
    );
    rug.position.set(0, 0.01, 0.25);
    rug.receiveShadow = true;
    this.roomGroup.add(rug);

    // Back & Side Bedroom Walls
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x121521, roughness: 0.85, metalness: 0.08 });
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(10, 4.6, 0.2), wallMat);
    backWall.position.set(0, 2.3, -1.65);
    backWall.receiveShadow = true;
    this.roomGroup.add(backWall);

    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.2, 4.6, 8), wallMat);
    rightWall.position.set(3.4, 2.3, 1.5);
    this.roomGroup.add(rightWall);

    // Glowing RGB Wall Light Bar
    const wallNeon = new THREE.Mesh(
      new THREE.BoxGeometry(3.6, 0.06, 0.05),
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0ea5e9,
        emissiveIntensity: 1.6,
      })
    );
    wallNeon.position.set(0.1, 2.55, -1.52);
    this.roomGroup.add(wallNeon);

    // Framed Firestorm Wall Poster (CanvasTexture)
    const posterCanvas = document.createElement('canvas');
    posterCanvas.width = 256;
    posterCanvas.height = 340;
    const pctx = posterCanvas.getContext('2d')!;
    const grad = pctx.createLinearGradient(0, 0, 0, 340);
    grad.addColorStop(0, '#7c2d12');
    grad.addColorStop(1, '#18181b');
    pctx.fillStyle = grad;
    pctx.fillRect(0, 0, 256, 340);
    pctx.strokeStyle = '#f59e0b';
    pctx.lineWidth = 8;
    pctx.strokeRect(8, 8, 240, 324);
    pctx.fillStyle = '#fbbf24';
    pctx.font = 'bold 30px sans-serif';
    pctx.textAlign = 'center';
    pctx.fillText('FIRESTORM', 128, 155);
    pctx.fillStyle = '#f8fafc';
    pctx.font = 'bold 16px sans-serif';
    pctx.fillText('BATTLE ROYALE 3D', 128, 190);
    const posterTex = new THREE.CanvasTexture(posterCanvas);
    posterTex.colorSpace = THREE.SRGBColorSpace;
    this.disposables.push(posterTex);

    const poster = new THREE.Mesh(
      new THREE.PlaneGeometry(0.95, 1.25),
      new THREE.MeshStandardMaterial({ map: posterTex, roughness: 0.4 })
    );
    poster.position.set(-1.35, 2.1, -1.53);
    this.roomGroup.add(poster);

    // Gaming Desk (Wood + Carbon Trim + Metal Legs)
    const deskTop = new THREE.Mesh(
      new THREE.BoxGeometry(2.45, 0.07, 0.96),
      new THREE.MeshStandardMaterial({ color: 0x1e222e, roughness: 0.42, metalness: 0.35 })
    );
    deskTop.position.set(0.15, 0.78, -0.78);
    deskTop.castShadow = true;
    deskTop.receiveShadow = true;
    this.roomGroup.add(deskTop);

    const deskRgbTrim = new THREE.Mesh(
      new THREE.BoxGeometry(2.46, 0.025, 0.03),
      new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x06b6d4, emissiveIntensity: 1.5 })
    );
    deskRgbTrim.position.set(0.15, 0.78, -0.3);
    this.roomGroup.add(deskRgbTrim);

    const legMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35, metalness: 0.8 });
    [-0.95, 1.25].forEach((lx) => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.76, 0.76), legMat);
      leg.position.set(lx, 0.38, -0.78);
      leg.castShadow = true;
      this.roomGroup.add(leg);
    });

    // Oversized Mousepad
    const pad = new THREE.Mesh(
      new THREE.BoxGeometry(1.15, 0.012, 0.44),
      new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.9 })
    );
    pad.position.set(-0.05, 0.82, -0.58);
    this.roomGroup.add(pad);

    // RGB Mechanical Keyboard
    const kb = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.025, 0.17),
      new THREE.MeshStandardMaterial({
        color: 0x18181b,
        emissive: 0x8b5cf6,
        emissiveIntensity: 0.45,
        roughness: 0.35,
        metalness: 0.5,
      })
    );
    kb.position.set(-0.18, 0.835, -0.54);
    this.roomGroup.add(kb);

    // RGB Gaming Mouse
    const mouse = new THREE.Mesh(
      new THREE.BoxGeometry(0.075, 0.032, 0.12),
      new THREE.MeshStandardMaterial({
        color: 0x09090b,
        emissive: 0x22d3ee,
        emissiveIntensity: 0.8,
        roughness: 0.25,
        metalness: 0.6,
      })
    );
    mouse.position.set(0.24, 0.838, -0.55);
    this.roomGroup.add(mouse);

    // Curved Ultrawide Gaming Monitor (3-part stand + bezel + screen)
    const monitorGroup = new THREE.Group();
    monitorGroup.position.set(0.0, 0.815, -0.96);

    const standBase = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.02, 0.24), legMat);
    standBase.position.set(0, 0.01, 0);
    monitorGroup.add(standBase);

    const standNeck = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.42, 0.06), legMat);
    standNeck.position.set(0, 0.22, -0.06);
    monitorGroup.add(standNeck);

    const monitorBezel = new THREE.Mesh(
      new THREE.BoxGeometry(1.26, 0.72, 0.045),
      new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.28, metalness: 0.75 })
    );
    monitorBezel.position.set(0, 0.56, 0.02);
    monitorBezel.castShadow = true;
    monitorGroup.add(monitorBezel);

    this.monitorScreenTex = new THREE.CanvasTexture(this.monitorScreenCanvas);
    this.monitorScreenTex.colorSpace = THREE.SRGBColorSpace;
    this.disposables.push(this.monitorScreenTex);

    const monitorScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(1.18, 0.64),
      new THREE.MeshBasicMaterial({ map: this.monitorScreenTex })
    );
    monitorScreen.position.set(0, 0.56, 0.045);
    monitorGroup.add(monitorScreen);

    this.roomGroup.add(monitorGroup);

    // Monitor glow onto gamer face
    this.monitorLight = new THREE.PointLight(0x38bdf8, 1.5, 3.2, 2);
    this.monitorLight.position.set(0, 1.38, -0.65);
    this.roomGroup.add(this.monitorLight);

    // PC Gamer Tower (Right side of desk with Glass Panel + 3 Spinning RGB Fans)
    const pcGroup = new THREE.Group();
    pcGroup.position.set(0.96, 0.815, -0.78);

    const pcFrame = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.56, 0.56),
      new THREE.MeshStandardMaterial({ color: 0x11131a, roughness: 0.35, metalness: 0.78 })
    );
    pcFrame.position.y = 0.28;
    pcFrame.castShadow = true;
    pcGroup.add(pcFrame);

    const glassSide = new THREE.Mesh(
      new THREE.PlaneGeometry(0.46, 0.46),
      new THREE.MeshPhysicalMaterial({
        color: 0x0f172a,
        roughness: 0.08,
        metalness: 0.1,
        transparent: true,
        opacity: 0.42,
      })
    );
    glassSide.rotation.y = -Math.PI / 2;
    glassSide.position.set(-0.162, 0.28, 0);
    pcGroup.add(glassSide);

    // Front 3 RGB Cooling Fans
    [0.12, 0.28, 0.44].forEach((fy, idx) => {
      const fanHub = new THREE.Group();
      fanHub.position.set(0, fy, 0.285);

      const ringColor = idx === 1 ? 0xec4899 : 0x22d3ee;
      const fanRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.062, 0.011, 8, 20),
        new THREE.MeshStandardMaterial({ color: ringColor, emissive: ringColor, emissiveIntensity: 1.8 })
      );
      fanHub.add(fanRing);

      const bladeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.3, metalness: 0.5 });
      for (let b = 0; b < 4; b++) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.018, 0.01), bladeMat);
        blade.rotation.z = (b * Math.PI) / 4;
        fanHub.add(blade);
      }

      pcGroup.add(fanHub);
      this.rgbFans.push(fanHub);
    });

    // GPU RGB Strip inside tower
    const gpuBar = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, 0.03, 0.34),
      new THREE.MeshStandardMaterial({ color: 0xf43f5e, emissive: 0xf43f5e, emissiveIntensity: 2.0 })
    );
    gpuBar.position.set(-0.08, 0.26, 0);
    pcGroup.add(gpuBar);

    this.pcCaseLight = new THREE.PointLight(0xa855f7, 1.4, 2.5, 2);
    this.pcCaseLight.position.set(0.75, 1.15, -0.55);
    this.roomGroup.add(this.pcCaseLight);
    this.roomGroup.add(pcGroup);

    // RGB Gaming Chair
    this.gamingChairGroup = new THREE.Group();
    this.gamingChairGroup.position.set(0.0, 0, -0.02);

    const chairBase = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 0.06, 10), legMat);
    chairBase.position.y = 0.05;
    this.gamingChairGroup.add(chairBase);

    const chairStem = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.38, 10), legMat);
    chairStem.position.y = 0.25;
    this.gamingChairGroup.add(chairStem);

    const seatMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.65, metalness: 0.15 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x06b6d4, roughness: 0.4, metalness: 0.3 });

    const seatCushion = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.1, 0.52), seatMat);
    seatCushion.position.set(0, 0.48, 0);
    seatCushion.castShadow = true;
    this.gamingChairGroup.add(seatCushion);

    const backrest = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.86, 0.1), seatMat);
    backrest.position.set(0, 0.94, 0.22);
    backrest.rotation.x = 0.08;
    backrest.castShadow = true;
    this.gamingChairGroup.add(backrest);

    [-0.25, 0.25].forEach((bx) => {
      const bolster = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.82, 0.12), trimMat);
      bolster.position.set(bx, 0.94, 0.2);
      bolster.rotation.x = 0.08;
      this.gamingChairGroup.add(bolster);
    });
    this.roomGroup.add(this.gamingChairGroup);

    // Amigo Gamer Character seated at PC (Krono with Gaming Headset!)
    this.gamerRig = createCharacterModel('krono', {
      overrideColors: { primary: 0x0f766e, accent: 0x22d3ee },
    });
    this.gamerRig.root.position.set(0, 0.06, 0.04);
    this.gamerRig.root.rotation.y = Math.PI; // Facing -Z (towards the monitor!)
    this.attachGamerHeadset(this.gamerRig);
    this.roomGroup.add(this.gamerRig.root);

    // Kael Character (in signature RED!) arriving from left
    this.kaelRoomRig = createCharacterModel('kael');
    this.kaelRoomRig.root.position.set(-2.3, 0, -0.2);
    this.kaelRoomRig.root.rotation.y = Math.PI * 0.45;
    this.roomGroup.add(this.kaelRoomRig.root);
  }

  private attachGamerHeadset(rig: CharacterRig) {
    const band = new THREE.Mesh(
      new THREE.TorusGeometry(0.22, 0.022, 8, 18, Math.PI),
      new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.3, metalness: 0.7 })
    );
    band.position.set(0, 0.18, 0);
    rig.head.add(band);

    const cupMat = new THREE.MeshStandardMaterial({
      color: 0x18181b,
      emissive: 0x22d3ee,
      emissiveIntensity: 0.75,
      roughness: 0.3,
      metalness: 0.75,
    });
    [-0.22, 0.22].forEach((cx) => {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.06, 12), cupMat);
      cup.rotation.z = Math.PI / 2;
      cup.position.set(cx, 0.11, 0);
      rig.head.add(cup);
    });

    const micBoom = new THREE.Mesh(
      new THREE.BoxGeometry(0.018, 0.018, 0.22),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4, metalness: 0.8 })
    );
    micBoom.position.set(-0.21, 0.04, 0.1);
    micBoom.rotation.y = 0.25;
    rig.head.add(micBoom);
  }

  private buildFirestormArena() {
    this.arenaGroup.visible = false;

    // Bright island battleground floor
    const sandMat = new THREE.MeshStandardMaterial({ color: 0x4d7c3f, roughness: 0.88, metalness: 0.03 });
    const ground = new THREE.Mesh(new THREE.CircleGeometry(75, 48), sandMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.arenaGroup.add(ground);

    // Tactical Dirt Path
    const road = new THREE.Mesh(
      new THREE.PlaneGeometry(8, 70),
      new THREE.MeshStandardMaterial({ color: 0x786145, roughness: 0.92, metalness: 0.02 })
    );
    road.rotation.x = -Math.PI / 2;
    road.position.y = 0.02;
    road.receiveShadow = true;
    this.arenaGroup.add(road);

    // Tactical Crates & Cover
    const crateMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.72, metalness: 0.15 });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.35, metalness: 0.8 });
    const crateCoords = [
      [-2.2, 0.55, -2.5, 1.1],
      [-3.1, 0.45, -3.2, 0.9],
      [2.8, 0.65, -7.2, 1.3],
      [-4.2, 0.65, -9.8, 1.3],
      [5.2, 0.7, -4.5, 1.4],
    ];
    crateCoords.forEach(([x, y, z, s]) => {
      const crate = new THREE.Mesh(new THREE.BoxGeometry(s, s, s), crateMat);
      crate.position.set(x, y, z);
      crate.castShadow = true;
      crate.receiveShadow = true;
      this.arenaGroup.add(crate);

      const trim = new THREE.Mesh(new THREE.BoxGeometry(s + 0.04, 0.1, s + 0.04), metalMat);
      trim.position.set(x, y + s * 0.4, z);
      this.arenaGroup.add(trim);
    });

    // Palm Trees (composite trunk + canopy)
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.9 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.75 });
    [
      [-9, -6],
      [9.5, -8],
      [-11, -18],
      [11, -19],
      [0, -25],
    ].forEach(([tx, tz]) => {
      const tree = new THREE.Group();
      tree.position.set(tx, 0, tz);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.36, 5.2, 8), trunkMat);
      trunk.position.y = 2.6;
      trunk.castShadow = true;
      tree.add(trunk);

      for (let i = 0; i < 5; i++) {
        const frond = new THREE.Mesh(new THREE.ConeGeometry(0.95, 2.4, 5), leafMat);
        const ang = (i / 5) * Math.PI * 2;
        frond.position.set(Math.cos(ang) * 0.9, 5.2, Math.sin(ang) * 0.9);
        frond.rotation.z = -Math.cos(ang) * 1.1;
        frond.rotation.x = Math.sin(ang) * 1.1;
        tree.add(frond);
      }
      this.arenaGroup.add(tree);
    });

    // Gloo Walls!
    const glooTex = createGlooHexTexture(1);
    this.disposables.push(glooTex);
    this.glooWall1 = createGlooWallModel(glooTex, 'default');
    this.glooWall1.position.set(-0.9, 0, -5.6);
    this.arenaGroup.add(this.glooWall1);

    this.glooWall2 = createGlooWallModel(glooTex, 'cyberpunk');
    this.glooWall2.position.set(2.1, 0, -11.4);
    this.arenaGroup.add(this.glooWall2);

    // Background Supply Loot Chest with Vertical Light Beam
    this.bgChest = createLootChestModel(true);
    this.bgChest.group.position.set(-5.8, 0, -14.5);
    this.arenaGroup.add(this.bgChest.group);

    // Action Characters!
    // Kael (de vermelho!) with M4A1
    this.kaelArenaRig = createCharacterModel('kael');
    const kaelGun = createWeaponModel('m4a1', 'crimson');
    this.kaelArenaRig.weaponMount.add(kaelGun);
    this.kaelArenaRig.root.position.set(-1.3, 0, 0.2);
    this.kaelArenaRig.root.rotation.y = Math.PI; // Facing -Z toward enemies
    this.arenaGroup.add(this.kaelArenaRig.root);

    // Amigo Gamer with MP40 fighting alongside Kael!
    this.allyArenaRig = createCharacterModel('krono', {
      overrideColors: { primary: 0x0f766e, accent: 0x22d3ee },
    });
    const allyGun = createWeaponModel('mp40', 'cyberpunk');
    this.allyArenaRig.weaponMount.add(allyGun);
    this.allyArenaRig.root.position.set(1.5, 0, 0.6);
    this.allyArenaRig.root.rotation.y = Math.PI * 0.96;
    this.arenaGroup.add(this.allyArenaRig.root);

    // Enemies ahead
    this.enemy1Rig = createCharacterModel('hayato');
    this.enemy1Rig.weaponMount.add(createWeaponModel('ak47', 'default'));
    this.enemy1Rig.root.position.set(-1.1, 0, -13.2);
    this.arenaGroup.add(this.enemy1Rig.root);

    this.enemy2Rig = createCharacterModel('valk');
    this.enemy2Rig.weaponMount.add(createWeaponModel('scar', 'default'));
    this.enemy2Rig.root.position.set(2.3, 0, -15.5);
    this.arenaGroup.add(this.enemy2Rig.root);

    // Enemy Drop Loot Chests with Beams!
    this.enemy1Chest = createLootChestModel(false);
    this.enemy1Chest.group.position.set(-1.1, 0, -13.2);
    this.enemy1Chest.group.visible = false;
    this.arenaGroup.add(this.enemy1Chest.group);

    this.enemy2Chest = createLootChestModel(true);
    this.enemy2Chest.group.position.set(2.3, 0, -15.5);
    this.enemy2Chest.group.visible = false;
    this.arenaGroup.add(this.enemy2Chest.group);

    // Bullet Tracers for gunfight
    const tracerGeo = new THREE.BoxGeometry(0.05, 0.05, 1.5);
    const tracerGold = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    const tracerRed = new THREE.MeshBasicMaterial({ color: 0xf97316 });
    const shotPlan: Array<[number, number, number, number, number, number, number, number, boolean]> = [
      // Kael & Ally firing forward
      [-1.1, 1.38, -0.5, -0.9, 1.32, -13.0, 10.4, 0.24, true],
      [1.4, 1.35, -0.1, 2.2, 1.25, -15.2, 10.65, 0.24, true],
      [-0.8, 1.35, -1.5, -1.0, 1.38, -13.0, 11.05, 0.22, true],
      [0.4, 1.32, -1.8, 2.1, 1.3, -15.4, 11.4, 0.22, true],
      [0.9, 1.4, -2.5, -1.05, 1.68, -13.2, 12.78, 0.18, true], // Headshot CAPA on Enemy 1!
      [1.6, 1.35, -3.1, 2.25, 1.48, -15.4, 14.2, 0.22, true],
      [0.6, 1.38, -3.4, 2.3, 1.58, -15.4, 14.75, 0.2, true],
      // Enemies shooting back toward Gloo Walls
      [-1.0, 1.35, -12.8, -0.9, 1.2, -5.6, 10.5, 0.22, false],
      [2.2, 1.32, -15.0, 1.9, 1.25, -11.4, 11.2, 0.18, false],
      [2.1, 1.35, -15.0, 0.5, 1.3, -3.5, 13.6, 0.25, false],
    ];
    shotPlan.forEach(([sx, sy, sz, ex, ey, ez, trig, dur, isHero]) => {
      const m = new THREE.Mesh(tracerGeo, isHero ? tracerGold : tracerRed);
      m.visible = false;
      this.arenaGroup.add(m);
      this.tracers.push({
        mesh: m,
        startX: sx,
        startY: sy,
        startZ: sz,
        endX: ex,
        endY: ey,
        endZ: ez,
        triggerTime: trig,
        duration: dur,
      });
    });

    // Spark impact flash & grenade explosion sphere
    this.impactFlash = new THREE.Mesh(
      new THREE.SphereGeometry(0.45, 10, 10),
      new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.85 })
    );
    this.impactFlash.visible = false;
    this.arenaGroup.add(this.impactFlash);

    this.explosionSphere = new THREE.Mesh(
      new THREE.SphereGeometry(1.0, 16, 16),
      new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0.8,
        blending: THREE.AdditiveBlending,
      })
    );
    this.explosionSphere.position.set(2.3, 0.9, -15.5);
    this.explosionSphere.visible = false;
    this.arenaGroup.add(this.explosionSphere);
  }

  private buildFinaleEmbers() {
    this.finaleGroup.visible = false;
    const count = 140;
    const geo = new THREE.BufferGeometry();
    this.emberPositions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      this.emberPositions[i * 3] = (Math.random() - 0.5) * 18;
      this.emberPositions[i * 3 + 1] = Math.random() * 10 - 2;
      this.emberPositions[i * 3 + 2] = (Math.random() - 0.5) * 14 - 4;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(this.emberPositions, 3));
    this.disposables.push(geo);

    const mat = new THREE.PointsMaterial({
      color: 0xfbbf24,
      size: 0.18,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.disposables.push(mat);

    this.emberPoints = new THREE.Points(geo, mat);
    this.finaleGroup.add(this.emberPoints);
  }

  private paintMonitorScreen(t: number) {
    const ctx = this.monitorScreenCtx;
    const w = 512;
    const h = 288;

    // Sky + Island landscape inside the gaming monitor
    const sky = ctx.createLinearGradient(0, 0, 0, h * 0.55);
    sky.addColorStop(0, '#0284c7');
    sky.addColorStop(1, '#bae6fd');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = '#3f6212';
    ctx.fillRect(0, h * 0.52, w, h * 0.48);

    // Road / horizon
    ctx.fillStyle = '#78716c';
    ctx.beginPath();
    ctx.moveTo(w * 0.42, h * 0.52);
    ctx.lineTo(w * 0.58, h * 0.52);
    ctx.lineTo(w * 0.85, h);
    ctx.lineTo(w * 0.15, h);
    ctx.closePath();
    ctx.fill();

    // Enemy silhouettes + animated tracers on monitor
    const bob = Math.sin(t * 7) * 4;
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(w * 0.48 + bob, h * 0.43, 18, 36);
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(w * 0.5 + bob, h * 0.4, 7, 0, Math.PI * 2);
    ctx.fill();

    // Muzzle flash inside monitor
    if (Math.sin(t * 18) > 0.35) {
      ctx.fillStyle = 'rgba(253, 224, 71, 0.9)';
      ctx.beginPath();
      ctx.arc(w * 0.64, h * 0.7, 16, 0, Math.PI * 2);
      ctx.fill();
    }

    // Player weapon silhouette bottom right
    ctx.fillStyle = '#18181b';
    ctx.fillRect(w * 0.6, h * 0.7, 150, 36);

    // Crosshair + Mini Firestorm HUD inside monitor
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.49, 14, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.fillRect(14, 14, 130, 26);
    ctx.fillStyle = '#fbbf24';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText('FIRESTORM 3D', 24, 32);

    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.fillRect(w - 110, 14, 96, 26);
    ctx.fillStyle = '#4ade80';
    ctx.fillText('VIVOS: 12', w - 100, 32);

    this.monitorScreenTex.needsUpdate = true;
  }

  private renderAtTime(t: number) {
    this.currentTime = Math.max(0, Math.min(DURATION, t));

    const inRoom = t < 9.55;
    const inArena = t >= 9.45 && t < 16.4;
    const inFinale = t >= 16.25;

    this.roomGroup.visible = inRoom;
    this.arenaGroup.visible = inArena;
    this.finaleGroup.visible = inFinale;

    if (inRoom) {
      this.scene.background = new THREE.Color(0x0b0e17);
      (this.scene.fog as THREE.FogExp2).color.setHex(0x0b0e17);
      (this.scene.fog as THREE.FogExp2).density = 0.02;

      // Spin RGB PC fans
      this.rgbFans.forEach((fan, idx) => {
        fan.rotation.z = t * (8 + idx * 1.2);
      });

      this.monitorLight.intensity = 1.4 + Math.sin(t * 14) * 0.25;
      this.pcCaseLight.color.setHSL((t * 0.25) % 1, 0.85, 0.55);
      this.paintMonitorScreen(t);

      // Amigo Gamer seated at PC
      let gamerLookYaw = 0;
      if (t >= 3.5 && t <= 5.5) {
        gamerLookYaw = -0.68 * Math.sin(clamp01((t - 3.5) / 2.0) * Math.PI);
      } else if (t >= 6.9 && t <= 8.3) {
        gamerLookYaw = -0.58 * Math.sin(clamp01((t - 6.9) / 1.4) * Math.PI);
      }
      // Slides chair over slightly when saying "Pode!"
      const chairShift = t >= 7.1 ? easeInOutCubic(clamp01((t - 7.1) / 0.8)) * 0.24 : 0;
      this.gamingChairGroup.position.x = chairShift;
      this.gamerRig.root.position.x = chairShift;

      animateCharacterRig(this.gamerRig, t, 0, {
        seated: true,
        headLookYaw: gamerLookYaw,
        aimPitch: -0.08,
      });

      // Add subtle gamer hand typing/nodding
      if (t >= 7.05 && t <= 8.2) {
        // Thumbs up / welcoming hand gesture on "Pode!"
        this.gamerRig.leftArm.rotation.x = -0.95;
        this.gamerRig.leftArm.rotation.z = 0.35;
      }

      // Kael (de vermelho) walking up to the PC (0.4s -> 2.1s)
      const walkProgress = easeInOutCubic(clamp01((t - 0.35) / 1.75));
      const kaelX = THREE.MathUtils.lerp(-2.35, -0.78, walkProgress);
      const kaelZ = THREE.MathUtils.lerp(-0.15, -0.18, walkProgress);
      const isWalking = t >= 0.35 && t < 2.15;
      this.kaelRoomRig.root.position.set(kaelX, 0, kaelZ);
      this.kaelRoomRig.root.rotation.y = THREE.MathUtils.lerp(Math.PI * 0.48, Math.PI * 0.72, walkProgress);

      animateCharacterRig(this.kaelRoomRig, t, isWalking ? 3.2 : 0, {
        headLookYaw: isWalking ? 0.15 : 0.22,
        aimPitch: t > 2.1 ? -0.12 : 0,
      });

      // Kael pointing/gesturing toward screen when talking!
      if (t >= 1.6 && t <= 3.5) {
        const wave = Math.sin((t - 1.6) * 6) * 0.12;
        this.kaelRoomRig.rightArm.rotation.x = -0.75 + wave;
        this.kaelRoomRig.rightElbow.rotation.x = -0.45;
      } else if (t >= 5.45 && t <= 6.95) {
        const hype = Math.sin((t - 5.45) * 8) * 0.14;
        this.kaelRoomRig.rightArm.rotation.x = -1.05 + hype;
        this.kaelRoomRig.leftArm.rotation.x = -0.65 - hype;
      }

      // Camera Choreography in Room -> Swoop INTO Monitor!
      if (t < 2.0) {
        // Opening shot: gamer at RGB PC, Kael entering frame left
        const p = easeInOutCubic(t / 2.0);
        _camPos.set(THREE.MathUtils.lerp(-0.9, -1.45, p), THREE.MathUtils.lerp(1.55, 1.52, p), THREE.MathUtils.lerp(1.85, 1.65, p));
        _camLook.set(THREE.MathUtils.lerp(0.1, -0.25, p), 1.25, -0.55);
      } else if (t < 8.2) {
        // Two-shot framing Kael (red) & Amigo talking beside RGB PC
        const sway = Math.sin((t - 2.0) * 0.55) * 0.18;
        _camPos.set(-1.35 + sway, 1.48, 1.45);
        _camLook.set(-0.22, 1.26, -0.45);
      } else {
        // 8.2s -> 9.55s: Camera sweeps behind shoulders and dives STRAIGHT INTO THE MONITOR!
        const p = easeInOutCubic((t - 8.2) / 1.35);
        _camPos.set(
          THREE.MathUtils.lerp(-1.15, 0.0, p),
          THREE.MathUtils.lerp(1.5, 1.375, p),
          THREE.MathUtils.lerp(1.4, -0.82, p)
        );
        _camLook.set(0.0, 1.375, -0.96);
      }
    }

    if (inArena) {
      this.scene.background = new THREE.Color(0x38bdf8);
      (this.scene.fog as THREE.FogExp2).color.setHex(0x7dd3fc);
      (this.scene.fog as THREE.FogExp2).density = 0.014;

      const at = t - 9.45; // time inside arena (0 -> ~6.9s)

      // Animate Kael advancing & shooting
      const kaelAdv = easeInOutCubic(clamp01(at / 4.5));
      const kx = -1.3 + Math.sin(at * 2.2) * 0.55 + kaelAdv * 1.9;
      const kz = 0.2 - kaelAdv * 4.2;
      this.kaelArenaRig.root.position.set(kx, 0, kz);
      this.kaelArenaRig.root.rotation.y = Math.PI + Math.sin(at * 1.5) * 0.12;
      const kaelRecoil = (Math.sin(t * 22) > 0.65 && at < 5.6) ? 0.35 : 0;
      animateCharacterRig(this.kaelArenaRig, t, at < 5.0 ? 4.4 : 1.0, {
        hasWeapon: true,
        aiming: true,
        recoil: kaelRecoil,
        crouching: at > 1.8 && at < 2.9,
      });

      // Ally advancing on right
      const ax = 1.5 - Math.sin(at * 1.8) * 0.4;
      const az = 0.6 - kaelAdv * 3.6;
      this.allyArenaRig.root.position.set(ax, 0, az);
      animateCharacterRig(this.allyArenaRig, t, 4.0, {
        hasWeapon: true,
        aiming: true,
        recoil: Math.sin(t * 26) > 0.6 ? 0.3 : 0,
      });

      // Enemy 1 alive until t = 12.95, then drops Loot Chest + Vertical Light Beam!
      const e1Dead = t >= 12.95;
      this.enemy1Rig.root.visible = !e1Dead;
      this.enemy1Chest.group.visible = e1Dead;
      if (!e1Dead) {
        this.enemy1Rig.root.position.x = -1.1 + Math.sin(t * 2.4) * 0.7;
        animateCharacterRig(this.enemy1Rig, t, 2.5, { hasWeapon: true, aiming: true });
      } else {
        this.animateChestBeam(this.enemy1Chest, t);
      }

      // Enemy 2 alive until t = 15.1, then explodes into Legendary Loot Chest!
      const e2Dead = t >= 15.1;
      this.enemy2Rig.root.visible = !e2Dead;
      this.enemy2Chest.group.visible = e2Dead;
      if (!e2Dead) {
        this.enemy2Rig.root.position.x = 2.3 + Math.cos(t * 2.0) * 0.8;
        animateCharacterRig(this.enemy2Rig, t, 2.8, { hasWeapon: true, aiming: true });
      } else {
        this.animateChestBeam(this.enemy2Chest, t);
      }

      this.animateChestBeam(this.bgChest, t);

      // Tracers & impact flash
      let flashActive = false;
      this.tracers.forEach((tr) => {
        const dt = t - tr.triggerTime;
        if (dt >= 0 && dt <= tr.duration) {
          const p = dt / tr.duration;
          tr.mesh.visible = true;
          _tmpV1.set(tr.startX, tr.startY, tr.startZ);
          _tmpV2.set(tr.endX, tr.endY, tr.endZ);
          tr.mesh.position.lerpVectors(_tmpV1, _tmpV2, p);
          tr.mesh.lookAt(_tmpV2);
          if (p > 0.75) {
            flashActive = true;
            this.impactFlash.position.copy(_tmpV2);
          }
        } else {
          tr.mesh.visible = false;
        }
      });
      this.impactFlash.visible = flashActive;

      // Grenade / Kill explosion burst at t = 14.95 -> 15.75
      if (t >= 14.95 && t <= 15.75) {
        const ep = (t - 14.95) / 0.8;
        this.explosionSphere.visible = true;
        this.explosionSphere.scale.setScalar(0.5 + ep * 3.8);
        (this.explosionSphere.material as THREE.MeshBasicMaterial).opacity = (1 - ep) * 0.85;
      } else {
        this.explosionSphere.visible = false;
      }

      // Dynamic Third-Person Action Camera inside Firestorm
      if (t < 10.35) {
        // Emerging right out of the monitor into Battleground!
        const p = easeInOutCubic((t - 9.45) / 0.9);
        _camPos.set(kx - 1.2, THREE.MathUtils.lerp(1.4, 2.25, p), kz + THREE.MathUtils.lerp(1.4, 3.8, p));
        _camLook.set(0.2, 1.3, -12.0);
      } else if (t < 13.4) {
        // Over-the-shoulder shootout camera tracking Kael
        _camPos.set(kx - 1.15, 2.1, kz + 3.4);
        _camLook.set(-0.2, 1.35, -13.0);
      } else {
        // Hero sweep orbit around Kael & Ally finishing the squad!
        const orbit = ((t - 13.4) / 2.8) * 1.1;
        _camPos.set(kx + Math.sin(orbit) * 4.2, 2.45, kz + Math.cos(orbit) * 3.8);
        _camLook.set(0.5, 1.3, -11.5);
      }
    }

    if (inFinale) {
      this.scene.background = new THREE.Color(0x09060d);
      (this.scene.fog as THREE.FogExp2).color.setHex(0x09060d);
      (this.scene.fog as THREE.FogExp2).density = 0.04;

      const count = this.emberPositions.length / 3;
      const ft = t - 16.25;
      for (let i = 0; i < count; i++) {
        const y = ((this.emberPositions[i * 3 + 1] + ft * 1.4) % 10) - 2;
        this.emberPositions[i * 3 + 1] = y < -2 ? y + 10 : y;
      }
      this.emberPoints.geometry.attributes.position.needsUpdate = true;
      this.emberPoints.rotation.y = ft * 0.25;

      _camPos.set(0, 1.5, 6);
      _camLook.set(0, 1.5, -2);
    }

    // Apply camera & render 3D frame
    this.camera.position.copy(_camPos);
    this.camera.lookAt(_camLook);
    this.renderer.render(this.scene, this.camera);

    // Composite WebGL + Crisp 2D Overlays into compositorCanvas (recorded directly!)
    this.compositeOverlay(t);
  }

  private animateChestBeam(chest: LootChestModelData, t: number) {
    chest.floatingRings.rotation.y = t * 1.8;
    chest.floatingRings.position.y = 1.05 + Math.sin(t * 3.2) * 0.14;
    chest.glowCore.rotation.y = t * 2.5;
    chest.glowCore.rotation.x = t * 1.4;
    (chest.lightBeam.material as THREE.MeshBasicMaterial).opacity = 0.44 + Math.sin(t * 5) * 0.1;
  }

  private compositeOverlay(t: number) {
    const ctx = this.ctx2d;
    ctx.clearRect(0, 0, VIDEO_W, VIDEO_H);
    ctx.drawImage(this.renderer.domElement, 0, 0, VIDEO_W, VIDEO_H);

    // Cinema subtle vignette
    const vig = ctx.createRadialGradient(VIDEO_W * 0.5, VIDEO_H * 0.5, VIDEO_H * 0.3, VIDEO_W * 0.5, VIDEO_H * 0.5, VIDEO_W * 0.7);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.42)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, VIDEO_W, VIDEO_H);

    // Screen Portal Flash when camera enters inside the PC Monitor (9.1s -> 10.3s)
    if (t >= 9.05 && t <= 10.35) {
      const dist = Math.abs(t - 9.52);
      const intensity = clamp01(1 - dist / 0.55);
      // Glowing cyan-white tunnel warp
      const warp = ctx.createRadialGradient(VIDEO_W * 0.5, VIDEO_H * 0.5, 20, VIDEO_W * 0.5, VIDEO_H * 0.5, VIDEO_W * 0.65);
      warp.addColorStop(0, `rgba(255, 255, 255, ${0.95 * intensity})`);
      warp.addColorStop(0.45, `rgba(56, 189, 248, ${0.75 * intensity})`);
      warp.addColorStop(1, `rgba(245, 158, 11, ${0.35 * intensity})`);
      ctx.fillStyle = warp;
      ctx.fillRect(0, 0, VIDEO_W, VIDEO_H);

      // Speed warp lines
      ctx.strokeStyle = `rgba(255,255,255,${0.65 * intensity})`;
      ctx.lineWidth = 3;
      for (let i = 0; i < 16; i++) {
        const ang = (i / 16) * Math.PI * 2 + t * 2;
        ctx.beginPath();
        ctx.moveTo(VIDEO_W * 0.5 + Math.cos(ang) * 90, VIDEO_H * 0.5 + Math.sin(ang) * 90);
        ctx.lineTo(VIDEO_W * 0.5 + Math.cos(ang) * 720, VIDEO_H * 0.5 + Math.sin(ang) * 720);
        ctx.stroke();
      }
    }

    // In-Game Firestorm HUD + Headshot "CAPA!" during Act 3 (10.1s -> 16.25s)
    if (t >= 10.1 && t < 16.25) {
      this.drawFirestormGameHud(ctx, t);
    }

    // Dialogue Speech Bubble Banner (Act 1)
    const activeCue = this.getActiveDialogue(t);
    if (activeCue && activeCue.speaker !== 'narrator') {
      const fadeIn = clamp01((t - activeCue.start) / 0.16);
      const fadeOut = clamp01((activeCue.end - t) / 0.16);
      const alpha = Math.min(fadeIn, fadeOut);
      const popScale = 0.92 + 0.08 * easeOutBack(fadeIn);

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(VIDEO_W * 0.5, VIDEO_H - 110);
      ctx.scale(popScale, popScale);

      const isKael = activeCue.speaker === 'kael';
      const boxW = 680;
      const boxH = 92;

      ctx.fillStyle = 'rgba(9, 9, 14, 0.92)';
      drawRoundedRect(ctx, -boxW / 2, -boxH / 2, boxW, boxH, 18);
      ctx.fill();

      ctx.lineWidth = 3;
      ctx.strokeStyle = isKael ? '#ef4444' : '#22d3ee';
      ctx.stroke();

      // Speaker Badge
      const badgeW = 210;
      ctx.fillStyle = isKael ? '#dc2626' : '#0891b2';
      drawRoundedRect(ctx, -boxW / 2 + 22, -boxH / 2 - 16, badgeW, 30, 8);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(activeCue.speakerLabel.toUpperCase(), -boxW / 2 + 22 + badgeW / 2, -boxH / 2 + 4);

      // Spoken Line
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 31px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`"${activeCue.text}"`, 0, 12);
      ctx.restore();
    }

    // Finale Act 4: Firestorm Logo + "JOGUE AGORA VIA NAVEGADOR!"
    if (t >= 16.25) {
      this.drawFinaleLogoOverlay(ctx, t - 16.25);
    }

    // Top/Bottom Subtle Cinema Letterbox Bars (34px)
    ctx.fillStyle = '#050508';
    ctx.fillRect(0, 0, VIDEO_W, 34);
    ctx.fillRect(0, VIDEO_H - 34, VIDEO_W, 34);
  }

  private drawFirestormGameHud(ctx: CanvasRenderingContext2D, t: number) {
    // Top-right VIVOS & KILLS pill
    ctx.save();
    ctx.fillStyle = 'rgba(9, 9, 14, 0.78)';
    drawRoundedRect(ctx, VIDEO_W - 245, 50, 215, 42, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.55)';
    ctx.lineWidth = 2;
    ctx.stroke();

    const aliveCount = t >= 15.1 ? 2 : t >= 12.95 ? 3 : 4;
    const killsCount = t >= 15.1 ? 2 : t >= 12.95 ? 1 : 0;

    ctx.fillStyle = '#fbbf24';
    ctx.font = 'bold 18px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`VIVOS ${aliveCount}`, VIDEO_W - 228, 77);
    ctx.fillStyle = '#f87171';
    ctx.fillText(`ABATES ${killsCount}`, VIDEO_W - 130, 77);

    // Top-left Kill Feed Banner
    if (t >= 12.95) {
      ctx.fillStyle = 'rgba(153, 27, 27, 0.85)';
      drawRoundedRect(ctx, 28, 50, 320, 36, 8);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 15px sans-serif';
      ctx.fillText('KAEL [CAPA · M4A1]  ▶  INIMIGO', 42, 74);
    }

    // Center Crosshair
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 2;
    const cx = VIDEO_W * 0.5;
    const cy = VIDEO_H * 0.48;
    const gap = 8 + (Math.sin(t * 22) > 0.5 ? 5 : 0);
    ctx.beginPath();
    ctx.moveTo(cx - gap - 10, cy);
    ctx.lineTo(cx - gap, cy);
    ctx.moveTo(cx + gap, cy);
    ctx.lineTo(cx + gap + 10, cy);
    ctx.moveTo(cx, cy - gap - 10);
    ctx.lineTo(cx, cy - gap);
    ctx.moveTo(cx, cy + gap);
    ctx.lineTo(cx, cy + gap + 10);
    ctx.stroke();

    // Red CAPA! Headshot Popup at t = 12.95 -> 14.3
    if (t >= 12.95 && t <= 14.35) {
      const p = clamp01((t - 12.95) / 1.4);
      ctx.globalAlpha = 1 - Math.pow(p, 2);
      ctx.fillStyle = '#ef4444';
      ctx.font = '900 42px sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 6;
      const yPos = cy - 45 - p * 48;
      ctx.strokeText('CAPA! -214', cx - 20, yPos);
      ctx.fillText('CAPA! -214', cx - 20, yPos);
    }

    // Action badge bottom-left
    ctx.globalAlpha = 0.92;
    ctx.fillStyle = 'rgba(9, 9, 14, 0.8)';
    drawRoundedRect(ctx, 28, VIDEO_H - 94, 240, 44, 10);
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 16px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('HP 200 / 200 · M4A1 CRIMSON', 44, VIDEO_H - 66);

    ctx.restore();
  }

  private drawFinaleLogoOverlay(ctx: CanvasRenderingContext2D, ft: number) {
    const enter = clamp01(ft / 0.55);
    const scale = easeOutBack(enter);

    ctx.save();
    ctx.globalAlpha = enter;

    // Warm crimson/amber radial glow behind logo
    const glow = ctx.createRadialGradient(VIDEO_W * 0.5, VIDEO_H * 0.43, 30, VIDEO_W * 0.5, VIDEO_H * 0.43, 440);
    glow.addColorStop(0, 'rgba(245, 158, 11, 0.42)');
    glow.addColorStop(0.5, 'rgba(220, 38, 38, 0.24)');
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, VIDEO_W, VIDEO_H);

    // Center Logo Group
    ctx.translate(VIDEO_W * 0.5, VIDEO_H * 0.42);
    ctx.scale(scale, scale);

    // Flame Shield Backdrop Badge
    ctx.fillStyle = 'rgba(24, 24, 27, 0.88)';
    drawRoundedRect(ctx, -355, -108, 710, 175, 24);
    ctx.fill();
    ctx.lineWidth = 3;
    const borderGrad = ctx.createLinearGradient(-355, -108, 355, 67);
    borderGrad.addColorStop(0, '#fbbf24');
    borderGrad.addColorStop(0.5, '#ef4444');
    borderGrad.addColorStop(1, '#f59e0b');
    ctx.strokeStyle = borderGrad;
    ctx.stroke();

    // "F [KNIFE] RESTORM" Title
    ctx.font = 'italic 900 94px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = 'rgba(245, 158, 11, 0.65)';
    ctx.shadowBlur = 24;
    ctx.fillText('F  RESTORM', 0, -4);
    ctx.shadowBlur = 0;

    // Golden Tactical Knife replacing the "I"
    ctx.save();
    ctx.translate(-174, -84);
    const bladeGrad = ctx.createLinearGradient(0, 0, 0, 80);
    bladeGrad.addColorStop(0, '#fef08a');
    bladeGrad.addColorStop(0.6, '#f59e0b');
    bladeGrad.addColorStop(1, '#ea580c');
    ctx.fillStyle = bladeGrad;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(14, 16);
    ctx.lineTo(10, 56);
    ctx.lineTo(-8, 56);
    ctx.lineTo(-8, 16);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(-14, 56, 28, 7);
    ctx.fillRect(-6, 63, 12, 20);
    ctx.restore();

    // Subtitle
    ctx.fillStyle = '#fbbf24';
    ctx.font = 'italic 800 24px sans-serif';
    ctx.fillText('R O Y A L E  ·  B A T T L E G R O U N D  3 D', 0, 42);

    ctx.restore();

    // Bottom CTA Pill: "JOGUE AGORA VIA NAVEGADOR!"
    const ctaEnter = clamp01((ft - 0.45) / 0.45);
    if (ctaEnter > 0) {
      const ctaScale = easeOutBack(ctaEnter);
      ctx.save();
      ctx.globalAlpha = ctaEnter;
      ctx.translate(VIDEO_W * 0.5, VIDEO_H * 0.74);
      ctx.scale(ctaScale, ctaScale);

      const pulse = 1 + Math.sin(ft * 6) * 0.025;
      ctx.scale(pulse, pulse);

      const pillW = 630;
      const pillH = 74;
      const pillGrad = ctx.createLinearGradient(-pillW / 2, 0, pillW / 2, 0);
      pillGrad.addColorStop(0, '#f59e0b');
      pillGrad.addColorStop(0.5, '#facc15');
      pillGrad.addColorStop(1, '#f97316');

      ctx.shadowColor = 'rgba(245, 158, 11, 0.7)';
      ctx.shadowBlur = 28;
      ctx.fillStyle = pillGrad;
      drawRoundedRect(ctx, -pillW / 2, -pillH / 2, pillW, pillH, 18);
      ctx.fill();
      ctx.shadowBlur = 0;

      ctx.fillStyle = '#09090b';
      ctx.font = '900 32px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('▶  JOGUE AGORA VIA NAVEGADOR!', 0, 11);

      ctx.fillStyle = '#e4e4e7';
      ctx.font = 'bold 16px sans-serif';
      ctx.fillText('PC & CELULAR · GRÁTIS · SEM PRECISAR BAIXAR NADA', 0, 66);

      ctx.restore();
    }
  }

  private getActiveDialogue(t: number): DialogueCue | null {
    return DIALOGUE_CUES.find((c) => t >= c.start && t <= c.end) ?? null;
  }

  private ensureAudioPipeline() {
    if (this.audioCtx) {
      if (this.audioCtx.state === 'suspended') {
        void this.audioCtx.resume();
      }
      return;
    }

    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;

    const ctx = new AC();
    const master = ctx.createGain();
    master.gain.value = this.isMuted ? 0 : 0.85;

    const dest = ctx.createMediaStreamDestination();
    master.connect(ctx.destination);
    master.connect(dest);

    // Pre-build noise buffer for gunshots, portal whoosh & explosion
    const len = Math.floor(ctx.sampleRate * 1.5);
    const nbuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = nbuf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    this.audioCtx = ctx;
    this.masterGain = master;
    this.mediaAudioDest = dest;
    this.noiseBuffer = nbuf;
  }

  private triggerSoundForTime(t: number) {
    if (!this.audioCtx || !this.masterGain) return;

    // 1. Speech & Formant Dialogue Audio Cues
    for (const cue of DIALOGUE_CUES) {
      if (t >= cue.start && t <= cue.start + 0.35 && !this.triggeredDialogueIds.has(cue.id)) {
        this.triggeredDialogueIds.add(cue.id);
        this.speakDialogue(cue);
      }
    }

    // 2. Mechanical Keyboard Clicks in Gamer Room
    if (t < 8.2) {
      const kbTick = Math.floor(t * 7);
      const kbId = `kb_${kbTick}`;
      if (!this.triggeredSfxIds.has(kbId) && t > 0.2) {
        this.triggeredSfxIds.add(kbId);
        this.playKeyClick();
      }
    }

    // 3. Camera Zoom Into PC Screen Portal Whoosh (8.5s)
    if (t >= 8.5 && t <= 9.2 && !this.triggeredSfxIds.has('portal_whoosh')) {
      this.triggeredSfxIds.add('portal_whoosh');
      this.playPortalWhoosh();
    }

    // 4. Gunfight Shots inside Firestorm 3D (10.4s -> 15.2s)
    this.tracers.forEach((tr, idx) => {
      const sid = `shot_${idx}`;
      if (t >= tr.triggerTime && t <= tr.triggerTime + 0.18 && !this.triggeredSfxIds.has(sid)) {
        this.triggeredSfxIds.add(sid);
        this.playGunshotSfx(idx === 4);
      }
    });

    // 5. Headshot CAPA! Ping (12.95s)
    if (t >= 12.95 && t <= 13.3 && !this.triggeredSfxIds.has('capa_ping')) {
      this.triggeredSfxIds.add('capa_ping');
      this.playHeadshotSfx();
    }

    // 6. Final Grenade / Chest Explosion (14.95s)
    if (t >= 14.95 && t <= 15.3 && !this.triggeredSfxIds.has('final_boom')) {
      this.triggeredSfxIds.add('final_boom');
      this.playExplosionSfx();
    }

    // 7. Logo Impact Slam (16.25s)
    if (t >= 16.25 && t <= 16.6 && !this.triggeredSfxIds.has('logo_slam')) {
      this.triggeredSfxIds.add('logo_slam');
      this.playLogoSlamSfx();
    }

    // 8. Energetic Background Pulse Beat (during action & finale: 9.5s -> 19.2s)
    if (t >= 9.5 && t <= 19.2) {
      const beat = Math.floor((t - 9.5) * 2.2);
      if (beat !== this.lastMusicBeat) {
        this.lastMusicBeat = beat;
        this.playActionBeat(beat);
      }
    }
  }

  private speakDialogue(cue: DialogueCue) {
    // A. Real Brazilian Portuguese Voice via Web Speech API (plays cleanly in speakers!)
    if (!this.isMuted && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(cue.ttsText);
        utter.lang = 'pt-BR';
        const voices = window.speechSynthesis.getVoices();
        const ptVoice =
          voices.find((v) => v.lang.toLowerCase().startsWith('pt-br')) ||
          voices.find((v) => v.lang.toLowerCase().startsWith('pt'));
        if (ptVoice) utter.voice = ptVoice;
        utter.pitch = cue.pitch;
        utter.rate = cue.rate;
        utter.volume = 1.0;
        window.speechSynthesis.speak(utter);
      } catch {
        // Ignore speech synthesis errors on unsupported headless browsers
      }
    }

    // B. Synchronized Web Audio Formant Vocal Melody (captured directly inside recorded video!)
    if (!this.audioCtx || !this.masterGain) return;
    const ctx = this.audioCtx;
    const now = ctx.currentTime;
    const baseFreq = cue.speaker === 'kael' ? 148 : cue.speaker === 'friend' ? 114 : 98;
    const syllables = Math.max(2, Math.min(8, cue.text.split(/[\s,!?]+/).filter(Boolean).length));

    for (let i = 0; i < syllables; i++) {
      const st = now + i * 0.14;
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      const pitchStep = i === syllables - 1 && cue.text.includes('?') ? 1.24 : 1 + ((i % 3) - 1) * 0.06;
      osc.frequency.setValueAtTime(baseFreq * pitchStep, st);

      const f1 = ctx.createBiquadFilter();
      f1.type = 'bandpass';
      f1.frequency.setValueAtTime(cue.speaker === 'kael' ? 720 : 540, st);
      f1.Q.value = 4.2;

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, st);
      g.gain.linearRampToValueAtTime(0.055, st + 0.025);
      g.gain.exponentialRampToValueAtTime(0.001, st + 0.12);

      osc.connect(f1).connect(g).connect(this.masterGain);
      osc.start(st);
      osc.stop(st + 0.13);
    }
  }

  private playKeyClick() {
    if (!this.audioCtx || !this.masterGain) return;
    const ctx = this.audioCtx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1600 + Math.random() * 600, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.025);
    g.gain.setValueAtTime(0.045, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
    osc.connect(g).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.035);
  }

  private playPortalWhoosh() {
    if (!this.audioCtx || !this.masterGain || !this.noiseBuffer) return;
    const ctx = this.audioCtx;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(220, now);
    bp.frequency.exponentialRampToValueAtTime(2400, now + 0.65);
    bp.frequency.exponentialRampToValueAtTime(340, now + 1.15);
    bp.Q.value = 1.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.02, now);
    g.gain.linearRampToValueAtTime(0.36, now + 0.55);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.2);
    src.connect(bp).connect(g).connect(this.masterGain);
    src.start(now, 0, 1.25);
  }

  private playGunshotSfx(heavy: boolean) {
    if (!this.audioCtx || !this.masterGain || !this.noiseBuffer) return;
    const ctx = this.audioCtx;
    const now = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'lowpass';
    bp.frequency.setValueAtTime(heavy ? 2400 : 1850, now);
    bp.frequency.exponentialRampToValueAtTime(260, now + 0.14);
    const g = ctx.createGain();
    g.gain.setValueAtTime(heavy ? 0.34 : 0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    src.connect(bp).connect(g).connect(this.masterGain);
    src.start(now, 0, 0.18);

    const punch = ctx.createOscillator();
    const pg = ctx.createGain();
    punch.type = 'sine';
    punch.frequency.setValueAtTime(175, now);
    punch.frequency.exponentialRampToValueAtTime(48, now + 0.1);
    pg.gain.setValueAtTime(0.28, now);
    pg.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    punch.connect(pg).connect(this.masterGain);
    punch.start(now);
    punch.stop(now + 0.12);
  }

  private playHeadshotSfx() {
    if (!this.audioCtx || !this.masterGain) return;
    const ctx = this.audioCtx;
    const now = ctx.currentTime;
    [1320, 1760, 2240].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      const t = now + idx * 0.045;
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.2, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(g).connect(this.masterGain!);
      osc.start(t);
      osc.stop(t + 0.2);
    });
  }

  private playExplosionSfx() {
    if (!this.audioCtx || !this.masterGain || !this.noiseBuffer) return;
    const ctx = this.audioCtx;
    const now = ctx.currentTime;
    const sub = ctx.createOscillator();
    const sg = ctx.createGain();
    sub.type = 'sawtooth';
    sub.frequency.setValueAtTime(120, now);
    sub.frequency.exponentialRampToValueAtTime(32, now + 0.65);
    sg.gain.setValueAtTime(0.42, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.7);
    sub.connect(sg).connect(this.masterGain);
    sub.start(now);
    sub.stop(now + 0.72);

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(900, now);
    lp.frequency.exponentialRampToValueAtTime(160, now + 0.65);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.35, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.7);
    src.connect(lp).connect(ng).connect(this.masterGain);
    src.start(now, 0, 0.75);
  }

  private playLogoSlamSfx() {
    if (!this.audioCtx || !this.masterGain) return;
    const ctx = this.audioCtx;
    const now = ctx.currentTime;
    [130.81, 196.0, 261.63, 392.0].forEach((freq) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(2200, now);
      lp.frequency.exponentialRampToValueAtTime(450, now + 1.4);
      g.gain.setValueAtTime(0.14, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 1.5);
      osc.connect(lp).connect(g).connect(this.masterGain!);
      osc.start(now);
      osc.stop(now + 1.55);
    });
  }

  private playActionBeat(beat: number) {
    if (!this.audioCtx || !this.masterGain) return;
    const ctx = this.audioCtx;
    const now = ctx.currentTime;
    // Kick + aggressive synth bass pulse
    const kick = ctx.createOscillator();
    const kg = ctx.createGain();
    kick.type = 'sine';
    kick.frequency.setValueAtTime(118, now);
    kick.frequency.exponentialRampToValueAtTime(40, now + 0.14);
    kg.gain.setValueAtTime(0.18, now);
    kg.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    kick.connect(kg).connect(this.masterGain);
    kick.start(now);
    kick.stop(now + 0.17);

    const bassNotes = [73.42, 73.42, 87.31, 98.0];
    const note = bassNotes[beat % bassNotes.length];
    const bass = ctx.createOscillator();
    const bg = ctx.createGain();
    bass.type = 'sawtooth';
    bass.frequency.setValueAtTime(note, now);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(340, now);
    bg.gain.setValueAtTime(0.09, now);
    bg.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    bass.connect(lp).connect(bg).connect(this.masterGain);
    bass.start(now);
    bass.stop(now + 0.25);
  }

  public startRecordingCapture() {
    if (this.recordingState === 'recording') return;
    if (typeof MediaRecorder === 'undefined' || !this.compositorCanvas.captureStream) {
      this.recordingState = 'unsupported';
      this.emitTelemetry(true);
      return;
    }

    this.ensureAudioPipeline();
    try {
      const videoStream = this.compositorCanvas.captureStream(30);
      const tracks = [...videoStream.getVideoTracks()];
      if (this.mediaAudioDest) {
        const audioTracks = this.mediaAudioDest.stream.getAudioTracks();
        if (audioTracks.length > 0) {
          tracks.push(...audioTracks);
        }
      }
      const combined = new MediaStream(tracks);
      const candidates = [
        'video/mp4;codecs=avc1,mp4a.40.2',
        'video/mp4',
        'video/webm;codecs=vp9,opus',
        'video/webm;codecs=vp8,opus',
        'video/webm',
      ];
      const mime = candidates.find((c) => MediaRecorder.isTypeSupported(c)) || '';
      this.videoMimeType = mime || 'video/webm';

      let rec: MediaRecorder;
      try {
        rec = new MediaRecorder(
          combined,
          mime
            ? {
                mimeType: mime,
                videoBitsPerSecond:
                  typeof window !== 'undefined' && window.innerWidth <= 900 ? 1_800_000 : 3_500_000,
              }
            : undefined
        );
      } catch {
        this.videoMimeType = 'video/webm';
        rec = new MediaRecorder(videoStream);
      }
      this.recordedChunks = [];
      this.mediaRecorder = rec;
      this.recordingState = 'recording';
      this.recordingProgress = 0;

      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          this.recordedChunks.push(ev.data);
        }
      };

      rec.onstop = () => {
        if (this.disposed) return;
        const blob = new Blob(this.recordedChunks, { type: this.videoMimeType });
        if (this.videoBlobUrl) {
          URL.revokeObjectURL(this.videoBlobUrl);
        }
        this.videoBlobUrl = URL.createObjectURL(blob);
        this.recordingState = 'ready';
        this.recordingProgress = 100;
        const shouldAutoDownload = this.pendingDownload;
        this.pendingDownload = false;
        this.emitTelemetry(true);
        if (shouldAutoDownload) {
          this.triggerFileDownload();
        }
      };

      rec.start(150);
      this.emitTelemetry(true);
    } catch {
      this.recordingState = 'unsupported';
      this.emitTelemetry(true);
    }
  }

  private finishRecordingCapture() {
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      try {
        this.mediaRecorder.stop();
      } catch {
        // ignore stop errors
      }
    }
  }

  public triggerFileDownload(): boolean {
    if (!this.videoBlobUrl) return false;
    const ext = this.videoMimeType.includes('mp4') ? 'mp4' : 'webm';
    const a = document.createElement('a');
    a.href = this.videoBlobUrl;
    a.download = `firestorm-kael-2015.${ext}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return true;
  }

  public requestDownload() {
    if (this.videoBlobUrl && this.recordingState === 'ready') {
      this.triggerFileDownload();
      return;
    }
    this.pendingDownload = true;
    if (this.recordingState !== 'recording') {
      this.restartAndRecord();
    } else {
      if (!this.isPlaying) {
        void this.play(false);
      }
      this.emitTelemetry(true);
    }
  }

  public restartAndRecord() {
    this.currentTime = 0;
    this.triggeredDialogueIds.clear();
    this.triggeredSfxIds.clear();
    this.lastMusicBeat = -1;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    this.renderAtTime(0);
    this.startRecordingCapture();
    void this.play(false);
  }

  public async play(autoRecordIfIdle = true) {
    this.ensureAudioPipeline();
    if (this.currentTime >= DURATION - 0.05) {
      this.currentTime = 0;
      this.triggeredDialogueIds.clear();
      this.triggeredSfxIds.clear();
      this.lastMusicBeat = -1;
    }
    if (autoRecordIfIdle && this.recordingState === 'idle' && this.currentTime < 0.25) {
      this.startRecordingCapture();
    }
    this.isPlaying = true;
    this.lastTickMs = performance.now();
    this.emitTelemetry(true);
  }

  public pause() {
    this.isPlaying = false;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    this.emitTelemetry(true);
  }

  public togglePlayPause() {
    if (this.isPlaying) {
      this.pause();
    } else {
      void this.play(true);
    }
  }

  public restart() {
    this.currentTime = 0;
    this.triggeredDialogueIds.clear();
    this.triggeredSfxIds.clear();
    this.lastMusicBeat = -1;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    this.renderAtTime(0);
    void this.play(this.recordingState === 'idle');
  }

  public seek(seconds: number) {
    this.currentTime = Math.max(0, Math.min(DURATION, seconds));
    this.triggeredDialogueIds.clear();
    this.triggeredSfxIds.clear();
    // Mark earlier cues as already passed so scrubbing doesn't fire everything behind playhead
    DIALOGUE_CUES.forEach((c) => {
      if (c.start < this.currentTime - 0.3) this.triggeredDialogueIds.add(c.id);
    });
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    this.renderAtTime(this.currentTime);
    this.emitTelemetry(true);
  }

  public setMuted(muted: boolean) {
    this.isMuted = muted;
    if (this.masterGain && this.audioCtx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.85, this.audioCtx.currentTime, 0.02);
    }
    if (muted && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    this.emitTelemetry(true);
  }

  private scheduleNextFrame(cb: () => void) {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) return;
        const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (status === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 6);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 32);
        }
      };
      this.frameId = window.setTimeout(poll, 6);
    } else {
      this.frameId = requestAnimationFrame(cb);
    }
  }

  private startLoop() {
    this.lastTickMs = performance.now();
    const tick = () => {
      if (this.disposed) return;
      const now = performance.now();
      const dt = Math.min(0.06, Math.max(0.001, (now - this.lastTickMs) / 1000));
      this.lastTickMs = now;

      if (this.isPlaying) {
        this.currentTime += dt;
        if (this.currentTime >= DURATION) {
          this.currentTime = DURATION;
          this.renderAtTime(DURATION);
          this.isPlaying = false;
          this.finishRecordingCapture();
          this.emitTelemetry(true);
        } else {
          this.triggerSoundForTime(this.currentTime);
          this.renderAtTime(this.currentTime);
          if (this.recordingState === 'recording') {
            this.recordingProgress = Math.min(99, Math.round((this.currentTime / DURATION) * 100));
          }
          if (now - this.lastTelemetryEmit > 90) {
            this.emitTelemetry(false);
          }
        }
      }

      this.scheduleNextFrame(tick);
    };
    this.scheduleNextFrame(tick);
  }

  private emitTelemetry(force: boolean) {
    const now = performance.now();
    if (!force && now - this.lastTelemetryEmit < 80) return;
    this.lastTelemetryEmit = now;

    const t = this.currentTime;
    let actIndex: 1 | 2 | 3 | 4 = 1;
    let actTitle = 'ATO I · KAEL & O PC GAMER';
    if (t >= 8.2 && t < 10.2) {
      actIndex = 2;
      actTitle = 'ATO II · ENTRANDO NA TELA DO PC';
    } else if (t >= 10.2 && t < 16.25) {
      actIndex = 3;
      actTitle = 'ATO III · GAMEPLAY 3D · TROCAÇÃO DE TIRO';
    } else if (t >= 16.25) {
      actIndex = 4;
      actTitle = 'ATO IV · FIRESTORM · JOGUE VIA NAVEGADOR';
    }

    const cue = this.getActiveDialogue(t);
    this.onTelemetry({
      currentTime: t,
      duration: DURATION,
      isPlaying: this.isPlaying,
      isMuted: this.isMuted,
      actIndex,
      actTitle,
      speaker: cue ? cue.speaker : null,
      dialogueText: cue ? cue.text : '',
      recordingState: this.recordingState,
      recordingProgress: this.recordingProgress,
      videoBlobUrl: this.videoBlobUrl,
      videoMimeType: this.videoMimeType,
      pendingDownload: this.pendingDownload,
    });
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    this.finishRecordingCapture();

    if (this.videoBlobUrl) {
      URL.revokeObjectURL(this.videoBlobUrl);
      this.videoBlobUrl = null;
    }

    this.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((m) => m.dispose());
        } else {
          mesh.material?.dispose();
        }
      }
    });
    this.disposables.forEach((d) => d.dispose());
    this.envTexture?.dispose();
    this.renderer.dispose();

    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
  }
}
