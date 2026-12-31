/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { loadBattleHudLayout, saveBattleHudLayout } from './game/battleHudLayout';
import { AnimEditor3DModal } from './components/AnimEditor3DModal';
import { AuthOverlay } from './components/AuthOverlay';
import { BadAppleOverlay } from './components/BadAppleOverlay';
import { ClickBurstOverlay } from './components/ClickBurstOverlay';
import { Cutscene3DOverlay } from './components/Cutscene3DOverlay';
import { DailyMissionsModal } from './components/DailyMissionsModal';
import { ElGatoModal } from './components/ElGatoModal';
import { EmoteWheelModal } from './components/EmoteWheelModal';
import { FriendsModal } from './components/FriendsModal';
import { GameHUD } from './components/GameHUD';
import { GlobalUpdateOverlay } from './components/GlobalUpdateOverlay';
import { IPhoneInstallModal, OfflineIndicator } from './components/IPhoneInstallModal';
import { J2PrimeModal } from './components/J2PrimeModal';
import { LobbyUI } from './components/LobbyUI';
import { MatchmakingOverlay } from './components/MatchmakingOverlay';
import { MatchResultModal } from './components/MatchResultModal';
import { Promo2015Modal } from './components/Promo2015Modal';
import { isEmoteUnlocked, Shop3DScreen, ShopTab } from './components/Shop3DScreen';
import { SplashScreen } from './components/SplashScreen';
import { TrailerCodeModal } from './components/TrailerCodeModal';
import { PoolShortsModal } from './components/PoolShortsModal';
import { ToonShortsModal } from './components/ToonShortsModal';
import { ToonShortCode } from './game/toonShortsData';
import { TrailerExportModal } from './components/TrailerExportModal';
import { WorldMapModal } from './components/WorldMapModal';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from './firebase';
import { gameAudio } from './game/audio';
import { loadElGatoOutfit, saveElGatoOutfit } from './game/constants';
import { loadEquippedCar, saveEquippedCar } from './game/carCatalog';
import { detectIOSDevice, IPHONE_PROFILES, loadIPhoneProfile } from './game/iosCompat';
import { loadJ2PrimeMode, saveJ2PrimeMode } from './game/j2Prime';
import { CutsceneState } from './game/cutscene';
import {
  checkForGlobalUpdate,
  fetchLocalManifest,
  fetchRemoteManifest,
  getActiveLiveUpdateBaseUrl,
  getDesktopBridge,
} from './game/liveUpdate';
import { FirestormEngine } from './game/engine';
import {
  calcRpDelta,
  createFirebaseRoom,
  ensureDefaultFirebaseRooms,
  ensureFirebaseProfile,
  ensurePersonalFirebaseRoom,
  fetchFirebaseFriends,
  fetchFirebaseRoomById,
  fetchFirebaseRooms,
  joinFirebaseRoom,
  leaveFirebaseRoom,
  loginAsFirebaseGuest,
  logoutFromFirebase,
  recordFirebaseMatchResult,
  resetFirebaseRoomToWaiting,
  respondFirebaseRoomInvite,
  sendFirebaseRoomChat,
  startFirebaseRoomMatch,
  subscribeFirebaseInvites,
  subscribeFirebaseRoom,
  subscribeFirebaseRooms,
  touchFirebaseProfilePresence,
  updateFirebaseMemberLoadout,
  updateFirebaseNickname,
  updateFirebaseRoomSettings,
} from './game/firebaseBackend';
import { firebaseP2P } from './game/firebaseP2P';
import {
  addCoins,
  claimMissionReward,
  loadMissionsState,
  recordEmoteMission,
  recordMatchMissions,
  spendCoins,
} from './game/missions';
import { onlineClient } from './game/network';
import { TeamVoiceChat, VoiceChatSnapshot } from './game/voiceChat';
import {
  BotDifficulty,
  CharacterId,
  DailyMissionsState,
  ElGatoOutfitId,
  EmoteId,
  EmoteSpec,
  EquippedCarConfig,
  FloatingDamage,
  GameScreen,
  GameSettings,
  GladiatorArenaId,
  GlooSkinId,
  HudSnapshot,
  KillBannerEvent,
  MapId,
  MatchMode,
  MatchResult,
  MatchStartPayload,
  OnboardingStep,
  OnlineRoomDetail,
  OnlineRoomSummary,
  RoomChatMessage,
  RoomInvite,
  ServerHealthInfo,
  ServerUser,
  TeamSize,
  WeaponId,
  WeaponSkinId,
} from './game/types';

const delay = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

const GUEST_RP_STORAGE_KEY = 'fsr_guest_rp_v1';
const GUEST_USER_STORAGE_KEY = 'fsr_guest_user_v1';

function loadGuestRp(): number {
  try {
    const raw = localStorage.getItem(GUEST_RP_STORAGE_KEY);
    if (raw) {
      const n = Number(raw);
      if (Number.isFinite(n) && n >= 0) return Math.round(n);
    }
  } catch {
    // ignore storage errors
  }
  return 1000;
}

function saveGuestRp(rp: number) {
  try {
    localStorage.setItem(GUEST_RP_STORAGE_KEY, String(Math.max(0, Math.round(rp))));
  } catch {
    // ignore storage errors
  }
}

function saveGuestUser(guest: ServerUser) {
  try {
    localStorage.setItem(GUEST_USER_STORAGE_KEY, JSON.stringify(guest));
  } catch {
    // ignore storage errors
  }
}

function loadOrCreateGuestUser(): ServerUser {
  try {
    const raw = localStorage.getItem(GUEST_USER_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ServerUser>;
      if (
        parsed &&
        typeof parsed.uid === 'string' &&
        parsed.uid.startsWith('guest_local_') &&
        typeof parsed.name === 'string'
      ) {
        return {
          uid: parsed.uid,
          numericId: typeof parsed.numericId === 'string' ? parsed.numericId : '900001',
          provider: 'guest',
          name: parsed.name,
          avatarUrl: typeof parsed.avatarUrl === 'string' ? parsed.avatarUrl : '',
          kills: typeof parsed.kills === 'number' ? parsed.kills : 0,
          booyahs: typeof parsed.booyahs === 'number' ? parsed.booyahs : 0,
          matches: typeof parsed.matches === 'number' ? parsed.matches : 0,
          damage: typeof parsed.damage === 'number' ? parsed.damage : 0,
          rankPoints: loadGuestRp(),
          createdAt: typeof parsed.createdAt === 'number' ? parsed.createdAt : Date.now(),
        };
      }
    }
  } catch {
    // ignore storage errors
  }
  const suffix = String(Math.floor(1000 + Math.random() * 9000));
  const guest: ServerUser = {
    uid: `guest_local_${Date.now().toString(36)}_${suffix}`,
    numericId: `9${suffix}${Math.floor(10 + Math.random() * 89)}`,
    provider: 'guest',
    name: `Convidado_${suffix}`,
    avatarUrl: '',
    kills: 0,
    booyahs: 0,
    matches: 0,
    damage: 0,
    rankPoints: loadGuestRp(),
    createdAt: Date.now(),
  };
  saveGuestUser(guest);
  return guest;
}

const detectMobileDevice = (): boolean => {
  if (typeof window === 'undefined') return false;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const hasTouch = 'ontouchstart' in window || (navigator.maxTouchPoints ?? 0) > 0;
  return coarse || (hasTouch && window.innerWidth <= 1024);
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<FirestormEngine | null>(null);

  const [screen, setScreen] = useState<GameScreen>('splash');
  const [selectedChar, setSelectedChar] = useState<CharacterId>('kael');
  const [elGatoOutfit, setElGatoOutfit] = useState<ElGatoOutfitId>(() => loadElGatoOutfit());
  const [selectedWeapon, setSelectedWeapon] = useState<WeaponId>('m4a1');
  const [selectedSkin, setSelectedSkin] = useState<WeaponSkinId>('default');
  const [selectedGlooSkin, setSelectedGlooSkin] = useState<GlooSkinId>(() => {
    try {
      const saved = localStorage.getItem('fsr_gloo_skin') as GlooSkinId | null;
      return saved || 'default';
    } catch {
      return 'default';
    }
  });
  const [equippedCar, setEquippedCar] = useState<EquippedCarConfig>(() => loadEquippedCar());
  const [difficulty, setDifficulty] = useState<BotDifficulty>('veterano');
  const [noBots, setNoBots] = useState(false);
  const [matchMode, setMatchMode] = useState<MatchMode>('classic');
  const [teamSize, setTeamSize] = useState<TeamSize>('solo');
  const [selectedMap, setSelectedMap] = useState<MapId>('bermuda2');
  const [selectedGladiatorArena, setSelectedGladiatorArena] = useState<GladiatorArenaId>('coliseu');
  const [showWorldMap, setShowWorldMap] = useState(false);
  const [showFriends, setShowFriends] = useState(false);
  const [showShop, setShowShop] = useState(false);
  const [shopInitialTab, setShopInitialTab] = useState<ShopTab>('exclusive_emotes');
  const [shopInitialEmote, setShopInitialEmote] = useState<EmoteId>('breakdance');
  const [showMissions, setShowMissions] = useState(false);
  const [showEmotes, setShowEmotes] = useState(false);
  const [emoteToast, setEmoteToast] = useState<string | null>(null);
  const emoteToastTimerRef = useRef<number | null>(null);
  const [missionsState, setMissionsState] = useState<DailyMissionsState>(() => loadMissionsState());
  const [showTrailerModal, setShowTrailerModal] = useState(false);
  const [trailerInitialTab, setTrailerInitialTab] = useState<'video' | 'poster' | 'christmas'>('video');
  const [showBadApple, setShowBadApple] = useState(false);
  const [showPromo2015, setShowPromo2015] = useState(false);
  const [showElGato, setShowElGato] = useState(false);
  const [showTrailerCode, setShowTrailerCode] = useState(false);
  const [showPoolCode, setShowPoolCode] = useState(false);
  const [toonShortCode, setToonShortCode] = useState<ToonShortCode | null>(null);
  const [showAnimEditor, setShowAnimEditor] = useState(false);
  const [showIPhoneInstall, setShowIPhoneInstall] = useState(false);
  const [showJ2PrimeModal, setShowJ2PrimeModal] = useState(false);
  const [splashTheme, setSplashTheme] = useState<'christmas' | 'classic'>('christmas');
  const [globalUpdate, setGlobalUpdate] = useState<{
    active: boolean;
    progress: number;
    statusText: string;
    finished: boolean;
    buildLabel: string;
  }>({
    active: false,
    progress: 0,
    statusText: 'Verificando atualização...',
    finished: false,
    buildLabel: '',
  });
  const handledUpdateBuildIdRef = useRef<string>('');
  const globalUpdateRunningRef = useRef(false);
  const [settings, setSettings] = useState<GameSettings>(() => {
    const isMobile = detectMobileDevice();
    let savedQuality: GameSettings['graphicsQuality'] = isMobile ? 'suave' : 'padrao';
    try {
      const raw = localStorage.getItem('fsr_graphics_quality');
      if (raw === 'suave' || raw === 'padrao' || raw === 'ultra') {
        savedQuality = raw;
      }
    } catch {}
    let savedAimMode: GameSettings['aimMode'] = 'padrao';
    try {
      const rawAim = localStorage.getItem('fsr_aim_mode');
      if (rawAim === 'padrao' || rawAim === 'precisa' || rawAim === 'controle_total') {
        savedAimMode = rawAim;
      }
    } catch {}
    let savedStrictFov: boolean = isMobile || /Android/i.test(navigator.userAgent || '');
    try {
      const rawFov = localStorage.getItem('fsr_strict_fov');
      if (rawFov === 'true') savedStrictFov = true;
      else if (rawFov === 'false') savedStrictFov = false;
    } catch {}
    const isJ2Prime = loadJ2PrimeMode();
    if (isJ2Prime) {
      savedQuality = 'suave';
      savedStrictFov = true;
    }
    return {
      sensitivity: 1.0,
      autoLoot: true,
      soundEnabled: true,
      showTouchControls: isMobile || isJ2Prime,
      graphicsQuality: savedQuality,
      strictFovCulling: savedStrictFov,
      j2PrimeMode: isJ2Prime,
      hudScale: 1.0,
      uiScale: 1.0,
      aimMode: savedAimMode,
      battleHudLayout: loadBattleHudLayout(),
    };
  });
  const initialSettingsRef = useRef(settings);

  // Online Server State
  const [serverHealth, setServerHealth] = useState<ServerHealthInfo | null>(null);
  const [user, setUser] = useState<ServerUser | null>(null);
  const [wsConnected, setWsConnected] = useState<boolean>(false);
  const [p2pPeerCount, setP2pPeerCount] = useState<number>(0);
  const [rooms, setRooms] = useState<OnlineRoomSummary[]>([]);
  const [activeRoom, setActiveRoom] = useState<OnlineRoomDetail | null>(null);
  const [chatMessages, setChatMessages] = useState<RoomChatMessage[]>([]);
  const [roomError, setRoomError] = useState<string | null>(null);
  const [friendRequestCount, setFriendRequestCount] = useState(0);
  const [pendingInvite, setPendingInvite] = useState<RoomInvite | null>(null);

  // Matchmaking Loading State
  const [isMatchmaking, setIsMatchmaking] = useState(false);
  const [mmStage, setMmStage] = useState<'scanning' | 'joining' | 'launching'>('scanning');
  const [mmStatus, setMmStatus] = useState('Conectando ao servidor...');
  const [mmRoomsFound, setMmRoomsFound] = useState(0);
  const [mmMatchedRoom, setMmMatchedRoom] = useState<OnlineRoomSummary | null>(null);
  const matchmakingTokenRef = useRef(0);

  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [floatingDamages, setFloatingDamages] = useState<FloatingDamage[]>([]);
  const [killBanner, setKillBanner] = useState<KillBannerEvent | null>(null);
  const killBannerTimerRef = useRef<number | null>(null);
  const [matchResult, setMatchResult] = useState<MatchResult | null>(null);
  const [lastRpDelta, setLastRpDelta] = useState<number | null>(null);
  const [lastPrevRp, setLastPrevRp] = useState<number | null>(null);
  const [isCutsceneActive, setIsCutsceneActive] = useState(false);
  const [cutsceneState, setCutsceneState] = useState<CutsceneState | null>(null);
  const [engineError, setEngineError] = useState<string | null>(null);
  const [engineContextLost, setEngineContextLost] = useState(false);
  const [engineKey, setEngineKey] = useState(0);
  const [splashLoadingPct, setSplashLoadingPct] = useState<number | null>(null);
  const splashLoadingTimerRef = useRef<number | null>(null);
  const [onboardingStep, setOnboardingStep] = useState<OnboardingStep>('name');
  const voiceRef = useRef<TeamVoiceChat | null>(null);
  const [voiceState, setVoiceState] = useState<VoiceChatSnapshot | null>(null);

  const screenRef = useRef<GameScreen>(screen);
  const selectedCharRef = useRef<CharacterId>(selectedChar);
  const selectedWeaponRef = useRef<WeaponId>(selectedWeapon);
  const selectedSkinRef = useRef<WeaponSkinId>(selectedSkin);
  const selectedGladiatorArenaRef = useRef<GladiatorArenaId>(selectedGladiatorArena);
  const wsConnectedRef = useRef<boolean>(wsConnected);
  const serverHealthRef = useRef<ServerHealthInfo | null>(serverHealth);
  const roomsRef = useRef<OnlineRoomSummary[]>(rooms);
  const userRef = useRef<ServerUser | null>(user);
  const activeRoomRef = useRef<OnlineRoomDetail | null>(activeRoom);
  const fbRoomUnsubRef = useRef<(() => void) | null>(null);
  const lastFirebaseMatchTokenRef = useRef<string>('');
  const lastSyncedLoadoutRef = useRef<string>('');
  const launchOnlineMatchRef = useRef<(payload: MatchStartPayload) => Promise<void>>(async () => {});
  screenRef.current = screen;
  selectedCharRef.current = selectedChar;
  selectedWeaponRef.current = selectedWeapon;
  selectedSkinRef.current = selectedSkin;
  selectedGladiatorArenaRef.current = selectedGladiatorArena;
  wsConnectedRef.current = wsConnected;
  serverHealthRef.current = serverHealth;
  roomsRef.current = rooms;
  userRef.current = user;
  activeRoomRef.current = activeRoom;

  const detachFirebaseRoomSubscription = useCallback(() => {
    fbRoomUnsubRef.current?.();
    fbRoomUnsubRef.current = null;
  }, []);

  const attachFirebaseRoomSubscription = useCallback(
    (summary: OnlineRoomSummary) => {
      detachFirebaseRoomSubscription();
      const currentUser = userRef.current;
      const initialPlayers = currentUser
        ? [
            {
              uid: currentUser.uid,
              numericId: currentUser.numericId,
              name: currentUser.name,
              provider: currentUser.provider,
              characterId: selectedCharRef.current,
              weaponId: selectedWeaponRef.current,
              skinId: selectedSkinRef.current,
              ready: true,
            },
          ]
        : [];
      setActiveRoom({
        ...summary,
        hostUid: currentUser?.uid || null,
        useFirebaseP2P: true,
        players: initialPlayers,
        playerCount: Math.max(summary.playerCount, initialPlayers.length),
        chat: [],
      });
      setChatMessages([]);
      let initialSnapshotChecked = false;
      fbRoomUnsubRef.current = subscribeFirebaseRoom(summary.id, (detail, chat) => {
        const prev = activeRoomRef.current;
        const base: OnlineRoomDetail =
          prev && prev.id === summary.id
            ? prev
            : {
                ...summary,
                hostUid: currentUser?.uid || null,
                useFirebaseP2P: true,
                players: initialPlayers,
                chat: [],
              };
        const nextPlayers = detail.players && detail.players.length > 0 ? detail.players : base.players;
        const nextRoom: OnlineRoomDetail = {
          ...base,
          ...detail,
          id: summary.id,
          useFirebaseP2P: true,
          players: nextPlayers,
          playerCount: Math.max(nextPlayers.length, Number(detail.playerCount) || 0),
          chat,
        };

        const prevPlayersSig = (base.players || [])
          .map((p) => `${p.uid}:${p.name}:${p.characterId}:${p.weaponId}:${p.skinId}:${p.ready ? 1 : 0}`)
          .join('|');
        const nextPlayersSig = nextPlayers
          .map((p) => `${p.uid}:${p.name}:${p.characterId}:${p.weaponId}:${p.skinId}:${p.ready ? 1 : 0}`)
          .join('|');
        const prevChatSig = (base.chat || []).map((m) => m.id).join(',');
        const nextChatSig = chat.map((m) => m.id).join(',');

        const roomChanged =
          !prev ||
          prev.id !== nextRoom.id ||
          prev.hostUid !== nextRoom.hostUid ||
          prev.mode !== nextRoom.mode ||
          prev.teamSize !== nextRoom.teamSize ||
          prev.difficulty !== nextRoom.difficulty ||
          prev.mapId !== nextRoom.mapId ||
          Boolean(prev.noBots) !== Boolean(nextRoom.noBots) ||
          prev.status !== nextRoom.status ||
          prev.playerCount !== nextRoom.playerCount ||
          prev.matchToken !== nextRoom.matchToken ||
          prevPlayersSig !== nextPlayersSig ||
          prevChatSig !== nextChatSig;

        if (roomChanged) {
          activeRoomRef.current = nextRoom;
          setActiveRoom(nextRoom);
        }

        if (detail.mode) setMatchMode((cur) => (cur === detail.mode ? cur : detail.mode!));
        if (detail.teamSize) setTeamSize((cur) => (cur === detail.teamSize ? cur : detail.teamSize!));
        if (detail.difficulty) setDifficulty((cur) => (cur === detail.difficulty ? cur : detail.difficulty!));
        if (typeof detail.noBots === 'boolean') setNoBots((cur) => (cur === detail.noBots ? cur : detail.noBots!));
        if (detail.mapId) setSelectedMap((cur) => (cur === detail.mapId ? cur : detail.mapId!));
        if (prevChatSig !== nextChatSig) {
          setChatMessages(chat);
        }

        // Ignore a pre-existing stale 'playing' matchToken on initial room attachment;
        // only launch when a host triggers a fresh match transition after we joined.
        if (!initialSnapshotChecked && detail.status) {
          initialSnapshotChecked = true;
          if (detail.status === 'playing' && detail.matchToken) {
            lastFirebaseMatchTokenRef.current = detail.matchToken;
            return;
          }
        }

        if (
          nextRoom.status === 'playing' &&
          nextRoom.matchToken &&
          nextRoom.matchToken !== lastFirebaseMatchTokenRef.current &&
          screenRef.current !== 'playing' &&
          !wsConnectedRef.current
        ) {
          lastFirebaseMatchTokenRef.current = nextRoom.matchToken;
          const me = userRef.current;
          const mappedPlayers = nextRoom.players.map((p) => ({
            uid: p.uid,
            name: p.name,
            characterId: p.characterId,
            weaponId: p.weaponId,
            skinId: p.skinId,
          }));
          if (me && !mappedPlayers.some((p) => p.uid === me.uid)) {
            mappedPlayers.push({
              uid: me.uid,
              name: me.name,
              characterId: selectedCharRef.current,
              weaponId: selectedWeaponRef.current,
              skinId: selectedSkinRef.current,
            });
          }
          void launchOnlineMatchRef.current({
            mode: nextRoom.mode,
            teamSize: nextRoom.teamSize || 'solo',
            difficulty: nextRoom.difficulty,
            mapId: nextRoom.mapId,
            noBots: Boolean(nextRoom.noBots),
            hostUid: nextRoom.hostUid || mappedPlayers[0]?.uid || me?.uid || null,
            botHostUid: nextRoom.hostUid || mappedPlayers[0]?.uid || me?.uid || null,
            planeAngle: typeof nextRoom.planeAngle === 'number' ? nextRoom.planeAngle : 0,
            zoneSeed: typeof nextRoom.zoneSeed === 'number' ? nextRoom.zoneSeed : 424242,
            matchToken: nextRoom.matchToken,
            players: mappedPlayers,
          });
        }
      });
    },
    [detachFirebaseRoomSubscription]
  );

  const refreshRooms = useCallback(async () => {
    try {
      if (!auth.currentUser) {
        return [];
      }
      const fbList = await fetchFirebaseRooms();
      setRooms(fbList);
      return fbList;
    } catch {
      return [];
    }
  }, []);

  const refreshFriendCount = useCallback(async () => {
    try {
      if (auth.currentUser) {
        const data = await fetchFirebaseFriends();
        setFriendRequestCount(data.incoming.length);
        return;
      }
    } catch {
      // fall through
    }
    try {
      const data = await onlineClient.fetchFriends();
      setFriendRequestCount(data.incoming.length);
    } catch {
      // ignore if unauthenticated
    }
  }, []);

  const launchOnlineMatch = useCallback(async (payload: MatchStartPayload) => {
    const token = ++matchmakingTokenRef.current;
    if (payload.mapId === 'bermuda2' && payload.mode !== 'gladiadores' && payload.mode !== 'treinamento' && engineRef.current) {
      setIsMatchmaking(true);
      setMmStage('launching');
      setMmStatus('Carregando mapa 3D Bermuda #2...');
      try {
        await engineRef.current.preloadMap('bermuda2', (pct) => {
          if (matchmakingTokenRef.current === token) {
            setMmStatus(`Carregando mapa 3D Bermuda #2 (${pct}%)...`);
          }
        });
      } catch {
        if (matchmakingTokenRef.current === token) {
          setMmStatus('Usando mapa 3D Bermudas otimizado...');
        }
      }
      if (matchmakingTokenRef.current !== token) return;
    }
    setIsMatchmaking(false);
    setMatchResult(null);
    setLastRpDelta(null);
    setFloatingDamages([]);
    setKillBanner(null);
    setScreen('playing');
    const useWs = wsConnectedRef.current;
    const bridge = useWs
      ? onlineClient.createMatchBridge(payload)
      : firebaseP2P.createMatchBridge(payload);
    if (bridge) {
      if (!voiceRef.current) {
        voiceRef.current = new TeamVoiceChat((snap) => setVoiceState(snap));
      }
      voiceRef.current.startSession(bridge.myUid, useWs ? onlineClient : firebaseP2P);
    } else {
      voiceRef.current?.stopSession();
      setVoiceState(null);
    }
    engineRef.current?.setGladiatorArena(selectedGladiatorArenaRef.current);
    engineRef.current?.startMatch(
      selectedCharRef.current,
      selectedSkinRef.current,
      payload.difficulty,
      payload.mode,
      bridge,
      payload.mapId,
      payload.teamSize || 'solo',
      Boolean(payload.noBots)
    );
  }, []);

  launchOnlineMatchRef.current = launchOnlineMatch;

  useEffect(() => {
    let unsubInvites: (() => void) | null = null;
    let unsubRooms: (() => void) | null = null;
    let presenceTimer: number | null = null;
    let firebaseLobbyStartedForUid: string | null = null;

    const activateFirebaseLobby = async (profile: ServerUser) => {
      if (!auth.currentUser) return;
      if (firebaseLobbyStartedForUid === profile.uid && activeRoomRef.current?.useFirebaseP2P) {
        return;
      }
      firebaseLobbyStartedForUid = profile.uid;
      void touchFirebaseProfilePresence();
      if (presenceTimer !== null) window.clearInterval(presenceTimer);
      presenceTimer = window.setInterval(() => {
        if (auth.currentUser && (typeof document === 'undefined' || document.visibilityState === 'visible')) {
          void touchFirebaseProfilePresence();
        }
      }, 90_000);

      await ensureDefaultFirebaseRooms(profile.name);
      const [list, personalRoom] = await Promise.all([
        refreshRooms(),
        ensurePersonalFirebaseRoom(profile.name),
      ]);
      unsubRooms?.();
      unsubRooms = subscribeFirebaseRooms((fbList) => {
        setRooms(fbList);
      });
      const defaultRoom = personalRoom || list.find((r) => r.id === 'br-bermuda2-1') || list[0];
      if (defaultRoom && !activeRoomRef.current) {
        try {
          await joinFirebaseRoom(defaultRoom.id, {
            name: profile.name,
            avatarUrl: profile.avatarUrl,
            characterId: selectedCharRef.current,
            weaponId: selectedWeaponRef.current,
            skinId: selectedSkinRef.current,
          });
          attachFirebaseRoomSubscription(defaultRoom);
        } catch {
          // room list still remains visible if join fails
        }
      }
      void refreshFriendCount();
      if (!auth.currentUser.isAnonymous) {
        unsubInvites?.();
        unsubInvites = subscribeFirebaseInvites((inv) => setPendingInvite(inv));
      }
      if (screenRef.current === 'splash' || screenRef.current === 'auth') {
        setScreen('lobby');
        engineRef.current?.enterLobby();
      }
    };

    const unsubAuth = onAuthStateChanged(auth, (fbUser) => {
      unsubInvites?.();
      unsubInvites = null;
      unsubRooms?.();
      unsubRooms = null;
      if (presenceTimer !== null) {
        window.clearInterval(presenceTimer);
        presenceTimer = null;
      }
      firebaseLobbyStartedForUid = null;
      if (!fbUser) return;
      ensureFirebaseProfile(fbUser)
        .then(async (profile) => {
          setUser(profile);
          setRoomError(null);
          await activateFirebaseLobby(profile);
        })
        .catch((err) => {
          console.warn('Firebase lobby sync error:', err);
          setRoomError('Erro ao sincronizar perfil online. Recarregue ou entre novamente.');
        });
    });

    refreshRooms();

    const cleanupFirebase = () => {
      if (presenceTimer !== null) {
        window.clearInterval(presenceTimer);
        presenceTimer = null;
      }
      unsubInvites?.();
      unsubRooms?.();
      unsubAuth();
      fbRoomUnsubRef.current?.();
      fbRoomUnsubRef.current = null;
    };

    onlineClient.setAppEvents({
      onConnectionChange: (connected) => {
        setWsConnected(connected);
      },
      onRoomJoined: (room) => {
        setRoomError(null);
        setActiveRoom(room);
        setChatMessages(room.chat || []);
        setMatchMode(room.mode);
        setTeamSize(room.teamSize || 'solo');
        setDifficulty(room.difficulty);
        setNoBots(Boolean(room.noBots));
        if (room.mapId) setSelectedMap(room.mapId);
      },
      onRoomUpdate: (room) => {
        setActiveRoom(room);
        setMatchMode(room.mode);
        setTeamSize(room.teamSize || 'solo');
        setDifficulty(room.difficulty);
        setNoBots(Boolean(room.noBots));
        if (room.mapId) setSelectedMap(room.mapId);
      },
      onRoomLeft: () => {
        setActiveRoom(null);
        setChatMessages([]);
        refreshRooms();
      },
      onRoomError: (err) => {
        matchmakingTokenRef.current += 1;
        setIsMatchmaking(false);
        setRoomError(err);
      },
      onChatMessage: (msg) => {
        setChatMessages((prev) => [...prev.slice(-39), msg]);
      },
      onRemoteLobbyEmote: ({ uid, emoteId }) => {
        engineRef.current?.triggerRemoteLobbyEmote(uid, emoteId as EmoteId);
      },
      onFriendUpdate: () => {
        refreshFriendCount();
      },
      onRoomInvite: (invite) => {
        setPendingInvite(invite);
      },
      onMatchStarted: (payload) => {
        launchOnlineMatch(payload);
      },
      onAuthInvalid: () => {
        onlineClient.logout();
        setUser(null);
        setActiveRoom(null);
        setIsMatchmaking(false);
        setOnboardingStep('login');
        setScreen('auth');
        engineRef.current?.enterOnboarding('login');
      },
    });
    return cleanupFirebase;
  }, [launchOnlineMatch, refreshFriendCount, refreshRooms]);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    let engine: FirestormEngine | null = null;
    try {
      engine = new FirestormEngine(el, {
        onHudUpdate: (snapshot) => {
          setHud(snapshot);
        },
        onFloatingDamage: (dmg) => {
          setFloatingDamages((prev) => [...prev.slice(-10), dmg]);
          window.setTimeout(() => {
            setFloatingDamages((prev) => prev.filter((item) => item.id !== dmg.id));
          }, 760);
        },
        onKillBanner: (ev) => {
          setKillBanner(ev);
          if (killBannerTimerRef.current !== null) {
            window.clearTimeout(killBannerTimerRef.current);
          }
          killBannerTimerRef.current = window.setTimeout(
            () => {
              setKillBanner(null);
              killBannerTimerRef.current = null;
            },
            ev.kind === 'kill' ? 2300 : 1200
          );
        },
        onMatchEnd: (result) => {
          voiceRef.current?.stopSession();
          setKillBanner(null);
          setShowEmotes(false);
          setMatchResult(result);
          setScreen('ended');
          setMissionsState(recordMatchMissions(result.kills, result.damageDealt, result.booyah));
          if (!wsConnectedRef.current && auth.currentUser && activeRoomRef.current?.id) {
            void resetFirebaseRoomToWaiting(activeRoomRef.current.id);
          }

          const prevRpFallback = userRef.current?.rankPoints ?? loadGuestRp();
          const fallbackDelta = calcRpDelta(
            result.kills,
            result.booyah,
            result.placement,
            result.totalCombatants,
            result.matchMode,
            Boolean(result.abandoned)
          );
          const fallbackNextRp = Math.max(0, Math.min(100000, prevRpFallback + fallbackDelta));
          const applyLocalFallbackRp = () => {
            saveGuestRp(fallbackNextRp);
            setLastPrevRp(prevRpFallback);
            setLastRpDelta(fallbackDelta);
            setUser((prev) => {
              if (!prev) return prev;
              const updated: ServerUser = {
                ...prev,
                kills: prev.kills + result.kills,
                booyahs: prev.booyahs + (result.booyah ? 1 : 0),
                matches: prev.matches + 1,
                damage: prev.damage + result.damageDealt,
                rankPoints: fallbackNextRp,
              };
              if (updated.provider === 'guest' && updated.uid.startsWith('guest_local_')) {
                saveGuestUser(updated);
              }
              return updated;
            });
          };

          const isLocalGuest =
            userRef.current?.provider === 'guest' &&
            userRef.current.uid.startsWith('guest_local_');
          if (isLocalGuest) {
            applyLocalFallbackRp();
            return;
          }

          const reportPayload = {
            kills: result.kills,
            damageDealt: result.damageDealt,
            booyah: result.booyah,
            placement: result.placement,
            mode: result.matchMode,
            totalCombatants: result.totalCombatants,
            abandoned: Boolean(result.abandoned),
          };
          const reporter = auth.currentUser
            ? recordFirebaseMatchResult(reportPayload)
            : onlineClient.reportMatchResult(reportPayload);
          reporter
            .then((res) => {
              if (res) {
                saveGuestRp(res.user.rankPoints);
                setUser(res.user);
                setLastRpDelta(res.rpDelta);
                setLastPrevRp(typeof res.previousRp === 'number' ? res.previousRp : prevRpFallback);
              } else {
                applyLocalFallbackRp();
              }
            })
            .catch(() => {
              applyLocalFallbackRp();
            });
        },
        onCutsceneUpdate: (st) => {
          setCutsceneState(st);
        },
        onContextLostChange: (lost) => {
          setEngineContextLost(lost);
        },
        onOnboardingJumpComplete: () => {
          setScreen('lobby');
          engineRef.current?.enterLobby();
          if (wsConnectedRef.current) {
            onlineClient.joinRoom(
              'br-bermuda2-1',
              selectedCharRef.current,
              selectedWeaponRef.current,
              selectedSkinRef.current
            );
          }
        },
      });
      engine.updateSettings(initialSettingsRef.current);
      engine.setSplashTheme(splashTheme);
      engineRef.current = engine;
      if (screenRef.current === 'lobby') {
        engine.enterLobby();
        engine.setLobbySelection(selectedCharRef.current, selectedWeaponRef.current, selectedSkinRef.current);
      } else if (screenRef.current === 'auth') {
        engine.enterOnboarding('name');
      }
      setEngineError(null);
      setEngineContextLost(false);
    } catch (err) {
      console.error('[FirestormEngine init failed]', err);
      setEngineError(
        err instanceof Error ? err.message : 'Falha ao iniciar o motor 3D WebGL neste navegador.'
      );
    }

    return () => {
      if (killBannerTimerRef.current !== null) {
        window.clearTimeout(killBannerTimerRef.current);
      }
      if (emoteToastTimerRef.current !== null) {
        window.clearTimeout(emoteToastTimerRef.current);
      }
      if (splashLoadingTimerRef.current !== null) {
        window.clearInterval(splashLoadingTimerRef.current);
      }
      voiceRef.current?.stopSession();
      engine?.dispose();
      engineRef.current = null;
    };
  }, [engineKey]);

  // Start screen (Christmas / Classic Splash / Auth) & Lobby music lifecycle
  useEffect(() => {
    const cinemaMuted =
      showBadApple || showPromo2015 || showElGato || showTrailerCode || showPoolCode || Boolean(toonShortCode) || showAnimEditor || showTrailerModal;
    gameAudio.setEnabled(settings.soundEnabled && !cinemaMuted);
    const shouldPlayChristmasMusic =
      !cinemaMuted &&
      settings.soundEnabled &&
      (screen === 'lobby' || (screen === 'splash' && splashTheme === 'christmas'));
    const shouldPlayMenuMusic =
      !cinemaMuted &&
      !shouldPlayChristmasMusic &&
      (screen === 'splash' || (screen === 'auth' && onboardingStep !== 'jump'));
    gameAudio.setChristmasMusic(shouldPlayChristmasMusic);
    gameAudio.setLobbyMusic(shouldPlayMenuMusic && settings.soundEnabled);
    if (screen === 'splash') {
      engineRef.current?.setSplashTheme(splashTheme);
    }
  }, [screen, onboardingStep, splashTheme, settings.soundEnabled, showBadApple, showPromo2015, showElGato, showTrailerCode, showPoolCode, toonShortCode, showAnimEditor, showTrailerModal]);

  useEffect(() => {
    const handleUnlock = () => {
      gameAudio.unlock();
    };
    window.addEventListener('pointerdown', handleUnlock, { passive: true });
    window.addEventListener('touchstart', handleUnlock, { passive: true });
    window.addEventListener('keydown', handleUnlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', handleUnlock);
      window.removeEventListener('touchstart', handleUnlock);
      window.removeEventListener('keydown', handleUnlock);
    };
  }, []);

  // Auto-apply smooth performance profile on iPhones when using 'auto' mode
  useEffect(() => {
    const info = detectIOSDevice();
    if (!info.isIOS) return;
    if (loadIPhoneProfile() !== 'auto') return;
    const spec = IPHONE_PROFILES.find((p) => p.id === info.suggestedProfile);
    if (spec) {
      handleUpdateSettings(spec.settingsPatch);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activeRoomId = activeRoom?.id || '';
  const activeRoomUseFirebaseP2P = Boolean(activeRoom?.useFirebaseP2P);
  const activeRoomHostUid = activeRoom?.hostUid || null;
  const activeRoomPlayersKey = (activeRoom?.players || [])
    .map((p) => `${p.uid}:${p.name}`)
    .sort()
    .join('|');
  const userUid = user?.uid || '';
  const userName = user?.name || '';

  useEffect(() => {
    engineRef.current?.setLobbySelection(selectedChar, selectedWeapon, selectedSkin);
    if (!activeRoomId) {
      lastSyncedLoadoutRef.current = '';
      return;
    }
    const loadoutKey = `${activeRoomId}|${wsConnectedRef.current ? 'ws' : 'fb'}|${selectedChar}|${selectedWeapon}|${selectedSkin}`;
    if (lastSyncedLoadoutRef.current === loadoutKey) return;
    lastSyncedLoadoutRef.current = loadoutKey;

    if (wsConnectedRef.current) {
      onlineClient.updateLoadout(selectedChar, selectedWeapon, selectedSkin);
    } else if (auth.currentUser && activeRoomUseFirebaseP2P) {
      void updateFirebaseMemberLoadout(activeRoomId, {
        characterId: selectedChar,
        weaponId: selectedWeapon,
        skinId: selectedSkin,
      });
    }
  }, [selectedChar, selectedWeapon, selectedSkin, activeRoomId, activeRoomUseFirebaseP2P]);

  const handleSelectElGatoOutfit = useCallback((outfit: ElGatoOutfitId) => {
    saveElGatoOutfit(outfit);
    setElGatoOutfit(outfit);
    engineRef.current?.setElGatoOutfit();
  }, []);

  useEffect(() => {
    engineRef.current?.setLobbyParty(
      activeRoom?.players || [],
      user?.uid || null,
      activeRoom?.hostUid || null
    );
  }, [activeRoom, user?.uid, screen]);

  // Keep WebRTC P2P mesh active for Firebase rooms (APK / standalone multiplayer)
  useEffect(() => {
    const unsubPeers = firebaseP2P.onPeerConnectionChange((count) => {
      setP2pPeerCount(count);
    });
    const unsubEmotes = firebaseP2P.onLobbyEmote(({ uid, emoteId }) => {
      engineRef.current?.triggerRemoteLobbyEmote(uid, emoteId as EmoteId);
    });
    return () => {
      unsubPeers();
      unsubEmotes();
    };
  }, []);

  useEffect(() => {
    if (!wsConnected && activeRoomUseFirebaseP2P && activeRoomId && userUid && auth.currentUser) {
      const players = activeRoomRef.current?.players || [];
      firebaseP2P.setRoomContext({
        roomId: activeRoomId,
        myUid: userUid,
        myName: userName,
        hostUid: activeRoomHostUid,
        players: players.map((p) => ({ uid: p.uid, name: p.name })),
      });
    } else {
      firebaseP2P.disconnect();
    }
  }, [wsConnected, activeRoomId, activeRoomUseFirebaseP2P, activeRoomHostUid, activeRoomPlayersKey, userUid, userName]);

  useEffect(() => {
    const onUnload = () => {
      if (!wsConnectedRef.current && auth.currentUser && activeRoomRef.current?.id) {
        void leaveFirebaseRoom(activeRoomRef.current.id);
      }
      firebaseP2P.disconnect();
    };
    window.addEventListener('pagehide', onUnload);
    return () => {
      window.removeEventListener('pagehide', onUnload);
    };
  }, []);

  useEffect(() => {
    engineRef.current?.setLobbyTeamSize(teamSize);
  }, [teamSize, screen]);

  useEffect(() => {
    engineRef.current?.setGladiatorArena(selectedGladiatorArena);
  }, [selectedGladiatorArena]);

  useEffect(() => {
    engineRef.current?.setGlooSkin(selectedGlooSkin);
    try {
      localStorage.setItem('fsr_gloo_skin', selectedGlooSkin);
    } catch {
      // ignore storage errors
    }
  }, [selectedGlooSkin]);

  useEffect(() => {
    engineRef.current?.setEquippedCar(equippedCar);
    saveEquippedCar(equippedCar);
  }, [equippedCar]);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('j2-prime-mode', Boolean(settings.j2PrimeMode));
    }
  }, [settings.j2PrimeMode]);

  useEffect(() => {
    engineRef.current?.setPaused(showShop || showBadApple || showPromo2015 || showElGato || showTrailerCode || showPoolCode || Boolean(toonShortCode) || showAnimEditor || globalUpdate.active);
  }, [showShop, showBadApple, showPromo2015, showElGato, showTrailerCode, showPoolCode, toonShortCode, showAnimEditor, globalUpdate.active]);

  const updateAppliedOkRef = useRef(false);

  // Global live update checker (pauses active match seamlessly, shows 3D Kael cutscene with real progress, resumes with 3s countdown)
  useEffect(() => {
    let cancelled = false;
    const desktop = getDesktopBridge();
    let unsubscribeProgress: (() => void) | null = null;

    const parseBuildId = (id?: string) => {
      const m = String(id || '').match(/^(\d{14})-([a-z0-9]+)$/i);
      return m ? { stamp: m[1], sha: m[2].toLowerCase() } : { stamp: '', sha: '' };
    };

    if (desktop?.onUpdateProgress) {
      unsubscribeProgress = desktop.onUpdateProgress((payload) => {
        if (cancelled || !globalUpdateRunningRef.current) return;
        setGlobalUpdate((prev) => ({
          ...prev,
          active: true,
          progress: Math.max(0, Math.min(100, payload.progress)),
          statusText: payload.message || prev.statusText,
          finished: payload.phase === 'done' || payload.phase === 'error',
          buildLabel: payload.buildId ? payload.buildId.slice(-8) : prev.buildLabel,
        }));
      });
    }

    const runCheck = async () => {
      if (cancelled || globalUpdateRunningRef.current) return;
      const info = await checkForGlobalUpdate();
      if (cancelled || !info.hasUpdate || !info.remoteBuildId) return;
      if (handledUpdateBuildIdRef.current === info.remoteBuildId) return;

      const remoteMeta = parseBuildId(info.remoteBuildId);
      const localMeta = parseBuildId(info.localBuildId);

      // Never re-apply an older build or the exact same commit (prevents loops without re-downloading the EXE)
      if (remoteMeta.sha && localMeta.sha && remoteMeta.sha === localMeta.sha) {
        handledUpdateBuildIdRef.current = info.remoteBuildId;
        return;
      }
      if (remoteMeta.stamp && localMeta.stamp && remoteMeta.stamp <= localMeta.stamp) {
        handledUpdateBuildIdRef.current = info.remoteBuildId;
        return;
      }

      try {
        if (sessionStorage.getItem('fsr_applied_build') === info.remoteBuildId) return;
        const savedId = localStorage.getItem('fsr_applied_build_id');
        const savedStamp = localStorage.getItem('fsr_applied_build_stamp') || '';
        const savedSha = localStorage.getItem('fsr_applied_build_sha') || '';
        if (savedId === info.remoteBuildId) return;
        if (remoteMeta.sha && savedSha && remoteMeta.sha === savedSha) return;
        if (remoteMeta.stamp && savedStamp && remoteMeta.stamp <= savedStamp) return;
      } catch {
        // ignore storage error
      }

      globalUpdateRunningRef.current = true;
      updateAppliedOkRef.current = false;
      handledUpdateBuildIdRef.current = info.remoteBuildId;

      if (document.pointerLockElement) document.exitPointerLock?.();

      setGlobalUpdate({
        active: true,
        progress: 5,
        statusText: info.totalFiles
          ? `Baixando ${info.totalFiles} arquivo(s) da atualização...`
          : 'Preparando atualização...',
        finished: false,
        buildLabel: info.remoteBuildId.slice(-8),
      });

      const persistAppliedBuild = () => {
        try {
          sessionStorage.setItem('fsr_applied_build', info.remoteBuildId || '');
          localStorage.setItem('fsr_applied_build_id', info.remoteBuildId || '');
          if (remoteMeta.stamp) localStorage.setItem('fsr_applied_build_stamp', remoteMeta.stamp);
          if (remoteMeta.sha) localStorage.setItem('fsr_applied_build_sha', remoteMeta.sha);
        } catch {
          // ignore storage error
        }
      };

      if (desktop?.applyLiveUpdate) {
        try {
          const res = await desktop.applyLiveUpdate();
          updateAppliedOkRef.current = Boolean(res?.ok);
          if (res?.ok) {
            persistAppliedBuild();
          }
        } finally {
          if (!cancelled) {
            setGlobalUpdate((prev) => ({
              ...prev,
              progress: 100,
              statusText: updateAppliedOkRef.current
                ? 'Atualização pronta! Voltando à partida...'
                : 'Continuando com a versão atual...',
              finished: true,
            }));
          }
        }
        return;
      }

      // Web fallback: actually fetch changed assets into browser cache for real progress reporting
      try {
        const [local, remote] = await Promise.all([fetchLocalManifest(), fetchRemoteManifest()]);
        const changedPaths: Array<{ relPath: string; hash: string }> = [];
        if (remote) {
          for (const [relPath, entry] of Object.entries(remote.files)) {
            if (!local || !local.files[relPath] || local.files[relPath].hash !== entry.hash) {
              changedPaths.push({ relPath, hash: entry.hash });
            }
          }
        }
        const total = Math.max(1, changedPaths.length);
        let done = 0;
        for (const item of changedPaths) {
          if (cancelled) return;
          const encoded = item.relPath
            .split('/')
            .map((s) => encodeURIComponent(s))
            .join('/');
          try {
            await fetch(`${getActiveLiveUpdateBaseUrl()}/${encoded}?h=${encodeURIComponent(item.hash)}`);
          } catch {
            // continue gracefully
          }
          done += 1;
          const pct = Math.min(98, 10 + Math.round((done / total) * 88));
          setGlobalUpdate((prev) => ({
            ...prev,
            progress: pct,
            statusText: `Baixando atualização (${done}/${total})...`,
          }));
        }
        persistAppliedBuild();
      } finally {
        if (!cancelled) {
          setGlobalUpdate((prev) => ({
            ...prev,
            progress: 100,
            statusText: 'Atualização pronta! Voltando à partida...',
            finished: true,
          }));
        }
      }
    };

    const initialTimer = window.setTimeout(() => {
      void runCheck();
    }, 15000);
    const interval = window.setInterval(() => {
      void runCheck();
    }, 90000);

    return () => {
      cancelled = true;
      window.clearTimeout(initialTimer);
      window.clearInterval(interval);
      unsubscribeProgress?.();
    };
  }, []);

  const handleGlobalUpdateComplete = useCallback(() => {
    globalUpdateRunningRef.current = false;
    setGlobalUpdate((prev) => ({ ...prev, active: false, finished: false }));
    if (updateAppliedOkRef.current && getDesktopBridge() && screenRef.current !== 'playing') {
      updateAppliedOkRef.current = false;
      window.location.reload();
    }
  }, []);

  const handleOpenBadApple = useCallback(() => {
    if (document.pointerLockElement) document.exitPointerLock?.();
    setShowBadApple(true);
  }, []);

  const handleCloseBadApple = useCallback(() => {
    setShowBadApple(false);
  }, []);

  const handleOpenPromo2015 = useCallback(() => {
    if (document.pointerLockElement) document.exitPointerLock?.();
    setShowPromo2015(true);
  }, []);

  const handleClosePromo2015 = useCallback(() => {
    setShowPromo2015(false);
  }, []);

  const handleOpenElGato = useCallback(() => {
    if (document.pointerLockElement) document.exitPointerLock?.();
    setShowElGato(true);
  }, []);

  const handleCloseElGato = useCallback(() => {
    setShowElGato(false);
  }, []);

  const handleOpenTrailerCode = useCallback(() => {
    if (document.pointerLockElement) document.exitPointerLock?.();
    setShowTrailerCode(true);
  }, []);

  const handleCloseTrailerCode = useCallback(() => {
    setShowTrailerCode(false);
  }, []);

  const handleOpenPoolCode = useCallback(() => {
    if (document.pointerLockElement) document.exitPointerLock?.();
    setShowPoolCode(true);
  }, []);

  const handleClosePoolCode = useCallback(() => {
    setShowPoolCode(false);
  }, []);

  const handleOpenToonShort = useCallback((code: ToonShortCode) => {
    if (document.pointerLockElement) document.exitPointerLock?.();
    setToonShortCode(code);
  }, []);

  const handleCloseToonShort = useCallback(() => {
    setToonShortCode(null);
  }, []);

  // Global T-key shortcut for Emotes & V-key shortcut for Team Voice Mic
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      if (e.code === 'KeyV' && screen === 'playing') {
        if (voiceRef.current?.getSnapshot().enabled) {
          e.preventDefault();
          void voiceRef.current.toggleMic();
        }
        return;
      }
      if (e.code !== 'KeyT') return;
      if (screen !== 'lobby' && screen !== 'playing') return;
      if (showShop || showMissions || showFriends || showWorldMap || isCutsceneActive) return;
      e.preventDefault();
      setShowEmotes((prev) => {
        const next = !prev;
        if (next && document.pointerLockElement) {
          document.exitPointerLock?.();
        }
        return next;
      });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [screen, showShop, showMissions, showFriends, showWorldMap, isCutsceneActive]);

  // Global sequence listener so typing "1", "2", "3", "4", "5", "2015", "25112015", "elgato", or "trailer" opens secret 3D videos
  useEffect(() => {
    let buffer = '';
    let lastKeyAt = 0;
    let pendingDigitTimer: number | null = null;
    const clearPendingDigit = () => {
      if (pendingDigitTimer !== null) {
        window.clearTimeout(pendingDigitTimer);
        pendingDigitTimer = null;
      }
    };
    const onSecretKey = (e: KeyboardEvent) => {
      if (showBadApple || showPromo2015 || showElGato || showTrailerCode || showPoolCode || toonShortCode || showAnimEditor) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      if (!/^[a-zA-Z0-9]$/.test(e.key)) return;
      // Avoid intercepting WASD/letter controls during active match (use Pause -> Código Secreto inside match)
      if (screen === 'playing' && !/^[0-9]$/.test(e.key)) return;
      const now = Date.now();
      if (now - lastKeyAt > 2800) buffer = '';
      lastKeyAt = now;
      clearPendingDigit();

      // Avoid interfering with weapon slots while playing a match
      if (screen !== 'playing' && e.key === '1' && !buffer.endsWith('20') && !buffer.endsWith('25') && !buffer.endsWith('251120')) {
        buffer = '';
        handleOpenPoolCode();
        return;
      }
      if (screen !== 'playing' && (e.key === '3' || e.key === '4')) {
        buffer = '';
        handleOpenToonShort(e.key);
        return;
      }
      if (screen !== 'playing' && (e.key === '2' || e.key === '5') && buffer.length === 0) {
        const digit = e.key as ToonShortCode;
        buffer = e.key;
        pendingDigitTimer = window.setTimeout(() => {
          pendingDigitTimer = null;
          if (buffer === digit) {
            buffer = '';
            handleOpenToonShort(digit);
          }
        }, 420);
        return;
      }
      buffer = (buffer + e.key.toLowerCase()).slice(-8);
      if (buffer.endsWith('trailer')) {
        buffer = '';
        handleOpenTrailerCode();
      } else if (buffer.endsWith('elgato')) {
        buffer = '';
        handleOpenElGato();
      } else if (buffer.endsWith('25112015')) {
        buffer = '';
        handleOpenBadApple();
      } else if (buffer.endsWith('2015') && !buffer.startsWith('2511')) {
        buffer = '';
        handleOpenPromo2015();
      }
    };
    window.addEventListener('keydown', onSecretKey);
    return () => {
      clearPendingDigit();
      window.removeEventListener('keydown', onSecretKey);
    };
  }, [
    screen,
    showBadApple,
    showPromo2015,
    showElGato,
    showTrailerCode,
    showPoolCode,
    toonShortCode,
    showAnimEditor,
    handleOpenBadApple,
    handleOpenPromo2015,
    handleOpenElGato,
    handleOpenTrailerCode,
    handleOpenPoolCode,
    handleOpenToonShort,
  ]);

  const handleTriggerEmote = useCallback(
    (emote: EmoteSpec) => {
      if (!isEmoteUnlocked(emote)) {
        setShowEmotes(false);
        if (screen === 'lobby') {
          setShopInitialTab('exclusive_emotes');
          setShopInitialEmote(emote.id);
          setShowShop(true);
        } else {
          setEmoteToast(`🔒 Compre "${emote.name}" na Loja 3D do Lobby!`);
          if (emoteToastTimerRef.current !== null) {
            window.clearTimeout(emoteToastTimerRef.current);
          }
          emoteToastTimerRef.current = window.setTimeout(() => {
            setEmoteToast(null);
            emoteToastTimerRef.current = null;
          }, 2800);
        }
        return;
      }
      engineRef.current?.triggerEmote(emote.id);
      setMissionsState(recordEmoteMission());
      setShowEmotes(false);
      setEmoteToast(`${emote.icon} ${emote.name}`);
      if (emoteToastTimerRef.current !== null) {
        window.clearTimeout(emoteToastTimerRef.current);
      }
      emoteToastTimerRef.current = window.setTimeout(() => {
        setEmoteToast(null);
        emoteToastTimerRef.current = null;
      }, 2400);
      if (screen === 'lobby' && activeRoom) {
        if (wsConnectedRef.current) {
          onlineClient.sendLobbyEmote(emote.id);
          onlineClient.sendChat(`[EMOTE] ${emote.icon} ${emote.name}!`);
        } else if (auth.currentUser && user) {
          firebaseP2P.sendLobbyEmote(emote.id);
          void sendFirebaseRoomChat(activeRoom.id, user.name, `[EMOTE] ${emote.icon} ${emote.name}!`).catch(() => {});
        }
      }
    },
    [screen, activeRoom, user]
  );

  const handleOpenShopForEmote = useCallback(
    (emoteId: EmoteId) => {
      setShowEmotes(false);
      if (screen === 'lobby') {
        setShopInitialTab('exclusive_emotes');
        setShopInitialEmote(emoteId);
        setShowShop(true);
      } else {
        setEmoteToast('🔒 Emote VIP! Desbloqueie com ouros na Loja 3D do Lobby.');
        if (emoteToastTimerRef.current !== null) {
          window.clearTimeout(emoteToastTimerRef.current);
        }
        emoteToastTimerRef.current = window.setTimeout(() => {
          setEmoteToast(null);
          emoteToastTimerRef.current = null;
        }, 2800);
      }
    },
    [screen]
  );

  const missionClaimableCount = useMemo(
    () => missionsState.missions.filter((m) => !m.claimed && m.progress >= m.target).length,
    [missionsState]
  );

  const openAuthScreen = useCallback((initialStep: OnboardingStep = 'name') => {
    setOnboardingStep(initialStep);
    setScreen('auth');
    engineRef.current?.enterOnboarding(initialStep);
  }, []);

  const enterLobbyAfterJump = useCallback(() => {
    setScreen('lobby');
    engineRef.current?.enterLobby();
    refreshRooms();
    refreshFriendCount();
    if (wsConnectedRef.current) {
      onlineClient.joinRoom(
        'br-bermuda2-1',
        selectedCharRef.current,
        selectedWeaponRef.current,
        selectedSkinRef.current
      );
    }
  }, [refreshFriendCount, refreshRooms]);

  const handleAuthenticated = useCallback(
    (authedUser: ServerUser, isNewAccount: boolean) => {
      setUser(authedUser);
      refreshRooms();
      refreshFriendCount();
      if (isNewAccount) {
        // Stay on 'auth' screen while step switches to 'jump' (plane jump + battle cry)
        return;
      }
      setScreen('lobby');
      engineRef.current?.enterLobby();
      if (wsConnectedRef.current) {
        onlineClient.joinRoom(
          'br-bermuda2-1',
          selectedCharRef.current,
          selectedWeaponRef.current,
          selectedSkinRef.current
        );
      }
    },
    [refreshFriendCount, refreshRooms]
  );

  const handleLogout = useCallback(() => {
    matchmakingTokenRef.current += 1;
    setIsMatchmaking(false);
    setSplashLoadingPct(null);
    if (splashLoadingTimerRef.current !== null) {
      window.clearInterval(splashLoadingTimerRef.current);
      splashLoadingTimerRef.current = null;
    }
    const roomIdToLeave = activeRoomRef.current?.id;
    detachFirebaseRoomSubscription();
    firebaseP2P.disconnect();
    if (!wsConnectedRef.current && auth.currentUser && roomIdToLeave) {
      void leaveFirebaseRoom(roomIdToLeave);
    }
    onlineClient.logout();
    if (auth.currentUser) {
      void logoutFromFirebase().catch(() => {});
    }
    setUser(null);
    setActiveRoom(null);
    setChatMessages([]);
    setFriendRequestCount(0);
    setPendingInvite(null);
    setShowFriends(false);
    setScreen('splash');
    engineRef.current?.enterSplash();
  }, [detachFirebaseRoomSubscription]);

  const handleStartFromSplash = useCallback(() => {
    gameAudio.unlock();
    if (user) {
      setScreen('lobby');
      engineRef.current?.enterLobby();
      return;
    }
    if (splashLoadingPct !== null) return;

    // Stay on skydiving Splash scene, play loading SFX & reveal loading bar -> Account Creation
    gameAudio.playStartLoadingSfx();
    setSplashLoadingPct(4);
    const startAt = performance.now();
    const durationMs = 1550;
    if (splashLoadingTimerRef.current !== null) {
      window.clearInterval(splashLoadingTimerRef.current);
    }
    splashLoadingTimerRef.current = window.setInterval(() => {
      const pct = Math.min(100, ((performance.now() - startAt) / durationMs) * 100);
      setSplashLoadingPct(pct);
      if (pct >= 100) {
        if (splashLoadingTimerRef.current !== null) {
          window.clearInterval(splashLoadingTimerRef.current);
          splashLoadingTimerRef.current = null;
        }
        setSplashLoadingPct(null);
        openAuthScreen('name');
      }
    }, 32);
  }, [user, splashLoadingPct, openAuthScreen]);

  const handlePlayAsGuest = useCallback(() => {
    gameAudio.unlock();
    if (splashLoadingTimerRef.current !== null) {
      window.clearInterval(splashLoadingTimerRef.current);
      splashLoadingTimerRef.current = null;
    }
    setSplashLoadingPct(null);
    const localGuest = loadOrCreateGuestUser();
    setUser(localGuest);
    setRoomError(null);
    setScreen('lobby');
    engineRef.current?.enterLobby();
    void loginAsFirebaseGuest(localGuest.name)
      .then((fbGuest) => {
        setUser(fbGuest);
        setRoomError(null);
      })
      .catch((err) => {
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code || '')
            : '';
        if (code === 'auth/operation-not-allowed' || code === 'auth/admin-restricted-operation') {
          setRoomError(
            'Para convidados entrarem online, ative o provedor "Anônimo" no Firebase Console (Authentication → Sign-in method → Anônimo).'
          );
        }
      });
  }, []);

  const handleOpenCutscene = useCallback(() => {
    setIsCutsceneActive(true);
    engineRef.current?.enterCutscene();
  }, []);

  const handleCloseCutscene = useCallback(() => {
    setIsCutsceneActive(false);
    if (screen === 'lobby') {
      engineRef.current?.enterLobby();
    } else {
      engineRef.current?.enterSplash();
    }
  }, [screen]);

  const handleUpdateNickname = useCallback(async (name: string) => {
    if (auth.currentUser) {
      const updated = await updateFirebaseNickname(name);
      setUser(updated);
      return;
    }
    const updated = await onlineClient.updateNickname(name);
    setUser(updated);
  }, []);

  const handleJoinRoom = useCallback(
    (roomIdOrCode: string) => {
      setRoomError(null);
      if (auth.currentUser && user && !wsConnectedRef.current) {
        const needle = roomIdOrCode.trim();
        const needleUpper = needle.toUpperCase();
        void (async () => {
          try {
            let match = roomsRef.current.find(
              (r) => r.id === needle || r.code.toUpperCase() === needleUpper
            );
            if (!match) {
              const refreshed = await fetchFirebaseRooms();
              setRooms(refreshed);
              match = refreshed.find(
                (r) => r.id === needle || r.code.toUpperCase() === needleUpper
              );
            }
            if (!match && needle.length >= 4) {
              match = (await fetchFirebaseRoomById(needle)) ?? undefined;
            }
            if (!match) {
              setRoomError('Sala não encontrada. Atualize a lista ou crie uma nova sala.');
              return;
            }
            const prevRoomId = activeRoomRef.current?.id;
            if (prevRoomId && prevRoomId !== match.id) {
              detachFirebaseRoomSubscription();
              await leaveFirebaseRoom(prevRoomId);
            }
            await joinFirebaseRoom(match.id, {
              name: user.name,
              avatarUrl: user.avatarUrl,
              characterId: selectedChar,
              weaponId: selectedWeapon,
              skinId: selectedSkin,
            });
            attachFirebaseRoomSubscription(match);
            setMatchMode(match.mode);
            setTeamSize(match.teamSize);
            setDifficulty(match.difficulty);
            setNoBots(Boolean(match.noBots));
            setSelectedMap(match.mapId);
          } catch (err) {
            setRoomError(err instanceof Error ? err.message : 'Erro ao entrar na sala.');
          }
        })();
        return;
      }
      onlineClient.joinRoom(roomIdOrCode, selectedChar, selectedWeapon, selectedSkin);
    },
    [user, selectedChar, selectedWeapon, selectedSkin, attachFirebaseRoomSubscription, detachFirebaseRoomSubscription]
  );

  const handleCreateRoom = useCallback(
    async (roomName: string) => {
      setRoomError(null);
      try {
        const effectiveTeam = matchMode === 'treinamento' ? 'solo' : teamSize;
        if (auth.currentUser && user && !wsConnectedRef.current) {
          const prevRoomId = activeRoomRef.current?.id;
          if (prevRoomId) {
            detachFirebaseRoomSubscription();
            await leaveFirebaseRoom(prevRoomId);
          }
          const created = await createFirebaseRoom({
            name: roomName,
            hostName: user.name,
            mode: matchMode,
            teamSize: effectiveTeam,
            difficulty,
            mapId: selectedMap,
            noBots,
          });
          await joinFirebaseRoom(created.id, {
            name: user.name,
            avatarUrl: user.avatarUrl,
            characterId: selectedChar,
            weaponId: selectedWeapon,
            skinId: selectedSkin,
          });
          attachFirebaseRoomSubscription(created);
          void refreshRooms();
          return;
        }
        const created = await onlineClient.createRoom(
          roomName,
          matchMode,
          difficulty,
          selectedMap,
          effectiveTeam,
          noBots
        );
        refreshRooms();
        onlineClient.joinRoom(created.id, selectedChar, selectedWeapon, selectedSkin);
      } catch (err) {
        setRoomError(err instanceof Error ? err.message : 'Erro ao criar sala.');
      }
    },
    [user, matchMode, teamSize, difficulty, selectedMap, noBots, selectedChar, selectedWeapon, selectedSkin, refreshRooms, attachFirebaseRoomSubscription, detachFirebaseRoomSubscription]
  );

  const handleSelectMode = useCallback(
    (nextMode: MatchMode) => {
      setRoomError(null);
      setMatchMode(nextMode);
      const effectiveTeam = nextMode === 'treinamento' ? 'solo' : teamSize;
      if (nextMode === 'treinamento') setTeamSize('solo');
      if (activeRoom) {
        if (wsConnectedRef.current) {
          onlineClient.updateRoomSettings({ mode: nextMode, teamSize: effectiveTeam });
        } else {
          setActiveRoom((prev) => (prev ? { ...prev, mode: nextMode, teamSize: effectiveTeam } : prev));
          if (auth.currentUser && user) {
            void updateFirebaseRoomSettings(activeRoom.id, user.name, {
              mode: nextMode,
              teamSize: effectiveTeam,
              maxPlayers: nextMode === 'gladiadores' ? 2 : nextMode === 'treinamento' ? 20 : 61,
            });
          }
        }
      }
    },
    [activeRoom, teamSize, user]
  );

  const handleSelectTeamSize = useCallback(
    (nextTeam: TeamSize) => {
      if (matchMode === 'treinamento') return;
      setRoomError(null);
      setTeamSize(nextTeam);
      if (activeRoom) {
        if (wsConnectedRef.current) {
          onlineClient.updateRoomSettings({ teamSize: nextTeam });
        } else {
          setActiveRoom((prev) => (prev ? { ...prev, teamSize: nextTeam } : prev));
          if (auth.currentUser && user) {
            void updateFirebaseRoomSettings(activeRoom.id, user.name, { teamSize: nextTeam });
          }
        }
      }
    },
    [activeRoom, matchMode, user]
  );

  const handleSelectDifficulty = useCallback(
    (nextDiff: BotDifficulty) => {
      setDifficulty(nextDiff);
      if (activeRoom) {
        if (wsConnectedRef.current) {
          onlineClient.updateRoomSettings({ difficulty: nextDiff });
        } else {
          setActiveRoom((prev) => (prev ? { ...prev, difficulty: nextDiff } : prev));
          if (auth.currentUser && user) {
            void updateFirebaseRoomSettings(activeRoom.id, user.name, { difficulty: nextDiff });
          }
        }
      }
    },
    [activeRoom, user]
  );

  const handleToggleNoBots = useCallback(
    (nextNoBots: boolean) => {
      setRoomError(null);
      setNoBots(nextNoBots);
      if (activeRoom) {
        if (wsConnectedRef.current) {
          onlineClient.updateRoomSettings({ noBots: nextNoBots });
        } else {
          setActiveRoom((prev) => (prev ? { ...prev, noBots: nextNoBots } : prev));
          if (auth.currentUser && user) {
            void updateFirebaseRoomSettings(activeRoom.id, user.name, { noBots: nextNoBots });
          }
        }
      }
    },
    [activeRoom, user]
  );

  const handleSelectMap = useCallback(
    (mapId: MapId) => {
      setSelectedMap(mapId);
      if (!user) return;
      const defaultRoomId =
        mapId === 'laguna'
          ? 'br-laguna-1'
          : mapId === 'bermuda'
          ? 'br-bermuda-1'
          : 'br-bermuda2-1';
      if (!wsConnectedRef.current) {
        if (activeRoom && activeRoom.id.startsWith('br-') && activeRoom.players.length <= 1 && (mapId === 'laguna' || mapId === 'bermuda' || mapId === 'bermuda2')) {
          handleJoinRoom(defaultRoomId);
        } else if (activeRoom) {
          setActiveRoom((prev) => (prev ? { ...prev, mapId } : prev));
          if (auth.currentUser) {
            void updateFirebaseRoomSettings(activeRoom.id, user.name, { mapId });
          }
        }
        return;
      }
      if (
        activeRoom &&
        (activeRoom.players.length > 1 ||
          activeRoom.id.startsWith('room_') ||
          !activeRoom.isPublic ||
          (mapId !== 'laguna' && mapId !== 'bermuda' && mapId !== 'bermuda2'))
      ) {
        onlineClient.updateRoomSettings({ mapId });
      } else {
        onlineClient.joinRoom(
          defaultRoomId,
          selectedChar,
          selectedWeapon,
          selectedSkin
        );
      }
    },
    [user, activeRoom, selectedChar, selectedWeapon, selectedSkin, handleJoinRoom]
  );

  const handleUpdateSettings = useCallback((patch: Partial<GameSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      if (patch.graphicsQuality) {
        try {
          localStorage.setItem('fsr_graphics_quality', patch.graphicsQuality);
        } catch {}
      }
      if (patch.strictFovCulling !== undefined) {
        try {
          localStorage.setItem('fsr_strict_fov', String(patch.strictFovCulling));
        } catch {}
      }
      if (patch.j2PrimeMode !== undefined) {
        saveJ2PrimeMode(Boolean(patch.j2PrimeMode));
      }
      if (patch.aimMode) {
        try {
          localStorage.setItem('fsr_aim_mode', patch.aimMode);
        } catch {}
      }
      if (patch.battleHudLayout) {
        saveBattleHudLayout(patch.battleHudLayout);
      }
      engineRef.current?.updateSettings(next);
      return next;
    });
  }, []);

  const handleQuitToLobby = useCallback(() => {
    voiceRef.current?.stopSession();
    setVoiceState(null);
    matchmakingTokenRef.current += 1;
    setIsMatchmaking(false);
    setMatchResult(null);
    setLastRpDelta(null);
    setLastPrevRp(null);
    setHud(null);
    setScreen('lobby');
    engineRef.current?.enterLobby();
    if (!wsConnectedRef.current && auth.currentUser && activeRoomRef.current?.id) {
      void resetFirebaseRoomToWaiting(activeRoomRef.current.id);
    }
    refreshRooms();
  }, [refreshRooms]);

  const handleCancelMatchmaking = useCallback(() => {
    matchmakingTokenRef.current += 1;
    setIsMatchmaking(false);
    setMatchResult(null);
    setHud(null);
    setScreen('lobby');
    engineRef.current?.enterLobby();
    refreshRooms();
  }, [refreshRooms]);

  const handleFindAndStartMatch = useCallback(async () => {
    if (!user) {
      openAuthScreen('name');
      return;
    }

    if (noBots) {
      const count = activeRoom ? activeRoom.players.length : 1;
      if (matchMode === 'gladiadores' || teamSize === 'solo') {
        if (count < 2) {
          setRoomError('Modo Sem Bots precisa de pelo menos 2 jogadores na sala! Convide um amigo antes de iniciar.');
          return;
        }
      } else if (matchMode === 'treinamento') {
        if (count < 2) {
          setRoomError('Treino Sem Bots precisa de pelo menos 2 jogadores na sala (ou desative Sem Bots).');
          return;
        }
      } else if (teamSize === 'duo' && count < 3) {
        setRoomError(
          'Duo Sem Bots precisa de 3+ jogadores (senão ficam no mesmo time sem inimigos). Mude para Solo ou Gladiadores para jogar x1!'
        );
        return;
      } else if (teamSize === 'squad' && count < 5) {
        setRoomError(
          'Squad Sem Bots precisa de 5+ jogadores (senão ficam no mesmo time sem inimigos). Mude para Solo ou Gladiadores para jogar x1!'
        );
        return;
      }
    }

    setRoomError(null);
    const token = ++matchmakingTokenRef.current;

    // Reset screen cleanly back to lobby view while searching
    setMatchResult(null);
    setLastRpDelta(null);
    setLastPrevRp(null);
    setHud(null);
    setScreen('lobby');
    engineRef.current?.enterLobby();

    setIsMatchmaking(true);
    setMmStage('scanning');
    setMmStatus('Consultando salas online no servidor...');
    setMmMatchedRoom(null);

    const latestRooms = await refreshRooms();
    if (matchmakingTokenRef.current !== token) return;

    setMmRoomsFound(latestRooms.length);
    await delay(650);
    if (matchmakingTokenRef.current !== token) return;

    // If user is in a room with teammates or a custom room, ALWAYS keep everyone together and launch it
    const useFirebaseMatch = Boolean(auth.currentUser) && !wsConnectedRef.current;
    const effectiveTeamSize: TeamSize = matchMode === 'treinamento' ? 'solo' : teamSize;
    let targetRoom: OnlineRoomSummary | null = null;
    const isArenaOrTraining = matchMode === 'gladiadores' || matchMode === 'treinamento';
    if (
      activeRoom &&
      activeRoom.status === 'waiting' &&
      (useFirebaseMatch || activeRoom.players.length > 1 || activeRoom.id.startsWith('room_') || !activeRoom.isPublic)
    ) {
      if (wsConnectedRef.current) {
        onlineClient.updateRoomSettings({
          mode: matchMode,
          teamSize: effectiveTeamSize,
          difficulty,
          mapId: selectedMap,
          noBots,
        });
      }
      targetRoom = activeRoom;
    } else {
      // Prefer open waiting rooms that match matchMode (+ selectedMap for BR)
      const mapMatched = latestRooms
        .filter(
          (r) =>
            r.status === 'waiting' &&
            r.playerCount < r.maxPlayers &&
            (isArenaOrTraining ? r.mode === matchMode : r.mapId === selectedMap && r.mode === matchMode)
        )
        .sort((a, b) => {
          const aTeamMatch = a.teamSize === teamSize ? 1 : 0;
          const bTeamMatch = b.teamSize === teamSize ? 1 : 0;
          if (aTeamMatch !== bTeamMatch) return bTeamMatch - aTeamMatch;
          return b.playerCount - a.playerCount;
        });

      if (mapMatched.length > 0 && !noBots) {
        targetRoom = mapMatched[0];
      } else {
        // Spin up a fresh online room for the selected map & mode
        const prefix =
          matchMode === 'gladiadores'
            ? 'Gladiadores'
            : matchMode === 'treinamento'
            ? 'Ilha Treino'
            : selectedMap === 'laguna'
            ? 'Lagoa Paraíso'
            : selectedMap === 'bermuda'
            ? 'Bermuda 100x'
            : 'Bermuda #2';
        const roomLabel = `${prefix} ${Math.floor(100 + Math.random() * 899)}`;
        try {
          if (useFirebaseMatch) {
            targetRoom = await createFirebaseRoom({
              name: roomLabel,
              hostName: user.name,
              mode: matchMode,
              teamSize: effectiveTeamSize,
              difficulty,
              mapId: selectedMap,
              noBots,
            });
          } else {
            targetRoom = await onlineClient.createRoom(
              roomLabel,
              matchMode,
              difficulty,
              selectedMap,
              effectiveTeamSize,
              noBots
            );
          }
          await refreshRooms();
        } catch {
          targetRoom = latestRooms[0] || null;
        }
      }
    }

    if (matchmakingTokenRef.current !== token) return;

    if (targetRoom) {
      setMmStage('joining');
      setMmMatchedRoom(targetRoom);
      setMmStatus(`Conectando à sala ${targetRoom.name} (#${targetRoom.code})...`);

      if (!activeRoom || activeRoom.id !== targetRoom.id) {
        if (useFirebaseMatch) {
          try {
            if (activeRoom?.id) {
              detachFirebaseRoomSubscription();
              await leaveFirebaseRoom(activeRoom.id);
            }
            await joinFirebaseRoom(targetRoom.id, {
              name: user.name,
              avatarUrl: user.avatarUrl,
              characterId: selectedChar,
              weaponId: selectedWeapon,
              skinId: selectedSkin,
            });
            attachFirebaseRoomSubscription(targetRoom);
          } catch {
            // proceed to launch match even if Firestore room write fails
          }
        } else {
          onlineClient.joinRoom(targetRoom.id, selectedChar, selectedWeapon, selectedSkin);
        }
      }
    } else if (wsConnectedRef.current) {
      setIsMatchmaking(false);
      setRoomError('Nenhuma sala disponível no momento. Tente novamente.');
      return;
    } else {
      setMmStage('joining');
      setMmStatus('Iniciando partida com bots...');
    }

    await delay(500);
    if (matchmakingTokenRef.current !== token) return;

    setMmStage('launching');
    if (selectedMap === 'bermuda2' && !isArenaOrTraining && engineRef.current) {
      setMmStatus('Carregando mapa 3D Bermuda #2 (0%)...');
      try {
        await engineRef.current.preloadMap('bermuda2', (pct) => {
          if (matchmakingTokenRef.current === token) {
            setMmStatus(`Carregando mapa 3D Bermuda #2 (${pct}%)...`);
          }
        });
      } catch {
        if (matchmakingTokenRef.current === token) {
          setMmStatus('Usando mapa 3D Bermudas otimizado...');
        }
      }
      if (matchmakingTokenRef.current !== token) return;
    }

    setMmStatus(
      matchMode === 'gladiadores'
        ? 'Preparando Arena Gladiadores (MD5)...'
        : matchMode === 'treinamento'
        ? 'Entrando na Ilha de Treinamento...'
        : selectedMap === 'laguna'
        ? 'Preparando Battle Bus sobre a Lagoa Paraíso (Pranchas)...'
        : selectedMap === 'bermuda2'
        ? 'Preparando Battle Bus sobre Bermuda #2...'
        : 'Preparando Battle Bus na Ilha Bermudas...'
    );
    await delay(350);
    if (matchmakingTokenRef.current !== token) return;

    if (wsConnectedRef.current && targetRoom) {
      onlineClient.startRoomMatch();
      return;
    }

    const latestActive = activeRoomRef.current;
    const matchPlayers =
      latestActive && latestActive.players.length > 0
        ? latestActive.players.map((p) => ({
            uid: p.uid,
            name: p.name,
            characterId: p.characterId,
            weaponId: p.weaponId,
            skinId: p.skinId,
          }))
        : [
            {
              uid: user.uid,
              name: user.name,
              characterId: selectedChar,
              weaponId: selectedWeapon,
              skinId: selectedSkin,
            },
          ];

    if (!matchPlayers.some((p) => p.uid === user.uid)) {
      matchPlayers.push({
        uid: user.uid,
        name: user.name,
        characterId: selectedChar,
        weaponId: selectedWeapon,
        skinId: selectedSkin,
      });
    }

    let planeAngle = Math.random() * Math.PI * 2;
    let zoneSeed = Math.floor(1 + Math.random() * 999990);
    let matchToken: string | undefined;

    if (useFirebaseMatch && targetRoom) {
      try {
        const started = await startFirebaseRoomMatch(targetRoom.id, user.name, {
          mode: matchMode,
          teamSize: effectiveTeamSize,
          difficulty,
          mapId: selectedMap,
          noBots,
        });
        planeAngle = started.planeAngle;
        zoneSeed = started.zoneSeed;
        matchToken = started.matchToken;
        lastFirebaseMatchTokenRef.current = started.matchToken;
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (msg.startsWith('Aguarde o líder') || msg.startsWith('A sala não existe')) {
          setIsMatchmaking(false);
          setRoomError(msg);
          return;
        }
        // Fallback to local launch only if Firestore update fails for transient reasons
      }
    }

    await launchOnlineMatch({
      mode: matchMode,
      teamSize: effectiveTeamSize,
      difficulty,
      mapId: selectedMap,
      noBots,
      hostUid: user.uid,
      botHostUid: user.uid,
      planeAngle,
      zoneSeed,
      matchToken,
      players: matchPlayers,
    });
  }, [user, activeRoom, matchMode, teamSize, difficulty, noBots, selectedMap, selectedChar, selectedWeapon, selectedSkin, refreshRooms, attachFirebaseRoomSubscription, launchOnlineMatch]);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-zinc-950">
      {/* Dedicated isolated WebGL canvas container */}
      <div ref={mountRef} className="h-full w-full" />

      {engineError && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/95 p-6 text-white">
          <div className="w-full max-w-md rounded-2xl border border-amber-500/40 bg-zinc-900 p-6 text-center space-y-4">
            <h2 className="font-display text-lg font-bold text-amber-400">
              Motor 3D (WebGL) indisponível
            </h2>
            <p className="text-xs text-zinc-300">{engineError}</p>
            <button
              onClick={() => window.location.reload()}
              className="rounded-xl bg-amber-500 px-5 py-2.5 font-display text-sm font-black text-zinc-950 hover:bg-amber-400 cursor-pointer"
            >
              Recarregar Página
            </button>
          </div>
        </div>
      )}

      {engineContextLost && !engineError && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/95 p-6 text-white">
          <div className="w-full max-w-sm rounded-2xl border border-amber-500/40 bg-zinc-900 p-6 text-center space-y-4 shadow-2xl">
            <h2 className="font-display text-lg font-bold text-amber-400">
              Reiniciando Gráfico 3D...
            </h2>
            <p className="text-xs text-zinc-300">
              O navegador pausou a placa de vídeo (WebGL). Clique abaixo se não voltar em 2 segundos.
            </p>
            <button
              onClick={() => {
                setEngineContextLost(false);
                setEngineKey((k) => k + 1);
              }}
              className="rounded-xl bg-amber-500 px-5 py-2.5 font-display text-sm font-black text-zinc-950 hover:bg-amber-400 cursor-pointer"
            >
              Restaurar Tela 3D
            </button>
          </div>
        </div>
      )}

      {screen === 'splash' && (
        <SplashScreen
          user={user}
          settings={settings}
          loadingProgress={splashLoadingPct}
          splashTheme={splashTheme}
          onChangeSplashTheme={(nextTheme) => {
            setSplashTheme(nextTheme);
            engineRef.current?.setSplashTheme(nextTheme);
            gameAudio.unlock();
          }}
          onChristmasAction={(action) => {
            engineRef.current?.triggerChristmasAction(action);
          }}
          onUpdateSettings={handleUpdateSettings}
          onStartGame={handleStartFromSplash}
          onPlayGuest={handlePlayAsGuest}
          onOpenAccount={() => openAuthScreen('name')}
          onLogout={handleLogout}
          onOpenTrailer={() => {
            setTrailerInitialTab('video');
            setShowTrailerModal(true);
          }}
          onOpenChristmasPack={() => {
            setTrailerInitialTab('christmas');
            setShowTrailerModal(true);
          }}
          onOpenCutscene={handleOpenCutscene}
          onOpenBadApple={handleOpenBadApple}
          onOpenPromo2015={handleOpenPromo2015}
          onOpenElGato={handleOpenElGato}
          onOpenTrailerCode={handleOpenTrailerCode}
          onOpenPoolCode={handleOpenPoolCode}
          onOpenToonShort={handleOpenToonShort}
        />
      )}

      {screen === 'auth' && (
        <AuthOverlay
          health={serverHealth}
          step={onboardingStep}
          onStepChange={(nextStep) => {
            setOnboardingStep(nextStep);
            engineRef.current?.setOnboardingStep(nextStep);
          }}
          onBack={() => {
            setSplashLoadingPct(null);
            setScreen('splash');
            engineRef.current?.enterSplash();
          }}
          onAuthenticated={handleAuthenticated}
          onEnterLobbyAfterJump={enterLobbyAfterJump}
          onPlayGuest={handlePlayAsGuest}
        />
      )}

      {screen === 'lobby' && (
        <LobbyUI
          user={user}
          wsConnected={wsConnected}
          p2pPeerCount={p2pPeerCount}
          rooms={rooms}
          activeRoom={activeRoom}
          chatMessages={chatMessages}
          roomError={roomError}
          selectedChar={selectedChar}
          selectedWeapon={selectedWeapon}
          selectedSkin={selectedSkin}
          difficulty={difficulty}
          noBots={noBots}
          matchMode={matchMode}
          teamSize={teamSize}
          selectedMap={selectedMap}
          settings={settings}
          friendRequestsCount={friendRequestCount}
          missionClaimableCount={missionClaimableCount}
          missionCoins={missionsState.coins}
          pendingInvite={pendingInvite}
          onSelectChar={setSelectedChar}
          elGatoOutfit={elGatoOutfit}
          onSelectElGatoOutfit={handleSelectElGatoOutfit}
          onSelectWeapon={setSelectedWeapon}
          onSelectSkin={setSelectedSkin}
          onSelectDifficulty={handleSelectDifficulty}
          onToggleNoBots={handleToggleNoBots}
          onSelectMode={handleSelectMode}
          onSelectTeamSize={handleSelectTeamSize}
          onSelectMap={handleSelectMap}
          selectedGladiatorArena={selectedGladiatorArena}
          onSelectGladiatorArena={setSelectedGladiatorArena}
          onQuickEmote={handleTriggerEmote}
          onOpenWorldMap={() => setShowWorldMap(true)}
          onOpenFriends={() => setShowFriends(true)}
          onOpenShop={() => setShowShop(true)}
          onOpenMissions={() => setShowMissions(true)}
          onOpenEmotes={() => setShowEmotes(true)}
          onAcceptInvite={() => {
            if (!pendingInvite) return;
            const inv = pendingInvite;
            setPendingInvite(null);
            if (auth.currentUser && !wsConnectedRef.current) {
              void respondFirebaseRoomInvite(inv.id, true);
            }
            handleJoinRoom(inv.roomId);
          }}
          onDismissInvite={() => {
            if (pendingInvite && auth.currentUser && !wsConnectedRef.current) {
              void respondFirebaseRoomInvite(pendingInvite.id, false);
            }
            setPendingInvite(null);
          }}
          onUpdateSettings={handleUpdateSettings}
          onRefreshRooms={() => {
            setRoomError(null);
            void refreshRooms();
          }}
          onJoinRoom={handleJoinRoom}
          onLeaveRoom={() => {
            if (fbRoomUnsubRef.current) {
              const roomIdToLeave = activeRoom?.id;
              detachFirebaseRoomSubscription();
              setActiveRoom(null);
              setChatMessages([]);
              if (roomIdToLeave) {
                void leaveFirebaseRoom(roomIdToLeave);
              }
              void refreshRooms();
              return;
            }
            onlineClient.leaveRoom();
          }}
          onCreateRoom={handleCreateRoom}
          onSendChat={(text) => {
            if (auth.currentUser && user && activeRoom && !wsConnectedRef.current) {
              void sendFirebaseRoomChat(activeRoom.id, user.name, text).catch((err) => {
                setRoomError(err instanceof Error ? err.message : 'Erro ao enviar mensagem.');
              });
              return;
            }
            onlineClient.sendChat(text);
          }}
          onUpdateNickname={handleUpdateNickname}
          onOpenAuth={() => openAuthScreen('name')}
          onLogout={handleLogout}
          onStartMatch={handleFindAndStartMatch}
          onOpenCutscene={handleOpenCutscene}
          onOpenTrailer={() => setShowTrailerModal(true)}
          onOpenBadApple={handleOpenBadApple}
          onOpenPromo2015={handleOpenPromo2015}
          onOpenElGato={handleOpenElGato}
          onOpenTrailerCode={handleOpenTrailerCode}
          onOpenPoolCode={handleOpenPoolCode}
          onOpenToonShort={handleOpenToonShort}
          onOpenAnimEditor={() => setShowAnimEditor(true)}
          onOpenIPhoneInstall={() => setShowIPhoneInstall(true)}
          onOpenJ2Prime={() => setShowJ2PrimeModal(true)}
        />
      )}

      {screen === 'lobby' && showFriends && user && (
        <FriendsModal
          user={user}
          activeRoom={activeRoom}
          onClose={() => setShowFriends(false)}
          onFriendCountChange={setFriendRequestCount}
        />
      )}

      {screen === 'lobby' && showShop && (
        <Shop3DScreen
          selectedChar={selectedChar}
          selectedWeapon={selectedWeapon}
          selectedSkin={selectedSkin}
          selectedGlooSkin={selectedGlooSkin}
          equippedCar={equippedCar}
          userCoins={missionsState.coins}
          onSpendCoins={(amount) => {
            setMissionsState(spendCoins(amount));
          }}
          onAddCoins={(amount) => {
            setMissionsState(addCoins(amount));
          }}
          onEquipChar={setSelectedChar}
          elGatoOutfit={elGatoOutfit}
          onSelectElGatoOutfit={handleSelectElGatoOutfit}
          onEquipWeapon={setSelectedWeapon}
          onEquipSkin={setSelectedSkin}
          onEquipGlooSkin={setSelectedGlooSkin}
          onEquipCar={setEquippedCar}
          onTriggerEmote={(emoteId) => {
            setMissionsState(recordEmoteMission());
            engineRef.current?.triggerEmote(emoteId);
          }}
          initialTab={shopInitialTab}
          initialEmote={shopInitialEmote}
          onClose={() => setShowShop(false)}
        />
      )}

      {screen === 'lobby' && showMissions && (
        <DailyMissionsModal
          state={missionsState}
          onClaim={(missionId) => {
            gameAudio.playEmoteSfx();
            setMissionsState(claimMissionReward(missionId));
          }}
          onClose={() => setShowMissions(false)}
        />
      )}

      {showEmotes && (screen === 'lobby' || screen === 'playing') && !showShop && (
        <EmoteWheelModal
          onSelectEmote={handleTriggerEmote}
          onOpenShopForEmote={handleOpenShopForEmote}
          onClose={() => setShowEmotes(false)}
        />
      )}

      {emoteToast && (
        <div className="pointer-events-none fixed left-1/2 top-16 z-50 -translate-x-1/2 rounded-xl border border-amber-400/70 bg-zinc-950/90 px-4 py-2 font-display text-sm font-black text-amber-300 shadow-2xl">
          {emoteToast}
        </div>
      )}

      {screen === 'lobby' && showWorldMap && (
        <WorldMapModal
          selectedMap={selectedMap}
          onSelectMap={handleSelectMap}
          onClose={() => setShowWorldMap(false)}
        />
      )}

      {isCutsceneActive && (
        <Cutscene3DOverlay
          state={cutsceneState}
          onClose={handleCloseCutscene}
          onSeek={(sec) => engineRef.current?.seekCutscene(sec)}
          onTogglePause={(paused) => engineRef.current?.pauseCutscene(paused)}
          getCanvas={() => engineRef.current?.getDomElement() ?? null}
        />
      )}

      {showTrailerModal && (
        <TrailerExportModal
          onClose={() => setShowTrailerModal(false)}
          onOpenCutscene={handleOpenCutscene}
          initialTab={trailerInitialTab}
        />
      )}

      {isMatchmaking && (
        <MatchmakingOverlay
          mode={matchMode}
          teamSize={teamSize}
          difficulty={difficulty}
          mapId={selectedMap}
          stage={mmStage}
          statusText={mmStatus}
          roomsFound={mmRoomsFound}
          matchedRoom={mmMatchedRoom}
          onCancel={handleCancelMatchmaking}
        />
      )}

      {screen === 'playing' && hud && (
        <GameHUD
          hud={hud}
          characterId={selectedChar}
          floatingDamages={floatingDamages}
          killBanner={killBanner}
          settings={settings}
          onRequestPointerLock={() => engineRef.current?.requestPointerLock()}
          onSwitchSlot={(slot) => engineRef.current?.switchWeaponSlot(slot)}
          onUseMedkit={() => engineRef.current?.startHealing()}
          onDeployGloo={() => engineRef.current?.deployGlooWall()}
          onThrowGrenade={() => engineRef.current?.throwGrenade()}
          onThrowC4={() => engineRef.current?.throwC4()}
          onDetonateC4={() => engineRef.current?.detonateAllC4()}
          onResetSandboxBuildings={() => engineRef.current?.resetSandboxBuildings()}
          onToggleSandboxCursorLock={() => engineRef.current?.toggleSandboxCursorLock()}
          onSetSandboxCursorUnlocked={(unlocked) => engineRef.current?.setSandboxCursorUnlocked(unlocked)}
          onSpawnSandboxPlane={() => engineRef.current?.spawnSandboxPlane()}
          onLaunchSandboxAirstrike={() => engineRef.current?.launchSandboxAirstrike()}
          onTriggerSandboxImplosion={() => engineRef.current?.triggerSandboxImplosion()}
          onSpawnSandboxBuilding={(preset) => engineRef.current?.spawnSandboxBuilding(preset)}
          onSpawnSandboxProp={(prop) => engineRef.current?.spawnSandboxProp(prop)}
          onSelectElevatorFloor={(floor) => engineRef.current?.selectElevatorFloor(floor)}
          onCloseElevatorMenu={() => engineRef.current?.closeElevatorMenu()}
          onToggleBuildMode={() => engineRef.current?.toggleBuildMode()}
          onSelectBuildPiece={(piece) => engineRef.current?.setBuildPiece(piece)}
          onSelectBuildMaterial={(mat) => engineRef.current?.setBuildMaterial(mat)}
          onPlaceBuild={() => engineRef.current?.placeActiveBuild()}
          onActivateSkill={() => engineRef.current?.activateCharacterSkill()}
          onInteract={() => engineRef.current?.handleInteract()}
          onJump={() => engineRef.current?.triggerJump()}
          onCrouch={() => engineRef.current?.toggleCrouch()}
          onProne={() => engineRef.current?.toggleProne()}
          onReload={() => engineRef.current?.triggerReload()}
          onFire={(active) => engineRef.current?.triggerFire(active)}
          onToggleAim={() => engineRef.current?.toggleAim()}
          onToggleSprint={() => engineRef.current?.toggleSprint()}
          onSelectTrainingWeapon={(wid) => engineRef.current?.switchTrainingWeapon(wid)}
          onTouchMove={(nx, ny) => engineRef.current?.setTouchMove(nx, ny)}
          onTouchLook={(dx, dy) => engineRef.current?.rotateCameraBy(dx, dy)}
          onUpdateSettings={handleUpdateSettings}
          onToggleFullscreen={() => engineRef.current?.toggleFullscreen()}
          onToggleStreetView={() => engineRef.current?.toggleStreetView()}
          onOpenCake={() => engineRef.current?.openBirthdayCake()}
          onTogglePlaneCamera={() => engineRef.current?.togglePlaneCameraView()}
          onOpenEmotes={() => {
            if (document.pointerLockElement) document.exitPointerLock?.();
            setShowEmotes(true);
          }}
          onEnterVehicleDriver={() => engineRef.current?.enterVehicleRole('driver')}
          onEnterVehiclePassenger={() => engineRef.current?.enterVehicleRole('passenger')}
          onSwitchVehicleSeat={() => engineRef.current?.switchVehicleSeat()}
          onHonkBus={() => engineRef.current?.honkBattleBus()}
          onRequestSquadHelp={() => engineRef.current?.requestSquadHelp()}
          onUseNovoFuturo={() => engineRef.current?.useNovoFuturo()}
          onGiveUpDowned={() => engineRef.current?.giveUpDowned()}
          onCloseVending={() => engineRef.current?.closeVendingShop()}
          onBuyVendingItem={(itemId) => engineRef.current?.buyVendingItem(itemId)}
          onQuitToLobby={() => engineRef.current?.quitMatchWithResult()}
          onOpenBadApple={handleOpenBadApple}
          onOpenPromo2015={handleOpenPromo2015}
          onOpenElGato={handleOpenElGato}
          onOpenTrailerCode={handleOpenTrailerCode}
          onOpenPoolCode={handleOpenPoolCode}
          onOpenToonShort={handleOpenToonShort}
          voiceState={voiceState}
          onToggleVoiceMic={() => void voiceRef.current?.toggleMic()}
          onToggleVoiceSpeaker={() => voiceRef.current?.toggleSpeaker()}
          onTouchWheelie={(active) => engineRef.current?.setTouchWheelie(active)}
          onJetpackButton={(active) => engineRef.current?.setJetpackButton(active)}
          onTouchPlaneClimb={(dir) => engineRef.current?.setTouchPlaneClimb(dir)}
          onTouchPlaneThrottle={(dir) => engineRef.current?.setTouchPlaneThrottle(dir)}
          onSpawnTrainingWave={(armored) => engineRef.current?.spawnTrainingWave(armored)}
          onRefillTrainingLoadout={() => engineRef.current?.refillTrainingLoadout()}
          onResetTrainingStats={() => engineRef.current?.resetTrainingStats()}
          onSpawnTrainingStuntMoto={() => engineRef.current?.spawnTrainingStuntMoto()}
        />
      )}

      {screen === 'ended' && matchResult && (
        <MatchResultModal
          result={matchResult}
          rpDelta={lastRpDelta}
          currentRp={user?.rankPoints ?? loadGuestRp()}
          previousRp={lastPrevRp}
          playerId={user?.numericId || user?.uid}
          settings={settings}
          onCaptureScreenshot={() => engineRef.current?.captureFrameDataUrl() ?? null}
          onPlayAgain={handleFindAndStartMatch}
          onBackToLobby={handleQuitToLobby}
        />
      )}

      {showBadApple && <BadAppleOverlay onClose={handleCloseBadApple} />}

      {showPromo2015 && <Promo2015Modal onClose={handleClosePromo2015} />}

      {showElGato && <ElGatoModal onClose={handleCloseElGato} />}

      {showTrailerCode && <TrailerCodeModal onClose={handleCloseTrailerCode} />}

      {showPoolCode && <PoolShortsModal onClose={handleClosePoolCode} />}

      {toonShortCode && (
        <ToonShortsModal initialCode={toonShortCode} onClose={handleCloseToonShort} />
      )}

      {showAnimEditor && (
        <AnimEditor3DModal
          onClose={() => setShowAnimEditor(false)}
          defaultElGatoOutfit={elGatoOutfit}
        />
      )}

      {showIPhoneInstall && (
        <IPhoneInstallModal
          settings={settings}
          onUpdateSettings={handleUpdateSettings}
          onClose={() => setShowIPhoneInstall(false)}
        />
      )}

      {showJ2PrimeModal && (
        <J2PrimeModal
          settings={settings}
          onUpdateSettings={handleUpdateSettings}
          onClose={() => setShowJ2PrimeModal(false)}
        />
      )}

      {globalUpdate.active && (
        <GlobalUpdateOverlay
          progress={globalUpdate.progress}
          statusText={globalUpdate.statusText}
          updateFinished={globalUpdate.finished}
          buildLabel={globalUpdate.buildLabel}
          onComplete={handleGlobalUpdateComplete}
        />
      )}

      <OfflineIndicator />
      <ClickBurstOverlay screen={screen} />
    </div>
  );
}
