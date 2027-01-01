// Preferences → Accounts: their names, the ones left out, a new one, and what to do when one ends.
import { useState } from 'react';
import { ACCOUNT_NAME_LIMIT, type Account } from '@shared/accounts';
import { AGENT_COMMAND_LIMIT } from '@shared/agents';
import { AGENT_PROFILE_IDS, type AgentProfileId } from '@shared/session';
import { errorMessage, PROFILE_LABEL } from '../lib/format';
import { useT } from '../lib/i18n';
import { useAppState } from '../lib/store';
import { AccountUse } from './AccountsPanel';

export function AccountsSettings() {
  const t = useT();
  const prefs = useAppState((s) => s.prefs);
  const views = useAppState((s) => s.accounts.accounts);
  const [profile, setProfile] = useState<AgentProfileId>('claude-code');
  const [name, setName] = useState('');
  const [note, setNote] = useState<{ text: string; error?: boolean } | null>(null);

  const update = (id: string, patch: Partial<Account>) =>
    void window.api.invoke('prefs:set', {
      accounts: prefs.accounts.map((a) => (a.id === id ? { ...a, ...patch } : a)),
    });
  const create = async () => {
    try {
      const made = await window.api.invoke('accounts:create', profile, name);
      setName('');
      setNote({ text: t('accounts.created', { name: made.name }) });
    } catch (err) {
      setNote({ text: errorMessage(err), error: true });
    }
  };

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
        <button type="button" onClick={() => void window.api.invoke('accounts:detect')}>
          {t('accounts.detect')}
        </button>
      </fieldset>

      <fieldset className="field">
        <legend>{t('accounts.new')}</legend>
        <div className="field-row">
          <select
            aria-label={t('newSession.agent')}
            value={profile}
            onChange={(e) => setProfile(e.target.value as AgentProfileId)}
          >
            {AGENT_PROFILE_IDS.map((id) => (
              <option key={id} value={id}>
                {PROFILE_LABEL[id]}
              </option>
            ))}
          </select>
          <input
            aria-label={t('accounts.newName')}
            placeholder={t('accounts.newName')}
            value={name}
            maxLength={ACCOUNT_NAME_LIMIT}
            onChange={(e) => setName(e.target.value)}
          />
          <button type="button" disabled={!name.trim()} onClick={() => void create()}>
            {t('common.add')}
          </button>
        </div>
        {note && (
          <span className={note.error ? 'form-error' : 'muted'} role="status">
            {note.text}
          </span>
        )}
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
