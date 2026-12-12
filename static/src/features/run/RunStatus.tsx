import { lazy, Suspense, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowRight, CheckCircle2, CircleDashed, Loader2, RefreshCw, RotateCcw, WifiOff, XCircle } from 'lucide-react';
import { useI18n } from '@/context/I18nContext';
import { usePageVisible } from '@/lib/motion';
import { ACTIVE, useRun, type RunPhase } from './RunContext';

// The full report only renders here for an unsaved result, so it is loaded on demand.
const ReportView = lazy(() => import('@/components/audit/ReportView'));

const hostOf = (u: string) => { try { return new URL(u).host; } catch { return u; } };

/** Wall-clock time since the request was sent. It is NOT a percentage of work done, and it is not announced. */
function Elapsed({ since }: { since: number }) {
  const visible = usePageVisible();
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!visible) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [visible]);
  const s = Math.max(0, Math.floor((now - since) / 1000));
  return <span className="ui-num">{Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}</span>;
}

const TONE: Record<RunPhase, { icon: typeof Loader2; cls: string }> = {
  idle: { icon: CircleDashed, cls: 'text-ui-muted' },
  starting: { icon: Loader2, cls: 'text-ui-primary-text' },
  running: { icon: Loader2, cls: 'text-ui-primary-text' },
  reconciling: { icon: RefreshCw, cls: 'text-ui-primary-text' },
  connection_lost: { icon: WifiOff, cls: 'text-ui-warning' },
  completed: { icon: CheckCircle2, cls: 'text-ui-success' },
  partial: { icon: AlertTriangle, cls: 'text-ui-warning' },
  failed: { icon: XCircle, cls: 'text-ui-danger' },
  quota: { icon: AlertTriangle, cls: 'text-ui-warning' },
  need_auth: { icon: AlertTriangle, cls: 'text-ui-warning' },
};

/**
 * Status of the current audit, faithful to what the backend reports (see RunContext).
 * Mounted = "open the report when it finishes" (the run itself survives navigation).
 */
export default function RunStatus({ className = '' }: { className?: string }) {
  const { t, formatDate, formatDay } = useI18n();
  const { state, reset, retryStatus, watch, start } = useRun();
  useEffect(() => watch(), [watch]);
  const { phase, opts } = state;
  if (phase === 'idle' || !opts) return null;
  if (phase === 'need_auth') return null;     // the form shows the sign-up / sign-in card

  const active = ACTIVE.includes(phase);
  const { icon: Icon, cls } = TONE[phase];
  const confirmed = !!state.serverId;
  const label = phase === 'running' && !confirmed ? t('ui.run.phase.sent') : t(`ui.run.phase.${phase}`);
  const explain = phase === 'failed' || phase === 'quota' ? state.error?.message : phase === 'running' && !confirmed ? t('ui.run.explain.sent') : t(`ui.run.explain.${phase}`);
  const includes = [
    opts.mode === 'deep' ? t('ui.run.inc.deep', { n: opts.maxPages ?? 2 }) : t('ui.run.inc.single'),
    t('ui.run.inc.browser'),
    opts.consent ? t('ui.run.inc.consent') : t('ui.run.inc.noConsent'),
    t('ui.run.inc.organize'),
  ];
  const ev = state.lastEvent;

  return (
    <section className={`ui-surface ui-enter overflow-hidden ${className}`} aria-labelledby="run-title">
      {active && <div className="ui-progress-indeterminate rounded-none" role="progressbar" aria-label={t('ui.run.progressLabel')} aria-valuetext={label} />}
      <div className="p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="ui-eyebrow">{t('ui.run.eyebrow')}</p>
            <h2 id="run-title" className="mt-1 truncate text-lg font-bold [overflow-wrap:anywhere]">{hostOf(opts.url)}</h2>
            <p className="mt-0.5 text-sm text-ui-muted [overflow-wrap:anywhere]">{opts.url}</p>
          </div>
          <p className={`inline-flex items-center gap-2 rounded-full border border-ui-border bg-ui-soft px-3 py-1 text-sm font-semibold ${cls}`} aria-live="polite">
            <Icon className={`h-4 w-4 ${phase === 'starting' || phase === 'running' || phase === 'reconciling' ? 'animate-spin motion-reduce:animate-none' : ''}`} aria-hidden />
            {label}
          </p>
        </div>

        <p className="mt-4 max-w-2xl text-[15px] text-ui-text-2">{explain}</p>
        {phase === 'quota' && state.error?.renewsAt && <p className="mt-1 text-sm text-ui-muted">{t('quota.renewsOn', { date: formatDay(state.error.renewsAt) })}</p>}

        <dl className="mt-5 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-3">
          <div><dt className="text-ui-muted">{t('ui.run.reference')}</dt>
            <dd className="mt-0.5 font-mono text-[13px] text-ui-text">{state.serverId ? state.serverId.slice(0, 8) : t('ui.run.referencePending')}</dd></div>
          <div><dt className="text-ui-muted">{t('ui.run.lastEvent')}</dt>
            <dd className="mt-0.5 text-ui-text">{ev ? `${t(`ui.run.event.${ev.kind}`)} · ${new Date(ev.at).toLocaleTimeString()}` : '—'}</dd></div>
          {state.startedAt && <div><dt className="text-ui-muted">{active ? t('ui.run.elapsed') : t('ui.run.startedAt')}</dt>
            <dd className="mt-0.5 text-ui-text">{active ? <Elapsed since={state.startedAt} /> : formatDate(new Date(state.startedAt).toISOString())}</dd></div>}
        </dl>

        {active && (
          <div className="mt-5 rounded-[12px] border border-ui-border bg-ui-soft p-4">
            <p className="text-sm font-semibold text-ui-text">{t('ui.run.includesTitle')}</p>
            <ul className="mt-2 grid gap-1.5 text-sm text-ui-text-2 sm:grid-cols-2">
              {includes.map((x) => <li key={x} className="flex gap-2"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-ui-cyan" aria-hidden />{x}</li>)}
            </ul>
            <p className="mt-3 text-xs text-ui-muted">{t('ui.run.noPercent')}</p>
          </div>
        )}

        <div className="mt-5 flex flex-wrap gap-2">
          {(phase === 'completed' || phase === 'partial') && state.resultId && (
            <Link to={`/auditorias/${state.resultId}`} className="ui-btn ui-btn-primary">{t('ui.run.openReport')}<ArrowRight className="h-4 w-4" aria-hidden /></Link>
          )}
          {phase === 'connection_lost' && <button type="button" onClick={retryStatus} className="ui-btn ui-btn-primary"><RefreshCw className="h-4 w-4" aria-hidden />{t('ui.run.checkAgain')}</button>}
          {phase === 'failed' && !['RUN_NOT_FOUND'].includes(state.error?.code || '') && (
            <button type="button" onClick={() => { reset(); void start(opts); }} className="ui-btn ui-btn-primary"><RotateCcw className="h-4 w-4" aria-hidden />{t('common.retry')}</button>
          )}
          {phase === 'quota' && state.error?.code !== 'EMAIL_NOT_VERIFIED' && <Link to="/configuracoes#planos" className="ui-btn ui-btn-secondary">{t('visibility.comparePlans')}</Link>}
          {(active || phase === 'failed') && <Link to="/app/historico" className="ui-btn ui-btn-secondary">{t('ui.run.seeHistory')}</Link>}
          {!active && <button type="button" onClick={reset} className="ui-btn ui-btn-ghost">{t('ui.run.dismiss')}</button>}
        </div>
      </div>
      {state.result && !state.resultId && (
        <div className="border-t border-ui-border p-4 sm:p-6"><Suspense fallback={null}><ReportView r={state.result} /></Suspense></div>
      )}
    </section>
  );
}
