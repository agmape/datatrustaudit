import { useId } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useI18n } from '@/context/I18nContext';
import { ApiError } from '@/lib/api';
import { FINISHED_OK, latestWithReport, useAuditsQuery, type AuditRow } from '@/lib/audits';

/** Which audit a page is about: ?auditoria=<id> (shareable), else the latest finished audit with a report. */
export function useSelectedAudit() {
  const [params, setParams] = useSearchParams();
  const q = useAuditsQuery();
  const withReport = (q.data?.items ?? []).filter((a) => a.has_report && FINISHED_OK.includes(a.status));
  const wanted = params.get('auditoria');
  const selected: AuditRow | null = (wanted ? withReport.find((a) => a.id === wanted) : null) ?? latestWithReport(q.data?.items) ?? null;
  const select = (id: string) => { const p = new URLSearchParams(params); p.set('auditoria', id); p.delete('achado'); setParams(p, { replace: false }); };
  return { q, withReport, selected, wantedMissing: !!wanted && !!q.data && !withReport.some((a) => a.id === wanted), select };
}

export const useErrorText = () => {
  const { t } = useI18n();
  return (e: unknown) => {
    const code = e instanceof ApiError ? e.code : (e as { code?: string } | null)?.code || 'UNKNOWN';
    const v = t(`errors.${code}`);
    return v === code ? t('errors.UNKNOWN') : v;
  };
};

export default function AuditPicker({ items, value, onChange }: { items: AuditRow[]; value: string | null; onChange: (id: string) => void }) {
  const { t, formatDate } = useI18n();
  const id = useId();
  if (items.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <label htmlFor={id} className="text-ui-muted">{t('ui.picker.label')}</label>
      <select id={id} className="ui-select max-w-[min(100%,28rem)]" value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
        {items.map((a) => <option key={a.id} value={a.id}>{a.domain || a.url} · {formatDate(a.created_at)}{a.status === 'partial' ? ` · ${t('report.state.partial')}` : ''}</option>)}
      </select>
    </div>
  );
}
