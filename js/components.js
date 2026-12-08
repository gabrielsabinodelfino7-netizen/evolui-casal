import { clamp, escapeHtml, formatDatePtBr } from './utils.js';
import {
  build18WeekGrid,
  computeWeeklyFreeMeals,
  evaluateDayStatus,
  FLAME_TIERS,
  INTENSITY_LABELS
} from './engine.js';

export const ICONS = {
  trophy: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/></svg>`,
  flameMini: `<svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12.7 2.4c.3-.5 1.1-.3 1.1.3 0 2.5 1.5 4.2 3 5.7 1.7 1.7 3.2 3.5 3.2 6.4A8 8 0 0 1 4 14.8c0-3 1.6-5.4 3.4-7.1.4-.4 1.1-.1 1 .5-.2 1.2.2 2.2 1 2.8-.2-2.6 1.3-5.8 3.3-8.6Z"/></svg>`,
  shieldMini: `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/></svg>`,
  starMini: `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2l2.4 4.9 5.4.8-3.9 3.8.9 5.4L12 14.4l-4.8 2.5.9-5.4-3.9-3.8 5.4-.8L12 2z"/></svg>`,
  checkMini: `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>`,
  lock: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`,
  chevRight: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>`,
  meal: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/></svg>`,
  workout: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.4 14.4 9.6 9.6"/><path d="M18.657 21.485a2 2 0 1 1-2.829-2.828l-1.767 1.768a2 2 0 1 1-2.829-2.829l6.364-6.364a2 2 0 1 1 2.829 2.829l-1.768 1.767a2 2 0 1 1 2.828 2.829Z"/><path d="M6.404 12.768a2 2 0 1 1-2.829-2.829l1.768-1.767a2 2 0 1 1-2.828-2.829l2.828-2.828a2 2 0 1 1 2.829 2.828l1.767-1.768a2 2 0 1 1 2.829 2.829Z"/></svg>`,
  rest: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>`,
  freeMeal: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2l2.4 4.9 5.4.8-3.9 3.8.9 5.4L12 14.4l-4.8 2.5.9-5.4-3.9-3.8 5.4-.8L12 2z"/></svg>`,
  trash: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/></svg>`,
  plusSm: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>`,
  edit: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/></svg>`,
  barcode: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" aria-hidden="true"><path d="M3 5v14"/><path d="M7 5v14"/><path d="M10 5v14"/><path d="M14 5v14"/><path d="M17 5v14"/><path d="M21 5v14"/></svg>`,
  camera: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3Z"/><circle cx="12" cy="13" r="3"/></svg>`
};

function flameStyleVars(tier, colorMode) {
  const badgeInk = colorMode === 'dark' ? tier.badgeInkDark : tier.badgeInkLight;
  return `--flame-a:${tier.flameA};--flame-b:${tier.flameB};--flame-core:${tier.core};--flame-glow:${tier.glow};--flame-badge-bg:${tier.badgeBg};--flame-badge-ink:${badgeInk};--flame-border:${tier.border};`;
}

export function renderAnimatedFlameSvg(tier, gradPrefix) {
  const gOuter = `${gradPrefix}_outer`;
  const gInner = `${gradPrefix}_inner`;
  return `
    <svg class="flame-svg" viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="${gOuter}" x1="32" y1="6" x2="32" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="${tier.core}"/>
          <stop offset="35%" stop-color="${tier.flameA}"/>
          <stop offset="100%" stop-color="${tier.flameB}"/>
        </linearGradient>
        <linearGradient id="${gInner}" x1="32" y1="22" x2="32" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="${tier.core}"/>
          <stop offset="100%" stop-color="${tier.flameA}"/>
        </linearGradient>
      </defs>
      <path
        class="flame-outer"
        d="M33.2 5.5c.8 9.2 14.8 14.8 14.8 29.2C48 47.4 40.9 56.5 31.8 56.5 22.1 56.5 15 48.2 15 36.8c0-7.6 4.1-13.9 8.7-18.4-.4 4.1 1.2 6.8 3.2 8-1.4-7.9 1.6-15.2 6.3-20.9Z"
        fill="url(#${gOuter})"
      />
      <path
        class="flame-inner"
        d="M32.3 21.5c.8 6.4 9.5 10.6 9.5 19.8 0 7.7-4.7 13.7-10.2 13.7-5.9 0-10.4-5.4-10.4-12.5 0-5.1 2.7-9.1 5.6-11.8-.1 2.8 1.2 4.4 2.5 5.1-.7-4.8.4-9.8 3-14.3Z"
        fill="url(#${gInner})"
      />
      <path
        class="flame-core"
        d="M31.9 37.8c2.6 3.2 5 6.4 5 10.2 0 3.7-2.2 6.4-5.1 6.4-2.9 0-5.1-2.6-5.1-6.2 0-3.9 2.4-7.2 5.2-10.4Z"
        fill="${tier.core}"
        fill-opacity="0.94"
      />
    </svg>
  `;
}

export function renderFlameMedallion(tier, gradPrefix, { isOff = false, small = false } = {}) {
  const tierCls = tier.id === 'white' ? 'flame-medallion--white' : '';
  return `
    <div class="flame-medallion ${tierCls} ${small ? 'flame-medallion--sm' : ''} ${isOff ? 'flame-medallion--off' : ''}">
      ${renderAnimatedFlameSvg(tier, gradPrefix)}
      ${
        small
          ? ''
          : `
        <div class="flame-sparks" aria-hidden="true">
          <span class="flame-spark flame-spark--1"></span>
          <span class="flame-spark flame-spark--2"></span>
          <span class="flame-spark flame-spark--3"></span>
          <span class="flame-spark flame-spark--4"></span>
        </div>
      `
      }
    </div>
  `;
}

export function renderCompactFlameCard({
  label,
  days,
  bestDays,
  flameInfo,
  constancyStreak,
  colorMode,
  gradPrefix
}) {
  const tier = flameInfo.current;
  const unitText = days === 1 ? 'dia verde' : 'dias verdes';
  const remainingText = flameInfo.daysRemaining === 1 ? 'falta 1' : `faltam ${flameInfo.daysRemaining}`;

  return `
    <button
      type="button"
      class="surface-card surface-card--tap flame-card"
      style="${flameStyleVars(tier, colorMode)}"
      data-action="open-flame-tiers"
      data-days="${days}"
      aria-label="${escapeHtml(label)}: ${days} ${unitText}, nível ${escapeHtml(tier.name)}. Toque para ver evolução das chamas."
    >
      ${renderFlameMedallion(tier, gradPrefix, { isOff: flameInfo.isOff })}

      <div class="flame-card__body">
        <div class="flame-card__top">
          <div class="flame-card__num-group">
            <span class="flame-card__num tabular-nums">${days}</span>
            <span class="flame-card__unit">${unitText}</span>
          </div>
          <span class="flame-card__chev">${ICONS.chevRight}</span>
        </div>

        <div class="flame-card__pills">
          <span class="flame-tier-pill">${escapeHtml(tier.name)}</span>
          <span class="flame-trophy-pill tabular-nums" title="Recorde de dias verdes seguidos">
            ${ICONS.trophy} ${bestDays}d
          </span>
          ${
            constancyStreak > days
              ? `<span class="flame-constancy-pill tabular-nums" title="Dias seguidos sem vermelho">${constancyStreak}d ativo</span>`
              : ''
          }
        </div>

        <div class="flame-bar" role="progressbar" aria-valuenow="${flameInfo.progressPct}" aria-valuemin="0" aria-valuemax="100">
          <div class="flame-bar__fill" style="width:${flameInfo.progressPct}%;"></div>
        </div>

        <div class="flame-card__next tabular-nums">
          <strong>${escapeHtml(flameInfo.nextName)}</strong> · dia ${flameInfo.nextDay} (${remainingText})
        </div>
      </div>
    </button>
  `;
}

export function renderFlameTiersList(currentDays, colorMode) {
  return `
    <div class="form-stack">
      <p style="margin:0;font-size:0.8rem;color:var(--ink-secondary);line-height:1.45;">
        Evolução por <strong>dias verdes seguidos (1.0 pt)</strong>: <strong>3d</strong>, depois <strong>+4 (7d)</strong>, <strong>+5 (12d)</strong>, <strong>+6 (18d)</strong>, <strong>+7 (25d)</strong>…
      </p>
      <div class="tiers-list">
        ${FLAME_TIERS.filter((t) => t.id !== 'off')
          .map((tier, idx) => {
            const unlocked = currentDays >= tier.minDays;
            const nextTier = FLAME_TIERS.find((x) => x.minDays > tier.minDays);
            const isCurrent = unlocked && (!nextTier || currentDays < nextTier.minDays);
            return `
              <div class="tier-row ${isCurrent ? 'is-current' : ''}" style="${flameStyleVars(tier, colorMode)}">
                <div style="display:flex;align-items:center;gap:10px;">
                  ${renderFlameMedallion(tier, `tier_modal_${idx}`, { isOff: !unlocked && tier.minDays > 3, small: true })}
                  <div>
                    <div style="font-size:0.88rem;font-weight:800;">${escapeHtml(tier.name)}</div>
                    <div style="font-size:0.72rem;color:var(--ink-muted);">${escapeHtml(tier.stepLabel)}</div>
                  </div>
                </div>
                <span class="flame-tier-pill tabular-nums">
                  ${isCurrent ? 'Atual' : unlocked ? '✓' : `Dia ${tier.minDays}`}
                </span>
              </div>
            `;
          })
          .join('')}
      </div>
    </div>
  `;
}

function getStatusInfo(evaluation) {
  if (!evaluation) return { dot: '', pill: 'pill--neutral', text: 'Hoje' };
  switch (evaluation.status) {
    case 'green':
      return { dot: 'status-dot--green', pill: 'pill--green', text: 'Verde · 1.0' };
    case 'yellow':
      return { dot: 'status-dot--yellow', pill: 'pill--yellow', text: 'Amarelo · 0.5' };
    case 'red':
      return { dot: 'status-dot--red', pill: 'pill--red', text: 'Vermelho · 0.0' };
    default:
      return { dot: '', pill: 'pill--neutral', text: 'Hoje' };
  }
}

export function renderRing(consumedKcal, targetKcal, status, large = false) {
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  const pct = targetKcal > 0 ? Math.round((consumedKcal / targetKcal) * 100) : 0;
  const ratio = clamp(pct / 100, 0, 1);
  const offset = circumference * (1 - ratio);
  const fillMod =
    status === 'green'
      ? 'ring__fill--green'
      : status === 'yellow'
        ? 'ring__fill--yellow'
        : status === 'red'
          ? 'ring__fill--red'
          : '';

  return `
    <div class="ring ${large ? 'ring--lg' : ''}" aria-hidden="true">
      <svg viewBox="0 0 100 100">
        <circle class="ring__track" cx="50" cy="50" r="${radius}"></circle>
        <circle
          class="ring__fill ${fillMod}"
          cx="50"
          cy="50"
          r="${radius}"
          stroke-dasharray="${circumference.toFixed(2)}"
          stroke-dashoffset="${offset.toFixed(2)}"
        ></circle>
      </svg>
      <div class="ring__center">
        <span class="ring__pct tabular-nums">${pct}%</span>
        <span class="ring__sub">kcal</span>
      </div>
    </div>
  `;
}

export function renderTolBar(ev) {
  const maxAxis = Math.max(ev.maxAccepted * 1.25, ev.consumedKcal * 1.05, 100);
  const left = clamp((ev.minAccepted / maxAxis) * 100, 0, 100);
  const right = clamp((ev.maxAccepted / maxAxis) * 100, 0, 100);
  const zoneW = Math.max(3, right - left);
  const fillW = clamp((ev.consumedKcal / maxAxis) * 100, 0, 100);
  const fillMod =
    ev.status === 'green'
      ? 'tol-bar__fill--green'
      : ev.status === 'yellow'
        ? 'tol-bar__fill--yellow'
        : ev.status === 'red'
          ? 'tol-bar__fill--red'
          : '';

  return `
    <div class="tol-bar" aria-hidden="true">
      <div class="tol-bar__zone" style="left:${left.toFixed(1)}%;width:${zoneW.toFixed(1)}%;"></div>
      <div class="tol-bar__fill ${fillMod}" style="width:${fillW.toFixed(1)}%;"></div>
    </div>
  `;
}

function renderPartnerTile(slot, profile, dayEval, slotResult, freeInfo, lockedUser, colorMode) {
  const status = getStatusInfo(dayEval);
  const isMine = lockedUser === slot;
  const tier = slotResult.flameInfo.current;
  const flameInk = colorMode === 'dark' ? tier.badgeInkDark : tier.badgeInkLight;

  const workoutIcon = dayEval.workoutDone
    ? `<span class="tile-stat" style="color:var(--status-green-text);" title="Treino feito">${ICONS.checkMini}</span>`
    : dayEval.isRestDay
      ? `<span class="tile-stat" style="color:var(--accent-strong);" title="Descanso">D</span>`
      : '';

  return `
    <button
      type="button"
      class="surface-card surface-card--tap partner-tile"
      data-action="switch-tab"
      data-tab="${slot}"
      aria-label="Abrir painel de ${escapeHtml(profile.name)}: ${dayEval.consumedKcal} de ${dayEval.targetKcal} kcal"
    >
      <div class="partner-tile__head">
        <span class="partner-tile__name">
          <span>${escapeHtml(profile.name)}</span>
          ${isMine ? '' : `<span class="partner-tile__lock" title="Somente leitura">${ICONS.lock}</span>`}
        </span>
        <span class="status-dot ${status.dot}" title="${status.text}"></span>
      </div>

      ${renderRing(dayEval.consumedKcal, dayEval.targetKcal, dayEval.status)}

      <div class="partner-tile__kcal tabular-nums">
        <div class="partner-tile__kcal-main">${dayEval.consumedKcal.toLocaleString('pt-BR')}</div>
        <div class="partner-tile__kcal-meta">/ ${dayEval.targetKcal.toLocaleString('pt-BR')} kcal</div>
      </div>

      ${renderTolBar(dayEval)}

      <div class="partner-tile__footer tabular-nums">
        <span class="tile-stat" style="color:${flameInk};" title="${escapeHtml(tier.name)}">
          ${ICONS.flameMini} ${slotResult.greenStreak}d
        </span>
        ${workoutIcon}
        <span class="tile-stat" title="Refeições livres restantes">
          ${ICONS.starMini} ${freeInfo.remainingCount}/${freeInfo.quota}
        </span>
        <span class="tile-stat" title="Escudos de constância">
          ${ICONS.shieldMini} ${slotResult.shields}
        </span>
      </div>
    </button>
  `;
}

function renderHeatmapMatrix(slot, profile, slotResult, todayKey, selectedDateKey, showNameHeader = true) {
  const grid = build18WeekGrid(slotResult, todayKey);
  const daysLetters = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'];

  const colsHtml = grid.weeks
    .map((week) => {
      const cellsHtml = week.cells
        .map((cell) => {
          const ev = cell.evaluation;
          let cls = 'hm-cell';
          let label = formatDatePtBr(cell.dateKey, 'long');

          if (cell.isFuture) {
            cls += ' hm-cell--future';
          } else if (!cell.isBeforeStart && ev) {
            cls += ` hm-cell--${ev.status}`;
            if (ev.shieldProtected) cls += ' hm-cell--shield';
            label += ` · ${ev.consumedKcal}/${ev.targetKcal} kcal`;
          }

          if (cell.dateKey === selectedDateKey) {
            cls += ' hm-cell--selected';
          }

          return `<button type="button" class="${cls}" ${cell.isFuture ? 'disabled' : ''} data-action="inspect-day" data-slot="${slot}" data-date="${cell.dateKey}" aria-label="${escapeHtml(profile.name)}: ${escapeHtml(label)}"></button>`;
        })
        .join('');
      return `<div class="hm-col">${cellsHtml}</div>`;
    })
    .join('');

  return `
    <div class="hm-block">
      <div class="hm-block__meta tabular-nums">
        <span class="hm-block__who">${showNameHeader ? escapeHtml(profile.name) : `${grid.stats.totalPoints.toFixed(1)} pts`}</span>
        <span class="hm-block__counts">
          <span style="color:var(--status-green-text);">${grid.stats.greenDays}V</span>
          <span style="color:var(--status-yellow-text);">${grid.stats.yellowDays}A</span>
          <span style="color:var(--status-red-text);">${grid.stats.redDays}R</span>
          <span>${grid.stats.consistencyPct}%</span>
        </span>
      </div>

      <div class="hm-matrix">
        <div class="hm-days" aria-hidden="true">
          ${daysLetters.map((l) => `<span>${l}</span>`).join('')}
        </div>
        <div class="hm-grid">${colsHtml}</div>
      </div>
    </div>
  `;
}

function renderHeatmapLegend() {
  return `
    <div class="hm-legend" aria-hidden="true">
      <span class="hm-legend__item"><span class="hm-swatch" style="background:#10B981;"></span>1.0</span>
      <span class="hm-legend__item"><span class="hm-swatch" style="background:#F59E0B;"></span>0.5</span>
      <span class="hm-legend__item"><span class="hm-swatch" style="background:#EF4444;"></span>0.0</span>
      <span class="hm-legend__item"><span class="hm-swatch" style="border:1.5px solid #38BDF8;"></span>Escudo</span>
    </div>
  `;
}

export function renderCoupleView({ data, ui, history }) {
  const selectedDateKey = ui.selectedDateKey;
  const todayKey = history.todayKey;

  const maleEval =
    history.male.evalMap[selectedDateKey] ||
    evaluateDayStatus(data.profiles.male, data.days.male?.[selectedDateKey], selectedDateKey, todayKey, false);
  const femaleEval =
    history.female.evalMap[selectedDateKey] ||
    evaluateDayStatus(data.profiles.female, data.days.female?.[selectedDateKey], selectedDateKey, todayKey, false);

  const maleFree = computeWeeklyFreeMeals(data.days, 'male', selectedDateKey, data.profiles.male.freeMealsPerWeek);
  const femaleFree = computeWeeklyFreeMeals(data.days, 'female', selectedDateKey, data.profiles.female.freeMealsPerWeek);

  const hasData =
    Object.keys(data.days.male || {}).length > 0 || Object.keys(data.days.female || {}).length > 0;

  let demoStrip = '';
  if (data.isDemoMode) {
    demoStrip = `
      <div class="surface-card demo-strip">
        <span>Modo demonstração (local)</span>
        <button type="button" class="btn btn--primary btn--sm" data-action="reset-data">Sair</button>
      </div>
    `;
  } else if (!hasData && !ui.demoBannerDismissed) {
    demoStrip = `
      <div class="surface-card demo-strip">
        <span>Sem registros ainda</span>
        <div class="demo-strip__actions">
          <button type="button" class="btn btn--primary btn--sm" data-action="load-demo">Ver exemplo</button>
          <button type="button" class="icon-btn icon-btn--plain" data-action="dismiss-demo-banner" aria-label="Fechar aviso">✕</button>
        </div>
      </div>
    `;
  }

  const filter = ui.heatmapFilter || 'both';
  const showMaleHm = filter === 'both' || filter === 'male';
  const showFemaleHm = filter === 'both' || filter === 'female';

  return `
    ${demoStrip}

    ${renderCompactFlameCard({
      label: 'Sequência do casal',
      days: history.coupleGreenStreak,
      bestDays: history.coupleBestGreenStreak,
      flameInfo: history.coupleFlameInfo,
      constancyStreak: history.coupleStreak,
      colorMode: ui.colorMode,
      gradPrefix: 'flame_couple'
    })}

    <section class="couple-tiles" aria-label="Resumo do dia">
      ${renderPartnerTile('male', data.profiles.male, maleEval, history.male, maleFree, ui.lockedUser, ui.colorMode)}
      ${renderPartnerTile('female', data.profiles.female, femaleEval, history.female, femaleFree, ui.lockedUser, ui.colorMode)}
    </section>

    <section class="surface-card heatmap-card" aria-label="Histórico de 18 semanas">
      <div class="heatmap-card__head">
        <h2 class="section-title">18 semanas</h2>
        <div class="seg" role="tablist" aria-label="Filtrar histórico">
          <button type="button" class="seg__btn ${filter === 'both' ? 'is-active' : ''}" data-action="hm-filter" data-filter="both">Ambos</button>
          <button type="button" class="seg__btn ${filter === 'male' ? 'is-active' : ''}" data-action="hm-filter" data-filter="male">${escapeHtml(data.profiles.male.name.slice(0, 8))}</button>
          <button type="button" class="seg__btn ${filter === 'female' ? 'is-active' : ''}" data-action="hm-filter" data-filter="female">${escapeHtml(data.profiles.female.name.slice(0, 8))}</button>
        </div>
      </div>

      ${showMaleHm ? renderHeatmapMatrix('male', data.profiles.male, history.male, todayKey, selectedDateKey, true) : ''}
      ${showFemaleHm ? renderHeatmapMatrix('female', data.profiles.female, history.female, todayKey, selectedDateKey, true) : ''}

      ${renderHeatmapLegend()}
    </section>
  `;
}

export function renderProfileView({ slot, data, ui, history }) {
  const profile = data.profiles[slot];
  const isMine = ui.lockedUser === slot;
  const selectedDateKey = ui.selectedDateKey;
  const todayKey = history.todayKey;
  const slotResult = history[slot];
  const dayRecord = data.days[slot]?.[selectedDateKey] || {
    meals: [],
    workouts: [],
    isRestDay: false,
    usedFreeMeal: false
  };
  const freeInfo = computeWeeklyFreeMeals(data.days, slot, selectedDateKey, profile.freeMealsPerWeek);
  const dayEval =
    slotResult.evalMap[selectedDateKey] ||
    evaluateDayStatus(profile, dayRecord, selectedDateKey, todayKey, freeInfo.validFreeMealDates.has(selectedDateKey));

  const status = getStatusInfo(dayEval);
  const remaining = Math.max(0, dayEval.targetKcal - dayEval.consumedKcal);
  const workoutVal = dayEval.workoutDone
    ? `+${dayEval.workoutKcal}`
    : dayRecord.isRestDay
      ? 'Desc.'
      : '—';

  const mealsHtml =
    dayRecord.meals.length > 0
      ? dayRecord.meals
          .map((m) => {
            const ingCount = Array.isArray(m.ingredients) ? m.ingredients.length : 0;
            const metaParts = [];
            if (m.time) metaParts.push(m.time);
            if (ingCount > 0) metaParts.push(`${ingCount} ${ingCount === 1 ? 'item' : 'itens'}`);
            const metaText = metaParts.join(' · ');

            if (isMine) {
              return `
          <div class="log-row log-row--editable">
            <button
              type="button"
              class="log-row__btn"
              data-action="edit-meal"
              data-slot="${slot}"
              data-id="${escapeHtml(m.id)}"
              aria-label="Editar ${escapeHtml(m.name)} (${Number(m.kcal).toLocaleString('pt-BR')} kcal)"
            >
              <span class="log-row__left">
                <span class="log-row__icon">${ICONS.meal}</span>
                <span style="min-inline-size:0;text-align:left;">
                  <span class="log-row__title">${escapeHtml(m.name)}</span>
                  ${metaText ? `<span class="log-row__meta tabular-nums">${escapeHtml(metaText)}</span>` : ''}
                </span>
              </span>
              <span class="log-row__kcal tabular-nums">${Number(m.kcal).toLocaleString('pt-BR')} kcal</span>
            </button>
            <div class="log-row__right">
              <button type="button" class="icon-btn icon-btn--plain log-row__edit-ico" data-action="edit-meal" data-slot="${slot}" data-id="${escapeHtml(m.id)}" aria-label="Editar ${escapeHtml(m.name)}">${ICONS.edit}</button>
              <button type="button" class="icon-btn icon-btn--plain" data-action="delete-meal" data-slot="${slot}" data-id="${escapeHtml(m.id)}" aria-label="Remover ${escapeHtml(m.name)}">${ICONS.trash}</button>
            </div>
          </div>
        `;
            }

            return `
          <div class="log-row">
            <div class="log-row__left">
              <span class="log-row__icon">${ICONS.meal}</span>
              <div style="min-inline-size:0;">
                <div class="log-row__title">${escapeHtml(m.name)}</div>
                ${metaText ? `<div class="log-row__meta tabular-nums">${escapeHtml(metaText)}</div>` : ''}
              </div>
            </div>
            <div class="log-row__right">
              <span class="log-row__kcal tabular-nums">${Number(m.kcal).toLocaleString('pt-BR')} kcal</span>
            </div>
          </div>
        `;
          })
          .join('')
      : `<div class="log-empty">Sem refeições</div>`;

  const workoutsHtml =
    dayRecord.workouts.length > 0
      ? dayRecord.workouts
          .map(
            (w) => `
          <div class="log-row">
            <div class="log-row__left">
              <span class="log-row__icon">${ICONS.workout}</span>
              <div style="min-inline-size:0;">
                <div class="log-row__title">${escapeHtml(w.label)}</div>
                <div class="log-row__meta tabular-nums">${w.durationMin} min · ${INTENSITY_LABELS[w.intensity] || 'Moderada'}</div>
              </div>
            </div>
            <div class="log-row__right">
              <span class="log-row__kcal tabular-nums">+${Number(w.kcal).toLocaleString('pt-BR')}</span>
              ${
                isMine
                  ? `<button type="button" class="icon-btn icon-btn--plain" data-action="delete-workout" data-slot="${slot}" data-id="${escapeHtml(w.id)}" aria-label="Remover ${escapeHtml(w.label)}">${ICONS.trash}</button>`
                  : ''
              }
            </div>
          </div>
        `
          )
          .join('')
      : `<div class="log-empty">${dayRecord.isRestDay ? 'Dia de descanso' : 'Sem treinos'}</div>`;

  return `
    <section class="surface-card profile-hero" aria-label="Resumo calórico de ${escapeHtml(profile.name)}">
      ${renderRing(dayEval.consumedKcal, dayEval.targetKcal, dayEval.status, true)}
      <div class="profile-hero__info">
        <div class="profile-hero__top">
          <h2 class="profile-hero__name">
            <span>${escapeHtml(profile.name)}</span>
            ${isMine ? '' : `<span class="partner-tile__lock" title="Somente leitura">${ICONS.lock}</span>`}
          </h2>
          <span class="pill ${status.pill}">${status.text}</span>
        </div>

        <div class="profile-hero__kcal tabular-nums">
          ${dayEval.consumedKcal.toLocaleString('pt-BR')} <span>/ ${dayEval.targetKcal.toLocaleString('pt-BR')} kcal</span>
        </div>

        <div class="profile-hero__sub tabular-nums">
          ${
            dayRecord.usedFreeMeal
              ? 'Refeição livre ativa'
              : `Restam ${remaining.toLocaleString('pt-BR')} kcal`
          }
        </div>

        ${renderTolBar(dayEval)}

        <div class="profile-hero__range tabular-nums">
          Faixa: ${dayEval.minAccepted.toLocaleString('pt-BR')} – ${dayEval.maxAccepted.toLocaleString('pt-BR')} kcal
        </div>
      </div>
    </section>

    <section class="kpi-strip tabular-nums" aria-label="Indicadores rápidos">
      <div class="surface-card kpi-chip">
        <span class="kpi-chip__label">TMB</span>
        <span class="kpi-chip__val">${dayEval.bmr}</span>
      </div>
      <div class="surface-card kpi-chip">
        <span class="kpi-chip__label">Treino</span>
        <span class="kpi-chip__val">${workoutVal}</span>
      </div>
      <div class="surface-card kpi-chip">
        <span class="kpi-chip__label">Livres</span>
        <span class="kpi-chip__val">${freeInfo.remainingCount}/${freeInfo.quota}</span>
      </div>
      <div class="surface-card kpi-chip">
        <span class="kpi-chip__label">Escudos</span>
        <span class="kpi-chip__val">${slotResult.shields}/${slotResult.maxShields}</span>
      </div>
    </section>

    ${renderCompactFlameCard({
      label: `Sequência de ${profile.name}`,
      days: slotResult.greenStreak,
      bestDays: slotResult.bestGreenStreak,
      flameInfo: slotResult.flameInfo,
      constancyStreak: slotResult.streak,
      colorMode: ui.colorMode,
      gradPrefix: `flame_${slot}`
    })}

    <section class="surface-card log-card" aria-label="Registros do dia">
      <div class="log-card__head">
        <h3 class="section-title">Refeições</h3>
        ${
          isMine
            ? `<button type="button" class="btn btn--glass btn--sm" data-action="open-meal">${ICONS.plusSm} Adicionar</button>`
            : ''
        }
      </div>
      <div class="log-group">${mealsHtml}</div>

      <div class="log-card__head log-card__head--spaced">
        <h3 class="section-title">Treinos</h3>
        ${
          isMine
            ? `<button type="button" class="btn btn--glass btn--sm" data-action="open-workout">${ICONS.plusSm} Adicionar</button>`
            : ''
        }
      </div>
      <div class="log-group">${workoutsHtml}</div>
    </section>

    <section class="surface-card heatmap-card" aria-label="Histórico de 18 semanas de ${escapeHtml(profile.name)}">
      <div class="heatmap-card__head">
        <h3 class="section-title">18 semanas</h3>
      </div>
      ${renderHeatmapMatrix(slot, profile, slotResult, todayKey, selectedDateKey, false)}
      ${renderHeatmapLegend()}
    </section>
  `;
}
