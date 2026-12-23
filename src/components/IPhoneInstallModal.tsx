import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  PlusSquare,
  Share,
  Smartphone,
  Sparkles,
  WifiOff,
  X,
} from 'lucide-react';
import {
  IPHONE_PROFILES,
  IPhoneProfileId,
  loadIPhoneProfile,
  saveIPhoneProfile,
  useOnlineStatus,
  usePWAInstall,
} from '../game/iosCompat';
import { GameSettings } from '../game/types';

interface IPhoneInstallModalProps {
  settings: GameSettings;
  onUpdateSettings: (patch: Partial<GameSettings>) => void;
  onClose: () => void;
}

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;
  return (
    <div className="pointer-events-none fixed bottom-3 left-3 z-50 flex items-center gap-1.5 rounded-lg border border-amber-400/70 bg-zinc-950/95 px-2.5 py-1.5 text-[11px] font-bold text-amber-200 shadow-lg">
      <WifiOff className="h-3.5 w-3.5 text-amber-400" />
      <span>Modo Offline — usando cache do app</span>
    </div>
  );
};

export const IPhoneInstallModal: React.FC<IPhoneInstallModalProps> = ({
  settings,
  onUpdateSettings,
  onClose,
}) => {
  const { isInstallable, isInstalled, device, promptInstall } = usePWAInstall();
  const [selectedProfile, setSelectedProfile] = useState<IPhoneProfileId>(() => loadIPhoneProfile());
  const [copiedLink, setCopiedLink] = useState(false);
  const [appliedMsg, setAppliedMsg] = useState<string | null>(null);

  const shareUrl = useMemo(() => {
    if (typeof window === 'undefined') return '';
    return window.location.origin;
  }, []);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleApplyProfile = (profileId: Exclude<IPhoneProfileId, 'auto'>) => {
    const spec = IPHONE_PROFILES.find((p) => p.id === profileId);
    if (!spec) return;
    saveIPhoneProfile(profileId);
    setSelectedProfile(profileId);
    onUpdateSettings(spec.settingsPatch);
    setAppliedMsg(`Perfil "${spec.label}" aplicado!`);
    window.setTimeout(() => setAppliedMsg(null), 2200);
  };

  const handleAutoOptimize = () => {
    const spec =
      IPHONE_PROFILES.find((p) => p.id === device.suggestedProfile) || IPHONE_PROFILES[1];
    saveIPhoneProfile('auto');
    setSelectedProfile('auto');
    onUpdateSettings(spec.settingsPatch);
    setAppliedMsg(`Ajustado automático para ${spec.label}!`);
    window.setTimeout(() => setAppliedMsg(null), 2200);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3">
      <div className="flex w-full max-w-md max-h-[92dvh] flex-col overflow-hidden rounded-2xl border border-zinc-700 bg-zinc-950 text-zinc-100 shadow-2xl">
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between gap-3 border-b border-zinc-800 px-4 py-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/apple-touch-icon.png"
              alt="Firestorm Royale"
              className="h-11 w-11 shrink-0 rounded-xl border border-amber-400/50 shadow"
            />
            <div className="min-w-0">
              <h2 className="font-display text-base font-black tracking-wide text-white truncate">
                Firestorm no iPhone
              </h2>
              <p className="text-[11px] text-zinc-400 truncate">
                iPhone 6s / 7 / 8 / SE / X / 11 até 18 Pro Max
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Fechar"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-900 text-zinc-300 hover:border-red-400 hover:text-red-300 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
          {isInstalled && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-500/50 bg-emerald-500/15 px-3 py-2 text-xs font-bold text-emerald-200">
              <Check className="h-4 w-4 shrink-0 text-emerald-400" />
              <span>Já está instalado na Tela de Início do seu celular!</span>
            </div>
          )}

          {/* Direct Chromium/Android/Desktop install when available */}
          {isInstallable && !isInstalled && (
            <button
              onClick={() => void promptInstall()}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 py-2.5 text-sm font-black text-zinc-950 hover:brightness-110 cursor-pointer"
            >
              <Download className="h-4 w-4 stroke-[2.5]" />
              <span>Instalar App Agora</span>
            </button>
          )}

          {/* 3-Step iOS Safari Install Guide */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-black uppercase tracking-wider text-amber-400">
                Como colocar na Tela de Início (iOS)
              </span>
              <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[9px] font-bold text-zinc-300">
                Sem App Store
              </span>
            </div>

            {device.isIOS && !device.isSafari && (
              <div className="rounded-lg border border-amber-500/50 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
                Você está fora do <strong>Safari</strong>. Copie o link abaixo e abra no{' '}
                <strong>Safari</strong> para instalar como app!
              </div>
            )}

            <div className="space-y-2">
              <div className="flex items-start gap-2.5 rounded-xl border border-zinc-800 bg-zinc-900/90 p-2.5">
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-cyan-500/20 text-xs font-black text-cyan-300">
                  1
                </div>
                <div className="text-xs text-zinc-200 leading-snug">
                  Abra este jogo no <strong>Safari</strong> do iPhone (funciona do iOS 12 ao iOS 26 / iPhone 18).
                </div>
              </div>

              <div className="flex items-start gap-2.5 rounded-xl border border-zinc-800 bg-zinc-900/90 p-2.5">
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-cyan-500/20 text-cyan-300">
                  <Share className="h-3.5 w-3.5" />
                </div>
                <div className="text-xs text-zinc-200 leading-snug">
                  Toque no botão <strong>Compartilhar</strong> na barra inferior do Safari (quadrado com seta pra cima).
                </div>
              </div>

              <div className="flex items-start gap-2.5 rounded-xl border border-zinc-800 bg-zinc-900/90 p-2.5">
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-300">
                  <PlusSquare className="h-3.5 w-3.5" />
                </div>
                <div className="text-xs text-zinc-200 leading-snug">
                  Role e toque em <strong>Adicionar à Tela de Início</strong> e depois em <strong>Adicionar</strong>. O ícone do <strong>Firestorm</strong> vai aparecer como app nativo!
                </div>
              </div>
            </div>

            {/* Copy Link Box */}
            <div className="flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 p-1.5">
              <div className="flex-1 min-w-0 px-2 font-mono text-[11px] text-zinc-300 truncate">
                {shareUrl}
              </div>
              <button
                onClick={handleCopyLink}
                className="shrink-0 flex items-center gap-1 rounded-lg bg-zinc-800 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-zinc-700 cursor-pointer"
              >
                {copiedLink ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                    <span>Copiado!</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copiar Link</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* iPhone Performance Optimizer */}
          <div className="space-y-2 border-t border-zinc-800 pt-3">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-cyan-400">
                <Smartphone className="h-3.5 w-3.5" />
                <span>Otimizar pro seu iPhone</span>
              </span>
              <button
                onClick={handleAutoOptimize}
                className="flex items-center gap-1 rounded-md border border-cyan-500/50 bg-cyan-500/15 px-2 py-0.5 text-[10px] font-bold text-cyan-200 hover:bg-cyan-500/25 cursor-pointer"
              >
                <Sparkles className="h-3 w-3" />
                <span>Auto</span>
              </button>
            </div>

            <div className="space-y-1.5">
              {IPHONE_PROFILES.map((profile) => {
                const isSelected =
                  selectedProfile === profile.id ||
                  (selectedProfile === 'auto' && device.suggestedProfile === profile.id);
                const matchesGraphic = settings.graphicsQuality === profile.settingsPatch.graphicsQuality;
                return (
                  <button
                    key={profile.id}
                    onClick={() => handleApplyProfile(profile.id)}
                    className={`w-full flex items-center justify-between gap-2 rounded-xl border p-2.5 text-left transition cursor-pointer ${
                      isSelected && matchesGraphic
                        ? 'border-cyan-400 bg-cyan-500/15'
                        : 'border-zinc-800 bg-zinc-900/80 hover:border-zinc-600'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-black text-white">{profile.label}</span>
                        <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[9px] font-black text-amber-300">
                          {profile.badge}
                        </span>
                      </div>
                      <div className="text-[10px] font-semibold text-cyan-300/90 mt-0.5">{profile.models}</div>
                      <div className="text-[10px] text-zinc-400">{profile.desc}</div>
                    </div>
                    {isSelected && matchesGraphic && (
                      <Check className="h-4 w-4 shrink-0 text-cyan-400" />
                    )}
                  </button>
                );
              })}
            </div>

            {appliedMsg && (
              <div className="rounded-lg border border-emerald-500/50 bg-emerald-500/15 px-3 py-1.5 text-center text-[11px] font-bold text-emerald-200">
                {appliedMsg}
              </div>
            )}
          </div>

          {/* Quick iPhone Gaming Tips */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 px-3 py-2 text-[10px] text-zinc-400 leading-relaxed">
            <strong className="text-zinc-200">Dicas no iPhone:</strong> vire o aparelho na{' '}
            <strong>horizontal</strong> para jogar com visão ampla; se não sair som, desligue o{' '}
            <strong>botão silencioso</strong> lateral do iPhone. O ajuste de borda segura protege o notch e a{' '}
            <strong>Dynamic Island</strong> do X até o iPhone 18.
          </div>
        </div>

        <div className="shrink-0 border-t border-zinc-800 p-3">
          <button
            onClick={onClose}
            className="w-full rounded-xl bg-zinc-800 py-2 text-xs font-black text-white hover:bg-zinc-700 cursor-pointer"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
};
