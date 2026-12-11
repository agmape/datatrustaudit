/**
 * Motion helpers (no animation library: CSS does the work, these hooks only coordinate it).
 *  - usePrefersReducedMotion: live OS preference.
 *  - useInView: true once (or while) an element is on screen; observers are always disconnected.
 *  - useReveal: marks an element as revealed the first time it enters the viewport (CSS [data-reveal]).
 *  - useCountUp: animates to the RECEIVED value once and stops; reduced motion shows the value immediately.
 * Content is visible without JS; .js-motion (set in index.html) is what hides it until revealed.
 */
import { useEffect, useRef, useState, type RefObject } from 'react';

export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!mq) return;
    const on = () => setReduced(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return reduced;
}

export function useInView<T extends Element>(ref: RefObject<T>, opts: { once?: boolean; rootMargin?: string; threshold?: number } = {}): boolean {
  const { once = false, rootMargin = '0px', threshold = 0.15 } = opts;
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') { setInView(true); return; }
    const io = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { setInView(true); if (once) io.disconnect(); }
      else if (!once) setInView(false);
    }, { rootMargin, threshold });
    io.observe(el);
    return () => io.disconnect();
  }, [ref, once, rootMargin, threshold]);
  return inView;
}

/** One shared observer for every [data-reveal] element on the page: revealed once, never re-animated on scroll. */
let revealObserver: IntersectionObserver | null = null;
function getRevealObserver() {
  if (revealObserver || typeof IntersectionObserver === 'undefined') return revealObserver;
  revealObserver = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (e.isIntersecting) { (e.target as HTMLElement).setAttribute('data-revealed', ''); revealObserver?.unobserve(e.target); }
    }
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
  return revealObserver;
}

export function useReveal<T extends HTMLElement>(): RefObject<T> {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = getRevealObserver();
    // already on screen at mount, or no observer support: show immediately (never a blank screen)
    const r = el.getBoundingClientRect();
    if (!io || r.top < window.innerHeight * 0.92) { el.setAttribute('data-revealed', ''); return; }
    io.observe(el);
    return () => io.unobserve(el);
  }, []);
  return ref;
}

export function useCountUp(target: number | null | undefined, durationMs = 700): number | null {
  const reduced = usePrefersReducedMotion();
  const [value, setValue] = useState<number | null>(target ?? null);
  const from = useRef(0);
  useEffect(() => {
    if (target == null) { setValue(null); return; }
    if (reduced || durationMs <= 0) { setValue(target); from.current = target; return; }
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - p, 3);
      setValue(Math.round(a + (target - a) * eased));
      if (p < 1) raf = requestAnimationFrame(tick); else from.current = target;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, durationMs, reduced]);
  return value;
}

/** Visible while the tab is visible (used to pause continuous animations and polling). */
export function usePageVisible(): boolean {
  const [visible, setVisible] = useState(() => typeof document === 'undefined' || document.visibilityState !== 'hidden');
  useEffect(() => {
    const on = () => setVisible(document.visibilityState !== 'hidden');
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);
  return visible;
}
