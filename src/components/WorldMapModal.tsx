import React, { useState } from 'react';
import {
  CheckCircle2,
  Compass,
  ExternalLink,
  Eye,
  Globe,
  Lock,
  MapPin,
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

  const handleActivateInubia = () => {
    onSelectMap('inubia');
    onClose();
  };

  return (
    <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/82 p-3 sm:p-5">
      <div className="w-full max-w-5xl rounded-2xl border border-zinc-800 bg-zinc-950 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-800 bg-zinc-900/90 px-5 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-400">
              <Globe className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold tracking-wider text-white leading-none">
                MODO MAPA REAL — ESCOLHA SEU DESTINO NO MUNDO
              </h2>
              <p className="text-xs text-zinc-400 mt-1">
                Somente Inúbia Paulista (SP, Brasil) está ativo em 3D completo com interiores acessíveis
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

        {/* Main Split: World Map + Selected City Inspector */}
        <div className="grid grid-cols-1 lg:grid-cols-12 overflow-y-auto">
          {/* Interactive World Map Canvas */}
          <div className="lg:col-span-7 p-4 sm:p-5 bg-zinc-950 border-b lg:border-b-0 lg:border-r border-zinc-800 flex flex-col gap-3">
            <div className="relative aspect-[16/9] w-full rounded-xl border border-zinc-800 bg-[#081b2d] overflow-hidden">
              {/* Latitude / Longitude Grid */}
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

                {/* Simplified World Continents */}
                {/* North & Central America */}
                <path
                  d="M9,8 L27,7 L33,13 L29,21 L24,25 L26,29 L22,28 L17,22 L12,17 Z"
                  fill="#1e3a2f"
                  stroke="#334155"
                  strokeWidth="0.35"
                />
                {/* South America */}
                <path
                  d="M27,29 L34,30 L41,36 L38,44 L33,52 L29,51 L27,42 L25,34 Z"
                  fill="#234938"
                  stroke="#475569"
                  strokeWidth="0.35"
                />
                {/* Europe */}
                <path
                  d="M46,10 L58,8 L60,15 L55,19 L47,18 L45,14 Z"
                  fill="#1e3a2f"
                  stroke="#334155"
                  strokeWidth="0.35"
                />
                {/* Africa */}
                <path
                  d="M46,20 L57,20 L62,27 L58,39 L52,44 L48,37 L44,27 Z"
                  fill="#213d30"
                  stroke="#334155"
                  strokeWidth="0.35"
                />
                {/* Asia */}
                <path
                  d="M59,8 L84,9 L91,17 L87,25 L79,28 L72,26 L64,23 L59,18 Z"
                  fill="#1e3a2f"
                  stroke="#334155"
                  strokeWidth="0.35"
                />
                {/* Oceania */}
                <path
                  d="M78,36 L88,35 L90,43 L83,45 L77,41 Z"
                  fill="#1e3a2f"
                  stroke="#334155"
                  strokeWidth="0.35"
                />

                {/* Radar Ring around Inúbia Paulista */}
                <circle
                  cx={35.8}
                  cy={34.8}
                  r="4.2"
                  fill="rgba(16, 185, 129, 0.14)"
                  stroke="#10b981"
                  strokeWidth="0.3"
                  strokeDasharray="1 0.8"
                />
              </svg>

              {/* Clickable City Pins */}
              {WORLD_CITIES.map((city) => {
                const isFocused = focusedCity.id === city.id;
                return (
                  <button
                    key={city.id}
                    type="button"
                    onClick={() => setFocusedCity(city)}
                    style={{ left: `${city.mapX}%`, top: `${city.mapY}%` }}
                    className={`-translate-x-1/2 -translate-y-1/2 absolute flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-bold transition-transform cursor-pointer ${
                      city.active
                        ? isFocused
                          ? 'bg-emerald-500 text-zinc-950 border border-white scale-110 z-20 shadow-lg'
                          : 'bg-emerald-500/90 text-zinc-950 border border-emerald-200 z-10 hover:scale-105'
                        : isFocused
                        ? 'bg-zinc-800 text-zinc-200 border border-amber-400 scale-105 z-10'
                        : 'bg-zinc-900/90 text-zinc-400 border border-zinc-700 hover:text-zinc-200'
                    }`}
                  >
                    {city.active ? (
                      <MapPin className="h-3 w-3 shrink-0" />
                    ) : (
                      <Lock className="h-2.5 w-2.5 shrink-0" />
                    )}
                    <span className="whitespace-nowrap">{city.name}</span>
                  </button>
                );
              })}
            </div>

            {/* Quick City Filter Pills / Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap gap-1.5">
                {WORLD_CITIES.map((city) => (
                  <button
                    key={`btn_${city.id}`}
                    type="button"
                    onClick={() => setFocusedCity(city)}
                    className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                      focusedCity.id === city.id
                        ? city.active
                          ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300'
                          : 'border-amber-500 bg-zinc-900 text-amber-300'
                        : 'border-zinc-800 bg-zinc-900/70 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {city.active ? (
                      <CheckCircle2 className="h-3 w-3 text-emerald-400" />
                    ) : (
                      <Lock className="h-3 w-3 text-zinc-500" />
                    )}
                    {city.name}
                  </button>
                ))}
              </div>
              <span className="text-[11px] text-zinc-400">
                Mapa padrão: Bermuda #2 · Clássico: Bermudas 100x
              </span>
            </div>
          </div>

          {/* Right Column: City Info + Street View Helper */}
          <div className="lg:col-span-5 p-4 sm:p-5 flex flex-col justify-between gap-4 bg-zinc-950">
            <div className="space-y-3.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                        focusedCity.active
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                          : 'bg-zinc-800 text-zinc-400 border border-zinc-700'
                      }`}
                    >
                      {focusedCity.active ? 'ATIVO EM 3D' : 'EM BREVE'}
                    </span>
                    <span className="font-mono-num text-[11px] text-zinc-400">
                      {focusedCity.lat.toFixed(4)}, {focusedCity.lng.toFixed(4)}
                    </span>
                  </div>
                  <h3 className="font-display text-2xl font-bold text-white mt-1.5">
                    {focusedCity.name}
                  </h3>
                  <p className="text-xs text-zinc-400">
                    {focusedCity.region} · {focusedCity.country}
                  </p>
                </div>
              </div>

              <p className="text-xs text-zinc-300 leading-relaxed">
                {focusedCity.description}
              </p>

              {focusedCity.active && focusedCity.streetViewSpots ? (
                <>
                  {/* In-game Street View mode tip */}
                  <div className="rounded-xl border border-sky-500/35 bg-sky-950/25 p-3 space-y-1">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-sky-300">
                      <Eye className="h-3.5 w-3.5" />
                      MODO VISTA DA RUA (1ª PESSOA [V]) DENTRO DO JOGO
                    </div>
                    <p className="text-[11px] text-zinc-300 leading-snug">
                      Pressione <span className="font-bold text-white">[V]</span> durante a partida para alternar para a câmera Street View na altura dos olhos e entrar dentro da Igreja Matriz, Prefeitura, Supermercado, Posto, Escola e casas!
                    </p>
                  </div>

                  {/* External Google Street View reference spots */}
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-400">
                      <Compass className="h-3.5 w-3.5" />
                      AJUDA DO STREET VIEW REAL (REFERÊNCIA DE INÚBIA PAULISTA)
                    </div>
                    <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                      {focusedCity.streetViewSpots.map((spot) => {
                        const svUrl = `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${spot.lat},${spot.lng}&heading=${spot.heading}&pitch=0`;
                        return (
                          <a
                            key={spot.label}
                            href={svUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-900/90 px-3 py-2 text-xs hover:border-emerald-500/60 transition-colors"
                          >
                            <div className="min-w-0">
                              <div className="font-semibold text-white truncate">{spot.label}</div>
                              <div className="text-[10px] text-zinc-400 truncate">{spot.address}</div>
                            </div>
                            <span className="flex items-center gap-1 text-[10px] font-bold text-emerald-400 shrink-0">
                              Street View
                              <ExternalLink className="h-3 w-3" />
                            </span>
                          </a>
                        );
                      })}
                    </div>
                  </div>
                </>
              ) : (
                <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-amber-400">
                    <Lock className="h-4 w-4" />
                    CIDADE BLOQUEADA NO MOMENTO
                  </div>
                  <p className="text-xs text-zinc-400 leading-relaxed">
                    Apenas <span className="text-emerald-400 font-semibold">Inúbia Paulista (SP)</span> está liberada com cidade inteira em 3D e interiores entrando dentro. Selecione Inúbia Paulista no mapa ao lado para jogar agora!
                  </p>
                  <button
                    type="button"
                    onClick={() => setFocusedCity(WORLD_CITIES[0])}
                    className="rounded-lg border border-emerald-500/60 bg-emerald-500/15 px-3 py-1.5 text-xs font-bold text-emerald-300 hover:bg-emerald-500/25 cursor-pointer"
                  >
                    Ir para Inúbia Paulista
                  </button>
                </div>
              )}
            </div>

            {/* Footer CTA Buttons */}
            <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-zinc-800">
              {selectedMap !== 'bermuda2' && (
                <button
                  type="button"
                  onClick={() => {
                    onSelectMap('bermuda2');
                    onClose();
                  }}
                  className="rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-2.5 text-xs font-bold text-zinc-300 hover:text-white cursor-pointer"
                >
                  Voltar p/ Bermuda #2
                </button>
              )}

              <button
                type="button"
                disabled={!focusedCity.active}
                onClick={handleActivateInubia}
                className={`flex-1 rounded-xl py-2.5 px-4 font-display text-sm font-bold tracking-wider transition-all ${
                  focusedCity.active
                    ? 'bg-emerald-500 text-zinc-950 hover:bg-emerald-400 cursor-pointer'
                    : 'bg-zinc-800 text-zinc-500 cursor-not-allowed'
                }`}
              >
                {focusedCity.active
                  ? 'SELECIONAR INÚBIA PAULISTA 3D'
                  : 'CIDADE INDISPONÍVEL'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
