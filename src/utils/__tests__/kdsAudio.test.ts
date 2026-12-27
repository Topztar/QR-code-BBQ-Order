/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  speakUtterance,
  stopSpeech,
  unlockAudio,
  bindOneTimeAudioUnlock,
  isAudioContextRunning,
  resetKdsAudioStateForTests,
} from '../kdsAudio';
import { safeSessionStorage } from '../../lib/safeStorage';

function installMockAudioContext(initialState: AudioContextState = 'suspended') {
  let state: AudioContextState = initialState;
  const resume = vi.fn().mockImplementation(async () => {
    state = 'running';
  });
  const close = vi.fn().mockResolvedValue(undefined);

  class MockAudioContext {
    get state() {
      return state;
    }
    currentTime = 0;
    destination = {};
    resume = resume;
    close = close;
    createOscillator = vi.fn(() => ({
      type: 'sine',
      frequency: { setValueAtTime: vi.fn() },
      connect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
    }));
    createGain = vi.fn(() => ({
      gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() },
      connect: vi.fn(),
    }));
  }

  (window as any).AudioContext = MockAudioContext;
  return { resume, close, getState: () => state };
}

function installMockSpeechSynthesis() {
  const synth = {
    speaking: false,
    pending: false,
    paused: false,
    onvoiceschanged: null,
    speak: vi.fn(() => {
      synth.speaking = true;
    }),
    cancel: vi.fn(() => {
      synth.speaking = false;
      synth.pending = false;
    }),
    pause: vi.fn(),
    resume: vi.fn(),
    getVoices: vi.fn(() => [{ lang: 'zh-TW', name: 'Taiwan Mandarin' } as SpeechSynthesisVoice]),
  };
  (window as any).speechSynthesis = synth;
  (globalThis as any).SpeechSynthesisUtterance = class MockUtterance {
    text: string;
    lang = '';
    volume = 1;
    rate = 1;
    pitch = 1;
    voice: any = null;
    onend: (() => void) | null = null;
    onerror: ((err: any) => void) | null = null;
    constructor(text: string) {
      this.text = text;
    }
  };
  return synth;
}

describe('kdsAudio safety timeout, stopSpeech settlement, and unlock idempotency', () => {
  beforeEach(() => {
    resetKdsAudioStateForTests();
    safeSessionStorage.clear();
    vi.useFakeTimers();
  });

  afterEach(() => {
    resetKdsAudioStateForTests();
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('resolves hung speakUtterance via safety timeout, clears __kdsActiveUtterance, and cancels speech', async () => {
    const synth = installMockSpeechSynthesis();
    let resolved = false;

    const promise = speakUtterance('桌號 5 號有新訂單', 'zh').then(() => {
      resolved = true;
    });

    expect((window as any).__kdsActiveUtterance).toBeTruthy();
    expect(resolved).toBe(false);

    // Minimum safety timeout is 8000ms for short strings
    await vi.advanceTimersByTimeAsync(7900);
    expect(resolved).toBe(false);

    await vi.advanceTimersByTimeAsync(200);
    await promise;

    expect(resolved).toBe(true);
    expect(synth.cancel).toHaveBeenCalled();
    expect((window as any).__kdsActiveUtterance).toBeNull();
  });

  it('stopSpeech immediately settles a hanging speakUtterance Promise', async () => {
    installMockSpeechSynthesis();
    let resolved = false;

    const promise = speakUtterance('測試立即中斷', 'zh').then(() => {
      resolved = true;
    });

    expect(resolved).toBe(false);
    stopSpeech();
    await promise;

    expect(resolved).toBe(true);
    expect((window as any).__kdsActiveUtterance).toBeNull();
  });

  it('bindOneTimeAudioUnlock removes all 3 listeners on first gesture and unlockAudio is idempotent when running', async () => {
    const audio = installMockAudioContext('suspended');
    const synth = installMockSpeechSynthesis();
    const onUnlocked = vi.fn();

    const removeSpy = vi.spyOn(window, 'removeEventListener');
    const cleanup = bindOneTimeAudioUnlock(onUnlocked);

    // Fire all 3 gestures consecutively
    window.dispatchEvent(new Event('click'));
    window.dispatchEvent(new Event('keydown'));
    window.dispatchEvent(new Event('touchstart'));

    await Promise.resolve();
    await Promise.resolve();

    expect(audio.resume).toHaveBeenCalledTimes(1);
    expect(synth.resume).toHaveBeenCalledTimes(1);
    expect(onUnlocked).toHaveBeenCalledTimes(1);
    expect(removeSpy).toHaveBeenCalledWith('click', expect.any(Function));
    expect(removeSpy).toHaveBeenCalledWith('keydown', expect.any(Function));
    expect(removeSpy).toHaveBeenCalledWith('touchstart', expect.any(Function));

    // Subsequent unlockAudio() calls when already running fast-return without speechSynthesis.resume()
    const ok = await unlockAudio();
    expect(ok).toBe(true);
    expect(synth.resume).toHaveBeenCalledTimes(1);
    expect(audio.resume).toHaveBeenCalledTimes(1);

    cleanup();
  });

  it('isAudioContextRunning reflects runtime AudioContext state instead of stale sessionStorage', async () => {
    safeSessionStorage.setItem('kds-audio-unlocked', 'true');
    installMockAudioContext('suspended');
    installMockSpeechSynthesis();

    // Fresh page load: sessionStorage says true, but runtime AudioContext is not running yet
    expect(isAudioContextRunning()).toBe(false);

    const ok = await unlockAudio();
    expect(ok).toBe(true);
    expect(isAudioContextRunning()).toBe(true);
  });
});
