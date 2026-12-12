import { useParams, useLocation } from 'react-router-dom';
import { CheckCircle2 } from 'lucide-react';
import AppShell from '@/components/app/AppShell';
import AuditErrorBoundary from '@/components/AuditErrorBoundary';
import ReportView from '@/components/audit/ReportView';
import AssistantChat from '@/components/audit/AssistantChat';
import { ErrorState, LoadingBlock } from '@/components/app/States';
import { useI18n } from '@/context/I18nContext';
import { ApiError } from '@/lib/api';
import { useAuditReportQuery } from '@/lib/audits';

/** /auditorias/:id — reopens a saved audit (re-rendered in the CURRENT language from the stored canonical report). */
export default function AuditView() {
  const { id } = useParams();
  const justSaved = !!(useLocation().state as { justSaved?: boolean } | null)?.justSaved;
  const { t } = useI18n();
  const q = useAuditReportQuery(id);
  const err = q.error as (ApiError & { code?: string }) | null;
  const errMsg = err ? (err.code === 'NO_REPORT' ? t('app.noReport') : t(`errors.${err.code}`) === err.code ? t('app.reopenFail') : t(`errors.${err.code}`)) : '';
  return (
    <AppShell wide title={t('ui.report.title')} back={{ to: '/app/historico', label: t('ui.nav.history') }}
      actions={justSaved ? <p className="ui-badge ui-badge-success ui-pop" role="status"><CheckCircle2 className="h-3.5 w-3.5" aria-hidden />{t('scanForm.saved')}</p> : undefined}>
      {q.isLoading && <LoadingBlock rows={4} />}
      {q.isError && <ErrorState message={errMsg} onRetry={err?.code === 'NO_REPORT' || err?.code === 'NOT_FOUND' ? undefined : () => void q.refetch()} />}
      {q.data && <AuditErrorBoundary><ReportView r={q.data} /><AssistantChat report={q.data} /></AuditErrorBoundary>}
    </AppShell>
  );
}
