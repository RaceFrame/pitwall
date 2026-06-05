/* ============================================================
   PITWALL — widget frame (the HUD chrome around every widget).
   ============================================================ */
import type { CSSProperties, ReactNode } from 'react';

export interface WidgetFrameProps {
  title: string;
  /** Optional accent-coloured leading word in the title. */
  accentWord?: string;
  /** Small right-aligned mono tag in the header. */
  tag?: ReactNode;
  children: ReactNode;
  style?: CSSProperties;
  bodyStyle?: CSSProperties;
}

export function WidgetFrame({ title, accentWord, tag, children, style, bodyStyle }: WidgetFrameProps) {
  return (
    <div className="w" style={style}>
      <div className="w-head">
        <span className="w-title">
          {accentWord ? (
            <>
              <b>{accentWord}</b>{' '}
            </>
          ) : null}
          {title}
        </span>
        {tag != null && <span className="tag">{tag}</span>}
      </div>
      <div className="w-body" style={bodyStyle}>
        {children}
      </div>
    </div>
  );
}
