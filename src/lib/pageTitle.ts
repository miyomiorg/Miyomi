import { SITE_NAME } from '../config/site.ts';

const pages = new Map([
  ['/submit', 'Contribute'], ['/privacy', 'Privacy Policy'],
  ['/software', 'Software'], ['/extensions', 'Extensions'], ['/guides', 'Guides'],
  ['/blog', 'Blog'], ['/search', 'Search'], ['/faq', 'FAQ'], ['/about', 'About'],
  ['/privacy-policy', 'Privacy Policy'], ['/contribute', 'Contribute'],
  ['/donate', 'Donate'], ['/submit-guide', 'Submit a Guide'], ['/unauthorized', 'Unauthorized'],
]);

export const notFoundTitle = `Page Not Found - ${SITE_NAME}`;

export function routeTitle(pathname: string) {
  const path = pathname.toLowerCase().replace(/\/+$/, '') || '/';
  if (path === '/') return `${SITE_NAME} - Apps, Extensions, Guides & Anime/Manga Resources`;
  const [, section, item, id, action] = path.split('/');
  if (section === 'admin') {
    const label = item ? item.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase()) : 'Sign In';
    const singular = new Map([['apps', 'App'], ['extensions', 'Extension'], ['guides', 'Guide'],
      ['blog-posts', 'Blog Post'], ['faqs', 'FAQ'], ['submissions', 'Submission'], ['edit-suggestions', 'Edit Suggestion']]);
    const prefix = action === 'edit' ? 'Edit' : id === 'new' ? 'New' : id ? 'Review' : '';
    return `${[prefix, prefix ? singular.get(item) || label : label].filter(Boolean).join(' ')} - ${SITE_NAME} Admin`;
  }
  const label = pages.get(path);
  return label ? `${label} - ${SITE_NAME}` : notFoundTitle;
}

export type DetailKind = 'software' | 'extensions' | 'guides' | 'blog';

export function detailTitle(kind: DetailKind, name?: string, custom?: string | null) {
  if (custom?.trim()) return custom.trim();
  if (!name) return notFoundTitle;
  switch (kind) {
    case 'software': return `${name} - ${SITE_NAME}`;
    case 'extensions': return `${name} Extension - ${SITE_NAME}`;
    case 'guides': return `${name} - ${SITE_NAME} Guide`;
    case 'blog': return `${name} - ${SITE_NAME} Blog`;
  }
}
