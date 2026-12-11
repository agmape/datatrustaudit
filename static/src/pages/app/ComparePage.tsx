import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertTriangle, MinusCircle, PlusCircle, Repeat, CircleDashed } from 'lucide-react';
import AppShell from '@/components/app/AppShell';
import { useErrorText } from '@/components/app/AuditPicker';
import { ErrorState, LoadingBlock, RestrictedState } from '@/components/app/States';
import { useAuth } from '@/context/AuthContext';
import { useI18n } from '@/context/I18nContext';
import { scopeKey, useAuditReportQuery, useAuditsQuery } from '@/lib/audits';
import { findingViews, type FindingView } from '@/lib/findingState';
import { normalizeReport } from '@/components/audit/report/advisor';
import type { AuditReport } from '@/components/audit/types';
import { StateBadge } from './Diagnostics';

/** What makes the same problem "the same" across two runs: the rule, the vendor and the main subject of the data. */
const signature = (v: FindingView) => [v.f.rule_id, v.f.vendor || '', v.f.data?.event || '', v.f.data?.measurement_id || v.f.data?.id || ''].join('|');
const scenarios = (r: AuditReport) => (['accept', 'reject'] as const).filter((p) => r.consent?.phases?.[p]?.interaction?.status === 'performed').join(',');

export default function ComparePage() {
  const { t, language, formatDate } = useI18n();
  const { me } = useAuth();
  const errText = useErrorText();
  const [params] = useSearchParams();
  const aId = params.get('a'); const bId = params.get('b');
  const list = useAuditsQuery();
  const A = useAuditReportQuery(aId); const B = useAuditReportQuery(bId);
  const rowA = list.data?.items.find((x) => x.id === aId); const rowB = list.data?.items.find((x) => x.id === bId);
  const canCompare = !!me && (me.entitlements.comparison || (me.plan === 'admin' && !me.test_context));

  const result = useMemo(() => {
    if (!A.data || !B.data || !rowA || !rowB) return null;
    const ra = normalizeReport(A.data); const rb = normalizeReport(B.data);
    const reasons: string[] = [];
    if (scopeKey(rowA) !== scopeKey(rowB)) reasons.push(t('ui.cmp.r.scope'));
    if (!!ra.capabilities?.runtime_js !== !!rb.capabilities?.runtime_js) reasons.push(t('ui.cmp.r.runtime'));
    if (scenarios(ra) !== scenarios(rb)) reasons.push(t('ui.cmp.r.consent'));
    if (ra.visibility?.full !== rb.visibility?.full || ra.visibility?.percent !== rb.visibility?.percent) reasons.push(t('ui.cmp.r.visibility'));
    const va = findingViews(ra, language); const vb = findingViews(rb, language);
    const solid = (v: FindingView) => v.state === 'problem' || v.state === 'confirm';
    const sa = new Map(va.filter(solid).map((v) => [signature(v), v])); const sb = new Map(vb.filter(solid).map((v) => [signature(v), v]));
    const appeared = [...sb.entries()].filter(([k]) => !sa.has(k)).map(([, v]) => v);
    const gone = [...sa.entries()].filter(([k]) => !sb.has(k)).map(([, v]) => v);
    const kept = [...sb.entries()].filter(([k]) => sa.has(k)).map(([, v]) => v);
    const unverified = vb.filter((v) => v.state === 'notVerified' || v.state === 'blocked');
    return { reasons, appeared, gone, kept, unverified };
  }, [A.data, B.data, rowA, rowB, language, t]);

  const Group = ({ title, icon: Icon, items, empty, tone }: { title: string; icon: typeof PlusCircle; items: FindingView[]; empty: string; tone: string }) => (
    <section className="ui-surface p-5" aria-label={title}>
      <h2 className={`flex items-center gap-2 text-base font-bold ${tone}`}><Icon className="h-5 w-5" aria-hidden />{title} <span className="ui-num text-ui-muted">({items.length})</span></h2>
      {items.length === 0 ? <p className="mt-3 text-sm text-ui-muted">{empty}</p> : (
        <ul className="mt-3 space-y-2">{items.map((v) => (
          <li key={v.f.id} className="ui-soft flex flex-wrap items-start gap-2 p-3 text-sm"><StateBadge state={v.state} /><span className="min-w-0 flex-1 font-medium text-ui-text">{v.item?.title || v.f.localized?.title || v.f.title}</span></li>
        ))}</ul>
      )}
    </section>
  );

  return (
    <AppShell title={t('ui.cmp.title')} description={t('ui.cmp.desc')} back={{ to: '/app/historico', label: t('ui.nav.history') }}
      context={rowA && rowB ? <p className="text-sm text-ui-muted">{rowA.domain} · {formatDate(rowA.created_at)} → {formatDate(rowB.created_at)}</p> : undefined}>
      {!canCompare ? <RestrictedState title={t('ui.cmp.lockedTitle')} text={t('ui.hist.compareLocked')} action={<Link to="/configuracoes#planos" className="ui-btn ui-btn-secondary">{t('visibility.comparePlans')}</Link>} /> : (
        <>
          {(A.isLoading || B.isLoading || list.isLoading) && <LoadingBlock rows={3} />}
          {(A.isError || B.isError) && <ErrorState message={errText(A.error || B.error)} onRetry={() => { void A.refetch(); void B.refetch(); }} />}
          {list.data && (!rowA || !rowB) && <ErrorState message={t('ui.cmp.missing')} />}
          {result && result.reasons.length > 0 && (
            <div role="status" className="ui-surface border-ui-warning p-5">
              <p className="flex items-center gap-2 font-semibold text-ui-warning"><AlertTriangle className="h-5 w-5" aria-hidden />{t('ui.cmp.notComparable')}</p>
              <ul className="mt-2 list-disc space-y-1 pl-6 text-sm text-ui-text-2">{result.reasons.map((x) => <li key={x}>{x}</li>)}</ul>
              <p className="mt-2 text-sm text-ui-muted">{t('ui.cmp.notComparableNote')}</p>
            </div>
          )}
          {result && result.reasons.length === 0 && (
            <div className="grid gap-4 lg:grid-cols-2">
              <Group title={t('ui.cmp.appeared')} icon={PlusCircle} items={result.appeared} empty={t('ui.cmp.none')} tone="text-ui-danger" />
              <Group title={t('ui.cmp.gone')} icon={MinusCircle} items={result.gone} empty={t('ui.cmp.none')} tone="text-ui-success" />
              <Group title={t('ui.cmp.kept')} icon={Repeat} items={result.kept} empty={t('ui.cmp.none')} tone="text-ui-text" />
              <Group title={t('ui.cmp.unverified')} icon={CircleDashed} items={result.unverified} empty={t('ui.cmp.none')} tone="text-ui-muted" />
              <p className="text-xs text-ui-muted lg:col-span-2">{t('ui.cmp.goneNote')}</p>
            </div>
          )}
        </>
      )}
    </AppShell>
  );
}
