import { useEffect, useState } from 'react';
import type { PhoneSession } from '@shared/remote';
import { statusLabel } from '@shared/session';
import { resetText } from '../lib/accounts';
import { post } from './api';
import { Changes } from './Changes';
import { Composer } from './Composer';
import { ConversationView } from './ConversationView';
import { usePhone } from './context';
import { PermissionCard } from './PermissionCard';
import { Screen } from './Screen';

const TABS = ['conversation', 'changes', 'screen'] as const;
type Tab = (typeof TABS)[number];

/** One session: what was said, what changed, the terminal as it is, and the answer. */
export function SessionPage({ session }: { session: PhoneSession }) {
  const { state, t } = usePhone();
  const [tab, setTab] = useState<Tab>('conversation');
  const draftKey = `draft:${session.id}`;
  const [draft, setDraft] = useState(() => localStorage.getItem(draftKey) ?? '');
  const [note, setNote] = useState('');
  useEffect(() => {
    if (draft) localStorage.setItem(draftKey, draft);
    else localStorage.removeItem(draftKey);
  }, [draft, draftKey]);

  const act = async (action: string, body: Record<string, unknown> = {}) => {
    setNote('');
    try {
      return await post<{ queued?: boolean } | null>(`sessions/${session.id}/${action}`, body);
    } catch (err) {
      setNote((err as Error).message || t('phoneApp.failed'));
      return undefined;
    }
  };
  const send = async () => {
    const result = await act('text', { text: draft });
    if (result === undefined) return;
    setDraft('');
    if (result?.queued) setNote(t(session.running ? 'phoneApp.queued' : 'phoneApp.starting'));
  };
  const working = session.status.state === 'trabalhando';
  const account = state.accounts.find((a) => a.id === session.accountId);
  const others = state.accounts.filter(
    (a) => a.profile === session.profile && !a.hidden && a.id !== session.accountId,
  );
  const out = state.exhausted[session.id];
  const suggested = out && state.accounts.find((a) => a.id === out.suggestion);

  return (
    <main className="session">
      <header className="top">
        <a className="button back" href="#" aria-label={t('phoneApp.back')}>
          ‹
        </a>
        <div className="title">
          <h1>{session.name}</h1>
          <small>
            <span className={`dot ${session.status.state}`} /> {statusLabel(t, session.status)} ·{' '}
            {session.branch ?? session.folder}
          </small>
        </div>
        {working && (
          <button onClick={() => void act('key', { key: 'escape' })}>{t('phoneApp.stop')}</button>
        )}
      </header>
      <nav className="tabs" role="tablist">
        {TABS.map((id) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>
            {t(`phoneApp.tab.${id}`)}
          </button>
        ))}
      </nav>
      <div className="content">
        {tab === 'conversation' && <ConversationView id={session.id} working={working} />}
        {tab === 'changes' && <Changes id={session.id} />}
        {tab === 'screen' && <Screen id={session.id} onKey={(key) => void act('key', { key })} />}
      </div>
      <footer>
        {out && (
          <div className="out" role="status">
            <span>
              {t('accounts.out', { account: account?.name ?? '' })}{' '}
              {out.resetsAt &&
                t('accounts.outUntil', {
                  when: resetText(out.resetsAt, Date.now(), state.language),
                })}
            </span>
            {suggested && (
              <button
                className="primary"
                onClick={() => void act('account', { accountId: suggested.id })}
              >
                {t('accounts.continueIn', { account: suggested.name })}
              </button>
            )}
          </div>
        )}
        {session.permission && <PermissionCard session={session} ask={session.permission} />}
        {note && (
          <small className="note" role="status">
            {note}
          </small>
        )}
        {session.pending > 0 && !note && (
          <small className="note">{t('phoneApp.pending', { count: session.pending })}</small>
        )}
        <Composer value={draft} onChange={setDraft} label={t('phoneApp.reply')} onSend={send} />
        {others.length > 0 && !working && (
          <label className="switch">
            <small>{t('accounts.switch')}</small>
            <select
              value={session.accountId ?? ''}
              onChange={(e) => void act('account', { accountId: e.target.value })}
            >
              {account ? (
                <option value={account.id}>{account.name}</option>
              ) : (
                <option value="">—</option>
              )}
              {others.map((a) => (
                <option key={a.id} value={a.id} disabled={!a.signedIn}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </footer>
    </main>
  );
}
