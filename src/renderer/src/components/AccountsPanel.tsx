// Every account in sight under the list of sessions: a ring each, the limits on hover.
import { useState } from 'react';
import type { AccountView } from '@shared/accounts';
import { limitsOf } from '../lib/accounts';
import { openConnect } from '../lib/connect';
import { PROFILE_LABEL } from '../lib/format';
import { useT } from '../lib/i18n';
import { useNow } from '../lib/now';
import { useAppState } from '../lib/store';
import { AccountRing, limitLevel } from './AccountRing';

/** The limits in full: how much of each is spent, and when it starts over. */
export function AccountUse({ account }: { account: AccountView }) {
  const t = useT();
  const language = useAppState((s) => s.prefs.language);
  const now = useNow();
  if (!account.signedIn) return <span className="account-note">{t('accounts.signedOut')}</span>;
  const limits = limitsOf(t, account, now, language);
  if (!limits.length) return <span className="account-note">{t('accounts.noUse')}</span>;
  return (
    <span className="account-limits">
      {limits.map(({ kind, pct, resets }) => (
        <span key={kind} className={`account-limit ${limitLevel(pct)}`}>
          <span className="account-limit-text">
            <span>{t(`accounts.${kind}Long`, { pct })}</span>
            <span>{resets}</span>
          </span>
          <span
            className="account-bar"
            role="meter"
            aria-label={t(`accounts.${kind}Long`, { pct })}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
          >
            <span style={{ width: `${pct}%` }} />
          </span>
        </span>
      ))}
    </span>
  );
}

interface Card {
  id: string;
  place: { left: number; top?: number; bottom?: number };
}

const CARD_WIDTH = 270;

export function AccountsPanel({ onNew }: { onNew(accountId: string): void }) {
  const t = useT();
  const language = useAppState((s) => s.prefs.language);
  const accounts = useAppState((s) => s.accounts.accounts).filter((a) => !a.hidden);
  const now = useNow();
  const [card, setCard] = useState<Card | null>(null);
  const shown = accounts.find((a) => a.id === card?.id);

  const show = (id: string, target: HTMLElement) => {
    const box = target.getBoundingClientRect();
    const left = Math.max(8, Math.min(box.left, window.innerWidth - CARD_WIDTH - 8));
    setCard({
      id,
      // Towards the side with room: the list of sessions may be at the top of the window.
      place:
        box.top > window.innerHeight / 2
          ? { left, bottom: window.innerHeight - box.top + 6 }
          : { left, top: box.bottom + 6 },
    });
  };
  const hide = () => setCard(null);

  return (
    <section className="accounts-panel" aria-label={t('accounts.title')}>
      <ul>
        {accounts.map((account) => (
          <li key={account.id}>
            <button
              data-testid="account-row"
              aria-label={[
                account.name,
                ...(account.signedIn
                  ? limitsOf(t, account, now, language).map(
                      ({ kind, pct, resets }) =>
                        t(`accounts.${kind}Long`, { pct }) + (resets && `, ${resets}`),
                    )
                  : [t('accounts.signedOut')]),
              ].join('. ')}
              onMouseEnter={(e) => show(account.id, e.currentTarget)}
              onMouseLeave={hide}
              onFocus={(e) => show(account.id, e.currentTarget)}
              onBlur={hide}
              onClick={() => {
                hide();
                if (account.signedIn) onNew(account.id);
                else openConnect({ accountId: account.id });
              }}
            >
              <AccountRing account={account} />
            </button>
          </li>
        ))}
        <li>
          <button
            className={accounts.length ? 'account-add' : 'link-button'}
            data-testid="connect-account"
            aria-label={t('connect.open')}
            title={t('connect.open')}
            onClick={() => openConnect()}
          >
            {accounts.length ? '+' : t('connect.open')}
          </button>
        </li>
      </ul>
      {card && shown && (
        <div className="account-card" role="tooltip" style={{ ...card.place, width: CARD_WIDTH }}>
          <b>{shown.name}</b>
          <span className="account-note">
            {[PROFILE_LABEL[shown.profile], shown.login].filter(Boolean).join(' · ')}
          </span>
          <AccountUse account={shown} />
          <span className="account-note">
            {shown.signedIn ? t('accounts.clickNew') : t('connect.again', { name: shown.name })}
          </span>
        </div>
      )}
    </section>
  );
}
