import { generateDemoSession } from './analysisUtils';
import {
  decodeSessionBytes,
  fetchSharedSession,
  generateShareId,
  getShareConfigFromEnv,
  isShareConfigured,
  uploadSharedSession,
  type ShareConfig,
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
  });

  it('generates URL-safe share ids of requested length', () => {
    const id = generateShareId(10);
    expect(id).toMatch(/^[2-9a-hjkmnp-z]{10}$/);
  });

  it('uploads compressed or JSON payload and fetches it back cleanly', async () => {
    const demo = generateDemoSession();
    const calls: { url: string; method: string }[] = [];
    let storedBytes: Uint8Array | null = null;
    let storedMeta: Record<string, unknown> | null = null;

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

      if (url.includes('/rest/v1/shared_sessions') && method === 'POST') {
        storedMeta = JSON.parse(String(init?.body)) as Record<string, unknown>;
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

    const receipt = await uploadSharedSession(demo, testConfig, mockFetch);
    expect(receipt.shareUrl).toBe(`https://app.pitwalloverlay.com/s/${receipt.id}`);
    expect(receipt.storagePath).toMatch(new RegExp(`^public/${receipt.id}\\.json(\\.gz)?$`));
    expect(receipt.bytesUploaded).toBeGreaterThan(0);

    const loaded = await fetchSharedSession(receipt.id, testConfig, mockFetch);
    expect(loaded.metadata.id).toBe(receipt.id);
    expect(loaded.session.trackName).toBe(demo.trackName);
    expect(loaded.session.laps).toHaveLength(demo.laps.length);
    expect(calls).toHaveLength(4);
  });

  it('decodes plain JSON session bytes directly', async () => {
    const demo = generateDemoSession();
    const bytes = new TextEncoder().encode(JSON.stringify(demo));
    const parsed = await decodeSessionBytes(bytes);
    expect(parsed.carName).toBe(demo.carName);
  });
});
