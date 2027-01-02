// The mark of the provider with the use of the account around it: the 5 hours outside, the week
// inside. It says at a glance who still has room; the numbers are in what opens on hover.
import { accountInitials, LIMIT_HIGH_PCT, type AccountView } from '@shared/accounts';
import { accountsOf, limitsOf } from '../lib/accounts';
import { useT } from '../lib/i18n';
import { useNow } from '../lib/now';
import { useAppState } from '../lib/store';
import { ProviderIcon } from './ProviderIcon';

const RADIUS = { session: 18, weekly: 14 } as const;

export const limitLevel = (pct: number) =>
  pct >= 100 ? 'out' : pct >= LIMIT_HIGH_PCT ? 'high' : '';

export function AccountRing({ account }: { account: AccountView }) {
  const t = useT();
  const language = useAppState((s) => s.prefs.language);
  const accounts = useAppState((s) => s.accounts.accounts);
  const limits = limitsOf(t, account, useNow(), language);
  // The mark is the same for every account of a provider: the initials tell them apart.
  const initials =
    accountsOf(accounts, account.profile).length > 1 ? accountInitials(account.name) : '';
  return (
    <span className={`account-ring ${account.signedIn ? '' : 'signed-out'}`} aria-hidden="true">
      <svg viewBox="0 0 40 40">
        {(['session', 'weekly'] as const).map((kind) => {
          const limit = limits.find((l) => l.kind === kind);
          return (
            <g key={kind} data-limit={kind} data-pct={limit?.pct}>
              <circle className="ring-track" cx="20" cy="20" r={RADIUS[kind]} />
              {limit && limit.pct > 0 && (
                <circle
                  className={`ring-use ${limitLevel(limit.pct)}`}
                  cx="20"
                  cy="20"
                  r={RADIUS[kind]}
                  pathLength={100}
                  strokeDasharray={`${limit.pct} 100`}
                />
              )}
            </g>
          );
        })}
      </svg>
      <ProviderIcon profile={account.profile} />
      {initials && <span className="account-initials">{initials}</span>}
    </span>
  );
}
