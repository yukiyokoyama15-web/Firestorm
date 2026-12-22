import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Backpack,
  Bus,
  Cake,
  Crosshair,
  Eye,
  Flame,
  Footprints,
  Gift,
  Hand,
  Heart,
  LogOut,
  Map as MapIcon,
  Maximize2,
  Megaphone,
  Mic,
  MicOff,
  Pause,
  RotateCcw,
  RotateCw,
  Shield,
  ShoppingBag,
  Skull,
  Smile,
  Sparkles,
  Swords,
  Target,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import {
  BERMUDA2_ISLAND_RADIUS,
  BERMUDA2_POIS,
  CHARACTERS,
  INUBIA_POIS,
  ISLAND_RADIUS,
  LAGUNA_ISLAND_RADIUS,
  LAGUNA_POIS,
  POIS,
  WEAPONS,
} from '../game/constants';
import {
  CharacterId,
  FloatingDamage,
  GameSettings,
  HudSnapshot,
  KillBannerEvent,
  VendingShopItem,
  WeaponId,
} from '../game/types';
import { VoiceChatSnapshot } from '../game/voiceChat';

interface GameHUDProps {
  hud: HudSnapshot;
  characterId: CharacterId;
  floatingDamages: FloatingDamage[];
  killBanner?: KillBannerEvent | null;
  settings: GameSettings;
  onRequestPointerLock: () => void;
  onSwitchSlot: (slot: 0 | 1 | 2) => void;
  onUseMedkit: () => void;
  onDeployGloo: () => void;
  onThrowGrenade: () => void;
  onActivateSkill: () => void;
  onInteract: () => void;
  onJump: () => void;
  onCrouch?: () => void;
  onProne?: () => void;
  onReload?: () => void;
  onFire: (active: boolean) => void;
  onToggleAim: () => void;
  onToggleSprint?: () => void;
  onSelectTrainingWeapon?: (weaponId: WeaponId) => void;
  onTouchMove: (nx: number, ny: number) => void;
  onTouchLook: (dx: number, dy: number) => void;
  onUpdateSettings: (s: Partial<GameSettings>) => void;
  onToggleFullscreen: () => void;
  onToggleStreetView: () => void;
  onOpenCake?: () => void;
  onTogglePlaneCamera?: () => void;
  onOpenEmotes?: () => void;
  onEnterVehicleDriver?: () => void;
  onEnterVehiclePassenger?: () => void;
  onSwitchVehicleSeat?: () => void;
  onHonkBus?: () => void;
  onRequestSquadHelp?: () => void;
  onUseNovoFuturo?: () => void;
  onGiveUpDowned?: () => void;
  onCloseVending?: () => void;
  onBuyVendingItem?: (itemId: VendingShopItem['id']) => void;
  onQuitToLobby: () => void;
  onOpenBadApple?: () => void;
  onOpenPromo2015?: () => void;
  onOpenElGato?: () => void;
  onOpenTrailerCode?: () => void;
  voiceState?: VoiceChatSnapshot | null;
  onToggleVoiceMic?: () => void;
  onToggleVoiceSpeaker?: () => void;
  onTouchWheelie?: (active: boolean) => void;
  onSpawnTrainingWave?: (armored: boolean) => void;
  onRefillTrainingLoadout?: () => void;
  onResetTrainingStats?: () => void;
  onSpawnTrainingStuntMoto?: () => void;
}

const TRAINING_WEAPONS: WeaponId[] = [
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

export const GameHUD: React.FC<GameHUDProps> = ({
  hud,
  characterId,
  floatingDamages,
  killBanner,
  settings,
  onRequestPointerLock,
  onSwitchSlot,
  onUseMedkit,
  onDeployGloo,
  onThrowGrenade,
  onActivateSkill,
  onInteract,
  onJump,
  onCrouch,
  onProne,
  onReload,
  onFire,
  onToggleAim,
  onToggleSprint,
  onSelectTrainingWeapon,
  onTouchMove,
  onTouchLook,
  onUpdateSettings,
  onToggleFullscreen,
  onToggleStreetView,
  onOpenCake,
  onTogglePlaneCamera,
  onOpenEmotes,
  onEnterVehicleDriver,
  onEnterVehiclePassenger,
  onSwitchVehicleSeat,
  onHonkBus,
  onRequestSquadHelp,
  onUseNovoFuturo,
  onGiveUpDowned,
  onCloseVending,
  onBuyVendingItem,
  onQuitToLobby,
  onOpenBadApple,
  onOpenPromo2015,
  onOpenElGato,
  onOpenTrailerCode,
  voiceState,
  onToggleVoiceMic,
  onToggleVoiceSpeaker,
  onTouchWheelie,
  onSpawnTrainingWave,
  onRefillTrainingLoadout,
  onResetTrainingStats,
  onSpawnTrainingStuntMoto,
}) => {
  const [showFullMap, setShowFullMap] = useState(false);
  const [showPause, setShowPause] = useState(false);
  const [showGustavoBrowser, setShowGustavoBrowser] = useState(false);
  const [showGearDetail, setShowGearDetail] = useState(false);
  const [secretCode, setSecretCode] = useState('');
  const [secretCodeMsg, setSecretCodeMsg] = useState<string | null>(null);
  const [joyKnob, setJoyKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const lookTouchRef = useRef<{ id: number | null; x: number; y: number; mouseDown: boolean }>({
    id: null,
    x: 0,
    y: 0,
    mouseDown: false,
  });
  const joyTouchIdRef = useRef<number | null>(null);
  const joyMouseDownRef = useRef(false);
  const joyBaseRef = useRef<HTMLDivElement | null>(null);
  const fireTouchRef = useRef<{ id: number | null; x: number; y: number; mouseDown: boolean }>({
    id: null,
    x: 0,
    y: 0,
    mouseDown: false,
  });
  const lastTouchTapRef = useRef(0);

  const isMobile = settings.showTouchControls;
  const nearCentroCultural = hud.mapId === 'inubia' && Math.hypot(hud.playerX - 85, hud.playerZ - 65) < 14;

  // Instant 0ms multi-touch tap binding (works even while left thumb holds joystick)
  const tapBind = (action?: () => void) => ({
    onTouchStart: (e: React.TouchEvent) => {
      e.stopPropagation();
      lastTouchTapRef.current = Date.now();
      action?.();
    },
    onClick: (e: React.MouseEvent) => {
      e.stopPropagation();
      if (Date.now() - lastTouchTapRef.current < 450) return;
      action?.();
    },
  });

  const updateJoystickFromPoint = (clientX: number, clientY: number) => {
    const el = joyBaseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = Math.max(24, rect.width * 0.38);
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    setJoyKnob({ x: dx, y: dy });
    onTouchMove(dx / maxR, dy / maxR);
  };

  const resetJoystick = () => {
    joyTouchIdRef.current = null;
    joyMouseDownRef.current = false;
    setJoyKnob({ x: 0, y: 0 });
    onTouchMove(0, 0);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'KeyM') {
        setShowFullMap((v) => !v);
      }
      if (e.code === 'KeyP') {
        setShowPause((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const charCfg = CHARACTERS[characterId] || CHARACTERS.kael;
  const activeEq = hud.weapons[hud.activeSlot] || hud.weapons[2] || hud.weapons[0];
  const activeSpec = (activeEq && WEAPONS[activeEq.id]) || WEAPONS.m4a1;

  const formatClock = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  // Dynamic map projection helper based on current active mode & map scale
  const mapBound =
    hud.matchMode === 'gladiadores'
      ? 28
      : hud.matchMode === 'treinamento'
      ? 40
      : hud.mapId === 'inubia'
      ? 140
      : hud.mapId === 'laguna'
      ? LAGUNA_ISLAND_RADIUS
      : hud.mapId === 'bermuda2'
      ? BERMUDA2_ISLAND_RADIUS
      : ISLAND_RADIUS;
  const mapCoord = (v: number) => ((v + mapBound) / (mapBound * 2)) * 100;
  const mapRadius = (r: number) => (r / (mapBound * 2)) * 100;

  return (
    <div className="pointer-events-none fixed inset-0 z-20 overflow-hidden">
      {/* Damage / Gas Edge Vignettes (Always unscaled edge-to-edge) */}
      {hud.damageFlash > 0.05 && (
        <div
          className="fixed inset-0 border-[18px] border-red-600/60 pointer-events-none"
          style={{ opacity: hud.damageFlash }}
        />
      )}
      {hud.outsideGasFlash > 0 && (
        <div className="fixed inset-0 border-[14px] border-blue-500/45 pointer-events-none" />
      )}
      {hud.finisherPulse > 0.01 && (
        <div
          className="fixed inset-0 z-50 bg-white pointer-events-none"
          style={{ opacity: Math.min(0.95, Math.pow(hud.finisherPulse, 0.85) * 0.94) }}
        />
      )}

      {/* AWM 4x Optical Sniper Scope Overlay */}
      {hud.isSniperScope && (
        <div className="fixed inset-0 z-20 pointer-events-none flex items-center justify-center">
          {/* Outer blackout mask with smooth optical feather edge */}
          <div
            className="absolute inset-0 bg-black/92"
            style={{
              background:
                'radial-gradient(circle min(44vw, 44vh) at center, transparent 70%, rgba(0,0,0,0.58) 88%, rgba(0,0,0,0.96) 98%, rgba(0,0,0,0.98) 100%)',
            }}
          />

          {/* Subtle cool-amber optical glass ring & reticle */}
          <div
            className="relative flex items-center justify-center rounded-full border-2 border-zinc-700/90 shadow-[inset_0_0_95px_rgba(0,0,0,0.88),0_0_40px_rgba(0,0,0,0.9)]"
            style={{
              width: 'min(82vw, 82vh)',
              height: 'min(82vw, 82vh)',
              background:
                'radial-gradient(circle at center, rgba(251,191,36,0.025) 0%, rgba(14,165,233,0.02) 60%, rgba(0,0,0,0.62) 100%)',
            }}
          >
            {/* Outer heavy stadia bars */}
            <div className="absolute left-0 top-1/2 h-[3px] w-[26%] -translate-y-1/2 bg-zinc-950/95 shadow-[0_0_2px_rgba(255,255,255,0.2)]" />
            <div className="absolute right-0 top-1/2 h-[3px] w-[26%] -translate-y-1/2 bg-zinc-950/95 shadow-[0_0_2px_rgba(255,255,255,0.2)]" />
            <div className="absolute left-1/2 top-0 h-[26%] w-[3px] -translate-x-1/2 bg-zinc-950/95 shadow-[0_0_2px_rgba(255,255,255,0.2)]" />
            <div className="absolute bottom-0 left-1/2 h-[26%] w-[3px] -translate-x-1/2 bg-zinc-950/95 shadow-[0_0_2px_rgba(255,255,255,0.2)]" />

            {/* Fine precision hairlines */}
            <div className="absolute left-[18%] right-[18%] top-1/2 h-[1px] -translate-y-1/2 bg-zinc-100/80 shadow-[0_0_4px_rgba(0,0,0,0.95)]" />
            <div className="absolute bottom-[18%] left-1/2 top-[18%] w-[1px] -translate-x-1/2 bg-zinc-100/80 shadow-[0_0_4px_rgba(0,0,0,0.95)]" />

            {/* Horizontal mil-dot ticks */}
            {[-20, -14, -8, 8, 14, 20].map((pct) => (
              <div
                key={`h-${pct}`}
                className="absolute top-1/2 -translate-y-1/2 h-2.5 w-[1.5px] bg-amber-300/85 shadow-[0_0_4px_rgba(0,0,0,0.9)]"
                style={{ left: `calc(50% + ${pct}%)` }}
              />
            ))}

            {/* Vertical bullet-drop stadia ticks */}
            {[-14, -8, 6, 12, 18, 24].map((pct, i) => (
              <div
                key={`v-${pct}`}
                className="absolute left-1/2 -translate-x-1/2 h-[1.5px] bg-amber-300/85 shadow-[0_0_4px_rgba(0,0,0,0.9)]"
                style={{
                  top: `calc(50% + ${pct}%)`,
                  width: i >= 2 ? `${10 + i * 3}px` : '10px',
                }}
              />
            ))}

            {/* Inner crisp halo ring */}
            <div className="absolute h-10 w-10 rounded-full border border-amber-300/35" />

            {/* Glowing precision center dot */}
            <div className="h-1.5 w-1.5 rounded-full bg-red-500 shadow-[0_0_10px_2px_rgba(239,68,68,0.95)]" />

            {/* Compact lens telemetry inside rim */}
            <div className="absolute left-1/2 top-[11%] -translate-x-1/2 font-mono-num text-[10px] font-bold tracking-[0.22em] text-amber-300/80 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
              AWM · 4X
            </div>
            <div className="absolute bottom-[10%] left-1/2 -translate-x-1/2 font-mono-num text-[9px] font-semibold tracking-[0.2em] text-zinc-200/70 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
              {hud.isProne ? 'ESTÁVEL +++' : hud.isCrouching ? 'ESTÁVEL ++' : 'PRECISÃO'}
            </div>
            <div className="absolute left-[10%] top-[62%] font-mono-num text-[9px] text-amber-200/60">
              -2m
            </div>
            <div className="absolute right-[10%] top-[62%] font-mono-num text-[9px] text-amber-200/60">
              +2m
            </div>

            {/* Subtle optical glass glint arc */}
            <div className="absolute inset-3 rounded-full border border-white/10" />
          </div>

          {/* Dedicated AWM Scope ATIRAR & Sair da Mira Action Buttons */}
          {hud.phase === 'combat' && !hud.isDowned && (
            <div
              className={`pointer-events-auto fixed z-40 flex items-center gap-2.5 ${
                isMobile ? 'left-4 bottom-36' : 'right-8 bottom-36'
              }`}
            >
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onFire(true);
                }}
                onPointerUp={(e) => {
                  e.stopPropagation();
                  onFire(false);
                }}
                onPointerCancel={() => onFire(false)}
                onPointerLeave={() => onFire(false)}
                className="flex h-20 w-20 flex-col items-center justify-center rounded-full border-2 border-red-300 bg-gradient-to-br from-red-600 via-orange-500 to-amber-500 text-white shadow-[0_0_28px_rgba(239,68,68,0.8)] hover:brightness-110 active:scale-95 transition-transform cursor-pointer touch-none"
                title="Atirar com a AWM na mira"
              >
                <Target className="h-7 w-7 stroke-[2.5]" />
                <span className="mt-0.5 font-display text-[11px] font-black tracking-wider">
                  ATIRAR
                </span>
              </button>

              {!isMobile && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleAim();
                  }}
                  className="rounded-xl border border-zinc-600 bg-zinc-950/90 px-3 py-2 text-[11px] font-bold text-zinc-200 hover:border-amber-400 cursor-pointer"
                >
                  Fechar Mira
                </button>
              )}
            </div>
          )}
        </div>
      )}

      <div
        className="pointer-events-none fixed inset-0"
        style={{
          transform: `scale(${settings.hudScale ?? 1.1})`,
          transformOrigin: 'center',
        }}
      >

      {/* Floating Damage Numbers (Body White / Headshot CAPA Red) */}
      {floatingDamages.map((d) => (
        <div
          key={d.id}
          className="animate-damage-float fixed z-30 pointer-events-none font-display font-bold drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]"
          style={{ left: d.x, top: d.y }}
        >
          {d.isHeadshot ? (
            <div className="flex flex-col items-center leading-none">
              <span className="text-[11px] tracking-widest text-amber-300">CAPA!</span>
              <span className="text-2xl text-red-500 font-mono-num">-{d.amount}</span>
            </div>
          ) : (
            <span className="text-lg text-white font-mono-num">-{d.amount}</span>
          )}
        </div>
      ))}

      {/* Center Dynamic Crosshair & Hitmarker */}
      {hud.phase === 'combat' && !hud.isInVehicle && !hud.isSniperScope && !hud.isDowned && !hud.isVendingOpen && !hud.isExecutingFinisher && (
        <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none">
          <div
            className={`relative h-1.5 w-1.5 rounded-full shadow ${
              hud.isAiming ? 'bg-red-500 ring-2 ring-amber-400/70' : 'bg-white/90'
            }`}
          >
            {/* Top */}
            <div
              className={`absolute left-1/2 -translate-x-1/2 w-[2px] h-2.5 shadow ${
                hud.isAiming ? 'bg-amber-300' : 'bg-white'
              }`}
              style={{ bottom: `${hud.crosshairSpread}px` }}
            />
            {/* Bottom */}
            <div
              className={`absolute left-1/2 -translate-x-1/2 w-[2px] h-2.5 shadow ${
                hud.isAiming ? 'bg-amber-300' : 'bg-white'
              }`}
              style={{ top: `${hud.crosshairSpread}px` }}
            />
            {/* Left */}
            <div
              className={`absolute top-1/2 -translate-y-1/2 h-[2px] w-2.5 shadow ${
                hud.isAiming ? 'bg-amber-300' : 'bg-white'
              }`}
              style={{ right: `${hud.crosshairSpread}px` }}
            />
            {/* Right */}
            <div
              className={`absolute top-1/2 -translate-y-1/2 h-[2px] w-2.5 shadow ${
                hud.isAiming ? 'bg-amber-300' : 'bg-white'
              }`}
              style={{ left: `${hud.crosshairSpread}px` }}
            />
          </div>
        </div>
      )}

      {/* Fortnite / Free Fire Radial Sound Visualizer Around Crosshair (Passos & Tiros) */}
      {hud.phase === 'combat' &&
        !hud.isExecutingFinisher &&
        settings.soundVisualizer !== false &&
        hud.soundIndicators &&
        hud.soundIndicators.length > 0 && (
          <div
            className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none"
            style={{
              width: isMobile ? 204 : 244,
              height: isMobile ? 204 : 244,
            }}
          >
            <svg viewBox="0 0 240 240" className="w-full h-full overflow-visible">
              {/* Subtle guide ring around crosshair */}
              <circle
                cx="120"
                cy="120"
                r="78"
                fill="none"
                stroke="rgba(255,255,255,0.07)"
                strokeWidth="1"
              />
              {hud.soundIndicators.map((ind) => {
                const arcR = 78;
                const halfAngleDeg = 14 + ind.intensity * 13;
                const halfRad = (halfAngleDeg * Math.PI) / 180;
                const sx = 120 - arcR * Math.sin(halfRad);
                const sy = 120 - arcR * Math.cos(halfRad);
                const ex = 120 + arcR * Math.sin(halfRad);
                const ey = 120 - arcR * Math.cos(halfRad);

                const isFootstep = ind.type === 'footstep';
                const isExplosion = ind.type === 'explosion';
                const strokeColor = isFootstep
                  ? '#f8fafc'
                  : isExplosion
                  ? '#fb923c'
                  : ind.isAlly
                  ? '#34d399'
                  : '#ef4444';
                const glowColor = isFootstep
                  ? 'rgba(186,230,253,0.72)'
                  : isExplosion
                  ? 'rgba(251,146,60,0.85)'
                  : ind.isAlly
                  ? 'rgba(52,211,153,0.75)'
                  : 'rgba(239,68,68,0.85)';
                const opacity = Math.min(1, 0.28 + ind.intensity * 0.72);
                const strokeW = (isFootstep ? 3.2 : 4.2) + ind.intensity * 2.2;

                return (
                  <g
                    key={`${ind.type}_${ind.id}`}
                    transform={`rotate(${ind.angleDeg.toFixed(1)} 120 120)`}
                    style={{
                      opacity,
                      filter: `drop-shadow(0 0 6px ${glowColor})`,
                    }}
                  >
                    {/* Outer directional arc */}
                    <path
                      d={`M ${sx.toFixed(2)} ${sy.toFixed(2)} A ${arcR} ${arcR} 0 0 1 ${ex.toFixed(2)} ${ey.toFixed(2)}`}
                      fill="none"
                      stroke={strokeColor}
                      strokeWidth={strokeW}
                      strokeLinecap="round"
                    />
                    {/* Directional pointer tick on the arc */}
                    <path
                      d="M 116 39 L 120 33 L 124 39"
                      fill="none"
                      stroke={strokeColor}
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    {/* Upright icon positioned cleanly outside the arc */}
                    <g transform={`translate(120, 18) rotate(${(-ind.angleDeg).toFixed(1)})`}>
                      <circle
                        cx="0"
                        cy="0"
                        r="11.5"
                        fill="rgba(9,9,11,0.78)"
                        stroke={strokeColor}
                        strokeWidth="1.4"
                      />
                      {isFootstep ? (
                        <g fill={strokeColor}>
                          {/* Left bootprint */}
                          <ellipse cx="-3.3" cy="-2.2" rx="2.1" ry="3.3" transform="rotate(-10 -3.3 -2.2)" />
                          <ellipse cx="-2.9" cy="2.6" rx="1.6" ry="1.5" />
                          {/* Right bootprint (staggered) */}
                          <ellipse cx="3.3" cy="-0.4" rx="2.1" ry="3.3" transform="rotate(10 3.3 -0.4)" />
                          <ellipse cx="3.0" cy="4.3" rx="1.6" ry="1.5" />
                        </g>
                      ) : isExplosion ? (
                        <path
                          d="M0,-7 L1.9,-2.2 L7,-2.2 L2.8,1.1 L4.4,6.4 L0,3.2 L-4.4,6.4 L-2.8,1.1 L-7,-2.2 L-1.9,-2.2 Z"
                          fill={strokeColor}
                        />
                      ) : (
                        /* Gunshot: upright bullet + muzzle rays */
                        <g>
                          <path
                            d="M-2.2,5.5 L-2.2,-1.5 C-2.2,-4.4 0,-6.8 0,-6.8 C0,-6.8 2.2,-4.4 2.2,-1.5 L2.2,5.5 Z"
                            fill={strokeColor}
                          />
                          <line x1="-5.2" y1="-2.2" x2="-3.4" y2="-1.2" stroke="#fde047" strokeWidth="1.4" strokeLinecap="round" />
                          <line x1="5.2" y1="-2.2" x2="3.4" y2="-1.2" stroke="#fde047" strokeWidth="1.4" strokeLinecap="round" />
                          <line x1="-2.2" y1="3.4" x2="2.2" y2="3.4" stroke="#09090b" strokeWidth="1" />
                        </g>
                      )}
                    </g>
                  </g>
                );
              })}
            </svg>
          </div>
        )}

      {hud.hitMarker.active && (
        <div
          key={hud.hitMarker.key}
          className="animate-hitmarker fixed left-1/2 top-1/2 pointer-events-none"
        >
          <svg width="32" height="32" viewBox="0 0 32 32">
            <path
              d="M6 6 L12 12 M26 6 L20 12 M6 26 L12 20 M26 26 L20 20"
              stroke={hud.hitMarker.isKill || hud.hitMarker.isHeadshot ? '#ef4444' : '#ffffff'}
              strokeWidth={hud.hitMarker.isHeadshot ? '3' : '2.2'}
              strokeLinecap="round"
            />
          </svg>
        </div>
      )}

      {/* Animated Kill Streak / CAPA! Callout Banner */}
      {killBanner && (
        <div
          key={killBanner.id}
          className={`fixed left-1/2 z-40 pointer-events-none flex flex-col items-center ${
            isMobile ? 'top-14' : 'top-16'
          } ${killBanner.kind === 'kill' ? 'animate-kill-banner' : 'animate-capa-banner'}`}
        >
          {killBanner.kind === 'kill' ? (
            <div
              className={`relative flex items-center gap-2.5 rounded-2xl border-2 px-4 py-1.5 shadow-[0_8px_32px_rgba(0,0,0,0.75)] ${
                killBanner.streak >= 4
                  ? 'border-red-400 bg-gradient-to-r from-red-950/95 via-orange-900/95 to-red-950/95'
                  : killBanner.streak >= 2
                  ? 'border-amber-400 bg-gradient-to-r from-amber-950/95 via-red-950/95 to-amber-950/95'
                  : 'border-amber-400/90 bg-zinc-950/92'
              }`}
            >
              <div
                className={`flex items-center justify-center rounded-xl border ${
                  isMobile ? 'h-7 w-7' : 'h-9 w-9'
                } ${
                  killBanner.isHeadshot
                    ? 'border-red-400 bg-red-500/25 text-red-400'
                    : 'border-amber-400 bg-amber-500/25 text-amber-300'
                }`}
              >
                {killBanner.isHeadshot ? (
                  <Crosshair className={isMobile ? 'h-4 w-4' : 'h-5 w-5'} />
                ) : (
                  <Skull className={isMobile ? 'h-4 w-4' : 'h-5 w-5'} />
                )}
              </div>
              <div className="text-left leading-tight">
                <div className="flex items-center gap-1.5">
                  <span
                    className={`font-display font-black italic tracking-wider drop-shadow ${
                      isMobile ? 'text-base' : 'text-2xl'
                    } ${
                      killBanner.streak >= 4
                        ? 'text-red-400'
                        : killBanner.streak >= 2
                        ? 'text-amber-300'
                        : 'text-white'
                    }`}
                  >
                    {killBanner.title}
                  </span>
                  {killBanner.streak >= 2 && (
                    <span className="rounded-md bg-amber-400 px-1.5 py-0.5 font-mono-num text-[10px] font-black text-zinc-950">
                      {killBanner.streak}x
                    </span>
                  )}
                </div>
                {killBanner.subtitle && (
                  <div
                    className={`font-semibold tracking-wide ${
                      isMobile ? 'text-[9px]' : 'text-[11px]'
                    } ${killBanner.isHeadshot ? 'text-red-300' : 'text-zinc-300'}`}
                  >
                    {killBanner.subtitle}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 rounded-xl border border-red-400/90 bg-red-950/90 px-3.5 py-1 shadow-[0_6px_24px_rgba(239,68,68,0.45)]">
              <Crosshair className={`${isMobile ? 'h-3.5 w-3.5' : 'h-4 w-4'} text-amber-300`} />
              <span
                className={`font-display font-black italic tracking-widest text-amber-300 ${
                  isMobile ? 'text-sm' : 'text-lg'
                }`}
              >
                {killBanner.title}
              </span>
              {killBanner.subtitle && (
                <span className="text-[10px] font-bold text-red-200">{killBanner.subtitle}</span>
              )}
            </div>
          )}
        </div>
      )}

      {/* Top-Left: Minimap Radar + Zone Info + Squad Member HP List (FF Style) */}
      <div className={`fixed flex flex-col items-start ${isMobile ? 'left-1.5 top-1.5 gap-1 z-30' : 'left-3 top-3 gap-2'}`}>
        <div className={`flex items-start ${isMobile ? 'gap-1.5' : 'gap-2.5'}`}>
          <button
            onClick={() => setShowFullMap((v) => !v)}
            className={`pointer-events-auto relative rounded-lg border-zinc-700 bg-zinc-950/85 overflow-hidden shadow-lg cursor-pointer ${
              isMobile ? 'h-16 w-16 border' : 'h-32 w-32 md:h-36 md:w-36 border-2 rounded-xl'
            }`}
            title="Abrir Mapa Completo [M]"
          >
            <svg viewBox="0 0 100 100" className="h-full w-full">
              {hud.matchMode === 'gladiadores' ? (
                <>
                  <rect width="100" height="100" fill="#18181b" />
                  <rect x="6" y="6" width="88" height="88" fill="#27272a" stroke="#f59e0b" strokeWidth="1.5" />
                  <line x1="50" y1="6" x2="50" y2="94" stroke="#52525b" strokeWidth="1" strokeDasharray="3 3" />
                </>
              ) : hud.matchMode === 'treinamento' ? (
                <>
                  <rect width="100" height="100" fill="#0c4a6e" />
                  <rect x="6" y="6" width="88" height="88" fill="#3f6212" stroke="#94a3b8" strokeWidth="1.2" />
                  <line x1="6" y1="50" x2="94" y2="50" stroke="#facc15" strokeWidth="1.2" strokeDasharray="3 3" />
                </>
              ) : hud.mapId === 'inubia' ? (
                <>
                  {/* Countryside Terra Roxa & Urban Grid */}
                  <rect width="100" height="100" fill="#4d7c0f" />
                  <rect
                    x={mapCoord(-112)}
                    y={mapCoord(-112)}
                    width={mapRadius(224)}
                    height={mapRadius(224)}
                    fill="#657b52"
                    stroke="#94a3b8"
                    strokeWidth="0.7"
                  />
                  {[0, 46, -46].map((sx) => (
                    <line
                      key={`mx_${sx}`}
                      x1={mapCoord(sx)}
                      y1={mapCoord(-112)}
                      x2={mapCoord(sx)}
                      y2={mapCoord(112)}
                      stroke="#334155"
                      strokeWidth="2.1"
                    />
                  ))}
                  {[-56, -18, 26, 68].map((sz) => (
                    <line
                      key={`mz_${sz}`}
                      x1={mapCoord(-112)}
                      y1={mapCoord(sz)}
                      x2={mapCoord(112)}
                      y2={mapCoord(sz)}
                      stroke="#334155"
                      strokeWidth="2.1"
                    />
                  ))}
                </>
              ) : hud.mapId === 'laguna' ? (
                <>
                  {/* Lagoa Paraíso: Tropical Ocean, Ring Island, Central Lagoon & Temple Islet */}
                  <rect width="100" height="100" fill="#0369a1" />
                  <circle cx="50" cy="50" r="45" fill="#4d7c0f" stroke="#e2d1a0" strokeWidth="2" />
                  <circle cx="50" cy="50" r="20" fill="#06b6d4" stroke="#67e8f9" strokeWidth="1" />
                  <circle cx="50" cy="50" r="6" fill="#d6c08d" stroke="#f59e0b" strokeWidth="0.9" />
                  {LAGUNA_POIS.map((p) => (
                    <circle
                      key={p.name}
                      cx={mapCoord(p.x)}
                      cy={mapCoord(p.z)}
                      r="1.3"
                      fill="#fef08a"
                    />
                  ))}
                </>
              ) : hud.mapId === 'bermuda2' ? (
                <>
                  {/* Bermuda #2 Ocean & 3D Island Silhouette */}
                  <rect width="100" height="100" fill="#0c4a6e" />
                  <circle cx="50" cy="50" r="44" fill="#4d7c0f" stroke="#d6c08d" strokeWidth="2" />
                  {BERMUDA2_POIS.map((p) => (
                    <line
                      key={p.name}
                      x1={mapCoord(-49)}
                      y1={mapCoord(103)}
                      x2={mapCoord(p.x)}
                      y2={mapCoord(p.z)}
                      stroke="#52525b"
                      strokeWidth="1.2"
                    />
                  ))}
                </>
              ) : (
                <>
                  {/* Ocean */}
                  <rect width="100" height="100" fill="#0c4a6e" />
                  {/* Island */}
                  <circle cx="50" cy="50" r="46" fill="#3f6212" stroke="#d6c08d" strokeWidth="2" />

                  {/* Roads */}
                  {POIS.map((p) => (
                    <line
                      key={p.name}
                      x1={mapCoord(0)}
                      y1={mapCoord(-80)}
                      x2={mapCoord(p.x)}
                      y2={mapCoord(p.z)}
                      stroke="#52525b"
                      strokeWidth="1.2"
                    />
                  ))}
                </>
              )}

              {/* Current Safe Zone (Blue) */}
              {hud.matchMode !== 'treinamento' && (
                <>
                  <circle
                    cx={mapCoord(hud.safeZone.currentX)}
                    cy={mapCoord(hud.safeZone.currentZ)}
                    r={mapRadius(hud.safeZone.currentRadius)}
                    fill="none"
                    stroke="#3b82f6"
                    strokeWidth="1.4"
                  />

                  {/* Next Safe Zone (White) */}
                  <circle
                    cx={mapCoord(hud.safeZone.targetX)}
                    cy={mapCoord(hud.safeZone.targetZ)}
                    r={mapRadius(hud.safeZone.targetRadius)}
                    fill="none"
                    stroke="#ffffff"
                    strokeWidth="1"
                    strokeDasharray="2 2"
                  />
                </>
              )}

              {/* Blips (gunfire, airdrop, vehicles, allies, lojinhas) */}
              {hud.minimapBlips.map((b, i) => (
                <circle
                  key={`${b.type}_${i}`}
                  cx={mapCoord(b.x)}
                  cy={mapCoord(b.z)}
                  r={
                    b.type === 'airdrop'
                      ? 2.6
                      : b.type === 'ally'
                      ? 2.5
                      : b.type === 'vending'
                      ? 2.4
                      : b.type === 'vehicle'
                      ? 1.8
                      : 2.1
                  }
                  fill={
                    b.type === 'bot_fire'
                      ? '#ef4444'
                      : b.type === 'ally'
                      ? '#22c55e'
                      : b.type === 'airdrop'
                      ? '#facc15'
                      : b.type === 'vending'
                      ? '#e879f9'
                      : '#38bdf8'
                  }
                />
              ))}

              {/* Player Arrow */}
              <g
                transform={`translate(${mapCoord(hud.playerX)}, ${mapCoord(hud.playerZ)}) rotate(${
                  (-hud.playerYaw * 180) / Math.PI + 180
                })`}
              >
                <polygon points="0,-4 3,3 0,1.5 -3,3" fill="#f59e0b" stroke="#000" strokeWidth="0.6" />
              </g>
            </svg>
            <div className="absolute bottom-0.5 right-0.5 rounded bg-black/70 px-1 text-[8px] font-mono-num text-zinc-300">
              M
            </div>
          </button>

          {/* Zone & Sound / Pause Controls */}
          <div className={isMobile ? 'space-y-1' : 'space-y-1.5'}>
            <div
              className={`rounded-lg border border-zinc-800 bg-zinc-950/88 ${
                isMobile ? 'px-1.5 py-0.5 text-[10px]' : 'px-2.5 py-1.5 text-xs'
              }`}
            >
              <div className="flex items-center gap-1.5 font-mono-num">
                <span
                  className={
                    hud.matchMode === 'treinamento'
                      ? 'text-sky-400 font-bold'
                      : hud.safeZone.outsideZone
                      ? 'text-red-400 font-bold'
                      : 'text-sky-400 font-semibold'
                  }
                >
                  {hud.matchMode === 'treinamento'
                    ? 'TREINO'
                    : hud.matchMode === 'gladiadores'
                    ? 'ARENA'
                    : hud.safeZone.isShrinking
                    ? 'FECHANDO'
                    : `Z${hud.safeZone.phase}`}
                </span>
                <span className="text-white font-bold">
                  {hud.matchMode === 'treinamento'
                    ? 'LIVRE'
                    : formatClock(hud.safeZone.timeRemaining)}
                </span>
              </div>
              {hud.safeZone.outsideZone && hud.phase === 'combat' && hud.matchMode !== 'treinamento' && (
                <div className={`${isMobile ? 'text-[8px]' : 'text-[10px]'} font-bold text-red-400 mt-0.5`}>
                  FORA DA ZONA!
                </div>
              )}
            </div>

            <div className={`pointer-events-auto flex items-center ${isMobile ? 'gap-1' : 'gap-1.5'}`}>
              <button
                {...tapBind(() => setShowPause((v) => !v))}
                className={`flex items-center justify-center rounded-md border border-zinc-800 bg-zinc-950/80 text-zinc-200 hover:border-zinc-600 cursor-pointer ${
                  isMobile ? 'h-7 w-7' : 'h-8 w-8 rounded-lg'
                }`}
                title="Pausar [P]"
              >
                <Pause className={isMobile ? 'h-3.5 w-3.5' : 'h-3.5 w-3.5'} />
              </button>
              <button
                {...tapBind(() => setShowFullMap((v) => !v))}
                className={`flex items-center justify-center rounded-md border border-zinc-800 bg-zinc-950/80 text-zinc-200 hover:border-zinc-600 cursor-pointer ${
                  isMobile ? 'h-7 w-7' : 'h-8 w-8 rounded-lg'
                }`}
                title="Mapa [M]"
              >
                <MapIcon className={isMobile ? 'h-3.5 w-3.5' : 'h-3.5 w-3.5'} />
              </button>
              <button
                {...tapBind(() => onUpdateSettings({ soundEnabled: !settings.soundEnabled }))}
                className={`flex items-center justify-center rounded-md border border-zinc-800 bg-zinc-950/80 text-zinc-200 hover:border-zinc-600 cursor-pointer ${
                  isMobile ? 'h-7 w-7' : 'h-8 w-8 rounded-lg'
                }`}
              >
                {settings.soundEnabled ? (
                  <Volume2 className="h-3.5 w-3.5" />
                ) : (
                  <VolumeX className="h-3.5 w-3.5 text-red-400" />
                )}
              </button>
              {!isMobile && (
                <button
                  onClick={onToggleFullscreen}
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950/88 text-amber-400 hover:border-amber-500 cursor-pointer"
                  title="Tela Cheia (bloqueia Ctrl+W)"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                {...tapBind(onToggleStreetView)}
                className={`flex items-center gap-0.5 rounded-md border font-bold cursor-pointer ${
                  isMobile ? 'h-7 px-1.5 text-[9px]' : 'h-8 px-2 text-[10px] rounded-lg'
                } ${
                  hud.isStreetView
                    ? 'border-sky-400 bg-sky-500/25 text-sky-300'
                    : 'border-zinc-800 bg-zinc-950/80 text-zinc-300 hover:border-sky-500'
                }`}
                title="Alternar Vista da Rua / Street View 1ª Pessoa [V]"
              >
                <Eye className="h-3.5 w-3.5" />
                {!isMobile && <span>[V]</span>}
              </button>
              {onOpenEmotes && (
                <button
                  {...tapBind(onOpenEmotes)}
                  className={`flex items-center gap-0.5 rounded-md border border-zinc-800 bg-zinc-950/80 font-bold text-amber-300 hover:border-amber-500 cursor-pointer ${
                    isMobile ? 'h-7 px-1.5 text-[9px]' : 'h-8 px-2 text-[10px] rounded-lg'
                  }`}
                  title="Emotes [T]"
                >
                  <Smile className="h-3.5 w-3.5" />
                  {!isMobile && <span>[T]</span>}
                </button>
              )}
            </div>
            {hud.isStreetView && (
              <div className="rounded border border-sky-500/40 bg-sky-950/80 px-1.5 py-0.5 text-[8px] font-bold text-sky-300">
                1ª PESSOA
              </div>
            )}
          </div>
        </div>

        {/* Real-time WebRTC Team Voice Chat Controls */}
        {voiceState?.enabled && (
          <div className={`pointer-events-auto flex flex-col gap-1 ${isMobile ? 'w-32' : 'w-44'}`}>
            <div className="flex items-center gap-1">
              <button
                {...tapBind(onToggleVoiceMic)}
                className={`flex flex-1 items-center justify-center gap-1 rounded-lg border px-1.5 py-1 text-[9px] font-black transition-all cursor-pointer active:scale-95 ${
                  voiceState.micMuted
                    ? 'border-zinc-700/80 bg-zinc-950/88 text-zinc-400 hover:border-zinc-500'
                    : voiceState.isSpeaking
                    ? 'border-emerald-400 bg-emerald-500/25 text-emerald-200 shadow-[0_0_12px_rgba(52,211,153,0.5)]'
                    : 'border-emerald-500/70 bg-emerald-950/80 text-emerald-300'
                }`}
                title="Microfone da equipe [V]"
              >
                {voiceState.micMuted ? <MicOff className="h-3 w-3" /> : <Mic className="h-3 w-3" />}
                <span>{voiceState.micMuted ? 'MIC' : voiceState.isSpeaking ? 'FALANDO' : 'ON'}</span>
                {!isMobile && <span className="opacity-70">[V]</span>}
              </button>
              <button
                {...tapBind(onToggleVoiceSpeaker)}
                className={`flex items-center justify-center gap-1 rounded-lg border px-1.5 py-1 text-[9px] font-bold transition-all cursor-pointer active:scale-95 ${
                  voiceState.speakerMuted
                    ? 'border-red-500/70 bg-red-950/75 text-red-300'
                    : 'border-sky-500/60 bg-zinc-950/88 text-sky-300 hover:border-sky-400'
                }`}
                title={voiceState.speakerMuted ? 'Ativar áudio da equipe' : 'Silenciar equipe'}
              >
                {voiceState.speakerMuted ? (
                  <VolumeX className="h-3 w-3" />
                ) : (
                  <Volume2 className="h-3 w-3" />
                )}
                {voiceState.peers.length > 0 && (
                  <span className="font-mono-num text-[8px]">{voiceState.peers.length}</span>
                )}
              </button>
            </div>
            {voiceState.error && (
              <div className="rounded border border-red-500/60 bg-red-950/90 px-1.5 py-0.5 text-[8px] font-bold text-red-200 leading-tight">
                {voiceState.error}
              </div>
            )}
          </div>
        )}

        {/* FF-Style Squad Member HP List below Minimap (Duo / Squad) */}
        {hud.squadMembers.length > 0 && (
          <div className={`space-y-0.5 ${isMobile ? 'w-28' : 'w-40'}`}>
            {hud.squadMembers.map((m, idx) => {
              const peerVoice = !m.isLocal
                ? voiceState?.peers.find((p) => p.uid === m.id || p.name === m.name)
                : null;
              const isTalking = m.isLocal
                ? Boolean(voiceState?.enabled && !voiceState.micMuted && voiceState.isSpeaking)
                : Boolean(peerVoice?.speaking);
              return (
                <div
                  key={m.id}
                  className={`rounded border px-1.5 py-0.5 transition-colors ${
                    isTalking
                      ? 'border-emerald-400/90 bg-emerald-950/85'
                      : m.alive
                      ? 'border-zinc-700/70 bg-zinc-950/88'
                      : 'border-red-900/50 bg-zinc-950/75 opacity-60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 text-[9px] leading-tight">
                    <span
                      className={`flex min-w-0 items-center gap-1 font-bold ${
                        m.isLocal ? 'text-amber-300' : 'text-emerald-300'
                      }`}
                    >
                      {isTalking && (
                        <Mic className="h-2.5 w-2.5 shrink-0 text-emerald-300 animate-pulse" />
                      )}
                      <span className="truncate">
                        {idx + 1}. {m.name}
                      </span>
                    </span>
                    <span className="font-mono-num text-[8px] text-zinc-400">
                      {m.alive ? `${m.hp}` : 'KO'}
                    </span>
                  </div>
                  <div className="mt-0.5 h-1 w-full overflow-hidden rounded-full bg-zinc-800">
                    <div
                      className={`h-full transition-all ${
                        !m.alive ? 'bg-red-600' : m.isLocal ? 'bg-zinc-100' : 'bg-emerald-400'
                      }`}
                      style={{ width: `${m.alive ? Math.max(4, (m.hp / m.maxHp) * 100) : 0}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Top-Right: Alive, Kills, Damage, (Mobile Weapons), & Kill Feed */}
      <div className={`fixed flex flex-col items-end ${isMobile ? 'right-1.5 top-1.5 gap-1 z-30' : 'right-3 top-3 gap-2'}`}>
        <div
          className={`flex items-center rounded-lg border border-zinc-800 bg-zinc-950/82 ${
            isMobile ? 'gap-1.5 px-1.5 py-0.5' : 'gap-3 px-3.5 py-2 rounded-xl'
          }`}
        >
          <div className="text-center">
            <div className={`${isMobile ? 'text-[7px]' : 'text-[10px]'} text-zinc-400 font-semibold`}>VIVOS</div>
            <div className={`font-mono-num font-bold text-white leading-none ${isMobile ? 'text-[11px]' : 'text-lg'}`}>
              {hud.aliveCount}
            </div>
          </div>
          <div className={`${isMobile ? 'h-3.5' : 'h-6'} w-[1px] bg-zinc-800`} />
          <div className="text-center">
            <div className={`${isMobile ? 'text-[7px]' : 'text-[10px]'} text-zinc-400 font-semibold`}>ABATES</div>
            <div className={`font-mono-num font-bold text-amber-400 leading-none ${isMobile ? 'text-[11px]' : 'text-lg'}`}>
              {hud.kills}
            </div>
          </div>
          <div className={`${isMobile ? 'h-3.5' : 'h-6'} w-[1px] bg-zinc-800`} />
          <div className="text-center">
            <div className={`${isMobile ? 'text-[7px]' : 'text-[10px]'} text-zinc-400 font-semibold`}>DANO</div>
            <div className={`font-mono-num font-bold text-zinc-200 leading-none ${isMobile ? 'text-[11px]' : 'text-lg'}`}>
              {hud.damageDealt}
            </div>
          </div>
          {!isMobile && (
            <>
              <div className="h-6 w-[1px] bg-zinc-800" />
              <div className="text-center">
                <div className="text-[10px] text-zinc-400 font-semibold">OURO</div>
                <div className="font-mono-num text-lg font-bold text-yellow-400 leading-none">{hud.gold}</div>
              </div>
              {hud.matchMode !== 'gladiadores' && hud.matchMode !== 'treinamento' && (
                <>
                  <div className="h-6 w-[1px] bg-zinc-800" />
                  <div className="text-center">
                    <div className="text-[10px] text-zinc-400 font-semibold">CHANCES</div>
                    <div
                      className={`font-mono-num text-lg font-bold leading-none ${
                        hud.chancesLeft > 1 ? 'text-cyan-300' : 'text-amber-300'
                      }`}
                    >
                      {hud.chancesLeft}/{hud.maxChances}
                    </div>
                  </div>
                </>
              )}
            </>
          )}
        </div>

        {/* BR Gold / Chances / Novo Futuro Compact Strip */}
        {(hud.matchMode !== 'gladiadores' && hud.matchMode !== 'treinamento') && (isMobile || hud.novoFuturoCount > 0) && (
          <div className="flex items-center gap-1.5">
            {isMobile && (
              <div className="rounded-md border border-yellow-500/40 bg-zinc-950/85 px-1.5 py-0.5 text-[9px] font-mono-num font-bold text-yellow-300">
                {hud.gold} Ouro · {hud.chancesLeft}/{hud.maxChances} Chances
              </div>
            )}
            {hud.novoFuturoCount > 0 && (
              <div className="flex items-center gap-1 rounded-md border border-fuchsia-400/70 bg-fuchsia-950/85 px-2 py-0.5 text-[10px] font-bold text-fuchsia-200 shadow">
                <Sparkles className="h-3 w-3 text-fuchsia-300" />
                <span>Novo Futuro x{hud.novoFuturoCount}</span>
              </div>
            )}
          </div>
        )}

        {/* FF-Style Top-Right Active Weapon Card + Slot Switcher */}
        {isMobile && hud.phase === 'combat' && (
          <div className="pointer-events-auto flex flex-col items-end gap-1">
            <button
              {...tapBind(() => onReload?.())}
              className="w-36 rounded-lg border border-amber-500/75 bg-zinc-950/88 px-2 py-1 text-left shadow-lg cursor-pointer active:scale-95"
              title="Toque para recarregar"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-display text-[11px] font-bold text-white truncate">
                  {activeSpec.name}
                </span>
                <RotateCw
                  className={`h-3.5 w-3.5 shrink-0 ${
                    hud.isReloading ? 'animate-spin text-amber-400' : 'text-zinc-300'
                  }`}
                />
              </div>
              <div className="flex items-center justify-between font-mono-num text-xs font-black text-amber-400 leading-tight">
                <span>
                  {activeSpec.magSize > 0
                    ? `${activeEq.ammoInMag}/${activeEq.reserveAmmo}`
                    : 'CORPO'}
                </span>
                <span className="text-[9px] text-zinc-400">{activeSpec.category}</span>
              </div>
            </button>

            <div className="flex items-center gap-1">
              {([0, 1, 2] as const).map((slotIdx) => {
                const wEq = hud.weapons[slotIdx];
                const isSelected = hud.activeSlot === slotIdx;
                const spec = wEq ? WEAPONS[wEq.id] : null;
                return (
                  <button
                    key={slotIdx}
                    {...tapBind(() => {
                      if (wEq) onSwitchSlot(slotIdx);
                    })}
                    disabled={!wEq}
                    className={`rounded-md border px-2 py-1 text-[10px] font-bold transition-all cursor-pointer ${
                      isSelected
                        ? 'border-amber-400 bg-amber-500 text-zinc-950'
                        : wEq
                        ? 'border-zinc-700 bg-zinc-950/88 text-zinc-200'
                        : 'border-zinc-900 bg-zinc-950/45 text-zinc-600 opacity-50 cursor-default'
                    }`}
                  >
                    {spec ? spec.name.split(' ')[0] : `${slotIdx + 1}`}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Kill Feed */}
        <div className={`space-y-0.5 flex flex-col items-end ${isMobile ? 'max-w-[180px]' : 'max-w-xs'}`}>
          {(isMobile ? hud.killFeed.slice(0, 2) : hud.killFeed).map((k) => (
            <div
              key={k.id}
              className={`flex items-center gap-1 rounded-md border font-medium ${
                isMobile ? 'px-1.5 py-0.5 text-[9px]' : 'px-2.5 py-1 text-[11px]'
              } ${
                k.isPlayerKiller
                  ? 'border-amber-500/60 bg-amber-950/85 text-amber-200'
                  : 'border-zinc-800 bg-zinc-950/85 text-zinc-300'
              }`}
            >
              <span className="truncate max-w-[65px] font-semibold">{k.killer}</span>
              <span className="text-zinc-500">[{k.weapon}]</span>
              {k.isHeadshot && <Skull className="h-2.5 w-2.5 text-red-400 shrink-0" />}
              <span className="truncate max-w-[65px] text-red-300">{k.victim}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Top-Center: Gladiadores Scoreboard & Modo Treinamento Controls */}
      <div
        className={`fixed left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5 z-30 ${
          isMobile ? 'top-2' : 'top-3'
        }`}
      >
        {hud.matchMode === 'gladiadores' && hud.gladiatorsRound && (
          <div className="flex flex-col items-center gap-1">
            {hud.gladiatorsRound.arenaName && (
              <div className="rounded-full border border-amber-400/50 bg-zinc-950/90 px-2.5 py-0.5 text-[10px] font-bold tracking-wide text-amber-300 uppercase">
                Arena: {hud.gladiatorsRound.arenaName}
              </div>
            )}
            <div className="flex items-center gap-2 rounded-xl border border-amber-500/70 bg-zinc-950/92 px-3 py-1 shadow-xl">
              <Swords className="h-4 w-4 text-amber-400" />
              <span className="font-display text-xs sm:text-sm font-black text-emerald-400">
                VOCÊ {hud.gladiatorsRound.playerWins}
              </span>
              <span className="text-zinc-500 font-bold">×</span>
              <span className="font-display text-xs sm:text-sm font-black text-red-400">
                {hud.gladiatorsRound.enemyWins} ADV
              </span>
              <span className="text-zinc-600">·</span>
              <span className="font-mono-num text-[11px] font-bold text-amber-300">
                R{hud.gladiatorsRound.round}/{hud.gladiatorsRound.maxRounds}
              </span>
            </div>
            {hud.gladiatorsRound.roundBanner && (
              <div className="rounded-lg border border-amber-400/60 bg-zinc-950/92 px-3.5 py-1 font-display text-xs sm:text-sm font-black tracking-wider text-amber-300 shadow-lg">
                {hud.gladiatorsRound.roundBanner}
                {hud.gladiatorsRound.roundCountdown > 0 && (
                  <span className="ml-2 font-mono-num text-white">
                    ({hud.gladiatorsRound.roundCountdown}s)
                  </span>
                )}
              </div>
            )}
          </div>
        )}

        {hud.matchMode === 'treinamento' && (
          <div className="pointer-events-auto flex flex-col items-center gap-1 max-w-[95vw]">
            {/* Row 1: Weapons + Exit */}
            <div className="flex flex-wrap items-center justify-center gap-1 rounded-xl border border-sky-500/50 bg-zinc-950/92 px-2.5 py-1 shadow-xl">
              <span className="font-display text-[10px] font-black text-sky-300 mr-1">TREINO:</span>
              {TRAINING_WEAPONS.map((wid) => {
                const active = activeEq.id === wid;
                return (
                  <button
                    key={wid}
                    {...tapBind(() => onSelectTrainingWeapon?.(wid))}
                    className={`rounded px-1.5 py-0.5 text-[10px] font-bold transition-colors cursor-pointer ${
                      active
                        ? 'bg-amber-500 text-zinc-950'
                        : 'bg-zinc-800 text-zinc-200 hover:bg-zinc-700'
                    }`}
                  >
                    {WEAPONS[wid].name.split(' ')[0]}
                  </button>
                );
              })}
              <button
                {...tapBind(onQuitToLobby)}
                className="ml-1 inline-flex items-center gap-1 rounded bg-red-600/85 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-red-500 cursor-pointer"
                title="Encerrar Treino"
              >
                <LogOut className="h-2.5 w-2.5" />
                Sair
              </button>
            </div>

            {/* Row 2: Park Actions + Live DPS Telemetry */}
            <div className="flex flex-wrap items-center justify-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-950/90 px-2.5 py-1 text-[10px] shadow-lg">
              {onSpawnTrainingWave && (
                <>
                  <button
                    {...tapBind(() => onSpawnTrainingWave(false))}
                    className="rounded bg-sky-500/20 border border-sky-400/40 px-2 py-0.5 font-bold text-sky-200 hover:bg-sky-500/35 cursor-pointer"
                  >
                    + Bots
                  </button>
                  <button
                    {...tapBind(() => onSpawnTrainingWave(true))}
                    className="rounded bg-purple-500/20 border border-purple-400/40 px-2 py-0.5 font-bold text-purple-200 hover:bg-purple-500/35 cursor-pointer"
                  >
                    + Bots Blindados
                  </button>
                </>
              )}
              {onRefillTrainingLoadout && (
                <button
                  {...tapBind(onRefillTrainingLoadout)}
                  className="rounded bg-emerald-500/20 border border-emerald-400/40 px-2 py-0.5 font-bold text-emerald-200 hover:bg-emerald-500/35 cursor-pointer"
                >
                  Kit / Gel / Nv.3
                </button>
              )}
              {onSpawnTrainingStuntMoto && (
                <button
                  {...tapBind(onSpawnTrainingStuntMoto)}
                  className="rounded bg-amber-500/20 border border-amber-400/40 px-2 py-0.5 font-bold text-amber-200 hover:bg-amber-500/35 cursor-pointer"
                >
                  Moto Grau
                </button>
              )}
              {onResetTrainingStats && (
                <button
                  {...tapBind(onResetTrainingStats)}
                  className="rounded bg-zinc-800 border border-zinc-700 px-2 py-0.5 font-bold text-zinc-300 hover:text-white cursor-pointer"
                >
                  Zerar Stats
                </button>
              )}

              {hud.trainingStats && (
                <div className="flex items-center gap-2 border-l border-zinc-800 pl-2 font-mono-num text-[10px]">
                  <span className="text-sky-300 font-bold">{hud.trainingStats.rangeZone}</span>
                  <span className="text-zinc-500">·</span>
                  <span className="text-zinc-300">
                    DMG <strong className="text-white">{hud.trainingStats.lastDamage}</strong>
                  </span>
                  <span className="text-zinc-300">
                    DPS <strong className="text-amber-300">{hud.trainingStats.dps}</strong>
                  </span>
                  <span className="text-zinc-300">
                    Acertos <strong className="text-emerald-300">{hud.trainingStats.totalHits}</strong>
                  </span>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Plane / Skydiving / Pointer Lock Prompts */}
      <div
        className={`fixed left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5 z-30 ${
          isMobile ? 'top-16' : 'top-20'
        }`}
      >
        {hud.phase === 'plane' && (
          <div className="flex flex-col items-center gap-2">
            {hud.planeCountdown > 0 ? (
              <div
                className={`pointer-events-auto flex flex-col gap-1.5 rounded-xl border border-sky-400/80 bg-zinc-950/92 shadow-xl ${
                  isMobile ? 'px-3 py-1.5' : 'px-5 py-3'
                }`}
              >
                <div className={`flex items-center ${isMobile ? 'gap-2' : 'gap-3'}`}>
                  <Bus className={`${isMobile ? 'h-4 w-4' : 'h-5 w-5'} text-amber-400`} />
                  <div className="flex flex-col text-left">
                    <div className="flex items-center gap-2">
                      <span
                        className={`${
                          isMobile ? 'text-[10px]' : 'text-xs md:text-sm'
                        } font-bold text-white whitespace-nowrap`}
                      >
                        {`DENTRO DO BATTLE BUS · ${
                          hud.mapId === 'inubia'
                            ? 'Inúbia Paulista 3D'
                            : hud.mapId === 'laguna'
                            ? 'Lagoa Paraíso (Pranchas)'
                            : hud.mapId === 'bermuda2'
                            ? 'Bermuda #2'
                            : 'Ilha Bermudas'
                        }`}
                      </span>
                      {hud.busMusicPlaying && (
                        <span className="hidden sm:inline-flex items-center gap-1 rounded-md border border-sky-400/50 bg-sky-500/20 px-1.5 py-0.5 text-[9px] font-bold text-sky-300">
                          <Volume2 className="h-2.5 w-2.5" />
                          Battle Bus
                        </span>
                      )}
                    </div>
                    <span className="text-[10px] text-amber-300/90 font-medium">
                      {isMobile
                        ? 'Ande pelo Battle Bus, buzine e abra o Bolo!'
                        : 'ANDAR LIVRE (WASD / ESPAÇO) · Buzinar [B] · Bolo [F]'}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 rounded-lg border border-amber-500/50 bg-amber-500/15 px-3 py-1">
                    <span className="font-mono-num text-base sm:text-lg font-black text-amber-400">
                      {hud.planeCountdown}s
                    </span>
                  </div>

                  {onHonkBus && (
                    <button
                      {...tapBind(onHonkBus)}
                      className={`flex items-center gap-1 rounded border border-amber-400/70 bg-amber-500/20 hover:bg-amber-500/35 font-bold text-amber-300 cursor-pointer active:scale-95 ${
                        isMobile ? 'px-1.5 py-0.5 text-[8px]' : 'px-2 py-1 text-[10px]'
                      }`}
                      title="Buzinar Battle Bus [B]"
                    >
                      <Megaphone className="h-3 w-3" />
                      <span>{isMobile ? 'Buzina' : 'Buzina [B]'}</span>
                    </button>
                  )}

                  {onTogglePlaneCamera && (
                    <button
                      onClick={onTogglePlaneCamera}
                      className={`rounded border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 font-semibold text-zinc-300 cursor-pointer ${
                        isMobile ? 'px-1.5 py-0.5 text-[8px]' : 'px-2 py-1 text-[10px]'
                      }`}
                      title="Alternar Câmera Interior / Exterior [V]"
                    >
                      Câm [V]
                    </button>
                  )}
                </div>

                <div className="h-1 w-full overflow-hidden rounded-full bg-zinc-800">
                  <div
                    className="h-full bg-gradient-to-r from-sky-400 via-amber-400 to-yellow-300 transition-all duration-300"
                    style={{ width: `${Math.min(100, Math.max(0, ((25 - hud.planeCountdown) / 25) * 100))}%` }}
                  />
                </div>
              </div>
            ) : (
              <div
                className={`pointer-events-auto flex items-center gap-2 rounded-xl border border-sky-400/80 bg-zinc-950/88 shadow-xl ${
                  isMobile ? 'px-2 py-1' : 'px-4 py-2'
                }`}
              >
                <Bus className={`${isMobile ? 'h-3.5 w-3.5' : 'h-4 w-4'} text-amber-400`} />
                <span className={`${isMobile ? 'text-[9px]' : 'text-xs'} font-bold text-white whitespace-nowrap`}>
                  {isMobile ? 'Battle Bus · Escolha onde pular!' : 'Battle Bus em voo · Escolha onde pular!'}
                </span>
                {hud.busMusicPlaying && !isMobile && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-sky-400/40 bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-bold text-sky-300">
                    <Volume2 className="h-3 w-3" />
                    Battle Bus
                  </span>
                )}
                {onHonkBus && (
                  <button
                    {...tapBind(onHonkBus)}
                    className={`flex items-center gap-1 rounded border border-amber-400/70 bg-amber-500/20 hover:bg-amber-500/35 font-bold text-amber-300 cursor-pointer active:scale-95 ${
                      isMobile ? 'px-1.5 py-0.5 text-[8px]' : 'px-2 py-0.5 text-[10px]'
                    }`}
                    title="Buzinar Battle Bus [B]"
                  >
                    <Megaphone className="h-3 w-3" />
                    <span>{isMobile ? 'Buzina' : '[B]'}</span>
                  </button>
                )}
                {onTogglePlaneCamera && (
                  <button
                    onClick={onTogglePlaneCamera}
                    className={`rounded border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 font-semibold text-zinc-300 cursor-pointer ${
                      isMobile ? 'px-1.5 py-0.5 text-[8px]' : 'px-2 py-0.5 text-[10px]'
                    }`}
                    title="Alternar Câmera Interior / Exterior [V]"
                  >
                    Câm [V]
                  </button>
                )}
              </div>
            )}

            {/* Birthday Cake ("Bolo de Aniversário") - Only valid inside the Battle Bus */}
            {hud.cakesAvailable > 0 && onOpenCake && (
              <div
                className={`pointer-events-auto flex items-center justify-between gap-2 rounded-xl border border-pink-400/70 bg-gradient-to-r from-zinc-950/92 via-amber-950/75 to-zinc-950/92 shadow-lg ${
                  isMobile ? 'px-2 py-1' : 'px-4 py-2.5 gap-3'
                }`}
              >
                <div className="flex items-center gap-2">
                  <div
                    className={`flex items-center justify-center rounded-lg bg-gradient-to-br from-pink-500 to-amber-400 text-zinc-950 shadow ${
                      isMobile ? 'h-6 w-6' : 'h-9 w-9'
                    }`}
                  >
                    <Cake className={isMobile ? 'h-3.5 w-3.5' : 'h-5 w-5'} />
                  </div>
                  <div className="text-left">
                    <div
                      className={`flex items-center gap-1 font-display font-black text-amber-300 ${
                        isMobile ? 'text-[10px]' : 'text-xs sm:text-sm'
                      }`}
                    >
                      <span>BOLO DE ANIVERSÁRIO</span>
                      <span className="rounded bg-pink-500/25 px-1 py-0.5 text-[9px] text-pink-200">
                        x{hud.cakesAvailable}
                      </span>
                    </div>
                    {!isMobile && (
                      <div className="text-[10px] text-zinc-300">
                        Só vale no Battle Bus! Ganhe Ouro, Mochila e Equipamentos
                      </div>
                    )}
                  </div>
                </div>
                <button
                  onClick={onOpenCake}
                  className={`flex items-center gap-1 rounded-lg bg-gradient-to-r from-amber-400 to-pink-400 hover:brightness-110 active:scale-95 font-display font-black text-zinc-950 shadow-lg cursor-pointer whitespace-nowrap ${
                    isMobile ? 'px-2 py-1 text-[9px]' : 'px-3.5 py-2 text-xs gap-1.5'
                  }`}
                >
                  <Gift className={isMobile ? 'h-3 w-3' : 'h-3.5 w-3.5'} />
                  {isMobile ? 'ABRIR' : 'ABRIR BOLO [F]'}
                </button>
              </div>
            )}

            {/* Cabin Passengers Cake Celebration Feed */}
            {hud.cakeNotifications.length > 0 && (
              <div className="pointer-events-none flex flex-col items-center gap-1">
                {hud.cakeNotifications.map((note) => (
                  <div
                    key={note.id}
                    className="flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-zinc-950/75 px-3 py-0.5 text-[10px] text-zinc-200"
                  >
                    <Cake className="h-3 w-3 text-pink-400 shrink-0" />
                    <span className="font-bold text-amber-300">{note.playerName}</span>
                    <span>{note.rewardText}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Cake Rewards Unlocked Toast (persists briefly after jumping) */}
        {hud.cakeRewardBanner && (
          <div className="pointer-events-none flex flex-wrap items-center justify-center gap-1.5 rounded-xl border border-yellow-400/70 bg-zinc-950/95 px-4 py-2 shadow-xl">
            <Cake className="h-4 w-4 text-yellow-400" />
            <span className="font-display text-xs font-black text-yellow-300 mr-1">
              BOLO ABERTO:
            </span>
            {hud.cakeRewardBanner.rewards.map((rw, idx) => (
              <span
                key={idx}
                className="rounded-md bg-amber-500/20 border border-amber-400/40 px-2 py-0.5 text-[11px] font-bold text-white"
              >
                {rw}
              </span>
            ))}
          </div>
        )}

        {/* 3D Loot Chest Reward Banner */}
        {hud.chestRewardBanner && (
          <div className="pointer-events-none flex flex-wrap items-center justify-center gap-2 rounded-2xl border-2 border-amber-400/90 bg-zinc-950/95 px-5 py-2.5 shadow-[0_0_35px_rgba(245,158,11,0.65)]">
            <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-amber-500 text-zinc-950 font-black shadow-md">
              <Gift className="h-4 w-4 stroke-[2.5]" />
            </div>
            <span className="font-display text-xs sm:text-sm font-black text-amber-300 mr-1 tracking-wide">
              {hud.chestRewardBanner.title}:
            </span>
            {hud.chestRewardBanner.rewards.map((rw, idx) => (
              <span
                key={idx}
                className="rounded-lg bg-amber-500/25 border border-amber-400/60 px-2.5 py-0.5 text-[11px] sm:text-xs font-black text-white shadow-sm"
              >
                {rw}
              </span>
            ))}
          </div>
        )}

        {(hud.phase === 'skydiving' || hud.phase === 'parachute') && (
          <div
            className={`pointer-events-auto flex items-center gap-2 rounded-xl border border-sky-500/50 bg-zinc-950/88 text-white ${
              isMobile ? 'px-2.5 py-1 text-[10px]' : 'px-4 py-2 text-xs'
            }`}
          >
            <span className="font-mono-num font-bold text-sky-400">ALT {hud.altitude}m</span>
            {!isMobile && (
              <>
                <span>·</span>
                <span>WASD para planar</span>
                {hud.phase === 'skydiving' && hud.altitude < 130 && (
                  <button
                    onClick={onJump}
                    className="rounded bg-sky-500 px-2.5 py-1 font-bold text-zinc-950 cursor-pointer"
                  >
                    ABRIR PARAQUEDAS [ESPAÇO]
                  </button>
                )}
              </>
            )}
          </div>
        )}

        {hud.phase === 'combat' &&
          !hud.pointerLocked &&
          !hud.isDowned &&
          !hud.isVendingOpen &&
          !settings.showTouchControls &&
          !showPause &&
          !showFullMap && (
            <button
              onClick={onRequestPointerLock}
              className="pointer-events-auto rounded-xl border border-amber-500 bg-zinc-950/92 px-4 py-2 text-xs font-semibold text-amber-300 shadow-lg hover:bg-zinc-900 cursor-pointer"
            >
              Clique na tela para travar a mira · Use Tela Cheia no topo para travar Ctrl+W · [P] Pausar
            </button>
          )}
      </div>

      {/* Battle Bus Flyover HUD ("Restam no ônibus" + Circular PULAR) */}
      {hud.phase === 'plane' && hud.planeCountdown <= 0 && (
        <div
          className={`fixed right-4 z-30 flex flex-col items-end gap-2.5 ${
            isMobile ? 'top-24' : 'top-1/2 -translate-y-1/2'
          }`}
        >
          <div className="rounded-md bg-zinc-950/90 border border-white/15 px-3 py-1 text-xs sm:text-sm font-semibold text-white shadow-lg">
            Restam no ônibus:{' '}
            <span className="font-mono-num font-black text-amber-300">{hud.inPlaneCount}</span>
          </div>

          {hud.canJumpFromPlane && !isMobile && (
            <button
              onClick={onJump}
              className="pointer-events-auto group flex flex-col items-center justify-center h-20 w-20 rounded-full border-2 border-white/55 bg-zinc-950/75 hover:bg-emerald-500 hover:border-emerald-300 text-white hover:text-zinc-950 shadow-2xl transition-all active:scale-95 cursor-pointer"
              title="Pular do Battle Bus [ESPAÇO]"
            >
              <ArrowDown className="h-7 w-7 stroke-[2.5]" />
              <span className="font-display text-xs font-black tracking-wider leading-none mt-0.5">
                PULAR
              </span>
              <span className="text-[9px] font-bold opacity-80 leading-none mt-0.5">
                [ESPAÇO]
              </span>
            </button>
          )}
        </div>
      )}

      {/* Reload / Heal Channel Bar & Interact Prompt */}
      <div
        className={`fixed left-1/2 -translate-x-1/2 flex flex-col items-center gap-1 z-30 ${
          isMobile ? 'bottom-20' : 'bottom-36'
        }`}
      >
        {hud.isReloading && (
          <div className={`${isMobile ? 'w-24 p-0.5' : 'w-44 p-1.5'} rounded-md border border-zinc-700 bg-zinc-950/85 text-center`}>
            <div className={`${isMobile ? 'text-[8px]' : 'text-[11px]'} font-semibold text-amber-300 mb-0.5`}>
              RECARREGANDO...
            </div>
            <div className="h-1 w-full rounded-full bg-zinc-800 overflow-hidden">
              <div
                className="h-full bg-amber-500"
                style={{ width: `${Math.round(hud.reloadProgress * 100)}%` }}
              />
            </div>
          </div>
        )}

        {hud.isHealing && (
          <div className={`${isMobile ? 'w-24 p-0.5' : 'w-44 p-1.5'} rounded-md border border-emerald-700 bg-zinc-950/85 text-center`}>
            <div className={`${isMobile ? 'text-[8px]' : 'text-[11px]'} font-semibold text-emerald-300 mb-0.5`}>
              USANDO KIT...
            </div>
            <div className="h-1 w-full rounded-full bg-zinc-800 overflow-hidden">
              <div
                className="h-full bg-emerald-500"
                style={{ width: `${Math.round(hud.healProgress * 100)}%` }}
              />
            </div>
          </div>
        )}

        {hud.isExecutingFinisher && (
          <div
            className={`pointer-events-none flex items-center gap-2 rounded-xl border bg-zinc-950/90 px-4 py-2 text-xs font-black tracking-wider text-white ${
              hud.finisherInWater
                ? 'border-cyan-400/90 shadow-[0_0_25px_rgba(34,211,238,0.55)]'
                : 'border-red-400/90 shadow-[0_0_25px_rgba(239,68,68,0.55)]'
            }`}
          >
            <Swords className={`h-4 w-4 animate-pulse ${hud.finisherInWater ? 'text-cyan-400' : 'text-red-400'}`} />
            <span className={hud.finisherInWater ? 'text-cyan-300' : 'text-red-300'}>
              {hud.finisherInWater ? 'FINALIZANDO DEBAIXO D’ÁGUA' : 'FINALIZANDO'}
            </span>
            {hud.finisherWeaponId && (
              <span className="text-amber-300">· {WEAPONS[hud.finisherWeaponId]?.name ?? ''}</span>
            )}
            {hud.finisherTargetName && (
              <span className="text-zinc-300 font-semibold">({hud.finisherTargetName})</span>
            )}
          </div>
        )}

        {hud.nearbyPrompt && !hud.isExecutingFinisher && (
          <button
            {...tapBind(onInteract)}
            className={`pointer-events-auto cursor-pointer font-black shadow-xl transition-transform active:scale-95 ${
              hud.nearbyPrompt.category === 'finisher'
                ? `flex items-center gap-2 border-2 border-red-300 bg-gradient-to-r from-red-700/95 via-red-600/95 to-amber-600/90 text-white shadow-[0_0_24px_rgba(239,68,68,0.7)] animate-pulse ${
                    isMobile ? 'rounded-xl px-3 py-1.5 text-[11px]' : 'rounded-xl px-5 py-2.5 text-sm'
                  }`
                : `rounded-lg border border-amber-400 bg-zinc-950/88 font-bold text-amber-300 hover:bg-zinc-900 ${
                    isMobile ? 'px-2 py-0.5 text-[9px]' : 'px-4 py-2 text-xs rounded-xl'
                  }`
            }`}
          >
            {hud.nearbyPrompt.category === 'finisher' && <Swords className="h-4 w-4 text-amber-200" />}
            <span>{hud.nearbyPrompt.label}</span>
          </button>
        )}

        {hud.nearbyVehiclePrompt && !hud.isInVehicle && (
          <div className="pointer-events-auto flex items-center gap-1.5 rounded-xl border border-amber-500/80 bg-zinc-950/92 p-2 shadow-xl">
            <div className="text-right">
              <div className="text-[10px] font-bold text-amber-400">
                {hud.nearbyVehiclePrompt.kind === 'motorcycle'
                  ? 'MOTO ESPORTIVA'
                  : hud.nearbyVehiclePrompt.kind === 'supercar'
                  ? 'SUPERCARRO'
                  : hud.nearbyVehiclePrompt.kind === 'surfboard'
                  ? 'PRANCHA'
                  : 'JIPE TÁTICO'}{' '}
                ({hud.nearbyVehiclePrompt.occupants}/{hud.nearbyVehiclePrompt.maxSeats ?? 4})
              </div>
              {hud.nearbyVehiclePrompt.full && <div className="text-[9px] text-red-400">LOTADO</div>}
            </div>
            {hud.nearbyVehiclePrompt.canDrive && (
              <button
                {...tapBind(onEnterVehicleDriver)}
                className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-black text-zinc-950 active:scale-95 cursor-pointer"
              >
                {hud.nearbyVehiclePrompt.kind === 'motorcycle'
                  ? 'SUBIR [F]'
                  : hud.nearbyVehiclePrompt.kind === 'surfboard'
                  ? 'SURFAR [F]'
                  : 'DIRIGIR [F]'}
              </button>
            )}
            {hud.nearbyVehiclePrompt.canPassenger && !hud.nearbyVehiclePrompt.full && (
              <button
                {...tapBind(onEnterVehiclePassenger)}
                className="rounded-lg border border-amber-400 bg-zinc-900 px-3 py-1.5 text-xs font-bold text-amber-300 active:scale-95 cursor-pointer"
              >
                {hud.nearbyVehiclePrompt.kind === 'motorcycle' ? 'GARUPA [E]' : 'PASSAGEIRO [E]'}
              </button>
            )}
          </div>
        )}

        {hud.vehicleToast && (
          <div className="pointer-events-none rounded-xl border border-red-500/70 bg-zinc-950/92 px-4 py-2 text-center text-xs font-bold text-red-300 shadow-2xl animate-pulse">
            {hud.vehicleToast}
          </div>
        )}
      </div>

      {/* Desktop Tactical Items Strip & Bottom-Left HP/EP Card */}
      {!isMobile && (
        <>
          <div className="fixed left-3 bottom-[106px] z-30">
            <div className="pointer-events-auto flex items-center gap-2">
              <button
                {...tapBind(onUseMedkit)}
                className="flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-950/82 px-2.5 py-1.5 text-xs text-white hover:border-emerald-500 cursor-pointer active:scale-95"
                title="Usar Kit Médico [H / 4]"
              >
                <Heart className="h-3.5 w-3.5 text-emerald-400" />
                <span className="font-mono-num font-bold">{hud.medkits}</span>
                <span className="text-[10px] text-zinc-400">[H]</span>
              </button>

              <button
                {...tapBind(onDeployGloo)}
                className="flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-950/82 px-2.5 py-1.5 text-xs text-white hover:border-sky-400 cursor-pointer active:scale-95"
                title="Parede de Gel [G]"
              >
                <Shield className="h-3.5 w-3.5 text-sky-400" />
                <span className="font-mono-num font-bold">{hud.glooWalls}</span>
                <span className="text-[10px] text-zinc-400">[G]</span>
              </button>

              <button
                {...tapBind(onThrowGrenade)}
                className="flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-950/82 px-2.5 py-1.5 text-xs text-white hover:border-orange-400 cursor-pointer active:scale-95"
                title="Granada [5]"
              >
                <Flame className="h-3.5 w-3.5 text-orange-400" />
                <span className="font-mono-num font-bold">{hud.grenades}</span>
                <span className="text-[10px] text-zinc-400">[5]</span>
              </button>

              {charCfg.skillType === 'active' && (
                <button
                  {...tapBind(onActivateSkill)}
                  className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold cursor-pointer active:scale-95 ${
                    hud.skillActive
                      ? 'border-amber-400 bg-amber-500/25 text-amber-300'
                      : hud.skillCooldownLeft > 0
                      ? 'border-zinc-800 bg-zinc-950/75 text-zinc-500'
                      : 'border-amber-500/70 bg-zinc-950/82 text-amber-300 hover:bg-amber-500/20'
                  }`}
                  title={`${charCfg.skillName} [Q]`}
                >
                  <Zap className="h-3.5 w-3.5" />
                  <span className="font-mono-num">
                    {hud.skillCooldownLeft > 0 ? `${hud.skillCooldownLeft}s` : '[Q]'}
                  </span>
                </button>
              )}

              {onProne && hud.phase === 'combat' && !hud.isDowned && (
                <button
                  {...tapBind(onProne)}
                  className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold cursor-pointer active:scale-95 ${
                    hud.isProne
                      ? 'border-cyan-400 bg-cyan-500/25 text-cyan-200'
                      : 'border-zinc-700 bg-zinc-950/82 text-zinc-200 hover:border-cyan-400'
                  }`}
                  title="Deitar / Engatinhar [Z]"
                >
                  <ArrowDown className="h-3.5 w-3.5 text-cyan-300" />
                  <span>{hud.isProne ? 'DEITADO' : 'Deitar'}</span>
                  <span className="text-[10px] text-zinc-400">[Z]</span>
                </button>
              )}
            </div>
          </div>

          <div className="fixed left-3 bottom-3 w-72 md:w-80 z-30">
            <div className="rounded-xl border border-zinc-800 bg-zinc-950/82 p-2.5 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-zinc-300">
                <div className="flex items-center gap-1">
                  <span className={hud.vestLevel > 0 ? 'text-sky-400 font-semibold' : 'text-zinc-500'}>
                    Colete Nv.{hud.vestLevel}
                  </span>
                  <span className="text-zinc-700">·</span>
                  <span className={hud.helmetLevel > 0 ? 'text-purple-400 font-semibold' : 'text-zinc-500'}>
                    Capacete Nv.{hud.helmetLevel}
                  </span>
                  <span className="text-zinc-700">·</span>
                  <span className={hud.backpackLevel > 0 ? 'text-amber-400 font-semibold' : 'text-zinc-500'}>
                    Mochila Nv.{hud.backpackLevel}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="w-6 text-[10px] font-bold text-amber-400">EP</span>
                <div className="h-1.5 flex-1 rounded-full bg-zinc-800 overflow-hidden">
                  <div
                    className="h-full bg-amber-500 transition-all duration-150"
                    style={{ width: `${(hud.ep / hud.maxEp) * 100}%` }}
                  />
                </div>
                <span className="w-12 text-right font-mono-num text-[10px] text-amber-300">
                  {hud.ep}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="w-6 text-[10px] font-bold text-white">HP</span>
                <div className="h-3 flex-1 rounded-full bg-zinc-800 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-150 ${
                      hud.hp < 55 ? 'bg-red-500' : 'bg-zinc-100'
                    }`}
                    style={{ width: `${(hud.hp / hud.maxHp) * 100}%` }}
                  />
                </div>
                <span className="w-12 text-right font-mono-num text-xs font-bold text-white">
                  {hud.hp}
                </span>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Mobile Free Fire Style Slim Bottom-Center EP / HP Horizontal Bar */}
      {isMobile && (
        <div className="fixed left-1/2 -translate-x-1/2 bottom-2 z-30 w-44 sm:w-56">
          <div className="rounded-lg border border-zinc-800/90 bg-zinc-950/90 px-2 py-1 space-y-0.5">
            <div className="flex items-center justify-between text-[9px] leading-none">
              <span className="font-mono-num font-bold text-amber-300">EP {hud.ep}</span>
              <span className="font-mono-num font-black text-white">
                HP {hud.hp}/{hud.maxHp}
              </span>
              <span className="text-[8px] text-zinc-400">
                C{hud.vestLevel}·K{hud.helmetLevel}
              </span>
            </div>
            <div className="h-1 w-full rounded-full bg-zinc-800 overflow-hidden">
              <div
                className="h-full bg-amber-400 transition-all duration-150"
                style={{ width: `${(hud.ep / hud.maxEp) * 100}%` }}
              />
            </div>
            <div className="h-2 w-full rounded-full bg-zinc-800 overflow-hidden">
              <div
                className={`h-full transition-all duration-150 ${
                  hud.hp < 55 ? 'bg-red-500' : 'bg-zinc-100'
                }`}
                style={{ width: `${(hud.hp / hud.maxHp) * 100}%` }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Desktop Bottom-Right: Weapons Loadout & Vehicle Speedometer */}
      {!isMobile && (
        <div className="fixed right-3 bottom-3 flex flex-col items-end gap-2">
          {hud.isInVehicle && (
            <div
              className={`rounded-xl border bg-zinc-950/92 px-4 py-3 text-right space-y-1.5 transition-all ${
                hud.vehicleWheelie
                  ? 'border-orange-400 shadow-[0_0_20px_rgba(251,146,60,0.45)]'
                  : 'border-amber-500/60'
              }`}
            >
              <div className="flex items-center justify-between gap-3 text-[10px] font-bold text-amber-400">
                <span>
                  {hud.vehicleSeatIndex === 0
                    ? hud.vehicleKind === 'motorcycle'
                      ? 'PILOTO'
                      : 'MOTORISTA'
                    : hud.vehicleKind === 'motorcycle'
                    ? 'GARUPA'
                    : `PASSAGEIRO #${hud.vehicleSeatIndex}`}{' '}
                  · ({hud.vehicleOccupants}/{hud.vehicleMaxSeats ?? 4})
                </span>
                <span>[F] SAIR</span>
              </div>
              {hud.vehicleKind === 'motorcycle' && hud.vehicleSeatIndex === 0 && (
                <div
                  className={`flex items-center justify-between gap-2 rounded-lg border px-2 py-0.5 text-[10px] font-black tracking-wide ${
                    hud.vehicleWheelie
                      ? 'border-orange-400 bg-orange-500/25 text-orange-200 animate-pulse'
                      : 'border-zinc-700/80 bg-zinc-900/70 text-zinc-400'
                  }`}
                >
                  <span>GRAU [SHIFT/Q]</span>
                  <span className="font-mono-num">{hud.vehicleWheelieAngle ?? 0}°</span>
                </div>
              )}
              <div className="flex items-center justify-between gap-3">
                <span className="font-mono-num text-2xl font-bold text-white">
                  {hud.vehicleSpeed} <span className="text-xs text-zinc-400">km/h</span>
                </span>
                {(hud.vehicleMaxSeats ?? 4) > 1 && (
                  <button
                    onClick={onSwitchVehicleSeat}
                    className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs font-semibold text-zinc-200 hover:border-amber-400 cursor-pointer active:scale-95"
                    title="Trocar de Assento [E]"
                  >
                    Trocar Assento [E]
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="pointer-events-auto flex items-end gap-2">
            {([0, 1, 2] as const).map((slotIdx) => {
              const wEq = hud.weapons[slotIdx];
              const isSelected = hud.activeSlot === slotIdx;
              const spec = wEq ? WEAPONS[wEq.id] : null;
              return (
                <button
                  key={slotIdx}
                  onClick={() => onSwitchSlot(slotIdx)}
                  disabled={!wEq}
                  className={`min-w-[104px] rounded-xl border p-2.5 text-left transition-all cursor-pointer ${
                    isSelected
                      ? 'border-amber-500 bg-zinc-900/95 shadow-lg'
                      : wEq
                      ? 'border-zinc-800 bg-zinc-950/88 hover:border-zinc-600'
                      : 'border-zinc-900 bg-zinc-950/55 opacity-55 cursor-default'
                  }`}
                >
                  <div className="flex items-center justify-between text-[10px] text-zinc-400">
                    <span>[{slotIdx + 1}]</span>
                    <span>{spec ? spec.category : 'VAZIO'}</span>
                  </div>
                  <div className="font-display text-xs font-bold text-white truncate mt-0.5">
                    {spec ? spec.name : 'Sem Arma'}
                  </div>
                  <div className="font-mono-num text-xs text-amber-400 mt-1">
                    {spec && spec.magSize > 0 && wEq
                      ? `${wEq.ammoInMag} / ${wEq.reserveAmmo}`
                      : spec
                      ? 'Corpo'
                      : '--'}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Multi-Touch Controls Overlay (All Active Match Phases) */}
      {settings.showTouchControls && hud.phase !== 'ended' && !hud.isVendingOpen && (
        <>
          {/* Full Right-Half Drag-to-Aim Camera Zone */}
          <div
            className="pointer-events-auto fixed top-14 bottom-0 left-1/2 right-0 z-20 touch-none"
            onTouchStart={(e) => {
              if (lookTouchRef.current.id !== null) return;
              const t = e.changedTouches[0];
              if (!t) return;
              lookTouchRef.current.id = t.identifier;
              lookTouchRef.current.x = t.clientX;
              lookTouchRef.current.y = t.clientY;
            }}
            onTouchMove={(e) => {
              const id = lookTouchRef.current.id;
              if (id === null) return;
              for (let i = 0; i < e.touches.length; i++) {
                const t = e.touches[i];
                if (t.identifier === id) {
                  onTouchLook(t.clientX - lookTouchRef.current.x, t.clientY - lookTouchRef.current.y);
                  lookTouchRef.current.x = t.clientX;
                  lookTouchRef.current.y = t.clientY;
                  break;
                }
              }
            }}
            onTouchEnd={(e) => {
              for (let i = 0; i < e.changedTouches.length; i++) {
                if (e.changedTouches[i].identifier === lookTouchRef.current.id) {
                  lookTouchRef.current.id = null;
                }
              }
            }}
            onTouchCancel={(e) => {
              for (let i = 0; i < e.changedTouches.length; i++) {
                if (e.changedTouches[i].identifier === lookTouchRef.current.id) {
                  lookTouchRef.current.id = null;
                }
              }
            }}
            onMouseDown={(e) => {
              lookTouchRef.current.mouseDown = true;
              lookTouchRef.current.x = e.clientX;
              lookTouchRef.current.y = e.clientY;
            }}
            onMouseMove={(e) => {
              if (!lookTouchRef.current.mouseDown) return;
              onTouchLook(e.clientX - lookTouchRef.current.x, e.clientY - lookTouchRef.current.y);
              lookTouchRef.current.x = e.clientX;
              lookTouchRef.current.y = e.clientY;
            }}
            onMouseUp={() => {
              lookTouchRef.current.mouseDown = false;
            }}
            onMouseLeave={() => {
              lookTouchRef.current.mouseDown = false;
            }}
          />

          {/* Free Fire Left-Side Combat Controls: Sprint + Left Fire + Mochila + Kit + Tactical Strip above Enlarged Joystick */}
          {hud.phase === 'combat' && !hud.isDowned && (
            <>
              {/* Correr + Tiro Esquerdo (just below minimap/squad list matching FF PNG) */}
              <div className="pointer-events-auto fixed left-24 sm:left-28 top-[118px] z-30 flex items-center gap-2">
                <button
                  {...tapBind(() => onToggleSprint?.())}
                  className={`h-11 w-11 rounded-full border-2 flex flex-col items-center justify-center active:scale-95 touch-none shadow-lg transition-colors ${
                    hud.isSprinting
                      ? 'border-emerald-300 bg-emerald-500/45 text-emerald-100'
                      : 'border-white/40 bg-zinc-950/70 text-white'
                  }`}
                  title="Correr Automaticamente"
                >
                  <Footprints className="h-4 w-4" />
                  <span className="text-[7px] font-bold leading-none mt-0.5">CORRER</span>
                </button>

                <button
                  onTouchStart={(e) => {
                    e.stopPropagation();
                    onFire(true);
                  }}
                  onTouchEnd={(e) => {
                    e.stopPropagation();
                    onFire(false);
                  }}
                  onTouchCancel={() => onFire(false)}
                  onMouseDown={(e) => {
                    e.stopPropagation();
                    onFire(true);
                  }}
                  onMouseUp={() => onFire(false)}
                  onMouseLeave={() => onFire(false)}
                  className="h-11 w-11 rounded-full border-2 border-amber-300/70 bg-amber-500/75 active:scale-95 text-zinc-950 flex flex-col items-center justify-center touch-none shadow-lg"
                  title="Botão de Tiro Esquerdo"
                >
                  <Crosshair className="h-4 w-4 stroke-[2.5]" />
                  <span className="text-[7px] font-black leading-none mt-0.5">TIRO</span>
                </button>
              </div>

              {/* Left Edge Vertical: Mochila + Kit Médico */}
              <div className="pointer-events-auto fixed left-2 bottom-[158px] z-30 flex flex-col gap-1.5">
                <button
                  {...tapBind(() => setShowGearDetail((v) => !v))}
                  className="relative h-10 w-10 rounded-full border border-white/35 bg-zinc-950/75 text-amber-300 flex flex-col items-center justify-center active:scale-95 touch-none shadow"
                  title="Equipamentos / Mochila"
                >
                  <Backpack className="h-4 w-4" />
                  <span className="text-[7px] font-bold leading-none mt-0.5">Nv.{hud.backpackLevel}</span>
                </button>

                {showGearDetail && (
                  <div className="rounded-lg border border-zinc-700 bg-zinc-950/95 px-2 py-1 text-[9px] text-zinc-200 whitespace-nowrap shadow-xl">
                    Colete Nv.{hud.vestLevel} · Capacete Nv.{hud.helmetLevel} · Mochila Nv.{hud.backpackLevel}
                  </div>
                )}

                <button
                  {...tapBind(onUseMedkit)}
                  className="relative h-11 w-11 rounded-full border border-emerald-400/60 bg-zinc-950/78 text-emerald-300 flex flex-col items-center justify-center active:scale-95 touch-none shadow-lg"
                  title="Usar Kit Médico"
                >
                  <Heart className="h-4 w-4 text-emerald-400" />
                  <span className="font-mono-num text-[9px] font-black leading-none mt-0.5">
                    {hud.medkits}
                  </span>
                </button>
              </div>

              {/* Tactical Strip right above Joystick: Gel, Granada, Skill */}
              <div className="pointer-events-auto fixed left-2 bottom-[112px] z-30 flex items-center gap-1.5">
                <button
                  {...tapBind(onDeployGloo)}
                  className="h-10 w-10 rounded-full border border-sky-400/60 bg-zinc-950/78 text-sky-300 flex flex-col items-center justify-center active:scale-95 touch-none shadow"
                  title="Parede de Gel"
                >
                  <Shield className="h-3.5 w-3.5 text-sky-400" />
                  <span className="font-mono-num text-[9px] font-bold leading-none mt-0.5">
                    {hud.glooWalls}
                  </span>
                </button>

                <button
                  {...tapBind(onThrowGrenade)}
                  className="h-10 w-10 rounded-full border border-orange-400/60 bg-zinc-950/78 text-orange-300 flex flex-col items-center justify-center active:scale-95 touch-none shadow"
                  title="Granada"
                >
                  <Flame className="h-3.5 w-3.5 text-orange-400" />
                  <span className="font-mono-num text-[9px] font-bold leading-none mt-0.5">
                    {hud.grenades}
                  </span>
                </button>

                {charCfg.skillType === 'active' && (
                  <button
                    {...tapBind(onActivateSkill)}
                    className={`h-10 w-10 rounded-full border flex flex-col items-center justify-center active:scale-95 touch-none shadow ${
                      hud.skillActive
                        ? 'border-amber-300 bg-amber-500/40 text-amber-200'
                        : hud.skillCooldownLeft > 0
                        ? 'border-zinc-700 bg-zinc-950/75 text-zinc-500'
                        : 'border-amber-400/70 bg-zinc-950/78 text-amber-300'
                    }`}
                    title={charCfg.skillName}
                  >
                    <Zap className="h-3.5 w-3.5" />
                    <span className="font-mono-num text-[8px] font-bold leading-none mt-0.5">
                      {hud.skillCooldownLeft > 0 ? `${hud.skillCooldownLeft}s` : 'SK'}
                    </span>
                  </button>
                )}
              </div>
            </>
          )}

          {/* Enlarged Left Analog Virtual Joystick (Mobile HUD Only) */}
          {(hud.phase !== 'plane' || hud.planeCountdown > 0) && (
            <div
              ref={joyBaseRef}
              onTouchStart={(e) => {
                e.stopPropagation();
                if (joyTouchIdRef.current !== null) return;
                const t = e.changedTouches[0];
                if (!t) return;
                joyTouchIdRef.current = t.identifier;
                updateJoystickFromPoint(t.clientX, t.clientY);
              }}
              onTouchMove={(e) => {
                e.stopPropagation();
                const id = joyTouchIdRef.current;
                if (id === null) return;
                for (let i = 0; i < e.touches.length; i++) {
                  const t = e.touches[i];
                  if (t.identifier === id) {
                    updateJoystickFromPoint(t.clientX, t.clientY);
                    break;
                  }
                }
              }}
              onTouchEnd={(e) => {
                for (let i = 0; i < e.changedTouches.length; i++) {
                  if (e.changedTouches[i].identifier === joyTouchIdRef.current) {
                    resetJoystick();
                  }
                }
              }}
              onTouchCancel={() => resetJoystick()}
              onMouseDown={(e) => {
                joyMouseDownRef.current = true;
                updateJoystickFromPoint(e.clientX, e.clientY);
              }}
              onMouseMove={(e) => {
                if (!joyMouseDownRef.current) return;
                updateJoystickFromPoint(e.clientX, e.clientY);
              }}
              onMouseUp={() => resetJoystick()}
              onMouseLeave={() => {
                if (joyMouseDownRef.current) resetJoystick();
              }}
              className="pointer-events-auto fixed left-2.5 bottom-2.5 z-30 h-24 w-24 rounded-full border-2 border-white/35 bg-zinc-950/50 flex items-center justify-center touch-none shadow-xl"
            >
              <div
                className="h-10 w-10 rounded-full border-2 border-amber-300/90 bg-amber-500/85 shadow-lg pointer-events-none"
                style={{ transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)` }}
              />
            </div>
          )}

          {/* FF-Style Enlarged Right-Side Arc Touch Action Cluster */}
          <div className="pointer-events-none fixed right-2.5 bottom-2.5 z-30 h-48 w-48 touch-none">
            {hud.isInVehicle && (
              <div
                className={`pointer-events-auto absolute right-0 -top-14 rounded-xl border bg-zinc-950/92 px-3 py-1.5 text-right flex flex-col gap-1 ${
                  hud.vehicleWheelie
                    ? 'border-orange-400 shadow-[0_0_16px_rgba(251,146,60,0.45)]'
                    : 'border-amber-500/60'
                }`}
              >
                <span className="text-[9px] font-bold text-amber-400">
                  {hud.vehicleSeatIndex === 0
                    ? hud.vehicleKind === 'motorcycle'
                      ? 'PILOTO'
                      : 'MOTORISTA'
                    : hud.vehicleKind === 'motorcycle'
                    ? 'GARUPA'
                    : `PASSAGEIRO #${hud.vehicleSeatIndex}`}{' '}
                  ({hud.vehicleOccupants}/{hud.vehicleMaxSeats ?? 4})
                  {hud.vehicleKind === 'motorcycle' && hud.vehicleWheelie
                    ? ` · ${hud.vehicleWheelieAngle ?? 0}°`
                    : ''}
                </span>
                <div className="flex items-center gap-2">
                  <span className="font-mono-num text-sm font-black text-white">{hud.vehicleSpeed} km/h</span>
                  {(hud.vehicleMaxSeats ?? 4) > 1 && (
                    <button
                      {...tapBind(onSwitchVehicleSeat)}
                      className="rounded bg-zinc-800 px-2 py-0.5 text-[9px] font-bold text-amber-300 active:scale-95"
                    >
                      TROCAR [E]
                    </button>
                  )}
                  <button
                    {...tapBind(onInteract)}
                    className="rounded bg-red-500/80 px-2 py-0.5 text-[9px] font-bold text-white active:scale-95"
                  >
                    SAIR [F]
                  </button>
                </div>
              </div>
            )}

            {hud.isInVehicle && hud.vehicleKind === 'motorcycle' && hud.vehicleSeatIndex === 0 && (
              <button
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onTouchWheelie?.(true);
                }}
                onPointerUp={(e) => {
                  e.stopPropagation();
                  onTouchWheelie?.(false);
                }}
                onPointerCancel={() => onTouchWheelie?.(false)}
                onPointerLeave={() => onTouchWheelie?.(false)}
                onTouchStart={(e) => {
                  e.stopPropagation();
                  onTouchWheelie?.(true);
                }}
                onTouchEnd={(e) => {
                  e.stopPropagation();
                  onTouchWheelie?.(false);
                }}
                className={`pointer-events-auto absolute right-2 bottom-20 h-16 w-16 rounded-full border-2 text-white flex flex-col items-center justify-center touch-none shadow-xl transition-transform active:scale-95 ${
                  hud.vehicleWheelie
                    ? 'border-orange-300 bg-orange-500/90 shadow-[0_0_20px_rgba(249,115,22,0.7)] scale-105'
                    : 'border-amber-400/80 bg-zinc-950/85'
                }`}
                title="Segurar para dar grau"
              >
                <Flame className={`h-5 w-5 ${hud.vehicleWheelie ? 'text-yellow-100' : 'text-amber-400'}`} />
                <span className="text-[10px] font-black leading-none mt-0.5">GRAU</span>
              </button>
            )}

            {hud.phase === 'plane' && hud.planeCountdown > 0 && (
              <button
                {...tapBind(onJump)}
                className="pointer-events-auto absolute right-2 bottom-2 h-14 w-14 rounded-full border-2 border-white/50 bg-zinc-950/75 text-white flex flex-col items-center justify-center active:scale-95 touch-none shadow-lg"
                title="Pular na cabine"
              >
                <ArrowUp className="h-5 w-5" />
                <span className="text-[9px] font-bold leading-none mt-0.5">PULO</span>
              </button>
            )}

            {hud.phase === 'plane' && hud.cakesAvailable > 0 && onOpenCake && (
              <button
                {...tapBind(onOpenCake)}
                className="pointer-events-auto absolute right-1 bottom-20 h-10 px-3.5 rounded-full bg-gradient-to-r from-pink-500 to-amber-400 active:scale-95 text-zinc-950 font-display font-black text-xs shadow-lg touch-none flex items-center gap-1.5 whitespace-nowrap"
              >
                <Cake className="h-4 w-4" />
                BOLO ({hud.cakesAvailable})
              </button>
            )}

            {hud.phase === 'plane' && hud.canJumpFromPlane && (
              <button
                {...tapBind(onJump)}
                className="pointer-events-auto absolute right-2 bottom-2 h-16 w-16 rounded-full border-2 border-white/70 bg-zinc-950/80 active:bg-emerald-500 active:scale-95 text-white font-display font-black text-xs shadow-xl touch-none flex flex-col items-center justify-center"
              >
                <ArrowDown className="h-6 w-6" />
                <span className="text-[10px] font-black leading-none mt-0.5">PULAR</span>
              </button>
            )}

            {hud.phase === 'skydiving' && hud.altitude < 130 && (
              <button
                {...tapBind(onJump)}
                className="pointer-events-auto absolute right-1 bottom-2 h-11 px-4 rounded-full bg-sky-500 active:scale-95 text-zinc-950 font-display font-black text-xs shadow-xl touch-none whitespace-nowrap"
              >
                PARAQUEDAS
              </button>
            )}

            {hud.phase === 'combat' && !hud.isDowned && (
              <>
                {/* Scope / Aim Button (Upper-Left of Fire) */}
                <button
                  {...tapBind(onToggleAim)}
                  className={`pointer-events-auto absolute right-[100px] bottom-[72px] h-12 w-12 rounded-full border-2 flex flex-col items-center justify-center active:scale-95 touch-none shadow-lg transition-colors ${
                    hud.isAiming
                      ? 'border-amber-300 bg-amber-500/45 text-amber-100'
                      : 'border-white/40 bg-zinc-950/70 text-white'
                  }`}
                  title="Mirar"
                >
                  <Crosshair className="h-5 w-5" />
                  <span className="text-[7px] font-bold leading-none mt-0.5">MIRA</span>
                </button>

                {/* Jump Button (Directly Above Fire) */}
                <button
                  {...tapBind(onJump)}
                  className="pointer-events-auto absolute right-2 bottom-[100px] h-12 w-12 rounded-full border-2 border-white/40 bg-zinc-950/70 text-white flex flex-col items-center justify-center active:scale-95 touch-none shadow-lg"
                  title="Pular"
                >
                  <ArrowUp className="h-5 w-5" />
                  <span className="text-[7px] font-bold leading-none mt-0.5">PULO</span>
                </button>

                {/* Crouch Button (Left of Fire) */}
                <button
                  {...tapBind(() => onCrouch?.())}
                  className={`pointer-events-auto absolute right-[100px] bottom-2 h-12 w-12 rounded-full border-2 flex flex-col items-center justify-center active:scale-95 touch-none shadow-lg transition-colors ${
                    hud.isCrouching
                      ? 'border-amber-300 bg-amber-500/45 text-amber-100'
                      : 'border-white/40 bg-zinc-950/70 text-white'
                  }`}
                  title="Agachar"
                >
                  <ArrowDown className="h-5 w-5" />
                  <span className="text-[7px] font-bold leading-none mt-0.5">AGACH</span>
                </button>

                {/* Prone / Crawl ("Deitar e Engatinhar") Button */}
                {onProne && (
                  <button
                    {...tapBind(onProne)}
                    className={`pointer-events-auto absolute right-[154px] bottom-[96px] h-11 w-11 rounded-full border-2 flex flex-col items-center justify-center active:scale-95 touch-none shadow-lg transition-colors ${
                      hud.isProne
                        ? 'border-cyan-300 bg-cyan-500/50 text-cyan-100'
                        : 'border-white/40 bg-zinc-950/70 text-white'
                    }`}
                    title="Deitar / Engatinhar"
                  >
                    <ArrowDown className="h-4 w-4" />
                    <span className="text-[6px] font-bold leading-none mt-0.5">DEITAR</span>
                  </button>
                )}

                {/* Reload Button (Top of Arc) */}
                <button
                  {...tapBind(() => onReload?.())}
                  className={`pointer-events-auto absolute right-[60px] bottom-[114px] h-11 w-11 rounded-full border-2 flex flex-col items-center justify-center active:scale-95 touch-none shadow-lg ${
                    hud.isReloading
                      ? 'border-amber-400 bg-amber-500/40 text-amber-200'
                      : 'border-white/40 bg-zinc-950/70 text-amber-300'
                  }`}
                  title="Recarregar Arma"
                >
                  <RotateCw className={`h-4 w-4 ${hud.isReloading ? 'animate-spin' : ''}`} />
                  <span className="text-[6px] font-bold leading-none mt-0.5">RECAR</span>
                </button>

                {/* Contextual FINALIZAR / USAR / Quick GEL Button (Outer Left of Arc, FF PNG style) */}
                <button
                  {...tapBind(() => {
                    if (hud.nearbyPrompt) onInteract();
                    else onDeployGloo();
                  })}
                  className={`pointer-events-auto absolute right-[148px] bottom-[38px] rounded-full border-2 flex flex-col items-center justify-center active:scale-95 touch-none shadow-lg ${
                    hud.nearbyPrompt?.category === 'finisher'
                      ? 'h-14 w-14 border-red-200 bg-gradient-to-br from-red-600 to-amber-500 text-white ring-4 ring-red-500/40 animate-pulse shadow-[0_0_20px_rgba(239,68,68,0.8)]'
                      : hud.nearbyPrompt
                      ? 'h-12 w-12 border-amber-300 bg-amber-500/80 text-zinc-950'
                      : 'h-12 w-12 border-sky-400/70 bg-zinc-950/72 text-sky-300'
                  }`}
                  title={hud.nearbyPrompt ? hud.nearbyPrompt.label : 'Parede de Gel Rápida'}
                >
                  {hud.nearbyPrompt?.category === 'finisher' ? (
                    <>
                      <Swords className="h-5 w-5 text-white" />
                      <span className="text-[7px] font-black leading-none mt-0.5 tracking-tight">FINALIZAR</span>
                    </>
                  ) : hud.nearbyPrompt ? (
                    <>
                      <Hand className="h-4 w-4" />
                      <span className="text-[7px] font-black leading-none mt-0.5">USAR</span>
                    </>
                  ) : (
                    <>
                      <Shield className="h-4 w-4 text-sky-400" />
                      <span className="text-[7px] font-bold leading-none mt-0.5">GEL</span>
                    </>
                  )}
                </button>

                {/* Iconic FF Large Main Fire Button with Drag-to-Aim ("Subir Capa" / Pan Camera) */}
                <button
                  onTouchStart={(e) => {
                    e.stopPropagation();
                    if (fireTouchRef.current.id !== null) return;
                    const t = e.changedTouches[0];
                    if (t) {
                      fireTouchRef.current.id = t.identifier;
                      fireTouchRef.current.x = t.clientX;
                      fireTouchRef.current.y = t.clientY;
                    }
                    onFire(true);
                  }}
                  onTouchMove={(e) => {
                    e.stopPropagation();
                    const id = fireTouchRef.current.id;
                    if (id === null) return;
                    for (let i = 0; i < e.touches.length; i++) {
                      const t = e.touches[i];
                      if (t.identifier === id) {
                        onTouchLook(t.clientX - fireTouchRef.current.x, t.clientY - fireTouchRef.current.y);
                        fireTouchRef.current.x = t.clientX;
                        fireTouchRef.current.y = t.clientY;
                        break;
                      }
                    }
                  }}
                  onTouchEnd={(e) => {
                    for (let i = 0; i < e.changedTouches.length; i++) {
                      if (e.changedTouches[i].identifier === fireTouchRef.current.id) {
                        fireTouchRef.current.id = null;
                        onFire(false);
                      }
                    }
                  }}
                  onTouchCancel={() => {
                    fireTouchRef.current.id = null;
                    onFire(false);
                  }}
                  onMouseDown={(e) => {
                    e.stopPropagation();
                    fireTouchRef.current.mouseDown = true;
                    fireTouchRef.current.x = e.clientX;
                    fireTouchRef.current.y = e.clientY;
                    onFire(true);
                  }}
                  onMouseMove={(e) => {
                    if (!fireTouchRef.current.mouseDown) return;
                    onTouchLook(e.clientX - fireTouchRef.current.x, e.clientY - fireTouchRef.current.y);
                    fireTouchRef.current.x = e.clientX;
                    fireTouchRef.current.y = e.clientY;
                  }}
                  onMouseUp={() => {
                    fireTouchRef.current.mouseDown = false;
                    onFire(false);
                  }}
                  onMouseLeave={() => {
                    if (fireTouchRef.current.mouseDown) {
                      fireTouchRef.current.mouseDown = false;
                      onFire(false);
                    }
                  }}
                  className="pointer-events-auto absolute right-1.5 bottom-1.5 h-20 w-20 rounded-full border-2 border-amber-300 bg-amber-500/85 active:scale-95 text-zinc-950 font-display font-bold shadow-2xl touch-none flex flex-col items-center justify-center ring-4 ring-amber-500/25"
                  title="Segure e arraste para atirar e mirar"
                >
                  <Target className="h-7 w-7 stroke-[2.5]" />
                  <span className="text-[9px] font-black tracking-wide leading-none mt-0.5">ATIRAR</span>
                </button>
              </>
            )}
          </div>
        </>
      )}

      {/* Downed ("DEITAR") Overlay: Crawling, Ask Squad Help, Use Novo Futuro, or Give Up / 2nd Chance */}
      {hud.phase === 'combat' && hud.isDowned && (
        <div className="pointer-events-none fixed inset-x-0 bottom-20 sm:bottom-24 z-40 flex justify-center px-3">
          <div className="pointer-events-auto w-full max-w-md rounded-2xl border-2 border-red-500/80 bg-zinc-950/92 p-3.5 sm:p-4 shadow-[0_12px_40px_rgba(239,68,68,0.35)] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-red-500/20 border border-red-400/60 text-red-400">
                  <Skull className="h-4 w-4 animate-pulse" />
                </div>
                <div>
                  <div className="font-display text-sm sm:text-base font-black tracking-wide text-red-400 leading-none">
                    VOCÊ CAIU (DEITADO)
                  </div>
                  <div className="text-[10px] text-zinc-300 mt-0.5">
                    Rasteje (WASD / Analógico) ou chame ajuda
                  </div>
                </div>
              </div>
              <div className="rounded-lg border border-cyan-400/50 bg-cyan-500/15 px-2.5 py-1 text-right">
                <div className="text-[9px] font-bold uppercase text-cyan-300">Chances</div>
                <div className="font-mono-num text-xs font-black text-white">
                  {hud.chancesLeft} / {hud.maxChances}
                </div>
              </div>
            </div>

            {/* Bleed-out HP bar */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] font-bold">
                <span className="text-red-300">VIDA RESTANTE</span>
                <span className="font-mono-num text-white">
                  {hud.downedHp} / {hud.downedMaxHp}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-800">
                <div
                  className="h-full bg-gradient-to-r from-red-600 to-orange-400 transition-all duration-150"
                  style={{ width: `${Math.max(0, Math.min(100, (hud.downedHp / Math.max(1, hud.downedMaxHp)) * 100))}%` }}
                />
              </div>
            </div>

            {/* Ally Revive Progress */}
            {hud.reviveProgress > 0 && (
              <div className="space-y-1 rounded-lg border border-emerald-500/50 bg-emerald-950/50 px-2.5 py-1.5">
                <div className="flex items-center justify-between text-[10px] font-bold text-emerald-300">
                  <span>ALIADO REANIMANDO VOCÊ...</span>
                  <span className="font-mono-num">{Math.round(hud.reviveProgress * 100)}%</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                  <div
                    className="h-full bg-emerald-400 transition-all duration-100"
                    style={{ width: `${Math.round(hud.reviveProgress * 100)}%` }}
                  />
                </div>
              </div>
            )}

            {/* Squad Help Status Banner */}
            {hud.squadHelpStatus && (
              <div className="rounded-lg border border-amber-400/50 bg-amber-500/15 px-2.5 py-1.5 text-center text-[11px] font-semibold text-amber-200">
                {hud.squadHelpStatus}
              </div>
            )}

            {/* Action Buttons */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-0.5">
              {onRequestSquadHelp && (
                <button
                  {...tapBind(onRequestSquadHelp)}
                  className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-display font-black transition-all active:scale-95 cursor-pointer ${
                    hud.squadHelpRequested
                      ? 'border-emerald-400 bg-emerald-500/25 text-emerald-200'
                      : 'border-sky-400 bg-sky-500/20 text-sky-200 hover:bg-sky-500/35'
                  }`}
                >
                  <Megaphone className="h-4 w-4 shrink-0" />
                  <span>{hud.squadHelpRequested ? 'AJUDA CHAMADA [R]' : 'PEDIR AJUDA À SQUAD [R]'}</span>
                </button>
              )}

              {onGiveUpDowned && (
                <button
                  {...tapBind(onGiveUpDowned)}
                  className="flex flex-col items-center justify-center rounded-xl border border-red-500/80 bg-red-600/25 hover:bg-red-600/40 px-3 py-1.5 text-xs font-display font-black text-red-200 transition-all active:scale-95 cursor-pointer"
                >
                  <span>DESISTIR</span>
                  <span className="text-[9px] font-semibold text-red-200/85">
                    {hud.chancesLeft > 1 || hud.novoFuturoCount > 0
                      ? 'Ir para 2ª Chance (Paraquedas)'
                      : 'Encerrar Partida'}
                  </span>
                </button>
              )}
            </div>

            {hud.novoFuturoCount > 0 && onUseNovoFuturo && (
              <button
                {...tapBind(onUseNovoFuturo)}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-fuchsia-400 bg-gradient-to-r from-fuchsia-600 to-cyan-500 px-3 py-2 text-xs font-display font-black text-white shadow-lg hover:brightness-110 active:scale-95 cursor-pointer"
              >
                <Sparkles className="h-4 w-4" />
                <span>USAR NOVO FUTURO [H] · Auto-Reanimar (x{hud.novoFuturoCount})</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Lojinha ("Novo Futuro") Vending Machine Shop Modal */}
      {hud.isVendingOpen && (
        <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-5">
          <div className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl border border-fuchsia-500/60 bg-zinc-950 shadow-[0_20px_60px_rgba(217,70,239,0.28)] overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-gradient-to-r from-zinc-950 via-fuchsia-950/35 to-zinc-950 px-4 py-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-fuchsia-400/70 bg-fuchsia-500/20 text-fuchsia-300">
                  <ShoppingBag className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-display text-base sm:text-lg font-black text-white leading-tight">
                    LOJINHA TÁTICA · NOVO FUTURO
                  </h2>
                  <p className="text-[11px] text-zinc-400">
                    Compre o cartão Novo Futuro e suprimentos com Ouro
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <div className="rounded-lg border border-yellow-400/60 bg-yellow-500/15 px-2.5 py-1 font-mono-num text-xs font-black text-yellow-300">
                  {hud.gold} OURO
                </div>
                <div className="flex items-center gap-1 rounded-lg border border-fuchsia-400/50 bg-fuchsia-500/15 px-2.5 py-1 text-xs font-bold text-fuchsia-200">
                  <RotateCcw className="h-3.5 w-3.5 text-fuchsia-300" />
                  <span>{hud.chancesLeft} Chances</span>
                </div>
                {onCloseVending && (
                  <button
                    onClick={onCloseVending}
                    className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1 text-xs font-bold text-zinc-200 hover:bg-zinc-800 cursor-pointer"
                  >
                    Fechar [ESC]
                  </button>
                )}
              </div>
            </div>

            <div className="overflow-y-auto p-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {hud.vendingItems.map((item) => {
                const canAfford = hud.gold >= item.price;
                const blocked = Boolean(item.disabled) || !canAfford;
                const isNovoFuturo = item.id === 'novo_futuro';
                return (
                  <div
                    key={item.id}
                    className={`flex flex-col justify-between gap-2 rounded-xl border p-3 ${
                      isNovoFuturo
                        ? 'sm:col-span-2 border-fuchsia-400/80 bg-gradient-to-r from-fuchsia-950/60 via-zinc-900 to-cyan-950/50'
                        : 'border-zinc-800 bg-zinc-900/85'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="font-display text-sm font-black text-white">
                            {item.name}
                          </span>
                          {item.badge && (
                            <span
                              className={`rounded px-1.5 py-0.5 text-[9px] font-black ${
                                isNovoFuturo
                                  ? 'bg-fuchsia-500 text-white'
                                  : 'bg-amber-500/20 text-amber-300 border border-amber-400/40'
                              }`}
                            >
                              {item.badge}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-zinc-300 mt-0.5">{item.description}</p>
                        {item.disabledReason && (
                          <p className="text-[10px] font-semibold text-amber-400 mt-1">
                            {item.disabledReason}
                          </p>
                        )}
                      </div>
                      <div className="shrink-0 text-right">
                        <div className="font-mono-num text-sm font-black text-yellow-300">
                          {item.price}
                        </div>
                        <div className="text-[9px] font-bold text-zinc-400">OURO</div>
                      </div>
                    </div>

                    <button
                      onClick={() => onBuyVendingItem?.(item.id)}
                      disabled={blocked}
                      className={`w-full rounded-lg py-1.5 font-display text-xs font-black transition-all ${
                        blocked
                          ? 'bg-zinc-800 text-zinc-500 cursor-not-allowed'
                          : isNovoFuturo
                          ? 'bg-gradient-to-r from-fuchsia-500 to-cyan-400 text-zinc-950 hover:brightness-110 cursor-pointer active:scale-98'
                          : 'bg-amber-500 text-zinc-950 hover:bg-amber-400 cursor-pointer active:scale-98'
                      }`}
                    >
                      {item.disabled
                        ? 'INDISPONÍVEL'
                        : !canAfford
                        ? `FALTA ${item.price - hud.gold} OURO`
                        : `COMPRAR (${item.price} OURO)`}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Full Tactical Map Modal [M] */}
      {showFullMap && (
        <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-xl rounded-2xl border border-zinc-800 bg-zinc-950 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-white">
                {hud.matchMode === 'gladiadores'
                  ? `ARENA GLADIADORES — ${hud.gladiatorsRound?.arenaName || 'MD5'}`
                  : hud.matchMode === 'treinamento'
                  ? 'PARQUE DE TREINAMENTO — TIRO, ÁGUA & GRAU'
                  : hud.mapId === 'inubia'
                  ? 'MAPA REAL — INÚBIA PAULISTA (SP)'
                  : hud.mapId === 'laguna'
                  ? 'MAPA TÁTICO — LAGOA PARAÍSO (PRANCHAS)'
                  : hud.mapId === 'bermuda2'
                  ? 'MAPA TÁTICO — BERMUDA #2 (3D CLÁSSICO)'
                  : 'MAPA TÁTICO — ILHA BERMUDAS'}
              </h2>
              <button
                onClick={() => setShowFullMap(false)}
                className="rounded-lg border border-zinc-700 px-3 py-1 text-xs text-zinc-300 hover:text-white cursor-pointer"
              >
                Fechar [M]
              </button>
            </div>

            <svg viewBox="0 0 100 100" className="w-full aspect-square rounded-xl border border-zinc-800">
              {hud.matchMode === 'gladiadores' ? (
                <>
                  <rect width="100" height="100" fill="#18181b" />
                  <rect x="6" y="6" width="88" height="88" fill="#27272a" stroke="#f59e0b" strokeWidth="1.2" />
                  <line x1="50" y1="6" x2="50" y2="94" stroke="#52525b" strokeWidth="0.9" strokeDasharray="2 2" />
                  <text x="50" y="16" textAnchor="middle" fill="#fbbf24" fontSize="3.2" fontWeight="bold">
                    ARENA GLADIADORES
                  </text>
                </>
              ) : hud.matchMode === 'treinamento' ? (
                <>
                  <rect width="100" height="100" fill="#0c4a6e" />
                  <rect x="6" y="6" width="88" height="88" fill="#3f6212" stroke="#94a3b8" strokeWidth="1" />
                  <line x1="6" y1="50" x2="94" y2="50" stroke="#facc15" strokeWidth="1" strokeDasharray="2 2" />
                  <text x="50" y="25" textAnchor="middle" fill="#fef08a" fontSize="3.2" fontWeight="bold">
                    ESTANDE DE TIRO
                  </text>
                  <text x="50" y="75" textAnchor="middle" fill="#fca5a5" fontSize="3.2" fontWeight="bold">
                    ZONA DE COMBATE
                  </text>
                </>
              ) : hud.mapId === 'inubia' ? (
                <>
                  <rect width="100" height="100" fill="#4d7c0f" />
                  <rect
                    x={mapCoord(-112)}
                    y={mapCoord(-112)}
                    width={mapRadius(224)}
                    height={mapRadius(224)}
                    fill="#657b52"
                    stroke="#94a3b8"
                    strokeWidth="0.6"
                  />
                  {[0, 46, -46, -90, 90].map((sx) => (
                    <line
                      key={`fmx_${sx}`}
                      x1={mapCoord(sx)}
                      y1={mapCoord(-112)}
                      x2={mapCoord(sx)}
                      y2={mapCoord(112)}
                      stroke="#334155"
                      strokeWidth="1.5"
                    />
                  ))}
                  {[-96, -56, -18, 26, 68, 102].map((sz) => (
                    <line
                      key={`fmz_${sz}`}
                      x1={mapCoord(-112)}
                      y1={mapCoord(sz)}
                      x2={mapCoord(112)}
                      y2={mapCoord(sz)}
                      stroke="#334155"
                      strokeWidth="1.5"
                    />
                  ))}
                  {INUBIA_POIS.map((p) => (
                    <text
                      key={p.name}
                      x={mapCoord(p.x)}
                      y={mapCoord(p.z) - 2}
                      textAnchor="middle"
                      fill="#fef3c7"
                      fontSize="2.6"
                      fontWeight="bold"
                    >
                      {p.name}
                    </text>
                  ))}
                </>
              ) : hud.mapId === 'laguna' ? (
                <>
                  <rect width="100" height="100" fill="#0369a1" />
                  <circle cx="50" cy="50" r="45" fill="#4d7c0f" stroke="#e2d1a0" strokeWidth="1.5" />
                  <circle cx="50" cy="50" r="20" fill="#06b6d4" stroke="#67e8f9" strokeWidth="1" />
                  <circle cx="50" cy="50" r="6" fill="#d6c08d" stroke="#f59e0b" strokeWidth="0.9" />
                  {LAGUNA_POIS.map((p) => (
                    <g key={p.name}>
                      <circle cx={mapCoord(p.x)} cy={mapCoord(p.z)} r="1.2" fill="#22d3ee" />
                      <text
                        x={mapCoord(p.x)}
                        y={mapCoord(p.z) - 2}
                        textAnchor="middle"
                        fill="#fef3c7"
                        fontSize="2.5"
                        fontWeight="bold"
                      >
                        {p.name}
                      </text>
                    </g>
                  ))}
                </>
              ) : hud.mapId === 'bermuda2' ? (
                <>
                  <rect width="100" height="100" fill="#0c4a6e" />
                  <circle cx="50" cy="50" r="44" fill="#4d7c0f" stroke="#d6c08d" strokeWidth="1.5" />
                  {BERMUDA2_POIS.map((p) => (
                    <g key={p.name}>
                      <line
                        x1={mapCoord(-49)}
                        y1={mapCoord(103)}
                        x2={mapCoord(p.x)}
                        y2={mapCoord(p.z)}
                        stroke="#52525b"
                        strokeWidth="0.9"
                      />
                      <text
                        x={mapCoord(p.x)}
                        y={mapCoord(p.z) - 2}
                        textAnchor="middle"
                        fill="#fef3c7"
                        fontSize="2.6"
                        fontWeight="bold"
                      >
                        {p.name}
                      </text>
                    </g>
                  ))}
                </>
              ) : (
                <>
                  <rect width="100" height="100" fill="#0c4a6e" />
                  <circle cx="50" cy="50" r="46" fill="#3f6212" stroke="#d6c08d" strokeWidth="1.5" />
                  {POIS.map((p) => (
                    <g key={p.name}>
                      <line
                        x1={mapCoord(0)}
                        y1={mapCoord(-80)}
                        x2={mapCoord(p.x)}
                        y2={mapCoord(p.z)}
                        stroke="#52525b"
                        strokeWidth="0.9"
                      />
                      <text
                        x={mapCoord(p.x)}
                        y={mapCoord(p.z) - 2}
                        textAnchor="middle"
                        fill="#fef3c7"
                        fontSize="2.8"
                        fontWeight="bold"
                      >
                        {p.name}
                      </text>
                    </g>
                  ))}
                </>
              )}
              <circle
                cx={mapCoord(hud.safeZone.currentX)}
                cy={mapCoord(hud.safeZone.currentZ)}
                r={mapRadius(hud.safeZone.currentRadius)}
                fill="none"
                stroke="#3b82f6"
                strokeWidth="1.1"
              />
              <circle
                cx={mapCoord(hud.safeZone.targetX)}
                cy={mapCoord(hud.safeZone.targetZ)}
                r={mapRadius(hud.safeZone.targetRadius)}
                fill="none"
                stroke="#ffffff"
                strokeWidth="0.8"
                strokeDasharray="1.8 1.8"
              />
              {hud.minimapBlips.map((b, i) => (
                <circle
                  key={`fm_${i}`}
                  cx={mapCoord(b.x)}
                  cy={mapCoord(b.z)}
                  r={
                    b.type === 'airdrop'
                      ? 1.8
                      : b.type === 'ally'
                      ? 1.8
                      : b.type === 'vending'
                      ? 1.7
                      : 1.3
                  }
                  fill={
                    b.type === 'bot_fire'
                      ? '#ef4444'
                      : b.type === 'ally'
                      ? '#22c55e'
                      : b.type === 'airdrop'
                      ? '#facc15'
                      : b.type === 'vending'
                      ? '#e879f9'
                      : '#38bdf8'
                  }
                />
              ))}
              <circle cx={mapCoord(hud.playerX)} cy={mapCoord(hud.playerZ)} r="2.1" fill="#f59e0b" stroke="#000" strokeWidth="0.5" />
            </svg>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400">
              <span>Azul: Zona Atual · Branco: Próxima Zona</span>
              <span>Verde: Aliado · Amarelo: Airdrop · Roxo: Lojinha · Ciano: Veículo</span>
            </div>
          </div>
        </div>
      )}

      {/* Pause Menu [P] */}
      {showPause && (
        <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-sm max-h-[90vh] overflow-y-auto rounded-2xl border border-zinc-800 bg-zinc-950 p-6 space-y-4">
            <h2 className="font-display text-xl font-bold text-white">PARTIDA PAUSADA</h2>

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

            <div>
              <div className="flex justify-between text-xs text-zinc-300 mb-1">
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

            <label className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-900 p-3 text-xs text-zinc-200 cursor-pointer">
              <span>Coleta Automática</span>
              <input
                type="checkbox"
                checked={settings.autoLoot}
                onChange={(e) => onUpdateSettings({ autoLoot: e.target.checked })}
                className="accent-amber-500"
              />
            </label>

            <label className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-900 p-3 text-xs text-zinc-200 cursor-pointer">
              <span>👣 Indicador de Passos e Tiros na Mira</span>
              <input
                type="checkbox"
                checked={settings.soundVisualizer !== false}
                onChange={(e) => onUpdateSettings({ soundVisualizer: e.target.checked })}
                className="accent-amber-500"
              />
            </label>

            <label className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-900 p-3 text-xs text-zinc-200 cursor-pointer">
              <span>📱 Tela Cheia Persistente</span>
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
                className="accent-amber-500"
              />
            </label>

            <div>
              <div className="flex justify-between text-xs text-zinc-300 mb-1">
                <span>Modificação de HUD (Botões)</span>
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

            <div>
              <div className="flex justify-between text-xs text-zinc-300 mb-1">
                <span>Tamanho Tela Boyah / Morte</span>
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
              <div className="flex justify-between text-xs text-zinc-300 mb-1">
                <span>Proporção da Interface (UI)</span>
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

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const cleaned = secretCode.replace(/[\s#]/g, '');
                if (cleaned.toLowerCase() === 'trailer') {
                  setSecretCode('');
                  setSecretCodeMsg(null);
                  setShowPause(false);
                  onOpenTrailerCode?.();
                } else if (cleaned.toLowerCase() === 'elgato') {
                  setSecretCode('');
                  setSecretCodeMsg(null);
                  setShowPause(false);
                  onOpenElGato?.();
                } else if (cleaned === '25112015') {
                  setSecretCode('');
                  setSecretCodeMsg(null);
                  setShowPause(false);
                  onOpenBadApple?.();
                } else if (cleaned === '2015') {
                  setSecretCode('');
                  setSecretCodeMsg(null);
                  setShowPause(false);
                  onOpenPromo2015?.();
                } else if (cleaned.length > 0) {
                  setSecretCodeMsg('Código inválido.');
                }
              }}
              className="rounded-xl border border-zinc-800 bg-zinc-900/90 p-3 space-y-2"
            >
              <div className="flex items-center justify-between text-xs font-bold text-zinc-200">
                <span>Código Secreto</span>
                {secretCodeMsg && <span className="text-[11px] text-red-400">{secretCodeMsg}</span>}
              </div>
              <div className="flex items-center gap-2 min-w-0">
                <input
                  type="text"
                  inputMode="text"
                  value={secretCode}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSecretCode(val);
                    setSecretCodeMsg(null);
                    const cleaned = val.replace(/[\s#]/g, '');
                    if (cleaned.toLowerCase() === 'trailer') {
                      setSecretCode('');
                      setShowPause(false);
                      onOpenTrailerCode?.();
                    } else if (cleaned.toLowerCase() === 'elgato') {
                      setSecretCode('');
                      setShowPause(false);
                      onOpenElGato?.();
                    } else if (cleaned === '25112015') {
                      setSecretCode('');
                      setShowPause(false);
                      onOpenBadApple?.();
                    } else if (cleaned === '2015') {
                      setSecretCode('');
                      setShowPause(false);
                      onOpenPromo2015?.();
                    }
                  }}
                  placeholder="Digite o código..."
                  className="min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs font-mono text-white placeholder:text-zinc-500 focus:border-amber-400 focus:outline-none"
                />
                <button
                  type="submit"
                  className="shrink-0 rounded-lg bg-zinc-100 px-3 py-1.5 text-xs font-black text-zinc-950 hover:bg-white cursor-pointer"
                >
                  ATIVAR
                </button>
              </div>
            </form>

            <div className="flex flex-col gap-2 pt-2">
              <button
                onClick={() => {
                  setShowPause(false);
                  if (!settings.showTouchControls) onRequestPointerLock();
                }}
                className="w-full rounded-xl bg-amber-500 py-2.5 font-display text-sm font-bold text-zinc-950 hover:bg-amber-400 cursor-pointer"
              >
                CONTINUAR PARTIDA
              </button>
              <button
                onClick={() => {
                  setShowPause(false);
                  onQuitToLobby();
                }}
                className="w-full rounded-xl border border-red-800 bg-red-950/60 py-2.5 font-display text-sm font-bold text-red-300 hover:bg-red-900/60 cursor-pointer"
              >
                SAIR PARA O LOBBY
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Centro Cultural Proximity Button for Gustavo Yokoyama's PC */}
      {nearCentroCultural && !showGustavoBrowser && (
        <div className="fixed left-1/2 bottom-28 -translate-x-1/2 z-30 pointer-events-auto">
          <button
            onClick={() => setShowGustavoBrowser(true)}
            className="flex items-center gap-2 rounded-xl border-2 border-purple-500 bg-purple-950/92 px-5 py-3 text-xs md:text-sm font-bold text-purple-200 shadow-2xl hover:bg-purple-900 cursor-pointer animate-bounce"
          >
            <span>💻 Acessar PC de Gustavo Yokoyama (Google / App Ao Vivo)</span>
          </button>
        </div>
      )}

      {/* Google Browser Simulation Modal with Live Canvas Simulator */}
      {showGustavoBrowser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 pointer-events-auto">
          <div className="flex flex-col h-[85vh] w-[90vw] max-w-5xl rounded-2xl border border-zinc-700 bg-zinc-950 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-zinc-800 bg-zinc-900 px-4 py-2.5">
              <div className="flex items-center gap-2">
                <div className="h-3 w-3 rounded-full bg-red-500" />
                <div className="h-3 w-3 rounded-full bg-yellow-500" />
                <div className="h-3 w-3 rounded-full bg-green-500" />
                <span className="ml-3 text-xs font-semibold text-zinc-300">Google Chrome - Centro Cultural Inúbia Paulista (Gustavo Yokoyama)</span>
              </div>
              <button
                onClick={() => setShowGustavoBrowser(false)}
                className="rounded-lg bg-zinc-800 px-3 py-1 text-xs font-bold text-zinc-300 hover:bg-zinc-700 cursor-pointer"
              >
                ✕ Fechar Janela
              </button>
            </div>
            <div className="flex items-center gap-2 border-b border-zinc-800 bg-zinc-950 px-4 py-2">
              <div className="flex flex-1 items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs text-green-400 font-mono">
                <span>🔒</span>
                <span>https://ais-pre-ubttc2h47d4qulrallsasb-146046715944.us-west2.run.app/</span>
              </div>
            </div>
            <div className="relative flex-1 bg-zinc-900 flex items-center justify-center p-4">
              <GustavoLiveSimulator />
            </div>
          </div>
        </div>
      )}
      </div>
    </div>
  );
};

const GustavoLiveSimulator: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    let planeX = 60;
    let charY = 90;
    let charVy = 0;
    let isJumping = false;

    const render = () => {
      animId = requestAnimationFrame(render);
      ctx.fillStyle = '#0c4a6e';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.fillStyle = '#3f6212';
      ctx.fillRect(0, canvas.height - 90, canvas.width, 90);

      planeX = (planeX + 1.8) % (canvas.width + 120);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(planeX - 45, 70, 90, 28);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 13px sans-serif';
      ctx.fillText('INÚBIA PAULISTA 3D - AO VIVO', planeX - 40, 88);

      if (Math.sin(Date.now() * 0.003) > 0) {
        isJumping = true;
        charVy += 0.15;
        charY += charVy;
        if (charY > canvas.height - 130) charY = canvas.height - 130;
      } else {
        isJumping = false;
        charVy = 0;
        charY = 100;
      }

      ctx.fillStyle = '#ef4444';
      ctx.fillRect(planeX - 6, charY, 20, 38);
      ctx.fillStyle = '#fde68a';
      ctx.beginPath();
      ctx.arc(planeX + 4, charY - 8, 9, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(9, 9, 11, 0.85)';
      ctx.fillRect(20, 20, 260, 65);
      ctx.fillStyle = '#fef3c7';
      ctx.font = 'bold 15px sans-serif';
      ctx.fillText('GUSTAVO YOKOYAMA · JUMP PHASE', 32, 44);
      ctx.fillStyle = '#38bdf8';
      ctx.font = '12px sans-serif';
      ctx.fillText('Servidor: Inúbia Paulista 3D #1 [60 FPS]', 32, 66);
    };

    render();
    return () => cancelAnimationFrame(animId);
  }, []);

  return (
    <div className="relative flex flex-col h-full w-full bg-zinc-950 items-center justify-center p-4">
      <canvas ref={canvasRef} width={800} height={450} className="rounded-xl border border-zinc-700 shadow-2xl max-w-full" />
      <div className="mt-3 text-xs text-zinc-400 font-semibold text-center">
        Simulador em Tempo Real do Servidor Inúbia Paulista 3D · Rodando no PC de Gustavo Yokoyama
      </div>
    </div>
  );
};
