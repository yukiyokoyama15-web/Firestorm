import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Download,
  Pause,
  Play,
  RotateCcw,
  Subtitles,
  Volume2,
  VolumeX,
  Waves,
  X,
} from 'lucide-react';
import {
  POOL_SHORTS_ACTS,
  POOL_SHORTS_DURATION,
  PoolShortsTelemetry,
  PoolShortsTheater,
} from '../game/poolShortsScene';

interface PoolShortsModalProps {
  onClose: () => void;
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

export const PoolShortsModal: React.FC<PoolShortsModalProps> = ({ onClose }) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const theaterRef = useRef<PoolShortsTheater | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const [downloadedNotice, setDownloadedNotice] = useState(false);
  const [snapshotNotice, setSnapshotNotice] = useState(false);
  const [viewRecordedVideo, setViewRecordedVideo] = useState(false);
  const [initError, setInitError] = useState<string | null>(null);
  const [telemetry, setTelemetry] = useState<PoolShortsTelemetry>({
    currentTime: 0,
    duration: POOL_SHORTS_DURATION,
    isPlaying: false,
    isMuted: false,
    showSubtitles: true,
    actIndex: 1,
    actTitle: POOL_SHORTS_ACTS[0].title,
    phaseLabel: POOL_SHORTS_ACTS[0].stepTag,
    recordingState: 'idle',
    recordingProgress: 0,
    resolutionLabel: '720×1280 Shorts HD',
    videoBlobUrl: null,
    videoMimeType: 'video/webm',
    pendingDownload: false,
  });

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let theater: PoolShortsTheater | null = null;
    try {
      theater = new PoolShortsTheater(container, (next) => {
        setTelemetry(next);
      });
      theaterRef.current = theater;
      setInitError(null);
      void theater.play(true);
    } catch (err) {
      setInitError(
        err instanceof Error
          ? err.message
          : 'Não foi possível iniciar o Shorts 3D da piscina neste navegador.'
      );
      return;
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
      } else if (e.code === 'Space' && theater) {
        e.preventDefault();
        e.stopPropagation();
        theater.togglePlayPause();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);

    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      theater?.dispose();
      theaterRef.current = null;
    };
  }, []);

  const handleHighResDownload = () => {
    const theater = theaterRef.current;
    if (!theater) return;
    if (telemetry.videoBlobUrl && telemetry.recordingState === 'ready') {
      const ok = theater.triggerFileDownload();
      if (ok) {
        setDownloadedNotice(true);
        window.setTimeout(() => setDownloadedNotice(false), 3200);
      }
    } else {
      setViewRecordedVideo(false);
      theater.requestHighResDownload();
    }
  };

  const handleSnapshot = () => {
    const theater = theaterRef.current;
    if (!theater) return;
    theater.downloadHighResSnapshot();
    setSnapshotNotice(true);
    window.setTimeout(() => setSnapshotNotice(false), 2400);
  };

  const handleRestart = () => {
    setViewRecordedVideo(false);
    theaterRef.current?.restart();
  };

  const downloadLabel = downloadedNotice
    ? 'Vídeo Baixado!'
    : telemetry.pendingDownload && telemetry.recordingState === 'recording'
    ? `Gravando (${telemetry.recordingProgress}%)`
    : 'Baixar Shorts';

  return (
    <div className="fixed inset-0 z-[85] flex flex-col items-center justify-center bg-zinc-950/96 p-2 sm:p-4 select-none font-sans overflow-y-auto">
      <div className="w-full max-w-4xl flex flex-col items-center gap-2.5 sm:gap-3">
        {/* Compact Top Bar */}
        <div className="w-full max-w-xl flex items-center justify-between gap-2 rounded-2xl border border-sky-500/30 bg-zinc-900/95 px-3.5 py-2.5 shadow-xl">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-sky-400 via-cyan-500 to-blue-600 text-zinc-950 shadow">
              <Waves className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-sky-400 truncate">
                <span>Código 1</span>
                <span aria-hidden="true">·</span>
                <span>Voz: Kael</span>
                <span aria-hidden="true">·</span>
                <span>{telemetry.phaseLabel}</span>
              </div>
              <h2 className="font-display text-xs sm:text-sm font-black text-white truncate">
                {telemetry.actTitle}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {telemetry.videoBlobUrl && (
              <button
                onClick={() => setViewRecordedVideo((v) => !v)}
                className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-bold cursor-pointer whitespace-nowrap ${
                  viewRecordedVideo
                    ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                    : 'border-zinc-700 bg-zinc-800 text-zinc-200 hover:bg-zinc-700'
                }`}
              >
                {viewRecordedVideo ? '3D Ao Vivo' : 'Ver Vídeo'}
              </button>
            )}
            <button
              onClick={onClose}
              className="flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 py-1.5 text-xs font-bold text-zinc-200 hover:bg-zinc-700 hover:text-white cursor-pointer"
              title="Fechar (Esc)"
            >
              <X className="h-4 w-4" />
              <span className="hidden sm:inline">Fechar</span>
            </button>
          </div>
        </div>

        {/* Vertical 9:16 Shorts Stage */}
        <div
          className="relative w-auto aspect-[9/16] max-h-[68vh] sm:max-h-[72vh] rounded-[26px] border-2 border-zinc-700/80 bg-black overflow-hidden shadow-2xl"
          style={{ minHeight: '360px' }}
        >
          <div
            ref={mountRef}
            className={`w-full h-full ${viewRecordedVideo && telemetry.videoBlobUrl ? 'hidden' : 'block'}`}
          />

          {viewRecordedVideo && telemetry.videoBlobUrl && (
            <video
              src={telemetry.videoBlobUrl}
              controls
              autoPlay
              playsInline
              className="w-full h-full object-contain bg-black"
            />
          )}

          {initError && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-zinc-950/95 p-5 text-center">
              <p className="text-xs font-bold text-red-400">{initError}</p>
              <button
                onClick={onClose}
                className="rounded-xl bg-sky-400 px-4 py-2 text-xs font-black text-zinc-950 cursor-pointer"
              >
                Fechar
              </button>
            </div>
          )}

          {!initError &&
            !telemetry.isPlaying &&
            !viewRecordedVideo &&
            telemetry.currentTime < telemetry.duration - 0.15 && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/35">
                <button
                  onClick={() => void theaterRef.current?.play(true)}
                  className="pointer-events-auto flex items-center gap-2 rounded-2xl border border-sky-400 bg-zinc-950/95 px-5 py-3 font-display text-xs sm:text-sm font-black text-sky-300 shadow-2xl hover:bg-sky-400 hover:text-zinc-950 cursor-pointer"
                >
                  <Play className="h-4 w-4 fill-current" />
                  <span>Assistir Shorts 3D</span>
                </button>
              </div>
            )}
        </div>

        {/* Sleek Unified Bottom Dock */}
        <div className="w-full max-w-xl rounded-2xl border border-zinc-800 bg-zinc-900/95 p-3 space-y-2.5 shadow-xl">
          {!viewRecordedVideo && (
            <div className="flex items-center gap-2">
              <span className="font-mono tabular-nums text-[11px] font-bold text-zinc-300 w-10 text-right shrink-0">
                {formatClock(telemetry.currentTime)}
              </span>
              <input
                type="range"
                min={0}
                max={telemetry.duration}
                step={0.05}
                value={telemetry.currentTime}
                onChange={(e) => theaterRef.current?.seek(parseFloat(e.target.value))}
                className="flex-1 h-1.5 rounded-lg bg-zinc-800 accent-sky-400 cursor-pointer"
              />
              <span className="font-mono tabular-nums text-[11px] font-bold text-zinc-500 w-10 shrink-0">
                {formatClock(telemetry.duration)}
              </span>
            </div>
          )}

          {/* Chapter Jump Chips */}
          <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
            {POOL_SHORTS_ACTS.map((act) => (
              <button
                key={act.id}
                onClick={() => {
                  setViewRecordedVideo(false);
                  theaterRef.current?.seek(act.start);
                }}
                className={`rounded-lg px-2 py-1 text-[10px] font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  telemetry.actIndex === act.id && !viewRecordedVideo
                    ? 'bg-sky-400 text-zinc-950'
                    : 'bg-zinc-800 text-zinc-400 hover:text-white'
                }`}
              >
                {act.shortLabel}
              </button>
            ))}
          </div>

          {/* Transport + Export Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {!viewRecordedVideo && (
                <>
                  <button
                    onClick={() => theaterRef.current?.togglePlayPause()}
                    className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-400 text-zinc-950 hover:bg-sky-300 cursor-pointer"
                    title={telemetry.isPlaying ? 'Pausar' : 'Play'}
                  >
                    {telemetry.isPlaying ? (
                      <Pause className="h-4 w-4 fill-current" />
                    ) : (
                      <Play className="h-4 w-4 fill-current ml-0.5" />
                    )}
                  </button>

                  <button
                    onClick={handleRestart}
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-800 text-zinc-200 hover:bg-zinc-700 cursor-pointer"
                    title="Reiniciar"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>

                  <button
                    onClick={() => theaterRef.current?.setMuted(!telemetry.isMuted)}
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-800 text-zinc-200 hover:bg-zinc-700 cursor-pointer"
                    title={telemetry.isMuted ? 'Ativar Áudio' : 'Silenciar'}
                  >
                    {telemetry.isMuted ? (
                      <VolumeX className="h-3.5 w-3.5 text-red-400" />
                    ) : (
                      <Volume2 className="h-3.5 w-3.5" />
                    )}
                  </button>

                  <button
                    onClick={() => theaterRef.current?.setShowSubtitles(!telemetry.showSubtitles)}
                    className={`flex h-8 items-center gap-1 rounded-lg border px-2 text-[11px] font-bold cursor-pointer ${
                      telemetry.showSubtitles
                        ? 'border-sky-500/60 bg-sky-500/15 text-sky-300'
                        : 'border-zinc-700 bg-zinc-800 text-zinc-400 hover:text-white'
                    }`}
                    title="Alternar legendas e selos"
                  >
                    <Subtitles className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Legendas</span>
                  </button>
                </>
              )}
            </div>

            <div className="flex items-center gap-1.5 ml-auto">
              <button
                onClick={handleSnapshot}
                className="flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 px-2.5 py-1.5 text-[11px] font-bold text-zinc-100 cursor-pointer"
                title="Salvar foto PNG vertical"
              >
                {snapshotNotice ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Camera className="h-3.5 w-3.5 text-sky-400" />
                )}
                <span>{snapshotNotice ? 'Salva!' : 'Foto'}</span>
              </button>

              <button
                onClick={handleHighResDownload}
                disabled={telemetry.recordingState === 'unsupported'}
                className="flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-sky-400 to-amber-400 hover:brightness-110 active:scale-95 disabled:opacity-50 px-3 py-1.5 font-display text-[11px] font-black text-zinc-950 shadow cursor-pointer whitespace-nowrap"
              >
                {downloadedNotice ? (
                  <Check className="h-3.5 w-3.5 stroke-[3]" />
                ) : (
                  <Download className="h-3.5 w-3.5 stroke-[2.5]" />
                )}
                <span>{downloadLabel}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
