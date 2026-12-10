// Manager-view logic (static/src/components/audit/report/advisor.ts). Run: node --test tests/*.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { buildItems, consentMatrix, coverageGaps, managerSummary, normalizeReport, teamMessage } from '../static/src/components/audit/report/advisor.ts';

const demo = JSON.parse(readFileSync(new URL('../static/src/demo/demo-report.pt-BR.json', import.meta.url), 'utf8'));
const clone = (x) => JSON.parse(JSON.stringify(x));
const finding = (o) => ({ id: 'F-001', rule_id: 'X', title: 't', description: 'd', category: 'implementation', kind: 'technical', status: 'OBSERVED',
  severity: 'medium', confidence: 'high', evidence_ids: [], pages: ['https://a.example/'], ...o });
const base = () => ({ success: true, status: 'completed', target: { input_url: 'https://a.example/', final_url: 'https://a.example/' },
  capabilities: { runtime_js: true, network: true, cookies: true, storage: true, static_html: true, consent_interaction: { reject: 'performed', accept: 'performed' } },
  consent: { cmp_observed: true, cmp_vendors: ['OneTrust'], banner_visible_in_baseline: true, consent_mode: null,
    phases: { baseline: { status: 'completed' }, reject: { status: 'completed', interaction: { action: 'reject', status: 'performed' } }, accept: { status: 'completed', interaction: { action: 'accept', status: 'performed' } } } },
  limitations: [], pages: [{ url: 'https://a.example/', reason: 'home', status: 'completed' }], tags: [], cookies: [], storage: [], evidence: [], findings: [],
  events: { events: [{ name: 'purchase', sent_to_ga4: true }], code_candidates: [] }, scores: { version: '1', overall: { score: null }, axes: {} } });

test('demo: duplicated purchase to the same destination is the first priority, with a reason and copyable text', () => {
  const s = managerSummary(demo, 'pt-BR');
  assert.ok(s.priorities.length >= 1 && s.priorities.length <= 3);
  assert.equal(s.priorities[0].ruleId, 'GA4_DUPLICATE_PURCHASE');
  assert.equal(s.priorities[0].title, 'Uma compra pode estar sendo contada duas vezes.');
  assert.match(s.whyFirst, /^Vem primeiro porque/);
  assert.equal(s.numbers.state, 'attention');
  const msg = teamMessage(s.priorities[0], demo, 'pt-BR', '10/12/2026');
  for (const part of ['loja-exemplo.example', 'O que fazer', 'Como confirmar', 'G-LOJADEMO01', 'F-00']) assert.ok(msg.includes(part), part);
  assert.ok(!/\{\w+\}/.test(msg), 'no unfilled placeholders');
});

test('two sends of the same purchase to DIFFERENT destinations become a verification question, not a priority', () => {
  const r = base();
  r.evidence = [
    { id: 'ev-1', source_type: 'network', phase: 'baseline', page_url: 'https://a.example/', timestamp: '', confidence: 'high', parsed: { beacon_vendors: ['ga4'], ga4_events: [{ tid: 'G-AAA', en: 'purchase' }] } },
    { id: 'ev-2', source_type: 'network', phase: 'baseline', page_url: 'https://a.example/', timestamp: '', confidence: 'high', parsed: { beacon_vendors: ['ga4'], ga4_events: [{ tid: 'G-BBB', en: 'purchase' }] } }];
  r.findings = [finding({ rule_id: 'GA4_DUPLICATE_PURCHASE', severity: 'high', evidence_ids: ['ev-1', 'ev-2'], data: { times: 2 } })];
  const s = managerSummary(r, 'pt-BR');
  assert.equal(s.priorities.length, 0);
  assert.equal(s.questions[0].ruleId, 'GA4_DUPLICATE_PURCHASE');
  assert.match(s.questions[0].question, /Confirme/);
});

test('no alerts: no priorities and no generic alarm text', () => {
  const s = managerSummary(base(), 'pt-BR');
  assert.equal(s.priorities.length, 0);
  assert.equal(s.questions.length, 0);
  assert.match(s.conclusion, /Nenhum problema sustentado/);
});

test('old report without consent, events, scores or evidence still renders a summary', () => {
  const old = { success: true, status: 'completed', target: { url: 'https://old.example/' }, findings: [finding({ rule_id: 'UNKNOWN_FUTURE_RULE', localized: { title: 'Título do servidor', ask: 'Pedir algo', confirm: 'Confirmar algo', impact_possible: 'Impacto' } })] };
  const n = normalizeReport(old);
  assert.deepEqual(n.events, { events: [], code_candidates: [] });
  const s = managerSummary(old, 'pt-BR');
  assert.equal(s.priorities[0].title, 'Título do servidor');
  assert.equal(s.numbers.state, 'unknown');
  assert.ok(consentMatrix(old, 'pt-BR').rows.every((row) => Object.values(row.cells).every((c) => c.state === 'untestable')));
});

test('scanner failure: no priorities invented, gap says nothing should be read as "no problems"', () => {
  const r = { ...base(), status: 'failed', message: 'timeout', capabilities: { runtime_js: false, consent_interaction: {} } };
  const s = managerSummary(r, 'pt-BR');
  assert.equal(s.scanFailed, true);
  assert.equal(s.priorities.length, 0);
  assert.ok(s.gaps.some((g) => g.key === 'failed'));
});

test('banner that could not be clicked: reject is "untestable", never "not observed"', () => {
  const r = base();
  r.consent.phases.reject.interaction.status = 'manual_verification_required';
  const m = consentMatrix(r, 'pt-BR');
  assert.equal(m.tested.reject, false);
  assert.ok(m.rows.every((row) => row.cells.reject.state === 'untestable'));
  assert.ok(coverageGaps(r, 'pt-BR').some((g) => g.key === 'reject'));
});

test('partial data: manual-review and inferred findings are questions; at most three priorities', () => {
  const r = base();
  r.findings = [
    finding({ id: 'F-001', rule_id: 'TRACKING_WITHOUT_OBSERVED_CMP', severity: 'needs_manual_review', category: 'consent', data: { vendors: ['Meta Pixel'] } }),
    finding({ id: 'F-002', rule_id: 'GTM_SNIPPET_REPEATED_IN_SOURCE', status: 'INFERRED', severity: 'low' }),
    ...['TRACKING_AFTER_REJECT', 'TRACKING_COOKIES_SET_AFTER_REJECT', 'GTM_CONTAINER_LOADED_MULTIPLE_TIMES', 'PII_VALUE_SENT_TO_THIRD_PARTY'].map((rule_id, i) =>
      finding({ id: `F-01${i}`, rule_id, severity: 'high' }))];
  const s = managerSummary(r, 'pt-BR');
  assert.equal(s.priorities.length, 3);
  assert.equal(s.morePriorities, 1);
  assert.deepEqual(s.questions.map((q) => q.ruleId).sort(), ['GTM_SNIPPET_REPEATED_IN_SOURCE', 'TRACKING_WITHOUT_OBSERVED_CMP']);
  assert.equal(buildItems(r, 'en').find((i) => i.ruleId === 'TRACKING_AFTER_REJECT').title, 'The site keeps sending data after the visitor rejects cookies.');
});
