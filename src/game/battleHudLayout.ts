import type { CSSProperties } from 'react';

export type BattleHudItemId =
  | 'leftCombat'
  | 'gearMed'
  | 'tactical'
  | 'joystick'
  | 'fire'
  | 'aim'
  | 'jump'
  | 'crouch'
  | 'prone'
  | 'reload'
  | 'quickGel';

export interface BattleHudItemTransform {
  dx: number;
  dy: number;
  scale?: number;
}

export type BattleHudLayout = Partial<Record<BattleHudItemId, BattleHudItemTransform>>;

export type BattleHudPresetId = 'padrao' | 'tres_dedos' | 'quatro_dedos' | 'canhoto';

export const BATTLE_HUD_STORAGE_KEY = 'fsr_battle_hud_layout';

export interface BattleHudMeta {
  id: BattleHudItemId;
  label: string;
}

export const BATTLE_HUD_ITEMS: BattleHudMeta[] = [
  { id: 'fire', label: 'Atirar' },
  { id: 'joystick', label: 'Analógico' },
  { id: 'aim', label: 'Mira' },
  { id: 'jump', label: 'Pulo' },
  { id: 'crouch', label: 'Agachar' },
  { id: 'prone', label: 'Deitar' },
  { id: 'reload', label: 'Recarregar' },
  { id: 'quickGel', label: 'Gel / Usar' },
  { id: 'leftCombat', label: 'Correr / Tiro E.' },
  { id: 'gearMed', label: 'Mochila / Kit' },
  { id: 'tactical', label: 'Tático (Gel/C4)' },
];

export const BATTLE_HUD_PRESETS: Record<
  BattleHudPresetId,
  { id: BattleHudPresetId; label: string; desc: string; layout: BattleHudLayout }
> = {
  padrao: {
    id: 'padrao',
    label: 'Padrão',
    desc: 'Layout clássico equilibrado',
    layout: {},
  },
  tres_dedos: {
    id: 'tres_dedos',
    label: '3 Dedos',
    desc: 'Tiro esquerdo no topo + gel rápido',
    layout: {
      leftCombat: { dx: -52, dy: -54, scale: 1.12 },
      fire: { dx: -6, dy: -18, scale: 1.1 },
      aim: { dx: -16, dy: -26, scale: 1.05 },
      jump: { dx: 4, dy: -22, scale: 1.05 },
      crouch: { dx: -12, dy: -8, scale: 1.05 },
      quickGel: { dx: -18, dy: -12, scale: 1.15 },
    },
  },
  quatro_dedos: {
    id: 'quatro_dedos',
    label: '4 Dedos',
    desc: 'Mira e agachar elevados p/ garra',
    layout: {
      leftCombat: { dx: -58, dy: -66, scale: 1.16 },
      aim: { dx: -6, dy: -158, scale: 1.1 },
      reload: { dx: -76, dy: -140, scale: 1.0 },
      jump: { dx: 2, dy: -36, scale: 1.08 },
      crouch: { dx: -20, dy: -24, scale: 1.1 },
      prone: { dx: -22, dy: -18, scale: 0.96 },
      quickGel: { dx: -28, dy: -4, scale: 1.16 },
      fire: { dx: -4, dy: -16, scale: 1.12 },
    },
  },
  canhoto: {
    id: 'canhoto',
    label: 'Canhoto',
    desc: 'Controles mais próximos ao centro/esq.',
    layout: {
      leftCombat: { dx: 24, dy: -20, scale: 1.05 },
      fire: { dx: -58, dy: -8, scale: 1.15 },
      aim: { dx: -80, dy: -22, scale: 1.05 },
      jump: { dx: -68, dy: -20, scale: 1.05 },
      crouch: { dx: -82, dy: -6, scale: 1.0 },
      reload: { dx: -76, dy: -18, scale: 1.0 },
      quickGel: { dx: -70, dy: 0, scale: 1.05 },
      gearMed: { dx: 6, dy: -10, scale: 1.0 },
      tactical: { dx: 12, dy: -8, scale: 1.0 },
    },
  },
};

export function loadBattleHudLayout(): BattleHudLayout {
  try {
    const raw = localStorage.getItem(BATTLE_HUD_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const clean: BattleHudLayout = {};
    for (const meta of BATTLE_HUD_ITEMS) {
      const entry = (parsed as Record<string, unknown>)[meta.id];
      if (entry && typeof entry === 'object') {
        const obj = entry as Record<string, unknown>;
        const dx = typeof obj.dx === 'number' && Number.isFinite(obj.dx) ? obj.dx : 0;
        const dy = typeof obj.dy === 'number' && Number.isFinite(obj.dy) ? obj.dy : 0;
        const scale =
          typeof obj.scale === 'number' && Number.isFinite(obj.scale)
            ? Math.max(0.65, Math.min(1.6, obj.scale))
            : 1;
        clean[meta.id] = { dx, dy, scale };
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function saveBattleHudLayout(layout: BattleHudLayout): void {
  try {
    localStorage.setItem(BATTLE_HUD_STORAGE_KEY, JSON.stringify(layout));
  } catch {
    // ignore storage quota / privacy mode
  }
}

export function getHudItemOffset(
  layout: BattleHudLayout | undefined,
  id: BattleHudItemId
): { dx: number; dy: number; scale: number } {
  const entry = layout?.[id];
  return {
    dx: entry?.dx ?? 0,
    dy: entry?.dy ?? 0,
    scale: entry?.scale ?? 1,
  };
}

export function getHudItemTransformStyle(
  layout: BattleHudLayout | undefined,
  id: BattleHudItemId,
  extraTransform = ''
): CSSProperties {
  const { dx, dy, scale } = getHudItemOffset(layout, id);
  const parts: string[] = [];
  if (dx !== 0 || dy !== 0) parts.push(`translate(${Math.round(dx)}px, ${Math.round(dy)}px)`);
  if (scale !== 1) parts.push(`scale(${scale.toFixed(2)})`);
  if (extraTransform) parts.push(extraTransform);
  return parts.length > 0 ? { transform: parts.join(' ') } : {};
}
