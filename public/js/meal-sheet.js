/**
 * Mobile-first Meal Logging, Template Management, Ingredient Builder,
 * Meal Editing, and Barcode Scanner controller for `#dialog-meal`.
 *
 * Follows modern web platform patterns:
 *  - Accessible tabs (`focusgroup="tablist nomemory"`, `aria-selected`, non-color underline,
 *    no `aria-controls`, arrow-key fallback when native `focusgroup` is absent).
 *  - Native `<input type="checkbox" switch>` with conditional `input-switch-polyfill` + CSS fallback.
 *  - Post-interaction validation (`:user-invalid`, `aria-invalid`, dynamic `aria-describedby`).
 */

import { escapeHtml, formatTimeNow, uid } from './utils.js';
import { computeWeeklyFreeMeals } from './engine.js';
import {
  BUILTIN_FOODS,
  MEAL_CATEGORIES,
  buildIngredientFromFood,
  computeIngredientKcal,
  computeIngredientsTotalKcal,
  formatIngredientUnit,
  formatQty,
  getCategorySortOrder,
  getCurrentMealCategory,
  getMealCategoryLabel,
  normalizeMealCategory,
  normalizeSearch,
  searchFoodsCatalog,
  sortTemplatesSmart
} from './foods-catalog.js';
import {
  cleanBarcodeDigits,
  createCameraScanner,
  decodeBarcodeFromFile,
  lookupOpenFoodFacts
} from './barcode-scanner.js';
import { ICONS } from './components.js';

const PORTION_MULTIPLIERS = [0.5, 0.75, 1, 1.25, 1.5, 2];
const HAS_NATIVE_SWITCH =
  typeof HTMLInputElement !== 'undefined' && 'switch' in HTMLInputElement.prototype;
const HAS_NATIVE_FOCUSGROUP =
  typeof HTMLElement !== 'undefined' && Object.hasOwn(HTMLElement.prototype, 'focusGroup');

function cloneIngredients(list) {
  if (!Array.isArray(list)) return [];
  return list.map((item) => ({ ...item }));
}

function getStepForIngredient(item) {
  if (item.unit === 'unit') {
    return (Number(item.qty) || 0) <= 1 ? 0.5 : 1;
  }
  const q = Number(item.qty) || 0;
  if (q >= 100) return 25;
  if (q >= 30) return 10;
  return 5;
}

function renderSwitchRow({ id, label, checked = false, hint = '' }) {
  const fallbackAttr = HAS_NATIVE_SWITCH ? '' : 'data-switch-fallback="true" role="switch"';
  return `
    <label class="switch-row" for="${id}">
      <span class="switch-row__text">
        <span class="switch-row__label">${escapeHtml(label)}</span>
        ${hint ? `<span class="switch-row__hint">${escapeHtml(hint)}</span>` : ''}
      </span>
      <input
        id="${id}"
        class="switch-input"
        type="checkbox"
        switch
        ${fallbackAttr}
        ${checked ? 'checked' : ''}
      />
    </label>
  `;
}

function renderCategoryChips(selectedCat, attrName = 'data-cat-pick') {
  const nowCat = getCurrentMealCategory();
  const ordered = getCategorySortOrder(nowCat);
  return `
    <div class="chip-scroller" role="group" aria-label="Categoria da refeição">
      ${ordered
        .map((catId) => {
          const cat = MEAL_CATEGORIES.find((c) => c.id === catId);
          if (!cat) return '';
          const isNow = catId === nowCat;
          const active = selectedCat === catId;
          return `
            <button
              type="button"
              class="chip-btn chip-btn--nowrap ${active ? 'is-active' : ''}"
              ${attrName}="${catId}"
              aria-pressed="${active ? 'true' : 'false'}"
            >
              ${isNow ? '<span class="now-dot" aria-hidden="true"></span>' : ''}${escapeHtml(cat.label)}
            </button>
          `;
        })
        .join('')}
    </div>
  `;
}

export function createMealSheetController({
  dialogEl,
  titleEl,
  backBtnEl,
  bodyEl,
  store,
  openDialog,
  closeDialog,
  showToast,
  syncAriaWithin
}) {
  let cameraScanner = null;
  let lookupAbort = null;
  let torchSupported = false;
  let torchActive = false;

  const state = {
    // 'tabs' | 'template-use' | 'template-edit' | 'meal-edit' | 'scanner' | 'custom-food'
    view: 'tabs',
    returnView: 'tabs',
    activeTab: 'templates', // 'templates' | 'quick' | 'builder'
    slot: null,

    // Templates tab
    tplFilter: 'all',
    tplSearch: '',
    manageMode: false,

    // Quick tab draft
    quickName: '',
    quickKcal: '',
    quickCategory: getCurrentMealCategory(),
    quickSaveAsTemplate: false,

    // Builder / Template / Meal edit shared draft
    draftId: '', // template id or meal id
    draftTemplateId: '', // linked template id when editing logged meal
    draftMode: 'ingredients', // 'simple' | 'ingredients'
    draftName: '',
    draftKcal: '',
    draftBaseKcal: 0,
    draftMultiplier: 1,
    draftCategory: getCurrentMealCategory(),
    draftTime: '',
    draftIngredients: [],
    draftSaveAsTemplate: false,
    draftUpdateTemplate: false,
    foodSearch: '',

    // Barcode scanner sub-view
    scanContext: 'direct', // 'direct' | 'builder' | 'template-edit' | 'template-use' | 'meal-edit'
    scanStatus: '',
    scanError: '',
    scanLoading: false,
    scanCode: '',
    scanResult: null, // normalized food object or { notFound: true } or { missingKcal: true, ... }
    scanQty: 1,
    scanUnit: 'unit',
    scanSaveAsTemplate: false,
    scanCategory: getCurrentMealCategory(),

    // Custom food creator sub-view
    cfReturnView: 'tabs',
    cfReturnContext: 'builder',
    cfBarcode: '',
    cfName: '',
    cfInputMode: 'per100', // 'per100' | 'perServing'
    cfKcal: '',
    cfUnitMode: 'g',
    cfUnitLabel: '',
    cfUnitGrams: ''
  };

  function stopCamera() {
    if (cameraScanner) {
      cameraScanner.stop();
      cameraScanner = null;
    }
    if (lookupAbort) {
      lookupAbort.abort();
      lookupAbort = null;
    }
    torchSupported = false;
    torchActive = false;
  }

  function getSlotData() {
    const { data, ui } = store.getState();
    const slot = state.slot || ui.lockedUser;
    const profile = slot ? data.profiles[slot] : null;
    const dayRecord = (slot && data.days[slot]?.[ui.selectedDateKey]) || {
      meals: [],
      workouts: [],
      isRestDay: false,
      usedFreeMeal: false
    };
    const templates = (slot && data.mealTemplates?.[slot]) || [];
    const customFoods = (slot && data.customFoods?.[slot]) || [];
    return { data, ui, slot, profile, dayRecord, templates, customFoods };
  }

  function syncHeader() {
    let title = 'Refeição';
    let showBack = false;

    if (state.view === 'template-use') {
      title = 'Ajustar modelo';
      showBack = true;
    } else if (state.view === 'template-edit') {
      title = state.draftId ? 'Editar modelo' : 'Novo modelo';
      showBack = true;
    } else if (state.view === 'meal-edit') {
      title = 'Editar refeição';
      showBack = false;
    } else if (state.view === 'scanner') {
      title = 'Código de barras';
      showBack = true;
    } else if (state.view === 'custom-food') {
      title = state.cfBarcode ? 'Cadastrar produto' : 'Novo alimento';
      showBack = true;
    }

    titleEl.textContent = title;
    if (backBtnEl) {
      backBtnEl.hidden = !showBack;
    }
  }

  function renderFreeMealStrip(profile, data, slot, dateKey, dayRecord) {
    const freeInfo = computeWeeklyFreeMeals(data.days, slot, dateKey, profile.freeMealsPerWeek);
    const freeActive = Boolean(dayRecord.usedFreeMeal);
    const noFreeLeft = !freeActive && freeInfo.remainingCount <= 0;
    return `
      <div class="free-strip ${freeActive ? 'is-active' : ''}">
        <div class="free-strip__info">
          <span class="free-strip__icon" aria-hidden="true">${ICONS.freeMeal}</span>
          <span class="free-strip__label">Refeição livre</span>
          <span class="free-strip__meta tabular-nums">
            ${freeActive ? 'Ativa hoje' : `${freeInfo.remainingCount}/${freeInfo.quota}`}
          </span>
        </div>
        <button
          type="button"
          id="btn-modal-toggle-free"
          class="btn ${freeActive ? 'btn--primary' : 'btn--glass'} btn--xs"
          ${noFreeLeft ? 'disabled' : ''}
        >
          ${freeActive ? 'Desfazer' : noFreeLeft ? 'Esgotada' : 'Usar'}
        </button>
      </div>
    `;
  }

  function renderTemplatesListMarkup(templates) {
    const now = new Date();
    const nowCat = getCurrentMealCategory(now);
    const sorted = sortTemplatesSmart(templates, now);
    const q = normalizeSearch(state.tplSearch);

    const filtered = sorted.filter((tpl) => {
      if (state.tplFilter !== 'all' && normalizeMealCategory(tpl.category) !== state.tplFilter) {
        return false;
      }
      if (q) {
        const hay = normalizeSearch(
          `${tpl.name} ${getMealCategoryLabel(tpl.category)} ${(tpl.ingredients || []).map((i) => i.name).join(' ')}`
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (templates.length === 0) {
      return `
        <div class="tpl-empty">
          <div class="tpl-empty__title">Nenhum modelo salvo ainda</div>
          <div class="tpl-empty__actions">
            <button type="button" class="btn btn--primary btn--sm" data-ms-action="new-template-ing">
              Montar por ingredientes
            </button>
            <button type="button" class="btn btn--glass btn--sm" data-ms-action="new-template-simple">
              Modelo rápido
            </button>
          </div>
        </div>
      `;
    }

    if (filtered.length === 0) {
      return `<div class="log-empty">Nenhum modelo encontrado.</div>`;
    }

    return `
      <div class="tpl-list">
        ${filtered
          .map((tpl) => {
            const catId = normalizeMealCategory(tpl.category);
            const isNow = catId === nowCat && state.tplFilter === 'all' && !q;
            const ingCount = Array.isArray(tpl.ingredients) ? tpl.ingredients.length : 0;
            const metaParts = [getMealCategoryLabel(catId)];
            if (ingCount > 0) metaParts.push(`${ingCount} ${ingCount === 1 ? 'item' : 'itens'}`);
            const kcalStr = `${Number(tpl.kcal).toLocaleString('pt-BR')} kcal`;

            if (state.manageMode) {
              return `
                <div class="tpl-row">
                  <button
                    type="button"
                    class="tpl-row__main"
                    data-ms-action="edit-template"
                    data-id="${escapeHtml(tpl.id)}"
                  >
                    <span class="tpl-row__title">${escapeHtml(tpl.name)}</span>
                    <span class="tpl-row__meta tabular-nums">${escapeHtml(metaParts.join(' · '))} · ${kcalStr}</span>
                  </button>
                  <div class="tpl-row__actions">
                    <button
                      type="button"
                      class="icon-btn icon-btn--plain"
                      data-ms-action="edit-template"
                      data-id="${escapeHtml(tpl.id)}"
                      aria-label="Editar ${escapeHtml(tpl.name)}"
                    >${ICONS.edit}</button>
                    <button
                      type="button"
                      class="icon-btn icon-btn--plain icon-btn--danger"
                      data-ms-action="delete-template"
                      data-id="${escapeHtml(tpl.id)}"
                      aria-label="Excluir ${escapeHtml(tpl.name)}"
                    >${ICONS.trash}</button>
                  </div>
                </div>
              `;
            }

            return `
              <div class="tpl-row ${isNow ? 'tpl-row--now' : ''}">
                <button
                  type="button"
                  class="tpl-row__main"
                  data-ms-action="open-template-use"
                  data-id="${escapeHtml(tpl.id)}"
                  aria-label="Ajustar ${escapeHtml(tpl.name)} (${kcalStr})"
                >
                  <span class="tpl-row__title">
                    ${isNow ? '<span class="now-dot" aria-hidden="true"></span>' : ''}${escapeHtml(tpl.name)}
                  </span>
                  <span class="tpl-row__meta tabular-nums">${escapeHtml(metaParts.join(' · '))}</span>
                </button>
                <div class="tpl-row__actions">
                  <span class="tpl-row__kcal tabular-nums">${Number(tpl.kcal).toLocaleString('pt-BR')} <small>kcal</small></span>
                  <button
                    type="button"
                    class="tpl-quick-add"
                    data-ms-action="quick-log-template"
                    data-id="${escapeHtml(tpl.id)}"
                    aria-label="Lançar ${escapeHtml(tpl.name)} (${kcalStr}) em 1 toque"
                  >${ICONS.plusSm}</button>
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
    `;
  }

  function renderTemplatesTab(templates) {
    const nowCat = getCurrentMealCategory();
    const nowLabel = getMealCategoryLabel(nowCat);
    const orderedCats = getCategorySortOrder(nowCat).filter((c) => c !== 'other');
    const hasOther = templates.some((t) => normalizeMealCategory(t.category) === 'other');
    if (hasOther) orderedCats.push('other');

    const showSearch = templates.length >= 4 || state.tplSearch.length > 0;

    return `
      <div class="ms-stack">
        <div class="tpl-toolbar">
          <span class="now-pill">
            <span class="now-dot" aria-hidden="true"></span>Agora: ${escapeHtml(nowLabel)}
          </span>
          <div class="tpl-toolbar__btns">
            ${
              templates.length > 0
                ? `<button type="button" class="btn btn--glass btn--xs ${state.manageMode ? 'is-toggled' : ''}" data-ms-action="toggle-manage">${state.manageMode ? 'Concluir' : 'Gerenciar'}</button>`
                : ''
            }
            <button type="button" class="btn btn--glass btn--xs" data-ms-action="open-scanner" data-ctx="direct" aria-label="Escanear código de barras">
              ${ICONS.barcode}
            </button>
            <button type="button" class="btn btn--primary btn--xs" data-ms-action="new-template-ing">
              ${ICONS.plusSm} Novo
            </button>
          </div>
        </div>

        ${
          templates.length > 0
            ? `
          <div class="chip-scroller" role="group" aria-label="Filtrar modelos por refeição">
            <button type="button" class="chip-btn chip-btn--nowrap ${state.tplFilter === 'all' ? 'is-active' : ''}" data-tpl-filter="all">Todos</button>
            ${orderedCats
              .map((catId) => {
                const label = getMealCategoryLabel(catId);
                return `<button type="button" class="chip-btn chip-btn--nowrap ${state.tplFilter === catId ? 'is-active' : ''}" data-tpl-filter="${catId}">${catId === nowCat ? '<span class="now-dot" aria-hidden="true"></span>' : ''}${escapeHtml(label)}</button>`;
              })
              .join('')}
          </div>
        `
            : ''
        }

        ${
          showSearch
            ? `
          <div class="search-field">
            <input
              id="tpl-search-input"
              class="input input--compact"
              type="search"
              placeholder="Buscar modelo…"
              value="${escapeHtml(state.tplSearch)}"
              autocomplete="off"
              aria-label="Buscar modelo salvo"
            />
          </div>
        `
            : ''
        }

        <div id="tpl-list-container">${renderTemplatesListMarkup(templates)}</div>
      </div>
    `;
  }

  function renderQuickTab() {
    return `
      <form id="form-meal-quick" class="ms-stack">
        <div class="field">
          <label class="field__label" for="quick-name-input">Descrição</label>
          <input
            id="quick-name-input"
            class="input"
            type="text"
            required
            maxlength="80"
            value="${escapeHtml(state.quickName)}"
            placeholder="Ex: Café com pão e queijo"
            data-error="quick-name-err"
            autocomplete="off"
          />
          <div id="quick-name-err" class="error-msg">
            <span role="img" aria-label="Erro">⚠</span> Informe o nome da refeição.
          </div>
        </div>

        <div class="field">
          <div class="field__label-row">
            <label class="field__label" for="quick-kcal-input">Calorias (kcal)</label>
            <button type="button" class="link-chip" data-ms-action="open-scanner" data-ctx="direct">
              ${ICONS.barcode} Escanear código
            </button>
          </div>
          <span id="quick-kcal-hint" class="field__hint">Entre 1 e 6000 kcal</span>
          <input
            id="quick-kcal-input"
            class="input tabular-nums"
            type="number"
            inputmode="numeric"
            required
            min="1"
            max="6000"
            step="1"
            value="${escapeHtml(state.quickKcal)}"
            placeholder="420"
            aria-describedby="quick-kcal-hint"
            data-error="quick-kcal-err"
          />
          <div id="quick-kcal-err" class="error-msg">
            <span role="img" aria-label="Erro">⚠</span> Digite um valor de 1 a 6000 kcal.
          </div>
        </div>

        <div class="field">
          <span class="field__label">Categoria</span>
          ${renderCategoryChips(state.quickCategory, 'data-quick-cat')}
        </div>

        ${renderSwitchRow({
          id: 'quick-save-tpl',
          label: 'Salvar como modelo',
          checked: state.quickSaveAsTemplate
        })}

        <div class="sheet-actions">
          <button type="button" class="btn btn--glass" data-close-dialog="dialog-meal">Fechar</button>
          <button type="submit" class="btn btn--primary">Lançar</button>
        </div>
      </form>
    `;
  }

  function renderFoodSearchResultsMarkup(customFoods) {
    const q = state.foodSearch.trim();
    const showDefault = q.length === 0 && state.draftIngredients.length === 0;
    if (!q && !showDefault) return '';

    const limit = q ? 12 : 8;
    const matches = searchFoodsCatalog(q, customFoods, limit);
    if (matches.length === 0) {
      return `
        <div class="food-results">
          <div class="food-results__empty">
            <span>Não achou “${escapeHtml(q)}”?</span>
            <button type="button" class="btn btn--glass btn--xs" data-ms-action="open-custom-food">
              ${ICONS.plusSm} Criar alimento
            </button>
          </div>
        </div>
      `;
    }

    return `
      <div class="food-results" role="listbox" aria-label="Alimentos encontrados">
        ${showDefault ? '<div class="food-results__cap">Mais usados</div>' : ''}
        ${matches
          .map((food) => {
            const baseUnit = food.unitMode === 'ml' ? '100ml' : '100g';
            const previewItem = buildIngredientFromFood(food);
            const tag =
              food.source === 'barcode'
                ? '<span class="food-tag">EAN</span>'
                : food.source === 'custom'
                  ? '<span class="food-tag">Meu</span>'
                  : '';
            const measure = food.unitLabel && food.unitGrams > 0
              ? ` · 1 ${escapeHtml(food.unitLabel)} = ${formatQty(food.unitGrams)}${food.unitMode === 'ml' ? 'ml' : 'g'}`
              : '';
            return `
              <button
                type="button"
                class="food-pick"
                role="option"
                data-ms-action="add-food"
                data-food-id="${escapeHtml(food.id)}"
              >
                <span class="food-pick__info">
                  <span class="food-pick__name">${escapeHtml(food.name)} ${tag}</span>
                  <span class="food-pick__meta tabular-nums">${Math.round(food.kcalPer100)} kcal/${baseUnit}${measure}</span>
                </span>
                <span class="food-pick__add tabular-nums">
                  +${formatQty(previewItem.qty)}${previewItem.unit === 'unit' ? ` ${escapeHtml(previewItem.unitLabel)}` : previewItem.unitMode}
                </span>
              </button>
            `;
          })
          .join('')}
      </div>
    `;
  }

  function renderIngredientsListMarkup() {
    if (state.draftIngredients.length === 0) {
      return `<div class="ing-empty">Toque nos alimentos acima ou escaneie um código de barras.</div>`;
    }

    return `
      <div class="ing-list">
        ${state.draftIngredients
          .map((item, idx) => {
            const kcal = computeIngredientKcal(item);
            const hasUnit = Boolean(item.unitLabel && Number(item.unitGrams) > 0);
            const baseUnit = item.unitMode === 'ml' ? 'ml' : 'g';
            const unitText = formatIngredientUnit(item);
            return `
              <div class="ing-row" data-ing-idx="${idx}">
                <div class="ing-row__top">
                  <span class="ing-row__name">${escapeHtml(item.name)}</span>
                  <div class="ing-row__right">
                    <span class="ing-row__kcal tabular-nums" data-ing-kcal="${idx}">${kcal} kcal</span>
                    <button
                      type="button"
                      class="icon-btn icon-btn--plain ing-row__del"
                      data-ms-action="remove-ing"
                      data-idx="${idx}"
                      aria-label="Remover ${escapeHtml(item.name)}"
                    >✕</button>
                  </div>
                </div>
                <div class="ing-row__controls">
                  <div class="stepper">
                    <button type="button" class="stepper__btn" data-ms-action="step-ing" data-idx="${idx}" data-dir="-1" aria-label="Diminuir quantidade">−</button>
                    <input
                      type="number"
                      class="stepper__input tabular-nums"
                      inputmode="decimal"
                      step="any"
                      min="0.1"
                      max="5000"
                      value="${item.qty}"
                      data-ing-qty="${idx}"
                      aria-label="Quantidade de ${escapeHtml(item.name)}"
                    />
                    <button type="button" class="stepper__btn" data-ms-action="step-ing" data-idx="${idx}" data-dir="1" aria-label="Aumentar quantidade">+</button>
                  </div>
                  ${
                    hasUnit
                      ? `
                    <button
                      type="button"
                      class="unit-toggle"
                      data-ms-action="toggle-ing-unit"
                      data-idx="${idx}"
                      aria-label="Trocar unidade de ${escapeHtml(item.name)}"
                    >
                      <span class="${item.unit === 'unit' ? 'is-on' : ''}">${escapeHtml(item.unitLabel)}</span>
                      <span class="${item.unit !== 'unit' ? 'is-on' : ''}">${baseUnit}</span>
                    </button>
                  `
                      : `<span class="unit-static">${escapeHtml(unitText)}</span>`
                  }
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
    `;
  }

  function renderIngredientBuilderSection(customFoods, scanCtx) {
    const total = computeIngredientsTotalKcal(state.draftIngredients);
    const count = state.draftIngredients.length;
    return `
      <div class="builder-search-row">
        <input
          id="food-search-input"
          class="input input--compact"
          type="search"
          value="${escapeHtml(state.foodSearch)}"
          placeholder="Buscar arroz, ovo, frango…"
          autocomplete="off"
          aria-label="Buscar alimento"
        />
        <button
          type="button"
          class="icon-btn"
          data-ms-action="open-scanner"
          data-ctx="${scanCtx}"
          aria-label="Ler código de barras"
          title="Código de barras"
        >${ICONS.barcode}</button>
        <button
          type="button"
          class="icon-btn"
          data-ms-action="open-custom-food"
          data-ctx="${scanCtx}"
          aria-label="Criar alimento manual"
          title="Novo alimento"
        >${ICONS.plusSm}</button>
      </div>

      <div id="food-search-results">${renderFoodSearchResultsMarkup(customFoods)}</div>

      <div id="builder-ing-list">${renderIngredientsListMarkup()}</div>

      <div class="total-strip tabular-nums">
        <span class="total-strip__label" id="builder-total-count">Total · ${count} ${count === 1 ? 'item' : 'itens'}</span>
        <strong class="total-strip__val" id="builder-total-kcal">${total.toLocaleString('pt-BR')} kcal</strong>
      </div>
    `;
  }

  function renderBuilderTab(customFoods) {
    const total = computeIngredientsTotalKcal(state.draftIngredients);
    return `
      <form id="form-meal-builder" class="ms-stack">
        ${renderIngredientBuilderSection(customFoods, 'builder')}

        <div class="field">
          <label class="field__label" for="draft-name-input">Nome da refeição</label>
          <input
            id="draft-name-input"
            class="input"
            type="text"
            required
            maxlength="80"
            value="${escapeHtml(state.draftName)}"
            placeholder="Ex: Café proteico padrão"
            data-error="draft-name-err"
            autocomplete="off"
          />
          <div id="draft-name-err" class="error-msg">
            <span role="img" aria-label="Erro">⚠</span> Dê um nome para esta refeição.
          </div>
        </div>

        <div class="field">
          <span class="field__label">Categoria</span>
          ${renderCategoryChips(state.draftCategory, 'data-draft-cat')}
        </div>

        ${renderSwitchRow({
          id: 'draft-save-tpl',
          label: 'Salvar como modelo',
          checked: state.draftSaveAsTemplate
        })}

        <div class="sheet-actions">
          ${
            state.draftIngredients.length > 0
              ? `<button type="button" class="btn btn--glass" data-ms-action="clear-builder">Limpar</button>`
              : `<button type="button" class="btn btn--glass" data-close-dialog="dialog-meal">Fechar</button>`
          }
          <button type="submit" id="btn-builder-submit" class="btn btn--primary" ${total <= 0 ? 'disabled' : ''}>
            ${total > 0 ? `Lançar (${total.toLocaleString('pt-BR')} kcal)` : 'Lançar'}
          </button>
        </div>
      </form>
    `;
  }

  function renderTabsView() {
    const { data, ui, slot, profile, dayRecord, templates, customFoods } = getSlotData();
    const t = state.activeTab;

    return `
      <div class="ms-stack">
        ${renderFreeMealStrip(profile, data, slot, ui.selectedDateKey, dayRecord)}

        <div
          class="ms-tablist"
          focusgroup="tablist nomemory"
          role="tablist"
          aria-label="Modo de lançamento"
        >
          <button
            type="button"
            id="ms-tab-templates"
            class="ms-tab"
            role="tab"
            data-ms-tab="templates"
            aria-selected="${t === 'templates' ? 'true' : 'false'}"
            ${t === 'templates' ? 'focusgroupstart tabindex="0"' : 'tabindex="-1"'}
          >Modelos${templates.length > 0 ? ` (${templates.length})` : ''}</button>
          <button
            type="button"
            id="ms-tab-quick"
            class="ms-tab"
            role="tab"
            data-ms-tab="quick"
            aria-selected="${t === 'quick' ? 'true' : 'false'}"
            ${t === 'quick' ? 'focusgroupstart tabindex="0"' : 'tabindex="-1"'}
          >Rápido</button>
          <button
            type="button"
            id="ms-tab-builder"
            class="ms-tab"
            role="tab"
            data-ms-tab="builder"
            aria-selected="${t === 'builder' ? 'true' : 'false'}"
            ${t === 'builder' ? 'focusgroupstart tabindex="0"' : 'tabindex="-1"'}
          >Ingredientes${state.draftIngredients.length > 0 ? ` (${state.draftIngredients.length})` : ''}</button>
        </div>

        <div class="ms-panels">
          <div role="tabpanel" aria-labelledby="ms-tab-templates" ${t === 'templates' ? '' : 'hidden'}>
            ${t === 'templates' ? renderTemplatesTab(templates) : ''}
          </div>
          <div role="tabpanel" aria-labelledby="ms-tab-quick" ${t === 'quick' ? '' : 'hidden'}>
            ${t === 'quick' ? renderQuickTab() : ''}
          </div>
          <div role="tabpanel" aria-labelledby="ms-tab-builder" ${t === 'builder' ? '' : 'hidden'}>
            ${t === 'builder' ? renderBuilderTab(customFoods) : ''}
          </div>
        </div>
      </div>
    `;
  }

  function renderTemplateUseView() {
    const { customFoods } = getSlotData();
    const isIng = state.draftMode === 'ingredients';
    const total = isIng
      ? computeIngredientsTotalKcal(state.draftIngredients)
      : Math.max(0, Math.round(Number(state.draftKcal) || 0));

    return `
      <form id="form-template-use" class="ms-stack">
        <div class="field">
          <label class="field__label" for="draft-name-input">Refeição</label>
          <input
            id="draft-name-input"
            class="input"
            type="text"
            required
            maxlength="80"
            value="${escapeHtml(state.draftName)}"
            data-error="draft-name-err"
          />
          <div id="draft-name-err" class="error-msg">
            <span role="img" aria-label="Erro">⚠</span> Informe o nome da refeição.
          </div>
        </div>

        ${
          isIng
            ? renderIngredientBuilderSection(customFoods, 'template-use')
            : `
          <div class="field">
            <span class="field__label">Porção rápida</span>
            <div class="chip-scroller">
              ${PORTION_MULTIPLIERS.map(
                (m) => `
                <button
                  type="button"
                  class="chip-btn chip-btn--nowrap tabular-nums ${state.draftMultiplier === m ? 'is-active' : ''}"
                  data-ms-mult="${m}"
                >${String(m).replace('.', ',')}×</button>
              `
              ).join('')}
            </div>
          </div>

          <div class="field">
            <label class="field__label" for="draft-kcal-input">Calorias (kcal)</label>
            <input
              id="draft-kcal-input"
              class="input tabular-nums"
              type="number"
              inputmode="numeric"
              required
              min="1"
              max="6000"
              value="${escapeHtml(state.draftKcal)}"
              data-error="draft-kcal-err"
            />
            <div id="draft-kcal-err" class="error-msg">
              <span role="img" aria-label="Erro">⚠</span> Digite de 1 a 6000 kcal.
            </div>
          </div>
        `
        }

        ${renderSwitchRow({
          id: 'draft-update-tpl',
          label: 'Atualizar modelo salvo',
          checked: state.draftUpdateTemplate
        })}

        <div class="sheet-actions">
          <button type="button" class="btn btn--glass" data-ms-action="edit-template" data-id="${escapeHtml(state.draftId)}">
            Editar modelo
          </button>
          <button type="submit" id="btn-builder-submit" class="btn btn--primary" ${total <= 0 ? 'disabled' : ''}>
            ${total > 0 ? `Lançar (${total.toLocaleString('pt-BR')} kcal)` : 'Lançar'}
          </button>
        </div>
      </form>
    `;
  }

  function renderTemplateEditView() {
    const { customFoods } = getSlotData();
    const isIng = state.draftMode === 'ingredients';
    const isEditing = Boolean(state.draftId);
    const total = isIng
      ? computeIngredientsTotalKcal(state.draftIngredients)
      : Math.max(0, Math.round(Number(state.draftKcal) || 0));

    return `
      <form id="form-template-edit" class="ms-stack">
        <div class="seg seg--full" role="group" aria-label="Tipo de modelo">
          <button type="button" class="seg__btn ${isIng ? 'is-active' : ''}" data-draft-mode="ingredients">Por ingredientes</button>
          <button type="button" class="seg__btn ${!isIng ? 'is-active' : ''}" data-draft-mode="simple">Kcal fixa</button>
        </div>

        <div class="field">
          <label class="field__label" for="draft-name-input">Nome do modelo</label>
          <input
            id="draft-name-input"
            class="input"
            type="text"
            required
            maxlength="80"
            value="${escapeHtml(state.draftName)}"
            placeholder="Ex: Meu café padrão"
            data-error="draft-name-err"
          />
          <div id="draft-name-err" class="error-msg">
            <span role="img" aria-label="Erro">⚠</span> Informe um nome para o modelo.
          </div>
        </div>

        <div class="field">
          <span class="field__label">Categoria (ordena pelo horário)</span>
          ${renderCategoryChips(state.draftCategory, 'data-draft-cat')}
        </div>

        ${
          isIng
            ? renderIngredientBuilderSection(customFoods, 'template-edit')
            : `
          <div class="field">
            <label class="field__label" for="draft-kcal-input">Calorias padrão (kcal)</label>
            <input
              id="draft-kcal-input"
              class="input tabular-nums"
              type="number"
              inputmode="numeric"
              required
              min="1"
              max="6000"
              value="${escapeHtml(state.draftKcal)}"
              placeholder="450"
              data-error="draft-kcal-err"
            />
            <div id="draft-kcal-err" class="error-msg">
              <span role="img" aria-label="Erro">⚠</span> Digite de 1 a 6000 kcal.
            </div>
          </div>
        `
        }

        <div class="sheet-actions">
          ${
            isEditing
              ? `<button type="button" class="btn btn--danger-ghost" data-ms-action="delete-template" data-id="${escapeHtml(state.draftId)}">Excluir</button>`
              : `<button type="button" class="btn btn--glass" data-ms-action="go-back">Cancelar</button>`
          }
          <button type="submit" id="btn-builder-submit" class="btn btn--primary" ${isIng && total <= 0 ? 'disabled' : ''}>
            Salvar modelo
          </button>
        </div>
      </form>
    `;
  }

  function renderMealEditView() {
    const { customFoods, templates } = getSlotData();
    const isIng = state.draftMode === 'ingredients';
    const linkedTpl = state.draftTemplateId
      ? templates.find((t) => t.id === state.draftTemplateId)
      : null;
    const total = isIng
      ? computeIngredientsTotalKcal(state.draftIngredients)
      : Math.max(0, Math.round(Number(state.draftKcal) || 0));

    return `
      <form id="form-meal-edit" class="ms-stack">
        <div class="seg seg--full" role="group" aria-label="Modo de edição">
          <button type="button" class="seg__btn ${!isIng ? 'is-active' : ''}" data-draft-mode="simple">Kcal direta</button>
          <button type="button" class="seg__btn ${isIng ? 'is-active' : ''}" data-draft-mode="ingredients">Ingredientes</button>
        </div>

        <div class="form-grid-time">
          <div class="field">
            <label class="field__label" for="draft-name-input">Descrição</label>
            <input
              id="draft-name-input"
              class="input"
              type="text"
              required
              maxlength="80"
              value="${escapeHtml(state.draftName)}"
              data-error="draft-name-err"
            />
            <div id="draft-name-err" class="error-msg">
              <span role="img" aria-label="Erro">⚠</span> Informe a descrição.
            </div>
          </div>
          <div class="field">
            <label class="field__label" for="draft-time-input">Hora</label>
            <input
              id="draft-time-input"
              class="input tabular-nums"
              type="time"
              value="${escapeHtml(state.draftTime || formatTimeNow())}"
            />
          </div>
        </div>

        ${
          isIng
            ? renderIngredientBuilderSection(customFoods, 'meal-edit')
            : `
          <div class="field">
            <label class="field__label" for="draft-kcal-input">Calorias (kcal)</label>
            <input
              id="draft-kcal-input"
              class="input tabular-nums"
              type="number"
              inputmode="numeric"
              required
              min="1"
              max="6000"
              value="${escapeHtml(state.draftKcal)}"
              data-error="draft-kcal-err"
            />
            <div id="draft-kcal-err" class="error-msg">
              <span role="img" aria-label="Erro">⚠</span> Digite de 1 a 6000 kcal.
            </div>
          </div>
        `
        }

        <div class="field">
          <span class="field__label">Categoria</span>
          ${renderCategoryChips(state.draftCategory, 'data-draft-cat')}
        </div>

        ${renderSwitchRow({
          id: 'draft-save-tpl',
          label: linkedTpl ? `Atualizar modelo "${linkedTpl.name}"` : 'Salvar como modelo',
          checked: linkedTpl ? state.draftUpdateTemplate : state.draftSaveAsTemplate
        })}

        <div class="sheet-actions">
          <button type="button" class="btn btn--danger-ghost" data-ms-action="delete-editing-meal">Excluir</button>
          <button type="submit" id="btn-builder-submit" class="btn btn--primary" ${isIng && total <= 0 ? 'disabled' : ''}>
            ${isIng && total > 0 ? `Salvar (${total.toLocaleString('pt-BR')} kcal)` : 'Salvar alterações'}
          </button>
        </div>
      </form>
    `;
  }

  function renderScannerResultMarkup() {
    if (state.scanLoading) {
      return `
        <div class="scan-card scan-card--center">
          <div class="scan-spinner" aria-hidden="true"></div>
          <div class="scan-card__title">Buscando código ${escapeHtml(state.scanCode)}…</div>
        </div>
      `;
    }

    const r = state.scanResult;
    if (!r) return '';

    if (r.notFound || r.missingKcal) {
      return `
        <div class="scan-card">
          <div class="scan-card__title">
            ${r.missingKcal ? escapeHtml(r.name) : `Código ${escapeHtml(r.code)} não encontrado`}
          </div>
          <div class="scan-card__meta">
            ${
              r.missingKcal
                ? 'Produto encontrado sem tabela calórica. Cadastre 1 vez e fica salvo para sempre.'
                : 'Não estava na base Open Food Facts. Cadastre 1 vez e nos próximos scans abre na hora.'
            }
          </div>
          <div class="sheet-actions">
            <button type="button" class="btn btn--glass btn--sm" data-ms-action="scan-again">Ler outro</button>
            <button type="button" class="btn btn--primary btn--sm" data-ms-action="register-scanned-food">
              Cadastrar produto
            </button>
          </div>
        </div>
      `;
    }

    if (r.errorMsg) {
      return `
        <div class="scan-card">
          <div class="scan-card__title">Não foi possível consultar</div>
          <div class="scan-card__meta">${escapeHtml(r.errorMsg)}</div>
          <div class="sheet-actions">
            <button type="button" class="btn btn--glass btn--sm" data-ms-action="scan-again">Tentar de novo</button>
            <button type="button" class="btn btn--primary btn--sm" data-ms-action="register-scanned-food">
              Cadastrar manual
            </button>
          </div>
        </div>
      `;
    }

    const hasUnit = Boolean(r.unitLabel && Number(r.unitGrams) > 0);
    const baseUnit = r.unitMode === 'ml' ? 'ml' : 'g';
    const previewItem = {
      qty: state.scanQty,
      unit: state.scanUnit,
      unitMode: baseUnit,
      kcalPer100: r.kcalPer100,
      unitLabel: r.unitLabel || '',
      unitGrams: r.unitGrams || 0
    };
    const totalKcal = computeIngredientKcal(previewItem);
    const badge = r.source === 'local' ? 'Salvo no app' : 'Open Food Facts';
    const isDirect = state.scanContext === 'direct';

    return `
      <div class="scan-card scan-card--found">
        <div class="scan-card__head">
          <div style="min-inline-size:0;">
            <div class="scan-card__title">${escapeHtml(r.name)}</div>
            <div class="scan-card__meta tabular-nums">
              ${Math.round(r.kcalPer100)} kcal / 100${baseUnit}${hasUnit ? ` · 1 ${escapeHtml(r.unitLabel)} = ${formatQty(r.unitGrams)}${baseUnit}` : ''}
            </div>
          </div>
          <span class="food-tag">${badge}</span>
        </div>

        <div class="chip-scroller">
          ${
            hasUnit
              ? `<button type="button" class="chip-btn chip-btn--nowrap ${state.scanUnit === 'unit' && state.scanQty === 1 ? 'is-active' : ''}" data-scan-preset-unit="unit" data-scan-preset-qty="1">1 ${escapeHtml(r.unitLabel)}</button>`
              : ''
          }
          ${[30, 50, 100, 150, 200]
            .map(
              (g) => `
            <button type="button" class="chip-btn chip-btn--nowrap tabular-nums ${state.scanUnit !== 'unit' && Number(state.scanQty) === g ? 'is-active' : ''}" data-scan-preset-unit="${baseUnit}" data-scan-preset-qty="${g}">${g}${baseUnit}</button>
          `
            )
            .join('')}
        </div>

        <div class="scan-qty-row">
          <div class="stepper">
            <button type="button" class="stepper__btn" data-ms-action="step-scan" data-dir="-1" aria-label="Diminuir">−</button>
            <input
              id="scan-qty-input"
              type="number"
              class="stepper__input tabular-nums"
              inputmode="decimal"
              step="any"
              min="0.1"
              max="5000"
              value="${state.scanQty}"
              aria-label="Quantidade consumida"
            />
            <button type="button" class="stepper__btn" data-ms-action="step-scan" data-dir="1" aria-label="Aumentar">+</button>
          </div>
          ${
            hasUnit
              ? `
            <button type="button" class="unit-toggle" data-ms-action="toggle-scan-unit">
              <span class="${state.scanUnit === 'unit' ? 'is-on' : ''}">${escapeHtml(r.unitLabel)}</span>
              <span class="${state.scanUnit !== 'unit' ? 'is-on' : ''}">${baseUnit}</span>
            </button>
          `
              : `<span class="unit-static">${baseUnit}</span>`
          }
          <strong class="scan-qty-row__kcal tabular-nums" id="scan-total-kcal">${totalKcal} kcal</strong>
        </div>

        ${
          isDirect
            ? renderSwitchRow({
                id: 'scan-save-tpl',
                label: 'Salvar como modelo',
                checked: state.scanSaveAsTemplate
              })
            : ''
        }

        <div class="sheet-actions">
          ${
            isDirect
              ? `
            <button type="button" class="btn btn--glass btn--sm" data-ms-action="scan-to-builder">+ Montar prato</button>
            <button type="button" class="btn btn--primary" id="btn-scan-confirm" data-ms-action="scan-log-direct">Lançar (${totalKcal} kcal)</button>
          `
              : `
            <button type="button" class="btn btn--glass btn--sm" data-ms-action="scan-again">Ler outro</button>
            <button type="button" class="btn btn--primary" id="btn-scan-confirm" data-ms-action="scan-add-to-draft">Adicionar (${totalKcal} kcal)</button>
          `
          }
        </div>
      </div>
    `;
  }

  function renderScannerView() {
    const showCamera = !state.scanResult && !state.scanLoading;
    return `
      <div class="ms-stack">
        ${
          showCamera
            ? `
          <div class="scanner-box ${state.scanError ? 'is-error' : ''}">
            <video id="barcode-video" class="scanner-video" playsinline muted autoplay></video>
            ${
              state.scanError
                ? `
              <div class="scanner-fallback">
                <p>${escapeHtml(state.scanError)}</p>
                <button type="button" class="btn btn--glass btn--sm" data-ms-action="retry-camera">Tentar câmera</button>
              </div>
            `
                : `
              <div class="scanner-overlay" aria-hidden="true">
                <div class="scanner-frame">
                  <span class="scanner-laser"></span>
                </div>
              </div>
              <div class="scanner-status" id="scanner-status-pill">${escapeHtml(state.scanStatus || 'Abrindo câmera…')}</div>
            `
            }
          </div>

          <div class="scanner-tools">
            <button
              type="button"
              id="btn-scan-torch"
              class="btn btn--glass btn--sm ${torchActive ? 'is-toggled' : ''}"
              data-ms-action="toggle-torch"
              ${torchSupported ? '' : 'hidden'}
            >Lanterna</button>
            <label class="btn btn--glass btn--sm" for="barcode-photo-input" style="flex:1;justify-content:center;">
              ${ICONS.camera} Tirar foto do código
            </label>
            <input id="barcode-photo-input" type="file" accept="image/*" capture="environment" hidden />
          </div>
        `
            : ''
        }

        <form id="form-barcode-manual" class="field">
          <label class="field__label" for="barcode-manual-input">Ou digite o código de barras</label>
          <span id="barcode-hint" class="field__hint">8 a 14 dígitos (EAN / UPC)</span>
          <div class="barcode-manual-row">
            <input
              id="barcode-manual-input"
              class="input input--compact tabular-nums"
              type="text"
              inputmode="numeric"
              pattern="[0-9]{8,14}"
              required
              maxlength="14"
              value="${escapeHtml(state.scanCode)}"
              placeholder="Ex: 7891000100103"
              aria-describedby="barcode-hint"
              data-error="barcode-err"
              autocomplete="off"
            />
            <button type="submit" class="btn btn--primary btn--sm">Buscar</button>
          </div>
          <div id="barcode-err" class="error-msg">
            <span role="img" aria-label="Erro">⚠</span> Digite entre 8 e 14 números.
          </div>
        </form>

        <div id="scanner-result-box">${renderScannerResultMarkup()}</div>
      </div>
    `;
  }

  function renderCustomFoodView() {
    const isPerServing = state.cfInputMode === 'perServing';
    const unitMode = state.cfUnitMode === 'ml' ? 'ml' : 'g';

    return `
      <form id="form-custom-food" class="ms-stack">
        ${
          state.cfBarcode
            ? `<div class="now-pill tabular-nums">${ICONS.barcode} Código: ${escapeHtml(state.cfBarcode)}</div>`
            : ''
        }

        <div class="field">
          <label class="field__label" for="cf-name-input">Nome do alimento</label>
          <input
            id="cf-name-input"
            class="input"
            type="text"
            required
            maxlength="70"
            value="${escapeHtml(state.cfName)}"
            placeholder="Ex: Iogurte grego da casa"
            data-error="cf-name-err"
          />
          <div id="cf-name-err" class="error-msg">
            <span role="img" aria-label="Erro">⚠</span> Informe o nome do alimento.
          </div>
        </div>

        <div class="seg seg--full" role="group" aria-label="Base do rótulo">
          <button type="button" class="seg__btn ${!isPerServing ? 'is-active' : ''}" data-cf-mode="per100">Por 100${unitMode}</button>
          <button type="button" class="seg__btn ${isPerServing ? 'is-active' : ''}" data-cf-mode="perServing">Por porção</button>
        </div>

        <div class="form-grid-2">
          <div class="field">
            <label class="field__label" for="cf-kcal-input">${isPerServing ? 'Kcal da porção' : `Kcal / 100${unitMode}`}</label>
            <input
              id="cf-kcal-input"
              class="input tabular-nums"
              type="number"
              inputmode="decimal"
              step="any"
              required
              min="0"
              max="4000"
              value="${escapeHtml(state.cfKcal)}"
              placeholder="${isPerServing ? '140' : '250'}"
              data-error="cf-kcal-err"
            />
            <div id="cf-kcal-err" class="error-msg">
              <span role="img" aria-label="Erro">⚠</span> Valor inválido.
            </div>
          </div>

          <div class="field">
            <label class="field__label" for="cf-unit-mode">Medida base</label>
            <select id="cf-unit-mode" class="input">
              <option value="g" ${unitMode === 'g' ? 'selected' : ''}>Gramas (g)</option>
              <option value="ml" ${unitMode === 'ml' ? 'selected' : ''}>Mililitros (ml)</option>
            </select>
          </div>
        </div>

        <div class="form-grid-2">
          <div class="field">
            <label class="field__label" for="cf-unit-grams">${isPerServing ? `Peso da porção (${unitMode})` : `1 unidade (${unitMode}) · opc.`}</label>
            <input
              id="cf-unit-grams"
              class="input tabular-nums"
              type="number"
              inputmode="decimal"
              step="any"
              ${isPerServing ? 'required min="1"' : 'min="0"'}
              max="5000"
              value="${escapeHtml(state.cfUnitGrams)}"
              placeholder="${isPerServing ? '30' : '50'}"
              data-error="cf-grams-err"
            />
            <div id="cf-grams-err" class="error-msg">
              <span role="img" aria-label="Erro">⚠</span> Informe o peso.
            </div>
          </div>

          <div class="field">
            <label class="field__label" for="cf-unit-label">Nome da medida</label>
            <input
              id="cf-unit-label"
              class="input"
              type="text"
              maxlength="16"
              value="${escapeHtml(state.cfUnitLabel)}"
              placeholder="Ex: un, pote, fatia"
            />
          </div>
        </div>

        <div class="sheet-actions">
          <button type="button" class="btn btn--glass" data-ms-action="go-back">Voltar</button>
          <button type="submit" class="btn btn--primary">Salvar alimento</button>
        </div>
      </form>
    `;
  }

  function render() {
    stopCamera();
    syncHeader();

    let html = '';
    if (state.view === 'tabs') html = renderTabsView();
    else if (state.view === 'template-use') html = renderTemplateUseView();
    else if (state.view === 'template-edit') html = renderTemplateEditView();
    else if (state.view === 'meal-edit') html = renderMealEditView();
    else if (state.view === 'scanner') html = renderScannerView();
    else if (state.view === 'custom-food') html = renderCustomFoodView();

    bodyEl.innerHTML = html;
    syncAriaWithin?.(bodyEl);

    if (state.view === 'scanner' && !state.scanResult && !state.scanLoading && !state.scanError) {
      startLiveScanner();
    }
  }

  function startLiveScanner() {
    const videoEl = bodyEl.querySelector('#barcode-video');
    if (!videoEl) return;

    cameraScanner = createCameraScanner({
      videoEl,
      onStatus(msg) {
        state.scanStatus = msg;
        const pill = bodyEl.querySelector('#scanner-status-pill');
        if (pill) pill.textContent = msg;
      },
      onTorchSupport(supported) {
        torchSupported = supported;
        const btn = bodyEl.querySelector('#btn-scan-torch');
        if (btn) btn.hidden = !supported;
      },
      onDetected(code) {
        runBarcodeLookup(code);
      },
      onError(msg) {
        state.scanError = msg;
        if (state.view === 'scanner' && !state.scanResult && !state.scanLoading) {
          render();
        }
      }
    });
    cameraScanner.start();
  }

  async function runBarcodeLookup(rawCode) {
    const code = cleanBarcodeDigits(rawCode);
    if (code.length < 8) {
      showToast('Código deve ter 8 a 14 dígitos.');
      return;
    }

    stopCamera();
    state.scanCode = code;
    state.scanError = '';

    // 1) Check user's own saved custom/barcode foods FIRST (instant + works offline!)
    const { customFoods } = getSlotData();
    const localHit = customFoods.find((f) => f.barcode && f.barcode === code);
    if (localHit) {
      const hasUnit = Boolean(localHit.unitLabel && Number(localHit.unitGrams) > 0);
      state.scanLoading = false;
      state.scanResult = { ...localHit, code, source: 'local' };
      state.scanUnit = hasUnit && localHit.defaultUnit === 'unit' ? 'unit' : localHit.unitMode;
      state.scanQty = Number(localHit.defaultQty) || (state.scanUnit === 'unit' ? 1 : 100);
      render();
      return;
    }

    // 2) Query Open Food Facts API v2
    state.scanLoading = true;
    state.scanResult = null;
    render();

    lookupAbort = new AbortController();
    try {
      const res = await lookupOpenFoodFacts(code, lookupAbort.signal);
      if (state.view !== 'scanner') return;
      state.scanLoading = false;
      if (!res.found) {
        state.scanResult = { notFound: true, code };
      } else if (res.missingKcal) {
        state.scanResult = { ...res, missingKcal: true };
      } else {
        const hasUnit = Boolean(res.unitLabel && Number(res.unitGrams) > 0);
        state.scanResult = res;
        state.scanUnit = hasUnit ? 'unit' : res.unitMode;
        state.scanQty = hasUnit ? 1 : 100;
      }
      render();
    } catch (err) {
      if (state.view !== 'scanner') return;
      state.scanLoading = false;
      state.scanResult = { code, errorMsg: err?.message || 'Erro ao buscar produto.' };
      render();
    }
  }

  function updateBuilderTotalsInPlace() {
    const total = computeIngredientsTotalKcal(state.draftIngredients);
    const count = state.draftIngredients.length;
    const countEl = bodyEl.querySelector('#builder-total-count');
    const totalEl = bodyEl.querySelector('#builder-total-kcal');
    const submitBtn = bodyEl.querySelector('#btn-builder-submit');

    if (countEl) countEl.textContent = `Total · ${count} ${count === 1 ? 'item' : 'itens'}`;
    if (totalEl) totalEl.textContent = `${total.toLocaleString('pt-BR')} kcal`;

    if (submitBtn) {
      if (state.view === 'template-edit') {
        submitBtn.disabled = state.draftMode === 'ingredients' && total <= 0;
      } else if (state.view === 'meal-edit') {
        submitBtn.disabled = state.draftMode === 'ingredients' && total <= 0;
        submitBtn.textContent =
          state.draftMode === 'ingredients' && total > 0
            ? `Salvar (${total.toLocaleString('pt-BR')} kcal)`
            : 'Salvar alterações';
      } else {
        submitBtn.disabled = total <= 0;
        submitBtn.textContent =
          total > 0 ? `Lançar (${total.toLocaleString('pt-BR')} kcal)` : 'Lançar';
      }
    }

    const tabBtn = bodyEl.querySelector('#ms-tab-builder');
    if (tabBtn) {
      tabBtn.textContent = `Ingredientes${count > 0 ? ` (${count})` : ''}`;
    }
  }

  function updateScanTotalInPlace() {
    const r = state.scanResult;
    if (!r || r.notFound || r.missingKcal || r.errorMsg) return;
    const total = computeIngredientKcal({
      qty: state.scanQty,
      unit: state.scanUnit,
      unitMode: r.unitMode,
      kcalPer100: r.kcalPer100,
      unitGrams: r.unitGrams
    });
    const el = bodyEl.querySelector('#scan-total-kcal');
    const btn = bodyEl.querySelector('#btn-scan-confirm');
    if (el) el.textContent = `${total} kcal`;
    if (btn) {
      btn.textContent =
        state.scanContext === 'direct' ? `Lançar (${total} kcal)` : `Adicionar (${total} kcal)`;
    }
  }

  function cacheScannedFoodIfNeeded(slot, r) {
    if (!r || r.notFound || r.missingKcal || r.errorMsg) return null;
    return store.saveCustomFood(slot, {
      id: r.id || undefined,
      name: r.name,
      barcode: r.code || r.barcode || '',
      kcalPer100: r.kcalPer100,
      unitMode: r.unitMode || 'g',
      unitLabel: r.unitLabel || '',
      unitGrams: r.unitGrams || 0,
      defaultQty: state.scanQty > 0 ? state.scanQty : r.defaultQty || 100,
      defaultUnit: state.scanUnit === 'unit' ? 'unit' : r.unitMode || 'g'
    });
  }

  function captureVisibleInputs() {
    const qName = bodyEl.querySelector('#quick-name-input');
    const qKcal = bodyEl.querySelector('#quick-kcal-input');
    const qSave = bodyEl.querySelector('#quick-save-tpl');
    if (qName) state.quickName = qName.value;
    if (qKcal) state.quickKcal = qKcal.value;
    if (qSave) state.quickSaveAsTemplate = qSave.checked;

    const dName = bodyEl.querySelector('#draft-name-input');
    const dKcal = bodyEl.querySelector('#draft-kcal-input');
    const dTime = bodyEl.querySelector('#draft-time-input');
    const dSave = bodyEl.querySelector('#draft-save-tpl');
    const dUpd = bodyEl.querySelector('#draft-update-tpl');
    if (dName) state.draftName = dName.value;
    if (dKcal) state.draftKcal = dKcal.value;
    if (dTime) state.draftTime = dTime.value;
    if (dSave) {
      if (state.view === 'meal-edit' && state.draftTemplateId) {
        state.draftUpdateTemplate = dSave.checked;
      } else {
        state.draftSaveAsTemplate = dSave.checked;
      }
    }
    if (dUpd) state.draftUpdateTemplate = dUpd.checked;

    const cfName = bodyEl.querySelector('#cf-name-input');
    const cfKcal = bodyEl.querySelector('#cf-kcal-input');
    const cfUnitMode = bodyEl.querySelector('#cf-unit-mode');
    const cfUnitGrams = bodyEl.querySelector('#cf-unit-grams');
    const cfUnitLabel = bodyEl.querySelector('#cf-unit-label');
    if (cfName) state.cfName = cfName.value;
    if (cfKcal) state.cfKcal = cfKcal.value;
    if (cfUnitMode) state.cfUnitMode = cfUnitMode.value;
    if (cfUnitGrams) state.cfUnitGrams = cfUnitGrams.value;
    if (cfUnitLabel) state.cfUnitLabel = cfUnitLabel.value;
  }

  function goBack() {
    stopCamera();
    if (state.view === 'custom-food') {
      state.view = state.cfReturnView || 'tabs';
      render();
      return;
    }
    if (state.view === 'scanner') {
      state.view = state.returnView || 'tabs';
      render();
      return;
    }
    state.view = 'tabs';
    state.activeTab = 'templates';
    render();
  }

  function switchTab(nextTab, focusTab = false) {
    if (!['templates', 'quick', 'builder'].includes(nextTab)) return;
    captureVisibleInputs();
    state.activeTab = nextTab;
    render();
    const btn = bodyEl.querySelector(`[data-ms-tab="${nextTab}"]`);
    if (btn) {
      btn.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      if (focusTab) btn.focus();
    }
  }

  function findFoodById(id, customFoods) {
    return customFoods.find((f) => f.id === id) || BUILTIN_FOODS.find((f) => f.id === id) || null;
  }

  // Remember to clear fallback class only if external polyfill upgrades a control
  function getFirstFoodMatch(foodId) {
    const { customFoods } = getSlotData();
    return findFoodById(foodId, customFoods);
  }

  // Click delegation inside dialog
  dialogEl.addEventListener('click', async (event) => {
    const { ui, slot, templates, customFoods } = getSlotData();
    if (!slot) return;

    if (event.target.closest('#btn-meal-back')) {
      goBack();
      return;
    }

    if (event.target.closest('#btn-modal-toggle-free')) {
      const { data, profile, dayRecord } = getSlotData();
      const freeInfo = computeWeeklyFreeMeals(data.days, slot, ui.selectedDateKey, profile.freeMealsPerWeek);
      if (!dayRecord.usedFreeMeal && freeInfo.remainingCount <= 0) {
        showToast('Sem refeições livres esta semana.');
        return;
      }
      if (store.toggleFreeMeal(slot, ui.selectedDateKey)) {
        const nowFree = store.getState().data.days[slot]?.[ui.selectedDateKey]?.usedFreeMeal;
        showToast(nowFree ? 'Refeição livre ativada!' : 'Refeição livre desmarcada.');
        render();
      }
      return;
    }

    const tabBtn = event.target.closest('[data-ms-tab]');
    if (tabBtn) {
      switchTab(tabBtn.dataset.msTab);
      return;
    }

    const tplFilterBtn = event.target.closest('[data-tpl-filter]');
    if (tplFilterBtn) {
      state.tplFilter = tplFilterBtn.dataset.tplFilter;
      render();
      return;
    }

    const qCatBtn = event.target.closest('[data-quick-cat]');
    if (qCatBtn) {
      state.quickCategory = qCatBtn.dataset.quickCat;
      bodyEl.querySelectorAll('[data-quick-cat]').forEach((b) => {
        const active = b.dataset.quickCat === state.quickCategory;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      return;
    }

    const dCatBtn = event.target.closest('[data-draft-cat]');
    if (dCatBtn) {
      state.draftCategory = dCatBtn.dataset.draftCat;
      bodyEl.querySelectorAll('[data-draft-cat]').forEach((b) => {
        const active = b.dataset.draftCat === state.draftCategory;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      return;
    }

    const draftModeBtn = event.target.closest('[data-draft-mode]');
    if (draftModeBtn) {
      captureVisibleInputs();
      const next = draftModeBtn.dataset.draftMode;
      if (next !== state.draftMode) {
        if (next === 'simple' && state.draftIngredients.length > 0) {
          state.draftKcal = String(computeIngredientsTotalKcal(state.draftIngredients));
        }
        state.draftMode = next;
        render();
      }
      return;
    }

    const multBtn = event.target.closest('[data-ms-mult]');
    if (multBtn) {
      const m = Number(multBtn.dataset.msMult) || 1;
      state.draftMultiplier = m;
      const calc = Math.max(1, Math.round((state.draftBaseKcal || 0) * m));
      state.draftKcal = String(calc);
      const input = bodyEl.querySelector('#draft-kcal-input');
      if (input) input.value = state.draftKcal;
      const submitBtn = bodyEl.querySelector('#btn-builder-submit');
      if (submitBtn) {
        submitBtn.disabled = calc <= 0;
        submitBtn.textContent = `Lançar (${calc.toLocaleString('pt-BR')} kcal)`;
      }
      bodyEl.querySelectorAll('[data-ms-mult]').forEach((b) => {
        b.classList.toggle('is-active', Number(b.dataset.msMult) === m);
      });
      return;
    }

    const cfModeBtn = event.target.closest('[data-cf-mode]');
    if (cfModeBtn) {
      captureVisibleInputs();
      state.cfInputMode = cfModeBtn.dataset.cfMode;
      render();
      return;
    }

    const scanPresetBtn = event.target.closest('[data-scan-preset-qty]');
    if (scanPresetBtn) {
      state.scanQty = Number(scanPresetBtn.dataset.scanPresetQty) || 1;
      state.scanUnit = scanPresetBtn.dataset.scanPresetUnit || 'g';
      render();
      return;
    }

    const actBtn = event.target.closest('[data-ms-action]');
    if (!actBtn) return;
    const action = actBtn.dataset.msAction;

    if (action === 'go-back') {
      goBack();
      return;
    }

    if (action === 'toggle-manage') {
      state.manageMode = !state.manageMode;
      render();
      return;
    }

    if (action === 'quick-log-template') {
      const tpl = templates.find((t) => t.id === actBtn.dataset.id);
      if (!tpl) return;
      store.addMeal(slot, ui.selectedDateKey, {
        name: tpl.name,
        kcal: tpl.kcal,
        time: formatTimeNow(),
        category: tpl.category,
        templateId: tpl.id,
        ingredients: cloneIngredients(tpl.ingredients)
      });
      store.markTemplateUsed(slot, tpl.id);
      closeDialog(dialogEl);
      showToast(`+ ${tpl.name} (${tpl.kcal.toLocaleString('pt-BR')} kcal)`);
      return;
    }

    if (action === 'open-template-use') {
      const tpl = templates.find((t) => t.id === actBtn.dataset.id);
      if (!tpl) return;
      const hasIng = Array.isArray(tpl.ingredients) && tpl.ingredients.length > 0;
      state.view = 'template-use';
      state.draftId = tpl.id;
      state.draftMode = hasIng ? 'ingredients' : 'simple';
      state.draftName = tpl.name;
      state.draftKcal = String(tpl.kcal);
      state.draftBaseKcal = tpl.kcal;
      state.draftMultiplier = 1;
      state.draftCategory = normalizeMealCategory(tpl.category);
      state.draftIngredients = cloneIngredients(tpl.ingredients);
      state.draftUpdateTemplate = false;
      state.foodSearch = '';
      render();
      return;
    }

    if (action === 'new-template-ing' || action === 'new-template-simple') {
      state.view = 'template-edit';
      state.manageMode = false;
      state.draftId = '';
      state.draftMode = action === 'new-template-ing' ? 'ingredients' : 'simple';
      state.draftName = '';
      state.draftKcal = '';
      state.draftCategory = getCurrentMealCategory();
      state.draftIngredients = [];
      state.foodSearch = '';
      render();
      return;
    }

    if (action === 'edit-template') {
      const tpl = templates.find((t) => t.id === actBtn.dataset.id);
      if (!tpl) return;
      const hasIng = Array.isArray(tpl.ingredients) && tpl.ingredients.length > 0;
      state.view = 'template-edit';
      state.draftId = tpl.id;
      state.draftMode = hasIng ? 'ingredients' : 'simple';
      state.draftName = tpl.name;
      state.draftKcal = String(tpl.kcal);
      state.draftCategory = normalizeMealCategory(tpl.category);
      state.draftIngredients = cloneIngredients(tpl.ingredients);
      state.foodSearch = '';
      render();
      return;
    }

    if (action === 'delete-template') {
      const id = actBtn.dataset.id;
      const tpl = templates.find((t) => t.id === id);
      if (!tpl) return;
      store.removeMealTemplate(slot, id);
      showToast(`Modelo "${tpl.name}" excluído.`);
      if (state.view !== 'tabs') {
        state.view = 'tabs';
        state.activeTab = 'templates';
      }
      render();
      return;
    }

    if (action === 'delete-editing-meal') {
      if (state.draftId && store.removeMeal(slot, ui.selectedDateKey, state.draftId)) {
        closeDialog(dialogEl);
        showToast('Refeição removida.');
      }
      return;
    }

    if (action === 'add-food') {
      captureVisibleInputs();
      const food = getFirstFoodMatch(actBtn.dataset.foodId);
      if (!food) return;
      const ing = buildIngredientFromFood(food);
      state.draftIngredients.push(ing);
      state.foodSearch = '';
      render();
      return;
    }

    if (action === 'remove-ing') {
      captureVisibleInputs();
      const idx = Number(actBtn.dataset.idx);
      if (Number.isInteger(idx) && idx >= 0 && idx < state.draftIngredients.length) {
        state.draftIngredients.splice(idx, 1);
        render();
      }
      return;
    }

    if (action === 'step-ing') {
      const idx = Number(actBtn.dataset.idx);
      const dir = Number(actBtn.dataset.dir) || 0;
      const item = state.draftIngredients[idx];
      if (!item) return;
      const step = getStepForIngredient(item);
      const min = item.unit === 'unit' ? 0.5 : 5;
      const next = Math.max(min, Math.round((Number(item.qty) + dir * step) * 100) / 100);
      item.qty = next;
      item.kcal = computeIngredientKcal(item);
      const input = bodyEl.querySelector(`[data-ing-qty="${idx}"]`);
      const kcalEl = bodyEl.querySelector(`[data-ing-kcal="${idx}"]`);
      if (input) input.value = String(next);
      if (kcalEl) kcalEl.textContent = `${item.kcal} kcal`;
      updateBuilderTotalsInPlace();
      return;
    }

    if (action === 'toggle-ing-unit') {
      const idx = Number(actBtn.dataset.idx);
      const item = state.draftIngredients[idx];
      if (!item || !item.unitGrams) return;
      if (item.unit === 'unit') {
        item.unit = item.unitMode === 'ml' ? 'ml' : 'g';
        item.qty = Math.max(5, Math.round(item.qty * item.unitGrams));
      } else {
        item.unit = 'unit';
        item.qty = Math.max(0.5, Math.round((item.qty / item.unitGrams) * 2) / 2);
      }
      item.kcal = computeIngredientKcal(item);
      captureVisibleInputs();
      const container = bodyEl.querySelector('#builder-ing-list');
      if (container) container.innerHTML = renderIngredientsListMarkup();
      updateBuilderTotalsInPlace();
      return;
    }

    if (action === 'clear-builder') {
      state.draftIngredients = [];
      state.draftName = '';
      state.foodSearch = '';
      render();
      return;
    }

    if (action === 'open-scanner') {
      captureVisibleInputs();
      state.returnView = state.view;
      state.scanContext = actBtn.dataset.ctx || (state.view === 'tabs' ? 'direct' : state.view);
      state.view = 'scanner';
      state.scanStatus = 'Abrindo câmera…';
      state.scanError = '';
      state.scanLoading = false;
      state.scanCode = '';
      state.scanResult = null;
      state.scanSaveAsTemplate = false;
      state.scanCategory = getCurrentMealCategory();
      render();
      return;
    }

    if (action === 'retry-camera' || action === 'scan-again') {
      state.scanError = '';
      state.scanResult = null;
      state.scanLoading = false;
      state.scanStatus = 'Abrindo câmera…';
      render();
      return;
    }

    if (action === 'toggle-torch') {
      if (cameraScanner) {
        torchActive = await cameraScanner.toggleTorch();
        actBtn.classList.toggle('is-toggled', torchActive);
      }
      return;
    }

    if (action === 'step-scan') {
      const dir = Number(actBtn.dataset.dir) || 0;
      const step = state.scanUnit === 'unit' ? 0.5 : state.scanQty >= 100 ? 25 : 10;
      const min = state.scanUnit === 'unit' ? 0.5 : 5;
      state.scanQty = Math.max(min, Math.round((Number(state.scanQty) + dir * step) * 100) / 100);
      const input = bodyEl.querySelector('#scan-qty-input');
      if (input) input.value = String(state.scanQty);
      updateScanTotalInPlace();
      return;
    }

    if (action === 'toggle-scan-unit') {
      const r = state.scanResult;
      if (!r || !r.unitGrams) return;
      if (state.scanUnit === 'unit') {
        state.scanUnit = r.unitMode === 'ml' ? 'ml' : 'g';
        state.scanQty = Math.max(5, Math.round(state.scanQty * r.unitGrams));
      } else {
        state.scanUnit = 'unit';
        state.scanQty = Math.max(0.5, Math.round((state.scanQty / r.unitGrams) * 2) / 2);
      }
      render();
      return;
    }

    if (action === 'scan-add-to-draft' || action === 'scan-to-builder') {
      const r = state.scanResult;
      if (!r) return;
      const saved = cacheScannedFoodIfNeeded(slot, r) || r;
      const ing = buildIngredientFromFood(saved, state.scanQty, state.scanUnit);
      state.draftIngredients.push(ing);
      if (action === 'scan-to-builder') {
        state.view = 'tabs';
        state.activeTab = 'builder';
        if (!state.draftName) state.draftName = saved.name;
      } else {
        state.view = state.returnView || 'tabs';
        if (state.view === 'tabs') state.activeTab = 'builder';
      }
      showToast(`+ ${saved.name} adicionado`);
      render();
      return;
    }

    if (action === 'scan-log-direct') {
      const r = state.scanResult;
      if (!r) return;
      const saveTplEl = bodyEl.querySelector('#scan-save-tpl');
      const saveAsTpl = Boolean(saveTplEl?.checked);
      const saved = cacheScannedFoodIfNeeded(slot, r) || r;
      const ing = buildIngredientFromFood(saved, state.scanQty, state.scanUnit);
      const cat = getCurrentMealCategory();
      let templateId = '';
      if (saveAsTpl) {
        const tpl = store.saveMealTemplate(slot, {
          name: saved.name,
          category: cat,
          ingredients: [ing],
          kcal: ing.kcal,
          useCount: 1,
          lastUsedAt: Date.now()
        });
        templateId = tpl?.id || '';
      }
      store.addMeal(slot, ui.selectedDateKey, {
        name: saved.name,
        kcal: ing.kcal,
        time: formatTimeNow(),
        category: cat,
        templateId,
        ingredients: [ing]
      });
      closeDialog(dialogEl);
      showToast(
        saveAsTpl
          ? `Lançado e salvo como modelo (${ing.kcal} kcal)!`
          : `+ ${saved.name} (${ing.kcal} kcal)`
      );
      return;
    }

    if (action === 'open-custom-food' || action === 'register-scanned-food') {
      captureVisibleInputs();
      const fromScan = action === 'register-scanned-food';
      state.cfReturnView = fromScan ? 'scanner' : state.view;
      state.cfReturnContext = fromScan ? state.scanContext : actBtn.dataset.ctx || state.view;
      state.cfBarcode = fromScan ? state.scanCode : '';
      state.cfName = fromScan
        ? state.scanResult?.missingKcal
          ? state.scanResult.name
          : ''
        : state.foodSearch.trim();
      state.cfInputMode = 'per100';
      state.cfKcal = '';
      state.cfUnitMode = fromScan ? state.scanResult?.unitMode || 'g' : 'g';
      state.cfUnitLabel = fromScan ? state.scanResult?.unitLabel || '' : '';
      state.cfUnitGrams =
        fromScan && state.scanResult?.unitGrams ? String(state.scanResult.unitGrams) : '';
      state.view = 'custom-food';
      render();
    }
  });

  // Keyboard roving support for tablist when native `focusgroup` is unavailable
  dialogEl.addEventListener('keydown', (event) => {
    const tab = event.target.closest('[role="tab"]');
    if (!tab || HAS_NATIVE_FOCUSGROUP) return;
    const tabs = [...bodyEl.querySelectorAll('[role="tab"]')];
    const idx = tabs.indexOf(tab);
    if (idx === -1) return;

    let nextIdx = -1;
    if (event.key === 'ArrowRight') nextIdx = (idx + 1) % tabs.length;
    else if (event.key === 'ArrowLeft') nextIdx = (idx - 1 + tabs.length) % tabs.length;
    else if (event.key === 'Home') nextIdx = 0;
    else if (event.key === 'End') nextIdx = tabs.length - 1;

    if (nextIdx !== -1) {
      event.preventDefault();
      switchTab(tabs[nextIdx].dataset.msTab, true);
    }
  });

  // Focus-safe incremental updates on input
  dialogEl.addEventListener('input', (event) => {
    const target = event.target;
    const { templates, customFoods } = getSlotData();

    if (target.id === 'tpl-search-input') {
      state.tplSearch = target.value;
      const box = bodyEl.querySelector('#tpl-list-container');
      if (box) box.innerHTML = renderTemplatesListMarkup(templates);
      return;
    }

    if (target.id === 'food-search-input') {
      state.foodSearch = target.value;
      const box = bodyEl.querySelector('#food-search-results');
      if (box) box.innerHTML = renderFoodSearchResultsMarkup(customFoods);
      return;
    }

    if (target.hasAttribute('data-ing-qty')) {
      const idx = Number(target.dataset.ingQty);
      const item = state.draftIngredients[idx];
      if (!item) return;
      const val = Number(String(target.value).replace(',', '.'));
      item.qty = Number.isFinite(val) && val > 0 ? Math.min(5000, val) : 0;
      item.kcal = computeIngredientKcal(item);
      const kcalEl = bodyEl.querySelector(`[data-ing-kcal="${idx}"]`);
      if (kcalEl) kcalEl.textContent = `${item.kcal} kcal`;
      updateBuilderTotalsInPlace();
      return;
    }

    if (target.id === 'scan-qty-input') {
      const val = Number(String(target.value).replace(',', '.'));
      state.scanQty = Number.isFinite(val) && val > 0 ? Math.min(5000, val) : 0;
      updateScanTotalInPlace();
      return;
    }

    if (target.id === 'draft-kcal-input' && state.view === 'template-use') {
      state.draftKcal = target.value;
      state.draftMultiplier = 0;
      bodyEl.querySelectorAll('[data-ms-mult]').forEach((b) => b.classList.remove('is-active'));
      const n = Math.max(0, Math.round(Number(target.value) || 0));
      const submitBtn = bodyEl.querySelector('#btn-builder-submit');
      if (submitBtn) {
        submitBtn.disabled = n <= 0;
        submitBtn.textContent = n > 0 ? `Lançar (${n.toLocaleString('pt-BR')} kcal)` : 'Lançar';
      }
      return;
    }

    if (target.id === 'barcode-manual-input') {
      const clean = cleanBarcodeDigits(target.value);
      if (target.value !== clean) target.value = clean;
      state.scanCode = clean;
    }
  });

  // Photo barcode upload fallback & unit mode change
  dialogEl.addEventListener('change', async (event) => {
    const target = event.target;
    if (target.id === 'cf-unit-mode') {
      captureVisibleInputs();
      state.cfUnitMode = target.value === 'ml' ? 'ml' : 'g';
      render();
      return;
    }

    if (target.id === 'barcode-photo-input') {
      const file = target.files?.[0];
      target.value = '';
      if (!file) return;
      stopCamera();
      state.scanLoading = true;
      state.scanCode = 'foto';
      state.scanResult = null;
      render();
      try {
        const code = await decodeBarcodeFromFile(file);
        await runBarcodeLookup(code);
      } catch (err) {
        state.scanLoading = false;
        state.scanCode = '';
        state.scanError = err?.message || 'Código não encontrado na foto.';
        render();
      }
    }
  });

  // Form submissions inside meal sheet
  dialogEl.addEventListener('submit', (event) => {
    const form = event.target;
    const { ui, slot, templates } = getSlotData();
    if (!slot) return;

    if (form.id === 'form-meal-quick') {
      event.preventDefault();
      captureVisibleInputs();
      const name = state.quickName.trim();
      const kcal = Math.round(Number(state.quickKcal) || 0);
      if (!name || kcal <= 0) return;

      let templateId = '';
      if (state.quickSaveAsTemplate) {
        try {
          const tpl = store.saveMealTemplate(slot, {
            name,
            category: state.quickCategory,
            kcal,
            ingredients: [],
            useCount: 1,
            lastUsedAt: Date.now()
          });
          templateId = tpl?.id || '';
        } catch (err) {
          showToast(err.message);
        }
      }

      store.addMeal(slot, ui.selectedDateKey, {
        name,
        kcal,
        time: formatTimeNow(),
        category: state.quickCategory,
        templateId
      });
      closeDialog(dialogEl);
      showToast(
        state.quickSaveAsTemplate
          ? `Lançado e salvo como modelo (${kcal} kcal)!`
          : `+ ${name} (${kcal} kcal)`
      );
      return;
    }

    if (form.id === 'form-meal-builder') {
      event.preventDefault();
      captureVisibleInputs();
      const validIngs = state.draftIngredients.filter((i) => Number(i.qty) > 0);
      const total = computeIngredientsTotalKcal(validIngs);
      const name = state.draftName.trim();
      if (!name || total <= 0) return;

      let templateId = '';
      if (state.draftSaveAsTemplate) {
        try {
          const tpl = store.saveMealTemplate(slot, {
            name,
            category: state.draftCategory,
            kcal: total,
            ingredients: cloneIngredients(validIngs),
            useCount: 1,
            lastUsedAt: Date.now()
          });
          templateId = tpl?.id || '';
        } catch (err) {
          showToast(err.message);
        }
      }

      store.addMeal(slot, ui.selectedDateKey, {
        name,
        kcal: total,
        time: formatTimeNow(),
        category: state.draftCategory,
        templateId,
        ingredients: cloneIngredients(validIngs)
      });
      closeDialog(dialogEl);
      showToast(
        state.draftSaveAsTemplate
          ? `Lançado e salvo como modelo (${total} kcal)!`
          : `+ ${name} (${total} kcal)`
      );
      return;
    }

    if (form.id === 'form-template-use') {
      event.preventDefault();
      captureVisibleInputs();
      const name = state.draftName.trim();
      const isIng = state.draftMode === 'ingredients';
      const validIngs = isIng ? state.draftIngredients.filter((i) => Number(i.qty) > 0) : [];
      const kcal = isIng
        ? computeIngredientsTotalKcal(validIngs)
        : Math.round(Number(state.draftKcal) || 0);
      if (!name || kcal <= 0) return;

      if (state.draftUpdateTemplate && state.draftId) {
        store.saveMealTemplate(slot, {
          id: state.draftId,
          name,
          category: state.draftCategory,
          kcal,
          ingredients: isIng ? cloneIngredients(validIngs) : []
        });
      }

      store.addMeal(slot, ui.selectedDateKey, {
        name,
        kcal,
        time: formatTimeNow(),
        category: state.draftCategory,
        templateId: state.draftId,
        ingredients: isIng ? cloneIngredients(validIngs) : []
      });
      if (state.draftId) store.markTemplateUsed(slot, state.draftId);
      closeDialog(dialogEl);
      showToast(
        state.draftUpdateTemplate
          ? `Modelo atualizado e lançado (${kcal} kcal)!`
          : `+ ${name} (${kcal} kcal)`
      );
      return;
    }

    if (form.id === 'form-template-edit') {
      event.preventDefault();
      captureVisibleInputs();
      const name = state.draftName.trim();
      const isIng = state.draftMode === 'ingredients';
      const validIngs = isIng ? state.draftIngredients.filter((i) => Number(i.qty) > 0) : [];
      const kcal = isIng
        ? computeIngredientsTotalKcal(validIngs)
        : Math.round(Number(state.draftKcal) || 0);
      if (!name || kcal <= 0) return;

      try {
        store.saveMealTemplate(slot, {
          id: state.draftId || uid('tpl'),
          name,
          category: state.draftCategory,
          kcal,
          ingredients: isIng ? cloneIngredients(validIngs) : []
        });
        showToast(state.draftId ? 'Modelo atualizado!' : 'Modelo salvo!');
        state.view = 'tabs';
        state.activeTab = 'templates';
        render();
      } catch (err) {
        showToast(err.message);
      }
      return;
    }

    if (form.id === 'form-meal-edit') {
      event.preventDefault();
      captureVisibleInputs();
      const name = state.draftName.trim();
      const isIng = state.draftMode === 'ingredients';
      const validIngs = isIng ? state.draftIngredients.filter((i) => Number(i.qty) > 0) : [];
      const kcal = isIng
        ? computeIngredientsTotalKcal(validIngs)
        : Math.round(Number(state.draftKcal) || 0);
      if (!name || kcal <= 0 || !state.draftId) return;

      const linkedTpl = state.draftTemplateId
        ? templates.find((t) => t.id === state.draftTemplateId)
        : null;
      let nextTplId = state.draftTemplateId;

      if (linkedTpl && state.draftUpdateTemplate) {
        store.saveMealTemplate(slot, {
          id: linkedTpl.id,
          name,
          category: state.draftCategory,
          kcal,
          ingredients: isIng ? cloneIngredients(validIngs) : []
        });
      } else if (!linkedTpl && state.draftSaveAsTemplate) {
        try {
          const created = store.saveMealTemplate(slot, {
            name,
            category: state.draftCategory,
            kcal,
            ingredients: isIng ? cloneIngredients(validIngs) : []
          });
          nextTplId = created?.id || '';
        } catch (err) {
          showToast(err.message);
        }
      }

      store.updateMeal(slot, ui.selectedDateKey, state.draftId, {
        name,
        kcal,
        time: state.draftTime || formatTimeNow(),
        category: state.draftCategory,
        templateId: nextTplId,
        ingredients: isIng ? cloneIngredients(validIngs) : []
      });
      closeDialog(dialogEl);
      showToast('Refeição atualizada!');
      return;
    }

    if (form.id === 'form-barcode-manual') {
      event.preventDefault();
      const input = bodyEl.querySelector('#barcode-manual-input');
      const code = cleanBarcodeDigits(input?.value || '');
      runBarcodeLookup(code);
      return;
    }

    if (form.id === 'form-custom-food') {
      event.preventDefault();
      captureVisibleInputs();
      const name = state.cfName.trim();
      const rawKcal = Number(String(state.cfKcal).replace(',', '.'));
      const rawGrams = Number(String(state.cfUnitGrams).replace(',', '.')) || 0;
      const isPerServing = state.cfInputMode === 'perServing';

      if (!name || !Number.isFinite(rawKcal) || rawKcal < 0) return;
      if (isPerServing && rawGrams <= 0) return;

      const kcalPer100 = isPerServing ? (rawKcal * 100) / rawGrams : rawKcal;
      const hasUnit = rawGrams > 0;
      const unitLabel = hasUnit ? state.cfUnitLabel.trim() || 'porção' : '';
      const saved = store.saveCustomFood(slot, {
        name,
        barcode: state.cfBarcode,
        kcalPer100,
        unitMode: state.cfUnitMode === 'ml' ? 'ml' : 'g',
        unitLabel,
        unitGrams: hasUnit ? rawGrams : 0,
        defaultQty: hasUnit ? 1 : 100,
        defaultUnit: hasUnit ? 'unit' : state.cfUnitMode === 'ml' ? 'ml' : 'g'
      });

      if (!saved) return;
      showToast(`"${saved.name}" salvo!`);

      if (state.cfReturnView === 'scanner' && state.cfReturnContext === 'direct') {
        state.view = 'scanner';
        state.scanResult = { ...saved, code: saved.barcode, source: 'local' };
        state.scanUnit = hasUnit ? 'unit' : saved.unitMode;
        state.scanQty = hasUnit ? 1 : 100;
        render();
        return;
      }

      // Add directly to the active ingredient list
      state.draftIngredients.push(buildIngredientFromFood(saved));
      state.foodSearch = '';
      state.view = state.cfReturnView === 'scanner' ? state.returnView || 'tabs' : state.cfReturnView;
      if (state.view === 'tabs') state.activeTab = 'builder';
      render();
    }
  });

  // Always release iPhone camera whenever dialog closes
  dialogEl.addEventListener('close', () => {
    stopCamera();
  });

  return {
    stopCamera,

    openNew(slot, initialTab = 'templates') {
      const nowCat = getCurrentMealCategory();
      state.slot = slot;
      state.view = 'tabs';
      state.activeTab = initialTab;
      state.tplFilter = 'all';
      state.tplSearch = '';
      state.manageMode = false;
      state.quickName = '';
      state.quickKcal = '';
      state.quickCategory = nowCat;
      state.quickSaveAsTemplate = false;
      state.draftId = '';
      state.draftTemplateId = '';
      state.draftMode = 'ingredients';
      state.draftName = '';
      state.draftKcal = '';
      state.draftCategory = nowCat;
      state.draftIngredients = [];
      state.draftSaveAsTemplate = false;
      state.draftUpdateTemplate = false;
      state.foodSearch = '';
      render();
      openDialog(dialogEl);
    },

    openEditMeal(slot, meal) {
      if (!meal) return;
      const hasIng = Array.isArray(meal.ingredients) && meal.ingredients.length > 0;
      state.slot = slot;
      state.view = 'meal-edit';
      state.draftId = meal.id;
      state.draftTemplateId = meal.templateId || '';
      state.draftMode = hasIng ? 'ingredients' : 'simple';
      state.draftName = meal.name || '';
      state.draftKcal = String(meal.kcal || '');
      state.draftCategory = normalizeMealCategory(meal.category || getCurrentMealCategory());
      state.draftTime = meal.time || formatTimeNow();
      state.draftIngredients = cloneIngredients(meal.ingredients);
      state.draftSaveAsTemplate = false;
      state.draftUpdateTemplate = false;
      state.foodSearch = '';
      render();
      openDialog(dialogEl);
    }
  };
}
