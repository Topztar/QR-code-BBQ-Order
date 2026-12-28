/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const mockGetAppCheckTokenSafe = vi.fn();

vi.mock('../firebase', () => ({
  getAppCheckTokenSafe: (...args: any[]) => mockGetAppCheckTokenSafe(...args),
}));

import { getAuthHeader, resetAppCheckCacheForTests } from '../api';

describe('api.ts App Check in-flight deduplication and backoff', () => {
  beforeEach(() => {
    resetAppCheckCacheForTests();
    mockGetAppCheckTokenSafe.mockReset();
    (window as any).__FIREBASE_APPCHECK_KEY__ = 'test-recaptcha-key';
  });

  afterEach(() => {
    resetAppCheckCacheForTests();
    delete (window as any).__FIREBASE_APPCHECK_KEY__;
    vi.restoreAllMocks();
  });

  it('deduplicates concurrent App Check token requests and logs failure warning only once', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mockGetAppCheckTokenSafe.mockImplementation(
      () => new Promise((_, reject) => setTimeout(() => reject(new Error('appCheck/recaptcha-error')), 10))
    );

    const results = await Promise.all([
      getAuthHeader(),
      getAuthHeader(),
      getAuthHeader(),
      getAuthHeader(),
    ]);

    expect(mockGetAppCheckTokenSafe).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledTimes(1);
    results.forEach((h) => expect(h['X-Firebase-AppCheck']).toBeUndefined());

    // Subsequent call within 60s backoff skips immediately
    await getAuthHeader();
    expect(mockGetAppCheckTokenSafe).toHaveBeenCalledTimes(1);
  });
});
