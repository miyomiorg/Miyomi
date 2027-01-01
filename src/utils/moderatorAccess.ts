type Resource = { key: string; label: string; path: string; hint?: string; readOnly?: boolean; noDelete?: boolean };

export const moderatorResources: Resource[] = [
  { key: 'apps', path: 'apps', label: 'Apps & compatibility groups', hint: 'Includes manual gallery edits.' },
  { key: 'screenshots', path: 'apps/screenshots', label: 'Screenshot review', noDelete: true, hint: 'Write allows scans and publishing screenshots from the queue.' },
  { key: 'extensions', path: 'extensions', label: 'Extensions' },
  { key: 'guides', path: 'guides', label: 'Guides' },
  { key: 'blog_posts', path: 'blog-posts', label: 'Blog posts' },
  { key: 'faqs', path: 'faqs', label: 'FAQs' },
  { key: 'contributors', path: 'contributors', label: 'Contributors', noDelete: true },
  { key: 'comments', path: 'comments', label: 'Comments', hint: 'Write allows approval, rejection and dismissing reports. Only admins can block readers.' },
  { key: 'reports', path: 'reports', label: 'Listing reports' },
  { key: 'likes', path: 'ratings', label: 'Community Ratings', readOnly: true },
  { key: 'submissions', path: 'submissions', label: 'App and extension submissions' },
  { key: 'edit_suggestions', path: 'edit-suggestions', label: 'App and extension edits' },
  { key: 'guide_submissions', path: 'guide-submissions', label: 'Community guides' },
  { key: 'feedbacks', path: 'feedbacks', label: 'Feedback' },
  { key: 'notices', path: 'notices', label: 'Notices' },
  { key: 'donations', path: 'donations', label: 'Donations' },
  { key: 'themes', path: 'themes', label: 'Themes' },
];

type Grant = { resource: string; can_read: boolean; can_write: boolean; can_delete: boolean };

export function moderatorGrant(rows: readonly Grant[], resource: string): Grant | undefined {
  const explicit = rows.find(row => row.resource === resource);
  if (explicit) return explicit;
  // Preserve existing moderators' effective access until the first explicit save.
  if (resource === 'comments') {
    const reports = rows.find(row => row.resource === 'reports');
    if (reports) return { resource, can_read: reports.can_read, can_write: reports.can_write,
      can_delete: reports.can_write && reports.can_delete };
  }
  if (resource === 'screenshots' && rows.some(row => row.resource === 'apps' && row.can_write)) {
    return { resource, can_read: true, can_write: true, can_delete: false };
  }
}
