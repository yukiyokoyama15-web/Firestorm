import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  Box,
  Camera,
  ChevronLeft,
  ChevronRight,
  ClipboardPaste,
  Copy,
  Diamond,
  Download,
  Eye,
  EyeOff,
  Film,
  Layers,
  Lock,
  Maximize2,
  MousePointer2,
  Move,
  Music,
  Palette,
  Pause,
  Play,
  Plus,
  Repeat,
  RotateCcw,
  RotateCw,
  Route,
  Save,
  Sparkles,
  Square,
  Trash2,
  Type,
  Undo2,
  Upload,
  Video,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  ACTOR_COLORS,
  ANIM_ACTIONS,
  ANIM_CAMERA_MODES,
  ANIM_EASING_OPTIONS,
  ANIM_ENTRY_STYLES,
  ANIM_MUSIC_TRACKS,
  ANIM_PRESETS,
  ANIM_PROP_CATALOG,
  ANIM_STAGE_THEMES,
  AnimActionId,
  AnimActorTrack,
  AnimCameraObject,
  AnimCaptionTrack,
  AnimEasing,
  AnimGizmoMode,
  AnimProject,
  AnimPropObject,
  AnimPropType,
  AnimSelection,
  AnimStageTheme,
  CameraKeyframe,
  cloneProject,
  evaluateCameraKeyframes,
  evaluateTransformKeyframes,
  loadSavedAnimProject,
  normalizeProject,
  saveAnimProject,
  TransformKeyframe,
  upsertCameraKeyframe,
  upsertTransformKeyframe,
} from '../game/animEditorTypes';
import {
  CameraHelperRig,
  createCameraHelperRig,
  createPropRig,
  createStageScenarios,
  detectSoftwareWebGL,
  disposeSceneGroup,
  PropRig,
} from '../game/animEditorSceneHelpers';
import { CHARACTERS, ELGATO_OUTFITS } from '../game/constants';
import { animateCharacterRig, CharacterRig, createCharacterModel } from '../game/models';
import { CharacterId, ElGatoOutfitId } from '../game/types';

interface AnimEditor3DModalProps {
  onClose: () => void;
  defaultElGatoOutfit?: ElGatoOutfitId;
}

const CHARACTER_LIST: CharacterId[] = [
  'hana',
  'boli',
  'elgato',
  'kael',
  'goku',
  'naruto',
  'sasuke',
  'kakashi',
  'alok',
  'kelly',
  'hayato',
  'valk',
  'krono',
  'wukong',
  'rino',
];

// Reusable math helpers outside render loop (zero GC)
const _tmpLookTarget = new THREE.Vector3();
const _tmpCamPos = new THREE.Vector3();
const _tmpPointer = new THREE.Vector2();
const _tmpRaycaster = new THREE.Raycaster();

function formatTime(sec: number): string {
  const s = Math.max(0, sec);
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(mins).padStart(2, '0')}:${rem.toFixed(1).padStart(4, '0')}`;
}

function applyActorSilhouette(rig: CharacterRig, enabled: boolean, silMat: THREE.MeshBasicMaterial): void {
  rig.root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (mesh === rig.auraRing || mesh === rig.kiGroundRing) return;
    if (enabled) {
      if (!mesh.userData.__origMat) {
        mesh.userData.__origMat = mesh.material;
      }
      if (mesh.material !== silMat) {
        mesh.material = silMat;
      }
    } else if (mesh.userData.__origMat) {
      mesh.material = mesh.userData.__origMat as THREE.Material | THREE.Material[];
      delete mesh.userData.__origMat;
    }
  });
}

function computeEntryTransform(
  actor: AnimActorTrack,
  t: number
): { visible: boolean; scaleMul: number; yOffset: number; spinOffset: number } {
  if (actor.visible === false || t < actor.appearAt || t > actor.disappearAt) {
    return { visible: false, scaleMul: 0, yOffset: 0, spinOffset: 0 };
  }
  const age = t - actor.appearAt;
  const rem = actor.disappearAt - t;
  const inDur = 0.4;
  const outDur = 0.3;
  let k = 1;
  if (age < inDur) {
    const u = Math.max(0, Math.min(1, age / inDur));
    k =
      actor.entryStyle === 'pop'
        ? 1 + Math.sin(u * Math.PI) * 0.16 * (1 - u * 0.4) - Math.pow(1 - u, 3)
        : 1 - Math.pow(1 - u, 3);
  }
  if (rem < outDur) {
    const u = Math.max(0, Math.min(1, rem / outDur));
    k = Math.min(k, u * u);
  }
  k = Math.max(0, k);

  if (actor.entryStyle === 'slide_up') {
    return {
      visible: true,
      scaleMul: Math.max(0.15, Math.min(1, k + 0.15)),
      yOffset: (1 - Math.min(1, k)) * -2.2,
      spinOffset: 0,
    };
  }
  if (actor.entryStyle === 'spin_in') {
    return {
      visible: true,
      scaleMul: Math.max(0.05, k),
      yOffset: (1 - Math.min(1, k)) * 0.45,
      spinOffset: (1 - Math.min(1, k)) * Math.PI * 2,
    };
  }
  if (actor.entryStyle === 'fade') {
    return {
      visible: true,
      scaleMul: Math.max(0.05, 0.72 + 0.28 * k),
      yOffset: 0,
      spinOffset: 0,
    };
  }
  return {
    visible: true,
    scaleMul: Math.max(0.05, k),
    yOffset: Math.sin(Math.min(1, k) * Math.PI) * 0.16 * (age < inDur ? 1 : 0),
    spinOffset: 0,
  };
}

interface ActorRuntime {
  actorId: string;
  charKey: string;
  rig: CharacterRig;
  ring: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  hitProxy: THREE.Mesh;
}

interface PropRuntime {
  propId: string;
  sig: string;
  rig: PropRig;
  hitProxy: THREE.Mesh;
}

interface CameraRuntime {
  camId: string;
  rig: CameraHelperRig;
  hitProxy: THREE.Mesh;
}

type CopiedKeyframe =
  | { kind: 'transform'; data: Omit<TransformKeyframe, 'id' | 'time'> }
  | { kind: 'camera'; data: Omit<CameraKeyframe, 'id' | 'time'> };

export const AnimEditor3DModal: React.FC<AnimEditor3DModalProps> = ({
  onClose,
  defaultElGatoOutfit = 'classic',
}) => {
  const [project, setProject] = useState<AnimProject>(() => loadSavedAnimProject());
  const [history, setHistory] = useState<AnimProject[]>([]);
  const [selection, setSelection] = useState<AnimSelection | null>(() => {
    const p = loadSavedAnimProject();
    if (p.actors[0]) return { kind: 'actor', id: p.actors[0].id };
    if (p.cameras[0]) return { kind: 'camera', id: p.cameras[0].id };
    return null;
  });
  const [leftTab, setLeftTab] = useState<'cena' | 'musica' | 'palco'>('cena');
  const [gizmoMode, setGizmoMode] = useState<AnimGizmoMode>('translate');
  const [autoKey, setAutoKey] = useState(true);
  const [isPlaying, setIsPlaying] = useState(false);
  const [loop, setLoop] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [volume, setVolume] = useState(0.75);
  const [isMuted, setIsMuted] = useState(false);
  const [customAudioUrl, setCustomAudioUrl] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [showAddCaption, setShowAddCaption] = useState(false);
  const [newCaptionText, setNewCaptionText] = useState('BAD APPLE 3D!');
  const [newCaptionColor, setNewCaptionColor] = useState('#facc15');
  const [newCaptionPos, setNewCaptionPos] = useState<'top' | 'center' | 'bottom'>('top');
  const [mobilePanel, setMobilePanel] = useState<'none' | 'left' | 'right'>('none');
  const [copiedKf, setCopiedKf] = useState<CopiedKeyframe | null>(null);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const mediaDestRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const audioSourceConnectedRef = useRef(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<BlobPart[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const jsonInputRef = useRef<HTMLInputElement | null>(null);
  const timelineRef = useRef<HTMLDivElement | null>(null);
  const isScrubbingRef = useRef(false);
  const toastTimerRef = useRef<number | null>(null);

  // Refs synced for 60fps Three.js loop
  const projectRef = useRef(project);
  projectRef.current = project;
  const selectionRef = useRef(selection);
  selectionRef.current = selection;
  const gizmoModeRef = useRef(gizmoMode);
  gizmoModeRef.current = gizmoMode;
  const autoKeyRef = useRef(autoKey);
  autoKeyRef.current = autoKey;
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const loopRef = useRef(loop);
  loopRef.current = loop;
  const timeRef = useRef(currentTime);
  timeRef.current = currentTime;
  const playbackRateRef = useRef(playbackRate);
  playbackRateRef.current = playbackRate;
  const isMutedRef = useRef(isMuted);
  isMutedRef.current = isMuted;
  const isGizmoDraggingRef = useRef(false);

  // Camera snapshot ref so UI buttons can read exact live editor camera
  const editorCameraRef = useRef<{
    camera: THREE.PerspectiveCamera | null;
    controls: OrbitControls | null;
  }>({ camera: null, controls: null });

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2200);
  }, []);

  const commitProject = useCallback((updater: (prev: AnimProject) => AnimProject, pushUndo = true) => {
    setProject((prev) => {
      if (pushUndo) {
        setHistory((h) => [...h.slice(-24), cloneProject(prev)]);
      }
      return updater(prev);
    });
  }, []);

  const handleUndo = useCallback(() => {
    setHistory((h) => {
      if (h.length === 0) return h;
      const last = h[h.length - 1];
      setProject(last);
      showToast('Ação desfeita!');
      return h.slice(0, -1);
    });
  }, [showToast]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (customAudioUrl) URL.revokeObjectURL(customAudioUrl);
    };
  }, [customAudioUrl]);

  const activeMusicTrack = useMemo(
    () => ANIM_MUSIC_TRACKS.find((t) => t.id === project.musicId) || ANIM_MUSIC_TRACKS[0],
    [project.musicId]
  );

  const resolvedAudioUrl = useMemo(() => {
    if (project.musicId === 'custom' && customAudioUrl) return customAudioUrl;
    return activeMusicTrack.url;
  }, [project.musicId, customAudioUrl, activeMusicTrack.url]);

  const selectedActor = useMemo(
    () => (selection?.kind === 'actor' ? project.actors.find((a) => a.id === selection.id) ?? null : null),
    [project.actors, selection]
  );
  const selectedCamera = useMemo(
    () => (selection?.kind === 'camera' ? project.cameras.find((c) => c.id === selection.id) ?? null : null),
    [project.cameras, selection]
  );
  const selectedProp = useMemo(
    () => (selection?.kind === 'prop' ? project.props.find((p) => p.id === selection.id) ?? null : null),
    [project.props, selection]
  );

  // Sync Audio
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = isMuted ? 0 : volume;
    audio.muted = isMuted;
    audio.playbackRate = playbackRate;
  }, [volume, isMuted, playbackRate]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!resolvedAudioUrl) {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      return;
    }
    if (audio.dataset.url !== resolvedAudioUrl) {
      audio.dataset.url = resolvedAudioUrl;
      audio.src = resolvedAudioUrl;
      audio.load();
    }
    audio.currentTime = Math.min(timeRef.current, audio.duration || timeRef.current || 0);
    if (isPlayingRef.current) {
      void audio.play().catch(() => {});
    }
  }, [resolvedAudioUrl]);

  const ensureAudioGraph = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!audioCtxRef.current) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      audioCtxRef.current = ctx;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      analyserRef.current = analyser;
      const dest = ctx.createMediaStreamDestination();
      mediaDestRef.current = dest;
      if (!audioSourceConnectedRef.current) {
        try {
          const src = ctx.createMediaElementSource(audio);
          src.connect(analyser);
          analyser.connect(ctx.destination);
          analyser.connect(dest);
          audioSourceConnectedRef.current = true;
        } catch {
          // ignore if already connected
        }
      }
    }
    if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
      void audioCtxRef.current.resume().catch(() => {});
    }
  }, []);

  const seekTo = useCallback((sec: number) => {
    const clamped = Math.max(0, Math.min(projectRef.current.duration, sec));
    timeRef.current = clamped;
    setCurrentTime(clamped);
    const audio = audioRef.current;
    if (audio && audio.src) {
      try {
        const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : clamped;
        audio.currentTime = clamped % Math.max(1, dur);
      } catch {
        // ignore seek before ready
      }
    }
  }, []);

  const togglePlay = useCallback(() => {
    setIsPlaying((prev) => {
      const next = !prev;
      const audio = audioRef.current;
      if (next) {
        if (timeRef.current >= projectRef.current.duration - 0.05) {
          timeRef.current = 0;
          setCurrentTime(0);
        }
        ensureAudioGraph();
        if (audio && audio.src) {
          try {
            const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : timeRef.current;
            audio.currentTime = timeRef.current % Math.max(1, dur);
          } catch {
            // ignore
          }
          void audio.play().catch(() => {});
        }
      } else if (audio) {
        audio.pause();
      }
      return next;
    });
  }, [ensureAudioGraph]);

  const handleStop = useCallback(() => {
    setIsPlaying(false);
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      try {
        audio.currentTime = 0;
      } catch {
        // ignore
      }
    }
    timeRef.current = 0;
    setCurrentTime(0);
  }, []);

  // Stamp/update a keyframe on the currently selected object
  const stampKeyframeAtNow = useCallback(
    (override?: { x?: number; y?: number; z?: number; rotX?: number; rotY?: number; rotZ?: number; scale?: number; actionId?: AnimActionId; easing?: AnimEasing }) => {
      const sel = selectionRef.current;
      if (!sel) {
        showToast('Selecione um personagem, câmera ou objeto.');
        return;
      }
      const t = Number(timeRef.current.toFixed(2));
      commitProject((prev) => {
        if (sel.kind === 'actor') {
          return {
            ...prev,
            actors: prev.actors.map((a) => {
              if (a.id !== sel.id) return a;
              const ev = evaluateTransformKeyframes(a.keyframes, t, {
                x: a.x,
                y: a.y,
                z: a.z,
                rotY: a.rotationDeg,
                scale: a.scale,
                actionId: a.actionId,
              });
              const { keyframes } = upsertTransformKeyframe(a.keyframes, {
                time: t,
                x: override?.x ?? ev.x,
                y: override?.y ?? ev.y,
                z: override?.z ?? ev.z,
                rotX: override?.rotX ?? ev.rotX,
                rotY: override?.rotY ?? ev.rotY,
                rotZ: override?.rotZ ?? ev.rotZ,
                scale: override?.scale ?? ev.scale,
                easing: override?.easing ?? 'ease',
                actionId: override?.actionId ?? ev.actionId ?? a.actionId,
              });
              return { ...a, keyframes };
            }),
          };
        }
        if (sel.kind === 'prop') {
          return {
            ...prev,
            props: prev.props.map((pr) => {
              if (pr.id !== sel.id) return pr;
              const ev = evaluateTransformKeyframes(pr.keyframes, t, {
                x: 0,
                y: 1,
                z: 0,
                rotY: 0,
                scale: 1,
              });
              const { keyframes } = upsertTransformKeyframe(pr.keyframes, {
                time: t,
                x: override?.x ?? ev.x,
                y: override?.y ?? ev.y,
                z: override?.z ?? ev.z,
                rotX: override?.rotX ?? ev.rotX,
                rotY: override?.rotY ?? ev.rotY,
                rotZ: override?.rotZ ?? ev.rotZ,
                scale: override?.scale ?? ev.scale,
                easing: override?.easing ?? 'ease',
              });
              return { ...pr, keyframes };
            }),
          };
        }
        // Camera: capture from live editor camera if available
        return {
          ...prev,
          cameras: prev.cameras.map((cam) => {
            if (cam.id !== sel.id) return cam;
            const liveCam = editorCameraRef.current.camera;
            const liveCtrl = editorCameraRef.current.controls;
            const ev = evaluateCameraKeyframes(cam.keyframes, t);
            const useLive = prev.cameraMode === 'free' && liveCam && liveCtrl;
            const { keyframes } = upsertCameraKeyframe(cam.keyframes, {
              time: t,
              posX: Number((useLive ? liveCam.position.x : ev.posX).toFixed(2)),
              posY: Number((useLive ? liveCam.position.y : ev.posY).toFixed(2)),
              posZ: Number((useLive ? liveCam.position.z : ev.posZ).toFixed(2)),
              targetX: Number((useLive ? liveCtrl.target.x : ev.targetX).toFixed(2)),
              targetY: Number((useLive ? liveCtrl.target.y : ev.targetY).toFixed(2)),
              targetZ: Number((useLive ? liveCtrl.target.z : ev.targetZ).toFixed(2)),
              fov: Math.round(useLive ? liveCam.fov : ev.fov),
              easing: override?.easing ?? 'ease',
            });
            return { ...cam, keyframes };
          }),
        };
      });
      showToast(`◆ Keyframe salvo em ${t.toFixed(1)}s!`);
    },
    [commitProject, showToast]
  );

  // Hotkeys: Space, W/E/R/Q, K, Ctrl+Z, Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleUndo();
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.key.toLowerCase() === 'q') {
        setGizmoMode('select');
      } else if (e.key.toLowerCase() === 'w') {
        setGizmoMode('translate');
      } else if (e.key.toLowerCase() === 'e') {
        setGizmoMode('rotate');
      } else if (e.key.toLowerCase() === 'r') {
        setGizmoMode('scale');
      } else if (e.key.toLowerCase() === 'k') {
        stampKeyframeAtNow();
      } else if (e.code === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [togglePlay, handleUndo, stampKeyframeAtNow, onClose]);

  // Ref callback invoked by TransformControls on drag end to persist changes & auto-keyframe
  const commitGizmoTransformRef = useRef<
    (kind: 'actor' | 'prop' | 'camera', id: string, obj: THREE.Object3D) => void
  >(() => {});

  commitGizmoTransformRef.current = (kind, id, obj) => {
    const t = Number(timeRef.current.toFixed(2));
    const px = Number(obj.position.x.toFixed(2));
    const py = Number(obj.position.y.toFixed(2));
    const pz = Number(obj.position.z.toFixed(2));
    const rx = Math.round(THREE.MathUtils.radToDeg(obj.rotation.x));
    const ry = Math.round(THREE.MathUtils.radToDeg(obj.rotation.y));
    const rz = Math.round(THREE.MathUtils.radToDeg(obj.rotation.z));
    const sc = Number(Math.max(0.25, Math.min(3.5, obj.scale.x)).toFixed(2));

    commitProject((prev) => {
      if (kind === 'actor') {
        return {
          ...prev,
          actors: prev.actors.map((a) => {
            if (a.id !== id) return a;
            if (autoKeyRef.current) {
              const ev = evaluateTransformKeyframes(a.keyframes, t, {
                x: a.x,
                y: a.y,
                z: a.z,
                rotY: a.rotationDeg,
                scale: a.scale,
                actionId: a.actionId,
              });
              const { keyframes } = upsertTransformKeyframe(a.keyframes, {
                time: t,
                x: px,
                y: py,
                z: pz,
                rotX: rx,
                rotY: ry,
                rotZ: rz,
                scale: sc,
                easing: 'ease',
                actionId: ev.actionId ?? a.actionId,
              });
              return { ...a, x: px, y: py, z: pz, rotationDeg: ry, scale: sc, keyframes };
            }
            return { ...a, x: px, y: py, z: pz, rotationDeg: ry, scale: sc };
          }),
        };
      }
      if (kind === 'prop') {
        return {
          ...prev,
          props: prev.props.map((pr) => {
            if (pr.id !== id) return pr;
            const { keyframes } = upsertTransformKeyframe(pr.keyframes, {
              time: t,
              x: px,
              y: py,
              z: pz,
              rotX: rx,
              rotY: ry,
              rotZ: rz,
              scale: sc,
              easing: 'ease',
            });
            return { ...pr, keyframes };
          }),
        };
      }
      // camera drag
      return {
        ...prev,
        cameras: prev.cameras.map((cam) => {
          if (cam.id !== id) return cam;
          const ev = evaluateCameraKeyframes(cam.keyframes, t);
          const { keyframes } = upsertCameraKeyframe(cam.keyframes, {
            time: t,
            posX: px,
            posY: Math.max(0.25, py),
            posZ: pz,
            targetX: ev.targetX,
            targetY: ev.targetY,
            targetZ: ev.targetZ,
            fov: ev.fov,
            easing: 'ease',
          });
          return { ...cam, keyframes };
        }),
      };
    });
    if (autoKeyRef.current) {
      showToast(`◆ Auto-Keyframe em ${t.toFixed(1)}s`);
    }
  };

  // Main Three.js Prisma3D Viewport Engine
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth || 640, container.clientHeight || 400);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    canvasRef.current = renderer.domElement;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x050505);
    scene.fog = new THREE.FogExp2(0x050505, 0.036);

    // Procedural Studio Environment Map for metallic props & cameras
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(
      46,
      (container.clientWidth || 640) / Math.max(1, container.clientHeight || 400),
      0.1,
      140
    );
    camera.position.set(4.5, 3.2, 7.6);

    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.enableDamping = !isSoftwareGl;
    orbit.dampingFactor = 0.06;
    orbit.minDistance = 1.8;
    orbit.maxDistance = 24;
    orbit.maxPolarAngle = Math.PI * 0.495;
    orbit.target.set(0, 1.15, 0);
    orbit.update();

    editorCameraRef.current = { camera, controls: orbit };

    const transformCtrl = new TransformControls(camera, renderer.domElement);
    transformCtrl.setSize(0.78);
    const transformHelper = transformCtrl.getHelper();
    scene.add(transformHelper);

    let draggingMeta: { kind: 'actor' | 'prop' | 'camera'; id: string; target: THREE.Object3D } | null = null;
    transformCtrl.addEventListener('dragging-changed', (ev) => {
      const isDragging = Boolean(ev.value);
      isGizmoDraggingRef.current = isDragging;
      orbit.enabled = !isDragging;
      if (!isDragging && draggingMeta) {
        commitGizmoTransformRef.current(draggingMeta.kind, draggingMeta.id, draggingMeta.target);
        draggingMeta = null;
      } else if (isDragging && selectionRef.current && transformCtrl.object) {
        draggingMeta = {
          kind: selectionRef.current.kind,
          id: selectionRef.current.id,
          target: transformCtrl.object,
        };
      }
    });

    // Balanced 3-point lighting rig
    const hemi = new THREE.HemisphereLight(0xf8fafc, 0x1e1b4b, 1.0);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfffbeb, 2.2);
    keyLight.position.set(5, 9, 6);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    const sc = 7;
    keyLight.shadow.camera.left = -sc;
    keyLight.shadow.camera.right = sc;
    keyLight.shadow.camera.top = sc;
    keyLight.shadow.camera.bottom = -sc;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.25);
    rimLight.position.set(-6, 5, -5);
    scene.add(rimLight);

    // Ground & Stage Platform
    const floorGeo = new THREE.CircleGeometry(18, 64);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x0f0f12,
      roughness: 0.65,
      metalness: 0.2,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const platformGeo = new THREE.CylinderGeometry(4.2, 4.6, 0.22, 48);
    const platformMat = new THREE.MeshStandardMaterial({
      color: 0x18181b,
      roughness: 0.4,
      metalness: 0.45,
    });
    const platform = new THREE.Mesh(platformGeo, platformMat);
    platform.position.y = -0.11;
    platform.receiveShadow = true;
    scene.add(platform);

    const outerRingGeo = new THREE.RingGeometry(4.02, 4.22, 64);
    const outerRingMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const outerRing = new THREE.Mesh(outerRingGeo, outerRingMat);
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.position.y = 0.02;
    scene.add(outerRing);

    const gridHelper = new THREE.GridHelper(24, 24, 0x3f3f46, 0x1f2937);
    gridHelper.position.y = 0.01;
    scene.add(gridHelper);

    // Bad Apple backdrop disc
    const backdropGroup = new THREE.Group();
    const bgDiscGeo = new THREE.CircleGeometry(6.8, 64);
    const bgDiscMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
    const bgDisc = new THREE.Mesh(bgDiscGeo, bgDiscMat);
    bgDisc.position.set(0, 2.8, -6.4);
    backdropGroup.add(bgDisc);
    const bgHaloGeo = new THREE.RingGeometry(6.95, 7.22, 64);
    const bgHaloMat = new THREE.MeshBasicMaterial({
      color: 0xf8fafc,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
    });
    const bgHalo = new THREE.Mesh(bgHaloGeo, bgHaloMat);
    bgHalo.position.set(0, 2.8, -6.45);
    backdropGroup.add(bgHalo);
    scene.add(backdropGroup);

    // Switchable 3D stage scenarios (Rua Neon, Praia, Arena Ouro, Palco Neon)
    const scenarios = createStageScenarios();
    scene.add(scenarios.neonCity, scenarios.praiaSunset, scenarios.arenaGold, scenarios.neonStage);

    // Beat equalizer bars via InstancedMesh (clean single draw call)
    const barCount = 24;
    const eqGeo = new THREE.BoxGeometry(0.18, 1, 0.18);
    const eqMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.82 });
    const eqInst = new THREE.InstancedMesh(eqGeo, eqMat, barCount);
    eqInst.frustumCulled = false;
    scene.add(eqInst);
    const eqDummy = new THREE.Object3D();

    const silhouetteMat = new THREE.MeshBasicMaterial({ color: 0x050505 });

    // Motion Path Line & Keyframe Dots Group
    const pathGroup = new THREE.Group();
    scene.add(pathGroup);
    let lastPathSig = '';
    const dotGeo = new THREE.OctahedronGeometry(0.095, 0);

    // Dynamic entity containers
    const actorsRoot = new THREE.Group();
    const propsRoot = new THREE.Group();
    const camerasRoot = new THREE.Group();
    scene.add(actorsRoot, propsRoot, camerasRoot);

    const actorsMap = new Map<string, ActorRuntime>();
    const propsMap = new Map<string, PropRuntime>();
    const camsMap = new Map<string, CameraRuntime>();

    const hitProxyMat = new THREE.MeshBasicMaterial({ visible: false });
    const actorProxyGeo = new THREE.CylinderGeometry(0.45, 0.45, 1.85, 8);
    const propProxyGeo = new THREE.SphereGeometry(0.65, 8, 8);

    const syncEntities = (p: AnimProject) => {
      // Actors
      const actorIds = new Set(p.actors.map((a) => a.id));
      for (const [id, rt] of actorsMap.entries()) {
        if (!actorIds.has(id)) {
          if (transformCtrl.object === rt.rig.root) transformCtrl.detach();
          actorsRoot.remove(rt.rig.root, rt.ring);
          disposeSceneGroup(rt.rig.root);
          rt.ring.geometry.dispose();
          rt.ringMat.dispose();
          actorsMap.delete(id);
        }
      }
      for (const actor of p.actors) {
        const key = `${actor.characterId}:${actor.elGatoOutfit || 'classic'}`;
        const existing = actorsMap.get(actor.id);
        if (existing && existing.charKey === key) {
          existing.ringMat.color.set(actor.color);
          continue;
        }
        if (existing) {
          if (transformCtrl.object === existing.rig.root) transformCtrl.detach();
          actorsRoot.remove(existing.rig.root, existing.ring);
          disposeSceneGroup(existing.rig.root);
          existing.ring.geometry.dispose();
          existing.ringMat.dispose();
          actorsMap.delete(actor.id);
        }
        const rig = createCharacterModel(
          actor.characterId,
          actor.characterId === 'elgato' ? { elGatoOutfit: actor.elGatoOutfit || 'classic' } : undefined
        );
        rig.root.traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.isMesh) {
            m.castShadow = !isSoftwareGl;
            m.receiveShadow = true;
          }
        });
        const hitProxy = new THREE.Mesh(actorProxyGeo, hitProxyMat);
        hitProxy.position.y = 0.92;
        hitProxy.userData = { selectKind: 'actor', selectId: actor.id };
        rig.root.add(hitProxy);

        const ringMat = new THREE.MeshBasicMaterial({
          color: actor.color,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.72,
          polygonOffset: true,
          polygonOffsetFactor: -1,
        });
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.7, 32), ringMat);
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.03;
        actorsRoot.add(rig.root, ring);
        actorsMap.set(actor.id, { actorId: actor.id, charKey: key, rig, ring, ringMat, hitProxy });
      }

      // Props
      const propIds = new Set(p.props.map((pr) => pr.id));
      for (const [id, rt] of propsMap.entries()) {
        if (!propIds.has(id)) {
          if (transformCtrl.object === rt.rig.root) transformCtrl.detach();
          propsRoot.remove(rt.rig.root);
          disposeSceneGroup(rt.rig.root);
          propsMap.delete(id);
        }
      }
      for (const prop of p.props) {
        const sig = `${prop.type}:${prop.color}:${prop.emissive}:${prop.intensity}`;
        const existing = propsMap.get(prop.id);
        if (existing && existing.sig === sig) continue;
        if (existing) {
          if (transformCtrl.object === existing.rig.root) transformCtrl.detach();
          propsRoot.remove(existing.rig.root);
          disposeSceneGroup(existing.rig.root);
          propsMap.delete(prop.id);
        }
        const rig = createPropRig(prop.type, prop.color, prop.emissive, prop.intensity);
        const hitProxy = new THREE.Mesh(propProxyGeo, hitProxyMat);
        hitProxy.userData = { selectKind: 'prop', selectId: prop.id };
        rig.root.add(hitProxy);
        propsRoot.add(rig.root);
        propsMap.set(prop.id, { propId: prop.id, sig, rig, hitProxy });
      }

      // Cameras
      const camIds = new Set(p.cameras.map((c) => c.id));
      for (const [id, rt] of camsMap.entries()) {
        if (!camIds.has(id)) {
          if (transformCtrl.object === rt.rig.root) transformCtrl.detach();
          camerasRoot.remove(rt.rig.root);
          disposeSceneGroup(rt.rig.root);
          camsMap.delete(id);
        }
      }
      for (const camObj of p.cameras) {
        const existing = camsMap.get(camObj.id);
        if (existing) {
          existing.rig.accentMat.color.set(camObj.color);
          continue;
        }
        const rig = createCameraHelperRig(camObj.color);
        const hitProxy = new THREE.Mesh(propProxyGeo, hitProxyMat);
        hitProxy.userData = { selectKind: 'camera', selectId: camObj.id };
        rig.root.add(hitProxy);
        camerasRoot.add(rig.root);
        camsMap.set(camObj.id, { camId: camObj.id, rig, hitProxy });
      }
    };

    const rebuildMotionPaths = (p: AnimProject, sel: AnimSelection | null) => {
      const sig = `${p.showMotionPaths}:${p.cameraMode}:${sel?.kind || ''}:${sel?.id || ''}:${JSON.stringify(
        sel?.kind === 'actor'
          ? p.actors.find((a) => a.id === sel.id)?.keyframes
          : sel?.kind === 'prop'
          ? p.props.find((pr) => pr.id === sel.id)?.keyframes
          : sel?.kind === 'camera'
          ? p.cameras.find((c) => c.id === sel.id)?.keyframes
          : null
      )}`;
      if (sig === lastPathSig) return;
      lastPathSig = sig;

      while (pathGroup.children.length > 0) {
        const ch = pathGroup.children[0] as THREE.Mesh;
        pathGroup.remove(ch);
        if (ch.geometry && ch.geometry !== dotGeo) ch.geometry.dispose();
        if (ch.material && !Array.isArray(ch.material)) ch.material.dispose();
      }

      if (!p.showMotionPaths || p.cameraMode !== 'free' || !sel) return;

      let pts: THREE.Vector3[] = [];
      let lineColor = '#38bdf8';

      if (sel.kind === 'actor') {
        const a = p.actors.find((x) => x.id === sel.id);
        if (a && a.keyframes.length > 0) {
          lineColor = a.color;
          const sorted = [...a.keyframes].sort((u, v) => u.time - v.time);
          pts = sorted.map((k) => new THREE.Vector3(k.x, k.y + 0.12, k.z));
        }
      } else if (sel.kind === 'prop') {
        const pr = p.props.find((x) => x.id === sel.id);
        if (pr && pr.keyframes.length > 0) {
          lineColor = pr.color;
          const sorted = [...pr.keyframes].sort((u, v) => u.time - v.time);
          pts = sorted.map((k) => new THREE.Vector3(k.x, k.y, k.z));
        }
      } else if (sel.kind === 'camera') {
        const cm = p.cameras.find((x) => x.id === sel.id);
        if (cm && cm.keyframes.length > 0) {
          lineColor = cm.color;
          const sorted = [...cm.keyframes].sort((u, v) => u.time - v.time);
          pts = sorted.map((k) => new THREE.Vector3(k.posX, k.posY, k.posZ));
        }
      }

      if (pts.length >= 2) {
        const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.3);
        const curvePts = curve.getPoints(Math.max(24, pts.length * 14));
        const lGeo = new THREE.BufferGeometry().setFromPoints(curvePts);
        const lMat = new THREE.LineBasicMaterial({ color: lineColor, transparent: true, opacity: 0.85 });
        pathGroup.add(new THREE.Line(lGeo, lMat));
      }
      const dMat = new THREE.MeshBasicMaterial({ color: lineColor });
      for (const pt of pts) {
        const dot = new THREE.Mesh(dotGeo, dMat);
        dot.position.copy(pt);
        pathGroup.add(dot);
      }
    };

    const applyTheme = (theme: AnimStageTheme, beat: number, invertFlash: boolean) => {
      scenarios.neonCity.visible = theme === 'neon_city';
      scenarios.praiaSunset.visible = theme === 'praia_sunset';
      scenarios.arenaGold.visible = theme === 'arena_gold';
      scenarios.neonStage.visible = theme === 'neon_stage';

      if (theme === 'chroma_green') {
        (scene.background as THREE.Color).setHex(0x00b140);
        (scene.fog as THREE.FogExp2).color.setHex(0x00b140);
        (scene.fog as THREE.FogExp2).density = 0;
        backdropGroup.visible = false;
        gridHelper.visible = false;
        floor.visible = false;
        platform.visible = false;
        outerRing.visible = false;
        eqInst.visible = false;
        keyLight.color.setHex(0xffffff);
        keyLight.intensity = 2.1;
        rimLight.color.setHex(0xffffff);
        hemi.intensity = 1.15;
        return;
      }

      floor.visible = true;
      platform.visible = true;
      outerRing.visible = true;
      eqInst.visible = true;
      (scene.fog as THREE.FogExp2).density = theme === 'estudio_branco' ? 0.022 : 0.036;
      keyLight.intensity = 2.2;
      hemi.intensity = 1.0;

      if (theme === 'bad_apple') {
        const bgHex = invertFlash ? 0xf8fafc : 0x050505;
        const fgHex = invertFlash ? 0x050505 : 0xf8fafc;
        (scene.background as THREE.Color).setHex(bgHex);
        (scene.fog as THREE.FogExp2).color.setHex(bgHex);
        floorMat.color.setHex(invertFlash ? 0xe5e7eb : 0x09090b);
        platformMat.color.setHex(invertFlash ? 0xffffff : 0x111114);
        outerRingMat.color.setHex(fgHex);
        eqMat.color.setHex(fgHex);
        bgDiscMat.color.setHex(fgHex);
        bgHaloMat.color.setHex(fgHex);
        backdropGroup.visible = true;
        backdropGroup.scale.setScalar(1 + beat * 0.04);
        gridHelper.visible = !invertFlash;
        keyLight.color.setHex(0xffffff);
        rimLight.color.setHex(0xe2e8f0);
        silhouetteMat.color.setHex(invertFlash ? 0x050505 : 0x09090b);
        return;
      }
      backdropGroup.visible = false;
      gridHelper.visible = theme !== 'praia_sunset' && theme !== 'estudio_branco';
      if (theme === 'estudio_branco') {
        (scene.background as THREE.Color).setHex(0xf1f5f9);
        (scene.fog as THREE.FogExp2).color.setHex(0xf1f5f9);
        floorMat.color.setHex(0xe2e8f0);
        platformMat.color.setHex(0xffffff);
        outerRingMat.color.setHex(0x18181b);
        eqMat.color.setHex(0x3f3f46);
        keyLight.color.setHex(0xffffff);
        rimLight.color.setHex(0xcbd5e1);
        hemi.intensity = 1.25;
      } else if (theme === 'neon_stage') {
        (scene.background as THREE.Color).setHex(0x09071a);
        (scene.fog as THREE.FogExp2).color.setHex(0x09071a);
        floorMat.color.setHex(0x0e0c24);
        platformMat.color.setHex(0x18133a);
        outerRingMat.color.setHex(0x22d3ee);
        eqMat.color.setHex(0xa855f7);
        keyLight.color.setHex(0xf0f9ff);
        rimLight.color.setHex(0xd946ef);
      } else if (theme === 'neon_city') {
        (scene.background as THREE.Color).setHex(0x070918);
        (scene.fog as THREE.FogExp2).color.setHex(0x070918);
        floorMat.color.setHex(0x111827);
        platformMat.color.setHex(0x1f2937);
        outerRingMat.color.setHex(0xf43f5e);
        eqMat.color.setHex(0x22d3ee);
        keyLight.color.setHex(0xe0f2fe);
        rimLight.color.setHex(0xf43f5e);
      } else if (theme === 'arena_gold') {
        (scene.background as THREE.Color).setHex(0x140e07);
        (scene.fog as THREE.FogExp2).color.setHex(0x140e07);
        floorMat.color.setHex(0x1e160b);
        platformMat.color.setHex(0x291d0e);
        outerRingMat.color.setHex(0xf59e0b);
        eqMat.color.setHex(0xfacc15);
        keyLight.color.setHex(0xfffbeb);
        rimLight.color.setHex(0xf59e0b);
      } else {
        // praia_sunset
        (scene.background as THREE.Color).setHex(0x431a2e);
        (scene.fog as THREE.FogExp2).color.setHex(0x431a2e);
        floorMat.color.setHex(0x0e7490);
        platformMat.color.setHex(0xe7c18a);
        outerRingMat.color.setHex(0xfb923c);
        eqMat.color.setHex(0xfde047);
        keyLight.color.setHex(0xffedd5);
        rimLight.color.setHex(0xf97316);
      }
    };

    // Click-to-select via raycasting (distinguish click from orbit drag)
    const dom = renderer.domElement;
    let downX = 0;
    let downY = 0;
    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };
    const onPointerUp = (e: PointerEvent) => {
      if (isGizmoDraggingRef.current) return;
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
      const rect = dom.getBoundingClientRect();
      _tmpPointer.x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      _tmpPointer.y = -((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
      _tmpRaycaster.setFromCamera(_tmpPointer, camera);

      const proxies: THREE.Object3D[] = [];
      for (const rt of actorsMap.values()) {
        if (rt.rig.root.visible) proxies.push(rt.hitProxy);
      }
      for (const rt of propsMap.values()) {
        if (rt.rig.root.visible) proxies.push(rt.hitProxy);
      }
      if (projectRef.current.cameraMode === 'free') {
        for (const rt of camsMap.values()) proxies.push(rt.hitProxy);
      }
      const hits = _tmpRaycaster.intersectObjects(proxies, false);
      if (hits.length > 0) {
        const ud = hits[0].object.userData as { selectKind: 'actor' | 'prop' | 'camera'; selectId: string };
        setSelection({ kind: ud.selectKind, id: ud.selectId });
      }
    };
    dom.addEventListener('pointerdown', onPointerDown);
    dom.addEventListener('pointerup', onPointerUp);

    const onResize = () => {
      if (!container) return;
      const w = Math.max(100, container.clientWidth);
      const h = Math.max(100, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(container);

    const freqData = new Uint8Array(64);
    let rafId = 0;
    let lastPerf = performance.now();
    let lastUiSync = 0;

    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, Math.max(0.001, (now - lastPerf) / 1000));
      lastPerf = now;

      const p = projectRef.current;
      let t = timeRef.current;
      if (isPlayingRef.current) {
        t += dt * playbackRateRef.current;
        if (t >= p.duration) {
          if (loopRef.current) {
            t = 0;
            const audio = audioRef.current;
            if (audio && audio.src) {
              try {
                audio.currentTime = 0;
              } catch {
                // ignore
              }
              void audio.play().catch(() => {});
            }
          } else {
            t = p.duration;
            setIsPlaying(false);
            audioRef.current?.pause();
          }
        }
        timeRef.current = t;
        if (now - lastUiSync > 50) {
          lastUiSync = now;
          setCurrentTime(t);
        }
      }

      // Beat energy
      let beatEnergy = 0;
      const track = ANIM_MUSIC_TRACKS.find((tr) => tr.id === p.musicId);
      const bpm = track?.bpm ?? 128;
      if (p.autoBeatPulse) {
        if (analyserRef.current && isPlayingRef.current && !isMutedRef.current) {
          analyserRef.current.getByteFrequencyData(freqData);
          let sum = 0;
          for (let i = 0; i < 12; i++) sum += freqData[i];
          beatEnergy = Math.min(1, sum / (12 * 210));
        }
        if (beatEnergy < 0.08 && isPlayingRef.current) {
          const beatPhase = (t * (bpm / 60)) % 1;
          beatEnergy = Math.pow(Math.max(0, 1 - beatPhase * 2.2), 2) * 0.72;
        }
      }

      const invertBeat =
        p.theme === 'bad_apple' &&
        p.silhouetteBadApple &&
        isPlayingRef.current &&
        Math.floor(t / 4) % 2 === 1;
      applyTheme(p.theme, beatEnergy, invertBeat);

      // Update Instanced equalizer bars
      for (let i = 0; i < barCount; i++) {
        let h = 0.25 + beatEnergy * 1.1;
        if (analyserRef.current && isPlayingRef.current && !isMutedRef.current) {
          const idx = Math.min(freqData.length - 1, Math.floor((i / barCount) * 32));
          h = 0.2 + (freqData[idx] / 255) * 2.8;
        } else {
          h = 0.25 + Math.abs(Math.sin(t * 4.2 + i * 0.55)) * (isPlayingRef.current ? 1.45 : 0.4);
        }
        const ang = (i / barCount) * Math.PI * 1.4 - Math.PI * 0.7;
        eqDummy.position.set(Math.sin(ang) * 4.95, h * 0.5, -Math.cos(ang) * 4.95);
        eqDummy.rotation.set(0, -ang, 0);
        eqDummy.scale.set(1, h, 1);
        eqDummy.updateMatrix();
        eqInst.setMatrixAt(i, eqDummy.matrix);
      }
      eqInst.instanceMatrix.needsUpdate = true;
      outerRing.scale.setScalar(1 + beatEnergy * 0.045);

      syncEntities(p);
      const sel = selectionRef.current;
      const gMode = gizmoModeRef.current;
      const isEditorFreeView = p.cameraMode === 'free';
      const useSilhouette = p.theme === 'bad_apple' && p.silhouetteBadApple && invertBeat;

      // Evaluate & pose Actors
      for (const actor of p.actors) {
        const rt = actorsMap.get(actor.id);
        if (!rt) continue;
        const tr = computeEntryTransform(actor, t);
        rt.rig.root.visible = tr.visible;
        rt.ring.visible = tr.visible;
        if (!tr.visible) continue;

        const isBeingDragged = isGizmoDraggingRef.current && transformCtrl.object === rt.rig.root;
        const ev = evaluateTransformKeyframes(actor.keyframes, t, {
          x: actor.x,
          y: actor.y,
          z: actor.z,
          rotY: actor.rotationDeg,
          scale: actor.scale,
          actionId: actor.actionId,
        });

        if (!isBeingDragged) {
          const beatScale = 1 + (p.autoBeatPulse ? beatEnergy * 0.032 : 0);
          rt.rig.root.scale.setScalar(ev.scale * beatScale * tr.scaleMul);
          rt.rig.root.position.set(ev.x, ev.y + tr.yOffset, ev.z);
          const spin = actor.spinSlowly ? t * 0.85 : 0;
          rt.rig.root.rotation.set(
            THREE.MathUtils.degToRad(ev.rotX),
            THREE.MathUtils.degToRad(ev.rotY) + tr.spinOffset + spin,
            THREE.MathUtils.degToRad(ev.rotZ)
          );
        }

        rt.ring.position.set(rt.rig.root.position.x, Math.max(0.03, ev.y + 0.03), rt.rig.root.position.z);
        const isSel = sel?.kind === 'actor' && sel.id === actor.id;
        rt.ring.scale.setScalar(ev.scale * (isSel ? 1.18 : 0.92));
        rt.ringMat.opacity = isSel ? 0.95 : 0.28;

        applyActorSilhouette(rt.rig, useSilhouette, silhouetteMat);

        const activeActId = ev.actionId ?? actor.actionId;
        const actionSpec = ANIM_ACTIONS.find((a) => a.id === activeActId) || ANIM_ACTIONS[0];
        const age = Math.max(0, t - actor.appearAt);
        const loopProg = (age % 2.4) / 2.4;
        animateCharacterRig(rt.rig, isPlayingRef.current ? t : now * 0.001, actionSpec.moveSpeed ?? 0, {
          emoteId: actionSpec.emoteId ?? null,
          emoteTime: isPlayingRef.current ? age : now * 0.001,
          inAir: actionSpec.inAir,
          surfing: actionSpec.surfing,
          cutsceneSkillId: actionSpec.cutsceneSkillId ?? null,
          cutsceneProgress: actionSpec.cutsceneSkillId ? loopProg : undefined,
        });
      }

      // Evaluate & pose Props / Lights
      for (const prop of p.props) {
        const rt = propsMap.get(prop.id);
        if (!rt) continue;
        rt.rig.root.visible = prop.visible;
        if (!prop.visible) continue;
        const isBeingDragged = isGizmoDraggingRef.current && transformCtrl.object === rt.rig.root;
        if (!isBeingDragged) {
          const ev = evaluateTransformKeyframes(prop.keyframes, t, {
            x: 0,
            y: 1.5,
            z: -2,
            rotY: 0,
            scale: 1,
          });
          rt.rig.root.position.set(ev.x, ev.y, ev.z);
          rt.rig.root.rotation.set(
            THREE.MathUtils.degToRad(ev.rotX),
            THREE.MathUtils.degToRad(ev.rotY),
            THREE.MathUtils.degToRad(ev.rotZ)
          );
          rt.rig.root.scale.setScalar(ev.scale);
        }
      }

      // Evaluate & pose 3D Camera Objects (visible in Free Editor View)
      for (const camObj of p.cameras) {
        const rt = camsMap.get(camObj.id);
        if (!rt) continue;
        rt.rig.root.visible = isEditorFreeView;
        const isBeingDragged = isGizmoDraggingRef.current && transformCtrl.object === rt.rig.root;
        if (!isBeingDragged) {
          const ev = evaluateCameraKeyframes(camObj.keyframes, t);
          rt.rig.root.position.set(ev.posX, ev.posY, ev.posZ);
          _tmpLookTarget.set(ev.targetX, ev.targetY, ev.targetZ);
          rt.rig.root.lookAt(_tmpLookTarget);
          // Camera helper lens faces -Z, rotate Y by PI
          rt.rig.root.rotateY(Math.PI);
        }
      }

      // Attach / detach TransformControls gizmo
      const canShowGizmo = isEditorFreeView && gMode !== 'select' && !isPlayingRef.current && sel !== null;
      let targetObj: THREE.Object3D | null = null;
      if (canShowGizmo && sel) {
        if (sel.kind === 'actor') targetObj = actorsMap.get(sel.id)?.rig.root ?? null;
        else if (sel.kind === 'prop') targetObj = propsMap.get(sel.id)?.rig.root ?? null;
        else if (sel.kind === 'camera') targetObj = camsMap.get(sel.id)?.rig.root ?? null;
      }

      if (targetObj && targetObj.visible) {
        if (transformCtrl.object !== targetObj) transformCtrl.attach(targetObj);
        transformCtrl.setMode(gMode === 'select' ? 'translate' : gMode);
        transformHelper.visible = true;
      } else {
        if (transformCtrl.object) transformCtrl.detach();
        transformHelper.visible = false;
      }

      rebuildMotionPaths(p, sel);

      // Render Camera Selection (Locked Still vs Free Orbit vs Active Animated Camera vs Presets)
      if (p.cameraMode === 'free') {
        orbit.enabled = !isGizmoDraggingRef.current;
        orbit.update();
        if (Math.abs(camera.fov - 46) > 0.2) {
          camera.fov = THREE.MathUtils.damp(camera.fov, 46, 6, dt);
          camera.updateProjectionMatrix();
        }
      } else if (p.cameraMode === 'locked') {
        orbit.enabled = false;
        const lc = p.lockedCamera || {
          posX: 0,
          posY: 1.85,
          posZ: 6.1,
          targetX: 0,
          targetY: 1.15,
          targetZ: 0,
          fov: 46,
        };
        camera.position.set(lc.posX, lc.posY, lc.posZ);
        camera.lookAt(lc.targetX, lc.targetY, lc.targetZ);
        if (Math.abs(camera.fov - lc.fov) > 0.1) {
          camera.fov = lc.fov;
          camera.updateProjectionMatrix();
        }
      } else {
        orbit.enabled = false;
        if (p.cameraMode === 'active_cam') {
          const activeCamObj = p.cameras.find((c) => c.id === p.activeCameraId) || p.cameras[0];
          const ev = evaluateCameraKeyframes(activeCamObj?.keyframes || [], t);
          _tmpCamPos.set(ev.posX, ev.posY, ev.posZ);
          _tmpLookTarget.set(ev.targetX, ev.targetY, ev.targetZ);
          camera.position.copy(_tmpCamPos);
          camera.lookAt(_tmpLookTarget);
          if (Math.abs(camera.fov - ev.fov) > 0.1) {
            camera.fov = ev.fov;
            camera.updateProjectionMatrix();
          }
        } else if (p.cameraMode === 'orbit360') {
          const yaw = isPlayingRef.current ? t * 0.55 : now * 0.00025;
          camera.position.set(Math.sin(yaw) * 6.4, 2.35, Math.cos(yaw) * 6.4);
          camera.lookAt(0, 1.15, 0);
        } else if (p.cameraMode === 'front') {
          camera.position.set(0, 1.9, 5.9);
          camera.lookAt(0, 1.15, 0);
        } else if (p.cameraMode === 'closeup') {
          camera.position.set(Math.sin(t * 0.45) * 1.1, 1.55, 3.3);
          camera.lookAt(0, 1.32, 0);
        } else if (p.cameraMode === 'beat_dynamic') {
          const yaw = Math.sin(t * 0.52) * 0.65;
          const dist = 5.9 - beatEnergy * 0.85;
          camera.position.set(Math.sin(yaw) * dist, 1.95 + Math.sin(t * 0.35) * 0.4, Math.cos(yaw) * dist);
          camera.lookAt(0, 1.15, 0);
        }
      }

      renderer.render(scene, camera);
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      dom.removeEventListener('pointerdown', onPointerDown);
      dom.removeEventListener('pointerup', onPointerUp);
      transformCtrl.dispose();
      orbit.dispose();
      for (const rt of actorsMap.values()) {
        disposeSceneGroup(rt.rig.root);
        rt.ring.geometry.dispose();
        rt.ringMat.dispose();
      }
      for (const rt of propsMap.values()) disposeSceneGroup(rt.rig.root);
      for (const rt of camsMap.values()) disposeSceneGroup(rt.rig.root);
      actorsMap.clear();
      propsMap.clear();
      camsMap.clear();
      dotGeo.dispose();
      hitProxyMat.dispose();
      actorProxyGeo.dispose();
      propProxyGeo.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      platformGeo.dispose();
      platformMat.dispose();
      outerRingGeo.dispose();
      outerRingMat.dispose();
      bgDiscGeo.dispose();
      bgDiscMat.dispose();
      bgHaloGeo.dispose();
      bgHaloMat.dispose();
      eqGeo.dispose();
      eqMat.dispose();
      scenarios.dispose();
      silhouetteMat.dispose();
      envTex.dispose();
      renderer.dispose();
      canvasRef.current = null;
      editorCameraRef.current = { camera: null, controls: null };
    };
  }, []);

  // Entity CRUD actions
  const addActor = useCallback(
    (charId: CharacterId) => {
      const cfg = CHARACTERS[charId];
      const idx = projectRef.current.actors.length;
      const spreadX = idx === 0 ? 0 : (idx % 2 === 1 ? -1 : 1) * (1.2 + Math.floor(idx / 2) * 0.85);
      const x = Number(Math.max(-3.5, Math.min(3.5, spreadX)).toFixed(1));
      const z = idx > 3 ? -1.1 : 0;
      const rot = spreadX < 0 ? 15 : spreadX > 0 ? -15 : 0;
      const actionId: AnimActionId =
        charId === 'goku' ? 'super_saiyan' : charId === 'elgato' ? 'ult_elgato' : 'booyah_dance';
      const appearAt = Number(Math.max(0, Math.min(projectRef.current.duration - 1.5, timeRef.current)).toFixed(1));
      const newActor: AnimActorTrack = {
        id: `actor_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        characterId: charId,
        label: cfg?.name || charId,
        elGatoOutfit: charId === 'elgato' ? defaultElGatoOutfit : undefined,
        actionId,
        appearAt,
        disappearAt: projectRef.current.duration,
        entryStyle: 'pop',
        x,
        y: 0,
        z,
        rotationDeg: rot,
        scale: 1,
        color: ACTOR_COLORS[idx % ACTOR_COLORS.length],
        visible: true,
        keyframes: [
          {
            id: `kf_${Date.now()}`,
            time: appearAt,
            x,
            y: 0,
            z,
            rotX: 0,
            rotY: rot,
            rotZ: 0,
            scale: 1,
            easing: 'ease',
            actionId,
          },
        ],
      };
      commitProject((prev) => ({ ...prev, actors: [...prev.actors, newActor] }));
      setSelection({ kind: 'actor', id: newActor.id });
      setMobilePanel('right');
      showToast(`${newActor.label} adicionado!`);
    },
    [defaultElGatoOutfit, commitProject, showToast]
  );

  const addProp = useCallback(
    (type: AnimPropType) => {
      const spec = ANIM_PROP_CATALOG.find((c) => c.type === type) || ANIM_PROP_CATALOG[0];
      const count = projectRef.current.props.length;
      const x = Number(((count % 3) - 1) * 1.8);
      const y = type === 'spotlight' ? 4.2 : type === 'ring' ? 1.6 : 1.0;
      const z = type === 'spotlight' ? 2.0 : -1.8;
      const np: AnimPropObject = {
        id: `prop_${Date.now()}`,
        name: `${spec.label} ${count + 1}`,
        type,
        color: spec.color,
        emissive: spec.emissive,
        intensity: 1.8,
        visible: true,
        keyframes: [
          {
            id: `pkf_${Date.now()}`,
            time: Number(timeRef.current.toFixed(1)),
            x,
            y,
            z,
            rotX: 0,
            rotY: 0,
            rotZ: 0,
            scale: 1,
            easing: 'ease',
          },
        ],
      };
      commitProject((prev) => ({ ...prev, props: [...prev.props, np] }));
      setSelection({ kind: 'prop', id: np.id });
      setMobilePanel('right');
      showToast(`${np.name} adicionado!`);
    },
    [commitProject, showToast]
  );

  const addCamera = useCallback(() => {
    const idx = projectRef.current.cameras.length + 1;
    const liveCam = editorCameraRef.current.camera;
    const liveCtrl = editorCameraRef.current.controls;
    const nc: AnimCameraObject = {
      id: `cam_${Date.now()}`,
      name: `Câmera ${idx}`,
      color: ACTOR_COLORS[(idx + 1) % ACTOR_COLORS.length],
      keyframes: [
        {
          id: `ckf_${Date.now()}`,
          time: Number(timeRef.current.toFixed(1)),
          posX: Number((liveCam ? liveCam.position.x : 2.5).toFixed(2)),
          posY: Number((liveCam ? liveCam.position.y : 2.2).toFixed(2)),
          posZ: Number((liveCam ? liveCam.position.z : 5.4).toFixed(2)),
          targetX: Number((liveCtrl ? liveCtrl.target.x : 0).toFixed(2)),
          targetY: Number((liveCtrl ? liveCtrl.target.y : 1.2).toFixed(2)),
          targetZ: Number((liveCtrl ? liveCtrl.target.z : 0).toFixed(2)),
          fov: 45,
          easing: 'ease',
        },
      ],
    };
    commitProject((prev) => ({
      ...prev,
      cameras: [...prev.cameras, nc],
      activeCameraId: nc.id,
    }));
    setSelection({ kind: 'camera', id: nc.id });
    setMobilePanel('right');
    showToast(`${nc.name} criada!`);
  }, [commitProject, showToast]);

  const deleteSelection = useCallback(() => {
    const sel = selectionRef.current;
    if (!sel) return;
    commitProject((prev) => {
      if (sel.kind === 'actor') {
        const next = prev.actors.filter((a) => a.id !== sel.id);
        setSelection(next[0] ? { kind: 'actor', id: next[0].id } : null);
        return { ...prev, actors: next };
      }
      if (sel.kind === 'prop') {
        const next = prev.props.filter((p) => p.id !== sel.id);
        setSelection(next[0] ? { kind: 'prop', id: next[0].id } : prev.actors[0] ? { kind: 'actor', id: prev.actors[0].id } : null);
        return { ...prev, props: next };
      }
      if (prev.cameras.length <= 1) {
        showToast('Mantenha pelo menos 1 câmera.');
        return prev;
      }
      const next = prev.cameras.filter((c) => c.id !== sel.id);
      setSelection({ kind: 'camera', id: next[0].id });
      return { ...prev, cameras: next, activeCameraId: prev.activeCameraId === sel.id ? next[0].id : prev.activeCameraId };
    });
    showToast('Item removido.');
  }, [commitProject, showToast]);

  const duplicateActor = useCallback(
    (id: string) => {
      const orig = projectRef.current.actors.find((a) => a.id === id);
      if (!orig) return;
      const copy: AnimActorTrack = {
        ...orig,
        id: `actor_${Date.now()}`,
        label: `${orig.label} 2`,
        x: Math.min(3.5, orig.x + 1.1),
        keyframes: orig.keyframes.map((k, idx) => ({
          ...k,
          id: `kf_dup_${Date.now()}_${idx}`,
          x: Math.min(3.5, k.x + 1.1),
        })),
      };
      commitProject((prev) => ({ ...prev, actors: [...prev.actors, copy] }));
      setSelection({ kind: 'actor', id: copy.id });
      showToast('Personagem duplicado!');
    },
    [commitProject, showToast]
  );

  // Keyframe operations: delete, copy, paste, easing, jump prev/next
  const activeTransformEval = useMemo(() => {
    if (selectedActor) {
      return evaluateTransformKeyframes(selectedActor.keyframes, currentTime, {
        x: selectedActor.x,
        y: selectedActor.y,
        z: selectedActor.z,
        rotY: selectedActor.rotationDeg,
        scale: selectedActor.scale,
        actionId: selectedActor.actionId,
      });
    }
    if (selectedProp) {
      return evaluateTransformKeyframes(selectedProp.keyframes, currentTime, {
        x: 0,
        y: 1.5,
        z: -2,
        rotY: 0,
        scale: 1,
      });
    }
    return null;
  }, [selectedActor, selectedProp, currentTime]);

  const activeCameraEval = useMemo(
    () => (selectedCamera ? evaluateCameraKeyframes(selectedCamera.keyframes, currentTime) : null),
    [selectedCamera, currentTime]
  );

  const currentKfEasing = useMemo<AnimEasing>(() => {
    if (selectedActor && activeTransformEval?.activeKeyframeId) {
      return selectedActor.keyframes.find((k) => k.id === activeTransformEval.activeKeyframeId)?.easing ?? 'ease';
    }
    if (selectedProp && activeTransformEval?.activeKeyframeId) {
      return selectedProp.keyframes.find((k) => k.id === activeTransformEval.activeKeyframeId)?.easing ?? 'ease';
    }
    if (selectedCamera && activeCameraEval?.activeKeyframeId) {
      return selectedCamera.keyframes.find((k) => k.id === activeCameraEval.activeKeyframeId)?.easing ?? 'ease';
    }
    return 'ease';
  }, [selectedActor, selectedProp, selectedCamera, activeTransformEval, activeCameraEval]);

  const handleSetEasing = useCallback(
    (easing: AnimEasing) => {
      const sel = selectionRef.current;
      if (!sel) return;
      const t = timeRef.current;
      commitProject((prev) => {
        if (sel.kind === 'actor') {
          return {
            ...prev,
            actors: prev.actors.map((a) => {
              if (a.id !== sel.id) return a;
              const hit = a.keyframes.find((k) => Math.abs(k.time - t) < 0.08);
              if (hit) {
                return { ...a, keyframes: a.keyframes.map((k) => (k.id === hit.id ? { ...k, easing } : k)) };
              }
              const ev = evaluateTransformKeyframes(a.keyframes, t, {
                x: a.x,
                y: a.y,
                z: a.z,
                rotY: a.rotationDeg,
                scale: a.scale,
                actionId: a.actionId,
              });
              return {
                ...a,
                keyframes: upsertTransformKeyframe(a.keyframes, { time: t, ...ev, easing }).keyframes,
              };
            }),
          };
        }
        if (sel.kind === 'prop') {
          return {
            ...prev,
            props: prev.props.map((pr) => {
              if (pr.id !== sel.id) return pr;
              const hit = pr.keyframes.find((k) => Math.abs(k.time - t) < 0.08);
              if (hit) {
                return { ...pr, keyframes: pr.keyframes.map((k) => (k.id === hit.id ? { ...k, easing } : k)) };
              }
              const ev = evaluateTransformKeyframes(pr.keyframes, t, { x: 0, y: 1, z: 0, rotY: 0, scale: 1 });
              return {
                ...pr,
                keyframes: upsertTransformKeyframe(pr.keyframes, { time: t, ...ev, easing }).keyframes,
              };
            }),
          };
        }
        return {
          ...prev,
          cameras: prev.cameras.map((cam) => {
            if (cam.id !== sel.id) return cam;
            const hit = cam.keyframes.find((k) => Math.abs(k.time - t) < 0.08);
            if (hit) {
              return { ...cam, keyframes: cam.keyframes.map((k) => (k.id === hit.id ? { ...k, easing } : k)) };
            }
            const ev = evaluateCameraKeyframes(cam.keyframes, t);
            return {
              ...cam,
              keyframes: upsertCameraKeyframe(cam.keyframes, { time: t, ...ev, easing }).keyframes,
            };
          }),
        };
      });
    },
    [commitProject]
  );

  const handleCopyKf = useCallback(() => {
    if ((selectedActor || selectedProp) && activeTransformEval) {
      setCopiedKf({
        kind: 'transform',
        data: {
          x: activeTransformEval.x,
          y: activeTransformEval.y,
          z: activeTransformEval.z,
          rotX: activeTransformEval.rotX,
          rotY: activeTransformEval.rotY,
          rotZ: activeTransformEval.rotZ,
          scale: activeTransformEval.scale,
          easing: currentKfEasing,
          actionId: activeTransformEval.actionId,
        },
      });
      showToast('Keyframe copiado!');
    } else if (selectedCamera && activeCameraEval) {
      setCopiedKf({
        kind: 'camera',
        data: {
          posX: activeCameraEval.posX,
          posY: activeCameraEval.posY,
          posZ: activeCameraEval.posZ,
          targetX: activeCameraEval.targetX,
          targetY: activeCameraEval.targetY,
          targetZ: activeCameraEval.targetZ,
          fov: activeCameraEval.fov,
          easing: currentKfEasing,
        },
      });
      showToast('Keyframe de câmera copiado!');
    }
  }, [selectedActor, selectedProp, selectedCamera, activeTransformEval, activeCameraEval, currentKfEasing, showToast]);

  const handlePasteKf = useCallback(() => {
    if (!copiedKf || !selection) return;
    const t = Number(timeRef.current.toFixed(2));
    if (copiedKf.kind === 'transform' && (selection.kind === 'actor' || selection.kind === 'prop')) {
      commitProject((prev) => ({
        ...prev,
        actors:
          selection.kind === 'actor'
            ? prev.actors.map((a) =>
                a.id === selection.id
                  ? { ...a, keyframes: upsertTransformKeyframe(a.keyframes, { time: t, ...copiedKf.data }).keyframes }
                  : a
              )
            : prev.actors,
        props:
          selection.kind === 'prop'
            ? prev.props.map((pr) =>
                pr.id === selection.id
                  ? { ...pr, keyframes: upsertTransformKeyframe(pr.keyframes, { time: t, ...copiedKf.data }).keyframes }
                  : pr
              )
            : prev.props,
      }));
      showToast(`Keyframe colado em ${t.toFixed(1)}s!`);
    } else if (copiedKf.kind === 'camera' && selection.kind === 'camera') {
      commitProject((prev) => ({
        ...prev,
        cameras: prev.cameras.map((cam) =>
          cam.id === selection.id
            ? { ...cam, keyframes: upsertCameraKeyframe(cam.keyframes, { time: t, ...copiedKf.data }).keyframes }
            : cam
        ),
      }));
      showToast(`Ângulo colado em ${t.toFixed(1)}s!`);
    }
  }, [copiedKf, selection, commitProject, showToast]);

  const handleDeleteCurrentKf = useCallback(() => {
    const sel = selectionRef.current;
    if (!sel) return;
    const t = timeRef.current;
    commitProject((prev) => {
      if (sel.kind === 'actor') {
        return {
          ...prev,
          actors: prev.actors.map((a) => {
            if (a.id !== sel.id || a.keyframes.length <= 1) return a;
            return { ...a, keyframes: a.keyframes.filter((k) => Math.abs(k.time - t) >= 0.1) };
          }),
        };
      }
      if (sel.kind === 'prop') {
        return {
          ...prev,
          props: prev.props.map((pr) => {
            if (pr.id !== sel.id || pr.keyframes.length <= 1) return pr;
            return { ...pr, keyframes: pr.keyframes.filter((k) => Math.abs(k.time - t) >= 0.1) };
          }),
        };
      }
      return {
        ...prev,
        cameras: prev.cameras.map((cam) => {
          if (cam.id !== sel.id || cam.keyframes.length <= 1) return cam;
          return { ...cam, keyframes: cam.keyframes.filter((k) => Math.abs(k.time - t) >= 0.1) };
        }),
      };
    });
    showToast('Keyframe removido.');
  }, [commitProject, showToast]);

  const jumpKeyframe = useCallback(
    (dir: -1 | 1) => {
      const sel = selectionRef.current;
      if (!sel) return;
      let times: number[] = [];
      if (sel.kind === 'actor') times = (projectRef.current.actors.find((a) => a.id === sel.id)?.keyframes || []).map((k) => k.time);
      else if (sel.kind === 'prop') times = (projectRef.current.props.find((p) => p.id === sel.id)?.keyframes || []).map((k) => k.time);
      else times = (projectRef.current.cameras.find((c) => c.id === sel.id)?.keyframes || []).map((k) => k.time);
      times.sort((a, b) => a - b);
      const t = timeRef.current;
      const target = dir === 1 ? times.find((x) => x > t + 0.08) : [...times].reverse().find((x) => x < t - 0.08);
      if (target !== undefined) seekTo(target);
    },
    [seekTo]
  );

  // Caption helpers
  const addCaption = useCallback(() => {
    const clean = newCaptionText.trim();
    if (!clean) return;
    const cap: AnimCaptionTrack = {
      id: `cap_${Date.now()}`,
      text: clean,
      startAt: Number(timeRef.current.toFixed(1)),
      endAt: Number(Math.min(projectRef.current.duration, timeRef.current + 4).toFixed(1)),
      color: newCaptionColor,
      position: newCaptionPos,
      size: 'lg',
    };
    commitProject((prev) => ({ ...prev, captions: [...prev.captions, cap] }));
    setNewCaptionText('');
    setShowAddCaption(false);
    showToast('Texto adicionado!');
  }, [newCaptionText, newCaptionColor, newCaptionPos, commitProject, showToast]);

  const loadPreset = useCallback(
    (preset: AnimProject) => {
      const cloned = cloneProject(preset);
      setProject(cloned);
      setHistory([]);
      setSelection(cloned.actors[0] ? { kind: 'actor', id: cloned.actors[0].id } : null);
      seekTo(0);
      showToast(`Preset "${preset.name}" carregado!`);
    },
    [seekTo, showToast]
  );

  const handleSave = useCallback(() => {
    saveAnimProject(project);
    showToast('Projeto salvo!');
  }, [project, showToast]);

  const handleExportJson = useCallback(() => {
    const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'animacao_prisma3d'}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Projeto exportado (.json)!');
  }, [project, showToast]);

  const handleImportJson = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result)) as Partial<AnimProject>;
          if (!parsed || !Array.isArray(parsed.actors)) throw new Error('inválido');
          const norm = normalizeProject(parsed);
          setProject(norm);
          setSelection(norm.actors[0] ? { kind: 'actor', id: norm.actors[0].id } : null);
          seekTo(0);
          showToast('Projeto importado!');
        } catch {
          showToast('JSON inválido.');
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    },
    [seekTo, showToast]
  );

  const handleUploadMusic = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const nextUrl = URL.createObjectURL(file);
      if (customAudioUrl) URL.revokeObjectURL(customAudioUrl);
      setCustomAudioUrl(nextUrl);
      commitProject((prev) => ({ ...prev, musicId: 'custom', customMusicName: file.name }));
      showToast(`Música carregada: ${file.name}`);
      e.target.value = '';
    },
    [customAudioUrl, commitProject, showToast]
  );

  const toggleRecording = useCallback(() => {
    if (isRecording) {
      recorderRef.current?.stop();
      setIsRecording(false);
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas || typeof MediaRecorder === 'undefined') {
      showToast('Gravação não suportada.');
      return;
    }
    try {
      ensureAudioGraph();
      const canvasStream = canvas.captureStream(30);
      const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];
      if (mediaDestRef.current && projectRef.current.musicId !== 'none') {
        const audioTracks = mediaDestRef.current.stream.getAudioTracks();
        if (audioTracks.length > 0) tracks.push(audioTracks[0]);
      }
      const stream = new MediaStream(tracks);
      const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm';
      const rec = new MediaRecorder(stream, { mimeType: mime });
      recordedChunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordedChunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        const blob = new Blob(recordedChunksRef.current, { type: 'video/webm' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `animacao_3d_${Date.now()}.webm`;
        a.click();
        URL.revokeObjectURL(url);
        showToast('Vídeo .webm baixado!');
      };
      recorderRef.current = rec;
      rec.start();
      setIsRecording(true);
      if (projectRef.current.cameraMode === 'free') {
        commitProject((p) => ({ ...p, cameraMode: 'locked' }), false);
      }
      if (!isPlayingRef.current) togglePlay();
      showToast('Gravando dança com câmera travada!');
    } catch {
      showToast('Erro ao iniciar gravação.');
    }
  }, [isRecording, ensureAudioGraph, commitProject, showToast, togglePlay]);

  const scrubFromClientX = useCallback(
    (clientX: number) => {
      const el = timelineRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      seekTo(ratio * projectRef.current.duration);
    },
    [seekTo]
  );

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (isScrubbingRef.current) scrubFromClientX(e.clientX);
    };
    const onUp = () => {
      isScrubbingRef.current = false;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [scrubFromClientX]);

  const activeCaptions = useMemo(
    () => project.captions.filter((c) => currentTime >= c.startAt && currentTime <= c.endAt),
    [project.captions, currentTime]
  );

  const playheadPct = Math.max(0, Math.min(100, (currentTime / Math.max(1, project.duration)) * 100));

  const updateSelectedTransformField = (
    field: 'x' | 'y' | 'z' | 'rotX' | 'rotY' | 'rotZ' | 'scale',
    value: number
  ) => {
    if (!selection || !activeTransformEval) return;
    const t = Number(timeRef.current.toFixed(2));
    commitProject((prev) => {
      if (selection.kind === 'actor') {
        return {
          ...prev,
          actors: prev.actors.map((a) => {
            if (a.id !== selection.id) return a;
            const nextVals = { ...activeTransformEval, [field]: value };
            const patchBase: Partial<AnimActorTrack> =
              field === 'rotY' ? { rotationDeg: value } : field === 'x' || field === 'y' || field === 'z' || field === 'scale' ? { [field]: value } : {};
            if (autoKeyRef.current) {
              const { keyframes } = upsertTransformKeyframe(a.keyframes, {
                time: t,
                x: nextVals.x,
                y: nextVals.y,
                z: nextVals.z,
                rotX: nextVals.rotX,
                rotY: nextVals.rotY,
                rotZ: nextVals.rotZ,
                scale: nextVals.scale,
                easing: currentKfEasing,
                actionId: nextVals.actionId ?? a.actionId,
              });
              return { ...a, ...patchBase, keyframes };
            }
            return { ...a, ...patchBase };
          }),
        };
      }
      if (selection.kind === 'prop') {
        return {
          ...prev,
          props: prev.props.map((pr) => {
            if (pr.id !== selection.id) return pr;
            const nextVals = { ...activeTransformEval, [field]: value };
            const { keyframes } = upsertTransformKeyframe(pr.keyframes, {
              time: t,
              x: nextVals.x,
              y: nextVals.y,
              z: nextVals.z,
              rotX: nextVals.rotX,
              rotY: nextVals.rotY,
              rotZ: nextVals.rotZ,
              scale: nextVals.scale,
              easing: currentKfEasing,
            });
            return { ...pr, keyframes };
          }),
        };
      }
      return prev;
    }, false);
  };

  const updateSelectedCameraField = (
    field: 'posX' | 'posY' | 'posZ' | 'targetX' | 'targetY' | 'targetZ' | 'fov',
    value: number
  ) => {
    if (!selectedCamera || !activeCameraEval) return;
    const t = Number(timeRef.current.toFixed(2));
    commitProject((prev) => ({
      ...prev,
      cameras: prev.cameras.map((cam) => {
        if (cam.id !== selectedCamera.id) return cam;
        const nextVals = { ...activeCameraEval, [field]: value };
        const { keyframes } = upsertCameraKeyframe(cam.keyframes, {
          time: t,
          posX: nextVals.posX,
          posY: nextVals.posY,
          posZ: nextVals.posZ,
          targetX: nextVals.targetX,
          targetY: nextVals.targetY,
          targetZ: nextVals.targetZ,
          fov: nextVals.fov,
          easing: currentKfEasing,
        });
        return { ...cam, keyframes };
      }),
    }), false);
  };

  const aimCameraAtActor = useCallback(
    (actorId: string) => {
      if (!selectedCamera) return;
      const actor = projectRef.current.actors.find((a) => a.id === actorId);
      if (!actor) return;
      const evA = evaluateTransformKeyframes(actor.keyframes, timeRef.current, {
        x: actor.x,
        y: actor.y,
        z: actor.z,
        rotY: actor.rotationDeg,
        scale: actor.scale,
      });
      const evC = evaluateCameraKeyframes(selectedCamera.keyframes, timeRef.current);
      const t = Number(timeRef.current.toFixed(2));
      commitProject((prev) => ({
        ...prev,
        cameras: prev.cameras.map((cam) =>
          cam.id === selectedCamera.id
            ? {
                ...cam,
                keyframes: upsertCameraKeyframe(cam.keyframes, {
                  time: t,
                  ...evC,
                  targetX: Number(evA.x.toFixed(2)),
                  targetY: Number((evA.y + 1.25).toFixed(2)),
                  targetZ: Number(evA.z.toFixed(2)),
                  easing: 'ease',
                }).keyframes,
              }
            : cam
        ),
      }));
      showToast(`Câmera mirando em ${actor.label}!`);
    },
    [selectedCamera, commitProject, showToast]
  );

  return (
    <div className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-zinc-950 text-zinc-100 select-none">
      <audio ref={audioRef} loop crossOrigin="anonymous" />
      <input ref={fileInputRef} type="file" accept="audio/*" className="hidden" onChange={handleUploadMusic} />
      <input ref={jsonInputRef} type="file" accept="application/json" className="hidden" onChange={handleImportJson} />

      {/* Top Studio Header */}
      <header className="shrink-0 flex items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-950 px-2.5 py-1.5 overflow-hidden">
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-gradient-to-br from-cyan-400 to-fuchsia-500 text-zinc-950">
            <Film className="h-4 w-4 stroke-[2.5]" />
          </div>
          <div className="hidden sm:flex flex-col min-w-0">
            <span className="font-display text-xs font-black tracking-wide text-white leading-none truncate">
              ESTÚDIO 3D · KEYFRAMES
            </span>
            <span className="text-[9px] text-zinc-400 truncate">
              {project.name} · {project.actors.length} chars · {project.cameras.length} câm
            </span>
          </div>

          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar min-w-0 pl-1">
            {ANIM_PRESETS.map((preset) => (
              <button
                key={preset.id}
                onClick={() => loadPreset(preset)}
                className={`shrink-0 rounded border px-2 py-1 text-[10px] font-bold transition cursor-pointer whitespace-nowrap ${
                  project.id === preset.id
                    ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                    : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-600'
                }`}
              >
                {preset.name}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={() => setMobilePanel(mobilePanel === 'left' ? 'none' : 'left')}
            className="md:hidden rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-[10px] font-bold text-zinc-200 cursor-pointer"
          >
            Cena
          </button>
          <button
            onClick={() => setMobilePanel(mobilePanel === 'right' ? 'none' : 'right')}
            className="md:hidden rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-[10px] font-bold text-zinc-200 cursor-pointer"
          >
            Inspetor
          </button>

          <button
            onClick={handleUndo}
            disabled={history.length === 0}
            title="Desfazer (Ctrl+Z)"
            className="flex items-center justify-center rounded border border-zinc-700 bg-zinc-900 h-7 w-7 text-zinc-200 hover:border-cyan-400 disabled:opacity-35 cursor-pointer"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={handleSave}
            title="Salvar projeto"
            className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2 h-7 text-[10px] font-bold text-zinc-200 hover:border-emerald-400 cursor-pointer"
          >
            <Save className="h-3.5 w-3.5 text-emerald-400" />
            <span className="hidden lg:inline">Salvar</span>
          </button>
          <button
            onClick={handleExportJson}
            title="Exportar JSON"
            className="hidden sm:flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2 h-7 text-[10px] font-bold text-zinc-200 hover:border-cyan-400 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5 text-cyan-400" />
            <span className="hidden lg:inline">JSON</span>
          </button>
          <button
            onClick={toggleRecording}
            title="Gravar vídeo .webm"
            className={`flex items-center gap-1 rounded border px-2 h-7 text-[10px] font-black cursor-pointer whitespace-nowrap ${
              isRecording
                ? 'border-red-400 bg-red-600 text-white'
                : 'border-amber-500/60 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30'
            }`}
          >
            <span className={`h-2 w-2 rounded-full ${isRecording ? 'bg-white' : 'bg-red-500'}`} />
            <span>{isRecording ? 'Parar' : 'Gravar'}</span>
          </button>
          <button
            onClick={onClose}
            aria-label="Fechar Editor 3D"
            className="flex h-7 w-7 items-center justify-center rounded border border-zinc-700 bg-zinc-900 text-zinc-200 hover:border-red-400 hover:text-red-300 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Main Workspace */}
      <div className="relative flex flex-1 min-h-0 overflow-hidden">
        {/* Left Hierarchy Sidebar */}
        <aside
          className={`${
            mobilePanel === 'left'
              ? 'flex absolute inset-y-0 left-0 z-30 w-64 shadow-2xl'
              : 'hidden md:flex md:w-60 lg:w-64'
          } shrink-0 min-h-0 flex-col border-r border-zinc-800 bg-zinc-950 overflow-hidden`}
        >
          <div className="grid grid-cols-3 border-b border-zinc-800 shrink-0">
            {[
              { id: 'cena', label: 'Cena', icon: Layers },
              { id: 'musica', label: 'Música', icon: Music },
              { id: 'palco', label: 'Palco', icon: Palette },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = leftTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setLeftTab(tab.id as 'cena' | 'musica' | 'palco')}
                  className={`flex items-center justify-center gap-1 py-2 text-[10px] font-bold border-b-2 transition cursor-pointer ${
                    active
                      ? 'border-cyan-400 bg-cyan-500/10 text-cyan-300'
                      : 'border-transparent text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-3">
            {leftTab === 'cena' && (
              <>
                {/* Hierarchy: Cameras */}
                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <span className="flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-cyan-400">
                      <Video className="h-3 w-3" /> Câmeras ({project.cameras.length})
                    </span>
                    <button
                      onClick={addCamera}
                      className="rounded bg-cyan-500/20 px-1.5 py-0.5 text-[9px] font-bold text-cyan-200 hover:bg-cyan-500/30 cursor-pointer"
                    >
                      + Câm
                    </button>
                  </div>
                  <div className="space-y-1">
                    {project.cameras.map((cam) => {
                      const isSel = selection?.kind === 'camera' && selection.id === cam.id;
                      const isActiveCam = project.activeCameraId === cam.id;
                      return (
                        <div
                          key={cam.id}
                          onClick={() => setSelection({ kind: 'camera', id: cam.id })}
                          className={`flex items-center justify-between gap-1.5 rounded border px-2 py-1 cursor-pointer ${
                            isSel
                              ? 'border-cyan-400 bg-cyan-500/15'
                              : 'border-zinc-800 bg-zinc-900/70 hover:border-zinc-700'
                          }`}
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <Camera className="h-3 w-3 shrink-0" style={{ color: cam.color }} />
                            <span className="text-[10px] font-bold text-white truncate">{cam.name}</span>
                          </div>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              commitProject((p) => ({ ...p, activeCameraId: cam.id, cameraMode: 'active_cam' }), false);
                              showToast(`Vendo por ${cam.name}`);
                            }}
                            className={`rounded px-1.5 py-0.5 text-[8px] font-black cursor-pointer ${
                              isActiveCam && project.cameraMode === 'active_cam'
                                ? 'bg-cyan-400 text-zinc-950'
                                : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                            }`}
                          >
                            {isActiveCam && project.cameraMode === 'active_cam' ? 'ATIVA' : 'VER'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Hierarchy: Actors */}
                <div>
                  <span className="block mb-1 text-[10px] font-black uppercase tracking-wider text-amber-400">
                    Personagens ({project.actors.length})
                  </span>
                  <div className="space-y-1 mb-2">
                    {project.actors.map((a) => {
                      const sel = selection?.kind === 'actor' && selection.id === a.id;
                      return (
                        <div
                          key={a.id}
                          onClick={() => setSelection({ kind: 'actor', id: a.id })}
                          className={`flex items-center justify-between gap-1 rounded border px-2 py-1 cursor-pointer ${
                            sel
                              ? 'border-amber-400 bg-amber-500/15'
                              : 'border-zinc-800 bg-zinc-900/70 hover:border-zinc-700'
                          }`}
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: a.color }} />
                            <div className="min-w-0">
                              <div className="text-[10px] font-bold text-white truncate">{a.label}</div>
                              <div className="text-[8px] text-zinc-400">{a.keyframes.length} ◆</div>
                            </div>
                          </div>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              commitProject((prev) => ({
                                ...prev,
                                actors: prev.actors.map((x) =>
                                  x.id === a.id ? { ...x, visible: !(x.visible ?? true) } : x
                                ),
                              }));
                            }}
                            className="p-0.5 text-zinc-400 hover:text-white cursor-pointer"
                            title="Mostrar / Ocultar"
                          >
                            {a.visible === false ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                          </button>
                        </div>
                      );
                    })}
                  </div>

                  <span className="block mb-1 text-[9px] font-bold uppercase text-zinc-500">+ Adicionar Personagem</span>
                  <div className="grid grid-cols-3 gap-1">
                    {CHARACTER_LIST.map((cid) => (
                      <button
                        key={cid}
                        onClick={() => addActor(cid)}
                        className="flex flex-col items-center justify-center rounded border border-zinc-800 bg-zinc-900 px-1 py-1 text-[9px] font-bold text-zinc-200 hover:border-amber-400 cursor-pointer"
                      >
                        <Plus className="h-2.5 w-2.5 text-amber-400" />
                        <span className="truncate w-full text-center">{CHARACTERS[cid].name}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Hierarchy: Props & Lights */}
                <div>
                  <span className="flex items-center gap-1 mb-1 text-[10px] font-black uppercase tracking-wider text-fuchsia-400">
                    <Box className="h-3 w-3" /> Objetos & Luzes ({project.props.length})
                  </span>
                  {project.props.length > 0 && (
                    <div className="space-y-1 mb-2">
                      {project.props.map((pr) => {
                        const sel = selection?.kind === 'prop' && selection.id === pr.id;
                        return (
                          <div
                            key={pr.id}
                            onClick={() => setSelection({ kind: 'prop', id: pr.id })}
                            className={`flex items-center justify-between gap-1 rounded border px-2 py-1 cursor-pointer ${
                              sel
                                ? 'border-fuchsia-400 bg-fuchsia-500/15'
                                : 'border-zinc-800 bg-zinc-900/70 hover:border-zinc-700'
                            }`}
                          >
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: pr.color }} />
                              <span className="text-[10px] font-bold text-white truncate">{pr.name}</span>
                            </div>
                            <span className="text-[8px] text-zinc-400">{pr.keyframes.length} ◆</span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-1">
                    {ANIM_PROP_CATALOG.map((pc) => (
                      <button
                        key={pc.type}
                        onClick={() => addProp(pc.type)}
                        className="flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-1.5 py-1 text-[9px] font-bold text-zinc-200 hover:border-fuchsia-400 cursor-pointer truncate"
                      >
                        <Plus className="h-2.5 w-2.5 text-fuchsia-400 shrink-0" />
                        <span className="truncate">{pc.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}

            {leftTab === 'musica' && (
              <div className="space-y-3">
                <div className="space-y-1">
                  {ANIM_MUSIC_TRACKS.map((tr) => (
                    <button
                      key={tr.id}
                      onClick={() =>
                        commitProject((prev) => ({
                          ...prev,
                          musicId: tr.id,
                          duration: tr.id === 'none' ? prev.duration : Math.max(prev.duration, 12),
                        }))
                      }
                      className={`w-full flex items-center justify-between gap-2 rounded border px-2 py-1.5 text-left cursor-pointer ${
                        project.musicId === tr.id
                          ? 'border-amber-400 bg-amber-500/15'
                          : 'border-zinc-800 bg-zinc-900/70 hover:border-zinc-700'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-[10px] font-bold text-white truncate">{tr.label}</div>
                        <div className="text-[9px] text-zinc-400 truncate">{tr.subtitle}</div>
                      </div>
                      <span
                        className="shrink-0 rounded px-1.5 py-0.5 text-[8px] font-black text-zinc-950"
                        style={{ backgroundColor: tr.accentHex }}
                      >
                        {tr.badge}
                      </span>
                    </button>
                  ))}
                </div>

                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full flex items-center justify-center gap-1.5 rounded border border-dashed border-cyan-500/60 bg-cyan-500/10 px-2 py-2 text-[10px] font-bold text-cyan-200 hover:bg-cyan-500/20 cursor-pointer"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>{project.customMusicName ? 'Trocar MP3' : 'Subir MP3 / WAV / OGG'}</span>
                </button>

                <div className="space-y-1 border-t border-zinc-800 pt-2">
                  <div className="flex items-center justify-between text-[10px] font-bold text-zinc-300">
                    <span>Volume</span>
                    <button
                      onClick={() => setIsMuted((m) => !m)}
                      className="flex items-center gap-1 text-amber-300 cursor-pointer"
                    >
                      {isMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                      <span>{isMuted ? 'Mudo' : `${Math.round(volume * 100)}%`}</span>
                    </button>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={volume}
                    onChange={(e) => setVolume(Number(e.target.value))}
                    className="w-full accent-amber-400"
                  />
                </div>

                <div className="space-y-1 border-t border-zinc-800 pt-2">
                  <div className="flex items-center justify-between text-[10px] font-bold text-zinc-300">
                    <span>Duração</span>
                    <span className="text-cyan-300">{project.duration}s</span>
                  </div>
                  <input
                    type="range"
                    min={6}
                    max={120}
                    step={1}
                    value={project.duration}
                    onChange={(e) => {
                      const d = Number(e.target.value);
                      commitProject(
                        (prev) => ({
                          ...prev,
                          duration: d,
                          actors: prev.actors.map((a) => ({
                            ...a,
                            disappearAt: Math.min(d, Math.max(a.appearAt + 0.5, a.disappearAt)),
                          })),
                        }),
                        false
                      );
                    }}
                    className="w-full accent-cyan-400"
                  />
                </div>

                <label className="flex items-center justify-between rounded border border-zinc-800 bg-zinc-900 px-2 py-1.5 text-[10px] font-bold cursor-pointer">
                  <span>Pulsar na batida</span>
                  <input
                    type="checkbox"
                    checked={project.autoBeatPulse}
                    onChange={(e) => commitProject((p) => ({ ...p, autoBeatPulse: e.target.checked }))}
                    className="accent-cyan-400"
                  />
                </label>

                <button
                  onClick={() => jsonInputRef.current?.click()}
                  className="w-full flex items-center justify-center gap-1.5 rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-[10px] font-bold text-zinc-300 hover:border-zinc-500 cursor-pointer"
                >
                  <Upload className="h-3 w-3" />
                  <span>Importar JSON</span>
                </button>
              </div>
            )}

            {leftTab === 'palco' && (
              <div className="space-y-3">
                <div className="space-y-1">
                  {ANIM_STAGE_THEMES.map((th) => (
                    <button
                      key={th.id}
                      onClick={() => commitProject((p) => ({ ...p, theme: th.id as AnimStageTheme }))}
                      className={`w-full flex items-center gap-2 rounded border px-2 py-1.5 text-left cursor-pointer ${
                        project.theme === th.id
                          ? 'border-cyan-400 bg-cyan-500/15'
                          : 'border-zinc-800 bg-zinc-900/70 hover:border-zinc-700'
                      }`}
                    >
                      <span
                        className="h-5 w-5 shrink-0 rounded border border-white/30"
                        style={{ background: `linear-gradient(135deg, ${th.bgHex} 50%, ${th.accentHex} 50%)` }}
                      />
                      <div className="min-w-0">
                        <div className="text-[10px] font-bold text-white leading-tight">{th.label}</div>
                        <div className="text-[8px] text-zinc-400 truncate">{th.desc}</div>
                      </div>
                    </button>
                  ))}
                </div>

                {project.theme === 'bad_apple' && (
                  <label className="flex items-center justify-between rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-[10px] font-bold cursor-pointer">
                    <span>Inverter P&B (Silhueta)</span>
                    <input
                      type="checkbox"
                      checked={project.silhouetteBadApple}
                      onChange={(e) => commitProject((p) => ({ ...p, silhouetteBadApple: e.target.checked }))}
                      className="accent-white"
                    />
                  </label>
                )}

                <div>
                  <span className="flex items-center gap-1 mb-1 text-[10px] font-black uppercase text-zinc-400">
                    <Camera className="h-3 w-3" /> Modo da Visão
                  </span>
                  <div className="grid grid-cols-2 gap-1">
                    {ANIM_CAMERA_MODES.map((cm) => (
                      <button
                        key={cm.id}
                        onClick={() => commitProject((p) => ({ ...p, cameraMode: cm.id }), false)}
                        className={`rounded border px-1.5 py-1 text-[9px] font-bold cursor-pointer ${
                          project.cameraMode === cm.id
                            ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                            : 'border-zinc-800 bg-zinc-900 text-zinc-300'
                        }`}
                      >
                        {cm.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="border-t border-zinc-800 pt-2">
                  <div className="flex items-center justify-between mb-1">
                    <span className="flex items-center gap-1 text-[10px] font-black uppercase text-zinc-400">
                      <Type className="h-3 w-3" /> Textos
                    </span>
                    <button
                      onClick={() => setShowAddCaption((v) => !v)}
                      className="rounded bg-cyan-500/20 px-1.5 py-0.5 text-[9px] font-bold text-cyan-300 cursor-pointer"
                    >
                      + Texto
                    </button>
                  </div>
                  {showAddCaption && (
                    <div className="mb-2 space-y-1.5 rounded border border-cyan-500/40 bg-zinc-900 p-1.5">
                      <input
                        type="text"
                        value={newCaptionText}
                        onChange={(e) => setNewCaptionText(e.target.value)}
                        placeholder="Texto..."
                        className="w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-[10px] text-white outline-none focus:border-cyan-400"
                      />
                      <div className="flex items-center justify-between gap-1">
                        <select
                          value={newCaptionPos}
                          onChange={(e) => setNewCaptionPos(e.target.value as 'top' | 'center' | 'bottom')}
                          className="rounded border border-zinc-700 bg-zinc-950 px-1 py-0.5 text-[9px]"
                        >
                          <option value="top">Topo</option>
                          <option value="center">Centro</option>
                          <option value="bottom">Baixo</option>
                        </select>
                        <input
                          type="color"
                          value={newCaptionColor}
                          onChange={(e) => setNewCaptionColor(e.target.value)}
                          className="h-5 w-7 rounded border border-zinc-700 bg-transparent cursor-pointer"
                        />
                        <button
                          onClick={addCaption}
                          className="rounded bg-cyan-500 px-2 py-0.5 text-[9px] font-black text-zinc-950 cursor-pointer"
                        >
                          OK
                        </button>
                      </div>
                    </div>
                  )}
                  <div className="space-y-1">
                    {project.captions.map((c) => (
                      <div
                        key={c.id}
                        className="flex items-center justify-between gap-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-1"
                      >
                        <div className="min-w-0">
                          <div className="text-[9px] font-bold truncate" style={{ color: c.color }}>
                            {c.text}
                          </div>
                          <div className="text-[8px] text-zinc-400">
                            {c.startAt.toFixed(1)}s → {c.endAt.toFixed(1)}s
                          </div>
                        </div>
                        <button
                          onClick={() =>
                            commitProject((prev) => ({
                              ...prev,
                              captions: prev.captions.filter((x) => x.id !== c.id),
                            }))
                          }
                          className="p-0.5 text-zinc-500 hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </aside>

        {/* Center 3D Viewport */}
        <main className="relative flex-1 min-w-0 min-h-0 overflow-hidden bg-black">
          <div ref={mountRef} className="h-full w-full" />

          {/* Prisma3D-Style Floating Viewport Toolbar (Top-Left, solid dark surface, zero backdrop-blur) */}
          <div className="absolute left-2 top-2 z-10 flex flex-wrap items-center gap-1 rounded-lg border border-zinc-700/80 bg-zinc-950/90 p-1">
            {[
              { id: 'select', label: 'Sel', key: 'Q', icon: MousePointer2 },
              { id: 'translate', label: 'Mover', key: 'W', icon: Move },
              { id: 'rotate', label: 'Girar', key: 'E', icon: RotateCw },
              { id: 'scale', label: 'Escala', key: 'R', icon: Maximize2 },
            ].map((tool) => {
              const Icon = tool.icon;
              const active = gizmoMode === tool.id;
              return (
                <button
                  key={tool.id}
                  onClick={() => {
                    setGizmoMode(tool.id as AnimGizmoMode);
                    if (project.cameraMode !== 'free' && tool.id !== 'select') {
                      commitProject((p) => ({ ...p, cameraMode: 'free' }), false);
                    }
                  }}
                  title={`${tool.label} (${tool.key})`}
                  className={`flex items-center gap-1 rounded px-2 py-1 text-[10px] font-bold cursor-pointer ${
                    active ? 'bg-cyan-400 text-zinc-950' : 'text-zinc-300 hover:bg-zinc-800'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{tool.label}</span>
                </button>
              );
            })}

            <div className="h-4 w-px bg-zinc-700 mx-0.5" />

            <button
              onClick={() => setAutoKey((v) => !v)}
              title="Auto-Keyframe ao mover com gizmo"
              className={`rounded px-2 py-1 text-[10px] font-black cursor-pointer ${
                autoKey ? 'bg-amber-400 text-zinc-950' : 'text-zinc-400 hover:bg-zinc-800'
              }`}
            >
              AUTO ◆
            </button>

            <button
              onClick={() => stampKeyframeAtNow()}
              title="Gravar Keyframe agora (K)"
              className="flex items-center gap-1 rounded bg-fuchsia-500/25 border border-fuchsia-400/60 px-2 py-1 text-[10px] font-black text-fuchsia-200 hover:bg-fuchsia-500/40 cursor-pointer"
            >
              <Diamond className="h-3 w-3 fill-current" />
              <span className="hidden sm:inline">Key (K)</span>
            </button>

            <button
              onClick={() => commitProject((p) => ({ ...p, showMotionPaths: !p.showMotionPaths }), false)}
              title="Mostrar Caminho 3D"
              className={`rounded p-1 cursor-pointer ${
                project.showMotionPaths ? 'bg-zinc-700 text-cyan-300' : 'text-zinc-500 hover:bg-zinc-800'
              }`}
            >
              <Route className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Top-Right View Toggle: Travada (Parada) | Editor Livre | Câmera Animada */}
          <div className="absolute right-2 top-2 z-10 flex flex-col items-end gap-1">
            <div className="flex items-center gap-1 rounded-lg border border-zinc-700/80 bg-zinc-950/90 p-1">
              <button
                onClick={() => {
                  const liveCam = editorCameraRef.current.camera;
                  const liveCtrl = editorCameraRef.current.controls;
                  const snap =
                    liveCam && liveCtrl && project.cameraMode !== 'locked'
                      ? {
                          posX: Number(liveCam.position.x.toFixed(2)),
                          posY: Number(liveCam.position.y.toFixed(2)),
                          posZ: Number(liveCam.position.z.toFixed(2)),
                          targetX: Number(liveCtrl.target.x.toFixed(2)),
                          targetY: Number(liveCtrl.target.y.toFixed(2)),
                          targetZ: Number(liveCtrl.target.z.toFixed(2)),
                          fov: Math.round(liveCam.fov || 46),
                        }
                      : project.lockedCamera || {
                          posX: 0,
                          posY: 1.85,
                          posZ: 6.1,
                          targetX: 0,
                          targetY: 1.15,
                          targetZ: 0,
                          fov: 46,
                        };
                  commitProject((p) => ({ ...p, cameraMode: 'locked', lockedCamera: snap }), false);
                  showToast('Câmera travada! Pode gravar.');
                }}
                title="Travar a câmera parada exatamente onde está"
                className={`flex items-center gap-1 rounded px-2 py-1 text-[10px] font-black cursor-pointer ${
                  project.cameraMode === 'locked' ? 'bg-amber-400 text-zinc-950' : 'text-zinc-300 hover:bg-zinc-800'
                }`}
              >
                <Lock className="h-3 w-3" />
                <span>Travada</span>
              </button>
              <button
                onClick={() => commitProject((p) => ({ ...p, cameraMode: 'free' }), false)}
                className={`rounded px-2 py-1 text-[10px] font-bold cursor-pointer ${
                  project.cameraMode === 'free' ? 'bg-zinc-200 text-zinc-950' : 'text-zinc-300 hover:bg-zinc-800'
                }`}
              >
                Editor
              </button>
              <button
                onClick={() => commitProject((p) => ({ ...p, cameraMode: 'active_cam' }), false)}
                className={`flex items-center gap-1 rounded px-2 py-1 text-[10px] font-bold cursor-pointer ${
                  project.cameraMode === 'active_cam' ? 'bg-cyan-400 text-zinc-950' : 'text-zinc-300 hover:bg-zinc-800'
                }`}
              >
                <Camera className="h-3 w-3" />
                <span className="hidden sm:inline">Animada</span>
              </button>
            </div>

            {project.cameraMode === 'locked' && (
              <div className="flex items-center gap-1 rounded-md border border-zinc-700/80 bg-zinc-950/90 p-1">
                {[
                  { id: 'frente', label: 'Frente', cam: { posX: 0, posY: 1.75, posZ: 5.8, targetX: 0, targetY: 1.12, targetZ: 0, fov: 46 } },
                  { id: 'longe', label: 'Corpo', cam: { posX: 0, posY: 2.1, posZ: 7.4, targetX: 0, targetY: 1.05, targetZ: 0, fov: 48 } },
                  { id: 'perto', label: 'Perto', cam: { posX: 0, posY: 1.5, posZ: 3.4, targetX: 0, targetY: 1.28, targetZ: 0, fov: 42 } },
                  { id: 'diag', label: 'Diag', cam: { posX: 3.6, posY: 1.9, posZ: 4.8, targetX: 0, targetY: 1.12, targetZ: 0, fov: 46 } },
                ].map((ang) => (
                  <button
                    key={ang.id}
                    onClick={() =>
                      commitProject((p) => ({ ...p, cameraMode: 'locked', lockedCamera: ang.cam }), false)
                    }
                    className="rounded bg-zinc-800 px-1.5 py-0.5 text-[9px] font-bold text-zinc-200 hover:bg-amber-400 hover:text-zinc-950 cursor-pointer"
                  >
                    {ang.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Bottom-Center 1-Click Scenario Switcher Bar */}
          <div className="absolute bottom-2 left-1/2 -translate-x-1/2 z-10 flex max-w-[96%] items-center gap-1 overflow-x-auto no-scrollbar rounded-lg border border-zinc-700/80 bg-zinc-950/90 px-1.5 py-1">
            {ANIM_STAGE_THEMES.map((th) => {
              const active = project.theme === th.id;
              return (
                <button
                  key={th.id}
                  onClick={() => commitProject((p) => ({ ...p, theme: th.id }), false)}
                  className={`shrink-0 flex items-center gap-1.5 rounded px-2 py-1 text-[10px] font-bold cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-zinc-100 text-zinc-950'
                      : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
                  }`}
                >
                  <span
                    className="h-2.5 w-2.5 rounded-full border border-black/40 shrink-0"
                    style={{ background: `linear-gradient(135deg, ${th.bgHex} 50%, ${th.accentHex} 50%)` }}
                  />
                  <span>{th.shortLabel}</span>
                </button>
              );
            })}
          </div>

          {/* Floating Timed Captions */}
          {activeCaptions.map((cap) => {
            const posCls =
              cap.position === 'top'
                ? 'top-12 left-1/2 -translate-x-1/2'
                : cap.position === 'center'
                ? 'top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2'
                : 'bottom-14 left-1/2 -translate-x-1/2';
            const sizeCls =
              cap.size === 'lg' ? 'text-xl sm:text-3xl' : cap.size === 'md' ? 'text-base sm:text-xl' : 'text-sm';
            return (
              <div
                key={cap.id}
                className={`pointer-events-none absolute ${posCls} z-10 px-4 py-1 text-center font-display font-black tracking-wider uppercase drop-shadow-[0_3px_12px_rgba(0,0,0,0.95)] ${sizeCls}`}
                style={{ color: cap.color }}
              >
                {cap.text}
              </div>
            );
          })}

          {toast && (
            <div className="pointer-events-none absolute left-1/2 top-12 z-20 -translate-x-1/2 rounded-md border border-amber-400/80 bg-zinc-950/95 px-3 py-1 text-[11px] font-black text-amber-200 shadow-xl">
              {toast}
            </div>
          )}

          {!isPlaying && currentTime === 0 && (
            <button
              onClick={togglePlay}
              className="absolute bottom-14 right-3 z-10 flex items-center gap-1.5 rounded-lg border border-cyan-400/80 bg-zinc-950/90 px-3 py-1.5 font-display text-[11px] font-black text-cyan-200 hover:bg-cyan-400 hover:text-zinc-950 transition cursor-pointer"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              <span>TOCAR {activeMusicTrack.label.toUpperCase()}</span>
            </button>
          )}
        </main>

        {/* Right Context Inspector */}
        <aside
          className={`${
            mobilePanel === 'right'
              ? 'flex absolute inset-y-0 right-0 z-30 w-64 shadow-2xl'
              : 'hidden md:flex md:w-60 lg:w-64'
          } shrink-0 min-h-0 flex-col border-l border-zinc-800 bg-zinc-950 overflow-hidden`}
        >
          <div className="shrink-0 flex items-center justify-between border-b border-zinc-800 px-2.5 py-2">
            <span className="flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-amber-300 truncate">
              <Sparkles className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">
                {selectedActor
                  ? selectedActor.label
                  : selectedCamera
                  ? selectedCamera.name
                  : selectedProp
                  ? selectedProp.name
                  : 'Inspetor'}
              </span>
            </span>
            {selection && (
              <div className="flex items-center gap-1 shrink-0">
                {selectedActor && (
                  <button
                    onClick={() => duplicateActor(selectedActor.id)}
                    title="Duplicar"
                    className="rounded border border-zinc-700 bg-zinc-900 p-1 text-zinc-300 hover:border-cyan-400 cursor-pointer"
                  >
                    <Copy className="h-3 w-3" />
                  </button>
                )}
                <button
                  onClick={deleteSelection}
                  title="Excluir"
                  className="rounded border border-zinc-700 bg-zinc-900 p-1 text-zinc-300 hover:border-red-400 hover:text-red-300 cursor-pointer"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            )}
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-2.5 space-y-3">
            {!selection && (
              <div className="rounded border border-dashed border-zinc-700 p-3 text-center text-[11px] text-zinc-400">
                Clique em um personagem, câmera ou objeto na cena 3D para animar!
              </div>
            )}

            {/* Keyframe Actions Bar (Common to Actor, Prop, Camera) */}
            {selection && (
              <div className="space-y-1.5 rounded border border-zinc-800 bg-zinc-900/70 p-2">
                <div className="flex items-center justify-between text-[9px] font-black uppercase text-fuchsia-300">
                  <span>Keyframe ({currentTime.toFixed(1)}s)</span>
                  <div className="flex items-center gap-0.5">
                    <button
                      onClick={() => jumpKeyframe(-1)}
                      className="rounded border border-zinc-700 p-0.5 hover:border-cyan-400 cursor-pointer"
                      title="Keyframe anterior"
                    >
                      <ChevronLeft className="h-3 w-3" />
                    </button>
                    <button
                      onClick={() => jumpKeyframe(1)}
                      className="rounded border border-zinc-700 p-0.5 hover:border-cyan-400 cursor-pointer"
                      title="Próximo keyframe"
                    >
                      <ChevronRight className="h-3 w-3" />
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-4 gap-1">
                  <button
                    onClick={() => stampKeyframeAtNow()}
                    className="col-span-2 flex items-center justify-center gap-1 rounded bg-fuchsia-500/25 border border-fuchsia-400/70 py-1 text-[9px] font-black text-fuchsia-200 hover:bg-fuchsia-500/40 cursor-pointer"
                  >
                    <Diamond className="h-2.5 w-2.5 fill-current" /> Gravar
                  </button>
                  <button
                    onClick={handleCopyKf}
                    title="Copiar keyframe"
                    className="flex items-center justify-center rounded border border-zinc-700 bg-zinc-950 py-1 text-zinc-300 hover:border-cyan-400 cursor-pointer"
                  >
                    <Copy className="h-3 w-3" />
                  </button>
                  <button
                    onClick={handlePasteKf}
                    disabled={!copiedKf}
                    title="Colar keyframe"
                    className="flex items-center justify-center rounded border border-zinc-700 bg-zinc-950 py-1 text-zinc-300 hover:border-emerald-400 disabled:opacity-35 cursor-pointer"
                  >
                    <ClipboardPaste className="h-3 w-3" />
                  </button>
                </div>

                <div>
                  <span className="block text-[8px] font-bold uppercase text-zinc-400 mb-1">Curva / Easing</span>
                  <div className="grid grid-cols-3 gap-1">
                    {ANIM_EASING_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        onClick={() => handleSetEasing(opt.id)}
                        className={`rounded border py-0.5 text-[8px] font-bold cursor-pointer ${
                          currentKfEasing === opt.id
                            ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                            : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  onClick={handleDeleteCurrentKf}
                  className="w-full rounded border border-zinc-800 bg-zinc-950 py-1 text-[9px] font-bold text-zinc-400 hover:border-red-400 hover:text-red-300 cursor-pointer"
                >
                  Apagar keyframe atual
                </button>
              </div>
            )}

            {/* Actor & Prop Transform Controls */}
            {(selectedActor || selectedProp) && activeTransformEval && (
              <div className="space-y-1.5 border-t border-zinc-800 pt-2">
                <span className="block text-[9px] font-black uppercase text-zinc-400">Posição (X / Y / Z)</span>
                <div className="grid grid-cols-3 gap-1">
                  {(['x', 'y', 'z'] as const).map((axis) => (
                    <label key={axis} className="flex flex-col text-[8px] font-bold uppercase text-zinc-400">
                      <span className={axis === 'x' ? 'text-red-400' : axis === 'y' ? 'text-emerald-400' : 'text-blue-400'}>
                        {axis}
                      </span>
                      <input
                        type="number"
                        step={0.1}
                        value={Number(activeTransformEval[axis].toFixed(2))}
                        onChange={(e) => updateSelectedTransformField(axis, Number(e.target.value) || 0)}
                        className="rounded border border-zinc-700 bg-zinc-900 px-1 py-0.5 text-[10px] font-mono text-white outline-none focus:border-cyan-400"
                      />
                    </label>
                  ))}
                </div>

                <span className="block text-[9px] font-black uppercase text-zinc-400 pt-1">Rotação (°)</span>
                <div className="grid grid-cols-3 gap-1">
                  {(['rotX', 'rotY', 'rotZ'] as const).map((axis) => (
                    <label key={axis} className="flex flex-col text-[8px] font-bold uppercase text-zinc-400">
                      <span>{axis.replace('rot', '')}</span>
                      <input
                        type="number"
                        step={5}
                        value={Math.round(activeTransformEval[axis])}
                        onChange={(e) => updateSelectedTransformField(axis, Number(e.target.value) || 0)}
                        className="rounded border border-zinc-700 bg-zinc-900 px-1 py-0.5 text-[10px] font-mono text-white outline-none focus:border-cyan-400"
                      />
                    </label>
                  ))}
                </div>

                <div className="pt-1">
                  <div className="flex justify-between text-[9px] font-bold text-zinc-300">
                    <span>Escala</span>
                    <span>{activeTransformEval.scale.toFixed(2)}x</span>
                  </div>
                  <input
                    type="range"
                    min={0.3}
                    max={2.4}
                    step={0.05}
                    value={activeTransformEval.scale}
                    onChange={(e) => updateSelectedTransformField('scale', Number(e.target.value))}
                    className="w-full accent-amber-400"
                  />
                </div>
              </div>
            )}

            {/* Actor-Specific Inspector */}
            {selectedActor && (
              <>
                {selectedActor.characterId === 'elgato' && (
                  <div className="border-t border-zinc-800 pt-2">
                    <span className="block mb-1 text-[9px] font-black uppercase text-zinc-400">Roupa do El Gato</span>
                    <div className="grid grid-cols-2 gap-1">
                      {ELGATO_OUTFITS.map((o) => (
                        <button
                          key={o.id}
                          onClick={() =>
                            commitProject((prev) => ({
                              ...prev,
                              actors: prev.actors.map((a) =>
                                a.id === selectedActor.id ? { ...a, elGatoOutfit: o.id } : a
                              ),
                            }))
                          }
                          className={`flex items-center gap-1 rounded border px-1.5 py-1 text-[9px] font-bold cursor-pointer truncate ${
                            (selectedActor.elGatoOutfit || 'classic') === o.id
                              ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                              : 'border-zinc-800 bg-zinc-900 text-zinc-300'
                          }`}
                        >
                          <span
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ backgroundColor: o.previewAccentHex }}
                          />
                          <span className="truncate">{o.name}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="border-t border-zinc-800 pt-2">
                  <span className="block mb-1 text-[9px] font-black uppercase text-zinc-400">
                    Animação no Keyframe
                  </span>
                  <div className="grid grid-cols-2 gap-1 max-h-36 overflow-y-auto pr-0.5">
                    {ANIM_ACTIONS.map((act) => {
                      const active = (activeTransformEval?.actionId ?? selectedActor.actionId) === act.id;
                      return (
                        <button
                          key={act.id}
                          onClick={() => {
                            if (autoKey) {
                              stampKeyframeAtNow({ actionId: act.id });
                            }
                            commitProject(
                              (prev) => ({
                                ...prev,
                                actors: prev.actors.map((a) =>
                                  a.id === selectedActor.id ? { ...a, actionId: act.id } : a
                                ),
                              }),
                              false
                            );
                          }}
                          className={`flex items-center gap-1 rounded border px-1.5 py-1 text-[9px] font-bold text-left cursor-pointer truncate ${
                            active
                              ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                              : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700'
                          }`}
                        >
                          <span className="shrink-0">{act.icon}</span>
                          <span className="truncate">{act.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5 border-t border-zinc-800 pt-2">
                  <div className="flex justify-between text-[9px] font-bold text-zinc-300">
                    <span>Aparece: {selectedActor.appearAt.toFixed(1)}s</span>
                    <span>Sai: {selectedActor.disappearAt.toFixed(1)}s</span>
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      onClick={() =>
                        commitProject((prev) => ({
                          ...prev,
                          actors: prev.actors.map((a) =>
                            a.id === selectedActor.id
                              ? { ...a, appearAt: Number(Math.min(a.disappearAt - 0.5, currentTime).toFixed(1)) }
                              : a
                          ),
                        }))
                      }
                      className="rounded border border-emerald-500/50 bg-emerald-500/15 py-1 text-[9px] font-bold text-emerald-200 cursor-pointer"
                    >
                      Entrar Agora
                    </button>
                    <button
                      onClick={() =>
                        commitProject((prev) => ({
                          ...prev,
                          actors: prev.actors.map((a) =>
                            a.id === selectedActor.id
                              ? { ...a, disappearAt: Number(Math.max(a.appearAt + 0.5, currentTime).toFixed(1)) }
                              : a
                          ),
                        }))
                      }
                      className="rounded border border-rose-500/50 bg-rose-500/15 py-1 text-[9px] font-bold text-rose-200 cursor-pointer"
                    >
                      Sair Agora
                    </button>
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {ANIM_ENTRY_STYLES.map((es) => (
                      <button
                        key={es.id}
                        onClick={() =>
                          commitProject((prev) => ({
                            ...prev,
                            actors: prev.actors.map((a) =>
                              a.id === selectedActor.id ? { ...a, entryStyle: es.id } : a
                            ),
                          }))
                        }
                        className={`rounded border py-0.5 text-[8px] font-bold cursor-pointer ${
                          selectedActor.entryStyle === es.id
                            ? 'border-fuchsia-400 bg-fuchsia-500/20 text-fuchsia-200'
                            : 'border-zinc-800 bg-zinc-900 text-zinc-400'
                        }`}
                      >
                        {es.label}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-1.5 pt-1">
                    {ACTOR_COLORS.map((col) => (
                      <button
                        key={col}
                        onClick={() =>
                          commitProject((prev) => ({
                            ...prev,
                            actors: prev.actors.map((a) =>
                              a.id === selectedActor.id ? { ...a, color: col } : a
                            ),
                          }))
                        }
                        className={`h-4 w-4 rounded-full border cursor-pointer ${
                          selectedActor.color === col ? 'border-white scale-110' : 'border-zinc-700'
                        }`}
                        style={{ backgroundColor: col }}
                      />
                    ))}
                  </div>
                </div>
              </>
            )}

            {/* Camera-Specific Inspector */}
            {selectedCamera && activeCameraEval && (
              <div className="space-y-2 border-t border-zinc-800 pt-2">
                <button
                  onClick={() => {
                    commitProject((p) => ({ ...p, cameraMode: 'free' }), false);
                    stampKeyframeAtNow();
                  }}
                  className="w-full flex items-center justify-center gap-1.5 rounded bg-cyan-500/20 border border-cyan-400 py-1.5 text-[10px] font-black text-cyan-200 hover:bg-cyan-500/30 cursor-pointer"
                >
                  <Camera className="h-3.5 w-3.5" />
                  <span>Salvar Ângulo da Visão</span>
                </button>

                <div>
                  <span className="block text-[9px] font-bold uppercase text-zinc-400 mb-1">Posição da Câmera</span>
                  <div className="grid grid-cols-3 gap-1">
                    {(['posX', 'posY', 'posZ'] as const).map((axis) => (
                      <label key={axis} className="flex flex-col text-[8px] font-bold uppercase text-zinc-400">
                        <span>{axis.replace('pos', '')}</span>
                        <input
                          type="number"
                          step={0.2}
                          value={Number(activeCameraEval[axis].toFixed(2))}
                          onChange={(e) => updateSelectedCameraField(axis, Number(e.target.value) || 0)}
                          className="rounded border border-zinc-700 bg-zinc-900 px-1 py-0.5 text-[10px] font-mono text-white"
                        />
                      </label>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="block text-[9px] font-bold uppercase text-zinc-400 mb-1">Alvo (Olhar para)</span>
                  <div className="grid grid-cols-3 gap-1">
                    {(['targetX', 'targetY', 'targetZ'] as const).map((axis) => (
                      <label key={axis} className="flex flex-col text-[8px] font-bold uppercase text-zinc-400">
                        <span>{axis.replace('target', '')}</span>
                        <input
                          type="number"
                          step={0.2}
                          value={Number(activeCameraEval[axis].toFixed(2))}
                          onChange={(e) => updateSelectedCameraField(axis, Number(e.target.value) || 0)}
                          className="rounded border border-zinc-700 bg-zinc-900 px-1 py-0.5 text-[10px] font-mono text-white"
                        />
                      </label>
                    ))}
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {project.actors.map((a) => (
                      <button
                        key={a.id}
                        onClick={() => aimCameraAtActor(a.id)}
                        className="rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 text-[9px] font-bold text-zinc-200 hover:border-cyan-400 cursor-pointer"
                      >
                        Mirar {a.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-[9px] font-bold text-zinc-300">
                    <span>Zoom / FOV</span>
                    <span>{Math.round(activeCameraEval.fov)}°</span>
                  </div>
                  <input
                    type="range"
                    min={20}
                    max={85}
                    step={1}
                    value={activeCameraEval.fov}
                    onChange={(e) => updateSelectedCameraField('fov', Number(e.target.value))}
                    className="w-full accent-cyan-400"
                  />
                </div>
              </div>
            )}

            {/* Prop-Specific Inspector */}
            {selectedProp && (
              <div className="space-y-2 border-t border-zinc-800 pt-2">
                <div className="flex items-center justify-between text-[9px] font-bold text-zinc-300">
                  <span>Cor</span>
                  <input
                    type="color"
                    value={selectedProp.color}
                    onChange={(e) =>
                      commitProject(
                        (prev) => ({
                          ...prev,
                          props: prev.props.map((p) => (p.id === selectedProp.id ? { ...p, color: e.target.value } : p)),
                        }),
                        false
                      )
                    }
                    className="h-6 w-10 rounded border border-zinc-700 bg-transparent cursor-pointer"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[9px] font-bold text-zinc-300">
                    <span>Brilho / Luz</span>
                    <span>{selectedProp.intensity.toFixed(1)}</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={4}
                    step={0.1}
                    value={selectedProp.intensity}
                    onChange={(e) =>
                      commitProject(
                        (prev) => ({
                          ...prev,
                          props: prev.props.map((p) =>
                            p.id === selectedProp.id ? { ...p, intensity: Number(e.target.value) } : p
                          ),
                        }),
                        false
                      )
                    }
                    className="w-full accent-fuchsia-400"
                  />
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Bottom Prisma3D Keyframe Timeline */}
      <footer className="shrink-0 flex flex-col gap-1 border-t border-zinc-800 bg-zinc-950 px-2.5 py-1.5 max-h-48 overflow-hidden">
        <div className="flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1">
            <button
              onClick={handleStop}
              className="flex h-7 w-7 items-center justify-center rounded border border-zinc-700 bg-zinc-900 text-zinc-300 hover:border-zinc-500 cursor-pointer"
              title="Início"
            >
              <Square className="h-3 w-3 fill-current" />
            </button>
            <button
              onClick={() => jumpKeyframe(-1)}
              className="flex h-7 w-7 items-center justify-center rounded border border-zinc-700 bg-zinc-900 text-zinc-300 hover:border-cyan-400 cursor-pointer"
              title="Keyframe anterior"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={togglePlay}
              className="flex h-7 items-center gap-1 rounded bg-gradient-to-r from-cyan-400 to-fuchsia-500 px-3 text-[10px] font-black text-zinc-950 hover:brightness-110 cursor-pointer"
            >
              {isPlaying ? <Pause className="h-3.5 w-3.5 fill-current" /> : <Play className="h-3.5 w-3.5 fill-current" />}
              <span>{isPlaying ? 'Pausar' : 'Play'}</span>
            </button>
            <button
              onClick={() => jumpKeyframe(1)}
              className="flex h-7 w-7 items-center justify-center rounded border border-zinc-700 bg-zinc-900 text-zinc-300 hover:border-cyan-400 cursor-pointer"
              title="Próximo keyframe"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={() => setLoop((l) => !l)}
              title="Loop"
              className={`flex h-7 w-7 items-center justify-center rounded border cursor-pointer ${
                loop ? 'border-cyan-400 bg-cyan-500/20 text-cyan-300' : 'border-zinc-700 bg-zinc-900 text-zinc-500'
              }`}
            >
              <Repeat className="h-3.5 w-3.5" />
            </button>
            <span className="font-mono text-[10px] font-bold text-zinc-200 pl-1 whitespace-nowrap">
              {formatTime(currentTime)} <span className="text-zinc-500">/ {formatTime(project.duration)}</span>
            </span>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            <button
              onClick={() => stampKeyframeAtNow()}
              className="flex items-center gap-1 rounded border border-fuchsia-500/60 bg-fuchsia-500/20 px-2 py-1 text-[10px] font-black text-fuchsia-200 hover:bg-fuchsia-500/35 cursor-pointer whitespace-nowrap"
            >
              <Diamond className="h-2.5 w-2.5 fill-current" />
              <span>+ Keyframe</span>
            </button>

            <button
              onClick={() => setPlaybackRate((r) => (r === 1 ? 1.5 : r === 1.5 ? 0.5 : 1))}
              className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-[10px] font-bold text-zinc-300 hover:border-cyan-400 cursor-pointer"
            >
              {playbackRate}x
            </button>

            <button
              onClick={() => {
                const c = editorCameraRef.current.camera;
                const o = editorCameraRef.current.controls;
                if (c && o) {
                  c.position.set(4.5, 3.2, 7.6);
                  o.target.set(0, 1.15, 0);
                  o.update();
                }
              }}
              className="hidden sm:flex items-center rounded border border-zinc-700 bg-zinc-900 p-1.5 text-zinc-300 hover:border-zinc-500 cursor-pointer"
              title="Resetar visão do editor"
            >
              <RotateCcw className="h-3 w-3" />
            </button>
          </div>
        </div>

        {/* Multi-Track Keyframe Timeline */}
        <div
          ref={timelineRef}
          onPointerDown={(e) => {
            isScrubbingRef.current = true;
            scrubFromClientX(e.clientX);
          }}
          className="relative flex-1 min-h-[82px] max-h-32 overflow-y-auto rounded border border-zinc-800 bg-zinc-900/90 px-1 py-1 space-y-1 cursor-pointer"
        >
          {/* Ruler */}
          <div className="pointer-events-none sticky top-0 z-10 flex justify-between bg-zinc-900/95 text-[8px] font-mono text-zinc-500 px-0.5">
            <span>0s</span>
            <span>{Math.round(project.duration * 0.25)}s</span>
            <span>{Math.round(project.duration * 0.5)}s</span>
            <span>{Math.round(project.duration * 0.75)}s</span>
            <span>{project.duration}s</span>
          </div>

          {/* Camera Keyframe Tracks */}
          {project.cameras.map((cam) => {
            const isSel = selection?.kind === 'camera' && selection.id === cam.id;
            return (
              <div
                key={cam.id}
                onClick={(e) => {
                  e.stopPropagation();
                  setSelection({ kind: 'camera', id: cam.id });
                }}
                className={`relative h-4 w-full rounded bg-zinc-950/90 ${isSel ? 'ring-1 ring-cyan-400' : ''}`}
              >
                <span className="pointer-events-none absolute left-1 top-0 bottom-0 flex items-center text-[8px] font-bold text-cyan-300/80 z-0">
                  🎥 {cam.name}
                </span>
                {cam.keyframes.map((kf) => {
                  const pct = Math.max(0, Math.min(100, (kf.time / Math.max(1, project.duration)) * 100));
                  return (
                    <button
                      key={kf.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelection({ kind: 'camera', id: cam.id });
                        seekTo(kf.time);
                      }}
                      title={`${cam.name} @ ${kf.time.toFixed(1)}s (${kf.easing})`}
                      className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 h-2.5 w-2.5 rotate-45 border border-white cursor-pointer z-10"
                      style={{ left: `${pct}%`, backgroundColor: cam.color }}
                    />
                  );
                })}
              </div>
            );
          })}

          {/* Actor Tracks + Keyframe Diamonds */}
          {project.actors.map((a) => {
            const leftPct = Math.max(0, Math.min(100, (a.appearAt / Math.max(1, project.duration)) * 100));
            const widthPct = Math.max(
              3,
              Math.min(100 - leftPct, ((a.disappearAt - a.appearAt) / Math.max(1, project.duration)) * 100)
            );
            const sel = selection?.kind === 'actor' && selection.id === a.id;
            return (
              <div
                key={a.id}
                onClick={(e) => {
                  e.stopPropagation();
                  setSelection({ kind: 'actor', id: a.id });
                }}
                className={`relative h-4 w-full rounded bg-zinc-950/75 ${sel ? 'ring-1 ring-amber-400' : ''}`}
              >
                <div
                  className="pointer-events-none absolute top-0.5 bottom-0.5 rounded-sm opacity-45"
                  style={{ left: `${leftPct}%`, width: `${widthPct}%`, backgroundColor: a.color }}
                />
                <span className="pointer-events-none absolute left-1 top-0 bottom-0 flex items-center text-[8px] font-bold text-white/80 z-0">
                  {a.label}
                </span>
                {a.keyframes.map((kf) => {
                  const pct = Math.max(0, Math.min(100, (kf.time / Math.max(1, project.duration)) * 100));
                  const isNear = Math.abs(currentTime - kf.time) < 0.08 && sel;
                  return (
                    <button
                      key={kf.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelection({ kind: 'actor', id: a.id });
                        seekTo(kf.time);
                      }}
                      title={`${a.label} @ ${kf.time.toFixed(1)}s (${kf.easing})`}
                      className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 h-2.5 w-2.5 rotate-45 border cursor-pointer z-10 ${
                        isNear ? 'border-white scale-125 bg-amber-300' : 'border-zinc-950'
                      }`}
                      style={{ left: `${pct}%`, backgroundColor: isNear ? '#fde047' : a.color }}
                    />
                  );
                })}
              </div>
            );
          })}

          {/* Prop / Light Tracks */}
          {project.props.map((pr) => {
            const sel = selection?.kind === 'prop' && selection.id === pr.id;
            return (
              <div
                key={pr.id}
                onClick={(e) => {
                  e.stopPropagation();
                  setSelection({ kind: 'prop', id: pr.id });
                }}
                className={`relative h-4 w-full rounded bg-zinc-950/75 ${sel ? 'ring-1 ring-fuchsia-400' : ''}`}
              >
                <span className="pointer-events-none absolute left-1 top-0 bottom-0 flex items-center text-[8px] font-bold text-fuchsia-200/80 z-0">
                  ◆ {pr.name}
                </span>
                {pr.keyframes.map((kf) => {
                  const pct = Math.max(0, Math.min(100, (kf.time / Math.max(1, project.duration)) * 100));
                  return (
                    <button
                      key={kf.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelection({ kind: 'prop', id: pr.id });
                        seekTo(kf.time);
                      }}
                      title={`${pr.name} @ ${kf.time.toFixed(1)}s`}
                      className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 h-2.5 w-2.5 rotate-45 border border-white cursor-pointer z-10"
                      style={{ left: `${pct}%`, backgroundColor: pr.color }}
                    />
                  );
                })}
              </div>
            );
          })}

          {/* Playhead */}
          <div
            className="pointer-events-none absolute top-0 bottom-0 z-20 w-0.5 bg-white shadow-[0_0_8px_#fff]"
            style={{ left: `${playheadPct}%` }}
          >
            <div className="absolute -top-0.5 -left-1.5 h-2.5 w-3 rounded-sm bg-white" />
          </div>
        </div>
      </footer>
    </div>
  );
};
