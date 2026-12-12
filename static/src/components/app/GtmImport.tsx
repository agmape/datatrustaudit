import { ChangeEvent, useRef, useState } from 'react';
import { FileUp, Loader2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useI18n } from '@/context/I18nContext';
import { useErrorText } from '@/components/app/AuditPicker';

interface Check { code: string; severity: 'problem' | 'confirm' | 'info'; count: number; items: string[] }
export interface GtmResult {
  container: { public_id?: string | null; name?: string | null; export_time?: string | null; counts: { tags: number; triggers: number; variables: number; paused: number } };
  configured_ids: string[];
  checks: Check[];
  cross_check: null | { container_observed: boolean | null; configured_not_observed: string[]; observed_not_in_container: string[]; other_containers: string[] };
}

const MAX = 5 * 1024 * 1024;
const VENDORS: Record<string, string> = { meta_pixel: 'Meta Pixel', gtag: 'gtag.js', tiktok: 'TikTok', linkedin: 'LinkedIn', hotjar: 'Hotjar', clarity: 'Microsoft Clarity' };
const SEV_CLASS: Record<Check['severity'], string> = { problem: 'ui-badge-danger', confirm: 'ui-badge-warning', info: 'ui-badge-neutral' };

/** Upload of a GTM container export (JSON). Analysed on the server in memory; the file is never stored. */
export default function GtmImport({ auditId }: { auditId: string | null }) {
  const { t } = useI18n();
  const errText = useErrorText();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [res, setRes] = useState<GtmResult | null>(null);

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setError(null); setRes(null);
    if (f.size > MAX) return setError(t('ui.gtm.tooLarge'));
    setBusy(true);
    try {
      const qs = auditId ? `?audit_id=${encodeURIComponent(auditId)}` : '';
      setRes(await apiFetch<GtmResult>(`/api/gtm/analyze${qs}`, { method: 'POST', body: await f.text(), headers: { 'Content-Type': 'application/json' } }));
    } catch (err: any) {
      setError(err?.code === 'GTM_INVALID' ? t('ui.gtm.invalid') : err?.code === 'GTM_TOO_LARGE' ? t('ui.gtm.tooLarge') : errText(err));
    } finally { setBusy(false); }
  };

  const sev = { problem: t('ui.gtm.sev.problem'), confirm: t('ui.gtm.sev.confirm'), info: t('ui.gtm.sev.info') };
  const x = res?.cross_check;
  return (
    <section aria-labelledby="gtm-title" className="space-y-4">
      <div>
        <h2 id="gtm-title" className="text-base font-bold">{t('ui.gtm.title')}</h2>
        <p className="mt-1 text-sm text-ui-muted">{t('ui.gtm.intro')}</p>
      </div>
      <div className="ui-surface flex flex-wrap items-center gap-3 p-5">
        <input ref={input} type="file" accept="application/json,.json" className="sr-only" aria-label={t('ui.gtm.choose')} onChange={(e) => void onFile(e)} />
        <button type="button" className="ui-btn ui-btn-primary" disabled={busy} onClick={() => input.current?.click()}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <FileUp className="h-4 w-4" aria-hidden />}{busy ? t('ui.gtm.analyzing') : t('ui.gtm.choose')}
        </button>
        <p className="text-xs text-ui-muted">{t('ui.gtm.privacy')}</p>
      </div>
      {error && <p role="alert" className="rounded-[12px] border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm">{error}</p>}
      {res && (
        <div className="space-y-4" role="region" aria-label={t('ui.gtm.resultTitle')}>
          <div className="ui-surface p-5">
            <p className="font-semibold text-ui-text">{res.container.name || t('ui.gtm.container')} {res.container.public_id && <span className="font-mono text-sm text-ui-muted">{res.container.public_id}</span>}</p>
            <p className="mt-1 text-sm text-ui-text-2">{t('ui.gtm.counts', { tags: res.container.counts.tags, triggers: res.container.counts.triggers, variables: res.container.counts.variables })}</p>
            {res.configured_ids.length > 0 && <p className="mt-2 font-mono text-[12.5px] text-ui-text-2 [overflow-wrap:anywhere]">{res.configured_ids.join(', ')}</p>}
          </div>
          {res.checks.length === 0 && <p className="ui-surface p-5 text-sm">{t('ui.gtm.noIssues')}</p>}
          <ul className="space-y-3">
            {res.checks.map((c) => (
              <li key={c.code} className="ui-surface p-5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`ui-badge ${SEV_CLASS[c.severity]}`}>{sev[c.severity]}</span>
                  <h3 className="font-semibold text-ui-text">{t(`ui.gtm.check.${c.code.startsWith('hardcoded_') ? 'hardcoded' : c.code}.t`, { n: c.count, vendor: VENDORS[c.code.replace('hardcoded_', '')] ?? c.code.replace('hardcoded_', '') })}</h3>
                </div>
                <p className="mt-1 text-sm text-ui-text-2">{t(`ui.gtm.check.${c.code.startsWith('hardcoded_') ? 'hardcoded' : c.code}.d`)}</p>
                <ul className="mt-2 list-disc space-y-0.5 pl-5 text-sm text-ui-text-2">{c.items.map((i) => <li key={i} className="[overflow-wrap:anywhere]">{i}</li>)}</ul>
              </li>
            ))}
          </ul>
          {x && (
            <div className="ui-surface p-5 text-sm">
              <p className="font-semibold text-ui-text">{t('ui.gtm.crossTitle')}</p>
              {x.container_observed === true && <p className="mt-1.5 text-ui-success">{t('ui.gtm.crossContainerYes')}</p>}
              {x.container_observed === false && <p className="mt-1.5">{t('ui.gtm.crossContainerNo')}</p>}
              {x.configured_not_observed.length > 0 && <p className="mt-1.5">{t('ui.gtm.crossNotObserved')} <span className="font-mono">{x.configured_not_observed.join(', ')}</span></p>}
              {x.observed_not_in_container.length > 0 && <p className="mt-1.5">{t('ui.gtm.crossOutside')} <span className="font-mono">{x.observed_not_in_container.join(', ')}</span></p>}
              <p className="mt-2 text-xs text-ui-muted">{t('ui.gtm.crossNote')}</p>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
