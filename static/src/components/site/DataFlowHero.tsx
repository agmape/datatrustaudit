import { useEffect, useMemo, useRef, useState } from 'react';
import { BarChart3, Flag, Globe, Megaphone, Pause, Play, ShieldCheck, Share2, Tags } from 'lucide-react';
import { useI18n } from '@/context/I18nContext';
import { useInView, usePageVisible, usePrefersReducedMotion } from '@/lib/motion';

/**
 * ILLUSTRATION of what an audit looks at: a site, its tags/events, the consent control and where data goes,
 * in the three scenarios the engine tests (no interaction, after "Reject", after "Accept").
 * It is not an audit in progress and shows no real data. Dots move only while visible, not paused and
 * without reduced motion; positions are written straight to the DOM (no React render per frame).
 */
type NodeId = 'site' | 'tags' | 'consent' | 'analytics' | 'ads' | 'others';
type Scenario = 'baseline' | 'reject' | 'accept';
type EdgeState = 'flow' | 'limited' | 'blocked' | 'flag';

const W = 600, H = 420;
const NODES: Record<NodeId, { x: number; y: number; icon: typeof Globe; tone: 'site' | 'core' | 'dest' }> = {
  site: { x: 78, y: 210, icon: Globe, tone: 'site' },
  tags: { x: 262, y: 118, icon: Tags, tone: 'core' },
  consent: { x: 262, y: 304, icon: ShieldCheck, tone: 'core' },
  analytics: { x: 506, y: 70, icon: BarChart3, tone: 'dest' },
  ads: { x: 506, y: 210, icon: Megaphone, tone: 'dest' },
  others: { x: 506, y: 350, icon: Share2, tone: 'dest' },
};
const EDGES: { id: string; from: NodeId; to: NodeId; d: string }[] = [
  { id: 'site-tags', from: 'site', to: 'tags', d: 'M134 196 C188 196 186 118 206 118' },
  { id: 'site-consent', from: 'site', to: 'consent', d: 'M134 224 C188 224 186 304 206 304' },
  { id: 'consent-tags', from: 'consent', to: 'tags', d: 'M262 276 L262 146' },
  { id: 'tags-analytics', from: 'tags', to: 'analytics', d: 'M318 108 C392 108 404 70 450 70' },
  { id: 'tags-ads', from: 'tags', to: 'ads', d: 'M318 124 C392 124 404 210 450 210' },
  { id: 'tags-others', from: 'tags', to: 'others', d: 'M318 132 C380 150 404 350 450 350' },
];
const STATE: Record<Scenario, Record<string, EdgeState>> = {
  baseline: { 'site-tags': 'flow', 'site-consent': 'flow', 'consent-tags': 'limited', 'tags-analytics': 'limited', 'tags-ads': 'blocked', 'tags-others': 'blocked' },
  reject: { 'site-tags': 'flow', 'site-consent': 'flow', 'consent-tags': 'limited', 'tags-analytics': 'limited', 'tags-ads': 'blocked', 'tags-others': 'flag' },
  accept: { 'site-tags': 'flow', 'site-consent': 'flow', 'consent-tags': 'flow', 'tags-analytics': 'flow', 'tags-ads': 'flow', 'tags-others': 'flow' },
};
const SCENARIOS: Scenario[] = ['baseline', 'reject', 'accept'];
const DOTS_PER_EDGE: Record<EdgeState, number> = { flow: 2, limited: 1, blocked: 0, flag: 1 };

export default function DataFlowHero() {
  const { t } = useI18n();
  const reduced = usePrefersReducedMotion();
  const pageVisible = usePageVisible();
  const wrapRef = useRef<HTMLDivElement>(null);
  const inView = useInView(wrapRef, { threshold: 0.2 });
  const [paused, setPaused] = useState(false);
  const [scenario, setScenario] = useState<Scenario>('baseline');
  const [selected, setSelected] = useState<NodeId>('tags');
  const playing = !paused && !reduced && inView && pageVisible;
  const pathRefs = useRef<Record<string, SVGPathElement | null>>({});
  const dotRefs = useRef<Record<string, (SVGCircleElement | null)[]>>({});
  const states = STATE[scenario];

  // scenario carousel (slow, only while playing)
  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => setScenario((s) => SCENARIOS[(SCENARIOS.indexOf(s) + 1) % SCENARIOS.length]), 4800);
    return () => window.clearInterval(id);
  }, [playing]);

  // moving dots
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const t0 = performance.now();
    const lengths: Record<string, number> = {};
    for (const e of EDGES) lengths[e.id] = pathRefs.current[e.id]?.getTotalLength() ?? 0;
    const frame = (now: number) => {
      const el = (now - t0) / 1000;
      for (const e of EDGES) {
        const p = pathRefs.current[e.id]; const dots = dotRefs.current[e.id] || [];
        const st = states[e.id]; const n = DOTS_PER_EDGE[st];
        if (!p) continue;
        dots.forEach((dot, i) => {
          if (!dot) return;
          if (i >= n) { dot.setAttribute('opacity', '0'); return; }
          const speed = st === 'limited' ? 0.22 : 0.38;
          const phase = ((el * speed + i / Math.max(n, 1) + e.id.length * 0.07) % 1);
          const pt = p.getPointAtLength(phase * lengths[e.id]);
          dot.setAttribute('cx', pt.x.toFixed(1)); dot.setAttribute('cy', pt.y.toFixed(1));
          dot.setAttribute('opacity', String(Math.min(1, Math.sin(phase * Math.PI) * 1.6)));
        });
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [playing, states]);

  const activeEdges = useMemo(() => new Set(EDGES.filter((e) => e.from === selected || e.to === selected).map((e) => e.id)), [selected]);
  const edgeClass = (st: EdgeState) => st === 'blocked' ? 'opacity-40' : st === 'limited' ? 'opacity-75' : 'opacity-100';
  const strokeOf = (st: EdgeState) => (st === 'flag' ? 'var(--c-warning)' : st === 'blocked' ? 'var(--c-border-strong)' : 'var(--c-cyan)');

  return (
    <figure className="relative" aria-labelledby="flow-caption">
      <div className="ui-elevated relative overflow-hidden p-3 sm:p-4">
        {/* header: what this is + scenario selector + pause */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-1 pb-3">
          <span className="ui-badge ui-badge-cyan">{t('ui.flow.badge')}</span>
          <div className="flex items-center gap-1" role="group" aria-label={t('ui.flow.scenarios')}>
            {SCENARIOS.map((s) => (
              <button key={s} type="button" aria-pressed={scenario === s} onClick={() => { setScenario(s); setPaused(true); }}
                className={`rounded-full px-2.5 py-1 text-xs font-semibold transition-colors duration-fast ${scenario === s ? 'bg-ui-primary-soft text-ui-text' : 'text-ui-muted hover:text-ui-text'}`}>
                {t(`ui.flow.scenario.${s}`)}
              </button>
            ))}
            <button type="button" onClick={() => setPaused((p) => !p)} className="ui-icon-btn ml-1 h-8 w-8" aria-pressed={paused}
              aria-label={paused ? t('ui.flow.play') : t('ui.flow.pause')} title={paused ? t('ui.flow.play') : t('ui.flow.pause')} disabled={reduced}>
              {paused || reduced ? <Play className="h-4 w-4" aria-hidden /> : <Pause className="h-4 w-4" aria-hidden />}
            </button>
          </div>
        </div>

        <div ref={wrapRef} className="relative w-full" style={{ aspectRatio: `${W} / ${H}` }}>
          <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 h-full w-full" aria-hidden focusable="false">
            <defs>
              <filter id="dt-glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.2" /></filter>
            </defs>
            {EDGES.map((e) => {
              const st = states[e.id];
              const hl = activeEdges.has(e.id);
              return (
                <g key={e.id} className={`transition-opacity duration-slow ${edgeClass(st)}`}>
                  <path d={e.d} fill="none" stroke="var(--c-border)" strokeWidth={hl ? 3 : 2} />
                  <path ref={(el) => { pathRefs.current[e.id] = el; }} d={e.d} fill="none" stroke={strokeOf(st)} strokeWidth={hl ? 2.2 : 1.4}
                    strokeDasharray={st === 'blocked' ? '4 6' : st === 'limited' ? '2 5' : undefined} strokeLinecap="round"
                    style={{ transition: 'stroke var(--dur-slow), stroke-width var(--dur-base)' }} />
                  {[0, 1].map((i) => (
                    <circle key={i} ref={(el) => { (dotRefs.current[e.id] ||= [])[i] = el; }} r={st === 'flag' ? 4 : 3.2} opacity={0}
                      fill={st === 'flag' ? 'var(--c-warning)' : 'var(--c-cyan)'} filter="url(#dt-glow)" />
                  ))}
                  {st === 'blocked' && (() => { const n = NODES[e.to]; return <g transform={`translate(${n.x - 74} ${n.y})`}><circle r="7" fill="var(--c-surface)" stroke="var(--c-border-strong)" /><path d="M-3 -3 L3 3 M3 -3 L-3 3" stroke="var(--c-muted)" strokeWidth="1.5" /></g>; })()}
                </g>
              );
            })}
          </svg>

          {(Object.keys(NODES) as NodeId[]).map((id) => {
            const n = NODES[id]; const Icon = n.icon; const sel = selected === id;
            const flagged = id === 'others' && scenario === 'reject';
            return (
              <button key={id} type="button" onClick={() => setSelected(id)} aria-pressed={sel}
                aria-label={`${t(`ui.flow.node.${id}.title`)}. ${t('ui.flow.select')}`}
                className={`absolute flex -translate-x-1/2 -translate-y-1/2 items-center gap-2 rounded-[12px] border px-2.5 py-2 text-left text-[12.5px] font-semibold shadow-[var(--shadow-sm)] transition-[border-color,background-color,transform,box-shadow] duration-base ease-out hover:-translate-y-[calc(50%+2px)] sm:text-[13px]
                  ${sel ? 'border-ui-primary bg-ui-surface text-ui-text shadow-[0_0_0_4px_var(--c-primary-soft)]' : 'border-ui-border bg-ui-surface text-ui-text-2 hover:border-ui-border-strong'}
                  ${flagged ? '!border-ui-warning' : ''}`}
                style={{ left: `${(n.x / W) * 100}%`, top: `${(n.y / H) * 100}%`, width: n.tone === 'dest' ? '25%' : n.tone === 'site' ? '22%' : '26%' }}>
                <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] ${n.tone === 'core' ? 'bg-ui-primary-soft text-ui-primary-text' : n.tone === 'site' ? 'bg-ui-soft text-ui-text' : 'bg-ui-soft text-ui-cyan'}`}>
                  <Icon className="h-4 w-4" aria-hidden />
                </span>
                <span className="min-w-0 leading-tight [hyphens:auto]">{t(`ui.flow.node.${id}.short`)}</span>
              </button>
            );
          })}
        </div>

        {/* explanation of the selected node; announced politely when the user picks one */}
        <div className="mt-2 min-h-[92px] rounded-[12px] border border-ui-border bg-ui-soft p-3.5" aria-live="polite">
          <p className="text-sm font-semibold text-ui-text">{t(`ui.flow.node.${selected}.title`)}</p>
          <p className="mt-1 text-[13.5px] leading-relaxed text-ui-text-2">{t(`ui.flow.node.${selected}.text`)}</p>
          {selected === 'others' && scenario === 'reject' && <p className="mt-1.5 flex items-center gap-1.5 text-[13px] font-medium text-ui-warning"><Flag className="h-3.5 w-3.5" aria-hidden />{t('ui.flow.flagExample')}</p>}
        </div>
      </div>
      <figcaption id="flow-caption" className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-xs text-ui-muted">
        <span>{t('ui.flow.caption')}</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 rounded bg-ui-cyan" aria-hidden />{t('ui.flow.legend.flow')}</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 rounded border-t-2 border-dashed border-ui-border-strong" aria-hidden />{t('ui.flow.legend.blocked')}</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 rounded bg-ui-warning" aria-hidden />{t('ui.flow.legend.flag')}</span>
      </figcaption>
    </figure>
  );
}
