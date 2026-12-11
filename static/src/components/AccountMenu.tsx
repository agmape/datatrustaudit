import { Link } from 'react-router-dom';
import { History, LayoutDashboard, LogOut, Settings, ShieldCheck, UserRound } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useI18n } from '@/context/I18nContext';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';

export default function AccountMenu({ showEmail = true }: { showEmail?: boolean }) {
  const { me, signOut } = useAuth();
  const { t } = useI18n();
  const planLabel = me ? `${me.plan === 'admin' ? t('plans.admin') : me.entitlements.plan_name}${me.test_context ? ` (${t('settings.testContextShort')})` : ''}` : '';
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-ui-border bg-ui-surface px-2.5 text-sm text-ui-text-2 transition-colors duration-fast hover:border-ui-border-strong hover:text-ui-text" aria-label={t('nav.account')}>
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-ui-primary-soft text-ui-primary-text"><UserRound className="h-3.5 w-3.5" aria-hidden /></span>
          {showEmail && <span className="hidden max-w-[11rem] truncate md:inline">{me?.user.email || t('nav.account')}</span>}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <div className="px-2 py-1.5">
          <p className="truncate text-sm font-medium">{me?.user.email}</p>
          {planLabel && <p className="text-xs text-muted-foreground">{t('app.plan')}: {planLabel}</p>}
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild><Link to="/app"><LayoutDashboard className="mr-2 h-4 w-4" aria-hidden />{t('ui.nav.overview')}</Link></DropdownMenuItem>
        <DropdownMenuItem asChild><Link to="/app/historico"><History className="mr-2 h-4 w-4" aria-hidden />{t('ui.nav.history')}</Link></DropdownMenuItem>
        <DropdownMenuItem asChild><Link to="/configuracoes"><Settings className="mr-2 h-4 w-4" aria-hidden />{t('nav.settings')}</Link></DropdownMenuItem>
        {me?.user.is_admin && <DropdownMenuItem asChild><Link to="/admin"><ShieldCheck className="mr-2 h-4 w-4" aria-hidden />{t('nav.admin')}</Link></DropdownMenuItem>}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void signOut()}><LogOut className="mr-2 h-4 w-4" aria-hidden />{t('nav.signOut')}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
