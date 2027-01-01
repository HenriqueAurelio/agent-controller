// How much of each account is spent, always in sight under the list of sessions.
import { useEffect, useState } from 'react';
import { LIMIT_HIGH_PCT, type AccountView } from '@shared/accounts';
import { openConnect } from '../lib/connect';
import { limitText } from '../lib/accounts';
import { useT } from '../lib/i18n';
import { useAppState } from '../lib/store';

/** The moment, every minute: a limit that starts over goes back to zero by itself. */
export function useNow(everyMs = 60_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), everyMs);
    return () => window.clearInterval(timer);
  }, [everyMs]);
  return now;
}

export function AccountUse({ account }: { account: AccountView }) {
  const t = useT();
  const language = useAppState((s) => s.prefs.language);
  const now = useNow();
  if (!account.signedIn) return <span className="account-note">{t('accounts.signedOut')}</span>;
  const limits = (['session', 'weekly'] as const).flatMap((kind) => {
    const limit = limitText(t, account.limits?.[kind] ?? null, now, language);
    return limit ? [{ kind, ...limit }] : [];
  });
  if (!limits.length) return <span className="account-note">{t('accounts.noUse')}</span>;
  return (
    <span className="account-limits">
      {limits.map(({ kind, pct, resets }) => (
        <span
          key={kind}
          className={`account-limit ${pct >= 100 ? 'out' : pct >= LIMIT_HIGH_PCT ? 'high' : ''}`}
          title={`${t(`accounts.${kind}Long`, { pct })}${resets && `, ${resets}`}`}
        >
          <span className="account-limit-text">
            {t(`accounts.${kind}`)} <b>{pct}%</b>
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

export function AccountsPanel({ onNew }: { onNew(accountId: string): void }) {
  const t = useT();
  const accounts = useAppState((s) => s.accounts.accounts).filter((a) => !a.hidden);
  return (
    <section className="accounts-panel" aria-label={t('accounts.title')}>
      <h2>{t('accounts.title')}</h2>
      <ul>
        {accounts.map((account) => (
          <li key={account.id}>
            <button
              data-testid="account-row"
              title={[
                account.login,
                account.signedIn
                  ? t('accounts.newSession', { name: account.name })
                  : t('connect.again', { name: account.name }),
              ]
                .filter(Boolean)
                .join('\n')}
              onClick={() =>
                account.signedIn ? onNew(account.id) : openConnect({ accountId: account.id })
              }
            >
              <span className={`account-name profile-${account.profile}`}>{account.name}</span>
              <AccountUse account={account} />
            </button>
          </li>
        ))}
      </ul>
      <button className="link-button" data-testid="connect-account" onClick={() => openConnect()}>
        {t('connect.open')}
      </button>
    </section>
  );
}
