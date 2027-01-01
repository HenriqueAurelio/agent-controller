import { useCallback, useRef, useState } from 'react';
import { PHONE_TEXT_LIMIT } from '@shared/remote';
import { usePhone } from './context';
import { canDictate, useDictation } from './dictation';

/** A text for the agent, typed or spoken. What was written stays until it is sent. */
export function Composer(props: {
  value: string;
  onChange(text: string): void;
  label: string;
  rows?: number;
  /** With it, a button sends. */
  onSend?: () => Promise<void>;
}) {
  const { state, t } = usePhone();
  const { value, onChange, onSend } = props;
  const [busy, setBusy] = useState(false);
  // What was there before the user started to speak stays before what they say.
  const before = useRef('');
  const spoken = useCallback(
    (text: string) => onChange([before.current, text].filter(Boolean).join(' ')),
    [onChange],
  );
  const { listening, toggle } = useDictation(state.language, spoken);
  return (
    <div className="composer">
      <textarea
        aria-label={props.label}
        placeholder={props.label}
        rows={props.rows ?? 2}
        maxLength={PHONE_TEXT_LIMIT}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {canDictate() && (
        <button
          type="button"
          className={listening ? 'mic on' : 'mic'}
          aria-pressed={listening}
          aria-label={t('phoneApp.speak')}
          onClick={() => {
            before.current = value.trim();
            toggle();
          }}
        >
          🎤
        </button>
      )}
      {onSend && (
        <button
          className="primary"
          disabled={busy || !value.trim()}
          onClick={() => {
            if (listening) toggle();
            setBusy(true);
            void onSend().finally(() => setBusy(false));
          }}
        >
          {t('phoneApp.send')}
        </button>
      )}
    </div>
  );
}
