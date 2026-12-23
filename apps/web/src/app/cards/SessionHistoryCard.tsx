import { Link } from 'react-router-dom';
import { useT, Widget } from '@pitwall/ui';

/**
 * Shortcut card pointing from the live HUD demo to the client-side Lap Analysis view.
 */
export function SessionHistoryCard() {
  const { t } = useT();
  return (
    <Widget title={t('web.hud.sessionAnalysis')} className="h-full">
      <div className="flex h-full min-h-40 flex-col items-center justify-center gap-2 text-center">
        <div className="rounded-full border border-dashed border-white/15 p-3 text-zinc-500">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
            <path d="M3 3v5h5" />
            <path d="M12 7v5l4 2" />
          </svg>
        </div>
        <p className="text-sm font-medium text-zinc-300">
          {t('web.hud.localAnalyzerTitle')}
        </p>
        <p className="max-w-xs text-xs text-zinc-500">
          {t('web.hud.localAnalyzerPrefix')}{' '}
          <Link to="/analyze" className="text-cyan-400 underline">
            {t('web.nav.lapAnalysis')}
          </Link>{' '}
          {t('web.hud.localAnalyzerSuffix')}
        </p>
      </div>
    </Widget>
  );
}

export default SessionHistoryCard;
