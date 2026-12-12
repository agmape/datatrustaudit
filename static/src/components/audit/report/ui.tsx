import { ReactNode, useState } from 'react';
import { Check, ClipboardCopy } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from '@/hooks/use-toast';
import { useI18n } from '@/context/I18nContext';
import type { VerdictState } from './advisor';

export const Pill = ({ tone, children }: { tone: 'attn' | 'check' | 'ok' | 'na' | 'neutral'; children: ReactNode }) => (
  <span className={`rpt-pill rpt-${tone}`}>{children}</span>
);

const TONE: Record<VerdictState, 'attn' | 'check' | 'ok' | 'na'> = { attention: 'attn', check: 'check', ok: 'ok', unknown: 'na' };
export const VerdictPill = ({ state }: { state: VerdictState }) => {
  const { t } = useI18n();
  return <Pill tone={TONE[state]}>{t(`r2.verdict.${state}`)}</Pill>;
};

async function writeClipboard(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* insecure context or denied */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch { return false; }
}

/** Copies a ready-to-send text. If the browser refuses, shows the text selected so it can be copied by hand. */
export function CopyButton({ text, label, primary = false, className = '' }: { text: string; label: string; primary?: boolean; className?: string }) {
  const { t } = useI18n();
  const [done, setDone] = useState(false);
  const [manual, setManual] = useState(false);
  const run = async () => {
    if (await writeClipboard(text)) {
      setDone(true); toast({ title: t('r2.copied'), description: t('r2.copiedHint') });
      window.setTimeout(() => setDone(false), 2500);
    } else setManual(true);
  };
  return (
    <>
      <button type="button" onClick={run} className={`rpt-btn w-full sm:w-auto ${primary ? 'rpt-btn-primary' : 'rpt-btn-quiet'} ${className}`}>
        {done ? <Check className="h-4 w-4" aria-hidden /> : <ClipboardCopy className="h-4 w-4" aria-hidden />}
        <span>{done ? t('r2.copiedShort') : label}</span>
      </button>
      <Dialog open={manual} onOpenChange={setManual}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>{label}</DialogTitle><DialogDescription>{t('r2.copyManual')}</DialogDescription></DialogHeader>
          <textarea readOnly value={text} className="rpt-input h-64 w-full font-mono text-xs" onFocus={(e) => e.currentTarget.select()} autoFocus />
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Secondary details, closed by default. */
export function More({ summary, children, className = '' }: { summary: ReactNode; children: ReactNode; className?: string }) {
  return (
    <details className={`group ${className}`}>
      <summary className="rpt-link inline-flex items-center gap-1 text-sm">
        <span aria-hidden className="inline-block transition-transform group-open:rotate-90 motion-reduce:transition-none">›</span>{summary}
      </summary>
      <div className="mt-2">{children}</div>
    </details>
  );
}
