import { useEffect, useRef, useState } from 'react';
import { translator } from '@shared/i18n';
import type { PhoneState } from '@shared/remote';
import { ApiError, deviceName, get, post } from './api';
import { phoneLanguage, StateContext, useHash } from './context';
import { NewSession } from './NewSession';
import { SessionList } from './SessionList';
import { SessionPage } from './SessionPage';

type Link = 'connecting' | 'on' | 'lost' | 'unpaired' | 'bad-code';

/** The app on the phone: pairs once, then follows the computer while it is open. */
export function PhoneApp() {
  const [state, setState] = useState<PhoneState | null>(null);
  const [link, setLink] = useState<Link>('connecting');
  const hash = useHash();
  const pairing = useRef(false);

  useEffect(() => {
    let source: EventSource | null = null;
    let retry: number | undefined;
    let gone = false;

    const connect = () => {
      if (gone) return;
      source?.close();
      source = new EventSource('/api/events');
      source.addEventListener('state', (event) => {
        setState(JSON.parse((event as MessageEvent<string>).data) as PhoneState);
        setLink('on');
      });
      source.onerror = () => {
        source?.close();
        clearTimeout(retry);
        // Refused or out of reach? Only a plain request tells one from the other.
        get<PhoneState>('state').then(
          () => (retry = window.setTimeout(connect, 1000)),
          (err: unknown) => {
            if (gone) return;
            if (err instanceof ApiError && err.status === 401) {
              setLink('unpaired');
              return;
            }
            setLink('lost');
            retry = window.setTimeout(connect, 4000);
          },
        );
      };
    };
    // The code in the address is good for one use: it must not be tried twice, nor stay there.
    const code = /^pair=([\w-]+)$/.exec(location.hash.slice(1))?.[1];
    if (code) {
      if (!pairing.current) {
        pairing.current = true;
        history.replaceState(null, '', '/');
        post('pair', { code, name: deviceName() }).then(
          () => location.reload(),
          () => setLink('bad-code'),
        );
      }
    } else if (!pairing.current) connect();

    // A phone that slept comes back with a dead connection that does not know it is dead.
    const wake = () => {
      if (document.visibilityState === 'visible' && !pairing.current) connect();
    };
    document.addEventListener('visibilitychange', wake);
    return () => {
      gone = true;
      source?.close();
      clearTimeout(retry);
      document.removeEventListener('visibilitychange', wake);
    };
  }, []);

  const t = translator(state?.language ?? phoneLanguage());
  useEffect(() => {
    if (state) document.documentElement.lang = state.language;
  }, [state]);

  if (link === 'unpaired' || link === 'bad-code') {
    return (
      <main className="notice">
        <h1>Aurelium</h1>
        <p>{t(link === 'bad-code' ? 'phoneApp.badCode' : 'phoneApp.unpaired')}</p>
        <p className="muted">{t('phoneApp.howToPair')}</p>
      </main>
    );
  }
  if (!state) {
    return (
      <main className="notice">
        <h1>Aurelium</h1>
        <p>{t(link === 'lost' ? 'phoneApp.lost' : 'phoneApp.connecting')}</p>
      </main>
    );
  }
  const session = hash.startsWith('s=')
    ? state.sessions.find((s) => s.id === hash.slice(2))
    : undefined;
  return (
    <StateContext value={state}>
      {link === 'lost' && (
        <div className="lost" role="status">
          {t('phoneApp.lost')}
        </div>
      )}
      {hash === 'new' ? (
        <NewSession />
      ) : session ? (
        <SessionPage key={session.id} session={session} />
      ) : (
        <SessionList />
      )}
    </StateContext>
  );
}
