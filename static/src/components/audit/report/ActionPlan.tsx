import { useI18n } from '@/context/I18nContext';
import type { AuditReport } from '../types';
import { advisorText, planMessage, type AdvisorItem, type ManagerSummary } from './advisor';
import { PriorityActions } from './ManagerSummary';
import { CopyButton, Pill } from './ui';

function PlanItem({ it, n, r, date, onEvidence, question }: { it: AdvisorItem; n: number; r: AuditReport; date: string; onEvidence: (i: AdvisorItem) => void; question?: boolean }) {
  const { t, language } = useI18n();
  const A = advisorText(language);
  return (
    <li id={`plan-${it.primary.id}`} className="rpt-soft flex gap-3 p-4">
      <span className={`rpt-rank ${n === 1 && !question ? 'rpt-rank-1' : ''}`} aria-hidden>{n}</span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          {question ? <Pill tone="check">{t('r2.toConfirm')}</Pill> : <Pill tone="attn">{t('r2.needsAction')}</Pill>}
          <Pill tone="neutral">{A.whoLabel[it.who]}</Pill>
        </div>
        <h3 className="rpt-h3 mt-2">{question ? it.question : it.title}</h3>
        {!question && <p className="rpt-text-2 mt-1 text-sm">{it.consequence}</p>}
        <dl className="mt-3 grid gap-3 text-sm md:grid-cols-2">
          <div><dt className="font-semibold">{t('r2.whatToDo')}</dt><dd className="rpt-text-2">{it.action}</dd></div>
          <div><dt className="font-semibold">{t('r2.validate')}</dt><dd className="rpt-text-2">{it.validate}</dd></div>
        </dl>
        <PriorityActions item={it} r={r} date={date} onEvidence={onEvidence} primaryCopy={false} />
      </div>
    </li>
  );
}

export default function ActionPlan({ r, s, date, onEvidence }: { r: AuditReport; s: ManagerSummary; date: string; onEvidence: (i: AdvisorItem) => void }) {
  const { t, language } = useI18n();
  const actions = s.items.filter((i) => i.kind === 'priority');
  const questions = s.questions;
  const all = [...actions, ...questions];
  return (
    <div className="space-y-5">
      <section className="rpt-card p-5 sm:p-6" aria-labelledby="plan-title">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 id="plan-title" className="rpt-h2">{t('r2.planTitle')}</h2>
            <p className="rpt-muted mt-1 text-sm">{t('r2.planIntro')}</p>
          </div>
          {all.length > 0 && <CopyButton text={planMessage(all, r, language, date)} label={t('r2.copyPlan')} primary className="shrink-0" />}
        </div>
        {actions.length === 0 ? (
          <p className="rpt-text-2 mt-4 text-sm">{s.scanFailed ? t('r2.noPrioritiesFailed') : t('r2.planEmpty')}</p>
        ) : (
          <ol className="mt-4 space-y-4">{actions.map((it, i) => <PlanItem key={it.key} it={it} n={i + 1} r={r} date={date} onEvidence={onEvidence} />)}</ol>
        )}
      </section>

      {questions.length > 0 && (
        <section className="rpt-card p-5 sm:p-6" aria-labelledby="q-title">
          <h2 id="q-title" className="rpt-h2">{t('r2.questionsTitle')}</h2>
          <p className="rpt-muted mt-1 text-sm">{t('r2.questionsIntro')}</p>
          <ol className="mt-4 space-y-4">{questions.map((it, i) => <PlanItem key={it.key} it={it} n={actions.length + i + 1} r={r} date={date} onEvidence={onEvidence} question />)}</ol>
        </section>
      )}

      <section className="rpt-soft p-4 text-sm">
        <p className="rpt-text-2"><span className="font-semibold">{t('r2.howToKnowTitle')} </span>{t('r2.howToKnowText')}</p>
      </section>
    </div>
  );
}
