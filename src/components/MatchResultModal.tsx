import React, { useCallback, useMemo, useState } from 'react';
import { ArrowUpRight, Check, ChevronRight, Crown, Download, RotateCcw, Share2, Skull, TrendingDown, TrendingUp } from 'lucide-react';
import capturaBooyahImg from '../../Captura de tela 2026-12-07 182520.png';
import imagesBooyahImg from '../../images.png';
import { GLADIATOR_ARENAS } from '../game/constants';
import { getRankInfo } from '../game/ranks';
import { GameSettings, MapId, MatchResult } from '../game/types';
import { RankEmblem } from './RankBadge';

interface MatchResultModalProps {
  result: MatchResult;
  rpDelta?: number | null;
  currentRp?: number | null;
  previousRp?: number | null;
  playerId?: string | null;
  settings?: GameSettings;
  onCaptureScreenshot?: () => string | null;
  onPlayAgain: () => void;
  onBackToLobby: () => void;
}

const MAP_LABELS: Record<MapId, string> = {
  bermuda2: 'Bermuda #2',
  bermuda: 'Bermuda',
  laguna: 'Lagoa Paraíso',
  metropole: 'Metrópole C4',
  ruina: 'Distrito Demolição',
  sandbox: 'Modo Sandbox',
};

function formatDisplayId(rawId?: string | null): string {
  if (!rawId) return '1102367726';
  const digits = rawId.replace(/\D/g, '');
  if (digits.length >= 6) return digits.slice(0, 10);
  let hash = 1102367726;
  for (let i = 0; i < rawId.length; i++) {
    hash = Math.abs((hash * 31 + rawId.charCodeAt(i)) % 999999999);
  }
  return String(hash).padStart(10, '1');
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export const MatchResultModal: React.FC<MatchResultModalProps> = ({
  result,
  rpDelta,
  currentRp,
  previousRp,
  playerId,
  settings,
  onCaptureScreenshot,
  onPlayAgain,
  onBackToLobby,
}) => {
  // Stage 1: 'splash' (small growing & spinning BOOYAH + "CONTINUAR")
  // Stage 2: 'summary' (Free Fire post-match screen with #1/total, scoreboard, frango, Compartilhar print & Voltar)
  const [booyahStage, setBooyahStage] = useState<'splash' | 'summary'>('splash');
  const [sharing, setSharing] = useState(false);
  const [shareToast, setShareToast] = useState<string | null>(null);

  const scaleVal = settings?.booyahDeathScale ?? 0.82;

  const mins = Math.floor(result.survivalTime / 60);
  const secs = Math.floor(result.survivalTime % 60);

  const effectiveRp = currentRp ?? 1000;
  const currentRank = useMemo(() => getRankInfo(effectiveRp), [effectiveRp]);
  const prevRank = useMemo(
    () => (previousRp !== null && previousRp !== undefined ? getRankInfo(previousRp) : null),
    [previousRp]
  );
  const promoted = Boolean(prevRank && currentRank.tierIndex > prevRank.tierIndex);
  const demoted = Boolean(prevRank && currentRank.tierIndex < prevRank.tierIndex);

  // High kills (>= 4) -> AK-47 chicken mascot (images.png); fewer kills -> roast chicken platter (Captura de tela)
  const highKillVictory = result.kills >= 4;
  const booyahBannerImg = highKillVictory ? imagesBooyahImg : capturaBooyahImg;

  const displayId = useMemo(() => formatDisplayId(playerId), [playerId]);
  const teamSuffix =
    result.teamSize === 'squad' ? ' (Squad)' : result.teamSize === 'duo' ? ' (Duo)' : '';
  const modeLabel =
    (result.matchMode === 'gladiadores'
      ? 'Gladiadores'
      : result.matchMode === 'treinamento'
      ? 'Modo Treinamento'
      : result.matchMode === 'blitz'
      ? 'Modo Blitz'
      : 'Modo Clássico') + teamSuffix;
  const gladiatorArenaLabel =
    GLADIATOR_ARENAS.find((a) => a.id === result.gladiatorArenaId)?.name || 'Arena MD5';
  const mapLabel =
    result.matchMode === 'gladiadores'
      ? gladiatorArenaLabel
      : result.matchMode === 'treinamento'
      ? 'Ilha Treino'
      : MAP_LABELS[result.mapId] || 'Bermuda';
  const headlineText = result.booyah
    ? 'BOOYAH!'
    : result.abandoned
    ? 'PARTIDA ENCERRADA'
    : 'ELIMINADO';
  const hasRpDelta = rpDelta !== undefined && rpDelta !== null;
  const rpDeltaNum = hasRpDelta ? rpDelta : 0;
  const whatsappHref = useMemo(() => {
    const headline = result.booyah ? 'BOOYAH! #1' : `Top #${result.placement}`;
    const msg = `${headline} no FIRESTORM BR (${modeLabel} - ${mapLabel})! ${result.kills} abates · ${result.damageDealt} de dano · ${result.headshots} capas!`;
    return `https://wa.me/?text=${encodeURIComponent(msg)}`;
  }, [result.booyah, result.placement, result.kills, result.damageDealt, result.headshots, modeLabel, mapLabel]);

  const handleShareScreenshot = useCallback(async () => {
    if (sharing) return;
    setSharing(true);
    setShareToast(null);

    try {
      const width = 1280;
      const height = 720;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // 1. Draw live 3D battlefield WebGL frame as background (cover fit)
      const frameUrl = onCaptureScreenshot?.() || null;
      if (frameUrl) {
        try {
          const bgImg = await loadImage(frameUrl);
          const scale = Math.max(width / bgImg.width, height / bgImg.height);
          const dw = bgImg.width * scale;
          const dh = bgImg.height * scale;
          ctx.drawImage(bgImg, (width - dw) / 2, (height - dh) / 2, dw, dh);
        } catch {
          ctx.fillStyle = '#18181b';
          ctx.fillRect(0, 0, width, height);
        }
      } else {
        ctx.fillStyle = '#18181b';
        ctx.fillRect(0, 0, width, height);
      }

      // Top & bottom subtle vignettes for legibility
      const topGrad = ctx.createLinearGradient(0, 0, 0, 220);
      topGrad.addColorStop(0, 'rgba(0,0,0,0.68)');
      topGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = topGrad;
      ctx.fillRect(0, 0, width, 220);

      const botGrad = ctx.createLinearGradient(0, height - 200, 0, height);
      botGrad.addColorStop(0, 'rgba(0,0,0,0)');
      botGrad.addColorStop(1, 'rgba(0,0,0,0.72)');
      ctx.fillStyle = botGrad;
      ctx.fillRect(0, height - 200, width, 200);

      // 2. Top-left ID + BOOYAH! / ELIMINADO
      ctx.textBaseline = 'top';
      ctx.fillStyle = 'rgba(244,244,245,0.88)';
      ctx.font = 'bold 20px sans-serif';
      ctx.fillText(`ID: ${displayId}`, 54, 34);

      ctx.fillStyle = result.booyah ? '#facc15' : '#f87171';
      ctx.font = '900 44px sans-serif';
      ctx.fillText(headlineText, 54, 62);

      // 3. Top-right #1/total
      ctx.textAlign = 'right';
      const totalStr = `/${result.totalCombatants}`;
      ctx.font = 'bold 34px sans-serif';
      const totalWidth = ctx.measureText(totalStr).width;
      ctx.fillStyle = '#ffffff';
      ctx.fillText(totalStr, width - 54, 52);

      ctx.fillStyle = result.booyah ? '#facc15' : '#f4f4f5';
      ctx.font = '900 italic 66px sans-serif';
      ctx.fillText(`#${result.placement}`, width - 54 - totalWidth - 4, 28);
      ctx.textAlign = 'left';

      // 4. Scoreboard panel on the left (matching screenshot)
      const panelX = 54;
      const panelY = 175;
      const panelW = 680;
      const headerH = 40;
      const rowH = 68;

      ctx.fillStyle = 'rgba(12, 14, 18, 0.72)';
      ctx.fillRect(panelX, panelY, panelW, headerH);

      ctx.fillStyle = 'rgba(24, 27, 34, 0.62)';
      ctx.fillRect(panelX, panelY + headerH, panelW, rowH);

      // Gold separator under table header
      ctx.fillStyle = '#facc15';
      ctx.fillRect(panelX, panelY + headerH - 2, panelW, 2.5);

      ctx.fillStyle = '#e4e4e7';
      ctx.font = 'bold 18px sans-serif';
      ctx.fillText('NOME', panelX + 86, panelY + 11);
      ctx.textAlign = 'center';
      ctx.fillText('Abates', panelX + 350, panelY + 11);
      ctx.fillText('Moedas ganhas', panelX + 545, panelY + 11);
      ctx.textAlign = 'left';

      // Avatar box
      ctx.fillStyle = '#3f3f46';
      ctx.fillRect(panelX + 18, panelY + headerH + 11, 46, 46);
      ctx.strokeStyle = '#a1a1aa';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(panelX + 18, panelY + headerH + 11, 46, 46);
      ctx.fillStyle = '#d4d4d8';
      ctx.beginPath();
      ctx.arc(panelX + 41, panelY + headerH + 27, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(panelX + 41, panelY + headerH + 52, 15, Math.PI, 0);
      ctx.fill();

      // Player Name
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 22px sans-serif';
      ctx.fillText(result.characterName, panelX + 78, panelY + headerH + 21);

      // Kills
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 24px monospace';
      ctx.fillText(String(result.kills), panelX + 350, panelY + headerH + 21);

      // Gold earned
      ctx.fillStyle = '#facc15';
      ctx.font = 'bold 22px monospace';
      ctx.fillText(`${result.goldEarned}/900`, panelX + 545, panelY + headerH + 14);
      ctx.fillStyle = '#4ade80';
      ctx.font = 'bold 16px sans-serif';
      const rpStr =
        rpDelta !== undefined && rpDelta !== null
          ? `${rpDelta >= 0 ? `+${rpDelta}` : rpDelta} RP`
          : `+${result.damageDealt} DMG`;
      ctx.fillText(rpStr, panelX + 545, panelY + headerH + 40);
      ctx.textAlign = 'left';

      // 5. Right-side Chicken sticker ("frango") when Booyah
      if (result.booyah) {
        try {
          const chickenImg = await loadImage(booyahBannerImg);
          const maxW = 240;
          const maxH = 220;
          const scale = Math.min(maxW / chickenImg.width, maxH / chickenImg.height);
          const drawW = chickenImg.width * scale;
          const drawH = chickenImg.height * scale;
          const cx = width - 190 - drawW / 2;
          const cy = height - 240 - drawH;
          ctx.drawImage(chickenImg, cx, cy, drawW, drawH);

          ctx.textAlign = 'center';
          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 20px sans-serif';
          ctx.fillText('BOOYAH!', width - 190, cy + drawH + 10);
          ctx.textAlign = 'left';
        } catch {
          // ignore if sticker failed
        }
      }

      // 6. Bottom-left mode/map strip + FIRESTORM logo
      const stripGrad = ctx.createLinearGradient(54, 0, 520, 0);
      stripGrad.addColorStop(0, 'rgba(255,255,255,0.92)');
      stripGrad.addColorStop(0.75, 'rgba(255,255,255,0.72)');
      stripGrad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = stripGrad;
      ctx.fillRect(54, height - 135, 466, 34);

      ctx.fillStyle = '#18181b';
      ctx.font = 'bold 19px sans-serif';
      ctx.fillText(`${modeLabel} · ${mapLabel}`, 70, height - 127);

      ctx.fillStyle = '#ffffff';
      ctx.font = '900 44px sans-serif';
      ctx.fillText('FIRESTORM', 54, height - 90);
      ctx.fillStyle = '#facc15';
      ctx.font = 'bold 15px sans-serif';
      ctx.fillText('BATTLEGROUNDS · CAPTURA OFICIAL', 56, height - 42);

      // Export PNG Blob -> Download + Web Share API (if supported)
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/png')
      );
      if (!blob) return;

      const filename = `firestorm-${result.booyah ? 'booyah' : 'top'}-${result.placement}.png`;
      triggerDownload(blob, filename);

      const file = new File([blob], filename, { type: 'image/png' });
      const navWithShare = navigator as Navigator & {
        canShare?: (data: ShareData) => boolean;
      };
      if (typeof navWithShare.share === 'function' && navWithShare.canShare?.({ files: [file] })) {
        try {
          await navWithShare.share({
            files: [file],
            title: result.booyah ? 'BOOYAH! Firestorm BR' : 'Resultado Firestorm BR',
            text: `${result.booyah ? 'BOOYAH!' : `Top #${result.placement}`} com ${result.kills} abates em ${mapLabel}!`,
          });
          setShareToast('Print baixado e compartilhado!');
          return;
        } catch {
          // User cancelled native share sheet; file download still succeeded
        }
      }

      setShareToast('Print salvo em PNG! Pronto para enviar no WhatsApp.');
    } finally {
      setSharing(false);
    }
  }, [
    sharing,
    onCaptureScreenshot,
    displayId,
    result,
    rpDelta,
    booyahBannerImg,
    modeLabel,
    mapLabel,
  ]);

  if (result.booyah && booyahStage === 'splash') {
    return (
      <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/85 p-4 overflow-hidden">
        {/* Radial Celebration Glow */}
        <div
          className="pointer-events-none absolute inset-0 opacity-60"
          style={{
            background:
              'radial-gradient(circle at center, rgba(245,158,11,0.35) 0%, rgba(234,88,12,0.12) 38%, rgba(0,0,0,0.95) 75%)',
          }}
        />

        {/* Growing + Spinning BOOYAH Emblem */}
        <div className="relative z-10 flex flex-col items-center text-center" style={{ transform: `scale(${scaleVal})`, transformOrigin: 'center' }}>
          <div className="animate-booyah-grow-spin flex flex-col items-center">
            <div className="mb-3 flex h-24 w-24 items-center justify-center rounded-3xl border-2 border-amber-300 bg-gradient-to-br from-amber-400 via-orange-500 to-red-600 shadow-[0_0_55px_rgba(245,158,11,0.75)]">
              <Crown className="h-14 w-14 text-zinc-950 stroke-[2.4]" />
            </div>
            <div className="rounded-2xl border-2 border-amber-400/80 bg-zinc-950/90 px-8 py-4 shadow-[0_0_60px_rgba(245,158,11,0.45)]">
              <h1 className="font-display text-5xl sm:text-7xl font-black italic tracking-widest text-transparent bg-clip-text bg-gradient-to-b from-yellow-200 via-amber-400 to-orange-500 drop-shadow-[0_4px_12px_rgba(0,0,0,0.95)]">
                BOOYAH!
              </h1>
              <p className="mt-1 font-display text-xs sm:text-sm font-bold tracking-[0.25em] text-amber-200 uppercase">
                VITÓRIA SUPREMA · {result.characterName}
              </p>
            </div>
          </div>

          <div className="mt-4 flex items-center gap-3 rounded-2xl border border-white/15 bg-zinc-950/90 px-4 py-2.5 shadow-xl">
            <RankEmblem tierId={currentRank.id} size="md" />
            <div className="text-left">
              <div className="flex items-center gap-2">
                <span className={`font-display text-sm font-black uppercase ${currentRank.textColor}`}>
                  {currentRank.label}
                </span>
                {hasRpDelta && (
                  <span
                    className={`rounded-md px-2 py-0.5 font-mono-num text-xs font-black ${
                      rpDeltaNum > 0
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/50'
                        : rpDeltaNum < 0
                        ? 'bg-red-500/20 text-red-300 border border-red-400/50'
                        : 'bg-zinc-800 text-zinc-300'
                    }`}
                  >
                    {rpDeltaNum >= 0 ? `+${rpDeltaNum}` : rpDeltaNum} RP
                  </span>
                )}
              </div>
              <div className="font-mono-num text-xs text-zinc-300">{currentRank.rp} RP</div>
            </div>
          </div>

          <button
            onClick={() => setBooyahStage('summary')}
            className="animate-booyah-continue mt-6 flex items-center gap-2 rounded-2xl border-2 border-amber-300 bg-gradient-to-r from-amber-400 to-orange-500 px-8 py-3.5 font-display text-base sm:text-lg font-black tracking-wider text-zinc-950 shadow-[0_0_30px_rgba(245,158,11,0.5)] hover:brightness-110 active:scale-95 transition-transform cursor-pointer"
          >
            CONTINUAR
            <ChevronRight className="h-5 w-5 stroke-[2.8]" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`fixed inset-0 z-50 overflow-hidden select-none ${
        result.booyah ? 'animate-booyah-fade-in' : ''
      }`}
      style={{
        background:
          'linear-gradient(180deg, rgba(0,0,0,0.62) 0%, rgba(0,0,0,0.08) 28%, rgba(0,0,0,0.08) 70%, rgba(0,0,0,0.72) 100%)',
      }}
    >
      <div
        className="h-full w-full flex flex-col justify-between p-4 sm:p-7 md:p-9"
        style={{
          transform: `scale(${scaleVal})`,
          transformOrigin: 'center',
        }}
      >
      {/* TOP BAR: ID + BOOYAH/ELIMINADO (left) and #1/total (right) */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="font-mono-num text-[11px] sm:text-sm font-semibold text-zinc-200/90 drop-shadow">
            ID: {displayId}
          </div>
          <h1
            className={`font-display text-2xl sm:text-4xl md:text-5xl font-black tracking-wide drop-shadow-[0_3px_10px_rgba(0,0,0,0.9)] ${
              result.booyah ? 'text-yellow-400' : result.abandoned ? 'text-amber-300' : 'text-red-400'
            }`}
          >
            {headlineText}
          </h1>
          {!result.booyah && result.abandoned && (
            <p className="text-[11px] sm:text-xs text-amber-200/90 drop-shadow">
              Você encerrou a partida antes do fim · Pontuação de patente aplicada
            </p>
          )}
          {!result.booyah && !result.abandoned && result.killerName && (
            <p className="text-[11px] sm:text-xs text-zinc-300 drop-shadow">
              Eliminado por <strong className="text-white">{result.killerName}</strong>
            </p>
          )}
        </div>

        <div className="text-right leading-none drop-shadow-[0_4px_12px_rgba(0,0,0,0.95)]">
          <span
            className={`font-display text-4xl sm:text-6xl font-black italic ${
              result.booyah ? 'text-yellow-400' : 'text-white'
            }`}
          >
            #{result.placement}
          </span>
          <span className="font-display text-xl sm:text-3xl font-bold text-zinc-100">
            /{result.totalCombatants}
          </span>
        </div>
      </div>

      {/* MIDDLE ROW: Scoreboard Table (Left) + Frango Mascot Sticker (Right) */}
      <div className="my-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pt-2">
        {/* Free Fire Scoreboard Bar */}
        <div className="w-full max-w-[540px] sm:max-w-[600px] overflow-hidden border border-white/10 bg-black/75 shadow-2xl">
          <div className="grid grid-cols-[1.6fr_0.65fr_1.15fr] items-center border-b-2 border-yellow-400 bg-black/55 px-3 py-1.5 text-[11px] sm:text-xs font-bold tracking-wide text-zinc-200">
            <span className="pl-1">NOME</span>
            <span className="text-center">Abates</span>
            <span className="text-center">Moedas ganhas</span>
          </div>

          <div className="grid grid-cols-[1.6fr_0.65fr_1.15fr] items-center px-3 py-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center border border-zinc-400/70 bg-zinc-700/80 text-zinc-200">
                {result.booyah ? <Crown className="h-5 w-5 text-yellow-400" /> : <Skull className="h-5 w-5 text-red-400" />}
              </div>
              <div className="min-w-0">
                <div className="truncate font-display text-sm sm:text-base font-bold text-white drop-shadow">
                  {result.characterName}
                </div>
                <div className="text-[10px] sm:text-[11px] text-zinc-300">
                  Dano {result.damageDealt} · {result.headshots} capas · {mins}:{String(secs).padStart(2, '0')}
                </div>
              </div>
            </div>

            <div className="text-center font-mono-num text-base sm:text-xl font-black text-white">
              {result.kills}
            </div>

            <div className="flex flex-col items-center justify-center leading-tight">
              <div className="flex items-center gap-1.5 font-mono-num text-xs sm:text-sm font-black text-yellow-400">
                <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-yellow-400 text-[9px] font-black text-zinc-950">
                  $
                </span>
                {result.goldEarned}/900
              </div>
              <div className="mt-0.5 flex items-center gap-1 font-mono-num text-[11px] font-bold">
                <span
                  className={`inline-block h-2 w-2 rounded-full ${
                    rpDelta !== undefined && rpDelta !== null && rpDelta < 0
                      ? 'bg-red-400'
                      : 'bg-emerald-400'
                  }`}
                />
                <span
                  className={
                    rpDelta !== undefined && rpDelta !== null && rpDelta < 0
                      ? 'text-red-400'
                      : 'text-emerald-400'
                  }
                >
                  {rpDelta !== undefined && rpDelta !== null
                    ? `${rpDelta >= 0 ? `+${rpDelta}` : rpDelta} RP`
                    : `${result.accuracy}% Prec.`}
                </span>
              </div>
            </div>
          </div>

          {currentRank && (
            <div className="border-t border-white/10 bg-black/55 px-3 py-2.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <RankEmblem tierId={currentRank.id} size="md" />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                      Patente:
                    </span>
                    <span className={`font-display text-sm font-black ${currentRank.textColor}`}>
                      {currentRank.label.toUpperCase()}
                    </span>
                    <span className="font-mono-num text-xs font-bold text-white">
                      {currentRank.rp} RP
                    </span>
                    {promoted && prevRank && (
                      <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/20 border border-amber-400/60 px-1.5 py-0.5 text-[10px] font-black text-amber-300 animate-pulse">
                        <ArrowUpRight className="h-3 w-3" />
                        PROMOVIDO! {prevRank.label} → {currentRank.label}
                      </span>
                    )}
                    {demoted && prevRank && (
                      <span className="inline-flex items-center gap-0.5 rounded bg-red-500/20 border border-red-400/50 px-1.5 py-0.5 text-[10px] font-bold text-red-300">
                        <TrendingDown className="h-3 w-3" />
                        {prevRank.label} → {currentRank.label}
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex items-center gap-2">
                    <div className="h-2 w-36 sm:w-52 overflow-hidden rounded-full bg-zinc-900 border border-zinc-700/80">
                      <div
                        className={`h-full rounded-full bg-gradient-to-r ${currentRank.barClass} transition-all duration-500`}
                        style={{ width: `${Math.max(4, currentRank.progressPct)}%` }}
                      />
                    </div>
                    <span className="font-mono-num text-[10px] text-zinc-300">
                      {currentRank.nextTier
                        ? `Faltam ${currentRank.rpToNext} RP p/ ${currentRank.nextTier.label}`
                        : 'Patente Máxima!'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right Side: LARGE Patente & RP Card + Booyah Chicken */}
        <div className="self-center sm:self-center flex flex-col sm:flex-row items-center gap-3 sm:gap-4 mr-0 sm:mr-2">
          {result.booyah && (
            <div className="hidden md:flex flex-col items-center">
              <img
                src={booyahBannerImg}
                alt={highKillVictory ? 'Frango com AK-47 Booyah' : 'Frango Assado Booyah'}
                className="h-32 md:h-40 w-auto object-contain drop-shadow-[0_10px_22px_rgba(0,0,0,0.85)]"
              />
              <span className="mt-1 font-display text-xs font-black tracking-widest text-yellow-300 drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
                BOOYAH!
              </span>
            </div>
          )}

          {/* Large Prominent Rank & RP Showcase Panel */}
          <div
            className={`w-64 sm:w-72 rounded-2xl border-2 bg-zinc-950/92 p-4 text-center shadow-2xl flex flex-col items-center gap-2 ${currentRank.borderClass}`}
            style={{ boxShadow: `0 0 42px ${currentRank.glowColor}` }}
          >
            <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.2em] text-zinc-400">
              <span>SUA PATENTE</span>
              {result.abandoned && !result.booyah && (
                <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] text-amber-300">
                  SAÍDA
                </span>
              )}
            </div>

            <RankEmblem tierId={currentRank.id} size="xl" />

            <div>
              <div className={`font-display text-2xl sm:text-3xl font-black tracking-wide uppercase leading-none ${currentRank.textColor}`}>
                {currentRank.label}
              </div>
              <div className="mt-1 font-mono-num text-sm font-black text-white">
                {currentRank.rp.toLocaleString('pt-BR')} RP
              </div>
            </div>

            {/* +RP / -RP Delta Pill */}
            <div
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-1.5 font-mono-num text-base font-black ${
                !hasRpDelta
                  ? 'border-zinc-700 bg-zinc-900 text-zinc-300'
                  : rpDeltaNum > 0
                  ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-300 shadow-[0_0_18px_rgba(16,185,129,0.28)]'
                  : rpDeltaNum < 0
                  ? 'border-red-400/70 bg-red-500/20 text-red-300 shadow-[0_0_18px_rgba(239,68,68,0.28)]'
                  : 'border-zinc-700 bg-zinc-900 text-zinc-300'
              }`}
            >
              {hasRpDelta && rpDeltaNum > 0 && <TrendingUp className="h-4 w-4" />}
              {hasRpDelta && rpDeltaNum < 0 && <TrendingDown className="h-4 w-4" />}
              <span>
                {result.matchMode === 'treinamento'
                  ? 'MODO TREINO (0 RP)'
                  : hasRpDelta
                  ? `${rpDeltaNum > 0 ? `+${rpDeltaNum}` : rpDeltaNum} RP`
                  : '0 RP'}
              </span>
            </div>

            {promoted && prevRank && (
              <div className="inline-flex items-center gap-1 rounded-lg bg-amber-500/20 border border-amber-400/60 px-2.5 py-1 text-[11px] font-black text-amber-300 animate-pulse">
                <ArrowUpRight className="h-3.5 w-3.5" />
                SUBIU DE PATENTE! {prevRank.label} → {currentRank.label}
              </div>
            )}
            {demoted && prevRank && (
              <div className="inline-flex items-center gap-1 rounded-lg bg-red-500/20 border border-red-400/60 px-2.5 py-1 text-[11px] font-black text-red-300">
                <TrendingDown className="h-3.5 w-3.5" />
                CAIU PARA {currentRank.label.toUpperCase()}
              </div>
            )}

            <div className="w-full space-y-1 pt-1">
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-zinc-900 border border-zinc-700/80">
                <div
                  className={`h-full rounded-full bg-gradient-to-r ${currentRank.barClass} transition-all duration-500`}
                  style={{ width: `${Math.max(6, currentRank.progressPct)}%` }}
                />
              </div>
              <div className="font-mono-num text-[10px] text-zinc-400">
                {currentRank.nextTier
                  ? `Faltam ${currentRank.rpToNext} RP p/ ${currentRank.nextTier.label}`
                  : 'Patente Máxima Alcançada!'}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* BOTTOM BAR: Mode/Map + Logo (left) and COMPARTILHAR + VOLTAR (right) */}
      <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-end justify-between gap-4">
        {/* Bottom-left Mode strip & Brand */}
        <div>
          <div
            className="inline-flex items-center gap-2 px-3 py-1 text-xs sm:text-sm font-bold text-zinc-900"
            style={{
              background:
                'linear-gradient(90deg, rgba(255,255,255,0.94) 0%, rgba(255,255,255,0.75) 75%, rgba(255,255,255,0) 100%)',
            }}
          >
            <span>{modeLabel}</span>
            <span className="font-black text-amber-700">{mapLabel}</span>
          </div>
          <div className="mt-1 flex items-baseline gap-2 drop-shadow-[0_3px_8px_rgba(0,0,0,0.95)]">
            <span className="font-display text-2xl sm:text-4xl font-black tracking-wider text-white">
              FIRE<span className="text-yellow-400">STORM</span>
            </span>
            <span className="text-[10px] sm:text-xs font-semibold tracking-widest text-zinc-300 uppercase">
              battlegrounds
            </span>
          </div>
        </div>

        {/* Bottom-right Yellow Free Fire Action Buttons */}
        <div className="flex flex-col items-end gap-2">
          {shareToast && (
            <div className="flex flex-wrap items-center justify-end gap-2 rounded-lg border border-emerald-400/50 bg-zinc-950/90 px-3 py-1.5 text-[11px] sm:text-xs text-emerald-300 shadow-lg">
              <Check className="h-3.5 w-3.5 shrink-0" />
              <span>{shareToast}</span>
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded bg-emerald-500 px-2 py-0.5 font-bold text-zinc-950 hover:bg-emerald-400"
              >
                WhatsApp
              </a>
            </div>
          )}

          <div className="flex flex-col gap-2 w-full sm:w-48">
            <button
              onClick={handleShareScreenshot}
              disabled={sharing}
              className="flex items-center justify-center gap-2 rounded bg-gradient-to-b from-yellow-300 via-yellow-400 to-amber-500 px-5 py-2.5 font-display text-sm sm:text-base font-black tracking-wider text-zinc-950 shadow-[0_4px_14px_rgba(250,204,21,0.4)] hover:brightness-110 active:scale-95 transition-transform disabled:opacity-60 cursor-pointer"
            >
              {sharing ? <Download className="h-4 w-4 animate-bounce" /> : <Share2 className="h-4 w-4 stroke-[2.5]" />}
              {sharing ? 'SALVANDO...' : 'COMPARTILHAR'}
            </button>

            <div className="grid grid-cols-[auto_1fr] gap-2">
              <button
                onClick={onPlayAgain}
                title="Jogar Nova Partida"
                className="flex items-center justify-center rounded border border-amber-400/60 bg-zinc-950/85 px-3 py-2.5 text-amber-300 hover:bg-zinc-900 active:scale-95 cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
              <button
                onClick={onBackToLobby}
                className="flex items-center justify-center rounded bg-gradient-to-b from-yellow-300 via-yellow-400 to-amber-500 px-5 py-2.5 font-display text-sm sm:text-base font-black tracking-wider text-zinc-950 shadow-[0_4px_14px_rgba(250,204,21,0.35)] hover:brightness-110 active:scale-95 transition-transform cursor-pointer"
              >
                VOLTAR
              </button>
            </div>
          </div>
        </div>
      </div>
      </div>
    </div>
  );
};
