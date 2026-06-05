/**
 * Pure synthetic telemetry generator.
 *
 * Produces plausible, smoothly varying data from a single elapsed-time seed so
 * the web app and macOS UI development can run without a live sim. Given the
 * same `t` it always returns the same frame (deterministic / side-effect free
 * apart from the wall-clock `timestamp`).
 */

import type { TelemetryFrame } from './types';

const TAU = Math.PI * 2;

/** Clamp a value into the inclusive `[min, max]` range. */
function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Normalised `0..1` sine wave with the given period (seconds) and phase. */
function wave(t: number, periodSec: number, phase = 0): number {
  return (Math.sin((t / periodSec) * TAU + phase) + 1) / 2;
}

const REDLINE_RPM = 8500;
const IDLE_RPM = 1100;
const TOP_SPEED_MS = 78; // ~280 km/h
const GEAR_COUNT = 6;
/** A synthetic lap takes this long; drives the gear/throttle "corner" rhythm. */
const LAP_DURATION_SEC = 90;

/**
 * Generate a single mock {@link TelemetryFrame} for elapsed time `t` (seconds).
 *
 * The model fakes a car repeatedly accelerating down a straight, braking, and
 * cornering: speed follows a smoothed wave, rpm tracks speed within the current
 * gear, throttle and brake oscillate out of phase, and lap timing advances with
 * a small randomised-but-deterministic delta.
 */
export function generateMockFrame(t: number): TelemetryFrame {
  // Base "drive" signal: mostly on-throttle with periodic braking zones.
  const drive = wave(t, 9); // 0..1, the broad accel/brake cycle
  const brakeZone = Math.pow(clamp(1 - drive * 1.6, 0, 1), 1.5);

  const throttle = clamp(drive * 1.15 - brakeZone, 0, 1);
  const brake = clamp(brakeZone, 0, 1);
  const clutch = brake > 0.85 ? clamp((brake - 0.85) / 0.15, 0, 1) : 0;

  const speedMs = clamp(drive, 0, 1) * TOP_SPEED_MS;
  const speedFraction = speedMs / TOP_SPEED_MS;

  // Gear scales with speed; rpm sweeps within the band of the current gear.
  const gear = clamp(Math.ceil(speedFraction * GEAR_COUNT) || 1, 1, GEAR_COUNT);
  const gearSpan = 1 / GEAR_COUNT;
  const withinGear = (speedFraction - (gear - 1) * gearSpan) / gearSpan;
  const rpm = Math.round(
    IDLE_RPM + clamp(withinGear, 0, 1) * (REDLINE_RPM - IDLE_RPM),
  );

  // Steering: a slow oscillation, exaggerated through braking/cornering zones.
  const steeringAngle = Math.sin((t / 6) * TAU) * 0.6 * (0.4 + brakeZone);

  // Fuel slowly burns down over a ~30 min stint, looping for an endless demo.
  const fuelLiters = clamp(60 - (t % 1800) / 30, 1, 60);
  const fuelPerLapL = 2.6;

  // Lap timing.
  const lapElapsedSec = t % LAP_DURATION_SEC;
  const lapDistPct = lapElapsedSec / LAP_DURATION_SEC;
  const current = Math.floor(t / LAP_DURATION_SEC) + 1;
  const currentMs = Math.round(lapElapsedSec * 1000);
  const bestMs = current > 1 ? Math.round(LAP_DURATION_SEC * 1000) : null;
  const lastMs =
    current > 1
      ? Math.round((LAP_DURATION_SEC + Math.sin(current) * 0.4) * 1000)
      : null;
  const deltaMs = bestMs != null ? Math.round(Math.sin(t / 3) * 350) : null;

  // Tyres warm up and breathe with load; fronts a touch hotter under braking.
  const heat = wave(t, 40);
  const baseTemp = 70 + heat * 25;
  const tempC: TelemetryFrame['tyres']['tempC'] = [
    baseTemp + brakeZone * 12 + 2,
    baseTemp + brakeZone * 12,
    baseTemp + 1,
    baseTemp,
  ];
  const basePressure = 165 + heat * 12;
  const pressureKpa: TelemetryFrame['tyres']['pressureKpa'] = [
    basePressure + 1.5,
    basePressure + 1.2,
    basePressure,
    basePressure - 0.3,
  ];

  return {
    source: 'mock',
    timestamp: Date.now(),
    speedMs,
    rpm,
    gear,
    throttle,
    brake,
    clutch,
    steeringAngle,
    fuelLiters,
    fuelPerLapL,
    lapDistPct,
    lap: { current, lastMs, bestMs, currentMs, deltaMs },
    position: 1,
    tyres: { tempC, pressureKpa },
  };
}
