import { ReactNode } from 'react';
import { AlertTriangle, Inbox, Lock, RotateCcw } from 'lucide-react';
import { useI18n } from '@/context/I18nContext';

/** Shared data states: loading (stable skeleton), empty, error (never shown as "no problems"), restricted. */
export function Skeleton({ className = '' }: { className?: string }) { return <div className={`ui-skeleton ${className}`} aria-hidden />; }

export function LoadingBlock({ rows = 3, label }: { rows?: number; label?: string }) {
  const { t } = useI18n();
  return (
    <div role="status" aria-label={label || t('common.loading')} className="space-y-3">
      {Array.from({ length: rows }, (_, i) => <Skeleton key={i} className={i === 0 ? 'h-24' : 'h-16'} />)}
      <span className="sr-only">{label || t('common.loading')}</span>
    </div>
  );
}

export function EmptyState({ title, text, action, icon: Icon = Inbox }: { title: string; text?: ReactNode; action?: ReactNode; icon?: typeof Inbox }) {
  return (
    <div className="ui-surface flex flex-col items-center px-6 py-12 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-[14px] bg-ui-soft text-ui-muted"><Icon className="h-6 w-6" aria-hidden /></span>
      <h2 className="mt-4 text-base font-semibold text-ui-text">{title}</h2>
      {text && <p className="mt-1 max-w-md text-sm text-ui-muted">{text}</p>}
      {action && <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry, detail }: { message: string; onRetry?: () => void; detail?: string }) {
  const { t } = useI18n();
  return (
    <div role="alert" className="flex flex-col gap-3 rounded-[14px] border border-[var(--c-danger-border)] bg-[var(--c-danger-bg)] p-5 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-ui-danger" aria-hidden />
        <div>
          <p className="font-semibold text-ui-text">{message}</p>
          <p className="mt-0.5 text-sm text-ui-muted">{t('ui.states.errorNote')}</p>
          {detail && <p className="mt-1 font-mono text-xs text-ui-faint">{detail}</p>}
        </div>
      </div>
      {onRetry && <button type="button" onClick={onRetry} className="ui-btn ui-btn-secondary shrink-0"><RotateCcw className="h-4 w-4" aria-hidden />{t('common.retry')}</button>}
    </div>
  );
}

export function RestrictedState({ title, text, action }: { title: string; text?: ReactNode; action?: ReactNode }) {
  return <EmptyState icon={Lock} title={title} text={text} action={action} />;
}
