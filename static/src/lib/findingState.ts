/**
 * Display state of a finding, kept separate on purpose:
 *  problem (observed with direct evidence) · confirm (needs confirmation) · notObserved (not seen in THIS run)
 *  notVerified (could not be tested) · blocked (access blocked / dependency unavailable) · info.
 * Built on the advisor's classification, so the report and the panel never disagree.
 */
import type { AuditReport, Finding } from '@/components/audit/types';
import { buildItems, type AdvisorItem } from '@/components/audit/report/advisor';

export type DisplayState = 'problem' | 'confirm' | 'notObserved' | 'notVerified' | 'blocked' | 'info';
export const DISPLAY_STATES: DisplayState[] = ['problem', 'confirm', 'notObserved', 'notVerified', 'blocked', 'info'];
export const STATE_BADGE: Record<DisplayState, string> = {
  problem: 'ui-badge-danger', confirm: 'ui-badge-warning', notObserved: 'ui-badge-neutral', notVerified: 'ui-badge-neutral', blocked: 'ui-badge-neutral', info: 'ui-badge-info',
};
export const STATE_ORDER: Record<DisplayState, number> = { problem: 0, confirm: 1, blocked: 2, notVerified: 3, notObserved: 4, info: 5 };
export const SEVERITY_ORDER: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3, needs_manual_review: 4, info: 5 };

export interface FindingView { f: Finding; item: AdvisorItem | null; state: DisplayState }

export function displayState(f: Finding, item: AdvisorItem | null): DisplayState {
  if (/BOT_PROTECTION|BLOCKED/i.test(f.rule_id)) return 'blocked';
  if (item?.kind === 'priority') return 'problem';
  if (item?.kind === 'coverage') return 'notVerified';
  if (f.status === 'NOT_OBSERVED') return 'notObserved';
  if (f.status === 'UNVERIFIABLE') return 'notVerified';
  if (item?.kind === 'question') return 'confirm';
  return 'info';
}

export function findingViews(r: AuditReport, language: string): FindingView[] {
  const items = buildItems(r, language);
  const byFinding = new Map<string, AdvisorItem>();
  for (const it of items) for (const f of it.findings) byFinding.set(f.id, it);
  return r.findings.map((f) => { const item = byFinding.get(f.id) ?? null; return { f, item, state: displayState(f, item) }; });
}
