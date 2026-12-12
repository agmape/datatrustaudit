import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ClipboardList, Copy, Download, FileJson, FileSpreadsheet, FileText, FileSearch, LayoutDashboard, PanelLeftClose, PanelLeftOpen, ShieldCheck } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { toast } from '@/hooks/use-toast';
import { useI18n } from '@/context/I18nContext';
import type { AuditReport } from './types';
import { exportEvidenceCsv, exportFindingsCsv, exportJson, exportPdf, exportXlsx, summaryText } from './exporters';
import { managerSummary, normalizeReport, type AdvisorItem } from './report/advisor';
import { AREAS, useReportNav, useScrollMemory, type Area } from './report/useReportNav';
import ManagerSummary from './report/ManagerSummary';
import ActionPlan from './report/ActionPlan';
import PrivacyArea from './report/PrivacyArea';
import EvidenceArea from './report/EvidenceArea';

const ICONS: Record<Area, typeof LayoutDashboard> = { resumo: LayoutDashboard, plano: ClipboardList, privacidade: ShieldCheck, evidencias: FileSearch };
const NAV_KEY = 'dt-report-nav-collapsed';

/**
 * Audit report 2.0: four destinations (summary, action plan, privacy, technical evidence), each with its own URL.
 * Same canonical report and findings as before; only the presentation changed. Works with old reports.
 */
export default function ReportView({ r: raw }: { r: AuditReport }) {
  const { t, s: dict, formatDate, formatDay, language } = useI18n();
  const r = useMemo(() => normalizeReport(raw), [raw]);
  const nav = useReportNav();
  const summary = useMemo(() => managerSummary(r, language), [r, language]);
  const idx = useMemo(() => new Map(r.evidence.map((e) => [e.id, e])), [r.evidence]);
  const topRef = useRef<HTMLDivElement>(null);
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(NAV_KEY) === '1');
  useEffect(() => { localStorage.setItem(NAV_KEY, collapsed ? '1' : '0'); }, [collapsed]);
  const focusId = nav.area === 'evidencias' && nav.params.get('achado') ? `ev-${nav.params.get('achado')}` : null;
  useScrollMemory(nav.locKey, nav.area, topRef, focusId);

  const site = summary.site;
  const [host, path] = (() => { try { const u = new URL(site); return [u.host, u.pathname === '/' ? '' : u.pathname]; } catch { return [site, '']; } })();
  const date = formatDay(r.finished_at || r.started_at);
  const pagesOk = r.pages.filter((p) => ['completed', 'partial'].includes(p.status)).length;
  const scen = (['accept', 'reject'] as const).filter((p) => r.consent?.phases?.[p]?.interaction?.status === 'performed').length + (r.capabilities?.runtime_js ? 1 : 0);
  const counts: Record<Area, number | null> = {
    resumo: null,
    plano: summary.items.filter((i) => i.kind === 'priority').length + summary.questions.length,
    privacidade: summary.items.filter((i) => (i.theme === 'privacy' || i.theme === 'personal_data') && (i.kind === 'priority' || i.kind === 'question')).length,
    evidencias: r.findings.length,
  };
  const onEvidence = (it: AdvisorItem) => nav.go('evidencias', { achado: it.primary.id, problema: it.findings.length > 1 ? it.ruleId : null }, { from: nav.area });
  const copySummary = async () => { try { await navigator.clipboard.writeText(summaryText(r, language)); toast({ title: dict.copySummary }); } catch { toast({ title: t('r2.copyManual') }); } };

  const NavButton = ({ a, compact }: { a: Area; compact?: boolean }) => {
    const Icon = ICONS[a];
    const label = t(`r2.area.${a}`);
    return (
      <button type="button" onClick={() => a !== nav.area && nav.go(a)} aria-current={nav.area === a ? 'page' : undefined}
        title={compact ? label : undefined} aria-label={compact ? label : undefined}
        className={`rpt-nav-item ${compact ? 'justify-center px-0' : ''}`}>
        <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden />
        {!compact && <span className="flex-1">{label}</span>}
        {!compact && counts[a] != null && counts[a]! > 0 && <span className="rpt-pill rpt-neutral">{counts[a]}</span>}
      </button>
    );
  };

  return (
    <div className="rpt space-y-4" ref={topRef}>
      {r.demo && (
        <p className="rpt-check rounded-xl border px-3 py-2 text-center text-sm font-semibold" role="note">{t('r2.demoBanner')}</p>
      )}
      <header className="rpt-card p-4 sm:p-5">
        <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
          <div className="min-w-0">
            <p className="rpt-eyebrow">{t('r2.auditOf')}</p>
            <h1 className="mt-0.5 text-xl font-bold [overflow-wrap:anywhere] sm:text-2xl">{host}</h1>
            {path && <p className="rpt-text-2 text-sm [overflow-wrap:anywhere]">{path}</p>}
            <p className="rpt-muted mt-1 text-sm">
              {formatDate(r.finished_at || r.started_at)} · {t('r2.scopePages', { ok: pagesOk, total: r.pages.length || 1 })} · {t('r2.scopeScenarios', { n: scen })}
            </p>
          </div>
          <div className="rpt-noprint flex shrink-0 flex-wrap gap-2">
            <DropdownMenu>
              <DropdownMenuTrigger asChild><button type="button" className="rpt-btn rpt-btn-quiet"><Download className="h-4 w-4" aria-hidden />{t('r2.export')}</button></DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="rpt">
                <DropdownMenuItem onSelect={() => void copySummary()}><Copy className="mr-2 h-4 w-4" />{dict.copySummary}</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => exportFindingsCsv(r, language)}><Download className="mr-2 h-4 w-4" />{dict.exportFindings}</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => exportEvidenceCsv(r, language)}><Download className="mr-2 h-4 w-4" />{dict.exportEvidence}</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void exportXlsx(r, language).catch(() => toast({ title: dict.exportError }))}><FileSpreadsheet className="mr-2 h-4 w-4" />{dict.exportXlsx}</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void exportPdf(r, language).catch(() => toast({ title: dict.exportError }))}><FileText className="mr-2 h-4 w-4" />{dict.exportPdf}</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => exportJson(r)}><FileJson className="mr-2 h-4 w-4" />{dict.exportJson}</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
        {(summary.partial || summary.scanFailed) && (
          <p className="rpt-check mt-3 flex items-start gap-2 rounded-lg border px-3 py-2 text-sm font-medium" role="status">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <span>{t(`report.state.${r.status}`)}. {t(`report.stateExplain.${r.status}`)}</span>
          </p>
        )}
        {r.visibility && !r.visibility.full && (
          <p className="rpt-muted mt-3 text-[13px]">
            {r.visibility.label || t('visibility.title')}: {t('visibility.details', { released: r.visibility.released_details, total: r.visibility.total_details })} · {r.visibility.plan_name}{' '}
            <Link to="/configuracoes#planos" className="rpt-link">{t('visibility.comparePlans')}</Link>
          </p>
        )}
      </header>

      {/* mobile: switch areas without scrolling the whole report */}
      <nav aria-label={t('r2.navLabel')} className="rpt-nav rpt-card sticky top-0 z-30 grid grid-cols-4 gap-1 p-1 md:hidden">
        {AREAS.map((a) => {
          const Icon = ICONS[a];
          return (
            <button key={a} type="button" onClick={() => a !== nav.area && nav.go(a)} aria-current={nav.area === a ? 'page' : undefined}
              className="rpt-nav-item flex-col gap-0.5 px-1 py-1.5 text-center text-[11.5px] leading-tight">
              <Icon className="h-[18px] w-[18px]" aria-hidden /><span>{t(`r2.areaShort.${a}`)}</span>
            </button>
          );
        })}
      </nav>

      <div className={`grid gap-5 ${collapsed ? 'md:grid-cols-[3.5rem_minmax(0,1fr)]' : 'md:grid-cols-[14.5rem_minmax(0,1fr)]'}`}>
        <nav aria-label={t('r2.navLabel')} className="rpt-nav hidden md:block">
          <div className="rpt-card sticky top-4 space-y-1 p-2">
            {AREAS.map((a) => <NavButton key={a} a={a} compact={collapsed} />)}
            <div className="rpt-divider my-1" />
            <button type="button" onClick={() => setCollapsed((v) => !v)} aria-expanded={!collapsed}
              className={`rpt-nav-item rpt-muted text-[13px] font-medium ${collapsed ? 'justify-center px-0' : ''}`} aria-label={collapsed ? t('r2.expandNav') : t('r2.collapseNav')}>
              {collapsed ? <PanelLeftOpen className="h-4 w-4" aria-hidden /> : <><PanelLeftClose className="h-4 w-4" aria-hidden /><span>{t('r2.collapseNav')}</span></>}
            </button>
          </div>
        </nav>

        <section id="report-area" className="min-w-0" aria-label={t(`r2.area.${nav.area}`)}>
          {nav.area === 'resumo' && <ManagerSummary r={r} s={summary} date={date} onEvidence={onEvidence} go={(a) => nav.go(a)} />}
          {nav.area === 'plano' && <ActionPlan r={r} s={summary} date={date} onEvidence={onEvidence} />}
          {nav.area === 'privacidade' && <PrivacyArea r={r} s={summary} onEvidence={onEvidence} />}
          {nav.area === 'evidencias' && <EvidenceArea r={r} s={summary} idx={idx} nav={nav} />}
        </section>
      </div>
      <p className="rpt-muted text-xs"><b>{dict.disclaimerTitle}:</b> {r.disclaimer || t('r2.disclaimerFallback')}</p>
    </div>
  );
}
