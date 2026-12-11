import { LANGUAGES, useI18n, type Language } from '@/context/I18nContext';

const LABEL: Record<Language, string> = { 'pt-BR': 'PT', en: 'EN', es: 'ES' };
const NAME: Record<Language, string> = { 'pt-BR': 'Português', en: 'English', es: 'Español' };

/** Compact segmented control. The visible code (PT/EN/ES) is the accessible name; the full language name is a tooltip. */
export default function LanguageSwitcher({ className = '' }: { className?: string }) {
  const { language, setLanguage, t } = useI18n();
  return (
    <div className={`inline-flex rounded-[10px] border border-ui-border bg-ui-surface p-0.5 ${className}`} role="group" aria-label={t('nav.language')}>
      {LANGUAGES.map((l) => (
        <button key={l} type="button" onClick={() => setLanguage(l)} aria-pressed={language === l} title={NAME[l]} lang={l}
          className={`min-w-[34px] rounded-[8px] px-2 py-1 text-xs font-semibold transition-colors duration-fast ${language === l ? 'bg-ui-primary text-white' : 'text-ui-muted hover:text-ui-text'}`}>
          {LABEL[l]}
        </button>
      ))}
    </div>
  );
}
