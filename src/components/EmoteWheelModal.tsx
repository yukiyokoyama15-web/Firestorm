import React, { useEffect, useMemo } from 'react';
import { Lock, Smile, ShoppingBag, X } from 'lucide-react';
import { EMOTES } from '../game/constants';
import { EmoteId, EmoteSpec } from '../game/types';
import { isEmoteUnlocked, loadClaimedItems } from './Shop3DScreen';

interface EmoteWheelModalProps {
  onSelectEmote: (emote: EmoteSpec) => void;
  onOpenShopForEmote?: (emoteId: EmoteId) => void;
  onClose: () => void;
}

export const EmoteWheelModal: React.FC<EmoteWheelModalProps> = ({
  onSelectEmote,
  onOpenShopForEmote,
  onClose,
}) => {
  const claimedMap = useMemo(() => loadClaimedItems(), []);
  const freeEmotes = useMemo(
    () => EMOTES.filter((e) => !e.isExclusive && (e.priceCoins ?? 0) === 0),
    []
  );
  const vipEmotes = useMemo(
    () => EMOTES.filter((e) => Boolean(e.isExclusive) || (e.priceCoins ?? 0) > 0),
    []
  );
  const unlockedVipCount = useMemo(
    () => vipEmotes.filter((e) => isEmoteUnlocked(e, claimedMap)).length,
    [vipEmotes, claimedMap]
  );

  const handlePick = (emote: EmoteSpec) => {
    if (!isEmoteUnlocked(emote, claimedMap)) {
      if (onOpenShopForEmote) {
        onOpenShopForEmote(emote.id);
      }
      return;
    }
    onSelectEmote(emote);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      if (e.code === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }

      const numMatch = /^Digit([1-9])$/.exec(e.code) || /^Numpad([1-9])$/.exec(e.code);
      if (numMatch) {
        const idx = parseInt(numMatch[1], 10) - 1;
        const item = freeEmotes[idx];
        if (item) {
          e.preventDefault();
          handlePick(item);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [freeEmotes, claimedMap, onSelectEmote, onOpenShopForEmote, onClose]);

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4 select-none"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-amber-500/50 bg-zinc-950/95 p-5 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/20 text-amber-400">
              <Smile className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-display text-base font-black tracking-wide text-white">
                RODA DE EMOTES [TECLA T]
              </h3>
              <p className="text-xs text-emerald-400 font-semibold">
                Teclas 1 a 9 para emotes grátis • VIPs comprados na Loja 3D
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Fechar Emotes"
            className="rounded-xl bg-zinc-900 p-2 text-zinc-400 hover:text-white cursor-pointer transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="max-h-[62vh] overflow-y-auto pr-1 space-y-4">
          {/* Free Emotes (Hotkeys 1–9) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                Emotes Grátis ({freeEmotes.length})
              </span>
              <span className="text-[10px] text-zinc-500">Teclas 1–9</span>
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              {freeEmotes.map((emote, idx) => (
                <button
                  key={emote.id}
                  onClick={() => handlePick(emote)}
                  className="group relative flex flex-col items-center justify-center gap-1 rounded-xl border border-zinc-800 bg-zinc-900/90 p-3 text-center hover:border-amber-500 hover:bg-amber-500/15 active:scale-95 transition-all cursor-pointer"
                >
                  {idx < 9 && (
                    <span className="absolute right-2 top-1.5 font-mono-num text-[10px] font-bold text-amber-400/90 bg-amber-500/10 px-1.5 py-0.5 rounded">
                      {idx + 1}
                    </span>
                  )}
                  <span className="text-3xl leading-none transition-transform duration-150 group-hover:scale-125 my-1">
                    {emote.icon}
                  </span>
                  <span className="font-display text-xs font-bold text-white leading-tight line-clamp-1">
                    {emote.name}
                  </span>
                  <span className="text-[10px] text-zinc-400 group-hover:text-amber-200 line-clamp-1">
                    {emote.description}
                  </span>
                  <span className="mt-0.5 rounded bg-zinc-800 px-1.5 py-0.5 text-[9px] font-mono-num text-zinc-400">
                    {emote.duration.toFixed(1)}s
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Exclusive VIP Emotes (Locked until bought with gold coins in Shop 3D) */}
          {vipEmotes.length > 0 && (
            <div className="space-y-2 border-t border-zinc-800/80 pt-3">
              <div className="flex items-center justify-between px-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
                  VIP Exclusivos ({unlockedVipCount}/{vipEmotes.length})
                </span>
                <span className="text-[10px] text-amber-300/80">
                  Desbloqueie com Ouros
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                {vipEmotes.map((emote) => {
                  const unlocked = isEmoteUnlocked(emote, claimedMap);
                  return (
                    <button
                      key={emote.id}
                      onClick={() => handlePick(emote)}
                      className={`group relative flex flex-col items-center justify-center gap-1 rounded-xl border p-3 text-center transition-all cursor-pointer active:scale-95 ${
                        unlocked
                          ? 'border-amber-400/70 bg-amber-500/10 hover:bg-amber-500/20'
                          : 'border-zinc-800/90 bg-zinc-900/55 opacity-85 hover:border-amber-500/60 hover:opacity-100'
                      }`}
                    >
                      <span
                        className={`absolute left-2 top-1.5 font-mono-num text-[9px] font-bold px-1.5 py-0.5 rounded border ${
                          unlocked
                            ? 'text-amber-200 bg-amber-500/25 border-amber-400/50'
                            : 'text-zinc-300 bg-zinc-800 border-zinc-700 flex items-center gap-1'
                        }`}
                      >
                        {unlocked ? (
                          'VIP'
                        ) : (
                          <>
                            <Lock className="h-2.5 w-2.5 text-amber-400" />
                            <span>LOJA</span>
                          </>
                        )}
                      </span>

                      <span
                        className={`text-3xl leading-none my-1 transition-transform duration-150 ${
                          unlocked ? 'group-hover:scale-125' : 'grayscale-[0.45] group-hover:grayscale-0'
                        }`}
                      >
                        {emote.icon}
                      </span>
                      <span className="font-display text-xs font-bold text-white leading-tight line-clamp-1">
                        {emote.name}
                      </span>

                      {unlocked ? (
                        <span className="mt-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                          Liberado • {emote.duration.toFixed(1)}s
                        </span>
                      ) : (
                        <span className="mt-0.5 flex items-center gap-1 rounded bg-amber-500/20 border border-amber-500/40 px-2 py-0.5 text-[10px] font-bold font-mono-num text-amber-300">
                          <ShoppingBag className="h-2.5 w-2.5" />
                          {emote.priceCoins ?? 0} ouros
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-zinc-800 pt-3 text-xs text-zinc-400">
          <span>
            {freeEmotes.length + unlockedVipCount} liberados • {vipEmotes.length - unlockedVipCount} na Loja 3D
          </span>
          <span>
            Pressione <kbd className="rounded bg-zinc-800 px-1.5 py-0.5 text-amber-300 font-mono-num">T</kbd> para fechar
          </span>
        </div>
      </div>
    </div>
  );
};
