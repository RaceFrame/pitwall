import { generateDemoSession } from './analysisUtils';
import {
  buildSharedSessionLapRows,
  decodeSessionBytes,
  fetchSharedSession,
  generateShareId,
  getShareConfigFromEnv,
  isShareConfigured,
  uploadSharedSession,
  type ShareConfig,
  type SharedSessionLapRow,
} from './shareClient';

describe('shareClient', () => {
  const testConfig: ShareConfig = {
    supabaseUrl: 'https://demo.supabase.co',
    supabaseAnonKey: 'anon-test-key',
    shareBaseUrl: 'https://app.pitwalloverlay.com',
  };

  it('reads env config safely and reports unconfigured state when missing', () => {
    expect(getShareConfigFromEnv({})).toBeNull();
    expect(isShareConfigured(null)).toBe(false);

    const cfg = getShareConfigFromEnv({
      VITE_SUPABASE_URL: 'https://abc.supabase.co/',
      VITE_SUPABASE_ANON_KEY: 'key123',
      VITE_SHARE_BASE_URL: 'https://app.pitwalloverlay.com/',
    });
    expect(cfg).toEqual({
      supabaseUrl: 'https://abc.supabase.co',
      supabaseAnonKey: 'key123',
      shareBaseUrl: 'https://app.pitwalloverlay.com',
      bucket: 'telemetry-sessions',
    });
    expect(isShareConfigured(cfg)).toBe(true);

    const apiCfg = getShareConfigFromEnv({
      VITE_EXPORT_API_URL: 'https://api.pitwalloverlay.com/',
      VITE_SHARE_BASE_URL: 'https://app.pitwalloverlay.com',
    });
    expect(apiCfg).toEqual({
      exportApiUrl: 'https://api.pitwalloverlay.com',
      shareBaseUrl: 'https://app.pitwalloverlay.com',
      bucket: 'telemetry-sessions',
    });
    expect(isShareConfigured(apiCfg)).toBe(true);
  });

  it('generates URL-safe share ids of requested length', () => {
    const id = generateShareId(10);
    expect(id).toMatch(/^[2-9a-hjkmnp-z]{10}$/);
  });

  it('builds structured per-lap rows for Supabase DB indexing', () => {
    const demo = generateDemoSession();
    const rows = buildSharedSessionLapRows('slug123456', demo);
    expect(rows).toHaveLength(demo.laps.length);
    expect(rows[0]).toMatchObject({
      session_id: 'slug123456',
      lap_number: demo.laps[0].lapNumber,
      valid: demo.laps[0].valid,
      is_complete: true,
    });
    expect(rows[0].sample_count).toBeGreaterThan(20);
  });

  it('uploads compressed or JSON payload and fetches it back cleanly', async () => {
    const demo = generateDemoSession();
    const calls: { url: string; method: string }[] = [];
    let storedBytes: Uint8Array | null = null;
    let storedMeta: Record<string, unknown> | null = null;
    let storedLaps: SharedSessionLapRow[] | null = null;

    const mockFetch: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = init?.method ?? 'GET';
      calls.push({ url, method });

      if (url.includes('/storage/v1/object/telemetry-sessions/public/') && method === 'POST') {
        const raw = init?.body;
        if (raw instanceof Uint8Array) {
          storedBytes = new Uint8Array(raw);
        } else if (raw instanceof ArrayBuffer) {
          storedBytes = new Uint8Array(raw);
        } else {
          storedBytes = new TextEncoder().encode(String(raw ?? ''));
        }
        return new Response(JSON.stringify({ Key: 'ok' }), { status: 200 });
      }

      if (url.endsWith('/rest/v1/shared_sessions') && method === 'POST') {
        storedMeta = JSON.parse(String(init?.body)) as Record<string, unknown>;
        return new Response(null, { status: 201 });
      }

      if (url.endsWith('/rest/v1/shared_session_laps') && method === 'POST') {
        storedLaps = JSON.parse(String(init?.body)) as SharedSessionLapRow[];
        return new Response(null, { status: 201 });
      }

      if (url.includes('/rest/v1/shared_sessions?id=eq.') && method === 'GET') {
        return new Response(JSON.stringify(storedMeta ? [storedMeta] : []), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (url.includes('/storage/v1/object/public/telemetry-sessions/') && method === 'GET') {
        return new Response(storedBytes ? storedBytes.slice() : null, {
          status: storedBytes ? 200 : 404,
        });
      }

      return new Response('not found', { status: 404 });
    };

    const receipt = await uploadSharedSession(demo, { ...testConfig, indexLaps: true }, mockFetch);
    expect(receipt.shareUrl).toBe(`https://app.pitwalloverlay.com/s/${receipt.id}`);
    expect(receipt.storagePath).toMatch(new RegExp(`^public/${receipt.id}\\.json(\\.gz)?$`));
    expect(receipt.bytesUploaded).toBeGreaterThan(0);
    expect(storedLaps).toHaveLength(demo.laps.length);

    const loaded = await fetchSharedSession(receipt.id, testConfig, mockFetch);
    expect(loaded.metadata.id).toBe(receipt.id);
    expect(loaded.session.trackName).toBe(demo.trackName);
    expect(loaded.session.laps).toHaveLength(demo.laps.length);
    expect(calls).toHaveLength(5);
  });

  it('exports and resolves sessions through the Export API when configured', async () => {
    const demo = generateDemoSession();
    const apiConfig: ShareConfig = {
      exportApiUrl: 'https://api.pitwalloverlay.com',
      shareBaseUrl: 'https://app.pitwalloverlay.com',
    };
    let uploadedBody: Uint8Array | null = null;

    const mockFetch: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = init?.method ?? 'GET';

      if (url === 'https://api.pitwalloverlay.com/v1/sessions/export' && method === 'POST') {
        const raw = init?.body;
        uploadedBody =
          raw instanceof Uint8Array
            ? new Uint8Array(raw)
            : new TextEncoder().encode(String(raw ?? ''));
        return new Response(
          JSON.stringify({
            shareSlug: 'ab34cd56ef',
            shareUrl: 'https://app.pitwalloverlay.com/s/ab34cd56ef',
            storagePath: 'public/ab34cd56ef.json.gz',
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (url === 'https://api.pitwalloverlay.com/v1/sessions/shared/ab34cd56ef' && method === 'GET') {
        return new Response(
          JSON.stringify({
            metadata: {
              id: 'ab34cd56ef',
              source: demo.source,
              track_name: demo.trackName,
              car_name: demo.carName,
              session_type: demo.sessionType,
              started_at_ms: demo.startedAtMs,
              best_lap_ms: demo.laps[0].lapTimeMs,
              lap_count: demo.laps.length,
              track_temp_c: demo.trackTempC,
              air_temp_c: demo.airTempC,
              storage_path: 'public/ab34cd56ef.json.gz',
              visibility: 'unlisted',
            },
            payloadUrl: 'https://cdn.pitwalloverlay.com/public/ab34cd56ef.json.gz',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (url === 'https://cdn.pitwalloverlay.com/public/ab34cd56ef.json.gz' && method === 'GET') {
        return new Response(uploadedBody ? uploadedBody.slice() : null, {
          status: uploadedBody ? 200 : 404,
        });
      }

      return new Response('not found', { status: 404 });
    };

    const receipt = await uploadSharedSession(demo, apiConfig, mockFetch);
    expect(receipt.id).toBe('ab34cd56ef');
    expect(receipt.shareUrl).toBe('https://app.pitwalloverlay.com/s/ab34cd56ef');

    const loaded = await fetchSharedSession('ab34cd56ef', apiConfig, mockFetch);
    expect(loaded.session.carName).toBe(demo.carName);
    expect(loaded.session.laps).toHaveLength(demo.laps.length);
  });

  it('decodes plain JSON session bytes directly', async () => {
    const demo = generateDemoSession();
    const bytes = new TextEncoder().encode(JSON.stringify(demo));
    const parsed = await decodeSessionBytes(bytes);
    expect(parsed.carName).toBe(demo.carName);
  });
});
