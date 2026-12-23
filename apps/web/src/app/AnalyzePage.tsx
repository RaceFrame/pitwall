import { useCallback, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { useT } from '@pitwall/ui';
import {
  decodeSessionBytes,
  downloadSessionJson,
  generateDemoSession,
  getShareConfigFromEnv,
  SessionAnalysisView,
  summarizeSession,
  uploadSharedSession,
  type RecordedSession,
} from '@pitwall/analysis';
import { WebNav } from './WebNav';

type Notice = {
  tone: 'ok' | 'info' | 'err';
  text: string;
  url?: string;
};

export function AnalyzePage() {
  const { t } = useT();
  const demoSession = useMemo(() => generateDemoSession(), []);
  const shareConfig = useMemo(() => getShareConfigFromEnv(), []);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [sessions, setSessions] = useState<RecordedSession[]>([demoSession]);
  const [selectedId, setSelectedId] = useState<string>(demoSession.id);
  const [dragging, setDragging] = useState<boolean>(false);
  const [sharing, setSharing] = useState<boolean>(false);
  const [notice, setNotice] = useState<Notice | null>(null);

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === selectedId) ?? sessions[0] ?? demoSession,
    [sessions, selectedId, demoSession],
  );

  const summaries = useMemo(() => sessions.map(summarizeSession), [sessions]);
  const isDemo = activeSession.id === demoSession.id;

  const importFiles = useCallback(async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (!files.length) return;

    const imported: RecordedSession[] = [];
    const errors: string[] = [];

    for (const file of files) {
      try {
        const buf = await file.arrayBuffer();
        const parsed = await decodeSessionBytes(new Uint8Array(buf));
        imported.push(parsed);
      } catch (err) {
        errors.push(
          `${file.name}: ${err instanceof Error ? err.message : t('web.analyze.parseError')}`,
        );
      }
    }

    if (imported.length > 0) {
      setSessions((prev) => {
        const byId = new Map<string, RecordedSession>();
        for (const s of imported) byId.set(s.id, s);
        for (const s of prev) {
          if (!byId.has(s.id)) byId.set(s.id, s);
        }
        return Array.from(byId.values());
      });
      setSelectedId(imported[0].id);
      setNotice({
        tone: 'ok',
        text:
          imported.length === 1
            ? t('web.analyze.loadedOne', {
                track: imported[0].trackName,
                laps: imported[0].laps.length,
              })
            : t('web.analyze.loadedMany', { count: imported.length }),
      });
    } else if (errors.length > 0) {
      setNotice({ tone: 'err', text: errors[0] });
    }
  }, [t]);

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer?.files?.length) {
      void importFiles(e.dataTransfer.files);
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.length) {
      void importFiles(e.target.files);
      e.target.value = '';
    }
  };

  const handleDelete = (id: string) => {
    if (id === demoSession.id) return;
    setSessions((prev) => {
      const next = prev.filter((s) => s.id !== id);
      const safe = next.length ? next : [demoSession];
      if (id === selectedId) {
        setSelectedId(safe[0].id);
      }
      return safe;
    });
  };

  const handleLoadDemo = () => {
    setSessions((prev) =>
      prev.some((s) => s.id === demoSession.id) ? prev : [...prev, demoSession],
    );
    setSelectedId(demoSession.id);
    setNotice({ tone: 'info', text: t('web.analyze.demoLoaded') });
  };

  const handleShare = async () => {
    if (!shareConfig) {
      setNotice({
        tone: 'info',
        text: t('web.analyze.shareNotConfigured'),
      });
      return;
    }

    setSharing(true);
    setNotice(null);
    try {
      const receipt = await uploadSharedSession(activeSession, { ...shareConfig, indexLaps: true });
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
        text: copied ? t('analysis.shareCopied') : t('web.analyze.shareReady'),
        url: receipt.shareUrl,
      });
    } catch (err) {
      setNotice({
        tone: 'err',
        text: err instanceof Error ? err.message : t('web.analyze.shareFailed'),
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
        onClick={() => downloadSessionJson(activeSession)}
      >
        {t('analysis.exportJson')}
      </button>
      <button
        className="btn primary"
        style={{ padding: '6px 12px', fontSize: 12, opacity: sharing ? 0.65 : 1 }}
        disabled={sharing}
        onClick={() => void handleShare()}
      >
        {sharing ? t('web.analyze.sharing') : t('analysis.shareLink')}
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
        {t('common.dismiss')}
      </button>
    </div>
  ) : undefined;

  return (
    <div
      className="web-shell"
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragging(false);
      }}
      onDrop={handleDrop}
    >
      <WebNav />

      <main style={{ maxWidth: 1400, margin: '0 auto', padding: '20px 24px 40px' }}>
        {/* Drag & drop import strip */}
        <div
          className={`web-dropzone${dragging ? ' dragging' : ''}`}
          style={{
            padding: '14px 18px',
            marginBottom: 18,
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--tx-0)' }}>
              {t('web.analyze.dropLead')}{' '}
              <span className="mono" style={{ color: 'var(--accent)' }}>.json</span>{' '}
              {t('web.analyze.dropOr')}{' '}
              <span className="mono" style={{ color: 'var(--accent)' }}>.json.gz</span>{' '}
              {t('web.analyze.dropTail')}
            </div>
            <div style={{ fontSize: 12, color: 'var(--tx-2)', marginTop: 2 }}>
              {t('web.analyze.dropSub')}
            </div>
          </div>

          <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,.gz,application/json,application/gzip"
              multiple
              onChange={handleFileChange}
              style={{ display: 'none' }}
            />
            <button
              className="btn primary"
              style={{ padding: '7px 14px', fontSize: 12.5 }}
              onClick={() => fileInputRef.current?.click()}
            >
              {t('web.analyze.importBtn')}
            </button>
            {!isDemo && (
              <button
                className="btn ghost"
                style={{ padding: '7px 12px', fontSize: 12.5 }}
                onClick={handleLoadDemo}
              >
                {t('web.analyze.leMansDemo')}
              </button>
            )}
          </div>
        </div>

        <SessionAnalysisView
          session={activeSession}
          summaries={summaries}
          selectedId={activeSession.id}
          isDemo={isDemo}
          sessionsTitle={t('web.analyze.loadedSessions')}
          sessionsSubtitle={
            isDemo
              ? t('web.analyze.demoSub')
              : t('web.analyze.loadedBrowser', { count: summaries.length })
          }
          onSelectSession={(id) => {
            setSelectedId(id);
            setNotice(null);
          }}
          onDeleteSession={handleDelete}
          headerActions={headerActions}
          banner={banner}
        />
      </main>
    </div>
  );
}
