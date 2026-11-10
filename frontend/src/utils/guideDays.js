/** Calendar days, including days without fixtures, starting at the viewer's today. */
export function guideDays(today, counts) {
  const last = Object.keys(counts).filter(key => key >= today).sort().at(-1) || today;
  const start = Date.parse(`${today}T12:00:00Z`);
  const length = Math.max(7, Math.ceil((Math.round((Date.parse(`${last}T12:00:00Z`) - start) / 86400000) + 1) / 7) * 7);
  return Array.from({ length }, (_, i) => {
    const key = new Date(start + i * 86400000).toISOString().slice(0, 10);
    return { key, count: counts[key] || 0 };
  });
}
