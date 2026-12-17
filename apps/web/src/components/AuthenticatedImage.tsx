import { RefreshCw } from 'lucide-react';
import { useEffect, useState, type CSSProperties } from 'react';
import type { MemoryRecord } from '@keepsake/shared';
import { formatMemoryAltText } from '../accessibility/hooks';
import { getDataClient } from '../backend/runtime';
import { isSampleMemory, resolvePublicAssetUrl } from '../demo/sampleMemories';

interface AuthenticatedImageProps {
  memory: MemoryRecord;
  variant: 'display' | 'thumb';
  token: string | null;
  className?: string;
  style?: CSSProperties;
  altOverride?: string;
  onNaturalDimensions?: (width: number, height: number) => void;
  onLoadStatusChange?: (status: 'loading' | 'ready' | 'error') => void;
}

/**
 * Renders an authenticated event photo OR an isolated bundled public sample photo.
 * For `variant="display"`, shows the fast 512px thumbnail immediately while the full-res
 * display asset loads, reports exact decoded naturalWidth/naturalHeight for zero-letterbox
 * paper matting, and offers a clear inline Retry if the image fails.
 */
export function AuthenticatedImage({
  memory,
  variant,
  token,
  className,
  style,
  altOverride,
  onNaturalDimensions,
  onLoadStatusChange,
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
    onLoadStatusChange?.('loading');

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
      onLoadStatusChange?.('error');
      return () => {
        active = false;
      };
    }

    const client = getDataClient();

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
        if (active) {
          setFailed(true);
          onLoadStatusChange?.('error');
        }
      });

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    memory.id,
    memory.thumbPath,
    memory.displayPath,
    variant,
    token,
    isSample,
    attempt,
  ]);

  const alt = altOverride ?? (isSample ? memory.imageAlt : formatMemoryAltText(memory));

  if (failed) {
    return (
      <div
        className={`auth-image-fallback ${className ?? ''}`}
        style={style}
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
            className="paper-link-btn"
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
        style={style}
        aria-hidden="true"
      />
    );
  }

  return (
    <img
      src={activeSrc}
      alt={alt}
      className={`${className ?? ''} ${!src && thumbFallbackSrc ? 'is-upgrading' : ''}`}
      style={style}
      width={memory.width}
      height={memory.height}
      loading={variant === 'thumb' ? 'lazy' : 'eager'}
      decoding="async"
      onLoad={(e) => {
        const img = e.currentTarget;
        if (img.naturalWidth > 0 && img.naturalHeight > 0) {
          onNaturalDimensions?.(img.naturalWidth, img.naturalHeight);
        }
        if (src) {
          onLoadStatusChange?.('ready');
        }
      }}
      onError={() => {
        if (src) {
          setFailed(true);
          onLoadStatusChange?.('error');
        }
      }}
    />
  );
}
