import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowUpRight, Info, RotateCcw } from 'lucide-react';
import AppShell from '@/components/app/AppShell';
import AuditPicker, { useErrorText, useSelectedAudit } from '@/components/app/AuditPicker';
import { EmptyState, ErrorState, LoadingBlock } from '@/components/app/States';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { CopyButton } from '@/components/audit/report/ui';
import { managerSummary, normalizeReport, planMessage, type AdvisorItem } from '@/components/audit/report/advisor';
import { useI18n } from '@/context/I18nContext';
import { useAuditReportQuery, useAuditTasksQuery, useSaveTask, type SavedTask, type TaskStatus } from '@/lib/audits';
import { ACTIVE, useRun } from '@/features/run/RunContext';
import { StateBadge } from './Diagnostics';

type Saver = (key: string, value: { owner: string | null; status: TaskStatus }) => Promise<SavedTask>;

/** Owner + status of one task, saved on the server for this audit. */
function TaskTracker({ taskKey, saved, save }: { taskKey: string; saved?: SavedTask; save: Saver }) {
  const { t } = useI18n();
  const [owner, setOwner] = useState(saved?.owner ?? '');
  const [status, setStatus] = useState<TaskStatus>(saved?.status ?? 'todo');
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  useEffect(() => { setOwner(saved?.owner ?? ''); setStatus(saved?.status ?? 'todo'); }, [saved?.owner, saved?.status]);
  const labels: Record<TaskStatus, string> = { todo: t('ui.plan.st_todo'), doing: t('ui.plan.st_doing'), done: t('ui.plan.st_done') };
  const persist = async (next: { owner: string; status: TaskStatus }) => {
    if ((next.owner.trim() || null) === (saved?.owner ?? null) && next.status === (saved?.status ?? 'todo')) return;
    setState('saving');
    try { await save(taskKey, { owner: next.owner.trim() || null, status: next.status }); setState('saved'); }
    catch { setState('error'); }
  };
  return (
    <div className="mt-4 flex flex-wrap items-end gap-3">
      <label className="text-sm"><span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ui-muted">{t('ui.plan.owner')}</span>
        <input className="ui-input w-56 px-3 text-sm" value={owner} maxLength={120}
          placeholder={t('ui.plan.ownerPlaceholder')} onChange={(e) => setOwner(e.target.value)}
          onBlur={() => void persist({ owner, status })} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} /></label>
      <label className="text-sm"><span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ui-muted">{t('ui.plan.status')}</span>
        <select className="ui-input w-auto px-3 text-sm" value={status}
          onChange={(e) => { const v = e.target.value as TaskStatus; setStatus(v); void persist({ owner, status: v }); }}>
          {(['todo', 'doing', 'done'] as TaskStatus[]).map((v) => <option key={v} value={v}>{labels[v]}</option>)}
        </select></label>
      <span role="status" className={`pb-3 text-xs ${state === 'error' ? 'text-red-500' : 'text-ui-muted'}`}>
        {state === 'saving' ? t('ui.plan.saving') : state === 'saved' ? t('ui.plan.saved') : state === 'error' ? t('ui.plan.saveError') : ''}
      </span>
    </div>
  );
}

function Task({ it, n, auditId, question, saved, save }: { it: AdvisorItem; n: number; auditId: string; question?: boolean; saved?: SavedTask; save: Saver }) {
  const { t } = useI18n();
  return (
    <li className="ui-surface p-5 sm:p-6">
      <div className="flex gap-4">
        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold ${n === 1 && !question ? 'bg-ui-primary text-white' : 'bg-ui-primary-soft text-ui-primary-text'}`} aria-hidden>{n}</span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <StateBadge state={question ? 'confirm' : 'problem'} />
            <span className="ui-badge ui-badge-neutral">{t(`ui.who.${it.who}`)}</span>
            {it.findings.length > 1 && <span className="text-xs text-ui-muted">{t('ui.plan.occurrences', { n: it.findings.length })}</span>}
          </div>
          <h3 className="mt-2.5 text-[17px] font-semibold leading-snug text-ui-text">{question ? it.question : it.title}</h3>
          {!question && <p className="mt-1 text-[14.5px] text-ui-text-2"><span className="font-semibold text-ui-text">{t('ui.plan.why')} </span>{it.consequence}</p>}
          <dl className="mt-4 grid gap-4 text-[14.5px] md:grid-cols-2">
            <div className="ui-soft p-3.5"><dt className="text-xs font-semibold uppercase tracking-wide text-ui-muted">{t('r2.whatToDo')}</dt><dd className="mt-1 text-ui-text-2">{it.action}</dd></div>
            <div className="ui-soft p-3.5"><dt className="text-xs font-semibold uppercase tracking-wide text-ui-muted">{t('ui.plan.validate')}</dt><dd className="mt-1 text-ui-text-2">{it.validate}</dd></div>
          </dl>
          <Link to={`/app/diagnosticos?auditoria=${auditId}&achado=${encodeURIComponent(it.primary.id)}`} className="ui-link mt-4 inline-flex items-center gap-1 text-sm">
            {t('ui.plan.origin', { id: it.primary.id })}<ArrowUpRight className="h-4 w-4" aria-hidden />
          </Link>
          <TaskTracker taskKey={it.key} saved={saved} save={save} />
        </div>
      </div>
    </li>
  );
}

export default function ActionPlanPage() {
  const { t, language, formatDay } = useI18n();
  const errText = useErrorText();
  const navigate = useNavigate();
  const { state, start } = useRun();
  const { q, withReport, selected, select } = useSelectedAudit();
  const rep = useAuditReportQuery(selected?.id);
  const r = useMemo(() => (rep.data ? normalizeReport(rep.data) : null), [rep.data]);
  const s = useMemo(() => (r ? managerSummary(r, language) : null), [r, language]);
  const [confirm, setConfirm] = useState(false);
  const tasksQ = useAuditTasksQuery(selected?.id);
  const save = useSaveTask(selected?.id);
  const savedBy = useMemo(() => new Map((tasksQ.data?.tasks ?? []).map((x) => [x.key, x])), [tasksQ.data]);
  const actions = s ? s.items.filter((i) => i.kind === 'priority') : [];
  const questions = s?.questions ?? [];
  const date = r ? formatDay(r.finished_at || r.started_at) : '';
  const busy = ACTIVE.includes(state.phase);

  const revalidate = () => {
    if (!selected) return;
    void start({ url: selected.url, mode: selected.mode === 'deep' ? 'deep' : 'single', consent: true, maxPages: r?.pages.length && r.pages.length > 1 ? r.pages.length : undefined });
    navigate('/app');
  };

  return (
    <AppShell title={t('ui.nav.plan')} description={t('ui.plan.desc')}
      context={<AuditPicker items={withReport} value={selected?.id ?? null} onChange={select} />}
      actions={selected && s ? (
        <>
          {[...actions, ...questions].length > 0 && <CopyButton text={planMessage([...actions, ...questions], r!, language, date)} label={t('r2.copyPlan')} />}
          <button type="button" className="ui-btn ui-btn-primary" onClick={() => setConfirm(true)} disabled={busy}><RotateCcw className="h-4 w-4" aria-hidden />{t('ui.plan.revalidate')}</button>
        </>
      ) : undefined}>
      {q.isError && <ErrorState message={errText(q.error)} onRetry={() => void q.refetch()} />}
      {(q.isLoading || rep.isLoading) && <LoadingBlock rows={4} />}
      {rep.isError && <ErrorState message={errText(rep.error)} onRetry={() => void rep.refetch()} />}
      {q.data && !selected && <EmptyState title={t('ui.overview.emptyTitle')} text={t('ui.plan.empty')} action={<Link to="/app" className="ui-btn ui-btn-primary">{t('app.newAudit')}</Link>} />}

      {s && selected && (
        <div className="space-y-6">
          <p className="flex items-start gap-2 rounded-[12px] border border-ui-border bg-ui-soft px-4 py-3 text-sm text-ui-text-2"><Info className="mt-0.5 h-4 w-4 shrink-0 text-ui-primary-text" aria-hidden />{t('ui.plan.persistNote')}</p>

          <section aria-labelledby="pa-title">
            <h2 id="pa-title" className="mb-3 text-base font-bold">{t('ui.plan.actionsTitle', { n: actions.length })}
              {actions.length > 0 && <span className="ml-2 text-sm font-normal text-ui-muted">{t('ui.plan.progress', { done: actions.filter((a) => savedBy.get(a.key)?.status === 'done').length, n: actions.length })}</span>}</h2>
            {actions.length === 0 ? <EmptyState title={s.scanFailed ? t('r2.noPrioritiesFailed') : t('r2.planEmpty')} text={questions.length ? t('ui.plan.onlyQuestions') : undefined} />
              : <ol className="space-y-4">{actions.map((it, i) => <Task key={it.key} it={it} n={i + 1} auditId={selected.id} saved={savedBy.get(it.key)} save={save} />)}</ol>}
          </section>

          {questions.length > 0 && (
            <section aria-labelledby="pq-title">
              <h2 id="pq-title" className="mb-1 text-base font-bold">{t('r2.questionsTitle')}</h2>
              <p className="mb-3 text-sm text-ui-muted">{t('r2.questionsIntro')}</p>
              <ol className="space-y-4">{questions.map((it, i) => <Task key={it.key} it={it} n={actions.length + i + 1} auditId={selected.id} question saved={savedBy.get(it.key)} save={save} />)}</ol>
            </section>
          )}
        </div>
      )}

      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('ui.plan.revalidateTitle')}</AlertDialogTitle>
            <AlertDialogDescription>{t('ui.plan.revalidateText', { site: selected?.url || '' })}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction onClick={revalidate}>{t('ui.plan.revalidateConfirm')}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppShell>
  );
}
