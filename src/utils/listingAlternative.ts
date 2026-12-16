// DMCA is the catalogue's existing status for takedowns such as Tachiyomi.
// Temporary holds and suspensions are not retirements.
export function canSuggestAlternative(status: unknown) {
  return typeof status === 'string' && ['discontinued', 'archived', 'abandoned', 'dead', 'dmca'].includes(status);
}

export function alternativeId(status: unknown, ownId: string | undefined, value: unknown) {
  return canSuggestAlternative(status) ? selectedAlternativeId(ownId, value) : undefined;
}

export function selectedAlternativeId(ownId: string | undefined, value: unknown) {
  return typeof value === 'string' &&
    /^[\w-]{1,64}$/.test(value) && value !== ownId ? value : undefined;
}

export function isActive(status: unknown) {
  return !status || status === 'active';
}

export function activeAlternative<T extends { id: string; devStatus?: string }>(
  id: string | undefined, target: T | null,
) {
  return id && target?.id === id && isActive(target.devStatus) ? target : undefined;
}
