import { expect, it } from 'vitest';
import { searchText, titleRank } from './searchRank';

it.each(['Mihon', 'Tachiyomi'])('prioritizes %s before result limits', name => {
  const q = searchText('  ' + name.toUpperCase() + ' ');
  const tags = Array.from({ length: 15 }, (_, i) => 'Fork ' + i);
  const results = [...tags, 'My ' + name, name + ' Beta', name];
  results.sort((a, b) => titleRank(a, q) - titleRank(b, q));
  expect(results.slice(0, 3)).toEqual([name, name + ' Beta', 'My ' + name]);
  expect(results.slice(3)).toEqual(tags);
});
