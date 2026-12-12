/**
 * Data access for saved audits (existing endpoints only: GET /api/audits, GET/DELETE /api/audits/:id).
 * Query keys always include the signed-in user id, so cached data is never shared between accounts,
 * and the cache is cleared on sign-out (see App.tsx). Reports stay in memory only (never localStorage).
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { apiFetch } from './api';
import { useAuth } from '@/context/AuthContext';
import { useI18n } from '@/context/I18nContext';
import type { AuditReport } from '@/components/audit/types';

export type AuditStatus = 'running' | 'completed' | 'partial' | 'blocked' | 'timeout' | 'timed_out' | 'protocol_error' | 'failed' | string;
export interface AuditRow {
  id: string; url: string; domain: string; mode: 'single' | 'deep' | string; status: AuditStatus; error_code?: string | null;
  created_at: string; finished_at?: string | null; duration_ms?: number | null; findings_count?: number | null;
  runtime_observed?: boolean; has_report: boolean; plan_at_run?: string; is_test?: boolean;
}
export interface AuditHistory { items: AuditRow[]; total: number; visible_limit: number; hidden_by_plan: number }

export const FINISHED_OK = ['completed', 'partial'];
export const isRunning = (s: AuditStatus) => s === 'running';

export function useAuditsQuery(opts: { refetchInterval?: number | false } = {}) {
  const { me, session } = useAuth();
  const uid = me?.user.id ?? session?.user.id ?? 'anon';
  const ctx = `${me?.plan}|${me?.test_context?.selected_plan ?? ''}`;
  return useQuery({
    queryKey: ['audits', uid, ctx],
    queryFn: ({ signal }) => apiFetch<AuditHistory>('/api/audits', { signal }),
    enabled: !!session,
    staleTime: 15_000,
    refetchInterval: opts.refetchInterval ?? false,
    refetchIntervalInBackground: false,
  });
}

export function useAuditReportQuery(id: string | null | undefined) {
  const { me, session } = useAuth();
  const { language } = useI18n();
  const uid = me?.user.id ?? session?.user.id ?? 'anon';
  return useQuery({
    queryKey: ['audit', uid, id, language],
    queryFn: async ({ signal }) => {
      const d = await apiFetch<AuditReport & { success?: boolean; message?: string }>(`/api/audits/${id}?language=${encodeURIComponent(language)}`, { signal });
      if (d.success === false) throw Object.assign(new Error(d.message || 'no report'), { code: 'NO_REPORT' });
      return d;
    },
    enabled: !!session && !!id,
    staleTime: 5 * 60_000,
    gcTime: 10 * 60_000,
    retry: (n, e: any) => n < 1 && !['NOT_FOUND', 'FORBIDDEN', 'HISTORY_LIMIT', 'NO_REPORT'].includes(e?.code),
  });
}

export function useInvalidateAudits() {
  const qc = useQueryClient();
  return useCallback(() => qc.invalidateQueries({ queryKey: ['audits'] }), [qc]);
}

/** Latest audit that finished with a report (the default context of the overview, plan and diagnostics). */
export const latestWithReport = (items: AuditRow[] | undefined) => items?.find((a) => a.has_report && FINISHED_OK.includes(a.status)) ?? null;

/** Same URL (ignoring trailing slash, case of host and hash) and same mode: the minimum for comparing two runs. */
export const scopeKey = (a: Pick<AuditRow, 'url' | 'mode'>) => {
  try { const u = new URL(a.url); return `${a.mode}|${u.protocol}//${u.host.toLowerCase()}${u.pathname.replace(/\/+$/, '')}${u.search}`; }
  catch { return `${a.mode}|${a.url.replace(/\/+$/, '')}`; }
};

/** Owner and status of action-plan tasks, saved per audit on the server (GET/PUT /api/audits/:id/tasks). */
export type TaskStatus = 'todo' | 'doing' | 'done';
export interface SavedTask { key: string; owner: string | null; status: TaskStatus; note?: string | null; updated_at?: string | null }

export function useAuditTasksQuery(id: string | null | undefined) {
  const { me, session } = useAuth();
  const uid = me?.user.id ?? session?.user.id ?? 'anon';
  return useQuery({
    queryKey: ['audit-tasks', uid, id],
    queryFn: ({ signal }) => apiFetch<{ audit_id: string; tasks: SavedTask[] }>(`/api/audits/${id}/tasks`, { signal }),
    enabled: !!session && !!id,
    staleTime: 60_000,
  });
}

export function useSaveTask(auditId: string | null | undefined) {
  const qc = useQueryClient();
  const { me, session } = useAuth();
  const uid = me?.user.id ?? session?.user.id ?? 'anon';
  return useCallback(async (key: string, value: { owner: string | null; status: TaskStatus }) => {
    const saved = await apiFetch<SavedTask>(`/api/audits/${auditId}/tasks/${encodeURIComponent(key)}`, { method: 'PUT', json: value });
    qc.setQueryData(['audit-tasks', uid, auditId], (old: { audit_id: string; tasks: SavedTask[] } | undefined) => {
      const rest = (old?.tasks ?? []).filter((t) => t.key !== key);
      return { audit_id: auditId as string, tasks: [...rest, saved] };
    });
    return saved;
  }, [qc, uid, auditId]);
}
