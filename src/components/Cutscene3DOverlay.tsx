import React, { useState, useEffect, useRef } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
  Download,
  Video,
  X,
  Radio,
  Sparkles,
  Crosshair,
  Shield,
  Trophy,
  Flame,
} from 'lucide-react';
import { CutsceneState } from '../game/cutscene';
import { gameAudio } from '../game/audio';

interface Cutscene3DOverlayProps {
  state: CutsceneState | null;
  onClose: () => void;
  onSeek: (seconds: number) => void;
  onTogglePause: (paused: boolean) => void;
  getCanvas: () => HTMLCanvasElement | null;
}

const ACTS = [
  { id: 1, name: 'Studio', time: 0, icon: Sparkles },
  { id: 2, name: 'Salto 3D', time: 15, icon: Radio },
  { id: 3, name: 'Pouso & Loot', time: 32, icon: Crosshair },
  { id: 4, name: 'Clock Tower', time: 48, icon: Flame },
  { id: 5, name: 'AWM Capa', time: 72, icon: Crosshair },
  { id: 6, name: 'Treinamento', time: 95, icon: Shield },
  { id: 7, name: 'Booyah! #1', time: 110, icon: Trophy },
];

export const Cutscene3DOverlay: React.FC<Cutscene3DOverlayProps> = ({
  state,
  onClose,
  onSeek,
  onTogglePause,
  getCanvas,
}) => {
  const [isMuted, setIsMuted] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordProgress, setRecordProgress] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);

  const currentTime = state ? state.time : 0;
  const duration = state ? state.duration : 120;
  const isPaused = state ? state.isPaused : false;

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const handleToggleSound = () => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    gameAudio.setEnabled(!nextMuted);
  };

  const handleStartRecording = () => {
    const canvas = getCanvas();
    if (!canvas) {
      alert('Canvas 3D indisponível para gravação');
      return;
    }

    try {
      const stream = canvas.captureStream(60);
      const mimeTypes = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'];
      const supportedType = mimeTypes.find((t) => MediaRecorder.isTypeSupported(t)) || '';

      const recorder = new MediaRecorder(stream, supportedType ? { mimeType: supportedType } : undefined);
      recordedChunksRef.current = [];

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          recordedChunksRef.current.push(e.data);
        }
      };

      recorder.onstop = () => {
        const blob = new Blob(recordedChunksRef.current, {
          type: supportedType || 'video/webm',
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `firestorm-cutscene-2min-${Date.now()}.${supportedType.includes('mp4') ? 'mp4' : 'webm'}`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        setIsRecording(false);
        setRecordProgress(0);
      };

      recorder.start(100);
      mediaRecorderRef.current = recorder;
      setIsRecording(true);

      let count = 0;
      const interval = setInterval(() => {
        count += 1;
        setRecordProgress(count);
        if (count >= 120 || !mediaRecorderRef.current) {
          clearInterval(interval);
          if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
            mediaRecorderRef.current.stop();
          }
        }
      }, 1000);
    } catch (err) {
      console.error('Falha ao gravar canvas:', err);
      alert('Seu navegador não suporta captura direta do canvas.');
    }
  };

  const handleStopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  const handleDownloadPreRendered = () => {
    const a = document.createElement('a');
    a.href = '/trailer.mp4';
    a.download = 'firestorm-trailer-2min-oficial.mp4';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-between pointer-events-none select-none font-sans overflow-hidden">
      {/* Top 2.39:1 Cinema Letterbox Bar */}
      <div className="h-14 sm:h-20 w-full bg-black/95 border-b border-zinc-900 pointer-events-auto flex items-center justify-between px-4 sm:px-8 z-20">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-lg bg-amber-500 font-black text-zinc-950 font-display text-xs">
            2:00
          </div>
          <div>
            <div className="font-display text-[10px] sm:text-xs font-black tracking-widest text-amber-400 uppercase">
              TEAM GUSTAVO STUDIO CINEMA
            </div>
            <div className="font-display text-xs sm:text-sm font-black text-white tracking-wide">
              CUTSCENE 3D DINÂMICA · 2 MINUTOS EXATOS
            </div>
          </div>
        </div>

        {/* Acts Pills */}
        <div className="hidden lg:flex items-center gap-1 bg-zinc-900/80 p-1 rounded-lg border border-zinc-800">
          {ACTS.map((act) => {
            const isActive = state?.actIndex === act.id;
            return (
              <button
                key={act.id}
                onClick={() => onSeek(act.time)}
                className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] font-bold transition-all cursor-pointer ${
                  isActive
                    ? 'bg-amber-400 text-zinc-950 shadow-md font-black'
                    : 'text-zinc-400 hover:text-white hover:bg-zinc-800'
                }`}
              >
                <act.icon className="h-3 w-3" />
                <span>{act.name}</span>
              </button>
            );
          })}
        </div>

        {/* Close Button */}
        <div className="flex items-center gap-3">
          <button
            onClick={onClose}
            className="flex items-center gap-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 px-3 py-1.5 text-xs font-bold text-white transition-all cursor-pointer border border-zinc-700"
          >
            <X className="h-4 w-4" />
            <span className="hidden sm:inline">SAIR DA CUTSCENE</span>
          </button>
        </div>
      </div>

      {/* Center Cinematic Subtitles & Watermarks */}
      <div className="flex-1 flex flex-col justify-end pb-8 sm:pb-12 px-4 sm:px-12 pointer-events-none">
        {state && (
          <div className="max-w-3xl mx-auto text-center space-y-2 pointer-events-auto">
            <div className="inline-block px-3 py-1 rounded-full bg-black/80 border border-amber-500/30 text-[11px] font-mono font-bold tracking-wider text-amber-300 uppercase shadow-lg">
              {state.cameraInfo}
            </div>

            <h1 className="font-display text-2xl sm:text-4xl md:text-5xl font-black text-white drop-shadow-[0_4px_16px_rgba(0,0,0,0.95)] tracking-wide uppercase">
              {state.title}
            </h1>

            <p className="font-display text-sm sm:text-lg font-bold text-amber-400 drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)] tracking-wider">
              {state.subtitle}
            </p>
          </div>
        )}
      </div>

      {/* Bottom 2.39:1 Cinema Letterbox Bar & Interactive Timeline */}
      <div className="min-h-20 sm:min-h-24 w-full bg-black/95 border-t border-zinc-900 pointer-events-auto flex flex-col justify-center px-4 sm:px-8 py-2 z-20 space-y-2">
        {/* Timeline Progress Bar */}
        <div className="w-full flex items-center gap-3">
          <span className="font-mono text-xs font-bold text-zinc-400 w-12 text-right">
            {formatTime(currentTime)}
          </span>

          <div className="relative flex-1 group">
            <input
              type="range"
              min={0}
              max={duration}
              step={0.1}
              value={currentTime}
              onChange={(e) => onSeek(parseFloat(e.target.value))}
              className="w-full h-2 rounded-lg bg-zinc-800 appearance-none cursor-pointer accent-amber-400 focus:outline-none"
            />
          </div>

          <span className="font-mono text-xs font-bold text-zinc-500 w-12">
            {formatTime(duration)}
          </span>
        </div>

        {/* Controls Bar */}
        <div className="flex items-center justify-between gap-2">
          {/* Left Controls: Play/Pause, Replay, Sound */}
          <div className="flex items-center gap-2">
            <button
              onClick={() => onTogglePause(!isPaused)}
              className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-400 text-zinc-950 hover:bg-amber-300 active:scale-95 transition-all cursor-pointer shadow-md"
              title={isPaused ? 'Continuar' : 'Pausar'}
            >
              {isPaused ? <Play className="h-4 w-4 fill-current ml-0.5" /> : <Pause className="h-4 w-4 fill-current" />}
            </button>

            <button
              onClick={() => onSeek(0)}
              className="flex h-9 w-9 items-center justify-center rounded-lg bg-zinc-800 text-zinc-200 hover:bg-zinc-700 active:scale-95 transition-all cursor-pointer border border-zinc-700"
              title="Reiniciar Cutscene"
            >
              <RotateCcw className="h-4 w-4" />
            </button>

            <button
              onClick={handleToggleSound}
              className="flex h-9 w-9 items-center justify-center rounded-lg bg-zinc-800 text-zinc-200 hover:bg-zinc-700 active:scale-95 transition-all cursor-pointer border border-zinc-700"
              title={isMuted ? 'Ativar Som' : 'Mutar'}
            >
              {isMuted ? <VolumeX className="h-4 w-4 text-red-400" /> : <Volume2 className="h-4 w-4" />}
            </button>
          </div>

          {/* Right Export Actions */}
          <div className="flex items-center gap-2 sm:gap-3">
            {isRecording ? (
              <button
                onClick={handleStopRecording}
                className="flex items-center gap-2 rounded-lg bg-red-600 px-3 sm:px-4 py-2 font-display text-xs font-black text-white animate-pulse cursor-pointer shadow-lg"
              >
                <div className="h-2 w-2 rounded-full bg-white" />
                GRAVANDO ({recordProgress}s / 120s)
              </button>
            ) : (
              <button
                onClick={handleStartRecording}
                className="flex items-center gap-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 px-3 sm:px-4 py-2 font-display text-xs font-bold text-zinc-200 hover:text-white transition-all cursor-pointer shadow-md"
                title="Gravar stream 60 FPS do canvas WebGL"
              >
                <Video className="h-4 w-4 text-red-400" />
                <span className="hidden sm:inline">GRAVAR AO VIVO (60 FPS)</span>
              </button>
            )}

            <button
              onClick={handleDownloadPreRendered}
              className="flex items-center gap-2 rounded-lg bg-gradient-to-r from-amber-400 to-orange-500 hover:brightness-110 active:scale-95 px-4 sm:px-5 py-2 font-display text-xs font-black text-zinc-950 transition-all cursor-pointer shadow-[0_0_20px_rgba(245,158,11,0.4)]"
            >
              <Download className="h-4 w-4 stroke-[2.5]" />
              BAIXAR VÍDEO (MP4 · 2:00)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
