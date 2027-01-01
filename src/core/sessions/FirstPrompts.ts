import { readyForQueue } from '../prompts/PromptQueue';
import type { SessionManager } from './SessionManager';

/** An agent says it is ready a little before its input is: a text sent then can be lost. */
const SETTLE_MS = 1500;

export interface FirstPromptOptions {
  manager: Pick<SessionManager, 'has' | 'isRunning' | 'statusOf' | 'sendText' | 'on'>;
  /** How long after the start the text may go, once the agent says it is ready. */
  settleMs?: number;
  now?: () => number;
}

interface Waiting {
  text: string;
  since: number;
  onSent?: () => void;
}

/** What an agent that was just started gets once it is at its input, and not before. */
export class FirstPrompts {
  private readonly waiting = new Map<string, Waiting>();
  private readonly timers = new Set<NodeJS.Timeout>();
  private readonly now: () => number;

  constructor(private readonly options: FirstPromptOptions) {
    this.now = options.now ?? Date.now;
    options.manager.on('transition', ({ session }) => this.deliver(session.id));
    options.manager.on('removed', (id) => this.cancel(id));
  }

  /** To be called before the session starts, or right after: it counts from now. */
  send(sessionId: string, text: string, onSent?: () => void): void {
    this.waiting.set(sessionId, { text, since: this.now(), onSent });
    this.deliver(sessionId);
  }

  isWaiting(sessionId: string): boolean {
    return this.waiting.has(sessionId);
  }

  cancel(sessionId: string): void {
    this.waiting.delete(sessionId);
  }

  private deliver(sessionId: string): void {
    const waiting = this.waiting.get(sessionId);
    if (!waiting) return;
    const { manager } = this.options;
    if (!manager.has(sessionId)) {
      this.cancel(sessionId);
      return;
    }
    const agent = { status: manager.statusOf(sessionId), running: manager.isRunning(sessionId) };
    if (!readyForQueue(agent)) return;
    const settle = waiting.since + (this.options.settleMs ?? SETTLE_MS) - this.now();
    if (settle > 0) {
      const timer = setTimeout(() => {
        this.timers.delete(timer);
        this.deliver(sessionId);
      }, settle);
      this.timers.add(timer);
      return;
    }
    this.waiting.delete(sessionId);
    try {
      manager.sendText(sessionId, waiting.text, { submit: true });
    } catch {
      return; // It ended in the meantime.
    }
    waiting.onSent?.();
  }

  dispose(): void {
    this.waiting.clear();
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.clear();
  }
}
