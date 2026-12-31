import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { FootstepSurface, gameAudio } from './audio';
import { CutsceneDirector, CutsceneState } from './cutscene';
import {
  BERMUDA2_ISLAND_RADIUS,
  BOT_NAMES,
  CHARACTERS,
  EMOTES,
  GLADIATOR_ARENAS,
  ISLAND_RADIUS,
  LAGUNA_ISLAND_RADIUS,
  SAFE_ZONE_PHASES,
  WEAPONS,
} from './constants';
import {
  bermuda2GridHeightAt,
  bermuda2GroundHeightAt,
  buildBermuda2World,
  isBermuda2Loaded,
  preloadBermuda2World,
  resolveBermuda2WallCollisions,
} from './bermuda2World';
import {
  animateCharacterRig,
  animateNineTails,
  attachSantaHatToRig,
  CharacterRig,
  createAirdropModel,
  createBarrelModel,
  createBirthdayCakeModel,
  createC4Model,
  createCharacterModel,
  createGlooWallModel,
  createJetPlaneModel,
  createMotorcycleModel,
  createNineTailsModel,
  createPlaneCabinModel,
  createPlaneModel,
  createSupercarModel,
  createWeaponModel,
  createLootChestModel,
  LootChestModelData,
  NineTailsRig,
  updateGearVisuals,
} from './models';
import { CAR_MODELS, loadEquippedCar } from './carCatalog';
import { createCustomCarModel } from './carModels';
import { OnlineMatchBridge } from './network';
import { createSeededRandom } from './rng';
import {
  applyChristmasThemeToWorld,
  ChristmasOrnamentRef,
  createChristmasTreeProp,
  createSnowmanProp,
} from './christmasMapDecorator';
import {
  createContactShadowTexture,
  createGlooHexTexture,
} from './textures';
import {
  BUILD_COST,
  BuildMaterial,
  BuildPieceType,
  FortniteBuildSystem,
} from './fortniteBuildSystem';
import { buildLagunaWorld, lagunaGroundHeightAt } from './lagunaWorld';
import {
  buildMetropoleWorld,
  buildRuinaWorld,
  buildSandboxWorld,
  METROPOLE_RADIUS,
  metropoleGroundHeightAt,
  RUINA_RADIUS,
  ruinaGroundHeightAt,
  SANDBOX_RADIUS,
  sandboxGroundHeightAt,
} from './destructionWorld';
import {
  BotDifficulty,
  CarModelId,
  CharacterId,
  EmoteId,
  EquippedCarConfig,
  EquippedWeapon,
  FloatingDamage,
  GameSettings,
  GladiatorArenaId,
  GlooSkinId,
  HudSnapshot,
  HudSoundIndicator,
  KillBannerEvent,
  KillFeedEntry,
  LootPromptInfo,
  MapId,
  MatchMode,
  MatchPhase,
  MatchResult,
  MinimapBlip,
  OnboardingStep,
  OnlineRoomPlayer,
  RemotePlayerState,
  SquadMemberHud,
  SyncedBotState,
  SyncedBuildPiece,
  SyncedSandboxBarrelItem,
  SyncedSandboxBuilding,
  SyncedSandboxRamp,
  SyncedSandboxVehicle,
  SyncedVehicleState,
  TeamSize,
  VendingShopItem,
  WeaponId,
  WeaponSkinId,
} from './types';
import { InteractiveGrassField } from './grassSystem';
import { FovVisibilityCuller, type FovCullingOptions } from './fovCullingSystem';
import { isJ2PrimeBuild } from './j2Prime';
import { PhysicsVfxSystem } from './physicsVfx';
import { updateAllSkinShaderUniforms } from './skinShaders';
import {
  clearWaterRipples,
  emitWaterRipple,
  sampleWaterWaveHeight,
  updateWaterMeshUniforms,
} from './waterShader';
import {
  buildGladiadoresWorld,
  buildIslandWorld,
  buildTreinamentoWorld,
  gladiadoresGroundHeightAt,
  groundHeightAt,
  LootEntity,
  sampleRampAndDeckHeight,
  treinamentoGroundHeightAt,
  VehicleEntity,
  VendingMachineEntity,
  WorldData,
} from './world';

// Pre-allocated math helpers (Zero GC in render loop)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();
const _projVec = new THREE.Vector3();
const _crossOrigin = new THREE.Vector3();
const _aimTarget = new THREE.Vector3();

// 4-seat Jeep interior offsets in vehicle local space (+Z = forward, +X = left)
const JEEP_SEAT_OFFSETS: ReadonlyArray<{ x: number; y: number; z: number }> = [
  { x: 0.46, y: 0.42, z: 0.16 }, // 0: Motorista (Frente Esq)
  { x: -0.46, y: 0.42, z: 0.16 }, // 1: Passageiro (Frente Dir)
  { x: 0.46, y: 0.42, z: -0.78 }, // 2: Passageiro (Traseiro Esq)
  { x: -0.46, y: 0.42, z: -0.78 }, // 3: Passageiro (Traseiro Dir)
];

const MOTO_SEAT_OFFSETS: ReadonlyArray<{ x: number; y: number; z: number }> = [
  { x: 0, y: 0.46, z: -0.22 }, // 0: Piloto
  { x: 0, y: 0.56, z: -0.68 }, // 1: Garupa
];

function getVehicleSeatWorldPos(v: VehicleEntity, seatIndex: number): { x: number; y: number; z: number } {
  if (v.kind === 'surfboard') {
    return { x: v.x, y: v.y + 0.14, z: v.z };
  }
  if (v.kind === 'plane') {
    const offZ = seatIndex === 0 ? 1.6 : 0.4;
    const cosY = Math.cos(v.yaw);
    const sinY = Math.sin(v.yaw);
    return {
      x: v.x + offZ * sinY,
      y: v.y + 1.55,
      z: v.z + offZ * cosY,
    };
  }
  if (v.kind === 'motorcycle') {
    const off = MOTO_SEAT_OFFSETS[Math.max(0, Math.min(1, seatIndex))];
    const p = v.wheeliePitch ?? 0;
    const pivotY = 0.42;
    const pivotZ = -0.88;
    const ry = off.y - pivotY;
    const rz = off.z - pivotZ;
    const cosP = Math.cos(p);
    const sinP = Math.sin(p);
    const localY = pivotY + ry * cosP + rz * sinP;
    const localZ = pivotZ - ry * sinP + rz * cosP;
    const cosY = Math.cos(v.yaw);
    const sinY = Math.sin(v.yaw);
    return {
      x: v.x + off.x * cosY + localZ * sinY,
      y: v.y + localY,
      z: v.z - off.x * sinY + localZ * cosY,
    };
  }
  const off = JEEP_SEAT_OFFSETS[Math.max(0, Math.min(3, seatIndex))];
  const isSupercar = v.kind === 'supercar';
  const seatX = isSupercar ? -off.x * 0.78 : off.x;
  const seatY = isSupercar ? 0.24 : off.y;
  const seatZ = isSupercar ? (seatIndex < 2 ? -0.14 : -0.78) : off.z;
  const cosY = Math.cos(v.yaw);
  const sinY = Math.sin(v.yaw);
  return {
    x: v.x + seatX * cosY + seatZ * sinY,
    y: v.y + seatY,
    z: v.z - seatX * sinY + seatZ * cosY,
  };
}

interface BotActor {
  id: string;
  name: string;
  characterId: CharacterId;
  rig: CharacterRig;
  hitboxMesh: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  vy: number;
  yaw: number;
  hp: number;
  maxHp: number;
  vestLv: number;
  helmetLv: number;
  weaponId: WeaponId;
  alive: boolean;
  fireCooldown: number;
  aiTimer: number;
  targetX: number;
  targetZ: number;
  strafeDir: number;
  recoil: number;
  muzzleTimer: number;
  isParachuting: boolean;
  glooCount: number;
  glooCooldown: number;
  burstShotsLeft: number;
  burstPauseTimer: number;
  reactionTimer: number;
  hadTarget: boolean;
  aiState: 'patrol' | 'combat' | 'rush' | 'heal_cover' | 'flank';
  healTimer: number;
  jumpTimer: number;
  isCrouching: boolean;
  coverTargetX?: number;
  coverTargetZ?: number;
  inPlane: boolean;
  planeJumpProgress: number;
  planeSeatX: number;
  planeSeatZ: number;
  planeSeatYaw: number;
  showInCabin: boolean;
  cabinSeated: boolean;
  targetLandingX: number;
  targetLandingZ: number;
  teamId: number;
  isAlly: boolean;
  kills: number;
  nameSprite?: THREE.Sprite;
  isTrainingDummy?: boolean;
  respawnTimer?: number;
  spawnX?: number;
  spawnZ?: number;
  netTargetX?: number;
  netTargetY?: number;
  netTargetZ?: number;
  netTargetYaw?: number;
  netIsAiming?: boolean;
  stepTimer?: number;
  isDowned?: boolean;
  downedHp?: number;
  deathAnimTimer?: number;
  deathKind?: 'body' | 'headshot' | 'explosion';
  blastAnimTimer?: number;
  blastDuration?: number;
  blastVx?: number;
  blastVy?: number;
  blastVz?: number;
  blastImpactDone?: boolean;
}

interface RemotePlayerActor {
  uid: string;
  name: string;
  characterId: CharacterId;
  rig: CharacterRig;
  hitboxMesh: THREE.Mesh;
  nameSprite: THREE.Sprite;
  weaponId: WeaponId;
  skinId: WeaponSkinId;
  x: number;
  y: number;
  z: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  yaw: number;
  targetYaw: number;
  phase: MatchPhase;
  crouching: boolean;
  prone: boolean;
  downed: boolean;
  aiming: boolean;
  speed: number;
  alive: boolean;
  hp: number;
  maxHp: number;
  isAlly: boolean;
  recoil: number;
  muzzleTimer: number;
  emoteId: EmoteId | null;
  emoteTime: number;
  vestLv: number;
  helmetLv: number;
  backpackLv: number;
  vehicleId: string | null;
  seatIndex: number | null;
  cabinX: number;
  cabinY: number;
  cabinZ: number;
  stepTimer?: number;
  deathAnimTimer?: number;
  deathKind?: 'body' | 'headshot' | 'explosion';
}

interface LobbyPartyActor {
  uid: string;
  name: string;
  characterId: CharacterId;
  weaponId: WeaponId;
  skinId: WeaponSkinId;
  isLocal: boolean;
  isHost: boolean;
  rig: CharacterRig;
  nameSprite: THREE.Sprite;
  haloRing: THREE.Mesh;
  haloMat: THREE.MeshBasicMaterial;
  phaseOffset: number;
  emoteId: EmoteId | null;
  emoteTimer: number;
  emoteElapsed: number;
}

function createNameplateSprite(label: string, isAlly = false): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 56;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = isAlly ? 'rgba(6, 78, 59, 0.82)' : 'rgba(9, 9, 11, 0.78)';
  ctx.beginPath();
  ctx.roundRect(12, 8, 232, 38, 8);
  ctx.fill();
  ctx.strokeStyle = isAlly ? 'rgba(16, 185, 129, 0.95)' : 'rgba(245, 158, 11, 0.85)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.font = 'bold 22px sans-serif';
  ctx.fillStyle = isAlly ? '#d1fae5' : '#fef3c7';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label.slice(0, 16), 128, 27);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.0, 0.44, 1);
  sprite.position.set(0, 2.35, 0);
  return sprite;
}

function createInviteSlotSprite(label: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
  ctx.beginPath();
  ctx.roundRect(14, 10, 228, 44, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.9)';
  ctx.lineWidth = 2.5;
  ctx.setLineDash([7, 5]);
  ctx.stroke();

  ctx.font = 'bold 21px sans-serif';
  ctx.fillStyle = '#7dd3fc';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 128, 32);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.65, 0.42, 1);
  return sprite;
}

interface TracerFX {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
}

interface ExplosionFX {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
}

interface ActiveGlooWall {
  id: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  hp: number;
  mesh: THREE.Group;
  colliderMesh: THREE.Mesh;
}

interface ActiveGrenade {
  mesh: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  fuse: number;
  ownerIsPlayer: boolean;
}

interface ActiveC4 {
  mesh: THREE.Group;
  ledMat: THREE.MeshBasicMaterial;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  stuck: boolean;
  blinkPhase: number;
  detonateTimer: number; // -1 when armed waiting for remote detonator, >=0 countdown to boom
  stuckPartId?: string;
  stuckTowerPillarId?: string;
  stuckOnTower?: boolean;
}

interface ActiveAirdrop {
  id: string;
  x: number;
  y: number;
  z: number;
  landed: boolean;
  looted: boolean;
  mesh: THREE.Group;
}

export interface ActiveLootChest {
  id: string;
  x: number;
  y: number;
  z: number;
  data: LootChestModelData;
  opened: boolean;
  openProgress: number;
  source: 'kill' | 'world';
  victimName?: string;
  isLegendary: boolean;
  rewards: {
    gold: number;
    medkits: number;
    gloo: number;
    ammo: number;
    weaponName?: string;
  };
}

export interface EngineCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onFloatingDamage: (dmg: FloatingDamage) => void;
  onKillBanner?: (ev: KillBannerEvent) => void;
  onMatchEnd: (result: MatchResult) => void;
  onCutsceneUpdate?: (state: CutsceneState) => void;
  onContextLostChange?: (lost: boolean) => void;
  onOnboardingJumpComplete?: () => void;
}

export class FirestormEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private renderer: THREE.WebGLRenderer;
  private isSoftwareGl: boolean;
  private isLowEndDevice: boolean;
  private maxAnisotropy: number;
  private currentBasePixelRatio = 1;
  private adaptiveRatioScale = 1;
  private fpsSampleTimer = 0;
  private fpsSampleFrames = 0;
  private contextLost = false;
  private contextLostTimerId: number | null = null;

  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private clock = new THREE.Clock();
  private frameId = 0;
  private frameCounter = 0;
  private disposed = false;
  private paused = false;

  // Textures & Materials cached
  private glooTex: THREE.CanvasTexture;
  private contactShadowTex: THREE.CanvasTexture;
  private envTexture: THREE.Texture | null = null;

  // Mode
  private mode: 'splash' | 'onboarding' | 'lobby' | 'match' | 'cutscene' = 'splash';
  private cutsceneDirector: CutsceneDirector | null = null;
  private settings: GameSettings = {
    sensitivity: 1.0,
    autoLoot: true,
    soundEnabled: true,
    showTouchControls: false,
    aimMode: 'padrao',
  };

  // Account-Creation 3D Onboarding & Plane Jump State
  private onboardingGroup = new THREE.Group();
  private onboardingBuilt = false;
  private onboardingStep: OnboardingStep = 'name';
  private onboardingElapsed = 0;
  private onboardingStepElapsed = 0;
  private onboardingPortraitGroup = new THREE.Group();
  private onboardingPortraitRig: CharacterRig | null = null;
  private onboardingPortraitPosX = -1.25;
  private onboardingPortraitYaw = 0.24;
  private onboardingJumpGroup = new THREE.Group();
  private onboardingJumpPlane: { group: THREE.Group; propellers: THREE.Object3D[] } | null = null;
  private onboardingHeroRig: CharacterRig | null = null;
  private onboardingSquadJumpers: Array<{
    rig: CharacterRig;
    offsetX: number;
    offsetY: number;
    offsetZ: number;
    phase: number;
  }> = [];
  private onboardingClouds: Array<{ mesh: THREE.Mesh; baseX: number; baseY: number; speed: number }> = [];
  private onboardingJumpDoneNotified = false;

  // Splash showcase state (Christmas Interactive Snow + Classic Bermuda Skydiving)
  private splashGroup = new THREE.Group();
  private classicSplashGroup = new THREE.Group();
  private christmasSplashGroup = new THREE.Group();
  private splashTheme: 'christmas' | 'classic' = 'christmas';
  private splashBuilt = false;
  private splashJumpers: Array<{
    rig: CharacterRig;
    baseX: number;
    baseY: number;
    baseZ: number;
    speedY: number;
    swayPhase: number;
    isSkydiver: boolean;
  }> = [];
  private splashPlane: { group: THREE.Group; propellers: THREE.Object3D[] } | null = null;
  private splashClouds: Array<{ mesh: THREE.Mesh; baseX: number; speedZ: number }> = [];

  // Interactive Christmas Snow Splash state
  private xmasOrbitYaw = 0.08;
  private xmasOrbitPitch = 0.08;
  private xmasDragging = false;
  private xmasMovedPx = 0;
  private xmasDownX = 0;
  private xmasDownY = 0;
  private xmasLastX = 0;
  private xmasLastY = 0;
  private xmasGroundMesh: THREE.Mesh | null = null;
  private xmasTreeGroup: THREE.Group | null = null;
  private xmasTreeSparkleTimer = 0;
  private xmasPartyTimer = 0;
  private xmasOrnaments: Array<{ mesh: THREE.Mesh; baseHex: number; phase: number }> = [];
  private xmasGiftMeshes: THREE.Object3D[] = [];
  private xmasCharacters: Array<{
    rig: CharacterRig;
    id: CharacterId;
    basePos: THREE.Vector3;
    baseYaw: number;
    cheerTimer: number;
    phase: number;
  }> = [];
  private xmasSnowParticles: THREE.Points | null = null;
  private xmasSnowVel: Float32Array | null = null;
  private xmasBonfireEmbers: Array<{ mesh: THREE.Mesh; baseX: number; baseZ: number; speedY: number; phase: number }> = [];
  private xmasSnowballs: Array<{ mesh: THREE.Mesh; vel: THREE.Vector3; life: number }> = [];
  private xmasSnowBursts: Array<{ mesh: THREE.Mesh; vel: THREE.Vector3; life: number }> = [];

  // Lobby showcase state
  private lobbyGroup = new THREE.Group();
  private lobbyActors: LobbyPartyActor[] = [];
  private lobbySlotPads: THREE.Object3D[] = [];
  private lobbyPartyMembers: OnlineRoomPlayer[] = [];
  private lobbyTeamSize: TeamSize = 'solo';
  private lobbyLocalUid: string | null = null;
  private lobbyHostUid: string | null = null;
  private lobbyEmbers: Array<{ mesh: THREE.Mesh; baseX: number; baseZ: number; speedY: number; phase: number }> = [];
  private lobbyXmasOrnaments: ChristmasOrnamentRef[] = [];
  private lobbySnowParticles: THREE.Points | null = null;
  private lobbySnowVel: Float32Array | null = null;
  private lobbyCharacterId: CharacterId = 'kael';
  private lobbyWeaponId: WeaponId = 'm4a1';
  private lobbySkinId: WeaponSkinId = 'default';
  private glooSkinId: GlooSkinId = 'default';
  private equippedCar: EquippedCarConfig = loadEquippedCar();
  private lobbyOrbitYaw = 0.08;
  private lobbyDragging = false;
  private lobbyLastX = 0;
  private activeEmoteId: EmoteId | null = null;
  private activeEmoteTimer = 0;
  private activeEmoteElapsed = 0;
  private confettiGeo = new THREE.PlaneGeometry(0.11, 0.055);
  private emoteStarGeo = new THREE.OctahedronGeometry(0.075, 0);
  private emoteRingGeo = new THREE.RingGeometry(0.45, 0.62, 24);
  private emoteParticles: Array<{
    mesh: THREE.Mesh;
    parent: THREE.Object3D;
    vx: number;
    vy: number;
    vz: number;
    rx: number;
    ry: number;
    rz: number;
    gravity: number;
    life: number;
    maxLife: number;
    kind: 'confetti' | 'star' | 'ring';
    orbitAngle?: number;
    orbitRadius?: number;
    baseX?: number;
    baseZ?: number;
  }> = [];

  // Match World & Entities
  private matchGroup = new THREE.Group();
  private world: WorldData | null = null;
  private sunLight: THREE.DirectionalLight | null = null;
  private matchHemiLight: THREE.HemisphereLight | null = null;
  private safeZoneMesh: THREE.Mesh | null = null;
  private planeModel: { group: THREE.Group; propellers: THREE.Object3D[] } | null = null;
  private bots: BotActor[] = [];
  private remotePlayers = new Map<string, RemotePlayerActor>();
  private onlineBridge: OnlineMatchBridge | null = null;
  private unsubOnline: (() => void) | null = null;
  private botHostUid: string | null = null;
  private netStateTimer = 0;
  private botSyncTimer = 0;
  private vehSyncTimer = 0;
  private localPlayerName = 'Sobrevivente';
  private glooWalls: ActiveGlooWall[] = [];
  private grenades: ActiveGrenade[] = [];
  private c4Charges: ActiveC4[] = [];
  private airdrops: ActiveAirdrop[] = [];
  private tracers: TracerFX[] = [];
  private explosions: ExplosionFX[] = [];
  private rainParticles: THREE.Points | null = null;
  private rainPositions: Float32Array | null = null;
  private matchXmasOrnaments: ChristmasOrnamentRef[] = [];
  private puddlesGroup: THREE.Group | null = null;
  private lootChests: ActiveLootChest[] = [];
  private lastChestRewardBanner: { id: string; title: string; rewards: string[] } | null = null;
  private chestRewardBannerTimer = 0;

  // Match Player State
  private mapId: MapId = 'bermuda2';
  private matchRng: () => number = Math.random;
  private isStreetView = false;
  private isRidingCollapse = false;
  private buildSystem: FortniteBuildSystem | null = null;
  private buildSeq = 0;
  private buildModeActive = false;
  private buildPiece: BuildPieceType = 'wall';
  private buildMaterial: BuildMaterial = 'wood';
  private buildMats: Record<BuildMaterial, number> = { wood: 400, iron: 250, steel: 150 };
  private gold = 500;
  private phase: MatchPhase = 'plane';
  private difficulty: BotDifficulty = 'veterano';
  private matchMode: MatchMode = 'classic';
  private teamSize: TeamSize = 'solo';
  private gladiatorArenaId: GladiatorArenaId = 'coliseu';
  private totalCombatants = 61;
  private initialEnemyCount = 60;
  private isTouchSprinting = false;
  private abandoned = false;
  private gladRound = 1;
  private gladMaxRounds = 5;
  private gladPlayerWins = 0;
  private gladEnemyWins = 0;
  private gladRoundCountdown = 0;
  private gladRoundBanner: string | null = null;
  private gladRoundBannerTimer = 0;
  private gladResetTimer = 0;
  private trainingLastDamage = 0;
  private trainingDamageWindow: Array<{ t: number; dmg: number }> = [];
  private trainingTotalHits = 0;
  private playerRig: CharacterRig | null = null;
  private playerShadow: THREE.Mesh | null = null;
  private playerX = 0;
  private playerY = 60;
  private playerZ = 0;
  private playerVy = 0;
  private playerSpeed = 0;
  private playerYaw = 0;
  private camYaw = 0;
  private camPitch = 0.22;
  private camShoulderCurrent = 0.88;
  private sniperBreathPhase = 0;
  private aimAssistTargetId: string | null = null;
  private aimOnTarget = false;
  private capaPullUpStrength = 0;
  private capaPullUpTimer = 0;
  private capaHeadLockTimer = 0;
  private wasAimEngaging = false;
  private aimSnapPulseTimer = 0;
  private aimSnappedTargetId: string | null = null;
  private sprayShotCount = 0;
  private sprayResetTimer = 0;
  private isGrounded = false;
  private isCrouching = false;
  private isProne = false;
  private isAiming = false;
  private isRampSliding = false;
  private rampSlideSpeed = 0;
  private rampSlideVx = 0;
  private rampSlideVz = 0;
  private rampLaunchAirborne = false;
  private wasOnAnyRamp = false;
  private lastRampHeight = 0;
  private lastRampLength = 0;
  private lastRampYaw = 0;
  private lastRampSlippery = false;
  private lastRampFrac = 0;
  private rampSlideVfxTimer = 0;
  private rampVisualTilt = 0;
  private hp = 200;
  private maxHp = 200;
  private ep = 50;
  private maxEp = 200;
  private vestLv = 0;
  private vestDur = 0;
  private helmetLv = 0;
  private helmetDur = 0;
  private backpackLv = 0;
  private medkits = 1;
  private glooWallsCount = 2;
  private grenadesCount = 1;
  private c4Count = 4;
  private tremorIntensity = 0;
  private tremorTimer = 0;
  private collapseBanner: string | null = null;
  private collapseBannerTimer = 0;
  private weapons: [EquippedWeapon | null, EquippedWeapon | null, EquippedWeapon] = [
    null,
    null,
    { id: 'katana', ammoInMag: 0, reserveAmmo: 0 },
  ];
  private activeSlot: 0 | 1 | 2 = 2;
  private fireCooldown = 0;
  private isReloading = false;
  private reloadTimer = 0;
  private reloadTotal = 1.5;
  private isHealing = false;
  private healTimer = 0;
  private recoilAmount = 0;
  private muzzleTimer = 0;
  private footstepTimer = 0;
  private lastEmptyMagSfx = 0;
  private activeVehicle: VehicleEntity | null = null;
  private activeVehicleSeatIndex: number | null = null;
  private vehicleToast: string | null = null;
  private vehicleToastTimer = 0;
  private skillActive = false;
  private skillTimer = 0;
  private skillCooldownLeft = 0;

  // Match Telemetry
  private kills = 0;
  private headshots = 0;
  private killStreak = 0;
  private firstBloodClaimed = false;
  private lastKillTime = -999;
  private lastCapaBannerTime = -999;
  private damageDealt = 0;
  private shotsFired = 0;
  private shotsHit = 0;
  private matchDuration = 0;
  private damageFlash = 0;
  private hitMarkerState = { active: false, isHeadshot: false, isKill: false, key: 0, timer: 0 };
  private killFeed: KillFeedEntry[] = [];
  private minimapBlips: MinimapBlip[] = [];
  private soundIndicators: Array<{
    id: string;
    type: 'footstep' | 'gunshot' | 'explosion';
    worldX: number;
    worldZ: number;
    age: number;
    maxAge: number;
    intensity: number;
    isAlly?: boolean;
  }> = [];
  private killerName: string | null = null;

  // Plane trajectory & 25s boarding state
  private planeStart = new THREE.Vector3(-140, 82, -110);
  private planeEnd = new THREE.Vector3(140, 82, 110);
  private planeProgress = 0;
  private planeYaw = 0;
  private planeCountdown = 25;
  private planeCountdownTick = 25;
  private planeDoorsOpenedSoundPlayed = false;
  private planeExteriorView = false;
  private planeCabinGroup: THREE.Group | null = null;
  private planeCabinDoor: THREE.Object3D | null = null;
  private planeCabinStatusMat: THREE.MeshStandardMaterial | null = null;
  private planeCakeMesh: THREE.Group | null = null;
  private cabinLocalX = 0;
  private cabinLocalZ = -5.5;
  private cabinLocalY = 0;
  private cabinLocalVy = 0;
  private cabinPlayerYaw = 0;
  private playerCakesAvailable = 1;
  private playerCakesOpened = 0;
  private bonusCakeDropped = false;
  private cakeGoldBonus = 0;
  private cabinBotCakeTimer = 3.5;
  private planeCakeNotifications: Array<{ id: string; playerName: string; rewardText: string }> = [];
  private lastCakeRewardBanner: { id: string; rewards: string[]; timer: number } | null = null;
  private busHornTimer = 2.0;

  // Downed ("Deitar"), 2 Chances, Squad Help, & Lojinha ("Novo Futuro") state
  private isDowned = false;
  private downedHp = 100;
  private downedMaxHp = 100;
  private reviveProgress = 0;
  private squadHelpRequested = false;
  private squadHelpStatus: string | null = null;
  private chancesLeft = 2;
  private maxChances = 2;
  private novoFuturoCount = 0;
  private isVendingOpen = false;
  private isElevatorMenuOpen = false;
  private lastNearbyDoorLabel: string | null = null;
  private lastNearbyElevatorLabel: string | null = null;

  // Finisher ("Finalizar") execution & white pulse state
  private finisherTimer = 0;
  private finisherDuration = 1.45;
  private finisherTargetBotId: string | null = null;
  private finisherWeaponId: WeaponId | null = null;
  private finisherTargetName: string | null = null;
  private finisherPulse = 0;
  private finisherImpactDone = false;
  private finisherStageMask = 0;
  private finisherCamSnap = false;
  private finisherInWater = false;

  // Jetpack, Swimming, Ramps, Kurama Cutscene, & Anime Cutscene Skills
  private jetpackEquippedFromShop = false;
  private hasJetpack = false;
  private jetpackFuel = 100;
  private jetpackActive = false;
  private touchJetpackDown = false;
  private jetpackSfxTimer = 0;
  private isSwimming = false;
  private swimSplashTimer = 0;
  private wheelieSmokeTimer = 0;
  private vehicleWasOnRamp = new WeakMap<VehicleEntity, boolean>();
  private kuramaRig: NineTailsRig | null = null;
  private kuramaPhase: 'none' | 'cutscene' | 'attack' | 'done' = 'none';
  private kuramaTimer = 0;
  private planeSmoking = false;
  private planeSmokeTimer = 0;
  private smokeParticles: Array<{ mesh: THREE.Mesh; vx: number; vy: number; vz: number; life: number; maxLife: number }> = [];
  private shockwaveRings: Array<{ mesh: THREE.Mesh; life: number; maxLife: number; maxScale: number }> = [];
  private dustHazeLevel = 0;
  private baseFogColorHex: number | null = null;
  private baseFogDensity: number | null = null;
  private dustFogColor = new THREE.Color(0xcfc9c0);
  private tmpBaseFogColor = new THREE.Color();
  private sandboxAiJets: Array<{
    group: THREE.Group;
    propellers: THREE.Object3D[];
    exhaustFlames: THREE.Mesh[];
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    targetX: number;
    targetY: number;
    targetZ: number;
    smokeTimer: number;
    life: number;
  }> = [];
  private waterBubbles: Array<{ mesh: THREE.Mesh; vy: number; life: number; maxLife: number }> = [];
  private grassField: InteractiveGrassField | null = null;
  private fovCuller = new FovVisibilityCuller();
  private physicsVfx: PhysicsVfxSystem | null = null;
  private playerDeathAnimTimer = -1;
  private playerDeathKind: 'body' | 'headshot' | 'explosion' = 'body';
  private playerBlastTimer = 0;
  private playerBlastDuration = 1.25;
  private playerBlastVx = 0;
  private playerBlastVy = 0;
  private playerBlastVz = 0;
  private playerBlastImpactDone = false;
  private camShakeAmount = 0;
  private waterRippleTimer = 0;
  private tireDustTimer = 0;
  private playerKnockVx = 0;
  private playerKnockVz = 0;
  private prevPlayerPosX = 0;
  private prevPlayerPosZ = 0;
  private playerVelX = 0;
  private playerVelZ = 0;
  private skillCutsceneTimer = 0;
  private skillCutsceneDuration = 0;
  private skillCutsceneChar: CharacterId | null = null;
  private skillCutsceneApplied = false;
  private skillVfxMeshes: Array<{ mesh: THREE.Object3D; life: number; maxLife: number }> = [];

  // Safe Zone state
  private zonePhaseIdx = 0;
  private zoneTimer = 22;
  private zoneShrinking = false;
  private zoneCurrentX = 0;
  private zoneCurrentZ = 0;
  private zoneCurrentR = 165;
  private zoneStartX = 0;
  private zoneStartZ = 0;
  private zoneStartR = 165;
  private zoneTargetX = 0;
  private zoneTargetZ = 0;
  private zoneTargetR = 108;
  private airdropSpawned1 = false;
  private airdropSpawned2 = false;
  private gasTickTimer = 0;

  // Input state
  private keys: Record<string, boolean> = {};
  private mouseDownLeft = false;
  private mouseDownRight = false;
  private pointerLocked = false;
  private sandboxCursorUnlocked = false;
  private hudPublishTimer = 0;
  private touchMoveX = 0;
  private touchMoveY = 0;
  private touchWheelie = false;
  private touchPlaneClimb = 0;
  private touchPlaneThrottle = 0;

  // Shared tracer geometry & scratch arrays
  private tracerGeo = new THREE.CylinderGeometry(0.03, 0.03, 1, 6);
  private blockersScratch: THREE.Object3D[] = [];
  private hitTargetsScratch: THREE.Object3D[] = [];

  constructor(container: HTMLElement, callbacks: EngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    // Detect software WebGL and weak/ARM32 Android GPUs
    const gpuInfo = (() => {
      const probe = document.createElement('canvas').getContext('webgl2') || document.createElement('canvas').getContext('webgl');
      if (!probe) return { software: true, lowEnd: true };
      const ext = probe.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
      const gpu = String(probe.getParameter(param) || '');
      probe.getExtension('WEBGL_lose_context')?.loseContext();
      const software = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      const weakGpu = /Mali-4|Mali-T7|Mali-T8|Mali-G31|Adreno\s*3|Adreno\s*405|PowerVR\s*SGX|PowerVR\s*GE8/i.test(gpu);
      return { software, lowEnd: software || weakGpu };
    })();
    this.isSoftwareGl = gpuInfo.software;

    const memGb = (navigator as unknown as { deviceMemory?: number }).deviceMemory || 0;
    const cpuCores = navigator.hardwareConcurrency || 0;
    const isAndroid = /Android/i.test(navigator.userAgent || '');
    const uaLow = /SM-G53|SM-J[123]|Redmi Go|Moto E|Android\s*[567]\./i.test(navigator.userAgent || '');
    this.isLowEndDevice =
      gpuInfo.lowEnd ||
      uaLow ||
      (isAndroid && ((memGb > 0 && memGb <= 3) || (cpuCores > 0 && cpuCores <= 4)));

    const mobileTouchHint =
      typeof window !== 'undefined' &&
      ((window.matchMedia?.('(pointer: coarse)').matches ?? false) ||
        (('ontouchstart' in window || (navigator.maxTouchPoints ?? 0) > 0) && window.innerWidth <= 1024));

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && !this.isLowEndDevice && !mobileTouchHint,
      powerPreference: this.isLowEndDevice ? 'default' : 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping =
      this.isLowEndDevice || isJ2PrimeBuild()
        ? THREE.NoToneMapping
        : THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setClearColor(0x09090b, 1);
    const initRatio = this.isSoftwareGl
      ? 0.9
      : this.isLowEndDevice
      ? 0.52
      : mobileTouchHint
      ? 0.68
      : Math.min(window.devicePixelRatio, 2);
    this.currentBasePixelRatio = initRatio;
    this.renderer.setPixelRatio(initRatio);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && !this.isLowEndDevice && !mobileTouchHint;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.backgroundColor = '#09090b';

    this.maxAnisotropy = mobileTouchHint || this.isLowEndDevice ? 1 : this.renderer.capabilities.getMaxAnisotropy();
    this.emoteRingGeo.rotateX(-Math.PI / 2);
    this.glooTex = createGlooHexTexture(this.maxAnisotropy);
    this.contactShadowTex = createContactShadowTexture();
    this.tracerGeo.rotateX(Math.PI / 2);

    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(
      62,
      (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight),
      0.15,
      mobileTouchHint ? 2600 : 6500
    );

    // Mandatory RoomEnvironment IBL (disabled dynamically in mobile mode for faster fragment shading)
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      this.scene.environment = mobileTouchHint ? null : this.envTexture;
      pmrem.dispose();
    } catch {
      this.envTexture = null;
      this.scene.environment = null;
    }

    this.scene.add(this.splashGroup);
    this.scene.add(this.onboardingGroup);
    this.scene.add(this.lobbyGroup);
    this.scene.add(this.matchGroup);
    this.onboardingGroup.visible = false;

    this.cutsceneDirector = new CutsceneDirector(this.glooTex);
    this.scene.add(this.cutsceneDirector.group);
    this.cutsceneDirector.group.visible = false;

    this.bindEvents();
    this.enterSplash();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.clock.start();
    this.scheduleNextTick();
  }

  private bindEvents() {
    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('wheel', this.onWheel, { passive: true });
    window.addEventListener('beforeunload', this.onBeforeUnload);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    document.addEventListener('fullscreenchange', this.onFullscreenChange);
    this.renderer.domElement.addEventListener('click', this.onCanvasClick);
    this.renderer.domElement.addEventListener('contextmenu', this.onContextMenu);
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.onContextRestored);
    this.renderer.domElement.addEventListener('touchstart', this.onCanvasTouchStart, { passive: true });
    this.renderer.domElement.addEventListener('touchmove', this.onCanvasTouchMove, { passive: true });
    this.renderer.domElement.addEventListener('touchend', this.onCanvasTouchEnd, { passive: true });
  }

  private onCanvasTouchStart = (e: TouchEvent) => {
    if (this.mode === 'splash' && this.splashTheme === 'christmas' && e.touches.length > 0) {
      this.xmasDragging = true;
      this.xmasMovedPx = 0;
      this.xmasDownX = e.touches[0].clientX;
      this.xmasDownY = e.touches[0].clientY;
      this.xmasLastX = e.touches[0].clientX;
      this.xmasLastY = e.touches[0].clientY;
      return;
    }
    if (this.mode === 'lobby' && e.touches.length > 0) {
      this.lobbyDragging = true;
      this.lobbyLastX = e.touches[0].clientX;
    }
  };

  private onCanvasTouchMove = (e: TouchEvent) => {
    if (this.mode === 'splash' && this.splashTheme === 'christmas' && this.xmasDragging && e.touches.length > 0) {
      const tx = e.touches[0].clientX;
      const ty = e.touches[0].clientY;
      const dx = tx - this.xmasLastX;
      const dy = ty - this.xmasLastY;
      this.xmasMovedPx += Math.hypot(dx, dy);
      this.xmasLastX = tx;
      this.xmasLastY = ty;
      this.xmasOrbitYaw = THREE.MathUtils.clamp(this.xmasOrbitYaw - dx * 0.006, -0.88, 0.88);
      this.xmasOrbitPitch = THREE.MathUtils.clamp(this.xmasOrbitPitch + dy * 0.004, -0.15, 0.42);
      return;
    }
    if (this.mode === 'lobby' && this.lobbyDragging && e.touches.length > 0) {
      const dx = e.touches[0].clientX - this.lobbyLastX;
      this.lobbyLastX = e.touches[0].clientX;
      this.lobbyOrbitYaw += dx * 0.01;
    }
  };

  private onCanvasTouchEnd = () => {
    if (this.mode === 'splash' && this.splashTheme === 'christmas' && this.xmasDragging) {
      const wasTap = this.xmasMovedPx < 10;
      this.xmasDragging = false;
      if (wasTap) {
        this.handleChristmasCanvasInteract(this.xmasDownX, this.xmasDownY);
      }
      return;
    }
    this.lobbyDragging = false;
  };

  private onBeforeUnload = (e: BeforeUnloadEvent) => {
    if (this.mode === 'match' && this.phase !== 'ended') {
      e.preventDefault();
      e.returnValue = '';
    }
  };

  private lockGameKeys() {
    const nav = navigator as Navigator & {
      keyboard?: {
        lock?: (keyCodes: string[]) => Promise<void>;
        unlock?: () => void;
      };
    };
    if (document.fullscreenElement && nav.keyboard?.lock) {
      nav.keyboard.lock(['KeyW', 'KeyR', 'Tab']).catch(() => {});
    }
  }

  private unlockGameKeys() {
    const nav = navigator as Navigator & {
      keyboard?: {
        unlock?: () => void;
      };
    };
    nav.keyboard?.unlock?.();
  }

  private onFullscreenChange = () => {
    if (document.fullscreenElement && this.mode === 'match') {
      this.lockGameKeys();
    } else {
      this.unlockGameKeys();
    }
  };

  public toggleFullscreen() {
    gameAudio.unlock();
    if (!document.fullscreenElement) {
      Promise.resolve(document.documentElement.requestFullscreen?.())
        .then(() => {
          this.lockGameKeys();
        })
        .catch(() => {});
    } else {
      Promise.resolve(document.exitFullscreen?.()).catch(() => {});
    }
  }

  private onContextMenu = (e: MouseEvent) => e.preventDefault();
  private onContextLost = (e: Event) => {
    e.preventDefault();
    this.contextLost = true;
    this.callbacks.onContextLostChange?.(true);
    if (this.contextLostTimerId !== null) {
      window.clearTimeout(this.contextLostTimerId);
    }
    this.contextLostTimerId = window.setTimeout(() => {
      if (this.disposed || !this.contextLost) return;
      try {
        this.renderer.forceContextRestore?.();
      } catch {
        // ignore if unsupported
      }
    }, 1400);
  };

  private onContextRestored = () => {
    if (this.disposed) return;
    if (this.contextLostTimerId !== null) {
      window.clearTimeout(this.contextLostTimerId);
      this.contextLostTimerId = null;
    }
    try {
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.08;
      this.renderer.setClearColor(0x09090b, 1);
      const w = this.container.clientWidth || window.innerWidth;
      const h = this.container.clientHeight || window.innerHeight;
      this.renderer.setSize(w, h);
      this.glooTex.needsUpdate = true;
      this.contactShadowTex.needsUpdate = true;
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const nextEnv = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      this.envTexture?.dispose();
      this.envTexture = nextEnv;
      const isMobile = this.settings.showTouchControls;
      this.scene.environment = isMobile ? null : this.envTexture;
      pmrem.dispose();
      this.scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh || !mesh.material) return;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        mats.forEach((m) => {
          const std = m as THREE.MeshStandardMaterial;
          if (std.map) std.map.needsUpdate = true;
          m.needsUpdate = true;
        });
      });
    } catch (err) {
      console.error('[FirestormEngine context restore error]', err);
    }
    this.contextLost = false;
    this.callbacks.onContextLostChange?.(false);
  };

  private onResize = () => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private onPointerLockChange = () => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    if (!this.pointerLocked) {
      this.mouseDownLeft = false;
      this.mouseDownRight = false;
      this.isAiming = false;
      if (this.mapId === 'sandbox') {
        this.sandboxCursorUnlocked = true;
      }
    } else {
      if (this.mapId === 'sandbox') {
        this.sandboxCursorUnlocked = false;
      }
      this.lockGameKeys();
    }
    this.publishHud();
  };

  public requestPointerLock() {
    if (this.mode !== 'match' || this.phase === 'ended' || this.pointerLocked) return;
    if (this.mapId === 'sandbox') {
      this.sandboxCursorUnlocked = false;
    }
    gameAudio.unlock();
    try {
      const maybePromise = this.renderer.domElement.requestPointerLock() as unknown;
      if (maybePromise && typeof (maybePromise as Promise<void>).catch === 'function') {
        (maybePromise as Promise<void>).catch(() => {});
      }
    } catch {
      // Ignore in unsupported sandboxes or missing user activation
    }
  }

  public releasePointerLock() {
    if (document.pointerLockElement) {
      document.exitPointerLock();
    }
  }

  public setSandboxCursorUnlocked(unlocked: boolean) {
    if (this.mapId !== 'sandbox') return;
    this.sandboxCursorUnlocked = unlocked;
    if (unlocked) {
      this.mouseDownLeft = false;
      this.mouseDownRight = false;
      this.isAiming = false;
      this.releasePointerLock();
    } else {
      this.requestPointerLock();
    }
    this.publishHud();
  }

  public toggleSandboxCursorLock() {
    if (this.mapId !== 'sandbox' || this.phase !== 'combat') return;
    if (this.pointerLocked || !this.sandboxCursorUnlocked) {
      this.sandboxCursorUnlocked = true;
      this.mouseDownLeft = false;
      this.mouseDownRight = false;
      this.isAiming = false;
      this.releasePointerLock();
      this.collapseBanner = 'CURSOR LIVRE · PRESSIONE [CTRL] PARA TRAVAR A MIRA';
      this.collapseBannerTimer = 2.0;
    } else {
      this.sandboxCursorUnlocked = false;
      this.requestPointerLock();
      this.collapseBanner = 'MIRA TRAVADA · PRESSIONE [CTRL] PARA USAR O CURSOR';
      this.collapseBannerTimer = 1.6;
    }
    this.publishHud();
  }

  private onCanvasClick = () => {
    if (this.mapId === 'sandbox' && this.sandboxCursorUnlocked) {
      return;
    }
    if (
      this.mode === 'match' &&
      !this.pointerLocked &&
      this.phase !== 'ended' &&
      !this.isDowned &&
      !this.isVendingOpen &&
      !this.isElevatorMenuOpen &&
      !this.settings.showTouchControls
    ) {
      this.requestPointerLock();
    }
  };

  private onMouseDown = (e: MouseEvent) => {
    if (this.mode === 'splash' && this.splashTheme === 'christmas') {
      if (e.target === this.renderer.domElement && e.button === 0) {
        this.xmasDragging = true;
        this.xmasMovedPx = 0;
        this.xmasDownX = e.clientX;
        this.xmasDownY = e.clientY;
        this.xmasLastX = e.clientX;
        this.xmasLastY = e.clientY;
      }
      return;
    }

    if (this.mode === 'lobby') {
      if (e.target === this.renderer.domElement && e.button === 0) {
        this.lobbyDragging = true;
        this.lobbyLastX = e.clientX;
      }
      return;
    }

    if (this.mode === 'match') {
      if (e.target !== this.renderer.domElement) return;
      if (this.mapId === 'sandbox' && this.sandboxCursorUnlocked) return;
      if (this.isDowned || this.isVendingOpen || this.isElevatorMenuOpen) return;
      if (this.phase === 'combat' && this.buildModeActive) {
        if (e.button === 0) {
          this.placeActiveBuild();
          return;
        }
        if (e.button === 2) {
          this.cycleBuildMaterial();
          return;
        }
      }
      if (e.button === 0) this.mouseDownLeft = true;
      if (e.button === 2) {
        this.mouseDownRight = true;
        const isDriver = Boolean(this.activeVehicle && this.activeVehicleSeatIndex === 0);
        if (this.phase === 'combat' && !isDriver && !this.isAiming) {
          this.isAiming = true;
          gameAudio.playScopeToggle(true);
        }
      }
    }
  };

  private onMouseUp = (e: MouseEvent) => {
    if (e.button === 0) {
      if (this.mode === 'splash' && this.splashTheme === 'christmas' && this.xmasDragging) {
        const wasClick = this.xmasMovedPx < 8;
        this.xmasDragging = false;
        if (wasClick) {
          this.handleChristmasCanvasInteract(e.clientX, e.clientY);
        }
      } else {
        this.xmasDragging = false;
      }
      this.lobbyDragging = false;
      this.mouseDownLeft = false;
    }
    if (e.button === 2) {
      this.mouseDownRight = false;
      if (this.isAiming) {
        this.isAiming = false;
        gameAudio.playScopeToggle(false);
      }
    }
  };

  private onMouseMove = (e: MouseEvent) => {
    if (this.mode === 'splash' && this.splashTheme === 'christmas') {
      if (this.xmasDragging) {
        const dx = e.clientX - this.xmasLastX;
        const dy = e.clientY - this.xmasLastY;
        this.xmasMovedPx += Math.hypot(dx, dy);
        this.xmasLastX = e.clientX;
        this.xmasLastY = e.clientY;
        this.xmasOrbitYaw = THREE.MathUtils.clamp(this.xmasOrbitYaw - dx * 0.006, -0.88, 0.88);
        this.xmasOrbitPitch = THREE.MathUtils.clamp(this.xmasOrbitPitch + dy * 0.004, -0.15, 0.42);
      }
      return;
    }

    if (this.mode === 'lobby') {
      if (this.lobbyDragging) {
        const dx = e.clientX - this.lobbyLastX;
        this.lobbyLastX = e.clientX;
        this.lobbyOrbitYaw += dx * 0.01;
      }
      return;
    }

    if (this.mode === 'match' && this.pointerLocked) {
      const zoomScale = this.isAiming ? Math.max(0.24, Math.min(1, this.camera.fov / 62)) : 1;
      const sens = 0.0022 * this.settings.sensitivity * zoomScale;
      this.camYaw -= e.movementX * sens;
      this.camPitch = THREE.MathUtils.clamp(this.camPitch + e.movementY * sens, -0.58, 1.15);
      if (e.movementY < -1.2) {
        this.capaPullUpStrength = Math.min(1.6, this.capaPullUpStrength + Math.min(0.65, -e.movementY * 0.03));
        this.capaPullUpTimer = 0.3;
      }
    }
  };

  private onWheel = (e: WheelEvent) => {
    if (this.mode !== 'match' || this.phase !== 'combat') return;
    const dir = e.deltaY > 0 ? 1 : -1;
    const next = ((this.activeSlot + dir + 3) % 3) as 0 | 1 | 2;
    this.switchWeaponSlot(next);
  };

  private onKeyDown = (e: KeyboardEvent) => {
    this.keys[e.code] = true;
    if (this.mode !== 'match' || this.phase === 'ended') return;

    if (e.ctrlKey || e.code === 'Tab' || e.code === 'Space') {
      e.preventDefault();
    }

    if (this.phase === 'plane') {
      if ((e.code === 'KeyF' || e.code === 'KeyE') && this.playerCakesAvailable > 0) {
        this.openBirthdayCake();
        return;
      }
      if (e.code === 'KeyB') {
        this.honkBattleBus();
        return;
      }
      if (e.code === 'KeyV') {
        this.planeExteriorView = !this.planeExteriorView;
        this.publishHud();
        return;
      }
      if (e.code === 'Space') {
        if (this.planeCountdown > 0) {
          if (this.cabinLocalY <= 0.05) {
            this.cabinLocalVy = 7.5;
            gameAudio.playJump();
          }
        } else {
          this.jumpFromPlane();
        }
      }
      return;
    }
    if (this.phase === 'skydiving' && e.code === 'Space') {
      if (this.playerY - this.getTerrainHeight(this.playerX, this.playerZ) < 130) {
        this.phase = 'parachute';
        gameAudio.playParachuteDeploy();
      }
      return;
    }
    if (this.phase !== 'combat') return;

    if (
      this.mapId === 'sandbox' &&
      !e.repeat &&
      (e.code === 'ControlLeft' || e.code === 'ControlRight')
    ) {
      this.toggleSandboxCursorLock();
      return;
    }

    if (this.isVendingOpen) {
      if (e.code === 'Escape' || e.code === 'KeyF') {
        this.closeVendingShop();
      }
      return;
    }

    if (this.isElevatorMenuOpen) {
      if (e.code === 'Escape' || e.code === 'KeyF') {
        this.closeElevatorMenu();
      }
      return;
    }

    if (this.isDowned) {
      if (e.code === 'KeyR') this.requestSquadHelp();
      if (e.code === 'KeyH' || e.code === 'KeyF') this.useNovoFuturo();
      return;
    }

    if (e.code === 'KeyG') {
      this.toggleBuildMode();
      return;
    }
    if (this.buildModeActive) {
      if (e.code === 'Digit1') { this.setBuildPiece('wall'); return; }
      if (e.code === 'Digit2') { this.setBuildPiece('floor'); return; }
      if (e.code === 'Digit3') { this.setBuildPiece('ramp'); return; }
      if (e.code === 'Digit4') { this.setBuildPiece('roof'); return; }
      if (e.code === 'KeyM') { this.cycleBuildMaterial(); return; }
      if (e.code === 'Escape') { this.toggleBuildMode(false); return; }
    }
    if (e.code === 'Digit1') this.switchWeaponSlot(0);
    if (e.code === 'Digit2') this.switchWeaponSlot(1);
    if (e.code === 'Digit3') this.switchWeaponSlot(2);
    if (e.code === 'KeyR') this.startReload();
    if (e.code === 'KeyC') {
      this.isCrouching = !this.isCrouching;
      if (this.isCrouching) this.isProne = false;
      gameAudio.playCrouch();
    }
    if (e.code === 'KeyZ') {
      this.toggleProne();
    }
    if (e.code === 'KeyF') this.handleInteract();
    if (e.code === 'KeyE') {
      if (this.activeVehicle) {
        this.switchVehicleSeat();
      } else if (this.findNearbyVehicle()) {
        this.enterVehicleRole('passenger');
      }
    }
    if (e.code === 'KeyG') this.deployGlooWall();
    if (e.code === 'Digit4' || e.code === 'KeyH') this.startHealing();
    if (e.code === 'Digit5') this.throwGrenade();
    if (e.code === 'Digit6' || e.code === 'KeyB') this.throwC4();
    if (e.code === 'KeyX') this.detonateAllC4();
    if (e.code === 'KeyY' && this.mapId === 'sandbox') this.resetSandboxBuildings();
    if (e.code === 'KeyQ') this.activateCharacterSkill();
    if (e.code === 'KeyV') this.toggleStreetView();
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys[e.code] = false;
  };

  // --- TOUCH / UI HELPERS ---
  public setTouchMove(nx: number, ny: number) {
    this.touchMoveX = nx;
    this.touchMoveY = ny;
  }

  public setTouchWheelie(active: boolean) {
    this.touchWheelie = active;
  }

  public setTouchPlaneClimb(dir: -1 | 0 | 1) {
    this.touchPlaneClimb = dir;
  }

  public setTouchPlaneThrottle(dir: -1 | 0 | 1) {
    this.touchPlaneThrottle = dir;
  }

  public rotateCameraBy(dx: number, dy: number) {
    const zoomScale = this.isAiming ? Math.max(0.28, Math.min(1, this.camera.fov / 62)) : 1;
    const sens = 0.004 * this.settings.sensitivity * zoomScale;
    this.camYaw -= dx * sens;
    this.camPitch = THREE.MathUtils.clamp(this.camPitch + dy * sens, -0.58, 1.15);
    if (dy < -1.0) {
      this.capaPullUpStrength = Math.min(1.6, this.capaPullUpStrength + Math.min(0.75, -dy * 0.038));
      this.capaPullUpTimer = 0.32;
    }
  }

  public triggerFire(active: boolean) {
    if (active && this.buildModeActive && this.phase === 'combat') {
      this.placeActiveBuild();
      return;
    }
    this.mouseDownLeft = active;
  }

  public toggleBuildMode(force?: boolean) {
    if (this.phase !== 'combat' || this.activeVehicle) return;
    this.buildModeActive = force !== undefined ? force : !this.buildModeActive;
    if (this.buildModeActive) {
      this.isAiming = false;
      this.mouseDownLeft = false;
    }
    this.publishHud();
  }

  public setBuildPiece(piece: BuildPieceType) {
    this.buildPiece = piece;
    if (!this.buildModeActive && this.phase === 'combat') this.buildModeActive = true;
    this.publishHud();
  }

  public setBuildMaterial(material: BuildMaterial) {
    this.buildMaterial = material;
    this.publishHud();
  }

  public cycleBuildMaterial() {
    const order: BuildMaterial[] = ['wood', 'iron', 'steel'];
    const idx = order.indexOf(this.buildMaterial);
    this.buildMaterial = order[(idx + 1) % order.length];
    gameAudio.playPickup();
    this.publishHud();
  }

  private getBuildCallbacks() {
    return {
      onTremor: (intensity: number, duration = 0.7) => {
        this.tremorIntensity = Math.max(this.tremorIntensity, intensity);
        this.tremorTimer = Math.max(this.tremorTimer, duration);
      },
      onPartBreak: (x: number, y: number, z: number) => {
        const dist = Math.hypot(x - this.playerX, y - this.playerY, z - this.playerZ);
        if (dist < 75) gameAudio.playPartBreak(dist, this.getSpatialAudioPan(x, z));
      },
      onCollapse: (x: number, _y: number, z: number, count: number) => {
        const dist = Math.hypot(x - this.playerX, z - this.playerZ);
        gameAudio.playBuildingCollapseRumble(Math.min(1.6, 0.7 + count * 0.1), dist, this.getSpatialAudioPan(x, z));
        this.collapseBanner = `ESTRUTURA DESMORONOU! (${count} PEÇAS)`;
        this.collapseBannerTimer = 2.0;
        this.publishHud();
      },
    };
  }

  public placeActiveBuild() {
    if (!this.buildSystem || this.phase !== 'combat' || this.activeVehicle) return;
    const isInf = this.mapId === 'sandbox';
    if (!isInf && this.buildMats[this.buildMaterial] < BUILD_COST) {
      gameAudio.playEmptyMag();
      return;
    }
    const placement = this.buildSystem.computePlacement(
      this.playerX,
      this.playerY,
      this.playerZ,
      this.camYaw,
      this.camPitch,
      this.buildPiece
    );
    if (!this.buildSystem.canPlaceAt(placement.key)) return;
    const uidTag = (this.onlineBridge?.myUid || 'loc').replace(/[^a-zA-Z0-9]/g, '').slice(0, 6) || 'loc';
    const pieceId = `bld_${uidTag}_${++this.buildSeq}_${Date.now().toString(36)}`;
    const placed = this.buildSystem.placePiece(
      this.buildPiece,
      this.buildMaterial,
      placement,
      (x, z, refY) => this.getTerrainHeight(x, z, refY),
      this.getBuildCallbacks(),
      pieceId
    );
    if (placed) {
      if (!isInf) this.buildMats[this.buildMaterial] -= BUILD_COST;
      this.onlineBridge?.sendBuildPlace({
        id: placed.id,
        type: placed.type,
        material: placed.material,
        gx: placed.gx,
        gy: placed.gy,
        gz: placed.gz,
        rotIdx: placed.rotIdx,
        x: placed.x,
        y: placed.y,
        z: placed.z,
        yaw: placed.yaw,
        key: placed.key,
      });
      gameAudio.playEquip(this.buildMaterial === 'wood' ? 'katana' : 'marreta');
      this.publishHud();
    }
  }

  public toggleAim() {
    const isDriver = Boolean(this.activeVehicle && this.activeVehicleSeatIndex === 0);
    if (this.mode !== 'match' || this.phase !== 'combat' || isDriver) return;
    this.isAiming = !this.isAiming;
    gameAudio.playScopeToggle(this.isAiming);
    this.publishHud();
  }

  public triggerJump() {
    if (this.phase === 'plane') {
      if (this.planeCountdown > 0) {
        if (this.cabinLocalY <= 0.05) {
          this.cabinLocalVy = 7.5;
          gameAudio.playJump();
        }
      } else {
        this.jumpFromPlane();
      }
    } else if (this.phase === 'skydiving') {
      this.phase = 'parachute';
      gameAudio.playParachuteDeploy();
    }
    else if (this.phase === 'combat' && !this.activeVehicle) {
      const gy = this.getTerrainHeight(this.playerX, this.playerZ, this.playerY);
      if (this.isGrounded || this.playerY <= gy + 0.35) {
        this.isCrouching = false;
        this.isProne = false;
        this.playerVy = 8.4;
        this.isGrounded = false;
        gameAudio.playJump();
        this.publishHud();
      }
    }
  }

  public toggleCrouch() {
    if (this.mode !== 'match' || this.phase !== 'combat' || this.activeVehicle || this.isDowned) return;
    this.isCrouching = !this.isCrouching;
    if (this.isCrouching) {
      this.isProne = false;
      this.isTouchSprinting = false;
    }
    gameAudio.playCrouch();
    this.publishHud();
  }

  public toggleProne() {
    if (this.mode !== 'match' || this.phase !== 'combat' || this.activeVehicle || this.isDowned) return;
    this.isProne = !this.isProne;
    if (this.isProne) {
      this.isCrouching = false;
      this.isTouchSprinting = false;
    }
    gameAudio.playCrouch();
    this.publishHud();
  }

  public toggleSprint() {
    if (this.mode !== 'match' || (this.phase !== 'combat' && this.phase !== 'plane') || this.activeVehicle) return;
    this.isTouchSprinting = !this.isTouchSprinting;
    if (this.isTouchSprinting) {
      this.isCrouching = false;
      this.isProne = false;
      this.isAiming = false;
    }
    this.publishHud();
  }

  public switchTrainingWeapon(weaponId: WeaponId) {
    if (this.mode !== 'match' || this.matchMode !== 'treinamento') return;
    const spec = WEAPONS[weaponId];
    if (weaponId === 'katana') {
      this.activeSlot = 2;
    } else {
      const slot = this.activeSlot === 1 ? 1 : 0;
      this.weapons[slot] = { id: weaponId, ammoInMag: spec.magSize, reserveAmmo: 999 };
      this.activeSlot = slot;
    }
    this.isReloading = false;
    this.reloadTimer = 0;
    this.equipWeaponMeshOnPlayer();
    gameAudio.playEquip(weaponId);
    this.publishHud();
  }

  public spawnTrainingWave(armored = false) {
    if (this.mode !== 'match' || this.matchMode !== 'treinamento') return;
    for (const bot of this.bots) {
      bot.alive = true;
      bot.isDowned = false;
      bot.isCrouching = false;
      bot.maxHp = armored ? 360 : 200;
      bot.hp = bot.maxHp;
      bot.vestLv = armored ? 3 : 1;
      bot.helmetLv = armored ? 3 : 1;
      updateGearVisuals(bot.rig, bot.vestLv, bot.helmetLv, 1);
      bot.x = bot.spawnX ?? 0;
      bot.z = bot.spawnZ ?? 14;
      bot.y = this.getTerrainHeight(bot.x, bot.z);
      bot.rig.root.position.set(bot.x, bot.y, bot.z);
      bot.rig.root.visible = true;
      bot.rig.root.updateMatrixWorld(true);
    }
    gameAudio.playPickup();
    this.publishHud();
  }

  public refillTrainingLoadout() {
    if (this.mode !== 'match' || this.matchMode !== 'treinamento') return;
    this.hp = this.maxHp;
    this.ep = this.maxEp;
    this.vestLv = 3;
    this.vestDur = 200;
    this.helmetLv = 3;
    this.helmetDur = 160;
    this.medkits = 6;
    this.glooWallsCount = 8;
    this.grenadesCount = 5;
    if (this.weapons[0]) {
      this.weapons[0].ammoInMag = WEAPONS[this.weapons[0].id].magSize;
      this.weapons[0].reserveAmmo = 999;
    }
    if (this.weapons[1]) {
      this.weapons[1].ammoInMag = WEAPONS[this.weapons[1].id].magSize;
      this.weapons[1].reserveAmmo = 999;
    }
    if (this.playerRig) updateGearVisuals(this.playerRig, 3, 3, this.backpackLv);
    gameAudio.playHeal();
    this.publishHud();
  }

  public resetTrainingStats() {
    if (this.mode !== 'match' || this.matchMode !== 'treinamento') return;
    this.trainingLastDamage = 0;
    this.trainingDamageWindow = [];
    this.trainingTotalHits = 0;
    this.damageDealt = 0;
    this.kills = 0;
    this.headshots = 0;
    this.shotsFired = 0;
    this.shotsHit = 0;
    this.publishHud();
  }

  public spawnTrainingStuntMoto() {
    if (this.mode !== 'match' || this.matchMode !== 'treinamento' || !this.world) return;
    const vx = THREE.MathUtils.clamp(this.playerX + Math.sin(this.camYaw) * 3.5, -34, 34);
    const vz = THREE.MathUtils.clamp(this.playerZ + Math.cos(this.camYaw) * 3.5, -34, 34);
    const vy = Math.max(0, this.getTerrainHeight(vx, vz));
    const existing = this.world.vehicles.find((vh) => vh.kind === 'motorcycle' && vh !== this.activeVehicle && vh.seats.every((s) => s === null));
    if (existing) {
      existing.x = vx;
      existing.y = vy;
      existing.z = vz;
      existing.yaw = this.camYaw;
      existing.speed = 0;
      existing.wheeliePitch = 0;
      existing.group.position.set(vx, vy, vz);
      existing.group.rotation.order = 'YXZ';
      existing.group.rotation.set(0, this.camYaw, 0);
    } else {
      const built = createMotorcycleModel(0x38bdf8, 0xfacc15);
      built.group.position.set(vx, vy, vz);
      built.group.rotation.order = 'YXZ';
      built.group.rotation.y = this.camYaw;
      this.world.group.add(built.group);
      this.world.vehicles.push({
        id: `train_moto_dyn_${Date.now()}`,
        kind: 'motorcycle',
        x: vx,
        y: vy,
        z: vz,
        yaw: this.camYaw,
        speed: 0,
        wheeliePitch: 0,
        hp: 450,
        maxHp: 450,
        driverId: null,
        seats: [null, null, null, null],
        group: built.group,
        wheels: built.wheels,
        wheeliePivot: built.wheeliePivot,
        exhaustFlames: built.exhaustFlames,
      });
    }
    this.showVehicleToast('Moto de Grau pronta! Aperte [F] para montar e [SHIFT] p/ empinar!');
    gameAudio.playPickup();
  }

  public setGladiatorArena(arenaId: GladiatorArenaId) {
    this.gladiatorArenaId = arenaId;
  }

  public setLobbyTeamSize(teamSize: TeamSize) {
    if (this.lobbyTeamSize === teamSize) return;
    this.lobbyTeamSize = teamSize;
    if (this.mode === 'lobby') {
      this.rebuildLobbyAvatar();
    }
  }

  public quitMatchWithResult() {
    if (this.mode !== 'match' || this.phase === 'ended') return;
    this.abandoned = true;
    this.finishMatch(false);
  }

  public triggerReload() {
    if (this.mode !== 'match' || this.phase !== 'combat' || this.activeVehicle) return;
    const eq = this.getActiveWeapon();
    const spec = WEAPONS[eq.id];
    if (spec.magSize === 0) {
      if (this.weapons[0]) this.switchWeaponSlot(0);
      else if (this.weapons[1]) this.switchWeaponSlot(1);
    }
    this.startReload();
    this.publishHud();
  }

  public async preloadMap(mapId: MapId, onProgress?: (pct: number) => void): Promise<void> {
    if (mapId === 'bermuda2') {
      try {
        await preloadBermuda2World(this.maxAnisotropy, onProgress);
      } catch (err) {
        console.warn('[FirestormEngine] Bermuda #2 indisponível, usando Ilha Bermudas procedural:', err);
        onProgress?.(100);
      }
    } else {
      onProgress?.(100);
    }
  }

  private getWaterLevel(): number {
    return this.world?.waterLevel ?? -999;
  }

  private getTerrainHeight(x: number, z: number, currentY?: number, fastGridOnly = false): number {
    let baseY = 0;
    if (this.matchMode === 'gladiadores') {
      baseY = gladiadoresGroundHeightAt(x, z, this.gladiatorArenaId);
    } else if (this.matchMode === 'treinamento') {
      baseY = treinamentoGroundHeightAt(x, z);
    } else if (this.mapId === 'bermuda2') {
      baseY = fastGridOnly ? bermuda2GridHeightAt(x, z) : bermuda2GroundHeightAt(x, z, currentY);
    } else if (this.mapId === 'laguna') {
      baseY = lagunaGroundHeightAt(x, z);
    } else if (this.mapId === 'metropole') {
      baseY = metropoleGroundHeightAt(x, z);
    } else if (this.mapId === 'ruina') {
      baseY = ruinaGroundHeightAt(x, z);
    } else if (this.mapId === 'sandbox') {
      baseY = sandboxGroundHeightAt(x, z);
    } else {
      baseY = groundHeightAt(x, z);
    }
    if (!fastGridOnly && this.world) {
      const rampDeck = sampleRampAndDeckHeight(
        x,
        z,
        currentY ?? baseY,
        this.world.ramps,
        this.world.walkableDecks
      );
      if (rampDeck.height !== null && rampDeck.height > baseY) {
        return rampDeck.height;
      }
    }
    return baseY;
  }

  public setJetpackEquipped(equipped: boolean) {
    this.jetpackEquippedFromShop = equipped;
  }

  public setJetpackButton(down: boolean) {
    this.touchJetpackDown = down;
  }

  public toggleStreetView() {
    if (this.mode !== 'match' || this.phase !== 'combat' || this.activeVehicle) return;
    this.isStreetView = !this.isStreetView;
    this.publishHud();
  }

  private isStrictFovEnabled(): boolean {
    if (this.settings.j2PrimeMode) return true;
    if (this.settings.strictFovCulling !== undefined) {
      return this.settings.strictFovCulling;
    }
    return (
      this.settings.showTouchControls ||
      this.settings.graphicsQuality === 'suave' ||
      /Android/i.test(navigator.userAgent || '')
    );
  }

  private getFovCullingOptions(): FovCullingOptions {
    const isJ2 = Boolean(this.settings.j2PrimeMode);
    const strict = isJ2 || this.isStrictFovEnabled();
    const isSuave =
      isJ2 ||
      (this.settings.graphicsQuality ?? (this.settings.showTouchControls ? 'suave' : 'padrao')) === 'suave';
    const inPlane = this.phase === 'plane';
    if (inPlane) {
      // High altitude view: still strictly cull everything behind/outside camera, relax wall occlusion & extend ground range
      return {
        strict,
        maxStaticDist: isJ2 ? 320 : strict ? (isSuave ? 520 : 840) : 1600,
        maxSmallDist: isJ2 ? 110 : strict ? 220 : 520,
        maxActorDist: isJ2 ? 95 : strict ? 160 : 320,
        maxLootDist: isJ2 ? 28 : 65,
        occlusionEnabled: false,
      };
    }
    return {
      strict,
      maxStaticDist: isJ2 ? 118 : strict ? (isSuave ? 185 : 300) : 1400,
      maxSmallDist: isJ2 ? 44 : strict ? (isSuave ? 78 : 130) : 400,
      maxActorDist: isJ2 ? 82 : strict ? (isSuave ? 120 : 175) : 340,
      maxLootDist: isJ2 ? 22 : strict ? (isSuave ? 36 : 54) : 95,
      occlusionEnabled: strict,
    };
  }

  private indexCurrentWorldForFovCulling(): void {
    if (!this.world) {
      this.fovCuller.clear();
      return;
    }
    const protectedObjs = new Set<THREE.Object3D>();
    protectedObjs.add(this.world.oceanMesh);
    if (this.safeZoneMesh) protectedObjs.add(this.safeZoneMesh);
    for (const vh of this.world.vehicles) protectedObjs.add(vh.group);
    for (const lt of this.world.loots) protectedObjs.add(lt.mesh);
    for (const br of this.world.barrels) protectedObjs.add(br.mesh);
    this.fovCuller.indexWorld(this.world.group, this.world.colliders, protectedObjs);
  }

  private runMatchFovCulling(): void {
    if (this.mode !== 'match' || !this.world) {
      if (this.grassField) {
        this.grassField.setCameraFovClip(false, this.camera.position, this.camera.position, -1, 100);
      }
      return;
    }
    const opts = this.getFovCullingOptions();
    this.fovCuller.updateCamera(this.camera, opts);
    this.fovCuller.cullStaticWorld(opts);

    if (this.grassField) {
      const u = this.fovCuller.shaderUniforms;
      const isJ2 = Boolean(this.settings.j2PrimeMode);
      const isSuave =
        isJ2 ||
        (this.settings.graphicsQuality ?? (this.settings.showTouchControls ? 'suave' : 'padrao')) === 'suave';
      const maxGrass = isJ2 ? 12 : opts.strict ? (isSuave ? 22 : 34) : 46;
      this.grassField.setCameraFovClip(
        opts.strict,
        u.uFovCamPos.value,
        u.uFovCamFwd.value,
        u.uFovCosHalf.value,
        maxGrass
      );
    }

    const doOcc = opts.occlusionEnabled;
    const activeVeh = this.activeVehicle;
    const isPlaneExterior = this.phase === 'plane' && this.planeExteriorView;

    // Bots (respect death animations & plane cabin visibility)
    for (let i = 0; i < this.bots.length; i++) {
      const b = this.bots[i];
      const animDead = !b.alive && b.deathAnimTimer !== undefined && b.deathAnimTimer >= 0 && b.deathAnimTimer < 1.2;
      const logicalVis =
        (b.alive && !(b.inPlane && (this.phase !== 'plane' || isPlaneExterior))) || animDead;
      this.fovCuller.applyDynamicVisibility(
        b.rig.root,
        logicalVis,
        b.x,
        b.y + 1.0,
        b.z,
        1.55,
        opts,
        opts.maxActorDist,
        doOcc
      );
    }

    // Remote human players (respect death animations & cabin visibility)
    for (const rp of this.remotePlayers.values()) {
      const animDead =
        (!rp.alive || rp.phase === 'ended') &&
        rp.deathAnimTimer !== undefined &&
        rp.deathAnimTimer >= 0;
      const inHiddenCabin = rp.phase === 'plane' && (this.phase !== 'plane' || isPlaneExterior);
      const logicalVis = ((rp.alive && rp.phase !== 'ended') && !inHiddenCabin) || animDead;
      this.fovCuller.applyDynamicVisibility(
        rp.rig.root,
        logicalVis,
        rp.x,
        rp.y + 1.0,
        rp.z,
        1.55,
        opts,
        opts.maxActorDist,
        doOcc
      );
    }

    // Vehicles (never cull the active vehicle the player is driving)
    for (let i = 0; i < this.world.vehicles.length; i++) {
      const vh = this.world.vehicles[i];
      if (activeVeh && vh.id === activeVeh.id) {
        vh.group.visible = true;
        continue;
      }
      this.fovCuller.applyDynamicVisibility(
        vh.group,
        vh.hp > 0,
        vh.x,
        vh.y + 1.2,
        vh.z,
        3.2,
        opts,
        opts.maxStaticDist,
        doOcc
      );
    }

    // Barrels
    for (let i = 0; i < this.world.barrels.length; i++) {
      const br = this.world.barrels[i];
      this.fovCuller.applyDynamicVisibility(
        br.mesh,
        !br.exploded,
        br.x,
        br.y + 0.7,
        br.z,
        1.2,
        opts,
        opts.maxSmallDist,
        doOcc
      );
    }

    // Loot pickups
    for (let i = 0; i < this.world.loots.length; i++) {
      const lt = this.world.loots[i];
      this.fovCuller.applyDynamicVisibility(
        lt.mesh,
        !lt.collected,
        lt.x,
        lt.y + 0.5,
        lt.z,
        0.9,
        opts,
        opts.maxLootDist,
        doOcc
      );
    }

    // Supply / kill loot chests
    for (let i = 0; i < this.lootChests.length; i++) {
      const ch = this.lootChests[i];
      this.fovCuller.applyDynamicVisibility(
        ch.data.group,
        !ch.opened || ch.openProgress < 1,
        ch.x,
        ch.y + 0.9,
        ch.z,
        1.8,
        opts,
        opts.maxSmallDist + 40,
        doOcc
      );
    }

    // Gloo walls
    for (let i = 0; i < this.glooWalls.length; i++) {
      const gw = this.glooWalls[i];
      this.fovCuller.applyDynamicVisibility(
        gw.mesh,
        gw.hp > 0,
        gw.x,
        gw.y + 1.4,
        gw.z,
        3.0,
        opts,
        opts.maxStaticDist,
        false
      );
    }

    // Airdrops
    for (let i = 0; i < this.airdrops.length; i++) {
      const ad = this.airdrops[i];
      this.fovCuller.applyDynamicVisibility(
        ad.mesh,
        !ad.looted,
        ad.x,
        ad.y + 1.8,
        ad.z,
        2.8,
        opts,
        opts.maxStaticDist + 160,
        false
      );
    }
  }

  private applyPerformanceMode() {
    const isMobile = this.settings.showTouchControls;
    const isJ2 = Boolean(this.settings.j2PrimeMode);
    const quality = isJ2 ? 'suave' : this.settings.graphicsQuality ?? (isMobile ? 'suave' : 'padrao');
    const isSuave = isJ2 || quality === 'suave';
    const isUltra = !isJ2 && quality === 'ultra';
    const strictFov = isJ2 || this.isStrictFovEnabled();

    const targetRatio = isJ2 || this.isLowEndDevice
      ? 0.52
      : this.isSoftwareGl
      ? isSuave
        ? 0.82
        : 0.95
      : isSuave
      ? isMobile
        ? strictFov
          ? 0.65
          : 0.7
        : 0.88
      : isUltra
      ? Math.min(window.devicePixelRatio, 2)
      : Math.min(window.devicePixelRatio, 1.4);

    this.currentBasePixelRatio = targetRatio;
    this.adaptiveRatioScale = 1;
    this.renderer.setPixelRatio(targetRatio);
    this.renderer.toneMapping =
      isJ2 || this.isLowEndDevice
        ? THREE.NoToneMapping
        : THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = isUltra ? 1.18 : 1.08;
    const enableShadows = !isJ2 && !this.isLowEndDevice && !this.isSoftwareGl && !isSuave;
    this.renderer.shadowMap.enabled = enableShadows;
    if (this.sunLight) {
      this.sunLight.castShadow = enableShadows;
      this.sunLight.intensity = isUltra ? 2.15 : 1.85;
    }
    if (this.matchHemiLight) {
      this.matchHemiLight.intensity = isSuave ? 1.15 : isUltra ? 0.92 : 0.9;
    }
    this.scene.environment = isSuave ? null : this.envTexture;
    this.camera.far = isJ2 ? 480 : isSuave ? (strictFov ? 1050 : 2400) : isUltra ? 6800 : 3600;
    if (this.mode === 'match' && this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.density = isJ2
        ? 0.00285
        : isSuave
        ? strictFov
          ? 0.0016
          : 0.0011
        : isUltra
        ? 0.00034
        : 0.00062;
    }
    if (!strictFov) {
      this.fovCuller.restoreVisibility();
    }
    this.camera.updateProjectionMatrix();
    this.onResize();
  }

  public updateSettings(next: Partial<GameSettings>) {
    const mobileChanged =
      next.showTouchControls !== undefined && next.showTouchControls !== this.settings.showTouchControls;
    const graphicsChanged =
      next.graphicsQuality !== undefined && next.graphicsQuality !== this.settings.graphicsQuality;
    const fovChanged =
      next.strictFovCulling !== undefined && next.strictFovCulling !== this.settings.strictFovCulling;
    const j2Changed =
      next.j2PrimeMode !== undefined && next.j2PrimeMode !== this.settings.j2PrimeMode;
    this.settings = { ...this.settings, ...next };
    gameAudio.setEnabled(this.settings.soundEnabled);
    if (mobileChanged || graphicsChanged || fovChanged || j2Changed) {
      this.applyPerformanceMode();
    }
  }

  // --- ONBOARDING 3D ACCOUNT CREATION & PLANE JUMP ---
  public enterOnboarding(step: OnboardingStep = 'name') {
    gameAudio.stopBooyah();
    gameAudio.stopAirborneWind();
    gameAudio.setChristmasMusic(false);
    this.releasePointerLock();
    this.unlockGameKeys();
    this.mode = 'onboarding';
    this.isStreetView = false;
    this.isAiming = false;
    this.mouseDownLeft = false;
    this.mouseDownRight = false;
    this.clearMatchObjects();
    this.matchGroup.visible = false;
    this.lobbyGroup.visible = false;
    this.splashGroup.visible = false;
    this.onboardingGroup.visible = true;

    if (!this.onboardingBuilt) {
      this.buildOnboardingScene();
      this.onboardingBuilt = true;
    }
    this.setOnboardingStep(step);
  }

  public setOnboardingStep(step: OnboardingStep) {
    this.onboardingStep = step;
    this.onboardingStepElapsed = 0;
    this.onboardingJumpDoneNotified = false;

    if (step === 'jump') {
      this.onboardingPortraitGroup.visible = false;
      this.onboardingJumpGroup.visible = true;
      this.scene.background = new THREE.Color(0x38bdf8);
      this.scene.fog = new THREE.FogExp2(0xbae6fd, 0.0042);
      this.camera.fov = 62;
      this.camera.updateProjectionMatrix();
      gameAudio.playBattleCrySfx();
      return;
    }

    this.onboardingPortraitGroup.visible = true;
    this.onboardingJumpGroup.visible = false;
    this.scene.background = new THREE.Color(0x0b0f17);
    this.scene.fog = new THREE.FogExp2(0x0b0f17, 0.065);
    this.camera.fov = 25;
    this.camera.updateProjectionMatrix();

    if (step === 'name') {
      this.onboardingPortraitPosX = -1.25;
      this.onboardingPortraitYaw = 0.24;
    } else if (step === 'password') {
      this.onboardingPortraitYaw = Math.PI + 0.12;
    } else {
      this.onboardingPortraitYaw = 0.22;
    }
  }

  private buildOnboardingScene() {
    while (this.onboardingGroup.children.length > 0) {
      this.onboardingGroup.remove(this.onboardingGroup.children[0]);
    }
    this.onboardingPortraitGroup.clear();
    this.onboardingJumpGroup.clear();
    this.onboardingSquadJumpers = [];
    this.onboardingClouds = [];
    this.onboardingJumpPlane = null;
    this.onboardingHeroRig = null;
    this.onboardingPortraitRig = null;

    // 1. Close-up Head & Neck Studio Stage (for Name / Password / Botcheck)
    const pHemi = new THREE.HemisphereLight(0xf1f5f9, 0x09090b, 1.0);
    const pKey = new THREE.DirectionalLight(0xfff7ed, 2.25);
    pKey.position.set(2.2, 3.1, 3.6);
    const pRimRed = new THREE.DirectionalLight(0xef4444, 1.45);
    pRimRed.position.set(-2.4, 2.2, -1.8);
    const pRimBlue = new THREE.DirectionalLight(0x38bdf8, 0.75);
    pRimBlue.position.set(2.4, 1.8, -2.4);
    this.onboardingPortraitGroup.add(pHemi, pKey, pRimRed, pRimBlue);

    const portraitRig = createCharacterModel('kael');
    portraitRig.root.position.set(-1.25, 0, 0);
    this.onboardingPortraitGroup.add(portraitRig.root);
    this.onboardingPortraitRig = portraitRig;
    this.onboardingGroup.add(this.onboardingPortraitGroup);

    // 2. High-Altitude Plane Jump Stage (triggered after completing registration!)
    const jHemi = new THREE.HemisphereLight(0xe0f2fe, 0x365314, 1.15);
    const jSun = new THREE.DirectionalLight(0xfff7ed, 2.4);
    jSun.position.set(24, 52, 22);
    const jRim = new THREE.DirectionalLight(0xf59e0b, 0.85);
    jRim.position.set(-18, -10, 12);
    this.onboardingJumpGroup.add(jHemi, jSun, jRim);

    const ocean = new THREE.Mesh(
      new THREE.PlaneGeometry(1400, 1400),
      new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.38, metalness: 0.12 })
    );
    ocean.rotation.x = -Math.PI / 2;
    ocean.position.set(0, -110, -40);
    const island = new THREE.Mesh(
      new THREE.CylinderGeometry(140, 155, 6, 36),
      new THREE.MeshStandardMaterial({ color: 0x4d7c0f, roughness: 0.88 })
    );
    island.position.set(0, -107, -45);
    this.onboardingJumpGroup.add(ocean, island);

    // Cargo Plane behind & above the jumpers
    const plane = createPlaneModel();
    plane.group.position.set(0.6, 5.2, -14.5);
    plane.group.rotation.set(0.22, -0.45, -0.15);
    plane.group.scale.setScalar(0.58);
    this.onboardingJumpGroup.add(plane.group);
    this.onboardingJumpPlane = plane;

    // Rushing altitude clouds
    const cloudMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    for (let i = 0; i < 18; i++) {
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(3.2 + (i % 4) * 1.4, 8, 6), cloudMat);
      mesh.scale.set(2.2, 0.48, 1.3);
      const bx = -26 + ((i * 11) % 52);
      const by = -45 + ((i * 7) % 60);
      const bz = -8 - ((i * 5) % 45);
      mesh.position.set(bx, by, bz);
      this.onboardingJumpGroup.add(mesh);
      this.onboardingClouds.push({ mesh, baseX: bx, baseY: by, speed: 12 + (i % 4) * 4 });
    }

    // Hero Red Character (Kael) holding rifle while skydiving + wind bandana!
    const heroRig = createCharacterModel('kael');
    const heroWeapon = createWeaponModel('m4a1', 'crimson');
    heroRig.weaponMount.add(heroWeapon);
    heroRig.root.position.set(0, 0.2, 0);
    this.onboardingJumpGroup.add(heroRig.root);
    this.onboardingHeroRig = heroRig;

    // Other squadmates jumping out of the plane alongside Kael!
    const buddySpecs: Array<{
      charId: CharacterId;
      weaponId: WeaponId;
      ox: number;
      oy: number;
      oz: number;
    }> = [
      { charId: 'valk', weaponId: 'scar', ox: -2.4, oy: 0.9, oz: -2.8 },
      { charId: 'krono', weaponId: 'ak47', ox: 2.3, oy: 0.5, oz: -2.4 },
      { charId: 'kelly', weaponId: 'mp40', ox: -3.8, oy: 1.9, oz: -5.2 },
      { charId: 'alok', weaponId: 'ump', ox: 3.6, oy: 1.5, oz: -4.8 },
      { charId: 'hayato', weaponId: 'm4a1', ox: 0.8, oy: 2.4, oz: -6.4 },
    ];
    buddySpecs.forEach((b, idx) => {
      const rig = createCharacterModel(b.charId);
      rig.weaponMount.add(createWeaponModel(b.weaponId, 'default'));
      rig.root.position.set(b.ox, b.oy, b.oz);
      this.onboardingJumpGroup.add(rig.root);
      this.onboardingSquadJumpers.push({
        rig,
        offsetX: b.ox,
        offsetY: b.oy,
        offsetZ: b.oz,
        phase: idx * 1.15,
      });
    });

    this.onboardingGroup.add(this.onboardingJumpGroup);
    this.onboardingJumpGroup.visible = false;
  }

  // --- 3D IN-ENGINE CINEMATIC CUTSCENE ---
  public enterCutscene() {
    this.releasePointerLock();
    this.unlockGameKeys();
    this.mode = 'cutscene';
    this.isStreetView = false;
    this.isAiming = false;
    this.mouseDownLeft = false;
    this.mouseDownRight = false;
    this.camera.fov = 62;
    this.camera.updateProjectionMatrix();
    this.clearMatchObjects();
    this.matchGroup.visible = false;
    this.lobbyGroup.visible = false;
    this.splashGroup.visible = false;
    this.onboardingGroup.visible = false;
    if (this.cutsceneDirector) {
      this.cutsceneDirector.group.visible = true;
      this.cutsceneDirector.reset();
    }
  }

  public exitCutscene(target: 'splash' | 'lobby' = 'splash') {
    if (this.cutsceneDirector) {
      this.cutsceneDirector.group.visible = false;
    }
    if (target === 'lobby') {
      this.enterLobby();
    } else {
      this.enterSplash();
    }
  }

  public seekCutscene(seconds: number) {
    this.cutsceneDirector?.seek(seconds);
  }

  public pauseCutscene(paused: boolean) {
    if (this.cutsceneDirector) {
      this.cutsceneDirector.isPaused = paused;
    }
  }

  public getDomElement(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  // --- SPLASH SHOWCASES (INTERACTIVE CHRISTMAS SNOW + CLASSIC BERMUDA SKYDIVING) ---
  public setSplashTheme(theme: 'christmas' | 'classic') {
    this.splashTheme = theme;
    this.applySplashThemeVisuals();
  }

  public getSplashTheme(): 'christmas' | 'classic' {
    return this.splashTheme;
  }

  private applySplashThemeVisuals() {
    const isXmas = this.splashTheme === 'christmas';
    this.christmasSplashGroup.visible = isXmas;
    this.classicSplashGroup.visible = !isXmas;

    if (this.mode !== 'splash') return;
    if (isXmas) {
      this.camera.fov = 56;
      this.camera.updateProjectionMatrix();
      this.scene.background = new THREE.Color(0x0b1630);
      this.scene.fog = new THREE.FogExp2(0x162a4f, 0.018);
    } else {
      this.camera.fov = 64;
      this.camera.updateProjectionMatrix();
      this.scene.background = new THREE.Color(0x7dd3fc);
      this.scene.fog = new THREE.FogExp2(0xbae6fd, 0.0038);
    }
  }

  public triggerChristmasAction(action: 'snowball' | 'party' | 'tree') {
    if (this.mode !== 'splash' || this.splashTheme !== 'christmas') return;
    gameAudio.unlock();
    if (action === 'tree') {
      this.xmasTreeSparkleTimer = 4.5;
      gameAudio.playChristmasChime();
      this.spawnSnowBurst(new THREE.Vector3(0, 3.8, -1.6), 24, 0xfef08a);
      return;
    }
    if (action === 'party') {
      this.xmasPartyTimer = 5.0;
      for (const ch of this.xmasCharacters) {
        ch.cheerTimer = 4.5;
      }
      this.xmasTreeSparkleTimer = 4.5;
      gameAudio.playChristmasChime();
      gameAudio.playPlayerVoice('christmas_cheer');
      this.spawnSnowBurst(new THREE.Vector3(0, 2.2, 0.6), 22, 0xffffff);
      return;
    }
    // Snowball barrage toward a random character or snowman
    const targetPool = this.xmasCharacters.filter((c) => c.id !== 'kael');
    const chosen = targetPool[Math.floor(Math.random() * Math.max(1, targetPool.length))];
    const dest = chosen ? chosen.basePos.clone().add(new THREE.Vector3(0, 1.15, 0)) : new THREE.Vector3(2.8, 1.1, 0.5);
    this.launchChristmasSnowball(dest);
  }

  private launchChristmasSnowball(target: THREE.Vector3) {
    if (!this.splashBuilt) return;
    const kaelChar = this.xmasCharacters.find((c) => c.id === 'kael') ?? this.xmasCharacters[0];
    if (kaelChar) {
      kaelChar.cheerTimer = Math.max(kaelChar.cheerTimer, 1.1);
    }
    const start = kaelChar
      ? kaelChar.basePos.clone().add(new THREE.Vector3(0.28, 1.38, 0.3))
      : new THREE.Vector3(0, 1.4, 1.0);
    const ball = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 10, 10),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.9 })
    );
    ball.position.copy(start);
    ball.castShadow = true;
    this.christmasSplashGroup.add(ball);

    const flightTime = 0.58;
    const vel = new THREE.Vector3(
      (target.x - start.x) / flightTime,
      (target.y - start.y + 0.5 * 14 * flightTime * flightTime) / flightTime,
      (target.z - start.z) / flightTime
    );
    this.xmasSnowballs.push({ mesh: ball, vel, life: flightTime + 0.25 });
    gameAudio.playSnowballThrow();
  }

  private spawnSnowBurst(origin: THREE.Vector3, count: number, colorHex = 0xf8fafc) {
    const geo = new THREE.SphereGeometry(0.055, 6, 6);
    const mat = new THREE.MeshBasicMaterial({ color: colorHex });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(geo, mat);
      m.position.copy(origin);
      this.christmasSplashGroup.add(m);
      const ang = Math.random() * Math.PI * 2;
      const spd = 1.4 + Math.random() * 2.8;
      this.xmasSnowBursts.push({
        mesh: m,
        vel: new THREE.Vector3(Math.cos(ang) * spd, 1.8 + Math.random() * 2.8, Math.sin(ang) * spd),
        life: 0.55 + Math.random() * 0.4,
      });
    }
  }

  private handleChristmasCanvasInteract(clientX: number, clientY: number) {
    if (this.mode !== 'splash' || this.splashTheme !== 'christmas') return;
    gameAudio.unlock();
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndcX = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    const ndcY = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
    _raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);

    // 1. Check Characters first (cheer / emote / Christmas voice)
    for (const ch of this.xmasCharacters) {
      const hits = _raycaster.intersectObject(ch.rig.root, true);
      if (hits.length > 0) {
        ch.cheerTimer = 3.2;
        gameAudio.playChristmasChime();
        if (ch.id === 'kael') {
          gameAudio.playPlayerVoice('christmas_cheer');
        }
        this.spawnSnowBurst(ch.basePos.clone().add(new THREE.Vector3(0, 1.4, 0)), 14, 0xfef08a);
        return;
      }
    }

    // 2. Check Christmas Tree or Gifts -> sparkle lights + chime
    if (this.xmasTreeGroup && _raycaster.intersectObject(this.xmasTreeGroup, true).length > 0) {
      this.triggerChristmasAction('tree');
      return;
    }
    for (const gift of this.xmasGiftMeshes) {
      if (_raycaster.intersectObject(gift, true).length > 0) {
        this.triggerChristmasAction('tree');
        this.spawnSnowBurst(gift.position.clone().add(new THREE.Vector3(0, 0.4, 0)), 12, 0xfbbf24);
        return;
      }
    }

    // 3. Click snow ground or sky -> throw interactive snowball!
    if (this.xmasGroundMesh) {
      const groundHits = _raycaster.intersectObject(this.xmasGroundMesh, false);
      if (groundHits.length > 0) {
        const pt = groundHits[0].point.clone();
        pt.y = Math.max(0.15, pt.y + 0.12);
        this.launchChristmasSnowball(pt);
        return;
      }
    }
    this.launchChristmasSnowball(new THREE.Vector3(ndcX * 4.5, 1.2 + Math.max(0, ndcY) * 2.5, -1.5));
  }

  public enterSplash() {
    gameAudio.setBattleBusMusic(false, true);
    gameAudio.stopAirborneWind();
    this.releasePointerLock();
    this.unlockGameKeys();
    this.mode = 'splash';
    this.isStreetView = false;
    this.isAiming = false;
    this.mouseDownLeft = false;
    this.mouseDownRight = false;
    this.clearMatchObjects();
    this.matchGroup.visible = false;
    this.lobbyGroup.visible = false;
    this.onboardingGroup.visible = false;
    this.splashGroup.visible = true;

    if (!this.splashBuilt) {
      this.buildSplashScene();
      this.splashBuilt = true;
    }
    this.applySplashThemeVisuals();
  }

  private buildSplashScene() {
    while (this.splashGroup.children.length > 0) {
      this.splashGroup.remove(this.splashGroup.children[0]);
    }
    while (this.classicSplashGroup.children.length > 0) {
      this.classicSplashGroup.remove(this.classicSplashGroup.children[0]);
    }
    while (this.christmasSplashGroup.children.length > 0) {
      this.christmasSplashGroup.remove(this.christmasSplashGroup.children[0]);
    }
    this.splashGroup.add(this.classicSplashGroup, this.christmasSplashGroup);
    this.splashJumpers = [];
    this.splashClouds = [];
    this.splashPlane = null;

    this.buildClassicSplashScene();
    this.buildChristmasSplashScene();
  }

  private buildClassicSplashScene() {
    // Bright tropical high-altitude sunlight
    const hemi = new THREE.HemisphereLight(0xe0f2fe, 0x365314, 1.05);
    const sun = new THREE.DirectionalLight(0xfff7ed, 2.3);
    sun.position.set(35, 70, 25);
    const rim = new THREE.DirectionalLight(0x38bdf8, 0.9);
    rim.position.set(-25, 20, -40);
    this.classicSplashGroup.add(hemi, sun, rim);

    // Distant Sunlit Ocean
    const ocean = new THREE.Mesh(
      new THREE.PlaneGeometry(1600, 1600),
      new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.35, metalness: 0.15 })
    );
    ocean.rotation.x = -Math.PI / 2;
    ocean.position.set(0, -108, -90);
    this.classicSplashGroup.add(ocean);

    // Bermuda Island Aerial Silhouette Below
    const beach = new THREE.Mesh(
      new THREE.CylinderGeometry(165, 175, 4, 48),
      new THREE.MeshStandardMaterial({ color: 0xd6c08d, roughness: 0.9 })
    );
    beach.position.set(0, -106.5, -90);
    this.classicSplashGroup.add(beach);

    const island = new THREE.Mesh(
      new THREE.CylinderGeometry(152, 160, 5, 48),
      new THREE.MeshStandardMaterial({ color: 0x4d7c0f, roughness: 0.88 })
    );
    island.position.set(0, -105.5, -90);
    this.classicSplashGroup.add(island);

    // Winding River across Bermuda
    const riverMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.25, metalness: 0.2 });
    for (let i = -5; i <= 5; i++) {
      const seg = new THREE.Mesh(new THREE.BoxGeometry(16, 0.8, 32), riverMat);
      seg.position.set(-26 + Math.sin(i * 0.55) * 18, -102.7, -90 + i * 24);
      seg.rotation.y = Math.cos(i * 0.55) * 0.35;
      this.classicSplashGroup.add(seg);
    }

    // Aerial Road Strips & Compound Rooftops (Clock Tower / Pochinok / Factory look)
    const roadMat = new THREE.MeshStandardMaterial({ color: 0x3f3f46, roughness: 0.9 });
    const roadA = new THREE.Mesh(new THREE.BoxGeometry(6.5, 0.5, 220), roadMat);
    roadA.position.set(22, -102.7, -90);
    roadA.rotation.y = 0.28;
    const roadB = new THREE.Mesh(new THREE.BoxGeometry(200, 0.5, 5.5), roadMat);
    roadB.position.set(5, -102.7, -85);
    roadB.rotation.y = -0.18;
    this.classicSplashGroup.add(roadA, roadB);

    const roofColors = [0xd97706, 0xb91c1c, 0x71717a, 0xe4e4e7];
    for (let i = 0; i < 36; i++) {
      const ang = (i / 36) * Math.PI * 2 + (i % 3) * 0.2;
      const dist = 24 + (i % 5) * 20;
      const bw = 6 + (i % 4) * 3.5;
      const bd = 5 + ((i + 1) % 3) * 3.5;
      const bh = 3.5 + (i % 4) * 2.2;
      const bldg = new THREE.Mesh(
        new THREE.BoxGeometry(bw, bh, bd),
        new THREE.MeshStandardMaterial({
          color: roofColors[i % roofColors.length],
          roughness: 0.8,
        })
      );
      bldg.position.set(Math.cos(ang) * dist, -103 + bh / 2, -90 + Math.sin(ang) * dist);
      bldg.rotation.y = ang * 0.5;
      this.classicSplashGroup.add(bldg);
    }

    // Drifting High-Altitude Clouds
    const cloudMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    for (let i = 0; i < 22; i++) {
      const cloud = new THREE.Mesh(new THREE.SphereGeometry(6 + (i % 4) * 3.2, 10, 8), cloudMat);
      cloud.scale.set(2.3, 0.48, 1.4);
      const bx = -75 + (i * 17) % 150;
      const by = -48 - (i % 5) * 9;
      const bz = -14 - (i * 11) % 95;
      cloud.position.set(bx, by, bz);
      this.classicSplashGroup.add(cloud);
      this.splashClouds.push({ mesh: cloud, baseX: bx, speedZ: 0.8 + (i % 3) * 0.35 });
    }

    // Cargo Plane flying upper-right over Bermuda
    this.splashPlane = createPlaneModel();
    this.splashPlane.group.position.set(16, 12, -28);
    this.splashPlane.group.rotation.set(0.08, -0.68, -0.14);
    this.splashPlane.group.scale.setScalar(0.55);
    this.classicSplashGroup.add(this.splashPlane.group);

    // Hero Left-Foreground Skydiver (inspired by screenshot drop pose)
    const heroRig = createCharacterModel('kael');
    updateGearVisuals(heroRig, 2, 0, 2);
    heroRig.root.position.set(-2.3, 1.4, 3.8);
    heroRig.root.rotation.set(0.32, 2.35, -0.18);
    heroRig.root.scale.setScalar(1.12);
    this.classicSplashGroup.add(heroRig.root);
    this.splashJumpers.push({
      rig: heroRig,
      baseX: -2.3,
      baseY: 1.4,
      baseZ: 3.8,
      speedY: 0,
      swayPhase: 0,
      isSkydiver: true,
    });

    // 14 Animated Falling Parachutists dropping onto Bermuda
    const charPool: CharacterId[] = ['kael', 'valk', 'krono'];
    const chuteSpots: Array<[number, number, number, number]> = [
      [5.5, 4, -10, 0.95],
      [-8.5, 8, -16, 0.9],
      [11.5, -2, -20, 0.88],
      [-14, 1, -26, 0.85],
      [2.2, 11, -24, 0.86],
      [-5.2, -9, -18, 0.92],
      [16.5, 7, -30, 0.82],
      [-19, 12, -34, 0.8],
      [7.8, -14, -28, 0.84],
      [-1.5, -18, -32, 0.8],
      [21, -8, -38, 0.78],
      [-23, -12, -40, 0.76],
      [13, 16, -42, 0.75],
      [-11, 17, -45, 0.74],
    ];

    chuteSpots.forEach(([sx, sy, sz, sc], idx) => {
      const rig = createCharacterModel(charPool[idx % charPool.length]);
      rig.root.position.set(sx, sy, sz);
      rig.root.scale.setScalar(sc);
      rig.root.rotation.y = (idx % 2 === 0 ? 1 : -1) * 0.45;
      this.classicSplashGroup.add(rig.root);
      this.splashJumpers.push({
        rig,
        baseX: sx,
        baseY: sy,
        baseZ: sz,
        speedY: 2.3 + (idx % 4) * 0.55,
        swayPhase: idx * 0.85,
        isSkydiver: false,
      });
    });
  }

  private buildChristmasSplashScene() {
    this.xmasCharacters = [];
    this.xmasOrnaments = [];
    this.xmasGiftMeshes = [];
    this.xmasBonfireEmbers = [];
    this.xmasSnowballs = [];
    this.xmasSnowBursts = [];
    this.xmasTreeGroup = null;
    this.xmasGroundMesh = null;
    this.xmasSnowParticles = null;

    // Cozy Starlit Winter Lighting + Warm Hearth Glow
    const hemi = new THREE.HemisphereLight(0x93c5fd, 0xcbd5e1, 1.0);
    const moon = new THREE.DirectionalLight(0xe0f2fe, 1.4);
    moon.position.set(-16, 26, 14);
    moon.castShadow = true;
    const warmTreeLight = new THREE.PointLight(0xfbbf24, 3.8, 16);
    warmTreeLight.position.set(0, 3.4, -1.6);
    const hearthLight = new THREE.PointLight(0xf97316, 3.4, 14);
    hearthLight.position.set(-2.9, 1.2, 1.4);
    this.christmasSplashGroup.add(hemi, moon, warmTreeLight, hearthLight);

    // Night Sky Stars
    const starCount = 240;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const dist = 35 + Math.random() * 55;
      starPos[i * 3] = Math.cos(ang) * dist;
      starPos[i * 3 + 1] = 10 + Math.random() * 34;
      starPos[i * 3 + 2] = Math.sin(ang) * dist - 15;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const stars = new THREE.Points(
      starGeo,
      new THREE.PointsMaterial({ color: 0xe0f2fe, size: 0.28, transparent: true, opacity: 0.85 })
    );
    this.christmasSplashGroup.add(stars);

    // Rolling Snowy Clearing Ground
    const snowGeo = new THREE.CircleGeometry(65, 48, 0, Math.PI * 2);
    const snowMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.92, metalness: 0.02 });
    const ground = new THREE.Mesh(snowGeo, snowMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.christmasSplashGroup.add(ground);
    this.xmasGroundMesh = ground;

    // Gentle Snow Drifts around perimeter
    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2;
      const r = 14 + (i % 3) * 6;
      const hill = new THREE.Mesh(
        new THREE.SphereGeometry(4.2 + (i % 3) * 1.6, 14, 10),
        snowMat
      );
      hill.scale.set(1.7, 0.36, 1.3);
      hill.position.set(Math.cos(ang) * r, -0.35, Math.sin(ang) * r - 2);
      hill.receiveShadow = true;
      this.christmasSplashGroup.add(hill);
    }

    // Ring of Snow-Dusted Pine Trees
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.9 });
    const pineMat = new THREE.MeshStandardMaterial({ color: 0x14532d, roughness: 0.85 });
    const snowCapMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.92 });
    for (let i = 0; i < 20; i++) {
      const ang = (i / 20) * Math.PI * 2;
      if (Math.sin(ang) > 0.65 && Math.abs(Math.cos(ang)) < 0.55) continue; // Keep camera view open
      const dist = 10.5 + (i % 3) * 3.4;
      const px = Math.cos(ang) * dist;
      const pz = Math.sin(ang) * dist - 1.5;
      const pine = new THREE.Group();
      pine.position.set(px, 0, pz);
      const scale = 0.82 + (i % 4) * 0.24;
      pine.scale.setScalar(scale);

      const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 1.2, 8), trunkMat);
      tr.position.y = 0.6;
      pine.add(tr);
      for (let tier = 0; tier < 3; tier++) {
        const cone = new THREE.Mesh(new THREE.ConeGeometry(1.5 - tier * 0.32, 1.9 - tier * 0.2, 9), pineMat);
        cone.position.y = 1.65 + tier * 1.1;
        cone.castShadow = true;
        const cap = new THREE.Mesh(new THREE.ConeGeometry(1.18 - tier * 0.24, 0.55, 9), snowCapMat);
        cap.position.y = cone.position.y + 0.68;
        pine.add(cone, cap);
      }
      this.christmasSplashGroup.add(pine);
    }

    // Cozy Alpine Log Cabin in left-background with warm glowing windows
    const cabin = new THREE.Group();
    cabin.position.set(-7.4, 0, -6.4);
    cabin.rotation.y = 0.52;
    const cabinWalls = new THREE.Mesh(
      new THREE.BoxGeometry(3.8, 2.4, 3.0),
      new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.85 })
    );
    cabinWalls.position.y = 1.2;
    cabinWalls.castShadow = true;
    const roofL = new THREE.Mesh(new THREE.BoxGeometry(2.45, 0.22, 3.45), snowCapMat);
    roofL.position.set(-0.98, 2.86, 0);
    roofL.rotation.z = 0.56;
    const roofR = new THREE.Mesh(new THREE.BoxGeometry(2.45, 0.22, 3.45), snowCapMat);
    roofR.position.set(0.98, 2.86, 0);
    roofR.rotation.z = -0.56;
    const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.4, 0.55), new THREE.MeshStandardMaterial({ color: 0x44403c }));
    chimney.position.set(1.0, 3.4, -0.6);
    const glowWinMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.8,
    });
    [-0.95, 0.95].forEach((wx) => {
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.72, 0.08), glowWinMat);
      win.position.set(wx, 1.35, 1.52);
      cabin.add(win);
    });
    cabin.add(cabinWalls, roofL, roofR, chimney);
    this.christmasSplashGroup.add(cabin);

    // Grand Glowing Christmas Tree (clickable!)
    const tree = new THREE.Group();
    tree.position.set(0, 0, -1.6);
    const treeTrunk = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 1.1, 10), trunkMat);
    treeTrunk.position.y = 0.55;
    tree.add(treeTrunk);
    const treeGreen = new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.75 });
    for (let t = 0; t < 4; t++) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(2.25 - t * 0.42, 1.9 - t * 0.15, 14), treeGreen);
      cone.position.y = 1.65 + t * 1.12;
      cone.castShadow = true;
      tree.add(cone);
    }
    // Glowing Golden Star Topper
    const starMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xfacc15,
      emissiveIntensity: 2.2,
      roughness: 0.2,
    });
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), starMat);
    star.position.y = 6.15;
    tree.add(star);
    this.xmasOrnaments.push({ mesh: star, baseHex: 0xfacc15, phase: 0 });

    // Glowing Baubles & String Bulbs Spiraling the Tree
    const ornamentColors = [0xef4444, 0xfacc15, 0x38bdf8, 0xa855f7, 0x22c55e];
    for (let b = 0; b < 32; b++) {
      const frac = b / 32;
      const h = 1.2 + frac * 4.4;
      const rad = THREE.MathUtils.lerp(1.98, 0.48, frac);
      const ang = frac * Math.PI * 10;
      const hex = ornamentColors[b % ornamentColors.length];
      const bMat = new THREE.MeshStandardMaterial({
        color: hex,
        emissive: hex,
        emissiveIntensity: 1.1,
        roughness: 0.25,
      });
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), bMat);
      bulb.position.set(Math.cos(ang) * rad, h, Math.sin(ang) * rad);
      tree.add(bulb);
      this.xmasOrnaments.push({ mesh: bulb, baseHex: hex, phase: b * 0.45 });
    }
    this.christmasSplashGroup.add(tree);
    this.xmasTreeGroup = tree;

    // Wrapped Christmas Gift Boxes under the Tree
    const giftSpecs: Array<[number, number, number, number, number, number]> = [
      [-1.15, 0.28, -0.55, 0.62, 0xdc2626, 0xfacc15],
      [1.2, 0.24, -0.7, 0.54, 0x2563eb, 0xf8fafc],
      [-0.4, 0.22, -0.15, 0.48, 0x16a34a, 0xfbbf24],
      [0.65, 0.32, -0.25, 0.68, 0x9333ea, 0xfde047],
      [-1.55, 0.2, -1.5, 0.45, 0xf59e0b, 0xdc2626],
      [1.65, 0.22, -1.45, 0.5, 0x0ea5e9, 0xfef08a],
    ];
    giftSpecs.forEach(([gx, gy, gz, gs, boxCol, ribCol]) => {
      const gift = new THREE.Group();
      gift.position.set(gx, gy, gz);
      gift.rotation.y = gx * 0.7;
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(gs, gs * 0.85, gs),
        new THREE.MeshStandardMaterial({ color: boxCol, roughness: 0.55 })
      );
      box.castShadow = true;
      const ribA = new THREE.Mesh(
        new THREE.BoxGeometry(gs + 0.03, gs * 0.88, gs * 0.2),
        new THREE.MeshStandardMaterial({ color: ribCol, roughness: 0.35 })
      );
      const ribB = new THREE.Mesh(
        new THREE.BoxGeometry(gs * 0.2, gs * 0.88, gs + 0.03),
        new THREE.MeshStandardMaterial({ color: ribCol, roughness: 0.35 })
      );
      gift.add(box, ribA, ribB);
      this.christmasSplashGroup.add(gift);
      this.xmasGiftMeshes.push(gift);
    });

    // Cheerful Snowman on the Right Side
    const snowman = new THREE.Group();
    snowman.position.set(3.45, 0, -0.35);
    snowman.rotation.y = -0.48;
    const sBot = new THREE.Mesh(new THREE.SphereGeometry(0.55, 14, 12), snowMat);
    sBot.position.y = 0.5;
    const sMid = new THREE.Mesh(new THREE.SphereGeometry(0.4, 14, 12), snowMat);
    sMid.position.y = 1.25;
    const sHead = new THREE.Mesh(new THREE.SphereGeometry(0.28, 14, 12), snowMat);
    sHead.position.y = 1.82;
    const nose = new THREE.Mesh(
      new THREE.ConeGeometry(0.05, 0.24, 8),
      new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.7 })
    );
    nose.rotation.x = Math.PI / 2;
    nose.position.set(0, 1.82, 0.34);
    const scarf = new THREE.Mesh(
      new THREE.TorusGeometry(0.28, 0.055, 8, 16),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.7 })
    );
    scarf.rotation.x = Math.PI / 2;
    scarf.position.y = 1.56;
    const topHatBrim = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.32, 0.04, 14),
      new THREE.MeshStandardMaterial({ color: 0x18181b })
    );
    topHatBrim.position.y = 2.06;
    const topHatTop = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.22, 0.32, 14),
      new THREE.MeshStandardMaterial({ color: 0x18181b })
    );
    topHatTop.position.y = 2.22;
    snowman.add(sBot, sMid, sHead, nose, scarf, topHatBrim, topHatTop);
    this.christmasSplashGroup.add(snowman);

    // Crackling Campfire on the Left Snow Clearing
    const campfire = new THREE.Group();
    campfire.position.set(-2.9, 0, 1.4);
    const logMat = new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.92 });
    for (let li = 0; li < 4; li++) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.85, 8), logMat);
      log.rotation.z = Math.PI / 2 - 0.16;
      log.rotation.y = (li / 4) * Math.PI;
      log.position.y = 0.14;
      campfire.add(log);
    }
    const fireCore = new THREE.Mesh(
      new THREE.ConeGeometry(0.34, 0.78, 8),
      new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.88 })
    );
    fireCore.position.y = 0.45;
    campfire.add(fireCore);
    for (let ei = 0; ei < 14; ei++) {
      const ember = new THREE.Mesh(
        new THREE.BoxGeometry(0.05, 0.05, 0.05),
        new THREE.MeshBasicMaterial({ color: ei % 2 === 0 ? 0xfef08a : 0xf97316 })
      );
      const ex = -2.9 + (Math.random() - 0.5) * 0.45;
      const ez = 1.4 + (Math.random() - 0.5) * 0.45;
      ember.position.set(ex, 0.35 + Math.random() * 1.4, ez);
      this.christmasSplashGroup.add(ember);
      this.xmasBonfireEmbers.push({
        mesh: ember,
        baseX: ex,
        baseZ: ez,
        speedY: 0.8 + Math.random() * 1.1,
        phase: ei * 0.7,
      });
    }
    this.christmasSplashGroup.add(campfire);

    // Kael + Squad Celebrating in the Snow (all wearing festive 3D Santa hats!)
    const lineup: Array<{ id: CharacterId; x: number; z: number; yaw: number; scale: number; phase: number }> = [
      { id: 'kael', x: -0.25, z: 1.55, yaw: 0.12, scale: 1.08, phase: 0 },
      { id: 'kelly', x: 1.45, z: 0.85, yaw: -0.34, scale: 1.0, phase: 1.2 },
      { id: 'hayato', x: -1.75, z: 0.35, yaw: 0.46, scale: 1.0, phase: 2.3 },
      { id: 'kakashi', x: 2.45, z: -0.75, yaw: -0.62, scale: 0.98, phase: 3.1 },
      { id: 'elgato', x: -1.1, z: 2.15, yaw: 0.32, scale: 0.96, phase: 4.0 },
    ];
    lineup.forEach((entry) => {
      const rig = createCharacterModel(entry.id);
      if (entry.id === 'kael') {
        updateGearVisuals(rig, 1, 0, 1);
      }
      attachSantaHatToRig(rig);
      rig.root.position.set(entry.x, 0, entry.z);
      rig.root.rotation.y = entry.yaw;
      rig.root.scale.setScalar(entry.scale);
      this.christmasSplashGroup.add(rig.root);
      this.xmasCharacters.push({
        rig,
        id: entry.id,
        basePos: new THREE.Vector3(entry.x, 0, entry.z),
        baseYaw: entry.yaw,
        cheerTimer: 0,
        phase: entry.phase,
      });
    });

    // Continuous Falling Snow Particles
    const flakeCount = 700;
    const flakePos = new Float32Array(flakeCount * 3);
    const flakeVel = new Float32Array(flakeCount * 2);
    for (let i = 0; i < flakeCount; i++) {
      flakePos[i * 3] = (Math.random() - 0.5) * 30;
      flakePos[i * 3 + 1] = Math.random() * 16;
      flakePos[i * 3 + 2] = (Math.random() - 0.5) * 26 - 2;
      flakeVel[i * 2] = 1.6 + Math.random() * 2.1; // fall speed
      flakeVel[i * 2 + 1] = (Math.random() - 0.5) * 1.4; // drift phase
    }
    const snowPGeo = new THREE.BufferGeometry();
    snowPGeo.setAttribute('position', new THREE.BufferAttribute(flakePos, 3));
    const snowPts = new THREE.Points(
      snowPGeo,
      new THREE.PointsMaterial({ color: 0xffffff, size: 0.14, transparent: true, opacity: 0.9 })
    );
    this.christmasSplashGroup.add(snowPts);
    this.xmasSnowParticles = snowPts;
    this.xmasSnowVel = flakeVel;
  }

  // --- LOBBY SHOWCASE SETUP (CHRISTMAS WINTER EDITION) ---
  public enterLobby() {
    gameAudio.stopBooyah();
    gameAudio.stopAirborneWind();
    gameAudio.setBattleBusMusic(false, true);
    this.releasePointerLock();
    this.unlockGameKeys();
    this.mode = 'lobby';
    this.isStreetView = false;
    this.isAiming = false;
    this.mouseDownLeft = false;
    this.mouseDownRight = false;
    this.camera.fov = 62;
    this.camera.updateProjectionMatrix();
    this.clearMatchObjects();
    this.splashGroup.visible = false;
    this.onboardingGroup.visible = false;
    this.matchGroup.visible = false;
    this.lobbyGroup.visible = true;

    this.scene.background = new THREE.Color(0x0b162d);
    this.scene.fog = new THREE.FogExp2(0x0b162d, 0.025);

    this.buildLobbyScene();
  }

  public setPaused(paused: boolean) {
    this.paused = paused;
  }

  public setGlooSkin(skinId: GlooSkinId) {
    this.glooSkinId = skinId;
    if (this.mode === 'lobby') {
      this.buildLobbyScene();
    }
  }

  public setEquippedCar(cfg: EquippedCarConfig) {
    this.equippedCar = cfg;
    if (this.mode === 'match' && this.world) {
      this.applyEquippedCarToWorldSupercars();
    }
  }

  private applyEquippedCarToWorldSupercars() {
    if (!this.world) return;
    const { carId, skinId } = this.equippedCar;
    const spec = CAR_MODELS[carId];
    for (const v of this.world.vehicles) {
      if (v.kind !== 'supercar') continue;
      if (v.group.userData?.customSpawned) continue;
      if (v.group.userData?.carId === carId && v.group.userData?.skinId === skinId) continue;
      const custom = createCustomCarModel(carId, skinId);
      custom.group.position.copy(v.group.position);
      custom.group.rotation.copy(v.group.rotation);
      custom.group.userData.carId = custom.carId;
      custom.group.userData.skinId = custom.skinId;
      custom.group.userData.carName = spec.shortName;
      if (v.group.parent) {
        v.group.parent.add(custom.group);
        v.group.parent.remove(v.group);
      } else {
        this.world.group.add(custom.group);
      }
      v.group = custom.group;
      v.wheels = custom.wheels;
    }
  }

  private spawnEmoteCelebrationParticles(
    emoteId: EmoteId,
    originX: number,
    originY: number,
    originZ: number,
    parent: THREE.Object3D
  ) {
    if (emoteId !== 'festa_estelar' && emoteId !== 'booyah_dance' && emoteId !== 'super_saiyan') {
      return;
    }
    const lite = Boolean(this.settings.j2PrimeMode) || this.isLowEndDevice || this.isSoftwareGl;
    const isStarParty = emoteId === 'festa_estelar';
    const confettiColors =
      emoteId === 'super_saiyan'
        ? [0xfde047, 0xfbbf24, 0xf59e0b, 0xffffff]
        : [0xfde047, 0x38bdf8, 0xf472b6, 0x34d399, 0xfb923c, 0xc084fc];

    const confettiCount = isStarParty ? (lite ? 22 : 48) : lite ? 8 : 16;
    const starCount = isStarParty ? (lite ? 8 : 16) : lite ? 4 : 8;

    // Expanding luminous celebration ring on the floor
    if (isStarParty || emoteId === 'super_saiyan') {
      const ringMat = new THREE.MeshBasicMaterial({
        color: emoteId === 'super_saiyan' ? 0xfbbf24 : 0xfde047,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(this.emoteRingGeo, ringMat);
      ring.position.set(originX, originY + 0.06, originZ);
      parent.add(ring);
      this.emoteParticles.push({
        mesh: ring,
        parent,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: 0,
        rz: 0,
        gravity: 0,
        life: 1.1,
        maxLife: 1.1,
        kind: 'ring',
      });
    }

    // Bursting tumbling 3D confetti strips
    for (let i = 0; i < confettiCount; i++) {
      const color = confettiColors[i % confettiColors.length];
      const mat = new THREE.MeshBasicMaterial({
        color,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 1,
      });
      const mesh = new THREE.Mesh(this.confettiGeo, mat);
      const angle = (i / confettiCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
      const speed = (isStarParty ? 1.45 : 0.95) + Math.random() * 1.9;
      mesh.position.set(
        originX + Math.cos(angle) * 0.25,
        originY + 1.1 + Math.random() * 0.45,
        originZ + Math.sin(angle) * 0.25
      );
      mesh.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
      const scale = 0.8 + Math.random() * 0.7;
      mesh.scale.set(scale, scale, 1);
      parent.add(mesh);
      const life = (isStarParty ? 2.6 : 1.7) + Math.random() * 1.1;
      this.emoteParticles.push({
        mesh,
        parent,
        vx: Math.cos(angle) * speed,
        vy: (isStarParty ? 3.4 : 2.3) + Math.random() * 2.2,
        vz: Math.sin(angle) * speed,
        rx: (Math.random() - 0.5) * 9,
        ry: (Math.random() - 0.5) * 9,
        rz: (Math.random() - 0.5) * 9,
        gravity: 3.1,
        life,
        maxLife: life,
        kind: 'confetti',
      });
    }

    // Rising orbiting golden 3D stars
    for (let i = 0; i < starCount; i++) {
      const color = i % 3 === 0 ? 0xfef08a : i % 3 === 1 ? 0x7dd3fc : 0xfbbf24;
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.95,
      });
      const mesh = new THREE.Mesh(this.emoteStarGeo, mat);
      const orbitAngle = (i / starCount) * Math.PI * 2;
      const orbitRadius = 0.55 + Math.random() * 0.75;
      mesh.position.set(
        originX + Math.cos(orbitAngle) * orbitRadius,
        originY + 0.35 + (i % 4) * 0.25,
        originZ + Math.sin(orbitAngle) * orbitRadius
      );
      parent.add(mesh);
      const life = (isStarParty ? 3.2 : 2.0) + Math.random() * 0.9;
      this.emoteParticles.push({
        mesh,
        parent,
        vx: 0,
        vy: 0.85 + Math.random() * 0.75,
        vz: 0,
        rx: 2.5,
        ry: 4.5,
        rz: 1.5,
        gravity: 0,
        life,
        maxLife: life,
        kind: 'star',
        orbitAngle,
        orbitRadius,
        baseX: originX,
        baseZ: originZ,
      });
    }

    // Hard cap particle count for ultra-weak ARM32 phones
    const maxTotal = lite ? 48 : 110;
    while (this.emoteParticles.length > maxTotal) {
      const old = this.emoteParticles.shift();
      if (old) {
        old.parent.remove(old.mesh);
        (old.mesh.material as THREE.Material).dispose();
      }
    }
  }

  private updateEmoteParticles(dt: number) {
    if (this.emoteParticles.length === 0) return;
    for (let i = this.emoteParticles.length - 1; i >= 0; i--) {
      const p = this.emoteParticles[i];
      p.life -= dt;
      if (p.life <= 0) {
        p.parent.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.emoteParticles.splice(i, 1);
        continue;
      }
      const progress = 1 - p.life / p.maxLife;
      const mat = p.mesh.material as THREE.MeshBasicMaterial;
      if (p.kind === 'ring') {
        const s = 1 + progress * 3.8;
        p.mesh.scale.set(s, s, 1);
        mat.opacity = Math.max(0, (1 - progress) * 0.85);
      } else if (p.kind === 'star') {
        p.orbitAngle = (p.orbitAngle ?? 0) + dt * 2.9;
        const r = (p.orbitRadius ?? 0.8) + progress * 0.38;
        p.mesh.position.x = (p.baseX ?? 0) + Math.cos(p.orbitAngle) * r;
        p.mesh.position.z = (p.baseZ ?? 0) + Math.sin(p.orbitAngle) * r;
        p.mesh.position.y += p.vy * dt;
        p.mesh.rotation.x += p.rx * dt;
        p.mesh.rotation.y += p.ry * dt;
        const pulse = 0.85 + Math.sin(progress * Math.PI * 6) * 0.25;
        p.mesh.scale.setScalar(pulse * Math.min(1, p.life * 1.4));
        mat.opacity = Math.max(0, Math.min(1, (1 - progress) * 1.35));
      } else {
        p.vy -= p.gravity * dt;
        // Air drag so confetti flutters gracefully
        p.vx *= Math.max(0, 1 - dt * 1.3);
        p.vz *= Math.max(0, 1 - dt * 1.3);
        p.mesh.position.x += p.vx * dt + Math.sin(p.life * 6 + i) * dt * 0.35;
        p.mesh.position.y = Math.max(0.05, p.mesh.position.y + p.vy * dt);
        p.mesh.position.z += p.vz * dt;
        p.mesh.rotation.x += p.rx * dt;
        p.mesh.rotation.y += p.ry * dt;
        p.mesh.rotation.z += p.rz * dt;
        mat.opacity = Math.max(0, Math.min(1, p.life / (p.maxLife * 0.45)));
      }
    }
  }

  private clearEmoteParticles() {
    for (const p of this.emoteParticles) {
      p.parent.remove(p.mesh);
      (p.mesh.material as THREE.Material).dispose();
    }
    this.emoteParticles = [];
  }

  public triggerEmote(emoteId: EmoteId) {
    const spec = EMOTES.find((e) => e.id === emoteId);
    this.activeEmoteId = emoteId;
    this.activeEmoteTimer = spec ? spec.duration : 3.5;
    this.activeEmoteElapsed = 0;
    if (this.mode === 'lobby') {
      const localActor = this.lobbyActors.find((a) => a.isLocal);
      const pos = localActor ? localActor.rig.root.position : new THREE.Vector3(0, 0, 0);
      this.spawnEmoteCelebrationParticles(emoteId, pos.x, pos.y, pos.z, this.lobbyGroup);
    } else if (this.mode === 'match') {
      this.spawnEmoteCelebrationParticles(emoteId, this.playerX, this.playerY, this.playerZ, this.scene);
      if (this.onlineBridge) {
        // Force immediate state broadcast so remote players see the emote right away
        this.netStateTimer = 999;
      }
    }
    gameAudio.playEmoteSfx(emoteId);
  }

  public setLobbySelection(characterId: CharacterId, weaponId: WeaponId, skinId: WeaponSkinId) {
    this.lobbyCharacterId = characterId;
    this.lobbyWeaponId = weaponId;
    this.lobbySkinId = skinId;
    gameAudio.setPlayerPersona(characterId);
    if (this.mode === 'lobby') {
      this.rebuildLobbyAvatar();
    }
  }

  public setElGatoOutfit() {
    if (this.mode === 'lobby' && this.lobbyCharacterId === 'elgato') {
      this.rebuildLobbyAvatar();
    }
  }

  public setLobbyParty(members: OnlineRoomPlayer[], localUid: string | null, hostUid: string | null) {
    this.lobbyPartyMembers = members;
    this.lobbyLocalUid = localUid;
    this.lobbyHostUid = hostUid;
    if (this.mode === 'lobby') {
      this.rebuildLobbyAvatar();
    }
  }

  public triggerRemoteLobbyEmote(uid: string, emoteId: EmoteId) {
    const actor = this.lobbyActors.find((a) => a.uid === uid && !a.isLocal);
    if (!actor) return;
    const spec = EMOTES.find((e) => e.id === emoteId);
    actor.emoteId = emoteId;
    actor.emoteTimer = spec ? spec.duration : 3.5;
    actor.emoteElapsed = 0;
    const pos = actor.rig.root.position;
    this.spawnEmoteCelebrationParticles(emoteId, pos.x, pos.y, pos.z, this.lobbyGroup);
    gameAudio.playEmoteSfx(emoteId);
  }

  private disposeLobbyActors() {
    for (const actor of this.lobbyActors) {
      actor.rig.root.userData.disposed = true;
      this.lobbyGroup.remove(actor.rig.root);
      this.lobbyGroup.remove(actor.haloRing);
      actor.nameSprite.material.map?.dispose();
      actor.nameSprite.material.dispose();
      actor.haloRing.geometry.dispose();
      actor.haloMat.dispose();
    }
    this.lobbyActors = [];
    for (const obj of this.lobbySlotPads) {
      this.lobbyGroup.remove(obj);
      if (obj instanceof THREE.Sprite) {
        obj.material.map?.dispose();
        obj.material.dispose();
      } else if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        (obj.material as THREE.Material).dispose();
      }
    }
    this.lobbySlotPads = [];
  }

  private buildLobbyScene() {
    this.disposeLobbyActors();
    while (this.lobbyGroup.children.length > 0) {
      this.lobbyGroup.remove(this.lobbyGroup.children[0]);
    }
    this.lobbyEmbers = [];
    this.lobbyXmasOrnaments = [];
    this.lobbySnowParticles = null;
    this.lobbySnowVel = null;

    // Cozy Starlit Christmas Lobby Lighting + Warm Hearth & Tree Glow
    const hemi = new THREE.HemisphereLight(0xbae6fd, 0xcbd5e1, 1.12);
    const keyLight = new THREE.DirectionalLight(0xfff1d6, 2.1);
    keyLight.position.set(4.5, 8.5, 6);
    const liteLobby = Boolean(this.settings.j2PrimeMode) || this.isLowEndDevice || this.isSoftwareGl;
    keyLight.castShadow = !liteLobby && !this.settings.showTouchControls;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.bias = -0.0005;

    const treeLight = new THREE.PointLight(0xfbbf24, 4.2, 16);
    treeLight.position.set(0, 3.6, -4.1);

    const hearthLight = new THREE.PointLight(0xf97316, 3.6, 14);
    hearthLight.position.set(-4.1, 1.3, -1.5);

    const rimLight = new THREE.DirectionalLight(0x7dd3fc, 1.25);
    rimLight.position.set(-5, 4.5, -5.5);

    if (liteLobby) {
      // Skip expensive dynamic PointLights in lobby on ARM32 / super-optimized APKs
      hemi.intensity = 1.35;
      keyLight.intensity = 2.35;
      this.lobbyGroup.add(hemi, keyLight);
    } else {
      this.lobbyGroup.add(hemi, keyLight, treeLight, hearthLight, rimLight);
    }

    // Starry Winter Sky Stars
    const starCount = 180;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const ang = ((i * 137.5) % 360) * (Math.PI / 180);
      const dist = 24 + (i % 14) * 2.2;
      starPos[i * 3] = Math.cos(ang) * dist;
      starPos[i * 3 + 1] = 6 + (i % 18) * 1.2;
      starPos[i * 3 + 2] = -Math.abs(Math.sin(ang) * dist) - 4;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    this.lobbyGroup.add(
      new THREE.Points(
        starGeo,
        new THREE.PointsMaterial({ color: 0xe0f2fe, size: 0.22, transparent: true, opacity: 0.85 })
      )
    );

    // Snowy Clearing Ground & Perimeter Snow Drifts
    const snowMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.9, metalness: 0.02 });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(28, 64), snowMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.lobbyGroup.add(floor);

    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2;
      const dist = 12.5 + (i % 3) * 2.5;
      const drift = new THREE.Mesh(new THREE.SphereGeometry(2.6 + (i % 3) * 0.9, 12, 10), snowMat);
      drift.scale.set(1.6, 0.34, 1.2);
      drift.position.set(Math.cos(ang) * dist, -0.22, Math.sin(ang) * dist - 1);
      this.lobbyGroup.add(drift);
    }

    // Ring of Snow-Dusted Pine Trees in Lobby Background
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.9 });
    const pineMat = new THREE.MeshStandardMaterial({ color: 0x14532d, roughness: 0.84 });
    const snowCapMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.92 });
    for (let i = 0; i < 14; i++) {
      const ang = (i / 14) * Math.PI * 2;
      if (Math.sin(ang) > 0.35 && Math.abs(Math.cos(ang)) < 0.72) continue;
      const dist = 8.8 + (i % 3) * 2.4;
      const pine = new THREE.Group();
      pine.position.set(Math.cos(ang) * dist, 0, Math.sin(ang) * dist - 1.5);
      pine.scale.setScalar(0.8 + (i % 3) * 0.22);
      const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.26, 1.1, 8), trunkMat);
      tr.position.y = 0.55;
      pine.add(tr);
      for (let tier = 0; tier < 3; tier++) {
        const cone = new THREE.Mesh(new THREE.ConeGeometry(1.35 - tier * 0.28, 1.75 - tier * 0.16, 9), pineMat);
        cone.position.y = 1.5 + tier * 1.02;
        const cap = new THREE.Mesh(new THREE.ConeGeometry(1.06 - tier * 0.22, 0.48, 9), snowCapMat);
        cap.position.y = cone.position.y + 0.62;
        pine.add(cone, cap);
      }
      this.lobbyGroup.add(pine);
    }

    // Festive Crimson & Gold Holiday Rings around Squad Stage
    const outerRing = new THREE.Mesh(
      new THREE.TorusGeometry(6.8, 0.045, 8, 64),
      new THREE.MeshBasicMaterial({ color: 0xdc2626, transparent: true, opacity: 0.5 })
    );
    outerRing.rotation.x = Math.PI / 2;
    outerRing.position.y = 0.02;
    this.lobbyGroup.add(outerRing);

    const midRing = new THREE.Mesh(
      new THREE.TorusGeometry(3.85, 0.03, 8, 64),
      new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.55 })
    );
    midRing.rotation.x = Math.PI / 2;
    midRing.position.y = 0.03;
    this.lobbyGroup.add(midRing);

    // Wide Main Squad Stage Platform (Frosted Holiday Podium)
    const podiumBase = new THREE.Mesh(
      new THREE.CylinderGeometry(3.1, 3.4, 0.28, 48),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.38, metalness: 0.65 })
    );
    podiumBase.position.y = 0.14;
    podiumBase.receiveShadow = true;
    this.lobbyGroup.add(podiumBase);

    const podiumRing = new THREE.Mesh(
      new THREE.TorusGeometry(3.16, 0.045, 10, 64),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xdc2626, emissiveIntensity: 0.85 })
    );
    podiumRing.rotation.x = Math.PI / 2;
    podiumRing.position.y = 0.28;
    this.lobbyGroup.add(podiumRing);

    // Grand Glowing 3D Christmas Tree & Gifts centered behind the Squad Podium!
    const { group: lobbyTree, ornaments: lobbyOrns } = createChristmasTreeProp(1.12);
    lobbyTree.position.set(0, 0, -4.35);
    this.lobbyGroup.add(lobbyTree);
    this.lobbyXmasOrnaments.push(...lobbyOrns);

    // Cozy Campfire on the Left & Cheerful Snowman on the Right
    const campfire = new THREE.Group();
    campfire.position.set(-4.1, 0, -1.5);
    const logMat = new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.92 });
    for (let li = 0; li < 4; li++) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.8, 8), logMat);
      log.rotation.z = Math.PI / 2 - 0.16;
      log.rotation.y = (li / 4) * Math.PI;
      log.position.y = 0.14;
      campfire.add(log);
    }
    const fireCore = new THREE.Mesh(
      new THREE.ConeGeometry(0.32, 0.72, 8),
      new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.9 })
    );
    fireCore.position.y = 0.42;
    campfire.add(fireCore);
    this.lobbyGroup.add(campfire);

    const lobbySnowman = createSnowmanProp(1.0);
    lobbySnowman.position.set(4.0, 0, -1.5);
    lobbySnowman.rotation.y = -0.55;
    this.lobbyGroup.add(lobbySnowman);

    // Tactical Gloo Wall Showcase & Airdrop Supply Crate flanking rear corners
    const glooShowcase = createGlooWallModel(this.glooTex, this.glooSkinId);
    glooShowcase.position.set(-5.2, 0, -4.8);
    glooShowcase.rotation.y = 0.52;
    this.lobbyGroup.add(glooShowcase);

    const crate = createAirdropModel();
    crate.position.set(5.1, 0, -4.8);
    crate.rotation.y = -0.45;
    if (crate.children[2]) crate.children[2].visible = false;
    this.lobbyGroup.add(crate);

    // Floating Golden Holiday Sparkles
    const liteLobbyFx = Boolean(this.settings.j2PrimeMode) || this.isLowEndDevice || this.settings.showTouchControls;
    const emberCount = liteLobbyFx ? 8 : 22;
    const emberGeo = new THREE.OctahedronGeometry(0.045, 0);
    const emberMat = new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.82 });
    for (let i = 0; i < emberCount; i++) {
      const em = new THREE.Mesh(emberGeo, emberMat);
      const ang = (i / emberCount) * Math.PI * 2;
      const rad = 2.6 + (i % 4) * 0.95;
      const bx = Math.cos(ang) * rad;
      const bz = Math.sin(ang) * rad - 0.5;
      em.position.set(bx, 0.4 + (i % 5) * 0.75, bz);
      this.lobbyGroup.add(em);
      this.lobbyEmbers.push({
        mesh: em,
        baseX: bx,
        baseZ: bz,
        speedY: 0.35 + (i % 4) * 0.14,
        phase: i * 0.7,
      });
    }

    // Continuous Falling 3D Snow in Lobby (lighter count on mobile / ARM32 phones)
    const lFlakes = liteLobbyFx ? 96 : 420;
    const lPos = new Float32Array(lFlakes * 3);
    const lVel = new Float32Array(lFlakes * 2);
    for (let i = 0; i < lFlakes; i++) {
      lPos[i * 3] = (Math.random() - 0.5) * 24;
      lPos[i * 3 + 1] = Math.random() * 14;
      lPos[i * 3 + 2] = (Math.random() - 0.5) * 20 - 2;
      lVel[i * 2] = 1.4 + Math.random() * 1.8;
      lVel[i * 2 + 1] = (Math.random() - 0.5) * 1.4;
    }
    const lSnowGeo = new THREE.BufferGeometry();
    lSnowGeo.setAttribute('position', new THREE.BufferAttribute(lPos, 3));
    const lSnowPts = new THREE.Points(
      lSnowGeo,
      new THREE.PointsMaterial({ color: 0xffffff, size: 0.12, transparent: true, opacity: 0.88 })
    );
    this.lobbyGroup.add(lSnowPts);
    this.lobbySnowParticles = lSnowPts;
    this.lobbySnowVel = lVel;

    this.rebuildLobbyAvatar();
  }

  private rebuildLobbyAvatar() {
    this.disposeLobbyActors();

    type PartyEntry = {
      uid: string;
      name: string;
      characterId: CharacterId;
      weaponId: WeaponId;
      skinId: WeaponSkinId;
      isLocal: boolean;
      isHost: boolean;
    };

    const rawMembers = this.lobbyPartyMembers;
    const entries: PartyEntry[] = [];

    if (rawMembers.length > 0) {
      // Put local player first/left-center, then all other real room members side-by-side!
      const ordered = [...rawMembers].sort((a, b) => {
        if (a.uid === this.lobbyLocalUid) return -1;
        if (b.uid === this.lobbyLocalUid) return 1;
        if (a.uid === this.lobbyHostUid) return -1;
        if (b.uid === this.lobbyHostUid) return 1;
        return 0;
      });
      for (const m of ordered.slice(0, 6)) {
        const isLocal = Boolean(this.lobbyLocalUid && m.uid === this.lobbyLocalUid);
        entries.push({
          uid: m.uid,
          name: m.name,
          characterId: isLocal ? this.lobbyCharacterId : CHARACTERS[m.characterId] ? m.characterId : 'kael',
          weaponId: isLocal ? this.lobbyWeaponId : WEAPONS[m.weaponId] ? m.weaponId : 'm4a1',
          skinId: isLocal ? this.lobbySkinId : m.skinId || 'default',
          isLocal,
          isHost: m.uid === this.lobbyHostUid,
        });
      }
    }

    if (entries.length === 0) {
      entries.push({
        uid: this.lobbyLocalUid || 'local',
        name: CHARACTERS[this.lobbyCharacterId]?.name || 'Você',
        characterId: this.lobbyCharacterId,
        weaponId: this.lobbyWeaponId,
        skinId: this.lobbySkinId,
        isLocal: true,
        isHost: false,
      });
    }

    // Tight, awesome side-by-side squad formations (no bots!)
    const getSlotTransform = (idx: number, total: number): { x: number; z: number; rotY: number; scale: number } => {
      if (total === 1) {
        return { x: 0, z: 0.12, rotY: 0.08, scale: 1.04 };
      }
      if (total === 2) {
        return idx === 0
          ? { x: -0.78, z: 0.14, rotY: 0.16, scale: 1.02 }
          : { x: 0.78, z: 0.06, rotY: -0.16, scale: 1.02 };
      }
      if (total === 3) {
        if (idx === 0) return { x: 0, z: 0.34, rotY: 0.04, scale: 1.04 };
        if (idx === 1) return { x: -1.32, z: -0.24, rotY: 0.22, scale: 0.98 };
        return { x: 1.32, z: -0.24, rotY: -0.22, scale: 0.98 };
      }
      if (total === 4) {
        const spots = [
          { x: -0.68, z: 0.28, rotY: 0.12, scale: 1.02 },
          { x: 0.72, z: 0.2, rotY: -0.12, scale: 1.02 },
          { x: -1.9, z: -0.36, rotY: 0.26, scale: 0.96 },
          { x: 1.92, z: -0.4, rotY: -0.26, scale: 0.96 },
        ];
        return spots[idx] || spots[0];
      }
      // 5-6 players in room
      const spread = (idx - (total - 1) / 2) * 1.08;
      const backZ = Math.abs(spread) * 0.28;
      return {
        x: spread,
        z: 0.3 - backZ,
        rotY: -spread * 0.11,
        scale: idx < 2 ? 1.0 : 0.94,
      };
    };

    const totalSlots =
      this.lobbyTeamSize === 'squad' ? 4 : this.lobbyTeamSize === 'duo' ? 2 : 1;
    const slotCount = Math.max(entries.length, totalSlots);

    entries.forEach((entry, idx) => {
      const slot = getSlotTransform(idx, slotCount);
      const rig = createCharacterModel(entry.characterId);
      rig.root.position.set(slot.x, 0.28, slot.z);
      rig.root.rotation.y = slot.rotY;
      rig.root.scale.setScalar(slot.scale);
      updateGearVisuals(rig, 2, 0, 2);
      attachSantaHatToRig(rig);

      const wModel = createWeaponModel(entry.weaponId, entry.skinId);
      rig.weaponMount.add(wModel);

      const labelText = entry.isHost ? `★ ${entry.name}` : entry.name;
      const nameSprite = createNameplateSprite(labelText, !entry.isLocal);
      nameSprite.position.set(0, 2.38, 0);
      rig.root.add(nameSprite);

      const haloMat = new THREE.MeshBasicMaterial({
        color: entry.isLocal ? 0xf59e0b : 0x10b981,
        transparent: true,
        opacity: 0.75,
        side: THREE.DoubleSide,
      });
      const haloRing = new THREE.Mesh(new THREE.RingGeometry(0.46, 0.56, 32), haloMat);
      haloRing.rotation.x = -Math.PI / 2;
      haloRing.position.set(slot.x, 0.295, slot.z);

      this.lobbyGroup.add(rig.root);
      this.lobbyGroup.add(haloRing);

      this.lobbyActors.push({
        uid: entry.uid,
        name: entry.name,
        characterId: entry.characterId,
        weaponId: entry.weaponId,
        skinId: entry.skinId,
        isLocal: entry.isLocal,
        isHost: entry.isHost,
        rig,
        nameSprite,
        haloRing,
        haloMat,
        phaseOffset: idx * 1.35,
        emoteId: null,
        emoteTimer: 0,
        emoteElapsed: 0,
      });
    });

    // Empty Duo / Squad Neon Pedestal Pads & "+ CONVIDAR" Indicators
    for (let idx = entries.length; idx < totalSlots; idx++) {
      const slot = getSlotTransform(idx, slotCount);
      const padBase = new THREE.Mesh(
        new THREE.CylinderGeometry(0.56, 0.62, 0.05, 28),
        new THREE.MeshStandardMaterial({
          color: 0x0f172a,
          roughness: 0.4,
          metalness: 0.75,
          transparent: true,
          opacity: 0.85,
        })
      );
      padBase.position.set(slot.x, 0.29, slot.z);

      const padRing = new THREE.Mesh(
        new THREE.RingGeometry(0.48, 0.57, 32),
        new THREE.MeshBasicMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.62,
          side: THREE.DoubleSide,
        })
      );
      padRing.rotation.x = -Math.PI / 2;
      padRing.position.set(slot.x, 0.32, slot.z);

      const inviteSprite = createInviteSlotSprite(
        this.lobbyTeamSize === 'duo' ? '+ CONVIDAR DUO' : `+ VAGA SQUAD ${idx + 1}`
      );
      inviteSprite.position.set(slot.x, 1.32, slot.z);

      this.lobbyGroup.add(padBase, padRing, inviteSprite);
      this.lobbySlotPads.push(padBase, padRing, inviteSprite);
    }
  }

  // --- MATCH INITIALIZATION ---
  public startMatch(
    characterId: CharacterId,
    skinId: WeaponSkinId,
    difficulty: BotDifficulty,
    matchMode: MatchMode,
    onlineBridge?: OnlineMatchBridge | null,
    mapId: MapId = 'bermuda2',
    teamSize: TeamSize = 'solo',
    noBots = false
  ) {
    gameAudio.stopBooyah();
    gameAudio.stopAnnouncer();
    gameAudio.unlock();
    gameAudio.setPlayerPersona(characterId);
    this.lobbyCharacterId = characterId;
    this.lobbySkinId = skinId;
    this.difficulty = difficulty;
    this.matchMode = matchMode;
    this.teamSize = matchMode === 'treinamento' ? 'solo' : teamSize;
    // Guarantee a full 3D island map even if Bermuda #2 USDZ failed or didn't finish loading on mobile
    if (
      mapId === 'bermuda2' &&
      matchMode !== 'gladiadores' &&
      matchMode !== 'treinamento' &&
      !isBermuda2Loaded()
    ) {
      this.mapId = 'bermuda';
      void preloadBermuda2World(this.maxAnisotropy).catch(() => {});
    } else {
      this.mapId = mapId;
    }
    const activeMapId = this.mapId;
    this.isStreetView = false;
    this.isTouchSprinting = false;

    this.splashGroup.visible = false;
    gameAudio.setChristmasMusic(false);
    gameAudio.stopAirborneWind();
    this.onboardingGroup.visible = false;
    this.lobbyGroup.visible = false;
    this.matchGroup.visible = true;
    this.mode = 'match';
    this.isAiming = false;
    this.mouseDownLeft = false;
    this.mouseDownRight = false;
    this.camera.fov = 62;
    this.camera.updateProjectionMatrix();
    this.clearMatchObjects();

    this.onlineBridge = onlineBridge ?? null;
    this.botHostUid = onlineBridge?.botHostUid ?? onlineBridge?.hostUid ?? null;
    this.localPlayerName = onlineBridge?.myName || (CHARACTERS[characterId]?.name ?? 'Sobrevivente');
    this.netStateTimer = 0;
    this.botSyncTimer = 0;
    this.vehSyncTimer = 0;

    const worldSeed = onlineBridge?.zoneSeed || Math.floor(Math.random() * 100000);
    this.matchRng = createSeededRandom(worldSeed);

    const remoteHumans = onlineBridge
      ? onlineBridge.initialPlayers.filter((p) => p.uid !== onlineBridge.myUid)
      : [];
    const groupCap = this.teamSize === 'solo' ? 1 : this.teamSize === 'duo' ? 2 : 4;
    // NEVER spawn fake ALIADO_1 / ally bots! Real teammates come from the room.
    const botCount = noBots
      ? 0
      : matchMode === 'gladiadores'
      ? remoteHumans.length > 0
        ? 0
        : groupCap
      : matchMode === 'treinamento'
      ? 10
      : matchMode === 'blitz'
      ? 30
      : 60;
    this.totalCombatants = 1 + remoteHumans.length + botCount;
    const remoteEnemiesCount =
      this.teamSize === 'solo' || matchMode === 'treinamento'
        ? remoteHumans.length
        : matchMode === 'gladiadores' && onlineBridge && onlineBridge.initialPlayers.length <= 2
        ? remoteHumans.length
        : onlineBridge
        ? (() => {
            const list = onlineBridge.initialPlayers;
            const myIdx = list.findIndex((p) => p.uid === onlineBridge.myUid);
            const myTeam = Math.floor(Math.max(0, myIdx) / groupCap);
            return list.filter((_, idx) => Math.floor(idx / groupCap) !== myTeam).length;
          })()
        : 0;
    this.initialEnemyCount = botCount + remoteEnemiesCount;

    // Outdoor sky & horizon fog
    const quality = this.settings.graphicsQuality ?? (this.settings.showTouchControls ? 'suave' : 'padrao');
    const isMobile = this.settings.showTouchControls || quality === 'suave';
    const isUltra = quality === 'ultra';
    const gladSky =
      this.gladiatorArenaId === 'deserto'
        ? 0xf59e0b
        : this.gladiatorArenaId === 'templo'
        ? 0x0f172a
        : this.gladiatorArenaId === 'fabrica'
        ? 0x334155
        : 0x1e293b;
    const bgHex =
      matchMode === 'gladiadores'
        ? gladSky
        : this.mapId === 'ruina'
        ? 0xd97706
        : this.mapId === 'metropole'
        ? 0x7dd3fc
        : this.mapId === 'sandbox'
        ? 0x60a5fa
        : 0x93c5fd;
    this.scene.background = new THREE.Color(bgHex);
    this.scene.fog = new THREE.FogExp2(
      bgHex,
      matchMode === 'gladiadores' || matchMode === 'treinamento'
        ? isUltra
          ? 0.0014
          : 0.0022
        : isMobile
        ? 0.00082
        : isUltra
        ? 0.00034
        : 0.00045
    );
    this.scene.environment = isMobile ? null : this.envTexture;
    this.renderer.toneMappingExposure = isUltra ? 1.18 : 1.08;

    // Daylight 3-point rig
    const hemi = new THREE.HemisphereLight(0xbae6fd, 0x4d7c0f, isMobile ? 1.15 : isUltra ? 0.92 : 0.78);
    this.matchHemiLight = hemi;
    const sun = new THREE.DirectionalLight(0xfffbeb, isUltra ? 2.15 : 1.85);
    sun.position.set(70, 120, 55);
    if (!this.isSoftwareGl && !isMobile) {
      sun.castShadow = true;
      sun.shadow.mapSize.set(2048, 2048);
      const d = 115;
      sun.shadow.camera.left = -d;
      sun.shadow.camera.right = d;
      sun.shadow.camera.top = d;
      sun.shadow.camera.bottom = -d;
      sun.shadow.camera.near = 10;
      sun.shadow.camera.far = 280;
      sun.shadow.bias = -0.0005;
      sun.shadow.normalBias = 0.02;
    }
    this.sunLight = sun;
    this.matchGroup.add(hemi, sun, sun.target);

    // Build 3D World (Arena Gladiadores, Ilha de Treinamento, or Selected Battle Royale Map) -> Christmas Snow Edition!
    this.world =
      matchMode === 'gladiadores'
        ? buildGladiadoresWorld(this.maxAnisotropy, this.gladiatorArenaId)
        : matchMode === 'treinamento'
        ? buildTreinamentoWorld(this.maxAnisotropy)
        : this.mapId === 'laguna'
        ? buildLagunaWorld(this.maxAnisotropy, worldSeed)
        : this.mapId === 'metropole'
        ? buildMetropoleWorld(this.maxAnisotropy, worldSeed)
        : this.mapId === 'ruina'
        ? buildRuinaWorld(this.maxAnisotropy, worldSeed)
        : this.mapId === 'sandbox'
        ? buildSandboxWorld(this.maxAnisotropy, worldSeed)
        : this.mapId === 'bermuda2'
        ? buildBermuda2World(this.maxAnisotropy, worldSeed)
        : buildIslandWorld(this.maxAnisotropy, worldSeed);

    if (this.mapId !== 'metropole' && this.mapId !== 'ruina' && this.mapId !== 'sandbox') {
      const xmasDecor = applyChristmasThemeToWorld(this.world, {
        mapId: this.mapId,
        matchMode,
        getHeight: (gx, gz) => this.getTerrainHeight(gx, gz, undefined, true),
        waterLevel: this.getWaterLevel(),
      });
      this.matchXmasOrnaments = xmasDecor.ornaments;
    } else {
      this.matchXmasOrnaments = [];
    }

    this.matchGroup.add(this.world.group);
    this.applyEquippedCarToWorldSupercars();
    if (!this.world.ramps) this.world.ramps = [];
    if (!this.world.walkableDecks) this.world.walkableDecks = [];
    this.buildSystem = new FortniteBuildSystem(this.maxAnisotropy);
    this.buildSystem.bindWorldArrays(
      this.world.colliders,
      this.world.ramps,
      this.world.walkableDecks,
      this.world.shootableMeshes
    );
    this.matchGroup.add(this.buildSystem.group);
    this.buildModeActive = false;
    this.buildMats = { wood: 400, iron: 250, steel: 150 };
    this.setupBermudaWeather(true);

    // Reset & mount interactive 3D grass field on snowy outdoor maps (frosted snow-tipped meadow!)
    clearWaterRipples();
    this.camShakeAmount = 0;
    this.playerKnockVx = 0;
    this.playerKnockVz = 0;
    this.physicsVfx = new PhysicsVfxSystem();
    this.matchGroup.add(this.physicsVfx.group);
    this.playerDeathAnimTimer = -1;
    this.playerDeathKind = 'body';
    this.playerBlastTimer = 0;
    this.playerBlastImpactDone = false;

    const superOpt = Boolean(this.settings.j2PrimeMode) || this.isLowEndDevice;
    const hasGrass = matchMode !== 'gladiadores' && !superOpt;
    if (hasGrass) {
      const q = this.settings.graphicsQuality;
      const strictFov = this.isStrictFovEnabled();
      const grassCount = q === 'ultra' ? 12000 : q === 'suave' ? (strictFov ? 900 : 2200) : 7500;
      const grassRadius = q === 'ultra' ? 44 : q === 'suave' ? (strictFov ? 18 : 24) : 36;
      const wLvl = this.getWaterLevel();
      const minGroundY =
        matchMode === 'treinamento'
          ? -0.08
          : this.mapId === 'bermuda2'
          ? wLvl + 2.0
          : wLvl > -500
          ? wLvl + 0.65
          : -10;
      const maxGroundY = 95.0;
      const exclusions = [
        ...this.world.colliders,
        ...(this.world.walkableDecks ?? []),
      ];
      this.grassField = new InteractiveGrassField({
        radius: grassRadius,
        count: grassCount,
        waterLevel: wLvl,
        minGroundY,
        maxGroundY,
        exclusions,
        snowy: true,
        canPlace:
          matchMode === 'treinamento'
            ? (gx, gz) => gx >= -22.5 && gx <= 30.5 && gz >= -37.5 && gz <= -14.5
            : undefined,
        getHeight: (gx, gz) => this.getTerrainHeight(gx, gz, undefined, true),
      });
      this.matchGroup.add(this.grassField.mesh);
    }

    // Safe Zone Glowing Energy Cylinder
    const zoneH = 380;
    const zoneGeo = new THREE.CylinderGeometry(1, 1, zoneH, 64, 1, true);
    const zoneMat = new THREE.MeshBasicMaterial({
      color: 0x3b82f6,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.safeZoneMesh = new THREE.Mesh(zoneGeo, zoneMat);
    this.safeZoneMesh.position.y = zoneH / 2;
    this.safeZoneMesh.visible =
      matchMode !== 'gladiadores' && matchMode !== 'treinamento' && this.mapId !== 'sandbox';
    this.matchGroup.add(this.safeZoneMesh);

    this.spawnWorldSupplyChests();
    this.indexCurrentWorldForFovCulling();

    const isInstantGroundMode =
      matchMode === 'gladiadores' || matchMode === 'treinamento' || this.mapId === 'sandbox';

    // Reset Player Stats
    this.hp = 200;
    this.maxHp = 200;
    this.ep = this.mapId === 'sandbox' ? 200 : 50;
    this.vestLv = this.mapId === 'sandbox' ? 3 : 0;
    this.vestDur = this.mapId === 'sandbox' ? 200 : 0;
    this.helmetLv = this.mapId === 'sandbox' ? 3 : 0;
    this.helmetDur = this.mapId === 'sandbox' ? 200 : 0;
    this.backpackLv = this.mapId === 'sandbox' ? 3 : 0;
    this.medkits = this.mapId === 'sandbox' ? 999 : 1;
    this.glooWallsCount = this.mapId === 'sandbox' ? 999 : 2;
    this.grenadesCount =
      this.mapId === 'sandbox' ? 999 : this.mapId === 'metropole' || this.mapId === 'ruina' ? 3 : 1;
    this.c4Count =
      this.mapId === 'sandbox' ? 999 : this.mapId === 'metropole' || this.mapId === 'ruina' ? 8 : 4;
    this.tremorIntensity = 0;
    this.tremorTimer = 0;
    this.collapseBanner = null;
    this.collapseBannerTimer = 0;
    const defaultMelee =
      this.mapId === 'metropole' || this.mapId === 'ruina' || this.mapId === 'sandbox'
        ? 'marreta'
        : 'katana';
    this.weapons = [
      { id: 'g18', ammoInMag: WEAPONS.g18.magSize, reserveAmmo: 54 },
      null,
      { id: defaultMelee, ammoInMag: 0, reserveAmmo: 0 },
    ];
    this.activeSlot = 0;
    this.isReloading = false;
    this.isHealing = false;
    this.isCrouching = false;
    this.isProne = false;
    this.isAiming = false;
    this.isRampSliding = false;
    this.rampSlideSpeed = 0;
    this.rampSlideVx = 0;
    this.rampSlideVz = 0;
    this.rampLaunchAirborne = false;
    this.wasOnAnyRamp = false;
    this.lastRampFrac = 0;
    this.rampSlideVfxTimer = 0;
    this.rampVisualTilt = 0;
    this.aimAssistTargetId = null;
    this.aimOnTarget = false;
    this.capaPullUpStrength = 0;
    this.capaPullUpTimer = 0;
    this.capaHeadLockTimer = 0;
    this.wasAimEngaging = false;
    this.aimSnapPulseTimer = 0;
    this.aimSnappedTargetId = null;
    this.sprayShotCount = 0;
    this.sprayResetTimer = 0;
    this.touchPlaneClimb = 0;
    this.touchPlaneThrottle = 0;
    this.activeVehicle = null;
    this.activeVehicleSeatIndex = null;
    this.vehicleToast = null;
    this.vehicleToastTimer = 0;
    this.skillActive = false;
    this.skillTimer = 0;
    this.skillCooldownLeft = 0;
    this.kills = 0;
    this.headshots = 0;
    this.killStreak = 0;
    this.firstBloodClaimed = false;
    this.lastKillTime = -999;
    this.lastCapaBannerTime = -999;
    this.gold = 500;
    this.damageDealt = 0;
    this.shotsFired = 0;
    this.shotsHit = 0;
    this.matchDuration = 0;
    this.damageFlash = 0;
    this.killFeed = [];
    this.minimapBlips = [];
    this.soundIndicators = [];
    this.killerName = null;
    this.isDowned = false;
    this.downedHp = 100;
    this.downedMaxHp = 100;
    this.reviveProgress = 0;
    this.squadHelpRequested = false;
    this.squadHelpStatus = null;
    this.chancesLeft = isInstantGroundMode ? 1 : 2;
    this.maxChances = isInstantGroundMode ? 1 : 2;
    this.novoFuturoCount = 0;
    this.isVendingOpen = false;
    this.isElevatorMenuOpen = false;
    this.sandboxCursorUnlocked = false;
    this.finisherTimer = 0;
    this.finisherDuration = 1.45;
    this.finisherTargetBotId = null;
    this.finisherWeaponId = null;
    this.finisherTargetName = null;
    this.finisherPulse = 0;
    this.finisherImpactDone = false;
    this.finisherStageMask = 0;
    this.finisherCamSnap = false;
    this.finisherInWater = false;
    this.abandoned = false;
    this.hasJetpack = this.jetpackEquippedFromShop && matchMode !== 'gladiadores';
    this.jetpackFuel = 100;
    this.jetpackActive = false;
    this.touchJetpackDown = false;
    this.jetpackSfxTimer = 0;
    this.isSwimming = false;
    this.swimSplashTimer = 0;
    this.wheelieSmokeTimer = 0;
    this.kuramaPhase = 'none';
    this.kuramaTimer = 0;
    this.planeSmoking = false;
    this.planeSmokeTimer = 0;
    this.skillCutsceneTimer = 0;
    this.skillCutsceneDuration = 0;
    this.skillCutsceneChar = null;
    this.skillCutsceneApplied = false;
    this.busHornTimer = 1.6;
    this.gladRound = 1;
    this.gladMaxRounds = 5;
    this.gladPlayerWins = 0;
    this.gladEnemyWins = 0;
    this.gladRoundCountdown = 0;
    this.gladRoundBanner = null;
    this.gladRoundBannerTimer = 0;
    this.gladResetTimer = 0;
    this.trainingLastDamage = 0;
    this.trainingDamageWindow = [];
    this.trainingTotalHits = 0;

    // Safe Zone Init
    this.zonePhaseIdx = 0;
    this.zoneTimer = SAFE_ZONE_PHASES[0].wait;
    this.zoneShrinking = false;
    this.zoneStartX = 0;
    this.zoneStartZ = 0;
    const initialZoneR =
      matchMode === 'gladiadores' || matchMode === 'treinamento'
        ? 450
        : this.mapId === 'laguna'
        ? LAGUNA_ISLAND_RADIUS
        : this.mapId === 'metropole'
        ? METROPOLE_RADIUS
        : this.mapId === 'ruina'
        ? RUINA_RADIUS
        : this.mapId === 'sandbox'
        ? SANDBOX_RADIUS
        : this.mapId === 'bermuda2'
        ? BERMUDA2_ISLAND_RADIUS
        : 1550;
    this.zoneCurrentX = 0;
    this.zoneCurrentZ = 0;
    this.zoneCurrentR = initialZoneR;
    this.zoneStartR = initialZoneR;
    const maxOffset =
      this.mapId === 'laguna' ||
      this.mapId === 'metropole' ||
      this.mapId === 'ruina' ||
      this.mapId === 'sandbox'
        ? 140
        : 220;
    this.zoneTargetX = isInstantGroundMode ? 0 : (this.matchRng() - 0.5) * maxOffset;
    this.zoneTargetZ = isInstantGroundMode ? 0 : (this.matchRng() - 0.5) * maxOffset;
    this.zoneTargetR = isInstantGroundMode ? 450 : SAFE_ZONE_PHASES[0].targetRadius;
    this.airdropSpawned1 = isInstantGroundMode;
    this.airdropSpawned2 = isInstantGroundMode;

    // Player 3D Rig (with festive Christmas Santa Hat!)
    this.playerRig = createCharacterModel(characterId);
    attachSantaHatToRig(this.playerRig);
    this.playerRig.root.rotation.order = 'YXZ';
    this.playerRig.root.visible = true;
    this.matchGroup.add(this.playerRig.root);

    // Contact Shadow under Player
    this.playerShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.3, 1.3),
      new THREE.MeshBasicMaterial({ map: this.contactShadowTex, transparent: true, depthWrite: false })
    );
    this.playerShadow.rotation.x = -Math.PI / 2;
    this.matchGroup.add(this.playerShadow);

    if (isInstantGroundMode) {
      this.phase = 'combat';
      this.planeCountdown = 0;
      this.playerCakesAvailable = 0;
      this.playerCakesOpened = 0;
      this.planeCakeNotifications = [];
      this.lastCakeRewardBanner = null;
      this.isGrounded = true;

      if (this.mapId === 'sandbox') {
        this.playerX = 0;
        this.playerY = 0;
        this.playerZ = 22;
        this.playerVy = 0;
        this.camYaw = Math.PI;
        this.playerYaw = Math.PI;
        this.camPitch = 0.08;
        this.hasJetpack = true;
        this.jetpackFuel = 100;
        this.weapons = [
          { id: 'groza', ammoInMag: WEAPONS.groza.magSize, reserveAmmo: 999 },
          { id: 'awm', ammoInMag: WEAPONS.awm.magSize, reserveAmmo: 999 },
          { id: 'marreta', ammoInMag: 0, reserveAmmo: 0 },
        ];
        this.activeSlot = 0;
        updateGearVisuals(this.playerRig, this.vestLv, this.helmetLv, this.backpackLv);
        this.equipWeaponMeshOnPlayer();
        this.collapseBanner = 'SANDBOX: [3] MARRETA · [6] C4 · [X] DETONAR · [Y] RECONSTRUIR';
        this.collapseBannerTimer = 5.0;
        this.spawnBots(6);
      } else if (matchMode === 'treinamento') {
        this.playerX = 0;
        this.playerY = 0;
        this.playerZ = -11;
        this.playerVy = 0;
        this.camYaw = Math.PI;
        this.playerYaw = Math.PI;
        this.camPitch = 0.14;
        this.vestLv = 3;
        this.vestDur = 180;
        this.helmetLv = 3;
        this.helmetDur = 140;
        this.backpackLv = 3;
        this.medkits = 5;
        this.glooWallsCount = 6;
        this.grenadesCount = 4;
        this.weapons = [
          { id: 'm4a1', ammoInMag: WEAPONS.m4a1.magSize, reserveAmmo: 999 },
          { id: 'mp40', ammoInMag: WEAPONS.mp40.magSize, reserveAmmo: 999 },
          { id: 'katana', ammoInMag: 0, reserveAmmo: 0 },
        ];
        this.activeSlot = 0;
        updateGearVisuals(this.playerRig, this.vestLv, this.helmetLv, this.backpackLv);
        this.equipWeaponMeshOnPlayer();
        this.spawnBots(10);
      } else {
        // Gladiadores Instant Arena Setup
        this.spawnBots(botCount);
        this.setupGladiadoresRound(1);
      }
    } else {
      // Plane trajectory (synced across all online room players)
      const planeDist =
        activeMapId === 'laguna' ||
        activeMapId === 'metropole' ||
        activeMapId === 'ruina' ||
        activeMapId === 'sandbox'
          ? 720
          : activeMapId === 'bermuda2'
          ? 1050
          : 1450;
      const planeAlt = 220;
      const angle = onlineBridge?.planeAngle !== undefined ? onlineBridge.planeAngle : this.matchRng() * Math.PI * 2;
      this.planeStart.set(Math.cos(angle) * -planeDist, planeAlt, Math.sin(angle) * -planeDist);
      this.planeEnd.set(Math.cos(angle) * planeDist, planeAlt, Math.sin(angle) * planeDist);
      this.planeYaw = Math.atan2(this.planeEnd.x - this.planeStart.x, this.planeEnd.z - this.planeStart.z);
      this.planeProgress = -0.14;
      this.planeCountdown = 25.0;
      this.planeCountdownTick = 25;
      this.planeDoorsOpenedSoundPlayed = false;
      this.planeExteriorView = false;
      this.cabinLocalX = 0;
      this.cabinLocalZ = -5.5;
      this.cabinLocalY = 0;
      this.cabinLocalVy = 0;
      this.cabinPlayerYaw = this.planeYaw;
      this.playerCakesAvailable = 1;
      this.playerCakesOpened = 0;
      this.bonusCakeDropped = false;
      this.cakeGoldBonus = 0;
      this.cabinBotCakeTimer = 3.2;
      this.planeCakeNotifications = [
        {
          id: 'cake_intro',
          playerName: 'Comissário de Bordo',
          rewardText: 'Bolo de Aniversário liberado! Ande livremente e abra [F]',
        },
      ];
      this.lastCakeRewardBanner = null;

      this.planeModel = createPlaneModel();
      _v1.lerpVectors(this.planeStart, this.planeEnd, this.planeProgress);
      this.planeModel.group.position.copy(_v1);
      this.planeModel.group.rotation.y = this.planeYaw;
      this.planeModel.group.visible = false;
      this.matchGroup.add(this.planeModel.group);

      const cabin = createPlaneCabinModel();
      this.planeCabinGroup = cabin.group;
      this.planeCabinDoor = cabin.rampDoor;
      this.planeCabinStatusMat = cabin.statusLightMat;
      this.planeCabinGroup.position.copy(_v1);
      this.planeCabinGroup.rotation.y = this.planeYaw;

      this.planeCakeMesh = createBirthdayCakeModel();
      this.planeCakeMesh.position.set(0, 0, 4.5);
      this.planeCabinGroup.add(this.planeCakeMesh);
      this.matchGroup.add(this.planeCabinGroup);

      this.phase = 'plane';
      gameAudio.setLobbyMusic(false);
      gameAudio.setBattleBusMusic(true, true);
      this.equipWeaponMeshOnPlayer();
      this.playerX = this.planeStart.x;
      this.playerY = this.planeStart.y;
      this.playerZ = this.planeStart.z;
      this.playerVy = 0;
      this.camYaw = this.planeYaw;
      this.camPitch = 0.25;
      this.spawnBots(botCount);
    }

    if (isInstantGroundMode) {
      gameAudio.setBattleBusMusic(false, true);
    }

    if (onlineBridge) {
      for (const rp of remoteHumans) {
        this.ensureRemotePlayer(rp.uid, rp.name, rp.characterId, rp.weaponId, rp.skinId);
      }
      this.unsubOnline = onlineBridge.subscribe({
        onRemoteState: (st) => this.handleRemoteState(st),
        onRemoteFire: (fire) => this.handleRemoteFire(fire),
        onRemoteGloo: (gl) => this.spawnGlooWallAt(gl.id, gl.x, gl.y, gl.z, gl.yaw, gl.skinId),
        onRemoteGlooDestroy: (id) => this.handleRemoteGlooDestroy(id),
        onRemoteBuildPlace: (piece) => this.handleRemoteBuildPlace(piece),
        onRemoteBuildDamage: (ev) => this.handleRemoteBuildDamage(ev),
        onRemoteBuildExplosion: (ev) => this.handleRemoteBuildExplosion(ev),
        onRemoteSandboxVehicleSpawn: (veh) => this.spawnRemoteSandboxVehicle(veh),
        onRemoteSandboxBuildingSpawn: (bldg) => this.handleRemoteSandboxBuildingSpawn(bldg),
        onRemoteSandboxRampSpawn: (ramp) => this.handleRemoteSandboxRampSpawn(ramp),
        onRemoteSandboxBarrelsSpawn: (items) => this.handleRemoteSandboxBarrelsSpawn(items),
        onRemoteLootPickup: (lootId) => this.handleRemoteLootPickup(lootId),
        onYouWereHit: (hit) => this.damagePlayer(hit.damage, hit.attackerName, hit.isHeadshot, false),
        onPvpEliminated: (ev) => this.handlePvpEliminated(ev),
        onBotHostChanged: (uid) => {
          this.botHostUid = uid;
        },
        onBotsSync: (bots) => this.handleBotsSync(bots),
        onBotFire: (fire) => this.handleBotFire(fire),
        onBotDamaged: (ev) => this.handleBotDamaged(ev),
        onBotKilled: (ev) => this.handleBotKilled(ev),
        onBotRespawn: (ev) => this.handleBotRespawn(ev),
        onVehicleSync: (veh) => this.handleVehicleSync(veh),
        onVehicleRejected: (reason) => this.showVehicleToast(reason),
        onAirdropSpawn: (drop) => this.handleRemoteAirdropSpawn(drop),
        onAirdropLooted: (id) => this.handleRemoteAirdropLooted(id),
        onBarrelExploded: (id) => this.handleRemoteBarrelExploded(id),
        onRemoteGrenade: (gr) => this.handleRemoteGrenade(gr),
        onRemoteLeave: (uid) => this.removeRemotePlayer(uid),
      });
    }

    if (!this.isSoftwareGl) {
      try {
        this.renderer.compile(this.scene, this.camera);
      } catch {
        // Ignore non-fatal mobile WebGL shader precompile errors
      }
    }

    this.publishHud();
  }

  private isBotAuthority(): boolean {
    return !this.onlineBridge || this.botHostUid === this.onlineBridge.myUid;
  }

  private showVehicleToast(msg: string) {
    this.vehicleToast = msg;
    this.vehicleToastTimer = 2.6;
    this.publishHud();
  }

  private clearMatchObjects() {
    if (this.unsubOnline) {
      this.unsubOnline();
      this.unsubOnline = null;
    }
    this.onlineBridge = null;
    this.botHostUid = null;
    this.activeVehicle = null;
    this.activeVehicleSeatIndex = null;
    this.vehicleToast = null;
    this.vehicleToastTimer = 0;
    for (const rp of this.remotePlayers.values()) {
      rp.rig.root.userData.disposed = true;
      rp.nameSprite.material.map?.dispose();
      rp.nameSprite.material.dispose();
    }
    this.remotePlayers.clear();
    if (this.playerRig) this.playerRig.root.userData.disposed = true;
    for (const bot of this.bots) {
      bot.rig.root.userData.disposed = true;
    }

    while (this.matchGroup.children.length > 0) {
      this.matchGroup.remove(this.matchGroup.children[0]);
    }
    this.world?.destructibleSystem?.dispose();
    this.world = null;
    this.sunLight = null;
    this.rainParticles = null;
    this.rainPositions = null;
    this.matchXmasOrnaments = [];
    this.puddlesGroup = null;
    this.bots = [];
    this.glooWalls = [];
    this.grenades = [];
    this.c4Charges = [];
    this.tremorIntensity = 0;
    this.tremorTimer = 0;
    this.collapseBanner = null;
    this.collapseBannerTimer = 0;
    this.airdrops = [];
    this.lootChests = [];
    this.lastChestRewardBanner = null;
    this.chestRewardBannerTimer = 0;
    this.tracers = [];
    this.explosions = [];
    this.smokeParticles = [];
    this.waterBubbles = [];
    if (this.grassField) {
      this.matchGroup.remove(this.grassField.mesh);
      this.grassField.dispose();
      this.grassField = null;
    }
    this.fovCuller.clear();
    if (this.physicsVfx) {
      this.matchGroup.remove(this.physicsVfx.group);
      this.physicsVfx.dispose();
      this.physicsVfx = null;
    }
    if (this.buildSystem) {
      this.matchGroup.remove(this.buildSystem.group);
      this.buildSystem.dispose();
      this.buildSystem = null;
    }
    this.buildModeActive = false;
    this.playerDeathAnimTimer = -1;
    this.playerBlastTimer = 0;
    this.playerBlastImpactDone = false;
    clearWaterRipples();
    this.camShakeAmount = 0;
    this.playerKnockVx = 0;
    this.playerKnockVz = 0;
    this.skillVfxMeshes = [];
    this.kuramaRig = null;
    this.playerRig = null;
    this.planeModel = null;
    this.planeCabinGroup = null;
    this.planeCabinDoor = null;
    this.planeCabinStatusMat = null;
    this.planeCakeMesh = null;
  }

  private isRemoteUidAlly(uid: string): boolean {
    if (!this.onlineBridge) return false;
    if (uid === this.onlineBridge.myUid) return true;
    if (this.matchMode === 'treinamento') return false;
    const list = this.onlineBridge.initialPlayers;
    const myIdx = list.findIndex((p) => p.uid === this.onlineBridge!.myUid);
    const rpIdx = list.findIndex((p) => p.uid === uid);
    if (this.matchMode === 'gladiadores') {
      if (list.length <= 2 || this.teamSize === 'solo') return false;
      const cap = this.teamSize === 'duo' ? 2 : 4;
      return myIdx >= 0 && rpIdx >= 0 && Math.floor(myIdx / cap) === Math.floor(rpIdx / cap);
    }
    if (this.teamSize === 'solo') return false;
    const cap = this.teamSize === 'duo' ? 2 : 4;
    if (myIdx < 0 || rpIdx < 0) return true;
    return Math.floor(myIdx / cap) === Math.floor(rpIdx / cap);
  }

  private ensureRemotePlayer(
    uid: string,
    name: string,
    characterId: CharacterId,
    weaponId: WeaponId,
    skinId?: WeaponSkinId
  ): RemotePlayerActor {
    const existing = this.remotePlayers.get(uid);
    if (existing) return existing;

    const validChar: CharacterId = CHARACTERS[characterId] ? characterId : 'kael';
    const validWeapon: WeaponId = WEAPONS[weaponId] ? weaponId : 'm4a1';
    const initialSkin: WeaponSkinId =
      skinId || this.onlineBridge?.initialPlayers.find((p) => p.uid === uid)?.skinId || 'default';
    const isAlly = this.isRemoteUidAlly(uid);
    const rig = createCharacterModel(validChar);
    attachSantaHatToRig(rig);
    rig.root.rotation.order = 'YXZ';
    rig.weaponMount.add(createWeaponModel(validWeapon, initialSkin));
    updateGearVisuals(rig, 0, 0, 0);

    const hitboxMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 1.85, 0.9),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hitboxMesh.position.y = 0.92;
    hitboxMesh.userData.remoteUid = uid;
    rig.root.add(hitboxMesh);

    const nameSprite = createNameplateSprite(name, isAlly);
    rig.root.add(nameSprite);
    rig.root.visible = false;
    this.matchGroup.add(rig.root);

    const actor: RemotePlayerActor = {
      uid,
      name,
      characterId: validChar,
      rig,
      hitboxMesh,
      nameSprite,
      weaponId: validWeapon,
      skinId: initialSkin,
      x: this.planeStart.x,
      y: this.planeStart.y,
      z: this.planeStart.z,
      targetX: this.planeStart.x,
      targetY: this.planeStart.y,
      targetZ: this.planeStart.z,
      yaw: this.planeYaw,
      targetYaw: this.planeYaw,
      phase: 'plane',
      crouching: false,
      prone: false,
      downed: false,
      aiming: false,
      speed: 0,
      alive: true,
      hp: 200,
      maxHp: 200,
      isAlly,
      recoil: 0,
      muzzleTimer: 0,
      emoteId: null,
      emoteTime: 0,
      vestLv: 0,
      helmetLv: 0,
      backpackLv: 0,
      vehicleId: null,
      seatIndex: null,
      cabinX: 0,
      cabinY: 0,
      cabinZ: -5.5,
      stepTimer: 0.25,
    };
    this.remotePlayers.set(uid, actor);
    return actor;
  }

  private handleRemoteState(st: RemotePlayerState) {
    if (this.onlineBridge && st.uid === this.onlineBridge.myUid) return;
    const actor = this.ensureRemotePlayer(st.uid, st.name, st.characterId, st.weaponId, st.skinId);
    actor.targetX = st.x;
    actor.targetY = st.y;
    actor.targetZ = st.z;
    actor.targetYaw = st.yaw;
    actor.phase = st.phase;
    actor.crouching = st.crouching;
    actor.prone = Boolean(st.prone);
    actor.downed = Boolean(st.downed);
    actor.aiming = st.aiming;
    actor.speed = st.speed;
    const wasAlive = actor.alive;
    actor.alive = st.alive;
    if (wasAlive && !st.alive && actor.phase !== 'plane') {
      actor.deathAnimTimer = 0;
      actor.deathKind = 'body';
    } else if (!wasAlive && st.alive) {
      actor.deathAnimTimer = -1;
      actor.rig.root.visible = true;
    }
    if (Number.isFinite(st.hp)) {
      actor.hp = Math.max(0, Math.min(250, st.hp));
    }

    const nextEmote = (st.emoteId ?? null) as EmoteId | null;
    if (nextEmote && (nextEmote !== actor.emoteId || (st.emoteTime ?? 0) < actor.emoteTime - 0.35)) {
      const dist = Math.hypot(st.x - this.playerX, st.z - this.playerZ);
      if (this.phase === 'plane' || dist < 30) {
        gameAudio.playEmoteSfx(nextEmote);
      }
    }
    actor.emoteId = nextEmote;
    actor.emoteTime = Number.isFinite(st.emoteTime) ? Number(st.emoteTime) : 0;

    if (typeof st.cabinX === 'number') actor.cabinX = st.cabinX;
    if (typeof st.cabinY === 'number') actor.cabinY = st.cabinY;
    if (typeof st.cabinZ === 'number') actor.cabinZ = st.cabinZ;

    actor.vehicleId = st.vehicleId ?? null;
    actor.seatIndex = typeof st.seatIndex === 'number' ? st.seatIndex : null;

    const nextWeapon = st.weaponId && WEAPONS[st.weaponId] ? st.weaponId : actor.weaponId;
    const nextSkin = (st.skinId || actor.skinId) as WeaponSkinId;
    if (nextWeapon !== actor.weaponId || nextSkin !== actor.skinId) {
      actor.weaponId = nextWeapon;
      actor.skinId = nextSkin;
      actor.rig.weaponMount.children = [actor.rig.muzzleFlash];
      actor.rig.weaponMount.add(createWeaponModel(nextWeapon, nextSkin));
    }

    const nextVest = typeof st.vestLv === 'number' ? st.vestLv : actor.vestLv;
    const nextHelm = typeof st.helmetLv === 'number' ? st.helmetLv : actor.helmetLv;
    const nextPack = typeof st.backpackLv === 'number' ? st.backpackLv : actor.backpackLv;
    if (nextVest !== actor.vestLv || nextHelm !== actor.helmetLv || nextPack !== actor.backpackLv) {
      actor.vestLv = nextVest;
      actor.helmetLv = nextHelm;
      actor.backpackLv = nextPack;
      updateGearVisuals(actor.rig, nextVest, nextHelm, nextPack);
    }
  }

  private handleRemoteFire(data: {
    uid: string;
    weaponId: WeaponId;
    sx: number;
    sy: number;
    sz: number;
    ex: number;
    ey: number;
    ez: number;
  }) {
    const actor = this.remotePlayers.get(data.uid);
    if (actor) {
      actor.rig.muzzleFlash.visible = true;
      actor.muzzleTimer = 0.06;
      actor.recoil = 0.5;
    }
    const dist = Math.hypot(data.sx - this.playerX, data.sz - this.playerZ);
    if (dist < 105) {
      const pan = this.getSpatialAudioPan(data.sx, data.sz);
      gameAudio.playGunshot(WEAPONS[data.weaponId] ? data.weaponId : 'm4a1', dist, pan);
      this.minimapBlips.push({ x: data.sx, z: data.sz, type: 'bot_fire', age: 0 });
      this.pushSoundIndicator(
        `shot_${data.uid}`,
        'gunshot',
        data.sx,
        data.sz,
        1 - dist / 105,
        0.9,
        Boolean(actor?.isAlly)
      );
    }
    this.spawnTracer(_v1.set(data.sx, data.sy, data.sz), _v2.set(data.ex, data.ey, data.ez), 0x38bdf8);
    if (!actor?.isAlly) {
      this.maybePlayBulletWhiz(data.sx, data.sy, data.sz, data.ex, data.ey, data.ez);
    }
  }

  private handleBotsSync(syncedBots: SyncedBotState[]) {
    if (this.isBotAuthority()) return;
    for (const sb of syncedBots) {
      const bot = this.bots.find((b) => b.id === sb.i);
      if (!bot) continue;
      if (bot.inPlane && !sb.ip) {
        bot.inPlane = false;
        bot.x = sb.x;
        bot.y = sb.y;
        bot.z = sb.z;
        bot.rig.root.visible = sb.al;
      } else if (!bot.inPlane && sb.ip) {
        bot.inPlane = true;
      }
      bot.netTargetX = sb.x;
      bot.netTargetY = sb.y;
      bot.netTargetZ = sb.z;
      bot.netTargetYaw = sb.yw;
      bot.isCrouching = sb.c;
      bot.isParachuting = sb.p;
      bot.netIsAiming = sb.a;
      this.setBotDownedState(bot, Boolean(sb.d));

      if (sb.w && WEAPONS[sb.w] && bot.weaponId !== sb.w) {
        bot.weaponId = sb.w;
        bot.rig.weaponMount.children = [bot.rig.muzzleFlash];
        bot.rig.weaponMount.add(createWeaponModel(sb.w, 'default'));
      }

      if (bot.alive && !sb.al) {
        bot.alive = false;
        bot.hp = 0;
        this.setBotDownedState(bot, false);
        this.startBotDeathAnim(bot, false, false);
      } else if (!bot.alive && sb.al) {
        this.resetBotAnimState(bot);
        bot.alive = true;
        bot.hp = sb.hp;
        this.setBotDownedState(bot, Boolean(sb.d));
        bot.x = sb.x;
        bot.y = sb.y;
        bot.z = sb.z;
        bot.rig.root.position.set(sb.x, sb.y, sb.z);
        bot.rig.root.visible = true;
      } else if (bot.alive) {
        if (bot.isDowned) {
          bot.downedHp = sb.hp;
        } else {
          bot.hp = sb.hp;
        }
      }
    }
  }

  private handleBotFire(data: {
    botId: string;
    weaponId: WeaponId;
    sx: number;
    sy: number;
    sz: number;
    ex: number;
    ey: number;
    ez: number;
  }) {
    if (this.isBotAuthority()) return;
    const bot = this.bots.find((b) => b.id === data.botId);
    if (bot && bot.alive) {
      bot.rig.muzzleFlash.visible = true;
      bot.muzzleTimer = 0.06;
      bot.recoil = 0.5;
    }
    const dist = Math.hypot(data.sx - this.playerX, data.sz - this.playerZ);
    if (dist < 95) {
      const pan = this.getSpatialAudioPan(data.sx, data.sz);
      gameAudio.playGunshot(WEAPONS[data.weaponId] ? data.weaponId : 'm4a1', dist, pan);
      this.minimapBlips.push({ x: data.sx, z: data.sz, type: 'bot_fire', age: 0 });
      this.pushSoundIndicator(
        `shot_${data.botId}`,
        'gunshot',
        data.sx,
        data.sz,
        1 - dist / 95,
        0.85,
        Boolean(bot?.isAlly)
      );
    }
    this.spawnTracer(
      _v1.set(data.sx, data.sy, data.sz),
      _v2.set(data.ex, data.ey, data.ez),
      bot?.isAlly ? 0x34d399 : 0xfca5a5
    );
    if (!bot?.isAlly) {
      this.maybePlayBulletWhiz(data.sx, data.sy, data.sz, data.ex, data.ey, data.ez);
    }
  }

  private handleBotDamaged(data: {
    botId: string;
    hp: number;
    downed?: boolean;
    attackerUid?: string;
    isHeadshot?: boolean;
    botName?: string;
    weaponName?: string;
  }) {
    const bot = this.bots.find((b) => b.id === data.botId);
    if (bot && bot.alive) {
      if (data.downed && !bot.isDowned) {
        this.setBotDownedState(bot, true);
        bot.downedHp = Math.max(1, data.hp);
        bot.hp = 1;
        const dBot = Math.hypot(bot.x - this.playerX, bot.z - this.playerZ);
        const panBot = this.getSpatialAudioPan(bot.x, bot.z);
        if (bot.isAlly) {
          gameAudio.playDownedSfx(this.teamSize !== 'solo', dBot, panBot, bot.rig.characterId);
        } else {
          gameAudio.playEnemyDownedSfx(dBot, panBot, bot.rig.characterId);
        }
        if (this.onlineBridge && data.attackerUid === this.onlineBridge.myUid) {
          this.callbacks.onKillBanner?.({
            id: `down_${Date.now()}_${Math.random()}`,
            kind: 'down',
            title: 'DEITOU!',
            subtitle: data.isHeadshot
              ? `CAPA! · ${bot.name} · FINALIZE!`
              : `${bot.name} DE QUATRO · FINALIZE!`,
            streak: 0,
            isHeadshot: Boolean(data.isHeadshot),
          });
        }
      } else if (bot.isDowned) {
        bot.downedHp = Math.max(0, data.hp);
      } else {
        bot.hp = Math.max(0, data.hp);
      }
    }
  }

  private handleBotKilled(ev: {
    botId: string;
    killerUid: string;
    killerName: string;
    botName: string;
    weaponName: string;
    isHeadshot: boolean;
    x: number;
    y: number;
    z: number;
  }) {
    const bot = this.bots.find((b) => b.id === ev.botId);
    if (!bot || !bot.alive) return;

    bot.alive = false;
    bot.hp = 0;
    this.setBotDownedState(bot, false);
    const isExp =
      ev.weaponName === 'Explosão' || ev.weaponName === 'Barril' || ev.weaponName === 'Granada';
    this.startBotDeathAnim(bot, ev.isHeadshot, isExp);
    if (this.matchMode === 'treinamento') {
      bot.respawnTimer = bot.isTrainingDummy ? 1.5 : 2.5;
    }

    const amKiller = Boolean(this.onlineBridge && ev.killerUid && ev.killerUid === this.onlineBridge.myUid);
    if (amKiller) {
      this.kills += 1;
      this.hitMarkerState = {
        active: true,
        isHeadshot: ev.isHeadshot,
        isKill: true,
        key: this.hitMarkerState.key + 1,
        timer: 0.24,
      };
      gameAudio.playHitmarker(ev.isHeadshot, true);
      this.registerPlayerKill(ev.botName, ev.weaponName, ev.isHeadshot);
    }

    this.pushKillFeed({
      killer: ev.killerName,
      victim: ev.botName,
      weapon: ev.weaponName,
      isHeadshot: ev.isHeadshot,
      isPlayerKiller: amKiller,
      isPlayerVictim: false,
    });

    if (this.world && this.matchMode !== 'treinamento' && this.matchMode !== 'gladiadores') {
      this.spawnLootChest(ev.x, ev.y, ev.z, ev.botName, 'kill', ev.isHeadshot);
      const med = this.world.loots.find((l) => l.collected && l.category === 'medkit');
      if (med) {
        med.collected = false;
        med.x = ev.x;
        med.y = ev.y;
        med.z = ev.z;
        med.mesh.position.set(ev.x, ev.y, ev.z);
        med.mesh.visible = true;
      }
    }
  }

  private handleBotRespawn(ev: {
    botId: string;
    hp: number;
    maxHp: number;
    x: number;
    y: number;
    z: number;
  }) {
    const bot = this.bots.find((b) => b.id === ev.botId);
    if (!bot) return;
    this.resetBotAnimState(bot);
    bot.alive = true;
    bot.hp = Math.max(1, ev.hp);
    bot.maxHp = Math.max(1, ev.maxHp);
    this.setBotDownedState(bot, false);
    bot.x = ev.x;
    bot.y = ev.y;
    bot.z = ev.z;
    bot.netTargetX = ev.x;
    bot.netTargetY = ev.y;
    bot.netTargetZ = ev.z;
    bot.respawnTimer = 0;
    bot.rig.root.position.set(ev.x, ev.y, ev.z);
    bot.rig.root.visible = true;
    bot.rig.root.updateMatrixWorld(true);
  }

  private handleRemoteBuildPlace(piece: SyncedBuildPiece) {
    if (!this.buildSystem) return;
    if (!this.buildSystem.canPlaceAt(piece.key)) return;
    const placed = this.buildSystem.placePiece(
      piece.type,
      piece.material,
      {
        gx: piece.gx,
        gy: piece.gy,
        gz: piece.gz,
        rotIdx: piece.rotIdx,
        x: piece.x,
        y: piece.y,
        z: piece.z,
        yaw: piece.yaw,
        key: piece.key,
      },
      (x, z, refY) => this.getTerrainHeight(x, z, refY),
      this.getBuildCallbacks(),
      piece.id
    );
    if (placed) {
      const dist = Math.hypot(piece.x - this.playerX, piece.z - this.playerZ);
      if (dist < 42) {
        gameAudio.playEquip(piece.material === 'wood' ? 'katana' : 'marreta');
      }
    }
  }

  private handleRemoteBuildDamage(ev: { id: string; key?: string; damage: number; x?: number; y?: number; z?: number }) {
    if (!this.buildSystem || ev.damage <= 0) return;
    const target = ev.id || ev.key || '';
    if (!target) return;
    this.buildSystem.applyDamage(target, ev.damage, ev.x, ev.y, ev.z, this.getBuildCallbacks());
  }

  private handleRemoteBuildExplosion(ev: { x: number; y: number; z: number; radius: number; maxDmg: number; isC4: boolean }) {
    if (!this.buildSystem) return;
    this.buildSystem.applyExplosion(ev.x, ev.y, ev.z, ev.radius, ev.maxDmg, ev.isC4, this.getBuildCallbacks());
  }

  private spawnRemoteSandboxVehicle(sv: SyncedSandboxVehicle): VehicleEntity | null {
    if (!this.world || !sv.id) return null;
    const existing = this.world.vehicles.find((veh) => veh.id === sv.id);
    if (existing) return existing;

    if (sv.kind === 'motorcycle') {
      const moto = createMotorcycleModel(0xef4444);
      moto.group.position.set(sv.x, sv.y, sv.z);
      moto.group.rotation.y = sv.yaw;
      this.world.group.add(moto.group);
      const ent: VehicleEntity = {
        id: sv.id,
        kind: 'motorcycle',
        x: sv.x,
        y: sv.y,
        z: sv.z,
        yaw: sv.yaw,
        speed: 0,
        hp: sv.hp,
        maxHp: sv.maxHp,
        driverId: null,
        seats: [null, null, null, null],
        group: moto.group,
        wheels: moto.wheels,
        wheeliePivot: moto.wheeliePivot,
        exhaustFlames: moto.exhaustFlames,
      };
      this.world.vehicles.push(ent);
      return ent;
    }

    if (sv.kind === 'plane') {
      const palette: Array<[number, number]> = [
        [0x475569, 0xf59e0b],
        [0x991b1b, 0xfacc15],
        [0x1e3a8a, 0x38bdf8],
        [0x065f46, 0x4ade80],
      ];
      const [body, accent] = palette[this.world.vehicles.length % palette.length];
      const jet = createJetPlaneModel(body, accent);
      jet.group.position.set(sv.x, sv.y, sv.z);
      jet.group.rotation.y = sv.yaw;
      this.world.group.add(jet.group);
      const ent: VehicleEntity = {
        id: sv.id,
        kind: 'plane',
        x: sv.x,
        y: sv.y,
        z: sv.z,
        yaw: sv.yaw,
        speed: 0,
        hp: sv.hp,
        maxHp: sv.maxHp,
        driverId: null,
        seats: [null, null, null, null],
        group: jet.group,
        wheels: jet.wheels,
        propellers: jet.propellers,
        exhaustFlames: jet.exhaustFlames,
      };
      this.world.vehicles.push(ent);
      return ent;
    }

    // Default / supercar (includes Skyline R34, Supra MK4, RX7 FD, Apex Hyper)
    const fallbackCarId: CarModelId = sv.id.includes('skyline_r34')
      ? 'skyline_r34'
      : sv.id.includes('supra_mk4')
      ? 'supra_mk4'
      : sv.id.includes('rx7_fd')
      ? 'rx7_fd'
      : sv.id.includes('apex_hyper')
      ? 'apex_hyper'
      : this.equippedCar.carId;
    const targetCarId: CarModelId = sv.carId && CAR_MODELS[sv.carId] ? sv.carId : fallbackCarId;
    const spec = CAR_MODELS[targetCarId];
    const targetSkinId = sv.skinId || spec.defaultSkinId;
    const car = createCustomCarModel(targetCarId, targetSkinId);
    car.group.userData.carId = car.carId;
    car.group.userData.skinId = car.skinId;
    car.group.userData.carName = spec.shortName;
    car.group.userData.customSpawned = true;
    car.group.position.set(sv.x, sv.y, sv.z);
    car.group.rotation.y = sv.yaw;
    this.world.group.add(car.group);
    const ent: VehicleEntity = {
      id: sv.id,
      kind: 'supercar',
      x: sv.x,
      y: sv.y,
      z: sv.z,
      yaw: sv.yaw,
      speed: 0,
      hp: sv.hp,
      maxHp: sv.maxHp,
      driverId: null,
      seats: [null, null, null, null],
      group: car.group,
      wheels: car.wheels,
    };
    this.world.vehicles.push(ent);
    return ent;
  }

  private handleRemoteSandboxBuildingSpawn(b: SyncedSandboxBuilding) {
    if (!this.world?.destructibleSystem) return;
    if (this.world.destructibleSystem.buildings.some((x) => x.id === b.id)) return;
    this.world.destructibleSystem.addBuilding({
      id: b.id,
      name: b.name,
      x: b.x,
      z: b.z,
      baseY: b.baseY,
      width: b.width,
      depth: b.depth,
      floors: b.floors,
      floorHeight: b.floorHeight,
      style: b.style,
      wallColor: b.wallColor,
      accentColor: b.accentColor,
      snowy: false,
    });
    this.physicsVfx?.spawnDustPuff(b.x, b.baseY + 1.0, b.z, 0xe2e8f0, 3.2);
  }

  private handleRemoteSandboxRampSpawn(r: SyncedSandboxRamp) {
    if (!this.world) return;
    if (!this.world.ramps) this.world.ramps = [];
    const rampKey = r.id;
    if (this.world.group.getObjectByName(rampKey)) return;
    this.world.ramps.push({
      x: r.x,
      z: r.z,
      baseY: r.baseY,
      yaw: r.yaw,
      width: r.width,
      length: r.length,
      height: r.height,
    });
    const rampMesh = new THREE.Mesh(
      new THREE.BoxGeometry(r.width, 0.45, Math.hypot(r.length, r.height)),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.55, metalness: 0.35 })
    );
    rampMesh.name = rampKey;
    rampMesh.position.set(r.x, r.baseY + r.height * 0.5, r.z);
    rampMesh.rotation.order = 'YXZ';
    rampMesh.rotation.y = r.yaw;
    rampMesh.rotation.x = -Math.atan2(r.height, r.length);
    this.world.group.add(rampMesh);
  }

  private handleRemoteSandboxBarrelsSpawn(items: SyncedSandboxBarrelItem[]) {
    if (!this.world) return;
    for (const item of items) {
      if (this.world.barrels.some((b) => b.id === item.id)) continue;
      const mesh = createBarrelModel();
      mesh.position.set(item.x, item.y, item.z);
      this.world.group.add(mesh);
      this.world.barrels.push({
        id: item.id,
        x: item.x,
        y: item.y,
        z: item.z,
        hp: 35,
        exploded: false,
        mesh,
      });
    }
  }

  private handleVehicleSync(sv: SyncedVehicleState) {
    if (!this.world) return;
    let v = this.world.vehicles.find((veh) => veh.id === sv.id);
    if (!v && (sv.kind || sv.id.startsWith('sb_') || sv.id.startsWith('sandbox_'))) {
      const fallbackKind =
        sv.kind ||
        (sv.id.startsWith('sb_moto_')
          ? 'motorcycle'
          : sv.id.startsWith('sandbox_plane_')
          ? 'plane'
          : 'supercar');
      v =
        this.spawnRemoteSandboxVehicle({
          id: sv.id,
          kind: fallbackKind,
          carId: sv.carId,
          skinId: sv.skinId,
          x: sv.x,
          y: sv.y,
          z: sv.z,
          yaw: sv.yaw,
          hp: sv.hp,
          maxHp: sv.maxHp,
        }) || undefined;
    }
    if (!v) return;

    v.seats = [...sv.seats] as [string | null, string | null, string | null, string | null];
    v.driverId = sv.seats[0];
    v.hp = sv.hp;

    const myUid = this.onlineBridge?.myUid;
    const mySeat = myUid ? v.seats.indexOf(myUid) : -1;

    if (mySeat >= 0) {
      const wasEntering = this.activeVehicle !== v;
      this.activeVehicle = v;
      this.activeVehicleSeatIndex = mySeat;
      this.isHealing = false;
      this.activeEmoteId = null;
      if (mySeat === 0) {
        this.isAiming = false;
      }
      if (wasEntering) {
        gameAudio.playPickup();
      }
    } else if (this.activeVehicle === v) {
      this.activeVehicle = null;
      this.activeVehicleSeatIndex = null;
    }

    // Non-driver syncs vehicle transform smoothly from driver updates
    if (mySeat !== 0) {
      const firstSync = v.targetX === undefined;
      v.targetX = sv.x;
      v.targetY = sv.y;
      v.targetZ = sv.z;
      v.targetYaw = sv.yaw;
      v.targetSpeed = sv.speed;
      v.targetWheeliePitch = sv.wheeliePitch ?? 0;
      if (firstSync || Math.hypot(sv.x - v.x, sv.z - v.z) > 28) {
        v.x = sv.x;
        v.y = sv.y;
        v.z = sv.z;
        v.yaw = sv.yaw;
        v.speed = sv.speed;
        v.wheeliePitch = sv.wheeliePitch ?? 0;
        v.group.position.set(v.x, v.y, v.z);
        v.group.rotation.order = 'YXZ';
        v.group.rotation.y = v.yaw;
        if (v.wheeliePivot) {
          v.wheeliePivot.rotation.x = -(v.wheeliePitch ?? 0);
        }
      }
    }
    this.publishHud();
  }

  private handleRemoteAirdropSpawn(drop: { id: string; x: number; z: number }) {
    if (this.airdrops.some((a) => a.id === drop.id)) return;
    const mesh = createAirdropModel();
    mesh.position.set(drop.x, 75, drop.z);
    this.matchGroup.add(mesh);
    this.airdrops.push({
      id: drop.id,
      x: drop.x,
      y: 75,
      z: drop.z,
      landed: false,
      looted: false,
      mesh,
    });
  }

  private handleRemoteAirdropLooted(id: string) {
    const drop = this.airdrops.find((d) => d.id === id);
    if (drop) drop.looted = true;
  }

  private handleRemoteBarrelExploded(id: string) {
    if (!this.world) return;
    const br = this.world.barrels.find((b) => b.id === id);
    if (!br || br.exploded) return;
    br.exploded = true;
    br.mesh.visible = false;
    this.triggerExplosion(br.x, br.y + 0.8, br.z, 9.5, 130, false, false);
  }

  private handleRemoteGrenade(gr: {
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    fuse: number;
  }) {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 10, 10),
      new THREE.MeshStandardMaterial({ color: 0x3f6212, roughness: 0.4, metalness: 0.5 })
    );
    mesh.position.set(gr.x, gr.y, gr.z);
    this.matchGroup.add(mesh);
    this.grenades.push({
      mesh,
      x: gr.x,
      y: gr.y,
      z: gr.z,
      vx: gr.vx,
      vy: gr.vy,
      vz: gr.vz,
      fuse: gr.fuse,
      ownerIsPlayer: false,
    });
  }

  private handleRemoteGlooDestroy(id: string) {
    const gw = this.glooWalls.find((g) => g.id === id);
    if (gw) this.destroyGlooWall(gw, false);
  }

  private handlePvpEliminated(ev: {
    killerUid: string;
    killerName: string;
    victimUid: string;
    victimName: string;
    weaponName: string;
    isHeadshot: boolean;
  }) {
    const victimActor = this.remotePlayers.get(ev.victimUid);
    if (victimActor) {
      const wasAlive = victimActor.alive;
      victimActor.alive = false;
      if (wasAlive) {
        const killerActor = this.remotePlayers.get(ev.killerUid);
        const srcX = ev.killerUid === this.onlineBridge?.myUid ? this.playerX : killerActor?.x;
        const srcZ = ev.killerUid === this.onlineBridge?.myUid ? this.playerZ : killerActor?.z;
        const isExp =
          ev.weaponName === 'Explosão' || ev.weaponName === 'Barril' || ev.weaponName === 'Granada';
        victimActor.deathAnimTimer = 0;
        victimActor.deathKind = isExp ? 'explosion' : ev.isHeadshot ? 'headshot' : 'body';
        victimActor.rig.root.visible = true;
      }
    }
    const amKiller = this.onlineBridge?.myUid === ev.killerUid;
    const amVictim = this.onlineBridge?.myUid === ev.victimUid;
    if (amKiller) {
      this.kills += 1;
      this.hitMarkerState = {
        active: true,
        isHeadshot: ev.isHeadshot,
        isKill: true,
        key: this.hitMarkerState.key + 1,
        timer: 0.25,
      };
      gameAudio.playHitmarker(ev.isHeadshot, true);
      this.registerPlayerKill(ev.victimName, ev.weaponName, ev.isHeadshot);
    }
    this.pushKillFeed({
      killer: ev.killerName,
      victim: ev.victimName,
      weapon: ev.weaponName,
      isHeadshot: ev.isHeadshot,
      isPlayerKiller: amKiller,
      isPlayerVictim: amVictim,
    });
  }

  private handleRemoteLootPickup(lootId: string) {
    if (!this.world || !lootId) return;
    const loot = this.world.loots.find((l) => l.id === lootId);
    if (loot && !loot.collected) {
      loot.collected = true;
      loot.mesh.visible = false;
    }
  }

  private removeRemotePlayer(uid: string) {
    const actor = this.remotePlayers.get(uid);
    if (!actor) return;
    this.matchGroup.remove(actor.rig.root);
    actor.nameSprite.material.map?.dispose();
    actor.nameSprite.material.dispose();
    this.remotePlayers.delete(uid);
  }

  private spawnGlooWallAt(id: string, x: number, y: number, z: number, yaw: number, skinId?: GlooSkinId) {
    if (this.glooWalls.some((g) => g.id === id)) return;
    const mesh = createGlooWallModel(this.glooTex, skinId || this.glooSkinId);
    mesh.position.set(x, y, z);
    mesh.rotation.y = yaw;
    this.matchGroup.add(mesh);

    const colliderMesh = new THREE.Mesh(
      new THREE.BoxGeometry(3.8, 2.4, 0.6),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    colliderMesh.position.set(0, 1.2, 0);
    mesh.add(colliderMesh);

    const gw: ActiveGlooWall = { id, x, y, z, yaw, hp: 260, mesh, colliderMesh };
    colliderMesh.userData.glooId = gw.id;
    this.glooWalls.push(gw);
    gameAudio.playGlooDeploy();
  }

  private spawnBots(count: number) {
    if (count <= 0) return;
    const rng = this.matchRng;
    const charIds: CharacterId[] = ['kael', 'valk', 'krono', 'alok', 'kelly', 'hayato', 'wukong'];
    const botWeaponPool: WeaponId[] = ['m4a1', 'scar', 'ak47', 'ump', 'mp40', 'm1887', 'g18'];
    const shuffledNames = [...BOT_NAMES].sort(() => rng() - 0.5);

    const groupCap = this.teamSize === 'solo' ? 1 : this.teamSize === 'duo' ? 2 : 4;
    const alliesNeeded = 0;

    const maxRadius =
      this.matchMode === 'gladiadores'
        ? 20
        : this.matchMode === 'treinamento'
        ? 30
        : this.mapId === 'laguna'
        ? LAGUNA_ISLAND_RADIUS - 140
        : this.mapId === 'metropole'
        ? METROPOLE_RADIUS - 90
        : this.mapId === 'ruina'
        ? RUINA_RADIUS - 80
        : this.mapId === 'sandbox'
        ? SANDBOX_RADIUS - 110
        : this.mapId === 'bermuda2'
        ? BERMUDA2_ISLAND_RADIUS - 160
        : ISLAND_RADIUS - 80;

    for (let i = 0; i < count; i++) {
      const isAlly = i < alliesNeeded;
      const teamId = isAlly ? 0 : 1 + Math.floor((i - alliesNeeded) / groupCap);
      const isTrainingDummy = this.matchMode === 'treinamento' && i < 4;

      let bx = 0;
      let bz = 0;
      let by = 220;

      if (this.matchMode === 'gladiadores') {
        const laneIndex = isAlly ? i + 1 : i - alliesNeeded;
        const offsetX = (laneIndex - 1) * 4.5;
        bx = offsetX;
        bz = isAlly ? 19 : -19;
        by = 0;
      } else if (this.matchMode === 'treinamento') {
        if (isTrainingDummy) {
          const dummySpots = [-12, -4, 4, 12];
          bx = dummySpots[i % dummySpots.length];
          bz = i % 2 === 0 ? -27 : -32;
          by = 0;
        } else {
          const combatIdx = i - 4;
          bx = -22 + (combatIdx % 3) * 22 + (rng() - 0.5) * 6;
          bz = 6 + Math.floor(combatIdx / 3) * 18 + (rng() - 0.5) * 4;
          by = 0;
        }
      } else {
        for (let attempt = 0; attempt < 8; attempt++) {
          const ang = (i / count) * Math.PI * 2 + (rng() - 0.5) * 0.45 + attempt * 0.35;
          const rad = 22 + rng() * maxRadius;
          bx = Math.cos(ang) * rad;
          bz = Math.sin(ang) * rad;
          if (this.mapId === 'bermuda2') {
            if (this.getTerrainHeight(bx, bz) > -27) break;
          } else if (this.mapId === 'laguna') {
            if (lagunaGroundHeightAt(bx, bz) > 0.25) break;
          } else {
            break;
          }
        }
      }

      const cid = charIds[i % charIds.length];
      const rig = createCharacterModel(cid, {
        overrideColors: isAlly
          ? { primary: 0x065f46, accent: 0x10b981 }
          : isTrainingDummy
          ? { primary: 0x9a3412, accent: 0xfacc15 }
          : {
              primary: i % 2 === 0 ? 0x334155 : 0x475569,
              accent: i % 3 === 0 ? 0xf97316 : 0x06b6d4,
            },
      });
      const weaponId = isTrainingDummy ? 'g18' : botWeaponPool[i % botWeaponPool.length];
      rig.weaponMount.add(createWeaponModel(weaponId, 'default'));

      const vestLv = this.matchMode === 'gladiadores' ? 3 : isTrainingDummy ? 1 : rng() > 0.6 ? 2 : 1;
      const helmetLv = this.matchMode === 'gladiadores' ? 3 : isTrainingDummy ? 1 : rng() > 0.65 ? 2 : 1;
      updateGearVisuals(rig, vestLv, helmetLv, 1);
      attachSantaHatToRig(rig);

      const hitboxMesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.85, 1.85, 0.85),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitboxMesh.position.y = 0.92;
      hitboxMesh.userData.botIndex = i;
      rig.root.add(hitboxMesh);

      const botName = isAlly
        ? `ALIADO_${i + 1}`
        : isTrainingDummy
        ? `ALVO_0${i + 1}`
        : shuffledNames[i % shuffledNames.length];

      let nameSprite: THREE.Sprite | undefined;
      if (isAlly || this.matchMode === 'gladiadores' || isTrainingDummy) {
        nameSprite = createNameplateSprite(botName, isAlly);
        rig.root.add(nameSprite);
      }

      const instantGround = this.matchMode === 'gladiadores' || this.matchMode === 'treinamento';
      const showInCabin = !instantGround && i < 16;
      const side = i % 2 === 0 ? -1 : 1;
      const rowIdx = Math.floor(i / 2);
      const planeSeatX = side * 4.55;
      const planeSeatZ = -12.0 + rowIdx * 2.6;
      const planeSeatYaw = side < 0 ? Math.PI / 2 : -Math.PI / 2;

      rig.root.rotation.order = 'YXZ';
      rig.root.position.set(bx, by, bz);
      rig.root.visible = instantGround || showInCabin;
      this.matchGroup.add(rig.root);

      this.bots.push({
        id: `bot_${i}`,
        name: botName,
        characterId: cid,
        rig,
        hitboxMesh,
        x: bx,
        y: by,
        z: bz,
        vy: instantGround ? 0 : -11,
        yaw: isTrainingDummy ? 0 : isAlly ? Math.PI : rng() * Math.PI * 2,
        hp: isTrainingDummy ? 200 : 180,
        maxHp: isTrainingDummy ? 200 : 180,
        vestLv,
        helmetLv,
        weaponId,
        alive: true,
        fireCooldown: 0.4 + rng(),
        aiTimer: rng() * 2,
        targetX: bx + (rng() - 0.5) * 20,
        targetZ: bz + (rng() - 0.5) * 20,
        strafeDir: rng() > 0.5 ? 1 : -1,
        recoil: 0,
        muzzleTimer: 0,
        isParachuting: false,
        glooCount: this.matchMode === 'gladiadores' ? 4 : 3,
        glooCooldown: 0,
        burstShotsLeft: 2 + Math.floor(rng() * 3),
        burstPauseTimer: 0,
        reactionTimer: 0.55,
        hadTarget: false,
        aiState: 'patrol',
        healTimer: 0,
        jumpTimer: 2 + rng() * 4,
        isCrouching: false,
        inPlane: !instantGround,
        planeJumpProgress: 0.14 + rng() * 0.72,
        planeSeatX,
        planeSeatZ,
        planeSeatYaw,
        showInCabin,
        cabinSeated: rowIdx % 2 === 0,
        targetLandingX: bx,
        targetLandingZ: bz,
        teamId,
        isAlly,
        kills: 0,
        stepTimer: rng() * 0.4,
        isDowned: false,
        downedHp: 80,
        nameSprite,
        isTrainingDummy,
        respawnTimer: 0,
        spawnX: bx,
        spawnZ: bz,
      });
    }
  }

  private setupGladiadoresRound(roundNum: number) {
    this.gladRound = roundNum;
    this.gladRoundCountdown = 2.4;
    this.gladRoundBanner = `ROUND ${roundNum}/${this.gladMaxRounds} · PREPARE-SE!`;
    this.gladRoundBannerTimer = 2.8;
    this.gladResetTimer = 0;

    // Clear Gloo Walls & Grenades between rounds
    for (const gw of this.glooWalls) {
      this.matchGroup.remove(gw.mesh);
    }
    this.glooWalls = [];
    for (const gr of this.grenades) {
      this.matchGroup.remove(gr.mesh);
    }
    this.grenades = [];

    const roundLoadouts: Array<[WeaponId, WeaponId]> = [
      ['m1887', 'g18'],
      ['mp40', 'm1887'],
      ['awm', 'mp40'],
      ['scar', 'm1887'],
      ['m4a1', 'mp40'],
    ];
    const [w1, w2] = roundLoadouts[(roundNum - 1) % roundLoadouts.length];

    this.hp = 200;
    this.maxHp = 200;
    this.ep = 100;
    this.vestLv = 3;
    this.vestDur = 180;
    this.helmetLv = 3;
    this.helmetDur = 140;
    this.backpackLv = 2;
    this.medkits = 2;
    this.glooWallsCount = 4;
    this.grenadesCount = 1;
    this.isReloading = false;
    this.isHealing = false;
    this.isCrouching = false;
    this.isProne = false;
    this.isAiming = false;
    this.weapons = [
      { id: w1, ammoInMag: WEAPONS[w1].magSize, reserveAmmo: WEAPONS[w1].magSize * 4 },
      { id: w2, ammoInMag: WEAPONS[w2].magSize, reserveAmmo: WEAPONS[w2].magSize * 4 },
      { id: 'katana', ammoInMag: 0, reserveAmmo: 0 },
    ];
    this.activeSlot = 0;
    let spawnSideB = false;
    let spawnOffsetX = 0;
    if (this.onlineBridge && this.onlineBridge.initialPlayers.length > 1) {
      const myIdx = Math.max(
        0,
        this.onlineBridge.initialPlayers.findIndex((p) => p.uid === this.onlineBridge!.myUid)
      );
      if (this.onlineBridge.initialPlayers.length <= 2 || this.teamSize === 'solo') {
        spawnSideB = myIdx % 2 === 1;
        spawnOffsetX = 0;
      } else {
        const cap = this.teamSize === 'duo' ? 2 : 4;
        spawnSideB = Math.floor(myIdx / cap) % 2 === 1;
        spawnOffsetX = ((myIdx % cap) - (cap === 2 ? 0.5 : 1.5)) * 4.5;
      }
    }
    this.playerX = spawnOffsetX;
    this.playerZ = spawnSideB ? -20 : 20;
    this.playerY = this.getTerrainHeight(this.playerX, this.playerZ);
    this.playerVy = 0;
    this.isGrounded = true;
    this.camYaw = spawnSideB ? 0 : Math.PI;
    this.playerYaw = spawnSideB ? 0 : Math.PI;
    this.camPitch = 0.14;

    if (this.playerRig) {
      this.playerRig.root.visible = true;
      this.playerRig.root.position.set(this.playerX, this.playerY, this.playerZ);
      this.playerRig.root.rotation.y = this.playerYaw;
      updateGearVisuals(this.playerRig, 3, 3, 2);
      this.equipWeaponMeshOnPlayer();
    }

    let allyIdx = 1;
    let enemyIdx = 0;
    for (const bot of this.bots) {
      bot.alive = true;
      bot.hp = 200;
      bot.maxHp = 200;
      bot.vestLv = 3;
      bot.helmetLv = 3;
      bot.glooCount = 4;
      bot.isCrouching = false;
      bot.aiState = 'combat';
      bot.fireCooldown = 0.5;
      bot.burstPauseTimer = 0;
      bot.weaponId = w1;
      bot.rig.weaponMount.children = [bot.rig.muzzleFlash];
      bot.rig.weaponMount.add(createWeaponModel(w1, 'default'));
      updateGearVisuals(bot.rig, 3, 3, 2);

      if (bot.isAlly) {
        const ox = (allyIdx % 2 === 0 ? -1 : 1) * Math.ceil(allyIdx / 2) * 4.5;
        allyIdx++;
        bot.x = ox;
        bot.z = 20;
        bot.y = this.getTerrainHeight(bot.x, bot.z);
        bot.yaw = Math.PI;
      } else {
        const ox = (enemyIdx - (this.teamSize === 'solo' ? 0 : this.teamSize === 'duo' ? 0.5 : 1.5)) * 4.5;
        enemyIdx++;
        bot.x = ox;
        bot.z = -20;
        bot.y = this.getTerrainHeight(bot.x, bot.z);
        bot.yaw = 0;
      }
      bot.rig.root.visible = true;
      bot.rig.root.position.set(bot.x, bot.y, bot.z);
      bot.rig.root.rotation.y = bot.yaw;
      bot.rig.root.updateMatrixWorld(true);
    }
    if (roundNum > 1 && this.onlineBridge && this.isBotAuthority()) {
      this.onlineBridge.sendBotsRoundReset();
    }
    gameAudio.playCountdownBeep(false);
    this.publishHud();
  }

  private equipWeaponMeshOnPlayer() {
    if (!this.playerRig) return;
    while (this.playerRig.weaponMount.children.length > 0) {
      const child = this.playerRig.weaponMount.children[0];
      if (child === this.playerRig.muzzleFlash) break;
      this.playerRig.weaponMount.remove(child);
    }
    // Keep muzzleFlash, remove previous weapon
    this.playerRig.weaponMount.children = [this.playerRig.muzzleFlash];
    const eq = this.weapons[this.activeSlot];
    if (eq) {
      const mesh = createWeaponModel(eq.id, this.lobbySkinId);
      this.playerRig.weaponMount.add(mesh);
    }
  }

  private getActiveWeapon(): EquippedWeapon {
    return this.weapons[this.activeSlot] || this.weapons[2];
  }

  private getActiveWeaponSpec() {
    return WEAPONS[this.getActiveWeapon().id];
  }

  public switchWeaponSlot(slot: 0 | 1 | 2) {
    this.buildModeActive = false;
    if (slot === this.activeSlot) {
      this.publishHud();
      return;
    }
    if (slot < 2 && !this.weapons[slot]) return;
    this.activeSlot = slot;
    this.isReloading = false;
    this.reloadTimer = 0;
    this.isAiming = false;
    this.equipWeaponMeshOnPlayer();
    gameAudio.playEquip(this.getActiveWeapon().id);
    this.publishHud();
  }

  private jumpFromPlane() {
    if (this.phase !== 'plane' || this.planeCountdown > 0 || this.kuramaPhase === 'cutscene' || !this.playerRig) return;
    this.phase = 'skydiving';
    gameAudio.setBattleBusMusic(false, true);
    this.playerCakesAvailable = 0; // Cake only valid while inside the bus
    if (this.planeCabinGroup) this.planeCabinGroup.visible = false;
    if (this.planeModel) this.planeModel.group.visible = true;
    this.playerRig.root.visible = true;
    this.playerVy = -9.5;
    this.isGrounded = false;
    this.publishHud();
  }

  public honkBattleBus() {
    if (this.mode !== 'match' || this.phase !== 'plane') return;
    gameAudio.playBusHorn(true);
  }

  public requestSquadHelp() {
    if (!this.isDowned || this.phase === 'ended') return;
    if (this.teamSize === 'solo') {
      this.squadHelpStatus =
        this.novoFuturoCount > 0
          ? 'Sem squad no modo Solo — use NOVO FUTURO para levantar agora!'
          : this.chancesLeft > 1
          ? 'Modo Solo sem squad — clique DESISTIR para usar sua 2ª Chance!'
          : 'Modo Solo sem aliados.';
      this.publishHud();
      return;
    }
    this.squadHelpRequested = true;
    gameAudio.playSquadHelpPing();
    const aliveAllyBots = this.bots.some((b) => b.alive && b.isAlly);
    const aliveHumanAllies = Array.from(this.remotePlayers.values()).some((r) => r.alive && r.isAlly);
    if (aliveAllyBots) {
      this.squadHelpStatus = 'Pedido enviado! Seu aliado está correndo para reanimar você!';
    } else if (aliveHumanAllies) {
      this.squadHelpStatus = 'Sinal SOS enviado para a sua squad!';
    } else if (this.novoFuturoCount > 0) {
      this.squadHelpStatus = 'Sem squad viva — use NOVO FUTURO para levantar agora!';
    } else if (this.chancesLeft > 1) {
      this.squadHelpStatus = 'Sem aliados vivos — clique DESISTIR para usar sua 2ª Chance!';
    } else {
      this.squadHelpStatus = 'Sem aliados vivos e sem Novo Futuro restante.';
    }
    this.publishHud();
  }

  public useNovoFuturo() {
    if (!this.isDowned || this.novoFuturoCount <= 0) return;
    this.novoFuturoCount -= 1;
    this.completePlayerRevive(145, 'NOVO FUTURO', false);
  }

  public giveUpDowned() {
    if (!this.isDowned || this.phase === 'ended') return;
    this.handleDownedBleedout(this.killerName || 'Desistência');
  }

  public openVendingShop() {
    if (this.phase !== 'combat' || this.isDowned) return;
    const nearVm = this.findNearbyVending();
    if (!nearVm) return;
    this.isVendingOpen = true;
    this.isAiming = false;
    this.mouseDownLeft = false;
    this.mouseDownRight = false;
    this.releasePointerLock();
    this.publishHud();
  }

  public closeVendingShop() {
    if (!this.isVendingOpen) return;
    this.isVendingOpen = false;
    if (!this.settings.showTouchControls) {
      this.requestPointerLock();
    }
    this.publishHud();
  }

  public openElevatorMenu() {
    if (this.phase !== 'combat' || this.isDowned || !this.world?.megaTower) return;
    this.isElevatorMenuOpen = true;
    this.isAiming = false;
    this.mouseDownLeft = false;
    this.mouseDownRight = false;
    this.releasePointerLock();
    this.publishHud();
  }

  public closeElevatorMenu() {
    if (!this.isElevatorMenuOpen) return;
    this.isElevatorMenuOpen = false;
    if (!this.settings.showTouchControls) {
      this.requestPointerLock();
    }
    this.publishHud();
  }

  public selectElevatorFloor(floorNumber: number) {
    const mt = this.world?.megaTower;
    if (!mt) return;
    mt.goToFloor(floorNumber);
    gameAudio.playPickup();
    this.collapseBanner = `ELEVADOR INDO PARA O ${floorNumber}º ANDAR (${(floorNumber - 1) * 4}m)!`;
    this.collapseBannerTimer = 2.6;
    this.closeElevatorMenu();
    this.publishHud();
  }

  public buyVendingItem(itemId: VendingShopItem['id']) {
    if (this.phase !== 'combat' || this.isDowned) return;
    const catalog = this.buildVendingItems();
    const item = catalog.find((c) => c.id === itemId);
    if (!item || item.disabled || this.gold < item.price) return;

    this.gold -= item.price;
    gameAudio.playVendingBuy();

    let bannerMsg = `Comprou ${item.name}`;
    if (itemId === 'novo_futuro') {
      this.novoFuturoCount += 1;
      bannerMsg = 'NOVO FUTURO EQUIPADO! Reviva mesmo se cair no Solo!';
    } else if (itemId === 'medkit') {
      this.medkits += 2;
    } else if (itemId === 'gloo') {
      this.glooWallsCount += 3;
    } else if (itemId === 'vest3') {
      this.vestLv = 3;
      this.vestDur = 180;
      if (this.playerRig) updateGearVisuals(this.playerRig, this.vestLv, this.helmetLv, this.backpackLv);
    } else if (itemId === 'groza') {
      this.giveWeapon('groza', 96);
    } else if (itemId === 'awm') {
      this.giveWeapon('awm', 25);
    } else if (itemId === 'jetpack') {
      this.hasJetpack = true;
      this.jetpackFuel = 100;
      bannerMsg = 'JETPACK EQUIPADO! Segure [Espaço] no ar para voar!';
    } else if (itemId === 'revive_ally') {
      const deadAlly = this.bots.find((b) => !b.alive && b.isAlly);
      if (deadAlly) {
        this.resetBotAnimState(deadAlly);
        deadAlly.alive = true;
        deadAlly.hp = deadAlly.maxHp;
        deadAlly.x = this.playerX + (Math.random() - 0.5) * 10;
        deadAlly.z = this.playerZ + (Math.random() - 0.5) * 10;
        const gy = this.getTerrainHeight(deadAlly.x, deadAlly.z);
        deadAlly.y = gy + 45;
        deadAlly.isParachuting = true;
        deadAlly.vy = -7.5;
        deadAlly.rig.root.visible = true;
        bannerMsg = `${deadAlly.name} retornou de paraquedas!`;
      }
    }

    this.lastCakeRewardBanner = {
      id: `vending_${Date.now()}`,
      rewards: [bannerMsg, `${this.gold} Ouro restante`],
      timer: 3.4,
    };
    this.publishHud();
  }

  private buildVendingItems(): VendingShopItem[] {
    const deadAlly = this.bots.find((b) => !b.alive && b.isAlly);
    const hasAllies = this.bots.some((b) => b.isAlly);
    const items: VendingShopItem[] = [
      {
        id: 'novo_futuro',
        name: 'Novo Futuro (Segunda Chance)',
        description: 'Revive você imediatamente quando deitado, até no modo Solo!',
        price: 350,
        badge: 'EXCLUSIVO',
        disabled: this.novoFuturoCount >= 2,
        disabledReason: this.novoFuturoCount >= 2 ? 'Máx 2' : undefined,
      },
      {
        id: 'jetpack',
        name: 'Jetpack Tático Propulsor',
        description: 'Propulsor a jato recarregável: segure [Espaço] no ar para voar.',
        price: 220,
        badge: 'NOVO',
        disabled: this.hasJetpack,
        disabledReason: this.hasJetpack ? 'Equipado' : undefined,
      },
      {
        id: 'medkit',
        name: '2x Kit Médico',
        description: 'Recupera 75 HP por kit durante o combate.',
        price: 100,
      },
      {
        id: 'gloo',
        name: '3x Parede de Gel',
        description: 'Escudo tático instantâneo para cobertura.',
        price: 150,
      },
      {
        id: 'vest3',
        name: 'Colete Blindado Nv.3',
        description: 'Reduz em 54% o dano recebido no tronco.',
        price: 250,
      },
      {
        id: 'groza',
        name: 'GROZA Elite + Munição',
        description: 'Fuzil de assalto de altíssima precisão e dano.',
        price: 300,
      },
      {
        id: 'awm',
        name: 'AWM Sniper + Munição',
        description: 'Rifle de precisão lendário para abates à distância.',
        price: 400,
      },
    ];
    if (hasAllies) {
      items.push({
        id: 'revive_ally',
        name: 'Cartão Reviver Aliado',
        description: 'Traz de volta um aliado eliminado de paraquedas.',
        price: 250,
        disabled: !deadAlly,
        disabledReason: deadAlly ? undefined : 'Squad viva',
      });
    }
    return items;
  }

  private findNearbyVending(): VendingMachineEntity | null {
    if (!this.world || this.phase !== 'combat' || this.isDowned) return null;
    for (const vm of this.world.vendingMachines) {
      if (Math.hypot(vm.x - this.playerX, vm.z - this.playerZ) < 3.6) {
        return vm;
      }
    }
    return null;
  }

  private completePlayerRevive(restoredHp: number, sourceLabel: string, thankAlly = true) {
    this.isDowned = false;
    this.downedHp = this.downedMaxHp;
    this.reviveProgress = 0;
    this.squadHelpRequested = false;
    this.squadHelpStatus = null;
    this.hp = Math.min(this.maxHp, restoredHp);
    this.ep = Math.min(this.maxEp, this.ep + 35);
    gameAudio.playReviveSfx(thankAlly);
    this.lastCakeRewardBanner = {
      id: `revive_${Date.now()}`,
      rewards: [`REANIMADO (${sourceLabel})!`, `+${Math.round(this.hp)} HP`],
      timer: 3.5,
    };
    this.publishHud();
  }

  private handleDownedBleedout(attackerName: string) {
    if (this.phase === 'ended') return;
    if (this.novoFuturoCount > 0) {
      this.novoFuturoCount -= 1;
      this.triggerSecondChanceRedeploy('NOVO FUTURO ATIVADO! RENASCENDO DE PARAQUEDAS!');
      return;
    }
    if (this.chancesLeft > 1) {
      this.chancesLeft -= 1;
      this.triggerSecondChanceRedeploy('2ª CHANCE ATIVADA! ÚLTIMA CHANCE!');
      return;
    }

    this.isDowned = false;
    this.killerName = attackerName;
    this.pushKillFeed({
      killer: attackerName,
      victim: this.localPlayerName,
      weapon: attackerName === 'Zona Segura' ? 'Gás' : 'Eliminação',
      isHeadshot: false,
      isPlayerKiller: false,
      isPlayerVictim: true,
    });
    this.finishMatch(false);
  }

  private triggerSecondChanceRedeploy(bannerTitle: string) {
    this.isDowned = false;
    this.downedHp = this.downedMaxHp;
    this.reviveProgress = 0;
    this.squadHelpRequested = false;
    this.squadHelpStatus = null;
    this.isVendingOpen = false;
    this.isAiming = false;
    this.isReloading = false;
    this.isHealing = false;
    this.isCrouching = false;
    this.isProne = false;

    this.hp = this.maxHp;
    this.ep = Math.max(this.ep, 60);
    this.vestLv = Math.max(1, this.vestLv);
    this.vestDur = Math.max(60, this.vestDur);
    this.medkits = Math.max(1, this.medkits);
    if (!this.weapons[0] || this.weapons[0].id === 'g18') {
      this.giveWeapon('m4a1', 90);
    } else {
      const spec = WEAPONS[this.weapons[0].id];
      this.weapons[0].ammoInMag = spec.magSize;
      this.weapons[0].reserveAmmo = Math.max(this.weapons[0].reserveAmmo, spec.magSize * 2);
    }
    if (this.playerRig) {
      updateGearVisuals(this.playerRig, this.vestLv, this.helmetLv, this.backpackLv);
      this.playerRig.root.visible = true;
    }

    const ang = Math.random() * Math.PI * 2;
    const rad = Math.min(this.zoneCurrentR * 0.35, 95);
    this.playerX = this.zoneCurrentX + Math.cos(ang) * rad;
    this.playerZ = this.zoneCurrentZ + Math.sin(ang) * rad;
    const gy = this.getTerrainHeight(this.playerX, this.playerZ);
    this.playerY = gy + 86;
    this.playerVy = -6;
    this.isGrounded = false;
    this.phase = 'parachute';
    gameAudio.playParachuteDeploy();

    gameAudio.playReviveSfx(false);
    this.lastCakeRewardBanner = {
      id: `redeploy_${Date.now()}`,
      rewards: [bannerTitle, `Chances: ${this.chancesLeft}/${this.maxChances}`],
      timer: 4.5,
    };
    this.publishHud();
  }

  public togglePlaneCameraView() {
    if (this.mode !== 'match' || this.phase !== 'plane') return;
    this.planeExteriorView = !this.planeExteriorView;
    this.publishHud();
  }

  public openBirthdayCake() {
    if (this.mode !== 'match' || this.phase !== 'plane' || this.playerCakesAvailable <= 0) return;
    this.playerCakesAvailable -= 1;
    this.playerCakesOpened += 1;

    const rewards: string[] = [];

    // 1. Gold reward (150 - 350 Ouro)
    const goldGain = 150 + Math.floor(Math.random() * 5) * 50;
    this.gold += goldGain;
    this.cakeGoldBonus += goldGain;
    rewards.push(`+${goldGain} Ouro`);

    // 2. Backpack upgrade (Nv. 2 or Nv. 3)
    const nextBackpack = Math.min(3, Math.max(2, this.backpackLv + 1));
    if (nextBackpack > this.backpackLv) {
      this.backpackLv = nextBackpack;
    }
    rewards.push(`Mochila Nv.${this.backpackLv}`);

    // 3. Random extra tactical gear ("e etc")
    const bonusPool: Array<() => string> = [
      () => {
        const nextVest = Math.min(3, Math.max(1, this.vestLv + 1));
        this.vestLv = nextVest;
        this.vestDur = nextVest * 60;
        return `Colete Nv.${nextVest}`;
      },
      () => {
        const nextHelm = Math.min(3, Math.max(1, this.helmetLv + 1));
        this.helmetLv = nextHelm;
        this.helmetDur = nextHelm * 48;
        return `Capacete Nv.${nextHelm}`;
      },
      () => {
        this.glooWallsCount += 2;
        return '+2 Parede de Gel';
      },
      () => {
        this.medkits += 2;
        return '+2 Kit Médico';
      },
      () => {
        this.grenadesCount += 2;
        this.ep = Math.min(this.maxEp, this.ep + 50);
        return '+2 Granada & +50 EP';
      },
    ];
    // Pick 2 distinct extra rewards
    const idx1 = Math.floor(Math.random() * bonusPool.length);
    let idx2 = Math.floor(Math.random() * bonusPool.length);
    if (idx2 === idx1) idx2 = (idx1 + 1) % bonusPool.length;
    rewards.push(bonusPool[idx1]());
    rewards.push(bonusPool[idx2]());

    if (this.playerRig) {
      updateGearVisuals(this.playerRig, this.vestLv, this.helmetLv, this.backpackLv);
    }
    if (this.planeCakeMesh) {
      this.planeCakeMesh.visible = this.playerCakesAvailable > 0;
    }

    const bannerId = `cake_reward_${Date.now()}`;
    this.lastCakeRewardBanner = { id: bannerId, rewards, timer: 4.5 };
    this.planeCakeNotifications = [
      ...this.planeCakeNotifications.slice(-2),
      {
        id: bannerId,
        playerName: this.localPlayerName,
        rewardText: `Abriu Bolo: ${rewards.slice(0, 2).join(' + ')}!`,
      },
    ];

    gameAudio.playCakeOpen();
    this.publishHud();
  }

  private startReload() {
    const eq = this.getActiveWeapon();
    const spec = WEAPONS[eq.id];
    if (spec.magSize === 0 || this.isReloading || eq.ammoInMag >= spec.magSize || eq.reserveAmmo <= 0) return;

    this.isReloading = true;
    this.isHealing = false;
    const speedFactor = this.lobbyCharacterId === 'kael' ? 0.75 : 1.0;
    this.reloadTotal = spec.reloadTime * speedFactor;
    this.reloadTimer = this.reloadTotal;
    gameAudio.playReload(eq.id);
  }

  public startHealing() {
    if (this.phase !== 'combat' || this.isHealing || this.medkits <= 0 || this.hp >= this.maxHp || this.activeVehicle) return;
    this.isHealing = true;
    this.isReloading = false;
    this.healTimer = 2.1;
  }

  public deployGlooWall() {
    if (this.phase !== 'combat' || this.glooWallsCount <= 0 || this.activeVehicle) return;
    if (this.mapId !== 'sandbox') this.glooWallsCount--;
    const dist = 3.5;
    const gx = this.playerX + Math.sin(this.camYaw) * dist;
    const gz = this.playerZ + Math.cos(this.camYaw) * dist;
    const gy = this.getTerrainHeight(gx, gz);
    const id = `gloo_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    this.spawnGlooWallAt(id, gx, gy, gz, this.camYaw, this.glooSkinId);
    this.onlineBridge?.sendGlooDeploy({ id, x: gx, y: gy, z: gz, yaw: this.camYaw, skinId: this.glooSkinId });
    this.publishHud();
  }

  public throwGrenade() {
    if (this.phase !== 'combat' || this.grenadesCount <= 0 || this.activeVehicle) return;
    if (this.mapId !== 'sandbox') this.grenadesCount--;
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 10, 10),
      new THREE.MeshStandardMaterial({ color: 0x3f6212, roughness: 0.4, metalness: 0.5 })
    );
    const sx = this.playerX;
    const sy = this.playerY + 1.5;
    const sz = this.playerZ;
    mesh.position.set(sx, sy, sz);
    this.matchGroup.add(mesh);

    const speed = 22;
    const dirX = Math.sin(this.camYaw) * Math.cos(this.camPitch);
    const dirY = Math.sin(-this.camPitch) + 0.35;
    const dirZ = Math.cos(this.camYaw) * Math.cos(this.camPitch);

    this.grenades.push({
      mesh,
      x: sx,
      y: sy,
      z: sz,
      vx: dirX * speed,
      vy: dirY * speed,
      vz: dirZ * speed,
      fuse: 2.2,
      ownerIsPlayer: true,
    });
    this.onlineBridge?.sendGrenadeThrow({
      x: sx,
      y: sy,
      z: sz,
      vx: dirX * speed,
      vy: dirY * speed,
      vz: dirZ * speed,
      fuse: 2.2,
    });
    this.publishHud();
  }

  public throwC4() {
    if (this.phase !== 'combat' || this.c4Count <= 0 || this.activeVehicle) return;
    if (this.mapId !== 'sandbox') this.c4Count--;
    const { group, ledMat } = createC4Model();
    const ox = this.playerX;
    const oy = this.playerY + 1.4;
    const oz = this.playerZ;
    const sx = ox + Math.sin(this.camYaw) * 0.38;
    const sy = oy;
    const sz = oz + Math.cos(this.camYaw) * 0.38;
    group.position.set(sx, sy, sz);
    group.rotation.y = this.camYaw;
    this.matchGroup.add(group);

    const speed = 13.5;
    const dirX = Math.sin(this.camYaw) * Math.cos(this.camPitch);
    const dirY = Math.sin(-this.camPitch) + 0.28;
    const dirZ = Math.cos(this.camYaw) * Math.cos(this.camPitch);

    // Check immediately if player is standing right against a 100-story tower pillar/wall/floor!
    const immediateHit = this.world?.megaTower?.findC4SurfaceHit(ox, oy, oz, sx, sy, sz, 0.22);
    if (immediateHit) {
      group.position.set(immediateHit.x, immediateHit.y, immediateHit.z);
      const q = new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        new THREE.Vector3(immediateHit.nx, immediateHit.ny, immediateHit.nz)
      );
      group.quaternion.copy(q);
      this.c4Charges.push({
        mesh: group,
        ledMat,
        x: immediateHit.x,
        y: immediateHit.y,
        z: immediateHit.z,
        vx: 0,
        vy: 0,
        vz: 0,
        stuck: true,
        blinkPhase: 0,
        detonateTimer: -1,
        stuckTowerPillarId: immediateHit.pillarId,
        stuckOnTower: true,
      });
      gameAudio.playC4Plant();
      this.publishHud();
      return;
    }

    this.c4Charges.push({
      mesh: group,
      ledMat,
      x: sx,
      y: sy,
      z: sz,
      vx: dirX * speed,
      vy: dirY * speed,
      vz: dirZ * speed,
      stuck: false,
      blinkPhase: 0,
      detonateTimer: -1,
    });
    gameAudio.playC4Plant();
    this.publishHud();
  }

  public detonateAllC4() {
    if (this.phase !== 'combat') return;
    const armed = this.c4Charges.filter((c) => c.detonateTimer < 0);
    if (armed.length === 0) return;
    gameAudio.playC4DetonateTrigger();
    armed.forEach((c, idx) => {
      // Staggered chain-reaction detonation!
      c.detonateTimer = 0.2 + idx * 0.14;
    });
    this.publishHud();
  }

  public resetSandboxBuildings() {
    if (this.mapId !== 'sandbox') return;
    const seed = Math.floor(Math.random() * 100000);
    if (this.world) {
      this.world.destructibleSystem?.dispose();
      this.world.megaTower?.dispose();
      this.matchGroup.remove(this.world.group);
    }
    for (const c of this.c4Charges) this.matchGroup.remove(c.mesh);
    this.c4Charges = [];
    for (const aj of this.sandboxAiJets) this.matchGroup.remove(aj.group);
    this.sandboxAiJets = [];
    for (const sr of this.shockwaveRings) {
      this.matchGroup.remove(sr.mesh);
      sr.mesh.geometry.dispose();
      (sr.mesh.material as THREE.Material).dispose();
    }
    this.shockwaveRings = [];
    this.world = buildSandboxWorld(this.maxAnisotropy, seed);
    this.matchGroup.add(this.world.group);
    this.applyEquippedCarToWorldSupercars();
    if (!this.world.ramps) this.world.ramps = [];
    if (!this.world.walkableDecks) this.world.walkableDecks = [];
    if (this.buildSystem) {
      this.buildSystem.clearAll();
      this.buildSystem.bindWorldArrays(
        this.world.colliders,
        this.world.ramps,
        this.world.walkableDecks,
        this.world.shootableMeshes
      );
    }
    this.isElevatorMenuOpen = false;
    this.tremorIntensity = 0;
    this.tremorTimer = 0;
    this.dustHazeLevel = 0;
    if (this.scene.fog instanceof THREE.FogExp2 && this.baseFogDensity !== null && this.baseFogColorHex !== null) {
      this.scene.fog.density = this.baseFogDensity;
      this.scene.fog.color.setHex(this.baseFogColorHex);
    }
    this.baseFogDensity = null;
    this.baseFogColorHex = null;
    this.collapseBanner = 'PRÉDIOS, JATOS E TORRE 100 ANDARES RECONSTRUÍDOS!';
    this.collapseBannerTimer = 2.8;
    this.publishHud();
  }

  public activateCharacterSkill() {
    const cfg = CHARACTERS[this.lobbyCharacterId] || CHARACTERS.kael;
    if (cfg.skillType !== 'active' || this.skillCooldownLeft > 0 || this.skillActive || this.skillCutsceneTimer > 0) return;

    const cid = this.lobbyCharacterId;
    if (cid === 'goku' || cid === 'naruto' || cid === 'sasuke' || cid === 'kakashi' || cid === 'elgato') {
      if (this.phase !== 'combat' || this.isDowned || this.activeVehicle || this.finisherTimer > 0) return;
      this.skillCooldownLeft = cfg.skillCooldown;
      this.skillCutsceneDuration = cfg.skillDuration;
      this.skillCutsceneTimer = cfg.skillDuration;
      this.skillCutsceneChar = cid;
      this.skillCutsceneApplied = false;
      this.isAiming = false;
      this.isReloading = false;
      this.isHealing = false;
      this.isCrouching = false;
      this.isProne = false;
      this.mouseDownLeft = false;
      this.playerYaw = this.camYaw;

      if (cid === 'elgato') {
        gameAudio.playElGatoUlt();
        // Blazing golden anime fury aura pillar wrapping El Gato!
        const auraPillar = new THREE.Mesh(
          new THREE.CylinderGeometry(1.15, 0.85, 3.6, 18, 1, true),
          new THREE.MeshBasicMaterial({
            color: 0xfacc15,
            transparent: true,
            opacity: 0.45,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          })
        );
        auraPillar.position.set(this.playerX, this.playerY + 1.8, this.playerZ);
        this.matchGroup.add(auraPillar);
        this.skillVfxMeshes.push({ mesh: auraPillar, life: 0, maxLife: cfg.skillDuration });
        this.publishHud();
        return;
      }

      if (cid === 'goku') {
        gameAudio.playKamehameha('charge');
      } else if (cid === 'naruto') {
        gameAudio.playNinjaSkillSfx('rasengan');
      } else {
        gameAudio.playNinjaSkillSfx('chidori');
      }

      // Glowing hand/chakra charge sphere during windup
      const orbColor = cid === 'naruto' ? 0xf97316 : cid === 'goku' ? 0x38bdf8 : 0x60a5fa;
      const orb = new THREE.Mesh(
        new THREE.SphereGeometry(0.32, 16, 14),
        new THREE.MeshBasicMaterial({ color: orbColor, transparent: true, opacity: 0.92 })
      );
      const handFwd = cid === 'goku' ? -0.25 : 0.45;
      orb.position.set(
        this.playerX + Math.sin(this.playerYaw) * handFwd,
        this.playerY + 1.08,
        this.playerZ + Math.cos(this.playerYaw) * handFwd
      );
      this.matchGroup.add(orb);
      this.skillVfxMeshes.push({ mesh: orb, life: 0, maxLife: cfg.skillDuration * 0.56 });

      this.publishHud();
      return;
    }

    this.skillActive = true;
    this.skillTimer = cfg.skillDuration;
    this.skillCooldownLeft = cfg.skillCooldown;
    if (this.lobbyCharacterId === 'boli') {
      this.hp = Math.min(this.maxHp, this.hp + 25);
      if (this.phase === 'combat' && !this.isDowned && !this.activeVehicle) {
        this.playerVy = Math.max(this.playerVy, 11.8);
      }
      // Cartoon bounce ring expanding around Boli!
      const popRing = new THREE.Mesh(
        new THREE.RingGeometry(0.6, 1.35, 24),
        new THREE.MeshBasicMaterial({
          color: 0xfacc15,
          transparent: true,
          opacity: 0.9,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      popRing.rotation.x = -Math.PI / 2;
      popRing.position.set(this.playerX, this.playerY + 0.14, this.playerZ);
      this.matchGroup.add(popRing);
      this.skillVfxMeshes.push({ mesh: popRing, life: 0, maxLife: 0.65 });
    } else if (this.lobbyCharacterId === 'hana') {
      this.hp = Math.min(this.maxHp, this.hp + 30);
      // Graceful sakura pink petal burst ring around Hana!
      const petalRing = new THREE.Mesh(
        new THREE.RingGeometry(0.65, 1.6, 28),
        new THREE.MeshBasicMaterial({
          color: 0xf472b6,
          transparent: true,
          opacity: 0.92,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      petalRing.rotation.x = -Math.PI / 2;
      petalRing.position.set(this.playerX, this.playerY + 0.18, this.playerZ);
      this.matchGroup.add(petalRing);
      this.skillVfxMeshes.push({ mesh: petalRing, life: 0, maxLife: 0.85 });
    }
    if (this.playerRig) {
      this.playerRig.auraRing.visible =
        this.lobbyCharacterId === 'krono' ||
        this.lobbyCharacterId === 'alok' ||
        this.lobbyCharacterId === 'boli' ||
        this.lobbyCharacterId === 'hana';
    }
    gameAudio.playHeal();
    this.publishHud();
  }

  private findNearbyVehicle(): VehicleEntity | null {
    if (!this.world) return null;
    let best: VehicleEntity | null = null;
    let bestDist = 4.6;
    for (const v of this.world.vehicles) {
      if (v.hp <= 0) continue;
      const d = Math.hypot(v.x - this.playerX, v.z - this.playerZ);
      if (d < bestDist) {
        bestDist = d;
        best = v;
      }
    }
    return best;
  }

  public enterVehicleRole(role: 'driver' | 'passenger' | 'auto') {
    if (this.phase !== 'combat' || this.activeVehicle) return;
    const v = this.findNearbyVehicle();
    if (!v) return;

    const maxSeats = v.kind === 'surfboard' ? 1 : v.kind === 'motorcycle' ? 2 : 4;
    if (!this.onlineBridge) {
      let targetSeat = -1;
      if (role === 'driver' || v.kind === 'surfboard') {
        if (!v.seats[0]) targetSeat = 0;
      } else if (role === 'passenger') {
        for (let i = 1; i < maxSeats; i++) {
          if (!v.seats[i]) {
            targetSeat = i;
            break;
          }
        }
      } else {
        for (let i = 0; i < maxSeats; i++) {
          if (!v.seats[i]) {
            targetSeat = i;
            break;
          }
        }
      }

      if (targetSeat < 0) {
        this.showVehicleToast(
          v.kind === 'surfboard'
            ? 'Prancha já está ocupada!'
            : v.kind === 'motorcycle'
            ? 'Moto já está lotada (2/2)!'
            : 'Assento ocupado ou veículo lotado!'
        );
        return;
      }

      v.seats[targetSeat] = 'player';
      v.driverId = v.seats[0];
      this.activeVehicle = v;
      this.activeVehicleSeatIndex = targetSeat;
      this.isHealing = false;
      this.isProne = false;
      this.isSwimming = false;
      this.activeEmoteId = null;
      if (targetSeat === 0) this.isAiming = false;
      gameAudio.playPickup();
      this.publishHud();
      return;
    }

    this.onlineBridge.sendVehicleEnter({
      vehicleId: v.id,
      role,
      kind: v.kind,
      carId: v.group?.userData?.carId as CarModelId | undefined,
      skinId: v.group?.userData?.skinId,
      x: v.x,
      y: v.y,
      z: v.z,
      yaw: v.yaw,
      hp: v.hp,
      maxHp: v.maxHp,
      maxSeats,
    });
  }

  public switchVehicleSeat() {
    if (this.phase !== 'combat' || !this.activeVehicle || this.activeVehicleSeatIndex === null) return;
    const v = this.activeVehicle;
    const maxSeats = v.kind === 'surfboard' ? 1 : v.kind === 'motorcycle' ? 2 : 4;
    if (maxSeats <= 1) return;
    if (!this.onlineBridge) {
      const cur = this.activeVehicleSeatIndex;
      let nextSeat = -1;
      for (let step = 1; step < maxSeats; step++) {
        const idx = (cur + step) % maxSeats;
        if (!v.seats[idx]) {
          nextSeat = idx;
          break;
        }
      }
      if (nextSeat < 0) {
        this.showVehicleToast(`Todos os ${maxSeats} assentos estão ocupados!`);
        return;
      }
      v.seats[cur] = null;
      v.seats[nextSeat] = 'player';
      v.driverId = v.seats[0];
      this.activeVehicleSeatIndex = nextSeat;
      if (nextSeat === 0) {
        this.isAiming = false;
      } else if (cur === 0) {
        v.speed = 0;
        v.wheeliePitch = 0;
        if (v.wheeliePivot) v.wheeliePivot.rotation.x = 0;
      }
      gameAudio.playPickup();
      this.publishHud();
      return;
    }

    this.onlineBridge.sendVehicleSwitchSeat(v.id);
  }

  public exitVehicle() {
    if (!this.activeVehicle) return;
    const v = this.activeVehicle;
    const seatIdx = this.activeVehicleSeatIndex ?? 0;
    const sideSign = seatIdx % 2 === 0 ? 1 : -1;
    const isPlane = v.kind === 'plane';
    const exitOffset = isPlane ? 4.4 : 2.25;
    const exitX = v.x + Math.cos(v.yaw) * exitOffset * sideSign;
    const exitZ = v.z - Math.sin(v.yaw) * exitOffset * sideSign;
    const resolved = this.resolveCollisions(exitX, exitZ, 0.45, v.y);
    const groundAtExit = this.getTerrainHeight(resolved.x, resolved.z);
    this.playerX = resolved.x;
    this.playerZ = resolved.z;
    const ejectHigh = isPlane && v.y - groundAtExit > 6;
    if (ejectHigh) {
      this.playerY = v.y + 3.2;
      this.playerVy = 8.0;
      this.isGrounded = false;
      this.phase = 'parachute';
      gameAudio.playParachuteDeploy();
    } else {
      this.playerY = groundAtExit;
    }

    if (this.onlineBridge) {
      this.onlineBridge.sendVehicleExit(v.id);
    } else {
      for (let i = 0; i < 4; i++) {
        if (v.seats[i] === 'player') v.seats[i] = null;
      }
      v.driverId = v.seats[0];
      if (seatIdx === 0 && !isPlane) {
        v.speed = 0;
        v.wheeliePitch = 0;
        v.targetWheeliePitch = 0;
        if (v.wheeliePivot) v.wheeliePivot.rotation.x = 0;
        v.exhaustFlames?.forEach((f) => {
          f.visible = false;
        });
      }
    }

    this.touchWheelie = false;
    this.touchPlaneClimb = 0;
    this.touchPlaneThrottle = 0;
    this.activeVehicle = null;
    this.activeVehicleSeatIndex = null;
    if (this.playerRig) {
      this.playerRig.root.visible = true;
      this.playerRig.root.rotation.x = 0;
      this.playerRig.root.scale.setScalar(1);
    }
    this.publishHud();
  }

  public handleInteract() {
    if (this.phase !== 'combat' || this.isDowned) return;

    // Exit Vehicle if inside
    if (this.activeVehicle) {
      this.exitVehicle();
      return;
    }

    // Revive nearby downed Ally Bot (deitado de quatro)
    const downedAlly = this.bots.find(
      (b) => b.alive && b.isAlly && b.isDowned && Math.hypot(b.x - this.playerX, b.z - this.playerZ) < 3.1
    );
    if (downedAlly) {
      downedAlly.hp = 120;
      this.setBotDownedState(downedAlly, false);
      gameAudio.playReviveSfx(true);
      this.publishHud();
      return;
    }

    // Finalizar nearby downed Enemy Bot
    const downedEnemy = this.findNearbyDownedEnemyBot();
    if (downedEnemy) {
      this.startFinisher(downedEnemy);
      return;
    }

    // Check 100-Story Mega Tower Doors & Panoramic Elevator!
    const mt = this.world?.megaTower;
    if (mt) {
      const nearDoor = mt.findNearbyDoor(this.playerX, this.playerY, this.playerZ);
      if (nearDoor) {
        const opened = mt.toggleDoor(nearDoor);
        gameAudio.playPickup();
        this.collapseBanner = `${nearDoor.label}: ${opened ? 'ABERTA' : 'FECHADA'}`;
        this.collapseBannerTimer = 1.6;
        this.publishHud();
        return;
      }
      if (
        mt.isPlayerInsideCab(this.playerX, this.playerY, this.playerZ) ||
        mt.isPlayerNearElevatorCall(this.playerX, this.playerY, this.playerZ)
      ) {
        const st = mt.getElevatorState();
        const playerFloor = Math.max(1, Math.min(mt.floors, Math.round((this.playerY - mt.baseY) / mt.floorHeight) + 1));
        if (!mt.isPlayerInsideCab(this.playerX, this.playerY, this.playerZ) && st.currentFloor !== playerFloor) {
          mt.goToFloor(playerFloor);
          gameAudio.playPickup();
          this.collapseBanner = `CHAMANDO ELEVADOR PARA O ${playerFloor}º ANDAR...`;
          this.collapseBannerTimer = 2.2;
          this.publishHud();
          return;
        }
        this.openElevatorMenu();
        return;
      }
    }

    // Check Lojinha (Vending Machine)
    const nearbyVm = this.findNearbyVending();
    if (nearbyVm) {
      this.openVendingShop();
      return;
    }

    // Check Airdrop
    for (const drop of this.airdrops) {
      if (drop.landed && !drop.looted && Math.hypot(drop.x - this.playerX, drop.z - this.playerZ) < 3.4) {
        drop.looted = true;
        this.onlineBridge?.sendAirdropLoot(drop.id);
        this.vestLv = 3;
        this.vestDur = 180;
        this.helmetLv = 3;
        this.helmetDur = 140;
        this.medkits += 2;
        this.glooWallsCount += 2;
        this.giveWeapon('awm', 20);
        if (this.playerRig) updateGearVisuals(this.playerRig, this.vestLv, this.helmetLv, this.backpackLv);
        gameAudio.playPickup();
        this.publishHud();
        return;
      }
    }

    // Check Loot Chests (Baús de Loot / Suprimentos)
    for (const chest of this.lootChests) {
      if (!chest.opened && Math.hypot(chest.x - this.playerX, chest.z - this.playerZ) < 3.2) {
        this.openLootChest(chest);
        return;
      }
    }

    // Check Vehicles (prefer Driver if free, else Passenger)
    const nearbyVeh = this.findNearbyVehicle();
    if (nearbyVeh) {
      this.enterVehicleRole(nearbyVeh.seats[0] === null ? 'driver' : 'passenger');
      return;
    }

    // Check manual loot pickup
    if (this.world) {
      for (const loot of this.world.loots) {
        if (!loot.collected && Math.hypot(loot.x - this.playerX, loot.z - this.playerZ) < 2.6) {
          this.collectLoot(loot);
          return;
        }
      }
    }
  }

  private giveWeapon(weaponId: WeaponId, extraAmmo: number) {
    const spec = WEAPONS[weaponId];
    // Fill empty primary slot first, or replace active primary slot
    if (!this.weapons[0] || this.weapons[0].id === 'g18') {
      this.weapons[0] = { id: weaponId, ammoInMag: spec.magSize, reserveAmmo: extraAmmo };
      this.activeSlot = 0;
    } else if (!this.weapons[1]) {
      this.weapons[1] = { id: weaponId, ammoInMag: spec.magSize, reserveAmmo: extraAmmo };
      this.activeSlot = 1;
    } else {
      const targetSlot = this.activeSlot === 1 ? 1 : 0;
      this.weapons[targetSlot] = { id: weaponId, ammoInMag: spec.magSize, reserveAmmo: extraAmmo };
      this.activeSlot = targetSlot;
    }
    this.equipWeaponMeshOnPlayer();
  }

  private collectLoot(loot: LootEntity) {
    loot.collected = true;
    loot.mesh.visible = false;
    this.onlineBridge?.sendLootPickup(loot.id);
    gameAudio.playPickup();

    if (loot.category === 'weapon' && loot.weaponId) {
      const existing = [0, 1].find((idx) => this.weapons[idx]?.id === loot.weaponId);
      if (existing !== undefined && this.weapons[existing]) {
        this.weapons[existing]!.reserveAmmo += loot.amount;
      } else {
        this.giveWeapon(loot.weaponId, loot.amount);
      }
    } else if (loot.category === 'jetpack') {
      this.hasJetpack = true;
      this.jetpackFuel = 100;
    } else if (loot.category === 'medkit') {
      this.medkits++;
    } else if (loot.category === 'gloo') {
      this.glooWallsCount += loot.amount;
    } else if (loot.category === 'grenade') {
      this.grenadesCount++;
      this.c4Count++;
    } else if (loot.category === 'mushroom') {
      this.ep = Math.min(this.maxEp, this.ep + loot.amount);
    } else if (loot.category === 'vest') {
      if (loot.level >= this.vestLv) {
        this.vestLv = loot.level;
        this.vestDur = loot.level * 60;
      }
    } else if (loot.category === 'helmet') {
      if (loot.level >= this.helmetLv) {
        this.helmetLv = loot.level;
        this.helmetDur = loot.level * 48;
      }
    } else if (loot.category === 'backpack') {
      if (loot.level > this.backpackLv) {
        this.backpackLv = loot.level;
      }
    } else if (loot.category === 'ammo') {
      if (this.weapons[0]) this.weapons[0].reserveAmmo += 30;
      if (this.weapons[1]) this.weapons[1].reserveAmmo += 30;
    }

    if (this.playerRig) {
      updateGearVisuals(this.playerRig, this.vestLv, this.helmetLv, this.backpackLv);
    }
    this.publishHud();
  }

  // --- GAME LOOP & RENDER PACING ---
  private scheduleNextTick() {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.frameId = window.setTimeout(() => this.tick(), 16);
    } else {
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  private afterDraw(cb: () => void) {
    try {
      const gl = this.renderer.getContext() as WebGL2RenderingContext | null;
      if (!gl || typeof gl.fenceSync !== 'function') {
        this.frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (!sync) {
        this.frameId = window.setTimeout(cb, 80);
        return;
      }
      gl.flush();
      const poll = () => {
        if (this.disposed) return;
        try {
          const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            this.frameId = window.setTimeout(poll, 5);
          } else {
            gl.deleteSync(sync);
            this.frameId = window.setTimeout(cb, 80);
          }
        } catch {
          this.frameId = window.setTimeout(cb, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    } catch {
      this.frameId = window.setTimeout(cb, 80);
    }
  }

  private sanitizeCameraAndPlayer() {
    if (!Number.isFinite(this.playerX)) this.playerX = 0;
    if (!Number.isFinite(this.playerY)) this.playerY = 12;
    if (!Number.isFinite(this.playerZ)) this.playerZ = 0;
    if (!Number.isFinite(this.playerVy)) this.playerVy = 0;
    if (!Number.isFinite(this.camYaw)) this.camYaw = 0;
    if (!Number.isFinite(this.camPitch)) this.camPitch = 0.22;

    if (
      !Number.isFinite(this.camera.position.x) ||
      !Number.isFinite(this.camera.position.y) ||
      !Number.isFinite(this.camera.position.z)
    ) {
      this.camera.position.set(this.playerX, this.playerY + 4, this.playerZ - 6);
      this.camera.lookAt(this.playerX, this.playerY + 1.4, this.playerZ);
    }
  }

  private tick() {
    if (this.disposed) return;
    this.frameCounter++;
    const rawDelta = this.clock.getDelta();
    const dt = Math.min(Math.max(rawDelta, 0.001), 0.05);
    const elapsed = this.clock.elapsedTime;

    if (!this.paused && !this.contextLost) {
      try {
        if (this.activeEmoteId) {
          this.activeEmoteTimer -= dt;
          this.activeEmoteElapsed += dt;
          if (this.activeEmoteTimer <= 0) {
            this.activeEmoteId = null;
            this.activeEmoteTimer = 0;
            this.activeEmoteElapsed = 0;
          }
        }

        const isSuperOptTick = Boolean(this.settings.j2PrimeMode) || this.isLowEndDevice;
        if (!isSuperOptTick || this.frameCounter % 4 === 0) {
          updateAllSkinShaderUniforms(elapsed);
        }
        if (this.mode === 'splash') {
          this.updateSplash(dt, elapsed);
        } else if (this.mode === 'onboarding') {
          this.updateOnboarding(dt, elapsed);
        } else if (this.mode === 'lobby') {
          this.updateLobby(dt, elapsed);
        } else if (this.mode === 'cutscene') {
          this.updateCutscene(dt);
        } else {
          this.updateMatch(dt, elapsed);
        }

        this.updateEmoteParticles(dt);

        // Adaptive FPS guardrail to prevent weak ARM32 / mobile devices from stalling at ~5 FPS
        this.fpsSampleTimer += rawDelta;
        this.fpsSampleFrames++;
        if (this.fpsSampleTimer >= 1.1) {
          const avgFps = this.fpsSampleFrames / this.fpsSampleTimer;
          this.fpsSampleTimer = 0;
          this.fpsSampleFrames = 0;
          if (!this.isSoftwareGl && (this.isLowEndDevice || this.settings.j2PrimeMode || this.settings.showTouchControls)) {
            if (avgFps < 22 && this.adaptiveRatioScale > 0.6) {
              this.adaptiveRatioScale = Math.max(0.6, this.adaptiveRatioScale - 0.14);
              const nextRatio = Math.max(0.42, this.currentBasePixelRatio * this.adaptiveRatioScale);
              this.renderer.setPixelRatio(nextRatio);
            } else if (avgFps > 42 && this.adaptiveRatioScale < 1) {
              this.adaptiveRatioScale = Math.min(1, this.adaptiveRatioScale + 0.08);
              const nextRatio = Math.max(0.42, this.currentBasePixelRatio * this.adaptiveRatioScale);
              this.renderer.setPixelRatio(nextRatio);
            }
          }
        }

        this.sanitizeCameraAndPlayer();
        if (this.mode === 'match') {
          this.runMatchFovCulling();
        }
        this.renderer.render(this.scene, this.camera);
      } catch (err) {
        console.error('[FirestormEngine tick error]', err);
      }
    }

    if (this.isSoftwareGl) {
      this.afterDraw(() => this.tick());
    } else {
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  private updateOnboarding(dt: number, elapsed: number) {
    this.onboardingElapsed += dt;
    this.onboardingStepElapsed += dt;

    if (this.onboardingStep === 'jump') {
      const t = this.onboardingStepElapsed;

      if (this.onboardingJumpPlane) {
        this.onboardingJumpPlane.group.position.set(
          0.6 - t * 2.2,
          5.2 + Math.sin(elapsed * 1.4) * 0.2,
          -14.5 - t * 4.5
        );
        this.onboardingJumpPlane.propellers.forEach((p) => {
          p.rotation.z += dt * 34;
        });
      }

      for (const c of this.onboardingClouds) {
        c.mesh.position.y += c.speed * dt;
        if (c.mesh.position.y > 22) {
          c.mesh.position.y = -48;
        }
      }

      if (this.onboardingHeroRig) {
        const dropEase = Math.min(1, t / 0.85);
        const hx = Math.sin(elapsed * 2.4) * 0.14;
        const hy = 2.6 * (1 - dropEase) + Math.sin(elapsed * 3.1) * 0.15;
        const hz = -5.5 * (1 - dropEase) + Math.cos(elapsed * 2.2) * 0.12;
        this.onboardingHeroRig.root.position.set(hx, hy, hz);
        this.onboardingHeroRig.root.rotation.set(
          0.35 + Math.sin(elapsed * 3.8) * 0.06,
          0.22 + Math.sin(elapsed * 1.8) * 0.08,
          -0.12 + Math.cos(elapsed * 2.9) * 0.06
        );
        const wind = this.getWorldWind(elapsed, 2.2);
        animateCharacterRig(this.onboardingHeroRig, elapsed, 0, {
          windSpeed: wind.speed,
          windDirX: wind.dirX,
          windDirZ: wind.dirZ,
          verticalVel: -16,
          inAir: true,
        });
        // Hero holds weapon forward & pumps it skyward during battle cry!
        const shoutBoost = t > 1.15 ? Math.min(1, (t - 1.15) * 2.6) : 0;
        this.onboardingHeroRig.bodyPivot.rotation.x = 0.55 - shoutBoost * 0.22;
        this.onboardingHeroRig.rightArm.rotation.set(-1.55 - shoutBoost * 0.45, -0.15, 0.18);
        this.onboardingHeroRig.leftArm.rotation.set(-1.25 - shoutBoost * 0.55, 0.35, -0.35);
        this.onboardingHeroRig.leftLeg.rotation.set(0.45 + Math.sin(elapsed * 7) * 0.15, 0, -0.16);
        this.onboardingHeroRig.rightLeg.rotation.set(0.25 - Math.sin(elapsed * 7) * 0.15, 0, 0.16);
        this.onboardingHeroRig.head.rotation.set(-0.18 - shoutBoost * 0.15, 0, 0);
      }

      for (const buddy of this.onboardingSquadJumpers) {
        const bEase = Math.min(1, Math.max(0, (t - 0.1) / 0.95));
        buddy.rig.root.position.set(
          buddy.offsetX + Math.sin(elapsed * 1.8 + buddy.phase) * 0.3,
          buddy.offsetY + 2.8 * (1 - bEase) + Math.cos(elapsed * 2.4 + buddy.phase) * 0.25,
          buddy.offsetZ - 4.0 * (1 - bEase)
        );
        buddy.rig.root.rotation.set(0.48, (buddy.offsetX > 0 ? -0.22 : 0.22), Math.sin(elapsed * 2 + buddy.phase) * 0.12);
        animateCharacterRig(buddy.rig, elapsed + buddy.phase, 0, { windSpeed: 2.4 });
        buddy.rig.bodyPivot.rotation.x = 0.65;
        buddy.rig.rightArm.rotation.set(-1.35, -0.15, 0.25);
        buddy.rig.leftArm.rotation.set(-0.85, 0, -0.55);
      }

      const push = t > 1.1 ? Math.min(1, (t - 1.1) / 1.4) : 0;
      const targetFov = 62 - push * 8;
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, 1 - Math.exp(-5 * dt));
      this.camera.updateProjectionMatrix();
      const shakeX = Math.sin(elapsed * 28) * 0.035;
      const shakeY = Math.cos(elapsed * 33) * 0.035;
      this.camera.position.set(
        -0.55 + shakeX,
        0.55 + shakeY,
        4.6 - push * 0.85
      );
      this.camera.lookAt(0.1, 1.05, -2.5);

      if (t >= 4.4 && !this.onboardingJumpDoneNotified) {
        this.onboardingJumpDoneNotified = true;
        this.callbacks.onOnboardingJumpComplete?.();
      }
      return;
    }

    // Close-up Head & Neck Portrait Framing
    const aspect = this.camera.aspect || 1;
    const isNarrow = aspect < 1.05;
    const targetX = this.onboardingStep === 'login' ? 0 : isNarrow ? 0 : -0.23;
    const slideEase = 1 - Math.exp(-5.8 * dt);
    this.onboardingPortraitPosX = THREE.MathUtils.lerp(this.onboardingPortraitPosX, targetX, slideEase);

    const targetYaw =
      this.onboardingStep === 'password'
        ? Math.PI + 0.12
        : this.onboardingStep === 'login'
        ? 0.08
        : 0.22;
    this.onboardingPortraitYaw = THREE.MathUtils.lerp(this.onboardingPortraitYaw, targetYaw, 1 - Math.exp(-8.5 * dt));

    if (this.onboardingPortraitRig) {
      this.onboardingPortraitRig.root.position.set(this.onboardingPortraitPosX, 0, 0);
      this.onboardingPortraitRig.root.rotation.y = this.onboardingPortraitYaw;
      const portraitWind = this.getWorldWind(elapsed, -0.25);
      animateCharacterRig(this.onboardingPortraitRig, elapsed, 0, {
        windSpeed: Math.max(0.55, portraitWind.speed * 0.72),
        windDirX: portraitWind.dirX,
        windDirZ: portraitWind.dirZ,
      });

      if (this.onboardingStep === 'password') {
        // Politely look down/away while turned around
        this.onboardingPortraitRig.head.rotation.x = 0.14 + Math.sin(elapsed * 1.6) * 0.03;
        this.onboardingPortraitRig.head.rotation.y = Math.sin(elapsed * 0.9) * 0.08;
      } else {
        this.onboardingPortraitRig.head.rotation.x = Math.sin(elapsed * 1.5) * 0.035;
        this.onboardingPortraitRig.head.rotation.y = Math.sin(elapsed * 0.9) * 0.06;
      }
    }

    const lookY = isNarrow ? 1.56 : 1.68;
    const camZ = isNarrow ? 1.62 : 1.44;
    this.camera.position.set(0, lookY + 0.01, camZ);
    this.camera.lookAt(0, lookY, 0);
  }

  private getWorldWind(elapsed: number, speedBoost = 0): { dirX: number; dirZ: number; speed: number } {
    const angle = elapsed * 0.19 + Math.sin(elapsed * 0.08) * 0.85;
    const speed = Math.max(
      0.2,
      1.55 + Math.sin(elapsed * 0.72) * 0.5 + Math.cos(elapsed * 1.45) * 0.25 + speedBoost
    );
    return {
      dirX: Math.cos(angle),
      dirZ: Math.sin(angle),
      speed,
    };
  }

  private updateCutscene(dt: number) {
    if (!this.cutsceneDirector) return;
    const state = this.cutsceneDirector.update(dt, this.camera);
    if (state.actIndex === 1 || state.actIndex === 6) {
      this.scene.background = new THREE.Color(0x09090b);
      this.scene.fog = new THREE.FogExp2(0x09090b, 0.018);
    } else {
      this.scene.background = new THREE.Color(0x7dd3fc);
      this.scene.fog = new THREE.FogExp2(0xbae6fd, 0.0035);
    }
    this.callbacks.onCutsceneUpdate?.(state);
  }

  private updateSplash(dt: number, elapsed: number) {
    if (this.splashTheme === 'christmas') {
      this.updateChristmasSplash(dt, elapsed);
      return;
    }

    // Classic Bermuda Skydiving Scene
    this.camera.position.set(
      Math.sin(elapsed * 0.35) * 0.55,
      3.4 + Math.cos(elapsed * 0.5) * 0.25,
      9.6
    );
    this.camera.lookAt(0.5, -18, -36);

    if (this.splashPlane) {
      const planeCycle = (elapsed * 0.08) % 1;
      this.splashPlane.group.position.set(
        26 - planeCycle * 22,
        11 + Math.sin(elapsed * 1.1) * 0.4,
        -24 - planeCycle * 28
      );
      this.splashPlane.propellers.forEach((p) => {
        p.rotation.z += dt * 28;
      });
    }

    for (const c of this.splashClouds) {
      c.mesh.position.x = c.baseX + Math.sin(elapsed * 0.14 + c.speedZ) * 4.5;
    }

    for (const jumper of this.splashJumpers) {
      if (jumper.isSkydiver) {
        jumper.rig.root.position.y = jumper.baseY + Math.sin(elapsed * 2.1) * 0.18;
        jumper.rig.root.position.x = jumper.baseX + Math.cos(elapsed * 1.3) * 0.12;
        jumper.rig.root.rotation.z = -0.18 + Math.sin(elapsed * 1.7) * 0.07;
        animateCharacterRig(jumper.rig, elapsed, 0, { skydiving: true });
      } else {
        jumper.baseY -= jumper.speedY * dt;
        if (jumper.baseY < -36) {
          jumper.baseY = 20;
        }
        const sway = Math.sin(elapsed * 1.15 + jumper.swayPhase);
        jumper.rig.root.position.set(
          jumper.baseX + sway * 1.35,
          jumper.baseY,
          jumper.baseZ + Math.cos(elapsed * 0.8 + jumper.swayPhase) * 0.6
        );
        jumper.rig.root.rotation.z = sway * 0.12;
        animateCharacterRig(jumper.rig, elapsed + jumper.swayPhase, 0, { parachuting: true });
      }
    }
  }

  private updateChristmasSplash(dt: number, elapsed: number) {
    const autoYaw = this.xmasDragging ? 0 : Math.sin(elapsed * 0.25) * 0.08;
    const yaw = this.xmasOrbitYaw + autoYaw;
    const camDist = 7.4;
    const camY = THREE.MathUtils.clamp(2.45 + this.xmasOrbitPitch * 4.2, 1.35, 4.8);
    this.camera.position.set(
      Math.sin(yaw) * camDist,
      camY + Math.sin(elapsed * 0.6) * 0.04,
      Math.cos(yaw) * camDist + 0.35
    );
    this.camera.lookAt(0, 1.45, -0.5);

    if (this.xmasTreeSparkleTimer > 0) {
      this.xmasTreeSparkleTimer = Math.max(0, this.xmasTreeSparkleTimer - dt);
    }
    if (this.xmasPartyTimer > 0) {
      this.xmasPartyTimer = Math.max(0, this.xmasPartyTimer - dt);
    }

    // Twinkling Christmas tree ornaments & star
    const boost = this.xmasTreeSparkleTimer > 0 ? 2.6 : 1.0;
    const fast = this.xmasTreeSparkleTimer > 0 ? 8.5 : 2.8;
    for (let i = 0; i < this.xmasOrnaments.length; i++) {
      const orn = this.xmasOrnaments[i];
      const mat = orn.mesh.material as THREE.MeshStandardMaterial;
      const pulse = 0.65 + 0.55 * Math.sin(elapsed * fast + orn.phase);
      mat.emissiveIntensity = pulse * boost;
      if (i === 0) {
        orn.mesh.rotation.y += dt * (this.xmasTreeSparkleTimer > 0 ? 4.2 : 1.1);
      }
    }

    // Snowfall particles
    if (this.xmasSnowParticles && this.xmasSnowVel) {
      const pos = this.xmasSnowParticles.geometry.attributes.position as THREE.BufferAttribute;
      const arr = pos.array as Float32Array;
      for (let i = 0; i < arr.length / 3; i++) {
        const fall = this.xmasSnowVel[i * 2];
        const drift = this.xmasSnowVel[i * 2 + 1];
        arr[i * 3 + 1] -= fall * dt;
        arr[i * 3] += Math.sin(elapsed * 0.9 + drift + i) * 0.42 * dt;
        if (arr[i * 3 + 1] < 0) {
          arr[i * 3 + 1] = 15 + Math.random() * 2;
          arr[i * 3] = (Math.random() - 0.5) * 30;
          arr[i * 3 + 2] = (Math.random() - 0.5) * 26 - 2;
        }
      }
      pos.needsUpdate = true;
    }

    // Bonfire embers
    for (const em of this.xmasBonfireEmbers) {
      em.mesh.position.y += em.speedY * dt;
      if (em.mesh.position.y > 2.4) em.mesh.position.y = 0.35;
      em.mesh.position.x = em.baseX + Math.sin(elapsed * 2.2 + em.phase) * 0.14;
      em.mesh.position.z = em.baseZ + Math.cos(elapsed * 1.9 + em.phase) * 0.14;
    }

    // Characters animating / cheering / dancing in snow
    const partyEmotes: EmoteId[] = ['wave', 'booyah_dance', 'applause', 'laugh', 'spin_jump'];
    for (let i = 0; i < this.xmasCharacters.length; i++) {
      const ch = this.xmasCharacters[i];
      if (ch.cheerTimer > 0) {
        ch.cheerTimer = Math.max(0, ch.cheerTimer - dt);
      }
      const isCheering = ch.cheerTimer > 0 || this.xmasPartyTimer > 0;
      ch.rig.root.position.copy(ch.basePos);
      if (isCheering) {
        ch.rig.root.position.y = Math.abs(Math.sin(elapsed * 5.2 + ch.phase)) * 0.16;
      }
      const activeEmote: EmoteId | null = isCheering
        ? partyEmotes[i % partyEmotes.length]
        : ch.id === 'kael'
        ? 'wave'
        : null;
      animateCharacterRig(ch.rig, elapsed + ch.phase, 0, {
        emoteId: activeEmote,
        emoteTime: elapsed + ch.phase,
        hasWeapon: false,
      });
    }

    // Flying interactive snowballs
    for (let i = this.xmasSnowballs.length - 1; i >= 0; i--) {
      const sb = this.xmasSnowballs[i];
      sb.vel.y -= 14 * dt;
      sb.mesh.position.addScaledVector(sb.vel, dt);
      sb.life -= dt;
      if (sb.mesh.position.y <= 0.1 || sb.life <= 0) {
        this.spawnSnowBurst(sb.mesh.position.clone(), 16, 0xf8fafc);
        gameAudio.playChristmasChime();
        this.christmasSplashGroup.remove(sb.mesh);
        sb.mesh.geometry.dispose();
        (sb.mesh.material as THREE.Material).dispose();
        this.xmasSnowballs.splice(i, 1);
      }
    }

    // Snow impact puff bursts
    for (let i = this.xmasSnowBursts.length - 1; i >= 0; i--) {
      const bp = this.xmasSnowBursts[i];
      bp.vel.y -= 9.5 * dt;
      bp.mesh.position.addScaledVector(bp.vel, dt);
      bp.life -= dt;
      bp.mesh.scale.setScalar(Math.max(0.05, bp.life * 1.4));
      if (bp.life <= 0 || bp.mesh.position.y < 0) {
        this.christmasSplashGroup.remove(bp.mesh);
        this.xmasSnowBursts.splice(i, 1);
      }
    }
  }

  private updateLobby(dt: number, elapsed: number) {
    const sway = this.lobbyDragging ? 0 : Math.sin(elapsed * 0.45) * 0.08;
    const actorCount = this.lobbyActors.length;
    const camDist = actorCount >= 4 ? 5.65 : actorCount === 3 ? 5.15 : actorCount === 2 ? 4.65 : 4.15;
    const yaw = this.lobbyOrbitYaw + sway;
    const cx = Math.sin(yaw) * camDist;
    const cz = Math.cos(yaw) * camDist;
    this.camera.position.set(cx, 1.82 + Math.sin(elapsed * 0.7) * 0.04, cz);
    this.camera.lookAt(0, 1.18, 0);

    for (const em of this.lobbyEmbers) {
      em.mesh.position.y += em.speedY * dt;
      if (em.mesh.position.y > 4.2) em.mesh.position.y = 0.35;
      em.mesh.position.x = em.baseX + Math.sin(elapsed * 1.4 + em.phase) * 0.16;
      em.mesh.rotation.y += dt * 1.8;
    }

    // Twinkling Christmas tree ornaments in Lobby
    for (let i = 0; i < this.lobbyXmasOrnaments.length; i++) {
      const orn = this.lobbyXmasOrnaments[i];
      const mat = orn.mesh.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = 0.8 + 0.65 * Math.sin(elapsed * 3.1 + orn.phase);
      if (i === 0) orn.mesh.rotation.y += dt * 1.2;
    }

    // Falling 3D snowflakes in Lobby
    if (this.lobbySnowParticles && this.lobbySnowVel) {
      const pos = this.lobbySnowParticles.geometry.attributes.position as THREE.BufferAttribute;
      const arr = pos.array as Float32Array;
      for (let i = 0; i < arr.length / 3; i++) {
        arr[i * 3 + 1] -= this.lobbySnowVel[i * 2] * dt;
        arr[i * 3] += Math.sin(elapsed * 0.9 + this.lobbySnowVel[i * 2 + 1] + i) * 0.35 * dt;
        if (arr[i * 3 + 1] < 0) {
          arr[i * 3 + 1] = 13 + Math.random() * 1.5;
          arr[i * 3] = (Math.random() - 0.5) * 24;
          arr[i * 3 + 2] = (Math.random() - 0.5) * 20 - 2;
        }
      }
      pos.needsUpdate = true;
    }

    for (const actor of this.lobbyActors) {
      if (!actor.isLocal && actor.emoteId) {
        actor.emoteTimer -= dt;
        actor.emoteElapsed += dt;
        if (actor.emoteTimer <= 0) {
          actor.emoteId = null;
          actor.emoteTimer = 0;
          actor.emoteElapsed = 0;
        }
      }
      actor.haloMat.opacity = 0.55 + Math.sin(elapsed * 2.8 + actor.phaseOffset) * 0.25;

      const emoteId = actor.isLocal ? this.activeEmoteId : actor.emoteId;
      const emoteTime = actor.isLocal ? this.activeEmoteElapsed : actor.emoteElapsed;
      const lobbyWind = this.getWorldWind(elapsed);
      animateCharacterRig(actor.rig, elapsed + actor.phaseOffset, 0, {
        aiming: false,
        emoteId,
        emoteTime,
        windDirX: lobbyWind.dirX,
        windDirZ: lobbyWind.dirZ,
        windSpeed: lobbyWind.speed,
      });
    }
  }

  private updateMatch(dt: number, elapsed: number) {
    const safeDt = Math.max(0.001, dt);
    const rawVx = (this.playerX - this.prevPlayerPosX) / safeDt;
    const rawVz = (this.playerZ - this.prevPlayerPosZ) / safeDt;
    this.playerVelX = Math.abs(rawVx) < 40 ? rawVx : 0;
    this.playerVelZ = Math.abs(rawVz) < 40 ? rawVz : 0;
    this.prevPlayerPosX = this.playerX;
    this.prevPlayerPosZ = this.playerZ;

    if (this.phase === 'combat' && this.hp > 0 && this.hp < 45 && !this.isDowned) {
      gameAudio.playLowHpHeartbeat(this.hp / this.maxHp);
    }
    if (this.physicsVfx) {
      this.physicsVfx.update(
        dt,
        elapsed,
        this.playerX,
        this.playerY,
        this.playerZ,
        (gx, gz) => Math.max(this.getTerrainHeight(gx, gz), this.getWaterLevel())
      );
    }
    if (this.phase === 'ended') {
      updateWaterMeshUniforms(
        this.world?.oceanMesh,
        elapsed,
        this.settings.graphicsQuality === 'ultra'
      );
      if (Math.abs(this.camera.fov - 62) > 0.1) {
        this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, 62, 1 - Math.exp(-10 * dt));
        this.camera.updateProjectionMatrix();
      }
      const isDeadPose = this.playerDeathAnimTimer >= 0;
      if (isDeadPose) {
        this.playerDeathAnimTimer = Math.min(1.15, this.playerDeathAnimTimer + dt);
      }
      if (this.playerRig) {
        this.playerRig.root.visible = true;
        this.playerRig.root.position.set(this.playerX, this.playerY, this.playerZ);
        this.playerRig.root.rotation.y = this.playerYaw;
        if (isDeadPose) {
          animateCharacterRig(this.playerRig, elapsed, 0, {
            aiming: false,
            deathProgress: Math.min(1, this.playerDeathAnimTimer / 1.05),
            deathKind: this.playerDeathKind,
          });
        } else {
          animateCharacterRig(this.playerRig, elapsed, 0, { aiming: false });
        }
      }
      // Keep dead bots animated cleanly during ended screen too
      for (let i = 0; i < this.bots.length; i++) {
        const b = this.bots[i];
        if (!b.alive && b.deathAnimTimer !== undefined && b.deathAnimTimer >= 0 && b.deathAnimTimer < 1.2) {
          b.deathAnimTimer = Math.min(1.2, b.deathAnimTimer + dt);
          b.rig.root.position.set(b.x, b.y, b.z);
          b.rig.root.rotation.y = b.yaw;
          animateCharacterRig(b.rig, elapsed, 0, {
            deathProgress: Math.min(1, b.deathAnimTimer / 1.05),
            deathKind: b.deathKind ?? 'body',
          });
        }
      }
      this.camYaw += dt * (isDeadPose ? 0.22 : 0.14);
      if (isDeadPose) {
        const dist = 3.65;
        this.camera.position.set(
          this.playerX - Math.sin(this.camYaw) * dist,
          this.playerY + 1.65,
          this.playerZ - Math.cos(this.camYaw) * dist
        );
        this.camera.lookAt(this.playerX, this.playerY + 0.35, this.playerZ);
      } else {
        const dist = 4.35;
        this.camera.position.set(
          this.playerX - Math.sin(this.camYaw) * dist,
          this.playerY + 1.95,
          this.playerZ - Math.cos(this.camYaw) * dist
        );
        this.camera.lookAt(this.playerX, this.playerY + 1.05, this.playerZ);
      }
      return;
    }

    this.matchDuration += dt;
    this.damageFlash = Math.max(0, this.damageFlash - dt * 2.2);
    this.recoilAmount = Math.max(0, this.recoilAmount - dt * 6);
    this.camShakeAmount = Math.max(0, this.camShakeAmount - dt * 2.8);
    if (this.tremorTimer > 0) {
      this.tremorTimer = Math.max(0, this.tremorTimer - dt);
      if (this.tremorTimer === 0) this.tremorIntensity = 0;
    } else {
      this.tremorIntensity = Math.max(0, this.tremorIntensity - dt * 1.4);
    }
    if (this.collapseBannerTimer > 0) {
      this.collapseBannerTimer = Math.max(0, this.collapseBannerTimer - dt);
      if (this.collapseBannerTimer === 0) this.collapseBanner = null;
    }
    const isSuperOptMatch = Boolean(this.settings.j2PrimeMode) || this.isLowEndDevice;
    if (!isSuperOptMatch) {
      this.updateRain(dt);
      for (let i = 0; i < this.matchXmasOrnaments.length; i++) {
        const orn = this.matchXmasOrnaments[i];
        if (!orn.mesh.visible) continue;
        const mat = orn.mesh.material as THREE.MeshStandardMaterial;
        mat.emissiveIntensity = 0.85 + 0.6 * Math.sin(elapsed * 3.0 + orn.phase);
        if (i % 23 === 0) orn.mesh.rotation.y += dt * 1.1;
      }
    }
    if (!isSuperOptMatch || this.frameCounter % 3 === 0) {
      updateWaterMeshUniforms(
        this.world?.oceanMesh,
        elapsed,
        this.settings.graphicsQuality === 'ultra'
      );
    }
    if (this.grassField) {
      const veh = this.activeVehicle;
      this.grassField.update(
        elapsed,
        this.playerX,
        this.playerY,
        this.playerZ,
        veh ? { x: veh.x, y: veh.y, z: veh.z, radius: veh.kind === 'motorcycle' ? 2.1 : 3.4 } : null
      );
    }
    if (this.trainingDamageWindow.length > 0) {
      const cutoff = this.matchDuration - 3.0;
      this.trainingDamageWindow = this.trainingDamageWindow.filter((e) => e.t >= cutoff);
    }
    for (let i = this.waterBubbles.length - 1; i >= 0; i--) {
      const wb = this.waterBubbles[i];
      wb.life += dt;
      if (wb.life >= wb.maxLife) {
        this.matchGroup.remove(wb.mesh);
        wb.mesh.geometry.dispose();
        (wb.mesh.material as THREE.Material).dispose();
        this.waterBubbles.splice(i, 1);
      } else {
        wb.mesh.position.y += wb.vy * dt;
        wb.mesh.position.x += Math.sin(elapsed * 8 + i) * 0.28 * dt;
        (wb.mesh.material as THREE.MeshBasicMaterial).opacity = 0.72 * (1 - wb.life / wb.maxLife);
      }
    }

    if (this.hitMarkerState.timer > 0) {
      this.hitMarkerState.timer -= dt;
      if (this.hitMarkerState.timer <= 0) {
        this.hitMarkerState.active = false;
      }
    }

    // Update Cake Reward Banner Timer
    if (this.lastCakeRewardBanner) {
      this.lastCakeRewardBanner.timer -= dt;
      if (this.lastCakeRewardBanner.timer <= 0) {
        this.lastCakeRewardBanner = null;
      }
    }

    if (this.vehicleToastTimer > 0) {
      this.vehicleToastTimer -= dt;
      if (this.vehicleToastTimer <= 0) {
        this.vehicleToast = null;
      }
    }

    // Update Battle Bus & 25s Pre-Jump Countdown (Slower Battle Bus flight!)
    if (this.planeModel && this.planeProgress <= 1.25) {
      if (this.phase === 'plane') {
        this.busHornTimer -= dt;
        if (this.busHornTimer <= 0) {
          this.busHornTimer = 8.5;
          gameAudio.playBusHorn(true);
        }
      }

      if (this.planeCountdown > 0) {
        this.planeCountdown = Math.max(0, this.planeCountdown - dt);
        this.planeProgress += dt * (0.14 / 25);

        const ceilSec = Math.ceil(this.planeCountdown);
        if (ceilSec < this.planeCountdownTick && ceilSec >= 1 && ceilSec <= 5) {
          this.planeCountdownTick = ceilSec;
          gameAudio.playCountdownBeep(ceilSec <= 3);
        }

        // Drop a bonus cake inside the bus around 13s left
        if (!this.bonusCakeDropped && this.planeCountdown <= 13.0) {
          this.bonusCakeDropped = true;
          this.playerCakesAvailable += 1;
          if (this.planeCakeMesh) this.planeCakeMesh.visible = true;
          this.planeCakeNotifications = [
            ...this.planeCakeNotifications.slice(-2),
            {
              id: `bonus_cake_${Date.now()}`,
              playerName: 'Presente no Battle Bus',
              rewardText: 'Novo Bolo de Aniversário surgiu no ônibus!',
            },
          ];
          gameAudio.playPickup();
        }

        if (this.planeCountdown <= 0 && !this.planeDoorsOpenedSoundPlayed) {
          this.planeDoorsOpenedSoundPlayed = true;
          this.planeExteriorView = true;
          this.camYaw = this.planeYaw;
          this.camPitch = 0.24;
          gameAudio.playCountdownBeep(true);
          gameAudio.playBusHorn(true);
          if (this.planeCabinStatusMat) {
            this.planeCabinStatusMat.color.setHex(0x22c55e);
            this.planeCabinStatusMat.emissive.setHex(0x22c55e);
          }

          // Spawn Giant Nine-Tails (Kurama) Global Roar Cutscene!
          if (!this.kuramaRig && this.matchMode !== 'gladiadores' && this.matchMode !== 'treinamento') {
            this.kuramaRig = createNineTailsModel();
            const kuramaScale = 22;
            this.kuramaRig.root.scale.setScalar(kuramaScale);
            const pPos = this.planeModel.group.position;
            const sinP = Math.sin(this.planeYaw);
            const cosP = Math.cos(this.planeYaw);
            this.kuramaRig.root.position.set(
              pPos.x + sinP * 88 + cosP * 38,
              pPos.y - 26,
              pPos.z + cosP * 88 - sinP * 38
            );
            this.kuramaRig.root.lookAt(pPos.x, pPos.y, pPos.z);
            this.matchGroup.add(this.kuramaRig.root);
            this.kuramaPhase = 'cutscene';
            this.kuramaTimer = 3.8;
            gameAudio.playKuramaRoar();
          }
        }
      } else {
        this.planeProgress += dt * 0.028;
      }

      _v1.lerpVectors(this.planeStart, this.planeEnd, this.planeProgress);
      this.planeModel.group.position.copy(_v1);
      this.planeModel.propellers.forEach((p) => {
        p.rotation.z += dt * 28;
      });
      if (this.planeCabinGroup) {
        this.planeCabinGroup.position.copy(_v1);
        this.planeCabinGroup.rotation.y = this.planeYaw;
        if (this.planeCabinDoor && this.planeCountdown <= 0) {
          this.planeCabinDoor.rotation.x = THREE.MathUtils.lerp(this.planeCabinDoor.rotation.x, 0.72, Math.min(1, dt * 4));
        }
        if (this.planeCakeMesh && this.planeCakeMesh.visible) {
          this.planeCakeMesh.rotation.y += dt * 1.1;
        }
      }
      if (this.planeProgress > 1.2) {
        this.planeModel.group.visible = false;
      }

      // Animate Nine-Tails (Kurama) Global Roar -> Return Camera -> Lunge & Smoke Plane!
      if (this.kuramaRig && this.kuramaPhase === 'cutscene') {
        this.kuramaTimer -= dt;
        const prog = THREE.MathUtils.clamp(1 - this.kuramaTimer / 3.8, 0, 1);
        const pPos = this.planeModel.group.position;
        const sinP = Math.sin(this.planeYaw);
        const cosP = Math.cos(this.planeYaw);
        this.kuramaRig.root.position.set(
          pPos.x + sinP * 88 + cosP * 38,
          pPos.y - 26 + Math.sin(prog * Math.PI) * 5,
          pPos.z + cosP * 88 - sinP * 38
        );
        this.kuramaRig.root.lookAt(pPos.x, pPos.y, pPos.z);
        animateNineTails(this.kuramaRig, elapsed, 'roar', prog);
        if (this.kuramaTimer <= 0) {
          this.kuramaPhase = 'attack';
          this.kuramaTimer = 2.6;
          this.camYaw = this.planeYaw;
          this.camPitch = 0.24;
        }
      } else if (this.kuramaRig && this.kuramaPhase === 'attack') {
        this.kuramaTimer -= dt;
        const prog = THREE.MathUtils.clamp(1 - this.kuramaTimer / 2.6, 0, 1);
        const pPos = this.planeModel.group.position;
        if (prog < 0.44) {
          const lp = prog / 0.44;
          const sinP = Math.sin(this.planeYaw);
          const cosP = Math.cos(this.planeYaw);
          const startX = pPos.x + sinP * 88 + cosP * 38;
          const startY = pPos.y - 26;
          const startZ = pPos.z + cosP * 88 - sinP * 38;
          this.kuramaRig.root.position.set(
            THREE.MathUtils.lerp(startX, pPos.x, lp),
            THREE.MathUtils.lerp(startY, pPos.y - 8, lp),
            THREE.MathUtils.lerp(startZ, pPos.z, lp)
          );
          this.kuramaRig.root.lookAt(pPos.x, pPos.y, pPos.z);
          animateNineTails(this.kuramaRig, elapsed, 'lunge', lp);
          if (lp >= 0.88 && !this.planeSmoking) {
            this.planeSmoking = true;
            this.damageFlash = 0.42;
            gameAudio.playExplosion(0);
            const blast = new THREE.Mesh(
              new THREE.SphereGeometry(2.6, 14, 12),
              new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.9 })
            );
            blast.position.copy(pPos);
            this.matchGroup.add(blast);
            this.explosions.push({ mesh: blast, life: 0, maxLife: 0.65 });
          }
        } else {
          this.kuramaRig.root.position.y -= dt * 78;
          animateNineTails(this.kuramaRig, elapsed, 'idle', 0);
        }
        if (this.kuramaTimer <= 0) {
          this.matchGroup.remove(this.kuramaRig.root);
          this.kuramaRig = null;
          this.kuramaPhase = 'done';
        }
      }
    }

    // Spawn Mid-match Airdrops (bot authority spawns and broadcasts so all players match)
    if (!this.airdropSpawned1 && this.matchDuration > 25) {
      this.airdropSpawned1 = true;
      if (this.isBotAuthority()) this.spawnAirdrop();
    }
    if (!this.airdropSpawned2 && this.matchDuration > 75) {
      this.airdropSpawned2 = true;
      if (this.isBotAuthority()) this.spawnAirdrop();
    }

    // Update Airdrops descent
    this.airdrops.forEach((d) => {
      if (!d.landed) {
        d.y -= dt * 10;
        const gy = this.getTerrainHeight(d.x, d.z);
        if (d.y <= gy) {
          d.y = gy;
          d.landed = true;
        }
        d.mesh.position.set(d.x, d.y, d.z);
      }
    });

    // Update Safe Zone
    this.updateSafeZone(dt);

    // Update 3D Loot Chests & Light Beams
    this.updateLootChests(dt, elapsed);

    // Update Player State based on Phase
    if (this.phase === 'plane') {
      const px = this.planeModel ? this.planeModel.group.position.x : 0;
      const py = this.planeModel ? this.planeModel.group.position.y : 82;
      const pz = this.planeModel ? this.planeModel.group.position.z : 0;
      this.playerX = px;
      this.playerY = py;
      this.playerZ = pz;

      // Bots inside cabin periodically celebrate opening a birthday cake
      this.cabinBotCakeTimer -= dt;
      if (this.cabinBotCakeTimer <= 0 && this.bots.length > 0) {
        this.cabinBotCakeTimer = 4.2 + Math.random() * 2.5;
        const inPlaneBots = this.bots.filter((b) => b.inPlane);
        if (inPlaneBots.length > 0) {
          const lucky = inPlaneBots[Math.floor(Math.random() * inPlaneBots.length)];
          const lootOptions = [
            '+200 Ouro + Mochila Nv.2',
            '+300 Ouro + Colete Nv.2',
            '+150 Ouro + Mochila Nv.3',
            '+250 Ouro + Parede de Gel',
          ];
          const chosen = lootOptions[Math.floor(Math.random() * lootOptions.length)];
          this.planeCakeNotifications = [
            ...this.planeCakeNotifications.slice(-2),
            {
              id: `bot_cake_${Date.now()}_${Math.random()}`,
              playerName: lucky.name,
              rewardText: `ganhou Bolo: ${chosen}`,
            },
          ];
        }
      }

      if (this.planeProgress >= 0.94 && this.planeCountdown <= 0) {
        this.jumpFromPlane();
      } else if (this.kuramaPhase === 'cutscene' && this.kuramaRig) {
        if (this.planeCabinGroup) this.planeCabinGroup.visible = false;
        if (this.planeModel) this.planeModel.group.visible = true;
        if (this.playerRig) this.playerRig.root.visible = false;

        const kPos = this.kuramaRig.root.position;
        const sinP = Math.sin(this.planeYaw);
        const cosP = Math.cos(this.planeYaw);
        this.camera.position.set(
          px + sinP * 18 - cosP * 38,
          py + 12,
          pz + cosP * 18 + sinP * 38
        );
        this.camera.lookAt(
          THREE.MathUtils.lerp(px, kPos.x, 0.65),
          THREE.MathUtils.lerp(py, kPos.y + 18, 0.65),
          THREE.MathUtils.lerp(pz, kPos.z, 0.65)
        );
      } else if (this.planeExteriorView) {
        if (this.planeCabinGroup) this.planeCabinGroup.visible = false;
        if (this.planeModel) this.planeModel.group.visible = true;
        if (this.playerRig) this.playerRig.root.visible = false;

        const camDist = 24;
        this.camera.position.set(
          px - Math.sin(this.camYaw) * camDist,
          py + 7.2,
          pz - Math.cos(this.camYaw) * camDist
        );
        this.camera.lookAt(
          px + Math.sin(this.camYaw) * 8,
          py - 1.6,
          pz + Math.cos(this.camYaw) * 8
        );
      } else {
        // Interior Spacious 3D Airplane Cabin View with Free Walking & Jumping!
        if (this.planeCabinGroup) this.planeCabinGroup.visible = true;
        if (this.planeModel) this.planeModel.group.visible = false;

        const sinP = Math.sin(this.planeYaw);
        const cosP = Math.cos(this.planeYaw);
        const lookRel = this.camYaw - this.planeYaw;

        const moveFwd =
          (this.keys['KeyW'] || this.keys['ArrowUp'] ? 1 : 0) -
          (this.keys['KeyS'] || this.keys['ArrowDown'] ? 1 : 0) -
          this.touchMoveY;
        const moveSide =
          (this.keys['KeyD'] || this.keys['ArrowRight'] ? 1 : 0) -
          (this.keys['KeyA'] || this.keys['ArrowLeft'] ? 1 : 0) +
          this.touchMoveX;
        const inputLen = Math.hypot(moveFwd, moveSide);
        const sprinting = (this.keys['ShiftLeft'] || this.keys['ShiftRight']) && moveFwd > 0.1;
        const walkSpeed = sprinting ? 7.8 : 5.4;

        let activeWalkSpeed = 0;
        if (inputLen > 0.05) {
          const nf = moveFwd / Math.max(1, inputLen);
          const ns = moveSide / Math.max(1, inputLen);
          const vxLocal = (Math.sin(lookRel) * nf - Math.cos(lookRel) * ns) * walkSpeed;
          const vzLocal = (Math.cos(lookRel) * nf + Math.sin(lookRel) * ns) * walkSpeed;
          activeWalkSpeed = Math.hypot(vxLocal, vzLocal);

          let nextLX = THREE.MathUtils.clamp(this.cabinLocalX + vxLocal * dt, -4.45, 4.45);
          let nextLZ = THREE.MathUtils.clamp(this.cabinLocalZ + vzLocal * dt, -14.2, 14.2);

          // Gently keep clear of central cake pedestal at (0, 4.5)
          const dxCake = nextLX;
          const dzCake = nextLZ - 4.5;
          const dCake = Math.hypot(dxCake, dzCake);
          if (dCake < 0.95 && dCake > 0.001) {
            nextLX = (dxCake / dCake) * 0.95;
            nextLZ = 4.5 + (dzCake / dCake) * 0.95;
          }

          this.cabinLocalX = nextLX;
          this.cabinLocalZ = nextLZ;

          const desiredWorldYaw = this.planeYaw + Math.atan2(vxLocal, vzLocal);
          let yawDiff = desiredWorldYaw - this.cabinPlayerYaw;
          while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
          while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
          this.cabinPlayerYaw += yawDiff * Math.min(1, dt * 12);

          if (this.cabinLocalY <= 0.05) {
            this.footstepTimer -= dt;
            if (this.footstepTimer <= 0) {
              this.footstepTimer = sprinting ? 0.3 : 0.42;
              gameAudio.playFootstep({ surface: 'metal', sprinting });
            }
          }
        }

        // In-cabin jump gravity
        if (this.keys['Space'] && this.planeCountdown > 0 && this.cabinLocalY <= 0.05) {
          this.cabinLocalVy = 7.5;
          gameAudio.playJump();
        }
        if (this.cabinLocalVy !== 0 || this.cabinLocalY > 0) {
          this.cabinLocalVy -= 22 * dt;
          this.cabinLocalY += this.cabinLocalVy * dt;
          if (this.cabinLocalY <= 0) {
            this.cabinLocalY = 0;
            this.cabinLocalVy = 0;
          }
        }

        if (this.playerRig) {
          this.playerRig.root.visible = true;
          this.playerRig.root.position.set(
            px + this.cabinLocalX * cosP + this.cabinLocalZ * sinP,
            py + this.cabinLocalY,
            pz - this.cabinLocalX * sinP + this.cabinLocalZ * cosP
          );
          this.playerRig.root.rotation.y = this.cabinPlayerYaw;
          if (activeWalkSpeed > 0.6) {
            this.activeEmoteId = null;
          }
          animateCharacterRig(this.playerRig, elapsed, activeWalkSpeed, {
            aiming: false,
            emoteId: this.activeEmoteId,
            emoteTime: this.activeEmoteElapsed,
          });
        }

        // Third-person camera inside the spacious cabin clamped safely inside the walls
        const camBackDist = 3.35;
        const camLocalX = THREE.MathUtils.clamp(
          this.cabinLocalX - Math.sin(lookRel) * camBackDist,
          -5.3,
          5.3
        );
        const camLocalZ = THREE.MathUtils.clamp(
          this.cabinLocalZ - Math.cos(lookRel) * camBackDist,
          -15.6,
          15.6
        );
        const camLocalY = THREE.MathUtils.clamp(
          this.cabinLocalY + 1.95 + Math.sin(this.camPitch) * 1.15,
          0.7,
          3.85
        );
        const targetLocalX = this.cabinLocalX + Math.sin(lookRel) * 5.0;
        const targetLocalZ = this.cabinLocalZ + Math.cos(lookRel) * 5.0;
        const targetLocalY = this.cabinLocalY + 1.35 - Math.sin(this.camPitch) * 2.2;

        this.camera.position.set(
          px + camLocalX * cosP + camLocalZ * sinP,
          py + camLocalY,
          pz - camLocalX * sinP + camLocalZ * cosP
        );
        this.camera.lookAt(
          px + targetLocalX * cosP + targetLocalZ * sinP,
          py + targetLocalY,
          pz - targetLocalX * sinP + targetLocalZ * cosP
        );
      }
    } else if (this.phase === 'skydiving' || this.phase === 'parachute') {
      this.updateAirborneMovement(dt, elapsed);
      this.updateThirdPersonCamera(dt, 4.4);
    } else if (this.phase === 'combat') {
      this.updatePlayerCombat(dt, elapsed);
      const wheelieExtraDist =
        this.activeVehicle?.kind === 'motorcycle' ? (this.activeVehicle.wheeliePitch ?? 0) * 1.35 : 0;
      const vehDist =
        this.activeVehicleSeatIndex === 0
          ? this.activeVehicle?.kind === 'plane'
            ? 12.2
            : this.activeVehicle?.kind === 'motorcycle'
            ? 5.6 + wheelieExtraDist
            : 6.2
          : this.isAiming
          ? 2.2
          : this.activeVehicle?.kind === 'plane'
          ? 11.5
          : 5.2;
      this.updateThirdPersonCamera(dt, this.activeVehicle ? vehDist : this.isAiming ? 1.85 : 3.45);
    }

    // Update Vehicles, Bots, Remote Players, Projectiles, Grenades, Explosions
    this.updateVehicles(dt);
    this.updateBots(dt, elapsed);
    this.updateRemotePlayers(dt, elapsed);
    this.updateGrenades(dt);
    this.updateC4Charges(dt);
    this.updateDestructibleBuildings(dt);
    this.updateSandboxAiJets(dt);
    this.updateFX(dt);

    // Track directional sun shadow frustum smoothly around player
    if (this.sunLight && !this.isSoftwareGl && !this.settings.showTouchControls) {
      this.sunLight.position.set(this.playerX + 70, 120, this.playerZ + 55);
      this.sunLight.target.position.set(this.playerX, this.playerY, this.playerZ);
      this.sunLight.target.updateMatrixWorld();
    }

    // Broadcast local player state to online room at ~18 Hz
    if (this.onlineBridge) {
      this.netStateTimer += dt;
      if (this.netStateTimer >= 0.055) {
        this.netStateTimer = 0;
        this.onlineBridge.sendState({
          x: this.playerX,
          y: this.playerY,
          z: this.playerZ,
          yaw: this.phase === 'plane' ? this.cabinPlayerYaw : this.playerYaw,
          pitch: this.camPitch,
          phase: this.phase,
          weaponId: this.getActiveWeapon().id,
          skinId: this.lobbySkinId,
          crouching: this.isCrouching,
          prone: this.isProne,
          downed: this.isDowned,
          aiming: this.isAiming,
          speed: this.playerSpeed,
          hp: Math.ceil(this.hp),
          emoteId: this.activeEmoteId,
          emoteTime: this.activeEmoteElapsed,
          vestLv: this.vestLv,
          helmetLv: this.helmetLv,
          backpackLv: this.backpackLv,
          vehicleId: this.activeVehicle?.id ?? null,
          seatIndex: this.activeVehicleSeatIndex ?? null,
          ...(this.phase === 'plane'
            ? { cabinX: this.cabinLocalX, cabinY: this.cabinLocalY, cabinZ: this.cabinLocalZ }
            : {}),
        });
      }
    }

    // Rotate nearby visible loot items (strict frustum + occlusion culling handled in runMatchFovCulling)
    if (this.world) {
      const isMobile = this.settings.showTouchControls;
      const rotRange = isMobile ? 38 : 75;
      for (const loot of this.world.loots) {
        if (loot.collected || !loot.mesh.visible) continue;
        const dx = Math.abs(loot.x - this.playerX);
        const dz = Math.abs(loot.z - this.playerZ);
        if (dx < rotRange && dz < rotRange) {
          loot.mesh.rotation.y += dt * 1.4;
        }
      }
    }

    // Gladiadores Round Timers & Transitions
    if (this.matchMode === 'gladiadores') {
      if (this.gladRoundCountdown > 0) {
        const prevCeil = Math.ceil(this.gladRoundCountdown);
        this.gladRoundCountdown = Math.max(0, this.gladRoundCountdown - dt);
        const nextCeil = Math.ceil(this.gladRoundCountdown);
        if (nextCeil < prevCeil && nextCeil > 0) {
          gameAudio.playCountdownBeep(false);
        }
        if (this.gladRoundCountdown <= 0) {
          this.gladRoundBanner = 'VALENDO! ELIMINE O ADVERSÁRIO!';
          this.gladRoundBannerTimer = 1.4;
          gameAudio.playCountdownBeep(true);
        }
      }
      if (this.gladRoundBannerTimer > 0) {
        this.gladRoundBannerTimer -= dt;
        if (this.gladRoundBannerTimer <= 0) {
          this.gladRoundBanner = null;
        }
      }
      if (this.gladResetTimer > 0) {
        this.gladResetTimer -= dt;
        if (this.gladResetTimer <= 0) {
          this.setupGladiadoresRound(this.gladRound + 1);
        }
      }
    }

    // Age minimap blips & radial crosshair sound indicators
    this.minimapBlips = this.minimapBlips
      .map((b) => ({ ...b, age: b.age + dt }))
      .filter((b) => b.age < 2.2);
    if (this.soundIndicators.length > 0) {
      this.soundIndicators = this.soundIndicators
        .map((s) => ({ ...s, age: s.age + dt }))
        .filter((s) => s.age < s.maxAge);
    }

    // Check Booyah! / Round Win (requires at least 1 enemy at match start)
    const aliveEnemyBots = this.bots.filter((b) => b.alive && !b.isAlly).length;
    const aliveEnemyRemoteHumans = Array.from(this.remotePlayers.values()).filter(
      (r) => r.alive && !r.isAlly
    ).length;
    if (this.initialEnemyCount > 0) {
      if (this.matchMode === 'gladiadores') {
        if (aliveEnemyBots === 0 && aliveEnemyRemoteHumans === 0 && this.hp > 0 && this.gladResetTimer <= 0) {
          this.gladPlayerWins += 1;
          if (this.gladPlayerWins >= 3) {
            this.finishMatch(true);
          } else {
            this.gladRoundBanner = `VITÓRIA NO ROUND ${this.gladRound}!`;
            this.gladRoundBannerTimer = 2.0;
            this.gladResetTimer = 2.0;
            gameAudio.playBooyah(false);
          }
        }
      } else if (this.matchMode !== 'treinamento') {
        if (aliveEnemyBots === 0 && aliveEnemyRemoteHumans === 0 && this.hp > 0) {
          this.finishMatch(true);
        }
      }
    }

    // Publish HUD snapshot (~11 Hz on mobile, ~24 Hz on desktop, 60 Hz during white pulse / finisher)
    this.hudPublishTimer += dt;
    const hudInterval =
      this.finisherPulse > 0 || this.finisherTimer > 0
        ? 0.016
        : this.settings.showTouchControls
        ? 0.085
        : 0.042;
    if (this.hudPublishTimer >= hudInterval) {
      this.hudPublishTimer = 0;
      this.publishHud();
    }
  }

  private updateRemotePlayers(dt: number, elapsed: number) {
    const smooth = 1 - Math.exp(-14 * dt);
    const planePosX = this.planeModel ? this.planeModel.group.position.x : 0;
    const planePosY = this.planeModel ? this.planeModel.group.position.y : 220;
    const planePosZ = this.planeModel ? this.planeModel.group.position.z : 0;
    const sinP = Math.sin(this.planeYaw);
    const cosP = Math.cos(this.planeYaw);

    for (const rp of this.remotePlayers.values()) {
      if (!rp.alive || rp.phase === 'ended') {
        if (rp.deathAnimTimer !== undefined && rp.deathAnimTimer >= 0) {
          rp.deathAnimTimer = Math.min(1.2, rp.deathAnimTimer + dt);
          rp.rig.root.visible = true;
          rp.rig.root.position.set(rp.x, rp.y, rp.z);
          rp.rig.root.rotation.y = rp.yaw;
          animateCharacterRig(rp.rig, elapsed, 0, {
            deathProgress: Math.min(1, rp.deathAnimTimer / 1.05),
            deathKind: rp.deathKind ?? 'body',
          });
          continue;
        }
        rp.rig.root.visible = false;
        continue;
      }
      if (rp.emoteId) {
        rp.emoteTime += dt;
      }

      if (rp.phase === 'plane') {
        if (this.phase === 'plane' && !this.planeExteriorView) {
          const lx = rp.cabinX;
          const ly = rp.cabinY;
          const lz = rp.cabinZ;
          rp.rig.root.visible = true;
          rp.rig.root.position.set(
            planePosX + lx * cosP + lz * sinP,
            planePosY + ly,
            planePosZ - lx * sinP + lz * cosP
          );
          rp.yaw = rp.targetYaw;
          rp.rig.root.rotation.y = rp.yaw;
          animateCharacterRig(rp.rig, elapsed, rp.speed, {
            aiming: false,
            emoteId: rp.emoteId,
            emoteTime: rp.emoteTime,
          });
        } else {
          rp.rig.root.visible = false;
        }
        continue;
      }

      if (rp.muzzleTimer > 0) {
        rp.muzzleTimer -= dt;
        if (rp.muzzleTimer <= 0) rp.rig.muzzleFlash.visible = false;
      }
      rp.recoil = Math.max(0, rp.recoil - dt * 5);

      // Seated inside a 4-seat Jeep
      if (rp.vehicleId && rp.seatIndex !== null && this.world) {
        const veh = this.world.vehicles.find((vh) => vh.id === rp.vehicleId);
        if (veh) {
          const pos = getVehicleSeatWorldPos(veh, rp.seatIndex);
          rp.x = pos.x;
          rp.y = pos.y;
          rp.z = pos.z;
          rp.yaw = rp.seatIndex === 0 ? veh.yaw : rp.targetYaw;
          rp.rig.root.visible = veh.kind !== 'plane';
          rp.rig.root.scale.setScalar(veh.kind === 'supercar' ? 0.6 : 1);
          rp.rig.root.rotation.order = 'YXZ';
          rp.rig.root.position.set(rp.x, rp.y, rp.z);
          rp.rig.root.rotation.y = rp.yaw;
          rp.rig.root.rotation.x = veh.kind === 'motorcycle' ? -(veh.wheeliePitch ?? 0) * 0.85 : 0;
          animateCharacterRig(rp.rig, elapsed, 0, {
            seated: true,
            isDriver: rp.seatIndex === 0,
            isMotorcycle: veh.kind === 'motorcycle',
            wheeliePitch: veh.wheeliePitch ?? 0,
            aiming: rp.aiming,
            recoil: rp.recoil,
          });
          continue;
        }
      }

      const wasVisible = rp.rig.root.visible;
      rp.rig.root.visible = true;
      rp.rig.root.scale.setScalar(1);
      const jumpDist = Math.hypot(rp.targetX - rp.x, rp.targetY - rp.y, rp.targetZ - rp.z);
      if (!wasVisible || jumpDist > 35) {
        rp.x = rp.targetX;
        rp.y = rp.targetY;
        rp.z = rp.targetZ;
      } else {
        rp.x = THREE.MathUtils.lerp(rp.x, rp.targetX, smooth);
        rp.y = THREE.MathUtils.lerp(rp.y, rp.targetY, smooth);
        rp.z = THREE.MathUtils.lerp(rp.z, rp.targetZ, smooth);
      }
      rp.yaw = rp.targetYaw;

      rp.rig.root.position.set(rp.x, rp.y, rp.z);
      rp.rig.root.rotation.y = rp.yaw;
      if (rp.phase === 'combat' && rp.speed > 1.35) {
        rp.stepTimer = (rp.stepTimer ?? 0.2) - dt;
        if (rp.stepTimer <= 0) {
          const sprinting = rp.speed > 7.2 && !rp.crouching;
          rp.stepTimer = rp.crouching ? 0.56 : sprinting ? 0.31 : 0.44;
          const dist = Math.hypot(rp.x - this.playerX, rp.z - this.playerZ);
          if (dist < 34) {
            const pan = this.getSpatialAudioPan(rp.x, rp.z);
            gameAudio.playFootstep({
              surface: this.getFootstepSurface(rp.x, rp.y, rp.z),
              sprinting,
              crouching: rp.crouching,
              distance: dist,
              pan,
            });
            if (!rp.isAlly && !rp.crouching) {
              this.pushSoundIndicator(
                `step_${rp.uid}`,
                'footstep',
                rp.x,
                rp.z,
                (1 - dist / 34) * (sprinting ? 1 : 0.78),
                0.7,
                false
              );
            }
          }
        }
      }
      if (rp.downed || rp.prone) {
        rp.hitboxMesh.scale.set(1.3, 0.55, 1.3);
        rp.hitboxMesh.position.y = 0.42;
      } else if (rp.crouching) {
        rp.hitboxMesh.scale.set(1.05, 0.72, 1.05);
        rp.hitboxMesh.position.y = 0.68;
      } else {
        rp.hitboxMesh.scale.set(1, 1, 1);
        rp.hitboxMesh.position.y = 0.92;
      }
      const rpGy = this.getTerrainHeight(rp.x, rp.z, rp.y, true);
      const rpWater = this.getWaterLevel();
      const rpInWater = rpWater > -500 && rpGy < rpWater - 0.55 && rp.y <= rpWater - 0.7;
      animateCharacterRig(rp.rig, elapsed, rp.speed, {
        skydiving: rp.phase === 'skydiving',
        parachuting: rp.phase === 'parachute',
        crouching: rp.crouching && !rpInWater,
        prone: rp.prone && !rpInWater,
        downed: rp.downed,
        swimming: rpInWater,
        inWater: rpInWater,
        aiming: rp.aiming,
        recoil: rp.recoil,
        emoteId: rp.emoteId,
        emoteTime: rp.emoteTime,
      });
    }
  }

  private updateAirborneMovement(dt: number, elapsed: number) {
    const moveFwd = (this.keys['KeyW'] || this.keys['ArrowUp'] ? 1 : 0) - (this.keys['KeyS'] || this.keys['ArrowDown'] ? 1 : 0) - this.touchMoveY;
    const moveSide = (this.keys['KeyD'] || this.keys['ArrowRight'] ? 1 : 0) - (this.keys['KeyA'] || this.keys['ArrowLeft'] ? 1 : 0) + this.touchMoveX;

    const isChute = this.phase === 'parachute';
    const horizSpeed = isChute ? 14 : 19;
    const fallSpeed = isChute ? -5.8 : moveFwd > 0.2 ? -21 : -13.5;

    const sin = Math.sin(this.camYaw);
    const cos = Math.cos(this.camYaw);
    const vx = (sin * moveFwd - cos * moveSide) * horizSpeed;
    const vz = (cos * moveFwd + sin * moveSide) * horizSpeed;

    const islandBound =
      this.mapId === 'laguna'
        ? LAGUNA_ISLAND_RADIUS - 8
        : this.mapId === 'metropole'
        ? METROPOLE_RADIUS - 8
        : this.mapId === 'ruina'
        ? RUINA_RADIUS - 8
        : this.mapId === 'sandbox'
        ? SANDBOX_RADIUS - 8
        : this.mapId === 'bermuda2'
        ? BERMUDA2_ISLAND_RADIUS - 8
        : ISLAND_RADIUS - 8;
    const prevAirY = this.playerY;
    const resolvedAir = this.resolveCollisions(
      THREE.MathUtils.clamp(this.playerX + vx * dt, -islandBound, islandBound),
      THREE.MathUtils.clamp(this.playerZ + vz * dt, -islandBound, islandBound),
      0.45,
      this.playerY
    );
    this.playerX = resolvedAir.x;
    this.playerZ = resolvedAir.z;
    this.playerY += fallSpeed * dt;
    this.playerYaw = this.camYaw;

    // Sample TRUE 3D surface directly beneath player so you can land on ANY rooftop, 100-story tower, deck, or rubble!
    const gy = this.getTerrainHeight(this.playerX, this.playerZ, Math.max(prevAirY, this.playerY));
    const waterLvl = this.getWaterLevel();
    const alt = this.playerY - gy;
    if (this.phase === 'skydiving' && alt < 38) {
      this.phase = 'parachute';
      gameAudio.playParachuteDeploy();
    }
    const stillAirborne = this.phase === 'skydiving' || this.phase === 'parachute';
    gameAudio.updateAirborneWind(stillAirborne, Math.abs(fallSpeed), this.phase === 'parachute');

    if (gy < waterLvl - 0.55 && this.playerY <= waterLvl - 0.95) {
      this.playerY = waterLvl - 1.02;
      this.playerVy = 0;
      this.isGrounded = true;
      this.isSwimming = true;
      this.phase = 'combat';
      gameAudio.stopAirborneWind();
      gameAudio.playWaterSplash(false);
    } else if (alt <= 0.12) {
      this.playerY = gy;
      this.playerVy = 0;
      this.isGrounded = true;
      this.phase = 'combat';
      gameAudio.stopAirborneWind();
      gameAudio.playLand(this.getFootstepSurface(this.playerX, this.playerY, this.playerZ));
    }

    if (this.playerRig) {
      this.playerRig.root.position.set(this.playerX, this.playerY, this.playerZ);
      this.playerRig.root.rotation.y = this.playerYaw;
      if (this.phase === 'combat') {
        this.playerRig.root.rotation.z = 0;
        this.playerRig.root.rotation.x = 0;
      } else {
        const bankTarget = THREE.MathUtils.clamp(-moveSide * (isChute ? 0.24 : 0.34), -0.4, 0.4);
        const pitchTarget = THREE.MathUtils.clamp(moveFwd * (isChute ? 0.12 : 0.24), -0.22, 0.28);
        const kAir = 1 - Math.exp(-8 * dt);
        this.playerRig.root.rotation.z = THREE.MathUtils.lerp(this.playerRig.root.rotation.z, bankTarget, kAir);
        this.playerRig.root.rotation.x = THREE.MathUtils.lerp(this.playerRig.root.rotation.x, pitchTarget, kAir);
      }
      const airWind = this.getWorldWind(elapsed, 2.4);
      animateCharacterRig(this.playerRig, elapsed, 0, {
        skydiving: this.phase === 'skydiving',
        parachuting: this.phase === 'parachute',
        hasJetpack: this.hasJetpack,
        windDirX: airWind.dirX,
        windDirZ: airWind.dirZ,
        windSpeed: airWind.speed,
        moveVelX: vx,
        moveVelZ: vz,
        verticalVel: fallSpeed,
        inAir: true,
      });
    }
    if (this.playerShadow) {
      this.playerShadow.position.set(this.playerX, Math.max(gy, waterLvl) + 0.05, this.playerZ);
    }
  }

  private updatePlayerCombat(dt: number, elapsed: number) {
    // Cooldowns & Active Skill
    if (this.skillCooldownLeft > 0) {
      this.skillCooldownLeft = Math.max(0, this.skillCooldownLeft - dt);
    }
    if (this.skillActive) {
      this.skillTimer -= dt;
      if (this.lobbyCharacterId === 'krono' || this.lobbyCharacterId === 'alok') {
        this.hp = Math.min(this.maxHp, this.hp + 8 * dt);
      } else if (this.lobbyCharacterId === 'hana') {
        this.hp = Math.min(this.maxHp, this.hp + 6 * dt);
      } else if (this.lobbyCharacterId === 'boli') {
        this.hp = Math.min(this.maxHp, this.hp + 4 * dt);
      }
      if (this.skillTimer <= 0) {
        this.skillActive = false;
        if (this.playerRig) this.playerRig.auraRing.visible = false;
      }
    }

    // EP -> HP Passive Regeneration (Iconic Free Fire mechanic)
    if (this.ep > 0 && this.hp < this.maxHp) {
      const conv = Math.min(this.ep, 2.5 * dt);
      this.ep -= conv;
      this.hp = Math.min(this.maxHp, this.hp + conv);
    }

    // Reload Timer
    if (this.isReloading) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        this.isReloading = false;
        const eq = this.getActiveWeapon();
        const spec = WEAPONS[eq.id];
        const needed = spec.magSize - eq.ammoInMag;
        const take = Math.min(needed, eq.reserveAmmo);
        eq.ammoInMag += take;
        eq.reserveAmmo -= take;
      }
    }

    // Heal Timer
    if (this.isHealing) {
      this.healTimer -= dt;
      if (this.healTimer <= 0) {
        this.isHealing = false;
        if (this.medkits > 0) {
          this.medkits--;
          this.hp = Math.min(this.maxHp, this.hp + 75);
          gameAudio.playHeal();
        }
      }
    }

    // Muzzle flash decay
    if (this.muzzleTimer > 0) {
      this.muzzleTimer -= dt;
      if (this.muzzleTimer <= 0 && this.playerRig) {
        this.playerRig.muzzleFlash.visible = false;
      }
    }

    // White pulse fade-out & Finisher execution animation
    if (this.finisherPulse > 0) {
      this.finisherPulse = Math.max(0, this.finisherPulse - dt * 2.05);
    }
    if (this.finisherTimer > 0) {
      this.finisherTimer = Math.max(0, this.finisherTimer - dt);
      const prog = 1 - this.finisherTimer / Math.max(0.1, this.finisherDuration);
      const targetBot = this.finisherTargetBotId
        ? this.bots.find((b) => b.id === this.finisherTargetBotId) || null
        : null;
      const wId = this.finisherWeaponId || this.getActiveWeapon().id;

      if (targetBot && targetBot.alive) {
        const faceYaw = Math.atan2(targetBot.x - this.playerX, targetBot.z - this.playerZ);
        this.playerYaw = faceYaw;
        this.camYaw = faceYaw;
        const holdDist = 0.92;
        const bx = this.playerX + Math.sin(faceYaw) * holdDist;
        const bz = this.playerZ + Math.cos(faceYaw) * holdDist;
        targetBot.x = bx;
        targetBot.z = bz;
        if (this.finisherInWater) {
          const wLvl = this.getWaterLevel();
          this.playerY = wLvl - 1.48;
          targetBot.y = wLvl - 1.52;
          if (Math.random() < 0.45) {
            this.spawnWaterBubble(
              (this.playerX + targetBot.x) * 0.5 + (Math.random() - 0.5) * 0.7,
              targetBot.y + 0.4,
              (this.playerZ + targetBot.z) * 0.5 + (Math.random() - 0.5) * 0.7
            );
          }
        } else {
          targetBot.y = this.getTerrainHeight(bx, bz, targetBot.y);
        }
        targetBot.yaw = faceYaw;
      }

      const fireShotFx = (spread = 0.04, pellets = 1, dmgPop = 220, isKillHit = false) => {
        if (this.playerRig) {
          this.playerRig.muzzleFlash.visible = true;
          this.playerRig.muzzleFlash.rotation.z = Math.random() * Math.PI;
          this.muzzleTimer = 0.075;
        }
        const tx = targetBot ? targetBot.x : this.playerX + Math.sin(this.playerYaw) * 0.92;
        const ty = targetBot ? targetBot.y + 0.44 : this.playerY + 0.44;
        const tz = targetBot ? targetBot.z : this.playerZ + Math.cos(this.playerYaw) * 0.92;
        const sx = this.playerX + Math.sin(this.playerYaw) * 0.35;
        const sy = this.playerY + 1.05;
        const sz = this.playerZ + Math.cos(this.playerYaw) * 0.35;
        for (let k = 0; k < pellets; k++) {
          this.spawnTracer(
            _v1.set(sx, sy, sz),
            _v2.set(
              tx + (Math.random() - 0.5) * spread,
              ty + (Math.random() - 0.5) * spread * 0.5,
              tz + (Math.random() - 0.5) * spread
            ),
            0xfef08a
          );
        }
        if (isKillHit) {
          gameAudio.playFinisherImpact(wId);
          this.finisherPulse = Math.max(this.finisherPulse, 0.32);
          if (targetBot && targetBot.alive) {
            this.spawnDamageNumber(targetBot.x, targetBot.y + 0.9, targetBot.z, 999, true);
            this.damageBot(targetBot, 9999, true, true);
          }
        } else {
          gameAudio.playGunshot(wId, 0);
          gameAudio.playHitmarker(false, false);
          if (targetBot && targetBot.alive) {
            this.spawnDamageNumber(targetBot.x, targetBot.y + 0.72, targetBot.z, dmgPop, false);
          }
        }
      };

      if (wId === 'katana') {
        if ((this.finisherStageMask & 1) === 0 && prog >= 0.34) {
          this.finisherStageMask |= 1;
          gameAudio.playFinisherStart();
          if (targetBot) this.spawnKatanaSlashArc(targetBot.x, targetBot.y + 0.52, targetBot.z, this.playerYaw, 0.55);
        }
        if (!this.finisherImpactDone && prog >= 0.68) {
          this.finisherImpactDone = true;
          this.finisherStageMask |= 2;
          gameAudio.playFinisherImpact('katana');
          this.finisherPulse = Math.max(this.finisherPulse, 0.34);
          if (targetBot) {
            this.spawnKatanaSlashArc(targetBot.x, targetBot.y + 0.48, targetBot.z, this.playerYaw, -0.85, 0xfef08a);
            if (targetBot.alive) {
              this.spawnDamageNumber(targetBot.x, targetBot.y + 0.9, targetBot.z, 999, true);
              this.damageBot(targetBot, 9999, true, true);
            }
          }
        }
      } else if (wId === 'mp40' || wId === 'ump') {
        const marks = [0.3, 0.42, 0.54, 0.68];
        marks.forEach((m, idx) => {
          const bit = 1 << idx;
          if ((this.finisherStageMask & bit) === 0 && prog >= m) {
            this.finisherStageMask |= bit;
            const last = idx === marks.length - 1;
            if (last) this.finisherImpactDone = true;
            fireShotFx(0.24, 1, 180, last);
          }
        });
      } else if (wId === 'g18') {
        const marks = [0.5, 0.6, 0.7];
        marks.forEach((m, idx) => {
          const bit = 1 << idx;
          if ((this.finisherStageMask & bit) === 0 && prog >= m) {
            this.finisherStageMask |= bit;
            const last = idx === marks.length - 1;
            if (last) this.finisherImpactDone = true;
            fireShotFx(0.16, 1, 210, last);
          }
        });
      } else if (wId === 'm1887') {
        if ((this.finisherStageMask & 1) === 0 && prog >= 0.18) {
          this.finisherStageMask |= 1;
          gameAudio.playEquip(wId);
        }
        if (!this.finisherImpactDone && prog >= 0.64) {
          this.finisherImpactDone = true;
          this.finisherStageMask |= 2;
          fireShotFx(0.38, 5, 999, true);
        }
      } else if (wId === 'awm') {
        if (!this.finisherImpactDone && prog >= 0.64) {
          this.finisherImpactDone = true;
          this.finisherStageMask |= 1;
          fireShotFx(0.03, 1, 999, true);
        }
        if ((this.finisherStageMask & 2) === 0 && prog >= 0.84) {
          this.finisherStageMask |= 2;
          gameAudio.playEquip(wId);
        }
      } else if (wId === 'desert') {
        if (!this.finisherImpactDone && prog >= 0.64) {
          this.finisherImpactDone = true;
          this.finisherStageMask |= 1;
          fireShotFx(0.05, 1, 999, true);
        }
      } else {
        // ARs (m4a1, scar, ak47, groza): rifle-butt smash -> point-blank double tap
        if ((this.finisherStageMask & 1) === 0 && prog >= 0.18) {
          this.finisherStageMask |= 1;
          gameAudio.playHitmarker(false, false);
          if (targetBot && targetBot.alive) {
            this.spawnDamageNumber(targetBot.x, targetBot.y + 0.65, targetBot.z, 140, false);
          }
        }
        if ((this.finisherStageMask & 2) === 0 && prog >= 0.52) {
          this.finisherStageMask |= 2;
          fireShotFx(0.1, 1, 260, false);
        }
        if (!this.finisherImpactDone && prog >= 0.68) {
          this.finisherImpactDone = true;
          this.finisherStageMask |= 4;
          fireShotFx(0.08, 1, 999, true);
        }
      }

      if (this.playerRig) {
        this.playerRig.root.visible = true;
        this.playerRig.root.position.set(this.playerX, this.playerY, this.playerZ);
        this.playerRig.root.rotation.y = this.playerYaw;
        const combatWind = this.getWorldWind(elapsed);
        animateCharacterRig(this.playerRig, elapsed, 0, {
          finisherWeaponId: wId,
          finisherProgress: prog,
          inWater: this.finisherInWater,
          windDirX: combatWind.dirX,
          windDirZ: combatWind.dirZ,
          windSpeed: combatWind.speed,
        });
      }

      if (this.finisherTimer <= 0) {
        if (this.finisherInWater) {
          this.playerY = this.getWaterLevel() - 1.02;
          gameAudio.playWaterSplash(false);
        }
        this.finisherTargetBotId = null;
        this.finisherWeaponId = null;
        this.finisherTargetName = null;
        this.finisherStageMask = 0;
        this.finisherCamSnap = false;
        this.finisherInWater = false;
      }
      return;
    }

    // Anime Cutscene Ultimate Skill (Goku Kamehameha, Naruto Rasengan, Sasuke/Kakashi Chidori)
    if (this.skillCutsceneTimer > 0 && this.skillCutsceneChar) {
      this.skillCutsceneTimer = Math.max(0, this.skillCutsceneTimer - dt);
      const cid = this.skillCutsceneChar;
      const prog = THREE.MathUtils.clamp(1 - this.skillCutsceneTimer / Math.max(0.1, this.skillCutsceneDuration), 0, 1);

      if ((cid === 'sasuke' || cid === 'kakashi') && prog > 0.42 && prog < 0.78) {
        const dashSpeed = 20;
        const res = this.resolveCollisions(
          this.playerX + Math.sin(this.playerYaw) * dashSpeed * dt,
          this.playerZ + Math.cos(this.playerYaw) * dashSpeed * dt,
          0.45,
          this.playerY
        );
        this.playerX = res.x;
        this.playerZ = res.z;
        this.playerY = this.getTerrainHeight(this.playerX, this.playerZ, this.playerY);
      }

      if (prog >= 0.54 && !this.skillCutsceneApplied) {
        this.skillCutsceneApplied = true;
        const sinY = Math.sin(this.playerYaw);
        const cosY = Math.cos(this.playerYaw);

        if (cid === 'goku') {
          gameAudio.playKamehameha('fire');
          const beamLen = 46;
          const beamMesh = new THREE.Mesh(
            new THREE.CylinderGeometry(1.15, 0.85, beamLen, 16),
            new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.9 })
          );
          beamMesh.rotation.x = Math.PI / 2;
          beamMesh.rotation.z = -this.playerYaw;
          beamMesh.position.set(
            this.playerX + sinY * (beamLen * 0.5 + 1.0),
            this.playerY + 1.15,
            this.playerZ + cosY * (beamLen * 0.5 + 1.0)
          );
          this.matchGroup.add(beamMesh);
          this.skillVfxMeshes.push({ mesh: beamMesh, life: 0, maxLife: 0.95 });

          const innerCore = new THREE.Mesh(
            new THREE.CylinderGeometry(0.45, 0.45, beamLen, 12),
            new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.98 })
          );
          innerCore.rotation.copy(beamMesh.rotation);
          innerCore.position.copy(beamMesh.position);
          this.matchGroup.add(innerCore);
          this.skillVfxMeshes.push({ mesh: innerCore, life: 0, maxLife: 0.85 });

          for (const bot of this.bots) {
            if (!bot.alive || bot.isAlly) continue;
            const dx = bot.x - this.playerX;
            const dz = bot.z - this.playerZ;
            const along = dx * sinY + dz * cosY;
            const perp = Math.abs(dx * cosY - dz * sinY);
            if (along >= -1 && along <= beamLen + 2 && perp <= 3.8) {
              this.spawnDamageNumber(bot.x, bot.y + 1.3, bot.z, 185, true);
              this.damageBot(bot, 185, true, true);
            }
          }
          if (this.onlineBridge) {
            for (const rp of this.remotePlayers.values()) {
              if (!rp.alive || rp.isAlly) continue;
              const dx = rp.x - this.playerX;
              const dz = rp.z - this.playerZ;
              const along = dx * sinY + dz * cosY;
              const perp = Math.abs(dx * cosY - dz * sinY);
              if (along >= -1 && along <= beamLen + 2 && perp <= 3.8) {
                this.spawnDamageNumber(rp.x, rp.y + 1.3, rp.z, 185, true);
                this.onlineBridge.sendPvpHit({ targetId: rp.uid, damage: 185, isHeadshot: true, weaponName: 'Kamehameha' });
              }
            }
          }
        } else if (cid === 'naruto') {
          gameAudio.playExplosion(0);
          const impactX = this.playerX + sinY * 3.4;
          const impactZ = this.playerZ + cosY * 3.4;
          const rasenBlast = new THREE.Mesh(
            new THREE.SphereGeometry(2.2, 18, 16),
            new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.88 })
          );
          rasenBlast.position.set(impactX, this.playerY + 1.2, impactZ);
          this.matchGroup.add(rasenBlast);
          this.explosions.push({ mesh: rasenBlast, life: 0, maxLife: 0.72 });

          for (const bot of this.bots) {
            if (!bot.alive || bot.isAlly) continue;
            if (Math.hypot(bot.x - impactX, bot.z - impactZ) <= 10.5) {
              this.spawnDamageNumber(bot.x, bot.y + 1.3, bot.z, 175, true);
              this.damageBot(bot, 175, true, true);
            }
          }
          if (this.onlineBridge) {
            for (const rp of this.remotePlayers.values()) {
              if (!rp.alive || rp.isAlly) continue;
              if (Math.hypot(rp.x - impactX, rp.z - impactZ) <= 10.5) {
                this.spawnDamageNumber(rp.x, rp.y + 1.3, rp.z, 175, true);
                this.onlineBridge.sendPvpHit({ targetId: rp.uid, damage: 175, isHeadshot: true, weaponName: 'Rasengan Kurama' });
              }
            }
          }
        } else if (cid === 'elgato') {
          // El Gato ULT: "CLAUDEEEEEE!!" golden/orange shockwave + 6 Grok/Claude orbs + 185 AoE damage!
          gameAudio.playExplosion(0);
          const blast = new THREE.Mesh(
            new THREE.SphereGeometry(2.8, 18, 16),
            new THREE.MeshBasicMaterial({
              color: 0xf97316,
              transparent: true,
              opacity: 0.85,
              blending: THREE.AdditiveBlending,
            })
          );
          blast.position.set(this.playerX, this.playerY + 1.25, this.playerZ);
          this.matchGroup.add(blast);
          this.explosions.push({ mesh: blast, life: 0, maxLife: 0.78 });

          const shockRing = new THREE.Mesh(
            new THREE.RingGeometry(1.4, 3.2, 32),
            new THREE.MeshBasicMaterial({
              color: 0xfacc15,
              transparent: true,
              opacity: 0.9,
              side: THREE.DoubleSide,
              blending: THREE.AdditiveBlending,
            })
          );
          shockRing.rotation.x = -Math.PI / 2;
          shockRing.position.set(this.playerX, this.playerY + 0.14, this.playerZ);
          this.matchGroup.add(shockRing);
          this.skillVfxMeshes.push({ mesh: shockRing, life: 0, maxLife: 0.9 });

          // Ring of 6 Grok (cyan) & Claude (orange) energy orbs orbiting the blast!
          for (let i = 0; i < 6; i++) {
            const ang = (i / 6) * Math.PI * 2;
            const orb = new THREE.Mesh(
              new THREE.SphereGeometry(0.45, 14, 12),
              new THREE.MeshBasicMaterial({
                color: i % 2 === 0 ? 0xf97316 : 0x22d3ee,
                transparent: true,
                opacity: 0.95,
              })
            );
            orb.position.set(
              this.playerX + Math.cos(ang) * 4.2,
              this.playerY + 1.35,
              this.playerZ + Math.sin(ang) * 4.2
            );
            this.matchGroup.add(orb);
            this.skillVfxMeshes.push({ mesh: orb, life: 0, maxLife: 0.85 });
          }

          for (const bot of this.bots) {
            if (!bot.alive || bot.isAlly) continue;
            if (Math.hypot(bot.x - this.playerX, bot.z - this.playerZ) <= 13.0) {
              this.spawnDamageNumber(bot.x, bot.y + 1.3, bot.z, 185, true);
              this.damageBot(bot, 185, true, true);
            }
          }
          if (this.onlineBridge) {
            for (const rp of this.remotePlayers.values()) {
              if (!rp.alive || rp.isAlly) continue;
              if (Math.hypot(rp.x - this.playerX, rp.z - this.playerZ) <= 13.0) {
                this.spawnDamageNumber(rp.x, rp.y + 1.3, rp.z, 185, true);
                this.onlineBridge.sendPvpHit({
                  targetId: rp.uid,
                  damage: 185,
                  isHeadshot: true,
                  weaponName: 'ULT CLAUDEEE!!',
                });
              }
            }
          }
        } else {
          // Sasuke Chidori / Kakashi Raikiri
          gameAudio.playExplosion(0);
          const burst = new THREE.Mesh(
            new THREE.SphereGeometry(1.9, 16, 14),
            new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.92 })
          );
          burst.position.set(this.playerX + sinY * 2.2, this.playerY + 1.15, this.playerZ + cosY * 2.2);
          this.matchGroup.add(burst);
          this.explosions.push({ mesh: burst, life: 0, maxLife: 0.55 });

          for (const bot of this.bots) {
            if (!bot.alive || bot.isAlly) continue;
            if (Math.hypot(bot.x - this.playerX, bot.z - this.playerZ) <= 9.2) {
              this.spawnDamageNumber(bot.x, bot.y + 1.3, bot.z, 170, true);
              this.damageBot(bot, 170, true, true);
            }
          }
          if (this.onlineBridge) {
            for (const rp of this.remotePlayers.values()) {
              if (!rp.alive || rp.isAlly) continue;
              if (Math.hypot(rp.x - this.playerX, rp.z - this.playerZ) <= 9.2) {
                this.spawnDamageNumber(rp.x, rp.y + 1.3, rp.z, 170, true);
                this.onlineBridge.sendPvpHit({
                  targetId: rp.uid,
                  damage: 170,
                  isHeadshot: true,
                  weaponName: cid === 'kakashi' ? 'Raikiri' : 'Chidori',
                });
              }
            }
          }
        }
      }

      if (this.playerRig) {
        this.playerRig.root.visible = true;
        this.playerRig.root.position.set(this.playerX, this.playerY, this.playerZ);
        this.playerRig.root.rotation.y = this.playerYaw;
        const combatWind = this.getWorldWind(elapsed);
        animateCharacterRig(this.playerRig, elapsed, 0, {
          cutsceneSkillId: cid,
          cutsceneProgress: prog,
          hasJetpack: this.hasJetpack,
          windDirX: combatWind.dirX,
          windDirZ: combatWind.dirZ,
          windSpeed: combatWind.speed,
        });
      }

      if (this.skillCutsceneTimer <= 0) {
        this.skillCutsceneChar = null;
      }
      return;
    }

    // Authored bomb / explosion launch & recovery animation (replaces ragdoll)
    if (this.playerBlastTimer > 0 && this.playerRig) {
      this.playerBlastTimer = Math.max(0, this.playerBlastTimer - dt);
      const prog = 1 - this.playerBlastTimer / Math.max(0.1, this.playerBlastDuration);
      if (prog < 0.72) {
        this.playerBlastVy -= 19 * dt;
        const drag = Math.exp(-(prog > 0.44 ? 6.5 : 1.1) * dt);
        this.playerBlastVx *= drag;
        this.playerBlastVz *= drag;
        const res = this.resolveCollisions(
          this.playerX + this.playerBlastVx * dt,
          this.playerZ + this.playerBlastVz * dt,
          0.45,
          this.playerY
        );
        this.playerX = res.x;
        this.playerZ = res.z;
        const gy = this.getTerrainHeight(this.playerX, this.playerZ, this.playerY);
        this.playerY += this.playerBlastVy * dt;
        if (this.playerY <= gy) {
          this.playerY = gy;
          if (!this.playerBlastImpactDone && prog > 0.2) {
            this.playerBlastImpactDone = true;
            this.physicsVfx?.spawnDustPuff(this.playerX, gy, this.playerZ, 0x8f846a, 0.9);
            gameAudio.playRagdollImpact(0.85, false, 0, 0);
          }
          this.playerBlastVy = 0;
        }
      }
      this.isAiming = false;
      this.mouseDownLeft = false;
      this.isReloading = false;
      this.isHealing = false;
      this.playerRig.root.visible = true;
      this.playerRig.root.position.set(this.playerX, this.playerY, this.playerZ);
      this.playerRig.root.rotation.y = this.playerYaw;
      animateCharacterRig(this.playerRig, elapsed, 0, {
        blastProgress: Math.min(1, prog),
      });
      if (this.playerShadow) {
        this.playerShadow.visible = true;
        this.playerShadow.position.set(this.playerX, this.getTerrainHeight(this.playerX, this.playerZ, this.playerY) + 0.05, this.playerZ);
      }
      return;
    }

    // Downed State ("Deitar"): allow slow crawl, bleed out, and squadmate revival
    if (this.isDowned) {
      this.isReloading = false;
      this.isHealing = false;
      this.isAiming = false;
      this.mouseDownLeft = false;
      this.updateOnFootMovement(dt, elapsed);

      // Check if an alive ally bot is close enough to revive
      const revivingAlly = this.bots.find(
        (b) => b.alive && b.isAlly && !b.isParachuting && Math.hypot(b.x - this.playerX, b.z - this.playerZ) < 3.2
      );
      if (revivingAlly) {
        this.reviveProgress += dt / 3.0;
        this.squadHelpStatus = `${revivingAlly.name} está reanimando você...`;
        if (this.reviveProgress >= 1) {
          this.completePlayerRevive(75, revivingAlly.name, true);
          return;
        }
      } else {
        this.reviveProgress = Math.max(0, this.reviveProgress - dt * 0.4);
        this.downedHp -= 4.0 * dt;
        if (this.downedHp <= 0) {
          this.downedHp = 0;
          this.handleDownedBleedout(this.killerName || 'Sangramento');
        }
      }
      return;
    }

    // Vehicle Driving, Passenger Seat, or On-Foot Movement
    if (this.activeVehicle) {
      if (this.activeVehicleSeatIndex === 0 || this.activeVehicleSeatIndex === null) {
        this.updateVehicleDriving(dt, this.activeVehicle, elapsed);
      } else {
        this.updateVehiclePassenger(elapsed, this.activeVehicle, this.activeVehicleSeatIndex);
      }
    } else {
      this.updateOnFootMovement(dt, elapsed);
    }

    // Treinamento Auto-Restock
    if (this.matchMode === 'treinamento') {
      if (this.weapons[0]) this.weapons[0].reserveAmmo = Math.max(this.weapons[0].reserveAmmo, 300);
      if (this.weapons[1]) this.weapons[1].reserveAmmo = Math.max(this.weapons[1].reserveAmmo, 300);
      this.glooWallsCount = Math.max(this.glooWallsCount, 4);
      this.medkits = Math.max(this.medkits, 3);
      this.grenadesCount = Math.max(this.grenadesCount, 2);
    }

    const lockedGladiatorsFreeze =
      this.matchMode === 'gladiadores' && (this.gladRoundCountdown > 0 || this.gladResetTimer > 0);

    // Free Fire "Padrão" Aim Assist + Drag-Up "Subir Capa" before firing check
    this.applyFreeFireAimAssist(dt);

    // Shooting (allowed on foot or as Jeep passenger; blocked only for driver)
    const canFireFromSeat =
      !this.activeVehicle || (this.activeVehicleSeatIndex !== null && this.activeVehicleSeatIndex > 0);
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    if (!lockedGladiatorsFreeze && this.mouseDownLeft && canFireFromSeat && this.fireCooldown <= 0 && !this.isReloading) {
      this.firePlayerWeapon();
      const spec = this.getActiveWeaponSpec();
      if (!spec.isAuto) {
        this.mouseDownLeft = false;
      }
    }

    // Auto-Loot nearby items
    if (this.settings.autoLoot && this.world && !this.activeVehicle && !this.isVendingOpen) {
      for (const loot of this.world.loots) {
        if (loot.collected) continue;
        if (Math.hypot(loot.x - this.playerX, loot.z - this.playerZ) < 1.85) {
          // Auto-pickup essentials: meds, gloo, mushrooms, ammo, better armor, or weapon if empty slot
          const shouldAuto =
            loot.category === 'medkit' ||
            loot.category === 'gloo' ||
            loot.category === 'grenade' ||
            loot.category === 'mushroom' ||
            loot.category === 'ammo' ||
            (loot.category === 'jetpack' && !this.hasJetpack) ||
            (loot.category === 'vest' && loot.level > this.vestLv) ||
            (loot.category === 'helmet' && loot.level > this.helmetLv) ||
            (loot.category === 'backpack' && loot.level > this.backpackLv) ||
            (loot.category === 'weapon' && (!this.weapons[0] || this.weapons[0].id === 'g18' || !this.weapons[1]));
          if (shouldAuto) {
            this.collectLoot(loot);
          }
        }
      }
    }
  }

  private updateOnFootMovement(dt: number, elapsed: number) {
    const rawMoveFwd =
      (this.keys['KeyW'] || this.keys['ArrowUp'] ? 1 : 0) -
      (this.keys['KeyS'] || this.keys['ArrowDown'] ? 1 : 0) -
      this.touchMoveY;
    const moveSide =
      (this.keys['KeyD'] || this.keys['ArrowRight'] ? 1 : 0) -
      (this.keys['KeyA'] || this.keys['ArrowLeft'] ? 1 : 0) +
      this.touchMoveX;

    const lockedFreeze =
      this.matchMode === 'gladiadores' && (this.gladRoundCountdown > 0 || this.gladResetTimer > 0);
    const manualHasInput = Math.hypot(rawMoveFwd, moveSide) > 0.08;
    const autoSprintForward =
      this.isTouchSprinting && !manualHasInput && !this.isAiming && !this.isCrouching && !this.isProne;
    const moveFwd = lockedFreeze ? 0 : autoSprintForward ? 1 : rawMoveFwd;
    const finalSide = lockedFreeze ? 0 : moveSide;

    const sprinting =
      !this.isDowned &&
      !this.isProne &&
      ((this.keys['ShiftLeft'] || this.keys['ShiftRight']) || this.isTouchSprinting) &&
      moveFwd > 0.1 &&
      !this.isAiming &&
      !this.isCrouching;
    let baseSpeed = this.isDowned
      ? 2.6
      : this.isProne
      ? 2.95
      : this.isCrouching
      ? 4.2
      : this.isAiming
      ? 4.6
      : sprinting
      ? 9.6
      : 6.8;
    const rampInfo = sampleRampAndDeckHeight(this.playerX, this.playerZ, this.playerY, this.world?.ramps, this.world?.walkableDecks);
    if (rampInfo.onRamp && rampInfo.slippery) {
      baseSpeed *= 1.5; // Extra momentum on icy slide ramps ("RAMPAS ES")
    }
    if (!this.isDowned) {
      if (this.lobbyCharacterId === 'kelly') {
        baseSpeed *= 1.18;
      } else if (this.lobbyCharacterId === 'rino') {
        baseSpeed *= 1.15;
      }
      if (this.skillActive) {
        if (this.lobbyCharacterId === 'valk') baseSpeed *= 1.35;
        else if (this.lobbyCharacterId === 'hana') baseSpeed *= 1.32;
        else if (this.lobbyCharacterId === 'boli') baseSpeed *= 1.3;
        else if (this.lobbyCharacterId === 'alok' || this.lobbyCharacterId === 'wukong') baseSpeed *= 1.2;
      }
    }

    const inputLen = Math.hypot(moveFwd, finalSide);
    let targetVx = 0;
    let targetVz = 0;
    if (inputLen > 0.05) {
      const nf = moveFwd / Math.max(1, inputLen);
      const ns = finalSide / Math.max(1, inputLen);
      const sin = Math.sin(this.camYaw);
      const cos = Math.cos(this.camYaw);
      targetVx = (sin * nf - cos * ns) * baseSpeed;
      targetVz = (cos * nf + sin * ns) * baseSpeed;

      if (this.isHealing && inputLen > 0.3) {
        this.isHealing = false;
      }
    }

    // Real tilted downhill slide on "RAMPAS ES" — lets you walk UP from the bottom freely!
    let carriedVx = targetVx;
    let carriedVz = targetVz;
    const isNowOnSlide = rampInfo.onRamp && rampInfo.slippery && !this.isDowned && !this.isSwimming;
    const isNowOnKicker = rampInfo.onRamp && !rampInfo.slippery && !this.isDowned && !this.isSwimming;

    if (isNowOnSlide) {
      const downX = -Math.sin(rampInfo.rampYaw);
      const downZ = -Math.cos(rampInfo.rampYaw);
      // Right-hand side perpendicular vector to steer inside the slide chute
      const sideX = Math.cos(rampInfo.rampYaw);
      const sideZ = -Math.sin(rampInfo.rampYaw);
      const dotMoveDown = targetVx * downX + targetVz * downZ;
      const pushingUphill = dotMoveDown < -1.5;
      const wantSlide =
        this.isRampSliding ||
        this.isCrouching ||
        this.isProne ||
        dotMoveDown > 1.0 ||
        (rampInfo.rampFrac >= 0.42 && !pushingUphill);

      // If walking uphill from the bottom and not already sliding fast, allow normal climbing!
      if (!wantSlide || (pushingUphill && (!this.isRampSliding || this.rampSlideSpeed < 10.5))) {
        this.isRampSliding = false;
        this.rampSlideSpeed = 0;
        this.rampSlideVx = 0;
        this.rampSlideVz = 0;
        this.rampLaunchAirborne = false;
      } else {
        this.isRampSliding = true;
        this.rampLaunchAirborne = false;
        this.rampSlideSpeed = Math.min(30, Math.max(8.5, this.rampSlideSpeed) + 18 * dt);
        const steerAmt = (finalSide * Math.cos(this.camYaw - rampInfo.rampYaw) - moveFwd * Math.sin(this.camYaw - rampInfo.rampYaw)) * 5.2;
        this.rampSlideVx = downX * this.rampSlideSpeed + sideX * steerAmt;
        this.rampSlideVz = downZ * this.rampSlideSpeed + sideZ * steerAmt;
        carriedVx = this.rampSlideVx;
        carriedVz = this.rampSlideVz;
        this.rampSlideVfxTimer -= dt;
        if (this.rampSlideVfxTimer <= 0) {
          this.rampSlideVfxTimer = 0.065;
          this.physicsVfx?.spawnDustPuff(this.playerX, this.playerY + 0.1, this.playerZ, 0x7dd3fc, 0.72);
        }
        if (this.isHealing) this.isHealing = false;
      }
    } else if (isNowOnKicker && this.rampSlideSpeed > 8.5) {
      // Carry slide momentum straight up a kicker ramp ("ramp" / Mega Rampa)!
      this.isRampSliding = false;
      this.rampLaunchAirborne = false;
      this.rampSlideSpeed = Math.max(9.0, this.rampSlideSpeed - 1.6 * dt);
      const curLen = Math.hypot(this.rampSlideVx, this.rampSlideVz);
      if (curLen > 0.1) {
        const dirX = this.rampSlideVx / curLen;
        const dirZ = this.rampSlideVz / curLen;
        this.rampSlideVx = dirX * this.rampSlideSpeed + targetVx * 0.22;
        this.rampSlideVz = dirZ * this.rampSlideSpeed + targetVz * 0.22;
        carriedVx = this.rampSlideVx;
        carriedVz = this.rampSlideVz;
      }
    } else if (this.rampLaunchAirborne) {
      // Flying through the air off a ramp lip with carried horizontal speed + gentle air control!
      this.isRampSliding = false;
      const airDrag = Math.exp(-0.26 * dt);
      this.rampSlideVx = this.rampSlideVx * airDrag + targetVx * 0.55 * dt;
      this.rampSlideVz = this.rampSlideVz * airDrag + targetVz * 0.55 * dt;
      this.rampSlideSpeed = Math.hypot(this.rampSlideVx, this.rampSlideVz);
      carriedVx = this.rampSlideVx;
      carriedVz = this.rampSlideVz;
    } else if (this.rampSlideSpeed > 0.5 && this.isGrounded) {
      // Short exhilarating ground skid after exiting a slide onto flat ground
      this.isRampSliding = false;
      const skidDamp = Math.exp(-4.2 * dt);
      this.rampSlideVx *= skidDamp;
      this.rampSlideVz *= skidDamp;
      this.rampSlideSpeed = Math.hypot(this.rampSlideVx, this.rampSlideVz);
      if (this.rampSlideSpeed < 2.2) {
        this.rampSlideSpeed = 0;
        this.rampSlideVx = 0;
        this.rampSlideVz = 0;
      } else {
        carriedVx = this.rampSlideVx + targetVx * 0.35;
        carriedVz = this.rampSlideVz + targetVz * 0.35;
      }
    } else {
      this.isRampSliding = false;
      if (!rampInfo.onRamp) {
        this.rampSlideSpeed = 0;
        this.rampSlideVx = 0;
        this.rampSlideVz = 0;
      }
    }

    // Launch into the air ONLY when flying off the HIGH lip of a kicker ramp with real slide momentum!
    if (this.wasOnAnyRamp && !rampInfo.onRamp && !this.isDowned && !this.isSwimming) {
      const carrySpeed = Math.hypot(this.rampSlideVx, this.rampSlideVz);
      if (!this.lastRampSlippery && this.lastRampFrac > 0.75 && carrySpeed > 10.5) {
        const slopeRatio = this.lastRampHeight / Math.max(2, this.lastRampLength);
        const launchVy = Math.min(22.0, carrySpeed * (slopeRatio * 1.05 + 0.36) + 4.5);
        this.playerVy = Math.max(this.playerVy, launchVy);
        this.isGrounded = false;
        this.rampLaunchAirborne = true;
        this.physicsVfx?.spawnDustPuff(this.playerX, this.playerY + 0.2, this.playerZ, 0xe0f2fe, 1.55);
        gameAudio.playJump();
      }
    }
    this.wasOnAnyRamp = rampInfo.onRamp;
    if (rampInfo.onRamp) {
      this.lastRampHeight = rampInfo.rampHeight;
      this.lastRampLength = rampInfo.rampLength;
      this.lastRampYaw = rampInfo.rampYaw;
      this.lastRampSlippery = rampInfo.slippery;
      this.lastRampFrac = rampInfo.rampFrac;
    }

    this.playerSpeed = Math.hypot(carriedVx, carriedVz);

    const nextX = this.playerX + carriedVx * dt;
    const nextZ = this.playerZ + carriedVz * dt;
    const resolved = this.resolveCollisions(nextX, nextZ, 0.45, this.playerY);
    this.playerX = resolved.x;
    this.playerZ = resolved.z;

    // Jump, Swimming, & Jetpack Physics
    const wasGrounded = this.isGrounded;
    const prevVy = this.playerVy;
    const gyRaw = this.getTerrainHeight(this.playerX, this.playerZ, this.playerY);
    const waterLvl = this.getWaterLevel();
    const inDeepWater = gyRaw < waterLvl - 0.55;

    if (this.keys['Space'] && this.isGrounded && !this.isDowned) {
      if (this.isProne) {
        this.isProne = false;
      } else {
        this.playerVy = inDeepWater ? 6.4 : 8.4;
        this.isGrounded = false;
        this.isSwimming = false;
        gameAudio.playJump();
      }
    }

    // Jetpack Thrust
    this.jetpackActive = false;
    const jetpackPressed = this.keys['Space'] || this.touchJetpackDown;
    if (!this.isDowned && this.hasJetpack && jetpackPressed && this.jetpackFuel > 1.5) {
      if (this.touchJetpackDown && this.isGrounded) {
        this.playerVy = 6.8;
        this.isGrounded = false;
      }
      if (!this.isGrounded && (this.touchJetpackDown || this.playerVy < 5.2)) {
        this.jetpackActive = true;
        this.isSwimming = false;
        this.playerVy = Math.min(11.8, this.playerVy + 38 * dt);
        if (this.mapId !== 'sandbox') {
          this.jetpackFuel = Math.max(0, this.jetpackFuel - 22 * dt);
        } else {
          this.jetpackFuel = 100;
        }
        this.jetpackSfxTimer -= dt;
        if (this.jetpackSfxTimer <= 0) {
          this.jetpackSfxTimer = 0.11;
          gameAudio.playJetpackThrust();
        }
      }
    }

    const prevPlayerY = this.playerY;
    if (!this.isRidingCollapse) {
      this.playerVy -= 22 * dt;
      this.playerY += this.playerVy * dt;
    }
    // Swept vertical landing check prevents tunneling through thin skyscraper slabs when falling at high speed!
    const gySwept = this.getTerrainHeight(this.playerX, this.playerZ, Math.max(prevPlayerY, this.playerY));
    const gyEffective = Math.max(gyRaw, gySwept);

    // Apply residual explosion knockback momentum with smooth exponential damping
    if (Math.abs(this.playerKnockVx) > 0.05 || Math.abs(this.playerKnockVz) > 0.05) {
      const knRes = this.resolveCollisions(
        this.playerX + this.playerKnockVx * dt,
        this.playerZ + this.playerKnockVz * dt,
        0.45,
        this.playerY
      );
      this.playerX = knRes.x;
      this.playerZ = knRes.z;
      const damp = Math.exp(-5.5 * dt);
      this.playerKnockVx *= damp;
      this.playerKnockVz *= damp;
    }

    const waveH = inDeepWater ? sampleWaterWaveHeight(this.playerX, this.playerZ, elapsed) : 0;
    const swimSurfaceY = waterLvl - (this.isDowned ? 1.12 : 1.02) + waveH;
    if (inDeepWater && this.playerY <= swimSurfaceY + 0.08) {
      if (!this.isSwimming && prevVy < -3.2) {
        gameAudio.playWaterSplash(false);
        emitWaterRipple(this.playerX, this.playerZ, Math.min(2.2, Math.abs(prevVy) * 0.22), elapsed);
        this.physicsVfx?.spawnWaterSplash(this.playerX, waterLvl, this.playerZ, 16, Math.min(1.6, Math.abs(prevVy) * 0.14));
      }
      this.playerY = swimSurfaceY;
      this.playerVy = 0;
      this.isGrounded = true;
      this.isSwimming = true;
      this.isProne = false;
      this.isCrouching = false;
    } else if (this.playerY <= gyEffective) {
      this.playerY = gyEffective;
      this.playerVy = 0;
      this.isGrounded = true;
      this.isSwimming = false;
      if (this.rampLaunchAirborne && !rampInfo.onRamp) {
        this.rampLaunchAirborne = false;
        this.physicsVfx?.spawnDustPuff(this.playerX, gyEffective + 0.12, this.playerZ, 0xe2e8f0, 1.5);
      }
      if (!wasGrounded && prevVy < -4.2) {
        const surf = this.getFootstepSurface(this.playerX, this.playerY, this.playerZ);
        gameAudio.playLand(surf);
        if (surf === 'grass' || surf === 'sand') {
          this.physicsVfx?.spawnDustPuff(this.playerX, gyRaw, this.playerZ, surf === 'sand' ? 0xd6c08d : 0x8d8267, 1.35);
          this.physicsVfx?.spawnDustPuff(this.playerX, gyRaw, this.playerZ, surf === 'sand' ? 0xc2b280 : 0x7c7156, 1.1);
        }
      }
    } else if (!inDeepWater) {
      this.isSwimming = false;
    }

    if (this.hasJetpack && this.isGrounded && !this.jetpackActive) {
      this.jetpackFuel = Math.min(100, this.jetpackFuel + 16 * dt);
    }

    if (this.isSwimming) {
      this.playerSpeed *= 0.78;
      if (this.isDowned && Math.random() < 0.28) {
        this.spawnWaterBubble(
          this.playerX + (Math.random() - 0.5) * 0.5,
          this.playerY + 0.65,
          this.playerZ + (Math.random() - 0.5) * 0.5
        );
      }
      if (this.playerSpeed > 1.0) {
        this.swimSplashTimer -= dt;
        if (this.swimSplashTimer <= 0) {
          this.swimSplashTimer = sprinting ? 0.34 : 0.48;
          gameAudio.playWaterSplash(false);
          emitWaterRipple(this.playerX, this.playerZ, sprinting ? 1.15 : 0.78, elapsed);
          this.physicsVfx?.spawnWaterSplash(this.playerX, waterLvl, this.playerZ, sprinting ? 10 : 6, sprinting ? 0.9 : 0.6);
        }
      } else {
        this.waterRippleTimer -= dt;
        if (this.waterRippleTimer <= 0) {
          this.waterRippleTimer = 1.15;
          emitWaterRipple(this.playerX, this.playerZ, 0.42, elapsed);
        }
      }
    }

    // Footstep / crawl rustle sound (surface-aware + sprint/crouch/prone cadence)
    if (!this.isDowned && !this.isSwimming && this.isGrounded && this.playerSpeed > 1.3) {
      this.footstepTimer -= dt;
      if (this.footstepTimer <= 0) {
        this.footstepTimer = this.isProne ? 0.58 : this.isCrouching ? 0.54 : sprinting ? 0.29 : 0.43;
        const fSurf = this.getFootstepSurface(this.playerX, this.playerY, this.playerZ);
        gameAudio.playFootstep({
          surface: fSurf,
          sprinting,
          crouching: this.isCrouching || this.isProne,
        });
        if (sprinting && (fSurf === 'grass' || fSurf === 'sand')) {
          this.physicsVfx?.spawnDustPuff(
            this.playerX,
            this.playerY,
            this.playerZ,
            fSurf === 'sand' ? 0xd6c08d : 0x9ca382,
            0.78
          );
        }
      }
    }

    // Character orientation faces camera yaw when aiming/shooting or moving
    const targetYaw = this.camYaw;
    this.playerYaw = targetYaw;
    const isWaterOrLandAim = !this.isDowned && (this.isAiming || this.mouseDownLeft || this.recoilAmount > 0.05);

    if (this.playerRig) {
      const targetTilt = this.isRampSliding
        ? -1.12
        : this.rampLaunchAirborne
        ? THREE.MathUtils.clamp(-this.playerVy * 0.048, -0.58, 0.58)
        : 0;
      this.rampVisualTilt = THREE.MathUtils.lerp(this.rampVisualTilt, targetTilt, 1 - Math.exp(-12 * dt));
      const slideFacingYaw =
        (this.isRampSliding || this.rampLaunchAirborne) && Math.hypot(this.rampSlideVx, this.rampSlideVz) > 2.5
          ? Math.atan2(this.rampSlideVx, this.rampSlideVz)
          : this.playerYaw;
      this.playerRig.root.rotation.order = 'YXZ';
      this.playerRig.root.position.set(
        this.playerX,
        this.playerY + (this.isRampSliding ? 0.36 : 0),
        this.playerZ
      );
      this.playerRig.root.rotation.y = slideFacingYaw;
      this.playerRig.root.rotation.x = this.rampVisualTilt;
      this.playerRig.torso.rotation.x =
        this.isDowned || this.isProne || this.isRampSliding || (this.isSwimming && !isWaterOrLandAim)
          ? 0
          : THREE.MathUtils.clamp(-this.camPitch * 0.45, -0.4, 0.4);
      if (
        this.playerSpeed > 0.8 ||
        this.isAiming ||
        this.mouseDownLeft ||
        this.isCrouching ||
        this.isProne ||
        this.isDowned ||
        this.isSwimming
      ) {
        this.activeEmoteId = null;
      }
      const combatWind = this.getWorldWind(elapsed);
      animateCharacterRig(this.playerRig, elapsed, this.playerSpeed, {
        crouching: this.isCrouching,
        prone: this.isProne,
        aiming: isWaterOrLandAim,
        aimPitch: this.camPitch,
        recoil: this.recoilAmount,
        emoteId: this.activeEmoteId,
        emoteTime: this.activeEmoteElapsed,
        inAir: !this.isGrounded,
        verticalVel: this.playerVy,
        downed: this.isDowned,
        swimming: this.isSwimming,
        inWater: this.isSwimming,
        hasJetpack: this.hasJetpack,
        jetpackThrusting: this.jetpackActive,
        windDirX: combatWind.dirX,
        windDirZ: combatWind.dirZ,
        windSpeed: combatWind.speed,
        moveVelX: targetVx,
        moveVelZ: targetVz,
      });
    }
    if (this.playerShadow) {
      this.playerShadow.visible = !this.isSwimming;
      this.playerShadow.position.set(this.playerX, Math.max(gyRaw, waterLvl) + 0.05, this.playerZ);
    }
  }

  private updateVehicleDriving(dt: number, v: VehicleEntity, elapsed: number) {
    const kind = v.kind ?? 'jeep';
    if (kind === 'plane') {
      const maxFwd = 96;
      const throttle =
        (this.keys['KeyW'] || this.keys['ArrowUp'] ? 1 : 0) -
        (this.keys['KeyS'] || this.keys['ArrowDown'] ? 1 : 0) -
        this.touchMoveY +
        this.touchPlaneThrottle;
      const steer =
        (this.keys['KeyA'] || this.keys['ArrowLeft'] ? 1 : 0) -
        (this.keys['KeyD'] || this.keys['ArrowRight'] ? 1 : 0) -
        this.touchMoveX;
      const climb =
        (this.keys['Space'] || this.keys['ShiftLeft'] ? 1 : 0) -
        (this.keys['KeyC'] ? 1 : 0) +
        this.touchPlaneClimb;

      if (throttle > 0.05) {
        v.speed = THREE.MathUtils.clamp(v.speed + throttle * 38 * dt, 0, maxFwd);
      } else if (throttle < -0.05) {
        v.speed = THREE.MathUtils.clamp(v.speed + throttle * 30 * dt, 0, maxFwd);
      } else {
        v.speed = Math.max(0, v.speed - 9 * dt);
      }

      if (Math.abs(v.speed) > 1.0) {
        v.yaw += steer * (v.speed > 20 ? 1.9 : 1.45) * dt;
      }

      const groundY = this.getTerrainHeight(v.x, v.z, v.y);
      const isAirborne = (v.y ?? 0) > groundY + 0.65;
      const liftRate = v.speed > 22 ? Math.min(4.2, (v.speed - 22) * 0.1) : -12;
      const verticalVel = climb !== 0 ? climb * (v.speed > 14 ? 30 : 8) : isAirborne ? liftRate * 0.55 : 0;

      v.x += Math.sin(v.yaw) * v.speed * dt;
      v.z += Math.cos(v.yaw) * v.speed * dt;
      v.y = THREE.MathUtils.clamp((v.y ?? 0) + verticalVel * dt, groundY, 260);

      // Keep jet inside Sandbox outer mountains with gentle bounce
      const boundDist = Math.hypot(v.x, v.z);
      if (boundDist > SANDBOX_RADIUS + 60) {
        v.yaw += Math.PI * 0.85 * dt;
      }

      // Spin intake turbofans & scale twin afterburners
      const flameOn = throttle > 0.05 || v.speed > 16;
      v.propellers?.forEach((p) => {
        p.rotation.z += Math.max(4, v.speed * 1.4) * dt * 2.5;
      });
      v.exhaustFlames?.forEach((f, idx) => {
        f.visible = flameOn;
        if (flameOn) {
          const flick = 0.85 + Math.sin(elapsed * 46 + idx * 1.7) * 0.25;
          const thrustScale = THREE.MathUtils.clamp(v.speed / 55, 0.45, 1.85) * flick;
          f.scale.set(1, thrustScale, 1);
        }
      });
      v.wheels.forEach((w) => {
        if (w.children[0]) w.children[0].rotation.x += v.speed * dt * 2.2;
      });

      // Subtle engine thrust audio pulse & contrail smoke at high speed
      if (v.speed > 28) {
        this.jetpackSfxTimer -= dt;
        if (this.jetpackSfxTimer <= 0) {
          this.jetpackSfxTimer = 0.22;
          gameAudio.playJetpackThrust();
        }
        if (Math.random() < 0.45) {
          const puff = new THREE.Mesh(
            new THREE.DodecahedronGeometry(0.48 + Math.random() * 0.45, 0),
            new THREE.MeshBasicMaterial({
              color: throttle > 0.2 ? 0xf8fafc : 0x94a3b8,
              transparent: true,
              opacity: 0.42,
            })
          );
          puff.position.set(
            v.x - Math.sin(v.yaw) * 5.6 + (Math.random() - 0.5) * 1.2,
            v.y + 1.15,
            v.z - Math.cos(v.yaw) * 5.6 + (Math.random() - 0.5) * 1.2
          );
          this.matchGroup.add(puff);
          this.smokeParticles.push({
            mesh: puff,
            vx: (Math.random() - 0.5) * 1.4,
            vy: 1.2 + Math.random() * 1.4,
            vz: (Math.random() - 0.5) * 1.4,
            life: 0,
            maxLife: 0.9,
          });
        }
      }

      // Smooth bank roll & pitch attitude
      v.group.rotation.order = 'YXZ';
      v.group.position.set(v.x, v.y, v.z);
      v.group.rotation.y = v.yaw;
      const targetPitch = THREE.MathUtils.clamp(-climb * 0.42, -0.52, 0.52);
      const targetRoll = THREE.MathUtils.clamp(-steer * (v.speed > 15 ? 0.58 : 0.08), -0.65, 0.65);
      v.group.rotation.x = THREE.MathUtils.lerp(v.group.rotation.x, targetPitch, 1 - Math.exp(-8 * dt));
      v.group.rotation.z = THREE.MathUtils.lerp(v.group.rotation.z, targetRoll, 1 - Math.exp(-8 * dt));

      // Real 3D crash/collision detection when flying fast
      let crashed = false;
      if (v.speed > 14 && this.world) {
        // 1) Dive slam into ground
        if (v.y <= groundY + 0.5 && climb < -0.25 && v.speed > 26) {
          crashed = true;
        }
        // 2) Collision with any standing destructible building
        if (!crashed && this.world.destructibleSystem) {
          const hitBldg = this.world.destructibleSystem.findBuildingAtPoint(v.x, v.y + 1.0, v.z, 3.8);
          if (hitBldg) {
            crashed = true;
            const hitFloor = Math.max(
              0,
              Math.min(hitBldg.floors - 1, Math.floor((v.y + 1.0 - hitBldg.baseY) / hitBldg.floorHeight))
            );
            if (hitBldg.floors >= 5 || hitFloor >= 2) {
              this.world.destructibleSystem.igniteBuilding(hitBldg, hitFloor, this.getDestructionCallbacks());
            } else {
              this.world.destructibleSystem.triggerControlledImplosion(hitBldg, this.getDestructionCallbacks());
            }
          }
        }
        // 3) Collision with 100-story Mega Tower
        if (!crashed && this.world.megaTower) {
          const mt = this.world.megaTower;
          if (
            mt.collapseState === 'standing' &&
            Math.abs(v.x - mt.x) <= mt.width * 0.5 + 4.0 &&
            Math.abs(v.z - mt.z) <= mt.depth * 0.5 + 4.0 &&
            v.y >= mt.baseY - 1 &&
            v.y <= mt.baseY + mt.floors * mt.floorHeight + 3.0
          ) {
            crashed = true;
            const hitFloor = Math.max(
              0,
              Math.min(mt.floors - 1, Math.floor((v.y + 1.0 - mt.baseY) / mt.floorHeight))
            );
            mt.ignite(hitFloor, {
              ...this.getDestructionCallbacks(),
              onSpawnMinicubes: (mx, my, mz, count, color, power) =>
                this.world?.destructibleSystem?.spawnDebrisBurst(mx, my, mz, count, color, power),
              onSpawnDust: (mx, my, mz, count, scale, outward) =>
                this.world?.destructibleSystem?.spawnDustPlume(mx, my, mz, count, scale, outward),
              onSpawnFire: (mx, my, mz, w, d) =>
                this.world?.destructibleSystem?.spawnFireBurst(mx, my, mz, w, d),
              onSpawnGroundSurge: (mx, my, mz, r, cnt) =>
                this.world?.destructibleSystem?.spawnGroundSurge(mx, my, mz, r, cnt),
            });
          }
        }
        // 4) Collision with Fortnite player-built structures
        if (!crashed && this.buildSystem) {
          for (const piece of this.buildSystem.pieces) {
            if (piece.state !== 'intact') continue;
            if (
              Math.abs(v.x - piece.x) < 3.6 &&
              Math.abs(v.z - piece.z) < 3.6 &&
              Math.abs(v.y + 1.0 - piece.y) < 3.2
            ) {
              crashed = true;
              break;
            }
          }
        }
        // 5) Collision with other alive vehicles (chain explosions!)
        if (!crashed) {
          for (const v2 of this.world.vehicles) {
            if (v2 === v || v2.hp <= 0) continue;
            if (Math.hypot(v.x - v2.x, v.z - v2.z) < 5.2 && Math.abs(v.y - v2.y) < 3.4) {
              v2.hp = 0;
              v2.group.visible = false;
              this.triggerRealisticImplosion(v2.x, v2.y + 1.2, v2.z, 22, 260);
              crashed = true;
              break;
            }
          }
        }
      }

      if (crashed) {
        this.explodePlane(v, true);
        return;
      }

      const seatPos = getVehicleSeatWorldPos(v, 0);
      this.playerX = seatPos.x;
      this.playerY = seatPos.y;
      this.playerZ = seatPos.z;
      this.playerYaw = v.yaw;
      this.playerSpeed = 0;
      return;
    }
    const carSpec =
      kind === 'supercar' && v.group.userData?.carId
        ? CAR_MODELS[v.group.userData.carId as CarModelId]
        : undefined;
    const maxFwd =
      kind === 'motorcycle' ? 39 : kind === 'supercar' ? (carSpec?.maxFwdSpeed ?? 42) : kind === 'surfboard' ? 28 : 25;
    const maxRev = kind === 'motorcycle' ? -7 : kind === 'surfboard' ? -6 : kind === 'supercar' ? -14 : -10;
    const accelRate =
      kind === 'motorcycle' ? 30 : kind === 'supercar' ? (carSpec?.accelRate ?? 32) : kind === 'surfboard' ? 24 : 18;
    const steerRate =
      kind === 'motorcycle' ? 2.6 : kind === 'surfboard' ? 2.65 : kind === 'supercar' ? (carSpec?.steerRate ?? 2.5) : 2.1;

    const throttle =
      (this.keys['KeyW'] || this.keys['ArrowUp'] ? 1 : 0) -
      (this.keys['KeyS'] || this.keys['ArrowDown'] ? 1 : 0) -
      this.touchMoveY;
    const steer =
      (this.keys['KeyA'] || this.keys['ArrowLeft'] ? 1 : 0) -
      (this.keys['KeyD'] || this.keys['ArrowRight'] ? 1 : 0) -
      this.touchMoveX;

    const waterLvl = this.getWaterLevel();
    const rawUnder = this.getTerrainHeight(v.x, v.z, v.y);
    const onWater = waterLvl > -500 && rawUnder < waterLvl + 0.08;
    const effMaxFwd = kind === 'surfboard' && !onWater ? 7.5 : maxFwd;

    if (throttle !== 0) {
      v.speed = THREE.MathUtils.clamp(v.speed + throttle * accelRate * dt, maxRev, effMaxFwd);
    } else {
      v.speed *= Math.exp(-3.2 * dt);
    }

    if (Math.abs(v.speed) > 0.35) {
      v.yaw += steer * (v.speed >= 0 ? 1 : -1) * steerRate * dt;
    }

    const nx = v.x + Math.sin(v.yaw) * v.speed * dt;
    const nz = v.z + Math.cos(v.yaw) * v.speed * dt;
    const res = this.resolveCollisions(
      nx,
      nz,
      kind === 'surfboard' ? 0.75 : kind === 'motorcycle' ? 0.9 : 1.5,
      v.y
    );
    if (Math.hypot(res.x - nx, res.z - nz) > 0.05) {
      v.speed *= 0.4;
    }
    v.x = res.x;
    v.z = res.z;

    const groundY = this.getTerrainHeight(v.x, v.z, v.y);
    const rampInfo = sampleRampAndDeckHeight(v.x, v.z, v.y, this.world?.ramps, this.world?.walkableDecks);
    const wasOnRamp = this.vehicleWasOnRamp.get(v) ?? false;
    this.vehicleWasOnRamp.set(v, rampInfo.onRamp);

    const surfaceY =
      kind === 'surfboard' && groundY < waterLvl
        ? waterLvl + sampleWaterWaveHeight(v.x, v.z, elapsed)
        : groundY;

    // Launch into air cleanly when driving fast off a ramp lip!
    if (wasOnRamp && !rampInfo.onRamp && Math.abs(v.speed) > 9.5) {
      v.vy = Math.max(v.vy ?? 0, Math.abs(v.speed) * 0.44 + 3.5);
    }
    // Wave hop on Surfboard with Space!
    if (kind === 'surfboard' && this.keys['Space'] && v.y <= surfaceY + 0.15) {
      v.vy = 7.4;
      gameAudio.playWaterSplash(false);
      emitWaterRipple(v.x, v.z, 1.5, elapsed);
      this.physicsVfx?.spawnWaterSplash(v.x, waterLvl, v.z, 14, 1.25);
    }

    const prevVehVy = v.vy ?? 0;
    v.vy = prevVehVy - 22 * dt;
    v.y += v.vy * dt;
    if (v.y <= surfaceY) {
      if (prevVehVy < -4.5) {
        if (onWater && kind === 'surfboard') {
          gameAudio.playWaterSplash(false);
          emitWaterRipple(v.x, v.z, Math.min(2.4, Math.abs(prevVehVy) * 0.24), elapsed);
          this.physicsVfx?.spawnWaterSplash(v.x, waterLvl, v.z, 18, Math.min(1.8, Math.abs(prevVehVy) * 0.16));
        } else {
          this.physicsVfx?.spawnDustPuff(v.x, surfaceY, v.z, 0xb8a88a, 1.65);
          this.camShakeAmount = Math.min(0.65, this.camShakeAmount + Math.abs(prevVehVy) * 0.025);
        }
      }
      v.y = surfaceY;
      v.vy = 0;
    }

    // Dynamic surfboard water wake & land vehicle tire dust trails
    if (Math.abs(v.speed) > 5.5 && v.y <= surfaceY + 0.35) {
      this.tireDustTimer -= dt;
      if (this.tireDustTimer <= 0) {
        if (onWater && kind === 'surfboard') {
          this.tireDustTimer = 0.16;
          emitWaterRipple(v.x - Math.sin(v.yaw) * 1.1, v.z - Math.cos(v.yaw) * 1.1, Math.min(1.3, Math.abs(v.speed) * 0.05), elapsed);
          this.physicsVfx?.spawnWaterSplash(
            v.x - Math.sin(v.yaw) * 1.3,
            waterLvl,
            v.z - Math.cos(v.yaw) * 1.3,
            4,
            0.58
          );
        } else if (!onWater && Math.abs(v.speed) > 11.5) {
          this.tireDustTimer = 0.095;
          const backX = v.x - Math.sin(v.yaw) * (kind === 'motorcycle' ? 1.1 : 1.7);
          const backZ = v.z - Math.cos(v.yaw) * (kind === 'motorcycle' ? 1.1 : 1.7);
          this.physicsVfx?.spawnDustPuff(backX, surfaceY, backZ, 0xa89b7e, Math.abs(v.speed) > 24 ? 1.4 : 0.95);
        }
      }
    }

    // Motorcycle Wheelie ("Grau") physics + exhaust flames!
    let wheeliePitch = v.wheeliePitch ?? 0;
    if (kind === 'motorcycle') {
      const wantWheelie = Boolean(
        this.keys['ShiftLeft'] || this.keys['ShiftRight'] || this.keys['KeyQ'] || this.touchWheelie
      );
      const isGroundedEnough = v.y <= surfaceY + 0.6;
      const canWheelie = wantWheelie && v.speed > 4.5 && isGroundedEnough;
      const speedFactor = THREE.MathUtils.clamp(v.speed / 39, 0, 1);
      const balanceWave = canWheelie ? Math.sin(elapsed * 8.5) * 0.025 : 0;
      const targetPitch = canWheelie ? 0.58 + speedFactor * 0.34 + balanceWave : 0;
      const rate = canWheelie ? 7.2 : 8.5;
      wheeliePitch = THREE.MathUtils.lerp(wheeliePitch, targetPitch, 1 - Math.exp(-rate * dt));
      if (wheeliePitch < 0.008 && !canWheelie) wheeliePitch = 0;
      v.wheeliePitch = wheeliePitch;
      if (v.wheeliePivot) {
        v.wheeliePivot.rotation.x = -wheeliePitch;
      }
      const flameOn = wheeliePitch > 0.08 && throttle >= 0;
      v.exhaustFlames?.forEach((f, idx) => {
        f.visible = flameOn;
        if (flameOn) {
          const flick = 0.8 + Math.sin(elapsed * 42 + idx * 1.9) * 0.35 + (Math.random() - 0.5) * 0.25;
          f.scale.set(0.9 + speedFactor * 0.3, Math.max(0.45, flick + speedFactor * 0.65), 0.9 + speedFactor * 0.3);
        }
      });
      if (wheeliePitch > 0.24 && isGroundedEnough) {
        this.wheelieSmokeTimer -= dt;
        if (this.wheelieSmokeTimer <= 0) {
          this.wheelieSmokeTimer = 0.055;
          const puff = new THREE.Mesh(
            new THREE.DodecahedronGeometry(0.18 + Math.random() * 0.14, 0),
            new THREE.MeshBasicMaterial({
              color: 0xe5e7eb,
              transparent: true,
              opacity: 0.6,
            })
          );
          puff.position.set(
            v.x - Math.sin(v.yaw) * 0.95 + (Math.random() - 0.5) * 0.18,
            v.y + 0.16,
            v.z - Math.cos(v.yaw) * 0.95 + (Math.random() - 0.5) * 0.18
          );
          this.matchGroup.add(puff);
          this.smokeParticles.push({
            mesh: puff,
            vx: -Math.sin(v.yaw) * 1.5,
            vy: 0.9 + Math.random() * 0.6,
            vz: -Math.cos(v.yaw) * 1.5,
            life: 0,
            maxLife: 0.52,
          });
        }
      }
    } else if (v.wheeliePivot) {
      v.wheeliePivot.rotation.x = 0;
    }

    v.group.rotation.order = 'YXZ';
    v.group.position.set(v.x, v.y, v.z);
    v.group.rotation.y = v.yaw;
    v.group.rotation.x = rampInfo.onRamp
      ? -Math.atan2(rampInfo.rampHeight, Math.max(1, rampInfo.rampLength)) * (v.speed >= 0 ? 1 : -1)
      : v.y > surfaceY + 0.15
      ? THREE.MathUtils.clamp(-(v.vy ?? 0) * 0.032, -0.35, 0.35)
      : 0;
    v.wheels.forEach((w, idx) => {
      if (w.children[0]) w.children[0].rotation.x += v.speed * dt * 1.4;
      if (kind === 'motorcycle') {
        if (idx === 0) w.rotation.y = steer * 0.35;
      } else if (idx < 2) {
        w.rotation.y = steer * 0.35;
      }
    });

    // Ramming bots with vehicle!
    if (Math.abs(v.speed) > 8) {
      for (const bot of this.bots) {
        if (!bot.alive) continue;
        if (Math.hypot(bot.x - v.x, bot.z - v.z) < 2.3) {
          this.damageBot(bot, kind === 'supercar' ? 120 : kind === 'motorcycle' ? 85 : 95, false, true);
          v.speed *= 0.72;
        }
      }
    }

    const seatPos = getVehicleSeatWorldPos(v, 0);
    this.playerX = seatPos.x;
    this.playerY = seatPos.y;
    this.playerZ = seatPos.z;
    this.playerYaw = v.yaw;
    this.playerSpeed = 0;
    if (this.playerRig) {
      this.playerRig.root.rotation.order = 'YXZ';
      this.playerRig.root.visible = true;
      this.playerRig.root.scale.setScalar(kind === 'supercar' ? 0.6 : 1);
      this.playerRig.root.position.set(seatPos.x, seatPos.y, seatPos.z);
      this.playerRig.root.rotation.y = v.yaw;
      this.playerRig.root.rotation.x = kind === 'motorcycle' ? -wheeliePitch * 0.85 : 0;
      const vehWind = this.getWorldWind(elapsed);
      animateCharacterRig(this.playerRig, elapsed, kind === 'surfboard' ? Math.abs(v.speed) : 0, {
        seated: kind !== 'surfboard',
        surfing: kind === 'surfboard',
        isDriver: true,
        isMotorcycle: kind === 'motorcycle',
        wheeliePitch,
        hasJetpack: this.hasJetpack,
        windDirX: vehWind.dirX,
        windDirZ: vehWind.dirZ,
        windSpeed: vehWind.speed,
        moveVelX: Math.sin(v.yaw) * v.speed,
        moveVelZ: Math.cos(v.yaw) * v.speed,
      });
    }
    if (this.playerShadow) {
      this.playerShadow.position.set(v.x, surfaceY + 0.05, v.z);
    }

    if (this.onlineBridge) {
      this.vehSyncTimer += dt;
      if (this.vehSyncTimer >= 0.055) {
        this.vehSyncTimer = 0;
        this.onlineBridge.sendVehicleUpdate({
          vehicleId: v.id,
          x: v.x,
          y: v.y,
          z: v.z,
          yaw: v.yaw,
          speed: v.speed,
          hp: v.hp,
          wheeliePitch: v.wheeliePitch ?? 0,
        });
      }
    }
  }

  private updateVehiclePassenger(elapsed: number, v: VehicleEntity, seatIndex: number) {
    const seatPos = getVehicleSeatWorldPos(v, seatIndex);
    this.playerX = seatPos.x;
    this.playerY = seatPos.y;
    this.playerZ = seatPos.z;
    this.playerYaw = this.isAiming || this.mouseDownLeft ? this.camYaw : v.yaw;
    this.playerSpeed = 0;
    if (this.playerRig) {
      const spec = this.getActiveWeaponSpec();
      this.playerRig.root.rotation.order = 'YXZ';
      this.playerRig.root.visible = v.kind !== 'plane' && !(this.isAiming && spec.id === 'awm');
      this.playerRig.root.scale.setScalar(v.kind === 'supercar' ? 0.6 : 1);
      this.playerRig.root.position.set(seatPos.x, seatPos.y, seatPos.z);
      this.playerRig.root.rotation.y = this.playerYaw;
      this.playerRig.root.rotation.x = v.kind === 'motorcycle' ? -(v.wheeliePitch ?? 0) * 0.85 : 0;
      const passWind = this.getWorldWind(elapsed);
      animateCharacterRig(this.playerRig, elapsed, 0, {
        seated: true,
        isDriver: false,
        isMotorcycle: v.kind === 'motorcycle',
        wheeliePitch: v.wheeliePitch ?? 0,
        aiming: this.isAiming || this.mouseDownLeft,
        aimPitch: this.camPitch,
        recoil: this.recoilAmount,
        windDirX: passWind.dirX,
        windDirZ: passWind.dirZ,
        windSpeed: passWind.speed,
        moveVelX: Math.sin(v.yaw) * v.speed,
        moveVelZ: Math.cos(v.yaw) * v.speed,
      });
    }
    if (this.playerShadow) {
      this.playerShadow.position.set(v.x, v.y + 0.05, v.z);
    }
  }

  private updateVehicles(dt: number) {
    if (!this.world) return;
    const smooth = 1 - Math.exp(-14 * dt);
    const nowSec = performance.now() * 0.001;
    for (const v of this.world.vehicles) {
      if (v === this.activeVehicle && this.activeVehicleSeatIndex === 0) continue;
      if (v.targetX === undefined || v.targetZ === undefined) continue;

      v.x = THREE.MathUtils.lerp(v.x, v.targetX, smooth);
      v.y = THREE.MathUtils.lerp(v.y, v.targetY ?? v.y, smooth);
      v.z = THREE.MathUtils.lerp(v.z, v.targetZ, smooth);

      let yawDiff = (v.targetYaw ?? v.yaw) - v.yaw;
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
      v.yaw += yawDiff * smooth;
      v.speed = v.targetSpeed ?? 0;

      if (v.kind === 'motorcycle') {
        v.wheeliePitch = THREE.MathUtils.lerp(v.wheeliePitch ?? 0, v.targetWheeliePitch ?? 0, smooth);
        if (v.wheeliePivot) {
          v.wheeliePivot.rotation.x = -(v.wheeliePitch ?? 0);
        }
        const flameOn = (v.wheeliePitch ?? 0) > 0.08;
        v.exhaustFlames?.forEach((f, idx) => {
          f.visible = flameOn;
          if (flameOn) {
            const flick = 0.8 + Math.sin(nowSec * 38 + idx * 1.9) * 0.35;
            f.scale.set(1.0, Math.max(0.5, flick + 0.3), 1.0);
          }
        });
      }

      v.group.position.set(v.x, v.y, v.z);
      v.group.rotation.order = 'YXZ';
      v.group.rotation.y = v.yaw;
      v.wheels.forEach((w) => {
        if (w.children[0]) w.children[0].rotation.x += v.speed * dt * 1.4;
      });
    }
  }

  private updateThirdPersonCamera(dt: number, targetDist: number) {
    const spec = this.getActiveWeaponSpec();
    const isDriver = this.activeVehicleSeatIndex === 0;
    const isSniperAim = this.isAiming && !isDriver && spec.id === 'awm';
    const firstPersonStreetView =
      this.isStreetView && this.phase === 'combat' && !this.activeVehicle;
    const baseFov = firstPersonStreetView ? 74 : 62;
    const targetFov = this.isAiming && !isDriver ? spec.zoomFov : baseFov;
    const fovLambda = isSniperAim ? 9.5 : this.isAiming && !isDriver ? 12.5 : 14;
    this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, 1 - Math.exp(-fovLambda * dt));
    this.camera.updateProjectionMatrix();

    if (this.finisherTimer > 0 && this.finisherWeaponId) {
      if (this.playerRig) this.playerRig.root.visible = true;
      const p = 1 - this.finisherTimer / Math.max(0.1, this.finisherDuration);
      const targetBot = this.finisherTargetBotId
        ? this.bots.find((b) => b.id === this.finisherTargetBotId) || null
        : null;
      const midX = targetBot ? (this.playerX + targetBot.x) * 0.5 : this.playerX + Math.sin(this.playerYaw) * 0.48;
      const midZ = targetBot ? (this.playerZ + targetBot.z) * 0.5 : this.playerZ + Math.cos(this.playerYaw) * 0.48;
      const midY = this.playerY + (this.finisherInWater ? 0.45 : 0.85);
      const orbitYaw = this.playerYaw + 0.96 - p * 0.42;
      const camDist = this.finisherInWater ? 2.45 : 2.75;
      const desiredX = midX + Math.sin(orbitYaw) * camDist;
      const desiredZ = midZ + Math.cos(orbitYaw) * camDist;
      const desiredY = this.finisherInWater
        ? this.getWaterLevel() - 0.55 - p * 0.12
        : Math.max(this.getTerrainHeight(desiredX, desiredZ) + 0.55, this.playerY + 1.44 - p * 0.14);
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, 54, 1 - Math.exp(-12 * dt));
      this.camera.updateProjectionMatrix();
      if (this.finisherCamSnap) {
        this.finisherCamSnap = false;
        this.camera.position.set(desiredX, desiredY, desiredZ);
      } else {
        this.camera.position.lerp(_v1.set(desiredX, desiredY, desiredZ), 1 - Math.exp(-16 * dt));
      }
      this.camera.lookAt(midX, midY, midZ);
      return;
    }

    if (this.skillCutsceneTimer > 0 && this.skillCutsceneChar) {
      if (this.playerRig) this.playerRig.root.visible = true;
      const prog = THREE.MathUtils.clamp(1 - this.skillCutsceneTimer / Math.max(0.1, this.skillCutsceneDuration), 0, 1);
      const orbitYaw = this.playerYaw + (prog < 0.52 ? Math.PI - 0.65 + prog * 1.4 : 0.45);
      const dist = prog < 0.52 ? 3.2 : 4.6;
      const desiredX = this.playerX + Math.sin(orbitYaw) * dist;
      const desiredZ = this.playerZ + Math.cos(orbitYaw) * dist;
      const desiredY = Math.max(this.getTerrainHeight(desiredX, desiredZ) + 0.5, this.playerY + 1.55);
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, prog < 0.52 ? 50 : 68, 1 - Math.exp(-10 * dt));
      this.camera.updateProjectionMatrix();
      this.camera.position.lerp(_v1.set(desiredX, desiredY, desiredZ), 1 - Math.exp(-14 * dt));
      this.camera.lookAt(
        this.playerX + Math.sin(this.playerYaw) * (prog < 0.52 ? 0.2 : 6.0),
        this.playerY + 1.15,
        this.playerZ + Math.cos(this.playerYaw) * (prog < 0.52 ? 0.2 : 6.0)
      );
      return;
    }

    if (this.playerBlastTimer > 0) {
      const dist = 4.4;
      const desiredX = this.playerX - Math.sin(this.camYaw) * dist;
      const desiredZ = this.playerZ - Math.cos(this.camYaw) * dist;
      const desiredY = Math.max(this.getTerrainHeight(desiredX, desiredZ) + 0.65, this.playerY + 2.25);
      this.camera.position.lerp(_v1.set(desiredX, desiredY, desiredZ), 1 - Math.exp(-10 * dt));
      this.camera.lookAt(this.playerX, this.playerY + 0.55, this.playerZ);
      return;
    }

    // Hide player mesh only once sniper scope zooms close in (smooth transition, no instant blink!)
    if (this.playerRig && this.phase === 'combat') {
      if (isDriver) {
        this.playerRig.root.visible = this.activeVehicle?.kind !== 'plane';
        this.playerRig.root.scale.setScalar(this.activeVehicle?.kind === 'supercar' ? 0.6 : 1);
      } else {
        const hideForScope = isSniperAim && this.camera.fov < 38;
        this.playerRig.root.visible = !(firstPersonStreetView || hideForScope);
        if (!this.activeVehicle) this.playerRig.root.scale.setScalar(1);
      }
    }

    const sinY = Math.sin(this.camYaw);
    const cosY = Math.cos(this.camYaw);
    const cosP = Math.cos(this.camPitch);
    const sinP = Math.sin(this.camPitch);

    if (firstPersonStreetView) {
      const eyeY =
        this.playerY + (this.isDowned ? 0.52 : this.isProne ? 0.56 : this.isCrouching ? 1.15 : 1.64);
      this.camera.position.set(this.playerX, eyeY, this.playerZ);
      this.camera.lookAt(
        this.playerX + sinY * cosP * 20,
        eyeY - sinP * 20,
        this.playerZ + cosY * cosP * 20
      );
      return;
    }

    // Smoothly glide shoulder offset to center when scoping AWM (zero snap jump!)
    // On mobile / iPhone (or narrow portrait screens), push the camera further right & slightly back
    // so the crosshair always sits cleanly BESIDE the character — never inside the body!
    const isMobileView = this.settings.showTouchControls || this.camera.aspect < 1.25;
    const isPortraitPhone = this.camera.aspect < 0.85;
    const effTargetDist =
      this.activeVehicle || isSniperAim
        ? targetDist
        : isPortraitPhone
        ? targetDist + (this.isAiming ? 0.65 : 1.15)
        : isMobileView
        ? targetDist + (this.isAiming ? 0.45 : 0.4)
        : targetDist;
    const baseShoulder = isPortraitPhone
      ? this.isAiming
        ? 0.92
        : 1.02
      : isMobileView
      ? this.isAiming
        ? 0.98
        : 1.12
      : this.isAiming
      ? 0.82
      : 0.9;
    const targetShoulder = this.activeVehicle ? 0 : isSniperAim ? 0 : baseShoulder;
    this.camShoulderCurrent = THREE.MathUtils.lerp(
      this.camShoulderCurrent,
      targetShoulder,
      1 - Math.exp(-(isSniperAim ? 13 : 16) * dt)
    );
    const shoulderOffset = this.camShoulderCurrent;

    // Gentle optical breathing sway for precision sniper aiming (extra steady when crouching/prone)
    let breathYaw = 0;
    let breathPitch = 0;
    if (isSniperAim) {
      this.sniperBreathPhase += dt * 1.35;
      const stanceSteady = this.isProne ? 0.25 : this.isCrouching ? 0.52 : 1.0;
      breathYaw = Math.sin(this.sniperBreathPhase) * 0.0022 * stanceSteady;
      breathPitch = Math.sin(this.sniperBreathPhase * 2) * 0.0014 * stanceSteady;
    }

    const effYaw = this.camYaw + breathYaw;
    const effPitch = this.camPitch + breathPitch;
    const eSinY = Math.sin(effYaw);
    const eCosY = Math.cos(effYaw);
    const eCosP = Math.cos(effPitch);
    const eSinP = Math.sin(effPitch);

    const mobileLift = !this.activeVehicle && !isSniperAim && isMobileView ? 0.14 : 0;
    const pivotY =
      this.playerY +
      mobileLift +
      (this.activeVehicle ? 1.9 : this.isDowned ? 0.65 : this.isProne ? 0.68 : this.isCrouching ? 1.15 : 1.55);

    const desiredX = this.playerX - eSinY * eCosP * effTargetDist - eCosY * shoulderOffset;
    const desiredY = Math.max(this.getTerrainHeight(this.playerX, this.playerZ) + 0.6, pivotY + eSinP * effTargetDist);
    const desiredZ = this.playerZ - eCosY * eCosP * effTargetDist + eSinY * shoulderOffset;

    const camPosLambda = isSniperAim ? 16 : 20;
    const smooth = 1 - Math.exp(-camPosLambda * dt);
    this.camera.position.lerp(_v1.set(desiredX, desiredY, desiredZ), smooth);

    // Subtle distance-scaled explosion / landing micro camera shake + sustained earthquake tremor
    const tremorStrength = this.tremorTimer > 0 ? this.tremorIntensity : 0;
    const totalShake = Math.max(this.camShakeAmount, tremorStrength);
    if (totalShake > 0.005) {
      const sh = totalShake * (tremorStrength > 0.25 ? 0.56 : 0.38);
      this.camera.position.x += (Math.random() - 0.5) * sh;
      this.camera.position.y += (Math.random() - 0.5) * sh * (tremorStrength > 0.2 ? 1.25 : 1);
    }

    // Keep lookAt parallel to camera forward (eSinY*eCosP, -eSinP, eCosY*eCosP) from smoothed camera.position
    // so movement lerp & micro-shake NEVER twist the crosshair crooked off-axis!
    const lookDirX = eSinY * eCosP;
    const lookDirY = -eSinP;
    const lookDirZ = eCosY * eCosP;
    this.camera.lookAt(
      this.camera.position.x + lookDirX * 40,
      this.camera.position.y + lookDirY * 40,
      this.camera.position.z + lookDirZ * 40
    );
  }

  private applyFreeFireAimAssist(dt: number) {
    this.capaPullUpTimer = Math.max(0, this.capaPullUpTimer - dt);
    if (this.capaPullUpTimer <= 0) {
      this.capaPullUpStrength = Math.max(0, this.capaPullUpStrength - dt * 5.0);
    }
    this.capaHeadLockTimer = Math.max(0, this.capaHeadLockTimer - dt);
    this.aimSnapPulseTimer = Math.max(0, this.aimSnapPulseTimer - dt);
    if (this.sprayResetTimer > 0) {
      this.sprayResetTimer = Math.max(0, this.sprayResetTimer - dt);
      if (this.sprayResetTimer === 0) this.sprayShotCount = 0;
    }

    const canAssist =
      this.phase === 'combat' &&
      !this.isDowned &&
      !this.buildModeActive &&
      !this.isVendingOpen &&
      !this.isElevatorMenuOpen &&
      this.activeVehicleSeatIndex !== 0;

    if (!canAssist) {
      this.aimOnTarget = false;
      this.aimAssistTargetId = null;
      this.wasAimEngaging = false;
      this.aimSnapPulseTimer = 0;
      this.aimSnappedTargetId = null;
      return;
    }

    const spec = this.getActiveWeaponSpec();
    if (spec.id === 'katana' || spec.id === 'marreta') {
      this.aimOnTarget = false;
      this.aimAssistTargetId = null;
      this.wasAimEngaging = false;
      this.aimSnapPulseTimer = 0;
      this.aimSnappedTargetId = null;
      return;
    }

    const isActivelyEngaging = this.mouseDownLeft || this.isAiming;
    if (!isActivelyEngaging) {
      this.aimSnapPulseTimer = 0;
      this.aimSnappedTargetId = null;
    } else if (!this.wasAimEngaging) {
      this.aimSnappedTargetId = null;
      this.aimSnapPulseTimer = 0;
    }
    this.wasAimEngaging = isActivelyEngaging;

    const aimMode = this.settings.aimMode ?? 'padrao';
    const isSniperAim = this.isAiming && spec.id === 'awm';
    const camX = this.camera.position.x;
    const camY = this.camera.position.y;
    const camZ = this.camera.position.z;
    const maxRange = Math.min(spec.range, isSniperAim ? 140 : 95);
    // Natural Free Fire chest-grab cone when firing/aiming, never moves camera when idle
    const activeCone = isActivelyEngaging ? (isSniperAim ? 0.085 : 0.175) : 0.11;

    interface AimCand {
      id: string;
      x: number;
      chestY: number;
      headY: number;
      z: number;
      targetYaw: number;
      chestPitch: number;
      headPitch: number;
      angDist: number;
      dist: number;
    }

    let best: AimCand | null = null;
    let bestScore = Infinity;

    const consider = (
      id: string,
      tx: number,
      ty: number,
      tz: number,
      crouching: boolean,
      downedOrProne: boolean
    ) => {
      const horiz = Math.hypot(tx - camX, tz - camZ);
      if (horiz < 0.8 || horiz > maxRange) return;
      const chestY = ty + (downedOrProne ? 0.34 : crouching ? 0.78 : 1.08);
      const headY = ty + (downedOrProne ? 0.56 : crouching ? 1.18 : 1.54);
      const targetYaw = Math.atan2(tx - camX, tz - camZ);
      const chestPitch = -Math.atan2(chestY - camY, horiz);
      const headPitch = -Math.atan2(headY - camY, horiz);
      let yawDiff = targetYaw - this.camYaw;
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
      const pitchDiff = chestPitch - this.camPitch;
      const angDist = Math.hypot(yawDiff, pitchDiff * 0.85);
      if (angDist > activeCone) return;
      const stickyBias = id === this.aimAssistTargetId ? 0.88 : 1.0;
      const score = angDist * stickyBias + horiz * 0.00045;
      if (score < bestScore) {
        bestScore = score;
        best = {
          id,
          x: tx,
          chestY,
          headY,
          z: tz,
          targetYaw,
          chestPitch,
          headPitch,
          angDist,
          dist: horiz,
        };
      }
    };

    for (let i = 0; i < this.bots.length; i++) {
      const b = this.bots[i];
      if (!b.alive || b.isAlly || b.inPlane || b.isParachuting) continue;
      consider(b.id, b.x, b.y, b.z, Boolean(b.isCrouching), Boolean(b.isDowned));
    }
    this.remotePlayers.forEach((rp) => {
      if (!rp.alive || rp.phase === 'plane' || rp.isAlly) return;
      consider(rp.uid, rp.x, rp.y, rp.z, Boolean(rp.crouching), Boolean(rp.downed || rp.prone));
    });

    const chosen = best as AimCand | null;
    if (!chosen) {
      this.aimOnTarget = false;
      this.aimAssistTargetId = null;
      return;
    }

    // Verify unobstructed line-of-sight so aim never pulls through solid buildings/gloo walls
    const sinY = Math.sin(this.camYaw);
    const cosY = Math.cos(this.camYaw);
    const cosP = Math.cos(this.camPitch);
    const sinP = Math.sin(this.camPitch);
    const camFwdX = sinY * cosP;
    const camFwdY = -sinP;
    const camFwdZ = cosY * cosP;
    const fwdAdvance = Math.max(
      0.2,
      (this.playerX - camX) * camFwdX +
        (this.playerY + 1.25 - camY) * camFwdY +
        (this.playerZ - camZ) * camFwdZ
    );
    _crossOrigin.set(
      camX + camFwdX * fwdAdvance,
      camY + camFwdY * fwdAdvance,
      camZ + camFwdZ * fwdAdvance
    );
    _aimTarget.set(chosen.x, chosen.chestY, chosen.z);
    const losDist = _crossOrigin.distanceTo(_aimTarget);
    if (losDist > 1.2) {
      _rayDir.copy(_aimTarget).sub(_crossOrigin).normalize();
      _raycaster.set(_crossOrigin, _rayDir);
      _raycaster.far = losDist - 0.55;
      const blockers: THREE.Object3D[] = [];
      for (const gw of this.glooWalls) blockers.push(gw.colliderMesh);
      if (this.world) {
        for (const sm of this.world.shootableMeshes) blockers.push(sm);
      }
      if (blockers.length > 0 && _raycaster.intersectObjects(blockers, true).length > 0) {
        this.aimOnTarget = false;
        this.aimAssistTargetId = null;
        return;
      }
    }

    this.aimAssistTargetId = chosen.id;
    this.aimOnTarget = chosen.angDist < 0.065;

    // Never move the camera when idle/not firing or not aiming (only keep red crosshair feedback)
    if (!isActivelyEngaging) return;

    // Controle Total = 100% manual; Precisa = no aim-pull while ADS/scoped
    if (aimMode === 'controle_total') return;
    if (aimMode === 'precisa' && this.isAiming) return;

    // If the player starts dragging UP for a headshot ("Subir Capa"), cancel chest snap immediately
    const isDraggingUp = this.capaPullUpTimer > 0 && this.capaPullUpStrength > 0.12;
    if (isDraggingUp) {
      this.aimSnapPulseTimer = 0;
      this.aimSnappedTargetId = chosen.id;
    } else if (chosen.id !== this.aimSnappedTargetId) {
      // Trigger a single crisp snap to the chest for this enemy during this fire/ADS press
      this.aimSnappedTargetId = chosen.id;
      this.aimSnapPulseTimer = 0.22;
    }

    // Crisp one-time snap straight to the CHEST — releases immediately once aligned (never tracks/follows!)
    if (this.aimSnapPulseTimer > 0) {
      let yawDiff = chosen.targetYaw - this.camYaw;
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
      const chestPitch = THREE.MathUtils.clamp(chosen.chestPitch, -0.58, 1.15);
      const pitchToChest = chestPitch - this.camPitch;

      const snapYawRate = isSniperAim ? 9.0 : 16.0;
      const snapPitchRate = isSniperAim ? 8.0 : 14.0;
      this.camYaw += yawDiff * (1 - Math.exp(-snapYawRate * dt));
      this.camPitch = THREE.MathUtils.clamp(
        this.camPitch + pitchToChest * (1 - Math.exp(-snapPitchRate * dt)),
        -0.58,
        1.15
      );

      // Once squarely on the chest, stop pulling immediately so it never follows moving enemies
      if (Math.hypot(yawDiff, pitchToChest) < 0.018) {
        this.aimSnapPulseTimer = 0;
      }
      return;
    }

    // Gentle vertical-only "Subir Capa" nudge ONLY while the player is actively swiping/dragging UP during fire
    if (isDraggingUp && chosen.angDist < 0.12) {
      const headPitch = THREE.MathUtils.clamp(chosen.headPitch, -0.58, 1.15);
      // Only assist upward toward head height; never lock or drag the player sideways/back down
      if (this.camPitch > headPitch) {
        const pitchToHead = headPitch - this.camPitch;
        this.camPitch = THREE.MathUtils.clamp(
          this.camPitch + pitchToHead * (1 - Math.exp(-7.5 * dt)),
          -0.58,
          1.15
        );
      }
    }
  }

  private firePlayerWeapon() {
    const eq = this.getActiveWeapon();
    const spec = WEAPONS[eq.id];

    if (spec.magSize > 0) {
      if (eq.ammoInMag <= 0) {
        const nowMs = performance.now();
        if (nowMs - this.lastEmptyMagSfx > 220) {
          this.lastEmptyMagSfx = nowMs;
          gameAudio.playEmptyMag();
        }
        this.startReload();
        return;
      }
      if (this.mapId !== 'sandbox') {
        eq.ammoInMag--;
        if (eq.ammoInMag === 0 && eq.reserveAmmo > 0) {
          setTimeout(() => {
            if (!this.disposed && this.mode === 'match') this.startReload();
          }, 120);
        }
      }
    }

    this.fireCooldown = 1 / spec.fireRate;
    this.recoilAmount = Math.min(1, this.recoilAmount + (spec.id === 'awm' ? 0.92 : 0.56));
    if (spec.id === 'awm') {
      this.camShakeAmount = Math.min(0.85, this.camShakeAmount + 0.34);
    }
    this.shotsFired++;
    this.isHealing = false;

    gameAudio.playGunshot(spec.id, 0);

    if (this.playerRig && spec.id !== 'katana' && spec.id !== 'marreta') {
      this.playerRig.muzzleFlash.visible = true;
      this.playerRig.muzzleFlash.rotation.z = Math.random() * Math.PI;
      this.muzzleTimer = 0.055;
      // Eject spinning physical brass shell casing to the right of the weapon!
      const fwdX = Math.sin(this.camYaw);
      const fwdZ = Math.cos(this.camYaw);
      const rightX = -fwdZ;
      const rightZ = fwdX;
      this.physicsVfx?.spawnShellCasing(
        this.playerX + rightX * 0.38 + fwdX * 0.45,
        this.playerY + (this.isCrouching ? 1.0 : 1.38),
        this.playerZ + rightZ * 0.38 + fwdZ * 0.45,
        rightX,
        rightZ,
        fwdX,
        fwdZ
      );
    }

    // Sledgehammer (MARRETA) minicube smashing & heavy demolition swing!
    if (spec.id === 'marreta') {
      const fwdX = Math.sin(this.camYaw);
      const fwdZ = Math.cos(this.camYaw);
      const hx = this.playerX + fwdX * 2.8;
      const hy = this.playerY + 1.3 + Math.sin(this.camPitch) * 1.4;
      const hz = this.playerZ + fwdZ * 2.8;
      this.camShakeAmount = Math.min(0.65, this.camShakeAmount + 0.24);
      const destCb = this.getDestructionCallbacks();
      if (this.world?.destructibleSystem) {
        this.world.destructibleSystem.applyHammerStrike(hx, hy, hz, 2.5, 95, destCb);
      }
      if (this.world?.megaTower) {
        this.world.megaTower.applyHammerStrike(hx, hy, hz, 2.6, 115, {
          ...destCb,
          onSpawnMinicubes: (mx, my, mz, count, color, power) =>
            this.world?.destructibleSystem?.spawnDebrisBurst(mx, my, mz, count, color, power),
          onSpawnDust: (mx, my, mz, count, scale, outward) =>
            this.world?.destructibleSystem?.spawnDustPlume(mx, my, mz, count, scale, outward),
        });
      }
      if (this.buildSystem) {
        for (const p of this.buildSystem.pieces) {
          if (p.state === 'falling') continue;
          if (Math.hypot(p.x - hx, p.y + 1.2 - hy, p.z - hz) <= 4.5) {
            this.onlineBridge?.sendBuildDamage({ id: p.id, key: p.key, damage: 110, x: hx, y: hy, z: hz });
          }
        }
        this.buildSystem.applyHammerStrike(hx, hy, hz, 2.5, 110, this.getBuildCallbacks());
      }
      for (const barrel of this.world?.barrels ?? []) {
        if (!barrel.exploded && Math.hypot(barrel.x - hx, barrel.z - hz) < 3.0) {
          barrel.exploded = true;
          barrel.mesh.visible = false;
          this.triggerExplosion(barrel.x, barrel.y + 0.6, barrel.z, 9.0, 115, true, true, false);
        }
      }
      for (const bot of this.bots) {
        if (!bot.alive || bot.isAlly) continue;
        if (Math.hypot(bot.x - this.playerX, bot.z - this.playerZ) <= spec.range) {
          this.shotsHit++;
          this.damageBot(bot, spec.damage, false, true);
          this.spawnDamageNumber(bot.x, bot.y + 1.7, bot.z, spec.damage, false);
        }
      }
      return;
    }

    // Melee Katana slash check
    if (spec.id === 'katana') {
      for (const bot of this.bots) {
        if (!bot.alive || bot.isAlly) continue;
        const dist = Math.hypot(bot.x - this.playerX, bot.z - this.playerZ);
        if (dist <= spec.range) {
          this.shotsHit++;
          const dmg = spec.damage;
          this.damageBot(bot, dmg, false, true);
          this.spawnDamageNumber(bot.x, bot.y + 1.7, bot.z, dmg, false);
        }
      }
      for (const rp of this.remotePlayers.values()) {
        if (!rp.alive || rp.phase === 'plane' || rp.isAlly) continue;
        const dist = Math.hypot(rp.x - this.playerX, rp.z - this.playerZ);
        if (dist <= spec.range) {
          this.shotsHit++;
          this.damageDealt += spec.damage;
          this.hitMarkerState = {
            active: true,
            isHeadshot: false,
            isKill: false,
            key: this.hitMarkerState.key + 1,
            timer: 0.2,
          };
          gameAudio.playHitmarker(false, false);
          this.spawnDamageNumber(rp.x, rp.y + 1.7, rp.z, spec.damage, false);
          this.onlineBridge?.sendPvpHit({
            targetId: rp.uid,
            damage: spec.damage,
            isHeadshot: false,
            weaponName: spec.name,
          });
        }
      }
      return;
    }

    // First-shot pinpoint accuracy + tight controlled bloom (no crooked walking spray!)
    const isFirstShot = this.sprayShotCount === 0 && spec.pellets === 1;
    this.sprayShotCount = Math.min(12, this.sprayShotCount + 1);
    this.sprayResetTimer = 0.28;

    const bloomFactor = isFirstShot
      ? this.isAiming
        ? 0.0
        : 0.1
      : Math.min(1.0, 0.24 + this.sprayShotCount * 0.12);

    const spreadMult =
      bloomFactor *
      (this.isAiming ? 0.24 : 0.48) *
      (this.isProne ? 0.55 : this.isCrouching ? 0.72 : 1.0) *
      (!this.isGrounded ? 1.55 : this.playerSpeed > 8.4 ? 1.18 : 1.0);

    const hitTargets = this.hitTargetsScratch;
    hitTargets.length = 0;
    this.bots.forEach((b) => {
      if (b.alive && !b.isAlly && !b.inPlane) {
        b.rig.root.updateMatrixWorld(true);
        hitTargets.push(b.hitboxMesh);
      }
    });
    this.remotePlayers.forEach((rp) => {
      if (rp.alive && rp.phase !== 'plane' && !rp.isAlly) {
        rp.rig.root.updateMatrixWorld(true);
        hitTargets.push(rp.hitboxMesh);
      }
    });
    this.glooWalls.forEach((g) => hitTargets.push(g.colliderMesh));
    if (this.world) {
      this.world.barrels.forEach((br) => {
        if (!br.exploded) hitTargets.push(br.mesh);
      });
      this.world.vehicles.forEach((veh) => {
        if (veh.hp > 0 && veh.kind === 'plane') hitTargets.push(veh.group);
      });
      this.world.shootableMeshes.forEach((m) => hitTargets.push(m));
      if (this.world.oceanMesh) hitTargets.push(this.world.oceanMesh);
    }

    // Exact current crosshair direction from (camYaw, camPitch) — zero 1-frame camera lag!
    const aimSinY = Math.sin(this.camYaw);
    const aimCosY = Math.cos(this.camYaw);
    const aimCosP = Math.cos(this.camPitch);
    const aimSinP = Math.sin(this.camPitch);
    const camFwdX = aimSinY * aimCosP;
    const camFwdY = -aimSinP;
    const camFwdZ = aimCosY * aimCosP;

    // Start center crosshair raycast from player depth plane so geometry behind/beside camera never blocks shots!
    const forwardAdvance = Math.max(
      0.2,
      (this.playerX - this.camera.position.x) * camFwdX +
        (this.playerY + 1.25 - this.camera.position.y) * camFwdY +
        (this.playerZ - this.camera.position.z) * camFwdZ
    );
    _crossOrigin.set(
      this.camera.position.x + camFwdX * forwardAdvance,
      this.camera.position.y + camFwdY * forwardAdvance,
      this.camera.position.z + camFwdZ * forwardAdvance
    );
    _rayDir.set(camFwdX, camFwdY, camFwdZ);
    _raycaster.set(_crossOrigin, _rayDir);
    _raycaster.far = spec.range;
    const centerHits = _raycaster.intersectObjects(hitTargets, true);
    if (centerHits.length > 0 && centerHits[0].distance > 0.35) {
      _aimTarget.copy(centerHits[0].point);
    } else {
      _aimTarget.copy(_crossOrigin).addScaledVector(_rayDir, Math.min(spec.range, 95));
    }

    // Muzzle world origin for tracer visual
    _v2.set(
      this.playerX + aimSinY * 0.7 - aimCosY * 0.25,
      this.playerY + (this.isProne ? 0.42 : this.isCrouching ? 1.05 : 1.42),
      this.playerZ + aimCosY * 0.7 + aimSinY * 0.25
    );

    const useCrosshairOrigin = _v2.distanceTo(_aimTarget) < 2.2;
    let hitAnyTarget = false;
    let bestHeadshot = false;
    let lastEndPoint = _v3.copy(_v2);

    for (let p = 0; p < spec.pellets; p++) {
      if (useCrosshairOrigin) {
        _rayOrigin.copy(_crossOrigin);
        _rayDir.set(camFwdX, camFwdY, camFwdZ);
      } else {
        // Converge muzzle directly onto exact crosshair target so bullets never fire crooked!
        _rayOrigin.copy(_v2);
        _rayDir.copy(_aimTarget).sub(_v2).normalize();
      }
      const sp = spec.spread * spreadMult;
      if (sp > 0.0001) {
        _rayDir.x += (Math.random() - 0.5) * sp;
        _rayDir.y += (Math.random() - 0.5) * sp;
        _rayDir.z += (Math.random() - 0.5) * sp;
        _rayDir.normalize();
      }

      _raycaster.set(_rayOrigin, _rayDir);
      _raycaster.far = spec.range;
      const hits = _raycaster.intersectObjects(hitTargets, true);

      let endPoint = _v3.copy(_rayOrigin).addScaledVector(_rayDir, Math.min(spec.range, 90));

      if (hits.length > 0) {
        const hit = hits[0];
        endPoint = hit.point;

        // Check Remote Human Player hit
        const remoteUid =
          (hit.object.userData.remoteUid as string | undefined) ||
          (hit.object.parent?.userData.remoteUid as string | undefined);
        if (remoteUid) {
          const rp = this.remotePlayers.get(remoteUid);
          if (rp && rp.alive) {
            const isHead =
              hit.point.y >= rp.y + (rp.downed || rp.prone ? 0.52 : rp.crouching ? 1.05 : 1.38);
            let dmg = spec.damage * (isHead ? spec.headshotMult : 1.0);
            if (this.lobbyCharacterId === 'kael' && (spec.category === 'SMG' || spec.category === 'SG')) {
              dmg *= 1.2;
            }
            if (this.lobbyCharacterId === 'hayato' && (spec.category === 'AR' || spec.category === 'SR')) {
              dmg *= 1.2;
            }
            if (this.lobbyCharacterId === 'rino') {
              dmg *= 1.15;
            }
            dmg = Math.round(dmg);
            hitAnyTarget = true;
            if (isHead) bestHeadshot = true;
            this.damageDealt += dmg;
            this.hitMarkerState = {
              active: true,
              isHeadshot: isHead,
              isKill: false,
              key: this.hitMarkerState.key + 1,
              timer: 0.2,
            };
            gameAudio.playHitmarker(isHead, false);
            if (isHead) {
              gameAudio.playCapa();
              this.emitCapaBanner();
            }
            this.spawnDamageNumber(hit.point.x, hit.point.y + 0.2, hit.point.z, dmg, isHead);
            this.physicsVfx?.spawnImpact(hit.point.x, hit.point.y, hit.point.z, 'blood');
            this.onlineBridge?.sendPvpHit({
              targetId: remoteUid,
              damage: dmg,
              isHeadshot: isHead,
              weaponName: spec.name,
            });
          }
        } else {
          // Check Bot hit
          let botIdx = hit.object.userData.botIndex;
          if (botIdx === undefined && hit.object.parent) {
            botIdx = hit.object.parent.userData.botIndex;
          }
          if (typeof botIdx === 'number') {
            const bot = this.bots[botIdx];
            if (bot && bot.alive) {
              const isHead =
                hit.point.y >= bot.y + (bot.isDowned ? 0.52 : bot.isCrouching ? 1.05 : 1.38);
              let dmg = spec.damage * (isHead ? spec.headshotMult : 1.0);
              if (this.lobbyCharacterId === 'kael' && (spec.category === 'SMG' || spec.category === 'SG')) {
                dmg *= 1.2;
              }
              if (this.lobbyCharacterId === 'hayato' && (spec.category === 'AR' || spec.category === 'SR')) {
                dmg *= 1.2;
              }
              if (this.lobbyCharacterId === 'rino') {
                dmg *= 1.15;
              }
              dmg = Math.round(dmg);
              hitAnyTarget = true;
              if (isHead) bestHeadshot = true;
              this.damageBot(bot, dmg, isHead, true);
              this.spawnDamageNumber(hit.point.x, hit.point.y + 0.2, hit.point.z, dmg, isHead);
              this.physicsVfx?.spawnImpact(hit.point.x, hit.point.y, hit.point.z, 'blood');
            }
          } else if (hit.object.userData.glooId) {
            const gw = this.glooWalls.find((g) => g.id === hit.object.userData.glooId);
            if (gw) {
              gw.hp -= spec.damage;
              this.physicsVfx?.spawnImpact(hit.point.x, hit.point.y, hit.point.z, 'metal');
              if (gw.hp <= 0) this.destroyGlooWall(gw);
            }
          } else if (this.world) {
            // Check Fortnite-style player build piece hit
            const buildPieceId = hit.object.userData.buildPieceId as string | undefined;
            if (buildPieceId && this.buildSystem) {
              const bDmg = spec.damage * (spec.category === 'SG' ? 1.25 : 1.0);
              const bKey = this.buildSystem.getPieceKeyById(buildPieceId);
              this.buildSystem.applyDamage(
                buildPieceId,
                bDmg,
                hit.point.x,
                hit.point.y,
                hit.point.z,
                this.getBuildCallbacks()
              );
              this.onlineBridge?.sendBuildDamage({
                id: buildPieceId,
                key: bKey,
                damage: bDmg,
                x: hit.point.x,
                y: hit.point.y,
                z: hit.point.z,
              });
              this.physicsVfx?.spawnImpact(hit.point.x, hit.point.y, hit.point.z, 'metal');
            } else {
              // Check barrel hit
              let hitBarrel = false;
              for (const br of this.world.barrels) {
                if (!br.exploded && (hit.object === br.mesh || hit.object.parent === br.mesh)) {
                  br.hp -= spec.damage;
                  hitBarrel = true;
                  this.physicsVfx?.spawnImpact(hit.point.x, hit.point.y, hit.point.z, 'metal');
                  if (br.hp <= 0) this.explodeBarrel(br);
                  break;
                }
              }
              if (!hitBarrel) {
                // Check parked/flying fighter jet hit
                let obj: THREE.Object3D | null = hit.object;
                let hitPlane: VehicleEntity | null = null;
                while (obj) {
                  const found = this.world.vehicles.find(
                    (veh) => veh.hp > 0 && veh.kind === 'plane' && veh.group === obj
                  );
                  if (found) {
                    hitPlane = found;
                    break;
                  }
                  obj = obj.parent;
                }
                if (hitPlane) {
                  hitPlane.hp -= spec.damage * 2.2;
                  this.physicsVfx?.spawnImpact(hit.point.x, hit.point.y, hit.point.z, 'metal');
                  if (hitPlane.hp <= 0) {
                    this.explodePlane(hitPlane, hitPlane === this.activeVehicle);
                  }
                  hitBarrel = true;
                }
              }
              if (!hitBarrel) {
                const wl = this.getWaterLevel();
                if (hit.object === this.world.oceanMesh || (wl > -500 && hit.point.y <= wl + 0.28)) {
                  this.physicsVfx?.spawnImpact(hit.point.x, wl, hit.point.z, 'water');
                  emitWaterRipple(hit.point.x, hit.point.z, 1.35);
                } else {
                  const surf = this.getFootstepSurface(hit.point.x, hit.point.y, hit.point.z);
                  this.physicsVfx?.spawnImpact(
                    hit.point.x,
                    hit.point.y,
                    hit.point.z,
                    surf === 'metal' || surf === 'concrete' ? 'metal' : 'dirt'
                  );
                  // Sandbox AWM incendiary shots ignite regular destructible buildings at the struck floor!
                  if (this.mapId === 'sandbox' && spec.id === 'awm' && this.world?.destructibleSystem) {
                    const hitBldg = this.world.destructibleSystem.findBuildingAtPoint(
                      hit.point.x,
                      hit.point.y,
                      hit.point.z,
                      2.6
                    );
                    if (hitBldg && !hitBldg.collapsed) {
                      const hitFloor = Math.max(
                        0,
                        Math.min(
                          hitBldg.floors - 1,
                          Math.floor((hit.point.y - hitBldg.baseY) / hitBldg.floorHeight)
                        )
                      );
                      this.world.destructibleSystem.igniteBuilding(
                        hitBldg,
                        hitFloor,
                        this.getDestructionCallbacks()
                      );
                      this.world.destructibleSystem.spawnFireBurst(
                        hit.point.x,
                        hit.point.y,
                        hit.point.z,
                        hitBldg.width * 0.55,
                        hitBldg.depth * 0.55,
                        hitBldg.id
                      );
                      this.world.destructibleSystem.spawnDustPlume(hit.point.x, hit.point.y, hit.point.z, 8, 1.8, true);
                      this.camShakeAmount = Math.min(0.95, this.camShakeAmount + 0.28);
                      hitAnyTarget = true;
                    }
                  }
                }
              }
            }
          }
        }
      }

      // Sandbox AWM incendiary check against the 100-story MegaTower bounding volume!
      if (this.mapId === 'sandbox' && spec.id === 'awm' && this.world?.megaTower && this.world.megaTower.collapseState === 'standing') {
        const mt = this.world.megaTower;
        const boxMinX = mt.x - mt.width * 0.5;
        const boxMaxX = mt.x + mt.width * 0.5;
        const boxMinY = mt.baseY;
        const boxMaxY = mt.baseY + mt.floors * mt.floorHeight;
        const boxMinZ = mt.z - mt.depth * 0.5;
        const boxMaxZ = mt.z + mt.depth * 0.5;
        const invX = Math.abs(_rayDir.x) > 1e-5 ? 1 / _rayDir.x : 1e9;
        const invY = Math.abs(_rayDir.y) > 1e-5 ? 1 / _rayDir.y : 1e9;
        const invZ = Math.abs(_rayDir.z) > 1e-5 ? 1 / _rayDir.z : 1e9;
        const t1 = (boxMinX - _rayOrigin.x) * invX;
        const t2 = (boxMaxX - _rayOrigin.x) * invX;
        const t3 = (boxMinY - _rayOrigin.y) * invY;
        const t4 = (boxMaxY - _rayOrigin.y) * invY;
        const t5 = (boxMinZ - _rayOrigin.z) * invZ;
        const t6 = (boxMaxZ - _rayOrigin.z) * invZ;
        const tmin = Math.max(Math.min(t1, t2), Math.min(t3, t4), Math.min(t5, t6));
        const tmax = Math.min(Math.max(t1, t2), Math.max(t3, t4), Math.max(t5, t6));
        const maxHitDist = hits.length > 0 ? hits[0].distance + 1.5 : spec.range;
        if (tmax >= 0 && tmin >= 0 && tmin <= tmax && tmin <= maxHitDist) {
          const mx = _rayOrigin.x + _rayDir.x * tmin;
          const my = _rayOrigin.y + _rayDir.y * tmin;
          const mz = _rayOrigin.z + _rayDir.z * tmin;
          endPoint = _v3.set(mx, my, mz);
          const hitFloor = Math.max(0, Math.min(mt.floors - 1, Math.floor((my - mt.baseY) / mt.floorHeight)));
          mt.ignite(hitFloor, {
            ...this.getDestructionCallbacks(),
            onSpawnMinicubes: (cx, cy, cz, count, color, power) =>
              this.world?.destructibleSystem?.spawnDebrisBurst(cx, cy, cz, count, color, power),
            onSpawnDust: (cx, cy, cz, count, scale, outward) =>
              this.world?.destructibleSystem?.spawnDustPlume(cx, cy, cz, count, scale, outward),
            onSpawnFire: (cx, cy, cz, w, d) =>
              this.world?.destructibleSystem?.spawnFireBurst(cx, cy, cz, w, d),
            onSpawnGroundSurge: (cx, cy, cz, r, cnt) =>
              this.world?.destructibleSystem?.spawnGroundSurge(cx, cy, cz, r, cnt),
          });
          this.world.destructibleSystem?.spawnFireBurst(mx, my, mz, 14, 14);
          this.camShakeAmount = Math.min(0.95, this.camShakeAmount + 0.3);
          hitAnyTarget = true;
        }
      }

      lastEndPoint = endPoint;
      this.spawnTracer(_v2, endPoint, this.mapId === 'sandbox' && spec.id === 'awm' ? 0xf97316 : 0xfef08a);
    }

    this.onlineBridge?.sendFire({
      weaponId: spec.id,
      sx: _v2.x,
      sy: _v2.y,
      sz: _v2.z,
      ex: lastEndPoint.x,
      ey: lastEndPoint.y,
      ez: lastEndPoint.z,
    });

    if (hitAnyTarget) {
      this.shotsHit++;
      if (bestHeadshot) this.headshots++;
    }
  }

  private damageBot(
    bot: BotActor,
    rawDamage: number,
    isHeadshot: boolean,
    fromPlayer: boolean,
    isExplosion = false,
    expX?: number,
    expZ?: number
  ) {
    if (!bot.alive) return;
    const armorRed = bot.isDowned ? 0 : isHeadshot ? bot.helmetLv * 0.14 : bot.vestLv * 0.16;
    const dmg = Math.max(4, Math.round(rawDamage * (1 - armorRed)));
    const isBattleRoyale =
      this.matchMode !== 'treinamento' && this.matchMode !== 'gladiadores' && !bot.isTrainingDummy;
    const hasOtherStandingEnemies =
      this.bots.some((b) => b.alive && !b.isAlly && b.id !== bot.id && !b.isDowned) ||
      Array.from(this.remotePlayers.values()).some((r) => r.alive && !r.isAlly);
    const canKnockDown =
      isBattleRoyale && !bot.isDowned && (bot.isAlly || hasOtherStandingEnemies);

    if (fromPlayer) {
      this.damageDealt += dmg;
      if (this.matchMode === 'treinamento') {
        this.trainingLastDamage = dmg;
        this.trainingTotalHits += 1;
        this.trainingDamageWindow.push({ t: this.matchDuration, dmg });
      }
      const killedOptimistic = bot.isDowned
        ? (bot.downedHp ?? 80) - dmg <= 0
        : !canKnockDown && bot.hp - dmg <= 0;
      const willDownOptimistic =
        !bot.isDowned && canKnockDown && bot.hp - dmg <= 0;
      this.hitMarkerState = {
        active: true,
        isHeadshot,
        isKill: killedOptimistic,
        key: this.hitMarkerState.key + 1,
        timer: 0.2,
      };
      gameAudio.playHitmarker(isHeadshot, killedOptimistic);
      if (isHeadshot) {
        gameAudio.playCapa();
        if (!killedOptimistic && !willDownOptimistic) {
          this.emitCapaBanner();
        }
      }
      const dToBot = Math.hypot(bot.x - this.playerX, bot.z - this.playerZ);
      if (!killedOptimistic && dToBot < 28 && (isHeadshot || Math.random() < 0.25)) {
        gameAudio.playBotVoiceReaction(
          isHeadshot ? 'headshot' : 'pain',
          dToBot,
          this.getSpatialAudioPan(bot.x, bot.z),
          bot.rig.characterId
        );
      }
    }

    // Tactical Bot Gloo Wall & Cover defense when shot (standing bots only)
    if (
      this.isBotAuthority() &&
      !bot.isDowned &&
      bot.hp - dmg > 0 &&
      !bot.isParachuting &&
      !bot.isTrainingDummy &&
      bot.glooCooldown <= 0
    ) {
      if (bot.hp - dmg < bot.maxHp * 0.8 || Math.random() < 0.65) {
        const threatYaw = fromPlayer
          ? Math.atan2(this.playerX - bot.x, this.playerZ - bot.z)
          : bot.yaw;
        const gx = bot.x + Math.sin(threatYaw) * 2.8;
        const gz = bot.z + Math.cos(threatYaw) * 2.8;
        const gy = this.getTerrainHeight(gx, gz);

        if (bot.glooCount > 0) {
          const glooId = `bot_gloo_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
          this.spawnGlooWallAt(glooId, gx, gy, gz, threatYaw);
          this.onlineBridge?.sendGlooDeploy({ id: glooId, x: gx, y: gy, z: gz, yaw: threatYaw });
          bot.glooCount--;
        }

        const retreatX = bot.x - Math.sin(threatYaw) * 3.4;
        const retreatZ = bot.z - Math.cos(threatYaw) * 3.4;
        const res = this.resolveCollisions(retreatX, retreatZ, 0.45, bot.y);
        bot.x = res.x;
        bot.z = res.z;
        bot.aiState = 'heal_cover';
        bot.healTimer = 2.4;
        bot.isCrouching = true;
        bot.glooCooldown = 4.0;
        bot.burstPauseTimer = Math.max(bot.burstPauseTimer, 1.6);
      }
    }

    // Online rooms resolve bot HP & kills authoritatively on the server when WebSocket is connected
    if (this.onlineBridge && fromPlayer) {
      const sent = this.onlineBridge.sendBotHit({
        botId: bot.id,
        botName: bot.name,
        damage: dmg,
        maxHp: bot.maxHp,
        isHeadshot,
        weaponName: this.getActiveWeaponSpec().name,
        x: bot.x,
        y: bot.y,
        z: bot.z,
      });
      if (sent) {
        if (bot.isDowned) {
          bot.downedHp = Math.max(1, (bot.downedHp ?? 80) - dmg);
        } else {
          bot.hp = Math.max(1, bot.hp - dmg);
        }
        return;
      }
    }

    if (this.onlineBridge && !fromPlayer && !this.isBotAuthority()) {
      return;
    }

    if (bot.isDowned) {
      bot.downedHp = (bot.downedHp ?? 80) - dmg;
      if (bot.downedHp > 0) return;
      bot.hp = 0;
    } else {
      bot.hp -= dmg;
      if (bot.hp > 0) return;
      // Headshot/capa can either knock down (deitado) OR instant-kill!
      const shouldKnockDown = canKnockDown && (!isHeadshot || Math.random() < 0.65);
      if (shouldKnockDown) {
        bot.hp = 1;
        bot.downedHp = 80;
        this.setBotDownedState(bot, true);
        const dBot = Math.hypot(bot.x - this.playerX, bot.z - this.playerZ);
        const panBot = this.getSpatialAudioPan(bot.x, bot.z);
        if (bot.isAlly) {
          gameAudio.playDownedSfx(this.teamSize !== 'solo', dBot, panBot, bot.rig.characterId);
        } else {
          gameAudio.playEnemyDownedSfx(dBot, panBot, bot.rig.characterId);
        }
        const wName = fromPlayer ? this.getActiveWeaponSpec().name : 'Derrubado';
        if (fromPlayer) {
          this.callbacks.onKillBanner?.({
            id: `down_${Date.now()}_${Math.random()}`,
            kind: 'down',
            title: 'DEITOU!',
            subtitle: isHeadshot
              ? `CAPA! · ${bot.name} · FINALIZE!`
              : `${bot.name} DE QUATRO · FINALIZE!`,
            streak: 0,
            isHeadshot,
          });
        }
        this.pushKillFeed({
          killer: fromPlayer ? this.localPlayerName : 'Combatente',
          victim: `${bot.name} (Deitado)`,
          weapon: wName,
          isHeadshot,
          isPlayerKiller: fromPlayer,
          isPlayerVictim: false,
        });
        return;
      }
    }

    bot.alive = false;
    bot.hp = 0;
    this.setBotDownedState(bot, false);
    this.startBotDeathAnim(bot, isHeadshot, isExplosion);
    if (this.matchMode === 'treinamento') {
      bot.respawnTimer = bot.isTrainingDummy ? 1.5 : 2.5;
    }
    const wName = fromPlayer ? this.getActiveWeaponSpec().name : 'Explosão';
    if (this.onlineBridge && !fromPlayer && this.isBotAuthority()) {
      this.onlineBridge.sendBotEnvDeath({
        botId: bot.id,
        botName: bot.name,
        killerName: 'Barril',
        weaponName: wName,
        isHeadshot: false,
        x: bot.x,
        y: bot.y,
        z: bot.z,
      });
      return;
    }
    if (fromPlayer) {
      this.kills++;
      this.registerPlayerKill(bot.name, wName, isHeadshot);
    }
    this.pushKillFeed({
      killer: fromPlayer ? this.localPlayerName : 'Combatente',
      victim: bot.name,
      weapon: wName,
      isHeadshot,
      isPlayerKiller: fromPlayer,
      isPlayerVictim: false,
    });

    if (this.world && isBattleRoyale) {
      this.spawnLootChest(bot.x, bot.y, bot.z, bot.name, 'kill', isHeadshot);
      const med = this.world.loots.find((l) => l.collected && l.category === 'medkit');
      if (med) {
        med.collected = false;
        med.x = bot.x;
        med.y = bot.y;
        med.z = bot.z;
        med.mesh.position.set(bot.x, bot.y, bot.z);
        med.mesh.visible = true;
      }
    }
    this.eliminateFinalDownedBotsIfNoStanding();
  }

  private damagePlayer(rawDamage: number, attackerName: string, isHeadshot = false, ignoreArmor = false) {
    if (this.mapId === 'sandbox') {
      this.hp = this.maxHp;
      this.isDowned = false;
      return;
    }
    if (this.hp <= 0 || this.phase === 'ended') return;
    if (this.matchMode === 'gladiadores' && (this.gladRoundCountdown > 0 || this.gladResetTimer > 0)) return;

    if (this.isDowned) {
      const bleedHit = Math.max(4, Math.round(rawDamage * 0.42));
      this.downedHp = Math.max(0, this.downedHp - bleedHit);
      this.damageFlash = 0.85;
      if (attackerName === 'Zona Segura') {
        gameAudio.playZoneTick();
      } else {
        gameAudio.playPlayerHit(false, false);
      }
      if (this.downedHp <= 0) {
        this.handleDownedBleedout(attackerName);
      }
      return;
    }

    const hadArmor = !ignoreArmor && (isHeadshot ? this.helmetLv > 0 : this.vestLv > 0);
    let dmg = rawDamage;
    if (!ignoreArmor) {
      if (isHeadshot && this.helmetLv > 0) {
        dmg *= 1 - this.helmetLv * 0.16;
        this.helmetDur = Math.max(0, this.helmetDur - rawDamage * 0.35);
        if (this.helmetDur <= 0) this.helmetLv = 0;
      } else if (!isHeadshot && this.vestLv > 0) {
        dmg *= 1 - this.vestLv * 0.18;
        this.vestDur = Math.max(0, this.vestDur - rawDamage * 0.35);
        if (this.vestDur <= 0) this.vestLv = 0;
      }
      if (this.playerRig) {
        updateGearVisuals(this.playerRig, this.vestLv, this.helmetLv, this.backpackLv);
      }
    }
    if (this.skillActive && this.lobbyCharacterId === 'wukong') {
      dmg *= 0.7;
    }

    this.hp = Math.max(0, this.hp - Math.round(dmg));
    this.damageFlash = 1.0;
    if (attackerName === 'Zona Segura') {
      gameAudio.playZoneTick();
    } else {
      gameAudio.playPlayerHit(isHeadshot, hadArmor);
    }

    if (this.hp <= 0) {
      if (this.matchMode === 'treinamento') {
        this.hp = 200;
        this.ep = 100;
        this.playerX = 0;
        this.playerY = 0;
        this.playerZ = -11;
        gameAudio.playHeal();
        return;
      }
      if (this.matchMode === 'gladiadores') {
        this.gladEnemyWins += 1;
        if (this.gladEnemyWins >= 3) {
          this.killerName = attackerName;
          this.pushKillFeed({
            killer: attackerName,
            victim: this.localPlayerName,
            weapon: 'Duelo',
            isHeadshot,
            isPlayerKiller: false,
            isPlayerVictim: true,
          });
          this.finishMatch(false);
        } else {
          this.hp = 1;
          this.gladRoundBanner = `ADVERSÁRIO VENCEU O ROUND ${this.gladRound}!`;
          this.gladRoundBannerTimer = 2.0;
          this.gladResetTimer = 2.0;
        }
        return;
      }

      // Battle Royale (Clássico / Blitz): DEITAR em vez de morrer direto!
      if (this.activeVehicle) {
        this.exitVehicle();
      }
      this.isDowned = true;
      this.hp = 1;
      this.downedHp = 100;
      this.downedMaxHp = 100;
      this.reviveProgress = 0;
      this.squadHelpRequested = false;
      this.squadHelpStatus = null;
      this.isVendingOpen = false;
      this.isAiming = false;
      this.isReloading = false;
      this.isHealing = false;
      this.isCrouching = false;
      this.isProne = false;
      this.mouseDownLeft = false;
      this.mouseDownRight = false;
      this.killerName = attackerName;
      gameAudio.playDownedSfx(this.teamSize !== 'solo');
      this.releasePointerLock();
      this.pushKillFeed({
        killer: attackerName,
        victim: `${this.localPlayerName} (Deitado)`,
        weapon: attackerName === 'Zona Segura' ? 'Gás' : 'Derrubado',
        isHeadshot,
        isPlayerKiller: false,
        isPlayerVictim: true,
      });
      this.publishHud();
    }
  }

  private updateBots(dt: number, elapsed: number) {
    const isMobile = this.settings.showTouchControls;
    const diffMult = this.difficulty === 'mestre' ? 1.15 : this.difficulty === 'veterano' ? 0.78 : 0.45;

    const planePosX = this.planeModel ? this.planeModel.group.position.x : 0;
    const planePosY = this.planeModel ? this.planeModel.group.position.y : 220;
    const planePosZ = this.planeModel ? this.planeModel.group.position.z : 0;
    const sinP = Math.sin(this.planeYaw);
    const cosP = Math.cos(this.planeYaw);

    // Non-host clients render bots smoothly from authoritative server/host snapshots
    if (!this.isBotAuthority()) {
      const smooth = 1 - Math.exp(-12 * dt);
      for (const bot of this.bots) {
        if (!bot.alive) {
          this.updateDeadBotAnim(bot, dt, elapsed);
          continue;
        }
        if (this.updateBotBlastAnim(bot, dt, elapsed)) {
          continue;
        }
        if (bot.inPlane) {
          if (this.phase === 'plane' && !this.planeExteriorView && bot.showInCabin) {
            bot.rig.root.visible = true;
            bot.rig.root.position.set(
              planePosX + bot.planeSeatX * cosP + bot.planeSeatZ * sinP,
              planePosY + (bot.cabinSeated ? 0.12 : 0),
              planePosZ - bot.planeSeatX * sinP + bot.planeSeatZ * cosP
            );
            bot.rig.root.rotation.y = this.planeYaw + bot.planeSeatYaw;
            animateCharacterRig(bot.rig, elapsed, 0, { crouching: bot.cabinSeated });
          } else {
            bot.rig.root.visible = false;
          }
          continue;
        }

        if (bot.muzzleTimer > 0) {
          bot.muzzleTimer -= dt;
          if (bot.muzzleTimer <= 0) bot.rig.muzzleFlash.visible = false;
        }
        bot.recoil = Math.max(0, bot.recoil - dt * 5);

        let approxSpeed = 0;
        if (bot.netTargetX !== undefined && bot.netTargetZ !== undefined) {
          const prevX = bot.x;
          const prevZ = bot.z;
          const jumpDist = Math.hypot(bot.netTargetX - bot.x, bot.netTargetZ - bot.z);
          if (jumpDist > 30) {
            bot.x = bot.netTargetX;
            bot.y = bot.netTargetY ?? bot.y;
            bot.z = bot.netTargetZ;
          } else {
            bot.x = THREE.MathUtils.lerp(bot.x, bot.netTargetX, smooth);
            bot.y = THREE.MathUtils.lerp(bot.y, bot.netTargetY ?? bot.y, smooth);
            bot.z = THREE.MathUtils.lerp(bot.z, bot.netTargetZ, smooth);
          }
          approxSpeed = Math.hypot(bot.x - prevX, bot.z - prevZ) / Math.max(0.005, dt);
        }
        if (bot.netTargetYaw !== undefined) {
          let yawDiff = bot.netTargetYaw - bot.yaw;
          while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
          while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
          bot.yaw += yawDiff * smooth;
        }

        const dPlayerSq = (bot.x - this.playerX) ** 2 + (bot.z - this.playerZ) ** 2;
        if (!bot.isParachuting && approxSpeed > 1.35 && dPlayerSq < 34 * 34) {
          bot.stepTimer = (bot.stepTimer ?? 0.2) - dt;
          if (bot.stepTimer <= 0) {
            const sprinting = approxSpeed > 5.4 && !bot.isCrouching;
            bot.stepTimer = bot.isCrouching ? 0.56 : sprinting ? 0.31 : 0.45;
            const dToPlayer = Math.sqrt(dPlayerSq);
            const pan = this.getSpatialAudioPan(bot.x, bot.z);
            gameAudio.playFootstep({
              surface: this.getFootstepSurface(bot.x, bot.y, bot.z),
              sprinting,
              crouching: bot.isCrouching,
              distance: dToPlayer,
              pan,
            });
            if (!bot.isAlly && !bot.isCrouching) {
              this.pushSoundIndicator(
                `step_${bot.id}`,
                'footstep',
                bot.x,
                bot.z,
                (1 - dToPlayer / 34) * (sprinting ? 1 : 0.78),
                0.7,
                false
              );
            }
          }
        }
        bot.rig.root.visible = !isMobile || dPlayerSq <= 14400;
        bot.rig.root.position.set(bot.x, bot.y, bot.z);
        bot.rig.root.rotation.y = bot.yaw;
        if (!isMobile || dPlayerSq <= 2500) {
          animateCharacterRig(bot.rig, elapsed, Math.min(8, approxSpeed), {
            parachuting: bot.isParachuting,
            aiming: !bot.isDowned && Boolean(bot.netIsAiming),
            crouching: bot.isCrouching,
            downed: Boolean(bot.isDowned),
            recoil: bot.recoil,
          });
        }
      }
      return;
    }

    for (let botIdx = 0; botIdx < this.bots.length; botIdx++) {
      const bot = this.bots[botIdx];
      if (!bot.alive) {
        this.updateDeadBotAnim(bot, dt, elapsed);
        if (this.matchMode === 'treinamento' && bot.respawnTimer !== undefined && bot.respawnTimer > 0) {
          bot.respawnTimer -= dt;
          if (bot.respawnTimer <= 0) {
            this.resetBotAnimState(bot);
            bot.alive = true;
            bot.hp = bot.maxHp;
            this.setBotDownedState(bot, false);
            bot.x = bot.spawnX ?? 0;
            bot.z = bot.spawnZ ?? 12;
            bot.y = 0;
            bot.rig.root.position.set(bot.x, bot.y, bot.z);
            bot.rig.root.visible = true;
            bot.rig.root.updateMatrixWorld(true);
            this.onlineBridge?.sendBotRespawn({
              botId: bot.id,
              hp: bot.maxHp,
              maxHp: bot.maxHp,
              x: bot.x,
              y: bot.y,
              z: bot.z,
            });
          }
        }
        continue;
      }
      if (this.updateBotBlastAnim(bot, dt, elapsed)) {
        continue;
      }

      if (bot.inPlane) {
        const shouldAllyFollowJump = bot.isAlly && this.phase !== 'plane';
        if (shouldAllyFollowJump || (this.planeCountdown <= 0 && this.planeProgress >= bot.planeJumpProgress)) {
          bot.inPlane = false;
          bot.isParachuting = true;
          bot.x = planePosX + (Math.random() - 0.5) * 3.5;
          bot.y = planePosY - 2.2;
          bot.z = planePosZ + (Math.random() - 0.5) * 3.5;
          if (bot.isAlly) {
            bot.targetLandingX = this.playerX + (Math.random() - 0.5) * 14;
            bot.targetLandingZ = this.playerZ + (Math.random() - 0.5) * 14;
          }
          bot.vy = -7.5;
          bot.rig.root.visible = true;
        } else {
          if (this.phase === 'plane' && !this.planeExteriorView && bot.showInCabin) {
            bot.rig.root.visible = true;
            bot.rig.root.position.set(
              planePosX + bot.planeSeatX * cosP + bot.planeSeatZ * sinP,
              planePosY + (bot.cabinSeated ? 0.12 : 0),
              planePosZ - bot.planeSeatX * sinP + bot.planeSeatZ * cosP
            );
            bot.rig.root.rotation.y = this.planeYaw + bot.planeSeatYaw;
            animateCharacterRig(bot.rig, elapsed, 0, { crouching: bot.cabinSeated });
          } else {
            bot.rig.root.visible = false;
          }
          continue;
        }
      }

      if (bot.isTrainingDummy) {
        const baseX = bot.spawnX ?? 0;
        const strafe = botIdx % 2 === 1 ? Math.sin(elapsed * 1.4 + botIdx) * 2.8 : 0;
        bot.x = baseX + strafe;
        bot.y = 0;
        bot.yaw = 0;
        bot.rig.root.visible = true;
        bot.rig.root.position.set(bot.x, 0, bot.z);
        bot.rig.root.rotation.y = 0;
        animateCharacterRig(bot.rig, elapsed, Math.abs(strafe) > 0.05 ? 2.5 : 0, { aiming: false });
        continue;
      }

      if (this.matchMode === 'gladiadores' && (this.gladRoundCountdown > 0 || this.gladResetTimer > 0)) {
        bot.rig.root.position.set(bot.x, bot.y, bot.z);
        bot.rig.root.rotation.y = bot.yaw;
        animateCharacterRig(bot.rig, elapsed, 0, { aiming: true });
        continue;
      }

      const dPlayerSq = (bot.x - this.playerX) ** 2 + (bot.z - this.playerZ) ** 2;
      const farBot = dPlayerSq > (isMobile ? 1600 : 3025);

      if (isMobile) {
        bot.rig.root.visible = dPlayerSq <= 14400;
        if (dPlayerSq > 4225 && (botIdx + this.frameCounter) % 3 !== 0) {
          continue;
        }
      }
      const bdt = isMobile && dPlayerSq > 4225 ? dt * 3 : dt;

      if (bot.isParachuting) {
        const dxTarget = (bot.isAlly ? this.playerX : bot.targetLandingX) - bot.x;
        const dzTarget = (bot.isAlly ? this.playerZ : bot.targetLandingZ) - bot.z;
        const distTarget = Math.hypot(dxTarget, dzTarget);
        if (distTarget > 2) {
          const glideSpeed = Math.min(28, distTarget * 0.45);
          bot.x += (dxTarget / distTarget) * glideSpeed * bdt;
          bot.z += (dzTarget / distTarget) * glideSpeed * bdt;
          bot.yaw = Math.atan2(dxTarget, dzTarget);
        }
        bot.y += bot.vy * bdt;
        const gy = this.getTerrainHeight(bot.x, bot.z, bot.y, farBot);
        if (bot.y <= gy) {
          bot.y = gy;
          bot.isParachuting = false;
        }
        bot.rig.root.visible = !isMobile || dPlayerSq <= 14400;
        bot.rig.root.position.set(bot.x, bot.y, bot.z);
        bot.rig.root.rotation.y = bot.yaw;
        if (!isMobile || dPlayerSq <= 2500) {
          animateCharacterRig(bot.rig, elapsed, 0, { parachuting: true });
        }
        continue;
      }

      const gyRaw = this.getTerrainHeight(bot.x, bot.z, bot.y, farBot);
      const botWaterLvl = this.getWaterLevel();
      const botSwimming = gyRaw < botWaterLvl - 0.55;
      const gy = botSwimming ? botWaterLvl - (bot.isDowned ? 1.12 : 1.02) : gyRaw;

      bot.jumpTimer = Math.max(0, bot.jumpTimer - bdt);
      if (bot.vy !== 0 || bot.y > gy) {
        bot.vy -= 22 * bdt;
        bot.y += bot.vy * bdt;
        if (bot.y <= gy) {
          bot.y = gy;
          bot.vy = 0;
        }
      } else {
        bot.y = gy;
      }

      if (bot.muzzleTimer > 0) {
        bot.muzzleTimer -= bdt;
        if (bot.muzzleTimer <= 0) bot.rig.muzzleFlash.visible = false;
      }
      bot.fireCooldown = Math.max(0, bot.fireCooldown - bdt);
      bot.glooCooldown = Math.max(0, bot.glooCooldown - bdt);
      bot.burstPauseTimer = Math.max(0, bot.burstPauseTimer - bdt);
      bot.recoil = Math.max(0, bot.recoil - bdt * 5);

      if (this.matchMode !== 'gladiadores' && this.matchMode !== 'treinamento') {
        const dZone = Math.hypot(bot.x - this.zoneCurrentX, bot.z - this.zoneCurrentZ);
        if (dZone > this.zoneCurrentR) {
          bot.hp -= 5 * bdt;
          if (bot.hp <= 0) {
            if (this.onlineBridge) {
              bot.hp = 0;
              bot.alive = false;
              this.startBotDeathAnim(bot, false, false);
              this.onlineBridge.sendBotEnvDeath({
                botId: bot.id,
                botName: bot.name,
                killerName: 'Zona Segura',
                weaponName: 'Gás',
                isHeadshot: false,
                x: bot.x,
                y: bot.y,
                z: bot.z,
              });
            } else {
              bot.alive = false;
              this.startBotDeathAnim(bot, false, false);
              this.pushKillFeed({
                killer: 'Zona Segura',
                victim: bot.name,
                weapon: 'Gás',
                isHeadshot: false,
                isPlayerKiller: false,
                isPlayerVictim: false,
              });
            }
            continue;
          }
        }
      }

      if (bot.isDowned) {
        bot.downedHp = (bot.downedHp ?? 80) - 4.2 * bdt;
        if (bot.downedHp <= 0) {
          if (this.onlineBridge) {
            bot.alive = false;
            bot.hp = 0;
            this.setBotDownedState(bot, false);
            this.startBotDeathAnim(bot, false, false);
            this.onlineBridge.sendBotEnvDeath({
              botId: bot.id,
              botName: bot.name,
              killerName: 'Sangramento',
              weaponName: 'Nocauteado',
              isHeadshot: false,
              x: bot.x,
              y: bot.y,
              z: bot.z,
            });
          } else {
            bot.alive = false;
            bot.hp = 0;
            this.setBotDownedState(bot, false);
            this.startBotDeathAnim(bot, false, false);
            this.pushKillFeed({
              killer: 'Sangramento',
              victim: bot.name,
              weapon: 'Nocauteado',
              isHeadshot: false,
              isPlayerKiller: false,
              isPlayerVictim: false,
            });
            this.eliminateFinalDownedBotsIfNoStanding();
          }
          continue;
        }

        const isBeingExecuted = this.finisherTimer > 0 && this.finisherTargetBotId === bot.id;
        let actualCrawlSpeed = 0;
        if (bot.isAlly && !isBeingExecuted) {
          const cdx = this.playerX - bot.x;
          const cdz = this.playerZ - bot.z;
          const cdist = Math.hypot(cdx, cdz);
          if (cdist > 2.4) {
            const crawlSpeed = 2.05;
            bot.yaw = Math.atan2(cdx, cdz);
            const cres = this.resolveCollisions(
              bot.x + (cdx / cdist) * crawlSpeed * bdt,
              bot.z + (cdz / cdist) * crawlSpeed * bdt,
              0.45,
              bot.y,
              farBot
            );
            bot.x = cres.x;
            bot.z = cres.z;
            actualCrawlSpeed = crawlSpeed;
          }
        }
        bot.netIsAiming = false;
        if (botSwimming && !isBeingExecuted && dPlayerSq < 1600 && Math.random() < 0.14) {
          this.spawnWaterBubble(
            bot.x + (Math.random() - 0.5) * 0.45,
            bot.y + 0.65,
            bot.z + (Math.random() - 0.5) * 0.45
          );
        }
        bot.rig.root.visible = !isMobile || dPlayerSq <= 14400;
        bot.rig.root.position.set(bot.x, bot.y, bot.z);
        bot.rig.root.rotation.y = bot.yaw;
        if (!isMobile || dPlayerSq <= 2304) {
          animateCharacterRig(bot.rig, elapsed, actualCrawlSpeed, {
            downed: true,
            swimming: botSwimming,
            inWater: botSwimming,
            aiming: false,
            crouching: false,
          });
        }
        continue;
      }

      if (bot.aiState === 'heal_cover') {
        bot.healTimer -= bdt;
        bot.isCrouching = true;
        bot.hp = Math.min(bot.maxHp, bot.hp + 25 * bdt);
        const distToPlayer = Math.hypot(this.playerX - bot.x, this.playerZ - bot.z);
        if (!bot.isAlly && distToPlayer < 8) {
          bot.aiState = 'combat';
          bot.isCrouching = false;
        } else if (bot.healTimer <= 0 || bot.hp >= bot.maxHp * 0.95) {
          bot.aiState = 'combat';
          bot.isCrouching = false;
        }
      }

      let targetDistSq = Infinity;
      let targetPosX = 0;
      let targetPosY = 0;
      let targetPosZ = 0;
      let targetIsPlayer = false;
      let targetRemoteUid: string | null = null;
      let targetBot: BotActor | null = null;

      // Enemy bots detect local player AND remote human players (never friendly-fire allies!)
      const playerDetectMax =
        this.matchMode === 'gladiadores'
          ? 70
          : this.matchMode === 'treinamento'
          ? 36
          : this.shotsFired > 0 || this.activeVehicle
          ? 120
          : 75;
      if (!bot.isAlly && this.phase === 'combat' && this.hp > 0) {
        if (!(this.matchMode === 'treinamento' && this.playerZ < -4)) {
          const dpSq = (this.playerX - bot.x) ** 2 + (this.playerZ - bot.z) ** 2;
          if (dpSq < playerDetectMax * playerDetectMax) {
            targetDistSq = dpSq;
            targetPosX = this.playerX;
            targetPosY =
              this.playerY +
              (this.isDowned || this.isProne ? 0.42 : this.isCrouching ? 0.95 : 1.3);
            targetPosZ = this.playerZ;
            targetIsPlayer = true;
          }
        }
      }

      if (!bot.isAlly && this.onlineBridge) {
        for (const rp of this.remotePlayers.values()) {
          if (!rp.alive || rp.phase !== 'combat' || rp.hp <= 0) continue;
          const drSq = (rp.x - bot.x) ** 2 + (rp.z - bot.z) ** 2;
          if (drSq < 80 * 80 && drSq < targetDistSq) {
            targetDistSq = drSq;
            targetPosX = rp.x;
            targetPosY =
              rp.y + (rp.downed || rp.prone ? 0.42 : rp.crouching ? 0.95 : 1.3);
            targetPosZ = rp.z;
            targetIsPlayer = false;
            targetRemoteUid = rp.uid;
            targetBot = null;
          }
        }
      }

      if (!isMobile || dPlayerSq <= 6400 || (this.frameCounter & 1) === (botIdx & 1)) {
        for (let oi = 0; oi < this.bots.length; oi++) {
          if (oi === botIdx) continue;
          const other = this.bots[oi];
          if (!other.alive || other.isParachuting || other.isTrainingDummy) continue;
          if (other.teamId === bot.teamId) continue; // Same squad/team
          const dxB = other.x - bot.x;
          const dzB = other.z - bot.z;
          const dbSq = dxB * dxB + dzB * dzB;
          if (dbSq < 3600 && dbSq < targetDistSq) {
            targetDistSq = dbSq;
            targetPosX = other.x;
            targetPosY = other.y + (other.isDowned ? 0.42 : other.isCrouching ? 0.95 : 1.3);
            targetPosZ = other.z;
            targetIsPlayer = false;
            targetRemoteUid = null;
            targetBot = other;
          }
        }
      }
      const targetDist = targetDistSq < Infinity ? Math.sqrt(targetDistSq) : Infinity;

      let moveSpeed = 5.2;
      let isAiming = false;

      if (targetDist < 75 && bot.aiState !== 'heal_cover') {
        isAiming = true;
        bot.yaw = Math.atan2(targetPosX - bot.x, targetPosZ - bot.z);

        if (!bot.hadTarget) {
          bot.hadTarget = true;
          bot.reactionTimer =
            this.difficulty === 'mestre' ? 0.35 : this.difficulty === 'veterano' ? 0.6 : 0.9;
        } else {
          bot.reactionTimer = Math.max(0, bot.reactionTimer - bdt);
        }

        bot.aiTimer -= bdt;
        if (bot.aiTimer <= 0) {
          bot.aiTimer = 0.7 + Math.random() * 1.1;
          bot.strafeDir = Math.random() > 0.5 ? 1 : -1;
        }

        const isShotgunOrSmg = bot.weaponId === 'm1887' || bot.weaponId === 'mp40';
        const isRifle = bot.weaponId === 'm4a1' || bot.weaponId === 'scar';

        if (isShotgunOrSmg && targetDist > 10) {
          bot.aiState = 'rush';
        } else if (isRifle && targetDist > 22) {
          bot.aiState = 'combat';
          bot.isCrouching = bot.fireCooldown < 0.25;
        } else {
          bot.isCrouching = false;
        }

        let fwdBias = 0;
        let strafeWeight = targetIsPlayer && this.isDowned ? 0.12 : 0.75;
        if (bot.aiState === 'rush') {
          fwdBias = targetIsPlayer && this.isDowned ? (targetDist > 4.5 ? 0.45 : 0) : 0.85;
          strafeWeight = targetIsPlayer && this.isDowned ? 0.12 : 0.45;
          moveSpeed = 6.2;
        } else {
          fwdBias =
            targetIsPlayer && this.isDowned
              ? targetDist > 6
                ? 0.35
                : 0
              : targetDist > 28
              ? 0.55
              : targetDist < 12
              ? -0.45
              : 0;
          moveSpeed = 4.6;
        }

        if (
          !(targetIsPlayer && this.isDowned) &&
          targetDist < 18 &&
          bot.vy === 0 &&
          bot.jumpTimer <= 0 &&
          Math.random() < 0.45
        ) {
          bot.vy = 6.8;
          bot.jumpTimer = 2.2 + Math.random() * 1.6;
          const dToPlayer = Math.hypot(bot.x - this.playerX, bot.z - this.playerZ);
          if (dToPlayer < 36) {
            const pan = this.getSpatialAudioPan(bot.x, bot.z);
            gameAudio.playJump(dToPlayer, pan);
            if (!bot.isAlly) {
              this.pushSoundIndicator(`step_${bot.id}`, 'footstep', bot.x, bot.z, 1 - dToPlayer / 36, 0.72, false);
            }
          }
        }

        const sx = (Math.sin(bot.yaw) * fwdBias + Math.cos(bot.yaw) * bot.strafeDir * strafeWeight) * moveSpeed;
        const sz = (Math.cos(bot.yaw) * fwdBias - Math.sin(bot.yaw) * bot.strafeDir * strafeWeight) * moveSpeed;
        const res = this.resolveCollisions(bot.x + sx * bdt, bot.z + sz * bdt, 0.45, bot.y, farBot);
        bot.x = res.x;
        bot.z = res.z;

        if (bot.burstPauseTimer <= 0 && bot.burstShotsLeft <= 0) {
          bot.burstShotsLeft = isShotgunOrSmg ? 2 : 2 + Math.floor(Math.random() * 4);
        }

        if (
          bot.reactionTimer <= 0 &&
          bot.burstPauseTimer <= 0 &&
          bot.burstShotsLeft > 0 &&
          bot.fireCooldown <= 0
        ) {
          const spec = WEAPONS[bot.weaponId];
          bot.fireCooldown = Math.max(0.18, (1 / spec.fireRate) * (2.6 - diffMult));
          bot.burstShotsLeft--;
          if (bot.burstShotsLeft <= 0) {
            bot.burstPauseTimer =
              (this.difficulty === 'mestre' ? 0.85 : this.difficulty === 'veterano' ? 1.25 : 1.75) +
              Math.random() * 0.6;
          }

          const skipLosCheck = isMobile && !targetIsPlayer && dPlayerSq > 6400;
          if (skipLosCheck || this.hasLineOfSight(bot.x, bot.y + 1.45, bot.z, targetPosX, targetPosY, targetPosZ)) {
            bot.rig.muzzleFlash.visible = true;
            bot.muzzleTimer = 0.06;
            bot.recoil = 0.5;
            const dToPlayer = Math.hypot(bot.x - this.playerX, bot.z - this.playerZ);
            if (dToPlayer < 95) {
              const pan = this.getSpatialAudioPan(bot.x, bot.z);
              gameAudio.playGunshot(bot.weaponId, dToPlayer, pan);
              this.minimapBlips.push({ x: bot.x, z: bot.z, type: 'bot_fire', age: 0 });
              this.pushSoundIndicator(
                `shot_${bot.id}`,
                'gunshot',
                bot.x,
                bot.z,
                1 - dToPlayer / 95,
                0.85,
                bot.isAlly
              );
            }

            const headAimBonus = bot.vy > 0 ? 0.35 : bot.isCrouching ? 0.2 : 0;
            _v1.set(bot.x, bot.y + 1.42, bot.z);
            _v2.set(
              targetPosX + (Math.random() - 0.5) * (1.8 - diffMult * 0.7),
              targetPosY + headAimBonus + (Math.random() - 0.5) * 0.5,
              targetPosZ + (Math.random() - 0.5) * (1.8 - diffMult * 0.7)
            );
            if (!isMobile || dPlayerSq <= 6400) {
              this.spawnTracer(_v1, _v2, bot.isAlly ? 0x34d399 : 0xfca5a5);
            }
            this.onlineBridge?.sendBotFire({
              botId: bot.id,
              weaponId: bot.weaponId,
              sx: _v1.x,
              sy: _v1.y,
              sz: _v1.z,
              ex: _v2.x,
              ey: _v2.y,
              ez: _v2.z,
            });

            const hitRoll = Math.random();
            const hitChance = (targetIsPlayer || targetRemoteUid ? 0.28 : 0.4) * diffMult;
            if (!bot.isAlly && (!targetIsPlayer || hitRoll >= hitChance)) {
              this.maybePlayBulletWhiz(_v1.x, _v1.y, _v1.z, _v2.x, _v2.y, _v2.z);
            }
            if (hitRoll < hitChance) {
              const isHeadshot =
                Math.random() < (0.15 + (bot.vy > 0 ? 0.25 : 0) + (bot.isCrouching ? 0.15 : 0)) * diffMult;
              if (targetIsPlayer) {
                const dmgBase = Math.round(spec.damage * (this.matchMode === 'treinamento' ? 0.24 : 0.42) * diffMult);
                const dmg = isHeadshot ? Math.round(dmgBase * 1.95) : dmgBase;
                this.damagePlayer(dmg, bot.name, isHeadshot);
              } else if (targetRemoteUid) {
                const dmgBase = Math.round(spec.damage * (this.matchMode === 'treinamento' ? 0.24 : 0.42) * diffMult);
                const dmg = isHeadshot ? Math.round(dmgBase * 1.95) : dmgBase;
                this.onlineBridge?.sendBotHitPlayer({
                  targetUid: targetRemoteUid,
                  damage: dmg,
                  botName: bot.name,
                  isHeadshot,
                });
              } else if (targetBot) {
                const dmgBase = Math.round(spec.damage * 0.8);
                const dmg = isHeadshot ? Math.round(dmgBase * 2.1) : dmgBase;
                const isBrBot =
                  this.matchMode !== 'treinamento' && this.matchMode !== 'gladiadores';
                if (targetBot.isDowned) {
                  targetBot.downedHp = (targetBot.downedHp ?? 80) - dmg;
                  if (targetBot.downedHp <= 0) {
                    targetBot.hp = 0;
                  }
                } else {
                  targetBot.hp -= dmg;
                }
                const otherStanding =
                  this.bots.some(
                    (b) => b.alive && !b.isAlly && b.id !== targetBot!.id && !b.isDowned
                  ) ||
                  Array.from(this.remotePlayers.values()).some((r) => r.alive && !r.isAlly);
                if (
                  !targetBot.isDowned &&
                  targetBot.hp <= 0 &&
                  isBrBot &&
                  (targetBot.isAlly || otherStanding)
                ) {
                  targetBot.hp = 1;
                  targetBot.downedHp = 80;
                  this.setBotDownedState(targetBot, true);
                  this.pushKillFeed({
                    killer: bot.name,
                    victim: `${targetBot.name} (Deitado)`,
                    weapon: spec.name,
                    isHeadshot,
                    isPlayerKiller: false,
                    isPlayerVictim: false,
                  });
                } else if (
                  (targetBot.isDowned ? (targetBot.downedHp ?? 0) <= 0 : targetBot.hp <= 0)
                ) {
                  targetBot.alive = false;
                  targetBot.hp = 0;
                  this.setBotDownedState(targetBot, false);
                  this.startBotDeathAnim(targetBot, isHeadshot, false);
                  bot.kills += 1;
                  if (this.matchMode === 'treinamento') {
                    targetBot.respawnTimer = 2.5;
                  }
                  if (this.onlineBridge) {
                    this.onlineBridge.sendBotEnvDeath({
                      botId: targetBot.id,
                      botName: targetBot.name,
                      killerName: bot.name,
                      weaponName: spec.name,
                      isHeadshot,
                      x: targetBot.x,
                      y: targetBot.y,
                      z: targetBot.z,
                    });
                  } else {
                    this.pushKillFeed({
                      killer: bot.name,
                      victim: targetBot.name,
                      weapon: spec.name,
                      isHeadshot,
                      isPlayerKiller: false,
                      isPlayerVictim: false,
                    });
                    if (this.world && this.matchMode !== 'treinamento' && this.matchMode !== 'gladiadores') {
                      this.spawnLootChest(targetBot.x, targetBot.y, targetBot.z, targetBot.name, 'kill', isHeadshot);
                    }
                    this.eliminateFinalDownedBotsIfNoStanding();
                  }
                }
              }
            }
          }
        }
      } else {
        bot.hadTarget = false;
        bot.isCrouching = false;
        bot.aiState = 'patrol';

        if (bot.isAlly && this.phase === 'combat') {
          const distFromPlayer = Math.hypot(this.playerX - bot.x, this.playerZ - bot.z);
          if (this.isDowned && (this.squadHelpRequested || distFromPlayer < 45)) {
            if (distFromPlayer > 2.2) {
              bot.targetX = this.playerX;
              bot.targetZ = this.playerZ;
              moveSpeed = 8.8;
            } else {
              moveSpeed = 0;
              bot.yaw = Math.atan2(this.playerX - bot.x, this.playerZ - bot.z);
            }
          } else if (distFromPlayer > 7.5) {
            const ang = (botIdx + 1) * 1.9;
            bot.targetX = this.playerX + Math.cos(ang) * 4.5;
            bot.targetZ = this.playerZ + Math.sin(ang) * 4.5;
          } else {
            moveSpeed = 0;
            bot.yaw = this.playerYaw;
          }
        } else {
          bot.aiTimer -= bdt;
          if (bot.aiTimer <= 0 || Math.hypot(bot.targetX - bot.x, bot.targetZ - bot.z) < 6) {
            bot.aiTimer = 3.5 + Math.random() * 4;
            if (this.matchMode === 'treinamento') {
              bot.targetX = -25 + Math.random() * 50;
              bot.targetZ = 4 + Math.random() * 28;
            } else if (this.matchMode === 'gladiadores') {
              bot.targetX = -16 + Math.random() * 32;
              bot.targetZ = -16 + Math.random() * 32;
            } else {
              const r = Math.random() * Math.max(15, this.zoneCurrentR * 0.7);
              const a = Math.random() * Math.PI * 2;
              bot.targetX = this.zoneCurrentX + Math.cos(a) * r;
              bot.targetZ = this.zoneCurrentZ + Math.sin(a) * r;
            }
          }
        }

        if (moveSpeed > 0) {
          const dx = bot.targetX - bot.x;
          const dz = bot.targetZ - bot.z;
          bot.yaw = Math.atan2(dx, dz);
          const sprintSpeed = bot.isAlly ? (this.isDowned ? 8.8 : 6.8) : 5.2;
          const res = this.resolveCollisions(
            bot.x + Math.sin(bot.yaw) * sprintSpeed * bdt,
            bot.z + Math.cos(bot.yaw) * sprintSpeed * bdt,
            0.45,
            bot.y,
            farBot
          );
          bot.x = res.x;
          bot.z = res.z;
          moveSpeed = sprintSpeed;
        }
      }

      if (moveSpeed > 1.35 && bot.vy === 0 && !bot.inPlane && !bot.isParachuting && dPlayerSq < 34 * 34) {
        bot.stepTimer = (bot.stepTimer ?? 0.25) - bdt;
        if (bot.stepTimer <= 0) {
          const sprinting = moveSpeed > 5.4 && !bot.isCrouching;
          bot.stepTimer = (bot.isCrouching ? 0.56 : sprinting ? 0.31 : 0.45) + Math.random() * 0.05;
          const dToPlayer = Math.sqrt(dPlayerSq);
          const pan = this.getSpatialAudioPan(bot.x, bot.z);
          gameAudio.playFootstep({
            surface: this.getFootstepSurface(bot.x, bot.y, bot.z),
            sprinting,
            crouching: bot.isCrouching,
            distance: dToPlayer,
            pan,
          });
          if (!bot.isAlly && !bot.isCrouching) {
            this.pushSoundIndicator(
              `step_${bot.id}`,
              'footstep',
              bot.x,
              bot.z,
              (1 - dToPlayer / 34) * (sprinting ? 1 : 0.78),
              0.7,
              false
            );
          }
        }
      }

      bot.netIsAiming = isAiming;
      bot.rig.root.position.set(bot.x, bot.y, bot.z);
      bot.rig.root.rotation.y = bot.yaw;
      if (!isMobile || dPlayerSq <= 2304) {
        animateCharacterRig(bot.rig, elapsed, moveSpeed, {
          aiming: isAiming,
          crouching: bot.isCrouching && !botSwimming,
          swimming: botSwimming,
          inWater: botSwimming,
          recoil: bot.recoil,
        });
      }
    }

    if (this.onlineBridge && this.bots.length > 0 && this.isBotAuthority()) {
      this.botSyncTimer += dt;
      if (this.botSyncTimer >= 0.095) {
        this.botSyncTimer = 0;
        this.onlineBridge.sendBotsSync(
          this.bots.map((b) => ({
            i: b.id,
            n: b.name,
            x: Math.round(b.x * 100) / 100,
            y: Math.round(b.y * 100) / 100,
            z: Math.round(b.z * 100) / 100,
            yw: Math.round(b.yaw * 100) / 100,
            hp: Math.max(0, Math.round(b.isDowned ? (b.downedHp ?? 80) : b.hp)),
            al: b.alive,
            c: b.isCrouching,
            p: b.isParachuting,
            ip: b.inPlane,
            a: Boolean(b.netIsAiming),
            d: Boolean(b.isDowned),
            w: b.weaponId,
          }))
        );
      }
    }
  }

  private hasLineOfSight(x1: number, y1: number, z1: number, x2: number, y2: number, z2: number): boolean {
    _rayOrigin.set(x1, y1, z1);
    _rayDir.set(x2 - x1, y2 - y1, z2 - z1);
    const dist = _rayDir.length();
    if (dist < 0.5) return true;
    _rayDir.divideScalar(dist);
    _raycaster.set(_rayOrigin, _rayDir);
    _raycaster.far = dist - 0.5;

    const blockers = this.blockersScratch;
    blockers.length = 0;
    this.glooWalls.forEach((g) => blockers.push(g.colliderMesh));
    if (this.world) {
      this.world.shootableMeshes.forEach((m) => blockers.push(m));
    }
    const hits = _raycaster.intersectObjects(blockers, false);
    return hits.length === 0;
  }

  private resolveCollisions(
    nx: number,
    nz: number,
    radius: number,
    currentY = this.playerY,
    skipWallMesh = false
  ): { x: number; z: number } {
    const islandBound =
      this.matchMode === 'gladiadores'
        ? 25
        : this.matchMode === 'treinamento'
        ? 38
        : this.mapId === 'laguna'
        ? LAGUNA_ISLAND_RADIUS - 4
        : this.mapId === 'metropole'
        ? METROPOLE_RADIUS - 4
        : this.mapId === 'ruina'
        ? RUINA_RADIUS - 4
        : this.mapId === 'sandbox'
        ? SANDBOX_RADIUS - 4
        : this.mapId === 'bermuda2'
        ? BERMUDA2_ISLAND_RADIUS - 4
        : ISLAND_RADIUS - 4;
    let x = THREE.MathUtils.clamp(nx, -islandBound, islandBound);
    let z = THREE.MathUtils.clamp(nz, -islandBound, islandBound);

    if (
      this.matchMode !== 'gladiadores' &&
      this.matchMode !== 'treinamento' &&
      this.mapId === 'bermuda2' &&
      !skipWallMesh
    ) {
      const wRes = resolveBermuda2WallCollisions(x, currentY, z, radius);
      x = wRes.x;
      z = wRes.z;
    }

    if (this.world) {
      for (const box of this.world.colliders) {
        // True 3D vertical bounds: walk cleanly OVER rubble/slabs and UNDER ceilings/upper floors!
        if (currentY >= box.maxY - 0.16) continue;
        if (box.minY !== undefined && currentY + 1.65 <= box.minY) continue;
        const cx = THREE.MathUtils.clamp(x, box.minX, box.maxX);
        const cz = THREE.MathUtils.clamp(z, box.minZ, box.maxZ);
        const dx = x - cx;
        const dz = z - cz;
        const dSq = dx * dx + dz * dz;
        if (dSq < radius * radius) {
          const d = Math.sqrt(dSq) || 0.001;
          const push = radius - d;
          x += (dx / d) * push;
          z += (dz / d) * push;
        }
      }
      for (const obs of this.world.treeObstacles) {
        const dx = x - obs.x;
        const dz = z - obs.z;
        const minDist = obs.radius + radius;
        const dSq = dx * dx + dz * dz;
        if (dSq < minDist * minDist) {
          const d = Math.sqrt(dSq) || 0.001;
          const push = minDist - d;
          x += (dx / d) * push;
          z += (dz / d) * push;
        }
      }
    }

    for (const gw of this.glooWalls) {
      const dx = x - gw.x;
      const dz = z - gw.z;
      const d = Math.hypot(dx, dz);
      if (d < 1.85) {
        const push = 1.85 - (d || 0.01);
        x += (dx / (d || 1)) * push;
        z += (dz / (d || 1)) * push;
      }
    }

    return { x, z };
  }

  private destroyGlooWall(gw: ActiveGlooWall, broadcast = true) {
    this.matchGroup.remove(gw.mesh);
    this.glooWalls = this.glooWalls.filter((g) => g.id !== gw.id);
    if (broadcast) {
      this.onlineBridge?.sendGlooDestroy(gw.id);
    }
  }

  private explodeBarrel(br: { id: string; x: number; y: number; z: number; exploded: boolean; mesh: THREE.Group }) {
    if (br.exploded) return;
    br.exploded = true;
    br.mesh.visible = false;
    this.onlineBridge?.sendBarrelExplode(br.id);
    this.triggerExplosion(br.x, br.y + 0.8, br.z, 9.5, 130, true);
  }

  private updateGrenades(dt: number) {
    for (let i = this.grenades.length - 1; i >= 0; i--) {
      const g = this.grenades[i];
      g.fuse -= dt;
      g.vy -= 18 * dt;
      g.x += g.vx * dt;
      g.y += g.vy * dt;
      g.z += g.vz * dt;
      const gy = this.getTerrainHeight(g.x, g.z) + 0.18;
      if (g.y < gy) {
        g.y = gy;
        g.vy = -g.vy * 0.42;
        g.vx *= 0.65;
        g.vz *= 0.65;
      }
      g.mesh.position.set(g.x, g.y, g.z);

      if (g.fuse <= 0) {
        this.matchGroup.remove(g.mesh);
        this.grenades.splice(i, 1);
        this.triggerExplosion(g.x, g.y + 0.4, g.z, 8.5, 150, g.ownerIsPlayer);
      }
    }
  }

  private getDestructionCallbacks() {
    return {
      onTremor: (intensity: number, duration = 1.8) => {
        this.tremorIntensity = Math.min(2.45, Math.max(this.tremorIntensity, intensity * 1.15));
        this.tremorTimer = Math.max(this.tremorTimer, duration * 1.15);
      },
      onCollapseAudio: (bx: number, _by: number, bz: number, intensity: number) => {
        const d = Math.hypot(bx - this.playerX, bz - this.playerZ);
        gameAudio.playBuildingCollapseRumble(intensity, d, this.getSpatialAudioPan(bx, bz));
      },
      onPartBreakAudio: (bx: number, _by: number, bz: number) => {
        const d = Math.hypot(bx - this.playerX, bz - this.playerZ);
        gameAudio.playPartBreak(d, this.getSpatialAudioPan(bx, bz));
      },
      onCrushArea: (bx: number, _by: number, bz: number, radius: number, dmg: number) => {
        for (const bot of this.bots) {
          if (!bot.alive) continue;
          const d = Math.hypot(bot.x - bx, bot.z - bz);
          if (d < radius) {
            const cDmg = Math.round(dmg * (1 - d / radius));
            this.damageBot(bot, cDmg, false, true, true, bx, bz);
            this.spawnDamageNumber(bot.x, bot.y + 1.8, bot.z, cDmg, false);
          }
        }
        const dp = Math.hypot(this.playerX - bx, this.playerZ - bz);
        if (dp < radius * 0.72 && this.phase === 'combat') {
          this.damagePlayer(Math.round(dmg * 0.45 * (1 - dp / (radius * 0.72))), 'Desmoronamento', false, false);
        }
      },
      onBanner: (text: string) => {
        this.collapseBanner = text;
        this.collapseBannerTimer = 3.2;
        this.publishHud();
      },
      onShockwave: (sx: number, sy: number, sz: number, radius: number) => {
        this.spawnShockwaveRing(sx, sy + 0.35, sz, radius);
        this.physicsVfx?.spawnExplosionBurst(sx, sy + 1.0, sz, Math.min(26, radius * 0.65));
      },
      onChargeFlash: (fx: number, fy: number, fz: number, radius: number) => {
        const flash = new THREE.Mesh(
          new THREE.SphereGeometry(Math.max(0.8, radius * 0.32), 10, 8),
          new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.95 })
        );
        flash.position.set(fx, fy, fz);
        this.matchGroup.add(flash);
        this.explosions.push({ mesh: flash, life: 0, maxLife: 0.22 });
      },
    };
  }

  private updateC4Charges(dt: number) {
    const dest = this.world?.destructibleSystem;
    const mt = this.world?.megaTower;
    for (let i = this.c4Charges.length - 1; i >= 0; i--) {
      const c = this.c4Charges[i];
      if (!c.stuck) {
        const prevX = c.x;
        const prevY = c.y;
        const prevZ = c.z;
        c.vy -= 18 * dt;
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        c.z += c.vz * dt;

        // 1. Stick onto ANY 100-story Mega Tower pillar, wall, closed door, shaft wall, or floor slab (swept!)
        const towerHit = mt?.findC4SurfaceHit(prevX, prevY, prevZ, c.x, c.y, c.z, 0.24);
        if (towerHit) {
          c.x = towerHit.x;
          c.y = towerHit.y;
          c.z = towerHit.z;
          c.stuck = true;
          c.stuckOnTower = true;
          c.stuckTowerPillarId = towerHit.pillarId;
          c.vx = 0;
          c.vy = 0;
          c.vz = 0;
          c.mesh.quaternion.setFromUnitVectors(
            new THREE.Vector3(0, 1, 0),
            new THREE.Vector3(towerHit.nx, towerHit.ny, towerHit.nz)
          );
          gameAudio.playC4Plant();
        } else {
          // 2. Swept check against destructible building pillars, walls, and slabs
          let hitPart = null;
          if (dest) {
            const steps = 4;
            for (let s = 1; s <= steps; s++) {
              const t = s / steps;
              const sx = prevX + (c.x - prevX) * t;
              const sy = prevY + (c.y - prevY) * t;
              const sz = prevZ + (c.z - prevZ) * t;
              hitPart = dest.findSurfaceHit(sx, sy, sz, 0.28);
              if (hitPart) {
                c.x = sx;
                c.y = sy;
                c.z = sz;
                break;
              }
            }
          }
          if (hitPart) {
            c.stuck = true;
            c.stuckPartId = hitPart.id;
            c.vx = 0;
            c.vy = 0;
            c.vz = 0;
            gameAudio.playC4Plant();
          } else {
            // 2B. Stick cleanly to Fortnite-style player builds (Madeira/Ferro/Aço)!
            const buildHit = this.buildSystem?.findC4SurfaceHit(prevX, prevY, prevZ, c.x, c.y, c.z, 0.24);
            if (buildHit) {
              c.x = buildHit.x;
              c.y = buildHit.y;
              c.z = buildHit.z;
              c.stuck = true;
              c.vx = 0;
              c.vy = 0;
              c.vz = 0;
              c.mesh.quaternion.setFromUnitVectors(
                new THREE.Vector3(0, 1, 0),
                new THREE.Vector3(buildHit.nx, buildHit.ny, buildHit.nz)
              );
              gameAudio.playC4Plant();
            } else {
              // 3. Stick cleanly onto ANY floor deck, stair ramp, rooftop, rubble, or terrain!
              const gy = this.getTerrainHeight(c.x, c.z, Math.max(prevY, c.y)) + 0.12;
              if (c.y <= gy && prevY >= gy - 0.85) {
                c.y = gy;
                c.stuck = true;
                c.vx = 0;
                c.vy = 0;
                c.vz = 0;
                c.mesh.quaternion.identity();
              }
            }
          }
        }
        c.mesh.position.set(c.x, c.y, c.z);
      } else if (c.stuckOnTower && mt && mt.collapseState !== 'standing') {
        // Release stuck C4 if the 100-story tower begins collapsing so it tumbles down!
        c.stuck = false;
        c.stuckOnTower = false;
        c.stuckTowerPillarId = undefined;
      } else if (c.stuckTowerPillarId && mt) {
        const hostPillar = mt.pillars.find((p) => p.id === c.stuckTowerPillarId);
        if (hostPillar && hostPillar.broken) {
          c.stuck = false;
          c.stuckTowerPillarId = undefined;
        }
      } else if (c.stuckPartId && dest) {
        const host = dest.parts.find((p) => p.id === c.stuckPartId);
        if (host && host.state === 'falling') {
          c.x = host.mesh.position.x;
          c.y = host.mesh.position.y;
          c.z = host.mesh.position.z;
          c.mesh.position.set(c.x, c.y, c.z);
        }
      }

      // Faster blinking red LED when detonator triggered!
      c.blinkPhase += dt * (c.detonateTimer >= 0 ? 32 : 6.5);
      const blinkOn = Math.sin(c.blinkPhase) > 0;
      c.ledMat.color.setHex(blinkOn ? 0xff2222 : 0x450a0a);

      if (c.detonateTimer >= 0) {
        c.detonateTimer -= dt;
        if (c.detonateTimer <= 0) {
          this.matchGroup.remove(c.mesh);
          this.c4Charges.splice(i, 1);
          // Rebalanced tactical C4 (NOT overpowered): takes multiple charges to topple a skyscraper!
          this.triggerExplosion(c.x, c.y + 0.25, c.z, 7.6, 118, true, true, true);
          this.publishHud();
        }
      }
    }
  }

  private updateDestructibleBuildings(dt: number) {
    const dest = this.world?.destructibleSystem;
    let ridingCollapse = false;
    let landedFromCollapse = false;
    if (dest) {
      const interactors: Array<{ x: number; y: number; z: number; vx: number; vy: number; vz: number; radius: number }> = [
        {
          x: this.playerX,
          y: this.playerY + 1.1,
          z: this.playerZ,
          vx: this.playerVelX,
          vy: this.playerVy,
          vz: this.playerVelZ,
          radius: 3.4,
        },
      ];
      if (this.world?.vehicles) {
        for (const veh of this.world.vehicles) {
          if (veh.hp > 0 && Math.abs(veh.speed) > 1.5) {
            interactors.push({
              x: veh.x,
              y: veh.y + 1.2,
              z: veh.z,
              vx: Math.sin(veh.yaw) * veh.speed,
              vy: 0,
              vz: Math.cos(veh.yaw) * veh.speed,
              radius: veh.kind === 'plane' ? 6.2 : 4.0,
            });
          }
        }
      }

      const dRes = dest.update(
        dt,
        (x, z) => this.getTerrainHeight(x, z, undefined, true),
        this.getDestructionCallbacks(),
        { x: this.playerX, y: this.playerY, z: this.playerZ },
        interactors
      );
      if (dRes.ridingCollapse || dRes.landedFromCollapse) {
        this.playerX += dRes.rideDeltaX;
        this.playerY += dRes.rideDeltaY;
        this.playerZ += dRes.rideDeltaZ;
        if (dRes.ridingCollapse) {
          ridingCollapse = true;
          this.playerVy = Math.max(0, this.playerVy);
          this.isGrounded = true;
        }
        if (dRes.landedFromCollapse) landedFromCollapse = true;
      }

      // Smoothly thicken warm-gray concrete dust fog when running near/inside dense collapse plumes & corridors
      if (this.scene.fog instanceof THREE.FogExp2 && this.phase === 'combat') {
        const rawDust = dest.sampleDustDensityAt(this.playerX, this.playerY + 1.5, this.playerZ);
        if (rawDust > 0.1 && Math.hypot(this.playerVelX, this.playerVelZ) > 1.8 && Math.random() < 0.62) {
          dest.spawnDustPlume(this.playerX, this.playerY + 0.6, this.playerZ, 2, 1.35, false);
        }
        if (rawDust > 0.01 && this.baseFogDensity === null) {
          this.baseFogDensity = this.scene.fog.density;
          this.baseFogColorHex = this.scene.fog.color.getHex();
        }
        const lerpRate = rawDust > this.dustHazeLevel ? 1 - Math.exp(-4.5 * dt) : 1 - Math.exp(-0.75 * dt);
        this.dustHazeLevel = THREE.MathUtils.lerp(this.dustHazeLevel, rawDust, lerpRate);
        if (this.baseFogDensity !== null && this.baseFogColorHex !== null) {
          if (this.dustHazeLevel > 0.008) {
            this.scene.fog.density = THREE.MathUtils.lerp(this.baseFogDensity, 0.056, this.dustHazeLevel);
            this.tmpBaseFogColor.setHex(this.baseFogColorHex);
            this.scene.fog.color.lerpColors(this.tmpBaseFogColor, this.dustFogColor, this.dustHazeLevel * 0.96);
          } else {
            this.scene.fog.density = this.baseFogDensity;
            this.scene.fog.color.setHex(this.baseFogColorHex);
            this.baseFogDensity = null;
            this.baseFogColorHex = null;
          }
        }
      }
    }
    const mt = this.world?.megaTower;
    if (mt) {
      const destCb = this.getDestructionCallbacks();
      const res = mt.update(dt, this.playerX, this.playerY, this.playerZ, {
        ...destCb,
        onSpawnMinicubes: (mx, my, mz, count, color, power) =>
          this.world?.destructibleSystem?.spawnDebrisBurst(mx, my, mz, count, color, power),
        onSpawnDust: (mx, my, mz, count, scale, outward) =>
          this.world?.destructibleSystem?.spawnDustPlume(mx, my, mz, count, scale, outward),
        onSpawnFire: (mx, my, mz, w, d) =>
          this.world?.destructibleSystem?.spawnFireBurst(mx, my, mz, w, d),
        onSpawnGroundSurge: (mx, my, mz, r, cnt) =>
          this.world?.destructibleSystem?.spawnGroundSurge(mx, my, mz, r, cnt),
      });
      if (
        res.ridingCollapse ||
        res.landedFromCollapse ||
        Math.abs(res.playerRideDeltaY) > 0.0001 ||
        Math.abs(res.playerRideDeltaX) > 0.0001 ||
        Math.abs(res.playerRideDeltaZ) > 0.0001
      ) {
        this.playerX += res.playerRideDeltaX;
        this.playerY += res.playerRideDeltaY;
        this.playerZ += res.playerRideDeltaZ;
        this.playerVy = Math.max(0, this.playerVy);
        this.isGrounded = true;
        if (res.ridingCollapse) ridingCollapse = true;
        if (res.landedFromCollapse) landedFromCollapse = true;
      }
      if (res.arrivedFloor !== null) {
        gameAudio.playPickup();
        this.collapseBanner = `CHEGOU AO ${res.arrivedFloor}º ANDAR (${(res.arrivedFloor - 1) * 4}m)!`;
        this.collapseBannerTimer = 2.4;
      }

      // Track live prompts for HUD
      const nearDoor = mt.findNearbyDoor(this.playerX, this.playerY, this.playerZ);
      this.lastNearbyDoorLabel = nearDoor
        ? `${nearDoor.isOpen ? 'FECHAR' : 'ABRIR'} ${nearDoor.label} [F]`
        : null;
      if (mt.isPlayerInsideCab(this.playerX, this.playerY, this.playerZ)) {
        const st = mt.getElevatorState();
        this.lastNearbyElevatorLabel = `SELETOR DE ANDARES (${st.currentFloor}/100) [F]`;
      } else if (mt.isPlayerNearElevatorCall(this.playerX, this.playerY, this.playerZ)) {
        const playerFloor = Math.max(1, Math.min(mt.floors, Math.round((this.playerY - mt.baseY) / mt.floorHeight) + 1));
        const st = mt.getElevatorState();
        this.lastNearbyElevatorLabel =
          st.currentFloor === playerFloor
            ? `ENTRAR / ANDARES (${st.currentFloor}/100) [F]`
            : `CHAMAR ELEVADOR (${st.currentFloor}→${playerFloor}) [F]`;
      } else {
        this.lastNearbyElevatorLabel = null;
      }
    } else {
      this.lastNearbyDoorLabel = null;
      this.lastNearbyElevatorLabel = null;
    }

    this.isRidingCollapse = ridingCollapse;
    if (ridingCollapse) {
      this.camShakeAmount = Math.max(this.camShakeAmount, 0.28);
    }
    if (landedFromCollapse) {
      this.camShakeAmount = Math.min(1.15, this.camShakeAmount + 0.92);
      this.tremorIntensity = Math.max(this.tremorIntensity, 1.5);
      this.tremorTimer = Math.max(this.tremorTimer, 1.6);
      gameAudio.playLand('concrete');
    }

    // Update Fortnite-style build preview & collapse physics
    if (this.buildSystem) {
      if (this.buildModeActive && this.phase === 'combat' && !this.activeVehicle) {
        const placement = this.buildSystem.computePlacement(
          this.playerX,
          this.playerY,
          this.playerZ,
          this.camYaw,
          this.camPitch,
          this.buildPiece
        );
        const canAfford = this.mapId === 'sandbox' || this.buildMats[this.buildMaterial] >= BUILD_COST;
        const valid = canAfford && this.buildSystem.canPlaceAt(placement.key);
        this.buildSystem.updatePreview(
          true,
          this.buildPiece,
          placement.x,
          placement.y,
          placement.z,
          placement.yaw,
          valid
        );
      } else {
        this.buildSystem.updatePreview(false, this.buildPiece, 0, 0, 0, 0, false);
      }
      this.buildSystem.update(dt, (x, z) => this.getTerrainHeight(x, z, undefined, true));
    }
  }

  private spawnShockwaveRing(x: number, y: number, z: number, maxRadius: number) {
    const geo = new THREE.RingGeometry(0.8, 2.0, 32);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xfde68a,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(geo, mat);
    ring.position.set(x, y, z);
    this.matchGroup.add(ring);
    this.shockwaveRings.push({
      mesh: ring,
      life: 0,
      maxLife: 0.85,
      maxScale: Math.max(4, maxRadius * 0.55),
    });
  }

  private explodePlane(v: VehicleEntity, ejectPlayer: boolean) {
    if (v.hp <= 0 && !v.group.visible) return;
    v.hp = 0;
    v.speed = 0;
    v.group.visible = false;
    for (let i = 0; i < 4; i++) v.seats[i] = null;
    v.driverId = null;

    if (ejectPlayer && this.activeVehicle === v) {
      const groundAt = this.getTerrainHeight(v.x, v.z);
      this.playerX = v.x + Math.cos(v.yaw) * 4.5;
      this.playerZ = v.z - Math.sin(v.yaw) * 4.5;
      this.playerY = Math.max(groundAt + 12, v.y + 8);
      this.playerVy = 11.5;
      this.isGrounded = false;
      this.activeVehicle = null;
      this.activeVehicleSeatIndex = null;
      this.phase = 'parachute';
      if (this.playerRig) {
        this.playerRig.root.visible = true;
        this.playerRig.root.rotation.x = 0;
      }
      gameAudio.playParachuteDeploy();
    }

    this.triggerRealisticImplosion(v.x, v.y + 1.4, v.z, 46, 850);
    this.collapseBanner = 'JATO DESTRUÍDO! IMPACTO CATASTRÓFICO!';
    this.collapseBannerTimer = 2.8;
    this.publishHud();
  }

  private triggerRealisticImplosion(x: number, y: number, z: number, radius = 42, damage = 600) {
    const distToPlayer = Math.hypot(x - this.playerX, z - this.playerZ);
    const pan = this.getSpatialAudioPan(x, z);
    this.camShakeAmount = Math.min(2.2, this.camShakeAmount + 1.55);
    this.tremorIntensity = Math.min(1.8, Math.max(this.tremorIntensity, 1.35));
    this.tremorTimer = Math.max(this.tremorTimer, 1.8);
    gameAudio.playExplosion(distToPlayer, pan);
    gameAudio.playBuildingCollapseRumble(1.0, distToPlayer, pan);

    // Multi-layered fireball + blinding core + expanding ground shockwave ring
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(2.2, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.96 })
    );
    core.position.set(x, y, z);
    this.matchGroup.add(core);
    this.explosions.push({ mesh: core, life: 0, maxLife: 0.55 });

    const fireball = new THREE.Mesh(
      new THREE.SphereGeometry(3.4, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.88 })
    );
    fireball.position.set(x, y + 1.2, z);
    this.matchGroup.add(fireball);
    this.explosions.push({ mesh: fireball, life: 0, maxLife: 0.92 });

    this.spawnShockwaveRing(x, Math.max(0.35, y * 0.15 + 0.35), z, radius);
    this.physicsVfx?.spawnExplosionBurst(x, y, z, radius);

    // Heavy billowing smoke plume
    for (let i = 0; i < 14; i++) {
      const puff = new THREE.Mesh(
        new THREE.DodecahedronGeometry(2.0 + Math.random() * 2.4, 0),
        new THREE.MeshBasicMaterial({
          color: i % 3 === 0 ? 0xf97316 : i % 2 === 0 ? 0x334155 : 0x57534e,
          transparent: true,
          opacity: 0.82,
        })
      );
      puff.position.set(
        x + (Math.random() - 0.5) * 10,
        y + Math.random() * 6,
        z + (Math.random() - 0.5) * 10
      );
      this.matchGroup.add(puff);
      this.smokeParticles.push({
        mesh: puff,
        vx: (Math.random() - 0.5) * 9,
        vy: 6 + Math.random() * 11,
        vz: (Math.random() - 0.5) * 9,
        life: 0,
        maxLife: 1.9 + Math.random() * 1.4,
      });
    }

    const destCb = this.getDestructionCallbacks();
    if (this.world?.destructibleSystem) {
      const groundAt = this.getTerrainHeight(x, z);
      this.world.destructibleSystem.spawnDustPlume(x, y + 1.5, z, 36, 3.25, true);
      this.world.destructibleSystem.spawnGroundSurge(x, groundAt, z, Math.max(36, radius * 1.25), 68);
      this.world.destructibleSystem.applyExplosion(x, y, z, radius, damage, true, destCb);
      const hitB = this.world.destructibleSystem.findBuildingAtPoint(x, y, z, 8);
      if (hitB && !hitB.collapsed) {
        const hitFloor = Math.max(
          0,
          Math.min(hitB.floors - 1, Math.floor((y - hitB.baseY) / hitB.floorHeight))
        );
        if (hitB.floors >= 5 || hitFloor >= 2) {
          this.world.destructibleSystem.igniteBuilding(hitB, hitFloor, destCb);
        } else {
          this.world.destructibleSystem.triggerControlledImplosion(hitB, destCb);
        }
      }
    }
    if (this.world?.megaTower) {
      this.world.megaTower.applyExplosion(x, y, z, radius, damage, true, {
        ...destCb,
        onSpawnMinicubes: (mx, my, mz, count, color, power) =>
          this.world?.destructibleSystem?.spawnDebrisBurst(mx, my, mz, count, color, power),
        onSpawnDust: (mx, my, mz, count, scale, outward) =>
          this.world?.destructibleSystem?.spawnDustPlume(mx, my, mz, count, scale, outward),
        onSpawnFire: (mx, my, mz, w, d) =>
          this.world?.destructibleSystem?.spawnFireBurst(mx, my, mz, w, d),
        onSpawnGroundSurge: (mx, my, mz, r, cnt) =>
          this.world?.destructibleSystem?.spawnGroundSurge(mx, my, mz, r, cnt),
      });
    }
    if (this.buildSystem) {
      this.buildSystem.applyExplosion(x, y, z, radius, damage, true, this.getBuildCallbacks());
      this.onlineBridge?.sendBuildExplosion({ x, y, z, radius, maxDmg: damage, isC4: true });
    }

    // Chain-detonate nearby explosive barrels & vehicles
    if (this.world) {
      for (const br of this.world.barrels) {
        if (!br.exploded && Math.hypot(br.x - x, br.z - z) < radius * 0.65) {
          this.explodeBarrel(br);
        }
      }
      for (const veh of this.world.vehicles) {
        if (veh.hp <= 0 || veh === this.activeVehicle) continue;
        if (Math.hypot(veh.x - x, veh.z - z) < radius * 0.45 && Math.abs(veh.y - y) < 12) {
          veh.hp = 0;
          veh.group.visible = false;
          this.physicsVfx?.spawnExplosionBurst(veh.x, veh.y + 1.0, veh.z, 16);
        }
      }
    }
  }

  private updateSandboxAiJets(dt: number) {
    if (!this.sandboxAiJets.length) return;
    for (let i = this.sandboxAiJets.length - 1; i >= 0; i--) {
      const aj = this.sandboxAiJets[i];
      aj.life -= dt;
      aj.x += aj.vx * dt;
      aj.y += aj.vy * dt;
      aj.z += aj.vz * dt;
      aj.group.position.set(aj.x, aj.y, aj.z);
      aj.propellers.forEach((p) => {
        p.rotation.z += dt * 45;
      });
      aj.exhaustFlames.forEach((f, idx) => {
        f.visible = true;
        f.scale.set(1, 1.55 + Math.sin(performance.now() * 0.04 + idx) * 0.35, 1);
      });

      aj.smokeTimer -= dt;
      if (aj.smokeTimer <= 0) {
        aj.smokeTimer = 0.05;
        const puff = new THREE.Mesh(
          new THREE.DodecahedronGeometry(0.95, 0),
          new THREE.MeshBasicMaterial({ color: 0xf1f5f9, transparent: true, opacity: 0.55 })
        );
        puff.position.set(aj.x, aj.y, aj.z);
        this.matchGroup.add(puff);
        this.smokeParticles.push({
          mesh: puff,
          vx: (Math.random() - 0.5) * 2,
          vy: 1.5,
          vz: (Math.random() - 0.5) * 2,
          life: 0,
          maxLife: 1.2,
        });
      }

      const dist = Math.hypot(aj.x - aj.targetX, aj.y - aj.targetY, aj.z - aj.targetZ);
      const hitGround = aj.y <= this.getTerrainHeight(aj.x, aj.z) + 1.2;
      if (dist < 8.5 || hitGround || aj.life <= 0) {
        this.matchGroup.remove(aj.group);
        this.sandboxAiJets.splice(i, 1);
        this.triggerRealisticImplosion(aj.x, aj.y, aj.z, 50, 950);
      }
    }
  }

  public spawnSandboxPlane() {
    if (this.mapId !== 'sandbox' || !this.world) return;
    const dist = 16;
    const sx = this.playerX + Math.sin(this.camYaw) * dist;
    const sz = this.playerZ + Math.cos(this.camYaw) * dist;
    const sy = this.getTerrainHeight(sx, sz);
    const palette: Array<[number, number]> = [
      [0x475569, 0xf59e0b],
      [0x991b1b, 0xfacc15],
      [0x1e3a8a, 0x38bdf8],
      [0x065f46, 0x4ade80],
    ];
    const [body, accent] = palette[this.world.vehicles.length % palette.length];
    const jet = createJetPlaneModel(body, accent);
    const yaw = this.camYaw + Math.PI * 0.5;
    jet.group.position.set(sx, sy, sz);
    jet.group.rotation.y = yaw;
    this.world.group.add(jet.group);
    const uidTag = (this.onlineBridge?.myUid || 'loc').replace(/[^a-zA-Z0-9]/g, '').slice(0, 6) || 'loc';
    const planeId = `sandbox_plane_${uidTag}_${Date.now()}_${Math.floor(Math.random() * 999)}`;
    this.world.vehicles.push({
      id: planeId,
      kind: 'plane',
      x: sx,
      y: sy,
      z: sz,
      yaw,
      speed: 0,
      hp: 600,
      maxHp: 600,
      driverId: null,
      seats: [null, null, null, null],
      group: jet.group,
      wheels: jet.wheels,
      propellers: jet.propellers,
      exhaustFlames: jet.exhaustFlames,
    });
    this.onlineBridge?.sendSandboxVehicleSpawn({
      id: planeId,
      kind: 'plane',
      x: sx,
      y: sy,
      z: sz,
      yaw,
      hp: 600,
      maxHp: 600,
    });
    this.physicsVfx?.spawnDustPuff(sx, sy + 0.5, sz, 0xcbd5e1, 2.2);
    gameAudio.playPickup();
    this.collapseBanner = 'JATO DE COMBATE ENTREGUE! [F] PARA PILOTAR!';
    this.collapseBannerTimer = 2.4;
    this.publishHud();
  }

  public launchSandboxAirstrike() {
    if (this.mapId !== 'sandbox' || !this.world) return;
    const dirX = Math.sin(this.camYaw);
    const dirZ = Math.cos(this.camYaw);

    let tx = this.playerX + dirX * 65;
    let tz = this.playerZ + dirZ * 65;
    let ty = this.getTerrainHeight(tx, tz) + 12;

    const targetBldg = this.world.destructibleSystem?.findStandingBuildingNear(
      this.playerX,
      this.playerZ,
      dirX,
      dirZ,
      240
    );
    if (targetBldg) {
      tx = targetBldg.x;
      tz = targetBldg.z;
      ty = targetBldg.baseY + Math.min(24, targetBldg.floors * targetBldg.floorHeight * 0.35);
    } else if (this.world.megaTower && this.world.megaTower.collapseState === 'standing') {
      const mt = this.world.megaTower;
      const dx = mt.x - this.playerX;
      const dz = mt.z - this.playerZ;
      const d = Math.hypot(dx, dz) || 1;
      if ((dx * dirX + dz * dirZ) / d > 0.65 && d < 280) {
        tx = mt.x;
        tz = mt.z;
        ty = mt.baseY + 26;
      }
    }

    const approachAngle = this.camYaw + Math.PI * 0.35;
    const sx = tx - Math.sin(approachAngle) * 145;
    const sz = tz - Math.cos(approachAngle) * 145;
    const sy = ty + 78;

    const dx = tx - sx;
    const dy = ty - sy;
    const dz = tz - sz;
    const dist = Math.hypot(dx, dy, dz) || 1;
    const speed = 105;

    const jet = createJetPlaneModel(0x991b1b, 0xfacc15);
    jet.group.position.set(sx, sy, sz);
    jet.group.lookAt(tx, ty, tz);
    this.matchGroup.add(jet.group);
    this.sandboxAiJets.push({
      group: jet.group,
      propellers: jet.propellers,
      exhaustFlames: jet.exhaustFlames,
      x: sx,
      y: sy,
      z: sz,
      vx: (dx / dist) * speed,
      vy: (dy / dist) * speed,
      vz: (dz / dist) * speed,
      targetX: tx,
      targetY: ty,
      targetZ: tz,
      smokeTimer: 0,
      life: 4.5,
    });
    gameAudio.playJetpackThrust();
    this.collapseBanner = targetBldg
      ? `ATAQUE AÉREO A CAMINHO: ${targetBldg.name.toUpperCase()}!`
      : 'ATAQUE AÉREO DE JATO A CAMINHO!';
    this.collapseBannerTimer = 2.6;
    this.publishHud();
  }

  public triggerSandboxImplosion() {
    if (this.mapId !== 'sandbox' || !this.world) return;
    const dirX = Math.sin(this.camYaw);
    const dirZ = Math.cos(this.camYaw);

    const targetBldg = this.world.destructibleSystem?.findStandingBuildingNear(
      this.playerX,
      this.playerZ,
      dirX,
      dirZ,
      240
    );
    if (targetBldg && this.world.destructibleSystem) {
      this.world.destructibleSystem.triggerControlledImplosion(targetBldg, this.getDestructionCallbacks());
      this.publishHud();
      return;
    }
    const tx = this.playerX + dirX * 45;
    const tz = this.playerZ + dirZ * 45;
    const ty = this.getTerrainHeight(tx, tz) + 2;
    this.triggerRealisticImplosion(tx, ty, tz, 48, 800);
    this.publishHud();
  }

  public spawnSandboxBuilding(
    preset: 'tower12' | 'skyscraper24' | 'apartment' | 'warehouse' | 'bunker' | 'watchtower'
  ) {
    if (this.mapId !== 'sandbox' || !this.world?.destructibleSystem) return;
    const cfgMap = {
      tower12: { name: 'Torre 12F', w: 16, d: 14, floors: 12, fh: 4.0, style: 'tower' as const, color: 0xe2e8f0, accent: 0x0ea5e9 },
      skyscraper24: { name: 'Arranha-Céu 24F', w: 20, d: 18, floors: 24, fh: 4.1, style: 'tower' as const, color: 0xf8fafc, accent: 0xef4444 },
      apartment: { name: 'Residencial', w: 16, d: 14, floors: 7, fh: 3.9, style: 'apartment' as const, color: 0xfed7aa, accent: 0xea580c },
      warehouse: { name: 'Galpão', w: 20, d: 15, floors: 3, fh: 4.6, style: 'warehouse' as const, color: 0xc2410c, accent: 0xfacc15 },
      bunker: { name: 'Bunker', w: 15, d: 12, floors: 3, fh: 3.9, style: 'bunker' as const, color: 0x64748b, accent: 0xeab308 },
      watchtower: { name: 'Torre Vigia', w: 10, d: 10, floors: 9, fh: 4.0, style: 'watchtower' as const, color: 0x475569, accent: 0xef4444 },
    };
    const cfg = cfgMap[preset];
    const dist = Math.max(cfg.w, cfg.d) + 14;
    const bx = this.playerX + Math.sin(this.camYaw) * dist;
    const bz = this.playerZ + Math.cos(this.camYaw) * dist;
    const by = sandboxGroundHeightAt(bx, bz);

    const uidTag = (this.onlineBridge?.myUid || 'loc').replace(/[^a-zA-Z0-9]/g, '').slice(0, 6) || 'loc';
    const bldgId = `sb_dyn_${uidTag}_${Date.now()}_${Math.floor(Math.random() * 999)}`;
    this.world.destructibleSystem.addBuilding({
      id: bldgId,
      name: cfg.name,
      x: bx,
      z: bz,
      baseY: by,
      width: cfg.w,
      depth: cfg.d,
      floors: cfg.floors,
      floorHeight: cfg.fh,
      style: cfg.style,
      wallColor: cfg.color,
      accentColor: cfg.accent,
      snowy: false,
    });
    this.onlineBridge?.sendSandboxBuildingSpawn({
      id: bldgId,
      name: cfg.name,
      x: bx,
      z: bz,
      baseY: by,
      width: cfg.w,
      depth: cfg.d,
      floors: cfg.floors,
      floorHeight: cfg.fh,
      style: cfg.style,
      wallColor: cfg.color,
      accentColor: cfg.accent,
    });
    this.physicsVfx?.spawnDustPuff(bx, by + 1.0, bz, 0xe2e8f0, 3.2);
    gameAudio.playLand('concrete');
    this.collapseBanner = `${cfg.name.toUpperCase()} CONSTRUÍDO!`;
    this.collapseBannerTimer = 2.4;
    this.publishHud();
  }

  public spawnSandboxProp(prop: 'barrels' | 'supercar' | 'r34' | 'supra' | 'rx7' | 'hyper' | 'motorcycle' | 'ramp') {
    if (this.mapId !== 'sandbox' || !this.world) return;
    const sx = this.playerX + Math.sin(this.camYaw) * (prop === 'ramp' ? 14 : 9);
    const sz = this.playerZ + Math.cos(this.camYaw) * (prop === 'ramp' ? 14 : 9);
    const sy = this.getTerrainHeight(sx, sz);
    const uidTag = (this.onlineBridge?.myUid || 'loc').replace(/[^a-zA-Z0-9]/g, '').slice(0, 6) || 'loc';
    const stamp = `${Date.now().toString(36)}_${Math.floor(Math.random() * 999)}`;

    if (prop === 'barrels') {
      const offsets: Array<[number, number]> = [
        [0, 0],
        [-1.3, 0.9],
        [1.3, 0.9],
        [-0.8, -1.1],
        [0.8, -1.1],
      ];
      const syncedBarrels: SyncedSandboxBarrelItem[] = [];
      offsets.forEach(([ox, oz], idx) => {
        const bx = sx + ox;
        const bz = sz + oz;
        const by = this.getTerrainHeight(bx, bz);
        const bid = `sb_barrel_${uidTag}_${stamp}_${idx}`;
        const mesh = createBarrelModel();
        mesh.position.set(bx, by, bz);
        this.world!.group.add(mesh);
        this.world!.barrels.push({
          id: bid,
          x: bx,
          y: by,
          z: bz,
          hp: 35,
          exploded: false,
          mesh,
        });
        syncedBarrels.push({ id: bid, x: bx, y: by, z: bz });
      });
      this.onlineBridge?.sendSandboxBarrelsSpawn(syncedBarrels);
      this.collapseBanner = '5 BARRIS EXPLOSIVOS ADICIONADOS!';
    } else if (prop === 'supercar' || prop === 'r34' || prop === 'supra' || prop === 'rx7' || prop === 'hyper') {
      const targetCarId: CarModelId =
        prop === 'r34'
          ? 'skyline_r34'
          : prop === 'supra'
          ? 'supra_mk4'
          : prop === 'rx7'
          ? 'rx7_fd'
          : prop === 'hyper'
          ? 'apex_hyper'
          : this.equippedCar.carId;
      const spec = CAR_MODELS[targetCarId];
      const targetSkinId =
        this.equippedCar.carId === targetCarId ? this.equippedCar.skinId : spec.defaultSkinId;
      const car = createCustomCarModel(targetCarId, targetSkinId);
      const vehYaw = this.camYaw + Math.PI * 0.5;
      const vehId = `sb_car_${targetCarId}_${uidTag}_${stamp}`;
      car.group.userData.carId = car.carId;
      car.group.userData.skinId = car.skinId;
      car.group.userData.carName = spec.shortName;
      car.group.userData.customSpawned = prop !== 'supercar';
      car.group.position.set(sx, sy, sz);
      car.group.rotation.y = vehYaw;
      this.world.group.add(car.group);
      this.world.vehicles.push({
        id: vehId,
        kind: 'supercar',
        x: sx,
        y: sy,
        z: sz,
        yaw: vehYaw,
        speed: 0,
        hp: 300,
        maxHp: 300,
        driverId: null,
        seats: [null, null, null, null],
        group: car.group,
        wheels: car.wheels,
      });
      this.onlineBridge?.sendSandboxVehicleSpawn({
        id: vehId,
        kind: 'supercar',
        carId: car.carId,
        skinId: car.skinId,
        x: sx,
        y: sy,
        z: sz,
        yaw: vehYaw,
        hp: 300,
        maxHp: 300,
      });
      this.collapseBanner = `${spec.name.toUpperCase()} PRONTO!`;
    } else if (prop === 'motorcycle') {
      const moto = createMotorcycleModel(0xef4444);
      const motoYaw = this.camYaw + Math.PI * 0.5;
      const motoId = `sb_moto_${uidTag}_${stamp}`;
      moto.group.position.set(sx, sy, sz);
      moto.group.rotation.y = motoYaw;
      this.world.group.add(moto.group);
      this.world.vehicles.push({
        id: motoId,
        kind: 'motorcycle',
        x: sx,
        y: sy,
        z: sz,
        yaw: motoYaw,
        speed: 0,
        hp: 180,
        maxHp: 180,
        driverId: null,
        seats: [null, null, null, null],
        group: moto.group,
        wheels: moto.wheels,
        wheeliePivot: moto.wheeliePivot,
        exhaustFlames: moto.exhaustFlames,
      });
      this.onlineBridge?.sendSandboxVehicleSpawn({
        id: motoId,
        kind: 'motorcycle',
        x: sx,
        y: sy,
        z: sz,
        yaw: motoYaw,
        hp: 180,
        maxHp: 180,
      });
      this.collapseBanner = 'MOTO ESPORTIVA PRONTA!';
    } else if (prop === 'ramp') {
      if (!this.world.ramps) this.world.ramps = [];
      const w = 6.5;
      const len = 12;
      const h = 3.8;
      const rampId = `sb_ramp_${uidTag}_${stamp}`;
      this.world.ramps.push({ x: sx, z: sz, baseY: sy, yaw: this.camYaw, width: w, length: len, height: h });
      const rampMesh = new THREE.Mesh(
        new THREE.BoxGeometry(w, 0.45, Math.hypot(len, h)),
        new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.55, metalness: 0.35 })
      );
      rampMesh.name = rampId;
      rampMesh.position.set(sx, sy + h * 0.5, sz);
      rampMesh.rotation.order = 'YXZ';
      rampMesh.rotation.y = this.camYaw;
      rampMesh.rotation.x = -Math.atan2(h, len);
      this.world.group.add(rampMesh);
      this.onlineBridge?.sendSandboxRampSpawn({
        id: rampId,
        x: sx,
        z: sz,
        baseY: sy,
        yaw: this.camYaw,
        width: w,
        length: len,
        height: h,
      });
      this.collapseBanner = 'MEGA RAMPA CONSTRUÍDA!';
    }
    this.physicsVfx?.spawnDustPuff(sx, sy + 0.5, sz, 0xfde68a, 1.8);
    gameAudio.playPickup();
    this.collapseBannerTimer = 2.2;
    this.publishHud();
  }

  private triggerExplosion(
    x: number,
    y: number,
    z: number,
    radius: number,
    maxDmg: number,
    fromPlayer: boolean,
    hurtBots = true,
    isC4 = false
  ) {
    const distToPlayer = Math.hypot(x - this.playerX, z - this.playerZ);
    const pan = this.getSpatialAudioPan(x, z);
    gameAudio.playExplosion(distToPlayer, pan);
    if (distToPlayer > 1.2 && distToPlayer < 110) {
      this.pushSoundIndicator(
        `exp_${Math.round(x)}_${Math.round(z)}`,
        'explosion',
        x,
        z,
        1 - distToPlayer / 110,
        1.1,
        false
      );
    }

    const sphere = new THREE.Mesh(
      new THREE.SphereGeometry(1, 16, 12),
      new THREE.MeshBasicMaterial({ color: isC4 ? 0xfbbf24 : 0xf97316, transparent: true, opacity: 0.92 })
    );
    sphere.position.set(x, y, z);
    this.matchGroup.add(sphere);
    this.explosions.push({ mesh: sphere, life: 0, maxLife: isC4 ? 0.62 : 0.48 });

    // Shockwave ring, tumbling burning debris, flying sparks & water geyser!
    this.physicsVfx?.spawnExplosionBurst(x, y, z, radius);
    const waterLvl = this.getWaterLevel();
    if (waterLvl > -500 && y <= waterLvl + 2.5) {
      emitWaterRipple(x, z, 2.5);
      this.physicsVfx?.spawnWaterSplash(x, waterLvl, z, 24, 1.9);
    }

    // Apply structural destruction & cascading collapse physics to nearby buildings AND the 100-story Mega Tower!
    const destCb = this.getDestructionCallbacks();
    if (this.world?.destructibleSystem) {
      this.world.destructibleSystem.spawnDustPlume(x, y + 0.6, z, isC4 ? 10 : 6, isC4 ? 1.55 : 1.15, true);
      if (isC4) {
        this.world.destructibleSystem.spawnGroundSurge(x, this.getTerrainHeight(x, z), z, Math.max(12, radius * 1.1), 16);
      }
      this.world.destructibleSystem.applyExplosion(
        x,
        y,
        z,
        radius,
        maxDmg,
        isC4,
        destCb
      );
    }
    if (this.world?.megaTower) {
      this.world.megaTower.applyExplosion(x, y, z, radius, maxDmg, isC4, {
        ...destCb,
        onSpawnMinicubes: (mx, my, mz, count, color, power) =>
          this.world?.destructibleSystem?.spawnDebrisBurst(mx, my, mz, count, color, power),
        onSpawnDust: (mx, my, mz, count, scale, outward) =>
          this.world?.destructibleSystem?.spawnDustPlume(mx, my, mz, count, scale, outward),
      });
    }
    if (this.buildSystem) {
      this.buildSystem.applyExplosion(x, y, z, radius, maxDmg, isC4, this.getBuildCallbacks());
      if (fromPlayer) {
        this.onlineBridge?.sendBuildExplosion({ x, y, z, radius, maxDmg, isC4 });
      }
    }

    // Distance-scaled camera shake & tremor (big sustained tremor reserved for falling skyscrapers!)
    if (distToPlayer < (isC4 ? 52 : 45)) {
      const shakeRadius = isC4 ? 52 : 45;
      this.camShakeAmount = Math.min(1.05, this.camShakeAmount + (1 - distToPlayer / shakeRadius) * (isC4 ? 0.72 : 0.85));
      if (isC4) {
        this.tremorIntensity = Math.max(this.tremorIntensity, (1 - distToPlayer / 65) * 0.42);
        this.tremorTimer = Math.max(this.tremorTimer, 0.48);
      }
    }

    // Damage & physically knock back bots (skip allies on player's own grenade)
    if (hurtBots) {
      for (const bot of this.bots) {
        if (!bot.alive) continue;
        if (fromPlayer && bot.isAlly) continue;
        const dx = bot.x - x;
        const dz = bot.z - z;
        const d = Math.hypot(dx, dz);
        if (d < radius) {
          const falloff = 1 - d / radius;
          const dmg = Math.round(maxDmg * falloff);
          // Push bot outward from blast center
          const nx = d > 0.05 ? dx / d : 1;
          const nz = d > 0.05 ? dz / d : 0;
          const pushed = this.resolveCollisions(
            bot.x + nx * falloff * 2.4,
            bot.z + nz * falloff * 2.4,
            0.45,
            bot.y
          );
          bot.x = pushed.x;
          bot.z = pushed.z;
          this.damageBot(bot, dmg, false, fromPlayer, true, x, z);
          if (bot.alive && !bot.isDowned && falloff > 0.14) {
            bot.blastDuration = 1.1 + falloff * 0.45;
            bot.blastAnimTimer = bot.blastDuration;
            bot.blastVx = nx * (5.2 + falloff * 7.8);
            bot.blastVy = 5.4 + falloff * 3.6;
            bot.blastVz = nz * (5.2 + falloff * 7.8);
            bot.blastImpactDone = false;
            const dBot = Math.hypot(bot.x - this.playerX, bot.z - this.playerZ);
            if (dBot < 26) {
              gameAudio.playBombLaunchVoice(
                dBot,
                this.getSpatialAudioPan(bot.x, bot.z),
                bot.rig.characterId
              );
            }
          }
          if (fromPlayer) this.spawnDamageNumber(bot.x, bot.y + 1.8, bot.z, dmg, false);
        }
      }
    }

    // Damage & launch player with authored bomb animation (no ragdoll)
    if (distToPlayer < radius && this.phase === 'combat') {
      const falloff = 1 - distToPlayer / radius;
      const dmg = Math.round(maxDmg * 0.7 * falloff);
      const nx = distToPlayer > 0.05 ? (this.playerX - x) / distToPlayer : 0;
      const nz = distToPlayer > 0.05 ? (this.playerZ - z) / distToPlayer : 1;
      this.playerKnockVx += nx * falloff * 11.5;
      this.playerKnockVz += nz * falloff * 11.5;
      this.playerVy = Math.max(this.playerVy, 4.2 * falloff);
      this.damagePlayer(dmg, 'Explosão', false, false);
      if (
        this.phase === 'combat' &&
        this.hp > 0 &&
        !this.isDowned &&
        !this.activeVehicle &&
        this.playerRig &&
        falloff > 0.16
      ) {
        gameAudio.playBombLaunchVoice(0, 0, this.lobbyCharacterId);
        this.playerBlastDuration = 1.15 + falloff * 0.45;
        this.playerBlastTimer = this.playerBlastDuration;
        this.playerBlastVx = nx * (5.6 + falloff * 7.6);
        this.playerBlastVy = 5.4 + falloff * 3.4;
        this.playerBlastVz = nz * (5.6 + falloff * 7.6);
        this.playerBlastImpactDone = false;
      }
    }
  }

  private spawnAirdrop() {
    const x = this.zoneCurrentX + (this.matchRng() - 0.5) * this.zoneCurrentR * 0.65;
    const z = this.zoneCurrentZ + (this.matchRng() - 0.5) * this.zoneCurrentR * 0.65;
    const id = `drop_${this.airdrops.length}`;
    if (this.airdrops.some((a) => a.id === id)) return;
    const mesh = createAirdropModel();
    mesh.position.set(x, 75, z);
    this.matchGroup.add(mesh);
    this.airdrops.push({
      id,
      x,
      y: 75,
      z,
      landed: false,
      looted: false,
      mesh,
    });
    this.onlineBridge?.sendAirdropSpawn({ id, x, z });
  }

  public spawnLootChest(
    x: number,
    y: number,
    z: number,
    victimName?: string,
    source: 'kill' | 'world' = 'kill',
    isLegendary = false
  ): ActiveLootChest {
    const gy = this.getTerrainHeight(x, z, y);
    const chestData = createLootChestModel(isLegendary);
    chestData.group.position.set(x, gy, z);
    chestData.group.rotation.y = this.matchRng() * Math.PI * 2;
    this.matchGroup.add(chestData.group);

    const goldReward = isLegendary ? 450 + Math.floor(this.matchRng() * 300) : 180 + Math.floor(this.matchRng() * 160);
    const medReward = isLegendary ? 3 : 2;
    const glooReward = isLegendary ? 4 : 2;
    const ammoReward = isLegendary ? 90 : 45;

    const chest: ActiveLootChest = {
      id: `chest_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      x,
      y: gy,
      z,
      data: chestData,
      opened: false,
      openProgress: 0,
      source,
      victimName,
      isLegendary,
      rewards: {
        gold: goldReward,
        medkits: medReward,
        gloo: glooReward,
        ammo: ammoReward,
        weaponName: isLegendary ? 'AWM Franca-Atiradora' : undefined,
      },
    };

    this.lootChests.push(chest);
    return chest;
  }

  private spawnWorldSupplyChests() {
    if (this.matchMode === 'gladiadores') return;
    const chestLocs = [
      { x: 35, z: -40, leg: true },
      { x: -85, z: 60, leg: false },
      { x: 120, z: -110, leg: false },
      { x: -140, z: -90, leg: true },
      { x: 70, z: 130, leg: false },
      { x: -60, z: -160, leg: false },
      { x: 150, z: 45, leg: true },
      { x: -120, z: 140, leg: false },
      { x: 10, z: 90, leg: false },
      { x: -25, z: -80, leg: false },
      { x: 95, z: -35, leg: true },
      { x: -95, z: -30, leg: false },
    ];

    chestLocs.forEach((loc) => {
      this.spawnLootChest(loc.x, 0, loc.z, undefined, 'world', loc.leg);
    });
  }

  public openLootChest(chest: ActiveLootChest) {
    if (chest.opened) return;
    chest.opened = true;
    gameAudio.playChestOpen();

    this.gold += chest.rewards.gold;
    this.medkits += chest.rewards.medkits;
    this.glooWallsCount = Math.min(10, this.glooWallsCount + chest.rewards.gloo);
    if (this.weapons[0]) this.weapons[0].reserveAmmo += chest.rewards.ammo;
    if (this.weapons[1]) this.weapons[1].reserveAmmo += chest.rewards.ammo;

    if (chest.rewards.weaponName) {
      this.giveWeapon('awm', 15);
    }

    const rewardList = [
      `+${chest.rewards.gold} OURO`,
      `+${chest.rewards.medkits} KITS MÉDICOS`,
      `+${chest.rewards.gloo} GLOO WALLS`,
      `+${chest.rewards.ammo} MUNIÇÃO`,
    ];
    if (chest.rewards.weaponName) {
      rewardList.unshift(`LENDÁRIO: ${chest.rewards.weaponName}`);
    }

    const title = chest.victimName
      ? `BAÚ DE ${chest.victimName.toUpperCase()}`
      : chest.isLegendary
      ? 'BAÚ LENDÁRIO DE SUPRIMENTOS!'
      : 'BAÚ DE SUPRIMENTOS!';

    this.lastChestRewardBanner = {
      id: chest.id,
      title,
      rewards: rewardList,
    };
    this.chestRewardBannerTimer = 3.8;
    this.publishHud();
  }

  private updateLootChests(dt: number, elapsed: number) {
    if (this.chestRewardBannerTimer > 0) {
      this.chestRewardBannerTimer -= dt;
      if (this.chestRewardBannerTimer <= 0) {
        this.lastChestRewardBanner = null;
        this.publishHud();
      }
    }

    for (let idx = 0; idx < this.lootChests.length; idx++) {
      const chest = this.lootChests[idx];
      const model = chest.data;

      model.floatingRings.rotation.y += dt * 1.6;
      model.floatingRings.position.y = 1.05 + Math.sin(elapsed * 2.5 + idx) * 0.08;
      model.glowCore.rotation.y += dt * 2.2;
      model.glowCore.rotation.x += dt * 1.4;

      const posAttr = model.sparkles.geometry.attributes.position as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      for (let i = 0; i < arr.length / 3; i++) {
        arr[i * 3 + 1] += dt * 0.65;
        if (arr[i * 3 + 1] > 2.6) {
          arr[i * 3 + 1] = 0.35 + (i % 5) * 0.12;
        }
      }
      posAttr.needsUpdate = true;

      if (chest.opened) {
        if (chest.openProgress < 1) {
          chest.openProgress = Math.min(1, chest.openProgress + dt * 3.2);
          model.lidGroup.rotation.x = -chest.openProgress * 1.85;
        }
        const beamMat = model.lightBeam.material as THREE.MeshBasicMaterial;
        const haloMat = model.haloBeam.material as THREE.MeshBasicMaterial;
        if (beamMat.opacity > 0) beamMat.opacity = Math.max(0, beamMat.opacity - dt * 0.28);
        if (haloMat.opacity > 0) haloMat.opacity = Math.max(0, haloMat.opacity - dt * 0.18);
        model.floatingRings.scale.setScalar(Math.max(0.1, 1 - chest.openProgress * 0.65));
      } else {
        const beamMat = model.lightBeam.material as THREE.MeshBasicMaterial;
        beamMat.opacity = 0.38 + Math.sin(elapsed * 3.2 + idx) * 0.12;
      }
    }
  }

  private updateSafeZone(dt: number) {
    if (this.matchMode === 'gladiadores' || this.matchMode === 'treinamento' || this.mapId === 'sandbox') {
      return;
    }
    const phaseCfg = SAFE_ZONE_PHASES[Math.min(this.zonePhaseIdx, SAFE_ZONE_PHASES.length - 1)];
    this.zoneTimer -= dt;

    if (!this.zoneShrinking) {
      if (this.zoneTimer <= 0) {
        this.zoneShrinking = true;
        this.zoneTimer = phaseCfg.shrink;
        this.zoneStartX = this.zoneCurrentX;
        this.zoneStartZ = this.zoneCurrentZ;
        this.zoneStartR = this.zoneCurrentR;
        gameAudio.playZoneAlarm();
      }
    } else {
      const t = 1 - Math.max(0, this.zoneTimer) / phaseCfg.shrink;
      this.zoneCurrentX = THREE.MathUtils.lerp(this.zoneStartX, this.zoneTargetX, t);
      this.zoneCurrentZ = THREE.MathUtils.lerp(this.zoneStartZ, this.zoneTargetZ, t);
      this.zoneCurrentR = THREE.MathUtils.lerp(this.zoneStartR, this.zoneTargetR, t);

      if (this.zoneTimer <= 0) {
        this.zoneShrinking = false;
        if (this.zonePhaseIdx < SAFE_ZONE_PHASES.length - 1) {
          this.zonePhaseIdx++;
          const nextCfg = SAFE_ZONE_PHASES[this.zonePhaseIdx];
          this.zoneTimer = nextCfg.wait;
          this.zoneTargetX = this.zoneCurrentX + (this.matchRng() - 0.5) * (this.zoneCurrentR * 0.45);
          this.zoneTargetZ = this.zoneCurrentZ + (this.matchRng() - 0.5) * (this.zoneCurrentR * 0.45);
          this.zoneTargetR = nextCfg.targetRadius;
        } else {
          this.zoneTimer = 30;
        }
      }
    }

    if (this.safeZoneMesh) {
      this.safeZoneMesh.position.x = this.zoneCurrentX;
      this.safeZoneMesh.position.z = this.zoneCurrentZ;
      this.safeZoneMesh.scale.set(this.zoneCurrentR, 1, this.zoneCurrentR);
    }

    // Gas damage to player
    if (this.phase === 'combat') {
      const dist = Math.hypot(this.playerX - this.zoneCurrentX, this.playerZ - this.zoneCurrentZ);
      if (dist > this.zoneCurrentR) {
        this.gasTickTimer += dt;
        if (this.gasTickTimer >= 1.0) {
          this.gasTickTimer = 0;
          this.damagePlayer(phaseCfg.damagePerSec, 'Zona Segura', false, true);
        }
      }
    }
  }

  private maybePlayBulletWhiz(sx: number, sy: number, sz: number, ex: number, ey: number, ez: number) {
    if (this.phase !== 'combat' || this.hp <= 0) return;
    const dx = ex - sx;
    const dy = ey - sy;
    const dz = ez - sz;
    const lenSq = dx * dx + dy * dy + dz * dz;
    if (lenSq < 4) return;
    const px = this.playerX;
    const py = this.playerY + 1.4;
    const pz = this.playerZ;
    const t = Math.max(0, Math.min(1, ((px - sx) * dx + (py - sy) * dy + (pz - sz) * dz) / lenSq));
    if (t < 0.08 || t > 0.98) return;
    const cx = sx + dx * t;
    const cy = sy + dy * t;
    const cz = sz + dz * t;
    const dist = Math.hypot(cx - px, cy - py, cz - pz);
    if (dist > 0.4 && dist < 5.5) {
      gameAudio.playBulletWhiz(dist, this.getSpatialAudioPan(cx, cz));
    }
  }

  private spawnTracer(start: THREE.Vector3, end: THREE.Vector3, colorHex: number) {
    const dist = start.distanceTo(end);
    if (dist < 0.3) return;
    const mat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.9 });
    const mesh = new THREE.Mesh(this.tracerGeo, mat);
    mesh.position.copy(start).lerp(end, 0.5);
    mesh.scale.set(1, 1, dist);
    mesh.lookAt(end);
    this.matchGroup.add(mesh);
    this.tracers.push({ mesh, life: 0, maxLife: 0.08 });
  }

  private updateFX(dt: number) {
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.life += dt;
      if (t.life >= t.maxLife) {
        this.matchGroup.remove(t.mesh);
        (t.mesh.material as THREE.Material).dispose();
        this.tracers.splice(i, 1);
      } else {
        (t.mesh.material as THREE.MeshBasicMaterial).opacity = 1 - t.life / t.maxLife;
      }
    }

    for (let i = this.explosions.length - 1; i >= 0; i--) {
      const e = this.explosions[i];
      e.life += dt;
      const p = e.life / e.maxLife;
      if (p >= 1) {
        this.matchGroup.remove(e.mesh);
        e.mesh.geometry.dispose();
        (e.mesh.material as THREE.Material).dispose();
        this.explosions.splice(i, 1);
      } else {
        const sc = 1 + p * 7.5;
        e.mesh.scale.setScalar(sc);
        (e.mesh.material as THREE.MeshBasicMaterial).opacity = 0.88 * (1 - p);
      }
    }

    // Thick smoke trail behind the damaged Battle Bus / Plane
    if (this.planeSmoking && this.planeModel && this.planeModel.group.visible) {
      this.planeSmokeTimer -= dt;
      if (this.planeSmokeTimer <= 0) {
        this.planeSmokeTimer = 0.065;
        const pPos = this.planeModel.group.position;
        const puff = new THREE.Mesh(
          new THREE.DodecahedronGeometry(1.8 + Math.random() * 1.4, 0),
          new THREE.MeshBasicMaterial({
            color: Math.random() > 0.25 ? 0x374151 : 0xf97316,
            transparent: true,
            opacity: 0.78,
          })
        );
        puff.position.set(
          pPos.x - Math.sin(this.planeYaw) * 8 + (Math.random() - 0.5) * 3,
          pPos.y + 1.5 + (Math.random() - 0.5) * 1.6,
          pPos.z - Math.cos(this.planeYaw) * 8 + (Math.random() - 0.5) * 3
        );
        this.matchGroup.add(puff);
        this.smokeParticles.push({
          mesh: puff,
          vx: (Math.random() - 0.5) * 2.5,
          vy: 4.5 + Math.random() * 3.0,
          vz: (Math.random() - 0.5) * 2.5,
          life: 0,
          maxLife: 2.2,
        });
      }
    }

    for (let i = this.smokeParticles.length - 1; i >= 0; i--) {
      const sp = this.smokeParticles[i];
      sp.life += dt;
      const p = sp.life / sp.maxLife;
      if (p >= 1) {
        this.matchGroup.remove(sp.mesh);
        sp.mesh.geometry.dispose();
        (sp.mesh.material as THREE.Material).dispose();
        this.smokeParticles.splice(i, 1);
      } else {
        sp.mesh.position.x += sp.vx * dt;
        sp.mesh.position.y += sp.vy * dt;
        sp.mesh.position.z += sp.vz * dt;
        sp.mesh.scale.setScalar(1 + p * 3.2);
        (sp.mesh.material as THREE.MeshBasicMaterial).opacity = 0.78 * (1 - p);
      }
    }

    for (let i = this.shockwaveRings.length - 1; i >= 0; i--) {
      const sr = this.shockwaveRings[i];
      sr.life += dt;
      const p = sr.life / sr.maxLife;
      if (p >= 1) {
        this.matchGroup.remove(sr.mesh);
        sr.mesh.geometry.dispose();
        (sr.mesh.material as THREE.Material).dispose();
        this.shockwaveRings.splice(i, 1);
      } else {
        const ease = 1 - Math.pow(1 - p, 2.2);
        sr.mesh.scale.setScalar(1 + ease * sr.maxScale);
        (sr.mesh.material as THREE.MeshBasicMaterial).opacity = 0.85 * (1 - p);
      }
    }

    for (let i = this.skillVfxMeshes.length - 1; i >= 0; i--) {
      const fx = this.skillVfxMeshes[i];
      fx.life += dt;
      const p = fx.life / fx.maxLife;
      if (p >= 1) {
        this.matchGroup.remove(fx.mesh);
        this.skillVfxMeshes.splice(i, 1);
      } else if (fx.mesh instanceof THREE.Mesh) {
        const mat = fx.mesh.material as THREE.MeshBasicMaterial;
        mat.opacity = 0.92 * (1 - p * 0.85);
      }
    }
  }

  private spawnDamageNumber(wx: number, wy: number, wz: number, amount: number, isHeadshot: boolean) {
    _projVec.set(wx, wy, wz).project(this.camera);
    if (_projVec.z > 1) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const sx = ((_projVec.x + 1) / 2) * w;
    const sy = (-(_projVec.y - 1) / 2) * h;

    this.callbacks.onFloatingDamage({
      id: `dmg_${Date.now()}_${Math.random()}`,
      x: sx,
      y: sy,
      amount,
      isHeadshot,
    });
  }

  private emitCapaBanner() {
    if (this.matchDuration - this.lastCapaBannerTime < 0.45) return;
    this.lastCapaBannerTime = this.matchDuration;
    this.callbacks.onKillBanner?.({
      id: `capa_${Date.now()}_${Math.random()}`,
      kind: 'capa',
      title: 'CAPA!',
      subtitle: 'TIRO NA CABEÇA',
      streak: 0,
      isHeadshot: true,
    });
  }

  private registerPlayerKill(victimName: string, weaponName: string, isHeadshot: boolean) {
    this.gold += 80;
    if (this.matchDuration - this.lastKillTime <= 25) {
      this.killStreak += 1;
    } else {
      this.killStreak = 1;
    }
    this.lastKillTime = this.matchDuration;
    this.lastCapaBannerTime = this.matchDuration;

    const isFirstBlood = !this.firstBloodClaimed;
    this.firstBloodClaimed = true;

    let streakTitle: string;
    if (this.killStreak === 2) {
      streakTitle = 'DOUBLE KILL!';
    } else if (this.killStreak === 3) {
      streakTitle = 'TRIPLE KILL!';
    } else if (this.killStreak === 4) {
      streakTitle = 'QUADRA KILL!';
    } else if (this.killStreak === 5) {
      streakTitle = 'PENTA KILL!';
    } else if (this.killStreak === 6) {
      streakTitle = 'HEXA KILL!';
    } else if (this.killStreak === 7) {
      streakTitle = 'ULTRA KILL!';
    } else if (this.killStreak >= 8) {
      streakTitle = `MONSTER KILL! ${this.killStreak}x`;
    } else if (isFirstBlood) {
      streakTitle = 'FIRST BLOOD!';
    } else if (this.kills === 3) {
      streakTitle = 'KILLING SPREE!';
    } else if (this.kills === 4) {
      streakTitle = 'RAMPAGE!';
    } else if (this.kills === 5) {
      streakTitle = 'DOMINATING!';
    } else if (this.kills === 6) {
      streakTitle = 'UNSTOPPABLE!';
    } else if (this.kills === 7) {
      streakTitle = 'GODLIKE!';
    } else if (this.kills >= 8 && this.kills % 2 === 0) {
      streakTitle = 'LEGENDARY!';
    } else if (isHeadshot) {
      streakTitle = 'HEADSHOT!';
    } else {
      streakTitle = 'KILL!';
    }

    const announcerSpoke = gameAudio.playKillStreak(this.killStreak, isHeadshot, {
      isFirstBlood,
      totalKills: this.kills,
    });
    if (isHeadshot) {
      gameAudio.playCapa();
    }
    if (!announcerSpoke) {
      gameAudio.playPlayerVoice('kill_1', {
        volume: 0.76,
        delaySec: 0.45,
        cooldownMs: 3600,
        skipFormantFallback: true,
      });
    }

    this.callbacks.onKillBanner?.({
      id: `kill_${Date.now()}_${Math.random()}`,
      kind: 'kill',
      title: streakTitle,
      subtitle: isHeadshot ? `CAPA! · ${victimName} [${weaponName}]` : `${victimName} [${weaponName}]`,
      streak: this.killStreak,
      isHeadshot,
    });
  }

  private pushKillFeed(entry: Omit<KillFeedEntry, 'id' | 'timestamp'>) {
    this.killFeed = [
      { ...entry, id: `kf_${Date.now()}_${Math.random()}`, timestamp: this.matchDuration },
      ...this.killFeed,
    ].slice(0, 5);
  }

  private setBotDownedState(bot: BotActor, downed: boolean) {
    bot.isDowned = downed;
    if (downed) {
      bot.isCrouching = false;
      bot.netIsAiming = false;
      bot.hitboxMesh.scale.set(1.3, 0.55, 1.3);
      bot.hitboxMesh.position.y = 0.42;
    } else {
      bot.hitboxMesh.scale.set(1, 1, 1);
      bot.hitboxMesh.position.y = 0.92;
    }
  }

  private resetBotAnimState(bot: BotActor) {
    bot.deathAnimTimer = -1;
    bot.blastAnimTimer = 0;
    bot.blastImpactDone = false;
    bot.rig.bodyPivot.position.set(0, 0, 0);
    bot.rig.bodyPivot.rotation.set(0, 0, 0);
  }

  private startBotDeathAnim(bot: BotActor, isHeadshot = false, isExplosion = false) {
    bot.blastAnimTimer = 0;
    bot.deathAnimTimer = 0;
    bot.deathKind = isExplosion ? 'explosion' : isHeadshot ? 'headshot' : 'body';
    bot.rig.root.visible = true;
    bot.rig.root.position.set(bot.x, bot.y, bot.z);
    bot.rig.root.rotation.y = bot.yaw;
  }

  private updateDeadBotAnim(bot: BotActor, dt: number, elapsed: number) {
    if (bot.deathAnimTimer === undefined || bot.deathAnimTimer < 0) {
      bot.rig.root.visible = false;
      return;
    }
    const maxStay = this.matchMode === 'treinamento' ? (bot.isTrainingDummy ? 1.45 : 2.4) : 120;
    bot.deathAnimTimer += dt;
    if (bot.deathAnimTimer > maxStay) {
      bot.rig.root.visible = false;
      return;
    }
    bot.rig.root.visible = true;
    bot.rig.root.position.set(bot.x, bot.y, bot.z);
    bot.rig.root.rotation.y = bot.yaw;
    animateCharacterRig(bot.rig, elapsed, 0, {
      deathProgress: Math.min(1, bot.deathAnimTimer / 1.05),
      deathKind: bot.deathKind ?? 'body',
    });
  }

  private updateBotBlastAnim(bot: BotActor, dt: number, elapsed: number): boolean {
    if (!bot.blastAnimTimer || bot.blastAnimTimer <= 0) return false;
    const dur = Math.max(0.1, bot.blastDuration ?? 1.25);
    bot.blastAnimTimer = Math.max(0, bot.blastAnimTimer - dt);
    const prog = 1 - bot.blastAnimTimer / dur;
    if (prog < 0.72) {
      bot.blastVy = (bot.blastVy ?? 0) - 19 * dt;
      const drag = Math.exp(-(prog > 0.44 ? 6.5 : 1.1) * dt);
      bot.blastVx = (bot.blastVx ?? 0) * drag;
      bot.blastVz = (bot.blastVz ?? 0) * drag;
      const res = this.resolveCollisions(
        bot.x + bot.blastVx * dt,
        bot.z + bot.blastVz * dt,
        0.45,
        bot.y
      );
      bot.x = res.x;
      bot.z = res.z;
      const gy = this.getTerrainHeight(bot.x, bot.z, bot.y);
      bot.y += bot.blastVy * dt;
      if (bot.y <= gy) {
        bot.y = gy;
        if (!bot.blastImpactDone && prog > 0.2) {
          bot.blastImpactDone = true;
          this.physicsVfx?.spawnDustPuff(bot.x, gy, bot.z, 0x8f846a, 0.8);
          const dist = Math.hypot(bot.x - this.playerX, bot.z - this.playerZ);
          if (dist < 32) {
            gameAudio.playRagdollImpact(0.75, false, dist, this.getSpatialAudioPan(bot.x, bot.z));
          }
        }
        bot.blastVy = 0;
      }
    }
    bot.rig.root.visible = true;
    bot.rig.root.position.set(bot.x, bot.y, bot.z);
    bot.rig.root.rotation.y = bot.yaw;
    animateCharacterRig(bot.rig, elapsed, 0, {
      blastProgress: Math.min(1, prog),
    });
    return true;
  }

  private eliminateFinalDownedBotsIfNoStanding() {
    if (this.matchMode === 'treinamento' || this.matchMode === 'gladiadores') return;
    const anyStandingEnemyBot = this.bots.some((b) => b.alive && !b.isAlly && !b.isDowned);
    const anyEnemyHuman = Array.from(this.remotePlayers.values()).some((r) => r.alive && !r.isAlly);
    if (anyStandingEnemyBot || anyEnemyHuman) return;
    for (const b of this.bots) {
      if (b.alive && !b.isAlly && b.isDowned) {
        b.alive = false;
        b.hp = 0;
        this.setBotDownedState(b, false);
        this.startBotDeathAnim(b, false, false);
        this.pushKillFeed({
          killer: this.localPlayerName,
          victim: b.name,
          weapon: 'Eliminado',
          isHeadshot: false,
          isPlayerKiller: true,
          isPlayerVictim: false,
        });
      }
    }
  }

  private findNearbyDownedEnemyBot(): BotActor | null {
    if (this.phase !== 'combat' || this.isDowned || this.activeVehicle || this.finisherTimer > 0) {
      return null;
    }
    let best: BotActor | null = null;
    let bestDist = 3.45;
    for (const b of this.bots) {
      if (!b.alive || b.isAlly || !b.isDowned) continue;
      const d = Math.hypot(b.x - this.playerX, b.z - this.playerZ);
      if (d < bestDist) {
        bestDist = d;
        best = b;
      }
    }
    return best;
  }

  private spawnKatanaSlashArc(
    x: number,
    y: number,
    z: number,
    yaw: number,
    tiltZ: number,
    colorHex = 0x38bdf8
  ) {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
    });
    const arc = new THREE.Mesh(new THREE.RingGeometry(0.18, 0.28, 18, 1, -0.4, Math.PI * 1.15), mat);
    arc.position.set(x, y, z);
    arc.rotation.set(Math.PI * 0.48, yaw, tiltZ);
    this.matchGroup.add(arc);
    this.explosions.push({ mesh: arc, life: 0, maxLife: 0.16 });
  }

  private startFinisher(bot: BotActor) {
    if (this.phase !== 'combat' || this.isDowned || this.activeVehicle || this.finisherTimer > 0) return;
    if (!bot.alive || bot.isAlly || !bot.isDowned) return;

    const wId = this.getActiveWeapon().id;
    this.finisherWeaponId = wId;
    this.finisherDuration =
      wId === 'katana' ? 1.55 : wId === 'awm' ? 1.6 : wId === 'm1887' ? 1.45 : 1.38;
    this.finisherTimer = this.finisherDuration;
    this.finisherTargetBotId = bot.id;
    this.finisherTargetName = bot.name;
    this.finisherPulse = 1.0;
    this.finisherImpactDone = false;
    this.finisherStageMask = 0;
    this.finisherCamSnap = true;

    this.isReloading = false;
    this.isHealing = false;
    this.isAiming = false;
    this.isCrouching = false;
    this.isProne = false;
    this.mouseDownLeft = false;
    this.mouseDownRight = false;
    this.activeEmoteId = null;

    const dx = bot.x - this.playerX;
    const dz = bot.z - this.playerZ;
    const dist = Math.hypot(dx, dz) || 1;
    const nx = dx / dist;
    const nz = dz / dist;
    // Only step closer if > 1.25m away — never push/repel the player backward if already close!
    if (dist > 1.25) {
      const res = this.resolveCollisions(bot.x - nx * 0.95, bot.z - nz * 0.95, 0.45, this.playerY);
      this.playerX = res.x;
      this.playerZ = res.z;
      this.playerY = this.getTerrainHeight(this.playerX, this.playerZ, this.playerY);
    }
    const faceYaw = Math.atan2(bot.x - this.playerX, bot.z - this.playerZ);
    this.playerYaw = faceYaw;
    this.camYaw = faceYaw;

    const bxRes = this.resolveCollisions(
      this.playerX + Math.sin(faceYaw) * 0.92,
      this.playerZ + Math.cos(faceYaw) * 0.92,
      0.4,
      bot.y
    );
    bot.x = bxRes.x;
    bot.z = bxRes.z;
    const wLvl = this.getWaterLevel();
    const finGy = this.getTerrainHeight(bot.x, bot.z, bot.y);
    this.finisherInWater = wLvl > -500 && finGy < wLvl - 0.5;
    if (this.finisherInWater) {
      this.playerY = wLvl - 1.48;
      bot.y = wLvl - 1.52;
      gameAudio.playWaterSplash(false);
      for (let b = 0; b < 6; b++) {
        this.spawnWaterBubble(
          bot.x + (Math.random() - 0.5) * 0.9,
          bot.y + 0.35 + Math.random() * 0.3,
          bot.z + (Math.random() - 0.5) * 0.9
        );
      }
    } else {
      bot.y = finGy;
    }
    bot.yaw = faceYaw;

    gameAudio.playFinisherStart();
    this.publishHud();
  }

  private spawnWaterBubble(x: number, y: number, z: number) {
    if (this.waterBubbles.length > 40) return;
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.065 + Math.random() * 0.055, 6, 6),
      new THREE.MeshBasicMaterial({
        color: 0xe0f2fe,
        transparent: true,
        opacity: 0.72,
      })
    );
    mesh.position.set(x, y, z);
    this.matchGroup.add(mesh);
    this.waterBubbles.push({
      mesh,
      vy: 1.15 + Math.random() * 0.85,
      life: 0,
      maxLife: 0.55 + Math.random() * 0.45,
    });
  }

  private findNearbyPrompt(): LootPromptInfo | null {
    if (this.phase !== 'combat' || this.isDowned || this.finisherTimer > 0) return null;
    if (this.activeVehicle) {
      const kind = this.activeVehicle.kind ?? 'jeep';
      return {
        id: 'exit_veh',
        label:
          kind === 'surfboard'
            ? 'Sair da Prancha [F]'
            : kind === 'motorcycle'
            ? 'Sair da Moto [F]'
            : kind === 'supercar'
            ? `Sair do ${(this.activeVehicle.group.userData?.carName as string) || 'Supercarro'} [F]`
            : 'Sair do Jipe [F]',
        category: 'vehicle',
      };
    }
    const downedAlly = this.bots.find(
      (b) => b.alive && b.isAlly && b.isDowned && Math.hypot(b.x - this.playerX, b.z - this.playerZ) < 3.1
    );
    if (downedAlly) {
      return { id: downedAlly.id, label: `Reanimar ${downedAlly.name} [F]`, category: 'medkit' };
    }
    const downedEnemy = this.findNearbyDownedEnemyBot();
    if (downedEnemy) {
      const wName = WEAPONS[this.getActiveWeapon().id].name;
      return {
        id: downedEnemy.id,
        label: `FINALIZAR ${downedEnemy.name} (${wName}) [F]`,
        category: 'finisher',
      };
    }
    const nearbyVm = this.findNearbyVending();
    if (nearbyVm) {
      return { id: nearbyVm.id, label: `Abrir ${nearbyVm.name} (Novo Futuro) [F]`, category: 'vending' };
    }
    for (const drop of this.airdrops) {
      if (drop.landed && !drop.looted && Math.hypot(drop.x - this.playerX, drop.z - this.playerZ) < 3.4) {
        return { id: drop.id, label: 'Abrir Airdrop [F]', category: 'airdrop' };
      }
    }
    for (const chest of this.lootChests) {
      if (!chest.opened && Math.hypot(chest.x - this.playerX, chest.z - this.playerZ) < 3.2) {
        return {
          id: chest.id,
          label: chest.victimName
            ? `Abrir Baú de ${chest.victimName} [F]`
            : chest.isLegendary
            ? 'Abrir Baú Lendário [F]'
            : 'Abrir Baú de Suprimentos [F]',
          category: 'chest',
        };
      }
    }
    const nearbyVeh = this.findNearbyVehicle();
    if (nearbyVeh) {
      const vKind = nearbyVeh.kind ?? 'jeep';
      const vLabel =
        vKind === 'surfboard'
          ? 'Subir na Prancha [F]'
          : vKind === 'motorcycle'
          ? nearbyVeh.seats[0] === null
            ? 'Subir na Moto [F]'
            : 'Entrar Garupa [E]'
          : vKind === 'supercar'
          ? nearbyVeh.seats[0] === null
            ? `Dirigir ${(nearbyVeh.group.userData?.carName as string) || 'Supercarro'} [F]`
            : `Entrar ${(nearbyVeh.group.userData?.carName as string) || 'Supercarro'} [E]`
          : nearbyVeh.seats[0] === null
          ? 'Dirigir Jipe [F]'
          : 'Entrar Passageiro [E]';
      return {
        id: nearbyVeh.id,
        label: vLabel,
        category: 'vehicle',
      };
    }
    if (this.world) {
      for (const loot of this.world.loots) {
        if (!loot.collected && Math.hypot(loot.x - this.playerX, loot.z - this.playerZ) < 2.6) {
          return { id: loot.id, label: `Pegar ${loot.label} [F]`, category: loot.category, level: loot.level };
        }
      }
    }
    return null;
  }

  private finishMatch(booyah: boolean) {
    if (this.phase === 'ended') return;
    gameAudio.setBattleBusMusic(false, true);
    gameAudio.stopAirborneWind();
    if (this.activeVehicle) {
      this.exitVehicle();
    }
    this.phase = 'ended';
    this.isDowned = false;
    this.isVendingOpen = false;
    this.finisherTimer = 0;
    this.finisherPulse = 0;
    this.finisherTargetBotId = null;
    this.finisherWeaponId = null;
    this.finisherTargetName = null;
    this.isStreetView = false;
    this.isAiming = false;
    this.mouseDownLeft = false;
    this.mouseDownRight = false;
    if (this.playerRig) {
      this.playerRig.root.visible = true;
      if (!booyah && !this.abandoned) {
        const isExpDeath =
          this.killerName === 'Explosão' ||
          this.killerName === 'Barril' ||
          this.killerName === 'Granada';
        gameAudio.playPlayerDeath(isExpDeath);
        this.playerBlastTimer = 0;
        this.playerDeathAnimTimer = 0;
        this.playerDeathKind = isExpDeath ? 'explosion' : 'body';
      }
    }
    this.camera.fov = 62;
    this.camera.updateProjectionMatrix();
    this.releasePointerLock();
    this.unlockGameKeys();
    const aliveBots = this.bots.filter((b) => b.alive).length;
    const aliveEnemyRemoteHumans = Array.from(this.remotePlayers.values()).filter(
      (r) => r.alive && !r.isAlly
    ).length;
    const placement = booyah ? 1 : aliveBots + aliveEnemyRemoteHumans + 1;

    this.onlineBridge?.sendMatchEnded();

    if (booyah) {
      gameAudio.playBooyah();
    }

    const goldEarned = Math.min(
      900,
      (booyah ? 123 : Math.max(18, Math.round(90 * (1 - placement / Math.max(2, this.totalCombatants))))) +
        this.kills * 24 +
        Math.floor(this.damageDealt / 35) +
        this.cakeGoldBonus
    );

    this.publishHud();
    this.callbacks.onMatchEnd({
      booyah,
      placement,
      totalCombatants: this.totalCombatants,
      kills: this.kills,
      headshots: this.headshots,
      damageDealt: this.damageDealt,
      survivalTime: this.matchDuration,
      accuracy: this.shotsFired > 0 ? Math.round((this.shotsHit / this.shotsFired) * 100) : 0,
      killerName: this.killerName,
      characterName: this.localPlayerName,
      mapId: this.mapId,
      matchMode: this.matchMode,
      teamSize: this.teamSize,
      gladiatorArenaId: this.gladiatorArenaId,
      goldEarned,
      abandoned: this.abandoned,
    });
  }

  private publishHud() {
    const aliveEnemyBots = this.bots.filter((b) => b.alive && !b.isAlly).length;
    const aliveAllyBots = this.bots.filter((b) => b.alive && b.isAlly).length;
    const aliveRemoteHumans = Array.from(this.remotePlayers.values()).filter((r) => r.alive).length;
    const aliveCount = aliveEnemyBots + aliveAllyBots + aliveRemoteHumans + (this.hp > 0 ? 1 : 0);
    const activeSpec = this.getActiveWeaponSpec();
    const gy = this.getTerrainHeight(this.playerX, this.playerZ);
    const outsideZone =
      this.matchMode !== 'gladiadores' &&
      this.matchMode !== 'treinamento' &&
      Math.hypot(this.playerX - this.zoneCurrentX, this.playerZ - this.zoneCurrentZ) > this.zoneCurrentR;

    const blips: MinimapBlip[] = [...this.minimapBlips];
    this.airdrops.forEach((d) => {
      if (!d.looted) blips.push({ x: d.x, z: d.z, type: 'airdrop', age: 0 });
    });
    this.lootChests.forEach((c) => {
      if (!c.opened) blips.push({ x: c.x, z: c.z, type: 'chest', age: 0 });
    });
    if (this.world) {
      this.world.vehicles.forEach((v) => {
        if (v.hp > 0 && v !== this.activeVehicle) blips.push({ x: v.x, z: v.z, type: 'vehicle', age: 0 });
      });
      this.world.vendingMachines.forEach((vm) => {
        blips.push({ x: vm.x, z: vm.z, type: 'vending', age: 0 });
      });
    }
    const squadMembers: SquadMemberHud[] = [];
    const hasHumanAllies = Array.from(this.remotePlayers.values()).some((rp) => rp.isAlly);
    if (this.teamSize !== 'solo' || hasHumanAllies) {
      squadMembers.push({
        id: 'local',
        name: this.localPlayerName,
        hp: Math.ceil(this.hp),
        maxHp: this.maxHp,
        alive: this.hp > 0,
        kills: this.kills,
        isLocal: true,
      });
      this.remotePlayers.forEach((rp) => {
        if (rp.isAlly) {
          squadMembers.push({
            id: rp.uid,
            name: rp.name,
            hp: Math.max(0, Math.ceil(rp.hp)),
            maxHp: rp.maxHp,
            alive: rp.alive,
            kills: 0,
          });
          if (rp.alive && rp.phase !== 'plane') {
            blips.push({ x: rp.x, z: rp.z, type: 'ally', age: 0 });
          }
        }
      });
    }

    const snapshot: HudSnapshot = {
      phase: this.phase,
      hp: Math.ceil(this.hp),
      maxHp: this.maxHp,
      ep: Math.floor(this.ep),
      maxEp: this.maxEp,
      vestLevel: this.vestLv,
      vestDurability: Math.ceil(this.vestDur),
      helmetLevel: this.helmetLv,
      helmetDurability: Math.ceil(this.helmetDur),
      backpackLevel: this.backpackLv,
      medkits: this.medkits,
      glooWalls: this.glooWallsCount,
      grenades: this.grenadesCount,
      c4Count: this.c4Count,
      activeC4Count: this.c4Charges.filter((c) => c.detonateTimer < 0).length,
      collapseBanner: this.collapseBanner,
      elevatorMenuOpen: this.isElevatorMenuOpen,
      elevatorState: this.world?.megaTower
        ? (() => {
            const s = this.world.megaTower.getElevatorState();
            return {
              currentFloor: s.currentFloor,
              targetFloor: s.targetFloor,
              moving: s.moving,
              altitude: s.altitude,
              floors: s.floors,
            };
          })()
        : null,
      nearbyDoorLabel: this.lastNearbyDoorLabel,
      nearbyElevatorLabel: this.lastNearbyElevatorLabel,
      buildState: this.buildSystem
        ? (() => {
            const p = this.buildSystem.computePlacement(
              this.playerX,
              this.playerY,
              this.playerZ,
              this.camYaw,
              this.camPitch,
              this.buildPiece
            );
            const isInf = this.mapId === 'sandbox';
            const canAfford = isInf || this.buildMats[this.buildMaterial] >= BUILD_COST;
            return {
              active: this.buildModeActive,
              piece: this.buildPiece,
              material: this.buildMaterial,
              mats: { ...this.buildMats },
              infinite: isInf,
              placedCount: this.buildSystem.pieces.length,
              canPlace: canAfford && this.buildSystem.canPlaceAt(p.key),
            };
          })()
        : null,
      aliveCount,
      totalCombatants: this.totalCombatants,
      kills: this.kills,
      headshots: this.headshots,
      damageDealt: this.damageDealt,
      shotsFired: this.shotsFired,
      shotsHit: this.shotsHit,
      activeSlot: this.activeSlot,
      weapons: [
        this.weapons[0] ? { ...this.weapons[0] } : null,
        this.weapons[1] ? { ...this.weapons[1] } : null,
        { ...this.weapons[2] },
      ],
      isReloading: this.isReloading,
      reloadProgress: this.isReloading ? 1 - this.reloadTimer / this.reloadTotal : 0,
      isHealing: this.isHealing,
      healProgress: this.isHealing ? 1 - this.healTimer / 2.1 : 0,
      isAiming: this.isAiming,
      isSniperScope: this.isAiming && activeSpec.id === 'awm',
      isCrouching: this.isCrouching,
      isProne: this.isProne,
      isSprinting: this.isTouchSprinting,
      isInVehicle: Boolean(this.activeVehicle),
      vehicleKind: this.activeVehicle ? this.activeVehicle.kind ?? 'jeep' : null,
      vehicleSpeed: this.activeVehicle ? Math.abs(Math.round(this.activeVehicle.speed * 4.5)) : 0,
      vehicleSeatIndex: this.activeVehicleSeatIndex,
      vehicleOccupants: this.activeVehicle ? this.activeVehicle.seats.filter(Boolean).length : 0,
      vehicleMaxSeats:
        this.activeVehicle?.kind === 'surfboard' ? 1 : this.activeVehicle?.kind === 'motorcycle' ? 2 : 4,
      vehicleWheelie: Boolean(this.activeVehicle?.kind === 'motorcycle' && (this.activeVehicle.wheeliePitch ?? 0) > 0.14),
      vehicleWheelieAngle:
        this.activeVehicle?.kind === 'motorcycle'
          ? Math.round(((this.activeVehicle.wheeliePitch ?? 0) * 180) / Math.PI)
          : 0,
      nearbyVehiclePrompt:
        !this.activeVehicle && this.phase === 'combat'
          ? (() => {
              const nv = this.findNearbyVehicle();
              if (!nv) return null;
              const vMax = nv.kind === 'surfboard' ? 1 : nv.kind === 'motorcycle' ? 2 : 4;
              const occupants = nv.seats.slice(0, vMax).filter(Boolean).length;
              return {
                vehicleId: nv.id,
                kind: nv.kind ?? 'jeep',
                canDrive: nv.seats[0] === null,
                canPassenger: vMax > 1 && nv.seats.slice(1, vMax).some((s) => s === null),
                occupants,
                maxSeats: vMax,
                full: occupants >= vMax,
              };
            })()
          : null,
      vehicleToast: this.vehicleToast,
      altitude: Math.max(0, Math.round(this.playerY - gy)),
      skillActive: this.skillActive,
      skillCooldownLeft: Math.ceil(this.skillCooldownLeft),
      skillMaxCooldown: (CHARACTERS[this.lobbyCharacterId] || CHARACTERS.kael).skillCooldown,
      playerX: this.playerX,
      playerZ: this.playerZ,
      playerYaw: this.camYaw,
      planeX: this.planeModel ? this.planeModel.group.position.x : 0,
      planeZ: this.planeModel ? this.planeModel.group.position.z : 0,
      planeYaw: this.planeYaw,
      canJumpFromPlane:
        this.phase === 'plane' &&
        this.planeCountdown <= 0 &&
        this.kuramaPhase !== 'cutscene' &&
        this.planeProgress >= 0.08 &&
        this.planeProgress < 0.92,
      nearbyPrompt: this.findNearbyPrompt(),
      safeZone: {
        phase: this.zonePhaseIdx + 1,
        currentX: this.zoneCurrentX,
        currentZ: this.zoneCurrentZ,
        currentRadius: this.zoneCurrentR,
        targetX: this.zoneTargetX,
        targetZ: this.zoneTargetZ,
        targetRadius: this.zoneTargetR,
        timeRemaining: Math.max(0, Math.ceil(this.zoneTimer)),
        isShrinking: this.zoneShrinking,
        outsideZone,
      },
      killFeed: this.killFeed,
      minimapBlips: blips,
      soundIndicators:
        this.phase === 'combat' && this.settings.soundVisualizer !== false
          ? this.buildHudSoundIndicators()
          : [],
      pointerLocked: this.pointerLocked,
      crosshairSpread:
        (this.isAiming ? 4 : 12) +
        (this.playerSpeed > 4 ? 8 : 0) +
        this.recoilAmount * 14 -
        (this.isProne ? 6 : this.isCrouching ? 4 : 0),
      crosshairOnTarget: this.aimOnTarget,
      damageFlash: this.damageFlash,
      outsideGasFlash: outsideZone && this.phase === 'combat' ? 1 : 0,
      hitMarker: {
        active: this.hitMarkerState.active,
        isHeadshot: this.hitMarkerState.isHeadshot,
        isKill: this.hitMarkerState.isKill,
        key: this.hitMarkerState.key,
      },
      matchDuration: this.matchDuration,
      placement: aliveCount,
      killerName: this.killerName,
      mapId: this.mapId,
      matchMode: this.matchMode,
      teamSize: this.teamSize,
      gladiatorArenaId: this.gladiatorArenaId,
      squadMembers,
      gladiatorsRound:
        this.matchMode === 'gladiadores'
          ? {
              round: this.gladRound,
              maxRounds: this.gladMaxRounds,
              playerWins: this.gladPlayerWins,
              enemyWins: this.gladEnemyWins,
              roundCountdown: Math.ceil(this.gladRoundCountdown),
              roundBanner: this.gladRoundBanner,
              arenaId: this.gladiatorArenaId,
              arenaName: GLADIATOR_ARENAS.find((a) => a.id === this.gladiatorArenaId)?.name || 'Coliseu Tático',
            }
          : undefined,
      trainingStats:
        this.matchMode === 'treinamento'
          ? {
              lastDamage: this.trainingLastDamage,
              dps: Math.round(
                this.trainingDamageWindow.reduce((sum, e) => sum + e.dmg, 0) / 3.0
              ),
              totalHits: this.trainingTotalHits,
              rangeZone:
                this.playerX < -15 && Math.abs(this.playerZ) < 14
                  ? 'Piscina Tática'
                  : this.playerZ < -12
                  ? 'Estande de Tiro'
                  : this.playerX > 18
                  ? 'Pista de Grau'
                  : 'Zona de Combate',
            }
          : undefined,
      isStreetView: this.isStreetView,
      gold: this.gold,
      planeCountdown: Math.ceil(this.planeCountdown),
      inPlaneCount:
        this.bots.filter((b) => b.alive && b.inPlane).length +
        (this.phase === 'plane' ? 1 : 0) +
        Array.from(this.remotePlayers.values()).filter((r) => r.alive && r.phase === 'plane').length,
      cakesAvailable: this.phase === 'plane' ? this.playerCakesAvailable : 0,
      cakesOpened: this.playerCakesOpened,
      cakeNotifications: this.phase === 'plane' ? this.planeCakeNotifications : [],
      cakeRewardBanner: this.lastCakeRewardBanner
        ? { id: this.lastCakeRewardBanner.id, rewards: this.lastCakeRewardBanner.rewards }
        : null,
      chestRewardBanner: this.lastChestRewardBanner
        ? {
            id: this.lastChestRewardBanner.id,
            title: this.lastChestRewardBanner.title,
            rewards: this.lastChestRewardBanner.rewards,
          }
        : null,
      busMusicPlaying: this.phase === 'plane',
      isDowned: this.isDowned,
      downedHp: Math.ceil(this.downedHp),
      downedMaxHp: this.downedMaxHp,
      reviveProgress: this.reviveProgress,
      squadHelpRequested: this.squadHelpRequested,
      squadHelpStatus: this.squadHelpStatus,
      chancesLeft: this.chancesLeft,
      maxChances: this.maxChances,
      novoFuturoCount: this.novoFuturoCount,
      isVendingOpen: this.isVendingOpen,
      vendingItems: this.isVendingOpen ? this.buildVendingItems() : [],
      finisherPulse: this.finisherPulse,
      isExecutingFinisher: this.finisherTimer > 0,
      finisherWeaponId: this.finisherWeaponId,
      finisherTargetName: this.finisherTargetName,
      finisherInWater: this.finisherInWater,
      hasJetpack: this.hasJetpack,
      jetpackFuel: Math.round(this.jetpackFuel),
      jetpackActive: this.jetpackActive,
      isSwimming: this.isSwimming,
      kuramaCutsceneActive: this.kuramaPhase === 'cutscene',
      kuramaAttackActive: this.kuramaPhase === 'attack',
      planeSmoking: this.planeSmoking,
      skillCutsceneActive: this.skillCutsceneTimer > 0,
      skillCutsceneTitle: this.skillCutsceneChar ? CHARACTERS[this.skillCutsceneChar].skillName : undefined,
    };

    this.callbacks.onHudUpdate(snapshot);
  }

  public captureFrameDataUrl(): string | null {
    if (this.disposed) return null;
    try {
      this.renderer.render(this.scene, this.camera);
      return this.renderer.domElement.toDataURL('image/png');
    } catch {
      return null;
    }
  }

  private getSpatialAudioPan(worldX: number, worldZ: number): number {
    const dx = worldX - this.playerX;
    const dz = worldZ - this.playerZ;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.25) return 0;
    const rightDist = dx * -Math.cos(this.camYaw) + dz * Math.sin(this.camYaw);
    return THREE.MathUtils.clamp(rightDist / dist, -1, 1);
  }

  private getFootstepSurface(x: number, y: number, z: number): FootstepSurface {
    if (this.phase === 'plane') return 'metal';
    if (this.isSwimming || (this.getWaterLevel() > -500 && y < this.getWaterLevel() + 0.08)) return 'water';
    if (this.matchMode === 'gladiadores' || this.matchMode === 'treinamento') return 'concrete';
    if (this.mapId === 'bermuda2') {
      const gridY = bermuda2GridHeightAt(x, z);
      if (y > gridY + 0.55) return y > gridY + 3.2 ? 'wood' : 'concrete';
      if (y < -25.4) return 'sand';
      return 'grass';
    }
    if (this.world) {
      for (const box of this.world.colliders) {
        if (
          x >= box.minX - 0.15 &&
          x <= box.maxX + 0.15 &&
          z >= box.minZ - 0.15 &&
          z <= box.maxZ + 0.15 &&
          Math.abs(y - box.maxY) < 0.35
        ) {
          return box.maxY > 2.8 ? 'wood' : 'concrete';
        }
      }
    }
    if (y < 0.6) return 'sand';
    return 'grass';
  }

  private pushSoundIndicator(
    id: string,
    type: 'footstep' | 'gunshot' | 'explosion',
    worldX: number,
    worldZ: number,
    intensity: number,
    maxAge: number,
    isAlly = false
  ) {
    if (this.phase !== 'combat') return;
    const clampedIntensity = THREE.MathUtils.clamp(intensity, 0.18, 1);
    const existing = this.soundIndicators.find((s) => s.id === id && s.type === type);
    if (existing) {
      existing.worldX = worldX;
      existing.worldZ = worldZ;
      existing.age = 0;
      existing.maxAge = maxAge;
      existing.intensity = Math.max(existing.intensity * 0.6, clampedIntensity);
      existing.isAlly = isAlly;
      return;
    }
    this.soundIndicators.push({
      id,
      type,
      worldX,
      worldZ,
      age: 0,
      maxAge,
      intensity: clampedIntensity,
      isAlly,
    });
    if (this.soundIndicators.length > 14) {
      this.soundIndicators.sort((a, b) => b.intensity - a.intensity);
      this.soundIndicators.length = 14;
    }
  }

  private buildHudSoundIndicators(): HudSoundIndicator[] {
    if (this.soundIndicators.length === 0) return [];
    const sinY = Math.sin(this.camYaw);
    const cosY = Math.cos(this.camYaw);
    const out: HudSoundIndicator[] = [];
    for (const s of this.soundIndicators) {
      const dx = s.worldX - this.playerX;
      const dz = s.worldZ - this.playerZ;
      const distance = Math.hypot(dx, dz);
      if (distance < 0.4) continue;
      const forwardDist = dx * sinY + dz * cosY;
      const rightDist = dx * -cosY + dz * sinY;
      const angleDeg = (Math.atan2(rightDist, forwardDist) * 180) / Math.PI;
      const fade = 1 - (s.age / s.maxAge) * 0.72;
      out.push({
        id: s.id,
        type: s.type,
        angleDeg,
        intensity: THREE.MathUtils.clamp(s.intensity * fade, 0.12, 1),
        distance: Math.round(distance),
        isAlly: s.isAlly,
      });
    }
    return out;
  }

  private setupBermudaWeather(isSnowActive: boolean) {
    if (!isSnowActive) {
      if (this.rainParticles) {
        this.matchGroup.remove(this.rainParticles);
        this.rainParticles = null;
        this.rainPositions = null;
      }
      if (this.puddlesGroup) {
        this.matchGroup.remove(this.puddlesGroup);
        this.puddlesGroup = null;
      }
      return;
    }

    // Crisp Winter Christmas Sky & Soft Arctic Horizon Fog across all maps
    const isMobileWeather = this.settings.showTouchControls;
    this.scene.background = new THREE.Color(0x1f365c);
    this.scene.fog = new THREE.FogExp2(0x3a5a85, isMobileWeather ? 0.00072 : 0.00048);

    // Continuous Falling 3D Christmas Snowflakes around the player
    const snowCount = isMobileWeather ? 550 : 1400;
    const snowGeo = new THREE.BufferGeometry();
    const positions = new Float32Array(snowCount * 3);
    this.rainPositions = positions;

    for (let i = 0; i < snowCount; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 140;
      positions[i * 3 + 1] = Math.random() * 80;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 140;
    }
    snowGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const snowMat = new THREE.PointsMaterial({
      color: 0xf8fafc,
      size: 0.72,
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
    });

    const snowMesh = new THREE.Points(snowGeo, snowMat);
    this.rainParticles = snowMesh;
    this.matchGroup.add(snowMesh);
  }

  private updateRain(delta: number) {
    if (!this.rainParticles || !this.rainPositions) return;
    const positions = this.rainPositions;
    const count = positions.length / 3;
    const px = this.playerX;
    const pz = this.playerZ;
    const t = performance.now() * 0.0012;

    for (let i = 0; i < count; i++) {
      let y = positions[i * 3 + 1];
      y -= delta * (8.5 + (i % 5) * 1.4);
      positions[i * 3] += Math.sin(t + i * 0.37) * delta * 2.2;
      positions[i * 3 + 2] += Math.cos(t + i * 0.53) * delta * 1.8;
      if (y < -2) {
        y = 75;
        positions[i * 3] = (Math.random() - 0.5) * 135;
        positions[i * 3 + 2] = (Math.random() - 0.5) * 135;
      }
      positions[i * 3 + 1] = y;
    }
    this.rainParticles.geometry.attributes.position.needsUpdate = true;
    this.rainParticles.position.set(px, Math.max(0, this.playerY - 14), pz);
  }

  public dispose() {
    this.disposed = true;
    gameAudio.stopAnnouncer();
    gameAudio.stopAirborneWind();
    gameAudio.setChristmasMusic(false);
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.releasePointerLock();
    this.unlockGameKeys();
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('wheel', this.onWheel);
    window.removeEventListener('beforeunload', this.onBeforeUnload);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    document.removeEventListener('fullscreenchange', this.onFullscreenChange);
    if (this.contextLostTimerId !== null) {
      window.clearTimeout(this.contextLostTimerId);
      this.contextLostTimerId = null;
    }
    this.renderer.domElement.removeEventListener('click', this.onCanvasClick);
    this.renderer.domElement.removeEventListener('contextmenu', this.onContextMenu);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.onContextRestored);
    this.renderer.domElement.removeEventListener('touchstart', this.onCanvasTouchStart);
    this.renderer.domElement.removeEventListener('touchmove', this.onCanvasTouchMove);
    this.renderer.domElement.removeEventListener('touchend', this.onCanvasTouchEnd);
    this.clearEmoteParticles();
    this.confettiGeo.dispose();
    this.emoteStarGeo.dispose();
    this.emoteRingGeo.dispose();
    this.glooTex.dispose();
    this.contactShadowTex.dispose();
    this.envTexture?.dispose();
    this.tracerGeo.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
