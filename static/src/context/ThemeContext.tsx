/**
 * Theme: dark (default), light, or system (follows the OS). The choice is saved in localStorage and applied
 * by an inline script in index.html BEFORE React renders, so there is no flash of the wrong theme.
 * The former "executive" theme is read as dark, so saved preferences keep working.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, ReactNode } from 'react';

export type ThemeMode = 'dark' | 'light' | 'system';
export type ResolvedTheme = 'dark' | 'light';

interface ThemeContextValue { theme: ThemeMode; resolved: ResolvedTheme; setTheme: (theme: ThemeMode) => void }

const ThemeContext = createContext<ThemeContextValue | null>(null);
export const THEME_STORAGE_KEY = 'datatrust-theme';
const BG: Record<ResolvedTheme, string> = { dark: '#070B14', light: '#F4F6FA' };

const readSaved = (): ThemeMode => {
  try {
    const v = localStorage.getItem(THEME_STORAGE_KEY);
    if (v === 'light' || v === 'dark' || v === 'system') return v;
  } catch { /* storage unavailable */ }
  return 'dark';
};
const systemPrefersLight = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-color-scheme: light)').matches;

export const ThemeProvider = ({ children }: { children: ReactNode }) => {
  const [theme, setThemeState] = useState<ThemeMode>(readSaved);
  const [sysLight, setSysLight] = useState(systemPrefersLight);
  const resolved: ResolvedTheme = theme === 'system' ? (sysLight ? 'light' : 'dark') : theme;

  useEffect(() => {
    if (theme !== 'system' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: light)');
    const on = () => setSysLight(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [theme]);

  useEffect(() => {
    const html = document.documentElement;
    html.classList.remove('dark', 'light', 'executive');
    html.classList.add(resolved);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BG[resolved]);
  }, [resolved]);

  const setTheme = useCallback((t: ThemeMode) => {
    setThemeState(t);
    try { localStorage.setItem(THEME_STORAGE_KEY, t); } catch { /* ignore */ }
  }, []);

  const value = useMemo(() => ({ theme, resolved, setTheme }), [theme, resolved, setTheme]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

export const useTheme = () => {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
  return ctx;
};
