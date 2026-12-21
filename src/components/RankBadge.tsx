import React, { useState } from 'react';
import { Award, Check, CheckCircle2, Copy, Crosshair, Flame, Lock, Shield, Skull, Swords, Trophy, X } from 'lucide-react';
import { getRankInfo, RANK_TIERS, RankTierId } from '../game/ranks';
import { ServerUser } from '../game/types';

interface RankEmblemProps {
  tierId: RankTierId;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl';
  className?: string;
}

const SIZE_MAP = {
  xs: 'h-4 w-4',
  sm: 'h-6 w-6',
  md: 'h-10 w-10',
  lg: 'h-16 w-16',
  xl: 'h-24 w-24 sm:h-28 sm:w-28',
  '2xl': 'h-28 w-28 sm:h-32 sm:w-32',
};

export const RankEmblem: React.FC<RankEmblemProps> = ({ tierId, size = 'sm', className = '' }) => {
  const tier = RANK_TIERS.find((t) => t.id === tierId) || RANK_TIERS[0];
  const stars =
    tierId === 'bronze'
      ? 1
      : tierId === 'prata'
      ? 2
      : tierId === 'ouro'
      ? 3
      : tierId === 'platina'
      ? 3
      : tierId === 'diamante'
      ? 4
      : 5;

  return (
    <svg
      viewBox="0 0 64 64"
      className={`${SIZE_MAP[size]} shrink-0 drop-shadow-[0_2px_6px_rgba(0,0,0,0.65)] ${className}`}
      aria-label={`Patente ${tier.label}`}
    >
      {/* Side wings for Platina / Diamante / Mestre */}
      {(tierId === 'platina' || tierId === 'diamante' || tierId === 'mestre') && (
        <g fill={tier.secondaryHex} opacity="0.9">
          <path d="M12 20 L3 14 L7 25 L2 28 L10 34 L14 29 Z" />
          <path d="M52 20 L61 14 L57 25 L62 28 L54 34 L50 29 Z" />
        </g>
      )}

      {/* Crown spikes for Mestre */}
      {tierId === 'mestre' && (
        <path
          d="M19 14 L24 5 L32 11 L40 5 L45 14 Z"
          fill="#fde047"
          stroke="#9f1239"
          strokeWidth="1.5"
        />
      )}

      {/* Main Shield */}
      <path
        d="M32 7 L52 15 V33 C52 45 43 54 32 59 C21 54 12 45 12 33 V15 Z"
        fill={tier.rimHex}
        stroke={tier.secondaryHex}
        strokeWidth="2.8"
      />
      <path
        d="M32 11 L48 18 V32 C48 42 40.5 49.5 32 54 C23.5 49.5 16 42 16 32 V18 Z"
        fill={tier.primaryHex}
      />

      {/* Inner Emblem Geometry */}
      {tierId === 'diamante' ? (
        <polygon
          points="32,17 43,29 32,45 21,29"
          fill={tier.secondaryHex}
          stroke="#ffffff"
          strokeWidth="1.5"
        />
      ) : tierId === 'mestre' ? (
        <polygon
          points="32,17 36,26 45,27 38,33 40,43 32,38 24,43 26,33 19,27 28,26"
          fill={tier.secondaryHex}
        />
      ) : (
        <path
          d="M32 18 L41 28 L32 42 L23 28 Z"
          fill={tier.secondaryHex}
          opacity="0.92"
        />
      )}

      {/* Tier Stars at bottom */}
      <g fill="#ffffff">
        {Array.from({ length: Math.min(stars, 3) }).map((_, i) => {
          const offset = (i - (Math.min(stars, 3) - 1) / 2) * 8;
          return <circle key={i} cx={32 + offset} cy={49} r="2.1" />;
        })}
      </g>
    </svg>
  );
};

interface RankBadgeProps {
  rp: number;
  compact?: boolean;
  showRp?: boolean;
}

export const RankBadge: React.FC<RankBadgeProps> = ({ rp, compact = false, showRp = true }) => {
  const rank = getRankInfo(rp);
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border font-semibold ${rank.badgeClass} ${
        compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-[11px]'
      }`}
    >
      <RankEmblem tierId={rank.id} size="xs" />
      <span>{rank.label}</span>
      {showRp && <span className="font-mono-num opacity-85">· {rank.rp} RP</span>}
    </span>
  );
};

interface ProfileRankModalProps {
  user: ServerUser;
  onClose: () => void;
}

export const ProfileRankModal: React.FC<ProfileRankModalProps> = ({ user, onClose }) => {
  const [copiedId, setCopiedId] = useState(false);
  const rank = getRankInfo(user.rankPoints);
  const winRate = user.matches > 0 ? Math.round((user.booyahs / user.matches) * 100) : 0;
  const killsPerMatch = user.matches > 0 ? (user.kills / user.matches).toFixed(1) : '0.0';

  const handleCopyId = () => {
    if (!user.numericId) return;
    navigator.clipboard?.writeText(user.numericId).catch(() => {});
    setCopiedId(true);
    window.setTimeout(() => setCopiedId(false), 1600);
  };

  return (
    <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-zinc-800 bg-zinc-950 p-5 sm:p-6 space-y-5 shadow-2xl">
        {/* Modal Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Award className="h-5 w-5 text-amber-400" />
            <h2 className="font-display text-lg font-bold text-white tracking-wide">
              PERFIL DO JOGADOR & PATENTES
            </h2>
          </div>
          <button
            onClick={onClose}
            className="text-zinc-400 hover:text-white cursor-pointer"
            aria-label="Fechar Perfil"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Player Identity + Current Patente Card */}
        <div
          className={`rounded-2xl border ${rank.borderClass} bg-zinc-900/80 p-4 sm:p-5`}
          style={{ boxShadow: `0 0 32px -10px ${rank.glowColor}` }}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              {user.avatarUrl ? (
                <img
                  src={user.avatarUrl}
                  alt={user.name}
                  referrerPolicy="no-referrer"
                  className="h-14 w-14 rounded-xl object-cover border border-zinc-700"
                />
              ) : (
                <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-zinc-800 text-amber-400 font-display text-xl font-bold border border-zinc-700">
                  {user.name.slice(0, 2).toUpperCase()}
                </div>
              )}

              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-display text-xl font-black text-white">{user.name}</h3>
                  <span className="rounded bg-zinc-800 px-2 py-0.5 text-[10px] font-semibold text-zinc-300">
                    {user.provider === 'google'
                      ? 'Conta Google'
                      : user.provider === 'account'
                      ? 'Conta Protegida'
                      : 'Convidado'}
                  </span>
                  {user.numericId && (
                    <button
                      type="button"
                      onClick={handleCopyId}
                      title="Copiar seu ID para adicionar amigos"
                      className="inline-flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 font-mono-num text-[10px] font-bold text-amber-300 hover:bg-amber-500/20 cursor-pointer"
                    >
                      <span>ID: {user.numericId}</span>
                      {copiedId ? (
                        <Check className="h-2.5 w-2.5 text-emerald-400" />
                      ) : (
                        <Copy className="h-2.5 w-2.5" />
                      )}
                    </button>
                  )}
                </div>
                <p className="text-xs text-zinc-400 mt-0.5">{rank.description}</p>
              </div>
            </div>

            <div className="flex items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-950/90 px-4 py-2.5 shrink-0">
              <RankEmblem tierId={rank.id} size="md" />
              <div>
                <div className="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold">
                  Patente Atual
                </div>
                <div className={`font-display text-xl font-black leading-tight ${rank.textColor}`}>
                  {rank.label.toUpperCase()}
                </div>
                <div className="font-mono-num text-xs font-bold text-white">
                  {rank.rp} RP
                </div>
              </div>
            </div>
          </div>

          {/* RP Progress Bar */}
          <div className="mt-4 space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-zinc-300 font-medium">
                {rank.nextTier
                  ? `Progresso para ${rank.nextTier.label}`
                  : 'Patente Máxima Alcançada!'}
              </span>
              <span className="font-mono-num font-bold text-amber-300">
                {rank.nextTier
                  ? `${rank.rp} / ${rank.nextTier.minRp} RP (faltam ${rank.rpToNext} RP)`
                  : `${rank.rp} RP`}
              </span>
            </div>
            <div className="h-3 w-full overflow-hidden rounded-full bg-zinc-950 border border-zinc-800">
              <div
                className={`h-full rounded-full bg-gradient-to-r ${rank.barClass} transition-all duration-500`}
                style={{ width: `${Math.max(4, rank.progressPct)}%` }}
              />
            </div>
          </div>
        </div>

        {/* Career Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-3">
            <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
              <Swords className="h-3.5 w-3.5 text-amber-400" />
              <span>Partidas</span>
            </div>
            <div className="mt-1 font-mono-num text-lg font-black text-white">{user.matches}</div>
          </div>
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-3">
            <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
              <Trophy className="h-3.5 w-3.5 text-yellow-400" />
              <span>Booyahs</span>
            </div>
            <div className="mt-1 font-mono-num text-lg font-black text-yellow-400">
              {user.booyahs}{' '}
              <span className="text-[11px] font-semibold text-zinc-400">({winRate}%)</span>
            </div>
          </div>
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-3">
            <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
              <Skull className="h-3.5 w-3.5 text-red-400" />
              <span>Abates</span>
            </div>
            <div className="mt-1 font-mono-num text-lg font-black text-white">
              {user.kills}{' '}
              <span className="text-[11px] font-semibold text-zinc-400">({killsPerMatch}/part)</span>
            </div>
          </div>
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-3">
            <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
              <Flame className="h-3.5 w-3.5 text-orange-400" />
              <span>Dano Total</span>
            </div>
            <div className="mt-1 font-mono-num text-lg font-black text-white">
              {user.damage.toLocaleString('pt-BR')}
            </div>
          </div>
        </div>

        {/* All 6 Patentes Progression Ladder */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h4 className="font-display text-xs font-bold tracking-wider text-zinc-300 uppercase flex items-center gap-1.5">
              <Shield className="h-3.5 w-3.5 text-amber-400" />
              SISTEMA DE PATENTES (RP)
            </h4>
            <span className="text-[11px] text-zinc-400 flex items-center gap-1">
              <Crosshair className="h-3 w-3 text-emerald-400" />
              Atualizado após cada partida
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {RANK_TIERS.map((tier, idx) => {
              const isCurrent = tier.id === rank.id;
              const isUnlocked = idx <= rank.tierIndex;
              return (
                <div
                  key={tier.id}
                  className={`relative rounded-xl border p-3 transition-colors ${
                    isCurrent
                      ? `${tier.borderClass} bg-zinc-900 ring-1 ring-amber-400/40`
                      : isUnlocked
                      ? 'border-zinc-700 bg-zinc-900/60'
                      : 'border-zinc-800/80 bg-zinc-950/60 opacity-70'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <RankEmblem tierId={tier.id} size="sm" />
                      <div>
                        <div className={`font-display text-sm font-bold ${tier.textColor}`}>
                          {tier.label}
                        </div>
                        <div className="font-mono-num text-[11px] text-zinc-400">
                          {tier.maxRp !== null ? `${tier.minRp}–${tier.maxRp} RP` : `${tier.minRp}+ RP`}
                        </div>
                      </div>
                    </div>
                    {isCurrent ? (
                      <span className="rounded bg-amber-500/20 border border-amber-400/50 px-1.5 py-0.5 text-[9px] font-bold text-amber-300">
                        ATUAL
                      </span>
                    ) : isUnlocked ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                    ) : (
                      <Lock className="h-3.5 w-3.5 text-zinc-600 shrink-0" />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
