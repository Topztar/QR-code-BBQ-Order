/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  isFirestoreInternalAssertionError,
  handleFirestoreAssertionError,
  resetFirestoreAssertionGuardForTests,
} from '../firestoreAssertionGuard';

describe('firestoreAssertionGuard (ca9 / b815 non-blocking reload prompt)', () => {
  beforeEach(() => {
    resetFirestoreAssertionGuardForTests();
  });

  afterEach(() => {
    resetFirestoreAssertionGuardForTests();
    vi.restoreAllMocks();
  });

  it('identifies Firestore ca9/b815 internal assertion errors and ignores regular errors', () => {
    expect(
      isFirestoreInternalAssertionError(
        new Error('FIRESTORE (12.14.0) INTERNAL ASSERTION FAILED: Unexpected state (ID: ca9) CONTEXT: {"ve":-1}')
      )
    ).toBe(true);
    expect(
      isFirestoreInternalAssertionError(
        'FIRESTORE (12.14.0) INTERNAL ASSERTION FAILED: Unexpected state (ID: b815)'
      )
    ).toBe(true);
    expect(isFirestoreInternalAssertionError(new Error('Missing or insufficient permissions'))).toBe(false);
    expect(isFirestoreInternalAssertionError(new Error('Network error'))).toBe(false);
    expect(isFirestoreInternalAssertionError(null)).toBe(false);
  });

  it('deduplicates cascading b815 storms into one banner, one error log, and one telemetry event', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const onReload = vi.fn();
    const events: string[] = [];
    const listener = (e: Event) => {
      events.push((e as CustomEvent<{ message: string }>).detail.message);
    };
    window.addEventListener('sabay_firestore_assertion_fatal', listener);

    const ca9 = new Error('FIRESTORE (12.14.0) INTERNAL ASSERTION FAILED: Unexpected state (ID: ca9)');
    const b815 = new Error('FIRESTORE (12.14.0) INTERNAL ASSERTION FAILED: Unexpected state (ID: b815)');

    expect(handleFirestoreAssertionError(ca9, onReload)).toBe(true);
    for (let i = 0; i < 10; i++) {
      expect(handleFirestoreAssertionError(b815, onReload)).toBe(true);
    }

    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(events).toHaveLength(1);
    expect(document.querySelectorAll('#firestore-assertion-recovery-banner')).toHaveLength(1);

    const reloadBtn = document.getElementById('firestore-assertion-reload-btn') as HTMLButtonElement;
    expect(reloadBtn).toBeTruthy();
    reloadBtn.click();
    expect(onReload).toHaveBeenCalledTimes(1);

    const dismissBtn = document.getElementById('firestore-assertion-dismiss-btn') as HTMLButtonElement;
    dismissBtn.click();
    expect(document.getElementById('firestore-assertion-recovery-banner')).toBeNull();

    // Subsequent cascading b815 after dismiss does not re-spawn banner
    expect(handleFirestoreAssertionError(b815, onReload)).toBe(true);
    expect(document.getElementById('firestore-assertion-recovery-banner')).toBeNull();

    window.removeEventListener('sabay_firestore_assertion_fatal', listener);
  });
});
