import { describe, expect, it } from 'vitest';
import {
  buildArchiveEventHash,
  buildArchiveHash,
  buildEventHash,
  buildFullCapabilityUrl,
  buildManageHash,
  CreateEventRequestSchema,
  InitMemoryRequestSchema,
  KEEPSAKE_LIMITS,
  parseHashRoute,
  resolvePermissions,
} from '../index.js';

describe('parseHashRoute', () => {
  it('parses root and empty hashes as home', () => {
    expect(parseHashRoute('')).toEqual({ kind: 'home' });
    expect(parseHashRoute('#')).toEqual({ kind: 'home' });
    expect(parseHashRoute('#/')).toEqual({ kind: 'home' });
  });

  it('parses event capability URLs', () => {
    const hash = buildEventHash('evt_7FH3abc123', 'Vj82secretToken123456');
    expect(parseHashRoute(hash)).toEqual({
      kind: 'event',
      publicId: 'evt_7FH3abc123',
      token: 'Vj82secretToken123456',
    });
  });

  it('parses manage host URLs', () => {
    const hash = buildManageHash('evt_7FH3abc123', 'Nw20adminSecret123456');
    expect(parseHashRoute(hash)).toEqual({
      kind: 'manage',
      publicId: 'evt_7FH3abc123',
      token: 'Nw20adminSecret123456',
    });
  });

  it('parses archive and archive-event URLs', () => {
    const archiveHash = buildArchiveHash('fam_9KA2xyz987', 'Qx18archiveSecret123');
    expect(parseHashRoute(archiveHash)).toEqual({
      kind: 'archive',
      familyPublicId: 'fam_9KA2xyz987',
      token: 'Qx18archiveSecret123',
    });

    const yearHash = buildArchiveEventHash(
      'fam_9KA2xyz987',
      'Qx18archiveSecret123',
      'evt_2026abcd'
    );
    expect(parseHashRoute(yearHash)).toEqual({
      kind: 'archive-event',
      familyPublicId: 'fam_9KA2xyz987',
      token: 'Qx18archiveSecret123',
      eventPublicId: 'evt_2026abcd',
    });
  });

  it('rejects malformed or short tokens', () => {
    expect(parseHashRoute('#/e/evt_12345/ab').kind).toBe('invalid');
    expect(parseHashRoute('#/e/evt_12345/bad token!').kind).toBe('invalid');
    expect(parseHashRoute('#/unknown/route').kind).toBe('invalid');
  });

  it('builds full capability URL cleanly without leaking old queries', () => {
    const url = buildFullCapabilityUrl(
      'https://example.github.io/vuvuu/?foo=bar#old',
      buildEventHash('evt_123456', 'tok_abcdef123456')
    );
    expect(url).toBe('https://example.github.io/vuvuu/#/e/evt_123456/tok_abcdef123456');
  });
});

describe('resolvePermissions', () => {
  it('denies everything for null role', () => {
    expect(resolvePermissions(null, true)).toEqual({
      canView: false,
      canContribute: false,
      canModerate: false,
      canManageEvent: false,
      canViewArchive: false,
    });
  });

  it('grants view-only access for view and archive roles', () => {
    expect(resolvePermissions('view', true).canContribute).toBe(false);
    expect(resolvePermissions('view', true).canView).toBe(true);
    expect(resolvePermissions('archive', true).canViewArchive).toBe(true);
    expect(resolvePermissions('archive', true).canContribute).toBe(false);
  });

  it('respects uploadsOpen for contributors but allows admin even when closed', () => {
    expect(resolvePermissions('contribute', true).canContribute).toBe(true);
    expect(resolvePermissions('contribute', false).canContribute).toBe(false);
    expect(resolvePermissions('contribute', true).canModerate).toBe(false);
    expect(resolvePermissions('admin', false).canContribute).toBe(true);
    expect(resolvePermissions('admin', false).canModerate).toBe(true);
  });
});

describe('schemas', () => {
  it('validates create event payload and normalizes optional fields', () => {
    const parsed = CreateEventRequestSchema.parse({
      title: '  Christmas at Nana’s  ',
      year: 2026,
      familyDisplayName: '   ',
    });
    expect(parsed.title).toBe('Christmas at Nana’s');
    expect(parsed.themeId).toBe('snowglobe');
    expect(parsed.familyDisplayName).toBeNull();
  });

  it('enforces upload derivative limits and caption length', () => {
    expect(() =>
      InitMemoryRequestSchema.parse({
        caption: 'x'.repeat(KEEPSAKE_LIMITS.MAX_CAPTION_LENGTH + 1),
        width: 1200,
        height: 900,
        mimeType: 'image/webp',
        displayByteSize: 200_000,
        thumbByteSize: 50_000,
      })
    ).toThrow();

    expect(() =>
      InitMemoryRequestSchema.parse({
        width: 1600,
        height: 1200,
        mimeType: 'image/webp',
        displayByteSize: KEEPSAKE_LIMITS.MAX_DISPLAY_BYTES + 1,
        thumbByteSize: 50_000,
      })
    ).toThrow();
  });
});
