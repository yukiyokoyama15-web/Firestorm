import React, { useEffect, useState } from 'react';
import {
  Check,
  Clapperboard,
  Coins,
  Copy,
  Crosshair,
  Edit3,
  Film,
  Globe,
  KeyRound,
  LogOut,
  MessageSquare,
  Move,
  Play,
  Plus,
  RefreshCw,
  Send,
  Settings,
  Shield,
  ShoppingBag,
  Sliders,
  Smartphone,
  Smile,
  Snowflake,
  Target,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { CHARACTERS, ELGATO_OUTFITS, EMOTES, GLADIATOR_ARENAS, WEAPON_SKINS, WEAPONS } from '../game/constants';
import { getRankInfo } from '../game/ranks';
import {
  BATTLE_HUD_ITEMS,
  BATTLE_HUD_PRESETS,
  BattleHudItemId,
  BattleHudLayout,
  BattleHudPresetId,
  getHudItemOffset,
  getHudItemTransformStyle,
} from '../game/battleHudLayout';
import {
  BotDifficulty,
  CharacterId,
  ElGatoOutfitId,
  EmoteSpec,
  GameSettings,
  GladiatorArenaId,
  MapId,
  MatchMode,
  OnlineRoomDetail,
  OnlineRoomSummary,
  RoomChatMessage,
  RoomInvite,
  ServerUser,
  TeamSize,
  WeaponId,
  WeaponSkinId,
} from '../game/types';
import { LeaderboardModal } from './LeaderboardModal';
import { ProfileRankModal, RankEmblem } from './RankBadge';
import { parseToonShortCode, ToonShortCode } from '../game/toonShortsData';

interface LobbyUIProps {
  user: ServerUser | null;
  wsConnected: boolean;
  p2pPeerCount?: number;
  rooms: OnlineRoomSummary[];
  activeRoom: OnlineRoomDetail | null;
  chatMessages: RoomChatMessage[];
  roomError: string | null;
  selectedChar: CharacterId;
  selectedWeapon: WeaponId;
  selectedSkin: WeaponSkinId;
  difficulty: BotDifficulty;
  noBots: boolean;
  matchMode: MatchMode;
  teamSize: TeamSize;
  selectedMap: MapId;
  settings: GameSettings;
  friendRequestsCount: number;
  missionClaimableCount?: number;
  missionCoins?: number;
  pendingInvite: RoomInvite | null;
  onSelectChar: (id: CharacterId) => void;
  elGatoOutfit?: ElGatoOutfitId;
  onSelectElGatoOutfit?: (outfit: ElGatoOutfitId) => void;
  onSelectWeapon: (id: WeaponId) => void;
  onSelectSkin: (id: WeaponSkinId) => void;
  onSelectDifficulty: (d: BotDifficulty) => void;
  onToggleNoBots: (noBots: boolean) => void;
  onSelectMode: (m: MatchMode) => void;
  onSelectTeamSize: (ts: TeamSize) => void;
  onSelectMap: (mapId: MapId) => void;
  selectedGladiatorArena: GladiatorArenaId;
  onSelectGladiatorArena: (arenaId: GladiatorArenaId) => void;
  onQuickEmote?: (emote: EmoteSpec) => void;
  onOpenWorldMap: () => void;
  onOpenFriends: () => void;
  onOpenShop: () => void;
  onOpenMissions: () => void;
  onOpenEmotes: () => void;
  onAcceptInvite: () => void;
  onDismissInvite: () => void;
  onUpdateSettings: (s: Partial<GameSettings>) => void;
  onRefreshRooms: () => void;
  onJoinRoom: (roomIdOrCode: string) => void;
  onLeaveRoom: () => void;
  onCreateRoom: (name: string) => void;
  onSendChat: (text: string) => void;
  onUpdateNickname: (name: string) => Promise<void>;
  onOpenAuth: () => void;
  onLogout: () => void;
  onStartMatch: () => void;
  onOpenCutscene?: () => void;
  onOpenTrailer?: () => void;
  onOpenBadApple?: () => void;
  onOpenPromo2015?: () => void;
  onOpenElGato?: () => void;
  onOpenTrailerCode?: () => void;
  onOpenPoolCode?: () => void;
  onOpenToonShort?: (code: ToonShortCode) => void;
  onOpenAnimEditor?: () => void;
  onOpenIPhoneInstall?: () => void;
  onOpenJ2Prime?: () => void;
}

const MODE_LABELS: Record<MatchMode, string> = {
  classic: 'Clássico',
  blitz: 'Blitz',
  gladiadores: 'Gladiadores',
  treinamento: 'Treinamento',
};

const TEAM_LABELS: Record<TeamSize, string> = {
  solo: 'Solo',
  duo: 'Duo',
  squad: 'Squad',
};

const SHOWCASE_WEAPONS: WeaponId[] = [
  'm4a1',
  'scar',
  'ak47',
  'groza',
  'ump',
  'mp40',
  'm1887',
  'awm',
  'desert',
  'katana',
];

export const LobbyUI: React.FC<LobbyUIProps> = ({
  user,
  wsConnected,
  p2pPeerCount = 0,
  rooms,
  activeRoom,
  chatMessages,
  roomError,
  selectedChar,
  selectedWeapon,
  selectedSkin,
  difficulty,
  noBots,
  matchMode,
  teamSize,
  selectedMap,
  settings,
  friendRequestsCount,
  missionClaimableCount = 0,
  missionCoins = 0,
  pendingInvite,
  onSelectChar,
  elGatoOutfit = 'classic',
  onSelectElGatoOutfit,
  onSelectWeapon,
  onSelectSkin,
  onSelectDifficulty,
  onToggleNoBots,
  onSelectMode,
  onSelectTeamSize,
  onSelectMap,
  selectedGladiatorArena,
  onSelectGladiatorArena,
  onQuickEmote,
  onOpenWorldMap,
  onOpenFriends,
  onOpenShop,
  onOpenMissions,
  onOpenEmotes,
  onAcceptInvite,
  onDismissInvite,
  onUpdateSettings,
  onRefreshRooms,
  onJoinRoom,
  onLeaveRoom,
  onCreateRoom,
  onSendChat,
  onUpdateNickname,
  onOpenAuth,
  onLogout,
  onStartMatch,
  onOpenCutscene,
  onOpenBadApple,
  onOpenPromo2015,
  onOpenElGato,
  onOpenTrailerCode,
  onOpenPoolCode,
  onOpenToonShort,
  onOpenAnimEditor,
  onOpenIPhoneInstall,
  onOpenJ2Prime,
}) => {
  const [rightTab, setRightTab] = useState<'online' | 'armory'>('online');
  const [showMobileDrawer, setShowMobileDrawer] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showHudEditor, setShowHudEditor] = useState(false);
  const [draftHudLayout, setDraftHudLayout] = useState<BattleHudLayout>({});
  const [selectedHudItem, setSelectedHudItem] = useState<BattleHudItemId>('fire');
  const [hudDrag, setHudDrag] = useState<{
    id: BattleHudItemId;
    startX: number;
    startY: number;
    baseDx: number;
    baseDy: number;
  } | null>(null);
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [newRoomName, setNewRoomName] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [nickError, setNickError] = useState<string | null>(null);
  const [secretCode, setSecretCode] = useState('');
  const [secretCodeMsg, setSecretCodeMsg] = useState<string | null>(null);
  const [floatingReactions, setFloatingReactions] = useState<Array<{ id: number; symbol: string; isSticker: boolean; x: number; y: number }>>([]);
  const [showReactionPanel, setShowReactionPanel] = useState(false);

  const triggerReaction = (symbol: string, isSticker: boolean = false) => {
    onSendChat(isSticker ? `[STICKER] ${symbol}` : `[REACTION] ${symbol}`);
    const id = Date.now() + Math.random();
    const x = Math.random() * 200 + 10;
    const y = Math.random() * 30 + 80;
    setFloatingReactions((prev) => [...prev.slice(-12), { id, symbol, isSticker, x, y }]);
    window.setTimeout(() => {
      setFloatingReactions((prev) => prev.filter((r) => r.id !== id));
    }, 1400);
  };

  const renderChatText = (text: string) => {
    if (text.startsWith('[STICKER]')) {
      const stickerContent = text.replace('[STICKER]', '').trim();
      return (
        <span className="inline-block rounded-lg bg-gradient-to-r from-amber-500/20 via-orange-500/20 to-red-500/20 border border-amber-500/50 px-2.5 py-1 text-xs font-black text-amber-300 shadow-[0_0_12px_rgba(245,158,11,0.25)] animate-sticker-bounce my-0.5">
          ✨ {stickerContent}
        </span>
      );
    }
    if (text.startsWith('[REACTION]')) {
      const reactionContent = text.replace('[REACTION]', '').trim();
      return (
        <span className="inline-block rounded-md bg-zinc-800/80 border border-zinc-700 px-2 py-0.5 text-base animate-bounce my-0.5">
          {reactionContent}
        </span>
      );
    }
    return <span className="text-zinc-200">{text}</span>;
  };

  const [viewport, setViewport] = useState<{ w: number; h: number }>(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 960,
    h: typeof window !== 'undefined' ? window.innerHeight : 540,
  }));

  useEffect(() => {
    const update = () => setViewport({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
    };
  }, []);

  const isMobile = settings.showTouchControls;
  const isCompactViewport = isMobile && (Boolean(settings.j2PrimeMode) || viewport.w <= 740 || viewport.h <= 440);
  const isNarrowScreen = viewport.w < 460;
  const activeChar = CHARACTERS[selectedChar] || CHARACTERS.kael;
  const activeWeapon = WEAPONS[selectedWeapon] || WEAPONS.m4a1;
  const rank = getRankInfo(user?.rankPoints ?? 1000);

  const handleCopyCode = () => {
    if (!activeRoom?.code) return;
    navigator.clipboard?.writeText(activeRoom.code).catch(() => {});
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1600);
  };

  const handleChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text) return;
    const cleanedCode = text.replace(/[\s#]/g, '');
    if (cleanedCode === '1' && onOpenPoolCode) {
      setChatInput('');
      onOpenPoolCode();
      return;
    }
    const chatToonCode = parseToonShortCode(cleanedCode);
    if (chatToonCode && onOpenToonShort) {
      setChatInput('');
      onOpenToonShort(chatToonCode);
      return;
    }
    if (cleanedCode.toLowerCase() === 'trailer' && onOpenTrailerCode) {
      setChatInput('');
      onOpenTrailerCode();
      return;
    }
    if (cleanedCode.toLowerCase() === 'elgato' && onOpenElGato) {
      setChatInput('');
      onOpenElGato();
      return;
    }
    if (cleanedCode === '2015' && onOpenPromo2015) {
      setChatInput('');
      onOpenPromo2015();
      return;
    }
    if (cleanedCode === '25112015' && onOpenBadApple) {
      setChatInput('');
      onOpenBadApple();
      return;
    }
    onSendChat(text);
    setChatInput('');
  };

  const handleSaveNickname = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = nameDraft.trim();
    if (cleaned.length < 3) {
      setNickError('Mínimo 3 caracteres.');
      return;
    }
    setNickError(null);
    try {
      await onUpdateNickname(cleaned);
      setEditingName(false);
    } catch (err) {
      setNickError(err instanceof Error ? err.message : 'Nick já está em uso!');
    }
  };

  return (
    <div
      className={`pointer-events-none fixed inset-0 z-10 flex flex-col justify-between overflow-hidden ${
        isMobile ? 'p-1.5 sm:p-2 gap-1' : 'p-2.5 md:p-3.5 gap-2'
      }`}
    >
      {/* Top Bar */}
      <header
        className={`pointer-events-auto shrink-0 w-full min-w-0 ${
          isMobile
            ? 'flex flex-col gap-1'
            : 'flex flex-wrap items-center justify-between gap-1.5'
        }`}
      >
        <div
          className={
            isMobile
              ? 'flex items-center justify-between gap-1.5 w-full min-w-0'
              : 'contents'
          }
        >
        <div className="flex items-center gap-1.5 shrink-0 min-w-0">
          <div
            className={`flex items-center justify-center rounded-lg bg-amber-500 text-zinc-950 font-display font-bold shrink-0 ${
              isMobile ? 'h-6 w-6 text-xs' : 'h-10 w-10 text-xl'
            }`}
          >
            FR
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              {(!isNarrowScreen || !isMobile) && (
                <h1
                  className={`font-display font-bold tracking-wider text-white leading-none truncate ${
                    isMobile ? 'text-xs sm:text-sm' : 'text-xl md:text-2xl'
                  }`}
                >
                  FIRESTORM ROYALE
                </h1>
              )}
              <span className="inline-flex items-center gap-1 rounded border border-red-400/50 bg-red-600/85 px-1.5 py-0.5 font-display text-[9px] sm:text-[10px] font-black tracking-wider text-white shadow-sm shrink-0">
                <Snowflake className="h-2.5 w-2.5 text-sky-200" />
                NATAL
              </span>
            </div>
            {!isMobile && (
              <p className="text-[11px] text-sky-200/90 mt-0.5">
                {selectedMap === 'laguna'
                  ? 'Lagoa Paraíso · Edição Natal na Neve'
                  : selectedMap === 'metropole'
                  ? 'Metrópole C4 · Prédios Destrutíveis'
                  : selectedMap === 'ruina'
                  ? 'Distrito Demolição · Estruturas com Física'
                  : selectedMap === 'sandbox'
                  ? 'Modo Sandbox · Imortal, Tudo Infinito e Mega Prédios'
                  : selectedMap === 'bermuda'
                  ? 'Ilha Bermudas 100x · Edição Natal na Neve'
                  : 'Bermuda #2 · Edição Natal na Neve'}
              </p>
            )}
          </div>
        </div>

        {/* User Account Card (pinned on Row 1 on mobile, part of flex row on desktop) */}
        <div
          className={
            isMobile
              ? 'flex items-center justify-end gap-1 min-w-0'
              : 'flex flex-wrap items-center justify-end gap-1 max-w-full min-w-0'
          }
        >
          {user ? (
            <div
              className={`flex items-center rounded-lg border border-zinc-800 bg-zinc-950/90 ${
                isMobile ? 'gap-1 px-1.5 py-0.5' : 'gap-2.5 px-3 py-1.5 rounded-xl'
              }`}
            >
              <button
                type="button"
                onClick={() => setShowProfileModal(true)}
                title="Abrir Perfil e Sistema de Patentes"
                className="flex items-center gap-1.5 text-left rounded-md hover:bg-zinc-900/70 transition-colors pr-0.5 cursor-pointer"
              >
                {user.avatarUrl ? (
                  <img
                    src={user.avatarUrl}
                    alt={user.name || 'Jogador'}
                    referrerPolicy="no-referrer"
                    className={`${
                      isMobile ? 'h-5 w-5' : 'h-8 w-8'
                    } rounded-md object-cover border border-zinc-700`}
                  />
                ) : (
                  <div
                    className={`flex items-center justify-center rounded-md bg-zinc-800 text-amber-400 font-display font-bold ${
                      isMobile ? 'h-5 w-5 text-[9px]' : 'h-8 w-8 text-sm'
                    }`}
                  >
                    {(user.name || 'JG').slice(0, 2).toUpperCase()}
                  </div>
                )}

                <RankEmblem tierId={rank.id} size="xs" />
              </button>

              <div className="min-w-0">
                {editingName ? (
                  <div className="space-y-0.5">
                    <form onSubmit={handleSaveNickname} className="flex items-center gap-1">
                      <input
                        type="text"
                        maxLength={18}
                        value={nameDraft}
                        onChange={(e) => {
                          setNameDraft(e.target.value);
                          setNickError(null);
                        }}
                        className="w-24 rounded border border-amber-500 bg-zinc-900 px-1.5 py-0.5 text-[11px] text-white focus:outline-none"
                        autoFocus
                      />
                      <button
                        type="submit"
                        className="rounded bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-zinc-950 cursor-pointer"
                      >
                        OK
                      </button>
                    </form>
                    {nickError && (
                      <div className="text-[9px] font-semibold text-red-400 max-w-[160px] leading-tight">
                        {nickError}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setShowProfileModal(true)}
                      title="Ver Perfil e Patentes"
                      className={`${
                        isMobile ? 'text-[11px] max-w-[82px]' : 'text-xs max-w-[120px]'
                      } font-bold text-white truncate hover:text-amber-300 cursor-pointer text-left`}
                    >
                      {user.name}
                    </button>
                    <button
                      onClick={() => {
                        setNameDraft(user.name);
                        setNickError(null);
                        setEditingName(true);
                      }}
                      title="Alterar apelido"
                      className="text-zinc-400 hover:text-amber-400 cursor-pointer"
                    >
                      <Edit3 className="h-3 w-3" />
                    </button>
                    {!isMobile && (
                      <span className="text-[10px] text-zinc-400">
                        · {user.provider === 'google' ? 'Google' : user.provider === 'account' ? 'Protegida' : 'Convidado'}
                        {user.numericId ? ` · ID ${user.numericId}` : ''}
                      </span>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setShowProfileModal(true)}
                  title="Clique para ver detalhes da Patente e histórico"
                  className="block w-full text-left cursor-pointer group"
                >
                  <div className={`flex items-center gap-1.5 ${isMobile ? 'text-[9px]' : 'text-[11px]'}`}>
                    <span className={`font-bold ${rank.textColor} group-hover:underline`}>
                      {rank.label}
                    </span>
                    <span className="font-mono-num text-zinc-300">{user.rankPoints} RP</span>
                    {!isMobile && (
                      <>
                        <span className="text-zinc-600">·</span>
                        <span className="font-mono-num text-amber-400">{user.booyahs} Booyah</span>
                      </>
                    )}
                  </div>
                  <div className="mt-0.5 h-1 w-full min-w-[84px] overflow-hidden rounded-full bg-zinc-800">
                    <div
                      className={`h-full rounded-full bg-gradient-to-r ${rank.barClass}`}
                      style={{ width: `${Math.max(5, rank.progressPct)}%` }}
                    />
                  </div>
                </button>
              </div>

              <button
                onClick={onLogout}
                title="Trocar conta / Sair"
                className={`ml-0.5 flex items-center justify-center rounded-md border border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white hover:border-zinc-600 cursor-pointer ${
                  isMobile ? 'h-5 w-5' : 'h-7 w-7 rounded-lg'
                }`}
              >
                <LogOut className={isMobile ? 'h-2.5 w-2.5' : 'h-3 w-3'} />
              </button>
            </div>
          ) : (
            <button
              onClick={onOpenAuth}
              className={`flex items-center gap-1 rounded-md border border-amber-500 bg-amber-500/15 font-bold text-amber-300 hover:bg-amber-500/25 cursor-pointer ${
                isMobile ? 'px-2 py-1 text-[9px]' : 'px-3.5 py-2 text-xs rounded-lg gap-1.5'
              }`}
            >
              <Globe className={isMobile ? 'h-3 w-3' : 'h-3.5 w-3.5'} />
              {isMobile ? 'Entrar' : 'Criar Conta / Entrar'}
            </button>
          )}

          {isMobile && (
            <div className="flex items-center gap-1 shrink-0">
              <button
                onClick={() => onUpdateSettings({ soundEnabled: !settings.soundEnabled })}
                aria-label="Alternar Áudio"
                className="flex h-6 w-6 items-center justify-center rounded-md border border-zinc-700 bg-zinc-900/90 text-zinc-200 cursor-pointer"
              >
                {settings.soundEnabled ? (
                  <Volume2 className="h-3 w-3" />
                ) : (
                  <VolumeX className="h-3 w-3 text-red-400" />
                )}
              </button>
              <button
                onClick={() => setShowSettings(true)}
                aria-label="Configurações"
                className="flex h-6 w-6 items-center justify-center rounded-md border border-zinc-700 bg-zinc-900/90 text-zinc-200 cursor-pointer"
              >
                <Settings className="h-3 w-3" />
              </button>
            </div>
          )}
        </div>
        </div>

        <div
          className={
            isMobile
              ? 'flex items-center gap-1 overflow-x-auto no-scrollbar w-full min-w-0 pb-0.5'
              : 'contents'
          }
        >
          <button
            onClick={() => onUpdateSettings({ showTouchControls: !settings.showTouchControls })}
            title="Alternar Modo Mobile (Controles Touch + HUD Compacto)"
            className={`flex items-center gap-1 rounded-md border font-semibold transition-colors cursor-pointer ${
              isMobile
                ? 'border-emerald-500 bg-emerald-500/20 text-emerald-300 px-1.5 py-1 text-[9px]'
                : 'border-zinc-700 bg-zinc-900/90 text-zinc-200 hover:border-amber-500 px-2.5 py-2 text-xs rounded-lg'
            }`}
          >
            <Smartphone className={isMobile ? 'h-2.5 w-2.5' : 'h-3.5 w-3.5'} />
            <span>{isMobile ? 'Mobile ON' : 'Modo Mobile'}</span>
          </button>

          <button
            onClick={() => setShowMobileDrawer(true)}
            className={`${
              isMobile ? 'flex' : 'flex md:hidden'
            } items-center gap-1 rounded-md border border-zinc-700 bg-zinc-900/90 text-amber-300 hover:border-amber-500 cursor-pointer ${
              isMobile ? 'px-1.5 py-1 text-[9px] font-semibold' : 'px-2.5 py-2 text-xs font-semibold rounded-lg'
            }`}
          >
            <Globe className={isMobile ? 'h-2.5 w-2.5' : 'h-3.5 w-3.5'} />
            <span>Sala/Armas</span>
          </button>

          <button
            onClick={onOpenShop}
            title="Abrir Loja 3D (Tudo 100% Grátis)"
            className={`relative flex items-center gap-1 rounded-md border border-emerald-400/60 bg-gradient-to-r from-emerald-500 to-teal-400 font-black text-zinc-950 hover:brightness-110 active:scale-95 shadow-[0_0_14px_rgba(16,185,129,0.35)] cursor-pointer whitespace-nowrap ${
              isMobile ? 'px-1.5 py-1 text-[9px]' : 'px-3 py-1.5 text-xs rounded-lg'
            }`}
          >
            <ShoppingBag className={isMobile ? 'h-2.5 w-2.5' : 'h-3.5 w-3.5 stroke-[2.5]'} />
            <span>{isMobile ? 'LOJA 3D' : 'LOJA 3D GRÁTIS'}</span>
          </button>

          <button
            onClick={onOpenMissions}
            title="Missões Diárias (Ganhe Moedas e XP)"
            className={`relative flex items-center gap-1 rounded-md border border-amber-500/50 bg-zinc-900/95 font-bold text-amber-300 hover:border-amber-400 cursor-pointer whitespace-nowrap ${
              isMobile ? 'px-1.5 py-1 text-[9px]' : 'px-3 py-2 text-xs rounded-lg'
            }`}
          >
            <Target className={isMobile ? 'h-2.5 w-2.5' : 'h-3.5 w-3.5'} />
            <span>{isMobile ? 'Missões' : 'Missões'}</span>
            {!isMobile && missionCoins > 0 && (
              <span className="inline-flex items-center gap-0.5 text-[10px] font-mono-num text-yellow-400">
                <Coins className="h-3 w-3" />
                {missionCoins}
              </span>
            )}
            {missionClaimableCount > 0 && (
              <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-emerald-500 px-1 text-[9px] font-black text-zinc-950 animate-pulse">
                {missionClaimableCount}
              </span>
            )}
          </button>

          <button
            onClick={onOpenEmotes}
            title="Abrir Emotes [Tecla T]"
            className={`flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-900/90 font-semibold text-zinc-200 hover:border-amber-500 cursor-pointer whitespace-nowrap ${
              isMobile ? 'px-1.5 py-1 text-[9px]' : 'px-2.5 py-2 text-xs rounded-lg'
            }`}
          >
            <Smile className={`${isMobile ? 'h-2.5 w-2.5' : 'h-3.5 w-3.5'} text-amber-400`} />
            <span>{isMobile ? 'Emote' : 'Emotes [T]'}</span>
          </button>

          {user && (
            <button
              onClick={onOpenFriends}
              title="Amigos, ID e Convites de Squad"
              className={`relative flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-900/90 font-semibold text-zinc-200 hover:border-amber-500 cursor-pointer ${
                isMobile ? 'px-1.5 py-1 text-[9px]' : 'px-3 py-2 text-xs rounded-lg'
              }`}
            >
              <Users className={`${isMobile ? 'h-2.5 w-2.5' : 'h-3.5 w-3.5'} text-emerald-400`} />
              <span>{isMobile ? 'Amigos' : 'Amigos'}</span>
              {friendRequestsCount > 0 && (
                <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-500 px-1 text-[9px] font-black text-white">
                  {friendRequestsCount}
                </span>
              )}
            </button>
          )}

          <button
            onClick={() => setShowLeaderboard(true)}
            className={`flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-900/90 font-semibold text-zinc-200 hover:border-amber-500 cursor-pointer ${
              isMobile ? 'px-1.5 py-1 text-[9px]' : 'px-3 py-2 text-xs rounded-lg'
            }`}
          >
            <Trophy className={`${isMobile ? 'h-2.5 w-2.5' : 'h-3.5 w-3.5'} text-amber-400`} />
            {!isMobile && 'Ranking'}
          </button>

          {onOpenCutscene && (
            <button
              onClick={onOpenCutscene}
              className={`flex items-center gap-1 rounded-md border border-amber-500/50 bg-gradient-to-r from-amber-400 to-orange-500 font-black text-zinc-950 hover:brightness-110 active:scale-95 shadow-[0_0_12px_rgba(245,158,11,0.35)] cursor-pointer whitespace-nowrap ${
                isMobile ? 'px-1.5 py-1 text-[9px]' : 'px-3 py-1.5 text-xs rounded-lg'
              }`}
            >
              <Film className={isMobile ? 'h-2.5 w-2.5' : 'h-3.5 w-3.5 stroke-[2.5]'} />
              <span>{isMobile ? '3D' : 'CUTSCENE 3D'}</span>
            </button>
          )}

          {onOpenAnimEditor && (
            <button
              onClick={onOpenAnimEditor}
              title="Abrir Editor 3D de Animação (Bad Apple e mais)"
              className={`flex items-center gap-1 rounded-md border border-cyan-400/60 bg-gradient-to-r from-cyan-400 to-fuchsia-500 font-black text-zinc-950 hover:brightness-110 active:scale-95 shadow-[0_0_12px_rgba(34,211,238,0.35)] cursor-pointer whitespace-nowrap ${
                isMobile ? 'px-1.5 py-1 text-[9px]' : 'px-3 py-1.5 text-xs rounded-lg'
              }`}
            >
              <Clapperboard className={isMobile ? 'h-2.5 w-2.5' : 'h-3.5 w-3.5 stroke-[2.5]'} />
              <span>{isMobile ? 'Edit' : 'EDITOR 3D'}</span>
            </button>
          )}

          {onOpenJ2Prime && (
            <button
              onClick={onOpenJ2Prime}
              title="Interface & Modo Ultra Leve para Galaxy J2 Prime / Celular Fraco"
              className={`flex items-center gap-1 rounded-md border font-black active:scale-95 cursor-pointer whitespace-nowrap ${
                settings.j2PrimeMode
                  ? 'border-emerald-400/80 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                  : 'border-zinc-600 bg-zinc-900 font-bold text-zinc-100 hover:border-amber-400 hover:text-amber-200'
              } ${isMobile ? 'px-1.5 py-1 text-[9px]' : 'px-2.5 py-1.5 text-xs rounded-lg'}`}
            >
              <Smartphone className={isMobile ? 'h-2.5 w-2.5 text-emerald-400' : 'h-3.5 w-3.5 text-emerald-400'} />
              <span>J2 Prime</span>
            </button>
          )}

          {onOpenIPhoneInstall && (
            <button
              onClick={onOpenIPhoneInstall}
              title="Instalar e otimizar Firestorm no iPhone (6s até 18)"
              className={`flex items-center gap-1 rounded-md border border-zinc-600 bg-zinc-900 font-bold text-zinc-100 hover:border-amber-400 hover:text-amber-200 active:scale-95 cursor-pointer whitespace-nowrap ${
                isMobile ? 'px-1.5 py-1 text-[9px]' : 'px-2.5 py-1.5 text-xs rounded-lg'
              }`}
            >
              <Smartphone className={isMobile ? 'h-2.5 w-2.5 text-amber-400' : 'h-3.5 w-3.5 text-amber-400'} />
              <span>iPhone</span>
            </button>
          )}

          {!isMobile && (
            <>
              <button
                onClick={() => onUpdateSettings({ soundEnabled: !settings.soundEnabled })}
                aria-label="Alternar Áudio"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-900/90 text-zinc-200 hover:border-zinc-500 cursor-pointer shrink-0"
              >
                {settings.soundEnabled ? (
                  <Volume2 className="h-3.5 w-3.5" />
                ) : (
                  <VolumeX className="h-3.5 w-3.5 text-red-400" />
                )}
              </button>

              <button
                onClick={() => {
                  setSecretCodeMsg(null);
                  setShowSettings(true);
                }}
                title="Digitar Código Secreto (ex: 2015)"
                className="flex items-center gap-1 rounded-lg border border-amber-400/60 bg-amber-500/20 px-2.5 py-2 text-xs font-bold text-amber-300 hover:border-amber-300 hover:bg-amber-500/30 cursor-pointer whitespace-nowrap shrink-0"
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span>Código</span>
              </button>

              <button
                onClick={() => setShowSettings(true)}
                aria-label="Configurações"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-900/90 text-zinc-200 hover:border-zinc-500 cursor-pointer shrink-0"
              >
                <Settings className="h-3.5 w-3.5" />
              </button>
            </>
          )}
          {isMobile && (
            <button
              onClick={() => {
                setSecretCodeMsg(null);
                setShowSettings(true);
              }}
              title="Digitar Código Secreto (ex: 2015)"
              className="flex items-center gap-1 rounded-md border border-amber-400/60 bg-amber-500/20 px-1.5 py-1 text-[9px] font-bold text-amber-300 cursor-pointer whitespace-nowrap shrink-0"
            >
              <KeyRound className="h-2.5 w-2.5" />
              <span>Código</span>
            </button>
          )}
        </div>
      </header>

      {/* Center Left Character Selector + Center Open 3D Showcase + Right Online/Armory Panel */}
      <div className="flex flex-1 min-h-0 items-center justify-between gap-2 overflow-hidden w-full">
        <aside
          className={`pointer-events-auto flex flex-col max-h-full min-h-0 overflow-hidden shrink-0 ${
            isMobile ? (isNarrowScreen ? 'w-28 gap-0.5' : 'w-32 gap-0.5') : 'w-60 lg:w-72 gap-1.5'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className={`${isMobile ? 'text-[9px]' : 'text-xs'} font-semibold tracking-wider text-amber-400`}>
              PERSONAGENS
            </span>
            <button
              onClick={onOpenShop}
              className="text-[10px] font-bold text-emerald-400 hover:text-emerald-300 cursor-pointer"
            >
              Ver Loja 3D →
            </button>
          </div>

          <div className={`flex-1 min-h-0 ${isMobile ? 'space-y-0.5' : 'space-y-1.5'} overflow-y-auto pr-0.5`}>
            {(Object.keys(CHARACTERS) as CharacterId[]).map((cid) => {
              const c = CHARACTERS[cid];
              const isSelected = cid === selectedChar;
              return (
                <button
                  key={cid}
                  onClick={() => onSelectChar(cid)}
                  className={`w-full flex items-center rounded-lg border text-left transition-all cursor-pointer ${
                    isMobile ? 'gap-1.5 p-1' : 'gap-3 p-2.5 rounded-xl'
                  } ${
                    isSelected
                      ? 'border-amber-500 bg-zinc-900/95 shadow-lg shadow-amber-500/10'
                      : 'border-zinc-800 bg-zinc-950/85 hover:border-zinc-700'
                  }`}
                >
                  <img
                    src={c.portraitUrl}
                    alt={c.name}
                    referrerPolicy="no-referrer"
                    className={`${
                      isMobile ? 'h-6 w-6' : 'h-13 w-13'
                    } rounded-md object-cover border border-zinc-700 shrink-0`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-0.5">
                      <span
                        className={`font-display font-bold text-white truncate ${
                          isMobile ? 'text-[10px]' : 'text-sm'
                        }`}
                      >
                        {c.name}
                      </span>
                      {!isMobile && (
                        <span className="text-[10px] font-medium text-amber-400 shrink-0">
                          {c.skillType === 'active' ? '[Q]' : 'Passiva'}
                        </span>
                      )}
                    </div>
                    {!isMobile && <div className="text-xs text-zinc-400 truncate">{c.title}</div>}
                    <div className={`${isMobile ? 'text-[8px]' : 'text-[11px]'} text-zinc-300 line-clamp-1`}>
                      {c.skillName}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {selectedChar === 'elgato' && onSelectElGatoOutfit && (
            <div className={`shrink-0 rounded-xl border border-amber-500/40 bg-zinc-950/92 ${isMobile ? 'p-1' : 'p-2'}`}>
              <div className={`flex items-center justify-between ${isMobile ? 'mb-0.5' : 'mb-1'}`}>
                <span className={`font-display font-bold text-amber-400 uppercase tracking-wider ${isMobile ? 'text-[8px]' : 'text-[10px]'}`}>
                  Roupas do El Gato
                </span>
                {!isMobile && (
                  <span className="text-[9px] text-zinc-400">5 estilos</span>
                )}
              </div>
              <div className={`grid ${isMobile ? 'grid-cols-5 gap-1' : 'grid-cols-2 gap-1'}`}>
                {ELGATO_OUTFITS.map((outfit) => {
                  const active = elGatoOutfit === outfit.id;
                  return (
                    <button
                      key={outfit.id}
                      type="button"
                      onClick={() => onSelectElGatoOutfit(outfit.id)}
                      title={`${outfit.name} (${outfit.badge})`}
                      className={`flex items-center rounded-lg border transition-all cursor-pointer min-w-0 ${
                        isMobile ? 'justify-center p-1' : 'gap-1.5 px-1.5 py-1 text-left'
                      } ${
                        active
                          ? 'border-amber-400 bg-amber-500/15 shadow-sm shadow-amber-500/20'
                          : 'border-zinc-800 bg-zinc-900/75 hover:border-zinc-600'
                      }`}
                    >
                      <span
                        className={`${isMobile ? 'h-3.5 w-3.5' : 'h-4 w-4'} rounded border border-white/25 shrink-0 flex items-center justify-center`}
                        style={{
                          background: `linear-gradient(135deg, ${outfit.previewHex} 50%, ${outfit.previewAccentHex} 50%)`,
                        }}
                      >
                        {active && <Check className="h-2.5 w-2.5 text-white drop-shadow" />}
                      </span>
                      {!isMobile && (
                        <span className="text-[10px] font-semibold text-white truncate">
                          {outfit.name}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {!isMobile && (
            <div className="shrink-0 rounded-xl border border-zinc-800 bg-zinc-950/85 p-2.5">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-400">
                <Zap className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{activeChar.skillName}</span>
              </div>
              <p className="mt-0.5 text-[10px] text-zinc-300 leading-snug line-clamp-2">
                {activeChar.skillDesc}
              </p>
            </div>
          )}
        </aside>

        {/* Right Side Panel: Online Server Rooms & Chat / Armory */}
        <aside
          className={
            showMobileDrawer
              ? 'pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3'
              : `pointer-events-auto ${isMobile ? 'hidden' : 'hidden md:flex'} w-72 lg:w-80 flex-col rounded-xl border border-zinc-800 bg-zinc-950/92 overflow-hidden max-h-full min-h-0 shrink-0`
          }
        >
          <div
            className={
              showMobileDrawer
                ? 'flex w-full max-w-sm flex-col rounded-xl border border-zinc-700 bg-zinc-950 overflow-hidden max-h-[88vh]'
                : 'contents'
            }
          >
          {showMobileDrawer && (
            <div className="flex items-center justify-between border-b border-zinc-800 bg-zinc-900 px-3 py-2">
              <span className="font-display text-xs font-bold text-amber-400">SALA ONLINE & ARMEIRO</span>
              <button
                onClick={() => setShowMobileDrawer(false)}
                className="rounded-lg bg-zinc-800 p-1 text-zinc-300 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}
          {/* Panel Tabs */}
          <div className="grid grid-cols-2 border-b border-zinc-800 bg-zinc-900/80 p-1 gap-1">
            <button
              onClick={() => setRightTab('online')}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition-colors cursor-pointer ${
                rightTab === 'online'
                  ? 'bg-amber-500 text-zinc-950'
                  : 'text-zinc-300 hover:bg-zinc-800'
              }`}
            >
              <Globe className="h-3.5 w-3.5" />
              SALA ONLINE
            </button>
            <button
              onClick={() => setRightTab('armory')}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition-colors cursor-pointer ${
                rightTab === 'armory'
                  ? 'bg-amber-500 text-zinc-950'
                  : 'text-zinc-300 hover:bg-zinc-800'
              }`}
            >
              <Crosshair className="h-3.5 w-3.5" />
              ARMEIRO
            </button>
          </div>

          {rightTab === 'online' ? (
            <div className="p-3.5 flex flex-col gap-3 overflow-y-auto">
              {roomError && (
                <div className="rounded-lg border border-red-500/50 bg-red-500/15 px-2.5 py-2 text-[11px] font-semibold text-red-200">
                  {roomError}
                </div>
              )}
              {!user ? (
                <div className="py-6 text-center space-y-3">
                  <p className="text-xs text-zinc-300">
                    Entre como Convidado ou com Google para acessar salas multiplayer e chat ao vivo.
                  </p>
                  <button
                    onClick={onOpenAuth}
                    className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-bold text-zinc-950 hover:bg-amber-400 cursor-pointer"
                  >
                    FAZER LOGIN ONLINE
                  </button>
                </div>
              ) : activeRoom ? (
                <>
                  {/* Active Room Header */}
                  <div className="rounded-lg border border-zinc-800 bg-zinc-900 p-2.5 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-display text-sm font-bold text-white truncate">
                          {activeRoom.name}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-400 mt-0.5">
                          <span
                            className={
                              wsConnected || activeRoom.useFirebaseP2P
                                ? 'text-emerald-400'
                                : user?.provider === 'guest' && user.uid.startsWith('guest_local_')
                                ? 'text-amber-400'
                                : 'text-emerald-400'
                            }
                          >
                            {wsConnected
                              ? 'Conectado (Servidor)'
                              : activeRoom.useFirebaseP2P
                              ? p2pPeerCount > 0
                                ? `Online P2P (${p2pPeerCount} conectado${p2pPeerCount > 1 ? 's' : ''})`
                                : 'Online (Firebase P2P)'
                              : user?.provider === 'guest' && user.uid.startsWith('guest_local_')
                              ? 'Offline (Convidado)'
                              : user
                              ? 'Online (Firebase)'
                              : 'Reconectando'}
                          </span>
                          <span>·</span>
                          <span>{MODE_LABELS[activeRoom.mode] || 'Clássico'}</span>
                          <span>·</span>
                          <span className="text-amber-300 font-semibold">
                            {TEAM_LABELS[activeRoom.teamSize || 'solo']}
                          </span>
                          <span>·</span>
                          <span
                            className={
                              activeRoom.mapId === 'laguna'
                                ? 'text-cyan-400 font-semibold'
                                : activeRoom.mapId === 'bermuda2'
                                ? 'text-amber-400 font-semibold'
                                : ''
                            }
                          >
                            {activeRoom.mode === 'gladiadores'
                              ? 'Arena'
                              : activeRoom.mode === 'treinamento'
                              ? 'Ilha Treino'
                              : activeRoom.mapId === 'laguna'
                              ? 'Lagoa Paraíso'
                              : activeRoom.mapId === 'metropole'
                              ? 'Metrópole C4'
                              : activeRoom.mapId === 'ruina'
                              ? 'Demolição C4'
                              : activeRoom.mapId === 'sandbox'
                              ? 'Modo Sandbox'
                              : activeRoom.mapId === 'bermuda'
                              ? 'Bermuda 100x'
                              : 'Bermuda #2'}
                          </span>
                          <span>·</span>
                          <span className="font-mono-num">
                            {activeRoom.playerCount}/{activeRoom.maxPlayers}
                          </span>
                        </div>
                      </div>
                      <button
                        onClick={onLeaveRoom}
                        className="rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-[11px] font-semibold text-zinc-200 hover:border-zinc-500 cursor-pointer shrink-0"
                      >
                        Trocar Sala
                      </button>
                    </div>

                    <div className="flex items-center justify-between rounded bg-zinc-950 px-2.5 py-1.5 text-xs">
                      <span className="text-zinc-400">Código da Sala:</span>
                      <button
                        onClick={handleCopyCode}
                        className="flex items-center gap-1.5 font-mono-num font-bold text-amber-400 hover:text-amber-300 cursor-pointer"
                      >
                        <span>{activeRoom.code}</span>
                        {copiedCode ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                      </button>
                    </div>
                  </div>

                  {/* Players in Room (Real players standing together in 3D lobby!) */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-zinc-400">
                      <span className="flex items-center gap-1">
                        <Users className="h-3.5 w-3.5 text-emerald-400" />
                        NO LOBBY 3D ({(activeRoom?.players ?? []).length})
                      </span>
                      <button
                        onClick={onOpenFriends}
                        className="text-[10px] font-bold text-amber-400 hover:text-amber-300 cursor-pointer"
                      >
                        + Convidar Amigo
                      </button>
                    </div>
                    <div className="max-h-28 overflow-y-auto space-y-1">
                      {(activeRoom?.players ?? []).map((p) => {
                        const isMe = user?.uid === p.uid;
                        return (
                          <div
                            key={p.uid}
                            className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs ${
                              isMe
                                ? 'border-amber-500/40 bg-amber-500/10'
                                : 'border-emerald-500/35 bg-emerald-500/10'
                            }`}
                          >
                            <div className="min-w-0 flex items-center gap-1.5">
                              <span
                                className={`h-2 w-2 rounded-full shrink-0 ${
                                  isMe ? 'bg-amber-400' : 'bg-emerald-400'
                                }`}
                              />
                              <span className="font-semibold text-white truncate">
                                {p.name}
                              </span>
                              {isMe && (
                                <span className="text-[10px] font-bold text-amber-300 shrink-0">(Você)</span>
                              )}
                            </div>
                            <span className="text-[11px] text-amber-400 font-medium shrink-0">
                              {CHARACTERS[p.characterId]?.name || 'Kael'} · {WEAPONS[p.weaponId]?.name || 'M4A1'}
                              {p.uid === activeRoom?.hostUid ? ' ★' : ''}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                    {noBots &&
                      (activeRoom?.players ?? []).length <
                        (matchMode === 'gladiadores' || matchMode === 'treinamento' || teamSize === 'solo'
                          ? 2
                          : teamSize === 'duo'
                          ? 3
                          : 5) && (
                        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-[10px] font-medium text-amber-200">
                          Sem Bots ativo: aguarde pelo menos{' '}
                          {matchMode === 'gladiadores' || matchMode === 'treinamento' || teamSize === 'solo'
                            ? '2 jogadores (1 adversário)'
                            : teamSize === 'duo'
                            ? '3 jogadores (ou mude para Solo/Gladiadores)'
                            : '5 jogadores (ou mude para Solo/Gladiadores)'}{' '}
                          para iniciar.
                        </div>
                      )}
                  </div>

                  {/* Live Room Chat */}
                  <div className="relative space-y-1.5 border-t border-zinc-800 pt-2.5">
                    {/* Floating Reactions Overlay */}
                    <div className="absolute inset-0 pointer-events-none overflow-hidden z-20">
                      {floatingReactions.map((fr) => (
                        <div
                          key={fr.id}
                          className="absolute bottom-6 z-20 animate-float-reaction text-center"
                          style={{ left: `${fr.x}px` }}
                        >
                          {fr.isSticker ? (
                            <span className="rounded-lg bg-amber-500 text-zinc-950 font-black text-xs px-2 py-1 shadow-lg border border-white/40">
                              {fr.symbol}
                            </span>
                          ) : (
                            <span className="text-2xl drop-shadow-[0_2px_8px_rgba(0,0,0,0.8)]">
                              {fr.symbol}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>

                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-zinc-400">
                        <MessageSquare className="h-3.5 w-3.5 text-sky-400" />
                        CHAT DA SALA AO VIVO
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowReactionPanel(!showReactionPanel)}
                        className={`flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-bold transition-colors cursor-pointer ${
                          showReactionPanel
                            ? 'bg-amber-500 text-zinc-950'
                            : 'bg-zinc-800 text-amber-300 hover:bg-zinc-700'
                        }`}
                      >
                        <Smile className="h-3 w-3" />
                        <span>Reações & Adesivos</span>
                      </button>
                    </div>

                    {/* Quick Reactions & Stickers Panel */}
                    {showReactionPanel && (
                      <div className="rounded-lg border border-amber-500/40 bg-zinc-950/95 p-2 space-y-2 animate-booyah-fade-in shadow-xl z-30 relative">
                        <div className="text-[10px] font-bold text-amber-400 uppercase tracking-wider">
                          Reações Rápidas (Emojis Flutuantes)
                        </div>
                        <div className="grid grid-cols-6 gap-1">
                          {['🔥', '❤️', '👍', '🏆', '⚡', '💎', '💀', '🤩', '🚀', '🎮', '💥', '🎉'].map((emo) => (
                            <button
                              key={emo}
                              type="button"
                              onClick={() => triggerReaction(emo, false)}
                              className="flex items-center justify-center rounded bg-zinc-900 py-1.5 text-base hover:bg-amber-500/20 active:scale-90 transition-transform cursor-pointer border border-zinc-800"
                            >
                              {emo}
                            </button>
                          ))}
                        </div>

                        <div className="text-[10px] font-bold text-amber-400 uppercase tracking-wider pt-1 border-t border-zinc-800">
                          Adesivos Animados do Chat
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          {[
                            '🔥 BOOYAH!',
                            '👑 REI DA SALA',
                            '⚡ CAPA 3X',
                            '🚀 PRO PLAYER',
                            '💎 DIAMANTE',
                            '🎉 VITORIA ÉPICA',
                          ].map((stk) => (
                            <button
                              key={stk}
                              type="button"
                              onClick={() => triggerReaction(stk, true)}
                              className="rounded border border-amber-500/40 bg-gradient-to-r from-amber-500/10 to-orange-500/10 py-1 px-2 text-left text-[11px] font-black text-amber-300 hover:bg-amber-500/20 active:scale-95 transition-all cursor-pointer truncate"
                            >
                              {stk}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="h-28 overflow-y-auto rounded-lg border border-zinc-800 bg-zinc-900/80 p-2 space-y-1 text-xs">
                      {chatMessages.length === 0 ? (
                        <div className="text-zinc-500 text-[11px]">
                          Nenhuma mensagem ainda. Chame seus amigos pelo código {activeRoom.code}!
                        </div>
                      ) : (
                        chatMessages.map((m) => (
                          <div key={m.id} className="leading-snug break-words">
                            <span className="font-bold text-amber-400">{m.sender}: </span>
                            {renderChatText(m.text)}
                          </div>
                        ))
                      )}
                    </div>
                    <form onSubmit={handleChatSubmit} className="flex gap-1.5">
                      <input
                        type="text"
                        maxLength={140}
                        value={chatInput}
                        onChange={(e) => setChatInput(e.target.value)}
                        placeholder="Enviar mensagem..."
                        className="flex-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-white placeholder-zinc-500 focus:border-amber-500 focus:outline-none"
                      />
                      <button
                        type="submit"
                        aria-label="Enviar"
                        className="flex items-center justify-center rounded-lg bg-amber-500 px-2.5 text-zinc-950 hover:bg-amber-400 cursor-pointer"
                      >
                        <Send className="h-3.5 w-3.5" />
                      </button>
                    </form>
                  </div>
                </>
              ) : (
                <>
                  {/* Room Browser */}
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-zinc-200">SALAS DISPONÍVEIS</span>
                    <button
                      onClick={onRefreshRooms}
                      className="flex items-center gap-1 text-[11px] text-amber-400 hover:text-amber-300 cursor-pointer"
                    >
                      <RefreshCw className="h-3 w-3" />
                      Atualizar
                    </button>
                  </div>

                  <div className="space-y-1.5 max-h-52 overflow-y-auto">
                    {rooms.length === 0 ? (
                      user?.provider === 'guest' && user.uid.startsWith('guest_local_') && !wsConnected ? (
                        <div className="rounded-lg border border-amber-500/40 bg-amber-950/25 p-3 text-center space-y-2">
                          <div className="text-[11px] font-semibold text-amber-200 leading-snug">
                            Você está no modo Convidado local (offline). Entre com Google ou crie uma conta para jogar online no EXE/APK.
                          </div>
                          <button
                            type="button"
                            onClick={onOpenAuth}
                            className="inline-flex items-center gap-1.5 rounded-md bg-amber-500 px-3 py-1.5 text-[11px] font-black text-zinc-950 hover:bg-amber-400 cursor-pointer"
                          >
                            ENTRAR PARA JOGAR ONLINE
                          </button>
                        </div>
                      ) : (
                        <div className="rounded-lg border border-zinc-800 bg-zinc-900/70 p-3 text-center space-y-2">
                          <div className="text-[11px] text-zinc-400">
                            Carregando salas online... Se demorar, crie uma nova sala abaixo.
                          </div>
                          <button
                            type="button"
                            onClick={onRefreshRooms}
                            className="inline-flex items-center gap-1 rounded-md bg-zinc-800 px-2.5 py-1 text-[11px] font-bold text-amber-300 hover:bg-zinc-700 cursor-pointer"
                          >
                            <RefreshCw className="h-3 w-3" />
                            Tentar novamente
                          </button>
                        </div>
                      )
                    ) : (
                      rooms.map((r) => (
                        <div
                          key={r.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-900/90 p-2.5"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-white truncate">{r.name}</div>
                            <div className="text-[11px] text-zinc-400">
                              #{r.code} ·{' '}
                              {r.mode === 'gladiadores'
                                ? 'Arena'
                                : r.mode === 'treinamento'
                                ? 'Treino'
                                : r.mapId === 'laguna'
                                ? 'Lagoa Paraíso (Pranchas)'
                                : r.mapId === 'metropole'
                                ? 'Metrópole C4 (Destrutível)'
                                : r.mapId === 'ruina'
                                ? 'Distrito Demolição (C4)'
                                : r.mapId === 'sandbox'
                                ? 'Modo Sandbox (Infinito)'
                                : r.mapId === 'bermuda'
                                ? 'Bermuda 100x'
                                : 'Bermuda #2'}{' '}
                              · {MODE_LABELS[r.mode] || 'Clássico'} ({TEAM_LABELS[r.teamSize || 'solo']}) ·{' '}
                              <span className="font-mono-num text-amber-400">
                                {r.playerCount}/{r.maxPlayers}
                              </span>
                            </div>
                          </div>
                          <button
                            onClick={() => onJoinRoom(r.id)}
                            className="rounded-lg bg-amber-500 px-3 py-1.5 text-[11px] font-bold text-zinc-950 hover:bg-amber-400 cursor-pointer shrink-0"
                          >
                            Entrar
                          </button>
                        </div>
                      ))
                    )}
                  </div>

                  {/* Join by Code */}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const raw = roomCodeInput.trim();
                      const cleaned = raw.replace(/[\s#]/g, '');
                      if (cleaned === '1') {
                        setRoomCodeInput('');
                        onOpenPoolCode?.();
                        return;
                      }
                      const roomToonCode = parseToonShortCode(cleaned);
                      if (roomToonCode && onOpenToonShort) {
                        setRoomCodeInput('');
                        onOpenToonShort(roomToonCode);
                        return;
                      }
                      if (cleaned.toLowerCase() === 'trailer') {
                        setRoomCodeInput('');
                        onOpenTrailerCode?.();
                        return;
                      }
                      if (cleaned.toLowerCase() === 'elgato') {
                        setRoomCodeInput('');
                        onOpenElGato?.();
                        return;
                      }
                      if (cleaned === '2015') {
                        setRoomCodeInput('');
                        onOpenPromo2015?.();
                        return;
                      }
                      if (cleaned === '25112015') {
                        setRoomCodeInput('');
                        onOpenBadApple?.();
                        return;
                      }
                      if (raw) {
                        onJoinRoom(raw.toUpperCase());
                        setRoomCodeInput('');
                      }
                    }}
                    className="flex gap-1.5 pt-1 border-t border-zinc-800"
                  >
                    <input
                      type="text"
                      maxLength={10}
                      value={roomCodeInput}
                      onChange={(e) => {
                        const val = e.target.value;
                        const cleaned = val.replace(/[\s#]/g, '');
                        if (cleaned.toLowerCase() === 'trailer') {
                          setRoomCodeInput('');
                          onOpenTrailerCode?.();
                          return;
                        }
                        if (cleaned.toLowerCase() === 'elgato') {
                          setRoomCodeInput('');
                          onOpenElGato?.();
                          return;
                        }
                        if (cleaned === '2015') {
                          setRoomCodeInput('');
                          onOpenPromo2015?.();
                          return;
                        }
                        if (cleaned === '25112015') {
                          setRoomCodeInput('');
                          onOpenBadApple?.();
                          return;
                        }
                        setRoomCodeInput(val);
                      }}
                      placeholder="Código (ex: BM2001)"
                      className="flex-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-white uppercase placeholder-zinc-500 focus:border-amber-500 focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-semibold text-white hover:border-amber-500 cursor-pointer"
                    >
                      Entrar
                    </button>
                  </form>

                  {/* Create Custom Room */}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      onCreateRoom(newRoomName);
                      setNewRoomName('');
                    }}
                    className="flex gap-1.5"
                  >
                    <input
                      type="text"
                      maxLength={18}
                      value={newRoomName}
                      onChange={(e) => setNewRoomName(e.target.value)}
                      placeholder="Nome da nova sala..."
                      className="flex-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-white placeholder-zinc-500 focus:border-amber-500 focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="flex items-center gap-1 rounded-lg bg-zinc-800 border border-amber-500/60 px-2.5 py-1.5 text-xs font-bold text-amber-400 hover:bg-amber-500/15 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Criar
                    </button>
                  </form>
                </>
              )}
            </div>
          ) : (
            <div className="p-4 space-y-3.5 overflow-y-auto">
              <div className="grid grid-cols-2 gap-2">
                {SHOWCASE_WEAPONS.map((wid) => {
                  const w = WEAPONS[wid];
                  const active = wid === selectedWeapon;
                  return (
                    <button
                      key={wid}
                      onClick={() => onSelectWeapon(wid)}
                      className={`rounded-lg border px-3 py-2 text-left transition-colors cursor-pointer ${
                        active
                          ? 'border-amber-500 bg-amber-500/15 text-white'
                          : 'border-zinc-800 bg-zinc-900/90 text-zinc-300 hover:border-zinc-700'
                      }`}
                    >
                      <div className="font-display text-xs font-bold truncate">{w.name}</div>
                      <div className="text-[10px] text-zinc-400">{w.category}</div>
                    </button>
                  );
                })}
              </div>

              <div>
                <div className="text-xs font-semibold text-zinc-400 mb-2">Acabamento da Arma</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(Object.keys(WEAPON_SKINS) as WeaponSkinId[]).map((sid) => {
                    const sk = WEAPON_SKINS[sid];
                    return (
                      <button
                        key={sid}
                        onClick={() => onSelectSkin(sid)}
                        className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-[11px] font-medium transition-colors cursor-pointer truncate ${
                          selectedSkin === sid
                            ? 'border-amber-500 bg-amber-500 text-zinc-950 font-bold'
                            : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-600'
                        }`}
                      >
                        <span
                          className="h-3 w-3 rounded-sm border border-white/30 shrink-0"
                          style={{ background: sk.swatchGradient }}
                        />
                        <span className="truncate">{sk.name.split(' ')[0]}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2 pt-1 border-t border-zinc-800">
                <div className="text-xs font-semibold text-zinc-300">{activeWeapon.name}</div>
                {(
                  [
                    ['Dano', activeWeapon.statBars.damage],
                    ['Cadência', activeWeapon.statBars.rate],
                    ['Alcance', activeWeapon.statBars.range],
                    ['Precisão', activeWeapon.statBars.accuracy],
                  ] as const
                ).map(([label, val]) => (
                  <div key={label} className="space-y-1">
                    <div className="flex justify-between text-[11px] text-zinc-400">
                      <span>{label}</span>
                      <span className="font-mono-num text-zinc-200">{val}</span>
                    </div>
                    <div className="h-1.5 w-full rounded bg-zinc-800 overflow-hidden">
                      <div
                        className="h-full bg-amber-500"
                        style={{ width: `${val}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
          </div>
        </aside>
      </div>

      {/* Duo / Squad Lobby Slots + Quick Lobby Emotes + Gladiadores Arena Selector */}
      <div className="pointer-events-none flex flex-col items-center gap-1.5 mb-1.5">
        {matchMode === 'gladiadores' && (
          <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1 rounded-xl border border-amber-500/40 bg-zinc-950/90 px-2.5 py-1.5 shadow-xl">
            <span className="text-[10px] font-black uppercase tracking-wider text-amber-400 mr-1">
              ARENA GLADIADORES:
            </span>
            {GLADIATOR_ARENAS.map((arena) => {
              const active = selectedGladiatorArena === arena.id;
              return (
                <button
                  key={arena.id}
                  type="button"
                  onClick={() => onSelectGladiatorArena(arena.id)}
                  title={arena.subtitle}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-all cursor-pointer ${
                    active
                      ? 'border-amber-400 bg-amber-500 text-zinc-950 shadow-md'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-amber-500/50 hover:text-white'
                  }`}
                >
                  {arena.name}
                </button>
              );
            })}
          </div>
        )}

        <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-2">
          {/* Duo / Squad Pedestal Slots Bar */}
          {teamSize !== 'solo' && (
            <div className="flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-zinc-950/88 px-2.5 py-1 shadow-lg">
              <span className="text-[10px] font-black uppercase tracking-wider text-emerald-300 mr-0.5">
                {teamSize === 'duo' ? 'DUO' : 'SQUAD'}
              </span>
              {Array.from({ length: teamSize === 'duo' ? 2 : 4 }).map((_, slotIdx) => {
                const partyPlayers = activeRoom?.players || [];
                const myEntry = user ? partyPlayers.find((p) => p.uid === user.uid) : null;
                const others = partyPlayers.filter((p) => p.uid !== user?.uid);
                const occupant =
                  slotIdx === 0
                    ? myEntry || (user ? { uid: user.uid, name: user.name } : null)
                    : others[slotIdx - 1] || null;
                return occupant ? (
                  <div
                    key={slotIdx}
                    className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-bold ${
                      slotIdx === 0
                        ? 'border-amber-400/60 bg-amber-500/15 text-amber-200'
                        : 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
                    }`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${slotIdx === 0 ? 'bg-amber-400' : 'bg-emerald-400'}`} />
                    <span className="max-w-[76px] truncate">{occupant.name}</span>
                  </div>
                ) : (
                  <button
                    key={slotIdx}
                    type="button"
                    onClick={onOpenFriends}
                    className="flex items-center gap-1 rounded-lg border border-dashed border-cyan-400/50 bg-zinc-900/90 px-2 py-1 text-[10px] font-bold text-cyan-300 hover:border-cyan-300 hover:bg-cyan-500/15 cursor-pointer"
                    title="Convidar amigo para o pedestal"
                  >
                    <Plus className="h-3 w-3" />
                    <span>CONVIDAR</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Quick Lobby Emotes Strip */}
          <div
            className={`flex items-center gap-1 rounded-xl border border-zinc-800 bg-zinc-950/88 shadow-lg max-w-full overflow-x-auto no-scrollbar ${
              isCompactViewport ? 'px-1.5 py-0.5' : 'px-2 py-1'
            }`}
          >
            <span className="hidden sm:inline text-[10px] font-bold uppercase tracking-wider text-zinc-400 mr-0.5 shrink-0">
              Emotes:
            </span>
            {EMOTES.slice(0, isNarrowScreen ? 4 : 6).map((em) => (
              <button
                key={em.id}
                type="button"
                onClick={() => (onQuickEmote ? onQuickEmote(em) : onOpenEmotes())}
                title={`${em.name} (Lançar no Lobby)`}
                className={`flex shrink-0 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-sm hover:border-amber-400 hover:bg-amber-500/20 active:scale-90 transition-all cursor-pointer ${
                  isCompactViewport ? 'h-6 w-6 text-xs' : 'h-7 w-7'
                }`}
              >
                {em.icon}
              </button>
            ))}
            <button
              type="button"
              onClick={onOpenEmotes}
              className="shrink-0 rounded-lg border border-amber-500/40 bg-amber-500/15 px-2 py-1 text-[10px] font-black text-amber-300 hover:bg-amber-500/25 cursor-pointer"
              title="Abrir Roda Completa de Emotes [T]"
            >
              + [T]
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Launch Bar */}
      <footer
        className={`pointer-events-auto shrink-0 flex items-center justify-between w-full min-w-0 ${
          isMobile ? 'gap-1.5' : 'flex-wrap gap-2'
        }`}
      >
        <div className="hidden 2xl:flex items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-950/85 px-3 py-2 text-[11px] text-zinc-300 shrink-0">
          <span>WASD Mover</span>
          <span className="text-zinc-600">·</span>
          <span>Mouse Mirar/Atirar</span>
          <span className="text-zinc-600">·</span>
          <span>G Gel</span>
          <span className="text-zinc-600">·</span>
          <span>T Emotes</span>
          <span className="text-zinc-600">·</span>
          <span>F Pegar / Jipe</span>
        </div>

        <div
          className={
            isMobile
              ? 'flex flex-1 min-w-0 items-center gap-1 overflow-x-auto no-scrollbar py-0.5'
              : 'ml-auto flex flex-wrap items-center justify-end max-w-full min-w-0 gap-1.5'
          }
        >
          {/* Map Mode Switcher: Bermuda #2 (Padrão) vs Lagoa vs Bermuda 100x */}
          <div
            className={`flex items-center gap-0.5 rounded-lg border border-zinc-800 bg-zinc-950/90 p-0.5 ${
              isMobile ? 'shrink-0' : 'flex-wrap'
            }`}
          >
            <button
              onClick={() => onSelectMap('bermuda2')}
              className={`rounded font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                isMobile ? 'px-1.5 py-0.5 text-[9px]' : 'px-2 py-1.5 text-[11px] rounded-md'
              } ${
                selectedMap === 'bermuda2'
                  ? 'bg-zinc-800 text-amber-400'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {isMobile ? 'Bermuda #2' : 'Bermuda #2 (Natal)'}
            </button>
            <button
              onClick={() => onSelectMap('laguna')}
              className={`rounded font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                isMobile ? 'px-1.5 py-0.5 text-[9px]' : 'px-2 py-1.5 text-[11px] rounded-md'
              } ${
                selectedMap === 'laguna'
                  ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                  : 'text-cyan-400 hover:bg-zinc-800 hover:text-cyan-300'
              }`}
              title="Entrar na sala Lagoa Paraíso Natal"
            >
              {isMobile ? 'Lagoa' : 'Lagoa (Natal)'}
            </button>
            <button
              onClick={() => onSelectMap('bermuda')}
              className={`rounded font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                isMobile ? 'px-1.5 py-0.5 text-[9px]' : 'px-2 py-1.5 text-[11px] rounded-md'
              } ${
                selectedMap === 'bermuda'
                  ? 'bg-zinc-800 text-amber-400'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {isMobile ? 'Bermuda' : 'Bermuda 100x (Natal)'}
            </button>
            <button
              onClick={() => onSelectMap('metropole')}
              className={`rounded font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                isMobile ? 'px-1.5 py-0.5 text-[9px]' : 'px-2 py-1.5 text-[11px] rounded-md'
              } ${
                selectedMap === 'metropole'
                  ? 'bg-orange-500/25 text-orange-300 border border-orange-400/50'
                  : 'text-orange-400 hover:bg-zinc-800 hover:text-orange-300'
              }`}
              title="Cidade moderna com prédios destrutíveis e C4"
            >
              {isMobile ? 'Metrópole' : 'Metrópole C4'}
            </button>
            <button
              onClick={() => onSelectMap('ruina')}
              className={`rounded font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                isMobile ? 'px-1.5 py-0.5 text-[9px]' : 'px-2 py-1.5 text-[11px] rounded-md'
              } ${
                selectedMap === 'ruina'
                  ? 'bg-red-500/25 text-red-300 border border-red-400/50'
                  : 'text-red-400 hover:bg-zinc-800 hover:text-red-300'
              }`}
              title="Complexo industrial destrutível com barris e C4"
            >
              {isMobile ? 'Demolição' : 'Demolição C4'}
            </button>
            <button
              onClick={() => onSelectMap('sandbox')}
              className={`rounded font-bold transition-colors whitespace-nowrap cursor-pointer ${
                isMobile ? 'px-1.5 py-0.5 text-[9px]' : 'px-2.5 py-1.5 text-[11px] rounded-md'
              } ${
                selectedMap === 'sandbox'
                  ? 'bg-cyan-500/30 text-cyan-200 border border-cyan-400/70'
                  : 'text-cyan-300 hover:bg-zinc-800 hover:text-cyan-200'
              }`}
              title="Mapa gigante com prédios super altos, imortalidade e tudo infinito"
            >
              {isMobile ? 'Sandbox' : 'Modo Sandbox'}
            </button>
          </div>

          {/* Team Size Selector: Solo / Duo / Squad */}
          <div className="flex items-center gap-0.5 rounded-lg border border-zinc-800 bg-zinc-950/90 p-0.5">
            {(['solo', 'duo', 'squad'] as TeamSize[]).map((ts) => {
              const disabled = matchMode === 'treinamento' && ts !== 'solo';
              return (
                <button
                  key={ts}
                  disabled={disabled}
                  onClick={() => onSelectTeamSize(ts)}
                  className={`rounded font-semibold transition-colors whitespace-nowrap ${
                    isMobile ? 'px-1.5 py-0.5 text-[9px]' : 'px-2.5 py-2 text-xs rounded-lg'
                  } ${
                    disabled
                      ? 'text-zinc-600 cursor-not-allowed opacity-50'
                      : teamSize === ts
                      ? 'bg-emerald-500 text-zinc-950 font-bold cursor-pointer'
                      : 'text-zinc-300 hover:text-white cursor-pointer'
                  }`}
                >
                  {TEAM_LABELS[ts]}
                </button>
              );
            })}
          </div>

          {/* Match Mode Switcher: Clássico, Blitz, Gladiadores, Treinamento */}
          <div className="flex items-center gap-0.5 rounded-lg border border-zinc-800 bg-zinc-950/90 p-0.5">
            <button
              onClick={() => onSelectMode('classic')}
              className={`rounded font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                isMobile ? 'px-1.5 py-0.5 text-[9px]' : 'px-2.5 py-2 text-xs rounded-lg'
              } ${
                matchMode === 'classic' ? 'bg-zinc-800 text-amber-400' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {isMobile ? 'Clássico' : 'Clássico (60)'}
            </button>
            <button
              onClick={() => onSelectMode('blitz')}
              className={`rounded font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                isMobile ? 'px-1.5 py-0.5 text-[9px]' : 'px-2.5 py-2 text-xs rounded-lg'
              } ${
                matchMode === 'blitz' ? 'bg-zinc-800 text-amber-400' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {isMobile ? 'Blitz' : 'Blitz (30)'}
            </button>
            <button
              onClick={() => onSelectMode('gladiadores')}
              className={`rounded font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                isMobile ? 'px-1.5 py-0.5 text-[9px]' : 'px-2.5 py-2 text-xs rounded-lg'
              } ${
                matchMode === 'gladiadores'
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Gladiadores
            </button>
            <button
              onClick={() => onSelectMode('treinamento')}
              className={`rounded font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                isMobile ? 'px-1.5 py-0.5 text-[9px]' : 'px-2.5 py-2 text-xs rounded-lg'
              } ${
                matchMode === 'treinamento'
                  ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Treino
            </button>
          </div>

          {!isMobile && (
            <div className="flex items-center gap-1 rounded-xl border border-zinc-800 bg-zinc-950/90 p-1">
              {(['recruta', 'veterano', 'mestre'] as BotDifficulty[]).map((d) => (
                <button
                  key={d}
                  disabled={noBots}
                  onClick={() => onSelectDifficulty(d)}
                  className={`rounded-lg px-2.5 py-2 text-xs font-semibold capitalize transition-colors whitespace-nowrap ${
                    noBots
                      ? 'text-zinc-600 cursor-not-allowed opacity-45'
                      : difficulty === d
                      ? 'bg-zinc-800 text-white cursor-pointer'
                      : 'text-zinc-400 hover:text-zinc-200 cursor-pointer'
                  }`}
                >
                  {d}
                </button>
              ))}
              <button
                onClick={() => onToggleNoBots(!noBots)}
                title="Desativar todos os bots da partida (somente jogadores reais)"
                className={`rounded-lg px-2.5 py-2 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                  noBots
                    ? 'bg-red-500/20 text-red-300 border border-red-500/50'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Sem Bots
              </button>
            </div>
          )}

          {isMobile && (
            <button
              onClick={() => onToggleNoBots(!noBots)}
              className={`rounded border px-1.5 py-0.5 text-[9px] font-bold whitespace-nowrap cursor-pointer ${
                noBots
                  ? 'border-red-500/60 bg-red-500/20 text-red-300'
                  : 'border-zinc-800 bg-zinc-950/90 text-zinc-400'
              }`}
            >
              {noBots ? '0 Bots' : 'Bots ON'}
            </button>
          )}

          {!isMobile && (
            <button
              onClick={onStartMatch}
              className="flex items-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 active:scale-[0.98] px-5 py-2.5 text-sm font-display font-bold tracking-wider text-zinc-950 shadow-lg shadow-amber-500/25 transition-all cursor-pointer whitespace-nowrap shrink-0"
            >
              <Play className="h-4 w-4 fill-zinc-950" />
              {matchMode === 'treinamento'
                ? 'TREINO'
                : activeRoom && (activeRoom?.players ?? []).length > 1
                ? 'COMEÇAR PARTIDA'
                : 'JOGAR ONLINE'}
            </button>
          )}
        </div>

        {isMobile && (
          <button
            onClick={onStartMatch}
            className="flex items-center gap-1 rounded-lg bg-amber-500 hover:bg-amber-400 active:scale-[0.98] px-3 py-1.5 text-[11px] font-display font-bold tracking-wider text-zinc-950 shadow-lg shadow-amber-500/25 transition-all cursor-pointer whitespace-nowrap shrink-0"
          >
            <Play className="h-3 w-3 fill-zinc-950" />
            {matchMode === 'treinamento'
              ? 'TREINAR'
              : activeRoom && (activeRoom?.players ?? []).length > 1
              ? 'COMEÇAR'
              : 'JOGAR'}
          </button>
        )}
      </footer>

      {/* Floating Error Notice (visible even when drawer closed on mobile or another tab) */}
      {roomError && (
        <div className="pointer-events-auto fixed left-1/2 bottom-24 z-50 w-[90vw] max-w-md -translate-x-1/2 rounded-xl border border-red-500/70 bg-zinc-950/95 px-4 py-3 text-center text-xs font-semibold text-red-200 shadow-2xl">
          {roomError}
        </div>
      )}

      {/* Incoming Friend Squad / Room Invite Toast */}
      {pendingInvite && (
        <div className="pointer-events-auto fixed bottom-16 right-4 z-50 w-72 rounded-xl border border-amber-500/70 bg-zinc-950/95 p-3 shadow-2xl">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
                CONVITE DE SQUAD / SALA
              </div>
              <div className="mt-0.5 text-xs font-bold text-white">
                {pendingInvite.fromName}{' '}
                <span className="font-mono-num text-[10px] text-zinc-400">
                  (ID {pendingInvite.fromNumericId})
                </span>
              </div>
              <div className="text-[11px] text-zinc-300 mt-0.5">
                {pendingInvite.roomName} · {MODE_LABELS[pendingInvite.mode]} (
                {TEAM_LABELS[pendingInvite.teamSize]})
              </div>
            </div>
            <button
              onClick={onDismissInvite}
              className="text-zinc-500 hover:text-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="mt-2.5 flex gap-1.5">
            <button
              onClick={onAcceptInvite}
              className="flex-1 rounded-lg bg-emerald-500 py-1.5 text-xs font-bold text-zinc-950 hover:bg-emerald-400 cursor-pointer"
            >
              Aceitar e Entrar
            </button>
            <button
              onClick={onDismissInvite}
              className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-zinc-300 hover:text-white cursor-pointer"
            >
              Recusar
            </button>
          </div>
        </div>
      )}

      {showLeaderboard && (
        <LeaderboardModal myUid={user?.uid} onClose={() => setShowLeaderboard(false)} />
      )}

      {showProfileModal && user && (
        <ProfileRankModal user={user} onClose={() => setShowProfileModal(false)} />
      )}

      {/* Settings Modal */}
      {showSettings && (
        <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border border-zinc-800 bg-zinc-950 p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sliders className="h-5 w-5 text-amber-400" />
                <h2 className="font-display text-lg font-bold text-white">CONFIGURAÇÕES</h2>
              </div>
              <button
                onClick={() => setShowSettings(false)}
                className="text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const cleaned = secretCode.replace(/[\s#]/g, '');
                  if (cleaned === '1') {
                    setSecretCode('');
                    setSecretCodeMsg(null);
                    setShowSettings(false);
                    onOpenPoolCode?.();
                  } else if (parseToonShortCode(cleaned)) {
                    const tc = parseToonShortCode(cleaned)!;
                    setSecretCode('');
                    setSecretCodeMsg(null);
                    setShowSettings(false);
                    onOpenToonShort?.(tc);
                  } else if (cleaned.toLowerCase() === 'trailer') {
                    setSecretCode('');
                    setSecretCodeMsg(null);
                    setShowSettings(false);
                    onOpenTrailerCode?.();
                  } else if (cleaned.toLowerCase() === 'elgato') {
                    setSecretCode('');
                    setSecretCodeMsg(null);
                    setShowSettings(false);
                    onOpenElGato?.();
                  } else if (cleaned === '25112015') {
                    setSecretCode('');
                    setSecretCodeMsg(null);
                    setShowSettings(false);
                    onOpenBadApple?.();
                  } else if (cleaned === '2015') {
                    setSecretCode('');
                    setSecretCodeMsg(null);
                    setShowSettings(false);
                    onOpenPromo2015?.();
                  } else if (cleaned.length > 0) {
                    setSecretCodeMsg('Código inválido.');
                  }
                }}
                className="rounded-xl border border-amber-500/35 bg-zinc-900/95 p-3 space-y-2"
              >
                <div className="flex items-center justify-between text-xs font-bold text-amber-300">
                  <span className="flex items-center gap-1.5">
                    <KeyRound className="h-3.5 w-3.5" />
                    Código Secreto
                  </span>
                  {secretCodeMsg && <span className="text-[11px] text-red-400">{secretCodeMsg}</span>}
                </div>
                <div className="flex items-center gap-2 min-w-0">
                  <input
                    type="text"
                    autoFocus
                    inputMode="text"
                    value={secretCode}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSecretCode(val);
                      setSecretCodeMsg(null);
                      const cleaned = val.replace(/[\s#]/g, '');
                      if (cleaned === '1') {
                        setSecretCode('');
                        setShowSettings(false);
                        onOpenPoolCode?.();
                      } else if (cleaned === '3' || cleaned === '4') {
                        setSecretCode('');
                        setShowSettings(false);
                        onOpenToonShort?.(cleaned);
                      } else if (cleaned.toLowerCase() === 'trailer') {
                        setSecretCode('');
                        setShowSettings(false);
                        onOpenTrailerCode?.();
                      } else if (cleaned.toLowerCase() === 'elgato') {
                        setSecretCode('');
                        setShowSettings(false);
                        onOpenElGato?.();
                      } else if (cleaned === '25112015') {
                        setSecretCode('');
                        setShowSettings(false);
                        onOpenBadApple?.();
                      } else if (cleaned === '2015') {
                        setSecretCode('');
                        setShowSettings(false);
                        onOpenPromo2015?.();
                      }
                    }}
                    placeholder="Digite o código..."
                    className="min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs font-mono text-white placeholder:text-zinc-500 focus:border-amber-400 focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="shrink-0 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-black text-zinc-950 hover:bg-amber-300 cursor-pointer"
                  >
                    ATIVAR
                  </button>
                </div>
              </form>

              <div>
                <div className="flex justify-between text-xs text-zinc-300 mb-1.5">
                  <span>Qualidade Gráfica</span>
                  <span className="font-mono-num uppercase text-amber-400">
                    {(settings.graphicsQuality ?? (settings.showTouchControls ? 'suave' : 'padrao')) === 'padrao'
                      ? 'Padrão'
                      : (settings.graphicsQuality ?? (settings.showTouchControls ? 'suave' : 'padrao')) === 'ultra'
                      ? 'Ultra'
                      : 'Suave'}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'suave', label: 'Suave' },
                      { id: 'padrao', label: 'Padrão' },
                      { id: 'ultra', label: 'Ultra' },
                    ] as const
                  ).map((opt) => {
                    const active =
                      (settings.graphicsQuality ?? (settings.showTouchControls ? 'suave' : 'padrao')) === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onUpdateSettings({ graphicsQuality: opt.id })}
                        className={`rounded-xl border py-2 text-xs font-bold transition-colors cursor-pointer ${
                          active
                            ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                            : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-900/70 px-3 py-2.5">
                <div>
                  <div className="text-xs font-bold text-zinc-200">Só Campo de Visão (A71)</div>
                  <div className="text-[11px] text-zinc-400">
                    Oculta tudo fora da câmera e atrás de paredes
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const cur = settings.strictFovCulling ?? settings.showTouchControls;
                    onUpdateSettings({ strictFovCulling: !cur });
                  }}
                  className={`shrink-0 rounded-lg border px-3 py-1.5 text-[11px] font-bold transition-colors cursor-pointer ${
                    (settings.strictFovCulling ?? settings.showTouchControls)
                      ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                      : 'border-zinc-700 bg-zinc-900 text-zinc-400'
                  }`}
                >
                  {(settings.strictFovCulling ?? settings.showTouchControls) ? 'ATIVADO' : 'DESATIVADO'}
                </button>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-500/35 bg-zinc-900/70 px-3 py-2.5">
                <div>
                  <div className="text-xs font-bold text-amber-200">Modo J2 Prime (Celular Fraco)</div>
                  <div className="text-[11px] text-zinc-400">
                    Escala 56%, UI sem blur, 1.5GB RAM &amp; Mali-T720
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const next = !settings.j2PrimeMode;
                    onUpdateSettings({
                      j2PrimeMode: next,
                      ...(next
                        ? { graphicsQuality: 'suave', strictFovCulling: true, showTouchControls: true }
                        : {}),
                    });
                  }}
                  className={`shrink-0 rounded-lg border px-3 py-1.5 text-[11px] font-bold transition-colors cursor-pointer ${
                    settings.j2PrimeMode
                      ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                      : 'border-zinc-700 bg-zinc-900 text-zinc-400'
                  }`}
                >
                  {settings.j2PrimeMode ? 'ATIVADO' : 'DESATIVADO'}
                </button>
              </div>

              <div>
                <div className="flex justify-between text-xs text-zinc-300 mb-1.5">
                  <span>Precisão de Mira (Estilo FF)</span>
                  <span className="font-bold text-amber-400">
                    {(settings.aimMode ?? 'padrao') === 'padrao'
                      ? 'Padrão · Puxa Mira + Sobe Capa'
                      : settings.aimMode === 'precisa'
                      ? 'Precisa ao Mirar'
                      : 'Controle Total'}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'padrao', label: 'Padrão (FF)' },
                      { id: 'precisa', label: 'Precisa ao Mirar' },
                      { id: 'controle_total', label: 'Controle Total' },
                    ] as const
                  ).map((opt) => {
                    const active = (settings.aimMode ?? 'padrao') === opt.id;
                    return (
                      <button
                        key={opt.id}
                        onClick={() => onUpdateSettings({ aimMode: opt.id })}
                        className={`rounded-xl border py-2 px-1.5 text-xs font-bold cursor-pointer transition-colors ${
                          active
                            ? 'border-amber-400 bg-amber-500 text-zinc-950'
                            : 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:border-zinc-500'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs text-zinc-300 mb-1.5">
                  <span>Sensibilidade da Mira</span>
                  <span className="font-mono-num text-amber-400">{settings.sensitivity.toFixed(1)}x</span>
                </div>
                <input
                  type="range"
                  min={0.3}
                  max={2.5}
                  step={0.1}
                  value={settings.sensitivity}
                  onChange={(e) => onUpdateSettings({ sensitivity: parseFloat(e.target.value) })}
                  className="w-full accent-amber-500"
                />
              </div>

              <label className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-900 p-3 cursor-pointer">
                <div>
                  <div className="text-sm font-medium text-white">Coleta Automática (Auto-Loot)</div>
                  <div className="text-xs text-zinc-400">Coleta armas, kits, coletes e gel ao passar por cima</div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.autoLoot}
                  onChange={(e) => onUpdateSettings({ autoLoot: e.target.checked })}
                  className="h-4 w-4 accent-amber-500"
                />
              </label>

              <label className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-900 p-3 cursor-pointer">
                <div>
                  <div className="text-sm font-medium text-white">📱 Modo Tela Cheia Persistente</div>
                  <div className="text-xs text-zinc-400">Expande o jogo para a tela inteira do dispositivo</div>
                </div>
                <input
                  type="checkbox"
                  checked={Boolean(settings.fullscreen)}
                  onChange={(e) => {
                    const nextFs = e.target.checked;
                    onUpdateSettings({ fullscreen: nextFs });
                    if (nextFs) {
                      document.documentElement.requestFullscreen?.().catch(() => {});
                    } else {
                      document.exitFullscreen?.().catch(() => {});
                    }
                  }}
                  className="h-4 w-4 accent-amber-500"
                />
              </label>

              <div>
                <div className="flex justify-between text-xs text-zinc-300 mb-1.5">
                  <span>Modificação de HUD (Tamanho dos Botões)</span>
                  <span className="font-mono-num text-amber-400">{((settings.hudScale ?? 1.1) * 100).toFixed(0)}%</span>
                </div>
                <input
                  type="range"
                  min={0.8}
                  max={1.4}
                  step={0.05}
                  value={settings.hudScale ?? 1.1}
                  onChange={(e) => onUpdateSettings({ hudScale: parseFloat(e.target.value) })}
                  className="w-full accent-amber-500"
                />
              </div>

              <div className="rounded-xl border border-amber-500/35 bg-zinc-900/90 p-3 space-y-2.5">
                <div className="flex items-center justify-between text-xs font-bold text-amber-300">
                  <span className="flex items-center gap-1.5">
                    <Move className="h-3.5 w-3.5" />
                    Posição dos Botões de Batalha
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setDraftHudLayout({ ...(settings.battleHudLayout ?? {}) });
                      setSelectedHudItem('fire');
                      setShowHudEditor(true);
                    }}
                    className="rounded-lg bg-amber-500 px-2.5 py-1 text-[10px] font-black text-zinc-950 hover:bg-amber-400 cursor-pointer"
                  >
                    Arrastar Botões
                  </button>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {(Object.keys(BATTLE_HUD_PRESETS) as BattleHudPresetId[]).map((pid) => (
                    <button
                      key={pid}
                      type="button"
                      onClick={() =>
                        onUpdateSettings({
                          battleHudLayout: { ...BATTLE_HUD_PRESETS[pid].layout },
                          showTouchControls: true,
                        })
                      }
                      className="rounded-lg border border-zinc-700 bg-zinc-950 py-1.5 text-[10px] font-bold text-zinc-200 hover:border-amber-400/70 hover:text-amber-300 cursor-pointer"
                    >
                      {BATTLE_HUD_PRESETS[pid].label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs text-zinc-300 mb-1.5">
                  <span>Tamanho da Tela Boyah / Morte</span>
                  <span className="font-mono-num text-amber-400">{((settings.booyahDeathScale ?? 0.82) * 100).toFixed(0)}%</span>
                </div>
                <input
                  type="range"
                  min={0.6}
                  max={1.2}
                  step={0.05}
                  value={settings.booyahDeathScale ?? 0.82}
                  onChange={(e) => onUpdateSettings({ booyahDeathScale: parseFloat(e.target.value) })}
                  className="w-full accent-amber-500"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs text-zinc-300 mb-1.5">
                  <span>Proporção da Interface / Lobby</span>
                  <span className="font-mono-num text-amber-400">{((settings.uiScale ?? 1.0) * 100).toFixed(0)}%</span>
                </div>
                <input
                  type="range"
                  min={0.8}
                  max={1.2}
                  step={0.05}
                  value={settings.uiScale ?? 1.0}
                  onChange={(e) => onUpdateSettings({ uiScale: parseFloat(e.target.value) })}
                  className="w-full accent-amber-500"
                />
              </div>

              <div className="flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900/60 p-3 text-xs text-zinc-400">
                <Shield className="h-4 w-4 text-amber-400 shrink-0" />
                <span>Dica: Dê tiros na cabeça para causar dano vermelho (CAPA!) com multiplicador até 2.75x.</span>
              </div>
            </div>

            <button
              onClick={() => setShowSettings(false)}
              className="w-full rounded-xl bg-amber-500 py-2.5 font-display font-bold text-sm text-zinc-950 hover:bg-amber-400 cursor-pointer"
            >
              SALVAR E FECHAR
            </button>
          </div>
        </div>
      )}

      {/* Lobby Interactive Battle HUD Button Position Editor */}
      {showHudEditor && (
        <div
          className="fixed inset-0 z-[90] bg-zinc-950/92 backdrop-blur-sm touch-none select-none overflow-hidden"
          onPointerMove={(e) => {
            if (!hudDrag) return;
            e.stopPropagation();
            const dx = Math.max(-260, Math.min(260, hudDrag.baseDx + (e.clientX - hudDrag.startX)));
            const dy = Math.max(-260, Math.min(260, hudDrag.baseDy + (e.clientY - hudDrag.startY)));
            setDraftHudLayout((prev) => ({
              ...prev,
              [hudDrag.id]: {
                dx: Math.round(dx),
                dy: Math.round(dy),
                scale: prev[hudDrag.id]?.scale ?? 1,
              },
            }));
          }}
          onPointerUp={() => setHudDrag(null)}
          onPointerCancel={() => setHudDrag(null)}
        >
          <div className="fixed top-2 inset-x-2 z-[95] mx-auto max-w-xl rounded-2xl border border-amber-400/50 bg-zinc-950/95 p-2.5 shadow-2xl space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Move className="h-4 w-4 text-amber-400" />
                <span className="font-display text-xs sm:text-sm font-black text-white">
                  ARRASTE OS BOTÕES DE BATALHA
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setDraftHudLayout({})}
                  className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[10px] font-bold text-zinc-200 hover:bg-zinc-800 cursor-pointer"
                >
                  Resetar
                </button>
                <button
                  type="button"
                  onClick={() => setShowHudEditor(false)}
                  className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[10px] font-bold text-zinc-300 hover:bg-zinc-800 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onUpdateSettings({
                      battleHudLayout: draftHudLayout,
                      showTouchControls: true,
                    });
                    setShowHudEditor(false);
                  }}
                  className="rounded-lg bg-amber-500 px-3 py-1 text-[10px] font-black text-zinc-950 hover:bg-amber-400 cursor-pointer"
                >
                  SALVAR
                </button>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(Object.keys(BATTLE_HUD_PRESETS) as BattleHudPresetId[]).map((pid) => (
                <button
                  key={pid}
                  type="button"
                  onClick={() => setDraftHudLayout({ ...BATTLE_HUD_PRESETS[pid].layout })}
                  className="rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1 text-[10px] font-bold text-amber-200 hover:border-amber-400/60 cursor-pointer"
                >
                  {BATTLE_HUD_PRESETS[pid].label}
                </button>
              ))}
              <div className="ml-auto flex items-center gap-2 text-[10px] text-zinc-300">
                <span className="font-bold text-amber-300">
                  {BATTLE_HUD_ITEMS.find((i) => i.id === selectedHudItem)?.label}:
                </span>
                <input
                  type="range"
                  min={0.65}
                  max={1.6}
                  step={0.05}
                  value={getHudItemOffset(draftHudLayout, selectedHudItem).scale}
                  onChange={(e) => {
                    const s = parseFloat(e.target.value);
                    setDraftHudLayout((prev) => ({
                      ...prev,
                      [selectedHudItem]: {
                        dx: prev[selectedHudItem]?.dx ?? 0,
                        dy: prev[selectedHudItem]?.dy ?? 0,
                        scale: s,
                      },
                    }));
                  }}
                  className="w-20 accent-amber-500"
                />
                <span className="font-mono-num w-8 text-right">
                  {Math.round(getHudItemOffset(draftHudLayout, selectedHudItem).scale * 100)}%
                </span>
              </div>
            </div>
          </div>

          {(
            [
              {
                id: 'leftCombat' as BattleHudItemId,
                cls: 'fixed left-24 sm:left-28 top-[118px] h-12 px-3 rounded-full',
                label: 'CORRER / TIRO E.',
              },
              {
                id: 'gearMed' as BattleHudItemId,
                cls: 'fixed left-2 bottom-[158px] h-20 w-12 rounded-2xl',
                label: 'MOCH./KIT',
              },
              {
                id: 'tactical' as BattleHudItemId,
                cls: 'fixed left-2 bottom-[112px] h-11 px-3 rounded-full',
                label: 'GEL · GRAN · C4',
              },
              {
                id: 'joystick' as BattleHudItemId,
                cls: 'fixed left-2.5 bottom-2.5 h-24 w-24 rounded-full',
                label: 'ANALÓGICO',
              },
              {
                id: 'aim' as BattleHudItemId,
                cls: 'fixed right-[110px] bottom-[82px] h-12 w-12 rounded-full',
                label: 'MIRA',
              },
              {
                id: 'jump' as BattleHudItemId,
                cls: 'fixed right-[18px] bottom-[110px] h-12 w-12 rounded-full',
                label: 'PULO',
              },
              {
                id: 'crouch' as BattleHudItemId,
                cls: 'fixed right-[110px] bottom-[18px] h-12 w-12 rounded-full',
                label: 'AGACH',
              },
              {
                id: 'prone' as BattleHudItemId,
                cls: 'fixed right-[164px] bottom-[106px] h-11 w-11 rounded-full',
                label: 'DEITAR',
              },
              {
                id: 'reload' as BattleHudItemId,
                cls: 'fixed right-[70px] bottom-[124px] h-11 w-11 rounded-full',
                label: 'RECAR',
              },
              {
                id: 'quickGel' as BattleHudItemId,
                cls: 'fixed right-[158px] bottom-[48px] h-12 w-12 rounded-full',
                label: 'GEL',
              },
              {
                id: 'fire' as BattleHudItemId,
                cls: 'fixed right-4 bottom-4 h-20 w-20 rounded-full',
                label: 'ATIRAR',
              },
            ] as const
          ).map((item) => {
            const active = selectedHudItem === item.id;
            return (
              <div
                key={item.id}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
                  const cur = getHudItemOffset(draftHudLayout, item.id);
                  setSelectedHudItem(item.id);
                  setHudDrag({
                    id: item.id,
                    startX: e.clientX,
                    startY: e.clientY,
                    baseDx: cur.dx,
                    baseDy: cur.dy,
                  });
                }}
                style={getHudItemTransformStyle(draftHudLayout, item.id)}
                className={`${item.cls} z-[92] flex items-center justify-center text-center text-[9px] font-black leading-tight cursor-grab active:cursor-grabbing border-2 border-dashed shadow-xl ${
                  active
                    ? 'border-amber-300 bg-amber-500/45 text-white ring-4 ring-amber-400/30'
                    : 'border-white/70 bg-zinc-900/75 text-zinc-100'
                }`}
              >
                {item.label}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
