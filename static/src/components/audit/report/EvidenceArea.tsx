import { useMemo, useState } from 'react';
import { ArrowLeft, ChevronDown, ExternalLink, Loader2 } from 'lucide-react';
import { useI18n } from '@/context/I18nContext';
import { apiFetch } from '@/lib/api';
import type { AuditReport, Evidence, Explanation, Finding } from '../types';
import { ConfBadge, EvidenceButton, EvidenceList, SeverityBadge, StatusBadge } from '../Evidence';
import { HiddenNote } from '../Visibility';
import { Glossed } from '../Glossed';
import { sortFindings } from '../findings';
import { evidenceFacts, evidenceLine, vendorName, type AdvisorItem, type ManagerSummary } from './advisor';
import TechnicalSections from './TechnicalSections';
import { SECTIONS, type Area, type Section } from './useReportNav';

type Nav = { params: URLSearchParams; set: (n: Record<string, string | null>) => void; go: (a: Area, extra?: Record<string, string | null>, o?: { from?: Area }) => void; from?: Area; section: Section };

function Explain({ f }: { f: Finding }) {
  const { s, t, language } = useI18n();
  const [exp, setExp] = useState<Explanation | null>(null);
  const [loading, setLoading] = useState(false);
  const run = async () => {
    setLoading(true);
    try {
      const d = await apiFetch<{ explanations?: Record<string, Explanation>; reason?: string }>('/api/explain', { json: { findings: [{ rule_id: f.rule_id, title: f.title, status: f.status }], language }, auth: false });
      setExp(d?.explanations?.[f.rule_id] || { status: 'insufficient_sources', reason: d?.reason });
    } catch { setExp({ status: 'insufficient_sources', reason: t('errors.NETWORK') }); } finally { setLoading(false); }
  };
  if (!exp) return <button type="button" className="rpt-btn rpt-btn-ghost text-sm" onClick={run} disabled={loading}>{loading ? <><Loader2 className="h-4 w-4 animate-spin" />{s.explaining}</> : s.explain}</button>;
  if (exp.status !== 'ok') return <p className="rpt-muted text-xs italic">{s.insufficient}</p>;
  return (
    <div className="rpt-soft space-y-2 p-3 text-xs">
      <p><b>{s.howToVerify}:</b> {exp.how_to_verify}</p><p><b>{s.recommendation}:</b> {exp.how_to_fix}</p>
      <p className="rpt-muted italic">{exp.limitations}</p><p className="font-semibold">{s.sources}:</p>
      {exp.citations?.map((c) => (
        <div key={c.chunk_id} className="rpt-card p-2">
          <a href={c.source_url} target="_blank" rel="noreferrer" className="rpt-link inline-flex items-center gap-1">{c.document_title} — {c.section} <ExternalLink className="h-3 w-3" /></a>
          <div className="rpt-muted text-[10px]">{c.publisher} · {c.jurisdiction} · {c.version || ''} · {c.retrieved_at}</div>
          <blockquote className="rpt-text-2 mt-1 border-l-2 pl-2" style={{ borderColor: 'var(--rpt-border-strong)' }}>{c.excerpt}</blockquote>
        </div>))}
    </div>
  );
}

function FindingRow({ f, item, r, idx, open, onToggle }: { f: Finding; item?: AdvisorItem; r: AuditReport; idx: Map<string, Evidence>; open: boolean; onToggle: () => void }) {
  const { s, t, language } = useI18n();
  const L = f.localized;
  const facts = useMemo(() => evidenceFacts(f, r), [f, r]);
  const records = useMemo(() => f.evidence_ids.map((i) => idx.get(i)).filter(Boolean) as Evidence[], [f, idx]);
  const bodyId = `fb-${f.id}`;
  const plain = item ? (item.kind === 'question' ? item.question : item.title) : (L?.title || f.title);
  return (
    <li id={`ev-${f.id}`} className="rpt-card">
      <h3>
        <button type="button" aria-expanded={open} aria-controls={bodyId} onClick={onToggle}
          className="flex w-full items-start gap-3 p-4 text-left">
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-1.5">
              <StatusBadge status={f.status} label={L?.status_label} /><SeverityBadge severity={f.severity} label={L?.priority} />
              <span className="rpt-muted font-mono text-[11px]">{f.id}</span>
            </span>
            <span className="rpt-h3 mt-1.5 block">{plain}</span>
            {L?.title && L.title !== plain && <span className="rpt-muted mt-0.5 block text-[13px]">{L.title}</span>}
          </span>
          <ChevronDown className={`mt-1 h-5 w-5 shrink-0 transition-transform motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} aria-hidden />
        </button>
      </h3>
      {open && (
        <div id={bodyId} className="space-y-3 px-4 pb-4 text-sm">
          {item && <p className="rpt-soft p-3"><b>{t('r2.basedOn')}:</b> {evidenceLine(item, language)}</p>}
          <dl className="space-y-2">
            <div><dt className="font-semibold">{s.report.what}</dt><dd className="rpt-text-2"><Glossed text={L?.found || f.description} /></dd></div>
            {facts.pages.length > 0 && <div><dt className="font-semibold">{t('r2.pages')}</dt><dd className="rpt-text-2 break-all font-mono text-xs">{facts.pages.join(' · ')}</dd></div>}
            {(facts.destinations.length > 0 || facts.tools.length > 0) && <div><dt className="font-semibold">{t('r2.destinations')}</dt><dd className="rpt-text-2">{[...facts.destinations, ...facts.tools.filter((x) => !facts.destinations.some((d) => d.startsWith(x)))].join(' · ')}</dd></div>}
            {L?.ask && <div><dt className="font-semibold">{s.report.ask}</dt><dd className="rpt-text-2"><Glossed text={L.ask} /></dd></div>}
            {L?.confirm && <div><dt className="font-semibold">{s.howToVerify}</dt><dd className="rpt-text-2">{L.confirm}</dd></div>}
            <div className="flex flex-wrap items-center gap-2 text-xs"><ConfBadge c={f.confidence} /><span className="rpt-muted font-mono">{f.rule_id}</span>{L?.status_condition && <span className="rpt-muted italic">{L.status_condition}</span>}</div>
          </dl>
          {f.limitations?.map((l, i) => <p key={i} className="rpt-muted text-xs italic">⚠ {l}</p>)}
          <div>
            <p className="font-semibold">{t('r2.records', { n: records.length })}</p>
            {f.evidence_ids.length === 0 ? <p className="rpt-muted text-xs italic">{s.noEvidence}</p>
              : records.length === 0 ? <p className="rpt-muted text-xs italic">{t('visibility.evidenceUnavailable')}</p>
                : <div className="mt-2"><EvidenceList items={records.slice(0, 6)} />{records.length > 6 && <div className="mt-2"><EvidenceButton ids={f.evidence_ids} index={idx} label={t('r2.allRecords')} /></div>}</div>}
          </div>
          {f.legal_context && (
            <details className="rpt-soft p-3 text-xs"><summary className="rpt-link">{s.legalContext}</summary>
              <p className="rpt-text-2 mt-1">{f.legal_context.text}</p><p className="rpt-muted mt-1 text-[10px]">{f.legal_context.frameworks.join(' · ')}</p></details>
          )}
          <Explain f={f} />
        </div>
      )}
    </li>
  );
}

export default function EvidenceArea({ r, s: summary, idx, nav }: { r: AuditReport; s: ManagerSummary; idx: Map<string, Evidence>; nav: Nav }) {
  const { s, t } = useI18n();
  const p = nav.params;
  const fProb = p.get('problema') || '', fTool = p.get('ferramenta') || '', fPage = p.get('pagina') || '', fState = p.get('estado') || '', fText = p.get('busca') || '';
  const openId = p.get('achado');
  const byFinding = useMemo(() => { const m = new Map<string, AdvisorItem>(); summary.items.forEach((it) => it.findings.forEach((f) => m.set(f.id, it))); return m; }, [summary.items]);
  const toolsOf = useMemo(() => { const m = new Map<string, string[]>(); r.findings.forEach((f) => { const fx = evidenceFacts(f, r); m.set(f.id, Array.from(new Set([...fx.tools, ...(f.vendor ? [vendorName(f.vendor)] : [])]))); }); return m; }, [r]);

  const problems = useMemo(() => { const m = new Map<string, string>(); r.findings.forEach((f) => { const it = byFinding.get(f.id); m.set(f.rule_id, it ? (it.kind === 'question' ? it.title : it.title) : (f.localized?.title || f.rule_id)); }); return Array.from(m.entries()).sort((a, b) => a[1].localeCompare(b[1])); }, [r.findings, byFinding]);
  const tools = useMemo(() => Array.from(new Set(Array.from(toolsOf.values()).flat())).sort(), [toolsOf]);
  const pages = useMemo(() => Array.from(new Set(r.findings.flatMap((f) => f.pages))).sort(), [r.findings]);
  const states = useMemo(() => Array.from(new Set(r.findings.map((f) => f.status))), [r.findings]);

  const list = useMemo(() => sortFindings(r.findings.filter((f) => (!fProb || f.rule_id === fProb) && (!fTool || (toolsOf.get(f.id) || []).includes(fTool))
    && (!fPage || f.pages.includes(fPage)) && (!fState || f.status === fState)
    && (!fText || JSON.stringify([f.id, f.rule_id, f.localized?.title, f.localized?.found, byFinding.get(f.id)?.title]).toLowerCase().includes(fText.toLowerCase())))),
  [r.findings, fProb, fTool, fPage, fState, fText, toolsOf, byFinding]);
  const filtered = !!(fProb || fTool || fPage || fState || fText);
  const sections = SECTIONS.filter((x) => x !== 'paginas' || r.mode === 'deep');
  const back = nav.from && nav.from !== 'evidencias';

  return (
    <div className="space-y-4">
      {back && (
        <button type="button" className="rpt-btn rpt-btn-quiet" onClick={() => window.history.back()}>
          <ArrowLeft className="h-4 w-4" aria-hidden />{t('r2.backTo', { area: t(`r2.area.${nav.from}`) })}
        </button>
      )}
      <nav aria-label={t('r2.sectionsLabel')} className="rpt-tabs flex overflow-x-auto rounded-t-xl px-1">
        {sections.map((x) => (
          <button key={x} type="button" className="rpt-tab" aria-current={nav.section === x ? 'page' : undefined}
            onClick={() => nav.set({ secao: x === 'achados' ? null : x, achado: null })}>{t(`r2.section.${x}`)}</button>
        ))}
      </nav>

      {nav.section !== 'achados' ? <TechnicalSections r={r} section={nav.section} idx={idx} /> : (
        <>
          <section className="rpt-card p-4" aria-label={s.report.filtersTitle}>
            <div className="flex flex-wrap items-end gap-3">
              {problems.length > 1 && <label className="flex min-w-[12rem] flex-1 flex-col gap-1 text-xs font-semibold">{t('r2.filter.problem')}
                <select className="rpt-select" value={fProb} onChange={(e) => nav.set({ problema: e.target.value || null, achado: null })}>
                  <option value="">{t('r2.filter.all')}</option>{problems.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>}
              {tools.length > 1 && <label className="flex min-w-[10rem] flex-col gap-1 text-xs font-semibold">{t('r2.filter.tool')}
                <select className="rpt-select" value={fTool} onChange={(e) => nav.set({ ferramenta: e.target.value || null, achado: null })}>
                  <option value="">{t('r2.filter.all')}</option>{tools.map((k) => <option key={k} value={k}>{k}</option>)}</select></label>}
              {pages.length > 1 && <label className="flex min-w-[10rem] flex-col gap-1 text-xs font-semibold">{t('r2.filter.page')}
                <select className="rpt-select" value={fPage} onChange={(e) => nav.set({ pagina: e.target.value || null, achado: null })}>
                  <option value="">{t('r2.filter.all')}</option>{pages.map((k) => <option key={k} value={k}>{k}</option>)}</select></label>}
              {states.length > 1 && <label className="flex min-w-[9rem] flex-col gap-1 text-xs font-semibold">{t('r2.filter.state')}
                <select className="rpt-select" value={fState} onChange={(e) => nav.set({ estado: e.target.value || null, achado: null })}>
                  <option value="">{t('r2.filter.all')}</option>{states.map((k) => <option key={k} value={k}>{(s.statusLabel as Record<string, string>)[k] || k}</option>)}</select></label>}
              <label className="flex min-w-[10rem] flex-1 flex-col gap-1 text-xs font-semibold">{t('r2.filter.search')}
                <input className="rpt-input" value={fText} onChange={(e) => nav.set({ busca: e.target.value || null })} placeholder={t('r2.filter.searchHint')} /></label>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
              <span className="rpt-muted" role="status">{t('report.results', { n: list.length })}</span>
              {filtered && <button type="button" className="rpt-link" onClick={() => nav.set({ problema: null, ferramenta: null, pagina: null, estado: null, busca: null })}>{t('r2.filter.clear')}</button>}
            </div>
            <HiddenNote v={r.visibility} list="findings" className="mt-2" />
          </section>
          {list.length === 0 ? <p className="rpt-muted text-sm">{s.noFindings}</p> : (
            <ul className="space-y-3">
              {list.map((f) => <FindingRow key={f.id} f={f} item={byFinding.get(f.id)} r={r} idx={idx} open={openId === f.id}
                onToggle={() => nav.set({ achado: openId === f.id ? null : f.id })} />)}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
