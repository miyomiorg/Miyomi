export function searchText(value: string) {
  return value.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');
}

// Lower scores come first. Leave equally relevant results in browse order.
export function titleRank(name: string, query: string) {
  const title = searchText(name);
  if (title === query) return 0;
  if (title.startsWith(query)) return 1;
  if (title.split(/[\s._/-]+/).some(word => word.startsWith(query))) return 2;
  return title.includes(query) ? 3 : 4;
}
