import { useState } from 'react';
import type { AgentProfileId } from '@shared/session';
import { shortUse } from '../lib/accounts';
import { baseName, PROFILE_LABEL } from '../lib/format';
import { post } from './api';
import { Composer } from './Composer';
import { usePhone } from './context';

/** Folder, account and what to do: nothing else is needed to start. */
export function NewSession() {
  const { state, t } = usePhone();
  const options = state.agents.flatMap(
    (profile): Array<{ key: string; profile: AgentProfileId; accountId?: string; use: string }> => {
      const accounts = state.accounts.filter((a) => a.profile === profile && !a.hidden);
      if (accounts.length === 0) return [{ key: profile, profile, use: '' }];
      return accounts.map((a) => ({
        key: a.id,
        profile,
        accountId: a.id,
        use: shortUse(t, a, Date.now(), state.language),
      }));
    },
  );
  const nameOf = (option: (typeof options)[number]) =>
    (options.filter((o) => o.profile === option.profile).length > 1 &&
      state.accounts.find((a) => a.id === option.accountId)?.name) ||
    PROFILE_LABEL[option.profile];
  const [folder, setFolder] = useState(state.folders[0] ?? '');
  const [key, setKey] = useState(options[0]?.key ?? '');
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const chosen = options.find((o) => o.key === key);

  const create = async () => {
    if (!chosen) return;
    setBusy(true);
    setProblem('');
    try {
      const { id } = await post<{ id: string }>('sessions', {
        folder,
        profile: chosen.profile,
        ...(chosen.accountId && { accountId: chosen.accountId }),
        ...(prompt.trim() && { prompt }),
      });
      location.replace(`#s=${id}`);
    } catch (err) {
      setProblem((err as Error).message || t('phoneApp.failed'));
      setBusy(false);
    }
  };

  return (
    <main className="new">
      <header className="top">
        <a className="button back" href="#" aria-label={t('phoneApp.back')}>
          ‹
        </a>
        <h1>{t('shortcut.newSession')}</h1>
      </header>
      {state.folders.length === 0 || options.length === 0 ? (
        <p className="muted empty">{t('phoneApp.noFolders')}</p>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void create();
          }}
        >
          <label>
            {t('common.folder')}
            <select value={folder} onChange={(e) => setFolder(e.target.value)}>
              {state.folders.map((f) => (
                <option key={f} value={f}>
                  {baseName(f)} — {f}
                </option>
              ))}
            </select>
          </label>
          <fieldset>
            <legend>{t('newSession.agent')}</legend>
            {options.map((option) => (
              <label key={option.key} className="option">
                <input
                  type="radio"
                  name="agent"
                  checked={key === option.key}
                  onChange={() => setKey(option.key)}
                />
                <b>{nameOf(option)}</b> <small>{option.use}</small>
              </label>
            ))}
          </fieldset>
          <Composer value={prompt} onChange={setPrompt} label={t('phoneApp.task')} rows={5} />
          {problem && <p role="alert">{problem}</p>}
          <button className="primary" disabled={busy || !chosen}>
            {t('newSession.submit')}
          </button>
        </form>
      )}
    </main>
  );
}
