import { GameSettings } from './types';

const J2_PRIME_KEY = 'fsr_j2_prime_mode_v1';

export function isJ2PrimeBuild(): boolean {
  try {
    return (
      String(import.meta.env.VITE_J2_PRIME || '') === '1' ||
      String(import.meta.env.VITE_SUPER_OPT || '') === '1'
    );
  } catch {
    return false;
  }
}

export function detectJ2PrimeHardware(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  if (isJ2PrimeBuild()) return true;
  const ua = navigator.userAgent || '';
  if (!/Android/i.test(ua)) return false;

  // Auto-enable super-optimization on Android Capacitor APK installs by default
  const w = window as unknown as { Capacitor?: unknown };
  if (w.Capacitor) return true;

  if (/SM-G532|SM-G530|SM-G531|SM-J2|SM-J1|SM-J3|Galaxy J2|J2 Prime|Redmi Go|Moto E/i.test(ua)) {
    return true;
  }

  const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory || 0;
  const cores = navigator.hardwareConcurrency || 0;
  const maxDim = Math.max(window.screen?.width || 0, window.screen?.height || 0);
  const dpr = window.devicePixelRatio || 1;

  if (mem > 0 && mem <= 2) return true;
  if (maxDim > 0 && maxDim <= 960 && dpr <= 1.6 && (cores === 0 || cores <= 4)) return true;
  return false;
}

export function loadJ2PrimeMode(): boolean {
  try {
    const raw = localStorage.getItem(J2_PRIME_KEY);
    if (raw === 'true') return true;
    if (raw === 'false') return false;
  } catch {
    // ignore storage errors
  }
  return detectJ2PrimeHardware();
}

export function saveJ2PrimeMode(enabled: boolean): void {
  try {
    localStorage.setItem(J2_PRIME_KEY, String(enabled));
  } catch {
    // ignore storage errors
  }
}

export interface J2PrimePresetSpec {
  id: 'turbo' | 'balanced';
  title: string;
  subtitle: string;
  badge: string;
  patch: Partial<GameSettings>;
}

export const J2_PRIME_PRESETS: J2PrimePresetSpec[] = [
  {
    id: 'balanced',
    title: 'Padrão 100% + Anti-Lag (ARM32/ARM64)',
    subtitle: 'HUD 100% padrão, botões limpos, escala 3D leve e FOV curto para máximo FPS.',
    badge: 'RECOMENDADO',
    patch: {
      j2PrimeMode: true,
      graphicsQuality: 'suave',
      strictFovCulling: true,
      showTouchControls: true,
      hudScale: 1.0,
      uiScale: 1.0,
    },
  },
  {
    id: 'turbo',
    title: 'Turbo Compacto (Telas Pequenas)',
    subtitle: 'Escala 3D 56%, FOV ultra-curto e HUD compacto 88% para telas 540x960.',
    badge: 'EXTRA LEVE',
    patch: {
      j2PrimeMode: true,
      graphicsQuality: 'suave',
      strictFovCulling: true,
      showTouchControls: true,
      hudScale: 0.88,
      uiScale: 0.9,
    },
  },
];
