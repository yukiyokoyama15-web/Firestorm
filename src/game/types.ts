export type GameScreen = 'splash' | 'auth' | 'lobby' | 'playing' | 'ended';

export type OnboardingStep = 'name' | 'password' | 'botcheck' | 'jump' | 'login';

export type MatchPhase = 'plane' | 'skydiving' | 'parachute' | 'combat' | 'ended';

export type CharacterId =
  | 'kael'
  | 'valk'
  | 'krono'
  | 'alok'
  | 'kelly'
  | 'hayato'
  | 'wukong'
  | 'rino'
  | 'goku'
  | 'naruto'
  | 'sasuke'
  | 'kakashi'
  | 'elgato'
  | 'boli'
  | 'hana';

export type ElGatoOutfitId =
  | 'classic'
  | 'empresario'
  | 'furia_claude'
  | 'cyber'
  | 'gala';

export interface ElGatoOutfitSpec {
  id: ElGatoOutfitId;
  name: string;
  badge: string;
  primaryColor: number;
  accentColor: number;
  pantsColor: number;
  bootColor: number;
  headsetColor: number;
  headsetGlow: number;
  previewHex: string;
  previewAccentHex: string;
}

export type WeaponId =
  | 'm4a1'
  | 'scar'
  | 'ak47'
  | 'ump'
  | 'groza'
  | 'mp40'
  | 'm1887'
  | 'awm'
  | 'desert'
  | 'g18'
  | 'katana'
  | 'marreta';

export type WeaponSkinId = 'default' | 'gold' | 'crimson' | 'cyberpunk' | 'lava' | 'ice';

export type GlooSkinId =
  | 'default'
  | 'inferno'
  | 'emerald'
  | 'gold'
  | 'cyberpunk'
  | 'lava'
  | 'ice'
  | 'purple'
  | 'rainbow'
  | 'matrix'
  | 'dragon'
  | 'skull';

export type EmoteId =
  | 'festa_estelar'
  | 'booyah_dance'
  | 'flex'
  | 'wave'
  | 'applause'
  | 'kungfu'
  | 'spin_jump'
  | 'laugh'
  | 'salute'
  | 'chicken_dance'
  | 'breakdance'
  | 'super_saiyan'
  | 'ninja_pose'
  | 'moonwalk';

export interface EmoteSpec {
  id: EmoteId;
  name: string;
  icon: string;
  description: string;
  duration: number;
  priceCoins?: number;
  isExclusive?: boolean;
  rarity?: 'raro' | 'epico' | 'lendario';
}

export interface GlooSkinSpec {
  id: GlooSkinId;
  name: string;
  wallColor: number;
  emissiveColor: number;
  frameColor: number;
  previewHex: string;
}

export type CarModelId = 'skyline_r34' | 'supra_mk4' | 'rx7_fd' | 'apex_hyper';

export type CarSkinId = string;

export type CarSkinPattern =
  | 'solid'
  | 'r34_stripes'
  | 'nismo_ztune'
  | 'panda_carbon'
  | 'supra_street'
  | 'rx7_drift'
  | 'hyper_neon';

export interface CarSkinSpec {
  id: string;
  carId: CarModelId;
  name: string;
  tagline: string;
  rarity: 'raro' | 'epico' | 'lendario';
  priceCoins: number;
  bodyColor: number;
  secondaryColor?: number;
  accentColor: number;
  rimColor: number;
  caliperColor: number;
  interiorColor?: number;
  metalness: number;
  roughness: number;
  clearcoat: number;
  iridescence?: number;
  carbonHood?: boolean;
  carbonRoof?: boolean;
  carbonWing?: boolean;
  underglowColor?: number;
  pattern: CarSkinPattern;
  plateText?: string;
  swatchGradient: string;
}

export interface CarModelSpec {
  id: CarModelId;
  name: string;
  shortName: string;
  subtitle: string;
  origin: string;
  year: string;
  engine: string;
  defaultSkinId: string;
  stats: {
    speed: number;
    accel: number;
    handling: number;
    armor: number;
  };
  maxFwdSpeed: number;
  accelRate: number;
  steerRate: number;
}

export interface EquippedCarConfig {
  carId: CarModelId;
  skinId: string;
}

export type DailyMissionType = 'play_matches' | 'kills' | 'damage' | 'booyah' | 'use_emote';

export interface DailyMission {
  id: string;
  type: DailyMissionType;
  title: string;
  description: string;
  target: number;
  progress: number;
  rewardCoins: number;
  rewardXp: number;
  claimed: boolean;
}

export interface DailyMissionsState {
  dateKey: string;
  coins: number;
  xp: number;
  missions: DailyMission[];
}

export type BotDifficulty = 'recruta' | 'veterano' | 'mestre';

export type MatchMode = 'classic' | 'blitz' | 'gladiadores' | 'treinamento';

export type TeamSize = 'solo' | 'duo' | 'squad';

export type MapId = 'bermuda2' | 'bermuda' | 'laguna' | 'metropole' | 'ruina' | 'sandbox';

export type GladiatorArenaId = 'coliseu' | 'fabrica' | 'deserto' | 'templo';

export interface CharacterConfig {
  id: CharacterId;
  name: string;
  title: string;
  skillName: string;
  skillDesc: string;
  skillType: 'active' | 'passive';
  skillCooldown: number;
  skillDuration: number;
  portraitUrl: string;
  primaryColor: number;
  accentColor: number;
  skinTone: number;
  hairColor: number;
}

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  category: 'AR' | 'SMG' | 'SG' | 'SR' | 'PISTOLA' | 'CORPO';
  damage: number;
  headshotMult: number;
  fireRate: number; // shots per second
  magSize: number;
  reloadTime: number;
  range: number;
  spread: number;
  pellets: number;
  zoomFov: number;
  isAuto: boolean;
  ammoType: 'AR' | 'SMG' | 'SG' | 'SR' | 'HG' | 'NONE';
  color: number;
  statBars: {
    damage: number;
    rate: number;
    range: number;
    accuracy: number;
  };
}

export interface EquippedWeapon {
  id: WeaponId;
  ammoInMag: number;
  reserveAmmo: number;
}

export type LootCategory =
  | 'weapon'
  | 'ammo'
  | 'medkit'
  | 'gloo'
  | 'grenade'
  | 'vest'
  | 'helmet'
  | 'backpack'
  | 'mushroom'
  | 'jetpack';

export interface LootPromptInfo {
  id: string;
  label: string;
  category: LootCategory | 'vehicle' | 'airdrop' | 'vending' | 'finisher' | 'chest';
  level?: number;
}

export interface KillFeedEntry {
  id: string;
  killer: string;
  victim: string;
  weapon: string;
  isHeadshot: boolean;
  isPlayerKiller: boolean;
  isPlayerVictim: boolean;
  timestamp: number;
}

export interface FloatingDamage {
  id: string;
  x: number;
  y: number;
  amount: number;
  isHeadshot: boolean;
}

export interface KillBannerEvent {
  id: string;
  kind: 'kill' | 'capa' | 'down';
  title: string;
  subtitle?: string;
  streak: number;
  isHeadshot: boolean;
}

export interface MinimapBlip {
  x: number;
  z: number;
  type: 'bot_fire' | 'airdrop' | 'vehicle' | 'crate' | 'ally' | 'vending' | 'chest';
  age: number;
}

export interface VendingShopItem {
  id: 'novo_futuro' | 'medkit' | 'gloo' | 'vest3' | 'groza' | 'awm' | 'revive_ally' | 'jetpack';
  name: string;
  description: string;
  price: number;
  badge?: string;
  disabled?: boolean;
  disabledReason?: string;
}

export interface HudSoundIndicator {
  id: string;
  type: 'footstep' | 'gunshot' | 'explosion';
  angleDeg: number;
  intensity: number;
  distance: number;
  isAlly?: boolean;
}

export interface SquadMemberHud {
  id: string;
  name: string;
  hp: number;
  maxHp: number;
  alive: boolean;
  kills: number;
  isLocal?: boolean;
}

export interface VoicePeerState {
  uid: string;
  name: string;
  muted: boolean;
  speaking: boolean;
  connected: boolean;
}

export interface SafeZoneSnapshot {
  phase: number;
  currentX: number;
  currentZ: number;
  currentRadius: number;
  targetX: number;
  targetZ: number;
  targetRadius: number;
  timeRemaining: number;
  isShrinking: boolean;
  outsideZone: boolean;
}

export interface POIInfo {
  name: string;
  x: number;
  z: number;
}

export interface HudSnapshot {
  phase: MatchPhase;
  hp: number;
  maxHp: number;
  ep: number;
  maxEp: number;
  vestLevel: number;
  vestDurability: number;
  helmetLevel: number;
  helmetDurability: number;
  backpackLevel: number;
  medkits: number;
  glooWalls: number;
  grenades: number;
  c4Count: number;
  activeC4Count: number;
  collapseBanner?: string | null;
  elevatorMenuOpen?: boolean;
  elevatorState?: {
    currentFloor: number;
    targetFloor: number;
    moving: boolean;
    altitude: number;
    floors: number;
  } | null;
  nearbyDoorLabel?: string | null;
  nearbyElevatorLabel?: string | null;
  buildState?: {
    active: boolean;
    piece: 'wall' | 'floor' | 'ramp' | 'roof' | 'rampas_es';
    material: 'wood' | 'iron' | 'steel';
    mats: {
      wood: number;
      iron: number;
      steel: number;
    };
    infinite: boolean;
    placedCount: number;
    canPlace: boolean;
  } | null;
  aliveCount: number;
  totalCombatants: number;
  kills: number;
  headshots: number;
  damageDealt: number;
  shotsFired: number;
  shotsHit: number;
  activeSlot: 0 | 1 | 2;
  weapons: [EquippedWeapon | null, EquippedWeapon | null, EquippedWeapon];
  isReloading: boolean;
  reloadProgress: number;
  isHealing: boolean;
  healProgress: number;
  isAiming: boolean;
  isSniperScope: boolean;
  isCrouching: boolean;
  isProne: boolean;
  isSprinting: boolean;
  isInVehicle: boolean;
  vehicleKind?: 'jeep' | 'supercar' | 'surfboard' | 'motorcycle' | 'plane' | null;
  vehicleSpeed: number;
  vehicleWheelie?: boolean;
  vehicleWheelieAngle?: number;
  vehicleSeatIndex?: number | null;
  vehicleOccupants?: number;
  vehicleMaxSeats?: number;
  nearbyVehiclePrompt?: {
    vehicleId: string;
    kind: 'jeep' | 'supercar' | 'surfboard' | 'motorcycle' | 'plane';
    canDrive: boolean;
    canPassenger: boolean;
    occupants: number;
    maxSeats: number;
    full: boolean;
  } | null;
  vehicleToast?: string | null;
  altitude: number;
  skillActive: boolean;
  skillCooldownLeft: number;
  skillMaxCooldown: number;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  planeX: number;
  planeZ: number;
  planeYaw: number;
  canJumpFromPlane: boolean;
  nearbyPrompt: LootPromptInfo | null;
  safeZone: SafeZoneSnapshot;
  killFeed: KillFeedEntry[];
  minimapBlips: MinimapBlip[];
  soundIndicators: HudSoundIndicator[];
  pointerLocked: boolean;
  crosshairSpread: number;
  crosshairOnTarget?: boolean;
  damageFlash: number;
  outsideGasFlash: number;
  hitMarker: { active: boolean; isHeadshot: boolean; isKill: boolean; key: number };
  matchDuration: number;
  placement: number;
  killerName: string | null;
  mapId: MapId;
  matchMode: MatchMode;
  teamSize: TeamSize;
  gladiatorArenaId?: GladiatorArenaId;
  squadMembers: SquadMemberHud[];
  gladiatorsRound?: {
    round: number;
    maxRounds: number;
    playerWins: number;
    enemyWins: number;
    roundCountdown: number;
    roundBanner: string | null;
    arenaId?: GladiatorArenaId;
    arenaName?: string;
  };
  trainingStats?: {
    lastDamage: number;
    dps: number;
    totalHits: number;
    rangeZone: string;
  };
  isStreetView: boolean;
  gold: number;
  planeCountdown: number;
  inPlaneCount: number;
  cakesAvailable: number;
  cakesOpened: number;
  cakeNotifications: Array<{ id: string; playerName: string; rewardText: string }>;
  cakeRewardBanner: { id: string; rewards: string[] } | null;
  chestRewardBanner?: { id: string; title: string; rewards: string[] } | null;
  busMusicPlaying: boolean;
  isDowned: boolean;
  downedHp: number;
  downedMaxHp: number;
  reviveProgress: number;
  squadHelpRequested: boolean;
  squadHelpStatus: string | null;
  chancesLeft: number;
  maxChances: number;
  novoFuturoCount: number;
  isVendingOpen: boolean;
  vendingItems: VendingShopItem[];
  finisherPulse: number;
  isExecutingFinisher: boolean;
  finisherWeaponId?: WeaponId | null;
  finisherTargetName?: string | null;
  finisherInWater?: boolean;
  hasJetpack: boolean;
  jetpackFuel: number;
  jetpackActive: boolean;
  isSwimming: boolean;
  kuramaCutsceneActive: boolean;
  kuramaAttackActive: boolean;
  planeSmoking: boolean;
  skillCutsceneActive: boolean;
  skillCutsceneTitle?: string | null;
}

export type AimMode = 'padrao' | 'precisa' | 'controle_total';

export interface GameSettings {
  sensitivity: number;
  autoLoot: boolean;
  soundEnabled: boolean;
  showTouchControls: boolean;
  fullscreen?: boolean;
  hudScale?: number;
  booyahDeathScale?: number;
  uiScale?: number;
  graphicsQuality?: 'suave' | 'padrao' | 'ultra';
  strictFovCulling?: boolean;
  j2PrimeMode?: boolean;
  soundVisualizer?: boolean;
  aimMode?: AimMode;
  battleHudLayout?: import('./battleHudLayout').BattleHudLayout;
}

export interface MatchResult {
  booyah: boolean;
  placement: number;
  totalCombatants: number;
  kills: number;
  headshots: number;
  damageDealt: number;
  survivalTime: number;
  accuracy: number;
  killerName: string | null;
  characterName: string;
  mapId: MapId;
  matchMode: MatchMode;
  teamSize?: TeamSize;
  gladiatorArenaId?: GladiatorArenaId;
  goldEarned: number;
  abandoned?: boolean;
}

export interface ServerUser {
  uid: string;
  numericId: string;
  provider: 'account' | 'guest' | 'google';
  name: string;
  avatarUrl: string;
  kills: number;
  booyahs: number;
  matches: number;
  damage: number;
  rankPoints: number;
  createdAt: number;
}

export interface FriendProfile {
  uid: string;
  numericId: string;
  name: string;
  avatarUrl: string;
  rankPoints: number;
  kills: number;
  booyahs: number;
  online: boolean;
  roomCode?: string | null;
  isFriend?: boolean;
  requestSent?: boolean;
  requestIncoming?: boolean;
}

export interface RoomInvite {
  id: string;
  fromUid: string;
  fromName: string;
  fromNumericId: string;
  roomId: string;
  roomCode: string;
  roomName: string;
  mode: MatchMode;
  teamSize: TeamSize;
  mapId: MapId;
  timestamp: number;
}

export interface ServerHealthInfo {
  ok: boolean;
  googleClientId: string;
  onlinePlayers: number;
  activeRooms: number;
}

export interface OnlineRoomSummary {
  id: string;
  code: string;
  name: string;
  mode: MatchMode;
  teamSize: TeamSize;
  difficulty: BotDifficulty;
  mapId: MapId;
  noBots?: boolean;
  status: 'waiting' | 'playing';
  isPublic: boolean;
  playerCount: number;
  maxPlayers: number;
}

export interface OnlineRoomPlayer {
  uid: string;
  numericId?: string;
  name: string;
  provider: 'account' | 'guest' | 'google';
  characterId: CharacterId;
  weaponId: WeaponId;
  skinId: WeaponSkinId;
  ready: boolean;
}

export interface RoomChatMessage {
  id: string;
  sender: string;
  text: string;
  timestamp: number;
}

export interface OnlineRoomDetail extends OnlineRoomSummary {
  hostUid: string | null;
  planeAngle?: number;
  zoneSeed?: number;
  matchToken?: string;
  useFirebaseP2P?: boolean;
  players: OnlineRoomPlayer[];
  chat: RoomChatMessage[];
}

export interface LeaderboardEntry {
  uid: string;
  numericId?: string;
  name: string;
  provider: 'account' | 'guest' | 'google';
  avatarUrl: string;
  kills: number;
  booyahs: number;
  matches: number;
  rankPoints: number;
}

export interface MatchStartPayload {
  mode: MatchMode;
  teamSize: TeamSize;
  difficulty: BotDifficulty;
  mapId: MapId;
  noBots?: boolean;
  hostUid?: string | null;
  botHostUid?: string | null;
  planeAngle: number;
  zoneSeed: number;
  matchToken?: string;
  players: Array<{
    uid: string;
    name: string;
    characterId: CharacterId;
    weaponId: WeaponId;
    skinId: WeaponSkinId;
  }>;
}

export interface RemotePlayerState {
  uid: string;
  name: string;
  characterId: CharacterId;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  phase: MatchPhase;
  weaponId: WeaponId;
  skinId?: WeaponSkinId;
  crouching: boolean;
  prone?: boolean;
  downed?: boolean;
  swimming?: boolean;
  aiming: boolean;
  speed: number;
  alive: boolean;
  hp: number;
  emoteId?: EmoteId | null;
  emoteTime?: number;
  vestLv?: number;
  helmetLv?: number;
  backpackLv?: number;
  vehicleId?: string | null;
  seatIndex?: number | null;
  cabinX?: number;
  cabinY?: number;
  cabinZ?: number;
}

export interface SyncedBotState {
  i: string;
  x: number;
  y: number;
  z: number;
  yw: number;
  hp: number;
  al: boolean;
  c: boolean;
  p: boolean;
  ip: boolean;
  a: boolean;
  d?: boolean;
  s?: boolean;
  w?: WeaponId;
}

export interface SyncedVehicleState {
  id: string;
  kind?: 'jeep' | 'supercar' | 'surfboard' | 'motorcycle' | 'plane';
  carId?: CarModelId;
  skinId?: CarSkinId;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  wheeliePitch?: number;
  hp: number;
  maxHp: number;
  maxSeats?: number;
  seats: [string | null, string | null, string | null, string | null];
}

export type SyncedBuildPieceType = 'wall' | 'floor' | 'ramp' | 'roof' | 'rampas_es';
export type SyncedBuildMaterial = 'wood' | 'iron' | 'steel';

export interface SyncedBuildPiece {
  id: string;
  type: SyncedBuildPieceType;
  material: SyncedBuildMaterial;
  gx: number;
  gy: number;
  gz: number;
  rotIdx: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  key: string;
}

export interface SyncedSandboxVehicle {
  id: string;
  kind: 'jeep' | 'supercar' | 'surfboard' | 'motorcycle' | 'plane';
  carId?: CarModelId;
  skinId?: CarSkinId;
  x: number;
  y: number;
  z: number;
  yaw: number;
  hp: number;
  maxHp: number;
}

export interface SyncedSandboxBuilding {
  id: string;
  name: string;
  x: number;
  z: number;
  baseY: number;
  width: number;
  depth: number;
  floors: number;
  floorHeight: number;
  style: 'tower' | 'apartment' | 'warehouse' | 'bunker' | 'watchtower';
  wallColor: number;
  accentColor: number;
}

export interface SyncedSandboxRamp {
  id: string;
  x: number;
  z: number;
  baseY: number;
  yaw: number;
  width: number;
  length: number;
  height: number;
}

export interface SyncedSandboxBarrelItem {
  id: string;
  x: number;
  y: number;
  z: number;
}
