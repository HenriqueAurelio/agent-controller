import { useState } from 'react';
import type { PhoneSession } from '@shared/remote';
import { requestText, type PermissionAsk, type PermissionChoice } from '@shared/session';
import { post } from './api';
import { usePhone } from './context';

/** What the agent asks, and the answers its menu has. */
export function PermissionCard({ session, ask }: { session: PhoneSession; ask: PermissionAsk }) {
  const { t } = usePhone();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const answer = async (choice: PermissionChoice) => {
    setBusy(true);
    try {
      const { outcome } = await post<{ outcome: string }>(`sessions/${session.id}/answer`, {
        askId: ask.id,
        choice,
      });
      setProblem(outcome === 'answered' ? '' : t('permission.stale'));
    } catch (err) {
      setProblem((err as Error).message || t('phoneApp.failed'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="permission" data-testid="phone-permission">
      <code>{requestText(ask)}</code>
      <div className="row">
        {ask.choices.map((choice) => (
          <button
            key={choice}
            className={choice === 'allow' ? 'primary' : ''}
            disabled={busy}
            onClick={() => void answer(choice)}
          >
            {t(`permission.${choice}`)}
          </button>
        ))}
      </div>
      {problem && <small role="alert">{problem}</small>}
    </div>
  );
}
