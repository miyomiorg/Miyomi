import { createContext, useContext, useEffect, useLayoutEffect, useState, useMemo, useCallback, useRef, type PropsWithChildren } from 'react';
import { themesApi, adminThemesApi } from '@/services/api';
import type { Tables, Json } from '@/types/db';

// ── Types ──────────────────────────────────────────────────────────
export type ThemeMode = 'auto' | 'manual' | 'off';

export interface ParticleConfig {
    type: 'snow' | 'sakura' | 'leaves' | 'rain' | 'none';
    count: number;
    speed: [number, number];
    wind: [number, number];
    colors: string[];
    lowPower?: { count: number };
}

export interface ThemeAssets {
    logo?: string;
    homeAvatar?: string;
    previewImage?: string;
}

export interface ThemeCssVariables {
    [key: string]: string | { [key: string]: string };
}

export interface ThemeRecord {
    id: string;
    name: string;
    slug: string;
    is_active: boolean;
    is_seasonal: boolean;
    active_from: string | null;
    active_to: string | null;
    css_variables: ThemeCssVariables | null;
    particle_config: ParticleConfig | null;
    assets: ThemeAssets | null;
    preview_image: string | null;
    created_at: string;
    updated_at: string;
}

export interface ThemeEngineState {
    themes: ThemeRecord[];
    activeTheme: ThemeRecord | null;
    themeMode: ThemeMode;
    isLoading: boolean;
    particleConfig: ParticleConfig | null;
    themeAssets: ThemeAssets | null;
    activateTheme: (themeId: string) => Promise<void>;
    deactivateTheme: (themeId: string) => Promise<void>;
    setThemeMode: (mode: ThemeMode) => Promise<void>;
    refetch: () => Promise<void>;
}

// ── Storage keys ───────────────────────────────────────────────────
// Seasonal-theme mode (auto | manual | off). Must NOT share a key with the
// light/dark color mode ('miyomi-theme-mode'), whose values differ.
const THEME_MODE_KEY = 'miyomi-seasonal-mode';
const SEASONAL_MODES = ['auto', 'manual', 'off'] as const;
const ACTIVE_THEME_KEY = 'miyomi-active-theme-slug';

function parseJsonField<T>(val: Json | null | undefined, fallback: T): T {
    if (val === null || val === undefined) return fallback;
    if (typeof val === 'object') return val as unknown as T;
    if (typeof val === 'string') {
        try { return JSON.parse(val); } catch { return fallback; }
    }
    return fallback;
}

export function mapTableToTheme(row: Partial<Tables<'themes'>> & Pick<Tables<'themes'>, 'id' | 'name' | 'slug' | 'is_active' | 'is_seasonal'>): ThemeRecord {
    return {
        id: row.id,
        name: row.name,
        slug: row.slug,
        is_active: row.is_active,
        is_seasonal: row.is_seasonal,
        active_from: row.active_from ?? null,
        active_to: row.active_to ?? null,
        css_variables: parseJsonField<ThemeCssVariables | null>(row.css_variables, null),
        particle_config: parseJsonField<ParticleConfig | null>(row.particle_config, null),
        assets: parseJsonField<ThemeAssets | null>(row.assets, null),
        preview_image: (row as any).preview_image ?? null,
        created_at: row.created_at ?? '',
        updated_at: row.updated_at ?? '',
    };
}

// ── Resolve active theme ───────────────────────────────────────────
function resolveActiveTheme(themes: ThemeRecord[], mode: ThemeMode): ThemeRecord | null {
    if (mode === 'off') return null;

    const explicitlyActive = themes.find(t => t.is_active);
    if (explicitlyActive) return explicitlyActive;

    if (mode === 'auto') {
        const seasonalMatch = themes.find(
            t => t.is_seasonal
        );
        return seasonalMatch ?? null;
    }

    return null;
}

// ── Hook ───────────────────────────────────────────────────────────
export function useThemeEngine(colorMode: 'light' | 'dark' = 'light'): ThemeEngineState {
    const [themes, setThemes] = useState<ThemeRecord[]>([]);
    const [themeMode, setThemeModeState] = useState<ThemeMode>(() => {
        try {
            const stored = localStorage.getItem(THEME_MODE_KEY);
            return (SEASONAL_MODES as readonly string[]).includes(stored ?? '') ? (stored as ThemeMode) : 'auto';
        } catch { return 'auto'; }
    });
    const [isLoading, setIsLoading] = useState(true);
    const prevAppliedVarsRef = useRef<string[]>([]);
    const prevThemeSlug = useRef<string | null>(null);

    const fetchThemes = useCallback(async () => {
        try {
            const data = await themesApi.list();
            setThemes(data.map(mapTableToTheme));
        } catch (err) {
            console.warn('[ThemeEngine] Could not load the published theme:', err);
            setThemes([]);
        } finally {
            setIsLoading(false);
        }
    }, []);

    useEffect(() => { fetchThemes(); }, [fetchThemes]);

    const activeTheme = useMemo(
        () => resolveActiveTheme(themes, themeMode),
        [themes, themeMode]
    );

    const particleConfig = useMemo(
        () => activeTheme?.particle_config ?? null,
        [activeTheme]
    );

    const themeAssets = useMemo(
        () => activeTheme?.assets ?? null,
        [activeTheme]
    );

    // Layout effect: must land in the same commit/paint as ThemeProvider's
    // light/dark class swap, or variable-driven colors lag behind the rest.
    useLayoutEffect(() => {
        const root = document.documentElement;

        // Let first-paint colors stand until the theme list arrives, unless
        // the user has already switched away from the cached color mode.
        if (isLoading && !themes.length && root.dataset.themeBootstrapMode === colorMode) return;
        if (root.dataset.themeBootstrapKeys) {
            const keys: string[] = JSON.parse(root.dataset.themeBootstrapKeys);
            keys.forEach(key => root.style.removeProperty(key));
            delete root.dataset.themeBootstrapKeys;
            delete root.dataset.themeBootstrapMode;
        }

        if (prevThemeSlug.current) root.classList.remove(prevThemeSlug.current);
        prevThemeSlug.current = null;

        prevAppliedVarsRef.current.forEach(key => root.style.removeProperty(key));
        prevAppliedVarsRef.current = [];

        if (activeTheme) {
            root.classList.add(activeTheme.slug);
            prevThemeSlug.current = activeTheme.slug;

            if (activeTheme.css_variables) {
                const vars = activeTheme.css_variables;
                const targetVars = (vars as any)[colorMode] || vars;
                const appliedKeys: string[] = [];

                Object.entries(targetVars).forEach(([key, value]) => {
                    if (typeof value === 'string') {
                        const prop = key.startsWith('--') ? key : `--${key}`;
                        root.style.setProperty(prop, value);
                        appliedKeys.push(prop);
                    }
                });
                prevAppliedVarsRef.current = appliedKeys;
            }

            try {
                localStorage.setItem(ACTIVE_THEME_KEY, activeTheme.slug);
                if (activeTheme.css_variables) {
                    localStorage.setItem('miyomi-theme-cache', JSON.stringify(activeTheme.css_variables));
                } else {
                    localStorage.removeItem('miyomi-theme-cache');
                }
            } catch { }
        } else {
            try {
                localStorage.removeItem(ACTIVE_THEME_KEY);
                localStorage.removeItem('miyomi-theme-cache');
            } catch { }
        }
    }, [activeTheme, themes.length, colorMode, isLoading]);

    const activateTheme = useCallback(async (themeId: string) => {
        setIsLoading(true);
        try {
            await adminThemesApi.activate(themeId);
            await fetchThemes();
        } finally { setIsLoading(false); }
    }, [fetchThemes]);

    const deactivateTheme = useCallback(async (themeId: string) => {
        setIsLoading(true);
        try {
            await adminThemesApi.update(themeId, { isActive: false });
            await fetchThemes();
        } finally { setIsLoading(false); }
    }, [fetchThemes]);

    const setThemeMode = useCallback(async (mode: ThemeMode) => {
        setThemeModeState(mode);
        try { localStorage.setItem(THEME_MODE_KEY, mode); } catch { }
    }, []);

    return {
        themes,
        activeTheme,
        themeMode,
        isLoading,
        particleConfig,
        themeAssets,
        activateTheme,
        deactivateTheme,
        setThemeMode,
        refetch: fetchThemes,
    };
}

// ── Context ────────────────────────────────────────────────────────
const ThemeEngineContext = createContext<ThemeEngineState | null>(null);

export { ThemeEngineContext };

export function useThemeEngineContext(): ThemeEngineState {
    const ctx = useContext(ThemeEngineContext);
    if (!ctx) {
        throw new Error('useThemeEngineContext must be used within a ThemeEngineProvider');
    }
    return ctx;
}
