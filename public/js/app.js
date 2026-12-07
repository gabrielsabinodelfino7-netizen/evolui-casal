import {
  addDays,
  escapeHtml,
  formatDatePtBr,
  formatTimeNow,
  getLocalDateKey
} from './utils.js';
import {
  ACTIVITY_FACTORS,
  calculateBmr,
  calculateDailyTargets,
  computeHistoryAndStreaks,
  computeWeeklyFreeMeals,
  estimateWorkoutKcal,
  INTENSITY_LABELS,
  WORKOUT_TYPES
} from './engine.js';
import { createAppStore } from './state.js';
import { createFirebaseSync } from './firebase-sync.js';
import { ICONS, renderCoupleView, renderFlameTiersList, renderProfileView } from './components.js';

const store = createAppStore();
const cloudSync = createFirebaseSync(store);

const THEME_COLORS = {
  light: { couple: '#DDEEFB', male: '#BFD7FA', female: '#F3EAFC' },
  dark: { couple: '#07111E', male: '#040B17', female: '#11091C' }
};

const dom = {
  root: document.documentElement,
  metaThemeColor: document.querySelector('meta[name="theme-color"]'),
  mainContent: document.getElementById('main-content'),
  dateLabel: document.getElementById('date-nav-label'),
  btnDatePrev: document.getElementById('btn-date-prev'),
  btnDateNext: document.getElementById('btn-date-next'),
  btnDateToday: document.getElementById('btn-date-today'),
  btnColorMode: document.getElementById('btn-color-mode'),
  btnCloudSync: document.getElementById('btn-cloud-sync'),
  cloudPillText: document.getElementById('cloud-pill-text'),
  sessionBadge: document.getElementById('session-badge'),
  desktopTabs: document.getElementById('desktop-tabs'),
  bottomDock: document.getElementById('bottom-dock'),
  dockFab: document.getElementById('dock-fab'),
  desktopFab: document.getElementById('desktop-fab'),
  desktopFabLabel: document.getElementById('desktop-fab-label'),
  fabMenu: document.getElementById('fab-menu'),
  fabBackdrop: document.getElementById('fab-backdrop'),
  toastContainer: document.getElementById('toast-container'),
  identityDialog: document.getElementById('dialog-identity'),
  mealDialog: document.getElementById('dialog-meal'),
  workoutDialog: document.getElementById('dialog-workout'),
  settingsDialog: document.getElementById('dialog-settings'),
  cloudDialog: document.getElementById('dialog-cloud'),
  dayDialog: document.getElementById('dialog-day'),
  flameTiersDialog: document.getElementById('dialog-flame-tiers')
};

let modalState = {
  pendingIdentity: 'male',
  workoutType: 'strength',
  workoutIntensity: 'moderate',
  workoutKcalEdited: false,
  inspectSlot: 'male',
  inspectDateKey: getLocalDateKey(),
  fabMenuOpen: false
};

function showToast(message) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  dom.toastContainer.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, 3200);
}

function setFabMenuOpen(isOpen) {
  modalState.fabMenuOpen = Boolean(isOpen);
  dom.fabMenu.hidden = !modalState.fabMenuOpen;
  dom.fabBackdrop.hidden = !modalState.fabMenuOpen;
  dom.dockFab?.classList.toggle('is-open', modalState.fabMenuOpen);
  dom.dockFab?.setAttribute('aria-expanded', String(modalState.fabMenuOpen));
  dom.desktopFab?.classList.toggle('is-open', modalState.fabMenuOpen);
  dom.desktopFab?.setAttribute('aria-expanded', String(modalState.fabMenuOpen));
}

function getLockedSlotOrPrompt() {
  const { ui } = store.getState();
  if (!ui.lockedUser) {
    openIdentityModal();
    return null;
  }
  return ui.lockedUser;
}

function renderHeaderAndChrome() {
  const { data, ui } = store.getState();
  const syncStatus = cloudSync.getStatus();
  const todayKey = getLocalDateKey();

  dom.root.setAttribute('data-theme', ui.activeTab);
  dom.root.setAttribute('data-mode', ui.colorMode);

  if (dom.metaThemeColor) {
    const color = THEME_COLORS[ui.colorMode]?.[ui.activeTab] || '#DDEEFB';
    dom.metaThemeColor.setAttribute('content', color);
  }

  // Dark / Light mode toggle
  if (ui.colorMode === 'dark') {
    dom.btnColorMode.innerHTML = `${ICONS.sun}<span>Claro</span>`;
    dom.btnColorMode.title = 'Mudar para modo claro';
  } else {
    dom.btnColorMode.innerHTML = `${ICONS.moon}<span>Dark</span>`;
    dom.btnColorMode.title = 'Mudar para modo escuro';
  }

  // Sync pill
  dom.cloudPillText.textContent = syncStatus.connected
    ? `Nuvem · ${syncStatus.coupleId}`
    : syncStatus.mode === 'configured'
      ? 'Nuvem · Entrar'
      : 'Local · Nuvem';

  // Date navigation
  const isToday = ui.selectedDateKey === todayKey;
  dom.dateLabel.textContent = isToday
    ? `Hoje · ${formatDatePtBr(todayKey, 'short')}`
    : formatDatePtBr(ui.selectedDateKey, 'short');
  dom.btnDateNext.disabled = ui.selectedDateKey >= todayKey;
  dom.btnDateToday.hidden = isToday;

  // Read-only locked session badge (no switcher during use)
  if (ui.lockedUser) {
    const myName = data.profiles[ui.lockedUser].name;
    dom.sessionBadge.innerHTML = `<span class="session-dot"></span><span>Perfil: <strong>${escapeHtml(myName)}</strong></span>`;
    dom.sessionBadge.hidden = false;
    if (dom.desktopFabLabel) {
      dom.desktopFabLabel.textContent = `Registrar (${myName})`;
    }
  } else {
    dom.sessionBadge.hidden = true;
  }

  // Desktop Tabs
  const tabs = [
    { id: 'couple', label: 'Visão do Casal' },
    { id: 'male', label: data.profiles.male.name },
    { id: 'female', label: data.profiles.female.name }
  ];
  dom.desktopTabs.innerHTML = tabs
    .map((t) => {
      const active = ui.activeTab === t.id;
      return `<button type="button" class="segmented__btn ${active ? 'is-active' : ''}" aria-pressed="${active}" data-action="switch-tab" data-tab="${t.id}">${escapeHtml(t.label)}</button>`;
    })
    .join('');

  // Mobile Bottom Dock active states
  dom.bottomDock.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.tab === ui.activeTab);
  });
  const dockMaleLabel = document.getElementById('dock-label-male');
  const dockFemaleLabel = document.getElementById('dock-label-female');
  if (dockMaleLabel) dockMaleLabel.textContent = data.profiles.male.name.slice(0, 10);
  if (dockFemaleLabel) dockFemaleLabel.textContent = data.profiles.female.name.slice(0, 10);
}

function renderMain() {
  const { data, ui } = store.getState();
  const todayKey = getLocalDateKey();
  const history = computeHistoryAndStreaks(data, todayKey);

  renderHeaderAndChrome();

  if (ui.activeTab === 'couple') {
    dom.mainContent.innerHTML = renderCoupleView({ data, ui, history });
  } else {
    dom.mainContent.innerHTML = renderProfileView({ slot: ui.activeTab, data, ui, history });
  }
}

/* ==========================================================================
   Modal Builders
   ========================================================================== */

function openIdentityModal() {
  const { data } = store.getState();
  const maleName = data.profiles.male.name;
  const femaleName = data.profiles.female.name;
  const body = document.getElementById('dialog-identity-body');

  const renderChoiceContent = () => {
    const selName = modalState.pendingIdentity === 'male' ? maleName : femaleName;
    body.innerHTML = `
      <div class="form-stack">
        <p style="margin:0;font-size:0.9rem;color:var(--ink-secondary);line-height:1.5;">
          Escolha quem está usando este aparelho. Por segurança, cada pessoa registra e edita <strong>apenas os próprios dados</strong> e não pode alterar o perfil durante o uso.
        </p>

        <div class="identity-grid">
          <button
            type="button"
            class="identity-card identity-card--male ${modalState.pendingIdentity === 'male' ? 'is-selected' : ''}"
            data-pick-identity="male"
          >
            <div class="identity-avatar identity-avatar--male">${escapeHtml(maleName.charAt(0).toUpperCase())}</div>
            <div>
              <div style="font-size:1.06rem;font-weight:800;">${escapeHtml(maleName)}</div>
              <div style="font-size:0.76rem;color:var(--ink-secondary);margin-top:2px;">Perfil Masculino</div>
            </div>
          </button>

          <button
            type="button"
            class="identity-card identity-card--female ${modalState.pendingIdentity === 'female' ? 'is-selected' : ''}"
            data-pick-identity="female"
          >
            <div class="identity-avatar identity-avatar--female">${escapeHtml(femaleName.charAt(0).toUpperCase())}</div>
            <div>
              <div style="font-size:1.06rem;font-weight:800;">${escapeHtml(femaleName)}</div>
              <div style="font-size:0.76rem;color:var(--ink-secondary);margin-top:2px;">Perfil Feminino</div>
            </div>
          </button>
        </div>

        <button type="button" id="btn-confirm-identity" class="btn btn--primary" style="width:100%;padding:13px;">
          Entrar como ${escapeHtml(selName)}
        </button>
      </div>
    `;
  };

  renderChoiceContent();
  if (!dom.identityDialog.open) {
    dom.identityDialog.showModal();
  }
}

function openMealModal() {
  const slot = getLockedSlotOrPrompt();
  if (!slot) return;

  const { data, ui } = store.getState();
  const profile = data.profiles[slot];
  const dayRecord = data.days[slot]?.[ui.selectedDateKey] || {
    meals: [],
    workouts: [],
    isRestDay: false,
    usedFreeMeal: false
  };
  const freeInfo = computeWeeklyFreeMeals(data.days, slot, ui.selectedDateKey, profile.freeMealsPerWeek);
  const freeActive = Boolean(dayRecord.usedFreeMeal);
  const noFreeLeft = !freeActive && freeInfo.remainingCount <= 0;

  const body = document.getElementById('dialog-meal-body');
  body.innerHTML = `
    <div class="form-stack">
      <div style="font-size:0.82rem;color:var(--ink-secondary);font-weight:700;">
        Registrando para <strong>${escapeHtml(profile.name)}</strong> · ${escapeHtml(formatDatePtBr(ui.selectedDateKey, 'short'))}
      </div>

      <div class="modal-special-card ${freeActive ? 'modal-special-card--active-free' : ''}">
        <div style="display:flex;align-items:center;gap:10px;min-width:0;">
          <span class="squircle-badge" style="color:#D97706;">${ICONS.freeMeal}</span>
          <div style="min-width:0;">
            <div style="font-size:0.9rem;font-weight:800;">Usar Refeição Livre</div>
            <div style="font-size:0.75rem;color:var(--ink-secondary);">
              ${
                freeActive
                  ? 'Ativa neste dia (conta como Verde · 1.0 pt)'
                  : `Você ainda tem ${freeInfo.remainingCount} de ${freeInfo.quota} esta semana`
              }
            </div>
          </div>
        </div>
        <button
          type="button"
          id="btn-modal-toggle-free"
          class="btn ${freeActive ? 'btn--primary' : 'btn--glass'} btn--sm"
          ${noFreeLeft ? 'disabled' : ''}
        >
          ${freeActive ? 'Ativa · Desfazer' : noFreeLeft ? 'Cota esgotada' : 'Ativar hoje'}
        </button>
      </div>

      <form id="form-meal" class="form-stack">
        <div class="field">
          <span class="field__label">Atalhos rápidos</span>
          <div class="chip-group">
            <button type="button" class="chip-btn" data-preset-name="Café da manhã" data-preset-kcal="380">Café (~380)</button>
            <button type="button" class="chip-btn" data-preset-name="Almoço caseiro" data-preset-kcal="650">Almoço (~650)</button>
            <button type="button" class="chip-btn" data-preset-name="Lanche proteico" data-preset-kcal="280">Lanche (~280)</button>
            <button type="button" class="chip-btn" data-preset-name="Jantar equilibrado" data-preset-kcal="550">Jantar (~550)</button>
          </div>
        </div>

        <div class="field">
          <label class="field__label" for="meal-name-input">Descrição da refeição</label>
          <input id="meal-name-input" class="input" type="text" required maxlength="80" placeholder="Ex: Arroz, feijão, frango grelhado e salada" />
        </div>

        <div class="field">
          <label class="field__label" for="meal-kcal-input">Calorias (kcal)</label>
          <input id="meal-kcal-input" class="input tabular-nums" type="number" required min="1" max="6000" step="1" placeholder="Ex: 550" />
        </div>

        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:4px;">
          <button type="button" class="btn btn--glass" data-close-dialog="dialog-meal">Fechar</button>
          <button type="submit" class="btn btn--primary">Salvar Refeição</button>
        </div>
      </form>
    </div>
  `;

  if (!dom.mealDialog.open) {
    dom.mealDialog.showModal();
  }
  document.getElementById('meal-name-input')?.focus();
}

function updateWorkoutEstimate() {
  const { data, ui } = store.getState();
  if (!ui.lockedUser) return;
  const profile = data.profiles[ui.lockedUser];
  const durationEl = document.getElementById('workout-duration-input');
  const kcalEl = document.getElementById('workout-kcal-input');
  const previewEl = document.getElementById('workout-preview-kcal');
  if (!durationEl || !kcalEl || !previewEl) return;

  const estimated = estimateWorkoutKcal(
    modalState.workoutType,
    Number(durationEl.value) || 45,
    modalState.workoutIntensity,
    profile.weightKg
  );
  previewEl.textContent = `${estimated} kcal`;
  if (!modalState.workoutKcalEdited) {
    kcalEl.value = String(estimated);
  }
}

function openWorkoutModal() {
  const slot = getLockedSlotOrPrompt();
  if (!slot) return;

  const { data, ui } = store.getState();
  const profile = data.profiles[slot];
  const dayRecord = data.days[slot]?.[ui.selectedDateKey] || {
    meals: [],
    workouts: [],
    isRestDay: false,
    usedFreeMeal: false
  };
  const restActive = Boolean(dayRecord.isRestDay);

  modalState.workoutType = 'strength';
  modalState.workoutIntensity = 'moderate';
  modalState.workoutKcalEdited = false;

  const body = document.getElementById('dialog-workout-body');
  const tilesHtml = Object.entries(WORKOUT_TYPES)
    .map(
      ([key, spec]) =>
        `<button type="button" class="workout-tile ${modalState.workoutType === key ? 'is-active' : ''}" data-workout-type="${key}">${escapeHtml(spec.label)}</button>`
    )
    .join('');

  body.innerHTML = `
    <div class="form-stack">
      <div style="font-size:0.82rem;color:var(--ink-secondary);font-weight:700;">
        Registrando para <strong>${escapeHtml(profile.name)}</strong> · ${escapeHtml(formatDatePtBr(ui.selectedDateKey, 'short'))}
      </div>

      <div class="modal-special-card ${restActive ? 'modal-special-card--active-rest' : ''}">
        <div style="display:flex;align-items:center;gap:10px;min-width:0;">
          <span class="squircle-badge" style="color:#10B981;">${ICONS.rest}</span>
          <div style="min-width:0;">
            <div style="font-size:0.9rem;font-weight:800;">Dia de Descanso</div>
            <div style="font-size:0.75rem;color:var(--ink-secondary);">
              ${restActive ? 'Descanso programado ativo hoje' : 'Mantendo as kcal na faixa, o dia conta como Verde'}
            </div>
          </div>
        </div>
        <button
          type="button"
          id="btn-modal-toggle-rest"
          class="btn ${restActive ? 'btn--primary' : 'btn--glass'} btn--sm"
        >
          ${restActive ? 'Ativo · Desfazer' : 'Usar descanso'}
        </button>
      </div>

      <form id="form-workout" class="form-stack">
        <div class="field">
          <span class="field__label">Modalidade</span>
          <div class="workout-type-grid">${tilesHtml}</div>
        </div>

        <div class="form-grid-2">
          <div class="field">
            <label class="field__label" for="workout-duration-input">Duração (minutos)</label>
            <input id="workout-duration-input" class="input tabular-nums" type="number" required min="5" max="360" value="45" />
            <div class="chip-group">
              <button type="button" class="chip-btn" data-dur="30">30 min</button>
              <button type="button" class="chip-btn" data-dur="45">45 min</button>
              <button type="button" class="chip-btn" data-dur="60">60 min</button>
            </div>
          </div>

          <div class="field">
            <span class="field__label">Intensidade</span>
            <div class="chip-group">
              ${Object.entries(INTENSITY_LABELS)
                .map(
                  ([k, label]) =>
                    `<button type="button" class="chip-btn ${modalState.workoutIntensity === k ? 'is-active' : ''}" data-intensity="${k}">${label}</button>`
                )
                .join('')}
            </div>
          </div>
        </div>

        <div class="preview-box">
          <div>
            <div style="font-size:0.78rem;color:var(--ink-secondary);font-weight:700;">Gasto estimado (MET)</div>
            <div id="workout-preview-kcal" class="tabular-nums" style="font-size:1.15rem;font-weight:800;">0 kcal</div>
          </div>
          <div class="field" style="width:130px;">
            <label class="field__label" for="workout-kcal-input">Ajustar kcal</label>
            <input id="workout-kcal-input" class="input tabular-nums" type="number" min="0" max="3000" required />
          </div>
        </div>

        <div style="display:flex;justify-content:flex-end;gap:8px;">
          <button type="button" class="btn btn--glass" data-close-dialog="dialog-workout">Fechar</button>
          <button type="submit" class="btn btn--primary">Concluir Treino</button>
        </div>
      </form>
    </div>
  `;

  if (!dom.workoutDialog.open) {
    dom.workoutDialog.showModal();
  }
  updateWorkoutEstimate();
}

function updateSettingsPreview() {
  const preview = document.getElementById('settings-metabolic-preview');
  const form = document.getElementById('form-settings');
  if (!preview || !form) return;

  const draftProfile = {
    sex: form.sex.value,
    age: Number(form.age.value),
    weightKg: Number(form.weightKg.value),
    heightCm: Number(form.heightCm.value),
    activityFactor: Number(form.activityFactor.value),
    recompAdjustmentKcal: Number(form.recompAdjustmentKcal.value),
    manualGoalKcal: Number(form.manualGoalKcal.value) || 0,
    includeWorkoutKcal: form.includeWorkoutKcal.checked,
    toleranceMode: form.toleranceMode.value,
    toleranceValue: Number(form.toleranceValue.value) || 0
  };

  const bmr = calculateBmr(draftProfile);
  const targets = calculateDailyTargets(draftProfile);
  preview.innerHTML = `
    <div>
      <div style="font-size:0.78rem;color:var(--ink-secondary);font-weight:700;">Prévia Metabólica (Mifflin-St Jeor)</div>
      <div class="tabular-nums" style="font-size:0.95rem;font-weight:800;">
        TMB: ${bmr} kcal · Base: ${targets.baseMaintenance} kcal · Meta diária: ${targets.baseGoal} kcal
      </div>
      <div class="tabular-nums" style="font-size:0.78rem;color:var(--ink-secondary);">
        Faixa conforme sem treino: ${targets.minAccepted} – ${targets.maxAccepted} kcal
      </div>
    </div>
  `;
}

function openSettingsModal() {
  const slot = getLockedSlotOrPrompt();
  if (!slot) return;

  const { data } = store.getState();
  const p = data.profiles[slot];

  const body = document.getElementById('dialog-settings-body');
  body.innerHTML = `
    <form id="form-settings" class="form-stack">
      <div class="pill-badge pill-badge--neutral" style="align-self:flex-start;">
        Editando apenas o seu perfil: ${escapeHtml(p.name)}
      </div>

      <div class="form-grid-2">
        <div class="field">
          <label class="field__label" for="set-name">Nome</label>
          <input id="set-name" name="name" class="input" type="text" required maxlength="40" value="${escapeHtml(p.name)}" />
        </div>
        <div class="field">
          <label class="field__label" for="set-sex">Sexo biológico (TMB)</label>
          <select id="set-sex" name="sex" class="select">
            <option value="male" ${p.sex === 'male' ? 'selected' : ''}>Masculino</option>
            <option value="female" ${p.sex === 'female' ? 'selected' : ''}>Feminino</option>
          </select>
        </div>
      </div>

      <div class="form-grid-2" style="grid-template-columns:repeat(3,minmax(0,1fr));">
        <div class="field">
          <label class="field__label" for="set-age">Idade</label>
          <input id="set-age" name="age" class="input tabular-nums" type="number" min="14" max="100" required value="${p.age}" />
        </div>
        <div class="field">
          <label class="field__label" for="set-weight">Peso (kg)</label>
          <input id="set-weight" name="weightKg" class="input tabular-nums" type="number" step="0.1" min="35" max="250" required value="${p.weightKg}" />
        </div>
        <div class="field">
          <label class="field__label" for="set-height">Altura (cm)</label>
          <input id="set-height" name="heightCm" class="input tabular-nums" type="number" min="120" max="230" required value="${p.heightCm}" />
        </div>
      </div>

      <div class="form-grid-2">
        <div class="field">
          <label class="field__label" for="set-activity">Fator de atividade base</label>
          <select id="set-activity" name="activityFactor" class="select">
            ${ACTIVITY_FACTORS.map(
              (f) => `<option value="${f.value}" ${Number(p.activityFactor) === f.value ? 'selected' : ''}>${f.label}</option>`
            ).join('')}
          </select>
        </div>
        <div class="field">
          <label class="field__label" for="set-recomp">Ajuste recomposição (kcal)</label>
          <input id="set-recomp" name="recompAdjustmentKcal" class="input tabular-nums" type="number" min="-800" max="500" step="25" value="${p.recompAdjustmentKcal}" />
        </div>
      </div>

      <div class="form-grid-2">
        <div class="field">
          <label class="field__label" for="set-manual">Meta fixa opcional (0 = automático)</label>
          <input id="set-manual" name="manualGoalKcal" class="input tabular-nums" type="number" min="0" max="6000" step="10" value="${p.manualGoalKcal || 0}" />
        </div>
        <div class="field">
          <label class="field__label" for="set-free">Cota de refeições livres/semana</label>
          <input id="set-free" name="freeMealsPerWeek" class="input tabular-nums" type="number" min="0" max="7" value="${p.freeMealsPerWeek}" />
        </div>
      </div>

      <div class="form-grid-2">
        <div class="field">
          <label class="field__label" for="set-tol-mode">Tipo de margem de tolerância</label>
          <select id="set-tol-mode" name="toleranceMode" class="select">
            <option value="kcal" ${p.toleranceMode === 'kcal' ? 'selected' : ''}>Valor fixo (± kcal)</option>
            <option value="percent" ${p.toleranceMode === 'percent' ? 'selected' : ''}>Percentual (± %)</option>
          </select>
        </div>
        <div class="field">
          <label class="field__label" for="set-tol-val">Margem de tolerância</label>
          <input id="set-tol-val" name="toleranceValue" class="input tabular-nums" type="number" min="0" max="1000" value="${p.toleranceValue}" />
        </div>
      </div>

      <label style="display:flex;align-items:center;gap:8px;font-size:0.84rem;font-weight:600;cursor:pointer;">
        <input type="checkbox" name="includeWorkoutKcal" ${p.includeWorkoutKcal !== false ? 'checked' : ''} />
        Somar kcal estimadas do treino na meta diária
      </label>

      <label style="display:flex;align-items:center;gap:8px;font-size:0.84rem;font-weight:600;cursor:pointer;">
        <input type="checkbox" name="allowYellowInStreak" ${p.allowYellowInStreak !== false ? 'checked' : ''} />
        Dias Amarelos (0.5 pt) mantêm a constância sem vermelho
      </label>

      <div id="settings-metabolic-preview" class="preview-box"></div>

      <div style="display:flex;justify-content:flex-end;gap:8px;">
        <button type="button" class="btn btn--glass" data-close-dialog="dialog-settings">Cancelar</button>
        <button type="submit" class="btn btn--primary">Salvar Configurações</button>
      </div>
    </form>
  `;

  dom.settingsDialog.showModal();
  updateSettingsPreview();
}

function openCloudModal() {
  const syncStatus = cloudSync.getStatus();
  const savedConfigText = syncStatus.savedSettings?.config
    ? JSON.stringify(syncStatus.savedSettings.config, null, 2)
    : '';
  const savedCoupleId = syncStatus.savedSettings?.coupleId || '';

  const body = document.getElementById('dialog-cloud-body');
  body.innerHTML = `
    <div class="form-stack">
      <div class="preview-box" style="flex-direction:column;align-items:flex-start;">
        <div style="font-size:0.78rem;color:var(--ink-secondary);font-weight:700;">Status da Sincronização</div>
        <div style="font-size:0.95rem;font-weight:800;">${escapeHtml(syncStatus.message)}</div>
        ${syncStatus.user ? `<div style="font-size:0.76rem;color:var(--ink-secondary);">Conta: ${escapeHtml(syncStatus.user.email || 'Sessão Anônima')} (${escapeHtml(syncStatus.user.uid.slice(0, 8))}…)</div>` : ''}
      </div>

      <form id="form-firebase-config" class="form-stack">
        <div class="field">
          <label class="field__label" for="fb-couple-id">Código da Sala do Casal (mesmo código nos 2 celulares)</label>
          <input id="fb-couple-id" class="input" type="text" placeholder="ex: gabriel-fernanda-2026" value="${escapeHtml(savedCoupleId)}" />
        </div>

        <div class="field">
          <label class="field__label" for="fb-config-text">firebaseConfig (JSON ou snippet copiado do Firebase Console)</label>
          <textarea id="fb-config-text" class="textarea" rows="5" placeholder='{ "apiKey": "...", "authDomain": "...", "projectId": "...", "appId": "..." }'>${escapeHtml(savedConfigText)}</textarea>
        </div>

        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="submit" class="btn btn--primary btn--sm">Salvar Config Firebase</button>
          ${syncStatus.savedSettings?.config ? `<button type="button" class="btn btn--glass btn--sm" id="btn-fb-clear">Desvincular Nuvem</button>` : ''}
        </div>
      </form>

      ${
        syncStatus.mode !== 'local'
          ? `
        <div class="glass-subcard" style="padding:14px;display:flex;flex-direction:column;gap:10px;">
          <div style="font-size:0.84rem;font-weight:800;">Autenticação da Sala</div>
          <div style="font-size:0.74rem;color:var(--ink-secondary);">
            Dica para iPhone (app na Tela de Início): prefira <strong>Login Rápido Anônimo</strong> ou <strong>E-mail/Senha</strong>, pois o Safari pode bloquear pop-ups do Google em tela cheia.
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn--primary btn--sm" id="btn-auth-google">Entrar com Google</button>
            <button type="button" class="btn btn--glass btn--sm" id="btn-auth-anon">Login Rápido Anônimo</button>
            ${syncStatus.connected ? `<button type="button" class="btn btn--glass btn--sm" id="btn-sync-push">Enviar Dados Locais Agora</button>` : ''}
            ${syncStatus.user ? `<button type="button" class="btn btn--glass btn--sm" id="btn-auth-signout">Sair</button>` : ''}
          </div>
          <form id="form-auth-email" class="form-grid-2" style="align-items:end;">
            <div class="field">
              <label class="field__label" for="auth-email">E-mail</label>
              <input id="auth-email" class="input" type="email" placeholder="casal@email.com" />
            </div>
            <div class="field">
              <label class="field__label" for="auth-pass">Senha</label>
              <input id="auth-pass" class="input" type="password" minlength="6" placeholder="••••••" />
            </div>
            <button type="button" class="btn btn--glass btn--sm" id="btn-auth-email-login">Entrar E-mail</button>
            <button type="button" class="btn btn--glass btn--sm" id="btn-auth-email-signup">Criar Conta E-mail</button>
          </form>
        </div>
      `
          : ''
      }

      <div class="glass-subcard" style="padding:14px;display:flex;flex-direction:column;gap:10px;">
        <div style="font-size:0.84rem;font-weight:800;">Backup Manual JSON & Demonstração</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn btn--glass btn--sm" id="btn-export-json">Exportar Backup JSON</button>
          <label class="btn btn--glass btn--sm" style="cursor:pointer;">
            Importar Backup JSON
            <input id="input-import-json" type="file" accept=".json,application/json" hidden />
          </label>
          <button type="button" class="btn btn--glass btn--sm" data-action="load-demo">Carregar Demo 18 Semanas</button>
          <button type="button" class="btn btn--glass btn--sm" data-action="reset-data">Zerar Tudo</button>
        </div>
      </div>
    </div>
  `;

  dom.cloudDialog.showModal();
}

function openDayInspectModal(slot, dateKey) {
  const { data, ui } = store.getState();
  const isMine = ui.lockedUser === slot;
  const todayKey = getLocalDateKey();
  const history = computeHistoryAndStreaks(data, todayKey);
  const slotResult = history[slot];
  const ev = slotResult.evalMap[dateKey];
  const dayRecord = data.days[slot]?.[dateKey] || {
    meals: [],
    workouts: [],
    isRestDay: false,
    usedFreeMeal: false
  };
  const profile = data.profiles[slot];

  modalState.inspectSlot = slot;
  modalState.inspectDateKey = dateKey;

  const statusText =
    ev?.status === 'green'
      ? 'Verde (1.0 pt)'
      : ev?.status === 'yellow'
        ? 'Amarelo (0.5 pt)'
        : ev?.status === 'red'
          ? 'Vermelho (0.0 pt)'
          : 'Em andamento / Sem registro';

  const body = document.getElementById('dialog-day-body');
  body.innerHTML = `
    <div class="form-stack">
      <div>
        <div style="font-size:0.8rem;color:var(--ink-secondary);font-weight:700;">${escapeHtml(profile.name)} · ${escapeHtml(formatDatePtBr(dateKey, 'long'))}</div>
        <div style="font-size:1.25rem;font-weight:800;margin-top:4px;">${statusText}</div>
        ${ev ? `<div style="font-size:0.86rem;color:var(--ink-secondary);margin-top:4px;">${escapeHtml(ev.reason)}</div>` : ''}
        ${ev?.shieldProtected ? `<div class="pill-badge pill-badge--neutral" style="margin-top:8px;">Constância protegida por Escudo</div>` : ''}
      </div>

      ${
        ev
          ? `
        <div class="form-grid-2">
          <div class="glass-subcard mini-stat">
            <span class="mini-stat__label">Calorias</span>
            <span class="mini-stat__val tabular-nums">${ev.consumedKcal} / ${ev.targetKcal} kcal</span>
          </div>
          <div class="glass-subcard mini-stat">
            <span class="mini-stat__label">Treinos / Descanso</span>
            <span class="mini-stat__val">${dayRecord.workouts.length > 0 ? `${dayRecord.workouts.length} treino(s) (+${ev.workoutKcal} kcal)` : dayRecord.isRestDay ? 'Dia de descanso' : 'Sem treino'}</span>
          </div>
        </div>
      `
          : ''
      }

      <div style="display:flex;justify-content:flex-end;gap:8px;">
        <button type="button" class="btn btn--glass" data-close-dialog="dialog-day">Fechar</button>
        <button type="button" class="btn btn--primary" id="btn-go-inspect-day">
          ${isMine ? 'Editar Registros deste Dia' : 'Ver Dia (Somente leitura)'}
        </button>
      </div>
    </div>
  `;

  dom.dayDialog.showModal();
}

function openFlameTiersModal(currentDays) {
  const { ui } = store.getState();
  const body = document.getElementById('dialog-flame-tiers-body');
  body.innerHTML = renderFlameTiersList(Number(currentDays) || 0, ui.colorMode);
  dom.flameTiersDialog.showModal();
}

/* ==========================================================================
   Event Wiring
   ========================================================================== */

document.addEventListener('click', (event) => {
  // Startup identity picker clicks
  const pickIdentityEl = event.target.closest('[data-pick-identity]');
  if (pickIdentityEl) {
    modalState.pendingIdentity = pickIdentityEl.dataset.pickIdentity;
    openIdentityModal();
    return;
  }

  if (event.target.closest('#btn-confirm-identity')) {
    const slot = modalState.pendingIdentity;
    const { data } = store.getState();
    store.lockUserOnce(slot);
    dom.identityDialog.close();
    showToast(`Bem-vindo(a), ${data.profiles[slot].name}! Seus registros estão prontos.`);
    return;
  }

  // Toggle "+" Speed-Dial menu (Mobile Dock FAB & Desktop Floating FAB)
  if (event.target.closest('#dock-fab') || event.target.closest('#desktop-fab')) {
    if (!getLockedSlotOrPrompt()) return;
    setFabMenuOpen(!modalState.fabMenuOpen);
    return;
  }

  if (event.target === dom.fabBackdrop) {
    setFabMenuOpen(false);
    return;
  }

  // Embedded modal toggles: Free Meal (inside Meal) & Rest Day (inside Workout)
  if (event.target.closest('#btn-modal-toggle-free')) {
    const slot = getLockedSlotOrPrompt();
    if (!slot) return;
    const { data, ui } = store.getState();
    const dateKey = ui.selectedDateKey;
    const currentDay = data.days[slot]?.[dateKey];
    const freeInfo = computeWeeklyFreeMeals(data.days, slot, dateKey, data.profiles[slot].freeMealsPerWeek);

    if (!currentDay?.usedFreeMeal && freeInfo.remainingCount <= 0) {
      showToast('Cota semanal de refeições livres já utilizada.');
      return;
    }
    store.toggleFreeMeal(slot, dateKey);
    const nowActive = !currentDay?.usedFreeMeal;
    showToast(nowActive ? 'Refeição livre ativada! Dia contabilizado como Verde.' : 'Refeição livre desmarcada.');
    openMealModal();
    return;
  }

  if (event.target.closest('#btn-modal-toggle-rest')) {
    const slot = getLockedSlotOrPrompt();
    if (!slot) return;
    const { data, ui } = store.getState();
    const dateKey = ui.selectedDateKey;
    const wasActive = Boolean(data.days[slot]?.[dateKey]?.isRestDay);
    store.toggleRestDay(slot, dateKey);
    showToast(!wasActive ? 'Dia de descanso ativado!' : 'Dia de descanso desmarcado.');
    openWorkoutModal();
    return;
  }

  const closeId = event.target.closest('[data-close-dialog]')?.dataset.closeDialog;
  if (closeId && closeId !== 'dialog-identity') {
    document.getElementById(closeId)?.close();
    return;
  }

  const actionEl = event.target.closest('[data-action]');
  if (actionEl) {
    const { action, tab, slot, id, date, days } = actionEl.dataset;

    if (action === 'switch-tab') {
      setFabMenuOpen(false);
      store.setTab(tab);
      return;
    }
    if (action === 'open-meal') {
      setFabMenuOpen(false);
      openMealModal();
      return;
    }
    if (action === 'open-workout') {
      setFabMenuOpen(false);
      openWorkoutModal();
      return;
    }
    if (action === 'open-settings') {
      setFabMenuOpen(false);
      openSettingsModal();
      return;
    }
    if (action === 'open-flame-tiers') {
      openFlameTiersModal(days);
      return;
    }
    if (action === 'delete-meal') {
      if (!store.removeMeal(slot, store.getState().ui.selectedDateKey, id)) {
        showToast('Você só pode alterar os seus próprios registros.');
      } else {
        showToast('Refeição removida.');
      }
      return;
    }
    if (action === 'delete-workout') {
      if (!store.removeWorkout(slot, store.getState().ui.selectedDateKey, id)) {
        showToast('Você só pode alterar os seus próprios registros.');
      } else {
        showToast('Treino removido.');
      }
      return;
    }
    if (action === 'inspect-day') {
      openDayInspectModal(slot, date);
      return;
    }
    if (action === 'load-demo') {
      store.loadDemoData18Weeks(getLocalDateKey());
      dom.cloudDialog.close();
      showToast('Demonstração de 18 semanas carregada (foguinho no dia 17!).');
      return;
    }
    if (action === 'reset-data') {
      store.resetAllData();
      dom.cloudDialog.close();
      showToast('Dados zerados. Prontos para começar do zero.');
      return;
    }
    if (action === 'dismiss-demo-banner') {
      store.dismissDemoBanner();
      return;
    }
  }

  // Modal internal delegated chips/tiles
  const presetBtn = event.target.closest('[data-preset-name]');
  if (presetBtn) {
    document.getElementById('meal-name-input').value = presetBtn.dataset.presetName;
    document.getElementById('meal-kcal-input').value = presetBtn.dataset.presetKcal;
    return;
  }

  const wrkTypeBtn = event.target.closest('[data-workout-type]');
  if (wrkTypeBtn) {
    modalState.workoutType = wrkTypeBtn.dataset.workoutType;
    dom.workoutDialog.querySelectorAll('[data-workout-type]').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.workoutType === modalState.workoutType);
    });
    updateWorkoutEstimate();
    return;
  }

  const durBtn = event.target.closest('[data-dur]');
  if (durBtn) {
    document.getElementById('workout-duration-input').value = durBtn.dataset.dur;
    updateWorkoutEstimate();
    return;
  }

  const intensityBtn = event.target.closest('[data-intensity]');
  if (intensityBtn) {
    modalState.workoutIntensity = intensityBtn.dataset.intensity;
    dom.workoutDialog.querySelectorAll('[data-intensity]').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.intensity === modalState.workoutIntensity);
    });
    updateWorkoutEstimate();
    return;
  }

  if (event.target.closest('#btn-go-inspect-day')) {
    store.setSelectedDate(modalState.inspectDateKey);
    store.setTab(modalState.inspectSlot);
    dom.dayDialog.close();
  }
});

// Close "+" speed-dial on Escape; block Escape on mandatory identity dialog
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    if (!store.getState().ui.lockedUser && dom.identityDialog.open) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (modalState.fabMenuOpen) {
      setFabMenuOpen(false);
    }
  }
}, true);

// Prevent dismissing startup identity dialog with Esc or browser CloseWatcher
dom.identityDialog.addEventListener('cancel', (event) => {
  if (!store.getState().ui.lockedUser) {
    event.preventDefault();
  }
});

dom.identityDialog.addEventListener('close', () => {
  if (!store.getState().ui.lockedUser) {
    requestAnimationFrame(() => {
      if (!store.getState().ui.lockedUser && !dom.identityDialog.open) {
        dom.identityDialog.showModal();
      }
    });
  }
});

// Header Controls
dom.btnDatePrev.addEventListener('click', () => {
  const { ui } = store.getState();
  store.setSelectedDate(addDays(ui.selectedDateKey, -1));
});

dom.btnDateNext.addEventListener('click', () => {
  const { ui } = store.getState();
  const todayKey = getLocalDateKey();
  const next = addDays(ui.selectedDateKey, 1);
  if (next <= todayKey) {
    store.setSelectedDate(next);
  }
});

dom.btnDateToday.addEventListener('click', () => {
  store.setSelectedDate(getLocalDateKey());
});

dom.btnColorMode.addEventListener('click', () => {
  store.toggleColorMode();
});

dom.btnCloudSync.addEventListener('click', () => {
  setFabMenuOpen(false);
  openCloudModal();
});

// Modal Forms Input & Submission
document.addEventListener('input', (event) => {
  if (event.target.id === 'workout-duration-input') {
    updateWorkoutEstimate();
  } else if (event.target.id === 'workout-kcal-input') {
    modalState.workoutKcalEdited = true;
  } else if (event.target.closest('#form-settings')) {
    updateSettingsPreview();
  }
});

document.addEventListener('change', (event) => {
  if (event.target.closest('#form-settings')) {
    updateSettingsPreview();
  }

  if (event.target.id === 'input-import-json') {
    const file = event.target.files?.[0];
    if (!file) return;
    file.text().then((txt) => {
      try {
        store.importBackupJson(txt);
        dom.cloudDialog.close();
        showToast('Backup importado com sucesso!');
      } catch (err) {
        showToast(err.message);
      }
    });
  }
});

document.addEventListener('submit', async (event) => {
  if (event.target.id === 'form-meal') {
    event.preventDefault();
    const slot = getLockedSlotOrPrompt();
    if (!slot) return;
    const name = document.getElementById('meal-name-input').value.trim();
    const kcal = Number(document.getElementById('meal-kcal-input').value);
    const { ui } = store.getState();
    store.addMeal(slot, ui.selectedDateKey, {
      name,
      kcal,
      time: formatTimeNow()
    });
    dom.mealDialog.close();
    showToast(`Refeição (+${kcal} kcal) registrada!`);
    return;
  }

  if (event.target.id === 'form-workout') {
    event.preventDefault();
    const slot = getLockedSlotOrPrompt();
    if (!slot) return;
    const durationMin = Number(document.getElementById('workout-duration-input').value);
    const kcal = Number(document.getElementById('workout-kcal-input').value);
    const spec = WORKOUT_TYPES[modalState.workoutType] || WORKOUT_TYPES.strength;
    const { ui } = store.getState();
    store.addWorkout(slot, ui.selectedDateKey, {
      type: modalState.workoutType,
      label: spec.label,
      durationMin,
      intensity: modalState.workoutIntensity,
      kcal,
      time: formatTimeNow()
    });
    dom.workoutDialog.close();
    showToast(`${spec.label} (+${kcal} kcal) concluído!`);
    return;
  }

  if (event.target.id === 'form-settings') {
    event.preventDefault();
    const slot = getLockedSlotOrPrompt();
    if (!slot) return;
    const form = event.target;
    store.updateProfile(slot, {
      name: form.name.value.trim() || (slot === 'male' ? 'Gabriel' : 'Fernanda'),
      sex: form.sex.value,
      age: Number(form.age.value),
      weightKg: Number(form.weightKg.value),
      heightCm: Number(form.heightCm.value),
      activityFactor: Number(form.activityFactor.value),
      recompAdjustmentKcal: Number(form.recompAdjustmentKcal.value),
      manualGoalKcal: Number(form.manualGoalKcal.value) || 0,
      freeMealsPerWeek: Number(form.freeMealsPerWeek.value),
      toleranceMode: form.toleranceMode.value,
      toleranceValue: Number(form.toleranceValue.value),
      includeWorkoutKcal: form.includeWorkoutKcal.checked,
      allowYellowInStreak: form.allowYellowInStreak.checked
    });
    dom.settingsDialog.close();
    showToast('Configurações metabólicas atualizadas!');
    return;
  }

  if (event.target.id === 'form-firebase-config') {
    event.preventDefault();
    const rawConfig = document.getElementById('fb-config-text').value;
    const rawCoupleId = document.getElementById('fb-couple-id').value;
    try {
      await cloudSync.saveConfigAndConnect(rawConfig, rawCoupleId);
      openCloudModal();
      showToast('Configuração Firebase salva! Agora escolha um método de login.');
    } catch (err) {
      showToast(err.message);
    }
  }
});

// Cloud modal button handlers
dom.cloudDialog.addEventListener('click', async (event) => {
  const id = event.target.id;
  try {
    if (id === 'btn-fb-clear') {
      await cloudSync.clearCloudConfig();
      openCloudModal();
      showToast('Nuvem desvinculada. App voltou para o modo local.');
    } else if (id === 'btn-auth-anon') {
      await cloudSync.signInAnonymous();
      openCloudModal();
      showToast('Conectado anonimamente à sala do casal!');
    } else if (id === 'btn-auth-google') {
      await cloudSync.signInGoogle();
      openCloudModal();
      showToast('Conectado com Google!');
    } else if (id === 'btn-auth-email-login' || id === 'btn-auth-email-signup') {
      const email = document.getElementById('auth-email').value.trim();
      const pass = document.getElementById('auth-pass').value;
      if (!email || pass.length < 6) {
        showToast('Informe um e-mail válido e senha com ao menos 6 caracteres.');
        return;
      }
      await cloudSync.signInEmail(email, pass, id === 'btn-auth-email-signup');
      openCloudModal();
      showToast('Autenticação realizada!');
    } else if (id === 'btn-sync-push') {
      await cloudSync.pushLocalStateNow();
      showToast('Dados locais enviados para o Firestore!');
    } else if (id === 'btn-auth-signout') {
      await cloudSync.signOutCloud();
      openCloudModal();
      showToast('Sessão encerrada.');
    } else if (id === 'btn-export-json') {
      const blob = new Blob([store.exportBackupJson()], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `evolui-casal-backup-${getLocalDateKey()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Backup JSON baixado!');
    }
  } catch (err) {
    showToast(err.message || 'Erro na operação Firebase.');
  }
});

// Close dismissible dialogs on backdrop click (NEVER dialog-identity)
[dom.mealDialog, dom.workoutDialog, dom.settingsDialog, dom.cloudDialog, dom.dayDialog, dom.flameTiersDialog].forEach(
  (dlg) => {
    dlg.addEventListener('click', (event) => {
      if (event.target === dlg) {
        dlg.close();
      }
    });
  }
);

// Subscriptions & Boot
store.subscribe(() => renderMain());
cloudSync.subscribeStatus(() => renderMain());

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

renderMain();
cloudSync.autoInitIfConfigured();

if (!store.getState().ui.lockedUser) {
  openIdentityModal();
}
