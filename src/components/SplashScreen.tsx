import React, { useState } from 'react';
import { Film, KeyRound, LogOut, Music, Plane, Snowflake, Sparkles, TreePine, User, UserCheck, X } from 'lucide-react';
import { GameSettings, ServerUser } from '../game/types';
import { parseToonShortCode, ToonShortCode } from '../game/toonShortsData';

interface SplashScreenProps {
  user: ServerUser | null;
  settings: GameSettings;
  loadingProgress: number | null;
  splashTheme?: 'christmas' | 'classic';
  onChangeSplashTheme?: (theme: 'christmas' | 'classic') => void;
  onChristmasAction?: (action: 'snowball' | 'party' | 'tree') => void;
  onUpdateSettings: (s: Partial<GameSettings>) => void;
  onStartGame: () => void;
  onPlayGuest?: () => void;
  onOpenAccount: () => void;
  onLogout: () => void;
  onOpenTrailer: () => void;
  onOpenChristmasPack?: () => void;
  onOpenCutscene: () => void;
  onOpenBadApple?: () => void;
  onOpenPromo2015?: () => void;
  onOpenElGato?: () => void;
  onOpenTrailerCode?: () => void;
  onOpenPoolCode?: () => void;
  onOpenToonShort?: (code: ToonShortCode) => void;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({
  user,
  settings,
  loadingProgress,
  splashTheme = 'christmas',
  onChangeSplashTheme,
  onChristmasAction,
  onUpdateSettings,
  onStartGame,
  onPlayGuest,
  onOpenAccount,
  onLogout,
  onOpenTrailer,
  onOpenChristmasPack,
  onOpenCutscene,
  onOpenBadApple,
  onOpenPromo2015,
  onOpenElGato,
  onOpenTrailerCode,
  onOpenPoolCode,
  onOpenToonShort,
}) => {
  const isXmas = splashTheme === 'christmas';
  const isLoading = loadingProgress !== null;
  const [showCodeModal, setShowCodeModal] = useState(false);
  const [codeValue, setCodeValue] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);

  const tryActivateCode = (raw: string, isSubmit = false): boolean => {
    const cleaned = raw.replace(/[\s#]/g, '');
    const lower = cleaned.toLowerCase();
    if (cleaned === '1') {
      setCodeValue('');
      setCodeError(null);
      setShowCodeModal(false);
      onOpenPoolCode?.();
      return true;
    }
    const toonCode = parseToonShortCode(cleaned);
    if (toonCode && (isSubmit || toonCode === '3' || toonCode === '4')) {
      setCodeValue('');
      setCodeError(null);
      setShowCodeModal(false);
      onOpenToonShort?.(toonCode);
      return true;
    }
    if (lower === 'trailer') {
      setCodeValue('');
      setCodeError(null);
      setShowCodeModal(false);
      onOpenTrailerCode?.();
      return true;
    }
    if (lower === 'elgato') {
      setCodeValue('');
      setCodeError(null);
      setShowCodeModal(false);
      onOpenElGato?.();
      return true;
    }
    if (cleaned === '2015') {
      setCodeValue('');
      setCodeError(null);
      setShowCodeModal(false);
      onOpenPromo2015?.();
      return true;
    }
    if (cleaned === '25112015') {
      setCodeValue('');
      setCodeError(null);
      setShowCodeModal(false);
      onOpenBadApple?.();
      return true;
    }
    return false;
  };

  return (
    <div className="fixed inset-0 z-30 flex flex-col justify-between overflow-hidden pointer-events-none">
      {/* Atmospheric readability scrim & high-altitude speed lines */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at 50% 52%, rgba(9,9,11,0.34) 0%, rgba(9,9,11,0.12) 48%, rgba(9,9,11,0.52) 100%)',
        }}
      />

      {/* Subtle foreground wind-streak particles when in classic skydiving theme */}
      {!isXmas && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden opacity-45">
          <div className="splash-wind-streak left-[18%]" style={{ animationDelay: '0s' }} />
          <div className="splash-wind-streak left-[38%]" style={{ animationDelay: '0.45s' }} />
          <div className="splash-wind-streak left-[66%]" style={{ animationDelay: '0.9s' }} />
          <div className="splash-wind-streak left-[84%]" style={{ animationDelay: '0.25s' }} />
        </div>
      )}

      {/* Top Row: Region Metadata + Splash Theme Switcher (Left) & Log Out / Account Action (Right) */}
      <header className="relative z-10 shrink-0 flex flex-wrap items-start justify-between px-2.5 sm:px-7 pt-2 sm:pt-6 gap-1.5 sm:gap-2">
        <div className="flex flex-col items-start gap-1 sm:gap-2">
          <div className="text-left leading-tight drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)]">
            <div className="font-mono-num text-[10px] sm:text-xs font-bold tracking-wider text-white/90">
              {isXmas ? '1.23.0 · NATAL' : '1.22.2 · CLÁSSICO'}
            </div>
            <div className="font-display text-[11px] sm:text-sm font-bold tracking-wide text-white">
              REGIÃO: BRASIL
            </div>
          </div>

          {onChangeSplashTheme && (
            <div className="pointer-events-auto flex items-center gap-1 rounded-md border border-white/20 bg-zinc-950/75 p-0.5 sm:p-1 backdrop-blur-sm shadow-lg">
              <button
                type="button"
                onClick={() => onChangeSplashTheme('christmas')}
                className={`flex items-center gap-1 rounded px-1.5 sm:px-2 py-0.5 sm:py-1 font-display text-[9px] sm:text-xs font-bold tracking-wide transition-colors cursor-pointer ${
                  isXmas
                    ? 'bg-red-600 text-white shadow-[0_0_12px_rgba(220,38,38,0.6)]'
                    : 'text-zinc-300 hover:text-white'
                }`}
                title="Tela Interativa de Natal com Kael na Neve"
              >
                <Snowflake className="h-3 w-3" />
                <span>NATAL</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeSplashTheme('classic')}
                className={`flex items-center gap-1 rounded px-1.5 sm:px-2 py-0.5 sm:py-1 font-display text-[9px] sm:text-xs font-bold tracking-wide transition-colors cursor-pointer ${
                  !isXmas
                    ? 'bg-sky-500 text-zinc-950 shadow-[0_0_12px_rgba(56,189,248,0.6)]'
                    : 'text-zinc-300 hover:text-white'
                }`}
                title="Tela Clássica Voando no Céu"
              >
                <Plane className="h-3 w-3" />
                <span>VOANDO NO CÉU</span>
              </button>
            </div>
          )}
        </div>

        <div className="pointer-events-auto flex items-center gap-1 sm:gap-2 overflow-x-auto no-scrollbar max-w-full">
          <button
            onClick={onOpenCutscene}
            disabled={isLoading}
            className="flex items-center gap-1 sm:gap-2 bg-gradient-to-r from-amber-400 to-orange-500 hover:brightness-110 disabled:opacity-50 text-zinc-950 px-2 py-1 sm:px-3.5 sm:py-2 rounded-md font-display text-[10px] sm:text-sm font-black tracking-wider shadow-[0_0_15px_rgba(245,158,11,0.5)] transition-transform active:scale-95 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Film className="h-3 w-3 sm:h-4 sm:w-4 stroke-[2.5]" />
            <span className="sm:hidden">CUTSCENE</span>
            <span className="hidden sm:inline">CUTSCENE 3D (1 MIN)</span>
          </button>
          <button
            onClick={onOpenTrailer}
            disabled={isLoading}
            className="hidden sm:flex items-center gap-2 bg-zinc-800/90 hover:bg-zinc-700 disabled:opacity-50 text-zinc-200 hover:text-white px-3 py-2 rounded-md font-display text-xs sm:text-sm font-bold tracking-wider shadow-lg transition-transform active:scale-95 whitespace-nowrap shrink-0 cursor-pointer border border-zinc-700"
          >
            TRAILER & CAPA
          </button>
          <button
            onClick={() => {
              setCodeError(null);
              setShowCodeModal(true);
            }}
            disabled={isLoading}
            className="flex items-center gap-1 bg-zinc-900/90 hover:bg-zinc-800 disabled:opacity-50 text-amber-300 px-2 py-1 sm:px-3 sm:py-2 rounded-md font-display text-[10px] sm:text-xs font-bold tracking-wider shadow-lg transition-transform active:scale-95 whitespace-nowrap shrink-0 cursor-pointer border border-amber-500/40"
            title="Digitar Código Secreto"
          >
            <KeyRound className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
            <span>CÓDIGO</span>
          </button>
          {user ? (
            <button
              onClick={onLogout}
              disabled={isLoading}
              className="flex items-center gap-1 sm:gap-2 bg-white hover:bg-zinc-100 disabled:opacity-50 text-zinc-950 px-2 py-1 sm:px-4 sm:py-2 rounded-md font-display text-[10px] sm:text-sm font-bold tracking-wider shadow-lg transition-transform active:scale-95 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="h-3 w-3 sm:h-4 sm:w-4" />
              SAIR
            </button>
          ) : (
            <button
              onClick={onOpenAccount}
              disabled={isLoading}
              className="flex items-center gap-1 sm:gap-2 bg-white/95 hover:bg-white disabled:opacity-50 text-zinc-950 px-2 py-1 sm:px-4 sm:py-2 rounded-md font-display text-[10px] sm:text-sm font-bold tracking-wider shadow-lg transition-transform active:scale-95 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <User className="h-3 w-3 sm:h-4 sm:w-4" />
              CONTA
            </button>
          )}
        </div>
      </header>

      {/* Center Focal Anchor: Game Emblem Logo + COMEÇAR O JOGO CTA or Loading Bar */}
      <main className="relative z-10 flex-1 min-h-0 overflow-y-auto flex flex-col items-center justify-center px-3 text-center my-auto py-1">
        <div className="flex flex-col items-center max-w-2xl w-full">
          {/* Custom Tactical Wordmark inspired by Bermuda drop splash */}
          <div className="relative select-none drop-shadow-[0_8px_24px_rgba(0,0,0,0.85)]">
            <div className="flex items-center justify-center gap-1 sm:gap-2 font-display font-black italic tracking-wider text-3xl sm:text-6xl md:text-7xl text-white">
              <span>F</span>
              {/* Tactical Amber Combat Knife replacing the "I" */}
              <svg
                viewBox="0 0 36 84"
                className="h-9 sm:h-16 md:h-20 w-auto drop-shadow-[0_4px_12px_rgba(245,158,11,0.65)] -mx-0.5"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id="bladeGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#fef08a" />
                    <stop offset="55%" stopColor="#f59e0b" />
                    <stop offset="100%" stopColor="#ea580c" />
                  </linearGradient>
                </defs>
                <path d="M18 2 L27 16 L24 54 L12 54 L12 16 Z" fill="url(#bladeGrad)" />
                <path d="M12 24 L16 27 L12 30 L16 33 L12 36" fill="#09090b" opacity="0.55" />
                <rect x="6" y="54" width="24" height="5" rx="2" fill="#f59e0b" />
                <rect x="13" y="59" width="10" height="19" rx="2" fill="#d97706" />
                <path d="M11 78 L25 78 L18 83 Z" fill="#f59e0b" />
              </svg>
              <span>RESTORM</span>
            </div>

            <div
              className={`mt-0.5 font-display text-xs sm:text-xl md:text-2xl font-black italic tracking-[0.26em] sm:tracking-[0.34em] ${
                isXmas ? 'text-red-400 drop-shadow-[0_2px_8px_rgba(220,38,38,0.65)]' : 'text-amber-400'
              }`}
            >
              {isXmas ? 'ESPECIAL DE NATAL · NEVE' : 'ROYALE · BERMUDA'}
            </div>
          </div>

          {isLoading ? (
            <div className="mt-4 sm:mt-9 w-full max-w-md rounded-xl border border-amber-400/50 bg-zinc-950/90 px-4 py-3 sm:px-5 sm:py-4 shadow-[0_12px_36px_rgba(0,0,0,0.85)]">
              <div className="flex items-center justify-between text-[11px] sm:text-xs font-display font-bold tracking-wider text-amber-300 mb-2">
                <span>CARREGANDO FIRESTORM...</span>
                <span className="font-mono-num text-white">{Math.min(100, Math.round(loadingProgress))}%</span>
              </div>
              <div className="h-3 w-full overflow-hidden rounded-full border border-zinc-800 bg-zinc-900">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-amber-500 via-yellow-400 to-orange-500 transition-[width] duration-75"
                  style={{ width: `${Math.min(100, Math.max(4, loadingProgress))}%` }}
                />
              </div>
              <div className="mt-2 text-[10px] font-medium text-zinc-400 tracking-wide">
                Preparando personagem e conexão com a Ilha Bermudas...
              </div>
            </div>
          ) : (
            <>
              <button
                onClick={onStartGame}
                className="pointer-events-auto mt-3 sm:mt-8 min-w-[210px] sm:min-w-[300px] bg-gradient-to-b from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-zinc-950 font-display text-sm sm:text-xl font-black tracking-wider px-6 py-2.5 sm:px-8 sm:py-4 rounded-md shadow-[0_10px_34px_rgba(245,158,11,0.45)] border border-yellow-200/70 transition-all duration-150 active:scale-95 whitespace-nowrap cursor-pointer"
              >
                COMEÇAR O JOGO
              </button>

              {!user && onPlayGuest && (
                <button
                  onClick={onPlayGuest}
                  className="pointer-events-auto mt-2 min-w-[210px] sm:min-w-[300px] flex items-center justify-center gap-2 bg-zinc-950/88 hover:bg-zinc-900 text-white font-display text-xs sm:text-base font-black tracking-wider px-5 py-2 sm:px-7 sm:py-3 rounded-md border border-white/30 hover:border-amber-400/80 shadow-[0_8px_24px_rgba(0,0,0,0.65)] transition-all duration-150 active:scale-95 whitespace-nowrap cursor-pointer"
                >
                  <UserCheck className="h-4 w-4 text-amber-400" />
                  <span>MODO CONVIDADO</span>
                </button>
              )}

              {isXmas && onChristmasAction && (
                <div className="pointer-events-auto mt-2 sm:mt-3 flex flex-wrap items-center justify-center gap-1 sm:gap-2">
                  <button
                    type="button"
                    onClick={() => onChristmasAction('snowball')}
                    className="flex items-center gap-1.5 rounded-md border border-sky-300/40 bg-sky-950/80 hover:bg-sky-900 px-3 py-1.5 text-[11px] sm:text-xs font-display font-bold tracking-wide text-sky-100 shadow-lg transition-transform active:scale-95 cursor-pointer"
                  >
                    <Snowflake className="h-3.5 w-3.5 text-sky-300" />
                    <span>BOLA DE NEVE</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onChristmasAction('party')}
                    className="flex items-center gap-1.5 rounded-md border border-red-400/50 bg-red-950/85 hover:bg-red-900 px-3 py-1.5 text-[11px] sm:text-xs font-display font-bold tracking-wide text-red-100 shadow-lg transition-transform active:scale-95 cursor-pointer"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                    <span>FESTA COM KAEL</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onChristmasAction('tree')}
                    className="flex items-center gap-1.5 rounded-md border border-emerald-400/45 bg-emerald-950/85 hover:bg-emerald-900 px-3 py-1.5 text-[11px] sm:text-xs font-display font-bold tracking-wide text-emerald-100 shadow-lg transition-transform active:scale-95 cursor-pointer"
                  >
                    <TreePine className="h-3.5 w-3.5 text-emerald-300" />
                    <span>BRILHAR ÁRVORE</span>
                  </button>
                  {onOpenChristmasPack && (
                    <button
                      type="button"
                      onClick={onOpenChristmasPack}
                      className="flex items-center gap-1.5 rounded-md border border-amber-300/60 bg-gradient-to-r from-amber-500/90 to-rose-600/90 hover:brightness-110 px-3 py-1.5 text-[11px] sm:text-xs font-display font-black tracking-wide text-white shadow-lg transition-transform active:scale-95 cursor-pointer"
                    >
                      <Music className="h-3.5 w-3.5 text-amber-200" />
                      <span>MP3 & CAPA POSTAL</span>
                    </button>
                  )}
                </div>
              )}

              <div className="mt-2.5 flex items-center justify-center">
                <button
                  onClick={() => {
                    const nextFs = !settings.fullscreen;
                    onUpdateSettings({ fullscreen: nextFs });
                    if (nextFs) {
                      document.documentElement.requestFullscreen?.().catch(() => {});
                    } else {
                      document.exitFullscreen?.().catch(() => {});
                    }
                  }}
                  className="pointer-events-auto rounded border border-zinc-700/80 bg-zinc-950/85 px-2.5 py-1 text-[10px] font-semibold text-zinc-300 hover:text-white hover:border-amber-500 cursor-pointer transition-colors shadow"
                  title="Ativar modo tela cheia persistente"
                >
                  {settings.fullscreen ? '📱 Tela Cheia Persistente: ATIVA' : '📱 Modo Tela Cheia Persistente'}
                </button>
              </div>
            </>
          )}

          {user && (
            <p className="mt-3 text-xs sm:text-sm font-semibold text-white/90 drop-shadow">
              Conectado como <span className="text-amber-300 font-bold">{user.name}</span>
            </p>
          )}
        </div>
      </main>

      {/* Bottom Quiet Attribution Bar */}
      <footer className="relative z-10 flex items-center justify-between px-4 sm:px-7 pb-4 text-[11px] sm:text-xs font-medium text-white/80 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
        <span>
          {isXmas
            ? 'Clique na neve, na árvore ou nos personagens · Arraste para girar a câmera'
            : 'Ilha Bermudas · Salto de Paraquedas Ao Vivo'}
        </span>
        <span>Servidor Brasil Online</span>
      </footer>

      {showCodeModal && (
        <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!tryActivateCode(codeValue, true) && codeValue.trim().length > 0) {
                setCodeError('Código inválido.');
              }
            }}
            className="w-full max-w-sm rounded-2xl border border-amber-500/40 bg-zinc-950 p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-amber-400">
                <KeyRound className="h-5 w-5" />
                <h2 className="font-display text-base font-black tracking-wide text-white">
                  CÓDIGO SECRETO
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowCodeModal(false)}
                className="text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                autoFocus
                inputMode="text"
                value={codeValue}
                onChange={(e) => {
                  const val = e.target.value;
                  setCodeValue(val);
                  setCodeError(null);
                  tryActivateCode(val);
                }}
                placeholder="Digite o código..."
                className="min-w-0 flex-1 rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm font-mono text-white placeholder:text-zinc-500 focus:border-amber-400 focus:outline-none"
              />
              <button
                type="submit"
                className="shrink-0 rounded-xl bg-amber-400 px-4 py-2 font-display text-xs font-black text-zinc-950 hover:bg-amber-300 cursor-pointer"
              >
                ATIVAR
              </button>
            </div>

            {codeError && <p className="text-xs font-semibold text-red-400">{codeError}</p>}
          </form>
        </div>
      )}
    </div>
  );
};
