import { useEffect, useState } from 'react';
import { GameSettings } from './types';

export type IPhoneProfileId = 'auto' | 'classic' | 'balanced' | 'pro';

export interface IPhoneProfileSpec {
  id: Exclude<IPhoneProfileId, 'auto'>;
  label: string;
  models: string;
  desc: string;
  badge: string;
  settingsPatch: Partial<GameSettings>;
}

export const IPHONE_PROFILES: IPhoneProfileSpec[] = [
  {
    id: 'classic',
    label: 'iPhone Antigo',
    models: '6s · 7 · 8 · SE · X · XR · 11',
    desc: 'Gráfico Suave, mais FPS e menos aquecimento.',
    badge: 'LEVE',
    settingsPatch: {
      graphicsQuality: 'suave',
      showTouchControls: true,
      hudScale: 0.92,
      uiScale: 0.9,
    },
  },
  {
    id: 'balanced',
    label: 'iPhone Padrão',
    models: '12 · 13 · 14 · 15 (Mini / Plus)',
    desc: 'Equilíbrio ideal entre visual bonito e fluidez.',
    badge: 'EQUILÍBRIO',
    settingsPatch: {
      graphicsQuality: 'padrao',
      showTouchControls: true,
      hudScale: 1.0,
      uiScale: 1.0,
    },
  },
  {
    id: 'pro',
    label: 'iPhone Novo / Pro',
    models: '15 Pro · 16 · 17 · 18 Pro Max',
    desc: 'Gráfico Ultra com alta nitidez e controles suaves.',
    badge: 'ULTRA',
    settingsPatch: {
      graphicsQuality: 'ultra',
      showTouchControls: true,
      hudScale: 1.02,
      uiScale: 1.0,
    },
  },
];

const IOS_PROFILE_KEY = 'fsr_ios_profile_v1';

export function loadIPhoneProfile(): IPhoneProfileId {
  try {
    const val = localStorage.getItem(IOS_PROFILE_KEY);
    if (val === 'classic' || val === 'balanced' || val === 'pro' || val === 'auto') {
      return val;
    }
    return 'auto';
  } catch {
    return 'auto';
  }
}

export function saveIPhoneProfile(profile: IPhoneProfileId): void {
  try {
    localStorage.setItem(IOS_PROFILE_KEY, profile);
  } catch {
    // ignore storage errors
  }
}

export interface IOSDeviceInfo {
  isIOS: boolean;
  isSafari: boolean;
  isStandalone: boolean;
  suggestedProfile: Exclude<IPhoneProfileId, 'auto'>;
  tierLabel: string;
}

export function detectIOSDevice(): IOSDeviceInfo {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      isIOS: false,
      isSafari: false,
      isStandalone: false,
      suggestedProfile: 'balanced',
      tierLabel: 'Padrão',
    };
  }
  const ua = navigator.userAgent || '';
  const isIOS =
    /iPhone|iPad|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isNonSafariIOS = /CriOS|FxiOS|EdgiOS|OPiOS|Instagram|FBAN|FBAV|TikTok|Bytedance/i.test(ua);
  const isSafari = isIOS && /Safari/i.test(ua) && !isNonSafariIOS;
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)')?.matches === true ||
    (navigator as unknown as { standalone?: boolean }).standalone === true;

  const w = Math.min(window.screen?.width || 390, window.screen?.height || 844);
  const h = Math.max(window.screen?.width || 390, window.screen?.height || 844);
  const dpr = window.devicePixelRatio || 2;
  const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory || 0;

  let suggestedProfile: Exclude<IPhoneProfileId, 'auto'> = 'balanced';
  let tierLabel = 'iPhone 12–15';

  if (h <= 736 || (w <= 375 && dpr <= 2) || (mem > 0 && mem <= 3)) {
    suggestedProfile = 'classic';
    tierLabel = 'iPhone Antigo (6s–11)';
  } else if (h >= 852 && dpr >= 3) {
    suggestedProfile = 'pro';
    tierLabel = 'iPhone Pro / 16–18';
  }

  return { isIOS, isSafari, isStandalone, suggestedProfile, tierLabel };
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [device, setDevice] = useState<IOSDeviceInfo>(() => detectIOSDevice());
  const [isInstalled, setIsInstalled] = useState(device.isStandalone);

  useEffect(() => {
    const info = detectIOSDevice();
    setDevice(info);
    setIsInstalled(info.isStandalone);

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const promptInstall = async (): Promise<boolean> => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    device,
    promptInstall,
  };
}

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return isOnline;
}
