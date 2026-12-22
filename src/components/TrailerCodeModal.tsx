import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Download,
  Film,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  Subtitles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { Trailer3DTheater, TrailerTelemetry } from '../game/trailerScene';

interface TrailerCodeModalProps {
  onClose: () => void;
}

const SCENE_MARKS: Array<{ label: string; time: number; act: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 }> = [
  { label: 'Aviso Legal', time: 0, act: 1 },
  { label: '28 Gigas', time: 11.0, act: 2 },
  { label: 'Queda', time: 18.0, act: 3 },
  { label: 'Trocação', time: 26.5, act: 4 },
  { label: 'Jeep', time: 41.0, act: 5 },
  { label: 'ULT', time: 49.5, act: 6 },
  { label: 'CMD', time: 57.0, act: 7 },
  { label: 'Kael', time: 64.5, act: 8 },
  { label: 'Final', time: 71.0, act: 9 },
];

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

export const TrailerCodeModal: React.FC<TrailerCodeModalProps> = ({ onClose }) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const theaterRef = useRef<Trailer3DTheater | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const [downloadedNotice, setDownloadedNotice] = useState(false);
  const [snapshotNotice, setSnapshotNotice] = useState(false);
  const [viewRecordedVideo, setViewRecordedVideo] = useState(false);
  const [initError, setInitError] = useState<string | null>(null);
  const [telemetry, setTelemetry] = useState<TrailerTelemetry>({
    currentTime: 0,
    duration: 78.0,
    isPlaying: false,
    isMuted: false,
    showSubtitles: true,
    actIndex: 1,
    actTitle: 'ATO I · ADVERTÊNCIA LEGAL GR GAMES',
    recordingState: 'idle',
    recordingProgress: 0,
    resolutionLabel: '1080p Full HD',
    videoBlobUrl: null,
    videoMimeType: 'video/webm',
    pendingDownload: false,
  });

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let theater: Trailer3DTheater | null = null;
    try {
      theater = new Trailer3DTheater(container, (next) => {
        setTelemetry(next);
      });
      theaterRef.current = theater;
      setInitError(null);
      void theater.play(true);
    } catch (err) {
      setInitError(
        err instanceof Error
          ? err.message
          : 'Não foi possível iniciar o trailer 3D neste navegador.'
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
    ? `BAIXADO (${telemetry.resolutionLabel})`
    : telemetry.pendingDownload && telemetry.recordingState === 'recording'
    ? `GERANDO ${telemetry.resolutionLabel} (${telemetry.recordingProgress}%)`
    : `BAIXAR EM ALTA RESOLUÇÃO (${telemetry.resolutionLabel})`;

  return (
    <div className="fixed inset-0 z-[85] flex items-center justify-center bg-black/92 p-2 sm:p-5 overflow-y-auto select-none font-sans">
      <div className="w-full max-w-5xl rounded-2xl border border-amber-500/35 bg-zinc-950 shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-zinc-800 bg-zinc-900/95 px-4 py-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 via-orange-500 to-red-600 text-zinc-950 font-black shadow-lg">
              <Film className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-400 truncate">
                <span>Código trailer</span>
                <span aria-hidden="true">·</span>
                <span>GR Games</span>
                <span aria-hidden="true">·</span>
                <span>{telemetry.resolutionLabel}</span>
              </div>
              <h2 className="font-display text-sm sm:text-base font-black text-white truncate">
                {telemetry.actTitle}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden md:flex items-center gap-1 text-[11px] font-semibold text-emerald-400 whitespace-nowrap shrink-0">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Áudio e 3D Originais</span>
            </span>

            {telemetry.videoBlobUrl && (
              <button
                onClick={() => setViewRecordedVideo((v) => !v)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-bold cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                  viewRecordedVideo
                    ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                    : 'border-zinc-700 bg-zinc-800 text-zinc-200 hover:bg-zinc-700'
                }`}
              >
                {viewRecordedVideo ? 'Modo 3D Ao Vivo' : 'Player Vídeo HD'}
              </button>
            )}

            <button
              onClick={onClose}
              className="flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-bold text-zinc-200 hover:bg-zinc-700 hover:text-white cursor-pointer whitespace-nowrap shrink-0"
            >
              <X className="h-4 w-4" />
              <span className="hidden sm:inline">FECHAR</span>
            </button>
          </div>
        </div>

        {/* 16:9 3D Stage */}
        <div className="relative w-full aspect-video bg-black overflow-hidden">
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
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-zinc-950/95 p-6 text-center">
              <p className="text-sm font-bold text-red-400">{initError}</p>
              <button
                onClick={onClose}
                className="rounded-xl bg-amber-400 px-5 py-2 text-xs font-black text-zinc-950 cursor-pointer"
              >
                FECHAR
              </button>
            </div>
          )}

          {!initError &&
            !telemetry.isPlaying &&
            !viewRecordedVideo &&
            telemetry.currentTime < telemetry.duration - 0.12 && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/35">
                <button
                  onClick={() => void theaterRef.current?.play(true)}
                  className="pointer-events-auto flex items-center gap-2.5 rounded-2xl border border-amber-400 bg-zinc-950/95 px-6 py-3.5 font-display text-sm sm:text-base font-black text-amber-300 shadow-2xl hover:bg-amber-400 hover:text-zinc-950 cursor-pointer whitespace-nowrap"
                >
                  <Play className="h-5 w-5 fill-current" />
                  <span>ASSISTIR TRAILER 3D</span>
                </button>
              </div>
            )}
        </div>

        {/* Bottom Controls + Download Bar */}
        <div className="border-t border-zinc-800 bg-zinc-900/95 p-3 sm:p-4 space-y-3">
          {!viewRecordedVideo && (
            <div className="flex items-center gap-2.5">
              <span className="font-mono tabular-nums text-[11px] font-bold text-zinc-300 w-11 text-right shrink-0">
                {formatClock(telemetry.currentTime)}
              </span>
              <input
                type="range"
                min={0}
                max={telemetry.duration}
                step={0.05}
                value={telemetry.currentTime}
                onChange={(e) => theaterRef.current?.seek(parseFloat(e.target.value))}
                className="flex-1 h-1.5 rounded-lg bg-zinc-800 accent-amber-400 cursor-pointer"
              />
              <span className="font-mono tabular-nums text-[11px] font-bold text-zinc-500 w-11 shrink-0">
                {formatClock(telemetry.duration)}
              </span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2.5">
            {/* Transport + Scene Jump */}
            <div className="flex flex-wrap items-center gap-1.5">
              {!viewRecordedVideo && (
                <>
                  <button
                    onClick={() => theaterRef.current?.togglePlayPause()}
                    className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-400 text-zinc-950 hover:bg-amber-300 cursor-pointer shrink-0"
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
                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-800 text-zinc-200 hover:bg-zinc-700 cursor-pointer shrink-0"
                    title="Reiniciar"
                  >
                    <RotateCcw className="h-4 w-4" />
                  </button>

                  <button
                    onClick={() => theaterRef.current?.setMuted(!telemetry.isMuted)}
                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-800 text-zinc-200 hover:bg-zinc-700 cursor-pointer shrink-0"
                    title={telemetry.isMuted ? 'Ativar Áudio' : 'Silenciar'}
                  >
                    {telemetry.isMuted ? (
                      <VolumeX className="h-4 w-4 text-red-400" />
                    ) : (
                      <Volume2 className="h-4 w-4" />
                    )}
                  </button>

                  <button
                    onClick={() => theaterRef.current?.setShowSubtitles(!telemetry.showSubtitles)}
                    className={`flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-bold cursor-pointer whitespace-nowrap shrink-0 ${
                      telemetry.showSubtitles
                        ? 'border-sky-500/60 bg-sky-500/15 text-sky-300'
                        : 'border-zinc-700 bg-zinc-800 text-zinc-400 hover:text-white'
                    }`}
                    title="Alternar legendas"
                  >
                    <Subtitles className="h-4 w-4" />
                    <span className="hidden sm:inline">Legendas</span>
                  </button>
                </>
              )}

              <div className="hidden lg:flex items-center gap-1 ml-1">
                {SCENE_MARKS.map((m) => (
                  <button
                    key={m.label}
                    onClick={() => {
                      setViewRecordedVideo(false);
                      theaterRef.current?.seek(m.time);
                    }}
                    className={`rounded-md px-2 py-1.5 text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      telemetry.actIndex === m.act && !viewRecordedVideo
                        ? 'bg-zinc-100 text-zinc-950'
                        : 'bg-zinc-800 text-zinc-400 hover:text-white'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {/* High-Res Download Actions */}
            <div className="flex flex-wrap items-center gap-2 ml-auto">
              <span className="hidden sm:inline text-[11px] font-medium text-zinc-400 tabular-nums">
                {telemetry.recordingState === 'ready'
                  ? `Pronto em ${telemetry.resolutionLabel}`
                  : telemetry.recordingState === 'recording'
                  ? `Gravando · ${telemetry.recordingProgress}%`
                  : telemetry.recordingState === 'unsupported'
                  ? 'Captura indisponível'
                  : telemetry.resolutionLabel}
              </span>

              <button
                onClick={handleSnapshot}
                className="flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 px-3 py-2 text-xs font-bold text-zinc-100 cursor-pointer whitespace-nowrap shrink-0"
                title={`Salvar foto em ${telemetry.resolutionLabel} (PNG)`}
              >
                {snapshotNotice ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Camera className="h-3.5 w-3.5 text-sky-400" />
                )}
                <span>{snapshotNotice ? 'Print Salvo!' : 'Foto HD'}</span>
              </button>

              <button
                onClick={handleHighResDownload}
                disabled={telemetry.recordingState === 'unsupported'}
                className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 via-yellow-400 to-orange-500 hover:brightness-110 active:scale-95 disabled:opacity-50 px-4 sm:px-5 py-2.5 font-display text-xs sm:text-sm font-black text-zinc-950 shadow-lg cursor-pointer whitespace-nowrap shrink-0"
              >
                {downloadedNotice ? (
                  <Check className="h-4 w-4 stroke-[3]" />
                ) : (
                  <Download className="h-4 w-4 stroke-[2.5]" />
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
