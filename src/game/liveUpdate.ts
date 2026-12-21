export const LIVE_UPDATE_BASE_URLS = [
  'https://yukiyokoyama15-web.github.io/Firestorm-BattleGrounds',
  'https://raw.githubusercontent.com/yukiyokoyama15-web/Firestorm-BattleGrounds/gh-pages',
];
export const LIVE_UPDATE_BASE_URL = LIVE_UPDATE_BASE_URLS[0];
let activeLiveUpdateBaseUrl = LIVE_UPDATE_BASE_URLS[0];

export function getActiveLiveUpdateBaseUrl(): string {
  return activeLiveUpdateBaseUrl;
}

export interface LiveUpdateManifestEntry {
  hash: string;
  size: number;
}

export interface LiveUpdateManifest {
  buildId: string;
  commitSha?: string;
  version: string;
  createdAt: string;
  updateUrls?: string[];
  fileCount: number;
  files: Record<string, LiveUpdateManifestEntry>;
}

export interface LiveUpdateProgressPayload {
  phase: 'checking' | 'downloading' | 'verifying' | 'done' | 'error';
  progress: number; // 0..100
  completedFiles: number;
  totalFiles: number;
  message: string;
  buildId?: string;
}

export interface DesktopUpdateBridge {
  platform: string;
  isDesktop: boolean;
  getBuildInfo?: () => Promise<{ buildId: string; version: string }>;
  checkForUpdates?: () => Promise<{
    hasUpdate: boolean;
    buildId?: string;
    totalFiles?: number;
    currentBuildId?: string;
  }>;
  applyLiveUpdate?: () => Promise<{ ok: boolean; buildId?: string; error?: string }>;
  onUpdateProgress?: (cb: (payload: LiveUpdateProgressPayload) => void) => () => void;
}

export function getDesktopBridge(): DesktopUpdateBridge | null {
  if (typeof window === 'undefined') return null;
  const bridge = (window as unknown as { firestormDesktop?: DesktopUpdateBridge }).firestormDesktop;
  return bridge && bridge.isDesktop ? bridge : null;
}

let cachedLocalManifest: LiveUpdateManifest | null = null;

export async function fetchLocalManifest(): Promise<LiveUpdateManifest | null> {
  if (cachedLocalManifest) return cachedLocalManifest;
  try {
    const res = await fetch(`/manifest.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return null;
    const data = (await res.json()) as LiveUpdateManifest;
    if (!data || typeof data.buildId !== 'string' || !data.files) return null;
    cachedLocalManifest = data;
    return data;
  } catch {
    return null;
  }
}

export async function fetchRemoteManifest(): Promise<LiveUpdateManifest | null> {
  const local = await fetchLocalManifest();
  const candidates: string[] = [];
  for (const u of [...(local?.updateUrls || []), ...LIVE_UPDATE_BASE_URLS]) {
    if (typeof u === 'string' && u.startsWith('https://')) {
      const clean = u.replace(/\/+$/, '');
      if (!candidates.includes(clean)) candidates.push(clean);
    }
  }
  for (const baseUrl of candidates) {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch(`${baseUrl}/manifest.json?t=${Date.now()}`, {
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!res.ok) continue;
      const data = (await res.json()) as LiveUpdateManifest;
      if (data && typeof data.buildId === 'string' && data.files && data.files['index.html']) {
        activeLiveUpdateBaseUrl = baseUrl;
        return data;
      }
    } catch {
      // try next base URL
    } finally {
      window.clearTimeout(timeout);
    }
  }
  return null;
}

export async function checkForGlobalUpdate(): Promise<{
  hasUpdate: boolean;
  remoteBuildId?: string;
  localBuildId?: string;
  totalFiles?: number;
}> {
  const desktop = getDesktopBridge();
  if (desktop?.checkForUpdates) {
    try {
      const res = await desktop.checkForUpdates();
      return {
        hasUpdate: Boolean(res.hasUpdate),
        remoteBuildId: res.buildId,
        localBuildId: res.currentBuildId,
        totalFiles: res.totalFiles,
      };
    } catch {
      return { hasUpdate: false };
    }
  }

  if (import.meta.env.DEV) {
    return { hasUpdate: false };
  }

  const [local, remote] = await Promise.all([fetchLocalManifest(), fetchRemoteManifest()]);
  if (!local || !remote) return { hasUpdate: false };
  if (remote.buildId === local.buildId) return { hasUpdate: false };
  if (local.commitSha && remote.commitSha && local.commitSha === remote.commitSha) {
    return { hasUpdate: false };
  }
  const localMs = Date.parse(local.createdAt || '');
  const remoteMs = Date.parse(remote.createdAt || '');
  if (Number.isFinite(localMs) && Number.isFinite(remoteMs) && remoteMs <= localMs) {
    return { hasUpdate: false };
  }

  let changedCount = 0;
  for (const [relPath, entry] of Object.entries(remote.files)) {
    if (!local.files[relPath] || local.files[relPath].hash !== entry.hash) {
      changedCount += 1;
    }
  }
  if (changedCount === 0) return { hasUpdate: false };

  return {
    hasUpdate: true,
    remoteBuildId: remote.buildId,
    localBuildId: local.buildId,
    totalFiles: changedCount,
  };
}
