/** Provider error codes only; never display raw authentication responses or credentials. */
export function authErrorCode(error: unknown): string {
  if (!error || typeof error !== 'object') return 'default';
  const e = error as { code?: unknown; error_code?: unknown; status?: number; name?: string };
  const code = e.code || e.error_code;
  if (typeof code === 'string' && code) return code;
  if (e.status === 429) return 'over_request_rate_limit';
  if (e.status && e.status >= 500) return 'service_unavailable';
  if (e.name === 'AuthRetryableFetchError' || e.name === 'TypeError' || e.name === 'AbortError' || e.name === 'TimeoutError') return 'network_error';
  return 'default';
}
