import { formatFuel } from '@pitwall/core';
import { useT } from '@pitwall/ui';
import { useMockTelemetry } from './useMockTelemetry';
import { TopBar } from './TopBar';
import { HudCard } from './cards/HudCard';
import { TyreCard } from './cards/TyreCard';
import { LapTimesCard } from './cards/LapTimesCard';
import { SessionHistoryCard } from './cards/SessionHistoryCard';

/**
 * Synthetic 60 Hz HUD preview driven in-browser by `useMockTelemetry`.
 */
export function DashboardPage() {
  const { t } = useT();
  const { frame, session } = useMockTelemetry();
  // The mock feed sets a real speed once frames start flowing; treat that as live.
  const live = frame.rpm > 0;

  return (
    <div className="min-h-full bg-zinc-950 text-zinc-100">
      <TopBar session={session} live={live} />

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {/* Primary HUD spans wide on large screens. */}
          <div className="xl:col-span-2">
            <HudCard frame={frame} />
          </div>

          <LapTimesCard lap={frame.lap} session={session} />

          <TyreCard frame={frame} />

          {/* Fuel summary alongside the tyre/history cards. */}
          <section className="flex flex-col justify-center gap-1 rounded-xl border border-white/10 bg-zinc-950/80 p-5 text-zinc-100 shadow-lg shadow-black/40">
            <span className="text-[0.65rem] font-semibold uppercase tracking-widest text-zinc-400">
              {t('web.hud.fuel')}
            </span>
            <span className="text-3xl font-bold tabular-nums text-zinc-50">
              {formatFuel(frame.fuelLiters)}
            </span>
            <span className="text-xs text-zinc-500">
              {t('web.hud.position', { pos: frame.position })}
            </span>
          </section>

          <SessionHistoryCard />
        </div>
      </main>
    </div>
  );
}

export default DashboardPage;
