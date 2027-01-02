// The accounts as the interface shows them: names, how much is spent, when it starts over.
import { usedNow, type AccountView, type LimitWindow } from '@shared/accounts';
import type { Language, Translate } from '@shared/i18n';
import type { AgentProfileId, SessionView } from '@shared/session';
import { PROFILE_LABEL } from './format';

export const accountsOf = (accounts: readonly AccountView[], profile: AgentProfileId) =>
  accounts.filter((a) => a.profile === profile && !a.hidden);

/** What tells a session's agent apart: the account, once there is more than one to choose from. */
export function agentName(accounts: readonly AccountView[], session: SessionView): string {
  const account = accounts.find((a) => a.id === session.accountId);
  return account && accountsOf(accounts, session.profile).length > 1
    ? account.name
    : PROFILE_LABEL[session.profile];
}

/** The hour, when it is within a day; the day of the week too, when it is later. */
export function resetText(resetsAt: number, now: number, language: Language): string {
  const soon = resetsAt - now < 24 * 3_600_000;
  return new Intl.DateTimeFormat(language, {
    ...(!soon && { weekday: 'short' }),
    hour: '2-digit',
    minute: '2-digit',
  }).format(resetsAt);
}

export interface LimitText {
  pct: number;
  /** "volta às 16:00"; empty when unknown. */
  resets: string;
}

export function limitText(
  t: Translate,
  window: LimitWindow | null,
  now: number,
  language: Language,
): LimitText | null {
  const used = usedNow(window, now);
  if (!window || used === null) return null;
  const running = window.resetsAt !== null && window.resetsAt > now;
  return {
    pct: Math.round(used),
    resets: running
      ? t('accounts.resets', { when: resetText(window.resetsAt!, now, language) })
      : '',
  };
}

/** The limits of an account that are known, the short one first. */
export function limitsOf(
  t: Translate,
  account: Pick<AccountView, 'limits'>,
  now: number,
  language: Language,
) {
  return (['session', 'weekly'] as const).flatMap((kind) => {
    const limit = limitText(t, account.limits?.[kind] ?? null, now, language);
    return limit ? [{ kind, ...limit }] : [];
  });
}

/** "5 h 32% · semana 12%", for a list where there is no room for bars. */
export function shortUse(
  t: Translate,
  account: Pick<AccountView, 'signedIn' | 'limits'>,
  now: number,
  language: Language,
): string {
  if (!account.signedIn) return t('accounts.signedOut');
  return limitsOf(t, account, now, language)
    .map(({ kind, pct }) => `${t(`accounts.${kind}`)} ${pct}%`)
    .join(' · ');
}
