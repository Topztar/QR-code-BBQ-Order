import React from 'react';
import { useDishImageFallback } from '../../hooks/useDishImageFallback';

export interface DishPictureProps {
  avifSrc?: string | null;
  primarySrc?: string | null;
  fallbackSrc?: string | null;
  alt: string;
  className: string;
  pictureClassName?: string;
  loading?: 'lazy' | 'eager';
  decoding?: 'async' | 'sync' | 'auto';
  logContext?: string;
  fallback: React.ReactNode;
}

export const DishPicture: React.FC<DishPictureProps> = React.memo(
  ({
    avifSrc,
    primarySrc,
    fallbackSrc,
    alt,
    className,
    pictureClassName = 'w-full h-full block',
    loading,
    decoding,
    logContext,
    fallback,
  }) => {
    const {
      isFailed,
      showAvifSource,
      avifSrc: resolvedAvifSrc,
      currentSrc,
      imgKey,
      handleError,
    } = useDishImageFallback({ avifSrc, primarySrc, fallbackSrc, logContext });

    if (isFailed) {
      return <>{fallback}</>;
    }

    return (
      <picture className={pictureClassName}>
        {showAvifSource && <source srcSet={resolvedAvifSrc} type="image/avif" />}
        <img
          key={imgKey}
          src={currentSrc}
          loading={loading}
          decoding={decoding}
          alt={alt}
          className={className}
          referrerPolicy="no-referrer"
          onError={handleError}
        />
      </picture>
    );
  }
);
