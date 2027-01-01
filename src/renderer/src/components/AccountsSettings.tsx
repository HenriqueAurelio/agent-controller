// Preferences → Accounts: their names, the ones left out, a new one, and what to do when one ends.
import { ACCOUNT_NAME_LIMIT, type Account } from '@shared/accounts';
import { AGENT_COMMAND_LIMIT } from '@shared/agents';
import { openConnect } from '../lib/connect';
import { PROFILE_LABEL } from '../lib/format';
import { useT } from '../lib/i18n';
import { useAppState } from '../lib/store';
import { AccountUse } from './AccountsPanel';

export function AccountsSettings() {
  const t = useT();
  const prefs = useAppState((s) => s.prefs);
  const views = useAppState((s) => s.accounts.accounts);

  const update = (id: string, patch: Partial<Account>) =>
    void window.api.invoke('prefs:set', {
      accounts: prefs.accounts.map((a) => (a.id === id ? { ...a, ...patch } : a)),
    });

  return (
    <>
      <fieldset className="field">
        <legend>{t('accounts.title')}</legend>
        <span className="muted">{t('accounts.hint')}</span>
        {views.length === 0 && <span className="muted">{t('accounts.none')}</span>}
        <ul className="account-settings">
          {views.map((account) => (
            <li key={account.id} className={account.hidden ? 'hidden-account' : ''}>
              <div className="field-row">
                <input
                  key={account.name}
                  aria-label={t('accounts.nameOf', { name: account.name })}
                  defaultValue={account.name}
                  maxLength={ACCOUNT_NAME_LIMIT}
                  onBlur={(e) => {
                    const next = e.target.value.trim();
                    if (next && next !== account.name) update(account.id, { name: next });
                  }}
                />
                <AccountUse account={account} />
                {!account.signedIn && (
                  <button type="button" onClick={() => openConnect({ accountId: account.id })}>
                    {t('connect.start')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => update(account.id, { hidden: !account.hidden })}
                >
                  {account.hidden ? t('accounts.show') : t('accounts.hide')}
                </button>
              </div>
              <span className="muted">
                {[PROFILE_LABEL[account.profile], account.login, account.folder]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
              {!account.hidden && (
                <div className="field-row">
                  {prefs.accountSwitch === 'auto' && (
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={account.reserve}
                        onChange={(e) => update(account.id, { reserve: e.target.checked })}
                      />
                      {t('accounts.reserve')}
                    </label>
                  )}
                  <label className="field-inline">
                    <span>{t('accounts.command')}</span>
                    <input
                      key={account.command}
                      className="command"
                      defaultValue={account.command}
                      placeholder={
                        prefs.agentCommands[account.profile] || t('accounts.commandNone')
                      }
                      maxLength={AGENT_COMMAND_LIMIT}
                      spellCheck={false}
                      onBlur={(e) => update(account.id, { command: e.target.value })}
                    />
                  </label>
                </div>
              )}
            </li>
          ))}
        </ul>
        <div className="field-row">
          <button type="button" className="primary" onClick={() => openConnect()}>
            {t('connect.open')}
          </button>
          <button type="button" onClick={() => void window.api.invoke('accounts:detect')}>
            {t('accounts.detect')}
          </button>
        </div>
      </fieldset>

      <fieldset className="field">
        <legend>{t('accounts.whenOut')}</legend>
        {(['ask', 'auto', 'off'] as const).map((mode) => (
          <label key={mode} className="check">
            <input
              type="radio"
              name="account-switch"
              checked={prefs.accountSwitch === mode}
              onChange={() => void window.api.invoke('prefs:set', { accountSwitch: mode })}
            />
            {t(`accounts.mode.${mode}`)}
          </label>
        ))}
        <span className="muted">{t('accounts.terms')}</span>
      </fieldset>
    </>
  );
}
