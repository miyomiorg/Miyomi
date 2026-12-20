export type Screenshot = { id: string; alt?: string };
export const maxScreens = 3;
export const maxThumbBytes = 32 * 1024;
export const maxFullBytes = 512 * 1024;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

// Only internal keys are persisted. Never render an imported URL from metadata.
export function readScreens(value: unknown): Screenshot[] | undefined {
  if (!Array.isArray(value) || value.length > maxScreens) return;
  const result: Screenshot[] = [];
  for (const row of value) {
    if (!row || typeof row.id !== 'string' || !uuid.test(row.id) ||
        result.some(item => item.id === row.id) ||
        (row.alt != null && (typeof row.alt !== 'string' || row.alt.length > 140))) return;
    result.push(row.alt?.trim() ? { id: row.id, alt: row.alt.trim() } : { id: row.id });
  }
  return result;
}

export function screenKey(id: string, thumb = false) {
  return 'apps/screens/' + id + (thumb ? '-thumb.webp' : '.webp');
}

export function screenUrl(id: string, thumb = false) {
  return 'https://cdn.miyomi.app/' + screenKey(id, thumb);
}
