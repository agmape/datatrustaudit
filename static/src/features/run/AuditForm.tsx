import { FormEvent, useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowRight, Globe, Info, Loader2, Lock, LogIn, UserPlus } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import QuotaPanel from '@/components/QuotaPanel';
import { rememberNext, useAuth } from '@/context/AuthContext';
import { useI18n } from '@/context/I18nContext';
import { ACTIVE, useRun } from './RunContext';

export const PENDING_URL_KEY = 'dt-pending-url';

/** Accepts "loja.com.br", "https://loja.com.br/path"; the server still does the real validation (and SSRF checks). */
export function looksLikeUrl(raw: string): boolean {
  const v = raw.trim();
  if (!v || /\s/.test(v)) return false;
  try { const u = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`); return /^https?:$/.test(u.protocol) && /\.[a-z]{2,}$|^\[|^\d+\.\d+\.\d+\.\d+$/i.test(u.hostname); } catch { return false; }
}
const withScheme = (raw: string) => (/^https?:\/\//i.test(raw.trim()) ? raw.trim() : `https://${raw.trim()}`);

/**
 * URL form shared by the home page and the panel. Visitors keep what they typed through sign-up/sign-in
 * (sessionStorage) and come back to a filled form: nothing starts by itself, so no audit is consumed by surprise.
 */
export default function AuditForm({ variant = 'app', autoFocus = false }: { variant?: 'hero' | 'app'; autoFocus?: boolean }) {
  const { t, s } = useI18n();
  const { session, me } = useAuth();
  const { state, start } = useRun();
  const loc = useLocation();
  const inputId = useId();
  const hintId = useId();
  const errId = useId();
  const [restored, setRestored] = useState(false);
  const [url, setUrl] = useState(() => {
    const v = sessionStorage.getItem(PENDING_URL_KEY) || '';
    if (v) { sessionStorage.removeItem(PENDING_URL_KEY); }
    return v;
  });
  useEffect(() => { if (url && session) setRestored(true); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [deep, setDeep] = useState(false);
  const [maxPages, setMaxPages] = useState(5);
  const [consent, setConsent] = useState(true);
  const [invalid, setInvalid] = useState(false);
  const [askAuth, setAskAuth] = useState(false);
  const ctaRef = useRef<HTMLDivElement>(null);

  const ent = me?.entitlements;
  const deepAllowed = !!session && !!ent?.deep_scan;
  const maxAllowedPages = Math.max(2, ent?.max_deep_pages ?? 5);
  const busy = ACTIVE.includes(state.phase);
  useEffect(() => { if (!deepAllowed && deep) setDeep(false); }, [deepAllowed, deep]);
  useEffect(() => { if (session) setAskAuth(false); }, [session]);
  useEffect(() => { if (askAuth) ctaRef.current?.focus(); }, [askAuth]);

  const keepTarget = () => { rememberNext(loc.pathname === '/' ? '/#analisar' : loc.pathname + loc.search); if (url.trim()) sessionStorage.setItem(PENDING_URL_KEY, url.trim()); };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!looksLikeUrl(url)) { setInvalid(true); return; }
    setInvalid(false); setRestored(false);
    if (!session) { setAskAuth(true); return; }   // the server would answer AUTH_REQUIRED anyway
    void start({ url: withScheme(url), mode: deep ? 'deep' : 'single', consent, maxPages: Math.min(maxPages, maxAllowedPages) });
  };

  const hero = variant === 'hero';
  return (
    <div className={hero ? '' : 'ui-surface p-4 sm:p-5'}>
      <form onSubmit={submit} noValidate aria-describedby={hintId}>
        <label htmlFor={inputId} className={`mb-2 block text-sm font-semibold ${hero ? 'text-ui-text-2' : 'text-ui-text'}`}>{t('ui.form.label')}</label>
        <div className={`flex flex-col gap-2 sm:flex-row ${hero ? 'rounded-[16px] border border-ui-border bg-ui-surface p-1.5 shadow-[var(--shadow-md)] transition-shadow duration-base focus-within:border-ui-primary focus-within:shadow-[0_0_0_4px_var(--c-primary-soft)]' : ''}`}>
          <div className="relative flex-1">
            <Globe className="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-ui-faint" aria-hidden />
            <input id={inputId} type="text" inputMode="url" autoComplete="url" spellCheck={false} autoFocus={autoFocus}
              value={url} onChange={(e) => { setUrl(e.target.value); if (invalid) setInvalid(false); }} disabled={busy}
              placeholder={s.placeholder} aria-invalid={invalid || undefined} aria-describedby={invalid ? errId : undefined}
              className={`ui-input pl-10 ${hero ? 'h-12 border-transparent bg-transparent text-base hover:border-transparent focus:border-transparent focus:shadow-none' : ''}`} />
          </div>
          <button type="submit" disabled={busy} className={`ui-btn ui-btn-primary ${hero ? 'ui-btn-lg' : 'min-h-[44px]'} sm:min-w-[11rem]`} data-state={busy ? 'loading' : undefined}>
            {busy ? <><Loader2 className="h-4 w-4 animate-spin" aria-hidden />{t('ui.form.running')}</> : <>{t('ui.hero.cta')}<ArrowRight className="h-4 w-4" aria-hidden /></>}
          </button>
        </div>
        {invalid && <p id={errId} role="alert" className="mt-2 text-sm text-ui-danger">{t('ui.form.invalid')}</p>}
        {restored && session && !busy && <p role="status" className="mt-2 flex items-center gap-1.5 text-sm text-ui-primary-text"><Info className="h-4 w-4" aria-hidden />{t('ui.form.restored')}</p>}

        {session && (
          <fieldset className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-ui-text-2" disabled={busy}>
            <legend className="sr-only">{t('ui.form.options')}</legend>
            <label className={`inline-flex items-center gap-2 ${deepAllowed ? '' : 'opacity-60'}`}>
              <Switch checked={deep} onCheckedChange={setDeep} disabled={busy || !deepAllowed} aria-describedby={!deepAllowed ? 'deep-hint' : undefined} />
              {deep ? s.deep : s.single}{!deepAllowed && <Lock className="h-3.5 w-3.5" aria-label={t('ui.form.locked')} />}
            </label>
            {deep && (
              <label className="inline-flex items-center gap-2">{s.maxPages}
                <select value={maxPages} onChange={(e) => setMaxPages(Number(e.target.value))} className="ui-select min-h-[34px] py-1">
                  {Array.from({ length: maxAllowedPages - 1 }, (_, i) => i + 2).map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </label>
            )}
            <label className="inline-flex items-center gap-2"><Switch checked={consent} onCheckedChange={setConsent} disabled={busy} />{s.consentPhases}</label>
          </fieldset>
        )}
        {session && !deepAllowed && me && (
          <p id="deep-hint" className="mt-2 text-xs text-ui-muted">{t('scanForm.deepNeedsPlan')} <Link to="/configuracoes#planos" className="ui-link">{t('visibility.comparePlans')}</Link></p>
        )}
        <p id={hintId} className="mt-2.5 text-[13px] text-ui-muted">{session ? t('ui.form.hintSignedIn') : t('ui.form.hintVisitor')}</p>
        {session && me && !hero && <QuotaPanel me={me} className="mt-2" />}
      </form>

      {!session && askAuth && (
        <div ref={ctaRef} tabIndex={-1} className="ui-enter mt-3 rounded-[12px] border border-ui-primary bg-ui-primary-soft p-4 outline-none" role="region" aria-label={t('scanForm.ctaTitle')}>
          <p className="font-semibold text-ui-text">{t('scanForm.ctaTitle')}</p>
          <p className="mt-1 text-sm text-ui-text-2">{t('ui.form.authExplain')}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link to="/auth?mode=signup" onClick={keepTarget} className="ui-btn ui-btn-primary"><UserPlus className="h-4 w-4" aria-hidden />{t('scanForm.ctaSignup')}</Link>
            <Link to="/auth?mode=signin" onClick={keepTarget} className="ui-btn ui-btn-secondary"><LogIn className="h-4 w-4" aria-hidden />{t('nav.signIn')}</Link>
          </div>
        </div>
      )}
    </div>
  );
}
