export function formatRating(value: unknown, fallback = 5): string {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return fallback.toFixed(1);
  return Math.min(5, Math.max(0, num)).toFixed(1);
}

export function formatCurrencyKsh(value: unknown): string {
  const num = Number(value);
  const safe = Number.isFinite(num) ? Math.round(num) : 0;
  return `KSh ${safe.toLocaleString('en-KE')}`;
}

export function formatDateTimeSafe(iso: unknown, fallback = 'Recent'): string {
  if (typeof iso !== 'string' || !iso.trim()) return fallback;
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return fallback;
  return dt.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatTimeSafe(iso: unknown, fallback = ''): string {
  if (typeof iso !== 'string' || !iso.trim()) return fallback;
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return fallback;
  return dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}
