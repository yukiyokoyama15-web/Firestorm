import { DailyMission, DailyMissionsState } from './types';

const STORAGE_KEY = 'fsr_daily_missions_v1';

function todayKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function createDailyMissions(): DailyMission[] {
  return [
    {
      id: 'play_3',
      type: 'play_matches',
      title: 'Jogar 3 Partidas',
      description: 'Entre e finalize 3 partidas em qualquer modo de jogo.',
      target: 3,
      progress: 0,
      rewardCoins: 150,
      rewardXp: 120,
      claimed: false,
    },
    {
      id: 'kills_5',
      type: 'kills',
      title: 'Conseguir 5 Abates',
      description: 'Elimine 5 adversários durante suas partidas.',
      target: 5,
      progress: 0,
      rewardCoins: 220,
      rewardXp: 180,
      claimed: false,
    },
    {
      id: 'damage_800',
      type: 'damage',
      title: 'Causar 800 de Dano',
      description: 'Cause 800 pontos de dano total em combate.',
      target: 800,
      progress: 0,
      rewardCoins: 200,
      rewardXp: 150,
      claimed: false,
    },
    {
      id: 'emote_1',
      type: 'use_emote',
      title: 'Mandar 1 Emote [T]',
      description: 'Pressione T e use qualquer emote no Lobby ou na partida.',
      target: 1,
      progress: 0,
      rewardCoins: 100,
      rewardXp: 80,
      claimed: false,
    },
    {
      id: 'booyah_1',
      type: 'booyah',
      title: 'Conquistar 1 Booyah!',
      description: 'Termine uma partida em 1º lugar (#1).',
      target: 1,
      progress: 0,
      rewardCoins: 350,
      rewardXp: 300,
      claimed: false,
    },
  ];
}

export function loadMissionsState(): DailyMissionsState {
  const today = todayKey();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<DailyMissionsState>;
      const coins = typeof parsed.coins === 'number' && parsed.coins > 0 ? parsed.coins : 1500;
      const xp = typeof parsed.xp === 'number' ? parsed.xp : 0;
      if (parsed.dateKey === today && Array.isArray(parsed.missions) && parsed.missions.length > 0) {
        return {
          dateKey: today,
          coins,
          xp,
          missions: parsed.missions,
        };
      }
      // Keep accumulated coins & XP when resetting daily missions for a new day
      const resetState: DailyMissionsState = {
        dateKey: today,
        coins,
        xp,
        missions: createDailyMissions(),
      };
      saveMissionsState(resetState);
      return resetState;
    }
  } catch {
    // ignore corrupted local storage
  }

  const fresh: DailyMissionsState = {
    dateKey: today,
    coins: 1500,
    xp: 0,
    missions: createDailyMissions(),
  };
  saveMissionsState(fresh);
  return fresh;
}

export function saveMissionsState(state: DailyMissionsState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

export function recordMatchMissions(
  kills: number,
  damageDealt: number,
  booyah: boolean
): DailyMissionsState {
  const state = loadMissionsState();
  const nextMissions = state.missions.map((m) => {
    if (m.claimed) return m;
    let delta = 0;
    if (m.type === 'play_matches') delta = 1;
    else if (m.type === 'kills') delta = Math.max(0, kills);
    else if (m.type === 'damage') delta = Math.max(0, Math.round(damageDealt));
    else if (m.type === 'booyah' && booyah) delta = 1;
    if (delta === 0) return m;
    return {
      ...m,
      progress: Math.min(m.target, m.progress + delta),
    };
  });
  const next: DailyMissionsState = { ...state, missions: nextMissions };
  saveMissionsState(next);
  return next;
}

export function recordEmoteMission(): DailyMissionsState {
  const state = loadMissionsState();
  const nextMissions = state.missions.map((m) => {
    if (m.claimed || m.type !== 'use_emote') return m;
    return { ...m, progress: Math.min(m.target, m.progress + 1) };
  });
  const next: DailyMissionsState = { ...state, missions: nextMissions };
  saveMissionsState(next);
  return next;
}

export function claimMissionReward(missionId: string): DailyMissionsState {
  const state = loadMissionsState();
  let addedCoins = 0;
  let addedXp = 0;
  const nextMissions = state.missions.map((m) => {
    if (m.id === missionId && !m.claimed && m.progress >= m.target) {
      addedCoins += m.rewardCoins;
      addedXp += m.rewardXp;
      return { ...m, claimed: true };
    }
    return m;
  });
  const next: DailyMissionsState = {
    ...state,
    coins: state.coins + addedCoins,
    xp: state.xp + addedXp,
    missions: nextMissions,
  };
  saveMissionsState(next);
  return next;
}

export function getLevelFromXp(xp: number): {
  level: number;
  currentLevelXp: number;
  nextLevelXp: number;
  pct: number;
} {
  const perLevel = 250;
  const safeXp = Math.max(0, xp);
  const level = Math.floor(safeXp / perLevel) + 1;
  const currentLevelXp = safeXp % perLevel;
  const pct = Math.min(100, Math.round((currentLevelXp / perLevel) * 100));
  return { level, currentLevelXp, nextLevelXp: perLevel, pct };
}

export function spendCoins(amount: number): DailyMissionsState {
  const state = loadMissionsState();
  const next: DailyMissionsState = {
    ...state,
    coins: Math.max(0, state.coins - amount),
  };
  saveMissionsState(next);
  return next;
}

export function addCoins(amount: number): DailyMissionsState {
  const state = loadMissionsState();
  const next: DailyMissionsState = {
    ...state,
    coins: state.coins + amount,
  };
  saveMissionsState(next);
  return next;
}

