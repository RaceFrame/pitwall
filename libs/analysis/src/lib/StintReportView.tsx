/* ============================================================
   PITWALL — Post-Session Stint Debrief.
   Turns a completed session into a 5-second visual debrief:
   Stint Grade & 4-axis scorecard, Theoretical Best Lap,
   interactive pace progression, Top 3 corner time losses with
   1-click jump to 2D Ghost Replay or synchronized telemetry traces.
   ============================================================ */
import { useMemo } from 'react';
import { t as translate, type Locale, type TranslationKey } from '@pitwall/core';
import { fmtTime, Icon, useT } from '@pitwall/ui';
import type { RecordedLap, RecordedSession } from './analysisUtils';
import {
  buildStintReport,
  type CornerBreakdown,
  type CornerFocus,
  type StintGrade,
  type StintScoreAxis,
} from './stintReport';
import { CMP_COLOR, REF_COLOR } from './TrackMapCard';

export interface StintReportViewProps {
  report?: ReturnType<typeof buildStintReport>;
  session: RecordedSession;
  refLap?: RecordedLap;
  cmpLap?: RecordedLap;
  comparing: boolean;
  /** Optional all-time local PB lap time (ms) across other saved sessions on the same car + track. */
  comboBestMs?: number | null;
  onSelectCompareLapIndex?: (lapIndex: number) => void;
  onJumpToReplayCorner?: (cornerIndex: number) => void;
  onInspectCornerTraces?: (apexDist: number) => void;
  onHoverDist?: (dist: number | null) => void;
}

const GRADE_STYLE: Record<StintGrade, { color: string; bg: string; border: string; labelKey: TranslationKey }> = {
  S: {
    color: '#00e5ff',
    bg: 'rgba(0, 229, 255, 0.14)',
    border: 'rgba(0, 229, 255, 0.55)',
    labelKey: 'stint.grade.S',
  },
  A: {
    color: '#2ee6a0',
    bg: 'rgba(46, 230, 160, 0.14)',
    border: 'rgba(46, 230, 160, 0.5)',
    labelKey: 'stint.grade.A',
  },
  B: {
    color: '#ffb020',
    bg: 'rgba(255, 176, 32, 0.14)',
    border: 'rgba(255, 176, 32, 0.5)',
    labelKey: 'stint.grade.B',
  },
  C: {
    color: '#ff3b46',
    bg: 'rgba(255, 59, 70, 0.14)',
    border: 'rgba(255, 59, 70, 0.5)',
    labelKey: 'stint.grade.C',
  },
};

const TONE_COLOR: Record<StintScoreAxis['tone'], string> = {
  good: '#2ee6a0',
  accent: '#00e5ff',
  warn: '#ffb020',
  bad: '#ff3b46',
};

const FOCUS_META: Record<CornerFocus, { labelKey: TranslationKey; color: string; bg: string }> = {
  braking: { labelKey: 'stint.focus.braking', color: '#ff3b46', bg: 'rgba(255, 59, 70, 0.16)' },
  apex: { labelKey: 'stint.focus.apex', color: '#ffb020', bg: 'rgba(255, 176, 32, 0.16)' },
  exit: { labelKey: 'stint.focus.exit', color: '#00e5ff', bg: 'rgba(0, 229, 255, 0.15)' },
  clean: { labelKey: 'stint.focus.clean', color: '#2ee6a0', bg: 'rgba(46, 230, 160, 0.14)' },
};

function fmtSigned(sec: number, digits = 3): string {
  const sign = sec < 0 ? '−' : '+';
  return `${sign}${Math.abs(sec).toFixed(digits)}s`;
}

function fmtBrakeDelta(m: number | null, locale: Locale): string {
  if (m == null) return '—';
  if (Math.abs(m) < 2) return translate('stint.brakeMatch', undefined, locale);
  return m > 0
    ? translate('stint.brakeEarly', { m: Math.round(m) }, locale)
    : translate('stint.brakeLate', { m: Math.round(Math.abs(m)) }, locale);
}

function fmtSpeedDelta(kmh: number): string {
  const r = Math.round(kmh);
  if (r === 0) return '0 km/h';
  return `${r > 0 ? '+' : ''}${r} km/h`;
}

function CornerFocusCard({
  corner,
  rank,
  onReplay,
  onTraces,
  onHover,
}: {
  corner: CornerBreakdown;
  rank: number;
  onReplay?: () => void;
  onTraces?: () => void;
  onHover?: (d: number | null) => void;
}) {
  const { locale, t } = useT();
  const f = FOCUS_META[corner.focus];
  return (
    <div
      className="card"
      onMouseEnter={() => onHover?.(corner.apexD)}
      onMouseLeave={() => onHover?.(null)}
      style={{
        padding: 15,
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        borderColor: rank === 1 ? 'rgba(255, 59, 70, 0.42)' : 'var(--line)',
        background:
          rank === 1
            ? 'linear-gradient(180deg, rgba(255,59,70,0.07), rgba(11,14,20,0.92))'
            : 'var(--bg-2)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span
          className="mono"
          style={{
            fontSize: 12,
            fontWeight: 800,
            padding: '2px 8px',
            borderRadius: 6,
            background: 'rgba(255,255,255,0.06)',
            color: 'var(--tx-0)',
          }}
        >
          T{corner.place?.turn ?? corner.index}{corner.place && ' · '+corner.place.name}
        </span>
        <span
          className="mono"
          style={{
            fontSize: 12,
            fontWeight: 800,
            letterSpacing: '0.08em',
            padding: '2px 7px',
            borderRadius: 5,
            color: f.color,
            background: f.bg,
          }}
        >
          {t(f.labelKey)}
        </span>
        <span
          className="mono"
          style={{
            marginLeft: 'auto',
            fontSize: 16,
            fontWeight: 800,
            color: 'var(--bad)',
          }}
        >
          +{corner.deltaS.toFixed(3)}s
        </span>
      </div>

      <div style={{ fontSize: 12.5, color: 'var(--tx-1)', lineHeight: 1.45, minHeight: 36 }}>
        {corner.summary}
      </div>

      <div
        className="mono"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          gap: 6,
          fontSize: 12,
          padding: '8px 9px',
          borderRadius: 7,
          background: 'rgba(0,0,0,0.28)',
          border: '1px solid var(--line)',
        }}
      >
        <div>
          <div style={{ fontSize: 9, color: 'var(--tx-2)', letterSpacing: '0.08em' }}>{t('stint.card.brake')}</div>
          <div style={{ color: 'var(--tx-0)', fontWeight: 700, marginTop: 2 }}>
            {fmtBrakeDelta(corner.brakeDiffM, locale)}
          </div>
        </div>
        <div>
          <div style={{ fontSize: 9, color: 'var(--tx-2)', letterSpacing: '0.08em' }}>{t('stint.card.apex')}</div>
          <div
            style={{
              color: corner.apexSpeedDeltaKmh < -2 ? 'var(--bad)' : 'var(--tx-0)',
              fontWeight: 700,
              marginTop: 2,
            }}
          >
            {fmtSpeedDelta(corner.apexSpeedDeltaKmh)}
          </div>
        </div>
        <div>
          <div style={{ fontSize: 9, color: 'var(--tx-2)', letterSpacing: '0.08em' }}>{t('stint.card.exit')}</div>
          <div
            style={{
              color: corner.exitSpeedDeltaKmh < -2 ? 'var(--bad)' : 'var(--tx-0)',
              fontWeight: 700,
              marginTop: 2,
            }}
          >
            {fmtSpeedDelta(corner.exitSpeedDeltaKmh)}
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8, marginTop: 'auto' }}>
        {onReplay && (
          <button
            type="button"
            className="btn primary"
            onClick={onReplay}
            style={{ flex: 1, justifyContent: 'center', padding: '6px 10px', fontSize: 12 }}
          >
            <Icon name="play" size={13} fill />
            {t('stint.card.replayCorner', { corner: corner.place?.turn ?? corner.index })}
          </button>
        )}
        {onTraces && (
          <button
            type="button"
            className="btn ghost"
            onClick={onTraces}
            style={{ padding: '6px 10px', fontSize: 12 }}
          >
            {t('stint.card.traces')}
          </button>
        )}
      </div>
    </div>
  );
}

export function StintReportView({
  report: supplied,
  session,
  refLap,
  cmpLap,
  comparing,
  comboBestMs = null,
  onSelectCompareLapIndex,
  onJumpToReplayCorner,
  onInspectCornerTraces,
  onHoverDist,
}: StintReportViewProps) {
  const { locale, t } = useT();
  const report = useMemo(
    () => supplied ?? buildStintReport(session, refLap, cmpLap, locale),
    [session, refLap, cmpLap, locale, supplied],
  );

  const canScore = report.paceLapCount >= 3;
  const gStyle = canScore ? GRADE_STYLE[report.grade] : {
    ...GRADE_STYLE[report.grade], bg: 'var(--bg-3)', color: 'var(--tx-2)', border: 'var(--line)',
  };
  const comboGapS =
    comboBestMs != null && report.bestValidLapMs != null
      ? (report.bestValidLapMs - comboBestMs) / 1000
      : null;

  // Lap-by-lap pace bar chart bounds
  const chartStats = useMemo(() => {
    const pts = report.lapPoints;
    if (!pts.length) return null;
    const minMs = report.bestValidLapMs ?? Math.min(...pts.map((p) => p.lapTimeMs));
    const maxRawMs = Math.max(...pts.map((p) => p.lapTimeMs));
    // Clamp extreme outlier bars to +8% over best lap so normal lap deltas stay readable
    const capMs = Math.min(maxRawMs, minMs * 1.08);
    const spanMs = Math.max(500, capMs - minMs);
    return { pts, minMs, capMs, spanMs };
  }, [report.lapPoints, report.bestValidLapMs]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* ================= 1. STINT GRADE & KEY KPI HERO ================= */}
      <div
        className="card"
        style={{
          padding: '16px 18px',
          display: 'grid',
          gridTemplateColumns: 'auto minmax(0, 1fr)',
          gap: 18,
          alignItems: 'center',
        }}
      >
        {/* Grade badge */}
        <div
          style={{
            width: canScore ? 88 : 112,
            height: 88,
            borderRadius: 16,
            background: gStyle.bg,
            border: `2px solid ${gStyle.border}`,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: canScore ? `0 0 22px ${gStyle.bg}` : 'none',
          }}
        >
          <span
            className="mono"
            style={{ fontSize: 36, fontWeight: 900, lineHeight: 0.95, color: gStyle.color }}
          >
            {canScore ? report.grade : '—'}
          </span>
          <span className="mono" style={{ fontSize: 12, fontWeight: 700, color: 'var(--tx-0)', marginTop: 4 }}>
            {canScore ? report.overallScore+'/100' : t('common.unavailable')}
          </span>
        </div>

        {/* KPI strip */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span
              className="mono"
              style={{
                fontSize: 12,
                fontWeight: 800,
                letterSpacing: '0.12em',
                color: gStyle.color,
              }}
            >
              {t('stint.heroEyebrow', { grade: canScore ? t(gStyle.labelKey) : '—' })}
            </span>
            {refLap && <span className="chip" style={{ fontSize: 12 }}>
              {t('stint.trackCorners', {
                km: (report.trackLengthM / 1000).toFixed(2),
                count: report.corners.length,
              })}
            </span>}
            {comboGapS != null && (
              <span
                className="chip mono"
                style={{
                  fontSize: 12,
                  color: comboGapS <= 0.002 ? '#2ee6a0' : '#ffb020',
                  borderColor: comboGapS <= 0.002 ? 'rgba(46,230,160,0.45)' : 'rgba(255,176,32,0.4)',
                }}
              >
                {comboGapS <= 0.002
                  ? t('stint.newPb')
                  : t('stint.offPb', {
                      gap: comboGapS.toFixed(3),
                      pb: fmtTime(comboBestMs! / 1000),
                    })}
              </span>
            )}
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))',
              gap: 10,
            }}
          >
            <div style={{ padding: '10px 12px', borderRadius: 9, background: 'rgba(255,255,255,0.03)', border: '1px solid var(--line)' }}>
              <div style={{ fontSize: 12, color: 'var(--tx-2)', letterSpacing: '0.1em', fontWeight: 700 }}>
                {t('stint.kpi.bestValid')}
              </div>
              <div className="mono" style={{ fontSize: 18, fontWeight: 800, color: REF_COLOR, marginTop: 3 }}>
                {report.bestValidLapMs != null ? fmtTime(report.bestValidLapMs / 1000) : '—'}
              </div>
              <div style={{ fontSize: 12, color: 'var(--tx-2)', marginTop: 2 }}>
                {t('stint.kpi.cleanLaps', {
                  valid: report.validCompleteCount,
                  complete: report.completeLapCount,
                })}
              </div>
            </div>

            <div style={{ padding: '10px 12px', borderRadius: 9, background: 'rgba(255,255,255,0.03)', border: '1px solid var(--line)' }}>
              <div style={{ fontSize: 12, color: 'var(--tx-2)', letterSpacing: '0.1em', fontWeight: 700 }}>
                {t('stint.kpi.theoretical')}
              </div>
              <div className="mono" style={{ fontSize: 18, fontWeight: 800, color: '#2ee6a0', marginTop: 3 }}>
                {report.theoreticalBestMs != null ? fmtTime(report.theoreticalBestMs / 1000) : '—'}
              </div>
              <div className="mono" style={{ fontSize: 12, color: report.potentialGainS >= 0.05 ? '#2ee6a0' : 'var(--tx-2)', marginTop: 2 }}>
                {report.theoreticalBestMs == null ? t('stint.kpi.needPair') : report.potentialGainS >= 0.02
                  ? t('stint.kpi.unlocked', { gain: report.potentialGainS.toFixed(3) })
                  : t('stint.kpi.nearLimit')}
              </div>
            </div>

            <div style={{ padding: '10px 12px', borderRadius: 9, background: 'rgba(255,255,255,0.03)', border: '1px solid var(--line)' }}>
              <div style={{ fontSize: 12, color: 'var(--tx-2)', letterSpacing: '0.1em', fontWeight: 700 }}>
                {t('stint.kpi.consistency')}
              </div>
              <div className="mono" style={{ fontSize: 18, fontWeight: 800, color: 'var(--tx-0)', marginTop: 3 }}>
                {report.stdDevMs != null ? `±${(report.stdDevMs / 1000).toFixed(2)}s` : '—'}
              </div>
              <div style={{ fontSize: 12, color: report.paceTrendS != null && report.paceTrendS < -0.1 ? '#2ee6a0' : report.paceTrendS != null && report.paceTrendS > 0.2 ? '#ffb020' : 'var(--tx-2)', marginTop: 2 }}>
                {report.paceTrendS == null
                  ? t('stint.kpi.need4Laps')
                  : report.paceTrendS <= -0.1
                    ? t('stint.kpi.improving', { delta: fmtSigned(report.paceTrendS, 2) })
                    : report.paceTrendS >= 0.2
                      ? t('stint.kpi.dropoff', { delta: fmtSigned(report.paceTrendS, 2) })
                      : t('stint.kpi.steady', { delta: fmtSigned(report.paceTrendS, 2) })}
              </div>
            </div>

            <div style={{ padding: '10px 12px', borderRadius: 9, background: 'rgba(255,255,255,0.03)', border: '1px solid var(--line)' }}>
              <div style={{ fontSize: 12, color: 'var(--tx-2)', letterSpacing: '0.1em', fontWeight: 700 }}>
                {t('stint.kpi.burnPerLap')}
              </div>
              <div className="mono" style={{ fontSize: 18, fontWeight: 800, color: 'var(--tx-0)', marginTop: 3 }}>
                {report.avgFuelPerLapL != null ? `${report.avgFuelPerLapL.toFixed(2)} L` : '—'}
              </div>
              <div className="mono" style={{ fontSize: 12, color: report.avgVePerLapPct != null ? '#f5b700' : 'var(--tx-2)', marginTop: 2 }}>
                {report.avgVePerLapPct != null
                  ? t('stint.kpi.vePerLap', { ve: report.avgVePerLapPct.toFixed(1) })
                  : report.brakeSpreadM != null
                    ? t('stint.kpi.brakeSpread', { m: report.brakeSpreadM.toFixed(1) })
                    : t('stint.kpi.localAvg')}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ================= 2. 4-AXIS SCORECARD + PACE PROGRESSION ================= */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,290px),1fr))',
          gap: 14,
        }}
      >
        {canScore && (
        <div className="card" style={{ padding: '15px 16px', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ fontSize: 13.5, fontWeight: 700 }}>{t('stint.scorecardTitle')}</div>
            <span className="mono" style={{ fontSize: 12, color: 'var(--tx-2)' }}>
              {t('stint.scorecardTag')}
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {report.axes.map((axis) => {
              const col = TONE_COLOR[axis.tone];
              return (
                <div key={axis.id}>
                  <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 4 }}>
                    <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--tx-0)' }}>
                      {axis.label}
                    </span>
                    <span className="mono" style={{ fontSize: 12, color: 'var(--tx-2)' }}>
                      {axis.detail}{' '}
                      <b style={{ color: col, marginLeft: 6, fontSize: 12.5 }}>{axis.score}</b>
                    </span>
                  </div>
                  <div
                    style={{
                      height: 6,
                      borderRadius: 4,
                      background: 'rgba(255,255,255,0.07)',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        width: `${axis.score}%`,
                        height: '100%',
                        borderRadius: 4,
                        background: col,
                        boxShadow: `0 0 10px ${col}55`,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {report.takeaways.length > 0 && (
            <div
              style={{
                marginTop: 4,
                paddingTop: 10,
                borderTop: '1px solid var(--line)',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <div style={{ fontSize: 12, letterSpacing: '0.12em', color: 'var(--accent)', fontWeight: 800 }}>
                {t('stint.nextFocus')}
              </div>
              {report.takeaways.map((tip, i) => (
                <div key={i} style={{ fontSize: 12, color: 'var(--tx-1)', lineHeight: 1.45, display: 'flex', gap: 7 }}>
                  <span style={{ color: 'var(--accent)', fontWeight: 800 }}>›</span>
                  <span>{tip}</span>
                </div>
              ))}
            </div>
          )}
        </div>)}

        {/* Interactive Lap-by-Lap Pace Strip */}
        <div className="card" style={{ padding: '15px 16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div>
              <div style={{ fontSize: 13.5, fontWeight: 700 }}>{t('stint.progressionTitle')}</div>
              <div style={{ fontSize: 12, color: 'var(--tx-2)', marginTop: 1 }}>
                {refLap && t('stint.progressionSub', { lap: refLap.lapNumber })}
              </div>
            </div>
            <div className="mono" style={{ display: 'flex', gap: 8, fontSize: 12, color: 'var(--tx-2)' }}>
              <span><b style={{ color: REF_COLOR }}>●</b> {t('stint.legendBest')}</span>
              <span><b style={{ color: CMP_COLOR }}>●</b> {t('stint.legendCmp')}</span>
              <span><b style={{ color: '#ff3b46' }}>●</b> {t('stint.legendInv')}</span>
            </div>
          </div>

          {chartStats ? (
            <div
              style={{
                flex: 1,
                minHeight: 158,
                display: 'flex',
                alignItems: 'flex-end',
                gap: 6,
                padding: '14px 8px 4px',
                borderRadius: 9,
                background: 'rgba(0,0,0,0.24)',
                border: '1px solid var(--line)',
                overflowX: 'auto',
              }}
            >
              {chartStats.pts.map((pt) => {
                // Faster laps = taller bar (visually intuitive "higher = stronger pace")
                const clampedMs = Math.max(chartStats.minMs,Math.min(pt.lapTimeMs, chartStats.capMs));
                const closeness = 1 - (clampedMs - chartStats.minMs) / chartStats.spanMs;
                const heightPct = Math.round(24 + closeness * 72);
                const isRef = pt.valid && refLap === session.laps[pt.lapIndex];
                const isCmp = comparing && cmpLap === session.laps[pt.lapIndex];
                const barColor = pt.isBest
                  ? REF_COLOR
                  : isCmp
                    ? CMP_COLOR
                    : !pt.valid
                      ? 'rgba(255, 59, 70, 0.72)'
                      : 'rgba(46, 230, 160, 0.72)';

                return (
                  <button
                    key={pt.lapIndex}
                    type="button"
                    disabled={!pt.valid || isRef}
                    onClick={() => onSelectCompareLapIndex?.(pt.lapIndex)}
                    title={t('stint.lapTooltip', {
                      lap: pt.lapNumber,
                      time: fmtTime(pt.lapTimeMs / 1000),
                      invalid: pt.valid ? '' : t('stint.invalidSuffix'),
                      delta: pt.deltaToBestS != null ? ` (${fmtSigned(pt.deltaToBestS)})` : '',
                    })}
                    style={{
                      flex: '1 1 28px',
                      minWidth: 28,
                      maxWidth: 52,
                      height: '100%',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'flex-end',
                      gap: 4,
                      background: 'none',
                      border: 'none',
                      padding: 0,
                      cursor: onSelectCompareLapIndex && pt.valid && !isRef ? 'pointer' : 'default',
                      color: 'inherit',
                    }}
                  >
                    <span className="mono" style={{ fontSize: 9.5, color: isCmp ? CMP_COLOR : 'var(--tx-2)' }}>
                      {pt.isBest ? 'PB' : pt.deltaToBestS != null
                        ? `+${pt.deltaToBestS.toFixed(1)}` : '—'}
                    </span>
                    <div
                      style={{
                        width: '100%',
                        height: `${heightPct}%`,
                        minHeight: 14,
                        borderRadius: '5px 5px 2px 2px',
                        background: barColor,
                        outline: isCmp ? `2px solid ${CMP_COLOR}` : isRef ? `2px solid ${REF_COLOR}` : 'none',
                        outlineOffset: 1,
                        transition: 'transform .12s',
                      }}
                    />
                    <span className="mono" style={{ fontSize: 12, fontWeight: isRef || isCmp ? 800 : 500, color: isRef ? REF_COLOR : isCmp ? CMP_COLOR : 'var(--tx-2)' }}>
                      L{pt.lapNumber}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div style={{ fontSize: 12.5, color: 'var(--tx-2)', padding: '24px 0', textAlign: 'center' }}>
              {t('stint.needOneFullLap')}
            </div>
          )}
        </div>
      </div>

      {/* ================= 3. TOP 3 CORNERS TO GAIN TIME ================= */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <div>
            <div style={{ fontSize: 14.5, fontWeight: 700 }}>
              {comparing && refLap && cmpLap
                ? session.laps.includes(refLap)
                  ? t('stint.topLossesTitleRef', { cmp: cmpLap.lapNumber, ref: refLap.lapNumber })
                  : t('stint.topLossesTitlePb', { cmp: cmpLap.lapNumber, ref: refLap.lapNumber })
                : t('stint.cornerBreakdownTitle')}
            </div>
            <div style={{ fontSize: 12, color: 'var(--tx-2)' }}>
              {comparing
                ? t('stint.topLossesSubCompare')
                : t('stint.topLossesSubSingle')}
            </div>
          </div>
        </div>

        {comparing && report.topLosses.length > 0 ? (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
              gap: 12,
            }}
          >
            {report.topLosses.map((c, idx) => (
              <CornerFocusCard
                key={c.index}
                corner={c}
                rank={idx + 1}
                onReplay={onJumpToReplayCorner ? () => onJumpToReplayCorner(c.index) : undefined}
                onTraces={onInspectCornerTraces ? () => onInspectCornerTraces(c.apexD) : undefined}
                onHover={onHoverDist}
              />
            ))}
          </div>
        ) : (
          <div className="card" style={{ padding: '16px 18px', fontSize: 13, color: 'var(--tx-1)' }}>
            {comparing
              ? t('stint.matchedAllCorners', {
                  cmp: cmpLap?.lapNumber ?? '',
                  ref: refLap?.lapNumber ?? '',
                })
              : t('stint.pickLapBHint')}
          </div>
        )}

        {/* Corners where Compare Lap actually beat Ref Lap */}
        {comparing && report.topGains.length > 0 && (
          <div
            className="card"
            style={{
              padding: '11px 15px',
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              flexWrap: 'wrap',
              borderColor: 'rgba(46, 230, 160, 0.3)',
              background: 'rgba(46, 230, 160, 0.05)',
            }}
          >
            <span className="mono" style={{ fontSize: 12, fontWeight: 800, color: '#2ee6a0', letterSpacing: '0.1em' }}>
              {t('stint.fastestSectors', { lap: cmpLap?.lapNumber ?? '' })}
            </span>
            {report.topGains.map((c) => (
              <button
                key={c.index}
                type="button"
                className="chip mono"
                onMouseEnter={() => onHoverDist?.(c.apexD)}
                onMouseLeave={() => onHoverDist?.(null)}
                onClick={() => onJumpToReplayCorner?.(c.index)}
                style={{
                  cursor: onJumpToReplayCorner ? 'pointer' : 'default',
                  color: '#2ee6a0',
                  borderColor: 'rgba(46,230,160,0.4)',
                  fontSize: 12,
                }}
              >
                T{c.place?.turn ?? c.index}{c.place && ' · '+c.place.name} {fmtSigned(c.deltaS)} · {c.summary}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* ================= 4. FULL CORNER-BY-CORNER TABLE ================= */}
      {report.corners.length > 0 && (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div
            style={{
              padding: '12px 16px',
              borderBottom: '1px solid var(--line)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <div style={{ fontSize: 13.5, fontWeight: 700 }}>
              {t('stint.allCorners', { count: report.corners.length })}
            </div>
            <span className="mono" style={{ fontSize: 12, color: 'var(--tx-2)' }}>
              {t('stint.syncedReplay')}
            </span>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table
              className="mono"
              style={{
                width: '100%',
                borderCollapse: 'collapse',
                fontSize: 12,
                textAlign: 'left',
              }}
            >
              <thead>
                <tr style={{ color: 'var(--tx-2)', fontSize: 12, letterSpacing: '0.1em', borderBottom: '1px solid var(--line)' }}>
                  <th style={{ padding: '9px 14px' }}>{t('stint.col.corner')}</th>
                  <th style={{ padding: '9px 10px' }}>{t('stint.col.refApex')}</th>
                  <th style={{ padding: '9px 10px' }}>{t('stint.col.brakeDelta')}</th>
                  <th style={{ padding: '9px 10px' }}>{t('stint.col.apexDelta')}</th>
                  <th style={{ padding: '9px 10px' }}>{t('stint.col.exitDelta')}</th>
                  <th style={{ padding: '9px 10px' }}>{t('stint.col.timeDelta')}</th>
                  <th style={{ padding: '9px 10px' }}>{t('stint.col.focus')}</th>
                  <th style={{ padding: '9px 14px', textAlign: 'right' }}>{t('stint.col.inspect')}</th>
                </tr>
              </thead>
              <tbody>
                {report.corners.map((c) => {
                  const fm = FOCUS_META[c.focus];
                  const deltaColor =
                    c.deltaS > 0.02 ? 'var(--bad)' : c.deltaS < -0.02 ? '#2ee6a0' : 'var(--tx-1)';
                  return (
                    <tr
                      key={c.index}
                      onMouseEnter={() => onHoverDist?.(c.apexD)}
                      onMouseLeave={() => onHoverDist?.(null)}
                      style={{ borderBottom: '1px solid var(--line)' }}
                    >
                      <td style={{ padding: '9px 14px', fontWeight: 800, color: 'var(--tx-0)' }}>
                        T{c.place?.turn ?? c.index}{c.place && ' · '+c.place.name}
                      </td>
                      <td style={{ padding: '9px 10px', color: 'var(--tx-1)' }}>
                        {c.refMinSpeedKmh} km/h
                      </td>
                      <td style={{ padding: '9px 10px', color: 'var(--tx-1)' }}>
                        {comparing ? fmtBrakeDelta(c.brakeDiffM, locale) : '—'}
                      </td>
                      <td
                        style={{
                          padding: '9px 10px',
                          color: comparing && c.apexSpeedDeltaKmh < -2 ? 'var(--bad)' : comparing && c.apexSpeedDeltaKmh > 2 ? '#2ee6a0' : 'var(--tx-1)',
                        }}
                      >
                        {comparing ? fmtSpeedDelta(c.apexSpeedDeltaKmh) : '—'}
                      </td>
                      <td
                        style={{
                          padding: '9px 10px',
                          color: comparing && c.exitSpeedDeltaKmh < -2 ? 'var(--bad)' : comparing && c.exitSpeedDeltaKmh > 2 ? '#2ee6a0' : 'var(--tx-1)',
                        }}
                      >
                        {comparing ? fmtSpeedDelta(c.exitSpeedDeltaKmh) : '—'}
                      </td>
                      <td style={{ padding: '9px 10px', fontWeight: 800, color: deltaColor }}>
                        {comparing ? fmtSigned(c.deltaS) : '—'}
                      </td>
                      <td style={{ padding: '9px 10px' }}>
                        <span
                          style={{
                            fontSize: 9.5,
                            fontWeight: 800,
                            letterSpacing: '0.07em',
                            padding: '2px 6px',
                            borderRadius: 4,
                            color: fm.color,
                            background: fm.bg,
                          }}
                        >
                          {comparing ? t(fm.labelKey) : '—'}
                        </span>
                      </td>
                      <td style={{ padding: '9px 14px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                        {onJumpToReplayCorner && (
                          <button
                            type="button"
                            className="btn ghost"
                            onClick={() => onJumpToReplayCorner(c.index)}
                            style={{ padding: '3px 8px', fontSize: 12, marginRight: 6 }}
                          >
                            2D
                          </button>
                        )}
                        {onInspectCornerTraces && (
                          <button
                            type="button"
                            className="btn ghost"
                            onClick={() => onInspectCornerTraces(c.apexD)}
                            style={{ padding: '3px 8px', fontSize: 12 }}
                          >
                            {t('stint.card.traces')}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
