import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Eye,
  Film,
  Grid3X3,
  Layers,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Subtitles,
  Terminal,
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
import {
  BAD_APPLE_ACT_MARKS,
  BAD_APPLE_FULL_DURATION,
  BadAppleRenderMode,
  BadAppleVideoEngine,
  BadAppleVideoTelemetry,
} from '../game/badAppleVideoEngine';

interface BadAppleOverlayProps {
  onClose: () => void;
}

type BadAppleExperienceMode = 'faithful' | 'remake3d';

const REMAKE_ACT_MARKS = [
  { id: 1, label: 'Maçã', time: 0 },
  { id: 2, label: 'Voo', time: 15.0 },
  { id: 3, label: 'Mansão', time: 26.8 },
  { id: 4, label: 'Castelo', time: 43.6 },
  { id: 5, label: 'Remilia', time: 56.5 },
  { id: 6, label: 'Flandre', time: 75.5 },
  { id: 7, label: 'Foice', time: 101.0 },
  { id: 8, label: 'Chamas', time: 114.5 },
  { id: 9, label: 'Banda', time: 139.0 },
  { id: 10, label: 'Reisen', time: 148.5 },
  { id: 11, label: 'Sanae', time: 170.0 },
  { id: 12, label: 'Olho', time: 181.5 },
  { id: 13, label: 'Boneca', time: 195.5 },
  { id: 14, label: 'Lua', time: 224.0 },
  { id: 15, label: 'Clímax', time: 250.0 },
  { id: 16, label: 'Yin-Yang', time: 284.0 },
];

const RENDER_MODE_META: Record<BadAppleRenderMode, { label: string; icon: React.ReactNode }> = {
  faithful: { label: 'Fiel P&B', icon: <Sparkles className="h-3.5 w-3.5" /> },
  tiles3d: { label: 'Matriz 3D', icon: <Grid3X3 className="h-3.5 w-3.5" /> },
  ascii: { label: 'ASCII', icon: <Terminal className="h-3.5 w-3.5" /> },
  original: { label: 'Original', icon: <Film className="h-3.5 w-3.5" /> },
};

const RENDER_MODE_ORDER: BadAppleRenderMode[] = ['faithful', 'tiles3d', 'ascii', 'original'];

function formatClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const BadAppleOverlay: React.FC<BadAppleOverlayProps> = ({ onClose }) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const compareVideoRef = useRef<HTMLVideoElement | null>(null);
  const videoEngineRef = useRef<BadAppleVideoEngine | null>(null);
  const theaterRef = useRef<BadApple3DTheater | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const [experience, setExperience] = useState<BadAppleExperienceMode>('remake3d');
  const [controlsCollapsed, setControlsCollapsed] = useState(false);
  const [showLyrics, setShowLyrics] = useState(true);
  const [hasStartedPlayback, setHasStartedPlayback] = useState(false);

  const [videoTelemetry, setVideoTelemetry] = useState<BadAppleVideoTelemetry>({
    currentTime: 0,
    duration: BAD_APPLE_FULL_DURATION,
    isPlaying: false,
    isMuted: false,
    actIndex: 1,
    actTitle: BAD_APPLE_ACT_MARKS[0].title,
    lyricJp: '— Bad Apple!! feat. nomico —',
    lyricPt: 'Recriação Fiel · Vídeo & Música Originais',
    renderMode: 'faithful',
    beatEnergy: 0,
    isReady: false,
    error: null,
  });

  const [remakeTelemetry, setRemakeTelemetry] = useState<BadAppleTelemetry>({
    currentTime: 0,
    duration: BAD_APPLE_FULL_DURATION,
    isPlaying: false,
    isMuted: false,
    actIndex: 1,
    actTitle: 'ATO I · REIMU & A MAÇÃ PROIBIDA',
    lyricJp: '— Bad Apple!! · Firestorm 3D (5:17) —',
    lyricPt: 'Código 25112015 · Recriação 3D Completa com Elenco Firestorm',
    visualMode: 'pure',
    castMode: 'firestorm',
    beatEnergy: 0,
    compareMode: false,
    compareOpacity: 0.62,
  });

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    setHasStartedPlayback(false);
    let activeVideo: BadAppleVideoEngine | null = null;
    let activeTheater: BadApple3DTheater | null = null;

    if (experience === 'faithful') {
      activeVideo = new BadAppleVideoEngine(container, (t) => {
        setVideoTelemetry(t);
        if (t.isPlaying) setHasStartedPlayback(true);
      });
      videoEngineRef.current = activeVideo;
      theaterRef.current = null;
    } else {
      activeTheater = new BadApple3DTheater(
        container,
        (t) => {
          setRemakeTelemetry(t);
          if (t.isPlaying) setHasStartedPlayback(true);
        },
        (t, playing) => {
          const v = compareVideoRef.current;
          if (!v || v.readyState < 1) return;
          if (playing) {
            if (v.paused) void v.play().catch(() => {});
            if (Math.abs(v.currentTime - t) > 0.16) {
              v.currentTime = t;
            }
          } else {
            if (!v.paused) v.pause();
            if (Math.abs(v.currentTime - t) > 0.04) {
              v.currentTime = t;
            }
          }
        }
      );
      theaterRef.current = activeTheater;
      videoEngineRef.current = null;
    }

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
        if (activeVideo) activeVideo.togglePlayPause();
        else activeTheater?.togglePlayPause();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        e.stopPropagation();
        if (activeVideo) {
          setVideoTelemetry((cur) => {
            activeVideo?.seek(cur.currentTime + 5);
            return cur;
          });
        } else if (activeTheater) {
          setRemakeTelemetry((cur) => {
            activeTheater?.seek(cur.currentTime + 5);
            return cur;
          });
        }
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        e.stopPropagation();
        if (activeVideo) {
          setVideoTelemetry((cur) => {
            activeVideo?.seek(cur.currentTime - 5);
            return cur;
          });
        } else if (activeTheater) {
          setRemakeTelemetry((cur) => {
            activeTheater?.seek(cur.currentTime - 5);
            return cur;
          });
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);

    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      activeVideo?.dispose();
      activeTheater?.dispose();
      videoEngineRef.current = null;
      theaterRef.current = null;
    };
  }, [experience]);

  const isFaithful = experience === 'faithful';
  const currentTime = isFaithful ? videoTelemetry.currentTime : remakeTelemetry.currentTime;
  const duration = isFaithful ? videoTelemetry.duration : remakeTelemetry.duration;
  const isPlaying = isFaithful ? videoTelemetry.isPlaying : remakeTelemetry.isPlaying;
  const isMuted = isFaithful ? videoTelemetry.isMuted : remakeTelemetry.isMuted;
  const actIndex = isFaithful ? videoTelemetry.actIndex : remakeTelemetry.actIndex;
  const actTitle = isFaithful ? videoTelemetry.actTitle : remakeTelemetry.actTitle;
  const lyricJp = isFaithful ? videoTelemetry.lyricJp : remakeTelemetry.lyricJp;
  const lyricPt = isFaithful ? videoTelemetry.lyricPt : remakeTelemetry.lyricPt;

  const handleTogglePlay = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (isFaithful) videoEngineRef.current?.togglePlayPause();
    else theaterRef.current?.togglePlayPause();
  };

  const handleRestart = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isFaithful) videoEngineRef.current?.restart();
    else {
      if (compareVideoRef.current && compareVideoRef.current.readyState >= 1) {
        compareVideoRef.current.currentTime = 0;
      }
      theaterRef.current?.restart();
    }
  };

  const handleToggleMute = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isFaithful) videoEngineRef.current?.setMuted(!videoTelemetry.isMuted);
    else theaterRef.current?.setMuted(!remakeTelemetry.isMuted);
  };

  const handleSeek = (val: number) => {
    if (isFaithful) videoEngineRef.current?.seek(val);
    else {
      if (compareVideoRef.current && compareVideoRef.current.readyState >= 1) {
        compareVideoRef.current.currentTime = val;
      }
      theaterRef.current?.seek(val);
    }
  };

  const handleCycleRenderMode = (e: React.MouseEvent) => {
    e.stopPropagation();
    const curIdx = RENDER_MODE_ORDER.indexOf(videoTelemetry.renderMode);
    const next = RENDER_MODE_ORDER[(curIdx + 1) % RENDER_MODE_ORDER.length];
    videoEngineRef.current?.setRenderMode(next);
  };

  const handleToggleVisualMode = (e: React.MouseEvent) => {
    e.stopPropagation();
    const next: BadAppleVisualMode = remakeTelemetry.visualMode === 'pure' ? 'contour' : 'pure';
    theaterRef.current?.setVisualMode(next);
  };

  const handleToggleCast = (e: React.MouseEvent) => {
    e.stopPropagation();
    const next: BadAppleCastMode = remakeTelemetry.castMode === 'firestorm' ? 'touhou' : 'firestorm';
    theaterRef.current?.setCastMode(next);
  };

  const handleToggleCompare = (e: React.MouseEvent) => {
    e.stopPropagation();
    theaterRef.current?.setCompareMode(!remakeTelemetry.compareMode);
  };

  const handleCompareOpacity = (val: number) => {
    theaterRef.current?.setCompareOpacity(val);
  };

  const isComparing = !isFaithful && remakeTelemetry.compareMode;
  const acts = isFaithful ? BAD_APPLE_ACT_MARKS : REMAKE_ACT_MARKS;

  return (
    <div className="fixed inset-0 z-[80] overflow-hidden bg-black select-none font-sans">
      {/* Real-time Bad Apple!! Engine Stage — locks to exact 4:3 in Compare mode so 3D overlays original pixels 1:1 */}
      <div
        className={
          isComparing
            ? 'absolute inset-0 flex items-center justify-center bg-black'
            : 'absolute inset-0'
        }
        onClick={() => handleTogglePlay()}
      >
        <div
          className={
            isComparing
              ? 'relative aspect-[4/3] w-full max-h-full max-w-full cursor-pointer overflow-hidden'
              : 'relative h-full w-full cursor-pointer'
          }
        >
          {isComparing && (
            <video
              ref={compareVideoRef}
              src="/assets/aistudio/videoplayback__1__13d85b87.mp4"
              muted
              playsInline
              preload="auto"
              className="pointer-events-none absolute inset-0 h-full w-full object-fill"
            />
          )}
          <div ref={mountRef} className="relative h-full w-full" />
        </div>
      </div>

      {/* Minimal Top Bar */}
      <div className="pointer-events-none relative z-10 flex items-center justify-between px-3 sm:px-6 pt-3 sm:pt-4 gap-2">
        <div className="pointer-events-auto flex items-center gap-2 rounded-xl border border-zinc-700/80 bg-zinc-950/92 px-3 py-1.5 shadow-xl min-w-0">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white text-black font-black text-[11px]">
            BA
          </div>
          <div className="min-w-0">
            <div className="text-[10px] font-black tracking-widest text-zinc-400 truncate">
              {isFaithful
                ? `BAD APPLE!! · RECRIAÇÃO FIEL · ${RENDER_MODE_META[videoTelemetry.renderMode].label.toUpperCase()}`
                : isComparing
                  ? '25112015 · MODO COMPARAR · 3D TRANSPARENTE SOBRE O ORIGINAL'
                  : `25112015 · REMAKE 3D · ${remakeTelemetry.castMode === 'firestorm' ? 'ELENCO FIRESTORM' : 'SILHUETAS ORIGINAIS'}`}
            </div>
            <div className="text-xs font-bold text-white tracking-wide truncate">
              {actTitle}
            </div>
          </div>
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5 shrink-0">
          <button
            onClick={(e) => {
              e.stopPropagation();
              setExperience((m) => (m === 'faithful' ? 'remake3d' : 'faithful'));
            }}
            className="flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-950/92 px-3 py-2 text-[11px] font-black text-zinc-100 hover:bg-white hover:text-black transition-colors shadow-xl cursor-pointer whitespace-nowrap"
            title="Alternar entre a recriação fiel do vídeo enviado e o remake com personagens 3D"
          >
            {isFaithful ? <Users className="h-3.5 w-3.5" /> : <Film className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">{isFaithful ? 'Firestorm 3D' : 'Vídeo Ref.'}</span>
          </button>

          <button
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
            className="flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-950/92 px-3 py-2 text-xs font-black text-white hover:bg-white hover:text-black transition-colors shadow-xl cursor-pointer"
          >
            <X className="h-4 w-4" />
            <span className="hidden sm:inline">FECHAR [ESC]</span>
          </button>
        </div>
      </div>

      {/* Prominent Play Button before playback starts */}
      {!isPlaying && !hasStartedPlayback && (
        <div className="pointer-events-none fixed inset-0 z-10 flex flex-col items-center justify-center gap-3 px-4">
          <button
            onClick={(e) => {
              e.stopPropagation();
              if (isFaithful) void videoEngineRef.current?.play(true);
              else void theaterRef.current?.play(true);
            }}
            className="pointer-events-auto flex items-center gap-3 rounded-2xl border-2 border-white bg-zinc-950/95 px-6 py-4 text-sm sm:text-base font-black tracking-wider text-white shadow-2xl hover:bg-white hover:text-black active:scale-95 transition-all cursor-pointer"
          >
            <Play className="h-6 w-6 shrink-0 fill-current" />
            <span>{isFaithful ? 'DAR PLAY · BAD APPLE!! FIEL' : 'DAR PLAY · BAD APPLE!! 3D'}</span>
          </button>
          {isFaithful && videoTelemetry.error && (
            <p className="rounded-lg border border-red-500/50 bg-zinc-950/95 px-3 py-1.5 text-xs font-bold text-red-400">
              {videoTelemetry.error}
            </p>
          )}
        </div>
      )}

      {/* Collapsible Bottom Cinema Control Dock (Lyrics stacked cleanly above toggle tab) */}
      <div
        className="pointer-events-none fixed inset-x-0 bottom-3 z-20 mx-auto flex flex-col items-center transition-transform duration-300 px-2"
        style={{
          maxWidth: 'min(960px, 96vw)',
          transform: controlsCollapsed ? 'translateY(calc(100% - 24px))' : 'translateY(0)',
        }}
      >
        {showLyrics && !controlsCollapsed && (lyricJp || lyricPt) && (
          <div className="mb-2.5 max-w-[min(740px,92vw)] rounded-xl border border-zinc-700/80 bg-zinc-950/92 px-4 py-2 text-center shadow-2xl">
            {lyricJp && (
              <div className="text-xs sm:text-sm font-black tracking-wide text-white">
                {lyricJp}
              </div>
            )}
            {lyricPt && (
              <div className="text-[11px] font-semibold text-zinc-300 mt-0.5">
                {lyricPt}
              </div>
            )}
          </div>
        )}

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
              {formatClock(currentTime)}
            </span>
            <input
              type="range"
              min={0}
              max={duration || BAD_APPLE_FULL_DURATION}
              step={0.1}
              value={Math.min(currentTime, duration || BAD_APPLE_FULL_DURATION)}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => handleSeek(parseFloat(e.target.value))}
              className="flex-1 min-w-0 h-1.5 rounded-lg bg-zinc-800 accent-white cursor-pointer"
            />
            <span className="font-mono-num text-[11px] font-bold text-zinc-500 w-10 shrink-0">
              {formatClock(duration || BAD_APPLE_FULL_DURATION)}
            </span>
          </div>

          {/* Transport + Mode Switches + Act Jumps */}
          <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 max-w-full min-w-0">
              <button
                onClick={handleTogglePlay}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-black hover:bg-zinc-200 cursor-pointer"
                title={isPlaying ? 'Pausar [ESPAÇO]' : 'Tocar [ESPAÇO]'}
              >
                {isPlaying ? (
                  <Pause className="h-4 w-4 fill-current" />
                ) : (
                  <Play className="h-4 w-4 fill-current ml-0.5" />
                )}
              </button>

              <button
                onClick={handleRestart}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800 cursor-pointer"
                title="Reiniciar"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>

              <button
                onClick={handleToggleMute}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800 cursor-pointer"
                title={isMuted ? 'Ativar Áudio' : 'Silenciar'}
              >
                {isMuted ? (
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

              {isFaithful ? (
                <button
                  onClick={handleCycleRenderMode}
                  className="flex items-center gap-1.5 rounded-lg border border-white bg-white px-2.5 h-8 text-[11px] font-black text-black hover:bg-zinc-200 cursor-pointer whitespace-nowrap"
                  title="Alternar estilo: Fiel P&B, Matriz 3D, ASCII ou Original"
                >
                  {RENDER_MODE_META[videoTelemetry.renderMode].icon}
                  <span>{RENDER_MODE_META[videoTelemetry.renderMode].label}</span>
                </button>
              ) : (
                <>
                  <button
                    onClick={handleToggleCast}
                    className={`flex items-center gap-1 rounded-lg border px-2.5 h-8 text-[11px] font-bold cursor-pointer ${
                      remakeTelemetry.castMode === 'firestorm'
                        ? 'border-white bg-white text-black'
                        : 'border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800'
                    }`}
                    title="Trocar entre os personagens do Firestorm e as silhuetas originais"
                  >
                    <Users className="h-3.5 w-3.5" />
                    <span>{remakeTelemetry.castMode === 'firestorm' ? 'Firestorm' : 'Original'}</span>
                  </button>

                  <button
                    onClick={handleToggleVisualMode}
                    className="flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 h-8 text-[11px] font-bold text-zinc-200 hover:bg-zinc-800 cursor-pointer"
                    title="Alternar entre Sombra Pura P&B e Relevo 3D Monocromático"
                  >
                    {remakeTelemetry.visualMode === 'pure' ? (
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

                  <button
                    onClick={handleToggleCompare}
                    className={`flex items-center gap-1 rounded-lg border px-2.5 h-8 text-[11px] font-bold cursor-pointer ${
                      remakeTelemetry.compareMode
                        ? 'border-cyan-400 bg-cyan-400 text-black'
                        : 'border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800'
                    }`}
                    title="Deixar o Firestorm 3D transparente sobre o vídeo original para comparar e alinhar os pixels"
                  >
                    <Layers className="h-3.5 w-3.5" />
                    <span>Comparar</span>
                  </button>

                  {remakeTelemetry.compareMode && (
                    <div
                      className="flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-zinc-900/95 px-2.5 h-8"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <span className="text-[10px] font-bold text-cyan-300">Opac.</span>
                      <input
                        type="range"
                        min={0.18}
                        max={0.95}
                        step={0.02}
                        value={remakeTelemetry.compareOpacity}
                        onChange={(e) => handleCompareOpacity(parseFloat(e.target.value))}
                        className="w-16 h-1 accent-cyan-400 cursor-pointer"
                      />
                      <span className="font-mono-num text-[10px] font-bold text-cyan-200 w-7 text-right">
                        {Math.round(remakeTelemetry.compareOpacity * 100)}%
                      </span>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Chapter Quick Jumps */}
            <div className="hidden md:flex items-center gap-1 overflow-x-auto max-w-full min-w-0">
              {acts.map((m) => {
                const active = actIndex === m.id;
                return (
                  <button
                    key={`${experience}-${m.id}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleSeek(m.time);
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
