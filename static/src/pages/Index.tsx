import { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AlertTriangle, ArrowRight, Ban, CheckCircle2, ChevronRight, CircleDashed, ClipboardList, Cookie, Eye, FileSearch, Globe, HelpCircle, Layers, ListChecks, Lock, MinusCircle, PlayCircle, Radar, ShieldCheck, Sparkles } from 'lucide-react';
import { useI18n } from '@/context/I18nContext';
import { useAuth } from '@/context/AuthContext';
import AppHeader from '@/components/AppHeader';
import AuditErrorBoundary from '@/components/AuditErrorBoundary';
import Reveal from '@/components/brand/Reveal';
import { LogoMark } from '@/components/brand/Logo';
import DataFlowHero from '@/components/site/DataFlowHero';
import AuditForm from '@/features/run/AuditForm';
import RunStatus from '@/features/run/RunStatus';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';

const STEPS = [
  { key: 'open', icon: Globe },
  { key: 'collect', icon: Radar },
  { key: 'consent', icon: ShieldCheck },
  { key: 'organize', icon: ListChecks },
] as const;

const BENEFITS = [
  { key: 'firing', icon: Eye, to: '/demonstracao?area=evidencias&secao=ferramentas' },
  { key: 'consent', icon: Cookie, to: '/demonstracao?area=privacidade' },
  { key: 'plan', icon: ClipboardList, to: '/demonstracao?area=plano' },
] as const;

const STATES = [
  { key: 'problem', icon: AlertTriangle, cls: 'ui-badge-danger' },
  { key: 'confirm', icon: HelpCircle, cls: 'ui-badge-warning' },
  { key: 'notObserved', icon: MinusCircle, cls: 'ui-badge-neutral' },
  { key: 'notVerified', icon: CircleDashed, cls: 'ui-badge-neutral' },
  { key: 'blocked', icon: Ban, cls: 'ui-badge-neutral' },
  { key: 'ok', icon: CheckCircle2, cls: 'ui-badge-success' },
] as const;

const FAQ = ['what', 'login', 'demo', 'legal', 'access', 'data'] as const;

/** Example finding, written the way the report talks to a manager. Clearly marked as an example. */
function ExampleFinding() {
  const { t } = useI18n();
  return (
    <article className="ui-surface overflow-hidden" aria-labelledby="ex-title">
      <div className="flex flex-wrap items-center gap-2 border-b border-ui-border bg-ui-soft px-5 py-3">
        <span className="ui-badge ui-badge-cyan">{t('ui.example.badge')}</span>
        <span className="ui-badge ui-badge-warning"><HelpCircle className="h-3.5 w-3.5" aria-hidden />{t('ui.states.confirm')}</span>
        <span className="text-xs text-ui-muted">{t('ui.example.category')}</span>
      </div>
      <div className="p-5 sm:p-6">
        <h3 id="ex-title" className="text-lg font-bold leading-snug">{t('ui.example.title')}</h3>
        <dl className="mt-4 grid gap-4 text-[14.5px] sm:grid-cols-2">
          {(['observed', 'why', 'evidence', 'next', 'verify'] as const).map((k) => (
            <div key={k} className={k === 'observed' ? 'sm:col-span-2' : ''}>
              <dt className="text-xs font-semibold uppercase tracking-wide text-ui-muted">{t(`ui.example.l.${k}`)}</dt>
              <dd className="mt-1 text-ui-text-2">{t(`ui.example.v.${k}`)}</dd>
            </div>
          ))}
        </dl>
        <details className="group mt-5 rounded-[12px] border border-ui-border">
          <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-semibold text-ui-primary-text [&::-webkit-details-marker]:hidden">
            <ChevronRight className="h-4 w-4 transition-transform duration-base group-open:rotate-90" aria-hidden />{t('ui.example.tech')}
          </summary>
          <div className="space-y-2 border-t border-ui-border px-4 py-3 font-mono text-[12.5px] text-ui-text-2">
            <p>event: <span className="text-ui-text">page_view</span> · {t('ui.example.techSeen', { n: 2 })}</p>
            <p>destination: <span className="text-ui-text">G-XXXXXXXXXX</span> (GA4)</p>
            <p>request: <span className="text-ui-text">https://www.google-analytics.com/g/collect?en=page_view&amp;…</span></p>
            <p>{t('ui.example.techCond')}</p>
          </div>
        </details>
      </div>
    </article>
  );
}

const Index = () => {
  const { t } = useI18n();
  const { session } = useAuth();
  const { hash } = useLocation();
  useEffect(() => { document.title = `DataTrust Audit · ${t('ui.hero.titleShort')}`; return () => { document.title = 'DataTrust Audit'; }; }, [t]);
  // hash links from other pages (/#como-funciona) land on the section
  useEffect(() => {
    if (!hash) return;
    const el = document.getElementById(hash.slice(1));
    if (el) window.setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  }, [hash]);

  return (
    <div className="ui-page font-sans">
      <a href="#analisar" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-ui-primary focus:px-4 focus:py-2 focus:text-white">{t('ui.skip')}</a>
      <AppHeader />

      <main>
        {/* ── HERO ───────────────────────────────────────────── */}
        <section id="produto" className="relative scroll-mt-20" aria-labelledby="hero-title">
          <div className="ui-hero-bg" aria-hidden />
          <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-4 pb-20 pt-10 sm:px-6 md:pt-16 lg:grid-cols-[minmax(0,1.02fr)_minmax(0,1fr)] lg:gap-14 lg:pb-28">
            <div className="ui-enter">
              <p className="ui-badge ui-badge-info mb-5"><Sparkles className="h-3.5 w-3.5" aria-hidden />{t('ui.hero.eyebrow')}</p>
              <h1 id="hero-title" className="ui-h1 max-w-[16ch] text-ui-text">{t('ui.hero.title')}</h1>
              <p className="mt-5 max-w-xl text-[17px] leading-relaxed text-ui-text-2 md:text-lg">{t('ui.hero.sub')}</p>
              <div id="analisar" className="mt-8 max-w-xl scroll-mt-24">
                <AuditErrorBoundary><AuditForm variant="hero" /></AuditErrorBoundary>
              </div>
              <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
                <Link to="/demonstracao" className="group inline-flex items-center gap-2 font-semibold text-ui-text">
                  <PlayCircle className="h-5 w-5 text-ui-cyan" aria-hidden />{t('ui.hero.demo')}
                  <ArrowRight className="h-4 w-4 transition-transform duration-base group-hover:translate-x-0.5" aria-hidden />
                </Link>
                <span className="text-ui-muted">{t('ui.hero.demoNote')}</span>
              </div>
            </div>
            <div className="ui-fade min-w-0" style={{ animationDelay: '120ms' }}>
              <DataFlowHero />
            </div>
          </div>
          {session && <div className="relative mx-auto -mt-10 max-w-7xl px-4 pb-12 sm:px-6"><RunStatus /></div>}
        </section>

        {/* ── HOW IT WORKS ───────────────────────────────────── */}
        <section id="como-funciona" className="scroll-mt-20 border-t border-ui-border bg-ui-bg py-20 sm:py-24" aria-labelledby="how-title">
          <div className="mx-auto max-w-7xl px-4 sm:px-6">
            <Reveal className="max-w-2xl">
              <p className="ui-eyebrow">{t('ui.how.eyebrow')}</p>
              <h2 id="how-title" className="ui-h2 mt-2">{t('ui.how.title')}</h2>
              <p className="mt-3 text-ui-text-2">{t('ui.how.sub')}</p>
            </Reveal>
            <ol className="relative mt-12 grid gap-6 md:grid-cols-4">
              <div className="absolute left-0 right-0 top-6 hidden h-px bg-gradient-to-r from-transparent via-ui-border to-transparent md:block" aria-hidden />
              {STEPS.map(({ key, icon: Icon }, i) => (
                <Reveal as="li" key={key} delay={i * 90} className="relative">
                  <div className="flex items-center gap-3">
                    <span className="relative z-10 flex h-12 w-12 items-center justify-center rounded-[14px] border border-ui-border bg-ui-surface text-ui-primary-text shadow-[var(--shadow-sm)]">
                      <Icon className="h-5 w-5" aria-hidden />
                    </span>
                    <span className="ui-num text-xs font-semibold text-ui-muted">{t('ui.how.step', { n: i + 1 })}</span>
                  </div>
                  <h3 className="ui-h3 mt-4">{t(`ui.how.s.${key}.t`)}</h3>
                  <p className="mt-1.5 text-[14.5px] leading-relaxed text-ui-text-2">{t(`ui.how.s.${key}.d`)}</p>
                </Reveal>
              ))}
            </ol>
          </div>
        </section>

        {/* ── BENEFITS ───────────────────────────────────────── */}
        <section id="recursos" className="scroll-mt-20 border-t border-ui-border bg-ui-bg py-20 sm:py-24" aria-labelledby="ben-title">
          <div className="mx-auto max-w-7xl px-4 sm:px-6">
            <Reveal className="max-w-2xl">
              <p className="ui-eyebrow">{t('ui.ben.eyebrow')}</p>
              <h2 id="ben-title" className="ui-h2 mt-2">{t('ui.ben.title')}</h2>
            </Reveal>
            <div className="mt-10 grid gap-5 md:grid-cols-3">
              {BENEFITS.map(({ key, icon: Icon, to }, i) => (
                <Reveal key={key} delay={i * 90}>
                  <Link to={to} className="ui-surface ui-card-link group flex h-full flex-col p-6">
                    <span className="flex h-11 w-11 items-center justify-center rounded-[12px] bg-ui-primary-soft text-ui-primary-text"><Icon className="h-5 w-5" aria-hidden /></span>
                    <h3 className="ui-h3 mt-5">{t(`ui.ben.b.${key}.t`)}</h3>
                    <p className="mt-2 flex-1 text-[14.5px] leading-relaxed text-ui-text-2">{t(`ui.ben.b.${key}.d`)}</p>
                    <span className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-ui-primary-text">
                      {t('ui.ben.seeInDemo')}<ArrowRight className="h-4 w-4 transition-transform duration-base group-hover:translate-x-0.5" aria-hidden />
                    </span>
                  </Link>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* ── EXAMPLE DIAGNOSIS ──────────────────────────────── */}
        <section className="border-t border-ui-border py-20 sm:py-24" aria-labelledby="exs-title">
          <div className="mx-auto grid max-w-7xl gap-10 px-4 sm:px-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:items-center">
            <Reveal>
              <p className="ui-eyebrow">{t('ui.example.eyebrow')}</p>
              <h2 id="exs-title" className="ui-h2 mt-2">{t('ui.example.heading')}</h2>
              <p className="mt-3 text-ui-text-2">{t('ui.example.sub')}</p>
              <ul className="mt-6 space-y-3 text-[14.5px] text-ui-text-2">
                {(['a', 'b', 'c'] as const).map((k) => (
                  <li key={k} className="flex gap-3"><CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-ui-cyan" aria-hidden />{t(`ui.example.points.${k}`)}</li>
                ))}
              </ul>
              <Link to="/demonstracao" className="ui-btn ui-btn-secondary mt-7">{t('ui.hero.demo')}<ArrowRight className="h-4 w-4" aria-hidden /></Link>
            </Reveal>
            <Reveal delay={100}><ExampleFinding /></Reveal>
          </div>
        </section>

        {/* ── EVIDENCE, COVERAGE, LIMITS ─────────────────────── */}
        <section className="border-t border-ui-border py-20 sm:py-24" aria-labelledby="lim-title">
          <div className="mx-auto max-w-7xl px-4 sm:px-6">
            <Reveal className="max-w-2xl">
              <p className="ui-eyebrow">{t('ui.lim.eyebrow')}</p>
              <h2 id="lim-title" className="ui-h2 mt-2">{t('ui.lim.title')}</h2>
              <p className="mt-3 text-ui-text-2">{t('ui.lim.sub')}</p>
            </Reveal>
            <div className="mt-10 grid gap-5 lg:grid-cols-3">
              <Reveal className="ui-surface p-6">
                <h3 className="ui-h3 flex items-center gap-2"><FileSearch className="h-5 w-5 text-ui-primary-text" aria-hidden />{t('ui.lim.checked.t')}</h3>
                <ul className="mt-4 space-y-2 text-[14.5px] text-ui-text-2">{(['a', 'b', 'c', 'd'] as const).map((k) => <li key={k} className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-ui-success" aria-hidden />{t(`ui.lim.checked.${k}`)}</li>)}</ul>
              </Reveal>
              <Reveal delay={90} className="ui-surface p-6">
                <h3 className="ui-h3 flex items-center gap-2"><Lock className="h-5 w-5 text-ui-warning" aria-hidden />{t('ui.lim.not.t')}</h3>
                <ul className="mt-4 space-y-2 text-[14.5px] text-ui-text-2">{(['a', 'b', 'c', 'd'] as const).map((k) => <li key={k} className="flex gap-2"><MinusCircle className="mt-0.5 h-4 w-4 shrink-0 text-ui-muted" aria-hidden />{t(`ui.lim.not.${k}`)}</li>)}</ul>
              </Reveal>
              <Reveal delay={180} className="ui-surface p-6">
                <h3 className="ui-h3 flex items-center gap-2"><Layers className="h-5 w-5 text-ui-cyan" aria-hidden />{t('ui.lim.read.t')}</h3>
                <ul className="mt-4 space-y-2.5">
                  {STATES.map(({ key, icon: Icon, cls }) => (
                    <li key={key} className="flex flex-wrap items-center gap-2 text-[14px] text-ui-text-2">
                      <span className={`ui-badge ${cls}`}><Icon className="h-3.5 w-3.5" aria-hidden />{t(`ui.states.${key}`)}</span>
                      <span className="text-[13px] text-ui-muted">{t(`ui.states.d.${key}`)}</span>
                    </li>
                  ))}
                </ul>
              </Reveal>
            </div>
            <Reveal className="mt-6 rounded-[12px] border border-ui-border bg-ui-soft px-5 py-4 text-[14px] text-ui-text-2">{t('ui.lim.legal')}</Reveal>
          </div>
        </section>

        {/* ── FAQ ────────────────────────────────────────────── */}
        <section className="border-t border-ui-border py-20 sm:py-24" aria-labelledby="faq-title">
          <div className="mx-auto grid max-w-7xl gap-10 px-4 sm:px-6 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
            <Reveal>
              <p className="ui-eyebrow">{t('ui.faq.eyebrow')}</p>
              <h2 id="faq-title" className="ui-h2 mt-2">{t('ui.faq.title')}</h2>
            </Reveal>
            <Reveal delay={80}>
              <Accordion type="single" collapsible className="ui-surface divide-y divide-ui-border px-5">
                {FAQ.map((k) => (
                  <AccordionItem key={k} value={k} className="border-0">
                    <AccordionTrigger className="text-left text-[15px] font-semibold hover:no-underline">{t(`ui.faq.q.${k}`)}</AccordionTrigger>
                    <AccordionContent className="text-[14.5px] leading-relaxed text-ui-text-2">{t(`ui.faq.a.${k}`)}</AccordionContent>
                  </AccordionItem>
                ))}
              </Accordion>
            </Reveal>
          </div>
        </section>

        {/* ── FINAL CTA ──────────────────────────────────────── */}
        <section className="border-t border-ui-border py-20" aria-labelledby="cta-title">
          <Reveal className="relative mx-auto max-w-5xl overflow-hidden rounded-[24px] border border-ui-border bg-ui-surface px-6 py-12 text-center sm:px-12">
            <div className="ui-hero-bg opacity-70" aria-hidden />
            <div className="relative">
              <h2 id="cta-title" className="ui-h2">{t('ui.cta.title')}</h2>
              <p className="mx-auto mt-3 max-w-xl text-ui-text-2">{t('ui.cta.sub')}</p>
              <div className="mt-7 flex flex-wrap justify-center gap-3">
                <a href="#analisar" onClick={() => window.setTimeout(() => document.querySelector<HTMLInputElement>('#analisar input')?.focus({ preventScroll: true }), 400)} className="ui-btn ui-btn-primary ui-btn-lg">{t('ui.hero.cta')}<ArrowRight className="h-4 w-4" aria-hidden /></a>
                <Link to="/demonstracao" className="ui-btn ui-btn-secondary ui-btn-lg">{t('ui.hero.demo')}</Link>
              </div>
            </div>
          </Reveal>
        </section>
      </main>

      <footer className="border-t border-ui-border py-10">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 text-sm text-ui-muted sm:px-6 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-2.5"><LogoMark className="h-6 w-6" /><span>© {new Date().getFullYear()} DataTrust Audit · {t('home.footer')}</span></div>
          <nav className="flex flex-wrap gap-x-5 gap-y-2" aria-label={t('ui.footer.nav')}>
            <a href="#como-funciona" className="hover:text-ui-text">{t('ui.nav.how')}</a>
            <Link to="/demonstracao" className="hover:text-ui-text">{t('ui.nav.demo')}</Link>
            <a className="hover:text-ui-text" href="mailto:datatrustaudit@gmail.com">{t('home.contact')}</a>
          </nav>
        </div>
      </footer>
    </div>
  );
};

export default Index;
