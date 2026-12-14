import {
  KEEPSAKE_LIMITS,
  type AllowedImageMimeType,
} from '@keepsake/shared';

export interface ScaledDimensions {
  width: number;
  height: number;
}

export interface ProcessedImageDerivatives {
  displayBlob: Blob;
  thumbBlob: Blob;
  displayWidth: number;
  displayHeight: number;
  thumbWidth: number;
  thumbHeight: number;
  mimeType: AllowedImageMimeType;
  previewObjectUrl: string;
}

export class ImageProcessingError extends Error {
  readonly code:
    | 'FILE_TOO_LARGE'
    | 'UNSUPPORTED_FORMAT'
    | 'DECODE_FAILED'
    | 'DERIVATIVE_TOO_LARGE';

  constructor(
    code:
      | 'FILE_TOO_LARGE'
      | 'UNSUPPORTED_FORMAT'
      | 'DECODE_FAILED'
      | 'DERIVATIVE_TOO_LARGE',
    message: string
  ) {
    super(message);
    this.code = code;
  }
}

/**
 * Pure dimension scaling helper ensuring long edge never exceeds `maxLongEdge`
 * and never upscales small images.
 */
export function calculateScaledDimensions(
  srcWidth: number,
  srcHeight: number,
  maxLongEdge: number
): ScaledDimensions {
  if (srcWidth <= 0 || srcHeight <= 0 || maxLongEdge <= 0) {
    throw new Error('Image dimensions and maxLongEdge must be positive integers.');
  }

  const longEdge = Math.max(srcWidth, srcHeight);
  if (longEdge <= maxLongEdge) {
    return {
      width: Math.max(1, Math.round(srcWidth)),
      height: Math.max(1, Math.round(srcHeight)),
    };
  }

  const scale = maxLongEdge / longEdge;
  return {
    width: Math.max(1, Math.round(srcWidth * scale)),
    height: Math.max(1, Math.round(srcHeight * scale)),
  };
}

const HEIC_HINTS = new Set([
  'image/heic',
  'image/heif',
  'image/heic-sequence',
  'image/heif-sequence',
]);

export function validateSourceFile(file: File): void {
  if (file.size === 0) {
    throw new ImageProcessingError(
      'DECODE_FAILED',
      'That photo appears to be empty. Please choose another image.'
    );
  }

  if (file.size > KEEPSAKE_LIMITS.MAX_SOURCE_FILE_BYTES) {
    const limitMb = Math.round(
      KEEPSAKE_LIMITS.MAX_SOURCE_FILE_BYTES / (1024 * 1024)
    );
    throw new ImageProcessingError(
      'FILE_TOO_LARGE',
      `Please select a photo smaller than ${limitMb} MB.`
    );
  }

  const lowerType = file.type.toLowerCase();
  const lowerName = file.name.toLowerCase();
  if (
    lowerType &&
    !lowerType.startsWith('image/') &&
    !lowerName.match(/\.(jpe?g|png|webp|gif|avif|heic|heif)$/)
  ) {
    throw new ImageProcessingError(
      'UNSUPPORTED_FORMAT',
      'Please pick a JPEG, PNG, or WebP photograph.'
    );
  }
}

let cachedWebpSupport: boolean | null = null;

function supportsWebpCanvasExport(): boolean {
  if (cachedWebpSupport !== null) return cachedWebpSupport;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 2;
    canvas.height = 2;
    cachedWebpSupport = canvas
      .toDataURL('image/webp')
      .startsWith('data:image/webp');
  } catch {
    cachedWebpSupport = false;
  }
  return cachedWebpSupport;
}

async function decodeImageSource(
  file: File
): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  // Prefer createImageBitmap with EXIF orientation normalization where available
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, {
        imageOrientation: 'from-image',
      });
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        close: () => bitmap.close(),
      };
    } catch {
      // Fall through to HTMLImageElement decode
    }
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image element failed to decode.'));
      el.src = objectUrl;
    });
    return {
      source: img,
      width: img.naturalWidth,
      height: img.naturalHeight,
      close: () => URL.revokeObjectURL(objectUrl),
    };
  } catch {
    URL.revokeObjectURL(objectUrl);
    const lowerType = file.type.toLowerCase();
    const lowerName = file.name.toLowerCase();
    if (
      HEIC_HINTS.has(lowerType) ||
      lowerName.endsWith('.heic') ||
      lowerName.endsWith('.heif')
    ) {
      throw new ImageProcessingError(
        'UNSUPPORTED_FORMAT',
        'This browser cannot decode HEIC photos directly. On iPhone/Mac, export as JPEG or set Camera → Formats → Most Compatible.'
      );
    }
    throw new ImageProcessingError(
      'DECODE_FAILED',
      'We could not read that image format. Please choose a JPEG, PNG, or WebP photo.'
    );
  }
}

async function renderToBlob(
  source: CanvasImageSource,
  width: number,
  height: number,
  mimeType: AllowedImageMimeType,
  quality: number
): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) {
    throw new ImageProcessingError(
      'DECODE_FAILED',
      'Your browser could not initialize a 2D canvas to prepare this photo.'
    );
  }

  // Fill warm white behind transparent PNGs and strip EXIF via fresh canvas draw
  ctx.fillStyle = '#FAF8F4';
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, width, height);

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), mimeType, quality)
  );

  // Release backing buffer promptly on mobile browsers
  canvas.width = 0;
  canvas.height = 0;

  if (!blob) {
    throw new ImageProcessingError(
      'DECODE_FAILED',
      'Failed to encode compressed image derivative.'
    );
  }
  return blob;
}

async function encodeWithinBudget(
  source: CanvasImageSource,
  width: number,
  height: number,
  mimeType: AllowedImageMimeType,
  initialQuality: number,
  maxBytes: number
): Promise<Blob> {
  let quality = initialQuality;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const blob = await renderToBlob(source, width, height, mimeType, quality);
    if (blob.size <= maxBytes) {
      return blob;
    }
    quality = Math.max(0.42, quality - 0.12);
  }

  throw new ImageProcessingError(
    'DERIVATIVE_TOO_LARGE',
    'This image remained larger than the upload limit after compression. Please pick a simpler photo.'
  );
}

/**
 * Decodes a user-selected image entirely in the browser, draws into fresh canvases
 * (normalizing EXIF orientation and stripping all original EXIF metadata including GPS),
 * and produces a 1600px display derivative + 512px 3D/grid thumbnail.
 * The untouched original file NEVER leaves the browser.
 */
export async function processPhotoForKeepsake(
  file: File
): Promise<ProcessedImageDerivatives> {
  validateSourceFile(file);

  const decoded = await decodeImageSource(file);
  try {
    const useWebp = supportsWebpCanvasExport();
    const mimeType: AllowedImageMimeType = useWebp ? 'image/webp' : 'image/jpeg';

    const displayDims = calculateScaledDimensions(
      decoded.width,
      decoded.height,
      KEEPSAKE_LIMITS.DISPLAY_MAX_LONG_EDGE
    );
    const thumbDims = calculateScaledDimensions(
      decoded.width,
      decoded.height,
      KEEPSAKE_LIMITS.THUMB_MAX_LONG_EDGE
    );

    const displayQuality = useWebp
      ? KEEPSAKE_LIMITS.DISPLAY_WEBP_QUALITY
      : KEEPSAKE_LIMITS.DISPLAY_JPEG_QUALITY;
    const thumbQuality = useWebp
      ? KEEPSAKE_LIMITS.THUMB_WEBP_QUALITY
      : KEEPSAKE_LIMITS.THUMB_JPEG_QUALITY;

    const [displayBlob, thumbBlob] = await Promise.all([
      encodeWithinBudget(
        decoded.source,
        displayDims.width,
        displayDims.height,
        mimeType,
        displayQuality,
        KEEPSAKE_LIMITS.MAX_DISPLAY_BYTES
      ),
      encodeWithinBudget(
        decoded.source,
        thumbDims.width,
        thumbDims.height,
        mimeType,
        thumbQuality,
        KEEPSAKE_LIMITS.MAX_THUMB_BYTES
      ),
    ]);

    const previewObjectUrl = URL.createObjectURL(thumbBlob);

    return {
      displayBlob,
      thumbBlob,
      displayWidth: displayDims.width,
      displayHeight: displayDims.height,
      thumbWidth: thumbDims.width,
      thumbHeight: thumbDims.height,
      mimeType,
      previewObjectUrl,
    };
  } finally {
    decoded.close();
  }
}
