/* ============================================================
   PITWALL — user-fillable image slot (session-only).

   Ported from the design prototype's <image-slot> web component, minus the
   design-host sidecar persistence (window.omelette) which doesn't exist in the
   real app. Drop a gameplay screenshot (or click to browse) to preview the HUD
   over real footage. The image lives in memory for the session.
   ============================================================ */
import { useCallback, useRef, useState, type CSSProperties } from 'react';
import { useT } from '@pitwall/ui';

const ACCEPT = ['image/png', 'image/jpeg', 'image/webp', 'image/avif'];

export interface ImageSlotProps {
  placeholder?: string;
  /** object-fit for the filled image. */
  fit?: CSSProperties['objectFit'];
  style?: CSSProperties;
}

export function ImageSlot({ placeholder, fit = 'cover', style }: ImageSlotProps) {
  const { t } = useT();
  const resolvedPlaceholder = placeholder ?? t('imageSlot.placeholder');
  const [url, setUrl] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const ingest = useCallback((file: File | undefined) => {
    setError(null);
    if (!file || ACCEPT.indexOf(file.type) < 0) {
      setError(t('imageSlot.invalidType'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setUrl(typeof reader.result === 'string' ? reader.result : null);
    reader.onerror = () => setError(t('imageSlot.readError'));
    reader.readAsDataURL(file);
  }, [t]);

  return (
    <div
      onDragEnter={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        ingest(e.dataTransfer.files?.[0]);
      }}
      onClick={() => !url && inputRef.current?.click()}
      style={{
        position: 'relative',
        overflow: 'hidden',
        background: 'rgba(0,0,0,0.04)',
        outline: over ? '2px solid var(--accent)' : 'none',
        outlineOffset: -2,
        cursor: url ? 'default' : 'pointer',
        ...style,
      }}
    >
      {url ? (
        <img src={url} alt="" style={{ width: '100%', height: '100%', objectFit: fit, display: 'block' }} />
      ) : (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            textAlign: 'center',
            padding: 16,
            color: 'var(--tx-2)',
            border: `1.5px dashed ${over ? 'var(--accent)' : 'var(--line-2)'}`,
            borderRadius: 'inherit',
          }}
        >
          <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" style={{ opacity: 0.5 }}>
            <rect x="3" y="3" width="18" height="18" rx="2" />
            <circle cx="8.5" cy="8.5" r="1.5" />
            <path d="m21 15-5-5L5 21" />
          </svg>
          <div style={{ fontWeight: 500, maxWidth: '90%' }}>{resolvedPlaceholder}</div>
          <div style={{ fontSize: 11 }}>
            {t('imageSlot.orBrowse')} <u>{t('imageSlot.browseFiles')}</u>
          </div>
        </div>
      )}
      {url && (
        <button
          className="btn"
          onClick={(e) => {
            e.stopPropagation();
            setUrl(null);
          }}
          style={{ position: 'absolute', top: 10, right: 10, padding: '5px 10px', fontSize: 11, background: 'rgba(5,8,12,0.78)' }}
        >
          {t('common.remove')}
        </button>
      )}
      {error && (
        <div style={{ position: 'absolute', left: 8, bottom: 8, color: 'var(--bad)', fontSize: 11, background: 'rgba(0,0,0,0.7)', padding: '4px 8px', borderRadius: 5 }}>
          {error}
        </div>
      )}
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT.join(',')}
        hidden
        onChange={(e) => {
          ingest(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
    </div>
  );
}
