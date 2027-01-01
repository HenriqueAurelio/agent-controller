// The account of the session in sight, and the change to another one (ADR 0037).
import { useState } from 'react';
import type { AccountView } from '@shared/accounts';
import type { SessionView } from '@shared/session';
import { accountsOf, agentName, resetText, shortUse } from '../lib/accounts';
import { errorMessage, PROFILE_LABEL } from '../lib/format';
import { useT } from '../lib/i18n';
import { useAppState } from '../lib/store';
import { Menu, type MenuItem } from './Menu';

function useSwitch(session: SessionView) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const change = (accountId: string) => {
    setBusy(true);
    setError(null);
    window.api
      .invoke('accounts:switch', session.id, accountId)
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setBusy(false));
  };
  return { change, busy, error };
}

function useAccountItems(session: SessionView, onPick: (id: string) => void): MenuItem[] {
  const t = useT();
  const language = useAppState((s) => s.prefs.language);
  const accounts = useAppState((s) => s.accounts.accounts);
  return accountsOf(accounts, session.profile).map((a: AccountView) => ({
    id: a.id,
    label: a.name,
    note: shortUse(t, a, Date.now(), language),
    active: a.id === session.accountId,
    disabled: a.id === session.accountId || !a.signedIn,
    testId: 'account-option',
    onSelect: () => onPick(a.id),
  }));
}

/** In the header: the name of the account, which opens the others. */
export function AccountSwitch({ session, command }: { session: SessionView; command?: string }) {
  const t = useT();
  const accounts = useAppState((s) => s.accounts.accounts);
  const { change, busy, error } = useSwitch(session);
  const items = useAccountItems(session, change);
  const suffix = command ? <span className="command"> · {command}</span> : null;
  if (items.length < 2) {
    return (
      <span className="muted">
        {PROFILE_LABEL[session.profile]}
        {suffix}
      </span>
    );
  }
  const working = session.status.state === 'trabalhando';
  return (
    <>
      <Menu
        label={working ? t('accounts.switchWorking') : t('accounts.switch')}
        heading={t('accounts.switchHeading')}
        className={`account-chip profile-${session.profile}`}
        testId="account-switch"
        disabled={busy || working}
        items={items}
      >
        {agentName(accounts, session)} <span aria-hidden="true">▾</span>
      </Menu>
      {suffix}
      {error && (
        <span className="form-error" role="alert">
          {error}
        </span>
      )}
    </>
  );
}

/** The session stopped because its account ran out: says until when, and offers another one. */
export function ExhaustedBanner({ session }: { session: SessionView }) {
  const t = useT();
  const language = useAppState((s) => s.prefs.language);
  const info = useAppState((s) => s.accounts.exhausted[session.id]);
  const accounts = useAppState((s) => s.accounts.accounts);
  const { change, busy, error } = useSwitch(session);
  const items = useAccountItems(session, change);
  if (!info) return null;
  const nameOf = (id: string | null) => accounts.find((a) => a.id === id)?.name ?? '';
  return (
    <div className="banner account-banner" role="alert" data-testid="account-banner">
      <span>
        {t('accounts.out', { account: nameOf(info.accountId) })}
        {info.resetsAt !== null &&
          ` ${t('accounts.outUntil', { when: resetText(info.resetsAt, Date.now(), language) })}`}
      </span>
      {info.suggestion && (
        <button className="primary" disabled={busy} onClick={() => change(info.suggestion!)}>
          {t('accounts.continueIn', { account: nameOf(info.suggestion) })}
        </button>
      )}
      {items.length > 2 && (
        <Menu label={t('accounts.other')} items={items} disabled={busy}>
          {t('accounts.other')} <span aria-hidden="true">▾</span>
        </Menu>
      )}
      {error && <span className="form-error">{error}</span>}
    </div>
  );
}
