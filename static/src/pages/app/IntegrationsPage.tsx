import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, CircleDashed, Link2Off, MinusCircle, Radar } from 'lucide-react';
import AppShell from '@/components/app/AppShell';
import GtmImport from '@/components/app/GtmImport';
import AuditPicker, { useErrorText, useSelectedAudit } from '@/components/app/AuditPicker';
import { EmptyState, ErrorState, LoadingBlock } from '@/components/app/States';
import { useI18n } from '@/context/I18nContext';
import { useAuditReportQuery } from '@/lib/audits';
import { normalizeReport, vendorName } from '@/components/audit/report/advisor';

const CONNECTION_STATES = ['active', 'expired', 'unavailable', 'notConfigured'] as const;

/**
 * Two different things, kept apart on purpose:
 *  1. technologies DETECTED on the site by the last audit (evidence, no account access);
 *  2. accounts CONNECTED by authorization — not offered in this version, so there is no "Connect" button.
 */
export default function IntegrationsPage() {
  const { t } = useI18n();
  const errText = useErrorText();
  const { q, withReport, selected, select } = useSelectedAudit();
  const rep = useAuditReportQuery(selected?.id);
  const tags = useMemo(() => (rep.data ? normalizeReport(rep.data).tags : []), [rep.data]);

  return (
    <AppShell wide title={t('ui.nav.integrations')} description={t('ui.int.desc')}>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <section aria-labelledby="det-title" className="space-y-4">
          <div>
            <h2 id="det-title" className="text-base font-bold">{t('ui.int.detected')}</h2>
            <p className="mt-1 text-sm text-ui-muted">{t('ui.int.detectedNote')}</p>
            <div className="mt-3"><AuditPicker items={withReport} value={selected?.id ?? null} onChange={select} /></div>
          </div>
          {q.isError && <ErrorState message={errText(q.error)} onRetry={() => void q.refetch()} />}
          {(q.isLoading || rep.isLoading) && <LoadingBlock rows={3} />}
          {rep.isError && <ErrorState message={errText(rep.error)} onRetry={() => void rep.refetch()} />}
          {q.data && !selected && <EmptyState icon={Radar} title={t('ui.overview.emptyTitle')} text={t('ui.int.noAudit')} action={<Link to="/app" className="ui-btn ui-btn-primary">{t('app.newAudit')}</Link>} />}
          {rep.data && tags.length === 0 && <EmptyState title={t('ui.int.noneDetected')} text={t('ui.int.noneDetectedNote')} />}
          {tags.length > 0 && (
            <ul className="grid gap-3 sm:grid-cols-2">
              {tags.map((tg) => (
                <li key={tg.vendor_id + tg.ids.join()} className="ui-surface p-4">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-semibold text-ui-text">{vendorName(tg.vendor_id || tg.technology)}</p>
                    <span className="text-xs text-ui-muted">{tg.category_label || tg.category}</span>
                  </div>
                  {tg.ids.length > 0 && <p className="mt-1.5 font-mono text-[12.5px] text-ui-text-2 [overflow-wrap:anywhere]">{tg.ids.join(', ')}</p>}
                  <p className="mt-3 text-sm">
                    {tg.observed_firing === true && <span className="inline-flex items-center gap-1.5 text-ui-success"><CheckCircle2 className="h-4 w-4" aria-hidden />{t('ui.int.firing')}</span>}
                    {tg.observed_firing === false && <span className="inline-flex items-center gap-1.5 text-ui-muted"><MinusCircle className="h-4 w-4" aria-hidden />{t('ui.int.notFiring')}</span>}
                    {tg.observed_firing == null && <span className="inline-flex items-center gap-1.5 text-ui-muted"><CircleDashed className="h-4 w-4" aria-hidden />{t('ui.int.firingUnknown')}</span>}
                  </p>
                </li>
              ))}
            </ul>
          )}
          {tags.length > 0 && <p className="text-xs text-ui-muted">{t('ui.int.notReceived')}</p>}
          <div className="pt-4"><GtmImport auditId={selected?.id ?? null} /></div>
        </section>

        <section aria-labelledby="con-title" className="space-y-4">
          <div>
            <h2 id="con-title" className="text-base font-bold">{t('ui.int.connected')}</h2>
            <p className="mt-1 text-sm text-ui-muted">{t('ui.int.connectedNote')}</p>
          </div>
          <div className="ui-surface p-5">
            <p className="flex items-center gap-2 font-semibold text-ui-text"><Link2Off className="h-5 w-5 text-ui-muted" aria-hidden />{t('ui.int.noneAvailable')}</p>
            <p className="mt-1.5 text-sm text-ui-text-2">{t('ui.int.noneAvailableText')}</p>
          </div>
          <div className="ui-surface p-5">
            <p className="text-sm font-semibold">{t('ui.int.legend')}</p>
            <dl className="mt-3 space-y-2.5 text-sm">
              {CONNECTION_STATES.map((k) => <div key={k}><dt className="font-medium text-ui-text">{t(`ui.int.state.${k}.t`)}</dt><dd className="text-ui-muted">{t(`ui.int.state.${k}.d`)}</dd></div>)}
            </dl>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
