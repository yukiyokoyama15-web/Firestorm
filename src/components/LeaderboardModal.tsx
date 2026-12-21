import React, { useEffect, useState } from 'react';
import { Trophy, X } from 'lucide-react';
import { auth } from '../firebase';
import { fetchFirebaseLeaderboard } from '../game/firebaseBackend';
import { onlineClient } from '../game/network';
import { getRankInfo } from '../game/ranks';
import { LeaderboardEntry } from '../game/types';
import { RankEmblem } from './RankBadge';

interface LeaderboardModalProps {
  myUid?: string;
  onClose: () => void;
}

export function getRankLabel(rp: number): { label: string; color: string } {
  const info = getRankInfo(rp);
  return { label: info.label, color: info.textColor };
}

export const LeaderboardModal: React.FC<LeaderboardModalProps> = ({ myUid, onClose }) => {
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const loader = auth.currentUser
      ? fetchFirebaseLeaderboard().catch(() => onlineClient.fetchLeaderboard())
      : onlineClient.fetchLeaderboard();
    loader
      .then((list) => {
        if (active) setEntries(list);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div className="w-full max-w-2xl rounded-2xl border border-zinc-800 bg-zinc-950 p-6 space-y-4 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Trophy className="h-5 w-5 text-amber-400" />
            <h2 className="font-display text-lg font-bold text-white tracking-wide">
              RANKING GLOBAL DO SERVIDOR
            </h2>
          </div>
          <button
            onClick={onClose}
            className="text-zinc-400 hover:text-white cursor-pointer"
            aria-label="Fechar Ranking"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto rounded-xl border border-zinc-800 bg-zinc-900/60">
          {loading ? (
            <div className="p-8 text-center text-sm text-zinc-400">Carregando classificação...</div>
          ) : entries.length === 0 ? (
            <div className="p-8 text-center text-sm text-zinc-400">
              Nenhum jogador ranqueado ainda. Jogue uma partida para pontuar!
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-800 bg-zinc-900 text-zinc-400">
                <tr>
                  <th className="px-3.5 py-2.5">#</th>
                  <th className="px-3.5 py-2.5">Jogador</th>
                  <th className="px-3.5 py-2.5">Patente</th>
                  <th className="px-3.5 py-2.5 text-right">Booyahs</th>
                  <th className="px-3.5 py-2.5 text-right">Abates</th>
                  <th className="px-3.5 py-2.5 text-right">Pontos RP</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/80">
                {entries.map((entry, idx) => {
                  const rank = getRankInfo(entry.rankPoints);
                  const isMe = myUid === entry.uid;
                  return (
                    <tr key={entry.uid} className={isMe ? 'bg-amber-500/10' : 'hover:bg-zinc-900/80'}>
                      <td className="px-3.5 py-2.5 font-mono-num font-bold text-zinc-300">
                        {idx + 1}
                      </td>
                      <td className="px-3.5 py-2.5">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-white">{entry.name}</span>
                          <span className="text-[10px] text-zinc-400">
                            {entry.provider === 'google'
                              ? 'Google'
                              : entry.provider === 'account'
                              ? 'Protegida'
                              : 'Convidado'}
                          </span>
                        </div>
                      </td>
                      <td className={`px-3.5 py-2.5 font-semibold ${rank.textColor}`}>
                        <span className="inline-flex items-center gap-1.5">
                          <RankEmblem tierId={rank.id} size="xs" />
                          {rank.label}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono-num text-amber-400 font-bold">
                        {entry.booyahs}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono-num text-zinc-200">
                        {entry.kills}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono-num font-bold text-white">
                        {entry.rankPoints}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};
