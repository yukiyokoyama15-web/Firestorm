import * as THREE from 'three';

export type BadAppleRenderMode = 'faithful' | 'tiles3d' | 'ascii' | 'original';

export interface BadAppleVideoTelemetry {
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  isMuted: boolean;
  actIndex: number;
  actTitle: string;
  lyricJp: string;
  lyricPt: string;
  renderMode: BadAppleRenderMode;
  beatEnergy: number;
  isReady: boolean;
  error: string | null;
}

export interface BadAppleActMark {
  id: number;
  label: string;
  title: string;
  time: number;
}

export const BAD_APPLE_VIDEO_URL = '/assets/aistudio/videoplayback__1__13d85b87.mp4';
export const BAD_APPLE_FULL_DURATION = 317.44;

export const BAD_APPLE_ACT_MARKS: BadAppleActMark[] = [
  { id: 1, label: 'Maçã', title: 'ATO I · REIMU & A MAÇÃ PROIBIDA', time: 0 },
  { id: 2, label: 'Marisa', title: 'ATO II · VOO NA VASSOURA', time: 15.0 },
  { id: 3, label: 'Mansão', title: 'ATO III · GRAMOFONE & PATCHOULI', time: 27.0 },
  { id: 4, label: 'Castelo', title: 'ATO IV · SOBREVOANDO A MANSÃO', time: 43.0 },
  { id: 5, label: 'Remilia', title: 'ATO V · PATCHOULI, REMILIA & SAKUYA', time: 57.0 },
  { id: 6, label: 'Flandre', title: 'ATO VI · FLANDRE & YOUMU', time: 78.0 },
  { id: 7, label: 'Foice', title: 'ATO VII · YUYUKO, KOMACHI & EIKI', time: 99.0 },
  { id: 8, label: 'Chamas', title: 'ATO VIII · MOKOU, KAGUYA & A LUA', time: 112.0 },
  { id: 9, label: 'Banda', title: 'ATO IX · SOLO DAS IRMÃS PRISMRIVER', time: 140.0 },
  { id: 10, label: 'Reisen', title: 'ATO X · REISEN & FOLHAS DE OUTONO', time: 152.0 },
  { id: 11, label: 'Olho', title: 'ATO XI · OLHO, RAN & CHEN', time: 169.0 },
  { id: 12, label: 'Yukari', title: 'ATO XII · YUKARI, AYA & SUIKA', time: 183.0 },
  { id: 13, label: 'Clímax', title: 'ATO XIII · MARIONETES & DANÇA', time: 223.0 },
  { id: 14, label: 'Lua', title: 'ATO XIV · DUELO & ESPELHO', time: 241.0 },
  { id: 15, label: 'Gota', title: 'ATO XV · GOTA, COROA & REIMU', time: 280.0 },
  { id: 16, label: 'Yin-Yang', title: 'ATO XVI · YIN-YANG FINAL', time: 306.0 },
];

interface TimedLyric {
  start: number;
  end: number;
  jp: string;
  pt: string;
}

const FULL_TIMED_LYRICS: TimedLyric[] = [
  { start: 0.0, end: 15.0, jp: '— Bad Apple!! feat. nomico —', pt: 'Recriação Fiel · Vídeo & Música Originais' },
  { start: 15.0, end: 43.0, jp: '♪ Instrumental · Marisa Kirisame ♪', pt: 'Voo na vassoura sobre a noite de Gensokyo' },
  { start: 43.0, end: 57.0, jp: '♪ Scarlet Devil Mansion ♪', pt: 'Aproximação sob as estrelas' },
  { start: 57.0, end: 64.0, jp: '流れてく 時の中ででも', pt: 'Mesmo no fluir do tempo...' },
  { start: 64.0, end: 71.0, jp: '気だるさが ほらグルグル廻って', pt: 'A apatia gira em círculos ao redor' },
  { start: 71.0, end: 78.0, jp: '私から 離れる心も', pt: 'E o coração que se afasta de mim...' },
  { start: 78.0, end: 85.0, jp: '見えないわ そう知らない', pt: 'Não consigo ver, nem sequer saber' },
  { start: 85.0, end: 92.0, jp: '自分から 動くこともなく', pt: 'Sem conseguir me mover por conta própria' },
  { start: 92.0, end: 99.0, jp: '時の隙間に 流され続けて', pt: 'Sigo levada pelas frestas do tempo' },
  { start: 99.0, end: 106.0, jp: '知らないわ 周りのことなど', pt: 'Não sei de nada ao meu redor' },
  { start: 106.0, end: 112.5, jp: '私は私 それだけ', pt: 'Eu sou apenas eu, e nada mais' },
  { start: 112.5, end: 119.5, jp: '夢見てる？ なにも見てない？', pt: 'Estou sonhando? Ou não vejo nada?' },
  { start: 119.5, end: 126.5, jp: '語るも無駄な 自分の言葉', pt: 'Minhas próprias palavras já são vãs' },
  { start: 126.5, end: 133.5, jp: '悲しむなんて 疲れるだけよ', pt: 'Entristecer-se só traz cansaço' },
  { start: 133.5, end: 140.0, jp: '何も感じず 過ごせばいいの', pt: 'Basta seguir sem sentir mais nada' },
  { start: 140.0, end: 169.0, jp: '♪ Solo · Irmãs Prismriver ♪', pt: 'Teclado · Trompete · Violino' },
  { start: 169.0, end: 176.0, jp: '戸惑う言葉 与えられても', pt: 'Mesmo diante de palavras confusas' },
  { start: 176.0, end: 183.0, jp: '自分の心 ただ上の空', pt: 'Meu coração apenas vaga no vazio' },
  { start: 183.0, end: 190.0, jp: 'もし私から 動くのならば', pt: 'Mas se eu decidir dar o primeiro passo...' },
  { start: 190.0, end: 197.0, jp: 'すべて変えるのなら 黒にする', pt: 'Se for mudar tudo, pintarei de preto!' },
  { start: 197.0, end: 204.0, jp: 'こんな自分に 未来はあるの？', pt: 'Existe futuro para alguém como eu?' },
  { start: 204.0, end: 211.0, jp: 'こんな世界に 私はいるの？', pt: 'Ainda existo dentro desse mundo?' },
  { start: 211.0, end: 218.0, jp: '今切ないの？ 今悲しいの？', pt: 'É dor agora? É tristeza agora?' },
  { start: 218.0, end: 225.0, jp: '自分の事も わからないまま', pt: 'Sem sequer compreender a mim mesma' },
  { start: 225.0, end: 232.0, jp: '歩むことさえ 疲れるだけよ', pt: 'Até mesmo caminhar só traz cansaço' },
  { start: 232.0, end: 239.0, jp: '人のことなど 知りもしないわ', pt: 'Não conheço nada sobre as pessoas' },
  { start: 239.0, end: 246.0, jp: 'こんな私も 変われるのなら', pt: 'Se até alguém como eu puder mudar...' },
  { start: 246.0, end: 253.0, jp: 'もし変われるのなら 白になる', pt: 'Se puder mudar, me tornarei branca!' },
  { start: 253.0, end: 260.0, jp: '今夢見てる？ なにも見てない？', pt: 'Estou sonhando? Ou não vejo nada?' },
  { start: 260.0, end: 267.0, jp: '語るも無駄な 自分の言葉', pt: 'Minhas próprias palavras já são vãs' },
  { start: 267.0, end: 274.0, jp: '悲しむなんて 疲れるだけよ', pt: 'Entristecer-se só traz cansaço' },
  { start: 274.0, end: 280.0, jp: '何も感じず 過ごせばいいの', pt: 'Basta seguir sem sentir mais nada' },
  { start: 280.0, end: 287.0, jp: '動くのならば すべて壊すの', pt: 'Se eu me mover, quebrarei tudo!' },
  { start: 287.0, end: 294.0, jp: '悲しむならば 私の心', pt: 'Se há tristeza, meu coração se torna branco' },
  { start: 294.0, end: 301.0, jp: 'あなたのことも 私のことも', pt: 'Tudo sobre você e sobre mim...' },
  { start: 301.0, end: 308.0, jp: '重い瞼を 開けたのならば', pt: 'Se abrir os olhos pesados, tudo vira negro!' },
  { start: 308.0, end: BAD_APPLE_FULL_DURATION + 2, jp: '— Bad Apple!! · Fim —', pt: 'Recriação Fiel · Yin-Yang Final' },
];

const ASCII_RAMP = ' .:-=+*#%@';

// 3D Instanced flip-tile wall grid (matches 4:3 Bad Apple aspect ratio exactly)
const TILE_COLS = 64;
const TILE_ROWS = 48;
const TILE_COUNT = TILE_COLS * TILE_ROWS;

// ASCII sampling grid (4:3 accounting for monospace character aspect ~0.55)
const ASCII_COLS = 112;
const ASCII_ROWS = 44;

const _dummy = new THREE.Object3D();

function detectSoftwareGl(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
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

export class BadAppleVideoEngine {
  private container: HTMLElement;
  private onTelemetry?: (t: BadAppleVideoTelemetry) => void;
  private isSoftwareGl: boolean;

  private video: HTMLVideoElement;
  private videoTexture: THREE.VideoTexture | null = null;

  // 2D sampling canvas for ASCII & 3D flip-tile luminance extraction
  private sampleCanvas: HTMLCanvasElement;
  private sampleCtx: CanvasRenderingContext2D;

  // Crisp full-viewport 2D canvas for ASCII & Original modes
  private canvas2d: HTMLCanvasElement;
  private ctx2d: CanvasRenderingContext2D;

  // Dedicated WebGL renderer for razor-sharp Faithful P&B shader & 3D Flip-Tile Wall
  private renderer: THREE.WebGLRenderer | null = null;
  private webglCanvas: HTMLCanvasElement | null = null;

  // Faithful P&B crisp Notan upscaler shader scene
  private faithfulScene: THREE.Scene;
  private faithfulCam: THREE.OrthographicCamera;
  private faithfulMat: THREE.ShaderMaterial | null = null;

  // True 3D Flip-Tile Kinetic Sculpture scene
  private tilesScene: THREE.Scene;
  private tilesCam: THREE.PerspectiveCamera;
  private tilesMesh: THREE.InstancedMesh | null = null;
  private tileAngles: Float32Array;
  private tilePrevBright: Float32Array;

  // Audio-reactive analyzer (subtle energy pulse for 3D tiles)
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private freqBins: Uint8Array<ArrayBuffer> | null = null;
  private sourceNode: MediaElementAudioSourceNode | null = null;

  private renderMode: BadAppleRenderMode = 'faithful';
  private isMuted = false;
  private isPlaying = false;
  private isReady = false;
  private errorMsg: string | null = null;
  private beatEnergy = 0;
  private lastTelemetryAt = 0;
  private lastFrameMs = 0;
  private frameId = 0;
  private disposed = false;

  constructor(container: HTMLElement, onTelemetry?: (t: BadAppleVideoTelemetry) => void) {
    this.container = container;
    this.onTelemetry = onTelemetry;
    this.isSoftwareGl = detectSoftwareGl();

    this.sampleCanvas = document.createElement('canvas');
    this.sampleCanvas.width = ASCII_COLS;
    this.sampleCanvas.height = ASCII_ROWS;
    this.sampleCtx = this.sampleCanvas.getContext('2d', { willReadFrequently: true })!;

    this.canvas2d = document.createElement('canvas');
    this.canvas2d.style.position = 'absolute';
    this.canvas2d.style.inset = '0';
    this.canvas2d.style.width = '100%';
    this.canvas2d.style.height = '100%';
    this.canvas2d.style.display = 'none';
    this.ctx2d = this.canvas2d.getContext('2d')!;
    container.appendChild(this.canvas2d);

    this.faithfulScene = new THREE.Scene();
    this.faithfulCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    this.tilesScene = new THREE.Scene();
    this.tilesScene.background = new THREE.Color(0x050507);
    this.tilesCam = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 120);
    this.tilesCam.position.set(0, 0, 18.2);
    this.tileAngles = new Float32Array(TILE_COUNT);
    this.tilePrevBright = new Float32Array(TILE_COUNT);

    // Create the exact attached Bad Apple!! video + soundtrack element
    this.video = document.createElement('video');
    this.video.src = BAD_APPLE_VIDEO_URL;
    this.video.preload = 'auto';
    this.video.playsInline = true;
    this.video.setAttribute('playsinline', 'true');
    this.video.setAttribute('webkit-playsinline', 'true');
    this.video.loop = false;
    this.video.volume = 0.92;
    this.video.muted = false;

    this.video.addEventListener('loadedmetadata', this.handleMeta);
    this.video.addEventListener('loadeddata', this.handleReady);
    this.video.addEventListener('canplay', this.handleReady);
    this.video.addEventListener('play', this.handlePlayState);
    this.video.addEventListener('pause', this.handlePlayState);
    this.video.addEventListener('ended', this.handleEnded);
    this.video.addEventListener('error', this.handleError);

    this.initWebGL();
    this.handleResize();
    window.addEventListener('resize', this.handleResize);

    // Paint initial clean frame
    this.renderCurrentFrame(0.016);
    this.emitTelemetry(true);
    this.lastFrameMs = performance.now();
    this.scheduleLoop();
  }

  private initWebGL() {
    try {
      const renderer = new THREE.WebGLRenderer({
        antialias: !this.isSoftwareGl,
        powerPreference: 'high-performance',
        alpha: false,
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.NoToneMapping;
      renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
      renderer.domElement.style.position = 'absolute';
      renderer.domElement.style.inset = '0';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.display = 'block';
      this.container.appendChild(renderer.domElement);
      this.renderer = renderer;
      this.webglCanvas = renderer.domElement;

      const videoTex = new THREE.VideoTexture(this.video);
      videoTex.colorSpace = THREE.SRGBColorSpace;
      videoTex.minFilter = THREE.LinearFilter;
      videoTex.magFilter = THREE.LinearFilter;
      videoTex.generateMipmaps = false;
      this.videoTexture = videoTex;

      // 1) Razor-sharp edge-enhanced 2-tone Notan shader recreating Bad Apple!! cleanly at full res
      this.faithfulMat = new THREE.ShaderMaterial({
        depthTest: false,
        depthWrite: false,
        uniforms: {
          uTex: { value: videoTex },
          uResolution: { value: new THREE.Vector2(1280, 720) },
          uTexSize: { value: new THREE.Vector2(480, 360) },
          uVideoAspect: { value: 4 / 3 },
          uThreshold: { value: 0.48 },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = vec4(position.xy, 0.0, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform sampler2D uTex;
          uniform vec2 uResolution;
          uniform vec2 uTexSize;
          uniform float uVideoAspect;
          uniform float uThreshold;
          varying vec2 vUv;

          float luma(vec2 uv) {
            vec3 c = texture2D(uTex, clamp(uv, 0.0, 1.0)).rgb;
            return dot(c, vec3(0.299, 0.587, 0.114));
          }

          void main() {
            float screenAspect = uResolution.x / max(1.0, uResolution.y);
            vec2 uv = vUv;
            if (screenAspect > uVideoAspect) {
              float scale = screenAspect / uVideoAspect;
              uv.x = (uv.x - 0.5) * scale + 0.5;
            } else {
              float scale = uVideoAspect / screenAspect;
              uv.y = (uv.y - 0.5) * scale + 0.5;
            }

            if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
              gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
              return;
            }

            // Subtle unsharp-mask sampling to strip H.264 mosquito noise & produce crisp silhouette edges
            vec2 px = vec2(1.0) / max(uTexSize, vec2(1.0));
            float center = luma(uv);
            float n = luma(uv + vec2(0.0, px.y * 0.8));
            float s = luma(uv - vec2(0.0, px.y * 0.8));
            float e = luma(uv + vec2(px.x * 0.8, 0.0));
            float w = luma(uv - vec2(px.x * 0.8, 0.0));
            float avg = (n + s + e + w) * 0.25;
            float sharpened = clamp(center + (center - avg) * 1.15, 0.0, 1.0);

            // Preserve subtle soft shadow gradients (e.g. Marisa shadow, glowing moon, apple drop) while keeping ink/paper pure!
            float crisp = smoothstep(uThreshold - 0.09, uThreshold + 0.09, sharpened);
            // Push near-black and near-white cleanly to pure #000 / #fff
            float outVal = mix(crisp, sharpened, 0.14);
            outVal = smoothstep(0.03, 0.97, outVal);
            gl_FragColor = vec4(vec3(outVal), 1.0);
          }
        `,
      });
      const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.faithfulMat);
      quad.frustumCulled = false;
      this.faithfulScene.add(quad);

      // 2) True 3D Flip-Tile Kinetic Sculpture (white face on front, obsidian black on back)
      const tileGeo = new THREE.BoxGeometry(0.24, 0.24, 0.06);
      const tileMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.26,
        metalness: 0.12,
      });
      const mesh = new THREE.InstancedMesh(tileGeo, tileMat, TILE_COUNT);
      mesh.frustumCulled = false;
      this.tilesScene.add(mesh);
      this.tilesMesh = mesh;

      const key = new THREE.DirectionalLight(0xffffff, 2.2);
      key.position.set(4, 6, 12);
      const rim = new THREE.DirectionalLight(0x94a3b8, 0.9);
      rim.position.set(-6, -4, 6);
      const amb = new THREE.AmbientLight(0xffffff, 0.25);
      this.tilesScene.add(key, rim, amb);

      // Initialize flat black grid so frame 0 looks crisp immediately
      const blackColor = new THREE.Color(0x09090b);
      for (let r = 0; r < TILE_ROWS; r++) {
        for (let c = 0; c < TILE_COLS; c++) {
          const i = r * TILE_COLS + c;
          const x = (c - (TILE_COLS - 1) * 0.5) * 0.26;
          const y = ((TILE_ROWS - 1) * 0.5 - r) * 0.26;
          _dummy.position.set(x, y, 0);
          _dummy.rotation.set(0, 0, 0);
          _dummy.scale.setScalar(1);
          _dummy.updateMatrix();
          mesh.setMatrixAt(i, _dummy.matrix);
          mesh.setColorAt(i, blackColor);
        }
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    } catch {
      // Fallback cleanly to Canvas2D if WebGL fails
      this.renderer = null;
      this.webglCanvas = null;
    }
  }

  private ensureAudioAnalyzer() {
    if (this.audioCtx) {
      if (this.audioCtx.state === 'suspended') {
        void this.audioCtx.resume().catch(() => {});
      }
      return;
    }
    try {
      const AudioCtor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.audioCtx = new AudioCtor();
      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 128;
      this.freqBins = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));
      this.sourceNode = this.audioCtx.createMediaElementSource(this.video);
      this.sourceNode.connect(this.analyser);
      this.analyser.connect(this.audioCtx.destination);
    } catch {
      // Video still plays normally without analyzer
      this.audioCtx = null;
      this.analyser = null;
    }
  }

  private handleMeta = () => {
    this.isReady = true;
    if (this.faithfulMat && this.video.videoWidth > 0 && this.video.videoHeight > 0) {
      this.faithfulMat.uniforms.uTexSize.value.set(this.video.videoWidth, this.video.videoHeight);
      this.faithfulMat.uniforms.uVideoAspect.value = this.video.videoWidth / this.video.videoHeight;
    }
    this.emitTelemetry(true);
  };

  private handleReady = () => {
    this.isReady = true;
    this.errorMsg = null;
    this.renderCurrentFrame(0.016);
    this.emitTelemetry(true);
  };

  private handlePlayState = () => {
    this.isPlaying = !this.video.paused && !this.video.ended;
    this.emitTelemetry(true);
  };

  private handleEnded = () => {
    this.isPlaying = false;
    this.emitTelemetry(true);
  };

  private handleError = () => {
    this.errorMsg = 'Não foi possível carregar o vídeo e a música de Bad Apple!!.';
    this.isPlaying = false;
    this.emitTelemetry(true);
  };

  private handleResize = () => {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);

    const dpr = this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    this.canvas2d.width = Math.round(w * dpr);
    this.canvas2d.height = Math.round(h * dpr);
    this.ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (this.renderer) {
      this.renderer.setPixelRatio(dpr);
      this.renderer.setSize(w, h);
      if (this.faithfulMat) {
        this.faithfulMat.uniforms.uResolution.value.set(w * dpr, h * dpr);
      }
      this.tilesCam.aspect = w / h;
      // Fit the 4:3 flip-tile sculpture cleanly inside any viewport aspect
      const wallHalfW = (TILE_COLS * 0.26) * 0.54;
      const wallHalfH = (TILE_ROWS * 0.26) * 0.56;
      const tanV = Math.tan(THREE.MathUtils.degToRad(this.tilesCam.fov * 0.5));
      const distV = wallHalfH / tanV;
      const distH = wallHalfW / (tanV * this.tilesCam.aspect);
      this.tilesCam.position.z = Math.max(distV, distH);
      this.tilesCam.updateProjectionMatrix();
    }
  };

  public async play(fromUserGesture = false): Promise<void> {
    if (this.disposed) return;
    if (this.video.ended) {
      this.video.currentTime = 0;
    }
    if (fromUserGesture) {
      this.ensureAudioAnalyzer();
    }
    this.video.muted = this.isMuted;
    try {
      await this.video.play();
      this.isPlaying = true;
      this.errorMsg = null;
    } catch {
      this.isPlaying = false;
    }
    this.emitTelemetry(true);
  }

  public pause() {
    this.video.pause();
    this.isPlaying = false;
    this.emitTelemetry(true);
  }

  public togglePlayPause() {
    if (this.video.paused || this.video.ended) {
      void this.play(true);
    } else {
      this.pause();
    }
  }

  public restart() {
    this.video.currentTime = 0;
    void this.play(true);
  }

  public seek(sec: number) {
    const dur = this.getDuration();
    const clamped = Math.max(0, Math.min(dur, sec));
    try {
      this.video.currentTime = clamped;
    } catch {
      // ignore if metadata not loaded yet
    }
    this.renderCurrentFrame(0.016);
    this.emitTelemetry(true);
  }

  public setMuted(muted: boolean) {
    this.isMuted = muted;
    this.video.muted = muted;
    this.emitTelemetry(true);
  }

  public setRenderMode(mode: BadAppleRenderMode) {
    if (this.renderMode === mode) return;
    this.renderMode = mode;
    this.syncCanvasVisibility();
    this.renderCurrentFrame(0.016);
    this.emitTelemetry(true);
  }

  private syncCanvasVisibility() {
    const useWebGL =
      this.renderer !== null && (this.renderMode === 'faithful' || this.renderMode === 'tiles3d');
    if (this.webglCanvas) {
      this.webglCanvas.style.display = useWebGL ? 'block' : 'none';
    }
    this.canvas2d.style.display = useWebGL ? 'none' : 'block';
  }

  private getDuration(): number {
    return Number.isFinite(this.video.duration) && this.video.duration > 1
      ? this.video.duration
      : BAD_APPLE_FULL_DURATION;
  }

  private getActInfo(t: number): BadAppleActMark {
    let act = BAD_APPLE_ACT_MARKS[0];
    for (let i = 0; i < BAD_APPLE_ACT_MARKS.length; i++) {
      if (t >= BAD_APPLE_ACT_MARKS[i].time) act = BAD_APPLE_ACT_MARKS[i];
      else break;
    }
    return act;
  }

  private getLyric(t: number): { jp: string; pt: string } {
    for (let i = 0; i < FULL_TIMED_LYRICS.length; i++) {
      const l = FULL_TIMED_LYRICS[i];
      if (t >= l.start && t < l.end) return { jp: l.jp, pt: l.pt };
    }
    return { jp: '', pt: '' };
  }

  private updateBeatEnergy() {
    if (!this.analyser || !this.freqBins || this.video.paused) {
      this.beatEnergy *= 0.9;
      return;
    }
    this.analyser.getByteFrequencyData(this.freqBins);
    let sum = 0;
    const n = Math.min(10, this.freqBins.length);
    for (let i = 0; i < n; i++) sum += this.freqBins[i];
    const norm = sum / (n * 255);
    this.beatEnergy = this.beatEnergy * 0.68 + norm * 0.32;
  }

  private renderCurrentFrame(dt: number) {
    this.syncCanvasVisibility();
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);

    if (this.renderMode === 'faithful' && this.renderer && this.faithfulMat) {
      this.renderer.render(this.faithfulScene, this.faithfulCam);
      return;
    }

    if (this.renderMode === 'tiles3d' && this.renderer && this.tilesMesh) {
      this.renderTiles3D(dt);
      this.renderer.render(this.tilesScene, this.tilesCam);
      return;
    }

    if (this.renderMode === 'ascii') {
      this.renderAscii(w, h);
      return;
    }

    // Original video (or Canvas2D fallback if WebGL unavailable)
    const ctx = this.ctx2d;
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);
    if (this.video.readyState >= 2 && this.video.videoWidth > 0) {
      const vAspect = this.video.videoWidth / this.video.videoHeight;
      const sAspect = w / h;
      let dw = w;
      let dh = h;
      if (sAspect > vAspect) {
        dw = h * vAspect;
      } else {
        dh = w / vAspect;
      }
      ctx.drawImage(this.video, (w - dw) * 0.5, (h - dh) * 0.5, dw, dh);
    }
  }

  private renderTiles3D(dt: number) {
    const mesh = this.tilesMesh;
    if (!mesh) return;
    if (this.sampleCanvas.width !== TILE_COLS || this.sampleCanvas.height !== TILE_ROWS) {
      this.sampleCanvas.width = TILE_COLS;
      this.sampleCanvas.height = TILE_ROWS;
    }
    const sCtx = this.sampleCtx;
    if (this.video.readyState >= 2) {
      sCtx.drawImage(this.video, 0, 0, TILE_COLS, TILE_ROWS);
    } else {
      sCtx.fillStyle = '#000';
      sCtx.fillRect(0, 0, TILE_COLS, TILE_ROWS);
    }
    const pixels = sCtx.getImageData(0, 0, TILE_COLS, TILE_ROWS).data;

    const lerpSpeed = Math.min(1, dt * 16);
    const t = this.video.currentTime;
    // Gentle cinematic sway responding subtly to the beat
    this.tilesScene.rotation.y = Math.sin(t * 0.45) * 0.09;
    this.tilesScene.rotation.x = Math.cos(t * 0.31) * 0.045;
    const pulse = this.beatEnergy * 0.28;

    const c = new THREE.Color();
    for (let r = 0; r < TILE_ROWS; r++) {
      for (let col = 0; col < TILE_COLS; col++) {
        const i = r * TILE_COLS + col;
        const pIdx = i * 4;
        const lum = (pixels[pIdx] * 0.299 + pixels[pIdx + 1] * 0.587 + pixels[pIdx + 2] * 0.114) / 255;
        const bright = lum > 0.48 ? 1 : 0;
        const targetAng = bright ? 0 : Math.PI;
        const ang = this.tileAngles[i] + (targetAng - this.tileAngles[i]) * lerpSpeed;
        this.tileAngles[i] = ang;
        this.tilePrevBright[i] = bright;

        const x = (col - (TILE_COLS - 1) * 0.5) * 0.26;
        const y = ((TILE_ROWS - 1) * 0.5 - r) * 0.26;
        const z = bright * (0.28 + pulse) + Math.abs(Math.sin(ang)) * 0.18;

        _dummy.position.set(x, y, z);
        _dummy.rotation.set(0, ang, 0);
        const s = 0.94 + bright * 0.08;
        _dummy.scale.set(s, s, 1 + bright * 0.6);
        _dummy.updateMatrix();
        mesh.setMatrixAt(i, _dummy.matrix);

        const shade = bright ? 0.97 : 0.04;
        c.setRGB(shade, shade, shade);
        mesh.setColorAt(i, c);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  private renderAscii(w: number, h: number) {
    if (this.sampleCanvas.width !== ASCII_COLS || this.sampleCanvas.height !== ASCII_ROWS) {
      this.sampleCanvas.width = ASCII_COLS;
      this.sampleCanvas.height = ASCII_ROWS;
    }
    const ctx = this.ctx2d;
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);

    if (this.video.readyState < 2) return;
    this.sampleCtx.drawImage(this.video, 0, 0, ASCII_COLS, ASCII_ROWS);
    const data = this.sampleCtx.getImageData(0, 0, ASCII_COLS, ASCII_ROWS).data;

    // Fit 4:3 ASCII grid crisply inside viewport
    const vAspect = 4 / 3;
    const sAspect = w / h;
    let gridW = w * 0.96;
    let gridH = gridW / vAspect;
    if (gridH > h * 0.92) {
      gridH = h * 0.92;
      gridW = gridH * vAspect;
    }
    if (sAspect < vAspect) {
      gridW = w * 0.98;
      gridH = gridW / vAspect;
    }
    const startX = (w - gridW) * 0.5;
    const startY = (h - gridH) * 0.5;
    const cellW = gridW / ASCII_COLS;
    const cellH = gridH / ASCII_ROWS;
    const fontSize = Math.max(6, Math.floor(Math.min(cellH * 1.12, cellW * 1.72)));

    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';

    const rampMax = ASCII_RAMP.length - 1;
    for (let r = 0; r < ASCII_ROWS; r++) {
      let line = '';
      const rowOffset = r * ASCII_COLS * 4;
      for (let col = 0; col < ASCII_COLS; col++) {
        const p = rowOffset + col * 4;
        const lum = (data[p] * 0.299 + data[p + 1] * 0.587 + data[p + 2] * 0.114) / 255;
        const boosted = lum < 0.12 ? 0 : lum > 0.88 ? 1 : lum;
        line += ASCII_RAMP[Math.round(boosted * rampMax)];
      }
      ctx.fillText(line, startX, startY + r * cellH);
    }
  }

  private scheduleLoop() {
    if (this.disposed) return;
    const tick = () => {
      if (this.disposed) return;
      const now = performance.now();
      const dt = Math.min(0.06, Math.max(0.001, (now - this.lastFrameMs) / 1000));
      this.lastFrameMs = now;

      this.updateBeatEnergy();
      this.renderCurrentFrame(dt);
      this.emitTelemetry(false);

      this.frameId = requestAnimationFrame(tick);
    };
    this.frameId = requestAnimationFrame(tick);
  }

  private emitTelemetry(force: boolean) {
    const now = performance.now();
    if (!force && now - this.lastTelemetryAt < 90) return;
    this.lastTelemetryAt = now;
    const t = this.video.currentTime || 0;
    const act = this.getActInfo(t);
    const lyric = this.getLyric(t);
    this.onTelemetry?.({
      currentTime: t,
      duration: this.getDuration(),
      isPlaying: this.isPlaying,
      isMuted: this.isMuted,
      actIndex: act.id,
      actTitle: act.title,
      lyricJp: lyric.jp,
      lyricPt: lyric.pt,
      renderMode: this.renderMode,
      beatEnergy: this.beatEnergy,
      isReady: this.isReady,
      error: this.errorMsg,
    });
  }

  public dispose() {
    this.disposed = true;
    if (this.frameId) {
      cancelAnimationFrame(this.frameId);
      this.frameId = 0;
    }
    window.removeEventListener('resize', this.handleResize);

    this.video.pause();
    this.video.removeEventListener('loadedmetadata', this.handleMeta);
    this.video.removeEventListener('loadeddata', this.handleReady);
    this.video.removeEventListener('canplay', this.handleReady);
    this.video.removeEventListener('play', this.handlePlayState);
    this.video.removeEventListener('pause', this.handlePlayState);
    this.video.removeEventListener('ended', this.handleEnded);
    this.video.removeEventListener('error', this.handleError);
    this.video.removeAttribute('src');
    this.video.load();

    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch {
        // ignore
      }
      this.sourceNode = null;
    }
    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }

    this.videoTexture?.dispose();
    this.faithfulMat?.dispose();
    this.faithfulScene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) m.geometry?.dispose();
    });
    if (this.tilesMesh) {
      this.tilesMesh.geometry?.dispose();
      (this.tilesMesh.material as THREE.Material)?.dispose();
    }
    this.renderer?.dispose();
    this.webglCanvas?.remove();
    this.canvas2d.remove();
  }
}
