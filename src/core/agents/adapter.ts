import { randomUUID } from 'node:crypto';
import path from 'node:path';
import {
  STATUS_DETAIL,
  type HooksMode,
  type PermissionAsk,
  type Signal,
  type SignalKind,
  type SignalOrigin,
} from '@shared/session';
import type { HookMessage } from '../signals/HookServer';
import { classifyTitle, type TitleActivity } from '../signals/title';
import { describeRequest, profileChoices } from './permission';
import type { AgentProfile } from './profiles';
import type { UsageReader } from './usage';

export interface AdapterHost {
  sessionId: string;
  emit(signal: Signal): void;
  setHooks(mode: HooksMode): void;
  /** The agent asks permission for something; it replaces whatever request was open. */
  ask(ask: PermissionAsk): void;
  now(): number;
  /** Where the agent writes this conversation, once it says so. */
  transcript?(file: string): void;
  /** The id of the conversation, once the agent says it (or a new one, after `/clear`). */
  conversation?(id: string): void;
}

/** Translates what one agent emits (title, hooks, notify) into session signals. */
export interface AgentAdapter {
  onTitle(title: string): void;
  onHook(message: HookMessage): void;
  /** What the user typed into the terminal. */
  onUserInput(data: string): void;
  /** Reads tokens and context from the conversation file this agent writes. */
  usageReader(): UsageReader;
  dispose(): void;
}

// CSI, SS3 and two-character escape sequences, as terminals send them for keys and pastes.
// eslint-disable-next-line no-control-regex
const ESCAPE_SEQUENCE = /\x1b\[[0-9;?]*[ -/]*[@-~]|\x1bO.|\x1b./g;

export function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

/**
 * What the two adapters share: reading the title by the profile's rules, the "ready" signal on
 * the first idle title, and treating a title that settles on idle after working as the end of
 * the turn (how a cancelled turn, which fires no hook, is noticed).
 */
export abstract class BaseAdapter implements AgentAdapter {
  protected activity: TitleActivity | null = null;
  protected hooks: HooksMode = 'unknown';
  private readyEmitted = false;
  /**
   * Whether a turn can be under way. Codex spins its title for a second or two while it loads,
   * which looks exactly like a turn; until the user sends something, a spinner is just startup.
   */
  private armed = false;
  private typedSinceEnter = 0;
  private startupCycles = 0;
  private resolvedAt = Number.NEGATIVE_INFINITY;
  private endedAt = Number.NEGATIVE_INFINITY;
  private lateTimer: ReturnType<typeof setTimeout> | null = null;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private transcriptFile: string | null = null;

  constructor(
    protected readonly profile: AgentProfile,
    protected readonly host: AdapterHost,
  ) {}

  protected emit(kind: SignalKind, origin: SignalOrigin, detail?: string): void {
    this.host.emit({ sessionId: this.host.sessionId, kind, origin, at: this.host.now(), detail });
  }

  abstract usageReader(): UsageReader;

  /** The conversation file named by the agent. Only an absolute `.jsonl` path is taken. */
  protected reportTranscript(file: unknown): void {
    if (typeof file !== 'string' || file === this.transcriptFile) return;
    if (!path.isAbsolute(file) || !file.endsWith('.jsonl')) return;
    this.transcriptFile = file;
    this.host.transcript?.(file);
  }

  /** The id of the conversation, as the agent named it. */
  protected reportConversation(id: unknown): void {
    if (typeof id === 'string' && id) this.host.conversation?.(id);
  }

  protected get knowsTranscript(): boolean {
    return this.transcriptFile !== null;
  }

  protected markHooks(mode: HooksMode): void {
    if (this.hooks === mode) return;
    this.hooks = mode;
    this.host.setHooks(mode);
  }

  protected cancelIdleTimer(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = null;
  }

  /**
   * The agent itself said how the turn stands (hook, notify). The title going idle around this
   * moment is the same event seen twice, whichever of the two arrives first.
   */
  protected resolved(): void {
    this.resolvedAt = this.host.now();
    this.cancelIdleTimer();
  }

  /**
   * The agent said its turn is over. A spinner shown just after it, with nothing sent in between,
   * is the turn that ended (Claude Code 2.1.358 draws one up to half a second later): it only
   * counts as work if it is still there when the title had time to settle.
   */
  protected turnEnded(): void {
    this.resolved();
    this.endedAt = this.resolvedAt;
  }

  private cancelLateTimer(): void {
    if (this.lateTimer) clearTimeout(this.lateTimer);
    this.lateTimer = null;
  }

  /**
   * A `PermissionRequest` hook: the agent is waiting for you, and, unless `answerable` is false,
   * the request can be answered from outside the terminal with the keys of the profile.
   */
  protected permissionRequest(payload: Record<string, unknown>, answerable = true): void {
    const toolName = typeof payload.tool_name === 'string' ? payload.tool_name : undefined;
    this.arm();
    this.resolved();
    this.emit('waiting', 'hook', toolName);
    const choices = profileChoices(this.profile);
    if (!answerable || choices.length === 0) return;
    const { tool, target } = describeRequest(payload.tool_name, payload.tool_input);
    this.host.ask({ id: randomUUID(), tool, target, choices });
  }

  /** A hook or a notify about a turn proves that one exists. */
  protected arm(): void {
    this.armed = true;
  }

  onUserInput(data: string): void {
    if (data.includes('\r')) this.endedAt = Number.NEGATIVE_INFINITY;
    if (this.armed) return;
    // Arrow keys and other escape sequences answer menus; they are not text.
    const text = data.replace(ESCAPE_SEQUENCE, '');
    for (const ch of text) {
      if (ch === '\r' || ch === '\n') {
        // A typed prompt, or Enter at a prompt that already finished loading once.
        const atPrompt = this.startupCycles > 0 && this.activity !== 'working';
        if (this.typedSinceEnter >= 2 || atPrompt) this.armed = true;
        this.typedSinceEnter = 0;
      } else if (ch >= ' ' && ch !== '\x7f') {
        this.typedSinceEnter++;
      }
    }
  }

  onTitle(title: string): void {
    const previous = this.activity;
    const activity = classifyTitle(this.profile.signals.title, title);
    this.activity = activity;

    if (!this.armed && activity !== 'waiting') {
      if (activity === 'idle') {
        if (previous === 'working') this.startupCycles++;
        if (!this.readyEmitted) {
          // The agent opened and is at its prompt (or at a trust question): it is your turn.
          this.readyEmitted = true;
          this.emit('waiting', 'titulo', STATUS_DETAIL.ready);
        }
      }
      return;
    }

    this.cancelLateTimer();
    if (activity === 'working') {
      this.cancelIdleTimer();
      const late = this.endedAt + this.profile.idleSettleMs - this.host.now();
      if (late > 0) {
        this.lateTimer = setTimeout(() => this.onTitle(title), late);
        return;
      }
      this.readyEmitted = true;
      this.emit('working', 'titulo');
      this.onWorking(previous);
      return;
    }
    if (activity === 'waiting') {
      this.cancelIdleTimer();
      this.armed = true;
      this.readyEmitted = true;
      this.emit('waiting', 'titulo');
      return;
    }
    // Idle.
    if (previous === 'working' || previous === 'waiting') {
      if (this.onIdleAfterActivity()) return;
      this.cancelIdleTimer();
      if (this.host.now() - this.resolvedAt < this.profile.idleSettleMs) return;
      this.idleTimer = setTimeout(() => {
        this.idleTimer = null;
        this.emit('done', 'titulo', STATUS_DETAIL.unconfirmed);
      }, this.profile.idleSettleMs);
    } else if (!this.readyEmitted) {
      this.readyEmitted = true;
      this.emit('waiting', 'titulo', STATUS_DETAIL.ready);
    }
  }

  /** Hook for subclasses; `previous` is the activity before this title. */
  protected onWorking(_previous: TitleActivity | null): void {}

  /** Return true when the subclass already resolved the end of the turn. */
  protected onIdleAfterActivity(): boolean {
    return false;
  }

  abstract onHook(message: HookMessage): void;

  dispose(): void {
    this.cancelIdleTimer();
    this.cancelLateTimer();
  }
}
