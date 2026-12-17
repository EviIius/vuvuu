import type { AllowedImageMimeType, ThemeId } from '@keepsake/shared';

export interface Env {
  DB: D1Database;
  /** Optional private R2 bucket; when omitted, compressed derivatives store safely in D1 media_objects/media_chunks. */
  MEDIA_BUCKET?: R2Bucket;
  TURNSTILE_SECRET?: string;
  ALLOWED_ORIGINS?: string;
  APP_ENV?: string;
  /** Test/dev-only flag; ignored when APP_ENV === 'production'. */
  ALLOW_UNVERIFIED_DEV_TURNSTILE?: string;
}

export interface FamilyRow {
  id: string;
  public_id: string;
  archive_token_hash: string;
  admin_token_hash: string;
  display_name: string | null;
  created_at: string;
  deleted_at: string | null;
}

export interface EventRow {
  id: string;
  family_id: string | null;
  public_id: string;
  year: number;
  title: string;
  theme_id: ThemeId;
  gift_recipient?: string | null;
  gift_message?: string | null;
  gift_signature?: string | null;
  view_token_hash: string;
  contribute_token_hash: string;
  admin_token_hash: string;
  uploads_open: number;
  memory_cap: number;
  created_at: string;
  closed_at: string | null;
  deleted_at: string | null;
}

export interface MemoryRow {
  id: string;
  event_id: string;
  display_object_key: string;
  thumb_object_key: string;
  contributor_alias: string | null;
  caption: string | null;
  note?: string | null;
  width: number;
  height: number;
  mime_type: AllowedImageMimeType;
  byte_size: number;
  status: 'pending' | 'active' | 'failed';
  upload_grant_hash: string | null;
  upload_grant_expires_at: string | null;
  delete_token_hash: string | null;
  display_uploaded: number;
  thumb_uploaded: number;
  created_at: string;
  hidden_at: string | null;
  deleted_at: string | null;
}

export class HttpError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: Record<string, unknown>;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface ApiDependencies {
  verifyTurnstile?: (
    token: string | undefined,
    remoteIp: string | null,
    env: Env
  ) => Promise<boolean>;
  now?: () => Date;
}
