/**
 * The audit run, modelled on what the backend actually reports.
 *
 * The scanner API is synchronous: POST /api/audit answers only when the scan is over (or failed). The server does
 * write a row with status "running" as soon as it accepts the job, and GET /api/audits lists it. So:
 *  - while the POST is open we show an INDETERMINATE state (no fake steps, no percentage);
 *  - we look the row up once to confirm the server registered the job and to show its reference;
 *  - if the connection drops (or the page is reloaded), we RECONCILE by polling the list with backoff,
 *    paused while the tab is hidden, until the row leaves "running" or a hard limit is reached;
 *  - "we lost the connection to the status" and "the audit failed" are different states;
 *  - a run is started only by an explicit submit: remounting a screen never starts a new audit.
 * The provider lives above the routes, so navigating inside the app keeps the run and its request alive.
 */
import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiError, apiFetch } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { useI18n } from '@/context/I18nContext';
import { useInvalidateAudits, type AuditHistory, type AuditRow } from '@/lib/audits';
import type { AuditReport } from '@/components/audit/types';

export type RunPhase =
  | 'idle'
  | 'starting'          // request being sent
  | 'running'           // request open; or server row says "running"
  | 'reconciling'       // checking the server after a reload or a dropped connection
  | 'connection_lost'   // cannot reach the status right now; the audit may still be running
  | 'completed' | 'partial'
  | 'failed'            // the server reported a failure (or the job could not be found)
  | 'quota' | 'need_auth';

export type RunEventKind = 'sent' | 'registered' | 'checked_running' | 'result' | 'connection_lost' | 'reconnected' | 'failed' | 'not_found' | 'gave_up';
export interface RunEvent { kind: RunEventKind; at: number }
export interface RunError { code: string; message: string; renewsAt?: string | null }
export interface RunOptions { url: string; mode: 'single' | 'deep'; consent: boolean; maxPages?: number }

export interface RunState {
  phase: RunPhase;
  opts: RunOptions | null;
  startedAt: number | null;        // client clock, when the request was sent
  serverId: string | null;         // audit reference, once known
  serverCreatedAt: string | null;
  lastEvent: RunEvent | null;
  error: RunError | null;
  resultId: string | null;         // saved report to open
  result: AuditReport | null;      // only for a result that was not saved
  requestOpen: boolean;
}

const IDLE: RunState = { phase: 'idle', opts: null, startedAt: null, serverId: null, serverCreatedAt: null, lastEvent: null, error: null, resultId: null, result: null, requestOpen: false };
const PENDING_KEY = 'dt-run';
const SERVER_MESSAGE_CODES = ['QUOTA_EXCEEDED', 'DAILY_LIMIT', 'DOMAIN_LIMIT'];
export const QUOTA_CODES = [...SERVER_MESSAGE_CODES, 'EMAIL_NOT_VERIFIED', 'PLAN_FEATURE_UNAVAILABLE'];
const CONNECTION_CODES = ['NETWORK', 'ABORTED'];
const GATEWAY_STATUSES = [502, 503, 504];
const RECONCILE_LIMIT_MS = 15 * 60_000;      // stop polling after this (the scanner's own budget is far shorter)
const POLL_START_MS = 4000;
const POLL_MAX_MS = 30_000;
export const ACTIVE: RunPhase[] = ['starting', 'running', 'reconciling', 'connection_lost'];

interface Pending { opts: RunOptions; startedAt: number; userId: string; serverId?: string | null }
const savePending = (p: Pending | null) => { try { p ? sessionStorage.setItem(PENDING_KEY, JSON.stringify(p)) : sessionStorage.removeItem(PENDING_KEY); } catch { /* ignore */ } };
const readPending = (): Pending | null => { try { const v = sessionStorage.getItem(PENDING_KEY); return v ? JSON.parse(v) : null; } catch { return null; } };

const normUrl = (u: string) => { try { const x = new URL(/^https?:\/\//i.test(u) ? u : `https://${u}`); return `${x.host.toLowerCase()}${x.pathname.replace(/\/+$/, '')}${x.search}`; } catch { return u.trim().toLowerCase().replace(/\/+$/, ''); } };

/** The row of THIS run in the history list: by id when known, else same URL created after we sent it. */
export function findRunRow(items: AuditRow[], p: { serverId: string | null; url: string; startedAt: number }): AuditRow | null {
  if (p.serverId) return items.find((a) => a.id === p.serverId) ?? null;
  const target = normUrl(p.url);
  const candidates = items.filter((a) => normUrl(a.url) === target && new Date(a.created_at).getTime() >= p.startedAt - 120_000);
  return candidates.sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null;
}

interface Ctx {
  state: RunState;
  start: (opts: RunOptions) => Promise<void>;
  reset: () => void;
  retryStatus: () => void;
  /** A mounted status card asks to open the saved report when the run finishes. */
  watch: () => () => void;
}
const RunCtx = createContext<Ctx | null>(null);

export function RunProvider({ children }: { children: ReactNode }) {
  const { session, me, refreshMe } = useAuth();
  const { language, t } = useI18n();
  const navigate = useNavigate();
  const invalidate = useInvalidateAudits();
  const [state, setState] = useState<RunState>(IDLE);
  const stateRef = useRef(state); stateRef.current = state;
  const watchers = useRef(0);
  const pollTimer = useRef<number | null>(null);
  const pollDelay = useRef(POLL_START_MS);
  const pollAbort = useRef<AbortController | null>(null);
  const misses = useRef(0);
  const runToken = useRef(0);                 // ignores late answers of an older run
  const uid = me?.user.id ?? session?.user.id ?? null;

  const patch = useCallback((p: Partial<RunState>) => setState((s) => ({ ...s, ...p })), []);
  const event = (kind: RunEventKind): RunEvent => ({ kind, at: Date.now() });

  const stopPolling = useCallback(() => {
    if (pollTimer.current) window.clearTimeout(pollTimer.current);
    pollTimer.current = null;
    pollAbort.current?.abort(); pollAbort.current = null;
  }, []);

  const errMsg = useCallback((code: string, fallback?: string) => {
    if (SERVER_MESSAGE_CODES.includes(code) && fallback) return fallback;
    const v = t(`errors.${code}`);
    return v === code ? (fallback || t('errors.UNKNOWN')) : v;
  }, [t]);

  const finishFromRow = useCallback((row: AuditRow) => {
    savePending(null); stopPolling(); invalidate(); void refreshMe();
    if (row.status === 'completed' || row.status === 'partial') {
      setState((s) => ({ ...s, phase: row.status as RunPhase, serverId: row.id, resultId: row.has_report ? row.id : null, requestOpen: false, lastEvent: event('result'), error: null }));
      if (row.has_report && watchers.current > 0) navigate(`/auditorias/${row.id}`, { state: { justSaved: true } });
    } else {
      const code = row.error_code || (row.status === 'timed_out' ? 'TIMEOUT' : 'SCAN_ERROR');
      setState((s) => ({ ...s, phase: 'failed', serverId: row.id, requestOpen: false, lastEvent: event('failed'), error: { code, message: errMsg(code) } }));
    }
  }, [errMsg, invalidate, navigate, refreshMe, stopPolling]);

  /** One status check. Schedules the next one with backoff while the audit is still running on the server. */
  const poll = useCallback(async () => {
    const s = stateRef.current;
    if (!s.opts || !s.startedAt || !ACTIVE.includes(s.phase)) return;
    if (document.visibilityState === 'hidden') return;                  // resumed by visibilitychange
    if (Date.now() - s.startedAt > RECONCILE_LIMIT_MS) {
      savePending(null); patch({ phase: 'connection_lost', lastEvent: event('gave_up') }); return;
    }
    const token = runToken.current;
    pollAbort.current?.abort();
    const ctrl = new AbortController(); pollAbort.current = ctrl;
    try {
      const h = await apiFetch<AuditHistory>('/api/audits', { signal: ctrl.signal });
      if (token !== runToken.current) return;
      const row = findRunRow(h.items, { serverId: s.serverId, url: s.opts.url, startedAt: s.startedAt });
      if (row && row.status !== 'running') { finishFromRow(row); return; }
      if (row) {
        misses.current = 0;
        const p = readPending(); if (p) savePending({ ...p, serverId: row.id });
        patch({ phase: 'running', serverId: row.id, serverCreatedAt: row.created_at, lastEvent: event(s.phase === 'connection_lost' ? 'reconnected' : 'checked_running') });
      } else if (!stateRef.current.requestOpen && ++misses.current >= 3) {
        savePending(null); stopPolling();
        patch({ phase: 'failed', lastEvent: event('not_found'), error: { code: 'RUN_NOT_FOUND', message: t('ui.run.notFound') } });
        return;
      }
    } catch (e) {
      if (e instanceof ApiError && e.code === 'ABORTED') return;
      if (token !== runToken.current) return;
      if (e instanceof ApiError && ['INVALID_TOKEN', 'TOKEN_EXPIRED', 'AUTH_REQUIRED'].includes(e.code)) { stopPolling(); patch({ phase: 'need_auth' }); return; }
      patch({ phase: 'connection_lost', lastEvent: event('connection_lost') });
    }
    pollDelay.current = Math.min(POLL_MAX_MS, Math.round(pollDelay.current * 1.5));
    if (pollTimer.current) window.clearTimeout(pollTimer.current);
    pollTimer.current = window.setTimeout(() => void poll(), pollDelay.current);
  }, [finishFromRow, patch, stopPolling, t]);

  const startPolling = useCallback((delay = POLL_START_MS) => {
    stopPolling(); pollDelay.current = POLL_START_MS; misses.current = 0;
    pollTimer.current = window.setTimeout(() => void poll(), delay);
  }, [poll, stopPolling]);

  // Reload / new tab of the same session: recover the job this browser started (same user only).
  useEffect(() => {
    if (!uid) return;
    const p = readPending();
    if (!p || p.userId !== uid || ACTIVE.includes(stateRef.current.phase)) return;
    if (Date.now() - p.startedAt > RECONCILE_LIMIT_MS) { savePending(null); return; }
    runToken.current += 1;
    setState({ ...IDLE, phase: 'reconciling', opts: p.opts, startedAt: p.startedAt, serverId: p.serverId ?? null });
    startPolling(0);
  }, [uid, startPolling]);

  // Signed out (or another account): forget everything about the run.
  useEffect(() => { if (!session) { runToken.current += 1; stopPolling(); setState(IDLE); } }, [session, stopPolling]);

  // Hidden tab: no polling. Visible again: check right away.
  useEffect(() => {
    const on = () => { if (document.visibilityState === 'visible' && ACTIVE.includes(stateRef.current.phase) && !stateRef.current.requestOpen) startPolling(0); };
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, [startPolling]);
  useEffect(() => () => stopPolling(), [stopPolling]);

  const start = useCallback(async (opts: RunOptions) => {
    if (ACTIVE.includes(stateRef.current.phase)) return;                  // one run at a time, never a double submit
    if (!session || !uid) { setState({ ...IDLE, phase: 'need_auth', opts }); return; }
    const token = ++runToken.current;
    const startedAt = Date.now();
    stopPolling();
    setState({ ...IDLE, phase: 'starting', opts, startedAt, requestOpen: true, lastEvent: event('sent') });
    savePending({ opts, startedAt, userId: uid });

    // Confirm the server registered the job (one lookup, plus one retry), to show its reference honestly.
    const lookup = async (attempt: number) => {
      if (token !== runToken.current || !stateRef.current.requestOpen) return;
      try {
        const h = await apiFetch<AuditHistory>('/api/audits');
        if (token !== runToken.current || !stateRef.current.requestOpen) return;
        const row = findRunRow(h.items, { serverId: null, url: opts.url, startedAt });
        if (row && row.status === 'running') {
          const p = readPending(); if (p) savePending({ ...p, serverId: row.id });
          patch({ phase: 'running', serverId: row.id, serverCreatedAt: row.created_at, lastEvent: event('registered') });
        } else if (attempt < 2) window.setTimeout(() => void lookup(attempt + 1), 5000);
      } catch { /* the POST itself will tell us about connection problems */ }
    };
    window.setTimeout(() => void lookup(1), 1500);
    window.setTimeout(() => { if (token === runToken.current && stateRef.current.phase === 'starting') patch({ phase: 'running' }); }, 1200);

    const ctrl = new AbortController();
    const abort = window.setTimeout(() => ctrl.abort(), opts.mode === 'deep' ? 420_000 : 300_000);
    try {
      const body = opts.mode === 'deep'
        ? { url: opts.url, max_pages: opts.maxPages, consent_phases: opts.consent, language }
        : { url: opts.url, consent_phases: opts.consent, language };
      const data = await apiFetch<AuditReport>(opts.mode === 'deep' ? '/api/audit/deep' : '/api/audit', { json: body, signal: ctrl.signal });
      if (token !== runToken.current) return;
      savePending(null); invalidate(); void refreshMe();
      if (!data.success) {
        const code = data.error_code || 'UNKNOWN';
        setState((s) => ({ ...s, phase: 'failed', requestOpen: false, serverId: data.audit_id || s.serverId, lastEvent: event('failed'), error: { code, message: errMsg(code, data.message || undefined) } }));
      } else {
        const phase: RunPhase = data.status === 'partial' ? 'partial' : 'completed';
        const saved = !!(data.persisted && data.audit_id);
        setState((s) => ({ ...s, phase, requestOpen: false, serverId: data.audit_id || s.serverId, resultId: saved ? data.audit_id! : null, result: saved ? null : data, lastEvent: event('result') }));
        if (saved && watchers.current > 0) navigate(`/auditorias/${data.audit_id}`, { state: { justSaved: true } });
      }
    } catch (e) {
      if (token !== runToken.current) return;
      if (e instanceof ApiError && (CONNECTION_CODES.includes(e.code) || GATEWAY_STATUSES.includes(e.status))) {
        // The browser lost the answer, not necessarily the audit: keep checking the server.
        patch({ phase: 'connection_lost', requestOpen: false, lastEvent: event('connection_lost') });
        startPolling(2000);
      } else if (e instanceof ApiError) {
        savePending(null);
        if (e.code === 'AUTH_REQUIRED') { patch({ phase: 'need_auth', requestOpen: false }); return; }
        const b = e.body?.detail && typeof e.body.detail === 'object' ? e.body.detail : e.body;
        const err: RunError = { code: e.code, message: errMsg(e.code, e.message), renewsAt: b?.renews_at ?? null };
        if (QUOTA_CODES.includes(e.code)) void refreshMe();
        patch({ phase: QUOTA_CODES.includes(e.code) ? 'quota' : 'failed', requestOpen: false, error: err, lastEvent: event('failed') });
        invalidate();
      } else {
        savePending(null);
        patch({ phase: 'failed', requestOpen: false, error: { code: 'UNKNOWN', message: t('errors.UNKNOWN') }, lastEvent: event('failed') });
      }
    } finally {
      window.clearTimeout(abort);
    }
  }, [session, uid, stopPolling, patch, language, invalidate, refreshMe, errMsg, navigate, startPolling, t]);

  const reset = useCallback(() => {
    if (stateRef.current.requestOpen) return;          // never orphan an open request
    runToken.current += 1; stopPolling(); savePending(null); setState(IDLE);
  }, [stopPolling]);

  const retryStatus = useCallback(() => { if (ACTIVE.includes(stateRef.current.phase)) { patch({ phase: 'reconciling' }); startPolling(0); } }, [patch, startPolling]);

  const watch = useCallback(() => { watchers.current += 1; return () => { watchers.current -= 1; }; }, []);

  const value = useMemo(() => ({ state, start, reset, retryStatus, watch }), [state, start, reset, retryStatus, watch]);
  return <RunCtx.Provider value={value}>{children}</RunCtx.Provider>;
}

export function useRun() {
  const c = useContext(RunCtx);
  if (!c) throw new Error('useRun must be used inside RunProvider');
  return c;
}
