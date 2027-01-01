// Connecting an account: the provider, the authorization in the browser, and it is in (ADR 0041).
import { useEffect, useRef, useState } from 'react';
import { ACCOUNT_NAME_LIMIT, CONNECT_CODE_LIMIT, type ConnectRequest } from '@shared/accounts';
import { AGENT_PROFILE_IDS, type AgentProfileId } from '@shared/session';
import { closeConnect, useConnect } from '../lib/connect';
import { errorMessage, PROFILE_LABEL } from '../lib/format';
import { useT } from '../lib/i18n';
import { useAppState } from '../lib/store';
import { Dialog } from './Dialog';

export function ConnectDialog() {
  const { open } = useConnect();
  return open ? <Connecting key={open.accountId ?? 'new'} /> : null;
}

function Connecting() {
  const t = useT();
  const { open, state } = useConnect();
  const accounts = useAppState((s) => s.accounts.accounts);
  const known = accounts.find((a) => a.id === open?.accountId);
  const [profile, setProfile] = useState<AgentProfileId>(
    known?.profile ?? open?.profile ?? 'claude-code',
  );
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const label = PROFILE_LABEL[profile];
  // The first account of a provider needs no name to be told from the others.
  const needsName = !known && accounts.some((a) => a.profile === profile && a.signedIn);

  const start = (extra: Partial<ConnectRequest> = {}) => {
    setError('');
    setCode('');
    window.api
      .invoke('accounts:connect', {
        profile,
        ...(known ? { accountId: known.id } : { name: needsName ? name : '' }),
        ...extra,
      })
      .catch((err: unknown) => setError(errorMessage(err)));
  };

  // An account already chosen has nothing left to ask.
  const begun = useRef(false);
  useEffect(() => {
    if (!known || begun.current) return;
    begun.current = true;
    start();
  });

  const step = state?.step;
  const done = accounts.find((a) => a.id === state?.accountId);
  return (
    <Dialog title={t('connect.title')} onClose={closeConnect} className="connect-dialog">
      {!state && (
        <form
          className="form"
          onSubmit={(event) => {
            event.preventDefault();
            start();
          }}
        >
          {!known && (
            <fieldset className="field">
              <legend>{t('connect.provider')}</legend>
              <div className="profile-options">
                {AGENT_PROFILE_IDS.map((id) => (
                  <label key={id} className={`profile-option ${id === profile ? 'chosen' : ''}`}>
                    <input
                      type="radio"
                      name="connect-profile"
                      checked={id === profile}
                      onChange={() => setProfile(id)}
                    />
                    <span className="profile-name">{PROFILE_LABEL[id]}</span>
                    <span className="profile-use">{t(`connect.about.${id}`)}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          {needsName && (
            <label className="field">
              <span>{t('connect.name')}</span>
              <input
                value={name}
                placeholder={t('accounts.newName')}
                maxLength={ACCOUNT_NAME_LIMIT}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
          )}
          <p className="muted">{t('connect.hint')}</p>
          {error && (
            <p role="alert" className="error-text">
              {error}
            </p>
          )}
          <div className="dialog-actions">
            <button type="button" onClick={closeConnect}>
              {t('common.cancel')}
            </button>
            <button className="primary" disabled={needsName && !name.trim()}>
              {t('connect.start')}
            </button>
          </div>
        </form>
      )}

      {state && (
        <div className="form" data-testid="connect-step" data-step={step}>
          <div role="status">
            {step === 'starting' && <p>{t('connect.starting')}</p>}
            {step === 'installing' && <p>{t('connect.installing', { agent: label })}</p>}
            {step === 'missing' && (
              <>
                <p>{t('connect.missing', { agent: label })}</p>
                <code className="connect-command">{state.detail}</code>
              </>
            )}
            {step === 'waiting' && (
              <>
                <p>
                  <b>{t('connect.waiting')}</b>
                </p>
                <p className="muted">{t('connect.waitingHint', { agent: label })}</p>
              </>
            )}
            {step === 'done' && (
              <p>
                <b>{t('connect.done', { name: done?.name ?? label })}</b>
                {done?.login && <span className="muted"> {done.login}</span>}
              </p>
            )}
            {step === 'failed' && (
              <>
                <p>{t('connect.failed')}</p>
                {state.detail && <p className="error-text">{state.detail}</p>}
              </>
            )}
          </div>

          {step === 'waiting' && state.code && (
            <p>
              {t('connect.typeCode')} <code className="connect-code">{state.code}</code>
            </p>
          )}
          {step === 'waiting' && state.url && (
            <div className="field-row">
              <button
                type="button"
                className={state.code ? 'primary' : ''}
                onClick={() => void window.api.invoke('shell:openExternal', state.url!)}
              >
                {t(state.code ? 'connect.openPage' : 'connect.openAgain')}
              </button>
              <button
                type="button"
                onClick={() => void window.api.invoke('clipboard:write', state.url!)}
              >
                {t('connect.copyLink')}
              </button>
            </div>
          )}
          {step === 'waiting' && profile === 'claude-code' && (
            <form
              className="field-row"
              onSubmit={(event) => {
                event.preventDefault();
                void window.api.invoke('accounts:connectCode', code);
                setCode('');
              }}
            >
              <input
                aria-label={t('connect.code')}
                placeholder={t('connect.code')}
                value={code}
                maxLength={CONNECT_CODE_LIMIT}
                spellCheck={false}
                autoComplete="off"
                onChange={(e) => setCode(e.target.value)}
              />
              <button disabled={!code.trim()}>{t('connect.sendCode')}</button>
            </form>
          )}
          {step === 'waiting' && profile === 'codex' && !state.code && (
            <button type="button" className="link-button" onClick={() => start({ device: true })}>
              {t('connect.useCode')}
            </button>
          )}

          <div className="dialog-actions">
            <button
              type="button"
              onClick={closeConnect}
              className={step === 'done' ? 'primary' : ''}
            >
              {t(step === 'done' ? 'connect.finish' : 'common.cancel')}
            </button>
            {step === 'missing' && (
              <button type="button" className="primary" onClick={() => start({ install: true })}>
                {t('connect.install')}
              </button>
            )}
            {step === 'failed' && (
              <button type="button" className="primary" onClick={() => start()}>
                {t('connect.retry')}
              </button>
            )}
          </div>
        </div>
      )}
      {state && error && (
        <p role="alert" className="error-text">
          {error}
        </p>
      )}
    </Dialog>
  );
}
