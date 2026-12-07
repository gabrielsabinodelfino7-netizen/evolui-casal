/**
 * Pure local date, formatting, and escaping helpers.
 * Never uses Date.prototype.toISOString() for date keys to avoid UTC-offset day shifts.
 */

const PT_MONTHS_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const PT_MONTHS_LONG = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'
];
const PT_WEEKDAYS_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const PT_WEEKDAYS_LONG = [
  'Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira',
  'Quinta-feira', 'Sexta-feira', 'Sábado'
];

export function pad2(num) {
  return String(num).padStart(2, '0');
}

export function getLocalDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = pad2(date.getMonth() + 1);
  const day = pad2(date.getDate());
  return `${year}-${month}-${day}`;
}

export function parseLocalDateKey(dateKey) {
  const [year, month, day] = String(dateKey).split('-').map(Number);
  return new Date(year, (month || 1) - 1, day || 1, 12, 0, 0, 0);
}

export function addDays(dateKey, deltaDays) {
  const d = parseLocalDateKey(dateKey);
  d.setDate(d.getDate() + deltaDays);
  return getLocalDateKey(d);
}

/**
 * Returns Monday's YYYY-MM-DD key for the week containing dateKey.
 */
export function getMondayKey(dateKey) {
  const d = parseLocalDateKey(dateKey);
  const dayOfWeek = d.getDay(); // 0=Sun .. 6=Sat
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  d.setDate(d.getDate() + diffToMonday);
  return getLocalDateKey(d);
}

export function getWeekDateKeys(dateKey) {
  const monday = getMondayKey(dateKey);
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

export function formatDatePtBr(dateKey, style = 'short') {
  const d = parseLocalDateKey(dateKey);
  const day = d.getDate();
  const monthIdx = d.getMonth();
  const weekdayIdx = d.getDay();

  if (style === 'weekday') {
    return PT_WEEKDAYS_LONG[weekdayIdx];
  }
  if (style === 'long') {
    return `${day} de ${PT_MONTHS_LONG[monthIdx]} de ${d.getFullYear()}`;
  }
  return `${PT_WEEKDAYS_SHORT[weekdayIdx]}, ${day} de ${PT_MONTHS_SHORT[monthIdx]}`;
}

export function formatTimeNow(date = new Date()) {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export function uid(prefix = 'id') {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function clamp(num, min, max) {
  return Math.min(max, Math.max(min, num));
}
