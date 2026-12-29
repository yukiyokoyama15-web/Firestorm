import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Search,
  Send,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { auth } from '../firebase';
import {
  fetchFirebaseFriends,
  removeFirebaseFriend,
  respondFirebaseFriendRequest,
  searchFirebasePlayers,
  sendFirebaseFriendRequest,
  sendFirebaseRoomInvite,
} from '../game/firebaseBackend';
import { onlineClient } from '../game/network';
import { getRankInfo } from '../game/ranks';
import { FriendProfile, OnlineRoomDetail, ServerUser } from '../game/types';
import { RankEmblem } from './RankBadge';

interface FriendsModalProps {
  user: ServerUser;
  activeRoom: OnlineRoomDetail | null;
  onClose: () => void;
  onFriendCountChange?: (incomingCount: number) => void;
}

export const FriendsModal: React.FC<FriendsModalProps> = ({
  user,
  activeRoom,
  onClose,
  onFriendCountChange,
}) => {
  const [tab, setTab] = useState<'friends' | 'search' | 'requests'>('friends');
  const [friends, setFriends] = useState<FriendProfile[]>([]);
  const [incoming, setIncoming] = useState<FriendProfile[]>([]);
  const [sent, setSent] = useState<FriendProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<FriendProfile[]>([]);
  const [searching, setSearching] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [copiedId, setCopiedId] = useState(false);
  const [invitedUids, setInvitedUids] = useState<Record<string, boolean>>({});

  const formatFriendError = (err: unknown, fallback: string): string => {
    const rawMsg = err instanceof Error ? err.message : String(err || '');
    if (rawMsg.startsWith('{') && rawMsg.includes('"error"')) {
      try {
        const parsed = JSON.parse(rawMsg) as { error?: string; authInfo?: { isAnonymous?: boolean } };
        const inner = (parsed.error || '').toLowerCase();
        if (parsed.authInfo?.isAnonymous) {
          return 'Entre com Google ou uma conta para adicionar e gerenciar amigos.';
        }
        if (inner.includes('permission') || inner.includes('missing or insufficient')) {
          return 'Sem permissão no momento. Faça login novamente e tente de novo.';
        }
        if (inner.includes('quota')) {
          return 'Limite diário do banco de dados atingido. Tente novamente amanhã.';
        }
        if (inner.includes('offline') || inner.includes('network')) {
          return 'Sem conexão com a internet. Verifique sua rede e tente de novo.';
        }
        if (parsed.error) return fallback;
      } catch {
        // ignore JSON parse failure
      }
    }
    return rawMsg || fallback;
  };

  const loadFriends = useCallback(async () => {
    setLoading(true);
    try {
      const data = auth.currentUser
        ? await fetchFirebaseFriends()
        : await onlineClient.fetchFriends();
      setFriends(data.friends);
      setIncoming(data.incoming);
      setSent(data.sent);
      onFriendCountChange?.(data.incoming.length);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: formatFriendError(err, 'Erro ao carregar lista de amigos.'),
      });
    } finally {
      setLoading(false);
    }
  }, [onFriendCountChange]);

  useEffect(() => {
    loadFriends();
  }, [loadFriends]);

  const handleCopyMyId = () => {
    const idStr = user.numericId || '';
    if (!idStr) return;
    navigator.clipboard?.writeText(idStr).catch(() => {});
    setCopiedId(true);
    window.setTimeout(() => setCopiedId(false), 1600);
  };

  const runSearch = useCallback(
    async (q: string, showEmptyMsg = false) => {
      setSearching(true);
      setFeedback(null);
      try {
        const list = auth.currentUser
          ? await searchFirebasePlayers(q)
          : await onlineClient.searchPlayers(q);
        setSearchResults(list);
        if (list.length === 0) {
          const clean = q.trim();
          const digits = clean.replace(/\D/g, '');
          const myId = (user.numericId || '').replace(/\D/g, '');
          const isSelf =
            clean.length >= 2 &&
            ((digits.length >= 4 && myId && digits === myId) ||
              clean.toLowerCase() === (user.name || '').toLowerCase());
          if (isSelf) {
            setFeedback({
              type: 'err',
              text: 'Esse é o seu próprio ID/nick! Digite o ID ou nick de um amigo.',
            });
          } else if (showEmptyMsg) {
            setFeedback({
              type: 'err',
              text: clean
                ? 'Nenhum jogador encontrado com esse ID ou nick.'
                : 'Nenhum outro jogador cadastrado ainda. Convide amigos para criar conta!',
            });
          }
        }
      } catch (err) {
        setFeedback({
          type: 'err',
          text: formatFriendError(err, 'Erro ao buscar jogadores. Tente novamente.'),
        });
      } finally {
        setSearching(false);
      }
    },
    [user.name, user.numericId]
  );

  useEffect(() => {
    if (tab !== 'search') return;
    const q = searchQuery.trim();
    const timer = window.setTimeout(() => {
      void runSearch(q, false);
    }, q ? 220 : 0);
    return () => window.clearTimeout(timer);
  }, [tab, searchQuery, runSearch]);

  const handleSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    await runSearch(searchQuery.trim(), true);
  };

  const handleSendRequest = async (targetUid: string) => {
    setFeedback(null);
    try {
      if (auth.currentUser) {
        await sendFirebaseFriendRequest(targetUid, user.name);
        setFeedback({ type: 'ok', text: 'Solicitação de amizade enviada!' });
      } else {
        const res = await onlineClient.sendFriendRequest({ targetUid });
        setFeedback({
          type: 'ok',
          text:
            res.status === 'accepted'
              ? `${res.target.name} agora é seu amigo!`
              : `Solicitação enviada para ${res.target.name}.`,
        });
      }
      await loadFriends();
      const refreshed = auth.currentUser
        ? await searchFirebasePlayers(searchQuery.trim())
        : await onlineClient.searchPlayers(searchQuery.trim());
      setSearchResults(refreshed);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: formatFriendError(err, 'Erro ao enviar solicitação.'),
      });
    }
  };

  const handleRespond = async (fromUid: string, accept: boolean) => {
    setFeedback(null);
    try {
      if (auth.currentUser) {
        await respondFirebaseFriendRequest(fromUid, accept);
      } else {
        await onlineClient.respondFriendRequest(fromUid, accept);
      }
      setFeedback({
        type: 'ok',
        text: accept ? 'Amizade aceita!' : 'Solicitação recusada.',
      });
      await loadFriends();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: formatFriendError(err, 'Erro ao responder solicitação.'),
      });
    }
  };

  const handleRemove = async (targetUid: string, name: string) => {
    setFeedback(null);
    try {
      if (auth.currentUser) {
        await removeFirebaseFriend(targetUid);
      } else {
        await onlineClient.removeFriend(targetUid);
      }
      setFeedback({ type: 'ok', text: `${name} removido dos amigos.` });
      await loadFriends();
    } catch {
      setFeedback({ type: 'err', text: 'Não foi possível remover este amigo.' });
    }
  };

  const handleInvite = async (friend: FriendProfile) => {
    if (!activeRoom) {
      setFeedback({ type: 'err', text: 'Entre ou crie uma sala primeiro para convidar amigos.' });
      return;
    }
    setFeedback(null);
    try {
      if (auth.currentUser) {
        await sendFirebaseRoomInvite({
          fromName: user.name,
          toUid: friend.uid,
          roomId: activeRoom.id,
          roomCode: activeRoom.code,
          roomName: activeRoom.name,
          mode: activeRoom.mode,
        });
      } else {
        await onlineClient.inviteFriendToRoom(friend.uid, activeRoom.id);
      }
      setInvitedUids((prev) => ({ ...prev, [friend.uid]: true }));
      setFeedback({
        type: 'ok',
        text: `Convite enviado para ${friend.name} entrar na sala #${activeRoom.code}!`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: formatFriendError(err, 'Erro ao enviar convite.'),
      });
    }
  };

  return (
    <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-4">
      <div className="w-full max-w-lg max-h-[88vh] flex flex-col rounded-2xl border border-zinc-800 bg-zinc-950 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-800 bg-zinc-900/90 px-4 py-3">
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-amber-400" />
            <div>
              <h2 className="font-display text-base font-bold text-white leading-none">
                AMIGOS & SQUAD
              </h2>
              <div className="mt-1 flex items-center gap-1.5 text-[11px] text-zinc-400">
                <span>Seu ID:</span>
                <span className="font-mono-num font-bold text-amber-300">{user.numericId}</span>
                <button
                  type="button"
                  onClick={handleCopyMyId}
                  className="inline-flex items-center gap-1 rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-200 hover:bg-zinc-700 cursor-pointer"
                >
                  {copiedId ? (
                    <>
                      <Check className="h-2.5 w-2.5 text-emerald-400" />
                      Copiado
                    </>
                  ) : (
                    <>
                      <Copy className="h-2.5 w-2.5" />
                      Copiar
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

          <button
            onClick={onClose}
            aria-label="Fechar Amigos"
            className="rounded-lg bg-zinc-800 p-1.5 text-zinc-300 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="grid grid-cols-3 gap-1 border-b border-zinc-800 bg-zinc-900/60 p-1.5">
          <button
            onClick={() => setTab('friends')}
            className={`rounded-lg py-1.5 text-xs font-bold transition-colors cursor-pointer ${
              tab === 'friends' ? 'bg-amber-500 text-zinc-950' : 'text-zinc-300 hover:bg-zinc-800'
            }`}
          >
            Amigos ({friends.length})
          </button>
          <button
            onClick={() => setTab('search')}
            className={`rounded-lg py-1.5 text-xs font-bold transition-colors cursor-pointer ${
              tab === 'search' ? 'bg-amber-500 text-zinc-950' : 'text-zinc-300 hover:bg-zinc-800'
            }`}
          >
            Buscar / ID
          </button>
          <button
            onClick={() => setTab('requests')}
            className={`relative rounded-lg py-1.5 text-xs font-bold transition-colors cursor-pointer ${
              tab === 'requests' ? 'bg-amber-500 text-zinc-950' : 'text-zinc-300 hover:bg-zinc-800'
            }`}
          >
            Pedidos
            {incoming.length > 0 && (
              <span className="ml-1 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-black text-white">
                {incoming.length}
              </span>
            )}
          </button>
        </div>

        {feedback && (
          <div
            className={`mx-4 mt-3 rounded-lg border px-3 py-2 text-xs ${
              feedback.type === 'ok'
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                : 'border-red-500/40 bg-red-500/10 text-red-300'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {tab === 'friends' && (
            <>
              {loading ? (
                <div className="py-8 text-center text-xs text-zinc-400">Carregando amigos...</div>
              ) : friends.length === 0 ? (
                <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5 text-center space-y-2">
                  <UserPlus className="mx-auto h-7 w-7 text-zinc-500" />
                  <p className="text-xs text-zinc-300">
                    Você ainda não adicionou amigos. Busque pelo ID ou pelo nick do jogador!
                  </p>
                  <button
                    onClick={() => setTab('search')}
                    className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-zinc-950 hover:bg-amber-400 cursor-pointer"
                  >
                    Buscar Jogadores
                  </button>
                </div>
              ) : (
                friends.map((f) => {
                  const r = getRankInfo(f.rankPoints);
                  const sentInvite = Boolean(invitedUids[f.uid]);
                  return (
                    <div
                      key={f.uid}
                      className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900/80 p-2.5"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="relative shrink-0">
                          {f.avatarUrl ? (
                            <img
                              src={f.avatarUrl}
                              alt={f.name}
                              referrerPolicy="no-referrer"
                              className="h-9 w-9 rounded-lg object-cover border border-zinc-700"
                            />
                          ) : (
                            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-zinc-800 text-xs font-bold text-amber-400">
                              {f.name.slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          <span
                            className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border border-zinc-950 ${
                              f.online ? 'bg-emerald-400' : 'bg-zinc-500'
                            }`}
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <RankEmblem tierId={r.id} size="xs" />
                            <span className="truncate text-xs font-bold text-white">{f.name}</span>
                          </div>
                          <div className="flex items-center gap-1.5 text-[10px] text-zinc-400">
                            <span className="font-mono-num">ID {f.numericId}</span>
                            <span>·</span>
                            <span
                              className={
                                f.online
                                  ? 'text-emerald-400 font-semibold'
                                  : auth.currentUser
                                  ? 'text-sky-400 font-medium'
                                  : 'text-zinc-500'
                              }
                            >
                              {f.online
                                ? f.roomCode
                                  ? `Sala #${f.roomCode}`
                                  : 'Online'
                                : auth.currentUser
                                ? 'Convite ao vivo'
                                : 'Offline'}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {(f.online || Boolean(auth.currentUser)) && (
                          <button
                            onClick={() => handleInvite(f)}
                            disabled={!activeRoom || sentInvite}
                            className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition-colors cursor-pointer ${
                              sentInvite
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                : activeRoom
                                ? 'bg-amber-500 text-zinc-950 hover:bg-amber-400'
                                : 'bg-zinc-800 text-zinc-500 cursor-not-allowed'
                            }`}
                            title={
                              activeRoom
                                ? 'Convidar para sua sala / Squad'
                                : 'Entre em uma sala antes de convidar'
                            }
                          >
                            <Send className="h-3 w-3" />
                            <span>{sentInvite ? 'Convidado' : 'Convidar'}</span>
                          </button>
                        )}
                        <button
                          onClick={() => handleRemove(f.uid, f.name)}
                          className="rounded-lg border border-zinc-800 bg-zinc-950 p-1.5 text-zinc-400 hover:border-red-500/50 hover:text-red-400 cursor-pointer"
                          title="Remover amigo"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </>
          )}

          {tab === 'search' && (
            <div className="space-y-3">
              <form onSubmit={handleSearch} className="flex gap-2">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Digite o ID ou Nick do jogador..."
                  className="flex-1 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs text-white placeholder-zinc-500 focus:border-amber-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={searching}
                  className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-bold text-zinc-950 hover:bg-amber-400 disabled:opacity-60 cursor-pointer"
                >
                  <Search className="h-3.5 w-3.5" />
                  {searching ? '...' : 'Buscar'}
                </button>
              </form>

              <div className="space-y-2">
                {searching && searchResults.length === 0 ? (
                  <div className="py-6 text-center text-xs text-zinc-400">Buscando jogadores...</div>
                ) : !searching && searchResults.length === 0 ? (
                  <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-4 text-center text-xs text-zinc-400">
                    {searchQuery.trim()
                      ? 'Nenhum jogador encontrado com esse ID ou nick.'
                      : 'Nenhum outro jogador encontrado ainda.'}
                  </div>
                ) : null}

                {searchResults.map((p) => {
                  const r = getRankInfo(p.rankPoints);
                  const isFriend = Boolean(p.isFriend || friends.some((f) => f.uid === p.uid));
                  const requestSent = Boolean(p.requestSent || sent.some((s) => s.uid === p.uid));
                  const requestIncoming = Boolean(
                    p.requestIncoming || incoming.some((inc) => inc.uid === p.uid)
                  );
                  return (
                    <div
                      key={p.uid}
                      className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900/80 p-2.5"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <RankEmblem tierId={r.id} size="sm" />
                        <div className="min-w-0">
                          <div className="truncate text-xs font-bold text-white">{p.name}</div>
                          <div className="text-[10px] text-zinc-400 font-mono-num">
                            ID {p.numericId} · {r.label} ({p.rankPoints} RP)
                          </div>
                        </div>
                      </div>

                      {isFriend ? (
                        <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-300">
                          <UserCheck className="h-3 w-3" />
                          Amigo
                        </span>
                      ) : requestSent ? (
                        <span className="rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-[11px] font-semibold text-zinc-300">
                          Enviado
                        </span>
                      ) : requestIncoming ? (
                        <button
                          onClick={() => handleRespond(p.uid, true)}
                          className="rounded-lg bg-emerald-500 px-2.5 py-1 text-[11px] font-bold text-zinc-950 hover:bg-emerald-400 cursor-pointer"
                        >
                          Aceitar
                        </button>
                      ) : (
                        <button
                          onClick={() => handleSendRequest(p.uid)}
                          className="flex items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1.5 text-[11px] font-bold text-zinc-950 hover:bg-amber-400 cursor-pointer"
                        >
                          <UserPlus className="h-3 w-3" />
                          Adicionar
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'requests' && (
            <div className="space-y-3">
              <div>
                <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                  Pedidos Recebidos ({incoming.length})
                </div>
                {incoming.length === 0 ? (
                  <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-4 text-center text-xs text-zinc-500">
                    Nenhuma solicitação pendente no momento.
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {incoming.map((req) => {
                      const r = getRankInfo(req.rankPoints);
                      return (
                        <div
                          key={req.uid}
                          className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900/80 p-2.5"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <RankEmblem tierId={r.id} size="sm" />
                            <div className="min-w-0">
                              <div className="truncate text-xs font-bold text-white">{req.name}</div>
                              <div className="font-mono-num text-[10px] text-zinc-400">
                                ID {req.numericId} · {r.label}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              onClick={() => handleRespond(req.uid, true)}
                              className="rounded-lg bg-emerald-500 px-2.5 py-1 text-[11px] font-bold text-zinc-950 hover:bg-emerald-400 cursor-pointer"
                            >
                              Aceitar
                            </button>
                            <button
                              onClick={() => handleRespond(req.uid, false)}
                              className="rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-[11px] font-semibold text-zinc-300 hover:text-white cursor-pointer"
                            >
                              Recusar
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {sent.length > 0 && (
                <div>
                  <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    Enviados ({sent.length})
                  </div>
                  <div className="space-y-1.5">
                    {sent.map((s) => (
                      <div
                        key={s.uid}
                        className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-900/50 px-3 py-2 text-xs"
                      >
                        <span className="font-semibold text-zinc-200">{s.name}</span>
                        <span className="font-mono-num text-[10px] text-zinc-400">
                          ID {s.numericId} · Aguardando
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
