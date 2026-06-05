import type { ReactNode } from 'react';

export interface WidgetProps {
  /** Optional header label shown at the top of the card. */
  title?: string;
  /** Widget body content. */
  children: ReactNode;
  /** Extra utility classes merged onto the card shell. */
  className?: string;
}

/**
 * The frame every overlay widget sits in: a rounded, semi-transparent dark
 * card with a subtle border. Presentational only — dragging/positioning is
 * owned by the consuming overlay layer.
 */
export function Widget({ title, children, className }: WidgetProps) {
  return (
    <section
      className={[
        'rounded-xl border border-white/10 bg-zinc-950/80 text-zinc-100',
        'shadow-lg shadow-black/40 backdrop-blur-sm',
        'select-none',
        className ?? '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {title ? (
        <header className="border-b border-white/10 px-3 py-1.5">
          <h2 className="text-[0.65rem] font-semibold uppercase tracking-widest text-zinc-400">
            {title}
          </h2>
        </header>
      ) : null}
      <div className="p-3">{children}</div>
    </section>
  );
}

export default Widget;
