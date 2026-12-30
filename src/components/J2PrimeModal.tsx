import React, { useState } from 'react';
import {
  Check,
  Cpu,
  Gauge,
  HardDrive,
  Sliders,
  Smartphone,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import {
  detectJ2PrimeHardware,
  isJ2PrimeBuild,
  J2_PRIME_PRESETS,
  J2PrimePresetSpec,
} from '../game/j2Prime';
import { GameSettings } from '../game/types';

interface J2PrimeModalProps {
  settings: GameSettings;
  onUpdateSettings: (patch: Partial<GameSettings>) => void;
  onClose: () => void;
}

export const J2PrimeModal: React.FC<J2PrimeModalProps> = ({
  settings,
  onUpdateSettings,
  onClose,
}) => {
  const [feedback, setFeedback] = useState<string | null>(null);
  const isJ2Active = Boolean(settings.j2PrimeMode);
  const isBuildJ2 = isJ2PrimeBuild();
  const isDetectedHw = detectJ2PrimeHardware();
  const hudScale = settings.hudScale ?? 1;

  const showToast = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => setFeedback(null), 2200);
  };

  const handleToggleJ2Mode = () => {
    const next = !isJ2Active;
    onUpdateSettings({
      j2PrimeMode: next,
      ...(next
        ? {
            graphicsQuality: 'suave',
            strictFovCulling: true,
            showTouchControls: true,
            hudScale: settings.hudScale ?? 0.88,
            uiScale: settings.uiScale ?? 0.9,
          }
        : {}),
    });
    showToast(next ? 'Modo J2 Prime ativado!' : 'Modo J2 Prime desativado.');
  };

  const handleApplyPreset = (preset: J2PrimePresetSpec) => {
    onUpdateSettings(preset.patch);
    showToast(`Perfil "${preset.title}" aplicado!`);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-2.5">
      <div className="flex w-full max-w-md max-h-[92dvh] flex-col overflow-hidden rounded-2xl border border-amber-500/50 bg-zinc-950 text-zinc-100 shadow-2xl">
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between gap-2.5 border-b border-zinc-800 px-3.5 py-2.5 bg-zinc-900/90">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-400/50 bg-amber-500/20 text-amber-300">
              <Smartphone className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2 className="font-display text-sm font-black tracking-wide text-white truncate">
                  INTERFACE J2 PRIME
                </h2>
                {isBuildJ2 && (
                  <span className="rounded bg-emerald-500/20 border border-emerald-400/50 px-1.5 py-0.5 text-[9px] font-black text-emerald-300">
                    APK J2
                  </span>
                )}
              </div>
              <p className="text-[10px] text-zinc-400 truncate">
                Galaxy J2 Prime · Android 6.0+ · 1.5 GB RAM · 540×960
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
        <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-3">
          {isDetectedHw && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-[11px] font-bold text-emerald-200">
              <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
              <span>
                {isBuildJ2
                  ? 'Edição APK J2 Prime ativa com otimização automática.'
                  : 'Aparelho leve / Android compacto detectado automaticamente.'}
              </span>
            </div>
          )}

          {/* Main Switch */}
          <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-zinc-900 p-3">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-black text-white">
                <Zap className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                <span>Modo J2 Prime (Ultra Leve)</span>
              </div>
              <p className="mt-0.5 text-[10px] text-zinc-400 leading-snug">
                Reduz resolução 3D (56%), desliga sombras/blur e corta o que não aparece na tela.
              </p>
            </div>
            <button
              type="button"
              onClick={handleToggleJ2Mode}
              className={`shrink-0 rounded-lg border px-3 py-1.5 text-[11px] font-black transition-colors cursor-pointer ${
                isJ2Active
                  ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                  : 'border-zinc-700 bg-zinc-950 text-zinc-400 hover:text-white'
              }`}
            >
              {isJ2Active ? 'ATIVADO' : 'ATIVAR'}
            </button>
          </div>

          {/* Active Hardware Pipeline Grid */}
          <div className="grid grid-cols-3 gap-1.5 text-center">
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/80 p-2">
              <Cpu className="mx-auto h-3.5 w-3.5 text-amber-400" />
              <div className="mt-1 text-[10px] font-black text-white">
                {isJ2Active ? '56% GPU' : 'Padrão'}
              </div>
              <div className="text-[9px] text-zinc-400">Mali-T720</div>
            </div>
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/80 p-2">
              <Gauge className="mx-auto h-3.5 w-3.5 text-emerald-400" />
              <div className="mt-1 text-[10px] font-black text-white">
                {isJ2Active ? 'FOV 145m' : 'Normal'}
              </div>
              <div className="text-[9px] text-zinc-400">Só Visão</div>
            </div>
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/80 p-2">
              <HardDrive className="mx-auto h-3.5 w-3.5 text-cyan-400" />
              <div className="mt-1 text-[10px] font-black text-white">
                {isJ2Active ? 'Sem Blur' : 'Normal'}
              </div>
              <div className="text-[9px] text-zinc-400">RAM 1.5GB</div>
            </div>
          </div>

          {/* Interface Presets */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-amber-400">
              <span className="flex items-center gap-1">
                <Sparkles className="h-3 w-3" />
                Perfis de Interface J2 Prime
              </span>
            </div>
            <div className="space-y-1.5">
              {J2_PRIME_PRESETS.map((preset) => {
                const isSelected =
                  isJ2Active &&
                  Math.abs((settings.hudScale ?? 1) - (preset.patch.hudScale ?? 1)) < 0.05;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleApplyPreset(preset)}
                    className={`w-full flex items-center justify-between gap-2 rounded-xl border p-2.5 text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-amber-400 bg-amber-500/15'
                        : 'border-zinc-800 bg-zinc-900/80 hover:border-zinc-700'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-black text-white">{preset.title}</span>
                        <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[8px] font-black text-amber-300">
                          {preset.badge}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[10px] text-zinc-400 leading-tight">
                        {preset.subtitle}
                      </p>
                    </div>
                    {isSelected && <Check className="h-4 w-4 shrink-0 text-amber-400" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quick HUD / Touch Controls Adjustment */}
          <div className="space-y-2.5 rounded-xl border border-zinc-800 bg-zinc-900/70 p-3">
            <div className="flex items-center gap-1.5 text-[11px] font-black text-zinc-200">
              <Sliders className="h-3.5 w-3.5 text-amber-400" />
              <span>Ajuste Rápido da Tela 540×960</span>
            </div>

            <div>
              <div className="flex justify-between text-[11px] text-zinc-300 mb-1">
                <span>Tamanho dos Botões (HUD)</span>
                <span className="font-mono-num font-bold text-amber-400">
                  {Math.round(hudScale * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.75}
                max={1.25}
                step={0.02}
                value={hudScale}
                onChange={(e) => onUpdateSettings({ hudScale: Number(e.target.value) })}
                className="w-full accent-amber-400"
              />
            </div>

            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="text-zinc-300 font-semibold">Controles Touch na Tela</span>
              <button
                type="button"
                onClick={() => onUpdateSettings({ showTouchControls: !settings.showTouchControls })}
                className={`rounded-lg border px-2.5 py-1 text-[10px] font-black cursor-pointer ${
                  settings.showTouchControls
                    ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                    : 'border-zinc-700 bg-zinc-950 text-zinc-400'
                }`}
              >
                {settings.showTouchControls ? 'ATIVADO' : 'DESATIVADO'}
              </button>
            </div>
          </div>

          {/* Dedicated APK J2 Prime Info */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-2.5 text-[10px] text-zinc-300 leading-relaxed">
            <div className="font-black text-amber-300 mb-0.5">
              APK Dedicado para Galaxy J2 Prime
            </div>
            Compatível com <strong>Android 6.0 (API 23)</strong>, arquitetura{' '}
            <strong>32-bit armeabi-v7a</strong>, memória <strong>largeHeap</strong> e mídia
            compactada mantendo todas as interfaces, salas online, voz, carros e builds.
          </div>

          {feedback && (
            <div className="rounded-lg border border-emerald-400/60 bg-emerald-500/20 px-3 py-1.5 text-center text-[11px] font-black text-emerald-200">
              {feedback}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
