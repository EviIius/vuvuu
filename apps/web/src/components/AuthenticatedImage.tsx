import { RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { MemoryRecord } from '@keepsake/shared';
import { formatMemoryAltText } from '../accessibility/hooks';
import { getDataClient } from '../backend/runtime';
import { isSampleMemory, resolvePublicAssetUrl } from '../demo/sampleMemories';

interface AuthenticatedImageProps {
  memory: MemoryRecord;
  variant: 'display' | 'thumb';
  token: string | null;
  className?: string;
  altOverride?: string;
}

/**
 * Renders an authenticated event photo OR an isolated bundled public sample photo.
 * For `variant="display"`, shows the fast 512px thumbnail immediately while the full-res
 * display asset finishes loading, and offers a clear inline Retry if the full asset fails.
 */
export function AuthenticatedImage({
  memory,
  variant,
  token,
  className,
  altOverride,
}: AuthenticatedImageProps) {
  const [src, setSrc] = useState<string | null>(null);
  const [thumbFallbackSrc, setThumbFallbackSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const isSample = isSampleMemory(memory);

  useEffect(() => {
    let active = true;
    setFailed(false);
    setSrc(null);
    setThumbFallbackSrc(null);

    if (isSample) {
      const thumbUrl = resolvePublicAssetUrl(memory.thumbPath);
      const targetUrl = resolvePublicAssetUrl(
        variant === 'thumb' ? memory.thumbPath : memory.displayPath
      );
      if (variant === 'display') {
        setThumbFallbackSrc(thumbUrl);
      }
      setSrc(targetUrl);
      return () => {
        active = false;
      };
    }

    if (!token) {
      setFailed(true);
      return () => {
        active = false;
      };
    }

    const client = getDataClient();

    // Pre-populate thumbnail quickly while full-resolution display image streams in
    if (variant === 'display') {
      client
        .resolveMediaUrl(memory, 'thumb', token)
        .then((thumbUrl) => {
          if (active) setThumbFallbackSrc(thumbUrl);
        })
        .catch(() => undefined);
    }

    client
      .resolveMediaUrl(memory, variant, token)
      .then((url) => {
        if (active) setSrc(url);
      })
      .catch(() => {
        if (active) setFailed(true);
      });

    return () => {
      active = false;
    };
  }, [
    memory.id,
    memory.thumbPath,
    memory.displayPath,
    variant,
    token,
    isSample,
    attempt,
  ]);

  const alt = altOverride ?? formatMemoryAltText(memory);

  if (failed) {
    return (
      <div
        className={`auth-image-fallback ${className ?? ''}`}
        role="img"
        aria-label={alt}
      >
        {thumbFallbackSrc && (
          <img
            src={thumbFallbackSrc}
            alt={alt}
            className="auth-fallback-thumb-preview"
          />
        )}
        <div className="auth-fallback-overlay">
          <span>
            {variant === 'display' && thumbFallbackSrc
              ? 'Full-size photo could not load'
              : 'Photo could not load'}
          </span>
          <button
            type="button"
            className="ghost-pill-btn"
            onClick={(e) => {
              e.stopPropagation();
              setAttempt((n) => n + 1);
            }}
          >
            <RefreshCw size={13} aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      </div>
    );
  }

  const activeSrc = src ?? thumbFallbackSrc;

  if (!activeSrc) {
    return (
      <div
        className={`auth-image-skeleton ${className ?? ''}`}
        aria-hidden="true"
      />
    );
  }

  return (
    <img
      src={activeSrc}
      alt={alt}
      className={`${className ?? ''} ${!src && thumbFallbackSrc ? 'is-upgrading' : ''}`}
      loading={variant === 'thumb' ? 'lazy' : 'eager'}
      decoding="async"
      onError={() => {
        if (src) setFailed(true);
      }}
    />
  );
}
