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
import { createMealSheetController } from './meal-sheet.js';

// Load switch polyfill strictly when native `<input type="checkbox" switch>` is unsupported
if (typeof HTMLInputElement !== 'undefined' && !('switch' in HTMLInputElement.prototype)) {
  import('https://cdn.jsdelivr.net/npm/input-switch-polyfill/+esm')
    .then(() => {
      document.documentElement.dataset.switchPolyfill = 'loaded';
    })
    .catch(() => {
      // Offline / blocked CDN: CSS fallback styling on [data-switch-fallback] stays active
    });
}

const store = createAppStore();
const cloudSync = createFirebaseSync(store);

const THEME_COLORS = {
  light: { couple: '#E6F1FA', male: '#CBE0FC', female: '#F2E8FD' },
  dark: { couple: '#07101C', male: '#040B17', female: '#10081B' }
};

const dom = {
  root: document.documentElement,
  metaColorScheme: document.querySelector('meta[name="color-scheme"]'),
  metaThemeColor: document.querySelector('meta[name="theme-color"]'),
  topTitle: document.getElementById('top-nav-title'),
  mainContent: document.getElementById('main-content'),
  btnDatePrev: document.getElementById('btn-date-prev'),
  btnDateLabel: document.getElementById('btn-date-label'),
  btnDateNext: document.getElementById('btn-date-next'),
  btnColorMode: document.getElementById('btn-color-mode'),
  btnCloudSync: document.getElementById('btn-cloud-sync'),
  cloudDot: document.getElementById('cloud-dot'),
  bottomDock: document.getElementById('bottom-dock'),
  dockFab: document.getElementById('dock-fab'),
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

const DISMISSIBLE_DIALOGS = [
  dom.mealDialog,
  dom.workoutDialog,
  dom.settingsDialog,
  dom.cloudDialog,
  dom.dayDialog,
  dom.flameTiersDialog
];

let modalState = {
  pendingIdentity: 'male',
  pendingKey: '',
  unlockBusy: false,
  workoutType: 'strength',
  workoutIntensity: 'moderate',
  workoutKcalEdited: false,
  inspectSlot: 'male',
  inspectDateKey: getLocalDateKey(),
  fabMenuOpen: false
};

/* ==========================================================================
   Top-Layer Discrete Exit Fallback (Safari & Firefox — animate-to-from-top-layer)
   ========================================================================== */
let cachedDisplayTransitionSupport;
function canTransitionDisplay() {
  if (cachedDisplayTransitionSupport !== undefined) return cachedDisplayTransitionSupport;
  if (!window.CSS?.supports?.('transition-behavior', 'allow-discrete') || !document.body) {
    return false;
  }
  const probe = document.createElement('div');
  probe.style.cssText = 'transition: display 1s allow-discrete !important; display: block;';
  document.body.appendChild(probe);
  getComputedStyle(probe).display;
  probe.style.display = 'none';
  cachedDisplayTransitionSupport = getComputedStyle(probe).display === 'block';
  probe.remove();
  return cachedDisplayTransitionSupport;
}

function supportsTopLayerExit() {
  return Boolean(window.CSS?.supports?.('overlay', 'auto') && canTransitionDisplay());
}

async function closeTopLayer(dialog) {
  if (!dialog || !dialog.open) return;
  if (dialog === dom.mealDialog) {
    mealSheet?.stopCamera?.();
  }
  if (!supportsTopLayerExit()) {
    dialog.setAttribute('data-closing', '');
    const animations = dialog.getAnimations({ subtree: true });
    if (animations.length > 0) {
      await Promise.race([
        Promise.allSettled(animations.map((a) => a.finished)),
        new Promise((r) => setTimeout(r, 450))
      ]);
    }
    if (!dialog.hasAttribute('data-closing')) return;
    dialog.removeAttribute('data-closing');
  }
  dialog.close();
}

function openDialog(dialog) {
  if (!dialog) return;
  dialog.removeAttribute('data-closing');
  if (!dialog.open) {
    dialog.showModal();
  }
}

/* ==========================================================================
   Toast, Speed-Dial & Chrome Rendering
   ========================================================================== */
function showToast(message) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  dom.toastContainer.appendChild(el);
  setTimeout(() => el.remove(), 2600);
}

function setFabMenuOpen(isOpen) {
  modalState.fabMenuOpen = Boolean(isOpen);
  dom.fabMenu.hidden = !modalState.fabMenuOpen;
  dom.fabBackdrop.hidden = !modalState.fabMenuOpen;
  dom.dockFab?.classList.toggle('is-open', modalState.fabMenuOpen);
  dom.dockFab?.setAttribute('aria-expanded', String(modalState.fabMenuOpen));
}

function getLockedSlotOrPrompt() {
  const { ui } = store.getState();
  if (!ui.lockedUser) {
    openIdentityModal();
    return null;
  }
  return ui.lockedUser;
}

function formatCompactDate(dateKey, todayKey) {
  if (dateKey === todayKey) return 'Hoje';
  if (dateKey === addDays(todayKey, -1)) return 'Ontem';
  const short = formatDatePtBr(dateKey, 'short'); // e.g. "Dom, 6 de dez"
  const parts = short.split(', ');
  return (parts[1] || short).replace(' de ', ' ');
}

function renderChrome() {
  const { data, ui } = store.getState();
  const syncStatus = cloudSync.getStatus();
  const todayKey = getLocalDateKey();

  dom.root.setAttribute('data-theme', ui.activeTab);
  dom.root.setAttribute('data-mode', ui.colorMode);
  dom.root.setAttribute('data-locked', ui.lockedUser ? 'false' : 'true');

  if (dom.metaColorScheme) {
    dom.metaColorScheme.content = ui.colorSchemeOverride || 'light dark';
  }
  if (dom.metaThemeColor) {
    const bg = THEME_COLORS[ui.colorMode]?.[ui.activeTab] || '#E6F1FA';
    dom.metaThemeColor.setAttribute('content', bg);
  }

  // Dynamic compact title
  if (dom.topTitle) {
    dom.topTitle.textContent =
      ui.activeTab === 'couple'
        ? 'Evolui'
        : data.profiles[ui.activeTab]?.name || 'Evolui';
  }

  // Cloud status dot
  dom.cloudDot?.classList.toggle('cloud-dot--live', Boolean(syncStatus.connected));
  dom.btnCloudSync?.setAttribute(
    'title',
    syncStatus.connected ? 'Nuvem sincronizada' : syncStatus.message
  );

  // Date capsule
  const isToday = ui.selectedDateKey === todayKey;
  dom.btnDateLabel.textContent = formatCompactDate(ui.selectedDateKey, todayKey);
  dom.btnDateLabel.classList.toggle('is-past', !isToday);
  dom.btnDateNext.disabled = ui.selectedDateKey >= todayKey;

  // Floating bottom dock
  dom.bottomDock.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.tab === ui.activeTab);
  });
  const dockMale = document.getElementById('dock-label-male');
  const dockFemale = document.getElementById('dock-label-female');
  if (dockMale) dockMale.textContent = data.profiles.male.name.slice(0, 9);
  if (dockFemale) dockFemale.textContent = data.profiles.female.name.slice(0, 9);
}

function renderMain() {
  const { data, ui } = store.getState();
  const todayKey = getLocalDateKey();
  const history = computeHistoryAndStreaks(data, todayKey);

  renderChrome();

  if (ui.activeTab === 'couple') {
    dom.mainContent.innerHTML = renderCoupleView({ data, ui, history });
  } else {
    dom.mainContent.innerHTML = renderProfileView({ slot: ui.activeTab, data, ui, history });
  }
}

/* ==========================================================================
   Modals & Native Bottom Sheets
   ========================================================================== */

function isIosSafariNotStandalone() {
  const ua = navigator.userAgent || '';
  const isIos =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone =
    Boolean(window.navigator.standalone) ||
    window.matchMedia?.('(display-mode: standalone)')?.matches;
  return isIos && !standalone;
}

function openIdentityModal(errorMsg = '') {
  const { data } = store.getState();
  const maleName = data.profiles.male.name;
  const femaleName = data.profiles.female.name;
  const body = document.getElementById('dialog-identity-body');
  const existingInput = document.getElementById('identity-key-input');
  if (existingInput) modalState.pendingKey = existingInput.value;

  const selName = modalState.pendingIdentity === 'male' ? maleName : femaleName;
  const busy = Boolean(modalState.unlockBusy);
  const showIosTip = isIosSafariNotStandalone();

  body.innerHTML = `
    <form id="form-unlock-identity" class="form-stack">
      ${
        showIosTip
          ? `<div class="ios-install-tip"><strong>iPhone:</strong> adicione à Tela de Início (↑) e abra pelo ícone antes de inserir a chave.</div>`
          : ''
      }

      <div class="identity-grid">
        <button
          type="button"
          class="identity-card identity-card--male ${modalState.pendingIdentity === 'male' ? 'is-selected' : ''}"
          data-pick-identity="male"
          ${busy ? 'disabled' : ''}
        >
          <div class="identity-avatar identity-avatar--male">${escapeHtml(maleName.charAt(0).toUpperCase())}</div>
          <span style="font-size:0.96rem;font-weight:800;">${escapeHtml(maleName)}</span>
        </button>

        <button
          type="button"
          class="identity-card identity-card--female ${modalState.pendingIdentity === 'female' ? 'is-selected' : ''}"
          data-pick-identity="female"
          ${busy ? 'disabled' : ''}
        >
          <div class="identity-avatar identity-avatar--female">${escapeHtml(femaleName.charAt(0).toUpperCase())}</div>
          <span style="font-size:0.96rem;font-weight:800;">${escapeHtml(femaleName)}</span>
        </button>
      </div>

      <div class="field">
        <label class="field__label" for="identity-key-input">Chave secreta do casal</label>
        <input
          id="identity-key-input"
          class="input tabular-nums"
          type="text"
          required
          autocomplete="off"
          autocapitalize="characters"
          spellcheck="false"
          maxlength="32"
          placeholder="XXXX-XXXX-XXXX-XXXX"
          style="text-align:center;letter-spacing:0.1em;font-weight:800;text-transform:uppercase;"
          value="${escapeHtml(modalState.pendingKey || '')}"
          ${busy ? 'disabled' : ''}
        />
      </div>

      ${errorMsg ? `<div class="key-error-msg" role="alert">${escapeHtml(errorMsg)}</div>` : ''}

      <button type="submit" id="btn-confirm-identity" class="btn btn--primary" style="width:100%;" ${busy ? 'disabled' : ''}>
        ${busy ? 'Verificando…' : `Entrar como ${escapeHtml(selName)}`}
      </button>
    </form>
  `;

  openDialog(dom.identityDialog);
}

/* ==========================================================================
   Post-Interaction Validation ARIA Sync (validate-input-after-interaction)
   ========================================================================== */
const SUPPORTS_USER_INVALID = Boolean(window.CSS?.supports?.('selector(:user-invalid)'));
const validationDirty = new WeakMap();
const validationFlagged = new WeakSet();
const validationAnnounced = new WeakSet();
let validationAnnounceTimer = 0;
let validationAnnouncedField = null;

const ariaAnnouncer = document.createElement('div');
ariaAnnouncer.setAttribute('aria-live', 'polite');
ariaAnnouncer.className = 'visually-hidden';
document.body.append(ariaAnnouncer);

function linkFieldError(el, shown) {
  const errorId = el.dataset?.error;
  if (!errorId) return;
  const ids = (el.getAttribute('aria-describedby') || '')
    .split(/\s+/)
    .filter((id) => id && id !== errorId);
  if (shown) ids.push(errorId);
  if (ids.length) el.setAttribute('aria-describedby', ids.join(' '));
  else el.removeAttribute('aria-describedby');
}

function getSpokenText(node) {
  const copy = node.cloneNode(true);
  copy.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove());
  copy
    .querySelectorAll('[role="img"][aria-label]')
    .forEach((n) => n.replaceWith(`${n.getAttribute('aria-label')}: `));
  return copy.textContent.replace(/\s+/g, ' ').trim();
}

function announceFieldError(el) {
  const errorEl = el.dataset?.error ? document.getElementById(el.dataset.error) : null;
  if (!errorEl) return;
  const labelText = el.labels?.[0] ? `${getSpokenText(el.labels[0])}: ` : '';
  clearTimeout(validationAnnounceTimer);
  ariaAnnouncer.textContent = '';
  validationAnnouncedField = el;
  validationAnnounceTimer = setTimeout(() => {
    ariaAnnouncer.textContent = labelText + getSpokenText(errorEl);
  }, 500);
}

function syncFieldAria(el, announce = false) {
  if (!el?.matches?.('input, select, textarea')) return;
  if (!SUPPORTS_USER_INVALID) {
    if (!el.hasAttribute('aria-invalid')) el.setAttribute('aria-invalid', 'false');
    return;
  }
  const invalid = el.matches(':user-invalid');
  if (invalid) {
    if (announce && !validationAnnounced.has(el)) {
      announceFieldError(el);
      validationAnnounced.add(el);
    }
    el.setAttribute('aria-invalid', 'true');
    linkFieldError(el, true);
    validationFlagged.add(el);
  } else if (validationFlagged.has(el) || el.getAttribute('aria-invalid') !== 'true') {
    el.setAttribute('aria-invalid', 'false');
    linkFieldError(el, false);
    validationFlagged.delete(el);
    validationAnnounced.delete(el);
    if (validationAnnouncedField === el) {
      clearTimeout(validationAnnounceTimer);
      ariaAnnouncer.textContent = '';
    }
  }
}

function syncAriaWithin(root) {
  root?.querySelectorAll?.('input, select, textarea').forEach((el) => syncFieldAria(el));
}

if (SUPPORTS_USER_INVALID) {
  document.addEventListener('blur', (e) => syncFieldAria(e.target, true), true);
  document.addEventListener('input', (e) => {
    if (e.target?.hasAttribute?.('aria-invalid')) syncFieldAria(e.target);
  });
  document.addEventListener('change', (e) => syncFieldAria(e.target, true), true);
  document.addEventListener(
    'invalid',
    (e) => {
      validationAnnounced.add(e.target);
      syncFieldAria(e.target);
    },
    true
  );
  document.addEventListener(
    'reset',
    (e) => {
      setTimeout(() => [...(e.target?.elements || [])].forEach((el) => syncFieldAria(el)));
    },
    true
  );
} else {
  const applyFallback = (input) => {
    const valid = input.validity.valid;
    input.classList.toggle('user-invalid-fallback', !valid);
    input.setAttribute('aria-invalid', valid ? 'false' : 'true');
    linkFieldError(input, !valid);
  };
  document.addEventListener(
    'blur',
    (e) => {
      if (!e.target?.checkValidity) return;
      const st = validationDirty.get(e.target) || { interacted: false, blurred: false };
      st.blurred = true;
      validationDirty.set(e.target, st);
      if (st.interacted) applyFallback(e.target);
    },
    true
  );
  document.addEventListener('input', (e) => {
    if (!e.target?.checkValidity) return;
    const st = validationDirty.get(e.target) || { interacted: false, blurred: false };
    st.interacted = true;
    validationDirty.set(e.target, st);
    if (st.blurred) applyFallback(e.target);
  });
  document.addEventListener(
    'invalid',
    (e) => {
      if (!e.target?.checkValidity) return;
      validationDirty.set(e.target, { interacted: true, blurred: true });
      applyFallback(e.target);
    },
    true
  );
}

const mealSheet = createMealSheetController({
  dialogEl: dom.mealDialog,
  titleEl: document.getElementById('dialog-meal-title'),
  backBtnEl: document.getElementById('btn-meal-back'),
  bodyEl: document.getElementById('dialog-meal-body'),
  store,
  openDialog,
  closeDialog: closeTopLayer,
  showToast,
  syncAriaWithin
});

function openMealModal(initialTab = 'templates') {
  const slot = getLockedSlotOrPrompt();
  if (!slot) return;
  mealSheet.openNew(slot, initialTab);
}

function openEditMealModal(slot, mealId) {
  const locked = getLockedSlotOrPrompt();
  if (!locked || locked !== slot) return;
  const { data, ui } = store.getState();
  const meal = (data.days[slot]?.[ui.selectedDateKey]?.meals || []).find((m) => m.id === mealId);
  if (!meal) return;
  mealSheet.openEditMeal(slot, meal);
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

  const tilesHtml = Object.entries(WORKOUT_TYPES)
    .map(
      ([key, spec]) =>
        `<button type="button" class="workout-tile ${modalState.workoutType === key ? 'is-active' : ''}" data-workout-type="${key}">${escapeHtml(spec.label)}</button>`
    )
    .join('');

  const body = document.getElementById('dialog-workout-body');
  body.innerHTML = `
    <div class="form-stack">
      <div class="special-toggle ${restActive ? 'special-toggle--rest' : ''}">
        <div style="display:flex;align-items:center;gap:9px;min-inline-size:0;">
          <span style="color:#10B981;display:inline-flex;">${ICONS.rest}</span>
          <div style="min-inline-size:0;">
            <div style="font-size:0.86rem;font-weight:800;">Dia de descanso</div>
            <div style="font-size:0.72rem;color:var(--ink-secondary);">
              ${restActive ? 'Ativo hoje' : 'Bateu kcal = dia Verde'}
            </div>
          </div>
        </div>
        <button
          type="button"
          id="btn-modal-toggle-rest"
          class="btn ${restActive ? 'btn--primary' : 'btn--glass'} btn--sm"
        >
          ${restActive ? 'Desfazer' : 'Ativar'}
        </button>
      </div>

      <form id="form-workout" class="form-stack">
        <div class="workout-grid">${tilesHtml}</div>

        <div class="form-grid-2">
          <div class="field">
            <label class="field__label" for="workout-duration-input">Duração (min)</label>
            <input id="workout-duration-input" class="input tabular-nums" type="number" inputmode="numeric" required min="5" max="360" value="45" />
            <div class="chip-row">
              <button type="button" class="chip-btn" data-dur="30">30</button>
              <button type="button" class="chip-btn" data-dur="45">45</button>
              <button type="button" class="chip-btn" data-dur="60">60</button>
            </div>
          </div>

          <div class="field">
            <span class="field__label">Intensidade</span>
            <div class="chip-row">
              ${Object.entries(INTENSITY_LABELS)
                .map(
                  ([k, label]) =>
                    `<button type="button" class="chip-btn ${modalState.workoutIntensity === k ? 'is-active' : ''}" data-intensity="${k}">${label}</button>`
                )
                .join('')}
            </div>
          </div>
        </div>

        <div class="preview-strip">
          <div>
            <div style="font-size:0.72rem;color:var(--ink-secondary);font-weight:700;">Gasto estimado</div>
            <div id="workout-preview-kcal" class="tabular-nums" style="font-size:1.1rem;font-weight:800;">0 kcal</div>
          </div>
          <div class="field" style="width:116px;">
            <label class="field__label" for="workout-kcal-input">Ajustar</label>
            <input id="workout-kcal-input" class="input tabular-nums" type="number" inputmode="numeric" min="0" max="3000" required />
          </div>
        </div>

        <div class="sheet-actions">
          <button type="button" class="btn btn--glass" data-close-dialog="dialog-workout">Fechar</button>
          <button type="submit" class="btn btn--primary">Salvar treino</button>
        </div>
      </form>
    </div>
  `;

  openDialog(dom.workoutDialog);
  updateWorkoutEstimate();
}

function updateSettingsPreview() {
  const preview = document.getElementById('settings-metabolic-preview');
  const form = document.getElementById('form-settings');
  if (!preview || !form) return;

  const selectedFactor = form.querySelector('input[name="activityFactor"]:checked')?.value;
  const draftProfile = {
    sex: form.sex.value,
    age: Number(form.age.value),
    weightKg: Number(form.weightKg.value),
    heightCm: Number(form.heightCm.value),
    activityFactor: Number(selectedFactor) || 1.25,
    recompAdjustmentKcal: Number(form.recompAdjustmentKcal.value),
    manualGoalKcal: Number(form.manualGoalKcal.value) || 0,
    includeWorkoutKcal: form.includeWorkoutKcal.checked,
    toleranceMode: form.toleranceMode.value,
    toleranceValue: Number(form.toleranceValue.value) || 0
  };

  const bmr = calculateBmr(draftProfile);
  const targets = calculateDailyTargets(draftProfile);
  preview.innerHTML = `
    <div style="width:100%;">
      <div class="tabular-nums" style="display:flex;justify-content:space-between;font-size:0.88rem;font-weight:800;">
        <span>Meta diária: ${targets.baseGoal} kcal</span>
        <span style="color:var(--ink-secondary);">TMB ${bmr}</span>
      </div>
      <div class="tabular-nums" style="font-size:0.74rem;color:var(--ink-secondary);margin-top:2px;">
        Gasto base ${targets.baseMaintenance} kcal · Faixa ${targets.minAccepted}–${targets.maxAccepted} kcal
      </div>
    </div>
  `;
}

function openSettingsModal() {
  const slot = getLockedSlotOrPrompt();
  if (!slot) return;

  const { data } = store.getState();
  const p = data.profiles[slot];
  const currentFactor = Number(p.activityFactor) || 1.25;

  const activityCardsHtml = ACTIVITY_FACTORS.map((f) => {
    const checked = Math.abs(currentFactor - f.value) < 0.01 ? 'checked' : '';
    return `
      <label class="activity-opt">
        <input type="radio" name="activityFactor" value="${f.value}" ${checked} />
        <div>
          <div class="activity-opt__head">
            <span>${escapeHtml(f.label)}</span>
            <span class="activity-opt__badge tabular-nums">${escapeHtml(f.tag)}</span>
          </div>
          <div class="activity-opt__desc">${escapeHtml(f.desc)}</div>
        </div>
      </label>
    `;
  }).join('');

  const body = document.getElementById('dialog-settings-body');
  body.innerHTML = `
    <form id="form-settings" class="form-stack">
      <div class="sheet-section-label">Seus dados (${escapeHtml(p.name)})</div>

      <div class="field">
        <label class="field__label" for="set-name">Nome</label>
        <input id="set-name" name="name" class="input" type="text" required maxlength="40" value="${escapeHtml(p.name)}" />
      </div>

      <div class="form-grid-2">
        <div class="field">
          <label class="field__label" for="set-sex">Sexo (TMB)</label>
          <select id="set-sex" name="sex" class="select">
            <option value="male" ${p.sex === 'male' ? 'selected' : ''}>Masculino</option>
            <option value="female" ${p.sex === 'female' ? 'selected' : ''}>Feminino</option>
          </select>
        </div>
        <div class="field">
          <label class="field__label" for="set-age">Idade</label>
          <input id="set-age" name="age" class="input tabular-nums" type="number" inputmode="numeric" min="14" max="100" required value="${p.age}" />
        </div>
      </div>

      <div class="form-grid-2">
        <div class="field">
          <label class="field__label" for="set-weight">Peso (kg)</label>
          <input id="set-weight" name="weightKg" class="input tabular-nums" type="number" inputmode="decimal" step="0.1" min="35" max="250" required value="${p.weightKg}" />
        </div>
        <div class="field">
          <label class="field__label" for="set-height">Altura (cm)</label>
          <input id="set-height" name="heightCm" class="input tabular-nums" type="number" inputmode="numeric" min="120" max="230" required value="${p.heightCm}" />
        </div>
      </div>

      <div class="sheet-section-label">Fator de atividade base</div>
      <div class="activity-guide">
        <p class="activity-guide__intro">
          <strong>O que é isso?</strong> É o quanto você se movimenta na sua rotina <strong>fora da academia</strong> (trabalho, casa, caminhadas). Seus treinos são somados à parte quando você registra no app.
        </p>
        <div class="activity-options" role="radiogroup" aria-label="Fator de atividade base">
          ${activityCardsHtml}
        </div>
        <p class="activity-guide__intro" style="font-size:0.72rem;">
          <strong>Obs.:</strong> se você treina musculação mas trabalha sentado, <strong>não</strong> marque "Ativo" — escolha <strong>Sedentário (1.20)</strong> ou <strong>Leve (1.25)</strong>. Na dúvida, deixe em <strong>Leve</strong>.
        </p>
      </div>

      <div class="sheet-section-label">Meta e tolerância</div>

      <div class="form-grid-2">
        <div class="field">
          <label class="field__label" for="set-recomp">Ajuste (kcal)</label>
          <input id="set-recomp" name="recompAdjustmentKcal" class="input tabular-nums" type="number" inputmode="numeric" min="-800" max="500" step="25" value="${p.recompAdjustmentKcal}" />
          <span class="field__hint">Ex.: -250 para secar mantendo músculo</span>
        </div>
        <div class="field">
          <label class="field__label" for="set-free">Livres / semana</label>
          <input id="set-free" name="freeMealsPerWeek" class="input tabular-nums" type="number" inputmode="numeric" min="0" max="7" value="${p.freeMealsPerWeek}" />
        </div>
      </div>

      <div class="form-grid-2">
        <div class="field">
          <label class="field__label" for="set-tol-mode">Tipo de margem</label>
          <select id="set-tol-mode" name="toleranceMode" class="select">
            <option value="kcal" ${p.toleranceMode === 'kcal' ? 'selected' : ''}>Fixa (± kcal)</option>
            <option value="percent" ${p.toleranceMode === 'percent' ? 'selected' : ''}>Percentual (± %)</option>
          </select>
        </div>
        <div class="field">
          <label class="field__label" for="set-tol-val">Margem</label>
          <input id="set-tol-val" name="toleranceValue" class="input tabular-nums" type="number" inputmode="numeric" min="0" max="1000" value="${p.toleranceValue}" />
        </div>
      </div>

      <div class="field">
        <label class="field__label" for="set-manual">Meta fixa manual (0 = automático)</label>
        <input id="set-manual" name="manualGoalKcal" class="input tabular-nums" type="number" inputmode="numeric" min="0" max="6000" step="10" value="${p.manualGoalKcal || 0}" />
      </div>

      <div>
        <label class="checkbox-row">
          <input type="checkbox" name="includeWorkoutKcal" ${p.includeWorkoutKcal !== false ? 'checked' : ''} />
          <span>Somar kcal do treino na meta do dia</span>
        </label>
        <label class="checkbox-row">
          <input type="checkbox" name="allowYellowInStreak" ${p.allowYellowInStreak !== false ? 'checked' : ''} />
          <span>Dia amarelo mantém constância ativa</span>
        </label>
      </div>

      <div id="settings-metabolic-preview" class="preview-strip"></div>

      <div class="sheet-actions">
        <button type="button" class="btn btn--glass" data-close-dialog="dialog-settings">Cancelar</button>
        <button type="submit" class="btn btn--primary">Salvar</button>
      </div>
    </form>
  `;

  openDialog(dom.settingsDialog);
  updateSettingsPreview();
}

function openCloudModal() {
  const { data, ui } = store.getState();
  const syncStatus = cloudSync.getStatus();
  const myName = ui.lockedUser ? data.profiles[ui.lockedUser].name : '';

  const body = document.getElementById('dialog-cloud-body');
  body.innerHTML = `
    <div class="form-stack">
      <div class="preview-strip" style="flex-direction:column;align-items:flex-start;gap:3px;">
        <div style="font-size:0.9rem;font-weight:800;">
          ${syncStatus.connected ? '🟢 Conectado' : '🟡 Local'} · ${escapeHtml(syncStatus.region)}
        </div>
        <div style="font-size:0.75rem;color:var(--ink-secondary);">
          ${escapeHtml(myName)}${syncStatus.uid ? ` · ${escapeHtml(syncStatus.uid.slice(0, 8))}` : ''}
        </div>
      </div>

      ${
        syncStatus.connected
          ? `<button type="button" class="btn btn--primary" id="btn-sync-push" style="width:100%;" ${data.isDemoMode ? 'disabled' : ''}>Sincronizar agora</button>`
          : `
        <form id="form-reconnect-cloud" class="form-stack">
          <div class="field">
            <label class="field__label" for="reconnect-key-input">Chave secreta para reconectar</label>
            <input
              id="reconnect-key-input"
              class="input tabular-nums"
              type="text"
              required
              autocomplete="off"
              autocapitalize="characters"
              spellcheck="false"
              maxlength="32"
              placeholder="XXXX-XXXX-XXXX-XXXX"
              style="text-align:center;letter-spacing:0.1em;font-weight:800;text-transform:uppercase;"
            />
          </div>
          <button type="submit" class="btn btn--primary" style="width:100%;">Reconectar nuvem</button>
        </form>
      `
      }

      <div class="sheet-section-label">Backup e exemplo</div>
      <div class="form-grid-2">
        <button type="button" class="btn btn--glass" id="btn-export-json">Exportar JSON</button>
        <label class="btn btn--glass" style="cursor:pointer;">
          Importar JSON
          <input id="input-import-json" type="file" accept=".json,application/json" hidden />
        </label>
      </div>

      ${
        data.isDemoMode
          ? `<button type="button" class="btn btn--primary" data-action="reset-data" style="width:100%;">Sair do exemplo</button>`
          : `<button type="button" class="btn btn--glass" data-action="load-demo" style="width:100%;">Ver exemplo (18 semanas)</button>`
      }
    </div>
  `;

  openDialog(dom.cloudDialog);
}

function openDayInspectModal(slot, dateKey) {
  const { data, ui } = store.getState();
  const isMine = ui.lockedUser === slot;
  const todayKey = getLocalDateKey();
  const history = computeHistoryAndStreaks(data, todayKey);
  const ev = history[slot].evalMap[dateKey];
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
      ? 'Verde · 1.0 pt'
      : ev?.status === 'yellow'
        ? 'Amarelo · 0.5 pt'
        : ev?.status === 'red'
          ? 'Vermelho · 0.0 pt'
          : 'Sem registro';

  const body = document.getElementById('dialog-day-body');
  body.innerHTML = `
    <div class="form-stack">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
        <div>
          <div style="font-size:0.78rem;color:var(--ink-secondary);font-weight:700;">${escapeHtml(profile.name)}</div>
          <div style="font-size:1.05rem;font-weight:800;">${escapeHtml(formatDatePtBr(dateKey, 'long'))}</div>
        </div>
        <span class="pill ${ev?.status === 'green' ? 'pill--green' : ev?.status === 'yellow' ? 'pill--yellow' : ev?.status === 'red' ? 'pill--red' : 'pill--neutral'}">${statusText}</span>
      </div>

      ${ev?.shieldProtected ? `<span class="pill pill--neutral" style="align-self:flex-start;">Protegido por escudo</span>` : ''}

      ${
        ev
          ? `
        <div class="form-grid-2 tabular-nums">
          <div class="preview-strip" style="flex-direction:column;align-items:flex-start;gap:2px;">
            <span style="font-size:0.7rem;color:var(--ink-muted);font-weight:700;">CALORIAS</span>
            <span style="font-size:0.96rem;font-weight:800;">${ev.consumedKcal} / ${ev.targetKcal}</span>
          </div>
          <div class="preview-strip" style="flex-direction:column;align-items:flex-start;gap:2px;">
            <span style="font-size:0.7rem;color:var(--ink-muted);font-weight:700;">ATIVIDADE</span>
            <span style="font-size:0.96rem;font-weight:800;">${dayRecord.workouts.length > 0 ? `+${ev.workoutKcal} kcal` : dayRecord.isRestDay ? 'Descanso' : '—'}</span>
          </div>
        </div>
      `
          : ''
      }

      <div class="sheet-actions">
        <button type="button" class="btn btn--glass" data-close-dialog="dialog-day">Fechar</button>
        <button type="button" class="btn btn--primary" id="btn-go-inspect-day">
          ${isMine ? 'Editar dia' : 'Abrir dia'}
        </button>
      </div>
    </div>
  `;

  openDialog(dom.dayDialog);
}

function openFlameTiersModal(currentDays) {
  const { ui } = store.getState();
  const body = document.getElementById('dialog-flame-tiers-body');
  body.innerHTML = renderFlameTiersList(Number(currentDays) || 0, ui.colorMode);
  openDialog(dom.flameTiersDialog);
}

/* ==========================================================================
   Events
   ========================================================================== */

document.addEventListener('click', (event) => {
  const pickIdentityEl = event.target.closest('[data-pick-identity]');
  if (pickIdentityEl) {
    modalState.pendingIdentity = pickIdentityEl.dataset.pickIdentity;
    openIdentityModal();
    return;
  }

  if (event.target.closest('#dock-fab')) {
    if (!getLockedSlotOrPrompt()) return;
    setFabMenuOpen(!modalState.fabMenuOpen);
    return;
  }

  if (event.target === dom.fabBackdrop) {
    setFabMenuOpen(false);
    return;
  }

  if (event.target.closest('#btn-modal-toggle-rest')) {
    const slot = getLockedSlotOrPrompt();
    if (!slot) return;
    const { data, ui } = store.getState();
    const dateKey = ui.selectedDateKey;
    const wasActive = Boolean(data.days[slot]?.[dateKey]?.isRestDay);
    store.toggleRestDay(slot, dateKey);
    showToast(!wasActive ? 'Dia de descanso ativado!' : 'Descanso desmarcado.');
    openWorkoutModal();
    return;
  }

  const closeId = event.target.closest('[data-close-dialog]')?.dataset.closeDialog;
  if (closeId && closeId !== 'dialog-identity') {
    closeTopLayer(document.getElementById(closeId));
    return;
  }

  const actionEl = event.target.closest('[data-action]');
  if (actionEl) {
    const { action, tab, slot, id, date, days, filter } = actionEl.dataset;

    if (action === 'switch-tab') {
      setFabMenuOpen(false);
      store.setTab(tab);
      return;
    }
    if (action === 'hm-filter') {
      store.setHeatmapFilter(filter);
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
    if (action === 'edit-meal') {
      openEditMealModal(slot, id);
      return;
    }
    if (action === 'delete-meal') {
      if (store.removeMeal(slot, store.getState().ui.selectedDateKey, id)) {
        showToast('Refeição removida.');
      }
      return;
    }
    if (action === 'delete-workout') {
      if (store.removeWorkout(slot, store.getState().ui.selectedDateKey, id)) {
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
      closeTopLayer(dom.cloudDialog);
      showToast('Exemplo carregado (local).');
      return;
    }
    if (action === 'reset-data') {
      const wasDemo = store.getState().data.isDemoMode;
      store.resetAllData();
      closeTopLayer(dom.cloudDialog);
      showToast(wasDemo ? 'De volta aos dados reais.' : 'Registros limpos.');
      return;
    }
    if (action === 'dismiss-demo-banner') {
      store.dismissDemoBanner();
      return;
    }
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
    closeTopLayer(dom.dayDialog);
  }
});

// Escape key handling (blocks closing mandatory identity dialog)
document.addEventListener(
  'keydown',
  (event) => {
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
  },
  true
);

// Non-dismissible startup lock dialog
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

// Route dismissible sheet Esc & backdrop clicks through closeTopLayer()
DISMISSIBLE_DIALOGS.forEach((dlg) => {
  dlg.addEventListener('cancel', (event) => {
    event.preventDefault();
    closeTopLayer(dlg);
  });
  dlg.addEventListener('click', (event) => {
    if (event.target === dlg) {
      closeTopLayer(dlg);
    }
  });
});

// Top bar controls
dom.btnDatePrev.addEventListener('click', () => {
  const { ui } = store.getState();
  store.setSelectedDate(addDays(ui.selectedDateKey, -1));
});

dom.btnDateNext.addEventListener('click', () => {
  const { ui } = store.getState();
  const todayKey = getLocalDateKey();
  const next = addDays(ui.selectedDateKey, 1);
  if (next <= todayKey) store.setSelectedDate(next);
});

dom.btnDateLabel.addEventListener('click', () => {
  const todayKey = getLocalDateKey();
  if (store.getState().ui.selectedDateKey !== todayKey) {
    store.setSelectedDate(todayKey);
    showToast('De volta para hoje.');
  }
});

dom.btnColorMode.addEventListener('click', () => store.toggleColorMode());

dom.btnCloudSync.addEventListener('click', () => {
  setFabMenuOpen(false);
  openCloudModal();
});

// Cross-tab & OS color-scheme sync (never erases a stored manual override)
window.addEventListener('storage', (event) => {
  if (event.key === 'color-scheme') {
    store.syncColorSchemeFromEnv();
  }
});

window.matchMedia?.('(prefers-color-scheme: dark)')?.addEventListener('change', () => {
  store.syncColorSchemeFromEnv();
});

// Forms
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
        closeTopLayer(dom.cloudDialog);
        showToast('Backup importado!');
      } catch (err) {
        showToast(err.message);
      }
    });
  }
});

document.addEventListener('submit', async (event) => {
  if (event.target.id === 'form-unlock-identity') {
    event.preventDefault();
    if (modalState.unlockBusy) return;
    const slot = modalState.pendingIdentity;
    const rawKey = document.getElementById('identity-key-input')?.value || '';
    modalState.pendingKey = rawKey;
    modalState.unlockBusy = true;
    openIdentityModal('');
    try {
      await cloudSync.unlockWithCoupleKey(slot, rawKey);
      modalState.unlockBusy = false;
      modalState.pendingKey = '';
      store.lockUserOnce(slot);
      closeTopLayer(dom.identityDialog);
      showToast(`Olá, ${store.getState().data.profiles[slot].name}!`);
    } catch (err) {
      modalState.unlockBusy = false;
      openIdentityModal(err.message || 'Chave inválida.');
    }
    return;
  }

  if (event.target.id === 'form-reconnect-cloud') {
    event.preventDefault();
    const slot = store.getState().ui.lockedUser;
    if (!slot) return;
    const rawKey = document.getElementById('reconnect-key-input')?.value || '';
    try {
      await cloudSync.unlockWithCoupleKey(slot, rawKey);
      openCloudModal();
      showToast('Reconectado!');
    } catch (err) {
      showToast(err.message || 'Chave inválida.');
    }
    return;
  }

  if (event.target.id === 'form-workout') {
    event.preventDefault();
    const slot = getLockedSlotOrPrompt();
    if (!slot) return;
    const durationMin = Number(document.getElementById('workout-duration-input').value);
    const kcal = Number(document.getElementById('workout-kcal-input').value);
    const spec = WORKOUT_TYPES[modalState.workoutType] || WORKOUT_TYPES.strength;
    store.addWorkout(slot, store.getState().ui.selectedDateKey, {
      type: modalState.workoutType,
      label: spec.label,
      durationMin,
      intensity: modalState.workoutIntensity,
      kcal,
      time: formatTimeNow()
    });
    closeTopLayer(dom.workoutDialog);
    showToast(`${spec.label} salvo (+${kcal} kcal).`);
    return;
  }

  if (event.target.id === 'form-settings') {
    event.preventDefault();
    const slot = getLockedSlotOrPrompt();
    if (!slot) return;
    const form = event.target;
    const factorVal = Number(form.querySelector('input[name="activityFactor"]:checked')?.value) || 1.25;
    store.updateProfile(slot, {
      name: form.name.value.trim() || (slot === 'male' ? 'Gabriel' : 'Fernanda'),
      sex: form.sex.value,
      age: Number(form.age.value),
      weightKg: Number(form.weightKg.value),
      heightCm: Number(form.heightCm.value),
      activityFactor: factorVal,
      recompAdjustmentKcal: Number(form.recompAdjustmentKcal.value),
      manualGoalKcal: Number(form.manualGoalKcal.value) || 0,
      freeMealsPerWeek: Number(form.freeMealsPerWeek.value),
      toleranceMode: form.toleranceMode.value,
      toleranceValue: Number(form.toleranceValue.value),
      includeWorkoutKcal: form.includeWorkoutKcal.checked,
      allowYellowInStreak: form.allowYellowInStreak.checked
    });
    closeTopLayer(dom.settingsDialog);
    showToast('Ajustes salvos!');
  }
});

// Cloud modal button handlers
dom.cloudDialog.addEventListener('click', async (event) => {
  const id = event.target.id;
  try {
    if (id === 'btn-sync-push') {
      await cloudSync.pushOwnSlotNow();
      showToast('Sincronizado com sucesso!');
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
    showToast(err.message || 'Erro ao sincronizar.');
  }
});

// Boot
store.subscribe(() => renderMain());
cloudSync.subscribeStatus(() => renderMain());

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

renderMain();
cloudSync.autoReconnectIfUnlocked();

if (!store.getState().ui.lockedUser) {
  openIdentityModal();
}
