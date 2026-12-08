import { addDays, getLocalDateKey, uid } from './utils.js';
import { calculateDailyTargets, emptyDayRecord, estimateWorkoutKcal } from './engine.js';
import {
  computeIngredientKcal,
  computeIngredientsTotalKcal,
  createDemoMealTemplates,
  normalizeMealCategory
} from './foods-catalog.js';

const STORAGE_STATE_KEY = 'evolui_casal_v1';
const STORAGE_REAL_BACKUP_KEY = 'evolui_casal_real_before_demo_v1';
const STORAGE_UI_KEY = 'evolui_casal_ui_v2';
const STORAGE_LOCKED_USER_KEY = 'evolui_casal_locked_user_v1';

export const MAX_MEAL_TEMPLATES = 120;
export const MAX_CUSTOM_FOODS = 250;
export const MAX_MEAL_INGREDIENTS = 30;

export function sanitizeIngredient(raw) {
  const unitMode = raw?.unitMode === 'ml' || raw?.unit === 'ml' ? 'ml' : 'g';
  const unitGrams = Math.min(5000, Math.max(0, Math.round((Number(raw?.unitGrams) || 0) * 10) / 10));
  const unitLabel = unitGrams > 0 ? String(raw?.unitLabel || 'un').trim().slice(0, 16) : '';
  const unit = raw?.unit === 'unit' && unitGrams > 0 ? 'unit' : unitMode;
  const qty = Math.min(10000, Math.max(0.05, Math.round((Number(raw?.qty) || 0) * 100) / 100));
  const kcalPer100 = Math.min(1000, Math.max(0, Math.round((Number(raw?.kcalPer100) || 0) * 10) / 10));
  const item = {
    id: String(raw?.id || uid('ing')).slice(0, 40),
    foodId: String(raw?.foodId || '').slice(0, 48),
    name: String(raw?.name || 'Alimento').trim().slice(0, 70) || 'Alimento',
    qty,
    unit,
    unitMode,
    kcalPer100,
    unitLabel,
    unitGrams,
    kcal: 0
  };
  item.kcal = computeIngredientKcal(item);
  return item;
}

export function sanitizeIngredientsList(list) {
  if (!Array.isArray(list)) return [];
  return list.slice(0, MAX_MEAL_INGREDIENTS).map(sanitizeIngredient);
}

export function sanitizeMealRecord(raw) {
  const ingredients = sanitizeIngredientsList(raw?.ingredients);
  const computedKcal =
    ingredients.length > 0 && (raw?.kcal === undefined || raw?.kcal === null || raw?.kcal === '')
      ? computeIngredientsTotalKcal(ingredients)
      : Math.max(0, Math.min(20000, Math.round(Number(raw?.kcal) || 0)));

  const meal = {
    id: String(raw?.id || uid('meal')).slice(0, 40),
    name: String(raw?.name || 'Refeição').trim().slice(0, 80) || 'Refeição',
    kcal: computedKcal,
    time: String(raw?.time || '').slice(0, 10),
    category: normalizeMealCategory(raw?.category),
    templateId: String(raw?.templateId || '').slice(0, 40)
  };
  if (ingredients.length > 0) {
    meal.ingredients = ingredients;
  }
  return meal;
}

export function sanitizeMealTemplate(raw) {
  const ingredients = sanitizeIngredientsList(raw?.ingredients);
  const kcal =
    ingredients.length > 0
      ? computeIngredientsTotalKcal(ingredients)
      : Math.max(0, Math.min(20000, Math.round(Number(raw?.kcal) || 0)));
  const now = Date.now();
  return {
    id: String(raw?.id || uid('tpl')).slice(0, 40),
    name: String(raw?.name || 'Modelo').trim().slice(0, 80) || 'Modelo',
    category: normalizeMealCategory(raw?.category),
    kcal,
    ingredients,
    useCount: Math.max(0, Math.round(Number(raw?.useCount) || 0)),
    lastUsedAt: Math.max(0, Math.round(Number(raw?.lastUsedAt) || 0)),
    updatedAt: Math.max(0, Math.round(Number(raw?.updatedAt) || now))
  };
}

export function sanitizeCustomFood(raw) {
  const unitMode = raw?.unitMode === 'ml' ? 'ml' : 'g';
  const unitGrams = Math.min(5000, Math.max(0, Math.round((Number(raw?.unitGrams) || 0) * 10) / 10));
  const unitLabel = unitGrams > 0 ? String(raw?.unitLabel || 'porção').trim().slice(0, 16) : '';
  const defaultUnit = raw?.defaultUnit === 'unit' && unitGrams > 0 ? 'unit' : unitMode;
  const defaultQty = Math.min(
    5000,
    Math.max(0.1, Math.round((Number(raw?.defaultQty) || (defaultUnit === 'unit' ? 1 : 100)) * 100) / 100)
  );
  return {
    id: String(raw?.id || uid('food')).slice(0, 48),
    name: String(raw?.name || 'Alimento').trim().slice(0, 70) || 'Alimento',
    barcode: String(raw?.barcode || '').replace(/\D/g, '').slice(0, 14),
    kcalPer100: Math.min(1000, Math.max(0, Math.round((Number(raw?.kcalPer100) || 0) * 10) / 10)),
    unitMode,
    unitLabel,
    unitGrams,
    defaultQty,
    defaultUnit,
    updatedAt: Math.max(0, Math.round(Number(raw?.updatedAt) || Date.now()))
  };
}

export function sanitizeFoodLibraryList(list, sanitizer, max) {
  if (!Array.isArray(list)) return [];
  return list.slice(0, max).map(sanitizer);
}

export function createDefaultProfiles() {
  return {
    male: {
      name: 'Gabriel',
      sex: 'male',
      age: 29,
      weightKg: 80,
      heightCm: 178,
      activityFactor: 1.25,
      recompAdjustmentKcal: -250,
      manualGoalKcal: 0,
      includeWorkoutKcal: true,
      toleranceMode: 'kcal',
      toleranceValue: 150,
      freeMealsPerWeek: 2,
      allowYellowInStreak: true,
      maxShields: 3
    },
    female: {
      name: 'Fernanda',
      sex: 'female',
      age: 27,
      weightKg: 62,
      heightCm: 165,
      activityFactor: 1.25,
      recompAdjustmentKcal: -250,
      manualGoalKcal: 0,
      includeWorkoutKcal: true,
      toleranceMode: 'kcal',
      toleranceValue: 150,
      freeMealsPerWeek: 2,
      allowYellowInStreak: true,
      maxShields: 3
    }
  };
}

export function createEmptyDataState() {
  return {
    version: 2,
    isDemoMode: false,
    profiles: createDefaultProfiles(),
    days: {
      male: {},
      female: {}
    },
    mealTemplates: {
      male: [],
      female: []
    },
    customFoods: {
      male: [],
      female: []
    }
  };
}

function loadLockedUser() {
  try {
    const val = localStorage.getItem(STORAGE_LOCKED_USER_KEY);
    return val === 'male' || val === 'female' ? val : null;
  } catch {
    return null;
  }
}

function loadPersistedData() {
  try {
    const raw = localStorage.getItem(STORAGE_STATE_KEY);
    if (!raw) return createEmptyDataState();
    const parsed = JSON.parse(raw);
    const defaults = createDefaultProfiles();
    const femaleProfile = { ...defaults.female, ...(parsed.profiles?.female || {}) };
    // Auto-migrate earlier placeholder names to Fernanda
    if (femaleProfile.name === 'Parceira' || femaleProfile.name === 'Camila') {
      femaleProfile.name = 'Fernanda';
    }
    return {
      version: 2,
      isDemoMode: Boolean(parsed.isDemoMode),
      profiles: {
        male: { ...defaults.male, ...(parsed.profiles?.male || {}) },
        female: femaleProfile
      },
      days: {
        male: parsed.days?.male || {},
        female: parsed.days?.female || {}
      },
      mealTemplates: {
        male: sanitizeFoodLibraryList(parsed.mealTemplates?.male, sanitizeMealTemplate, MAX_MEAL_TEMPLATES),
        female: sanitizeFoodLibraryList(parsed.mealTemplates?.female, sanitizeMealTemplate, MAX_MEAL_TEMPLATES)
      },
      customFoods: {
        male: sanitizeFoodLibraryList(parsed.customFoods?.male, sanitizeCustomFood, MAX_CUSTOM_FOODS),
        female: sanitizeFoodLibraryList(parsed.customFoods?.female, sanitizeCustomFood, MAX_CUSTOM_FOODS)
      }
    };
  } catch {
    return createEmptyDataState();
  }
}

function getSystemColorScheme() {
  try {
    return window.matchMedia?.('(prefers-color-scheme: dark)')?.matches ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

function readStoredColorSchemeOverride() {
  try {
    const val = localStorage.getItem('color-scheme');
    return val === 'light' || val === 'dark' ? val : null;
  } catch {
    return null;
  }
}

function loadPersistedUi() {
  const todayKey = getLocalDateKey();
  const lockedUser = loadLockedUser();
  const schemeOverride = readStoredColorSchemeOverride();
  const resolvedMode = schemeOverride || getSystemColorScheme();
  try {
    const raw = localStorage.getItem(STORAGE_UI_KEY);
    if (!raw) {
      return {
        activeTab: 'couple',
        lockedUser,
        colorMode: resolvedMode,
        colorSchemeOverride: schemeOverride,
        heatmapFilter: 'both',
        selectedDateKey: todayKey,
        demoBannerDismissed: false
      };
    }
    const parsed = JSON.parse(raw);
    return {
      activeTab: ['couple', 'male', 'female'].includes(parsed.activeTab) ? parsed.activeTab : 'couple',
      lockedUser,
      colorMode: resolvedMode,
      colorSchemeOverride: schemeOverride,
      heatmapFilter: ['both', 'male', 'female'].includes(parsed.heatmapFilter) ? parsed.heatmapFilter : 'both',
      selectedDateKey: todayKey,
      demoBannerDismissed: Boolean(parsed.demoBannerDismissed)
    };
  } catch {
    return {
      activeTab: 'couple',
      lockedUser,
      colorMode: resolvedMode,
      colorSchemeOverride: schemeOverride,
      heatmapFilter: 'both',
      selectedDateKey: todayKey,
      demoBannerDismissed: false
    };
  }
}

function cloneDayRecord(day) {
  if (!day) return emptyDayRecord();
  return {
    meals: Array.isArray(day.meals) ? day.meals.map(sanitizeMealRecord) : [],
    workouts: Array.isArray(day.workouts) ? day.workouts.map((w) => ({ ...w })) : [],
    isRestDay: Boolean(day.isRestDay),
    usedFreeMeal: Boolean(day.usedFreeMeal)
  };
}

function makeGreenWorkoutDay(profile, type, dur) {
  const label =
    type === 'strength' ? 'Musculação' : type === 'cardio' ? 'Cardio / Corrida' : 'Yoga / Mobilidade';
  const wrkKcal = estimateWorkoutKcal(type, dur, 'moderate', profile.weightKg);
  const workout = {
    id: uid('w'),
    type,
    label,
    durationMin: dur,
    intensity: 'moderate',
    kcal: wrkKcal,
    time: '18:00'
  };
  const targets = calculateDailyTargets(profile, { meals: [], workouts: [workout] });
  const total = targets.targetKcal;
  return {
    meals: [
      { id: uid('m'), name: 'Café proteico', kcal: Math.round(total * 0.24), time: '08:05' },
      { id: uid('m'), name: 'Almoço equilibrado', kcal: Math.round(total * 0.42), time: '12:30' },
      { id: uid('m'), name: 'Jantar & lanche', kcal: total - Math.round(total * 0.24) - Math.round(total * 0.42), time: '19:45' }
    ],
    workouts: [workout],
    isRestDay: false,
    usedFreeMeal: false
  };
}

function makeGreenRestDay(profile) {
  const targets = calculateDailyTargets(profile, emptyDayRecord());
  const total = targets.targetKcal;
  return {
    meals: [
      { id: uid('m'), name: 'Café da manhã', kcal: Math.round(total * 0.25), time: '08:30' },
      { id: uid('m'), name: 'Almoço caseiro', kcal: Math.round(total * 0.42), time: '12:45' },
      { id: uid('m'), name: 'Jantar leve', kcal: total - Math.round(total * 0.25) - Math.round(total * 0.42), time: '19:30' }
    ],
    workouts: [],
    isRestDay: true,
    usedFreeMeal: false
  };
}

function makeYellowDay(profile, withWorkout) {
  const targets = calculateDailyTargets(profile, emptyDayRecord());
  if (withWorkout) {
    const wrkKcal = estimateWorkoutKcal('cardio', 35, 'moderate', profile.weightKg);
    return {
      meals: [{ id: uid('m'), name: 'Refeições do dia', kcal: targets.baseGoal + wrkKcal + 340, time: '20:10' }],
      workouts: [
        {
          id: uid('w'),
          type: 'cardio',
          label: 'Cardio / Corrida',
          durationMin: 35,
          intensity: 'moderate',
          kcal: wrkKcal,
          time: '18:15'
        }
      ],
      isRestDay: false,
      usedFreeMeal: false
    };
  }
  return {
    meals: [
      { id: uid('m'), name: 'Café + Almoço', kcal: Math.round(targets.baseGoal * 0.56), time: '12:30' },
      { id: uid('m'), name: 'Jantar', kcal: targets.baseGoal - Math.round(targets.baseGoal * 0.56), time: '19:40' }
    ],
    workouts: [],
    isRestDay: false,
    usedFreeMeal: false
  };
}

export function createAppStore() {
  let data = loadPersistedData();
  let ui = loadPersistedUi();
  const listeners = new Set();
  const syncHooks = new Set();

  const channel =
    typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('evolui_casal_channel') : null;

  function persistData() {
    try {
      localStorage.setItem(STORAGE_STATE_KEY, JSON.stringify(data));
    } catch {
      // Ignore storage quota errors
    }
  }

  function persistUi() {
    try {
      localStorage.setItem(
        STORAGE_UI_KEY,
        JSON.stringify({
          activeTab: ui.activeTab,
          heatmapFilter: ui.heatmapFilter,
          demoBannerDismissed: ui.demoBannerDismissed
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }

  function notify(mutationInfo = null) {
    for (const listener of listeners) {
      listener({ data, ui });
    }
    if (mutationInfo) {
      for (const hook of syncHooks) {
        hook(mutationInfo);
      }
    }
  }

  if (channel) {
    channel.addEventListener('message', (event) => {
      if (event.data && event.data.type === 'STATE_UPDATED') {
        data = loadPersistedData();
        notify(null);
      }
    });
  }

  function broadcastUpdate() {
    if (channel) {
      channel.postMessage({ type: 'STATE_UPDATED' });
    }
  }

  function ensureDay(slot, dateKey) {
    if (!data.days[slot]) data.days[slot] = {};
    if (!data.days[slot][dateKey]) {
      data.days[slot][dateKey] = emptyDayRecord();
    }
    return data.days[slot][dateKey];
  }

  function canEditSlot(slot) {
    return Boolean(ui.lockedUser && slot === ui.lockedUser);
  }

  return {
    getState() {
      return { data, ui };
    },

    canEditSlot,

    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },

    onLocalMutation(fn) {
      syncHooks.add(fn);
      return () => syncHooks.delete(fn);
    },

    /**
     * Locks this device to one partner on startup. Cannot be changed during normal use.
     */
    lockUserOnce(slot) {
      if (ui.lockedUser !== null) return false;
      if (slot !== 'male' && slot !== 'female') return false;
      ui = { ...ui, lockedUser: slot };
      try {
        localStorage.setItem(STORAGE_LOCKED_USER_KEY, slot);
      } catch {
        // Ignore storage errors
      }
      persistUi();
      notify(null);
      return true;
    },

    setTab(tab) {
      if (!['couple', 'male', 'female'].includes(tab)) return;
      ui = { ...ui, activeTab: tab };
      persistUi();
      notify(null);
    },

    toggleColorMode() {
      const systemPref = getSystemColorScheme();
      const target = ui.colorMode === 'dark' ? 'light' : 'dark';
      let nextOverride = null;
      try {
        if (target !== systemPref) {
          localStorage.setItem('color-scheme', target);
          nextOverride = target;
        } else {
          localStorage.removeItem('color-scheme');
          nextOverride = null;
        }
      } catch {
        nextOverride = target !== systemPref ? target : null;
      }
      ui = { ...ui, colorMode: target, colorSchemeOverride: nextOverride };
      notify(null);
    },

    syncColorSchemeFromEnv() {
      const override = readStoredColorSchemeOverride();
      const resolved = override || getSystemColorScheme();
      if (ui.colorMode !== resolved || ui.colorSchemeOverride !== override) {
        ui = { ...ui, colorMode: resolved, colorSchemeOverride: override };
        notify(null);
      }
    },

    setHeatmapFilter(filter) {
      if (!['both', 'male', 'female'].includes(filter)) return;
      ui = { ...ui, heatmapFilter: filter };
      persistUi();
      notify(null);
    },

    setSelectedDate(dateKey) {
      ui = { ...ui, selectedDateKey: dateKey };
      notify(null);
    },

    dismissDemoBanner() {
      ui = { ...ui, demoBannerDismissed: true };
      persistUi();
      notify(null);
    },

    updateProfile(slot, patch) {
      if (!canEditSlot(slot)) return false;
      data = {
        ...data,
        profiles: {
          ...data.profiles,
          [slot]: { ...data.profiles[slot], ...patch }
        }
      };
      persistData();
      broadcastUpdate();
      notify({ type: 'profile', slot, profile: data.profiles[slot] });
      return true;
    },

    addMeal(slot, dateKey, { name, kcal, time, category, templateId, ingredients }) {
      if (!canEditSlot(slot)) return false;
      const day = cloneDayRecord(ensureDay(slot, dateKey));
      const newMeal = sanitizeMealRecord({
        id: uid('meal'),
        name,
        kcal,
        time,
        category,
        templateId,
        ingredients
      });
      day.meals.push(newMeal);
      data.days[slot][dateKey] = day;
      persistData();
      broadcastUpdate();
      notify({ type: 'day', slot, dateKey, day });
      return newMeal;
    },

    updateMeal(slot, dateKey, mealId, patch) {
      if (!canEditSlot(slot)) return false;
      const day = cloneDayRecord(ensureDay(slot, dateKey));
      const idx = day.meals.findIndex((m) => m.id === mealId);
      if (idx === -1) return false;
      const current = day.meals[idx];
      const nextIngredients =
        patch.ingredients !== undefined ? patch.ingredients : current.ingredients || [];
      day.meals[idx] = sanitizeMealRecord({
        ...current,
        ...patch,
        id: current.id,
        ingredients: nextIngredients
      });
      data.days[slot][dateKey] = day;
      persistData();
      broadcastUpdate();
      notify({ type: 'day', slot, dateKey, day });
      return day.meals[idx];
    },

    removeMeal(slot, dateKey, mealId) {
      if (!canEditSlot(slot)) return false;
      const day = cloneDayRecord(ensureDay(slot, dateKey));
      day.meals = day.meals.filter((m) => m.id !== mealId);
      data.days[slot][dateKey] = day;
      persistData();
      broadcastUpdate();
      notify({ type: 'day', slot, dateKey, day });
      return true;
    },

    saveMealTemplate(slot, payload) {
      if (!canEditSlot(slot)) return null;
      if (!data.mealTemplates) data.mealTemplates = { male: [], female: [] };
      const list = [...(data.mealTemplates[slot] || [])];
      const existingIdx = payload?.id ? list.findIndex((t) => t.id === payload.id) : -1;
      const existing = existingIdx >= 0 ? list[existingIdx] : null;
      const saved = sanitizeMealTemplate({
        ...(existing || {}),
        ...payload,
        id: existing ? existing.id : payload?.id || uid('tpl'),
        useCount: existing ? existing.useCount : Number(payload?.useCount) || 0,
        lastUsedAt: existing ? existing.lastUsedAt : Number(payload?.lastUsedAt) || 0,
        updatedAt: Date.now()
      });

      if (existingIdx >= 0) {
        list[existingIdx] = saved;
      } else {
        if (list.length >= MAX_MEAL_TEMPLATES) {
          throw new Error(`Limite de ${MAX_MEAL_TEMPLATES} modelos atingido.`);
        }
        list.unshift(saved);
      }

      data = {
        ...data,
        mealTemplates: { ...data.mealTemplates, [slot]: list }
      };
      persistData();
      broadcastUpdate();
      notify({
        type: 'foodLibrary',
        slot,
        templates: data.mealTemplates[slot],
        customFoods: data.customFoods?.[slot] || []
      });
      return saved;
    },

    markTemplateUsed(slot, templateId) {
      if (!canEditSlot(slot) || !templateId) return false;
      const list = [...(data.mealTemplates?.[slot] || [])];
      const idx = list.findIndex((t) => t.id === templateId);
      if (idx === -1) return false;
      list[idx] = {
        ...list[idx],
        useCount: (Number(list[idx].useCount) || 0) + 1,
        lastUsedAt: Date.now()
      };
      data = {
        ...data,
        mealTemplates: { ...data.mealTemplates, [slot]: list }
      };
      persistData();
      broadcastUpdate();
      notify({
        type: 'foodLibrary',
        slot,
        templates: data.mealTemplates[slot],
        customFoods: data.customFoods?.[slot] || []
      });
      return true;
    },

    removeMealTemplate(slot, templateId) {
      if (!canEditSlot(slot)) return false;
      const list = (data.mealTemplates?.[slot] || []).filter((t) => t.id !== templateId);
      data = {
        ...data,
        mealTemplates: { ...(data.mealTemplates || { male: [], female: [] }), [slot]: list }
      };
      persistData();
      broadcastUpdate();
      notify({
        type: 'foodLibrary',
        slot,
        templates: data.mealTemplates[slot],
        customFoods: data.customFoods?.[slot] || []
      });
      return true;
    },

    saveCustomFood(slot, payload) {
      if (!canEditSlot(slot)) return null;
      if (!data.customFoods) data.customFoods = { male: [], female: [] };
      const list = [...(data.customFoods[slot] || [])];
      const cleanBarcode = String(payload?.barcode || '').replace(/\D/g, '').slice(0, 14);
      const existingIdx = list.findIndex(
        (f) => (payload?.id && f.id === payload.id) || (cleanBarcode && f.barcode === cleanBarcode)
      );
      const existing = existingIdx >= 0 ? list[existingIdx] : null;
      const saved = sanitizeCustomFood({
        ...(existing || {}),
        ...payload,
        id: existing ? existing.id : payload?.id || uid('food'),
        barcode: cleanBarcode,
        updatedAt: Date.now()
      });

      if (existingIdx >= 0) {
        list[existingIdx] = saved;
      } else {
        if (list.length >= MAX_CUSTOM_FOODS) {
          list.pop();
        }
        list.unshift(saved);
      }

      data = {
        ...data,
        customFoods: { ...data.customFoods, [slot]: list }
      };
      persistData();
      broadcastUpdate();
      notify({
        type: 'foodLibrary',
        slot,
        templates: data.mealTemplates?.[slot] || [],
        customFoods: data.customFoods[slot]
      });
      return saved;
    },

    removeCustomFood(slot, foodId) {
      if (!canEditSlot(slot)) return false;
      const list = (data.customFoods?.[slot] || []).filter((f) => f.id !== foodId);
      data = {
        ...data,
        customFoods: { ...(data.customFoods || { male: [], female: [] }), [slot]: list }
      };
      persistData();
      broadcastUpdate();
      notify({
        type: 'foodLibrary',
        slot,
        templates: data.mealTemplates?.[slot] || [],
        customFoods: data.customFoods[slot]
      });
      return true;
    },

    addWorkout(slot, dateKey, { type, label, durationMin, intensity, kcal, time }) {
      if (!canEditSlot(slot)) return false;
      const day = cloneDayRecord(ensureDay(slot, dateKey));
      day.workouts.push({
        id: uid('wrk'),
        type: String(type || 'strength').slice(0, 30),
        label: String(label || 'Treino').slice(0, 60),
        durationMin: Math.max(1, Math.round(Number(durationMin) || 30)),
        intensity: ['light', 'moderate', 'high'].includes(intensity) ? intensity : 'moderate',
        kcal: Math.max(0, Math.round(Number(kcal) || 0)),
        time: String(time || '').slice(0, 10)
      });
      day.isRestDay = false;
      data.days[slot][dateKey] = day;
      persistData();
      broadcastUpdate();
      notify({ type: 'day', slot, dateKey, day });
      return true;
    },

    removeWorkout(slot, dateKey, workoutId) {
      if (!canEditSlot(slot)) return false;
      const day = cloneDayRecord(ensureDay(slot, dateKey));
      day.workouts = day.workouts.filter((w) => w.id !== workoutId);
      data.days[slot][dateKey] = day;
      persistData();
      broadcastUpdate();
      notify({ type: 'day', slot, dateKey, day });
      return true;
    },

    toggleRestDay(slot, dateKey) {
      if (!canEditSlot(slot)) return false;
      const day = cloneDayRecord(ensureDay(slot, dateKey));
      day.isRestDay = !day.isRestDay;
      data.days[slot][dateKey] = day;
      persistData();
      broadcastUpdate();
      notify({ type: 'day', slot, dateKey, day });
      return true;
    },

    toggleFreeMeal(slot, dateKey) {
      if (!canEditSlot(slot)) return false;
      const day = cloneDayRecord(ensureDay(slot, dateKey));
      day.usedFreeMeal = !day.usedFreeMeal;
      data.days[slot][dateKey] = day;
      persistData();
      broadcastUpdate();
      notify({ type: 'day', slot, dateKey, day });
      return true;
    },

    applyRemoteProfile(slot, profileData) {
      const defaults = createDefaultProfiles()[slot];
      data.profiles[slot] = { ...defaults, ...profileData };
      persistData();
      notify(null);
    },

    applyRemoteDay(slot, dateKey, dayData) {
      if (!data.days[slot]) data.days[slot] = {};
      data.days[slot][dateKey] = cloneDayRecord(dayData);
      persistData();
      notify(null);
    },

    applyRemoteFoodLibrary(slot, libraryData) {
      if (slot !== 'male' && slot !== 'female') return;
      if (!data.mealTemplates) data.mealTemplates = { male: [], female: [] };
      if (!data.customFoods) data.customFoods = { male: [], female: [] };
      data = {
        ...data,
        mealTemplates: {
          ...data.mealTemplates,
          [slot]: sanitizeFoodLibraryList(libraryData?.templates, sanitizeMealTemplate, MAX_MEAL_TEMPLATES)
        },
        customFoods: {
          ...data.customFoods,
          [slot]: sanitizeFoodLibraryList(libraryData?.customFoods, sanitizeCustomFood, MAX_CUSTOM_FOODS)
        }
      };
      persistData();
      notify(null);
    },

    exportBackupJson() {
      return JSON.stringify(data, null, 2);
    },

    importBackupJson(jsonText) {
      const parsed = JSON.parse(jsonText);
      if (!parsed || typeof parsed !== 'object' || !parsed.profiles || !parsed.days) {
        throw new Error('Arquivo JSON inválido para o Evolui Casal.');
      }
      const defaults = createDefaultProfiles();
      data = {
        version: 2,
        isDemoMode: false,
        profiles: {
          male: { ...defaults.male, ...(parsed.profiles.male || {}) },
          female: { ...defaults.female, ...(parsed.profiles.female || {}) }
        },
        days: {
          male: parsed.days.male || {},
          female: parsed.days.female || {}
        },
        mealTemplates: {
          male: sanitizeFoodLibraryList(parsed.mealTemplates?.male, sanitizeMealTemplate, MAX_MEAL_TEMPLATES),
          female: sanitizeFoodLibraryList(parsed.mealTemplates?.female, sanitizeMealTemplate, MAX_MEAL_TEMPLATES)
        },
        customFoods: {
          male: sanitizeFoodLibraryList(parsed.customFoods?.male, sanitizeCustomFood, MAX_CUSTOM_FOODS),
          female: sanitizeFoodLibraryList(parsed.customFoods?.female, sanitizeCustomFood, MAX_CUSTOM_FOODS)
        }
      };
      persistData();
      broadcastUpdate();
      notify({ type: 'syncOwnSlot', data });
    },

    exitDemoMode() {
      try {
        const saved = localStorage.getItem(STORAGE_REAL_BACKUP_KEY);
        localStorage.removeItem(STORAGE_REAL_BACKUP_KEY);
        if (saved) {
          const parsed = JSON.parse(saved);
          data = {
            ...createEmptyDataState(),
            ...parsed,
            isDemoMode: false,
            mealTemplates: {
              male: sanitizeFoodLibraryList(parsed.mealTemplates?.male, sanitizeMealTemplate, MAX_MEAL_TEMPLATES),
              female: sanitizeFoodLibraryList(parsed.mealTemplates?.female, sanitizeMealTemplate, MAX_MEAL_TEMPLATES)
            },
            customFoods: {
              male: sanitizeFoodLibraryList(parsed.customFoods?.male, sanitizeCustomFood, MAX_CUSTOM_FOODS),
              female: sanitizeFoodLibraryList(parsed.customFoods?.female, sanitizeCustomFood, MAX_CUSTOM_FOODS)
            }
          };
        } else {
          data = createEmptyDataState();
        }
      } catch {
        data = createEmptyDataState();
      }
      ui = { ...ui, selectedDateKey: getLocalDateKey() };
      persistData();
      persistUi();
      broadcastUpdate();
      notify(null);
    },

    resetOwnSlotData() {
      const slot = ui.lockedUser;
      if (!slot) return false;
      if (data.isDemoMode) {
        this.exitDemoMode();
        return true;
      }
      data = {
        ...data,
        days: {
          ...data.days,
          [slot]: {}
        }
      };
      ui = { ...ui, selectedDateKey: getLocalDateKey() };
      persistData();
      persistUi();
      broadcastUpdate();
      return true;
    },

    resetAllData() {
      if (data.isDemoMode) {
        this.exitDemoMode();
        return;
      }
      this.resetOwnSlotData();
    },

    /**
     * Seeds 18 weeks of local-only demo history (backs up real data first; never pushed to Firestore).
     * - Couple green streak = 17 days (Brasa viva -> next Chama branca on day 18, falta 1!)
     * - Gabriel green streak = 13 days (Brasa viva)
     * - Fernanda green streak = 8 days (Chama laranja)
     */
    loadDemoData18Weeks(todayKey = getLocalDateKey()) {
      if (!data.isDemoMode) {
        try {
          localStorage.setItem(STORAGE_REAL_BACKUP_KEY, JSON.stringify(data));
        } catch {
          // Ignore storage quota
        }
      }
      const demo = createEmptyDataState();
      demo.isDemoMode = true;
      demo.profiles.male.name = 'Gabriel';
      demo.profiles.female.name = 'Fernanda';

      const mProf = demo.profiles.male;
      const fProf = demo.profiles.female;

      // Older history (-118 .. -19)
      for (let offset = 118; offset >= 19; offset -= 1) {
        const dateKey = addDays(todayKey, -offset);
        const idx = 118 - offset;

        for (const slot of ['male', 'female']) {
          const prof = slot === 'male' ? mProf : fProf;
          const hash = (idx * (slot === 'male' ? 7 : 11) + (slot === 'male' ? 3 : 5)) % 18;

          if (hash === 0) {
            const base = calculateDailyTargets(prof).baseGoal;
            demo.days[slot][dateKey] = {
              meals: [{ id: uid('m'), name: 'Almoço fora', kcal: base + 560, time: '13:30' }],
              workouts: [],
              isRestDay: false,
              usedFreeMeal: false
            };
          } else if (hash === 1 || hash === 2) {
            demo.days[slot][dateKey] = makeYellowDay(prof, slot === 'male');
          } else if (hash % 5 === 0) {
            demo.days[slot][dateKey] = makeGreenRestDay(prof);
          } else {
            demo.days[slot][dateKey] = makeGreenWorkoutDay(
              prof,
              slot === 'male' ? 'strength' : hash % 2 === 0 ? 'strength' : 'mobility',
              50
            );
          }
        }
      }

      // Day -18: both Yellow (anchors Couple green streak to start exactly at -17 -> 17 days)
      demo.days.male[addDays(todayKey, -18)] = makeYellowDay(mProf, true);
      demo.days.female[addDays(todayKey, -18)] = makeYellowDay(fProf, false);

      // Days -17 .. -1: calibrated streaks
      for (let offset = 17; offset >= 1; offset -= 1) {
        const dateKey = addDays(todayKey, -offset);

        // Gabriel: Yellow on -14 -> 13 consecutive Green days (-13..-1)
        if (offset === 14) {
          demo.days.male[dateKey] = makeYellowDay(mProf, true);
        } else if (offset % 6 === 0) {
          demo.days.male[dateKey] = makeGreenRestDay(mProf);
        } else {
          demo.days.male[dateKey] = makeGreenWorkoutDay(mProf, offset % 2 === 0 ? 'strength' : 'cardio', 50);
        }

        // Fernanda: Yellow on -9 -> 8 consecutive Green days (-8..-1)
        if (offset === 9) {
          demo.days.female[dateKey] = makeYellowDay(fProf, false);
        } else if (offset % 5 === 0) {
          demo.days.female[dateKey] = makeGreenRestDay(fProf);
        } else {
          demo.days.female[dateKey] = makeGreenWorkoutDay(fProf, offset % 2 === 0 ? 'strength' : 'mobility', 45);
        }
      }

      demo.mealTemplates = {
        male: createDemoMealTemplates('male'),
        female: createDemoMealTemplates('female')
      };
      demo.customFoods = {
        male: [
          {
            id: 'food_demo_bar',
            name: 'Barra Proteica Bold Cookies',
            barcode: '7898683760015',
            kcalPer100: 365,
            unitMode: 'g',
            unitLabel: 'un',
            unitGrams: 60,
            defaultQty: 1,
            defaultUnit: 'unit',
            updatedAt: Date.now()
          }
        ],
        female: []
      };

      // Today in progress (partial meals — hitting Green today evolves Couple to day 18 Chama branca!)
      const maleCafeTpl = demo.mealTemplates.male[0];
      const maleAlmocoTpl = demo.mealTemplates.male[1];
      demo.days.male[todayKey] = {
        meals: [
          {
            id: uid('m'),
            name: 'Café proteico',
            kcal: maleCafeTpl.kcal,
            time: '08:15',
            category: 'breakfast',
            templateId: maleCafeTpl.id,
            ingredients: maleCafeTpl.ingredients.map((i) => ({ ...i }))
          },
          {
            id: uid('m'),
            name: 'Almoço balanceado',
            kcal: maleAlmocoTpl.kcal,
            time: '12:35',
            category: 'lunch',
            templateId: maleAlmocoTpl.id,
            ingredients: maleAlmocoTpl.ingredients.map((i) => ({ ...i }))
          }
        ],
        workouts: [
          {
            id: uid('w'),
            type: 'strength',
            label: 'Musculação',
            durationMin: 50,
            intensity: 'moderate',
            kcal: estimateWorkoutKcal('strength', 50, 'moderate', mProf.weightKg),
            time: '17:40'
          }
        ],
        isRestDay: false,
        usedFreeMeal: false
      };

      demo.days.female[todayKey] = {
        meals: [
          { id: uid('m'), name: 'Iogurte + frutas + aveia', kcal: 360, time: '08:30' },
          { id: uid('m'), name: 'Salada com frango grelhado', kcal: 540, time: '12:45' }
        ],
        workouts: [],
        isRestDay: false,
        usedFreeMeal: false
      };

      data = demo;
      persistData();
      broadcastUpdate();
      notify(null);
    }
  };
}
