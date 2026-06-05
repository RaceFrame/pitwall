import type { SessionFrame } from '@simracing/telemetry';

const SESSION_LABEL: Record<SessionFrame['sessionType'], string> = {
  practice: 'Practice',
  qualifying: 'Qualifying',
  race: 'Race',
  unknown: 'Session',
};

export interface TopBarProps {
  session: SessionFrame;
  /** Whether a live feed is currently producing frames. */
  live: boolean;
}

/** Sticky application header with title, session context, and a live indicator. */
export function TopBar({ session, live }: TopBarProps) {
  return (
    <header className="sticky top-0 z-10 border-b border-white/10 bg-zinc-950/80 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <div className="flex items-baseline gap-3">
          <h1 className="text-base font-semibold tracking-tight text-zinc-50 sm:text-lg">
            SimRacing Telemetry
            <span className="text-zinc-500"> — Dashboard</span>
          </h1>
        </div>

        <div className="flex items-center gap-4 text-xs text-zinc-400">
          <div className="hidden flex-col items-end leading-tight sm:flex">
            <span className="font-medium text-zinc-200">{session.trackName}</span>
            <span className="text-zinc-500">
              {session.carName} · {SESSION_LABEL[session.sessionType]}
            </span>
          </div>
          <span
            className={[
              'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-semibold uppercase tracking-widest',
              live
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                : 'border-white/10 bg-white/5 text-zinc-400',
            ].join(' ')}
          >
            <span
              className={[
                'h-1.5 w-1.5 rounded-full',
                live ? 'animate-pulse bg-emerald-400' : 'bg-zinc-500',
              ].join(' ')}
            />
            {live ? 'Mock feed' : 'Offline'}
          </span>
        </div>
      </div>
    </header>
  );
}

export default TopBar;
