import React, { useState } from 'react';
import { Check, Download, Film, Image as ImageIcon, Play, Shield, Sparkles, Trophy, X } from 'lucide-react';

interface TrailerExportModalProps {
  onClose: () => void;
  onOpenCutscene?: () => void;
}

export function TrailerExportModal({ onClose, onOpenCutscene }: TrailerExportModalProps) {
  const [activeTab, setActiveTab] = useState<'video' | 'poster'>('video');
  const [downloaded, setDownloaded] = useState(false);

  const posterPath = '/src/assets/images/official_trailer_cover_1796682086649.jpg';
  const videoPath = '/trailer.mp4';

  const handleDownloadPoster = () => {
    const link = document.createElement('a');
    link.href = posterPath;
    link.download = 'firestorm-oficial-trailer-poster.jpg';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleDownloadVideo = () => {
    const link = document.createElement('a');
    link.href = videoPath;
    link.download = 'firestorm-trailer-oficial-team-gustavo-studio.mp4';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setDownloaded(true);
    window.setTimeout(() => setDownloaded(false), 4000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-3 sm:p-5 overflow-y-auto">
      <div className="w-full max-w-3xl rounded-2xl border border-amber-500/30 bg-zinc-950 p-5 sm:p-7 text-left shadow-[0_0_50px_rgba(0,0,0,0.9)] relative space-y-5">
        <button
          onClick={onClose}
          className="absolute right-5 top-5 text-zinc-400 hover:text-white cursor-pointer z-10"
        >
          <X className="h-6 w-6" />
        </button>

        {/* Modal Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 text-zinc-950 font-black shadow-lg">
              <Film className="h-6 w-6 stroke-[2.5]" />
            </div>
            <div>
              <div className="font-display text-xs font-black tracking-widest text-amber-400 uppercase">
                TEAM GUSTAVO STUDIO APRESENTA
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-black text-white tracking-wide">
                Trailer Oficial & Cutscene 3D
              </h2>
            </div>
          </div>

          {onOpenCutscene && (
            <button
              onClick={() => {
                onClose();
                onOpenCutscene();
              }}
              className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 px-4 py-2.5 font-display text-xs font-black text-zinc-950 hover:brightness-110 active:scale-95 shadow-[0_0_20px_rgba(245,158,11,0.5)] cursor-pointer whitespace-nowrap"
            >
              <Sparkles className="h-4 w-4" />
              ASSISTIR EM 3D NO MOTOR DO JOGO
            </button>
          )}
        </div>

        {/* Tab Switcher */}
        <div className="grid grid-cols-2 gap-2 rounded-xl bg-zinc-900/90 p-1.5 border border-zinc-800">
          <button
            onClick={() => setActiveTab('video')}
            className={`flex items-center justify-center gap-2 rounded-lg py-2.5 font-display text-sm font-bold transition-all cursor-pointer ${
              activeTab === 'video'
                ? 'bg-gradient-to-r from-amber-400 to-orange-500 text-zinc-950 shadow-md font-black'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Play className="h-4 w-4 fill-current" />
            Trailer Oficial Pronto (MP4)
          </button>
          <button
            onClick={() => setActiveTab('poster')}
            className={`flex items-center justify-center gap-2 rounded-lg py-2.5 font-display text-sm font-bold transition-all cursor-pointer ${
              activeTab === 'poster'
                ? 'bg-gradient-to-r from-amber-400 to-orange-500 text-zinc-950 shadow-md font-black'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <ImageIcon className="h-4 w-4" />
            Capa / Pôster PNG
          </button>
        </div>

        {activeTab === 'video' ? (
          <div className="space-y-4">
            {/* Native Full 61s Video Player */}
            <div className="relative overflow-hidden rounded-xl border border-zinc-800 bg-black shadow-2xl">
              <video
                src={videoPath}
                controls
                autoPlay
                className="w-full max-h-[380px] object-contain mx-auto bg-black"
                poster={posterPath}
              />
            </div>

            {/* Trailer Scene Breakdown */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-2.5">
                <div className="font-bold text-amber-400">00:00 - 00:12</div>
                <div className="text-zinc-300">Team Gustavo Studio & Logo Firestorm</div>
              </div>
              <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-2.5">
                <div className="font-bold text-sky-400">00:13 - 00:27</div>
                <div className="text-zinc-300">Salto com vento, câmera afasta e pega arma</div>
              </div>
              <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-2.5">
                <div className="font-bold text-red-400">00:28 - 00:41</div>
                <div className="text-zinc-300">Trocação insana, Capa headshot e AWM sinistra</div>
              </div>
              <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-2.5">
                <div className="font-bold text-emerald-400">00:42 - 01:01</div>
                <div className="text-zinc-300">Modo Treinamento, Mapas 3D e BOOYAH #1</div>
              </div>
            </div>

            {/* Direct Instant Action Bar */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1">
              <div className="text-xs text-zinc-400">
                Arquivo pré-renderizado em <strong className="text-white">1080p HD (61 segundos)</strong> com áudio completo.
              </div>

              <button
                onClick={handleDownloadVideo}
                className="w-full sm:w-auto flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 px-7 py-3.5 font-display text-sm sm:text-base font-black text-zinc-950 hover:brightness-110 active:scale-95 transition-all cursor-pointer shadow-[0_0_25px_rgba(245,158,11,0.45)] whitespace-nowrap"
              >
                {downloaded ? <Check className="h-5 w-5 stroke-[3]" /> : <Download className="h-5 w-5 stroke-[2.5]" />}
                {downloaded ? 'DOWNLOAD INICIADO!' : 'BAIXAR TRAILER (MP4 · 61S)'}
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="relative overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900 max-h-[380px] flex items-center justify-center">
              <img
                src={posterPath}
                alt="Firestorm Trailer Poster"
                className="max-h-[360px] w-auto object-contain rounded-lg shadow-xl"
              />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs text-zinc-400">Pôster Oficial em Alta Resolução (1080 x 1920)</span>
              <button
                onClick={handleDownloadPoster}
                className="flex items-center gap-2 rounded-xl bg-amber-500 px-6 py-3 font-display text-sm font-black text-zinc-950 hover:bg-amber-400 cursor-pointer shadow-[0_0_20px_rgba(245,158,11,0.4)]"
              >
                <Download className="h-4 w-4" />
                BAIXAR CAPA PNG
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
