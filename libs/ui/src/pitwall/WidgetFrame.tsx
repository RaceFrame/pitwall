/* ============================================================
   PITWALL — widget frame (the HUD chrome around every widget).
   Respects HudStyleContext so live overlays can run in sleek
   frameless esports mode with per-widget background opacity.
   ============================================================ */
import type { CSSProperties, ReactNode } from 'react';
import { useHudStyle } from './hudStyle';

export interface WidgetFrameProps {
  title: string;
  /** Optional accent-coloured leading word in the title. */
  accentWord?: string;
  /** Small right-aligned mono tag in the header. */
  tag?: ReactNode;
  children: ReactNode;
  style?: CSSProperties;
  bodyStyle?: CSSProperties;
  /** Force frameless layout regardless of context (for compact HUD bars). */
  alwaysFrameless?: boolean;
}

export function WidgetFrame({
  title,
  accentWord,
  tag,
  children,
  style,
  bodyStyle,
  alwaysFrameless = false,
}: WidgetFrameProps) {
  const hud = useHudStyle();
  const frameless = alwaysFrameless || hud.frameless;
  const alpha = Math.max(0, Math.min(1, hud.opacity));

  return (
    <div
      className={frameless ? 'w frameless' : 'w'}
      style={{
        background: `rgba(8, 10, 15, ${alpha.toFixed(2)})`,
        ...style,
      }}
    >
      {!frameless && (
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
      )}
      <div className={frameless ? 'w-body frameless' : 'w-body'} style={bodyStyle}>
        {children}
      </div>
    </div>
  );
}
