import { CSSProperties, ElementType, ReactNode } from 'react';
import { useReveal } from '@/lib/motion';

/** Fades content up once when it first enters the viewport. Content already on screen shows immediately. */
export default function Reveal({ as: Tag = 'div', delay = 0, className, children, ...rest }:
  { as?: ElementType; delay?: number; className?: string; children: ReactNode; id?: string; 'aria-labelledby'?: string }) {
  const ref = useReveal<HTMLElement>();
  return <Tag ref={ref} data-reveal="" className={className} style={{ '--reveal-delay': `${delay}ms` } as CSSProperties} {...rest}>{children}</Tag>;
}
