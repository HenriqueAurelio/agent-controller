import { useCallback, useState } from 'react';
import type { PhoneKey } from '@shared/remote';
import { get } from './api';
import { usePhone, usePolling } from './context';

const KEYS: ReadonlyArray<[PhoneKey, string]> = [
  ['up', '↑'],
  ['down', '↓'],
  ['enter', 'Enter'],
  ['escape', 'Esc'],
  ['tab', 'Tab'],
  ['shiftTab', '⇧Tab'],
  ['space', '␣'],
  ['1', '1'],
  ['2', '2'],
  ['3', '3'],
  ['4', '4'],
  ['5', '5'],
];

/** The terminal as it is now, with the keys its menus ask for. */
export function Screen({ id, onKey }: { id: string; onKey(key: PhoneKey): void }) {
  const { t } = usePhone();
  const [text, setText] = useState<string | null>(null);
  const load = useCallback(() => {
    get<{ text: string }>(`sessions/${id}/screen`).then(
      (next) => setText(next.text),
      () => {},
    );
  }, [id]);
  usePolling(load, 1500);
  return (
    <div className="screen">
      <pre aria-label={t('phoneApp.tab.screen')}>{text ?? ''}</pre>
      <div className="keys">
        {KEYS.map(([key, label]) => (
          <button
            key={key}
            onClick={() => {
              onKey(key);
              setTimeout(load, 300);
            }}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
