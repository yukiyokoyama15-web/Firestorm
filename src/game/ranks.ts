export type RankTierId = 'bronze' | 'prata' | 'ouro' | 'platina' | 'diamante' | 'mestre';

export interface RankTierDefinition {
  id: RankTierId;
  label: string;
  minRp: number;
  maxRp: number | null;
  textColor: string;
  badgeClass: string;
  barClass: string;
  borderClass: string;
  glowColor: string;
  primaryHex: string;
  secondaryHex: string;
  rimHex: string;
  description: string;
}

export interface RankInfo extends RankTierDefinition {
  rp: number;
  tierIndex: number;
  nextTier: RankTierDefinition | null;
  progressPct: number;
  rpToNext: number;
}

export const RANK_TIERS: RankTierDefinition[] = [
  {
    id: 'bronze',
    label: 'Bronze',
    minRp: 0,
    maxRp: 1099,
    textColor: 'text-orange-300',
    badgeClass: 'bg-orange-950/80 border-orange-500/50 text-orange-300',
    barClass: 'from-amber-700 via-orange-500 to-amber-400',
    borderClass: 'border-orange-500/50',
    glowColor: 'rgba(234, 88, 12, 0.45)',
    primaryHex: '#c2410c',
    secondaryHex: '#fdba74',
    rimHex: '#7c2d12',
    description: 'Patente inicial dos sobreviventes em treinamento.',
  },
  {
    id: 'prata',
    label: 'Prata',
    minRp: 1100,
    maxRp: 1249,
    textColor: 'text-slate-200',
    badgeClass: 'bg-slate-800/80 border-slate-400/50 text-slate-200',
    barClass: 'from-slate-500 via-slate-300 to-white',
    borderClass: 'border-slate-400/50',
    glowColor: 'rgba(203, 213, 225, 0.4)',
    primaryHex: '#94a3b8',
    secondaryHex: '#f8fafc',
    rimHex: '#475569',
    description: 'Combatente consistente com primeiras eliminações.',
  },
  {
    id: 'ouro',
    label: 'Ouro',
    minRp: 1250,
    maxRp: 1449,
    textColor: 'text-amber-300',
    badgeClass: 'bg-amber-950/80 border-amber-400/60 text-amber-300',
    barClass: 'from-amber-500 via-yellow-400 to-yellow-200',
    borderClass: 'border-amber-400/60',
    glowColor: 'rgba(250, 204, 21, 0.45)',
    primaryHex: '#eab308',
    secondaryHex: '#fef08a',
    rimHex: '#a16207',
    description: 'Veterano tático que domina a zona segura.',
  },
  {
    id: 'platina',
    label: 'Platina',
    minRp: 1450,
    maxRp: 1699,
    textColor: 'text-teal-300',
    badgeClass: 'bg-teal-950/80 border-teal-400/60 text-teal-300',
    barClass: 'from-teal-500 via-emerald-300 to-cyan-200',
    borderClass: 'border-teal-400/60',
    glowColor: 'rgba(45, 212, 191, 0.45)',
    primaryHex: '#14b8a6',
    secondaryHex: '#99f6e4',
    rimHex: '#0f766e',
    description: 'Atirador de elite temido nas trocações finais.',
  },
  {
    id: 'diamante',
    label: 'Diamante',
    minRp: 1700,
    maxRp: 1999,
    textColor: 'text-sky-300',
    badgeClass: 'bg-sky-950/80 border-sky-400/60 text-sky-300',
    barClass: 'from-blue-500 via-sky-400 to-cyan-200',
    borderClass: 'border-sky-400/60',
    glowColor: 'rgba(56, 189, 248, 0.5)',
    primaryHex: '#0284c7',
    secondaryHex: '#bae6fd',
    rimHex: '#0369a1',
    description: 'Alto nível competitivo rumo ao topo do servidor.',
  },
  {
    id: 'mestre',
    label: 'Mestre',
    minRp: 2000,
    maxRp: null,
    textColor: 'text-rose-300',
    badgeClass: 'bg-rose-950/85 border-amber-400/70 text-rose-200',
    barClass: 'from-rose-600 via-amber-400 to-yellow-200',
    borderClass: 'border-rose-400/70',
    glowColor: 'rgba(244, 63, 94, 0.55)',
    primaryHex: '#e11d48',
    secondaryHex: '#fde047',
    rimHex: '#9f1239',
    description: 'Patente suprema reservada às lendas de Firestorm.',
  },
];

export function getRankInfo(rawRp: number): RankInfo {
  const rp = Math.max(0, Math.round(Number.isFinite(rawRp) ? rawRp : 1000));
  let tierIndex = 0;
  for (let i = RANK_TIERS.length - 1; i >= 0; i--) {
    if (rp >= RANK_TIERS[i].minRp) {
      tierIndex = i;
      break;
    }
  }
  const tier = RANK_TIERS[tierIndex];
  const nextTier = tierIndex < RANK_TIERS.length - 1 ? RANK_TIERS[tierIndex + 1] : null;

  let progressPct = 100;
  let rpToNext = 0;
  if (nextTier) {
    const span = Math.max(1, nextTier.minRp - tier.minRp);
    progressPct = Math.max(0, Math.min(100, ((rp - tier.minRp) / span) * 100));
    rpToNext = Math.max(0, nextTier.minRp - rp);
  }

  return {
    ...tier,
    rp,
    tierIndex,
    nextTier,
    progressPct,
    rpToNext,
  };
}
