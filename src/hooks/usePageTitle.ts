import { useLayoutEffect } from 'react';
import { matchPath, useLocation } from 'react-router-dom';
import { detailTitle, routeTitle, type DetailKind } from '../lib/pageTitle';

const details: DetailKind[] = ['software', 'extensions', 'guides', 'blog'];

export function useRouteTitle() {
  const { pathname } = useLocation();
  useLayoutEffect(() => {
    // Detail pages own their title, including cache hits on back/forward.
    if (details.some(kind => matchPath(`/${kind}/:slug`, pathname))) return;
    document.title = routeTitle(pathname);
  }, [pathname]);
}

export function useDetailTitle(kind: DetailKind, loading: boolean, name?: string, custom?: string | null, error?: Error | null) {
  const { key } = useLocation();
  useLayoutEffect(() => {
    // Keep the Worker's title during the initial request.
    if (loading && key === 'default') return;
    document.title = loading ? routeTitle('/' + kind)
      : error ? 'Unable to Load Page - Miyomi' : detailTitle(kind, name, custom);
  }, [kind, loading, name, custom, error, key]);
}
