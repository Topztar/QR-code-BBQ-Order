import { useState, useEffect, useCallback, useRef } from 'react';
import { Language } from '../types';
import {
  unlockAudio,
  bindOneTimeAudioUnlock,
  isAudioContextRunning,
  playStatusBeepSound,
  announceOrderNotification,
  stopSpeech,
  playOvertimeBeepSound,
} from '../utils/kdsAudio';
import { safeStorage } from '../lib/safeStorage';
import { useKdsAudioLeader } from './useKdsAudioLeader';

const localStorage = safeStorage;

export function useKdsAudio(currentLang: Language = 'zh') {
  const {
    isLeader: isAudioLeader,
    claimLeadership: claimAudioLeader,
  } = useKdsAudioLeader();
  const [ttsEnabled, setTtsEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('kds-tts-enabled');
      return saved !== 'false';
    } catch {
      return true;
    }
  });

  // Check actual runtime AudioContext state (F5 reload resets AudioContext to suspended)
  const [audioNeedsUnlock, setAudioNeedsUnlock] = useState<boolean>(() => !isAudioContextRunning());

  const isMountedRef = useRef<boolean>(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      stopSpeech();
    };
  }, []);

  // One-time user gesture unlock listener (removes all 3 events synchronously on first interaction)
  useEffect(() => {
    if (!audioNeedsUnlock) return;
    return bindOneTimeAudioUnlock(() => {
      if (isMountedRef.current) {
        setAudioNeedsUnlock(false);
      }
    });
  }, [audioNeedsUnlock]);

  const handleUnlockAudio = useCallback(async (): Promise<boolean> => {
    const unlocked = await unlockAudio();
    if (unlocked && isMountedRef.current) {
      setAudioNeedsUnlock(false);
    }
    return unlocked;
  }, []);

  const handleToggleTts = useCallback(async () => {
    const nextState = !ttsEnabled;
    setTtsEnabled(nextState);
    try {
      localStorage.setItem('kds-tts-enabled', String(nextState));
    } catch (e) {
      console.error(e);
    }
    if (nextState) {
      await handleUnlockAudio();
      const enabledMsg: Record<Language, string> = {
        zh: '語音廣播已開啟',
        en: 'Voice readout enabled',
        ja: '音声案内を有効にしました',
        ko: '음성 안내가 켜졌습니다',
        th: 'เปิดการแจ้งเตือนด้วยเสียงแล้ว',
        vi: 'Đã bật thông báo bằng giọng nói',
        ru: 'Голосовые оповещения включены',
        es: 'Locución de voz activada'
      };
      void announceOrderNotification(enabledMsg[currentLang] || enabledMsg.zh, true, currentLang, { force: true });
    }
  }, [ttsEnabled, currentLang, handleUnlockAudio]);

  const notifyStatusChange = useCallback(() => {
    void playStatusBeepSound();
  }, []);

  return {
    ttsEnabled,
    audioNeedsUnlock,
    handleUnlockAudio,
    handleToggleTts,
    notifyStatusChange,
    announceOrderNotification,
    playOvertimeBeepSound,
    isAudioLeader,
    claimAudioLeader,
  };
}
