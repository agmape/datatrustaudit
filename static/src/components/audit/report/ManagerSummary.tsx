import { ArrowRight, FileSearch, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useI18n } from '@/context/I18nContext';
import type { AuditReport } from '../types';
import { advisorText, evidenceLine, teamMessage, type AdvisorItem, type ManagerSummary as Summary } from './advisor';
import { CopyButton, More, VerdictPill } from './ui';
import type { Area } from './useReportNav';

export function PriorityActions({ item, r, date, onEvidence, primaryCopy }: { item: AdvisorItem; r: AuditReport; date: string; onEvidence: (i: AdvisorItem) => void; primaryCopy: boolean }) {
  const { t, language } = useI18n();
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      <CopyButton text={teamMessage(item, r, language, date)} label={t('r2.copyForTeam')} primary={primaryCopy} />
      <button type="button" className="rpt-btn rpt-btn-ghost" onClick={() => onEvidence(item)}>
        <FileSearch className="h-4 w-4" aria-hidden />{t('r2.seeEvidence')}
      </button>
    </div>
  );
}

export function PriorityDetails({ item }: { item: AdvisorItem }) {
  const { t, language } = useI18n();
  const A = advisorText(language);
  return (
    <More summary={t('r2.howToValidate')} className="mt-2">
      <dl className="rpt-soft space-y-2 p-3 text-sm">
        <div><dt className="font-semibold">{t('r2.validate')}</dt><dd className="rpt-text-2">{item.validate}</dd></div>
        <div><dt className="font-semibold">{t('r2.who')}</dt><dd className="rpt-text-2">{A.whoLabel[item.who]}</dd></div>
        <div><dt className="font-semibold">{t('r2.basedOn')}</dt><dd className="rpt-text-2 break-words">{evidenceLine(item, language)}</dd></div>
      </dl>
    </More>
  );
}

export default function ManagerSummary({ r, s, date, onEvidence, go }: { r: AuditReport; s: Summary; date: string; onEvidence: (i: AdvisorItem) => void; go: (a: Area) => void }) {
  const { t } = useI18n();
  const hasPriorities = s.priorities.length > 0;
  return (
    <div className="space-y-5">
      <section className="rpt-card p-5 sm:p-6" aria-labelledby="sum-title">
        <p className="rpt-eyebrow" id="sum-title">{t('r2.inShort')}</p>
        <p className="rpt-h1 mt-1">{s.conclusion}</p>
        <dl className="mt-5 grid gap-4 md:grid-cols-2">
          <div className="rpt-soft p-4">
            <dt className="flex flex-wrap items-center justify-between gap-2 text-sm font-semibold">{t('r2.q.numbers')} <VerdictPill state={s.numbers.state} /></dt>
            <dd className="rpt-text-2 mt-1.5 text-sm">{s.numbers.text}</dd>
          </div>
          <div className="rpt-soft p-4">
            <dt className="flex flex-wrap items-center justify-between gap-2 text-sm font-semibold">{t('r2.q.privacy')} <VerdictPill state={s.privacy.state} /></dt>
            <dd className="rpt-text-2 mt-1.5 text-sm">{s.privacy.text}</dd>
          </div>
        </dl>
      </section>

      <section className="rpt-card p-5 sm:p-6" aria-labelledby="prio-title">
        <h2 id="prio-title" className="rpt-h2">{hasPriorities ? t('r2.prioritiesTitle', { n: s.priorities.length }) : t('r2.noPrioritiesTitle')}</h2>
        {hasPriorities ? (
          <>
            <p className="rpt-muted mt-1 text-sm">{s.whyFirst}</p>
            <ol className="mt-4 space-y-4">
              {s.priorities.map((it, i) => (
                <li key={it.key} id={`prio-${it.primary.id}`} className="rpt-soft flex gap-2.5 p-3 sm:gap-3 sm:p-4">
                  <span className={`rpt-rank ${i === 0 ? 'rpt-rank-1' : ''}`} aria-hidden>{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <h3 className="rpt-h3"><span className="sr-only">{t('r2.priorityN', { n: i + 1 })}: </span>{it.title}</h3>
                    <p className="rpt-text-2 mt-1 text-sm">{it.consequence}</p>
                    <p className={`mt-2 text-sm ${i > 0 ? 'line-clamp-3 md:line-clamp-none' : ''}`}><span className="font-semibold">{t('r2.whatToAsk')}: </span><span className="rpt-text-2">{it.action}</span></p>
                    <PriorityActions item={it} r={r} date={date} onEvidence={onEvidence} primaryCopy={i === 0} />
                    <PriorityDetails item={it} />
                  </div>
                </li>
              ))}
            </ol>
            {(s.morePriorities > 0 || s.questions.length > 0) && (
              <button type="button" className="rpt-link mt-4 inline-flex items-center gap-1 text-sm" onClick={() => go('plano')}>
                {s.morePriorities > 0 ? (s.morePriorities === 1 ? t('r2.morePrioritiesOne') : t('r2.morePriorities', { n: s.morePriorities })) : (s.questions.length === 1 ? t('r2.moreQuestionsOne') : t('r2.moreQuestions', { n: s.questions.length }))}
                <ArrowRight className="h-4 w-4" aria-hidden />
              </button>
            )}
          </>
        ) : (
          <>
            <p className="rpt-text-2 mt-1 text-sm">{s.scanFailed ? t('r2.noPrioritiesFailed') : s.questions.length ? t('r2.noPrioritiesQuestions') : t('r2.noPrioritiesText')}</p>
            {s.questions.length > 0 && (
              <ol className="mt-4 space-y-3">
                {s.questions.slice(0, 3).map((q) => (
                  <li key={q.key} className="rpt-soft p-4">
                    <p className="text-sm font-semibold">{q.question}</p>
                    <PriorityActions item={q} r={r} date={date} onEvidence={onEvidence} primaryCopy={false} />
                  </li>
                ))}
              </ol>
            )}
          </>
        )}
      </section>

      {s.gaps.length > 0 && (
        <section className="rpt-card p-5 sm:p-6" aria-labelledby="gaps-title">
          <h2 id="gaps-title" className="rpt-h2">{t('r2.gapsTitle')}</h2>
          <ul className="rpt-text-2 mt-2 list-disc space-y-1.5 pl-5 text-sm">{s.gaps.map((g) => <li key={g.key}>{g.text}</li>)}</ul>
        </section>
      )}

      <section className="rpt-soft flex flex-col gap-3 p-4 text-sm sm:flex-row sm:items-center sm:justify-between">
        <p className="rpt-text-2"><span className="font-semibold">{t('r2.howToKnowTitle')} </span>{t('r2.howToKnowText')}</p>
        {!r.demo && <Link to="/app" className="rpt-btn rpt-btn-quiet shrink-0"><RefreshCw className="h-4 w-4" aria-hidden />{t('r2.runAgain')}</Link>}
      </section>
    </div>
  );
}
