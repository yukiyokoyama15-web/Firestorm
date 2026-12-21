import React from 'react';
import { Award, CheckCircle2, Coins, Gift, Sparkles, Target, X } from 'lucide-react';
import { getLevelFromXp } from '../game/missions';
import { DailyMissionsState } from '../game/types';

interface DailyMissionsModalProps {
  state: DailyMissionsState;
  onClaim: (missionId: string) => void;
  onClose: () => void;
}

export const DailyMissionsModal: React.FC<DailyMissionsModalProps> = ({
  state,
  onClaim,
  onClose,
}) => {
  const levelInfo = getLevelFromXp(state.xp);
  const claimableCount = state.missions.filter(
    (m) => !m.claimed && m.progress >= m.target
  ).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-4">
      <div className="w-full max-w-xl rounded-2xl border border-zinc-800 bg-zinc-950 shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-800 bg-zinc-900 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-400">
              <Target className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-base sm:text-lg font-black text-white tracking-wide">
                MISSÕES DIÁRIAS
              </h2>
              <p className="text-[11px] text-zinc-400">
                Complete objetivos simples no lobby e em combate para ganhar Moedas e XP
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            aria-label="Fechar Missões"
            className="rounded-lg bg-zinc-800 p-2 text-zinc-300 hover:bg-zinc-700 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Player Coins & Level Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 border-b border-zinc-800 bg-zinc-900/50 px-5 py-3">
          <div className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5">
            <div className="flex items-center gap-2">
              <Coins className="h-5 w-5 text-yellow-400" />
              <span className="text-xs font-semibold text-zinc-300">Suas Moedas</span>
            </div>
            <span className="font-mono-num text-base font-black text-yellow-400">
              {state.coins.toLocaleString('pt-BR')}
            </span>
          </div>

          <div className="rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2">
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="flex items-center gap-1.5 font-bold text-sky-400">
                <Award className="h-4 w-4" />
                Nível {levelInfo.level}
              </span>
              <span className="font-mono-num text-[11px] text-zinc-400">
                {levelInfo.currentLevelXp}/{levelInfo.nextLevelXp} XP
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-sky-500 to-cyan-300 transition-all duration-300"
                style={{ width: `${Math.max(4, levelInfo.pct)}%` }}
              />
            </div>
          </div>
        </div>

        {/* Missions List */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-2.5">
          {claimableCount > 0 && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-300">
              <Gift className="h-4 w-4 shrink-0" />
              Você tem {claimableCount} {claimableCount === 1 ? 'recompensa pronta' : 'recompensas prontas'} para resgatar!
            </div>
          )}

          {state.missions.map((m) => {
            const pct = Math.min(100, Math.round((m.progress / m.target) * 100));
            const ready = !m.claimed && m.progress >= m.target;
            return (
              <div
                key={m.id}
                className={`rounded-xl border p-3.5 transition-colors ${
                  m.claimed
                    ? 'border-zinc-800/70 bg-zinc-900/40 opacity-75'
                    : ready
                    ? 'border-amber-500/60 bg-amber-500/10'
                    : 'border-zinc-800 bg-zinc-900/80'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <h3 className="font-display text-sm font-bold text-white truncate">
                        {m.title}
                      </h3>
                      {m.claimed && (
                        <span className="inline-flex items-center gap-1 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                          <CheckCircle2 className="h-3 w-3" />
                          Concluída
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-zinc-400 mt-0.5">{m.description}</p>

                    <div className="mt-2.5 flex items-center gap-2">
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-950 border border-zinc-800">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            m.claimed || ready
                              ? 'bg-gradient-to-r from-emerald-500 to-lime-400'
                              : 'bg-gradient-to-r from-amber-500 to-orange-400'
                          }`}
                          style={{ width: `${Math.max(2, pct)}%` }}
                        />
                      </div>
                      <span className="font-mono-num text-[11px] font-bold text-zinc-300 shrink-0">
                        {Math.min(m.progress, m.target)}/{m.target}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    <div className="flex items-center gap-2 text-[11px] font-mono-num font-bold">
                      <span className="flex items-center gap-1 text-yellow-400">
                        <Coins className="h-3 w-3" />+{m.rewardCoins}
                      </span>
                      <span className="flex items-center gap-1 text-sky-400">
                        <Sparkles className="h-3 w-3" />+{m.rewardXp} XP
                      </span>
                    </div>

                    <button
                      onClick={() => onClaim(m.id)}
                      disabled={!ready}
                      className={`rounded-lg px-3.5 py-1.5 font-display text-xs font-black tracking-wide transition-transform ${
                        m.claimed
                          ? 'bg-zinc-800 text-zinc-500 cursor-default'
                          : ready
                          ? 'bg-gradient-to-r from-amber-400 to-orange-500 text-zinc-950 shadow-lg hover:brightness-110 active:scale-95 cursor-pointer'
                          : 'border border-zinc-700 bg-zinc-950 text-zinc-500 cursor-not-allowed'
                      }`}
                    >
                      {m.claimed ? 'RESGATADA' : ready ? 'RESGATAR' : 'EM ANDAMENTO'}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
