import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ClipboardList, FileSearch, Info, Radar } from 'lucide-react';
import AppShell from '@/components/app/AppShell';
import AuditErrorBoundary from '@/components/AuditErrorBoundary';
import { EmptyState, ErrorState, LoadingBlock, Skeleton } from '@/components/app/States';
import { useErrorText } from '@/components/app/AuditPicker';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useAuth } from '@/context/AuthContext';
import { useI18n } from '@/context/I18nContext';
import { useCountUp } from '@/lib/motion';
import { latestWithReport, useAuditReportQuery, useAuditsQuery } from '@/lib/audits';
import { findingViews, type DisplayState } from '@/lib/findingState';
import { managerSummary, normalizeReport } from '@/components/audit/report/advisor';
import { VerdictPill } from '@/components/audit/report/ui';
import AuditForm from '@/features/run/AuditForm';
import RunStatus from '@/features/run/RunStatus';
import type { AuditReport } from '@/components/audit/types';

/** One indicator: value + definition, period and source (shown on demand), and an explicit empty state. */
function Indicator({ label, value, suffix, definition, period, source, icon: Icon }: {
  label: string; value: number | null; suffix?: string; definition: string; period: string; source: string; icon: typeof Info;
}) {
  const { t } = useI18n();
  const shown = useCountUp(value);
  return (
    <div className="ui-surface flex min-w-0 flex-col p-4 sm:p-5">
      <div className="flex items-start justify-between gap-2">
        <p className="flex min-w-0 items-center gap-2 text-sm font-medium text-ui-muted"><Icon className="h-4 w-4" aria-hidden />{label}</p>
        <Popover>
          <PopoverTrigger asChild><button type="button" className="ui-icon-btn -mr-2 -mt-2 h-8 w-8" aria-label={t('ui.ind.about', { name: label })}><Info className="h-4 w-4" aria-hidden /></button></PopoverTrigger>
          <PopoverContent className="w-72 text-sm" align="end">
            <p className="font-semibold">{label}</p>
            <p className="mt-1 text-muted-foreground">{definition}</p>
            <dl className="mt-3 space-y-1 text-xs"><div><dt className="inline font-semibold">{t('ui.ind.period')}: </dt><dd className="inline">{period}</dd></div>
              <div><dt className="inline font-semibold">{t('ui.ind.source')}: </dt><dd className="inline">{source}</dd></div></dl>
          </PopoverContent>
        </Popover>
      </div>
      <p className="ui-num mt-3 text-[1.75rem] font-bold sm:text-[2rem] leading-none tracking-tight text-ui-text">{value == null ? '—' : shown}{value != null && suffix ? <span className="ml-1 text-base font-semibold text-ui-muted">{suffix}</span> : null}</p>
      <p className="mt-2 text-xs text-ui-muted">{value == null ? t('ui.ind.empty') : period}</p>
    </div>
  );
}

const SEG: { key: DisplayState; color: string }[] = [
  { key: 'problem', color: 'var(--c-danger)' }, { key: 'confirm', color: 'var(--c-warning)' },
  { key: 'notVerified', color: 'var(--c-neutral)' }, { key: 'info', color: 'var(--c-primary-text)' },
];

/** Findings per category, split by state. Status colours always come with the legend's text; numbers are written out. */
function CategoryChart({ r }: { r: AuditReport }) {
  const { t, language } = useI18n();
  const rows = useMemo(() => {
    const views = findingViews(r, language);
    const map = new Map<string, Record<string, number>>();
    for (const v of views) {
      const st = v.state === 'blocked' || v.state === 'notObserved' ? 'notVerified' : v.state;
      const k = v.f.category || 'other';
      const m = map.get(k) || {}; m[st] = (m[st] || 0) + 1; map.set(k, m);
    }
    return [...map.entries()].map(([cat, c]) => ({ cat, c, total: Object.values(c).reduce((a, b) => a + b, 0) })).sort((a, b) => (b.c.problem || 0) - (a.c.problem || 0) || b.total - a.total);
  }, [r, language]);
  const max = Math.max(1, ...rows.map((x) => x.total));
  const catLabel = (c: string) => { const v = t(`ui.cat.${c}`); return v === c ? c.replace(/_/g, ' ') : v; };
  if (rows.length === 0) return <p className="text-sm text-ui-muted">{t('ui.overview.noFindings')}</p>;
  return (
    <div>
      <ul className="mb-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ui-muted" aria-label={t('ui.chart.legend')}>
        {SEG.map((s) => <li key={s.key} className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} aria-hidden />{t(`ui.states.${s.key}`)}</li>)}
      </ul>
      <table className="w-full text-sm">
        <caption className="sr-only">{t('ui.overview.byCategory')}</caption>
        <thead className="sr-only"><tr><th scope="col">{t('ui.diag.category')}</th>{SEG.map((s) => <th key={s.key} scope="col">{t(`ui.states.${s.key}`)}</th>)}<th scope="col">{t('ui.chart.total')}</th></tr></thead>
        <tbody>
          {rows.map(({ cat, c, total }) => (
            <tr key={cat} className="group">
              <th scope="row" className="w-[38%] py-2 pr-3 text-left font-medium text-ui-text-2 sm:w-[28%]"><Link to={`/app/diagnosticos?categoria=${encodeURIComponent(cat)}`} className="hover:text-ui-text hover:underline">{catLabel(cat)}</Link></th>
              <td className="py-2" colSpan={SEG.length}>
                <div className="flex h-3 w-full items-center gap-[2px]" style={{ width: `${(total / max) * 100}%` }}>
                  {SEG.filter((s) => c[s.key]).map((s) => (
                    <span key={s.key} title={`${catLabel(cat)} · ${t(`ui.states.${s.key}`)}: ${c[s.key]}`} className="ui-bar h-full rounded-[3px] transition-opacity group-hover:opacity-90"
                      style={{ flexGrow: c[s.key], background: s.color }} aria-label={`${t(`ui.states.${s.key}`)}: ${c[s.key]}`} />
                  ))}
                </div>
              </td>
              <td className="ui-num w-10 py-2 pl-3 text-right font-semibold text-ui-text">{total}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function Overview() {
  const { t, language, formatDate, formatDay } = useI18n();
  const { me } = useAuth();
  const errText = useErrorText();
  const audits = useAuditsQuery();
  const latest = latestWithReport(audits.data?.items);
  const rep = useAuditReportQuery(latest?.id);
  const r = useMemo(() => (rep.data ? normalizeReport(rep.data) : null), [rep.data]);
  const s = useMemo(() => (r ? managerSummary(r, language) : null), [r, language]);
  const priorityCount = s ? s.items.filter((i) => i.kind === 'priority').length : null;
  const pagesOk = r ? r.pages.filter((p) => ['completed', 'partial'].includes(p.status)).length : 0;
  const scen = r ? (['accept', 'reject'] as const).filter((p) => r.consent?.phases?.[p]?.interaction?.status === 'performed').length + (r.capabilities?.runtime_js ? 1 : 0) : 0;
  const next = s ? (s.priorities.length ? s.priorities : s.questions.slice(0, 3)) : [];
  const site = latest ? latest.domain || latest.url : '';
  const when = latest ? formatDate(latest.finished_at || latest.created_at) : '';
  const q = me?.quota;
  const noAudits = audits.data && audits.data.items.length === 0;

  return (
    <AppShell title={t('ui.nav.overview')} description={t('ui.overview.desc')}
      context={latest ? <p className="text-sm text-ui-muted">{t('ui.overview.basedOn', { site, date: when })}</p> : undefined}>
      <div className="space-y-6">
        <section aria-labelledby="new-title" className="grid gap-4 lg:grid-cols-[minmax(0,1fr)]">
          <h2 id="new-title" className="sr-only">{t('app.newAudit')}</h2>
          <AuditErrorBoundary><AuditForm /></AuditErrorBoundary>
          <RunStatus />
        </section>

        {audits.isError && <ErrorState message={errText(audits.error)} onRetry={() => void audits.refetch()} />}
        {audits.isLoading && <LoadingBlock rows={3} />}
        {noAudits && <EmptyState icon={Radar} title={t('ui.overview.emptyTitle')} text={t('ui.overview.emptyText')} action={<Link to="/demonstracao" className="ui-btn ui-btn-secondary">{t('ui.hero.demo')}</Link>} />}
        {audits.data && !noAudits && !latest && <EmptyState title={t('ui.overview.noReportTitle')} text={t('ui.overview.noReportText')} action={<Link to="/app/historico" className="ui-btn ui-btn-secondary">{t('ui.nav.history')}</Link>} />}

        {latest && (
          <>
            <section aria-label={t('ui.overview.indicators')} className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
              {rep.isLoading ? Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-[138px] rounded-[14px]" />) : (
                <>
                  <Indicator icon={ClipboardList} label={t('ui.ind.action.l')} value={priorityCount} definition={t('ui.ind.action.d')} period={t('ui.ind.lastAudit', { date: when })} source={t('ui.ind.sourceAudit', { site })} />
                  <Indicator icon={Info} label={t('ui.ind.confirm.l')} value={s ? s.questions.length : null} definition={t('ui.ind.confirm.d')} period={t('ui.ind.lastAudit', { date: when })} source={t('ui.ind.sourceAudit', { site })} />
                  <Indicator icon={Radar} label={t('ui.ind.coverage.l')} value={r ? scen : null} suffix={t('ui.ind.coverage.suffix', { pages: pagesOk, total: r?.pages.length || 1 })} definition={t('ui.ind.coverage.d')} period={t('ui.ind.lastAudit', { date: when })} source={t('ui.ind.sourceAudit', { site })} />
                  <Indicator icon={FileSearch} label={t('ui.ind.usage.l')} value={q ? q.used : null} suffix={q && !q.unlimited && q.limit != null ? t('ui.ind.usage.of', { n: q.limit }) : undefined}
                    definition={t('ui.ind.usage.d')} period={q ? t('ui.ind.usage.period', { start: formatDay(q.period_start), end: formatDay(q.period_end) }) : '—'} source={t('ui.ind.sourceAccount')} />
                </>
              )}
            </section>

            {rep.isError && <ErrorState message={errText(rep.error)} onRetry={() => void rep.refetch()} />}

            {s && r && (
              <div className="grid gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
                <section className="ui-surface p-5 sm:p-6" aria-labelledby="sum-title">
                  <p className="ui-eyebrow">{t('ui.overview.summaryEyebrow')}</p>
                  <h2 id="sum-title" className="mt-1 text-lg font-bold leading-snug">{s.conclusion}</h2>
                  <dl className="mt-4 grid gap-3 sm:grid-cols-2">
                    <div className="ui-soft p-3.5"><dt className="flex flex-wrap items-center gap-2 text-sm font-semibold">{t('r2.q.numbers')} <VerdictPill state={s.numbers.state} /></dt><dd className="mt-1.5 text-sm text-ui-text-2">{s.numbers.text}</dd></div>
                    <div className="ui-soft p-3.5"><dt className="flex flex-wrap items-center gap-2 text-sm font-semibold">{t('r2.q.privacy')} <VerdictPill state={s.privacy.state} /></dt><dd className="mt-1.5 text-sm text-ui-text-2">{s.privacy.text}</dd></div>
                  </dl>
                  <h3 className="mt-6 text-sm font-semibold text-ui-text">{s.priorities.length ? t('ui.overview.nextSteps') : t('ui.overview.nextChecks')}</h3>
                  {next.length === 0 ? <p className="mt-2 text-sm text-ui-muted">{s.scanFailed ? t('r2.noPrioritiesFailed') : t('r2.noPrioritiesText')}</p> : (
                    <ol className="mt-3 space-y-2.5">
                      {next.map((it, i) => (
                        <li key={it.key}>
                          <Link to={`/app/diagnosticos?auditoria=${latest.id}&achado=${encodeURIComponent(it.primary.id)}`} className="ui-soft ui-card-link group flex items-start gap-3 p-3.5">
                            <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-bold ${i === 0 && s.priorities.length ? 'bg-ui-primary text-white' : 'bg-ui-primary-soft text-ui-primary-text'}`}>{i + 1}</span>
                            <span className="min-w-0 flex-1"><span className="block font-semibold leading-snug text-ui-text">{s.priorities.length ? it.title : it.question}</span>
                              <span className="mt-0.5 block text-sm text-ui-muted">{t('ui.overview.who', { who: t(`ui.who.${it.who}`) })}</span></span>
                            <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-ui-muted transition-transform duration-base group-hover:translate-x-0.5" aria-hidden />
                          </Link>
                        </li>
                      ))}
                    </ol>
                  )}
                  <div className="mt-5 flex flex-wrap gap-2">
                    <Link to={`/app/plano?auditoria=${latest.id}`} className="ui-btn ui-btn-primary">{t('ui.overview.openPlan')}</Link>
                    <Link to={`/auditorias/${latest.id}`} className="ui-btn ui-btn-secondary">{t('ui.overview.openReport')}</Link>
                  </div>
                </section>

                <section className="ui-surface p-5 sm:p-6" aria-labelledby="cat-title">
                  <div className="flex items-baseline justify-between gap-2">
                    <h2 id="cat-title" className="text-base font-bold">{t('ui.overview.byCategory')}</h2>
                    <Link to={`/app/diagnosticos?auditoria=${latest.id}`} className="ui-link text-sm">{t('ui.overview.seeAll')}</Link>
                  </div>
                  <p className="mb-4 mt-1 text-xs text-ui-muted">{t('ui.overview.byCategoryNote')}</p>
                  <CategoryChart r={r} />
                  {s.gaps.length > 0 && (
                    <div className="mt-6 rounded-[12px] border border-ui-border bg-ui-soft p-3.5">
                      <p className="text-sm font-semibold">{t('r2.gapsTitle')}</p>
                      <ul className="mt-1.5 list-disc space-y-1 pl-5 text-[13px] text-ui-text-2">{s.gaps.map((g) => <li key={g.key}>{g.text}</li>)}</ul>
                    </div>
                  )}
                </section>
              </div>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
