import { GoogleGenAI } from '@google/genai';
import crypto from 'crypto';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { WebSocket, WebSocketServer } from 'ws';

dotenv.config();

const audioAi = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

const PLAYER_VOICE_DIR = path.resolve(process.cwd(), 'data', 'player-voices');
const playerVoiceMemCache = new Map<string, Buffer>();
const playerVoiceInFlight = new Map<string, Promise<{ buf: Buffer | null; retryAfterSec?: number; unavailable?: boolean }>>();
let ttsCooldownUntil = 0;
let ttsLastUpstreamAt = 0;
let ttsUpstreamQueue: Promise<void> = Promise.resolve();

function parseTtsRateLimitMs(err: unknown): number | null {
  const errObj = err as { status?: number; message?: string; body?: string; cause?: { message?: string } } | null;
  const rawMsg = [
    errObj?.message,
    errObj?.body,
    errObj?.cause?.message,
    typeof err === 'string' ? err : '',
  ]
    .filter(Boolean)
    .join(' ');
  const isRateLimit =
    errObj?.status === 429 ||
    /429|rate limit|too_many_requests|resource_exhausted|quota/i.test(rawMsg);
  if (!isRateLimit) return null;

  const match = rawMsg.match(/retry in\s+(?:(\d+)h)?(?:(\d+)m)?(?:(\d+(?:\.\d+)?)s)?/i);
  if (match && (match[1] || match[2] || match[3])) {
    const h = Number(match[1] || 0);
    const m = Number(match[2] || 0);
    const s = Number(match[3] || 0);
    const totalMs = Math.ceil((h * 3600 + m * 60 + s) * 1000) + 1500;
    return Math.min(Math.max(totalMs, 10_000), 6 * 3600 * 1000);
  }
  return 60_000;
}

const PLAYER_VOICE_PERSONAS = {
  kael: { voice: 'Puck', desc: 'Energetic youthful bright male fighter with a light non-deep tenor voice speaking Brazilian Portuguese' },
  valk: { voice: 'Zephyr', desc: 'Fast spirited agile young male speedster with a lively bright voice speaking Brazilian Portuguese' },
  krono: { voice: 'Charon', desc: 'Deep commanding battle-hardened male veteran leader speaking Brazilian Portuguese' },
  alok: { voice: 'Achird', desc: 'Smooth warm charismatic Brazilian male DJ and tactical fighter speaking Brazilian Portuguese' },
  kelly: { voice: 'Kore', desc: 'Fierce energetic athletic young female runner speaking Brazilian Portuguese' },
  hayato: { voice: 'Orus', desc: 'Calm focused sharp male samurai warrior speaking Brazilian Portuguese' },
  wukong: { voice: 'Algenib', desc: 'Gritty mischievous raspy male trickster fighter speaking Brazilian Portuguese' },
  rino: { voice: 'Puck', desc: 'Bold playful spirited male Season 1 fighter with a confident mid-bright voice speaking Brazilian Portuguese' },
  goku: { voice: 'Puck', desc: 'Passionate upbeat heroic martial artist with a bright energetic voice speaking Brazilian Portuguese' },
  naruto: { voice: 'Zephyr', desc: 'Fired-up scrappy teen male ninja with a bright youthful raspy voice speaking Brazilian Portuguese' },
  sasuke: { voice: 'Iapetus', desc: 'Cool composed stoic young male shinobi speaking Brazilian Portuguese' },
  kakashi: { voice: 'Fenrir', desc: 'Relaxed mature deep-mid mentor ninja speaking Brazilian Portuguese' },
  elgato: { voice: 'Puck', desc: 'Animated expressive charismatic Brazilian male streamer speaking Brazilian Portuguese' },
  boli: { voice: 'Puck', desc: 'Cool energetic athletic young anime fighter speaking Brazilian Portuguese' },
  hana: { voice: 'Kore', desc: 'Confident sweet bright young female anime heroine speaking Brazilian Portuguese' },
  // Legacy fallback aliases
  puck: { voice: 'Puck', desc: 'Agile young male action fighter speaking Brazilian Portuguese' },
  fenrir: { voice: 'Fenrir', desc: 'Rugged deep male battle royale veteran speaking Brazilian Portuguese' },
  kore: { voice: 'Kore', desc: 'Fierce athletic female battle royale fighter speaking Brazilian Portuguese' },
} as const;

const PLAYER_VOICE_CLIPS: Record<string, { text: string; style: string }> = {
  pain_1: {
    text: 'Ai!',
    style: 'Sudden, sharp, short involuntary Brazilian Portuguese pain exclamation after getting shot, realistic combat reaction under 0.5 seconds',
  },
  pain_2: {
    text: 'Augh!',
    style: 'Short, punchy, realistic combat pain grunt when taking bullet impact, under 0.5 seconds',
  },
  pain_heavy: {
    text: 'Aaaaugh!',
    style: 'Intense, loud, urgent cry of heavy pain after a severe shot or explosion, under 0.7 seconds',
  },
  downed: {
    text: 'Augh...!',
    style: 'Strained falling-down pain groan in battle without calling for help',
  },
  death: {
    text: 'Aaaargh...',
    style: 'Dramatic collapsing defeat groan trailing off into silence, realistic combat game death',
  },
  jump: {
    text: 'Hmph!',
    style: 'Very short athletic exertion grunt when vaulting or jumping, crisp and energetic',
  },
  bomb_fly: {
    text: 'Augh!',
    style: 'Short, sharp, startled combat pain cry when blasted back by a grenade or explosion, under 0.6 seconds',
  },
  kill_1: {
    text: 'Boa!',
    style: 'Confident, punchy Brazilian Portuguese celebration after eliminating an enemy',
  },
  kill_head: {
    text: 'Capa!',
    style: 'Hyped triumphant Brazilian Portuguese Free Fire headshot callout',
  },
  booyah: {
    text: 'Boyahh!',
    style: 'Explosive, triumphant, hyped battle royale victory shout "Boyahh!" celebrating winning the match',
  },
  reload: {
    text: 'Recarregando!',
    style: 'Urgent, fast tactical callout in Brazilian Portuguese during combat',
  },
  heal: {
    text: 'Aaah, bem melhor.',
    style: 'Relieved exhale and calm recovery line in Brazilian Portuguese after using a medkit',
  },
  zone_cough: {
    text: 'Cof, cof! Que gás!',
    style: 'Short choking cough and breathless warning in Brazilian Portuguese from toxic storm gas',
  },
  squad_help: {
    text: 'Alguém me ajude! Tô caído!',
    style: 'Urgent, desperate Brazilian Portuguese squad plea asking teammates for a revive while knocked down in battle',
  },
  revive_thanks: {
    text: 'Obrigado, aliado!',
    style: 'Warm, grateful, relieved Brazilian Portuguese thank-you right after being picked up by a teammate',
  },
  christmas_cheer: {
    text: 'Feliz Natal, tropa! Bora comemorar na neve!',
    style: 'Joyful, energetic Brazilian Portuguese Christmas greeting from Kael celebrating with the squad in the snow',
  },
};

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.resolve(DATA_DIR, 'server-db.json');

// Session signing secret persisted across restarts so active sessions stay valid
function loadOrCreateSessionSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16) {
    return process.env.SESSION_SECRET;
  }
  const secretPath = path.resolve(DATA_DIR, 'server-secret.key');
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(secretPath)) {
      const existing = fs.readFileSync(secretPath, 'utf-8').trim();
      if (existing.length >= 32) return existing;
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(secretPath, generated, 'utf-8');
    return generated;
  } catch {
    return crypto.randomBytes(32).toString('hex');
  }
}

const SESSION_SECRET = loadOrCreateSessionSecret();

interface StoredUser {
  uid: string;
  numericId?: string;
  provider: 'account' | 'guest' | 'google';
  name: string;
  avatarUrl: string;
  kills: number;
  booyahs: number;
  matches: number;
  damage: number;
  rankPoints: number;
  createdAt: number;
  friends?: string[];
  friendRequests?: string[];
  passwordHash?: string;
  passwordSalt?: string;
  tokenVersion?: number;
  failedLogins?: number;
  lockedUntil?: number;
  lastMatchReportAt?: number;
  persistentSessionHash?: string;
  persistentSessionUa?: string;
}

interface PublicUser {
  uid: string;
  numericId: string;
  provider: 'account' | 'guest' | 'google';
  name: string;
  avatarUrl: string;
  kills: number;
  booyahs: number;
  matches: number;
  damage: number;
  rankPoints: number;
  createdAt: number;
}

interface PersistedDB {
  users: Record<string, StoredUser>;
}

function deriveNumericId(rawId: string): string {
  const digits = rawId.replace(/\D/g, '');
  if (digits.length >= 8) return digits.slice(0, 10);
  let hash = 1102367726;
  for (let i = 0; i < rawId.length; i++) {
    hash = Math.abs((hash * 31 + rawId.charCodeAt(i)) % 899999999) + 100000000;
  }
  return String(hash).padStart(9, '1').slice(0, 10);
}

function generateUniqueNumericId(seedStr: string, dbUsers: Record<string, StoredUser>): string {
  const taken = new Set(Object.values(dbUsers).map((u) => u.numericId).filter(Boolean));
  let candidate = deriveNumericId(seedStr);
  let tries = 0;
  while (taken.has(candidate) && tries < 40) {
    candidate = String(100000000 + Math.floor(Math.random() * 899999999));
    tries++;
  }
  return candidate;
}

function toPublicUser(u: StoredUser): PublicUser {
  return {
    uid: u.uid,
    numericId: u.numericId || deriveNumericId(u.uid),
    provider: u.provider,
    name: u.name,
    avatarUrl: u.avatarUrl,
    kills: u.kills,
    booyahs: u.booyahs,
    matches: u.matches,
    damage: u.damage,
    rankPoints: u.rankPoints,
    createdAt: u.createdAt,
  };
}

function loadDB(): PersistedDB {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(DB_PATH)) {
      const raw = fs.readFileSync(DB_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as PersistedDB;
      if (parsed && typeof parsed.users === 'object') {
        let mutated = false;
        for (const u of Object.values(parsed.users)) {
          if (!u.numericId) {
            u.numericId = generateUniqueNumericId(u.uid, parsed.users);
            mutated = true;
          }
          if (!Array.isArray(u.friends)) u.friends = [];
          if (!Array.isArray(u.friendRequests)) u.friendRequests = [];
        }
        if (mutated) {
          fs.writeFileSync(DB_PATH, JSON.stringify(parsed, null, 2), 'utf-8');
        }
        return parsed;
      }
    }
  } catch {
    // Fallback to empty DB
  }
  return { users: {} };
}

let db: PersistedDB = loadDB();

function saveDB() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpPath = `${DB_PATH}.tmp`;
    const dataStr = JSON.stringify(db, null, 2);
    fs.writeFileSync(tmpPath, dataStr, 'utf-8');
    const fd = fs.openSync(tmpPath, 'r+');
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fs.renameSync(tmpPath, DB_PATH);
  } catch (err) {
    console.error('Failed to save DB atomically:', err);
  }
}

// --- CRYPTO: ANTI-THEFT PASSWORD HASHING & SESSION TOKENS ---
function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function verifyPassword(password: string, salt: string, expectedHex: string): boolean {
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function computeUaHash(req: express.Request): string {
  const ua = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : 'unknown';
  return crypto.createHash('sha256').update(ua).digest('hex').slice(0, 16);
}

const SESSION_COOKIE_NAME = 'fsr_session';
const PERSISTENT_COOKIE_MAX_AGE_SEC = 34560000; // 400 days (browser max, auto-refreshed on every visit)

function parseCookies(req: express.Request): Record<string, string> {
  const header = req.headers.cookie;
  if (!header || typeof header !== 'string') return {};
  const out: Record<string, string> = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

function isHttpsRequest(req: express.Request): boolean {
  const fwdProto = typeof req.headers['x-forwarded-proto'] === 'string' ? req.headers['x-forwarded-proto'] : '';
  return req.secure || fwdProto.split(',')[0].trim().toLowerCase() === 'https';
}

function issuePersistentCookie(req: express.Request, res: express.Response, user: StoredUser) {
  const rawToken = crypto.randomBytes(32).toString('hex');
  user.persistentSessionHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  user.persistentSessionUa = computeUaHash(req);
  saveDB();

  const cookieValue = `${user.uid}.${rawToken}`;
  const attrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(cookieValue)}`,
    'Path=/',
    `Max-Age=${PERSISTENT_COOKIE_MAX_AGE_SEC}`,
    'HttpOnly',
    isHttpsRequest(req) ? 'Secure; SameSite=None; Partitioned' : 'SameSite=Lax',
  ];
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function refreshPersistentCookieHeader(req: express.Request, res: express.Response, rawCookieValue: string) {
  const attrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawCookieValue)}`,
    'Path=/',
    `Max-Age=${PERSISTENT_COOKIE_MAX_AGE_SEC}`,
    'HttpOnly',
    isHttpsRequest(req) ? 'Secure; SameSite=None; Partitioned' : 'SameSite=Lax',
  ];
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function clearPersistentCookie(req: express.Request, res: express.Response) {
  const attrs = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'Max-Age=0',
    'HttpOnly',
    isHttpsRequest(req) ? 'Secure; SameSite=None; Partitioned' : 'SameSite=Lax',
  ];
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function verifyPersistentCookie(req: express.Request): { user: StoredUser; rawCookieValue: string } | null {
  const cookies = parseCookies(req);
  const raw = cookies[SESSION_COOKIE_NAME];
  if (!raw || typeof raw !== 'string') return null;
  const dotIdx = raw.indexOf('.');
  if (dotIdx <= 0) return null;
  const uid = raw.slice(0, dotIdx);
  const rawToken = raw.slice(dotIdx + 1);
  if (!uid || !rawToken) return null;

  const user = db.users[uid];
  if (!user || !user.persistentSessionHash) return null;

  const expectedBuf = Buffer.from(user.persistentSessionHash, 'hex');
  const actualBuf = crypto.createHash('sha256').update(rawToken).digest();
  if (expectedBuf.length !== actualBuf.length || !crypto.timingSafeEqual(expectedBuf, actualBuf)) {
    return null;
  }
  return { user, rawCookieValue: raw };
}

function verifyMutationOriginOrHeader(req: express.Request): boolean {
  if (req.headers['x-requested-with'] === 'FirestormClient') return true;
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
  const host =
    (typeof req.headers['x-forwarded-host'] === 'string' && req.headers['x-forwarded-host']) ||
    (typeof req.headers.host === 'string' && req.headers.host) ||
    '';
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

interface TokenPayload {
  uid: string;
  provider: 'account' | 'guest' | 'google';
  ver: number;
  ua?: string;
  exp: number;
}

function signToken(payload: TokenPayload): string {
  const data = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifyToken(token: string, expectedUaHash?: string): TokenPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf-8')) as TokenPayload;
    if (!parsed.uid || typeof parsed.exp !== 'number' || Date.now() > parsed.exp) {
      return null;
    }
    const user = db.users[parsed.uid];
    if (!user) return null;
    const currentVer = user.tokenVersion ?? 1;
    if ((parsed.ver ?? 1) !== currentVer) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function authenticateRequest(req: express.Request): StoredUser | null {
  const bearer = extractBearer(req);
  if (bearer) {
    const payload = verifyToken(bearer, computeUaHash(req));
    if (payload && db.users[payload.uid]) {
      return db.users[payload.uid];
    }
  }
  if (req.method !== 'GET' && req.method !== 'HEAD' && !verifyMutationOriginOrHeader(req)) {
    return null;
  }
  const persistent = verifyPersistentCookie(req);
  return persistent ? persistent.user : null;
}

// --- UNIQUE NICKNAME VALIDATION ---
const RESERVED_NICK_KEYS = new Set([
  'admin',
  'administrador',
  'moderador',
  'sistema',
  'system',
  'suporte',
  'support',
  'firestorm',
  'comissario',
  'comissario de bordo',
  'bot',
  'gm',
  'staff',
  'dev',
]);

function normalizeNickDisplay(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[^\p{L}\p{N}_\- ]/gu, '')
    .slice(0, 18)
    .trim();
}

function normalizeNickKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function validateNicknameFormat(raw: unknown): { valid: boolean; cleaned: string; reason?: string } {
  if (typeof raw !== 'string') {
    return { valid: false, cleaned: '', reason: 'Nick inválido.' };
  }
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  const cleaned = normalizeNickDisplay(trimmed);
  if (cleaned.length !== trimmed.length) {
    return {
      valid: false,
      cleaned,
      reason: 'Use apenas letras, números, espaço, _ ou -.',
    };
  }
  if (cleaned.length < 3 || cleaned.length > 18) {
    return {
      valid: false,
      cleaned,
      reason: 'O nick deve ter entre 3 e 18 caracteres.',
    };
  }
  const alnumCount = (cleaned.match(/[\p{L}\p{N}]/gu) || []).length;
  if (alnumCount < 2) {
    return {
      valid: false,
      cleaned,
      reason: 'O nick precisa ter pelo menos 2 letras ou números.',
    };
  }
  const key = normalizeNickKey(cleaned);
  if (RESERVED_NICK_KEYS.has(key)) {
    return {
      valid: false,
      cleaned,
      reason: 'Este nick é reservado pelo sistema.',
    };
  }
  return { valid: true, cleaned };
}

function findUserByNickname(name: string, excludeUid?: string): StoredUser | undefined {
  const key = normalizeNickKey(name);
  if (!key) return undefined;
  return Object.values(db.users).find(
    (u) => (!excludeUid || u.uid !== excludeUid) && normalizeNickKey(u.name) === key
  );
}

function isNicknameTaken(name: string, excludeUid?: string): boolean {
  return Boolean(findUserByNickname(name, excludeUid));
}

function suggestAvailableNicks(baseName: string): string[] {
  const base = (normalizeNickDisplay(baseName) || 'LoboBR').replace(/\s+/g, '_').slice(0, 12);
  const suggestions: string[] = [];
  for (let attempt = 0; attempt < 25 && suggestions.length < 3; attempt++) {
    const suffix = attempt < 5 ? `${Math.floor(10 + Math.random() * 89)}` : `${Math.floor(100 + Math.random() * 899)}`;
    const candidate = `${base}_${suffix}`.slice(0, 18);
    const fmt = validateNicknameFormat(candidate);
    if (fmt.valid && !isNicknameTaken(fmt.cleaned) && !suggestions.includes(fmt.cleaned)) {
      suggestions.push(fmt.cleaned);
    }
  }
  return suggestions;
}

function sanitizeRoomTitle(raw: unknown, fallback = 'Sala Tática'): string {
  const cleaned = normalizeNickDisplay(raw);
  return cleaned.length >= 2 ? cleaned : fallback;
}

function extractBearer(req: express.Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  return header.slice(7).trim();
}

// --- ANTI-BOT: RATE LIMITING, HONEYPOT, TIMING & SHA-256 PROOF-OF-WORK ---
const POW_PREFIX = '000';
const usedChallengeIds = new Map<string, number>();

interface RateBucket {
  count: number;
  resetAt: number;
  blockedUntil: number;
}
const signupRateMap = new Map<string, RateBucket>();
const loginRateMap = new Map<string, RateBucket>();

function getClientIp(req: express.Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'local';
}

function checkRateLimit(
  map: Map<string, RateBucket>,
  ip: string,
  maxAttempts: number,
  windowMs: number
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  let b = map.get(ip);
  if (!b) {
    b = { count: 0, resetAt: now + windowMs, blockedUntil: 0 };
    map.set(ip, b);
  }
  if (b.blockedUntil > now) {
    return { allowed: false, retryAfterSec: Math.ceil((b.blockedUntil - now) / 1000) };
  }
  if (now > b.resetAt) {
    b.count = 0;
    b.resetAt = now + windowMs;
  }
  b.count += 1;
  if (b.count > maxAttempts) {
    b.blockedUntil = now + 5 * 60 * 1000;
    return { allowed: false, retryAfterSec: 300 };
  }
  return { allowed: true, retryAfterSec: 0 };
}

function blockIpTemporarily(ip: string, durationMs = 15 * 60 * 1000) {
  const now = Date.now();
  signupRateMap.set(ip, { count: 99, resetAt: now + durationMs, blockedUntil: now + durationMs });
  loginRateMap.set(ip, { count: 99, resetAt: now + durationMs, blockedUntil: now + durationMs });
}

interface ChallengePayload {
  id: string;
  ans: number;
  powSalt: string;
  iat: number;
  exp: number;
}

function createAuthChallenge() {
  const a = 2 + Math.floor(Math.random() * 8);
  const b = 1 + Math.floor(Math.random() * 9);
  const id = crypto.randomBytes(10).toString('hex');
  const powSalt = crypto.randomBytes(8).toString('hex');
  const iat = Date.now();
  const payload: ChallengePayload = {
    id,
    ans: a + b,
    powSalt,
    iat,
    exp: iat + 3 * 60 * 1000,
  };
  const data = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  return {
    challengeToken: `${data}.${sig}`,
    question: `Quanto é ${a} + ${b}?`,
    powSalt,
    powPrefix: POW_PREFIX,
  };
}

function verifyAuthChallenge(
  ip: string,
  body: Record<string, unknown>
): { ok: boolean; error?: string } {
  // 1. Hidden Honeypot check (automated bots auto-fill hidden fields)
  if (typeof body.website === 'string' && body.website.trim().length > 0) {
    blockIpTemporarily(ip);
    return { ok: false, error: 'Atividade automatizada detectada pelo sistema anti-bot.' };
  }

  const challengeToken = typeof body.challengeToken === 'string' ? body.challengeToken : '';
  const mathAnswer = Number(body.mathAnswer);
  const powNonce = typeof body.powNonce === 'string' ? body.powNonce.trim() : '';

  const parts = challengeToken.split('.');
  if (parts.length !== 2) {
    return { ok: false, error: 'Desafio anti-bot inválido. Recarregue a verificação.' };
  }
  const [data, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return { ok: false, error: 'Assinatura anti-bot inválida.' };
  }

  let payload: ChallengePayload;
  try {
    payload = JSON.parse(Buffer.from(data, 'base64url').toString('utf-8')) as ChallengePayload;
  } catch {
    return { ok: false, error: 'Desafio anti-bot corrompido.' };
  }

  const now = Date.now();
  if (now > payload.exp) {
    return { ok: false, error: 'Verificação anti-bot expirou. Resolva o novo cálculo.' };
  }
  if (usedChallengeIds.has(payload.id)) {
    return { ok: false, error: 'Verificação anti-bot já utilizada. Resolva uma nova.' };
  }
  if (now - payload.iat < 700) {
    return { ok: false, error: 'Envio rápido demais. Confirme o desafio humano com calma.' };
  }
  if (!Number.isFinite(mathAnswer) || Math.round(mathAnswer) !== payload.ans) {
    return { ok: false, error: 'Resposta do desafio anti-bot incorreta.' };
  }

  const digest = crypto
    .createHash('sha256')
    .update(`${payload.powSalt}:${powNonce}`)
    .digest('hex');
  if (!digest.startsWith(POW_PREFIX)) {
    return { ok: false, error: 'Prova anti-bot SHA-256 inválida. Aguarde a validação.' };
  }

  // Mark challenge as single-use and prune old entries
  usedChallengeIds.set(payload.id, payload.exp);
  if (usedChallengeIds.size > 500) {
    for (const [k, exp] of usedChallengeIds.entries()) {
      if (exp < now) usedChallengeIds.delete(k);
    }
  }
  return { ok: true };
}

// --- MULTIPLAYER ROOMS STATE & ANTI-HACK GUARDS ---
interface RoomPlayer {
  uid: string;
  name: string;
  provider: 'account' | 'guest' | 'google';
  characterId: string;
  weaponId: string;
  skinId: string;
  ready: boolean;
  ws: WebSocket;
  // Live match transform & anti-cheat state
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  phase: string;
  hp: number;
  alive: boolean;
  crouching: boolean;
  prone?: boolean;
  downed?: boolean;
  aiming: boolean;
  speed: number;
  emoteId: string | null;
  emoteTime: number;
  vestLv: number;
  helmetLv: number;
  backpackLv: number;
  vehicleId: string | null;
  seatIndex: number | null;
  cabinX: number;
  cabinY: number;
  cabinZ: number;
  kills: number;
  lastStateAt: number;
  lastFireAt: number;
  lastHitAt: number;
  lastChatAt: number;
  antiCheatStrikes: number;
}

interface ServerBotRecord {
  i: string;
  name: string;
  x: number;
  y: number;
  z: number;
  yw: number;
  hp: number;
  maxHp: number;
  al: boolean;
  c: boolean;
  p: boolean;
  ip: boolean;
  a: boolean;
  d?: boolean;
  w?: string;
  killedAt?: number;
}

interface ServerVehicleRecord {
  id: string;
  kind?: 'jeep' | 'supercar' | 'surfboard' | 'motorcycle' | 'plane';
  carId?: string;
  skinId?: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  wheeliePitch?: number;
  hp: number;
  maxHp: number;
  maxSeats?: number;
  seats: [string | null, string | null, string | null, string | null];
}

interface ChatMessage {
  id: string;
  sender: string;
  text: string;
  timestamp: number;
}

type ServerMatchMode = 'classic' | 'blitz' | 'gladiadores' | 'treinamento';
type ServerTeamSize = 'solo' | 'duo' | 'squad';

function parseMatchMode(raw: unknown): ServerMatchMode {
  if (raw === 'blitz' || raw === 'gladiadores' || raw === 'treinamento') return raw;
  return 'classic';
}

function parseTeamSize(raw: unknown): ServerTeamSize {
  if (raw === 'duo' || raw === 'squad') return raw;
  return 'solo';
}

interface OnlineRoom {
  id: string;
  code: string;
  name: string;
  mode: ServerMatchMode;
  teamSize: ServerTeamSize;
  difficulty: 'recruta' | 'veterano' | 'mestre';
  mapId: 'bermuda2' | 'bermuda' | 'laguna';
  noBots?: boolean;
  status: 'waiting' | 'playing';
  isPublic: boolean;
  hostUid: string | null;
  botHostUid: string | null;
  planeAngle: number;
  zoneSeed: number;
  matchStartedAt: number;
  players: Map<string, RoomPlayer>;
  chat: ChatMessage[];
  bots: Map<string, ServerBotRecord>;
  vehicles: Map<string, ServerVehicleRecord>;
  lootedIds: Set<string>;
  lootedAirdrops: Set<string>;
  explodedBarrels: Set<string>;
  glooWalls: Array<{ id: string; x: number; y: number; z: number; yaw: number; skinId?: string }>;
  airdrops: Array<{ id: string; x: number; z: number }>;
  builds: Map<string, Record<string, unknown>>;
  sandboxVehicles: Map<string, Record<string, unknown>>;
  sandboxBuildings: Map<string, Record<string, unknown>>;
  sandboxRamps: Map<string, Record<string, unknown>>;
  sandboxBarrelBatches: Array<Array<Record<string, unknown>>>;
}

const rooms = new Map<string, OnlineRoom>();
const onlineUserSockets = new Map<string, Set<WebSocket>>();

function registerOnlineSocket(uid: string, ws: WebSocket) {
  let set = onlineUserSockets.get(uid);
  if (!set) {
    set = new Set();
    onlineUserSockets.set(uid, set);
  }
  set.add(ws);
}

function unregisterOnlineSocket(uid: string, ws: WebSocket) {
  const set = onlineUserSockets.get(uid);
  if (!set) return;
  set.delete(ws);
  if (set.size === 0) {
    onlineUserSockets.delete(uid);
  }
}

function isUserOnline(uid: string): boolean {
  const set = onlineUserSockets.get(uid);
  if (!set) return false;
  for (const ws of set) {
    if (ws.readyState === WebSocket.OPEN) return true;
  }
  return false;
}

function sendToUser(uid: string, msg: unknown) {
  const set = onlineUserSockets.get(uid);
  if (!set) return;
  const payload = JSON.stringify(msg);
  for (const ws of set) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(payload);
    }
  }
}

function findRoomCodeForUser(uid: string): string | null {
  for (const r of rooms.values()) {
    if (r.players.has(uid)) return r.code;
  }
  return null;
}

function toFriendProfile(target: StoredUser, viewer: StoredUser) {
  const viewerFriends = new Set(viewer.friends || []);
  const viewerIncoming = new Set(viewer.friendRequests || []);
  const targetIncoming = new Set(target.friendRequests || []);
  return {
    uid: target.uid,
    numericId: target.numericId || deriveNumericId(target.uid),
    name: target.name,
    avatarUrl: target.avatarUrl,
    rankPoints: target.rankPoints,
    kills: target.kills,
    booyahs: target.booyahs,
    online: isUserOnline(target.uid),
    roomCode: findRoomCodeForUser(target.uid),
    isFriend: viewerFriends.has(target.uid),
    requestSent: targetIncoming.has(viewer.uid),
    requestIncoming: viewerIncoming.has(target.uid),
  };
}

function createEmptyRoomMatchState() {
  return {
    botHostUid: null as string | null,
    bots: new Map<string, ServerBotRecord>(),
    vehicles: new Map<string, ServerVehicleRecord>(),
    lootedIds: new Set<string>(),
    lootedAirdrops: new Set<string>(),
    explodedBarrels: new Set<string>(),
    glooWalls: [] as Array<{ id: string; x: number; y: number; z: number; yaw: number; skinId?: string }>,
    airdrops: [] as Array<{ id: string; x: number; z: number }>,
    builds: new Map<string, Record<string, unknown>>(),
    sandboxVehicles: new Map<string, Record<string, unknown>>(),
    sandboxBuildings: new Map<string, Record<string, unknown>>(),
    sandboxRamps: new Map<string, Record<string, unknown>>(),
    sandboxBarrelBatches: [] as Array<Array<Record<string, unknown>>>,
  };
}

function resetRoomMatchState(room: OnlineRoom) {
  room.bots.clear();
  room.vehicles.clear();
  room.lootedIds.clear();
  room.lootedAirdrops.clear();
  room.explodedBarrels.clear();
  room.glooWalls = [];
  room.airdrops = [];
  room.builds.clear();
  room.sandboxVehicles.clear();
  room.sandboxBuildings.clear();
  room.sandboxRamps.clear();
  room.sandboxBarrelBatches = [];
}

function createPublicRooms() {
  rooms.set('br-bermuda2-1', {
    id: 'br-bermuda2-1',
    code: 'BM2001',
    name: 'Bermuda #2 Clássico #1',
    mode: 'classic',
    teamSize: 'solo',
    difficulty: 'veterano',
    mapId: 'bermuda2',
    status: 'waiting',
    isPublic: true,
    hostUid: null,
    planeAngle: Math.random() * Math.PI * 2,
    zoneSeed: Math.floor(Math.random() * 100000),
    matchStartedAt: 0,
    players: new Map(),
    chat: [],
    ...createEmptyRoomMatchState(),
  });
  rooms.set('br-laguna-1', {
    id: 'br-laguna-1',
    code: 'LAG001',
    name: 'Lagoa Paraíso (Pranchas) #1',
    mode: 'classic',
    teamSize: 'solo',
    difficulty: 'veterano',
    mapId: 'laguna',
    status: 'waiting',
    isPublic: true,
    hostUid: null,
    planeAngle: Math.random() * Math.PI * 2,
    zoneSeed: Math.floor(Math.random() * 100000),
    matchStartedAt: 0,
    players: new Map(),
    chat: [],
    ...createEmptyRoomMatchState(),
  });
  rooms.set('br-bermuda-1', {
    id: 'br-bermuda-1',
    code: 'BRM001',
    name: 'Bermuda 100x #1',
    mode: 'classic',
    teamSize: 'solo',
    difficulty: 'veterano',
    mapId: 'bermuda',
    status: 'waiting',
    isPublic: true,
    hostUid: null,
    planeAngle: Math.random() * Math.PI * 2,
    zoneSeed: Math.floor(Math.random() * 100000),
    matchStartedAt: 0,
    players: new Map(),
    chat: [],
    ...createEmptyRoomMatchState(),
  });
  rooms.set('br-blitz-1', {
    id: 'br-blitz-1',
    code: 'BLZ001',
    name: 'Blitz Rápido #1',
    mode: 'blitz',
    teamSize: 'duo',
    difficulty: 'veterano',
    mapId: 'bermuda2',
    status: 'waiting',
    isPublic: true,
    hostUid: null,
    planeAngle: Math.random() * Math.PI * 2,
    zoneSeed: Math.floor(Math.random() * 100000),
    matchStartedAt: 0,
    players: new Map(),
    chat: [],
    ...createEmptyRoomMatchState(),
  });
  rooms.set('br-glad-1', {
    id: 'br-glad-1',
    code: 'GLD001',
    name: 'Arena Gladiadores 1v1/2v2',
    mode: 'gladiadores',
    teamSize: 'solo',
    difficulty: 'veterano',
    mapId: 'bermuda2',
    status: 'waiting',
    isPublic: true,
    hostUid: null,
    planeAngle: Math.random() * Math.PI * 2,
    zoneSeed: Math.floor(Math.random() * 100000),
    matchStartedAt: 0,
    players: new Map(),
    chat: [],
    ...createEmptyRoomMatchState(),
  });
  rooms.set('br-treino-1', {
    id: 'br-treino-1',
    code: 'TRN001',
    name: 'Ilha de Treinamento',
    mode: 'treinamento',
    teamSize: 'solo',
    difficulty: 'veterano',
    mapId: 'bermuda2',
    status: 'waiting',
    isPublic: true,
    hostUid: null,
    planeAngle: Math.random() * Math.PI * 2,
    zoneSeed: Math.floor(Math.random() * 100000),
    matchStartedAt: 0,
    players: new Map(),
    chat: [],
    ...createEmptyRoomMatchState(),
  });
}

createPublicRooms();

function getRoomMaxPlayers(r: OnlineRoom): number {
  if (r.mode === 'gladiadores') return r.teamSize === 'solo' ? 2 : r.teamSize === 'duo' ? 4 : 8;
  if (r.mode === 'treinamento') return 20;
  if (r.mode === 'blitz') return 31;
  return 61;
}

function serializeRoomSummary(r: OnlineRoom) {
  return {
    id: r.id,
    code: r.code,
    name: r.name,
    mode: r.mode,
    teamSize: r.teamSize,
    difficulty: r.difficulty,
    mapId: r.mapId,
    noBots: Boolean(r.noBots),
    status: r.status,
    isPublic: r.isPublic,
    playerCount: r.players.size,
    maxPlayers: getRoomMaxPlayers(r),
  };
}

function areRoomPlayersAllies(room: OnlineRoom, uidA: string, uidB: string): boolean {
  if (uidA === uidB) return true;
  if (room.mode === 'treinamento') return false;
  const uids = Array.from(room.players.keys());
  const idxA = uids.indexOf(uidA);
  const idxB = uids.indexOf(uidB);
  if (idxA < 0 || idxB < 0) return false;
  if (room.mode === 'gladiadores') {
    if (uids.length <= 2 || room.teamSize === 'solo') return false;
    const cap = room.teamSize === 'duo' ? 2 : 4;
    return Math.floor(idxA / cap) === Math.floor(idxB / cap);
  }
  if (room.teamSize === 'solo') return false;
  const cap = room.teamSize === 'duo' ? 2 : 4;
  return Math.floor(idxA / cap) === Math.floor(idxB / cap);
}

function canShareRoomVoice(room: OnlineRoom, uidA: string, uidB: string): boolean {
  if (uidA === uidB) return false;
  if (room.mode === 'treinamento' || room.teamSize === 'solo') return true;
  return areRoomPlayersAllies(room, uidA, uidB);
}

function serializeRoomDetail(r: OnlineRoom) {
  return {
    ...serializeRoomSummary(r),
    hostUid: r.hostUid,
    players: Array.from(r.players.values()).map((p) => ({
      uid: p.uid,
      numericId: db.users[p.uid]?.numericId || deriveNumericId(p.uid),
      name: p.name,
      provider: p.provider,
      characterId: p.characterId,
      weaponId: p.weaponId,
      skinId: p.skinId,
      ready: p.ready,
    })),
    chat: r.chat.slice(-25),
  };
}

function broadcastRoom(room: OnlineRoom, msg: unknown, excludeUid?: string) {
  const payload = JSON.stringify(msg);
  for (const p of room.players.values()) {
    if (excludeUid && p.uid === excludeUid) continue;
    if (p.ws.readyState === WebSocket.OPEN) {
      p.ws.send(payload);
    }
  }
}

async function startServer() {
  const app = express();
  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });
  app.use(express.json({ limit: '32kb' }));

  // Health & config discovery
  app.get('/api/health', (_req, res) => {
    let onlinePlayers = 0;
    for (const r of rooms.values()) {
      onlinePlayers += r.players.size;
    }
    res.json({
      ok: true,
      googleClientId: process.env.VITE_GOOGLE_CLIENT_ID || '',
      onlinePlayers,
      activeRooms: rooms.size,
    });
  });

  // Anti-Bot Challenge Issuer
  app.get('/api/auth/challenge', (_req, res) => {
    res.json(createAuthChallenge());
  });

  // Real-time Unique Nickname Availability Check
  app.get('/api/auth/check-nick', (req, res) => {
    const raw = typeof req.query.name === 'string' ? req.query.name : '';
    const excludeUid = typeof req.query.excludeUid === 'string' ? req.query.excludeUid : undefined;
    const fmt = validateNicknameFormat(raw);
    if (!fmt.valid) {
      res.json({
        valid: false,
        available: false,
        normalized: fmt.cleaned,
        reason: fmt.reason || 'Nick inválido.',
      });
      return;
    }
    const taken = isNicknameTaken(fmt.cleaned, excludeUid);
    if (taken) {
      res.json({
        valid: true,
        available: false,
        normalized: fmt.cleaned,
        reason: `O nick "${fmt.cleaned}" já está sendo usado por outro jogador.`,
        suggestions: suggestAvailableNicks(fmt.cleaned),
      });
      return;
    }
    res.json({
      valid: true,
      available: true,
      normalized: fmt.cleaned,
    });
  });

  // Protected Account Registration (Unique Nick + Scrypt Password + Anti-Bot)
  app.post('/api/auth/register', (req, res) => {
    const ip = getClientIp(req);
    const rate = checkRateLimit(signupRateMap, ip, 6, 10 * 60 * 1000);
    if (!rate.allowed) {
      res.status(429).json({
        error: `Limite anti-bot atingido. Aguarde ${rate.retryAfterSec}s para criar outra conta.`,
      });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const challengeRes = verifyAuthChallenge(ip, body);
    if (!challengeRes.ok) {
      res.status(400).json({ error: challengeRes.error });
      return;
    }

    const fmt = validateNicknameFormat(body.name);
    if (!fmt.valid) {
      res.status(400).json({ error: fmt.reason || 'Nick inválido.' });
      return;
    }

    if (isNicknameTaken(fmt.cleaned)) {
      res.status(409).json({
        error: `O nick "${fmt.cleaned}" já está em uso! Escolha um nick único.`,
        suggestions: suggestAvailableNicks(fmt.cleaned),
      });
      return;
    }

    const password = typeof body.password === 'string' ? body.password : '';
    if (password.length < 6 || password.length > 64) {
      res.status(400).json({ error: 'A senha anti-roubo deve ter entre 6 e 64 caracteres.' });
      return;
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const passwordHash = hashPassword(password, salt);
    const uid = `acc_${crypto.randomBytes(8).toString('hex')}`;

    const user: StoredUser = {
      uid,
      numericId: generateUniqueNumericId(uid, db.users),
      provider: 'account',
      name: fmt.cleaned,
      avatarUrl: '',
      kills: 0,
      booyahs: 0,
      matches: 0,
      damage: 0,
      rankPoints: 1000,
      createdAt: Date.now(),
      friends: [],
      friendRequests: [],
      passwordHash,
      passwordSalt: salt,
      tokenVersion: 1,
      failedLogins: 0,
      lockedUntil: 0,
      lastMatchReportAt: 0,
    };
    db.users[uid] = user;
    issuePersistentCookie(req, res, user);

    const token = signToken({
      uid,
      provider: 'account',
      ver: 1,
      ua: computeUaHash(req),
      exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
    });

    res.json({ token, user: toPublicUser(user) });
  });

  // Protected Account Login (Anti-Brute-Force + Token Rotation Anti-Theft + Forever Cookie)
  app.post('/api/auth/login', (req, res) => {
    const ip = getClientIp(req);
    const rate = checkRateLimit(loginRateMap, ip, 12, 10 * 60 * 1000);
    if (!rate.allowed) {
      res.status(429).json({
        error: `Muitas tentativas de login. Aguarde ${rate.retryAfterSec}s.`,
      });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const challengeRes = verifyAuthChallenge(ip, body);
    if (!challengeRes.ok) {
      res.status(400).json({ error: challengeRes.error });
      return;
    }

    const nickInput = typeof body.name === 'string' ? body.name.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const user = findUserByNickname(nickInput);

    if (!user || !user.passwordHash || !user.passwordSalt) {
      res.status(401).json({ error: 'Nick não encontrado ou conta sem senha configurada.' });
      return;
    }

    const now = Date.now();
    if (user.lockedUntil && user.lockedUntil > now) {
      const waitSec = Math.ceil((user.lockedUntil - now) / 1000);
      res.status(423).json({
        error: `Proteção anti-roubo ativa: conta bloqueada por ${waitSec}s após tentativas inválidas.`,
      });
      return;
    }

    if (!verifyPassword(password, user.passwordSalt, user.passwordHash)) {
      user.failedLogins = (user.failedLogins || 0) + 1;
      if (user.failedLogins >= 5) {
        user.lockedUntil = now + 5 * 60 * 1000;
        user.failedLogins = 0;
      }
      saveDB();
      res.status(401).json({ error: 'Senha incorreta.' });
      return;
    }

    // Valid login: reset failed attempts, rotate tokenVersion, and set persistent HttpOnly cookie
    user.failedLogins = 0;
    user.lockedUntil = 0;
    user.tokenVersion = (user.tokenVersion || 1) + 1;
    issuePersistentCookie(req, res, user);

    const token = signToken({
      uid: user.uid,
      provider: user.provider,
      ver: user.tokenVersion,
      ua: computeUaHash(req),
      exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
    });

    res.json({ token, user: toPublicUser(user) });
  });

  // Explicit Logout (revokes persistent cookie & active session)
  app.post('/api/auth/logout', (req, res) => {
    if (!verifyMutationOriginOrHeader(req)) {
      res.status(403).json({ error: 'Requisição não autorizada.' });
      return;
    }
    const user = authenticateRequest(req);
    if (user) {
      user.persistentSessionHash = undefined;
      user.persistentSessionUa = undefined;
      user.tokenVersion = (user.tokenVersion || 1) + 1;
      saveDB();
    }
    clearPersistentCookie(req, res);
    res.json({ ok: true });
  });

  // Change Password (rotates session token version to kick hijacked devices)
  app.post('/api/auth/change-password', (req, res) => {
    const user = authenticateRequest(req);
    if (!user) {
      res.status(401).json({ error: 'Não autenticado.' });
      return;
    }
    const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

    if (user.passwordHash && user.passwordSalt && !verifyPassword(currentPassword, user.passwordSalt, user.passwordHash)) {
      res.status(401).json({ error: 'Senha atual incorreta.' });
      return;
    }
    if (newPassword.length < 6 || newPassword.length > 64) {
      res.status(400).json({ error: 'A nova senha deve ter entre 6 e 64 caracteres.' });
      return;
    }

    const salt = crypto.randomBytes(16).toString('hex');
    user.passwordSalt = salt;
    user.passwordHash = hashPassword(newPassword, salt);
    user.tokenVersion = (user.tokenVersion || 1) + 1;
    issuePersistentCookie(req, res, user);

    const freshToken = signToken({
      uid: user.uid,
      provider: user.provider,
      ver: user.tokenVersion,
      ua: computeUaHash(req),
      exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
    });

    res.json({ token: freshToken, user: toPublicUser(user) });
  });

  // Google Sign-In Verification (active only if VITE_GOOGLE_CLIENT_ID is configured)
  app.post('/api/auth/google', async (req, res) => {
    const idToken = typeof req.body?.idToken === 'string' ? req.body.idToken.trim() : '';
    const accessToken = typeof req.body?.accessToken === 'string' ? req.body.accessToken.trim() : '';

    if (!idToken && !accessToken) {
      res.status(400).json({ error: 'Token do Google ausente.' });
      return;
    }

    try {
      let sub = '';
      let rawName = '';
      let picture = '';

      if (idToken) {
        const verifyRes = await fetch(
          `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`
        );
        if (!verifyRes.ok) {
          res.status(401).json({ error: 'Token ID do Google inválido ou expirado.' });
          return;
        }
        const info = (await verifyRes.json()) as {
          sub?: string;
          aud?: string;
          name?: string;
          picture?: string;
          email_verified?: string;
        };
        const expectedClientId = process.env.VITE_GOOGLE_CLIENT_ID || '';
        if (expectedClientId && info.aud !== expectedClientId) {
          res.status(401).json({ error: 'Client ID do token não corresponde ao servidor.' });
          return;
        }
        if (!info.sub || info.email_verified === 'false') {
          res.status(401).json({ error: 'Conta Google não verificada.' });
          return;
        }
        sub = info.sub;
        rawName = info.name || '';
        picture = typeof info.picture === 'string' && info.picture.startsWith('https://') ? info.picture : '';
      } else {
        const userInfoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (!userInfoRes.ok) {
          res.status(401).json({ error: 'Access token do Google inválido.' });
          return;
        }
        const info = (await userInfoRes.json()) as {
          sub?: string;
          name?: string;
          picture?: string;
          email_verified?: boolean;
        };
        if (!info.sub || info.email_verified === false) {
          res.status(401).json({ error: 'Conta Google não verificada.' });
          return;
        }
        sub = info.sub;
        rawName = info.name || '';
        picture = typeof info.picture === 'string' && info.picture.startsWith('https://') ? info.picture : '';
      }

      const uid = `google_${sub}`;
      if (!db.users[uid]) {
        const fmt = validateNicknameFormat(rawName);
        let uniqueName = fmt.valid ? fmt.cleaned : `Jogador_${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
        if (isNicknameTaken(uniqueName)) {
          uniqueName = suggestAvailableNicks(uniqueName)[0] || `Jogador_${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
        }
        db.users[uid] = {
          uid,
          numericId: generateUniqueNumericId(uid, db.users),
          provider: 'google',
          name: uniqueName,
          avatarUrl: picture,
          kills: 0,
          booyahs: 0,
          matches: 0,
          damage: 0,
          rankPoints: 1000,
          createdAt: Date.now(),
          friends: [],
          friendRequests: [],
          tokenVersion: 1,
          lastMatchReportAt: 0,
        };
      } else {
        db.users[uid].avatarUrl = picture || db.users[uid].avatarUrl;
        db.users[uid].tokenVersion = (db.users[uid].tokenVersion || 1) + 1;
      }
      issuePersistentCookie(req, res, db.users[uid]);

      const token = signToken({
        uid,
        provider: 'google',
        ver: db.users[uid].tokenVersion || 1,
        ua: computeUaHash(req),
        exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
      });

      res.json({ token, user: toPublicUser(db.users[uid]) });
    } catch {
      res.status(502).json({ error: 'Falha ao validar login com o Google.' });
    }
  });

  // Firebase Auth ID Token Bridge (lets Firebase-authenticated APK/EXE/Web users sync onto WS rooms)
  app.post('/api/auth/firebase', async (req, res) => {
    const idToken = typeof req.body?.idToken === 'string' ? req.body.idToken.trim() : '';
    const preferredName = typeof req.body?.preferredName === 'string' ? req.body.preferredName : '';
    if (!idToken) {
      res.status(400).json({ error: 'Token do Firebase ausente.' });
      return;
    }

    let firebaseApiKey = '';
    try {
      const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
      if (fs.existsSync(cfgPath)) {
        const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as { apiKey?: string };
        firebaseApiKey = cfg.apiKey || '';
      }
    } catch {
      firebaseApiKey = '';
    }
    if (!firebaseApiKey) {
      res.status(503).json({ error: 'Configuração Firebase indisponível no servidor.' });
      return;
    }

    try {
      const verifyRes = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseApiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken }),
        }
      );
      if (!verifyRes.ok) {
        res.status(401).json({ error: 'Token Firebase inválido ou expirado.' });
        return;
      }
      const lookupData = (await verifyRes.json()) as {
        users?: Array<{
          localId?: string;
          email?: string;
          displayName?: string;
          photoUrl?: string;
        }>;
      };
      const fbAccount = lookupData.users?.[0];
      if (!fbAccount?.localId) {
        res.status(401).json({ error: 'Usuário Firebase não encontrado.' });
        return;
      }

      const uid = `fb_${fbAccount.localId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 96)}`;
      const rawName = preferredName || fbAccount.displayName || (fbAccount.email ? fbAccount.email.split('@')[0] : '') || 'Jogador';
      const picture = typeof fbAccount.photoUrl === 'string' && fbAccount.photoUrl.startsWith('https://') ? fbAccount.photoUrl : '';

      if (!db.users[uid]) {
        const fmt = validateNicknameFormat(rawName);
        let uniqueName = fmt.valid ? fmt.cleaned : `Jogador_${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
        if (isNicknameTaken(uniqueName)) {
          uniqueName = suggestAvailableNicks(uniqueName)[0] || `Jogador_${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
        }
        db.users[uid] = {
          uid,
          numericId: generateUniqueNumericId(uid, db.users),
          provider: 'google',
          name: uniqueName,
          avatarUrl: picture,
          kills: 0,
          booyahs: 0,
          matches: 0,
          damage: 0,
          rankPoints: 1000,
          createdAt: Date.now(),
          friends: [],
          friendRequests: [],
          tokenVersion: 1,
          lastMatchReportAt: 0,
        };
        saveDB();
      } else {
        if (picture) db.users[uid].avatarUrl = picture;
        db.users[uid].tokenVersion = (db.users[uid].tokenVersion || 1) + 1;
        saveDB();
      }

      issuePersistentCookie(req, res, db.users[uid]);
      const token = signToken({
        uid,
        provider: db.users[uid].provider,
        ver: db.users[uid].tokenVersion || 1,
        ua: computeUaHash(req),
        exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
      });

      res.json({ token, user: toPublicUser(db.users[uid]) });
    } catch {
      res.status(502).json({ error: 'Falha ao validar sessão Firebase.' });
    }
  });

  // Current Authenticated Profile & Forever Session Auto-Restore
  app.get('/api/auth/me', (req, res) => {
    const bearer = extractBearer(req);
    let user: StoredUser | null = null;
    if (bearer) {
      const payload = verifyToken(bearer, computeUaHash(req));
      if (payload && db.users[payload.uid]) {
        user = db.users[payload.uid];
      }
    }
    if (!user) {
      const persistent = verifyPersistentCookie(req);
      if (persistent) {
        user = persistent.user;
        refreshPersistentCookieHeader(req, res, persistent.rawCookieValue);
      }
    }
    if (!user) {
      res.status(401).json({ error: 'Não autenticado.' });
      return;
    }
    const freshToken = signToken({
      uid: user.uid,
      provider: user.provider,
      ver: user.tokenVersion || 1,
      ua: computeUaHash(req),
      exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
    });
    res.json({ token: freshToken, user: toPublicUser(user) });
  });

  // Update Player Nickname (Enforces unique unused nick)
  app.patch('/api/profile/name', (req, res) => {
    const user = authenticateRequest(req);
    if (!user) {
      res.status(401).json({ error: 'Não autenticado.' });
      return;
    }
    const fmt = validateNicknameFormat(req.body?.name);
    if (!fmt.valid) {
      res.status(400).json({ error: fmt.reason || 'Nick inválido.' });
      return;
    }
    if (isNicknameTaken(fmt.cleaned, user.uid)) {
      res.status(409).json({
        error: `O nick "${fmt.cleaned}" já está em uso! Escolha outro.`,
        suggestions: suggestAvailableNicks(fmt.cleaned),
      });
      return;
    }
    user.name = fmt.cleaned;
    saveDB();
    res.json({ user: toPublicUser(user) });
  });

  // --- FRIENDS, PLAYER SEARCH BY ID OR NAME, AND SQUAD INVITES ---
  app.get('/api/friends', (req, res) => {
    const me = authenticateRequest(req);
    if (!me) {
      res.status(401).json({ error: 'Não autenticado.' });
      return;
    }
    const friendUids = Array.isArray(me.friends) ? me.friends : [];
    const incomingUids = Array.isArray(me.friendRequests) ? me.friendRequests : [];
    const friends = friendUids
      .map((fid) => db.users[fid])
      .filter((u): u is StoredUser => Boolean(u))
      .map((u) => toFriendProfile(u, me))
      .sort((a, b) => Number(b.online) - Number(a.online) || b.rankPoints - a.rankPoints);
    const incoming = incomingUids
      .map((fid) => db.users[fid])
      .filter((u): u is StoredUser => Boolean(u))
      .map((u) => toFriendProfile(u, me));
    const sent = Object.values(db.users)
      .filter((u) => u.uid !== me.uid && (u.friendRequests || []).includes(me.uid))
      .map((u) => toFriendProfile(u, me));
    res.json({ friends, incoming, sent });
  });

  app.get('/api/players/search', (req, res) => {
    const me = authenticateRequest(req);
    const rawQ = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const mapProfile = (u: StoredUser) =>
      me
        ? toFriendProfile(u, me)
        : {
            uid: u.uid,
            numericId: u.numericId || deriveNumericId(u.uid),
            name: u.name,
            avatarUrl: u.avatarUrl,
            rankPoints: u.rankPoints,
            kills: u.kills,
            booyahs: u.booyahs,
            online: isUserOnline(u.uid),
            roomCode: findRoomCodeForUser(u.uid),
            isFriend: false,
            requestSent: false,
            requestIncoming: false,
          };

    const isGhostGuest = (u: StoredUser) =>
      u.provider === 'guest' || /^Convidado_\d{4}$/i.test((u.name || '').trim());

    if (!rawQ) {
      const suggested = Object.values(db.users)
        .filter((u) => (!me || u.uid !== me.uid) && !isGhostGuest(u))
        .sort((a, b) => Number(isUserOnline(b.uid)) - Number(isUserOnline(a.uid)) || b.rankPoints - a.rankPoints)
        .slice(0, 20)
        .map(mapProfile);
      res.json({ players: suggested });
      return;
    }

    const digitsOnly = rawQ.replace(/\D/g, '');
    const nameKey = normalizeNickKey(rawQ);
    const matches = Object.values(db.users)
      .filter((u) => {
        if ((me && u.uid === me.uid) || isGhostGuest(u)) return false;
        const numId = u.numericId || deriveNumericId(u.uid);
        if (digitsOnly.length >= 1 && numId.includes(digitsOnly)) return true;
        if (nameKey && normalizeNickKey(u.name).includes(nameKey)) return true;
        if (nameKey && u.uid.toLowerCase().includes(nameKey)) return true;
        return false;
      })
      .sort((a, b) => {
        const aExact =
          (digitsOnly && (a.numericId || deriveNumericId(a.uid)) === digitsOnly) ||
          normalizeNickKey(a.name) === nameKey
            ? 1
            : 0;
        const bExact =
          (digitsOnly && (b.numericId || deriveNumericId(b.uid)) === digitsOnly) ||
          normalizeNickKey(b.name) === nameKey
            ? 1
            : 0;
        if (aExact !== bExact) return bExact - aExact;
        return Number(isUserOnline(b.uid)) - Number(isUserOnline(a.uid)) || b.rankPoints - a.rankPoints;
      })
      .slice(0, 25)
      .map(mapProfile);

    res.json({ players: matches });
  });

  app.post('/api/friends/request', (req, res) => {
    const me = authenticateRequest(req);
    if (!me) {
      res.status(401).json({ error: 'Não autenticado.' });
      return;
    }
    const targetUid = typeof req.body?.targetUid === 'string' ? req.body.targetUid.trim() : '';
    const query = typeof req.body?.query === 'string' ? req.body.query.trim() : '';

    let target: StoredUser | undefined = targetUid ? db.users[targetUid] : undefined;
    if (!target && query) {
      const digits = query.replace(/\D/g, '');
      const key = normalizeNickKey(query);
      target = Object.values(db.users).find((u) => {
        const numId = u.numericId || deriveNumericId(u.uid);
        return (digits && numId === digits) || (key && normalizeNickKey(u.name) === key);
      });
    }

    if (!target) {
      res.status(404).json({ error: 'Jogador não encontrado. Confira o ID ou o Nick exato.' });
      return;
    }
    if (target.uid === me.uid) {
      res.status(400).json({ error: 'Você não pode adicionar a si mesmo.' });
      return;
    }

    me.friends = Array.isArray(me.friends) ? me.friends : [];
    me.friendRequests = Array.isArray(me.friendRequests) ? me.friendRequests : [];
    target.friends = Array.isArray(target.friends) ? target.friends : [];
    target.friendRequests = Array.isArray(target.friendRequests) ? target.friendRequests : [];

    if (me.friends.includes(target.uid)) {
      res.json({ status: 'already_friends', target: toFriendProfile(target, me) });
      return;
    }

    // If target already requested us, auto-accept both!
    if (me.friendRequests.includes(target.uid)) {
      me.friendRequests = me.friendRequests.filter((id) => id !== target.uid);
      if (!me.friends.includes(target.uid)) me.friends.push(target.uid);
      if (!target.friends.includes(me.uid)) target.friends.push(me.uid);
      saveDB();
      sendToUser(target.uid, { type: 'friend_update', reason: 'accepted', fromName: me.name });
      res.json({ status: 'accepted', target: toFriendProfile(target, me) });
      return;
    }

    if (!target.friendRequests.includes(me.uid)) {
      target.friendRequests.push(me.uid);
      saveDB();
      sendToUser(target.uid, {
        type: 'friend_update',
        reason: 'request',
        fromName: me.name,
      });
    }
    res.json({ status: 'sent', target: toFriendProfile(target, me) });
  });

  app.post('/api/friends/respond', (req, res) => {
    const me = authenticateRequest(req);
    if (!me) {
      res.status(401).json({ error: 'Não autenticado.' });
      return;
    }
    const fromUid = typeof req.body?.fromUid === 'string' ? req.body.fromUid.trim() : '';
    const accept = Boolean(req.body?.accept);
    const sender = db.users[fromUid];
    if (!sender) {
      res.status(404).json({ error: 'Solicitação não encontrada.' });
      return;
    }

    me.friends = Array.isArray(me.friends) ? me.friends : [];
    me.friendRequests = (me.friendRequests || []).filter((id) => id !== fromUid);
    sender.friends = Array.isArray(sender.friends) ? sender.friends : [];
    sender.friendRequests = (sender.friendRequests || []).filter((id) => id !== me.uid);

    if (accept) {
      if (!me.friends.includes(fromUid)) me.friends.push(fromUid);
      if (!sender.friends.includes(me.uid)) sender.friends.push(me.uid);
      sendToUser(fromUid, { type: 'friend_update', reason: 'accepted', fromName: me.name });
    }
    saveDB();
    res.json({ ok: true, accepted: accept });
  });

  app.delete('/api/friends/:targetUid', (req, res) => {
    const me = authenticateRequest(req);
    if (!me) {
      res.status(401).json({ error: 'Não autenticado.' });
      return;
    }
    const targetUid = typeof req.params.targetUid === 'string' ? req.params.targetUid.trim() : '';
    me.friends = (me.friends || []).filter((id) => id !== targetUid);
    const target = db.users[targetUid];
    if (target) {
      target.friends = (target.friends || []).filter((id) => id !== me.uid);
      sendToUser(targetUid, { type: 'friend_update', reason: 'removed', fromName: me.name });
    }
    saveDB();
    res.json({ ok: true });
  });

  app.post('/api/friends/invite', (req, res) => {
    const me = authenticateRequest(req);
    if (!me) {
      res.status(401).json({ error: 'Não autenticado.' });
      return;
    }
    const friendUid = typeof req.body?.friendUid === 'string' ? req.body.friendUid.trim() : '';
    const roomId = typeof req.body?.roomId === 'string' ? req.body.roomId.trim() : '';
    const room = rooms.get(roomId);
    if (!room) {
      res.status(404).json({ error: 'Entre em uma sala primeiro para convidar seu amigo.' });
      return;
    }
    if (!(me.friends || []).includes(friendUid)) {
      res.status(403).json({ error: 'Este jogador não está na sua lista de amigos.' });
      return;
    }
    if (!isUserOnline(friendUid)) {
      res.status(409).json({ error: 'Seu amigo está offline no momento.' });
      return;
    }

    sendToUser(friendUid, {
      type: 'room_invite',
      invite: {
        id: `inv_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        fromUid: me.uid,
        fromName: me.name,
        fromNumericId: me.numericId || deriveNumericId(me.uid),
        roomId: room.id,
        roomCode: room.code,
        roomName: room.name,
        mode: room.mode,
        teamSize: room.teamSize,
        mapId: room.mapId,
        timestamp: Date.now(),
      },
    });
    res.json({ ok: true });
  });

  // Report Match Result (Anti-Hack timing & stat sanity validation)
  app.post('/api/match/report', (req, res) => {
    const u = authenticateRequest(req);
    if (!u) {
      res.status(401).json({ error: 'Não autenticado.' });
      return;
    }
    const now = Date.now();
    if (u.lastMatchReportAt && now - u.lastMatchReportAt < 10000) {
      res.status(429).json({ error: 'Anti-Hack: envio duplicado ou rápido demais bloqueado.' });
      return;
    }

    const mode = parseMatchMode(req.body?.mode);
    const rawKills = Number(req.body?.kills);
    const rawDamage = Number(req.body?.damageDealt);
    if (!Number.isFinite(rawKills) || !Number.isFinite(rawDamage) || rawKills < 0 || rawDamage < 0) {
      res.status(400).json({ error: 'Dados de partida inválidos.' });
      return;
    }

    const maxAllowedKills = mode === 'treinamento' ? 200 : mode === 'gladiadores' ? 20 : 60;
    const maxAllowedDmg = mode === 'treinamento' ? 80000 : mode === 'gladiadores' ? 10000 : 25000;
    if (rawKills > maxAllowedKills || rawDamage > maxAllowedDmg || (rawKills > 0 && rawDamage < rawKills * 10)) {
      res.status(403).json({ error: 'Anti-Hack: anomalia estatística detectada e bloqueada.' });
      return;
    }

    const kills = Math.max(0, Math.min(maxAllowedKills, Math.floor(rawKills)));
    const damage = Math.max(0, Math.min(maxAllowedDmg, Math.floor(rawDamage)));
    const booyah = Boolean(req.body?.booyah);
    const placement = Math.max(1, Math.min(61, Math.floor(Number(req.body?.placement) || 61)));

    u.lastMatchReportAt = now;
    if (mode !== 'treinamento') {
      u.matches += 1;
      u.kills += kills;
      u.damage += damage;
      if (booyah) u.booyahs += 1;
    }

    const previousRp = u.rankPoints;
    const rpGain =
      mode === 'treinamento'
        ? 0
        : mode === 'gladiadores'
        ? (booyah ? 32 : -10) + kills * 4
        : (booyah ? 45 : Math.max(-15, 22 - placement)) + kills * 5;
    u.rankPoints = Math.max(0, u.rankPoints + rpGain);
    saveDB();

    res.json({
      user: toPublicUser(u),
      rpDelta: rpGain,
      previousRp,
      newRp: u.rankPoints,
    });
  });

  // Returns already-cached clips on disk/memory for a persona without triggering Gemini API calls
  app.get('/api/audio/player-voice-cached', (req, res) => {
    const personaRaw = typeof req.query.persona === 'string' ? req.query.persona : 'puck';
    if (!Object.prototype.hasOwnProperty.call(PLAYER_VOICE_PERSONAS, personaRaw)) {
      res.status(400).json({ error: 'Invalid persona id.' });
      return;
    }
    const prefix = `${personaRaw}_`;
    const cached = new Set<string>();
    for (const key of playerVoiceMemCache.keys()) {
      if (key.startsWith(prefix)) {
        cached.add(key.slice(prefix.length));
      }
    }
    try {
      if (fs.existsSync(PLAYER_VOICE_DIR)) {
        for (const file of fs.readdirSync(PLAYER_VOICE_DIR)) {
          if (file.startsWith(prefix) && file.endsWith('.wav')) {
            const clip = file.slice(prefix.length, -4);
            if (Object.prototype.hasOwnProperty.call(PLAYER_VOICE_CLIPS, clip)) {
              cached.add(clip);
            }
          }
        }
      }
    } catch {
      // Ignore disk read error
    }
    const now = Date.now();
    const retryAfterSec = ttsCooldownUntil > now ? Math.ceil((ttsCooldownUntil - now) / 1000) : 0;
    res.json({
      cachedClips: Array.from(cached),
      retryAfterSec,
      ttsAvailable: Boolean(audioAi),
    });
  });

  // Server-side AI TTS Player Voice Pack (generated lazily, throttled & cached to disk)
  app.get('/api/audio/player-voice', async (req, res) => {
    const clip = typeof req.query.clip === 'string' ? req.query.clip : '';
    const personaRaw = typeof req.query.persona === 'string' ? req.query.persona : 'puck';
    const cachedOnly = req.query.cachedOnly === '1' || req.query.cachedOnly === 'true';
    if (!Object.prototype.hasOwnProperty.call(PLAYER_VOICE_CLIPS, clip)) {
      res.status(400).json({ error: 'Invalid clip id.' });
      return;
    }
    if (!Object.prototype.hasOwnProperty.call(PLAYER_VOICE_PERSONAS, personaRaw)) {
      res.status(400).json({ error: 'Invalid persona id.' });
      return;
    }
    const personaKey = personaRaw as keyof typeof PLAYER_VOICE_PERSONAS;
    const cacheKey = `${personaKey}_${clip}`;

    const memHit = playerVoiceMemCache.get(cacheKey);
    if (memHit) {
      res.type('audio/wav');
      res.setHeader('Cache-Control', 'public, max-age=31536000');
      res.send(memHit);
      return;
    }

    const diskPath = path.resolve(PLAYER_VOICE_DIR, `${cacheKey}.wav`);
    try {
      if (fs.existsSync(diskPath)) {
        const diskBuf = fs.readFileSync(diskPath);
        if (diskBuf.length > 44) {
          playerVoiceMemCache.set(cacheKey, diskBuf);
          res.type('audio/wav');
          res.setHeader('Cache-Control', 'public, max-age=31536000');
          res.send(diskBuf);
          return;
        }
      }
    } catch {
      // Proceed to generate if disk read failed
    }

    if (cachedOnly) {
      res.status(204).end();
      return;
    }

    if (!audioAi) {
      res.status(503).json({ error: 'TTS service not configured.' });
      return;
    }

    const nowMs = Date.now();
    if (nowMs < ttsCooldownUntil) {
      const retryAfterSec = Math.max(1, Math.ceil((ttsCooldownUntil - nowMs) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({ error: 'TTS rate limit active.', retryAfterSec });
      return;
    }

    let task = playerVoiceInFlight.get(cacheKey);
    if (!task) {
      task = (async () => {
        // Re-check disk inside queued task in case another call wrote it
        let resolveUpstream!: () => void;
        const prevQueue = ttsUpstreamQueue;
        ttsUpstreamQueue = new Promise<void>((r) => {
          resolveUpstream = r;
        });

        try {
          await prevQueue;
          const nowInside = Date.now();
          if (nowInside < ttsCooldownUntil) {
            return {
              buf: null,
              retryAfterSec: Math.max(1, Math.ceil((ttsCooldownUntil - nowInside) / 1000)),
            };
          }
          const sinceLast = nowInside - ttsLastUpstreamAt;
          if (sinceLast < 1400) {
            await new Promise((r) => setTimeout(r, 1400 - sinceLast));
          }
          if (Date.now() < ttsCooldownUntil) {
            return {
              buf: null,
              retryAfterSec: Math.max(1, Math.ceil((ttsCooldownUntil - Date.now()) / 1000)),
            };
          }

          ttsLastUpstreamAt = Date.now();
          const clipSpec = PLAYER_VOICE_CLIPS[clip];
          const personaSpec = PLAYER_VOICE_PERSONAS[personaKey];
          const interaction = await audioAi.interactions.create({
            model: 'gemini-3.8-flash-lite-tts',
            input: [
              {
                type: 'text',
                text: clipSpec.text,
                annotations: [
                  {
                    type: 'speech_metadata',
                    style: `${personaSpec.desc}. ${clipSpec.style}`,
                  },
                ],
              },
            ],
            response_format: { type: 'audio' },
            generation_config: {
              speech_config: [
                {
                  language: 'pt-BR',
                  voice: personaSpec.voice,
                },
              ],
            },
            store: false,
          });
          const b64 = interaction.output_audio?.data;
          if (!b64) return { buf: null };
          const wavBuf = Buffer.from(b64, 'base64');
          if (wavBuf.length <= 44) return { buf: null };
          if (!fs.existsSync(PLAYER_VOICE_DIR)) {
            fs.mkdirSync(PLAYER_VOICE_DIR, { recursive: true });
          }
          fs.writeFileSync(diskPath, wavBuf);
          playerVoiceMemCache.set(cacheKey, wavBuf);
          return { buf: wavBuf };
        } catch (err) {
          const retryMs = parseTtsRateLimitMs(err);
          if (retryMs !== null) {
            ttsCooldownUntil = Math.max(ttsCooldownUntil, Date.now() + retryMs);
            const retryAfterSec = Math.max(1, Math.ceil(retryMs / 1000));
            console.warn(
              `[TTS] Rate limit reached; cooling down for ${retryAfterSec}s (serving cached clips & local vocal synthesis meanwhile).`
            );
            return { buf: null, retryAfterSec };
          }
          console.error('Gemini TTS voice generation failed:', err);
          return { buf: null };
        } finally {
          resolveUpstream();
          playerVoiceInFlight.delete(cacheKey);
        }
      })();
      playerVoiceInFlight.set(cacheKey, task);
    }

    const result = await task;
    if (!result.buf) {
      if (result.retryAfterSec) {
        res.setHeader('Retry-After', String(result.retryAfterSec));
        res.status(429).json({
          error: 'TTS rate limit active.',
          retryAfterSec: result.retryAfterSec,
        });
        return;
      }
      res.status(502).json({ error: 'Failed to generate voice audio.' });
      return;
    }
    res.type('audio/wav');
    res.setHeader('Cache-Control', 'public, max-age=31536000');
    res.send(result.buf);
  });

  const POOL_SHORTS_VOICE_DIR = path.resolve(PLAYER_VOICE_DIR, 'pool-shorts');
  const poolShortsVoiceMemCache = new Map<string, Buffer>();
  const poolShortsVoiceInFlight = new Map<
    string,
    Promise<{ buf: Buffer | null; retryAfterSec?: number }>
  >();
  const POOL_SHORTS_NARRATION_CUES: Record<string, { text: string; style: string }> = {
    intro: {
      text: 'Quer construir uma piscina em 3D? Vem comigo!',
      style: 'Excited upbeat Brazilian YouTube Shorts narrator hook, crisp and fast under 2.2 seconds',
    },
    err1: {
      text: 'Erro um! Cavar sem marcar deixa o buraco torto e raso!',
      style: 'Playful alarmed reaction calling out a funny construction mistake, punchy under 3 seconds',
    },
    fix1: {
      text: 'O certo é usar laser e cavar fundo nas medidas exatas!',
      style: 'Confident upbeat teaching tone showing the right fix, crisp under 2.8 seconds',
    },
    err2: {
      text: 'Erro dois! Concreto sem ferro trinca inteiro!',
      style: 'Energetic surprised warning about concrete cracking, punchy under 2.5 seconds',
    },
    fix2: {
      text: 'Coloca brita e armação de aço completa pra segurar a pressão!',
      style: 'Enthusiastic fast educational delivery, clear Brazilian Portuguese under 3.6 seconds',
    },
    err3: {
      text: 'Erro três! Esqueceu os canos e o ralo de fundo!',
      style: 'Playful shocked Shorts narrator tone, crisp under 2.8 seconds',
    },
    fix3: {
      text: 'No raio-x: ralo, skimmer, bomba e retorno ligados certinho!',
      style: 'Lively clear explainer tone pointing at an X-ray plumbing diagram, under 3.8 seconds',
    },
    err4: {
      text: 'Erro quatro! Sem impermeabilizar, vazou tudo na terra!',
      style: 'Animated urgent funny reaction watching water leak away, under 3.2 seconds',
    },
    fix4: {
      text: 'Manta azul e pastilha cerâmica: vedação cem por cento!',
      style: 'Satisfied upbeat tone showing perfect waterproofing, under 3.3 seconds',
    },
    err5: {
      text: 'Erro cinco! Piso liso demais é escorregão garantido!',
      style: 'Funny playful warning as the worker slips on marble, under 3.2 seconds',
    },
    fix5: {
      text: 'Troca por deck antiderrapante e escada de inox!',
      style: 'Confident cheerful narrator presenting a safe upgrade, under 3 seconds',
    },
    err6: {
      text: 'Erro seis! Desligou o filtro e a água virou pântano!',
      style: 'Comedic disgusted reaction seeing green swamp water, under 3.2 seconds',
    },
    fix6: {
      text: 'Ligou a bomba: água cristalina na hora!',
      style: 'Triumphant excited reveal tone, bright and crisp under 2.6 seconds',
    },
    reveal: {
      text: 'LEDs acesos, pôr do sol e prancha pronta!',
      style: 'Hyped cinematic reveal voice for the sunset pool finale, under 2.8 seconds',
    },
    finale: {
      text: 'Piscina dos sonhos pronta! Curte e bora construir!',
      style: 'Joyful celebratory Shorts outro call-to-action, energetic under 3 seconds',
    },
  };

  // Server-side Kael narration TTS for the 3D Pool Construction Shorts (cached to disk & throttled)
  app.get('/api/audio/pool-shorts-narration', async (req, res) => {
    const cue = typeof req.query.cue === 'string' ? req.query.cue : '';
    if (!Object.prototype.hasOwnProperty.call(POOL_SHORTS_NARRATION_CUES, cue)) {
      res.status(400).json({ error: 'Invalid cue id.' });
      return;
    }

    const memHit = poolShortsVoiceMemCache.get(cue);
    if (memHit) {
      res.type('audio/wav');
      res.setHeader('Cache-Control', 'public, max-age=31536000');
      res.send(memHit);
      return;
    }

    const diskPath = path.resolve(POOL_SHORTS_VOICE_DIR, `${cue}.wav`);
    try {
      if (fs.existsSync(diskPath)) {
        const diskBuf = fs.readFileSync(diskPath);
        if (diskBuf.length > 44) {
          poolShortsVoiceMemCache.set(cue, diskBuf);
          res.type('audio/wav');
          res.setHeader('Cache-Control', 'public, max-age=31536000');
          res.send(diskBuf);
          return;
        }
      }
    } catch {
      // Proceed to generate if disk read failed
    }

    if (!audioAi) {
      res.status(503).json({ error: 'TTS service not configured.' });
      return;
    }

    const nowMs = Date.now();
    if (nowMs < ttsCooldownUntil) {
      const retryAfterSec = Math.max(1, Math.ceil((ttsCooldownUntil - nowMs) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({ error: 'TTS rate limit active.', retryAfterSec });
      return;
    }

    let task = poolShortsVoiceInFlight.get(cue);
    if (!task) {
      task = (async () => {
        let resolveUpstream!: () => void;
        const prevQueue = ttsUpstreamQueue;
        ttsUpstreamQueue = new Promise<void>((r) => {
          resolveUpstream = r;
        });

        try {
          await prevQueue;
          const nowInside = Date.now();
          if (nowInside < ttsCooldownUntil) {
            return {
              buf: null,
              retryAfterSec: Math.max(1, Math.ceil((ttsCooldownUntil - nowInside) / 1000)),
            };
          }
          const sinceLast = nowInside - ttsLastUpstreamAt;
          if (sinceLast < 1400) {
            await new Promise((r) => setTimeout(r, 1400 - sinceLast));
          }
          if (Date.now() < ttsCooldownUntil) {
            return {
              buf: null,
              retryAfterSec: Math.max(1, Math.ceil((ttsCooldownUntil - Date.now()) / 1000)),
            };
          }

          ttsLastUpstreamAt = Date.now();
          const cueSpec = POOL_SHORTS_NARRATION_CUES[cue];
          const kaelPersona = PLAYER_VOICE_PERSONAS.kael;
          const interaction = await audioAi.interactions.create({
            model: 'gemini-3.8-flash-lite-tts',
            input: [
              {
                type: 'text',
                text: cueSpec.text,
                annotations: [
                  {
                    type: 'speech_metadata',
                    style: `${kaelPersona.desc}. ${cueSpec.style}`,
                  },
                ],
              },
            ],
            response_format: { type: 'audio' },
            generation_config: {
              speech_config: [
                {
                  language: 'pt-BR',
                  voice: kaelPersona.voice,
                },
              ],
            },
            store: false,
          });
          const b64 = interaction.output_audio?.data;
          if (!b64) return { buf: null };
          const wavBuf = Buffer.from(b64, 'base64');
          if (wavBuf.length <= 44) return { buf: null };
          if (!fs.existsSync(POOL_SHORTS_VOICE_DIR)) {
            fs.mkdirSync(POOL_SHORTS_VOICE_DIR, { recursive: true });
          }
          fs.writeFileSync(diskPath, wavBuf);
          poolShortsVoiceMemCache.set(cue, wavBuf);
          return { buf: wavBuf };
        } catch (err) {
          const retryMs = parseTtsRateLimitMs(err);
          if (retryMs !== null) {
            ttsCooldownUntil = Math.max(ttsCooldownUntil, Date.now() + retryMs);
            const retryAfterSec = Math.max(1, Math.ceil(retryMs / 1000));
            console.warn(
              `[TTS] Rate limit reached for Pool Shorts narration; cooling down for ${retryAfterSec}s.`
            );
            return { buf: null, retryAfterSec };
          }
          console.error('Gemini TTS Pool Shorts narration failed:', err);
          return { buf: null };
        } finally {
          resolveUpstream();
          poolShortsVoiceInFlight.delete(cue);
        }
      })();
      poolShortsVoiceInFlight.set(cue, task);
    }

    const result = await task;
    if (!result.buf) {
      if (result.retryAfterSec) {
        res.setHeader('Retry-After', String(result.retryAfterSec));
        res.status(429).json({
          error: 'TTS rate limit active.',
          retryAfterSec: result.retryAfterSec,
        });
        return;
      }
      res.status(502).json({ error: 'Failed to generate narration audio.' });
      return;
    }
    res.type('audio/wav');
    res.setHeader('Cache-Control', 'public, max-age=31536000');
    res.send(result.buf);
  });

  // Server-side expressive multi-character TTS for Toon 3D Shorts (codes 2, 3, 4, 5)
  const TOON_SHORTS_VOICE_DIR = path.resolve(PLAYER_VOICE_DIR, 'toon-shorts');
  const toonShortsVoiceMemCache = new Map<string, Buffer>();
  const toonShortsVoiceInFlight = new Map<string, Promise<{ buf: Buffer | null; retryAfterSec?: number }>>();

  const TOON_SHORTS_VOICE_CAST: Record<string, { voice: string; desc: string }> = {
    kael: {
      voice: 'Puck',
      desc: 'Energetic charismatic young Brazilian male creator with bright expressive acting, fast viral Shorts rhythm, natural emotion, speaking Brazilian Portuguese',
    },
    mira: {
      voice: 'Kore',
      desc: 'Animated lively expressive young Brazilian female co-host with playful reactions, genuine surprise and joy, speaking Brazilian Portuguese',
    },
    elgato: {
      voice: 'Algenib',
      desc: 'Dramatic mysterious mischievous Brazilian male cat-streamer with expressive theatrical flair and humor, speaking Brazilian Portuguese',
    },
    prof: {
      voice: 'Orus',
      desc: 'Passionate enthusiastic Brazilian science communicator amazed by nature discoveries, clear warm energetic tone, speaking Brazilian Portuguese',
    },
    narrator: {
      voice: 'Charon',
      desc: 'Cinematic suspenseful Brazilian storyteller pulling listeners into a mystery with rich emotional pacing, speaking Brazilian Portuguese',
    },
  };

  const TOON_SHORTS_VOICE_CUES: Record<string, { speaker: string; text: string; style: string }> = {
    // Episode 2: Casa na Árvore 3D
    't2-c1': { speaker: 'kael', text: 'Para tudo! Nunca pregue sua casa na árvore direto no tronco!', style: 'Urgent high-energy viral hook, shocked warning tone, punchy opening' },
    't2-c2': { speaker: 'mira', text: 'Ai meu Deus! Com um vento forte, tudo entorta e despenca!', style: 'Panicked gasping reaction, funny cartoon alarm, rapid pacing' },
    't2-c3': { speaker: 'kael', text: 'O segredo é usar abraçadeiras de aço e vigas inclinadas em formato de X!', style: 'Confident proud eureka reveal, upbeat teaching energy' },
    't2-c4': { speaker: 'kael', text: 'Agora encaixe as tábuas do deck bem niveladas e firmes!', style: 'Cheerful satisfied builder tone, crisp rhythm' },
    't2-c5': { speaker: 'mira', text: 'Eita! Se fechar tudo sem janela, vai virar uma caixa quente e escura!', style: 'Exasperated amused complaint, expressive rise in pitch' },
    't2-c6': { speaker: 'kael', text: 'Suba paredes leves com janelões abertos pra entrar sol e brisa!', style: 'Bright joyful inspiring reveal, big smile in voice' },
    't2-c7': { speaker: 'mira', text: 'Ah não! Telhado reto acumula chuva e vaza tudo lá dentro!', style: 'Disappointed comical groan, warning emphasis' },
    't2-c8': { speaker: 'kael', text: 'Faça um telhado inclinado com claraboia no topo: zero goteira!', style: 'Triumphant snappy problem-solver tone' },
    't2-c9': { speaker: 'mira', text: 'Socorro, escada de corda balança demais na subida!', style: 'Playful dizzy panic, bouncy comedic delivery' },
    't2-c10': { speaker: 'kael', text: 'Coloque uma escada de madeira com corrimão e lanternas quentes na varanda!', style: 'Warm cozy excited reveal' },
    't2-c11': { speaker: 'mira', text: 'Uau! Olha só essa casa na árvore pronta! Ficou igual filme!', style: 'Amazed delighted celebration, sparkling excitement' },
    't2-c12': { speaker: 'kael', text: 'Curtiu? Então digita os códigos três, quatro e cinco pra ver os próximos!', style: 'Hyped friendly outro CTA, big energy' },
    // Episode 3: 3 Segredos do Oceano & Céu
    't3-c1': { speaker: 'prof', text: 'Espera aí! Sabia que a água do mar não é azul de verdade? Nem o céu!', style: 'Mind-blowing curious hook, dramatic intrigued whisper then excitement' },
    't3-c2': { speaker: 'prof', text: 'A luz do Sol parece branca, mas guarda todas as cores do arco-íris!', style: 'Wonder-filled enthusiastic explanation' },
    't3-c3': { speaker: 'mira', text: 'Que louco! Quando bate no ar, o azul se espalha dez vezes mais e pinta todo o céu!', style: 'Genuinely amazed bright discovery tone' },
    't3-c4': { speaker: 'mira', text: 'Agora a pergunta mais insana: quem colocou tanto sal dentro do mar?', style: 'Playful curious suspenseful question' },
    't3-c5': { speaker: 'prof', text: 'A chuva lava pedacinhos de minerais das montanhas e os rios levam tudo pro mar!', style: 'Fascinated animated storytelling pace' },
    't3-c6': { speaker: 'prof', text: 'O sol puxa só a água pura pras nuvens, deixando o sal preso há bilhões de anos!', style: 'Big eureka reveal, smiling awe' },
    't3-c7': { speaker: 'mira', text: 'Segura firme! Estamos descendo onze quilômetros até o fundo mais escuro da Terra!', style: 'Thrilled adventurous gasp, hushed wonder' },
    't3-c8': { speaker: 'prof', text: 'A pressão lá embaixo esmagaria um carro! Igual cem elefantes em cima de você!', style: 'Dramatic awestruck intensity, wide-eyed emphasis' },
    't3-c9': { speaker: 'mira', text: 'Olha que incrível! Mesmo no breu total, esses peixes criam a própria luz!', style: 'Spellbound delighted gasp, magical finale' },
    // Episode 4: O Mistério da Ilha Relógio
    't4-c1': { speaker: 'narrator', text: 'Ninguém acreditava... mas todo dia às três da manhã, essa ilha congelava o tempo.', style: 'Atmospheric spine-tingling mystery hook, measured suspense' },
    't4-c2': { speaker: 'kael', text: 'Que silêncio... as lanternas travaram no ar e até o vento parou.', style: 'Hushed tense awestruck whisper' },
    't4-c3': { speaker: 'kael', text: 'Espera... eu ouvi passos rápidos bem atrás da fonte antiga!', style: 'Startled alert tension, quick breath' },
    't4-c4': { speaker: 'elgato', text: 'Psiu! Não olha pro relógio ainda, Kael! Ele sente quando a gente olha!', style: 'Urgent theatrical mischievous whisper, dramatic mystery' },
    't4-c5': { speaker: 'narrator', text: 'De repente, as engrenagens gigantes da torre travaram com um estrondo!', style: 'Big dramatic climax beat, booming cinematic delivery' },
    't4-c6': { speaker: 'elgato', text: 'Toma a engrenagem de ouro! Só você consegue girar ela de volta antes da badalada!', style: 'Passionate heroic urgent handoff' },
    't4-c7': { speaker: 'kael', text: 'Espera... o relógio não tava parado! Ele tá voltando pro passado!', style: 'Jaw-dropped plot twist shock, rising amazed exclamation' },
    't4-c8': { speaker: 'narrator', text: 'O céu virou dourado, as lanternas subiram e um portal mágico rasgou a praça!', style: 'Sweeping epic cinematic wonder' },
    't4-c9': { speaker: 'elgato', text: 'Eu sabia! Cada noite escondia a porta secreta pra uma nova ilha!', style: 'Triumphant laughing excitement, full charisma' },
    't4-c10': { speaker: 'kael', text: 'Quer a parte dois dentro do portal? Explora os códigos dois, três, quatro e cinco!', style: 'Energetic hyped cliffhanger outro' },
    // Episode 5: Bunker Subterrâneo Secreto
    't5-c1': { speaker: 'kael', text: 'Quer esconder uma base secreta invisível bem debaixo do seu quintal?', style: 'Excited conspiratorial viral hook, upbeat energy' },
    't5-c2': { speaker: 'mira', text: 'Ah não! Porta de ferro brilhando na grama? Todo mundo vai achar na hora!', style: 'Teasing shocked comedic reaction' },
    't5-c3': { speaker: 'kael', text: 'E se cavar só na terra, a primeira chuva forte transforma sua base numa piscina de lama!', style: 'Dramatic warning grimace, expressive emphasis' },
    't5-c4': { speaker: 'kael', text: 'A solução é parede grossa de concreto e camada de brita com bomba de dreno embaixo!', style: 'Smart confident pro-tip reveal' },
    't5-c5': { speaker: 'mira', text: 'Para tudo! E o ar pra respirar? Desse jeito fechado ninguém aguenta!', style: 'Startled breathless panic, funny alert' },
    't5-c6': { speaker: 'kael', text: 'Puxe um cano de ventilação até em cima, disfarçado dentro de uma pedra falsa!', style: 'Clever grinning genius reveal' },
    't5-c7': { speaker: 'kael', text: 'Instale tampa camuflada com pistão, porta travada e escada firme pro subsolo!', style: 'Upbeat rapid crafting montage energy' },
    't5-c8': { speaker: 'mira', text: 'Ai que sonho! Piso de madeira, PC gamer, cama macia e luzinha quente!', style: 'Delighted cozy thrilled admiration' },
    't5-c9': { speaker: 'kael', text: 'E pra fechar com chave de ouro: um periscópio secreto pra vigiar tudo lá fora!', style: 'Triumphant playful victorious finale' },
  };

  app.get('/api/audio/toon-shorts-voice', async (req, res) => {
    const cue = typeof req.query.cue === 'string' ? req.query.cue : '';
    if (!Object.prototype.hasOwnProperty.call(TOON_SHORTS_VOICE_CUES, cue)) {
      res.status(400).json({ error: 'Invalid toon cue id.' });
      return;
    }

    const memHit = toonShortsVoiceMemCache.get(cue);
    if (memHit) {
      res.type('audio/wav');
      res.setHeader('Cache-Control', 'public, max-age=31536000');
      res.send(memHit);
      return;
    }

    const diskPath = path.resolve(TOON_SHORTS_VOICE_DIR, `${cue}.wav`);
    try {
      if (fs.existsSync(diskPath)) {
        const diskBuf = fs.readFileSync(diskPath);
        if (diskBuf.length > 44) {
          toonShortsVoiceMemCache.set(cue, diskBuf);
          res.type('audio/wav');
          res.setHeader('Cache-Control', 'public, max-age=31536000');
          res.send(diskBuf);
          return;
        }
      }
    } catch {
      // Proceed to synthesize
    }

    if (!audioAi) {
      res.status(503).json({ error: 'TTS service not configured.' });
      return;
    }

    const nowMs = Date.now();
    if (nowMs < ttsCooldownUntil) {
      const retryAfterSec = Math.max(1, Math.ceil((ttsCooldownUntil - nowMs) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({ error: 'TTS rate limit active.', retryAfterSec });
      return;
    }

    let task = toonShortsVoiceInFlight.get(cue);
    if (!task) {
      task = (async () => {
        let resolveUpstream!: () => void;
        const prevQueue = ttsUpstreamQueue;
        ttsUpstreamQueue = new Promise<void>((r) => {
          resolveUpstream = r;
        });

        try {
          await prevQueue;
          const nowInside = Date.now();
          if (nowInside < ttsCooldownUntil) {
            return {
              buf: null,
              retryAfterSec: Math.max(1, Math.ceil((ttsCooldownUntil - nowInside) / 1000)),
            };
          }
          const sinceLast = nowInside - ttsLastUpstreamAt;
          if (sinceLast < 1400) {
            await new Promise((r) => setTimeout(r, 1400 - sinceLast));
          }
          if (Date.now() < ttsCooldownUntil) {
            return {
              buf: null,
              retryAfterSec: Math.max(1, Math.ceil((ttsCooldownUntil - Date.now()) / 1000)),
            };
          }

          ttsLastUpstreamAt = Date.now();
          const cueSpec = TOON_SHORTS_VOICE_CUES[cue];
          const persona = TOON_SHORTS_VOICE_CAST[cueSpec.speaker] || TOON_SHORTS_VOICE_CAST.kael;
          const interaction = await audioAi.interactions.create({
            model: 'gemini-3.8-flash-lite-tts',
            input: [
              {
                type: 'text',
                text: cueSpec.text,
                annotations: [
                  {
                    type: 'speech_metadata',
                    style: `${persona.desc}. ${cueSpec.style}`,
                  },
                ],
              },
            ],
            response_format: { type: 'audio' },
            generation_config: {
              speech_config: [
                {
                  language: 'pt-BR',
                  voice: persona.voice,
                },
              ],
            },
            store: false,
          });
          const b64 = interaction.output_audio?.data;
          if (!b64) return { buf: null };
          const wavBuf = Buffer.from(b64, 'base64');
          if (wavBuf.length <= 44) return { buf: null };
          if (!fs.existsSync(TOON_SHORTS_VOICE_DIR)) {
            fs.mkdirSync(TOON_SHORTS_VOICE_DIR, { recursive: true });
          }
          fs.writeFileSync(diskPath, wavBuf);
          toonShortsVoiceMemCache.set(cue, wavBuf);
          return { buf: wavBuf };
        } catch (err) {
          const retryMs = parseTtsRateLimitMs(err);
          if (retryMs !== null) {
            ttsCooldownUntil = Math.max(ttsCooldownUntil, Date.now() + retryMs);
            const retryAfterSec = Math.max(1, Math.ceil(retryMs / 1000));
            console.warn(`[TTS] Rate limit reached for Toon Shorts voice; cooling down for ${retryAfterSec}s.`);
            return { buf: null, retryAfterSec };
          }
          console.error('Gemini TTS Toon Shorts voice failed:', err);
          return { buf: null };
        } finally {
          resolveUpstream();
          toonShortsVoiceInFlight.delete(cue);
        }
      })();
      toonShortsVoiceInFlight.set(cue, task);
    }

    const result = await task;
    if (!result.buf) {
      if (result.retryAfterSec) {
        res.setHeader('Retry-After', String(result.retryAfterSec));
        res.status(429).json({
          error: 'TTS rate limit active.',
          retryAfterSec: result.retryAfterSec,
        });
        return;
      }
      res.status(502).json({ error: 'Failed to generate toon voice audio.' });
      return;
    }
    res.type('audio/wav');
    res.setHeader('Cache-Control', 'public, max-age=31536000');
    res.send(result.buf);
  });

  // Global Ranking Leaderboard
  app.get('/api/leaderboard', (_req, res) => {
    const top = Object.values(db.users)
      .filter((u) => u.provider !== 'guest' && !/^Convidado_\d{4}$/i.test((u.name || '').trim()))
      .sort((a, b) => b.rankPoints - a.rankPoints || b.kills - a.kills)
      .slice(0, 20)
      .map((u) => ({
        uid: u.uid,
        numericId: u.numericId || deriveNumericId(u.uid),
        name: u.name,
        provider: u.provider,
        avatarUrl: u.avatarUrl,
        kills: u.kills,
        booyahs: u.booyahs,
        matches: u.matches,
        rankPoints: u.rankPoints,
      }));
    res.json({ leaderboard: top });
  });

  // List Online Rooms
  app.get('/api/rooms', (_req, res) => {
    const list = Array.from(rooms.values()).map(serializeRoomSummary);
    res.json({ rooms: list });
  });

  // Create Online Room
  app.post('/api/rooms', (req, res) => {
    const authedUser = authenticateRequest(req);
    if (!authedUser) {
      res.status(401).json({ error: 'Faça login para criar uma sala.' });
      return;
    }

    const mode = parseMatchMode(req.body?.mode);
    const teamSize = parseTeamSize(req.body?.teamSize);
    const mapId =
      req.body?.mapId === 'bermuda'
        ? 'bermuda'
        : req.body?.mapId === 'laguna'
        ? 'laguna'
        : 'bermuda2';
    const difficulty =
      req.body?.difficulty === 'recruta' || req.body?.difficulty === 'mestre'
        ? req.body.difficulty
        : 'veterano';
    const name = sanitizeRoomTitle(req.body?.name, `Sala de ${authedUser.name}`);
    const code = crypto.randomBytes(3).toString('hex').toUpperCase();
    const id = `room_${code}`;

    const room: OnlineRoom = {
      id,
      code,
      name,
      mode,
      teamSize,
      difficulty,
      mapId,
      noBots: Boolean(req.body?.noBots),
      status: 'waiting',
      isPublic: Boolean(req.body?.isPublic ?? true),
      hostUid: authedUser.uid,
      planeAngle: Math.random() * Math.PI * 2,
      zoneSeed: Math.floor(Math.random() * 100000),
      matchStartedAt: 0,
      players: new Map(),
      chat: [],
      ...createEmptyRoomMatchState(),
    };
    rooms.set(id, room);

    res.json({ room: serializeRoomSummary(room) });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  const vacatePlayerFromVehicles = (room: OnlineRoom, uid: string) => {
    for (const v of room.vehicles.values()) {
      let changed = false;
      for (let s = 0; s < 4; s++) {
        if (v.seats[s] === uid) {
          v.seats[s] = null;
          if (s === 0) v.speed = 0;
          changed = true;
        }
      }
      if (changed) {
        broadcastRoom(room, { type: 'vehicle_sync', vehicle: v });
      }
    }
    const p = room.players.get(uid);
    if (p) {
      p.vehicleId = null;
      p.seatIndex = null;
    }
  };

  wss.on('connection', (ws) => {
    let authedUid: string | null = null;
    let currentRoom: OnlineRoom | null = null;

    const recordAntiCheatStrike = (player: RoomPlayer, reason: string) => {
      player.antiCheatStrikes += 1;
      if (player.antiCheatStrikes >= 5) {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'anti_cheat_kick', reason }));
        }
        leaveCurrentRoom();
        ws.close();
      }
    };

    const leaveCurrentRoom = () => {
      if (!currentRoom || !authedUid) return;
      vacatePlayerFromVehicles(currentRoom, authedUid);
      currentRoom.players.delete(authedUid);
      if (currentRoom.hostUid === authedUid) {
        const nextHost = currentRoom.players.keys().next().value || null;
        currentRoom.hostUid = nextHost;
      }
      if (currentRoom.botHostUid === authedUid) {
        const nextBotHost = currentRoom.players.keys().next().value || null;
        currentRoom.botHostUid = nextBotHost;
        if (currentRoom.status === 'playing' && nextBotHost) {
          broadcastRoom(currentRoom, { type: 'bot_host_changed', botHostUid: nextBotHost });
        }
      }
      broadcastRoom(currentRoom, {
        type: 'room_update',
        room: serializeRoomDetail(currentRoom),
      });
      broadcastRoom(currentRoom, {
        type: 'remote_leave',
        uid: authedUid,
      });

      if (currentRoom.players.size === 0) {
        if (
          currentRoom.isPublic &&
          (currentRoom.id === 'br-bermuda2-1' ||
            currentRoom.id === 'br-bermuda-1' ||
            currentRoom.id === 'br-laguna-1' ||
            currentRoom.id === 'br-blitz-1' ||
            currentRoom.id === 'br-glad-1' ||
            currentRoom.id === 'br-treino-1')
        ) {
          currentRoom.status = 'waiting';
          currentRoom.planeAngle = Math.random() * Math.PI * 2;
          currentRoom.zoneSeed = Math.floor(Math.random() * 100000);
          resetRoomMatchState(currentRoom);
        } else {
          rooms.delete(currentRoom.id);
        }
      }
      currentRoom = null;
    };

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString('utf-8')) as Record<string, unknown>;
      } catch {
        return;
      }

      if (msg.type === 'auth') {
        const token = typeof msg.token === 'string' ? msg.token : '';
        const payload = verifyToken(token);
        if (!payload || !db.users[payload.uid]) {
          ws.send(JSON.stringify({ type: 'auth_error', error: 'Sessão inválida ou expirada.' }));
          ws.close();
          return;
        }
        authedUid = payload.uid;
        registerOnlineSocket(authedUid, ws);
        ws.send(JSON.stringify({ type: 'auth_ok', uid: authedUid }));
        return;
      }

      if (!authedUid || !db.users[authedUid]) return;
      const user = db.users[authedUid];

      // Re-validate tokenVersion on active connection to kick hijacked sessions
      if (msg.type === 'join_room') {
        const roomKey = typeof msg.roomId === 'string' ? msg.roomId.trim() : '';
        let targetRoom = rooms.get(roomKey);
        if (!targetRoom) {
          for (const r of rooms.values()) {
            if (r.code.toUpperCase() === roomKey.toUpperCase()) {
              targetRoom = r;
              break;
            }
          }
        }
        if (!targetRoom) {
          ws.send(JSON.stringify({ type: 'room_error', error: 'Sala não encontrada.' }));
          return;
        }

        leaveCurrentRoom();
        currentRoom = targetRoom;
        if (!currentRoom.hostUid) currentRoom.hostUid = authedUid;

        const now = Date.now();
        const player: RoomPlayer = {
          uid: authedUid,
          name: user.name,
          provider: user.provider,
          characterId: typeof msg.characterId === 'string' ? msg.characterId : 'kael',
          weaponId: typeof msg.weaponId === 'string' ? msg.weaponId : 'm4a1',
          skinId: typeof msg.skinId === 'string' ? msg.skinId : 'default',
          ready: true,
          ws,
          x: 0,
          y: 84,
          z: 0,
          yaw: 0,
          pitch: 0,
          phase: 'plane',
          hp: 200,
          alive: true,
          crouching: false,
          prone: false,
          downed: false,
          aiming: false,
          speed: 0,
          emoteId: null,
          emoteTime: 0,
          vestLv: 0,
          helmetLv: 0,
          backpackLv: 0,
          vehicleId: null,
          seatIndex: null,
          cabinX: 0,
          cabinY: 0,
          cabinZ: -5.5,
          kills: 0,
          lastStateAt: now,
          lastFireAt: 0,
          lastHitAt: 0,
          lastChatAt: 0,
          antiCheatStrikes: 0,
        };
        currentRoom.players.set(authedUid, player);

        ws.send(
          JSON.stringify({
            type: 'room_joined',
            room: serializeRoomDetail(currentRoom),
          })
        );
        broadcastRoom(
          currentRoom,
          { type: 'room_update', room: serializeRoomDetail(currentRoom) },
          authedUid
        );

        if (currentRoom.status === 'playing') {
          if (!currentRoom.botHostUid || !currentRoom.players.has(currentRoom.botHostUid)) {
            currentRoom.botHostUid = currentRoom.hostUid || authedUid;
          }
          ws.send(
            JSON.stringify({
              type: 'match_started',
              mode: currentRoom.mode,
              teamSize: currentRoom.teamSize,
              difficulty: currentRoom.difficulty,
              mapId: currentRoom.mapId,
              noBots: Boolean(currentRoom.noBots),
              hostUid: currentRoom.hostUid,
              botHostUid: currentRoom.botHostUid,
              planeAngle: currentRoom.planeAngle,
              zoneSeed: currentRoom.zoneSeed,
              players: Array.from(currentRoom.players.values()).map((p) => ({
                uid: p.uid,
                name: p.name,
                characterId: p.characterId,
                weaponId: p.weaponId,
                skinId: p.skinId,
              })),
            })
          );
          for (const existing of currentRoom.players.values()) {
            if (existing.uid === authedUid) continue;
            ws.send(
              JSON.stringify({
                type: 'remote_state',
                uid: existing.uid,
                name: existing.name,
                characterId: existing.characterId,
                x: existing.x,
                y: existing.y,
                z: existing.z,
                yaw: existing.yaw,
                pitch: existing.pitch,
                phase: existing.phase,
                weaponId: existing.weaponId,
                skinId: existing.skinId,
                crouching: existing.crouching,
                prone: Boolean(existing.prone),
                downed: Boolean(existing.downed),
                aiming: existing.aiming,
                speed: existing.speed,
                alive: existing.alive,
                hp: existing.hp,
                emoteId: existing.emoteId,
                emoteTime: existing.emoteTime,
                vestLv: existing.vestLv,
                helmetLv: existing.helmetLv,
                backpackLv: existing.backpackLv,
                vehicleId: existing.vehicleId,
                seatIndex: existing.seatIndex,
                cabinX: existing.cabinX,
                cabinY: existing.cabinY,
                cabinZ: existing.cabinZ,
              })
            );
          }
          if (currentRoom.bots.size > 0) {
            ws.send(JSON.stringify({ type: 'bots_sync', bots: Array.from(currentRoom.bots.values()) }));
          }
          for (const v of currentRoom.vehicles.values()) {
            ws.send(JSON.stringify({ type: 'vehicle_sync', vehicle: v }));
          }
          for (const g of currentRoom.glooWalls) {
            ws.send(JSON.stringify({ type: 'remote_gloo', ...g }));
          }
          for (const piece of currentRoom.builds.values()) {
            ws.send(JSON.stringify({ type: 'build_place', piece }));
          }
          for (const sv of currentRoom.sandboxVehicles.values()) {
            ws.send(JSON.stringify({ type: 'sandbox_vehicle_spawn', vehicle: sv }));
          }
          for (const sb of currentRoom.sandboxBuildings.values()) {
            ws.send(JSON.stringify({ type: 'sandbox_building_spawn', building: sb }));
          }
          for (const sr of currentRoom.sandboxRamps.values()) {
            ws.send(JSON.stringify({ type: 'sandbox_ramp_spawn', ramp: sr }));
          }
          for (const items of currentRoom.sandboxBarrelBatches) {
            ws.send(JSON.stringify({ type: 'sandbox_barrels_spawn', items }));
          }
          for (const lid of currentRoom.lootedIds) {
            ws.send(JSON.stringify({ type: 'remote_loot_pickup', lootId: lid }));
          }
          for (const ad of currentRoom.airdrops) {
            ws.send(JSON.stringify({ type: 'airdrop_spawn', ...ad }));
          }
          for (const aid of currentRoom.lootedAirdrops) {
            ws.send(JSON.stringify({ type: 'airdrop_looted', id: aid }));
          }
          for (const bid of currentRoom.explodedBarrels) {
            ws.send(JSON.stringify({ type: 'barrel_exploded', id: bid }));
          }
        }
        return;
      }

      if (!currentRoom) return;

      if (msg.type === 'leave_room') {
        leaveCurrentRoom();
        ws.send(JSON.stringify({ type: 'room_left' }));
        return;
      }

      if (msg.type === 'update_loadout') {
        const me = currentRoom.players.get(authedUid);
        if (!me) return;
        if (typeof msg.characterId === 'string') me.characterId = msg.characterId;
        if (typeof msg.weaponId === 'string') me.weaponId = msg.weaponId;
        if (typeof msg.skinId === 'string') me.skinId = msg.skinId;
        broadcastRoom(currentRoom, { type: 'room_update', room: serializeRoomDetail(currentRoom) });
        return;
      }

      if (msg.type === 'chat') {
        const me = currentRoom.players.get(authedUid);
        if (!me) return;
        const now = Date.now();
        if (now - me.lastChatAt < 650) return; // Anti-spam chat rate limit
        me.lastChatAt = now;

        const rawText = typeof msg.text === 'string' ? msg.text.trim().slice(0, 140) : '';
        if (!rawText) return;
        const entry: ChatMessage = {
          id: `c_${Date.now()}_${Math.random()}`,
          sender: user.name,
          text: rawText,
          timestamp: now,
        };
        currentRoom.chat.push(entry);
        if (currentRoom.chat.length > 40) currentRoom.chat.shift();
        broadcastRoom(currentRoom, { type: 'chat_msg', message: entry });
        return;
      }

      if (msg.type === 'lobby_emote') {
        const emoteId = typeof msg.emoteId === 'string' ? msg.emoteId.slice(0, 24) : '';
        if (!emoteId) return;
        broadcastRoom(currentRoom, { type: 'remote_lobby_emote', uid: authedUid, emoteId }, authedUid);
        return;
      }

      if (msg.type === 'update_room_settings') {
        if (msg.mode !== undefined) currentRoom.mode = parseMatchMode(msg.mode);
        if (msg.teamSize !== undefined) currentRoom.teamSize = parseTeamSize(msg.teamSize);
        if (msg.difficulty === 'recruta' || msg.difficulty === 'veterano' || msg.difficulty === 'mestre') {
          currentRoom.difficulty = msg.difficulty;
        }
        if (
          msg.mapId === 'bermuda2' ||
          msg.mapId === 'bermuda' ||
          msg.mapId === 'laguna'
        ) {
          currentRoom.mapId = msg.mapId;
        }
        if (typeof msg.noBots === 'boolean') {
          currentRoom.noBots = msg.noBots;
        }
        broadcastRoom(currentRoom, { type: 'room_update', room: serializeRoomDetail(currentRoom) });
        return;
      }

      if (msg.type === 'start_match') {
        if (currentRoom.status === 'playing') return;
        if (currentRoom.noBots) {
          const count = currentRoom.players.size;
          let errMsg: string | null = null;
          if (currentRoom.mode === 'gladiadores' || currentRoom.teamSize === 'solo') {
            if (count < 2) {
              errMsg = 'Modo Sem Bots precisa de pelo menos 2 jogadores na sala para começar!';
            }
          } else if (currentRoom.mode === 'treinamento') {
            if (count < 2) {
              errMsg = 'Treino Sem Bots precisa de pelo menos 2 jogadores na sala (ou desative Sem Bots).';
            }
          } else if (currentRoom.teamSize === 'duo') {
            if (count < 3) {
              errMsg = 'Duo Sem Bots precisa de 3+ jogadores. Use Solo ou Gladiadores para x1 com seu amigo!';
            }
          } else if (currentRoom.teamSize === 'squad') {
            if (count < 5) {
              errMsg = 'Squad Sem Bots precisa de 5+ jogadores. Use Solo ou Gladiadores para x1 com seu amigo!';
            }
          }
          if (errMsg) {
            ws.send(JSON.stringify({ type: 'room_error', error: errMsg }));
            return;
          }
        }
        currentRoom.status = 'playing';
        currentRoom.planeAngle = Math.random() * Math.PI * 2;
        currentRoom.zoneSeed = Math.floor(Math.random() * 100000);
        currentRoom.matchStartedAt = Date.now();
        resetRoomMatchState(currentRoom);
        currentRoom.botHostUid = currentRoom.hostUid || currentRoom.players.keys().next().value || authedUid;
        for (const p of currentRoom.players.values()) {
          p.hp = 200;
          p.alive = true;
          p.kills = 0;
          p.phase = 'plane';
          p.emoteId = null;
          p.emoteTime = 0;
          p.vestLv = 0;
          p.helmetLv = 0;
          p.backpackLv = 0;
          p.vehicleId = null;
          p.seatIndex = null;
          p.cabinX = 0;
          p.cabinY = 0;
          p.cabinZ = -5.5;
          p.antiCheatStrikes = 0;
        }
        broadcastRoom(currentRoom, {
          type: 'match_started',
          mode: currentRoom.mode,
          teamSize: currentRoom.teamSize,
          difficulty: currentRoom.difficulty,
          mapId: currentRoom.mapId,
          noBots: Boolean(currentRoom.noBots),
          hostUid: currentRoom.hostUid,
          botHostUid: currentRoom.botHostUid,
          planeAngle: currentRoom.planeAngle,
          zoneSeed: currentRoom.zoneSeed,
          players: Array.from(currentRoom.players.values()).map((p) => ({
            uid: p.uid,
            name: p.name,
            characterId: p.characterId,
            weaponId: p.weaponId,
            skinId: p.skinId,
          })),
        });
        return;
      }

      if (msg.type === 'player_state') {
        const me = currentRoom.players.get(authedUid);
        if (!me) return;
        const x = Number(msg.x);
        const y = Number(msg.y);
        const z = Number(msg.z);
        if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return;

        const clampedX = Math.max(-2200, Math.min(2200, x));
        const clampedY = Math.max(-120, Math.min(450, y));
        const clampedZ = Math.max(-2200, Math.min(2200, z));
        const nextPhase = typeof msg.phase === 'string' ? msg.phase.slice(0, 16) : me.phase;

        const now = Date.now();
        const dtSec = Math.max(0.02, (now - me.lastStateAt) / 1000);
        // Anti-Hack Teleport & Speed-Hack check during ground combat (exempt transitions & vehicles)
        if (
          me.phase === 'combat' &&
          nextPhase === 'combat' &&
          !me.vehicleId &&
          me.lastStateAt > 0 &&
          dtSec < 2.0 &&
          Math.hypot(me.x, me.z) > 0.1
        ) {
          const distMoved = Math.hypot(clampedX - me.x, clampedZ - me.z);
          const horizVel = distMoved / dtSec;
          if (horizVel > 65) {
            recordAntiCheatStrike(me, 'Anti-Hack: velocidade ou teleporte anormal bloqueado.');
            return;
          }
        }
        me.lastStateAt = now;
        me.x = clampedX;
        me.y = clampedY;
        me.z = clampedZ;
        me.yaw = Number.isFinite(Number(msg.yaw)) ? Number(msg.yaw) : me.yaw;
        me.pitch = Number.isFinite(Number(msg.pitch)) ? Number(msg.pitch) : me.pitch;
        me.phase = nextPhase;
        me.weaponId = typeof msg.weaponId === 'string' ? msg.weaponId.slice(0, 16) : me.weaponId;
        if (typeof msg.skinId === 'string') me.skinId = msg.skinId.slice(0, 20);
        me.crouching = Boolean(msg.crouching);
        me.prone = Boolean(msg.prone);
        me.downed = Boolean(msg.downed);
        me.aiming = Boolean(msg.aiming);
        me.speed = Math.max(0, Math.min(35, Number(msg.speed) || 0));
        me.emoteId = typeof msg.emoteId === 'string' ? msg.emoteId.slice(0, 24) : null;
        me.emoteTime = Number.isFinite(Number(msg.emoteTime)) ? Math.max(0, Number(msg.emoteTime)) : 0;
        if (Number.isFinite(Number(msg.vestLv))) me.vestLv = Math.max(0, Math.min(3, Math.round(Number(msg.vestLv))));
        if (Number.isFinite(Number(msg.helmetLv))) me.helmetLv = Math.max(0, Math.min(3, Math.round(Number(msg.helmetLv))));
        if (Number.isFinite(Number(msg.backpackLv))) me.backpackLv = Math.max(0, Math.min(3, Math.round(Number(msg.backpackLv))));
        if (Number.isFinite(Number(msg.cabinX))) me.cabinX = Math.max(-6, Math.min(6, Number(msg.cabinX)));
        if (Number.isFinite(Number(msg.cabinY))) me.cabinY = Math.max(-1, Math.min(5, Number(msg.cabinY)));
        if (Number.isFinite(Number(msg.cabinZ))) me.cabinZ = Math.max(-16, Math.min(16, Number(msg.cabinZ)));
        if (msg.hp !== undefined && Number.isFinite(Number(msg.hp)) && me.alive) {
          me.hp = Math.max(0, Math.min(250, Math.round(Number(msg.hp))));
        }

        broadcastRoom(
          currentRoom,
          {
            type: 'remote_state',
            uid: authedUid,
            name: me.name,
            characterId: me.characterId,
            x: me.x,
            y: me.y,
            z: me.z,
            yaw: me.yaw,
            pitch: me.pitch,
            phase: me.phase,
            weaponId: me.weaponId,
            skinId: me.skinId,
            crouching: me.crouching,
            prone: Boolean(me.prone),
            downed: Boolean(me.downed),
            aiming: me.aiming,
            speed: me.speed,
            alive: me.alive,
            hp: me.hp,
            emoteId: me.emoteId,
            emoteTime: me.emoteTime,
            vestLv: me.vestLv,
            helmetLv: me.helmetLv,
            backpackLv: me.backpackLv,
            vehicleId: me.vehicleId,
            seatIndex: me.seatIndex,
            cabinX: me.cabinX,
            cabinY: me.cabinY,
            cabinZ: me.cabinZ,
          },
          authedUid
        );
        return;
      }

      if (msg.type === 'player_fire') {
        const me = currentRoom.players.get(authedUid);
        if (!me || !me.alive || me.phase !== 'combat') return;
        const now = Date.now();
        if (now - me.lastFireAt < 50) return; // Anti rapid-fire hack
        me.lastFireAt = now;

        broadcastRoom(
          currentRoom,
          {
            type: 'remote_fire',
            uid: authedUid,
            weaponId: typeof msg.weaponId === 'string' ? msg.weaponId : 'm4a1',
            sx: Number(msg.sx) || 0,
            sy: Number(msg.sy) || 0,
            sz: Number(msg.sz) || 0,
            ex: Number(msg.ex) || 0,
            ey: Number(msg.ey) || 0,
            ez: Number(msg.ez) || 0,
          },
          authedUid
        );
        return;
      }

      if (msg.type === 'pvp_hit') {
        const targetUid = typeof msg.targetId === 'string' ? msg.targetId : '';
        const target = currentRoom.players.get(targetUid);
        const attacker = currentRoom.players.get(authedUid);
        if (!target || !attacker || !target.alive || !attacker.alive) return;
        if (areRoomPlayersAllies(currentRoom, attacker.uid, target.uid)) return;

        // Anti-Hack: cannot shoot while inside plane or outside combat
        if (attacker.phase !== 'combat') {
          recordAntiCheatStrike(attacker, 'Anti-Hack: disparo fora da fase de combate bloqueado.');
          return;
        }

        const now = Date.now();
        if (now - attacker.lastHitAt < 55) {
          recordAntiCheatStrike(attacker, 'Anti-Hack: cadência de tiros ilegal detectada.');
          return;
        }
        attacker.lastHitAt = now;

        // Anti-Hack: range sanity check
        const dist = Math.hypot(attacker.x - target.x, attacker.z - target.z);
        if (dist > 280) {
          recordAntiCheatStrike(attacker, 'Anti-Hack: alcance de tiro impossível bloqueado.');
          return;
        }

        const rawDmg = Number(msg.damage) || 0;
        if (!Number.isFinite(rawDmg) || rawDmg <= 0 || rawDmg > 320) {
          recordAntiCheatStrike(attacker, 'Anti-Hack: dano adulterado bloqueado.');
          return;
        }

        const dmg = Math.max(1, Math.min(260, Math.round(rawDmg)));
        const isHeadshot = Boolean(msg.isHeadshot);
        const weaponName = typeof msg.weaponName === 'string' ? msg.weaponName.slice(0, 24) : 'Arma';

        target.hp = Math.max(0, target.hp - dmg);
        if (target.ws.readyState === WebSocket.OPEN) {
          target.ws.send(
            JSON.stringify({
              type: 'you_were_hit',
              damage: dmg,
              attackerName: attacker.name,
              isHeadshot,
            })
          );
        }

        if (target.hp <= 0) {
          if (currentRoom.mode === 'treinamento') {
            target.hp = 200;
            target.alive = true;
          } else {
            target.alive = false;
            vacatePlayerFromVehicles(currentRoom, target.uid);
          }
          attacker.kills += 1;
          broadcastRoom(currentRoom, {
            type: 'pvp_eliminated',
            killerUid: attacker.uid,
            killerName: attacker.name,
            victimUid: target.uid,
            victimName: target.name,
            weaponName,
            isHeadshot,
          });
        }
        return;
      }

      if (msg.type === 'bots_sync') {
        if (currentRoom.botHostUid !== authedUid) return;
        const list = Array.isArray(msg.bots) ? msg.bots : [];
        const nowMs = Date.now();
        const sanitized: ServerBotRecord[] = [];
        for (const item of list.slice(0, 80)) {
          if (!item || typeof item !== 'object') continue;
          const b = item as Record<string, unknown>;
          const id = typeof b.i === 'string' ? b.i.slice(0, 24) : '';
          if (!id) continue;
          const existing = currentRoom.bots.get(id);
          const rawHp = Number(b.hp);
          const parsedHp = Number.isFinite(rawHp) ? Math.round(rawHp) : existing?.hp ?? 180;
          const allowTrainingRevive =
            currentRoom.mode === 'treinamento' &&
            Boolean(existing && !existing.al && Boolean(b.al) && parsedHp >= 150 && nowMs - (existing.killedAt || 0) > 1000);
          // Server remains authoritative on bot death once killed, except explicit training/gladiadores respawns!
          const alive = existing
            ? allowTrainingRevive
              ? true
              : existing.al && Boolean(b.al)
            : Boolean(b.al);
          const hp = existing
            ? allowTrainingRevive
              ? Math.max(1, Math.min(250, parsedHp))
              : alive
              ? Math.max(1, Math.min(existing.hp, parsedHp))
              : 0
            : Math.max(0, Math.min(250, parsedHp));
          const rec: ServerBotRecord = {
            i: id,
            name: existing?.name || (typeof b.n === 'string' ? b.n.slice(0, 24) : id),
            x: Number(b.x) || 0,
            y: Number(b.y) || 0,
            z: Number(b.z) || 0,
            yw: Number(b.yw) || 0,
            hp,
            maxHp: existing?.maxHp || 180,
            al: alive,
            c: Boolean(b.c),
            p: Boolean(b.p),
            ip: Boolean(b.ip),
            a: Boolean(b.a),
            d: existing?.d ? true : Boolean(b.d),
            w: typeof b.w === 'string' ? b.w.slice(0, 16) : existing?.w,
            killedAt: alive ? undefined : existing?.killedAt,
          };
          currentRoom.bots.set(id, rec);
          sanitized.push(rec);
        }
        if (sanitized.length > 0) {
          broadcastRoom(currentRoom, { type: 'bots_sync', bots: sanitized }, authedUid);
        }
        return;
      }

      if (msg.type === 'bot_respawn') {
        if (currentRoom.botHostUid !== authedUid || currentRoom.mode !== 'treinamento') return;
        const botId = typeof msg.botId === 'string' ? msg.botId.slice(0, 24) : '';
        if (!botId) return;
        const maxHp = Math.max(1, Math.min(250, Math.round(Number(msg.maxHp) || 180)));
        const hp = Math.max(1, Math.min(maxHp, Math.round(Number(msg.hp) || maxHp)));
        const x = Number(msg.x) || 0;
        const y = Number(msg.y) || 0;
        const z = Number(msg.z) || 0;
        const existing = currentRoom.bots.get(botId);
        const rec: ServerBotRecord = {
          i: botId,
          name: existing?.name || botId,
          x,
          y,
          z,
          yw: existing?.yw || 0,
          hp,
          maxHp,
          al: true,
          c: false,
          p: false,
          ip: false,
          a: false,
          d: false,
          w: existing?.w,
          killedAt: undefined,
        };
        currentRoom.bots.set(botId, rec);
        broadcastRoom(currentRoom, { type: 'bot_respawn', botId, hp, maxHp, x, y, z }, authedUid);
        return;
      }

      if (msg.type === 'bots_round_reset') {
        if (currentRoom.botHostUid !== authedUid || currentRoom.mode !== 'gladiadores') return;
        for (const bot of currentRoom.bots.values()) {
          bot.al = true;
          bot.hp = 200;
          bot.maxHp = 200;
          bot.killedAt = undefined;
        }
        for (const p of currentRoom.players.values()) {
          p.alive = true;
          p.hp = 200;
        }
        return;
      }

      if (msg.type === 'bot_fire') {
        if (currentRoom.botHostUid !== authedUid) return;
        broadcastRoom(
          currentRoom,
          {
            type: 'bot_fire',
            botId: typeof msg.botId === 'string' ? msg.botId.slice(0, 24) : '',
            weaponId: typeof msg.weaponId === 'string' ? msg.weaponId.slice(0, 16) : 'm4a1',
            sx: Number(msg.sx) || 0,
            sy: Number(msg.sy) || 0,
            sz: Number(msg.sz) || 0,
            ex: Number(msg.ex) || 0,
            ey: Number(msg.ey) || 0,
            ez: Number(msg.ez) || 0,
          },
          authedUid
        );
        return;
      }

      if (msg.type === 'bot_hit_player') {
        if (currentRoom.botHostUid !== authedUid) return;
        const targetUid = typeof msg.targetUid === 'string' ? msg.targetUid : '';
        const target = currentRoom.players.get(targetUid);
        if (!target || !target.alive || target.phase !== 'combat') return;
        const dmg = Math.max(1, Math.min(180, Math.round(Number(msg.damage) || 0)));
        if (!Number.isFinite(dmg) || dmg <= 0) return;
        const botName = typeof msg.botName === 'string' ? msg.botName.slice(0, 24) : 'Bot';
        const isHeadshot = Boolean(msg.isHeadshot);
        if (target.ws.readyState === WebSocket.OPEN) {
          target.ws.send(
            JSON.stringify({
              type: 'you_were_hit',
              damage: dmg,
              attackerName: botName,
              isHeadshot,
            })
          );
        }
        return;
      }

      if (msg.type === 'bot_hit') {
        const attacker = currentRoom.players.get(authedUid);
        if (!attacker || (!attacker.alive && currentRoom.mode !== 'treinamento')) return;
        const botId = typeof msg.botId === 'string' ? msg.botId.slice(0, 24) : '';
        if (!botId) return;
        const dmg = Math.max(1, Math.min(280, Math.round(Number(msg.damage) || 0)));
        if (!Number.isFinite(dmg) || dmg <= 0) return;

        let bot = currentRoom.bots.get(botId);
        if (!bot) {
          bot = {
            i: botId,
            name: typeof msg.botName === 'string' ? msg.botName.slice(0, 24) : botId,
            x: Number(msg.x) || 0,
            y: Number(msg.y) || 0,
            z: Number(msg.z) || 0,
            yw: 0,
            hp: Math.max(1, Math.min(250, Number(msg.maxHp) || 180)),
            maxHp: Math.max(1, Math.min(250, Number(msg.maxHp) || 180)),
            al: true,
            c: false,
            p: false,
            ip: false,
            a: false,
            d: false,
          };
          currentRoom.bots.set(botId, bot);
        }
        if (!bot.al) return;

        bot.hp = Math.max(0, bot.hp - dmg);
        const isHeadshot = Boolean(msg.isHeadshot);
        const weaponName = typeof msg.weaponName === 'string' ? msg.weaponName.slice(0, 24) : 'Arma';
        const botName = typeof msg.botName === 'string' && msg.botName ? msg.botName.slice(0, 24) : bot.name;
        bot.name = botName;

        const isBattleRoyale = currentRoom.mode === 'classic' || currentRoom.mode === 'blitz';
        const hasOtherStandingBots = Array.from(currentRoom.bots.values()).some(
          (b) => b.al && !b.d && b.i !== botId
        );
        const canDownHere =
          bot.hp <= 0 &&
          isBattleRoyale &&
          !bot.d &&
          (hasOtherStandingBots || currentRoom.players.size > 1);
        const shouldDown = canDownHere && (!isHeadshot || Math.random() < 0.65);
        if (shouldDown) {
          bot.d = true;
          bot.hp = 80;
          broadcastRoom(currentRoom, {
            type: 'bot_damaged',
            botId,
            hp: bot.hp,
            downed: true,
            attackerUid: attacker.uid,
            isHeadshot,
            botName,
            weaponName,
          });
        } else if (bot.hp <= 0) {
          bot.al = false;
          bot.d = false;
          bot.killedAt = Date.now();
          if (currentRoom.mode !== 'treinamento') {
            attacker.kills += 1;
          }
          broadcastRoom(currentRoom, {
            type: 'bot_killed',
            botId,
            killerUid: attacker.uid,
            killerName: attacker.name,
            botName,
            weaponName,
            isHeadshot,
            x: Number(msg.x) || bot.x,
            y: Number(msg.y) || bot.y,
            z: Number(msg.z) || bot.z,
          });
        } else {
          broadcastRoom(currentRoom, {
            type: 'bot_damaged',
            botId,
            hp: bot.hp,
            downed: Boolean(bot.d),
            attackerUid: attacker.uid,
            isHeadshot,
            botName,
            weaponName,
          });
        }
        return;
      }

      if (msg.type === 'bot_env_death') {
        if (currentRoom.botHostUid !== authedUid) return;
        const botId = typeof msg.botId === 'string' ? msg.botId.slice(0, 24) : '';
        if (!botId) return;
        let bot = currentRoom.bots.get(botId);
        if (!bot) {
          bot = {
            i: botId,
            name: typeof msg.botName === 'string' ? msg.botName.slice(0, 24) : botId,
            x: Number(msg.x) || 0,
            y: Number(msg.y) || 0,
            z: Number(msg.z) || 0,
            yw: 0,
            hp: 0,
            maxHp: 180,
            al: false,
            c: false,
            p: false,
            ip: false,
            a: false,
            d: false,
            killedAt: Date.now(),
          };
          currentRoom.bots.set(botId, bot);
        } else {
          if (!bot.al) return;
          bot.al = false;
          bot.d = false;
          bot.hp = 0;
          bot.killedAt = Date.now();
        }
        broadcastRoom(currentRoom, {
          type: 'bot_killed',
          botId,
          killerUid: '',
          killerName: typeof msg.killerName === 'string' ? msg.killerName.slice(0, 24) : 'Combatente',
          botName: typeof msg.botName === 'string' ? msg.botName.slice(0, 24) : bot.name,
          weaponName: typeof msg.weaponName === 'string' ? msg.weaponName.slice(0, 24) : 'Gás',
          isHeadshot: Boolean(msg.isHeadshot),
          x: Number(msg.x) || bot.x,
          y: Number(msg.y) || bot.y,
          z: Number(msg.z) || bot.z,
        });
        return;
      }

      if (msg.type === 'vehicle_enter') {
        const me = currentRoom.players.get(authedUid);
        if (!me || !me.alive || me.phase !== 'combat') return;
        const vehicleId = typeof msg.vehicleId === 'string' ? msg.vehicleId.slice(0, 32) : '';
        if (!vehicleId) return;
        const role =
          msg.role === 'driver' ? 'driver' : msg.role === 'passenger' ? 'passenger' : 'auto';

        let veh = currentRoom.vehicles.get(vehicleId);
        if (!veh) {
          const spawned = currentRoom.sandboxVehicles.get(vehicleId);
          const requestedMax = Math.max(1, Math.min(4, Math.floor(Number(msg.maxSeats) || (vehicleId.startsWith('moto_') || vehicleId.startsWith('sb_moto_') ? 2 : vehicleId.startsWith('surf') ? 1 : 4))));
          veh = {
            id: vehicleId,
            kind: (typeof msg.kind === 'string' ? msg.kind : typeof spawned?.kind === 'string' ? spawned.kind : undefined) as ServerVehicleRecord['kind'],
            carId: typeof msg.carId === 'string' ? msg.carId : typeof spawned?.carId === 'string' ? spawned.carId : undefined,
            skinId: typeof msg.skinId === 'string' ? msg.skinId : typeof spawned?.skinId === 'string' ? spawned.skinId : undefined,
            x: Number(msg.x) || 0,
            y: Number(msg.y) || 0,
            z: Number(msg.z) || 0,
            yaw: Number(msg.yaw) || 0,
            speed: 0,
            wheeliePitch: 0,
            hp: Math.max(1, Math.min(600, Number(msg.hp) || 450)),
            maxHp: Math.max(1, Math.min(600, Number(msg.maxHp) || 450)),
            maxSeats: requestedMax,
            seats: [null, null, null, null],
          };
          currentRoom.vehicles.set(vehicleId, veh);
        }
        if (veh.hp <= 0) return;
        const maxSeats = veh.maxSeats || 4;

        // If already in this vehicle, reject or keep
        const alreadyIdx = veh.seats.indexOf(authedUid);
        if (alreadyIdx >= 0) {
          ws.send(JSON.stringify({ type: 'vehicle_sync', vehicle: veh }));
          return;
        }

        const occupants = veh.seats.slice(0, maxSeats).filter((s) => s !== null).length;
        if (occupants >= maxSeats) {
          ws.send(JSON.stringify({ type: 'vehicle_rejected', reason: `Veículo lotado! Máximo de ${maxSeats} pessoas.` }));
          return;
        }

        let assignedSeat = -1;
        if (role === 'driver') {
          if (veh.seats[0] === null) {
            assignedSeat = 0;
          } else {
            ws.send(JSON.stringify({ type: 'vehicle_rejected', reason: 'Banco do motorista ocupado! Entre como passageiro.' }));
            return;
          }
        } else if (role === 'passenger') {
          for (let s = 1; s < maxSeats; s++) {
            if (veh.seats[s] === null) {
              assignedSeat = s;
              break;
            }
          }
          if (assignedSeat < 0) {
            ws.send(JSON.stringify({ type: 'vehicle_rejected', reason: 'Sem vagas de passageiro neste veículo!' }));
            return;
          }
        } else {
          for (let s = 0; s < maxSeats; s++) {
            if (veh.seats[s] === null) {
              assignedSeat = s;
              break;
            }
          }
        }
        if (assignedSeat < 0) return;

        vacatePlayerFromVehicles(currentRoom, authedUid);
        veh.seats[assignedSeat] = authedUid;
        me.vehicleId = veh.id;
        me.seatIndex = assignedSeat;
        broadcastRoom(currentRoom, { type: 'vehicle_sync', vehicle: veh });
        return;
      }

      if (msg.type === 'vehicle_switch_seat') {
        const me = currentRoom.players.get(authedUid);
        if (!me || !me.alive) return;
        const vehicleId = typeof msg.vehicleId === 'string' ? msg.vehicleId.slice(0, 32) : '';
        const veh = currentRoom.vehicles.get(vehicleId);
        if (!veh) return;
        const maxSeats = veh.maxSeats || 4;
        const curSeat = veh.seats.indexOf(authedUid);
        if (curSeat < 0) return;

        let nextSeat = -1;
        if (typeof msg.targetSeat === 'number' && msg.targetSeat >= 0 && msg.targetSeat < maxSeats) {
          const ts = Math.floor(msg.targetSeat);
          if (veh.seats[ts] === null) nextSeat = ts;
        } else {
          for (let offset = 1; offset < maxSeats; offset++) {
            const candidate = (curSeat + offset) % maxSeats;
            if (veh.seats[candidate] === null) {
              nextSeat = candidate;
              break;
            }
          }
        }
        if (nextSeat < 0) {
          ws.send(JSON.stringify({ type: 'vehicle_rejected', reason: 'Nenhum assento livre para trocar!' }));
          return;
        }
        veh.seats[curSeat] = null;
        if (curSeat === 0) {
          veh.speed = 0;
          veh.wheeliePitch = 0;
        }
        veh.seats[nextSeat] = authedUid;
        me.seatIndex = nextSeat;
        broadcastRoom(currentRoom, { type: 'vehicle_sync', vehicle: veh });
        return;
      }

      if (msg.type === 'vehicle_exit') {
        const vehicleId = typeof msg.vehicleId === 'string' ? msg.vehicleId.slice(0, 32) : '';
        if (vehicleId) {
          const veh = currentRoom.vehicles.get(vehicleId);
          if (veh) {
            for (let s = 0; s < 4; s++) {
              if (veh.seats[s] === authedUid) {
                veh.seats[s] = null;
                if (s === 0) {
                  veh.speed = 0;
                  veh.wheeliePitch = 0;
                }
              }
            }
            broadcastRoom(currentRoom, { type: 'vehicle_sync', vehicle: veh });
          }
        }
        const me = currentRoom.players.get(authedUid);
        if (me) {
          me.vehicleId = null;
          me.seatIndex = null;
        }
        return;
      }

      if (msg.type === 'vehicle_update') {
        const vehicleId = typeof msg.vehicleId === 'string' ? msg.vehicleId.slice(0, 32) : '';
        const veh = currentRoom.vehicles.get(vehicleId);
        if (!veh || veh.seats[0] !== authedUid) return;
        const x = Number(msg.x);
        const y = Number(msg.y);
        const z = Number(msg.z);
        if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return;
        veh.x = Math.max(-2200, Math.min(2200, x));
        veh.y = Math.max(-120, Math.min(450, y));
        veh.z = Math.max(-2200, Math.min(2200, z));
        veh.yaw = Number.isFinite(Number(msg.yaw)) ? Number(msg.yaw) : veh.yaw;
        veh.speed = Number.isFinite(Number(msg.speed)) ? Math.max(-20, Math.min(42, Number(msg.speed))) : veh.speed;
        if (Number.isFinite(Number(msg.wheeliePitch))) {
          veh.wheeliePitch = Math.max(0, Math.min(1.15, Number(msg.wheeliePitch)));
        }
        if (Number.isFinite(Number(msg.hp))) {
          veh.hp = Math.max(0, Math.min(veh.maxHp, Number(msg.hp)));
        }
        broadcastRoom(currentRoom, { type: 'vehicle_sync', vehicle: veh }, authedUid);
        return;
      }

      // --- WEBRTC VOICE CHAT SIGNALING (Same team in team modes, or same room in Solo/Sandbox/Training) ---
      if (msg.type === 'voice_get_peers') {
        const peersList: Array<{ uid: string; name: string }> = [];
        for (const p of currentRoom.players.values()) {
          if (p.uid !== authedUid && canShareRoomVoice(currentRoom, authedUid, p.uid)) {
            peersList.push({ uid: p.uid, name: p.name });
          }
        }
        ws.send(JSON.stringify({ type: 'voice_peers', peers: peersList }));
        return;
      }

      if (msg.type === 'rtc_offer' || msg.type === 'rtc_answer' || msg.type === 'rtc_ice') {
        const targetUid = typeof msg.targetUid === 'string' ? msg.targetUid.slice(0, 64) : '';
        if (!targetUid || targetUid === authedUid) return;
        const target = currentRoom.players.get(targetUid);
        if (!target || target.ws.readyState !== WebSocket.OPEN) return;
        if (!canShareRoomVoice(currentRoom, authedUid, targetUid)) return;
        if (msg.type === 'rtc_ice') {
          if (!msg.candidate || typeof msg.candidate !== 'object') return;
          const candJson = JSON.stringify(msg.candidate);
          if (candJson.length > 2048) return;
          target.ws.send(
            JSON.stringify({
              type: 'rtc_ice',
              fromUid: authedUid,
              candidate: msg.candidate,
            })
          );
        } else {
          if (!msg.sdp || typeof msg.sdp !== 'object') return;
          const sdpJson = JSON.stringify(msg.sdp);
          if (sdpJson.length > 16384) return;
          target.ws.send(
            JSON.stringify({
              type: msg.type,
              fromUid: authedUid,
              fromName: currentRoom.players.get(authedUid)?.name || 'Aliado',
              sdp: msg.sdp,
            })
          );
        }
        return;
      }

      if (msg.type === 'voice_state') {
        const muted = Boolean(msg.muted);
        const speaking = !muted && Boolean(msg.speaking);
        const payload = JSON.stringify({
          type: 'voice_state',
          uid: authedUid,
          muted,
          speaking,
        });
        for (const p of currentRoom.players.values()) {
          if (
            p.uid !== authedUid &&
            p.ws.readyState === WebSocket.OPEN &&
            canShareRoomVoice(currentRoom, authedUid, p.uid)
          ) {
            p.ws.send(payload);
          }
        }
        return;
      }

      if (msg.type === 'gloo_deploy') {
        const me = currentRoom.players.get(authedUid);
        if (!me || (!me.alive && currentRoom.botHostUid !== authedUid)) return;
        const gloo = {
          id: typeof msg.id === 'string' ? msg.id.slice(0, 48) : `g_${Date.now()}`,
          x: Number(msg.x) || 0,
          y: Number(msg.y) || 0,
          z: Number(msg.z) || 0,
          yaw: Number(msg.yaw) || 0,
          skinId: typeof msg.skinId === 'string' ? msg.skinId.slice(0, 20) : 'default',
        };
        currentRoom.glooWalls.push(gloo);
        if (currentRoom.glooWalls.length > 60) currentRoom.glooWalls.shift();
        broadcastRoom(currentRoom, { type: 'remote_gloo', ...gloo }, authedUid);
        return;
      }

      if (msg.type === 'gloo_destroy') {
        const id = typeof msg.id === 'string' ? msg.id.slice(0, 48) : '';
        if (!id) return;
        currentRoom.glooWalls = currentRoom.glooWalls.filter((g) => g.id !== id);
        broadcastRoom(currentRoom, { type: 'remote_gloo_destroy', id }, authedUid);
        return;
      }

      if (msg.type === 'build_place') {
        const piece = msg.piece && typeof msg.piece === 'object' ? (msg.piece as Record<string, unknown>) : null;
        if (!piece || typeof piece.id !== 'string' || typeof piece.key !== 'string') return;
        if (currentRoom.builds.size < 450) {
          currentRoom.builds.set(piece.key, piece);
        }
        broadcastRoom(currentRoom, { type: 'build_place', piece }, authedUid);
        return;
      }

      if (msg.type === 'build_damage') {
        const id = typeof msg.id === 'string' ? msg.id.slice(0, 64) : '';
        const key = typeof msg.key === 'string' ? msg.key.slice(0, 64) : undefined;
        const damage = Math.max(0, Math.min(2000, Number(msg.damage) || 0));
        if (!id && !key) return;
        broadcastRoom(
          currentRoom,
          {
            type: 'build_damage',
            id,
            key,
            damage,
            x: typeof msg.x === 'number' ? msg.x : undefined,
            y: typeof msg.y === 'number' ? msg.y : undefined,
            z: typeof msg.z === 'number' ? msg.z : undefined,
          },
          authedUid
        );
        return;
      }

      if (msg.type === 'build_explosion') {
        broadcastRoom(
          currentRoom,
          {
            type: 'build_explosion',
            x: Number(msg.x) || 0,
            y: Number(msg.y) || 0,
            z: Number(msg.z) || 0,
            radius: Math.max(1, Math.min(80, Number(msg.radius) || 6)),
            maxDmg: Math.max(1, Math.min(3000, Number(msg.maxDmg) || 150)),
            isC4: Boolean(msg.isC4),
          },
          authedUid
        );
        return;
      }

      if (msg.type === 'sandbox_vehicle_spawn') {
        const vehicle = msg.vehicle && typeof msg.vehicle === 'object' ? (msg.vehicle as Record<string, unknown>) : null;
        if (!vehicle || typeof vehicle.id !== 'string') return;
        const vid = vehicle.id.slice(0, 48);
        currentRoom.sandboxVehicles.set(vid, vehicle);
        if (!currentRoom.vehicles.has(vid)) {
          currentRoom.vehicles.set(vid, {
            id: vid,
            kind: typeof vehicle.kind === 'string' ? (vehicle.kind as ServerVehicleRecord['kind']) : 'supercar',
            carId: typeof vehicle.carId === 'string' ? vehicle.carId : undefined,
            skinId: typeof vehicle.skinId === 'string' ? vehicle.skinId : undefined,
            x: Number(vehicle.x) || 0,
            y: Number(vehicle.y) || 0,
            z: Number(vehicle.z) || 0,
            yaw: Number(vehicle.yaw) || 0,
            speed: 0,
            wheeliePitch: 0,
            hp: Math.max(1, Math.min(600, Number(vehicle.hp) || 300)),
            maxHp: Math.max(1, Math.min(600, Number(vehicle.maxHp) || 300)),
            maxSeats: vehicle.kind === 'motorcycle' ? 2 : vehicle.kind === 'surfboard' ? 1 : 4,
            seats: [null, null, null, null],
          });
        }
        broadcastRoom(currentRoom, { type: 'sandbox_vehicle_spawn', vehicle }, authedUid);
        return;
      }

      if (msg.type === 'sandbox_building_spawn') {
        const building = msg.building && typeof msg.building === 'object' ? (msg.building as Record<string, unknown>) : null;
        if (!building || typeof building.id !== 'string') return;
        if (currentRoom.sandboxBuildings.size < 40) {
          currentRoom.sandboxBuildings.set(building.id.slice(0, 64), building);
        }
        broadcastRoom(currentRoom, { type: 'sandbox_building_spawn', building }, authedUid);
        return;
      }

      if (msg.type === 'sandbox_ramp_spawn') {
        const ramp = msg.ramp && typeof msg.ramp === 'object' ? (msg.ramp as Record<string, unknown>) : null;
        if (!ramp || typeof ramp.id !== 'string') return;
        if (currentRoom.sandboxRamps.size < 60) {
          currentRoom.sandboxRamps.set(ramp.id.slice(0, 64), ramp);
        }
        broadcastRoom(currentRoom, { type: 'sandbox_ramp_spawn', ramp }, authedUid);
        return;
      }

      if (msg.type === 'sandbox_barrels_spawn') {
        const items = Array.isArray(msg.items) ? (msg.items.slice(0, 12) as Array<Record<string, unknown>>) : [];
        if (items.length === 0) return;
        if (currentRoom.sandboxBarrelBatches.length < 40) {
          currentRoom.sandboxBarrelBatches.push(items);
        }
        broadcastRoom(currentRoom, { type: 'sandbox_barrels_spawn', items }, authedUid);
        return;
      }

      if (msg.type === 'loot_pickup') {
        const lootId = typeof msg.lootId === 'string' ? msg.lootId.slice(0, 48) : '';
        if (!lootId) return;
        currentRoom.lootedIds.add(lootId);
        broadcastRoom(currentRoom, { type: 'remote_loot_pickup', lootId }, authedUid);
        return;
      }

      if (msg.type === 'airdrop_spawn') {
        if (currentRoom.botHostUid !== authedUid) return;
        const id = typeof msg.id === 'string' ? msg.id.slice(0, 32) : '';
        if (!id || currentRoom.airdrops.some((a) => a.id === id)) return;
        const drop = { id, x: Number(msg.x) || 0, z: Number(msg.z) || 0 };
        currentRoom.airdrops.push(drop);
        broadcastRoom(currentRoom, { type: 'airdrop_spawn', ...drop }, authedUid);
        return;
      }

      if (msg.type === 'airdrop_loot') {
        const id = typeof msg.id === 'string' ? msg.id.slice(0, 32) : '';
        if (!id || currentRoom.lootedAirdrops.has(id)) return;
        currentRoom.lootedAirdrops.add(id);
        broadcastRoom(currentRoom, { type: 'airdrop_looted', id }, authedUid);
        return;
      }

      if (msg.type === 'barrel_explode') {
        const id = typeof msg.id === 'string' ? msg.id.slice(0, 48) : '';
        if (!id || currentRoom.explodedBarrels.has(id)) return;
        currentRoom.explodedBarrels.add(id);
        broadcastRoom(currentRoom, { type: 'barrel_exploded', id }, authedUid);
        return;
      }

      if (msg.type === 'grenade_throw') {
        broadcastRoom(
          currentRoom,
          {
            type: 'remote_grenade',
            x: Number(msg.x) || 0,
            y: Number(msg.y) || 0,
            z: Number(msg.z) || 0,
            vx: Number(msg.vx) || 0,
            vy: Number(msg.vy) || 0,
            vz: Number(msg.vz) || 0,
            fuse: Math.max(0.2, Math.min(4, Number(msg.fuse) || 2.2)),
          },
          authedUid
        );
        return;
      }

      if (msg.type === 'match_ended') {
        const me = currentRoom.players.get(authedUid);
        if (me) {
          me.alive = false;
          vacatePlayerFromVehicles(currentRoom, authedUid);
        }
        const stillAlive = Array.from(currentRoom.players.values()).filter((p) => p.alive).length;
        if (stillAlive <= 1) {
          currentRoom.status = 'waiting';
          resetRoomMatchState(currentRoom);
          for (const p of currentRoom.players.values()) {
            p.alive = true;
            p.hp = 200;
            p.vehicleId = null;
            p.seatIndex = null;
          }
          broadcastRoom(currentRoom, {
            type: 'room_update',
            room: serializeRoomDetail(currentRoom),
          });
        }
        return;
      }
    });

    ws.on('close', () => {
      if (authedUid) unregisterOnlineSocket(authedUid, ws);
      leaveCurrentRoom();
    });
  });

  // Serve public directory statically with video range support
  app.use(express.static(path.resolve(process.cwd(), 'public')));

  const setStaticHeaders = (res: express.Response, filePath: string) => {
    if (filePath.endsWith('.usdz')) {
      res.setHeader('Content-Type', 'model/vnd.usdz+zip');
      res.setHeader('Cache-Control', 'public, max-age=86400');
    } else if (filePath.endsWith('.webmanifest')) {
      res.setHeader('Content-Type', 'application/manifest+json');
      res.setHeader('Cache-Control', 'public, max-age=3600');
    } else if (filePath.endsWith('sw.js')) {
      res.setHeader('Cache-Control', 'no-cache');
    } else if (filePath.endsWith('index.html')) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    }
  };

  // Vite dev middleware or static dist serving
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { setHeaders: setStaticHeaders }));
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Firestorm Royale server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server boot error:', err);
  process.exit(1);
});
