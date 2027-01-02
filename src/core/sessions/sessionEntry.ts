// What the SessionManager keeps of each session while the app is open.
import type { ChecksSummary } from '@shared/checks';
import type { FlowMark } from '@shared/flows';
import type { OverlapSummary } from '@shared/overlaps';
import type { QueueSummary } from '@shared/prompts';
import type { ReviewerSummary } from '@shared/reviewer';
import type { HooksMode, PermissionAsk, PermissionChoice, Session } from '@shared/session';
import type { AgentAdapter } from '../agents';
import type { ScreenHistory } from '../history/ScreenHistory';
import type { SilenceDetector } from '../signals/SilenceDetector';
import type { StreamParser } from '../signals/StreamParser';
import type { SignalAggregator } from './SignalAggregator';

/** A process in a PTY as the renderer sees it: its screen, and what is on the way to it. */
export interface Stream {
  history: ScreenHistory;
  running: boolean;
  stopRequested: boolean;
  /**
   * `pending`: an attach is waiting for the history to catch up. `parked`: the terminal is
   * mounted but out of sight, and gets nothing until it is shown again.
   */
  attached: 'no' | 'pending' | 'yes' | 'parked';
  visible: boolean;
  /** Output arrived while parked: the terminal's screen is behind the history's. */
  missed: boolean;
  buffer: string[];
  bufferedChars: number;
  flushTimer: ReturnType<typeof setTimeout> | null;
  /** `performance.now()` of the last batch sent to the renderer. */
  lastFlushAt: number;
  /** `performance.now()` of the last key typed into it. */
  lastInputAt: number;
  /** Characters sent to the renderer and not yet acknowledged. */
  unacked: number;
  paused: boolean;
}

export interface PendingSend {
  text: string;
  submit: boolean;
}

/** A permission request of the agent, from its hook until it is answered or moves on. */
export interface OpenPermission {
  ask: PermissionAsk;
  /** What the menu on the screen offers; null until the menu shows up. */
  shown: PermissionChoice[] | null;
  checkTimer: ReturnType<typeof setTimeout> | null;
}

/** The agent's process, plus what reads its signals. */
export interface Runtime extends Stream {
  parser: StreamParser;
  adapter: AgentAdapter;
  silence: SilenceDetector;
  /** Started to resume a conversation, which may turn out not to exist. */
  resuming: boolean;
  startedAt: number;
  /** The agent showed it is up (a title, a hook): an exit after this is not a failed resume. */
  alive: boolean;
}

/** A resume that ends sooner than this, with no sign of the agent, could not resume. */
export const RESUME_FAILURE_MS = 5000;

export interface Entry {
  session: Session;
  aggregator: SignalAggregator;
  hooks: HooksMode;
  unread: boolean;
  checks?: ChecksSummary;
  /** What the list shows of the queue of prompts of the session, which `PromptQueue` owns. */
  queue?: QueueSummary;
  overlaps?: OverlapSummary;
  /** The reviewer of the session, and the session this one reviews (ADR 0023). */
  reviewer?: ReviewerSummary;
  reviewing?: string;
  /** The rules of the group that start or end at the session (ADR 0024). */
  flow?: FlowMark;
  /** Texts the user sent while the agent worked: they go when the turn ends, in order. */
  pending: PendingSend[];
  /** A text is on its way to the input box of the agent. */
  sending: boolean;
  /** A visual terminal exists for this session, whether or not the agent is running. */
  mounted: boolean;
  visible: boolean;
  runtime: Runtime | null;
  /** The plain shell beside the agent, while it is open. No signals, no state of its own. */
  aux: Stream | null;
  permission: OpenPermission | null;
  /** Bumped by the agent's output: what changed since a glance at its last lines. */
  outputSeq: number;
}
