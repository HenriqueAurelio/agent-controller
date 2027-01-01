import type { AccountLimits, LimitHit, LimitWindow } from '@shared/accounts';
import { asRecord } from './adapter';

/** The agents give the moment in seconds. */
const moment = (value: unknown): number | null =>
  typeof value === 'number' && value > 0 ? value * 1000 : null;

const when = (value: unknown): number => {
  const at = typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isFinite(at) ? at : 0;
};

function limitWindow(value: unknown, used: string): LimitWindow | null {
  const raw = asRecord(value);
  const usedPct = raw[used];
  return typeof usedPct === 'number' ? { usedPct, resetsAt: moment(raw.resets_at) } : null;
}

/** What Claude Code hands its status line (2.1.80 or later, on a plan with limits). */
export function claudeLimits(payload: unknown, at: number): AccountLimits | null {
  const limits = asRecord(asRecord(payload).rate_limits);
  const session = limitWindow(limits.five_hour, 'used_percentage');
  const weekly = limitWindow(limits.seven_day, 'used_percentage');
  return session || weekly ? { session, weekly, at } : null;
}

/** A window longer than this is the weekly one; plans differ in which of the two comes first. */
const LONG_WINDOW_MINUTES = 24 * 60;

/** The `rate_limits` of a `token_count` of Codex. */
export function codexLimits(rateLimits: unknown, timestamp: unknown): AccountLimits | null {
  const raw = asRecord(rateLimits);
  const limits: AccountLimits = { session: null, weekly: null, at: when(timestamp) };
  for (const value of [raw.primary, raw.secondary]) {
    const window = limitWindow(value, 'used_percent');
    if (!window) continue;
    const minutes = asRecord(value).window_minutes;
    limits[typeof minutes === 'number' && minutes > LONG_WINDOW_MINUTES ? 'weekly' : 'session'] =
      window;
  }
  return limits.session || limits.weekly ? limits : null;
}

/** The refusal Codex stands at: a window that is full. */
export function codexHit(limits: AccountLimits | null): LimitHit | null {
  const full = [limits?.session, limits?.weekly].filter((w) => w && w.usedPct >= 100);
  if (!limits || !full.length) return null;
  return { at: limits.at, resetsAt: Math.max(...full.map((w) => w!.resetsAt ?? 0)) || null };
}

/** The line Claude Code writes in the conversation when the plan refuses a request. */
export function claudeHit(record: Record<string, unknown>): LimitHit | null {
  if (record.error !== 'rate_limit' || record.isApiErrorMessage !== true) return null;
  const quota = asRecord(record.quotaLimits);
  // Too many requests at once also comes as `rate_limit`: that one passes by itself.
  if (quota.status !== 'rejected') return null;
  return { at: when(record.timestamp), resetsAt: moment(quota.resetsAt) };
}
