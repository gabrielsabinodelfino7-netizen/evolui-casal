import { addDays, getMondayKey, getWeekDateKeys } from './utils.js';

export const WORKOUT_TYPES = {
  strength: { label: 'Musculação', mets: { light: 3.5, moderate: 5.0, high: 6.5 } },
  cardio: { label: 'Cardio / Corrida', mets: { light: 6.0, moderate: 8.5, high: 11.0 } },
  walk: { label: 'Caminhada', mets: { light: 2.8, moderate: 3.8, high: 4.8 } },
  swim: { label: 'Natação', mets: { light: 5.5, moderate: 7.5, high: 9.8 } },
  cycling: { label: 'Ciclismo', mets: { light: 4.5, moderate: 7.0, high: 9.5 } },
  hiit: { label: 'Funcional / HIIT', mets: { light: 5.5, moderate: 8.0, high: 10.5 } },
  mobility: { label: 'Yoga / Mobilidade', mets: { light: 2.3, moderate: 3.2, high: 4.2 } }
};

export const INTENSITY_LABELS = {
  light: 'Leve',
  moderate: 'Moderada',
  high: 'Alta'
};

export const ACTIVITY_FACTORS = [
  {
    value: 1.2,
    label: 'Sedentário',
    tag: '1.20',
    desc: 'Trabalho sentado o dia todo (escritório ou home office) e pouco deslocamento a pé (menos de 4 mil passos/dia).'
  },
  {
    value: 1.25,
    label: 'Leve',
    tag: '1.25 · Recomendado',
    desc: 'Maior parte do dia sentado, mas faz tarefas de casa ou pequenas caminhadas (~4 a 6,5 mil passos/dia).'
  },
  {
    value: 1.35,
    label: 'Moderado',
    tag: '1.35',
    desc: 'Passa boa parte do dia em pé ou caminhando no trabalho e na rotina (~6,5 a 9,5 mil passos/dia).'
  },
  {
    value: 1.45,
    label: 'Ativo',
    tag: '1.45',
    desc: 'Rotina física intensa fora da academia, quase o dia inteiro em movimento (mais de 9,5 mil passos/dia).'
  }
];

/**
 * Cumulative Flame Progression:
 * 3d (+3) -> 7d (+4) -> 12d (+5) -> 18d (+6) -> 25d (+7) -> 33d (+8) -> 42d (+9) -> 52d (+10) ...
 */
export const FLAME_TIERS = [
  {
    id: 'off',
    name: 'Chama apagada',
    minDays: 0,
    stepLabel: 'Início',
    flameA: '#94A3B8',
    flameB: '#64748B',
    core: '#CBD5E1',
    glow: 'rgba(148, 163, 184, 0.22)',
    badgeBg: 'rgba(148, 163, 184, 0.16)',
    badgeInkLight: '#475569',
    badgeInkDark: '#CBD5E1',
    border: 'rgba(148, 163, 184, 0.35)'
  },
  {
    id: 'spark',
    name: 'Primeira faísca',
    minDays: 1,
    stepLabel: '1–2 dias',
    flameA: '#FDE047',
    flameB: '#EAB308',
    core: '#FEF9C3',
    glow: 'rgba(234, 179, 8, 0.32)',
    badgeBg: 'rgba(234, 179, 8, 0.18)',
    badgeInkLight: '#854D0E',
    badgeInkDark: '#FDE047',
    border: 'rgba(234, 179, 8, 0.45)'
  },
  {
    id: 'gold',
    name: 'Chama dourada',
    minDays: 3,
    stepLabel: '3 dias',
    flameA: '#FBBF24',
    flameB: '#D97706',
    core: '#FEF3C7',
    glow: 'rgba(245, 158, 11, 0.38)',
    badgeBg: 'rgba(245, 158, 11, 0.18)',
    badgeInkLight: '#92400E',
    badgeInkDark: '#FCD34D',
    border: 'rgba(245, 158, 11, 0.48)'
  },
  {
    id: 'orange',
    name: 'Chama laranja',
    minDays: 7,
    stepLabel: '+4 dias (dia 7)',
    flameA: '#FB923C',
    flameB: '#EA580C',
    core: '#FFEDD5',
    glow: 'rgba(234, 88, 12, 0.40)',
    badgeBg: 'rgba(234, 88, 12, 0.18)',
    badgeInkLight: '#9A3412',
    badgeInkDark: '#FDBA74',
    border: 'rgba(249, 115, 22, 0.50)'
  },
  {
    id: 'ember',
    name: 'Brasa viva',
    minDays: 12,
    stepLabel: '+5 dias (dia 12)',
    flameA: '#EF4444',
    flameB: '#B91C1C',
    core: '#FDE047',
    glow: 'rgba(239, 68, 68, 0.42)',
    badgeBg: 'rgba(220, 38, 38, 0.18)',
    badgeInkLight: '#991B1B',
    badgeInkDark: '#FCA5A5',
    border: 'rgba(239, 68, 68, 0.52)'
  },
  {
    id: 'white',
    name: 'Chama branca',
    minDays: 18,
    stepLabel: '+6 dias (dia 18)',
    flameA: '#F8FAFC',
    flameB: '#94A3B8',
    core: '#FFFFFF',
    glow: 'rgba(226, 232, 240, 0.48)',
    badgeBg: 'rgba(148, 163, 184, 0.20)',
    badgeInkLight: '#1E293B',
    badgeInkDark: '#F8FAFC',
    border: 'rgba(226, 232, 240, 0.65)'
  },
  {
    id: 'blue',
    name: 'Chama azul',
    minDays: 25,
    stepLabel: '+7 dias (dia 25)',
    flameA: '#38BDF8',
    flameB: '#1D4ED8',
    core: '#E0F2FE',
    glow: 'rgba(56, 189, 248, 0.44)',
    badgeBg: 'rgba(37, 99, 235, 0.18)',
    badgeInkLight: '#1E40AF',
    badgeInkDark: '#7DD3FC',
    border: 'rgba(56, 189, 248, 0.55)'
  },
  {
    id: 'violet',
    name: 'Chama violeta',
    minDays: 33,
    stepLabel: '+8 dias (dia 33)',
    flameA: '#C084FC',
    flameB: '#7C3AED',
    core: '#F3E8FF',
    glow: 'rgba(168, 85, 247, 0.44)',
    badgeBg: 'rgba(139, 92, 246, 0.18)',
    badgeInkLight: '#5B21B6',
    badgeInkDark: '#E9D5FF',
    border: 'rgba(192, 132, 252, 0.55)'
  },
  {
    id: 'emerald',
    name: 'Chama esmeralda',
    minDays: 42,
    stepLabel: '+9 dias (dia 42)',
    flameA: '#34D399',
    flameB: '#059669',
    core: '#D1FAE5',
    glow: 'rgba(16, 185, 129, 0.44)',
    badgeBg: 'rgba(16, 185, 129, 0.18)',
    badgeInkLight: '#065F46',
    badgeInkDark: '#6EE7B7',
    border: 'rgba(52, 211, 153, 0.55)'
  },
  {
    id: 'legend',
    name: 'Chama lendária',
    minDays: 52,
    stepLabel: '+10 dias (dia 52+)',
    flameA: '#F472B6',
    flameB: '#D97706',
    core: '#FEF9C3',
    glow: 'rgba(244, 114, 182, 0.46)',
    badgeBg: 'rgba(236, 72, 153, 0.18)',
    badgeInkLight: '#9D174D',
    badgeInkDark: '#FBCFE8',
    border: 'rgba(244, 114, 182, 0.58)'
  }
];

/**
 * Returns the active flame tier and exact progress toward the next milestone.
 * Beyond day 52, continues incremental steps (+11, +12, +13, ...).
 */
export function getFlameTierInfo(daysCount) {
  const days = Math.max(0, Math.floor(Number(daysCount) || 0));

  let currentIdx = 0;
  for (let i = 0; i < FLAME_TIERS.length; i += 1) {
    if (days >= FLAME_TIERS[i].minDays) {
      currentIdx = i;
    }
  }

  const current = FLAME_TIERS[currentIdx];

  // Spark (1..2) measures bar progress 0 -> 3 toward first real flame (Chama dourada)
  if (currentIdx === 0 || currentIdx === 1) {
    const next = FLAME_TIERS[2];
    const progressPct = Math.round((days / next.minDays) * 100);
    return {
      current,
      nextName: next.name,
      nextDay: next.minDays,
      daysRemaining: Math.max(0, next.minDays - days),
      progressPct,
      isOff: days === 0
    };
  }

  if (currentIdx < FLAME_TIERS.length - 1) {
    const next = FLAME_TIERS[currentIdx + 1];
    const span = Math.max(1, next.minDays - current.minDays);
    const progressPct = Math.min(100, Math.round(((days - current.minDays) / span) * 100));
    return {
      current,
      nextName: next.name,
      nextDay: next.minDays,
      daysRemaining: Math.max(0, next.minDays - days),
      progressPct,
      isOff: false
    };
  }

  // Beyond day 52: dynamic incremental milestones (+11 -> 63, +12 -> 75, ...)
  let prevMilestone = 52;
  let step = 11;
  let levelNum = 2;
  while (prevMilestone + step <= days) {
    prevMilestone += step;
    step += 1;
    levelNum += 1;
  }
  const nextMilestone = prevMilestone + step;
  const progressPct = Math.min(100, Math.round(((days - prevMilestone) / step) * 100));
  return {
    current,
    nextName: `Chama lendária ${levelNum}`,
    nextDay: nextMilestone,
    daysRemaining: nextMilestone - days,
    progressPct,
    isOff: false
  };
}

export function emptyDayRecord() {
  return {
    meals: [],
    workouts: [],
    isRestDay: false,
    usedFreeMeal: false
  };
}

/**
 * Mifflin-St Jeor Basal Metabolic Rate (kcal/day).
 */
export function calculateBmr(profile) {
  const weight = Number(profile.weightKg) || 70;
  const height = Number(profile.heightCm) || 170;
  const age = Number(profile.age) || 28;
  const sexOffset = profile.sex === 'female' ? -161 : 5;
  return Math.round(10 * weight + 6.25 * height - 5 * age + sexOffset);
}

/**
 * Estimates workout calorie burn using MET * 3.5 * weight / 200 * minutes.
 */
export function estimateWorkoutKcal(type, durationMin, intensity, weightKg) {
  const spec = WORKOUT_TYPES[type] || WORKOUT_TYPES.strength;
  const met = spec.mets[intensity] || spec.mets.moderate;
  const minutes = Math.max(1, Number(durationMin) || 30);
  const weight = Math.max(35, Number(weightKg) || 70);
  return Math.round(((met * 3.5 * weight) / 200) * minutes);
}

export function calculateDailyTargets(profile, dayRecord = emptyDayRecord()) {
  const bmr = calculateBmr(profile);
  const activityFactor = Number(profile.activityFactor) || 1.25;
  const baseMaintenance = Math.round(bmr * activityFactor);
  const recompAdj = Number.isFinite(Number(profile.recompAdjustmentKcal))
    ? Number(profile.recompAdjustmentKcal)
    : -250;

  const manualGoal = Number(profile.manualGoalKcal) || 0;
  const baseGoal = manualGoal > 0 ? Math.round(manualGoal) : Math.max(1100, baseMaintenance + recompAdj);

  const workouts = Array.isArray(dayRecord.workouts) ? dayRecord.workouts : [];
  const workoutKcal = workouts.reduce((sum, w) => sum + (Number(w.kcal) || 0), 0);
  const includeWorkout = profile.includeWorkoutKcal !== false;
  const targetKcal = baseGoal + (includeWorkout ? workoutKcal : 0);

  const tolVal = Math.max(0, Number(profile.toleranceValue) || 0);
  const delta =
    profile.toleranceMode === 'percent'
      ? Math.round(targetKcal * (tolVal / 100))
      : Math.round(tolVal);

  return {
    bmr,
    baseMaintenance,
    baseGoal,
    workoutKcal,
    targetKcal,
    minAccepted: Math.max(0, targetKcal - delta),
    maxAccepted: targetKcal + delta,
    delta
  };
}

/**
 * Evaluates weekly free meals in Monday..Sunday window chronologically.
 */
export function computeWeeklyFreeMeals(daysByDate, slot, referenceDateKey, quota) {
  const weekKeys = getWeekDateKeys(referenceDateKey);
  const maxQuota = Math.max(0, Number(quota) || 0);
  const validFreeMealDates = new Set();
  let usedCount = 0;

  for (const dateKey of weekKeys) {
    const day = daysByDate?.[slot]?.[dateKey];
    if (day && day.usedFreeMeal) {
      if (usedCount < maxQuota) {
        validFreeMealDates.add(dateKey);
      }
      usedCount += 1;
    }
  }

  return {
    usedCount,
    remainingCount: Math.max(0, maxQuota - usedCount),
    quota: maxQuota,
    validFreeMealDates
  };
}

/**
 * Evaluates a single day for a partner according to couple recomposition rules.
 */
export function evaluateDayStatus(profile, dayRecord = emptyDayRecord(), dateKey, todayKey, isValidFreeMeal = false) {
  const meals = Array.isArray(dayRecord.meals) ? dayRecord.meals : [];
  const workouts = Array.isArray(dayRecord.workouts) ? dayRecord.workouts : [];
  const consumedKcal = meals.reduce((sum, m) => sum + (Number(m.kcal) || 0), 0);
  const mealsCount = meals.length;
  const workoutsCount = workouts.length;
  const workoutDone = workoutsCount > 0;
  const isRestDay = Boolean(dayRecord.isRestDay);
  const usedFreeMeal = Boolean(dayRecord.usedFreeMeal);

  const targets = calculateDailyTargets(profile, dayRecord);
  const kcalInRange =
    mealsCount > 0 && consumedKcal >= targets.minAccepted && consumedKcal <= targets.maxAccepted;

  let status = 'red';
  let score = 0.0;
  let reason = 'Sem treino e kcal fora da faixa';

  if (dateKey > todayKey) {
    status = 'future';
    score = null;
    reason = 'Dia futuro';
  } else if ((workoutDone && kcalInRange) || (isRestDay && kcalInRange) || isValidFreeMeal) {
    status = 'green';
    score = 1.0;
    if (isValidFreeMeal && !(workoutDone && kcalInRange) && !(isRestDay && kcalInRange)) {
      reason = 'Refeição livre dentro da cota semanal';
    } else if (isRestDay) {
      reason = 'Dia de descanso + kcal dentro do conforme';
    } else {
      reason = 'Treino feito + kcal dentro do conforme';
    }
  } else if (workoutDone || kcalInRange) {
    status = 'yellow';
    score = 0.5;
    reason = workoutDone ? 'Treino feito (kcal ainda fora da faixa)' : 'Kcal dentro do conforme (sem treino)';
  } else if (dateKey === todayKey && mealsCount === 0 && !workoutDone && !isRestDay && !usedFreeMeal) {
    status = 'pending';
    score = null;
    reason = 'Dia em andamento';
  } else if (mealsCount > 0 && consumedKcal < targets.minAccepted) {
    reason = `Abaixo da faixa (${consumedKcal} / ${targets.minAccepted}–${targets.maxAccepted} kcal)`;
  } else if (mealsCount > 0 && consumedKcal > targets.maxAccepted) {
    reason = `Acima da faixa (${consumedKcal} / ${targets.minAccepted}–${targets.maxAccepted} kcal)`;
  }

  return {
    dateKey,
    status,
    score,
    consumedKcal,
    mealsCount,
    workoutsCount,
    workoutDone,
    isRestDay,
    usedFreeMeal,
    isValidFreeMeal,
    kcalInRange,
    ...targets,
    reason,
    shieldProtected: false
  };
}

function getEarliestLoggedDate(daysMap) {
  const keys = Object.keys(daysMap || {}).filter((k) => {
    const d = daysMap[k];
    if (!d) return false;
    return (
      (d.meals && d.meals.length > 0) ||
      (d.workouts && d.workouts.length > 0) ||
      d.isRestDay ||
      d.usedFreeMeal
    );
  });
  if (keys.length === 0) return null;
  keys.sort();
  return keys[0];
}

function isSuccessForStreak(evaluation, allowYellow) {
  if (!evaluation) return false;
  return evaluation.status === 'green' || (allowYellow !== false && evaluation.status === 'yellow');
}

/**
 * Simulates partner & couple streaks:
 * - streak: non-Red constancy streak (with automatic constancy shield every 7 clean days)
 * - greenStreak: consecutive Green (1.0 pt) goal days driving the progressive Flame color tiers
 * Today never breaks either streak prematurely while still open.
 */
export function computeHistoryAndStreaks(state, todayKey) {
  const currentWeekMonday = getMondayKey(todayKey);
  const gridStartKey = addDays(currentWeekMonday, -17 * 7);

  const slotResults = {};

  for (const slot of ['male', 'female']) {
    const profile = state.profiles[slot];
    const daysMap = state.days?.[slot] || {};
    const earliestLogged = getEarliestLoggedDate(daysMap);
    const evalMap = {};

    const startEvalKey = earliestLogged && earliestLogged < gridStartKey ? earliestLogged : gridStartKey;
    const weeklyCache = new Map();

    const getFreeMealValidity = (dateKey) => {
      const monday = getMondayKey(dateKey);
      if (!weeklyCache.has(monday)) {
        weeklyCache.set(
          monday,
          computeWeeklyFreeMeals(state.days, slot, dateKey, profile.freeMealsPerWeek)
        );
      }
      return weeklyCache.get(monday).validFreeMealDates.has(dateKey);
    };

    const gridEndKey = addDays(currentWeekMonday, 6);
    for (let cursor = startEvalKey; cursor <= gridEndKey; cursor = addDays(cursor, 1)) {
      const dayRecord = daysMap[cursor] || emptyDayRecord();
      const validFree = getFreeMealValidity(cursor);
      const evaluation = evaluateDayStatus(profile, dayRecord, cursor, todayKey, validFree);
      evaluation.isBeforeStart = !earliestLogged || cursor < earliestLogged;
      evalMap[cursor] = evaluation;
    }

    let streak = 0;
    let bestStreak = 0;
    let greenStreak = 0;
    let bestGreenStreak = 0;
    let shields = 0;
    let shieldProgress = 0;
    const maxShields = Math.max(1, Number(profile.maxShields) || 3);

    if (earliestLogged && earliestLogged < todayKey) {
      for (let cursor = earliestLogged; cursor < todayKey; cursor = addDays(cursor, 1)) {
        const ev = evalMap[cursor];
        const ok = isSuccessForStreak(ev, profile.allowYellowInStreak);
        if (ok) {
          streak += 1;
          bestStreak = Math.max(bestStreak, streak);
          shieldProgress += 1;
          if (shieldProgress >= 7) {
            shields = Math.min(maxShields, shields + 1);
            shieldProgress = 0;
          }
        } else {
          shieldProgress = 0;
          if (shields > 0) {
            shields -= 1;
            ev.shieldProtected = true;
          } else {
            streak = 0;
          }
        }

        if (ev.status === 'green') {
          greenStreak += 1;
          bestGreenStreak = Math.max(bestGreenStreak, greenStreak);
        } else {
          greenStreak = 0;
        }
      }
    }

    const todayEval = evalMap[todayKey];
    const succeededToday = isSuccessForStreak(todayEval, profile.allowYellowInStreak);
    const greenToday = todayEval?.status === 'green';

    if (succeededToday) {
      streak += 1;
      bestStreak = Math.max(bestStreak, streak);
      shieldProgress += 1;
      if (shieldProgress >= 7) {
        shields = Math.min(maxShields, shields + 1);
        shieldProgress = 0;
      }
    }

    if (greenToday) {
      greenStreak += 1;
      bestGreenStreak = Math.max(bestGreenStreak, greenStreak);
    }

    slotResults[slot] = {
      earliestLogged,
      evalMap,
      streak,
      bestStreak,
      greenStreak,
      bestGreenStreak,
      flameInfo: getFlameTierInfo(greenStreak),
      shields,
      maxShields,
      shieldProgress,
      succeededToday,
      greenToday
    };
  }

  const earliestDates = [slotResults.male.earliestLogged, slotResults.female.earliestLogged].filter(Boolean);
  earliestDates.sort();
  const coupleEarliest = earliestDates[0] || null;

  let coupleStreak = 0;
  let coupleBestStreak = 0;
  let coupleGreenStreak = 0;
  let coupleBestGreenStreak = 0;

  if (coupleEarliest && coupleEarliest < todayKey) {
    for (let cursor = coupleEarliest; cursor < todayKey; cursor = addDays(cursor, 1)) {
      const mEv = slotResults.male.evalMap[cursor];
      const fEv = slotResults.female.evalMap[cursor];
      const mOk = !mEv?.isBeforeStart && isSuccessForStreak(mEv, state.profiles.male.allowYellowInStreak);
      const fOk = !fEv?.isBeforeStart && isSuccessForStreak(fEv, state.profiles.female.allowYellowInStreak);
      const shieldSaved = Boolean(mEv?.shieldProtected || fEv?.shieldProtected);

      if (mOk || fOk || shieldSaved) {
        coupleStreak += 1;
        coupleBestStreak = Math.max(coupleBestStreak, coupleStreak);
      } else {
        coupleStreak = 0;
      }

      const mGreen = !mEv?.isBeforeStart && mEv?.status === 'green';
      const fGreen = !fEv?.isBeforeStart && fEv?.status === 'green';
      if (mGreen || fGreen) {
        coupleGreenStreak += 1;
        coupleBestGreenStreak = Math.max(coupleBestGreenStreak, coupleGreenStreak);
      } else {
        coupleGreenStreak = 0;
      }
    }
  }

  if (slotResults.male.succeededToday || slotResults.female.succeededToday) {
    coupleStreak += 1;
    coupleBestStreak = Math.max(coupleBestStreak, coupleStreak);
  }

  if (slotResults.male.greenToday || slotResults.female.greenToday) {
    coupleGreenStreak += 1;
    coupleBestGreenStreak = Math.max(coupleBestGreenStreak, coupleGreenStreak);
  }

  return {
    todayKey,
    gridStartKey,
    coupleEarliest,
    coupleStreak,
    coupleBestStreak,
    coupleGreenStreak,
    coupleBestGreenStreak,
    coupleFlameInfo: getFlameTierInfo(coupleGreenStreak),
    male: slotResults.male,
    female: slotResults.female
  };
}

/**
 * Builds the 18-week x 7-day heatmap matrix (columns = weeks, rows = Mon..Sun).
 */
export function build18WeekGrid(slotResult, todayKey) {
  const currentWeekMonday = getMondayKey(todayKey);
  const startMonday = addDays(currentWeekMonday, -17 * 7);

  const weeks = [];
  let greenDays = 0;
  let yellowDays = 0;
  let redDays = 0;
  let shieldDays = 0;
  let activeDays = 0;
  let totalPoints = 0;

  for (let w = 0; w < 18; w += 1) {
    const weekMonday = addDays(startMonday, w * 7);
    const cells = [];

    for (let d = 0; d < 7; d += 1) {
      const dateKey = addDays(weekMonday, d);
      const ev = slotResult.evalMap[dateKey];
      const isFuture = dateKey > todayKey;
      const isBeforeStart = Boolean(ev?.isBeforeStart);

      if (!isFuture && !isBeforeStart && ev) {
        if (ev.status === 'green') {
          greenDays += 1;
          activeDays += 1;
          totalPoints += 1.0;
        } else if (ev.status === 'yellow') {
          yellowDays += 1;
          activeDays += 1;
          totalPoints += 0.5;
        } else if (ev.status === 'red') {
          redDays += 1;
          activeDays += 1;
        }
        if (ev.shieldProtected) {
          shieldDays += 1;
        }
      }

      cells.push({
        dateKey,
        weekdayIndex: d,
        isToday: dateKey === todayKey,
        isFuture,
        isBeforeStart,
        evaluation: ev
      });
    }

    weeks.push({ weekMonday, cells });
  }

  const consistencyPct = activeDays > 0 ? Math.round(((greenDays + yellowDays) / activeDays) * 100) : 0;

  return {
    weeks,
    stats: {
      greenDays,
      yellowDays,
      redDays,
      shieldDays,
      activeDays,
      totalPoints,
      consistencyPct
    }
  };
}
