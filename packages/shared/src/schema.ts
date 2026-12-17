import { z } from 'zod';
import {
  ALLOWED_IMAGE_MIME_TYPES,
  countGraphemes,
  DEFAULT_THEME_ID,
  KEEPSAKE_LIMITS,
  THEME_IDS,
} from './constants.js';

const optionalTrimmedString = (max: number) =>
  z
    .string()
    .transform((s) => s.trim())
    .refine((s) => countGraphemes(s) <= max, {
      message: `Must be at most ${max} characters.`,
    })
    .transform((s) => (s.length === 0 ? null : s))
    .nullable()
    .optional();

const optionalTrimmedMultilineString = (max: number) =>
  z
    .string()
    .transform((s) => s.replace(/\r\n?/g, '\n').trim())
    .refine((s) => countGraphemes(s) <= max, {
      message: `Must be at most ${max} characters.`,
    })
    .transform((s) => (s.length === 0 ? null : s))
    .nullable()
    .optional();

export const ThemeIdSchema = z.enum(THEME_IDS);

export const AllowedMimeTypeSchema = z.enum(ALLOWED_IMAGE_MIME_TYPES);

export const CreateEventRequestSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Please give your Keepsake a title.')
    .refine((s) => countGraphemes(s) <= KEEPSAKE_LIMITS.MAX_TITLE_LENGTH, {
      message: `Title must be ${KEEPSAKE_LIMITS.MAX_TITLE_LENGTH} characters or fewer.`,
    }),
  year: z
    .number()
    .int()
    .min(KEEPSAKE_LIMITS.MIN_EVENT_YEAR)
    .max(KEEPSAKE_LIMITS.MAX_EVENT_YEAR),
  themeId: ThemeIdSchema.default(DEFAULT_THEME_ID),
  familyDisplayName: optionalTrimmedString(KEEPSAKE_LIMITS.MAX_FAMILY_NAME_LENGTH),
  giftRecipient: optionalTrimmedString(KEEPSAKE_LIMITS.MAX_GIFT_RECIPIENT_LENGTH),
  giftMessage: optionalTrimmedMultilineString(KEEPSAKE_LIMITS.MAX_GIFT_MESSAGE_LENGTH),
  giftSignature: optionalTrimmedString(KEEPSAKE_LIMITS.MAX_GIFT_SIGNATURE_LENGTH),
  existingFamilyPublicId: z
    .string()
    .trim()
    .regex(/^fam_[A-Za-z0-9_-]{8,40}$/)
    .optional(),
  existingFamilyAdminToken: z.string().trim().min(16).max(128).optional(),
  turnstileToken: z.string().trim().max(2048).optional(),
});

export const InitMemoryRequestSchema = z.object({
  contributorAlias: optionalTrimmedString(KEEPSAKE_LIMITS.MAX_ALIAS_LENGTH),
  caption: optionalTrimmedString(KEEPSAKE_LIMITS.MAX_CAPTION_LENGTH),
  note: optionalTrimmedMultilineString(KEEPSAKE_LIMITS.MAX_MEMORY_NOTE_LENGTH),
  width: z.number().int().min(16).max(KEEPSAKE_LIMITS.DISPLAY_MAX_LONG_EDGE),
  height: z.number().int().min(16).max(KEEPSAKE_LIMITS.DISPLAY_MAX_LONG_EDGE),
  mimeType: AllowedMimeTypeSchema,
  displayByteSize: z
    .number()
    .int()
    .min(64)
    .max(KEEPSAKE_LIMITS.MAX_DISPLAY_BYTES),
  thumbByteSize: z
    .number()
    .int()
    .min(64)
    .max(KEEPSAKE_LIMITS.MAX_THUMB_BYTES),
});

export const PatchEventRequestSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1)
      .refine((s) => countGraphemes(s) <= KEEPSAKE_LIMITS.MAX_TITLE_LENGTH, {
        message: `Title must be ${KEEPSAKE_LIMITS.MAX_TITLE_LENGTH} characters or fewer.`,
      })
      .optional(),
    uploadsOpen: z.boolean().optional(),
    giftRecipient: optionalTrimmedString(KEEPSAKE_LIMITS.MAX_GIFT_RECIPIENT_LENGTH),
    giftMessage: optionalTrimmedMultilineString(KEEPSAKE_LIMITS.MAX_GIFT_MESSAGE_LENGTH),
    giftSignature: optionalTrimmedString(KEEPSAKE_LIMITS.MAX_GIFT_SIGNATURE_LENGTH),
  })
  .refine(
    (v) =>
      v.title !== undefined ||
      v.uploadsOpen !== undefined ||
      v.giftRecipient !== undefined ||
      v.giftMessage !== undefined ||
      v.giftSignature !== undefined,
    {
      message: 'At least one field must be updated.',
    }
  );

export const PatchMemoryRequestSchema = z
  .object({
    hidden: z.boolean().optional(),
    note: optionalTrimmedMultilineString(KEEPSAKE_LIMITS.MAX_MEMORY_NOTE_LENGTH),
    expectedNote: z.string().nullable().optional(),
  })
  .refine((v) => v.hidden !== undefined || v.note !== undefined, {
    message: 'At least one field must be updated.',
  });

export const PortableKeepsakePackageSchema = z.object({
  format: z.literal('keepsake-local-v1'),
  exportedAt: z.string(),
  family: z.object({
    publicId: z.string().min(4).max(64),
    displayName: z.string().max(KEEPSAKE_LIMITS.MAX_FAMILY_NAME_LENGTH).nullable(),
  }),
  event: z.object({
    publicId: z.string().min(4).max(64),
    year: z.number().int().min(KEEPSAKE_LIMITS.MIN_EVENT_YEAR).max(KEEPSAKE_LIMITS.MAX_EVENT_YEAR),
    title: z.string().min(1).max(KEEPSAKE_LIMITS.MAX_TITLE_LENGTH),
    themeId: ThemeIdSchema,
    giftRecipient: optionalTrimmedString(KEEPSAKE_LIMITS.MAX_GIFT_RECIPIENT_LENGTH),
    giftMessage: optionalTrimmedMultilineString(KEEPSAKE_LIMITS.MAX_GIFT_MESSAGE_LENGTH),
    giftSignature: optionalTrimmedString(KEEPSAKE_LIMITS.MAX_GIFT_SIGNATURE_LENGTH),
    uploadsOpen: z.boolean(),
    createdAt: z.string(),
  }),
  memories: z
    .array(
      z.object({
        id: z.string().min(4).max(64),
        contributorAlias: z.string().max(KEEPSAKE_LIMITS.MAX_ALIAS_LENGTH).nullable(),
        caption: z.string().max(KEEPSAKE_LIMITS.MAX_CAPTION_LENGTH).nullable(),
        note: optionalTrimmedMultilineString(KEEPSAKE_LIMITS.MAX_MEMORY_NOTE_LENGTH),
        width: z.number().int().min(16).max(KEEPSAKE_LIMITS.DISPLAY_MAX_LONG_EDGE),
        height: z.number().int().min(16).max(KEEPSAKE_LIMITS.DISPLAY_MAX_LONG_EDGE),
        mimeType: AllowedMimeTypeSchema,
        createdAt: z.string(),
        hidden: z.boolean(),
        displayDataUrl: z.string().startsWith('data:image/'),
        thumbDataUrl: z.string().startsWith('data:image/'),
      })
    )
    .max(KEEPSAKE_LIMITS.HARD_EVENT_MEMORY_CAP),
});
