import { Widget } from '@simracing/ui';

/**
 * Placeholder for persisted session history (stints, lap logs, comparisons).
 *
 * Intentionally empty until a backend exists to store and serve past sessions.
 */
export function SessionHistoryCard() {
  return (
    <Widget title="Session History" className="h-full">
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
        <p className="text-sm font-medium text-zinc-300">No saved sessions yet</p>
        <p className="max-w-xs text-xs text-zinc-500">
          Past stints, lap logs and comparisons will appear here. Connect backend
          later to persist and replay your telemetry.
        </p>
      </div>
    </Widget>
  );
}

export default SessionHistoryCard;
