/* ============================================================
   PITWALL — Desktop Post-session Telemetry Analysis Wrapper.
   Connects the shared @pitwall/analysis view to local Tauri
   session storage, with explicit opt-in JSON export & cloud
   link sharing (/s/:id).
   ============================================================ */
import { useCallback, useEffect, useMemo, useState } from 'react';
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

const isTauri = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

type ShareNotice = {
  tone: 'ok' | 'info' | 'err';
  text: string;
  url?: string;
};

export function Analysis() {
  const demoSession = useMemo(() => generateDemoSession(), []);
  const demoSummary = useMemo<RecordedSessionSummary>(
    () => summarizeSession(demoSession),
    [demoSession],
  );
  const shareConfig = useMemo(() => getShareConfigFromEnv(), []);

  const [summaries, setSummaries] = useState<RecordedSessionSummary[]>([demoSummary]);
  const [selectedId, setSelectedId] = useState<string>(demoSummary.id);
  const [session, setSession] = useState<RecordedSession>(demoSession);
  const [isDemo, setIsDemo] = useState<boolean>(true);
  const [sharing, setSharing] = useState<boolean>(false);
  const [notice, setNotice] = useState<ShareNotice | null>(null);

  const selectSession = useCallback(
    async (id: string) => {
      setSelectedId(id);
      setNotice(null);
      if (id === demoSession.id || !isTauri()) {
        setSession(demoSession);
        setIsDemo(true);
        return;
      }
      try {
        const loaded = await invoke<RecordedSession>('load_session', { id });
        setSession(loaded);
        setIsDemo(false);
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

  const comboBestMs = useMemo(() => {
    if (isDemo) return null;
    const track = session.trackName.trim().toLowerCase();
    const car = session.carName.trim().toLowerCase();
    let best: number | null = null;
    let matchingSessions = 0;
    for (const s of summaries) {
      if (
        s.source === session.source &&
        s.trackName.trim().toLowerCase() === track &&
        s.carName.trim().toLowerCase() === car &&
        s.bestLapMs != null &&
        s.bestLapMs > 5_000
      ) {
        matchingSessions++;
        best = best == null ? s.bestLapMs : Math.min(best, s.bestLapMs);
      }
    }
    return matchingSessions >= 2 ? best : null;
  }, [isDemo, session.source, session.trackName, session.carName, summaries]);

  const handleExport = () => {
    downloadSessionJson(session);
    setNotice({
      tone: 'ok',
      text: 'Session exported as JSON — drop it on app.pitwalloverlay.com/analyze anytime.',
    });
  };

  const handleShare = async () => {
    if (!shareConfig) {
      setNotice({
        tone: 'info',
        text: 'Link sharing is not configured in this build. Use Export JSON to open your session on app.pitwalloverlay.com/analyze.',
      });
      return;
    }

    setSharing(true);
    setNotice(null);
    try {
      const receipt = await uploadSharedSession(session, { ...shareConfig, indexLaps: true });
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
        text: copied ? 'Shareable link copied to clipboard:' : 'Shareable link created:',
        url: receipt.shareUrl,
      });
    } catch (err) {
      setNotice({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Failed to upload shared session.',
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
        title="Download this session as a standalone JSON file"
      >
        Export JSON
      </button>
      <button
        className="btn primary"
        style={{ padding: '6px 12px', fontSize: 12, opacity: sharing ? 0.65 : 1 }}
        disabled={sharing}
        onClick={() => void handleShare()}
        title="Opt-in upload to generate a shareable app.pitwalloverlay.com/s/:id link"
      >
        {sharing ? 'Uploading…' : 'Share Link'}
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
          style={{ color: 'var(--accent)', textDecoration: 'underline', fontSize: 12 }}
        >
          {notice.url}
        </a>
      )}
      <button
        className="btn ghost"
        style={{ marginLeft: 'auto', padding: '2px 8px', fontSize: 11.5 }}
        onClick={() => setNotice(null)}
      >
        Dismiss
      </button>
    </div>
  ) : undefined;

  return (
    <div className="scroll page-anim">
      <SessionAnalysisView
        session={session}
        summaries={summaries}
        selectedId={selectedId}
        isDemo={isDemo}
        sessionsSubtitle={
          isDemo ? 'Sample LMU stint · drive to record' : `${summaries.length} saved locally`
        }
        onSelectSession={(id) => void selectSession(id)}
        onDeleteSession={(id) => void handleDelete(id)}
        onRefreshSessions={() => void refreshSessions()}
        headerActions={headerActions}
        banner={banner}
        comboBestMs={comboBestMs}
      />
    </div>
  );
}
