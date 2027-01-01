import fs from 'node:fs/promises';
import path from 'node:path';
import { AGENT_PROFILE_IDS, type AgentProfileId } from '@shared/session';
import {
  addTotals,
  bySpend,
  emptyTotals,
  USAGE_PARTS,
  type UsagePart,
  type UsagePeriod,
  type UsageReport,
  type UsageSessionRow,
  type UsageTotals,
} from '@shared/usage';
import {
  findTranscript,
  historySources,
  type HistoryReader,
  type HistorySource,
  type UsageEvent,
} from '../agents/usageHistory';
import { TranscriptTail } from '../sessions/TranscriptTail';
import { JsonStore } from '../store/JsonStore';
import { costOf } from './prices';

/** What the ledger keeps of a session, open or already closed. */
export interface LedgerSession {
  id: string;
  name: string;
  profile: AgentProfileId;
  group: string | null;
  task: string | null;
  /** Conversation files the agent named, oldest first. */
  files: string[];
  /** Conversations known only by id, whose file is looked for when the report is made. */
  conversations: string[];
  firstSeen: number;
  closedAt?: number;
}

interface Stored {
  version: number;
  sessions: LedgerSession[];
}

/** What the ledger is told of a session in the list. */
export interface SessionFacts {
  id: string;
  name: string;
  profile: AgentProfileId;
  group: string | null;
  task: string | null;
  conversationId?: string;
}

/** Closed sessions kept, the most recent ones; older ones leave the report. */
export const LEDGER_SESSIONS_LIMIT = 500;
const FILES_LIMIT = 100;
const SAVE_DELAY_MS = 1000;
/** A conversation not found is looked for again after this long, not at every report. */
const RETRY_MS = 60_000;

interface Bucket {
  input: number;
  write5m: number;
  write1h: number;
  cacheRead: number;
  output: number;
  requests: number;
}

/** A source file being read: where it stopped and what it added up so far, by day/model/part. */
interface Tally {
  tail: TranscriptTail;
  reader: HistoryReader;
  size: number;
  buckets: Map<string, Bucket>;
  last: UsageEvent | null;
}

const KEY_SEP = '\t';

export function dayKey(at: number): string {
  const d = new Date(at);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** The first day the period takes in, or null for all of them. */
export function periodStart(period: UsagePeriod, now: number): string | null {
  if (period === 'all') return null;
  const days = period === 'today' ? 0 : period === '7d' ? 6 : 29;
  const d = new Date(now);
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() - days);
  return dayKey(d.getTime());
}

function addEvent(buckets: Map<string, Bucket>, event: UsageEvent): void {
  const share = 1 / event.parts.length;
  const day = dayKey(event.at);
  for (const part of event.parts) {
    const key = [day, event.model, part].join(KEY_SEP);
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { input: 0, write5m: 0, write1h: 0, cacheRead: 0, output: 0, requests: 0 };
      buckets.set(key, bucket);
    }
    bucket.input += event.input * share;
    bucket.write5m += event.write5m * share;
    bucket.write1h += event.write1h * share;
    bucket.cacheRead += event.cacheRead * share;
    bucket.output += event.output * share;
    bucket.requests += share;
  }
}

function totalsOf(model: string, bucket: Bucket): UsageTotals {
  const cost = costOf(model, bucket);
  const tokens = bucket.input + bucket.write5m + bucket.write1h + bucket.cacheRead + bucket.output;
  return {
    input: bucket.input,
    cacheWrite: bucket.write5m + bucket.write1h,
    cacheRead: bucket.cacheRead,
    output: bucket.output,
    requests: bucket.requests,
    costUsd: cost ?? 0,
    unpricedTokens: cost === null ? tokens : 0,
  };
}

function validate(data: unknown): Stored {
  const raw = (data && typeof data === 'object' ? data : {}) as Partial<Stored>;
  const strings = (v: unknown, limit: number) =>
    Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string').slice(-limit) : [];
  const text = (v: unknown) => (typeof v === 'string' ? v.slice(0, 200) : null);
  const sessions = (Array.isArray(raw.sessions) ? raw.sessions : [])
    .filter(
      (s): s is LedgerSession =>
        !!s &&
        typeof s === 'object' &&
        typeof (s as LedgerSession).id === 'string' &&
        AGENT_PROFILE_IDS.includes((s as LedgerSession).profile),
    )
    .map((s) => ({
      id: s.id,
      name: text(s.name) ?? '',
      profile: s.profile,
      group: text(s.group),
      task: text(s.task),
      files: strings(s.files, FILES_LIMIT),
      conversations: strings(s.conversations, FILES_LIMIT),
      firstSeen: typeof s.firstSeen === 'number' ? s.firstSeen : 0,
      ...(typeof s.closedAt === 'number' && { closedAt: s.closedAt }),
    }));
  return { version: 1, sessions };
}

export interface UsageLedgerOptions {
  file: string;
  now?: () => number;
  /** Where a conversation known only by id is; by default, where its agent keeps them. */
  findTranscript?: (profile: AgentProfileId, conversationId: string) => Promise<string | null>;
}

/**
 * Remembers which conversation files belong to which session, closed ones included, and adds up
 * what they record. The files are the agents' own; the ledger keeps only their paths and, in
 * memory, the totals of each file by day, model and part, reading each one again only from where
 * it stopped.
 */
export class UsageLedger {
  private readonly store: JsonStore<Stored>;
  private readonly sessions = new Map<string, LedgerSession>();
  private readonly tallies = new Map<string, Tally>();
  private readonly lookups = new Map<string, { file: string | null; at: number }>();
  private readonly now: () => number;
  private readonly find: NonNullable<UsageLedgerOptions['findTranscript']>;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private reporting: Promise<unknown> = Promise.resolve();

  constructor(options: UsageLedgerOptions) {
    this.now = options.now ?? Date.now;
    this.find = options.findTranscript ?? ((profile, id) => findTranscript(profile, id));
    this.store = new JsonStore<Stored>({
      file: options.file,
      version: 1,
      migrations: {},
      defaults: () => ({ version: 1, sessions: [] }),
      validate,
    });
    for (const s of this.store.load().sessions) this.sessions.set(s.id, s);
  }

  /** The sessions in the list now, as they are: names, groups and conversations. */
  sync(list: SessionFacts[]): void {
    let changed = false;
    for (const facts of list) {
      const current = this.sessions.get(facts.id);
      const next: LedgerSession = current
        ? { ...current }
        : {
            id: facts.id,
            name: facts.name,
            profile: facts.profile,
            group: null,
            task: null,
            files: [],
            conversations: [],
            firstSeen: this.now(),
          };
      next.name = facts.name;
      next.profile = facts.profile;
      next.group = facts.group;
      // A card is found only on boards read so far: a task seen once stays.
      next.task = facts.task ?? next.task;
      delete next.closedAt;
      if (facts.conversationId && !next.conversations.includes(facts.conversationId)) {
        next.conversations = [...next.conversations, facts.conversationId].slice(-FILES_LIMIT);
      }
      if (!current || JSON.stringify(current) !== JSON.stringify(next)) {
        this.sessions.set(facts.id, next);
        changed = true;
      }
    }
    if (changed) this.scheduleSave();
  }

  /** The agent of a session named the file of its conversation. */
  addFile(id: string, file: string): void {
    const entry = this.sessions.get(id);
    if (!entry || entry.files.includes(file)) return;
    entry.files = [...entry.files, file].slice(-FILES_LIMIT);
    this.scheduleSave();
  }

  /** The session left the list; what it spent stays in the report. */
  closed(id: string): void {
    const entry = this.sessions.get(id);
    if (!entry || entry.closedAt) return;
    entry.closedAt = this.now();
    this.prune();
    this.scheduleSave();
  }

  /** Forgets every closed session: the report keeps only the ones in the list. */
  clearClosed(): void {
    for (const [id, entry] of this.sessions) if (entry.closedAt) this.sessions.delete(id);
    this.scheduleSave();
  }

  get(id: string): LedgerSession | undefined {
    return this.sessions.get(id);
  }

  /** Reports run one at a time: two would read the same files at once. */
  report(period: UsagePeriod): Promise<UsageReport> {
    const next = this.reporting.then(() => this.build(period));
    this.reporting = next.catch(() => undefined);
    return next;
  }

  private async build(period: UsagePeriod): Promise<UsageReport> {
    const start = periodStart(period, this.now());
    const total = emptyTotals();
    const models = new Map<string, UsageTotals & { priced: boolean }>();
    const parts = new Map<UsagePart, UsageTotals>();
    const days = new Map<string, UsageTotals>();
    const tasks = new Map<string, { sessions: number; totals: UsageTotals }>();
    const rows: UsageSessionRow[] = [];
    const counted = new Set<string>();
    let plan: { at: number; pct: number } | null = null;

    for (const entry of this.sessions.values()) {
      const row: UsageSessionRow = {
        id: entry.id,
        name: entry.name,
        profile: entry.profile,
        group: entry.group,
        task: entry.task,
        open: !entry.closedAt,
        models: [],
        totals: emptyTotals(),
      };
      const rowModels = new Set<string>();
      for (const file of await this.filesOf(entry)) {
        for (const source of await historySources(entry.profile, file)) {
          // A file two sessions name (a copied entry) counts once.
          if (counted.has(source.file)) continue;
          counted.add(source.file);
          const tally = await this.read(source);
          if (!tally) continue;
          const buckets = new Map([...tally.buckets].map(([key, b]) => [key, { ...b }] as const));
          const pending = tally.reader.pending();
          if (pending) addEvent(buckets, pending);
          const last = pending ?? tally.last;
          if (last?.planUsedPct != null && (!plan || last.at > plan.at)) {
            plan = { at: last.at, pct: last.planUsedPct };
          }
          for (const [key, bucket] of buckets) {
            const [day, model, part] = key.split(KEY_SEP) as [string, string, UsagePart];
            if (start && day < start) continue;
            const totals = totalsOf(model, bucket);
            rowModels.add(model);
            addTotals(row.totals, totals);
            addTotals(total, totals);
            const m = models.get(model) ?? { ...emptyTotals(), priced: true };
            addTotals(m, totals);
            if (totals.unpricedTokens) m.priced = false;
            models.set(model, m);
            const p = parts.get(part) ?? emptyTotals();
            addTotals(p, totals);
            parts.set(part, p);
            const d = days.get(day) ?? emptyTotals();
            addTotals(d, totals);
            days.set(day, d);
          }
        }
      }
      if (!row.totals.requests) continue;
      row.models = [...rowModels].sort();
      rows.push(row);
      if (entry.task) {
        const t = tasks.get(entry.task) ?? { sessions: 0, totals: emptyTotals() };
        t.sessions += 1;
        addTotals(t.totals, row.totals);
        tasks.set(entry.task, t);
      }
    }

    return {
      period,
      generatedAt: this.now(),
      total,
      sessions: rows.sort(bySpend),
      tasks: [...tasks].map(([title, t]) => ({ title, ...t })).sort(bySpend),
      models: [...models]
        .map(([model, { priced, ...totals }]) => ({ model, priced, totals }))
        .sort(bySpend),
      parts: USAGE_PARTS.filter((part) => parts.has(part))
        .map((part) => ({ part, totals: parts.get(part)! }))
        .sort(bySpend),
      days: [...days]
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([day, totals]) => ({ day, totals })),
      planUsedPct: plan?.pct ?? null,
    };
  }

  /** The files of a session: the ones its agent named, and those found by conversation id. */
  private async filesOf(entry: LedgerSession): Promise<string[]> {
    const files = [...entry.files];
    for (const conversation of entry.conversations) {
      const key = `${entry.profile}:${conversation}`;
      let lookup = this.lookups.get(key);
      if (!lookup || (!lookup.file && this.now() - lookup.at > RETRY_MS)) {
        lookup = {
          file: await this.find(entry.profile, conversation).catch(() => null),
          at: this.now(),
        };
        this.lookups.set(key, lookup);
      }
      if (lookup.file && !files.includes(lookup.file)) files.push(lookup.file);
    }
    return this.withoutCopies(files);
  }

  /**
   * A conversation that went on in another account (ADR 0037) has a copy in each: the longest one
   * has everything the others have.
   */
  private async withoutCopies(files: string[]): Promise<string[]> {
    const best = new Map<string, { file: string; size: number }>();
    for (const file of files) {
      const name = path.basename(file);
      const size = await fs.stat(file).then(
        (s) => s.size,
        () => this.tallies.get(file)?.size ?? -1,
      );
      const other = best.get(name);
      if (!other || size > other.size) best.set(name, { file, size });
    }
    return [...best.values()].map((b) => b.file);
  }

  /** Reads what is new in a file. Null when it is gone and was never read. */
  private async read(source: HistorySource): Promise<Tally | null> {
    const size = await fs
      .stat(source.file)
      .then((s) => s.size)
      .catch(() => null);
    let tally = this.tallies.get(source.file);
    if (size === null) return tally ?? null;
    // A file that shrank was written again from the start: its old numbers go with it.
    if (!tally || size < tally.size) {
      const reader = source.reader();
      tally = {
        reader,
        tail: new TranscriptTail(source.file, (line) => reader.line(line)),
        size: 0,
        buckets: new Map(),
        last: null,
      };
      this.tallies.set(source.file, tally);
    }
    if (size !== tally.size) {
      await tally.tail.read();
      tally.size = size;
      for (const event of tally.reader.drain()) {
        addEvent(tally.buckets, event);
        tally.last = event;
      }
    }
    return tally;
  }

  private prune(): void {
    const closed = [...this.sessions.values()]
      .filter((s) => s.closedAt)
      .sort((a, b) => (b.closedAt ?? 0) - (a.closedAt ?? 0));
    for (const old of closed.slice(LEDGER_SESSIONS_LIMIT)) this.sessions.delete(old.id);
  }

  private scheduleSave(): void {
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => this.flush(), SAVE_DELAY_MS);
  }

  flush(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    this.store.save({ version: 1, sessions: [...this.sessions.values()] });
  }

  dispose(): void {
    this.flush();
    this.tallies.clear();
  }
}
