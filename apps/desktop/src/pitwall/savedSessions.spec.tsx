import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render, cleanup } from '@testing-library/react';
import {
  buildStintReport,
  lapStints,
  parseRecordedSessionJson,
  SessionAnalysisView,
  summarizeSession,
  usableLap,
} from '@pitwall/analysis';
import { deriveBaselineFromSession } from './fuelStrategy';
import { comboHistory } from './driverMetrics';

// Explicit opt-in. Read JSON only and print aggregate counts, never names, telemetry or paths.
const dir = process.env.PITWALL_REVIEW_DIR;
it.skipIf(!dir)(
  'reviews local recordings without the simulator or a server',
  () => {
    if (!dir) return;
    const records = readdirSync(dir)
      .filter((f) => f.endsWith('.json'))
      .map((f) =>
        parseRecordedSessionJson(
          JSON.parse(readFileSync(join(dir, f), 'utf8')),
        ),
      );
    const rows = records.map(summarizeSession);
    const stats = {
      sessions: rows.length,
      laps: 0,
      usable: 0,
      stints: 0,
      pairs: 0,
      baselines: 0,
    };
    for (const record of records) {
      const { pb } = comboHistory(record, rows);
      if (pb)
        expect(
          pb.source === record.source && pb.sessionType === record.sessionType,
        ).toBe(true);
      stats.laps += record.laps.length;
      stats.stints += lapStints(record.laps).at(-1) ?? 0;
      const valid = record.laps
        .filter(usableLap)
        .sort((a, b) => a.lapTimeMs - b.lapTimeMs);
      stats.usable += valid.length;
      if (deriveBaselineFromSession(record)) stats.baselines++;
      if (valid.length >= 2) {
        const report = buildStintReport(record, valid[0], valid[1]);
        expect(report.corners.every((c) => Number.isFinite(c.deltaS))).toBe(
          true,
        );
        stats.pairs++;
      }
      const view = render(
        <SessionAnalysisView session={record} defaultView="charts" />,
      );
      expect(/NaN|Infinity/.test(view.container.textContent ?? '')).toBe(false);
      cleanup();
    }
    expect(stats.sessions).toBeGreaterThan(0);
    console.info('Local review', JSON.stringify(stats));
  },
  30000,
);
