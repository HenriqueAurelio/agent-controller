import { usedNow, type LimitWindow } from '@shared/accounts';
import { statusLabel } from '@shared/session';
import { resetText } from '../lib/accounts';
import { PermissionCard } from './PermissionCard';
import { usePhone } from './context';
import { VoiceBar } from './VoiceBar';

/** The sessions, the ones that wait for the user first, and how much each account has left. */
export function SessionList() {
  const { state, t } = usePhone();
  const waiting = (s: (typeof state.sessions)[number]) =>
    s.permission || (s.status.state === 'aguardando' && s.status.confirmed) ? 0 : 1;
  const sessions = [...state.sessions].sort((a, b) => waiting(a) - waiting(b));
  const accounts = state.accounts.filter((a) => !a.hidden);
  return (
    <main className="list">
      <header className="top">
        <h1>{state.computer}</h1>
        <a className="button primary" href="#new">
          {t('sidebar.new')}
        </a>
      </header>
      {sessions.length === 0 && <p className="muted empty">{t('phoneApp.noSessions')}</p>}
      <ul className="sessions">
        {sessions.map((s) => (
          <li key={s.id} className="card" data-state={s.status.state}>
            <a href={`#s=${s.id}`} data-testid="phone-session">
              <span className={`dot ${s.status.state} ${s.status.confirmed ? '' : 'guess'}`} />
              <span className="card-text">
                <b>{s.name}</b>
                <small>
                  {statusLabel(t, s.status)} · {s.folder}
                  {state.accounts.length > 1 &&
                    ` · ${state.accounts.find((a) => a.id === s.accountId)?.name ?? ''}`}
                </small>
              </span>
              {s.unread && <span className="unread" aria-hidden="true" />}
            </a>
            {s.permission && <PermissionCard session={s} ask={s.permission} />}
          </li>
        ))}
      </ul>
      {accounts.length > 0 && (
        <section className="accounts">
          <h2>{t('accounts.title')}</h2>
          {accounts.map((a) => (
            <div key={a.id} className="account" data-testid="phone-account">
              <b>{a.name}</b>
              {a.signedIn ? (
                <span className="limits">
                  <Limit kind="session" limit={a.limits?.session ?? null} />
                  <Limit kind="weekly" limit={a.limits?.weekly ?? null} />
                  {!a.limits && <small>{t('accounts.noUse')}</small>}
                </span>
              ) : (
                <small>{t('accounts.signedOut')}</small>
              )}
            </div>
          ))}
        </section>
      )}
      {state.sessions.length > 0 && <VoiceBar />}
    </main>
  );
}

function Limit({ kind, limit }: { kind: 'session' | 'weekly'; limit: LimitWindow | null }) {
  const { state, t } = usePhone();
  const now = Date.now();
  const used = usedNow(limit, now);
  if (!limit || used === null) return null;
  const pct = Math.round(used);
  return (
    <span className={`limit ${pct >= 100 ? 'out' : pct >= 80 ? 'high' : ''}`}>
      <small>
        {t(`accounts.${kind}`)} <b>{pct}%</b>
        {limit.resetsAt !== null && limit.resetsAt > now && (
          <> · {t('accounts.resets', { when: resetText(limit.resetsAt, now, state.language) })}</>
        )}
      </small>
      <span className="bar">
        <span style={{ width: `${pct}%` }} />
      </span>
    </span>
  );
}
