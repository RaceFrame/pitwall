/**
 * Pure, deterministic Post-Session Stint Debrief & Corner Breakdown engine.
 *
 * Computes personal stint metrics (theoretical best lap, consistency, braking
 * repeatability, track-limit cleanliness, pace trend, and corner-by-corner
 * deltas against the driver's own reference/best lap) strictly offline from
 * local recorded telemetry.
 */
import { t as translate, type Locale } from '@pitwall/core';
import {
  hasVirtualEnergyData,
  interpolateSample,
  isCompleteLap,
  sanitizeLapSamples,
  type LapSample,
  type RecordedLap,
  type RecordedSession,
} from './analysisUtils';
import { detectCornerSegments, type CornerSegment } from './ghostReplayUtils';

import { paceLaps, strongestLoss, usableLap } from './comparison';
import { landmark } from './landmarks';

export type CornerFocus = 'braking' | 'apex' | 'exit' | 'clean';

export interface CornerBreakdown {
  index: number;
  place?: { turn: number; name: string };
  startD: number;
  apexD: number;
  endD: number;
  jumpD: number;
  jumpTimeS: number;
  refEntrySpeedKmh: number;
  refMinSpeedKmh: number;
  refExitSpeedKmh: number;
  cmpMinSpeedKmh: number | null;
  cmpExitSpeedKmh: number | null;
  /** Time lost (+) or gained (-) by compare lap vs reference lap across this corner, in seconds. */
  deltaS: number;
  /** Positive = compare lap braked earlier than reference (metres); negative = braked later. */
  brakeDiffM: number | null;
  refBrakePct: number | null;
  cmpBrakePct: number | null;
  refThrottlePct: number | null;
  cmpThrottlePct: number | null;
  refBrakeD: number | null;
  cmpBrakeD: number | null;
  /** Compare apex speed minus reference apex speed (km/h; negative = slower). */
  apexSpeedDeltaKmh: number;
  /** Compare exit speed minus reference exit speed (km/h; negative = slower). */
  exitSpeedDeltaKmh: number;
  /** Positive = compare lap reached full throttle (>= 92%) later than reference (metres). */
  throttleDelayM: number | null;
  focus: CornerFocus;
  summary: string;
}

export interface StintScoreAxis {
  id: 'cleanliness' | 'consistency' | 'braking' | 'execution';
  label: string;
  /** Score `0..100` derived deterministically from recorded lap telemetry. */
  score: number;
  /** Concrete telemetry readout backing the score (never opaque). */
  detail: string;
  tone: 'good' | 'accent' | 'warn' | 'bad';
}

export interface StintLapPoint {
  lapIndex: number;
  lapNumber: number;
  lapTimeMs: number;
  valid: boolean;
  complete: boolean;
  isBest: boolean;
  deltaToBestS: number | null;
  fuelUsedL: number;
}

export type StintGrade = 'S' | 'A' | 'B' | 'C';

export interface StintReport {
  trackLengthM: number;
  totalLaps: number;
  completeLapCount: number;
  paceLapCount: number;
  validCompleteCount: number;
  invalidCompleteCount: number;
  bestValidLapMs: number | null;
  avgValidLapMs: number | null;
  stdDevMs: number | null;
  theoreticalBestMs: number | null;
  potentialGainS: number;
  /** Second-half valid avg minus first-half valid avg in seconds (negative = improving). */
  paceTrendS: number | null;
  avgFuelPerLapL: number | null;
  avgVePerLapPct: number | null;
  /** Average braking-point spread (std dev in metres) across valid laps on braking corners. */
  brakeSpreadM: number | null;
  overallScore: number;
  grade: StintGrade;
  axes: StintScoreAxis[];
  corners: CornerBreakdown[];
  topLosses: CornerBreakdown[];
  priorityCorner?: CornerBreakdown;
  topGains: CornerBreakdown[];
  lapPoints: StintLapPoint[];
  takeaways: string[];
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function scoreTone(score: number): StintScoreAxis['tone'] {
  if (score >= 85) return 'good';
  if (score >= 70) return 'accent';
  if (score >= 52) return 'warn';
  return 'bad';
}

function gradeFromScore(score: number): StintGrade {
  if (score >= 88) return 'S';
  if (score >= 76) return 'A';
  if (score >= 62) return 'B';
  return 'C';
}

function stdDev(values: readonly number[]): number | null {
  if (values.length < 2) return null;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((acc, v) => acc + (v - mean) * (v - mean), 0) / values.length;
  return Math.sqrt(variance);
}

/**
 * Estimate circuit length in metres from world `(x, z)` coordinates when available,
 * falling back to integrated `speed * dt`.
 */
export function estimateTrackLengthMetres(samples: readonly LapSample[]): number {
  if (samples.length < 2) return 5_000;

  let worldDist = 0;
  let worldPairs = 0;
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1];
    const b = samples[i];
    if (
      a.x != null &&
      a.z != null &&
      b.x != null &&
      b.z != null &&
      Number.isFinite(a.x) &&
      Number.isFinite(a.z) &&
      Number.isFinite(b.x) &&
      Number.isFinite(b.z)
    ) {
      const seg = Math.hypot(b.x - a.x, b.z - a.z);
      if (seg > 0 && seg < 300) {
        worldDist += seg;
        worldPairs++;
      }
    }
  }
  const dSpan = Math.max(0.25, samples[samples.length - 1].d - samples[0].d);
  if (worldPairs >= 20 && worldDist > 800) {
    return clamp(Math.round(worldDist / dSpan), 1_200, 25_000);
  }

  let integratedM = 0;
  for (let i = 1; i < samples.length; i++) {
    const dt = Math.max(0, samples[i].t - samples[i - 1].t);
    const avgSpdMs = ((samples[i].spd + samples[i - 1].spd) * 0.5) / 3.6;
    if (dt < 5) integratedM += avgSpdMs * dt;
  }
  return clamp(Math.round(integratedM / dSpan), 1_200, 25_000);
}

interface CornerSampleStats {
  peakBrakePct:number;
  exitThrottlePct:number;
  entrySpeedKmh: number;
  minSpeedKmh: number;
  exitSpeedKmh: number;
  brakeStartD: number | null;
  fullThrottleD: number | null;
  elapsedS: number | null;
}

function measureCornerWindow(
  samples: readonly LapSample[],
  corner: CornerSegment,
): CornerSampleStats | null {
  if (samples.length < 4) return null;
  const searchStart = Math.max(0, corner.startD - 0.012);
  const searchEnd = Math.min(1, corner.endD + 0.012);

  const sStart = interpolateSample(samples, corner.startD);
  const sEnd = interpolateSample(samples, corner.endD);
  if (!sStart || !sEnd) return null;

  let peakBrake=0;
  let minSpd = Infinity;
  let apexD = corner.apexD;
  let brakeStartD: number | null = null;

  for (const s of samples) {
    if (s.d < searchStart) continue;
    if (s.d > searchEnd) break;
    if(s.d>=corner.startD && s.d<=corner.endD) peakBrake=Math.max(peakBrake,s.brk);
    if (brakeStartD === null && s.d <= corner.apexD + 0.004 && s.brk >= 0.16) {
      brakeStartD = s.d;
    }
    if (s.d >= corner.startD - 0.004 && s.d <= corner.endD + 0.004 && s.spd < minSpd) {
      minSpd = s.spd;
      apexD = s.d;
    }
  }

  let fullThrottleD: number | null = null;
  for (const s of samples) {
    if (s.d < apexD) continue;
    if (s.d > searchEnd) break;
    if (s.thr >= 0.92 && s.brk < 0.05) {
      fullThrottleD = s.d;
      break;
    }
  }

  return {
    peakBrakePct: Math.round(peakBrake*100),
    exitThrottlePct: Math.round(sEnd.thr*100),
    entrySpeedKmh: sStart.spd,
    minSpeedKmh: Number.isFinite(minSpd) ? minSpd : sStart.spd,
    exitSpeedKmh: sEnd.spd,
    brakeStartD,
    fullThrottleD,
    elapsedS: sEnd.t >= sStart.t ? sEnd.t - sStart.t : null,
  };
}

function buildCornerSummary(
  deltaS: number,
  brakeDiffM: number | null,
  apexDeltaKmh: number,
  exitDeltaKmh: number,
  throttleDelayM: number | null,
  locale?: Locale,
): { focus: CornerFocus; summary: string } {
  const parts: string[] = [];

  if (brakeDiffM !== null && Math.abs(brakeDiffM) >= 3) {
    parts.push(
      brakeDiffM > 0
        ? translate('stintEngine.brakedEarlier', { m: Math.round(brakeDiffM) }, locale)
        : translate('stintEngine.brakedLater', { m: Math.round(Math.abs(brakeDiffM)) }, locale),
    );
  }
  if (Math.abs(apexDeltaKmh) >= 2) {
    parts.push(
      translate(
        'stintEngine.apexSpeed',
        { delta: `${apexDeltaKmh > 0 ? '+' : ''}${Math.round(apexDeltaKmh)}` },
        locale,
      ),
    );
  }
  if (throttleDelayM !== null && Math.abs(throttleDelayM) >= 3) {
    parts.push(
      throttleDelayM > 0
        ? translate('stintEngine.fullGasLater', { m: Math.round(throttleDelayM) }, locale)
        : translate('stintEngine.fullGasEarlier', { m: Math.round(Math.abs(throttleDelayM)) }, locale),
    );
  } else if (Math.abs(exitDeltaKmh) >= 2) {
    parts.push(
      translate(
        'stintEngine.exitSpeed',
        { delta: `${exitDeltaKmh > 0 ? '+' : ''}${Math.round(exitDeltaKmh)}` },
        locale,
      ),
    );
  }

  if (Math.abs(deltaS) < 0.025) {
    return {
      focus: 'clean',
      summary: parts.length
        ? parts.join(' · ')
        : translate('stintEngine.matchedCleanly', undefined, locale),
    };
  }

  let focus: CornerFocus = 'clean';
  if (deltaS > 0) {
    if (brakeDiffM !== null && Math.abs(brakeDiffM) >= 5 && apexDeltaKmh > -5 && (throttleDelayM ?? 0) < 7) {
      focus = 'braking';
    } else if ((throttleDelayM !== null && throttleDelayM >= 5) || exitDeltaKmh <= -4) {
      focus = 'exit';
    } else if (apexDeltaKmh <= -3) {
      focus = 'apex';
    } else if (brakeDiffM !== null && Math.abs(brakeDiffM) >= 3) {
      focus = 'braking';
    }
  }

  if (parts.length === 0) {
    return {
      focus,
      summary:
        deltaS > 0
          ? translate('stintEngine.slowerLine', undefined, locale)
          : translate('stintEngine.strongerMomentum', undefined, locale),
    };
  }

  return { focus, summary: parts.join(' · ') };
}

/**
 * Build a complete Post-Session Stint Debrief comparing `cmpLap` against `refLap`
 * while aggregating stint-wide consistency, braking repeatability, and theoretical best.
 */
export function buildStintReport(
  session: RecordedSession,
  refLap: RecordedLap | undefined,
  cmpLap: RecordedLap | undefined,
  locale?: Locale,
): StintReport {
  const refSamples = refLap ? sanitizeLapSamples(refLap.samples) : [];
  const comparing = Boolean(refLap && cmpLap && refLap !== cmpLap);
  const cmpSamples = comparing && cmpLap ? sanitizeLapSamples(cmpLap.samples) : [];
  const trackLengthM = estimateTrackLengthMetres(refSamples);

  const sanitizedByLap = session.laps.map((lap) => ({
    lap,
    usable: usableLap(lap),
    complete: isCompleteLap(lap),
    samples: sanitizeLapSamples(lap.samples),
  }));

  const completeLaps = sanitizedByLap.filter((x) => x.complete);
  const validComplete = completeLaps.filter((x) => x.usable);
  const invalidCompleteCount = completeLaps.length - validComplete.length;

  const bestValidLapMs = validComplete.length
    ? validComplete.reduce((best, x) => Math.min(best, x.lap.lapTimeMs), Infinity)
    : null;

  // Exclude extreme traffic/pit/spin outliers (>108% of best lap) when calculating race-pace stdDev.
  const pace = new Set(paceLaps(session.laps));
  const pacePool = validComplete.filter(x => pace.has(x.lap));
  const paceTimes = pacePool.map((x) => x.lap.lapTimeMs);

  const avgValidLapMs = paceTimes.length
    ? paceTimes.reduce((a, b) => a + b, 0) / paceTimes.length
    : null;
  const stdDevMs = stdDev(paceTimes);

  // Pace trend: second half vs first half of clean pace laps (needs at least 4 clean laps)
  let paceTrendS: number | null = null;
  if (paceTimes.length >= 4) {
    const mid = Math.floor(paceTimes.length / 2);
    const firstAvg = paceTimes.slice(0, mid).reduce((a, b) => a + b, 0) / mid;
    const secondSlice = paceTimes.slice(mid);
    const secondAvg = secondSlice.reduce((a, b) => a + b, 0) / secondSlice.length;
    paceTrendS = Number(((secondAvg - firstAvg) / 1000).toFixed(3));
  }

  // Fuel & Virtual Energy burn per complete lap
  const fuelValues = pacePool.map((x) => x.lap.fuelUsedL).filter((v) => v > 0.05 && v < 40);
  const avgFuelPerLapL = fuelValues.length
    ? Number((fuelValues.reduce((a, b) => a + b, 0) / fuelValues.length).toFixed(2))
    : null;

  const veDrops: number[] = [];
  for (const item of pacePool) {
    if (!hasVirtualEnergyData(item.samples)) continue;
    const firstVe = item.samples.find((s) => s.ve != null && s.ve > 0.1)?.ve;
    const lastVe = [...item.samples].reverse().find((s) => s.ve != null && s.ve > 0.1)?.ve;
    if (firstVe != null && lastVe != null && firstVe > lastVe && firstVe - lastVe < 50) {
      veDrops.push(firstVe - lastVe);
    }
  }
  const avgVePerLapPct = veDrops.length
    ? Number((veDrops.reduce((a, b) => a + b, 0) / veDrops.length).toFixed(2))
    : null;

  // Corner-by-corner breakdown using the exact same T1..Tn segments as 2D Ghost Replay
  const segments = detectCornerSegments(refSamples, comparing ? cmpSamples : undefined);

  const corners: CornerBreakdown[] = segments.map((seg) => {
    const refStats = measureCornerWindow(refSamples, seg);
    const cmpStats = comparing ? measureCornerWindow(cmpSamples, seg) : null;
    const deltaS = seg.deltaS ?? 0;

    const brakeDiffM =
      refStats?.brakeStartD != null && cmpStats?.brakeStartD != null
        ? Number(((refStats.brakeStartD - cmpStats.brakeStartD) * trackLengthM).toFixed(1))
        : null;
    const apexSpeedDeltaKmh =
      refStats && cmpStats ? Number((cmpStats.minSpeedKmh - refStats.minSpeedKmh).toFixed(1)) : 0;
    const exitSpeedDeltaKmh =
      refStats && cmpStats ? Number((cmpStats.exitSpeedKmh - refStats.exitSpeedKmh).toFixed(1)) : 0;
    const throttleDelayM =
      refStats?.fullThrottleD != null && cmpStats?.fullThrottleD != null
        ? Number(((cmpStats.fullThrottleD - refStats.fullThrottleD) * trackLengthM).toFixed(1))
        : null;

    const { focus, summary } = comparing
      ? buildCornerSummary(deltaS, brakeDiffM, apexSpeedDeltaKmh, exitSpeedDeltaKmh, throttleDelayM, locale)
      : {
          focus: 'clean' as CornerFocus,
          summary: translate('stintEngine.apexOnly', { kmh: Math.round(seg.refMinSpeedKmh) }, locale),
        };

    return {
      index: seg.index,
      place: session.source==='lmu' ? landmark(session.trackName,trackLengthM,seg.apexD) ?? undefined : undefined,
      startD: seg.startD,
      apexD: seg.apexD,
      endD: seg.endD,
      jumpD: seg.jumpD,
      jumpTimeS: seg.jumpTimeS,
      refEntrySpeedKmh: Math.round(refStats?.entrySpeedKmh ?? seg.refMinSpeedKmh),
      refMinSpeedKmh: Math.round(refStats?.minSpeedKmh ?? seg.refMinSpeedKmh),
      refExitSpeedKmh: Math.round(refStats?.exitSpeedKmh ?? seg.refMinSpeedKmh),
      cmpMinSpeedKmh: cmpStats ? Math.round(cmpStats.minSpeedKmh) : null,
      cmpExitSpeedKmh: cmpStats ? Math.round(cmpStats.exitSpeedKmh) : null,
      deltaS: Number(deltaS.toFixed(3)),
      brakeDiffM,
      refBrakePct: refStats?.peakBrakePct ?? null,
      cmpBrakePct: cmpStats?.peakBrakePct ?? null,
      refThrottlePct: refStats?.exitThrottlePct ?? null,
      cmpThrottlePct: cmpStats?.exitThrottlePct ?? null,
      refBrakeD: refStats?.brakeStartD ?? null,
      cmpBrakeD: cmpStats?.brakeStartD ?? null,
      apexSpeedDeltaKmh,
      exitSpeedDeltaKmh,
      throttleDelayM,
      focus,
      summary,
    };
  });

  // Theoretical best lap & braking-point repeatability across all valid complete laps
  let theoreticalBestMs: number | null = null;
  let potentialGainS = 0;
  let brakeSpreadM: number | null = null;

  if (refLap && segments.length > 0 && pacePool.length >= 2) {
    // Stint potential must stay anchored to this session even with a historical ghost.
    const baseline = validComplete.find(x => x.lap.lapTimeMs === bestValidLapMs)!.samples;
    let sumCornerGainS = 0;
    const cornerSpreads: number[] = [];

    for (const seg of detectCornerSegments(baseline)) {
      const refStats = measureCornerWindow(baseline, seg);
      let bestGainInCornerS = 0;
      const brakePointsM: number[] = [];

      for (const item of pacePool) {
        const st = measureCornerWindow(item.samples, seg);
        if (!st) continue;
        if (st.brakeStartD != null) {
          brakePointsM.push(st.brakeStartD * trackLengthM);
        }
        if (refStats?.elapsedS != null && st.elapsedS != null) {
          const gain = refStats.elapsedS - st.elapsedS;
          // Ignore physically implausible glitches (> 1.5s gained in a single corner)
          if (gain > bestGainInCornerS && gain < 1.5) {
            bestGainInCornerS = gain;
          }
        }
      }

      sumCornerGainS += bestGainInCornerS;
      const spread = stdDev(brakePointsM);
      if (spread != null && spread < 60) {
        cornerSpreads.push(spread);
      }
    }

    if (bestValidLapMs != null) {
      potentialGainS = Number(sumCornerGainS.toFixed(3));
      theoreticalBestMs = Math.max(5_000, Math.round(bestValidLapMs - sumCornerGainS * 1000));
    }
    if (cornerSpreads.length > 0) {
      brakeSpreadM = Number(
        (cornerSpreads.reduce((a, b) => a + b, 0) / cornerSpreads.length).toFixed(1),
      );
    }
  }

  // Top 3 corners where compare lap loses time vs ref lap, and corners where it beats ref
  const topLosses = comparing
    ? [...corners]
        .filter((c) => c.deltaS > 0.015)
        .sort((a, b) => b.deltaS - a.deltaS)
        .slice(0, 3)
    : [];

  const topGains = comparing
    ? [...corners]
        .filter((c) => c.deltaS < -0.015)
        .sort((a, b) => a.deltaS - b.deltaS)
        .slice(0, 2)
    : [];

  // 4-Axis Stint Scorecard (every score backed by a concrete telemetry stat)
  const cleanRatio = completeLaps.length > 0 ? validComplete.length / completeLaps.length : 1;
  const cleanlinessScore = Math.round(clamp(cleanRatio * 100, 0, 100));

  const refLapSec = Math.max(30, (bestValidLapMs ?? 95_000) / 1000);
  const consistencyScore =
    stdDevMs != null
      ? Math.round(clamp(100 - (stdDevMs / 1000 / refLapSec) * 2800, 20, 100))
      : validComplete.length === 1
        ? 80
        : 50;

  const brakingScore =
    brakeSpreadM != null ? Math.round(clamp(100 - brakeSpreadM * 3.8, 25, 100)) : 75;

  const avgGapToBestS =
    avgValidLapMs != null && bestValidLapMs != null
      ? Math.max(0, (avgValidLapMs - bestValidLapMs) / 1000)
      : comparing && refLap && cmpLap
        ? Math.max(0, (cmpLap.lapTimeMs - refLap.lapTimeMs) / 1000)
        : 0;
  const executionScore = Math.round(clamp(100 - (avgGapToBestS / refLapSec) * 2400, 25, 100));

  const axes: StintScoreAxis[] = [
    {
      id: 'cleanliness',
      label: translate('stintEngine.axis.cleanliness', undefined, locale),
      score: cleanlinessScore,
      detail:
        completeLaps.length > 0
          ? translate(
              'stintEngine.axis.cleanlinessDetail',
              { valid: validComplete.length, complete: completeLaps.length },
              locale,
            )
          : translate('stintEngine.axis.cleanlinessEmpty', undefined, locale),
      tone: scoreTone(cleanlinessScore),
    },
    {
      id: 'consistency',
      label: translate('stintEngine.axis.consistency', undefined, locale),
      score: consistencyScore,
      detail:
        stdDevMs != null
          ? translate(
              'stintEngine.axis.consistencyDetail',
              { sec: (stdDevMs / 1000).toFixed(2), laps: paceTimes.length },
              locale,
            )
          : translate('stintEngine.axis.consistencyEmpty', undefined, locale),
      tone: scoreTone(consistencyScore),
    },
    {
      id: 'braking',
      label: translate('stintEngine.axis.braking', undefined, locale),
      score: brakingScore,
      detail:
        brakeSpreadM != null
          ? translate(
              'stintEngine.axis.brakingDetail',
              { m: brakeSpreadM.toFixed(1) },
              locale,
            )
          : translate('stintEngine.axis.brakingEmpty', undefined, locale),
      tone: scoreTone(brakingScore),
    },
    {
      id: 'execution',
      label: translate('stintEngine.axis.execution', undefined, locale),
      score: executionScore,
      detail:
        avgValidLapMs != null && bestValidLapMs != null
          ? translate(
              'stintEngine.axis.executionDetail',
              { sec: avgGapToBestS.toFixed(2) },
              locale,
            )
          : translate('stintEngine.axis.executionEmpty', undefined, locale),
      tone: scoreTone(executionScore),
    },
  ];

  const overallScore = Math.round(
    cleanlinessScore * 0.25 +
      consistencyScore * 0.3 +
      brakingScore * 0.2 +
      executionScore * 0.25,
  );
  const grade = gradeFromScore(overallScore);

  // Lap points for the pace sparkline / bar strip
  const lapPoints: StintLapPoint[] = sanitizedByLap
    .map((item, lapIndex) => ({
      lapIndex,
      lapNumber: item.lap.lapNumber,
      lapTimeMs: item.lap.lapTimeMs,
      valid: item.usable,
      complete: item.complete,
      isBest:
        bestValidLapMs != null &&
        item.complete &&
        item.lap.lapTimeMs === bestValidLapMs &&
        item.usable,
      deltaToBestS:
        bestValidLapMs != null && item.usable ? Number(((item.lap.lapTimeMs - bestValidLapMs) / 1000).toFixed(3)) : null,
      fuelUsedL: item.lap.fuelUsedL,
    }))
    .filter((p) => p.complete);

  // Actionable next-stint takeaways
  const takeaways: string[] = [];
  const worst = refLap && cmpLap && comparing && usableLap(refLap) && usableLap(cmpLap) ? strongestLoss(corners, refLap, cmpLap) : undefined;
  if (worst) {
    const focusLabel =
      worst.focus === 'braking'
        ? translate('stintEngine.focusPhrase.braking', undefined, locale)
        : worst.focus === 'apex'
          ? translate('stintEngine.focusPhrase.apex', undefined, locale)
          : translate('stintEngine.focusPhrase.exit', undefined, locale);
    takeaways.push(
      translate(
        'stintEngine.takeaway.priorityCorner',
        {
          corner: worst.place ? worst.place.turn+' · '+worst.place.name : worst.index,
          delta: worst.deltaS.toFixed(3),
          focus: focusLabel,
          summary: worst.summary.toLowerCase(),
        },
        locale,
      ),
    );
  }
  if (potentialGainS >= 0.08 && theoreticalBestMs != null) {
    takeaways.push(
      translate('stintEngine.takeaway.potential', { gain: potentialGainS.toFixed(3) }, locale),
    );
  }
  if (brakeSpreadM != null && brakeSpreadM >= 6.5) {
    takeaways.push(
      translate('stintEngine.takeaway.brakeSpread', { m: brakeSpreadM.toFixed(1) }, locale),
    );
  } else if (invalidCompleteCount > 0 && cleanRatio < 0.75) {
    takeaways.push(
      translate(
        'stintEngine.takeaway.invalidLaps',
        { invalid: invalidCompleteCount, complete: completeLaps.length },
        locale,
      ),
    );
  } else if (paceTrendS != null && paceTrendS <= -0.15) {
    takeaways.push(
      translate(
        'stintEngine.takeaway.improving',
        { sec: Math.abs(paceTrendS).toFixed(2) },
        locale,
      ),
    );
  } else if (paceTrendS != null && paceTrendS >= 0.25) {
    takeaways.push(
      translate('stintEngine.takeaway.dropoff', { sec: paceTrendS.toFixed(2) }, locale),
    );
  }

  return {
    trackLengthM,
    totalLaps: session.laps.length,
    completeLapCount: completeLaps.length,
    paceLapCount: pacePool.length,
    validCompleteCount: validComplete.length,
    invalidCompleteCount,
    bestValidLapMs,
    avgValidLapMs,
    stdDevMs,
    theoreticalBestMs,
    potentialGainS,
    paceTrendS,
    avgFuelPerLapL,
    avgVePerLapPct,
    brakeSpreadM,
    overallScore,
    grade,
    axes,
    corners,
    topLosses,
    priorityCorner: worst,
    topGains,
    lapPoints,
    takeaways,
  };
}
