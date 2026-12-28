import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  ArrowLeft,
  Car,
  Check,
  Coins,
  Crosshair,
  Flame,
  Palette,
  Play,
  Plus,
  RotateCcw,
  Search,
  Shield,
  ShoppingBag,
  Smile,
  Sparkles,
  UserCheck,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import {
  CHARACTERS,
  ELGATO_OUTFITS,
  EMOTES,
  GLOO_SKINS,
  loadElGatoOutfit,
  saveElGatoOutfit,
  WEAPON_SKINS,
  WEAPONS,
} from '../game/constants';
import {
  animateCharacterRig,
  CharacterRig,
  createCharacterModel,
  createGlooWallModel,
  createWeaponModel,
  updateGearVisuals,
} from '../game/models';
import {
  CAR_MODELS,
  CAR_SKINS,
  getCarSkin,
  getSkinsForCar,
} from '../game/carCatalog';
import { createCustomCarModel } from '../game/carModels';
import { gameAudio } from '../game/audio';
import { createContactShadowTexture, createGlooHexTexture, createLobbyFloorTexture } from '../game/textures';
import {
  CarModelId,
  CharacterId,
  ElGatoOutfitId,
  EmoteId,
  EquippedCarConfig,
  GlooSkinId,
  WeaponId,
  WeaponSkinId,
} from '../game/types';

export type ShopTab = 'characters' | 'weapons' | 'skins' | 'cars' | 'emotes' | 'exclusive_emotes' | 'gloo';

interface Shop3DScreenProps {
  selectedChar: CharacterId;
  selectedWeapon: WeaponId;
  selectedSkin: WeaponSkinId;
  selectedGlooSkin: GlooSkinId;
  equippedCar?: EquippedCarConfig;
  userCoins?: number;
  onSpendCoins?: (amount: number) => void;
  onAddCoins?: (amount: number) => void;
  onEquipChar: (id: CharacterId) => void;
  elGatoOutfit?: ElGatoOutfitId;
  onSelectElGatoOutfit?: (outfit: ElGatoOutfitId) => void;
  onEquipWeapon: (id: WeaponId) => void;
  onEquipSkin: (id: WeaponSkinId) => void;
  onEquipGlooSkin: (id: GlooSkinId) => void;
  onEquipCar?: (cfg: EquippedCarConfig) => void;
  onTriggerEmote: (id: EmoteId) => void;
  initialTab?: ShopTab;
  initialEmote?: EmoteId;
  onClose: () => void;
}

export const UNLOCK_STORAGE_KEY = 'fsr_free_shop_claimed_v1';

export function loadClaimedItems(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(UNLOCK_STORAGE_KEY);
    if (raw) {
      return JSON.parse(raw) as Record<string, boolean>;
    }
  } catch {
    // ignore storage errors
  }
  return {};
}

export function isEmoteUnlocked(
  emote: { id: EmoteId; isExclusive?: boolean; priceCoins?: number },
  claimedMap?: Record<string, boolean>
): boolean {
  const isVip = Boolean(emote.isExclusive) || (emote.priceCoins ?? 0) > 0;
  if (!isVip) return true;
  const map = claimedMap ?? loadClaimedItems();
  return Boolean(map[`emote:${emote.id}`]);
}

function disposeObject3D(obj: THREE.Object3D) {
  obj.userData.disposed = true;
  obj.traverse((child) => {
    child.userData.disposed = true;
    const mesh = child as THREE.Mesh;
    if (mesh.geometry && !mesh.geometry.userData?.sharedFbxAsset) {
      mesh.geometry.dispose();
    }
    if (mesh.material) {
      if (Array.isArray(mesh.material)) {
        mesh.material.forEach((m) => {
          if (!m.userData?.sharedFbxAsset) m.dispose();
        });
      } else if (!mesh.material.userData?.sharedFbxAsset) {
        mesh.material.dispose();
      }
    }
  });
}

export const Shop3DScreen: React.FC<Shop3DScreenProps> = ({
  selectedChar,
  selectedWeapon,
  selectedSkin,
  selectedGlooSkin,
  equippedCar,
  userCoins = 1500,
  onSpendCoins,
  onAddCoins,
  onEquipChar,
  elGatoOutfit,
  onSelectElGatoOutfit,
  onEquipWeapon,
  onEquipSkin,
  onEquipGlooSkin,
  onEquipCar,
  onTriggerEmote,
  initialTab,
  initialEmote,
  onClose,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);

  const [activeTab, setActiveTab] = useState<ShopTab>(initialTab ?? 'cars');
  const [previewChar, setPreviewChar] = useState<CharacterId>(selectedChar);
  const [previewElGatoOutfit, setPreviewElGatoOutfit] = useState<ElGatoOutfitId>(
    () => elGatoOutfit ?? loadElGatoOutfit()
  );
  const [previewWeapon, setPreviewWeapon] = useState<WeaponId>(selectedWeapon);
  const [previewSkin, setPreviewSkin] = useState<WeaponSkinId>(selectedSkin);
  const [previewGloo, setPreviewGloo] = useState<GlooSkinId>(selectedGlooSkin);
  const [previewCarId, setPreviewCarId] = useState<CarModelId>(equippedCar?.carId ?? 'skyline_r34');
  const [previewCarSkinId, setPreviewCarSkinId] = useState<string>(
    equippedCar?.skinId ?? CAR_MODELS.skyline_r34.defaultSkinId
  );
  const [previewEmote, setPreviewEmote] = useState<EmoteId>(initialEmote ?? 'breakdance');
  const [autoRotate, setAutoRotate] = useState(true);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1.0);
  const [emoteAudio, setEmoteAudio] = useState(true);
  const [claimedMap, setClaimedMap] = useState<Record<string, boolean>>(() => loadClaimedItems());
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [toastType, setToastType] = useState<'success' | 'warn'>('success');
  const [emoteProgress, setEmoteProgress] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [rarityFilter, setRarityFilter] = useState<'all' | 'raro' | 'epico' | 'lendario'>('all');

  // Keep refs updated for the 3D render loop
  const autoRotateRef = useRef(autoRotate);
  autoRotateRef.current = autoRotate;
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;
  const previewEmoteRef = useRef(previewEmote);
  previewEmoteRef.current = previewEmote;
  const playbackSpeedRef = useRef(playbackSpeed);
  playbackSpeedRef.current = playbackSpeed;

  // Dynamic 3D scene references
  const studioStateRef = useRef<{
    stageGroup: THREE.Group;
    charRig: CharacterRig | null;
    displayObj: THREE.Object3D | null;
    orbitYaw: number;
    orbitPitch: number;
    camDistance: number;
    targetY: number;
    emoteTimer: number;
    emoteElapsed: number;
    glooTex: THREE.CanvasTexture | null;
    pedestalGroup: THREE.Group | null;
    contactShadow: THREE.Mesh | null;
    carWheels: THREE.Group[];
  }>({
    stageGroup: new THREE.Group(),
    charRig: null,
    displayObj: null,
    orbitYaw: 0.58,
    orbitPitch: 0.16,
    camDistance: 5.4,
    targetY: 0.9,
    emoteTimer: 0,
    emoteElapsed: 0,
    glooTex: null,
    pedestalGroup: null,
    contactShadow: null,
    carWheels: [],
  });

  const showToast = (msg: string, type: 'success' | 'warn' = 'success') => {
    setToastMessage(msg);
    setToastType(type);
    window.setTimeout(() => {
      setToastMessage((cur) => (cur === msg ? null : cur));
    }, 2800);
  };

  const markClaimed = (key: string) => {
    setClaimedMap((prev) => {
      if (prev[key]) return prev;
      const next = { ...prev, [key]: true };
      try {
        localStorage.setItem(UNLOCK_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const isEmoteTab = activeTab === 'emotes' || activeTab === 'exclusive_emotes';

  // Initialize isolated 3D showroom renderer
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let isSoftwareGl = false;
    try {
      const probeCanvas = document.createElement('canvas');
      const probeGl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
      if (probeGl) {
        const dbg = probeGl.getExtension('WEBGL_debug_renderer_info');
        const info = (dbg ? probeGl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : '') || '';
        isSoftwareGl = /swiftshader|llvmpipe|software/i.test(String(info));
        probeGl.getExtension('WEBGL_lose_context')?.loseContext();
      }
    } catch {
      isSoftwareGl = false;
    }

    const isMobileViewport = window.innerWidth <= 900 || (navigator.maxTouchPoints ?? 0) > 0;
    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl && !isMobileViewport,
      powerPreference: isSoftwareGl || isMobileViewport ? 'default' : 'high-performance',
    });
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : isMobileViewport ? 1 : Math.min(window.devicePixelRatio || 1, 2)
    );
    renderer.setSize(container.clientWidth || 800, container.clientHeight || 600);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setClearColor(0x090b10, 1);
    renderer.shadowMap.enabled = !isSoftwareGl && !isMobileViewport;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.backgroundColor = '#090b10';

    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x090b10);
    scene.fog = new THREE.FogExp2(0x090b10, 0.045);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(
      46,
      (container.clientWidth || 800) / (container.clientHeight || 600),
      0.1,
      80
    );

    // Three-point showroom lights
    const hemi = new THREE.HemisphereLight(0x93c5fd, 0x18181b, 0.7);
    const keyLight = new THREE.DirectionalLight(0xfff7ed, 2.3);
    keyLight.position.set(3.5, 6, 4.5);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.bias = -0.0005;

    const rimLight = new THREE.DirectionalLight(0xf59e0b, 1.5);
    rimLight.position.set(-4, 3.5, -4);

    const fillLight = new THREE.DirectionalLight(0x38bdf8, 0.85);
    fillLight.position.set(-3, 2, 4);

    scene.add(hemi, keyLight, rimLight, fillLight);

    // Floor & Showroom Pedestal
    const maxAniso = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    const floorTex = createLobbyFloorTexture(maxAniso);
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(10, 48),
      new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.55, metalness: 0.3 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const pedestalGroup = new THREE.Group();
    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(1.35, 1.55, 0.24, 36),
      new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.3, metalness: 0.8 })
    );
    pedestal.position.y = 0.12;
    pedestal.receiveShadow = true;
    pedestalGroup.add(pedestal);

    const neonRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.42, 0.03, 8, 48),
      new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.9,
      })
    );
    neonRing.rotation.x = Math.PI / 2;
    neonRing.position.y = 0.24;
    pedestalGroup.add(neonRing);
    scene.add(pedestalGroup);

    const contactTex = createContactShadowTexture();
    const contactShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.4, 1.4),
      new THREE.MeshBasicMaterial({ map: contactTex, transparent: true, opacity: 0.65, depthWrite: false })
    );
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.y = 0.245;
    scene.add(contactShadow);

    const glooTex = createGlooHexTexture(maxAniso);
    studioStateRef.current.glooTex = glooTex;
    studioStateRef.current.pedestalGroup = pedestalGroup;
    studioStateRef.current.contactShadow = contactShadow;
    scene.add(studioStateRef.current.stageGroup);

    // Drag to orbit camera
    let dragging = false;
    let lastX = 0;
    let lastY = 0;

    const onPointerDown = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      studioStateRef.current.orbitYaw -= dx * 0.01;
      studioStateRef.current.orbitPitch = THREE.MathUtils.clamp(
        studioStateRef.current.orbitPitch + dy * 0.008,
        -0.35,
        0.75
      );
    };
    const onPointerUp = () => {
      dragging = false;
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      studioStateRef.current.camDistance = THREE.MathUtils.clamp(
        studioStateRef.current.camDistance + e.deltaY * 0.003,
        1.1,
        8.6
      );
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false });

    const handleResize = () => {
      const w = container.clientWidth || 800;
      const h = container.clientHeight || 600;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    const clock = new THREE.Clock();
    let animId = 0;
    let disposed = false;
    let contextLost = false;
    const handleContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
    };
    const handleContextRestored = () => {
      contextLost = false;
      renderer.setClearColor(0x090b10, 1);
      handleResize();
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    let progressThrottle = 0;

    const renderLoop = () => {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.elapsedTime;
      const st = studioStateRef.current;
      const speedMult = playbackSpeedRef.current;

      if (!contextLost) {
        try {
          if (!dragging && autoRotateRef.current) {
            st.orbitYaw += dt * 0.42;
          }

          const curTab = activeTabRef.current;
          const isEmoteActive = curTab === 'emotes' || curTab === 'exclusive_emotes';

          if (isEmoteActive) {
            st.emoteElapsed += dt * speedMult;
          } else if (st.emoteTimer > 0) {
            st.emoteTimer = Math.max(0, st.emoteTimer - dt * speedMult);
            st.emoteElapsed += dt * speedMult;
          }

          if (st.charRig) {
            const useEmote = isEmoteActive || st.emoteTimer > 0;
            const breezeAngle = elapsed * 0.42 + Math.sin(elapsed * 0.17) * 0.65;
            animateCharacterRig(st.charRig, elapsed, 0, {
              aiming: false,
              emoteId: useEmote ? previewEmoteRef.current : null,
              emoteTime: st.emoteElapsed,
              windDirX: Math.cos(breezeAngle),
              windDirZ: Math.sin(breezeAngle),
              windSpeed: 1.45 + Math.sin(elapsed * 1.15) * 0.45,
            });
          }

          if (st.displayObj && (curTab === 'weapons' || curTab === 'skins')) {
            st.displayObj.position.y = 1.05 + Math.sin(elapsed * 2.2) * 0.04;
          }
          if (curTab === 'cars' && st.carWheels.length > 0) {
            // Subtle showroom wheel idle sheen / gentle front wheel display pose
            st.carWheels.forEach((w, idx) => {
              if (idx < 2) w.rotation.y = Math.sin(elapsed * 0.55) * 0.14;
            });
          }

          const cosP = Math.cos(st.orbitPitch);
          camera.position.set(
            Math.sin(st.orbitYaw) * cosP * st.camDistance,
            st.targetY + Math.sin(st.orbitPitch) * st.camDistance + 0.35,
            Math.cos(st.orbitYaw) * cosP * st.camDistance
          );
          camera.lookAt(0, st.targetY, 0);

          renderer.render(scene, camera);

          progressThrottle += dt;
          if (progressThrottle > 0.08) {
            progressThrottle = 0;
            setEmoteProgress(st.emoteElapsed);
          }
        } catch (err) {
          console.error('[Shop3D renderLoop]', err);
        }
      }

      if (isSoftwareGl) {
        animId = window.setTimeout(renderLoop, 16);
      } else {
        animId = requestAnimationFrame(renderLoop);
      }
    };

    renderLoop();

    return () => {
      disposed = true;
      cancelAnimationFrame(animId);
      clearTimeout(animId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('wheel', onWheel);

      disposeObject3D(studioStateRef.current.stageGroup);
      floorTex.dispose();
      contactTex.dispose();
      glooTex.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Rebuild central 3D model whenever tab or item selection changes
  useEffect(() => {
    const st = studioStateRef.current;
    while (st.stageGroup.children.length > 0) {
      const child = st.stageGroup.children[0];
      st.stageGroup.remove(child);
      disposeObject3D(child);
    }
    st.charRig = null;
    st.displayObj = null;
    st.carWheels = [];

    const isCarView = activeTab === 'cars';
    if (st.pedestalGroup) {
      st.pedestalGroup.scale.set(isCarView ? 2.15 : 1, 1, isCarView ? 2.15 : 1);
    }
    if (st.contactShadow) {
      st.contactShadow.scale.set(isCarView ? 1.9 : 1, isCarView ? 3.55 : 1, 1);
    }

    if (activeTab === 'cars') {
      const built = createCustomCarModel(previewCarId, previewCarSkinId);
      built.group.position.set(0, 0.24, 0);
      st.stageGroup.add(built.group);
      st.displayObj = built.group;
      st.carWheels = built.wheels;
      st.camDistance = 5.45;
      st.targetY = 0.85;
      st.orbitPitch = 0.18;
      st.orbitYaw = 0.58;
    } else if (activeTab === 'weapons' || activeTab === 'skins') {
      const wModel = createWeaponModel(previewWeapon, previewSkin);
      wModel.scale.setScalar(2.4);
      wModel.position.set(0, 1.05, -0.15);
      wModel.rotation.y = Math.PI / 2;
      st.stageGroup.add(wModel);
      st.displayObj = wModel;
      st.camDistance = previewWeapon === 'awm' ? 2.45 : previewWeapon === 'katana' ? 2.2 : 1.85;
      st.targetY = 1.05;
      st.orbitPitch = 0.14;
    } else if (activeTab === 'gloo' && st.glooTex) {
      const wall = createGlooWallModel(st.glooTex, previewGloo);
      wall.scale.setScalar(0.75);
      wall.position.set(0, 0.24, 0);
      st.stageGroup.add(wall);
      st.displayObj = wall;
      st.camDistance = 3.6;
      st.targetY = 1.15;
      st.orbitPitch = 0.14;
    } else {
      // Characters & Emotes show 3D Character Rig
      const rig = createCharacterModel(
        previewChar,
        previewChar === 'elgato' ? { elGatoOutfit: previewElGatoOutfit } : undefined
      );
      rig.root.position.set(0, 0.24, 0);
      updateGearVisuals(rig, 2, 0, 1);
      if (activeTab === 'characters') {
        const wModel = createWeaponModel(previewWeapon, previewSkin);
        rig.weaponMount.add(wModel);
      }
      st.stageGroup.add(rig.root);
      st.charRig = rig;
      st.camDistance = previewChar === 'rino' ? 3.45 : 3.2;
      st.targetY = previewChar === 'rino' ? 1.22 : 1.12;
      st.orbitPitch = 0.15;
    }
  }, [activeTab, previewChar, previewElGatoOutfit, previewWeapon, previewSkin, previewGloo, previewCarId, previewCarSkinId]);

  const activeCharSpec = CHARACTERS[previewChar] || CHARACTERS.kael;
  const activeWeaponSpec = WEAPONS[previewWeapon] || WEAPONS.m4a1;
  const activeSkinSpec = WEAPON_SKINS[previewSkin] || WEAPON_SKINS.default;
  const activeGlooSpec = GLOO_SKINS[previewGloo] || GLOO_SKINS.default;
  const activeCarSpec = CAR_MODELS[previewCarId] || CAR_MODELS.skyline_r34;
  const activeCarSkinSpec = getCarSkin(previewCarSkinId);
  const currentCarSkins = useMemo(() => getSkinsForCar(previewCarId), [previewCarId]);
  const activeEmoteSpec = useMemo(
    () => EMOTES.find((e) => e.id === previewEmote) || EMOTES[0],
    [previewEmote]
  );

  const exclusiveEmotesList = useMemo(
    () => EMOTES.filter((e) => Boolean(e.isExclusive)),
    []
  );

  const standardEmotesList = useMemo(
    () => EMOTES.filter((e) => !e.isExclusive),
    []
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredExclusiveEmotes = useMemo(
    () =>
      exclusiveEmotesList.filter((e) => {
        if (rarityFilter !== 'all' && (e.rarity || 'epico') !== rarityFilter) return false;
        if (!normalizedQuery) return true;
        return (
          e.name.toLowerCase().includes(normalizedQuery) ||
          e.description.toLowerCase().includes(normalizedQuery)
        );
      }),
    [exclusiveEmotesList, rarityFilter, normalizedQuery]
  );
  const filteredStandardEmotes = useMemo(
    () =>
      standardEmotesList.filter((e) => {
        if (rarityFilter !== 'all' && (e.rarity || 'raro') !== rarityFilter) return false;
        if (!normalizedQuery) return true;
        return (
          e.name.toLowerCase().includes(normalizedQuery) ||
          e.description.toLowerCase().includes(normalizedQuery)
        );
      }),
    [standardEmotesList, rarityFilter, normalizedQuery]
  );
  const filteredChars = useMemo(
    () =>
      (Object.keys(CHARACTERS) as CharacterId[]).filter((cid) => {
        if (!normalizedQuery) return true;
        const c = CHARACTERS[cid];
        return (
          c.name.toLowerCase().includes(normalizedQuery) ||
          c.skillName.toLowerCase().includes(normalizedQuery) ||
          c.title.toLowerCase().includes(normalizedQuery)
        );
      }),
    [normalizedQuery]
  );
  const filteredWeapons = useMemo(
    () =>
      (Object.keys(WEAPONS) as WeaponId[]).filter((wid) => {
        if (!normalizedQuery) return true;
        const w = WEAPONS[wid];
        return (
          w.name.toLowerCase().includes(normalizedQuery) ||
          w.category.toLowerCase().includes(normalizedQuery)
        );
      }),
    [normalizedQuery]
  );
  const filteredSkins = useMemo(
    () =>
      (Object.keys(WEAPON_SKINS) as WeaponSkinId[]).filter((sid) => {
        if (!normalizedQuery) return true;
        const sk = WEAPON_SKINS[sid];
        return (
          sk.name.toLowerCase().includes(normalizedQuery) ||
          sk.tagline.toLowerCase().includes(normalizedQuery)
        );
      }),
    [normalizedQuery]
  );
  const filteredGlooSkins = useMemo(
    () =>
      (Object.keys(GLOO_SKINS) as GlooSkinId[]).filter((gid) => {
        if (!normalizedQuery) return true;
        const gs = GLOO_SKINS[gid];
        return gs.name.toLowerCase().includes(normalizedQuery);
      }),
    [normalizedQuery]
  );
  const unlockedExclusiveCount = useMemo(
    () => exclusiveEmotesList.filter((e) => Boolean(claimedMap[`emote:${e.id}`])).length,
    [exclusiveEmotesList, claimedMap]
  );

  const currentClaimKey =
    activeTab === 'characters'
      ? `char:${previewChar}`
      : activeTab === 'weapons'
      ? `weapon:${previewWeapon}`
      : activeTab === 'skins'
      ? `skin:${previewSkin}`
      : activeTab === 'gloo'
      ? `gloo:${previewGloo}`
      : activeTab === 'cars'
      ? `car_skin:${previewCarSkinId}`
      : `emote:${previewEmote}`;

  const isEquipped =
    (activeTab === 'characters' && previewChar === selectedChar) ||
    (activeTab === 'weapons' && previewWeapon === selectedWeapon) ||
    (activeTab === 'skins' && previewSkin === selectedSkin) ||
    (activeTab === 'gloo' && previewGloo === selectedGlooSkin) ||
    (activeTab === 'cars' &&
      equippedCar?.carId === previewCarId &&
      equippedCar?.skinId === previewCarSkinId);

  const isExclusiveEmote = isEmoteTab && Boolean(activeEmoteSpec.isExclusive);
  const isPaidCarSkin = activeTab === 'cars' && activeCarSkinSpec.priceCoins > 0;
  const isPaidItem = isExclusiveEmote || isPaidCarSkin;
  const itemCost = isExclusiveEmote
    ? activeEmoteSpec.priceCoins ?? 0
    : isPaidCarSkin
    ? activeCarSkinSpec.priceCoins
    : 0;
  const emoteCost = itemCost;
  const isClaimed =
    Boolean(claimedMap[currentClaimKey]) || (!isPaidItem && itemCost === 0) || isEquipped;

  const handleTestEmote3D = (emId = previewEmote) => {
    studioStateRef.current.emoteElapsed = 0;
    studioStateRef.current.emoteTimer = activeEmoteSpec.duration;
    if (emoteAudio) {
      gameAudio.playEmoteSfx(emId);
    }
    showToast(`Testando emote: ${activeEmoteSpec.name}!`, 'success');
  };

  const handlePurchaseWithGold = () => {
    if (isClaimed) {
      handleTestEmote3D();
      onTriggerEmote(previewEmote);
      showToast(`Emote ${activeEmoteSpec.name} ativado no lobby!`, 'success');
      return;
    }

    if (userCoins < emoteCost) {
      showToast(`Ouros insuficientes! Faltam ${emoteCost - userCoins} ouros.`, 'warn');
      return;
    }

    onSpendCoins?.(emoteCost);
    markClaimed(`emote:${previewEmote}`);
    gameAudio.playPickup();
    showToast(`✨ Emote "${activeEmoteSpec.name}" desbloqueado com sucesso!`, 'success');
    handleTestEmote3D();
    onTriggerEmote(previewEmote);
  };

  const handleClaimBonusGold = () => {
    onAddCoins?.(500);
    gameAudio.playPickup();
    showToast('+500 Ouros creditados na sua conta!', 'success');
  };

  const handlePrimaryAction = () => {
    if (activeTab === 'cars') {
      if (isPaidCarSkin && !isClaimed) {
        if (userCoins < itemCost) {
          showToast(`Ouros insuficientes! Faltam ${itemCost - userCoins} ouros.`, 'warn');
          return;
        }
        onSpendCoins?.(itemCost);
        markClaimed(`car_skin:${previewCarSkinId}`);
        gameAudio.playPickup();
        onEquipCar?.({ carId: previewCarId, skinId: previewCarSkinId });
        showToast(`🏎️ ${activeCarSpec.name} · ${activeCarSkinSpec.name} comprado e equipado!`, 'success');
        return;
      }
      markClaimed(`car_skin:${previewCarSkinId}`);
      onEquipCar?.({ carId: previewCarId, skinId: previewCarSkinId });
      gameAudio.playPickup();
      showToast(`🏎️ ${activeCarSpec.name} · ${activeCarSkinSpec.name} equipado!`);
    } else if (activeTab === 'characters') {
      markClaimed(`char:${previewChar}`);
      onEquipChar(previewChar);
      showToast(`Herói ${activeCharSpec.name} equipado!`);
    } else if (activeTab === 'weapons') {
      markClaimed(`weapon:${previewWeapon}`);
      onEquipWeapon(previewWeapon);
      showToast(`Arma ${activeWeaponSpec.name} equipada!`);
    } else if (activeTab === 'skins') {
      markClaimed(`skin:${previewSkin}`);
      onEquipSkin(previewSkin);
      showToast(`Acabamento ${activeSkinSpec.name} equipado!`);
    } else if (activeTab === 'gloo') {
      markClaimed(`gloo:${previewGloo}`);
      onEquipGlooSkin(previewGloo);
      showToast(`Parede de Gel ${activeGlooSpec.name} equipada!`);
    } else {
      // Emote or Exclusive Emote
      if (isExclusiveEmote && !isClaimed) {
        handlePurchaseWithGold();
      } else {
        markClaimed(`emote:${previewEmote}`);
        handleTestEmote3D();
        onTriggerEmote(previewEmote);
      }
    }
  };

  const emoteElapsedNorm = (emoteProgress % Math.max(0.1, activeEmoteSpec.duration)) / activeEmoteSpec.duration;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-zinc-950 text-white select-none">
      {/* Top Showroom Header */}
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-950 px-4 py-2.5">
        <div className="flex items-center gap-3">
          <button
            onClick={onClose}
            className="flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-bold text-zinc-200 hover:border-amber-500 hover:text-white cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            Voltar ao Lobby
          </button>

          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 text-zinc-950">
              <ShoppingBag className="h-4 w-4" />
            </div>
            <div>
              <h1 className="font-display text-sm sm:text-base font-black tracking-wide text-white leading-none">
                LOJA 3D & ARSENAL
              </h1>
              <p className="text-[10px] text-amber-400 font-bold mt-0.5">
                TESTE OS EMOTES EXCLUSIVOS EM 3D ANTES DE ADQUIRIR COM OUROS
              </p>
            </div>
          </div>
        </div>

        {/* Player Gold Balance & Quick Add */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-zinc-900 px-3 py-1.5 shadow-inner">
            <Coins className="h-4 w-4 text-amber-400 animate-pulse" />
            <div className="flex flex-col">
              <span className="text-[9px] uppercase tracking-wider text-zinc-400 font-bold leading-none">
                Seus Ouros
              </span>
              <span className="font-mono-num text-xs sm:text-sm font-black text-amber-300 leading-tight">
                {userCoins.toLocaleString('pt-BR')}
              </span>
            </div>
            <button
              onClick={handleClaimBonusGold}
              title="Pegar +500 Ouros Bônus Grátis"
              className="ml-1.5 flex items-center gap-0.5 rounded-lg bg-amber-500 px-2 py-1 text-[10px] font-black text-zinc-950 hover:bg-amber-400 active:scale-95 transition-all cursor-pointer shadow"
            >
              <Plus className="h-3 w-3 stroke-[3]" />
              <span>500 OUROS</span>
            </button>
          </div>

          <button
            onClick={() => setAutoRotate((v) => !v)}
            className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-bold cursor-pointer ${
              autoRotate
                ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                : 'border-zinc-700 bg-zinc-900 text-zinc-400'
            }`}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{autoRotate ? 'Giro: ON' : 'Giro: OFF'}</span>
          </button>
        </div>
      </header>

      {/* Floating Notification Toast */}
      {toastMessage && (
        <div
          className={`pointer-events-none fixed top-16 left-1/2 -translate-x-1/2 z-50 rounded-xl px-4 py-2 text-xs font-bold shadow-2xl animate-booyah-fade-in border ${
            toastType === 'warn'
              ? 'border-red-500/80 bg-red-950/95 text-red-200'
              : 'border-amber-500/80 bg-zinc-950/95 text-amber-300'
          }`}
        >
          {toastMessage}
        </div>
      )}

      {/* Main Split: 3D Viewport (Left) + Catalog Panel (Right) */}
      <div className="relative flex-1 flex flex-col lg:flex-row overflow-hidden">
        {/* Isolated 3D Canvas Area */}
        <div className="relative flex-1 min-h-[300px] bg-zinc-950 overflow-hidden">
          <div ref={mountRef} className="h-full w-full cursor-grab active:cursor-grabbing" />

          {/* Floating Hint Top-Left */}
          <div className="pointer-events-none absolute left-4 top-4 rounded-xl border border-zinc-800 bg-zinc-950/90 px-3 py-1.5 text-[11px] text-zinc-300">
            Arraste em 360° para girar · Scroll para zoom
          </div>

          {/* 3D Emote Interactive Testing Controls Overlay (for Emote Tabs) */}
          {isEmoteTab && (
            <div className="absolute top-4 right-4 z-20 flex flex-col items-end gap-2">
              <div className="flex items-center gap-1.5 rounded-xl border border-amber-500/50 bg-zinc-950/92 p-1.5 shadow-xl">
                <button
                  onClick={() => handleTestEmote3D()}
                  className="flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-amber-400 to-orange-500 px-3 py-1.5 text-xs font-black text-zinc-950 hover:brightness-110 active:scale-95 cursor-pointer shadow-md"
                >
                  <Play className="h-3.5 w-3.5 fill-zinc-950" />
                  <span>TESTAR EMOTE 3D</span>
                </button>

                <div className="h-5 w-px bg-zinc-800" />

                {/* Speed selector */}
                <div className="flex items-center gap-0.5 bg-zinc-900 rounded-lg p-0.5 border border-zinc-800">
                  {[0.5, 1.0, 1.5].map((spd) => (
                    <button
                      key={spd}
                      onClick={() => setPlaybackSpeed(spd)}
                      className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold transition-colors cursor-pointer ${
                        playbackSpeed === spd
                          ? 'bg-amber-500 text-zinc-950'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      {spd}x
                    </button>
                  ))}
                </div>

                {/* Audio toggle */}
                <button
                  onClick={() => setEmoteAudio((v) => !v)}
                  title={emoteAudio ? 'Áudio do Emote Ligado' : 'Áudio Desligado'}
                  className={`flex h-7 w-7 items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                    emoteAudio
                      ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-500'
                  }`}
                >
                  {emoteAudio ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                </button>
              </div>

              {/* Live Animation Time Progress Bar */}
              <div className="w-56 rounded-xl border border-zinc-800 bg-zinc-950/90 p-2 shadow-lg space-y-1">
                <div className="flex justify-between text-[10px] font-mono text-zinc-400">
                  <span className="text-amber-400 font-bold uppercase truncate max-w-[120px]">
                    {activeEmoteSpec.name}
                  </span>
                  <span>
                    {((emoteProgress % activeEmoteSpec.duration)).toFixed(1)}s /{' '}
                    {activeEmoteSpec.duration.toFixed(1)}s
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-amber-500 to-orange-400 transition-all duration-75"
                    style={{ width: `${Math.min(100, Math.max(5, emoteElapsedNorm * 100))}%` }}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Floating Active Item Details Bottom-Left */}
          <div className="pointer-events-none absolute left-4 bottom-4 max-w-sm rounded-2xl border border-zinc-800 bg-zinc-950/92 p-4 shadow-2xl space-y-2">
            {activeTab === 'characters' && (
              <>
                <div className="flex items-center gap-2">
                  <span className="rounded bg-emerald-500 px-2 py-0.5 text-[10px] font-black text-zinc-950">
                    GRÁTIS
                  </span>
                  <span className="text-[11px] font-bold text-amber-400 uppercase">
                    {activeCharSpec.title}
                  </span>
                </div>
                <h2 className="font-display text-xl font-black text-white">
                  {activeCharSpec.name}
                </h2>
                <p className="text-xs text-zinc-300 leading-relaxed">
                  <Zap className="inline h-3.5 w-3.5 text-amber-400 mr-1" />
                  <strong className="text-amber-300">{activeCharSpec.skillName}:</strong>{' '}
                  {activeCharSpec.skillDesc}
                </p>
              </>
            )}

            {(activeTab === 'weapons' || activeTab === 'skins') && (
              <>
                <div className="flex items-center gap-2">
                  <span className="rounded bg-emerald-500 px-2 py-0.5 text-[10px] font-black text-zinc-950">
                    GRÁTIS
                  </span>
                  <span className="text-[11px] font-bold text-amber-400">
                    {activeWeaponSpec.category} · {activeSkinSpec.name}
                  </span>
                </div>
                <h2 className="font-display text-xl font-black text-white">
                  {activeWeaponSpec.name}
                </h2>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 pt-1">
                  {(
                    [
                      ['Dano', activeWeaponSpec.statBars.damage],
                      ['Cadência', activeWeaponSpec.statBars.rate],
                      ['Alcance', activeWeaponSpec.statBars.range],
                      ['Precisão', activeWeaponSpec.statBars.accuracy],
                    ] as const
                  ).map(([lbl, val]) => (
                    <div key={lbl}>
                      <div className="flex justify-between text-[10px] text-zinc-400">
                        <span>{lbl}</span>
                        <span className="font-mono-num text-amber-400">{val}</span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-amber-500"
                          style={{ width: `${val}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}

            {isEmoteTab && (
              <>
                <div className="flex items-center gap-2">
                  {isExclusiveEmote ? (
                    <span className="flex items-center gap-1 rounded bg-amber-500 px-2 py-0.5 text-[10px] font-black text-zinc-950 shadow-sm">
                      <Sparkles className="h-3 w-3" />
                      EXCLUSIVO OURO
                    </span>
                  ) : (
                    <span className="rounded bg-emerald-500 px-2 py-0.5 text-[10px] font-black text-zinc-950">
                      GRÁTIS
                    </span>
                  )}
                  <span className="rounded border border-amber-500/40 bg-zinc-900 px-1.5 py-0.5 text-[10px] font-bold text-amber-300 uppercase">
                    {activeEmoteSpec.rarity || 'Épico'}
                  </span>
                  <span className="text-[10px] text-zinc-400 font-mono">
                    {activeEmoteSpec.duration.toFixed(1)}s
                  </span>
                </div>
                <h2 className="font-display text-xl font-black text-white flex items-center gap-2">
                  <span>{activeEmoteSpec.icon}</span>
                  <span>{activeEmoteSpec.name}</span>
                </h2>
                <p className="text-xs text-zinc-300 leading-relaxed">
                  {activeEmoteSpec.description}
                </p>
                {isExclusiveEmote && (
                  <div className="flex items-center gap-1.5 pt-1 text-xs font-bold text-amber-300">
                    <Coins className="h-4 w-4 text-amber-400" />
                    <span>Preço: {activeEmoteSpec.priceCoins} Ouros</span>
                    {isClaimed && (
                      <span className="ml-2 inline-flex items-center gap-1 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 px-2 py-0.5 text-[10px] font-black">
                        <Check className="h-3 w-3" /> ADQUIRIDO
                      </span>
                    )}
                  </div>
                )}
              </>
            )}

            {activeTab === 'cars' && (
              <>
                <div className="flex items-center gap-2">
                  {activeCarSkinSpec.priceCoins === 0 ? (
                    <span className="rounded bg-emerald-500 px-2 py-0.5 text-[10px] font-black text-zinc-950">
                      GRÁTIS
                    </span>
                  ) : (
                    <span className="rounded bg-amber-500 px-2 py-0.5 text-[10px] font-black text-zinc-950">
                      {activeCarSkinSpec.priceCoins} OUROS
                    </span>
                  )}
                  <span className="rounded border border-sky-500/40 bg-zinc-900 px-1.5 py-0.5 text-[10px] font-bold text-sky-300 uppercase">
                    {activeCarSpec.year} · {activeCarSpec.origin}
                  </span>
                </div>
                <h2 className="font-display text-xl font-black text-white leading-tight">
                  {activeCarSpec.name}
                </h2>
                <div className="text-xs font-bold text-amber-300">{activeCarSkinSpec.name}</div>
                <p className="text-[11px] text-zinc-300 leading-snug">
                  {activeCarSpec.engine} — {activeCarSkinSpec.tagline}
                </p>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 pt-1">
                  {(
                    [
                      ['Velocidade', activeCarSpec.stats.speed],
                      ['Aceleração', activeCarSpec.stats.accel],
                      ['Controle', activeCarSpec.stats.handling],
                      ['Blindagem', activeCarSpec.stats.armor],
                    ] as const
                  ).map(([lbl, val]) => (
                    <div key={lbl}>
                      <div className="flex justify-between text-[10px] text-zinc-400">
                        <span>{lbl}</span>
                        <span className="font-mono-num text-amber-400">{val}</span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-sky-500 to-amber-400"
                          style={{ width: `${val}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}

            {activeTab === 'gloo' && (
              <>
                <div className="flex items-center gap-2">
                  <span className="rounded bg-emerald-500 px-2 py-0.5 text-[10px] font-black text-zinc-950">
                    GRÁTIS
                  </span>
                  <span className="text-[11px] font-bold text-amber-400">
                    PAREDE DE GEL 3D
                  </span>
                </div>
                <h2 className="font-display text-xl font-black text-white">
                  {activeGlooSpec.name}
                </h2>
                <p className="text-xs text-zinc-300">
                  Visual exclusivo aplicado em todas as Paredes de Gel lançadas na partida.
                </p>
              </>
            )}
          </div>
        </div>

        {/* Right Catalog Panel */}
        <aside className="w-full lg:w-[440px] border-t lg:border-t-0 lg:border-l border-zinc-800 bg-zinc-950 flex flex-col max-h-[50vh] lg:max-h-full">
          {/* Category Tabs */}
          <div className="grid grid-cols-7 gap-1 border-b border-zinc-800 bg-zinc-900 p-1.5">
            {(
              [
                ['cars', 'Carros', Car, true, `${Object.keys(CAR_MODELS).length}`],
                ['exclusive_emotes', 'VIP', Sparkles, false, `${unlockedExclusiveCount}/${exclusiveEmotesList.length}`],
                ['emotes', 'Emotes', Smile, false, `${standardEmotesList.length}`],
                ['characters', 'Heróis', UserCheck, false, `${Object.keys(CHARACTERS).length}`],
                ['weapons', 'Armas', Crosshair, false, `${Object.keys(WEAPONS).length}`],
                ['skins', 'Skins', Palette, false, `${Object.keys(WEAPON_SKINS).length}`],
                ['gloo', 'Gel', Shield, false, `${Object.keys(GLOO_SKINS).length}`],
              ] as const
            ).map(([tabKey, label, Icon, isNew, countLabel]) => (
              <button
                key={tabKey}
                onClick={() => {
                  setActiveTab(tabKey);
                  if (tabKey === 'exclusive_emotes') {
                    setPreviewEmote('breakdance');
                    handleTestEmote3D('breakdance');
                  } else if (tabKey === 'emotes') {
                    setPreviewEmote('booyah_dance');
                    handleTestEmote3D('booyah_dance');
                  }
                }}
                className={`relative flex flex-col items-center justify-center gap-0.5 rounded-lg py-2 px-0.5 text-[10px] font-bold transition-all cursor-pointer ${
                  activeTab === tabKey
                    ? 'bg-amber-500 text-zinc-950 shadow-md'
                    : 'text-zinc-300 hover:bg-zinc-800'
                }`}
              >
                {isNew && (
                  <span className="absolute -top-1 -right-0.5 rounded-full bg-red-500 px-1 text-[7px] font-black text-white leading-none">
                    NOVO
                  </span>
                )}
                <Icon className="h-3.5 w-3.5" />
                <span className="truncate max-w-[54px] leading-tight">{label}</span>
                <span className={`text-[9px] font-mono-num leading-none ${activeTab === tabKey ? 'text-zinc-900' : 'text-zinc-500'}`}>
                  {countLabel}
                </span>
              </button>
            ))}
          </div>

          {/* Search & Rarity Filter Toolbar */}
          <div className="border-b border-zinc-800/90 bg-zinc-900/60 px-3.5 py-2.5 space-y-2">
            <div className="relative flex items-center">
              <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-zinc-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar item na loja..."
                className="w-full rounded-lg border border-zinc-800 bg-zinc-950 py-1.5 pl-8 pr-7 text-xs text-white placeholder:text-zinc-500 focus:border-amber-500 focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 text-zinc-500 hover:text-white cursor-pointer"
                  aria-label="Limpar busca"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            {isEmoteTab && (
              <div className="flex items-center gap-1">
                {(
                  [
                    ['all', 'Todos'],
                    ['lendario', 'Lendário'],
                    ['epico', 'Épico'],
                    ['raro', 'Raro'],
                  ] as const
                ).map(([rarKey, rarLabel]) => (
                  <button
                    key={rarKey}
                    type="button"
                    onClick={() => setRarityFilter(rarKey)}
                    className={`rounded-md px-2 py-0.5 text-[10px] font-bold transition-colors cursor-pointer ${
                      rarityFilter === rarKey
                        ? 'bg-amber-500 text-zinc-950'
                        : 'bg-zinc-900 text-zinc-400 hover:text-white border border-zinc-800'
                    }`}
                  >
                    {rarLabel}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Catalog Item Cards */}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-2">
            {/* Exclusive Emotes with Gold Tab */}
            {activeTab === 'exclusive_emotes' && (
              <div className="space-y-2">
                <div className="rounded-xl border border-amber-500/40 bg-gradient-to-r from-amber-500/10 to-orange-500/10 p-2.5">
                  <div className="flex items-center justify-between text-xs font-black text-amber-300">
                    <span className="flex items-center gap-1.5">
                      <Sparkles className="h-4 w-4 text-amber-400" />
                      EMOTES EXCLUSIVOS DE OURO
                    </span>
                    <span className="font-mono-num text-[10px] text-amber-200">
                      {unlockedExclusiveCount}/{exclusiveEmotesList.length}
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-300 mt-0.5 leading-snug">
                    Teste animações 3D exclusivas ao vivo no seu boneco antes de adquirir com os ouros das partidas!
                  </p>
                </div>

                {filteredExclusiveEmotes.length === 0 ? (
                  <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 text-center text-xs text-zinc-400">
                    Nenhum emote encontrado para esse filtro.
                  </div>
                ) : (
                  filteredExclusiveEmotes.map((em) => {
                  const isPreview = previewEmote === em.id;
                  const itemClaimKey = `emote:${em.id}`;
                  const isItemClaimed = Boolean(claimedMap[itemClaimKey]);
                  const canAfford = userCoins >= (em.priceCoins ?? 0);

                  return (
                    <button
                      key={em.id}
                      onClick={() => {
                        setPreviewEmote(em.id);
                        handleTestEmote3D(em.id);
                      }}
                      className={`w-full flex items-center justify-between gap-3 rounded-xl border p-3 text-left transition-all cursor-pointer ${
                        isPreview
                          ? 'border-amber-400 bg-amber-500/15 shadow-lg shadow-amber-500/10'
                          : em.rarity === 'lendario'
                          ? 'border-amber-500/35 bg-zinc-900/90 hover:border-amber-400'
                          : 'border-zinc-800 bg-zinc-900/80 hover:border-amber-500/50'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-500/20 border border-amber-500/40 text-2xl shrink-0">
                          {em.icon}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-display text-sm font-black text-white truncate">
                              {em.name}
                            </span>
                            <span
                              className={`rounded px-1.5 py-0.2 text-[9px] font-bold uppercase ${
                                em.rarity === 'lendario'
                                  ? 'bg-amber-500/25 text-amber-300'
                                  : 'bg-purple-500/25 text-purple-300'
                              }`}
                            >
                              {em.rarity}
                            </span>
                          </div>
                          <div className="text-[11px] text-zinc-400 truncate mt-0.5">
                            {em.description}
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        {isItemClaimed ? (
                          <span className="inline-flex items-center gap-1 rounded bg-emerald-500/20 border border-emerald-500/40 px-2 py-1 text-[10px] font-black text-emerald-300">
                            <Check className="h-3 w-3" /> ADQUIRIDO
                          </span>
                        ) : (
                          <div className="flex flex-col items-end">
                            <span
                              className={`flex items-center gap-1 font-mono-num text-xs font-black ${
                                canAfford ? 'text-amber-300' : 'text-zinc-500'
                              }`}
                            >
                              <Coins className="h-3.5 w-3.5 text-amber-400" />
                              {em.priceCoins}
                            </span>
                            <span className="text-[9px] font-semibold text-zinc-400">
                              {canAfford ? 'Disponível' : 'Faltam ouros'}
                            </span>
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })
                )}
              </div>
            )}

            {/* Standard Emotes Tab */}
            {activeTab === 'emotes' && (
              <div className="space-y-2">
                {filteredStandardEmotes.map((em) => {
                  const isPreview = previewEmote === em.id;
                  return (
                    <button
                      key={em.id}
                      onClick={() => {
                        setPreviewEmote(em.id);
                        handleTestEmote3D(em.id);
                        markClaimed(`emote:${em.id}`);
                      }}
                      className={`w-full flex items-center justify-between gap-3 rounded-xl border p-3 text-left transition-all cursor-pointer ${
                        isPreview
                          ? 'border-amber-500 bg-amber-500/10'
                          : 'border-zinc-800 bg-zinc-900/80 hover:border-zinc-700'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-800 text-xl shrink-0">
                          {em.icon}
                        </div>
                        <div className="min-w-0">
                          <div className="font-display text-sm font-bold text-white truncate">
                            {em.name}
                          </div>
                          <div className="text-[11px] text-zinc-400 truncate">{em.description}</div>
                        </div>
                      </div>
                      <span className="rounded bg-emerald-500/20 border border-emerald-500/40 px-2 py-1 text-[10px] font-black text-emerald-300 shrink-0">
                        GRÁTIS
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Characters Tab */}
            {activeTab === 'characters' &&
              filteredChars.map((cid) => {
                const c = CHARACTERS[cid];
                const isPreview = previewChar === cid;
                const isEq = selectedChar === cid;
                return (
                  <button
                    key={cid}
                    onClick={() => {
                      setPreviewChar(cid);
                      markClaimed(`char:${cid}`);
                    }}
                    className={`w-full flex items-center gap-3 rounded-xl border p-2.5 text-left transition-all cursor-pointer ${
                      isPreview
                        ? 'border-amber-500 bg-amber-500/10'
                        : 'border-zinc-800 bg-zinc-900/80 hover:border-zinc-700'
                    }`}
                  >
                    <img
                      src={c.portraitUrl}
                      alt={c.name}
                      className="h-12 w-12 rounded-lg object-cover border border-zinc-700 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-sm font-bold text-white truncate">
                          {c.name}
                        </span>
                        <span className="rounded bg-emerald-500/20 border border-emerald-500/40 px-1.5 py-0.5 text-[10px] font-black text-emerald-300">
                          {isEq ? 'EQUIPADO' : '0 MOEDAS'}
                        </span>
                      </div>
                      <div className="text-[11px] text-amber-400 truncate">{c.skillName}</div>
                      <div className="text-[10px] text-zinc-400 truncate">{c.title}</div>
                    </div>
                  </button>
                );
              })}

            {activeTab === 'characters' && previewChar === 'elgato' && (
              <div className="mt-2 rounded-xl border border-amber-500/40 bg-zinc-900/90 p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-display text-xs font-bold uppercase tracking-wider text-amber-400">
                    Roupas do El Gato
                  </span>
                  <span className="rounded bg-emerald-500/20 border border-emerald-500/40 px-1.5 py-0.5 text-[9px] font-black text-emerald-300">
                    TODAS GRÁTIS
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-1.5">
                  {ELGATO_OUTFITS.map((outfit) => {
                    const isActive = previewElGatoOutfit === outfit.id;
                    return (
                      <button
                        key={outfit.id}
                        type="button"
                        onClick={() => {
                          setPreviewElGatoOutfit(outfit.id);
                          saveElGatoOutfit(outfit.id);
                          onSelectElGatoOutfit?.(outfit.id);
                          setToastType('success');
                          setToastMessage(`Roupa "${outfit.name}" equipada no El Gato!`);
                        }}
                        className={`flex items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left transition-all cursor-pointer ${
                          isActive
                            ? 'border-amber-400 bg-amber-500/15'
                            : 'border-zinc-800 bg-zinc-950/75 hover:border-zinc-600'
                        }`}
                      >
                        <span
                          className="h-7 w-7 rounded-md border border-white/25 shrink-0 flex items-center justify-center"
                          style={{
                            background: `linear-gradient(135deg, ${outfit.previewHex} 50%, ${outfit.previewAccentHex} 50%)`,
                          }}
                        >
                          {isActive && <Check className="h-3.5 w-3.5 text-white drop-shadow" />}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-white truncate">
                              {outfit.name}
                            </span>
                            <span
                              className={`rounded px-1.5 py-0.5 text-[9px] font-black shrink-0 ${
                                isActive
                                  ? 'bg-amber-400 text-zinc-950'
                                  : 'bg-zinc-800 text-zinc-300'
                              }`}
                            >
                              {isActive ? 'EQUIPADA' : outfit.badge}
                            </span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Weapons Tab */}
            {activeTab === 'weapons' &&
              filteredWeapons.map((wid) => {
                const w = WEAPONS[wid];
                const isPreview = previewWeapon === wid;
                const isEq = selectedWeapon === wid;
                return (
                  <button
                    key={wid}
                    onClick={() => {
                      setPreviewWeapon(wid);
                      markClaimed(`weapon:${wid}`);
                    }}
                    className={`w-full flex items-center justify-between gap-3 rounded-xl border p-3 text-left transition-all cursor-pointer ${
                      isPreview
                        ? 'border-amber-500 bg-amber-500/10'
                        : 'border-zinc-800 bg-zinc-900/80 hover:border-zinc-700'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-display text-sm font-bold text-white truncate">
                        {w.name}
                      </div>
                      <div className="text-[11px] text-zinc-400">
                        {w.category} · Dano {w.damage} · {w.magSize > 0 ? `${w.magSize} balas` : 'Corpo a Corpo'}
                      </div>
                    </div>
                    <span className="rounded bg-emerald-500/20 border border-emerald-500/40 px-2 py-1 text-[10px] font-black text-emerald-300 shrink-0">
                      {isEq ? 'EQUIPADA' : 'GRÁTIS'}
                    </span>
                  </button>
                );
              })}

            {/* Skins Tab */}
            {activeTab === 'skins' &&
              filteredSkins.map((sid) => {
                const sk = WEAPON_SKINS[sid];
                const isPreview = previewSkin === sid;
                const isEq = selectedSkin === sid;
                return (
                  <button
                    key={sid}
                    onClick={() => {
                      setPreviewSkin(sid);
                      markClaimed(`skin:${sid}`);
                    }}
                    className={`w-full flex items-center justify-between gap-3 rounded-xl border p-3 text-left transition-all cursor-pointer ${
                      isPreview
                        ? 'border-amber-500 bg-amber-500/10'
                        : 'border-zinc-800 bg-zinc-900/80 hover:border-zinc-700'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="h-9 w-9 rounded-lg border border-white/25 shadow-inner shrink-0"
                        style={{ background: sk.swatchGradient }}
                      />
                      <div className="min-w-0">
                        <div className="font-display text-sm font-bold text-white truncate">
                          {sk.name}
                        </div>
                        <div className="text-[11px] text-zinc-400 truncate">{sk.tagline}</div>
                      </div>
                    </div>
                    <span className="rounded bg-emerald-500/20 border border-emerald-500/40 px-2 py-1 text-[10px] font-black text-emerald-300 shrink-0">
                      {isEq ? 'EQUIPADA' : 'GRÁTIS'}
                    </span>
                  </button>
                );
              })}

            {/* Cars & Skins Garage Tab */}
            {activeTab === 'cars' && (
              <div className="space-y-3">
                <div className="rounded-xl border border-sky-500/40 bg-gradient-to-r from-sky-500/10 to-amber-500/10 p-2.5">
                  <div className="flex items-center justify-between text-xs font-black text-sky-300">
                    <span className="flex items-center gap-1.5">
                      <Car className="h-4 w-4 text-sky-400" />
                      GARAGEM JDM &amp; HIPERCARROS
                    </span>
                    <span className="font-mono-num text-[10px] text-amber-200">
                      {CAR_SKINS.length} SKINS
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-300 mt-0.5 leading-snug">
                    Gire em 360° para ver o R34 GT-R fiel com lanternas quádruplas, intercooler, carbono e pinturas!
                  </p>
                </div>

                {/* Car Model Selector Grid */}
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
                    1. Escolha o Carro
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {(Object.keys(CAR_MODELS) as CarModelId[]).map((cid) => {
                      const car = CAR_MODELS[cid];
                      const active = previewCarId === cid;
                      const isEqCar = equippedCar?.carId === cid;
                      return (
                        <button
                          key={cid}
                          type="button"
                          onClick={() => {
                            setPreviewCarId(cid);
                            const eqForThis =
                              equippedCar?.carId === cid
                                ? equippedCar.skinId
                                : car.defaultSkinId;
                            setPreviewCarSkinId(eqForThis);
                          }}
                          className={`rounded-xl border p-2.5 text-left transition-all cursor-pointer ${
                            active
                              ? 'border-amber-400 bg-amber-500/15 shadow-md shadow-amber-500/10'
                              : 'border-zinc-800 bg-zinc-900/80 hover:border-sky-500/50'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-display text-xs font-black text-white truncate">
                              {car.shortName}
                            </span>
                            {isEqCar && (
                              <span className="rounded bg-emerald-500/25 border border-emerald-500/50 px-1 py-0.5 text-[8px] font-black text-emerald-300 shrink-0">
                                ON
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-zinc-400 truncate mt-0.5">
                            {car.engine}
                          </div>
                          <div className="text-[9px] text-amber-300/90 font-bold mt-1">
                            {car.year} · VEL {car.stats.speed}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Car Skins Selector List */}
                <div className="space-y-1.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    2. Pinturas &amp; Skins ({activeCarSpec.shortName})
                  </div>
                  {currentCarSkins.map((sk) => {
                    const isPreview = previewCarSkinId === sk.id;
                    const isOwned =
                      sk.priceCoins === 0 ||
                      Boolean(claimedMap[`car_skin:${sk.id}`]) ||
                      (equippedCar?.carId === previewCarId && equippedCar?.skinId === sk.id);
                    const isEq =
                      equippedCar?.carId === previewCarId && equippedCar?.skinId === sk.id;
                    const canAfford = userCoins >= sk.priceCoins;
                    return (
                      <button
                        key={sk.id}
                        type="button"
                        onClick={() => setPreviewCarSkinId(sk.id)}
                        className={`w-full flex items-center justify-between gap-2.5 rounded-xl border p-2.5 text-left transition-all cursor-pointer ${
                          isPreview
                            ? 'border-amber-400 bg-amber-500/15'
                            : 'border-zinc-800 bg-zinc-900/80 hover:border-zinc-600'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className="h-9 w-9 rounded-lg border border-white/25 shrink-0 shadow-inner"
                            style={{ background: sk.swatchGradient }}
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-display text-xs font-black text-white truncate">
                                {sk.name}
                              </span>
                              <span
                                className={`rounded px-1 py-0.5 text-[8px] font-bold uppercase shrink-0 ${
                                  sk.rarity === 'lendario'
                                    ? 'bg-amber-500/25 text-amber-300'
                                    : sk.rarity === 'epico'
                                    ? 'bg-purple-500/25 text-purple-300'
                                    : 'bg-sky-500/25 text-sky-300'
                                }`}
                              >
                                {sk.rarity}
                              </span>
                            </div>
                            <div className="text-[10px] text-zinc-400 truncate mt-0.5">
                              {sk.tagline}
                            </div>
                          </div>
                        </div>
                        <div className="shrink-0 text-right">
                          {isEq ? (
                            <span className="rounded bg-emerald-500/25 border border-emerald-500/40 px-1.5 py-0.5 text-[9px] font-black text-emerald-300">
                              EQUIPADO
                            </span>
                          ) : isOwned ? (
                            <span className="rounded bg-sky-500/20 border border-sky-500/40 px-1.5 py-0.5 text-[9px] font-black text-sky-300">
                              {sk.priceCoins === 0 ? 'GRÁTIS' : 'LIBERADO'}
                            </span>
                          ) : (
                            <span
                              className={`inline-flex items-center gap-1 font-mono-num text-[11px] font-black ${
                                canAfford ? 'text-amber-300' : 'text-zinc-500'
                              }`}
                            >
                              <Coins className="h-3 w-3 text-amber-400" />
                              {sk.priceCoins}
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Gloo Walls Tab */}
            {activeTab === 'gloo' &&
              filteredGlooSkins.map((gid) => {
                const gs = GLOO_SKINS[gid];
                const isPreview = previewGloo === gid;
                const isEq = selectedGlooSkin === gid;
                return (
                  <button
                    key={gid}
                    onClick={() => {
                      setPreviewGloo(gid);
                      markClaimed(`gloo:${gid}`);
                    }}
                    className={`w-full flex items-center justify-between gap-3 rounded-xl border p-3 text-left transition-all cursor-pointer ${
                      isPreview
                        ? 'border-amber-500 bg-amber-500/10'
                        : 'border-zinc-800 bg-zinc-900/80 hover:border-zinc-700'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="h-9 w-9 rounded-lg border border-white/25 shrink-0"
                        style={{ backgroundColor: gs.previewHex }}
                      />
                      <div className="min-w-0">
                        <div className="font-display text-sm font-bold text-white truncate">
                          {gs.name}
                        </div>
                        <div className="text-[11px] text-zinc-400">Skin tática para Parede de Gel</div>
                      </div>
                    </div>
                    <span className="rounded bg-emerald-500/20 border border-emerald-500/40 px-2 py-1 text-[10px] font-black text-emerald-300 shrink-0">
                      {isEq ? 'EQUIPADA' : 'GRÁTIS'}
                    </span>
                  </button>
                );
              })}
          </div>

          {/* Action Footer */}
          <div className="border-t border-zinc-800 bg-zinc-900 p-4 flex items-center justify-between gap-3">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                Valor na Loja
              </div>
              <div className="flex items-center gap-1.5 font-display text-base font-black text-amber-300">
                {isPaidItem ? (
                  isClaimed ? (
                    <span className="text-emerald-400 flex items-center gap-1">
                      <Check className="h-4 w-4" /> JÁ ADQUIRIDO
                    </span>
                  ) : (
                    <span className="flex items-center gap-1">
                      <Coins className="h-4 w-4 text-amber-400" />
                      {itemCost} OUROS
                    </span>
                  )
                ) : (
                  <span className="text-emerald-400 flex items-center gap-1">
                    <Sparkles className="h-4 w-4" />
                    GRÁTIS (0 Moedas)
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2">
              {isEmoteTab && (
                <button
                  type="button"
                  onClick={() => handleTestEmote3D()}
                  className="flex items-center gap-1 rounded-xl border border-zinc-700 bg-zinc-800 px-3 py-2.5 text-xs font-bold text-zinc-200 hover:border-amber-400 hover:text-white active:scale-95 transition-all cursor-pointer"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  <span>TESTAR 3D</span>
                </button>
              )}

              <button
                onClick={handlePrimaryAction}
                className={`flex items-center gap-2 rounded-xl px-5 py-3 font-display text-sm font-black tracking-wide transition-all active:scale-95 cursor-pointer shadow-lg ${
                  isEquipped
                    ? 'border border-emerald-500/60 bg-emerald-500/20 text-emerald-300'
                    : isPaidItem && !isClaimed
                    ? userCoins >= itemCost
                      ? 'bg-gradient-to-r from-amber-400 to-orange-500 text-zinc-950 hover:brightness-110 shadow-amber-500/20'
                      : 'border border-red-500/50 bg-red-950/40 text-red-300 hover:bg-red-900/50'
                    : 'bg-gradient-to-r from-amber-400 to-orange-500 text-zinc-950 hover:brightness-110'
                }`}
              >
                {isEquipped ? (
                  <>
                    <Check className="h-4 w-4" />
                    EQUIPADO
                  </>
                ) : isPaidItem && !isClaimed ? (
                  userCoins >= itemCost ? (
                    <>
                      <Coins className="h-4 w-4" />
                      ADQUIRIR POR {itemCost} OUROS
                    </>
                  ) : (
                    <>
                      <Flame className="h-4 w-4" />
                      FALTAM {itemCost - userCoins} OUROS
                    </>
                  )
                ) : isEmoteTab ? (
                  <>
                    <Smile className="h-4 w-4" />
                    USAR EMOTE AGORA [T]
                  </>
                ) : activeTab === 'cars' ? (
                  'EQUIPAR CARRO'
                ) : isClaimed ? (
                  'EQUIPAR NO LOBBY'
                ) : (
                  'RESGATAR GRÁTIS & EQUIPAR'
                )}
              </button>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};
