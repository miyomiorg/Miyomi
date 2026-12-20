import { useState, useEffect, useRef, useCallback } from 'react';
import { CacheManager, CACHE_INVALIDATED } from '../utils/cache';

interface CacheOptions<T> {
    ttl?: number;
    /** Maximum age of a cached result that can be shown during refresh. */
    staleTtl?: number;
    initialData?: T;
    refreshOnExpiry?: boolean;
    /** Skip fetching until the consumer actually needs the data. */
    enabled?: boolean;
}

// Share simultaneous mounts (including StrictMode's effect replay).
const pending = new Map<string, Promise<unknown>>();

function loadShared<T>(key: string, load: () => Promise<T>): Promise<T> {
    const revision = CacheManager.revision;
    const pendingKey = `${revision}:${key}`;
    let task = pending.get(pendingKey) as Promise<T> | undefined;
    if (!task) {
        task = Promise.resolve().then(load).then(data => {
            // Refresh the timestamp even when the response is unchanged.
            if (revision === CacheManager.revision) CacheManager.set(key, data);
            return data;
        }).finally(() => pending.delete(pendingKey));
        pending.set(pendingKey, task);
    }
    return task;
}

// Start the same request as the hook while its route chunk is in flight.
// A failed preload must never trigger the lazy chunk reload recovery.
export function cachedList<T>(key: string, load: () => Promise<T>, options: CacheOptions<T>) {
    return {
        preload() {
            if (CacheManager.get(key, options.ttl, options.staleTtl) === null) {
                void loadShared(key, load).catch(() => { /* The mounted hook handles retry and errors. */ });
            }
        },
        useList(enabled?: boolean) {
            return useDataCache(key, load, { ...options, enabled });
        },
    };
}

export function useDataCache<T>(key: string, fetcher: () => Promise<T>, options: CacheOptions<T> = {}) {
    const { ttl, staleTtl, refreshOnExpiry = false, enabled = true } = options;
    const fetcherRef = useRef(fetcher);
    fetcherRef.current = fetcher;
    const generation = useRef(0);
    const [state, setState] = useState(() => {
        const data = CacheManager.get<T>(key, staleTtl ?? ttl) ?? options.initialData ?? null;
        return { key, data, loading: enabled && data === null, error: null as Error | null };
    });

    const fetchData = useCallback(async () => {
        const current = ++generation.current;
        setState(s => ({ key, data: s.key === key ? s.data : null, loading: s.key !== key || s.data === null, error: null }));
        try {
            const data = await loadShared(key, fetcherRef.current);
            if (current === generation.current) setState({ key, data, loading: false, error: null });
        } catch (err) {
            if (current === generation.current) {
                setState(s => ({ ...s, loading: false, error: err instanceof Error ? err : new Error('Unknown error') }));
            }
        }
    }, [key]);

    useEffect(() => {
        if (!enabled) return;
        const cached = CacheManager.get<T>(key, ttl, staleTtl);
        if (cached !== null) {
            setState({ key, data: cached, loading: false, error: null });
        } else {
            void fetchData();
        }
        // Prevent late responses for a previous key/unmounted hook from winning.
        return () => { generation.current++; };
    }, [key, ttl, staleTtl, fetchData, enabled]);

    useEffect(() => {
        if (!enabled) return;
        const refresh = () => { void fetchData(); };
        const check = () => {
            if (document.visibilityState !== 'hidden' && CacheManager.get(key, ttl, staleTtl) === null) refresh();
        };
        window.addEventListener(CACHE_INVALIDATED, refresh);
        window.addEventListener('focus', check);
        document.addEventListener('visibilitychange', check);
        const timer = refreshOnExpiry && ttl ? window.setInterval(check, ttl) : undefined;
        return () => {
            window.removeEventListener(CACHE_INVALIDATED, refresh);
            window.removeEventListener('focus', check);
            document.removeEventListener('visibilitychange', check);
            window.clearInterval(timer);
        };
    }, [key, ttl, staleTtl, refreshOnExpiry, fetchData, enabled]);

    return {
        data: state.key === key ? state.data : null,
        loading: enabled && (state.key !== key || state.loading),
        error: state.key === key ? state.error : null,
        refetch: fetchData,
    };
}
