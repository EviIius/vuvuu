import type { CreateEventResponse, RuntimeMode } from '@keepsake/shared';
import { CloudflareApiClient, type KeepsakeDataClient } from './client';
import { DemoIndexedDbClient } from '../local-mode/indexedDbClient';

const GUEST_ID_KEY = 'keepsake:guest-id';
const GUEST_ALIAS_KEY = 'keepsake:guest-alias';
const DELETE_TOKENS_KEY = 'keepsake:memory-delete-tokens';
const HOST_KEYCHAIN_KEY = 'keepsake:host-keychain';

export interface StoredHostBundle {
  eventPublicId: string;
  familyPublicId: string;
  viewToken: string;
  contributeToken: string;
  adminToken: string;
  archiveToken?: string;
  familyAdminToken?: string;
}

export function getApiBaseUrl(): string | null {
  const raw = import.meta.env.VITE_API_BASE_URL?.trim();
  return raw && raw.length > 0 ? raw : null;
}

export function getTurnstileSiteKey(): string | null {
  const raw = import.meta.env.VITE_TURNSTILE_SITE_KEY?.trim();
  return raw && raw.length > 0 ? raw : null;
}

export function getRuntimeMode(): RuntimeMode {
  return getApiBaseUrl() ? 'shared' : 'demo';
}

let singletonClient: KeepsakeDataClient | null = null;

export function getDataClient(): KeepsakeDataClient {
  if (!singletonClient) {
    const apiBase = getApiBaseUrl();
    singletonClient = apiBase
      ? new CloudflareApiClient(apiBase)
      : new DemoIndexedDbClient();
  }
  return singletonClient;
}

/**
 * Local UX-only disposable guest ID (NEVER treated as authorization).
 */
export function getLocalGuestId(): string {
  try {
    const existing = window.localStorage.getItem(GUEST_ID_KEY);
    if (existing) return existing;
    const arr = new Uint8Array(12);
    crypto.getRandomValues(arr);
    const id = Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
    window.localStorage.setItem(GUEST_ID_KEY, id);
    return id;
  } catch {
    return 'ephemeral-guest';
  }
}

export function getSavedGuestAlias(): string {
  try {
    return window.localStorage.getItem(GUEST_ALIAS_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveGuestAlias(alias: string): void {
  try {
    const trimmed = alias.trim();
    if (trimmed) {
      window.localStorage.setItem(GUEST_ALIAS_KEY, trimmed);
    } else {
      window.localStorage.removeItem(GUEST_ALIAS_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

function readJsonMap<T>(key: string): Record<string, T> {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, T>;
  } catch {
    return {};
  }
}

function writeJsonMap<T>(key: string, value: Record<string, T>): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

export function saveMemoryDeleteToken(memoryId: string, deleteToken: string): void {
  const map = readJsonMap<string>(DELETE_TOKENS_KEY);
  map[memoryId] = deleteToken;
  writeJsonMap(DELETE_TOKENS_KEY, map);
}

export function getMemoryDeleteToken(memoryId: string): string | null {
  const map = readJsonMap<string>(DELETE_TOKENS_KEY);
  return map[memoryId] ?? null;
}

export function removeMemoryDeleteToken(memoryId: string): void {
  const map = readJsonMap<string>(DELETE_TOKENS_KEY);
  if (memoryId in map) {
    delete map[memoryId];
    writeJsonMap(DELETE_TOKENS_KEY, map);
  }
}

/**
 * Stores links created by the host in the host's own browser so they can
 * easily switch between viewer/contributor QR codes or open their archive.
 * Guest browsers never receive host tokens.
 */
export function saveHostBundle(
  eventPublicId: string,
  familyPublicId: string,
  tokens: CreateEventResponse['tokens']
): void {
  const map = readJsonMap<StoredHostBundle>(HOST_KEYCHAIN_KEY);
  const existingForFamily = Object.values(map).find(
    (b) => b.familyPublicId === familyPublicId
  );
  map[eventPublicId] = {
    eventPublicId,
    familyPublicId,
    viewToken: tokens.viewToken,
    contributeToken: tokens.contributeToken,
    adminToken: tokens.adminToken,
    archiveToken: tokens.archiveToken ?? existingForFamily?.archiveToken,
    familyAdminToken:
      tokens.familyAdminToken ?? existingForFamily?.familyAdminToken,
  };
  writeJsonMap(HOST_KEYCHAIN_KEY, map);
}

export function getHostBundle(eventPublicId: string): StoredHostBundle | null {
  const map = readJsonMap<StoredHostBundle>(HOST_KEYCHAIN_KEY);
  return map[eventPublicId] ?? null;
}

export function removeHostBundle(eventPublicId: string): void {
  const map = readJsonMap<StoredHostBundle>(HOST_KEYCHAIN_KEY);
  if (eventPublicId in map) {
    delete map[eventPublicId];
    writeJsonMap(HOST_KEYCHAIN_KEY, map);
  }
}
