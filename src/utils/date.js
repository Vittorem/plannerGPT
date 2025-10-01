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
