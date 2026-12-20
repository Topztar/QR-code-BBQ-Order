import React, { lazy } from 'react';
import { attemptChunkRecovery, isChunkLoadError } from './chunkRecovery';

// Wrapper for lazy loading with retry to prevent chunk load errors causing black screens
export const resilientLazy = <T extends React.ComponentType<any>>(
  componentImport: () => Promise<{ default: T }>
) =>
  lazy(async () => {
    try {
      const component = await componentImport();
      return component;
    } catch (error: any) {
      if (isChunkLoadError(error)) {
        const reloaded = await attemptChunkRecovery(error, 'resilientLazy');
        if (reloaded) {
          // If we dispatched a reload, wait briefly to let the browser navigate away.
          // If navigation is blocked or canceled, we reject so the ErrorBoundary can show a fallback.
          await new Promise(resolve => setTimeout(resolve, 3000));
        }
      }
      throw error; // Throw so Suspense doesn't hang forever
    }
  });
