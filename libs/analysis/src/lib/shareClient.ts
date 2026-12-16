/**
 * Zero-dependency Supabase Storage + PostgREST client for opt-in session
 * sharing (`/s/:id`).
 *
 * Sessions are compressed client-side with native `CompressionStream('gzip')`
 * (falling back to plain JSON when unavailable), uploaded to the
 * `telemetry-sessions` Object Storage bucket, and indexed by lightweight
 * metadata in `public.shared_sessions`.
 *
 * Nothing is ever uploaded automatically — callers must invoke
 * {@link uploadSharedSession} only in response to an explicit user action.
 */
import {
  findBestLapIndex,
  parseRecordedSessionJson,
  type RecordedSession,
} from './analysisUtils';

export const TELEMETRY_BUCKET = 'telemetry-sessions';
export const DEFAULT_SHARE_BASE_URL = 'https://app.pitwalloverlay.com';

export interface ShareConfig {
  supabaseUrl: string;
  supabaseAnonKey: string;
  shareBaseUrl: string;
  bucket?: string;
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

/** Read Supabase sharing configuration from Vite `import.meta.env`. */
export function getShareConfigFromEnv(
  env: Record<string, string | boolean | undefined> = (
    import.meta as unknown as { env?: Record<string, string | boolean | undefined> }
  ).env ?? {},
): ShareConfig | null {
  const supabaseUrl =
    typeof env.VITE_SUPABASE_URL === 'string' ? env.VITE_SUPABASE_URL.trim().replace(/\/+$/, '') : '';
  const supabaseAnonKey =
    typeof env.VITE_SUPABASE_ANON_KEY === 'string' ? env.VITE_SUPABASE_ANON_KEY.trim() : '';
  if (!supabaseUrl || !supabaseAnonKey) return null;

  const rawBase =
    typeof env.VITE_SHARE_BASE_URL === 'string' && env.VITE_SHARE_BASE_URL.trim()
      ? env.VITE_SHARE_BASE_URL.trim().replace(/\/+$/, '')
      : typeof window !== 'undefined' &&
          window.location &&
          /^https?:/.test(window.location.origin) &&
          !('__TAURI_INTERNALS__' in window)
        ? window.location.origin
        : DEFAULT_SHARE_BASE_URL;

  return {
    supabaseUrl,
    supabaseAnonKey,
    shareBaseUrl: rawBase,
    bucket: TELEMETRY_BUCKET,
  };
}

export function isShareConfigured(config: ShareConfig | null = getShareConfigFromEnv()): boolean {
  return Boolean(config && config.supabaseUrl && config.supabaseAnonKey);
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
      const stream = new Blob([jsonBytes])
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

/**
 * Upload a recorded session to Supabase Storage and index its metadata in
 * `public.shared_sessions`, returning a shareable `/s/:id` link.
 */
export async function uploadSharedSession(
  session: RecordedSession,
  config: ShareConfig,
  fetchImpl: typeof fetch = fetch,
): Promise<SharedSessionReceipt> {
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

  return {
    id,
    shareUrl: `${config.shareBaseUrl}/s/${id}`,
    storagePath,
    bytesUploaded: payload.bytes.byteLength,
    compressed: payload.compressed,
  };
}

/**
 * Load a shared session by its short id (`/s/:id`) from Supabase metadata +
 * Object Storage.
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
