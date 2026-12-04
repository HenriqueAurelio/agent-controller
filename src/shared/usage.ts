// The spend screen: tokens and estimated cost of every session the app has run, read from the
// conversation files the agents write.
import type { AgentProfileId } from './session';

/**
 * What a request of the model was spent on, by the tools it called. A request that called no tool
 * is `text` (answering and thinking); one that called several is split evenly among them.
 */
export type UsagePart =
  'read' | 'edit' | 'shell' | 'search' | 'web' | 'subagent' | 'mcp' | 'plan' | 'other' | 'text';

export const USAGE_PARTS: readonly UsagePart[] = [
  'read',
  'edit',
  'shell',
  'search',
  'web',
  'subagent',
  'mcp',
  'plan',
  'other',
  'text',
];

export type UsagePeriod = 'today' | '7d' | '30d' | 'all';

export const USAGE_PERIODS: readonly UsagePeriod[] = ['today', '7d', '30d', 'all'];

/** Tokens of a set of requests and what they would cost on the API. */
export interface UsageTotals {
  /** Sent to the model and not read from its cache. */
  input: number;
  /** Written to the cache (Claude Code); billed above the input price. */
  cacheWrite: number;
  cacheRead: number;
  output: number;
  requests: number;
  /** Estimated, in dollars, of the tokens whose model has a known price. */
  costUsd: number;
  /** Tokens of models without a known price, left out of `costUsd`. */
  unpricedTokens: number;
}

export interface UsageSessionRow {
  id: string;
  name: string;
  profile: AgentProfileId;
  group: string | null;
  task: string | null;
  /** Still in the list; a closed one keeps its numbers here. */
  open: boolean;
  models: string[];
  totals: UsageTotals;
}

export interface UsageTaskRow {
  title: string;
  sessions: number;
  totals: UsageTotals;
}

export interface UsageModelRow {
  model: string;
  /** False when the model is not in the table of prices: its cost is not counted. */
  priced: boolean;
  totals: UsageTotals;
}

export interface UsagePartRow {
  part: UsagePart;
  totals: UsageTotals;
}

export interface UsageDayRow {
  /** `YYYY-MM-DD`, local time. */
  day: string;
  totals: UsageTotals;
}

export interface UsageReport {
  period: UsagePeriod;
  generatedAt: number;
  total: UsageTotals;
  /** Most spent first, by estimated cost and then by tokens. */
  sessions: UsageSessionRow[];
  tasks: UsageTaskRow[];
  models: UsageModelRow[];
  parts: UsagePartRow[];
  /** Oldest first; days without use are left out. */
  days: UsageDayRow[];
  /** Plan share already spent, as the last request of a Codex session recorded it. */
  planUsedPct: number | null;
}

export const emptyTotals = (): UsageTotals => ({
  input: 0,
  cacheWrite: 0,
  cacheRead: 0,
  output: 0,
  requests: 0,
  costUsd: 0,
  unpricedTokens: 0,
});

export const totalTokens = (t: UsageTotals): number =>
  t.input + t.cacheWrite + t.cacheRead + t.output;

export function addTotals(into: UsageTotals, add: UsageTotals): void {
  into.input += add.input;
  into.cacheWrite += add.cacheWrite;
  into.cacheRead += add.cacheRead;
  into.output += add.output;
  into.requests += add.requests;
  into.costUsd += add.costUsd;
  into.unpricedTokens += add.unpricedTokens;
}

/** Most spent first: by cost, and by tokens where cost ties (the unpriced models). */
export const bySpend = (a: { totals: UsageTotals }, b: { totals: UsageTotals }): number =>
  b.totals.costUsd - a.totals.costUsd || totalTokens(b.totals) - totalTokens(a.totals);
