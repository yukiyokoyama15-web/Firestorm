import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Eye,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Subtitles,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  BadApple3DTheater,
  BadAppleCastMode,
  BadAppleTelemetry,
  BadAppleVisualMode,
} from '../game/badAppleScene';

interface BadAppleOverlayProps {
  onClose: () => void;
}

const ACT_MARKS = [
  { label: 'Maçã', time: 0 },
  { label: 'Voo', time: 14.8 },
  { label: 'Asas', time: 28.8 },
  { label: 'Adagas', time: 43.0 },
  { label: 'Katana', time: 57.5 },
  { label: 'Foice', time: 71.8 },
  { label: 'Chamas', time: 85.0 },
  { label: 'Lua', time: 99.0 },
  { label: 'Banda', time: 112.0 },
  { label: 'Olho', time: 126.0 },
  { label: 'Queda', time: 154.0 },
  { label: 'Yin-Yang', time: 189.0 },
];

function formatClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const BadAppleOverlay: React.FC<BadAppleOverlayProps> = ({ onClose }) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const theaterRef = useRef<BadApple3DTheater | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const [telemetry, setTelemetry] = useState<BadAppleTelemetry>({
    currentTime: 0,
    duration: 218.0,
    isPlaying: false,
    isMuted: false,
    actIndex: 1,
    actTitle: 'ATO I · A MAÇÃ PROIBIDA',
    lyricJp: '— Bad Apple!! · Remake 3D —',
    lyricPt: 'Código 25112015 · Reconstrução Completa em 3D',
    visualMode: 'pure',
    castMode: 'firestorm',
    beatEnergy: 0,
  });
  const [controlsCollapsed, setControlsCollapsed] = useState(false);
  const [showLyrics, setShowLyrics] = useState(true);
  const [hasStartedPlayback, setHasStartedPlayback] = useState(false);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const theater = new BadApple3DTheater(container, (t) => {
      setTelemetry(t);
      if (t.isPlaying) {
        setHasStartedPlayback(true);
      }
    });
    theaterRef.current = theater;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
      } else if (e.key === 'h' || e.key === 'H') {
        e.preventDefault();
        e.stopPropagation();
        setControlsCollapsed((prev) => !prev);
      } else if (e.code === 'Space') {
        e.preventDefault();
        e.stopPropagation();
        theater.togglePlayPause();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        e.stopPropagation();
        setTelemetry((cur) => {
          theater.seek(cur.currentTime + 5);
          return cur;
        });
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        e.stopPropagation();
        setTelemetry((cur) => {
          theater.seek(cur.currentTime - 5);
          return cur;
        });
      }
    };
    window.addEventListener('keydown', onKeyDown, true);

    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      theater.dispose();
      theaterRef.current = null;
    };
  }, []);

  const handleToggleMode = (e: React.MouseEvent) => {
    e.stopPropagation();
    const next: BadAppleVisualMode = telemetry.visualMode === 'pure' ? 'contour' : 'pure';
    theaterRef.current?.setVisualMode(next);
  };

  const handleToggleCast = (e: React.MouseEvent) => {
    e.stopPropagation();
    const next: BadAppleCastMode = telemetry.castMode === 'firestorm' ? 'touhou' : 'firestorm';
    theaterRef.current?.setCastMode(next);
  };

  const handleToggleMute = (e: React.MouseEvent) => {
    e.stopPropagation();
    theaterRef.current?.setMuted(!telemetry.isMuted);
  };

  return (
    <div className="fixed inset-0 z-[80] overflow-hidden bg-black select-none font-sans">
      {/* Real-time 3D WebGL Bad Apple!! Remake */}
      <div
        ref={mountRef}
        className="absolute inset-0 cursor-pointer"
        onClick={() => theaterRef.current?.togglePlayPause()}
      />

      {/* Minimal Top Bar (solid rgba surfaces, zero backdrop-filter over WebGL) */}
      <div className="pointer-events-none relative z-10 flex items-center justify-between px-3 sm:px-6 pt-3 sm:pt-4 gap-2">
        <div className="pointer-events-auto flex items-center gap-2 rounded-xl border border-zinc-700/80 bg-zinc-950/92 px-3 py-1.5 shadow-xl min-w-0">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white text-black font-black text-[11px]">
            BA
          </div>
          <div className="min-w-0">
            <div className="text-[10px] font-black tracking-widest text-zinc-400 truncate">
              EASTER EGG · 25112015 · {telemetry.castMode === 'firestorm' ? 'ELENCO FIRESTORM' : 'SILHUETAS ORIGINAIS'}
            </div>
            <div className="text-xs font-bold text-white tracking-wide truncate">
              {telemetry.actTitle}
            </div>
          </div>
        </div>

        <button
          onClick={(e) => {
            e.stopPropagation();
            onClose();
          }}
          className="pointer-events-auto shrink-0 flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-950/92 px-3 py-2 text-xs font-black text-white hover:bg-white hover:text-black transition-colors shadow-xl cursor-pointer"
        >
          <X className="h-4 w-4" />
          <span className="hidden sm:inline">FECHAR [ESC]</span>
        </button>
      </div>

      {/* Prominent Play Button Overlay before playback starts */}
      {!telemetry.isPlaying && !hasStartedPlayback && (
        <div className="pointer-events-none fixed inset-0 z-10 flex items-center justify-center px-4">
          <button
            onClick={(e) => {
              e.stopPropagation();
              void theaterRef.current?.play(true);
            }}
            className="pointer-events-auto flex items-center gap-3 rounded-2xl border-2 border-white bg-zinc-950/95 px-6 py-4 text-sm sm:text-base font-black tracking-wider text-white shadow-2xl hover:bg-white hover:text-black active:scale-95 transition-all cursor-pointer"
          >
            <Play className="h-6 w-6 shrink-0 fill-current" />
            <span>DAR PLAY · BAD APPLE!! 3D</span>
          </button>
        </div>
      )}

      {/* Synced Lyrics Overlay */}
      {showLyrics && !controlsCollapsed && (telemetry.lyricJp || telemetry.lyricPt) && (
        <div
          className="pointer-events-none fixed inset-x-0 z-10 mx-auto flex justify-center px-3"
          style={{ bottom: 138 }}
        >
          <div className="max-w-[min(740px,92vw)] rounded-xl border border-zinc-700/80 bg-zinc-950/90 px-4 py-2 text-center shadow-2xl">
            {telemetry.lyricJp && (
              <div className="text-xs sm:text-base font-black tracking-wide text-white">
                {telemetry.lyricJp}
              </div>
            )}
            {telemetry.lyricPt && (
              <div className="text-[11px] sm:text-xs font-semibold text-zinc-300 mt-0.5">
                {telemetry.lyricPt}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Collapsible Bottom Cinema Control Dock */}
      <div
        className="pointer-events-none fixed inset-x-0 bottom-3 z-20 mx-auto flex flex-col items-center transition-transform duration-300 px-2"
        style={{
          maxWidth: 'min(920px, 96vw)',
          transform: controlsCollapsed ? 'translateY(calc(100% - 24px))' : 'translateY(0)',
        }}
      >
        <button
          onClick={(e) => {
            e.stopPropagation();
            setControlsCollapsed((p) => !p);
          }}
          className="pointer-events-auto mb-1 flex items-center gap-1 rounded-t-lg border border-b-0 border-zinc-700 bg-zinc-950/94 px-3 py-1 text-[10px] font-bold tracking-wider text-zinc-300 hover:text-white cursor-pointer"
        >
          {controlsCollapsed ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
          <span>{controlsCollapsed ? 'Mostrar Controles [H]' : 'Esconder Controles [H]'}</span>
        </button>

        <div className="pointer-events-auto w-full overflow-hidden rounded-2xl border border-zinc-700/90 bg-zinc-950/95 p-2.5 sm:p-3 shadow-2xl space-y-2">
          {/* Timeline Scrubber */}
          <div className="flex items-center gap-2">
            <span className="font-mono-num text-[11px] font-bold text-zinc-300 w-10 text-right shrink-0">
              {formatClock(telemetry.currentTime)}
            </span>
            <input
              type="range"
              min={0}
              max={telemetry.duration || 218.0}
              step={0.1}
              value={Math.min(telemetry.currentTime, telemetry.duration || 218.0)}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => theaterRef.current?.seek(parseFloat(e.target.value))}
              className="flex-1 min-w-0 h-1.5 rounded-lg bg-zinc-800 accent-white cursor-pointer"
            />
            <span className="font-mono-num text-[11px] font-bold text-zinc-500 w-10 shrink-0">
              {formatClock(telemetry.duration || 218.0)}
            </span>
          </div>

          {/* Transport + Act Jumps + Visual Switches */}
          <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 max-w-full min-w-0">
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  theaterRef.current?.togglePlayPause();
                }}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-black hover:bg-zinc-200 cursor-pointer"
                title={telemetry.isPlaying ? 'Pausar [ESPAÇO]' : 'Tocar [ESPAÇO]'}
              >
                {telemetry.isPlaying ? (
                  <Pause className="h-4 w-4 fill-current" />
                ) : (
                  <Play className="h-4 w-4 fill-current ml-0.5" />
                )}
              </button>

              <button
                onClick={(e) => {
                  e.stopPropagation();
                  theaterRef.current?.restart();
                }}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800 cursor-pointer"
                title="Reiniciar"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>

              <button
                onClick={handleToggleMute}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800 cursor-pointer"
                title={telemetry.isMuted ? 'Ativar Áudio' : 'Silenciar'}
              >
                {telemetry.isMuted ? (
                  <VolumeX className="h-3.5 w-3.5 text-red-400" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5" />
                )}
              </button>

              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setShowLyrics((s) => !s);
                }}
                className={`flex items-center gap-1 rounded-lg border px-2.5 h-8 text-[11px] font-bold cursor-pointer ${
                  showLyrics
                    ? 'border-white bg-white text-black'
                    : 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
                }`}
                title="Mostrar / Ocultar Letras"
              >
                <Subtitles className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Letras</span>
              </button>

              <button
                onClick={handleToggleCast}
                className={`flex items-center gap-1 rounded-lg border px-2.5 h-8 text-[11px] font-bold cursor-pointer ${
                  telemetry.castMode === 'firestorm'
                    ? 'border-white bg-white text-black'
                    : 'border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800'
                }`}
                title="Trocar entre os personagens do Firestorm e as silhuetas originais"
              >
                <Users className="h-3.5 w-3.5" />
                <span>{telemetry.castMode === 'firestorm' ? 'Firestorm' : 'Original'}</span>
              </button>

              <button
                onClick={handleToggleMode}
                className="flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 h-8 text-[11px] font-bold text-zinc-200 hover:bg-zinc-800 cursor-pointer"
                title="Alternar entre Sombra Pura P&B e Relevo 3D Monocromático"
              >
                {telemetry.visualMode === 'pure' ? (
                  <>
                    <Eye className="h-3.5 w-3.5" />
                    <span>Puro P&amp;B</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>Contorno 3D</span>
                  </>
                )}
              </button>
            </div>

            {/* 12 Act Quick Jumps */}
            <div className="hidden md:flex items-center gap-1 overflow-x-auto max-w-full min-w-0">
              {ACT_MARKS.map((m, idx) => {
                const active = telemetry.actIndex === idx + 1;
                return (
                  <button
                    key={m.label}
                    onClick={(e) => {
                      e.stopPropagation();
                      theaterRef.current?.seek(m.time);
                    }}
                    className={`rounded-md px-2 py-1 text-[10px] font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-white text-black'
                        : 'bg-zinc-900 text-zinc-400 hover:text-white hover:bg-zinc-800'
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
