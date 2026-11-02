// SQLite returns UTC timestamps without a zone ("2026-11-02 08:15:00").
const parse = (s) => new Date(s.includes('T') ? s : s.replace(' ', 'T') + 'Z');

export function timeAgo(s) {
  const secs = Math.round((Date.now() - parse(s).getTime()) / 1000);
  if (secs < 60) return 'just now';
  const mins = Math.round(secs / 60);
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} h ago`;
  const days = Math.round(hrs / 24);
  if (days < 7) return `${days} d ago`;
  return formatDate(s);
}

export const formatDate = (s) =>
  parse(s).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' });

export function formatBytes(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export const initials = (name = '') =>
  name.split(' ').filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('');
