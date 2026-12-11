import { Link } from 'react-router-dom';
import AppHeader from '@/components/AppHeader';
import { useI18n } from '@/context/I18nContext';

const NotFound = () => {
  const { t } = useI18n();
  return (
    <div className="ui-page font-sans">
      <AppHeader />
      <main className="flex flex-col items-center justify-center px-4 py-24 text-center">
        <p className="ui-num text-6xl font-bold tracking-tight text-ui-text">404</p>
        <h1 className="mt-3 text-lg font-semibold">{t('ui.notFound.title')}</h1>
        <p className="mt-1 text-ui-muted">{t('ui.notFound.text')}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Link to="/" className="ui-btn ui-btn-primary">{t('ui.notFound.home')}</Link>
          <Link to="/app" className="ui-btn ui-btn-secondary">{t('ui.nav.openPanel')}</Link>
        </div>
      </main>
    </div>
  );
};

export default NotFound;
