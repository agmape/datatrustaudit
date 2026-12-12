import { ReactNode, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowLeft, ClipboardList, FileSearch, History, LayoutDashboard, Loader2, Menu, PanelLeftClose, PanelLeftOpen, Plug, Settings, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useI18n } from '@/context/I18nContext';
import Logo from '@/components/brand/Logo';
import ThemeSwitcher from '@/components/ThemeSwitcher';
import LanguageSwitcher from '@/components/LanguageSwitcher';
import AccountMenu from '@/components/AccountMenu';
import TestModeBanner from '@/components/SimulationBanner';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { ACTIVE, useRun } from '@/features/run/RunContext';

const NAV_KEY = 'dt-sidebar-collapsed';

export const NAV = [
  { to: '/app', key: 'overview', icon: LayoutDashboard, end: true },
  { to: '/app/diagnosticos', key: 'diagnostics', icon: FileSearch },
  { to: '/app/plano', key: 'plan', icon: ClipboardList },
  { to: '/app/historico', key: 'history', icon: History, also: ['/auditorias/'] },
  { to: '/app/integracoes', key: 'integrations', icon: Plug },
  { to: '/configuracoes', key: 'settings', icon: Settings },
] as const;

function NavItems({ compact = false, onNavigate }: { compact?: boolean; onNavigate?: () => void }) {
  const { t } = useI18n();
  const { me } = useAuth();
  const { pathname } = useLocation();
  const items = [...NAV, ...(me?.user.is_admin ? [{ to: '/admin', key: 'admin', icon: ShieldCheck } as const] : [])];
  return (
    <ul className="space-y-1">
      {items.map((it) => {
        const Icon = it.icon;
        const label = t(`ui.nav.${it.key}`);
        const active = ('end' in it && it.end ? pathname === it.to : pathname === it.to || pathname.startsWith(`${it.to}/`))
          || ('also' in it && it.also.some((p) => pathname.startsWith(p)));
        return (
          <li key={it.to}>
            <Link to={it.to} onClick={onNavigate} title={compact ? label : undefined} aria-label={compact ? label : undefined}
              aria-current={active ? 'page' : undefined} className={`ui-nav-item ${compact ? 'justify-center px-0' : ''}`}>
              <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden />
              {!compact && <span className="truncate">{label}</span>}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** "An audit is running" — only while there is a real pending run in this browser. */
function RunIndicator() {
  const { t } = useI18n();
  const { state } = useRun();
  if (!ACTIVE.includes(state.phase)) return null;
  const lost = state.phase === 'connection_lost';
  return (
    <Link to="/app" className={`hidden items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold sm:inline-flex ${lost ? 'border-ui-warning text-ui-warning' : 'border-ui-border text-ui-primary-text'}`}>
      {lost ? <span className="ui-live-dot" aria-hidden /> : <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden />}
      {lost ? t('ui.run.phase.connection_lost') : t('ui.run.indicator')}
    </Link>
  );
}

export interface ShellProps {
  title: string;
  description?: ReactNode;
  context?: ReactNode;
  actions?: ReactNode;
  back?: { to: string; label: string };
  children: ReactNode;
  wide?: boolean;
}

/** Logged-in application frame: collapsible sidebar (desktop), drawer (mobile), page title and context. */
export default function AppShell({ title, description, context, actions, back, children, wide = false }: ShellProps) {
  const { t } = useI18n();
  const { me } = useAuth();
  const [collapsed, setCollapsed] = useState(() => { try { return localStorage.getItem(NAV_KEY) === '1'; } catch { return false; } });
  const [open, setOpen] = useState(false);
  useEffect(() => { try { localStorage.setItem(NAV_KEY, collapsed ? '1' : '0'); } catch { /* ignore */ } }, [collapsed]);
  useEffect(() => { document.title = `${title} · DataTrust Audit`; return () => { document.title = 'DataTrust Audit'; }; }, [title]);
  const ent = me?.entitlements;
  const isRealAdmin = me?.plan === 'admin' && !me?.test_context;

  return (
    <div className="ui-page font-sans">
      <a href="#conteudo" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-ui-primary focus:px-4 focus:py-2 focus:text-white">{t('ui.skipContent')}</a>
      <TestModeBanner />
      <div className={`grid min-h-screen grid-cols-[minmax(0,1fr)] ${collapsed ? 'lg:grid-cols-[72px_minmax(0,1fr)]' : 'lg:grid-cols-[264px_minmax(0,1fr)]'} transition-[grid-template-columns] duration-base ease-out`}>
        {/* desktop sidebar */}
        <div className="hidden border-r border-ui-border bg-ui-surface lg:block">
        <aside className="sticky top-0 flex h-screen flex-col" aria-label={t('ui.nav.app')}>
          <div className={`flex h-16 items-center border-b border-ui-border ${collapsed ? 'justify-center px-2' : 'px-5'}`}><Logo to="/app" compact={collapsed} /></div>
          <nav className={`flex-1 overflow-y-auto py-4 ${collapsed ? 'px-3' : 'px-4'}`} aria-label={t('ui.nav.app')}><NavItems compact={collapsed} /></nav>
          {!collapsed && me && (
            <div className="mx-4 mb-3 rounded-[12px] border border-ui-border bg-ui-soft p-3 text-xs">
              <p className="text-ui-muted">{t('app.plan')}</p>
              <p className="mt-0.5 text-sm font-semibold text-ui-text">{isRealAdmin ? t('plans.admin') : ent?.plan_name}{me.test_context ? ` · ${t('settings.testContextShort')}` : ''}</p>
              {!me.quota.unlimited && me.quota.limit != null && (
                <p className="ui-num mt-1 text-ui-muted">{t('ui.shell.quota', { used: me.quota.used, limit: me.quota.limit })}</p>
              )}
            </div>
          )}
          <div className={`border-t border-ui-border p-3 ${collapsed ? 'flex justify-center' : ''}`}>
            <button type="button" onClick={() => setCollapsed((v) => !v)} aria-expanded={!collapsed} className={`ui-nav-item ${collapsed ? 'w-auto justify-center px-2.5' : ''}`}
              aria-label={collapsed ? t('r2.expandNav') : t('r2.collapseNav')} title={collapsed ? t('r2.expandNav') : undefined}>
              {collapsed ? <PanelLeftOpen className="h-[18px] w-[18px]" aria-hidden /> : <><PanelLeftClose className="h-[18px] w-[18px]" aria-hidden /><span>{t('r2.collapseNav')}</span></>}
            </button>
          </div>
        </aside>
        </div>

        <div className="flex min-w-0 flex-col">
          <header className="dt-header sticky top-0 z-30">
            <div className="flex h-16 items-center gap-3 px-4 sm:px-6">
              <Sheet open={open} onOpenChange={setOpen}>
                <SheetTrigger asChild>
                  <button type="button" className="ui-icon-btn -ml-2 lg:hidden" aria-label={t('ui.nav.openMenu')}><Menu className="h-5 w-5" aria-hidden /></button>
                </SheetTrigger>
                <SheetContent side="left" className="w-[84vw] max-w-xs border-ui-border bg-ui-surface p-0">
                  <SheetHeader className="border-b border-ui-border px-5 py-4 text-left">
                    <SheetTitle asChild><div><Logo to="/app" /></div></SheetTitle>
                    <SheetDescription className="sr-only">{t('ui.nav.app')}</SheetDescription>
                  </SheetHeader>
                  <nav className="p-4" aria-label={t('ui.nav.app')}><NavItems onNavigate={() => setOpen(false)} /></nav>
                  <div className="flex items-center justify-between border-t border-ui-border px-5 py-4"><LanguageSwitcher /><ThemeSwitcher /></div>
                </SheetContent>
              </Sheet>
              <div className="lg:hidden"><Logo to="/app" compact /></div>
              <div className="ml-auto flex items-center gap-2">
                <RunIndicator />
                <div className="hidden md:block"><LanguageSwitcher /></div>
                <div className="hidden md:block"><ThemeSwitcher /></div>
                <AccountMenu />
              </div>
            </div>
          </header>

          <main id="conteudo" className={`mx-auto w-full flex-1 px-4 py-6 sm:px-6 sm:py-8 ${wide ? 'max-w-[1400px]' : 'max-w-6xl'}`}>
            {back && <Link to={back.to} className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-ui-muted hover:text-ui-text"><ArrowLeft className="h-4 w-4" aria-hidden />{back.label}</Link>}
            <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
              <div className="min-w-0">
                <h1 className="ui-title text-ui-text">{title}</h1>
                {description && <p className="mt-1 max-w-2xl text-[15px] text-ui-muted">{description}</p>}
                {context && <div className="mt-3">{context}</div>}
              </div>
              {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
            </div>
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}
