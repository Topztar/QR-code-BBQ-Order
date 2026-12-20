import { useState, useCallback, useEffect, useRef } from 'react';

export interface UseKdsDictationParams {
  onUpdateQuickNotes?: (
    orderId: string,
    quickNotes: string
  ) => Promise<{ success: boolean; error?: string }>;
}

export function useKdsDictation({ onUpdateQuickNotes }: UseKdsDictationParams) {
  const [dictatingOrderId, setDictatingOrderId] = useState<string | null>(null);
  const [isDictating, setIsDictating] = useState<boolean>(false);
  const [dictatedText, setDictatedText] = useState<string>('');
  const [noteError, setNoteError] = useState<string | null>(null);
  const speechRecRef = useRef<any>(null);

  useEffect(() => {
    return () => {
      if (speechRecRef.current) {
        try {
          speechRecRef.current.stop();
        } catch {}
      }
    };
  }, []);

  const startDictation = useCallback((orderId: string) => {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setDictatingOrderId(orderId);
      setNoteError('此瀏覽器未支援語音辨識，請手動鍵入。');
      setIsDictating(false);
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.lang = 'zh-TW';
      recognition.continuous = false;
      recognition.interimResults = true;

      recognition.onstart = () => {
        setIsDictating(true);
        setNoteError(null);
      };

      recognition.onresult = (event: any) => {
        const transcript = Array.from(event.results)
          .map((result: any) => result[0].transcript)
          .join('');
        setDictatedText(transcript);
      };

      recognition.onerror = (event: any) => {
        setNoteError(`語音識別異常: ${event.error}`);
        setIsDictating(false);
      };

      recognition.onend = () => {
        setIsDictating(false);
      };

      speechRecRef.current = recognition;
      setDictatingOrderId(orderId);
      setDictatedText('');
      recognition.start();
    } catch (e: any) {
      setDictatingOrderId(orderId);
      setNoteError(`無法啟動麥克風: ${e.message}`);
      setIsDictating(false);
    }
  }, []);

  const cancelDictation = useCallback(() => {
    if (speechRecRef.current) {
      try {
        speechRecRef.current.stop();
      } catch {}
      speechRecRef.current = null;
    }
    setDictatingOrderId(null);
    setIsDictating(false);
    setDictatedText('');
    setNoteError(null);
  }, []);

  const stopRecordingAndParse = useCallback(() => {
    if (speechRecRef.current) {
      try {
        speechRecRef.current.stop();
      } catch {}
    }
    setIsDictating(false);
  }, []);

  const saveDictatedNote = useCallback(
    async (orderId: string) => {
      if (onUpdateQuickNotes && dictatedText.trim()) {
        await onUpdateQuickNotes(orderId, dictatedText.trim());
      }
      cancelDictation();
    },
    [onUpdateQuickNotes, dictatedText, cancelDictation]
  );

  const clearQuickNote = useCallback(
    async (orderId: string) => {
      if (onUpdateQuickNotes) {
        await onUpdateQuickNotes(orderId, '');
      }
    },
    [onUpdateQuickNotes]
  );

  return {
    dictatingOrderId,
    isDictating,
    dictatedText,
    setDictatedText,
    noteError,
    startDictation,
    cancelDictation,
    stopRecordingAndParse,
    saveDictatedNote,
    clearQuickNote,
  };
}
