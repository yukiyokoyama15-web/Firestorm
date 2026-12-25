import React, { useEffect, useState } from 'react';
import { CheckCircle2, Globe, Loader2, Radio, Users, X } from 'lucide-react';
import { BotDifficulty, MapId, MatchMode, OnlineRoomSummary, TeamSize } from '../game/types';

interface MatchmakingOverlayProps {
  mode: MatchMode;
  teamSize?: TeamSize;
  difficulty: BotDifficulty;
  mapId?: MapId;
  stage: 'scanning' | 'joining' | 'launching';
  statusText: string;
  roomsFound: number;
  matchedRoom: OnlineRoomSummary | null;
  onCancel: () => void;
}

const MODE_DESC: Record<MatchMode, string> = {
  classic: 'Clássico (60 Bots)',
  blitz: 'Blitz (30 Bots)',
  gladiadores: 'Gladiadores (MD5)',
  treinamento: 'Modo Treinamento',
};

const TEAM_DESC: Record<TeamSize, string> = {
  solo: 'Solo',
  duo: 'Duo',
  squad: 'Squad',
};

export const MatchmakingOverlay: React.FC<MatchmakingOverlayProps> = ({
  mode,
  teamSize = 'solo',
  difficulty,
  mapId = 'bermuda2',
  stage,
  statusText,
  roomsFound,
  matchedRoom,
  onCancel,
}) => {
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => {
      setElapsedSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const stepIndex = stage === 'scanning' ? 0 : stage === 'joining' ? 1 : 2;
  const progressPct = stage === 'scanning' ? 34 : stage === 'joining' ? 72 : 95;

  const mins = Math.floor(elapsedSec / 60);
  const secs = elapsedSec % 60;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/86 p-4">
      <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-950 p-6 sm:p-7 space-y-5 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-amber-500/40 bg-amber-500/15 text-amber-400">
              <Loader2 className="h-6 w-6 animate-spin" />
            </div>
            <div>
              <h2 className="font-display text-xl font-bold tracking-wider text-white leading-none">
                PROCURANDO PARTIDA
              </h2>
              <p className="text-xs text-zinc-400 mt-1 capitalize">
                {mode === 'gladiadores'
                  ? 'Arena Gladiadores'
                  : mode === 'treinamento'
                  ? 'Ilha de Treinamento'
                  : mapId === 'laguna'
                  ? 'Lagoa Paraíso (Pranchas)'
                  : mapId === 'metropole'
                  ? 'Metrópole C4 (Destrutível)'
                  : mapId === 'ruina'
                  ? 'Distrito Demolição (C4)'
                  : mapId === 'sandbox'
                  ? 'Modo Sandbox (Infinito)'
                  : mapId === 'bermuda'
                  ? 'Ilha Bermudas 100x'
                  : 'Bermuda #2 (3D Clássico)'}{' '}
                · {MODE_DESC[mode]} · {mode === 'treinamento' ? 'Livre' : TEAM_DESC[teamSize]} · {difficulty}
              </p>
            </div>
          </div>

          <div className="rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1 font-mono-num text-xs font-bold text-amber-400">
            {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}
          </div>
        </div>

        {/* Progress Bar */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-amber-300">{statusText}</span>
            <span className="font-mono-num text-zinc-400">{progressPct}%</span>
          </div>
          <div className="h-2 w-full rounded bg-zinc-800 overflow-hidden">
            <div
              className="h-full bg-amber-500 transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {/* Live Matchmaking Steps */}
        <div className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-900/70 p-3.5 text-xs">
          {[
            `Consultando servidor online (${roomsFound} salas ativas)`,
            'Selecionando e conectando à sala disponível',
            'Sincronizando jogadores e rota do avião',
          ].map((label, idx) => {
            const done = idx < stepIndex;
            const active = idx === stepIndex;
            return (
              <div key={label} className="flex items-center gap-2.5">
                {done ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                ) : active ? (
                  <Radio className="h-4 w-4 text-amber-400 shrink-0" />
                ) : (
                  <Globe className="h-4 w-4 text-zinc-600 shrink-0" />
                )}
                <span
                  className={
                    done
                      ? 'text-emerald-300 font-medium'
                      : active
                      ? 'text-white font-semibold'
                      : 'text-zinc-500'
                  }
                >
                  {label}
                </span>
              </div>
            );
          })}
        </div>

        {/* Matched Room Preview */}
        {matchedRoom && (
          <div className="flex items-center justify-between rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs">
            <div>
              <div className="font-display font-bold text-white">{matchedRoom.name}</div>
              <div className="text-[11px] text-amber-300">Código #{matchedRoom.code}</div>
            </div>
            <div className="flex items-center gap-1.5 font-mono-num text-white font-bold">
              <Users className="h-3.5 w-3.5 text-amber-400" />
              <span>
                {matchedRoom.playerCount}/{matchedRoom.maxPlayers}
              </span>
            </div>
          </div>
        )}

        <button
          onClick={onCancel}
          className="w-full flex items-center justify-center gap-2 rounded-xl border border-zinc-700 bg-zinc-900 py-2.5 font-display text-sm font-bold text-zinc-200 hover:bg-zinc-800 cursor-pointer"
        >
          <X className="h-4 w-4" />
          CANCELAR BUSCA
        </button>
      </div>
    </div>
  );
};
