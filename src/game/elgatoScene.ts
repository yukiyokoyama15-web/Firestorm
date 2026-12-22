import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export interface ElGatoTelemetry {
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  isMuted: boolean;
  showSubtitles: boolean;
  actIndex: 1 | 2 | 3 | 4 | 5;
  actTitle: string;
  speaker: 'elgato' | 'assistant' | null;
  dialogueText: string;
  recordingState: 'idle' | 'recording' | 'ready' | 'unsupported';
  recordingProgress: number; // 0..100
  resolutionLabel: string;
  videoBlobUrl: string | null;
  videoMimeType: string;
  pendingDownload: boolean;
  audioSourceMode: 'original' | 'synth';
}

interface DialogueCue {
  id: string;
  start: number;
  end: number;
  speaker: 'elgato' | 'assistant';
  speakerLabel: string;
  text: string;
  pitch: number;
  rate: number;
}

interface ElGatoRig {
  root: THREE.Group;
  hips: THREE.Group;
  torso: THREE.Group;
  neck: THREE.Group;
  head: THREE.Group;
  jaw: THREE.Group;
  mouthInterior: THREE.Mesh;
  leftBrow: THREE.Mesh;
  rightBrow: THREE.Mesh;
  leftEye: THREE.Group;
  rightEye: THREE.Group;
  leftLid: THREE.Mesh;
  rightLid: THREE.Mesh;
  leftShoulder: THREE.Group;
  leftElbow: THREE.Group;
  leftHand: THREE.Group;
  rightShoulder: THREE.Group;
  rightElbow: THREE.Group;
  rightHand: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
}

const DEFAULT_DURATION = 77.6;
const MEME_VIDEO_URL = `${(import.meta.env.BASE_URL || '/').replace(/\/?$/, '/')}assets/aistudio/videoplayback_f378d3f6.mp4`;

const DIALOGUE_CUES: DialogueCue[] = [
  {
    id: 'ai_1',
    start: 0.1,
    end: 3.4,
    speaker: 'assistant',
    speakerLabel: 'Assistente',
    text: 'Só que a build travou, o ShareX tá comendo 28 gigas.',
    pitch: 1.05,
    rate: 1.04,
  },
  {
    id: 'eg_1',
    start: 3.45,
    end: 6.1,
    speaker: 'elgato',
    speakerLabel: 'El Gato',
    text: 'Quem tá comendo 28 gigas?',
    pitch: 0.96,
    rate: 1.08,
  },
  {
    id: 'ai_2',
    start: 6.2,
    end: 9.5,
    speaker: 'assistant',
    speakerLabel: 'Assistente',
    text: 'O ShareX, é o programa de captura de tela.',
    pitch: 1.05,
    rate: 1.0,
  },
  {
    id: 'eg_2',
    start: 9.6,
    end: 12.6,
    speaker: 'elgato',
    speakerLabel: 'El Gato',
    text: 'Quem é o ShareX?!',
    pitch: 1.05,
    rate: 1.08,
  },
  {
    id: 'ai_3',
    start: 12.7,
    end: 16.6,
    speaker: 'assistant',
    speakerLabel: 'Assistente',
    text: 'É o ShareX, o app que tira print e grava a tela.',
    pitch: 1.04,
    rate: 1.0,
  },
  {
    id: 'eg_3',
    start: 16.7,
    end: 20.5,
    speaker: 'elgato',
    speakerLabel: 'El Gato',
    text: 'Quem instalou o ShareX no meu computador?!',
    pitch: 1.08,
    rate: 1.1,
  },
  {
    id: 'ai_4',
    start: 20.6,
    end: 23.0,
    speaker: 'assistant',
    speakerLabel: 'Assistente',
    text: 'Vou descobrir.',
    pitch: 1.02,
    rate: 0.98,
  },
  {
    id: 'eg_4',
    start: 28.4,
    end: 31.8,
    speaker: 'elgato',
    speakerLabel: 'El Gato',
    text: 'O SHAREX É UM VÍRUS?!',
    pitch: 1.18,
    rate: 1.12,
  },
  {
    id: 'ai_5',
    start: 31.9,
    end: 36.1,
    speaker: 'assistant',
    speakerLabel: 'Assistente',
    text: 'Não é vírus, é ferramenta de print. Só que comeu memória...',
    pitch: 1.04,
    rate: 1.02,
  },
  {
    id: 'eg_5',
    start: 36.15,
    end: 42.8,
    speaker: 'elgato',
    speakerLabel: 'El Gato',
    text: 'EU NUNCA QUIS! EU NUNCA QUIS SHAREX NO MEU COMPUTADOR! DELETA ELE AGORA!!',
    pitch: 1.22,
    rate: 1.14,
  },
  {
    id: 'ai_6',
    start: 42.9,
    end: 46.1,
    speaker: 'assistant',
    speakerLabel: 'Assistente',
    text: 'Isso remove de vez.',
    pitch: 1.02,
    rate: 0.98,
  },
  {
    id: 'eg_6',
    start: 46.2,
    end: 49.4,
    speaker: 'elgato',
    speakerLabel: 'El Gato',
    text: 'DELETA O SHAREX AGORA!!',
    pitch: 1.24,
    rate: 1.16,
  },
  {
    id: 'ai_7',
    start: 49.5,
    end: 60.2,
    speaker: 'assistant',
    speakerLabel: 'Assistente',
    text: 'Já tá no forno. Instalado em 8 de julho, de noite, com admin. Aberto desde 21 de novembro. Não desinstalei ainda.',
    pitch: 1.02,
    rate: 1.0,
  },
  {
    id: 'eg_7',
    start: 60.3,
    end: 64.1,
    speaker: 'elgato',
    speakerLabel: 'El Gato',
    text: 'POIS DESINSTALA AGORA!!',
    pitch: 1.25,
    rate: 1.15,
  },
  {
    id: 'ai_8',
    start: 64.2,
    end: 67.5,
    speaker: 'assistant',
    speakerLabel: 'Assistente',
    text: 'Desinstalando...',
    pitch: 1.02,
    rate: 0.96,
  },
  {
    id: 'eg_8',
    start: 67.6,
    end: 71.3,
    speaker: 'elgato',
    speakerLabel: 'El Gato',
    text: 'ISSO É COISA DO CLAUDE!!',
    pitch: 1.26,
    rate: 1.16,
  },
  {
    id: 'ai_9',
    start: 71.4,
    end: 72.7,
    speaker: 'assistant',
    speakerLabel: 'Assistente',
    text: 'Pode ser.',
    pitch: 1.02,
    rate: 1.0,
  },
  {
    id: 'eg_9',
    start: 72.8,
    end: 77.6,
    speaker: 'elgato',
    speakerLabel: 'El Gato',
    text: 'É CLARO! É ELE QUE FICA TIRANDO 10 MIL PRINT! É ELE, NÃO É EU!!',
    pitch: 1.22,
    rate: 1.16,
  },
];

// Reusable math temporaries
const _camPos = new THREE.Vector3();
const _camLook = new THREE.Vector3();

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / Math.max(1e-5, edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function easeInOut(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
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

export class ElGatoSherexTheater {
  private container: HTMLElement;
  private onTelemetry: (t: ElGatoTelemetry) => void;

  private videoW: number;
  private videoH: number;
  private resolutionLabel: string;

  private compositorCanvas: HTMLCanvasElement;
  private ctx2d: CanvasRenderingContext2D;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private envTexture: THREE.Texture | null = null;

  // Scene refs
  private rig!: ElGatoRig;
  private headsetLeftGlow!: THREE.Mesh;
  private headsetRightGlow!: THREE.Mesh;
  private monitorLight!: THREE.PointLight;
  private sideMonitorCanvas: HTMLCanvasElement;
  private sideMonitorCtx: CanvasRenderingContext2D;
  private sideMonitorTex!: THREE.CanvasTexture;
  private bgSpeakerRingL!: THREE.Mesh;
  private bgSpeakerRingR!: THREE.Mesh;

  // Source MP4 Audio Element (provides the authentic meme audio track!)
  private sourceAudioEl: HTMLVideoElement | null = null;
  private audioSourceMode: 'original' | 'synth' = 'original';
  private mediaElSourceNode: MediaElementAudioSourceNode | null = null;

  // Web Audio + Recording
  private audioCtx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private mediaAudioDest: MediaStreamAudioDestinationNode | null = null;
  private mediaRecorder: MediaRecorder | null = null;
  private recordedChunks: Blob[] = [];
  private videoBlobUrl: string | null = null;
  private videoMimeType = 'video/webm';
  private recordingState: ElGatoTelemetry['recordingState'] = 'idle';
  private recordingProgress = 0;
  private pendingDownload = false;

  // Playback
  private duration = DEFAULT_DURATION;
  private currentTime = 0;
  private isPlaying = false;
  private isMuted = false;
  private showSubtitles = true;
  private disposed = false;
  private frameId = 0;
  private lastTickMs = 0;
  private triggeredCueIds = new Set<string>();
  private triggeredSfxIds = new Set<string>();
  private lastTelemetryEmit = 0;

  private disposables: Array<{ dispose: () => void }> = [];

  constructor(container: HTMLElement, onTelemetry: (t: ElGatoTelemetry) => void) {
    this.container = container;
    this.onTelemetry = onTelemetry;

    const isMobileDevice =
      typeof window !== 'undefined' &&
      (window.matchMedia?.('(pointer: coarse)').matches ||
        window.innerWidth <= 900 ||
        /Android|iPhone|iPad|iPod/i.test(navigator.userAgent));

    // True Full HD 1080p on desktop for High-Res Download!
    this.videoW = isMobileDevice ? 1280 : 1920;
    this.videoH = isMobileDevice ? 720 : 1080;
    this.resolutionLabel = isMobileDevice ? '720p HD' : '1080p Full HD';

    this.compositorCanvas = document.createElement('canvas');
    this.compositorCanvas.width = this.videoW;
    this.compositorCanvas.height = this.videoH;
    this.compositorCanvas.className = 'w-full h-full object-contain bg-black';
    this.container.innerHTML = '';
    this.container.appendChild(this.compositorCanvas);

    const ctx2d = this.compositorCanvas.getContext('2d');
    if (!ctx2d) {
      throw new Error('Canvas 2D indisponível neste navegador.');
    }
    this.ctx2d = ctx2d;

    this.sideMonitorCanvas = document.createElement('canvas');
    this.sideMonitorCanvas.width = 512;
    this.sideMonitorCanvas.height = 320;
    this.sideMonitorCtx = this.sideMonitorCanvas.getContext('2d')!;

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

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: isMobileDevice ? 'default' : 'high-performance',
      preserveDrawingBuffer: true,
    });
    this.renderer.setSize(this.videoW, this.videoH, false);
    this.renderer.setPixelRatio(1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && !isMobileDevice;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x161920);
    this.scene.fog = new THREE.FogExp2(0x161920, 0.032);

    if (!isMobileDevice) {
      try {
        const pmrem = new THREE.PMREMGenerator(this.renderer);
        this.envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
        this.scene.environment = this.envTexture;
        pmrem.dispose();
      } catch {
        this.envTexture = null;
      }
    }

    this.camera = new THREE.PerspectiveCamera(42, this.videoW / this.videoH, 0.05, 80);

    this.buildLighting();
    this.buildStreamerStudio();
    this.buildElGatoCharacter();
    this.initSourceAudioElement();

    if (!this.isSoftwareGl) {
      try {
        this.renderer.compile(this.scene, this.camera);
      } catch {
        // ignore shader prewarm warning
      }
    }

    this.renderAtTime(0);
    this.emitTelemetry(true);
    this.startLoop();
  }

  private initSourceAudioElement() {
    try {
      const el = document.createElement('video');
      el.src = MEME_VIDEO_URL;
      el.preload = 'auto';
      el.playsInline = true;
      el.crossOrigin = 'anonymous';
      el.muted = false;
      el.volume = 1.0;

      el.addEventListener('loadedmetadata', () => {
        if (this.disposed) return;
        if (Number.isFinite(el.duration) && el.duration > 30) {
          this.duration = el.duration;
          this.emitTelemetry(true);
        }
      });

      el.addEventListener('error', () => {
        if (this.disposed) return;
        this.audioSourceMode = 'synth';
        this.emitTelemetry(true);
      });

      this.sourceAudioEl = el;
      this.audioSourceMode = 'original';
    } catch {
      this.audioSourceMode = 'synth';
    }
  }

  private buildLighting() {
    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x18181b, 0.72);
    this.scene.add(hemi);

    // Warm/neutral key light from front-left (matching streamer softbox!)
    const keyLight = new THREE.DirectionalLight(0xfff4e6, 1.55);
    keyLight.position.set(-2.4, 2.8, 3.2);
    if (!this.isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.bias = -0.0005;
    }
    this.scene.add(keyLight);

    // Cool fill light coming from the off-camera ShareX secondary monitor on viewer's left
    this.monitorLight = new THREE.PointLight(0x7dd3fc, 1.25, 4.5, 1.8);
    this.monitorLight.position.set(-1.35, 1.42, 0.75);
    this.scene.add(this.monitorLight);

    // Subtle rim light from right window
    const rimWindow = new THREE.DirectionalLight(0x60a5fa, 0.45);
    rimWindow.position.set(2.5, 2.2, -0.5);
    this.scene.add(rimWindow);
  }

  private buildStreamerStudio() {
    const studio = new THREE.Group();
    this.scene.add(studio);

    // Floor & Wall Plaster (grey-slate bedroom matching screenshot)
    const wallGrey = new THREE.MeshStandardMaterial({ color: 0x3f434a, roughness: 0.88, metalness: 0.04 });
    const darkWall = new THREE.MeshStandardMaterial({ color: 0x181b20, roughness: 0.9, metalness: 0.05 });
    const curtainMat = new THREE.MeshStandardMaterial({ color: 0x121418, roughness: 0.95, metalness: 0.02 });

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(12, 10),
      new THREE.MeshStandardMaterial({ color: 0x14161b, roughness: 0.85 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    studio.add(floor);

    // Back Wall (left side dark curtain + right side grey bedroom wall + white window)
    const backWallLeft = new THREE.Mesh(new THREE.BoxGeometry(4.4, 4.2, 0.16), darkWall);
    backWallLeft.position.set(-1.2, 2.1, -1.85);
    studio.add(backWallLeft);

    // Vertical draped acoustic curtains behind El Gato's left & center
    for (let i = 0; i < 6; i++) {
      const fold = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 3.6, 10), curtainMat);
      fold.position.set(-0.65 + i * 0.28, 1.85, -1.72 + (i % 2) * 0.05);
      studio.add(fold);
    }

    const backWallRight = new THREE.Mesh(new THREE.BoxGeometry(4.2, 4.2, 0.16), wallGrey);
    backWallRight.position.set(2.4, 2.1, -1.85);
    studio.add(backWallRight);

    // White-trimmed Night Window on the Right (exact iconic detail from the meme frame!)
    const windowGroup = new THREE.Group();
    windowGroup.position.set(1.85, 1.78, -1.73);
    const frameWhite = new THREE.MeshStandardMaterial({ color: 0xdce6f2, roughness: 0.35, metalness: 0.1 });
    const outerFrame = new THREE.Mesh(new THREE.BoxGeometry(1.75, 1.35, 0.08), frameWhite);
    windowGroup.add(outerFrame);

    const nightGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(1.56, 1.16),
      new THREE.MeshBasicMaterial({ color: 0x05080f })
    );
    nightGlass.position.z = 0.045;
    windowGroup.add(nightGlass);

    // Middle vertical divider bar + dim yellow street light bokeh dots outside
    const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.055, 1.22, 0.09), frameWhite);
    mullion.position.z = 0.025;
    windowGroup.add(mullion);

    const bokehColors = [0xfde047, 0xf59e0b, 0x93c5fd, 0xfef08a];
    [
      [-0.52, -0.36],
      [-0.4, -0.2],
      [0.35, -0.4],
      [0.48, -0.18],
    ].forEach(([bx, by], i) => {
      const dot = new THREE.Mesh(
        new THREE.CircleGeometry(0.022, 8),
        new THREE.MeshBasicMaterial({ color: bokehColors[i % bokehColors.length] })
      );
      dot.position.set(bx, by, 0.048);
      windowGroup.add(dot);
    });
    studio.add(windowGroup);

    // Bright Softbox Studio Light on Back-Left (creates the white glow behind right shoulder)
    const softboxStand = new THREE.Mesh(
      new THREE.CylinderGeometry(0.02, 0.02, 1.6, 8),
      new THREE.MeshStandardMaterial({ color: 0x1e293b })
    );
    softboxStand.position.set(-1.35, 0.8, -1.35);
    studio.add(softboxStand);

    const softboxFace = new THREE.Mesh(
      new THREE.PlaneGeometry(0.42, 0.52),
      new THREE.MeshBasicMaterial({ color: 0xf8fafc })
    );
    softboxFace.position.set(-1.25, 1.55, -1.3);
    softboxFace.rotation.y = 0.35;
    studio.add(softboxFace);

    // Two Round Green-Ring Speakers + Small Framed Picture on Back Shelf (Viewer Bottom-Left)
    const shelf = new THREE.Mesh(
      new THREE.BoxGeometry(1.4, 0.06, 0.48),
      new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.7 })
    );
    shelf.position.set(-1.35, 0.92, -1.4);
    studio.add(shelf);

    [-1.62, -1.26].forEach((sx, i) => {
      const spk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.11, 0.12, 16),
        new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.4, metalness: 0.6 })
      );
      spk.rotation.x = Math.PI / 2;
      spk.position.set(sx, 1.04, -1.32);
      studio.add(spk);

      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.085, 0.014, 8, 18),
        new THREE.MeshStandardMaterial({
          color: 0x4ade80,
          emissive: 0x22c55e,
          emissiveIntensity: 1.3,
        })
      );
      ring.position.set(sx, 1.04, -1.25);
      studio.add(ring);
      if (i === 0) this.bgSpeakerRingL = ring;
      else this.bgSpeakerRingR = ring;
    });

    // Small gold-framed photo next to speakers
    const miniFrame = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.3, 0.03),
      new THREE.MeshStandardMaterial({ color: 0xd6d3d1, roughness: 0.45 })
    );
    miniFrame.position.set(-0.98, 1.1, -1.32);
    miniFrame.rotation.y = 0.15;
    studio.add(miniFrame);

    // Desk in front of El Gato + Secondary Monitor angled on his Right (Viewer's Left!)
    const deskTop = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 0.06, 0.85),
      new THREE.MeshStandardMaterial({ color: 0x14171f, roughness: 0.45, metalness: 0.3 })
    );
    deskTop.position.set(-0.1, 0.72, 0.82);
    deskTop.receiveShadow = true;
    studio.add(deskTop);

    // Secondary Monitor (just on left edge of shot, tilted toward him!)
    this.sideMonitorTex = new THREE.CanvasTexture(this.sideMonitorCanvas);
    this.sideMonitorTex.colorSpace = THREE.SRGBColorSpace;
    this.disposables.push(this.sideMonitorTex);

    const sideMonGroup = new THREE.Group();
    sideMonGroup.position.set(-1.32, 1.18, 0.58);
    sideMonGroup.rotation.y = Math.PI * 0.42;

    const monBezel = new THREE.Mesh(
      new THREE.BoxGeometry(1.05, 0.64, 0.045),
      new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.3, metalness: 0.7 })
    );
    sideMonGroup.add(monBezel);

    const monScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.98, 0.57),
      new THREE.MeshBasicMaterial({ map: this.sideMonitorTex })
    );
    monScreen.position.z = 0.025;
    sideMonGroup.add(monScreen);
    studio.add(sideMonGroup);

    // DXRacer Black + Red Gaming Chair behind El Gato
    const chair = new THREE.Group();
    chair.position.set(0.02, 0, -0.06);
    const leatherBlack = new THREE.MeshStandardMaterial({ color: 0x111216, roughness: 0.62, metalness: 0.1 });
    const leatherRed = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.5, metalness: 0.15 });

    const chairPedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.055, 0.42, 10),
      new THREE.MeshStandardMaterial({ color: 0x09090b, metalness: 0.8 })
    );
    chairPedestal.position.y = 0.22;
    chair.add(chairPedestal);

    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.1, 0.52), leatherBlack);
    seat.position.set(0, 0.46, 0.02);
    chair.add(seat);

    const backrest = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.88, 0.1), leatherBlack);
    backrest.position.set(0, 0.94, -0.2);
    backrest.rotation.x = -0.1;
    backrest.castShadow = true;
    chair.add(backrest);

    // Signature curved wing shoulder bolsters + red accents (just visible behind El Gato's shoulders!)
    [-0.27, 0.27].forEach((bx, idx) => {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.72, 0.14), leatherBlack);
      wing.position.set(bx, 0.98, -0.16);
      wing.rotation.y = idx === 0 ? 0.28 : -0.28;
      wing.rotation.x = -0.1;
      chair.add(wing);

      const redStripe = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.64, 0.15), leatherRed);
      redStripe.position.set(bx * 0.94, 0.98, -0.14);
      redStripe.rotation.y = idx === 0 ? 0.28 : -0.28;
      redStripe.rotation.x = -0.1;
      chair.add(redStripe);
    });

    // Red embroidered headrest logo accent ("DXR" style red bar)
    const headrestPad = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.08), leatherBlack);
    headrestPad.position.set(0, 1.44, -0.19);
    chair.add(headrestPad);

    const logoDot = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.045, 0.09), leatherRed);
    logoDot.position.set(0.16, 1.24, -0.14);
    chair.add(logoDot);

    studio.add(chair);
  }

  private buildElGatoCharacter() {
    const root = new THREE.Group();
    root.position.set(0.02, 0.49, 0.06);

    const skinMat = new THREE.MeshStandardMaterial({ color: 0xc89572, roughness: 0.65, metalness: 0.04 });
    const shirtMat = new THREE.MeshStandardMaterial({ color: 0x161920, roughness: 0.8, metalness: 0.05 });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x1b1817, roughness: 0.9, metalness: 0.02 });
    const whiteHeadsetMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.28,
      metalness: 0.18,
    });
    const cyanGlowMat = new THREE.MeshStandardMaterial({
      color: 0xa5f3fc,
      emissive: 0x38bdf8,
      emissiveIntensity: 2.2,
      roughness: 0.15,
    });

    const hips = new THREE.Group();
    root.add(hips);

    // Seated thighs
    const leftLeg = new THREE.Group();
    leftLeg.position.set(-0.13, 0.04, 0.08);
    const thighMeshL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.44), shirtMat);
    thighMeshL.position.set(0, 0, 0.2);
    leftLeg.add(thighMeshL);
    hips.add(leftLeg);

    const rightLeg = new THREE.Group();
    rightLeg.position.set(0.13, 0.04, 0.08);
    const thighMeshR = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.44), shirtMat);
    thighMeshR.position.set(0, 0, 0.2);
    rightLeg.add(thighMeshR);
    hips.add(rightLeg);

    // Torso (Black V-neck sweater/cardigan!)
    const torso = new THREE.Group();
    torso.position.set(0, 0.08, 0);
    hips.add(torso);

    const chest = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.48, 0.24), shirtMat);
    chest.position.y = 0.25;
    chest.castShadow = true;
    torso.add(chest);

    // Skin V-neck cutout triangle on chest
    const vNeck = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.2, 3), skinMat);
    vNeck.rotation.z = Math.PI;
    vNeck.scale.set(1.0, 1.0, 0.25);
    vNeck.position.set(0, 0.41, 0.118);
    torso.add(vNeck);

    // Neck
    const neck = new THREE.Group();
    neck.position.set(0, 0.5, 0.01);
    torso.add(neck);

    const neckCyl = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.075, 0.14, 12), skinMat);
    neckCyl.position.y = 0.05;
    neck.add(neckCyl);

    // Head
    const head = new THREE.Group();
    head.position.set(0, 0.11, 0);
    neck.add(head);

    // Slightly elongated expressive cartoon-realistic head
    const cranium = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.29, 0.26), skinMat);
    cranium.position.y = 0.145;
    cranium.castShadow = true;
    head.add(cranium);

    // Nose bridge
    const nose = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.065, 0.045), skinMat);
    nose.position.set(0, 0.135, 0.14);
    head.add(nose);

    // Dark Curly/Wavy Hair Top (El Gato style!)
    const hairCrown = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.095, 0.27), hairMat);
    hairCrown.position.set(0, 0.305, -0.01);
    head.add(hairCrown);
    [
      [-0.08, 0.355, 0.04, 0.11, 0.07],
      [0.0, 0.365, 0.06, 0.13, 0.08],
      [0.08, 0.35, 0.03, 0.1, 0.06],
      [-0.04, 0.34, -0.06, 0.14, 0.07],
    ].forEach(([hx, hy, hz, hw, hh]) => {
      const tuft = new THREE.Mesh(new THREE.BoxGeometry(hw, hh, 0.11), hairMat);
      tuft.position.set(hx, hy, hz);
      tuft.rotation.z = (hx - 0.01) * 1.1;
      head.add(tuft);
    });

    // Sideburns
    [-0.125, 0.125].forEach((sx) => {
      const sb = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.12, 0.08), hairMat);
      sb.position.set(sx, 0.21, 0.02);
      head.add(sb);
    });

    // Eyes (White sclera + dark pupil + blinking upper eyelid!)
    const makeEye = (ex: number) => {
      const eg = new THREE.Group();
      eg.position.set(ex, 0.185, 0.131);
      const sclera = new THREE.Mesh(
        new THREE.BoxGeometry(0.048, 0.032, 0.012),
        new THREE.MeshBasicMaterial({ color: 0xf8fafc })
      );
      eg.add(sclera);
      const pupil = new THREE.Mesh(
        new THREE.BoxGeometry(0.024, 0.024, 0.015),
        new THREE.MeshBasicMaterial({ color: 0x18100c })
      );
      pupil.position.z = 0.002;
      eg.add(pupil);
      const lid = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.036, 0.018), skinMat);
      lid.position.set(0, 0.018, 0.003);
      lid.scale.y = 0.05;
      eg.add(lid);
      head.add(eg);
      return { group: eg, lid };
    };
    const leftEye = makeEye(-0.054);
    const rightEye = makeEye(0.054);

    // Expressive Eyebrows
    const leftBrow = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.015, 0.02), hairMat);
    leftBrow.position.set(-0.054, 0.222, 0.134);
    head.add(leftBrow);

    const rightBrow = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.015, 0.02), hairMat);
    rightBrow.position.set(0.054, 0.222, 0.134);
    head.add(rightBrow);

    // Articulated Jaw & Mouth
    const mouthInterior = new THREE.Mesh(
      new THREE.BoxGeometry(0.072, 0.012, 0.025),
      new THREE.MeshBasicMaterial({ color: 0x2a0808 })
    );
    mouthInterior.position.set(0, 0.07, 0.125);
    head.add(mouthInterior);

    const jaw = new THREE.Group();
    jaw.position.set(0, 0.062, 0.128);
    const lowerLip = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.022, 0.028), skinMat);
    jaw.add(lowerLip);
    head.add(jaw);

    // Logitech G733 Style White Wireless Gaming Headset with Glowing Cyan Edge Bars!
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.019, 10, 24, Math.PI), whiteHeadsetMat);
    band.position.set(0, 0.195, -0.01);
    head.add(band);

    const foamBand = new THREE.Mesh(
      new THREE.TorusGeometry(0.145, 0.012, 8, 20, Math.PI),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 })
    );
    foamBand.position.set(0, 0.195, -0.01);
    head.add(foamBand);

    const makeEarCup = (cx: number) => {
      const cup = new THREE.Group();
      cup.position.set(cx, 0.155, -0.01);
      const shell = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.16, 0.13), whiteHeadsetMat);
      cup.add(shell);
      const pad = new THREE.Mesh(
        new THREE.BoxGeometry(0.028, 0.14, 0.11),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 })
      );
      pad.position.x = cx > 0 ? -0.036 : 0.036;
      cup.add(pad);
      // Glowing vertical RGB cyan strip on front edge of white earcup!
      const glowStrip = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.13, 0.022), cyanGlowMat);
      glowStrip.position.set(cx > 0 ? 0.018 : -0.018, 0, 0.068);
      cup.add(glowStrip);
      head.add(cup);
      return glowStrip;
    };
    this.headsetLeftGlow = makeEarCup(-0.155);
    this.headsetRightGlow = makeEarCup(0.155);

    // Arms (long dark sleeves + hands for emphatic Meme Gestures!)
    const makeArm = (side: -1 | 1) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 0.255, 0.44, 0.0);
      torso.add(shoulder);

      const upperArm = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.26, 0.11), shirtMat);
      upperArm.position.y = -0.11;
      upperArm.castShadow = true;
      shoulder.add(upperArm);

      const elbow = new THREE.Group();
      elbow.position.set(0, -0.23, 0);
      shoulder.add(elbow);

      const forearm = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.23, 0.095), shirtMat);
      forearm.position.y = -0.1;
      elbow.add(forearm);

      const hand = new THREE.Group();
      hand.position.set(0, -0.22, 0);
      const palm = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.09, 0.065), skinMat);
      palm.position.y = -0.03;
      hand.add(palm);
      elbow.add(hand);

      return { shoulder, elbow, hand };
    };
    const lArm = makeArm(-1);
    const rArm = makeArm(1);

    this.scene.add(root);
    this.rig = {
      root,
      hips,
      torso,
      neck,
      head,
      jaw,
      mouthInterior,
      leftBrow,
      rightBrow,
      leftEye: leftEye.group,
      rightEye: rightEye.group,
      leftLid: leftEye.lid,
      rightLid: rightEye.lid,
      leftShoulder: lArm.shoulder,
      leftElbow: lArm.elbow,
      leftHand: lArm.hand,
      rightShoulder: rArm.shoulder,
      rightElbow: rArm.elbow,
      rightHand: rArm.hand,
      leftLeg,
      rightLeg,
    };
  }

  private paintSideMonitor(t: number) {
    const ctx = this.sideMonitorCtx;
    const w = 512;
    const h = 320;

    // Dark Task Manager / Windows Resource Monitor + Claude Window
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, w, h);

    // Header Bar
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, w, 34);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('Gerenciador de Tarefas · Memória', 14, 22);

    // ShareX Memory Usage Bar (spiking to 28 GB before t=66, then uninstalling!)
    const isUninstalling = t >= 64.2 && t < 67.6;
    const isRemoved = t >= 67.6;
    const ramPct = isRemoved ? 0.04 : isUninstalling ? 0.35 : 0.93 + Math.sin(t * 5) * 0.03;

    ctx.fillStyle = '#1e293b';
    drawRoundedRect(ctx, 18, 52, w - 36, 94, 10);
    ctx.fill();

    ctx.fillStyle = isRemoved ? '#4ade80' : '#ef4444';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText(
      isRemoved
        ? 'ShareX.exe · DESINSTALADO'
        : isUninstalling
        ? 'ShareX.exe · Desinstalando...'
        : 'ShareX.exe · 28.0 GB RAM',
      34,
      86
    );

    // Progress Bar
    ctx.fillStyle = '#09090b';
    drawRoundedRect(ctx, 34, 102, w - 68, 24, 6);
    ctx.fill();

    ctx.fillStyle = isRemoved ? '#22c55e' : isUninstalling ? '#f59e0b' : '#ef4444';
    drawRoundedRect(ctx, 36, 104, (w - 72) * ramPct, 20, 5);
    ctx.fill();

    // Claude / Assistant Chat Window below
    ctx.fillStyle = '#18181b';
    drawRoundedRect(ctx, 18, 162, w - 36, 138, 10);
    ctx.fill();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText('CLAUDE · TERMINAL', 34, 188);

    const cue = this.getActiveDialogue(t);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 16px sans-serif';
    if (cue && cue.speaker === 'assistant') {
      ctx.fillText(cue.text.slice(0, 42), 34, 224);
      if (cue.text.length > 42) {
        ctx.fillText(cue.text.slice(42, 84), 34, 250);
      }
    } else if (t >= 67.6) {
      ctx.fillStyle = '#facc15';
      ctx.fillText('10.000 prints encontrados na pasta!', 34, 226);
    } else {
      ctx.fillStyle = '#94a3b8';
      ctx.fillText('Monitorando processos ativos...', 34, 226);
    }

    this.sideMonitorTex.needsUpdate = true;
  }

  private computePerformanceAt(t: number) {
    // Choreographed frame-by-frame to match videoplayback_f378d3f6.mp4!
    let headYaw = 0.04;
    let headPitch = 0.02;
    let headRoll = -0.04;
    let torsoPitch = 0.02;
    let torsoYaw = 0.0;
    let browHeight = 0; // + raised, - lowered
    let browTilt = 0; // + worried/incredulous, - angry V-furrow
    let eyeScale = 1.0;
    let jawOpen = 0.0;
    let leftArmUp = 0.0;
    let rightArmUp = 0.0;
    let armsSpread = 0.0;
    let camZoom = 0.0;
    let camShake = 0.0;

    // 0.0 -> 3.4: Calm listening, slight brow furrow at 2.3s ("28 gigas")
    if (t < 3.45) {
      headYaw = 0.04 - smoothstep(2.4, 3.45, t) * 0.42;
      headRoll = -0.08;
      browHeight = -smoothstep(2.2, 3.3, t) * 0.008;
    }
    // 3.45 -> 9.55: Turns left at second monitor ("Quem tá comendo 28 gigas?" + listening)
    else if (t < 9.55) {
      headYaw = -0.62;
      headPitch = -0.02;
      browHeight = 0.008;
      browTilt = 0.16;
      if (t >= 3.45 && t < 6.1) {
        jawOpen = 0.36 * Math.abs(Math.sin((t - 3.45) * 14));
      } else {
        jawOpen = 0.08;
      }
    }
    // 9.55 -> 16.6: Turns front incredulous ("Quem é o ShareX?!") then back to monitor
    else if (t < 16.65) {
      const lookBack = smoothstep(13.2, 14.3, t);
      headYaw = THREE.MathUtils.lerp(0.03, -0.58, lookBack);
      browHeight = 0.015;
      browTilt = 0.28;
      eyeScale = 1.12;
      if (t >= 9.6 && t < 12.6) {
        jawOpen = 0.52 * Math.abs(Math.sin((t - 9.6) * 13));
        torsoPitch = 0.06;
      }
      if (t >= 16.1) {
        // Raises left hand beside headset ("Quem instalou...")
        leftArmUp = smoothstep(16.1, 16.65, t) * 0.9;
      }
    }
    // 16.65 -> 20.6: Both arms spread wide, front shout ("Quem instalou o ShareX no meu computador?!")
    else if (t < 20.6) {
      headYaw = 0.02 - smoothstep(19.6, 20.6, t) * 0.62;
      torsoPitch = 0.12;
      armsSpread = 0.85 * Math.sin(clamp01((t - 16.65) / 3.8) * Math.PI);
      leftArmUp = 0.72 * (1 - smoothstep(18.0, 20.4, t));
      rightArmUp = 0.58 * (1 - smoothstep(18.2, 20.4, t));
      browHeight = 0.018;
      browTilt = 0.22;
      jawOpen = 0.58 * Math.abs(Math.sin((t - 16.65) * 14));
      camZoom = 0.18;
    }
    // 20.6 -> 28.4: Frozen stare sideways waiting for scan chime ("Vou descobrir." + scan jingle)
    else if (t < 28.4) {
      headYaw = -0.64;
      torsoYaw = -0.14;
      headPitch = 0.04;
      browHeight = 0.004;
      jawOpen = 0.03;
    }
    // 28.4 -> 36.1: "O ShareX é um vírus?!" + assistant reply
    else if (t < 36.15) {
      headYaw = -0.62;
      torsoYaw = -0.12;
      torsoPitch = 0.11;
      browHeight = 0.02;
      eyeScale = 1.22;
      if (t < 31.8) {
        jawOpen = 0.78 * Math.abs(Math.sin((t - 28.4) * 15));
        camZoom = 0.35;
      } else {
        jawOpen = 0.05;
        headYaw = -0.5 + Math.sin(t * 1.8) * 0.08;
      }
    }
    // 36.15 -> 42.9: Iconic meltdown scream ("EU NUNCA QUIS! DELETA ELE AGORA!!")
    else if (t < 42.9) {
      const turnToCam = smoothstep(37.6, 38.6, t);
      headYaw = THREE.MathUtils.lerp(-0.56, 0.02, turnToCam);
      torsoYaw = THREE.MathUtils.lerp(-0.1, 0.0, turnToCam);
      torsoPitch = THREE.MathUtils.lerp(0.08, -0.14, smoothstep(39.4, 41.2, t));
      browHeight = -0.012;
      browTilt = -0.45;
      eyeScale = 1.25;
      jawOpen = 0.92 * (0.45 + 0.55 * Math.abs(Math.sin((t - 36.15) * 16)));
      armsSpread = 0.95;
      leftArmUp = 0.75;
      rightArmUp = 0.75;
      camZoom = 0.42 + smoothstep(39.5, 41.5, t) * 0.35;
      camShake = t >= 39.2 ? 0.016 : 0.005;
    }
    // 42.9 -> 46.2: "Isso remove de vez." Exhausted drop & sigh
    else if (t < 46.2) {
      headYaw = 0.04;
      headPitch = 0.22 * Math.sin(clamp01((t - 43.3) / 2.8) * Math.PI);
      torsoPitch = 0.06;
      browHeight = -0.005;
      browTilt = -0.18;
      jawOpen = 0.02;
      camZoom = 0.12;
    }
    // 46.2 -> 49.5: "DELETA O SHAREX AGORA!!"
    else if (t < 49.5) {
      headYaw = 0.0;
      headPitch = -0.04;
      torsoPitch = 0.16;
      browHeight = -0.014;
      browTilt = -0.52;
      eyeScale = 1.26;
      jawOpen = 0.96 * (0.4 + 0.6 * Math.abs(Math.sin((t - 46.2) * 18)));
      leftArmUp = 0.65;
      rightArmUp = 0.65;
      armsSpread = 0.7;
      camZoom = 0.52;
      camShake = 0.02;
    }
    // 49.5 -> 60.25: THE ICONIC 10s DEADPAN STARE while assistant lists July 8 / Nov 21!
    else if (t < 60.25) {
      headYaw = 0.01;
      headPitch = 0.01;
      torsoPitch = 0.01;
      const creep = smoothstep(50.0, 59.5, t);
      browHeight = 0.014 + creep * 0.01;
      browTilt = 0.15;
      eyeScale = 1.15 + creep * 0.08;
      jawOpen = 0.0;
      camZoom = 0.28 + creep * 0.24;
    }
    // 60.25 -> 64.2: "POIS DESINSTALA AGORA!!"
    else if (t < 64.2) {
      const rockBack = smoothstep(60.25, 61.1, t);
      headPitch = -0.18 * (1 - smoothstep(61.1, 62.3, t)) + 0.06;
      torsoPitch = -0.14 * rockBack + 0.26 * smoothstep(61.1, 62.0, t);
      browHeight = -0.014;
      browTilt = -0.55;
      eyeScale = 1.3;
      jawOpen = 0.98 * (0.45 + 0.55 * Math.abs(Math.sin((t - 60.25) * 17)));
      armsSpread = 0.85;
      leftArmUp = 0.8;
      rightArmUp = 0.8;
      camZoom = 0.58;
      camShake = 0.024;
    }
    // 64.2 -> 67.6: "Desinstalando..." + relief turn sideways + ding!
    else if (t < 67.6) {
      headYaw = -0.58 * easeInOut(clamp01((t - 64.3) / 0.8));
      torsoPitch = 0.02;
      browHeight = 0.005;
      jawOpen = 0.02;
      camZoom = 0.15;
    }
    // 67.6 -> 72.7: "ISSO É COISA DO CLAUDE!!" + "Pode ser."
    else if (t < 72.7) {
      const snap = smoothstep(67.6, 68.0, t);
      headYaw = THREE.MathUtils.lerp(-0.55, 0.02, snap);
      torsoPitch = t < 71.3 ? 0.14 : 0.04;
      browHeight = t < 71.3 ? 0.02 : 0.012;
      browTilt = t < 71.3 ? -0.35 : 0.12;
      eyeScale = 1.32;
      jawOpen = t < 71.3 ? 0.9 * Math.abs(Math.sin((t - 67.6) * 16)) : 0.04;
      leftArmUp = t < 71.3 ? 0.72 : 0.1;
      rightArmUp = t < 71.3 ? 0.72 : 0.1;
      camZoom = t < 71.3 ? 0.55 : 0.25;
      camShake = t < 71.3 ? 0.018 : 0.0;
    }
    // 72.7 -> 77.6: Finale "É CLARO! É ELE QUE FICA TIRANDO 10 MIL PRINT! É ELE, NÃO É EU!!"
    else {
      headYaw = Math.sin((t - 72.7) * 5.2) * 0.14;
      torsoPitch = 0.15;
      browHeight = -0.012;
      browTilt = -0.45;
      eyeScale = 1.24;
      jawOpen = 0.88 * Math.abs(Math.sin((t - 72.7) * 17));
      armsSpread = 0.9 + Math.sin(t * 10) * 0.2;
      leftArmUp = 0.78 + Math.sin(t * 11) * 0.24;
      rightArmUp = 0.78 + Math.cos(t * 11) * 0.24;
      camZoom = 0.45;
      camShake = 0.015;
    }

    // Natural eye blinking (suppressed during deadpan stare except once around t=55.0)
    const blinkCycle = t % 3.6;
    const isStare = t >= 49.5 && t <= 60.25;
    const doBlink = isStare
      ? t > 55.0 && t < 55.16
      : blinkCycle > 3.44;
    const blinkFactor = doBlink ? 1.0 : 0.05;

    return {
      headYaw,
      headPitch,
      headRoll,
      torsoPitch,
      torsoYaw,
      browHeight,
      browTilt,
      eyeScale,
      jawOpen,
      leftArmUp,
      rightArmUp,
      armsSpread,
      camZoom,
      camShake,
      blinkFactor,
    };
  }

  private renderAtTime(t: number) {
    this.currentTime = Math.max(0, Math.min(this.duration, t));
    const p = this.computePerformanceAt(this.currentTime);

    // Apply body & facial animation to El Gato 3D Rig
    this.rig.torso.rotation.set(p.torsoPitch, p.torsoYaw, 0);
    this.rig.head.rotation.set(p.headPitch, p.headYaw, p.headRoll);

    // Eyebrows & Eyes
    this.rig.leftBrow.position.y = 0.222 + p.browHeight;
    this.rig.rightBrow.position.y = 0.222 + p.browHeight;
    this.rig.leftBrow.rotation.z = p.browTilt;
    this.rig.rightBrow.rotation.z = -p.browTilt;

    this.rig.leftEye.scale.set(1, p.eyeScale, 1);
    this.rig.rightEye.scale.set(1, p.eyeScale, 1);
    this.rig.leftLid.scale.y = p.blinkFactor;
    this.rig.rightLid.scale.y = p.blinkFactor;

    // Jaw & Mouth opening
    this.rig.jaw.position.y = 0.062 - p.jawOpen * 0.028;
    this.rig.mouthInterior.scale.y = 0.5 + p.jawOpen * 3.4;
    this.rig.mouthInterior.position.y = 0.072 - p.jawOpen * 0.011;

    // Arms & Expressive Hand Gestures
    this.rig.leftShoulder.rotation.set(-0.55 - p.leftArmUp * 0.85, 0, -0.14 - p.armsSpread * 0.35);
    this.rig.leftElbow.rotation.set(-1.05 + p.leftArmUp * 0.45, 0, 0.15);

    this.rig.rightShoulder.rotation.set(-0.55 - p.rightArmUp * 0.85, 0, 0.14 + p.armsSpread * 0.35);
    this.rig.rightElbow.rotation.set(-1.05 + p.rightArmUp * 0.45, 0, -0.15);

    // Headset cyan glow pulse + Monitor light reacting to head turn
    const pulse = 1.9 + Math.sin(this.currentTime * 3.2) * 0.35;
    (this.headsetLeftGlow.material as THREE.MeshStandardMaterial).emissiveIntensity = pulse;
    (this.headsetRightGlow.material as THREE.MeshStandardMaterial).emissiveIntensity = pulse;
    this.monitorLight.intensity = 1.15 + Math.sin(this.currentTime * 9) * 0.18;

    this.paintSideMonitor(this.currentTime);

    // Webcam Perspective Framing (matches exact composition of the meme video!)
    const shakeX = p.camShake > 0 ? Math.sin(this.currentTime * 46) * p.camShake : 0;
    const shakeY = p.camShake > 0 ? Math.cos(this.currentTime * 53) * p.camShake : 0;
    const zDist = 1.72 - p.camZoom * 0.42;

    _camPos.set(0.05 + shakeX, 1.32 + shakeY, zDist);
    _camLook.set(0.05, 1.24, -0.05);
    this.camera.position.copy(_camPos);
    this.camera.lookAt(_camLook);

    this.renderer.render(this.scene, this.camera);
    this.compositeOverlay(this.currentTime);
  }

  private compositeOverlay(t: number) {
    const ctx = this.ctx2d;
    const W = this.videoW;
    const H = this.videoH;

    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(this.renderer.domElement, 0, 0, W, H);

    // Subtle webcam vignette matching streamer room mood
    const vig = ctx.createRadialGradient(W * 0.5, H * 0.5, H * 0.32, W * 0.5, H * 0.5, W * 0.72);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.42)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);

    // Top-right HUD Pill inside video: ShareX RAM Status Widget (clean visual storytelling!)
    const isUninstalling = t >= 64.2 && t < 67.6;
    const isRemoved = t >= 67.6;
    const pillScale = W / 1920;

    ctx.save();
    ctx.scale(pillScale, pillScale);

    ctx.fillStyle = 'rgba(9, 11, 16, 0.84)';
    drawRoundedRect(ctx, 1920 - 405, 36, 368, 72, 14);
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = isRemoved ? '#22c55e' : isUninstalling ? '#f59e0b' : '#ef4444';
    ctx.stroke();

    ctx.fillStyle = isRemoved ? '#4ade80' : isUninstalling ? '#fbbf24' : '#f87171';
    ctx.font = 'bold 20px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(
      isRemoved
        ? 'ShareX · REMOVIDO (0 GB)'
        : isUninstalling
        ? 'ShareX · Desinstalando...'
        : 'ShareX · 28.0 GB RAM',
      1920 - 384,
      68
    );

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 15px monospace';
    ctx.fillText(
      t >= 67.6
        ? 'CLAUDE: 10.000 PRINTS'
        : t >= 49.5
        ? 'Instalado: 08 Jul · Aberto: 21 Nov'
        : 'Captura de Tela · Build Travada',
      1920 - 384,
      94
    );

    // Meme Subtitles at bottom when enabled
    if (this.showSubtitles) {
      const cue = this.getActiveDialogue(t);
      if (cue) {
        const isElGato = cue.speaker === 'elgato';
        const fade = Math.min(clamp01((t - cue.start) / 0.14), clamp01((cue.end - t) / 0.14));
        ctx.globalAlpha = fade;

        ctx.font = 'bold 34px sans-serif';
        const maxTextW = 1320;
        // Wrap onto max 2 lines cleanly
        const words = cue.text.split(' ');
        const lines: string[] = [];
        let curLine = '';
        for (const w of words) {
          const test = curLine ? `${curLine} ${w}` : w;
          if (ctx.measureText(test).width > maxTextW && curLine) {
            lines.push(curLine);
            curLine = w;
          } else {
            curLine = test;
          }
        }
        if (curLine) lines.push(curLine);

        const boxH = lines.length > 1 ? 128 : 88;
        const boxW = 1420;
        const boxX = (1920 - boxW) / 2;
        const boxY = 1080 - boxH - 42;

        ctx.fillStyle = 'rgba(9, 10, 14, 0.88)';
        drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 16);
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = isElGato ? '#f59e0b' : '#38bdf8';
        ctx.stroke();

        // Speaker Tag
        ctx.fillStyle = isElGato ? '#f59e0b' : '#38bdf8';
        ctx.font = '900 18px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(cue.speakerLabel.toUpperCase(), 960, boxY - 12);

        // Spoken Line
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 34px sans-serif';
        lines.forEach((ln, idx) => {
          ctx.fillText(ln, 960, boxY + 52 + idx * 44);
        });
      }
    }

    ctx.restore();
  }

  private getActiveDialogue(t: number): DialogueCue | null {
    return DIALOGUE_CUES.find((c) => t >= c.start && t <= c.end) ?? null;
  }

  private ensureAudioPipeline() {
    if (this.audioCtx) {
      if (this.audioCtx.state === 'suspended') {
        void this.audioCtx.resume().catch(() => {});
      }
      return;
    }

    const AC =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;

    const ctx = new AC();
    const master = ctx.createGain();
    master.gain.value = this.isMuted ? 0 : 1.0;

    const dest = ctx.createMediaStreamDestination();
    master.connect(ctx.destination);
    master.connect(dest);

    this.audioCtx = ctx;
    this.masterGain = master;
    this.mediaAudioDest = dest;

    // Route the real video playback audio into Web Audio + MediaRecorder!
    if (this.sourceAudioEl && !this.mediaElSourceNode) {
      try {
        const node = ctx.createMediaElementSource(this.sourceAudioEl);
        node.connect(master);
        this.mediaElSourceNode = node;
        this.audioSourceMode = 'original';
      } catch {
        this.audioSourceMode = 'synth';
      }
    }
  }

  private triggerSynthFallbackAudio(t: number) {
    if (this.audioSourceMode !== 'synth') return;

    for (const cue of DIALOGUE_CUES) {
      if (t >= cue.start && t <= cue.start + 0.35 && !this.triggeredCueIds.has(cue.id)) {
        this.triggeredCueIds.add(cue.id);
        if (!this.isMuted && typeof window !== 'undefined' && 'speechSynthesis' in window) {
          try {
            window.speechSynthesis.cancel();
            const utter = new SpeechSynthesisUtterance(cue.text);
            utter.lang = 'pt-BR';
            utter.pitch = cue.pitch;
            utter.rate = cue.rate;
            window.speechSynthesis.speak(utter);
          } catch {
            // ignore TTS fallback errors
          }
        }
      }
    }

    // Play notification ding chimes in synth mode
    if (
      ((t >= 26.2 && t <= 26.6) || (t >= 67.2 && t <= 67.55)) &&
      !this.triggeredSfxIds.has(t < 40 ? 'scan_chime' : 'win_ding')
    ) {
      this.triggeredSfxIds.add(t < 40 ? 'scan_chime' : 'win_ding');
      this.playChimeSfx();
    }
  }

  private playChimeSfx() {
    if (!this.audioCtx || !this.masterGain) return;
    const now = this.audioCtx.currentTime;
    [523.25, 659.25, 783.99].forEach((freq, i) => {
      if (!this.audioCtx || !this.masterGain) return;
      const osc = this.audioCtx.createOscillator();
      const gain = this.audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.09);
      gain.gain.setValueAtTime(0.0001, now + i * 0.09);
      gain.gain.linearRampToValueAtTime(0.16, now + i * 0.09 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.09 + 0.35);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now + i * 0.09);
      osc.stop(now + i * 0.09 + 0.38);
    });
  }

  private startRecordingCapture() {
    if (this.recordingState === 'recording') return;
    if (typeof MediaRecorder === 'undefined' || !this.compositorCanvas.captureStream) {
      this.recordingState = 'unsupported';
      this.emitTelemetry(true);
      return;
    }

    this.ensureAudioPipeline();
    try {
      const fps = this.videoW >= 1920 ? 30 : 30;
      const videoStream = this.compositorCanvas.captureStream(fps);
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
                // High bitrate (10 Mbps for 1080p Full HD, 4 Mbps for 720p)
                videoBitsPerSecond: this.videoW >= 1920 ? 10_000_000 : 4_000_000,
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

      rec.start(200);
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
    a.download = `elgato-sherex-3d-${this.videoH}p.${ext}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return true;
  }

  public requestHighResDownload() {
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

  public downloadHighResSnapshot(): void {
    this.compositorCanvas.toBlob(
      (blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `elgato-sherex-frame-${this.videoW}x${this.videoH}.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      },
      'image/png',
      1.0
    );
  }

  public restartAndRecord() {
    this.currentTime = 0;
    this.triggeredCueIds.clear();
    this.triggeredSfxIds.clear();
    if (this.sourceAudioEl) {
      this.sourceAudioEl.currentTime = 0;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    this.renderAtTime(0);
    this.startRecordingCapture();
    void this.play(false);
  }

  public async play(autoRecordIfIdle = true) {
    this.ensureAudioPipeline();
    if (this.currentTime >= this.duration - 0.08) {
      this.currentTime = 0;
      this.triggeredCueIds.clear();
      this.triggeredSfxIds.clear();
      if (this.sourceAudioEl) this.sourceAudioEl.currentTime = 0;
    }
    if (autoRecordIfIdle && this.recordingState === 'idle' && this.currentTime < 0.25) {
      this.startRecordingCapture();
    }
    if (this.sourceAudioEl && this.audioSourceMode === 'original') {
      try {
        if (Math.abs(this.sourceAudioEl.currentTime - this.currentTime) > 0.15) {
          this.sourceAudioEl.currentTime = this.currentTime;
        }
        await this.sourceAudioEl.play();
      } catch {
        // Autoplay or audio decode failed — switch smoothly to synth fallback
        this.audioSourceMode = 'synth';
      }
    }
    this.isPlaying = true;
    this.lastTickMs = performance.now();
    this.emitTelemetry(true);
  }

  public pause() {
    this.isPlaying = false;
    this.sourceAudioEl?.pause();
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
    this.triggeredCueIds.clear();
    this.triggeredSfxIds.clear();
    if (this.sourceAudioEl) this.sourceAudioEl.currentTime = 0;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    this.renderAtTime(0);
    void this.play(this.recordingState === 'idle');
  }

  public seek(seconds: number) {
    this.currentTime = Math.max(0, Math.min(this.duration, seconds));
    this.triggeredCueIds.clear();
    this.triggeredSfxIds.clear();
    DIALOGUE_CUES.forEach((c) => {
      if (c.start < this.currentTime - 0.3) this.triggeredCueIds.add(c.id);
    });
    if (this.sourceAudioEl) {
      this.sourceAudioEl.currentTime = this.currentTime;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    this.renderAtTime(this.currentTime);
    this.emitTelemetry(true);
  }

  public setMuted(muted: boolean) {
    this.isMuted = muted;
    if (this.masterGain && this.audioCtx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 1.0, this.audioCtx.currentTime, 0.02);
    }
    if (muted && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    this.emitTelemetry(true);
  }

  public setShowSubtitles(show: boolean) {
    this.showSubtitles = show;
    this.renderAtTime(this.currentTime);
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
          this.frameId = window.setTimeout(poll, 8);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 32);
        }
      };
      this.frameId = window.setTimeout(poll, 8);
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
        // Lock timeline to exact video audio time when original audio is playing!
        if (
          this.sourceAudioEl &&
          this.audioSourceMode === 'original' &&
          !this.sourceAudioEl.paused &&
          Number.isFinite(this.sourceAudioEl.currentTime)
        ) {
          this.currentTime = this.sourceAudioEl.currentTime;
        } else {
          this.currentTime += dt;
        }

        if (this.currentTime >= this.duration) {
          this.currentTime = this.duration;
          this.renderAtTime(this.duration);
          this.isPlaying = false;
          this.sourceAudioEl?.pause();
          this.finishRecordingCapture();
          this.emitTelemetry(true);
        } else {
          this.triggerSynthFallbackAudio(this.currentTime);
          this.renderAtTime(this.currentTime);
          if (this.recordingState === 'recording') {
            this.recordingProgress = Math.min(99, Math.round((this.currentTime / this.duration) * 100));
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
    let actIndex: 1 | 2 | 3 | 4 | 5 = 1;
    let actTitle = 'ATO I · 28 GIGAS DE SHAREX';
    if (t >= 16.65 && t < 36.15) {
      actIndex = 2;
      actTitle = 'ATO II · É UM VÍRUS?!';
    } else if (t >= 36.15 && t < 49.5) {
      actIndex = 3;
      actTitle = 'ATO III · DELETA ELE AGORA!';
    } else if (t >= 49.5 && t < 64.2) {
      actIndex = 4;
      actTitle = 'ATO IV · ENCARADA DA DESINSTALAÇÃO';
    } else if (t >= 64.2) {
      actIndex = 5;
      actTitle = 'ATO V · ISSO É COISA DO CLAUDE!';
    }

    const cue = this.getActiveDialogue(t);
    this.onTelemetry({
      currentTime: t,
      duration: this.duration,
      isPlaying: this.isPlaying,
      isMuted: this.isMuted,
      showSubtitles: this.showSubtitles,
      actIndex,
      actTitle,
      speaker: cue ? cue.speaker : null,
      dialogueText: cue ? cue.text : '',
      recordingState: this.recordingState,
      recordingProgress: this.recordingProgress,
      resolutionLabel: this.resolutionLabel,
      videoBlobUrl: this.videoBlobUrl,
      videoMimeType: this.videoMimeType,
      pendingDownload: this.pendingDownload,
      audioSourceMode: this.audioSourceMode,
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

    if (this.sourceAudioEl) {
      this.sourceAudioEl.pause();
      this.sourceAudioEl.src = '';
      this.sourceAudioEl = null;
    }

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
