import { useState } from 'react';
import { CheckCircle2, HelpCircle, Info, XCircle } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { useI18n } from '@/context/I18nContext';
import type { AuditReport, Evidence } from '../types';
import { EvidenceButton, EvidenceList, describeEvidence } from '../Evidence';
import { HiddenNote, countLabel } from '../Visibility';
import type { Section } from './useReportNav';

// Dense technical tables (moved from the 1.x technical view; same data, same rules).
const Card = ({ children, className = '' }: { children: React.ReactNode; className?: string }) => (
  <div className={`rpt-card p-4 ${className}`}>{children}</div>
);
const H = ({ children }: { children: React.ReactNode }) => <h3 className="rpt-eyebrow mb-3">{children}</h3>;
const Th = ({ children }: { children?: React.ReactNode }) => <th scope="col" className="px-2 py-2 text-left text-[11px] font-semibold uppercase rpt-muted">{children}</th>;
const Td = ({ children, className = '' }: { children?: React.ReactNode; className?: string }) => <td className={`px-2 py-2 align-top text-xs ${className}`}>{children}</td>;

function Firing({ v }: { v: boolean | null }) {
  const { s } = useI18n();
  return v === true ? <span className="inline-flex items-center gap-1 text-[color:var(--rpt-ok)]"><CheckCircle2 className="h-3.5 w-3.5" />{s.yes}</span>
    : v === false ? <span className="inline-flex items-center gap-1 rpt-muted"><XCircle className="h-3.5 w-3.5" />{s.no}</span>
      : <span className="inline-flex items-center gap-1 rpt-muted"><HelpCircle className="h-3.5 w-3.5" />{s.unknown}</span>;
}

export default function TechnicalSections({ r, section, idx }: { r: AuditReport; section: Section; idx: Map<string, Evidence> }) {
  const { s, t } = useI18n();
  const vis = r.visibility;
  const runtime = !!r.capabilities?.runtime_js;
  const [evFilter, setEvFilter] = useState('');
  const [evType, setEvType] = useState('all');
  const sel = 'rpt-select text-xs';
  const evTypes = Array.from(new Set(r.evidence.map((e) => e.source_type))).sort();
  const evShown = r.evidence.filter((e) => (evType === 'all' || e.source_type === evType) && (!evFilter || JSON.stringify(e).toLowerCase().includes(evFilter.toLowerCase()))).slice(0, 400);
  const timeline = r.evidence.filter((e) => typeof e.t_ms === 'number' && ['network', 'script_url', 'datalayer', 'gtag', 'fbq', 'cmp', 'console'].includes(e.source_type))
    .sort((a, b) => (a.phase === b.phase ? a.t_ms! - b.t_ms! : a.phase.localeCompare(b.phase)));
  switch (section) {
    case 'ferramentas': return (<div className=""><Card className="overflow-x-auto"><HiddenNote v={vis} list="tags" className="mb-2" />
            {r.tags.length === 0 ? <p className="text-sm rpt-muted">{s.noTags}</p> : (
              <table className="w-full"><caption className="sr-only">{s.tags}</caption><thead><tr><Th>{s.tags}</Th><Th>{s.ids}</Th><Th>{s.firing}</Th><Th>{s.methods}</Th><Th>{s.confidence}</Th><Th>{s.pages}</Th><Th /></tr></thead>
                <tbody>{r.tags.map((tg) => (
                  <tr key={tg.vendor_id} className="border-t border-[color:var(--rpt-border)]">
                    <Td><b>{tg.technology}</b><div className="rpt-muted">{tg.category_label}</div>{tg.docs && <a className="text-[10px] text-[color:var(--rpt-accent)]" href={tg.docs} target="_blank" rel="noreferrer">docs</a>}</Td>
                    <Td className="font-mono">{tg.ids.join(', ') || '—'}{tg.placeholder_ids_in_source.length > 0 && <div className="text-[color:var(--rpt-check)]">exemplo: {tg.placeholder_ids_in_source.join(', ')}</div>}</Td>
                    <Td><Firing v={tg.observed_firing} /><div className="text-[10px] rpt-muted">{tg.observed_firing_note}</div></Td>
                    <Td className="rpt-text-2">{tg.detection_methods.join(', ')}</Td><Td>{tg.confidence}</Td><Td className="rpt-muted">{tg.pages.length}</Td>
                    <Td><EvidenceButton ids={tg.evidence_ids} index={idx} /></Td></tr>))}</tbody></table>)}</Card></div>);
    case 'eventos': return (<div className="space-y-3"><Card className="overflow-x-auto"><HiddenNote v={vis} list="events" className="mb-2" />
            {r.events.events.length === 0 ? <p className="text-sm rpt-muted">{s.noFindings}</p> : (
              <table className="w-full"><caption className="sr-only">{s.events}</caption><thead><tr><Th>{s.events}</Th><Th>{s.report.eventGlossary}</Th><Th>{s.sentToGa4}</Th><Th>origem</Th><Th>{s.missing}</Th><Th /></tr></thead>
                <tbody>{r.events.events.map((e) => (
                  <tr key={e.name} className="border-t border-[color:var(--rpt-border)]">
                    <Td><b className="font-mono">{e.name}</b>{e.recommended_ga4_event && <span className="ml-1 text-[10px] text-[color:var(--rpt-accent)]">GA4</span>}<div className="text-[10px] rpt-muted">{e.measurement_ids.join(', ')}</div></Td>
                    <Td><b>{e.glossary?.label}</b><div className="rpt-muted">{e.glossary?.explanation}</div>{e.glossary?.caveat && <div className="text-[10px] italic text-[color:var(--rpt-check)]">{s.report.caveat}: {e.glossary.caveat}</div>}</Td>
                    <Td>{e.name.startsWith('meta:') ? '—' : <Firing v={e.sent_to_ga4} />}{e.note && <div className="text-[10px] rpt-muted">{e.note}</div>}</Td>
                    <Td className="rpt-muted">{Object.entries(e.sources).map(([k, v]) => `${k}: ${v}`).join(' · ')}</Td>
                    <Td className="text-[color:var(--rpt-attn)]">{e.validation_issues.map((v) => `${v.source}: ${v.missing.join(', ')}`).join(' | ') || '—'}</Td>
                    <Td><EvidenceButton ids={e.evidence_ids} index={idx} /></Td></tr>))}</tbody></table>)}</Card>
            {r.events.code_candidates.length > 0 && <Card><H>{s.codeOnly}</H><HiddenNote v={vis} list="code_candidates" className="mb-2" />{r.events.code_candidates.map((c) => <p key={c.name} className="text-xs"><b className="font-mono">{c.name}</b> — {c.note} (HTML: {c.html_lines.join(', ')})</p>)}</Card>}
          </div>);
    case 'cookies': return (<div className="space-y-3">
            {!runtime && <Card><p className="text-sm text-[color:var(--rpt-check)]">{s.staticWarn}</p></Card>}
            <Card className="overflow-x-auto"><H>Cookies {countLabel(vis, 'cookies', r.cookies.length)}</H><HiddenNote v={vis} list="cookies" className="mb-2" />
              <table className="w-full"><caption className="sr-only">Cookies</caption><thead><tr><Th>nome</Th><Th>domínio</Th><Th>terceiro</Th><Th>fases</Th><Th>atributos</Th><Th /></tr></thead>
                <tbody>{r.cookies.map((c) => (<tr key={c.name + c.domain} className="border-t border-[color:var(--rpt-border)]">
                  <Td className="font-mono">{c.name}{c.known_tracking_cookie && <span className="ml-1 rounded bg-orange-500/20 px-1 text-[10px] text-orange-200">rastreamento</span>}</Td>
                  <Td>{c.domain}</Td><Td>{c.third_party ? s.yes : '—'}</Td><Td className="rpt-muted">{c.observed_in.join(', ')}</Td>
                  <Td className="text-[10px] rpt-muted">{['secure', 'httpOnly', 'sameSite', 'session', 'expires', 'value_length'].map((k) => c.attributes[k] != null ? `${k}=${c.attributes[k]}` : null).filter(Boolean).join(' · ')}</Td>
                  <Td><EvidenceButton ids={c.evidence_ids} index={idx} /></Td></tr>))}</tbody></table>
              <p className="mt-2 text-[10px] rpt-muted">Valores de cookies nunca são armazenados nem exibidos.</p></Card>
            <Card className="overflow-x-auto"><H>Storage {countLabel(vis, 'storage', r.storage.length)}</H><HiddenNote v={vis} list="storage" className="mb-2" />
              <table className="w-full"><caption className="sr-only">Storage</caption><thead><tr><Th>tipo</Th><Th>chave</Th><Th>fases</Th><Th>valor</Th><Th /></tr></thead>
                <tbody>{r.storage.map((st) => (<tr key={st.type + st.key} className="border-t border-[color:var(--rpt-border)]"><Td>{st.type}</Td><Td className="font-mono">{st.key}</Td><Td>{st.phases.join(', ')}</Td>
                  <Td className="text-[10px] rpt-muted">tamanho {st.value_length}{st.value_pii_kinds?.length ? <span className="ml-1 text-[color:var(--rpt-attn)]">dado pessoal: {st.value_pii_kinds.join(', ')}</span> : ''}</Td>
                  <Td><EvidenceButton ids={st.evidence_ids} index={idx} /></Td></tr>))}</tbody></table></Card>
          </div>);
    case 'rede': return (<div className="space-y-3"><Card className="overflow-x-auto"><HiddenNote v={vis} list="network_domains" className="mb-2" />
            <table className="w-full"><caption className="sr-only">{s.network}</caption><thead><tr><Th>domínio</Th><Th>terceiro</Th><Th>requisições</Th><Th>coleta</Th><Th>fornecedores</Th><Th>fases</Th></tr></thead>
              <tbody>{(r.network?.domains || []).map((d) => (<tr key={d.domain} className="border-t border-[color:var(--rpt-border)]"><Td className="font-mono">{d.domain}</Td><Td>{d.third_party ? s.yes : '—'}</Td><Td>{d.requests}</Td><Td>{d.collection_requests}</Td><Td>{d.vendors.join(', ')}</Td><Td className="rpt-muted">{d.phases.join(', ')}</Td></tr>))}</tbody></table>
            <p className="mt-2 text-[10px] rpt-muted">{r.network?.note}</p></Card>
            {(r.network?.blocked_by_guard?.length || 0) > 0 && <Card><H>{s.blocked}</H>{r.network!.blocked_by_guard.map((b, i) => <p key={i} className="font-mono text-xs">{b.host} — {b.reason} ({b.resource_type})</p>)}</Card>}
          </div>);
    case 'linha-do-tempo': return (<div className=""><Card>
            <p className="mb-2 text-[11px] rpt-muted">t = ms desde o início da navegação em cada fase isolada (dataLayer ≈ ±150 ms).</p>
            <div className="max-h-[60vh] space-y-1 overflow-auto font-mono text-[11px]">{timeline.map((e) => (
              <div key={e.id} className="flex gap-2 border-b border-[color:var(--rpt-border)] py-1"><span className="w-16 shrink-0 rpt-muted">{e.phase}</span><span className="w-16 shrink-0 text-right rpt-muted">{e.t_ms}ms</span>
                <span className="w-20 shrink-0 text-[color:var(--rpt-accent)]">{e.source_type}</span>{e.after_interaction === true && <span className="shrink-0 text-[color:var(--rpt-attn)]">▲clique</span>}
                <span className="break-all rpt-text-2">{describeEvidence(e)}</span></div>))}</div></Card></div>);
    case 'registros': return (<div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <Input placeholder={s.filter} value={evFilter} onChange={(e) => setEvFilter(e.target.value)} className="max-w-xs bg-[color:var(--rpt-surface-2)]" aria-label={s.filter} />
              <select value={evType} onChange={(e) => setEvType(e.target.value)} className={sel} aria-label="tipo de evidência"><option value="all">{s.all}</option>{evTypes.map((x) => <option key={x} value={x}>{x}</option>)}</select>
            </div>
            <HiddenNote v={vis} list="evidence" />
            <EvidenceList items={evShown} />
          </div>);
    case 'paginas': return (<div className="space-y-2">
            {r.pages.map((p) => (<Card key={p.url}><div className="flex flex-wrap items-center gap-2 text-xs"><span className="rounded bg-[color:var(--rpt-surface-2)] px-2 py-0.5 uppercase">{p.status}</span><span className="rounded bg-[color:var(--rpt-surface-2)] px-2 py-0.5">{p.reason}</span><span className="break-all font-mono">{p.url}</span></div>
              <p className="mt-1 text-[11px] rpt-muted">modo: {p.mode} · HTTP {p.http_status ?? '?'} · evidências: {p.evidence_count ?? 0} · achados: {(p.finding_ids || []).join(', ') || '—'}{(p.finding_ids_total ?? 0) > (p.finding_ids || []).length ? ` (${t('visibility.pageFindings', { released: (p.finding_ids || []).length, total: p.finding_ids_total ?? 0 })})` : ''}</p>
              {p.error && <p className="text-[11px] text-[color:var(--rpt-attn)]">{p.error}</p>}{p.limitations?.map((l, i) => <p key={i} className="text-[11px] italic rpt-muted">⚠ {l}</p>)}</Card>))}
            {r.crawl && <p className="text-[11px] rpt-muted">links do mesmo domínio descobertos: {r.crawl.discovered} · ignorados: {JSON.stringify(r.crawl.skipped)}</p>}
          </div>);
    case 'metodologia': return (<div className="space-y-3">
            <Card><H>{s.methodology}</H><ul className="list-disc space-y-1 pl-5 text-sm rpt-text-2">{r.limitations.map((l, i) => <li key={i}>{l}</li>)}</ul></Card>
            <Card><H>{s.policyLinks}</H><HiddenNote v={vis} list="policy_links" className="mb-2" />{(r.policy_links || []).length === 0 ? <p className="text-sm rpt-muted">—</p> :
              r.policy_links!.map((p) => <p key={p.evidence_id} className="text-xs"><span className="rpt-muted">{p.text}</span> → <span className="font-mono">{p.url}</span></p>)}</Card>
            <Card><H>Etapas</H>{(r.stages || []).map((st, i) => <p key={i} className="font-mono text-[11px]"><span className={st.status === 'ok' || st.status === 'completed' ? 'text-[color:var(--rpt-ok)]' : 'text-[color:var(--rpt-check)]'}>{st.status}</span> {st.name} {st.duration_ms}ms {st.error ? `— ${st.error}` : ''}</p>)}</Card>
            <Card className="flex gap-2 text-xs rpt-muted"><Info className="h-4 w-4 shrink-0" /><span><b>{s.disclaimerTitle}:</b> {r.disclaimer}</span></Card>
          </div>);
    default: return null;
  }
}
