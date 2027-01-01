import type { SessionView } from '@shared/session';
import { useT } from '../lib/i18n';
import { sendQueueFailure, skipQueueItem } from './QueueDialog';

/** Why the queue of the session stopped, and what the user can do about it. */
export function QueueBanner({ session, onOpen }: { session: SessionView; onOpen(): void }) {
  const t = useT();
  const reason = session.queue?.blockedBy;
  if (reason !== 'checksFailed' && reason !== 'noChecks' && reason !== 'sendFailed') return null;
  return (
    <div className="banner queue-banner" role="alert" data-testid="queue-banner">
      <span>{t(`queue.banner.${reason}`)}</span>
      {reason === 'checksFailed' && (
        <button
          title={t('queue.sendFailureHint')}
          onClick={() => void sendQueueFailure(session.id).catch(() => {})}
        >
          {t('queue.sendFailure')}
        </button>
      )}
      <button onClick={() => void skipQueueItem(session.id).catch(() => {})}>
        {t('queue.skip')}
      </button>
      <button onClick={() => void window.api.invoke('queue:resume', session.id).catch(() => {})}>
        {t('queue.resume')}
      </button>
      <button className="link-button" onClick={onOpen}>
        {t('queue.banner.open')}
      </button>
    </div>
  );
}
