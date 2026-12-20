import { settings } from '../db/schema.ts';
import type { createDb } from './db.ts';
import { readingMinutes } from './text.ts';

// Private metadata stored alongside author profiles. Only a content save
// can overwrite an estimate, even if a legacy backfill is still running.
export const readingPrefix = 'blog-minutes:';

export function readingRecord(id: string, content: string) {
  return { key: readingPrefix + id, value: readingMinutes(content), isSensitive: true };
}

export function saveReadingTime(db: ReturnType<typeof createDb>, id: string, content: string) {
  const record = readingRecord(id, content);
  return db.insert(settings).values(record).onConflictDoUpdate({
    target: settings.key, set: { value: record.value, isSensitive: true },
  });
}
