import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowRight, Menu } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useI18n } from '@/context/I18nContext';
import Logo from '@/components/brand/Logo';
import ThemeSwitcher from './ThemeSwitcher';
import LanguageSwitcher from './LanguageSwitcher';
import AccountMenu from './AccountMenu';
import TestModeBanner from './SimulationBanner';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';

const SECTIONS = [['produto', 'ui.nav.product'], ['como-funciona', 'ui.nav.how'], ['recursos', 'ui.nav.features']] as const;

/** Public site header: brand, short navigation (sections of the home page), language, theme, account and one main action. */
const AppHeader = () => {
  const { t } = useI18n();
  const { session } = useAuth();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 8);
    on(); window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  const href = (id: string) => (pathname === '/' ? `#${id}` : `/#${id}`);
  const cta = session
    ? <Link to="/app" className="ui-btn ui-btn-primary">{t('ui.nav.openPanel')}<ArrowRight className="h-4 w-4" aria-hidden /></Link>
    : <Link to="/#analisar" className="ui-btn ui-btn-primary">{t('ui.hero.cta')}</Link>;
  return (
    <>
      <TestModeBanner />
      <header className={`sticky top-0 z-40 transition-[background-color,border-color,box-shadow] duration-base ${scrolled ? 'dt-header shadow-[var(--shadow-sm)]' : 'border-b border-transparent'}`}>
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4 sm:px-6">
          <Logo />
          <nav className="ml-6 hidden items-center gap-1 lg:flex" aria-label={t('ui.nav.main')}>
            {SECTIONS.map(([id, key]) => (
              <a key={id} href={href(id)} className="rounded-lg px-3 py-2 text-sm font-medium text-ui-muted transition-colors duration-fast hover:text-ui-text">{t(key)}</a>
            ))}
            <Link to="/demonstracao" className="rounded-lg px-3 py-2 text-sm font-medium text-ui-muted transition-colors duration-fast hover:text-ui-text">{t('ui.nav.demo')}</Link>
          </nav>
          <div className="ml-auto hidden items-center gap-2 md:flex">
            <LanguageSwitcher />
            <ThemeSwitcher />
            {session ? <AccountMenu showEmail={false} /> : <Link to="/auth?mode=signin" className="ui-btn ui-btn-ghost">{t('nav.signIn')}</Link>}
            {cta}
          </div>
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <button type="button" className="ui-icon-btn ml-auto md:hidden" aria-label={t('ui.nav.openMenu')}><Menu className="h-5 w-5" aria-hidden /></button>
            </SheetTrigger>
            <SheetContent side="right" className="w-[86vw] max-w-sm border-ui-border bg-ui-surface p-0">
              <SheetHeader className="border-b border-ui-border px-5 py-4 text-left">
                <SheetTitle className="text-base">{t('ui.nav.menu')}</SheetTitle>
                <SheetDescription className="sr-only">{t('ui.nav.main')}</SheetDescription>
              </SheetHeader>
              <nav className="flex flex-col gap-1 p-3" aria-label={t('ui.nav.main')}>
                {SECTIONS.map(([id, key]) => (
                  <a key={id} href={href(id)} onClick={() => setOpen(false)} className="ui-nav-item">{t(key)}</a>
                ))}
                <Link to="/demonstracao" onClick={() => setOpen(false)} className="ui-nav-item">{t('ui.nav.demo')}</Link>
                {session && <Link to="/app" onClick={() => setOpen(false)} className="ui-nav-item">{t('ui.nav.openPanel')}</Link>}
              </nav>
              <div className="space-y-4 border-t border-ui-border p-5">
                <div className="flex items-center justify-between gap-3"><span className="text-sm text-ui-muted">{t('nav.language')}</span><LanguageSwitcher /></div>
                <div className="flex items-center justify-between gap-3"><span className="text-sm text-ui-muted">{t('theme.label')}</span><ThemeSwitcher /></div>
                {session ? <AccountMenu /> : (
                  <div className="grid gap-2">
                    <Link to="/#analisar" onClick={() => setOpen(false)} className="ui-btn ui-btn-primary">{t('ui.hero.cta')}</Link>
                    <Link to="/auth?mode=signin" onClick={() => setOpen(false)} className="ui-btn ui-btn-secondary">{t('nav.signIn')}</Link>
                  </div>
                )}
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </header>
    </>
  );
};

export default AppHeader;
