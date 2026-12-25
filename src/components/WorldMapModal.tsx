import React, { useState } from 'react';
import {
  CheckCircle2,
  Globe,
  Lock,
  X,
} from 'lucide-react';
import { WORLD_CITIES, WorldCityPoint } from '../game/constants';
import { MapId } from '../game/types';

interface WorldMapModalProps {
  selectedMap: MapId;
  onSelectMap: (mapId: MapId) => void;
  onClose: () => void;
}

export const WorldMapModal: React.FC<WorldMapModalProps> = ({
  selectedMap,
  onSelectMap,
  onClose,
}) => {
  const [focusedCity, setFocusedCity] = useState<WorldCityPoint>(WORLD_CITIES[0]);

  return (
    <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/82 p-3 sm:p-5">
      <div className="w-full max-w-4xl rounded-2xl border border-zinc-800 bg-zinc-950 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-800 bg-zinc-900/90 px-5 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-400">
              <Globe className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold tracking-wider text-white leading-none">
                MAPAS DISPONÍVEIS
              </h2>
              <p className="text-xs text-zinc-400 mt-1">
                Cidades reais em breve · Jogue agora em Bermuda #2, Lagoa Paraíso ou Bermudas 100x
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            aria-label="Fechar Mapa Mundial"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-900 text-zinc-300 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Main Split */}
        <div className="grid grid-cols-1 lg:grid-cols-12 overflow-y-auto">
          <div className="lg:col-span-7 p-4 sm:p-5 bg-zinc-950 border-b lg:border-b-0 lg:border-r border-zinc-800 flex flex-col gap-3">
            <div className="relative aspect-[16/9] w-full rounded-xl border border-zinc-800 bg-[#081b2d] overflow-hidden">
              <svg viewBox="0 0 100 56" className="h-full w-full">
                <defs>
                  <pattern id="world-grid" width="10" height="10" patternUnits="userSpaceOnUse">
                    <path
                      d="M 10 0 L 0 0 0 10"
                      fill="none"
                      stroke="rgba(56, 189, 248, 0.1)"
                      strokeWidth="0.2"
                    />
                  </pattern>
                </defs>
                <rect width="100" height="56" fill="url(#world-grid)" />
                <path d="M9,8 L27,7 L33,13 L29,21 L24,25 L26,29 L22,28 L17,22 L12,17 Z" fill="#1e3a2f" stroke="#334155" strokeWidth="0.35" />
                <path d="M27,29 L34,30 L41,36 L38,44 L33,52 L29,51 L27,42 L25,34 Z" fill="#234938" stroke="#475569" strokeWidth="0.35" />
                <path d="M46,10 L58,8 L60,15 L55,19 L47,18 L45,14 Z" fill="#1e3a2f" stroke="#334155" strokeWidth="0.35" />
                <path d="M46,20 L57,20 L62,27 L58,39 L52,44 L48,37 L44,27 Z" fill="#213d30" stroke="#334155" strokeWidth="0.35" />
                <path d="M59,8 L84,9 L91,17 L87,25 L79,28 L72,26 L64,23 L59,18 Z" fill="#1e3a2f" stroke="#334155" strokeWidth="0.35" />
                <path d="M78,36 L88,35 L90,43 L83,45 L77,41 Z" fill="#1e3a2f" stroke="#334155" strokeWidth="0.35" />
              </svg>

              {WORLD_CITIES.map((city) => {
                const isFocused = focusedCity.id === city.id;
                return (
                  <button
                    key={city.id}
                    type="button"
                    onClick={() => setFocusedCity(city)}
                    style={{ left: `${city.mapX}%`, top: `${city.mapY}%` }}
                    className={`-translate-x-1/2 -translate-y-1/2 absolute flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-bold transition-transform cursor-pointer ${
                      isFocused
                        ? 'bg-zinc-800 text-zinc-200 border border-amber-400 scale-105 z-10'
                        : 'bg-zinc-900/90 text-zinc-400 border border-zinc-700 hover:text-zinc-200'
                    }`}
                  >
                    <Lock className="h-2.5 w-2.5 shrink-0" />
                    <span className="whitespace-nowrap">{city.name}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {WORLD_CITIES.map((city) => (
                <button
                  key={`btn_${city.id}`}
                  type="button"
                  onClick={() => setFocusedCity(city)}
                  className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                    focusedCity.id === city.id
                      ? 'border-amber-500 bg-zinc-900 text-amber-300'
                      : 'border-zinc-800 bg-zinc-900/70 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Lock className="h-3 w-3 text-zinc-500" />
                  {city.name}
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-5 p-4 sm:p-5 flex flex-col justify-between gap-4 bg-zinc-950">
            <div className="space-y-3">
              <div>
                <span className="rounded px-2 py-0.5 text-[10px] font-bold uppercase bg-zinc-800 text-zinc-400 border border-zinc-700">
                  EM BREVE
                </span>
                <h3 className="font-display text-2xl font-bold text-white mt-1.5">
                  {focusedCity.name}
                </h3>
                <p className="text-xs text-zinc-400">
                  {focusedCity.region} · {focusedCity.country}
                </p>
              </div>

              <p className="text-xs text-zinc-300 leading-relaxed">
                {focusedCity.description}
              </p>

              <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-3 space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-emerald-400">
                  <CheckCircle2 className="h-4 w-4" />
                  MAPAS PRONTOS PARA JOGAR
                </div>
                <div className="grid grid-cols-1 gap-1.5">
                  {(
                    [
                      { id: 'bermuda2', label: 'Bermuda #2 · Natal na Neve' },
                      { id: 'laguna', label: 'Lagoa Paraíso · Natal na Neve' },
                      { id: 'bermuda', label: 'Ilha Bermudas 100x · Natal na Neve' },
                      { id: 'metropole', label: 'Metrópole C4 · Prédios Destrutíveis' },
                      { id: 'ruina', label: 'Distrito Demolição · Estruturas com Física' },
                      { id: 'sandbox', label: 'Modo Sandbox · Imortal, Infinito e Mega Prédios' },
                    ] as Array<{ id: MapId; label: string }>
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        onSelectMap(m.id);
                        onClose();
                      }}
                      className={`rounded-lg border px-3 py-2 text-left text-xs font-bold transition-colors cursor-pointer ${
                        selectedMap === m.id
                          ? 'border-amber-400 bg-amber-500/15 text-amber-300'
                          : 'border-zinc-700 bg-zinc-950 text-zinc-200 hover:border-emerald-400'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="w-full rounded-xl bg-amber-500 py-2.5 px-4 font-display text-sm font-bold tracking-wider text-zinc-950 hover:bg-amber-400 cursor-pointer"
            >
              FECHAR
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
