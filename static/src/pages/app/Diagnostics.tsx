import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertTriangle, ArrowUpRight, Ban, ChevronRight, CircleDashed, HelpCircle, Info, Link2, MinusCircle, Search, SlidersHorizontal, X } from 'lucide-react';
import AppShell from '@/components/app/AppShell';
import AuditPicker, { useErrorText, useSelectedAudit } from '@/components/app/AuditPicker';
import { EmptyState, ErrorState, LoadingBlock } from '@/components/app/States';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { EvidenceList } from '@/components/audit/Evidence';
import { useI18n } from '@/context/I18nContext';
import { useAuditReportQuery } from '@/lib/audits';
import { DISPLAY_STATES, SEVERITY_ORDER, STATE_BADGE, STATE_ORDER, findingViews, type DisplayState, type FindingView } from '@/lib/findingState';
import { normalizeReport, vendorName } from '@/components/audit/report/advisor';
import { toast } from '@/hooks/use-toast';
import type { AuditReport } from '@/components/audit/types';

const STATE_ICON: Record<DisplayState, typeof Info> = { problem: AlertTriangle, confirm: HelpCircle, notObserved: MinusCircle, notVerified: CircleDashed, blocked: Ban, info: Info };
const PAGE = 20;

export function StateBadge({ state }: { state: DisplayState }) {
  const { t } = useI18n();
  const Icon = STATE_ICON[state];
  return <span className={`ui-badge ${STATE_BADGE[state]}`}><Icon className="h-3.5 w-3.5" aria-hidden />{t(`ui.states.${state}`)}</span>;
}

const titleOf = (v: FindingView) => (v.state === 'problem' ? v.item?.title : null) || v.f.localized?.title || v.f.title;

/** Business-language detail with the technical layer one click away. */
function FindingDetail({ v, r, auditId }: { v: FindingView; r: AuditReport; auditId: string }) {
  const { t, s, formatDate } = useI18n();
  const ev = useMemo(() => { const idx = new Map(r.evidence.map((e) => [e.id, e])); return v.f.evidence_ids.map((id) => idx.get(id)).filter(Boolean) as AuditReport['evidence']; }, [r, v]);
  const phases = Array.from(new Set(ev.map((e) => e.phase)));
  const first = ev.map((e) => e.timestamp).filter(Boolean).sort()[0];
  const L = v.f.localized;
  const copyLink = async () => {
    const url = `${window.location.origin}/app/diagnosticos?auditoria=${auditId}&achado=${encodeURIComponent(v.f.id)}`;
    try { await navigator.clipboard.writeText(url); toast({ title: t('ui.diag.linkCopied'), description: t('ui.diag.linkCopiedHint') }); }
    catch { toast({ title: t('r2.copyManual'), description: url }); }
  };
  const block = (label: string, body?: string | null) => body ? <div><dt className="text-xs font-semibold uppercase tracking-wide text-ui-muted">{label}</dt><dd className="mt-1 text-[14.5px] leading-relaxed text-ui-text-2">{body}</dd></div> : null;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        <StateBadge state={v.state} />
        <span className="ui-badge ui-badge-neutral">{t('ui.diag.severity')}: {(s.sevLabel as Record<string, string>)[v.f.severity] || v.f.severity}</span>
        {v.f.vendor && <span className="ui-badge ui-badge-neutral">{vendorName(v.f.vendor)}</span>}
      </div>
      <dl className="space-y-4">
        {block(t('ui.diag.observed'), L?.found || v.f.description)}
        {block(t('ui.diag.why'), v.item?.consequence || L?.impact_possible || L?.impact_observed)}
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-ui-muted">{t('ui.diag.evidence')}</dt>
          <dd className="mt-1 text-[14.5px] text-ui-text-2">
            {ev.length === 0 ? t('ui.diag.noEvidence') : t('ui.diag.evidenceSummary', { n: ev.length, phases: phases.map((p) => t(`ui.phase.${p}`)).join(', '), when: formatDate(first) })}
            {v.f.pages.length > 0 && <span className="mt-1 block text-sm text-ui-muted [overflow-wrap:anywhere]">{t('ui.diag.pages')}: {v.f.pages.slice(0, 3).join(', ')}</span>}
          </dd>
        </div>
        {block(t('ui.diag.next'), v.item?.action || L?.ask || v.f.recommendation)}
        {block(t('ui.diag.verify'), v.item?.validate || L?.confirm || v.f.how_to_verify)}
        {v.f.limitations && v.f.limitations.length > 0 && (
          <div><dt className="text-xs font-semibold uppercase tracking-wide text-ui-muted">{t('ui.diag.limits')}</dt>
            <dd><ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-ui-text-2">{v.f.limitations.map((x) => <li key={x}>{x}</li>)}</ul></dd></div>
        )}
        {v.f.legal_context?.text && <div className="rounded-[12px] border border-ui-border bg-ui-soft p-3 text-sm text-ui-text-2"><p className="font-semibold text-ui-text">{t('r2.legalTitle')}</p><p className="mt-1">{v.f.legal_context.text}</p><p className="mt-1 text-xs text-ui-muted">{t('ui.diag.notLegal')}</p></div>}
      </dl>
      <details className="group rounded-[12px] border border-ui-border">
        <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-semibold text-ui-primary-text [&::-webkit-details-marker]:hidden">
          <ChevronRight className="h-4 w-4 transition-transform duration-base group-open:rotate-90" aria-hidden />{t('ui.diag.tech')}
        </summary>
        <div className="space-y-3 border-t border-ui-border p-4">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 font-mono text-[12.5px]">
            <dt className="text-ui-muted">id</dt><dd>{v.f.id}</dd>
            <dt className="text-ui-muted">rule</dt><dd className="[overflow-wrap:anywhere]">{v.f.rule_id}</dd>
            <dt className="text-ui-muted">status</dt><dd>{v.f.status}</dd>
            <dt className="text-ui-muted">{t('ui.diag.confidence')}</dt><dd>{v.f.confidence}</dd>
          </dl>
          {ev.length > 0 ? <EvidenceList items={ev} /> : <p className="text-sm text-ui-muted">{t('ui.diag.noEvidence')}</p>}
        </div>
      </details>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => void copyLink()} className="ui-btn ui-btn-secondary"><Link2 className="h-4 w-4" aria-hidden />{t('ui.diag.copyLink')}</button>
        <Link to={`/auditorias/${auditId}?area=evidencias&achado=${encodeURIComponent(v.f.id)}`} className="ui-btn ui-btn-ghost">{t('ui.diag.inReport')}<ArrowUpRight className="h-4 w-4" aria-hidden /></Link>
      </div>
    </div>
  );
}

export default function Diagnostics() {
  const { t, s, language } = useI18n();
  const errText = useErrorText();
  const [params, setParams] = useSearchParams();
  const { q, withReport, selected, select, wantedMissing } = useSelectedAudit();
  const rep = useAuditReportQuery(selected?.id);
  const r = useMemo(() => (rep.data ? normalizeReport(rep.data) : null), [rep.data]);
  const views = useMemo(() => (r ? findingViews(r, language) : []), [r, language]);

  const cat = params.get('categoria') || '';
  const sev = params.get('severidade') || '';
  const st = (params.get('estado') || '') as DisplayState | '';
  const sort = params.get('ordem') || 'prioridade';
  const [text, setText] = useState(params.get('busca') || '');
  const deferred = useDeferredValue(text);
  const [limit, setLimit] = useState(PAGE);
  const [showFilters, setShowFilters] = useState(false);
  const setParam = (k: string, v: string) => { const p = new URLSearchParams(params); if (v) p.set(k, v); else p.delete(k); setParams(p, { replace: true }); setLimit(PAGE); };
  useEffect(() => { const id = window.setTimeout(() => { if ((params.get('busca') || '') !== deferred) setParam('busca', deferred.trim()); }, 250); return () => window.clearTimeout(id); }, [deferred]); // eslint-disable-line react-hooks/exhaustive-deps

  const cats = useMemo(() => Array.from(new Set(views.map((v) => v.f.category))).sort(), [views]);
  const catLabel = (c: string) => { const v = t(`ui.cat.${c}`); return v === c ? c.replace(/_/g, ' ') : v; };
  const counts = useMemo(() => { const c: Record<string, number> = {}; for (const v of views) c[v.state] = (c[v.state] || 0) + 1; return c; }, [views]);

  const filtered = useMemo(() => {
    const needle = deferred.trim().toLowerCase();
    const list = views.filter((v) => (!cat || v.f.category === cat) && (!sev || v.f.severity === sev) && (!st || v.state === st)
      && (!needle || [titleOf(v), v.f.rule_id, v.f.id, v.f.vendor, v.f.localized?.found].some((x) => String(x || '').toLowerCase().includes(needle))));
    const byPriority = (a: FindingView, b: FindingView) => STATE_ORDER[a.state] - STATE_ORDER[b.state] || (b.item?.score ?? 0) - (a.item?.score ?? 0) || a.f.id.localeCompare(b.f.id);
    const bySeverity = (a: FindingView, b: FindingView) => (SEVERITY_ORDER[a.f.severity] ?? 9) - (SEVERITY_ORDER[b.f.severity] ?? 9) || byPriority(a, b);
    const byCategory = (a: FindingView, b: FindingView) => a.f.category.localeCompare(b.f.category) || byPriority(a, b);
    return [...list].sort(sort === 'severidade' ? bySeverity : sort === 'categoria' ? byCategory : byPriority);
  }, [views, cat, sev, st, deferred, sort]);

  const openId = params.get('achado');
  const open = openId ? views.find((v) => v.f.id === openId) ?? null : null;
  const openFinding = (id: string | null) => { const p = new URLSearchParams(params); if (id) p.set('achado', id); else p.delete('achado'); setParams(p, { replace: !id }); };
  const active = [cat, sev, st, deferred.trim()].filter(Boolean).length;
  const clear = () => { setText(''); const p = new URLSearchParams(); if (selected && params.get('auditoria')) p.set('auditoria', selected.id); setParams(p, { replace: true }); };

  const filterControls = (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <label className="grid gap-1 text-xs font-semibold text-ui-muted">{t('ui.diag.category')}
        <select className="ui-select w-full" value={cat} onChange={(e) => setParam('categoria', e.target.value)}>
          <option value="">{t('common.all')}</option>{cats.map((c) => <option key={c} value={c}>{catLabel(c)}</option>)}
        </select></label>
      <label className="grid gap-1 text-xs font-semibold text-ui-muted">{t('ui.diag.severity')}
        <select className="ui-select w-full" value={sev} onChange={(e) => setParam('severidade', e.target.value)}>
          <option value="">{t('common.all')}</option>{Object.keys(SEVERITY_ORDER).map((k) => <option key={k} value={k}>{(s.sevLabel as Record<string, string>)[k] || k}</option>)}
        </select></label>
      <label className="grid gap-1 text-xs font-semibold text-ui-muted">{t('ui.diag.sort')}
        <select className="ui-select w-full" value={sort} onChange={(e) => setParam('ordem', e.target.value === 'prioridade' ? '' : e.target.value)}>
          {['prioridade', 'severidade', 'categoria'].map((k) => <option key={k} value={k}>{t(`ui.diag.sortBy.${k}`)}</option>)}
        </select></label>
      <div className="grid gap-1 text-xs font-semibold text-ui-muted"><span aria-hidden>&nbsp;</span>
        <button type="button" onClick={clear} disabled={!active} className="ui-btn ui-btn-ghost justify-start"><X className="h-4 w-4" aria-hidden />{t('ui.diag.clear')}</button></div>
    </div>
  );

  return (
    <AppShell wide title={t('ui.nav.diagnostics')} description={t('ui.diag.desc')}
      context={<AuditPicker items={withReport} value={selected?.id ?? null} onChange={select} />}>
      {q.isError && <ErrorState message={errText(q.error)} onRetry={() => void q.refetch()} />}
      {(q.isLoading || rep.isLoading) && <LoadingBlock rows={5} />}
      {wantedMissing && <p role="status" className="mb-4 rounded-[12px] border border-ui-border bg-ui-soft px-4 py-3 text-sm text-ui-text-2">{t('ui.diag.wantedMissing')}</p>}
      {q.data && !selected && <EmptyState title={t('ui.overview.emptyTitle')} text={t('ui.diag.empty')} action={<Link to="/app" className="ui-btn ui-btn-primary">{t('app.newAudit')}</Link>} />}
      {rep.isError && <ErrorState message={errText(rep.error)} onRetry={() => void rep.refetch()} />}

      {r && selected && (
        <div className="space-y-4">
          {/* state chips double as a quick filter */}
          <div className="flex flex-wrap gap-2" role="group" aria-label={t('ui.diag.byState')}>
            <button type="button" className="ui-chip" aria-pressed={!st} onClick={() => setParam('estado', '')}>{t('common.all')} <span className="ui-num text-ui-muted">{views.length}</span></button>
            {DISPLAY_STATES.filter((k) => counts[k]).map((k) => {
              const Icon = STATE_ICON[k];
              return <button key={k} type="button" className="ui-chip" aria-pressed={st === k} onClick={() => setParam('estado', st === k ? '' : k)}><Icon className="h-3.5 w-3.5" aria-hidden />{t(`ui.states.${k}`)} <span className="ui-num text-ui-muted">{counts[k]}</span></button>;
            })}
          </div>

          <div className="ui-surface p-3 sm:p-4">
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ui-faint" aria-hidden />
                <input type="search" value={text} onChange={(e) => { setText(e.target.value); setLimit(PAGE); }} className="ui-input min-h-[40px] pl-9" placeholder={t('ui.diag.search')} aria-label={t('ui.diag.search')} />
              </div>
              <button type="button" className="ui-btn ui-btn-secondary lg:hidden" aria-expanded={showFilters} aria-controls="diag-filters" onClick={() => setShowFilters((v) => !v)}>
                <SlidersHorizontal className="h-4 w-4" aria-hidden />{t('ui.diag.filters')}{active > 0 && <span className="ui-num rounded-full bg-ui-primary px-1.5 text-xs text-white">{active}</span>}
              </button>
            </div>
            <div id="diag-filters" className={`${showFilters ? 'block' : 'hidden'} mt-3 lg:block`}>{filterControls}</div>
          </div>

          <p className="text-sm text-ui-muted" role="status" aria-live="polite">{t('ui.diag.showing', { n: filtered.length, total: views.length })}</p>

          {r.visibility && !r.visibility.full && (
            <p className="rounded-[12px] border border-ui-border bg-ui-soft px-4 py-3 text-sm text-ui-text-2">
              {t('visibility.details', { released: r.visibility.released_details, total: r.visibility.total_details })} · {r.visibility.plan_name} <Link to="/configuracoes#planos" className="ui-link">{t('visibility.comparePlans')}</Link>
            </p>
          )}

          {filtered.length === 0 ? (
            <EmptyState title={views.length ? t('ui.diag.noMatch') : t('r2.alertsNone')} text={views.length ? t('ui.diag.noMatchHint') : t('ui.diag.noneHint')} action={active ? <button type="button" onClick={clear} className="ui-btn ui-btn-secondary">{t('ui.diag.clear')}</button> : undefined} />
          ) : (
            <ul className="ui-surface divide-y divide-ui-border overflow-hidden">
              {filtered.slice(0, limit).map((v) => (
                <li key={v.f.id}>
                  <button type="button" onClick={() => openFinding(v.f.id)} className="group flex w-full items-start gap-3 px-4 py-4 text-left transition-colors duration-fast hover:bg-ui-soft sm:px-5" aria-haspopup="dialog">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2"><StateBadge state={v.state} /><span className="text-xs text-ui-muted">{catLabel(v.f.category)} · {(s.sevLabel as Record<string, string>)[v.f.severity] || v.f.severity}</span></div>
                      <p className="mt-1.5 font-semibold leading-snug text-ui-text">{titleOf(v)}</p>
                      {v.item?.action && v.state !== 'info' && <p className="mt-1 line-clamp-2 text-sm text-ui-muted">{v.item.action}</p>}
                    </div>
                    <span className="hidden font-mono text-xs text-ui-faint sm:block">{v.f.id}</span>
                    <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-ui-muted transition-transform duration-base group-hover:translate-x-0.5" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {filtered.length > limit && <div className="flex justify-center"><button type="button" onClick={() => setLimit((n) => n + PAGE)} className="ui-btn ui-btn-secondary">{t('ui.diag.more', { n: Math.min(PAGE, filtered.length - limit) })}</button></div>}
        </div>
      )}

      <Sheet open={!!open} onOpenChange={(o) => { if (!o) openFinding(null); }}>
        <SheetContent side="right" className="w-full overflow-y-auto border-ui-border bg-ui-surface sm:max-w-xl">
          {open && r && selected && (
            <>
              <SheetHeader className="pr-8 text-left">
                <SheetTitle className="text-lg leading-snug">{titleOf(open)}</SheetTitle>
                <SheetDescription>{catLabel(open.f.category)} · {selected.domain}</SheetDescription>
              </SheetHeader>
              <div className="mt-5"><FindingDetail v={open} r={r} auditId={selected.id} /></div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </AppShell>
  );
}
