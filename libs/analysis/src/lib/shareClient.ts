/**
 * Zero-dependency session export & `/s/:id` sharing client.
 *
 * Supports two opt-in transports:
 *   1. Export API mode (`VITE_EXPORT_API_URL`): sends gzip-compressed session
 *      payloads to `POST /v1/sessions/export` and resolves `/s/:id` via
 *      `GET /v1/sessions/shared/:id`.
 *   2. Direct Supabase mode (`VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY`):
 *      uploads client-compressed `.json.gz` traces to the `telemetry-sessions`
 *      Storage bucket and indexes session metadata (`public.shared_sessions`)
 *      plus optional per-lap rows (`public.shared_session_laps`).
 *
 * Nothing is ever uploaded automatically — callers must invoke
 * {@link uploadSharedSession} only in response to an explicit user action.
 */
import {
  findBestLapIndex,
  isCompleteLap,
  parseRecordedSessionJson,
  type RecordedLap,
  type RecordedSession,
} from './analysisUtils';

export const TELEMETRY_BUCKET = 'telemetry-sessions';
export const DEFAULT_SHARE_BASE_URL = 'https://app.pitwalloverlay.com';

export interface ShareConfig {
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  exportApiUrl?: string;
  shareBaseUrl: string;
  bucket?: string;
  /** When true in direct Supabase mode, also batch-inserts per-lap metadata rows. */
  indexLaps?: boolean;
}

export interface SharedSessionMetadata {
  id: string;
  source: string;
  track_name: string;
  car_name: string;
  session_type: string;
  started_at_ms: number;
  best_lap_ms: number | null;
  lap_count: number;
  track_temp_c: number;
  air_temp_c: number;
  storage_path: string;
  visibility: 'unlisted' | 'public';
  created_at?: string;
}

export interface SharedSessionLapRow {
  session_id: string;
  lap_number: number;
  lap_time_ms: number;
  valid: boolean;
  is_complete: boolean;
  fuel_used_l: number;
  ve_used_pct: number | null;
  max_speed_kmh: number;
  sample_count: number;
}

export interface SharedSessionReceipt {
  id: string;
  shareUrl: string;
  storagePath: string;
  bytesUploaded: number;
  compressed: boolean;
}

export interface SharedSessionRecord {
  metadata: SharedSessionMetadata;
  session: RecordedSession;
}

const SLUG_ALPHABET = '23456789abcdefghjkmnpqrstuvwxyz';

/** Generate a short, URL-safe, human-readable share id (e.g. `k7m4p9x2qf`). */
export function generateShareId(length = 10): string {
  const bytes = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let id = '';
  for (let i = 0; i < length; i++) {
    id += SLUG_ALPHABET[bytes[i] % SLUG_ALPHABET.length];
  }
  return id;
}

/** Estimate Virtual Energy consumed (%) across a single recorded lap when present. */
function computeLapVeUsedPct(lap: RecordedLap): number | null {
  let firstVe: number | null = null;
  let lastVe: number | null = null;
  for (const s of lap.samples) {
    if (typeof s.ve === 'number' && Number.isFinite(s.ve)) {
      if (firstVe === null) firstVe = s.ve;
      lastVe = s.ve;
    }
  }
  if (firstVe === null || lastVe === null) return null;
  const used = firstVe - lastVe;
  return used >= 0 ? Number(used.toFixed(3)) : 0;
}

/** Build structured Postgres rows for `public.shared_session_laps` from a session. */
export function buildSharedSessionLapRows(
  sessionId: string,
  session: RecordedSession,
): SharedSessionLapRow[] {
  return session.laps.map((lap) => ({
    session_id: sessionId,
    lap_number: lap.lapNumber,
    lap_time_ms: Math.round(lap.lapTimeMs),
    valid: lap.valid,
    is_complete: isCompleteLap(lap),
    fuel_used_l: Number(lap.fuelUsedL.toFixed(3)),
    ve_used_pct: computeLapVeUsedPct(lap),
    max_speed_kmh: Number(lap.maxSpeedKmh.toFixed(2)),
    sample_count: lap.samples.length,
  }));
}

/** Read session sharing configuration from Vite `import.meta.env`. */
export function getShareConfigFromEnv(
  env: Record<string, string | boolean | undefined> = (
    import.meta as unknown as { env?: Record<string, string | boolean | undefined> }
  ).env ?? {},
): ShareConfig | null {
  const exportApiUrl =
    typeof env.VITE_EXPORT_API_URL === 'string'
      ? env.VITE_EXPORT_API_URL.trim().replace(/\/+$/, '')
      : '';
  const supabaseUrl =
    typeof env.VITE_SUPABASE_URL === 'string'
      ? env.VITE_SUPABASE_URL.trim().replace(/\/+$/, '')
      : '';
  const supabaseAnonKey =
    typeof env.VITE_SUPABASE_ANON_KEY === 'string' ? env.VITE_SUPABASE_ANON_KEY.trim() : '';

  const hasApi = Boolean(exportApiUrl);
  const hasSupabase = Boolean(supabaseUrl && supabaseAnonKey);
  if (!hasApi && !hasSupabase) return null;

  const rawBase =
    typeof env.VITE_SHARE_BASE_URL === 'string' && env.VITE_SHARE_BASE_URL.trim()
      ? env.VITE_SHARE_BASE_URL.trim().replace(/\/+$/, '')
      : typeof window !== 'undefined' &&
          window.location &&
          /^https?:/.test(window.location.origin) &&
          !('__TAURI_INTERNALS__' in window)
        ? window.location.origin
        : DEFAULT_SHARE_BASE_URL;

  if (hasApi && !hasSupabase) {
    return {
      exportApiUrl,
      shareBaseUrl: rawBase,
      bucket: TELEMETRY_BUCKET,
    };
  }

  return {
    ...(hasApi ? { exportApiUrl } : {}),
    supabaseUrl,
    supabaseAnonKey,
    shareBaseUrl: rawBase,
    bucket: TELEMETRY_BUCKET,
  };
}

export function isShareConfigured(config: ShareConfig | null = getShareConfigFromEnv()): boolean {
  if (!config) return false;
  return Boolean(config.exportApiUrl || (config.supabaseUrl && config.supabaseAnonKey));
}

/**
 * Compress a JSON-serializable object with gzip when supported by the runtime.
 * Falls back cleanly to UTF-8 JSON bytes in environments without CompressionStream.
 */
export async function encodeSessionPayload(
  session: RecordedSession,
): Promise<{ bytes: Uint8Array; contentType: string; ext: 'json.gz' | 'json'; compressed: boolean }> {
  const jsonBytes = new TextEncoder().encode(JSON.stringify(session));

  if (typeof CompressionStream === 'function') {
    try {
      const copy = new Uint8Array(jsonBytes.byteLength);
      copy.set(jsonBytes);
      const stream = new Blob([copy])
        .stream()
        .pipeThrough(new CompressionStream('gzip'));
      const buf = await new Response(stream).arrayBuffer();
      return {
        bytes: new Uint8Array(buf),
        contentType: 'application/gzip',
        ext: 'json.gz',
        compressed: true,
      };
    } catch {
      // Fall back to uncompressed JSON below
    }
  }

  return {
    bytes: jsonBytes,
    contentType: 'application/json',
    ext: 'json',
    compressed: false,
  };
}

/** Decode either a gzip-compressed or plain UTF-8 JSON session file into a validated session. */
export async function decodeSessionBytes(bytes: Uint8Array): Promise<RecordedSession> {
  const isGzip = bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
  let text: string;

  if (isGzip) {
    if (typeof DecompressionStream !== 'function') {
      throw new Error('This browser cannot decompress gzip (.json.gz) session files.');
    }
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const stream = new Blob([copy])
      .stream()
      .pipeThrough(new DecompressionStream('gzip'));
    text = await new Response(stream).text();
  } else {
    text = new TextDecoder().decode(bytes);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('Invalid session file: could not parse JSON.');
  }
  return parseRecordedSessionJson(parsed);
}

async function uploadViaExportApi(
  session: RecordedSession,
  exportApiUrl: string,
  shareBaseUrl: string,
  fetchImpl: typeof fetch,
): Promise<SharedSessionReceipt> {
  const payload = await encodeSessionPayload(session);
  const body = new Uint8Array(payload.bytes);
  const res = await fetchImpl(`${exportApiUrl}/v1/sessions/export`, {
    method: 'POST',
    headers: {
      'Content-Type': payload.contentType,
      Accept: 'application/json',
    },
    body,
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`Session export failed (${res.status}): ${detail || res.statusText}`);
  }

  const data = (await res.json()) as {
    id?: string;
    shareSlug?: string;
    shareUrl?: string;
    storagePath?: string;
  };
  const slug = data.shareSlug ?? data.id;
  if (!slug) {
    throw new Error('Export endpoint returned an invalid receipt.');
  }

  return {
    id: slug,
    shareUrl: data.shareUrl ?? `${shareBaseUrl}/s/${slug}`,
    storagePath: data.storagePath ?? `public/${slug}.${payload.ext}`,
    bytesUploaded: payload.bytes.byteLength,
    compressed: payload.compressed,
  };
}

/**
 * Upload a recorded session to the configured Export API or directly to
 * Supabase Storage + Postgres (`public.shared_sessions` and optional
 * `public.shared_session_laps`), returning a shareable `/s/:id` link.
 */
export async function uploadSharedSession(
  session: RecordedSession,
  config: ShareConfig,
  fetchImpl: typeof fetch = fetch,
): Promise<SharedSessionReceipt> {
  if (config.exportApiUrl) {
    return uploadViaExportApi(session, config.exportApiUrl, config.shareBaseUrl, fetchImpl);
  }

  if (!config.supabaseUrl || !config.supabaseAnonKey) {
    throw new Error('Session sharing is not configured.');
  }

  const id = generateShareId(10);
  const bucket = config.bucket ?? TELEMETRY_BUCKET;
  const payload = await encodeSessionPayload(session);
  const storagePath = `public/${id}.${payload.ext}`;

  const uploadUrl = `${config.supabaseUrl}/storage/v1/object/${bucket}/${storagePath}`;
  const body = new Uint8Array(payload.bytes);
  const uploadRes = await fetchImpl(uploadUrl, {
    method: 'POST',
    headers: {
      apikey: config.supabaseAnonKey,
      Authorization: `Bearer ${config.supabaseAnonKey}`,
      'Content-Type': payload.contentType,
      'x-upsert': 'false',
    },
    body,
  });

  if (!uploadRes.ok) {
    const detail = await uploadRes.text().catch(() => '');
    throw new Error(`Storage upload failed (${uploadRes.status}): ${detail || uploadRes.statusText}`);
  }

  const bestIdx = findBestLapIndex(session.laps);
  const metadata: SharedSessionMetadata = {
    id,
    source: session.source,
    track_name: session.trackName,
    car_name: session.carName,
    session_type: session.sessionType,
    started_at_ms: Math.round(session.startedAtMs),
    best_lap_ms: bestIdx >= 0 ? Math.round(session.laps[bestIdx].lapTimeMs) : null,
    lap_count: session.laps.length,
    track_temp_c: session.trackTempC,
    air_temp_c: session.airTempC,
    storage_path: storagePath,
    visibility: 'unlisted',
  };

  const insertUrl = `${config.supabaseUrl}/rest/v1/shared_sessions`;
  const insertRes = await fetchImpl(insertUrl, {
    method: 'POST',
    headers: {
      apikey: config.supabaseAnonKey,
      Authorization: `Bearer ${config.supabaseAnonKey}`,
      'Content-Type': 'application/json',
      Prefer: 'return=minimal',
    },
    body: JSON.stringify(metadata),
  });

  if (!insertRes.ok) {
    const detail = await insertRes.text().catch(() => '');
    throw new Error(`Metadata insert failed (${insertRes.status}): ${detail || insertRes.statusText}`);
  }

  if (config.indexLaps && session.laps.length > 0) {
    const lapRows = buildSharedSessionLapRows(id, session);
    try {
      await fetchImpl(`${config.supabaseUrl}/rest/v1/shared_session_laps`, {
        method: 'POST',
        headers: {
          apikey: config.supabaseAnonKey,
          Authorization: `Bearer ${config.supabaseAnonKey}`,
          'Content-Type': 'application/json',
          Prefer: 'return=minimal',
        },
        body: JSON.stringify(lapRows),
      });
    } catch {
      // Best-effort per-lap indexing: shared link remains valid even if only 0001 is applied.
    }
  }

  return {
    id,
    shareUrl: `${config.shareBaseUrl}/s/${id}`,
    storagePath,
    bytesUploaded: payload.bytes.byteLength,
    compressed: payload.compressed,
  };
}

/**
 * Load a shared session by its short id (`/s/:id`) from the configured Export
 * API or Supabase metadata + Object Storage.
 */
export async function fetchSharedSession(
  id: string,
  config: ShareConfig,
  fetchImpl: typeof fetch = fetch,
): Promise<SharedSessionRecord> {
  const cleanId = id.trim();
  if (!/^[a-zA-Z0-9_-]{4,64}$/.test(cleanId)) {
    throw new Error('Invalid shared session link.');
  }

  if (config.exportApiUrl) {
    const apiRes = await fetchImpl(
      `${config.exportApiUrl}/v1/sessions/shared/${encodeURIComponent(cleanId)}`,
      {
        headers: { Accept: 'application/json' },
      },
    );
    if (!apiRes.ok) {
      throw new Error(
        apiRes.status === 404
          ? 'Shared session not found or no longer available.'
          : `Failed to load shared session (${apiRes.status}).`,
      );
    }
    const payload = (await apiRes.json()) as {
      metadata: SharedSessionMetadata;
      session?: unknown;
      payloadUrl?: string;
    };
    if (payload.session) {
      return {
        metadata: payload.metadata,
        session: parseRecordedSessionJson(payload.session),
      };
    }
    if (payload.payloadUrl) {
      const objRes = await fetchImpl(payload.payloadUrl);
      if (!objRes.ok) {
        throw new Error(`Failed to download telemetry payload (${objRes.status}).`);
      }
      const buf = await objRes.arrayBuffer();
      return {
        metadata: payload.metadata,
        session: await decodeSessionBytes(new Uint8Array(buf)),
      };
    }
    throw new Error('Shared session payload missing.');
  }

  if (!config.supabaseUrl || !config.supabaseAnonKey) {
    throw new Error('Session sharing is not configured.');
  }

  const metaUrl = `${config.supabaseUrl}/rest/v1/shared_sessions?id=eq.${encodeURIComponent(cleanId)}&select=*&limit=1`;
  const metaRes = await fetchImpl(metaUrl, {
    headers: {
      apikey: config.supabaseAnonKey,
      Authorization: `Bearer ${config.supabaseAnonKey}`,
      Accept: 'application/json',
    },
  });

  if (!metaRes.ok) {
    throw new Error(`Failed to load session metadata (${metaRes.status}).`);
  }

  const rows = (await metaRes.json()) as SharedSessionMetadata[];
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error('Shared session not found or no longer available.');
  }

  const metadata = rows[0];
  const bucket = config.bucket ?? TELEMETRY_BUCKET;
  const objectUrl = `${config.supabaseUrl}/storage/v1/object/public/${bucket}/${metadata.storage_path}`;
  const objRes = await fetchImpl(objectUrl);

  if (!objRes.ok) {
    throw new Error(`Failed to download telemetry payload (${objRes.status}).`);
  }

  const buf = await objRes.arrayBuffer();
  const session = await decodeSessionBytes(new Uint8Array(buf));
  return { metadata, session };
}
