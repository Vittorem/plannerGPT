const rtf = new Intl.RelativeTimeFormat('es', { numeric: 'auto' });

const DIVISIONS = [
  { amount: 60, unit: 'second' },
  { amount: 60, unit: 'minute' },
  { amount: 24, unit: 'hour' },
  { amount: 7, unit: 'day' },
  { amount: 4.34524, unit: 'week' },
  { amount: 12, unit: 'month' },
  { amount: Number.POSITIVE_INFINITY, unit: 'year' }
];

const ON_HOLD_MONTH_LABELS = [
  'ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN',
  'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'
];

export function formatRelativeTime(timestamp) {
  if (!timestamp) return 'hace instantes';
  const now = Date.now();
  let duration = (timestamp - now) / 1000;

  for (const division of DIVISIONS) {
    if (Math.abs(duration) < division.amount) {
      return rtf.format(Math.round(duration), division.unit);
    }
    duration /= division.amount;
  }
  return rtf.format(0, 'second');
}

export function formatDateTime(timestamp) {
  const date = new Date(timestamp ?? Date.now());
  return new Intl.DateTimeFormat('es', {
    dateStyle: 'medium',
    timeStyle: 'short'
  }).format(date);
}

export function formatDate(timestamp) {
  const date = new Date(timestamp ?? Date.now());
  return new Intl.DateTimeFormat('es', {
    dateStyle: 'medium'
  }).format(date);
}

/**
 * Formatea un timestamp de On Hold como "DD/MES/YYYY".
 * Centralizado para evitar duplicación entre uiService y eventController.
 */
export function formatOnHoldTimestamp(timestamp) {
  if (!timestamp) return '';
  const date = new Date(Number(timestamp));
  if (Number.isNaN(date.getTime())) return '';
  const day = String(date.getDate()).padStart(2, '0');
  const month = ON_HOLD_MONTH_LABELS[date.getMonth()] ?? '';
  const year = date.getFullYear();
  return month ? `${day}/${month}/${year}` : `${day}/${year}`;
}
