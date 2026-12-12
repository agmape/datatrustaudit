import { ExternalLink, FileSearch } from 'lucide-react';
import { useI18n } from '@/context/I18nContext';
import type { AuditReport } from '../types';
import { consentMatrix, langOf, OFFICIAL_SOURCES, type AdvisorItem, type Cell, type ManagerSummary } from './advisor';
import { More, Pill } from './ui';

const PHASES = ['baseline', 'accept', 'reject'] as const;

function CellView({ c }: { c: Cell }) {
  const { t } = useI18n();
  if (c.state === 'na') return <span className="rpt-muted">—</span>;
  const tone = c.flag ? 'attn' : c.state === 'tested' ? 'ok' : c.state === 'untestable' ? 'na' : 'neutral';
  return (
    <div className="space-y-1">
      <Pill tone={tone}>{t(`r2.cell.${c.state}`)}</Pill>
      {c.detail && c.state !== 'not_observed' && <p className="rpt-text-2 text-[13px]">{c.detail}</p>}
    </div>
  );
}

export default function PrivacyArea({ r, s, onEvidence }: { r: AuditReport; s: ManagerSummary; onEvidence: (i: AdvisorItem) => void }) {
  const { t, language } = useI18n();
  const lang = langOf(language);
  const m = consentMatrix(r, language);
  const alerts = s.items.filter((i) => (i.theme === 'privacy' || i.theme === 'personal_data') && (i.kind === 'priority' || i.kind === 'question'));
  const untested = PHASES.filter((p) => !m.tested[p]);
  return (
    <div className="space-y-5">
      <section className="rpt-card p-5 sm:p-6" aria-labelledby="priv-title">
        <h2 id="priv-title" className="rpt-h2">{t('r2.privacyTitle')}</h2>
        <p className="rpt-muted mt-1 text-sm">{t('r2.privacyIntro')}</p>
        <div className="mt-4 overflow-hidden rounded-xl border" style={{ borderColor: 'var(--rpt-border)' }}>
          <table className="rpt-table rpt-matrix">
            <caption className="sr-only">{t('r2.privacyTitle')}</caption>
            <thead><tr><th scope="col">{t('r2.matrix.what')}</th>{PHASES.map((p) => <th key={p} scope="col">{t(`r2.phase.${p}`)}</th>)}</tr></thead>
            <tbody>
              {m.rows.map((row) => (
                <tr key={row.key}>
                  <th scope="row">{t(`r2.matrix.${row.key}`)}</th>
                  {PHASES.map((p) => <td key={p} data-label={t(`r2.phase.${p}`)}><CellView c={row.cells[p]} /></td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="rpt-muted mt-3 text-[13px]">{t('r2.privacyLegend')}</p>
        {untested.length > 0 && (
          <div className="rpt-soft mt-4 p-3 text-sm" role="note">
            <p className="font-semibold">{t('r2.untestedTitle')}</p>
            <ul className="rpt-text-2 mt-1 list-disc space-y-1 pl-5">
              {untested.map((p) => <li key={p}><b>{t(`r2.phase.${p}`)}:</b> {m.reasons[p]} {p === 'reject' ? t('r2.untestedReject') : ''}</li>)}
            </ul>
          </div>
        )}
      </section>

      <section className="rpt-card p-5 sm:p-6" aria-labelledby="alerts-title">
        <h2 id="alerts-title" className="rpt-h2">{t('r2.alertsTitle')}</h2>
        {alerts.length === 0 ? <p className="rpt-text-2 mt-2 text-sm">{t('r2.alertsNone')}</p> : (
          <ul className="mt-4 space-y-4">
            {alerts.map((it) => (
              <li key={it.key} className="rpt-soft p-4">
                <div className="flex flex-wrap items-center gap-2">
                  {it.kind === 'priority' ? <Pill tone="attn">{t('r2.needsAction')}</Pill> : <Pill tone="check">{t('r2.toConfirm')}</Pill>}
                </div>
                <h3 className="rpt-h3 mt-2">{it.kind === 'question' ? it.question : it.title}</h3>
                <dl className="mt-3 space-y-2 text-sm">
                  <div><dt className="font-semibold">{t('r2.observed')}</dt><dd className="rpt-text-2">{it.primary.localized?.found || it.primary.description}</dd></div>
                  <div><dt className="font-semibold">{t('r2.visitorImpact')}</dt><dd className="rpt-text-2">{it.consequence}</dd></div>
                  <div><dt className="font-semibold">{t('r2.nextCheck')}</dt><dd className="rpt-text-2">{it.validate}</dd></div>
                </dl>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <button type="button" className="rpt-btn rpt-btn-ghost" onClick={() => onEvidence(it)}><FileSearch className="h-4 w-4" aria-hidden />{t('r2.seeEvidence')}</button>
                </div>
                <More summary={t('r2.legalTitle')} className="mt-1">
                  <div className="rpt-card p-3 text-sm">
                    <p className="rpt-text-2">{t('r2.legalNote')}</p>
                    {it.primary.legal_context?.text && <p className="rpt-text-2 mt-2">{it.primary.legal_context.text}</p>}
                    <ul className="mt-2 space-y-1">
                      {OFFICIAL_SOURCES.map((src) => (
                        <li key={src.url}><a className="rpt-link inline-flex items-center gap-1" href={src.url} target="_blank" rel="noreferrer">{src.label[lang]}<ExternalLink className="h-3.5 w-3.5" aria-hidden /></a></li>
                      ))}
                    </ul>
                  </div>
                </More>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
