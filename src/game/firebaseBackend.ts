import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  consumeFirebaseRedirectResult,
  createAccountWithEmailPasswordFirebase,
  db,
  FirebaseUser,
  handleFirestoreError,
  OperationType,
  signInAnonymouslyFirebase,
  signInWithEmailPasswordFirebase,
  signInWithGoogleFirebase,
  signOutFirebase,
} from '../firebase';
import {
  BotDifficulty,
  CharacterId,
  FriendProfile,
  LeaderboardEntry,
  MapId,
  MatchMode,
  OnlineRoomDetail,
  OnlineRoomSummary,
  RoomChatMessage,
  RoomInvite,
  ServerUser,
  TeamSize,
  WeaponId,
  WeaponSkinId,
} from './types';

// Verbatim constraints synchronized with firebase-blueprint.json
const ID_RE = /^[a-zA-Z0-9_-]+$/;
const NAME_MAX = 24;
const ROOM_NAME_MAX = 40;
const MSG_MAX = 240;
const SIGNAL_MAX = 16384;

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned && ID_RE.test(cleaned) ? cleaned : 'id_' + Date.now();
}

function sanitizeNick(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9 _-]/g, '').trim().slice(0, NAME_MAX);
  return cleaned.length >= 2 ? cleaned : 'Jogador';
}

function deriveNumericId(uid: string): string {
  let h = 2166136261;
  for (let i = 0; i < uid.length; i++) {
    h ^= uid.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const num = (Math.abs(h) % 90000000) + 10000000;
  return String(num);
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function friendshipDocId(uidA: string, uidB: string): string {
  const sorted = [sanitizeId(uidA), sanitizeId(uidB)].sort();
  return `${sorted[0]}_${sorted[1]}`.slice(0, 128);
}

export function calcRpDelta(
  kills: number,
  booyah: boolean,
  placement: number,
  totalCombatants = 61,
  matchMode: 'classic' | 'blitz' | 'gladiadores' | 'treinamento' = 'classic',
  abandoned = false
): number {
  if (matchMode === 'treinamento') return 0;
  if (matchMode === 'gladiadores') {
    if (abandoned && !booyah) return Math.max(-40, -28 + kills * 2);
    const delta = booyah ? 24 + kills * 4 : -18 + kills * 3;
    return Math.max(-45, Math.min(80, Math.round(delta)));
  }

  let delta = kills * 6;
  const pctRank = totalCombatants > 1 ? placement / totalCombatants : 1;
  if (booyah || placement === 1) {
    delta += 42;
  } else if (placement <= 5 || pctRank <= 0.1) {
    delta += 22;
  } else if (placement <= 12 || pctRank <= 0.25) {
    delta += 10;
  } else if (placement <= Math.ceil(totalCombatants * 0.5)) {
    delta -= 6;
  } else {
    delta -= 24;
  }

  if (abandoned && !booyah) {
    delta = Math.min(delta - 12, -16);
  }
  return Math.max(-100, Math.min(120, Math.round(delta)));
}

function mapProfileDocToServerUser(uid: string, d: Record<string, unknown>): ServerUser {
  return {
    uid,
    numericId: String(d.numericId || deriveNumericId(uid)),
    provider: (d.provider as ServerUser['provider']) || 'google',
    name: String(d.name || 'Jogador'),
    avatarUrl: String(d.avatarUrl || ''),
    kills: Number(d.kills) || 0,
    booyahs: Number(d.booyahs) || 0,
    matches: Number(d.matches) || 0,
    damage: Number(d.damage) || 0,
    rankPoints: Number(d.rankPoints) || 1000,
    createdAt:
      d.createdAt && typeof (d.createdAt as { toMillis?: () => number }).toMillis === 'function'
        ? (d.createdAt as { toMillis: () => number }).toMillis()
        : Date.now(),
  };
}

function nicknameToSyntheticEmail(rawNick: string): string {
  const normalized = rawNick.trim().toLowerCase().replace(/\s+/g, ' ');
  const hex = Array.from(normalized)
    .map((ch) => ch.charCodeAt(0).toString(16).padStart(2, '0'))
    .join('');
  return `u_${hex}@account.firestormroyale.com`;
}

function decodeSyntheticEmailNickname(email?: string | null): string | null {
  if (!email) return null;
  const match = email.trim().match(/^u_([0-9a-f]+)@account\.firestormroyale\.com$/i);
  if (!match) return null;
  const hex = match[1];
  if (hex.length < 4 || hex.length % 2 !== 0) return null;
  let decoded = '';
  for (let i = 0; i < hex.length; i += 2) {
    const code = parseInt(hex.slice(i, i + 2), 16);
    if (!Number.isFinite(code) || code < 32 || code > 126) return null;
    decoded += String.fromCharCode(code);
  }
  const cleaned = decoded.replace(/[^a-zA-Z0-9 _-]/g, '').trim().slice(0, NAME_MAX);
  return cleaned.length >= 2 ? cleaned : null;
}

function isSyntheticHexNick(raw: string): boolean {
  return /^u_[0-9a-f]{4,}$/i.test(raw.trim());
}

export function validateFirebaseNicknameLocal(raw: string): {
  valid: boolean;
  normalized: string;
  reason?: string;
  suggestions: string[];
} {
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  if (trimmed.length < 3) {
    return {
      valid: false,
      normalized: trimmed,
      reason: 'Use pelo menos 3 caracteres.',
      suggestions: [],
    };
  }
  if (trimmed.length > 18) {
    return {
      valid: false,
      normalized: trimmed.slice(0, 18),
      reason: 'Máximo de 18 caracteres.',
      suggestions: [trimmed.slice(0, 18)],
    };
  }
  if (!/^[a-zA-Z0-9 _-]+$/.test(trimmed)) {
    const cleaned = trimmed.replace(/[^a-zA-Z0-9 _-]/g, '').trim();
    return {
      valid: false,
      normalized: trimmed,
      reason: 'Use apenas letras, números, espaço, _ ou -.',
      suggestions: cleaned.length >= 3 ? [cleaned] : ['LoboBR_99'],
    };
  }
  return {
    valid: true,
    normalized: trimmed,
    suggestions: [],
  };
}

const inFlightProfileEnsures = new Map<string, Promise<ServerUser>>();
let pendingGuestNick: string | null = null;

export async function ensureFirebaseProfile(
  fbUser: FirebaseUser,
  options?: { preferredNick?: string; provider?: ServerUser['provider'] }
): Promise<ServerUser> {
  const uid = sanitizeId(fbUser.uid);
  const existingInFlight = inFlightProfileEnsures.get(uid);
  if (existingInFlight) {
    return existingInFlight;
  }

  const run = async (): Promise<ServerUser> => {
    const profilePath = `profiles/${uid}`;
    const privatePath = `usersPrivate/${uid}`;
    const fallbackNick = sanitizeNick(
      options?.preferredNick ||
        (fbUser.isAnonymous ? pendingGuestNick : null) ||
        fbUser.displayName ||
        decodeSyntheticEmailNickname(fbUser.email) ||
        (fbUser.email && !fbUser.email.toLowerCase().endsWith('@account.firestormroyale.com')
          ? fbUser.email.split('@')[0]
          : '') ||
        (fbUser.isAnonymous ? `Convidado_${deriveNumericId(uid).slice(-4)}` : 'Jogador')
    );

    try {
      const snap = await getDoc(doc(db, 'profiles', uid));
      if (snap.exists()) {
        const data = snap.data() as Record<string, unknown>;
        const existingName = String(data.name || '');
        if (isSyntheticHexNick(existingName) && fallbackNick !== 'Jogador' && !isSyntheticHexNick(fallbackNick)) {
          try {
            await updateDoc(doc(db, 'profiles', uid), {
              name: fallbackNick,
              nameLower: fallbackNick.toLowerCase(),
              updatedAt: serverTimestamp(),
            });
            return mapProfileDocToServerUser(uid, { ...data, name: fallbackNick });
          } catch {
            return mapProfileDocToServerUser(uid, { ...data, name: fallbackNick });
          }
        }
        return mapProfileDocToServerUser(uid, data);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, profilePath);
    }

    const nick = fallbackNick;
    const inferredProvider: ServerUser['provider'] =
      options?.provider ||
      (fbUser.isAnonymous
        ? 'guest'
        : fbUser.providerData?.some((p) => p.providerId === 'google.com')
        ? 'google'
        : 'account');
    const avatarUrl = (fbUser.photoURL || '').slice(0, 512);
    const numericId = deriveNumericId(uid);
    const email = (fbUser.email || '').slice(0, 254);

    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'profiles', uid), {
        uid,
        numericId,
        name: nick,
        nameLower: nick.toLowerCase(),
        avatarUrl,
        provider: inferredProvider,
        kills: 0,
        booyahs: 0,
        matches: 0,
        damage: 0,
        rankPoints: 1000,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (!fbUser.isAnonymous) {
        batch.set(doc(db, 'usersPrivate', uid), {
          uid,
          email,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      if (fbUser.isAnonymous) pendingGuestNick = null;
      return {
        uid,
        numericId,
        provider: inferredProvider,
        name: nick,
        avatarUrl,
        kills: 0,
        booyahs: 0,
        matches: 0,
        damage: 0,
        rankPoints: 1000,
        createdAt: Date.now(),
      };
    } catch (err) {
      // If another session or listener created the profile concurrently, read it instead of failing.
      try {
        const retrySnap = await getDoc(doc(db, 'profiles', uid));
        if (retrySnap.exists()) {
          if (fbUser.isAnonymous) pendingGuestNick = null;
          return mapProfileDocToServerUser(uid, retrySnap.data() as Record<string, unknown>);
        }
      } catch {
        // fall through to structured error
      }
      handleFirestoreError(err, OperationType.WRITE, fbUser.isAnonymous ? profilePath : `${profilePath}+${privatePath}`);
    }
  };

  const promise = run().finally(() => {
    inFlightProfileEnsures.delete(uid);
  });
  inFlightProfileEnsures.set(uid, promise);
  return promise;
}

export async function loginWithFirebaseGoogle(): Promise<ServerUser> {
  const fbUser = await signInWithGoogleFirebase();
  return ensureFirebaseProfile(fbUser, { provider: 'google' });
}

export async function handleFirebaseRedirectLogin(): Promise<ServerUser | null> {
  const fbUser = await consumeFirebaseRedirectResult();
  if (!fbUser) return null;
  return ensureFirebaseProfile(fbUser, { provider: 'google' });
}

export async function registerWithFirebaseAccount(
  nickname: string,
  password: string
): Promise<ServerUser> {
  const check = validateFirebaseNicknameLocal(nickname);
  if (!check.valid) {
    throw new Error(check.reason || 'Nick inválido.');
  }
  const email = nicknameToSyntheticEmail(check.normalized);
  const fbUser = await createAccountWithEmailPasswordFirebase(email, password, check.normalized);
  return ensureFirebaseProfile(fbUser, { preferredNick: check.normalized, provider: 'account' });
}

export async function loginWithFirebaseAccount(
  nickname: string,
  password: string
): Promise<ServerUser> {
  const check = validateFirebaseNicknameLocal(nickname);
  if (!check.valid) {
    throw new Error(check.reason || 'Digite seu nick corretamente.');
  }
  const email = nicknameToSyntheticEmail(check.normalized);
  const fbUser = await signInWithEmailPasswordFirebase(email, password);
  return ensureFirebaseProfile(fbUser, { preferredNick: check.normalized, provider: 'account' });
}

export async function loginAsFirebaseGuest(preferredNick?: string): Promise<ServerUser> {
  if (preferredNick) {
    pendingGuestNick = sanitizeNick(preferredNick);
  }
  const fbUser = auth.currentUser?.isAnonymous
    ? auth.currentUser
    : await signInAnonymouslyFirebase();
  const guestTag = deriveNumericId(fbUser.uid).slice(-4);
  const nick = sanitizeNick(preferredNick || pendingGuestNick || `Convidado_${guestTag}`);
  return ensureFirebaseProfile(fbUser, { preferredNick: nick, provider: 'guest' });
}

export async function logoutFromFirebase(): Promise<void> {
  await signOutFirebase();
}

export async function updateFirebaseNickname(newName: string): Promise<ServerUser> {
  const fbUser = auth.currentUser;
  if (!fbUser) throw new Error('Faça login no Firebase primeiro.');
  const uid = sanitizeId(fbUser.uid);
  const name = sanitizeNick(newName);
  const ref = doc(db, 'profiles', uid);
  try {
    await updateDoc(ref, {
      name,
      nameLower: name.toLowerCase(),
      updatedAt: serverTimestamp(),
    });
    const snap = await getDoc(ref);
    return mapProfileDocToServerUser(uid, (snap.data() || {}) as Record<string, unknown>);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `profiles/${uid}`);
  }
}

export async function recordFirebaseMatchResult(payload: {
  kills: number;
  damageDealt: number;
  booyah: boolean;
  placement: number;
  mode: MatchMode;
  totalCombatants?: number;
  abandoned?: boolean;
}): Promise<{ user: ServerUser; rpDelta: number; previousRp: number } | null> {
  const fbUser = auth.currentUser;
  if (!fbUser) return null;
  const uid = sanitizeId(fbUser.uid);
  const profileRef = doc(db, 'profiles', uid);

  try {
    const snap = await getDoc(profileRef);
    if (!snap.exists()) return null;
    const cur = mapProfileDocToServerUser(uid, snap.data() as Record<string, unknown>);
    const kills = Math.max(0, Math.min(60, Math.floor(payload.kills)));
    const damageDealt = Math.max(0, Math.min(30000, Math.floor(payload.damageDealt)));
    const placement = Math.max(1, Math.min(61, Math.floor(payload.placement)));
    const booyah = Boolean(payload.booyah);
    const rpDelta = calcRpDelta(
      kills,
      booyah,
      placement,
      payload.totalCombatants ?? 61,
      payload.mode,
      Boolean(payload.abandoned)
    );
    const nextRp = Math.max(0, Math.min(100000, cur.rankPoints + rpDelta));

    const batch = writeBatch(db);
    if (!fbUser.isAnonymous) {
      const reportRef = doc(collection(db, 'matchReports'));
      batch.set(reportRef, {
        uid,
        kills,
        damageDealt,
        booyah,
        placement,
        mode: payload.mode,
        rpDelta,
        createdAt: serverTimestamp(),
      });
    }
    batch.update(profileRef, {
      kills: cur.kills + kills,
      booyahs: cur.booyahs + (booyah ? 1 : 0),
      matches: cur.matches + 1,
      damage: cur.damage + damageDealt,
      rankPoints: nextRp,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    return {
      user: {
        ...cur,
        kills: cur.kills + kills,
        booyahs: cur.booyahs + (booyah ? 1 : 0),
        matches: cur.matches + 1,
        damage: cur.damage + damageDealt,
        rankPoints: nextRp,
      },
      rpDelta,
      previousRp: cur.rankPoints,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `profiles/${uid}`);
  }
}

function isGhostGuestProfile(data: Record<string, unknown>): boolean {
  const provider = String(data.provider || '');
  const name = String(data.name || '').trim();
  return provider === 'guest' || /^Convidado_\d{4}$/i.test(name);
}

export async function fetchFirebaseLeaderboard(): Promise<LeaderboardEntry[]> {
  if (!auth.currentUser) return [];
  const path = 'profiles';
  try {
    const q = query(collection(db, path), orderBy('rankPoints', 'desc'), limit(80));
    const snaps = await getDocs(q);
    return snaps.docs
      .filter((d) => !isGhostGuestProfile(d.data() as Record<string, unknown>))
      .slice(0, 50)
      .map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          uid: d.id,
          numericId: String(data.numericId || ''),
          name: String(data.name || 'Jogador'),
          provider: (data.provider as LeaderboardEntry['provider']) || 'google',
          avatarUrl: String(data.avatarUrl || ''),
          kills: Number(data.kills) || 0,
          booyahs: Number(data.booyahs) || 0,
          matches: Number(data.matches) || 0,
          rankPoints: Number(data.rankPoints) || 1000,
        };
      });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

function normalizePlayerSearch(raw: string): string {
  return raw
    .trim()
    .replace(/^#/, '')
    .replace(/^id\s*[:#-]?\s*/i, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export async function searchFirebasePlayers(searchText: string): Promise<FriendProfile[]> {
  const fbUser = auth.currentUser;
  if (!fbUser) return [];

  const raw = searchText.trim();
  const norm = normalizePlayerSearch(raw);
  const digitsOnly = raw.replace(/\D/g, '');
  const isPureNumeric = norm.length > 0 && /^[0-9\s-]+$/.test(norm);

  try {
    const baseQuery = query(collection(db, 'profiles'), orderBy('rankPoints', 'desc'), limit(120));
    const exactIdPromise =
      digitsOnly.length >= 6
        ? getDocs(query(collection(db, 'profiles'), where('numericId', '==', digitsOnly), limit(10))).catch(
            () => null
          )
        : Promise.resolve(null);
    const prefixPromise =
      norm.length >= 2 && !isPureNumeric
        ? getDocs(
            query(
              collection(db, 'profiles'),
              where('nameLower', '>=', norm),
              where('nameLower', '<=', norm + '\uf8ff'),
              limit(20)
            )
          ).catch(() => null)
        : Promise.resolve(null);

    const [baseSnap, idSnap, prefixSnap] = await Promise.all([baseQuery ? getDocs(baseQuery) : Promise.resolve(null), exactIdPromise, prefixPromise]);

    const seen = new Map<string, Record<string, unknown>>();
    const addSnap = (snap: Awaited<ReturnType<typeof getDocs>> | null) => {
      if (!snap) return;
      for (const d of snap.docs) {
        if (d.id === fbUser.uid || seen.has(d.id)) continue;
        const data = d.data() as Record<string, unknown>;
        if (isGhostGuestProfile(data)) continue;
        seen.set(d.id, data);
      }
    };
    addSnap(idSnap);
    addSnap(prefixSnap);
    addSnap(baseSnap);

    const candidates = Array.from(seen.entries()).map(([id, data]) => {
      const name = String(data.name || 'Jogador');
      const numericId = String(data.numericId || deriveNumericId(id));
      return {
        uid: id,
        numericId,
        name,
        nameNorm: normalizePlayerSearch(name),
        nameLowerNorm: normalizePlayerSearch(String(data.nameLower || '')),
        avatarUrl: String(data.avatarUrl || ''),
        kills: Number(data.kills) || 0,
        booyahs: Number(data.booyahs) || 0,
        rankPoints: Number(data.rankPoints) || 1000,
      };
    });

    const filtered = !raw
      ? candidates
      : candidates.filter((c) => {
          if (digitsOnly.length >= 2 && c.numericId.includes(digitsOnly)) return true;
          if (norm.length >= 1 && (c.nameNorm.includes(norm) || c.nameLowerNorm.includes(norm))) return true;
          if (norm.length >= 3 && c.uid.toLowerCase().includes(norm)) return true;
          return false;
        });

    filtered.sort((a, b) => {
      if (raw) {
        const aExact =
          (digitsOnly.length >= 6 && a.numericId === digitsOnly) || (norm && a.nameNorm === norm) ? 1 : 0;
        const bExact =
          (digitsOnly.length >= 6 && b.numericId === digitsOnly) || (norm && b.nameNorm === norm) ? 1 : 0;
        if (aExact !== bExact) return bExact - aExact;

        const aPrefix =
          (digitsOnly.length >= 2 && a.numericId.startsWith(digitsOnly)) || (norm && a.nameNorm.startsWith(norm))
            ? 1
            : 0;
        const bPrefix =
          (digitsOnly.length >= 2 && b.numericId.startsWith(digitsOnly)) || (norm && b.nameNorm.startsWith(norm))
            ? 1
            : 0;
        if (aPrefix !== bPrefix) return bPrefix - aPrefix;
      }
      return b.rankPoints - a.rankPoints;
    });

    return filtered.slice(0, 25).map((c) => ({
      uid: c.uid,
      numericId: c.numericId,
      name: c.name,
      avatarUrl: c.avatarUrl,
      kills: c.kills,
      booyahs: c.booyahs,
      rankPoints: c.rankPoints,
      online: false,
      roomCode: null,
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'profiles');
  }
}

export async function fetchFirebaseFriends(): Promise<{
  friends: FriendProfile[];
  incoming: FriendProfile[];
  sent: FriendProfile[];
}> {
  const fbUser = auth.currentUser;
  if (!fbUser) return { friends: [], incoming: [], sent: [] };
  const uid = sanitizeId(fbUser.uid);

  try {
    const [fA, fB, reqIn, reqOut] = await Promise.all([
      getDocs(query(collection(db, 'friendships'), where('uidA', '==', uid), limit(50))),
      getDocs(query(collection(db, 'friendships'), where('uidB', '==', uid), limit(50))),
      getDocs(query(collection(db, 'friendRequests'), where('toUid', '==', uid), limit(50))),
      getDocs(query(collection(db, 'friendRequests'), where('fromUid', '==', uid), limit(50))),
    ]);

    const friendUids = new Set<string>();
    fA.docs.forEach((d) => friendUids.add(String(d.data().uidB)));
    fB.docs.forEach((d) => friendUids.add(String(d.data().uidA)));

    const incomingUids = reqIn.docs
      .filter((d) => d.data().status === 'pending')
      .map((d) => String(d.data().fromUid));
    const sentUids = reqOut.docs
      .filter((d) => d.data().status === 'pending')
      .map((d) => String(d.data().toUid));

    const loadProfiles = async (uids: string[]): Promise<FriendProfile[]> => {
      const unique = Array.from(new Set(uids)).filter((id) => id && id !== uid).slice(0, 30);
      const out: FriendProfile[] = [];
      await Promise.all(
        unique.map(async (targetId) => {
          const snap = await getDoc(doc(db, 'profiles', targetId));
          if (!snap.exists()) return;
          const data = snap.data() as Record<string, unknown>;
          const updatedAtMs =
            data.updatedAt && typeof (data.updatedAt as { toMillis?: () => number }).toMillis === 'function'
              ? (data.updatedAt as { toMillis: () => number }).toMillis()
              : 0;
          const isOnline = updatedAtMs > 0 && Date.now() - updatedAtMs <= 150_000;
          out.push({
            uid: targetId,
            numericId: String(data.numericId || ''),
            name: String(data.name || 'Jogador'),
            avatarUrl: String(data.avatarUrl || ''),
            kills: Number(data.kills) || 0,
            booyahs: Number(data.booyahs) || 0,
            rankPoints: Number(data.rankPoints) || 1000,
            online: isOnline,
            roomCode: null,
          });
        })
      );
      out.sort((a, b) => Number(b.online) - Number(a.online) || b.rankPoints - a.rankPoints);
      return out;
    };

    const [friends, incoming, sent] = await Promise.all([
      loadProfiles(Array.from(friendUids)),
      loadProfiles(incomingUids),
      loadProfiles(sentUids),
    ]);
    return { friends, incoming, sent };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'friendships');
  }
}

export async function sendFirebaseFriendRequest(targetUid: string, fromName: string): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser) throw new Error('Faça login primeiro para adicionar amigos.');
  if (fbUser.isAnonymous) {
    throw new Error('Entre com Google ou uma conta para enviar pedidos de amizade.');
  }
  const fromUid = sanitizeId(fbUser.uid);
  const toUid = sanitizeId(targetUid);
  if (fromUid === toUid) throw new Error('Você não pode adicionar a si mesmo.');
  const reqId = `${fromUid}_${toUid}`.slice(0, 128);
  try {
    await setDoc(doc(db, 'friendRequests', reqId), {
      fromUid,
      fromName: sanitizeNick(fromName),
      toUid,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `friendRequests/${reqId}`);
  }
}

export async function respondFirebaseFriendRequest(fromUid: string, accept: boolean): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser) throw new Error('Faça login primeiro para responder pedidos.');
  if (fbUser.isAnonymous) {
    throw new Error('Entre com Google ou uma conta para aceitar pedidos de amizade.');
  }
  const toUid = sanitizeId(fbUser.uid);
  const senderUid = sanitizeId(fromUid);
  const reqId = `${senderUid}_${toUid}`.slice(0, 128);
  const reqRef = doc(db, 'friendRequests', reqId);

  try {
    const batch = writeBatch(db);
    batch.update(reqRef, {
      status: accept ? 'accepted' : 'declined',
      updatedAt: serverTimestamp(),
    });
    if (accept) {
      const sorted = [senderUid, toUid].sort();
      const fId = friendshipDocId(sorted[0], sorted[1]);
      batch.set(doc(db, 'friendships', fId), {
        uidA: sorted[0],
        uidB: sorted[1],
        uids: [sorted[0], sorted[1]],
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `friendRequests/${reqId}`);
  }
}

export async function removeFirebaseFriend(targetUid: string): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser) return;
  const fId = friendshipDocId(fbUser.uid, targetUid);
  try {
    await deleteDoc(doc(db, 'friendships', fId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `friendships/${fId}`);
  }
}

// --- Firebase Rooms Directory & Real-time Lobby Sync ---
const DEFAULT_PUBLIC_ROOMS: Array<{
  id: string;
  code: string;
  name: string;
  mode: MatchMode;
  teamSize: TeamSize;
  difficulty: BotDifficulty;
  mapId: MapId;
  maxPlayers: number;
}> = [
  {
    id: 'br-bermuda2-1',
    code: 'BM2001',
    name: 'Bermuda #2 Clássico #1',
    mode: 'classic',
    teamSize: 'solo',
    difficulty: 'veterano',
    mapId: 'bermuda2',
    maxPlayers: 61,
  },
  {
    id: 'br-laguna-1',
    code: 'LAG001',
    name: 'Lagoa Paraíso (Pranchas) #1',
    mode: 'classic',
    teamSize: 'solo',
    difficulty: 'veterano',
    mapId: 'laguna',
    maxPlayers: 61,
  },
  {
    id: 'br-bermuda-1',
    code: 'BRM001',
    name: 'Bermuda 100x #1',
    mode: 'classic',
    teamSize: 'solo',
    difficulty: 'veterano',
    mapId: 'bermuda',
    maxPlayers: 61,
  },
  {
    id: 'br-blitz-1',
    code: 'BLZ001',
    name: 'Blitz Rápido #1',
    mode: 'blitz',
    teamSize: 'duo',
    difficulty: 'veterano',
    mapId: 'bermuda2',
    maxPlayers: 31,
  },
  {
    id: 'br-glad-1',
    code: 'GLD001',
    name: 'Arena Gladiadores 1v1/2v2',
    mode: 'gladiadores',
    teamSize: 'solo',
    difficulty: 'veterano',
    mapId: 'bermuda2',
    maxPlayers: 2,
  },
  {
    id: 'br-treino-1',
    code: 'TRN001',
    name: 'Ilha de Treinamento',
    mode: 'treinamento',
    teamSize: 'solo',
    difficulty: 'veterano',
    mapId: 'bermuda2',
    maxPlayers: 20,
  },
];

let defaultRoomsSeedPromise: Promise<void> | null = null;

function getTimestampMs(val: unknown): number {
  if (val && typeof (val as { toMillis?: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  return 0;
}

const ROOM_ONLINE_TTL_MS = 95_000;
const ROOM_STALE_PRUNE_MS = 125_000;
const ROOM_DIR_STALE_MS = 120_000;

function deriveDeterministicRoomCode(seed: string): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let out = '';
  let n = Math.abs(h) + 98765;
  for (let i = 0; i < 6; i++) {
    out += chars[n % chars.length];
    n = Math.floor(n / chars.length) + i * 7 + 13;
  }
  return out;
}

function mapRoomDocToSummary(id: string, r: Record<string, unknown>): OnlineRoomSummary {
  const updatedMs = getTimestampMs(r.updatedAt);
  const isStale = updatedMs > 0 && Date.now() - updatedMs > ROOM_DIR_STALE_MS;
  return {
    id,
    code: String(r.code || ''),
    name: String(r.name || 'Sala Online'),
    mode: (r.mode as MatchMode) || 'classic',
    teamSize: (r.teamSize as TeamSize) || 'solo',
    difficulty: (r.difficulty as BotDifficulty) || 'veterano',
    mapId: (r.mapId as MapId) || 'bermuda2',
    noBots: Boolean(r.noBots),
    status: !isStale && r.status === 'playing' ? 'playing' : 'waiting',
    isPublic: Boolean(r.isPublic),
    playerCount: isStale ? 0 : Number(r.playerCount) || 0,
    maxPlayers: Number(r.maxPlayers) || 61,
  };
}

export async function ensureDefaultFirebaseRooms(hostName?: string): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser) return;
  if (defaultRoomsSeedPromise) return defaultRoomsSeedPromise;

  const task = (async () => {
    const hostUid = sanitizeId(fbUser.uid);
    const cleanHost = sanitizeNick(
      hostName ||
        fbUser.displayName ||
        decodeSyntheticEmailNickname(fbUser.email) ||
        'Firestorm'
    );
    await Promise.all(
      DEFAULT_PUBLIC_ROOMS.map(async (preset) => {
        const ref = doc(db, 'rooms', preset.id);
        try {
          const snap = await getDoc(ref);
          if (snap.exists()) return;
          await setDoc(ref, {
            code: preset.code,
            name: preset.name,
            hostUid,
            hostName: cleanHost,
            mode: preset.mode,
            teamSize: preset.teamSize,
            difficulty: preset.difficulty,
            mapId: preset.mapId,
            noBots: false,
            status: 'waiting',
            isPublic: true,
            playerCount: 0,
            maxPlayers: preset.maxPlayers,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch {
          // Another player may have just created this preset room simultaneously
        }
      })
    );
  })();

  defaultRoomsSeedPromise = task.finally(() => {
    defaultRoomsSeedPromise = null;
  });
  return defaultRoomsSeedPromise;
}

export function subscribeFirebaseRooms(onRooms: (rooms: OnlineRoomSummary[]) => void): () => void {
  if (!auth.currentUser) return () => {};
  const q = query(collection(db, 'rooms'), where('isPublic', '==', true), limit(30));
  let seededEmpty = false;
  return onSnapshot(
    q,
    (snap) => {
      if (snap.empty && !seededEmpty) {
        seededEmpty = true;
        void ensureDefaultFirebaseRooms();
      }
      const list = snap.docs
        .map((d) => mapRoomDocToSummary(d.id, d.data() as Record<string, unknown>))
        .filter((r) => r.status !== 'playing' || r.playerCount > 0);
      list.sort((a, b) => b.playerCount - a.playerCount || a.name.localeCompare(b.name));
      onRooms(list);
    },
    (err) => {
      console.warn('Firestore rooms subscription error:', err);
    }
  );
}

export async function fetchFirebaseRooms(): Promise<OnlineRoomSummary[]> {
  if (!auth.currentUser) return [];
  try {
    const q = query(collection(db, 'rooms'), where('isPublic', '==', true), limit(30));
    let snaps = await getDocs(q);
    if (snaps.empty) {
      await ensureDefaultFirebaseRooms();
      snaps = await getDocs(q);
    }
    const list = snaps.docs.map((d) => mapRoomDocToSummary(d.id, d.data() as Record<string, unknown>));
    list.sort((a, b) => b.playerCount - a.playerCount || a.name.localeCompare(b.name));
    return list;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'rooms');
  }
}

export async function touchFirebaseProfilePresence(): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser) return;
  const uid = sanitizeId(fbUser.uid);
  try {
    await updateDoc(doc(db, 'profiles', uid), {
      updatedAt: serverTimestamp(),
    });
  } catch {
    // ignore transient presence ping error
  }
}

export async function ensurePersonalFirebaseRoom(playerName: string): Promise<OnlineRoomSummary | null> {
  const fbUser = auth.currentUser;
  if (!fbUser) return null;
  const uid = sanitizeId(fbUser.uid);
  const roomId = sanitizeId(`priv_${uid.slice(0, 48)}`);
  const roomRef = doc(db, 'rooms', roomId);
  const cleanHost = sanitizeNick(playerName);
  const roomNameRaw = `Sala de ${cleanHost}`.slice(0, ROOM_NAME_MAX);
  const roomName = roomNameRaw.length >= 2 ? roomNameRaw : 'Minha Sala';
  const code = deriveDeterministicRoomCode(uid);
  try {
    const snap = await getDoc(roomRef);
    if (snap.exists()) {
      return mapRoomDocToSummary(snap.id, snap.data() as Record<string, unknown>);
    }
    await setDoc(roomRef, {
      code,
      name: roomName,
      hostUid: uid,
      hostName: cleanHost,
      mode: 'classic',
      teamSize: 'solo',
      difficulty: 'veterano',
      mapId: 'bermuda2',
      noBots: false,
      status: 'waiting',
      isPublic: false,
      playerCount: 0,
      maxPlayers: 61,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      id: roomId,
      code,
      name: roomName,
      mode: 'classic',
      teamSize: 'solo',
      difficulty: 'veterano',
      mapId: 'bermuda2',
      noBots: false,
      status: 'waiting',
      isPublic: false,
      playerCount: 0,
      maxPlayers: 61,
    };
  } catch {
    return null;
  }
}

export async function fetchFirebaseRoomById(roomIdOrCode: string): Promise<OnlineRoomSummary | null> {
  if (!auth.currentUser || !roomIdOrCode.trim()) return null;
  const raw = roomIdOrCode.trim();
  const cleanRoomId = sanitizeId(raw);
  try {
    const snap = await getDoc(doc(db, 'rooms', cleanRoomId));
    if (snap.exists()) {
      return mapRoomDocToSummary(snap.id, snap.data() as Record<string, unknown>);
    }
  } catch {
    // continue to code lookup
  }
  const cleanCode = raw.replace(/^#/, '').toUpperCase();
  if (/^[A-Z0-9]{4,10}$/.test(cleanCode)) {
    try {
      const codeSnaps = await getDocs(
        query(collection(db, 'rooms'), where('code', '==', cleanCode), limit(1))
      );
      if (!codeSnaps.empty) {
        const first = codeSnaps.docs[0];
        return mapRoomDocToSummary(first.id, first.data() as Record<string, unknown>);
      }
    } catch {
      // ignore lookup error
    }
  }
  return null;
}

export async function createFirebaseRoom(params: {
  name: string;
  hostName: string;
  mode: MatchMode;
  teamSize: TeamSize;
  difficulty: BotDifficulty;
  mapId: MapId;
  noBots: boolean;
}): Promise<OnlineRoomSummary> {
  const fbUser = auth.currentUser;
  if (!fbUser) throw new Error('Faça login no Firebase para criar sala.');
  const hostUid = sanitizeId(fbUser.uid);
  const roomRef = doc(collection(db, 'rooms'));
  const code = generateRoomCode();
  const maxPlayers = params.mode === 'gladiadores' ? 2 : params.mode === 'treinamento' ? 20 : 61;
  const trimmedName = (params.name || '').trim().slice(0, ROOM_NAME_MAX);
  const cleanName = trimmedName.length >= 2 ? trimmedName : 'Sala Online';
  try {
    await setDoc(roomRef, {
      code,
      name: cleanName,
      hostUid,
      hostName: sanitizeNick(params.hostName),
      mode: params.mode,
      teamSize: params.teamSize,
      difficulty: params.difficulty,
      mapId: params.mapId,
      noBots: Boolean(params.noBots),
      status: 'waiting',
      isPublic: true,
      playerCount: 0,
      maxPlayers,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      id: roomRef.id,
      code,
      name: cleanName,
      mode: params.mode,
      teamSize: params.teamSize,
      difficulty: params.difficulty,
      mapId: params.mapId,
      noBots: Boolean(params.noBots),
      status: 'waiting',
      isPublic: true,
      playerCount: 0,
      maxPlayers,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `rooms/${roomRef.id}`);
  }
}

export async function joinFirebaseRoom(
  roomId: string,
  player: {
    name: string;
    avatarUrl: string;
    characterId: CharacterId;
    weaponId: WeaponId;
    skinId: WeaponSkinId;
  }
): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser) return;
  const uid = sanitizeId(fbUser.uid);
  const cleanRoomId = sanitizeId(roomId);
  const roomRef = doc(db, 'rooms', cleanRoomId);
  const memRef = doc(db, 'rooms', cleanRoomId, 'members', uid);
  try {
    let [rSnap, mSnap] = await Promise.all([getDoc(roomRef), getDoc(memRef)]);
    if (!rSnap.exists()) {
      const preset = DEFAULT_PUBLIC_ROOMS.find((p) => p.id === cleanRoomId);
      if (preset) {
        try {
          await setDoc(roomRef, {
            code: preset.code,
            name: preset.name,
            hostUid: uid,
            hostName: sanitizeNick(player.name),
            mode: preset.mode,
            teamSize: preset.teamSize,
            difficulty: preset.difficulty,
            mapId: preset.mapId,
            noBots: false,
            status: 'waiting',
            isPublic: true,
            playerCount: 0,
            maxPlayers: preset.maxPlayers,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch {
          // ignore if created concurrently
        }
        rSnap = await getDoc(roomRef);
      }
      if (!rSnap.exists()) return;
    }
    const roomData = rSnap.data() as Record<string, unknown>;
    const isPresetRoom = DEFAULT_PUBLIC_ROOMS.some((p) => p.id === cleanRoomId);
    const currentCount = Number(roomData.playerCount) || 0;
    const roomUpdatedMs = getTimestampMs(roomData.updatedAt);
    const isRoomStale = roomUpdatedMs > 0 && Date.now() - roomUpdatedMs > ROOM_STALE_PRUNE_MS;
    const batch = writeBatch(db);
    if (mSnap.exists()) {
      batch.update(memRef, {
        name: sanitizeNick(player.name),
        avatarUrl: (player.avatarUrl || '').slice(0, 512),
        characterId: sanitizeId(player.characterId),
        weaponId: sanitizeId(player.weaponId),
        skinId: sanitizeId(player.skinId),
        ready: true,
        updatedAt: serverTimestamp(),
      });
      if (
        currentCount === 0 ||
        isRoomStale ||
        (roomData.status === 'playing' &&
          currentCount <= 1 &&
          (roomData.hostUid === uid || isPresetRoom))
      ) {
        batch.update(roomRef, {
          hostUid: uid,
          hostName: sanitizeNick(player.name),
          status: 'waiting',
          playerCount: Math.max(1, isRoomStale ? 1 : currentCount),
          updatedAt: serverTimestamp(),
        });
      }
    } else {
      batch.set(memRef, {
        uid,
        name: sanitizeNick(player.name),
        avatarUrl: (player.avatarUrl || '').slice(0, 512),
        characterId: sanitizeId(player.characterId),
        weaponId: sanitizeId(player.weaponId),
        skinId: sanitizeId(player.skinId),
        ready: true,
        teamId: 0,
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      const nextCount = isRoomStale
        ? 1
        : Math.min(Number(roomData.maxPlayers) || 61, currentCount + 1);
      if (currentCount === 0 || isRoomStale) {
        batch.update(roomRef, {
          hostUid: uid,
          hostName: sanitizeNick(player.name),
          status: 'waiting',
          playerCount: nextCount,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.update(roomRef, { playerCount: nextCount, updatedAt: serverTimestamp() });
      }
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `rooms/${cleanRoomId}/members/${uid}`);
  }
}

export async function heartbeatFirebaseRoomMember(
  roomId: string,
  options?: { isHost?: boolean; onlineCount?: number }
): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !roomId) return;
  const uid = sanitizeId(fbUser.uid);
  const cleanRoomId = sanitizeId(roomId);
  try {
    await updateDoc(doc(db, 'rooms', cleanRoomId, 'members', uid), {
      updatedAt: serverTimestamp(),
    });
    if (options?.isHost) {
      const patch: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (typeof options.onlineCount === 'number' && options.onlineCount >= 1) {
        patch.playerCount = Math.min(61, Math.max(1, Math.round(options.onlineCount)));
      }
      await updateDoc(doc(db, 'rooms', cleanRoomId), patch).catch(() => {});
    }
  } catch {
    // ignore transient heartbeat failure
  }
}

export async function leaveFirebaseRoom(roomId: string): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser) return;
  const uid = sanitizeId(fbUser.uid);
  const cleanRoomId = sanitizeId(roomId);
  const roomRef = doc(db, 'rooms', cleanRoomId);
  const memRef = doc(db, 'rooms', cleanRoomId, 'members', uid);
  try {
    const [rSnap, mSnap] = await Promise.all([getDoc(roomRef), getDoc(memRef)]);
    if (!mSnap.exists()) return;
    const batch = writeBatch(db);
    batch.delete(memRef);
    if (rSnap.exists()) {
      const roomData = rSnap.data() as Record<string, unknown>;
      const nextCount = Math.max(0, (Number(roomData.playerCount) || 0) - 1);
      batch.update(roomRef, { playerCount: nextCount, updatedAt: serverTimestamp() });
    }
    await batch.commit();
  } catch {
    // ignore cleanup failure when leaving room
  }
}

export async function updateFirebaseMemberLoadout(
  roomId: string,
  loadout: {
    characterId: CharacterId;
    weaponId: WeaponId;
    skinId: WeaponSkinId;
    ready?: boolean;
  }
): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !roomId) return;
  const uid = sanitizeId(fbUser.uid);
  const cleanRoomId = sanitizeId(roomId);
  const memRef = doc(db, 'rooms', cleanRoomId, 'members', uid);
  try {
    const payload: Record<string, unknown> = {
      characterId: sanitizeId(loadout.characterId),
      weaponId: sanitizeId(loadout.weaponId),
      skinId: sanitizeId(loadout.skinId),
      updatedAt: serverTimestamp(),
    };
    if (typeof loadout.ready === 'boolean') {
      payload.ready = loadout.ready;
    }
    await updateDoc(memRef, payload);
  } catch {
    // ignore if member already left room
  }
}

export async function updateFirebaseRoomSettings(
  roomId: string,
  hostName: string,
  patch: {
    mode?: MatchMode;
    teamSize?: TeamSize;
    difficulty?: BotDifficulty;
    mapId?: MapId;
    noBots?: boolean;
    maxPlayers?: number;
  }
): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !roomId) return;
  const uid = sanitizeId(fbUser.uid);
  const cleanRoomId = sanitizeId(roomId);
  const roomRef = doc(db, 'rooms', cleanRoomId);
  try {
    const payload: Record<string, unknown> = {
      hostUid: uid,
      hostName: sanitizeNick(hostName),
      updatedAt: serverTimestamp(),
    };
    if (patch.mode) payload.mode = patch.mode;
    if (patch.teamSize) payload.teamSize = patch.teamSize;
    if (patch.difficulty) payload.difficulty = patch.difficulty;
    if (patch.mapId) payload.mapId = patch.mapId;
    if (typeof patch.noBots === 'boolean') payload.noBots = patch.noBots;
    if (typeof patch.maxPlayers === 'number') payload.maxPlayers = Math.max(2, Math.min(61, Math.round(patch.maxPlayers)));
    await updateDoc(roomRef, payload);
  } catch (err) {
    console.warn('updateFirebaseRoomSettings warning:', err);
  }
}

export async function startFirebaseRoomMatch(
  roomId: string,
  hostName: string,
  params: {
    mode: MatchMode;
    teamSize: TeamSize;
    difficulty: BotDifficulty;
    mapId: MapId;
    noBots: boolean;
  }
): Promise<{ planeAngle: number; zoneSeed: number; matchToken: string }> {
  const fbUser = auth.currentUser;
  if (!fbUser) throw new Error('Faça login no Firebase para iniciar a partida.');
  const uid = sanitizeId(fbUser.uid);
  const cleanRoomId = sanitizeId(roomId);
  const roomRef = doc(db, 'rooms', cleanRoomId);
  const planeAngle = Number(((Math.random() - 0.5) * Math.PI * 2).toFixed(4));
  const zoneSeed = Math.floor(1 + Math.random() * 999990);
  const matchToken = `m_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`.slice(0, 48);
  const maxPlayers = params.mode === 'gladiadores' ? 2 : params.mode === 'treinamento' ? 20 : 61;

  try {
    const rSnap = await getDoc(roomRef);
    if (!rSnap.exists()) {
      throw new Error('A sala não existe mais. Atualize a lista de salas.');
    }
    const rData = rSnap.data() as Record<string, unknown>;
    const existingHostUid = typeof rData.hostUid === 'string' ? rData.hostUid : '';
    const existingHostName = typeof rData.hostName === 'string' ? rData.hostName : 'Host';
    const isPresetRoom = DEFAULT_PUBLIC_ROOMS.some((p) => p.id === cleanRoomId);
    if (!isPresetRoom && existingHostUid && existingHostUid !== uid) {
      const hostMemberSnap = await getDoc(doc(db, 'rooms', cleanRoomId, 'members', existingHostUid)).catch(() => null);
      if (hostMemberSnap && hostMemberSnap.exists()) {
        throw new Error(`Aguarde o líder da sala (${existingHostName}) iniciar a partida.`);
      }
    }
    await updateDoc(roomRef, {
      hostUid: uid,
      hostName: sanitizeNick(hostName),
      mode: params.mode,
      teamSize: params.teamSize,
      difficulty: params.difficulty,
      mapId: params.mapId,
      noBots: Boolean(params.noBots),
      maxPlayers,
      status: 'playing',
      planeAngle,
      zoneSeed,
      matchToken,
      updatedAt: serverTimestamp(),
    });
    return { planeAngle, zoneSeed, matchToken };
  } catch (err) {
    if (err instanceof Error && (err.message.startsWith('Aguarde o líder') || err.message.startsWith('A sala não existe'))) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `rooms/${cleanRoomId}`);
  }
}

export async function resetFirebaseRoomToWaiting(roomId: string): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !roomId) return;
  const cleanRoomId = sanitizeId(roomId);
  const roomRef = doc(db, 'rooms', cleanRoomId);
  try {
    await updateDoc(roomRef, {
      status: 'waiting',
      updatedAt: serverTimestamp(),
    });
  } catch {
    // ignore if non-host or room already removed
  }
}

export async function sendFirebaseRoomChat(roomId: string, senderName: string, text: string): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser) return;
  const cleanRoomId = sanitizeId(roomId);
  const cleanText = text.trim().slice(0, MSG_MAX);
  if (!cleanText) return;
  const msgRef = doc(collection(db, 'rooms', cleanRoomId, 'messages'));
  try {
    await setDoc(msgRef, {
      uid: sanitizeId(fbUser.uid),
      name: sanitizeNick(senderName),
      text: cleanText,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `rooms/${cleanRoomId}/messages/${msgRef.id}`);
  }
}

export function subscribeFirebaseRoom(
  roomId: string,
  onDetail: (detail: Partial<OnlineRoomDetail>, chat: RoomChatMessage[]) => void
): () => void {
  if (!auth.currentUser) return () => {};
  const cleanRoomId = sanitizeId(roomId);
  const roomRef = doc(db, 'rooms', cleanRoomId);
  const membersQ = query(collection(db, 'rooms', cleanRoomId, 'members'), limit(61));
  const messagesQ = query(
    collection(db, 'rooms', cleanRoomId, 'messages'),
    orderBy('createdAt', 'desc'),
    limit(30)
  );

  const myUid = sanitizeId(auth.currentUser.uid);
  const joinedAtMs = Date.now();
  let latestRoom: Partial<OnlineRoomDetail> = { id: cleanRoomId };
  let latestChat: RoomChatMessage[] = [];
  let latestMembers: OnlineRoomDetail['players'] = [];
  let rawHostUid: string | null = null;
  let disposed = false;
  const prunedGhostUids = new Set<string>();

  const emit = () => {
    if (disposed) return;
    const effectiveHostUid =
      rawHostUid && latestMembers.some((m) => m.uid === rawHostUid)
        ? rawHostUid
        : latestMembers[0]?.uid || rawHostUid || myUid;
    onDetail(
      {
        ...latestRoom,
        id: cleanRoomId,
        hostUid: effectiveHostUid,
        playerCount: latestMembers.length,
        useFirebaseP2P: true,
        players: latestMembers,
        chat: latestChat,
      },
      latestChat
    );
  };

  const attachWithRetry = (
    label: string,
    subscribe: (onErr: (err: unknown) => void) => () => void
  ): (() => void) => {
    let unsubCurrent: (() => void) | null = null;
    let retryTimer: number | null = null;
    let retries = 0;

    const start = () => {
      if (disposed || !auth.currentUser) return;
      unsubCurrent = subscribe((err) => {
        console.warn(`Firestore ${label} subscription warning:`, err);
        unsubCurrent?.();
        unsubCurrent = null;
        if (!disposed && retries < 6 && auth.currentUser) {
          const waitMs = Math.min(8000, 600 * Math.pow(2, retries));
          retries += 1;
          retryTimer = window.setTimeout(() => {
            retryTimer = null;
            start();
          }, waitMs);
        }
      });
    };

    start();
    return () => {
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer);
        retryTimer = null;
      }
      unsubCurrent?.();
      unsubCurrent = null;
    };
  };

  const unsubRoom = attachWithRetry(`rooms/${cleanRoomId}`, (onErr) =>
    onSnapshot(
      roomRef,
      (snap) => {
        if (!snap.exists()) return;
        const r = snap.data() as Record<string, unknown>;
        rawHostUid = typeof r.hostUid === 'string' ? r.hostUid : null;
        latestRoom = {
          id: cleanRoomId,
          code: String(r.code || ''),
          name: String(r.name || 'Sala Online'),
          hostUid: rawHostUid,
          mode: (r.mode as MatchMode) || 'classic',
          teamSize: (r.teamSize as TeamSize) || 'solo',
          difficulty: (r.difficulty as BotDifficulty) || 'veterano',
          mapId: (r.mapId as MapId) || 'bermuda2',
          noBots: Boolean(r.noBots),
          status: r.status === 'playing' ? 'playing' : 'waiting',
          isPublic: Boolean(r.isPublic),
          playerCount: latestMembers.length,
          maxPlayers: Number(r.maxPlayers) || 61,
          planeAngle: typeof r.planeAngle === 'number' ? r.planeAngle : undefined,
          zoneSeed: typeof r.zoneSeed === 'number' ? r.zoneSeed : undefined,
          matchToken: typeof r.matchToken === 'string' ? r.matchToken : undefined,
          useFirebaseP2P: true,
        };
        emit();
      },
      onErr
    )
  );

  const unsubMembers = attachWithRetry(`rooms/${cleanRoomId}/members`, (onErr) =>
    onSnapshot(
      membersQ,
      (snap) => {
        const now = Date.now();
        const online: OnlineRoomDetail['players'] = [];
        for (const d of snap.docs) {
          const m = d.data() as Record<string, unknown>;
          const updatedAtMs = getTimestampMs(m.updatedAt);
          const isMe = d.id === myUid;
          const isFresh =
            isMe ||
            (updatedAtMs > 0 ? now - updatedAtMs <= ROOM_ONLINE_TTL_MS : d.metadata.hasPendingWrites);
          if (!isFresh) {
            if (updatedAtMs > 0 && now - updatedAtMs > ROOM_STALE_PRUNE_MS && !prunedGhostUids.has(d.id)) {
              prunedGhostUids.add(d.id);
              void deleteDoc(d.ref).catch(() => {});
            }
            continue;
          }
          online.push({
            uid: d.id,
            name: String(m.name || 'Jogador'),
            provider: 'google',
            characterId: (m.characterId as CharacterId) || 'kael',
            weaponId: (m.weaponId as WeaponId) || 'm4a1',
            skinId: (m.skinId as WeaponSkinId) || 'default',
            ready: Boolean(m.ready),
          });
        }
        latestMembers = online;
        emit();
      },
      onErr
    )
  );

  const unsubMsgs = attachWithRetry(`rooms/${cleanRoomId}/messages`, (onErr) =>
    onSnapshot(
      messagesQ,
      (snap) => {
        const cutoffMs = joinedAtMs - 10 * 60_000;
        latestChat = snap.docs
          .map((d) => {
            const m = d.data() as Record<string, unknown>;
            const createdMs = getTimestampMs(m.createdAt) || Date.now();
            return {
              id: d.id,
              sender: String(m.name || 'Jogador'),
              text: String(m.text || ''),
              timestamp: createdMs,
            };
          })
          .filter((msg) => msg.timestamp >= cutoffMs)
          .reverse();
        emit();
      },
      onErr
    )
  );

  const heartbeatTimer = window.setInterval(() => {
    if (disposed || !auth.currentUser) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    const isEffectiveHost =
      !rawHostUid ||
      rawHostUid === myUid ||
      !latestMembers.some((m) => m.uid === rawHostUid);
    void heartbeatFirebaseRoomMember(cleanRoomId, {
      isHost: isEffectiveHost,
      onlineCount: Math.max(1, latestMembers.length),
    });
  }, 35_000);

  return () => {
    disposed = true;
    window.clearInterval(heartbeatTimer);
    unsubRoom();
    unsubMembers();
    unsubMsgs();
  };
}

// --- Firebase WebRTC Signaling (APK / EXE / Web peer-to-peer relay) ---
export async function sendFirebaseRtcSignal(
  roomId: string,
  fromName: string,
  toUid: string,
  kind: 'offer' | 'answer' | 'ice',
  data: unknown
): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser) return;
  const cleanRoomId = sanitizeId(roomId);
  const payload = JSON.stringify(data).slice(0, SIGNAL_MAX);
  const sigRef = doc(collection(db, 'rooms', cleanRoomId, 'signals'));
  try {
    await setDoc(sigRef, {
      fromUid: sanitizeId(fbUser.uid),
      fromName: sanitizeNick(fromName),
      toUid: sanitizeId(toUid),
      kind,
      payload,
      createdAt: serverTimestamp(),
    });
  } catch {
    // Recipient may have just left the room; ignore transient signal errors
  }
}

export interface FirebaseRtcSignalMessage {
  id: string;
  fromUid: string;
  fromName: string;
  toUid: string;
  kind: 'offer' | 'answer' | 'ice';
  payload: unknown;
}

export function subscribeFirebaseRtcSignals(
  roomId: string,
  myUid: string,
  onSignal: (signal: FirebaseRtcSignalMessage) => void
): () => void {
  if (!auth.currentUser || !roomId || !myUid) return () => {};
  const cleanRoomId = sanitizeId(roomId);
  const cleanMyUid = sanitizeId(myUid);
  const signalsQ = query(
    collection(db, 'rooms', cleanRoomId, 'signals'),
    where('toUid', '==', cleanMyUid),
    limit(50)
  );
  const processedIds = new Set<string>();
  let disposed = false;
  let unsubCurrent: (() => void) | null = null;
  let retryTimer: number | null = null;
  let retries = 0;

  const attach = () => {
    if (disposed || !auth.currentUser) return;
    unsubCurrent = onSnapshot(
      signalsQ,
      (snap) => {
        retries = 0;
        snap.docChanges().forEach((chg) => {
          if (chg.type !== 'added') return;
          if (processedIds.has(chg.doc.id)) return;
          processedIds.add(chg.doc.id);
          const d = chg.doc.data() as Record<string, unknown>;
          const kind = d.kind === 'offer' || d.kind === 'answer' || d.kind === 'ice' ? d.kind : null;
          if (!kind || typeof d.fromUid !== 'string' || typeof d.payload !== 'string') return;
          let parsed: unknown = null;
          try {
            parsed = JSON.parse(d.payload);
          } catch {
            parsed = null;
          }
          if (parsed !== null) {
            onSignal({
              id: chg.doc.id,
              fromUid: String(d.fromUid),
              fromName: String(d.fromName || 'Jogador'),
              toUid: cleanMyUid,
              kind,
              payload: parsed,
            });
          }
          void deleteDoc(chg.doc.ref).catch(() => {});
        });
      },
      (err) => {
        console.warn('Firebase RTC signal subscription error:', err);
        unsubCurrent?.();
        unsubCurrent = null;
        if (!disposed && retries < 6 && auth.currentUser) {
          const waitMs = Math.min(8000, 700 * Math.pow(2, retries));
          retries += 1;
          retryTimer = window.setTimeout(() => {
            retryTimer = null;
            attach();
          }, waitMs);
        }
      }
    );
  };

  attach();

  return () => {
    disposed = true;
    if (retryTimer !== null) {
      window.clearTimeout(retryTimer);
      retryTimer = null;
    }
    unsubCurrent?.();
    unsubCurrent = null;
  };
}

export async function sendFirebaseRoomInvite(params: {
  fromName: string;
  toUid: string;
  roomId: string;
  roomCode: string;
  roomName: string;
  mode: MatchMode;
}): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser) return;
  const invRef = doc(collection(db, 'invites'));
  const rawCode = (params.roomCode || 'SALA').trim().slice(0, 10);
  const safeCode = rawCode.length >= 4 ? rawCode : rawCode.padEnd(4, '0');
  const rawRoomName = (params.roomName || '').trim().slice(0, ROOM_NAME_MAX);
  const safeRoomName = rawRoomName.length >= 2 ? rawRoomName : 'Sala Online';
  try {
    await setDoc(invRef, {
      fromUid: sanitizeId(fbUser.uid),
      fromName: sanitizeNick(params.fromName),
      toUid: sanitizeId(params.toUid),
      roomId: sanitizeId(params.roomId),
      roomCode: safeCode,
      roomName: safeRoomName,
      mode: params.mode,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `invites/${invRef.id}`);
  }
}

export async function respondFirebaseRoomInvite(inviteId: string, accept: boolean): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || fbUser.isAnonymous || !inviteId.trim()) return;
  try {
    await updateDoc(doc(db, 'invites', sanitizeId(inviteId.trim())), {
      status: accept ? 'accepted' : 'declined',
      updatedAt: serverTimestamp(),
    });
  } catch {
    // ignore if already resolved or removed
  }
}

export function subscribeFirebaseInvites(onInvite: (inv: RoomInvite) => void): () => void {
  const fbUser = auth.currentUser;
  if (!fbUser) return () => {};
  const q = query(
    collection(db, 'invites'),
    where('toUid', '==', sanitizeId(fbUser.uid)),
    limit(25)
  );
  return onSnapshot(
    q,
    (snap) => {
      snap.docChanges().forEach((chg) => {
        if (chg.type !== 'added') return;
        const d = chg.doc.data() as Record<string, unknown>;
        if (d.status !== 'pending') return;
        onInvite({
          id: chg.doc.id,
          fromUid: String(d.fromUid || ''),
          fromName: String(d.fromName || 'Jogador'),
          fromNumericId: '',
          roomId: String(d.roomId || ''),
          roomCode: String(d.roomCode || ''),
          roomName: String(d.roomName || 'Sala'),
          mode: (d.mode as MatchMode) || 'classic',
          teamSize: 'solo',
          mapId: 'bermuda2',
          timestamp: Date.now(),
        });
      });
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'invites')
  );
}
