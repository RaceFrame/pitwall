/* ============================================================
   PITWALL — Desktop Post-session Telemetry Analysis Wrapper.
   Connects the shared @pitwall/analysis view to local Tauri
   session storage, with explicit opt-in JSON export & cloud
   link sharing (/s/:id).
   ============================================================ */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useT } from '@pitwall/ui';
import { DailyRaces, type Plan } from './DailyRaces';
import { useTelemetryStore } from '../store/telemetry';
import { ReferencePicker } from './ReferencePicker';
import { clearDeletedReference } from './referenceChoice';
import { CoachCard } from './CoachCard';
import { DriverProfile } from './DriverProfile';
import { comboHistory, comboKey, personalLap } from './driverMetrics';
import { invoke } from '@tauri-apps/api/core';
import {
  downloadSessionJson,
  generateDemoSession,
  getShareConfigFromEnv,
  SessionAnalysisView,
  summarizeSession,
  uploadSharedSession,
  type RecordedSession,
  type RecordedSessionSummary,
} from '@pitwall/analysis';

const isTauri = () =>
  typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

type ShareNotice = {
  tone: 'ok' | 'info' | 'err';
  text: string;
  url?: string;
};

export function Analysis({
  initialSessionId,
  profile = false,
  race = false,
  onAnalyze,
}: {
  initialSessionId?: string;
  profile?: boolean;
  race?: boolean;
  onAnalyze?: () => void;
}) {
  const { t } = useT();
  const request = useRef(0);
  const [plan, setPlan] = useState<Plan | null>(null);
  const demoSession = useMemo(() => generateDemoSession(), []);
  const demoSummary = useMemo<RecordedSessionSummary>(
    () => summarizeSession(demoSession),
    [demoSession],
  );
  const shareConfig = useMemo(() => getShareConfigFromEnv(), []);

  const [summaries, setSummaries] = useState<RecordedSessionSummary[]>([
    demoSummary,
  ]);
  const [selectedId, setSelectedId] = useState<string>(demoSummary.id);
  const [session, setSession] = useState<RecordedSession>(demoSession);
  const [isDemo, setIsDemo] = useState<boolean>(true);
  const [sharing, setSharing] = useState<boolean>(false);
  const [notice, setNotice] = useState<ShareNotice | null>(null);

  const selectSession = useCallback(
    async (id: string) => {
      const token = ++request.current;
      setNotice(null);
      if (id === demoSession.id || !isTauri()) {
        setSelectedId(id);
        setSession(demoSession);
        setIsDemo(true);
        return;
      }
      try {
        const loaded = await invoke<RecordedSession>('load_session', { id });
        if (token !== request.current) return;
        setSelectedId(id);
        setSession(loaded);
        setIsDemo(false);
      } catch (err) {
        if (token === request.current)
          setNotice({ tone: 'err', text: t('analysis.loadError') });
        console.error('load_session failed', err);
      }
    },
    [demoSession, t],
  );

  const refreshSessions = useCallback(
    async (currentId?: string) => {
      const token = ++request.current;
      if (!isTauri()) {
        setSummaries([demoSummary]);
        return;
      }
      try {
        const list = await invoke<RecordedSessionSummary[]>('list_sessions');
        if (token !== request.current) return;
        if (list.length > 0) {
          setSummaries(list);
          await selectSession(
            list.find((s) => s.id === currentId)?.id ?? list[0].id,
          );
        } else {
          setSummaries([demoSummary]);
          setSession(demoSession);
          setIsDemo(true);
          setSelectedId(demoSummary.id);
        }
      } catch (err) {
        console.error('list_sessions failed', err);
      }
    },
    [demoSession, demoSummary, selectSession],
  );

  useEffect(() => {
    void refreshSessions(initialSessionId);
  }, [refreshSessions, initialSessionId]);

  // A new stint can append laps to the same recording. Refresh even if the ID is unchanged.
  const drivingLmu = useTelemetryStore(
    (s) => s.source === 'lmu' && s.status === 'driving',
  );
  const wasDriving = useRef(drivingLmu);
  useEffect(() => {
    const returned = wasDriving.current && !drivingLmu;
    wasDriving.current = drivingLmu;
    if (returned && !race && useTelemetryStore.getState().source === 'lmu') {
      void refreshSessions();
    }
  }, [drivingLmu, race, refreshSessions]);

  const lmuSessions = useMemo(
    () => summaries.filter((s) => s.source === 'lmu'),
    [summaries],
  );
  useEffect(() => {
    if (race && session.source !== 'lmu' && lmuSessions.length) {
      void selectSession(lmuSessions[0].id);
    }
  }, [race, session.source, lmuSessions, selectSession]);

  const handleDelete = async (id: string) => {
    if (!isTauri() || id === demoSession.id) return;
    try {
      await invoke('delete_session', { id });
      const row = summaries.find(s => s.id === id);
      if (row) clearDeletedReference(row);
      await refreshSessions(selectedId);
    } catch (err) {
      console.error('delete_session failed', err);
    }
  };

  const { history, times, pb } = useMemo(
    () => comboHistory(session, summaries),
    [session, summaries],
  );
  const comboBestMs = pb?.referenceLapMs ?? null;
  const activePlan = race && plan?.sessionId === session.id ? plan : null;
  const [ghost, setGhost] = useState<{
    row: RecordedSessionSummary;
    lap?: RecordedSession['laps'][number];
  }>();
  useEffect(() => {
    if (!pb || pb.id === session.id || isDemo || profile || race) return;
    let cancelled = false;
    void invoke<RecordedSession>('load_session', { id: pb.id })
      .then((record) => {
        if (cancelled) return;
        const lap =
          comboKey(record) === comboKey(session)
            ? personalLap(record)
            : undefined;
        setGhost({
          row: pb,
          lap: lap?.lapTimeMs === pb.referenceLapMs ? lap : undefined,
        });
      })
      .catch(() => {
        if (!cancelled) setGhost({ row: pb });
      });
    return () => {
      cancelled = true;
    };
  }, [pb, session, isDemo, profile, race]);
  const external = pb && pb.id !== session.id && !isDemo;
  const reference = external && ghost?.row === pb ? ghost.lap : undefined;

  const handleExport = () => {
    downloadSessionJson(session);
    setNotice({
      tone: 'ok',
      text: t('analysis.exportNotice'),
    });
  };

  const handleShare = async () => {
    if (!shareConfig) {
      setNotice({
        tone: 'info',
        text: t('analysis.shareNotConfigured'),
      });
      return;
    }

    setSharing(true);
    setNotice(null);
    try {
      const receipt = await uploadSharedSession(session, {
        ...shareConfig,
        indexLaps: true,
      });
      let copied = false;
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(receipt.shareUrl);
          copied = true;
        } catch {
          copied = false;
        }
      }
      setNotice({
        tone: 'ok',
        text: copied
          ? t('analysis.shareCopied')
          : t('analysis.shareCreated'),
        url: receipt.shareUrl,
      });
    } catch (err) {
      setNotice({
        tone: 'err',
        text:
          err instanceof Error
            ? err.message
            : t('analysis.shareFailed'),
      });
    } finally {
      setSharing(false);
    }
  };

  const headerActions = (
    <>
      <button
        className="btn ghost"
        style={{ padding: '6px 11px', fontSize: 12 }}
        onClick={handleExport}
        title={t('analysis.exportJsonTitle')}
      >
        {t('analysis.exportJson')}
      </button>
      <button
        className="btn primary"
        style={{
          padding: '6px 12px',
          fontSize: 12,
          opacity: sharing ? 0.65 : 1,
        }}
        disabled={sharing}
        onClick={() => void handleShare()}
        title={t('analysis.shareLinkTitle')}
      >
        {sharing ? t('analysis.uploading') : t('analysis.shareLink')}
      </button>
    </>
  );

  const banner = notice ? (
    <div
      className="card"
      style={{
        padding: '10px 14px',
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        flexWrap: 'wrap',
        borderColor:
          notice.tone === 'ok'
            ? 'rgba(46,230,160,0.4)'
            : notice.tone === 'err'
              ? 'rgba(255,59,70,0.45)'
              : 'rgba(0,229,255,0.35)',
        background:
          notice.tone === 'ok'
            ? 'rgba(46,230,160,0.07)'
            : notice.tone === 'err'
              ? 'rgba(255,59,70,0.08)'
              : 'rgba(0,229,255,0.06)',
        fontSize: 12.5,
      }}
    >
      <span style={{ color: 'var(--tx-0)' }}>{notice.text}</span>
      {notice.url && (
        <a
          href={notice.url}
          target="_blank"
          rel="noreferrer"
          className="mono"
          style={{
            color: 'var(--accent)',
            textDecoration: 'underline',
            fontSize: 12,
          }}
        >
          {notice.url}
        </a>
      )}
      <button
        className="btn ghost"
        style={{ marginLeft: 'auto', padding: '2px 8px', fontSize: 11.5 }}
        onClick={() => setNotice(null)}
      >
        {t('common.dismiss')}
      </button>
    </div>
  ) : undefined;

  return (
    <div className="scroll page-anim">
      {race && (
        <DailyRaces
          rows={isDemo ? [] : lmuSessions}
          plan={activePlan}
          onPlan={(next) => {
            setPlan(next);
            if (next && next.sessionId !== session.id)
              void selectSession(next.sessionId);
          }}
        />
      )}
      {race && (session.source !== 'lmu' || !lmuSessions.length) ? (
        <section className="card">
          {banner}
          <h3>Le Mans Ultimate</h3>
          <p>
            {lmuSessions.length
              ? t('analysis.openingLmu')
              : t('analysis.completeLmuLap')}
          </p>
          {lmuSessions.length > 0 && notice && (
            <button
              className="btn ghost"
              onClick={() => void selectSession(lmuSessions[0].id)}
            >
              {t('common.retry')}
            </button>
          )}
        </section>
      ) : profile || race ? (
        <>
          {banner}
          <DriverProfile
            race={race}
            plannedRace={activePlan?.race}
            session={session}
            history={history}
            times={times}
            summaries={race ? lmuSessions : summaries}
            pbMs={comboBestMs}
            demo={isDemo}
            onSelect={(id) => {
              setPlan(null);
              void selectSession(id);
            }}
            onAnalyze={onAnalyze}
          />
        </>
      ) : (
        <>
          {!isDemo && <ReferencePicker session={session} />}
          {external && !reference && (
            <p role="status">
              {ghost?.row === pb
                ? t('analysis.pbTraceUnavailable')
                : t('analysis.loadingPb')}
            </p>
          )}
          <SessionAnalysisView
            key={session.id}
            renderCoach={
              session.source === 'lmu'
                ? (replay) => (
                    <CoachCard
                      session={session}
                      history={history}
                      demo={isDemo}
                      replay={replay}
                    />
                  )
                : undefined
            }
            historicalLap={reference}
            historicalDate={external ? pb.startedAtMs : undefined}
            session={session}
            summaries={summaries}
            selectedId={selectedId}
            isDemo={isDemo}
            sessionsSubtitle={
              isDemo
                ? t('analysis.sampleSubtitle')
                : t('analysis.savedLocally', { count: summaries.length })
            }
            onSelectSession={(id) => void selectSession(id)}
            onDeleteSession={(id) => void handleDelete(id)}
            onRefreshSessions={() => void refreshSessions(selectedId)}
            headerActions={headerActions}
            banner={banner}
            comboBestMs={comboBestMs}
          />
        </>
      )}
    </div>
  );
}
