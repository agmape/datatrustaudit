import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useLocation, useNavigate, useNavigationType, useSearchParams } from 'react-router-dom';

/** The four report destinations. Each one lives in the URL (?area=…), so reload, share and Back work. */
export const AREAS = ['resumo', 'plano', 'privacidade', 'evidencias'] as const;
export type Area = typeof AREAS[number];

/** Evidence sub-sections (?secao=…). */
export const SECTIONS = ['achados', 'ferramentas', 'eventos', 'cookies', 'rede', 'linha-do-tempo', 'registros', 'paginas', 'metodologia'] as const;
export type Section = typeof SECTIONS[number];

// every query key the report owns; anything else in the URL is left untouched
const REPORT_KEYS = ['area', 'secao', 'achado', 'problema', 'ferramenta', 'pagina', 'estado', 'busca', 'item'];

export interface NavState { from?: Area }

export function useReportNav() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const loc = useLocation();
  const raw = params.get('area');
  const area: Area = (AREAS as readonly string[]).includes(raw || '') ? (raw as Area) : 'resumo';
  const secRaw = params.get('secao');
  const section: Section = (SECTIONS as readonly string[]).includes(secRaw || '') ? (secRaw as Section) : 'achados';

  const build = useCallback((next: Record<string, string | null | undefined>, keepFilters: boolean) => {
    const p = new URLSearchParams(params);
    if (!keepFilters) REPORT_KEYS.forEach((k) => p.delete(k));
    for (const [k, v] of Object.entries(next)) { if (v == null || v === '') p.delete(k); else p.set(k, v); }
    if (p.get('area') === 'resumo') p.delete('area');   // canonical: the summary is the default
    const s = p.toString();
    return s ? `?${s}` : '';
  }, [params]);

  /** New history entry: changing area, or jumping to a piece of evidence. */
  const go = useCallback((to: Area, extra: Record<string, string | null> = {}, opts: { from?: Area } = {}) => {
    navigate({ pathname: loc.pathname, search: build({ area: to, ...extra }, false) }, { state: opts.from ? { from: opts.from } : null });
  }, [navigate, loc.pathname, build]);

  /** Same history entry: filters, expanded item. Keeps Back meaningful. */
  const set = useCallback((next: Record<string, string | null>) => {
    navigate({ pathname: loc.pathname, search: build(next, true) }, { replace: true, state: loc.state });
  }, [navigate, loc.pathname, loc.state, build]);

  const from = (loc.state as NavState | null)?.from;
  return useMemo(() => ({ area, section, params, go, set, from, locKey: loc.key }), [area, section, params, go, set, from, loc.key]);
}

const SCROLL_KEY = 'dt-report-scroll';
const readPositions = (): Record<string, number> => { try { return JSON.parse(sessionStorage.getItem(SCROLL_KEY) || '{}'); } catch { return {}; } };

/**
 * Remembers the scroll position of every history entry (also across reloads) and restores it on Back/Forward.
 * A brand-new entry starts at the top of the report (or at `focusId`, when the URL points to one item).
 */
export function useScrollMemory(locKey: string, area: string, topRef: React.RefObject<HTMLElement>, focusId?: string | null) {
  const positions = useRef<Record<string, number>>(readPositions());
  const keyRef = useRef(locKey);
  keyRef.current = locKey;
  const prevArea = useRef(area);
  const navType = useNavigationType();

  useEffect(() => {
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        positions.current[keyRef.current] = window.scrollY;
        try { sessionStorage.setItem(SCROLL_KEY, JSON.stringify(positions.current)); } catch { /* quota: ignore */ }
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => { window.removeEventListener('scroll', onScroll); cancelAnimationFrame(raf); };
  }, []);

  useLayoutEffect(() => {
    const saved = positions.current[locKey];
    const areaChanged = prevArea.current !== area;
    prevArea.current = area;
    if (typeof saved === 'number') { window.scrollTo(0, saved); return; }
    // filters / expand-collapse replace the entry: stay exactly where the reader is
    if (navType === 'REPLACE' && !areaChanged) { positions.current[locKey] = window.scrollY; return; }
    if (focusId) {
      const el = document.getElementById(focusId);
      if (el) { el.scrollIntoView({ block: 'start' }); window.scrollBy(0, -88); el.classList.add('rpt-highlight'); return; }
    }
    if (areaChanged && topRef.current) {
      const top = topRef.current.getBoundingClientRect().top + window.scrollY - 8;
      if (window.scrollY > top) window.scrollTo(0, top);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locKey]);
}
