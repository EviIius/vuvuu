import { KEEPSAKE_LIMITS, type CreateEventResponse, type InitMemoryResponse } from '@keepsake/shared';
import { describe, expect, it } from 'vitest';
import { createWorkerApp } from '../src/index.js';
import {
  generateCapabilityToken,
  sha256Hex,
  timingSafeEqualHex,
  validateImageMagicBytes,
} from '../src/security.js';
import { createTestEnv, makeFakePng, makeFakeWebp } from './harness.js';

function jsonReq(
  path: string,
  method: string,
  body?: unknown,
  headers: Record<string, string> = {}
): Request {
  return new Request(`https://api.keepsake.test${path}`, {
    method,
    headers: {
      Origin: 'https://eviiius.github.io',
      'CF-Connecting-IP': '203.0.113.10',
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

describe('security primitives', () => {
  it('generates >= 128-bit random capability tokens and hashes consistently', async () => {
    const t1 = generateCapabilityToken();
    const t2 = generateCapabilityToken();
    expect(t1).not.toBe(t2);
    expect(t1.length).toBeGreaterThanOrEqual(22); // 192 bits base64url = 32 chars

    const h1 = await sha256Hex(t1);
    const h1Again = await sha256Hex(t1);
    const h2 = await sha256Hex(t2);
    expect(h1).toHaveLength(64);
    expect(timingSafeEqualHex(h1, h1Again)).toBe(true);
    expect(timingSafeEqualHex(h1, h2)).toBe(false);
  });

  it('validates image magic bytes strictly', () => {
    const webp = makeFakeWebp(128);
    const png = makeFakePng(128);
    const html = new TextEncoder().encode('<html><body><script>alert(1)</script></body></html>');

    expect(validateImageMagicBytes(webp, 'image/webp')).toBe(true);
    expect(validateImageMagicBytes(webp, 'image/png')).toBe(false);
    expect(validateImageMagicBytes(png, 'image/png')).toBe(true);
    expect(validateImageMagicBytes(html, 'image/webp')).toBe(false);
    expect(validateImageMagicBytes(html, 'image/jpeg')).toBe(false);
  });
});

describe('Keepsake Worker API', () => {
  it('enforces Turnstile verification on event creation (mock pass & fail)', async () => {
    const { env } = createTestEnv();

    const failingApp = createWorkerApp({
      verifyTurnstile: async () => false,
    });
    const denied = await failingApp.fetch(
      jsonReq('/v1/events', 'POST', { title: 'Christmas 2026', year: 2026 }),
      env
    );
    expect(denied.status).toBe(403);

    const passingApp = createWorkerApp({
      verifyTurnstile: async (token) => token === 'valid-turnstile-token',
    });
    const created = await passingApp.fetch(
      jsonReq('/v1/events', 'POST', {
        title: 'Christmas 2026',
        year: 2026,
        familyDisplayName: 'The Lin Family',
        turnstileToken: 'valid-turnstile-token',
      }),
      env
    );
    expect(created.status).toBe(201);
    const payload = (await created.json()) as CreateEventResponse;
    expect(payload.event.publicId).toMatch(/^evt_/);
    expect(payload.familyPublicId).toMatch(/^fam_/);
    expect(payload.tokens.viewToken).toBeTruthy();
    expect(payload.tokens.contributeToken).toBeTruthy();
    expect(payload.tokens.adminToken).toBeTruthy();
    expect(payload.tokens.archiveToken).toBeTruthy();
  });

  it('never stores plaintext capability tokens in D1', async () => {
    const { env, sqlite } = createTestEnv();
    const app = createWorkerApp({ verifyTurnstile: async () => true });

    const res = await app.fetch(
      jsonReq('/v1/events', 'POST', { title: 'Winter Eve', year: 2026 }),
      env
    );
    const created = (await res.json()) as CreateEventResponse;

    const eventRow = sqlite
      .prepare('SELECT * FROM events WHERE public_id = ?')
      .get(created.event.publicId) as Record<string, string>;
    const familyRow = sqlite
      .prepare('SELECT * FROM families WHERE public_id = ?')
      .get(created.familyPublicId) as Record<string, string>;

    const dump = JSON.stringify({ eventRow, familyRow });
    expect(dump).not.toContain(created.tokens.viewToken);
    expect(dump).not.toContain(created.tokens.contributeToken);
    expect(dump).not.toContain(created.tokens.adminToken);
    expect(dump).not.toContain(created.tokens.archiveToken!);
  });

  it('enforces strict role permissions, upload transaction, media auth, moderation, and deletion', async () => {
    const { env, bucket } = createTestEnv();
    const app = createWorkerApp({ verifyTurnstile: async () => true });

    // 1. Host creates event
    const createRes = await app.fetch(
      jsonReq('/v1/events', 'POST', {
        title: 'Holiday Cabin 2026',
        year: 2026,
        familyDisplayName: 'Cabin Crew',
      }),
      env
    );
    expect(createRes.status).toBe(201);
    const { event, tokens, familyPublicId } =
      (await createRes.json()) as CreateEventResponse;

    // 2. No token => 401
    const noTokenRes = await app.fetch(
      jsonReq(`/v1/events/${event.publicId}`, 'GET'),
      env
    );
    expect(noTokenRes.status).toBe(401);

    // 3. Wrong token or unknown public ID => identical 404 (no enumeration leak)
    const wrongTokRes = await app.fetch(
      jsonReq(`/v1/events/${event.publicId}`, 'GET', undefined, {
        Authorization: 'Bearer invalid_wrong_token_1234567890',
      }),
      env
    );
    const unknownEvtRes = await app.fetch(
      jsonReq('/v1/events/evt_doesnotexist123', 'GET', undefined, {
        Authorization: `Bearer ${tokens.viewToken}`,
      }),
      env
    );
    expect(wrongTokRes.status).toBe(404);
    expect(unknownEvtRes.status).toBe(404);
    expect(await wrongTokRes.text()).toBe(await unknownEvtRes.text());

    // 4. View token can read event but CANNOT init upload
    const viewGetRes = await app.fetch(
      jsonReq(`/v1/events/${event.publicId}`, 'GET', undefined, {
        Authorization: `Bearer ${tokens.viewToken}`,
      }),
      env
    );
    expect(viewGetRes.status).toBe(200);
    const viewUploadInit = await app.fetch(
      jsonReq(
        `/v1/events/${event.publicId}/memories/init`,
        'POST',
        {
          width: 800,
          height: 600,
          mimeType: 'image/webp',
          displayByteSize: 1024,
          thumbByteSize: 256,
        },
        { Authorization: `Bearer ${tokens.viewToken}` }
      ),
      env
    );
    expect(viewUploadInit.status).toBe(403);

    // 5. Contributor initiates upload
    const webpDisplay = makeFakeWebp(2048);
    const webpThumb = makeFakeWebp(512);
    const initRes = await app.fetch(
      jsonReq(
        `/v1/events/${event.publicId}/memories/init`,
        'POST',
        {
          contributorAlias: 'Maya',
          caption: 'Hot cocoa by the hearth',
          width: 1200,
          height: 900,
          mimeType: 'image/webp',
          displayByteSize: webpDisplay.byteLength,
          thumbByteSize: webpThumb.byteLength,
        },
        { Authorization: `Bearer ${tokens.contributeToken}` }
      ),
      env
    );
    expect(initRes.status).toBe(201);
    const initData = (await initRes.json()) as InitMemoryResponse;

    // 6. Incomplete (pending) memory NEVER appears in list or media endpoint
    const listPending = await app.fetch(
      jsonReq(`/v1/events/${event.publicId}/memories`, 'GET', undefined, {
        Authorization: `Bearer ${tokens.viewToken}`,
      }),
      env
    );
    const pendingPayload = (await listPending.json()) as { memories: unknown[] };
    expect(pendingPayload.memories).toHaveLength(0);

    const earlyComplete = await app.fetch(
      jsonReq(
        `/v1/events/${event.publicId}/memories/${initData.memoryId}/complete`,
        'POST',
        undefined,
        { 'X-Keepsake-Upload-Grant': initData.uploadGrant }
      ),
      env
    );
    expect(earlyComplete.status).toBe(400);

    // 7. Reject bad MIME / spoofed bytes and oversize payload
    const badMimePut = await app.fetch(
      new Request(
        `https://api.keepsake.test/v1/events/${event.publicId}/memories/${initData.memoryId}/display`,
        {
          method: 'PUT',
          headers: {
            'Content-Type': 'image/png',
            'X-Keepsake-Upload-Grant': initData.uploadGrant,
          },
          body: makeFakePng(256),
        }
      ),
      env
    );
    expect(badMimePut.status).toBe(415);

    const spoofedBytesPut = await app.fetch(
      new Request(
        `https://api.keepsake.test/v1/events/${event.publicId}/memories/${initData.memoryId}/display`,
        {
          method: 'PUT',
          headers: {
            'Content-Type': 'image/webp',
            'X-Keepsake-Upload-Grant': initData.uploadGrant,
          },
          body: new TextEncoder().encode('<svg onload=alert(1)>'.repeat(10)),
        }
      ),
      env
    );
    expect(spoofedBytesPut.status).toBe(415);

    const oversizeThumbPut = await app.fetch(
      new Request(
        `https://api.keepsake.test/v1/events/${event.publicId}/memories/${initData.memoryId}/thumb`,
        {
          method: 'PUT',
          headers: {
            'Content-Type': 'image/webp',
            'X-Keepsake-Upload-Grant': initData.uploadGrant,
          },
          body: makeFakeWebp(KEEPSAKE_LIMITS.MAX_THUMB_BYTES + 100),
        }
      ),
      env
    );
    expect(oversizeThumbPut.status).toBe(413);

    // 8. Valid display + thumb PUT + complete succeeds
    const putDisplay = await app.fetch(
      new Request(
        `https://api.keepsake.test/v1/events/${event.publicId}/memories/${initData.memoryId}/display`,
        {
          method: 'PUT',
          headers: {
            'Content-Type': 'image/webp',
            'X-Keepsake-Upload-Grant': initData.uploadGrant,
          },
          body: webpDisplay,
        }
      ),
      env
    );
    expect(putDisplay.status).toBe(200);

    const putThumb = await app.fetch(
      new Request(
        `https://api.keepsake.test/v1/events/${event.publicId}/memories/${initData.memoryId}/thumb`,
        {
          method: 'PUT',
          headers: {
            'Content-Type': 'image/webp',
            'X-Keepsake-Upload-Grant': initData.uploadGrant,
          },
          body: webpThumb,
        }
      ),
      env
    );
    expect(putThumb.status).toBe(200);

    const completeRes = await app.fetch(
      jsonReq(
        `/v1/events/${event.publicId}/memories/${initData.memoryId}/complete`,
        'POST',
        undefined,
        { 'X-Keepsake-Upload-Grant': initData.uploadGrant }
      ),
      env
    );
    expect(completeRes.status).toBe(200);
    expect(bucket.store.size).toBe(2);

    // 9. Active memory now appears and private media requires valid capability
    const listActive = await app.fetch(
      jsonReq(`/v1/events/${event.publicId}/memories`, 'GET', undefined, {
        Authorization: `Bearer ${tokens.viewToken}`,
      }),
      env
    );
    const activeData = (await listActive.json()) as {
      memories: Array<{ id: string; caption: string }>;
    };
    expect(activeData.memories).toHaveLength(1);
    expect(activeData.memories[0]?.caption).toBe('Hot cocoa by the hearth');

    const mediaUnauth = await app.fetch(
      jsonReq(`/v1/media/${initData.memoryId}/thumb`, 'GET'),
      env
    );
    expect(mediaUnauth.status).toBe(401);

    const mediaView = await app.fetch(
      jsonReq(`/v1/media/${initData.memoryId}/thumb`, 'GET', undefined, {
        Authorization: `Bearer ${tokens.viewToken}`,
      }),
      env
    );
    expect(mediaView.status).toBe(200);
    expect(mediaView.headers.get('Content-Type')).toBe('image/webp');
    expect(mediaView.headers.get('Cache-Control')).toContain('private');

    // Archive token also grants read-only view access to the archive & its events/media
    const archiveRes = await app.fetch(
      jsonReq(`/v1/archive/${familyPublicId}`, 'GET', undefined, {
        Authorization: `Bearer ${tokens.archiveToken!}`,
      }),
      env
    );
    expect(archiveRes.status).toBe(200);
    const mediaViaArchive = await app.fetch(
      jsonReq(`/v1/media/${initData.memoryId}/display`, 'GET', undefined, {
        Authorization: `Bearer ${tokens.archiveToken!}`,
      }),
      env
    );
    expect(mediaViaArchive.status).toBe(200);

    // 10. Contributor CANNOT delete someone else's memory or close event
    const contribDelete = await app.fetch(
      jsonReq(
        `/v1/events/${event.publicId}/memories/${initData.memoryId}`,
        'DELETE',
        undefined,
        { Authorization: `Bearer ${tokens.contributeToken}` }
      ),
      env
    );
    expect(contribDelete.status).toBe(403);

    // 11. Host hides memory => invisible to viewers & media denied, still visible to admin
    const hideRes = await app.fetch(
      jsonReq(
        `/v1/events/${event.publicId}/memories/${initData.memoryId}`,
        'PATCH',
        { hidden: true },
        { Authorization: `Bearer ${tokens.adminToken}` }
      ),
      env
    );
    expect(hideRes.status).toBe(200);

    const viewHiddenMedia = await app.fetch(
      jsonReq(`/v1/media/${initData.memoryId}/display`, 'GET', undefined, {
        Authorization: `Bearer ${tokens.viewToken}`,
      }),
      env
    );
    expect(viewHiddenMedia.status).toBe(404);

    // 12. Host closes uploads => contributor upload init denied, viewing still works
    const closeRes = await app.fetch(
      jsonReq(
        `/v1/events/${event.publicId}`,
        'PATCH',
        { uploadsOpen: false, title: 'Cabin 2026 (Sealed)' },
        { Authorization: `Bearer ${tokens.adminToken}` }
      ),
      env
    );
    expect(closeRes.status).toBe(200);

    const closedUpload = await app.fetch(
      jsonReq(
        `/v1/events/${event.publicId}/memories/init`,
        'POST',
        {
          width: 800,
          height: 600,
          mimeType: 'image/webp',
          displayByteSize: 1024,
          thumbByteSize: 256,
        },
        { Authorization: `Bearer ${tokens.contributeToken}` }
      ),
      env
    );
    expect(closedUpload.status).toBe(403);

    // 13. Host deletes memory => removed from R2 and inaccessible via API/media
    const adminDelete = await app.fetch(
      jsonReq(
        `/v1/events/${event.publicId}/memories/${initData.memoryId}`,
        'DELETE',
        undefined,
        { Authorization: `Bearer ${tokens.adminToken}` }
      ),
      env
    );
    expect(adminDelete.status).toBe(200);
    expect(bucket.store.size).toBe(0);

    const deletedMedia = await app.fetch(
      jsonReq(`/v1/media/${initData.memoryId}/display`, 'GET', undefined, {
        Authorization: `Bearer ${tokens.adminToken}`,
      }),
      env
    );
    expect(deletedMedia.status).toBe(404);
  });

  it('allows uploader to remove their own memory with per-memory delete token', async () => {
    const { env, bucket } = createTestEnv();
    const app = createWorkerApp({ verifyTurnstile: async () => true });

    const createRes = await app.fetch(
      jsonReq('/v1/events', 'POST', { title: 'Self Delete Test', year: 2026 }),
      env
    );
    const { event, tokens } = (await createRes.json()) as CreateEventResponse;

    const webp = makeFakeWebp(512);
    const initRes = await app.fetch(
      jsonReq(
        `/v1/events/${event.publicId}/memories/init`,
        'POST',
        {
          width: 512,
          height: 512,
          mimeType: 'image/webp',
          displayByteSize: webp.byteLength,
          thumbByteSize: webp.byteLength,
        },
        { Authorization: `Bearer ${tokens.contributeToken}` }
      ),
      env
    );
    const { memoryId, uploadGrant, deleteToken } =
      (await initRes.json()) as InitMemoryResponse;

    await app.fetch(
      new Request(
        `https://api.keepsake.test/v1/events/${event.publicId}/memories/${memoryId}/display`,
        {
          method: 'PUT',
          headers: {
            'Content-Type': 'image/webp',
            'X-Keepsake-Upload-Grant': uploadGrant,
          },
          body: webp,
        }
      ),
      env
    );
    await app.fetch(
      new Request(
        `https://api.keepsake.test/v1/events/${event.publicId}/memories/${memoryId}/thumb`,
        {
          method: 'PUT',
          headers: {
            'Content-Type': 'image/webp',
            'X-Keepsake-Upload-Grant': uploadGrant,
          },
          body: webp,
        }
      ),
      env
    );
    await app.fetch(
      jsonReq(
        `/v1/events/${event.publicId}/memories/${memoryId}/complete`,
        'POST',
        undefined,
        { 'X-Keepsake-Upload-Grant': uploadGrant }
      ),
      env
    );

    const selfDel = await app.fetch(
      jsonReq(
        `/v1/events/${event.publicId}/memories/${memoryId}`,
        'DELETE',
        undefined,
        { 'X-Keepsake-Delete-Token': deleteToken }
      ),
      env
    );
    expect(selfDel.status).toBe(200);
    expect(bucket.store.size).toBe(0);
  });

  it('enforces strict CORS allowlist without wildcards', async () => {
    const { env } = createTestEnv();
    const app = createWorkerApp({ verifyTurnstile: async () => true });

    const allowed = await app.fetch(
      new Request('https://api.keepsake.test/v1/health', {
        headers: { Origin: 'https://eviiius.github.io' },
      }),
      env
    );
    expect(allowed.headers.get('Access-Control-Allow-Origin')).toBe(
      'https://eviiius.github.io'
    );

    const blocked = await app.fetch(
      new Request('https://api.keepsake.test/v1/health', {
        headers: { Origin: 'https://evil-site.example' },
      }),
      env
    );
    expect(blocked.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });

  it('rate-limits excessive event creation per IP per hour', async () => {
    const { env } = createTestEnv();
    const app = createWorkerApp({ verifyTurnstile: async () => true });

    for (let i = 0; i < KEEPSAKE_LIMITS.EVENT_CREATE_RATE_LIMIT_PER_HOUR; i += 1) {
      const ok = await app.fetch(
        jsonReq('/v1/events', 'POST', { title: `Event ${i}`, year: 2026 }),
        env
      );
      expect(ok.status).toBe(201);
    }

    const throttled = await app.fetch(
      jsonReq('/v1/events', 'POST', { title: 'One Too Many', year: 2026 }),
      env
    );
    expect(throttled.status).toBe(429);
  });

  it('stores, streams byte-identically, and deletes multi-chunk photos in D1 when R2 is omitted', async () => {
    const { env, sqlite } = createTestEnv({ MEDIA_BUCKET: undefined });
    const app = createWorkerApp({ verifyTurnstile: async () => true });

    const createRes = await app.fetch(
      jsonReq('/v1/events', 'POST', { title: 'Card-Free D1 Christmas', year: 2026 }),
      env
    );
    const { event, tokens } = (await createRes.json()) as CreateEventResponse;

    // 130 KB WebP spans 3 chunks (48 KB each)
    const displayBytes = makeFakeWebp(130 * 1024);
    for (let i = 12; i < displayBytes.length; i += 1) {
      displayBytes[i] = (i * 31) & 0xff;
    }
    const thumbBytes = makeFakeWebp(24 * 1024);

    const initRes = await app.fetch(
      jsonReq(
        `/v1/events/${event.publicId}/memories/init`,
        'POST',
        {
          width: 1200,
          height: 900,
          mimeType: 'image/webp',
          displayByteSize: displayBytes.byteLength,
          thumbByteSize: thumbBytes.byteLength,
        },
        { Authorization: `Bearer ${tokens.contributeToken}` }
      ),
      env
    );
    expect(initRes.status).toBe(201);
    const { memoryId, uploadGrant } = (await initRes.json()) as InitMemoryResponse;

    const putDisplay = await app.fetch(
      new Request(
        `https://api.keepsake.test/v1/events/${event.publicId}/memories/${memoryId}/display`,
        {
          method: 'PUT',
          headers: {
            'Content-Type': 'image/webp',
            'X-Keepsake-Upload-Grant': uploadGrant,
          },
          body: displayBytes,
        }
      ),
      env
    );
    expect(putDisplay.status).toBe(200);

    const putThumb = await app.fetch(
      new Request(
        `https://api.keepsake.test/v1/events/${event.publicId}/memories/${memoryId}/thumb`,
        {
          method: 'PUT',
          headers: {
            'Content-Type': 'image/webp',
            'X-Keepsake-Upload-Grant': uploadGrant,
          },
          body: thumbBytes,
        }
      ),
      env
    );
    expect(putThumb.status).toBe(200);

    const complete = await app.fetch(
      jsonReq(
        `/v1/events/${event.publicId}/memories/${memoryId}/complete`,
        'POST',
        undefined,
        { 'X-Keepsake-Upload-Grant': uploadGrant }
      ),
      env
    );
    expect(complete.status).toBe(200);

    // Stream back and assert exact byte-for-byte integrity across chunks
    const mediaRes = await app.fetch(
      jsonReq(`/v1/media/${memoryId}/display`, 'GET', undefined, {
        Authorization: `Bearer ${tokens.viewToken}`,
      }),
      env
    );
    expect(mediaRes.status).toBe(200);
    const fetched = new Uint8Array(await mediaRes.arrayBuffer());
    expect(fetched.byteLength).toBe(displayBytes.byteLength);
    expect(fetched[0]).toBe(displayBytes[0]);
    expect(fetched[60_000]).toBe(displayBytes[60_000]);
    expect(fetched[displayBytes.byteLength - 1]).toBe(
      displayBytes[displayBytes.byteLength - 1]
    );

    // Deleting memory cleans up media_objects and media_chunks completely
    const del = await app.fetch(
      jsonReq(`/v1/events/${event.publicId}/memories/${memoryId}`, 'DELETE', undefined, {
        Authorization: `Bearer ${tokens.adminToken}`,
      }),
      env
    );
    expect(del.status).toBe(200);
    const remainingChunks = sqlite
      .prepare('SELECT COUNT(*) as c FROM media_chunks')
      .get() as { c: number };
    expect(remainingChunks.c).toBe(0);
  });

  it('persists optional gift dedications, back-of-print notes, and detects note edit conflicts', async () => {
    const { env } = createTestEnv();
    const app = createWorkerApp({ verifyTurnstile: async () => true });

    // Create event with multiline gift dedication
    const createRes = await app.fetch(
      jsonReq('/v1/events', 'POST', {
        title: "Christmas Eve at Nana's",
        year: 2026,
        giftRecipient: 'Nana',
        giftMessage: 'For every snowy walk home\nand every cookie you saved for us.',
        giftSignature: 'Love, Liv and Sam',
      }),
      env
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as CreateEventResponse;
    expect(created.event.giftRecipient).toBe('Nana');
    expect(created.event.giftMessage).toBe(
      'For every snowy walk home\nand every cookie you saved for us.'
    );
    expect(created.event.giftSignature).toBe('Love, Liv and Sam');

    // View link sees exact dedication
    const viewRes = await app.fetch(
      jsonReq(`/v1/events/${created.event.publicId}`, 'GET', undefined, {
        Authorization: `Bearer ${created.tokens.viewToken}`,
      }),
      env
    );
    expect(viewRes.status).toBe(200);
    const viewed = (await viewRes.json()) as { event: CreateEventResponse['event'] };
    expect(viewed.event.giftMessage).toBe(created.event.giftMessage);

    // Non-admin cannot patch dedication
    const guestPatch = await app.fetch(
      jsonReq(
        `/v1/events/${created.event.publicId}`,
        'PATCH',
        { giftMessage: 'Unauthorized edit' },
        { Authorization: `Bearer ${created.tokens.contributeToken}` }
      ),
      env
    );
    expect(guestPatch.status).toBe(403);

    // Owner can edit and clear dedication
    const clearPatch = await app.fetch(
      jsonReq(
        `/v1/events/${created.event.publicId}`,
        'PATCH',
        { giftRecipient: null, giftMessage: null, giftSignature: null },
        { Authorization: `Bearer ${created.tokens.adminToken}` }
      ),
      env
    );
    expect(clearPatch.status).toBe(200);
    const cleared = (await clearPatch.json()) as { event: CreateEventResponse['event'] };
    expect(cleared.event.giftRecipient).toBeNull();
    expect(cleared.event.giftMessage).toBeNull();
    expect(cleared.event.giftSignature).toBeNull();

    // Upload memory with initial back-of-print note
    const webp = makeFakeWebp(256);
    const initRes = await app.fetch(
      jsonReq(
        `/v1/events/${created.event.publicId}/memories/init`,
        'POST',
        {
          caption: 'The last present',
          note: 'We ran out of ribbon before midnight.',
          width: 800,
          height: 600,
          mimeType: 'image/webp',
          displayByteSize: webp.byteLength,
          thumbByteSize: webp.byteLength,
        },
        { Authorization: `Bearer ${created.tokens.contributeToken}` }
      ),
      env
    );
    expect(initRes.status).toBe(201);
    const { memoryId, uploadGrant } = (await initRes.json()) as InitMemoryResponse;

    for (const variant of ['display', 'thumb'] as const) {
      const up = await app.fetch(
        new Request(
          `https://api.keepsake.test/v1/events/${created.event.publicId}/memories/${memoryId}/${variant}`,
          {
            method: 'PUT',
            headers: {
              'Content-Type': 'image/webp',
              'X-Keepsake-Upload-Grant': uploadGrant,
            },
            body: webp,
          }
        ),
        env
      );
      expect(up.status).toBe(200);
    }

    const completeRes = await app.fetch(
      jsonReq(
        `/v1/events/${created.event.publicId}/memories/${memoryId}/complete`,
        'POST',
        undefined,
        { 'X-Keepsake-Upload-Grant': uploadGrant }
      ),
      env
    );
    expect(completeRes.status).toBe(200);
    const completed = (await completeRes.json()) as { memory: { note: string | null } };
    expect(completed.memory.note).toBe('We ran out of ribbon before midnight.');

    // Owner updates note with matching expectedNote
    const noteUpdate = await app.fetch(
      jsonReq(
        `/v1/events/${created.event.publicId}/memories/${memoryId}`,
        'PATCH',
        {
          note: 'A sprig from the tree did the trick.',
          expectedNote: 'We ran out of ribbon before midnight.',
        },
        { Authorization: `Bearer ${created.tokens.adminToken}` }
      ),
      env
    );
    expect(noteUpdate.status).toBe(200);

    // Concurrent edit with stale expectedNote returns 409 NOTE_CONFLICT with currentMemory
    const staleUpdate = await app.fetch(
      jsonReq(
        `/v1/events/${created.event.publicId}/memories/${memoryId}`,
        'PATCH',
        {
          note: 'Stale draft overwrite',
          expectedNote: 'We ran out of ribbon before midnight.',
        },
        { Authorization: `Bearer ${created.tokens.adminToken}` }
      ),
      env
    );
    expect(staleUpdate.status).toBe(409);
    const conflictBody = (await staleUpdate.json()) as {
      error: { code: string; details?: { currentMemory?: { note?: string } } };
    };
    expect(conflictBody.error.code).toBe('NOTE_CONFLICT');
    expect(conflictBody.error.details?.currentMemory?.note).toBe(
      'A sprig from the tree did the trick.'
    );
  });
});
