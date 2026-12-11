import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, CheckCircle2, GitCompare, Loader2, Trash2, XCircle } from 'lucide-react';
import AppShell from '@/components/app/AppShell';
import { useErrorText } from '@/components/app/AuditPicker';
import { EmptyState, ErrorState, LoadingBlock } from '@/components/app/States';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Checkbox } from '@/components/ui/checkbox';
import { useAuth } from '@/context/AuthContext';
import { useI18n } from '@/context/I18nContext';
import { apiFetch } from '@/lib/api';
import { scopeKey, useAuditsQuery, useInvalidateAudits, type AuditRow } from '@/lib/audits';
import { toast } from '@/hooks/use-toast';

const PAGE = 15;

export function StatusCell({ a }: { a: AuditRow }) {
  const { t } = useI18n();
  const label = t(`report.state.${a.status}`) === a.status ? a.status : t(`report.state.${a.status}`);
  if (a.status === 'running') return <span className="inline-flex items-center gap-1.5 text-ui-primary-text"><Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden />{label}</span>;
  if (a.status === 'completed') return <span className="inline-flex items-center gap-1.5 text-ui-success"><CheckCircle2 className="h-3.5 w-3.5" aria-hidden />{label}</span>;
  if (a.status === 'partial') return <span className="inline-flex items-center gap-1.5 text-ui-warning"><CheckCircle2 className="h-3.5 w-3.5" aria-hidden />{label}</span>;
  return <span className="inline-flex items-center gap-1.5 text-ui-danger"><XCircle className="h-3.5 w-3.5" aria-hidden />{label}{a.error_code ? <span className="font-mono text-xs text-ui-muted"> ({a.error_code})</span> : null}</span>;
}

export default function HistoryPage() {
  const { t, formatDate } = useI18n();
  const { me } = useAuth();
  const errText = useErrorText();
  const navigate = useNavigate();
  const invalidate = useInvalidateAudits();
  const pre = useAuditsQuery();
  const anyRunning = !!pre.data?.items.some((a) => a.status === 'running');
  const q = useAuditsQuery({ refetchInterval: anyRunning ? 15_000 : false });   // refresh only while the server reports a running audit
  const [site, setSite] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [pick, setPick] = useState<string[]>([]);
  const [toDelete, setToDelete] = useState<AuditRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const items = useMemo(() => q.data?.items ?? [], [q.data]);
  const sites = useMemo(() => Array.from(new Set(items.map((a) => a.domain || a.url))).sort(), [items]);
  const rows = items.filter((a) => !site || (a.domain || a.url) === site);
  const canCompare = !!me && (me.entitlements.comparison || (me.plan === 'admin' && !me.test_context));
  const picked = pick.map((id) => items.find((a) => a.id === id)).filter(Boolean) as AuditRow[];
  const sameScope = picked.length === 2 && scopeKey(picked[0]) === scopeKey(picked[1]);

  const toggle = (a: AuditRow) => setPick((p) => p.includes(a.id) ? p.filter((x) => x !== a.id) : [...p.slice(-1), a.id]);
  const doDelete = async () => {
    if (!toDelete) return;
    setDeleting(true);
    try { await apiFetch(`/api/audits/${toDelete.id}`, { method: 'DELETE' }); toast({ title: t('app.deleted'), description: toDelete.domain }); setPick((p) => p.filter((x) => x !== toDelete.id)); invalidate(); setToDelete(null); }
    catch (e) { toast({ title: errText(e), variant: 'destructive' }); }
    finally { setDeleting(false); }
  };
  const compare = () => {
    if (picked.length !== 2) return;
    const [a, b] = [...picked].sort((x, y) => x.created_at.localeCompare(y.created_at));
    navigate(`/app/historico/comparar?a=${a.id}&b=${b.id}`);
  };

  return (
    <AppShell wide title={t('ui.nav.history')} description={t('ui.hist.desc')}
      actions={<Link to="/app" className="ui-btn ui-btn-primary">{t('app.newAudit')}</Link>}>
      {q.isError && <ErrorState message={errText(q.error)} onRetry={() => void q.refetch()} />}
      {q.isLoading && <LoadingBlock rows={5} />}
      {q.data && items.length === 0 && <EmptyState title={t('app.empty')} text={t('ui.hist.emptyText')} action={<Link to="/app" className="ui-btn ui-btn-primary">{t('app.newAudit')}</Link>} />}

      {items.length > 0 && (
        <div className="space-y-4">
          <div className="ui-surface flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between sm:p-4">
            <label className="flex flex-wrap items-center gap-2 text-sm text-ui-muted">{t('ui.hist.site')}
              <select className="ui-select" value={site} onChange={(e) => { setSite(e.target.value); setLimit(PAGE); }}>
                <option value="">{t('common.all')}</option>{sites.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-ui-muted" aria-live="polite">{picked.length === 2 ? (sameScope ? t('ui.hist.readyCompare') : t('ui.hist.notSameScope')) : t('ui.hist.pickTwo')}</span>
              <button type="button" className="ui-btn ui-btn-secondary" disabled={!canCompare || !sameScope} onClick={compare} title={!canCompare ? t('ui.hist.compareLocked') : undefined}>
                <GitCompare className="h-4 w-4" aria-hidden />{t('ui.hist.compare')}
              </button>
            </div>
          </div>
          {!canCompare && <p className="text-xs text-ui-muted">{t('ui.hist.compareLocked')}</p>}

          {/* desktop table */}
          <div className="ui-surface hidden overflow-hidden md:block">
            <table className="ui-table">
              <caption className="sr-only">{t('ui.nav.history')}</caption>
              <thead><tr>
                <th scope="col" className="w-10"><span className="sr-only">{t('ui.hist.select')}</span></th>
                <th scope="col">{t('app.table.site')}</th><th scope="col">{t('app.table.mode')}</th><th scope="col">{t('app.table.state')}</th>
                <th scope="col" className="text-right">{t('app.table.findings')}</th><th scope="col">{t('app.table.when')}</th><th scope="col"><span className="sr-only">{t('common.actions')}</span></th>
              </tr></thead>
              <tbody>
                {rows.slice(0, limit).map((a) => (
                  <tr key={a.id} className={pick.includes(a.id) ? 'bg-ui-primary-soft' : ''}>
                    <td><Checkbox checked={pick.includes(a.id)} onCheckedChange={() => toggle(a)} disabled={!a.has_report} aria-label={t('ui.hist.selectRow', { site: a.domain })} /></td>
                    <td><span className="font-semibold text-ui-text [overflow-wrap:anywhere]">{a.domain || a.url}</span><span className="block max-w-[22rem] truncate text-xs text-ui-muted">{a.url}</span></td>
                    <td className="text-ui-text-2">{a.mode === 'deep' ? t('app.modeDeep') : t('app.modeSingle')}</td>
                    <td><StatusCell a={a} /></td>
                    <td className="ui-num text-right text-ui-text">{a.findings_count ?? '—'}</td>
                    <td className="ui-num whitespace-nowrap text-ui-text-2">{formatDate(a.created_at)}</td>
                    <td>
                      <div className="flex items-center justify-end gap-1">
                        {a.has_report ? <Link className="ui-btn ui-btn-secondary ui-btn-sm" to={`/auditorias/${a.id}`}>{t('app.open')}</Link> : <span className="text-xs text-ui-muted">{a.status === 'running' ? t('ui.hist.runningNote') : t('ui.hist.noReport')}</span>}
                        <button type="button" className="ui-icon-btn h-9 w-9 hover:text-ui-danger" onClick={() => setToDelete(a)} aria-label={`${t('app.delete')} ${a.domain}`} disabled={a.status === 'running'}><Trash2 className="h-4 w-4" aria-hidden /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* mobile cards */}
          <ul className="space-y-3 md:hidden">
            {rows.slice(0, limit).map((a) => (
              <li key={a.id} className={`ui-surface p-4 ${pick.includes(a.id) ? 'border-ui-primary' : ''}`}>
                <div className="flex items-start gap-3">
                  <Checkbox className="mt-1" checked={pick.includes(a.id)} onCheckedChange={() => toggle(a)} disabled={!a.has_report} aria-label={t('ui.hist.selectRow', { site: a.domain })} />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold [overflow-wrap:anywhere]">{a.domain || a.url}</p>
                    <p className="mt-0.5 text-xs text-ui-muted">{formatDate(a.created_at)} · {a.mode === 'deep' ? t('app.modeDeep') : t('app.modeSingle')}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm"><StatusCell a={a} /><span className="ui-num text-ui-text-2">{t('app.table.findings')}: {a.findings_count ?? '—'}</span></div>
                  </div>
                </div>
                <div className="mt-3 flex gap-2">
                  {a.has_report && <Link className="ui-btn ui-btn-secondary flex-1" to={`/auditorias/${a.id}`}>{t('app.open')}<ArrowRight className="h-4 w-4" aria-hidden /></Link>}
                  <button type="button" className="ui-btn ui-btn-danger" onClick={() => setToDelete(a)} disabled={a.status === 'running'} aria-label={`${t('app.delete')} ${a.domain}`}><Trash2 className="h-4 w-4" aria-hidden /></button>
                </div>
              </li>
            ))}
          </ul>

          {rows.length > limit && <div className="flex justify-center"><button type="button" className="ui-btn ui-btn-secondary" onClick={() => setLimit((n) => n + PAGE)}>{t('ui.diag.more', { n: Math.min(PAGE, rows.length - limit) })}</button></div>}
          {q.data && q.data.hidden_by_plan > 0 && <p className="text-sm text-ui-warning">{t('app.hiddenByPlan', { n: q.data.hidden_by_plan })}</p>}
          <p className="text-xs text-ui-muted">{t('ui.hist.exportNote')}</p>
        </div>
      )}

      <AlertDialog open={!!toDelete} onOpenChange={(o) => { if (!o && !deleting) setToDelete(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('app.confirmDelete')}</AlertDialogTitle>
            <AlertDialogDescription>{t('ui.hist.deleteText', { site: toDelete?.domain || '', date: toDelete ? formatDate(toDelete.created_at) : '' })}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>{t('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction onClick={(e) => { e.preventDefault(); void doDelete(); }} disabled={deleting} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              {deleting && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}{t('app.delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppShell>
  );
}
