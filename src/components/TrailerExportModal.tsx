import React, { useEffect, useState } from 'react';
import { Camera, Check, Download, Film, Image as ImageIcon, Loader2, Music, Play, Snowflake, Sparkles, X } from 'lucide-react';
import { ChristmasPostcardAngle, renderChristmasPostcard3D } from '../game/christmasPostcard3d';

interface TrailerExportModalProps {
  onClose: () => void;
  onOpenCutscene?: () => void;
  initialTab?: 'video' | 'poster' | 'christmas';
}

export function TrailerExportModal({
  onClose,
  onOpenCutscene,
  initialTab = 'video',
}: TrailerExportModalProps) {
  const [activeTab, setActiveTab] = useState<'video' | 'poster' | 'christmas'>(initialTab);
  const [downloaded, setDownloaded] = useState(false);
  const [mp3Downloaded, setMp3Downloaded] = useState(false);
  const [cardDownloaded, setCardDownloaded] = useState(false);
  const [postcardAngle, setPostcardAngle] = useState<ChristmasPostcardAngle>('hero');
  const [postcard3dUrl, setPostcard3dUrl] = useState<string | null>(null);
  const [rendering3d, setRendering3d] = useState(false);

  const posterPath = '/src/assets/images/official_trailer_cover_1796682086649.jpg';
  const videoPath = '/trailer.mp4';
  const xmasMp3Path = '/sounds/firestorm-natal-sinfonia.mp3';

  useEffect(() => {
    if (activeTab !== 'christmas') return;
    let cancelled = false;
    setRendering3d(true);
    renderChristmasPostcard3D(postcardAngle)
      .then((url) => {
        if (!cancelled) {
          setPostcard3dUrl(url);
          setRendering3d(false);
        }
      })
      .catch(() => {
        if (!cancelled) setRendering3d(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeTab, postcardAngle]);

  const triggerDownload = (href: string, filename: string) => {
    const link = document.createElement('a');
    link.href = href;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleDownloadPoster = () => {
    triggerDownload(posterPath, 'firestorm-oficial-trailer-poster.jpg');
  };

  const handleDownloadVideo = () => {
    triggerDownload(videoPath, 'firestorm-trailer-oficial-team-gustavo-studio.mp4');
    setDownloaded(true);
    window.setTimeout(() => setDownloaded(false), 4000);
  };

  const handleDownloadXmasMp3 = () => {
    triggerDownload(xmasMp3Path, 'firestorm-natal-sinfonia-completa.mp3');
    setMp3Downloaded(true);
    window.setTimeout(() => setMp3Downloaded(false), 4000);
  };

  const handleDownloadXmasCard = () => {
    if (!postcard3dUrl) return;
    triggerDownload(postcard3dUrl, `kael-tropa-natal-3d-${postcardAngle}-cartao-postal.png`);
    setCardDownloaded(true);
    window.setTimeout(() => setCardDownloaded(false), 4000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-3 sm:p-5 overflow-y-auto">
      <div className="w-full max-w-3xl rounded-2xl border border-amber-500/30 bg-zinc-950 p-5 sm:p-7 text-left shadow-[0_0_50px_rgba(0,0,0,0.9)] relative space-y-5 my-auto">
        <button
          onClick={onClose}
          className="absolute right-5 top-5 text-zinc-400 hover:text-white cursor-pointer z-10"
        >
          <X className="h-6 w-6" />
        </button>

        {/* Modal Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pr-8">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 text-zinc-950 font-black shadow-lg shrink-0">
              {activeTab === 'christmas' ? (
                <Snowflake className="h-6 w-6 stroke-[2.5]" />
              ) : (
                <Film className="h-6 w-6 stroke-[2.5]" />
              )}
            </div>
            <div>
              <div className="font-display text-xs font-black tracking-widest text-amber-400 uppercase">
                TEAM GUSTAVO STUDIO APRESENTA
              </div>
              <h2 className="font-display text-xl sm:text-3xl font-black text-white tracking-wide">
                {activeTab === 'christmas'
                  ? 'Especial de Natal · MP3 & Capa 3D Real'
                  : 'Trailer Oficial & Cutscene 3D'}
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
        <div className="grid grid-cols-3 gap-1.5 sm:gap-2 rounded-xl bg-zinc-900/90 p-1.5 border border-zinc-800">
          <button
            onClick={() => setActiveTab('christmas')}
            className={`flex items-center justify-center gap-1.5 sm:gap-2 rounded-lg py-2.5 px-2 font-display text-xs sm:text-sm font-bold transition-all cursor-pointer ${
              activeTab === 'christmas'
                ? 'bg-gradient-to-r from-red-500 via-red-600 to-amber-500 text-white shadow-md font-black'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Music className="h-4 w-4 shrink-0" />
            <span className="truncate">Natal MP3 & Capa 3D</span>
          </button>
          <button
            onClick={() => setActiveTab('video')}
            className={`flex items-center justify-center gap-1.5 sm:gap-2 rounded-lg py-2.5 px-2 font-display text-xs sm:text-sm font-bold transition-all cursor-pointer ${
              activeTab === 'video'
                ? 'bg-gradient-to-r from-amber-400 to-orange-500 text-zinc-950 shadow-md font-black'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Play className="h-4 w-4 fill-current shrink-0" />
            <span className="truncate">Trailer (MP4)</span>
          </button>
          <button
            onClick={() => setActiveTab('poster')}
            className={`flex items-center justify-center gap-1.5 sm:gap-2 rounded-lg py-2.5 px-2 font-display text-xs sm:text-sm font-bold transition-all cursor-pointer ${
              activeTab === 'poster'
                ? 'bg-gradient-to-r from-amber-400 to-orange-500 text-zinc-950 shadow-md font-black'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <ImageIcon className="h-4 w-4 shrink-0" />
            <span className="truncate">Pôster Oficial</span>
          </button>
        </div>

        {activeTab === 'christmas' ? (
          <div className="space-y-4">
            {/* Real 3D Camera Angle Selector */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900/75 px-3 py-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-zinc-300">
                <Camera className="h-4 w-4 text-amber-400" />
                <span>Câmera 3D Real (1920×1080):</span>
              </div>
              <div className="flex items-center gap-1.5">
                {([
                  { id: 'hero', label: 'Frente da Tropa' },
                  { id: 'campfire', label: 'Fogueira & Cabana' },
                  { id: 'wide', label: 'Panorâmica Neve' },
                ] as const).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={rendering3d}
                    onClick={() => setPostcardAngle(opt.id)}
                    className={`rounded-lg px-2.5 py-1 font-display text-[11px] font-bold transition-colors cursor-pointer ${
                      postcardAngle === opt.id
                        ? 'bg-amber-400 text-zinc-950'
                        : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Real 3D Rendered Postcard Video Cover Preview */}
            <div className="relative overflow-hidden rounded-xl border border-red-500/35 bg-zinc-900 shadow-2xl min-h-[220px] flex items-center justify-center">
              {rendering3d && (
                <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-zinc-950/70 backdrop-blur-xs">
                  <Loader2 className="h-7 w-7 animate-spin text-amber-400" />
                  <span className="font-display text-xs font-bold tracking-wider text-amber-200">
                    RENDERIZANDO CENA 3D REAL (1920×1080)...
                  </span>
                </div>
              )}
              {postcard3dUrl && (
                <img
                  src={postcard3dUrl}
                  alt="Capa Cartão Postal 3D — Kael e Tropa na Neve"
                  referrerPolicy="no-referrer"
                  className="w-full max-h-[340px] object-contain mx-auto bg-zinc-950"
                />
              )}
            </div>

            {/* MP3 Player Card */}
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/75 p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="font-display text-sm sm:text-base font-black text-white">
                    Sinfonia Completa de Natal · Firestorm Royale
                  </div>
                  <div className="text-xs text-zinc-400">
                    MP3 Estéreo 192 kbps (01:39) · Piano, Celesta, Harpa, Flauta, Oboé, Violino, Coro, Metais, Sinos e Bateria
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-950/60 px-2.5 py-1 font-mono-num text-[11px] font-bold text-emerald-300 self-start sm:self-auto">
                  MODELOS 3D REAIS DO JOGO
                </span>
              </div>

              <audio controls src={xmasMp3Path} className="w-full" />
            </div>

            {/* Download Buttons */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                onClick={handleDownloadXmasMp3}
                className="flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-red-600 to-rose-500 px-5 py-3.5 font-display text-sm font-black text-white hover:brightness-110 active:scale-95 transition-all cursor-pointer shadow-[0_0_24px_rgba(225,29,72,0.4)]"
              >
                {mp3Downloaded ? <Check className="h-5 w-5 stroke-[3]" /> : <Download className="h-5 w-5 stroke-[2.5]" />}
                {mp3Downloaded ? 'MP3 BAIXADO!' : 'BAIXAR MÚSICA COMPLETA (MP3)'}
              </button>

              <button
                type="button"
                disabled={!postcard3dUrl || rendering3d}
                onClick={handleDownloadXmasCard}
                className="flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 disabled:opacity-50 px-5 py-3.5 font-display text-sm font-black text-zinc-950 hover:brightness-110 active:scale-95 transition-all cursor-pointer shadow-[0_0_24px_rgba(245,158,11,0.4)]"
              >
                {cardDownloaded ? <Check className="h-5 w-5 stroke-[3]" /> : <ImageIcon className="h-5 w-5 stroke-[2.5]" />}
                {cardDownloaded ? 'CAPA 3D BAIXADA!' : 'BAIXAR CAPA 3D POSTAL (PNG 1080P)'}
              </button>
            </div>
          </div>
        ) : activeTab === 'video' ? (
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
                referrerPolicy="no-referrer"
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
