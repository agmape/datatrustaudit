import { Check, Monitor, Moon, Sun } from 'lucide-react';
import { useTheme, type ThemeMode } from '@/context/ThemeContext';
import { useI18n } from '@/context/I18nContext';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';

const OPTIONS: { id: ThemeMode; icon: typeof Sun }[] = [{ id: 'dark', icon: Moon }, { id: 'light', icon: Sun }, { id: 'system', icon: Monitor }];

/** Theme menu: dark, light, or follow the system. The trigger shows the theme in use. */
export default function ThemeSwitcher() {
  const { theme, resolved, setTheme } = useTheme();
  const { t } = useI18n();
  const Current = resolved === 'light' ? Sun : Moon;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="ui-icon-btn" aria-label={`${t('theme.label')}: ${t(`theme.${theme}`)}`} title={t('theme.label')}>
          <Current className="h-[18px] w-[18px]" aria-hidden />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuLabel className="text-xs font-semibold text-muted-foreground">{t('theme.label')}</DropdownMenuLabel>
        {OPTIONS.map(({ id, icon: Icon }) => (
          <DropdownMenuItem key={id} onSelect={() => setTheme(id)} aria-checked={theme === id} role="menuitemradio">
            <Icon className="mr-2 h-4 w-4" aria-hidden />
            <span className="flex-1">{t(`theme.${id}`)}</span>
            {theme === id && <Check className="h-4 w-4" aria-hidden />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
