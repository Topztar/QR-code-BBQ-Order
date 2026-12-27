/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useKdsAudio } from '../useKdsAudio';
import { resetKdsAudioStateForTests } from '../../utils/kdsAudio';
import { resetKdsAudioLeaderManagerForTests } from '../../utils/kdsAudioLeader';
import { safeSessionStorage } from '../../lib/safeStorage';

describe('useKdsAudio runtime unlock detection', () => {
  const originalBC = (globalThis as any).BroadcastChannel;

  beforeEach(() => {
    (globalThis as any).BroadcastChannel = undefined;
    resetKdsAudioStateForTests();
    resetKdsAudioLeaderManagerForTests();
    safeSessionStorage.clear();
  });

  afterEach(() => {
    resetKdsAudioStateForTests();
    resetKdsAudioLeaderManagerForTests();
    (globalThis as any).BroadcastChannel = originalBC;
    vi.restoreAllMocks();
  });

  it('initializes audioNeedsUnlock=true after reload even when sessionStorage says unlocked, and clears on handleUnlockAudio', async () => {
    safeSessionStorage.setItem('kds-audio-unlocked', 'true');

    let state: AudioContextState = 'suspended';
    (window as any).AudioContext = class MockAudioContext {
      get state() {
        return state;
      }
      resume = vi.fn(async () => {
        state = 'running';
      });
      close = vi.fn(async () => {});
    };
    (window as any).speechSynthesis = {
      speaking: false,
      pending: false,
      paused: false,
      onvoiceschanged: null,
      speak: vi.fn(),
      cancel: vi.fn(),
      pause: vi.fn(),
      resume: vi.fn(),
      getVoices: vi.fn(() => []),
    };

    const { result } = renderHook(() => useKdsAudio('zh'));

    // Runtime AudioContext is not running yet -> MUST require unlock
    expect(result.current.audioNeedsUnlock).toBe(true);

    await act(async () => {
      const ok = await result.current.handleUnlockAudio();
      expect(ok).toBe(true);
    });

    expect(result.current.audioNeedsUnlock).toBe(false);
  });
});
