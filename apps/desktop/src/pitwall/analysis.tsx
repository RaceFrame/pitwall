/* ============================================================
   PITWALL — Post-session Telemetry Analysis & Lap Comparison.
   Loads locally recorded sessions via Tauri commands (or falls
   back to a realistic LMU Hypercar demo session in browser dev
   / before the first recorded stint).
   ============================================================ */
import { useCallback, useEffect, useMemo, useState, type MouseEvent, type ReactNode } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { fmtTime, Icon } from '@pitwall/ui';
import { formatRelative } from '../store/profiles';
import { SIMS } from './screens';
import {
  computeDeltaCurve,
  computeTrackDeltaSegments,
  findBestLapIndex,
  findNearestTrackPoint,
  generateDemoSession,
  interpolateSample,
  interpolateTrackPoint,
  projectTrackPoints,
  sanitizeLapSamples,
  type LapSample,
  type RecordedLap,
  type RecordedSession,
  type RecordedSessionSummary,
  type TrackDeltaMap,
  type TrackPoint,
} from './analysisUtils';

const isTauri = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

const REF_COLOR = '#00e5ff'; // Lap A (cyan)
const CMP_COLOR = '#f5b700'; // Lap B (LMU gold)

interface ChartProps {
  title: string;
  unit?: string;
  height?: number;
  hoverDist: number | null;
  onHover: (d: number | null) => void;
  rightTag?: string;
  children: (dims: { w: number; h: number; xOf: (d: number) => number }) => ReactNode;
}

function SyncChart({ title, unit, height = 112, hoverDist, onHover, rightTag, children }: ChartProps) {
  const w = 860;
  const h = height;
  const xOf = (d: number) => Math.max(0, Math.min(1, d)) * w;

  const handleMove = (e: MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const d = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    onHover(d);
  };

  return (
    <div style={{ minWidth: 0, overflow: 'hidden', background: 'rgba(255,255,255,0.02)', border: '1px solid var(--line)', borderRadius: 10, padding: '10px 12px' }}>
      <div style={{ display: 'flex', alignItems: 'center', marginBottom: 6 }}>
        <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.12em', color: 'var(--tx-2)', textTransform: 'uppercase' }}>
          {title}
        </span>
        {unit && <span className="mono" style={{ fontSize: 10.5, color: 'var(--tx-2)', marginLeft: 6 }}>({unit})</span>}
        {rightTag && <span className="mono" style={{ marginLeft: 'auto', fontSize: 11.5, color: 'var(--tx-1)' }}>{rightTag}</span>}
      </div>
      <svg
        viewBox={`0 0 ${w} ${h}`}
        width="100%"
        height={h}
        preserveAspectRatio="none"
        onMouseMove={handleMove}
        onMouseLeave={() => onHover(null)}
        style={{ display: 'block', cursor: 'crosshair', overflow: 'visible' }}
      >
        {[0.25, 0.5, 0.75].map((g) => (
          <line key={g} x1={0} x2={w} y1={h * g} y2={h * g} stroke="rgba(255,255,255,0.05)" strokeWidth={1} />
        ))}
        {children({ w, h, xOf })}
        {hoverDist !== null && (
          <line
            x1={xOf(hoverDist)}
            x2={xOf(hoverDist)}
            y1={0}
            y2={h}
            stroke="rgba(255,255,255,0.55)"
            strokeWidth={1}
            strokeDasharray="3 3"
          />
        )}
      </svg>
    </div>
  );
}

function buildPath(
  samples: readonly LapSample[],
  xOf: (d: number) => number,
  yOf: (s: LapSample) => number,
): string {
  if (!samples.length) return '';
  return samples
    .map((s, i) => `${i === 0 ? 'M' : 'L'}${xOf(s.d).toFixed(1)},${yOf(s).toFixed(1)}`)
    .join(' ');
}

function fmtDelta(sec: number): string {
  const sign = sec < 0 ? '−' : '+';
  return `${sign}${Math.abs(sec).toFixed(3)}s`;
}

const MAP_W = 296;
const MAP_H = 216;
const MAP_PAD = 18;

function blendRgb(a: [number, number, number], b: [number, number, number], t: number): string {
  const f = Math.max(0, Math.min(1, t));
  const r = Math.round(a[0] + (b[0] - a[0]) * f);
  const g = Math.round(a[1] + (b[1] - a[1]) * f);
  const bl = Math.round(a[2] + (b[2] - a[2]) * f);
  return `rgb(${r},${g},${bl})`;
}

/** Map local delta rate (s/segment) to green (B faster) / slate (even) / red (B slower). */
function deltaSegmentColor(rateS: number, maxAbsRateS: number): string {
  const scale = Math.max(maxAbsRateS, 0.004);
  const norm = Math.max(-1, Math.min(1, rateS / scale));
  const neutral: [number, number, number] = [92, 108, 130];
  if (Math.abs(norm) < 0.05) return 'rgb(92,108,130)';
  if (norm < 0) {
    // Compare lap (B) gaining time -> emerald green
    return blendRgb(neutral, [46, 230, 160], Math.pow(-norm, 0.58));
  }
  // Compare lap (B) losing time -> telemetry red
  return blendRgb(neutral, [255, 59, 70], Math.pow(norm, 0.58));
}

interface TrackMapCardProps {
  comparing: boolean;
  singlePoints: readonly TrackPoint[];
  deltaMap: TrackDeltaMap;
  hoverDist: number | null;
  onHover: (d: number | null) => void;
}

function TrackMapCard({ comparing, singlePoints, deltaMap, hoverDist, onHover }: TrackMapCardProps) {
  const activePoints = comparing && deltaMap.points.length > 1 ? deltaMap.points : singlePoints;
  const hasMap = activePoints.length >= 10;

  const outlinePath = useMemo(() => {
    if (!hasMap) return '';
    return activePoints
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
      .join(' ');
  }, [activePoints, hasMap]);

  const sfTick = useMemo(() => {
    if (!hasMap) return null;
    const p0 = activePoints[0];
    const p1 = activePoints[Math.min(3, activePoints.length - 1)];
    const dx = p1.x - p0.x;
    const dy = p1.y - p0.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = (-dy / len) * 7;
    const ny = (dx / len) * 7;
    return { x1: p0.x - nx, y1: p0.y - ny, x2: p0.x + nx, y2: p0.y + ny };
  }, [activePoints, hasMap]);

  const cursorPt = useMemo(
    () => (hasMap && hoverDist !== null ? interpolateTrackPoint(activePoints, hoverDist) : null),
    [activePoints, hasMap, hoverDist],
  );

  const handleMove = (e: MouseEvent<SVGSVGElement>) => {
    if (!hasMap) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const svgX = ((e.clientX - rect.left) / rect.width) * MAP_W;
    const svgY = ((e.clientY - rect.top) / rect.height) * MAP_H;
    const nearest = findNearestTrackPoint(activePoints, svgX, svgY, 44);
    if (nearest) onHover(nearest.d);
  };

  return (
    <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
      <div style={{ display: 'flex', alignItems: 'center', padding: '12px 14px 10px', borderBottom: '1px solid var(--line)' }}>
        <div>
          <div style={{ fontSize: 14, fontWeight: 700 }}>Track Map</div>
          <div style={{ fontSize: 11, color: 'var(--tx-2)' }}>
            {comparing ? 'Delta heatmap · B vs A' : 'Recorded circuit line'}
          </div>
        </div>
        {hoverDist !== null && hasMap && (
          <span className="mono chip" style={{ marginLeft: 'auto', fontSize: 11 }}>
            {(hoverDist * 100).toFixed(1)}%
          </span>
        )}
      </div>

      {hasMap ? (
        <div style={{ padding: '8px 10px 10px' }}>
          <svg
            viewBox={`0 0 ${MAP_W} ${MAP_H}`}
            width="100%"
            onMouseMove={handleMove}
            onMouseLeave={() => onHover(null)}
            style={{
              display: 'block',
              aspectRatio: `${MAP_W} / ${MAP_H}`,
              cursor: 'crosshair',
              background: 'rgba(255,255,255,0.015)',
              borderRadius: 8,
            }}
          >
            {/* Track casing */}
            <path
              d={outlinePath}
              fill="none"
              stroke="rgba(255,255,255,0.11)"
              strokeWidth={8.5}
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* Delta heatmap segments or single-lap cyan trace */}
            {comparing && deltaMap.segments.length > 0 ? (
              deltaMap.segments.map((seg, i) => (
                <line
                  key={i}
                  x1={seg.x1.toFixed(1)}
                  y1={seg.y1.toFixed(1)}
                  x2={seg.x2.toFixed(1)}
                  y2={seg.y2.toFixed(1)}
                  stroke={deltaSegmentColor(seg.rateS, deltaMap.maxAbsRateS)}
                  strokeWidth={4.2}
                  strokeLinecap="round"
                />
              ))
            ) : (
              <path
                d={outlinePath}
                fill="none"
                stroke={REF_COLOR}
                strokeWidth={3.6}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}

            {/* Start / Finish tick */}
            {sfTick && (
              <line
                x1={sfTick.x1.toFixed(1)}
                y1={sfTick.y1.toFixed(1)}
                x2={sfTick.x2.toFixed(1)}
                y2={sfTick.y2.toFixed(1)}
                stroke="#ffffff"
                strokeWidth={2.5}
                strokeLinecap="round"
              />
            )}

            {/* Synchronized hover cursor */}
            {cursorPt && (
              <>
                <circle cx={cursorPt.x} cy={cursorPt.y} r={9} fill="rgba(255,255,255,0.22)" />
                <circle
                  cx={cursorPt.x}
                  cy={cursorPt.y}
                  r={4.4}
                  fill="#ffffff"
                  stroke="#0b0f17"
                  strokeWidth={1.8}
                />
              </>
            )}
          </svg>

          <div
            className="mono"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              marginTop: 8,
              padding: '0 2px',
              fontSize: 10.5,
              color: 'var(--tx-2)',
            }}
          >
            {comparing ? (
              <>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <span style={{ width: 8, height: 8, borderRadius: 99, background: '#2ee6a0' }} />
                  B faster
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <span style={{ width: 8, height: 8, borderRadius: 99, background: '#ff3b46' }} />
                  B slower
                </span>
                <span style={{ marginLeft: 'auto' }}>S/F white</span>
              </>
            ) : (
              <>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <span style={{ width: 8, height: 8, borderRadius: 99, background: REF_COLOR }} />
                  Lap A
                </span>
                <span style={{ marginLeft: 'auto' }}>Pick Lap B for heatmap</span>
              </>
            )}
          </div>
        </div>
      ) : (
        <div style={{ padding: '18px 14px', fontSize: 12, color: 'var(--tx-2)', lineHeight: 1.5 }}>
          No track coordinates saved in this session. Drive a new lap in LMU to record the real circuit map and delta heatmap.
        </div>
      )}
    </div>
  );
}

export function Analysis() {
  const demoSession = useMemo(() => generateDemoSession(), []);
  const demoSummary = useMemo<RecordedSessionSummary>(
    () => ({
      id: demoSession.id,
      source: demoSession.source,
      trackName: demoSession.trackName,
      carName: demoSession.carName,
      sessionType: demoSession.sessionType,
      startedAtMs: demoSession.startedAtMs,
      lapCount: demoSession.laps.length,
      bestLapMs: demoSession.laps[findBestLapIndex(demoSession.laps)]?.lapTimeMs ?? null,
    }),
    [demoSession],
  );

  const [summaries, setSummaries] = useState<RecordedSessionSummary[]>([demoSummary]);
  const [selectedId, setSelectedId] = useState<string>(demoSummary.id);
  const [session, setSession] = useState<RecordedSession>(demoSession);
  const [isDemo, setIsDemo] = useState<boolean>(true);
  const [refIdx, setRefIdx] = useState<number>(() => findBestLapIndex(demoSession.laps));
  const [cmpIdx, setCmpIdx] = useState<number>(0);
  const [hoverDist, setHoverDist] = useState<number | null>(null);

  const selectSession = useCallback(
    async (id: string) => {
      setSelectedId(id);
      if (id === demoSession.id || !isTauri()) {
        setSession(demoSession);
        setIsDemo(true);
        const best = findBestLapIndex(demoSession.laps);
        setRefIdx(best);
        setCmpIdx(best === 0 && demoSession.laps.length > 1 ? 1 : 0);
        return;
      }
      try {
        const loaded = await invoke<RecordedSession>('load_session', { id });
        setSession(loaded);
        setIsDemo(false);
        const best = findBestLapIndex(loaded.laps);
        setRefIdx(best);
        setCmpIdx(best === 0 && loaded.laps.length > 1 ? 1 : 0);
      } catch (err) {
        console.error('load_session failed', err);
      }
    },
    [demoSession],
  );

  const refreshSessions = useCallback(async () => {
    if (!isTauri()) {
      setSummaries([demoSummary]);
      return;
    }
    try {
      const list = await invoke<RecordedSessionSummary[]>('list_sessions');
      if (list.length > 0) {
        setSummaries(list);
        if (!list.some((s) => s.id === selectedId)) {
          await selectSession(list[0].id);
        }
      } else {
        setSummaries([demoSummary]);
        setSession(demoSession);
        setIsDemo(true);
        setSelectedId(demoSummary.id);
      }
    } catch (err) {
      console.error('list_sessions failed', err);
    }
  }, [demoSession, demoSummary, selectedId, selectSession]);

  useEffect(() => {
    void refreshSessions();
  }, [refreshSessions]);

  const handleDelete = async (id: string) => {
    if (!isTauri() || id === demoSession.id) return;
    try {
      await invoke('delete_session', { id });
      await refreshSessions();
    } catch (err) {
      console.error('delete_session failed', err);
    }
  };

  const refLap: RecordedLap | undefined = session.laps[refIdx] ?? session.laps[0];
  const cmpLap: RecordedLap | undefined = session.laps[cmpIdx] ?? session.laps[0];
  const comparing = Boolean(refLap && cmpLap && refLap.lapNumber !== cmpLap.lapNumber);

  const refSamples = useMemo(() => (refLap ? sanitizeLapSamples(refLap.samples) : []), [refLap]);
  const cmpSamples = useMemo(() => (cmpLap ? sanitizeLapSamples(cmpLap.samples) : []), [cmpLap]);

  const deltaCurve = useMemo(
    () => (refLap && cmpLap && comparing ? computeDeltaCurve(refLap, cmpLap, 200) : []),
    [refLap, cmpLap, comparing],
  );

  const singleTrackPoints = useMemo(
    () => projectTrackPoints(refSamples, MAP_W, MAP_H, MAP_PAD),
    [refSamples],
  );

  const trackDeltaMap = useMemo(
    () =>
      comparing
        ? computeTrackDeltaSegments(refSamples, cmpSamples, MAP_W, MAP_H, MAP_PAD, 150)
        : { points: [], segments: [], maxAbsRateS: 0 },
    [refSamples, cmpSamples, comparing],
  );

  const maxSpeedScale = useMemo(() => {
    const a = refLap?.maxSpeedKmh ?? 280;
    const b = cmpLap?.maxSpeedKmh ?? 280;
    return Math.max(120, Math.ceil(Math.max(a, b) / 20) * 20);
  }, [refLap, cmpLap]);

  const maxAbsDelta = useMemo(() => {
    if (!deltaCurve.length) return 1.0;
    const m = deltaCurve.reduce((acc, p) => Math.max(acc, Math.abs(p.deltaS)), 0.25);
    return Math.ceil(m * 4) / 4;
  }, [deltaCurve]);

  const hasVe = useMemo(
    () => Boolean(refSamples.some((s) => s.ve != null) || cmpSamples.some((s) => s.ve != null)),
    [refSamples, cmpSamples],
  );

  const hasSoc = useMemo(
    () => Boolean(refSamples.some((s) => (s.soc ?? 0) > 1) || cmpSamples.some((s) => (s.soc ?? 0) > 1)),
    [refSamples, cmpSamples],
  );

  const veRange = useMemo(() => {
    let minV = Infinity;
    let maxV = -Infinity;
    const scan = (arr: readonly LapSample[]) => {
      for (const s of arr) {
        if (s.ve == null) continue;
        if (s.ve < minV) minV = s.ve;
        if (s.ve > maxV) maxV = s.ve;
      }
    };
    scan(refSamples);
    if (comparing) scan(cmpSamples);
    if (!Number.isFinite(minV) || !Number.isFinite(maxV)) return { min: 0, max: 100 };
    const pad = Math.max(0.5, (maxV - minV) * 0.15);
    const lo = Math.max(0, minV - pad);
    const hi = Math.min(100, Math.max(lo + 2, maxV + pad));
    return { min: lo, max: hi };
  }, [refSamples, cmpSamples, comparing]);

  const hoverRef = useMemo(
    () => (hoverDist !== null && refSamples.length ? interpolateSample(refSamples, hoverDist) : null),
    [hoverDist, refSamples],
  );
  const hoverCmp = useMemo(
    () => (hoverDist !== null && cmpSamples.length ? interpolateSample(cmpSamples, hoverDist) : null),
    [hoverDist, cmpSamples],
  );

  const simMeta = SIMS.find((s) => s.id === session.source);
  const lapTimeDiffS = refLap && cmpLap ? (cmpLap.lapTimeMs - refLap.lapTimeMs) / 1000 : 0;

  return (
    <div className="scroll page-anim">
      <div style={{ display: 'grid', gridTemplateColumns: '324px 1fr', gap: 18, alignItems: 'start' }}>
        {/* ================= LEFT: SESSIONS, TRACK MAP & LAPS ================= */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
            <div style={{ display: 'flex', alignItems: 'center', padding: '14px 14px 12px', borderBottom: '1px solid var(--line)' }}>
              <div>
                <div style={{ fontSize: 14, fontWeight: 700 }}>Recorded Sessions</div>
                <div style={{ fontSize: 11.5, color: 'var(--tx-2)' }}>
                  {isDemo ? 'Sample LMU stint · drive to record' : `${summaries.length} saved locally`}
                </div>
              </div>
              <button className="btn ghost" style={{ marginLeft: 'auto', padding: '5px 9px', fontSize: 11.5 }} onClick={() => void refreshSessions()}>
                Refresh
              </button>
            </div>
            <div style={{ maxHeight: 170, overflowY: 'auto' }}>
              {summaries.map((s) => {
                const active = s.id === selectedId;
                const badge = SIMS.find((x) => x.id === s.source);
                return (
                  <div
                    key={s.id}
                    onClick={() => void selectSession(s.id)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: '10px 14px',
                      cursor: 'pointer',
                      borderBottom: '1px solid var(--line)',
                      background: active ? 'rgba(0,229,255,0.08)' : 'transparent',
                    }}
                  >
                    <div
                      className="sim-badge"
                      style={{
                        width: 30,
                        height: 30,
                        fontSize: 10.5,
                        background: badge?.bg ?? 'var(--bg-3)',
                        color: badge?.color ?? 'var(--tx-1)',
                      }}
                    >
                      {badge?.short ?? s.source.toUpperCase()}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {s.trackName}
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--tx-2)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {s.carName} · {s.lapCount} lap{s.lapCount === 1 ? '' : 's'} · {formatRelative(s.startedAtMs)}
                      </div>
                    </div>
                    {!isDemo && s.id !== demoSession.id && (
                      <button
                        className="btn ghost"
                        title="Delete session"
                        style={{ padding: 5 }}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDelete(s.id);
                        }}
                      >
                        <Icon name="close" size={13} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Interactive Track Map with Delta Heatmap */}
          <TrackMapCard
            comparing={comparing}
            singlePoints={singleTrackPoints}
            deltaMap={trackDeltaMap}
            hoverDist={hoverDist}
            onHover={setHoverDist}
          />

          {/* Lap selector (A vs B) */}
          <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
            <div style={{ padding: '14px 14px 10px', borderBottom: '1px solid var(--line)' }}>
              <div style={{ fontSize: 14, fontWeight: 700 }}>Laps (A vs B)</div>
              <div style={{ fontSize: 11.5, color: 'var(--tx-2)' }}>Pick Reference (A) and Compare (B)</div>
            </div>
            <div style={{ padding: '6px 10px 10px', display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 280, overflowY: 'auto' }}>
              {session.laps.map((lap, idx) => {
                const isRef = idx === refIdx;
                const isCmp = idx === cmpIdx;
                const bestMs = refLap?.lapTimeMs ?? lap.lapTimeMs;
                const diff = (lap.lapTimeMs - bestMs) / 1000;
                return (
                  <div
                    key={lap.lapNumber}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: '7px 8px',
                      borderRadius: 7,
                      background: isRef || isCmp ? 'rgba(255,255,255,0.04)' : 'transparent',
                      border: `1px solid ${isRef ? 'rgba(0,229,255,0.35)' : isCmp ? 'rgba(245,183,0,0.35)' : 'transparent'}`,
                    }}
                  >
                    <span className="mono" style={{ fontSize: 11.5, color: 'var(--tx-2)', width: 28 }}>
                      L{lap.lapNumber}
                    </span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="mono" style={{ fontSize: 13, fontWeight: 700, color: lap.valid ? 'var(--tx-0)' : 'var(--bad)' }}>
                        {fmtTime(lap.lapTimeMs / 1000)}
                      </div>
                      <div className="mono" style={{ fontSize: 10.5, color: 'var(--tx-2)' }}>
                        {lap.fuelUsedL.toFixed(1)}L · {Math.round(lap.maxSpeedKmh)} km/h {!lap.valid && '· OFF'}
                        {idx !== refIdx && ` · ${fmtDelta(diff)}`}
                      </div>
                    </div>
                    <button
                      className="chip"
                      onClick={() => setRefIdx(idx)}
                      style={{
                        cursor: 'pointer',
                        padding: '2px 7px',
                        fontWeight: 700,
                        background: isRef ? REF_COLOR : 'var(--bg-3)',
                        color: isRef ? '#04141a' : 'var(--tx-2)',
                        borderColor: isRef ? REF_COLOR : 'var(--line)',
                      }}
                    >
                      A
                    </button>
                    <button
                      className="chip"
                      onClick={() => setCmpIdx(idx)}
                      style={{
                        cursor: 'pointer',
                        padding: '2px 7px',
                        fontWeight: 700,
                        background: isCmp ? CMP_COLOR : 'var(--bg-3)',
                        color: isCmp ? '#1a1200' : 'var(--tx-2)',
                        borderColor: isCmp ? CMP_COLOR : 'var(--line)',
                      }}
                    >
                      B
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* ================= RIGHT: SYNCHRONIZED CHARTS ================= */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0 }}>
          {/* Session & comparison summary header */}
          <div className="card" style={{ padding: '14px 18px', display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 18, fontWeight: 700 }}>{session.carName}</span>
                {simMeta && (
                  <span className="chip" style={{ color: simMeta.color, borderColor: simMeta.bg, background: simMeta.bg }}>
                    {simMeta.short}
                  </span>
                )}
                {isDemo && <span className="chip">DEMO DATA</span>}
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--tx-2)', marginTop: 2 }}>
                {session.trackName} · Track {Math.round(session.trackTempC)}°C / Air {Math.round(session.airTempC)}°C
              </div>
            </div>

            <div style={{ marginLeft: 'auto', display: 'flex', gap: 18, alignItems: 'center' }}>
              {refLap && (
                <div>
                  <div style={{ fontSize: 10, letterSpacing: '0.12em', color: REF_COLOR, fontWeight: 700 }}>
                    REF · LAP {refLap.lapNumber}
                  </div>
                  <div className="mono" style={{ fontSize: 17, fontWeight: 800 }}>
                    {fmtTime(refLap.lapTimeMs / 1000)}
                  </div>
                </div>
              )}
              {cmpLap && comparing && (
                <div>
                  <div style={{ fontSize: 10, letterSpacing: '0.12em', color: CMP_COLOR, fontWeight: 700 }}>
                    CMP · LAP {cmpLap.lapNumber}
                  </div>
                  <div className="mono" style={{ fontSize: 17, fontWeight: 800 }}>
                    {fmtTime(cmpLap.lapTimeMs / 1000)}{' '}
                    <span style={{ fontSize: 12.5, color: lapTimeDiffS < 0 ? 'var(--good)' : 'var(--bad)' }}>
                      {fmtDelta(lapTimeDiffS)}
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Live crosshair readout bar */}
          <div
            className="card mono"
            style={{
              padding: '9px 14px',
              display: 'flex',
              gap: 18,
              flexWrap: 'wrap',
              fontSize: 12,
              alignItems: 'center',
              color: 'var(--tx-1)',
            }}
          >
            {hoverDist !== null && hoverRef ? (
              <>
                <span>
                  DIST <b style={{ color: 'var(--tx-0)' }}>{(hoverDist * 100).toFixed(1)}%</b>
                </span>
                {comparing && hoverCmp && (
                  <span>
                    DELTA{' '}
                    <b style={{ color: hoverCmp.t - hoverRef.t < 0 ? 'var(--good)' : 'var(--bad)' }}>
                      {fmtDelta(hoverCmp.t - hoverRef.t)}
                    </b>
                  </span>
                )}
                <span>
                  SPD <b style={{ color: REF_COLOR }}>{Math.round(hoverRef.spd)}</b>
                  {comparing && hoverCmp && (
                    <>
                      {' / '}
                      <b style={{ color: CMP_COLOR }}>{Math.round(hoverCmp.spd)}</b>
                    </>
                  )}{' '}
                  km/h
                </span>
                <span>
                  THR <b style={{ color: 'var(--good)' }}>{Math.round(hoverRef.thr * 100)}%</b>
                  {comparing && hoverCmp && ` / ${Math.round(hoverCmp.thr * 100)}%`}
                </span>
                <span>
                  BRK <b style={{ color: 'var(--bad)' }}>{Math.round(hoverRef.brk * 100)}%</b>
                  {comparing && hoverCmp && ` / ${Math.round(hoverCmp.brk * 100)}%`}
                </span>
                <span>
                  GEAR <b style={{ color: REF_COLOR }}>G{hoverRef.g}</b>
                  {comparing && hoverCmp && (
                    <>
                      {' / '}
                      <b style={{ color: CMP_COLOR }}>G{hoverCmp.g}</b>
                    </>
                  )}
                </span>
                {hoverRef.ve != null && (
                  <span>
                    VE <b style={{ color: '#f5b700' }}>{hoverRef.ve.toFixed(1)}%</b>
                    {comparing && hoverCmp?.ve != null && ` / ${hoverCmp.ve.toFixed(1)}%`}
                  </span>
                )}
              </>
            ) : (
              <span style={{ color: 'var(--tx-2)' }}>
                Hover the track map or any chart to inspect synchronized distance, delta, speed, pedal inputs &amp; energy.
              </span>
            )}
          </div>

          {/* 1. Time Delta chart (only when comparing two distinct laps) */}
          {comparing && deltaCurve.length > 1 && (
            <SyncChart
              title="Cumulative Time Delta (B vs A)"
              unit="s · below 0 = B faster"
              height={96}
              hoverDist={hoverDist}
              onHover={setHoverDist}
              rightTag={`±${maxAbsDelta.toFixed(2)}s`}
            >
              {({ w, h, xOf }) => {
                const midY = h / 2;
                // SVG y grows downward, so positive delta (B slower) plots above 0
                // and negative delta (B faster) plots below 0.
                const yOf = (ds: number) => midY - (ds / maxAbsDelta) * (h * 0.44);
                const dPath = deltaCurve
                  .map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(p.d).toFixed(1)},${yOf(p.deltaS).toFixed(1)}`)
                  .join(' ');
                return (
                  <>
                    <line x1={0} x2={w} y1={midY} y2={midY} stroke="rgba(255,255,255,0.25)" strokeWidth={1} />
                    <path d={dPath} fill="none" stroke={lapTimeDiffS < 0 ? 'var(--good)' : CMP_COLOR} strokeWidth={2} />
                  </>
                );
              }}
            </SyncChart>
          )}

          {/* 2. Speed trace */}
          {refLap && (
            <SyncChart
              title="Speed"
              unit="km/h"
              height={128}
              hoverDist={hoverDist}
              onHover={setHoverDist}
              rightTag={`0 – ${maxSpeedScale} km/h`}
            >
              {({ h, xOf }) => {
                const yOf = (s: LapSample) => h - (s.spd / maxSpeedScale) * (h - 8) - 4;
                return (
                  <>
                    <path d={buildPath(refSamples, xOf, yOf)} fill="none" stroke={REF_COLOR} strokeWidth={2} />
                    {comparing && cmpSamples.length > 1 && (
                      <path d={buildPath(cmpSamples, xOf, yOf)} fill="none" stroke={CMP_COLOR} strokeWidth={1.8} strokeDasharray="5 3" />
                    )}
                  </>
                );
              }}
            </SyncChart>
          )}

          {/* 3. Throttle & Brake */}
          {refLap && (
            <SyncChart
              title="Pedals — Throttle & Brake"
              unit="0–100%"
              height={110}
              hoverDist={hoverDist}
              onHover={setHoverDist}
              rightTag="Green = THR · Red = BRK (dashed = B)"
            >
              {({ h, xOf }) => {
                const yThr = (s: LapSample) => h - s.thr * (h - 8) - 4;
                const yBrk = (s: LapSample) => h - s.brk * (h - 8) - 4;
                return (
                  <>
                    <path d={buildPath(refSamples, xOf, yThr)} fill="none" stroke="#2ee6a0" strokeWidth={1.8} />
                    <path d={buildPath(refSamples, xOf, yBrk)} fill="none" stroke="#ff3b46" strokeWidth={1.8} />
                    {comparing && cmpSamples.length > 1 && (
                      <>
                        <path d={buildPath(cmpSamples, xOf, yThr)} fill="none" stroke="#2ee6a0" strokeOpacity={0.65} strokeWidth={1.5} strokeDasharray="4 3" />
                        <path d={buildPath(cmpSamples, xOf, yBrk)} fill="none" stroke="#ff3b46" strokeOpacity={0.65} strokeWidth={1.5} strokeDasharray="4 3" />
                      </>
                    )}
                  </>
                );
              }}
            </SyncChart>
          )}

          {/* 4. Steering & LMU Virtual Energy / Tyre Temp */}
          {refLap && (
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 14 }}>
              <SyncChart
                title="Steering Angle"
                unit="deg"
                height={96}
                hoverDist={hoverDist}
                onHover={setHoverDist}
                rightTag="±180°"
              >
                {({ w, h, xOf }) => {
                  const midY = h / 2;
                  const yOf = (s: LapSample) => midY - Math.max(-1, Math.min(1, s.steer / 180)) * (h * 0.44);
                  return (
                    <>
                      <line x1={0} x2={w} y1={midY} y2={midY} stroke="rgba(255,255,255,0.18)" strokeWidth={1} />
                      <path d={buildPath(refSamples, xOf, yOf)} fill="none" stroke={REF_COLOR} strokeWidth={1.8} />
                      {comparing && cmpSamples.length > 1 && (
                        <path d={buildPath(cmpSamples, xOf, yOf)} fill="none" stroke={CMP_COLOR} strokeWidth={1.5} strokeDasharray="4 3" />
                      )}
                    </>
                  );
                }}
              </SyncChart>

              <SyncChart
                title={hasVe ? (hasSoc ? 'Virtual Energy & SoC' : 'Virtual Energy') : 'Avg Tyre Temp'}
                unit={hasVe ? '%' : '°C'}
                height={96}
                hoverDist={hoverDist}
                onHover={setHoverDist}
                rightTag={
                  hasVe
                    ? hasSoc
                      ? 'VE · SoC (0–100%)'
                      : `${veRange.min.toFixed(1)}–${veRange.max.toFixed(1)}%`
                    : '60–120°C'
                }
              >
                {({ h, xOf }) => {
                  if (hasVe && hasSoc) {
                    const yVe = (s: LapSample) => h - ((s.ve ?? 0) / 100) * (h - 8) - 4;
                    const ySoc = (s: LapSample) => h - ((s.soc ?? 0) / 100) * (h - 8) - 4;
                    return (
                      <>
                        <path d={buildPath(refSamples, xOf, yVe)} fill="none" stroke="#f5b700" strokeWidth={1.9} />
                        <path d={buildPath(refSamples, xOf, ySoc)} fill="none" stroke={REF_COLOR} strokeWidth={1.6} />
                        {comparing && cmpSamples.length > 1 && (
                          <>
                            <path d={buildPath(cmpSamples, xOf, yVe)} fill="none" stroke="#f5b700" strokeOpacity={0.6} strokeWidth={1.4} strokeDasharray="4 3" />
                            <path d={buildPath(cmpSamples, xOf, ySoc)} fill="none" stroke={REF_COLOR} strokeOpacity={0.6} strokeWidth={1.4} strokeDasharray="4 3" />
                          </>
                        )}
                      </>
                    );
                  }
                  if (hasVe) {
                    const span = Math.max(0.1, veRange.max - veRange.min);
                    const yVe = (s: LapSample) =>
                      h - Math.max(0, Math.min(1, ((s.ve ?? veRange.min) - veRange.min) / span)) * (h - 8) - 4;
                    return (
                      <>
                        <path d={buildPath(refSamples, xOf, yVe)} fill="none" stroke={REF_COLOR} strokeWidth={1.9} />
                        {comparing && cmpSamples.length > 1 && (
                          <path d={buildPath(cmpSamples, xOf, yVe)} fill="none" stroke={CMP_COLOR} strokeWidth={1.6} strokeDasharray="4 3" />
                        )}
                      </>
                    );
                  }
                  const avgT = (s: LapSample) => (s.tFl + s.tFr + s.tRl + s.tRr) / 4;
                  const yT = (s: LapSample) => h - Math.max(0, Math.min(1, (avgT(s) - 60) / 60)) * (h - 8) - 4;
                  return (
                    <>
                      <path d={buildPath(refSamples, xOf, yT)} fill="none" stroke={REF_COLOR} strokeWidth={1.8} />
                      {comparing && cmpSamples.length > 1 && (
                        <path d={buildPath(cmpSamples, xOf, yT)} fill="none" stroke={CMP_COLOR} strokeWidth={1.5} strokeDasharray="4 3" />
                      )}
                    </>
                  );
                }}
              </SyncChart>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
