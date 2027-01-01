import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { translator, type Translate } from '@shared/i18n';
import type { PhoneState } from '@shared/remote';

export const StateContext = createContext<PhoneState | null>(null);

export function usePhone(): { state: PhoneState; t: Translate } {
  const state = useContext(StateContext);
  if (!state) throw new Error('outside of the state');
  const t = useMemo(() => translator(state.language), [state.language]);
  return { state, t };
}

/** Before the computer answers, the language is the one of the phone. */
export function phoneLanguage(): 'pt-BR' | 'en' | 'es' {
  const wanted = navigator.language.toLowerCase();
  return wanted.startsWith('pt') ? 'pt-BR' : wanted.startsWith('es') ? 'es' : 'en';
}

/** Which screen is open is in the address, so that the back button of the phone works. */
export function useHash(): string {
  const [hash, setHash] = useState(() => location.hash.slice(1));
  useEffect(() => {
    const read = () => setHash(location.hash.slice(1));
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);
  return hash;
}

/** Runs now and again every `ms`, only while the page is in sight. */
export function usePolling(run: () => void, ms: number): void {
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === 'visible') run();
    };
    tick();
    const timer = setInterval(tick, ms);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [run, ms]);
}
