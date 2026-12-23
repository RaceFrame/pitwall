import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { formatSessionTypeLower } from '@pitwall/core';
import { AnalysisDialog } from './AnalysisDialog';
import { ComparisonPanel } from './ComparisonPanel';
import { sameConditions, usableLap, lapStints } from './comparison';
import { buildStintReport } from './stintReport';
import './comparison.css';
import { fmtTime, Icon, useT } from '@pitwall/ui';
import {
  computeDeltaCurve,
  computeTrackDeltaSegments,
  findBestLapIndex,
  summarizeSession,
  hasVirtualEnergyData,
  interpolateSample,
  projectTrackPoints,
  sanitizeLapSamples,
  SIM_BADGE_META,
  type LapSample,
  type RecordedLap,
  type RecordedSession,
  type RecordedSessionSummary,
} from './analysisUtils';
import { SyncChart } from './SyncChart';
import { GhostReplayView } from './GhostReplayView';
import { StintReportView } from './StintReportView';
import {
  CMP_COLOR,
  REF_COLOR,
  TRACK_MAP_H,
  TRACK_MAP_PAD,
  TRACK_MAP_W,
  TrackMapCard,
} from './TrackMapCard';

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

export interface SessionAnalysisViewProps {
  /** Active session to render across the Track Map, lap list, and synced charts. */
  session: RecordedSession;
  /** Optional list of selectable sessions (shown in the left sidebar when `showSessionList` is true). */
  summaries?: readonly RecordedSessionSummary[];
  /** Currently selected session id (highlights the active row in `summaries`). */
  selectedId?: string;
  /** Whether the active session is synthetic demo data. */
  isDemo?: boolean;
  /** Title for the session-list card (defaults to "Recorded Sessions"). */
  sessionsTitle?: string;
  /** Subtitle for the session-list card. */
  sessionsSubtitle?: string;
  /** Show the left-hand session switcher card (defaults to `true` when `summaries` is provided). */
  showSessionList?: boolean;
  /** Called when the user selects another session from `summaries`. */
  onSelectSession?: (id: string) => void;
  /** Called when the user deletes a session row; hide delete button if omitted or demo. */
  onDeleteSession?: (id: string) => void;
  /** Optional Refresh button handler in the session list header. */
  onRefreshSessions?: () => void;
  /** Optional action buttons rendered inside the right-hand session summary header (Export / Share / etc.). */
  headerActions?: ReactNode;
  /** Supply a session picker to keep it and the analysis tabs above the scrollable report. */
  sessionNavigation?: ReactNode;
  sessionTrend?: ReactNode;
  renderCoach?: (replay: (refIndex: number, comparisonIndex: number, corner: number) => void) => ReactNode;
  /** Optional banner rendered above the charts grid (e.g., status toast or shared-link notice). */
  banner?: ReactNode;
  /** Optional hint shown inside TrackMapCard when no world coordinates exist. */
  emptyTrackMapHint?: string;
  /** Optional all-time local PB lap time (ms) on this same sim/track/car combo. */
  comboBestMs?: number | null;
  historicalLap?: RecordedLap;
  historicalDate?: number;
  historicalContext?: RecordedSessionSummary;
  /** Initial analysis tab (`report` by default). */
  defaultView?: 'report' | 'charts' | 'replay';
}

/**
 * 100% Tauri-agnostic post-session telemetry analysis view shared by
 * `apps/desktop` and `apps/web`.
 */
export function SessionAnalysisView({
  session,
  summaries = [],
  selectedId = session.id,
  isDemo = false,
  sessionsTitle,
  sessionsSubtitle,
  showSessionList = summaries.length > 0,
  onSelectSession,
  onDeleteSession,
  onRefreshSessions,
  headerActions,
  sessionNavigation,
  sessionTrend,
  renderCoach,
  banner,
  emptyTrackMapHint,
  comboBestMs = null,
  historicalLap,
  historicalDate,
  historicalContext,
  defaultView = 'report',
}: SessionAnalysisViewProps) {
  const { locale, intlLocale, t } = useT();
  const resolvedSessionsTitle = sessionsTitle ?? t('analysis.sessionsTitle');
  const [localRef, setRefIdx] = useState<number|null>(null);

  const context = useMemo(()=>summarizeSession(session),[session]);
  const stints = useMemo(()=>lapStints(session.laps),[session]);
  const ranked = useMemo(()=>session.laps.map((lap,i)=>({lap,i})).filter(x=>usableLap(x.lap)).sort((a,b)=>a.lap.lapTimeMs-b.lap.lapTimeMs),[session]);
  const usable = useMemo(()=>new Set(ranked.map(x=>x.i)),[ranked]);

  const bestIndex = ranked[0]?.i ?? -1;
  const refIdx = localRef ?? (historicalLap && usableLap(historicalLap) ? -1 : bestIndex);
  const [chosenCmp, setCmpIdx] = useState<number|null>(null);
  const secondIndex = ranked[1]?.i ?? -1;
  const cmpIdx = chosenCmp ?? (refIdx === -1 ? bestIndex : secondIndex);

  const [hoverDist, setHoverDist] = useState<number | null>(null);
  const [seek,setSeek] = useState<{d:number}>();
  function point(d:number | null) {
    if(d==null) return;
    setHoverDist(d);
    if(viewMode==='replay') setSeek({d});
  }
  function inspect(d:number) {
    setHoverDist(d);
    setReplayCornerIdx(null);
    setViewMode('charts');
  }
  function choose(a:number,b:number) {
    setRefIdx(a);
    setCmpIdx(b);
    setReplayCornerIdx(null);
    setHoverDist(null);
    setSeek(undefined);
  }
  const [selectedView, setViewMode] = useState<'report' | 'charts' | 'replay'>(defaultView);
  const viewMode = sessionNavigation && !ranked.length ? 'report' : selectedView;
  const [picking,setPicking]=useState(false);
  const focusArea=useRef<HTMLDivElement>(null);
  const bodyRef=useRef<HTMLDivElement>(null);
  const workspace = Boolean(sessionNavigation);
  const previousView=useRef(viewMode);
  useEffect(()=>{
    if (workspace && bodyRef.current) bodyRef.current.scrollTop=0;
    else if(previousView.current!==viewMode) focusArea.current?.scrollIntoView?.({block:'start'});
    previousView.current=viewMode;
  },[viewMode,session.id,workspace]);
  const [replayCornerIdx, setReplayCornerIdx] = useState<number | null>(null);

  // Re-initialize Ref (A) and Compare (B) laps whenever a different session is loaded.
  useEffect(() => {
    setPicking(false);
    setSeek(undefined);
    setRefIdx(null);
    setCmpIdx(null);
    setHoverDist(null);
    setReplayCornerIdx(null);
  }, [session.id, session.laps]);

  const refLap: RecordedLap | undefined = refIdx === -1
    ? usableLap(historicalLap) ? historicalLap : undefined
    : usable.has(refIdx) ? session.laps[refIdx] : undefined;
  const selectedB = usable.has(cmpIdx) ? session.laps[cmpIdx] : undefined;
  const refContext = refIdx===-1 && historicalContext ? historicalContext : context;
  const blocked = (refContext!==context && !sameConditions(refContext,context)) ||
    refLap?.weather === 'mixed' || refLap?.weather !== selectedB?.weather;
  const refUsable = useMemo(()=>refIdx===-1?usableLap(refLap):usable.has(refIdx),[refIdx,refLap,usable]);
  const reason = !refLap || !selectedB || refLap === selectedB ? 'need'
    : blocked ? 'blocked' : !refUsable || !usable.has(cmpIdx) ? 'need' : null;
  const comparing = reason===null;
  const cmpLap = comparing ? selectedB : undefined;
  const report = useMemo(()=>buildStintReport(session,refLap,cmpLap,locale),[session,refLap,cmpLap,locale]);
  const loss = report.priorityCorner;
  const brakes = useMemo(()=>report.corners.flatMap(c=>c.refBrakeD==null ? [] : [{d:c.refBrakeD,n:c.place?.turn ?? c.index}]),[report]);
  const activeCorner=report.corners.find(c=>hoverDist!=null && hoverDist >= c.jumpD && hoverDist <= c.endD);
  const canUsePrevious=cmpIdx>0 && usable.has(cmpIdx-1) && stints[cmpIdx-1]===stints[cmpIdx];

  const refSamples = useMemo(() => (refLap ? sanitizeLapSamples(refLap.samples) : []), [refLap]);
  const cmpSamples = useMemo(() => (cmpLap ? sanitizeLapSamples(cmpLap.samples) : []), [cmpLap]);

  const deltaCurve = useMemo(
    () => (refLap && cmpLap && comparing ? computeDeltaCurve(refLap, cmpLap, 200) : []),
    [refLap, cmpLap, comparing],
  );

  const singleTrackPoints = useMemo(
    () => projectTrackPoints(
      refSamples.length ? refSamples : sanitizeLapSamples(session.laps[findBestLapIndex(session.laps)]?.samples ?? []),
      TRACK_MAP_W, TRACK_MAP_H, TRACK_MAP_PAD),
    [refSamples,session.laps],
  );

  const trackDeltaMap = useMemo(
    () =>
      comparing
        ? computeTrackDeltaSegments(
            refSamples,
            cmpSamples,
            TRACK_MAP_W,
            TRACK_MAP_H,
            TRACK_MAP_PAD,
            150,
          )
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
    () => hasVirtualEnergyData(refSamples) || (comparing && hasVirtualEnergyData(cmpSamples)),
    [refSamples, cmpSamples, comparing],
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
    () => (hoverDist !== null && refSamples.length && hoverDist>=refSamples[0].d && hoverDist<=refSamples[refSamples.length-1].d ? interpolateSample(refSamples, hoverDist) : null),
    [hoverDist, refSamples],
  );
  const hoverCmp = useMemo(
    () => (hoverDist !== null && cmpSamples.length && hoverDist>=cmpSamples[0].d && hoverDist<=cmpSamples[cmpSamples.length-1].d ? interpolateSample(cmpSamples, hoverDist) : null),
    [hoverDist, cmpSamples],
  );

  const simMeta = SIM_BADGE_META[session.source];
  const lapTimeDiffS = refLap && cmpLap ? (cmpLap.lapTimeMs - refLap.lapTimeMs) / 1000 : 0;

  const lapList = (!workspace || picking) && (
    <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
      <div style={{ padding: '14px 14px 10px', borderBottom: '1px solid var(--line)' }}>
        {!sessionNavigation && (
          <div style={{ fontSize: 14, fontWeight: 700 }}>{t('analysis.lapsTitle')}</div>
        )}
        <div style={{ fontSize: 12.5, color: 'var(--tx-2)' }}>
          {t(sessionNavigation ? 'local.pair' : 'analysis.lapsSub')}
        </div>
        <div className="pair-buttons">
          <button
            className="btn ghost"
            disabled={!ranked.length}
            onClick={() => choose(bestIndex, cmpIdx === bestIndex ? secondIndex : cmpIdx)}
          >
            {t('local.best')}
          </button>
          <button
            className="btn ghost"
            disabled={!canUsePrevious}
            onClick={() => choose(cmpIdx - 1, cmpIdx)}
          >
            {t('local.previous')}
          </button>
        </div>
        {historicalLap && (
          <button
            className="btn ghost"
            style={{ marginTop: 8, fontSize: 12 }}
            aria-pressed={refIdx === -1}
            onClick={() => choose(-1, bestIndex)}
          >
            {refIdx === -1 ? t('analysis.pbActive') : t('analysis.usePb')} ·{' '}
            {historicalDate && new Date(historicalDate).toLocaleDateString(intlLocale)}
          </button>
        )}
      </div>
      <div
        style={{
          padding: '6px 10px 10px',
          display: 'flex',
          flexDirection: 'column',
          gap: 4,
          maxHeight: 280,
          overflowY: 'auto',
        }}
      >
        {session.laps.map((lap, idx) => {
          const isRef = idx === refIdx;
          const isCmp = idx === cmpIdx;
          const bestMs = refLap?.lapTimeMs ?? lap.lapTimeMs;
          const diff = (lap.lapTimeMs - bestMs) / 1000;
          return (
            <div
              key={idx}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '7px 8px',
                borderRadius: 7,
                background: isRef || isCmp ? 'rgba(255,255,255,0.04)' : 'transparent',
                border: `1px solid ${
                  isRef ? 'rgba(0,229,255,0.35)' : isCmp ? 'rgba(245,183,0,0.35)' : 'transparent'
                }`,
              }}
            >
              <span className="mono" style={{ fontSize: 12.5, color: 'var(--tx-2)', width: 28 }}>
                L{lap.lapNumber}
              </span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div
                  className="mono"
                  style={{
                    fontSize: 13,
                    fontWeight: 700,
                    color: usable.has(idx) ? 'var(--tx-0)' : 'var(--bad)',
                  }}
                >
                  {fmtTime(lap.lapTimeMs / 1000)}
                </div>
                <div className="mono" style={{ fontSize: 12.5, color: 'var(--tx-2)' }}>
                  <div title={t('local.stintInfo')}>
                    {t('local.stint', { n: stints[idx] })} · {t(`local.${lap.weather ?? 'unknown'}`)}
                  </div>
                  {lap.fuelUsedL.toFixed(1)}L · {Math.round(lap.maxSpeedKmh)} km/h{' '}
                  {!usable.has(idx) && lap.valid && `· ${t('quality.excluded')}`}
                  {!lap.valid && ` · ${t('analysis.off')}`}
                  {idx !== refIdx &&
                    usable.has(idx) &&
                    refUsable &&
                    lap.weather === refLap?.weather &&
                    lap.weather !== 'mixed' &&
                    ` · ${fmtDelta(diff)}`}
                </div>
              </div>
              <button
                className="chip"
                disabled={!usable.has(idx)}
                aria-label={t('local.choice', { side: 'A', lap: lap.lapNumber })}
                aria-pressed={isRef}
                onClick={() =>
                  choose(
                    idx,
                    idx === cmpIdx
                      ? refIdx === -1
                        ? idx === bestIndex
                          ? secondIndex
                          : bestIndex
                        : refIdx
                      : cmpIdx,
                  )
                }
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
                disabled={!usable.has(idx) || (idx === refIdx && cmpIdx < 0)}
                aria-label={t('local.choice', { side: 'B', lap: lap.lapNumber })}
                aria-pressed={isCmp}
                onClick={() => choose(idx === refIdx ? cmpIdx : refIdx, idx)}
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
  );
  function replayCorner(index: number) {
    setSeek(undefined);
    setReplayCornerIdx(index);
    setViewMode('replay');
  }
  const panel = !ranked.length ? (
    <section className="card pair-panel" role="status">
      {t('analysis.noValid')}
    </section>
  ) : (
    <ComparisonPanel
      isDemo={isDemo}
      a={refLap}
      b={selectedB}
      reference={refContext}
      cmp={context}
      loss={loss}
      reason={reason}
      inspect={inspect}
      compact={workspace}
      single={ranked.length === 1 && !historicalLap}
      replay={replayCorner}
    />
  );
  const controls = sessionNavigation && (
    <div className="pair-controls">
      {sessionNavigation}
      <div className="pair-tabs">
        <div className="pair-modes">
          {(['report', 'charts', 'replay'] as const).map((mode) => (
            <button
              type="button"
              key={mode}
              aria-pressed={mode === viewMode}
              disabled={mode !== 'report' && !refLap}
              onClick={() => {
                if (mode === 'replay') {
                  setReplayCornerIdx(null);
                  setSeek(hoverDist == null ? undefined : { d: hoverDist });
                }
                setViewMode(mode);
                if (bodyRef.current) bodyRef.current.scrollTop = 0;
              }}
            >
              <Icon name={mode === 'report' ? 'flag' : mode === 'charts' ? 'inputs' : 'play'} size={16} />
              {t(`analysis.tab.${mode}`)}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="pair-edit"
          aria-haspopup="dialog"
          aria-label={t('analysis.compare')}
          title={t('analysis.compare')}
          onClick={() => setPicking(true)}
        >
          {refLap ? (
            <>
              <b>A</b>{' '}
              {refIdx === -1
                ? t('analysis.pbLapLabel', { lap: refLap.lapNumber })
                : t('ref.lap', { n: refLap.lapNumber })}{' '}
              <span className="mono">{fmtTime(refLap.lapTimeMs / 1000)}</span>
            </>
          ) : (
            t('analysis.lapsTitle')
          )}
          {selectedB && (
            <>
              <b>B</b> {t('ref.lap', { n: selectedB.lapNumber })}{' '}
              <span className="mono">{fmtTime(selectedB.lapTimeMs / 1000)}</span>
            </>
          )}
          {comparing && (
            <strong className="mono" style={{ color: lapTimeDiffS < 0 ? 'var(--good)' : 'var(--warn)' }}>
              {fmtDelta(lapTimeDiffS)}
            </strong>
          )}
          <Icon name="chevronD" size={15} />
        </button>
        {picking && (
          <AnalysisDialog title={t('analysis.compare')} onClose={() => setPicking(false)}>
            {lapList}
            <button type="button" className="btn primary pair-done" onClick={() => setPicking(false)}>
              {t('analysis.done')}
            </button>
          </AnalysisDialog>
        )}
      </div>
    </div>
  );
  return (
    <div className={'pair-view' + (sessionNavigation ? ' pair-workspace' : '')} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {controls}
      {banner}

      <div ref={bodyRef} className={'pair-grid pair-'+viewMode}
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(280px, 324px) minmax(0, 1fr)',
          gap: 18,
          alignItems: 'start',
        }}
      >
        {/* ================= LEFT: SESSIONS, TRACK MAP & LAPS ================= */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0 }}>
          {showSessionList && summaries.length > 0 && (
            <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  padding: '14px 14px 12px',
                  borderBottom: '1px solid var(--line)',
                }}
              >
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700 }}>{resolvedSessionsTitle}</div>
                  <div style={{ fontSize: 12.5, color: 'var(--tx-2)' }}>
                    {sessionsSubtitle ??
                      (isDemo
                        ? t('analysis.sampleSubtitle')
                        : t('analysis.savedCount', { count: summaries.length }))}
                  </div>
                </div>
                {onRefreshSessions && (
                  <button
                    className="btn ghost"
                    style={{ marginLeft: 'auto', padding: '5px 9px', fontSize: 12.5 }}
                    onClick={onRefreshSessions}
                  >
                    {t('common.refresh')}
                  </button>
                )}
              </div>
              <div style={{ maxHeight: 215, overflowY: 'auto' }}>
                {summaries.map((s) => {
                  const active = s.id === selectedId;
                  const badge = SIM_BADGE_META[s.source];
                  const canDelete = Boolean(onDeleteSession && !isDemo && s.id !== 'demo_lmu_lemans');
                  return (
                    <div
                      key={s.id}
                      onClick={() => onSelectSession?.(s.id)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                        padding: '10px 14px',
                        cursor: onSelectSession ? 'pointer' : 'default',
                        borderBottom: '1px solid var(--line)',
                        background: active ? 'rgba(0,229,255,0.08)' : 'transparent',
                      }}
                    >
                      <div
                        className="sim-badge"
                        style={{
                          width: 30,
                          height: 30,
                          flex: '0 0 30px',
                          borderRadius: 8,
                          display: 'grid',
                          placeItems: 'center',
                          fontWeight: 800,
                          fontSize: 12.5,
                          background: badge?.bg ?? 'var(--bg-3)',
                          color: badge?.color ?? 'var(--tx-1)',
                        }}
                      >
                        {badge?.short ?? s.source.toUpperCase()}
                      </div>
                      <button type="button" className="pair-record" aria-pressed={active} style={{ flex: 1, minWidth: 0 }}>
                        <div
                          style={{
                            fontSize: 13,
                            fontWeight: 600,
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {s.trackName}
                        </div>
                        <div
                          style={{
                            fontSize: 12.5,
                            color: 'var(--tx-2)',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {s.carName} · {s.lapCount}{' '}
                          {s.lapCount === 1 ? t('common.lap') : t('common.laps')} ·{' '}
                          {formatSessionTypeLower(s.sessionType,locale)}
                        </div>
                        <div>{new Date(s.startedAtMs).toLocaleString(intlLocale,{dateStyle:'short',timeStyle:'short'})} · {t(`local.${s.weather ?? 'unknown'}`)}</div>
                      </button>
                      {canDelete && (
                        <button
                          className="btn ghost"
                          title={t('analysis.deleteSession')}
                          style={{ padding: 5 }}
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteSession?.(s.id);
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
          )}

          {/* Interactive Track Map with Delta Heatmap */}
          {(!workspace || viewMode !== 'replay') && <TrackMapCard
            comparing={comparing}
            singlePoints={singleTrackPoints}
            deltaMap={trackDeltaMap}
            hoverDist={hoverDist}
            onHover={point}
            markers={brakes}
            emptyHint={emptyTrackMapHint}
          />}

          {!sessionNavigation && lapList}
        </div>

        {/* ================= RIGHT: SYNCHRONIZED CHARTS ================= */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0 }}>
          {/* Session & comparison summary header */}
          {!sessionNavigation && <div
            className="card"
            style={{
              padding: '14px 18px',
              display: 'flex',
              alignItems: 'center',
              gap: 16,
              flexWrap: 'wrap',
            }}
          >
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 18, fontWeight: 700 }}>{session.carName}</span>
                {simMeta && (
                  <span
                    className="chip"
                    style={{ color: simMeta.color, borderColor: simMeta.bg, background: simMeta.bg }}
                  >
                    {simMeta.short}
                  </span>
                )}
                {isDemo && <span className="chip">{t('analysis.demoData')}</span>}
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--tx-2)', marginTop: 2 }}>
                {session.trackName} ·{' '}
                {t('analysis.trackAirTemps', {
                  track: Math.round(session.trackTempC),
                  air: Math.round(session.airTempC),
                })}
              </div>
            </div>

            <div
              style={{
                marginLeft: 'auto',
                display: 'flex',
                gap: 18,
                alignItems: 'center',
                flexWrap: 'wrap',
              }}
            >
              {refLap && (
                <div>
                  <div
                    style={{
                      fontSize: 12.5,
                      letterSpacing: '0.12em',
                      color: REF_COLOR,
                      fontWeight: 700,
                    }}
                  >
                    {refIdx === -1
                      ? t('analysis.pbLapLabel', { lap: refLap.lapNumber })
                      : t('analysis.refLapLabel', { lap: refLap.lapNumber })}
                  </div>
                  <div className="mono" style={{ fontSize: 17, fontWeight: 800 }}>
                    {fmtTime(refLap.lapTimeMs / 1000)}
                  </div>
                </div>
              )}
              {cmpLap && comparing && (
                <div>
                  <div
                    style={{
                      fontSize: 12.5,
                      letterSpacing: '0.12em',
                      color: CMP_COLOR,
                      fontWeight: 700,
                    }}
                  >
                    {t('analysis.cmpLapLabel', { lap: cmpLap.lapNumber })}
                  </div>
                  <div className="mono" style={{ fontSize: 17, fontWeight: 800 }}>
                    {fmtTime(cmpLap.lapTimeMs / 1000)}{' '}
                    <span
                      style={{
                        fontSize: 12.5,
                        color: lapTimeDiffS < 0 ? 'var(--good)' : 'var(--bad)',
                      }}
                    >
                      {fmtDelta(lapTimeDiffS)}
                    </span>
                  </div>
                </div>
              )}
              {headerActions && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>{headerActions}</div>
              )}

              {/* View switcher: Post-Session Report | Synchronized Telemetry Charts | Top-Down 2D Ghost Replay */}
              <div
                style={{
                  display: 'inline-flex',
                  background: 'var(--bg-3)',
                  border: '1px solid var(--line)',
                  borderRadius: 8,
                  padding: 3,
                  gap: 2,
                }}
              >
                <button
                  onClick={() => setViewMode('report')}
                  style={{
                    padding: '4px 10px',
                    borderRadius: 6,
                    fontSize: 12.5,
                    fontWeight: 700,
                    background: viewMode === 'report' ? 'var(--accent)' : 'transparent',
                    color: viewMode === 'report' ? '#04141a' : 'var(--tx-1)',
                  }}
                >
                  {t('analysis.tab.report')}
                </button>
                <button
                  onClick={() => setViewMode('charts')}
                  style={{
                    padding: '4px 10px',
                    borderRadius: 6,
                    fontSize: 12.5,
                    fontWeight: 700,
                    background: viewMode === 'charts' ? 'var(--accent)' : 'transparent',
                    color: viewMode === 'charts' ? '#04141a' : 'var(--tx-1)',
                  }}
                >
                  {t('analysis.tab.charts')}
                </button>
                <button
                  onClick={() => {
                    setReplayCornerIdx(null);
                    setSeek(hoverDist==null?undefined:{d:hoverDist});
                    setViewMode('replay');
                  }}
                  style={{
                    padding: '4px 10px',
                    borderRadius: 6,
                    fontSize: 12.5,
                    fontWeight: 700,
                    background: viewMode === 'replay' ? '#2ee6a0' : 'transparent',
                    color: viewMode === 'replay' ? '#04141a' : 'var(--tx-1)',
                  }}
                >
                  {t('analysis.tab.replay')}
                </button>
              </div>
            </div>
          </div>}

          {(!sessionNavigation || viewMode==='report' || reason) && <div ref={focusArea} className="pair-focus">
          {viewMode==='report' || (sessionNavigation && reason) ? panel : <details className="pair-coach">
            <summary>{reason?t(`local.${reason}`):t('local.pair')}</summary>
            {panel}
          </details>}
          </div>}
          {viewMode !== 'report' && (!sessionNavigation || viewMode!=='replay') && refLap && <div className="pair-scrub">
            <label>{t('local.position')} <b className="mono">{hoverDist==null?'—':(hoverDist*100).toFixed(1)+'%'}</b>
              <input aria-label={t('local.position')} type="range" min="0" max="10000" value={Math.round((hoverDist ?? 0)*10000)} onChange={e=>point(e.target.valueAsNumber/10000)}/>
            </label>
            <div className="pair-buttons">{t('local.brake')}
              {report.corners.map(c=><button key={c.index} className="chip" aria-pressed={activeCorner===c} onClick={()=>point(c.refBrakeD ?? c.apexD)}>T{c.place?.turn ?? c.index}{c.place && ' · '+c.place.name}</button>)}
              {activeCorner && [activeCorner.refBrakeD,activeCorner.cmpBrakeD].map((d,i)=>d!=null && <button key={i} className="chip" onClick={()=>point(d)}>{i===0?'A':'B'} · {(d*100).toFixed(2)}%</button>)}
            </div>
            {activeCorner && comparing && <div className="pair-segment mono">
              <strong>T{activeCorner.place?.turn ?? activeCorner.index}{activeCorner.place && ' · '+activeCorner.place.name} · Δ {fmtDelta(activeCorner.deltaS)}</strong>
              <span>{t('local.minSpeed')} {activeCorner.refMinSpeedKmh} / {activeCorner.cmpMinSpeedKmh} km/h</span>
              <span>{t('local.peakBrake')} {activeCorner.refBrakePct} / {activeCorner.cmpBrakePct} %</span>
              <span>{t('local.exitGas')} {activeCorner.refThrottlePct} / {activeCorner.cmpThrottlePct} %</span>
            </div>}
          </div>}
          {viewMode==='report' && renderCoach && <details className="pair-coach">
            <summary>{t(sessionNavigation?'analysis.coach':'local.goal')}</summary>
            {renderCoach((ref,cmp,corner)=>{
              choose(ref,cmp);
              setReplayCornerIdx(corner);
              setViewMode('replay');
            })}
          </details>}
          {viewMode==='report' && sessionTrend}
          {viewMode === 'report' || (sessionNavigation && !refLap) ? (
            <StintReportView
              report={report}
              session={session}
              refLap={refLap}
              cmpLap={cmpLap}
              comparing={comparing}
              comboBestMs={isDemo ? null : comboBestMs}
              onSelectCompareLapIndex={(idx) => {
                if (idx !== refIdx && usable.has(idx)) choose(refIdx,idx);
              }}
              onJumpToReplayCorner={replayCorner}
              onInspectCornerTraces={inspect}
              onHoverDist={point}
            />
          ) : viewMode === 'replay' && refLap ? (
            <GhostReplayView key={session.id}
              places={report.corners.map(c=>c.place)}
              refLap={refLap}
              cmpLap={cmpLap}
              comparing={comparing}
              refSamples={refSamples}
              cmpSamples={cmpSamples}
              initialCornerIndex={replayCornerIdx}
              seek={seek}
              onDistance={setHoverDist}
            />
          ) : (
            <>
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
                {hasVe && hoverRef.ve != null && (
                  <span>
                    VE <b style={{ color: '#f5b700' }}>{hoverRef.ve.toFixed(1)}%</b>
                    {comparing && hoverCmp?.ve != null && ` / ${hoverCmp.ve.toFixed(1)}%`}
                  </span>
                )}
              </>
            ) : (
              <span style={{ color: 'var(--tx-2)' }}>
                {t('analysis.crosshairHint')}
              </span>
            )}
          </div>

          {/* 1. Time Delta chart (only when comparing two distinct laps) */}
          {comparing && deltaCurve.length > 1 && (
            <SyncChart
              title={t('analysis.chart.deltaTitle')}
              unit={t('analysis.chart.deltaUnit')}
              height={96}
              hoverDist={hoverDist}
              onHover={point}
              markers={brakes}
              rightTag={`±${maxAbsDelta.toFixed(2)}s`}
            >
              {({ w, h, xOf }) => {
                const midY = h / 2;
                const yOf = (ds: number) => midY - (ds / maxAbsDelta) * (h * 0.44);
                const dPath = deltaCurve
                  .map(
                    (p, i) =>
                      `${i === 0 ? 'M' : 'L'}${xOf(p.d).toFixed(1)},${yOf(p.deltaS).toFixed(1)}`,
                  )
                  .join(' ');
                return (
                  <>
                    <line
                      x1={0}
                      x2={w}
                      y1={midY}
                      y2={midY}
                      stroke="rgba(255,255,255,0.25)"
                      strokeWidth={1}
                    />
                    <path
                      d={dPath}
                      fill="none"
                      stroke={lapTimeDiffS < 0 ? 'var(--good)' : CMP_COLOR}
                      strokeWidth={2}
                    />
                  </>
                );
              }}
            </SyncChart>
          )}

          {/* 2. Speed trace */}
          {refLap && (
            <SyncChart
              title={t('analysis.chart.speedTitle')}
              unit="km/h"
              height={128}
              hoverDist={hoverDist}
              onHover={point}
              markers={brakes}
              rightTag={`0 – ${maxSpeedScale} km/h`}
            >
              {({ h, xOf }) => {
                const yOf = (s: LapSample) => h - (s.spd / maxSpeedScale) * (h - 8) - 4;
                return (
                  <>
                    <path
                      d={buildPath(refSamples, xOf, yOf)}
                      fill="none"
                      stroke={REF_COLOR}
                      strokeWidth={2}
                    />
                    {comparing && cmpSamples.length > 1 && (
                      <path
                        d={buildPath(cmpSamples, xOf, yOf)}
                        fill="none"
                        stroke={CMP_COLOR}
                        strokeWidth={1.8}
                        strokeDasharray="5 3"
                      />
                    )}
                  </>
                );
              }}
            </SyncChart>
          )}

          {/* 3. Throttle & Brake */}
          {refLap && (
            <SyncChart
              title={t('analysis.chart.pedalsTitle')}
              unit="0–100%"
              height={110}
              hoverDist={hoverDist}
              onHover={point}
              markers={brakes}
              rightTag={t('analysis.chart.pedalsLegend')}
            >
              {({ h, xOf }) => {
                const yThr = (s: LapSample) => h - s.thr * (h - 8) - 4;
                const yBrk = (s: LapSample) => h - s.brk * (h - 8) - 4;
                return (
                  <>
                    <path
                      d={buildPath(refSamples, xOf, yThr)}
                      fill="none"
                      stroke="#2ee6a0"
                      strokeWidth={1.8}
                    />
                    <path
                      d={buildPath(refSamples, xOf, yBrk)}
                      fill="none"
                      stroke="#ff3b46"
                      strokeWidth={1.8}
                    />
                    {comparing && cmpSamples.length > 1 && (
                      <>
                        <path
                          d={buildPath(cmpSamples, xOf, yThr)}
                          fill="none"
                          stroke="#2ee6a0"
                          strokeOpacity={0.65}
                          strokeWidth={1.5}
                          strokeDasharray="4 3"
                        />
                        <path
                          d={buildPath(cmpSamples, xOf, yBrk)}
                          fill="none"
                          stroke="#ff3b46"
                          strokeOpacity={0.65}
                          strokeWidth={1.5}
                          strokeDasharray="4 3"
                        />
                      </>
                    )}
                  </>
                );
              }}
            </SyncChart>
          )}

          {/* 4. Steering & LMU Virtual Energy / Tyre Temp */}
          {refLap && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,320px),1fr))',
                gap: 14,
              }}
            >
              <SyncChart
                title={t('analysis.chart.steeringTitle')}
                unit={t('analysis.chart.steeringUnit')}
                height={96}
                hoverDist={hoverDist}
                onHover={point}
              markers={brakes}
                rightTag="±180°"
              >
                {({ w, h, xOf }) => {
                  const midY = h / 2;
                  const yOf = (s: LapSample) =>
                    midY - Math.max(-1, Math.min(1, s.steer / 180)) * (h * 0.44);
                  return (
                    <>
                      <line
                        x1={0}
                        x2={w}
                        y1={midY}
                        y2={midY}
                        stroke="rgba(255,255,255,0.18)"
                        strokeWidth={1}
                      />
                      <path
                        d={buildPath(refSamples, xOf, yOf)}
                        fill="none"
                        stroke={REF_COLOR}
                        strokeWidth={1.8}
                      />
                      {comparing && cmpSamples.length > 1 && (
                        <path
                          d={buildPath(cmpSamples, xOf, yOf)}
                          fill="none"
                          stroke={CMP_COLOR}
                          strokeWidth={1.5}
                          strokeDasharray="4 3"
                        />
                      )}
                    </>
                  );
                }}
              </SyncChart>

              <SyncChart
                title={
                  hasVe
                    ? hasSoc
                      ? t('analysis.chart.veSocTitle')
                      : t('analysis.chart.veTitle')
                    : t('analysis.chart.avgTyreTempTitle')
                }
                unit={hasVe ? '%' : '°C'}
                height={96}
                hoverDist={hoverDist}
                onHover={point}
              markers={brakes}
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
                        <path
                          d={buildPath(refSamples, xOf, yVe)}
                          fill="none"
                          stroke="#f5b700"
                          strokeWidth={1.9}
                        />
                        <path
                          d={buildPath(refSamples, xOf, ySoc)}
                          fill="none"
                          stroke={REF_COLOR}
                          strokeWidth={1.6}
                        />
                        {comparing && cmpSamples.length > 1 && (
                          <>
                            <path
                              d={buildPath(cmpSamples, xOf, yVe)}
                              fill="none"
                              stroke="#f5b700"
                              strokeOpacity={0.6}
                              strokeWidth={1.4}
                              strokeDasharray="4 3"
                            />
                            <path
                              d={buildPath(cmpSamples, xOf, ySoc)}
                              fill="none"
                              stroke={REF_COLOR}
                              strokeOpacity={0.6}
                              strokeWidth={1.4}
                              strokeDasharray="4 3"
                            />
                          </>
                        )}
                      </>
                    );
                  }
                  if (hasVe) {
                    const span = Math.max(0.1, veRange.max - veRange.min);
                    const yVe = (s: LapSample) =>
                      h -
                      Math.max(0, Math.min(1, ((s.ve ?? veRange.min) - veRange.min) / span)) *
                        (h - 8) -
                      4;
                    return (
                      <>
                        <path
                          d={buildPath(refSamples, xOf, yVe)}
                          fill="none"
                          stroke={REF_COLOR}
                          strokeWidth={1.9}
                        />
                        {comparing && cmpSamples.length > 1 && (
                          <path
                            d={buildPath(cmpSamples, xOf, yVe)}
                            fill="none"
                            stroke={CMP_COLOR}
                            strokeWidth={1.6}
                            strokeDasharray="4 3"
                          />
                        )}
                      </>
                    );
                  }
                  const avgT = (s: LapSample) => (s.tFl + s.tFr + s.tRl + s.tRr) / 4;
                  const yT = (s: LapSample) =>
                    h - Math.max(0, Math.min(1, (avgT(s) - 60) / 60)) * (h - 8) - 4;
                  return (
                    <>
                      <path
                        d={buildPath(refSamples, xOf, yT)}
                        fill="none"
                        stroke={REF_COLOR}
                        strokeWidth={1.8}
                      />
                      {comparing && cmpSamples.length > 1 && (
                        <path
                          d={buildPath(cmpSamples, xOf, yT)}
                          fill="none"
                          stroke={CMP_COLOR}
                          strokeWidth={1.5}
                          strokeDasharray="4 3"
                        />
                      )}
                    </>
                  );
                }}
              </SyncChart>
            </div>
          )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
