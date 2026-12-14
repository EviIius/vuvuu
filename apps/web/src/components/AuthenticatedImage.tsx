import { useEffect, useState } from 'react';
import type { MemoryRecord } from '@keepsake/shared';
import { formatMemoryAltText } from '../accessibility/hooks';
import { getDataClient } from '../backend/runtime';

interface AuthenticatedImageProps {
  memory: MemoryRecord;
  variant: 'display' | 'thumb';
  token: string;
  className?: string;
}

export function AuthenticatedImage({
  memory,
  variant,
  token,
  className,
}: AuthenticatedImageProps) {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setFailed(false);
    const client = getDataClient();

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
  }, [memory, variant, token]);

  if (failed) {
    return (
      <div className={`auth-image-fallback ${className ?? ''}`} role="img" aria-label={formatMemoryAltText(memory)}>
        <span>Photo unavailable</span>
      </div>
    );
  }

  if (!src) {
    return (
      <div
        className={`auth-image-skeleton ${className ?? ''}`}
        aria-hidden="true"
      />
    );
  }

  return (
    <img
      src={src}
      alt={formatMemoryAltText(memory)}
      className={className}
      loading={variant === 'thumb' ? 'lazy' : 'eager'}
      decoding="async"
    />
  );
}
