import {
  BotDifficulty,
  CarModelId,
  CarSkinId,
  CharacterId,
  EmoteId,
  FriendProfile,
  GlooSkinId,
  LeaderboardEntry,
  MapId,
  MatchMode,
  MatchPhase,
  MatchStartPayload,
  OnlineRoomDetail,
  OnlineRoomSummary,
  RemotePlayerState,
  RoomChatMessage,
  RoomInvite,
  ServerHealthInfo,
  ServerUser,
  SyncedBotState,
  SyncedBuildPiece,
  SyncedSandboxBarrelItem,
  SyncedSandboxBuilding,
  SyncedSandboxRamp,
  SyncedSandboxVehicle,
  SyncedVehicleState,
  TeamSize,
  WeaponId,
  WeaponSkinId,
} from './types';

const DEFAULT_REMOTE_SERVER_URL = 'https://ais-pre-lvvwkqev4fnxavonjgjwcy-146046715944.us-west2.run.app';
const SERVER_URL_STORAGE_KEY = 'fsr_server_url';

function normalizeServerOrigin(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function isPackagedNativeClient(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as {
    Capacitor?: unknown;
    firestormDesktop?: { isDesktop?: boolean };
  };
  if (w.Capacitor || w.firestormDesktop?.isDesktop) return true;
  if (window.location.protocol === 'file:' || window.location.protocol === 'capacitor:') return true;
  // Capacitor Android serves bundled dist/ over https://localhost
  if (window.location.hostname === 'localhost' && window.location.protocol === 'https:') return true;
  return false;
}

export function getCustomServerUrl(): string {
  try {
    return localStorage.getItem(SERVER_URL_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function setCustomServerUrl(url: string): string {
  const normalized = normalizeServerOrigin(url);
  try {
    if (normalized) {
      localStorage.setItem(SERVER_URL_STORAGE_KEY, normalized);
    } else {
      localStorage.removeItem(SERVER_URL_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
  return normalized;
}

export function getServerBaseUrl(): string {
  const custom = normalizeServerOrigin(getCustomServerUrl());
  if (custom) return custom;

  const envUrl = normalizeServerOrigin(String(import.meta.env.VITE_SERVER_URL || ''));
  if (isPackagedNativeClient()) {
    return envUrl || DEFAULT_REMOTE_SERVER_URL;
  }

  if (typeof window !== 'undefined' && /^https?:$/i.test(window.location.protocol)) {
    return window.location.origin;
  }

  return envUrl || DEFAULT_REMOTE_SERVER_URL;
}

export function apiUrl(path: string): string {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  return `${getServerBaseUrl()}${cleanPath}`;
}

export function wsUrl(path = '/ws'): string {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const base = getServerBaseUrl();
  const parsed = new URL(base);
  const proto = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${parsed.host}${cleanPath}`;
}

export interface OnlineMatchBridge {
  myUid: string;
  myName: string;
  hostUid?: string | null;
  botHostUid?: string | null;
  planeAngle?: number;
  zoneSeed?: number;
  initialPlayers: Array<{
    uid: string;
    name: string;
    characterId: CharacterId;
    weaponId: WeaponId;
    skinId: WeaponSkinId;
  }>;
  sendState: (state: {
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
    aiming: boolean;
    speed: number;
    hp?: number;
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
  }) => void;
  sendFire: (payload: {
    weaponId: WeaponId;
    sx: number;
    sy: number;
    sz: number;
    ex: number;
    ey: number;
    ez: number;
  }) => void;
  sendPvpHit: (payload: {
    targetId: string;
    damage: number;
    isHeadshot: boolean;
    weaponName: string;
  }) => void;
  sendGlooDeploy: (payload: {
    id: string;
    x: number;
    y: number;
    z: number;
    yaw: number;
    skinId?: GlooSkinId;
  }) => void;
  sendGlooDestroy: (id: string) => void;
  sendBuildPlace: (payload: SyncedBuildPiece) => void;
  sendBuildDamage: (payload: { id: string; key?: string; damage: number; x?: number; y?: number; z?: number }) => void;
  sendBuildExplosion: (payload: { x: number; y: number; z: number; radius: number; maxDmg: number; isC4: boolean }) => void;
  sendLootPickup: (lootId: string) => void;
  sendBotsSync: (bots: Array<SyncedBotState & { n?: string }>) => void;
  sendBotFire: (payload: {
    botId: string;
    weaponId: WeaponId;
    sx: number;
    sy: number;
    sz: number;
    ex: number;
    ey: number;
    ez: number;
  }) => void;
  sendBotHitPlayer: (payload: {
    targetUid: string;
    damage: number;
    botName: string;
    isHeadshot: boolean;
  }) => void;
  sendBotHit: (payload: {
    botId: string;
    botName: string;
    damage: number;
    maxHp: number;
    isHeadshot: boolean;
    weaponName: string;
    x: number;
    y: number;
    z: number;
  }) => boolean;
  sendBotEnvDeath: (payload: {
    botId: string;
    botName: string;
    killerName: string;
    weaponName: string;
    isHeadshot: boolean;
    x: number;
    y: number;
    z: number;
  }) => void;
  sendBotRespawn: (payload: {
    botId: string;
    hp: number;
    maxHp: number;
    x: number;
    y: number;
    z: number;
  }) => void;
  sendBotsRoundReset: () => void;
  sendVehicleEnter: (payload: {
    vehicleId: string;
    role: 'driver' | 'passenger' | 'auto';
    kind?: 'jeep' | 'supercar' | 'surfboard' | 'motorcycle' | 'plane';
    carId?: CarModelId;
    skinId?: CarSkinId;
    x: number;
    y: number;
    z: number;
    yaw: number;
    hp: number;
    maxHp: number;
    maxSeats?: number;
  }) => void;
  sendVehicleSwitchSeat: (vehicleId: string, targetSeat?: number) => void;
  sendVehicleExit: (vehicleId: string) => void;
  sendVehicleUpdate: (payload: {
    vehicleId: string;
    x: number;
    y: number;
    z: number;
    yaw: number;
    speed: number;
    wheeliePitch?: number;
    hp: number;
  }) => void;
  sendSandboxVehicleSpawn: (payload: SyncedSandboxVehicle) => void;
  sendSandboxBuildingSpawn: (payload: SyncedSandboxBuilding) => void;
  sendSandboxRampSpawn: (payload: SyncedSandboxRamp) => void;
  sendSandboxBarrelsSpawn: (items: SyncedSandboxBarrelItem[]) => void;
  sendAirdropSpawn: (payload: { id: string; x: number; z: number }) => void;
  sendAirdropLoot: (id: string) => void;
  sendBarrelExplode: (id: string) => void;
  sendGrenadeThrow: (payload: {
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    fuse: number;
  }) => void;
  sendMatchEnded: () => void;
  subscribe: (handlers: OnlineMatchHandlers) => () => void;
}

export interface OnlineMatchHandlers {
  onRemoteState: (state: RemotePlayerState) => void;
  onRemoteFire: (data: {
    uid: string;
    weaponId: WeaponId;
    sx: number;
    sy: number;
    sz: number;
    ex: number;
    ey: number;
    ez: number;
  }) => void;
  onRemoteGloo: (data: { id: string; x: number; y: number; z: number; yaw: number; skinId?: GlooSkinId }) => void;
  onRemoteGlooDestroy: (id: string) => void;
  onRemoteBuildPlace?: (piece: SyncedBuildPiece) => void;
  onRemoteBuildDamage?: (data: { id: string; key?: string; damage: number; x?: number; y?: number; z?: number }) => void;
  onRemoteBuildExplosion?: (data: { x: number; y: number; z: number; radius: number; maxDmg: number; isC4: boolean }) => void;
  onRemoteSandboxVehicleSpawn?: (veh: SyncedSandboxVehicle) => void;
  onRemoteSandboxBuildingSpawn?: (bldg: SyncedSandboxBuilding) => void;
  onRemoteSandboxRampSpawn?: (ramp: SyncedSandboxRamp) => void;
  onRemoteSandboxBarrelsSpawn?: (items: SyncedSandboxBarrelItem[]) => void;
  onRemoteLootPickup: (lootId: string) => void;
  onYouWereHit: (data: { damage: number; attackerName: string; isHeadshot: boolean }) => void;
  onPvpEliminated: (data: {
    killerUid: string;
    killerName: string;
    victimUid: string;
    victimName: string;
    weaponName: string;
    isHeadshot: boolean;
  }) => void;
  onBotHostChanged: (botHostUid: string | null) => void;
  onBotsSync: (bots: SyncedBotState[]) => void;
  onBotFire: (data: {
    botId: string;
    weaponId: WeaponId;
    sx: number;
    sy: number;
    sz: number;
    ex: number;
    ey: number;
    ez: number;
  }) => void;
  onBotDamaged: (data: {
    botId: string;
    hp: number;
    downed?: boolean;
    attackerUid?: string;
    isHeadshot?: boolean;
    botName?: string;
    weaponName?: string;
  }) => void;
  onBotKilled: (data: {
    botId: string;
    killerUid: string;
    killerName: string;
    botName: string;
    weaponName: string;
    isHeadshot: boolean;
    x: number;
    y: number;
    z: number;
  }) => void;
  onBotRespawn: (data: { botId: string; hp: number; maxHp: number; x: number; y: number; z: number }) => void;
  onVehicleSync: (vehicle: SyncedVehicleState) => void;
  onVehicleRejected: (reason: string) => void;
  onAirdropSpawn: (data: { id: string; x: number; z: number }) => void;
  onAirdropLooted: (id: string) => void;
  onBarrelExploded: (id: string) => void;
  onRemoteGrenade: (data: {
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    fuse: number;
  }) => void;
  onRemoteLeave: (uid: string) => void;
}

export interface OnlineAppEvents {
  onConnectionChange?: (connected: boolean) => void;
  onRoomJoined?: (room: OnlineRoomDetail) => void;
  onRoomUpdate?: (room: OnlineRoomDetail) => void;
  onRoomLeft?: () => void;
  onRoomError?: (error: string) => void;
  onChatMessage?: (message: RoomChatMessage) => void;
  onRemoteLobbyEmote?: (data: { uid: string; emoteId: string }) => void;
  onMatchStarted?: (payload: MatchStartPayload) => void;
  onAuthInvalid?: () => void;
  onFriendUpdate?: (data: { reason: string; fromName?: string }) => void;
  onRoomInvite?: (invite: RoomInvite) => void;
}

export interface VoiceSignalHandlers {
  onPeersList: (peers: Array<{ uid: string; name: string }>) => void;
  onOffer: (data: { fromUid: string; fromName: string; sdp: RTCSessionDescriptionInit }) => void;
  onAnswer: (data: { fromUid: string; sdp: RTCSessionDescriptionInit }) => void;
  onIce: (data: { fromUid: string; candidate: RTCIceCandidateInit }) => void;
  onVoiceState: (data: { uid: string; muted: boolean; speaking: boolean }) => void;
  onPeerLeave: (uid: string) => void;
}

class OnlineNetworkClient {
  // Token kept strictly in JS memory (never persisted to localStorage/sessionStorage)
  private authToken: string | null = null;
  private currentUser: ServerUser | null = null;
  private ws: WebSocket | null = null;
  private wsAuthed = false;
  private reconnectTimer: number | null = null;
  private pendingJoinRoom: {
    roomId: string;
    characterId: CharacterId;
    weaponId: WeaponId;
    skinId: WeaponSkinId;
  } | null = null;

  private appEvents: OnlineAppEvents = {};
  private matchHandlers: Set<OnlineMatchHandlers> = new Set();
  private voiceHandlers: Set<VoiceSignalHandlers> = new Set();

  public setAppEvents(events: OnlineAppEvents) {
    this.appEvents = events;
  }

  public getUser(): ServerUser | null {
    return this.currentUser;
  }

  public isConnected(): boolean {
    return Boolean(this.ws && this.ws.readyState === WebSocket.OPEN && this.wsAuthed);
  }

  private authHeaders(): HeadersInit {
    const base: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Requested-With': 'FirestormClient',
    };
    if (this.authToken) {
      base.Authorization = `Bearer ${this.authToken}`;
    }
    return base;
  }

  public async fetchHealth(): Promise<ServerHealthInfo> {
    const controller = new AbortController();
    const timeoutMs = isPackagedNativeClient() ? 3500 : 6500;
    const timer = window.setTimeout(() => controller.abort(new Error('Health check timeout')), timeoutMs);
    try {
      const res = await fetch(apiUrl('/api/health'), { signal: controller.signal });
      const contentType = res.headers.get('content-type') || '';
      if (!res.ok || !contentType.includes('application/json')) {
        return { ok: false, googleClientId: '', onlinePlayers: 0, activeRooms: 0 };
      }
      const data = (await res.json()) as ServerHealthInfo;
      if (!data || data.ok !== true) {
        return { ok: false, googleClientId: '', onlinePlayers: 0, activeRooms: 0 };
      }
      return data;
    } catch {
      return { ok: false, googleClientId: '', onlinePlayers: 0, activeRooms: 0 };
    } finally {
      window.clearTimeout(timer);
    }
  }

  public async fetchAuthChallenge(): Promise<{
    challengeToken: string;
    question: string;
    powSalt: string;
    powPrefix: string;
  }> {
    const res = await fetch(apiUrl('/api/auth/challenge'));
    if (!res.ok) throw new Error('Falha ao obter desafio anti-bot.');
    return (await res.json()) as {
      challengeToken: string;
      question: string;
      powSalt: string;
      powPrefix: string;
    };
  }

  public async checkNickname(name: string): Promise<{
    valid: boolean;
    available: boolean;
    normalized: string;
    reason?: string;
    suggestions?: string[];
  }> {
    const res = await fetch(
      apiUrl(
        `/api/auth/check-nick?name=${encodeURIComponent(name)}&excludeUid=${encodeURIComponent(
          this.currentUser?.uid || ''
        )}`
      )
    );
    if (!res.ok) throw new Error('Erro ao verificar nick.');
    return (await res.json()) as {
      valid: boolean;
      available: boolean;
      normalized: string;
      reason?: string;
      suggestions?: string[];
    };
  }

  public async solveProofOfWork(powSalt: string, powPrefix: string): Promise<string> {
    const encoder = new TextEncoder();
    for (let nonce = 0; nonce < 150000; nonce++) {
      const data = encoder.encode(`${powSalt}:${nonce}`);
      const hashBuf = await window.crypto.subtle.digest('SHA-256', data);
      const bytes = new Uint8Array(hashBuf);
      // Fast check for prefix '000' (first byte == 0x00 and high nibble of second byte == 0x0)
      if (powPrefix === '000' && bytes[0] === 0 && (bytes[1] >> 4) === 0) {
        return String(nonce);
      }
      const hex = Array.from(bytes)
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      if (hex.startsWith(powPrefix)) {
        return String(nonce);
      }
    }
    return '0';
  }

  public async restoreSession(): Promise<ServerUser | null> {
    const savedToken = localStorage.getItem('fsr_auth_token');
    if (savedToken && !this.authToken) {
      this.authToken = savedToken;
    }
    try {
      const headers: Record<string, string> = { 'X-Requested-With': 'FirestormClient' };
      if (this.authToken) {
        headers.Authorization = `Bearer ${this.authToken}`;
      }
      const res = await fetch(apiUrl('/api/auth/me'), {
        method: 'GET',
        credentials: 'same-origin',
        headers,
      });
      if (!res.ok) {
        return null;
      }
      const data = (await res.json()) as { token?: string; user?: ServerUser };
      if (!data.token || !data.user) return null;
      this.authToken = data.token;
      this.currentUser = data.user;
      localStorage.setItem('fsr_auth_token', data.token);
      localStorage.setItem('fsr_last_user', JSON.stringify(data.user));
      this.connectWebSocket();
      return data.user;
    } catch {
      return null;
    }
  }

  public async registerAccount(payload: {
    name: string;
    password: string;
    challengeToken: string;
    mathAnswer: number;
    powNonce: string;
    website?: string;
  }): Promise<ServerUser> {
    const res = await fetch(apiUrl('/api/auth/register'), {
      method: 'POST',
      credentials: 'same-origin',
      headers: this.authHeaders(),
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as {
      token?: string;
      user?: ServerUser;
      error?: string;
    };
    if (!res.ok || !data.token || !data.user) {
      throw new Error(data.error || 'Falha ao criar conta protegida.');
    }
    this.authToken = data.token;
    this.currentUser = data.user;
    localStorage.setItem('fsr_auth_token', data.token);
    localStorage.setItem('fsr_last_user', JSON.stringify(data.user));
    this.connectWebSocket();
    return data.user;
  }

  public async loginAccount(payload: {
    name: string;
    password: string;
    challengeToken: string;
    mathAnswer: number;
    powNonce: string;
    website?: string;
  }): Promise<ServerUser> {
    const res = await fetch(apiUrl('/api/auth/login'), {
      method: 'POST',
      credentials: 'same-origin',
      headers: this.authHeaders(),
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as { token?: string; user?: ServerUser; error?: string };
    if (!res.ok || !data.token || !data.user) {
      throw new Error(data.error || 'Falha ao entrar na conta.');
    }
    this.authToken = data.token;
    this.currentUser = data.user;
    localStorage.setItem('fsr_auth_token', data.token);
    localStorage.setItem('fsr_last_user', JSON.stringify(data.user));
    this.connectWebSocket();
    return data.user;
  }

  public async loginWithGoogle(payload: { idToken?: string; accessToken?: string }): Promise<ServerUser> {
    const res = await fetch(apiUrl('/api/auth/google'), {
      method: 'POST',
      credentials: 'same-origin',
      headers: this.authHeaders(),
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as { token?: string; user?: ServerUser; error?: string };
    if (!res.ok || !data.token || !data.user) {
      throw new Error(data.error || 'Falha ao autenticar com o Google.');
    }
    this.authToken = data.token;
    this.currentUser = data.user;
    localStorage.setItem('fsr_auth_token', data.token);
    localStorage.setItem('fsr_last_user', JSON.stringify(data.user));
    this.connectWebSocket();
    return data.user;
  }

  public async exchangeFirebaseToken(idToken: string, preferredName?: string): Promise<ServerUser | null> {
    try {
      const res = await fetch(apiUrl('/api/auth/firebase'), {
        method: 'POST',
        credentials: 'same-origin',
        headers: this.authHeaders(),
        body: JSON.stringify({ idToken, preferredName }),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { token?: string; user?: ServerUser };
      if (!data.token || !data.user) return null;
      this.authToken = data.token;
      this.currentUser = data.user;
      localStorage.setItem('fsr_auth_token', data.token);
      localStorage.setItem('fsr_last_user', JSON.stringify(data.user));
      this.connectWebSocket();
      return data.user;
    } catch {
      return null;
    }
  }

  public async updateNickname(name: string): Promise<ServerUser> {
    const res = await fetch(apiUrl('/api/profile/name'), {
      method: 'PATCH',
      credentials: 'same-origin',
      headers: this.authHeaders(),
      body: JSON.stringify({ name }),
    });
    const data = (await res.json()) as { user?: ServerUser; error?: string };
    if (!res.ok || !data.user) {
      throw new Error(data.error || 'Não foi possível atualizar o apelido.');
    }
    this.currentUser = data.user;
    return data.user;
  }

  public async fetchRooms(): Promise<OnlineRoomSummary[]> {
    const res = await fetch(apiUrl('/api/rooms'));
    if (!res.ok) throw new Error('Erro ao carregar salas.');
    const data = (await res.json()) as { rooms: OnlineRoomSummary[] };
    return data.rooms || [];
  }

  public async createRoom(
    name: string,
    mode: MatchMode,
    difficulty: BotDifficulty,
    mapId: MapId = 'bermuda2',
    teamSize: TeamSize = 'solo',
    noBots = false
  ): Promise<OnlineRoomSummary> {
    const res = await fetch(apiUrl('/api/rooms'), {
      method: 'POST',
      credentials: 'same-origin',
      headers: this.authHeaders(),
      body: JSON.stringify({ name, mode, teamSize, difficulty, mapId, noBots, isPublic: true }),
    });
    const data = (await res.json()) as { room?: OnlineRoomSummary; error?: string };
    if (!res.ok || !data.room) {
      throw new Error(data.error || 'Erro ao criar sala.');
    }
    return data.room;
  }

  public async fetchFriends(): Promise<{
    friends: FriendProfile[];
    incoming: FriendProfile[];
    sent: FriendProfile[];
  }> {
    const res = await fetch(apiUrl('/api/friends'), {
      credentials: 'same-origin',
      headers: this.authHeaders(),
    });
    const data = (await res.json()) as {
      friends?: FriendProfile[];
      incoming?: FriendProfile[];
      sent?: FriendProfile[];
      error?: string;
    };
    if (!res.ok) throw new Error(data.error || 'Erro ao carregar amigos.');
    return {
      friends: data.friends || [],
      incoming: data.incoming || [],
      sent: data.sent || [],
    };
  }

  public async searchPlayers(query: string): Promise<FriendProfile[]> {
    const res = await fetch(apiUrl(`/api/players/search?q=${encodeURIComponent(query)}`), {
      credentials: 'same-origin',
      headers: this.authHeaders(),
    });
    const data = (await res.json()) as { players?: FriendProfile[]; error?: string };
    if (!res.ok) throw new Error(data.error || 'Erro ao buscar jogadores.');
    return data.players || [];
  }

  public async sendFriendRequest(payload: { targetUid?: string; query?: string }): Promise<{
    status: string;
    target: FriendProfile;
  }> {
    const res = await fetch(apiUrl('/api/friends/request'), {
      method: 'POST',
      credentials: 'same-origin',
      headers: this.authHeaders(),
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as { status?: string; target?: FriendProfile; error?: string };
    if (!res.ok || !data.target) {
      throw new Error(data.error || 'Não foi possível enviar pedido.');
    }
    return { status: data.status || 'sent', target: data.target };
  }

  public async respondFriendRequest(fromUid: string, accept: boolean): Promise<void> {
    const res = await fetch(apiUrl('/api/friends/respond'), {
      method: 'POST',
      credentials: 'same-origin',
      headers: this.authHeaders(),
      body: JSON.stringify({ fromUid, accept }),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(data.error || 'Erro ao responder solicitação.');
    }
  }

  public async removeFriend(targetUid: string): Promise<void> {
    const res = await fetch(apiUrl(`/api/friends/${encodeURIComponent(targetUid)}`), {
      method: 'DELETE',
      credentials: 'same-origin',
      headers: this.authHeaders(),
    });
    if (!res.ok) {
      throw new Error('Erro ao remover amigo.');
    }
  }

  public async inviteFriendToRoom(friendUid: string, roomId: string): Promise<void> {
    const res = await fetch(apiUrl('/api/friends/invite'), {
      method: 'POST',
      credentials: 'same-origin',
      headers: this.authHeaders(),
      body: JSON.stringify({ friendUid, roomId }),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      throw new Error(data.error || 'Erro ao convidar amigo.');
    }
  }

  public async fetchLeaderboard(): Promise<LeaderboardEntry[]> {
    const res = await fetch(apiUrl('/api/leaderboard'));
    if (!res.ok) throw new Error('Erro ao carregar ranking.');
    const data = (await res.json()) as { leaderboard: LeaderboardEntry[] };
    return data.leaderboard || [];
  }

  public async reportMatchResult(result: {
    kills: number;
    damageDealt: number;
    booyah: boolean;
    placement: number;
    mode?: MatchMode;
  }): Promise<{ user: ServerUser; rpDelta: number; previousRp?: number; newRp?: number } | null> {
    if (!this.authToken) return null;
    try {
      const res = await fetch(apiUrl('/api/match/report'), {
        method: 'POST',
        credentials: 'same-origin',
        headers: this.authHeaders(),
        body: JSON.stringify(result),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as {
        user: ServerUser;
        rpDelta: number;
        previousRp?: number;
        newRp?: number;
      };
      this.currentUser = data.user;
      return data;
    } catch {
      return null;
    }
  }

  public logout() {
    const headers = this.authHeaders();
    fetch(apiUrl('/api/auth/logout'), {
      method: 'POST',
      credentials: 'same-origin',
      headers,
    }).catch(() => {});
    this.authToken = null;
    this.currentUser = null;
    localStorage.removeItem('fsr_auth_token');
    localStorage.removeItem('fsr_last_user');
    this.pendingJoinRoom = null;
    this.disconnectWebSocket();
  }

  private disconnectWebSocket() {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.wsAuthed = false;
    if (this.ws) {
      this.ws.onclose = null;
      this.ws.close();
      this.ws = null;
    }
    this.appEvents.onConnectionChange?.(false);
  }

  public reconnectNow() {
    this.disconnectWebSocket();
    if (this.authToken) {
      this.connectWebSocket();
    }
  }

  private connectWebSocket() {
    if (!this.authToken) return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    const ws = new WebSocket(wsUrl('/ws'));
    this.ws = ws;
    this.wsAuthed = false;

    ws.onopen = () => {
      if (this.authToken) {
        ws.send(JSON.stringify({ type: 'auth', token: this.authToken }));
      }
    };

    ws.onmessage = (ev) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
      } catch {
        return;
      }

      switch (msg.type) {
        case 'auth_ok':
          this.wsAuthed = true;
          this.appEvents.onConnectionChange?.(true);
          if (this.pendingJoinRoom) {
            const p = this.pendingJoinRoom;
            this.pendingJoinRoom = null;
            this.joinRoom(p.roomId, p.characterId, p.weaponId, p.skinId);
          }
          break;
        case 'auth_error':
          this.wsAuthed = false;
          this.appEvents.onAuthInvalid?.();
          break;
        case 'anti_cheat_kick':
          this.wsAuthed = false;
          this.appEvents.onRoomError?.(String(msg.reason || 'Bloqueado pelo sistema Anti-Hack.'));
          this.appEvents.onAuthInvalid?.();
          break;
        case 'room_joined':
          this.appEvents.onRoomJoined?.(msg.room as OnlineRoomDetail);
          break;
        case 'room_update':
          this.appEvents.onRoomUpdate?.(msg.room as OnlineRoomDetail);
          break;
        case 'room_left':
          this.appEvents.onRoomLeft?.();
          break;
        case 'room_error':
          this.appEvents.onRoomError?.(String(msg.error || 'Erro na sala.'));
          break;
        case 'chat_msg':
          this.appEvents.onChatMessage?.(msg.message as RoomChatMessage);
          break;
        case 'remote_lobby_emote':
          this.appEvents.onRemoteLobbyEmote?.({
            uid: String(msg.uid || ''),
            emoteId: String(msg.emoteId || ''),
          });
          break;
        case 'friend_update':
          this.appEvents.onFriendUpdate?.({
            reason: String(msg.reason || ''),
            fromName: typeof msg.fromName === 'string' ? msg.fromName : undefined,
          });
          break;
        case 'room_invite':
          if (msg.invite) {
            this.appEvents.onRoomInvite?.(msg.invite as RoomInvite);
          }
          break;
        case 'match_started':
          this.appEvents.onMatchStarted?.({
            mode: (msg.mode as MatchMode) || 'classic',
            teamSize: (msg.teamSize as TeamSize) || 'solo',
            difficulty: msg.difficulty as BotDifficulty,
            mapId:
              msg.mapId === 'bermuda'
                ? 'bermuda'
                : msg.mapId === 'laguna'
                ? 'laguna'
                : msg.mapId === 'metropole'
                ? 'metropole'
                : msg.mapId === 'ruina'
                ? 'ruina'
                : msg.mapId === 'sandbox'
                ? 'sandbox'
                : 'bermuda2',
            noBots: Boolean(msg.noBots),
            hostUid: typeof msg.hostUid === 'string' ? msg.hostUid : null,
            botHostUid: typeof msg.botHostUid === 'string' ? msg.botHostUid : null,
            planeAngle: Number(msg.planeAngle) || 0,
            zoneSeed: Number(msg.zoneSeed) || 0,
            players: (msg.players as MatchStartPayload['players']) || [],
          });
          break;
        case 'remote_state':
          this.matchHandlers.forEach((h) => h.onRemoteState(msg as unknown as RemotePlayerState));
          break;
        case 'remote_fire':
          this.matchHandlers.forEach((h) =>
            h.onRemoteFire({
              uid: String(msg.uid),
              weaponId: (msg.weaponId as WeaponId) || 'm4a1',
              sx: Number(msg.sx) || 0,
              sy: Number(msg.sy) || 0,
              sz: Number(msg.sz) || 0,
              ex: Number(msg.ex) || 0,
              ey: Number(msg.ey) || 0,
              ez: Number(msg.ez) || 0,
            })
          );
          break;
        case 'remote_gloo':
          this.matchHandlers.forEach((h) =>
            h.onRemoteGloo({
              id: String(msg.id),
              x: Number(msg.x) || 0,
              y: Number(msg.y) || 0,
              z: Number(msg.z) || 0,
              yaw: Number(msg.yaw) || 0,
              skinId: typeof msg.skinId === 'string' ? (msg.skinId as GlooSkinId) : 'default',
            })
          );
          break;
        case 'remote_gloo_destroy':
          this.matchHandlers.forEach((h) => h.onRemoteGlooDestroy(String(msg.id || '')));
          break;
        case 'build_place':
          if (msg.piece) {
            this.matchHandlers.forEach((h) => h.onRemoteBuildPlace?.(msg.piece as SyncedBuildPiece));
          }
          break;
        case 'build_damage':
          this.matchHandlers.forEach((h) =>
            h.onRemoteBuildDamage?.({
              id: String(msg.id || ''),
              key: typeof msg.key === 'string' ? msg.key : undefined,
              damage: Number(msg.damage) || 0,
              x: typeof msg.x === 'number' ? msg.x : undefined,
              y: typeof msg.y === 'number' ? msg.y : undefined,
              z: typeof msg.z === 'number' ? msg.z : undefined,
            })
          );
          break;
        case 'build_explosion':
          this.matchHandlers.forEach((h) =>
            h.onRemoteBuildExplosion?.({
              x: Number(msg.x) || 0,
              y: Number(msg.y) || 0,
              z: Number(msg.z) || 0,
              radius: Number(msg.radius) || 6,
              maxDmg: Number(msg.maxDmg) || 150,
              isC4: Boolean(msg.isC4),
            })
          );
          break;
        case 'sandbox_vehicle_spawn':
          if (msg.vehicle) {
            this.matchHandlers.forEach((h) => h.onRemoteSandboxVehicleSpawn?.(msg.vehicle as SyncedSandboxVehicle));
          }
          break;
        case 'sandbox_building_spawn':
          if (msg.building) {
            this.matchHandlers.forEach((h) =>
              h.onRemoteSandboxBuildingSpawn?.(msg.building as SyncedSandboxBuilding)
            );
          }
          break;
        case 'sandbox_ramp_spawn':
          if (msg.ramp) {
            this.matchHandlers.forEach((h) => h.onRemoteSandboxRampSpawn?.(msg.ramp as SyncedSandboxRamp));
          }
          break;
        case 'sandbox_barrels_spawn':
          if (Array.isArray(msg.items)) {
            this.matchHandlers.forEach((h) =>
              h.onRemoteSandboxBarrelsSpawn?.(msg.items as SyncedSandboxBarrelItem[])
            );
          }
          break;
        case 'remote_loot_pickup':
          this.matchHandlers.forEach((h) => h.onRemoteLootPickup(String(msg.lootId || '')));
          break;
        case 'you_were_hit':
          this.matchHandlers.forEach((h) =>
            h.onYouWereHit({
              damage: Number(msg.damage) || 0,
              attackerName: String(msg.attackerName || 'Jogador'),
              isHeadshot: Boolean(msg.isHeadshot),
            })
          );
          break;
        case 'pvp_eliminated':
          this.matchHandlers.forEach((h) =>
            h.onPvpEliminated({
              killerUid: String(msg.killerUid),
              killerName: String(msg.killerName),
              victimUid: String(msg.victimUid),
              victimName: String(msg.victimName),
              weaponName: String(msg.weaponName || 'Arma'),
              isHeadshot: Boolean(msg.isHeadshot),
            })
          );
          break;
        case 'bot_host_changed':
          this.matchHandlers.forEach((h) =>
            h.onBotHostChanged(typeof msg.botHostUid === 'string' ? msg.botHostUid : null)
          );
          break;
        case 'bots_sync':
          if (Array.isArray(msg.bots)) {
            this.matchHandlers.forEach((h) => h.onBotsSync(msg.bots as SyncedBotState[]));
          }
          break;
        case 'bot_fire':
          this.matchHandlers.forEach((h) =>
            h.onBotFire({
              botId: String(msg.botId || ''),
              weaponId: (msg.weaponId as WeaponId) || 'm4a1',
              sx: Number(msg.sx) || 0,
              sy: Number(msg.sy) || 0,
              sz: Number(msg.sz) || 0,
              ex: Number(msg.ex) || 0,
              ey: Number(msg.ey) || 0,
              ez: Number(msg.ez) || 0,
            })
          );
          break;
        case 'bot_damaged':
          this.matchHandlers.forEach((h) =>
            h.onBotDamaged({
              botId: String(msg.botId || ''),
              hp: Number(msg.hp) || 0,
              downed: Boolean(msg.downed),
              attackerUid: typeof msg.attackerUid === 'string' ? msg.attackerUid : undefined,
              isHeadshot: Boolean(msg.isHeadshot),
              botName: typeof msg.botName === 'string' ? msg.botName : undefined,
              weaponName: typeof msg.weaponName === 'string' ? msg.weaponName : undefined,
            })
          );
          break;
        case 'bot_killed':
          this.matchHandlers.forEach((h) =>
            h.onBotKilled({
              botId: String(msg.botId || ''),
              killerUid: String(msg.killerUid || ''),
              killerName: String(msg.killerName || 'Combatente'),
              botName: String(msg.botName || 'Bot'),
              weaponName: String(msg.weaponName || 'Arma'),
              isHeadshot: Boolean(msg.isHeadshot),
              x: Number(msg.x) || 0,
              y: Number(msg.y) || 0,
              z: Number(msg.z) || 0,
            })
          );
          break;
        case 'bot_respawn':
          this.matchHandlers.forEach((h) =>
            h.onBotRespawn({
              botId: String(msg.botId || ''),
              hp: Number(msg.hp) || 180,
              maxHp: Number(msg.maxHp) || 180,
              x: Number(msg.x) || 0,
              y: Number(msg.y) || 0,
              z: Number(msg.z) || 0,
            })
          );
          break;
        case 'vehicle_sync':
          if (msg.vehicle) {
            this.matchHandlers.forEach((h) => h.onVehicleSync(msg.vehicle as SyncedVehicleState));
          }
          break;
        case 'vehicle_rejected':
          this.matchHandlers.forEach((h) => h.onVehicleRejected(String(msg.reason || 'Jipe indisponível.')));
          break;
        case 'airdrop_spawn':
          this.matchHandlers.forEach((h) =>
            h.onAirdropSpawn({
              id: String(msg.id || ''),
              x: Number(msg.x) || 0,
              z: Number(msg.z) || 0,
            })
          );
          break;
        case 'airdrop_looted':
          this.matchHandlers.forEach((h) => h.onAirdropLooted(String(msg.id || '')));
          break;
        case 'barrel_exploded':
          this.matchHandlers.forEach((h) => h.onBarrelExploded(String(msg.id || '')));
          break;
        case 'remote_grenade':
          this.matchHandlers.forEach((h) =>
            h.onRemoteGrenade({
              x: Number(msg.x) || 0,
              y: Number(msg.y) || 0,
              z: Number(msg.z) || 0,
              vx: Number(msg.vx) || 0,
              vy: Number(msg.vy) || 0,
              vz: Number(msg.vz) || 0,
              fuse: Number(msg.fuse) || 2.2,
            })
          );
          break;
        case 'remote_leave':
          this.matchHandlers.forEach((h) => h.onRemoteLeave(String(msg.uid)));
          this.voiceHandlers.forEach((h) => h.onPeerLeave(String(msg.uid)));
          break;
        case 'voice_peers':
          if (Array.isArray(msg.peers)) {
            this.voiceHandlers.forEach((h) =>
              h.onPeersList(msg.peers as Array<{ uid: string; name: string }>)
            );
          }
          break;
        case 'rtc_offer':
          if (msg.sdp && typeof msg.fromUid === 'string') {
            this.voiceHandlers.forEach((h) =>
              h.onOffer({
                fromUid: String(msg.fromUid),
                fromName: String(msg.fromName || 'Aliado'),
                sdp: msg.sdp as RTCSessionDescriptionInit,
              })
            );
          }
          break;
        case 'rtc_answer':
          if (msg.sdp && typeof msg.fromUid === 'string') {
            this.voiceHandlers.forEach((h) =>
              h.onAnswer({
                fromUid: String(msg.fromUid),
                sdp: msg.sdp as RTCSessionDescriptionInit,
              })
            );
          }
          break;
        case 'rtc_ice':
          if (msg.candidate && typeof msg.fromUid === 'string') {
            this.voiceHandlers.forEach((h) =>
              h.onIce({
                fromUid: String(msg.fromUid),
                candidate: msg.candidate as RTCIceCandidateInit,
              })
            );
          }
          break;
        case 'voice_state':
          if (typeof msg.uid === 'string') {
            this.voiceHandlers.forEach((h) =>
              h.onVoiceState({
                uid: String(msg.uid),
                muted: Boolean(msg.muted),
                speaking: Boolean(msg.speaking),
              })
            );
          }
          break;
      }
    };

    ws.onerror = () => {
      try {
        ws.close();
      } catch {
        // ignore close errors on failed handshake
      }
    };

    ws.onclose = () => {
      this.wsAuthed = false;
      this.ws = null;
      this.appEvents.onConnectionChange?.(false);
      if (this.authToken && this.reconnectTimer === null) {
        this.reconnectTimer = window.setTimeout(() => {
          this.reconnectTimer = null;
          this.connectWebSocket();
        }, 2000);
      }
    };
  }

  private sendWs(payload: unknown): boolean {
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.wsAuthed) {
      this.ws.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }

  public joinRoom(roomId: string, characterId: CharacterId, weaponId: WeaponId, skinId: WeaponSkinId) {
    if (!this.isConnected()) {
      this.pendingJoinRoom = { roomId, characterId, weaponId, skinId };
      this.connectWebSocket();
      return;
    }
    this.sendWs({ type: 'join_room', roomId, characterId, weaponId, skinId });
  }

  public leaveRoom() {
    this.pendingJoinRoom = null;
    this.sendWs({ type: 'leave_room' });
  }

  public updateLoadout(characterId: CharacterId, weaponId: WeaponId, skinId: WeaponSkinId) {
    this.sendWs({ type: 'update_loadout', characterId, weaponId, skinId });
  }

  public updateRoomSettings(patch: {
    mode?: MatchMode;
    teamSize?: TeamSize;
    difficulty?: BotDifficulty;
    mapId?: MapId;
    noBots?: boolean;
  }) {
    this.sendWs({ type: 'update_room_settings', ...patch });
  }

  public sendLobbyEmote(emoteId: string) {
    this.sendWs({ type: 'lobby_emote', emoteId });
  }

  public sendChat(text: string) {
    this.sendWs({ type: 'chat', text });
  }

  public startRoomMatch() {
    this.sendWs({ type: 'start_match' });
  }

  public subscribeVoice(handlers: VoiceSignalHandlers): () => void {
    this.voiceHandlers.add(handlers);
    return () => {
      this.voiceHandlers.delete(handlers);
    };
  }

  public requestVoicePeers() {
    this.sendWs({ type: 'voice_get_peers' });
  }

  public sendRtcOffer(targetUid: string, sdp: RTCSessionDescriptionInit) {
    this.sendWs({ type: 'rtc_offer', targetUid, sdp });
  }

  public sendRtcAnswer(targetUid: string, sdp: RTCSessionDescriptionInit) {
    this.sendWs({ type: 'rtc_answer', targetUid, sdp });
  }

  public sendRtcIce(targetUid: string, candidate: RTCIceCandidateInit) {
    this.sendWs({ type: 'rtc_ice', targetUid, candidate });
  }

  public sendVoiceState(muted: boolean, speaking: boolean) {
    this.sendWs({ type: 'voice_state', muted, speaking });
  }

  public createMatchBridge(payload: MatchStartPayload): OnlineMatchBridge | null {
    if (!this.currentUser) return null;
    return {
      myUid: this.currentUser.uid,
      myName: this.currentUser.name,
      hostUid: payload.hostUid ?? null,
      botHostUid: payload.botHostUid ?? payload.hostUid ?? null,
      planeAngle: payload.planeAngle,
      zoneSeed: payload.zoneSeed,
      initialPlayers: payload.players,
      sendState: (state) => this.sendWs({ type: 'player_state', ...state }),
      sendFire: (fire) => this.sendWs({ type: 'player_fire', ...fire }),
      sendPvpHit: (hit) => this.sendWs({ type: 'pvp_hit', ...hit }),
      sendGlooDeploy: (gloo) => this.sendWs({ type: 'gloo_deploy', ...gloo }),
      sendGlooDestroy: (id) => this.sendWs({ type: 'gloo_destroy', id }),
      sendBuildPlace: (piece) => this.sendWs({ type: 'build_place', piece }),
      sendBuildDamage: (ev) => this.sendWs({ type: 'build_damage', ...ev }),
      sendBuildExplosion: (ev) => this.sendWs({ type: 'build_explosion', ...ev }),
      sendLootPickup: (lootId) => this.sendWs({ type: 'loot_pickup', lootId }),
      sendBotsSync: (bots) => this.sendWs({ type: 'bots_sync', bots }),
      sendBotFire: (fire) => this.sendWs({ type: 'bot_fire', ...fire }),
      sendBotHitPlayer: (hit) => this.sendWs({ type: 'bot_hit_player', ...hit }),
      sendBotHit: (hit) => this.sendWs({ type: 'bot_hit', ...hit }),
      sendBotEnvDeath: (ev) => this.sendWs({ type: 'bot_env_death', ...ev }),
      sendBotRespawn: (ev) => this.sendWs({ type: 'bot_respawn', ...ev }),
      sendBotsRoundReset: () => this.sendWs({ type: 'bots_round_reset' }),
      sendVehicleEnter: (v) => this.sendWs({ type: 'vehicle_enter', ...v }),
      sendVehicleSwitchSeat: (vehicleId, targetSeat) =>
        this.sendWs({ type: 'vehicle_switch_seat', vehicleId, targetSeat }),
      sendVehicleExit: (vehicleId) => this.sendWs({ type: 'vehicle_exit', vehicleId }),
      sendVehicleUpdate: (v) => this.sendWs({ type: 'vehicle_update', ...v }),
      sendSandboxVehicleSpawn: (vehicle) => this.sendWs({ type: 'sandbox_vehicle_spawn', vehicle }),
      sendSandboxBuildingSpawn: (building) => this.sendWs({ type: 'sandbox_building_spawn', building }),
      sendSandboxRampSpawn: (ramp) => this.sendWs({ type: 'sandbox_ramp_spawn', ramp }),
      sendSandboxBarrelsSpawn: (items) => this.sendWs({ type: 'sandbox_barrels_spawn', items }),
      sendAirdropSpawn: (drop) => this.sendWs({ type: 'airdrop_spawn', ...drop }),
      sendAirdropLoot: (id) => this.sendWs({ type: 'airdrop_loot', id }),
      sendBarrelExplode: (id) => this.sendWs({ type: 'barrel_explode', id }),
      sendGrenadeThrow: (gr) => this.sendWs({ type: 'grenade_throw', ...gr }),
      sendMatchEnded: () => this.sendWs({ type: 'match_ended' }),
      subscribe: (handlers) => {
        this.matchHandlers.add(handlers);
        return () => {
          this.matchHandlers.delete(handlers);
        };
      },
    };
  }
}

export const onlineClient = new OnlineNetworkClient();
