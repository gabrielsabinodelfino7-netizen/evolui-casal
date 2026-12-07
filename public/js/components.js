import { clamp, escapeHtml, formatDatePtBr } from './utils.js';
import {
  build18WeekGrid,
  computeWeeklyFreeMeals,
  evaluateDayStatus,
  FLAME_TIERS,
  INTENSITY_LABELS
} from './engine.js';

export const ICONS = {
  trophy: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/></svg>`,
  lock: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`,
  sun: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>`,
  moon: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>`,
  meal: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/></svg>`,
  workout: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.4 14.4 9.6 9.6"/><path d="M18.657 21.485a2 2 0 1 1-2.829-2.828l-1.767 1.768a2 2 0 1 1-2.829-2.829l6.364-6.364a2 2 0 1 1 2.829 2.829l-1.768 1.767a2 2 0 1 1 2.828 2.829Z"/><path d="m21.5 21.5-1.4-1.4"/><path d="M3.9 3.9 2.5 2.5"/><path d="M6.404 12.768a2 2 0 1 1-2.829-2.829l1.768-1.767a2 2 0 1 1-2.828-2.829l2.828-2.828a2 2 0 1 1 2.829 2.828l1.767-1.768a2 2 0 1 1 2.829 2.829Z"/></svg>`,
  rest: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>`,
  freeMeal: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2l2.4 4.9 5.4.8-3.9 3.8.9 5.4L12 14.4l-4.8 2.5.9-5.4-3.9-3.8 5.4-.8L12 2z"/></svg>`,
  settings: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/></svg>`,
  user: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`,
  trash: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/></svg>`,
  sparkle: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z"/></svg>`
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
  return `
    <div class="flame-medallion ${small ? 'flame-medallion--sm' : ''} ${isOff ? 'flame-medallion--off' : ''}">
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
          <span class="flame-spark flame-spark--5"></span>
        </div>
      `
      }
    </div>
  `;
}

export function renderFlameShowcaseCard({
  eyebrow,
  days,
  bestDays,
  flameInfo,
  constancyStreak,
  colorMode,
  gradPrefix
}) {
  const tier = flameInfo.current;
  const isAtRecord = days > 0 && days >= bestDays;
  const unitText = days === 1 ? 'dia seguindo o plano' : 'dias seguindo o plano';
  const remainingText =
    flameInfo.daysRemaining === 1 ? 'falta 1' : `faltam ${flameInfo.daysRemaining}`;

  return `
    <section class="glass-card flame-showcase" style="${flameStyleVars(tier, colorMode)}" aria-label="${escapeHtml(eyebrow)}">
      <div class="flame-showcase__grid">
        ${renderFlameMedallion(tier, gradPrefix, { isOff: flameInfo.isOff })}

        <div class="flame-showcase__body">
          <div class="flame-eyebrow-row">
            <span class="flame-eyebrow">${escapeHtml(eyebrow)}</span>
            <button type="button" class="btn btn--glass btn--sm" data-action="open-flame-tiers" data-days="${days}">
              ${ICONS.sparkle} Evolução das chamas
            </button>
          </div>

          <div class="flame-count-row">
            <span class="flame-big-num tabular-nums">${days}</span>
            <span class="flame-big-unit">${unitText}</span>
          </div>

          <div class="flame-badges-row">
            <span class="flame-tier-pill">${escapeHtml(tier.name)}</span>
            <span class="flame-trophy-pill tabular-nums">
              ${ICONS.trophy}
              Recorde: ${bestDays} ${bestDays === 1 ? 'dia' : 'dias'}${isAtRecord ? ' · você está nele!' : ''}
            </span>
            ${
              constancyStreak > days
                ? `<span class="pill-badge pill-badge--neutral tabular-nums">Sem vermelho: ${constancyStreak}d</span>`
                : ''
            }
          </div>

          <div class="flame-progress-track" role="progressbar" aria-valuenow="${flameInfo.progressPct}" aria-valuemin="0" aria-valuemax="100">
            <div class="flame-progress-fill" style="width:${flameInfo.progressPct}%;"></div>
          </div>

          <div class="flame-next-label tabular-nums">
            Próximo nível: <strong>${escapeHtml(flameInfo.nextName)}</strong> · dia ${flameInfo.nextDay} · ${remainingText}
          </div>
        </div>
      </div>
    </section>
  `;
}

export function renderFlameTiersList(currentDays, colorMode) {
  return `
    <div class="form-stack">
      <p style="margin:0;font-size:0.84rem;color:var(--ink-secondary);line-height:1.45;">
        Cada nível do foguinho evolui com <strong>dias verdes seguidos (1.0 pt)</strong> seguindo uma progressão crescente baseada no marco anterior:
        <strong>3 dias</strong>, depois <strong>+4 (dia 7)</strong>, <strong>+5 (dia 12)</strong>, <strong>+6 (dia 18)</strong>, <strong>+7 (dia 25)</strong> e assim por diante.
      </p>
      <div class="tiers-list">
        ${FLAME_TIERS.filter((t) => t.id !== 'off')
          .map((tier, idx) => {
            const unlocked = currentDays >= tier.minDays;
            const nextTier = FLAME_TIERS.find((x) => x.minDays > tier.minDays);
            const isCurrent = unlocked && (!nextTier || currentDays < nextTier.minDays);
            return `
              <div class="tier-row ${isCurrent ? 'is-current' : ''}" style="${flameStyleVars(tier, colorMode)}">
                <div style="display:flex;align-items:center;gap:12px;">
                  ${renderFlameMedallion(tier, `tier_modal_${idx}`, { isOff: !unlocked && tier.minDays > 3, small: true })}
                  <div>
                    <div style="font-size:0.92rem;font-weight:800;">${escapeHtml(tier.name)}</div>
                    <div style="font-size:0.76rem;color:var(--ink-secondary);">${escapeHtml(tier.stepLabel)}</div>
                  </div>
                </div>
                <span class="flame-tier-pill tabular-nums">
                  ${isCurrent ? 'Atual' : unlocked ? 'Desbloqueado' : `Dia ${tier.minDays}`}
                </span>
              </div>
            `;
          })
          .join('')}
      </div>
    </div>
  `;
}

function getStatusPillInfo(evaluation) {
  if (!evaluation) {
    return { cls: 'pill-badge--neutral', text: 'Em andamento' };
  }
  switch (evaluation.status) {
    case 'green':
      return { cls: 'pill-badge--green', text: 'Verde · 1.0 pt' };
    case 'yellow':
      return { cls: 'pill-badge--yellow', text: 'Amarelo · 0.5 pt' };
    case 'red':
      return { cls: 'pill-badge--red', text: 'Vermelho · 0.0 pt' };
    case 'pending':
      return { cls: 'pill-badge--neutral', text: 'Em andamento' };
    default:
      return { cls: 'pill-badge--neutral', text: 'Futuro' };
  }
}

export function renderCalorieRing(consumedKcal, targetKcal, status, large = false) {
  const radius = 46;
  const circumference = 2 * Math.PI * radius;
  const pct = targetKcal > 0 ? Math.round((consumedKcal / targetKcal) * 100) : 0;
  const visualRatio = clamp(pct / 100, 0, 1);
  const dashOffset = circumference * (1 - visualRatio);
  const fillMod =
    status === 'green'
      ? 'calorie-ring__fill--green'
      : status === 'yellow'
        ? 'calorie-ring__fill--yellow'
        : status === 'red'
          ? 'calorie-ring__fill--red'
          : '';

  return `
    <div class="calorie-ring ${large ? 'calorie-ring--lg' : ''}" aria-label="${pct}% da meta calórica">
      <svg viewBox="0 0 110 110">
        <circle class="calorie-ring__track" cx="55" cy="55" r="${radius}"></circle>
        <circle
          class="calorie-ring__fill ${fillMod}"
          cx="55"
          cy="55"
          r="${radius}"
          stroke-dasharray="${circumference.toFixed(2)}"
          stroke-dashoffset="${dashOffset.toFixed(2)}"
        ></circle>
      </svg>
      <div class="calorie-ring__center">
        <span class="calorie-ring__pct tabular-nums">${pct}%</span>
        <span class="calorie-ring__label">da meta</span>
      </div>
    </div>
  `;
}

export function renderToleranceBar(ev) {
  const maxAxis = Math.max(ev.maxAccepted * 1.25, ev.consumedKcal * 1.05, 100);
  const zoneLeftPct = clamp((ev.minAccepted / maxAxis) * 100, 0, 100);
  const zoneRightPct = clamp((ev.maxAccepted / maxAxis) * 100, 0, 100);
  const zoneWidthPct = Math.max(2, zoneRightPct - zoneLeftPct);
  const fillPct = clamp((ev.consumedKcal / maxAxis) * 100, 0, 100);
  const fillMod =
    ev.status === 'green'
      ? 'tolerance-bar__fill--green'
      : ev.status === 'yellow'
        ? 'tolerance-bar__fill--yellow'
        : ev.status === 'red'
          ? 'tolerance-bar__fill--red'
          : '';

  return `
    <div class="tolerance-bar-wrap">
      <div class="tolerance-bar" title="Faixa conforme: ${ev.minAccepted} – ${ev.maxAccepted} kcal">
        <div class="tolerance-bar__zone" style="left:${zoneLeftPct.toFixed(1)}%;width:${zoneWidthPct.toFixed(1)}%;"></div>
        <div class="tolerance-bar__fill ${fillMod}" style="width:${fillPct.toFixed(1)}%;"></div>
      </div>
    </div>
  `;
}

export function renderPartnerOverviewCard(slot, profile, dayEval, slotResult, freeMealInfo, lockedUser, colorMode) {
  const statusPill = getStatusPillInfo(dayEval);
  const isMine = lockedUser === slot;
  const tier = slotResult.flameInfo.current;
  const badgeInk = colorMode === 'dark' ? tier.badgeInkDark : tier.badgeInkLight;

  const workoutLabel = dayEval.workoutDone
    ? `Feito (+${dayEval.workoutKcal} kcal)`
    : dayEval.isRestDay
      ? 'Dia de descanso'
      : 'Ainda não registrado';

  const shieldProgressPct = Math.round((slotResult.shieldProgress / 7) * 100);

  return `
    <article class="glass-card partner-card" data-slot="${slot}">
      <div class="partner-card__head">
        <div class="partner-card__identity">
          <span class="squircle-badge">${ICONS.user}</span>
          <div style="min-width:0;">
            <h3 class="partner-name">
              <span>${escapeHtml(profile.name)}</span>
              ${
                isMine
                  ? `<span class="pill-badge pill-badge--neutral" style="font-size:0.68rem;padding:2px 8px;">Você</span>`
                  : `<span class="pill-badge pill-badge--neutral" style="font-size:0.68rem;padding:2px 8px;opacity:0.85;">${ICONS.lock} Leitura</span>`
              }
            </h3>
            <div class="partner-sub">${slot === 'male' ? 'Perfil Masculino' : 'Perfil Feminino'} · ${escapeHtml(dayEval.reason)}</div>
          </div>
        </div>
        <span class="pill-badge ${statusPill.cls}">${statusPill.text}</span>
      </div>

      <div class="partner-card__gauge-row">
        ${renderCalorieRing(dayEval.consumedKcal, dayEval.targetKcal, dayEval.status)}
        <div class="partner-kcal-stats">
          <div class="kcal-main tabular-nums">${dayEval.consumedKcal.toLocaleString('pt-BR')} <span style="font-size:0.85rem;font-weight:600;color:var(--ink-secondary);">kcal</span></div>
          <div class="kcal-target tabular-nums">Meta do dia: <strong>${dayEval.targetKcal.toLocaleString('pt-BR')} kcal</strong></div>
          <div class="kcal-range tabular-nums">Faixa conforme: ${dayEval.minAccepted.toLocaleString('pt-BR')} – ${dayEval.maxAccepted.toLocaleString('pt-BR')} kcal</div>
          ${renderToleranceBar(dayEval)}
        </div>
      </div>

      <div class="partner-metrics-mini">
        <div class="glass-subcard mini-stat">
          <span class="mini-stat__label">Treino do Dia</span>
          <span class="mini-stat__val">${escapeHtml(workoutLabel)}</span>
        </div>

        <div class="glass-subcard mini-stat">
          <span class="mini-stat__label">Refeições Livres</span>
          <span class="mini-stat__val tabular-nums">${freeMealInfo.remainingCount} de ${freeMealInfo.quota} restantes</span>
        </div>

        <div class="glass-subcard mini-stat">
          <span class="mini-stat__label">Foguinho Individual</span>
          <span class="mini-stat__val tabular-nums" style="color:${badgeInk};">
            ${slotResult.greenStreak} ${slotResult.greenStreak === 1 ? 'dia' : 'dias'} · ${escapeHtml(tier.name)}
          </span>
        </div>

        <div class="glass-subcard mini-stat">
          <span class="mini-stat__label">Escudos (${slotResult.shieldProgress}/7 dias)</span>
          <span class="mini-stat__val tabular-nums">${slotResult.shields}/${slotResult.maxShields} disponíveis</span>
          <div class="shield-progress-track" aria-hidden="true">
            <div class="shield-progress-fill" style="width:${shieldProgressPct}%;"></div>
          </div>
        </div>
      </div>

      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
        <button type="button" class="btn btn--glass btn--sm" data-action="switch-tab" data-tab="${slot}">
          ${isMine ? 'Abrir meu painel' : `Ver painel de ${escapeHtml(profile.name)}`}
        </button>
        ${
          isMine
            ? `<button type="button" class="btn btn--glass btn--sm" data-action="open-settings">${ICONS.settings} Metas e TMB</button>`
            : ''
        }
      </div>
    </article>
  `;
}

export function renderHeatmapCard(slot, profile, slotResult, todayKey, selectedDateKey) {
  const grid = build18WeekGrid(slotResult, todayKey);
  const weekdayLabels = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];

  const weeksHtml = grid.weeks
    .map((week) => {
      const cellsHtml = week.cells
        .map((cell) => {
          const ev = cell.evaluation;
          let cls = 'hm-cell';
          let title = `${formatDatePtBr(cell.dateKey, 'long')}`;

          if (cell.isFuture) {
            cls += ' hm-cell--future';
            title += ' · Dia futuro';
          } else if (cell.isBeforeStart) {
            cls += ' hm-cell--empty';
            title += ' · Sem registros ainda';
          } else if (ev) {
            cls += ` hm-cell--${ev.status}`;
            if (ev.shieldProtected) cls += ' hm-cell--shield';
            const scoreTxt = ev.score !== null ? `${ev.score.toFixed(1)} pt` : 'Em andamento';
            title += ` · ${ev.consumedKcal}/${ev.targetKcal} kcal · ${scoreTxt}${ev.shieldProtected ? ' · Protegido por Escudo' : ''}`;
          }

          if (cell.dateKey === selectedDateKey) {
            cls += ' hm-cell--selected';
          }

          return `<button type="button" class="${cls}" ${cell.isFuture ? 'disabled' : ''} data-action="inspect-day" data-slot="${slot}" data-date="${cell.dateKey}" title="${escapeHtml(title)}" aria-label="${escapeHtml(title)}"></button>`;
        })
        .join('');
      return `<div class="heatmap-week">${cellsHtml}</div>`;
    })
    .join('');

  return `
    <section class="glass-card heatmap-card">
      <div class="heatmap-header">
        <div>
          <h3 class="heatmap-title">Consistência de ${escapeHtml(profile.name)} (18 Semanas)</h3>
          <div style="font-size:0.76rem;color:var(--ink-muted);">Toque ou passe o mouse em qualquer quadrado para ver os detalhes</div>
        </div>
        <div class="heatmap-summary tabular-nums">
          <span style="color:var(--status-green-text);">${grid.stats.greenDays} verdes</span>
          <span style="color:var(--status-yellow-text);">${grid.stats.yellowDays} amarelos</span>
          <span style="color:var(--status-red-text);">${grid.stats.redDays} vermelhos</span>
          <span>${grid.stats.totalPoints.toFixed(1)} pts (${grid.stats.consistencyPct}%)</span>
        </div>
      </div>

      <div class="heatmap-scroll">
        <div class="heatmap-wrapper">
          <div class="heatmap-weekdays" aria-hidden="true">
            ${weekdayLabels.map((lbl) => `<span>${lbl}</span>`).join('')}
          </div>
          <div class="heatmap-columns">
            ${weeksHtml}
          </div>
        </div>
      </div>

      <div class="heatmap-legend">
        <div class="heatmap-legend__items">
          <span class="legend-dot"><span class="legend-swatch" style="background:#10B981;"></span> Verde (1.0)</span>
          <span class="legend-dot"><span class="legend-swatch" style="background:#F59E0B;"></span> Amarelo (0.5)</span>
          <span class="legend-dot"><span class="legend-swatch" style="background:#EF4444;"></span> Vermelho (0.0)</span>
          <span class="legend-dot"><span class="legend-swatch" style="background:transparent;border:2px solid #38BDF8;"></span> Escudo usado</span>
        </div>
        <span>${grid.stats.shieldDays > 0 ? `${grid.stats.shieldDays} dia(s) salvos por escudo` : '7 dias sem vermelho = +1 escudo'}</span>
      </div>
    </section>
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

  let bannerHtml = '';
  if (data.isDemoMode) {
    bannerHtml = `
      <div class="glass-card demo-banner">
        <span class="demo-banner__text">Modo Demonstração de 18 semanas ativo. Os registros são de exemplo para visualizar o foguinho animado e os heatmaps.</span>
        <button type="button" class="btn btn--primary btn--sm" data-action="reset-data">Zerar e Começar Nossos Dados Reais</button>
      </div>
    `;
  } else if (!hasData && !ui.demoBannerDismissed) {
    bannerHtml = `
      <div class="glass-card demo-banner">
        <span class="demo-banner__text">Quer ver o foguinho animado em evolução e o heatmap de 18 semanas preenchido?</span>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn btn--primary btn--sm" data-action="load-demo">Ver Demonstração de 18 Semanas</button>
          <button type="button" class="btn btn--glass btn--sm" data-action="dismiss-demo-banner">Dispensar</button>
        </div>
      </div>
    `;
  }

  return `
    ${bannerHtml}

    ${renderFlameShowcaseCard({
      eyebrow: 'SEQUÊNCIA DE DISCIPLINA · CASAL',
      days: history.coupleGreenStreak,
      bestDays: history.coupleBestGreenStreak,
      flameInfo: history.coupleFlameInfo,
      constancyStreak: history.coupleStreak,
      colorMode: ui.colorMode,
      gradPrefix: 'flame_couple'
    })}

    <section class="partners-grid" aria-label="Resumo diário do casal">
      ${renderPartnerOverviewCard('male', data.profiles.male, maleEval, history.male, maleFree, ui.lockedUser, ui.colorMode)}
      ${renderPartnerOverviewCard('female', data.profiles.female, femaleEval, history.female, femaleFree, ui.lockedUser, ui.colorMode)}
    </section>

    <section class="heatmaps-grid" aria-label="Heatmaps de 18 semanas do casal">
      ${renderHeatmapCard('male', data.profiles.male, history.male, todayKey, selectedDateKey)}
      ${renderHeatmapCard('female', data.profiles.female, history.female, todayKey, selectedDateKey)}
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

  const statusPill = getStatusPillInfo(dayEval);
  const shieldPct = Math.round((slotResult.shieldProgress / 7) * 100);

  const mealsHtml =
    dayRecord.meals.length > 0
      ? dayRecord.meals
          .map(
            (m) => `
          <div class="glass-subcard log-item">
            <div class="log-item__left">
              <span class="squircle-badge">${ICONS.meal}</span>
              <div style="min-width:0;">
                <div class="log-item__title">${escapeHtml(m.name)}</div>
                <div class="log-item__meta">${escapeHtml(m.time || 'Hoje')} · Refeição</div>
              </div>
            </div>
            <div class="log-item__right">
              <span class="log-item__kcal tabular-nums">${Number(m.kcal).toLocaleString('pt-BR')} kcal</span>
              ${
                isMine
                  ? `<button type="button" class="btn btn--glass btn--icon" data-action="delete-meal" data-slot="${slot}" data-id="${escapeHtml(m.id)}" title="Remover refeição" aria-label="Remover refeição">${ICONS.trash}</button>`
                  : ''
              }
            </div>
          </div>
        `
          )
          .join('')
      : `<div class="glass-subcard empty-state">${
          isMine
            ? 'Nenhuma refeição registrada neste dia. Use o botão <strong>+</strong> para registrar.'
            : `${escapeHtml(profile.name)} ainda não registrou refeições neste dia.`
        }</div>`;

  const workoutsHtml =
    dayRecord.workouts.length > 0
      ? dayRecord.workouts
          .map(
            (w) => `
          <div class="glass-subcard log-item">
            <div class="log-item__left">
              <span class="squircle-badge">${ICONS.workout}</span>
              <div style="min-width:0;">
                <div class="log-item__title">${escapeHtml(w.label)}</div>
                <div class="log-item__meta">${w.durationMin} min · ${INTENSITY_LABELS[w.intensity] || 'Moderada'} · ${escapeHtml(w.time || 'Hoje')}</div>
              </div>
            </div>
            <div class="log-item__right">
              <span class="log-item__kcal tabular-nums">+${Number(w.kcal).toLocaleString('pt-BR')} kcal</span>
              ${
                isMine
                  ? `<button type="button" class="btn btn--glass btn--icon" data-action="delete-workout" data-slot="${slot}" data-id="${escapeHtml(w.id)}" title="Remover treino" aria-label="Remover treino">${ICONS.trash}</button>`
                  : ''
              }
            </div>
          </div>
        `
          )
          .join('')
      : `<div class="glass-subcard empty-state">${
          dayRecord.isRestDay ? 'Dia marcado como Descanso Programado.' : 'Nenhum treino registrado neste dia.'
        }</div>`;

  return `
    <section class="glass-card profile-header-card">
      <div class="partner-card__identity">
        <span class="squircle-badge squircle-badge--lg">${ICONS.user}</span>
        <div>
          <h2 class="partner-name" style="font-size:1.38rem;">${escapeHtml(profile.name)}</h2>
          <div class="partner-sub">
            ${slot === 'male' ? 'Aba Masculina · Azul marcante' : 'Aba Feminina · Lavanda leve e suave'} · ${escapeHtml(dayEval.reason)}
          </div>
        </div>
      </div>

      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
        <span class="pill-badge ${statusPill.cls}">${statusPill.text}</span>
        ${dayRecord.usedFreeMeal ? `<span class="pill-badge pill-badge--yellow">Refeição livre ativa</span>` : ''}
        ${dayRecord.isRestDay ? `<span class="pill-badge pill-badge--green">Descanso programado</span>` : ''}
        ${
          isMine
            ? `<button type="button" class="btn btn--glass btn--sm" data-action="open-settings">${ICONS.settings} Configurações</button>`
            : `<span class="pill-badge pill-badge--neutral">${ICONS.lock} Somente leitura</span>`
        }
      </div>
    </section>

    ${renderFlameShowcaseCard({
      eyebrow: `SEQUÊNCIA DE DISCIPLINA · ${profile.name.toUpperCase()}`,
      days: slotResult.greenStreak,
      bestDays: slotResult.bestGreenStreak,
      flameInfo: slotResult.flameInfo,
      constancyStreak: slotResult.streak,
      colorMode: ui.colorMode,
      gradPrefix: `flame_${slot}`
    })}

    <div class="profile-layout">
      <div style="display:flex;flex-direction:column;gap:16px;">
        <section class="glass-card partner-card">
          <div class="partner-card__gauge-row">
            ${renderCalorieRing(dayEval.consumedKcal, dayEval.targetKcal, dayEval.status, true)}
            <div class="partner-kcal-stats">
              <div class="kcal-main tabular-nums">${dayEval.consumedKcal.toLocaleString('pt-BR')} / ${dayEval.targetKcal.toLocaleString('pt-BR')} kcal</div>
              <div class="kcal-target tabular-nums">
                Restante: <strong>${Math.max(0, dayEval.targetKcal - dayEval.consumedKcal).toLocaleString('pt-BR')} kcal</strong>
              </div>
              <div class="kcal-range tabular-nums">
                Faixa conforme (±${profile.toleranceValue}${profile.toleranceMode === 'percent' ? '%' : ' kcal'}): ${dayEval.minAccepted.toLocaleString('pt-BR')} – ${dayEval.maxAccepted.toLocaleString('pt-BR')} kcal
              </div>
              ${renderToleranceBar(dayEval)}
            </div>
          </div>

          <div class="metabolic-grid">
            <div class="glass-subcard mini-stat">
              <span class="mini-stat__label">TMB (Mifflin-St Jeor)</span>
              <span class="mini-stat__val tabular-nums">${dayEval.bmr} kcal</span>
            </div>
            <div class="glass-subcard mini-stat">
              <span class="mini-stat__label">Gasto Base</span>
              <span class="mini-stat__val tabular-nums">${dayEval.baseMaintenance} kcal</span>
            </div>
            <div class="glass-subcard mini-stat">
              <span class="mini-stat__label">Meta Base Recomp</span>
              <span class="mini-stat__val tabular-nums">${dayEval.baseGoal} kcal</span>
            </div>
            <div class="glass-subcard mini-stat">
              <span class="mini-stat__label">Bônus de Treino</span>
              <span class="mini-stat__val tabular-nums">+${dayEval.workoutKcal} kcal</span>
            </div>
            <div class="glass-subcard mini-stat">
              <span class="mini-stat__label">Refeições Livres</span>
              <span class="mini-stat__val tabular-nums">${freeInfo.remainingCount} de ${freeInfo.quota} restantes</span>
            </div>
            <div class="glass-subcard mini-stat">
              <span class="mini-stat__label">Escudos (${slotResult.shieldProgress}/7)</span>
              <span class="mini-stat__val tabular-nums">${slotResult.shields}/${slotResult.maxShields}</span>
              <div class="shield-progress-track"><div class="shield-progress-fill" style="width:${shieldPct}%;"></div></div>
            </div>
          </div>
        </section>

        ${renderHeatmapCard(slot, profile, slotResult, todayKey, selectedDateKey)}
      </div>

      <section class="glass-card partner-card">
        <div class="log-section-header">
          <h3 class="heatmap-title">Refeições de ${formatDatePtBr(selectedDateKey, 'short')}</h3>
          ${isMine ? `<button type="button" class="btn btn--primary btn--sm" data-action="open-meal">+ Refeição</button>` : ''}
        </div>
        <div class="log-list">${mealsHtml}</div>

        <div class="log-section-header" style="margin-top:12px;">
          <h3 class="heatmap-title">Treinos de ${formatDatePtBr(selectedDateKey, 'short')}</h3>
          ${isMine ? `<button type="button" class="btn btn--glass btn--sm" data-action="open-workout">+ Treino</button>` : ''}
        </div>
        <div class="log-list">${workoutsHtml}</div>
      </section>
    </div>
  `;
}
