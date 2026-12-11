import { Link } from 'react-router-dom';
import mark from '@/assets/logo/datatrust-mark.png';

/** Approved shield mark (cropped from the official logo) + live wordmark, so it reads well on both themes. */
export function LogoMark({ className = 'h-8 w-8' }: { className?: string }) {
  return <img src={mark} alt="" aria-hidden className={`${className} shrink-0 object-contain`} draggable={false} width={32} height={33} />;
}

export default function Logo({ to = '/', compact = false }: { to?: string; compact?: boolean }) {
  return (
    <Link to={to} className="group inline-flex items-center gap-2.5 rounded-lg py-1 pr-1" aria-label="DataTrust Audit — início">
      <LogoMark className="h-8 w-8 transition-transform duration-base ease-out group-hover:scale-[1.04]" />
      {!compact && (
        <span className="text-[15px] font-bold tracking-[-0.01em] text-ui-text">
          DataTrust <span className="font-semibold text-ui-primary-text">Audit</span>
        </span>
      )}
    </Link>
  );
}
