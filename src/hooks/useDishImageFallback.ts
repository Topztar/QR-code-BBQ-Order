import React, { useState, useCallback } from 'react';

type ImageStage = 'avif' | 'primary' | 'fallback' | 'failed';

export interface UseDishImageFallbackOptions {
  avifSrc?: string | null;
  primarySrc?: string | null;
  fallbackSrc?: string | null;
  logContext?: string;
}

export interface UseDishImageFallbackResult {
  stage: ImageStage;
  isFailed: boolean;
  showAvifSource: boolean;
  avifSrc: string;
  currentSrc: string;
  imgKey: string;
  handleError: (e: React.SyntheticEvent<HTMLImageElement>) => void;
}

function normalizeUrl(value?: string | null): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function useDishImageFallback({
  avifSrc,
  primarySrc,
  fallbackSrc,
  logContext,
}: UseDishImageFallbackOptions): UseDishImageFallbackResult {
  const cleanAvif = normalizeUrl(avifSrc);
  const cleanPrimary = normalizeUrl(primarySrc);
  const cleanFallback = normalizeUrl(fallbackSrc);
  const effectiveFallback = cleanFallback && cleanFallback !== cleanPrimary ? cleanFallback : '';

  const resetKey = `${cleanAvif}|${cleanPrimary}|${effectiveFallback}`;
  const initialStage: ImageStage = cleanAvif
    ? 'avif'
    : cleanPrimary
      ? 'primary'
      : effectiveFallback
        ? 'fallback'
        : 'failed';

  const [state, setState] = useState<{ key: string; stage: ImageStage }>({
    key: resetKey,
    stage: initialStage,
  });

  const stage: ImageStage = state.key === resetKey ? state.stage : initialStage;

  const isFailed = stage === 'failed';
  const showAvifSource =
    stage === 'avif' && Boolean(cleanAvif) && Boolean(cleanPrimary || effectiveFallback);

  const currentSrc =
    stage === 'avif'
      ? cleanPrimary || effectiveFallback || cleanAvif
      : stage === 'primary'
        ? cleanPrimary
        : stage === 'fallback'
          ? effectiveFallback
          : '';

  const imgKey = `${stage}:${currentSrc}`;

  const handleError = useCallback(
    (e: React.SyntheticEvent<HTMLImageElement>) => {
      const failedSrc = e.currentTarget.currentSrc || e.currentTarget.src || '';
      let nextStage: ImageStage;

      if (stage === 'avif') {
        if (showAvifSource) {
          if (cleanPrimary && failedSrc === cleanPrimary) {
            nextStage = effectiveFallback ? 'fallback' : 'failed';
          } else {
            nextStage = cleanPrimary ? 'primary' : effectiveFallback ? 'fallback' : 'failed';
          }
        } else {
          nextStage = 'failed';
        }
      } else if (stage === 'primary') {
        nextStage = effectiveFallback ? 'fallback' : 'failed';
      } else {
        nextStage = 'failed';
      }

      setState({ key: resetKey, stage: nextStage });

      if (nextStage === 'failed') {
        console.warn(`${logContext || '[DishImage Error]'}, URL: ${failedSrc}`);
      }
    },
    [stage, showAvifSource, cleanPrimary, effectiveFallback, resetKey, logContext]
  );

  return {
    stage,
    isFailed,
    showAvifSource,
    avifSrc: cleanAvif,
    currentSrc,
    imgKey,
    handleError,
  };
}
