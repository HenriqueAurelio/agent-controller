import { useCallback, useEffect, useRef, useState } from 'react';

// Speaking in place of typing. Browsers only hand over the microphone on a secure page (https, or
// this same computer); elsewhere the microphone key of the phone's keyboard does the same.

interface Recognition extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
}
interface ResultEvent extends Event {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
}

const engine = (): (new () => Recognition) | undefined => {
  const w = window as unknown as Record<string, (new () => Recognition) | undefined>;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};
export const canDictate = (): boolean => window.isSecureContext && engine() !== undefined;

export function useDictation(language: string, onText: (text: string) => void) {
  const [listening, setListening] = useState(false);
  const current = useRef<Recognition | null>(null);
  useEffect(() => () => current.current?.abort(), []);

  const toggle = useCallback(() => {
    if (current.current) {
      current.current.stop();
      return;
    }
    const Engine = engine();
    if (!Engine) return;
    const recognition = new Engine();
    recognition.lang = language;
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.addEventListener('result', (event) => {
      onText(
        Array.from((event as ResultEvent).results, (r) => r[0]?.transcript ?? '')
          .join('')
          .trim(),
      );
    });
    const end = () => {
      current.current = null;
      setListening(false);
    };
    recognition.addEventListener('end', end);
    recognition.addEventListener('error', end);
    current.current = recognition;
    setListening(true);
    recognition.start();
  }, [language, onText]);
  return { listening, toggle };
}
