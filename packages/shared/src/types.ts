import type { AllowedImageMimeType, ThemeId } from './constants.js';

export type CapabilityRole = 'view' | 'contribute' | 'admin' | 'archive';

export type MemoryStatus = 'pending' | 'active' | 'failed';

export type RuntimeMode = 'demo' | 'shared';

export interface EventRecord {
  publicId: string;
  familyPublicId: string | null;
  familyDisplayName: string | null;
  year: number;
  title: string;
  themeId: ThemeId;
  giftRecipient: string | null;
  giftMessage: string | null;
  giftSignature: string | null;
  uploadsOpen: boolean;
  memoryCount: number;
  memoryCap: number;
  createdAt: string;
  closedAt: string | null;
  role: CapabilityRole;
}

export interface MemoryRecord {
  id: string;
  eventPublicId: string;
  contributorAlias: string | null;
  caption: string | null;
  note: string | null;
  width: number;
  height: number;
  mimeType: AllowedImageMimeType;
  byteSize: number;
  createdAt: string;
  hidden: boolean;
  /** Relative or absolute API paths when in shared mode; unused in demo mode where client resolves IndexedDB blobs. */
  displayPath: string;
  thumbPath: string;
}

export interface CreateEventRequest {
  title: string;
  year: number;
  themeId?: ThemeId;
  familyDisplayName?: string;
  giftRecipient?: string | null;
  giftMessage?: string | null;
  giftSignature?: string | null;
  /** Optional: attach this new year to an existing family archive using an admin capability. */
  existingFamilyPublicId?: string;
  existingFamilyAdminToken?: string;
  /** Cloudflare Turnstile client token (required in shared production mode). */
  turnstileToken?: string;
}

export interface CreateEventResponse {
  event: EventRecord;
  tokens: {
    viewToken: string;
    contributeToken: string;
    adminToken: string;
    archiveToken?: string;
    familyAdminToken?: string;
  };
  familyPublicId: string;
}

export interface InitMemoryRequest {
  contributorAlias?: string | null;
  caption?: string | null;
  note?: string | null;
  width: number;
  height: number;
  mimeType: AllowedImageMimeType;
  displayByteSize: number;
  thumbByteSize: number;
}

export interface InitMemoryResponse {
  memoryId: string;
  uploadGrant: string;
  expiresAt: string;
  deleteToken: string;
}

export interface CompleteMemoryResponse {
  memory: MemoryRecord;
}

export interface PatchEventRequest {
  title?: string;
  uploadsOpen?: boolean;
  giftRecipient?: string | null;
  giftMessage?: string | null;
  giftSignature?: string | null;
}

export interface PatchMemoryRequest {
  hidden?: boolean;
  note?: string | null;
  /** Optional optimistic concurrency check when editing a note. */
  expectedNote?: string | null;
}

export interface ArchiveEventEntry {
  publicId: string;
  year: number;
  title: string;
  themeId: ThemeId;
  memoryCount: number;
  uploadsOpen: boolean;
  createdAt: string;
  previewMemoryId: string | null;
}

export interface ArchiveResponse {
  familyPublicId: string;
  displayName: string | null;
  createdAt: string;
  events: ArchiveEventEntry[];
}

export interface PortableKeepsakeMemory {
  id: string;
  contributorAlias: string | null;
  caption: string | null;
  note?: string | null;
  width: number;
  height: number;
  mimeType: AllowedImageMimeType;
  createdAt: string;
  hidden: boolean;
  displayDataUrl: string;
  thumbDataUrl: string;
}

export interface PortableKeepsakePackage {
  format: 'keepsake-local-v1';
  exportedAt: string;
  family: {
    publicId: string;
    displayName: string | null;
  };
  event: {
    publicId: string;
    year: number;
    title: string;
    themeId: ThemeId;
    giftRecipient?: string | null;
    giftMessage?: string | null;
    giftSignature?: string | null;
    uploadsOpen: boolean;
    createdAt: string;
  };
  memories: PortableKeepsakeMemory[];
}
